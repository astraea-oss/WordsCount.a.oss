import {
  Editor,
  MarkdownFileInfo,
  MarkdownView,
  Notice,
  Plugin,
} from "obsidian";
import type { DatabaseSchema } from "./database.ts";
import { VaultDatabaseStore } from "./database-store.ts";
import {
  isDifferentLocalDay,
  localDateKey,
  systemClock,
  collectEffortSessions,
  type EffortRange,
} from "./effort-intervals.ts";
import {
  activeEffortAverage,
  effortPace,
  formatEffortNumberWithCommas,
  totalEffort,
} from "./effort-stats.ts";
import { highestEffortDay } from "./effort-intervals.ts";
import {
  NoteWordCountProvider,
  VaultWordCountProvider,
  type NoteContent,
  type VaultFile,
} from "./counters.ts";
import { EffortStatusBar, EffortTooltip } from "./status-bar.ts";
import {
  sortStatusBarEntries,
  type PluginSettings,
  type StatusBarEntry,
} from "./settings.ts";
import { EffortCounterSettingTab } from "./settings-tab.ts";
import { WordDiffTracker, type FileContentSnapshot } from "./word-diff.ts";
import { countWordsInText } from "./word-count.ts";
import { generateUUID } from "./uuid.ts";

export default class EffortCounterPlugin extends Plugin {
  settings!: PluginSettings;
  database: DatabaseSchema = {};
  selectedTextWordCount: number | null = null;

  private databaseStore!: VaultDatabaseStore;
  private tracker!: WordDiffTracker;
  private noteCounts!: NoteWordCountProvider;
  private vaultCounts!: VaultWordCountProvider;
  private statusBar!: EffortStatusBar;
  private tooltip!: EffortTooltip;
  private currentSession!: string;
  private sessionStartTime!: number;
  private lastFlushTime!: number;
  private lastFlushSuccess = true;
  private leafIds = new WeakMap<object, string>();

  async onload() {
    await this.loadSettings();

    this.databaseStore = new VaultDatabaseStore(
      this.app.vault.adapter,
      `${this.manifest.dir}/database.json`
    );
    this.tracker = new WordDiffTracker(systemClock);
    this.noteCounts = new NoteWordCountProvider(
      () => this.getActiveNote(),
      systemClock
    );
    this.vaultCounts = new VaultWordCountProvider(
      () => this.getVaultFiles(),
      systemClock
    );
    this.tooltip = new EffortTooltip(document);
    this.statusBar = new EffortStatusBar({
      document,
      createItem: () => this.addStatusBarItem(),
      tooltip: this.tooltip,
      style: () => this.getStatusBarStyle(),
      getValue: (entry) => this.computeValue(entry),
      getTooltip: (entry, value) => this.generateTooltip(entry, value),
      renderIndicator: (element) => this.renderActiveIndicator(element),
    });

    await this.loadDatabase();

    this.currentSession = generateUUID();
    this.sessionStartTime = systemClock().getTime();
    this.lastFlushTime = systemClock().getTime();

    this.initializeTrackers();
    this.applySettings();

    this.registerDomEvent(document, "paste", () => {
      this.tracker.markPaste();
    });

    this.registerDomEvent(document, "beforeinput", (event: InputEvent) => {
      if (event.inputType === "insertFromPaste") {
        this.tracker.markPaste();
      }
    });

    this.registerEvent(
      this.app.workspace.on(
        "editor-change",
        (editor: Editor, view: MarkdownView | MarkdownFileInfo) => {
          if (view instanceof MarkdownView) {
            this.handleEditorChange(editor, view);
          }
        }
      )
    );

    this.registerInterval(
      window.setInterval(() => {
        const activeView = this.app.workspace.getActiveViewOfType(MarkdownView);
        if (activeView) {
          this.handleSelectionChange(activeView.editor, activeView);
        }
      }, 100)
    );

    this.registerEvent(
      this.app.workspace.on("file-open", (file) => {
        if (!file) return;

        const view = this.app.workspace.getActiveViewOfType(MarkdownView);
        if (view) {
          this.tracker.setBaseline(file.path, view.editor.getValue());
          this.selectedTextWordCount = null;
          this.refreshAll();
        }
      })
    );

    this.registerEvent(
      this.app.vault.on("create", () => this.refreshAll())
    );
    this.registerEvent(
      this.app.vault.on("delete", () => this.refreshAll())
    );
    this.registerEvent(
      this.app.vault.on("rename", () => this.refreshAll())
    );

    this.registerInterval(
      window.setInterval(() => {
        void this.flushToDatabase();
      }, 5 * 60 * 1000)
    );

    this.registerInterval(
      window.setInterval(() => {
        this.checkMidnight();
      }, 60 * 1000)
    );

    this.addSettingTab(new EffortCounterSettingTab(this.app, this));
    this.register(() => {
      void this.flushToDatabase();
    });
  }

