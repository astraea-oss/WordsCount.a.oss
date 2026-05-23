import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { countWordsInText } from "../src/word-count.ts";

describe("countWordsInText", () => {
  it("returns zero for blank text", () => {
    assert.equal(countWordsInText(""), 0);
    assert.equal(countWordsInText("   \n\t  "), 0);
  });

  it("counts whitespace-separated words", () => {
    assert.equal(countWordsInText("one two three"), 3);
    assert.equal(countWordsInText("one\ntwo\tthree"), 3);
  });

  it("treats punctuation as part of the surrounding word", () => {
    assert.equal(countWordsInText("Hello, world! It's me."), 4);
  });
});
