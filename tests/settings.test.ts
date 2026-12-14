import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  createStatusBarEntry,
  reorderStatusBarEntries,
  sortStatusBarEntries,
} from "../src/settings.ts";
import type { StatusBarEntry } from "../src/settings.ts";

function entry(id: string, order: number): StatusBarEntry {
  return {
    ...createStatusBarEntry(id, order),
    id,
    order,
  };
}

describe("status bar entry settings", () => {
  it("sorts entries by order", () => {
    assert.deepEqual(
      sortStatusBarEntries([entry("c", 2), entry("a", 0), entry("b", 1)]).map(
        (entry) => entry.id
      ),
      ["a", "b", "c"]
    );
  });

  it("moves an entry before an earlier target", () => {
    const reordered = reorderStatusBarEntries(
      [entry("a", 0), entry("b", 1), entry("c", 2)],
      "c",
      "a"
    );

    assert.deepEqual(reordered.map((entry) => entry.id), ["c", "a", "b"]);
    assert.deepEqual(reordered.map((entry) => entry.order), [0, 1, 2]);
  });

  it("moves an entry after a later target", () => {
    const reordered = reorderStatusBarEntries(
      [entry("a", 0), entry("b", 1), entry("c", 2)],
      "a",
      "c"
    );

    assert.deepEqual(reordered.map((entry) => entry.id), ["b", "c", "a"]);
    assert.deepEqual(reordered.map((entry) => entry.order), [0, 1, 2]);
  });

  it("ignores a self-reorder", () => {
    const entries = [entry("a", 0), entry("b", 1)];

    assert.deepEqual(reorderStatusBarEntries(entries, "a", "a"), entries);
  });
});