  onunload() {
    this.statusBar?.destroy();
  }

  async loadSettings() {
    this.settings = Object.assign(
      {},
      {
        statusBarEntries: [],
        fontSize: 14,
        dataFontSize: 14,
        indicatorFontSize: 10,
        fontColor: "#dcddde",
        backgroundColor: "transparent",
        showActiveIndicator: true,
      },
      await this.loadData()
    );
  }

  async saveSettings() {
    await this.saveData(this.settings);
  }

  async saveAndApplySettings() {
    await this.saveSettings();
    this.applySettings();
  }

  applySettings() {
    this.statusBar?.setActiveIndicator(this.settings.showActiveIndicator);
    this.statusBar?.setEntries(sortStatusBarEntries(
      this.settings.statusBarEntries
    ));
  }

  refreshAll() {
    this.applySettings();
  }

  async initializeDatabase(): Promise<boolean> {
    const existed = await this.databaseStore.exists();
    if (!existed) {
      await this.databaseStore.initialize();
    }
    return !existed;
  }

  exportDatabaseJson(): string {
    return JSON.stringify(this.database, null, 2);
  }

  async importDatabaseJson(text: string): Promise<void> {
    const database = this.databaseStore.importJson(text);
    this.database = database;
    await this.databaseStore.save(database);
    this.refreshAll();
  }

  private async loadDatabase() {
    try {
      this.database = await this.databaseStore.load();
    } catch (error) {
      console.error("Failed to load word count database:", error);
      new Notice("Failed to load word count database");
    }
  }

  private initializeTrackers() {
    const snapshots: FileContentSnapshot[] = [];
    this.app.workspace.iterateAllLeaves((leaf) => {
      const view = leaf.view;
      if (view instanceof MarkdownView) {
        snapshots.push({
          fileId: this.getTrackingId(view),
          content: view.editor.getValue(),
        });
      }
    });
    this.tracker.initialize(snapshots);
  }

  private getTrackingId(view: MarkdownView): string {
    if (view.file?.path) return view.file.path;

    const leaf = view.leaf;
    let id = this.leafIds.get(leaf);
    if (!id) {
      id = generateUUID();
      this.leafIds.set(leaf, id);
    }
    return id;
  }

  private getActiveNote(): NoteContent | null {
    const view = this.app.workspace.getActiveViewOfType(MarkdownView);
    if (!view?.file) return null;

    return {
      fileId: view.file.path,
      content: view.editor.getValue(),
    };
  }

  private getVaultFiles(): VaultFile[] {
    return this.app.vault.getMarkdownFiles().map((file) => ({
      path: file.path,
      read: () => this.app.vault.cachedRead(file),
    }));
  }

  private handleEditorChange(editor: Editor, view: MarkdownView) {
    const fileId = this.getTrackingId(view);
    const content = editor.getValue();
    const delta = this.tracker.observeEditor(fileId, content);

    this.vaultCounts.notifyContentChanged();
    if (delta > 0) {
      this.refreshAll();
    }
  }

  private handleSelectionChange(editor: Editor, view: MarkdownView) {
    const selection = editor.getSelection();
    const selectedTextWordCount = selection
      ? countWordsInText(selection)
      : null;

    if (this.selectedTextWordCount !== selectedTextWordCount) {
      this.selectedTextWordCount = selectedTextWordCount;
      this.refreshAll();
    }
  }

  private checkMidnight() {
    const now = systemClock();
    const lastFlush = new Date(this.lastFlushTime);

    if (isDifferentLocalDay(now, lastFlush)) {
      void this.flushToDatabase();
    }
  }

  private async flushToDatabase() {
    const pendingEffort = this.tracker.getPendingEffort();
    if (pendingEffort === 0) return;

    try {
      const now = systemClock();
      const sessionData = {
        schemaVersion: 1,
        session: this.currentSession,
        start: new Date(this.sessionStartTime).toISOString(),
        type: "count",
        metrics: {
          wordCount: pendingEffort,
          duration: Math.floor(
            (now.getTime() - this.sessionStartTime) / 1000
          ),
        },
      };

      const dateKey = localDateKey(new Date(sessionData.start));
      this.database[dateKey] ??= [];
      this.database[dateKey].push(sessionData);

      await this.databaseStore.save(this.database);

      this.lastFlushSuccess = true;
      this.lastFlushTime = now.getTime();
      this.tracker.takePendingEffort();

      this.currentSession = generateUUID();
      this.sessionStartTime = now.getTime();

      this.refreshAll();
    } catch (error) {
      console.error("Failed to flush to database:", error);
      this.lastFlushSuccess = false;
      this.refreshAll();
      new Notice("Failed to save word count data");
    }
  }

