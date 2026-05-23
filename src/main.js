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

// src/word-count.ts
function countWordsInText(text) {
  if (!text || text.trim().length === 0) return 0;
  return text.trim().split(/\s+/).filter((word) => word.length > 0).length;
}

// src/main.ts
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
  indicatorFontSize: 10,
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
    // Track paste events to ignore pasted content
    this.isPasteEvent = false;
    this.pasteTimeout = null;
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
    this.registerDomEvent(document, "paste", () => {
      this.isPasteEvent = true;
      if (this.pasteTimeout) {
        clearTimeout(this.pasteTimeout);
      }
      this.pasteTimeout = window.setTimeout(() => {
        this.isPasteEvent = false;
      }, 100);
    });
    this.registerEvent(
      this.app.workspace.on(
        "editor-change",
        (editor, view) => {
          if (view instanceof import_obsidian.MarkdownView) {
            this.handleEditorChange(editor, view);
          }
        }
      )
    );
    this.registerInterval(
      window.setInterval(() => {
        const activeView = this.app.workspace.getActiveViewOfType(import_obsidian.MarkdownView);
        if (activeView) {
          this.handleSelectionChange(activeView.editor, activeView);
        }
      }, 100)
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
    if (this.pasteTimeout) {
      clearTimeout(this.pasteTimeout);
    }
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
				  transition: transform 0.2s, box-shadow 0.2s;
			  }
			  
			  .status-bar-entry-row.dragging {
				  opacity: 0.5;
				  transform: scale(1.02);
				  box-shadow: 0 4px 12px rgba(0, 0, 0, 0.3);
			  }
			  
			  .status-bar-entry-row.drag-over {
				  border-color: var(--interactive-accent);
				  border-style: dashed;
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
				  padding: 4px;
			  }
			  
			  .status-bar-entry-row .drag-handle:hover {
				  opacity: 1;
			  }
			  
			  .status-bar-entry-row .drag-handle:active {
				  cursor: grabbing;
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
			  
			  /* Status bar item styling - align all text to same baseline */
			  .effort-counter-status-item {
				  display: inline-flex !important;
				  align-items: baseline !important;
				  white-space: pre !important;
			  }
			  
			  .effort-counter-status-item span {
				  display: inline !important;
				  vertical-align: baseline !important;
				  white-space: pre !important;
			  }
			  
			  /* Active indicator */
			  .effort-counter-indicator {
				  display: inline-flex !important;
				  align-items: baseline !important;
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
		  `;
    document.head.appendChild(style);
  }
  handleEditorChange(editor, view) {
    const filePath = view.file?.path || "unknown";
    const content = editor.getValue();
    const wordCount = this.countWords(content);
    const lastContent = this.lastContentMap.get(filePath) || "";
    const lastWordCount = this.countWords(lastContent);
    if (this.isPasteEvent) {
      this.lastContentMap.set(filePath, content);
      this.invalidateNoteCache(filePath);
      this.invalidateVaultCache();
      return;
    }
    const diff = wordCount - lastWordCount;
    if (diff > 10) {
      this.lastContentMap.set(filePath, content);
      this.invalidateNoteCache(filePath);
      this.invalidateVaultCache();
      return;
    }
    if (wordCount > lastWordCount) {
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
    return countWordsInText(text);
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
      this.activeIndicator.addClass("effort-counter-indicator");
      this.activeIndicator.setAttribute("aria-label", "WC-Indicator");
      this.updateActiveIndicator();
    }
    const sortedEntries = [...this.settings.statusBarEntries].sort(
      (a, b) => a.order - b.order
    );
    for (const entry of sortedEntries) {
      const element = this.addStatusBarItem();
      element.addClass("effort-counter-status-item");
      element.setAttribute("aria-label", `WC: ${entry.title.trim()}`);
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
    this.activeIndicator.empty();
    const indicatorSpan = this.activeIndicator.createSpan();
    indicatorSpan.textContent = "\u25CF";
    indicatorSpan.style.color = color;
    indicatorSpan.style.fontSize = `${this.settings.indicatorFontSize}px`;
    const tooltipContent = `Flushed: ${hours}:${minutes}`;
    const newIndicator = this.activeIndicator;
    newIndicator.onmouseenter = (e) => {
      this.showTooltip(newIndicator, tooltipContent, e);
    };
    newIndicator.onmouseleave = () => {
      this.hideTooltip();
    };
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
  // Helper to preserve spaces in text by using innerHTML with &nbsp;
  preserveSpaces(text) {
    return text.replace(/ /g, "\xA0");
  }
  updateStatusBarEntry(entry, element) {
    if (entry.displayType === "vault") {
      this.updateVaultStatusBarEntry(entry, element);
      return;
    }
    const value = this.computeValue(entry);
    const formatted = value === null ? "noData" : this.formatNumber(value);
    const icon = entry.icon ? `${entry.icon} ` : "";
    const title = this.preserveSpaces(entry.title);
    element.empty();
    if (entry.titleAfterValue) {
      if (icon) {
        const iconSpan = element.createSpan();
        iconSpan.textContent = icon;
        iconSpan.style.fontSize = `${this.settings.fontSize}px`;
      }
      const valueSpan = element.createSpan();
      valueSpan.textContent = formatted;
      valueSpan.style.fontSize = `${this.settings.dataFontSize}px`;
      const titleSpan = element.createSpan();
      titleSpan.textContent = title;
      titleSpan.style.fontSize = `${this.settings.fontSize}px`;
    } else {
      if (icon) {
        const iconSpan = element.createSpan();
        iconSpan.textContent = icon;
        iconSpan.style.fontSize = `${this.settings.fontSize}px`;
      }
      const titleSpan = element.createSpan();
      titleSpan.textContent = title;
      titleSpan.style.fontSize = `${this.settings.fontSize}px`;
      const valueSpan = element.createSpan();
      valueSpan.textContent = formatted;
      valueSpan.style.fontSize = `${this.settings.dataFontSize}px`;
    }
    element.style.color = this.settings.fontColor;
    element.style.backgroundColor = this.settings.backgroundColor;
    const tooltipContent = this.generateTooltip(entry, value);
    element.onmouseenter = (e) => {
      this.showTooltip(element, tooltipContent, e);
    };
    element.onmouseleave = () => {
      this.hideTooltip();
    };
  }
  async updateVaultStatusBarEntry(entry, element) {
    const icon = entry.icon ? `${entry.icon} ` : "";
    const title = this.preserveSpaces(entry.title);
    element.empty();
    if (entry.titleAfterValue) {
      if (icon) {
        const iconSpan = element.createSpan();
        iconSpan.textContent = icon;
        iconSpan.style.fontSize = `${this.settings.fontSize}px`;
      }
      const loadingSpan = element.createSpan();
      loadingSpan.textContent = "...";
      loadingSpan.style.fontSize = `${this.settings.dataFontSize}px`;
      const titleSpan = element.createSpan();
      titleSpan.textContent = title;
      titleSpan.style.fontSize = `${this.settings.fontSize}px`;
    } else {
      if (icon) {
        const iconSpan = element.createSpan();
        iconSpan.textContent = icon;
        iconSpan.style.fontSize = `${this.settings.fontSize}px`;
      }
      const titleSpan = element.createSpan();
      titleSpan.textContent = title;
      titleSpan.style.fontSize = `${this.settings.fontSize}px`;
      const loadingSpan = element.createSpan();
      loadingSpan.textContent = "...";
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
        iconSpan.textContent = icon;
        iconSpan.style.fontSize = `${this.settings.fontSize}px`;
      }
      const valueSpan = element.createSpan();
      valueSpan.textContent = formatted;
      valueSpan.style.fontSize = `${this.settings.dataFontSize}px`;
      const titleSpan = element.createSpan();
      titleSpan.textContent = title;
      titleSpan.style.fontSize = `${this.settings.fontSize}px`;
    } else {
      if (icon) {
        const iconSpan = element.createSpan();
        iconSpan.textContent = icon;
        iconSpan.style.fontSize = `${this.settings.fontSize}px`;
      }
      const titleSpan = element.createSpan();
      titleSpan.textContent = title;
      titleSpan.style.fontSize = `${this.settings.fontSize}px`;
      const valueSpan = element.createSpan();
      valueSpan.textContent = formatted;
      valueSpan.style.fontSize = `${this.settings.dataFontSize}px`;
    }
    const tooltipContent = this.generateTooltip(entry, value);
    element.onmouseenter = (e) => {
      this.showTooltip(element, tooltipContent, e);
    };
    element.onmouseleave = () => {
      this.hideTooltip();
    };
  }
  computeValue(entry) {
    if (entry.displayType === "note") {
      return this.computeNoteWordCount();
    }
    if (entry.displayType === "vault") {
      return this.vaultWordCountCache?.count ?? null;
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
        result = this.computePace(entry);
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
    const d = new Date(
      Date.UTC(date.getFullYear(), date.getMonth(), date.getDate())
    );
    const dayNum = d.getUTCDay() || 7;
    d.setUTCDate(d.getUTCDate() + 4 - dayNum);
    const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
    return Math.ceil((d.getTime() - yearStart.getTime()) / 864e5 + 1 / 7);
  }
  computePace(entry) {
    const { startDate, endDate } = this.getDateRange(entry.range);
    const periodLength = endDate.getTime() - startDate.getTime();
    const prevEndDate = new Date(startDate.getTime() - 1);
    const prevStartDate = new Date(prevEndDate.getTime() - periodLength);
    const currentData = this.getDataInRange(startDate, endDate);
    const previousData = this.getDataInRange(prevStartDate, prevEndDate);
    const currentTotal = currentData.reduce((sum, s) => sum + s.metrics.wordCount, 0) + this.memoryWordCount;
    const previousTotal = previousData.reduce(
      (sum, s) => sum + s.metrics.wordCount,
      0
    );
    if (previousTotal === 0) {
      return currentTotal;
    }
    return currentTotal - previousTotal;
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
      `${this.formatNumberWithCommas(value)} words`,
      `Display: ${entry.displayType}`
    ];
    if (entry.displayType !== "note" && entry.displayType !== "vault") {
      lines.splice(1, 0, `Range: ${entry.range}`);
      const { startDate, endDate } = this.getDateRange(entry.range);
      let highestDay = { date: "", count: 0 };
      for (const [dateStr, sessions] of Object.entries(this.database)) {
        const date = new Date(dateStr);
        if (date >= startDate && date <= endDate) {
          const count = sessions.reduce(
            (sum, s) => sum + s.metrics.wordCount,
            0
          );
          if (count > highestDay.count) {
            highestDay = { date: dateStr, count };
          }
        }
      }
      if (highestDay.count > 0) {
        const [year, month, day] = highestDay.date.split("-");
        lines.push(
          `Highest: ${day}-${month}-${year.slice(2)}: ${this.formatNumberWithCommas(highestDay.count)}`
        );
      }
      if (entry.displayType === "pace") {
        if (value > 0) {
          lines.push(`+${this.formatNumberWithCommas(value)} vs last period`);
        } else if (value < 0) {
          lines.push(`${this.formatNumberWithCommas(value)} vs last period`);
        } else {
          lines.push("Same as last period");
        }
      }
    } else if (entry.displayType === "note") {
      if (this.selectedTextWordCount !== null) {
        lines.push("Selected text");
      } else {
        lines.push("Current note");
      }
    } else if (entry.displayType === "vault") {
      lines.push("Entire vault");
      if (this.vaultWordCountCache) {
        lines.push(`${this.vaultWordCountCache.fileCount} files`);
      }
    }
    return lines.join("\n");
  }
  formatNumber(num) {
    if (num < 1e3) return num.toString();
    if (num < 1e4) return (num / 1e3).toFixed(1) + "k";
    if (num < 1e6) return Math.round(num / 1e3) + "k";
    return (num / 1e6).toFixed(1) + "m";
  }
  formatNumberWithCommas(num) {
    return num.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ",");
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
    this.draggedEntry = null;
    this.plugin = plugin;
  }
  display() {
    const { containerEl } = this;
    containerEl.empty();
    containerEl.createEl("h2", { text: "Effort Counter Settings" });
    new import_obsidian.Setting(containerEl).setName("Database Status").setDesc("Check and initialize database.json").addButton(
      (button) => button.setButtonText("Check Database").onClick(async () => {
        const path = `${this.plugin.manifest.dir}/database.json`;
        const exists = await this.app.vault.adapter.exists(path);
        if (!exists) {
          await this.app.vault.adapter.write(
            path,
            JSON.stringify({}, null, 2)
          );
          new import_obsidian.Notice("Database created successfully");
        } else {
          new import_obsidian.Notice("Database already exists");
        }
      })
    );
    new import_obsidian.Setting(containerEl).setName("Import/Export Database").setDesc("Backup or restore your word count data").addButton(
      (button) => button.setButtonText("Export").onClick(async () => {
        const data = JSON.stringify(this.plugin.database, null, 2);
        const blob = new Blob([data], { type: "application/json" });
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = "effort-counter-backup.json";
        a.click();
        URL.revokeObjectURL(url);
      })
    ).addButton(
      (button) => button.setButtonText("Import").onClick(async () => {
        const input = document.createElement("input");
        input.type = "file";
        input.accept = ".json";
        input.onchange = async () => {
          const file = input.files?.[0];
          if (file) {
            const text = await file.text();
            try {
              const data = JSON.parse(text);
              this.plugin.database = data;
              const path = `${this.plugin.manifest.dir}/database.json`;
              await this.app.vault.adapter.write(
                path,
                JSON.stringify(data, null, 2)
              );
              new import_obsidian.Notice("Database imported successfully");
              this.plugin.invalidateCache();
              this.plugin.updateStatusBar();
            } catch (e) {
              new import_obsidian.Notice("Failed to import: Invalid JSON file");
            }
          }
        };
        input.click();
      })
    );
    new import_obsidian.Setting(containerEl).setName("Title Font Size").setDesc("Status bar title/label font size in pixels").addText(
      (text) => text.setPlaceholder("14").setValue(String(this.plugin.settings.fontSize)).onChange(async (value) => {
        this.plugin.settings.fontSize = parseInt(value) || 14;
        await this.plugin.saveSettings();
      })
    );
    new import_obsidian.Setting(containerEl).setName("Data Font Size").setDesc("Status bar data/number font size in pixels").addText(
      (text) => text.setPlaceholder("14").setValue(String(this.plugin.settings.dataFontSize)).onChange(async (value) => {
        this.plugin.settings.dataFontSize = parseInt(value) || 14;
        await this.plugin.saveSettings();
      })
    );
    new import_obsidian.Setting(containerEl).setName("Font Color").setDesc("Status bar text color").addText(
      (text) => text.setPlaceholder("#dcddde").setValue(this.plugin.settings.fontColor).onChange(async (value) => {
        this.plugin.settings.fontColor = value;
        await this.plugin.saveSettings();
      })
    );
    new import_obsidian.Setting(containerEl).setName("Background Color").setDesc("Status bar background color").addText(
      (text) => text.setPlaceholder("transparent").setValue(this.plugin.settings.backgroundColor).onChange(async (value) => {
        this.plugin.settings.backgroundColor = value;
        await this.plugin.saveSettings();
      })
    );
    new import_obsidian.Setting(containerEl).setName("Active Indicator").setDesc("Show tracking status indicator").addToggle(
      (toggle) => toggle.setValue(this.plugin.settings.showActiveIndicator).onChange(async (value) => {
        this.plugin.settings.showActiveIndicator = value;
        await this.plugin.saveSettings();
      })
    );
    if (this.plugin.settings.showActiveIndicator) {
      new import_obsidian.Setting(containerEl).setName("Indicator Font Size").setDesc("Active indicator icon size in pixels").addText(
        (text) => text.setPlaceholder("10").setValue(String(this.plugin.settings.indicatorFontSize)).onChange(async (value) => {
          this.plugin.settings.indicatorFontSize = parseInt(value) || 10;
          await this.plugin.saveSettings();
        })
      );
    }
    containerEl.createEl("h3", { text: "Status Bar Entries" });
    containerEl.createEl("p", {
      text: "Drag the \u2630 handle to reorder entries",
      cls: "setting-item-description"
    });
    const entriesContainer = containerEl.createDiv("status-bar-entries");
    this.displayStatusBarEntries(entriesContainer);
    new import_obsidian.Setting(containerEl).addButton(
      (button) => button.setButtonText("+ Add Entry").onClick(() => {
        const newEntry = {
          id: generateUUID(),
          title: "Words: ",
          type: "count",
          range: "day",
          displayType: "total",
          order: this.plugin.settings.statusBarEntries.length
        };
        this.plugin.settings.statusBarEntries.push(newEntry);
        this.plugin.saveSettings();
        this.display();
      })
    );
  }
  displayStatusBarEntries(container) {
    container.empty();
    const sortedEntries = [...this.plugin.settings.statusBarEntries].sort(
      (a, b) => a.order - b.order
    );
    for (const entry of sortedEntries) {
      const entryRow = container.createDiv("status-bar-entry-row");
      entryRow.setAttribute("data-entry-id", entry.id);
      const dragHandle = entryRow.createDiv("drag-handle");
      dragHandle.setText("\u2630");
      dragHandle.setAttribute("draggable", "true");
      dragHandle.addEventListener("dragstart", (e) => {
        this.draggedEntry = entry;
        entryRow.addClass("dragging");
        e.dataTransfer?.setData("text/plain", entry.id);
      });
      dragHandle.addEventListener("dragend", () => {
        this.draggedEntry = null;
        entryRow.removeClass("dragging");
        container.querySelectorAll(".status-bar-entry-row").forEach((el) => el.removeClass("drag-over"));
      });
      entryRow.addEventListener("dragover", (e) => {
        e.preventDefault();
        if (this.draggedEntry && this.draggedEntry.id !== entry.id) {
          entryRow.addClass("drag-over");
        }
      });
      entryRow.addEventListener("dragleave", () => {
        entryRow.removeClass("drag-over");
      });
      entryRow.addEventListener("drop", async (e) => {
        e.preventDefault();
        entryRow.removeClass("drag-over");
        if (this.draggedEntry && this.draggedEntry.id !== entry.id) {
          const draggedOrder = this.draggedEntry.order;
          const targetOrder = entry.order;
          const entries = this.plugin.settings.statusBarEntries;
          const draggedIdx = entries.findIndex(
            (e2) => e2.id === this.draggedEntry.id
          );
          const targetIdx = entries.findIndex((e2) => e2.id === entry.id);
          if (draggedIdx !== -1 && targetIdx !== -1) {
            const [draggedItem] = entries.splice(draggedIdx, 1);
            const newTargetIdx = entries.findIndex((e2) => e2.id === entry.id);
            entries.splice(
              newTargetIdx + (draggedOrder < targetOrder ? 1 : 0),
              0,
              draggedItem
            );
            entries.forEach((e2, idx) => {
              e2.order = idx;
            });
            await this.plugin.saveSettings();
            this.display();
          }
        }
      });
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
          const option = intervalSelect.createEl("option", {
            value,
            text: label
          });
          if (value === (entry.averageInterval || "day"))
            option.selected = true;
        }
        intervalSelect.addEventListener("change", async () => {
          entry.averageInterval = intervalSelect.value;
          await this.plugin.saveSettings();
        });
      } else {
        intervalField.createEl("label", { text: " " });
        intervalField.style.visibility = "hidden";
      }
      const positionField = entryRow.createDiv();
      positionField.createEl("label", { text: "Title After" });
      const positionCheckbox = positionField.createEl("input", {
        type: "checkbox"
      });
      positionCheckbox.checked = entry.titleAfterValue || false;
      positionCheckbox.addEventListener("change", async () => {
        entry.titleAfterValue = positionCheckbox.checked;
        await this.plugin.saveSettings();
      });
      const deleteBtn = entryRow.createEl("button", {
        text: "\xD7",
        cls: "delete-btn"
      });
      deleteBtn.addEventListener("click", async () => {
        this.plugin.settings.statusBarEntries = this.plugin.settings.statusBarEntries.filter(
          (e) => e.id !== entry.id
        );
        this.plugin.settings.statusBarEntries.forEach((e, idx) => {
          e.order = idx;
        });
        await this.plugin.saveSettings();
        this.display();
      });
    }
  }
};
//# sourceMappingURL=data:application/json;base64,ewogICJ2ZXJzaW9uIjogMywKICAic291cmNlcyI6IFsibWFpbi50cyIsICJ3b3JkLWNvdW50LnRzIl0sCiAgInNvdXJjZXNDb250ZW50IjogWyJpbXBvcnQge1xyXG5cdEFwcCxcblx0TWFya2Rvd25GaWxlSW5mbyxcblx0UGx1Z2luLFxuXHRQbHVnaW5TZXR0aW5nVGFiLFxyXG5cdFNldHRpbmcsXHJcblx0Tm90aWNlLFxyXG5cdEVkaXRvcixcclxuXHRNYXJrZG93blZpZXcsXG4gIH0gZnJvbSBcIm9ic2lkaWFuXCI7XG5pbXBvcnQgeyBjb3VudFdvcmRzSW5UZXh0IH0gZnJvbSBcIi4vd29yZC1jb3VudFwiO1xuICBcclxuICAvLyBTaW1wbGUgVVVJRCBnZW5lcmF0b3IgLSBubyBleHRlcm5hbCBkZXBlbmRlbmNpZXMgbmVlZGVkXHJcbiAgZnVuY3Rpb24gZ2VuZXJhdGVVVUlEKCk6IHN0cmluZyB7XHJcblx0cmV0dXJuIFwieHh4eHh4eHgteHh4eC00eHh4LXl4eHgteHh4eHh4eHh4eHh4XCIucmVwbGFjZSgvW3h5XS9nLCBmdW5jdGlvbiAoYykge1xyXG5cdCAgY29uc3QgciA9IChNYXRoLnJhbmRvbSgpICogMTYpIHwgMDtcclxuXHQgIGNvbnN0IHYgPSBjID09PSBcInhcIiA/IHIgOiAociAmIDB4MykgfCAweDg7XHJcblx0ICByZXR1cm4gdi50b1N0cmluZygxNik7XHJcblx0fSk7XHJcbiAgfVxyXG4gIFxyXG4gIC8vIEludGVyZmFjZXNcclxuICBpbnRlcmZhY2UgU3RhdHVzQmFyRW50cnkge1xyXG5cdGlkOiBzdHJpbmc7XHJcblx0dGl0bGU6IHN0cmluZztcclxuXHRpY29uPzogc3RyaW5nO1xyXG5cdHR5cGU6IFwiY291bnRcIjtcclxuXHRyYW5nZTpcclxuXHQgIHwgXCJzZXNzaW9uXCJcclxuXHQgIHwgXCJob3VyXCJcclxuXHQgIHwgXCJkYXlcIlxyXG5cdCAgfCBcIndlZWtcIlxyXG5cdCAgfCBcIm1vbnRoXCJcclxuXHQgIHwgXCJxdWFydGVyXCJcclxuXHQgIHwgXCJ5ZWFyXCJcclxuXHQgIHwgXCJ0b3RhbFwiXHJcblx0ICB8IFwibGFzdDI0aFwiXHJcblx0ICB8IFwibGFzdDdkXCJcclxuXHQgIHwgXCJsYXN0MzBkXCJcclxuXHQgIHwgXCJsYXN0OTBkXCJcclxuXHQgIHwgXCJsYXN0MzY1ZFwiO1xyXG5cdGRpc3BsYXlUeXBlOiBcImFjdGl2ZUF2ZXJhZ2VcIiB8IFwidG90YWxcIiB8IFwicGFjZVwiIHwgXCJub3RlXCIgfCBcInZhdWx0XCI7XHJcblx0YXZlcmFnZUludGVydmFsPzpcclxuXHQgIHwgXCJzZXNzaW9uXCJcclxuXHQgIHwgXCJtaW51dGVcIlxyXG5cdCAgfCBcImhvdXJcIlxyXG5cdCAgfCBcImRheVwiXHJcblx0ICB8IFwid2Vla1wiXHJcblx0ICB8IFwibW9udGhcIlxyXG5cdCAgfCBcInllYXJcIjtcclxuXHR0aXRsZUFmdGVyVmFsdWU/OiBib29sZWFuO1xyXG5cdG9yZGVyOiBudW1iZXI7XHJcbiAgfVxyXG4gIFxyXG4gIGludGVyZmFjZSBQbHVnaW5TZXR0aW5ncyB7XHJcblx0c3RhdHVzQmFyRW50cmllczogU3RhdHVzQmFyRW50cnlbXTtcclxuXHRmb250U2l6ZTogbnVtYmVyO1xyXG5cdGRhdGFGb250U2l6ZTogbnVtYmVyO1xyXG5cdGluZGljYXRvckZvbnRTaXplOiBudW1iZXI7XHJcblx0Zm9udENvbG9yOiBzdHJpbmc7XHJcblx0YmFja2dyb3VuZENvbG9yOiBzdHJpbmc7XHJcblx0c2hvd0FjdGl2ZUluZGljYXRvcjogYm9vbGVhbjtcclxuICB9XHJcbiAgXHJcbiAgaW50ZXJmYWNlIFNlc3Npb25EYXRhIHtcclxuXHRzY2hlbWFWZXJzaW9uOiBudW1iZXI7XHJcblx0c2Vzc2lvbjogc3RyaW5nO1xyXG5cdHN0YXJ0OiBzdHJpbmc7XHJcblx0dHlwZTogc3RyaW5nO1xyXG5cdG1ldHJpY3M6IHtcclxuXHQgIHdvcmRDb3VudDogbnVtYmVyO1xyXG5cdCAgZHVyYXRpb246IG51bWJlcjtcclxuXHR9O1xyXG4gIH1cclxuICBcclxuICBpbnRlcmZhY2UgRGF0YWJhc2VTY2hlbWEge1xyXG5cdFtkYXRlOiBzdHJpbmddOiBTZXNzaW9uRGF0YVtdO1xyXG4gIH1cclxuICBcclxuICBjb25zdCBERUZBVUxUX1NFVFRJTkdTOiBQbHVnaW5TZXR0aW5ncyA9IHtcclxuXHRzdGF0dXNCYXJFbnRyaWVzOiBbXSxcclxuXHRmb250U2l6ZTogMTQsXHJcblx0ZGF0YUZvbnRTaXplOiAxNCxcclxuXHRpbmRpY2F0b3JGb250U2l6ZTogMTAsXHJcblx0Zm9udENvbG9yOiBcIiNkY2RkZGVcIixcclxuXHRiYWNrZ3JvdW5kQ29sb3I6IFwidHJhbnNwYXJlbnRcIixcclxuXHRzaG93QWN0aXZlSW5kaWNhdG9yOiB0cnVlLFxyXG4gIH07XHJcbiAgXHJcbiAgZXhwb3J0IGRlZmF1bHQgY2xhc3MgRWZmb3J0Q291bnRlclBsdWdpbiBleHRlbmRzIFBsdWdpbiB7XHJcblx0c2V0dGluZ3MhOiBQbHVnaW5TZXR0aW5ncztcblx0ZGF0YWJhc2U6IERhdGFiYXNlU2NoZW1hID0ge307XG5cdGN1cnJlbnRTZXNzaW9uITogc3RyaW5nO1xuXHRzZXNzaW9uU3RhcnRUaW1lITogbnVtYmVyO1xuXHRtZW1vcnlXb3JkQ291bnQ6IG51bWJlciA9IDA7XG5cdGxhc3RGbHVzaFRpbWUhOiBudW1iZXI7XG5cdGZsdXNoSW50ZXJ2YWwhOiBudW1iZXI7XG5cdG1pZG5pZ2h0Q2hlY2tJbnRlcnZhbCE6IG51bWJlcjtcblx0c3RhdHVzQmFyRWxlbWVudHM6IE1hcDxzdHJpbmcsIEhUTUxFbGVtZW50PiA9IG5ldyBNYXAoKTtcclxuXHRhY3RpdmVJbmRpY2F0b3I6IEhUTUxFbGVtZW50IHwgbnVsbCA9IG51bGw7XHJcblx0bGFzdEZsdXNoU3VjY2VzczogYm9vbGVhbiA9IHRydWU7XHJcblx0Y29tcHV0ZWRDYWNoZTogTWFwPHN0cmluZywgeyB2YWx1ZTogbnVtYmVyOyB0aW1lc3RhbXA6IG51bWJlciB9PiA9IG5ldyBNYXAoKTtcclxuXHRsYXN0Q29udGVudE1hcDogTWFwPHN0cmluZywgc3RyaW5nPiA9IG5ldyBNYXAoKTtcclxuXHR0b29sdGlwRWxlbWVudDogSFRNTEVsZW1lbnQgfCBudWxsID0gbnVsbDtcclxuXHR2YXVsdFdvcmRDb3VudENhY2hlOiB7XHJcblx0ICBjb3VudDogbnVtYmVyO1xyXG5cdCAgdGltZXN0YW1wOiBudW1iZXI7XHJcblx0ICBmaWxlQ291bnQ6IG51bWJlcjtcclxuXHR9IHwgbnVsbCA9IG51bGw7XHJcblx0bm90ZVdvcmRDb3VudENhY2hlOiBNYXA8c3RyaW5nLCB7IGNvdW50OiBudW1iZXI7IHRpbWVzdGFtcDogbnVtYmVyIH0+ID1cclxuXHQgIG5ldyBNYXAoKTtcclxuXHRzZWxlY3RlZFRleHRXb3JkQ291bnQ6IG51bWJlciB8IG51bGwgPSBudWxsO1xyXG4gIFxyXG5cdC8vIFRyYWNrIHBhc3RlIGV2ZW50cyB0byBpZ25vcmUgcGFzdGVkIGNvbnRlbnRcclxuXHRpc1Bhc3RlRXZlbnQ6IGJvb2xlYW4gPSBmYWxzZTtcclxuXHRwYXN0ZVRpbWVvdXQ6IG51bWJlciB8IG51bGwgPSBudWxsO1xyXG4gIFxyXG5cdGFzeW5jIG9ubG9hZCgpIHtcclxuXHQgIC8vIEluamVjdCBDU1Mgc3R5bGVzXHJcblx0ICB0aGlzLmluamVjdFN0eWxlcygpO1xyXG4gIFxyXG5cdCAgLy8gQ3JlYXRlIHRvb2x0aXAgZWxlbWVudFxyXG5cdCAgdGhpcy5jcmVhdGVUb29sdGlwRWxlbWVudCgpO1xyXG4gIFxyXG5cdCAgLy8gU2V0dGluZ3Mgc3RvcmVkIGluIGRhdGEuanNvbiAoaGFuZGxlZCBhdXRvbWF0aWNhbGx5IGJ5IE9ic2lkaWFuKVxyXG5cdCAgYXdhaXQgdGhpcy5sb2FkU2V0dGluZ3MoKTtcclxuICBcclxuXHQgIC8vIFdvcmQgY291bnQgZGF0YSBzdG9yZWQgaW4gZGF0YWJhc2UuanNvbiAobWFudWFsbHkgbWFuYWdlZClcclxuXHQgIGF3YWl0IHRoaXMubG9hZERhdGFiYXNlKCk7XHJcbiAgXHJcblx0ICAvLyBJbml0aWFsaXplIHNlc3Npb25cclxuXHQgIHRoaXMuY3VycmVudFNlc3Npb24gPSBnZW5lcmF0ZVVVSUQoKTtcclxuXHQgIHRoaXMuc2Vzc2lvblN0YXJ0VGltZSA9IERhdGUubm93KCk7XHJcblx0ICB0aGlzLmxhc3RGbHVzaFRpbWUgPSBEYXRlLm5vdygpO1xyXG4gIFxyXG5cdCAgLy8gU2V0dXAgc3RhdHVzIGJhclxyXG5cdCAgdGhpcy5zZXR1cFN0YXR1c0JhcigpO1xyXG4gIFxyXG5cdCAgLy8gSW5pdGlhbGl6ZSBiYXNlbGluZSB3b3JkIGNvdW50cyBmb3IgYWxsIG9wZW4gZmlsZXNcclxuXHQgIHRoaXMuYXBwLndvcmtzcGFjZS5pdGVyYXRlQWxsTGVhdmVzKChsZWFmKSA9PiB7XHJcblx0XHRpZiAobGVhZi52aWV3IGluc3RhbmNlb2YgTWFya2Rvd25WaWV3KSB7XHJcblx0XHQgIGNvbnN0IGVkaXRvciA9IGxlYWYudmlldy5lZGl0b3I7XHJcblx0XHQgIGNvbnN0IGZpbGVQYXRoID0gbGVhZi52aWV3LmZpbGU/LnBhdGggfHwgXCJ1bmtub3duXCI7XHJcblx0XHQgIGNvbnN0IGNvbnRlbnQgPSBlZGl0b3IuZ2V0VmFsdWUoKTtcclxuXHRcdCAgdGhpcy5sYXN0Q29udGVudE1hcC5zZXQoZmlsZVBhdGgsIGNvbnRlbnQpO1xyXG5cdFx0fVxyXG5cdCAgfSk7XHJcbiAgXHJcblx0ICAvLyBSZWdpc3RlciBwYXN0ZSBldmVudCBoYW5kbGVyIHRvIGRldGVjdCBwYXN0ZSBvcGVyYXRpb25zXHJcblx0ICB0aGlzLnJlZ2lzdGVyRG9tRXZlbnQoZG9jdW1lbnQsIFwicGFzdGVcIiwgKCkgPT4ge1xyXG5cdFx0dGhpcy5pc1Bhc3RlRXZlbnQgPSB0cnVlO1xyXG5cdFx0Ly8gUmVzZXQgYWZ0ZXIgYSBzaG9ydCBkZWxheSB0byBjYXRjaCB0aGUgZWRpdG9yLWNoYW5nZSBldmVudFxyXG5cdFx0aWYgKHRoaXMucGFzdGVUaW1lb3V0KSB7XHJcblx0XHQgIGNsZWFyVGltZW91dCh0aGlzLnBhc3RlVGltZW91dCk7XHJcblx0XHR9XHJcblx0XHR0aGlzLnBhc3RlVGltZW91dCA9IHdpbmRvdy5zZXRUaW1lb3V0KCgpID0+IHtcclxuXHRcdCAgdGhpcy5pc1Bhc3RlRXZlbnQgPSBmYWxzZTtcclxuXHRcdH0sIDEwMCk7XHJcblx0ICB9KTtcclxuICBcclxuXHQgIC8vIFJlZ2lzdGVyIGVkaXRvciBjaGFuZ2UgaGFuZGxlclxyXG5cdCAgdGhpcy5yZWdpc3RlckV2ZW50KFxyXG5cdFx0dGhpcy5hcHAud29ya3NwYWNlLm9uKFxyXG5cdFx0ICBcImVkaXRvci1jaGFuZ2VcIixcclxuXHRcdCAgKGVkaXRvcjogRWRpdG9yLCB2aWV3OiBNYXJrZG93blZpZXcgfCBNYXJrZG93bkZpbGVJbmZvKSA9PiB7XG5cdFx0XHRpZiAodmlldyBpbnN0YW5jZW9mIE1hcmtkb3duVmlldykge1xuXHRcdFx0ICB0aGlzLmhhbmRsZUVkaXRvckNoYW5nZShlZGl0b3IsIHZpZXcpO1xuXHRcdFx0fVxuXHRcdCAgfVxuXHRcdClcclxuXHQgICk7XHJcbiAgXHJcblx0ICAvLyBSZWdpc3RlciBzZWxlY3Rpb24gY2hhbmdlIGhhbmRsZXIgdmlhIGludGVydmFsXHJcblx0ICB0aGlzLnJlZ2lzdGVySW50ZXJ2YWwoXHJcblx0XHR3aW5kb3cuc2V0SW50ZXJ2YWwoKCkgPT4ge1xyXG5cdFx0ICBjb25zdCBhY3RpdmVWaWV3ID0gdGhpcy5hcHAud29ya3NwYWNlLmdldEFjdGl2ZVZpZXdPZlR5cGUoTWFya2Rvd25WaWV3KTtcclxuXHRcdCAgaWYgKGFjdGl2ZVZpZXcpIHtcclxuXHRcdFx0dGhpcy5oYW5kbGVTZWxlY3Rpb25DaGFuZ2UoYWN0aXZlVmlldy5lZGl0b3IsIGFjdGl2ZVZpZXcpO1xyXG5cdFx0ICB9XHJcblx0XHR9LCAxMDApXHJcblx0ICApO1xyXG4gIFxyXG5cdCAgLy8gUmVnaXN0ZXIgZmlsZSBvcGVuIGhhbmRsZXIgdG8gaW5pdGlhbGl6ZSBiYXNlbGluZVxyXG5cdCAgdGhpcy5yZWdpc3RlckV2ZW50KFxyXG5cdFx0dGhpcy5hcHAud29ya3NwYWNlLm9uKFwiZmlsZS1vcGVuXCIsIChmaWxlKSA9PiB7XHJcblx0XHQgIGlmIChmaWxlKSB7XHJcblx0XHRcdGNvbnN0IGxlYWYgPSB0aGlzLmFwcC53b3Jrc3BhY2UuZ2V0QWN0aXZlVmlld09mVHlwZShNYXJrZG93blZpZXcpO1xyXG5cdFx0XHRpZiAobGVhZikge1xyXG5cdFx0XHQgIGNvbnN0IGVkaXRvciA9IGxlYWYuZWRpdG9yO1xyXG5cdFx0XHQgIGNvbnN0IGZpbGVQYXRoID0gZmlsZS5wYXRoO1xyXG5cdFx0XHQgIGNvbnN0IGNvbnRlbnQgPSBlZGl0b3IuZ2V0VmFsdWUoKTtcclxuXHRcdFx0ICB0aGlzLmxhc3RDb250ZW50TWFwLnNldChmaWxlUGF0aCwgY29udGVudCk7XHJcbiAgXHJcblx0XHRcdCAgLy8gSW52YWxpZGF0ZSBub3RlIGNhY2hlIHdoZW4gc3dpdGNoaW5nIGZpbGVzXHJcblx0XHRcdCAgdGhpcy5pbnZhbGlkYXRlTm90ZUNhY2hlKGZpbGVQYXRoKTtcclxuXHRcdFx0fVxyXG5cdFx0ICB9XHJcblx0XHR9KVxyXG5cdCAgKTtcclxuICBcclxuXHQgIC8vIFJlZ2lzdGVyIHZhdWx0IGV2ZW50cyBmb3IgY2FjaGUgaW52YWxpZGF0aW9uXHJcblx0ICB0aGlzLnJlZ2lzdGVyRXZlbnQoXHJcblx0XHR0aGlzLmFwcC52YXVsdC5vbihcImNyZWF0ZVwiLCAoKSA9PiB7XHJcblx0XHQgIHRoaXMuaW52YWxpZGF0ZVZhdWx0Q2FjaGUoKTtcclxuXHRcdH0pXHJcblx0ICApO1xyXG4gIFxyXG5cdCAgdGhpcy5yZWdpc3RlckV2ZW50KFxyXG5cdFx0dGhpcy5hcHAudmF1bHQub24oXCJkZWxldGVcIiwgKCkgPT4ge1xyXG5cdFx0ICB0aGlzLmludmFsaWRhdGVWYXVsdENhY2hlKCk7XHJcblx0XHR9KVxyXG5cdCAgKTtcclxuICBcclxuXHQgIHRoaXMucmVnaXN0ZXJFdmVudChcclxuXHRcdHRoaXMuYXBwLnZhdWx0Lm9uKFwicmVuYW1lXCIsICgpID0+IHtcclxuXHRcdCAgdGhpcy5pbnZhbGlkYXRlVmF1bHRDYWNoZSgpO1xyXG5cdFx0fSlcclxuXHQgICk7XHJcbiAgXHJcblx0ICAvLyBQZXJpb2RpYyBmbHVzaCBldmVyeSA1IG1pbnV0ZXNcclxuXHQgIHRoaXMuZmx1c2hJbnRlcnZhbCA9IHdpbmRvdy5zZXRJbnRlcnZhbCgoKSA9PiB7XHJcblx0XHR0aGlzLmZsdXNoVG9EYXRhYmFzZSgpO1xyXG5cdCAgfSwgNSAqIDYwICogMTAwMCk7XHJcbiAgXHJcblx0ICAvLyBDaGVjayBmb3IgbWlkbmlnaHQgZXZlcnkgbWludXRlXHJcblx0ICB0aGlzLm1pZG5pZ2h0Q2hlY2tJbnRlcnZhbCA9IHdpbmRvdy5zZXRJbnRlcnZhbCgoKSA9PiB7XHJcblx0XHR0aGlzLmNoZWNrTWlkbmlnaHQoKTtcclxuXHQgIH0sIDYwICogMTAwMCk7XHJcbiAgXHJcblx0ICAvLyBBZGQgc2V0dGluZ3MgdGFiXHJcblx0ICB0aGlzLmFkZFNldHRpbmdUYWIobmV3IEVmZm9ydENvdW50ZXJTZXR0aW5nVGFiKHRoaXMuYXBwLCB0aGlzKSk7XHJcbiAgXHJcblx0ICAvLyBGbHVzaCBvbiB1bmxvYWRcclxuXHQgIHRoaXMucmVnaXN0ZXIoKCkgPT4ge1xyXG5cdFx0dGhpcy5mbHVzaFRvRGF0YWJhc2UoKTtcclxuXHQgIH0pO1xyXG5cdH1cclxuICBcclxuXHRvbnVubG9hZCgpIHtcclxuXHQgIGNsZWFySW50ZXJ2YWwodGhpcy5mbHVzaEludGVydmFsKTtcclxuXHQgIGNsZWFySW50ZXJ2YWwodGhpcy5taWRuaWdodENoZWNrSW50ZXJ2YWwpO1xyXG5cdCAgaWYgKHRoaXMucGFzdGVUaW1lb3V0KSB7XHJcblx0XHRjbGVhclRpbWVvdXQodGhpcy5wYXN0ZVRpbWVvdXQpO1xyXG5cdCAgfVxyXG5cdCAgdGhpcy5mbHVzaFRvRGF0YWJhc2UoKTtcclxuICBcclxuXHQgIC8vIENsZWFuIHVwIHN0YXR1cyBiYXIgZWxlbWVudHNcclxuXHQgIHRoaXMuc3RhdHVzQmFyRWxlbWVudHMuZm9yRWFjaCgoZWwpID0+IHtcclxuXHRcdGlmIChlbCAmJiBlbC5wYXJlbnROb2RlKSB7XHJcblx0XHQgIGVsLnBhcmVudE5vZGUucmVtb3ZlQ2hpbGQoZWwpO1xyXG5cdFx0fVxyXG5cdCAgfSk7XHJcblx0ICB0aGlzLnN0YXR1c0JhckVsZW1lbnRzLmNsZWFyKCk7XHJcbiAgXHJcblx0ICBpZiAodGhpcy5hY3RpdmVJbmRpY2F0b3IgJiYgdGhpcy5hY3RpdmVJbmRpY2F0b3IucGFyZW50Tm9kZSkge1xyXG5cdFx0dGhpcy5hY3RpdmVJbmRpY2F0b3IucGFyZW50Tm9kZS5yZW1vdmVDaGlsZCh0aGlzLmFjdGl2ZUluZGljYXRvcik7XHJcblx0XHR0aGlzLmFjdGl2ZUluZGljYXRvciA9IG51bGw7XHJcblx0ICB9XHJcbiAgXHJcblx0ICAvLyBSZW1vdmUgdG9vbHRpcCBlbGVtZW50XHJcblx0ICBpZiAodGhpcy50b29sdGlwRWxlbWVudCAmJiB0aGlzLnRvb2x0aXBFbGVtZW50LnBhcmVudE5vZGUpIHtcclxuXHRcdHRoaXMudG9vbHRpcEVsZW1lbnQucGFyZW50Tm9kZS5yZW1vdmVDaGlsZCh0aGlzLnRvb2x0aXBFbGVtZW50KTtcclxuXHRcdHRoaXMudG9vbHRpcEVsZW1lbnQgPSBudWxsO1xyXG5cdCAgfVxyXG4gIFxyXG5cdCAgLy8gUmVtb3ZlIGluamVjdGVkIHN0eWxlc1xyXG5cdCAgY29uc3Qgc3R5bGVFbGVtZW50ID0gZG9jdW1lbnQuZ2V0RWxlbWVudEJ5SWQoXCJlZmZvcnQtY291bnRlci1zdHlsZXNcIik7XHJcblx0ICBpZiAoc3R5bGVFbGVtZW50ICYmIHN0eWxlRWxlbWVudC5wYXJlbnROb2RlKSB7XHJcblx0XHRzdHlsZUVsZW1lbnQucGFyZW50Tm9kZS5yZW1vdmVDaGlsZChzdHlsZUVsZW1lbnQpO1xyXG5cdCAgfVxyXG5cdH1cclxuICBcclxuXHRjcmVhdGVUb29sdGlwRWxlbWVudCgpIHtcclxuXHQgIHRoaXMudG9vbHRpcEVsZW1lbnQgPSBkb2N1bWVudC5jcmVhdGVFbGVtZW50KFwiZGl2XCIpO1xyXG5cdCAgdGhpcy50b29sdGlwRWxlbWVudC5jbGFzc05hbWUgPSBcImVmZm9ydC1jb3VudGVyLXRvb2x0aXBcIjtcclxuXHQgIGRvY3VtZW50LmJvZHkuYXBwZW5kQ2hpbGQodGhpcy50b29sdGlwRWxlbWVudCk7XHJcblx0fVxyXG4gIFxyXG5cdHNob3dUb29sdGlwKGVsZW1lbnQ6IEhUTUxFbGVtZW50LCBjb250ZW50OiBzdHJpbmcsIGV2ZW50OiBNb3VzZUV2ZW50KSB7XHJcblx0ICBpZiAoIXRoaXMudG9vbHRpcEVsZW1lbnQpIHJldHVybjtcclxuICBcclxuXHQgIHRoaXMudG9vbHRpcEVsZW1lbnQudGV4dENvbnRlbnQgPSBjb250ZW50O1xyXG5cdCAgdGhpcy50b29sdGlwRWxlbWVudC5jbGFzc0xpc3QuYWRkKFwic2hvd1wiKTtcclxuICBcclxuXHQgIC8vIFBvc2l0aW9uIHRvb2x0aXAgYWJvdmUgdGhlIGVsZW1lbnRcclxuXHQgIGNvbnN0IHJlY3QgPSBlbGVtZW50LmdldEJvdW5kaW5nQ2xpZW50UmVjdCgpO1xyXG5cdCAgY29uc3QgdG9vbHRpcFJlY3QgPSB0aGlzLnRvb2x0aXBFbGVtZW50LmdldEJvdW5kaW5nQ2xpZW50UmVjdCgpO1xyXG4gIFxyXG5cdCAgLy8gQ2VudGVyIGhvcml6b250YWxseSBvbiB0aGUgZWxlbWVudFxyXG5cdCAgbGV0IGxlZnQgPSByZWN0LmxlZnQgKyByZWN0LndpZHRoIC8gMiAtIHRvb2x0aXBSZWN0LndpZHRoIC8gMjtcclxuICBcclxuXHQgIC8vIFBvc2l0aW9uIGFib3ZlIHRoZSBlbGVtZW50IHdpdGggc29tZSBzcGFjaW5nXHJcblx0ICBsZXQgdG9wID0gcmVjdC50b3AgLSB0b29sdGlwUmVjdC5oZWlnaHQgLSAxMDtcclxuICBcclxuXHQgIC8vIEtlZXAgdG9vbHRpcCB3aXRoaW4gdmlld3BvcnQgYm91bmRzXHJcblx0ICBjb25zdCBwYWRkaW5nID0gMTA7XHJcblx0ICBpZiAobGVmdCA8IHBhZGRpbmcpIGxlZnQgPSBwYWRkaW5nO1xyXG5cdCAgaWYgKGxlZnQgKyB0b29sdGlwUmVjdC53aWR0aCA+IHdpbmRvdy5pbm5lcldpZHRoIC0gcGFkZGluZykge1xyXG5cdFx0bGVmdCA9IHdpbmRvdy5pbm5lcldpZHRoIC0gdG9vbHRpcFJlY3Qud2lkdGggLSBwYWRkaW5nO1xyXG5cdCAgfVxyXG4gIFxyXG5cdCAgLy8gSWYgdG9vbHRpcCB3b3VsZCBnbyBvZmYgdG9wIG9mIHNjcmVlbiwgc2hvdyBiZWxvdyBpbnN0ZWFkXHJcblx0ICBpZiAodG9wIDwgcGFkZGluZykge1xyXG5cdFx0dG9wID0gcmVjdC5ib3R0b20gKyAxMDtcclxuXHRcdHRoaXMudG9vbHRpcEVsZW1lbnQuc3R5bGUuc2V0UHJvcGVydHkoXCItLWFycm93LWZsaXBcIiwgXCIxXCIpO1xyXG5cdCAgfSBlbHNlIHtcclxuXHRcdHRoaXMudG9vbHRpcEVsZW1lbnQuc3R5bGUucmVtb3ZlUHJvcGVydHkoXCItLWFycm93LWZsaXBcIik7XHJcblx0ICB9XHJcbiAgXHJcblx0ICB0aGlzLnRvb2x0aXBFbGVtZW50LnN0eWxlLmxlZnQgPSBgJHtsZWZ0fXB4YDtcclxuXHQgIHRoaXMudG9vbHRpcEVsZW1lbnQuc3R5bGUudG9wID0gYCR7dG9wfXB4YDtcclxuXHR9XHJcbiAgXHJcblx0aGlkZVRvb2x0aXAoKSB7XHJcblx0ICBpZiAodGhpcy50b29sdGlwRWxlbWVudCkge1xyXG5cdFx0dGhpcy50b29sdGlwRWxlbWVudC5jbGFzc0xpc3QucmVtb3ZlKFwic2hvd1wiKTtcclxuXHQgIH1cclxuXHR9XHJcbiAgXHJcblx0aW5qZWN0U3R5bGVzKCkge1xyXG5cdCAgY29uc3Qgc3R5bGUgPSBkb2N1bWVudC5jcmVhdGVFbGVtZW50KFwic3R5bGVcIik7XHJcblx0ICBzdHlsZS5pZCA9IFwiZWZmb3J0LWNvdW50ZXItc3R5bGVzXCI7XHJcblx0ICBzdHlsZS50ZXh0Q29udGVudCA9IGBcclxuXHRcdFx0ICAvKiBFZmZvcnQgQ291bnRlciBQbHVnaW4gU3R5bGVzICovXHJcblx0XHRcdCAgXHJcblx0XHRcdCAgLnN0YXR1cy1iYXItZW50cmllcyB7XHJcblx0XHRcdFx0ICBkaXNwbGF5OiBmbGV4O1xyXG5cdFx0XHRcdCAgZmxleC1kaXJlY3Rpb246IGNvbHVtbjtcclxuXHRcdFx0XHQgIGdhcDogMXJlbTtcclxuXHRcdFx0XHQgIG1hcmdpbi10b3A6IDFyZW07XHJcblx0XHRcdCAgfVxyXG5cdFx0XHQgIFxyXG5cdFx0XHQgIC5zdGF0dXMtYmFyLWVudHJ5IHtcclxuXHRcdFx0XHQgIGJvcmRlcjogMXB4IHNvbGlkIHZhcigtLWJhY2tncm91bmQtbW9kaWZpZXItYm9yZGVyKTtcclxuXHRcdFx0XHQgIGJvcmRlci1yYWRpdXM6IDRweDtcclxuXHRcdFx0XHQgIHBhZGRpbmc6IDFyZW07XHJcblx0XHRcdFx0ICBiYWNrZ3JvdW5kLWNvbG9yOiB2YXIoLS1iYWNrZ3JvdW5kLXNlY29uZGFyeSk7XHJcblx0XHRcdCAgfVxyXG5cdFx0XHQgIFxyXG5cdFx0XHQgIC5zdGF0dXMtYmFyLWVudHJ5IC5zZXR0aW5nLWl0ZW0ge1xyXG5cdFx0XHRcdCAgYm9yZGVyLXRvcDogbm9uZTtcclxuXHRcdFx0XHQgIHBhZGRpbmc6IDAuNXJlbSAwO1xyXG5cdFx0XHQgIH1cclxuXHRcdFx0ICBcclxuXHRcdFx0ICAuc3RhdHVzLWJhci1lbnRyeSAuc2V0dGluZy1pdGVtLWluZm8ge1xyXG5cdFx0XHRcdCAgZGlzcGxheTogbm9uZTtcclxuXHRcdFx0ICB9XHJcblx0XHRcdCAgXHJcblx0XHRcdCAgLnN0YXR1cy1iYXItZW50cnkgLnNldHRpbmctaXRlbS1jb250cm9sIHtcclxuXHRcdFx0XHQgIGZsZXg6IDE7XHJcblx0XHRcdCAgfVxyXG5cdFx0XHQgIFxyXG5cdFx0XHQgIC5zdGF0dXMtYmFyLWVudHJ5LXJvdyB7XHJcblx0XHRcdFx0ICBkaXNwbGF5OiBncmlkO1xyXG5cdFx0XHRcdCAgZ3JpZC10ZW1wbGF0ZS1jb2x1bW5zOiBhdXRvIDFmciAxZnIgMWZyIDFmciBhdXRvIGF1dG87XHJcblx0XHRcdFx0ICBnYXA6IDAuNXJlbTtcclxuXHRcdFx0XHQgIGFsaWduLWl0ZW1zOiBjZW50ZXI7XHJcblx0XHRcdFx0ICBwYWRkaW5nOiAwLjc1cmVtO1xyXG5cdFx0XHRcdCAgYm9yZGVyOiAxcHggc29saWQgdmFyKC0tYmFja2dyb3VuZC1tb2RpZmllci1ib3JkZXIpO1xyXG5cdFx0XHRcdCAgYm9yZGVyLXJhZGl1czogNHB4O1xyXG5cdFx0XHRcdCAgYmFja2dyb3VuZC1jb2xvcjogdmFyKC0tYmFja2dyb3VuZC1zZWNvbmRhcnkpO1xyXG5cdFx0XHRcdCAgbWFyZ2luLWJvdHRvbTogMC41cmVtO1xyXG5cdFx0XHRcdCAgdHJhbnNpdGlvbjogdHJhbnNmb3JtIDAuMnMsIGJveC1zaGFkb3cgMC4ycztcclxuXHRcdFx0ICB9XHJcblx0XHRcdCAgXHJcblx0XHRcdCAgLnN0YXR1cy1iYXItZW50cnktcm93LmRyYWdnaW5nIHtcclxuXHRcdFx0XHQgIG9wYWNpdHk6IDAuNTtcclxuXHRcdFx0XHQgIHRyYW5zZm9ybTogc2NhbGUoMS4wMik7XHJcblx0XHRcdFx0ICBib3gtc2hhZG93OiAwIDRweCAxMnB4IHJnYmEoMCwgMCwgMCwgMC4zKTtcclxuXHRcdFx0ICB9XHJcblx0XHRcdCAgXHJcblx0XHRcdCAgLnN0YXR1cy1iYXItZW50cnktcm93LmRyYWctb3ZlciB7XHJcblx0XHRcdFx0ICBib3JkZXItY29sb3I6IHZhcigtLWludGVyYWN0aXZlLWFjY2VudCk7XHJcblx0XHRcdFx0ICBib3JkZXItc3R5bGU6IGRhc2hlZDtcclxuXHRcdFx0ICB9XHJcblx0XHRcdCAgXHJcblx0XHRcdCAgLnN0YXR1cy1iYXItZW50cnktcm93IGxhYmVsIHtcclxuXHRcdFx0XHQgIGZvbnQtc2l6ZTogMTFweDtcclxuXHRcdFx0XHQgIGNvbG9yOiB2YXIoLS10ZXh0LW11dGVkKTtcclxuXHRcdFx0XHQgIG1hcmdpbi1ib3R0b206IDJweDtcclxuXHRcdFx0XHQgIGRpc3BsYXk6IGJsb2NrO1xyXG5cdFx0XHQgIH1cclxuXHRcdFx0ICBcclxuXHRcdFx0ICAuc3RhdHVzLWJhci1lbnRyeS1yb3cgLmZpZWxkLWRpc2FibGVkIHtcclxuXHRcdFx0XHQgIG9wYWNpdHk6IDAuNDtcclxuXHRcdFx0XHQgIHBvaW50ZXItZXZlbnRzOiBub25lO1xyXG5cdFx0XHQgIH1cclxuXHRcdFx0ICBcclxuXHRcdFx0ICAuc3RhdHVzLWJhci1lbnRyeS1yb3cgLmRyYWctaGFuZGxlIHtcclxuXHRcdFx0XHQgIGN1cnNvcjogZ3JhYjtcclxuXHRcdFx0XHQgIG9wYWNpdHk6IDAuNTtcclxuXHRcdFx0XHQgIGZvbnQtc2l6ZTogMTZweDtcclxuXHRcdFx0XHQgIHVzZXItc2VsZWN0OiBub25lO1xyXG5cdFx0XHRcdCAgcGFkZGluZzogNHB4O1xyXG5cdFx0XHQgIH1cclxuXHRcdFx0ICBcclxuXHRcdFx0ICAuc3RhdHVzLWJhci1lbnRyeS1yb3cgLmRyYWctaGFuZGxlOmhvdmVyIHtcclxuXHRcdFx0XHQgIG9wYWNpdHk6IDE7XHJcblx0XHRcdCAgfVxyXG5cdFx0XHQgIFxyXG5cdFx0XHQgIC5zdGF0dXMtYmFyLWVudHJ5LXJvdyAuZHJhZy1oYW5kbGU6YWN0aXZlIHtcclxuXHRcdFx0XHQgIGN1cnNvcjogZ3JhYmJpbmc7XHJcblx0XHRcdCAgfVxyXG5cdFx0XHQgIFxyXG5cdFx0XHQgIC5zdGF0dXMtYmFyLWVudHJ5LXJvdyBpbnB1dFt0eXBlPVwidGV4dFwiXSxcclxuXHRcdFx0ICAuc3RhdHVzLWJhci1lbnRyeS1yb3cgc2VsZWN0IHtcclxuXHRcdFx0XHQgIHdpZHRoOiAxMDAlO1xyXG5cdFx0XHQgIH1cclxuXHRcdFx0ICBcclxuXHRcdFx0ICAuc3RhdHVzLWJhci1lbnRyeS1yb3cgLmRlbGV0ZS1idG4ge1xyXG5cdFx0XHRcdCAgcGFkZGluZzogNHB4IDhweDtcclxuXHRcdFx0XHQgIGZvbnQtc2l6ZTogMTJweDtcclxuXHRcdFx0ICB9XHJcblx0XHRcdCAgXHJcblx0XHRcdCAgLnN0YXR1cy1iYXItZW50cnkgaHIge1xyXG5cdFx0XHRcdCAgbWFyZ2luLXRvcDogMXJlbTtcclxuXHRcdFx0XHQgIGJvcmRlcjogbm9uZTtcclxuXHRcdFx0XHQgIGJvcmRlci10b3A6IDFweCBzb2xpZCB2YXIoLS1iYWNrZ3JvdW5kLW1vZGlmaWVyLWJvcmRlcik7XHJcblx0XHRcdCAgfVxyXG5cdFx0XHQgIFxyXG5cdFx0XHQgIC8qIFN0YXR1cyBiYXIgaXRlbSBzdHlsaW5nIC0gYWxpZ24gYWxsIHRleHQgdG8gc2FtZSBiYXNlbGluZSAqL1xyXG5cdFx0XHQgIC5lZmZvcnQtY291bnRlci1zdGF0dXMtaXRlbSB7XHJcblx0XHRcdFx0ICBkaXNwbGF5OiBpbmxpbmUtZmxleCAhaW1wb3J0YW50O1xyXG5cdFx0XHRcdCAgYWxpZ24taXRlbXM6IGJhc2VsaW5lICFpbXBvcnRhbnQ7XHJcblx0XHRcdFx0ICB3aGl0ZS1zcGFjZTogcHJlICFpbXBvcnRhbnQ7XHJcblx0XHRcdCAgfVxyXG5cdFx0XHQgIFxyXG5cdFx0XHQgIC5lZmZvcnQtY291bnRlci1zdGF0dXMtaXRlbSBzcGFuIHtcclxuXHRcdFx0XHQgIGRpc3BsYXk6IGlubGluZSAhaW1wb3J0YW50O1xyXG5cdFx0XHRcdCAgdmVydGljYWwtYWxpZ246IGJhc2VsaW5lICFpbXBvcnRhbnQ7XHJcblx0XHRcdFx0ICB3aGl0ZS1zcGFjZTogcHJlICFpbXBvcnRhbnQ7XHJcblx0XHRcdCAgfVxyXG5cdFx0XHQgIFxyXG5cdFx0XHQgIC8qIEFjdGl2ZSBpbmRpY2F0b3IgKi9cclxuXHRcdFx0ICAuZWZmb3J0LWNvdW50ZXItaW5kaWNhdG9yIHtcclxuXHRcdFx0XHQgIGRpc3BsYXk6IGlubGluZS1mbGV4ICFpbXBvcnRhbnQ7XHJcblx0XHRcdFx0ICBhbGlnbi1pdGVtczogYmFzZWxpbmUgIWltcG9ydGFudDtcclxuXHRcdFx0ICB9XHJcblx0XHRcdCAgXHJcblx0XHRcdCAgLyogQ3VzdG9tIHRvb2x0aXAgKi9cclxuXHRcdFx0ICAuZWZmb3J0LWNvdW50ZXItdG9vbHRpcCB7XHJcblx0XHRcdFx0ICBwb3NpdGlvbjogZml4ZWQ7XHJcblx0XHRcdFx0ICBiYWNrZ3JvdW5kLWNvbG9yOiB2YXIoLS1iYWNrZ3JvdW5kLXNlY29uZGFyeSk7XHJcblx0XHRcdFx0ICBib3JkZXI6IDFweCBzb2xpZCB2YXIoLS1iYWNrZ3JvdW5kLW1vZGlmaWVyLWJvcmRlcik7XHJcblx0XHRcdFx0ICBib3JkZXItcmFkaXVzOiA2cHg7XHJcblx0XHRcdFx0ICBwYWRkaW5nOiA4cHggMTJweDtcclxuXHRcdFx0XHQgIGZvbnQtc2l6ZTogMTJweDtcclxuXHRcdFx0XHQgIGxpbmUtaGVpZ2h0OiAxLjU7XHJcblx0XHRcdFx0ICB3aGl0ZS1zcGFjZTogcHJlLWxpbmU7XHJcblx0XHRcdFx0ICB6LWluZGV4OiAxMDAwO1xyXG5cdFx0XHRcdCAgcG9pbnRlci1ldmVudHM6IG5vbmU7XHJcblx0XHRcdFx0ICBib3gtc2hhZG93OiAwIDJweCA4cHggcmdiYSgwLCAwLCAwLCAwLjE1KTtcclxuXHRcdFx0XHQgIG9wYWNpdHk6IDA7XHJcblx0XHRcdFx0ICB0cmFuc2l0aW9uOiBvcGFjaXR5IDAuMnM7XHJcblx0XHRcdCAgfVxyXG5cdFx0XHQgIFxyXG5cdFx0XHQgIC5lZmZvcnQtY291bnRlci10b29sdGlwLnNob3cge1xyXG5cdFx0XHRcdCAgb3BhY2l0eTogMTtcclxuXHRcdFx0ICB9XHJcblx0XHRcdCAgXHJcblx0XHRcdCAgLmVmZm9ydC1jb3VudGVyLXRvb2x0aXA6OmFmdGVyIHtcclxuXHRcdFx0XHQgIGNvbnRlbnQ6ICcnO1xyXG5cdFx0XHRcdCAgcG9zaXRpb246IGFic29sdXRlO1xyXG5cdFx0XHRcdCAgYm90dG9tOiAtNnB4O1xyXG5cdFx0XHRcdCAgbGVmdDogNTAlO1xyXG5cdFx0XHRcdCAgdHJhbnNmb3JtOiB0cmFuc2xhdGVYKC01MCUpO1xyXG5cdFx0XHRcdCAgd2lkdGg6IDA7XHJcblx0XHRcdFx0ICBoZWlnaHQ6IDA7XHJcblx0XHRcdFx0ICBib3JkZXItbGVmdDogNnB4IHNvbGlkIHRyYW5zcGFyZW50O1xyXG5cdFx0XHRcdCAgYm9yZGVyLXJpZ2h0OiA2cHggc29saWQgdHJhbnNwYXJlbnQ7XHJcblx0XHRcdFx0ICBib3JkZXItdG9wOiA2cHggc29saWQgdmFyKC0tYmFja2dyb3VuZC1zZWNvbmRhcnkpO1xyXG5cdFx0XHQgIH1cclxuXHRcdFx0ICBcclxuXHRcdFx0ICAuZWZmb3J0LWNvdW50ZXItdG9vbHRpcDo6YmVmb3JlIHtcclxuXHRcdFx0XHQgIGNvbnRlbnQ6ICcnO1xyXG5cdFx0XHRcdCAgcG9zaXRpb246IGFic29sdXRlO1xyXG5cdFx0XHRcdCAgYm90dG9tOiAtN3B4O1xyXG5cdFx0XHRcdCAgbGVmdDogNTAlO1xyXG5cdFx0XHRcdCAgdHJhbnNmb3JtOiB0cmFuc2xhdGVYKC01MCUpO1xyXG5cdFx0XHRcdCAgd2lkdGg6IDA7XHJcblx0XHRcdFx0ICBoZWlnaHQ6IDA7XHJcblx0XHRcdFx0ICBib3JkZXItbGVmdDogN3B4IHNvbGlkIHRyYW5zcGFyZW50O1xyXG5cdFx0XHRcdCAgYm9yZGVyLXJpZ2h0OiA3cHggc29saWQgdHJhbnNwYXJlbnQ7XHJcblx0XHRcdFx0ICBib3JkZXItdG9wOiA3cHggc29saWQgdmFyKC0tYmFja2dyb3VuZC1tb2RpZmllci1ib3JkZXIpO1xyXG5cdFx0XHQgIH1cclxuXHRcdCAgYDtcclxuXHQgIGRvY3VtZW50LmhlYWQuYXBwZW5kQ2hpbGQoc3R5bGUpO1xyXG5cdH1cclxuICBcclxuXHRoYW5kbGVFZGl0b3JDaGFuZ2UoZWRpdG9yOiBFZGl0b3IsIHZpZXc6IE1hcmtkb3duVmlldykge1xyXG5cdCAgY29uc3QgZmlsZVBhdGggPSB2aWV3LmZpbGU/LnBhdGggfHwgXCJ1bmtub3duXCI7XHJcblx0ICBjb25zdCBjb250ZW50ID0gZWRpdG9yLmdldFZhbHVlKCk7XHJcblx0ICBjb25zdCB3b3JkQ291bnQgPSB0aGlzLmNvdW50V29yZHMoY29udGVudCk7XHJcbiAgXHJcblx0ICAvLyBHZXQgbGFzdCBjb250ZW50IGZvciB0aGlzIGZpbGVcclxuXHQgIGNvbnN0IGxhc3RDb250ZW50ID0gdGhpcy5sYXN0Q29udGVudE1hcC5nZXQoZmlsZVBhdGgpIHx8IFwiXCI7XHJcblx0ICBjb25zdCBsYXN0V29yZENvdW50ID0gdGhpcy5jb3VudFdvcmRzKGxhc3RDb250ZW50KTtcclxuICBcclxuXHQgIC8vIENoZWNrIGlmIHRoaXMgaXMgYSBwYXN0ZSBldmVudCAtIGlmIHNvLCBpZ25vcmUgdGhlIHdvcmQgY291bnQgY2hhbmdlXHJcblx0ICBpZiAodGhpcy5pc1Bhc3RlRXZlbnQpIHtcclxuXHRcdC8vIFVwZGF0ZSB0aGUgc3RvcmVkIGNvbnRlbnQgYnV0IGRvbid0IGNvdW50IHRoZSB3b3Jkc1xyXG5cdFx0dGhpcy5sYXN0Q29udGVudE1hcC5zZXQoZmlsZVBhdGgsIGNvbnRlbnQpO1xyXG5cdFx0dGhpcy5pbnZhbGlkYXRlTm90ZUNhY2hlKGZpbGVQYXRoKTtcclxuXHRcdHRoaXMuaW52YWxpZGF0ZVZhdWx0Q2FjaGUoKTtcclxuXHRcdHJldHVybjtcclxuXHQgIH1cclxuICBcclxuXHQgIC8vIEFkZGl0aW9uYWwgaGV1cmlzdGljOiBpZiB3b3JkIGNvdW50IGp1bXBzIGJ5IG1vcmUgdGhhbiAxMCB3b3JkcyBpbiBhXHJcblx0ICAvLyBzaW5nbGUgY2hhbmdlLCBpdCdzIGxpa2VseSBhIHBhc3RlICh0eXBpbmcgcmFyZWx5IGFkZHMgMTArIHdvcmRzIGF0IG9uY2UpXHJcblx0ICBjb25zdCBkaWZmID0gd29yZENvdW50IC0gbGFzdFdvcmRDb3VudDtcclxuXHQgIGlmIChkaWZmID4gMTApIHtcclxuXHRcdC8vIExpa2VseSBhIHBhc3RlLCBpZ25vcmVcclxuXHRcdHRoaXMubGFzdENvbnRlbnRNYXAuc2V0KGZpbGVQYXRoLCBjb250ZW50KTtcclxuXHRcdHRoaXMuaW52YWxpZGF0ZU5vdGVDYWNoZShmaWxlUGF0aCk7XHJcblx0XHR0aGlzLmludmFsaWRhdGVWYXVsdENhY2hlKCk7XHJcblx0XHRyZXR1cm47XHJcblx0ICB9XHJcbiAgXHJcblx0ICAvLyBPbmx5IGNvdW50IHBvc2l0aXZlIGRpZmZzICh0eXBpbmcsIG5vdCBkZWxldGluZylcclxuXHQgIGlmICh3b3JkQ291bnQgPiBsYXN0V29yZENvdW50KSB7XHJcblx0XHR0aGlzLm1lbW9yeVdvcmRDb3VudCArPSBkaWZmO1xyXG5cdFx0dGhpcy5pbnZhbGlkYXRlQ2FjaGUoKTtcclxuXHRcdHRoaXMudXBkYXRlU3RhdHVzQmFyKCk7XHJcblx0ICB9XHJcbiAgXHJcblx0ICAvLyBTdG9yZSBjdXJyZW50IGNvbnRlbnQgZm9yIHRoaXMgZmlsZVxyXG5cdCAgdGhpcy5sYXN0Q29udGVudE1hcC5zZXQoZmlsZVBhdGgsIGNvbnRlbnQpO1xyXG4gIFxyXG5cdCAgLy8gSW52YWxpZGF0ZSBjYWNoZXMgZm9yIG5vdGUgYW5kIHZhdWx0IGNhbGN1bGF0aW9uc1xyXG5cdCAgdGhpcy5pbnZhbGlkYXRlTm90ZUNhY2hlKGZpbGVQYXRoKTtcclxuXHQgIHRoaXMuaW52YWxpZGF0ZVZhdWx0Q2FjaGUoKTtcclxuXHR9XHJcbiAgXHJcblx0aGFuZGxlU2VsZWN0aW9uQ2hhbmdlKGVkaXRvcjogRWRpdG9yLCB2aWV3OiBNYXJrZG93blZpZXcpIHtcclxuXHQgIGNvbnN0IHNlbGVjdGlvbiA9IGVkaXRvci5nZXRTZWxlY3Rpb24oKTtcclxuICBcclxuXHQgIGlmIChzZWxlY3Rpb24gJiYgc2VsZWN0aW9uLmxlbmd0aCA+IDApIHtcclxuXHRcdC8vIFRleHQgaXMgc2VsZWN0ZWQgLSBjb3VudCB3b3JkcyBpbiBzZWxlY3Rpb25cclxuXHRcdGNvbnN0IHdvcmRDb3VudCA9IHRoaXMuY291bnRXb3JkcyhzZWxlY3Rpb24pO1xyXG5cdFx0aWYgKHRoaXMuc2VsZWN0ZWRUZXh0V29yZENvdW50ICE9PSB3b3JkQ291bnQpIHtcclxuXHRcdCAgdGhpcy5zZWxlY3RlZFRleHRXb3JkQ291bnQgPSB3b3JkQ291bnQ7XHJcblx0XHQgIHRoaXMudXBkYXRlU3RhdHVzQmFyKCk7XHJcblx0XHR9XHJcblx0ICB9IGVsc2Uge1xyXG5cdFx0Ly8gTm8gc2VsZWN0aW9uIC0gY2xlYXIgc2VsZWN0ZWQgdGV4dCBjb3VudFxyXG5cdFx0aWYgKHRoaXMuc2VsZWN0ZWRUZXh0V29yZENvdW50ICE9PSBudWxsKSB7XHJcblx0XHQgIHRoaXMuc2VsZWN0ZWRUZXh0V29yZENvdW50ID0gbnVsbDtcclxuXHRcdCAgdGhpcy51cGRhdGVTdGF0dXNCYXIoKTtcclxuXHRcdH1cclxuXHQgIH1cclxuXHR9XHJcbiAgXHJcblx0Y291bnRXb3Jkcyh0ZXh0OiBzdHJpbmcpOiBudW1iZXIge1xuXHQgIHJldHVybiBjb3VudFdvcmRzSW5UZXh0KHRleHQpO1xuXHR9XG4gIFxyXG5cdGFzeW5jIGxvYWREYXRhYmFzZSgpIHtcclxuXHQgIHRyeSB7XHJcblx0XHRjb25zdCBhZGFwdGVyID0gdGhpcy5hcHAudmF1bHQuYWRhcHRlcjtcclxuXHRcdGNvbnN0IHBhdGggPSBgJHt0aGlzLm1hbmlmZXN0LmRpcn0vZGF0YWJhc2UuanNvbmA7XHJcbiAgXHJcblx0XHRpZiAoYXdhaXQgYWRhcHRlci5leGlzdHMocGF0aCkpIHtcclxuXHRcdCAgY29uc3QgZGF0YSA9IGF3YWl0IGFkYXB0ZXIucmVhZChwYXRoKTtcclxuXHRcdCAgdGhpcy5kYXRhYmFzZSA9IEpTT04ucGFyc2UoZGF0YSk7XHJcblx0XHR9IGVsc2Uge1xyXG5cdFx0ICB0aGlzLmRhdGFiYXNlID0ge307XHJcblx0XHR9XHJcblx0ICB9IGNhdGNoIChlcnJvcikge1xyXG5cdFx0Y29uc29sZS5lcnJvcihcIkZhaWxlZCB0byBsb2FkIGRhdGFiYXNlOlwiLCBlcnJvcik7XHJcblx0XHRuZXcgTm90aWNlKFwiRmFpbGVkIHRvIGxvYWQgd29yZCBjb3VudCBkYXRhYmFzZVwiKTtcclxuXHQgIH1cclxuXHR9XHJcbiAgXHJcblx0YXN5bmMgZmx1c2hUb0RhdGFiYXNlKCkge1xyXG5cdCAgaWYgKHRoaXMubWVtb3J5V29yZENvdW50ID09PSAwKSByZXR1cm47XHJcbiAgXHJcblx0ICB0cnkge1xyXG5cdFx0Y29uc3QgdG9kYXkgPSB0aGlzLmdldERhdGVTdHJpbmcobmV3IERhdGUoKSk7XHJcblx0XHRjb25zdCBkdXJhdGlvbiA9IE1hdGguZmxvb3IoKERhdGUubm93KCkgLSB0aGlzLnNlc3Npb25TdGFydFRpbWUpIC8gMTAwMCk7XHJcbiAgXHJcblx0XHRpZiAoIXRoaXMuZGF0YWJhc2VbdG9kYXldKSB7XHJcblx0XHQgIHRoaXMuZGF0YWJhc2VbdG9kYXldID0gW107XHJcblx0XHR9XHJcbiAgXHJcblx0XHRjb25zdCBzZXNzaW9uRGF0YTogU2Vzc2lvbkRhdGEgPSB7XHJcblx0XHQgIHNjaGVtYVZlcnNpb246IDEsXHJcblx0XHQgIHNlc3Npb246IHRoaXMuY3VycmVudFNlc3Npb24sXHJcblx0XHQgIHN0YXJ0OiBuZXcgRGF0ZSh0aGlzLnNlc3Npb25TdGFydFRpbWUpLnRvSVNPU3RyaW5nKCksXHJcblx0XHQgIHR5cGU6IFwiY291bnRcIixcclxuXHRcdCAgbWV0cmljczoge1xyXG5cdFx0XHR3b3JkQ291bnQ6IHRoaXMubWVtb3J5V29yZENvdW50LFxyXG5cdFx0XHRkdXJhdGlvbjogZHVyYXRpb24sXHJcblx0XHQgIH0sXHJcblx0XHR9O1xyXG4gIFxyXG5cdFx0dGhpcy5kYXRhYmFzZVt0b2RheV0ucHVzaChzZXNzaW9uRGF0YSk7XHJcbiAgXHJcblx0XHRjb25zdCBhZGFwdGVyID0gdGhpcy5hcHAudmF1bHQuYWRhcHRlcjtcclxuXHRcdGNvbnN0IHBhdGggPSBgJHt0aGlzLm1hbmlmZXN0LmRpcn0vZGF0YWJhc2UuanNvbmA7XHJcblx0XHRhd2FpdCBhZGFwdGVyLndyaXRlKHBhdGgsIEpTT04uc3RyaW5naWZ5KHRoaXMuZGF0YWJhc2UsIG51bGwsIDIpKTtcclxuICBcclxuXHRcdHRoaXMubGFzdEZsdXNoU3VjY2VzcyA9IHRydWU7XHJcblx0XHR0aGlzLmxhc3RGbHVzaFRpbWUgPSBEYXRlLm5vdygpO1xyXG5cdFx0dGhpcy5tZW1vcnlXb3JkQ291bnQgPSAwO1xyXG4gIFxyXG5cdFx0Ly8gU3RhcnQgbmV3IHNlc3Npb25cclxuXHRcdHRoaXMuY3VycmVudFNlc3Npb24gPSBnZW5lcmF0ZVVVSUQoKTtcclxuXHRcdHRoaXMuc2Vzc2lvblN0YXJ0VGltZSA9IERhdGUubm93KCk7XHJcbiAgXHJcblx0XHR0aGlzLmludmFsaWRhdGVDYWNoZSgpO1xyXG5cdFx0dGhpcy51cGRhdGVTdGF0dXNCYXIoKTtcclxuXHQgIH0gY2F0Y2ggKGVycm9yKSB7XHJcblx0XHRjb25zb2xlLmVycm9yKFwiRmFpbGVkIHRvIGZsdXNoIHRvIGRhdGFiYXNlOlwiLCBlcnJvcik7XHJcblx0XHR0aGlzLmxhc3RGbHVzaFN1Y2Nlc3MgPSBmYWxzZTtcclxuXHRcdHRoaXMudXBkYXRlQWN0aXZlSW5kaWNhdG9yKCk7XHJcblx0XHRuZXcgTm90aWNlKFwiRmFpbGVkIHRvIHNhdmUgd29yZCBjb3VudCBkYXRhXCIpO1xyXG5cdCAgfVxyXG5cdH1cclxuICBcclxuXHRjaGVja01pZG5pZ2h0KCkge1xyXG5cdCAgY29uc3Qgbm93ID0gbmV3IERhdGUoKTtcclxuXHQgIGNvbnN0IGxhc3RGbHVzaCA9IG5ldyBEYXRlKHRoaXMubGFzdEZsdXNoVGltZSk7XHJcbiAgXHJcblx0ICBpZiAobm93LmdldERhdGUoKSAhPT0gbGFzdEZsdXNoLmdldERhdGUoKSkge1xyXG5cdFx0dGhpcy5mbHVzaFRvRGF0YWJhc2UoKTtcclxuXHQgIH1cclxuXHR9XHJcbiAgXHJcblx0aW52YWxpZGF0ZUNhY2hlKCkge1xyXG5cdCAgdGhpcy5jb21wdXRlZENhY2hlLmNsZWFyKCk7XHJcblx0fVxyXG4gIFxyXG5cdGludmFsaWRhdGVOb3RlQ2FjaGUoZmlsZVBhdGg6IHN0cmluZykge1xyXG5cdCAgdGhpcy5ub3RlV29yZENvdW50Q2FjaGUuZGVsZXRlKGZpbGVQYXRoKTtcclxuXHQgIHRoaXMuaW52YWxpZGF0ZUNhY2hlKCk7XHJcblx0fVxyXG4gIFxyXG5cdGludmFsaWRhdGVWYXVsdENhY2hlKCkge1xyXG5cdCAgdGhpcy52YXVsdFdvcmRDb3VudENhY2hlID0gbnVsbDtcclxuXHQgIHRoaXMuaW52YWxpZGF0ZUNhY2hlKCk7XHJcblx0fVxyXG4gIFxyXG5cdGdldERhdGVTdHJpbmcoZGF0ZTogRGF0ZSk6IHN0cmluZyB7XHJcblx0ICByZXR1cm4gZGF0ZS50b0lTT1N0cmluZygpLnNwbGl0KFwiVFwiKVswXTtcclxuXHR9XHJcbiAgXHJcblx0c2V0dXBTdGF0dXNCYXIoKSB7XHJcblx0ICAvLyBDbGVhciBleGlzdGluZyBlbGVtZW50cyAtIHByb3Blcmx5IHJlbW92ZSBmcm9tIERPTVxyXG5cdCAgdGhpcy5zdGF0dXNCYXJFbGVtZW50cy5mb3JFYWNoKChlbCkgPT4ge1xyXG5cdFx0aWYgKGVsICYmIGVsLnBhcmVudE5vZGUpIHtcclxuXHRcdCAgZWwucGFyZW50Tm9kZS5yZW1vdmVDaGlsZChlbCk7XHJcblx0XHR9XHJcblx0ICB9KTtcclxuXHQgIHRoaXMuc3RhdHVzQmFyRWxlbWVudHMuY2xlYXIoKTtcclxuICBcclxuXHQgIGlmICh0aGlzLmFjdGl2ZUluZGljYXRvciAmJiB0aGlzLmFjdGl2ZUluZGljYXRvci5wYXJlbnROb2RlKSB7XHJcblx0XHR0aGlzLmFjdGl2ZUluZGljYXRvci5wYXJlbnROb2RlLnJlbW92ZUNoaWxkKHRoaXMuYWN0aXZlSW5kaWNhdG9yKTtcclxuXHRcdHRoaXMuYWN0aXZlSW5kaWNhdG9yID0gbnVsbDtcclxuXHQgIH1cclxuICBcclxuXHQgIC8vIEFkZCBhY3RpdmUgaW5kaWNhdG9yXHJcblx0ICBpZiAodGhpcy5zZXR0aW5ncy5zaG93QWN0aXZlSW5kaWNhdG9yKSB7XHJcblx0XHR0aGlzLmFjdGl2ZUluZGljYXRvciA9IHRoaXMuYWRkU3RhdHVzQmFySXRlbSgpO1xyXG5cdFx0dGhpcy5hY3RpdmVJbmRpY2F0b3IuYWRkQ2xhc3MoXCJlZmZvcnQtY291bnRlci1pbmRpY2F0b3JcIik7XHJcblx0XHR0aGlzLmFjdGl2ZUluZGljYXRvci5zZXRBdHRyaWJ1dGUoXCJhcmlhLWxhYmVsXCIsIFwiV0MtSW5kaWNhdG9yXCIpO1xyXG5cdFx0dGhpcy51cGRhdGVBY3RpdmVJbmRpY2F0b3IoKTtcclxuXHQgIH1cclxuICBcclxuXHQgIC8vIEFkZCBzdGF0dXMgYmFyIGVudHJpZXNcclxuXHQgIGNvbnN0IHNvcnRlZEVudHJpZXMgPSBbLi4udGhpcy5zZXR0aW5ncy5zdGF0dXNCYXJFbnRyaWVzXS5zb3J0KFxyXG5cdFx0KGEsIGIpID0+IGEub3JkZXIgLSBiLm9yZGVyXHJcblx0ICApO1xyXG4gIFxyXG5cdCAgZm9yIChjb25zdCBlbnRyeSBvZiBzb3J0ZWRFbnRyaWVzKSB7XHJcblx0XHRjb25zdCBlbGVtZW50ID0gdGhpcy5hZGRTdGF0dXNCYXJJdGVtKCk7XHJcblx0XHRlbGVtZW50LmFkZENsYXNzKFwiZWZmb3J0LWNvdW50ZXItc3RhdHVzLWl0ZW1cIik7XHJcblx0XHQvLyBVc2UgdGhlIGVudHJ5IHRpdGxlIGZvciB0aGUgYXJpYS1sYWJlbFxyXG5cdFx0ZWxlbWVudC5zZXRBdHRyaWJ1dGUoXCJhcmlhLWxhYmVsXCIsIGBXQzogJHtlbnRyeS50aXRsZS50cmltKCl9YCk7XHJcblx0XHR0aGlzLnN0YXR1c0JhckVsZW1lbnRzLnNldChlbnRyeS5pZCwgZWxlbWVudCk7XHJcblx0XHR0aGlzLnVwZGF0ZVN0YXR1c0JhckVudHJ5KGVudHJ5LCBlbGVtZW50KTtcclxuXHQgIH1cclxuXHR9XHJcbiAgXHJcblx0dXBkYXRlQWN0aXZlSW5kaWNhdG9yKCkge1xyXG5cdCAgaWYgKCF0aGlzLmFjdGl2ZUluZGljYXRvcikgcmV0dXJuO1xyXG4gIFxyXG5cdCAgY29uc3QgY29sb3IgPSB0aGlzLmxhc3RGbHVzaFN1Y2Nlc3MgPyBcIiNhNjhmZjdcIiA6IFwiI2ZmNDQ0NFwiO1xyXG5cdCAgY29uc3QgZmx1c2hUaW1lID0gbmV3IERhdGUodGhpcy5sYXN0Rmx1c2hUaW1lKTtcclxuXHQgIGNvbnN0IGhvdXJzID0gU3RyaW5nKGZsdXNoVGltZS5nZXRIb3VycygpKS5wYWRTdGFydCgyLCBcIjBcIik7XHJcblx0ICBjb25zdCBtaW51dGVzID0gU3RyaW5nKGZsdXNoVGltZS5nZXRNaW51dGVzKCkpLnBhZFN0YXJ0KDIsIFwiMFwiKTtcclxuICBcclxuXHQgIHRoaXMuYWN0aXZlSW5kaWNhdG9yLmVtcHR5KCk7XHJcblx0ICBjb25zdCBpbmRpY2F0b3JTcGFuID0gdGhpcy5hY3RpdmVJbmRpY2F0b3IuY3JlYXRlU3BhbigpO1xyXG5cdCAgaW5kaWNhdG9yU3Bhbi50ZXh0Q29udGVudCA9IFwiXHUyNUNGXCI7XHJcblx0ICBpbmRpY2F0b3JTcGFuLnN0eWxlLmNvbG9yID0gY29sb3I7XHJcblx0ICBpbmRpY2F0b3JTcGFuLnN0eWxlLmZvbnRTaXplID0gYCR7dGhpcy5zZXR0aW5ncy5pbmRpY2F0b3JGb250U2l6ZX1weGA7XHJcbiAgXHJcblx0ICBjb25zdCB0b29sdGlwQ29udGVudCA9IGBGbHVzaGVkOiAke2hvdXJzfToke21pbnV0ZXN9YDtcclxuICBcclxuXHQgIC8vIFJlbW92ZSBvbGQgbGlzdGVuZXJzIGJ5IHVzaW5nIGEgc3RvcmVkIGhhbmRsZXIgcmVmZXJlbmNlXHJcblx0ICBjb25zdCBuZXdJbmRpY2F0b3IgPSB0aGlzLmFjdGl2ZUluZGljYXRvcjtcclxuXHQgIG5ld0luZGljYXRvci5vbm1vdXNlZW50ZXIgPSAoZTogTW91c2VFdmVudCkgPT4ge1xyXG5cdFx0dGhpcy5zaG93VG9vbHRpcChuZXdJbmRpY2F0b3IsIHRvb2x0aXBDb250ZW50LCBlKTtcclxuXHQgIH07XHJcblx0ICBuZXdJbmRpY2F0b3Iub25tb3VzZWxlYXZlID0gKCkgPT4ge1xyXG5cdFx0dGhpcy5oaWRlVG9vbHRpcCgpO1xyXG5cdCAgfTtcclxuXHR9XHJcbiAgXHJcblx0dXBkYXRlU3RhdHVzQmFyKCkge1xyXG5cdCAgdGhpcy51cGRhdGVBY3RpdmVJbmRpY2F0b3IoKTtcclxuICBcclxuXHQgIGZvciAoY29uc3QgZW50cnkgb2YgdGhpcy5zZXR0aW5ncy5zdGF0dXNCYXJFbnRyaWVzKSB7XHJcblx0XHRjb25zdCBlbGVtZW50ID0gdGhpcy5zdGF0dXNCYXJFbGVtZW50cy5nZXQoZW50cnkuaWQpO1xyXG5cdFx0aWYgKGVsZW1lbnQpIHtcclxuXHRcdCAgdGhpcy51cGRhdGVTdGF0dXNCYXJFbnRyeShlbnRyeSwgZWxlbWVudCk7XHJcblx0XHR9XHJcblx0ICB9XHJcblx0fVxyXG4gIFxyXG5cdC8vIEhlbHBlciB0byBwcmVzZXJ2ZSBzcGFjZXMgaW4gdGV4dCBieSB1c2luZyBpbm5lckhUTUwgd2l0aCAmbmJzcDtcclxuXHRwcmVzZXJ2ZVNwYWNlcyh0ZXh0OiBzdHJpbmcpOiBzdHJpbmcge1xyXG5cdCAgLy8gUmVwbGFjZSBsZWFkaW5nIHNwYWNlcyB3aXRoICZuYnNwOyBhbmQgcHJlc2VydmUgb3RoZXIgc3BhY2VzXHJcblx0ICByZXR1cm4gdGV4dC5yZXBsYWNlKC8gL2csIFwiXFx1MDBBMFwiKTsgLy8gVXNlIG5vbi1icmVha2luZyBzcGFjZSBjaGFyYWN0ZXJcclxuXHR9XHJcbiAgXHJcblx0dXBkYXRlU3RhdHVzQmFyRW50cnkoZW50cnk6IFN0YXR1c0JhckVudHJ5LCBlbGVtZW50OiBIVE1MRWxlbWVudCkge1xyXG5cdCAgLy8gRm9yIHZhdWx0IHR5cGUsIGhhbmRsZSBhc3luYyBjb21wdXRhdGlvblxyXG5cdCAgaWYgKGVudHJ5LmRpc3BsYXlUeXBlID09PSBcInZhdWx0XCIpIHtcclxuXHRcdHRoaXMudXBkYXRlVmF1bHRTdGF0dXNCYXJFbnRyeShlbnRyeSwgZWxlbWVudCk7XHJcblx0XHRyZXR1cm47XHJcblx0ICB9XHJcbiAgXHJcblx0ICBjb25zdCB2YWx1ZSA9IHRoaXMuY29tcHV0ZVZhbHVlKGVudHJ5KTtcclxuXHQgIGNvbnN0IGZvcm1hdHRlZCA9IHZhbHVlID09PSBudWxsID8gXCJub0RhdGFcIiA6IHRoaXMuZm9ybWF0TnVtYmVyKHZhbHVlKTtcclxuICBcclxuXHQgIGNvbnN0IGljb24gPSBlbnRyeS5pY29uID8gYCR7ZW50cnkuaWNvbn0gYCA6IFwiXCI7XHJcblx0ICBjb25zdCB0aXRsZSA9IHRoaXMucHJlc2VydmVTcGFjZXMoZW50cnkudGl0bGUpO1xyXG4gIFxyXG5cdCAgLy8gQ2xlYXIgZWxlbWVudCBhbmQgYnVpbGQgd2l0aCBzdHlsZWQgc3BhbnNcclxuXHQgIGVsZW1lbnQuZW1wdHkoKTtcclxuICBcclxuXHQgIGlmIChlbnRyeS50aXRsZUFmdGVyVmFsdWUpIHtcclxuXHRcdC8vIFZhbHVlIGNvbWVzIGJlZm9yZSB0aXRsZVxyXG5cdFx0aWYgKGljb24pIHtcclxuXHRcdCAgY29uc3QgaWNvblNwYW4gPSBlbGVtZW50LmNyZWF0ZVNwYW4oKTtcclxuXHRcdCAgaWNvblNwYW4udGV4dENvbnRlbnQgPSBpY29uO1xyXG5cdFx0ICBpY29uU3Bhbi5zdHlsZS5mb250U2l6ZSA9IGAke3RoaXMuc2V0dGluZ3MuZm9udFNpemV9cHhgO1xyXG5cdFx0fVxyXG5cdFx0Y29uc3QgdmFsdWVTcGFuID0gZWxlbWVudC5jcmVhdGVTcGFuKCk7XHJcblx0XHR2YWx1ZVNwYW4udGV4dENvbnRlbnQgPSBmb3JtYXR0ZWQ7XHJcblx0XHR2YWx1ZVNwYW4uc3R5bGUuZm9udFNpemUgPSBgJHt0aGlzLnNldHRpbmdzLmRhdGFGb250U2l6ZX1weGA7XHJcbiAgXHJcblx0XHRjb25zdCB0aXRsZVNwYW4gPSBlbGVtZW50LmNyZWF0ZVNwYW4oKTtcclxuXHRcdHRpdGxlU3Bhbi50ZXh0Q29udGVudCA9IHRpdGxlO1xyXG5cdFx0dGl0bGVTcGFuLnN0eWxlLmZvbnRTaXplID0gYCR7dGhpcy5zZXR0aW5ncy5mb250U2l6ZX1weGA7XHJcblx0ICB9IGVsc2Uge1xyXG5cdFx0Ly8gVGl0bGUgY29tZXMgYmVmb3JlIHZhbHVlIChkZWZhdWx0KVxyXG5cdFx0aWYgKGljb24pIHtcclxuXHRcdCAgY29uc3QgaWNvblNwYW4gPSBlbGVtZW50LmNyZWF0ZVNwYW4oKTtcclxuXHRcdCAgaWNvblNwYW4udGV4dENvbnRlbnQgPSBpY29uO1xyXG5cdFx0ICBpY29uU3Bhbi5zdHlsZS5mb250U2l6ZSA9IGAke3RoaXMuc2V0dGluZ3MuZm9udFNpemV9cHhgO1xyXG5cdFx0fVxyXG5cdFx0Y29uc3QgdGl0bGVTcGFuID0gZWxlbWVudC5jcmVhdGVTcGFuKCk7XHJcblx0XHR0aXRsZVNwYW4udGV4dENvbnRlbnQgPSB0aXRsZTtcclxuXHRcdHRpdGxlU3Bhbi5zdHlsZS5mb250U2l6ZSA9IGAke3RoaXMuc2V0dGluZ3MuZm9udFNpemV9cHhgO1xyXG4gIFxyXG5cdFx0Y29uc3QgdmFsdWVTcGFuID0gZWxlbWVudC5jcmVhdGVTcGFuKCk7XHJcblx0XHR2YWx1ZVNwYW4udGV4dENvbnRlbnQgPSBmb3JtYXR0ZWQ7XHJcblx0XHR2YWx1ZVNwYW4uc3R5bGUuZm9udFNpemUgPSBgJHt0aGlzLnNldHRpbmdzLmRhdGFGb250U2l6ZX1weGA7XHJcblx0ICB9XHJcbiAgXHJcblx0ICBlbGVtZW50LnN0eWxlLmNvbG9yID0gdGhpcy5zZXR0aW5ncy5mb250Q29sb3I7XHJcblx0ICBlbGVtZW50LnN0eWxlLmJhY2tncm91bmRDb2xvciA9IHRoaXMuc2V0dGluZ3MuYmFja2dyb3VuZENvbG9yO1xyXG4gIFxyXG5cdCAgLy8gQWRkIGN1c3RvbSB0b29sdGlwXHJcblx0ICBjb25zdCB0b29sdGlwQ29udGVudCA9IHRoaXMuZ2VuZXJhdGVUb29sdGlwKGVudHJ5LCB2YWx1ZSk7XHJcbiAgXHJcblx0ICAvLyBVc2UgZGlyZWN0IGV2ZW50IGhhbmRsZXIgYXNzaWdubWVudCAoY2xlYW5lciB0aGFuIGNsb25pbmcpXHJcblx0ICBlbGVtZW50Lm9ubW91c2VlbnRlciA9IChlOiBNb3VzZUV2ZW50KSA9PiB7XHJcblx0XHR0aGlzLnNob3dUb29sdGlwKGVsZW1lbnQsIHRvb2x0aXBDb250ZW50LCBlKTtcclxuXHQgIH07XHJcblx0ICBlbGVtZW50Lm9ubW91c2VsZWF2ZSA9ICgpID0+IHtcclxuXHRcdHRoaXMuaGlkZVRvb2x0aXAoKTtcclxuXHQgIH07XHJcblx0fVxyXG4gIFxyXG5cdGFzeW5jIHVwZGF0ZVZhdWx0U3RhdHVzQmFyRW50cnkoZW50cnk6IFN0YXR1c0JhckVudHJ5LCBlbGVtZW50OiBIVE1MRWxlbWVudCkge1xyXG5cdCAgY29uc3QgaWNvbiA9IGVudHJ5Lmljb24gPyBgJHtlbnRyeS5pY29ufSBgIDogXCJcIjtcclxuXHQgIGNvbnN0IHRpdGxlID0gdGhpcy5wcmVzZXJ2ZVNwYWNlcyhlbnRyeS50aXRsZSk7XHJcbiAgXHJcblx0ICAvLyBTaG93IGxvYWRpbmcgc3RhdGVcclxuXHQgIGVsZW1lbnQuZW1wdHkoKTtcclxuICBcclxuXHQgIGlmIChlbnRyeS50aXRsZUFmdGVyVmFsdWUpIHtcclxuXHRcdGlmIChpY29uKSB7XHJcblx0XHQgIGNvbnN0IGljb25TcGFuID0gZWxlbWVudC5jcmVhdGVTcGFuKCk7XHJcblx0XHQgIGljb25TcGFuLnRleHRDb250ZW50ID0gaWNvbjtcclxuXHRcdCAgaWNvblNwYW4uc3R5bGUuZm9udFNpemUgPSBgJHt0aGlzLnNldHRpbmdzLmZvbnRTaXplfXB4YDtcclxuXHRcdH1cclxuXHRcdGNvbnN0IGxvYWRpbmdTcGFuID0gZWxlbWVudC5jcmVhdGVTcGFuKCk7XHJcblx0XHRsb2FkaW5nU3Bhbi50ZXh0Q29udGVudCA9IFwiLi4uXCI7XHJcblx0XHRsb2FkaW5nU3Bhbi5zdHlsZS5mb250U2l6ZSA9IGAke3RoaXMuc2V0dGluZ3MuZGF0YUZvbnRTaXplfXB4YDtcclxuICBcclxuXHRcdGNvbnN0IHRpdGxlU3BhbiA9IGVsZW1lbnQuY3JlYXRlU3BhbigpO1xyXG5cdFx0dGl0bGVTcGFuLnRleHRDb250ZW50ID0gdGl0bGU7XHJcblx0XHR0aXRsZVNwYW4uc3R5bGUuZm9udFNpemUgPSBgJHt0aGlzLnNldHRpbmdzLmZvbnRTaXplfXB4YDtcclxuXHQgIH0gZWxzZSB7XHJcblx0XHRpZiAoaWNvbikge1xyXG5cdFx0ICBjb25zdCBpY29uU3BhbiA9IGVsZW1lbnQuY3JlYXRlU3BhbigpO1xyXG5cdFx0ICBpY29uU3Bhbi50ZXh0Q29udGVudCA9IGljb247XHJcblx0XHQgIGljb25TcGFuLnN0eWxlLmZvbnRTaXplID0gYCR7dGhpcy5zZXR0aW5ncy5mb250U2l6ZX1weGA7XHJcblx0XHR9XHJcblx0XHRjb25zdCB0aXRsZVNwYW4gPSBlbGVtZW50LmNyZWF0ZVNwYW4oKTtcclxuXHRcdHRpdGxlU3Bhbi50ZXh0Q29udGVudCA9IHRpdGxlO1xyXG5cdFx0dGl0bGVTcGFuLnN0eWxlLmZvbnRTaXplID0gYCR7dGhpcy5zZXR0aW5ncy5mb250U2l6ZX1weGA7XHJcbiAgXHJcblx0XHRjb25zdCBsb2FkaW5nU3BhbiA9IGVsZW1lbnQuY3JlYXRlU3BhbigpO1xyXG5cdFx0bG9hZGluZ1NwYW4udGV4dENvbnRlbnQgPSBcIi4uLlwiO1xyXG5cdFx0bG9hZGluZ1NwYW4uc3R5bGUuZm9udFNpemUgPSBgJHt0aGlzLnNldHRpbmdzLmRhdGFGb250U2l6ZX1weGA7XHJcblx0ICB9XHJcbiAgXHJcblx0ICBlbGVtZW50LnN0eWxlLmNvbG9yID0gdGhpcy5zZXR0aW5ncy5mb250Q29sb3I7XHJcblx0ICBlbGVtZW50LnN0eWxlLmJhY2tncm91bmRDb2xvciA9IHRoaXMuc2V0dGluZ3MuYmFja2dyb3VuZENvbG9yO1xyXG4gIFxyXG5cdCAgLy8gQ29tcHV0ZSB2YXVsdCB3b3JkIGNvdW50IGFzeW5jaHJvbm91c2x5XHJcblx0ICBjb25zdCB2YWx1ZSA9IGF3YWl0IHRoaXMuY29tcHV0ZVZhdWx0V29yZENvdW50KCk7XHJcblx0ICBjb25zdCBmb3JtYXR0ZWQgPSB0aGlzLmZvcm1hdE51bWJlcih2YWx1ZSk7XHJcbiAgXHJcblx0ICAvLyBVcGRhdGUgd2l0aCBhY3R1YWwgdmFsdWVcclxuXHQgIGVsZW1lbnQuZW1wdHkoKTtcclxuICBcclxuXHQgIGlmIChlbnRyeS50aXRsZUFmdGVyVmFsdWUpIHtcclxuXHRcdGlmIChpY29uKSB7XHJcblx0XHQgIGNvbnN0IGljb25TcGFuID0gZWxlbWVudC5jcmVhdGVTcGFuKCk7XHJcblx0XHQgIGljb25TcGFuLnRleHRDb250ZW50ID0gaWNvbjtcclxuXHRcdCAgaWNvblNwYW4uc3R5bGUuZm9udFNpemUgPSBgJHt0aGlzLnNldHRpbmdzLmZvbnRTaXplfXB4YDtcclxuXHRcdH1cclxuXHRcdGNvbnN0IHZhbHVlU3BhbiA9IGVsZW1lbnQuY3JlYXRlU3BhbigpO1xyXG5cdFx0dmFsdWVTcGFuLnRleHRDb250ZW50ID0gZm9ybWF0dGVkO1xyXG5cdFx0dmFsdWVTcGFuLnN0eWxlLmZvbnRTaXplID0gYCR7dGhpcy5zZXR0aW5ncy5kYXRhRm9udFNpemV9cHhgO1xyXG4gIFxyXG5cdFx0Y29uc3QgdGl0bGVTcGFuID0gZWxlbWVudC5jcmVhdGVTcGFuKCk7XHJcblx0XHR0aXRsZVNwYW4udGV4dENvbnRlbnQgPSB0aXRsZTtcclxuXHRcdHRpdGxlU3Bhbi5zdHlsZS5mb250U2l6ZSA9IGAke3RoaXMuc2V0dGluZ3MuZm9udFNpemV9cHhgO1xyXG5cdCAgfSBlbHNlIHtcclxuXHRcdGlmIChpY29uKSB7XHJcblx0XHQgIGNvbnN0IGljb25TcGFuID0gZWxlbWVudC5jcmVhdGVTcGFuKCk7XHJcblx0XHQgIGljb25TcGFuLnRleHRDb250ZW50ID0gaWNvbjtcclxuXHRcdCAgaWNvblNwYW4uc3R5bGUuZm9udFNpemUgPSBgJHt0aGlzLnNldHRpbmdzLmZvbnRTaXplfXB4YDtcclxuXHRcdH1cclxuXHRcdGNvbnN0IHRpdGxlU3BhbiA9IGVsZW1lbnQuY3JlYXRlU3BhbigpO1xyXG5cdFx0dGl0bGVTcGFuLnRleHRDb250ZW50ID0gdGl0bGU7XHJcblx0XHR0aXRsZVNwYW4uc3R5bGUuZm9udFNpemUgPSBgJHt0aGlzLnNldHRpbmdzLmZvbnRTaXplfXB4YDtcclxuICBcclxuXHRcdGNvbnN0IHZhbHVlU3BhbiA9IGVsZW1lbnQuY3JlYXRlU3BhbigpO1xyXG5cdFx0dmFsdWVTcGFuLnRleHRDb250ZW50ID0gZm9ybWF0dGVkO1xyXG5cdFx0dmFsdWVTcGFuLnN0eWxlLmZvbnRTaXplID0gYCR7dGhpcy5zZXR0aW5ncy5kYXRhRm9udFNpemV9cHhgO1xyXG5cdCAgfVxyXG4gIFxyXG5cdCAgLy8gQWRkIGN1c3RvbSB0b29sdGlwXHJcblx0ICBjb25zdCB0b29sdGlwQ29udGVudCA9IHRoaXMuZ2VuZXJhdGVUb29sdGlwKGVudHJ5LCB2YWx1ZSk7XHJcbiAgXHJcblx0ICBlbGVtZW50Lm9ubW91c2VlbnRlciA9IChlOiBNb3VzZUV2ZW50KSA9PiB7XHJcblx0XHR0aGlzLnNob3dUb29sdGlwKGVsZW1lbnQsIHRvb2x0aXBDb250ZW50LCBlKTtcclxuXHQgIH07XHJcblx0ICBlbGVtZW50Lm9ubW91c2VsZWF2ZSA9ICgpID0+IHtcclxuXHRcdHRoaXMuaGlkZVRvb2x0aXAoKTtcclxuXHQgIH07XHJcblx0fVxyXG4gIFxyXG5cdGNvbXB1dGVWYWx1ZShlbnRyeTogU3RhdHVzQmFyRW50cnkpOiBudW1iZXIgfCBudWxsIHtcclxuXHQgIC8vIEhhbmRsZSBub3RlIGFuZCB2YXVsdCBkaXNwbGF5IHR5cGVzIHNlcGFyYXRlbHkgKHRoZXkgaWdub3JlIHJhbmdlKVxyXG5cdCAgaWYgKGVudHJ5LmRpc3BsYXlUeXBlID09PSBcIm5vdGVcIikge1xyXG5cdFx0cmV0dXJuIHRoaXMuY29tcHV0ZU5vdGVXb3JkQ291bnQoKTtcclxuXHQgIH1cclxuICBcclxuXHQgIGlmIChlbnRyeS5kaXNwbGF5VHlwZSA9PT0gXCJ2YXVsdFwiKSB7XHJcblx0XHQvLyBUaGlzIGlzIGhhbmRsZWQgYXN5bmMgZWxzZXdoZXJlLCByZXR1cm4gY2FjaGVkIHZhbHVlIG9yIG51bGxcclxuXHRcdHJldHVybiB0aGlzLnZhdWx0V29yZENvdW50Q2FjaGU/LmNvdW50ID8/IG51bGw7XHJcblx0ICB9XHJcbiAgXHJcblx0ICBjb25zdCBjYWNoZUtleSA9IGAke2VudHJ5LmlkfS0ke3RoaXMubWVtb3J5V29yZENvdW50fS0ke3RoaXMubGFzdEZsdXNoVGltZX1gO1xyXG5cdCAgY29uc3QgY2FjaGVkID0gdGhpcy5jb21wdXRlZENhY2hlLmdldChjYWNoZUtleSk7XHJcbiAgXHJcblx0ICBpZiAoY2FjaGVkICYmIERhdGUubm93KCkgLSBjYWNoZWQudGltZXN0YW1wIDwgMTAwMCkge1xyXG5cdFx0cmV0dXJuIGNhY2hlZC52YWx1ZTtcclxuXHQgIH1cclxuICBcclxuXHQgIGNvbnN0IHsgc3RhcnREYXRlLCBlbmREYXRlIH0gPSB0aGlzLmdldERhdGVSYW5nZShlbnRyeS5yYW5nZSk7XHJcblx0ICBjb25zdCBkYXRhID0gdGhpcy5nZXREYXRhSW5SYW5nZShzdGFydERhdGUsIGVuZERhdGUpO1xyXG4gIFxyXG5cdCAgaWYgKGRhdGEubGVuZ3RoID09PSAwICYmIHRoaXMubWVtb3J5V29yZENvdW50ID09PSAwKSB7XHJcblx0XHRyZXR1cm4gbnVsbDtcclxuXHQgIH1cclxuICBcclxuXHQgIGxldCByZXN1bHQ6IG51bWJlcjtcclxuICBcclxuXHQgIHN3aXRjaCAoZW50cnkuZGlzcGxheVR5cGUpIHtcclxuXHRcdGNhc2UgXCJ0b3RhbFwiOlxyXG5cdFx0ICByZXN1bHQgPVxyXG5cdFx0XHRkYXRhLnJlZHVjZSgoc3VtLCBzZXNzaW9uKSA9PiBzdW0gKyBzZXNzaW9uLm1ldHJpY3Mud29yZENvdW50LCAwKSArXHJcblx0XHRcdHRoaXMubWVtb3J5V29yZENvdW50O1xyXG5cdFx0ICBicmVhaztcclxuXHRcdGNhc2UgXCJhY3RpdmVBdmVyYWdlXCI6XHJcblx0XHQgIHJlc3VsdCA9IHRoaXMuY29tcHV0ZUFjdGl2ZUF2ZXJhZ2UoZGF0YSwgZW50cnkpO1xyXG5cdFx0ICBicmVhaztcclxuXHRcdGNhc2UgXCJwYWNlXCI6XHJcblx0XHQgIHJlc3VsdCA9IHRoaXMuY29tcHV0ZVBhY2UoZW50cnkpO1xyXG5cdFx0ICBicmVhaztcclxuXHRcdGRlZmF1bHQ6XHJcblx0XHQgIHJlc3VsdCA9IDA7XHJcblx0ICB9XHJcbiAgXHJcblx0ICB0aGlzLmNvbXB1dGVkQ2FjaGUuc2V0KGNhY2hlS2V5LCB7IHZhbHVlOiByZXN1bHQsIHRpbWVzdGFtcDogRGF0ZS5ub3coKSB9KTtcclxuXHQgIHJldHVybiByZXN1bHQ7XHJcblx0fVxyXG4gIFxyXG5cdGNvbXB1dGVOb3RlV29yZENvdW50KCk6IG51bWJlciB8IG51bGwge1xyXG5cdCAgLy8gSWYgdGV4dCBpcyBzZWxlY3RlZCwgc2hvdyBzZWxlY3RlZCB0ZXh0IHdvcmQgY291bnQgaW5zdGVhZFxyXG5cdCAgaWYgKHRoaXMuc2VsZWN0ZWRUZXh0V29yZENvdW50ICE9PSBudWxsKSB7XHJcblx0XHRyZXR1cm4gdGhpcy5zZWxlY3RlZFRleHRXb3JkQ291bnQ7XHJcblx0ICB9XHJcbiAgXHJcblx0ICBjb25zdCBhY3RpdmVWaWV3ID0gdGhpcy5hcHAud29ya3NwYWNlLmdldEFjdGl2ZVZpZXdPZlR5cGUoTWFya2Rvd25WaWV3KTtcclxuXHQgIGlmICghYWN0aXZlVmlldyB8fCAhYWN0aXZlVmlldy5maWxlKSB7XHJcblx0XHRyZXR1cm4gbnVsbDtcclxuXHQgIH1cclxuICBcclxuXHQgIGNvbnN0IGZpbGVQYXRoID0gYWN0aXZlVmlldy5maWxlLnBhdGg7XHJcbiAgXHJcblx0ICAvLyBDaGVjayBjYWNoZSBmaXJzdCAoY2FjaGUgZm9yIDIgc2Vjb25kcyB0byBhdm9pZCByZWNvdW50aW5nIG9uIGV2ZXJ5IGtleXN0cm9rZSlcclxuXHQgIGNvbnN0IGNhY2hlZCA9IHRoaXMubm90ZVdvcmRDb3VudENhY2hlLmdldChmaWxlUGF0aCk7XHJcblx0ICBpZiAoY2FjaGVkICYmIERhdGUubm93KCkgLSBjYWNoZWQudGltZXN0YW1wIDwgMjAwMCkge1xyXG5cdFx0cmV0dXJuIGNhY2hlZC5jb3VudDtcclxuXHQgIH1cclxuICBcclxuXHQgIC8vIENvdW50IHdvcmRzIGluIGN1cnJlbnQgbm90ZVxyXG5cdCAgY29uc3QgY29udGVudCA9IGFjdGl2ZVZpZXcuZWRpdG9yLmdldFZhbHVlKCk7XHJcblx0ICBjb25zdCBjb3VudCA9IHRoaXMuY291bnRXb3Jkcyhjb250ZW50KTtcclxuICBcclxuXHQgIC8vIENhY2hlIHRoZSByZXN1bHRcclxuXHQgIHRoaXMubm90ZVdvcmRDb3VudENhY2hlLnNldChmaWxlUGF0aCwge1xyXG5cdFx0Y291bnQ6IGNvdW50LFxyXG5cdFx0dGltZXN0YW1wOiBEYXRlLm5vdygpLFxyXG5cdCAgfSk7XHJcbiAgXHJcblx0ICByZXR1cm4gY291bnQ7XHJcblx0fVxyXG4gIFxyXG5cdGFzeW5jIGNvbXB1dGVWYXVsdFdvcmRDb3VudCgpOiBQcm9taXNlPG51bWJlcj4ge1xyXG5cdCAgLy8gQ2hlY2sgY2FjaGUgZmlyc3QgKGNhY2hlIGZvciAzMCBzZWNvbmRzIGFuZCBvbmx5IHJlY2FsY3VsYXRlIGlmIGZpbGUgY291bnQgY2hhbmdlZClcclxuXHQgIGNvbnN0IGN1cnJlbnRGaWxlQ291bnQgPSB0aGlzLmFwcC52YXVsdC5nZXRNYXJrZG93bkZpbGVzKCkubGVuZ3RoO1xyXG4gIFxyXG5cdCAgaWYgKFxyXG5cdFx0dGhpcy52YXVsdFdvcmRDb3VudENhY2hlICYmXHJcblx0XHREYXRlLm5vdygpIC0gdGhpcy52YXVsdFdvcmRDb3VudENhY2hlLnRpbWVzdGFtcCA8IDMwMDAwICYmXHJcblx0XHR0aGlzLnZhdWx0V29yZENvdW50Q2FjaGUuZmlsZUNvdW50ID09PSBjdXJyZW50RmlsZUNvdW50XHJcblx0ICApIHtcclxuXHRcdHJldHVybiB0aGlzLnZhdWx0V29yZENvdW50Q2FjaGUuY291bnQ7XHJcblx0ICB9XHJcbiAgXHJcblx0ICAvLyBDYWxjdWxhdGUgdmF1bHQgd29yZCBjb3VudCBhc3luY2hyb25vdXNseSBpbiBjaHVua3MgdG8gYXZvaWQgYmxvY2tpbmdcclxuXHQgIGxldCB0b3RhbFdvcmRzID0gMDtcclxuXHQgIGNvbnN0IGZpbGVzID0gdGhpcy5hcHAudmF1bHQuZ2V0TWFya2Rvd25GaWxlcygpO1xyXG4gIFxyXG5cdCAgLy8gUHJvY2VzcyBpbiBjaHVua3Mgb2YgNTAgZmlsZXMgdG8gYXZvaWQgVUkgZnJlZXplXHJcblx0ICBjb25zdCBjaHVua1NpemUgPSA1MDtcclxuXHQgIGZvciAobGV0IGkgPSAwOyBpIDwgZmlsZXMubGVuZ3RoOyBpICs9IGNodW5rU2l6ZSkge1xyXG5cdFx0Y29uc3QgY2h1bmsgPSBmaWxlcy5zbGljZShpLCBpICsgY2h1bmtTaXplKTtcclxuICBcclxuXHRcdC8vIFByb2Nlc3MgY2h1bmtcclxuXHRcdGZvciAoY29uc3QgZmlsZSBvZiBjaHVuaykge1xyXG5cdFx0ICB0cnkge1xyXG5cdFx0XHRjb25zdCBjb250ZW50ID0gYXdhaXQgdGhpcy5hcHAudmF1bHQuY2FjaGVkUmVhZChmaWxlKTtcclxuXHRcdFx0dG90YWxXb3JkcyArPSB0aGlzLmNvdW50V29yZHMoY29udGVudCk7XHJcblx0XHQgIH0gY2F0Y2ggKGVycm9yKSB7XHJcblx0XHRcdGNvbnNvbGUuZXJyb3IoYEZhaWxlZCB0byByZWFkIGZpbGUgJHtmaWxlLnBhdGh9OmAsIGVycm9yKTtcclxuXHRcdCAgfVxyXG5cdFx0fVxyXG4gIFxyXG5cdFx0Ly8gWWllbGQgdG8gVUkgdGhyZWFkIGV2ZXJ5IGNodW5rXHJcblx0XHRpZiAoaSArIGNodW5rU2l6ZSA8IGZpbGVzLmxlbmd0aCkge1xyXG5cdFx0ICBhd2FpdCBuZXcgUHJvbWlzZSgocmVzb2x2ZSkgPT4gc2V0VGltZW91dChyZXNvbHZlLCAwKSk7XHJcblx0XHR9XHJcblx0ICB9XHJcbiAgXHJcblx0ICAvLyBDYWNoZSB0aGUgcmVzdWx0XHJcblx0ICB0aGlzLnZhdWx0V29yZENvdW50Q2FjaGUgPSB7XHJcblx0XHRjb3VudDogdG90YWxXb3JkcyxcclxuXHRcdHRpbWVzdGFtcDogRGF0ZS5ub3coKSxcclxuXHRcdGZpbGVDb3VudDogY3VycmVudEZpbGVDb3VudCxcclxuXHQgIH07XHJcbiAgXHJcblx0ICByZXR1cm4gdG90YWxXb3JkcztcclxuXHR9XHJcbiAgXHJcblx0Y29tcHV0ZUFjdGl2ZUF2ZXJhZ2UoZGF0YTogU2Vzc2lvbkRhdGFbXSwgZW50cnk6IFN0YXR1c0JhckVudHJ5KTogbnVtYmVyIHtcclxuXHQgIGNvbnN0IHRvdGFsV29yZHMgPVxyXG5cdFx0ZGF0YS5yZWR1Y2UoKHN1bSwgcykgPT4gc3VtICsgcy5tZXRyaWNzLndvcmRDb3VudCwgMCkgK1xyXG5cdFx0dGhpcy5tZW1vcnlXb3JkQ291bnQ7XHJcblx0ICBjb25zdCBpbnRlcnZhbCA9IGVudHJ5LmF2ZXJhZ2VJbnRlcnZhbCB8fCBcImRheVwiO1xyXG4gIFxyXG5cdCAgLy8gQ291bnQgYWN0aXZlIGludGVydmFsc1xyXG5cdCAgY29uc3QgYWN0aXZlSW50ZXJ2YWxzID0gbmV3IFNldDxzdHJpbmc+KCk7XHJcbiAgXHJcblx0ICBmb3IgKGNvbnN0IHNlc3Npb24gb2YgZGF0YSkge1xyXG5cdFx0Y29uc3QgZGF0ZSA9IG5ldyBEYXRlKHNlc3Npb24uc3RhcnQpO1xyXG5cdFx0Y29uc3Qga2V5ID0gdGhpcy5nZXRJbnRlcnZhbEtleShkYXRlLCBpbnRlcnZhbCk7XHJcblx0XHRhY3RpdmVJbnRlcnZhbHMuYWRkKGtleSk7XHJcblx0ICB9XHJcbiAgXHJcblx0ICBpZiAodGhpcy5tZW1vcnlXb3JkQ291bnQgPiAwKSB7XHJcblx0XHRjb25zdCBrZXkgPSB0aGlzLmdldEludGVydmFsS2V5KG5ldyBEYXRlKCksIGludGVydmFsKTtcclxuXHRcdGFjdGl2ZUludGVydmFscy5hZGQoa2V5KTtcclxuXHQgIH1cclxuICBcclxuXHQgIGNvbnN0IGNvdW50ID0gYWN0aXZlSW50ZXJ2YWxzLnNpemUgfHwgMTtcclxuXHQgIHJldHVybiBNYXRoLnJvdW5kKHRvdGFsV29yZHMgLyBjb3VudCk7XHJcblx0fVxyXG4gIFxyXG5cdGdldEludGVydmFsS2V5KGRhdGU6IERhdGUsIGludGVydmFsOiBzdHJpbmcpOiBzdHJpbmcge1xyXG5cdCAgc3dpdGNoIChpbnRlcnZhbCkge1xyXG5cdFx0Y2FzZSBcIm1pbnV0ZVwiOlxyXG5cdFx0ICByZXR1cm4gYCR7ZGF0ZS5nZXRGdWxsWWVhcigpfS0ke2RhdGUuZ2V0TW9udGgoKX0tJHtkYXRlLmdldERhdGUoKX0tJHtkYXRlLmdldEhvdXJzKCl9LSR7ZGF0ZS5nZXRNaW51dGVzKCl9YDtcclxuXHRcdGNhc2UgXCJob3VyXCI6XHJcblx0XHQgIHJldHVybiBgJHtkYXRlLmdldEZ1bGxZZWFyKCl9LSR7ZGF0ZS5nZXRNb250aCgpfS0ke2RhdGUuZ2V0RGF0ZSgpfS0ke2RhdGUuZ2V0SG91cnMoKX1gO1xyXG5cdFx0Y2FzZSBcImRheVwiOlxyXG5cdFx0ICByZXR1cm4gdGhpcy5nZXREYXRlU3RyaW5nKGRhdGUpO1xyXG5cdFx0Y2FzZSBcIndlZWtcIjpcclxuXHRcdCAgcmV0dXJuIGAke2RhdGUuZ2V0RnVsbFllYXIoKX0tVyR7dGhpcy5nZXRXZWVrTnVtYmVyKGRhdGUpfWA7XHJcblx0XHRjYXNlIFwibW9udGhcIjpcclxuXHRcdCAgcmV0dXJuIGAke2RhdGUuZ2V0RnVsbFllYXIoKX0tJHtkYXRlLmdldE1vbnRoKCl9YDtcclxuXHRcdGNhc2UgXCJ5ZWFyXCI6XHJcblx0XHQgIHJldHVybiBgJHtkYXRlLmdldEZ1bGxZZWFyKCl9YDtcclxuXHRcdGRlZmF1bHQ6XHJcblx0XHQgIHJldHVybiB0aGlzLmdldERhdGVTdHJpbmcoZGF0ZSk7XHJcblx0ICB9XHJcblx0fVxyXG4gIFxyXG5cdGdldFdlZWtOdW1iZXIoZGF0ZTogRGF0ZSk6IG51bWJlciB7XHJcblx0ICBjb25zdCBkID0gbmV3IERhdGUoXHJcblx0XHREYXRlLlVUQyhkYXRlLmdldEZ1bGxZZWFyKCksIGRhdGUuZ2V0TW9udGgoKSwgZGF0ZS5nZXREYXRlKCkpXHJcblx0ICApO1xyXG5cdCAgY29uc3QgZGF5TnVtID0gZC5nZXRVVENEYXkoKSB8fCA3O1xyXG5cdCAgZC5zZXRVVENEYXRlKGQuZ2V0VVRDRGF0ZSgpICsgNCAtIGRheU51bSk7XHJcblx0ICBjb25zdCB5ZWFyU3RhcnQgPSBuZXcgRGF0ZShEYXRlLlVUQyhkLmdldFVUQ0Z1bGxZZWFyKCksIDAsIDEpKTtcclxuXHQgIHJldHVybiBNYXRoLmNlaWwoKGQuZ2V0VGltZSgpIC0geWVhclN0YXJ0LmdldFRpbWUoKSkgLyA4NjQwMDAwMCArIDEgLyA3KTtcclxuXHR9XHJcbiAgXHJcblx0Y29tcHV0ZVBhY2UoZW50cnk6IFN0YXR1c0JhckVudHJ5KTogbnVtYmVyIHtcclxuXHQgIC8vIFBhY2UgPSBjdXJyZW50IHBlcmlvZCB0b3RhbCB2cyBwcmV2aW91cyBwZXJpb2QgdG90YWwgKGFzIHBlcmNlbnRhZ2Ugb3IgZGlmZmVyZW5jZSlcclxuXHQgIC8vIFJldHVybnMgd29yZHMgcGVyIGRheSBjb21wYXJlZCB0byBwcmV2aW91cyBlcXVpdmFsZW50IHBlcmlvZFxyXG4gIFxyXG5cdCAgY29uc3QgeyBzdGFydERhdGUsIGVuZERhdGUgfSA9IHRoaXMuZ2V0RGF0ZVJhbmdlKGVudHJ5LnJhbmdlKTtcclxuXHQgIGNvbnN0IHBlcmlvZExlbmd0aCA9IGVuZERhdGUuZ2V0VGltZSgpIC0gc3RhcnREYXRlLmdldFRpbWUoKTtcclxuICBcclxuXHQgIC8vIEdldCBwcmV2aW91cyBwZXJpb2QgZGF0ZXNcclxuXHQgIGNvbnN0IHByZXZFbmREYXRlID0gbmV3IERhdGUoc3RhcnREYXRlLmdldFRpbWUoKSAtIDEpOyAvLyBEYXkgYmVmb3JlIGN1cnJlbnQgcGVyaW9kIHN0YXJ0XHJcblx0ICBjb25zdCBwcmV2U3RhcnREYXRlID0gbmV3IERhdGUocHJldkVuZERhdGUuZ2V0VGltZSgpIC0gcGVyaW9kTGVuZ3RoKTtcclxuICBcclxuXHQgIC8vIEdldCBkYXRhIGZvciBib3RoIHBlcmlvZHNcclxuXHQgIGNvbnN0IGN1cnJlbnREYXRhID0gdGhpcy5nZXREYXRhSW5SYW5nZShzdGFydERhdGUsIGVuZERhdGUpO1xyXG5cdCAgY29uc3QgcHJldmlvdXNEYXRhID0gdGhpcy5nZXREYXRhSW5SYW5nZShwcmV2U3RhcnREYXRlLCBwcmV2RW5kRGF0ZSk7XHJcbiAgXHJcblx0ICBjb25zdCBjdXJyZW50VG90YWwgPVxyXG5cdFx0Y3VycmVudERhdGEucmVkdWNlKChzdW0sIHMpID0+IHN1bSArIHMubWV0cmljcy53b3JkQ291bnQsIDApICtcclxuXHRcdHRoaXMubWVtb3J5V29yZENvdW50O1xyXG5cdCAgY29uc3QgcHJldmlvdXNUb3RhbCA9IHByZXZpb3VzRGF0YS5yZWR1Y2UoXHJcblx0XHQoc3VtLCBzKSA9PiBzdW0gKyBzLm1ldHJpY3Mud29yZENvdW50LFxyXG5cdFx0MFxyXG5cdCAgKTtcclxuICBcclxuXHQgIGlmIChwcmV2aW91c1RvdGFsID09PSAwKSB7XHJcblx0XHQvLyBObyBwcmV2aW91cyBkYXRhLCBqdXN0IHJldHVybiBjdXJyZW50IHRvdGFsXHJcblx0XHRyZXR1cm4gY3VycmVudFRvdGFsO1xyXG5cdCAgfVxyXG4gIFxyXG5cdCAgLy8gUmV0dXJuIHRoZSBkaWZmZXJlbmNlIChwb3NpdGl2ZSA9IGFoZWFkLCBuZWdhdGl2ZSA9IGJlaGluZClcclxuXHQgIHJldHVybiBjdXJyZW50VG90YWwgLSBwcmV2aW91c1RvdGFsO1xyXG5cdH1cclxuICBcclxuXHRnZXREYXRlUmFuZ2UocmFuZ2U6IHN0cmluZyk6IHsgc3RhcnREYXRlOiBEYXRlOyBlbmREYXRlOiBEYXRlIH0ge1xyXG5cdCAgY29uc3Qgbm93ID0gbmV3IERhdGUoKTtcclxuXHQgIGNvbnN0IGVuZERhdGUgPSBuZXcgRGF0ZShub3cpO1xyXG5cdCAgbGV0IHN0YXJ0RGF0ZSA9IG5ldyBEYXRlKG5vdyk7XHJcbiAgXHJcblx0ICBzd2l0Y2ggKHJhbmdlKSB7XHJcblx0XHRjYXNlIFwic2Vzc2lvblwiOlxyXG5cdFx0ICBzdGFydERhdGUgPSBuZXcgRGF0ZSh0aGlzLnNlc3Npb25TdGFydFRpbWUpO1xyXG5cdFx0ICBicmVhaztcclxuXHRcdGNhc2UgXCJob3VyXCI6XHJcblx0XHQgIHN0YXJ0RGF0ZS5zZXRIb3VycyhzdGFydERhdGUuZ2V0SG91cnMoKSAtIDEpO1xyXG5cdFx0ICBicmVhaztcclxuXHRcdGNhc2UgXCJkYXlcIjpcclxuXHRcdCAgc3RhcnREYXRlLnNldEhvdXJzKDAsIDAsIDAsIDApO1xyXG5cdFx0ICBicmVhaztcclxuXHRcdGNhc2UgXCJ3ZWVrXCI6XHJcblx0XHQgIHN0YXJ0RGF0ZS5zZXREYXRlKHN0YXJ0RGF0ZS5nZXREYXRlKCkgLSBzdGFydERhdGUuZ2V0RGF5KCkpO1xyXG5cdFx0ICBzdGFydERhdGUuc2V0SG91cnMoMCwgMCwgMCwgMCk7XHJcblx0XHQgIGJyZWFrO1xyXG5cdFx0Y2FzZSBcIm1vbnRoXCI6XHJcblx0XHQgIHN0YXJ0RGF0ZS5zZXREYXRlKDEpO1xyXG5cdFx0ICBzdGFydERhdGUuc2V0SG91cnMoMCwgMCwgMCwgMCk7XHJcblx0XHQgIGJyZWFrO1xyXG5cdFx0Y2FzZSBcInF1YXJ0ZXJcIjpcclxuXHRcdCAgY29uc3QgcXVhcnRlciA9IE1hdGguZmxvb3Ioc3RhcnREYXRlLmdldE1vbnRoKCkgLyAzKTtcclxuXHRcdCAgc3RhcnREYXRlLnNldE1vbnRoKHF1YXJ0ZXIgKiAzLCAxKTtcclxuXHRcdCAgc3RhcnREYXRlLnNldEhvdXJzKDAsIDAsIDAsIDApO1xyXG5cdFx0ICBicmVhaztcclxuXHRcdGNhc2UgXCJ5ZWFyXCI6XHJcblx0XHQgIHN0YXJ0RGF0ZS5zZXRNb250aCgwLCAxKTtcclxuXHRcdCAgc3RhcnREYXRlLnNldEhvdXJzKDAsIDAsIDAsIDApO1xyXG5cdFx0ICBicmVhaztcclxuXHRcdGNhc2UgXCJsYXN0MjRoXCI6XHJcblx0XHQgIHN0YXJ0RGF0ZS5zZXRIb3VycyhzdGFydERhdGUuZ2V0SG91cnMoKSAtIDI0KTtcclxuXHRcdCAgYnJlYWs7XHJcblx0XHRjYXNlIFwibGFzdDdkXCI6XHJcblx0XHQgIHN0YXJ0RGF0ZS5zZXREYXRlKHN0YXJ0RGF0ZS5nZXREYXRlKCkgLSA3KTtcclxuXHRcdCAgYnJlYWs7XHJcblx0XHRjYXNlIFwibGFzdDMwZFwiOlxyXG5cdFx0ICBzdGFydERhdGUuc2V0RGF0ZShzdGFydERhdGUuZ2V0RGF0ZSgpIC0gMzApO1xyXG5cdFx0ICBicmVhaztcclxuXHRcdGNhc2UgXCJsYXN0OTBkXCI6XHJcblx0XHQgIHN0YXJ0RGF0ZS5zZXREYXRlKHN0YXJ0RGF0ZS5nZXREYXRlKCkgLSA5MCk7XHJcblx0XHQgIGJyZWFrO1xyXG5cdFx0Y2FzZSBcImxhc3QzNjVkXCI6XHJcblx0XHQgIHN0YXJ0RGF0ZS5zZXREYXRlKHN0YXJ0RGF0ZS5nZXREYXRlKCkgLSAzNjUpO1xyXG5cdFx0ICBicmVhaztcclxuXHRcdGNhc2UgXCJ0b3RhbFwiOlxyXG5cdFx0ICBzdGFydERhdGUgPSBuZXcgRGF0ZSgwKTtcclxuXHRcdCAgYnJlYWs7XHJcblx0ICB9XHJcbiAgXHJcblx0ICByZXR1cm4geyBzdGFydERhdGUsIGVuZERhdGUgfTtcclxuXHR9XHJcbiAgXHJcblx0Z2V0RGF0YUluUmFuZ2Uoc3RhcnREYXRlOiBEYXRlLCBlbmREYXRlOiBEYXRlKTogU2Vzc2lvbkRhdGFbXSB7XHJcblx0ICBjb25zdCByZXN1bHQ6IFNlc3Npb25EYXRhW10gPSBbXTtcclxuICBcclxuXHQgIGZvciAoY29uc3QgW2RhdGVTdHIsIHNlc3Npb25zXSBvZiBPYmplY3QuZW50cmllcyh0aGlzLmRhdGFiYXNlKSkge1xyXG5cdFx0Y29uc3QgZGF0ZSA9IG5ldyBEYXRlKGRhdGVTdHIpO1xyXG5cdFx0aWYgKGRhdGUgPj0gc3RhcnREYXRlICYmIGRhdGUgPD0gZW5kRGF0ZSkge1xyXG5cdFx0ICByZXN1bHQucHVzaCguLi5zZXNzaW9ucyk7XHJcblx0XHR9XHJcblx0ICB9XHJcbiAgXHJcblx0ICByZXR1cm4gcmVzdWx0O1xyXG5cdH1cclxuICBcclxuXHRnZW5lcmF0ZVRvb2x0aXAoZW50cnk6IFN0YXR1c0JhckVudHJ5LCB2YWx1ZTogbnVtYmVyIHwgbnVsbCk6IHN0cmluZyB7XHJcblx0ICBpZiAodmFsdWUgPT09IG51bGwpIHJldHVybiBcIk5vIGRhdGEgYXZhaWxhYmxlXCI7XHJcbiAgXHJcblx0ICBjb25zdCBsaW5lcyA9IFtcclxuXHRcdGAke3RoaXMuZm9ybWF0TnVtYmVyV2l0aENvbW1hcyh2YWx1ZSl9IHdvcmRzYCxcclxuXHRcdGBEaXNwbGF5OiAke2VudHJ5LmRpc3BsYXlUeXBlfWAsXHJcblx0ICBdO1xyXG4gIFxyXG5cdCAgLy8gQWRkIHJhbmdlIGluZm8gb25seSBmb3Igbm9uLW5vdGUvdmF1bHQgdHlwZXNcclxuXHQgIGlmIChlbnRyeS5kaXNwbGF5VHlwZSAhPT0gXCJub3RlXCIgJiYgZW50cnkuZGlzcGxheVR5cGUgIT09IFwidmF1bHRcIikge1xyXG5cdFx0bGluZXMuc3BsaWNlKDEsIDAsIGBSYW5nZTogJHtlbnRyeS5yYW5nZX1gKTtcclxuICBcclxuXHRcdC8vIEZpbmQgaGlnaGVzdCBkYXkgaW4gcmFuZ2VcclxuXHRcdGNvbnN0IHsgc3RhcnREYXRlLCBlbmREYXRlIH0gPSB0aGlzLmdldERhdGVSYW5nZShlbnRyeS5yYW5nZSk7XHJcblx0XHRsZXQgaGlnaGVzdERheSA9IHsgZGF0ZTogXCJcIiwgY291bnQ6IDAgfTtcclxuICBcclxuXHRcdGZvciAoY29uc3QgW2RhdGVTdHIsIHNlc3Npb25zXSBvZiBPYmplY3QuZW50cmllcyh0aGlzLmRhdGFiYXNlKSkge1xyXG5cdFx0ICBjb25zdCBkYXRlID0gbmV3IERhdGUoZGF0ZVN0cik7XHJcblx0XHQgIGlmIChkYXRlID49IHN0YXJ0RGF0ZSAmJiBkYXRlIDw9IGVuZERhdGUpIHtcclxuXHRcdFx0Y29uc3QgY291bnQgPSBzZXNzaW9ucy5yZWR1Y2UoXHJcblx0XHRcdCAgKHN1bSwgcykgPT4gc3VtICsgcy5tZXRyaWNzLndvcmRDb3VudCxcclxuXHRcdFx0ICAwXHJcblx0XHRcdCk7XHJcblx0XHRcdGlmIChjb3VudCA+IGhpZ2hlc3REYXkuY291bnQpIHtcclxuXHRcdFx0ICBoaWdoZXN0RGF5ID0geyBkYXRlOiBkYXRlU3RyLCBjb3VudCB9O1xyXG5cdFx0XHR9XHJcblx0XHQgIH1cclxuXHRcdH1cclxuICBcclxuXHRcdGlmIChoaWdoZXN0RGF5LmNvdW50ID4gMCkge1xyXG5cdFx0ICBjb25zdCBbeWVhciwgbW9udGgsIGRheV0gPSBoaWdoZXN0RGF5LmRhdGUuc3BsaXQoXCItXCIpO1xyXG5cdFx0ICBsaW5lcy5wdXNoKFxyXG5cdFx0XHRgSGlnaGVzdDogJHtkYXl9LSR7bW9udGh9LSR7eWVhci5zbGljZSgyKX06ICR7dGhpcy5mb3JtYXROdW1iZXJXaXRoQ29tbWFzKGhpZ2hlc3REYXkuY291bnQpfWBcclxuXHRcdCAgKTtcclxuXHRcdH1cclxuICBcclxuXHRcdC8vIEFkZCBwYWNlIGluZm8gaWYgYXBwbGljYWJsZVxyXG5cdFx0aWYgKGVudHJ5LmRpc3BsYXlUeXBlID09PSBcInBhY2VcIikge1xyXG5cdFx0ICBpZiAodmFsdWUgPiAwKSB7XHJcblx0XHRcdGxpbmVzLnB1c2goYCske3RoaXMuZm9ybWF0TnVtYmVyV2l0aENvbW1hcyh2YWx1ZSl9IHZzIGxhc3QgcGVyaW9kYCk7XHJcblx0XHQgIH0gZWxzZSBpZiAodmFsdWUgPCAwKSB7XHJcblx0XHRcdGxpbmVzLnB1c2goYCR7dGhpcy5mb3JtYXROdW1iZXJXaXRoQ29tbWFzKHZhbHVlKX0gdnMgbGFzdCBwZXJpb2RgKTtcclxuXHRcdCAgfSBlbHNlIHtcclxuXHRcdFx0bGluZXMucHVzaChcIlNhbWUgYXMgbGFzdCBwZXJpb2RcIik7XHJcblx0XHQgIH1cclxuXHRcdH1cclxuXHQgIH0gZWxzZSBpZiAoZW50cnkuZGlzcGxheVR5cGUgPT09IFwibm90ZVwiKSB7XHJcblx0XHRpZiAodGhpcy5zZWxlY3RlZFRleHRXb3JkQ291bnQgIT09IG51bGwpIHtcclxuXHRcdCAgbGluZXMucHVzaChcIlNlbGVjdGVkIHRleHRcIik7XHJcblx0XHR9IGVsc2Uge1xyXG5cdFx0ICBsaW5lcy5wdXNoKFwiQ3VycmVudCBub3RlXCIpO1xyXG5cdFx0fVxyXG5cdCAgfSBlbHNlIGlmIChlbnRyeS5kaXNwbGF5VHlwZSA9PT0gXCJ2YXVsdFwiKSB7XHJcblx0XHRsaW5lcy5wdXNoKFwiRW50aXJlIHZhdWx0XCIpO1xyXG5cdFx0aWYgKHRoaXMudmF1bHRXb3JkQ291bnRDYWNoZSkge1xyXG5cdFx0ICBsaW5lcy5wdXNoKGAke3RoaXMudmF1bHRXb3JkQ291bnRDYWNoZS5maWxlQ291bnR9IGZpbGVzYCk7XHJcblx0XHR9XHJcblx0ICB9XHJcbiAgXHJcblx0ICByZXR1cm4gbGluZXMuam9pbihcIlxcblwiKTtcclxuXHR9XHJcbiAgXHJcblx0Zm9ybWF0TnVtYmVyKG51bTogbnVtYmVyKTogc3RyaW5nIHtcclxuXHQgIGlmIChudW0gPCAxMDAwKSByZXR1cm4gbnVtLnRvU3RyaW5nKCk7XHJcblx0ICBpZiAobnVtIDwgMTAwMDApIHJldHVybiAobnVtIC8gMTAwMCkudG9GaXhlZCgxKSArIFwia1wiO1xyXG5cdCAgaWYgKG51bSA8IDEwMDAwMDApIHJldHVybiBNYXRoLnJvdW5kKG51bSAvIDEwMDApICsgXCJrXCI7XHJcblx0ICByZXR1cm4gKG51bSAvIDEwMDAwMDApLnRvRml4ZWQoMSkgKyBcIm1cIjtcclxuXHR9XHJcbiAgXHJcblx0Zm9ybWF0TnVtYmVyV2l0aENvbW1hcyhudW06IG51bWJlcik6IHN0cmluZyB7XHJcblx0ICByZXR1cm4gbnVtLnRvU3RyaW5nKCkucmVwbGFjZSgvXFxCKD89KFxcZHszfSkrKD8hXFxkKSkvZywgXCIsXCIpO1xyXG5cdH1cclxuICBcclxuXHRhc3luYyBsb2FkU2V0dGluZ3MoKSB7XHJcblx0ICAvLyBTZXR0aW5ncyBhcmUgc3RvcmVkIGluIGRhdGEuanNvbiAoT2JzaWRpYW4ncyBkZWZhdWx0KVxyXG5cdCAgdGhpcy5zZXR0aW5ncyA9IE9iamVjdC5hc3NpZ24oe30sIERFRkFVTFRfU0VUVElOR1MsIGF3YWl0IHRoaXMubG9hZERhdGEoKSk7XHJcblx0fVxyXG4gIFxyXG5cdGFzeW5jIHNhdmVTZXR0aW5ncygpIHtcclxuXHQgIC8vIFNldHRpbmdzIHNhdmVkIHRvIGRhdGEuanNvbiAoT2JzaWRpYW4ncyBkZWZhdWx0KVxyXG5cdCAgYXdhaXQgdGhpcy5zYXZlRGF0YSh0aGlzLnNldHRpbmdzKTtcclxuXHQgIHRoaXMuc2V0dXBTdGF0dXNCYXIoKTtcclxuXHR9XHJcbiAgfVxyXG4gIFxyXG4gIGNsYXNzIEVmZm9ydENvdW50ZXJTZXR0aW5nVGFiIGV4dGVuZHMgUGx1Z2luU2V0dGluZ1RhYiB7XHJcblx0cGx1Z2luOiBFZmZvcnRDb3VudGVyUGx1Z2luO1xyXG5cdGRyYWdnZWRFbnRyeTogU3RhdHVzQmFyRW50cnkgfCBudWxsID0gbnVsbDtcclxuICBcclxuXHRjb25zdHJ1Y3RvcihhcHA6IEFwcCwgcGx1Z2luOiBFZmZvcnRDb3VudGVyUGx1Z2luKSB7XHJcblx0ICBzdXBlcihhcHAsIHBsdWdpbik7XHJcblx0ICB0aGlzLnBsdWdpbiA9IHBsdWdpbjtcclxuXHR9XHJcbiAgXHJcblx0ZGlzcGxheSgpOiB2b2lkIHtcclxuXHQgIGNvbnN0IHsgY29udGFpbmVyRWwgfSA9IHRoaXM7XHJcblx0ICBjb250YWluZXJFbC5lbXB0eSgpO1xyXG4gIFxyXG5cdCAgY29udGFpbmVyRWwuY3JlYXRlRWwoXCJoMlwiLCB7IHRleHQ6IFwiRWZmb3J0IENvdW50ZXIgU2V0dGluZ3NcIiB9KTtcclxuICBcclxuXHQgIC8vIERhdGFiYXNlIGNoZWNrXHJcblx0ICBuZXcgU2V0dGluZyhjb250YWluZXJFbClcclxuXHRcdC5zZXROYW1lKFwiRGF0YWJhc2UgU3RhdHVzXCIpXHJcblx0XHQuc2V0RGVzYyhcIkNoZWNrIGFuZCBpbml0aWFsaXplIGRhdGFiYXNlLmpzb25cIilcclxuXHRcdC5hZGRCdXR0b24oKGJ1dHRvbikgPT5cclxuXHRcdCAgYnV0dG9uLnNldEJ1dHRvblRleHQoXCJDaGVjayBEYXRhYmFzZVwiKS5vbkNsaWNrKGFzeW5jICgpID0+IHtcclxuXHRcdFx0Y29uc3QgcGF0aCA9IGAke3RoaXMucGx1Z2luLm1hbmlmZXN0LmRpcn0vZGF0YWJhc2UuanNvbmA7XHJcblx0XHRcdGNvbnN0IGV4aXN0cyA9IGF3YWl0IHRoaXMuYXBwLnZhdWx0LmFkYXB0ZXIuZXhpc3RzKHBhdGgpO1xyXG4gIFxyXG5cdFx0XHRpZiAoIWV4aXN0cykge1xyXG5cdFx0XHQgIGF3YWl0IHRoaXMuYXBwLnZhdWx0LmFkYXB0ZXIud3JpdGUoXHJcblx0XHRcdFx0cGF0aCxcclxuXHRcdFx0XHRKU09OLnN0cmluZ2lmeSh7fSwgbnVsbCwgMilcclxuXHRcdFx0ICApO1xyXG5cdFx0XHQgIG5ldyBOb3RpY2UoXCJEYXRhYmFzZSBjcmVhdGVkIHN1Y2Nlc3NmdWxseVwiKTtcclxuXHRcdFx0fSBlbHNlIHtcclxuXHRcdFx0ICBuZXcgTm90aWNlKFwiRGF0YWJhc2UgYWxyZWFkeSBleGlzdHNcIik7XHJcblx0XHRcdH1cclxuXHRcdCAgfSlcclxuXHRcdCk7XHJcbiAgXHJcblx0ICAvLyBJbXBvcnQvRXhwb3J0XHJcblx0ICBuZXcgU2V0dGluZyhjb250YWluZXJFbClcclxuXHRcdC5zZXROYW1lKFwiSW1wb3J0L0V4cG9ydCBEYXRhYmFzZVwiKVxyXG5cdFx0LnNldERlc2MoXCJCYWNrdXAgb3IgcmVzdG9yZSB5b3VyIHdvcmQgY291bnQgZGF0YVwiKVxyXG5cdFx0LmFkZEJ1dHRvbigoYnV0dG9uKSA9PlxyXG5cdFx0ICBidXR0b24uc2V0QnV0dG9uVGV4dChcIkV4cG9ydFwiKS5vbkNsaWNrKGFzeW5jICgpID0+IHtcclxuXHRcdFx0Y29uc3QgZGF0YSA9IEpTT04uc3RyaW5naWZ5KHRoaXMucGx1Z2luLmRhdGFiYXNlLCBudWxsLCAyKTtcclxuXHRcdFx0Y29uc3QgYmxvYiA9IG5ldyBCbG9iKFtkYXRhXSwgeyB0eXBlOiBcImFwcGxpY2F0aW9uL2pzb25cIiB9KTtcclxuXHRcdFx0Y29uc3QgdXJsID0gVVJMLmNyZWF0ZU9iamVjdFVSTChibG9iKTtcclxuXHRcdFx0Y29uc3QgYSA9IGRvY3VtZW50LmNyZWF0ZUVsZW1lbnQoXCJhXCIpO1xyXG5cdFx0XHRhLmhyZWYgPSB1cmw7XHJcblx0XHRcdGEuZG93bmxvYWQgPSBcImVmZm9ydC1jb3VudGVyLWJhY2t1cC5qc29uXCI7XHJcblx0XHRcdGEuY2xpY2soKTtcclxuXHRcdFx0VVJMLnJldm9rZU9iamVjdFVSTCh1cmwpO1xyXG5cdFx0ICB9KVxyXG5cdFx0KVxyXG5cdFx0LmFkZEJ1dHRvbigoYnV0dG9uKSA9PlxyXG5cdFx0ICBidXR0b24uc2V0QnV0dG9uVGV4dChcIkltcG9ydFwiKS5vbkNsaWNrKGFzeW5jICgpID0+IHtcclxuXHRcdFx0Y29uc3QgaW5wdXQgPSBkb2N1bWVudC5jcmVhdGVFbGVtZW50KFwiaW5wdXRcIik7XHJcblx0XHRcdGlucHV0LnR5cGUgPSBcImZpbGVcIjtcclxuXHRcdFx0aW5wdXQuYWNjZXB0ID0gXCIuanNvblwiO1xyXG5cdFx0XHRpbnB1dC5vbmNoYW5nZSA9IGFzeW5jICgpID0+IHtcclxuXHRcdFx0ICBjb25zdCBmaWxlID0gaW5wdXQuZmlsZXM/LlswXTtcclxuXHRcdFx0ICBpZiAoZmlsZSkge1xyXG5cdFx0XHRcdGNvbnN0IHRleHQgPSBhd2FpdCBmaWxlLnRleHQoKTtcclxuXHRcdFx0XHR0cnkge1xyXG5cdFx0XHRcdCAgY29uc3QgZGF0YSA9IEpTT04ucGFyc2UodGV4dCk7XHJcblx0XHRcdFx0ICB0aGlzLnBsdWdpbi5kYXRhYmFzZSA9IGRhdGE7XHJcblx0XHRcdFx0ICBjb25zdCBwYXRoID0gYCR7dGhpcy5wbHVnaW4ubWFuaWZlc3QuZGlyfS9kYXRhYmFzZS5qc29uYDtcclxuXHRcdFx0XHQgIGF3YWl0IHRoaXMuYXBwLnZhdWx0LmFkYXB0ZXIud3JpdGUoXHJcblx0XHRcdFx0XHRwYXRoLFxyXG5cdFx0XHRcdFx0SlNPTi5zdHJpbmdpZnkoZGF0YSwgbnVsbCwgMilcclxuXHRcdFx0XHQgICk7XHJcblx0XHRcdFx0ICBuZXcgTm90aWNlKFwiRGF0YWJhc2UgaW1wb3J0ZWQgc3VjY2Vzc2Z1bGx5XCIpO1xyXG5cdFx0XHRcdCAgdGhpcy5wbHVnaW4uaW52YWxpZGF0ZUNhY2hlKCk7XHJcblx0XHRcdFx0ICB0aGlzLnBsdWdpbi51cGRhdGVTdGF0dXNCYXIoKTtcclxuXHRcdFx0XHR9IGNhdGNoIChlKSB7XHJcblx0XHRcdFx0ICBuZXcgTm90aWNlKFwiRmFpbGVkIHRvIGltcG9ydDogSW52YWxpZCBKU09OIGZpbGVcIik7XHJcblx0XHRcdFx0fVxyXG5cdFx0XHQgIH1cclxuXHRcdFx0fTtcclxuXHRcdFx0aW5wdXQuY2xpY2soKTtcclxuXHRcdCAgfSlcclxuXHRcdCk7XHJcbiAgXHJcblx0ICAvLyBBcHBlYXJhbmNlIHNldHRpbmdzXHJcblx0ICBuZXcgU2V0dGluZyhjb250YWluZXJFbClcclxuXHRcdC5zZXROYW1lKFwiVGl0bGUgRm9udCBTaXplXCIpXHJcblx0XHQuc2V0RGVzYyhcIlN0YXR1cyBiYXIgdGl0bGUvbGFiZWwgZm9udCBzaXplIGluIHBpeGVsc1wiKVxyXG5cdFx0LmFkZFRleHQoKHRleHQpID0+XHJcblx0XHQgIHRleHRcclxuXHRcdFx0LnNldFBsYWNlaG9sZGVyKFwiMTRcIilcclxuXHRcdFx0LnNldFZhbHVlKFN0cmluZyh0aGlzLnBsdWdpbi5zZXR0aW5ncy5mb250U2l6ZSkpXHJcblx0XHRcdC5vbkNoYW5nZShhc3luYyAodmFsdWUpID0+IHtcclxuXHRcdFx0ICB0aGlzLnBsdWdpbi5zZXR0aW5ncy5mb250U2l6ZSA9IHBhcnNlSW50KHZhbHVlKSB8fCAxNDtcclxuXHRcdFx0ICBhd2FpdCB0aGlzLnBsdWdpbi5zYXZlU2V0dGluZ3MoKTtcclxuXHRcdFx0fSlcclxuXHRcdCk7XHJcbiAgXHJcblx0ICBuZXcgU2V0dGluZyhjb250YWluZXJFbClcclxuXHRcdC5zZXROYW1lKFwiRGF0YSBGb250IFNpemVcIilcclxuXHRcdC5zZXREZXNjKFwiU3RhdHVzIGJhciBkYXRhL251bWJlciBmb250IHNpemUgaW4gcGl4ZWxzXCIpXHJcblx0XHQuYWRkVGV4dCgodGV4dCkgPT5cclxuXHRcdCAgdGV4dFxyXG5cdFx0XHQuc2V0UGxhY2Vob2xkZXIoXCIxNFwiKVxyXG5cdFx0XHQuc2V0VmFsdWUoU3RyaW5nKHRoaXMucGx1Z2luLnNldHRpbmdzLmRhdGFGb250U2l6ZSkpXHJcblx0XHRcdC5vbkNoYW5nZShhc3luYyAodmFsdWUpID0+IHtcclxuXHRcdFx0ICB0aGlzLnBsdWdpbi5zZXR0aW5ncy5kYXRhRm9udFNpemUgPSBwYXJzZUludCh2YWx1ZSkgfHwgMTQ7XHJcblx0XHRcdCAgYXdhaXQgdGhpcy5wbHVnaW4uc2F2ZVNldHRpbmdzKCk7XHJcblx0XHRcdH0pXHJcblx0XHQpO1xyXG4gIFxyXG5cdCAgbmV3IFNldHRpbmcoY29udGFpbmVyRWwpXHJcblx0XHQuc2V0TmFtZShcIkZvbnQgQ29sb3JcIilcclxuXHRcdC5zZXREZXNjKFwiU3RhdHVzIGJhciB0ZXh0IGNvbG9yXCIpXHJcblx0XHQuYWRkVGV4dCgodGV4dCkgPT5cclxuXHRcdCAgdGV4dFxyXG5cdFx0XHQuc2V0UGxhY2Vob2xkZXIoXCIjZGNkZGRlXCIpXHJcblx0XHRcdC5zZXRWYWx1ZSh0aGlzLnBsdWdpbi5zZXR0aW5ncy5mb250Q29sb3IpXHJcblx0XHRcdC5vbkNoYW5nZShhc3luYyAodmFsdWUpID0+IHtcclxuXHRcdFx0ICB0aGlzLnBsdWdpbi5zZXR0aW5ncy5mb250Q29sb3IgPSB2YWx1ZTtcclxuXHRcdFx0ICBhd2FpdCB0aGlzLnBsdWdpbi5zYXZlU2V0dGluZ3MoKTtcclxuXHRcdFx0fSlcclxuXHRcdCk7XHJcbiAgXHJcblx0ICBuZXcgU2V0dGluZyhjb250YWluZXJFbClcclxuXHRcdC5zZXROYW1lKFwiQmFja2dyb3VuZCBDb2xvclwiKVxyXG5cdFx0LnNldERlc2MoXCJTdGF0dXMgYmFyIGJhY2tncm91bmQgY29sb3JcIilcclxuXHRcdC5hZGRUZXh0KCh0ZXh0KSA9PlxyXG5cdFx0ICB0ZXh0XHJcblx0XHRcdC5zZXRQbGFjZWhvbGRlcihcInRyYW5zcGFyZW50XCIpXHJcblx0XHRcdC5zZXRWYWx1ZSh0aGlzLnBsdWdpbi5zZXR0aW5ncy5iYWNrZ3JvdW5kQ29sb3IpXHJcblx0XHRcdC5vbkNoYW5nZShhc3luYyAodmFsdWUpID0+IHtcclxuXHRcdFx0ICB0aGlzLnBsdWdpbi5zZXR0aW5ncy5iYWNrZ3JvdW5kQ29sb3IgPSB2YWx1ZTtcclxuXHRcdFx0ICBhd2FpdCB0aGlzLnBsdWdpbi5zYXZlU2V0dGluZ3MoKTtcclxuXHRcdFx0fSlcclxuXHRcdCk7XHJcbiAgXHJcblx0ICBuZXcgU2V0dGluZyhjb250YWluZXJFbClcclxuXHRcdC5zZXROYW1lKFwiQWN0aXZlIEluZGljYXRvclwiKVxyXG5cdFx0LnNldERlc2MoXCJTaG93IHRyYWNraW5nIHN0YXR1cyBpbmRpY2F0b3JcIilcclxuXHRcdC5hZGRUb2dnbGUoKHRvZ2dsZSkgPT5cclxuXHRcdCAgdG9nZ2xlXHJcblx0XHRcdC5zZXRWYWx1ZSh0aGlzLnBsdWdpbi5zZXR0aW5ncy5zaG93QWN0aXZlSW5kaWNhdG9yKVxyXG5cdFx0XHQub25DaGFuZ2UoYXN5bmMgKHZhbHVlKSA9PiB7XHJcblx0XHRcdCAgdGhpcy5wbHVnaW4uc2V0dGluZ3Muc2hvd0FjdGl2ZUluZGljYXRvciA9IHZhbHVlO1xyXG5cdFx0XHQgIGF3YWl0IHRoaXMucGx1Z2luLnNhdmVTZXR0aW5ncygpO1xyXG5cdFx0XHR9KVxyXG5cdFx0KTtcclxuICBcclxuXHQgIC8vIEluZGljYXRvciBmb250IHNpemUgc2V0dGluZyAob25seSBzaG93IGlmIGluZGljYXRvciBpcyBlbmFibGVkKVxyXG5cdCAgaWYgKHRoaXMucGx1Z2luLnNldHRpbmdzLnNob3dBY3RpdmVJbmRpY2F0b3IpIHtcclxuXHRcdG5ldyBTZXR0aW5nKGNvbnRhaW5lckVsKVxyXG5cdFx0ICAuc2V0TmFtZShcIkluZGljYXRvciBGb250IFNpemVcIilcclxuXHRcdCAgLnNldERlc2MoXCJBY3RpdmUgaW5kaWNhdG9yIGljb24gc2l6ZSBpbiBwaXhlbHNcIilcclxuXHRcdCAgLmFkZFRleHQoKHRleHQpID0+XHJcblx0XHRcdHRleHRcclxuXHRcdFx0ICAuc2V0UGxhY2Vob2xkZXIoXCIxMFwiKVxyXG5cdFx0XHQgIC5zZXRWYWx1ZShTdHJpbmcodGhpcy5wbHVnaW4uc2V0dGluZ3MuaW5kaWNhdG9yRm9udFNpemUpKVxyXG5cdFx0XHQgIC5vbkNoYW5nZShhc3luYyAodmFsdWUpID0+IHtcclxuXHRcdFx0XHR0aGlzLnBsdWdpbi5zZXR0aW5ncy5pbmRpY2F0b3JGb250U2l6ZSA9IHBhcnNlSW50KHZhbHVlKSB8fCAxMDtcclxuXHRcdFx0XHRhd2FpdCB0aGlzLnBsdWdpbi5zYXZlU2V0dGluZ3MoKTtcclxuXHRcdFx0ICB9KVxyXG5cdFx0ICApO1xyXG5cdCAgfVxyXG4gIFxyXG5cdCAgLy8gU3RhdHVzIGJhciBlbnRyaWVzXHJcblx0ICBjb250YWluZXJFbC5jcmVhdGVFbChcImgzXCIsIHsgdGV4dDogXCJTdGF0dXMgQmFyIEVudHJpZXNcIiB9KTtcclxuXHQgIGNvbnRhaW5lckVsLmNyZWF0ZUVsKFwicFwiLCB7XHJcblx0XHR0ZXh0OiBcIkRyYWcgdGhlIFx1MjYzMCBoYW5kbGUgdG8gcmVvcmRlciBlbnRyaWVzXCIsXHJcblx0XHRjbHM6IFwic2V0dGluZy1pdGVtLWRlc2NyaXB0aW9uXCIsXHJcblx0ICB9KTtcclxuICBcclxuXHQgIGNvbnN0IGVudHJpZXNDb250YWluZXIgPSBjb250YWluZXJFbC5jcmVhdGVEaXYoXCJzdGF0dXMtYmFyLWVudHJpZXNcIik7XHJcblx0ICB0aGlzLmRpc3BsYXlTdGF0dXNCYXJFbnRyaWVzKGVudHJpZXNDb250YWluZXIpO1xyXG4gIFxyXG5cdCAgbmV3IFNldHRpbmcoY29udGFpbmVyRWwpLmFkZEJ1dHRvbigoYnV0dG9uKSA9PlxyXG5cdFx0YnV0dG9uLnNldEJ1dHRvblRleHQoXCIrIEFkZCBFbnRyeVwiKS5vbkNsaWNrKCgpID0+IHtcclxuXHRcdCAgY29uc3QgbmV3RW50cnk6IFN0YXR1c0JhckVudHJ5ID0ge1xyXG5cdFx0XHRpZDogZ2VuZXJhdGVVVUlEKCksXHJcblx0XHRcdHRpdGxlOiBcIldvcmRzOiBcIixcclxuXHRcdFx0dHlwZTogXCJjb3VudFwiLFxyXG5cdFx0XHRyYW5nZTogXCJkYXlcIixcclxuXHRcdFx0ZGlzcGxheVR5cGU6IFwidG90YWxcIixcclxuXHRcdFx0b3JkZXI6IHRoaXMucGx1Z2luLnNldHRpbmdzLnN0YXR1c0JhckVudHJpZXMubGVuZ3RoLFxyXG5cdFx0ICB9O1xyXG5cdFx0ICB0aGlzLnBsdWdpbi5zZXR0aW5ncy5zdGF0dXNCYXJFbnRyaWVzLnB1c2gobmV3RW50cnkpO1xyXG5cdFx0ICB0aGlzLnBsdWdpbi5zYXZlU2V0dGluZ3MoKTtcclxuXHRcdCAgdGhpcy5kaXNwbGF5KCk7XHJcblx0XHR9KVxyXG5cdCAgKTtcclxuXHR9XHJcbiAgXHJcblx0ZGlzcGxheVN0YXR1c0JhckVudHJpZXMoY29udGFpbmVyOiBIVE1MRWxlbWVudCkge1xyXG5cdCAgY29udGFpbmVyLmVtcHR5KCk7XHJcbiAgXHJcblx0ICAvLyBTb3J0IGVudHJpZXMgYnkgb3JkZXIgYmVmb3JlIGRpc3BsYXlpbmdcclxuXHQgIGNvbnN0IHNvcnRlZEVudHJpZXMgPSBbLi4udGhpcy5wbHVnaW4uc2V0dGluZ3Muc3RhdHVzQmFyRW50cmllc10uc29ydChcclxuXHRcdChhLCBiKSA9PiBhLm9yZGVyIC0gYi5vcmRlclxyXG5cdCAgKTtcclxuICBcclxuXHQgIGZvciAoY29uc3QgZW50cnkgb2Ygc29ydGVkRW50cmllcykge1xyXG5cdFx0Y29uc3QgZW50cnlSb3cgPSBjb250YWluZXIuY3JlYXRlRGl2KFwic3RhdHVzLWJhci1lbnRyeS1yb3dcIik7XHJcblx0XHRlbnRyeVJvdy5zZXRBdHRyaWJ1dGUoXCJkYXRhLWVudHJ5LWlkXCIsIGVudHJ5LmlkKTtcclxuICBcclxuXHRcdC8vIERyYWcgaGFuZGxlIHdpdGggYWN0dWFsIGRyYWcgZnVuY3Rpb25hbGl0eVxyXG5cdFx0Y29uc3QgZHJhZ0hhbmRsZSA9IGVudHJ5Um93LmNyZWF0ZURpdihcImRyYWctaGFuZGxlXCIpO1xyXG5cdFx0ZHJhZ0hhbmRsZS5zZXRUZXh0KFwiXHUyNjMwXCIpO1xyXG5cdFx0ZHJhZ0hhbmRsZS5zZXRBdHRyaWJ1dGUoXCJkcmFnZ2FibGVcIiwgXCJ0cnVlXCIpO1xyXG4gIFxyXG5cdFx0Ly8gTWFrZSB0aGUgZW50aXJlIHJvdyBkcmFnZ2FibGUgdmlhIHRoZSBoYW5kbGVcclxuXHRcdGRyYWdIYW5kbGUuYWRkRXZlbnRMaXN0ZW5lcihcImRyYWdzdGFydFwiLCAoZSkgPT4ge1xyXG5cdFx0ICB0aGlzLmRyYWdnZWRFbnRyeSA9IGVudHJ5O1xyXG5cdFx0ICBlbnRyeVJvdy5hZGRDbGFzcyhcImRyYWdnaW5nXCIpO1xyXG5cdFx0ICBlLmRhdGFUcmFuc2Zlcj8uc2V0RGF0YShcInRleHQvcGxhaW5cIiwgZW50cnkuaWQpO1xyXG5cdFx0fSk7XHJcbiAgXHJcblx0XHRkcmFnSGFuZGxlLmFkZEV2ZW50TGlzdGVuZXIoXCJkcmFnZW5kXCIsICgpID0+IHtcclxuXHRcdCAgdGhpcy5kcmFnZ2VkRW50cnkgPSBudWxsO1xyXG5cdFx0ICBlbnRyeVJvdy5yZW1vdmVDbGFzcyhcImRyYWdnaW5nXCIpO1xyXG5cdFx0ICBjb250YWluZXJcclxuXHRcdFx0LnF1ZXJ5U2VsZWN0b3JBbGwoXCIuc3RhdHVzLWJhci1lbnRyeS1yb3dcIilcclxuXHRcdFx0LmZvckVhY2goKGVsKSA9PiBlbC5yZW1vdmVDbGFzcyhcImRyYWctb3ZlclwiKSk7XHJcblx0XHR9KTtcclxuICBcclxuXHRcdGVudHJ5Um93LmFkZEV2ZW50TGlzdGVuZXIoXCJkcmFnb3ZlclwiLCAoZSkgPT4ge1xyXG5cdFx0ICBlLnByZXZlbnREZWZhdWx0KCk7XHJcblx0XHQgIGlmICh0aGlzLmRyYWdnZWRFbnRyeSAmJiB0aGlzLmRyYWdnZWRFbnRyeS5pZCAhPT0gZW50cnkuaWQpIHtcclxuXHRcdFx0ZW50cnlSb3cuYWRkQ2xhc3MoXCJkcmFnLW92ZXJcIik7XHJcblx0XHQgIH1cclxuXHRcdH0pO1xyXG4gIFxyXG5cdFx0ZW50cnlSb3cuYWRkRXZlbnRMaXN0ZW5lcihcImRyYWdsZWF2ZVwiLCAoKSA9PiB7XHJcblx0XHQgIGVudHJ5Um93LnJlbW92ZUNsYXNzKFwiZHJhZy1vdmVyXCIpO1xyXG5cdFx0fSk7XHJcbiAgXHJcblx0XHRlbnRyeVJvdy5hZGRFdmVudExpc3RlbmVyKFwiZHJvcFwiLCBhc3luYyAoZSkgPT4ge1xyXG5cdFx0ICBlLnByZXZlbnREZWZhdWx0KCk7XHJcblx0XHQgIGVudHJ5Um93LnJlbW92ZUNsYXNzKFwiZHJhZy1vdmVyXCIpO1xyXG4gIFxyXG5cdFx0ICBpZiAodGhpcy5kcmFnZ2VkRW50cnkgJiYgdGhpcy5kcmFnZ2VkRW50cnkuaWQgIT09IGVudHJ5LmlkKSB7XHJcblx0XHRcdC8vIFN3YXAgb3JkZXJzXHJcblx0XHRcdGNvbnN0IGRyYWdnZWRPcmRlciA9IHRoaXMuZHJhZ2dlZEVudHJ5Lm9yZGVyO1xyXG5cdFx0XHRjb25zdCB0YXJnZXRPcmRlciA9IGVudHJ5Lm9yZGVyO1xyXG4gIFxyXG5cdFx0XHQvLyBGaW5kIGVudHJpZXMgYW5kIHVwZGF0ZSB0aGVpciBvcmRlcnNcclxuXHRcdFx0Y29uc3QgZW50cmllcyA9IHRoaXMucGx1Z2luLnNldHRpbmdzLnN0YXR1c0JhckVudHJpZXM7XHJcblx0XHRcdGNvbnN0IGRyYWdnZWRJZHggPSBlbnRyaWVzLmZpbmRJbmRleChcclxuXHRcdFx0ICAoZSkgPT4gZS5pZCA9PT0gdGhpcy5kcmFnZ2VkRW50cnkhLmlkXHJcblx0XHRcdCk7XHJcblx0XHRcdGNvbnN0IHRhcmdldElkeCA9IGVudHJpZXMuZmluZEluZGV4KChlKSA9PiBlLmlkID09PSBlbnRyeS5pZCk7XHJcbiAgXHJcblx0XHRcdGlmIChkcmFnZ2VkSWR4ICE9PSAtMSAmJiB0YXJnZXRJZHggIT09IC0xKSB7XHJcblx0XHRcdCAgLy8gUmVvcmRlcjogaW5zZXJ0IGRyYWdnZWQgaXRlbSBhdCB0YXJnZXQgcG9zaXRpb25cclxuXHRcdFx0ICBjb25zdCBbZHJhZ2dlZEl0ZW1dID0gZW50cmllcy5zcGxpY2UoZHJhZ2dlZElkeCwgMSk7XHJcblx0XHRcdCAgY29uc3QgbmV3VGFyZ2V0SWR4ID0gZW50cmllcy5maW5kSW5kZXgoKGUpID0+IGUuaWQgPT09IGVudHJ5LmlkKTtcclxuXHRcdFx0ICBlbnRyaWVzLnNwbGljZShcclxuXHRcdFx0XHRuZXdUYXJnZXRJZHggKyAoZHJhZ2dlZE9yZGVyIDwgdGFyZ2V0T3JkZXIgPyAxIDogMCksXHJcblx0XHRcdFx0MCxcclxuXHRcdFx0XHRkcmFnZ2VkSXRlbVxyXG5cdFx0XHQgICk7XHJcbiAgXHJcblx0XHRcdCAgLy8gVXBkYXRlIGFsbCBvcmRlciB2YWx1ZXNcclxuXHRcdFx0ICBlbnRyaWVzLmZvckVhY2goKGUsIGlkeCkgPT4ge1xyXG5cdFx0XHRcdGUub3JkZXIgPSBpZHg7XHJcblx0XHRcdCAgfSk7XHJcbiAgXHJcblx0XHRcdCAgYXdhaXQgdGhpcy5wbHVnaW4uc2F2ZVNldHRpbmdzKCk7XHJcblx0XHRcdCAgdGhpcy5kaXNwbGF5KCk7XHJcblx0XHRcdH1cclxuXHRcdCAgfVxyXG5cdFx0fSk7XHJcbiAgXHJcblx0XHQvLyBUaXRsZSBmaWVsZFxyXG5cdFx0Y29uc3QgdGl0bGVGaWVsZCA9IGVudHJ5Um93LmNyZWF0ZURpdigpO1xyXG5cdFx0dGl0bGVGaWVsZC5jcmVhdGVFbChcImxhYmVsXCIsIHsgdGV4dDogXCJUaXRsZVwiIH0pO1xyXG5cdFx0Y29uc3QgdGl0bGVJbnB1dCA9IHRpdGxlRmllbGQuY3JlYXRlRWwoXCJpbnB1dFwiLCB7IHR5cGU6IFwidGV4dFwiIH0pO1xyXG5cdFx0dGl0bGVJbnB1dC52YWx1ZSA9IGVudHJ5LnRpdGxlO1xyXG5cdFx0dGl0bGVJbnB1dC5hZGRFdmVudExpc3RlbmVyKFwiY2hhbmdlXCIsIGFzeW5jICgpID0+IHtcclxuXHRcdCAgZW50cnkudGl0bGUgPSB0aXRsZUlucHV0LnZhbHVlO1xyXG5cdFx0ICBhd2FpdCB0aGlzLnBsdWdpbi5zYXZlU2V0dGluZ3MoKTtcclxuXHRcdH0pO1xyXG4gIFxyXG5cdFx0Ly8gUmFuZ2UgZHJvcGRvd25cclxuXHRcdGNvbnN0IHJhbmdlRmllbGQgPSBlbnRyeVJvdy5jcmVhdGVEaXYoKTtcclxuXHRcdGNvbnN0IGlzUmFuZ2VEaXNhYmxlZCA9XHJcblx0XHQgIGVudHJ5LmRpc3BsYXlUeXBlID09PSBcIm5vdGVcIiB8fCBlbnRyeS5kaXNwbGF5VHlwZSA9PT0gXCJ2YXVsdFwiO1xyXG5cdFx0aWYgKGlzUmFuZ2VEaXNhYmxlZCkge1xyXG5cdFx0ICByYW5nZUZpZWxkLmFkZENsYXNzKFwiZmllbGQtZGlzYWJsZWRcIik7XHJcblx0XHR9XHJcblx0XHRyYW5nZUZpZWxkLmNyZWF0ZUVsKFwibGFiZWxcIiwgeyB0ZXh0OiBcIlJhbmdlXCIgfSk7XHJcblx0XHRjb25zdCByYW5nZVNlbGVjdCA9IHJhbmdlRmllbGQuY3JlYXRlRWwoXCJzZWxlY3RcIik7XHJcblx0XHRyYW5nZVNlbGVjdC5kaXNhYmxlZCA9IGlzUmFuZ2VEaXNhYmxlZDtcclxuXHRcdGNvbnN0IHJhbmdlT3B0aW9ucyA9IHtcclxuXHRcdCAgc2Vzc2lvbjogXCJTZXNzaW9uXCIsXHJcblx0XHQgIGhvdXI6IFwiSG91clwiLFxyXG5cdFx0ICBkYXk6IFwiRGF5XCIsXHJcblx0XHQgIHdlZWs6IFwiV2Vla1wiLFxyXG5cdFx0ICBtb250aDogXCJNb250aFwiLFxyXG5cdFx0ICBxdWFydGVyOiBcIlF1YXJ0ZXJcIixcclxuXHRcdCAgeWVhcjogXCJZZWFyXCIsXHJcblx0XHQgIHRvdGFsOiBcIlRvdGFsXCIsXHJcblx0XHQgIGxhc3QyNGg6IFwiTGFzdCAyNGhcIixcclxuXHRcdCAgbGFzdDdkOiBcIkxhc3QgN2RcIixcclxuXHRcdCAgbGFzdDMwZDogXCJMYXN0IDMwZFwiLFxyXG5cdFx0ICBsYXN0OTBkOiBcIkxhc3QgOTBkXCIsXHJcblx0XHQgIGxhc3QzNjVkOiBcIkxhc3QgMzY1ZFwiLFxyXG5cdFx0fTtcclxuXHRcdGZvciAoY29uc3QgW3ZhbHVlLCBsYWJlbF0gb2YgT2JqZWN0LmVudHJpZXMocmFuZ2VPcHRpb25zKSkge1xyXG5cdFx0ICBjb25zdCBvcHRpb24gPSByYW5nZVNlbGVjdC5jcmVhdGVFbChcIm9wdGlvblwiLCB7IHZhbHVlLCB0ZXh0OiBsYWJlbCB9KTtcclxuXHRcdCAgaWYgKHZhbHVlID09PSBlbnRyeS5yYW5nZSkgb3B0aW9uLnNlbGVjdGVkID0gdHJ1ZTtcclxuXHRcdH1cclxuXHRcdHJhbmdlU2VsZWN0LmFkZEV2ZW50TGlzdGVuZXIoXCJjaGFuZ2VcIiwgYXN5bmMgKCkgPT4ge1xyXG5cdFx0ICBlbnRyeS5yYW5nZSA9IHJhbmdlU2VsZWN0LnZhbHVlIGFzIFN0YXR1c0JhckVudHJ5W1wicmFuZ2VcIl07XHJcblx0XHQgIGF3YWl0IHRoaXMucGx1Z2luLnNhdmVTZXR0aW5ncygpO1xyXG5cdFx0fSk7XHJcbiAgXHJcblx0XHQvLyBEaXNwbGF5IFR5cGUgZHJvcGRvd25cclxuXHRcdGNvbnN0IGRpc3BsYXlGaWVsZCA9IGVudHJ5Um93LmNyZWF0ZURpdigpO1xyXG5cdFx0ZGlzcGxheUZpZWxkLmNyZWF0ZUVsKFwibGFiZWxcIiwgeyB0ZXh0OiBcIkRpc3BsYXkgVHlwZVwiIH0pO1xyXG5cdFx0Y29uc3QgZGlzcGxheVNlbGVjdCA9IGRpc3BsYXlGaWVsZC5jcmVhdGVFbChcInNlbGVjdFwiKTtcclxuXHRcdGNvbnN0IGRpc3BsYXlPcHRpb25zID0ge1xyXG5cdFx0ICB0b3RhbDogXCJUb3RhbFwiLFxyXG5cdFx0ICBhY3RpdmVBdmVyYWdlOiBcIkFjdGl2ZSBBdmVyYWdlXCIsXHJcblx0XHQgIHBhY2U6IFwiUGFjZVwiLFxyXG5cdFx0ICBub3RlOiBcIk5vdGVcIixcclxuXHRcdCAgdmF1bHQ6IFwiVmF1bHRcIixcclxuXHRcdH07XHJcblx0XHRmb3IgKGNvbnN0IFt2YWx1ZSwgbGFiZWxdIG9mIE9iamVjdC5lbnRyaWVzKGRpc3BsYXlPcHRpb25zKSkge1xyXG5cdFx0ICBjb25zdCBvcHRpb24gPSBkaXNwbGF5U2VsZWN0LmNyZWF0ZUVsKFwib3B0aW9uXCIsIHsgdmFsdWUsIHRleHQ6IGxhYmVsIH0pO1xyXG5cdFx0ICBpZiAodmFsdWUgPT09IGVudHJ5LmRpc3BsYXlUeXBlKSBvcHRpb24uc2VsZWN0ZWQgPSB0cnVlO1xyXG5cdFx0fVxyXG5cdFx0ZGlzcGxheVNlbGVjdC5hZGRFdmVudExpc3RlbmVyKFwiY2hhbmdlXCIsIGFzeW5jICgpID0+IHtcclxuXHRcdCAgZW50cnkuZGlzcGxheVR5cGUgPVxyXG5cdFx0XHRkaXNwbGF5U2VsZWN0LnZhbHVlIGFzIFN0YXR1c0JhckVudHJ5W1wiZGlzcGxheVR5cGVcIl07XHJcblx0XHQgIGF3YWl0IHRoaXMucGx1Z2luLnNhdmVTZXR0aW5ncygpO1xyXG5cdFx0ICB0aGlzLmRpc3BsYXkoKTtcclxuXHRcdH0pO1xyXG4gIFxyXG5cdFx0Ly8gQXZlcmFnZSBJbnRlcnZhbCAob25seSBmb3IgYWN0aXZlQXZlcmFnZSlcclxuXHRcdGNvbnN0IGludGVydmFsRmllbGQgPSBlbnRyeVJvdy5jcmVhdGVEaXYoKTtcclxuXHRcdGlmIChlbnRyeS5kaXNwbGF5VHlwZSA9PT0gXCJhY3RpdmVBdmVyYWdlXCIpIHtcclxuXHRcdCAgaW50ZXJ2YWxGaWVsZC5jcmVhdGVFbChcImxhYmVsXCIsIHsgdGV4dDogXCJJbnRlcnZhbFwiIH0pO1xyXG5cdFx0ICBjb25zdCBpbnRlcnZhbFNlbGVjdCA9IGludGVydmFsRmllbGQuY3JlYXRlRWwoXCJzZWxlY3RcIik7XHJcblx0XHQgIGNvbnN0IGludGVydmFsT3B0aW9ucyA9IHtcclxuXHRcdFx0c2Vzc2lvbjogXCJTZXNzaW9uXCIsXHJcblx0XHRcdG1pbnV0ZTogXCJNaW51dGVcIixcclxuXHRcdFx0aG91cjogXCJIb3VyXCIsXHJcblx0XHRcdGRheTogXCJEYXlcIixcclxuXHRcdFx0d2VlazogXCJXZWVrXCIsXHJcblx0XHRcdG1vbnRoOiBcIk1vbnRoXCIsXHJcblx0XHRcdHllYXI6IFwiWWVhclwiLFxyXG5cdFx0ICB9O1xyXG5cdFx0ICBmb3IgKGNvbnN0IFt2YWx1ZSwgbGFiZWxdIG9mIE9iamVjdC5lbnRyaWVzKGludGVydmFsT3B0aW9ucykpIHtcclxuXHRcdFx0Y29uc3Qgb3B0aW9uID0gaW50ZXJ2YWxTZWxlY3QuY3JlYXRlRWwoXCJvcHRpb25cIiwge1xyXG5cdFx0XHQgIHZhbHVlLFxyXG5cdFx0XHQgIHRleHQ6IGxhYmVsLFxyXG5cdFx0XHR9KTtcclxuXHRcdFx0aWYgKHZhbHVlID09PSAoZW50cnkuYXZlcmFnZUludGVydmFsIHx8IFwiZGF5XCIpKVxyXG5cdFx0XHQgIG9wdGlvbi5zZWxlY3RlZCA9IHRydWU7XHJcblx0XHQgIH1cclxuXHRcdCAgaW50ZXJ2YWxTZWxlY3QuYWRkRXZlbnRMaXN0ZW5lcihcImNoYW5nZVwiLCBhc3luYyAoKSA9PiB7XHJcblx0XHRcdGVudHJ5LmF2ZXJhZ2VJbnRlcnZhbCA9XHJcblx0XHRcdCAgaW50ZXJ2YWxTZWxlY3QudmFsdWUgYXMgU3RhdHVzQmFyRW50cnlbXCJhdmVyYWdlSW50ZXJ2YWxcIl07XHJcblx0XHRcdGF3YWl0IHRoaXMucGx1Z2luLnNhdmVTZXR0aW5ncygpO1xyXG5cdFx0ICB9KTtcclxuXHRcdH0gZWxzZSB7XHJcblx0XHQgIC8vIEVtcHR5IHBsYWNlaG9sZGVyIHRvIG1haW50YWluIGdyaWQgbGF5b3V0XHJcblx0XHQgIGludGVydmFsRmllbGQuY3JlYXRlRWwoXCJsYWJlbFwiLCB7IHRleHQ6IFwiIFwiIH0pO1xyXG5cdFx0ICBpbnRlcnZhbEZpZWxkLnN0eWxlLnZpc2liaWxpdHkgPSBcImhpZGRlblwiO1xyXG5cdFx0fVxyXG4gIFxyXG5cdFx0Ly8gVGl0bGUgcG9zaXRpb24gdG9nZ2xlXHJcblx0XHRjb25zdCBwb3NpdGlvbkZpZWxkID0gZW50cnlSb3cuY3JlYXRlRGl2KCk7XHJcblx0XHRwb3NpdGlvbkZpZWxkLmNyZWF0ZUVsKFwibGFiZWxcIiwgeyB0ZXh0OiBcIlRpdGxlIEFmdGVyXCIgfSk7XHJcblx0XHRjb25zdCBwb3NpdGlvbkNoZWNrYm94ID0gcG9zaXRpb25GaWVsZC5jcmVhdGVFbChcImlucHV0XCIsIHtcclxuXHRcdCAgdHlwZTogXCJjaGVja2JveFwiLFxyXG5cdFx0fSk7XHJcblx0XHRwb3NpdGlvbkNoZWNrYm94LmNoZWNrZWQgPSBlbnRyeS50aXRsZUFmdGVyVmFsdWUgfHwgZmFsc2U7XHJcblx0XHRwb3NpdGlvbkNoZWNrYm94LmFkZEV2ZW50TGlzdGVuZXIoXCJjaGFuZ2VcIiwgYXN5bmMgKCkgPT4ge1xyXG5cdFx0ICBlbnRyeS50aXRsZUFmdGVyVmFsdWUgPSBwb3NpdGlvbkNoZWNrYm94LmNoZWNrZWQ7XHJcblx0XHQgIGF3YWl0IHRoaXMucGx1Z2luLnNhdmVTZXR0aW5ncygpO1xyXG5cdFx0fSk7XHJcbiAgXHJcblx0XHQvLyBEZWxldGUgYnV0dG9uXHJcblx0XHRjb25zdCBkZWxldGVCdG4gPSBlbnRyeVJvdy5jcmVhdGVFbChcImJ1dHRvblwiLCB7XHJcblx0XHQgIHRleHQ6IFwiXHUwMEQ3XCIsXHJcblx0XHQgIGNsczogXCJkZWxldGUtYnRuXCIsXHJcblx0XHR9KTtcclxuXHRcdGRlbGV0ZUJ0bi5hZGRFdmVudExpc3RlbmVyKFwiY2xpY2tcIiwgYXN5bmMgKCkgPT4ge1xyXG5cdFx0ICB0aGlzLnBsdWdpbi5zZXR0aW5ncy5zdGF0dXNCYXJFbnRyaWVzID1cclxuXHRcdFx0dGhpcy5wbHVnaW4uc2V0dGluZ3Muc3RhdHVzQmFyRW50cmllcy5maWx0ZXIoXHJcblx0XHRcdCAgKGUpID0+IGUuaWQgIT09IGVudHJ5LmlkXHJcblx0XHRcdCk7XHJcblx0XHQgIC8vIFJlLWluZGV4IG9yZGVyc1xyXG5cdFx0ICB0aGlzLnBsdWdpbi5zZXR0aW5ncy5zdGF0dXNCYXJFbnRyaWVzLmZvckVhY2goKGUsIGlkeCkgPT4ge1xyXG5cdFx0XHRlLm9yZGVyID0gaWR4O1xyXG5cdFx0ICB9KTtcclxuXHRcdCAgYXdhaXQgdGhpcy5wbHVnaW4uc2F2ZVNldHRpbmdzKCk7XHJcblx0XHQgIHRoaXMuZGlzcGxheSgpO1xyXG5cdFx0fSk7XHJcblx0ICB9XHJcblx0fVxyXG4gIH1cbiIsICJleHBvcnQgZnVuY3Rpb24gY291bnRXb3Jkc0luVGV4dCh0ZXh0OiBzdHJpbmcpOiBudW1iZXIge1xuICBpZiAoIXRleHQgfHwgdGV4dC50cmltKCkubGVuZ3RoID09PSAwKSByZXR1cm4gMDtcblxuICByZXR1cm4gdGV4dFxuICAgIC50cmltKClcbiAgICAuc3BsaXQoL1xccysvKVxuICAgIC5maWx0ZXIoKHdvcmQpID0+IHdvcmQubGVuZ3RoID4gMCkubGVuZ3RoO1xufVxuIl0sCiAgIm1hcHBpbmdzIjogIjs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUEsc0JBU1M7OztBQ1RGLFNBQVMsaUJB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
