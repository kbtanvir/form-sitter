"""End to end in a headless Firefox against the local demo form, in offline mode. Needs firefox,
geckodriver and ffmpeg. Writes docs/demo.gif and docs/demo.png. Run `npm run build` first.

    npm run e2e
"""
import base64, io, json, os, shutil, subprocess, tempfile, time, urllib.request, uuid, zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
APP, GECKO = "http://localhost:38400", "http://127.0.0.1:4466"
EXT = "form-sitter@example.local"


def http(method, url, body=None):
    r = urllib.request.Request(url, None if body is None else json.dumps(body).encode(), {"Content-Type": "application/json"}, method=method)
    with urllib.request.urlopen(r, timeout=60) as f:
        return json.loads(f.read() or b"null")


def until(fn, what, secs=30):
    end, last = time.time() + secs, None
    while time.time() < end:
        try:
            v = fn()
            if v:
                return v
        except Exception as e:
            last = e
        time.sleep(0.3)
    raise AssertionError(f"timed out: {what} {last}")


def main():
    tmp = Path(tempfile.mkdtemp(prefix="fs-e2e-"))
    quiet = {"stdout": subprocess.DEVNULL, "stderr": subprocess.DEVNULL}
    procs = [
        subprocess.Popen(["node", "server/index.js"], cwd=ROOT, env={**os.environ, "ANTHROPIC_API_KEY": "", "FORM_SITTER_PORT": "38400"}, **quiet),
        subprocess.Popen(["geckodriver", "--port", "4466", "--allow-system-access"], cwd=tmp, **quiet),
    ]
    sid = None
    try:
        until(lambda: http("GET", APP + "/health"), "server")
        time.sleep(0.5)
        assert procs[0].poll() is None, "port 38400 is taken: stop whatever runs there"
        until(lambda: http("GET", GECKO + "/status"), "geckodriver")
        ext_uuid = str(uuid.uuid4())
        caps = {"browserName": "firefox", "moz:firefoxOptions": {"args": ["-headless"], "prefs": {"extensions.webextensions.uuids": json.dumps({EXT: ext_uuid})}}}
        sid = http("POST", GECKO + "/session", {"capabilities": {"alwaysMatch": caps}})["value"]["sessionId"]
        w = lambda m, p, b=None: http(m, f"{GECKO}/session/{sid}{p}", b)["value"]
        js = lambda s, *a: w("POST", "/execute/sync", {"script": s, "args": list(a)})
        ajs = lambda s, *a: w("POST", "/execute/async", {"script": s, "args": list(a)})
        buf = io.BytesIO()
        dist = ROOT / "extension" / "dist"
        with zipfile.ZipFile(buf, "w") as z:
            for f in dist.rglob("*"):
                if f.is_file():
                    z.write(f, f.relative_to(dist))
        assert w("POST", "/moz/addon/install", {"addon": base64.b64encode(buf.getvalue()).decode(), "temporary": True}) == EXT

        page = w("GET", "/window")
        w("POST", "/window/rect", {"width": 700, "height": 960})
        w("POST", "/url", {"url": APP + "/demo"})
        panel = w("POST", "/window/new", {"type": "window"})["handle"]
        use = lambda h: w("POST", "/window", {"handle": h})
        use(panel)
        w("POST", "/window/rect", {"width": 450, "height": 960})
        base = f"moz-extension://{ext_uuid}/sidebar.html"
        w("POST", "/url", {"url": base})
        tab = until(lambda: ajs("const d=arguments[arguments.length-1];browser.tabs.query({}).then(t=>d((t.find(x=>x.url.endsWith('/demo'))||{}).id||0))"), "demo tab")
        w("POST", "/url", {"url": f"{base}?tab={tab}"})

        frames = []

        def frame():
            time.sleep(0.4)
            pair = []
            for side, h in (("page", page), ("panel", panel)):
                use(h)
                f = tmp / f"{side}{len(frames)}.png"
                f.write_bytes(base64.b64decode(w("GET", "/screenshot")))
                pair.append(f)
            out = tmp / f"frame{len(frames):02}.png"
            subprocess.run(["ffmpeg", "-y", "-i", pair[0], "-i", pair[1], "-filter_complex",
                            "[0]scale=-2:800[a];[1]scale=-2:800[b];[a][b]hstack,scale=1100:800", out], check=True, **quiet)
            frames.append(out)

        def press(selector):  # presses a control in OUR sidebar only
            use(panel)
            until(lambda: js("const e=document.querySelector(arguments[0]);if(!e||e.disabled)return false;e.click();return true", selector), selector)

        values = lambda: (use(page), js("return Object.fromEntries([...document.querySelectorAll('[name]')].map(e=>[e.name,e.type==='checkbox'?e.checked:e.value]))"))[1]

        frame()
        press("footer button")
        use(panel)
        until(lambda: js("return document.querySelectorAll('.field').length"), "proposals")
        assert all(not v for v in values().values()), "reading the form must not change it"
        frame()
        # approve some, leave "City" unapproved
        for i, label in enumerate(["First name", "Last name", "Email", "Country", "Years of experience", "About you"]):
            press(f'.field[data-label="{label}"] input[type=checkbox]')
            if i in (2, 5):
                frame()
        press("footer button.primary")
        use(panel)
        until(lambda: js("return document.body.innerText.includes('submit it yourself')"), "filled")
        got = values()
        assert got["first"] == "Sam" and got["country"] == "Canada" and got["years"] == "4" and got["about"], got
        assert got["city"] == "" and got["password"] == "" and got["terms"] is False, got
        use(panel)
        states = js("return Object.fromEntries([...document.querySelectorAll('.field')].map(f=>[f.dataset.label,f.querySelector('.fhead > span')?.innerText||'']))")
        assert states.pop("City") == "skipped" and set(states.values()) == {"filled"}, states
        use(page)
        assert js("return window.wrappedJSObject ? window.wrappedJSObject.log.submitted : window.log.submitted") == 0
        frame()

        docs = ROOT / "docs"
        docs.mkdir(exist_ok=True)
        shutil.copy(frames[-1], docs / "demo.png")
        lst = tmp / "list.txt"
        lst.write_text("".join(f"file '{f}'\nduration {2.5 if f == frames[-1] else 1.4}\n" for f in frames) + f"file '{frames[-1]}'\n")
        subprocess.run(["ffmpeg", "-y", "-f", "concat", "-safe", "0", "-i", lst, "-vf",
                        "scale=900:-2,split[a][b];[a]palettegen[p];[b][p]paletteuse", "-fps_mode", "vfr", docs / "demo.gif"], check=True, **quiet)
        print("E2E PASS: only approved fields filled, form not submitted")
    finally:
        if sid:
            try:
                http("DELETE", f"{GECKO}/session/{sid}")
            except Exception:
                pass
        for p in procs:
            p.terminate()
        shutil.rmtree(tmp, ignore_errors=True)


if __name__ == "__main__":
    main()
