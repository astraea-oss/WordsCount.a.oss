import type { EffortRange } from "./effort-intervals.ts";
import type { AverageIntervalUnit } from "./effort-stats.ts";

export type RangeSetting = "session" | EffortRange;

export type EffortDisplayType =
  | "activeAverage"
  | "total"
  | "pace"
  | "note"
  | "vault";

export interface StatusBarEntry {
  id: string;
  title: string;
  icon?: string;
  type: "count";
  range: RangeSetting;
  displayType: EffortDisplayType;
  averageInterval?: AverageIntervalUnit;
  titleAfterValue?: boolean;
  order: number;
}

export interface PluginSettings {
  statusBarEntries: StatusBarEntry[];
  fontSize: number;
  dataFontSize: number;
  indicatorFontSize: number;
  fontColor: string;
  backgroundColor: string;
  showActiveIndicator: boolean;
}

export const DEFAULT_SETTINGS: PluginSettings = {
  statusBarEntries: [],
  fontSize: 14,
  dataFontSize: 14,
  indicatorFontSize: 10,
  fontColor: "#dcddde",
  backgroundColor: "transparent",
  showActiveIndicator: true,
};

export const RANGE_OPTIONS: Record<RangeSetting, string> = {
  session: "Session",
  hour: "Hour",
  day: "Day",
  week: "Week",
  month: "Month",
  quarter: "Quarter",
  year: "Year",
  total: "Total",
  last24h: "Last 24h",
  last7d: "Last 7d",
  last30d: "Last 30d",
  last90d: "Last 90d",
  last365d: "Last 365d",
};

export const DISPLAY_OPTIONS: Record<EffortDisplayType, string> = {
  total: "Total",
  activeAverage: "Active Average",
  pace: "Pace",
  note: "Note",
  vault: "Vault",
};

export const AVERAGE_INTERVAL_OPTIONS: Record<AverageIntervalUnit, string> = {
  session: "Session",
  minute: "Minute",
  hour: "Hour",
  day: "Day",
  week: "Week",
  month: "Month",
  year: "Year",
};

export function sortStatusBarEntries(
  entries: StatusBarEntry[]
): StatusBarEntry[] {
  return [...entries].sort((a, b) => a.order - b.order);
}

export function reorderStatusBarEntries(
  entries: StatusBarEntry[],
  draggedId: string,
  targetId: string
): StatusBarEntry[] {
  if (draggedId === targetId) return entries;

  const dragged = entries.find((entry) => entry.id === draggedId);
  const target = entries.find((entry) => entry.id === targetId);
  if (!dragged || !target) return entries;

  const draggedOrder = dragged.order;
  const targetOrder = target.order;
  const reordered = entries.filter((entry) => entry.id !== draggedId);
  const newTargetIndex = reordered.findIndex(
    (entry) => entry.id === targetId
  );

  reordered.splice(
    newTargetIndex + (draggedOrder < targetOrder ? 1 : 0),
    0,
    dragged
  );
  return reordered.map((entry, index) => ({ ...entry, order: index }));
}

export function removeStatusBarEntry(
  entries: StatusBarEntry[],
  id: string
): StatusBarEntry[] {
  return entries
    .filter((entry) => entry.id !== id)
    .map((entry, index) => ({ ...entry, order: index }));
}

export function createStatusBarEntry(id: string, order: number): StatusBarEntry {
  return {
    id,
    title: "Words: ",
    type: "count",
    range: "day",
    displayType: "total",
    order,
  };
}
