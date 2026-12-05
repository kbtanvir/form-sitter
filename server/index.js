// Local server. Holds your profile and the API key, so neither one lives in the browser extension.
import express from "express";
import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { askClaude, check, matchOffline } from "./propose.js";

const PORT = Number(process.env.FORM_SITTER_PORT || 38400);
const file = (p) => fileURLToPath(new URL(`../${p}`, import.meta.url));
const profilePath = existsSync(file("profile.json")) ? file("profile.json") : file("examples/sample-profile.json");
const useClaude = Boolean(process.env.ANTHROPIC_API_KEY);

const app = express();

app.use((req, res, next) => {
  if (![`localhost:${PORT}`, `127.0.0.1:${PORT}`].includes(req.headers.host)) return res.status(403).json({ error: "wrong host" });
  next();
});
app.get("/demo", (_req, res) => res.sendFile(file("examples/demo-form.html")));
app.get("/health", (_req, res) => res.json({ ok: true, mode: useClaude ? "claude" : "offline" }));

// Everything below reads the profile: web pages are refused.
app.use((req, res, next) => {
  const origin = req.headers.origin;
  if (origin && !origin.startsWith("moz-extension://")) return res.status(403).json({ error: "web pages may not call this" });
  if (origin) res.set({ "Access-Control-Allow-Origin": origin, "Access-Control-Allow-Headers": "Content-Type, X-Form-Sitter", "Access-Control-Allow-Methods": "POST" });
  if (req.method === "OPTIONS") return res.sendStatus(204);
  if (req.headers["x-form-sitter"] !== "1") return res.status(403).json({ error: "missing X-Form-Sitter header" });
  next();
});
app.use(express.json({ limit: "200kb" }));

app.post("/propose", async (req, res) => {
  const { title = "", fields } = req.body || {};
  if (!Array.isArray(fields) || !fields.length || fields.length > 100) return res.status(400).json({ error: "1 to 100 fields required" });
  try {
    const profile = JSON.parse(readFileSync(profilePath, "utf8"));
    const raw = useClaude ? await askClaude(profile, title, fields) : matchOffline(profile, fields);
    res.json({ source: useClaude ? "Claude" : "offline matching", proposals: check(fields, raw) });
  } catch (e) {
    console.error("propose failed:", e.message);
    res.status(502).json({ error: e.message });
  }
});

app.listen(PORT, "127.0.0.1", (err) => {
  if (err) { console.error(`Cannot listen on port ${PORT}: ${err.message}`); process.exit(1); }
  console.log(`Form Sitter on http://localhost:${PORT} (${useClaude ? "Claude" : "offline"} mode, ${profilePath.endsWith("sample-profile.json") ? "sample profile" : "profile.json"})\nDemo form: http://localhost:${PORT}/demo`);
});
