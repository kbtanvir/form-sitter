// The server refuses web pages, and the Claude path is checked against a local stand-in for the API.
import test from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createServer } from "node:http";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));
const fields = [
  { id: 0, label: "First name", type: "text" },
  { id: 1, label: "Country", type: "select-one", options: ["Canada", "Japan"] },
];

async function start(t, port, env) {
  const p = spawn("node", ["server/index.js"], { cwd: root, env: { ...process.env, ANTHROPIC_API_KEY: "", ...env, FORM_SITTER_PORT: port } });
  t.after(() => p.kill());
  await new Promise((ok, fail) => { p.stdout.once("data", ok); p.once("exit", () => fail(new Error("server exited"))); });
  return (headers) => fetch(`http://127.0.0.1:${port}/propose`, { method: "POST", headers: { "Content-Type": "application/json", ...headers }, body: JSON.stringify({ fields }) });
}

test("web pages and header-less callers are refused; offline mode proposes", async (t) => {
  const post = await start(t, "38417", {});
  assert.equal((await post({})).status, 403);
  assert.equal((await post({ "X-Form-Sitter": "1", Origin: "https://example.com" })).status, 403);
  const ok = await (await post({ "X-Form-Sitter": "1" })).json();
  assert.deepEqual(ok.proposals.map((p) => p.value), ["Sam", "Canada"]);
});

test("Claude mode: replies that do not fit the form are dropped", async (t) => {
  let sent;
  const api = createServer((req, res) => {
    let body = "";
    req.on("data", (c) => (body += c));
    req.on("end", () => {
      sent = JSON.parse(body);
      const text = JSON.stringify({ proposals: [{ id: 0, value: "Sam", why: "w" }, { id: 1, value: "Atlantis", why: "w" }, { id: 9, value: "x", why: "w" }] });
      res.writeHead(200, { "content-type": "application/json" });
      res.end(JSON.stringify({ id: "msg_test", type: "message", role: "assistant", model: sent.model, content: [{ type: "text", text }], stop_reason: "end_turn", usage: { input_tokens: 1, output_tokens: 1 } }));
    });
  });
  await new Promise((r) => api.listen(0, "127.0.0.1", r));
  t.after(() => api.close());
  const post = await start(t, "38418", { ANTHROPIC_API_KEY: "test-placeholder", ANTHROPIC_BASE_URL: `http://127.0.0.1:${api.address().port}` });
  const out = await (await post({ "X-Form-Sitter": "1" })).json();
  assert.deepEqual(out.proposals?.map((p) => p.id), [0], JSON.stringify(out));
  assert.equal(sent.output_config.format.type, "json_schema");
});
