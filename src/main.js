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
				grid-template-columns: auto 1fr 1fr 1fr 1fr auto;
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
    element.setText(`${icon}${entry.title} ${formatted}`);
    element.style.fontSize = `${this.settings.fontSize}px`;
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
    element.setText(`${icon}${entry.title} ...`);
    element.style.fontSize = `${this.settings.fontSize}px`;
    element.style.color = this.settings.fontColor;
    element.style.backgroundColor = this.settings.backgroundColor;
    const value = await this.computeVaultWordCount();
    const formatted = this.formatNumber(value);
    element.setText(`${icon}${entry.title} ${formatted}`);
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
      lines.push("Current note");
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
    new import_obsidian.Setting(containerEl).setName("Font Size").setDesc("Status bar font size in pixels").addText((text) => text.setPlaceholder("14").setValue(String(this.plugin.settings.fontSize)).onChange(async (value) => {
      this.plugin.settings.fontSize = parseInt(value) || 14;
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
      rangeField.createEl("label", { text: "Range" });
      const rangeSelect = rangeField.createEl("select");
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
//# sourceMappingURL=data:application/json;base64,ewogICJ2ZXJzaW9uIjogMywKICAic291cmNlcyI6IFsibWFpbi50cyJdLAogICJzb3VyY2VzQ29udGVudCI6IFsiaW1wb3J0IHsgQXBwLCBQbHVnaW4sIFBsdWdpblNldHRpbmdUYWIsIFNldHRpbmcsIE5vdGljZSwgRWRpdG9yLCBNYXJrZG93blZpZXcgfSBmcm9tICdvYnNpZGlhbic7XHJcblxyXG4vLyBTaW1wbGUgVVVJRCBnZW5lcmF0b3IgLSBubyBleHRlcm5hbCBkZXBlbmRlbmNpZXMgbmVlZGVkXHJcbmZ1bmN0aW9uIGdlbmVyYXRlVVVJRCgpOiBzdHJpbmcge1xyXG5cdHJldHVybiAneHh4eHh4eHgteHh4eC00eHh4LXl4eHgteHh4eHh4eHh4eHh4Jy5yZXBsYWNlKC9beHldL2csIGZ1bmN0aW9uKGMpIHtcclxuXHRcdGNvbnN0IHIgPSBNYXRoLnJhbmRvbSgpICogMTYgfCAwO1xyXG5cdFx0Y29uc3QgdiA9IGMgPT09ICd4JyA/IHIgOiAociAmIDB4MyB8IDB4OCk7XHJcblx0XHRyZXR1cm4gdi50b1N0cmluZygxNik7XHJcblx0fSk7XHJcbn1cclxuXHJcbi8vIEludGVyZmFjZXNcclxuaW50ZXJmYWNlIFN0YXR1c0JhckVudHJ5IHtcclxuXHRpZDogc3RyaW5nO1xyXG5cdHRpdGxlOiBzdHJpbmc7XHJcblx0aWNvbj86IHN0cmluZztcclxuXHR0eXBlOiAnY291bnQnO1xyXG5cdHJhbmdlOiAnc2Vzc2lvbicgfCAnaG91cicgfCAnZGF5JyB8ICd3ZWVrJyB8ICdtb250aCcgfCAncXVhcnRlcicgfCAneWVhcicgfCAndG90YWwnIHwgJ2xhc3QyNGgnIHwgJ2xhc3Q3ZCcgfCAnbGFzdDMwZCcgfCAnbGFzdDkwZCcgfCAnbGFzdDM2NWQnO1xyXG5cdGRpc3BsYXlUeXBlOiAnYWN0aXZlQXZlcmFnZScgfCAndG90YWwnIHwgJ3BhY2UnIHwgJ25vdGUnIHwgJ3ZhdWx0JztcclxuXHRhdmVyYWdlSW50ZXJ2YWw/OiAnc2Vzc2lvbicgfCAnbWludXRlJyB8ICdob3VyJyB8ICdkYXknIHwgJ3dlZWsnIHwgJ21vbnRoJyB8ICd5ZWFyJztcclxuXHRvcmRlcjogbnVtYmVyO1xyXG59XHJcblxyXG5pbnRlcmZhY2UgUGx1Z2luU2V0dGluZ3Mge1xyXG5cdHN0YXR1c0JhckVudHJpZXM6IFN0YXR1c0JhckVudHJ5W107XHJcblx0Zm9udFNpemU6IG51bWJlcjtcclxuXHRmb250Q29sb3I6IHN0cmluZztcclxuXHRiYWNrZ3JvdW5kQ29sb3I6IHN0cmluZztcclxuXHRzaG93QWN0aXZlSW5kaWNhdG9yOiBib29sZWFuO1xyXG59XHJcblxyXG5pbnRlcmZhY2UgU2Vzc2lvbkRhdGEge1xyXG5cdHNjaGVtYVZlcnNpb246IG51bWJlcjtcclxuXHRzZXNzaW9uOiBzdHJpbmc7XHJcblx0c3RhcnQ6IHN0cmluZztcclxuXHR0eXBlOiBzdHJpbmc7XHJcblx0bWV0cmljczoge1xyXG5cdFx0d29yZENvdW50OiBudW1iZXI7XHJcblx0XHRkdXJhdGlvbjogbnVtYmVyO1xyXG5cdH07XHJcbn1cclxuXHJcbmludGVyZmFjZSBEYXRhYmFzZVNjaGVtYSB7XHJcblx0W2RhdGU6IHN0cmluZ106IFNlc3Npb25EYXRhW107XHJcbn1cclxuXHJcbmNvbnN0IERFRkFVTFRfU0VUVElOR1M6IFBsdWdpblNldHRpbmdzID0ge1xyXG5cdHN0YXR1c0JhckVudHJpZXM6IFtdLFxyXG5cdGZvbnRTaXplOiAxNCxcclxuXHRmb250Q29sb3I6ICcjZGNkZGRlJyxcclxuXHRiYWNrZ3JvdW5kQ29sb3I6ICd0cmFuc3BhcmVudCcsXHJcblx0c2hvd0FjdGl2ZUluZGljYXRvcjogdHJ1ZVxyXG59O1xyXG5cclxuZXhwb3J0IGRlZmF1bHQgY2xhc3MgRWZmb3J0Q291bnRlclBsdWdpbiBleHRlbmRzIFBsdWdpbiB7XHJcblx0c2V0dGluZ3M6IFBsdWdpblNldHRpbmdzO1xyXG5cdGRhdGFiYXNlOiBEYXRhYmFzZVNjaGVtYSA9IHt9O1xyXG5cdGN1cnJlbnRTZXNzaW9uOiBzdHJpbmc7XHJcblx0c2Vzc2lvblN0YXJ0VGltZTogbnVtYmVyO1xyXG5cdG1lbW9yeVdvcmRDb3VudDogbnVtYmVyID0gMDtcclxuXHRsYXN0Rmx1c2hUaW1lOiBudW1iZXI7XHJcblx0Zmx1c2hJbnRlcnZhbDogbnVtYmVyO1xyXG5cdG1pZG5pZ2h0Q2hlY2tJbnRlcnZhbDogbnVtYmVyO1xyXG5cdHN0YXR1c0JhckVsZW1lbnRzOiBNYXA8c3RyaW5nLCBIVE1MRWxlbWVudD4gPSBuZXcgTWFwKCk7XHJcblx0YWN0aXZlSW5kaWNhdG9yOiBIVE1MRWxlbWVudCB8IG51bGwgPSBudWxsO1xyXG5cdGxhc3RGbHVzaFN1Y2Nlc3M6IGJvb2xlYW4gPSB0cnVlO1xyXG5cdGNvbXB1dGVkQ2FjaGU6IE1hcDxzdHJpbmcsIHsgdmFsdWU6IG51bWJlcjsgdGltZXN0YW1wOiBudW1iZXIgfT4gPSBuZXcgTWFwKCk7XHJcblx0bGFzdENvbnRlbnRNYXA6IE1hcDxzdHJpbmcsIHN0cmluZz4gPSBuZXcgTWFwKCk7XHJcblx0dG9vbHRpcEVsZW1lbnQ6IEhUTUxFbGVtZW50IHwgbnVsbCA9IG51bGw7XHJcblx0dmF1bHRXb3JkQ291bnRDYWNoZTogeyBjb3VudDogbnVtYmVyOyB0aW1lc3RhbXA6IG51bWJlcjsgZmlsZUNvdW50OiBudW1iZXIgfSB8IG51bGwgPSBudWxsO1xyXG5cdG5vdGVXb3JkQ291bnRDYWNoZTogTWFwPHN0cmluZywgeyBjb3VudDogbnVtYmVyOyB0aW1lc3RhbXA6IG51bWJlciB9PiA9IG5ldyBNYXAoKTtcclxuXHJcblx0YXN5bmMgb25sb2FkKCkge1xyXG5cdFx0Ly8gSW5qZWN0IENTUyBzdHlsZXNcclxuXHRcdHRoaXMuaW5qZWN0U3R5bGVzKCk7XHJcblx0XHRcclxuXHRcdC8vIENyZWF0ZSB0b29sdGlwIGVsZW1lbnRcclxuXHRcdHRoaXMuY3JlYXRlVG9vbHRpcEVsZW1lbnQoKTtcclxuXHRcdFxyXG5cdFx0YXdhaXQgdGhpcy5sb2FkU2V0dGluZ3MoKTtcclxuXHRcdGF3YWl0IHRoaXMubG9hZERhdGFiYXNlKCk7XHJcblxyXG5cdFx0Ly8gSW5pdGlhbGl6ZSBzZXNzaW9uXHJcblx0XHR0aGlzLmN1cnJlbnRTZXNzaW9uID0gZ2VuZXJhdGVVVUlEKCk7XHJcblx0XHR0aGlzLnNlc3Npb25TdGFydFRpbWUgPSBEYXRlLm5vdygpO1xyXG5cdFx0dGhpcy5sYXN0Rmx1c2hUaW1lID0gRGF0ZS5ub3coKTtcclxuXHJcblx0XHQvLyBTZXR1cCBzdGF0dXMgYmFyXHJcblx0XHR0aGlzLnNldHVwU3RhdHVzQmFyKCk7XHJcblxyXG5cdFx0Ly8gSW5pdGlhbGl6ZSBiYXNlbGluZSB3b3JkIGNvdW50cyBmb3IgYWxsIG9wZW4gZmlsZXNcclxuXHRcdHRoaXMuYXBwLndvcmtzcGFjZS5pdGVyYXRlQWxsTGVhdmVzKChsZWFmKSA9PiB7XHJcblx0XHRcdGlmIChsZWFmLnZpZXcgaW5zdGFuY2VvZiBNYXJrZG93blZpZXcpIHtcclxuXHRcdFx0XHRjb25zdCBlZGl0b3IgPSBsZWFmLnZpZXcuZWRpdG9yO1xyXG5cdFx0XHRcdGNvbnN0IGZpbGVQYXRoID0gbGVhZi52aWV3LmZpbGU/LnBhdGggfHwgJ3Vua25vd24nO1xyXG5cdFx0XHRcdGNvbnN0IGNvbnRlbnQgPSBlZGl0b3IuZ2V0VmFsdWUoKTtcclxuXHRcdFx0XHR0aGlzLmxhc3RDb250ZW50TWFwLnNldChmaWxlUGF0aCwgY29udGVudCk7XHJcblx0XHRcdH1cclxuXHRcdH0pO1xyXG5cclxuXHRcdC8vIFJlZ2lzdGVyIGVkaXRvciBjaGFuZ2UgaGFuZGxlclxyXG5cdFx0dGhpcy5yZWdpc3RlckV2ZW50KFxyXG5cdFx0XHR0aGlzLmFwcC53b3Jrc3BhY2Uub24oJ2VkaXRvci1jaGFuZ2UnLCAoZWRpdG9yOiBFZGl0b3IsIHZpZXc6IE1hcmtkb3duVmlldykgPT4ge1xyXG5cdFx0XHRcdHRoaXMuaGFuZGxlRWRpdG9yQ2hhbmdlKGVkaXRvciwgdmlldyk7XHJcblx0XHRcdH0pXHJcblx0XHQpO1xyXG5cdFx0XHJcblx0XHQvLyBSZWdpc3RlciBmaWxlIG9wZW4gaGFuZGxlciB0byBpbml0aWFsaXplIGJhc2VsaW5lXHJcblx0XHR0aGlzLnJlZ2lzdGVyRXZlbnQoXHJcblx0XHRcdHRoaXMuYXBwLndvcmtzcGFjZS5vbignZmlsZS1vcGVuJywgKGZpbGUpID0+IHtcclxuXHRcdFx0XHRpZiAoZmlsZSkge1xyXG5cdFx0XHRcdFx0Y29uc3QgbGVhZiA9IHRoaXMuYXBwLndvcmtzcGFjZS5nZXRBY3RpdmVWaWV3T2ZUeXBlKE1hcmtkb3duVmlldyk7XHJcblx0XHRcdFx0XHRpZiAobGVhZikge1xyXG5cdFx0XHRcdFx0XHRjb25zdCBlZGl0b3IgPSBsZWFmLmVkaXRvcjtcclxuXHRcdFx0XHRcdFx0Y29uc3QgZmlsZVBhdGggPSBmaWxlLnBhdGg7XHJcblx0XHRcdFx0XHRcdGNvbnN0IGNvbnRlbnQgPSBlZGl0b3IuZ2V0VmFsdWUoKTtcclxuXHRcdFx0XHRcdFx0dGhpcy5sYXN0Q29udGVudE1hcC5zZXQoZmlsZVBhdGgsIGNvbnRlbnQpO1xyXG5cdFx0XHRcdFx0XHRcclxuXHRcdFx0XHRcdFx0Ly8gSW52YWxpZGF0ZSBub3RlIGNhY2hlIHdoZW4gc3dpdGNoaW5nIGZpbGVzXHJcblx0XHRcdFx0XHRcdHRoaXMuaW52YWxpZGF0ZU5vdGVDYWNoZShmaWxlUGF0aCk7XHJcblx0XHRcdFx0XHR9XHJcblx0XHRcdFx0fVxyXG5cdFx0XHR9KVxyXG5cdFx0KTtcclxuXHRcdFxyXG5cdFx0Ly8gUmVnaXN0ZXIgdmF1bHQgZXZlbnRzIGZvciBjYWNoZSBpbnZhbGlkYXRpb25cclxuXHRcdHRoaXMucmVnaXN0ZXJFdmVudChcclxuXHRcdFx0dGhpcy5hcHAudmF1bHQub24oJ2NyZWF0ZScsICgpID0+IHtcclxuXHRcdFx0XHR0aGlzLmludmFsaWRhdGVWYXVsdENhY2hlKCk7XHJcblx0XHRcdH0pXHJcblx0XHQpO1xyXG5cdFx0XHJcblx0XHR0aGlzLnJlZ2lzdGVyRXZlbnQoXHJcblx0XHRcdHRoaXMuYXBwLnZhdWx0Lm9uKCdkZWxldGUnLCAoKSA9PiB7XHJcblx0XHRcdFx0dGhpcy5pbnZhbGlkYXRlVmF1bHRDYWNoZSgpO1xyXG5cdFx0XHR9KVxyXG5cdFx0KTtcclxuXHRcdFxyXG5cdFx0dGhpcy5yZWdpc3RlckV2ZW50KFxyXG5cdFx0XHR0aGlzLmFwcC52YXVsdC5vbigncmVuYW1lJywgKCkgPT4ge1xyXG5cdFx0XHRcdHRoaXMuaW52YWxpZGF0ZVZhdWx0Q2FjaGUoKTtcclxuXHRcdFx0fSlcclxuXHRcdCk7XHJcblxyXG5cdFx0Ly8gUGVyaW9kaWMgZmx1c2ggZXZlcnkgNSBtaW51dGVzXHJcblx0XHR0aGlzLmZsdXNoSW50ZXJ2YWwgPSB3aW5kb3cuc2V0SW50ZXJ2YWwoKCkgPT4ge1xyXG5cdFx0XHR0aGlzLmZsdXNoVG9EYXRhYmFzZSgpO1xyXG5cdFx0fSwgNSAqIDYwICogMTAwMCk7XHJcblxyXG5cdFx0Ly8gQ2hlY2sgZm9yIG1pZG5pZ2h0IGV2ZXJ5IG1pbnV0ZVxyXG5cdFx0dGhpcy5taWRuaWdodENoZWNrSW50ZXJ2YWwgPSB3aW5kb3cuc2V0SW50ZXJ2YWwoKCkgPT4ge1xyXG5cdFx0XHR0aGlzLmNoZWNrTWlkbmlnaHQoKTtcclxuXHRcdH0sIDYwICogMTAwMCk7XHJcblxyXG5cdFx0Ly8gQWRkIHNldHRpbmdzIHRhYlxyXG5cdFx0dGhpcy5hZGRTZXR0aW5nVGFiKG5ldyBFZmZvcnRDb3VudGVyU2V0dGluZ1RhYih0aGlzLmFwcCwgdGhpcykpO1xyXG5cclxuXHRcdC8vIEZsdXNoIG9uIHVubG9hZFxyXG5cdFx0dGhpcy5yZWdpc3RlcigoKSA9PiB7XHJcblx0XHRcdHRoaXMuZmx1c2hUb0RhdGFiYXNlKCk7XHJcblx0XHR9KTtcclxuXHR9XHJcblxyXG5cdG9udW5sb2FkKCkge1xyXG5cdFx0Y2xlYXJJbnRlcnZhbCh0aGlzLmZsdXNoSW50ZXJ2YWwpO1xyXG5cdFx0Y2xlYXJJbnRlcnZhbCh0aGlzLm1pZG5pZ2h0Q2hlY2tJbnRlcnZhbCk7XHJcblx0XHR0aGlzLmZsdXNoVG9EYXRhYmFzZSgpO1xyXG5cdFx0XHJcblx0XHQvLyBDbGVhbiB1cCBzdGF0dXMgYmFyIGVsZW1lbnRzXHJcblx0XHR0aGlzLnN0YXR1c0JhckVsZW1lbnRzLmZvckVhY2goZWwgPT4ge1xyXG5cdFx0XHRpZiAoZWwgJiYgZWwucGFyZW50Tm9kZSkge1xyXG5cdFx0XHRcdGVsLnBhcmVudE5vZGUucmVtb3ZlQ2hpbGQoZWwpO1xyXG5cdFx0XHR9XHJcblx0XHR9KTtcclxuXHRcdHRoaXMuc3RhdHVzQmFyRWxlbWVudHMuY2xlYXIoKTtcclxuXHRcdFxyXG5cdFx0aWYgKHRoaXMuYWN0aXZlSW5kaWNhdG9yICYmIHRoaXMuYWN0aXZlSW5kaWNhdG9yLnBhcmVudE5vZGUpIHtcclxuXHRcdFx0dGhpcy5hY3RpdmVJbmRpY2F0b3IucGFyZW50Tm9kZS5yZW1vdmVDaGlsZCh0aGlzLmFjdGl2ZUluZGljYXRvcik7XHJcblx0XHRcdHRoaXMuYWN0aXZlSW5kaWNhdG9yID0gbnVsbDtcclxuXHRcdH1cclxuXHRcdFxyXG5cdFx0Ly8gUmVtb3ZlIHRvb2x0aXAgZWxlbWVudFxyXG5cdFx0aWYgKHRoaXMudG9vbHRpcEVsZW1lbnQgJiYgdGhpcy50b29sdGlwRWxlbWVudC5wYXJlbnROb2RlKSB7XHJcblx0XHRcdHRoaXMudG9vbHRpcEVsZW1lbnQucGFyZW50Tm9kZS5yZW1vdmVDaGlsZCh0aGlzLnRvb2x0aXBFbGVtZW50KTtcclxuXHRcdFx0dGhpcy50b29sdGlwRWxlbWVudCA9IG51bGw7XHJcblx0XHR9XHJcblx0XHRcclxuXHRcdC8vIFJlbW92ZSBpbmplY3RlZCBzdHlsZXNcclxuXHRcdGNvbnN0IHN0eWxlRWxlbWVudCA9IGRvY3VtZW50LmdldEVsZW1lbnRCeUlkKCdlZmZvcnQtY291bnRlci1zdHlsZXMnKTtcclxuXHRcdGlmIChzdHlsZUVsZW1lbnQgJiYgc3R5bGVFbGVtZW50LnBhcmVudE5vZGUpIHtcclxuXHRcdFx0c3R5bGVFbGVtZW50LnBhcmVudE5vZGUucmVtb3ZlQ2hpbGQoc3R5bGVFbGVtZW50KTtcclxuXHRcdH1cclxuXHR9XHJcblxyXG5cdGNyZWF0ZVRvb2x0aXBFbGVtZW50KCkge1xyXG5cdFx0dGhpcy50b29sdGlwRWxlbWVudCA9IGRvY3VtZW50LmNyZWF0ZUVsZW1lbnQoJ2RpdicpO1xyXG5cdFx0dGhpcy50b29sdGlwRWxlbWVudC5jbGFzc05hbWUgPSAnZWZmb3J0LWNvdW50ZXItdG9vbHRpcCc7XHJcblx0XHRkb2N1bWVudC5ib2R5LmFwcGVuZENoaWxkKHRoaXMudG9vbHRpcEVsZW1lbnQpO1xyXG5cdH1cclxuXHJcblx0c2hvd1Rvb2x0aXAoZWxlbWVudDogSFRNTEVsZW1lbnQsIGNvbnRlbnQ6IHN0cmluZywgZXZlbnQ6IE1vdXNlRXZlbnQpIHtcclxuXHRcdGlmICghdGhpcy50b29sdGlwRWxlbWVudCkgcmV0dXJuO1xyXG5cdFx0XHJcblx0XHR0aGlzLnRvb2x0aXBFbGVtZW50LnRleHRDb250ZW50ID0gY29udGVudDtcclxuXHRcdHRoaXMudG9vbHRpcEVsZW1lbnQuY2xhc3NMaXN0LmFkZCgnc2hvdycpO1xyXG5cdFx0XHJcblx0XHQvLyBQb3NpdGlvbiB0b29sdGlwIGFib3ZlIHRoZSBlbGVtZW50XHJcblx0XHRjb25zdCByZWN0ID0gZWxlbWVudC5nZXRCb3VuZGluZ0NsaWVudFJlY3QoKTtcclxuXHRcdGNvbnN0IHRvb2x0aXBSZWN0ID0gdGhpcy50b29sdGlwRWxlbWVudC5nZXRCb3VuZGluZ0NsaWVudFJlY3QoKTtcclxuXHRcdFxyXG5cdFx0Ly8gQ2VudGVyIGhvcml6b250YWxseSBvbiB0aGUgZWxlbWVudFxyXG5cdFx0bGV0IGxlZnQgPSByZWN0LmxlZnQgKyAocmVjdC53aWR0aCAvIDIpIC0gKHRvb2x0aXBSZWN0LndpZHRoIC8gMik7XHJcblx0XHRcclxuXHRcdC8vIFBvc2l0aW9uIGFib3ZlIHRoZSBlbGVtZW50IHdpdGggc29tZSBzcGFjaW5nXHJcblx0XHRsZXQgdG9wID0gcmVjdC50b3AgLSB0b29sdGlwUmVjdC5oZWlnaHQgLSAxMDtcclxuXHRcdFxyXG5cdFx0Ly8gS2VlcCB0b29sdGlwIHdpdGhpbiB2aWV3cG9ydCBib3VuZHNcclxuXHRcdGNvbnN0IHBhZGRpbmcgPSAxMDtcclxuXHRcdGlmIChsZWZ0IDwgcGFkZGluZykgbGVmdCA9IHBhZGRpbmc7XHJcblx0XHRpZiAobGVmdCArIHRvb2x0aXBSZWN0LndpZHRoID4gd2luZG93LmlubmVyV2lkdGggLSBwYWRkaW5nKSB7XHJcblx0XHRcdGxlZnQgPSB3aW5kb3cuaW5uZXJXaWR0aCAtIHRvb2x0aXBSZWN0LndpZHRoIC0gcGFkZGluZztcclxuXHRcdH1cclxuXHRcdFxyXG5cdFx0Ly8gSWYgdG9vbHRpcCB3b3VsZCBnbyBvZmYgdG9wIG9mIHNjcmVlbiwgc2hvdyBiZWxvdyBpbnN0ZWFkXHJcblx0XHRpZiAodG9wIDwgcGFkZGluZykge1xyXG5cdFx0XHR0b3AgPSByZWN0LmJvdHRvbSArIDEwO1xyXG5cdFx0XHQvLyBGbGlwIHRoZSBhcnJvdyBieSBhZGRpbmcgYSBjbGFzc1xyXG5cdFx0XHR0aGlzLnRvb2x0aXBFbGVtZW50LnN0eWxlLnNldFByb3BlcnR5KCctLWFycm93LWZsaXAnLCAnMScpO1xyXG5cdFx0fSBlbHNlIHtcclxuXHRcdFx0dGhpcy50b29sdGlwRWxlbWVudC5zdHlsZS5yZW1vdmVQcm9wZXJ0eSgnLS1hcnJvdy1mbGlwJyk7XHJcblx0XHR9XHJcblx0XHRcclxuXHRcdHRoaXMudG9vbHRpcEVsZW1lbnQuc3R5bGUubGVmdCA9IGAke2xlZnR9cHhgO1xyXG5cdFx0dGhpcy50b29sdGlwRWxlbWVudC5zdHlsZS50b3AgPSBgJHt0b3B9cHhgO1xyXG5cdH1cclxuXHJcblx0aGlkZVRvb2x0aXAoKSB7XHJcblx0XHRpZiAodGhpcy50b29sdGlwRWxlbWVudCkge1xyXG5cdFx0XHR0aGlzLnRvb2x0aXBFbGVtZW50LmNsYXNzTGlzdC5yZW1vdmUoJ3Nob3cnKTtcclxuXHRcdH1cclxuXHR9XHJcblxyXG5cdGluamVjdFN0eWxlcygpIHtcclxuXHRcdGNvbnN0IHN0eWxlID0gZG9jdW1lbnQuY3JlYXRlRWxlbWVudCgnc3R5bGUnKTtcclxuXHRcdHN0eWxlLmlkID0gJ2VmZm9ydC1jb3VudGVyLXN0eWxlcyc7XHJcblx0XHRzdHlsZS50ZXh0Q29udGVudCA9IGBcclxuXHRcdFx0LyogRWZmb3J0IENvdW50ZXIgUGx1Z2luIFN0eWxlcyAqL1xyXG5cdFx0XHRcclxuXHRcdFx0LnN0YXR1cy1iYXItZW50cmllcyB7XHJcblx0XHRcdFx0ZGlzcGxheTogZmxleDtcclxuXHRcdFx0XHRmbGV4LWRpcmVjdGlvbjogY29sdW1uO1xyXG5cdFx0XHRcdGdhcDogMXJlbTtcclxuXHRcdFx0XHRtYXJnaW4tdG9wOiAxcmVtO1xyXG5cdFx0XHR9XHJcblx0XHRcdFxyXG5cdFx0XHQuc3RhdHVzLWJhci1lbnRyeSB7XHJcblx0XHRcdFx0Ym9yZGVyOiAxcHggc29saWQgdmFyKC0tYmFja2dyb3VuZC1tb2RpZmllci1ib3JkZXIpO1xyXG5cdFx0XHRcdGJvcmRlci1yYWRpdXM6IDRweDtcclxuXHRcdFx0XHRwYWRkaW5nOiAxcmVtO1xyXG5cdFx0XHRcdGJhY2tncm91bmQtY29sb3I6IHZhcigtLWJhY2tncm91bmQtc2Vjb25kYXJ5KTtcclxuXHRcdFx0fVxyXG5cdFx0XHRcclxuXHRcdFx0LnN0YXR1cy1iYXItZW50cnkgLnNldHRpbmctaXRlbSB7XHJcblx0XHRcdFx0Ym9yZGVyLXRvcDogbm9uZTtcclxuXHRcdFx0XHRwYWRkaW5nOiAwLjVyZW0gMDtcclxuXHRcdFx0fVxyXG5cdFx0XHRcclxuXHRcdFx0LnN0YXR1cy1iYXItZW50cnkgLnNldHRpbmctaXRlbS1pbmZvIHtcclxuXHRcdFx0XHRkaXNwbGF5OiBub25lO1xyXG5cdFx0XHR9XHJcblx0XHRcdFxyXG5cdFx0XHQuc3RhdHVzLWJhci1lbnRyeSAuc2V0dGluZy1pdGVtLWNvbnRyb2wge1xyXG5cdFx0XHRcdGZsZXg6IDE7XHJcblx0XHRcdH1cclxuXHRcdFx0XHJcblx0XHRcdC5zdGF0dXMtYmFyLWVudHJ5LXJvdyB7XHJcblx0XHRcdFx0ZGlzcGxheTogZ3JpZDtcclxuXHRcdFx0XHRncmlkLXRlbXBsYXRlLWNvbHVtbnM6IGF1dG8gMWZyIDFmciAxZnIgMWZyIGF1dG87XHJcblx0XHRcdFx0Z2FwOiAwLjVyZW07XHJcblx0XHRcdFx0YWxpZ24taXRlbXM6IGNlbnRlcjtcclxuXHRcdFx0XHRwYWRkaW5nOiAwLjc1cmVtO1xyXG5cdFx0XHRcdGJvcmRlcjogMXB4IHNvbGlkIHZhcigtLWJhY2tncm91bmQtbW9kaWZpZXItYm9yZGVyKTtcclxuXHRcdFx0XHRib3JkZXItcmFkaXVzOiA0cHg7XHJcblx0XHRcdFx0YmFja2dyb3VuZC1jb2xvcjogdmFyKC0tYmFja2dyb3VuZC1zZWNvbmRhcnkpO1xyXG5cdFx0XHRcdG1hcmdpbi1ib3R0b206IDAuNXJlbTtcclxuXHRcdFx0fVxyXG5cdFx0XHRcclxuXHRcdFx0LnN0YXR1cy1iYXItZW50cnktcm93IGxhYmVsIHtcclxuXHRcdFx0XHRmb250LXNpemU6IDExcHg7XHJcblx0XHRcdFx0Y29sb3I6IHZhcigtLXRleHQtbXV0ZWQpO1xyXG5cdFx0XHRcdG1hcmdpbi1ib3R0b206IDJweDtcclxuXHRcdFx0XHRkaXNwbGF5OiBibG9jaztcclxuXHRcdFx0fVxyXG5cdFx0XHRcclxuXHRcdFx0LnN0YXR1cy1iYXItZW50cnktcm93IC5kcmFnLWhhbmRsZSB7XHJcblx0XHRcdFx0Y3Vyc29yOiBncmFiO1xyXG5cdFx0XHRcdG9wYWNpdHk6IDAuNTtcclxuXHRcdFx0XHRmb250LXNpemU6IDE2cHg7XHJcblx0XHRcdFx0dXNlci1zZWxlY3Q6IG5vbmU7XHJcblx0XHRcdH1cclxuXHRcdFx0XHJcblx0XHRcdC5zdGF0dXMtYmFyLWVudHJ5LXJvdyAuZHJhZy1oYW5kbGU6aG92ZXIge1xyXG5cdFx0XHRcdG9wYWNpdHk6IDE7XHJcblx0XHRcdH1cclxuXHRcdFx0XHJcblx0XHRcdC5zdGF0dXMtYmFyLWVudHJ5LXJvdyBpbnB1dFt0eXBlPVwidGV4dFwiXSxcclxuXHRcdFx0LnN0YXR1cy1iYXItZW50cnktcm93IHNlbGVjdCB7XHJcblx0XHRcdFx0d2lkdGg6IDEwMCU7XHJcblx0XHRcdH1cclxuXHRcdFx0XHJcblx0XHRcdC5zdGF0dXMtYmFyLWVudHJ5LXJvdyAuZGVsZXRlLWJ0biB7XHJcblx0XHRcdFx0cGFkZGluZzogNHB4IDhweDtcclxuXHRcdFx0XHRmb250LXNpemU6IDEycHg7XHJcblx0XHRcdH1cclxuXHRcdFx0XHJcblx0XHRcdC5zdGF0dXMtYmFyLWVudHJ5IGhyIHtcclxuXHRcdFx0XHRtYXJnaW4tdG9wOiAxcmVtO1xyXG5cdFx0XHRcdGJvcmRlcjogbm9uZTtcclxuXHRcdFx0XHRib3JkZXItdG9wOiAxcHggc29saWQgdmFyKC0tYmFja2dyb3VuZC1tb2RpZmllci1ib3JkZXIpO1xyXG5cdFx0XHR9XHJcblx0XHRcdFxyXG5cdFx0XHQvKiBTdGF0dXMgYmFyIGl0ZW0gc3R5bGluZyAqL1xyXG5cdFx0XHQuc3RhdHVzLWJhci1pdGVtW2FyaWEtbGFiZWwqPVwiRmx1c2hlZFwiXSB7XHJcblx0XHRcdFx0Y3Vyc29yOiBoZWxwO1xyXG5cdFx0XHRcdHRyYW5zaXRpb246IG9wYWNpdHkgMC4ycztcclxuXHRcdFx0fVxyXG5cdFx0XHRcclxuXHRcdFx0LnN0YXR1cy1iYXItaXRlbVthcmlhLWxhYmVsKj1cIkZsdXNoZWRcIl06aG92ZXIge1xyXG5cdFx0XHRcdG9wYWNpdHk6IDAuODtcclxuXHRcdFx0fVxyXG5cdFx0XHRcclxuXHRcdFx0LyogQ3VzdG9tIHRvb2x0aXAgKi9cclxuXHRcdFx0LmVmZm9ydC1jb3VudGVyLXRvb2x0aXAge1xyXG5cdFx0XHRcdHBvc2l0aW9uOiBmaXhlZDtcclxuXHRcdFx0XHRiYWNrZ3JvdW5kLWNvbG9yOiB2YXIoLS1iYWNrZ3JvdW5kLXNlY29uZGFyeSk7XHJcblx0XHRcdFx0Ym9yZGVyOiAxcHggc29saWQgdmFyKC0tYmFja2dyb3VuZC1tb2RpZmllci1ib3JkZXIpO1xyXG5cdFx0XHRcdGJvcmRlci1yYWRpdXM6IDZweDtcclxuXHRcdFx0XHRwYWRkaW5nOiA4cHggMTJweDtcclxuXHRcdFx0XHRmb250LXNpemU6IDEycHg7XHJcblx0XHRcdFx0bGluZS1oZWlnaHQ6IDEuNTtcclxuXHRcdFx0XHR3aGl0ZS1zcGFjZTogcHJlLWxpbmU7XHJcblx0XHRcdFx0ei1pbmRleDogMTAwMDtcclxuXHRcdFx0XHRwb2ludGVyLWV2ZW50czogbm9uZTtcclxuXHRcdFx0XHRib3gtc2hhZG93OiAwIDJweCA4cHggcmdiYSgwLCAwLCAwLCAwLjE1KTtcclxuXHRcdFx0XHRvcGFjaXR5OiAwO1xyXG5cdFx0XHRcdHRyYW5zaXRpb246IG9wYWNpdHkgMC4ycztcclxuXHRcdFx0fVxyXG5cdFx0XHRcclxuXHRcdFx0LmVmZm9ydC1jb3VudGVyLXRvb2x0aXAuc2hvdyB7XHJcblx0XHRcdFx0b3BhY2l0eTogMTtcclxuXHRcdFx0fVxyXG5cdFx0XHRcclxuXHRcdFx0LmVmZm9ydC1jb3VudGVyLXRvb2x0aXA6OmFmdGVyIHtcclxuXHRcdFx0XHRjb250ZW50OiAnJztcclxuXHRcdFx0XHRwb3NpdGlvbjogYWJzb2x1dGU7XHJcblx0XHRcdFx0Ym90dG9tOiAtNnB4O1xyXG5cdFx0XHRcdGxlZnQ6IDUwJTtcclxuXHRcdFx0XHR0cmFuc2Zvcm06IHRyYW5zbGF0ZVgoLTUwJSk7XHJcblx0XHRcdFx0d2lkdGg6IDA7XHJcblx0XHRcdFx0aGVpZ2h0OiAwO1xyXG5cdFx0XHRcdGJvcmRlci1sZWZ0OiA2cHggc29saWQgdHJhbnNwYXJlbnQ7XHJcblx0XHRcdFx0Ym9yZGVyLXJpZ2h0OiA2cHggc29saWQgdHJhbnNwYXJlbnQ7XHJcblx0XHRcdFx0Ym9yZGVyLXRvcDogNnB4IHNvbGlkIHZhcigtLWJhY2tncm91bmQtc2Vjb25kYXJ5KTtcclxuXHRcdFx0fVxyXG5cdFx0XHRcclxuXHRcdFx0LmVmZm9ydC1jb3VudGVyLXRvb2x0aXA6OmJlZm9yZSB7XHJcblx0XHRcdFx0Y29udGVudDogJyc7XHJcblx0XHRcdFx0cG9zaXRpb246IGFic29sdXRlO1xyXG5cdFx0XHRcdGJvdHRvbTogLTdweDtcclxuXHRcdFx0XHRsZWZ0OiA1MCU7XHJcblx0XHRcdFx0dHJhbnNmb3JtOiB0cmFuc2xhdGVYKC01MCUpO1xyXG5cdFx0XHRcdHdpZHRoOiAwO1xyXG5cdFx0XHRcdGhlaWdodDogMDtcclxuXHRcdFx0XHRib3JkZXItbGVmdDogN3B4IHNvbGlkIHRyYW5zcGFyZW50O1xyXG5cdFx0XHRcdGJvcmRlci1yaWdodDogN3B4IHNvbGlkIHRyYW5zcGFyZW50O1xyXG5cdFx0XHRcdGJvcmRlci10b3A6IDdweCBzb2xpZCB2YXIoLS1iYWNrZ3JvdW5kLW1vZGlmaWVyLWJvcmRlcik7XHJcblx0XHRcdH1cclxuXHRcdFx0XHJcblx0XHRcdC8qIERyYWcgaGFuZGxlIHN0eWxpbmcgKGZvciBmdXR1cmUgZHJhZy1hbmQtZHJvcCBmZWF0dXJlKSAqL1xyXG5cdFx0XHQuZHJhZy1oYW5kbGUge1xyXG5cdFx0XHRcdGN1cnNvcjogZ3JhYjtcclxuXHRcdFx0XHRvcGFjaXR5OiAwLjU7XHJcblx0XHRcdFx0bWFyZ2luLXJpZ2h0OiAwLjVyZW07XHJcblx0XHRcdH1cclxuXHRcdFx0XHJcblx0XHRcdC5kcmFnLWhhbmRsZTpob3ZlciB7XHJcblx0XHRcdFx0b3BhY2l0eTogMTtcclxuXHRcdFx0fVxyXG5cdFx0XHRcclxuXHRcdFx0LmRyYWctaGFuZGxlOmFjdGl2ZSB7XHJcblx0XHRcdFx0Y3Vyc29yOiBncmFiYmluZztcclxuXHRcdFx0fVxyXG5cdFx0YDtcclxuXHRcdGRvY3VtZW50LmhlYWQuYXBwZW5kQ2hpbGQoc3R5bGUpO1xyXG5cdH1cclxuXHJcblx0aGFuZGxlRWRpdG9yQ2hhbmdlKGVkaXRvcjogRWRpdG9yLCB2aWV3OiBNYXJrZG93blZpZXcpIHtcclxuXHRcdGNvbnN0IGZpbGVQYXRoID0gdmlldy5maWxlPy5wYXRoIHx8ICd1bmtub3duJztcclxuXHRcdGNvbnN0IGNvbnRlbnQgPSBlZGl0b3IuZ2V0VmFsdWUoKTtcclxuXHRcdGNvbnN0IHdvcmRDb3VudCA9IHRoaXMuY291bnRXb3Jkcyhjb250ZW50KTtcclxuXHRcdFxyXG5cdFx0Ly8gR2V0IGxhc3QgY29udGVudCBmb3IgdGhpcyBmaWxlXHJcblx0XHRjb25zdCBsYXN0Q29udGVudCA9IHRoaXMubGFzdENvbnRlbnRNYXAuZ2V0KGZpbGVQYXRoKSB8fCAnJztcclxuXHRcdGNvbnN0IGxhc3RXb3JkQ291bnQgPSB0aGlzLmNvdW50V29yZHMobGFzdENvbnRlbnQpO1xyXG5cdFx0XHJcblx0XHQvLyBPbmx5IGNvdW50IHBvc2l0aXZlIGRpZmZzICh0eXBpbmcsIG5vdCBkZWxldGluZylcclxuXHRcdGlmICh3b3JkQ291bnQgPiBsYXN0V29yZENvdW50KSB7XHJcblx0XHRcdGNvbnN0IGRpZmYgPSB3b3JkQ291bnQgLSBsYXN0V29yZENvdW50O1xyXG5cdFx0XHR0aGlzLm1lbW9yeVdvcmRDb3VudCArPSBkaWZmO1xyXG5cdFx0XHR0aGlzLmludmFsaWRhdGVDYWNoZSgpO1xyXG5cdFx0XHR0aGlzLnVwZGF0ZVN0YXR1c0JhcigpO1xyXG5cdFx0fVxyXG5cdFx0XHJcblx0XHQvLyBTdG9yZSBjdXJyZW50IGNvbnRlbnQgZm9yIHRoaXMgZmlsZVxyXG5cdFx0dGhpcy5sYXN0Q29udGVudE1hcC5zZXQoZmlsZVBhdGgsIGNvbnRlbnQpO1xyXG5cdFx0XHJcblx0XHQvLyBJbnZhbGlkYXRlIGNhY2hlcyBmb3Igbm90ZSBhbmQgdmF1bHQgY2FsY3VsYXRpb25zXHJcblx0XHR0aGlzLmludmFsaWRhdGVOb3RlQ2FjaGUoZmlsZVBhdGgpO1xyXG5cdFx0dGhpcy5pbnZhbGlkYXRlVmF1bHRDYWNoZSgpO1xyXG5cdH1cclxuXHJcblx0Y291bnRXb3Jkcyh0ZXh0OiBzdHJpbmcpOiBudW1iZXIge1xyXG5cdFx0aWYgKCF0ZXh0IHx8IHRleHQudHJpbSgpLmxlbmd0aCA9PT0gMCkgcmV0dXJuIDA7XHJcblx0XHRyZXR1cm4gdGV4dC50cmltKCkuc3BsaXQoL1xccysvKS5maWx0ZXIod29yZCA9PiB3b3JkLmxlbmd0aCA+IDApLmxlbmd0aDtcclxuXHR9XHJcblxyXG5cdGFzeW5jIGxvYWREYXRhYmFzZSgpIHtcclxuXHRcdHRyeSB7XHJcblx0XHRcdGNvbnN0IGFkYXB0ZXIgPSB0aGlzLmFwcC52YXVsdC5hZGFwdGVyO1xyXG5cdFx0XHRjb25zdCBwYXRoID0gYCR7dGhpcy5tYW5pZmVzdC5kaXJ9L2RhdGFiYXNlLmpzb25gO1xyXG5cdFx0XHRcclxuXHRcdFx0aWYgKGF3YWl0IGFkYXB0ZXIuZXhpc3RzKHBhdGgpKSB7XHJcblx0XHRcdFx0Y29uc3QgZGF0YSA9IGF3YWl0IGFkYXB0ZXIucmVhZChwYXRoKTtcclxuXHRcdFx0XHR0aGlzLmRhdGFiYXNlID0gSlNPTi5wYXJzZShkYXRhKTtcclxuXHRcdFx0fSBlbHNlIHtcclxuXHRcdFx0XHR0aGlzLmRhdGFiYXNlID0ge307XHJcblx0XHRcdH1cclxuXHRcdH0gY2F0Y2ggKGVycm9yKSB7XHJcblx0XHRcdGNvbnNvbGUuZXJyb3IoJ0ZhaWxlZCB0byBsb2FkIGRhdGFiYXNlOicsIGVycm9yKTtcclxuXHRcdFx0bmV3IE5vdGljZSgnRmFpbGVkIHRvIGxvYWQgd29yZCBjb3VudCBkYXRhYmFzZScpO1xyXG5cdFx0fVxyXG5cdH1cclxuXHJcblx0YXN5bmMgZmx1c2hUb0RhdGFiYXNlKCkge1xyXG5cdFx0aWYgKHRoaXMubWVtb3J5V29yZENvdW50ID09PSAwKSByZXR1cm47XHJcblxyXG5cdFx0dHJ5IHtcclxuXHRcdFx0Y29uc3QgdG9kYXkgPSB0aGlzLmdldERhdGVTdHJpbmcobmV3IERhdGUoKSk7XHJcblx0XHRcdGNvbnN0IGR1cmF0aW9uID0gTWF0aC5mbG9vcigoRGF0ZS5ub3coKSAtIHRoaXMuc2Vzc2lvblN0YXJ0VGltZSkgLyAxMDAwKTtcclxuXHJcblx0XHRcdGlmICghdGhpcy5kYXRhYmFzZVt0b2RheV0pIHtcclxuXHRcdFx0XHR0aGlzLmRhdGFiYXNlW3RvZGF5XSA9IFtdO1xyXG5cdFx0XHR9XHJcblxyXG5cdFx0XHRjb25zdCBzZXNzaW9uRGF0YTogU2Vzc2lvbkRhdGEgPSB7XHJcblx0XHRcdFx0c2NoZW1hVmVyc2lvbjogMSxcclxuXHRcdFx0XHRzZXNzaW9uOiB0aGlzLmN1cnJlbnRTZXNzaW9uLFxyXG5cdFx0XHRcdHN0YXJ0OiBuZXcgRGF0ZSh0aGlzLnNlc3Npb25TdGFydFRpbWUpLnRvSVNPU3RyaW5nKCksXHJcblx0XHRcdFx0dHlwZTogJ2NvdW50JyxcclxuXHRcdFx0XHRtZXRyaWNzOiB7XHJcblx0XHRcdFx0XHR3b3JkQ291bnQ6IHRoaXMubWVtb3J5V29yZENvdW50LFxyXG5cdFx0XHRcdFx0ZHVyYXRpb246IGR1cmF0aW9uXHJcblx0XHRcdFx0fVxyXG5cdFx0XHR9O1xyXG5cclxuXHRcdFx0dGhpcy5kYXRhYmFzZVt0b2RheV0ucHVzaChzZXNzaW9uRGF0YSk7XHJcblxyXG5cdFx0XHRjb25zdCBhZGFwdGVyID0gdGhpcy5hcHAudmF1bHQuYWRhcHRlcjtcclxuXHRcdFx0Y29uc3QgcGF0aCA9IGAke3RoaXMubWFuaWZlc3QuZGlyfS9kYXRhYmFzZS5qc29uYDtcclxuXHRcdFx0YXdhaXQgYWRhcHRlci53cml0ZShwYXRoLCBKU09OLnN0cmluZ2lmeSh0aGlzLmRhdGFiYXNlLCBudWxsLCAyKSk7XHJcblxyXG5cdFx0XHR0aGlzLmxhc3RGbHVzaFN1Y2Nlc3MgPSB0cnVlO1xyXG5cdFx0XHR0aGlzLmxhc3RGbHVzaFRpbWUgPSBEYXRlLm5vdygpO1xyXG5cdFx0XHR0aGlzLm1lbW9yeVdvcmRDb3VudCA9IDA7XHJcblx0XHRcdFxyXG5cdFx0XHQvLyBTdGFydCBuZXcgc2Vzc2lvblxyXG5cdFx0XHR0aGlzLmN1cnJlbnRTZXNzaW9uID0gZ2VuZXJhdGVVVUlEKCk7XHJcblx0XHRcdHRoaXMuc2Vzc2lvblN0YXJ0VGltZSA9IERhdGUubm93KCk7XHJcblx0XHRcdFxyXG5cdFx0XHR0aGlzLmludmFsaWRhdGVDYWNoZSgpO1xyXG5cdFx0XHR0aGlzLnVwZGF0ZVN0YXR1c0JhcigpO1xyXG5cdFx0fSBjYXRjaCAoZXJyb3IpIHtcclxuXHRcdFx0Y29uc29sZS5lcnJvcignRmFpbGVkIHRvIGZsdXNoIHRvIGRhdGFiYXNlOicsIGVycm9yKTtcclxuXHRcdFx0dGhpcy5sYXN0Rmx1c2hTdWNjZXNzID0gZmFsc2U7XHJcblx0XHRcdHRoaXMudXBkYXRlQWN0aXZlSW5kaWNhdG9yKCk7XHJcblx0XHRcdG5ldyBOb3RpY2UoJ0ZhaWxlZCB0byBzYXZlIHdvcmQgY291bnQgZGF0YScpO1xyXG5cdFx0fVxyXG5cdH1cclxuXHJcblx0Y2hlY2tNaWRuaWdodCgpIHtcclxuXHRcdGNvbnN0IG5vdyA9IG5ldyBEYXRlKCk7XHJcblx0XHRjb25zdCBsYXN0Rmx1c2ggPSBuZXcgRGF0ZSh0aGlzLmxhc3RGbHVzaFRpbWUpO1xyXG5cdFx0XHJcblx0XHRpZiAobm93LmdldERhdGUoKSAhPT0gbGFzdEZsdXNoLmdldERhdGUoKSkge1xyXG5cdFx0XHR0aGlzLmZsdXNoVG9EYXRhYmFzZSgpO1xyXG5cdFx0fVxyXG5cdH1cclxuXHJcblx0aW52YWxpZGF0ZUNhY2hlKCkge1xyXG5cdFx0dGhpcy5jb21wdXRlZENhY2hlLmNsZWFyKCk7XHJcblx0fVxyXG5cdFxyXG5cdGludmFsaWRhdGVOb3RlQ2FjaGUoZmlsZVBhdGg6IHN0cmluZykge1xyXG5cdFx0dGhpcy5ub3RlV29yZENvdW50Q2FjaGUuZGVsZXRlKGZpbGVQYXRoKTtcclxuXHRcdHRoaXMuaW52YWxpZGF0ZUNhY2hlKCk7XHJcblx0fVxyXG5cdFxyXG5cdGludmFsaWRhdGVWYXVsdENhY2hlKCkge1xyXG5cdFx0dGhpcy52YXVsdFdvcmRDb3VudENhY2hlID0gbnVsbDtcclxuXHRcdHRoaXMuaW52YWxpZGF0ZUNhY2hlKCk7XHJcblx0fVxyXG5cclxuXHRnZXREYXRlU3RyaW5nKGRhdGU6IERhdGUpOiBzdHJpbmcge1xyXG5cdFx0cmV0dXJuIGRhdGUudG9JU09TdHJpbmcoKS5zcGxpdCgnVCcpWzBdO1xyXG5cdH1cclxuXHJcblx0c2V0dXBTdGF0dXNCYXIoKSB7XHJcblx0XHQvLyBDbGVhciBleGlzdGluZyBlbGVtZW50cyAtIHByb3Blcmx5IHJlbW92ZSBmcm9tIERPTVxyXG5cdFx0dGhpcy5zdGF0dXNCYXJFbGVtZW50cy5mb3JFYWNoKGVsID0+IHtcclxuXHRcdFx0aWYgKGVsICYmIGVsLnBhcmVudE5vZGUpIHtcclxuXHRcdFx0XHRlbC5wYXJlbnROb2RlLnJlbW92ZUNoaWxkKGVsKTtcclxuXHRcdFx0fVxyXG5cdFx0fSk7XHJcblx0XHR0aGlzLnN0YXR1c0JhckVsZW1lbnRzLmNsZWFyKCk7XHJcblx0XHRcclxuXHRcdGlmICh0aGlzLmFjdGl2ZUluZGljYXRvciAmJiB0aGlzLmFjdGl2ZUluZGljYXRvci5wYXJlbnROb2RlKSB7XHJcblx0XHRcdHRoaXMuYWN0aXZlSW5kaWNhdG9yLnBhcmVudE5vZGUucmVtb3ZlQ2hpbGQodGhpcy5hY3RpdmVJbmRpY2F0b3IpO1xyXG5cdFx0XHR0aGlzLmFjdGl2ZUluZGljYXRvciA9IG51bGw7XHJcblx0XHR9XHJcblxyXG5cdFx0Ly8gQWRkIGFjdGl2ZSBpbmRpY2F0b3JcclxuXHRcdGlmICh0aGlzLnNldHRpbmdzLnNob3dBY3RpdmVJbmRpY2F0b3IpIHtcclxuXHRcdFx0dGhpcy5hY3RpdmVJbmRpY2F0b3IgPSB0aGlzLmFkZFN0YXR1c0Jhckl0ZW0oKTtcclxuXHRcdFx0dGhpcy51cGRhdGVBY3RpdmVJbmRpY2F0b3IoKTtcclxuXHRcdH1cclxuXHJcblx0XHQvLyBBZGQgc3RhdHVzIGJhciBlbnRyaWVzXHJcblx0XHRjb25zdCBzb3J0ZWRFbnRyaWVzID0gWy4uLnRoaXMuc2V0dGluZ3Muc3RhdHVzQmFyRW50cmllc10uc29ydCgoYSwgYikgPT4gYS5vcmRlciAtIGIub3JkZXIpO1xyXG5cdFx0XHJcblx0XHRmb3IgKGNvbnN0IGVudHJ5IG9mIHNvcnRlZEVudHJpZXMpIHtcclxuXHRcdFx0Y29uc3QgZWxlbWVudCA9IHRoaXMuYWRkU3RhdHVzQmFySXRlbSgpO1xyXG5cdFx0XHR0aGlzLnN0YXR1c0JhckVsZW1lbnRzLnNldChlbnRyeS5pZCwgZWxlbWVudCk7XHJcblx0XHRcdHRoaXMudXBkYXRlU3RhdHVzQmFyRW50cnkoZW50cnksIGVsZW1lbnQpO1xyXG5cdFx0fVxyXG5cdH1cclxuXHJcblx0dXBkYXRlQWN0aXZlSW5kaWNhdG9yKCkge1xyXG5cdFx0aWYgKCF0aGlzLmFjdGl2ZUluZGljYXRvcikgcmV0dXJuO1xyXG5cclxuXHRcdGNvbnN0IGNvbG9yID0gdGhpcy5sYXN0Rmx1c2hTdWNjZXNzID8gJyNhNjhmZjcnIDogJyNmZjQ0NDQnO1xyXG5cdFx0Y29uc3QgZmx1c2hUaW1lID0gbmV3IERhdGUodGhpcy5sYXN0Rmx1c2hUaW1lKTtcclxuXHRcdGNvbnN0IGhvdXJzID0gU3RyaW5nKGZsdXNoVGltZS5nZXRIb3VycygpKS5wYWRTdGFydCgyLCAnMCcpO1xyXG5cdFx0Y29uc3QgbWludXRlcyA9IFN0cmluZyhmbHVzaFRpbWUuZ2V0TWludXRlcygpKS5wYWRTdGFydCgyLCAnMCcpO1xyXG5cclxuXHRcdHRoaXMuYWN0aXZlSW5kaWNhdG9yLnNldFRleHQoJ1x1MjVDRicpO1xyXG5cdFx0dGhpcy5hY3RpdmVJbmRpY2F0b3Iuc3R5bGUuY29sb3IgPSBjb2xvcjtcclxuXHRcdHRoaXMuYWN0aXZlSW5kaWNhdG9yLnN0eWxlLmZvbnRTaXplID0gYCR7dGhpcy5zZXR0aW5ncy5mb250U2l6ZX1weGA7XHJcblx0XHRcclxuXHRcdGNvbnN0IHRvb2x0aXBDb250ZW50ID0gYEZsdXNoZWQ6ICR7aG91cnN9OiR7bWludXRlc31gO1xyXG5cdFx0XHJcblx0XHQvLyBBZGQgaG92ZXIgbGlzdGVuZXJzIGZvciBjdXN0b20gdG9vbHRpcFxyXG5cdFx0dGhpcy5hY3RpdmVJbmRpY2F0b3IuYWRkRXZlbnRMaXN0ZW5lcignbW91c2VlbnRlcicsIChlKSA9PiB7XHJcblx0XHRcdHRoaXMuc2hvd1Rvb2x0aXAodGhpcy5hY3RpdmVJbmRpY2F0b3IhLCB0b29sdGlwQ29udGVudCwgZSBhcyBNb3VzZUV2ZW50KTtcclxuXHRcdH0pO1xyXG5cdFx0XHJcblx0XHR0aGlzLmFjdGl2ZUluZGljYXRvci5hZGRFdmVudExpc3RlbmVyKCdtb3VzZWxlYXZlJywgKCkgPT4ge1xyXG5cdFx0XHR0aGlzLmhpZGVUb29sdGlwKCk7XHJcblx0XHR9KTtcclxuXHR9XHJcblxyXG5cdHVwZGF0ZVN0YXR1c0JhcigpIHtcclxuXHRcdHRoaXMudXBkYXRlQWN0aXZlSW5kaWNhdG9yKCk7XHJcblx0XHRcclxuXHRcdGZvciAoY29uc3QgZW50cnkgb2YgdGhpcy5zZXR0aW5ncy5zdGF0dXNCYXJFbnRyaWVzKSB7XHJcblx0XHRcdGNvbnN0IGVsZW1lbnQgPSB0aGlzLnN0YXR1c0JhckVsZW1lbnRzLmdldChlbnRyeS5pZCk7XHJcblx0XHRcdGlmIChlbGVtZW50KSB7XHJcblx0XHRcdFx0dGhpcy51cGRhdGVTdGF0dXNCYXJFbnRyeShlbnRyeSwgZWxlbWVudCk7XHJcblx0XHRcdH1cclxuXHRcdH1cclxuXHR9XHJcblxyXG5cdHVwZGF0ZVN0YXR1c0JhckVudHJ5KGVudHJ5OiBTdGF0dXNCYXJFbnRyeSwgZWxlbWVudDogSFRNTEVsZW1lbnQpIHtcclxuXHRcdC8vIEZvciB2YXVsdCB0eXBlLCBoYW5kbGUgYXN5bmMgY29tcHV0YXRpb25cclxuXHRcdGlmIChlbnRyeS5kaXNwbGF5VHlwZSA9PT0gJ3ZhdWx0Jykge1xyXG5cdFx0XHR0aGlzLnVwZGF0ZVZhdWx0U3RhdHVzQmFyRW50cnkoZW50cnksIGVsZW1lbnQpO1xyXG5cdFx0XHRyZXR1cm47XHJcblx0XHR9XHJcblx0XHRcclxuXHRcdGNvbnN0IHZhbHVlID0gdGhpcy5jb21wdXRlVmFsdWUoZW50cnkpO1xyXG5cdFx0Y29uc3QgZm9ybWF0dGVkID0gdmFsdWUgPT09IG51bGwgPyAnbm9EYXRhJyA6IHRoaXMuZm9ybWF0TnVtYmVyKHZhbHVlKTtcclxuXHRcdFxyXG5cdFx0Y29uc3QgaWNvbiA9IGVudHJ5Lmljb24gPyBgJHtlbnRyeS5pY29ufSBgIDogJyc7XHJcblx0XHRlbGVtZW50LnNldFRleHQoYCR7aWNvbn0ke2VudHJ5LnRpdGxlfSAke2Zvcm1hdHRlZH1gKTtcclxuXHRcdFxyXG5cdFx0ZWxlbWVudC5zdHlsZS5mb250U2l6ZSA9IGAke3RoaXMuc2V0dGluZ3MuZm9udFNpemV9cHhgO1xyXG5cdFx0ZWxlbWVudC5zdHlsZS5jb2xvciA9IHRoaXMuc2V0dGluZ3MuZm9udENvbG9yO1xyXG5cdFx0ZWxlbWVudC5zdHlsZS5iYWNrZ3JvdW5kQ29sb3IgPSB0aGlzLnNldHRpbmdzLmJhY2tncm91bmRDb2xvcjtcclxuXHJcblx0XHQvLyBBZGQgY3VzdG9tIHRvb2x0aXBcclxuXHRcdGNvbnN0IHRvb2x0aXBDb250ZW50ID0gdGhpcy5nZW5lcmF0ZVRvb2x0aXAoZW50cnksIHZhbHVlKTtcclxuXHRcdFxyXG5cdFx0Ly8gUmVtb3ZlIG9sZCBsaXN0ZW5lcnMgYnkgY2xvbmluZ1xyXG5cdFx0Y29uc3QgbmV3RWxlbWVudCA9IGVsZW1lbnQuY2xvbmVOb2RlKHRydWUpIGFzIEhUTUxFbGVtZW50O1xyXG5cdFx0ZWxlbWVudC5wYXJlbnROb2RlPy5yZXBsYWNlQ2hpbGQobmV3RWxlbWVudCwgZWxlbWVudCk7XHJcblx0XHR0aGlzLnN0YXR1c0JhckVsZW1lbnRzLnNldChlbnRyeS5pZCwgbmV3RWxlbWVudCk7XHJcblx0XHRcclxuXHRcdG5ld0VsZW1lbnQuYWRkRXZlbnRMaXN0ZW5lcignbW91c2VlbnRlcicsIChlKSA9PiB7XHJcblx0XHRcdHRoaXMuc2hvd1Rvb2x0aXAobmV3RWxlbWVudCwgdG9vbHRpcENvbnRlbnQsIGUgYXMgTW91c2VFdmVudCk7XHJcblx0XHR9KTtcclxuXHRcdFxyXG5cdFx0bmV3RWxlbWVudC5hZGRFdmVudExpc3RlbmVyKCdtb3VzZWxlYXZlJywgKCkgPT4ge1xyXG5cdFx0XHR0aGlzLmhpZGVUb29sdGlwKCk7XHJcblx0XHR9KTtcclxuXHR9XHJcblx0XHJcblx0YXN5bmMgdXBkYXRlVmF1bHRTdGF0dXNCYXJFbnRyeShlbnRyeTogU3RhdHVzQmFyRW50cnksIGVsZW1lbnQ6IEhUTUxFbGVtZW50KSB7XHJcblx0XHRjb25zdCBpY29uID0gZW50cnkuaWNvbiA/IGAke2VudHJ5Lmljb259IGAgOiAnJztcclxuXHRcdFxyXG5cdFx0Ly8gU2hvdyBsb2FkaW5nIHN0YXRlXHJcblx0XHRlbGVtZW50LnNldFRleHQoYCR7aWNvbn0ke2VudHJ5LnRpdGxlfSAuLi5gKTtcclxuXHRcdGVsZW1lbnQuc3R5bGUuZm9udFNpemUgPSBgJHt0aGlzLnNldHRpbmdzLmZvbnRTaXplfXB4YDtcclxuXHRcdGVsZW1lbnQuc3R5bGUuY29sb3IgPSB0aGlzLnNldHRpbmdzLmZvbnRDb2xvcjtcclxuXHRcdGVsZW1lbnQuc3R5bGUuYmFja2dyb3VuZENvbG9yID0gdGhpcy5zZXR0aW5ncy5iYWNrZ3JvdW5kQ29sb3I7XHJcblx0XHRcclxuXHRcdC8vIENvbXB1dGUgdmF1bHQgd29yZCBjb3VudCBhc3luY2hyb25vdXNseVxyXG5cdFx0Y29uc3QgdmFsdWUgPSBhd2FpdCB0aGlzLmNvbXB1dGVWYXVsdFdvcmRDb3VudCgpO1xyXG5cdFx0Y29uc3QgZm9ybWF0dGVkID0gdGhpcy5mb3JtYXROdW1iZXIodmFsdWUpO1xyXG5cdFx0XHJcblx0XHRlbGVtZW50LnNldFRleHQoYCR7aWNvbn0ke2VudHJ5LnRpdGxlfSAke2Zvcm1hdHRlZH1gKTtcclxuXHRcdFxyXG5cdFx0Ly8gQWRkIGN1c3RvbSB0b29sdGlwXHJcblx0XHRjb25zdCB0b29sdGlwQ29udGVudCA9IHRoaXMuZ2VuZXJhdGVUb29sdGlwKGVudHJ5LCB2YWx1ZSk7XHJcblx0XHRcclxuXHRcdC8vIFJlbW92ZSBvbGQgbGlzdGVuZXJzIGJ5IGNsb25pbmdcclxuXHRcdGNvbnN0IG5ld0VsZW1lbnQgPSBlbGVtZW50LmNsb25lTm9kZSh0cnVlKSBhcyBIVE1MRWxlbWVudDtcclxuXHRcdGVsZW1lbnQucGFyZW50Tm9kZT8ucmVwbGFjZUNoaWxkKG5ld0VsZW1lbnQsIGVsZW1lbnQpO1xyXG5cdFx0dGhpcy5zdGF0dXNCYXJFbGVtZW50cy5zZXQoZW50cnkuaWQsIG5ld0VsZW1lbnQpO1xyXG5cdFx0XHJcblx0XHRuZXdFbGVtZW50LmFkZEV2ZW50TGlzdGVuZXIoJ21vdXNlZW50ZXInLCAoZSkgPT4ge1xyXG5cdFx0XHR0aGlzLnNob3dUb29sdGlwKG5ld0VsZW1lbnQsIHRvb2x0aXBDb250ZW50LCBlIGFzIE1vdXNlRXZlbnQpO1xyXG5cdFx0fSk7XHJcblx0XHRcclxuXHRcdG5ld0VsZW1lbnQuYWRkRXZlbnRMaXN0ZW5lcignbW91c2VsZWF2ZScsICgpID0+IHtcclxuXHRcdFx0dGhpcy5oaWRlVG9vbHRpcCgpO1xyXG5cdFx0fSk7XHJcblx0fVxyXG5cclxuXHRjb21wdXRlVmFsdWUoZW50cnk6IFN0YXR1c0JhckVudHJ5KTogbnVtYmVyIHwgbnVsbCB7XHJcblx0XHQvLyBIYW5kbGUgbm90ZSBhbmQgdmF1bHQgZGlzcGxheSB0eXBlcyBzZXBhcmF0ZWx5ICh0aGV5IGlnbm9yZSByYW5nZSlcclxuXHRcdGlmIChlbnRyeS5kaXNwbGF5VHlwZSA9PT0gJ25vdGUnKSB7XHJcblx0XHRcdHJldHVybiB0aGlzLmNvbXB1dGVOb3RlV29yZENvdW50KCk7XHJcblx0XHR9XHJcblx0XHRcclxuXHRcdGlmIChlbnRyeS5kaXNwbGF5VHlwZSA9PT0gJ3ZhdWx0Jykge1xyXG5cdFx0XHRyZXR1cm4gdGhpcy5jb21wdXRlVmF1bHRXb3JkQ291bnQoKTtcclxuXHRcdH1cclxuXHRcdFxyXG5cdFx0Y29uc3QgY2FjaGVLZXkgPSBgJHtlbnRyeS5pZH0tJHt0aGlzLm1lbW9yeVdvcmRDb3VudH0tJHt0aGlzLmxhc3RGbHVzaFRpbWV9YDtcclxuXHRcdGNvbnN0IGNhY2hlZCA9IHRoaXMuY29tcHV0ZWRDYWNoZS5nZXQoY2FjaGVLZXkpO1xyXG5cdFx0XHJcblx0XHRpZiAoY2FjaGVkICYmIERhdGUubm93KCkgLSBjYWNoZWQudGltZXN0YW1wIDwgMTAwMCkge1xyXG5cdFx0XHRyZXR1cm4gY2FjaGVkLnZhbHVlO1xyXG5cdFx0fVxyXG5cclxuXHRcdGNvbnN0IHsgc3RhcnREYXRlLCBlbmREYXRlIH0gPSB0aGlzLmdldERhdGVSYW5nZShlbnRyeS5yYW5nZSk7XHJcblx0XHRjb25zdCBkYXRhID0gdGhpcy5nZXREYXRhSW5SYW5nZShzdGFydERhdGUsIGVuZERhdGUpO1xyXG5cclxuXHRcdGlmIChkYXRhLmxlbmd0aCA9PT0gMCAmJiB0aGlzLm1lbW9yeVdvcmRDb3VudCA9PT0gMCkge1xyXG5cdFx0XHRyZXR1cm4gbnVsbDtcclxuXHRcdH1cclxuXHJcblx0XHRsZXQgcmVzdWx0OiBudW1iZXI7XHJcblxyXG5cdFx0c3dpdGNoIChlbnRyeS5kaXNwbGF5VHlwZSkge1xyXG5cdFx0XHRjYXNlICd0b3RhbCc6XHJcblx0XHRcdFx0cmVzdWx0ID0gZGF0YS5yZWR1Y2UoKHN1bSwgc2Vzc2lvbikgPT4gc3VtICsgc2Vzc2lvbi5tZXRyaWNzLndvcmRDb3VudCwgMCkgKyB0aGlzLm1lbW9yeVdvcmRDb3VudDtcclxuXHRcdFx0XHRicmVhaztcclxuXHRcdFx0Y2FzZSAnYWN0aXZlQXZlcmFnZSc6XHJcblx0XHRcdFx0cmVzdWx0ID0gdGhpcy5jb21wdXRlQWN0aXZlQXZlcmFnZShkYXRhLCBlbnRyeSk7XHJcblx0XHRcdFx0YnJlYWs7XHJcblx0XHRcdGNhc2UgJ3BhY2UnOlxyXG5cdFx0XHRcdHJlc3VsdCA9IHRoaXMuY29tcHV0ZVBhY2UoZGF0YSwgZW50cnkpO1xyXG5cdFx0XHRcdGJyZWFrO1xyXG5cdFx0XHRkZWZhdWx0OlxyXG5cdFx0XHRcdHJlc3VsdCA9IDA7XHJcblx0XHR9XHJcblxyXG5cdFx0dGhpcy5jb21wdXRlZENhY2hlLnNldChjYWNoZUtleSwgeyB2YWx1ZTogcmVzdWx0LCB0aW1lc3RhbXA6IERhdGUubm93KCkgfSk7XHJcblx0XHRyZXR1cm4gcmVzdWx0O1xyXG5cdH1cclxuXHRcclxuXHRjb21wdXRlTm90ZVdvcmRDb3VudCgpOiBudW1iZXIgfCBudWxsIHtcclxuXHRcdGNvbnN0IGFjdGl2ZVZpZXcgPSB0aGlzLmFwcC53b3Jrc3BhY2UuZ2V0QWN0aXZlVmlld09mVHlwZShNYXJrZG93blZpZXcpO1xyXG5cdFx0aWYgKCFhY3RpdmVWaWV3IHx8ICFhY3RpdmVWaWV3LmZpbGUpIHtcclxuXHRcdFx0cmV0dXJuIG51bGw7XHJcblx0XHR9XHJcblx0XHRcclxuXHRcdGNvbnN0IGZpbGVQYXRoID0gYWN0aXZlVmlldy5maWxlLnBhdGg7XHJcblx0XHRcclxuXHRcdC8vIENoZWNrIGNhY2hlIGZpcnN0IChjYWNoZSBmb3IgMiBzZWNvbmRzIHRvIGF2b2lkIHJlY291bnRpbmcgb24gZXZlcnkga2V5c3Ryb2tlKVxyXG5cdFx0Y29uc3QgY2FjaGVkID0gdGhpcy5ub3RlV29yZENvdW50Q2FjaGUuZ2V0KGZpbGVQYXRoKTtcclxuXHRcdGlmIChjYWNoZWQgJiYgRGF0ZS5ub3coKSAtIGNhY2hlZC50aW1lc3RhbXAgPCAyMDAwKSB7XHJcblx0XHRcdHJldHVybiBjYWNoZWQuY291bnQ7XHJcblx0XHR9XHJcblx0XHRcclxuXHRcdC8vIENvdW50IHdvcmRzIGluIGN1cnJlbnQgbm90ZVxyXG5cdFx0Y29uc3QgY29udGVudCA9IGFjdGl2ZVZpZXcuZWRpdG9yLmdldFZhbHVlKCk7XHJcblx0XHRjb25zdCBjb3VudCA9IHRoaXMuY291bnRXb3Jkcyhjb250ZW50KTtcclxuXHRcdFxyXG5cdFx0Ly8gQ2FjaGUgdGhlIHJlc3VsdFxyXG5cdFx0dGhpcy5ub3RlV29yZENvdW50Q2FjaGUuc2V0KGZpbGVQYXRoLCB7XHJcblx0XHRcdGNvdW50OiBjb3VudCxcclxuXHRcdFx0dGltZXN0YW1wOiBEYXRlLm5vdygpXHJcblx0XHR9KTtcclxuXHRcdFxyXG5cdFx0cmV0dXJuIGNvdW50O1xyXG5cdH1cclxuXHRcclxuXHRhc3luYyBjb21wdXRlVmF1bHRXb3JkQ291bnQoKTogUHJvbWlzZTxudW1iZXI+IHtcclxuXHRcdC8vIENoZWNrIGNhY2hlIGZpcnN0IChjYWNoZSBmb3IgMzAgc2Vjb25kcyBhbmQgb25seSByZWNhbGN1bGF0ZSBpZiBmaWxlIGNvdW50IGNoYW5nZWQpXHJcblx0XHRjb25zdCBjdXJyZW50RmlsZUNvdW50ID0gdGhpcy5hcHAudmF1bHQuZ2V0TWFya2Rvd25GaWxlcygpLmxlbmd0aDtcclxuXHRcdFxyXG5cdFx0aWYgKHRoaXMudmF1bHRXb3JkQ291bnRDYWNoZSAmJiBcclxuXHRcdFx0RGF0ZS5ub3coKSAtIHRoaXMudmF1bHRXb3JkQ291bnRDYWNoZS50aW1lc3RhbXAgPCAzMDAwMCAmJlxyXG5cdFx0XHR0aGlzLnZhdWx0V29yZENvdW50Q2FjaGUuZmlsZUNvdW50ID09PSBjdXJyZW50RmlsZUNvdW50KSB7XHJcblx0XHRcdHJldHVybiB0aGlzLnZhdWx0V29yZENvdW50Q2FjaGUuY291bnQ7XHJcblx0XHR9XHJcblx0XHRcclxuXHRcdC8vIENhbGN1bGF0ZSB2YXVsdCB3b3JkIGNvdW50IGFzeW5jaHJvbm91c2x5IGluIGNodW5rcyB0byBhdm9pZCBibG9ja2luZ1xyXG5cdFx0bGV0IHRvdGFsV29yZHMgPSAwO1xyXG5cdFx0Y29uc3QgZmlsZXMgPSB0aGlzLmFwcC52YXVsdC5nZXRNYXJrZG93bkZpbGVzKCk7XHJcblx0XHRcclxuXHRcdC8vIFByb2Nlc3MgaW4gY2h1bmtzIG9mIDUwIGZpbGVzIHRvIGF2b2lkIFVJIGZyZWV6ZVxyXG5cdFx0Y29uc3QgY2h1bmtTaXplID0gNTA7XHJcblx0XHRmb3IgKGxldCBpID0gMDsgaSA8IGZpbGVzLmxlbmd0aDsgaSArPSBjaHVua1NpemUpIHtcclxuXHRcdFx0Y29uc3QgY2h1bmsgPSBmaWxlcy5zbGljZShpLCBpICsgY2h1bmtTaXplKTtcclxuXHRcdFx0XHJcblx0XHRcdC8vIFByb2Nlc3MgY2h1bmtcclxuXHRcdFx0Zm9yIChjb25zdCBmaWxlIG9mIGNodW5rKSB7XHJcblx0XHRcdFx0dHJ5IHtcclxuXHRcdFx0XHRcdGNvbnN0IGNvbnRlbnQgPSBhd2FpdCB0aGlzLmFwcC52YXVsdC5jYWNoZWRSZWFkKGZpbGUpO1xyXG5cdFx0XHRcdFx0dG90YWxXb3JkcyArPSB0aGlzLmNvdW50V29yZHMoY29udGVudCk7XHJcblx0XHRcdFx0fSBjYXRjaCAoZXJyb3IpIHtcclxuXHRcdFx0XHRcdGNvbnNvbGUuZXJyb3IoYEZhaWxlZCB0byByZWFkIGZpbGUgJHtmaWxlLnBhdGh9OmAsIGVycm9yKTtcclxuXHRcdFx0XHR9XHJcblx0XHRcdH1cclxuXHRcdFx0XHJcblx0XHRcdC8vIFlpZWxkIHRvIFVJIHRocmVhZCBldmVyeSBjaHVua1xyXG5cdFx0XHRpZiAoaSArIGNodW5rU2l6ZSA8IGZpbGVzLmxlbmd0aCkge1xyXG5cdFx0XHRcdGF3YWl0IG5ldyBQcm9taXNlKHJlc29sdmUgPT4gc2V0VGltZW91dChyZXNvbHZlLCAwKSk7XHJcblx0XHRcdH1cclxuXHRcdH1cclxuXHRcdFxyXG5cdFx0Ly8gQ2FjaGUgdGhlIHJlc3VsdFxyXG5cdFx0dGhpcy52YXVsdFdvcmRDb3VudENhY2hlID0ge1xyXG5cdFx0XHRjb3VudDogdG90YWxXb3JkcyxcclxuXHRcdFx0dGltZXN0YW1wOiBEYXRlLm5vdygpLFxyXG5cdFx0XHRmaWxlQ291bnQ6IGN1cnJlbnRGaWxlQ291bnRcclxuXHRcdH07XHJcblx0XHRcclxuXHRcdHJldHVybiB0b3RhbFdvcmRzO1xyXG5cdH1cclxuXHJcblx0Y29tcHV0ZUFjdGl2ZUF2ZXJhZ2UoZGF0YTogU2Vzc2lvbkRhdGFbXSwgZW50cnk6IFN0YXR1c0JhckVudHJ5KTogbnVtYmVyIHtcclxuXHRcdGNvbnN0IHRvdGFsV29yZHMgPSBkYXRhLnJlZHVjZSgoc3VtLCBzKSA9PiBzdW0gKyBzLm1ldHJpY3Mud29yZENvdW50LCAwKSArIHRoaXMubWVtb3J5V29yZENvdW50O1xyXG5cdFx0Y29uc3QgaW50ZXJ2YWwgPSBlbnRyeS5hdmVyYWdlSW50ZXJ2YWwgfHwgJ2RheSc7XHJcblx0XHRcclxuXHRcdC8vIENvdW50IGFjdGl2ZSBpbnRlcnZhbHNcclxuXHRcdGNvbnN0IGFjdGl2ZUludGVydmFscyA9IG5ldyBTZXQ8c3RyaW5nPigpO1xyXG5cdFx0XHJcblx0XHRmb3IgKGNvbnN0IHNlc3Npb24gb2YgZGF0YSkge1xyXG5cdFx0XHRjb25zdCBkYXRlID0gbmV3IERhdGUoc2Vzc2lvbi5zdGFydCk7XHJcblx0XHRcdGNvbnN0IGtleSA9IHRoaXMuZ2V0SW50ZXJ2YWxLZXkoZGF0ZSwgaW50ZXJ2YWwpO1xyXG5cdFx0XHRhY3RpdmVJbnRlcnZhbHMuYWRkKGtleSk7XHJcblx0XHR9XHJcblxyXG5cdFx0aWYgKHRoaXMubWVtb3J5V29yZENvdW50ID4gMCkge1xyXG5cdFx0XHRjb25zdCBrZXkgPSB0aGlzLmdldEludGVydmFsS2V5KG5ldyBEYXRlKCksIGludGVydmFsKTtcclxuXHRcdFx0YWN0aXZlSW50ZXJ2YWxzLmFkZChrZXkpO1xyXG5cdFx0fVxyXG5cclxuXHRcdGNvbnN0IGNvdW50ID0gYWN0aXZlSW50ZXJ2YWxzLnNpemUgfHwgMTtcclxuXHRcdHJldHVybiBNYXRoLnJvdW5kKHRvdGFsV29yZHMgLyBjb3VudCk7XHJcblx0fVxyXG5cclxuXHRnZXRJbnRlcnZhbEtleShkYXRlOiBEYXRlLCBpbnRlcnZhbDogc3RyaW5nKTogc3RyaW5nIHtcclxuXHRcdHN3aXRjaCAoaW50ZXJ2YWwpIHtcclxuXHRcdFx0Y2FzZSAnbWludXRlJzogcmV0dXJuIGAke2RhdGUuZ2V0RnVsbFllYXIoKX0tJHtkYXRlLmdldE1vbnRoKCl9LSR7ZGF0ZS5nZXREYXRlKCl9LSR7ZGF0ZS5nZXRIb3VycygpfS0ke2RhdGUuZ2V0TWludXRlcygpfWA7XHJcblx0XHRcdGNhc2UgJ2hvdXInOiByZXR1cm4gYCR7ZGF0ZS5nZXRGdWxsWWVhcigpfS0ke2RhdGUuZ2V0TW9udGgoKX0tJHtkYXRlLmdldERhdGUoKX0tJHtkYXRlLmdldEhvdXJzKCl9YDtcclxuXHRcdFx0Y2FzZSAnZGF5JzogcmV0dXJuIHRoaXMuZ2V0RGF0ZVN0cmluZyhkYXRlKTtcclxuXHRcdFx0Y2FzZSAnd2Vlayc6IHJldHVybiBgJHtkYXRlLmdldEZ1bGxZZWFyKCl9LVcke3RoaXMuZ2V0V2Vla051bWJlcihkYXRlKX1gO1xyXG5cdFx0XHRjYXNlICdtb250aCc6IHJldHVybiBgJHtkYXRlLmdldEZ1bGxZZWFyKCl9LSR7ZGF0ZS5nZXRNb250aCgpfWA7XHJcblx0XHRcdGNhc2UgJ3llYXInOiByZXR1cm4gYCR7ZGF0ZS5nZXRGdWxsWWVhcigpfWA7XHJcblx0XHRcdGRlZmF1bHQ6IHJldHVybiB0aGlzLmdldERhdGVTdHJpbmcoZGF0ZSk7XHJcblx0XHR9XHJcblx0fVxyXG5cclxuXHRnZXRXZWVrTnVtYmVyKGRhdGU6IERhdGUpOiBudW1iZXIge1xyXG5cdFx0Y29uc3QgZCA9IG5ldyBEYXRlKERhdGUuVVRDKGRhdGUuZ2V0RnVsbFllYXIoKSwgZGF0ZS5nZXRNb250aCgpLCBkYXRlLmdldERhdGUoKSkpO1xyXG5cdFx0Y29uc3QgZGF5TnVtID0gZC5nZXRVVENEYXkoKSB8fCA3O1xyXG5cdFx0ZC5zZXRVVENEYXRlKGQuZ2V0VVRDRGF0ZSgpICsgNCAtIGRheU51bSk7XHJcblx0XHRjb25zdCB5ZWFyU3RhcnQgPSBuZXcgRGF0ZShEYXRlLlVUQyhkLmdldFVUQ0Z1bGxZZWFyKCksIDAsIDEpKTtcclxuXHRcdHJldHVybiBNYXRoLmNlaWwoKCgoZC5nZXRUaW1lKCkgLSB5ZWFyU3RhcnQuZ2V0VGltZSgpKSAvIDg2NDAwMDAwKSArIDEpIC8gNyk7XHJcblx0fVxyXG5cclxuXHRjb21wdXRlUGFjZShkYXRhOiBTZXNzaW9uRGF0YVtdLCBlbnRyeTogU3RhdHVzQmFyRW50cnkpOiBudW1iZXIge1xyXG5cdFx0Ly8gU2ltcGxpZmllZCBwYWNlIGNhbGN1bGF0aW9uIC0gY29tcGFyZSB0byBwcmV2aW91cyBwZXJpb2RcclxuXHRcdGNvbnN0IGN1cnJlbnRUb3RhbCA9IGRhdGEucmVkdWNlKChzdW0sIHMpID0+IHN1bSArIHMubWV0cmljcy53b3JkQ291bnQsIDApO1xyXG5cdFx0cmV0dXJuIGN1cnJlbnRUb3RhbDsgLy8gV291bGQgbmVlZCBwcmV2aW91cyBwZXJpb2QgZGF0YSBmb3IgdHJ1ZSBwYWNlXHJcblx0fVxyXG5cclxuXHRnZXREYXRlUmFuZ2UocmFuZ2U6IHN0cmluZyk6IHsgc3RhcnREYXRlOiBEYXRlOyBlbmREYXRlOiBEYXRlIH0ge1xyXG5cdFx0Y29uc3Qgbm93ID0gbmV3IERhdGUoKTtcclxuXHRcdGNvbnN0IGVuZERhdGUgPSBuZXcgRGF0ZShub3cpO1xyXG5cdFx0bGV0IHN0YXJ0RGF0ZSA9IG5ldyBEYXRlKG5vdyk7XHJcblxyXG5cdFx0c3dpdGNoIChyYW5nZSkge1xyXG5cdFx0XHRjYXNlICdzZXNzaW9uJzpcclxuXHRcdFx0XHRzdGFydERhdGUgPSBuZXcgRGF0ZSh0aGlzLnNlc3Npb25TdGFydFRpbWUpO1xyXG5cdFx0XHRcdGJyZWFrO1xyXG5cdFx0XHRjYXNlICdob3VyJzpcclxuXHRcdFx0XHRzdGFydERhdGUuc2V0SG91cnMoc3RhcnREYXRlLmdldEhvdXJzKCkgLSAxKTtcclxuXHRcdFx0XHRicmVhaztcclxuXHRcdFx0Y2FzZSAnZGF5JzpcclxuXHRcdFx0XHRzdGFydERhdGUuc2V0SG91cnMoMCwgMCwgMCwgMCk7XHJcblx0XHRcdFx0YnJlYWs7XHJcblx0XHRcdGNhc2UgJ3dlZWsnOlxyXG5cdFx0XHRcdHN0YXJ0RGF0ZS5zZXREYXRlKHN0YXJ0RGF0ZS5nZXREYXRlKCkgLSBzdGFydERhdGUuZ2V0RGF5KCkpO1xyXG5cdFx0XHRcdHN0YXJ0RGF0ZS5zZXRIb3VycygwLCAwLCAwLCAwKTtcclxuXHRcdFx0XHRicmVhaztcclxuXHRcdFx0Y2FzZSAnbW9udGgnOlxyXG5cdFx0XHRcdHN0YXJ0RGF0ZS5zZXREYXRlKDEpO1xyXG5cdFx0XHRcdHN0YXJ0RGF0ZS5zZXRIb3VycygwLCAwLCAwLCAwKTtcclxuXHRcdFx0XHRicmVhaztcclxuXHRcdFx0Y2FzZSAncXVhcnRlcic6XHJcblx0XHRcdFx0Y29uc3QgcXVhcnRlciA9IE1hdGguZmxvb3Ioc3RhcnREYXRlLmdldE1vbnRoKCkgLyAzKTtcclxuXHRcdFx0XHRzdGFydERhdGUuc2V0TW9udGgocXVhcnRlciAqIDMsIDEpO1xyXG5cdFx0XHRcdHN0YXJ0RGF0ZS5zZXRIb3VycygwLCAwLCAwLCAwKTtcclxuXHRcdFx0XHRicmVhaztcclxuXHRcdFx0Y2FzZSAneWVhcic6XHJcblx0XHRcdFx0c3RhcnREYXRlLnNldE1vbnRoKDAsIDEpO1xyXG5cdFx0XHRcdHN0YXJ0RGF0ZS5zZXRIb3VycygwLCAwLCAwLCAwKTtcclxuXHRcdFx0XHRicmVhaztcclxuXHRcdFx0Y2FzZSAnbGFzdDI0aCc6XHJcblx0XHRcdFx0c3RhcnREYXRlLnNldEhvdXJzKHN0YXJ0RGF0ZS5nZXRIb3VycygpIC0gMjQpO1xyXG5cdFx0XHRcdGJyZWFrO1xyXG5cdFx0XHRjYXNlICdsYXN0N2QnOlxyXG5cdFx0XHRcdHN0YXJ0RGF0ZS5zZXREYXRlKHN0YXJ0RGF0ZS5nZXREYXRlKCkgLSA3KTtcclxuXHRcdFx0XHRicmVhaztcclxuXHRcdFx0Y2FzZSAnbGFzdDMwZCc6XHJcblx0XHRcdFx0c3RhcnREYXRlLnNldERhdGUoc3RhcnREYXRlLmdldERhdGUoKSAtIDMwKTtcclxuXHRcdFx0XHRicmVhaztcclxuXHRcdFx0Y2FzZSAnbGFzdDkwZCc6XHJcblx0XHRcdFx0c3RhcnREYXRlLnNldERhdGUoc3RhcnREYXRlLmdldERhdGUoKSAtIDkwKTtcclxuXHRcdFx0XHRicmVhaztcclxuXHRcdFx0Y2FzZSAnbGFzdDM2NWQnOlxyXG5cdFx0XHRcdHN0YXJ0RGF0ZS5zZXREYXRlKHN0YXJ0RGF0ZS5nZXREYXRlKCkgLSAzNjUpO1xyXG5cdFx0XHRcdGJyZWFrO1xyXG5cdFx0XHRjYXNlICd0b3RhbCc6XHJcblx0XHRcdFx0c3RhcnREYXRlID0gbmV3IERhdGUoMCk7XHJcblx0XHRcdFx0YnJlYWs7XHJcblx0XHR9XHJcblxyXG5cdFx0cmV0dXJuIHsgc3RhcnREYXRlLCBlbmREYXRlIH07XHJcblx0fVxyXG5cclxuXHRnZXREYXRhSW5SYW5nZShzdGFydERhdGU6IERhdGUsIGVuZERhdGU6IERhdGUpOiBTZXNzaW9uRGF0YVtdIHtcclxuXHRcdGNvbnN0IHJlc3VsdDogU2Vzc2lvbkRhdGFbXSA9IFtdO1xyXG5cdFx0XHJcblx0XHRmb3IgKGNvbnN0IFtkYXRlU3RyLCBzZXNzaW9uc10gb2YgT2JqZWN0LmVudHJpZXModGhpcy5kYXRhYmFzZSkpIHtcclxuXHRcdFx0Y29uc3QgZGF0ZSA9IG5ldyBEYXRlKGRhdGVTdHIpO1xyXG5cdFx0XHRpZiAoZGF0ZSA+PSBzdGFydERhdGUgJiYgZGF0ZSA8PSBlbmREYXRlKSB7XHJcblx0XHRcdFx0cmVzdWx0LnB1c2goLi4uc2Vzc2lvbnMpO1xyXG5cdFx0XHR9XHJcblx0XHR9XHJcblxyXG5cdFx0cmV0dXJuIHJlc3VsdDtcclxuXHR9XHJcblxyXG5cdGdlbmVyYXRlVG9vbHRpcChlbnRyeTogU3RhdHVzQmFyRW50cnksIHZhbHVlOiBudW1iZXIgfCBudWxsKTogc3RyaW5nIHtcclxuXHRcdGlmICh2YWx1ZSA9PT0gbnVsbCkgcmV0dXJuICdObyBkYXRhIGF2YWlsYWJsZSc7XHJcblxyXG5cdFx0Y29uc3QgbGluZXMgPSBbXHJcblx0XHRcdGAke3ZhbHVlfSB3b3Jkc2AsXHJcblx0XHRcdGBEaXNwbGF5OiAke2VudHJ5LmRpc3BsYXlUeXBlfWBcclxuXHRcdF07XHJcblx0XHRcclxuXHRcdC8vIEFkZCByYW5nZSBpbmZvIG9ubHkgZm9yIG5vbi1ub3RlL3ZhdWx0IHR5cGVzXHJcblx0XHRpZiAoZW50cnkuZGlzcGxheVR5cGUgIT09ICdub3RlJyAmJiBlbnRyeS5kaXNwbGF5VHlwZSAhPT0gJ3ZhdWx0Jykge1xyXG5cdFx0XHRsaW5lcy5zcGxpY2UoMSwgMCwgYFJhbmdlOiAke2VudHJ5LnJhbmdlfWApO1xyXG5cdFx0XHRcclxuXHRcdFx0Ly8gRmluZCBoaWdoZXN0IGRheSBpbiByYW5nZVxyXG5cdFx0XHRjb25zdCB7IHN0YXJ0RGF0ZSwgZW5kRGF0ZSB9ID0gdGhpcy5nZXREYXRlUmFuZ2UoZW50cnkucmFuZ2UpO1xyXG5cdFx0XHRsZXQgaGlnaGVzdERheSA9IHsgZGF0ZTogJycsIGNvdW50OiAwIH07XHJcblxyXG5cdFx0XHRmb3IgKGNvbnN0IFtkYXRlU3RyLCBzZXNzaW9uc10gb2YgT2JqZWN0LmVudHJpZXModGhpcy5kYXRhYmFzZSkpIHtcclxuXHRcdFx0XHRjb25zdCBkYXRlID0gbmV3IERhdGUoZGF0ZVN0cik7XHJcblx0XHRcdFx0aWYgKGRhdGUgPj0gc3RhcnREYXRlICYmIGRhdGUgPD0gZW5kRGF0ZSkge1xyXG5cdFx0XHRcdFx0Y29uc3QgY291bnQgPSBzZXNzaW9ucy5yZWR1Y2UoKHN1bSwgcykgPT4gc3VtICsgcy5tZXRyaWNzLndvcmRDb3VudCwgMCk7XHJcblx0XHRcdFx0XHRpZiAoY291bnQgPiBoaWdoZXN0RGF5LmNvdW50KSB7XHJcblx0XHRcdFx0XHRcdGhpZ2hlc3REYXkgPSB7IGRhdGU6IGRhdGVTdHIsIGNvdW50IH07XHJcblx0XHRcdFx0XHR9XHJcblx0XHRcdFx0fVxyXG5cdFx0XHR9XHJcblxyXG5cdFx0XHRpZiAoaGlnaGVzdERheS5jb3VudCA+IDApIHtcclxuXHRcdFx0XHRjb25zdCBbeWVhciwgbW9udGgsIGRheV0gPSBoaWdoZXN0RGF5LmRhdGUuc3BsaXQoJy0nKTtcclxuXHRcdFx0XHRsaW5lcy5wdXNoKGBIaWdoZXN0OiAke2RheX0tJHttb250aH0tJHt5ZWFyLnNsaWNlKDIpfTogJHt0aGlzLmZvcm1hdE51bWJlcihoaWdoZXN0RGF5LmNvdW50KX1gKTtcclxuXHRcdFx0fVxyXG5cdFx0fSBlbHNlIGlmIChlbnRyeS5kaXNwbGF5VHlwZSA9PT0gJ25vdGUnKSB7XHJcblx0XHRcdGxpbmVzLnB1c2goJ0N1cnJlbnQgbm90ZScpO1xyXG5cdFx0fSBlbHNlIGlmIChlbnRyeS5kaXNwbGF5VHlwZSA9PT0gJ3ZhdWx0Jykge1xyXG5cdFx0XHRsaW5lcy5wdXNoKCdFbnRpcmUgdmF1bHQnKTtcclxuXHRcdH1cclxuXHJcblx0XHRyZXR1cm4gbGluZXMuam9pbignXFxuJyk7XHJcblx0fVxyXG5cclxuXHRmb3JtYXROdW1iZXIobnVtOiBudW1iZXIpOiBzdHJpbmcge1xyXG5cdFx0aWYgKG51bSA8IDEwMDApIHJldHVybiBudW0udG9TdHJpbmcoKTtcclxuXHRcdGlmIChudW0gPCAxMDAwMCkgcmV0dXJuIChudW0gLyAxMDAwKS50b0ZpeGVkKDEpICsgJ2snO1xyXG5cdFx0aWYgKG51bSA8IDEwMDAwMDApIHJldHVybiBNYXRoLnJvdW5kKG51bSAvIDEwMDApICsgJ2snO1xyXG5cdFx0cmV0dXJuIChudW0gLyAxMDAwMDAwKS50b0ZpeGVkKDEpICsgJ20nO1xyXG5cdH1cclxuXHJcblx0YXN5bmMgbG9hZFNldHRpbmdzKCkge1xyXG5cdFx0dGhpcy5zZXR0aW5ncyA9IE9iamVjdC5hc3NpZ24oe30sIERFRkFVTFRfU0VUVElOR1MsIGF3YWl0IHRoaXMubG9hZERhdGEoKSk7XHJcblx0fVxyXG5cclxuXHRhc3luYyBzYXZlU2V0dGluZ3MoKSB7XHJcblx0XHRhd2FpdCB0aGlzLnNhdmVEYXRhKHRoaXMuc2V0dGluZ3MpO1xyXG5cdFx0dGhpcy5zZXR1cFN0YXR1c0JhcigpO1xyXG5cdH1cclxufVxyXG5cclxuY2xhc3MgRWZmb3J0Q291bnRlclNldHRpbmdUYWIgZXh0ZW5kcyBQbHVnaW5TZXR0aW5nVGFiIHtcclxuXHRwbHVnaW46IEVmZm9ydENvdW50ZXJQbHVnaW47XHJcblxyXG5cdGNvbnN0cnVjdG9yKGFwcDogQXBwLCBwbHVnaW46IEVmZm9ydENvdW50ZXJQbHVnaW4pIHtcclxuXHRcdHN1cGVyKGFwcCwgcGx1Z2luKTtcclxuXHRcdHRoaXMucGx1Z2luID0gcGx1Z2luO1xyXG5cdH1cclxuXHJcblx0ZGlzcGxheSgpOiB2b2lkIHtcclxuXHRcdGNvbnN0IHsgY29udGFpbmVyRWwgfSA9IHRoaXM7XHJcblx0XHRjb250YWluZXJFbC5lbXB0eSgpO1xyXG5cclxuXHRcdGNvbnRhaW5lckVsLmNyZWF0ZUVsKCdoMicsIHsgdGV4dDogJ0VmZm9ydCBDb3VudGVyIFNldHRpbmdzJyB9KTtcclxuXHJcblx0XHQvLyBEYXRhYmFzZSBjaGVja1xyXG5cdFx0bmV3IFNldHRpbmcoY29udGFpbmVyRWwpXHJcblx0XHRcdC5zZXROYW1lKCdEYXRhYmFzZSBTdGF0dXMnKVxyXG5cdFx0XHQuc2V0RGVzYygnQ2hlY2sgYW5kIGluaXRpYWxpemUgZGF0YWJhc2UuanNvbicpXHJcblx0XHRcdC5hZGRCdXR0b24oYnV0dG9uID0+IGJ1dHRvblxyXG5cdFx0XHRcdC5zZXRCdXR0b25UZXh0KCdDaGVjayBEYXRhYmFzZScpXHJcblx0XHRcdFx0Lm9uQ2xpY2soYXN5bmMgKCkgPT4ge1xyXG5cdFx0XHRcdFx0Y29uc3QgcGF0aCA9IGAke3RoaXMucGx1Z2luLm1hbmlmZXN0LmRpcn0vZGF0YWJhc2UuanNvbmA7XHJcblx0XHRcdFx0XHRjb25zdCBleGlzdHMgPSBhd2FpdCB0aGlzLmFwcC52YXVsdC5hZGFwdGVyLmV4aXN0cyhwYXRoKTtcclxuXHRcdFx0XHRcdFxyXG5cdFx0XHRcdFx0aWYgKCFleGlzdHMpIHtcclxuXHRcdFx0XHRcdFx0YXdhaXQgdGhpcy5hcHAudmF1bHQuYWRhcHRlci53cml0ZShwYXRoLCBKU09OLnN0cmluZ2lmeSh7fSwgbnVsbCwgMikpO1xyXG5cdFx0XHRcdFx0XHRuZXcgTm90aWNlKCdEYXRhYmFzZSBjcmVhdGVkIHN1Y2Nlc3NmdWxseScpO1xyXG5cdFx0XHRcdFx0fSBlbHNlIHtcclxuXHRcdFx0XHRcdFx0bmV3IE5vdGljZSgnRGF0YWJhc2UgYWxyZWFkeSBleGlzdHMnKTtcclxuXHRcdFx0XHRcdH1cclxuXHRcdFx0XHR9KSk7XHJcblxyXG5cdFx0Ly8gSW1wb3J0L0V4cG9ydFxyXG5cdFx0bmV3IFNldHRpbmcoY29udGFpbmVyRWwpXHJcblx0XHRcdC5zZXROYW1lKCdJbXBvcnQvRXhwb3J0IERhdGFiYXNlJylcclxuXHRcdFx0LnNldERlc2MoJ0JhY2t1cCBvciByZXN0b3JlIHlvdXIgd29yZCBjb3VudCBkYXRhJylcclxuXHRcdFx0LmFkZEJ1dHRvbihidXR0b24gPT4gYnV0dG9uXHJcblx0XHRcdFx0LnNldEJ1dHRvblRleHQoJ0V4cG9ydCcpXHJcblx0XHRcdFx0Lm9uQ2xpY2soYXN5bmMgKCkgPT4ge1xyXG5cdFx0XHRcdFx0Y29uc3QgZGF0YSA9IEpTT04uc3RyaW5naWZ5KHRoaXMucGx1Z2luLmRhdGFiYXNlLCBudWxsLCAyKTtcclxuXHRcdFx0XHRcdGNvbnN0IGJsb2IgPSBuZXcgQmxvYihbZGF0YV0sIHsgdHlwZTogJ2FwcGxpY2F0aW9uL2pzb24nIH0pO1xyXG5cdFx0XHRcdFx0Y29uc3QgdXJsID0gVVJMLmNyZWF0ZU9iamVjdFVSTChibG9iKTtcclxuXHRcdFx0XHRcdGNvbnN0IGEgPSBkb2N1bWVudC5jcmVhdGVFbGVtZW50KCdhJyk7XHJcblx0XHRcdFx0XHRhLmhyZWYgPSB1cmw7XHJcblx0XHRcdFx0XHRhLmRvd25sb2FkID0gJ2VmZm9ydC1jb3VudGVyLWJhY2t1cC5qc29uJztcclxuXHRcdFx0XHRcdGEuY2xpY2soKTtcclxuXHRcdFx0XHRcdFVSTC5yZXZva2VPYmplY3RVUkwodXJsKTtcclxuXHRcdFx0XHR9KSk7XHJcblxyXG5cdFx0Ly8gQXBwZWFyYW5jZSBzZXR0aW5nc1xyXG5cdFx0bmV3IFNldHRpbmcoY29udGFpbmVyRWwpXHJcblx0XHRcdC5zZXROYW1lKCdGb250IFNpemUnKVxyXG5cdFx0XHQuc2V0RGVzYygnU3RhdHVzIGJhciBmb250IHNpemUgaW4gcGl4ZWxzJylcclxuXHRcdFx0LmFkZFRleHQodGV4dCA9PiB0ZXh0XHJcblx0XHRcdFx0LnNldFBsYWNlaG9sZGVyKCcxNCcpXHJcblx0XHRcdFx0LnNldFZhbHVlKFN0cmluZyh0aGlzLnBsdWdpbi5zZXR0aW5ncy5mb250U2l6ZSkpXHJcblx0XHRcdFx0Lm9uQ2hhbmdlKGFzeW5jICh2YWx1ZSkgPT4ge1xyXG5cdFx0XHRcdFx0dGhpcy5wbHVnaW4uc2V0dGluZ3MuZm9udFNpemUgPSBwYXJzZUludCh2YWx1ZSkgfHwgMTQ7XHJcblx0XHRcdFx0XHRhd2FpdCB0aGlzLnBsdWdpbi5zYXZlU2V0dGluZ3MoKTtcclxuXHRcdFx0XHR9KSk7XHJcblxyXG5cdFx0bmV3IFNldHRpbmcoY29udGFpbmVyRWwpXHJcblx0XHRcdC5zZXROYW1lKCdGb250IENvbG9yJylcclxuXHRcdFx0LnNldERlc2MoJ1N0YXR1cyBiYXIgdGV4dCBjb2xvcicpXHJcblx0XHRcdC5hZGRUZXh0KHRleHQgPT4gdGV4dFxyXG5cdFx0XHRcdC5zZXRQbGFjZWhvbGRlcignI2RjZGRkZScpXHJcblx0XHRcdFx0LnNldFZhbHVlKHRoaXMucGx1Z2luLnNldHRpbmdzLmZvbnRDb2xvcilcclxuXHRcdFx0XHQub25DaGFuZ2UoYXN5bmMgKHZhbHVlKSA9PiB7XHJcblx0XHRcdFx0XHR0aGlzLnBsdWdpbi5zZXR0aW5ncy5mb250Q29sb3IgPSB2YWx1ZTtcclxuXHRcdFx0XHRcdGF3YWl0IHRoaXMucGx1Z2luLnNhdmVTZXR0aW5ncygpO1xyXG5cdFx0XHRcdH0pKTtcclxuXHJcblx0XHRuZXcgU2V0dGluZyhjb250YWluZXJFbClcclxuXHRcdFx0LnNldE5hbWUoJ0JhY2tncm91bmQgQ29sb3InKVxyXG5cdFx0XHQuc2V0RGVzYygnU3RhdHVzIGJhciBiYWNrZ3JvdW5kIGNvbG9yJylcclxuXHRcdFx0LmFkZFRleHQodGV4dCA9PiB0ZXh0XHJcblx0XHRcdFx0LnNldFBsYWNlaG9sZGVyKCd0cmFuc3BhcmVudCcpXHJcblx0XHRcdFx0LnNldFZhbHVlKHRoaXMucGx1Z2luLnNldHRpbmdzLmJhY2tncm91bmRDb2xvcilcclxuXHRcdFx0XHQub25DaGFuZ2UoYXN5bmMgKHZhbHVlKSA9PiB7XHJcblx0XHRcdFx0XHR0aGlzLnBsdWdpbi5zZXR0aW5ncy5iYWNrZ3JvdW5kQ29sb3IgPSB2YWx1ZTtcclxuXHRcdFx0XHRcdGF3YWl0IHRoaXMucGx1Z2luLnNhdmVTZXR0aW5ncygpO1xyXG5cdFx0XHRcdH0pKTtcclxuXHJcblx0XHRuZXcgU2V0dGluZyhjb250YWluZXJFbClcclxuXHRcdFx0LnNldE5hbWUoJ0FjdGl2ZSBJbmRpY2F0b3InKVxyXG5cdFx0XHQuc2V0RGVzYygnU2hvdyB0cmFja2luZyBzdGF0dXMgaW5kaWNhdG9yJylcclxuXHRcdFx0LmFkZFRvZ2dsZSh0b2dnbGUgPT4gdG9nZ2xlXHJcblx0XHRcdFx0LnNldFZhbHVlKHRoaXMucGx1Z2luLnNldHRpbmdzLnNob3dBY3RpdmVJbmRpY2F0b3IpXHJcblx0XHRcdFx0Lm9uQ2hhbmdlKGFzeW5jICh2YWx1ZSkgPT4ge1xyXG5cdFx0XHRcdFx0dGhpcy5wbHVnaW4uc2V0dGluZ3Muc2hvd0FjdGl2ZUluZGljYXRvciA9IHZhbHVlO1xyXG5cdFx0XHRcdFx0YXdhaXQgdGhpcy5wbHVnaW4uc2F2ZVNldHRpbmdzKCk7XHJcblx0XHRcdFx0fSkpO1xyXG5cclxuXHRcdC8vIFN0YXR1cyBiYXIgZW50cmllc1xyXG5cdFx0Y29udGFpbmVyRWwuY3JlYXRlRWwoJ2gzJywgeyB0ZXh0OiAnU3RhdHVzIEJhciBFbnRyaWVzJyB9KTtcclxuXHJcblx0XHRjb25zdCBlbnRyaWVzQ29udGFpbmVyID0gY29udGFpbmVyRWwuY3JlYXRlRGl2KCdzdGF0dXMtYmFyLWVudHJpZXMnKTtcclxuXHRcdHRoaXMuZGlzcGxheVN0YXR1c0JhckVudHJpZXMoZW50cmllc0NvbnRhaW5lcik7XHJcblxyXG5cdFx0bmV3IFNldHRpbmcoY29udGFpbmVyRWwpXHJcblx0XHRcdC5hZGRCdXR0b24oYnV0dG9uID0+IGJ1dHRvblxyXG5cdFx0XHRcdC5zZXRCdXR0b25UZXh0KCcrIEFkZCBFbnRyeScpXHJcblx0XHRcdFx0Lm9uQ2xpY2soKCkgPT4ge1xyXG5cdFx0XHRcdFx0Y29uc3QgbmV3RW50cnk6IFN0YXR1c0JhckVudHJ5ID0ge1xyXG5cdFx0XHRcdFx0XHRpZDogZ2VuZXJhdGVVVUlEKCksXHJcblx0XHRcdFx0XHRcdHRpdGxlOiAnV29yZHMnLFxyXG5cdFx0XHRcdFx0XHR0eXBlOiAnY291bnQnLFxyXG5cdFx0XHRcdFx0XHRyYW5nZTogJ2RheScsXHJcblx0XHRcdFx0XHRcdGRpc3BsYXlUeXBlOiAndG90YWwnLFxyXG5cdFx0XHRcdFx0XHRvcmRlcjogdGhpcy5wbHVnaW4uc2V0dGluZ3Muc3RhdHVzQmFyRW50cmllcy5sZW5ndGhcclxuXHRcdFx0XHRcdH07XHJcblx0XHRcdFx0XHR0aGlzLnBsdWdpbi5zZXR0aW5ncy5zdGF0dXNCYXJFbnRyaWVzLnB1c2gobmV3RW50cnkpO1xyXG5cdFx0XHRcdFx0dGhpcy5wbHVnaW4uc2F2ZVNldHRpbmdzKCk7XHJcblx0XHRcdFx0XHR0aGlzLmRpc3BsYXkoKTtcclxuXHRcdFx0XHR9KSk7XHJcblx0fVxyXG5cclxuXHRkaXNwbGF5U3RhdHVzQmFyRW50cmllcyhjb250YWluZXI6IEhUTUxFbGVtZW50KSB7XHJcblx0XHRjb250YWluZXIuZW1wdHkoKTtcclxuXHJcblx0XHRmb3IgKGNvbnN0IGVudHJ5IG9mIHRoaXMucGx1Z2luLnNldHRpbmdzLnN0YXR1c0JhckVudHJpZXMpIHtcclxuXHRcdFx0Y29uc3QgZW50cnlSb3cgPSBjb250YWluZXIuY3JlYXRlRGl2KCdzdGF0dXMtYmFyLWVudHJ5LXJvdycpO1xyXG5cdFx0XHRcclxuXHRcdFx0Ly8gRHJhZyBoYW5kbGVcclxuXHRcdFx0Y29uc3QgZHJhZ0hhbmRsZSA9IGVudHJ5Um93LmNyZWF0ZURpdignZHJhZy1oYW5kbGUnKTtcclxuXHRcdFx0ZHJhZ0hhbmRsZS5zZXRUZXh0KCdcdTI2MzAnKTtcclxuXHRcdFx0XHJcblx0XHRcdC8vIFRpdGxlIGZpZWxkXHJcblx0XHRcdGNvbnN0IHRpdGxlRmllbGQgPSBlbnRyeVJvdy5jcmVhdGVEaXYoKTtcclxuXHRcdFx0dGl0bGVGaWVsZC5jcmVhdGVFbCgnbGFiZWwnLCB7IHRleHQ6ICdUaXRsZScgfSk7XHJcblx0XHRcdGNvbnN0IHRpdGxlSW5wdXQgPSB0aXRsZUZpZWxkLmNyZWF0ZUVsKCdpbnB1dCcsIHsgdHlwZTogJ3RleHQnIH0pO1xyXG5cdFx0XHR0aXRsZUlucHV0LnZhbHVlID0gZW50cnkudGl0bGU7XHJcblx0XHRcdHRpdGxlSW5wdXQuYWRkRXZlbnRMaXN0ZW5lcignY2hhbmdlJywgYXN5bmMgKCkgPT4ge1xyXG5cdFx0XHRcdGVudHJ5LnRpdGxlID0gdGl0bGVJbnB1dC52YWx1ZTtcclxuXHRcdFx0XHRhd2FpdCB0aGlzLnBsdWdpbi5zYXZlU2V0dGluZ3MoKTtcclxuXHRcdFx0fSk7XHJcblx0XHRcdFxyXG5cdFx0XHQvLyBSYW5nZSBkcm9wZG93blxyXG5cdFx0XHRjb25zdCByYW5nZUZpZWxkID0gZW50cnlSb3cuY3JlYXRlRGl2KCk7XHJcblx0XHRcdHJhbmdlRmllbGQuY3JlYXRlRWwoJ2xhYmVsJywgeyB0ZXh0OiAnUmFuZ2UnIH0pO1xyXG5cdFx0XHRjb25zdCByYW5nZVNlbGVjdCA9IHJhbmdlRmllbGQuY3JlYXRlRWwoJ3NlbGVjdCcpO1xyXG5cdFx0XHRjb25zdCByYW5nZU9wdGlvbnMgPSB7XHJcblx0XHRcdFx0c2Vzc2lvbjogJ1Nlc3Npb24nLFxyXG5cdFx0XHRcdGhvdXI6ICdIb3VyJyxcclxuXHRcdFx0XHRkYXk6ICdEYXknLFxyXG5cdFx0XHRcdHdlZWs6ICdXZWVrJyxcclxuXHRcdFx0XHRtb250aDogJ01vbnRoJyxcclxuXHRcdFx0XHRxdWFydGVyOiAnUXVhcnRlcicsXHJcblx0XHRcdFx0eWVhcjogJ1llYXInLFxyXG5cdFx0XHRcdHRvdGFsOiAnVG90YWwnLFxyXG5cdFx0XHRcdGxhc3QyNGg6ICdMYXN0IDI0aCcsXHJcblx0XHRcdFx0bGFzdDdkOiAnTGFzdCA3ZCcsXHJcblx0XHRcdFx0bGFzdDMwZDogJ0xhc3QgMzBkJyxcclxuXHRcdFx0XHRsYXN0OTBkOiAnTGFzdCA5MGQnLFxyXG5cdFx0XHRcdGxhc3QzNjVkOiAnTGFzdCAzNjVkJ1xyXG5cdFx0XHR9O1xyXG5cdFx0XHRmb3IgKGNvbnN0IFt2YWx1ZSwgbGFiZWxdIG9mIE9iamVjdC5lbnRyaWVzKHJhbmdlT3B0aW9ucykpIHtcclxuXHRcdFx0XHRjb25zdCBvcHRpb24gPSByYW5nZVNlbGVjdC5jcmVhdGVFbCgnb3B0aW9uJywgeyB2YWx1ZSwgdGV4dDogbGFiZWwgfSk7XHJcblx0XHRcdFx0aWYgKHZhbHVlID09PSBlbnRyeS5yYW5nZSkgb3B0aW9uLnNlbGVjdGVkID0gdHJ1ZTtcclxuXHRcdFx0fVxyXG5cdFx0XHRyYW5nZVNlbGVjdC5hZGRFdmVudExpc3RlbmVyKCdjaGFuZ2UnLCBhc3luYyAoKSA9PiB7XHJcblx0XHRcdFx0ZW50cnkucmFuZ2UgPSByYW5nZVNlbGVjdC52YWx1ZSBhcyBhbnk7XHJcblx0XHRcdFx0YXdhaXQgdGhpcy5wbHVnaW4uc2F2ZVNldHRpbmdzKCk7XHJcblx0XHRcdH0pO1xyXG5cdFx0XHRcclxuXHRcdFx0Ly8gRGlzcGxheSBUeXBlIGRyb3Bkb3duXHJcblx0XHRcdGNvbnN0IGRpc3BsYXlGaWVsZCA9IGVudHJ5Um93LmNyZWF0ZURpdigpO1xyXG5cdFx0XHRkaXNwbGF5RmllbGQuY3JlYXRlRWwoJ2xhYmVsJywgeyB0ZXh0OiAnRGlzcGxheSBUeXBlJyB9KTtcclxuXHRcdFx0Y29uc3QgZGlzcGxheVNlbGVjdCA9IGRpc3BsYXlGaWVsZC5jcmVhdGVFbCgnc2VsZWN0Jyk7XHJcblx0XHRcdGNvbnN0IGRpc3BsYXlPcHRpb25zID0ge1xyXG5cdFx0XHRcdHRvdGFsOiAnVG90YWwnLFxyXG5cdFx0XHRcdGFjdGl2ZUF2ZXJhZ2U6ICdBY3RpdmUgQXZlcmFnZScsXHJcblx0XHRcdFx0cGFjZTogJ1BhY2UnLFxyXG5cdFx0XHRcdG5vdGU6ICdOb3RlJyxcclxuXHRcdFx0XHR2YXVsdDogJ1ZhdWx0J1xyXG5cdFx0XHR9O1xyXG5cdFx0XHRmb3IgKGNvbnN0IFt2YWx1ZSwgbGFiZWxdIG9mIE9iamVjdC5lbnRyaWVzKGRpc3BsYXlPcHRpb25zKSkge1xyXG5cdFx0XHRcdGNvbnN0IG9wdGlvbiA9IGRpc3BsYXlTZWxlY3QuY3JlYXRlRWwoJ29wdGlvbicsIHsgdmFsdWUsIHRleHQ6IGxhYmVsIH0pO1xyXG5cdFx0XHRcdGlmICh2YWx1ZSA9PT0gZW50cnkuZGlzcGxheVR5cGUpIG9wdGlvbi5zZWxlY3RlZCA9IHRydWU7XHJcblx0XHRcdH1cclxuXHRcdFx0ZGlzcGxheVNlbGVjdC5hZGRFdmVudExpc3RlbmVyKCdjaGFuZ2UnLCBhc3luYyAoKSA9PiB7XHJcblx0XHRcdFx0ZW50cnkuZGlzcGxheVR5cGUgPSBkaXNwbGF5U2VsZWN0LnZhbHVlIGFzIGFueTtcclxuXHRcdFx0XHRhd2FpdCB0aGlzLnBsdWdpbi5zYXZlU2V0dGluZ3MoKTtcclxuXHRcdFx0XHR0aGlzLmRpc3BsYXkoKTtcclxuXHRcdFx0fSk7XHJcblx0XHRcdFxyXG5cdFx0XHQvLyBBdmVyYWdlIEludGVydmFsIChvbmx5IGZvciBhY3RpdmVBdmVyYWdlKVxyXG5cdFx0XHRjb25zdCBpbnRlcnZhbEZpZWxkID0gZW50cnlSb3cuY3JlYXRlRGl2KCk7XHJcblx0XHRcdGlmIChlbnRyeS5kaXNwbGF5VHlwZSA9PT0gJ2FjdGl2ZUF2ZXJhZ2UnKSB7XHJcblx0XHRcdFx0aW50ZXJ2YWxGaWVsZC5jcmVhdGVFbCgnbGFiZWwnLCB7IHRleHQ6ICdJbnRlcnZhbCcgfSk7XHJcblx0XHRcdFx0Y29uc3QgaW50ZXJ2YWxTZWxlY3QgPSBpbnRlcnZhbEZpZWxkLmNyZWF0ZUVsKCdzZWxlY3QnKTtcclxuXHRcdFx0XHRjb25zdCBpbnRlcnZhbE9wdGlvbnMgPSB7XHJcblx0XHRcdFx0XHRzZXNzaW9uOiAnU2Vzc2lvbicsXHJcblx0XHRcdFx0XHRtaW51dGU6ICdNaW51dGUnLFxyXG5cdFx0XHRcdFx0aG91cjogJ0hvdXInLFxyXG5cdFx0XHRcdFx0ZGF5OiAnRGF5JyxcclxuXHRcdFx0XHRcdHdlZWs6ICdXZWVrJyxcclxuXHRcdFx0XHRcdG1vbnRoOiAnTW9udGgnLFxyXG5cdFx0XHRcdFx0eWVhcjogJ1llYXInXHJcblx0XHRcdFx0fTtcclxuXHRcdFx0XHRmb3IgKGNvbnN0IFt2YWx1ZSwgbGFiZWxdIG9mIE9iamVjdC5lbnRyaWVzKGludGVydmFsT3B0aW9ucykpIHtcclxuXHRcdFx0XHRcdGNvbnN0IG9wdGlvbiA9IGludGVydmFsU2VsZWN0LmNyZWF0ZUVsKCdvcHRpb24nLCB7IHZhbHVlLCB0ZXh0OiBsYWJlbCB9KTtcclxuXHRcdFx0XHRcdGlmICh2YWx1ZSA9PT0gKGVudHJ5LmF2ZXJhZ2VJbnRlcnZhbCB8fCAnZGF5JykpIG9wdGlvbi5zZWxlY3RlZCA9IHRydWU7XHJcblx0XHRcdFx0fVxyXG5cdFx0XHRcdGludGVydmFsU2VsZWN0LmFkZEV2ZW50TGlzdGVuZXIoJ2NoYW5nZScsIGFzeW5jICgpID0+IHtcclxuXHRcdFx0XHRcdGVudHJ5LmF2ZXJhZ2VJbnRlcnZhbCA9IGludGVydmFsU2VsZWN0LnZhbHVlIGFzIGFueTtcclxuXHRcdFx0XHRcdGF3YWl0IHRoaXMucGx1Z2luLnNhdmVTZXR0aW5ncygpO1xyXG5cdFx0XHRcdH0pO1xyXG5cdFx0XHR9XHJcblx0XHRcdFxyXG5cdFx0XHQvLyBEZWxldGUgYnV0dG9uXHJcblx0XHRcdGNvbnN0IGRlbGV0ZUJ0biA9IGVudHJ5Um93LmNyZWF0ZUVsKCdidXR0b24nLCB7IFxyXG5cdFx0XHRcdHRleHQ6ICdcdTAwRDcnLFxyXG5cdFx0XHRcdGNsczogJ2RlbGV0ZS1idG4nXHJcblx0XHRcdH0pO1xyXG5cdFx0XHRkZWxldGVCdG4uYWRkRXZlbnRMaXN0ZW5lcignY2xpY2snLCBhc3luYyAoKSA9PiB7XHJcblx0XHRcdFx0dGhpcy5wbHVnaW4uc2V0dGluZ3Muc3RhdHVzQmFyRW50cmllcyA9IHRoaXMucGx1Z2luLnNldHRpbmdzLnN0YXR1c0JhckVudHJpZXMuZmlsdGVyKGUgPT4gZS5pZCAhPT0gZW50cnkuaWQpO1xyXG5cdFx0XHRcdGF3YWl0IHRoaXMucGx1Z2luLnNhdmVTZXR0aW5ncygpO1xyXG5cdFx0XHRcdHRoaXMuZGlzcGxheSgpO1xyXG5cdFx0XHR9KTtcclxuXHRcdH1cclxuXHR9XHJcbn0iXSwKICAibWFwcGluZ3MiOiAiOzs7Ozs7Ozs7Ozs7Ozs7Ozs7OztBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQSxzQkFBcUY7QUFHckYsU0FBUyxlQUF1QjtBQUMvQixTQUFPLHVDQUF1QyxRQUFRLFNBQVMsU0FBUyxHQUFHO0FBQzFFLFVBQU0sSUFBSSxLQUFLLE9BQU8sSUFBSSxLQUFLO0FBQy9CLFVBQU0sSUFBSSxNQUFNLE1BQU0sSUFBSyxJQUFJLElBQU07QUFDckMsV0FBTyxFQUFFLFNBQVMsRUFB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
