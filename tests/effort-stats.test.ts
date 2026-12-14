import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  activeEffortAverage,
  effortPace,
  formatEffortNumber,
  formatEffortNumberWithCommas,
  totalEffort,
} from "../src/effort-stats.ts";
import type { SessionData } from "../src/database.ts";

function session(
  id: string,
  start: Date,
  wordCount: number
): SessionData {
  return {
    schemaVersion: 1,
    session: id,
    start: start.toISOString(),
    type: "count",
    metrics: { wordCount, duration: 0 },
  };
}

describe("Effort formatting", () => {
  it("uses compact status-bar formatting", () => {
    assert.equal(formatEffortNumber(999), "999");
    assert.equal(formatEffortNumber(1000), "1.0k");
    assert.equal(formatEffortNumber(9999), "10.0k");
    assert.equal(formatEffortNumber(10000), "10k");
    assert.equal(formatEffortNumber(1000000), "1.0m");
  });

  it("uses exact comma formatting for tooltips", () => {
    assert.equal(formatEffortNumberWithCommas(999999), "999,999");
    assert.equal(formatEffortNumberWithCommas(1000000), "1,000,000");
  });
});

describe("Effort totals", () => {
  it("adds pending Effort to persisted sessions", () => {
    const clockDate = new Date(2026, 4, 23, 10);
    const sessions = [session("one", clockDate, 100)];

    assert.equal(totalEffort(sessions, 25), 125);
  });
});

describe("active Effort average", () => {
  const clock = () => new Date(2026, 4, 23, 10);

  it("divides by local calendar days for day intervals", () => {
    const sessions = [
      session("one", new Date(2026, 4, 22, 9), 100),
      session("two", new Date(2026, 4, 22, 11), 50),
      session("three", new Date(2026, 4, 23, 9), 50),
    ];

    assert.equal(
      activeEffortAverage(sessions, {
        pendingEffort: 50,
        averageInterval: "day",
        clock,
      }),
      125
    );
  });

  it("divides by distinct Effort sessions for session intervals", () => {
    const sessions = [
      session("one", new Date(2026, 4, 22, 9), 100),
      session("one", new Date(2026, 4, 22, 11), 50),
      session("two", new Date(2026, 4, 23, 9), 50),
    ];

    assert.equal(
      activeEffortAverage(sessions, {
        pendingEffort: 50,
        averageInterval: "session",
        clock,
        currentSessionId: "pending",
      }),
      83
    );
  });

  it("returns the total when no active interval exists", () => {
    assert.equal(
      activeEffortAverage([], {
        averageInterval: "day",
        clock,
      }),
      0
    );
  });
});

describe("Effort pace", () => {
  const clock = () => new Date(2026, 4, 23, 10);

  it("compares the current interval with the previous interval", () => {
    const database = {
      "1999-01-01": [session("old", new Date(2026, 4, 22, 10), 100)],
      "2026-05-23": [session("new", new Date(2026, 4, 23, 10), 150)],
    };

    assert.equal(effortPace(database, "day", { clock }), 50);
  });

  it("returns the current total when the previous interval is empty", () => {
    const database = {
      "2026-05-23": [session("new", new Date(2026, 4, 23, 10), 150)],
    };

    assert.equal(
      effortPace(database, "day", { clock, pendingEffort: 25 }),
      175
    );
  });
});
