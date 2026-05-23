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

// src/database.ts
var DATE_KEY_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
function isPlainObject(value) {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
function isFiniteNonNegativeNumber(value) {
  return typeof value === "number" && Number.isFinite(value) && value >= 0;
}
function isValidDateKey(date) {
  if (!DATE_KEY_PATTERN.test(date)) return false;
  const parsed = /* @__PURE__ */ new Date(`${date}T00:00:00.000Z`);
  if (Number.isNaN(parsed.getTime())) return false;
  return parsed.toISOString().startsWith(date);
}
function isDatabaseSchema(value) {
  if (!isPlainObject(value)) return false;
  for (const [date, sessions] of Object.entries(value)) {
    if (!isValidDateKey(date) || !Array.isArray(sessions)) return false;
    for (const session of sessions) {
      if (!isPlainObject(session)) return false;
      const metrics = session.metrics;
      if (!isPlainObject(metrics)) return false;
      if (session.schemaVersion !== 1) return false;
      if (typeof session.session !== "string" || session.session.length === 0) {
        return false;
      }
      if (typeof session.start !== "string" || Number.isNaN(Date.parse(session.start))) {
        return false;
      }
      if (session.type !== "count") return false;
      if (!isFiniteNonNegativeNumber(metrics.wordCount)) return false;
      if (!isFiniteNonNegativeNumber(metrics.duration)) return false;
    }
  }
  return true;
}
function parseDatabaseJson(text) {
  const parsed = JSON.parse(text);
  if (!isDatabaseSchema(parsed)) {
    throw new Error("Invalid WordsCount database schema");
  }
  return parsed;
}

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
    // Track paste events to ignore pasted content without discarding large typed edits.
    this.pasteIgnoreUntil = 0;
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
      this.markPasteEvent();
    });
    this.registerDomEvent(document, "beforeinput", (event) => {
      if (event.inputType === "insertFromPaste") {
        this.markPasteEvent();
      }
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
				  align-items: center !important;
				  justify-content: center !important;
				  height: 100% !important;
				  line-height: 1 !important;
			  }
			  
			  .effort-counter-indicator span {
				  display: inline-flex !important;
				  align-items: center !important;
				  justify-content: center !important;
				  width: 1em !important;
				  height: 1em !important;
				  line-height: 1 !important;
				  transform: translateY(3px) !important;
			  }
			  
			  .effort-counter-indicator-dot {
				  display: block !important;
				  width: 0.62em !important;
				  height: 0.62em !important;
				  border-radius: 999px !important;
				  background-color: currentColor !important;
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
    if (this.isRecentPasteEvent()) {
      this.lastContentMap.set(filePath, content);
      this.invalidateNoteCache(filePath);
      this.invalidateVaultCache();
      return;
    }
    const diff = wordCount - lastWordCount;
    if (wordCount > lastWordCount) {
      this.memoryWordCount += diff;
      this.invalidateCache();
      this.updateStatusBar();
    }
    this.lastContentMap.set(filePath, content);
    this.invalidateNoteCache(filePath);
    this.invalidateVaultCache();
  }
  markPasteEvent() {
    this.pasteIgnoreUntil = Date.now() + 1e3;
  }
  isRecentPasteEvent() {
    return Date.now() <= this.pasteIgnoreUntil;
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
        this.database = parseDatabaseJson(data);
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
    indicatorSpan.createDiv("effort-counter-indicator-dot");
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
  parsePixelSize(value, fallback, min, max) {
    const parsed = Number(value);
    if (!Number.isInteger(parsed) || parsed < min || parsed > max) {
      new import_obsidian.Notice(`Enter a whole number from ${min} to ${max}`);
      return null;
    }
    return parsed || fallback;
  }
  isValidCssColor(value) {
    return value === "transparent" || CSS.supports("color", value);
  }
  async updateColorSetting(value, fallback, assign) {
    const nextValue = value.trim() || fallback;
    if (!this.isValidCssColor(nextValue)) {
      new import_obsidian.Notice("Enter a valid CSS color, such as #dcddde or transparent");
      return;
    }
    assign(nextValue);
    await this.plugin.saveSettings();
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
              const data = parseDatabaseJson(text);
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
        const size = this.parsePixelSize(value, 14, 8, 48);
        if (size === null) return;
        this.plugin.settings.fontSize = size;
        await this.plugin.saveSettings();
      })
    );
    new import_obsidian.Setting(containerEl).setName("Data Font Size").setDesc("Status bar data/number font size in pixels").addText(
      (text) => text.setPlaceholder("14").setValue(String(this.plugin.settings.dataFontSize)).onChange(async (value) => {
        const size = this.parsePixelSize(value, 14, 8, 64);
        if (size === null) return;
        this.plugin.settings.dataFontSize = size;
        await this.plugin.saveSettings();
      })
    );
    new import_obsidian.Setting(containerEl).setName("Font Color").setDesc("Status bar text color").addText(
      (text) => text.setPlaceholder("#dcddde").setValue(this.plugin.settings.fontColor).onChange(async (value) => {
        await this.updateColorSetting(value, DEFAULT_SETTINGS.fontColor, (nextValue) => {
          this.plugin.settings.fontColor = nextValue;
        });
      })
    );
    new import_obsidian.Setting(containerEl).setName("Background Color").setDesc("Status bar background color").addText(
      (text) => text.setPlaceholder("transparent").setValue(this.plugin.settings.backgroundColor).onChange(async (value) => {
        await this.updateColorSetting(
          value,
          DEFAULT_SETTINGS.backgroundColor,
          (nextValue) => {
            this.plugin.settings.backgroundColor = nextValue;
          }
        );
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
          const size = this.parsePixelSize(value, 10, 4, 32);
          if (size === null) return;
          this.plugin.settings.indicatorFontSize = size;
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
//# sourceMappingURL=data:application/json;base64,ewogICJ2ZXJzaW9uIjogMywKICAic291cmNlcyI6IFsibWFpbi50cyIsICJkYXRhYmFzZS50cyIsICJ3b3JkLWNvdW50LnRzIl0sCiAgInNvdXJjZXNDb250ZW50IjogWyJpbXBvcnQge1xyXG5cdEFwcCxcblx0TWFya2Rvd25GaWxlSW5mbyxcblx0UGx1Z2luLFxuXHRQbHVnaW5TZXR0aW5nVGFiLFxyXG5cdFNldHRpbmcsXHJcblx0Tm90aWNlLFxyXG5cdEVkaXRvcixcclxuXHRNYXJrZG93blZpZXcsXG4gIH0gZnJvbSBcIm9ic2lkaWFuXCI7XG5pbXBvcnQgeyBEYXRhYmFzZVNjaGVtYSwgcGFyc2VEYXRhYmFzZUpzb24sIFNlc3Npb25EYXRhIH0gZnJvbSBcIi4vZGF0YWJhc2VcIjtcbmltcG9ydCB7IGNvdW50V29yZHNJblRleHQgfSBmcm9tIFwiLi93b3JkLWNvdW50XCI7XG4gIFxyXG4gIC8vIFNpbXBsZSBVVUlEIGdlbmVyYXRvciAtIG5vIGV4dGVybmFsIGRlcGVuZGVuY2llcyBuZWVkZWRcclxuICBmdW5jdGlvbiBnZW5lcmF0ZVVVSUQoKTogc3RyaW5nIHtcclxuXHRyZXR1cm4gXCJ4eHh4eHh4eC14eHh4LTR4eHgteXh4eC14eHh4eHh4eHh4eHhcIi5yZXBsYWNlKC9beHldL2csIGZ1bmN0aW9uIChjKSB7XHJcblx0ICBjb25zdCByID0gKE1hdGgucmFuZG9tKCkgKiAxNikgfCAwO1xyXG5cdCAgY29uc3QgdiA9IGMgPT09IFwieFwiID8gciA6IChyICYgMHgzKSB8IDB4ODtcclxuXHQgIHJldHVybiB2LnRvU3RyaW5nKDE2KTtcclxuXHR9KTtcclxuICB9XHJcbiAgXHJcbiAgLy8gSW50ZXJmYWNlc1xyXG4gIGludGVyZmFjZSBTdGF0dXNCYXJFbnRyeSB7XHJcblx0aWQ6IHN0cmluZztcclxuXHR0aXRsZTogc3RyaW5nO1xyXG5cdGljb24/OiBzdHJpbmc7XHJcblx0dHlwZTogXCJjb3VudFwiO1xyXG5cdHJhbmdlOlxyXG5cdCAgfCBcInNlc3Npb25cIlxyXG5cdCAgfCBcImhvdXJcIlxyXG5cdCAgfCBcImRheVwiXHJcblx0ICB8IFwid2Vla1wiXHJcblx0ICB8IFwibW9udGhcIlxyXG5cdCAgfCBcInF1YXJ0ZXJcIlxyXG5cdCAgfCBcInllYXJcIlxyXG5cdCAgfCBcInRvdGFsXCJcclxuXHQgIHwgXCJsYXN0MjRoXCJcclxuXHQgIHwgXCJsYXN0N2RcIlxyXG5cdCAgfCBcImxhc3QzMGRcIlxyXG5cdCAgfCBcImxhc3Q5MGRcIlxyXG5cdCAgfCBcImxhc3QzNjVkXCI7XHJcblx0ZGlzcGxheVR5cGU6IFwiYWN0aXZlQXZlcmFnZVwiIHwgXCJ0b3RhbFwiIHwgXCJwYWNlXCIgfCBcIm5vdGVcIiB8IFwidmF1bHRcIjtcclxuXHRhdmVyYWdlSW50ZXJ2YWw/OlxyXG5cdCAgfCBcInNlc3Npb25cIlxyXG5cdCAgfCBcIm1pbnV0ZVwiXHJcblx0ICB8IFwiaG91clwiXHJcblx0ICB8IFwiZGF5XCJcclxuXHQgIHwgXCJ3ZWVrXCJcclxuXHQgIHwgXCJtb250aFwiXHJcblx0ICB8IFwieWVhclwiO1xyXG5cdHRpdGxlQWZ0ZXJWYWx1ZT86IGJvb2xlYW47XHJcblx0b3JkZXI6IG51bWJlcjtcclxuICB9XHJcbiAgXHJcbiAgaW50ZXJmYWNlIFBsdWdpblNldHRpbmdzIHtcclxuXHRzdGF0dXNCYXJFbnRyaWVzOiBTdGF0dXNCYXJFbnRyeVtdO1xyXG5cdGZvbnRTaXplOiBudW1iZXI7XHJcblx0ZGF0YUZvbnRTaXplOiBudW1iZXI7XHJcblx0aW5kaWNhdG9yRm9udFNpemU6IG51bWJlcjtcclxuXHRmb250Q29sb3I6IHN0cmluZztcclxuXHRiYWNrZ3JvdW5kQ29sb3I6IHN0cmluZztcclxuXHRzaG93QWN0aXZlSW5kaWNhdG9yOiBib29sZWFuO1xyXG4gIH1cclxuICBcclxuICBjb25zdCBERUZBVUxUX1NFVFRJTkdTOiBQbHVnaW5TZXR0aW5ncyA9IHtcblx0c3RhdHVzQmFyRW50cmllczogW10sXHJcblx0Zm9udFNpemU6IDE0LFxyXG5cdGRhdGFGb250U2l6ZTogMTQsXHJcblx0aW5kaWNhdG9yRm9udFNpemU6IDEwLFxyXG5cdGZvbnRDb2xvcjogXCIjZGNkZGRlXCIsXHJcblx0YmFja2dyb3VuZENvbG9yOiBcInRyYW5zcGFyZW50XCIsXHJcblx0c2hvd0FjdGl2ZUluZGljYXRvcjogdHJ1ZSxcclxuICB9O1xyXG4gIFxyXG4gIGV4cG9ydCBkZWZhdWx0IGNsYXNzIEVmZm9ydENvdW50ZXJQbHVnaW4gZXh0ZW5kcyBQbHVnaW4ge1xyXG5cdHNldHRpbmdzITogUGx1Z2luU2V0dGluZ3M7XG5cdGRhdGFiYXNlOiBEYXRhYmFzZVNjaGVtYSA9IHt9O1xuXHRjdXJyZW50U2Vzc2lvbiE6IHN0cmluZztcblx0c2Vzc2lvblN0YXJ0VGltZSE6IG51bWJlcjtcblx0bWVtb3J5V29yZENvdW50OiBudW1iZXIgPSAwO1xuXHRsYXN0Rmx1c2hUaW1lITogbnVtYmVyO1xuXHRmbHVzaEludGVydmFsITogbnVtYmVyO1xuXHRtaWRuaWdodENoZWNrSW50ZXJ2YWwhOiBudW1iZXI7XG5cdHN0YXR1c0JhckVsZW1lbnRzOiBNYXA8c3RyaW5nLCBIVE1MRWxlbWVudD4gPSBuZXcgTWFwKCk7XHJcblx0YWN0aXZlSW5kaWNhdG9yOiBIVE1MRWxlbWVudCB8IG51bGwgPSBudWxsO1xyXG5cdGxhc3RGbHVzaFN1Y2Nlc3M6IGJvb2xlYW4gPSB0cnVlO1xyXG5cdGNvbXB1dGVkQ2FjaGU6IE1hcDxzdHJpbmcsIHsgdmFsdWU6IG51bWJlcjsgdGltZXN0YW1wOiBudW1iZXIgfT4gPSBuZXcgTWFwKCk7XHJcblx0bGFzdENvbnRlbnRNYXA6IE1hcDxzdHJpbmcsIHN0cmluZz4gPSBuZXcgTWFwKCk7XHJcblx0dG9vbHRpcEVsZW1lbnQ6IEhUTUxFbGVtZW50IHwgbnVsbCA9IG51bGw7XHJcblx0dmF1bHRXb3JkQ291bnRDYWNoZToge1xyXG5cdCAgY291bnQ6IG51bWJlcjtcclxuXHQgIHRpbWVzdGFtcDogbnVtYmVyO1xyXG5cdCAgZmlsZUNvdW50OiBudW1iZXI7XHJcblx0fSB8IG51bGwgPSBudWxsO1xyXG5cdG5vdGVXb3JkQ291bnRDYWNoZTogTWFwPHN0cmluZywgeyBjb3VudDogbnVtYmVyOyB0aW1lc3RhbXA6IG51bWJlciB9PiA9XHJcblx0ICBuZXcgTWFwKCk7XHJcblx0c2VsZWN0ZWRUZXh0V29yZENvdW50OiBudW1iZXIgfCBudWxsID0gbnVsbDtcclxuICBcclxuXHQvLyBUcmFjayBwYXN0ZSBldmVudHMgdG8gaWdub3JlIHBhc3RlZCBjb250ZW50IHdpdGhvdXQgZGlzY2FyZGluZyBsYXJnZSB0eXBlZCBlZGl0cy5cblx0cGFzdGVJZ25vcmVVbnRpbDogbnVtYmVyID0gMDtcbiAgXHJcblx0YXN5bmMgb25sb2FkKCkge1xyXG5cdCAgLy8gSW5qZWN0IENTUyBzdHlsZXNcclxuXHQgIHRoaXMuaW5qZWN0U3R5bGVzKCk7XHJcbiAgXHJcblx0ICAvLyBDcmVhdGUgdG9vbHRpcCBlbGVtZW50XHJcblx0ICB0aGlzLmNyZWF0ZVRvb2x0aXBFbGVtZW50KCk7XHJcbiAgXHJcblx0ICAvLyBTZXR0aW5ncyBzdG9yZWQgaW4gZGF0YS5qc29uIChoYW5kbGVkIGF1dG9tYXRpY2FsbHkgYnkgT2JzaWRpYW4pXHJcblx0ICBhd2FpdCB0aGlzLmxvYWRTZXR0aW5ncygpO1xyXG4gIFxyXG5cdCAgLy8gV29yZCBjb3VudCBkYXRhIHN0b3JlZCBpbiBkYXRhYmFzZS5qc29uIChtYW51YWxseSBtYW5hZ2VkKVxyXG5cdCAgYXdhaXQgdGhpcy5sb2FkRGF0YWJhc2UoKTtcclxuICBcclxuXHQgIC8vIEluaXRpYWxpemUgc2Vzc2lvblxyXG5cdCAgdGhpcy5jdXJyZW50U2Vzc2lvbiA9IGdlbmVyYXRlVVVJRCgpO1xyXG5cdCAgdGhpcy5zZXNzaW9uU3RhcnRUaW1lID0gRGF0ZS5ub3coKTtcclxuXHQgIHRoaXMubGFzdEZsdXNoVGltZSA9IERhdGUubm93KCk7XHJcbiAgXHJcblx0ICAvLyBTZXR1cCBzdGF0dXMgYmFyXHJcblx0ICB0aGlzLnNldHVwU3RhdHVzQmFyKCk7XHJcbiAgXHJcblx0ICAvLyBJbml0aWFsaXplIGJhc2VsaW5lIHdvcmQgY291bnRzIGZvciBhbGwgb3BlbiBmaWxlc1xyXG5cdCAgdGhpcy5hcHAud29ya3NwYWNlLml0ZXJhdGVBbGxMZWF2ZXMoKGxlYWYpID0+IHtcclxuXHRcdGlmIChsZWFmLnZpZXcgaW5zdGFuY2VvZiBNYXJrZG93blZpZXcpIHtcclxuXHRcdCAgY29uc3QgZWRpdG9yID0gbGVhZi52aWV3LmVkaXRvcjtcclxuXHRcdCAgY29uc3QgZmlsZVBhdGggPSBsZWFmLnZpZXcuZmlsZT8ucGF0aCB8fCBcInVua25vd25cIjtcclxuXHRcdCAgY29uc3QgY29udGVudCA9IGVkaXRvci5nZXRWYWx1ZSgpO1xyXG5cdFx0ICB0aGlzLmxhc3RDb250ZW50TWFwLnNldChmaWxlUGF0aCwgY29udGVudCk7XHJcblx0XHR9XHJcblx0ICB9KTtcclxuICBcclxuXHQgIC8vIFJlZ2lzdGVyIHBhc3RlIGV2ZW50IGhhbmRsZXIgdG8gZGV0ZWN0IHBhc3RlIG9wZXJhdGlvbnNcblx0ICB0aGlzLnJlZ2lzdGVyRG9tRXZlbnQoZG9jdW1lbnQsIFwicGFzdGVcIiwgKCkgPT4ge1xuXHRcdHRoaXMubWFya1Bhc3RlRXZlbnQoKTtcblx0ICB9KTtcblxuXHQgIHRoaXMucmVnaXN0ZXJEb21FdmVudChkb2N1bWVudCwgXCJiZWZvcmVpbnB1dFwiLCAoZXZlbnQ6IElucHV0RXZlbnQpID0+IHtcblx0XHRpZiAoZXZlbnQuaW5wdXRUeXBlID09PSBcImluc2VydEZyb21QYXN0ZVwiKSB7XG5cdFx0ICB0aGlzLm1hcmtQYXN0ZUV2ZW50KCk7XG5cdFx0fVxuXHQgIH0pO1xuICBcclxuXHQgIC8vIFJlZ2lzdGVyIGVkaXRvciBjaGFuZ2UgaGFuZGxlclxyXG5cdCAgdGhpcy5yZWdpc3RlckV2ZW50KFxyXG5cdFx0dGhpcy5hcHAud29ya3NwYWNlLm9uKFxyXG5cdFx0ICBcImVkaXRvci1jaGFuZ2VcIixcclxuXHRcdCAgKGVkaXRvcjogRWRpdG9yLCB2aWV3OiBNYXJrZG93blZpZXcgfCBNYXJrZG93bkZpbGVJbmZvKSA9PiB7XG5cdFx0XHRpZiAodmlldyBpbnN0YW5jZW9mIE1hcmtkb3duVmlldykge1xuXHRcdFx0ICB0aGlzLmhhbmRsZUVkaXRvckNoYW5nZShlZGl0b3IsIHZpZXcpO1xuXHRcdFx0fVxuXHRcdCAgfVxuXHRcdClcclxuXHQgICk7XHJcbiAgXHJcblx0ICAvLyBSZWdpc3RlciBzZWxlY3Rpb24gY2hhbmdlIGhhbmRsZXIgdmlhIGludGVydmFsXHJcblx0ICB0aGlzLnJlZ2lzdGVySW50ZXJ2YWwoXHJcblx0XHR3aW5kb3cuc2V0SW50ZXJ2YWwoKCkgPT4ge1xyXG5cdFx0ICBjb25zdCBhY3RpdmVWaWV3ID0gdGhpcy5hcHAud29ya3NwYWNlLmdldEFjdGl2ZVZpZXdPZlR5cGUoTWFya2Rvd25WaWV3KTtcclxuXHRcdCAgaWYgKGFjdGl2ZVZpZXcpIHtcclxuXHRcdFx0dGhpcy5oYW5kbGVTZWxlY3Rpb25DaGFuZ2UoYWN0aXZlVmlldy5lZGl0b3IsIGFjdGl2ZVZpZXcpO1xyXG5cdFx0ICB9XHJcblx0XHR9LCAxMDApXHJcblx0ICApO1xyXG4gIFxyXG5cdCAgLy8gUmVnaXN0ZXIgZmlsZSBvcGVuIGhhbmRsZXIgdG8gaW5pdGlhbGl6ZSBiYXNlbGluZVxyXG5cdCAgdGhpcy5yZWdpc3RlckV2ZW50KFxyXG5cdFx0dGhpcy5hcHAud29ya3NwYWNlLm9uKFwiZmlsZS1vcGVuXCIsIChmaWxlKSA9PiB7XHJcblx0XHQgIGlmIChmaWxlKSB7XHJcblx0XHRcdGNvbnN0IGxlYWYgPSB0aGlzLmFwcC53b3Jrc3BhY2UuZ2V0QWN0aXZlVmlld09mVHlwZShNYXJrZG93blZpZXcpO1xyXG5cdFx0XHRpZiAobGVhZikge1xyXG5cdFx0XHQgIGNvbnN0IGVkaXRvciA9IGxlYWYuZWRpdG9yO1xyXG5cdFx0XHQgIGNvbnN0IGZpbGVQYXRoID0gZmlsZS5wYXRoO1xyXG5cdFx0XHQgIGNvbnN0IGNvbnRlbnQgPSBlZGl0b3IuZ2V0VmFsdWUoKTtcclxuXHRcdFx0ICB0aGlzLmxhc3RDb250ZW50TWFwLnNldChmaWxlUGF0aCwgY29udGVudCk7XHJcbiAgXHJcblx0XHRcdCAgLy8gSW52YWxpZGF0ZSBub3RlIGNhY2hlIHdoZW4gc3dpdGNoaW5nIGZpbGVzXHJcblx0XHRcdCAgdGhpcy5pbnZhbGlkYXRlTm90ZUNhY2hlKGZpbGVQYXRoKTtcclxuXHRcdFx0fVxyXG5cdFx0ICB9XHJcblx0XHR9KVxyXG5cdCAgKTtcclxuICBcclxuXHQgIC8vIFJlZ2lzdGVyIHZhdWx0IGV2ZW50cyBmb3IgY2FjaGUgaW52YWxpZGF0aW9uXHJcblx0ICB0aGlzLnJlZ2lzdGVyRXZlbnQoXHJcblx0XHR0aGlzLmFwcC52YXVsdC5vbihcImNyZWF0ZVwiLCAoKSA9PiB7XHJcblx0XHQgIHRoaXMuaW52YWxpZGF0ZVZhdWx0Q2FjaGUoKTtcclxuXHRcdH0pXHJcblx0ICApO1xyXG4gIFxyXG5cdCAgdGhpcy5yZWdpc3RlckV2ZW50KFxyXG5cdFx0dGhpcy5hcHAudmF1bHQub24oXCJkZWxldGVcIiwgKCkgPT4ge1xyXG5cdFx0ICB0aGlzLmludmFsaWRhdGVWYXVsdENhY2hlKCk7XHJcblx0XHR9KVxyXG5cdCAgKTtcclxuICBcclxuXHQgIHRoaXMucmVnaXN0ZXJFdmVudChcclxuXHRcdHRoaXMuYXBwLnZhdWx0Lm9uKFwicmVuYW1lXCIsICgpID0+IHtcclxuXHRcdCAgdGhpcy5pbnZhbGlkYXRlVmF1bHRDYWNoZSgpO1xyXG5cdFx0fSlcclxuXHQgICk7XHJcbiAgXHJcblx0ICAvLyBQZXJpb2RpYyBmbHVzaCBldmVyeSA1IG1pbnV0ZXNcclxuXHQgIHRoaXMuZmx1c2hJbnRlcnZhbCA9IHdpbmRvdy5zZXRJbnRlcnZhbCgoKSA9PiB7XHJcblx0XHR0aGlzLmZsdXNoVG9EYXRhYmFzZSgpO1xyXG5cdCAgfSwgNSAqIDYwICogMTAwMCk7XHJcbiAgXHJcblx0ICAvLyBDaGVjayBmb3IgbWlkbmlnaHQgZXZlcnkgbWludXRlXHJcblx0ICB0aGlzLm1pZG5pZ2h0Q2hlY2tJbnRlcnZhbCA9IHdpbmRvdy5zZXRJbnRlcnZhbCgoKSA9PiB7XHJcblx0XHR0aGlzLmNoZWNrTWlkbmlnaHQoKTtcclxuXHQgIH0sIDYwICogMTAwMCk7XHJcbiAgXHJcblx0ICAvLyBBZGQgc2V0dGluZ3MgdGFiXHJcblx0ICB0aGlzLmFkZFNldHRpbmdUYWIobmV3IEVmZm9ydENvdW50ZXJTZXR0aW5nVGFiKHRoaXMuYXBwLCB0aGlzKSk7XHJcbiAgXHJcblx0ICAvLyBGbHVzaCBvbiB1bmxvYWRcclxuXHQgIHRoaXMucmVnaXN0ZXIoKCkgPT4ge1xyXG5cdFx0dGhpcy5mbHVzaFRvRGF0YWJhc2UoKTtcclxuXHQgIH0pO1xyXG5cdH1cclxuICBcclxuXHRvbnVubG9hZCgpIHtcclxuXHQgIGNsZWFySW50ZXJ2YWwodGhpcy5mbHVzaEludGVydmFsKTtcclxuXHQgIGNsZWFySW50ZXJ2YWwodGhpcy5taWRuaWdodENoZWNrSW50ZXJ2YWwpO1xyXG5cdCAgdGhpcy5mbHVzaFRvRGF0YWJhc2UoKTtcbiAgXHJcblx0ICAvLyBDbGVhbiB1cCBzdGF0dXMgYmFyIGVsZW1lbnRzXHJcblx0ICB0aGlzLnN0YXR1c0JhckVsZW1lbnRzLmZvckVhY2goKGVsKSA9PiB7XHJcblx0XHRpZiAoZWwgJiYgZWwucGFyZW50Tm9kZSkge1xyXG5cdFx0ICBlbC5wYXJlbnROb2RlLnJlbW92ZUNoaWxkKGVsKTtcclxuXHRcdH1cclxuXHQgIH0pO1xyXG5cdCAgdGhpcy5zdGF0dXNCYXJFbGVtZW50cy5jbGVhcigpO1xyXG4gIFxyXG5cdCAgaWYgKHRoaXMuYWN0aXZlSW5kaWNhdG9yICYmIHRoaXMuYWN0aXZlSW5kaWNhdG9yLnBhcmVudE5vZGUpIHtcclxuXHRcdHRoaXMuYWN0aXZlSW5kaWNhdG9yLnBhcmVudE5vZGUucmVtb3ZlQ2hpbGQodGhpcy5hY3RpdmVJbmRpY2F0b3IpO1xyXG5cdFx0dGhpcy5hY3RpdmVJbmRpY2F0b3IgPSBudWxsO1xyXG5cdCAgfVxyXG4gIFxyXG5cdCAgLy8gUmVtb3ZlIHRvb2x0aXAgZWxlbWVudFxyXG5cdCAgaWYgKHRoaXMudG9vbHRpcEVsZW1lbnQgJiYgdGhpcy50b29sdGlwRWxlbWVudC5wYXJlbnROb2RlKSB7XHJcblx0XHR0aGlzLnRvb2x0aXBFbGVtZW50LnBhcmVudE5vZGUucmVtb3ZlQ2hpbGQodGhpcy50b29sdGlwRWxlbWVudCk7XHJcblx0XHR0aGlzLnRvb2x0aXBFbGVtZW50ID0gbnVsbDtcclxuXHQgIH1cclxuICBcclxuXHQgIC8vIFJlbW92ZSBpbmplY3RlZCBzdHlsZXNcclxuXHQgIGNvbnN0IHN0eWxlRWxlbWVudCA9IGRvY3VtZW50LmdldEVsZW1lbnRCeUlkKFwiZWZmb3J0LWNvdW50ZXItc3R5bGVzXCIpO1xyXG5cdCAgaWYgKHN0eWxlRWxlbWVudCAmJiBzdHlsZUVsZW1lbnQucGFyZW50Tm9kZSkge1xyXG5cdFx0c3R5bGVFbGVtZW50LnBhcmVudE5vZGUucmVtb3ZlQ2hpbGQoc3R5bGVFbGVtZW50KTtcclxuXHQgIH1cclxuXHR9XHJcbiAgXHJcblx0Y3JlYXRlVG9vbHRpcEVsZW1lbnQoKSB7XHJcblx0ICB0aGlzLnRvb2x0aXBFbGVtZW50ID0gZG9jdW1lbnQuY3JlYXRlRWxlbWVudChcImRpdlwiKTtcclxuXHQgIHRoaXMudG9vbHRpcEVsZW1lbnQuY2xhc3NOYW1lID0gXCJlZmZvcnQtY291bnRlci10b29sdGlwXCI7XHJcblx0ICBkb2N1bWVudC5ib2R5LmFwcGVuZENoaWxkKHRoaXMudG9vbHRpcEVsZW1lbnQpO1xyXG5cdH1cclxuICBcclxuXHRzaG93VG9vbHRpcChlbGVtZW50OiBIVE1MRWxlbWVudCwgY29udGVudDogc3RyaW5nLCBldmVudDogTW91c2VFdmVudCkge1xyXG5cdCAgaWYgKCF0aGlzLnRvb2x0aXBFbGVtZW50KSByZXR1cm47XHJcbiAgXHJcblx0ICB0aGlzLnRvb2x0aXBFbGVtZW50LnRleHRDb250ZW50ID0gY29udGVudDtcclxuXHQgIHRoaXMudG9vbHRpcEVsZW1lbnQuY2xhc3NMaXN0LmFkZChcInNob3dcIik7XHJcbiAgXHJcblx0ICAvLyBQb3NpdGlvbiB0b29sdGlwIGFib3ZlIHRoZSBlbGVtZW50XHJcblx0ICBjb25zdCByZWN0ID0gZWxlbWVudC5nZXRCb3VuZGluZ0NsaWVudFJlY3QoKTtcclxuXHQgIGNvbnN0IHRvb2x0aXBSZWN0ID0gdGhpcy50b29sdGlwRWxlbWVudC5nZXRCb3VuZGluZ0NsaWVudFJlY3QoKTtcclxuICBcclxuXHQgIC8vIENlbnRlciBob3Jpem9udGFsbHkgb24gdGhlIGVsZW1lbnRcclxuXHQgIGxldCBsZWZ0ID0gcmVjdC5sZWZ0ICsgcmVjdC53aWR0aCAvIDIgLSB0b29sdGlwUmVjdC53aWR0aCAvIDI7XHJcbiAgXHJcblx0ICAvLyBQb3NpdGlvbiBhYm92ZSB0aGUgZWxlbWVudCB3aXRoIHNvbWUgc3BhY2luZ1xyXG5cdCAgbGV0IHRvcCA9IHJlY3QudG9wIC0gdG9vbHRpcFJlY3QuaGVpZ2h0IC0gMTA7XHJcbiAgXHJcblx0ICAvLyBLZWVwIHRvb2x0aXAgd2l0aGluIHZpZXdwb3J0IGJvdW5kc1xyXG5cdCAgY29uc3QgcGFkZGluZyA9IDEwO1xyXG5cdCAgaWYgKGxlZnQgPCBwYWRkaW5nKSBsZWZ0ID0gcGFkZGluZztcclxuXHQgIGlmIChsZWZ0ICsgdG9vbHRpcFJlY3Qud2lkdGggPiB3aW5kb3cuaW5uZXJXaWR0aCAtIHBhZGRpbmcpIHtcclxuXHRcdGxlZnQgPSB3aW5kb3cuaW5uZXJXaWR0aCAtIHRvb2x0aXBSZWN0LndpZHRoIC0gcGFkZGluZztcclxuXHQgIH1cclxuICBcclxuXHQgIC8vIElmIHRvb2x0aXAgd291bGQgZ28gb2ZmIHRvcCBvZiBzY3JlZW4sIHNob3cgYmVsb3cgaW5zdGVhZFxyXG5cdCAgaWYgKHRvcCA8IHBhZGRpbmcpIHtcclxuXHRcdHRvcCA9IHJlY3QuYm90dG9tICsgMTA7XHJcblx0XHR0aGlzLnRvb2x0aXBFbGVtZW50LnN0eWxlLnNldFByb3BlcnR5KFwiLS1hcnJvdy1mbGlwXCIsIFwiMVwiKTtcclxuXHQgIH0gZWxzZSB7XHJcblx0XHR0aGlzLnRvb2x0aXBFbGVtZW50LnN0eWxlLnJlbW92ZVByb3BlcnR5KFwiLS1hcnJvdy1mbGlwXCIpO1xyXG5cdCAgfVxyXG4gIFxyXG5cdCAgdGhpcy50b29sdGlwRWxlbWVudC5zdHlsZS5sZWZ0ID0gYCR7bGVmdH1weGA7XHJcblx0ICB0aGlzLnRvb2x0aXBFbGVtZW50LnN0eWxlLnRvcCA9IGAke3RvcH1weGA7XHJcblx0fVxyXG4gIFxyXG5cdGhpZGVUb29sdGlwKCkge1xyXG5cdCAgaWYgKHRoaXMudG9vbHRpcEVsZW1lbnQpIHtcclxuXHRcdHRoaXMudG9vbHRpcEVsZW1lbnQuY2xhc3NMaXN0LnJlbW92ZShcInNob3dcIik7XHJcblx0ICB9XHJcblx0fVxyXG4gIFxyXG5cdGluamVjdFN0eWxlcygpIHtcclxuXHQgIGNvbnN0IHN0eWxlID0gZG9jdW1lbnQuY3JlYXRlRWxlbWVudChcInN0eWxlXCIpO1xyXG5cdCAgc3R5bGUuaWQgPSBcImVmZm9ydC1jb3VudGVyLXN0eWxlc1wiO1xyXG5cdCAgc3R5bGUudGV4dENvbnRlbnQgPSBgXHJcblx0XHRcdCAgLyogRWZmb3J0IENvdW50ZXIgUGx1Z2luIFN0eWxlcyAqL1xyXG5cdFx0XHQgIFxyXG5cdFx0XHQgIC5zdGF0dXMtYmFyLWVudHJpZXMge1xyXG5cdFx0XHRcdCAgZGlzcGxheTogZmxleDtcclxuXHRcdFx0XHQgIGZsZXgtZGlyZWN0aW9uOiBjb2x1bW47XHJcblx0XHRcdFx0ICBnYXA6IDFyZW07XHJcblx0XHRcdFx0ICBtYXJnaW4tdG9wOiAxcmVtO1xyXG5cdFx0XHQgIH1cclxuXHRcdFx0ICBcclxuXHRcdFx0ICAuc3RhdHVzLWJhci1lbnRyeSB7XHJcblx0XHRcdFx0ICBib3JkZXI6IDFweCBzb2xpZCB2YXIoLS1iYWNrZ3JvdW5kLW1vZGlmaWVyLWJvcmRlcik7XHJcblx0XHRcdFx0ICBib3JkZXItcmFkaXVzOiA0cHg7XHJcblx0XHRcdFx0ICBwYWRkaW5nOiAxcmVtO1xyXG5cdFx0XHRcdCAgYmFja2dyb3VuZC1jb2xvcjogdmFyKC0tYmFja2dyb3VuZC1zZWNvbmRhcnkpO1xyXG5cdFx0XHQgIH1cclxuXHRcdFx0ICBcclxuXHRcdFx0ICAuc3RhdHVzLWJhci1lbnRyeSAuc2V0dGluZy1pdGVtIHtcclxuXHRcdFx0XHQgIGJvcmRlci10b3A6IG5vbmU7XHJcblx0XHRcdFx0ICBwYWRkaW5nOiAwLjVyZW0gMDtcclxuXHRcdFx0ICB9XHJcblx0XHRcdCAgXHJcblx0XHRcdCAgLnN0YXR1cy1iYXItZW50cnkgLnNldHRpbmctaXRlbS1pbmZvIHtcclxuXHRcdFx0XHQgIGRpc3BsYXk6IG5vbmU7XHJcblx0XHRcdCAgfVxyXG5cdFx0XHQgIFxyXG5cdFx0XHQgIC5zdGF0dXMtYmFyLWVudHJ5IC5zZXR0aW5nLWl0ZW0tY29udHJvbCB7XHJcblx0XHRcdFx0ICBmbGV4OiAxO1xyXG5cdFx0XHQgIH1cclxuXHRcdFx0ICBcclxuXHRcdFx0ICAuc3RhdHVzLWJhci1lbnRyeS1yb3cge1xyXG5cdFx0XHRcdCAgZGlzcGxheTogZ3JpZDtcclxuXHRcdFx0XHQgIGdyaWQtdGVtcGxhdGUtY29sdW1uczogYXV0byAxZnIgMWZyIDFmciAxZnIgYXV0byBhdXRvO1xyXG5cdFx0XHRcdCAgZ2FwOiAwLjVyZW07XHJcblx0XHRcdFx0ICBhbGlnbi1pdGVtczogY2VudGVyO1xyXG5cdFx0XHRcdCAgcGFkZGluZzogMC43NXJlbTtcclxuXHRcdFx0XHQgIGJvcmRlcjogMXB4IHNvbGlkIHZhcigtLWJhY2tncm91bmQtbW9kaWZpZXItYm9yZGVyKTtcclxuXHRcdFx0XHQgIGJvcmRlci1yYWRpdXM6IDRweDtcclxuXHRcdFx0XHQgIGJhY2tncm91bmQtY29sb3I6IHZhcigtLWJhY2tncm91bmQtc2Vjb25kYXJ5KTtcclxuXHRcdFx0XHQgIG1hcmdpbi1ib3R0b206IDAuNXJlbTtcclxuXHRcdFx0XHQgIHRyYW5zaXRpb246IHRyYW5zZm9ybSAwLjJzLCBib3gtc2hhZG93IDAuMnM7XHJcblx0XHRcdCAgfVxyXG5cdFx0XHQgIFxyXG5cdFx0XHQgIC5zdGF0dXMtYmFyLWVudHJ5LXJvdy5kcmFnZ2luZyB7XHJcblx0XHRcdFx0ICBvcGFjaXR5OiAwLjU7XHJcblx0XHRcdFx0ICB0cmFuc2Zvcm06IHNjYWxlKDEuMDIpO1xyXG5cdFx0XHRcdCAgYm94LXNoYWRvdzogMCA0cHggMTJweCByZ2JhKDAsIDAsIDAsIDAuMyk7XHJcblx0XHRcdCAgfVxyXG5cdFx0XHQgIFxyXG5cdFx0XHQgIC5zdGF0dXMtYmFyLWVudHJ5LXJvdy5kcmFnLW92ZXIge1xyXG5cdFx0XHRcdCAgYm9yZGVyLWNvbG9yOiB2YXIoLS1pbnRlcmFjdGl2ZS1hY2NlbnQpO1xyXG5cdFx0XHRcdCAgYm9yZGVyLXN0eWxlOiBkYXNoZWQ7XHJcblx0XHRcdCAgfVxyXG5cdFx0XHQgIFxyXG5cdFx0XHQgIC5zdGF0dXMtYmFyLWVudHJ5LXJvdyBsYWJlbCB7XHJcblx0XHRcdFx0ICBmb250LXNpemU6IDExcHg7XHJcblx0XHRcdFx0ICBjb2xvcjogdmFyKC0tdGV4dC1tdXRlZCk7XHJcblx0XHRcdFx0ICBtYXJnaW4tYm90dG9tOiAycHg7XHJcblx0XHRcdFx0ICBkaXNwbGF5OiBibG9jaztcclxuXHRcdFx0ICB9XHJcblx0XHRcdCAgXHJcblx0XHRcdCAgLnN0YXR1cy1iYXItZW50cnktcm93IC5maWVsZC1kaXNhYmxlZCB7XHJcblx0XHRcdFx0ICBvcGFjaXR5OiAwLjQ7XHJcblx0XHRcdFx0ICBwb2ludGVyLWV2ZW50czogbm9uZTtcclxuXHRcdFx0ICB9XHJcblx0XHRcdCAgXHJcblx0XHRcdCAgLnN0YXR1cy1iYXItZW50cnktcm93IC5kcmFnLWhhbmRsZSB7XHJcblx0XHRcdFx0ICBjdXJzb3I6IGdyYWI7XHJcblx0XHRcdFx0ICBvcGFjaXR5OiAwLjU7XHJcblx0XHRcdFx0ICBmb250LXNpemU6IDE2cHg7XHJcblx0XHRcdFx0ICB1c2VyLXNlbGVjdDogbm9uZTtcclxuXHRcdFx0XHQgIHBhZGRpbmc6IDRweDtcclxuXHRcdFx0ICB9XHJcblx0XHRcdCAgXHJcblx0XHRcdCAgLnN0YXR1cy1iYXItZW50cnktcm93IC5kcmFnLWhhbmRsZTpob3ZlciB7XHJcblx0XHRcdFx0ICBvcGFjaXR5OiAxO1xyXG5cdFx0XHQgIH1cclxuXHRcdFx0ICBcclxuXHRcdFx0ICAuc3RhdHVzLWJhci1lbnRyeS1yb3cgLmRyYWctaGFuZGxlOmFjdGl2ZSB7XHJcblx0XHRcdFx0ICBjdXJzb3I6IGdyYWJiaW5nO1xyXG5cdFx0XHQgIH1cclxuXHRcdFx0ICBcclxuXHRcdFx0ICAuc3RhdHVzLWJhci1lbnRyeS1yb3cgaW5wdXRbdHlwZT1cInRleHRcIl0sXHJcblx0XHRcdCAgLnN0YXR1cy1iYXItZW50cnktcm93IHNlbGVjdCB7XHJcblx0XHRcdFx0ICB3aWR0aDogMTAwJTtcclxuXHRcdFx0ICB9XHJcblx0XHRcdCAgXHJcblx0XHRcdCAgLnN0YXR1cy1iYXItZW50cnktcm93IC5kZWxldGUtYnRuIHtcclxuXHRcdFx0XHQgIHBhZGRpbmc6IDRweCA4cHg7XHJcblx0XHRcdFx0ICBmb250LXNpemU6IDEycHg7XHJcblx0XHRcdCAgfVxyXG5cdFx0XHQgIFxyXG5cdFx0XHQgIC5zdGF0dXMtYmFyLWVudHJ5IGhyIHtcclxuXHRcdFx0XHQgIG1hcmdpbi10b3A6IDFyZW07XHJcblx0XHRcdFx0ICBib3JkZXI6IG5vbmU7XHJcblx0XHRcdFx0ICBib3JkZXItdG9wOiAxcHggc29saWQgdmFyKC0tYmFja2dyb3VuZC1tb2RpZmllci1ib3JkZXIpO1xyXG5cdFx0XHQgIH1cclxuXHRcdFx0ICBcclxuXHRcdFx0ICAvKiBTdGF0dXMgYmFyIGl0ZW0gc3R5bGluZyAtIGFsaWduIGFsbCB0ZXh0IHRvIHNhbWUgYmFzZWxpbmUgKi9cclxuXHRcdFx0ICAuZWZmb3J0LWNvdW50ZXItc3RhdHVzLWl0ZW0ge1xyXG5cdFx0XHRcdCAgZGlzcGxheTogaW5saW5lLWZsZXggIWltcG9ydGFudDtcclxuXHRcdFx0XHQgIGFsaWduLWl0ZW1zOiBiYXNlbGluZSAhaW1wb3J0YW50O1xyXG5cdFx0XHRcdCAgd2hpdGUtc3BhY2U6IHByZSAhaW1wb3J0YW50O1xyXG5cdFx0XHQgIH1cclxuXHRcdFx0ICBcclxuXHRcdFx0ICAuZWZmb3J0LWNvdW50ZXItc3RhdHVzLWl0ZW0gc3BhbiB7XHJcblx0XHRcdFx0ICBkaXNwbGF5OiBpbmxpbmUgIWltcG9ydGFudDtcclxuXHRcdFx0XHQgIHZlcnRpY2FsLWFsaWduOiBiYXNlbGluZSAhaW1wb3J0YW50O1xyXG5cdFx0XHRcdCAgd2hpdGUtc3BhY2U6IHByZSAhaW1wb3J0YW50O1xyXG5cdFx0XHQgIH1cclxuXHRcdFx0ICBcclxuXHRcdFx0ICAvKiBBY3RpdmUgaW5kaWNhdG9yICovXG5cdFx0XHQgIC5lZmZvcnQtY291bnRlci1pbmRpY2F0b3Ige1xuXHRcdFx0XHQgIGRpc3BsYXk6IGlubGluZS1mbGV4ICFpbXBvcnRhbnQ7XG5cdFx0XHRcdCAgYWxpZ24taXRlbXM6IGNlbnRlciAhaW1wb3J0YW50O1xuXHRcdFx0XHQgIGp1c3RpZnktY29udGVudDogY2VudGVyICFpbXBvcnRhbnQ7XG5cdFx0XHRcdCAgaGVpZ2h0OiAxMDAlICFpbXBvcnRhbnQ7XG5cdFx0XHRcdCAgbGluZS1oZWlnaHQ6IDEgIWltcG9ydGFudDtcblx0XHRcdCAgfVxuXHRcdFx0ICBcblx0XHRcdCAgLmVmZm9ydC1jb3VudGVyLWluZGljYXRvciBzcGFuIHtcblx0XHRcdFx0ICBkaXNwbGF5OiBpbmxpbmUtZmxleCAhaW1wb3J0YW50O1xuXHRcdFx0XHQgIGFsaWduLWl0ZW1zOiBjZW50ZXIgIWltcG9ydGFudDtcblx0XHRcdFx0ICBqdXN0aWZ5LWNvbnRlbnQ6IGNlbnRlciAhaW1wb3J0YW50O1xuXHRcdFx0XHQgIHdpZHRoOiAxZW0gIWltcG9ydGFudDtcblx0XHRcdFx0ICBoZWlnaHQ6IDFlbSAhaW1wb3J0YW50O1xuXHRcdFx0XHQgIGxpbmUtaGVpZ2h0OiAxICFpbXBvcnRhbnQ7XG5cdFx0XHRcdCAgdHJhbnNmb3JtOiB0cmFuc2xhdGVZKDNweCkgIWltcG9ydGFudDtcblx0XHRcdCAgfVxuXHRcdFx0ICBcblx0XHRcdCAgLmVmZm9ydC1jb3VudGVyLWluZGljYXRvci1kb3Qge1xuXHRcdFx0XHQgIGRpc3BsYXk6IGJsb2NrICFpbXBvcnRhbnQ7XG5cdFx0XHRcdCAgd2lkdGg6IDAuNjJlbSAhaW1wb3J0YW50O1xuXHRcdFx0XHQgIGhlaWdodDogMC42MmVtICFpbXBvcnRhbnQ7XG5cdFx0XHRcdCAgYm9yZGVyLXJhZGl1czogOTk5cHggIWltcG9ydGFudDtcblx0XHRcdFx0ICBiYWNrZ3JvdW5kLWNvbG9yOiBjdXJyZW50Q29sb3IgIWltcG9ydGFudDtcblx0XHRcdCAgfVxuXHRcdFx0ICBcclxuXHRcdFx0ICAvKiBDdXN0b20gdG9vbHRpcCAqL1xyXG5cdFx0XHQgIC5lZmZvcnQtY291bnRlci10b29sdGlwIHtcclxuXHRcdFx0XHQgIHBvc2l0aW9uOiBmaXhlZDtcclxuXHRcdFx0XHQgIGJhY2tncm91bmQtY29sb3I6IHZhcigtLWJhY2tncm91bmQtc2Vjb25kYXJ5KTtcclxuXHRcdFx0XHQgIGJvcmRlcjogMXB4IHNvbGlkIHZhcigtLWJhY2tncm91bmQtbW9kaWZpZXItYm9yZGVyKTtcclxuXHRcdFx0XHQgIGJvcmRlci1yYWRpdXM6IDZweDtcclxuXHRcdFx0XHQgIHBhZGRpbmc6IDhweCAxMnB4O1xyXG5cdFx0XHRcdCAgZm9udC1zaXplOiAxMnB4O1xyXG5cdFx0XHRcdCAgbGluZS1oZWlnaHQ6IDEuNTtcclxuXHRcdFx0XHQgIHdoaXRlLXNwYWNlOiBwcmUtbGluZTtcclxuXHRcdFx0XHQgIHotaW5kZXg6IDEwMDA7XHJcblx0XHRcdFx0ICBwb2ludGVyLWV2ZW50czogbm9uZTtcclxuXHRcdFx0XHQgIGJveC1zaGFkb3c6IDAgMnB4IDhweCByZ2JhKDAsIDAsIDAsIDAuMTUpO1xyXG5cdFx0XHRcdCAgb3BhY2l0eTogMDtcclxuXHRcdFx0XHQgIHRyYW5zaXRpb246IG9wYWNpdHkgMC4ycztcclxuXHRcdFx0ICB9XHJcblx0XHRcdCAgXHJcblx0XHRcdCAgLmVmZm9ydC1jb3VudGVyLXRvb2x0aXAuc2hvdyB7XHJcblx0XHRcdFx0ICBvcGFjaXR5OiAxO1xyXG5cdFx0XHQgIH1cclxuXHRcdFx0ICBcclxuXHRcdFx0ICAuZWZmb3J0LWNvdW50ZXItdG9vbHRpcDo6YWZ0ZXIge1xyXG5cdFx0XHRcdCAgY29udGVudDogJyc7XHJcblx0XHRcdFx0ICBwb3NpdGlvbjogYWJzb2x1dGU7XHJcblx0XHRcdFx0ICBib3R0b206IC02cHg7XHJcblx0XHRcdFx0ICBsZWZ0OiA1MCU7XHJcblx0XHRcdFx0ICB0cmFuc2Zvcm06IHRyYW5zbGF0ZVgoLTUwJSk7XHJcblx0XHRcdFx0ICB3aWR0aDogMDtcclxuXHRcdFx0XHQgIGhlaWdodDogMDtcclxuXHRcdFx0XHQgIGJvcmRlci1sZWZ0OiA2cHggc29saWQgdHJhbnNwYXJlbnQ7XHJcblx0XHRcdFx0ICBib3JkZXItcmlnaHQ6IDZweCBzb2xpZCB0cmFuc3BhcmVudDtcclxuXHRcdFx0XHQgIGJvcmRlci10b3A6IDZweCBzb2xpZCB2YXIoLS1iYWNrZ3JvdW5kLXNlY29uZGFyeSk7XHJcblx0XHRcdCAgfVxyXG5cdFx0XHQgIFxyXG5cdFx0XHQgIC5lZmZvcnQtY291bnRlci10b29sdGlwOjpiZWZvcmUge1xyXG5cdFx0XHRcdCAgY29udGVudDogJyc7XHJcblx0XHRcdFx0ICBwb3NpdGlvbjogYWJzb2x1dGU7XHJcblx0XHRcdFx0ICBib3R0b206IC03cHg7XHJcblx0XHRcdFx0ICBsZWZ0OiA1MCU7XHJcblx0XHRcdFx0ICB0cmFuc2Zvcm06IHRyYW5zbGF0ZVgoLTUwJSk7XHJcblx0XHRcdFx0ICB3aWR0aDogMDtcclxuXHRcdFx0XHQgIGhlaWdodDogMDtcclxuXHRcdFx0XHQgIGJvcmRlci1sZWZ0OiA3cHggc29saWQgdHJhbnNwYXJlbnQ7XHJcblx0XHRcdFx0ICBib3JkZXItcmlnaHQ6IDdweCBzb2xpZCB0cmFuc3BhcmVudDtcclxuXHRcdFx0XHQgIGJvcmRlci10b3A6IDdweCBzb2xpZCB2YXIoLS1iYWNrZ3JvdW5kLW1vZGlmaWVyLWJvcmRlcik7XHJcblx0XHRcdCAgfVxyXG5cdFx0ICBgO1xyXG5cdCAgZG9jdW1lbnQuaGVhZC5hcHBlbmRDaGlsZChzdHlsZSk7XHJcblx0fVxyXG4gIFxyXG5cdGhhbmRsZUVkaXRvckNoYW5nZShlZGl0b3I6IEVkaXRvciwgdmlldzogTWFya2Rvd25WaWV3KSB7XHJcblx0ICBjb25zdCBmaWxlUGF0aCA9IHZpZXcuZmlsZT8ucGF0aCB8fCBcInVua25vd25cIjtcclxuXHQgIGNvbnN0IGNvbnRlbnQgPSBlZGl0b3IuZ2V0VmFsdWUoKTtcclxuXHQgIGNvbnN0IHdvcmRDb3VudCA9IHRoaXMuY291bnRXb3Jkcyhjb250ZW50KTtcclxuICBcclxuXHQgIC8vIEdldCBsYXN0IGNvbnRlbnQgZm9yIHRoaXMgZmlsZVxyXG5cdCAgY29uc3QgbGFzdENvbnRlbnQgPSB0aGlzLmxhc3RDb250ZW50TWFwLmdldChmaWxlUGF0aCkgfHwgXCJcIjtcclxuXHQgIGNvbnN0IGxhc3RXb3JkQ291bnQgPSB0aGlzLmNvdW50V29yZHMobGFzdENvbnRlbnQpO1xyXG4gIFxyXG5cdCAgLy8gQ2hlY2sgaWYgdGhpcyBpcyBhIHBhc3RlIGV2ZW50IC0gaWYgc28sIGlnbm9yZSB0aGUgd29yZCBjb3VudCBjaGFuZ2Vcblx0ICBpZiAodGhpcy5pc1JlY2VudFBhc3RlRXZlbnQoKSkge1xuXHRcdC8vIFVwZGF0ZSB0aGUgc3RvcmVkIGNvbnRlbnQgYnV0IGRvbid0IGNvdW50IHRoZSB3b3Jkc1xuXHRcdHRoaXMubGFzdENvbnRlbnRNYXAuc2V0KGZpbGVQYXRoLCBjb250ZW50KTtcblx0XHR0aGlzLmludmFsaWRhdGVOb3RlQ2FjaGUoZmlsZVBhdGgpO1xuXHRcdHRoaXMuaW52YWxpZGF0ZVZhdWx0Q2FjaGUoKTtcblx0XHRyZXR1cm47XG5cdCAgfVxuICBcblx0ICBjb25zdCBkaWZmID0gd29yZENvdW50IC0gbGFzdFdvcmRDb3VudDtcbiAgXG5cdCAgLy8gT25seSBjb3VudCBwb3NpdGl2ZSBkaWZmcyAodHlwaW5nLCBub3QgZGVsZXRpbmcpXG5cdCAgaWYgKHdvcmRDb3VudCA+IGxhc3RXb3JkQ291bnQpIHtcclxuXHRcdHRoaXMubWVtb3J5V29yZENvdW50ICs9IGRpZmY7XHJcblx0XHR0aGlzLmludmFsaWRhdGVDYWNoZSgpO1xyXG5cdFx0dGhpcy51cGRhdGVTdGF0dXNCYXIoKTtcclxuXHQgIH1cclxuICBcclxuXHQgIC8vIFN0b3JlIGN1cnJlbnQgY29udGVudCBmb3IgdGhpcyBmaWxlXHJcblx0ICB0aGlzLmxhc3RDb250ZW50TWFwLnNldChmaWxlUGF0aCwgY29udGVudCk7XHJcbiAgXHJcblx0ICAvLyBJbnZhbGlkYXRlIGNhY2hlcyBmb3Igbm90ZSBhbmQgdmF1bHQgY2FsY3VsYXRpb25zXHJcblx0ICB0aGlzLmludmFsaWRhdGVOb3RlQ2FjaGUoZmlsZVBhdGgpO1xyXG5cdCAgdGhpcy5pbnZhbGlkYXRlVmF1bHRDYWNoZSgpO1xuXHR9XG5cblx0bWFya1Bhc3RlRXZlbnQoKSB7XG5cdCAgdGhpcy5wYXN0ZUlnbm9yZVVudGlsID0gRGF0ZS5ub3coKSArIDEwMDA7XG5cdH1cblxuXHRpc1JlY2VudFBhc3RlRXZlbnQoKTogYm9vbGVhbiB7XG5cdCAgcmV0dXJuIERhdGUubm93KCkgPD0gdGhpcy5wYXN0ZUlnbm9yZVVudGlsO1xuXHR9XG4gIFxyXG5cdGhhbmRsZVNlbGVjdGlvbkNoYW5nZShlZGl0b3I6IEVkaXRvciwgdmlldzogTWFya2Rvd25WaWV3KSB7XHJcblx0ICBjb25zdCBzZWxlY3Rpb24gPSBlZGl0b3IuZ2V0U2VsZWN0aW9uKCk7XHJcbiAgXHJcblx0ICBpZiAoc2VsZWN0aW9uICYmIHNlbGVjdGlvbi5sZW5ndGggPiAwKSB7XHJcblx0XHQvLyBUZXh0IGlzIHNlbGVjdGVkIC0gY291bnQgd29yZHMgaW4gc2VsZWN0aW9uXHJcblx0XHRjb25zdCB3b3JkQ291bnQgPSB0aGlzLmNvdW50V29yZHMoc2VsZWN0aW9uKTtcclxuXHRcdGlmICh0aGlzLnNlbGVjdGVkVGV4dFdvcmRDb3VudCAhPT0gd29yZENvdW50KSB7XHJcblx0XHQgIHRoaXMuc2VsZWN0ZWRUZXh0V29yZENvdW50ID0gd29yZENvdW50O1xyXG5cdFx0ICB0aGlzLnVwZGF0ZVN0YXR1c0JhcigpO1xyXG5cdFx0fVxyXG5cdCAgfSBlbHNlIHtcclxuXHRcdC8vIE5vIHNlbGVjdGlvbiAtIGNsZWFyIHNlbGVjdGVkIHRleHQgY291bnRcclxuXHRcdGlmICh0aGlzLnNlbGVjdGVkVGV4dFdvcmRDb3VudCAhPT0gbnVsbCkge1xyXG5cdFx0ICB0aGlzLnNlbGVjdGVkVGV4dFdvcmRDb3VudCA9IG51bGw7XHJcblx0XHQgIHRoaXMudXBkYXRlU3RhdHVzQmFyKCk7XHJcblx0XHR9XHJcblx0ICB9XHJcblx0fVxyXG4gIFxyXG5cdGNvdW50V29yZHModGV4dDogc3RyaW5nKTogbnVtYmVyIHtcblx0ICByZXR1cm4gY291bnRXb3Jkc0luVGV4dCh0ZXh0KTtcblx0fVxuICBcclxuXHRhc3luYyBsb2FkRGF0YWJhc2UoKSB7XHJcblx0ICB0cnkge1xyXG5cdFx0Y29uc3QgYWRhcHRlciA9IHRoaXMuYXBwLnZhdWx0LmFkYXB0ZXI7XHJcblx0XHRjb25zdCBwYXRoID0gYCR7dGhpcy5tYW5pZmVzdC5kaXJ9L2RhdGFiYXNlLmpzb25gO1xyXG4gIFxyXG5cdFx0aWYgKGF3YWl0IGFkYXB0ZXIuZXhpc3RzKHBhdGgpKSB7XG5cdFx0ICBjb25zdCBkYXRhID0gYXdhaXQgYWRhcHRlci5yZWFkKHBhdGgpO1xuXHRcdCAgdGhpcy5kYXRhYmFzZSA9IHBhcnNlRGF0YWJhc2VKc29uKGRhdGEpO1xuXHRcdH0gZWxzZSB7XG5cdFx0ICB0aGlzLmRhdGFiYXNlID0ge307XG5cdFx0fVxuXHQgIH0gY2F0Y2ggKGVycm9yKSB7XHJcblx0XHRjb25zb2xlLmVycm9yKFwiRmFpbGVkIHRvIGxvYWQgZGF0YWJhc2U6XCIsIGVycm9yKTtcclxuXHRcdG5ldyBOb3RpY2UoXCJGYWlsZWQgdG8gbG9hZCB3b3JkIGNvdW50IGRhdGFiYXNlXCIpO1xyXG5cdCAgfVxyXG5cdH1cclxuICBcclxuXHRhc3luYyBmbHVzaFRvRGF0YWJhc2UoKSB7XHJcblx0ICBpZiAodGhpcy5tZW1vcnlXb3JkQ291bnQgPT09IDApIHJldHVybjtcclxuICBcclxuXHQgIHRyeSB7XHJcblx0XHRjb25zdCB0b2RheSA9IHRoaXMuZ2V0RGF0ZVN0cmluZyhuZXcgRGF0ZSgpKTtcclxuXHRcdGNvbnN0IGR1cmF0aW9uID0gTWF0aC5mbG9vcigoRGF0ZS5ub3coKSAtIHRoaXMuc2Vzc2lvblN0YXJ0VGltZSkgLyAxMDAwKTtcclxuICBcclxuXHRcdGlmICghdGhpcy5kYXRhYmFzZVt0b2RheV0pIHtcclxuXHRcdCAgdGhpcy5kYXRhYmFzZVt0b2RheV0gPSBbXTtcclxuXHRcdH1cclxuICBcclxuXHRcdGNvbnN0IHNlc3Npb25EYXRhOiBTZXNzaW9uRGF0YSA9IHtcclxuXHRcdCAgc2NoZW1hVmVyc2lvbjogMSxcclxuXHRcdCAgc2Vzc2lvbjogdGhpcy5jdXJyZW50U2Vzc2lvbixcclxuXHRcdCAgc3RhcnQ6IG5ldyBEYXRlKHRoaXMuc2Vzc2lvblN0YXJ0VGltZSkudG9JU09TdHJpbmcoKSxcclxuXHRcdCAgdHlwZTogXCJjb3VudFwiLFxyXG5cdFx0ICBtZXRyaWNzOiB7XHJcblx0XHRcdHdvcmRDb3VudDogdGhpcy5tZW1vcnlXb3JkQ291bnQsXHJcblx0XHRcdGR1cmF0aW9uOiBkdXJhdGlvbixcclxuXHRcdCAgfSxcclxuXHRcdH07XHJcbiAgXHJcblx0XHR0aGlzLmRhdGFiYXNlW3RvZGF5XS5wdXNoKHNlc3Npb25EYXRhKTtcclxuICBcclxuXHRcdGNvbnN0IGFkYXB0ZXIgPSB0aGlzLmFwcC52YXVsdC5hZGFwdGVyO1xyXG5cdFx0Y29uc3QgcGF0aCA9IGAke3RoaXMubWFuaWZlc3QuZGlyfS9kYXRhYmFzZS5qc29uYDtcclxuXHRcdGF3YWl0IGFkYXB0ZXIud3JpdGUocGF0aCwgSlNPTi5zdHJpbmdpZnkodGhpcy5kYXRhYmFzZSwgbnVsbCwgMikpO1xyXG4gIFxyXG5cdFx0dGhpcy5sYXN0Rmx1c2hTdWNjZXNzID0gdHJ1ZTtcclxuXHRcdHRoaXMubGFzdEZsdXNoVGltZSA9IERhdGUubm93KCk7XHJcblx0XHR0aGlzLm1lbW9yeVdvcmRDb3VudCA9IDA7XHJcbiAgXHJcblx0XHQvLyBTdGFydCBuZXcgc2Vzc2lvblxyXG5cdFx0dGhpcy5jdXJyZW50U2Vzc2lvbiA9IGdlbmVyYXRlVVVJRCgpO1xyXG5cdFx0dGhpcy5zZXNzaW9uU3RhcnRUaW1lID0gRGF0ZS5ub3coKTtcclxuICBcclxuXHRcdHRoaXMuaW52YWxpZGF0ZUNhY2hlKCk7XHJcblx0XHR0aGlzLnVwZGF0ZVN0YXR1c0JhcigpO1xyXG5cdCAgfSBjYXRjaCAoZXJyb3IpIHtcclxuXHRcdGNvbnNvbGUuZXJyb3IoXCJGYWlsZWQgdG8gZmx1c2ggdG8gZGF0YWJhc2U6XCIsIGVycm9yKTtcclxuXHRcdHRoaXMubGFzdEZsdXNoU3VjY2VzcyA9IGZhbHNlO1xyXG5cdFx0dGhpcy51cGRhdGVBY3RpdmVJbmRpY2F0b3IoKTtcclxuXHRcdG5ldyBOb3RpY2UoXCJGYWlsZWQgdG8gc2F2ZSB3b3JkIGNvdW50IGRhdGFcIik7XHJcblx0ICB9XHJcblx0fVxyXG4gIFxyXG5cdGNoZWNrTWlkbmlnaHQoKSB7XHJcblx0ICBjb25zdCBub3cgPSBuZXcgRGF0ZSgpO1xyXG5cdCAgY29uc3QgbGFzdEZsdXNoID0gbmV3IERhdGUodGhpcy5sYXN0Rmx1c2hUaW1lKTtcclxuICBcclxuXHQgIGlmIChub3cuZ2V0RGF0ZSgpICE9PSBsYXN0Rmx1c2guZ2V0RGF0ZSgpKSB7XHJcblx0XHR0aGlzLmZsdXNoVG9EYXRhYmFzZSgpO1xyXG5cdCAgfVxyXG5cdH1cclxuICBcclxuXHRpbnZhbGlkYXRlQ2FjaGUoKSB7XHJcblx0ICB0aGlzLmNvbXB1dGVkQ2FjaGUuY2xlYXIoKTtcclxuXHR9XHJcbiAgXHJcblx0aW52YWxpZGF0ZU5vdGVDYWNoZShmaWxlUGF0aDogc3RyaW5nKSB7XHJcblx0ICB0aGlzLm5vdGVXb3JkQ291bnRDYWNoZS5kZWxldGUoZmlsZVBhdGgpO1xyXG5cdCAgdGhpcy5pbnZhbGlkYXRlQ2FjaGUoKTtcclxuXHR9XHJcbiAgXHJcblx0aW52YWxpZGF0ZVZhdWx0Q2FjaGUoKSB7XHJcblx0ICB0aGlzLnZhdWx0V29yZENvdW50Q2FjaGUgPSBudWxsO1xyXG5cdCAgdGhpcy5pbnZhbGlkYXRlQ2FjaGUoKTtcclxuXHR9XHJcbiAgXHJcblx0Z2V0RGF0ZVN0cmluZyhkYXRlOiBEYXRlKTogc3RyaW5nIHtcclxuXHQgIHJldHVybiBkYXRlLnRvSVNPU3RyaW5nKCkuc3BsaXQoXCJUXCIpWzBdO1xyXG5cdH1cclxuICBcclxuXHRzZXR1cFN0YXR1c0JhcigpIHtcclxuXHQgIC8vIENsZWFyIGV4aXN0aW5nIGVsZW1lbnRzIC0gcHJvcGVybHkgcmVtb3ZlIGZyb20gRE9NXHJcblx0ICB0aGlzLnN0YXR1c0JhckVsZW1lbnRzLmZvckVhY2goKGVsKSA9PiB7XHJcblx0XHRpZiAoZWwgJiYgZWwucGFyZW50Tm9kZSkge1xyXG5cdFx0ICBlbC5wYXJlbnROb2RlLnJlbW92ZUNoaWxkKGVsKTtcclxuXHRcdH1cclxuXHQgIH0pO1xyXG5cdCAgdGhpcy5zdGF0dXNCYXJFbGVtZW50cy5jbGVhcigpO1xyXG4gIFxyXG5cdCAgaWYgKHRoaXMuYWN0aXZlSW5kaWNhdG9yICYmIHRoaXMuYWN0aXZlSW5kaWNhdG9yLnBhcmVudE5vZGUpIHtcclxuXHRcdHRoaXMuYWN0aXZlSW5kaWNhdG9yLnBhcmVudE5vZGUucmVtb3ZlQ2hpbGQodGhpcy5hY3RpdmVJbmRpY2F0b3IpO1xyXG5cdFx0dGhpcy5hY3RpdmVJbmRpY2F0b3IgPSBudWxsO1xyXG5cdCAgfVxyXG4gIFxyXG5cdCAgLy8gQWRkIGFjdGl2ZSBpbmRpY2F0b3JcclxuXHQgIGlmICh0aGlzLnNldHRpbmdzLnNob3dBY3RpdmVJbmRpY2F0b3IpIHtcclxuXHRcdHRoaXMuYWN0aXZlSW5kaWNhdG9yID0gdGhpcy5hZGRTdGF0dXNCYXJJdGVtKCk7XHJcblx0XHR0aGlzLmFjdGl2ZUluZGljYXRvci5hZGRDbGFzcyhcImVmZm9ydC1jb3VudGVyLWluZGljYXRvclwiKTtcclxuXHRcdHRoaXMuYWN0aXZlSW5kaWNhdG9yLnNldEF0dHJpYnV0ZShcImFyaWEtbGFiZWxcIiwgXCJXQy1JbmRpY2F0b3JcIik7XHJcblx0XHR0aGlzLnVwZGF0ZUFjdGl2ZUluZGljYXRvcigpO1xyXG5cdCAgfVxyXG4gIFxyXG5cdCAgLy8gQWRkIHN0YXR1cyBiYXIgZW50cmllc1xyXG5cdCAgY29uc3Qgc29ydGVkRW50cmllcyA9IFsuLi50aGlzLnNldHRpbmdzLnN0YXR1c0JhckVudHJpZXNdLnNvcnQoXHJcblx0XHQoYSwgYikgPT4gYS5vcmRlciAtIGIub3JkZXJcclxuXHQgICk7XHJcbiAgXHJcblx0ICBmb3IgKGNvbnN0IGVudHJ5IG9mIHNvcnRlZEVudHJpZXMpIHtcclxuXHRcdGNvbnN0IGVsZW1lbnQgPSB0aGlzLmFkZFN0YXR1c0Jhckl0ZW0oKTtcclxuXHRcdGVsZW1lbnQuYWRkQ2xhc3MoXCJlZmZvcnQtY291bnRlci1zdGF0dXMtaXRlbVwiKTtcclxuXHRcdC8vIFVzZSB0aGUgZW50cnkgdGl0bGUgZm9yIHRoZSBhcmlhLWxhYmVsXHJcblx0XHRlbGVtZW50LnNldEF0dHJpYnV0ZShcImFyaWEtbGFiZWxcIiwgYFdDOiAke2VudHJ5LnRpdGxlLnRyaW0oKX1gKTtcclxuXHRcdHRoaXMuc3RhdHVzQmFyRWxlbWVudHMuc2V0KGVudHJ5LmlkLCBlbGVtZW50KTtcclxuXHRcdHRoaXMudXBkYXRlU3RhdHVzQmFyRW50cnkoZW50cnksIGVsZW1lbnQpO1xyXG5cdCAgfVxyXG5cdH1cclxuICBcclxuXHR1cGRhdGVBY3RpdmVJbmRpY2F0b3IoKSB7XHJcblx0ICBpZiAoIXRoaXMuYWN0aXZlSW5kaWNhdG9yKSByZXR1cm47XHJcbiAgXHJcblx0ICBjb25zdCBjb2xvciA9IHRoaXMubGFzdEZsdXNoU3VjY2VzcyA/IFwiI2E2OGZmN1wiIDogXCIjZmY0NDQ0XCI7XHJcblx0ICBjb25zdCBmbHVzaFRpbWUgPSBuZXcgRGF0ZSh0aGlzLmxhc3RGbHVzaFRpbWUpO1xyXG5cdCAgY29uc3QgaG91cnMgPSBTdHJpbmcoZmx1c2hUaW1lLmdldEhvdXJzKCkpLnBhZFN0YXJ0KDIsIFwiMFwiKTtcclxuXHQgIGNvbnN0IG1pbnV0ZXMgPSBTdHJpbmcoZmx1c2hUaW1lLmdldE1pbnV0ZXMoKSkucGFkU3RhcnQoMiwgXCIwXCIpO1xyXG4gIFxyXG5cdCAgdGhpcy5hY3RpdmVJbmRpY2F0b3IuZW1wdHkoKTtcblx0ICBjb25zdCBpbmRpY2F0b3JTcGFuID0gdGhpcy5hY3RpdmVJbmRpY2F0b3IuY3JlYXRlU3BhbigpO1xuXHQgIGluZGljYXRvclNwYW4uY3JlYXRlRGl2KFwiZWZmb3J0LWNvdW50ZXItaW5kaWNhdG9yLWRvdFwiKTtcblx0ICBpbmRpY2F0b3JTcGFuLnN0eWxlLmNvbG9yID0gY29sb3I7XG5cdCAgaW5kaWNhdG9yU3Bhbi5zdHlsZS5mb250U2l6ZSA9IGAke3RoaXMuc2V0dGluZ3MuaW5kaWNhdG9yRm9udFNpemV9cHhgO1xuICBcclxuXHQgIGNvbnN0IHRvb2x0aXBDb250ZW50ID0gYEZsdXNoZWQ6ICR7aG91cnN9OiR7bWludXRlc31gO1xyXG4gIFxyXG5cdCAgLy8gUmVtb3ZlIG9sZCBsaXN0ZW5lcnMgYnkgdXNpbmcgYSBzdG9yZWQgaGFuZGxlciByZWZlcmVuY2VcclxuXHQgIGNvbnN0IG5ld0luZGljYXRvciA9IHRoaXMuYWN0aXZlSW5kaWNhdG9yO1xyXG5cdCAgbmV3SW5kaWNhdG9yLm9ubW91c2VlbnRlciA9IChlOiBNb3VzZUV2ZW50KSA9PiB7XHJcblx0XHR0aGlzLnNob3dUb29sdGlwKG5ld0luZGljYXRvciwgdG9vbHRpcENvbnRlbnQsIGUpO1xyXG5cdCAgfTtcclxuXHQgIG5ld0luZGljYXRvci5vbm1vdXNlbGVhdmUgPSAoKSA9PiB7XHJcblx0XHR0aGlzLmhpZGVUb29sdGlwKCk7XHJcblx0ICB9O1xyXG5cdH1cclxuICBcclxuXHR1cGRhdGVTdGF0dXNCYXIoKSB7XHJcblx0ICB0aGlzLnVwZGF0ZUFjdGl2ZUluZGljYXRvcigpO1xyXG4gIFxyXG5cdCAgZm9yIChjb25zdCBlbnRyeSBvZiB0aGlzLnNldHRpbmdzLnN0YXR1c0JhckVudHJpZXMpIHtcclxuXHRcdGNvbnN0IGVsZW1lbnQgPSB0aGlzLnN0YXR1c0JhckVsZW1lbnRzLmdldChlbnRyeS5pZCk7XHJcblx0XHRpZiAoZWxlbWVudCkge1xyXG5cdFx0ICB0aGlzLnVwZGF0ZVN0YXR1c0JhckVudHJ5KGVudHJ5LCBlbGVtZW50KTtcclxuXHRcdH1cclxuXHQgIH1cclxuXHR9XHJcbiAgXHJcblx0Ly8gSGVscGVyIHRvIHByZXNlcnZlIHNwYWNlcyBpbiB0ZXh0IGJ5IHVzaW5nIGlubmVySFRNTCB3aXRoICZuYnNwO1xyXG5cdHByZXNlcnZlU3BhY2VzKHRleHQ6IHN0cmluZyk6IHN0cmluZyB7XHJcblx0ICAvLyBSZXBsYWNlIGxlYWRpbmcgc3BhY2VzIHdpdGggJm5ic3A7IGFuZCBwcmVzZXJ2ZSBvdGhlciBzcGFjZXNcclxuXHQgIHJldHVybiB0ZXh0LnJlcGxhY2UoLyAvZywgXCJcXHUwMEEwXCIpOyAvLyBVc2Ugbm9uLWJyZWFraW5nIHNwYWNlIGNoYXJhY3RlclxyXG5cdH1cclxuICBcclxuXHR1cGRhdGVTdGF0dXNCYXJFbnRyeShlbnRyeTogU3RhdHVzQmFyRW50cnksIGVsZW1lbnQ6IEhUTUxFbGVtZW50KSB7XHJcblx0ICAvLyBGb3IgdmF1bHQgdHlwZSwgaGFuZGxlIGFzeW5jIGNvbXB1dGF0aW9uXHJcblx0ICBpZiAoZW50cnkuZGlzcGxheVR5cGUgPT09IFwidmF1bHRcIikge1xyXG5cdFx0dGhpcy51cGRhdGVWYXVsdFN0YXR1c0JhckVudHJ5KGVudHJ5LCBlbGVtZW50KTtcclxuXHRcdHJldHVybjtcclxuXHQgIH1cclxuICBcclxuXHQgIGNvbnN0IHZhbHVlID0gdGhpcy5jb21wdXRlVmFsdWUoZW50cnkpO1xyXG5cdCAgY29uc3QgZm9ybWF0dGVkID0gdmFsdWUgPT09IG51bGwgPyBcIm5vRGF0YVwiIDogdGhpcy5mb3JtYXROdW1iZXIodmFsdWUpO1xyXG4gIFxyXG5cdCAgY29uc3QgaWNvbiA9IGVudHJ5Lmljb24gPyBgJHtlbnRyeS5pY29ufSBgIDogXCJcIjtcclxuXHQgIGNvbnN0IHRpdGxlID0gdGhpcy5wcmVzZXJ2ZVNwYWNlcyhlbnRyeS50aXRsZSk7XHJcbiAgXHJcblx0ICAvLyBDbGVhciBlbGVtZW50IGFuZCBidWlsZCB3aXRoIHN0eWxlZCBzcGFuc1xyXG5cdCAgZWxlbWVudC5lbXB0eSgpO1xyXG4gIFxyXG5cdCAgaWYgKGVudHJ5LnRpdGxlQWZ0ZXJWYWx1ZSkge1xyXG5cdFx0Ly8gVmFsdWUgY29tZXMgYmVmb3JlIHRpdGxlXHJcblx0XHRpZiAoaWNvbikge1xyXG5cdFx0ICBjb25zdCBpY29uU3BhbiA9IGVsZW1lbnQuY3JlYXRlU3BhbigpO1xyXG5cdFx0ICBpY29uU3Bhbi50ZXh0Q29udGVudCA9IGljb247XHJcblx0XHQgIGljb25TcGFuLnN0eWxlLmZvbnRTaXplID0gYCR7dGhpcy5zZXR0aW5ncy5mb250U2l6ZX1weGA7XHJcblx0XHR9XHJcblx0XHRjb25zdCB2YWx1ZVNwYW4gPSBlbGVtZW50LmNyZWF0ZVNwYW4oKTtcclxuXHRcdHZhbHVlU3Bhbi50ZXh0Q29udGVudCA9IGZvcm1hdHRlZDtcclxuXHRcdHZhbHVlU3Bhbi5zdHlsZS5mb250U2l6ZSA9IGAke3RoaXMuc2V0dGluZ3MuZGF0YUZvbnRTaXplfXB4YDtcclxuICBcclxuXHRcdGNvbnN0IHRpdGxlU3BhbiA9IGVsZW1lbnQuY3JlYXRlU3BhbigpO1xyXG5cdFx0dGl0bGVTcGFuLnRleHRDb250ZW50ID0gdGl0bGU7XHJcblx0XHR0aXRsZVNwYW4uc3R5bGUuZm9udFNpemUgPSBgJHt0aGlzLnNldHRpbmdzLmZvbnRTaXplfXB4YDtcclxuXHQgIH0gZWxzZSB7XHJcblx0XHQvLyBUaXRsZSBjb21lcyBiZWZvcmUgdmFsdWUgKGRlZmF1bHQpXHJcblx0XHRpZiAoaWNvbikge1xyXG5cdFx0ICBjb25zdCBpY29uU3BhbiA9IGVsZW1lbnQuY3JlYXRlU3BhbigpO1xyXG5cdFx0ICBpY29uU3Bhbi50ZXh0Q29udGVudCA9IGljb247XHJcblx0XHQgIGljb25TcGFuLnN0eWxlLmZvbnRTaXplID0gYCR7dGhpcy5zZXR0aW5ncy5mb250U2l6ZX1weGA7XHJcblx0XHR9XHJcblx0XHRjb25zdCB0aXRsZVNwYW4gPSBlbGVtZW50LmNyZWF0ZVNwYW4oKTtcclxuXHRcdHRpdGxlU3Bhbi50ZXh0Q29udGVudCA9IHRpdGxlO1xyXG5cdFx0dGl0bGVTcGFuLnN0eWxlLmZvbnRTaXplID0gYCR7dGhpcy5zZXR0aW5ncy5mb250U2l6ZX1weGA7XHJcbiAgXHJcblx0XHRjb25zdCB2YWx1ZVNwYW4gPSBlbGVtZW50LmNyZWF0ZVNwYW4oKTtcclxuXHRcdHZhbHVlU3Bhbi50ZXh0Q29udGVudCA9IGZvcm1hdHRlZDtcclxuXHRcdHZhbHVlU3Bhbi5zdHlsZS5mb250U2l6ZSA9IGAke3RoaXMuc2V0dGluZ3MuZGF0YUZvbnRTaXplfXB4YDtcclxuXHQgIH1cclxuICBcclxuXHQgIGVsZW1lbnQuc3R5bGUuY29sb3IgPSB0aGlzLnNldHRpbmdzLmZvbnRDb2xvcjtcclxuXHQgIGVsZW1lbnQuc3R5bGUuYmFja2dyb3VuZENvbG9yID0gdGhpcy5zZXR0aW5ncy5iYWNrZ3JvdW5kQ29sb3I7XHJcbiAgXHJcblx0ICAvLyBBZGQgY3VzdG9tIHRvb2x0aXBcclxuXHQgIGNvbnN0IHRvb2x0aXBDb250ZW50ID0gdGhpcy5nZW5lcmF0ZVRvb2x0aXAoZW50cnksIHZhbHVlKTtcclxuICBcclxuXHQgIC8vIFVzZSBkaXJlY3QgZXZlbnQgaGFuZGxlciBhc3NpZ25tZW50IChjbGVhbmVyIHRoYW4gY2xvbmluZylcclxuXHQgIGVsZW1lbnQub25tb3VzZWVudGVyID0gKGU6IE1vdXNlRXZlbnQpID0+IHtcclxuXHRcdHRoaXMuc2hvd1Rvb2x0aXAoZWxlbWVudCwgdG9vbHRpcENvbnRlbnQsIGUpO1xyXG5cdCAgfTtcclxuXHQgIGVsZW1lbnQub25tb3VzZWxlYXZlID0gKCkgPT4ge1xyXG5cdFx0dGhpcy5oaWRlVG9vbHRpcCgpO1xyXG5cdCAgfTtcclxuXHR9XHJcbiAgXHJcblx0YXN5bmMgdXBkYXRlVmF1bHRTdGF0dXNCYXJFbnRyeShlbnRyeTogU3RhdHVzQmFyRW50cnksIGVsZW1lbnQ6IEhUTUxFbGVtZW50KSB7XHJcblx0ICBjb25zdCBpY29uID0gZW50cnkuaWNvbiA/IGAke2VudHJ5Lmljb259IGAgOiBcIlwiO1xyXG5cdCAgY29uc3QgdGl0bGUgPSB0aGlzLnByZXNlcnZlU3BhY2VzKGVudHJ5LnRpdGxlKTtcclxuICBcclxuXHQgIC8vIFNob3cgbG9hZGluZyBzdGF0ZVxyXG5cdCAgZWxlbWVudC5lbXB0eSgpO1xyXG4gIFxyXG5cdCAgaWYgKGVudHJ5LnRpdGxlQWZ0ZXJWYWx1ZSkge1xyXG5cdFx0aWYgKGljb24pIHtcclxuXHRcdCAgY29uc3QgaWNvblNwYW4gPSBlbGVtZW50LmNyZWF0ZVNwYW4oKTtcclxuXHRcdCAgaWNvblNwYW4udGV4dENvbnRlbnQgPSBpY29uO1xyXG5cdFx0ICBpY29uU3Bhbi5zdHlsZS5mb250U2l6ZSA9IGAke3RoaXMuc2V0dGluZ3MuZm9udFNpemV9cHhgO1xyXG5cdFx0fVxyXG5cdFx0Y29uc3QgbG9hZGluZ1NwYW4gPSBlbGVtZW50LmNyZWF0ZVNwYW4oKTtcclxuXHRcdGxvYWRpbmdTcGFuLnRleHRDb250ZW50ID0gXCIuLi5cIjtcclxuXHRcdGxvYWRpbmdTcGFuLnN0eWxlLmZvbnRTaXplID0gYCR7dGhpcy5zZXR0aW5ncy5kYXRhRm9udFNpemV9cHhgO1xyXG4gIFxyXG5cdFx0Y29uc3QgdGl0bGVTcGFuID0gZWxlbWVudC5jcmVhdGVTcGFuKCk7XHJcblx0XHR0aXRsZVNwYW4udGV4dENvbnRlbnQgPSB0aXRsZTtcclxuXHRcdHRpdGxlU3Bhbi5zdHlsZS5mb250U2l6ZSA9IGAke3RoaXMuc2V0dGluZ3MuZm9udFNpemV9cHhgO1xyXG5cdCAgfSBlbHNlIHtcclxuXHRcdGlmIChpY29uKSB7XHJcblx0XHQgIGNvbnN0IGljb25TcGFuID0gZWxlbWVudC5jcmVhdGVTcGFuKCk7XHJcblx0XHQgIGljb25TcGFuLnRleHRDb250ZW50ID0gaWNvbjtcclxuXHRcdCAgaWNvblNwYW4uc3R5bGUuZm9udFNpemUgPSBgJHt0aGlzLnNldHRpbmdzLmZvbnRTaXplfXB4YDtcclxuXHRcdH1cclxuXHRcdGNvbnN0IHRpdGxlU3BhbiA9IGVsZW1lbnQuY3JlYXRlU3BhbigpO1xyXG5cdFx0dGl0bGVTcGFuLnRleHRDb250ZW50ID0gdGl0bGU7XHJcblx0XHR0aXRsZVNwYW4uc3R5bGUuZm9udFNpemUgPSBgJHt0aGlzLnNldHRpbmdzLmZvbnRTaXplfXB4YDtcclxuICBcclxuXHRcdGNvbnN0IGxvYWRpbmdTcGFuID0gZWxlbWVudC5jcmVhdGVTcGFuKCk7XHJcblx0XHRsb2FkaW5nU3Bhbi50ZXh0Q29udGVudCA9IFwiLi4uXCI7XHJcblx0XHRsb2FkaW5nU3Bhbi5zdHlsZS5mb250U2l6ZSA9IGAke3RoaXMuc2V0dGluZ3MuZGF0YUZvbnRTaXplfXB4YDtcclxuXHQgIH1cclxuICBcclxuXHQgIGVsZW1lbnQuc3R5bGUuY29sb3IgPSB0aGlzLnNldHRpbmdzLmZvbnRDb2xvcjtcclxuXHQgIGVsZW1lbnQuc3R5bGUuYmFja2dyb3VuZENvbG9yID0gdGhpcy5zZXR0aW5ncy5iYWNrZ3JvdW5kQ29sb3I7XHJcbiAgXHJcblx0ICAvLyBDb21wdXRlIHZhdWx0IHdvcmQgY291bnQgYXN5bmNocm9ub3VzbHlcclxuXHQgIGNvbnN0IHZhbHVlID0gYXdhaXQgdGhpcy5jb21wdXRlVmF1bHRXb3JkQ291bnQoKTtcclxuXHQgIGNvbnN0IGZvcm1hdHRlZCA9IHRoaXMuZm9ybWF0TnVtYmVyKHZhbHVlKTtcclxuICBcclxuXHQgIC8vIFVwZGF0ZSB3aXRoIGFjdHVhbCB2YWx1ZVxyXG5cdCAgZWxlbWVudC5lbXB0eSgpO1xyXG4gIFxyXG5cdCAgaWYgKGVudHJ5LnRpdGxlQWZ0ZXJWYWx1ZSkge1xyXG5cdFx0aWYgKGljb24pIHtcclxuXHRcdCAgY29uc3QgaWNvblNwYW4gPSBlbGVtZW50LmNyZWF0ZVNwYW4oKTtcclxuXHRcdCAgaWNvblNwYW4udGV4dENvbnRlbnQgPSBpY29uO1xyXG5cdFx0ICBpY29uU3Bhbi5zdHlsZS5mb250U2l6ZSA9IGAke3RoaXMuc2V0dGluZ3MuZm9udFNpemV9cHhgO1xyXG5cdFx0fVxyXG5cdFx0Y29uc3QgdmFsdWVTcGFuID0gZWxlbWVudC5jcmVhdGVTcGFuKCk7XHJcblx0XHR2YWx1ZVNwYW4udGV4dENvbnRlbnQgPSBmb3JtYXR0ZWQ7XHJcblx0XHR2YWx1ZVNwYW4uc3R5bGUuZm9udFNpemUgPSBgJHt0aGlzLnNldHRpbmdzLmRhdGFGb250U2l6ZX1weGA7XHJcbiAgXHJcblx0XHRjb25zdCB0aXRsZVNwYW4gPSBlbGVtZW50LmNyZWF0ZVNwYW4oKTtcclxuXHRcdHRpdGxlU3Bhbi50ZXh0Q29udGVudCA9IHRpdGxlO1xyXG5cdFx0dGl0bGVTcGFuLnN0eWxlLmZvbnRTaXplID0gYCR7dGhpcy5zZXR0aW5ncy5mb250U2l6ZX1weGA7XHJcblx0ICB9IGVsc2Uge1xyXG5cdFx0aWYgKGljb24pIHtcclxuXHRcdCAgY29uc3QgaWNvblNwYW4gPSBlbGVtZW50LmNyZWF0ZVNwYW4oKTtcclxuXHRcdCAgaWNvblNwYW4udGV4dENvbnRlbnQgPSBpY29uO1xyXG5cdFx0ICBpY29uU3Bhbi5zdHlsZS5mb250U2l6ZSA9IGAke3RoaXMuc2V0dGluZ3MuZm9udFNpemV9cHhgO1xyXG5cdFx0fVxyXG5cdFx0Y29uc3QgdGl0bGVTcGFuID0gZWxlbWVudC5jcmVhdGVTcGFuKCk7XHJcblx0XHR0aXRsZVNwYW4udGV4dENvbnRlbnQgPSB0aXRsZTtcclxuXHRcdHRpdGxlU3Bhbi5zdHlsZS5mb250U2l6ZSA9IGAke3RoaXMuc2V0dGluZ3MuZm9udFNpemV9cHhgO1xyXG4gIFxyXG5cdFx0Y29uc3QgdmFsdWVTcGFuID0gZWxlbWVudC5jcmVhdGVTcGFuKCk7XHJcblx0XHR2YWx1ZVNwYW4udGV4dENvbnRlbnQgPSBmb3JtYXR0ZWQ7XHJcblx0XHR2YWx1ZVNwYW4uc3R5bGUuZm9udFNpemUgPSBgJHt0aGlzLnNldHRpbmdzLmRhdGFGb250U2l6ZX1weGA7XHJcblx0ICB9XHJcbiAgXHJcblx0ICAvLyBBZGQgY3VzdG9tIHRvb2x0aXBcclxuXHQgIGNvbnN0IHRvb2x0aXBDb250ZW50ID0gdGhpcy5nZW5lcmF0ZVRvb2x0aXAoZW50cnksIHZhbHVlKTtcclxuICBcclxuXHQgIGVsZW1lbnQub25tb3VzZWVudGVyID0gKGU6IE1vdXNlRXZlbnQpID0+IHtcclxuXHRcdHRoaXMuc2hvd1Rvb2x0aXAoZWxlbWVudCwgdG9vbHRpcENvbnRlbnQsIGUpO1xyXG5cdCAgfTtcclxuXHQgIGVsZW1lbnQub25tb3VzZWxlYXZlID0gKCkgPT4ge1xyXG5cdFx0dGhpcy5oaWRlVG9vbHRpcCgpO1xyXG5cdCAgfTtcclxuXHR9XHJcbiAgXHJcblx0Y29tcHV0ZVZhbHVlKGVudHJ5OiBTdGF0dXNCYXJFbnRyeSk6IG51bWJlciB8IG51bGwge1xyXG5cdCAgLy8gSGFuZGxlIG5vdGUgYW5kIHZhdWx0IGRpc3BsYXkgdHlwZXMgc2VwYXJhdGVseSAodGhleSBpZ25vcmUgcmFuZ2UpXHJcblx0ICBpZiAoZW50cnkuZGlzcGxheVR5cGUgPT09IFwibm90ZVwiKSB7XHJcblx0XHRyZXR1cm4gdGhpcy5jb21wdXRlTm90ZVdvcmRDb3VudCgpO1xyXG5cdCAgfVxyXG4gIFxyXG5cdCAgaWYgKGVudHJ5LmRpc3BsYXlUeXBlID09PSBcInZhdWx0XCIpIHtcclxuXHRcdC8vIFRoaXMgaXMgaGFuZGxlZCBhc3luYyBlbHNld2hlcmUsIHJldHVybiBjYWNoZWQgdmFsdWUgb3IgbnVsbFxyXG5cdFx0cmV0dXJuIHRoaXMudmF1bHRXb3JkQ291bnRDYWNoZT8uY291bnQgPz8gbnVsbDtcclxuXHQgIH1cclxuICBcclxuXHQgIGNvbnN0IGNhY2hlS2V5ID0gYCR7ZW50cnkuaWR9LSR7dGhpcy5tZW1vcnlXb3JkQ291bnR9LSR7dGhpcy5sYXN0Rmx1c2hUaW1lfWA7XHJcblx0ICBjb25zdCBjYWNoZWQgPSB0aGlzLmNvbXB1dGVkQ2FjaGUuZ2V0KGNhY2hlS2V5KTtcclxuICBcclxuXHQgIGlmIChjYWNoZWQgJiYgRGF0ZS5ub3coKSAtIGNhY2hlZC50aW1lc3RhbXAgPCAxMDAwKSB7XHJcblx0XHRyZXR1cm4gY2FjaGVkLnZhbHVlO1xyXG5cdCAgfVxyXG4gIFxyXG5cdCAgY29uc3QgeyBzdGFydERhdGUsIGVuZERhdGUgfSA9IHRoaXMuZ2V0RGF0ZVJhbmdlKGVudHJ5LnJhbmdlKTtcclxuXHQgIGNvbnN0IGRhdGEgPSB0aGlzLmdldERhdGFJblJhbmdlKHN0YXJ0RGF0ZSwgZW5kRGF0ZSk7XHJcbiAgXHJcblx0ICBpZiAoZGF0YS5sZW5ndGggPT09IDAgJiYgdGhpcy5tZW1vcnlXb3JkQ291bnQgPT09IDApIHtcclxuXHRcdHJldHVybiBudWxsO1xyXG5cdCAgfVxyXG4gIFxyXG5cdCAgbGV0IHJlc3VsdDogbnVtYmVyO1xyXG4gIFxyXG5cdCAgc3dpdGNoIChlbnRyeS5kaXNwbGF5VHlwZSkge1xyXG5cdFx0Y2FzZSBcInRvdGFsXCI6XHJcblx0XHQgIHJlc3VsdCA9XHJcblx0XHRcdGRhdGEucmVkdWNlKChzdW0sIHNlc3Npb24pID0+IHN1bSArIHNlc3Npb24ubWV0cmljcy53b3JkQ291bnQsIDApICtcclxuXHRcdFx0dGhpcy5tZW1vcnlXb3JkQ291bnQ7XHJcblx0XHQgIGJyZWFrO1xyXG5cdFx0Y2FzZSBcImFjdGl2ZUF2ZXJhZ2VcIjpcclxuXHRcdCAgcmVzdWx0ID0gdGhpcy5jb21wdXRlQWN0aXZlQXZlcmFnZShkYXRhLCBlbnRyeSk7XHJcblx0XHQgIGJyZWFrO1xyXG5cdFx0Y2FzZSBcInBhY2VcIjpcclxuXHRcdCAgcmVzdWx0ID0gdGhpcy5jb21wdXRlUGFjZShlbnRyeSk7XHJcblx0XHQgIGJyZWFrO1xyXG5cdFx0ZGVmYXVsdDpcclxuXHRcdCAgcmVzdWx0ID0gMDtcclxuXHQgIH1cclxuICBcclxuXHQgIHRoaXMuY29tcHV0ZWRDYWNoZS5zZXQoY2FjaGVLZXksIHsgdmFsdWU6IHJlc3VsdCwgdGltZXN0YW1wOiBEYXRlLm5vdygpIH0pO1xyXG5cdCAgcmV0dXJuIHJlc3VsdDtcclxuXHR9XHJcbiAgXHJcblx0Y29tcHV0ZU5vdGVXb3JkQ291bnQoKTogbnVtYmVyIHwgbnVsbCB7XHJcblx0ICAvLyBJZiB0ZXh0IGlzIHNlbGVjdGVkLCBzaG93IHNlbGVjdGVkIHRleHQgd29yZCBjb3VudCBpbnN0ZWFkXHJcblx0ICBpZiAodGhpcy5zZWxlY3RlZFRleHRXb3JkQ291bnQgIT09IG51bGwpIHtcclxuXHRcdHJldHVybiB0aGlzLnNlbGVjdGVkVGV4dFdvcmRDb3VudDtcclxuXHQgIH1cclxuICBcclxuXHQgIGNvbnN0IGFjdGl2ZVZpZXcgPSB0aGlzLmFwcC53b3Jrc3BhY2UuZ2V0QWN0aXZlVmlld09mVHlwZShNYXJrZG93blZpZXcpO1xyXG5cdCAgaWYgKCFhY3RpdmVWaWV3IHx8ICFhY3RpdmVWaWV3LmZpbGUpIHtcclxuXHRcdHJldHVybiBudWxsO1xyXG5cdCAgfVxyXG4gIFxyXG5cdCAgY29uc3QgZmlsZVBhdGggPSBhY3RpdmVWaWV3LmZpbGUucGF0aDtcclxuICBcclxuXHQgIC8vIENoZWNrIGNhY2hlIGZpcnN0IChjYWNoZSBmb3IgMiBzZWNvbmRzIHRvIGF2b2lkIHJlY291bnRpbmcgb24gZXZlcnkga2V5c3Ryb2tlKVxyXG5cdCAgY29uc3QgY2FjaGVkID0gdGhpcy5ub3RlV29yZENvdW50Q2FjaGUuZ2V0KGZpbGVQYXRoKTtcclxuXHQgIGlmIChjYWNoZWQgJiYgRGF0ZS5ub3coKSAtIGNhY2hlZC50aW1lc3RhbXAgPCAyMDAwKSB7XHJcblx0XHRyZXR1cm4gY2FjaGVkLmNvdW50O1xyXG5cdCAgfVxyXG4gIFxyXG5cdCAgLy8gQ291bnQgd29yZHMgaW4gY3VycmVudCBub3RlXHJcblx0ICBjb25zdCBjb250ZW50ID0gYWN0aXZlVmlldy5lZGl0b3IuZ2V0VmFsdWUoKTtcclxuXHQgIGNvbnN0IGNvdW50ID0gdGhpcy5jb3VudFdvcmRzKGNvbnRlbnQpO1xyXG4gIFxyXG5cdCAgLy8gQ2FjaGUgdGhlIHJlc3VsdFxyXG5cdCAgdGhpcy5ub3RlV29yZENvdW50Q2FjaGUuc2V0KGZpbGVQYXRoLCB7XHJcblx0XHRjb3VudDogY291bnQsXHJcblx0XHR0aW1lc3RhbXA6IERhdGUubm93KCksXHJcblx0ICB9KTtcclxuICBcclxuXHQgIHJldHVybiBjb3VudDtcclxuXHR9XHJcbiAgXHJcblx0YXN5bmMgY29tcHV0ZVZhdWx0V29yZENvdW50KCk6IFByb21pc2U8bnVtYmVyPiB7XHJcblx0ICAvLyBDaGVjayBjYWNoZSBmaXJzdCAoY2FjaGUgZm9yIDMwIHNlY29uZHMgYW5kIG9ubHkgcmVjYWxjdWxhdGUgaWYgZmlsZSBjb3VudCBjaGFuZ2VkKVxyXG5cdCAgY29uc3QgY3VycmVudEZpbGVDb3VudCA9IHRoaXMuYXBwLnZhdWx0LmdldE1hcmtkb3duRmlsZXMoKS5sZW5ndGg7XHJcbiAgXHJcblx0ICBpZiAoXHJcblx0XHR0aGlzLnZhdWx0V29yZENvdW50Q2FjaGUgJiZcclxuXHRcdERhdGUubm93KCkgLSB0aGlzLnZhdWx0V29yZENvdW50Q2FjaGUudGltZXN0YW1wIDwgMzAwMDAgJiZcclxuXHRcdHRoaXMudmF1bHRXb3JkQ291bnRDYWNoZS5maWxlQ291bnQgPT09IGN1cnJlbnRGaWxlQ291bnRcclxuXHQgICkge1xyXG5cdFx0cmV0dXJuIHRoaXMudmF1bHRXb3JkQ291bnRDYWNoZS5jb3VudDtcclxuXHQgIH1cclxuICBcclxuXHQgIC8vIENhbGN1bGF0ZSB2YXVsdCB3b3JkIGNvdW50IGFzeW5jaHJvbm91c2x5IGluIGNodW5rcyB0byBhdm9pZCBibG9ja2luZ1xyXG5cdCAgbGV0IHRvdGFsV29yZHMgPSAwO1xyXG5cdCAgY29uc3QgZmlsZXMgPSB0aGlzLmFwcC52YXVsdC5nZXRNYXJrZG93bkZpbGVzKCk7XHJcbiAgXHJcblx0ICAvLyBQcm9jZXNzIGluIGNodW5rcyBvZiA1MCBmaWxlcyB0byBhdm9pZCBVSSBmcmVlemVcclxuXHQgIGNvbnN0IGNodW5rU2l6ZSA9IDUwO1xyXG5cdCAgZm9yIChsZXQgaSA9IDA7IGkgPCBmaWxlcy5sZW5ndGg7IGkgKz0gY2h1bmtTaXplKSB7XHJcblx0XHRjb25zdCBjaHVuayA9IGZpbGVzLnNsaWNlKGksIGkgKyBjaHVua1NpemUpO1xyXG4gIFxyXG5cdFx0Ly8gUHJvY2VzcyBjaHVua1xyXG5cdFx0Zm9yIChjb25zdCBmaWxlIG9mIGNodW5rKSB7XHJcblx0XHQgIHRyeSB7XHJcblx0XHRcdGNvbnN0IGNvbnRlbnQgPSBhd2FpdCB0aGlzLmFwcC52YXVsdC5jYWNoZWRSZWFkKGZpbGUpO1xyXG5cdFx0XHR0b3RhbFdvcmRzICs9IHRoaXMuY291bnRXb3Jkcyhjb250ZW50KTtcclxuXHRcdCAgfSBjYXRjaCAoZXJyb3IpIHtcclxuXHRcdFx0Y29uc29sZS5lcnJvcihgRmFpbGVkIHRvIHJlYWQgZmlsZSAke2ZpbGUucGF0aH06YCwgZXJyb3IpO1xyXG5cdFx0ICB9XHJcblx0XHR9XHJcbiAgXHJcblx0XHQvLyBZaWVsZCB0byBVSSB0aHJlYWQgZXZlcnkgY2h1bmtcclxuXHRcdGlmIChpICsgY2h1bmtTaXplIDwgZmlsZXMubGVuZ3RoKSB7XHJcblx0XHQgIGF3YWl0IG5ldyBQcm9taXNlKChyZXNvbHZlKSA9PiBzZXRUaW1lb3V0KHJlc29sdmUsIDApKTtcclxuXHRcdH1cclxuXHQgIH1cclxuICBcclxuXHQgIC8vIENhY2hlIHRoZSByZXN1bHRcclxuXHQgIHRoaXMudmF1bHRXb3JkQ291bnRDYWNoZSA9IHtcclxuXHRcdGNvdW50OiB0b3RhbFdvcmRzLFxyXG5cdFx0dGltZXN0YW1wOiBEYXRlLm5vdygpLFxyXG5cdFx0ZmlsZUNvdW50OiBjdXJyZW50RmlsZUNvdW50LFxyXG5cdCAgfTtcclxuICBcclxuXHQgIHJldHVybiB0b3RhbFdvcmRzO1xyXG5cdH1cclxuICBcclxuXHRjb21wdXRlQWN0aXZlQXZlcmFnZShkYXRhOiBTZXNzaW9uRGF0YVtdLCBlbnRyeTogU3RhdHVzQmFyRW50cnkpOiBudW1iZXIge1xyXG5cdCAgY29uc3QgdG90YWxXb3JkcyA9XHJcblx0XHRkYXRhLnJlZHVjZSgoc3VtLCBzKSA9PiBzdW0gKyBzLm1ldHJpY3Mud29yZENvdW50LCAwKSArXHJcblx0XHR0aGlzLm1lbW9yeVdvcmRDb3VudDtcclxuXHQgIGNvbnN0IGludGVydmFsID0gZW50cnkuYXZlcmFnZUludGVydmFsIHx8IFwiZGF5XCI7XHJcbiAgXHJcblx0ICAvLyBDb3VudCBhY3RpdmUgaW50ZXJ2YWxzXHJcblx0ICBjb25zdCBhY3RpdmVJbnRlcnZhbHMgPSBuZXcgU2V0PHN0cmluZz4oKTtcclxuICBcclxuXHQgIGZvciAoY29uc3Qgc2Vzc2lvbiBvZiBkYXRhKSB7XHJcblx0XHRjb25zdCBkYXRlID0gbmV3IERhdGUoc2Vzc2lvbi5zdGFydCk7XHJcblx0XHRjb25zdCBrZXkgPSB0aGlzLmdldEludGVydmFsS2V5KGRhdGUsIGludGVydmFsKTtcclxuXHRcdGFjdGl2ZUludGVydmFscy5hZGQoa2V5KTtcclxuXHQgIH1cclxuICBcclxuXHQgIGlmICh0aGlzLm1lbW9yeVdvcmRDb3VudCA+IDApIHtcclxuXHRcdGNvbnN0IGtleSA9IHRoaXMuZ2V0SW50ZXJ2YWxLZXkobmV3IERhdGUoKSwgaW50ZXJ2YWwpO1xyXG5cdFx0YWN0aXZlSW50ZXJ2YWxzLmFkZChrZXkpO1xyXG5cdCAgfVxyXG4gIFxyXG5cdCAgY29uc3QgY291bnQgPSBhY3RpdmVJbnRlcnZhbHMuc2l6ZSB8fCAxO1xyXG5cdCAgcmV0dXJuIE1hdGgucm91bmQodG90YWxXb3JkcyAvIGNvdW50KTtcclxuXHR9XHJcbiAgXHJcblx0Z2V0SW50ZXJ2YWxLZXkoZGF0ZTogRGF0ZSwgaW50ZXJ2YWw6IHN0cmluZyk6IHN0cmluZyB7XHJcblx0ICBzd2l0Y2ggKGludGVydmFsKSB7XHJcblx0XHRjYXNlIFwibWludXRlXCI6XHJcblx0XHQgIHJldHVybiBgJHtkYXRlLmdldEZ1bGxZZWFyKCl9LSR7ZGF0ZS5nZXRNb250aCgpfS0ke2RhdGUuZ2V0RGF0ZSgpfS0ke2RhdGUuZ2V0SG91cnMoKX0tJHtkYXRlLmdldE1pbnV0ZXMoKX1gO1xyXG5cdFx0Y2FzZSBcImhvdXJcIjpcclxuXHRcdCAgcmV0dXJuIGAke2RhdGUuZ2V0RnVsbFllYXIoKX0tJHtkYXRlLmdldE1vbnRoKCl9LSR7ZGF0ZS5nZXREYXRlKCl9LSR7ZGF0ZS5nZXRIb3VycygpfWA7XHJcblx0XHRjYXNlIFwiZGF5XCI6XHJcblx0XHQgIHJldHVybiB0aGlzLmdldERhdGVTdHJpbmcoZGF0ZSk7XHJcblx0XHRjYXNlIFwid2Vla1wiOlxyXG5cdFx0ICByZXR1cm4gYCR7ZGF0ZS5nZXRGdWxsWWVhcigpfS1XJHt0aGlzLmdldFdlZWtOdW1iZXIoZGF0ZSl9YDtcclxuXHRcdGNhc2UgXCJtb250aFwiOlxyXG5cdFx0ICByZXR1cm4gYCR7ZGF0ZS5nZXRGdWxsWWVhcigpfS0ke2RhdGUuZ2V0TW9udGgoKX1gO1xyXG5cdFx0Y2FzZSBcInllYXJcIjpcclxuXHRcdCAgcmV0dXJuIGAke2RhdGUuZ2V0RnVsbFllYXIoKX1gO1xyXG5cdFx0ZGVmYXVsdDpcclxuXHRcdCAgcmV0dXJuIHRoaXMuZ2V0RGF0ZVN0cmluZyhkYXRlKTtcclxuXHQgIH1cclxuXHR9XHJcbiAgXHJcblx0Z2V0V2Vla051bWJlcihkYXRlOiBEYXRlKTogbnVtYmVyIHtcclxuXHQgIGNvbnN0IGQgPSBuZXcgRGF0ZShcclxuXHRcdERhdGUuVVRDKGRhdGUuZ2V0RnVsbFllYXIoKSwgZGF0ZS5nZXRNb250aCgpLCBkYXRlLmdldERhdGUoKSlcclxuXHQgICk7XHJcblx0ICBjb25zdCBkYXlOdW0gPSBkLmdldFVUQ0RheSgpIHx8IDc7XHJcblx0ICBkLnNldFVUQ0RhdGUoZC5nZXRVVENEYXRlKCkgKyA0IC0gZGF5TnVtKTtcclxuXHQgIGNvbnN0IHllYXJTdGFydCA9IG5ldyBEYXRlKERhdGUuVVRDKGQuZ2V0VVRDRnVsbFllYXIoKSwgMCwgMSkpO1xyXG5cdCAgcmV0dXJuIE1hdGguY2VpbCgoZC5nZXRUaW1lKCkgLSB5ZWFyU3RhcnQuZ2V0VGltZSgpKSAvIDg2NDAwMDAwICsgMSAvIDcpO1xyXG5cdH1cclxuICBcclxuXHRjb21wdXRlUGFjZShlbnRyeTogU3RhdHVzQmFyRW50cnkpOiBudW1iZXIge1xyXG5cdCAgLy8gUGFjZSA9IGN1cnJlbnQgcGVyaW9kIHRvdGFsIHZzIHByZXZpb3VzIHBlcmlvZCB0b3RhbCAoYXMgcGVyY2VudGFnZSBvciBkaWZmZXJlbmNlKVxyXG5cdCAgLy8gUmV0dXJucyB3b3JkcyBwZXIgZGF5IGNvbXBhcmVkIHRvIHByZXZpb3VzIGVxdWl2YWxlbnQgcGVyaW9kXHJcbiAgXHJcblx0ICBjb25zdCB7IHN0YXJ0RGF0ZSwgZW5kRGF0ZSB9ID0gdGhpcy5nZXREYXRlUmFuZ2UoZW50cnkucmFuZ2UpO1xyXG5cdCAgY29uc3QgcGVyaW9kTGVuZ3RoID0gZW5kRGF0ZS5nZXRUaW1lKCkgLSBzdGFydERhdGUuZ2V0VGltZSgpO1xyXG4gIFxyXG5cdCAgLy8gR2V0IHByZXZpb3VzIHBlcmlvZCBkYXRlc1xyXG5cdCAgY29uc3QgcHJldkVuZERhdGUgPSBuZXcgRGF0ZShzdGFydERhdGUuZ2V0VGltZSgpIC0gMSk7IC8vIERheSBiZWZvcmUgY3VycmVudCBwZXJpb2Qgc3RhcnRcclxuXHQgIGNvbnN0IHByZXZTdGFydERhdGUgPSBuZXcgRGF0ZShwcmV2RW5kRGF0ZS5nZXRUaW1lKCkgLSBwZXJpb2RMZW5ndGgpO1xyXG4gIFxyXG5cdCAgLy8gR2V0IGRhdGEgZm9yIGJvdGggcGVyaW9kc1xyXG5cdCAgY29uc3QgY3VycmVudERhdGEgPSB0aGlzLmdldERhdGFJblJhbmdlKHN0YXJ0RGF0ZSwgZW5kRGF0ZSk7XHJcblx0ICBjb25zdCBwcmV2aW91c0RhdGEgPSB0aGlzLmdldERhdGFJblJhbmdlKHByZXZTdGFydERhdGUsIHByZXZFbmREYXRlKTtcclxuICBcclxuXHQgIGNvbnN0IGN1cnJlbnRUb3RhbCA9XHJcblx0XHRjdXJyZW50RGF0YS5yZWR1Y2UoKHN1bSwgcykgPT4gc3VtICsgcy5tZXRyaWNzLndvcmRDb3VudCwgMCkgK1xyXG5cdFx0dGhpcy5tZW1vcnlXb3JkQ291bnQ7XHJcblx0ICBjb25zdCBwcmV2aW91c1RvdGFsID0gcHJldmlvdXNEYXRhLnJlZHVjZShcclxuXHRcdChzdW0sIHMpID0+IHN1bSArIHMubWV0cmljcy53b3JkQ291bnQsXHJcblx0XHQwXHJcblx0ICApO1xyXG4gIFxyXG5cdCAgaWYgKHByZXZpb3VzVG90YWwgPT09IDApIHtcclxuXHRcdC8vIE5vIHByZXZpb3VzIGRhdGEsIGp1c3QgcmV0dXJuIGN1cnJlbnQgdG90YWxcclxuXHRcdHJldHVybiBjdXJyZW50VG90YWw7XHJcblx0ICB9XHJcbiAgXHJcblx0ICAvLyBSZXR1cm4gdGhlIGRpZmZlcmVuY2UgKHBvc2l0aXZlID0gYWhlYWQsIG5lZ2F0aXZlID0gYmVoaW5kKVxyXG5cdCAgcmV0dXJuIGN1cnJlbnRUb3RhbCAtIHByZXZpb3VzVG90YWw7XHJcblx0fVxyXG4gIFxyXG5cdGdldERhdGVSYW5nZShyYW5nZTogc3RyaW5nKTogeyBzdGFydERhdGU6IERhdGU7IGVuZERhdGU6IERhdGUgfSB7XHJcblx0ICBjb25zdCBub3cgPSBuZXcgRGF0ZSgpO1xyXG5cdCAgY29uc3QgZW5kRGF0ZSA9IG5ldyBEYXRlKG5vdyk7XHJcblx0ICBsZXQgc3RhcnREYXRlID0gbmV3IERhdGUobm93KTtcclxuICBcclxuXHQgIHN3aXRjaCAocmFuZ2UpIHtcclxuXHRcdGNhc2UgXCJzZXNzaW9uXCI6XHJcblx0XHQgIHN0YXJ0RGF0ZSA9IG5ldyBEYXRlKHRoaXMuc2Vzc2lvblN0YXJ0VGltZSk7XHJcblx0XHQgIGJyZWFrO1xyXG5cdFx0Y2FzZSBcImhvdXJcIjpcclxuXHRcdCAgc3RhcnREYXRlLnNldEhvdXJzKHN0YXJ0RGF0ZS5nZXRIb3VycygpIC0gMSk7XHJcblx0XHQgIGJyZWFrO1xyXG5cdFx0Y2FzZSBcImRheVwiOlxyXG5cdFx0ICBzdGFydERhdGUuc2V0SG91cnMoMCwgMCwgMCwgMCk7XHJcblx0XHQgIGJyZWFrO1xyXG5cdFx0Y2FzZSBcIndlZWtcIjpcclxuXHRcdCAgc3RhcnREYXRlLnNldERhdGUoc3RhcnREYXRlLmdldERhdGUoKSAtIHN0YXJ0RGF0ZS5nZXREYXkoKSk7XHJcblx0XHQgIHN0YXJ0RGF0ZS5zZXRIb3VycygwLCAwLCAwLCAwKTtcclxuXHRcdCAgYnJlYWs7XHJcblx0XHRjYXNlIFwibW9udGhcIjpcclxuXHRcdCAgc3RhcnREYXRlLnNldERhdGUoMSk7XHJcblx0XHQgIHN0YXJ0RGF0ZS5zZXRIb3VycygwLCAwLCAwLCAwKTtcclxuXHRcdCAgYnJlYWs7XHJcblx0XHRjYXNlIFwicXVhcnRlclwiOlxyXG5cdFx0ICBjb25zdCBxdWFydGVyID0gTWF0aC5mbG9vcihzdGFydERhdGUuZ2V0TW9udGgoKSAvIDMpO1xyXG5cdFx0ICBzdGFydERhdGUuc2V0TW9udGgocXVhcnRlciAqIDMsIDEpO1xyXG5cdFx0ICBzdGFydERhdGUuc2V0SG91cnMoMCwgMCwgMCwgMCk7XHJcblx0XHQgIGJyZWFrO1xyXG5cdFx0Y2FzZSBcInllYXJcIjpcclxuXHRcdCAgc3RhcnREYXRlLnNldE1vbnRoKDAsIDEpO1xyXG5cdFx0ICBzdGFydERhdGUuc2V0SG91cnMoMCwgMCwgMCwgMCk7XHJcblx0XHQgIGJyZWFrO1xyXG5cdFx0Y2FzZSBcImxhc3QyNGhcIjpcclxuXHRcdCAgc3RhcnREYXRlLnNldEhvdXJzKHN0YXJ0RGF0ZS5nZXRIb3VycygpIC0gMjQpO1xyXG5cdFx0ICBicmVhaztcclxuXHRcdGNhc2UgXCJsYXN0N2RcIjpcclxuXHRcdCAgc3RhcnREYXRlLnNldERhdGUoc3RhcnREYXRlLmdldERhdGUoKSAtIDcpO1xyXG5cdFx0ICBicmVhaztcclxuXHRcdGNhc2UgXCJsYXN0MzBkXCI6XHJcblx0XHQgIHN0YXJ0RGF0ZS5zZXREYXRlKHN0YXJ0RGF0ZS5nZXREYXRlKCkgLSAzMCk7XHJcblx0XHQgIGJyZWFrO1xyXG5cdFx0Y2FzZSBcImxhc3Q5MGRcIjpcclxuXHRcdCAgc3RhcnREYXRlLnNldERhdGUoc3RhcnREYXRlLmdldERhdGUoKSAtIDkwKTtcclxuXHRcdCAgYnJlYWs7XHJcblx0XHRjYXNlIFwibGFzdDM2NWRcIjpcclxuXHRcdCAgc3RhcnREYXRlLnNldERhdGUoc3RhcnREYXRlLmdldERhdGUoKSAtIDM2NSk7XHJcblx0XHQgIGJyZWFrO1xyXG5cdFx0Y2FzZSBcInRvdGFsXCI6XHJcblx0XHQgIHN0YXJ0RGF0ZSA9IG5ldyBEYXRlKDApO1xyXG5cdFx0ICBicmVhaztcclxuXHQgIH1cclxuICBcclxuXHQgIHJldHVybiB7IHN0YXJ0RGF0ZSwgZW5kRGF0ZSB9O1xyXG5cdH1cclxuICBcclxuXHRnZXREYXRhSW5SYW5nZShzdGFydERhdGU6IERhdGUsIGVuZERhdGU6IERhdGUpOiBTZXNzaW9uRGF0YVtdIHtcclxuXHQgIGNvbnN0IHJlc3VsdDogU2Vzc2lvbkRhdGFbXSA9IFtdO1xyXG4gIFxyXG5cdCAgZm9yIChjb25zdCBbZGF0ZVN0ciwgc2Vzc2lvbnNdIG9mIE9iamVjdC5lbnRyaWVzKHRoaXMuZGF0YWJhc2UpKSB7XHJcblx0XHRjb25zdCBkYXRlID0gbmV3IERhdGUoZGF0ZVN0cik7XHJcblx0XHRpZiAoZGF0ZSA+PSBzdGFydERhdGUgJiYgZGF0ZSA8PSBlbmREYXRlKSB7XHJcblx0XHQgIHJlc3VsdC5wdXNoKC4uLnNlc3Npb25zKTtcclxuXHRcdH1cclxuXHQgIH1cclxuICBcclxuXHQgIHJldHVybiByZXN1bHQ7XHJcblx0fVxyXG4gIFxyXG5cdGdlbmVyYXRlVG9vbHRpcChlbnRyeTogU3RhdHVzQmFyRW50cnksIHZhbHVlOiBudW1iZXIgfCBudWxsKTogc3RyaW5nIHtcclxuXHQgIGlmICh2YWx1ZSA9PT0gbnVsbCkgcmV0dXJuIFwiTm8gZGF0YSBhdmFpbGFibGVcIjtcclxuICBcclxuXHQgIGNvbnN0IGxpbmVzID0gW1xyXG5cdFx0YCR7dGhpcy5mb3JtYXROdW1iZXJXaXRoQ29tbWFzKHZhbHVlKX0gd29yZHNgLFxyXG5cdFx0YERpc3BsYXk6ICR7ZW50cnkuZGlzcGxheVR5cGV9YCxcclxuXHQgIF07XHJcbiAgXHJcblx0ICAvLyBBZGQgcmFuZ2UgaW5mbyBvbmx5IGZvciBub24tbm90ZS92YXVsdCB0eXBlc1xyXG5cdCAgaWYgKGVudHJ5LmRpc3BsYXlUeXBlICE9PSBcIm5vdGVcIiAmJiBlbnRyeS5kaXNwbGF5VHlwZSAhPT0gXCJ2YXVsdFwiKSB7XHJcblx0XHRsaW5lcy5zcGxpY2UoMSwgMCwgYFJhbmdlOiAke2VudHJ5LnJhbmdlfWApO1xyXG4gIFxyXG5cdFx0Ly8gRmluZCBoaWdoZXN0IGRheSBpbiByYW5nZVxyXG5cdFx0Y29uc3QgeyBzdGFydERhdGUsIGVuZERhdGUgfSA9IHRoaXMuZ2V0RGF0ZVJhbmdlKGVudHJ5LnJhbmdlKTtcclxuXHRcdGxldCBoaWdoZXN0RGF5ID0geyBkYXRlOiBcIlwiLCBjb3VudDogMCB9O1xyXG4gIFxyXG5cdFx0Zm9yIChjb25zdCBbZGF0ZVN0ciwgc2Vzc2lvbnNdIG9mIE9iamVjdC5lbnRyaWVzKHRoaXMuZGF0YWJhc2UpKSB7XHJcblx0XHQgIGNvbnN0IGRhdGUgPSBuZXcgRGF0ZShkYXRlU3RyKTtcclxuXHRcdCAgaWYgKGRhdGUgPj0gc3RhcnREYXRlICYmIGRhdGUgPD0gZW5kRGF0ZSkge1xyXG5cdFx0XHRjb25zdCBjb3VudCA9IHNlc3Npb25zLnJlZHVjZShcclxuXHRcdFx0ICAoc3VtLCBzKSA9PiBzdW0gKyBzLm1ldHJpY3Mud29yZENvdW50LFxyXG5cdFx0XHQgIDBcclxuXHRcdFx0KTtcclxuXHRcdFx0aWYgKGNvdW50ID4gaGlnaGVzdERheS5jb3VudCkge1xyXG5cdFx0XHQgIGhpZ2hlc3REYXkgPSB7IGRhdGU6IGRhdGVTdHIsIGNvdW50IH07XHJcblx0XHRcdH1cclxuXHRcdCAgfVxyXG5cdFx0fVxyXG4gIFxyXG5cdFx0aWYgKGhpZ2hlc3REYXkuY291bnQgPiAwKSB7XHJcblx0XHQgIGNvbnN0IFt5ZWFyLCBtb250aCwgZGF5XSA9IGhpZ2hlc3REYXkuZGF0ZS5zcGxpdChcIi1cIik7XHJcblx0XHQgIGxpbmVzLnB1c2goXHJcblx0XHRcdGBIaWdoZXN0OiAke2RheX0tJHttb250aH0tJHt5ZWFyLnNsaWNlKDIpfTogJHt0aGlzLmZvcm1hdE51bWJlcldpdGhDb21tYXMoaGlnaGVzdERheS5jb3VudCl9YFxyXG5cdFx0ICApO1xyXG5cdFx0fVxyXG4gIFxyXG5cdFx0Ly8gQWRkIHBhY2UgaW5mbyBpZiBhcHBsaWNhYmxlXHJcblx0XHRpZiAoZW50cnkuZGlzcGxheVR5cGUgPT09IFwicGFjZVwiKSB7XHJcblx0XHQgIGlmICh2YWx1ZSA+IDApIHtcclxuXHRcdFx0bGluZXMucHVzaChgKyR7dGhpcy5mb3JtYXROdW1iZXJXaXRoQ29tbWFzKHZhbHVlKX0gdnMgbGFzdCBwZXJpb2RgKTtcclxuXHRcdCAgfSBlbHNlIGlmICh2YWx1ZSA8IDApIHtcclxuXHRcdFx0bGluZXMucHVzaChgJHt0aGlzLmZvcm1hdE51bWJlcldpdGhDb21tYXModmFsdWUpfSB2cyBsYXN0IHBlcmlvZGApO1xyXG5cdFx0ICB9IGVsc2Uge1xyXG5cdFx0XHRsaW5lcy5wdXNoKFwiU2FtZSBhcyBsYXN0IHBlcmlvZFwiKTtcclxuXHRcdCAgfVxyXG5cdFx0fVxyXG5cdCAgfSBlbHNlIGlmIChlbnRyeS5kaXNwbGF5VHlwZSA9PT0gXCJub3RlXCIpIHtcclxuXHRcdGlmICh0aGlzLnNlbGVjdGVkVGV4dFdvcmRDb3VudCAhPT0gbnVsbCkge1xyXG5cdFx0ICBsaW5lcy5wdXNoKFwiU2VsZWN0ZWQgdGV4dFwiKTtcclxuXHRcdH0gZWxzZSB7XHJcblx0XHQgIGxpbmVzLnB1c2goXCJDdXJyZW50IG5vdGVcIik7XHJcblx0XHR9XHJcblx0ICB9IGVsc2UgaWYgKGVudHJ5LmRpc3BsYXlUeXBlID09PSBcInZhdWx0XCIpIHtcclxuXHRcdGxpbmVzLnB1c2goXCJFbnRpcmUgdmF1bHRcIik7XHJcblx0XHRpZiAodGhpcy52YXVsdFdvcmRDb3VudENhY2hlKSB7XHJcblx0XHQgIGxpbmVzLnB1c2goYCR7dGhpcy52YXVsdFdvcmRDb3VudENhY2hlLmZpbGVDb3VudH0gZmlsZXNgKTtcclxuXHRcdH1cclxuXHQgIH1cclxuICBcclxuXHQgIHJldHVybiBsaW5lcy5qb2luKFwiXFxuXCIpO1xyXG5cdH1cclxuICBcclxuXHRmb3JtYXROdW1iZXIobnVtOiBudW1iZXIpOiBzdHJpbmcge1xyXG5cdCAgaWYgKG51bSA8IDEwMDApIHJldHVybiBudW0udG9TdHJpbmcoKTtcclxuXHQgIGlmIChudW0gPCAxMDAwMCkgcmV0dXJuIChudW0gLyAxMDAwKS50b0ZpeGVkKDEpICsgXCJrXCI7XHJcblx0ICBpZiAobnVtIDwgMTAwMDAwMCkgcmV0dXJuIE1hdGgucm91bmQobnVtIC8gMTAwMCkgKyBcImtcIjtcclxuXHQgIHJldHVybiAobnVtIC8gMTAwMDAwMCkudG9GaXhlZCgxKSArIFwibVwiO1xyXG5cdH1cclxuICBcclxuXHRmb3JtYXROdW1iZXJXaXRoQ29tbWFzKG51bTogbnVtYmVyKTogc3RyaW5nIHtcclxuXHQgIHJldHVybiBudW0udG9TdHJpbmcoKS5yZXBsYWNlKC9cXEIoPz0oXFxkezN9KSsoPyFcXGQpKS9nLCBcIixcIik7XHJcblx0fVxyXG4gIFxyXG5cdGFzeW5jIGxvYWRTZXR0aW5ncygpIHtcclxuXHQgIC8vIFNldHRpbmdzIGFyZSBzdG9yZWQgaW4gZGF0YS5qc29uIChPYnNpZGlhbidzIGRlZmF1bHQpXHJcblx0ICB0aGlzLnNldHRpbmdzID0gT2JqZWN0LmFzc2lnbih7fSwgREVGQVVMVF9TRVRUSU5HUywgYXdhaXQgdGhpcy5sb2FkRGF0YSgpKTtcclxuXHR9XHJcbiAgXHJcblx0YXN5bmMgc2F2ZVNldHRpbmdzKCkge1xyXG5cdCAgLy8gU2V0dGluZ3Mgc2F2ZWQgdG8gZGF0YS5qc29uIChPYnNpZGlhbidzIGRlZmF1bHQpXHJcblx0ICBhd2FpdCB0aGlzLnNhdmVEYXRhKHRoaXMuc2V0dGluZ3MpO1xyXG5cdCAgdGhpcy5zZXR1cFN0YXR1c0JhcigpO1xyXG5cdH1cclxuICB9XHJcbiAgXHJcbiAgY2xhc3MgRWZmb3J0Q291bnRlclNldHRpbmdUYWIgZXh0ZW5kcyBQbHVnaW5TZXR0aW5nVGFiIHtcblx0cGx1Z2luOiBFZmZvcnRDb3VudGVyUGx1Z2luO1xuXHRkcmFnZ2VkRW50cnk6IFN0YXR1c0JhckVudHJ5IHwgbnVsbCA9IG51bGw7XG4gIFxyXG5cdGNvbnN0cnVjdG9yKGFwcDogQXBwLCBwbHVnaW46IEVmZm9ydENvdW50ZXJQbHVnaW4pIHtcclxuXHQgIHN1cGVyKGFwcCwgcGx1Z2luKTtcblx0ICB0aGlzLnBsdWdpbiA9IHBsdWdpbjtcblx0fVxuXG5cdHBhcnNlUGl4ZWxTaXplKHZhbHVlOiBzdHJpbmcsIGZhbGxiYWNrOiBudW1iZXIsIG1pbjogbnVtYmVyLCBtYXg6IG51bWJlcik6IG51bWJlciB8IG51bGwge1xuXHQgIGNvbnN0IHBhcnNlZCA9IE51bWJlcih2YWx1ZSk7XG5cdCAgaWYgKCFOdW1iZXIuaXNJbnRlZ2VyKHBhcnNlZCkgfHwgcGFyc2VkIDwgbWluIHx8IHBhcnNlZCA+IG1heCkge1xuXHRcdG5ldyBOb3RpY2UoYEVudGVyIGEgd2hvbGUgbnVtYmVyIGZyb20gJHttaW59IHRvICR7bWF4fWApO1xuXHRcdHJldHVybiBudWxsO1xuXHQgIH1cblxuXHQgIHJldHVybiBwYXJzZWQgfHwgZmFsbGJhY2s7XG5cdH1cblxuXHRpc1ZhbGlkQ3NzQ29sb3IodmFsdWU6IHN0cmluZyk6IGJvb2xlYW4ge1xuXHQgIHJldHVybiB2YWx1ZSA9PT0gXCJ0cmFuc3BhcmVudFwiIHx8IENTUy5zdXBwb3J0cyhcImNvbG9yXCIsIHZhbHVlKTtcblx0fVxuXG5cdGFzeW5jIHVwZGF0ZUNvbG9yU2V0dGluZyhcblx0ICB2YWx1ZTogc3RyaW5nLFxuXHQgIGZhbGxiYWNrOiBzdHJpbmcsXG5cdCAgYXNzaWduOiAodmFsdWU6IHN0cmluZykgPT4gdm9pZFxuXHQpIHtcblx0ICBjb25zdCBuZXh0VmFsdWUgPSB2YWx1ZS50cmltKCkgfHwgZmFsbGJhY2s7XG5cdCAgaWYgKCF0aGlzLmlzVmFsaWRDc3NDb2xvcihuZXh0VmFsdWUpKSB7XG5cdFx0bmV3IE5vdGljZShcIkVudGVyIGEgdmFsaWQgQ1NTIGNvbG9yLCBzdWNoIGFzICNkY2RkZGUgb3IgdHJhbnNwYXJlbnRcIik7XG5cdFx0cmV0dXJuO1xuXHQgIH1cblxuXHQgIGFzc2lnbihuZXh0VmFsdWUpO1xuXHQgIGF3YWl0IHRoaXMucGx1Z2luLnNhdmVTZXR0aW5ncygpO1xuXHR9XG4gIFxyXG5cdGRpc3BsYXkoKTogdm9pZCB7XHJcblx0ICBjb25zdCB7IGNvbnRhaW5lckVsIH0gPSB0aGlzO1xyXG5cdCAgY29udGFpbmVyRWwuZW1wdHkoKTtcclxuICBcclxuXHQgIGNvbnRhaW5lckVsLmNyZWF0ZUVsKFwiaDJcIiwgeyB0ZXh0OiBcIkVmZm9ydCBDb3VudGVyIFNldHRpbmdzXCIgfSk7XHJcbiAgXHJcblx0ICAvLyBEYXRhYmFzZSBjaGVja1xyXG5cdCAgbmV3IFNldHRpbmcoY29udGFpbmVyRWwpXHJcblx0XHQuc2V0TmFtZShcIkRhdGFiYXNlIFN0YXR1c1wiKVxyXG5cdFx0LnNldERlc2MoXCJDaGVjayBhbmQgaW5pdGlhbGl6ZSBkYXRhYmFzZS5qc29uXCIpXHJcblx0XHQuYWRkQnV0dG9uKChidXR0b24pID0+XHJcblx0XHQgIGJ1dHRvbi5zZXRCdXR0b25UZXh0KFwiQ2hlY2sgRGF0YWJhc2VcIikub25DbGljayhhc3luYyAoKSA9PiB7XHJcblx0XHRcdGNvbnN0IHBhdGggPSBgJHt0aGlzLnBsdWdpbi5tYW5pZmVzdC5kaXJ9L2RhdGFiYXNlLmpzb25gO1xyXG5cdFx0XHRjb25zdCBleGlzdHMgPSBhd2FpdCB0aGlzLmFwcC52YXVsdC5hZGFwdGVyLmV4aXN0cyhwYXRoKTtcclxuICBcclxuXHRcdFx0aWYgKCFleGlzdHMpIHtcclxuXHRcdFx0ICBhd2FpdCB0aGlzLmFwcC52YXVsdC5hZGFwdGVyLndyaXRlKFxyXG5cdFx0XHRcdHBhdGgsXHJcblx0XHRcdFx0SlNPTi5zdHJpbmdpZnkoe30sIG51bGwsIDIpXHJcblx0XHRcdCAgKTtcclxuXHRcdFx0ICBuZXcgTm90aWNlKFwiRGF0YWJhc2UgY3JlYXRlZCBzdWNjZXNzZnVsbHlcIik7XHJcblx0XHRcdH0gZWxzZSB7XHJcblx0XHRcdCAgbmV3IE5vdGljZShcIkRhdGFiYXNlIGFscmVhZHkgZXhpc3RzXCIpO1xyXG5cdFx0XHR9XHJcblx0XHQgIH0pXHJcblx0XHQpO1xyXG4gIFxyXG5cdCAgLy8gSW1wb3J0L0V4cG9ydFxyXG5cdCAgbmV3IFNldHRpbmcoY29udGFpbmVyRWwpXHJcblx0XHQuc2V0TmFtZShcIkltcG9ydC9FeHBvcnQgRGF0YWJhc2VcIilcclxuXHRcdC5zZXREZXNjKFwiQmFja3VwIG9yIHJlc3RvcmUgeW91ciB3b3JkIGNvdW50IGRhdGFcIilcclxuXHRcdC5hZGRCdXR0b24oKGJ1dHRvbikgPT5cclxuXHRcdCAgYnV0dG9uLnNldEJ1dHRvblRleHQoXCJFeHBvcnRcIikub25DbGljayhhc3luYyAoKSA9PiB7XHJcblx0XHRcdGNvbnN0IGRhdGEgPSBKU09OLnN0cmluZ2lmeSh0aGlzLnBsdWdpbi5kYXRhYmFzZSwgbnVsbCwgMik7XHJcblx0XHRcdGNvbnN0IGJsb2IgPSBuZXcgQmxvYihbZGF0YV0sIHsgdHlwZTogXCJhcHBsaWNhdGlvbi9qc29uXCIgfSk7XHJcblx0XHRcdGNvbnN0IHVybCA9IFVSTC5jcmVhdGVPYmplY3RVUkwoYmxvYik7XHJcblx0XHRcdGNvbnN0IGEgPSBkb2N1bWVudC5jcmVhdGVFbGVtZW50KFwiYVwiKTtcclxuXHRcdFx0YS5ocmVmID0gdXJsO1xyXG5cdFx0XHRhLmRvd25sb2FkID0gXCJlZmZvcnQtY291bnRlci1iYWNrdXAuanNvblwiO1xyXG5cdFx0XHRhLmNsaWNrKCk7XHJcblx0XHRcdFVSTC5yZXZva2VPYmplY3RVUkwodXJsKTtcclxuXHRcdCAgfSlcclxuXHRcdClcclxuXHRcdC5hZGRCdXR0b24oKGJ1dHRvbikgPT5cclxuXHRcdCAgYnV0dG9uLnNldEJ1dHRvblRleHQoXCJJbXBvcnRcIikub25DbGljayhhc3luYyAoKSA9PiB7XHJcblx0XHRcdGNvbnN0IGlucHV0ID0gZG9jdW1lbnQuY3JlYXRlRWxlbWVudChcImlucHV0XCIpO1xyXG5cdFx0XHRpbnB1dC50eXBlID0gXCJmaWxlXCI7XHJcblx0XHRcdGlucHV0LmFjY2VwdCA9IFwiLmpzb25cIjtcclxuXHRcdFx0aW5wdXQub25jaGFuZ2UgPSBhc3luYyAoKSA9PiB7XHJcblx0XHRcdCAgY29uc3QgZmlsZSA9IGlucHV0LmZpbGVzPy5bMF07XHJcblx0XHRcdCAgaWYgKGZpbGUpIHtcclxuXHRcdFx0XHRjb25zdCB0ZXh0ID0gYXdhaXQgZmlsZS50ZXh0KCk7XHJcblx0XHRcdFx0dHJ5IHtcclxuXHRcdFx0XHQgIGNvbnN0IGRhdGEgPSBwYXJzZURhdGFiYXNlSnNvbih0ZXh0KTtcblx0XHRcdFx0ICB0aGlzLnBsdWdpbi5kYXRhYmFzZSA9IGRhdGE7XG5cdFx0XHRcdCAgY29uc3QgcGF0aCA9IGAke3RoaXMucGx1Z2luLm1hbmlmZXN0LmRpcn0vZGF0YWJhc2UuanNvbmA7XHJcblx0XHRcdFx0ICBhd2FpdCB0aGlzLmFwcC52YXVsdC5hZGFwdGVyLndyaXRlKFxyXG5cdFx0XHRcdFx0cGF0aCxcclxuXHRcdFx0XHRcdEpTT04uc3RyaW5naWZ5KGRhdGEsIG51bGwsIDIpXHJcblx0XHRcdFx0ICApO1xyXG5cdFx0XHRcdCAgbmV3IE5vdGljZShcIkRhdGFiYXNlIGltcG9ydGVkIHN1Y2Nlc3NmdWxseVwiKTtcclxuXHRcdFx0XHQgIHRoaXMucGx1Z2luLmludmFsaWRhdGVDYWNoZSgpO1xyXG5cdFx0XHRcdCAgdGhpcy5wbHVnaW4udXBkYXRlU3RhdHVzQmFyKCk7XHJcblx0XHRcdFx0fSBjYXRjaCAoZSkge1xyXG5cdFx0XHRcdCAgbmV3IE5vdGljZShcIkZhaWxlZCB0byBpbXBvcnQ6IEludmFsaWQgSlNPTiBmaWxlXCIpO1xyXG5cdFx0XHRcdH1cclxuXHRcdFx0ICB9XHJcblx0XHRcdH07XHJcblx0XHRcdGlucHV0LmNsaWNrKCk7XHJcblx0XHQgIH0pXHJcblx0XHQpO1xyXG4gIFxyXG5cdCAgLy8gQXBwZWFyYW5jZSBzZXR0aW5nc1xyXG5cdCAgbmV3IFNldHRpbmcoY29udGFpbmVyRWwpXHJcblx0XHQuc2V0TmFtZShcIlRpdGxlIEZvbnQgU2l6ZVwiKVxyXG5cdFx0LnNldERlc2MoXCJTdGF0dXMgYmFyIHRpdGxlL2xhYmVsIGZvbnQgc2l6ZSBpbiBwaXhlbHNcIilcclxuXHRcdC5hZGRUZXh0KCh0ZXh0KSA9PlxyXG5cdFx0ICB0ZXh0XHJcblx0XHRcdC5zZXRQbGFjZWhvbGRlcihcIjE0XCIpXG5cdFx0XHQuc2V0VmFsdWUoU3RyaW5nKHRoaXMucGx1Z2luLnNldHRpbmdzLmZvbnRTaXplKSlcblx0XHRcdC5vbkNoYW5nZShhc3luYyAodmFsdWUpID0+IHtcblx0XHRcdCAgY29uc3Qgc2l6ZSA9IHRoaXMucGFyc2VQaXhlbFNpemUodmFsdWUsIDE0LCA4LCA0OCk7XG5cdFx0XHQgIGlmIChzaXplID09PSBudWxsKSByZXR1cm47XG5cblx0XHRcdCAgdGhpcy5wbHVnaW4uc2V0dGluZ3MuZm9udFNpemUgPSBzaXplO1xuXHRcdFx0ICBhd2FpdCB0aGlzLnBsdWdpbi5zYXZlU2V0dGluZ3MoKTtcblx0XHRcdH0pXG5cdFx0KTtcbiAgXHJcblx0ICBuZXcgU2V0dGluZyhjb250YWluZXJFbClcclxuXHRcdC5zZXROYW1lKFwiRGF0YSBGb250IFNpemVcIilcclxuXHRcdC5zZXREZXNjKFwiU3RhdHVzIGJhciBkYXRhL251bWJlciBmb250IHNpemUgaW4gcGl4ZWxzXCIpXHJcblx0XHQuYWRkVGV4dCgodGV4dCkgPT5cclxuXHRcdCAgdGV4dFxyXG5cdFx0XHQuc2V0UGxhY2Vob2xkZXIoXCIxNFwiKVxuXHRcdFx0LnNldFZhbHVlKFN0cmluZyh0aGlzLnBsdWdpbi5zZXR0aW5ncy5kYXRhRm9udFNpemUpKVxuXHRcdFx0Lm9uQ2hhbmdlKGFzeW5jICh2YWx1ZSkgPT4ge1xuXHRcdFx0ICBjb25zdCBzaXplID0gdGhpcy5wYXJzZVBpeGVsU2l6ZSh2YWx1ZSwgMTQsIDgsIDY0KTtcblx0XHRcdCAgaWYgKHNpemUgPT09IG51bGwpIHJldHVybjtcblxuXHRcdFx0ICB0aGlzLnBsdWdpbi5zZXR0aW5ncy5kYXRhRm9udFNpemUgPSBzaXplO1xuXHRcdFx0ICBhd2FpdCB0aGlzLnBsdWdpbi5zYXZlU2V0dGluZ3MoKTtcblx0XHRcdH0pXG5cdFx0KTtcbiAgXHJcblx0ICBuZXcgU2V0dGluZyhjb250YWluZXJFbClcclxuXHRcdC5zZXROYW1lKFwiRm9udCBDb2xvclwiKVxyXG5cdFx0LnNldERlc2MoXCJTdGF0dXMgYmFyIHRleHQgY29sb3JcIilcclxuXHRcdC5hZGRUZXh0KCh0ZXh0KSA9PlxyXG5cdFx0ICB0ZXh0XHJcblx0XHRcdC5zZXRQbGFjZWhvbGRlcihcIiNkY2RkZGVcIilcblx0XHRcdC5zZXRWYWx1ZSh0aGlzLnBsdWdpbi5zZXR0aW5ncy5mb250Q29sb3IpXG5cdFx0XHQub25DaGFuZ2UoYXN5bmMgKHZhbHVlKSA9PiB7XG5cdFx0XHQgIGF3YWl0IHRoaXMudXBkYXRlQ29sb3JTZXR0aW5nKHZhbHVlLCBERUZBVUxUX1NFVFRJTkdTLmZvbnRDb2xvciwgKG5leHRWYWx1ZSkgPT4ge1xuXHRcdFx0XHR0aGlzLnBsdWdpbi5zZXR0aW5ncy5mb250Q29sb3IgPSBuZXh0VmFsdWU7XG5cdFx0XHQgIH0pO1xuXHRcdFx0fSlcblx0XHQpO1xuICBcclxuXHQgIG5ldyBTZXR0aW5nKGNvbnRhaW5lckVsKVxyXG5cdFx0LnNldE5hbWUoXCJCYWNrZ3JvdW5kIENvbG9yXCIpXHJcblx0XHQuc2V0RGVzYyhcIlN0YXR1cyBiYXIgYmFja2dyb3VuZCBjb2xvclwiKVxyXG5cdFx0LmFkZFRleHQoKHRleHQpID0+XHJcblx0XHQgIHRleHRcclxuXHRcdFx0LnNldFBsYWNlaG9sZGVyKFwidHJhbnNwYXJlbnRcIilcblx0XHRcdC5zZXRWYWx1ZSh0aGlzLnBsdWdpbi5zZXR0aW5ncy5iYWNrZ3JvdW5kQ29sb3IpXG5cdFx0XHQub25DaGFuZ2UoYXN5bmMgKHZhbHVlKSA9PiB7XG5cdFx0XHQgIGF3YWl0IHRoaXMudXBkYXRlQ29sb3JTZXR0aW5nKFxuXHRcdFx0XHR2YWx1ZSxcblx0XHRcdFx0REVGQVVMVF9TRVRUSU5HUy5iYWNrZ3JvdW5kQ29sb3IsXG5cdFx0XHRcdChuZXh0VmFsdWUpID0+IHtcblx0XHRcdFx0ICB0aGlzLnBsdWdpbi5zZXR0aW5ncy5iYWNrZ3JvdW5kQ29sb3IgPSBuZXh0VmFsdWU7XG5cdFx0XHRcdH1cblx0XHRcdCAgKTtcblx0XHRcdH0pXG5cdFx0KTtcbiAgXHJcblx0ICBuZXcgU2V0dGluZyhjb250YWluZXJFbClcclxuXHRcdC5zZXROYW1lKFwiQWN0aXZlIEluZGljYXRvclwiKVxyXG5cdFx0LnNldERlc2MoXCJTaG93IHRyYWNraW5nIHN0YXR1cyBpbmRpY2F0b3JcIilcclxuXHRcdC5hZGRUb2dnbGUoKHRvZ2dsZSkgPT5cclxuXHRcdCAgdG9nZ2xlXHJcblx0XHRcdC5zZXRWYWx1ZSh0aGlzLnBsdWdpbi5zZXR0aW5ncy5zaG93QWN0aXZlSW5kaWNhdG9yKVxyXG5cdFx0XHQub25DaGFuZ2UoYXN5bmMgKHZhbHVlKSA9PiB7XHJcblx0XHRcdCAgdGhpcy5wbHVnaW4uc2V0dGluZ3Muc2hvd0FjdGl2ZUluZGljYXRvciA9IHZhbHVlO1xyXG5cdFx0XHQgIGF3YWl0IHRoaXMucGx1Z2luLnNhdmVTZXR0aW5ncygpO1xyXG5cdFx0XHR9KVxyXG5cdFx0KTtcclxuICBcclxuXHQgIC8vIEluZGljYXRvciBmb250IHNpemUgc2V0dGluZyAob25seSBzaG93IGlmIGluZGljYXRvciBpcyBlbmFibGVkKVxyXG5cdCAgaWYgKHRoaXMucGx1Z2luLnNldHRpbmdzLnNob3dBY3RpdmVJbmRpY2F0b3IpIHtcclxuXHRcdG5ldyBTZXR0aW5nKGNvbnRhaW5lckVsKVxyXG5cdFx0ICAuc2V0TmFtZShcIkluZGljYXRvciBGb250IFNpemVcIilcclxuXHRcdCAgLnNldERlc2MoXCJBY3RpdmUgaW5kaWNhdG9yIGljb24gc2l6ZSBpbiBwaXhlbHNcIilcclxuXHRcdCAgLmFkZFRleHQoKHRleHQpID0+XHJcblx0XHRcdHRleHRcclxuXHRcdFx0ICAuc2V0UGxhY2Vob2xkZXIoXCIxMFwiKVxuXHRcdFx0ICAuc2V0VmFsdWUoU3RyaW5nKHRoaXMucGx1Z2luLnNldHRpbmdzLmluZGljYXRvckZvbnRTaXplKSlcblx0XHRcdCAgLm9uQ2hhbmdlKGFzeW5jICh2YWx1ZSkgPT4ge1xuXHRcdFx0XHRjb25zdCBzaXplID0gdGhpcy5wYXJzZVBpeGVsU2l6ZSh2YWx1ZSwgMTAsIDQsIDMyKTtcblx0XHRcdFx0aWYgKHNpemUgPT09IG51bGwpIHJldHVybjtcblxuXHRcdFx0XHR0aGlzLnBsdWdpbi5zZXR0aW5ncy5pbmRpY2F0b3JGb250U2l6ZSA9IHNpemU7XG5cdFx0XHRcdGF3YWl0IHRoaXMucGx1Z2luLnNhdmVTZXR0aW5ncygpO1xuXHRcdFx0ICB9KVxuXHRcdCAgKTtcblx0ICB9XHJcbiAgXHJcblx0ICAvLyBTdGF0dXMgYmFyIGVudHJpZXNcclxuXHQgIGNvbnRhaW5lckVsLmNyZWF0ZUVsKFwiaDNcIiwgeyB0ZXh0OiBcIlN0YXR1cyBCYXIgRW50cmllc1wiIH0pO1xyXG5cdCAgY29udGFpbmVyRWwuY3JlYXRlRWwoXCJwXCIsIHtcclxuXHRcdHRleHQ6IFwiRHJhZyB0aGUgXHUyNjMwIGhhbmRsZSB0byByZW9yZGVyIGVudHJpZXNcIixcclxuXHRcdGNsczogXCJzZXR0aW5nLWl0ZW0tZGVzY3JpcHRpb25cIixcclxuXHQgIH0pO1xyXG4gIFxyXG5cdCAgY29uc3QgZW50cmllc0NvbnRhaW5lciA9IGNvbnRhaW5lckVsLmNyZWF0ZURpdihcInN0YXR1cy1iYXItZW50cmllc1wiKTtcclxuXHQgIHRoaXMuZGlzcGxheVN0YXR1c0JhckVudHJpZXMoZW50cmllc0NvbnRhaW5lcik7XHJcbiAgXHJcblx0ICBuZXcgU2V0dGluZyhjb250YWluZXJFbCkuYWRkQnV0dG9uKChidXR0b24pID0+XHJcblx0XHRidXR0b24uc2V0QnV0dG9uVGV4dChcIisgQWRkIEVudHJ5XCIpLm9uQ2xpY2soKCkgPT4ge1xyXG5cdFx0ICBjb25zdCBuZXdFbnRyeTogU3RhdHVzQmFyRW50cnkgPSB7XHJcblx0XHRcdGlkOiBnZW5lcmF0ZVVVSUQoKSxcclxuXHRcdFx0dGl0bGU6IFwiV29yZHM6IFwiLFxyXG5cdFx0XHR0eXBlOiBcImNvdW50XCIsXHJcblx0XHRcdHJhbmdlOiBcImRheVwiLFxyXG5cdFx0XHRkaXNwbGF5VHlwZTogXCJ0b3RhbFwiLFxyXG5cdFx0XHRvcmRlcjogdGhpcy5wbHVnaW4uc2V0dGluZ3Muc3RhdHVzQmFyRW50cmllcy5sZW5ndGgsXHJcblx0XHQgIH07XHJcblx0XHQgIHRoaXMucGx1Z2luLnNldHRpbmdzLnN0YXR1c0JhckVudHJpZXMucHVzaChuZXdFbnRyeSk7XHJcblx0XHQgIHRoaXMucGx1Z2luLnNhdmVTZXR0aW5ncygpO1xyXG5cdFx0ICB0aGlzLmRpc3BsYXkoKTtcclxuXHRcdH0pXHJcblx0ICApO1xyXG5cdH1cclxuICBcclxuXHRkaXNwbGF5U3RhdHVzQmFyRW50cmllcyhjb250YWluZXI6IEhUTUxFbGVtZW50KSB7XHJcblx0ICBjb250YWluZXIuZW1wdHkoKTtcclxuICBcclxuXHQgIC8vIFNvcnQgZW50cmllcyBieSBvcmRlciBiZWZvcmUgZGlzcGxheWluZ1xyXG5cdCAgY29uc3Qgc29ydGVkRW50cmllcyA9IFsuLi50aGlzLnBsdWdpbi5zZXR0aW5ncy5zdGF0dXNCYXJFbnRyaWVzXS5zb3J0KFxyXG5cdFx0KGEsIGIpID0+IGEub3JkZXIgLSBiLm9yZGVyXHJcblx0ICApO1xyXG4gIFxyXG5cdCAgZm9yIChjb25zdCBlbnRyeSBvZiBzb3J0ZWRFbnRyaWVzKSB7XHJcblx0XHRjb25zdCBlbnRyeVJvdyA9IGNvbnRhaW5lci5jcmVhdGVEaXYoXCJzdGF0dXMtYmFyLWVudHJ5LXJvd1wiKTtcclxuXHRcdGVudHJ5Um93LnNldEF0dHJpYnV0ZShcImRhdGEtZW50cnktaWRcIiwgZW50cnkuaWQpO1xyXG4gIFxyXG5cdFx0Ly8gRHJhZyBoYW5kbGUgd2l0aCBhY3R1YWwgZHJhZyBmdW5jdGlvbmFsaXR5XHJcblx0XHRjb25zdCBkcmFnSGFuZGxlID0gZW50cnlSb3cuY3JlYXRlRGl2KFwiZHJhZy1oYW5kbGVcIik7XHJcblx0XHRkcmFnSGFuZGxlLnNldFRleHQoXCJcdTI2MzBcIik7XHJcblx0XHRkcmFnSGFuZGxlLnNldEF0dHJpYnV0ZShcImRyYWdnYWJsZVwiLCBcInRydWVcIik7XHJcbiAgXHJcblx0XHQvLyBNYWtlIHRoZSBlbnRpcmUgcm93IGRyYWdnYWJsZSB2aWEgdGhlIGhhbmRsZVxyXG5cdFx0ZHJhZ0hhbmRsZS5hZGRFdmVudExpc3RlbmVyKFwiZHJhZ3N0YXJ0XCIsIChlKSA9PiB7XHJcblx0XHQgIHRoaXMuZHJhZ2dlZEVudHJ5ID0gZW50cnk7XHJcblx0XHQgIGVudHJ5Um93LmFkZENsYXNzKFwiZHJhZ2dpbmdcIik7XHJcblx0XHQgIGUuZGF0YVRyYW5zZmVyPy5zZXREYXRhKFwidGV4dC9wbGFpblwiLCBlbnRyeS5pZCk7XHJcblx0XHR9KTtcclxuICBcclxuXHRcdGRyYWdIYW5kbGUuYWRkRXZlbnRMaXN0ZW5lcihcImRyYWdlbmRcIiwgKCkgPT4ge1xyXG5cdFx0ICB0aGlzLmRyYWdnZWRFbnRyeSA9IG51bGw7XHJcblx0XHQgIGVudHJ5Um93LnJlbW92ZUNsYXNzKFwiZHJhZ2dpbmdcIik7XHJcblx0XHQgIGNvbnRhaW5lclxyXG5cdFx0XHQucXVlcnlTZWxlY3RvckFsbChcIi5zdGF0dXMtYmFyLWVudHJ5LXJvd1wiKVxyXG5cdFx0XHQuZm9yRWFjaCgoZWwpID0+IGVsLnJlbW92ZUNsYXNzKFwiZHJhZy1vdmVyXCIpKTtcclxuXHRcdH0pO1xyXG4gIFxyXG5cdFx0ZW50cnlSb3cuYWRkRXZlbnRMaXN0ZW5lcihcImRyYWdvdmVyXCIsIChlKSA9PiB7XHJcblx0XHQgIGUucHJldmVudERlZmF1bHQoKTtcclxuXHRcdCAgaWYgKHRoaXMuZHJhZ2dlZEVudHJ5ICYmIHRoaXMuZHJhZ2dlZEVudHJ5LmlkICE9PSBlbnRyeS5pZCkge1xyXG5cdFx0XHRlbnRyeVJvdy5hZGRDbGFzcyhcImRyYWctb3ZlclwiKTtcclxuXHRcdCAgfVxyXG5cdFx0fSk7XHJcbiAgXHJcblx0XHRlbnRyeVJvdy5hZGRFdmVudExpc3RlbmVyKFwiZHJhZ2xlYXZlXCIsICgpID0+IHtcclxuXHRcdCAgZW50cnlSb3cucmVtb3ZlQ2xhc3MoXCJkcmFnLW92ZXJcIik7XHJcblx0XHR9KTtcclxuICBcclxuXHRcdGVudHJ5Um93LmFkZEV2ZW50TGlzdGVuZXIoXCJkcm9wXCIsIGFzeW5jIChlKSA9PiB7XHJcblx0XHQgIGUucHJldmVudERlZmF1bHQoKTtcclxuXHRcdCAgZW50cnlSb3cucmVtb3ZlQ2xhc3MoXCJkcmFnLW92ZXJcIik7XHJcbiAgXHJcblx0XHQgIGlmICh0aGlzLmRyYWdnZWRFbnRyeSAmJiB0aGlzLmRyYWdnZWRFbnRyeS5pZCAhPT0gZW50cnkuaWQpIHtcclxuXHRcdFx0Ly8gU3dhcCBvcmRlcnNcclxuXHRcdFx0Y29uc3QgZHJhZ2dlZE9yZGVyID0gdGhpcy5kcmFnZ2VkRW50cnkub3JkZXI7XHJcblx0XHRcdGNvbnN0IHRhcmdldE9yZGVyID0gZW50cnkub3JkZXI7XHJcbiAgXHJcblx0XHRcdC8vIEZpbmQgZW50cmllcyBhbmQgdXBkYXRlIHRoZWlyIG9yZGVyc1xyXG5cdFx0XHRjb25zdCBlbnRyaWVzID0gdGhpcy5wbHVnaW4uc2V0dGluZ3Muc3RhdHVzQmFyRW50cmllcztcclxuXHRcdFx0Y29uc3QgZHJhZ2dlZElkeCA9IGVudHJpZXMuZmluZEluZGV4KFxyXG5cdFx0XHQgIChlKSA9PiBlLmlkID09PSB0aGlzLmRyYWdnZWRFbnRyeSEuaWRcclxuXHRcdFx0KTtcclxuXHRcdFx0Y29uc3QgdGFyZ2V0SWR4ID0gZW50cmllcy5maW5kSW5kZXgoKGUpID0+IGUuaWQgPT09IGVudHJ5LmlkKTtcclxuICBcclxuXHRcdFx0aWYgKGRyYWdnZWRJZHggIT09IC0xICYmIHRhcmdldElkeCAhPT0gLTEpIHtcclxuXHRcdFx0ICAvLyBSZW9yZGVyOiBpbnNlcnQgZHJhZ2dlZCBpdGVtIGF0IHRhcmdldCBwb3NpdGlvblxyXG5cdFx0XHQgIGNvbnN0IFtkcmFnZ2VkSXRlbV0gPSBlbnRyaWVzLnNwbGljZShkcmFnZ2VkSWR4LCAxKTtcclxuXHRcdFx0ICBjb25zdCBuZXdUYXJnZXRJZHggPSBlbnRyaWVzLmZpbmRJbmRleCgoZSkgPT4gZS5pZCA9PT0gZW50cnkuaWQpO1xyXG5cdFx0XHQgIGVudHJpZXMuc3BsaWNlKFxyXG5cdFx0XHRcdG5ld1RhcmdldElkeCArIChkcmFnZ2VkT3JkZXIgPCB0YXJnZXRPcmRlciA/IDEgOiAwKSxcclxuXHRcdFx0XHQwLFxyXG5cdFx0XHRcdGRyYWdnZWRJdGVtXHJcblx0XHRcdCAgKTtcclxuICBcclxuXHRcdFx0ICAvLyBVcGRhdGUgYWxsIG9yZGVyIHZhbHVlc1xyXG5cdFx0XHQgIGVudHJpZXMuZm9yRWFjaCgoZSwgaWR4KSA9PiB7XHJcblx0XHRcdFx0ZS5vcmRlciA9IGlkeDtcclxuXHRcdFx0ICB9KTtcclxuICBcclxuXHRcdFx0ICBhd2FpdCB0aGlzLnBsdWdpbi5zYXZlU2V0dGluZ3MoKTtcclxuXHRcdFx0ICB0aGlzLmRpc3BsYXkoKTtcclxuXHRcdFx0fVxyXG5cdFx0ICB9XHJcblx0XHR9KTtcclxuICBcclxuXHRcdC8vIFRpdGxlIGZpZWxkXHJcblx0XHRjb25zdCB0aXRsZUZpZWxkID0gZW50cnlSb3cuY3JlYXRlRGl2KCk7XHJcblx0XHR0aXRsZUZpZWxkLmNyZWF0ZUVsKFwibGFiZWxcIiwgeyB0ZXh0OiBcIlRpdGxlXCIgfSk7XHJcblx0XHRjb25zdCB0aXRsZUlucHV0ID0gdGl0bGVGaWVsZC5jcmVhdGVFbChcImlucHV0XCIsIHsgdHlwZTogXCJ0ZXh0XCIgfSk7XHJcblx0XHR0aXRsZUlucHV0LnZhbHVlID0gZW50cnkudGl0bGU7XHJcblx0XHR0aXRsZUlucHV0LmFkZEV2ZW50TGlzdGVuZXIoXCJjaGFuZ2VcIiwgYXN5bmMgKCkgPT4ge1xyXG5cdFx0ICBlbnRyeS50aXRsZSA9IHRpdGxlSW5wdXQudmFsdWU7XHJcblx0XHQgIGF3YWl0IHRoaXMucGx1Z2luLnNhdmVTZXR0aW5ncygpO1xyXG5cdFx0fSk7XHJcbiAgXHJcblx0XHQvLyBSYW5nZSBkcm9wZG93blxyXG5cdFx0Y29uc3QgcmFuZ2VGaWVsZCA9IGVudHJ5Um93LmNyZWF0ZURpdigpO1xyXG5cdFx0Y29uc3QgaXNSYW5nZURpc2FibGVkID1cclxuXHRcdCAgZW50cnkuZGlzcGxheVR5cGUgPT09IFwibm90ZVwiIHx8IGVudHJ5LmRpc3BsYXlUeXBlID09PSBcInZhdWx0XCI7XHJcblx0XHRpZiAoaXNSYW5nZURpc2FibGVkKSB7XHJcblx0XHQgIHJhbmdlRmllbGQuYWRkQ2xhc3MoXCJmaWVsZC1kaXNhYmxlZFwiKTtcclxuXHRcdH1cclxuXHRcdHJhbmdlRmllbGQuY3JlYXRlRWwoXCJsYWJlbFwiLCB7IHRleHQ6IFwiUmFuZ2VcIiB9KTtcclxuXHRcdGNvbnN0IHJhbmdlU2VsZWN0ID0gcmFuZ2VGaWVsZC5jcmVhdGVFbChcInNlbGVjdFwiKTtcclxuXHRcdHJhbmdlU2VsZWN0LmRpc2FibGVkID0gaXNSYW5nZURpc2FibGVkO1xyXG5cdFx0Y29uc3QgcmFuZ2VPcHRpb25zID0ge1xyXG5cdFx0ICBzZXNzaW9uOiBcIlNlc3Npb25cIixcclxuXHRcdCAgaG91cjogXCJIb3VyXCIsXHJcblx0XHQgIGRheTogXCJEYXlcIixcclxuXHRcdCAgd2VlazogXCJXZWVrXCIsXHJcblx0XHQgIG1vbnRoOiBcIk1vbnRoXCIsXHJcblx0XHQgIHF1YXJ0ZXI6IFwiUXVhcnRlclwiLFxyXG5cdFx0ICB5ZWFyOiBcIlllYXJcIixcclxuXHRcdCAgdG90YWw6IFwiVG90YWxcIixcclxuXHRcdCAgbGFzdDI0aDogXCJMYXN0IDI0aFwiLFxyXG5cdFx0ICBsYXN0N2Q6IFwiTGFzdCA3ZFwiLFxyXG5cdFx0ICBsYXN0MzBkOiBcIkxhc3QgMzBkXCIsXHJcblx0XHQgIGxhc3Q5MGQ6IFwiTGFzdCA5MGRcIixcclxuXHRcdCAgbGFzdDM2NWQ6IFwiTGFzdCAzNjVkXCIsXHJcblx0XHR9O1xyXG5cdFx0Zm9yIChjb25zdCBbdmFsdWUsIGxhYmVsXSBvZiBPYmplY3QuZW50cmllcyhyYW5nZU9wdGlvbnMpKSB7XHJcblx0XHQgIGNvbnN0IG9wdGlvbiA9IHJhbmdlU2VsZWN0LmNyZWF0ZUVsKFwib3B0aW9uXCIsIHsgdmFsdWUsIHRleHQ6IGxhYmVsIH0pO1xyXG5cdFx0ICBpZiAodmFsdWUgPT09IGVudHJ5LnJhbmdlKSBvcHRpb24uc2VsZWN0ZWQgPSB0cnVlO1xyXG5cdFx0fVxyXG5cdFx0cmFuZ2VTZWxlY3QuYWRkRXZlbnRMaXN0ZW5lcihcImNoYW5nZVwiLCBhc3luYyAoKSA9PiB7XHJcblx0XHQgIGVudHJ5LnJhbmdlID0gcmFuZ2VTZWxlY3QudmFsdWUgYXMgU3RhdHVzQmFyRW50cnlbXCJyYW5nZVwiXTtcclxuXHRcdCAgYXdhaXQgdGhpcy5wbHVnaW4uc2F2ZVNldHRpbmdzKCk7XHJcblx0XHR9KTtcclxuICBcclxuXHRcdC8vIERpc3BsYXkgVHlwZSBkcm9wZG93blxyXG5cdFx0Y29uc3QgZGlzcGxheUZpZWxkID0gZW50cnlSb3cuY3JlYXRlRGl2KCk7XHJcblx0XHRkaXNwbGF5RmllbGQuY3JlYXRlRWwoXCJsYWJlbFwiLCB7IHRleHQ6IFwiRGlzcGxheSBUeXBlXCIgfSk7XHJcblx0XHRjb25zdCBkaXNwbGF5U2VsZWN0ID0gZGlzcGxheUZpZWxkLmNyZWF0ZUVsKFwic2VsZWN0XCIpO1xyXG5cdFx0Y29uc3QgZGlzcGxheU9wdGlvbnMgPSB7XHJcblx0XHQgIHRvdGFsOiBcIlRvdGFsXCIsXHJcblx0XHQgIGFjdGl2ZUF2ZXJhZ2U6IFwiQWN0aXZlIEF2ZXJhZ2VcIixcclxuXHRcdCAgcGFjZTogXCJQYWNlXCIsXHJcblx0XHQgIG5vdGU6IFwiTm90ZVwiLFxyXG5cdFx0ICB2YXVsdDogXCJWYXVsdFwiLFxyXG5cdFx0fTtcclxuXHRcdGZvciAoY29uc3QgW3ZhbHVlLCBsYWJlbF0gb2YgT2JqZWN0LmVudHJpZXMoZGlzcGxheU9wdGlvbnMpKSB7XHJcblx0XHQgIGNvbnN0IG9wdGlvbiA9IGRpc3BsYXlTZWxlY3QuY3JlYXRlRWwoXCJvcHRpb25cIiwgeyB2YWx1ZSwgdGV4dDogbGFiZWwgfSk7XHJcblx0XHQgIGlmICh2YWx1ZSA9PT0gZW50cnkuZGlzcGxheVR5cGUpIG9wdGlvbi5zZWxlY3RlZCA9IHRydWU7XHJcblx0XHR9XHJcblx0XHRkaXNwbGF5U2VsZWN0LmFkZEV2ZW50TGlzdGVuZXIoXCJjaGFuZ2VcIiwgYXN5bmMgKCkgPT4ge1xyXG5cdFx0ICBlbnRyeS5kaXNwbGF5VHlwZSA9XHJcblx0XHRcdGRpc3BsYXlTZWxlY3QudmFsdWUgYXMgU3RhdHVzQmFyRW50cnlbXCJkaXNwbGF5VHlwZVwiXTtcclxuXHRcdCAgYXdhaXQgdGhpcy5wbHVnaW4uc2F2ZVNldHRpbmdzKCk7XHJcblx0XHQgIHRoaXMuZGlzcGxheSgpO1xyXG5cdFx0fSk7XHJcbiAgXHJcblx0XHQvLyBBdmVyYWdlIEludGVydmFsIChvbmx5IGZvciBhY3RpdmVBdmVyYWdlKVxyXG5cdFx0Y29uc3QgaW50ZXJ2YWxGaWVsZCA9IGVudHJ5Um93LmNyZWF0ZURpdigpO1xyXG5cdFx0aWYgKGVudHJ5LmRpc3BsYXlUeXBlID09PSBcImFjdGl2ZUF2ZXJhZ2VcIikge1xyXG5cdFx0ICBpbnRlcnZhbEZpZWxkLmNyZWF0ZUVsKFwibGFiZWxcIiwgeyB0ZXh0OiBcIkludGVydmFsXCIgfSk7XHJcblx0XHQgIGNvbnN0IGludGVydmFsU2VsZWN0ID0gaW50ZXJ2YWxGaWVsZC5jcmVhdGVFbChcInNlbGVjdFwiKTtcclxuXHRcdCAgY29uc3QgaW50ZXJ2YWxPcHRpb25zID0ge1xyXG5cdFx0XHRzZXNzaW9uOiBcIlNlc3Npb25cIixcclxuXHRcdFx0bWludXRlOiBcIk1pbnV0ZVwiLFxyXG5cdFx0XHRob3VyOiBcIkhvdXJcIixcclxuXHRcdFx0ZGF5OiBcIkRheVwiLFxyXG5cdFx0XHR3ZWVrOiBcIldlZWtcIixcclxuXHRcdFx0bW9udGg6IFwiTW9udGhcIixcclxuXHRcdFx0eWVhcjogXCJZZWFyXCIsXHJcblx0XHQgIH07XHJcblx0XHQgIGZvciAoY29uc3QgW3ZhbHVlLCBsYWJlbF0gb2YgT2JqZWN0LmVudHJpZXMoaW50ZXJ2YWxPcHRpb25zKSkge1xyXG5cdFx0XHRjb25zdCBvcHRpb24gPSBpbnRlcnZhbFNlbGVjdC5jcmVhdGVFbChcIm9wdGlvblwiLCB7XHJcblx0XHRcdCAgdmFsdWUsXHJcblx0XHRcdCAgdGV4dDogbGFiZWwsXHJcblx0XHRcdH0pO1xyXG5cdFx0XHRpZiAodmFsdWUgPT09IChlbnRyeS5hdmVyYWdlSW50ZXJ2YWwgfHwgXCJkYXlcIikpXHJcblx0XHRcdCAgb3B0aW9uLnNlbGVjdGVkID0gdHJ1ZTtcclxuXHRcdCAgfVxyXG5cdFx0ICBpbnRlcnZhbFNlbGVjdC5hZGRFdmVudExpc3RlbmVyKFwiY2hhbmdlXCIsIGFzeW5jICgpID0+IHtcclxuXHRcdFx0ZW50cnkuYXZlcmFnZUludGVydmFsID1cclxuXHRcdFx0ICBpbnRlcnZhbFNlbGVjdC52YWx1ZSBhcyBTdGF0dXNCYXJFbnRyeVtcImF2ZXJhZ2VJbnRlcnZhbFwiXTtcclxuXHRcdFx0YXdhaXQgdGhpcy5wbHVnaW4uc2F2ZVNldHRpbmdzKCk7XHJcblx0XHQgIH0pO1xyXG5cdFx0fSBlbHNlIHtcclxuXHRcdCAgLy8gRW1wdHkgcGxhY2Vob2xkZXIgdG8gbWFpbnRhaW4gZ3JpZCBsYXlvdXRcclxuXHRcdCAgaW50ZXJ2YWxGaWVsZC5jcmVhdGVFbChcImxhYmVsXCIsIHsgdGV4dDogXCIgXCIgfSk7XHJcblx0XHQgIGludGVydmFsRmllbGQuc3R5bGUudmlzaWJpbGl0eSA9IFwiaGlkZGVuXCI7XHJcblx0XHR9XHJcbiAgXHJcblx0XHQvLyBUaXRsZSBwb3NpdGlvbiB0b2dnbGVcclxuXHRcdGNvbnN0IHBvc2l0aW9uRmllbGQgPSBlbnRyeVJvdy5jcmVhdGVEaXYoKTtcclxuXHRcdHBvc2l0aW9uRmllbGQuY3JlYXRlRWwoXCJsYWJlbFwiLCB7IHRleHQ6IFwiVGl0bGUgQWZ0ZXJcIiB9KTtcclxuXHRcdGNvbnN0IHBvc2l0aW9uQ2hlY2tib3ggPSBwb3NpdGlvbkZpZWxkLmNyZWF0ZUVsKFwiaW5wdXRcIiwge1xyXG5cdFx0ICB0eXBlOiBcImNoZWNrYm94XCIsXHJcblx0XHR9KTtcclxuXHRcdHBvc2l0aW9uQ2hlY2tib3guY2hlY2tlZCA9IGVudHJ5LnRpdGxlQWZ0ZXJWYWx1ZSB8fCBmYWxzZTtcclxuXHRcdHBvc2l0aW9uQ2hlY2tib3guYWRkRXZlbnRMaXN0ZW5lcihcImNoYW5nZVwiLCBhc3luYyAoKSA9PiB7XHJcblx0XHQgIGVudHJ5LnRpdGxlQWZ0ZXJWYWx1ZSA9IHBvc2l0aW9uQ2hlY2tib3guY2hlY2tlZDtcclxuXHRcdCAgYXdhaXQgdGhpcy5wbHVnaW4uc2F2ZVNldHRpbmdzKCk7XHJcblx0XHR9KTtcclxuICBcclxuXHRcdC8vIERlbGV0ZSBidXR0b25cclxuXHRcdGNvbnN0IGRlbGV0ZUJ0biA9IGVudHJ5Um93LmNyZWF0ZUVsKFwiYnV0dG9uXCIsIHtcclxuXHRcdCAgdGV4dDogXCJcdTAwRDdcIixcclxuXHRcdCAgY2xzOiBcImRlbGV0ZS1idG5cIixcclxuXHRcdH0pO1xyXG5cdFx0ZGVsZXRlQnRuLmFkZEV2ZW50TGlzdGVuZXIoXCJjbGlja1wiLCBhc3luYyAoKSA9PiB7XHJcblx0XHQgIHRoaXMucGx1Z2luLnNldHRpbmdzLnN0YXR1c0JhckVudHJpZXMgPVxyXG5cdFx0XHR0aGlzLnBsdWdpbi5zZXR0aW5ncy5zdGF0dXNCYXJFbnRyaWVzLmZpbHRlcihcclxuXHRcdFx0ICAoZSkgPT4gZS5pZCAhPT0gZW50cnkuaWRcclxuXHRcdFx0KTtcclxuXHRcdCAgLy8gUmUtaW5kZXggb3JkZXJzXHJcblx0XHQgIHRoaXMucGx1Z2luLnNldHRpbmdzLnN0YXR1c0JhckVudHJpZXMuZm9yRWFjaCgoZSwgaWR4KSA9PiB7XHJcblx0XHRcdGUub3JkZXIgPSBpZHg7XHJcblx0XHQgIH0pO1xyXG5cdFx0ICBhd2FpdCB0aGlzLnBsdWdpbi5zYXZlU2V0dGluZ3MoKTtcclxuXHRcdCAgdGhpcy5kaXNwbGF5KCk7XHJcblx0XHR9KTtcclxuXHQgIH1cclxuXHR9XHJcbiAgfVxuIiwgImV4cG9ydCBpbnRlcmZhY2UgU2Vzc2lvbkRhdGEge1xuICBzY2hlbWFWZXJzaW9uOiBudW1iZXI7XG4gIHNlc3Npb246IHN0cmluZztcbiAgc3RhcnQ6IHN0cmluZztcbiAgdHlwZTogc3RyaW5nO1xuICBtZXRyaWNzOiB7XG4gICAgd29yZENvdW50OiBudW1iZXI7XG4gICAgZHVyYXRpb246IG51bWJlcjtcbiAgfTtcbn1cblxuZXhwb3J0IGludGVyZmFjZSBEYXRhYmFzZVNjaGVtYSB7XG4gIFtkYXRlOiBzdHJpbmddOiBTZXNzaW9uRGF0YVtdO1xufVxuXG5jb25zdCBEQVRFX0tFWV9QQVRURVJOID0gL15cXGR7NH0tXFxkezJ9LVxcZHsyfSQvO1xuXG5mdW5jdGlvbiBpc1BsYWluT2JqZWN0KHZhbHVlOiB1bmtub3duKTogdmFsdWUgaXMgUmVjb3JkPHN0cmluZywgdW5rbm93bj4ge1xuICByZXR1cm4gdHlwZW9mIHZhbHVlID09PSBcIm9iamVjdFwiICYmIHZhbHVlICE9PSBudWxsICYmICFBcnJheS5pc0FycmF5KHZhbHVlKTtcbn1cblxuZnVuY3Rpb24gaXNGaW5pdGVOb25OZWdhdGl2ZU51bWJlcih2YWx1ZTogdW5rbm93bik6IHZhbHVlIGlzIG51bWJlciB7XG4gIHJldHVybiB0eXBlb2YgdmFsdWUgPT09IFwibnVtYmVyXCIgJiYgTnVtYmVyLmlzRmluaXRlKHZhbHVlKSAmJiB2YWx1ZSA+PSAwO1xufVxuXG5mdW5jdGlvbiBpc1ZhbGlkRGF0ZUtleShkYXRlOiBzdHJpbmcpOiBib29sZWFuIHtcbiAgaWYgKCFEQVRFX0tFWV9QQVRURVJOLnRlc3QoZGF0ZSkpIHJldHVybiBmYWxzZTtcblxuICBjb25zdCBwYXJzZWQgPSBuZXcgRGF0ZShgJHtkYXRlfVQwMDowMDowMC4wMDBaYCk7XG4gIGlmIChOdW1iZXIuaXNOYU4ocGFyc2VkLmdldFRpbWUoKSkpIHJldHVybiBmYWxzZTtcblxuICByZXR1cm4gcGFyc2VkLnRvSVNPU3RyaW5nKCkuc3RhcnRzV2l0aChkYXRlKTtcbn1cblxuZXhwb3J0IGZ1bmN0aW9uIGlzRGF0YWJhc2VTY2hlbWEodmFsdWU6IHVua25vd24pOiB2YWx1ZSBpcyBEYXRhYmFzZVNjaGVtYSB7XG4gIGlmICghaXNQbGFpbk9iamVjdCh2YWx1ZSkpIHJldHVybiBmYWxzZTtcblxuICBmb3IgKGNvbnN0IFtkYXRlLCBzZXNzaW9uc10gb2YgT2JqZWN0LmVudHJpZXModmFsdWUpKSB7XG4gICAgaWYgKCFpc1ZhbGlkRGF0ZUtleShkYXRlKSB8fCAhQXJyYXkuaXNBcnJheShzZXNzaW9ucykpIHJldHVybiBmYWxzZTtcblxuICAgIGZvciAoY29uc3Qgc2Vzc2lvbiBvZiBzZXNzaW9ucykge1xuICAgICAgaWYgKCFpc1BsYWluT2JqZWN0KHNlc3Npb24pKSByZXR1cm4gZmFsc2U7XG5cbiAgICAgIGNvbnN0IG1ldHJpY3MgPSBzZXNzaW9uLm1ldHJpY3M7XG4gICAgICBpZiAoIWlzUGxhaW5PYmplY3QobWV0cmljcykpIHJldHVybiBmYWxzZTtcblxuICAgICAgaWYgKHNlc3Npb24uc2NoZW1hVmVyc2lvbiAhPT0gMSkgcmV0dXJuIGZhbHNlO1xuICAgICAgaWYgKHR5cGVvZiBzZXNzaW9uLnNlc3Npb24gIT09IFwic3RyaW5nXCIgfHwgc2Vzc2lvbi5zZXNzaW9uLmxlbmd0aCA9PT0gMCkge1xuICAgICAgICByZXR1cm4gZmFsc2U7XG4gICAgICB9XG4gICAgICBpZiAodHlwZW9mIHNlc3Npb24uc3RhcnQgIT09IFwic3RyaW5nXCIgfHwgTnVtYmVyLmlzTmFOKERhdGUucGFyc2Uoc2Vzc2lvbi5zdGFydCkpKSB7XG4gICAgICAgIHJldHVybiBmYWxzZTtcbiAgICAgIH1cbiAgICAgIGlmIChzZXNzaW9uLnR5cGUgIT09IFwiY291bnRcIikgcmV0dXJuIGZhbHNlO1xuICAgICAgaWYgKCFpc0Zpbml0ZU5vbk5lZ2F0aXZlTnVtYmVyKG1ldHJpY3Mud29yZENvdW50KSkgcmV0dXJuIGZhbHNlO1xuICAgICAgaWYgKCFpc0Zpbml0ZU5vbk5lZ2F0aXZlTnVtYmVyKG1ldHJpY3MuZHVyYXRpb24pKSByZXR1cm4gZmFsc2U7XG4gICAgfVxuICB9XG5cbiAgcmV0dXJuIHRydWU7XG59XG5cbmV4cG9ydCBmdW5jdGlvbiBwYXJzZURhdGFiYXNlSnNvbih0ZXh0OiBzdHJpbmcpOiBEYXRhYmFzZVNjaGVtYSB7XG4gIGNvbnN0IHBhcnNlZDogdW5rbm93biA9IEpTT04ucGFyc2UodGV4dCk7XG4gIGlmICghaXNEYXRhYmFzZVNjaGVtYShwYXJzZWQpKSB7XG4gICAgdGhyb3cgbmV3IEVycm9yKFwiSW52YWxpZCBXb3Jkc0NvdW50IGRhdGFiYXNlIHNjaGVtYVwiKTtcbiAgfVxuXG4gIHJldHVybiBwYXJzZWQ7XG59XG4iLCAiZXhwb3J0IGZ1bmN0aW9uIGNvdW50V29yZHNJblRleHQodGV4dDogc3RyaW5nKTogbnVtYmVyIHtcbiAgaWYgKCF0ZXh0IHx8IHRleHQudHJpbSgpLmxlbmd0aCA9PT0gMCkgcmV0dXJuIDA7XG5cbiAgcmV0dXJuIHRleHRcbiAgICAudHJpbSgpXG4gICAgLnNwbGl0KC9cXHMrLylcbiAgICAuZmlsdGVyKCh3b3JkKSA9PiB3b3JkLmxlbmd0aCA+IDApLmxlbmd0aDtcbn1cbiJdLAogICJtYXBwaW5ncyI6ICI7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7O0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBLHNCQVNTOzs7QUNNVCxJQUFNLG1CQUFtQjtBQUV6QixTQUFTLGNBQWMsT0FBa0Q7QUFDdkUsU0FBTyxPQUFPLFVBQVUsWUFBWSxVQUFVLFFBQVEsQ0FBQyxNQUFNLFFBQVEsS0FBSztBQUM1RTtBQUVBLFNBQVMsMEJBQTBCLE9BQWlDO0FBQ2xFLFNBQU8sT0FBTyxVQUFVLFlBQVksT0FBTyxTQUFTLEtBQUssS0FBSyxTQUFTO0FBQ3pFO0FBRUEsU0FBUyxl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
