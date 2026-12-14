import { countWordsInText } from "./word-count.ts";
import type { Clock } from "./effort-intervals.ts";

export interface FileContentSnapshot {
  fileId: string;
  content: string;
}

export class WordDiffTracker {
  private baselines = new Map<string, string>();
  private baselineWordCounts = new Map<string, number>();
  private pendingEffort = 0;
  private pasteIgnoreUntil = -1;
  private readonly clock: Clock;
  private readonly pasteWindowMs: number;

  constructor(clock: Clock, pasteWindowMs = 1000) {
    this.clock = clock;
    this.pasteWindowMs = pasteWindowMs;
  }

  initialize(snapshots: FileContentSnapshot[]): void {
    this.baselines.clear();
    this.baselineWordCounts.clear();

    for (const snapshot of snapshots) {
      this.setBaseline(snapshot.fileId, snapshot.content);
    }
  }

  setBaseline(fileId: string, content: string): void {
    this.baselines.set(fileId, content);
    this.baselineWordCounts.set(fileId, countWordsInText(content));
  }

  forget(fileId: string): void {
    this.baselines.delete(fileId);
    this.baselineWordCounts.delete(fileId);
  }

  markPaste(): void {
    this.pasteIgnoreUntil = this.clock().getTime() + this.pasteWindowMs;
  }

  isRecentPaste(): boolean {
    return this.clock().getTime() <= this.pasteIgnoreUntil;
  }

  getPendingEffort(): number {
    return this.pendingEffort;
  }

  takePendingEffort(): number {
    const pendingEffort = this.pendingEffort;
    this.pendingEffort = 0;
    return pendingEffort;
  }

  observeEditor(fileId: string, content: string): number {
    const baseline = this.baselines.get(fileId);
    if (baseline === undefined) {
      this.setBaseline(fileId, content);
      return 0;
    }

    const currentCount = countWordsInText(content);

    if (this.isRecentPaste()) {
      this.setBaseline(fileId, content);
      return 0;
    }

    const previousCount =
      this.baselineWordCounts.get(fileId) ?? countWordsInText(baseline);
    const delta = currentCount - previousCount;

    this.setBaseline(fileId, content);

    if (delta <= 0) return 0;

    this.pendingEffort += delta;
    return delta;
  }
}