  private getStatusBarStyle() {
    return {
      fontSize: this.settings.fontSize,
      dataFontSize: this.settings.dataFontSize,
      fontColor: this.settings.fontColor,
      backgroundColor: this.settings.backgroundColor,
    };
  }

  private renderActiveIndicator(element: HTMLElement) {
    const color = this.lastFlushSuccess ? "#a68ff7" : "#ff4444";
    const flushTime = new Date(this.lastFlushTime);
    const hours = String(flushTime.getHours()).padStart(2, "0");
    const minutes = String(flushTime.getMinutes()).padStart(2, "0");

    while (element.firstChild) {
      element.removeChild(element.firstChild);
    }

    const indicatorSpan = document.createElement("span");
    const dot = document.createElement("div");
    dot.className = "effort-counter-indicator-dot";
    indicatorSpan.appendChild(dot);
    indicatorSpan.style.color = color;
    indicatorSpan.style.fontSize = `${this.settings.indicatorFontSize}px`;
    element.appendChild(indicatorSpan);

    const tooltipContent = `Flushed: ${hours}:${minutes}`;
    element.onmouseenter = (event: MouseEvent) => {
      this.tooltip.show(element, tooltipContent, event);
    };
    element.onmouseleave = () => {
      this.tooltip.hide();
    };
  }

  private computeValue(
    entry: StatusBarEntry
  ): number | null | Promise<number | null> {
    const pendingEffort = this.tracker.getPendingEffort();

    if (entry.displayType === "note") {
      return this.noteCounts.count(this.selectedTextWordCount);
    }

    if (entry.displayType === "vault") {
      return this.vaultCounts.get().then((vaultCount) => vaultCount.count);
    }

    if (entry.range === "session") {
      if (pendingEffort === 0) return null;

      switch (entry.displayType) {
        case "total":
          return pendingEffort;
        case "activeAverage":
          return activeEffortAverage([], {
            pendingEffort,
            averageInterval: entry.averageInterval || "day",
            clock: systemClock,
            currentSessionId: this.currentSession,
          });
        case "pace":
          return pendingEffort;
        default:
          return 0;
      }
    }

    const sessions = collectEffortSessions(
      this.database,
      entry.range,
      systemClock
    );
    if (sessions.length === 0 && pendingEffort === 0) {
      return null;
    }

    switch (entry.displayType) {
      case "total":
        return totalEffort(sessions, pendingEffort);
      case "activeAverage":
        return activeEffortAverage(sessions, {
          pendingEffort,
          averageInterval: entry.averageInterval || "day",
          clock: systemClock,
          currentSessionId: this.currentSession,
        });
      case "pace":
        return effortPace(this.database, entry.range, {
          pendingEffort,
          clock: systemClock,
        });
      default:
        return 0;
    }
  }

  private generateTooltip(
    entry: StatusBarEntry,
    value: number | null
  ): string {
    if (value === null) return "No data available";

    const lines = [
      `${formatEffortNumberWithCommas(value)} words`,
      `Display: ${entry.displayType}`,
    ];

    if (entry.displayType === "note") {
      lines.push(
        this.selectedTextWordCount !== null ? "Selected text" : "Current note"
      );
      return lines.join("\n");
    }

    if (entry.displayType === "vault") {
      lines.push("Entire vault");
      const vaultCount = this.vaultCounts.getCurrent();
      if (vaultCount) {
        lines.push(`${vaultCount.fileCount} files`);
      }
      return lines.join("\n");
    }

    lines.splice(1, 0, `Range: ${entry.range}`);

    if (entry.range !== "session") {
      const highestDay = highestEffortDay(
        this.database,
        entry.range,
        systemClock
      );
      if (highestDay) {
        const [year, month, day] = highestDay.date.split("-");
        lines.push(
          `Highest: ${day}-${month}-${year.slice(2)}: ${formatEffortNumberWithCommas(
            highestDay.count
          )}`
        );
      }
    }

    if (entry.displayType === "pace") {
      if (value > 0) {
        lines.push(`+${formatEffortNumberWithCommas(value)} vs last period`);
      } else if (value < 0) {
        lines.push(`${formatEffortNumberWithCommas(value)} vs last period`);
      } else {
        lines.push("Same as last period");
      }
    }

    return lines.join("\n");
  }
}
