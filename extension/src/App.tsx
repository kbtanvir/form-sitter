import { useState } from "react";
import { pageFill } from "./fill/fill.js";
import { mark } from "./fill/mark.js";
import { pageScan } from "./fill/scan.js";

const SERVER = "http://localhost:38400";

type Field = { id: number; label: string; type: string; options?: string[]; maxLength?: number; filled: boolean };
type Row = Field & { value: string; why: string; approved: boolean; state?: string };

// ?tab=<id> pins the target tab when this page is opened outside the sidebar (the end-to-end test does that).
const pinned = Number(new URLSearchParams(location.search).get("tab")) || 0;
async function targetTab() {
  const tab = pinned ? await chrome.tabs.get(pinned) : (await chrome.tabs.query({ active: true, currentWindow: true }))[0];
  if (!tab?.id || !/^https?:/.test(tab.url || "")) throw new Error("Open a page with a form in the active tab first.");
  return tab;
}

export default function App() {
  const [rows, setRows] = useState<Row[]>([]);
  const [page, setPage] = useState<{ tabId: number; url: string }>();
  const [source, setSource] = useState("");
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);

  const run = async (fn: () => Promise<void>) => {
    setBusy(true); setMsg("");
    try { await fn(); } catch (e) { setMsg((e as Error).message); }
    setBusy(false);
  };
  const patch = (id: number, p: Partial<Row>) => setRows((all) => all.map((r) => (r.id === id ? { ...r, ...p } : r)));

  const read = () => run(async () => {
    setRows([]);
    const tab = await targetTab();
    const [scan] = await chrome.scripting.executeScript({ target: { tabId: tab.id! }, func: pageScan });
    const fields = ((scan.result || []) as Field[]).filter((f) => !f.filled);
    if (!fields.length) throw new Error("No empty fields found on this page.");
    const res = await fetch(`${SERVER}/propose`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Form-Sitter": "1" },
      body: JSON.stringify({ title: tab.title, fields }),
    }).catch(() => { throw new Error("The local server is not answering. Run: npm start"); });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || `server answered ${res.status}`);
    const by = new Map<number, { value: string; why: string }>(data.proposals.map((p: { id: number; value: string; why: string }) => [p.id, p]));
    setRows(fields.map((f) => ({ ...f, value: by.get(f.id)?.value || "", why: by.get(f.id)?.why || "No proposal. Yours to fill.", approved: false })));
    setSource(data.source);
    setPage({ tabId: tab.id!, url: tab.url! });
  });

  const chosen = rows.filter((r) => r.approved && r.value);
  const fill = () => run(async () => {
    const tab = await targetTab();
    if (tab.id !== page!.tabId || tab.url !== page!.url) throw new Error("The page changed since it was read. Read the form again.");
    const [r] = await chrome.scripting.executeScript({
      target: { tabId: tab.id! }, func: pageFill, args: [chosen.map(({ id, label, value }) => ({ id, label, value }))],
    });
    const out = r?.result as { id: number; state: string }[] | undefined;
    if (!out) throw new Error("The page gave no answer.");
    setRows((all) => mark(all, out) as Row[]);
    setMsg("Done. Check the page, then submit it yourself.");
  });

  return (
    <div className="panel">
      <header className="top">
        <div className="mark">FS</div>
        <div><div className="brand">Form Sitter</div><div className="muted small">{source ? `Proposals: ${source}` : "Propose, approve, fill"}</div></div>
      </header>
      <main className="scroll">
        {msg && <div className="msg" role="status">{msg}</div>}
        {!rows.length && <p className="muted">Open a form, then press Read form.</p>}
        {rows.map((r) => (
          <div className={`field ${r.approved ? "on" : ""}`} key={r.id} data-label={r.label}>
            <div className="fhead">
              <label><input type="checkbox" checked={r.approved} disabled={!r.value} onChange={(e) => patch(r.id, { approved: e.target.checked })} />{r.label}</label>
              {r.state && <span className={r.state === "filled" ? "ok" : r.state === "skipped" ? "muted" : "bad"}>{r.state}</span>}
            </div>
            {r.options ? (
              <select value={r.value} onChange={(e) => patch(r.id, { value: e.target.value, approved: false })}>
                <option value="">(none)</option>
                {r.options.map((o) => <option key={o}>{o}</option>)}
              </select>
            ) : r.type === "textarea" ? (
              <textarea rows={4} value={r.value} maxLength={r.maxLength} onChange={(e) => patch(r.id, { value: e.target.value, approved: false })} />
            ) : (
              <input className="text" value={r.value} maxLength={r.maxLength} onChange={(e) => patch(r.id, { value: e.target.value, approved: false })} />
            )}
            <div className="muted small">{r.why}</div>
          </div>
        ))}
      </main>
      <footer className="foot">
        {rows.length > 0 && <button className="primary" disabled={busy || !chosen.length} onClick={fill}>Fill approved ({chosen.length})</button>}
        <button className={rows.length ? "secondary" : "primary"} disabled={busy} onClick={read}>{busy ? "Working…" : "Read form"}</button>
        <div className="footnote">You submit. Form Sitter never does.</div>
      </footer>
    </div>
  );
}
