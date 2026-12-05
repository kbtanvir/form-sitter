// Runs inside the open page. Puts approved values into fields and nothing else: it never presses a
// button, sends a key or sends a form. tests/no-submit.test.mjs holds it to that.
// Must stay self-contained: scripting.executeScript serialises this one function.
export function pageFill(approved) {
  const all = [...document.querySelectorAll("input, textarea, select")];
  const kinds = ["text", "email", "tel", "url", "number", "textarea", "select-one"];
  return approved.map(({ id, label, value }) => {
    const el = all[id];
    const names = el && [...(el.labels || [])].map((l) => l.textContent).join(" ") + " " + (el.getAttribute("aria-label") || "") + " " + (el.placeholder || "") + " " + (el.name || "");
    const squash = (s) => s.replace(/\s+/g, "");
    if (!el || !kinds.includes(el.type) || el.disabled || el.readOnly || !squash(names).includes(squash(label))) return { id, state: "field changed" };
    if (el.value === value) return { id, state: "filled" };
    if (el.value !== "") return { id, state: "left alone: not empty" };
    if (el.type === "select-one" && ![...el.options].some((o) => o.value === value)) return { id, state: "no such option" };
    const proto = { INPUT: HTMLInputElement, TEXTAREA: HTMLTextAreaElement, SELECT: HTMLSelectElement }[el.tagName].prototype;
    Object.getOwnPropertyDescriptor(proto, "value").set.call(el, value);
    el.dispatchEvent(new Event("input", { bubbles: true }));
    el.dispatchEvent(new Event("change", { bubbles: true }));
    return { id, state: el.value === value ? "filled" : "rejected by the field" };
  });
}
