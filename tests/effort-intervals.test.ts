import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  collectEffortSessions,
  effortIntervalKey,
  effortRangeBounds,
  effortSessionTotal,
  highestEffortDay,
  localDateKey,
  startOfLocalDay,
  startOfLocalWeek,
  type EffortSessionLike,
} from "../src/effort-intervals.ts";

function localDate(
  year: number,
  monthIndex: number,
  day: number,
  hour = 12,
  minute = 0
): Date {
  return new Date(year, monthIndex, day, hour, minute, 0, 0);
}

function session(start: Date, wordCount: number): EffortSessionLike {
  return {
    start: start.toISOString(),
    metrics: { wordCount },
  };
}

describe("Effort interval keys", () => {
  it("uses the local calendar day", () => {
    const lateEvening = localDate(2026, 4, 23, 23, 59);
    const justAfterMidnight = localDate(2026, 4, 24, 0, 1);

    assert.equal(localDateKey(lateEvening), "2026-05-23");
    assert.equal(localDateKey(justAfterMidnight), "2026-05-24");
  });

  it("groups by the selected interval", () => {
    const date = localDate(2026, 4, 23, 10, 30);

    assert.equal(effortIntervalKey(date, "day"), "2026-05-23");
    assert.equal(effortIntervalKey(date, "month"), "2026-05");
    assert.equal(effortIntervalKey(date, "year"), "2026");
    assert.equal(
      effortIntervalKey(date, "week"),
      localDateKey(startOfLocalWeek(date))
    );
  });
});

describe("Effort interval bounds", () => {
  const clock = () => localDate(2026, 4, 23, 10, 30);

  it("bounds a local day at local midnight", () => {
    const { startDate, endDate } = effortRangeBounds("day", clock);

    assert.deepEqual(startDate, startOfLocalDay(clock()));
    assert.deepEqual(endDate, clock());
  });

  it("bounds a local week starting on Sunday", () => {
    const { startDate, endDate } = effortRangeBounds("week", clock);

    assert.equal(startDate.getDay(), 0);
    assert.deepEqual(startDate, startOfLocalWeek(clock()));
    assert.deepEqual(endDate, clock());
  });

  it("bounds rolling ranges from the current instant", () => {
    const { startDate, endDate } = effortRangeBounds("last7d", clock);

    assert.equal(
      endDate.getTime() - startDate.getTime(),
      7 * 24 * 60 * 60 * 1000
    );
  });
});

describe("collectEffortSessions", () => {
  const clock = () => localDate(2026, 4, 23, 10, 30);

  it("groups sessions by their start timestamp rather than the legacy bucket key", () => {
    const database = {
      "1999-01-01": [session(localDate(2026, 4, 23, 9), 100)],
      "2026-05-23": [session(localDate(2025, 0, 1), 50)],
    };

    const sessions = collectEffortSessions(database, "day", clock);
    assert.equal(sessions.length, 1);
    assert.equal(sessions[0].metrics.wordCount, 100);
  });

  it("includes all sessions for the total range", () => {
    const database = {
      "1999-01-01": [session(new Date(Date.UTC(2000, 0, 1)), 10)],
      "2026-05-23": [session(clock(), 20)],
    };

    const sessions = collectEffortSessions(database, "total", clock);
    assert.equal(sessions.length, 2);
    assert.equal(effortSessionTotal(sessions), 30);
  });
});

describe("highestEffortDay", () => {
  it("totals sessions by their local start day", () => {
    const clock = () => localDate(2026, 4, 23, 10);
    const database = {
      "1999-01-01": [session(localDate(2026, 4, 23, 9), 100)],
      "2026-05-23": [session(localDate(2026, 4, 22), 200)],
    };

    assert.deepEqual(highestEffortDay(database, "day", clock), {
      date: "2026-05-23",
      count: 100,
    });
  });

  it("returns null when the range has no sessions", () => {
    const clock = () => localDate(2026, 4, 23, 10);

    assert.equal(highestEffortDay({}, "day", clock), null);
  });
});
