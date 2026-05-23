import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { isDatabaseSchema, parseDatabaseJson } from "../src/database.ts";

const validDatabase = {
  "2026-05-23": [
    {
      schemaVersion: 1,
      session: "session-1",
      start: "2026-05-23T10:00:00.000Z",
      type: "count",
      metrics: {
        wordCount: 120,
        duration: 300,
      },
    },
  ],
};

describe("database validation", () => {
  it("accepts a valid database", () => {
    assert.equal(isDatabaseSchema(validDatabase), true);
    assert.deepEqual(parseDatabaseJson(JSON.stringify(validDatabase)), validDatabase);
  });

  it("rejects invalid date keys", () => {
    assert.equal(isDatabaseSchema({ "2026-99-99": [] }), false);
  });

  it("rejects invalid session metrics", () => {
    const invalid = structuredClone(validDatabase);
    invalid["2026-05-23"][0].metrics.wordCount = -1;

    assert.equal(isDatabaseSchema(invalid), false);
  });

  it("throws when imported JSON has the wrong shape", () => {
    assert.throws(() => parseDatabaseJson(JSON.stringify({ nope: true })));
  });
});
