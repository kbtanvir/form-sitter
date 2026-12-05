// Labels each row after a fill. "filled" is only for a field the page script reports as written;
// a field that was not sent is "skipped", unless an earlier fill already wrote it.
export function mark(rows, out) {
  return rows.map((row) => {
    const s = out.find((o) => o.id === row.id);
    if (s) return { ...row, state: s.state, approved: false };
    return { ...row, state: row.state === "filled" ? "filled" : "skipped" };
  });
}
