import test from "node:test";
import assert from "node:assert/strict";
import { mark } from "../extension/src/fill/mark.js";

test("only fields reported as written are labelled filled", () => {
  const first = mark([{ id: 0 }, { id: 1 }, { id: 2 }], [{ id: 0, state: "filled" }, { id: 2, state: "left alone: not empty" }]);
  assert.deepEqual(first.map((r) => r.state), ["filled", "skipped", "left alone: not empty"]);
  const second = mark(first, [{ id: 1, state: "filled" }]);
  assert.deepEqual(second.map((r) => r.state), ["filled", "filled", "skipped"]);
});
