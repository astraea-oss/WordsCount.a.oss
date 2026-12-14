import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  buildEntrySpans,
  formatStatusBarValue,
  preserveStatusBarSpaces,
} from "../src/status-bar.ts";
import type { StatusBarEntry } from "../src/settings.ts";

const style = {
  fontSize: 14,
  dataFontSize: 16,
  fontColor: "#ffffff",
  backgroundColor: "transparent",
};

function entry(overrides: Partial<StatusBarEntry> = {}): StatusBarEntry {
  return {
    id: "entry",
    title: "Words: ",
    type: "count",
    range: "day",
    displayType: "total",
    order: 0,
    ...overrides,
  };
}

describe("status bar rendering", () => {
  it("preserves spaces", () => {
    assert.equal(preserveStatusBarSpaces("Words: 12"), "Words:\u00A012");
  });

  it("formats null as noData", () => {
    assert.equal(formatStatusBarValue(null), "noData");
    assert.equal(formatStatusBarValue(12500), "13k");
  });

  it("builds title-before-value spans", () => {
    const spans = buildEntrySpans(entry({ icon: "✍" }), "1.2k", style);

    assert.deepEqual(spans, [
      { text: "✍ ", fontSize: 14 },
      { text: "Words:\u00A0", fontSize: 14 },
      { text: "1.2k", fontSize: 16 },
    ]);
  });

  it("builds title-after-value spans", () => {
    const spans = buildEntrySpans(
      entry({ titleAfterValue: true, icon: "✍" }),
      "1.2k",
      style
    );

    assert.deepEqual(spans, [
      { text: "✍ ", fontSize: 14 },
      { text: "1.2k", fontSize: 16 },
      { text: "Words:\u00A0", fontSize: 14 },
    ]);
  });

  it("omits the icon when one is not configured", () => {
    const spans = buildEntrySpans(entry(), "123", style);

    assert.deepEqual(spans, [
      { text: "Words:\u00A0", fontSize: 14 },
      { text: "123", fontSize: 16 },
    ]);
  });
});
