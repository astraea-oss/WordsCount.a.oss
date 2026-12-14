import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { WordDiffTracker } from "../src/word-diff.ts";

function trackerAt(time = 0): {
  tracker: WordDiffTracker;
  advance: (ms: number) => void;
} {
  let now = time;
  const tracker = new WordDiffTracker(() => new Date(now));

  return {
    tracker,
    advance: (ms: number) => {
      now += ms;
    },
  };
}

describe("WordDiffTracker", () => {
  it("counts only new typed words", () => {
    const { tracker } = trackerAt();

    tracker.setBaseline("file-a", "one two");
    tracker.observeEditor("file-a", "one two three four");

    assert.equal(tracker.getPendingEffort(), 2);
  });

  it("does not count deletions", () => {
    const { tracker } = trackerAt();

    tracker.setBaseline("file-a", "one two three");
    tracker.observeEditor("file-a", "one");

    assert.equal(tracker.getPendingEffort(), 0);
  });

  it("establishes a baseline for newly observed files", () => {
    const { tracker } = trackerAt();

    assert.equal(tracker.observeEditor("file-a", "existing words"), 0);
    assert.equal(tracker.observeEditor("file-a", "existing words plus"), 1);
  });

  it("keeps files separate", () => {
    const { tracker } = trackerAt();

    tracker.setBaseline("file-a", "one");
    tracker.setBaseline("file-b", "one");
    tracker.observeEditor("file-a", "one two three");

    assert.equal(tracker.getPendingEffort(), 2);
    assert.equal(tracker.observeEditor("file-b", "one"), 0);
  });

  it("ignores word-count changes in the paste window", () => {
    const { tracker, advance } = trackerAt();

    tracker.setBaseline("file-a", "one two");
    tracker.markPaste();
    tracker.observeEditor("file-a", "one two pasted words more");

    assert.equal(tracker.getPendingEffort(), 0);

    advance(1001);
    tracker.observeEditor("file-a", "one two pasted words more typed");

    assert.equal(tracker.getPendingEffort(), 1);
  });

  it("counts after the paste window expires", () => {
    const { tracker, advance } = trackerAt();

    tracker.setBaseline("file-a", "one two");
    tracker.markPaste();
    advance(1001);
    tracker.observeEditor("file-a", "one two pasted words");

    assert.equal(tracker.getPendingEffort(), 2);
  });

  it("consumes pending Effort exactly once", () => {
    const { tracker } = trackerAt();

    tracker.setBaseline("file-a", "one");
    tracker.observeEditor("file-a", "one two three");

    assert.equal(tracker.takePendingEffort(), 2);
    assert.equal(tracker.takePendingEffort(), 0);
  });

  it("forgets closed files", () => {
    const { tracker } = trackerAt();

    tracker.setBaseline("file-a", "one");
    tracker.forget("file-a");

    assert.equal(tracker.observeEditor("file-a", "one two"), 0);
  });
});
