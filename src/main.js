"use strict";
var __defProp = Object.defineProperty;
var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __hasOwnProp = Object.prototype.hasOwnProperty;
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, { get: all[name], enumerable: true });
};
var __copyProps = (to, from, except, desc) => {
  if (from && typeof from === "object" || typeof from === "function") {
    for (let key of __getOwnPropNames(from))
      if (!__hasOwnProp.call(to, key) && key !== except)
        __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
  }
  return to;
};
var __toCommonJS = (mod) => __copyProps(__defProp({}, "__esModule", { value: true }), mod);

// src/main.ts
var main_exports = {};
__export(main_exports, {
  default: () => EffortCounterPlugin
});
module.exports = __toCommonJS(main_exports);
var import_obsidian = require("obsidian");
function generateUUID() {
  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, function(c) {
    const r = Math.random() * 16 | 0;
    const v = c === "x" ? r : r & 3 | 8;
    return v.toString(16);
  });
}
var DEFAULT_SETTINGS = {
  statusBarEntries: [],
  fontSize: 14,
  dataFontSize: 14,
  fontColor: "#dcddde",
  backgroundColor: "transparent",
  showActiveIndicator: true
};
var EffortCounterPlugin = class extends import_obsidian.Plugin {
  constructor() {
    super(...arguments);
    this.database = {};
    this.memoryWordCount = 0;
    this.statusBarElements = /* @__PURE__ */ new Map();
    this.activeIndicator = null;
    this.lastFlushSuccess = true;
    this.computedCache = /* @__PURE__ */ new Map();
    this.lastContentMap = /* @__PURE__ */ new Map();
    this.tooltipElement = null;
    this.vaultWordCountCache = null;
    this.noteWordCountCache = /* @__PURE__ */ new Map();
    this.selectedTextWordCount = null;
  }
  async onload() {
    this.injectStyles();
    this.createTooltipElement();
    await this.loadSettings();
    await this.loadDatabase();
    this.currentSession = generateUUID();
    this.sessionStartTime = Date.now();
    this.lastFlushTime = Date.now();
    this.setupStatusBar();
    this.app.workspace.iterateAllLeaves((leaf) => {
      if (leaf.view instanceof import_obsidian.MarkdownView) {
        const editor = leaf.view.editor;
        const filePath = leaf.view.file?.path || "unknown";
        const content = editor.getValue();
        this.lastContentMap.set(filePath, content);
      }
    });
    this.registerEvent(
      this.app.workspace.on("editor-change", (editor, view) => {
        this.handleEditorChange(editor, view);
      })
    );
    this.registerEvent(
      this.app.workspace.on("editor-change", (editor, view) => {
        this.handleSelectionChange(editor, view);
      })
    );
    this.registerInterval(
      window.setInterval(() => {
        const activeView = this.app.workspace.getActiveViewOfType(import_obsidian.MarkdownView);
        if (activeView) {
          this.handleSelectionChange(activeView.editor, activeView);
        }
      }, 100)
      // Check every 100ms for selection changes
    );
    this.registerEvent(
      this.app.workspace.on("file-open", (file) => {
        if (file) {
          const leaf = this.app.workspace.getActiveViewOfType(import_obsidian.MarkdownView);
          if (leaf) {
            const editor = leaf.editor;
            const filePath = file.path;
            const content = editor.getValue();
            this.lastContentMap.set(filePath, content);
            this.invalidateNoteCache(filePath);
          }
        }
      })
    );
    this.registerEvent(
      this.app.vault.on("create", () => {
        this.invalidateVaultCache();
      })
    );
    this.registerEvent(
      this.app.vault.on("delete", () => {
        this.invalidateVaultCache();
      })
    );
    this.registerEvent(
      this.app.vault.on("rename", () => {
        this.invalidateVaultCache();
      })
    );
    this.flushInterval = window.setInterval(() => {
      this.flushToDatabase();
    }, 5 * 60 * 1e3);
    this.midnightCheckInterval = window.setInterval(() => {
      this.checkMidnight();
    }, 60 * 1e3);
    this.addSettingTab(new EffortCounterSettingTab(this.app, this));
    this.register(() => {
      this.flushToDatabase();
    });
  }
  onunload() {
    clearInterval(this.flushInterval);
    clearInterval(this.midnightCheckInterval);
    this.flushToDatabase();
    this.statusBarElements.forEach((el) => {
      if (el && el.parentNode) {
        el.parentNode.removeChild(el);
      }
    });
    this.statusBarElements.clear();
    if (this.activeIndicator && this.activeIndicator.parentNode) {
      this.activeIndicator.parentNode.removeChild(this.activeIndicator);
      this.activeIndicator = null;
    }
    if (this.tooltipElement && this.tooltipElement.parentNode) {
      this.tooltipElement.parentNode.removeChild(this.tooltipElement);
      this.tooltipElement = null;
    }
    const styleElement = document.getElementById("effort-counter-styles");
    if (styleElement && styleElement.parentNode) {
      styleElement.parentNode.removeChild(styleElement);
    }
  }
  createTooltipElement() {
    this.tooltipElement = document.createElement("div");
    this.tooltipElement.className = "effort-counter-tooltip";
    document.body.appendChild(this.tooltipElement);
  }
  showTooltip(element, content, event) {
    if (!this.tooltipElement) return;
    this.tooltipElement.textContent = content;
    this.tooltipElement.classList.add("show");
    const rect = element.getBoundingClientRect();
    const tooltipRect = this.tooltipElement.getBoundingClientRect();
    let left = rect.left + rect.width / 2 - tooltipRect.width / 2;
    let top = rect.top - tooltipRect.height - 10;
    const padding = 10;
    if (left < padding) left = padding;
    if (left + tooltipRect.width > window.innerWidth - padding) {
      left = window.innerWidth - tooltipRect.width - padding;
    }
    if (top < padding) {
      top = rect.bottom + 10;
      this.tooltipElement.style.setProperty("--arrow-flip", "1");
    } else {
      this.tooltipElement.style.removeProperty("--arrow-flip");
    }
    this.tooltipElement.style.left = `${left}px`;
    this.tooltipElement.style.top = `${top}px`;
  }
  hideTooltip() {
    if (this.tooltipElement) {
      this.tooltipElement.classList.remove("show");
    }
  }
  injectStyles() {
    const style = document.createElement("style");
    style.id = "effort-counter-styles";
    style.textContent = `
			/* Effort Counter Plugin Styles */
			
			.status-bar-entries {
				display: flex;
				flex-direction: column;
				gap: 1rem;
				margin-top: 1rem;
			}
			
			.status-bar-entry {
				border: 1px solid var(--background-modifier-border);
				border-radius: 4px;
				padding: 1rem;
				background-color: var(--background-secondary);
			}
			
			.status-bar-entry .setting-item {
				border-top: none;
				padding: 0.5rem 0;
			}
			
			.status-bar-entry .setting-item-info {
				display: none;
			}
			
			.status-bar-entry .setting-item-control {
				flex: 1;
			}
			
			.status-bar-entry-row {
				display: grid;
				grid-template-columns: auto 1fr 1fr 1fr 1fr auto auto;
				gap: 0.5rem;
				align-items: center;
				padding: 0.75rem;
				border: 1px solid var(--background-modifier-border);
				border-radius: 4px;
				background-color: var(--background-secondary);
				margin-bottom: 0.5rem;
			}
			
			.status-bar-entry-row label {
				font-size: 11px;
				color: var(--text-muted);
				margin-bottom: 2px;
				display: block;
			}
			
			.status-bar-entry-row .field-disabled {
				opacity: 0.4;
				pointer-events: none;
			}
			
			.status-bar-entry-row .drag-handle {
				cursor: grab;
				opacity: 0.5;
				font-size: 16px;
				user-select: none;
			}
			
			.status-bar-entry-row .drag-handle:hover {
				opacity: 1;
			}
			
			.status-bar-entry-row input[type="text"],
			.status-bar-entry-row select {
				width: 100%;
			}
			
			.status-bar-entry-row .delete-btn {
				padding: 4px 8px;
				font-size: 12px;
			}
			
			.status-bar-entry hr {
				margin-top: 1rem;
				border: none;
				border-top: 1px solid var(--background-modifier-border);
			}
			
			/* Status bar item styling */
			.status-bar-item[aria-label*="Flushed"] {
				cursor: help;
				transition: opacity 0.2s;
			}
			
			.status-bar-item[aria-label*="Flushed"]:hover {
				opacity: 0.8;
			}
			
			/* Custom tooltip */
			.effort-counter-tooltip {
				position: fixed;
				background-color: var(--background-secondary);
				border: 1px solid var(--background-modifier-border);
				border-radius: 6px;
				padding: 8px 12px;
				font-size: 12px;
				line-height: 1.5;
				white-space: pre-line;
				z-index: 1000;
				pointer-events: none;
				box-shadow: 0 2px 8px rgba(0, 0, 0, 0.15);
				opacity: 0;
				transition: opacity 0.2s;
			}
			
			.effort-counter-tooltip.show {
				opacity: 1;
			}
			
			.effort-counter-tooltip::after {
				content: '';
				position: absolute;
				bottom: -6px;
				left: 50%;
				transform: translateX(-50%);
				width: 0;
				height: 0;
				border-left: 6px solid transparent;
				border-right: 6px solid transparent;
				border-top: 6px solid var(--background-secondary);
			}
			
			.effort-counter-tooltip::before {
				content: '';
				position: absolute;
				bottom: -7px;
				left: 50%;
				transform: translateX(-50%);
				width: 0;
				height: 0;
				border-left: 7px solid transparent;
				border-right: 7px solid transparent;
				border-top: 7px solid var(--background-modifier-border);
			}
			
			/* Drag handle styling (for future drag-and-drop feature) */
			.drag-handle {
				cursor: grab;
				opacity: 0.5;
				margin-right: 0.5rem;
			}
			
			.drag-handle:hover {
				opacity: 1;
			}
			
			.drag-handle:active {
				cursor: grabbing;
			}
		`;
    document.head.appendChild(style);
  }
  handleEditorChange(editor, view) {
    const filePath = view.file?.path || "unknown";
    const content = editor.getValue();
    const wordCount = this.countWords(content);
    const lastContent = this.lastContentMap.get(filePath) || "";
    const lastWordCount = this.countWords(lastContent);
    if (wordCount > lastWordCount) {
      const diff = wordCount - lastWordCount;
      this.memoryWordCount += diff;
      this.invalidateCache();
      this.updateStatusBar();
    }
    this.lastContentMap.set(filePath, content);
    this.invalidateNoteCache(filePath);
    this.invalidateVaultCache();
  }
  handleSelectionChange(editor, view) {
    const selection = editor.getSelection();
    if (selection && selection.length > 0) {
      const wordCount = this.countWords(selection);
      if (this.selectedTextWordCount !== wordCount) {
        this.selectedTextWordCount = wordCount;
        this.updateStatusBar();
      }
    } else {
      if (this.selectedTextWordCount !== null) {
        this.selectedTextWordCount = null;
        this.updateStatusBar();
      }
    }
  }
  countWords(text) {
    if (!text || text.trim().length === 0) return 0;
    return text.trim().split(/\s+/).filter((word) => word.length > 0).length;
  }
  async loadDatabase() {
    try {
      const adapter = this.app.vault.adapter;
      const path = `${this.manifest.dir}/database.json`;
      if (await adapter.exists(path)) {
        const data = await adapter.read(path);
        this.database = JSON.parse(data);
      } else {
        this.database = {};
      }
    } catch (error) {
      console.error("Failed to load database:", error);
      new import_obsidian.Notice("Failed to load word count database");
    }
  }
  async flushToDatabase() {
    if (this.memoryWordCount === 0) return;
    try {
      const today = this.getDateString(/* @__PURE__ */ new Date());
      const duration = Math.floor((Date.now() - this.sessionStartTime) / 1e3);
      if (!this.database[today]) {
        this.database[today] = [];
      }
      const sessionData = {
        schemaVersion: 1,
        session: this.currentSession,
        start: new Date(this.sessionStartTime).toISOString(),
        type: "count",
        metrics: {
          wordCount: this.memoryWordCount,
          duration
        }
      };
      this.database[today].push(sessionData);
      const adapter = this.app.vault.adapter;
      const path = `${this.manifest.dir}/database.json`;
      await adapter.write(path, JSON.stringify(this.database, null, 2));
      this.lastFlushSuccess = true;
      this.lastFlushTime = Date.now();
      this.memoryWordCount = 0;
      this.currentSession = generateUUID();
      this.sessionStartTime = Date.now();
      this.invalidateCache();
      this.updateStatusBar();
    } catch (error) {
      console.error("Failed to flush to database:", error);
      this.lastFlushSuccess = false;
      this.updateActiveIndicator();
      new import_obsidian.Notice("Failed to save word count data");
    }
  }
  checkMidnight() {
    const now = /* @__PURE__ */ new Date();
    const lastFlush = new Date(this.lastFlushTime);
    if (now.getDate() !== lastFlush.getDate()) {
      this.flushToDatabase();
    }
  }
  invalidateCache() {
    this.computedCache.clear();
  }
  invalidateNoteCache(filePath) {
    this.noteWordCountCache.delete(filePath);
    this.invalidateCache();
  }
  invalidateVaultCache() {
    this.vaultWordCountCache = null;
    this.invalidateCache();
  }
  getDateString(date) {
    return date.toISOString().split("T")[0];
  }
  setupStatusBar() {
    this.statusBarElements.forEach((el) => {
      if (el && el.parentNode) {
        el.parentNode.removeChild(el);
      }
    });
    this.statusBarElements.clear();
    if (this.activeIndicator && this.activeIndicator.parentNode) {
      this.activeIndicator.parentNode.removeChild(this.activeIndicator);
      this.activeIndicator = null;
    }
    if (this.settings.showActiveIndicator) {
      this.activeIndicator = this.addStatusBarItem();
      this.updateActiveIndicator();
    }
    const sortedEntries = [...this.settings.statusBarEntries].sort((a, b) => a.order - b.order);
    for (const entry of sortedEntries) {
      const element = this.addStatusBarItem();
      this.statusBarElements.set(entry.id, element);
      this.updateStatusBarEntry(entry, element);
    }
  }
  updateActiveIndicator() {
    if (!this.activeIndicator) return;
    const color = this.lastFlushSuccess ? "#a68ff7" : "#ff4444";
    const flushTime = new Date(this.lastFlushTime);
    const hours = String(flushTime.getHours()).padStart(2, "0");
    const minutes = String(flushTime.getMinutes()).padStart(2, "0");
    this.activeIndicator.setText("\u25CF");
    this.activeIndicator.style.color = color;
    this.activeIndicator.style.fontSize = `${this.settings.fontSize}px`;
    const tooltipContent = `Flushed: ${hours}:${minutes}`;
    this.activeIndicator.addEventListener("mouseenter", (e) => {
      this.showTooltip(this.activeIndicator, tooltipContent, e);
    });
    this.activeIndicator.addEventListener("mouseleave", () => {
      this.hideTooltip();
    });
  }
  updateStatusBar() {
    this.updateActiveIndicator();
    for (const entry of this.settings.statusBarEntries) {
      const element = this.statusBarElements.get(entry.id);
      if (element) {
        this.updateStatusBarEntry(entry, element);
      }
    }
  }
  updateStatusBarEntry(entry, element) {
    if (entry.displayType === "vault") {
      this.updateVaultStatusBarEntry(entry, element);
      return;
    }
    const value = this.computeValue(entry);
    const formatted = value === null ? "noData" : this.formatNumber(value);
    const icon = entry.icon ? `${entry.icon} ` : "";
    const title = entry.title;
    element.empty();
    if (entry.titleAfterValue) {
      if (icon) {
        const iconSpan = element.createSpan();
        iconSpan.setText(icon);
        iconSpan.style.fontSize = `${this.settings.fontSize}px`;
      }
      const valueSpan = element.createSpan();
      valueSpan.setText(formatted);
      valueSpan.style.fontSize = `${this.settings.dataFontSize}px`;
      const titleSpan = element.createSpan();
      titleSpan.setText(title);
      titleSpan.style.fontSize = `${this.settings.fontSize}px`;
    } else {
      if (icon) {
        const iconSpan = element.createSpan();
        iconSpan.setText(icon);
        iconSpan.style.fontSize = `${this.settings.fontSize}px`;
      }
      const titleSpan = element.createSpan();
      titleSpan.setText(title);
      titleSpan.style.fontSize = `${this.settings.fontSize}px`;
      const valueSpan = element.createSpan();
      valueSpan.setText(formatted);
      valueSpan.style.fontSize = `${this.settings.dataFontSize}px`;
    }
    element.style.color = this.settings.fontColor;
    element.style.backgroundColor = this.settings.backgroundColor;
    const tooltipContent = this.generateTooltip(entry, value);
    const newElement = element.cloneNode(true);
    element.parentNode?.replaceChild(newElement, element);
    this.statusBarElements.set(entry.id, newElement);
    newElement.addEventListener("mouseenter", (e) => {
      this.showTooltip(newElement, tooltipContent, e);
    });
    newElement.addEventListener("mouseleave", () => {
      this.hideTooltip();
    });
  }
  async updateVaultStatusBarEntry(entry, element) {
    const icon = entry.icon ? `${entry.icon} ` : "";
    const title = entry.title;
    element.empty();
    if (entry.titleAfterValue) {
      if (icon) {
        const iconSpan = element.createSpan();
        iconSpan.setText(icon);
        iconSpan.style.fontSize = `${this.settings.fontSize}px`;
      }
      const loadingSpan = element.createSpan();
      loadingSpan.setText("...");
      loadingSpan.style.fontSize = `${this.settings.dataFontSize}px`;
      const titleSpan = element.createSpan();
      titleSpan.setText(title);
      titleSpan.style.fontSize = `${this.settings.fontSize}px`;
    } else {
      if (icon) {
        const iconSpan = element.createSpan();
        iconSpan.setText(icon);
        iconSpan.style.fontSize = `${this.settings.fontSize}px`;
      }
      const titleSpan = element.createSpan();
      titleSpan.setText(title);
      titleSpan.style.fontSize = `${this.settings.fontSize}px`;
      const loadingSpan = element.createSpan();
      loadingSpan.setText("...");
      loadingSpan.style.fontSize = `${this.settings.dataFontSize}px`;
    }
    element.style.color = this.settings.fontColor;
    element.style.backgroundColor = this.settings.backgroundColor;
    const value = await this.computeVaultWordCount();
    const formatted = this.formatNumber(value);
    element.empty();
    if (entry.titleAfterValue) {
      if (icon) {
        const iconSpan = element.createSpan();
        iconSpan.setText(icon);
        iconSpan.style.fontSize = `${this.settings.fontSize}px`;
      }
      const valueSpan = element.createSpan();
      valueSpan.setText(formatted);
      valueSpan.style.fontSize = `${this.settings.dataFontSize}px`;
      const titleSpan = element.createSpan();
      titleSpan.setText(title);
      titleSpan.style.fontSize = `${this.settings.fontSize}px`;
    } else {
      if (icon) {
        const iconSpan = element.createSpan();
        iconSpan.setText(icon);
        iconSpan.style.fontSize = `${this.settings.fontSize}px`;
      }
      const titleSpan = element.createSpan();
      titleSpan.setText(title);
      titleSpan.style.fontSize = `${this.settings.fontSize}px`;
      const valueSpan = element.createSpan();
      valueSpan.setText(formatted);
      valueSpan.style.fontSize = `${this.settings.dataFontSize}px`;
    }
    const tooltipContent = this.generateTooltip(entry, value);
    const newElement = element.cloneNode(true);
    element.parentNode?.replaceChild(newElement, element);
    this.statusBarElements.set(entry.id, newElement);
    newElement.addEventListener("mouseenter", (e) => {
      this.showTooltip(newElement, tooltipContent, e);
    });
    newElement.addEventListener("mouseleave", () => {
      this.hideTooltip();
    });
  }
  computeValue(entry) {
    if (entry.displayType === "note") {
      return this.computeNoteWordCount();
    }
    if (entry.displayType === "vault") {
      return this.computeVaultWordCount();
    }
    const cacheKey = `${entry.id}-${this.memoryWordCount}-${this.lastFlushTime}`;
    const cached = this.computedCache.get(cacheKey);
    if (cached && Date.now() - cached.timestamp < 1e3) {
      return cached.value;
    }
    const { startDate, endDate } = this.getDateRange(entry.range);
    const data = this.getDataInRange(startDate, endDate);
    if (data.length === 0 && this.memoryWordCount === 0) {
      return null;
    }
    let result;
    switch (entry.displayType) {
      case "total":
        result = data.reduce((sum, session) => sum + session.metrics.wordCount, 0) + this.memoryWordCount;
        break;
      case "activeAverage":
        result = this.computeActiveAverage(data, entry);
        break;
      case "pace":
        result = this.computePace(data, entry);
        break;
      default:
        result = 0;
    }
    this.computedCache.set(cacheKey, { value: result, timestamp: Date.now() });
    return result;
  }
  computeNoteWordCount() {
    if (this.selectedTextWordCount !== null) {
      return this.selectedTextWordCount;
    }
    const activeView = this.app.workspace.getActiveViewOfType(import_obsidian.MarkdownView);
    if (!activeView || !activeView.file) {
      return null;
    }
    const filePath = activeView.file.path;
    const cached = this.noteWordCountCache.get(filePath);
    if (cached && Date.now() - cached.timestamp < 2e3) {
      return cached.count;
    }
    const content = activeView.editor.getValue();
    const count = this.countWords(content);
    this.noteWordCountCache.set(filePath, {
      count,
      timestamp: Date.now()
    });
    return count;
  }
  async computeVaultWordCount() {
    const currentFileCount = this.app.vault.getMarkdownFiles().length;
    if (this.vaultWordCountCache && Date.now() - this.vaultWordCountCache.timestamp < 3e4 && this.vaultWordCountCache.fileCount === currentFileCount) {
      return this.vaultWordCountCache.count;
    }
    let totalWords = 0;
    const files = this.app.vault.getMarkdownFiles();
    const chunkSize = 50;
    for (let i = 0; i < files.length; i += chunkSize) {
      const chunk = files.slice(i, i + chunkSize);
      for (const file of chunk) {
        try {
          const content = await this.app.vault.cachedRead(file);
          totalWords += this.countWords(content);
        } catch (error) {
          console.error(`Failed to read file ${file.path}:`, error);
        }
      }
      if (i + chunkSize < files.length) {
        await new Promise((resolve) => setTimeout(resolve, 0));
      }
    }
    this.vaultWordCountCache = {
      count: totalWords,
      timestamp: Date.now(),
      fileCount: currentFileCount
    };
    return totalWords;
  }
  computeActiveAverage(data, entry) {
    const totalWords = data.reduce((sum, s) => sum + s.metrics.wordCount, 0) + this.memoryWordCount;
    const interval = entry.averageInterval || "day";
    const activeIntervals = /* @__PURE__ */ new Set();
    for (const session of data) {
      const date = new Date(session.start);
      const key = this.getIntervalKey(date, interval);
      activeIntervals.add(key);
    }
    if (this.memoryWordCount > 0) {
      const key = this.getIntervalKey(/* @__PURE__ */ new Date(), interval);
      activeIntervals.add(key);
    }
    const count = activeIntervals.size || 1;
    return Math.round(totalWords / count);
  }
  getIntervalKey(date, interval) {
    switch (interval) {
      case "minute":
        return `${date.getFullYear()}-${date.getMonth()}-${date.getDate()}-${date.getHours()}-${date.getMinutes()}`;
      case "hour":
        return `${date.getFullYear()}-${date.getMonth()}-${date.getDate()}-${date.getHours()}`;
      case "day":
        return this.getDateString(date);
      case "week":
        return `${date.getFullYear()}-W${this.getWeekNumber(date)}`;
      case "month":
        return `${date.getFullYear()}-${date.getMonth()}`;
      case "year":
        return `${date.getFullYear()}`;
      default:
        return this.getDateString(date);
    }
  }
  getWeekNumber(date) {
    const d = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()));
    const dayNum = d.getUTCDay() || 7;
    d.setUTCDate(d.getUTCDate() + 4 - dayNum);
    const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
    return Math.ceil(((d.getTime() - yearStart.getTime()) / 864e5 + 1) / 7);
  }
  computePace(data, entry) {
    const currentTotal = data.reduce((sum, s) => sum + s.metrics.wordCount, 0);
    return currentTotal;
  }
  getDateRange(range) {
    const now = /* @__PURE__ */ new Date();
    const endDate = new Date(now);
    let startDate = new Date(now);
    switch (range) {
      case "session":
        startDate = new Date(this.sessionStartTime);
        break;
      case "hour":
        startDate.setHours(startDate.getHours() - 1);
        break;
      case "day":
        startDate.setHours(0, 0, 0, 0);
        break;
      case "week":
        startDate.setDate(startDate.getDate() - startDate.getDay());
        startDate.setHours(0, 0, 0, 0);
        break;
      case "month":
        startDate.setDate(1);
        startDate.setHours(0, 0, 0, 0);
        break;
      case "quarter":
        const quarter = Math.floor(startDate.getMonth() / 3);
        startDate.setMonth(quarter * 3, 1);
        startDate.setHours(0, 0, 0, 0);
        break;
      case "year":
        startDate.setMonth(0, 1);
        startDate.setHours(0, 0, 0, 0);
        break;
      case "last24h":
        startDate.setHours(startDate.getHours() - 24);
        break;
      case "last7d":
        startDate.setDate(startDate.getDate() - 7);
        break;
      case "last30d":
        startDate.setDate(startDate.getDate() - 30);
        break;
      case "last90d":
        startDate.setDate(startDate.getDate() - 90);
        break;
      case "last365d":
        startDate.setDate(startDate.getDate() - 365);
        break;
      case "total":
        startDate = /* @__PURE__ */ new Date(0);
        break;
    }
    return { startDate, endDate };
  }
  getDataInRange(startDate, endDate) {
    const result = [];
    for (const [dateStr, sessions] of Object.entries(this.database)) {
      const date = new Date(dateStr);
      if (date >= startDate && date <= endDate) {
        result.push(...sessions);
      }
    }
    return result;
  }
  generateTooltip(entry, value) {
    if (value === null) return "No data available";
    const lines = [
      `${value} words`,
      `Display: ${entry.displayType}`
    ];
    if (entry.displayType !== "note" && entry.displayType !== "vault") {
      lines.splice(1, 0, `Range: ${entry.range}`);
      const { startDate, endDate } = this.getDateRange(entry.range);
      let highestDay = { date: "", count: 0 };
      for (const [dateStr, sessions] of Object.entries(this.database)) {
        const date = new Date(dateStr);
        if (date >= startDate && date <= endDate) {
          const count = sessions.reduce((sum, s) => sum + s.metrics.wordCount, 0);
          if (count > highestDay.count) {
            highestDay = { date: dateStr, count };
          }
        }
      }
      if (highestDay.count > 0) {
        const [year, month, day] = highestDay.date.split("-");
        lines.push(`Highest: ${day}-${month}-${year.slice(2)}: ${this.formatNumber(highestDay.count)}`);
      }
    } else if (entry.displayType === "note") {
      if (this.selectedTextWordCount !== null) {
        lines.push("Selected text");
      } else {
        lines.push("Current note");
      }
    } else if (entry.displayType === "vault") {
      lines.push("Entire vault");
    }
    return lines.join("\n");
  }
  formatNumber(num) {
    if (num < 1e3) return num.toString();
    if (num < 1e4) return (num / 1e3).toFixed(1) + "k";
    if (num < 1e6) return Math.round(num / 1e3) + "k";
    return (num / 1e6).toFixed(1) + "m";
  }
  async loadSettings() {
    this.settings = Object.assign({}, DEFAULT_SETTINGS, await this.loadData());
  }
  async saveSettings() {
    await this.saveData(this.settings);
    this.setupStatusBar();
  }
};
var EffortCounterSettingTab = class extends import_obsidian.PluginSettingTab {
  constructor(app, plugin) {
    super(app, plugin);
    this.plugin = plugin;
  }
  display() {
    const { containerEl } = this;
    containerEl.empty();
    containerEl.createEl("h2", { text: "Effort Counter Settings" });
    new import_obsidian.Setting(containerEl).setName("Database Status").setDesc("Check and initialize database.json").addButton((button) => button.setButtonText("Check Database").onClick(async () => {
      const path = `${this.plugin.manifest.dir}/database.json`;
      const exists = await this.app.vault.adapter.exists(path);
      if (!exists) {
        await this.app.vault.adapter.write(path, JSON.stringify({}, null, 2));
        new import_obsidian.Notice("Database created successfully");
      } else {
        new import_obsidian.Notice("Database already exists");
      }
    }));
    new import_obsidian.Setting(containerEl).setName("Import/Export Database").setDesc("Backup or restore your word count data").addButton((button) => button.setButtonText("Export").onClick(async () => {
      const data = JSON.stringify(this.plugin.database, null, 2);
      const blob = new Blob([data], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = "effort-counter-backup.json";
      a.click();
      URL.revokeObjectURL(url);
    }));
    new import_obsidian.Setting(containerEl).setName("Title Font Size").setDesc("Status bar title/label font size in pixels").addText((text) => text.setPlaceholder("14").setValue(String(this.plugin.settings.fontSize)).onChange(async (value) => {
      this.plugin.settings.fontSize = parseInt(value) || 14;
      await this.plugin.saveSettings();
    }));
    new import_obsidian.Setting(containerEl).setName("Data Font Size").setDesc("Status bar data/number font size in pixels").addText((text) => text.setPlaceholder("14").setValue(String(this.plugin.settings.dataFontSize)).onChange(async (value) => {
      this.plugin.settings.dataFontSize = parseInt(value) || 14;
      await this.plugin.saveSettings();
    }));
    new import_obsidian.Setting(containerEl).setName("Font Color").setDesc("Status bar text color").addText((text) => text.setPlaceholder("#dcddde").setValue(this.plugin.settings.fontColor).onChange(async (value) => {
      this.plugin.settings.fontColor = value;
      await this.plugin.saveSettings();
    }));
    new import_obsidian.Setting(containerEl).setName("Background Color").setDesc("Status bar background color").addText((text) => text.setPlaceholder("transparent").setValue(this.plugin.settings.backgroundColor).onChange(async (value) => {
      this.plugin.settings.backgroundColor = value;
      await this.plugin.saveSettings();
    }));
    new import_obsidian.Setting(containerEl).setName("Active Indicator").setDesc("Show tracking status indicator").addToggle((toggle) => toggle.setValue(this.plugin.settings.showActiveIndicator).onChange(async (value) => {
      this.plugin.settings.showActiveIndicator = value;
      await this.plugin.saveSettings();
    }));
    containerEl.createEl("h3", { text: "Status Bar Entries" });
    const entriesContainer = containerEl.createDiv("status-bar-entries");
    this.displayStatusBarEntries(entriesContainer);
    new import_obsidian.Setting(containerEl).addButton((button) => button.setButtonText("+ Add Entry").onClick(() => {
      const newEntry = {
        id: generateUUID(),
        title: "Words",
        type: "count",
        range: "day",
        displayType: "total",
        order: this.plugin.settings.statusBarEntries.length
      };
      this.plugin.settings.statusBarEntries.push(newEntry);
      this.plugin.saveSettings();
      this.display();
    }));
  }
  displayStatusBarEntries(container) {
    container.empty();
    for (const entry of this.plugin.settings.statusBarEntries) {
      const entryRow = container.createDiv("status-bar-entry-row");
      const dragHandle = entryRow.createDiv("drag-handle");
      dragHandle.setText("\u2630");
      const titleField = entryRow.createDiv();
      titleField.createEl("label", { text: "Title" });
      const titleInput = titleField.createEl("input", { type: "text" });
      titleInput.value = entry.title;
      titleInput.addEventListener("change", async () => {
        entry.title = titleInput.value;
        await this.plugin.saveSettings();
      });
      const rangeField = entryRow.createDiv();
      const isRangeDisabled = entry.displayType === "note" || entry.displayType === "vault";
      if (isRangeDisabled) {
        rangeField.addClass("field-disabled");
      }
      rangeField.createEl("label", { text: "Range" });
      const rangeSelect = rangeField.createEl("select");
      rangeSelect.disabled = isRangeDisabled;
      const rangeOptions = {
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
        last365d: "Last 365d"
      };
      for (const [value, label] of Object.entries(rangeOptions)) {
        const option = rangeSelect.createEl("option", { value, text: label });
        if (value === entry.range) option.selected = true;
      }
      rangeSelect.addEventListener("change", async () => {
        entry.range = rangeSelect.value;
        await this.plugin.saveSettings();
      });
      const displayField = entryRow.createDiv();
      displayField.createEl("label", { text: "Display Type" });
      const displaySelect = displayField.createEl("select");
      const displayOptions = {
        total: "Total",
        activeAverage: "Active Average",
        pace: "Pace",
        note: "Note",
        vault: "Vault"
      };
      for (const [value, label] of Object.entries(displayOptions)) {
        const option = displaySelect.createEl("option", { value, text: label });
        if (value === entry.displayType) option.selected = true;
      }
      displaySelect.addEventListener("change", async () => {
        entry.displayType = displaySelect.value;
        await this.plugin.saveSettings();
        this.display();
      });
      const intervalField = entryRow.createDiv();
      if (entry.displayType === "activeAverage") {
        intervalField.createEl("label", { text: "Interval" });
        const intervalSelect = intervalField.createEl("select");
        const intervalOptions = {
          session: "Session",
          minute: "Minute",
          hour: "Hour",
          day: "Day",
          week: "Week",
          month: "Month",
          year: "Year"
        };
        for (const [value, label] of Object.entries(intervalOptions)) {
          const option = intervalSelect.createEl("option", { value, text: label });
          if (value === (entry.averageInterval || "day")) option.selected = true;
        }
        intervalSelect.addEventListener("change", async () => {
          entry.averageInterval = intervalSelect.value;
          await this.plugin.saveSettings();
        });
      }
      const positionField = entryRow.createDiv();
      positionField.createEl("label", { text: "Position" });
      const positionCheckbox = positionField.createEl("input", { type: "checkbox" });
      positionCheckbox.checked = entry.titleAfterValue || false;
      const positionLabel = positionField.createEl("label", {
        text: entry.titleAfterValue ? "After" : "Before"
      });
      positionLabel.style.fontSize = "12px";
      positionLabel.style.marginLeft = "4px";
      positionCheckbox.addEventListener("change", async () => {
        entry.titleAfterValue = positionCheckbox.checked;
        positionLabel.setText(entry.titleAfterValue ? "After" : "Before");
        await this.plugin.saveSettings();
      });
      const deleteBtn = entryRow.createEl("button", {
        text: "\xD7",
        cls: "delete-btn"
      });
      deleteBtn.addEventListener("click", async () => {
        this.plugin.settings.statusBarEntries = this.plugin.settings.statusBarEntries.filter((e) => e.id !== entry.id);
        await this.plugin.saveSettings();
        this.display();
      });
    }
  }
};
//# sourceMappingURL=data:application/json;base64,ewogICJ2ZXJzaW9uIjogMywKICAic291cmNlcyI6IFsibWFpbi50cyJdLAogICJzb3VyY2VzQ29udGVudCI6IFsiaW1wb3J0IHsgQXBwLCBQbHVnaW4sIFBsdWdpblNldHRpbmdUYWIsIFNldHRpbmcsIE5vdGljZSwgRWRpdG9yLCBNYXJrZG93blZpZXcgfSBmcm9tICdvYnNpZGlhbic7XHJcblxyXG4vLyBTaW1wbGUgVVVJRCBnZW5lcmF0b3IgLSBubyBleHRlcm5hbCBkZXBlbmRlbmNpZXMgbmVlZGVkXHJcbmZ1bmN0aW9uIGdlbmVyYXRlVVVJRCgpOiBzdHJpbmcge1xyXG5cdHJldHVybiAneHh4eHh4eHgteHh4eC00eHh4LXl4eHgteHh4eHh4eHh4eHh4Jy5yZXBsYWNlKC9beHldL2csIGZ1bmN0aW9uKGMpIHtcclxuXHRcdGNvbnN0IHIgPSBNYXRoLnJhbmRvbSgpICogMTYgfCAwO1xyXG5cdFx0Y29uc3QgdiA9IGMgPT09ICd4JyA/IHIgOiAociAmIDB4MyB8IDB4OCk7XHJcblx0XHRyZXR1cm4gdi50b1N0cmluZygxNik7XHJcblx0fSk7XHJcbn1cclxuXHJcbi8vIEludGVyZmFjZXNcclxuaW50ZXJmYWNlIFN0YXR1c0JhckVudHJ5IHtcclxuXHRpZDogc3RyaW5nO1xyXG5cdHRpdGxlOiBzdHJpbmc7XHJcblx0aWNvbj86IHN0cmluZztcclxuXHR0eXBlOiAnY291bnQnO1xyXG5cdHJhbmdlOiAnc2Vzc2lvbicgfCAnaG91cicgfCAnZGF5JyB8ICd3ZWVrJyB8ICdtb250aCcgfCAncXVhcnRlcicgfCAneWVhcicgfCAndG90YWwnIHwgJ2xhc3QyNGgnIHwgJ2xhc3Q3ZCcgfCAnbGFzdDMwZCcgfCAnbGFzdDkwZCcgfCAnbGFzdDM2NWQnO1xyXG5cdGRpc3BsYXlUeXBlOiAnYWN0aXZlQXZlcmFnZScgfCAndG90YWwnIHwgJ3BhY2UnIHwgJ25vdGUnIHwgJ3ZhdWx0JztcclxuXHRhdmVyYWdlSW50ZXJ2YWw/OiAnc2Vzc2lvbicgfCAnbWludXRlJyB8ICdob3VyJyB8ICdkYXknIHwgJ3dlZWsnIHwgJ21vbnRoJyB8ICd5ZWFyJztcclxuXHR0aXRsZUFmdGVyVmFsdWU/OiBib29sZWFuO1xyXG5cdG9yZGVyOiBudW1iZXI7XHJcbn1cclxuXHJcbmludGVyZmFjZSBQbHVnaW5TZXR0aW5ncyB7XHJcblx0c3RhdHVzQmFyRW50cmllczogU3RhdHVzQmFyRW50cnlbXTtcclxuXHRmb250U2l6ZTogbnVtYmVyO1xyXG5cdGRhdGFGb250U2l6ZTogbnVtYmVyO1xyXG5cdGZvbnRDb2xvcjogc3RyaW5nO1xyXG5cdGJhY2tncm91bmRDb2xvcjogc3RyaW5nO1xyXG5cdHNob3dBY3RpdmVJbmRpY2F0b3I6IGJvb2xlYW47XHJcbn1cclxuXHJcbmludGVyZmFjZSBTZXNzaW9uRGF0YSB7XHJcblx0c2NoZW1hVmVyc2lvbjogbnVtYmVyO1xyXG5cdHNlc3Npb246IHN0cmluZztcclxuXHRzdGFydDogc3RyaW5nO1xyXG5cdHR5cGU6IHN0cmluZztcclxuXHRtZXRyaWNzOiB7XHJcblx0XHR3b3JkQ291bnQ6IG51bWJlcjtcclxuXHRcdGR1cmF0aW9uOiBudW1iZXI7XHJcblx0fTtcclxufVxyXG5cclxuaW50ZXJmYWNlIERhdGFiYXNlU2NoZW1hIHtcclxuXHRbZGF0ZTogc3RyaW5nXTogU2Vzc2lvbkRhdGFbXTtcclxufVxyXG5cclxuY29uc3QgREVGQVVMVF9TRVRUSU5HUzogUGx1Z2luU2V0dGluZ3MgPSB7XHJcblx0c3RhdHVzQmFyRW50cmllczogW10sXHJcblx0Zm9udFNpemU6IDE0LFxyXG5cdGRhdGFGb250U2l6ZTogMTQsXHJcblx0Zm9udENvbG9yOiAnI2RjZGRkZScsXHJcblx0YmFja2dyb3VuZENvbG9yOiAndHJhbnNwYXJlbnQnLFxyXG5cdHNob3dBY3RpdmVJbmRpY2F0b3I6IHRydWVcclxufTtcclxuXHJcbmV4cG9ydCBkZWZhdWx0IGNsYXNzIEVmZm9ydENvdW50ZXJQbHVnaW4gZXh0ZW5kcyBQbHVnaW4ge1xyXG5cdHNldHRpbmdzOiBQbHVnaW5TZXR0aW5ncztcclxuXHRkYXRhYmFzZTogRGF0YWJhc2VTY2hlbWEgPSB7fTtcclxuXHRjdXJyZW50U2Vzc2lvbjogc3RyaW5nO1xyXG5cdHNlc3Npb25TdGFydFRpbWU6IG51bWJlcjtcclxuXHRtZW1vcnlXb3JkQ291bnQ6IG51bWJlciA9IDA7XHJcblx0bGFzdEZsdXNoVGltZTogbnVtYmVyO1xyXG5cdGZsdXNoSW50ZXJ2YWw6IG51bWJlcjtcclxuXHRtaWRuaWdodENoZWNrSW50ZXJ2YWw6IG51bWJlcjtcclxuXHRzdGF0dXNCYXJFbGVtZW50czogTWFwPHN0cmluZywgSFRNTEVsZW1lbnQ+ID0gbmV3IE1hcCgpO1xyXG5cdGFjdGl2ZUluZGljYXRvcjogSFRNTEVsZW1lbnQgfCBudWxsID0gbnVsbDtcclxuXHRsYXN0Rmx1c2hTdWNjZXNzOiBib29sZWFuID0gdHJ1ZTtcclxuXHRjb21wdXRlZENhY2hlOiBNYXA8c3RyaW5nLCB7IHZhbHVlOiBudW1iZXI7IHRpbWVzdGFtcDogbnVtYmVyIH0+ID0gbmV3IE1hcCgpO1xyXG5cdGxhc3RDb250ZW50TWFwOiBNYXA8c3RyaW5nLCBzdHJpbmc+ID0gbmV3IE1hcCgpO1xyXG5cdHRvb2x0aXBFbGVtZW50OiBIVE1MRWxlbWVudCB8IG51bGwgPSBudWxsO1xyXG5cdHZhdWx0V29yZENvdW50Q2FjaGU6IHsgY291bnQ6IG51bWJlcjsgdGltZXN0YW1wOiBudW1iZXI7IGZpbGVDb3VudDogbnVtYmVyIH0gfCBudWxsID0gbnVsbDtcclxuXHRub3RlV29yZENvdW50Q2FjaGU6IE1hcDxzdHJpbmcsIHsgY291bnQ6IG51bWJlcjsgdGltZXN0YW1wOiBudW1iZXIgfT4gPSBuZXcgTWFwKCk7XHJcblx0c2VsZWN0ZWRUZXh0V29yZENvdW50OiBudW1iZXIgfCBudWxsID0gbnVsbDtcclxuXHJcblx0YXN5bmMgb25sb2FkKCkge1xyXG5cdFx0Ly8gSW5qZWN0IENTUyBzdHlsZXNcclxuXHRcdHRoaXMuaW5qZWN0U3R5bGVzKCk7XHJcblx0XHRcclxuXHRcdC8vIENyZWF0ZSB0b29sdGlwIGVsZW1lbnRcclxuXHRcdHRoaXMuY3JlYXRlVG9vbHRpcEVsZW1lbnQoKTtcclxuXHRcdFxyXG5cdFx0YXdhaXQgdGhpcy5sb2FkU2V0dGluZ3MoKTtcclxuXHRcdGF3YWl0IHRoaXMubG9hZERhdGFiYXNlKCk7XHJcblxyXG5cdFx0Ly8gSW5pdGlhbGl6ZSBzZXNzaW9uXHJcblx0XHR0aGlzLmN1cnJlbnRTZXNzaW9uID0gZ2VuZXJhdGVVVUlEKCk7XHJcblx0XHR0aGlzLnNlc3Npb25TdGFydFRpbWUgPSBEYXRlLm5vdygpO1xyXG5cdFx0dGhpcy5sYXN0Rmx1c2hUaW1lID0gRGF0ZS5ub3coKTtcclxuXHJcblx0XHQvLyBTZXR1cCBzdGF0dXMgYmFyXHJcblx0XHR0aGlzLnNldHVwU3RhdHVzQmFyKCk7XHJcblxyXG5cdFx0Ly8gSW5pdGlhbGl6ZSBiYXNlbGluZSB3b3JkIGNvdW50cyBmb3IgYWxsIG9wZW4gZmlsZXNcclxuXHRcdHRoaXMuYXBwLndvcmtzcGFjZS5pdGVyYXRlQWxsTGVhdmVzKChsZWFmKSA9PiB7XHJcblx0XHRcdGlmIChsZWFmLnZpZXcgaW5zdGFuY2VvZiBNYXJrZG93blZpZXcpIHtcclxuXHRcdFx0XHRjb25zdCBlZGl0b3IgPSBsZWFmLnZpZXcuZWRpdG9yO1xyXG5cdFx0XHRcdGNvbnN0IGZpbGVQYXRoID0gbGVhZi52aWV3LmZpbGU/LnBhdGggfHwgJ3Vua25vd24nO1xyXG5cdFx0XHRcdGNvbnN0IGNvbnRlbnQgPSBlZGl0b3IuZ2V0VmFsdWUoKTtcclxuXHRcdFx0XHR0aGlzLmxhc3RDb250ZW50TWFwLnNldChmaWxlUGF0aCwgY29udGVudCk7XHJcblx0XHRcdH1cclxuXHRcdH0pO1xyXG5cclxuXHRcdC8vIFJlZ2lzdGVyIGVkaXRvciBjaGFuZ2UgaGFuZGxlclxyXG5cdFx0dGhpcy5yZWdpc3RlckV2ZW50KFxyXG5cdFx0XHR0aGlzLmFwcC53b3Jrc3BhY2Uub24oJ2VkaXRvci1jaGFuZ2UnLCAoZWRpdG9yOiBFZGl0b3IsIHZpZXc6IE1hcmtkb3duVmlldykgPT4ge1xyXG5cdFx0XHRcdHRoaXMuaGFuZGxlRWRpdG9yQ2hhbmdlKGVkaXRvciwgdmlldyk7XHJcblx0XHRcdH0pXHJcblx0XHQpO1xyXG5cdFx0XHJcblx0XHQvLyBSZWdpc3RlciBzZWxlY3Rpb24gY2hhbmdlIGhhbmRsZXJcclxuXHRcdHRoaXMucmVnaXN0ZXJFdmVudChcclxuXHRcdFx0dGhpcy5hcHAud29ya3NwYWNlLm9uKCdlZGl0b3ItY2hhbmdlJywgKGVkaXRvcjogRWRpdG9yLCB2aWV3OiBNYXJrZG93blZpZXcpID0+IHtcclxuXHRcdFx0XHR0aGlzLmhhbmRsZVNlbGVjdGlvbkNoYW5nZShlZGl0b3IsIHZpZXcpO1xyXG5cdFx0XHR9KVxyXG5cdFx0KTtcclxuXHRcdFxyXG5cdFx0Ly8gQWxzbyBsaXN0ZW4gZm9yIHNlbGVjdGlvbiBjaGFuZ2VzIHZpYSBhY3RpdmUgbGVhZiBjaGFuZ2VcclxuXHRcdHRoaXMucmVnaXN0ZXJJbnRlcnZhbChcclxuXHRcdFx0d2luZG93LnNldEludGVydmFsKCgpID0+IHtcclxuXHRcdFx0XHRjb25zdCBhY3RpdmVWaWV3ID0gdGhpcy5hcHAud29ya3NwYWNlLmdldEFjdGl2ZVZpZXdPZlR5cGUoTWFya2Rvd25WaWV3KTtcclxuXHRcdFx0XHRpZiAoYWN0aXZlVmlldykge1xyXG5cdFx0XHRcdFx0dGhpcy5oYW5kbGVTZWxlY3Rpb25DaGFuZ2UoYWN0aXZlVmlldy5lZGl0b3IsIGFjdGl2ZVZpZXcpO1xyXG5cdFx0XHRcdH1cclxuXHRcdFx0fSwgMTAwKSAvLyBDaGVjayBldmVyeSAxMDBtcyBmb3Igc2VsZWN0aW9uIGNoYW5nZXNcclxuXHRcdCk7XHJcblx0XHRcclxuXHRcdC8vIFJlZ2lzdGVyIGZpbGUgb3BlbiBoYW5kbGVyIHRvIGluaXRpYWxpemUgYmFzZWxpbmVcclxuXHRcdHRoaXMucmVnaXN0ZXJFdmVudChcclxuXHRcdFx0dGhpcy5hcHAud29ya3NwYWNlLm9uKCdmaWxlLW9wZW4nLCAoZmlsZSkgPT4ge1xyXG5cdFx0XHRcdGlmIChmaWxlKSB7XHJcblx0XHRcdFx0XHRjb25zdCBsZWFmID0gdGhpcy5hcHAud29ya3NwYWNlLmdldEFjdGl2ZVZpZXdPZlR5cGUoTWFya2Rvd25WaWV3KTtcclxuXHRcdFx0XHRcdGlmIChsZWFmKSB7XHJcblx0XHRcdFx0XHRcdGNvbnN0IGVkaXRvciA9IGxlYWYuZWRpdG9yO1xyXG5cdFx0XHRcdFx0XHRjb25zdCBmaWxlUGF0aCA9IGZpbGUucGF0aDtcclxuXHRcdFx0XHRcdFx0Y29uc3QgY29udGVudCA9IGVkaXRvci5nZXRWYWx1ZSgpO1xyXG5cdFx0XHRcdFx0XHR0aGlzLmxhc3RDb250ZW50TWFwLnNldChmaWxlUGF0aCwgY29udGVudCk7XHJcblx0XHRcdFx0XHRcdFxyXG5cdFx0XHRcdFx0XHQvLyBJbnZhbGlkYXRlIG5vdGUgY2FjaGUgd2hlbiBzd2l0Y2hpbmcgZmlsZXNcclxuXHRcdFx0XHRcdFx0dGhpcy5pbnZhbGlkYXRlTm90ZUNhY2hlKGZpbGVQYXRoKTtcclxuXHRcdFx0XHRcdH1cclxuXHRcdFx0XHR9XHJcblx0XHRcdH0pXHJcblx0XHQpO1xyXG5cdFx0XHJcblx0XHQvLyBSZWdpc3RlciB2YXVsdCBldmVudHMgZm9yIGNhY2hlIGludmFsaWRhdGlvblxyXG5cdFx0dGhpcy5yZWdpc3RlckV2ZW50KFxyXG5cdFx0XHR0aGlzLmFwcC52YXVsdC5vbignY3JlYXRlJywgKCkgPT4ge1xyXG5cdFx0XHRcdHRoaXMuaW52YWxpZGF0ZVZhdWx0Q2FjaGUoKTtcclxuXHRcdFx0fSlcclxuXHRcdCk7XHJcblx0XHRcclxuXHRcdHRoaXMucmVnaXN0ZXJFdmVudChcclxuXHRcdFx0dGhpcy5hcHAudmF1bHQub24oJ2RlbGV0ZScsICgpID0+IHtcclxuXHRcdFx0XHR0aGlzLmludmFsaWRhdGVWYXVsdENhY2hlKCk7XHJcblx0XHRcdH0pXHJcblx0XHQpO1xyXG5cdFx0XHJcblx0XHR0aGlzLnJlZ2lzdGVyRXZlbnQoXHJcblx0XHRcdHRoaXMuYXBwLnZhdWx0Lm9uKCdyZW5hbWUnLCAoKSA9PiB7XHJcblx0XHRcdFx0dGhpcy5pbnZhbGlkYXRlVmF1bHRDYWNoZSgpO1xyXG5cdFx0XHR9KVxyXG5cdFx0KTtcclxuXHJcblx0XHQvLyBQZXJpb2RpYyBmbHVzaCBldmVyeSA1IG1pbnV0ZXNcclxuXHRcdHRoaXMuZmx1c2hJbnRlcnZhbCA9IHdpbmRvdy5zZXRJbnRlcnZhbCgoKSA9PiB7XHJcblx0XHRcdHRoaXMuZmx1c2hUb0RhdGFiYXNlKCk7XHJcblx0XHR9LCA1ICogNjAgKiAxMDAwKTtcclxuXHJcblx0XHQvLyBDaGVjayBmb3IgbWlkbmlnaHQgZXZlcnkgbWludXRlXHJcblx0XHR0aGlzLm1pZG5pZ2h0Q2hlY2tJbnRlcnZhbCA9IHdpbmRvdy5zZXRJbnRlcnZhbCgoKSA9PiB7XHJcblx0XHRcdHRoaXMuY2hlY2tNaWRuaWdodCgpO1xyXG5cdFx0fSwgNjAgKiAxMDAwKTtcclxuXHJcblx0XHQvLyBBZGQgc2V0dGluZ3MgdGFiXHJcblx0XHR0aGlzLmFkZFNldHRpbmdUYWIobmV3IEVmZm9ydENvdW50ZXJTZXR0aW5nVGFiKHRoaXMuYXBwLCB0aGlzKSk7XHJcblxyXG5cdFx0Ly8gRmx1c2ggb24gdW5sb2FkXHJcblx0XHR0aGlzLnJlZ2lzdGVyKCgpID0+IHtcclxuXHRcdFx0dGhpcy5mbHVzaFRvRGF0YWJhc2UoKTtcclxuXHRcdH0pO1xyXG5cdH1cclxuXHJcblx0b251bmxvYWQoKSB7XHJcblx0XHRjbGVhckludGVydmFsKHRoaXMuZmx1c2hJbnRlcnZhbCk7XHJcblx0XHRjbGVhckludGVydmFsKHRoaXMubWlkbmlnaHRDaGVja0ludGVydmFsKTtcclxuXHRcdHRoaXMuZmx1c2hUb0RhdGFiYXNlKCk7XHJcblx0XHRcclxuXHRcdC8vIENsZWFuIHVwIHN0YXR1cyBiYXIgZWxlbWVudHNcclxuXHRcdHRoaXMuc3RhdHVzQmFyRWxlbWVudHMuZm9yRWFjaChlbCA9PiB7XHJcblx0XHRcdGlmIChlbCAmJiBlbC5wYXJlbnROb2RlKSB7XHJcblx0XHRcdFx0ZWwucGFyZW50Tm9kZS5yZW1vdmVDaGlsZChlbCk7XHJcblx0XHRcdH1cclxuXHRcdH0pO1xyXG5cdFx0dGhpcy5zdGF0dXNCYXJFbGVtZW50cy5jbGVhcigpO1xyXG5cdFx0XHJcblx0XHRpZiAodGhpcy5hY3RpdmVJbmRpY2F0b3IgJiYgdGhpcy5hY3RpdmVJbmRpY2F0b3IucGFyZW50Tm9kZSkge1xyXG5cdFx0XHR0aGlzLmFjdGl2ZUluZGljYXRvci5wYXJlbnROb2RlLnJlbW92ZUNoaWxkKHRoaXMuYWN0aXZlSW5kaWNhdG9yKTtcclxuXHRcdFx0dGhpcy5hY3RpdmVJbmRpY2F0b3IgPSBudWxsO1xyXG5cdFx0fVxyXG5cdFx0XHJcblx0XHQvLyBSZW1vdmUgdG9vbHRpcCBlbGVtZW50XHJcblx0XHRpZiAodGhpcy50b29sdGlwRWxlbWVudCAmJiB0aGlzLnRvb2x0aXBFbGVtZW50LnBhcmVudE5vZGUpIHtcclxuXHRcdFx0dGhpcy50b29sdGlwRWxlbWVudC5wYXJlbnROb2RlLnJlbW92ZUNoaWxkKHRoaXMudG9vbHRpcEVsZW1lbnQpO1xyXG5cdFx0XHR0aGlzLnRvb2x0aXBFbGVtZW50ID0gbnVsbDtcclxuXHRcdH1cclxuXHRcdFxyXG5cdFx0Ly8gUmVtb3ZlIGluamVjdGVkIHN0eWxlc1xyXG5cdFx0Y29uc3Qgc3R5bGVFbGVtZW50ID0gZG9jdW1lbnQuZ2V0RWxlbWVudEJ5SWQoJ2VmZm9ydC1jb3VudGVyLXN0eWxlcycpO1xyXG5cdFx0aWYgKHN0eWxlRWxlbWVudCAmJiBzdHlsZUVsZW1lbnQucGFyZW50Tm9kZSkge1xyXG5cdFx0XHRzdHlsZUVsZW1lbnQucGFyZW50Tm9kZS5yZW1vdmVDaGlsZChzdHlsZUVsZW1lbnQpO1xyXG5cdFx0fVxyXG5cdH1cclxuXHJcblx0Y3JlYXRlVG9vbHRpcEVsZW1lbnQoKSB7XHJcblx0XHR0aGlzLnRvb2x0aXBFbGVtZW50ID0gZG9jdW1lbnQuY3JlYXRlRWxlbWVudCgnZGl2Jyk7XHJcblx0XHR0aGlzLnRvb2x0aXBFbGVtZW50LmNsYXNzTmFtZSA9ICdlZmZvcnQtY291bnRlci10b29sdGlwJztcclxuXHRcdGRvY3VtZW50LmJvZHkuYXBwZW5kQ2hpbGQodGhpcy50b29sdGlwRWxlbWVudCk7XHJcblx0fVxyXG5cclxuXHRzaG93VG9vbHRpcChlbGVtZW50OiBIVE1MRWxlbWVudCwgY29udGVudDogc3RyaW5nLCBldmVudDogTW91c2VFdmVudCkge1xyXG5cdFx0aWYgKCF0aGlzLnRvb2x0aXBFbGVtZW50KSByZXR1cm47XHJcblx0XHRcclxuXHRcdHRoaXMudG9vbHRpcEVsZW1lbnQudGV4dENvbnRlbnQgPSBjb250ZW50O1xyXG5cdFx0dGhpcy50b29sdGlwRWxlbWVudC5jbGFzc0xpc3QuYWRkKCdzaG93Jyk7XHJcblx0XHRcclxuXHRcdC8vIFBvc2l0aW9uIHRvb2x0aXAgYWJvdmUgdGhlIGVsZW1lbnRcclxuXHRcdGNvbnN0IHJlY3QgPSBlbGVtZW50LmdldEJvdW5kaW5nQ2xpZW50UmVjdCgpO1xyXG5cdFx0Y29uc3QgdG9vbHRpcFJlY3QgPSB0aGlzLnRvb2x0aXBFbGVtZW50LmdldEJvdW5kaW5nQ2xpZW50UmVjdCgpO1xyXG5cdFx0XHJcblx0XHQvLyBDZW50ZXIgaG9yaXpvbnRhbGx5IG9uIHRoZSBlbGVtZW50XHJcblx0XHRsZXQgbGVmdCA9IHJlY3QubGVmdCArIChyZWN0LndpZHRoIC8gMikgLSAodG9vbHRpcFJlY3Qud2lkdGggLyAyKTtcclxuXHRcdFxyXG5cdFx0Ly8gUG9zaXRpb24gYWJvdmUgdGhlIGVsZW1lbnQgd2l0aCBzb21lIHNwYWNpbmdcclxuXHRcdGxldCB0b3AgPSByZWN0LnRvcCAtIHRvb2x0aXBSZWN0LmhlaWdodCAtIDEwO1xyXG5cdFx0XHJcblx0XHQvLyBLZWVwIHRvb2x0aXAgd2l0aGluIHZpZXdwb3J0IGJvdW5kc1xyXG5cdFx0Y29uc3QgcGFkZGluZyA9IDEwO1xyXG5cdFx0aWYgKGxlZnQgPCBwYWRkaW5nKSBsZWZ0ID0gcGFkZGluZztcclxuXHRcdGlmIChsZWZ0ICsgdG9vbHRpcFJlY3Qud2lkdGggPiB3aW5kb3cuaW5uZXJXaWR0aCAtIHBhZGRpbmcpIHtcclxuXHRcdFx0bGVmdCA9IHdpbmRvdy5pbm5lcldpZHRoIC0gdG9vbHRpcFJlY3Qud2lkdGggLSBwYWRkaW5nO1xyXG5cdFx0fVxyXG5cdFx0XHJcblx0XHQvLyBJZiB0b29sdGlwIHdvdWxkIGdvIG9mZiB0b3Agb2Ygc2NyZWVuLCBzaG93IGJlbG93IGluc3RlYWRcclxuXHRcdGlmICh0b3AgPCBwYWRkaW5nKSB7XHJcblx0XHRcdHRvcCA9IHJlY3QuYm90dG9tICsgMTA7XHJcblx0XHRcdC8vIEZsaXAgdGhlIGFycm93IGJ5IGFkZGluZyBhIGNsYXNzXHJcblx0XHRcdHRoaXMudG9vbHRpcEVsZW1lbnQuc3R5bGUuc2V0UHJvcGVydHkoJy0tYXJyb3ctZmxpcCcsICcxJyk7XHJcblx0XHR9IGVsc2Uge1xyXG5cdFx0XHR0aGlzLnRvb2x0aXBFbGVtZW50LnN0eWxlLnJlbW92ZVByb3BlcnR5KCctLWFycm93LWZsaXAnKTtcclxuXHRcdH1cclxuXHRcdFxyXG5cdFx0dGhpcy50b29sdGlwRWxlbWVudC5zdHlsZS5sZWZ0ID0gYCR7bGVmdH1weGA7XHJcblx0XHR0aGlzLnRvb2x0aXBFbGVtZW50LnN0eWxlLnRvcCA9IGAke3RvcH1weGA7XHJcblx0fVxyXG5cclxuXHRoaWRlVG9vbHRpcCgpIHtcclxuXHRcdGlmICh0aGlzLnRvb2x0aXBFbGVtZW50KSB7XHJcblx0XHRcdHRoaXMudG9vbHRpcEVsZW1lbnQuY2xhc3NMaXN0LnJlbW92ZSgnc2hvdycpO1xyXG5cdFx0fVxyXG5cdH1cclxuXHJcblx0aW5qZWN0U3R5bGVzKCkge1xyXG5cdFx0Y29uc3Qgc3R5bGUgPSBkb2N1bWVudC5jcmVhdGVFbGVtZW50KCdzdHlsZScpO1xyXG5cdFx0c3R5bGUuaWQgPSAnZWZmb3J0LWNvdW50ZXItc3R5bGVzJztcclxuXHRcdHN0eWxlLnRleHRDb250ZW50ID0gYFxyXG5cdFx0XHQvKiBFZmZvcnQgQ291bnRlciBQbHVnaW4gU3R5bGVzICovXHJcblx0XHRcdFxyXG5cdFx0XHQuc3RhdHVzLWJhci1lbnRyaWVzIHtcclxuXHRcdFx0XHRkaXNwbGF5OiBmbGV4O1xyXG5cdFx0XHRcdGZsZXgtZGlyZWN0aW9uOiBjb2x1bW47XHJcblx0XHRcdFx0Z2FwOiAxcmVtO1xyXG5cdFx0XHRcdG1hcmdpbi10b3A6IDFyZW07XHJcblx0XHRcdH1cclxuXHRcdFx0XHJcblx0XHRcdC5zdGF0dXMtYmFyLWVudHJ5IHtcclxuXHRcdFx0XHRib3JkZXI6IDFweCBzb2xpZCB2YXIoLS1iYWNrZ3JvdW5kLW1vZGlmaWVyLWJvcmRlcik7XHJcblx0XHRcdFx0Ym9yZGVyLXJhZGl1czogNHB4O1xyXG5cdFx0XHRcdHBhZGRpbmc6IDFyZW07XHJcblx0XHRcdFx0YmFja2dyb3VuZC1jb2xvcjogdmFyKC0tYmFja2dyb3VuZC1zZWNvbmRhcnkpO1xyXG5cdFx0XHR9XHJcblx0XHRcdFxyXG5cdFx0XHQuc3RhdHVzLWJhci1lbnRyeSAuc2V0dGluZy1pdGVtIHtcclxuXHRcdFx0XHRib3JkZXItdG9wOiBub25lO1xyXG5cdFx0XHRcdHBhZGRpbmc6IDAuNXJlbSAwO1xyXG5cdFx0XHR9XHJcblx0XHRcdFxyXG5cdFx0XHQuc3RhdHVzLWJhci1lbnRyeSAuc2V0dGluZy1pdGVtLWluZm8ge1xyXG5cdFx0XHRcdGRpc3BsYXk6IG5vbmU7XHJcblx0XHRcdH1cclxuXHRcdFx0XHJcblx0XHRcdC5zdGF0dXMtYmFyLWVudHJ5IC5zZXR0aW5nLWl0ZW0tY29udHJvbCB7XHJcblx0XHRcdFx0ZmxleDogMTtcclxuXHRcdFx0fVxyXG5cdFx0XHRcclxuXHRcdFx0LnN0YXR1cy1iYXItZW50cnktcm93IHtcclxuXHRcdFx0XHRkaXNwbGF5OiBncmlkO1xyXG5cdFx0XHRcdGdyaWQtdGVtcGxhdGUtY29sdW1uczogYXV0byAxZnIgMWZyIDFmciAxZnIgYXV0byBhdXRvO1xyXG5cdFx0XHRcdGdhcDogMC41cmVtO1xyXG5cdFx0XHRcdGFsaWduLWl0ZW1zOiBjZW50ZXI7XHJcblx0XHRcdFx0cGFkZGluZzogMC43NXJlbTtcclxuXHRcdFx0XHRib3JkZXI6IDFweCBzb2xpZCB2YXIoLS1iYWNrZ3JvdW5kLW1vZGlmaWVyLWJvcmRlcik7XHJcblx0XHRcdFx0Ym9yZGVyLXJhZGl1czogNHB4O1xyXG5cdFx0XHRcdGJhY2tncm91bmQtY29sb3I6IHZhcigtLWJhY2tncm91bmQtc2Vjb25kYXJ5KTtcclxuXHRcdFx0XHRtYXJnaW4tYm90dG9tOiAwLjVyZW07XHJcblx0XHRcdH1cclxuXHRcdFx0XHJcblx0XHRcdC5zdGF0dXMtYmFyLWVudHJ5LXJvdyBsYWJlbCB7XHJcblx0XHRcdFx0Zm9udC1zaXplOiAxMXB4O1xyXG5cdFx0XHRcdGNvbG9yOiB2YXIoLS10ZXh0LW11dGVkKTtcclxuXHRcdFx0XHRtYXJnaW4tYm90dG9tOiAycHg7XHJcblx0XHRcdFx0ZGlzcGxheTogYmxvY2s7XHJcblx0XHRcdH1cclxuXHRcdFx0XHJcblx0XHRcdC5zdGF0dXMtYmFyLWVudHJ5LXJvdyAuZmllbGQtZGlzYWJsZWQge1xyXG5cdFx0XHRcdG9wYWNpdHk6IDAuNDtcclxuXHRcdFx0XHRwb2ludGVyLWV2ZW50czogbm9uZTtcclxuXHRcdFx0fVxyXG5cdFx0XHRcclxuXHRcdFx0LnN0YXR1cy1iYXItZW50cnktcm93IC5kcmFnLWhhbmRsZSB7XHJcblx0XHRcdFx0Y3Vyc29yOiBncmFiO1xyXG5cdFx0XHRcdG9wYWNpdHk6IDAuNTtcclxuXHRcdFx0XHRmb250LXNpemU6IDE2cHg7XHJcblx0XHRcdFx0dXNlci1zZWxlY3Q6IG5vbmU7XHJcblx0XHRcdH1cclxuXHRcdFx0XHJcblx0XHRcdC5zdGF0dXMtYmFyLWVudHJ5LXJvdyAuZHJhZy1oYW5kbGU6aG92ZXIge1xyXG5cdFx0XHRcdG9wYWNpdHk6IDE7XHJcblx0XHRcdH1cclxuXHRcdFx0XHJcblx0XHRcdC5zdGF0dXMtYmFyLWVudHJ5LXJvdyBpbnB1dFt0eXBlPVwidGV4dFwiXSxcclxuXHRcdFx0LnN0YXR1cy1iYXItZW50cnktcm93IHNlbGVjdCB7XHJcblx0XHRcdFx0d2lkdGg6IDEwMCU7XHJcblx0XHRcdH1cclxuXHRcdFx0XHJcblx0XHRcdC5zdGF0dXMtYmFyLWVudHJ5LXJvdyAuZGVsZXRlLWJ0biB7XHJcblx0XHRcdFx0cGFkZGluZzogNHB4IDhweDtcclxuXHRcdFx0XHRmb250LXNpemU6IDEycHg7XHJcblx0XHRcdH1cclxuXHRcdFx0XHJcblx0XHRcdC5zdGF0dXMtYmFyLWVudHJ5IGhyIHtcclxuXHRcdFx0XHRtYXJnaW4tdG9wOiAxcmVtO1xyXG5cdFx0XHRcdGJvcmRlcjogbm9uZTtcclxuXHRcdFx0XHRib3JkZXItdG9wOiAxcHggc29saWQgdmFyKC0tYmFja2dyb3VuZC1tb2RpZmllci1ib3JkZXIpO1xyXG5cdFx0XHR9XHJcblx0XHRcdFxyXG5cdFx0XHQvKiBTdGF0dXMgYmFyIGl0ZW0gc3R5bGluZyAqL1xyXG5cdFx0XHQuc3RhdHVzLWJhci1pdGVtW2FyaWEtbGFiZWwqPVwiRmx1c2hlZFwiXSB7XHJcblx0XHRcdFx0Y3Vyc29yOiBoZWxwO1xyXG5cdFx0XHRcdHRyYW5zaXRpb246IG9wYWNpdHkgMC4ycztcclxuXHRcdFx0fVxyXG5cdFx0XHRcclxuXHRcdFx0LnN0YXR1cy1iYXItaXRlbVthcmlhLWxhYmVsKj1cIkZsdXNoZWRcIl06aG92ZXIge1xyXG5cdFx0XHRcdG9wYWNpdHk6IDAuODtcclxuXHRcdFx0fVxyXG5cdFx0XHRcclxuXHRcdFx0LyogQ3VzdG9tIHRvb2x0aXAgKi9cclxuXHRcdFx0LmVmZm9ydC1jb3VudGVyLXRvb2x0aXAge1xyXG5cdFx0XHRcdHBvc2l0aW9uOiBmaXhlZDtcclxuXHRcdFx0XHRiYWNrZ3JvdW5kLWNvbG9yOiB2YXIoLS1iYWNrZ3JvdW5kLXNlY29uZGFyeSk7XHJcblx0XHRcdFx0Ym9yZGVyOiAxcHggc29saWQgdmFyKC0tYmFja2dyb3VuZC1tb2RpZmllci1ib3JkZXIpO1xyXG5cdFx0XHRcdGJvcmRlci1yYWRpdXM6IDZweDtcclxuXHRcdFx0XHRwYWRkaW5nOiA4cHggMTJweDtcclxuXHRcdFx0XHRmb250LXNpemU6IDEycHg7XHJcblx0XHRcdFx0bGluZS1oZWlnaHQ6IDEuNTtcclxuXHRcdFx0XHR3aGl0ZS1zcGFjZTogcHJlLWxpbmU7XHJcblx0XHRcdFx0ei1pbmRleDogMTAwMDtcclxuXHRcdFx0XHRwb2ludGVyLWV2ZW50czogbm9uZTtcclxuXHRcdFx0XHRib3gtc2hhZG93OiAwIDJweCA4cHggcmdiYSgwLCAwLCAwLCAwLjE1KTtcclxuXHRcdFx0XHRvcGFjaXR5OiAwO1xyXG5cdFx0XHRcdHRyYW5zaXRpb246IG9wYWNpdHkgMC4ycztcclxuXHRcdFx0fVxyXG5cdFx0XHRcclxuXHRcdFx0LmVmZm9ydC1jb3VudGVyLXRvb2x0aXAuc2hvdyB7XHJcblx0XHRcdFx0b3BhY2l0eTogMTtcclxuXHRcdFx0fVxyXG5cdFx0XHRcclxuXHRcdFx0LmVmZm9ydC1jb3VudGVyLXRvb2x0aXA6OmFmdGVyIHtcclxuXHRcdFx0XHRjb250ZW50OiAnJztcclxuXHRcdFx0XHRwb3NpdGlvbjogYWJzb2x1dGU7XHJcblx0XHRcdFx0Ym90dG9tOiAtNnB4O1xyXG5cdFx0XHRcdGxlZnQ6IDUwJTtcclxuXHRcdFx0XHR0cmFuc2Zvcm06IHRyYW5zbGF0ZVgoLTUwJSk7XHJcblx0XHRcdFx0d2lkdGg6IDA7XHJcblx0XHRcdFx0aGVpZ2h0OiAwO1xyXG5cdFx0XHRcdGJvcmRlci1sZWZ0OiA2cHggc29saWQgdHJhbnNwYXJlbnQ7XHJcblx0XHRcdFx0Ym9yZGVyLXJpZ2h0OiA2cHggc29saWQgdHJhbnNwYXJlbnQ7XHJcblx0XHRcdFx0Ym9yZGVyLXRvcDogNnB4IHNvbGlkIHZhcigtLWJhY2tncm91bmQtc2Vjb25kYXJ5KTtcclxuXHRcdFx0fVxyXG5cdFx0XHRcclxuXHRcdFx0LmVmZm9ydC1jb3VudGVyLXRvb2x0aXA6OmJlZm9yZSB7XHJcblx0XHRcdFx0Y29udGVudDogJyc7XHJcblx0XHRcdFx0cG9zaXRpb246IGFic29sdXRlO1xyXG5cdFx0XHRcdGJvdHRvbTogLTdweDtcclxuXHRcdFx0XHRsZWZ0OiA1MCU7XHJcblx0XHRcdFx0dHJhbnNmb3JtOiB0cmFuc2xhdGVYKC01MCUpO1xyXG5cdFx0XHRcdHdpZHRoOiAwO1xyXG5cdFx0XHRcdGhlaWdodDogMDtcclxuXHRcdFx0XHRib3JkZXItbGVmdDogN3B4IHNvbGlkIHRyYW5zcGFyZW50O1xyXG5cdFx0XHRcdGJvcmRlci1yaWdodDogN3B4IHNvbGlkIHRyYW5zcGFyZW50O1xyXG5cdFx0XHRcdGJvcmRlci10b3A6IDdweCBzb2xpZCB2YXIoLS1iYWNrZ3JvdW5kLW1vZGlmaWVyLWJvcmRlcik7XHJcblx0XHRcdH1cclxuXHRcdFx0XHJcblx0XHRcdC8qIERyYWcgaGFuZGxlIHN0eWxpbmcgKGZvciBmdXR1cmUgZHJhZy1hbmQtZHJvcCBmZWF0dXJlKSAqL1xyXG5cdFx0XHQuZHJhZy1oYW5kbGUge1xyXG5cdFx0XHRcdGN1cnNvcjogZ3JhYjtcclxuXHRcdFx0XHRvcGFjaXR5OiAwLjU7XHJcblx0XHRcdFx0bWFyZ2luLXJpZ2h0OiAwLjVyZW07XHJcblx0XHRcdH1cclxuXHRcdFx0XHJcblx0XHRcdC5kcmFnLWhhbmRsZTpob3ZlciB7XHJcblx0XHRcdFx0b3BhY2l0eTogMTtcclxuXHRcdFx0fVxyXG5cdFx0XHRcclxuXHRcdFx0LmRyYWctaGFuZGxlOmFjdGl2ZSB7XHJcblx0XHRcdFx0Y3Vyc29yOiBncmFiYmluZztcclxuXHRcdFx0fVxyXG5cdFx0YDtcclxuXHRcdGRvY3VtZW50LmhlYWQuYXBwZW5kQ2hpbGQoc3R5bGUpO1xyXG5cdH1cclxuXHJcblx0aGFuZGxlRWRpdG9yQ2hhbmdlKGVkaXRvcjogRWRpdG9yLCB2aWV3OiBNYXJrZG93blZpZXcpIHtcclxuXHRcdGNvbnN0IGZpbGVQYXRoID0gdmlldy5maWxlPy5wYXRoIHx8ICd1bmtub3duJztcclxuXHRcdGNvbnN0IGNvbnRlbnQgPSBlZGl0b3IuZ2V0VmFsdWUoKTtcclxuXHRcdGNvbnN0IHdvcmRDb3VudCA9IHRoaXMuY291bnRXb3Jkcyhjb250ZW50KTtcclxuXHRcdFxyXG5cdFx0Ly8gR2V0IGxhc3QgY29udGVudCBmb3IgdGhpcyBmaWxlXHJcblx0XHRjb25zdCBsYXN0Q29udGVudCA9IHRoaXMubGFzdENvbnRlbnRNYXAuZ2V0KGZpbGVQYXRoKSB8fCAnJztcclxuXHRcdGNvbnN0IGxhc3RXb3JkQ291bnQgPSB0aGlzLmNvdW50V29yZHMobGFzdENvbnRlbnQpO1xyXG5cdFx0XHJcblx0XHQvLyBPbmx5IGNvdW50IHBvc2l0aXZlIGRpZmZzICh0eXBpbmcsIG5vdCBkZWxldGluZylcclxuXHRcdGlmICh3b3JkQ291bnQgPiBsYXN0V29yZENvdW50KSB7XHJcblx0XHRcdGNvbnN0IGRpZmYgPSB3b3JkQ291bnQgLSBsYXN0V29yZENvdW50O1xyXG5cdFx0XHR0aGlzLm1lbW9yeVdvcmRDb3VudCArPSBkaWZmO1xyXG5cdFx0XHR0aGlzLmludmFsaWRhdGVDYWNoZSgpO1xyXG5cdFx0XHR0aGlzLnVwZGF0ZVN0YXR1c0JhcigpO1xyXG5cdFx0fVxyXG5cdFx0XHJcblx0XHQvLyBTdG9yZSBjdXJyZW50IGNvbnRlbnQgZm9yIHRoaXMgZmlsZVxyXG5cdFx0dGhpcy5sYXN0Q29udGVudE1hcC5zZXQoZmlsZVBhdGgsIGNvbnRlbnQpO1xyXG5cdFx0XHJcblx0XHQvLyBJbnZhbGlkYXRlIGNhY2hlcyBmb3Igbm90ZSBhbmQgdmF1bHQgY2FsY3VsYXRpb25zXHJcblx0XHR0aGlzLmludmFsaWRhdGVOb3RlQ2FjaGUoZmlsZVBhdGgpO1xyXG5cdFx0dGhpcy5pbnZhbGlkYXRlVmF1bHRDYWNoZSgpO1xyXG5cdH1cclxuXHRcclxuXHRoYW5kbGVTZWxlY3Rpb25DaGFuZ2UoZWRpdG9yOiBFZGl0b3IsIHZpZXc6IE1hcmtkb3duVmlldykge1xyXG5cdFx0Y29uc3Qgc2VsZWN0aW9uID0gZWRpdG9yLmdldFNlbGVjdGlvbigpO1xyXG5cdFx0XHJcblx0XHRpZiAoc2VsZWN0aW9uICYmIHNlbGVjdGlvbi5sZW5ndGggPiAwKSB7XHJcblx0XHRcdC8vIFRleHQgaXMgc2VsZWN0ZWQgLSBjb3VudCB3b3JkcyBpbiBzZWxlY3Rpb25cclxuXHRcdFx0Y29uc3Qgd29yZENvdW50ID0gdGhpcy5jb3VudFdvcmRzKHNlbGVjdGlvbik7XHJcblx0XHRcdGlmICh0aGlzLnNlbGVjdGVkVGV4dFdvcmRDb3VudCAhPT0gd29yZENvdW50KSB7XHJcblx0XHRcdFx0dGhpcy5zZWxlY3RlZFRleHRXb3JkQ291bnQgPSB3b3JkQ291bnQ7XHJcblx0XHRcdFx0dGhpcy51cGRhdGVTdGF0dXNCYXIoKTtcclxuXHRcdFx0fVxyXG5cdFx0fSBlbHNlIHtcclxuXHRcdFx0Ly8gTm8gc2VsZWN0aW9uIC0gY2xlYXIgc2VsZWN0ZWQgdGV4dCBjb3VudFxyXG5cdFx0XHRpZiAodGhpcy5zZWxlY3RlZFRleHRXb3JkQ291bnQgIT09IG51bGwpIHtcclxuXHRcdFx0XHR0aGlzLnNlbGVjdGVkVGV4dFdvcmRDb3VudCA9IG51bGw7XHJcblx0XHRcdFx0dGhpcy51cGRhdGVTdGF0dXNCYXIoKTtcclxuXHRcdFx0fVxyXG5cdFx0fVxyXG5cdH1cclxuXHJcblx0Y291bnRXb3Jkcyh0ZXh0OiBzdHJpbmcpOiBudW1iZXIge1xyXG5cdFx0aWYgKCF0ZXh0IHx8IHRleHQudHJpbSgpLmxlbmd0aCA9PT0gMCkgcmV0dXJuIDA7XHJcblx0XHRyZXR1cm4gdGV4dC50cmltKCkuc3BsaXQoL1xccysvKS5maWx0ZXIod29yZCA9PiB3b3JkLmxlbmd0aCA+IDApLmxlbmd0aDtcclxuXHR9XHJcblxyXG5cdGFzeW5jIGxvYWREYXRhYmFzZSgpIHtcclxuXHRcdHRyeSB7XHJcblx0XHRcdGNvbnN0IGFkYXB0ZXIgPSB0aGlzLmFwcC52YXVsdC5hZGFwdGVyO1xyXG5cdFx0XHRjb25zdCBwYXRoID0gYCR7dGhpcy5tYW5pZmVzdC5kaXJ9L2RhdGFiYXNlLmpzb25gO1xyXG5cdFx0XHRcclxuXHRcdFx0aWYgKGF3YWl0IGFkYXB0ZXIuZXhpc3RzKHBhdGgpKSB7XHJcblx0XHRcdFx0Y29uc3QgZGF0YSA9IGF3YWl0IGFkYXB0ZXIucmVhZChwYXRoKTtcclxuXHRcdFx0XHR0aGlzLmRhdGFiYXNlID0gSlNPTi5wYXJzZShkYXRhKTtcclxuXHRcdFx0fSBlbHNlIHtcclxuXHRcdFx0XHR0aGlzLmRhdGFiYXNlID0ge307XHJcblx0XHRcdH1cclxuXHRcdH0gY2F0Y2ggKGVycm9yKSB7XHJcblx0XHRcdGNvbnNvbGUuZXJyb3IoJ0ZhaWxlZCB0byBsb2FkIGRhdGFiYXNlOicsIGVycm9yKTtcclxuXHRcdFx0bmV3IE5vdGljZSgnRmFpbGVkIHRvIGxvYWQgd29yZCBjb3VudCBkYXRhYmFzZScpO1xyXG5cdFx0fVxyXG5cdH1cclxuXHJcblx0YXN5bmMgZmx1c2hUb0RhdGFiYXNlKCkge1xyXG5cdFx0aWYgKHRoaXMubWVtb3J5V29yZENvdW50ID09PSAwKSByZXR1cm47XHJcblxyXG5cdFx0dHJ5IHtcclxuXHRcdFx0Y29uc3QgdG9kYXkgPSB0aGlzLmdldERhdGVTdHJpbmcobmV3IERhdGUoKSk7XHJcblx0XHRcdGNvbnN0IGR1cmF0aW9uID0gTWF0aC5mbG9vcigoRGF0ZS5ub3coKSAtIHRoaXMuc2Vzc2lvblN0YXJ0VGltZSkgLyAxMDAwKTtcclxuXHJcblx0XHRcdGlmICghdGhpcy5kYXRhYmFzZVt0b2RheV0pIHtcclxuXHRcdFx0XHR0aGlzLmRhdGFiYXNlW3RvZGF5XSA9IFtdO1xyXG5cdFx0XHR9XHJcblxyXG5cdFx0XHRjb25zdCBzZXNzaW9uRGF0YTogU2Vzc2lvbkRhdGEgPSB7XHJcblx0XHRcdFx0c2NoZW1hVmVyc2lvbjogMSxcclxuXHRcdFx0XHRzZXNzaW9uOiB0aGlzLmN1cnJlbnRTZXNzaW9uLFxyXG5cdFx0XHRcdHN0YXJ0OiBuZXcgRGF0ZSh0aGlzLnNlc3Npb25TdGFydFRpbWUpLnRvSVNPU3RyaW5nKCksXHJcblx0XHRcdFx0dHlwZTogJ2NvdW50JyxcclxuXHRcdFx0XHRtZXRyaWNzOiB7XHJcblx0XHRcdFx0XHR3b3JkQ291bnQ6IHRoaXMubWVtb3J5V29yZENvdW50LFxyXG5cdFx0XHRcdFx0ZHVyYXRpb246IGR1cmF0aW9uXHJcblx0XHRcdFx0fVxyXG5cdFx0XHR9O1xyXG5cclxuXHRcdFx0dGhpcy5kYXRhYmFzZVt0b2RheV0ucHVzaChzZXNzaW9uRGF0YSk7XHJcblxyXG5cdFx0XHRjb25zdCBhZGFwdGVyID0gdGhpcy5hcHAudmF1bHQuYWRhcHRlcjtcclxuXHRcdFx0Y29uc3QgcGF0aCA9IGAke3RoaXMubWFuaWZlc3QuZGlyfS9kYXRhYmFzZS5qc29uYDtcclxuXHRcdFx0YXdhaXQgYWRhcHRlci53cml0ZShwYXRoLCBKU09OLnN0cmluZ2lmeSh0aGlzLmRhdGFiYXNlLCBudWxsLCAyKSk7XHJcblxyXG5cdFx0XHR0aGlzLmxhc3RGbHVzaFN1Y2Nlc3MgPSB0cnVlO1xyXG5cdFx0XHR0aGlzLmxhc3RGbHVzaFRpbWUgPSBEYXRlLm5vdygpO1xyXG5cdFx0XHR0aGlzLm1lbW9yeVdvcmRDb3VudCA9IDA7XHJcblx0XHRcdFxyXG5cdFx0XHQvLyBTdGFydCBuZXcgc2Vzc2lvblxyXG5cdFx0XHR0aGlzLmN1cnJlbnRTZXNzaW9uID0gZ2VuZXJhdGVVVUlEKCk7XHJcblx0XHRcdHRoaXMuc2Vzc2lvblN0YXJ0VGltZSA9IERhdGUubm93KCk7XHJcblx0XHRcdFxyXG5cdFx0XHR0aGlzLmludmFsaWRhdGVDYWNoZSgpO1xyXG5cdFx0XHR0aGlzLnVwZGF0ZVN0YXR1c0JhcigpO1xyXG5cdFx0fSBjYXRjaCAoZXJyb3IpIHtcclxuXHRcdFx0Y29uc29sZS5lcnJvcignRmFpbGVkIHRvIGZsdXNoIHRvIGRhdGFiYXNlOicsIGVycm9yKTtcclxuXHRcdFx0dGhpcy5sYXN0Rmx1c2hTdWNjZXNzID0gZmFsc2U7XHJcblx0XHRcdHRoaXMudXBkYXRlQWN0aXZlSW5kaWNhdG9yKCk7XHJcblx0XHRcdG5ldyBOb3RpY2UoJ0ZhaWxlZCB0byBzYXZlIHdvcmQgY291bnQgZGF0YScpO1xyXG5cdFx0fVxyXG5cdH1cclxuXHJcblx0Y2hlY2tNaWRuaWdodCgpIHtcclxuXHRcdGNvbnN0IG5vdyA9IG5ldyBEYXRlKCk7XHJcblx0XHRjb25zdCBsYXN0Rmx1c2ggPSBuZXcgRGF0ZSh0aGlzLmxhc3RGbHVzaFRpbWUpO1xyXG5cdFx0XHJcblx0XHRpZiAobm93LmdldERhdGUoKSAhPT0gbGFzdEZsdXNoLmdldERhdGUoKSkge1xyXG5cdFx0XHR0aGlzLmZsdXNoVG9EYXRhYmFzZSgpO1xyXG5cdFx0fVxyXG5cdH1cclxuXHJcblx0aW52YWxpZGF0ZUNhY2hlKCkge1xyXG5cdFx0dGhpcy5jb21wdXRlZENhY2hlLmNsZWFyKCk7XHJcblx0fVxyXG5cdFxyXG5cdGludmFsaWRhdGVOb3RlQ2FjaGUoZmlsZVBhdGg6IHN0cmluZykge1xyXG5cdFx0dGhpcy5ub3RlV29yZENvdW50Q2FjaGUuZGVsZXRlKGZpbGVQYXRoKTtcclxuXHRcdHRoaXMuaW52YWxpZGF0ZUNhY2hlKCk7XHJcblx0fVxyXG5cdFxyXG5cdGludmFsaWRhdGVWYXVsdENhY2hlKCkge1xyXG5cdFx0dGhpcy52YXVsdFdvcmRDb3VudENhY2hlID0gbnVsbDtcclxuXHRcdHRoaXMuaW52YWxpZGF0ZUNhY2hlKCk7XHJcblx0fVxyXG5cclxuXHRnZXREYXRlU3RyaW5nKGRhdGU6IERhdGUpOiBzdHJpbmcge1xyXG5cdFx0cmV0dXJuIGRhdGUudG9JU09TdHJpbmcoKS5zcGxpdCgnVCcpWzBdO1xyXG5cdH1cclxuXHJcblx0c2V0dXBTdGF0dXNCYXIoKSB7XHJcblx0XHQvLyBDbGVhciBleGlzdGluZyBlbGVtZW50cyAtIHByb3Blcmx5IHJlbW92ZSBmcm9tIERPTVxyXG5cdFx0dGhpcy5zdGF0dXNCYXJFbGVtZW50cy5mb3JFYWNoKGVsID0+IHtcclxuXHRcdFx0aWYgKGVsICYmIGVsLnBhcmVudE5vZGUpIHtcclxuXHRcdFx0XHRlbC5wYXJlbnROb2RlLnJlbW92ZUNoaWxkKGVsKTtcclxuXHRcdFx0fVxyXG5cdFx0fSk7XHJcblx0XHR0aGlzLnN0YXR1c0JhckVsZW1lbnRzLmNsZWFyKCk7XHJcblx0XHRcclxuXHRcdGlmICh0aGlzLmFjdGl2ZUluZGljYXRvciAmJiB0aGlzLmFjdGl2ZUluZGljYXRvci5wYXJlbnROb2RlKSB7XHJcblx0XHRcdHRoaXMuYWN0aXZlSW5kaWNhdG9yLnBhcmVudE5vZGUucmVtb3ZlQ2hpbGQodGhpcy5hY3RpdmVJbmRpY2F0b3IpO1xyXG5cdFx0XHR0aGlzLmFjdGl2ZUluZGljYXRvciA9IG51bGw7XHJcblx0XHR9XHJcblxyXG5cdFx0Ly8gQWRkIGFjdGl2ZSBpbmRpY2F0b3JcclxuXHRcdGlmICh0aGlzLnNldHRpbmdzLnNob3dBY3RpdmVJbmRpY2F0b3IpIHtcclxuXHRcdFx0dGhpcy5hY3RpdmVJbmRpY2F0b3IgPSB0aGlzLmFkZFN0YXR1c0Jhckl0ZW0oKTtcclxuXHRcdFx0dGhpcy51cGRhdGVBY3RpdmVJbmRpY2F0b3IoKTtcclxuXHRcdH1cclxuXHJcblx0XHQvLyBBZGQgc3RhdHVzIGJhciBlbnRyaWVzXHJcblx0XHRjb25zdCBzb3J0ZWRFbnRyaWVzID0gWy4uLnRoaXMuc2V0dGluZ3Muc3RhdHVzQmFyRW50cmllc10uc29ydCgoYSwgYikgPT4gYS5vcmRlciAtIGIub3JkZXIpO1xyXG5cdFx0XHJcblx0XHRmb3IgKGNvbnN0IGVudHJ5IG9mIHNvcnRlZEVudHJpZXMpIHtcclxuXHRcdFx0Y29uc3QgZWxlbWVudCA9IHRoaXMuYWRkU3RhdHVzQmFySXRlbSgpO1xyXG5cdFx0XHR0aGlzLnN0YXR1c0JhckVsZW1lbnRzLnNldChlbnRyeS5pZCwgZWxlbWVudCk7XHJcblx0XHRcdHRoaXMudXBkYXRlU3RhdHVzQmFyRW50cnkoZW50cnksIGVsZW1lbnQpO1xyXG5cdFx0fVxyXG5cdH1cclxuXHJcblx0dXBkYXRlQWN0aXZlSW5kaWNhdG9yKCkge1xyXG5cdFx0aWYgKCF0aGlzLmFjdGl2ZUluZGljYXRvcikgcmV0dXJuO1xyXG5cclxuXHRcdGNvbnN0IGNvbG9yID0gdGhpcy5sYXN0Rmx1c2hTdWNjZXNzID8gJyNhNjhmZjcnIDogJyNmZjQ0NDQnO1xyXG5cdFx0Y29uc3QgZmx1c2hUaW1lID0gbmV3IERhdGUodGhpcy5sYXN0Rmx1c2hUaW1lKTtcclxuXHRcdGNvbnN0IGhvdXJzID0gU3RyaW5nKGZsdXNoVGltZS5nZXRIb3VycygpKS5wYWRTdGFydCgyLCAnMCcpO1xyXG5cdFx0Y29uc3QgbWludXRlcyA9IFN0cmluZyhmbHVzaFRpbWUuZ2V0TWludXRlcygpKS5wYWRTdGFydCgyLCAnMCcpO1xyXG5cclxuXHRcdHRoaXMuYWN0aXZlSW5kaWNhdG9yLnNldFRleHQoJ1x1MjVDRicpO1xyXG5cdFx0dGhpcy5hY3RpdmVJbmRpY2F0b3Iuc3R5bGUuY29sb3IgPSBjb2xvcjtcclxuXHRcdHRoaXMuYWN0aXZlSW5kaWNhdG9yLnN0eWxlLmZvbnRTaXplID0gYCR7dGhpcy5zZXR0aW5ncy5mb250U2l6ZX1weGA7XHJcblx0XHRcclxuXHRcdGNvbnN0IHRvb2x0aXBDb250ZW50ID0gYEZsdXNoZWQ6ICR7aG91cnN9OiR7bWludXRlc31gO1xyXG5cdFx0XHJcblx0XHQvLyBBZGQgaG92ZXIgbGlzdGVuZXJzIGZvciBjdXN0b20gdG9vbHRpcFxyXG5cdFx0dGhpcy5hY3RpdmVJbmRpY2F0b3IuYWRkRXZlbnRMaXN0ZW5lcignbW91c2VlbnRlcicsIChlKSA9PiB7XHJcblx0XHRcdHRoaXMuc2hvd1Rvb2x0aXAodGhpcy5hY3RpdmVJbmRpY2F0b3IhLCB0b29sdGlwQ29udGVudCwgZSBhcyBNb3VzZUV2ZW50KTtcclxuXHRcdH0pO1xyXG5cdFx0XHJcblx0XHR0aGlzLmFjdGl2ZUluZGljYXRvci5hZGRFdmVudExpc3RlbmVyKCdtb3VzZWxlYXZlJywgKCkgPT4ge1xyXG5cdFx0XHR0aGlzLmhpZGVUb29sdGlwKCk7XHJcblx0XHR9KTtcclxuXHR9XHJcblxyXG5cdHVwZGF0ZVN0YXR1c0JhcigpIHtcclxuXHRcdHRoaXMudXBkYXRlQWN0aXZlSW5kaWNhdG9yKCk7XHJcblx0XHRcclxuXHRcdGZvciAoY29uc3QgZW50cnkgb2YgdGhpcy5zZXR0aW5ncy5zdGF0dXNCYXJFbnRyaWVzKSB7XHJcblx0XHRcdGNvbnN0IGVsZW1lbnQgPSB0aGlzLnN0YXR1c0JhckVsZW1lbnRzLmdldChlbnRyeS5pZCk7XHJcblx0XHRcdGlmIChlbGVtZW50KSB7XHJcblx0XHRcdFx0dGhpcy51cGRhdGVTdGF0dXNCYXJFbnRyeShlbnRyeSwgZWxlbWVudCk7XHJcblx0XHRcdH1cclxuXHRcdH1cclxuXHR9XHJcblxyXG5cdHVwZGF0ZVN0YXR1c0JhckVudHJ5KGVudHJ5OiBTdGF0dXNCYXJFbnRyeSwgZWxlbWVudDogSFRNTEVsZW1lbnQpIHtcclxuXHRcdC8vIEZvciB2YXVsdCB0eXBlLCBoYW5kbGUgYXN5bmMgY29tcHV0YXRpb25cclxuXHRcdGlmIChlbnRyeS5kaXNwbGF5VHlwZSA9PT0gJ3ZhdWx0Jykge1xyXG5cdFx0XHR0aGlzLnVwZGF0ZVZhdWx0U3RhdHVzQmFyRW50cnkoZW50cnksIGVsZW1lbnQpO1xyXG5cdFx0XHRyZXR1cm47XHJcblx0XHR9XHJcblx0XHRcclxuXHRcdGNvbnN0IHZhbHVlID0gdGhpcy5jb21wdXRlVmFsdWUoZW50cnkpO1xyXG5cdFx0Y29uc3QgZm9ybWF0dGVkID0gdmFsdWUgPT09IG51bGwgPyAnbm9EYXRhJyA6IHRoaXMuZm9ybWF0TnVtYmVyKHZhbHVlKTtcclxuXHRcdFxyXG5cdFx0Y29uc3QgaWNvbiA9IGVudHJ5Lmljb24gPyBgJHtlbnRyeS5pY29ufSBgIDogJyc7XHJcblx0XHRjb25zdCB0aXRsZSA9IGVudHJ5LnRpdGxlO1xyXG5cdFx0XHJcblx0XHQvLyBDbGVhciBlbGVtZW50IGFuZCBidWlsZCB3aXRoIHN0eWxlZCBzcGFuc1xyXG5cdFx0ZWxlbWVudC5lbXB0eSgpO1xyXG5cdFx0XHJcblx0XHRpZiAoZW50cnkudGl0bGVBZnRlclZhbHVlKSB7XHJcblx0XHRcdC8vIFZhbHVlIGNvbWVzIGJlZm9yZSB0aXRsZVxyXG5cdFx0XHRpZiAoaWNvbikge1xyXG5cdFx0XHRcdGNvbnN0IGljb25TcGFuID0gZWxlbWVudC5jcmVhdGVTcGFuKCk7XHJcblx0XHRcdFx0aWNvblNwYW4uc2V0VGV4dChpY29uKTtcclxuXHRcdFx0XHRpY29uU3Bhbi5zdHlsZS5mb250U2l6ZSA9IGAke3RoaXMuc2V0dGluZ3MuZm9udFNpemV9cHhgO1xyXG5cdFx0XHR9XHJcblx0XHRcdGNvbnN0IHZhbHVlU3BhbiA9IGVsZW1lbnQuY3JlYXRlU3BhbigpO1xyXG5cdFx0XHR2YWx1ZVNwYW4uc2V0VGV4dChmb3JtYXR0ZWQpO1xyXG5cdFx0XHR2YWx1ZVNwYW4uc3R5bGUuZm9udFNpemUgPSBgJHt0aGlzLnNldHRpbmdzLmRhdGFGb250U2l6ZX1weGA7XHJcblx0XHRcdFxyXG5cdFx0XHRjb25zdCB0aXRsZVNwYW4gPSBlbGVtZW50LmNyZWF0ZVNwYW4oKTtcclxuXHRcdFx0dGl0bGVTcGFuLnNldFRleHQodGl0bGUpO1xyXG5cdFx0XHR0aXRsZVNwYW4uc3R5bGUuZm9udFNpemUgPSBgJHt0aGlzLnNldHRpbmdzLmZvbnRTaXplfXB4YDtcclxuXHRcdH0gZWxzZSB7XHJcblx0XHRcdC8vIFRpdGxlIGNvbWVzIGJlZm9yZSB2YWx1ZSAoZGVmYXVsdClcclxuXHRcdFx0aWYgKGljb24pIHtcclxuXHRcdFx0XHRjb25zdCBpY29uU3BhbiA9IGVsZW1lbnQuY3JlYXRlU3BhbigpO1xyXG5cdFx0XHRcdGljb25TcGFuLnNldFRleHQoaWNvbik7XHJcblx0XHRcdFx0aWNvblNwYW4uc3R5bGUuZm9udFNpemUgPSBgJHt0aGlzLnNldHRpbmdzLmZvbnRTaXplfXB4YDtcclxuXHRcdFx0fVxyXG5cdFx0XHRjb25zdCB0aXRsZVNwYW4gPSBlbGVtZW50LmNyZWF0ZVNwYW4oKTtcclxuXHRcdFx0dGl0bGVTcGFuLnNldFRleHQodGl0bGUpO1xyXG5cdFx0XHR0aXRsZVNwYW4uc3R5bGUuZm9udFNpemUgPSBgJHt0aGlzLnNldHRpbmdzLmZvbnRTaXplfXB4YDtcclxuXHRcdFx0XHJcblx0XHRcdGNvbnN0IHZhbHVlU3BhbiA9IGVsZW1lbnQuY3JlYXRlU3BhbigpO1xyXG5cdFx0XHR2YWx1ZVNwYW4uc2V0VGV4dChmb3JtYXR0ZWQpO1xyXG5cdFx0XHR2YWx1ZVNwYW4uc3R5bGUuZm9udFNpemUgPSBgJHt0aGlzLnNldHRpbmdzLmRhdGFGb250U2l6ZX1weGA7XHJcblx0XHR9XHJcblx0XHRcclxuXHRcdGVsZW1lbnQuc3R5bGUuY29sb3IgPSB0aGlzLnNldHRpbmdzLmZvbnRDb2xvcjtcclxuXHRcdGVsZW1lbnQuc3R5bGUuYmFja2dyb3VuZENvbG9yID0gdGhpcy5zZXR0aW5ncy5iYWNrZ3JvdW5kQ29sb3I7XHJcblxyXG5cdFx0Ly8gQWRkIGN1c3RvbSB0b29sdGlwXHJcblx0XHRjb25zdCB0b29sdGlwQ29udGVudCA9IHRoaXMuZ2VuZXJhdGVUb29sdGlwKGVudHJ5LCB2YWx1ZSk7XHJcblx0XHRcclxuXHRcdC8vIFJlbW92ZSBvbGQgbGlzdGVuZXJzIGJ5IGNsb25pbmdcclxuXHRcdGNvbnN0IG5ld0VsZW1lbnQgPSBlbGVtZW50LmNsb25lTm9kZSh0cnVlKSBhcyBIVE1MRWxlbWVudDtcclxuXHRcdGVsZW1lbnQucGFyZW50Tm9kZT8ucmVwbGFjZUNoaWxkKG5ld0VsZW1lbnQsIGVsZW1lbnQpO1xyXG5cdFx0dGhpcy5zdGF0dXNCYXJFbGVtZW50cy5zZXQoZW50cnkuaWQsIG5ld0VsZW1lbnQpO1xyXG5cdFx0XHJcblx0XHRuZXdFbGVtZW50LmFkZEV2ZW50TGlzdGVuZXIoJ21vdXNlZW50ZXInLCAoZSkgPT4ge1xyXG5cdFx0XHR0aGlzLnNob3dUb29sdGlwKG5ld0VsZW1lbnQsIHRvb2x0aXBDb250ZW50LCBlIGFzIE1vdXNlRXZlbnQpO1xyXG5cdFx0fSk7XHJcblx0XHRcclxuXHRcdG5ld0VsZW1lbnQuYWRkRXZlbnRMaXN0ZW5lcignbW91c2VsZWF2ZScsICgpID0+IHtcclxuXHRcdFx0dGhpcy5oaWRlVG9vbHRpcCgpO1xyXG5cdFx0fSk7XHJcblx0fVxyXG5cdFxyXG5cdGFzeW5jIHVwZGF0ZVZhdWx0U3RhdHVzQmFyRW50cnkoZW50cnk6IFN0YXR1c0JhckVudHJ5LCBlbGVtZW50OiBIVE1MRWxlbWVudCkge1xyXG5cdFx0Y29uc3QgaWNvbiA9IGVudHJ5Lmljb24gPyBgJHtlbnRyeS5pY29ufSBgIDogJyc7XHJcblx0XHRjb25zdCB0aXRsZSA9IGVudHJ5LnRpdGxlO1xyXG5cdFx0XHJcblx0XHQvLyBTaG93IGxvYWRpbmcgc3RhdGVcclxuXHRcdGVsZW1lbnQuZW1wdHkoKTtcclxuXHRcdFxyXG5cdFx0aWYgKGVudHJ5LnRpdGxlQWZ0ZXJWYWx1ZSkge1xyXG5cdFx0XHRpZiAoaWNvbikge1xyXG5cdFx0XHRcdGNvbnN0IGljb25TcGFuID0gZWxlbWVudC5jcmVhdGVTcGFuKCk7XHJcblx0XHRcdFx0aWNvblNwYW4uc2V0VGV4dChpY29uKTtcclxuXHRcdFx0XHRpY29uU3Bhbi5zdHlsZS5mb250U2l6ZSA9IGAke3RoaXMuc2V0dGluZ3MuZm9udFNpemV9cHhgO1xyXG5cdFx0XHR9XHJcblx0XHRcdGNvbnN0IGxvYWRpbmdTcGFuID0gZWxlbWVudC5jcmVhdGVTcGFuKCk7XHJcblx0XHRcdGxvYWRpbmdTcGFuLnNldFRleHQoJy4uLicpO1xyXG5cdFx0XHRsb2FkaW5nU3Bhbi5zdHlsZS5mb250U2l6ZSA9IGAke3RoaXMuc2V0dGluZ3MuZGF0YUZvbnRTaXplfXB4YDtcclxuXHRcdFx0XHJcblx0XHRcdGNvbnN0IHRpdGxlU3BhbiA9IGVsZW1lbnQuY3JlYXRlU3BhbigpO1xyXG5cdFx0XHR0aXRsZVNwYW4uc2V0VGV4dCh0aXRsZSk7XHJcblx0XHRcdHRpdGxlU3Bhbi5zdHlsZS5mb250U2l6ZSA9IGAke3RoaXMuc2V0dGluZ3MuZm9udFNpemV9cHhgO1xyXG5cdFx0fSBlbHNlIHtcclxuXHRcdFx0aWYgKGljb24pIHtcclxuXHRcdFx0XHRjb25zdCBpY29uU3BhbiA9IGVsZW1lbnQuY3JlYXRlU3BhbigpO1xyXG5cdFx0XHRcdGljb25TcGFuLnNldFRleHQoaWNvbik7XHJcblx0XHRcdFx0aWNvblNwYW4uc3R5bGUuZm9udFNpemUgPSBgJHt0aGlzLnNldHRpbmdzLmZvbnRTaXplfXB4YDtcclxuXHRcdFx0fVxyXG5cdFx0XHRjb25zdCB0aXRsZVNwYW4gPSBlbGVtZW50LmNyZWF0ZVNwYW4oKTtcclxuXHRcdFx0dGl0bGVTcGFuLnNldFRleHQodGl0bGUpO1xyXG5cdFx0XHR0aXRsZVNwYW4uc3R5bGUuZm9udFNpemUgPSBgJHt0aGlzLnNldHRpbmdzLmZvbnRTaXplfXB4YDtcclxuXHRcdFx0XHJcblx0XHRcdGNvbnN0IGxvYWRpbmdTcGFuID0gZWxlbWVudC5jcmVhdGVTcGFuKCk7XHJcblx0XHRcdGxvYWRpbmdTcGFuLnNldFRleHQoJy4uLicpO1xyXG5cdFx0XHRsb2FkaW5nU3Bhbi5zdHlsZS5mb250U2l6ZSA9IGAke3RoaXMuc2V0dGluZ3MuZGF0YUZvbnRTaXplfXB4YDtcclxuXHRcdH1cclxuXHRcdFxyXG5cdFx0ZWxlbWVudC5zdHlsZS5jb2xvciA9IHRoaXMuc2V0dGluZ3MuZm9udENvbG9yO1xyXG5cdFx0ZWxlbWVudC5zdHlsZS5iYWNrZ3JvdW5kQ29sb3IgPSB0aGlzLnNldHRpbmdzLmJhY2tncm91bmRDb2xvcjtcclxuXHRcdFxyXG5cdFx0Ly8gQ29tcHV0ZSB2YXVsdCB3b3JkIGNvdW50IGFzeW5jaHJvbm91c2x5XHJcblx0XHRjb25zdCB2YWx1ZSA9IGF3YWl0IHRoaXMuY29tcHV0ZVZhdWx0V29yZENvdW50KCk7XHJcblx0XHRjb25zdCBmb3JtYXR0ZWQgPSB0aGlzLmZvcm1hdE51bWJlcih2YWx1ZSk7XHJcblx0XHRcclxuXHRcdC8vIFVwZGF0ZSB3aXRoIGFjdHVhbCB2YWx1ZVxyXG5cdFx0ZWxlbWVudC5lbXB0eSgpO1xyXG5cdFx0XHJcblx0XHRpZiAoZW50cnkudGl0bGVBZnRlclZhbHVlKSB7XHJcblx0XHRcdGlmIChpY29uKSB7XHJcblx0XHRcdFx0Y29uc3QgaWNvblNwYW4gPSBlbGVtZW50LmNyZWF0ZVNwYW4oKTtcclxuXHRcdFx0XHRpY29uU3Bhbi5zZXRUZXh0KGljb24pO1xyXG5cdFx0XHRcdGljb25TcGFuLnN0eWxlLmZvbnRTaXplID0gYCR7dGhpcy5zZXR0aW5ncy5mb250U2l6ZX1weGA7XHJcblx0XHRcdH1cclxuXHRcdFx0Y29uc3QgdmFsdWVTcGFuID0gZWxlbWVudC5jcmVhdGVTcGFuKCk7XHJcblx0XHRcdHZhbHVlU3Bhbi5zZXRUZXh0KGZvcm1hdHRlZCk7XHJcblx0XHRcdHZhbHVlU3Bhbi5zdHlsZS5mb250U2l6ZSA9IGAke3RoaXMuc2V0dGluZ3MuZGF0YUZvbnRTaXplfXB4YDtcclxuXHRcdFx0XHJcblx0XHRcdGNvbnN0IHRpdGxlU3BhbiA9IGVsZW1lbnQuY3JlYXRlU3BhbigpO1xyXG5cdFx0XHR0aXRsZVNwYW4uc2V0VGV4dCh0aXRsZSk7XHJcblx0XHRcdHRpdGxlU3Bhbi5zdHlsZS5mb250U2l6ZSA9IGAke3RoaXMuc2V0dGluZ3MuZm9udFNpemV9cHhgO1xyXG5cdFx0fSBlbHNlIHtcclxuXHRcdFx0aWYgKGljb24pIHtcclxuXHRcdFx0XHRjb25zdCBpY29uU3BhbiA9IGVsZW1lbnQuY3JlYXRlU3BhbigpO1xyXG5cdFx0XHRcdGljb25TcGFuLnNldFRleHQoaWNvbik7XHJcblx0XHRcdFx0aWNvblNwYW4uc3R5bGUuZm9udFNpemUgPSBgJHt0aGlzLnNldHRpbmdzLmZvbnRTaXplfXB4YDtcclxuXHRcdFx0fVxyXG5cdFx0XHRjb25zdCB0aXRsZVNwYW4gPSBlbGVtZW50LmNyZWF0ZVNwYW4oKTtcclxuXHRcdFx0dGl0bGVTcGFuLnNldFRleHQodGl0bGUpO1xyXG5cdFx0XHR0aXRsZVNwYW4uc3R5bGUuZm9udFNpemUgPSBgJHt0aGlzLnNldHRpbmdzLmZvbnRTaXplfXB4YDtcclxuXHRcdFx0XHJcblx0XHRcdGNvbnN0IHZhbHVlU3BhbiA9IGVsZW1lbnQuY3JlYXRlU3BhbigpO1xyXG5cdFx0XHR2YWx1ZVNwYW4uc2V0VGV4dChmb3JtYXR0ZWQpO1xyXG5cdFx0XHR2YWx1ZVNwYW4uc3R5bGUuZm9udFNpemUgPSBgJHt0aGlzLnNldHRpbmdzLmRhdGFGb250U2l6ZX1weGA7XHJcblx0XHR9XHJcblx0XHRcclxuXHRcdC8vIEFkZCBjdXN0b20gdG9vbHRpcFxyXG5cdFx0Y29uc3QgdG9vbHRpcENvbnRlbnQgPSB0aGlzLmdlbmVyYXRlVG9vbHRpcChlbnRyeSwgdmFsdWUpO1xyXG5cdFx0XHJcblx0XHQvLyBSZW1vdmUgb2xkIGxpc3RlbmVycyBieSBjbG9uaW5nXHJcblx0XHRjb25zdCBuZXdFbGVtZW50ID0gZWxlbWVudC5jbG9uZU5vZGUodHJ1ZSkgYXMgSFRNTEVsZW1lbnQ7XHJcblx0XHRlbGVtZW50LnBhcmVudE5vZGU/LnJlcGxhY2VDaGlsZChuZXdFbGVtZW50LCBlbGVtZW50KTtcclxuXHRcdHRoaXMuc3RhdHVzQmFyRWxlbWVudHMuc2V0KGVudHJ5LmlkLCBuZXdFbGVtZW50KTtcclxuXHRcdFxyXG5cdFx0bmV3RWxlbWVudC5hZGRFdmVudExpc3RlbmVyKCdtb3VzZWVudGVyJywgKGUpID0+IHtcclxuXHRcdFx0dGhpcy5zaG93VG9vbHRpcChuZXdFbGVtZW50LCB0b29sdGlwQ29udGVudCwgZSBhcyBNb3VzZUV2ZW50KTtcclxuXHRcdH0pO1xyXG5cdFx0XHJcblx0XHRuZXdFbGVtZW50LmFkZEV2ZW50TGlzdGVuZXIoJ21vdXNlbGVhdmUnLCAoKSA9PiB7XHJcblx0XHRcdHRoaXMuaGlkZVRvb2x0aXAoKTtcclxuXHRcdH0pO1xyXG5cdH1cclxuXHJcblx0Y29tcHV0ZVZhbHVlKGVudHJ5OiBTdGF0dXNCYXJFbnRyeSk6IG51bWJlciB8IG51bGwge1xyXG5cdFx0Ly8gSGFuZGxlIG5vdGUgYW5kIHZhdWx0IGRpc3BsYXkgdHlwZXMgc2VwYXJhdGVseSAodGhleSBpZ25vcmUgcmFuZ2UpXHJcblx0XHRpZiAoZW50cnkuZGlzcGxheVR5cGUgPT09ICdub3RlJykge1xyXG5cdFx0XHRyZXR1cm4gdGhpcy5jb21wdXRlTm90ZVdvcmRDb3VudCgpO1xyXG5cdFx0fVxyXG5cdFx0XHJcblx0XHRpZiAoZW50cnkuZGlzcGxheVR5cGUgPT09ICd2YXVsdCcpIHtcclxuXHRcdFx0cmV0dXJuIHRoaXMuY29tcHV0ZVZhdWx0V29yZENvdW50KCk7XHJcblx0XHR9XHJcblx0XHRcclxuXHRcdGNvbnN0IGNhY2hlS2V5ID0gYCR7ZW50cnkuaWR9LSR7dGhpcy5tZW1vcnlXb3JkQ291bnR9LSR7dGhpcy5sYXN0Rmx1c2hUaW1lfWA7XHJcblx0XHRjb25zdCBjYWNoZWQgPSB0aGlzLmNvbXB1dGVkQ2FjaGUuZ2V0KGNhY2hlS2V5KTtcclxuXHRcdFxyXG5cdFx0aWYgKGNhY2hlZCAmJiBEYXRlLm5vdygpIC0gY2FjaGVkLnRpbWVzdGFtcCA8IDEwMDApIHtcclxuXHRcdFx0cmV0dXJuIGNhY2hlZC52YWx1ZTtcclxuXHRcdH1cclxuXHJcblx0XHRjb25zdCB7IHN0YXJ0RGF0ZSwgZW5kRGF0ZSB9ID0gdGhpcy5nZXREYXRlUmFuZ2UoZW50cnkucmFuZ2UpO1xyXG5cdFx0Y29uc3QgZGF0YSA9IHRoaXMuZ2V0RGF0YUluUmFuZ2Uoc3RhcnREYXRlLCBlbmREYXRlKTtcclxuXHJcblx0XHRpZiAoZGF0YS5sZW5ndGggPT09IDAgJiYgdGhpcy5tZW1vcnlXb3JkQ291bnQgPT09IDApIHtcclxuXHRcdFx0cmV0dXJuIG51bGw7XHJcblx0XHR9XHJcblxyXG5cdFx0bGV0IHJlc3VsdDogbnVtYmVyO1xyXG5cclxuXHRcdHN3aXRjaCAoZW50cnkuZGlzcGxheVR5cGUpIHtcclxuXHRcdFx0Y2FzZSAndG90YWwnOlxyXG5cdFx0XHRcdHJlc3VsdCA9IGRhdGEucmVkdWNlKChzdW0sIHNlc3Npb24pID0+IHN1bSArIHNlc3Npb24ubWV0cmljcy53b3JkQ291bnQsIDApICsgdGhpcy5tZW1vcnlXb3JkQ291bnQ7XHJcblx0XHRcdFx0YnJlYWs7XHJcblx0XHRcdGNhc2UgJ2FjdGl2ZUF2ZXJhZ2UnOlxyXG5cdFx0XHRcdHJlc3VsdCA9IHRoaXMuY29tcHV0ZUFjdGl2ZUF2ZXJhZ2UoZGF0YSwgZW50cnkpO1xyXG5cdFx0XHRcdGJyZWFrO1xyXG5cdFx0XHRjYXNlICdwYWNlJzpcclxuXHRcdFx0XHRyZXN1bHQgPSB0aGlzLmNvbXB1dGVQYWNlKGRhdGEsIGVudHJ5KTtcclxuXHRcdFx0XHRicmVhaztcclxuXHRcdFx0ZGVmYXVsdDpcclxuXHRcdFx0XHRyZXN1bHQgPSAwO1xyXG5cdFx0fVxyXG5cclxuXHRcdHRoaXMuY29tcHV0ZWRDYWNoZS5zZXQoY2FjaGVLZXksIHsgdmFsdWU6IHJlc3VsdCwgdGltZXN0YW1wOiBEYXRlLm5vdygpIH0pO1xyXG5cdFx0cmV0dXJuIHJlc3VsdDtcclxuXHR9XHJcblx0XHJcblx0Y29tcHV0ZU5vdGVXb3JkQ291bnQoKTogbnVtYmVyIHwgbnVsbCB7XHJcblx0XHQvLyBJZiB0ZXh0IGlzIHNlbGVjdGVkLCBzaG93IHNlbGVjdGVkIHRleHQgd29yZCBjb3VudCBpbnN0ZWFkXHJcblx0XHRpZiAodGhpcy5zZWxlY3RlZFRleHRXb3JkQ291bnQgIT09IG51bGwpIHtcclxuXHRcdFx0cmV0dXJuIHRoaXMuc2VsZWN0ZWRUZXh0V29yZENvdW50O1xyXG5cdFx0fVxyXG5cdFx0XHJcblx0XHRjb25zdCBhY3RpdmVWaWV3ID0gdGhpcy5hcHAud29ya3NwYWNlLmdldEFjdGl2ZVZpZXdPZlR5cGUoTWFya2Rvd25WaWV3KTtcclxuXHRcdGlmICghYWN0aXZlVmlldyB8fCAhYWN0aXZlVmlldy5maWxlKSB7XHJcblx0XHRcdHJldHVybiBudWxsO1xyXG5cdFx0fVxyXG5cdFx0XHJcblx0XHRjb25zdCBmaWxlUGF0aCA9IGFjdGl2ZVZpZXcuZmlsZS5wYXRoO1xyXG5cdFx0XHJcblx0XHQvLyBDaGVjayBjYWNoZSBmaXJzdCAoY2FjaGUgZm9yIDIgc2Vjb25kcyB0byBhdm9pZCByZWNvdW50aW5nIG9uIGV2ZXJ5IGtleXN0cm9rZSlcclxuXHRcdGNvbnN0IGNhY2hlZCA9IHRoaXMubm90ZVdvcmRDb3VudENhY2hlLmdldChmaWxlUGF0aCk7XHJcblx0XHRpZiAoY2FjaGVkICYmIERhdGUubm93KCkgLSBjYWNoZWQudGltZXN0YW1wIDwgMjAwMCkge1xyXG5cdFx0XHRyZXR1cm4gY2FjaGVkLmNvdW50O1xyXG5cdFx0fVxyXG5cdFx0XHJcblx0XHQvLyBDb3VudCB3b3JkcyBpbiBjdXJyZW50IG5vdGVcclxuXHRcdGNvbnN0IGNvbnRlbnQgPSBhY3RpdmVWaWV3LmVkaXRvci5nZXRWYWx1ZSgpO1xyXG5cdFx0Y29uc3QgY291bnQgPSB0aGlzLmNvdW50V29yZHMoY29udGVudCk7XHJcblx0XHRcclxuXHRcdC8vIENhY2hlIHRoZSByZXN1bHRcclxuXHRcdHRoaXMubm90ZVdvcmRDb3VudENhY2hlLnNldChmaWxlUGF0aCwge1xyXG5cdFx0XHRjb3VudDogY291bnQsXHJcblx0XHRcdHRpbWVzdGFtcDogRGF0ZS5ub3coKVxyXG5cdFx0fSk7XHJcblx0XHRcclxuXHRcdHJldHVybiBjb3VudDtcclxuXHR9XHJcblx0XHJcblx0YXN5bmMgY29tcHV0ZVZhdWx0V29yZENvdW50KCk6IFByb21pc2U8bnVtYmVyPiB7XHJcblx0XHQvLyBDaGVjayBjYWNoZSBmaXJzdCAoY2FjaGUgZm9yIDMwIHNlY29uZHMgYW5kIG9ubHkgcmVjYWxjdWxhdGUgaWYgZmlsZSBjb3VudCBjaGFuZ2VkKVxyXG5cdFx0Y29uc3QgY3VycmVudEZpbGVDb3VudCA9IHRoaXMuYXBwLnZhdWx0LmdldE1hcmtkb3duRmlsZXMoKS5sZW5ndGg7XHJcblx0XHRcclxuXHRcdGlmICh0aGlzLnZhdWx0V29yZENvdW50Q2FjaGUgJiYgXHJcblx0XHRcdERhdGUubm93KCkgLSB0aGlzLnZhdWx0V29yZENvdW50Q2FjaGUudGltZXN0YW1wIDwgMzAwMDAgJiZcclxuXHRcdFx0dGhpcy52YXVsdFdvcmRDb3VudENhY2hlLmZpbGVDb3VudCA9PT0gY3VycmVudEZpbGVDb3VudCkge1xyXG5cdFx0XHRyZXR1cm4gdGhpcy52YXVsdFdvcmRDb3VudENhY2hlLmNvdW50O1xyXG5cdFx0fVxyXG5cdFx0XHJcblx0XHQvLyBDYWxjdWxhdGUgdmF1bHQgd29yZCBjb3VudCBhc3luY2hyb25vdXNseSBpbiBjaHVua3MgdG8gYXZvaWQgYmxvY2tpbmdcclxuXHRcdGxldCB0b3RhbFdvcmRzID0gMDtcclxuXHRcdGNvbnN0IGZpbGVzID0gdGhpcy5hcHAudmF1bHQuZ2V0TWFya2Rvd25GaWxlcygpO1xyXG5cdFx0XHJcblx0XHQvLyBQcm9jZXNzIGluIGNodW5rcyBvZiA1MCBmaWxlcyB0byBhdm9pZCBVSSBmcmVlemVcclxuXHRcdGNvbnN0IGNodW5rU2l6ZSA9IDUwO1xyXG5cdFx0Zm9yIChsZXQgaSA9IDA7IGkgPCBmaWxlcy5sZW5ndGg7IGkgKz0gY2h1bmtTaXplKSB7XHJcblx0XHRcdGNvbnN0IGNodW5rID0gZmlsZXMuc2xpY2UoaSwgaSArIGNodW5rU2l6ZSk7XHJcblx0XHRcdFxyXG5cdFx0XHQvLyBQcm9jZXNzIGNodW5rXHJcblx0XHRcdGZvciAoY29uc3QgZmlsZSBvZiBjaHVuaykge1xyXG5cdFx0XHRcdHRyeSB7XHJcblx0XHRcdFx0XHRjb25zdCBjb250ZW50ID0gYXdhaXQgdGhpcy5hcHAudmF1bHQuY2FjaGVkUmVhZChmaWxlKTtcclxuXHRcdFx0XHRcdHRvdGFsV29yZHMgKz0gdGhpcy5jb3VudFdvcmRzKGNvbnRlbnQpO1xyXG5cdFx0XHRcdH0gY2F0Y2ggKGVycm9yKSB7XHJcblx0XHRcdFx0XHRjb25zb2xlLmVycm9yKGBGYWlsZWQgdG8gcmVhZCBmaWxlICR7ZmlsZS5wYXRofTpgLCBlcnJvcik7XHJcblx0XHRcdFx0fVxyXG5cdFx0XHR9XHJcblx0XHRcdFxyXG5cdFx0XHQvLyBZaWVsZCB0byBVSSB0aHJlYWQgZXZlcnkgY2h1bmtcclxuXHRcdFx0aWYgKGkgKyBjaHVua1NpemUgPCBmaWxlcy5sZW5ndGgpIHtcclxuXHRcdFx0XHRhd2FpdCBuZXcgUHJvbWlzZShyZXNvbHZlID0+IHNldFRpbWVvdXQocmVzb2x2ZSwgMCkpO1xyXG5cdFx0XHR9XHJcblx0XHR9XHJcblx0XHRcclxuXHRcdC8vIENhY2hlIHRoZSByZXN1bHRcclxuXHRcdHRoaXMudmF1bHRXb3JkQ291bnRDYWNoZSA9IHtcclxuXHRcdFx0Y291bnQ6IHRvdGFsV29yZHMsXHJcblx0XHRcdHRpbWVzdGFtcDogRGF0ZS5ub3coKSxcclxuXHRcdFx0ZmlsZUNvdW50OiBjdXJyZW50RmlsZUNvdW50XHJcblx0XHR9O1xyXG5cdFx0XHJcblx0XHRyZXR1cm4gdG90YWxXb3JkcztcclxuXHR9XHJcblxyXG5cdGNvbXB1dGVBY3RpdmVBdmVyYWdlKGRhdGE6IFNlc3Npb25EYXRhW10sIGVudHJ5OiBTdGF0dXNCYXJFbnRyeSk6IG51bWJlciB7XHJcblx0XHRjb25zdCB0b3RhbFdvcmRzID0gZGF0YS5yZWR1Y2UoKHN1bSwgcykgPT4gc3VtICsgcy5tZXRyaWNzLndvcmRDb3VudCwgMCkgKyB0aGlzLm1lbW9yeVdvcmRDb3VudDtcclxuXHRcdGNvbnN0IGludGVydmFsID0gZW50cnkuYXZlcmFnZUludGVydmFsIHx8ICdkYXknO1xyXG5cdFx0XHJcblx0XHQvLyBDb3VudCBhY3RpdmUgaW50ZXJ2YWxzXHJcblx0XHRjb25zdCBhY3RpdmVJbnRlcnZhbHMgPSBuZXcgU2V0PHN0cmluZz4oKTtcclxuXHRcdFxyXG5cdFx0Zm9yIChjb25zdCBzZXNzaW9uIG9mIGRhdGEpIHtcclxuXHRcdFx0Y29uc3QgZGF0ZSA9IG5ldyBEYXRlKHNlc3Npb24uc3RhcnQpO1xyXG5cdFx0XHRjb25zdCBrZXkgPSB0aGlzLmdldEludGVydmFsS2V5KGRhdGUsIGludGVydmFsKTtcclxuXHRcdFx0YWN0aXZlSW50ZXJ2YWxzLmFkZChrZXkpO1xyXG5cdFx0fVxyXG5cclxuXHRcdGlmICh0aGlzLm1lbW9yeVdvcmRDb3VudCA+IDApIHtcclxuXHRcdFx0Y29uc3Qga2V5ID0gdGhpcy5nZXRJbnRlcnZhbEtleShuZXcgRGF0ZSgpLCBpbnRlcnZhbCk7XHJcblx0XHRcdGFjdGl2ZUludGVydmFscy5hZGQoa2V5KTtcclxuXHRcdH1cclxuXHJcblx0XHRjb25zdCBjb3VudCA9IGFjdGl2ZUludGVydmFscy5zaXplIHx8IDE7XHJcblx0XHRyZXR1cm4gTWF0aC5yb3VuZCh0b3RhbFdvcmRzIC8gY291bnQpO1xyXG5cdH1cclxuXHJcblx0Z2V0SW50ZXJ2YWxLZXkoZGF0ZTogRGF0ZSwgaW50ZXJ2YWw6IHN0cmluZyk6IHN0cmluZyB7XHJcblx0XHRzd2l0Y2ggKGludGVydmFsKSB7XHJcblx0XHRcdGNhc2UgJ21pbnV0ZSc6IHJldHVybiBgJHtkYXRlLmdldEZ1bGxZZWFyKCl9LSR7ZGF0ZS5nZXRNb250aCgpfS0ke2RhdGUuZ2V0RGF0ZSgpfS0ke2RhdGUuZ2V0SG91cnMoKX0tJHtkYXRlLmdldE1pbnV0ZXMoKX1gO1xyXG5cdFx0XHRjYXNlICdob3VyJzogcmV0dXJuIGAke2RhdGUuZ2V0RnVsbFllYXIoKX0tJHtkYXRlLmdldE1vbnRoKCl9LSR7ZGF0ZS5nZXREYXRlKCl9LSR7ZGF0ZS5nZXRIb3VycygpfWA7XHJcblx0XHRcdGNhc2UgJ2RheSc6IHJldHVybiB0aGlzLmdldERhdGVTdHJpbmcoZGF0ZSk7XHJcblx0XHRcdGNhc2UgJ3dlZWsnOiByZXR1cm4gYCR7ZGF0ZS5nZXRGdWxsWWVhcigpfS1XJHt0aGlzLmdldFdlZWtOdW1iZXIoZGF0ZSl9YDtcclxuXHRcdFx0Y2FzZSAnbW9udGgnOiByZXR1cm4gYCR7ZGF0ZS5nZXRGdWxsWWVhcigpfS0ke2RhdGUuZ2V0TW9udGgoKX1gO1xyXG5cdFx0XHRjYXNlICd5ZWFyJzogcmV0dXJuIGAke2RhdGUuZ2V0RnVsbFllYXIoKX1gO1xyXG5cdFx0XHRkZWZhdWx0OiByZXR1cm4gdGhpcy5nZXREYXRlU3RyaW5nKGRhdGUpO1xyXG5cdFx0fVxyXG5cdH1cclxuXHJcblx0Z2V0V2Vla051bWJlcihkYXRlOiBEYXRlKTogbnVtYmVyIHtcclxuXHRcdGNvbnN0IGQgPSBuZXcgRGF0ZShEYXRlLlVUQyhkYXRlLmdldEZ1bGxZZWFyKCksIGRhdGUuZ2V0TW9udGgoKSwgZGF0ZS5nZXREYXRlKCkpKTtcclxuXHRcdGNvbnN0IGRheU51bSA9IGQuZ2V0VVRDRGF5KCkgfHwgNztcclxuXHRcdGQuc2V0VVRDRGF0ZShkLmdldFVUQ0RhdGUoKSArIDQgLSBkYXlOdW0pO1xyXG5cdFx0Y29uc3QgeWVhclN0YXJ0ID0gbmV3IERhdGUoRGF0ZS5VVEMoZC5nZXRVVENGdWxsWWVhcigpLCAwLCAxKSk7XHJcblx0XHRyZXR1cm4gTWF0aC5jZWlsKCgoKGQuZ2V0VGltZSgpIC0geWVhclN0YXJ0LmdldFRpbWUoKSkgLyA4NjQwMDAwMCkgKyAxKSAvIDcpO1xyXG5cdH1cclxuXHJcblx0Y29tcHV0ZVBhY2UoZGF0YTogU2Vzc2lvbkRhdGFbXSwgZW50cnk6IFN0YXR1c0JhckVudHJ5KTogbnVtYmVyIHtcclxuXHRcdC8vIFNpbXBsaWZpZWQgcGFjZSBjYWxjdWxhdGlvbiAtIGNvbXBhcmUgdG8gcHJldmlvdXMgcGVyaW9kXHJcblx0XHRjb25zdCBjdXJyZW50VG90YWwgPSBkYXRhLnJlZHVjZSgoc3VtLCBzKSA9PiBzdW0gKyBzLm1ldHJpY3Mud29yZENvdW50LCAwKTtcclxuXHRcdHJldHVybiBjdXJyZW50VG90YWw7IC8vIFdvdWxkIG5lZWQgcHJldmlvdXMgcGVyaW9kIGRhdGEgZm9yIHRydWUgcGFjZVxyXG5cdH1cclxuXHJcblx0Z2V0RGF0ZVJhbmdlKHJhbmdlOiBzdHJpbmcpOiB7IHN0YXJ0RGF0ZTogRGF0ZTsgZW5kRGF0ZTogRGF0ZSB9IHtcclxuXHRcdGNvbnN0IG5vdyA9IG5ldyBEYXRlKCk7XHJcblx0XHRjb25zdCBlbmREYXRlID0gbmV3IERhdGUobm93KTtcclxuXHRcdGxldCBzdGFydERhdGUgPSBuZXcgRGF0ZShub3cpO1xyXG5cclxuXHRcdHN3aXRjaCAocmFuZ2UpIHtcclxuXHRcdFx0Y2FzZSAnc2Vzc2lvbic6XHJcblx0XHRcdFx0c3RhcnREYXRlID0gbmV3IERhdGUodGhpcy5zZXNzaW9uU3RhcnRUaW1lKTtcclxuXHRcdFx0XHRicmVhaztcclxuXHRcdFx0Y2FzZSAnaG91cic6XHJcblx0XHRcdFx0c3RhcnREYXRlLnNldEhvdXJzKHN0YXJ0RGF0ZS5nZXRIb3VycygpIC0gMSk7XHJcblx0XHRcdFx0YnJlYWs7XHJcblx0XHRcdGNhc2UgJ2RheSc6XHJcblx0XHRcdFx0c3RhcnREYXRlLnNldEhvdXJzKDAsIDAsIDAsIDApO1xyXG5cdFx0XHRcdGJyZWFrO1xyXG5cdFx0XHRjYXNlICd3ZWVrJzpcclxuXHRcdFx0XHRzdGFydERhdGUuc2V0RGF0ZShzdGFydERhdGUuZ2V0RGF0ZSgpIC0gc3RhcnREYXRlLmdldERheSgpKTtcclxuXHRcdFx0XHRzdGFydERhdGUuc2V0SG91cnMoMCwgMCwgMCwgMCk7XHJcblx0XHRcdFx0YnJlYWs7XHJcblx0XHRcdGNhc2UgJ21vbnRoJzpcclxuXHRcdFx0XHRzdGFydERhdGUuc2V0RGF0ZSgxKTtcclxuXHRcdFx0XHRzdGFydERhdGUuc2V0SG91cnMoMCwgMCwgMCwgMCk7XHJcblx0XHRcdFx0YnJlYWs7XHJcblx0XHRcdGNhc2UgJ3F1YXJ0ZXInOlxyXG5cdFx0XHRcdGNvbnN0IHF1YXJ0ZXIgPSBNYXRoLmZsb29yKHN0YXJ0RGF0ZS5nZXRNb250aCgpIC8gMyk7XHJcblx0XHRcdFx0c3RhcnREYXRlLnNldE1vbnRoKHF1YXJ0ZXIgKiAzLCAxKTtcclxuXHRcdFx0XHRzdGFydERhdGUuc2V0SG91cnMoMCwgMCwgMCwgMCk7XHJcblx0XHRcdFx0YnJlYWs7XHJcblx0XHRcdGNhc2UgJ3llYXInOlxyXG5cdFx0XHRcdHN0YXJ0RGF0ZS5zZXRNb250aCgwLCAxKTtcclxuXHRcdFx0XHRzdGFydERhdGUuc2V0SG91cnMoMCwgMCwgMCwgMCk7XHJcblx0XHRcdFx0YnJlYWs7XHJcblx0XHRcdGNhc2UgJ2xhc3QyNGgnOlxyXG5cdFx0XHRcdHN0YXJ0RGF0ZS5zZXRIb3VycyhzdGFydERhdGUuZ2V0SG91cnMoKSAtIDI0KTtcclxuXHRcdFx0XHRicmVhaztcclxuXHRcdFx0Y2FzZSAnbGFzdDdkJzpcclxuXHRcdFx0XHRzdGFydERhdGUuc2V0RGF0ZShzdGFydERhdGUuZ2V0RGF0ZSgpIC0gNyk7XHJcblx0XHRcdFx0YnJlYWs7XHJcblx0XHRcdGNhc2UgJ2xhc3QzMGQnOlxyXG5cdFx0XHRcdHN0YXJ0RGF0ZS5zZXREYXRlKHN0YXJ0RGF0ZS5nZXREYXRlKCkgLSAzMCk7XHJcblx0XHRcdFx0YnJlYWs7XHJcblx0XHRcdGNhc2UgJ2xhc3Q5MGQnOlxyXG5cdFx0XHRcdHN0YXJ0RGF0ZS5zZXREYXRlKHN0YXJ0RGF0ZS5nZXREYXRlKCkgLSA5MCk7XHJcblx0XHRcdFx0YnJlYWs7XHJcblx0XHRcdGNhc2UgJ2xhc3QzNjVkJzpcclxuXHRcdFx0XHRzdGFydERhdGUuc2V0RGF0ZShzdGFydERhdGUuZ2V0RGF0ZSgpIC0gMzY1KTtcclxuXHRcdFx0XHRicmVhaztcclxuXHRcdFx0Y2FzZSAndG90YWwnOlxyXG5cdFx0XHRcdHN0YXJ0RGF0ZSA9IG5ldyBEYXRlKDApO1xyXG5cdFx0XHRcdGJyZWFrO1xyXG5cdFx0fVxyXG5cclxuXHRcdHJldHVybiB7IHN0YXJ0RGF0ZSwgZW5kRGF0ZSB9O1xyXG5cdH1cclxuXHJcblx0Z2V0RGF0YUluUmFuZ2Uoc3RhcnREYXRlOiBEYXRlLCBlbmREYXRlOiBEYXRlKTogU2Vzc2lvbkRhdGFbXSB7XHJcblx0XHRjb25zdCByZXN1bHQ6IFNlc3Npb25EYXRhW10gPSBbXTtcclxuXHRcdFxyXG5cdFx0Zm9yIChjb25zdCBbZGF0ZVN0ciwgc2Vzc2lvbnNdIG9mIE9iamVjdC5lbnRyaWVzKHRoaXMuZGF0YWJhc2UpKSB7XHJcblx0XHRcdGNvbnN0IGRhdGUgPSBuZXcgRGF0ZShkYXRlU3RyKTtcclxuXHRcdFx0aWYgKGRhdGUgPj0gc3RhcnREYXRlICYmIGRhdGUgPD0gZW5kRGF0ZSkge1xyXG5cdFx0XHRcdHJlc3VsdC5wdXNoKC4uLnNlc3Npb25zKTtcclxuXHRcdFx0fVxyXG5cdFx0fVxyXG5cclxuXHRcdHJldHVybiByZXN1bHQ7XHJcblx0fVxyXG5cclxuXHRnZW5lcmF0ZVRvb2x0aXAoZW50cnk6IFN0YXR1c0JhckVudHJ5LCB2YWx1ZTogbnVtYmVyIHwgbnVsbCk6IHN0cmluZyB7XHJcblx0XHRpZiAodmFsdWUgPT09IG51bGwpIHJldHVybiAnTm8gZGF0YSBhdmFpbGFibGUnO1xyXG5cclxuXHRcdGNvbnN0IGxpbmVzID0gW1xyXG5cdFx0XHRgJHt2YWx1ZX0gd29yZHNgLFxyXG5cdFx0XHRgRGlzcGxheTogJHtlbnRyeS5kaXNwbGF5VHlwZX1gXHJcblx0XHRdO1xyXG5cdFx0XHJcblx0XHQvLyBBZGQgcmFuZ2UgaW5mbyBvbmx5IGZvciBub24tbm90ZS92YXVsdCB0eXBlc1xyXG5cdFx0aWYgKGVudHJ5LmRpc3BsYXlUeXBlICE9PSAnbm90ZScgJiYgZW50cnkuZGlzcGxheVR5cGUgIT09ICd2YXVsdCcpIHtcclxuXHRcdFx0bGluZXMuc3BsaWNlKDEsIDAsIGBSYW5nZTogJHtlbnRyeS5yYW5nZX1gKTtcclxuXHRcdFx0XHJcblx0XHRcdC8vIEZpbmQgaGlnaGVzdCBkYXkgaW4gcmFuZ2VcclxuXHRcdFx0Y29uc3QgeyBzdGFydERhdGUsIGVuZERhdGUgfSA9IHRoaXMuZ2V0RGF0ZVJhbmdlKGVudHJ5LnJhbmdlKTtcclxuXHRcdFx0bGV0IGhpZ2hlc3REYXkgPSB7IGRhdGU6ICcnLCBjb3VudDogMCB9O1xyXG5cclxuXHRcdFx0Zm9yIChjb25zdCBbZGF0ZVN0ciwgc2Vzc2lvbnNdIG9mIE9iamVjdC5lbnRyaWVzKHRoaXMuZGF0YWJhc2UpKSB7XHJcblx0XHRcdFx0Y29uc3QgZGF0ZSA9IG5ldyBEYXRlKGRhdGVTdHIpO1xyXG5cdFx0XHRcdGlmIChkYXRlID49IHN0YXJ0RGF0ZSAmJiBkYXRlIDw9IGVuZERhdGUpIHtcclxuXHRcdFx0XHRcdGNvbnN0IGNvdW50ID0gc2Vzc2lvbnMucmVkdWNlKChzdW0sIHMpID0+IHN1bSArIHMubWV0cmljcy53b3JkQ291bnQsIDApO1xyXG5cdFx0XHRcdFx0aWYgKGNvdW50ID4gaGlnaGVzdERheS5jb3VudCkge1xyXG5cdFx0XHRcdFx0XHRoaWdoZXN0RGF5ID0geyBkYXRlOiBkYXRlU3RyLCBjb3VudCB9O1xyXG5cdFx0XHRcdFx0fVxyXG5cdFx0XHRcdH1cclxuXHRcdFx0fVxyXG5cclxuXHRcdFx0aWYgKGhpZ2hlc3REYXkuY291bnQgPiAwKSB7XHJcblx0XHRcdFx0Y29uc3QgW3llYXIsIG1vbnRoLCBkYXldID0gaGlnaGVzdERheS5kYXRlLnNwbGl0KCctJyk7XHJcblx0XHRcdFx0bGluZXMucHVzaChgSGlnaGVzdDogJHtkYXl9LSR7bW9udGh9LSR7eWVhci5zbGljZSgyKX06ICR7dGhpcy5mb3JtYXROdW1iZXIoaGlnaGVzdERheS5jb3VudCl9YCk7XHJcblx0XHRcdH1cclxuXHRcdH0gZWxzZSBpZiAoZW50cnkuZGlzcGxheVR5cGUgPT09ICdub3RlJykge1xyXG5cdFx0XHRpZiAodGhpcy5zZWxlY3RlZFRleHRXb3JkQ291bnQgIT09IG51bGwpIHtcclxuXHRcdFx0XHRsaW5lcy5wdXNoKCdTZWxlY3RlZCB0ZXh0Jyk7XHJcblx0XHRcdH0gZWxzZSB7XHJcblx0XHRcdFx0bGluZXMucHVzaCgnQ3VycmVudCBub3RlJyk7XHJcblx0XHRcdH1cclxuXHRcdH0gZWxzZSBpZiAoZW50cnkuZGlzcGxheVR5cGUgPT09ICd2YXVsdCcpIHtcclxuXHRcdFx0bGluZXMucHVzaCgnRW50aXJlIHZhdWx0Jyk7XHJcblx0XHR9XHJcblxyXG5cdFx0cmV0dXJuIGxpbmVzLmpvaW4oJ1xcbicpO1xyXG5cdH1cclxuXHJcblx0Zm9ybWF0TnVtYmVyKG51bTogbnVtYmVyKTogc3RyaW5nIHtcclxuXHRcdGlmIChudW0gPCAxMDAwKSByZXR1cm4gbnVtLnRvU3RyaW5nKCk7XHJcblx0XHRpZiAobnVtIDwgMTAwMDApIHJldHVybiAobnVtIC8gMTAwMCkudG9GaXhlZCgxKSArICdrJztcclxuXHRcdGlmIChudW0gPCAxMDAwMDAwKSByZXR1cm4gTWF0aC5yb3VuZChudW0gLyAxMDAwKSArICdrJztcclxuXHRcdHJldHVybiAobnVtIC8gMTAwMDAwMCkudG9GaXhlZCgxKSArICdtJztcclxuXHR9XHJcblxyXG5cdGFzeW5jIGxvYWRTZXR0aW5ncygpIHtcclxuXHRcdHRoaXMuc2V0dGluZ3MgPSBPYmplY3QuYXNzaWduKHt9LCBERUZBVUxUX1NFVFRJTkdTLCBhd2FpdCB0aGlzLmxvYWREYXRhKCkpO1xyXG5cdH1cclxuXHJcblx0YXN5bmMgc2F2ZVNldHRpbmdzKCkge1xyXG5cdFx0YXdhaXQgdGhpcy5zYXZlRGF0YSh0aGlzLnNldHRpbmdzKTtcclxuXHRcdHRoaXMuc2V0dXBTdGF0dXNCYXIoKTtcclxuXHR9XHJcbn1cclxuXHJcbmNsYXNzIEVmZm9ydENvdW50ZXJTZXR0aW5nVGFiIGV4dGVuZHMgUGx1Z2luU2V0dGluZ1RhYiB7XHJcblx0cGx1Z2luOiBFZmZvcnRDb3VudGVyUGx1Z2luO1xyXG5cclxuXHRjb25zdHJ1Y3RvcihhcHA6IEFwcCwgcGx1Z2luOiBFZmZvcnRDb3VudGVyUGx1Z2luKSB7XHJcblx0XHRzdXBlcihhcHAsIHBsdWdpbik7XHJcblx0XHR0aGlzLnBsdWdpbiA9IHBsdWdpbjtcclxuXHR9XHJcblxyXG5cdGRpc3BsYXkoKTogdm9pZCB7XHJcblx0XHRjb25zdCB7IGNvbnRhaW5lckVsIH0gPSB0aGlzO1xyXG5cdFx0Y29udGFpbmVyRWwuZW1wdHkoKTtcclxuXHJcblx0XHRjb250YWluZXJFbC5jcmVhdGVFbCgnaDInLCB7IHRleHQ6ICdFZmZvcnQgQ291bnRlciBTZXR0aW5ncycgfSk7XHJcblxyXG5cdFx0Ly8gRGF0YWJhc2UgY2hlY2tcclxuXHRcdG5ldyBTZXR0aW5nKGNvbnRhaW5lckVsKVxyXG5cdFx0XHQuc2V0TmFtZSgnRGF0YWJhc2UgU3RhdHVzJylcclxuXHRcdFx0LnNldERlc2MoJ0NoZWNrIGFuZCBpbml0aWFsaXplIGRhdGFiYXNlLmpzb24nKVxyXG5cdFx0XHQuYWRkQnV0dG9uKGJ1dHRvbiA9PiBidXR0b25cclxuXHRcdFx0XHQuc2V0QnV0dG9uVGV4dCgnQ2hlY2sgRGF0YWJhc2UnKVxyXG5cdFx0XHRcdC5vbkNsaWNrKGFzeW5jICgpID0+IHtcclxuXHRcdFx0XHRcdGNvbnN0IHBhdGggPSBgJHt0aGlzLnBsdWdpbi5tYW5pZmVzdC5kaXJ9L2RhdGFiYXNlLmpzb25gO1xyXG5cdFx0XHRcdFx0Y29uc3QgZXhpc3RzID0gYXdhaXQgdGhpcy5hcHAudmF1bHQuYWRhcHRlci5leGlzdHMocGF0aCk7XHJcblx0XHRcdFx0XHRcclxuXHRcdFx0XHRcdGlmICghZXhpc3RzKSB7XHJcblx0XHRcdFx0XHRcdGF3YWl0IHRoaXMuYXBwLnZhdWx0LmFkYXB0ZXIud3JpdGUocGF0aCwgSlNPTi5zdHJpbmdpZnkoe30sIG51bGwsIDIpKTtcclxuXHRcdFx0XHRcdFx0bmV3IE5vdGljZSgnRGF0YWJhc2UgY3JlYXRlZCBzdWNjZXNzZnVsbHknKTtcclxuXHRcdFx0XHRcdH0gZWxzZSB7XHJcblx0XHRcdFx0XHRcdG5ldyBOb3RpY2UoJ0RhdGFiYXNlIGFscmVhZHkgZXhpc3RzJyk7XHJcblx0XHRcdFx0XHR9XHJcblx0XHRcdFx0fSkpO1xyXG5cclxuXHRcdC8vIEltcG9ydC9FeHBvcnRcclxuXHRcdG5ldyBTZXR0aW5nKGNvbnRhaW5lckVsKVxyXG5cdFx0XHQuc2V0TmFtZSgnSW1wb3J0L0V4cG9ydCBEYXRhYmFzZScpXHJcblx0XHRcdC5zZXREZXNjKCdCYWNrdXAgb3IgcmVzdG9yZSB5b3VyIHdvcmQgY291bnQgZGF0YScpXHJcblx0XHRcdC5hZGRCdXR0b24oYnV0dG9uID0+IGJ1dHRvblxyXG5cdFx0XHRcdC5zZXRCdXR0b25UZXh0KCdFeHBvcnQnKVxyXG5cdFx0XHRcdC5vbkNsaWNrKGFzeW5jICgpID0+IHtcclxuXHRcdFx0XHRcdGNvbnN0IGRhdGEgPSBKU09OLnN0cmluZ2lmeSh0aGlzLnBsdWdpbi5kYXRhYmFzZSwgbnVsbCwgMik7XHJcblx0XHRcdFx0XHRjb25zdCBibG9iID0gbmV3IEJsb2IoW2RhdGFdLCB7IHR5cGU6ICdhcHBsaWNhdGlvbi9qc29uJyB9KTtcclxuXHRcdFx0XHRcdGNvbnN0IHVybCA9IFVSTC5jcmVhdGVPYmplY3RVUkwoYmxvYik7XHJcblx0XHRcdFx0XHRjb25zdCBhID0gZG9jdW1lbnQuY3JlYXRlRWxlbWVudCgnYScpO1xyXG5cdFx0XHRcdFx0YS5ocmVmID0gdXJsO1xyXG5cdFx0XHRcdFx0YS5kb3dubG9hZCA9ICdlZmZvcnQtY291bnRlci1iYWNrdXAuanNvbic7XHJcblx0XHRcdFx0XHRhLmNsaWNrKCk7XHJcblx0XHRcdFx0XHRVUkwucmV2b2tlT2JqZWN0VVJMKHVybCk7XHJcblx0XHRcdFx0fSkpO1xyXG5cclxuXHRcdC8vIEFwcGVhcmFuY2Ugc2V0dGluZ3NcclxuXHRcdG5ldyBTZXR0aW5nKGNvbnRhaW5lckVsKVxyXG5cdFx0XHQuc2V0TmFtZSgnVGl0bGUgRm9udCBTaXplJylcclxuXHRcdFx0LnNldERlc2MoJ1N0YXR1cyBiYXIgdGl0bGUvbGFiZWwgZm9udCBzaXplIGluIHBpeGVscycpXHJcblx0XHRcdC5hZGRUZXh0KHRleHQgPT4gdGV4dFxyXG5cdFx0XHRcdC5zZXRQbGFjZWhvbGRlcignMTQnKVxyXG5cdFx0XHRcdC5zZXRWYWx1ZShTdHJpbmcodGhpcy5wbHVnaW4uc2V0dGluZ3MuZm9udFNpemUpKVxyXG5cdFx0XHRcdC5vbkNoYW5nZShhc3luYyAodmFsdWUpID0+IHtcclxuXHRcdFx0XHRcdHRoaXMucGx1Z2luLnNldHRpbmdzLmZvbnRTaXplID0gcGFyc2VJbnQodmFsdWUpIHx8IDE0O1xyXG5cdFx0XHRcdFx0YXdhaXQgdGhpcy5wbHVnaW4uc2F2ZVNldHRpbmdzKCk7XHJcblx0XHRcdFx0fSkpO1xyXG5cclxuXHRcdG5ldyBTZXR0aW5nKGNvbnRhaW5lckVsKVxyXG5cdFx0XHQuc2V0TmFtZSgnRGF0YSBGb250IFNpemUnKVxyXG5cdFx0XHQuc2V0RGVzYygnU3RhdHVzIGJhciBkYXRhL251bWJlciBmb250IHNpemUgaW4gcGl4ZWxzJylcclxuXHRcdFx0LmFkZFRleHQodGV4dCA9PiB0ZXh0XHJcblx0XHRcdFx0LnNldFBsYWNlaG9sZGVyKCcxNCcpXHJcblx0XHRcdFx0LnNldFZhbHVlKFN0cmluZyh0aGlzLnBsdWdpbi5zZXR0aW5ncy5kYXRhRm9udFNpemUpKVxyXG5cdFx0XHRcdC5vbkNoYW5nZShhc3luYyAodmFsdWUpID0+IHtcclxuXHRcdFx0XHRcdHRoaXMucGx1Z2luLnNldHRpbmdzLmRhdGFGb250U2l6ZSA9IHBhcnNlSW50KHZhbHVlKSB8fCAxNDtcclxuXHRcdFx0XHRcdGF3YWl0IHRoaXMucGx1Z2luLnNhdmVTZXR0aW5ncygpO1xyXG5cdFx0XHRcdH0pKTtcclxuXHJcblx0XHRuZXcgU2V0dGluZyhjb250YWluZXJFbClcclxuXHRcdFx0LnNldE5hbWUoJ0ZvbnQgQ29sb3InKVxyXG5cdFx0XHQuc2V0RGVzYygnU3RhdHVzIGJhciB0ZXh0IGNvbG9yJylcclxuXHRcdFx0LmFkZFRleHQodGV4dCA9PiB0ZXh0XHJcblx0XHRcdFx0LnNldFBsYWNlaG9sZGVyKCcjZGNkZGRlJylcclxuXHRcdFx0XHQuc2V0VmFsdWUodGhpcy5wbHVnaW4uc2V0dGluZ3MuZm9udENvbG9yKVxyXG5cdFx0XHRcdC5vbkNoYW5nZShhc3luYyAodmFsdWUpID0+IHtcclxuXHRcdFx0XHRcdHRoaXMucGx1Z2luLnNldHRpbmdzLmZvbnRDb2xvciA9IHZhbHVlO1xyXG5cdFx0XHRcdFx0YXdhaXQgdGhpcy5wbHVnaW4uc2F2ZVNldHRpbmdzKCk7XHJcblx0XHRcdFx0fSkpO1xyXG5cclxuXHRcdG5ldyBTZXR0aW5nKGNvbnRhaW5lckVsKVxyXG5cdFx0XHQuc2V0TmFtZSgnQmFja2dyb3VuZCBDb2xvcicpXHJcblx0XHRcdC5zZXREZXNjKCdTdGF0dXMgYmFyIGJhY2tncm91bmQgY29sb3InKVxyXG5cdFx0XHQuYWRkVGV4dCh0ZXh0ID0+IHRleHRcclxuXHRcdFx0XHQuc2V0UGxhY2Vob2xkZXIoJ3RyYW5zcGFyZW50JylcclxuXHRcdFx0XHQuc2V0VmFsdWUodGhpcy5wbHVnaW4uc2V0dGluZ3MuYmFja2dyb3VuZENvbG9yKVxyXG5cdFx0XHRcdC5vbkNoYW5nZShhc3luYyAodmFsdWUpID0+IHtcclxuXHRcdFx0XHRcdHRoaXMucGx1Z2luLnNldHRpbmdzLmJhY2tncm91bmRDb2xvciA9IHZhbHVlO1xyXG5cdFx0XHRcdFx0YXdhaXQgdGhpcy5wbHVnaW4uc2F2ZVNldHRpbmdzKCk7XHJcblx0XHRcdFx0fSkpO1xyXG5cclxuXHRcdG5ldyBTZXR0aW5nKGNvbnRhaW5lckVsKVxyXG5cdFx0XHQuc2V0TmFtZSgnQWN0aXZlIEluZGljYXRvcicpXHJcblx0XHRcdC5zZXREZXNjKCdTaG93IHRyYWNraW5nIHN0YXR1cyBpbmRpY2F0b3InKVxyXG5cdFx0XHQuYWRkVG9nZ2xlKHRvZ2dsZSA9PiB0b2dnbGVcclxuXHRcdFx0XHQuc2V0VmFsdWUodGhpcy5wbHVnaW4uc2V0dGluZ3Muc2hvd0FjdGl2ZUluZGljYXRvcilcclxuXHRcdFx0XHQub25DaGFuZ2UoYXN5bmMgKHZhbHVlKSA9PiB7XHJcblx0XHRcdFx0XHR0aGlzLnBsdWdpbi5zZXR0aW5ncy5zaG93QWN0aXZlSW5kaWNhdG9yID0gdmFsdWU7XHJcblx0XHRcdFx0XHRhd2FpdCB0aGlzLnBsdWdpbi5zYXZlU2V0dGluZ3MoKTtcclxuXHRcdFx0XHR9KSk7XHJcblxyXG5cdFx0Ly8gU3RhdHVzIGJhciBlbnRyaWVzXHJcblx0XHRjb250YWluZXJFbC5jcmVhdGVFbCgnaDMnLCB7IHRleHQ6ICdTdGF0dXMgQmFyIEVudHJpZXMnIH0pO1xyXG5cclxuXHRcdGNvbnN0IGVudHJpZXNDb250YWluZXIgPSBjb250YWluZXJFbC5jcmVhdGVEaXYoJ3N0YXR1cy1iYXItZW50cmllcycpO1xyXG5cdFx0dGhpcy5kaXNwbGF5U3RhdHVzQmFyRW50cmllcyhlbnRyaWVzQ29udGFpbmVyKTtcclxuXHJcblx0XHRuZXcgU2V0dGluZyhjb250YWluZXJFbClcclxuXHRcdFx0LmFkZEJ1dHRvbihidXR0b24gPT4gYnV0dG9uXHJcblx0XHRcdFx0LnNldEJ1dHRvblRleHQoJysgQWRkIEVudHJ5JylcclxuXHRcdFx0XHQub25DbGljaygoKSA9PiB7XHJcblx0XHRcdFx0XHRjb25zdCBuZXdFbnRyeTogU3RhdHVzQmFyRW50cnkgPSB7XHJcblx0XHRcdFx0XHRcdGlkOiBnZW5lcmF0ZVVVSUQoKSxcclxuXHRcdFx0XHRcdFx0dGl0bGU6ICdXb3JkcycsXHJcblx0XHRcdFx0XHRcdHR5cGU6ICdjb3VudCcsXHJcblx0XHRcdFx0XHRcdHJhbmdlOiAnZGF5JyxcclxuXHRcdFx0XHRcdFx0ZGlzcGxheVR5cGU6ICd0b3RhbCcsXHJcblx0XHRcdFx0XHRcdG9yZGVyOiB0aGlzLnBsdWdpbi5zZXR0aW5ncy5zdGF0dXNCYXJFbnRyaWVzLmxlbmd0aFxyXG5cdFx0XHRcdFx0fTtcclxuXHRcdFx0XHRcdHRoaXMucGx1Z2luLnNldHRpbmdzLnN0YXR1c0JhckVudHJpZXMucHVzaChuZXdFbnRyeSk7XHJcblx0XHRcdFx0XHR0aGlzLnBsdWdpbi5zYXZlU2V0dGluZ3MoKTtcclxuXHRcdFx0XHRcdHRoaXMuZGlzcGxheSgpO1xyXG5cdFx0XHRcdH0pKTtcclxuXHR9XHJcblxyXG5cdGRpc3BsYXlTdGF0dXNCYXJFbnRyaWVzKGNvbnRhaW5lcjogSFRNTEVsZW1lbnQpIHtcclxuXHRcdGNvbnRhaW5lci5lbXB0eSgpO1xyXG5cclxuXHRcdGZvciAoY29uc3QgZW50cnkgb2YgdGhpcy5wbHVnaW4uc2V0dGluZ3Muc3RhdHVzQmFyRW50cmllcykge1xyXG5cdFx0XHRjb25zdCBlbnRyeVJvdyA9IGNvbnRhaW5lci5jcmVhdGVEaXYoJ3N0YXR1cy1iYXItZW50cnktcm93Jyk7XHJcblx0XHRcdFxyXG5cdFx0XHQvLyBEcmFnIGhhbmRsZVxyXG5cdFx0XHRjb25zdCBkcmFnSGFuZGxlID0gZW50cnlSb3cuY3JlYXRlRGl2KCdkcmFnLWhhbmRsZScpO1xyXG5cdFx0XHRkcmFnSGFuZGxlLnNldFRleHQoJ1x1MjYzMCcpO1xyXG5cdFx0XHRcclxuXHRcdFx0Ly8gVGl0bGUgZmllbGRcclxuXHRcdFx0Y29uc3QgdGl0bGVGaWVsZCA9IGVudHJ5Um93LmNyZWF0ZURpdigpO1xyXG5cdFx0XHR0aXRsZUZpZWxkLmNyZWF0ZUVsKCdsYWJlbCcsIHsgdGV4dDogJ1RpdGxlJyB9KTtcclxuXHRcdFx0Y29uc3QgdGl0bGVJbnB1dCA9IHRpdGxlRmllbGQuY3JlYXRlRWwoJ2lucHV0JywgeyB0eXBlOiAndGV4dCcgfSk7XHJcblx0XHRcdHRpdGxlSW5wdXQudmFsdWUgPSBlbnRyeS50aXRsZTtcclxuXHRcdFx0dGl0bGVJbnB1dC5hZGRFdmVudExpc3RlbmVyKCdjaGFuZ2UnLCBhc3luYyAoKSA9PiB7XHJcblx0XHRcdFx0ZW50cnkudGl0bGUgPSB0aXRsZUlucHV0LnZhbHVlO1xyXG5cdFx0XHRcdGF3YWl0IHRoaXMucGx1Z2luLnNhdmVTZXR0aW5ncygpO1xyXG5cdFx0XHR9KTtcclxuXHRcdFx0XHJcblx0XHRcdC8vIFJhbmdlIGRyb3Bkb3duXHJcblx0XHRcdGNvbnN0IHJhbmdlRmllbGQgPSBlbnRyeVJvdy5jcmVhdGVEaXYoKTtcclxuXHRcdFx0Y29uc3QgaXNSYW5nZURpc2FibGVkID0gZW50cnkuZGlzcGxheVR5cGUgPT09ICdub3RlJyB8fCBlbnRyeS5kaXNwbGF5VHlwZSA9PT0gJ3ZhdWx0JztcclxuXHRcdFx0aWYgKGlzUmFuZ2VEaXNhYmxlZCkge1xyXG5cdFx0XHRcdHJhbmdlRmllbGQuYWRkQ2xhc3MoJ2ZpZWxkLWRpc2FibGVkJyk7XHJcblx0XHRcdH1cclxuXHRcdFx0cmFuZ2VGaWVsZC5jcmVhdGVFbCgnbGFiZWwnLCB7IHRleHQ6ICdSYW5nZScgfSk7XHJcblx0XHRcdGNvbnN0IHJhbmdlU2VsZWN0ID0gcmFuZ2VGaWVsZC5jcmVhdGVFbCgnc2VsZWN0Jyk7XHJcblx0XHRcdHJhbmdlU2VsZWN0LmRpc2FibGVkID0gaXNSYW5nZURpc2FibGVkO1xyXG5cdFx0XHRjb25zdCByYW5nZU9wdGlvbnMgPSB7XHJcblx0XHRcdFx0c2Vzc2lvbjogJ1Nlc3Npb24nLFxyXG5cdFx0XHRcdGhvdXI6ICdIb3VyJyxcclxuXHRcdFx0XHRkYXk6ICdEYXknLFxyXG5cdFx0XHRcdHdlZWs6ICdXZWVrJyxcclxuXHRcdFx0XHRtb250aDogJ01vbnRoJyxcclxuXHRcdFx0XHRxdWFydGVyOiAnUXVhcnRlcicsXHJcblx0XHRcdFx0eWVhcjogJ1llYXInLFxyXG5cdFx0XHRcdHRvdGFsOiAnVG90YWwnLFxyXG5cdFx0XHRcdGxhc3QyNGg6ICdMYXN0IDI0aCcsXHJcblx0XHRcdFx0bGFzdDdkOiAnTGFzdCA3ZCcsXHJcblx0XHRcdFx0bGFzdDMwZDogJ0xhc3QgMzBkJyxcclxuXHRcdFx0XHRsYXN0OTBkOiAnTGFzdCA5MGQnLFxyXG5cdFx0XHRcdGxhc3QzNjVkOiAnTGFzdCAzNjVkJ1xyXG5cdFx0XHR9O1xyXG5cdFx0XHRmb3IgKGNvbnN0IFt2YWx1ZSwgbGFiZWxdIG9mIE9iamVjdC5lbnRyaWVzKHJhbmdlT3B0aW9ucykpIHtcclxuXHRcdFx0XHRjb25zdCBvcHRpb24gPSByYW5nZVNlbGVjdC5jcmVhdGVFbCgnb3B0aW9uJywgeyB2YWx1ZSwgdGV4dDogbGFiZWwgfSk7XHJcblx0XHRcdFx0aWYgKHZhbHVlID09PSBlbnRyeS5yYW5nZSkgb3B0aW9uLnNlbGVjdGVkID0gdHJ1ZTtcclxuXHRcdFx0fVxyXG5cdFx0XHRyYW5nZVNlbGVjdC5hZGRFdmVudExpc3RlbmVyKCdjaGFuZ2UnLCBhc3luYyAoKSA9PiB7XHJcblx0XHRcdFx0ZW50cnkucmFuZ2UgPSByYW5nZVNlbGVjdC52YWx1ZSBhcyBhbnk7XHJcblx0XHRcdFx0YXdhaXQgdGhpcy5wbHVnaW4uc2F2ZVNldHRpbmdzKCk7XHJcblx0XHRcdH0pO1xyXG5cdFx0XHRcclxuXHRcdFx0Ly8gRGlzcGxheSBUeXBlIGRyb3Bkb3duXHJcblx0XHRcdGNvbnN0IGRpc3BsYXlGaWVsZCA9IGVudHJ5Um93LmNyZWF0ZURpdigpO1xyXG5cdFx0XHRkaXNwbGF5RmllbGQuY3JlYXRlRWwoJ2xhYmVsJywgeyB0ZXh0OiAnRGlzcGxheSBUeXBlJyB9KTtcclxuXHRcdFx0Y29uc3QgZGlzcGxheVNlbGVjdCA9IGRpc3BsYXlGaWVsZC5jcmVhdGVFbCgnc2VsZWN0Jyk7XHJcblx0XHRcdGNvbnN0IGRpc3BsYXlPcHRpb25zID0ge1xyXG5cdFx0XHRcdHRvdGFsOiAnVG90YWwnLFxyXG5cdFx0XHRcdGFjdGl2ZUF2ZXJhZ2U6ICdBY3RpdmUgQXZlcmFnZScsXHJcblx0XHRcdFx0cGFjZTogJ1BhY2UnLFxyXG5cdFx0XHRcdG5vdGU6ICdOb3RlJyxcclxuXHRcdFx0XHR2YXVsdDogJ1ZhdWx0J1xyXG5cdFx0XHR9O1xyXG5cdFx0XHRmb3IgKGNvbnN0IFt2YWx1ZSwgbGFiZWxdIG9mIE9iamVjdC5lbnRyaWVzKGRpc3BsYXlPcHRpb25zKSkge1xyXG5cdFx0XHRcdGNvbnN0IG9wdGlvbiA9IGRpc3BsYXlTZWxlY3QuY3JlYXRlRWwoJ29wdGlvbicsIHsgdmFsdWUsIHRleHQ6IGxhYmVsIH0pO1xyXG5cdFx0XHRcdGlmICh2YWx1ZSA9PT0gZW50cnkuZGlzcGxheVR5cGUpIG9wdGlvbi5zZWxlY3RlZCA9IHRydWU7XHJcblx0XHRcdH1cclxuXHRcdFx0ZGlzcGxheVNlbGVjdC5hZGRFdmVudExpc3RlbmVyKCdjaGFuZ2UnLCBhc3luYyAoKSA9PiB7XHJcblx0XHRcdFx0ZW50cnkuZGlzcGxheVR5cGUgPSBkaXNwbGF5U2VsZWN0LnZhbHVlIGFzIGFueTtcclxuXHRcdFx0XHRhd2FpdCB0aGlzLnBsdWdpbi5zYXZlU2V0dGluZ3MoKTtcclxuXHRcdFx0XHR0aGlzLmRpc3BsYXkoKTtcclxuXHRcdFx0fSk7XHJcblx0XHRcdFxyXG5cdFx0XHQvLyBBdmVyYWdlIEludGVydmFsIChvbmx5IGZvciBhY3RpdmVBdmVyYWdlKVxyXG5cdFx0XHRjb25zdCBpbnRlcnZhbEZpZWxkID0gZW50cnlSb3cuY3JlYXRlRGl2KCk7XHJcblx0XHRcdGlmIChlbnRyeS5kaXNwbGF5VHlwZSA9PT0gJ2FjdGl2ZUF2ZXJhZ2UnKSB7XHJcblx0XHRcdFx0aW50ZXJ2YWxGaWVsZC5jcmVhdGVFbCgnbGFiZWwnLCB7IHRleHQ6ICdJbnRlcnZhbCcgfSk7XHJcblx0XHRcdFx0Y29uc3QgaW50ZXJ2YWxTZWxlY3QgPSBpbnRlcnZhbEZpZWxkLmNyZWF0ZUVsKCdzZWxlY3QnKTtcclxuXHRcdFx0XHRjb25zdCBpbnRlcnZhbE9wdGlvbnMgPSB7XHJcblx0XHRcdFx0XHRzZXNzaW9uOiAnU2Vzc2lvbicsXHJcblx0XHRcdFx0XHRtaW51dGU6ICdNaW51dGUnLFxyXG5cdFx0XHRcdFx0aG91cjogJ0hvdXInLFxyXG5cdFx0XHRcdFx0ZGF5OiAnRGF5JyxcclxuXHRcdFx0XHRcdHdlZWs6ICdXZWVrJyxcclxuXHRcdFx0XHRcdG1vbnRoOiAnTW9udGgnLFxyXG5cdFx0XHRcdFx0eWVhcjogJ1llYXInXHJcblx0XHRcdFx0fTtcclxuXHRcdFx0XHRmb3IgKGNvbnN0IFt2YWx1ZSwgbGFiZWxdIG9mIE9iamVjdC5lbnRyaWVzKGludGVydmFsT3B0aW9ucykpIHtcclxuXHRcdFx0XHRcdGNvbnN0IG9wdGlvbiA9IGludGVydmFsU2VsZWN0LmNyZWF0ZUVsKCdvcHRpb24nLCB7IHZhbHVlLCB0ZXh0OiBsYWJlbCB9KTtcclxuXHRcdFx0XHRcdGlmICh2YWx1ZSA9PT0gKGVudHJ5LmF2ZXJhZ2VJbnRlcnZhbCB8fCAnZGF5JykpIG9wdGlvbi5zZWxlY3RlZCA9IHRydWU7XHJcblx0XHRcdFx0fVxyXG5cdFx0XHRcdGludGVydmFsU2VsZWN0LmFkZEV2ZW50TGlzdGVuZXIoJ2NoYW5nZScsIGFzeW5jICgpID0+IHtcclxuXHRcdFx0XHRcdGVudHJ5LmF2ZXJhZ2VJbnRlcnZhbCA9IGludGVydmFsU2VsZWN0LnZhbHVlIGFzIGFueTtcclxuXHRcdFx0XHRcdGF3YWl0IHRoaXMucGx1Z2luLnNhdmVTZXR0aW5ncygpO1xyXG5cdFx0XHRcdH0pO1xyXG5cdFx0XHR9XHJcblx0XHRcdFxyXG5cdFx0XHQvLyBUaXRsZSBwb3NpdGlvbiB0b2dnbGVcclxuXHRcdFx0Y29uc3QgcG9zaXRpb25GaWVsZCA9IGVudHJ5Um93LmNyZWF0ZURpdigpO1xyXG5cdFx0XHRwb3NpdGlvbkZpZWxkLmNyZWF0ZUVsKCdsYWJlbCcsIHsgdGV4dDogJ1Bvc2l0aW9uJyB9KTtcclxuXHRcdFx0Y29uc3QgcG9zaXRpb25DaGVja2JveCA9IHBvc2l0aW9uRmllbGQuY3JlYXRlRWwoJ2lucHV0JywgeyB0eXBlOiAnY2hlY2tib3gnIH0pO1xyXG5cdFx0XHRwb3NpdGlvbkNoZWNrYm94LmNoZWNrZWQgPSBlbnRyeS50aXRsZUFmdGVyVmFsdWUgfHwgZmFsc2U7XHJcblx0XHRcdGNvbnN0IHBvc2l0aW9uTGFiZWwgPSBwb3NpdGlvbkZpZWxkLmNyZWF0ZUVsKCdsYWJlbCcsIHsgXHJcblx0XHRcdFx0dGV4dDogZW50cnkudGl0bGVBZnRlclZhbHVlID8gJ0FmdGVyJyA6ICdCZWZvcmUnXHJcblx0XHRcdH0pO1xyXG5cdFx0XHRwb3NpdGlvbkxhYmVsLnN0eWxlLmZvbnRTaXplID0gJzEycHgnO1xyXG5cdFx0XHRwb3NpdGlvbkxhYmVsLnN0eWxlLm1hcmdpbkxlZnQgPSAnNHB4JztcclxuXHRcdFx0cG9zaXRpb25DaGVja2JveC5hZGRFdmVudExpc3RlbmVyKCdjaGFuZ2UnLCBhc3luYyAoKSA9PiB7XHJcblx0XHRcdFx0ZW50cnkudGl0bGVBZnRlclZhbHVlID0gcG9zaXRpb25DaGVja2JveC5jaGVja2VkO1xyXG5cdFx0XHRcdHBvc2l0aW9uTGFiZWwuc2V0VGV4dChlbnRyeS50aXRsZUFmdGVyVmFsdWUgPyAnQWZ0ZXInIDogJ0JlZm9yZScpO1xyXG5cdFx0XHRcdGF3YWl0IHRoaXMucGx1Z2luLnNhdmVTZXR0aW5ncygpO1xyXG5cdFx0XHR9KTtcclxuXHRcdFx0XHJcblx0XHRcdC8vIERlbGV0ZSBidXR0b25cclxuXHRcdFx0Y29uc3QgZGVsZXRlQnRuID0gZW50cnlSb3cuY3JlYXRlRWwoJ2J1dHRvbicsIHsgXHJcblx0XHRcdFx0dGV4dDogJ1x1MDBENycsXHJcblx0XHRcdFx0Y2xzOiAnZGVsZXRlLWJ0bidcclxuXHRcdFx0fSk7XHJcblx0XHRcdGRlbGV0ZUJ0bi5hZGRFdmVudExpc3RlbmVyKCdjbGljaycsIGFzeW5jICgpID0+IHtcclxuXHRcdFx0XHR0aGlzLnBsdWdpbi5zZXR0aW5ncy5zdGF0dXNCYXJFbnRyaWVzID0gdGhpcy5wbHVnaW4uc2V0dGluZ3Muc3RhdHVzQmFyRW50cmllcy5maWx0ZXIoZSA9PiBlLmlkICE9PSBlbnRyeS5pZCk7XHJcblx0XHRcdFx0YXdhaXQgdGhpcy5wbHVnaW4uc2F2ZVNldHRpbmdzKCk7XHJcblx0XHRcdFx0dGhpcy5kaXNwbGF5KCk7XHJcblx0XHRcdH0pO1xyXG5cdFx0fVxyXG5cdH1cclxufSJdLAogICJtYXBwaW5ncyI6ICI7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7O0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBLHNCQUFxRjtBQUdyRixTQUFTLGVBQXVCO0FBQy9CLFNBQU8sdUNBQXVDLFFBQVEsU0FBUyxTQUFTLEdBQUc7QUFDMUUsVUFBTSxJQUFJLEtBQUssT0FBTyxJQUFJLEtBQUs7QUFDL0IsVUFBTSxJQUFJLE1BQU0sTUFBTSxJQUFLLElBQUksSUFBTTtBQUNyQyxXQUFPLEVBQUUsU0FBUyxFQUFFO0FBQUEsRUFDckIsQ0FBQztBQUNGO0FBdUNBLElBQU0sbUJBQW1DO0FBQUEsRUFDeEMsa0JBQWtCLENBQUM7QUFBQSxFQUNuQixVQUFVO0FBQUEsRUFDVixjQUFjO0FBQUEsRUFDZCxXQUFXO0FBQUEsRUFDWCxpQkFBaUI7QUFBQSxFQUNqQixxQkFBcUI7QUFDdEI7QUFFQSxJQUFxQixzQkFBckIsY0FBaUQsdUJBQU87QUFBQSxFQUF4RDtBQUFBO0FBRUMsb0JBQTJCLENBQUM7QUFHNUIsMkJBQTBCO0FBSTFCLDZCQUE4QyxvQkFBSSxJQUFJO0FBQ3RELDJCQUFzQztBQUN0Qyw0QkFBNEI7QUFDNUIseUJBQW1FLG9CQUFJLElBQUk7QUFDM0UsMEJBQXNDLG9CQUFJLElBQUk7QUFDOUMsMEJBQXFDO0FBQ3JDLCtCQUFzRjtBQUN0Riw4QkFBd0Usb0JBQUksSUFBSTtBQUNoRixpQ0FBdUM7QUFBQTtBQUFBLEVBRXZDLE1BQU0sU0FBUztBQUVkLFNBQUssYUFBYTtBQUdsQixTQUFLLHFCQUFxQjtBQUUxQixVQUFNLEtBQUssYUFBYTtBQUN4QixVQUFNLEtBQUssYUFBYTtBQUd4QixTQUFLLGlCQUFpQixhQUFhO0FBQ25DLFNBQUssbUJBQW1CLEtBQUssSUFBSTtBQUNqQyxTQUFLLGdCQUFnQixLQUFLLElBQUk7QUFHOUIsU0FBSyxlQUFlO0FBR3BCLFNBQUssSUFBSSxVQUFVLGlCQUFpQixDQUFDLFNBQVM7QUFDN0MsVUFBSSxLQUFLLGdCQUFnQiw4QkFBYztBQUN0QyxjQUFNLFNBQVMsS0FBSyxLQUFLO0FBQ3pCLGNBQU0sV0FBVyxLQUFLLEtBQUssTUFBTSxRQUFRO0FBQ3pDLGNBQU0sVUFBVSxPQUFPLFNBQVM7QUFDaEMsYUFBSyxlQUFlLElBQUksVUFBVSxPQUFPO0FBQUEsTUFDMUM7QUFBQSxJQUNELENBQUM7QUFHRCxTQUFLO0FBQUEsTUFDSixLQUFLLElBQUksVUFBVSxHQUFHLGlCQUFpQixDQUFDLFFBQWdCLFNBQXVCO0FBQzlFLGFBQUssbUJBQW1CLFFBQVEsSUFBSTtBQUFBLE1BQ3JDLENBQUM7QUFBQSxJQUNGO0FBR0EsU0FBSztBQUFBLE1BQ0osS0FBSyxJQUFJLFVBQVUsR0FBRyxpQkFBaUIsQ0FBQyxRQUFnQixTQUF1QjtBQUM5RSxhQUFLLHNCQUFzQixRQUFRLElBQUk7QUFBQSxNQUN4QyxDQUFDO0FBQUEsSUFDRjtBQUdBLFNBQUs7QUFBQSxNQUNKLE9BQU8sWUFBWSxNQUFNO0FBQ3hCLGNBQU0sYUFBYSxLQUFLLElBQUksVUFBVSxvQkFBb0IsNEJBQVk7QUFDdEUsWUFBSSxZQUFZO0FBQ2YsZUFBSyxzQkFBc0IsV0FBVyxRQUFRLFVBQVU7QUFBQSxRQUN6RDtBQUFBLE1BQ0QsR0FBRyxHQUFHO0FBQUE7QUFBQSxJQUNQO0FBR0EsU0FBSztBQUFBLE1BQ0osS0FBSyxJQUFJLFVBQVUsR0FBRyxhQUFhLENBQUMsU0FBUztBQUM1QyxZQUFJLE1BQU07QUFDVCxnQkFBTSxPQUFPLEtBQUssSUFBSSxVQUFVLG9CQUFvQiw0QkFBWTtBQUNoRSxjQUFJLE1BQU07QUFDVCxrQkFBTSxTQUFTLEtBQUs7QUFDcEIsa0JBQU0sV0FBVyxLQUFLO0FBQ3RCLGtCQUFNLFVBQVUsT0FBTyxTQUFTO0FBQ2hDLGlCQUFLLGVBQWUsSUFBSSxVQUFVLE9BQU87QUFHekMsaUJBQUssb0JBQW9CLFFBQVE7QUFBQSxVQUNsQztBQUFBLFFBQ0Q7QUFBQSxNQUNELENBQUM7QUFBQSxJQUNGO0FBR0EsU0FBSztBQUFBLE1BQ0osS0FBSyxJQUFJLE1BQU0sR0FBRyxVQUFVLE1BQU07QUFDakMsYUFBSyxxQkFBcUI7QUFBQSxNQUMzQixDQUFDO0FBQUEsSUFDRjtBQUVBLFNBQUs7QUFBQSxNQUNKLEtBQUssSUFBSSxNQUFNLEdBQUcsVUFBVSxNQUFNO0FBQ2pDLGFBQUsscUJBQXFCO0FBQUEsTUFDM0IsQ0FBQztBQUFBLElBQ0Y7QUFFQSxTQUFLO0FBQUEsTUFDSixLQUFLLElBQUksTUFBTSxHQUFHLFVBQVUsTUFBTTtBQUNqQyxhQUFLLHFCQUFxQjtBQUFBLE1BQzNCLENBQUM7QUFBQSxJQUNGO0FBR0EsU0FBSyxnQkFBZ0IsT0FBTyxZQUFZLE1BQU07QUFDN0MsV0FBSyxnQkFBZ0I7QUFBQSxJQUN0QixHQUFHLElBQUksS0FBSyxHQUFJO0FBR2hCLFNBQUssd0JBQXdCLE9BQU8sWUFBWSxNQUFNO0FBQ3JELFdBQUssY0FBYztBQUFBLElBQ3BCLEdBQUcsS0FBSyxHQUFJO0FBR1osU0FBSyxjQUFjLElBQUksd0JBQXdCLEtBQUssS0FBSyxJQUFJLENBQUM7QUFHOUQsU0FBSyxTQUFTLE1BQU07QUFDbkIsV0FBSyxnQkFBZ0I7QUFBQSxJQUN0QixDQUFDO0FBQUEsRUFDRjtBQUFBLEVBRUEsV0FBVztBQUNWLGtCQUFjLEtBQUssYUFBYTtBQUNoQyxrQkFBYyxLQUFLLHFCQUFxQjtBQUN4QyxTQUFLLGdCQUFnQjtBQUdyQixTQUFLLGtCQUFrQixRQUFRLFFBQU07QUFDcEMsVUFBSSxNQUFNLEdBQUcsWUFBWTtBQUN4QixXQUFHLFdBQVcsWUFBWSxFQUFFO0FBQUEsTUFDN0I7QUFBQSxJQUNELENBQUM7QUFDRCxTQUFLLGtCQUFrQixNQUFNO0FBRTdCLFFBQUksS0FBSyxtQkFBbUIsS0FBSyxnQkFBZ0IsWUFBWTtBQUM1RCxXQUFLLGdCQUFnQixXQUFXLFlBQVksS0FBSyxlQUFlO0FBQ2hFLFdBQUssa0JBQWtCO0FBQUEsSUFDeEI7QUFHQSxRQUFJLEtBQUssa0JBQWtCLEtBQUssZUFBZSxZQUFZO0FBQzFELFdBQUssZUFBZSxXQUFXLFlBQVksS0FBSyxjQUFjO0FBQzlELFdBQUssaUJBQWlCO0FBQUEsSUFDdkI7QUFHQSxVQUFNLGVBQWUsU0FBUyxlQUFlLHVCQUF1QjtBQUNwRSxRQUFJLGdCQUFnQixhQUFhLFlBQVk7QUFDNUMsbUJBQWEsV0FBVyxZQUFZLFlBQVk7QUFBQSxJQUNqRDtBQUFBLEVBQ0Q7QUFBQSxFQUVBLHVCQUF1QjtBQUN0QixTQUFLLGlCQUFpQixTQUFTLGNBQWMsS0FBSztBQUNsRCxTQUFLLGVBQWUsWUFBWTtBQUNoQyxhQUFTLEtBQUssWUFBWSxLQUFLLGNBQWM7QUFBQSxFQUM5QztBQUFBLEVBRUEsWUFBWSxTQUFzQixTQUFpQixPQUFtQjtBQUNyRSxRQUFJLENBQUMsS0FBSyxlQUFnQjtBQUUxQixTQUFLLGVBQWUsY0FBYztBQUNsQyxTQUFLLGVBQWUsVUFBVSxJQUFJLE1BQU07QUFHeEMsVUFBTSxPQUFPLFFBQVEsc0JBQXNCO0FBQzNDLFVBQU0sY0FBYyxLQUFLLGVBQWUsc0JBQXNCO0FBRzlELFFBQUksT0FBTyxLQUFLLE9BQVEsS0FBSyxRQUFRLElBQU0sWUFBWSxRQUFRO0FBRy9ELFFBQUksTUFBTSxLQUFLLE1BQU0sWUFBWSxTQUFTO0FBRzFDLFVBQU0sVUFBVTtBQUNoQixRQUFJLE9BQU8sUUFBUyxRQUFPO0FBQzNCLFFBQUksT0FBTyxZQUFZLFFBQVEsT0FBTyxhQUFhLFNBQVM7QUFDM0QsYUFBTyxPQUFPLGFBQWEsWUFBWSxRQUFRO0FBQUEsSUFDaEQ7QUFHQSxRQUFJLE1BQU0sU0FBUztBQUNsQixZQUFNLEtBQUssU0FBUztBQUVwQixXQUFLLGVBQWUsTUFBTSxZQUFZLGdCQUFnQixHQUFHO0FBQUEsSUFDMUQsT0FBTztBQUNOLFdBQUssZUFBZSxNQUFNLGVBQWUsY0FBYztBQUFBLElBQ3hEO0FBRUEsU0FBSyxlQUFlLE1BQU0sT0FBTyxHQUFHLElBQUk7QUFDeEMsU0FBSyxlQUFlLE1BQU0sTUFBTSxHQUFHLEdBQUc7QUFBQSxFQUN2QztBQUFBLEVBRUEsY0FBYztBQUNiLFFBQUksS0FBSyxnQkFBZ0I7QUFDeEIsV0FBSyxlQUFlLFVBQVUsT0FBTyxNQUFNO0FBQUEsSUFDNUM7QUFBQSxFQUNEO0FBQUEsRUFFQSxlQUFlO0FBQ2QsVUFBTSxRQUFRLFNBQVMsY0FBYyxPQUFPO0FBQzVDLFVBQU0sS0FBSztBQUNYLFVBQU0sY0FBYztBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUE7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
