// Runs inside the open page. Lists the fields that may be proposed for. Reads only.
// It does not send current field values: only whether a field is already filled.
// Must stay self-contained: scripting.executeScript serialises this one function.
export function pageScan() {
  const kinds = ["text", "email", "tel", "url", "number", "textarea", "select-one"];
  return [...document.querySelectorAll("input, textarea, select")].flatMap((el, id) => {
    if (!kinds.includes(el.type) || el.disabled || el.readOnly || !el.getClientRects().length) return [];
    if (/\bcc-|password|one-time-code/.test(el.getAttribute("autocomplete") || "")) return [];
    const label = [...(el.labels || [])].map((l) => [...l.childNodes].filter((n) => !n.contains?.(el)).map((n) => n.textContent).join(" ")).join(" ")
      || el.getAttribute("aria-label") || el.placeholder || el.name || "";
    if (!label.trim()) return [];
    const options = el.type === "select-one" ? [...el.options].filter((o) => o.value && !o.disabled).map((o) => o.value) : undefined;
    const filled = el.type === "select-one" ? el.value !== "" : el.value.trim() !== "";
    return [{ id, label: label.replace(/\s+/g, " ").trim().slice(0, 200), type: el.type, maxLength: el.maxLength > 0 ? el.maxLength : undefined, options, filled }];
  });
}
