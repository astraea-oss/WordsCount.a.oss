import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  NoteWordCountProvider,
  VaultWordCountProvider,
  type VaultFile,
} from "../src/counters.ts";

function advancingClock(): { clock: () => Date; advance: (ms: number) => void } {
  let now = 1000;
  return {
    clock: () => new Date(now),
    advance: (ms: number) => {
      now += ms;
    },
  };
}

describe("NoteWordCountProvider", () => {
  it("returns selected text instead of the note", () => {
    const { clock } = advancingClock();
    let note = { fileId: "a", content: "one two three" };
    const provider = new NoteWordCountProvider(() => note, clock);

    assert.equal(provider.count(12), 12);
    assert.equal(provider.count(null), 3);
  });

  it("caches an unchanged note", () => {
    const { clock, advance } = advancingClock();
    let note = { fileId: "a", content: "one two three" };
    const provider = new NoteWordCountProvider(() => note, clock);

    assert.equal(provider.count(), 3);
    advance(1000);
    assert.equal(provider.count(), 3);
  });

  it("recounts when the note content changes", () => {
    const { clock } = advancingClock();
    let note = { fileId: "a", content: "one two three" };
    const provider = new NoteWordCountProvider(() => note, clock);

    assert.equal(provider.count(), 3);
    note = { fileId: "a", content: "one two three four five" };
    assert.equal(provider.count(), 5);
  });

  it("recounts after the cache expires", () => {
    const { clock, advance } = advancingClock();
    let note = { fileId: "a", content: "one two three" };
    const provider = new NoteWordCountProvider(() => note, clock);

    assert.equal(provider.count(), 3);
    advance(2000);
    note = { fileId: "a", content: "one two three four" };
    assert.equal(provider.count(), 4);
  });

  it("returns null with no active note", () => {
    const { clock } = advancingClock();
    const provider = new NoteWordCountProvider(() => null, clock);

    assert.equal(provider.count(), null);
  });
});

describe("VaultWordCountProvider", () => {
  function file(path: string, content: string, delayMs = 0): VaultFile {
    return {
      path,
      read: async () => {
        if (delayMs > 0) {
          await new Promise((resolve) => setTimeout(resolve, delayMs));
        }
        return content;
      },
    };
  }

  it("caches an unchanged vault", async () => {
    const { clock } = advancingClock();
    let files = [file("a", "one two"), file("b", "three")];
    const provider = new VaultWordCountProvider(() => files, clock);

    const first = await provider.get();
    const second = await provider.get();

    assert.equal(first.count, 3);
    assert.equal(second.count, 3);
  });

  it("does not rescan on rename when the file count is unchanged", async () => {
    const { clock } = advancingClock();
    let files = [file("a", "one two"), file("b", "three")];
    const provider = new VaultWordCountProvider(() => files, clock);
    await provider.get();

    files = [file("renamed", "one two"), file("b", "three")];
    const renamed = await provider.get();

    assert.equal(renamed.count, 3);
  });

  it("recounts when content changes", async () => {
    const { clock } = advancingClock();
    let files = [file("a", "one two"), file("b", "three")];
    const provider = new VaultWordCountProvider(() => files, clock);
    await provider.get();

    files = [file("a", "one two three four five"), file("b", "three")];
    provider.notifyContentChanged();
    const updated = await provider.get();

    assert.equal(updated.count, 6);
  });

  it("recounts when the file count changes", async () => {
    const { clock } = advancingClock();
    let files = [file("a", "one two")];
    const provider = new VaultWordCountProvider(() => files, clock);
    await provider.get();

    files = [file("a", "one two"), file("b", "three")];
    const updated = await provider.get();

    assert.equal(updated.count, 3);
  });

  it("does not let an older request overwrite a newer cached result", async () => {
    const { clock } = advancingClock();
    let files = [file("a", "old", 50)];
    const provider = new VaultWordCountProvider(() => files, clock);

    const older = provider.get();
    files = [file("a", "newer")];
    provider.notifyContentChanged();
    const newer = await provider.get();
    await older;

    const current = provider.getCurrent();
    assert.equal(newer.version, 2);
    assert.equal(current?.count, 1);
  });
});
