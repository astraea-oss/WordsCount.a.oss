import { countWordsInText } from "./word-count.ts";
import type { Clock } from "./effort-intervals.ts";

export interface NoteContent {
  fileId: string;
  content: string;
}

export class NoteWordCountProvider {
  private cache = new Map<
    string,
    { content: string; count: number; timestamp: number }
  >();
  private readonly source: () => NoteContent | null;
  private readonly clock: Clock;
  private readonly cacheTtlMs: number;

  constructor(
    source: () => NoteContent | null,
    clock: Clock,
    cacheTtlMs = 2000
  ) {
    this.source = source;
    this.clock = clock;
    this.cacheTtlMs = cacheTtlMs;
  }

  count(selectedWordCount?: number | null): number | null {
    if (selectedWordCount !== null && selectedWordCount !== undefined) {
      return selectedWordCount;
    }

    const note = this.source();
    if (!note) return null;

    const now = this.clock().getTime();
    const cached = this.cache.get(note.fileId);
    if (
      cached &&
      cached.content === note.content &&
      now - cached.timestamp < this.cacheTtlMs
    ) {
      return cached.count;
    }

    const count = countWordsInText(note.content);
    this.cache.set(note.fileId, {
      content: note.content,
      count,
      timestamp: now,
    });
    return count;
  }

  forget(fileId: string): void {
    this.cache.delete(fileId);
  }
}

export interface VaultFile {
  path: string;
  read(): Promise<string>;
}

export interface VaultCount {
  count: number;
  fileCount: number;
  version: number;
}

export class VaultWordCountProvider {
  private cache: {
    count: number;
    timestamp: number;
    fileCount: number;
  } | null = null;
  private contentChanged = false;
  private requestVersion = 0;
  private readonly files: () => VaultFile[];
  private readonly clock: Clock;
  private readonly cacheTtlMs: number;
  private readonly yieldToUi: () => Promise<void>;

  constructor(
    files: () => VaultFile[],
    clock: Clock,
    cacheTtlMs = 30000,
    yieldToUi: () => Promise<void> = () =>
      new Promise((resolve) => setTimeout(resolve, 0))
  ) {
    this.files = files;
    this.clock = clock;
    this.cacheTtlMs = cacheTtlMs;
    this.yieldToUi = yieldToUi;
  }

  notifyContentChanged(): void {
    this.contentChanged = true;
  }

  async get(): Promise<VaultCount> {
    const version = ++this.requestVersion;
    const vaultFiles = this.files();
    const fileCount = vaultFiles.length;
    const now = this.clock().getTime();

    if (
      this.cache &&
      !this.contentChanged &&
      now - this.cache.timestamp < this.cacheTtlMs &&
      this.cache.fileCount === fileCount
    ) {
      return { ...this.cache, version };
    }

    const count = await this.countFiles(vaultFiles);
    const result = { count, fileCount, version };

    if (this.requestVersion === version) {
      this.cache = {
        count,
        timestamp: now,
        fileCount,
      };
      this.contentChanged = false;
    }

    return result;
  }

  getCurrent(): VaultCount | null {
    return this.cache ? { ...this.cache, version: this.requestVersion } : null;
  }

  private async countFiles(files: VaultFile[]): Promise<number> {
    let count = 0;
    const chunkSize = 50;

    for (let index = 0; index < files.length; index += chunkSize) {
      const chunk = files.slice(index, index + chunkSize);
      for (const file of chunk) {
        try {
          const content = await file.read();
          count += countWordsInText(content);
        } catch (error) {
          console.error(`Failed to read file ${file.path}:`, error);
        }
      }

      if (index + chunkSize < files.length) {
        await this.yieldToUi();
      }
    }

    return count;
  }
}
