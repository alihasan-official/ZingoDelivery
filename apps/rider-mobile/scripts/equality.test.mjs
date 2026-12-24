import test from "node:test";
import assert from "node:assert/strict";

import { dataEqual, sameSet } from "../src/rider/equality.ts";

test("dataEqual treats nested objects with different key order as equal", () => {
  assert.equal(
    dataEqual(
      { a: 1, b: [2, { c: 3, d: "x" }] },
      { b: [2, { d: "x", c: 3 }], a: 1 },
    ),
    true,
  );
});

test("dataEqual detects changed row data and changed array order", () => {
  assert.equal(
    dataEqual(
      [{ id: "a", rider_cost: 10 }],
      [{ id: "a", rider_cost: 11 }],
    ),
    false,
  );
  assert.equal(dataEqual(["a", "b"], ["b", "a"]), false);
});

test("dataEqual compares Maps and Sets by contents", () => {
  assert.equal(dataEqual(new Map([["x", 1]]), new Map([["x", 1]])), true);
  assert.equal(dataEqual(new Map([["x", 1]]), new Map([["x", 2]])), false);
  assert.equal(dataEqual(new Set(["a", "b"]), new Set(["b", "a"])), true);
  assert.equal(dataEqual(new Set(["a"]), new Set(["a", "b"])), false);
});

test("sameSet ignores insertion order and detects membership changes", () => {
  assert.equal(sameSet(new Set(["a", "b"]), new Set(["b", "a"])), true);
  assert.equal(sameSet(new Set(["a"]), new Set(["a", "b"])), false);
});
