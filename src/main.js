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
    this.registerEvent(
      this.app.workspace.on("editor-change", (editor, view) => {
        this.handleEditorChange(editor, view);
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
    if (this.tooltipElement) {
      this.tooltipElement.remove();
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
				padding-top: 0.5rem;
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
  getDateString(date) {
    return date.toISOString().split("T")[0];
  }
  setupStatusBar() {
    this.statusBarElements.forEach((el) => el.remove());
    this.statusBarElements.clear();
    if (this.activeIndicator) this.activeIndicator.remove();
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
  computeValue(entry) {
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
      `Range: ${entry.range}`,
      `Display: ${entry.displayType}`
    ];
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
      const entryDiv = container.createDiv("status-bar-entry");
      new import_obsidian.Setting(entryDiv).setName("Title").addText((text) => text.setValue(entry.title).onChange(async (value) => {
        entry.title = value;
        await this.plugin.saveSettings();
      }));
      new import_obsidian.Setting(entryDiv).setName("Range").addDropdown((dropdown) => dropdown.addOptions({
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
      }).setValue(entry.range).onChange(async (value) => {
        entry.range = value;
        await this.plugin.saveSettings();
      }));
      new import_obsidian.Setting(entryDiv).setName("Display Type").addDropdown((dropdown) => dropdown.addOptions({
        total: "Total",
        activeAverage: "Active Average",
        pace: "Pace"
      }).setValue(entry.displayType).onChange(async (value) => {
        entry.displayType = value;
        await this.plugin.saveSettings();
        this.display();
      }));
      if (entry.displayType === "activeAverage") {
        new import_obsidian.Setting(entryDiv).setName("Average Interval").addDropdown((dropdown) => dropdown.addOptions({
          session: "Session",
          minute: "Minute",
          hour: "Hour",
          day: "Day",
          week: "Week",
          month: "Month",
          year: "Year"
        }).setValue(entry.averageInterval || "day").onChange(async (value) => {
          entry.averageInterval = value;
          await this.plugin.saveSettings();
        }));
      }
      new import_obsidian.Setting(entryDiv).addButton((button) => button.setButtonText("Delete").setWarning().onClick(async () => {
        this.plugin.settings.statusBarEntries = this.plugin.settings.statusBarEntries.filter((e) => e.id !== entry.id);
        await this.plugin.saveSettings();
        this.display();
      }));
      entryDiv.createEl("hr");
    }
  }
};
//# sourceMappingURL=data:application/json;base64,ewogICJ2ZXJzaW9uIjogMywKICAic291cmNlcyI6IFsibWFpbi50cyJdLAogICJzb3VyY2VzQ29udGVudCI6IFsiaW1wb3J0IHsgQXBwLCBQbHVnaW4sIFBsdWdpblNldHRpbmdUYWIsIFNldHRpbmcsIE5vdGljZSwgRWRpdG9yLCBNYXJrZG93blZpZXcgfSBmcm9tICdvYnNpZGlhbic7XHJcblxyXG4vLyBTaW1wbGUgVVVJRCBnZW5lcmF0b3IgLSBubyBleHRlcm5hbCBkZXBlbmRlbmNpZXMgbmVlZGVkXHJcbmZ1bmN0aW9uIGdlbmVyYXRlVVVJRCgpOiBzdHJpbmcge1xyXG5cdHJldHVybiAneHh4eHh4eHgteHh4eC00eHh4LXl4eHgteHh4eHh4eHh4eHh4Jy5yZXBsYWNlKC9beHldL2csIGZ1bmN0aW9uKGMpIHtcclxuXHRcdGNvbnN0IHIgPSBNYXRoLnJhbmRvbSgpICogMTYgfCAwO1xyXG5cdFx0Y29uc3QgdiA9IGMgPT09ICd4JyA/IHIgOiAociAmIDB4MyB8IDB4OCk7XHJcblx0XHRyZXR1cm4gdi50b1N0cmluZygxNik7XHJcblx0fSk7XHJcbn1cclxuXHJcbi8vIEludGVyZmFjZXNcclxuaW50ZXJmYWNlIFN0YXR1c0JhckVudHJ5IHtcclxuXHRpZDogc3RyaW5nO1xyXG5cdHRpdGxlOiBzdHJpbmc7XHJcblx0aWNvbj86IHN0cmluZztcclxuXHR0eXBlOiAnY291bnQnO1xyXG5cdHJhbmdlOiAnc2Vzc2lvbicgfCAnaG91cicgfCAnZGF5JyB8ICd3ZWVrJyB8ICdtb250aCcgfCAncXVhcnRlcicgfCAneWVhcicgfCAndG90YWwnIHwgJ2xhc3QyNGgnIHwgJ2xhc3Q3ZCcgfCAnbGFzdDMwZCcgfCAnbGFzdDkwZCcgfCAnbGFzdDM2NWQnO1xyXG5cdGRpc3BsYXlUeXBlOiAnYWN0aXZlQXZlcmFnZScgfCAndG90YWwnIHwgJ3BhY2UnO1xyXG5cdGF2ZXJhZ2VJbnRlcnZhbD86ICdzZXNzaW9uJyB8ICdtaW51dGUnIHwgJ2hvdXInIHwgJ2RheScgfCAnd2VlaycgfCAnbW9udGgnIHwgJ3llYXInO1xyXG5cdG9yZGVyOiBudW1iZXI7XHJcbn1cclxuXHJcbmludGVyZmFjZSBQbHVnaW5TZXR0aW5ncyB7XHJcblx0c3RhdHVzQmFyRW50cmllczogU3RhdHVzQmFyRW50cnlbXTtcclxuXHRmb250U2l6ZTogbnVtYmVyO1xyXG5cdGZvbnRDb2xvcjogc3RyaW5nO1xyXG5cdGJhY2tncm91bmRDb2xvcjogc3RyaW5nO1xyXG5cdHNob3dBY3RpdmVJbmRpY2F0b3I6IGJvb2xlYW47XHJcbn1cclxuXHJcbmludGVyZmFjZSBTZXNzaW9uRGF0YSB7XHJcblx0c2NoZW1hVmVyc2lvbjogbnVtYmVyO1xyXG5cdHNlc3Npb246IHN0cmluZztcclxuXHRzdGFydDogc3RyaW5nO1xyXG5cdHR5cGU6IHN0cmluZztcclxuXHRtZXRyaWNzOiB7XHJcblx0XHR3b3JkQ291bnQ6IG51bWJlcjtcclxuXHRcdGR1cmF0aW9uOiBudW1iZXI7XHJcblx0fTtcclxufVxyXG5cclxuaW50ZXJmYWNlIERhdGFiYXNlU2NoZW1hIHtcclxuXHRbZGF0ZTogc3RyaW5nXTogU2Vzc2lvbkRhdGFbXTtcclxufVxyXG5cclxuY29uc3QgREVGQVVMVF9TRVRUSU5HUzogUGx1Z2luU2V0dGluZ3MgPSB7XHJcblx0c3RhdHVzQmFyRW50cmllczogW10sXHJcblx0Zm9udFNpemU6IDE0LFxyXG5cdGZvbnRDb2xvcjogJyNkY2RkZGUnLFxyXG5cdGJhY2tncm91bmRDb2xvcjogJ3RyYW5zcGFyZW50JyxcclxuXHRzaG93QWN0aXZlSW5kaWNhdG9yOiB0cnVlXHJcbn07XHJcblxyXG5leHBvcnQgZGVmYXVsdCBjbGFzcyBFZmZvcnRDb3VudGVyUGx1Z2luIGV4dGVuZHMgUGx1Z2luIHtcclxuXHRzZXR0aW5nczogUGx1Z2luU2V0dGluZ3M7XHJcblx0ZGF0YWJhc2U6IERhdGFiYXNlU2NoZW1hID0ge307XHJcblx0Y3VycmVudFNlc3Npb246IHN0cmluZztcclxuXHRzZXNzaW9uU3RhcnRUaW1lOiBudW1iZXI7XHJcblx0bWVtb3J5V29yZENvdW50OiBudW1iZXIgPSAwO1xyXG5cdGxhc3RGbHVzaFRpbWU6IG51bWJlcjtcclxuXHRmbHVzaEludGVydmFsOiBudW1iZXI7XHJcblx0bWlkbmlnaHRDaGVja0ludGVydmFsOiBudW1iZXI7XHJcblx0c3RhdHVzQmFyRWxlbWVudHM6IE1hcDxzdHJpbmcsIEhUTUxFbGVtZW50PiA9IG5ldyBNYXAoKTtcclxuXHRhY3RpdmVJbmRpY2F0b3I6IEhUTUxFbGVtZW50IHwgbnVsbCA9IG51bGw7XHJcblx0bGFzdEZsdXNoU3VjY2VzczogYm9vbGVhbiA9IHRydWU7XHJcblx0Y29tcHV0ZWRDYWNoZTogTWFwPHN0cmluZywgeyB2YWx1ZTogbnVtYmVyOyB0aW1lc3RhbXA6IG51bWJlciB9PiA9IG5ldyBNYXAoKTtcclxuXHRsYXN0Q29udGVudE1hcDogTWFwPHN0cmluZywgc3RyaW5nPiA9IG5ldyBNYXAoKTtcclxuXHR0b29sdGlwRWxlbWVudDogSFRNTEVsZW1lbnQgfCBudWxsID0gbnVsbDtcclxuXHJcblx0YXN5bmMgb25sb2FkKCkge1xyXG5cdFx0Ly8gSW5qZWN0IENTUyBzdHlsZXNcclxuXHRcdHRoaXMuaW5qZWN0U3R5bGVzKCk7XHJcblx0XHRcclxuXHRcdC8vIENyZWF0ZSB0b29sdGlwIGVsZW1lbnRcclxuXHRcdHRoaXMuY3JlYXRlVG9vbHRpcEVsZW1lbnQoKTtcclxuXHRcdFxyXG5cdFx0YXdhaXQgdGhpcy5sb2FkU2V0dGluZ3MoKTtcclxuXHRcdGF3YWl0IHRoaXMubG9hZERhdGFiYXNlKCk7XHJcblxyXG5cdFx0Ly8gSW5pdGlhbGl6ZSBzZXNzaW9uXHJcblx0XHR0aGlzLmN1cnJlbnRTZXNzaW9uID0gZ2VuZXJhdGVVVUlEKCk7XHJcblx0XHR0aGlzLnNlc3Npb25TdGFydFRpbWUgPSBEYXRlLm5vdygpO1xyXG5cdFx0dGhpcy5sYXN0Rmx1c2hUaW1lID0gRGF0ZS5ub3coKTtcclxuXHJcblx0XHQvLyBTZXR1cCBzdGF0dXMgYmFyXHJcblx0XHR0aGlzLnNldHVwU3RhdHVzQmFyKCk7XHJcblxyXG5cdFx0Ly8gUmVnaXN0ZXIgZWRpdG9yIGNoYW5nZSBoYW5kbGVyXHJcblx0XHR0aGlzLnJlZ2lzdGVyRXZlbnQoXHJcblx0XHRcdHRoaXMuYXBwLndvcmtzcGFjZS5vbignZWRpdG9yLWNoYW5nZScsIChlZGl0b3I6IEVkaXRvciwgdmlldzogTWFya2Rvd25WaWV3KSA9PiB7XHJcblx0XHRcdFx0dGhpcy5oYW5kbGVFZGl0b3JDaGFuZ2UoZWRpdG9yLCB2aWV3KTtcclxuXHRcdFx0fSlcclxuXHRcdCk7XHJcblxyXG5cdFx0Ly8gUGVyaW9kaWMgZmx1c2ggZXZlcnkgNSBtaW51dGVzXHJcblx0XHR0aGlzLmZsdXNoSW50ZXJ2YWwgPSB3aW5kb3cuc2V0SW50ZXJ2YWwoKCkgPT4ge1xyXG5cdFx0XHR0aGlzLmZsdXNoVG9EYXRhYmFzZSgpO1xyXG5cdFx0fSwgNSAqIDYwICogMTAwMCk7XHJcblxyXG5cdFx0Ly8gQ2hlY2sgZm9yIG1pZG5pZ2h0IGV2ZXJ5IG1pbnV0ZVxyXG5cdFx0dGhpcy5taWRuaWdodENoZWNrSW50ZXJ2YWwgPSB3aW5kb3cuc2V0SW50ZXJ2YWwoKCkgPT4ge1xyXG5cdFx0XHR0aGlzLmNoZWNrTWlkbmlnaHQoKTtcclxuXHRcdH0sIDYwICogMTAwMCk7XHJcblxyXG5cdFx0Ly8gQWRkIHNldHRpbmdzIHRhYlxyXG5cdFx0dGhpcy5hZGRTZXR0aW5nVGFiKG5ldyBFZmZvcnRDb3VudGVyU2V0dGluZ1RhYih0aGlzLmFwcCwgdGhpcykpO1xyXG5cclxuXHRcdC8vIEZsdXNoIG9uIHVubG9hZFxyXG5cdFx0dGhpcy5yZWdpc3RlcigoKSA9PiB7XHJcblx0XHRcdHRoaXMuZmx1c2hUb0RhdGFiYXNlKCk7XHJcblx0XHR9KTtcclxuXHR9XHJcblxyXG5cdG9udW5sb2FkKCkge1xyXG5cdFx0Y2xlYXJJbnRlcnZhbCh0aGlzLmZsdXNoSW50ZXJ2YWwpO1xyXG5cdFx0Y2xlYXJJbnRlcnZhbCh0aGlzLm1pZG5pZ2h0Q2hlY2tJbnRlcnZhbCk7XHJcblx0XHR0aGlzLmZsdXNoVG9EYXRhYmFzZSgpO1xyXG5cdFx0XHJcblx0XHQvLyBSZW1vdmUgdG9vbHRpcCBlbGVtZW50XHJcblx0XHRpZiAodGhpcy50b29sdGlwRWxlbWVudCkge1xyXG5cdFx0XHR0aGlzLnRvb2x0aXBFbGVtZW50LnJlbW92ZSgpO1xyXG5cdFx0fVxyXG5cdH1cclxuXHJcblx0Y3JlYXRlVG9vbHRpcEVsZW1lbnQoKSB7XHJcblx0XHR0aGlzLnRvb2x0aXBFbGVtZW50ID0gZG9jdW1lbnQuY3JlYXRlRWxlbWVudCgnZGl2Jyk7XHJcblx0XHR0aGlzLnRvb2x0aXBFbGVtZW50LmNsYXNzTmFtZSA9ICdlZmZvcnQtY291bnRlci10b29sdGlwJztcclxuXHRcdGRvY3VtZW50LmJvZHkuYXBwZW5kQ2hpbGQodGhpcy50b29sdGlwRWxlbWVudCk7XHJcblx0fVxyXG5cclxuXHRzaG93VG9vbHRpcChlbGVtZW50OiBIVE1MRWxlbWVudCwgY29udGVudDogc3RyaW5nLCBldmVudDogTW91c2VFdmVudCkge1xyXG5cdFx0aWYgKCF0aGlzLnRvb2x0aXBFbGVtZW50KSByZXR1cm47XHJcblx0XHRcclxuXHRcdHRoaXMudG9vbHRpcEVsZW1lbnQudGV4dENvbnRlbnQgPSBjb250ZW50O1xyXG5cdFx0dGhpcy50b29sdGlwRWxlbWVudC5jbGFzc0xpc3QuYWRkKCdzaG93Jyk7XHJcblx0XHRcclxuXHRcdC8vIFBvc2l0aW9uIHRvb2x0aXAgYWJvdmUgdGhlIGVsZW1lbnRcclxuXHRcdGNvbnN0IHJlY3QgPSBlbGVtZW50LmdldEJvdW5kaW5nQ2xpZW50UmVjdCgpO1xyXG5cdFx0Y29uc3QgdG9vbHRpcFJlY3QgPSB0aGlzLnRvb2x0aXBFbGVtZW50LmdldEJvdW5kaW5nQ2xpZW50UmVjdCgpO1xyXG5cdFx0XHJcblx0XHQvLyBDZW50ZXIgaG9yaXpvbnRhbGx5IG9uIHRoZSBlbGVtZW50XHJcblx0XHRsZXQgbGVmdCA9IHJlY3QubGVmdCArIChyZWN0LndpZHRoIC8gMikgLSAodG9vbHRpcFJlY3Qud2lkdGggLyAyKTtcclxuXHRcdFxyXG5cdFx0Ly8gUG9zaXRpb24gYWJvdmUgdGhlIGVsZW1lbnQgd2l0aCBzb21lIHNwYWNpbmdcclxuXHRcdGxldCB0b3AgPSByZWN0LnRvcCAtIHRvb2x0aXBSZWN0LmhlaWdodCAtIDEwO1xyXG5cdFx0XHJcblx0XHQvLyBLZWVwIHRvb2x0aXAgd2l0aGluIHZpZXdwb3J0IGJvdW5kc1xyXG5cdFx0Y29uc3QgcGFkZGluZyA9IDEwO1xyXG5cdFx0aWYgKGxlZnQgPCBwYWRkaW5nKSBsZWZ0ID0gcGFkZGluZztcclxuXHRcdGlmIChsZWZ0ICsgdG9vbHRpcFJlY3Qud2lkdGggPiB3aW5kb3cuaW5uZXJXaWR0aCAtIHBhZGRpbmcpIHtcclxuXHRcdFx0bGVmdCA9IHdpbmRvdy5pbm5lcldpZHRoIC0gdG9vbHRpcFJlY3Qud2lkdGggLSBwYWRkaW5nO1xyXG5cdFx0fVxyXG5cdFx0XHJcblx0XHQvLyBJZiB0b29sdGlwIHdvdWxkIGdvIG9mZiB0b3Agb2Ygc2NyZWVuLCBzaG93IGJlbG93IGluc3RlYWRcclxuXHRcdGlmICh0b3AgPCBwYWRkaW5nKSB7XHJcblx0XHRcdHRvcCA9IHJlY3QuYm90dG9tICsgMTA7XHJcblx0XHRcdC8vIEZsaXAgdGhlIGFycm93IGJ5IGFkZGluZyBhIGNsYXNzXHJcblx0XHRcdHRoaXMudG9vbHRpcEVsZW1lbnQuc3R5bGUuc2V0UHJvcGVydHkoJy0tYXJyb3ctZmxpcCcsICcxJyk7XHJcblx0XHR9IGVsc2Uge1xyXG5cdFx0XHR0aGlzLnRvb2x0aXBFbGVtZW50LnN0eWxlLnJlbW92ZVByb3BlcnR5KCctLWFycm93LWZsaXAnKTtcclxuXHRcdH1cclxuXHRcdFxyXG5cdFx0dGhpcy50b29sdGlwRWxlbWVudC5zdHlsZS5sZWZ0ID0gYCR7bGVmdH1weGA7XHJcblx0XHR0aGlzLnRvb2x0aXBFbGVtZW50LnN0eWxlLnRvcCA9IGAke3RvcH1weGA7XHJcblx0fVxyXG5cclxuXHRoaWRlVG9vbHRpcCgpIHtcclxuXHRcdGlmICh0aGlzLnRvb2x0aXBFbGVtZW50KSB7XHJcblx0XHRcdHRoaXMudG9vbHRpcEVsZW1lbnQuY2xhc3NMaXN0LnJlbW92ZSgnc2hvdycpO1xyXG5cdFx0fVxyXG5cdH1cclxuXHJcblx0aW5qZWN0U3R5bGVzKCkge1xyXG5cdFx0Y29uc3Qgc3R5bGUgPSBkb2N1bWVudC5jcmVhdGVFbGVtZW50KCdzdHlsZScpO1xyXG5cdFx0c3R5bGUuaWQgPSAnZWZmb3J0LWNvdW50ZXItc3R5bGVzJztcclxuXHRcdHN0eWxlLnRleHRDb250ZW50ID0gYFxyXG5cdFx0XHQvKiBFZmZvcnQgQ291bnRlciBQbHVnaW4gU3R5bGVzICovXHJcblx0XHRcdFxyXG5cdFx0XHQuc3RhdHVzLWJhci1lbnRyaWVzIHtcclxuXHRcdFx0XHRkaXNwbGF5OiBmbGV4O1xyXG5cdFx0XHRcdGZsZXgtZGlyZWN0aW9uOiBjb2x1bW47XHJcblx0XHRcdFx0Z2FwOiAxcmVtO1xyXG5cdFx0XHRcdG1hcmdpbi10b3A6IDFyZW07XHJcblx0XHRcdH1cclxuXHRcdFx0XHJcblx0XHRcdC5zdGF0dXMtYmFyLWVudHJ5IHtcclxuXHRcdFx0XHRib3JkZXI6IDFweCBzb2xpZCB2YXIoLS1iYWNrZ3JvdW5kLW1vZGlmaWVyLWJvcmRlcik7XHJcblx0XHRcdFx0Ym9yZGVyLXJhZGl1czogNHB4O1xyXG5cdFx0XHRcdHBhZGRpbmc6IDFyZW07XHJcblx0XHRcdFx0YmFja2dyb3VuZC1jb2xvcjogdmFyKC0tYmFja2dyb3VuZC1zZWNvbmRhcnkpO1xyXG5cdFx0XHR9XHJcblx0XHRcdFxyXG5cdFx0XHQuc3RhdHVzLWJhci1lbnRyeSAuc2V0dGluZy1pdGVtIHtcclxuXHRcdFx0XHRib3JkZXItdG9wOiBub25lO1xyXG5cdFx0XHRcdHBhZGRpbmctdG9wOiAwLjVyZW07XHJcblx0XHRcdH1cclxuXHRcdFx0XHJcblx0XHRcdC5zdGF0dXMtYmFyLWVudHJ5IGhyIHtcclxuXHRcdFx0XHRtYXJnaW4tdG9wOiAxcmVtO1xyXG5cdFx0XHRcdGJvcmRlcjogbm9uZTtcclxuXHRcdFx0XHRib3JkZXItdG9wOiAxcHggc29saWQgdmFyKC0tYmFja2dyb3VuZC1tb2RpZmllci1ib3JkZXIpO1xyXG5cdFx0XHR9XHJcblx0XHRcdFxyXG5cdFx0XHQvKiBTdGF0dXMgYmFyIGl0ZW0gc3R5bGluZyAqL1xyXG5cdFx0XHQuc3RhdHVzLWJhci1pdGVtW2FyaWEtbGFiZWwqPVwiRmx1c2hlZFwiXSB7XHJcblx0XHRcdFx0Y3Vyc29yOiBoZWxwO1xyXG5cdFx0XHRcdHRyYW5zaXRpb246IG9wYWNpdHkgMC4ycztcclxuXHRcdFx0fVxyXG5cdFx0XHRcclxuXHRcdFx0LnN0YXR1cy1iYXItaXRlbVthcmlhLWxhYmVsKj1cIkZsdXNoZWRcIl06aG92ZXIge1xyXG5cdFx0XHRcdG9wYWNpdHk6IDAuODtcclxuXHRcdFx0fVxyXG5cdFx0XHRcclxuXHRcdFx0LyogQ3VzdG9tIHRvb2x0aXAgKi9cclxuXHRcdFx0LmVmZm9ydC1jb3VudGVyLXRvb2x0aXAge1xyXG5cdFx0XHRcdHBvc2l0aW9uOiBmaXhlZDtcclxuXHRcdFx0XHRiYWNrZ3JvdW5kLWNvbG9yOiB2YXIoLS1iYWNrZ3JvdW5kLXNlY29uZGFyeSk7XHJcblx0XHRcdFx0Ym9yZGVyOiAxcHggc29saWQgdmFyKC0tYmFja2dyb3VuZC1tb2RpZmllci1ib3JkZXIpO1xyXG5cdFx0XHRcdGJvcmRlci1yYWRpdXM6IDZweDtcclxuXHRcdFx0XHRwYWRkaW5nOiA4cHggMTJweDtcclxuXHRcdFx0XHRmb250LXNpemU6IDEycHg7XHJcblx0XHRcdFx0bGluZS1oZWlnaHQ6IDEuNTtcclxuXHRcdFx0XHR3aGl0ZS1zcGFjZTogcHJlLWxpbmU7XHJcblx0XHRcdFx0ei1pbmRleDogMTAwMDtcclxuXHRcdFx0XHRwb2ludGVyLWV2ZW50czogbm9uZTtcclxuXHRcdFx0XHRib3gtc2hhZG93OiAwIDJweCA4cHggcmdiYSgwLCAwLCAwLCAwLjE1KTtcclxuXHRcdFx0XHRvcGFjaXR5OiAwO1xyXG5cdFx0XHRcdHRyYW5zaXRpb246IG9wYWNpdHkgMC4ycztcclxuXHRcdFx0fVxyXG5cdFx0XHRcclxuXHRcdFx0LmVmZm9ydC1jb3VudGVyLXRvb2x0aXAuc2hvdyB7XHJcblx0XHRcdFx0b3BhY2l0eTogMTtcclxuXHRcdFx0fVxyXG5cdFx0XHRcclxuXHRcdFx0LmVmZm9ydC1jb3VudGVyLXRvb2x0aXA6OmFmdGVyIHtcclxuXHRcdFx0XHRjb250ZW50OiAnJztcclxuXHRcdFx0XHRwb3NpdGlvbjogYWJzb2x1dGU7XHJcblx0XHRcdFx0Ym90dG9tOiAtNnB4O1xyXG5cdFx0XHRcdGxlZnQ6IDUwJTtcclxuXHRcdFx0XHR0cmFuc2Zvcm06IHRyYW5zbGF0ZVgoLTUwJSk7XHJcblx0XHRcdFx0d2lkdGg6IDA7XHJcblx0XHRcdFx0aGVpZ2h0OiAwO1xyXG5cdFx0XHRcdGJvcmRlci1sZWZ0OiA2cHggc29saWQgdHJhbnNwYXJlbnQ7XHJcblx0XHRcdFx0Ym9yZGVyLXJpZ2h0OiA2cHggc29saWQgdHJhbnNwYXJlbnQ7XHJcblx0XHRcdFx0Ym9yZGVyLXRvcDogNnB4IHNvbGlkIHZhcigtLWJhY2tncm91bmQtc2Vjb25kYXJ5KTtcclxuXHRcdFx0fVxyXG5cdFx0XHRcclxuXHRcdFx0LmVmZm9ydC1jb3VudGVyLXRvb2x0aXA6OmJlZm9yZSB7XHJcblx0XHRcdFx0Y29udGVudDogJyc7XHJcblx0XHRcdFx0cG9zaXRpb246IGFic29sdXRlO1xyXG5cdFx0XHRcdGJvdHRvbTogLTdweDtcclxuXHRcdFx0XHRsZWZ0OiA1MCU7XHJcblx0XHRcdFx0dHJhbnNmb3JtOiB0cmFuc2xhdGVYKC01MCUpO1xyXG5cdFx0XHRcdHdpZHRoOiAwO1xyXG5cdFx0XHRcdGhlaWdodDogMDtcclxuXHRcdFx0XHRib3JkZXItbGVmdDogN3B4IHNvbGlkIHRyYW5zcGFyZW50O1xyXG5cdFx0XHRcdGJvcmRlci1yaWdodDogN3B4IHNvbGlkIHRyYW5zcGFyZW50O1xyXG5cdFx0XHRcdGJvcmRlci10b3A6IDdweCBzb2xpZCB2YXIoLS1iYWNrZ3JvdW5kLW1vZGlmaWVyLWJvcmRlcik7XHJcblx0XHRcdH1cclxuXHRcdFx0XHJcblx0XHRcdC8qIERyYWcgaGFuZGxlIHN0eWxpbmcgKGZvciBmdXR1cmUgZHJhZy1hbmQtZHJvcCBmZWF0dXJlKSAqL1xyXG5cdFx0XHQuZHJhZy1oYW5kbGUge1xyXG5cdFx0XHRcdGN1cnNvcjogZ3JhYjtcclxuXHRcdFx0XHRvcGFjaXR5OiAwLjU7XHJcblx0XHRcdFx0bWFyZ2luLXJpZ2h0OiAwLjVyZW07XHJcblx0XHRcdH1cclxuXHRcdFx0XHJcblx0XHRcdC5kcmFnLWhhbmRsZTpob3ZlciB7XHJcblx0XHRcdFx0b3BhY2l0eTogMTtcclxuXHRcdFx0fVxyXG5cdFx0XHRcclxuXHRcdFx0LmRyYWctaGFuZGxlOmFjdGl2ZSB7XHJcblx0XHRcdFx0Y3Vyc29yOiBncmFiYmluZztcclxuXHRcdFx0fVxyXG5cdFx0YDtcclxuXHRcdGRvY3VtZW50LmhlYWQuYXBwZW5kQ2hpbGQoc3R5bGUpO1xyXG5cdH1cclxuXHJcblx0aGFuZGxlRWRpdG9yQ2hhbmdlKGVkaXRvcjogRWRpdG9yLCB2aWV3OiBNYXJrZG93blZpZXcpIHtcclxuXHRcdGNvbnN0IGZpbGVQYXRoID0gdmlldy5maWxlPy5wYXRoIHx8ICd1bmtub3duJztcclxuXHRcdGNvbnN0IGNvbnRlbnQgPSBlZGl0b3IuZ2V0VmFsdWUoKTtcclxuXHRcdGNvbnN0IHdvcmRDb3VudCA9IHRoaXMuY291bnRXb3Jkcyhjb250ZW50KTtcclxuXHRcdFxyXG5cdFx0Ly8gR2V0IGxhc3QgY29udGVudCBmb3IgdGhpcyBmaWxlXHJcblx0XHRjb25zdCBsYXN0Q29udGVudCA9IHRoaXMubGFzdENvbnRlbnRNYXAuZ2V0KGZpbGVQYXRoKSB8fCAnJztcclxuXHRcdGNvbnN0IGxhc3RXb3JkQ291bnQgPSB0aGlzLmNvdW50V29yZHMobGFzdENvbnRlbnQpO1xyXG5cdFx0XHJcblx0XHQvLyBPbmx5IGNvdW50IHBvc2l0aXZlIGRpZmZzICh0eXBpbmcsIG5vdCBkZWxldGluZylcclxuXHRcdGlmICh3b3JkQ291bnQgPiBsYXN0V29yZENvdW50KSB7XHJcblx0XHRcdGNvbnN0IGRpZmYgPSB3b3JkQ291bnQgLSBsYXN0V29yZENvdW50O1xyXG5cdFx0XHR0aGlzLm1lbW9yeVdvcmRDb3VudCArPSBkaWZmO1xyXG5cdFx0XHR0aGlzLmludmFsaWRhdGVDYWNoZSgpO1xyXG5cdFx0XHR0aGlzLnVwZGF0ZVN0YXR1c0JhcigpO1xyXG5cdFx0fVxyXG5cdFx0XHJcblx0XHQvLyBTdG9yZSBjdXJyZW50IGNvbnRlbnQgZm9yIHRoaXMgZmlsZVxyXG5cdFx0dGhpcy5sYXN0Q29udGVudE1hcC5zZXQoZmlsZVBhdGgsIGNvbnRlbnQpO1xyXG5cdH1cclxuXHJcblx0Y291bnRXb3Jkcyh0ZXh0OiBzdHJpbmcpOiBudW1iZXIge1xyXG5cdFx0aWYgKCF0ZXh0IHx8IHRleHQudHJpbSgpLmxlbmd0aCA9PT0gMCkgcmV0dXJuIDA7XHJcblx0XHRyZXR1cm4gdGV4dC50cmltKCkuc3BsaXQoL1xccysvKS5maWx0ZXIod29yZCA9PiB3b3JkLmxlbmd0aCA+IDApLmxlbmd0aDtcclxuXHR9XHJcblxyXG5cdGFzeW5jIGxvYWREYXRhYmFzZSgpIHtcclxuXHRcdHRyeSB7XHJcblx0XHRcdGNvbnN0IGFkYXB0ZXIgPSB0aGlzLmFwcC52YXVsdC5hZGFwdGVyO1xyXG5cdFx0XHRjb25zdCBwYXRoID0gYCR7dGhpcy5tYW5pZmVzdC5kaXJ9L2RhdGFiYXNlLmpzb25gO1xyXG5cdFx0XHRcclxuXHRcdFx0aWYgKGF3YWl0IGFkYXB0ZXIuZXhpc3RzKHBhdGgpKSB7XHJcblx0XHRcdFx0Y29uc3QgZGF0YSA9IGF3YWl0IGFkYXB0ZXIucmVhZChwYXRoKTtcclxuXHRcdFx0XHR0aGlzLmRhdGFiYXNlID0gSlNPTi5wYXJzZShkYXRhKTtcclxuXHRcdFx0fSBlbHNlIHtcclxuXHRcdFx0XHR0aGlzLmRhdGFiYXNlID0ge307XHJcblx0XHRcdH1cclxuXHRcdH0gY2F0Y2ggKGVycm9yKSB7XHJcblx0XHRcdGNvbnNvbGUuZXJyb3IoJ0ZhaWxlZCB0byBsb2FkIGRhdGFiYXNlOicsIGVycm9yKTtcclxuXHRcdFx0bmV3IE5vdGljZSgnRmFpbGVkIHRvIGxvYWQgd29yZCBjb3VudCBkYXRhYmFzZScpO1xyXG5cdFx0fVxyXG5cdH1cclxuXHJcblx0YXN5bmMgZmx1c2hUb0RhdGFiYXNlKCkge1xyXG5cdFx0aWYgKHRoaXMubWVtb3J5V29yZENvdW50ID09PSAwKSByZXR1cm47XHJcblxyXG5cdFx0dHJ5IHtcclxuXHRcdFx0Y29uc3QgdG9kYXkgPSB0aGlzLmdldERhdGVTdHJpbmcobmV3IERhdGUoKSk7XHJcblx0XHRcdGNvbnN0IGR1cmF0aW9uID0gTWF0aC5mbG9vcigoRGF0ZS5ub3coKSAtIHRoaXMuc2Vzc2lvblN0YXJ0VGltZSkgLyAxMDAwKTtcclxuXHJcblx0XHRcdGlmICghdGhpcy5kYXRhYmFzZVt0b2RheV0pIHtcclxuXHRcdFx0XHR0aGlzLmRhdGFiYXNlW3RvZGF5XSA9IFtdO1xyXG5cdFx0XHR9XHJcblxyXG5cdFx0XHRjb25zdCBzZXNzaW9uRGF0YTogU2Vzc2lvbkRhdGEgPSB7XHJcblx0XHRcdFx0c2NoZW1hVmVyc2lvbjogMSxcclxuXHRcdFx0XHRzZXNzaW9uOiB0aGlzLmN1cnJlbnRTZXNzaW9uLFxyXG5cdFx0XHRcdHN0YXJ0OiBuZXcgRGF0ZSh0aGlzLnNlc3Npb25TdGFydFRpbWUpLnRvSVNPU3RyaW5nKCksXHJcblx0XHRcdFx0dHlwZTogJ2NvdW50JyxcclxuXHRcdFx0XHRtZXRyaWNzOiB7XHJcblx0XHRcdFx0XHR3b3JkQ291bnQ6IHRoaXMubWVtb3J5V29yZENvdW50LFxyXG5cdFx0XHRcdFx0ZHVyYXRpb246IGR1cmF0aW9uXHJcblx0XHRcdFx0fVxyXG5cdFx0XHR9O1xyXG5cclxuXHRcdFx0dGhpcy5kYXRhYmFzZVt0b2RheV0ucHVzaChzZXNzaW9uRGF0YSk7XHJcblxyXG5cdFx0XHRjb25zdCBhZGFwdGVyID0gdGhpcy5hcHAudmF1bHQuYWRhcHRlcjtcclxuXHRcdFx0Y29uc3QgcGF0aCA9IGAke3RoaXMubWFuaWZlc3QuZGlyfS9kYXRhYmFzZS5qc29uYDtcclxuXHRcdFx0YXdhaXQgYWRhcHRlci53cml0ZShwYXRoLCBKU09OLnN0cmluZ2lmeSh0aGlzLmRhdGFiYXNlLCBudWxsLCAyKSk7XHJcblxyXG5cdFx0XHR0aGlzLmxhc3RGbHVzaFN1Y2Nlc3MgPSB0cnVlO1xyXG5cdFx0XHR0aGlzLmxhc3RGbHVzaFRpbWUgPSBEYXRlLm5vdygpO1xyXG5cdFx0XHR0aGlzLm1lbW9yeVdvcmRDb3VudCA9IDA7XHJcblx0XHRcdFxyXG5cdFx0XHQvLyBTdGFydCBuZXcgc2Vzc2lvblxyXG5cdFx0XHR0aGlzLmN1cnJlbnRTZXNzaW9uID0gZ2VuZXJhdGVVVUlEKCk7XHJcblx0XHRcdHRoaXMuc2Vzc2lvblN0YXJ0VGltZSA9IERhdGUubm93KCk7XHJcblx0XHRcdFxyXG5cdFx0XHR0aGlzLmludmFsaWRhdGVDYWNoZSgpO1xyXG5cdFx0XHR0aGlzLnVwZGF0ZVN0YXR1c0JhcigpO1xyXG5cdFx0fSBjYXRjaCAoZXJyb3IpIHtcclxuXHRcdFx0Y29uc29sZS5lcnJvcignRmFpbGVkIHRvIGZsdXNoIHRvIGRhdGFiYXNlOicsIGVycm9yKTtcclxuXHRcdFx0dGhpcy5sYXN0Rmx1c2hTdWNjZXNzID0gZmFsc2U7XHJcblx0XHRcdHRoaXMudXBkYXRlQWN0aXZlSW5kaWNhdG9yKCk7XHJcblx0XHRcdG5ldyBOb3RpY2UoJ0ZhaWxlZCB0byBzYXZlIHdvcmQgY291bnQgZGF0YScpO1xyXG5cdFx0fVxyXG5cdH1cclxuXHJcblx0Y2hlY2tNaWRuaWdodCgpIHtcclxuXHRcdGNvbnN0IG5vdyA9IG5ldyBEYXRlKCk7XHJcblx0XHRjb25zdCBsYXN0Rmx1c2ggPSBuZXcgRGF0ZSh0aGlzLmxhc3RGbHVzaFRpbWUpO1xyXG5cdFx0XHJcblx0XHRpZiAobm93LmdldERhdGUoKSAhPT0gbGFzdEZsdXNoLmdldERhdGUoKSkge1xyXG5cdFx0XHR0aGlzLmZsdXNoVG9EYXRhYmFzZSgpO1xyXG5cdFx0fVxyXG5cdH1cclxuXHJcblx0aW52YWxpZGF0ZUNhY2hlKCkge1xyXG5cdFx0dGhpcy5jb21wdXRlZENhY2hlLmNsZWFyKCk7XHJcblx0fVxyXG5cclxuXHRnZXREYXRlU3RyaW5nKGRhdGU6IERhdGUpOiBzdHJpbmcge1xyXG5cdFx0cmV0dXJuIGRhdGUudG9JU09TdHJpbmcoKS5zcGxpdCgnVCcpWzBdO1xyXG5cdH1cclxuXHJcblx0c2V0dXBTdGF0dXNCYXIoKSB7XHJcblx0XHQvLyBDbGVhciBleGlzdGluZyBlbGVtZW50c1xyXG5cdFx0dGhpcy5zdGF0dXNCYXJFbGVtZW50cy5mb3JFYWNoKGVsID0+IGVsLnJlbW92ZSgpKTtcclxuXHRcdHRoaXMuc3RhdHVzQmFyRWxlbWVudHMuY2xlYXIoKTtcclxuXHRcdGlmICh0aGlzLmFjdGl2ZUluZGljYXRvcikgdGhpcy5hY3RpdmVJbmRpY2F0b3IucmVtb3ZlKCk7XHJcblxyXG5cdFx0Ly8gQWRkIGFjdGl2ZSBpbmRpY2F0b3JcclxuXHRcdGlmICh0aGlzLnNldHRpbmdzLnNob3dBY3RpdmVJbmRpY2F0b3IpIHtcclxuXHRcdFx0dGhpcy5hY3RpdmVJbmRpY2F0b3IgPSB0aGlzLmFkZFN0YXR1c0Jhckl0ZW0oKTtcclxuXHRcdFx0dGhpcy51cGRhdGVBY3RpdmVJbmRpY2F0b3IoKTtcclxuXHRcdH1cclxuXHJcblx0XHQvLyBBZGQgc3RhdHVzIGJhciBlbnRyaWVzXHJcblx0XHRjb25zdCBzb3J0ZWRFbnRyaWVzID0gWy4uLnRoaXMuc2V0dGluZ3Muc3RhdHVzQmFyRW50cmllc10uc29ydCgoYSwgYikgPT4gYS5vcmRlciAtIGIub3JkZXIpO1xyXG5cdFx0XHJcblx0XHRmb3IgKGNvbnN0IGVudHJ5IG9mIHNvcnRlZEVudHJpZXMpIHtcclxuXHRcdFx0Y29uc3QgZWxlbWVudCA9IHRoaXMuYWRkU3RhdHVzQmFySXRlbSgpO1xyXG5cdFx0XHR0aGlzLnN0YXR1c0JhckVsZW1lbnRzLnNldChlbnRyeS5pZCwgZWxlbWVudCk7XHJcblx0XHRcdHRoaXMudXBkYXRlU3RhdHVzQmFyRW50cnkoZW50cnksIGVsZW1lbnQpO1xyXG5cdFx0fVxyXG5cdH1cclxuXHJcblx0dXBkYXRlQWN0aXZlSW5kaWNhdG9yKCkge1xyXG5cdFx0aWYgKCF0aGlzLmFjdGl2ZUluZGljYXRvcikgcmV0dXJuO1xyXG5cclxuXHRcdGNvbnN0IGNvbG9yID0gdGhpcy5sYXN0Rmx1c2hTdWNjZXNzID8gJyNhNjhmZjcnIDogJyNmZjQ0NDQnO1xyXG5cdFx0Y29uc3QgZmx1c2hUaW1lID0gbmV3IERhdGUodGhpcy5sYXN0Rmx1c2hUaW1lKTtcclxuXHRcdGNvbnN0IGhvdXJzID0gU3RyaW5nKGZsdXNoVGltZS5nZXRIb3VycygpKS5wYWRTdGFydCgyLCAnMCcpO1xyXG5cdFx0Y29uc3QgbWludXRlcyA9IFN0cmluZyhmbHVzaFRpbWUuZ2V0TWludXRlcygpKS5wYWRTdGFydCgyLCAnMCcpO1xyXG5cclxuXHRcdHRoaXMuYWN0aXZlSW5kaWNhdG9yLnNldFRleHQoJ1x1MjVDRicpO1xyXG5cdFx0dGhpcy5hY3RpdmVJbmRpY2F0b3Iuc3R5bGUuY29sb3IgPSBjb2xvcjtcclxuXHRcdHRoaXMuYWN0aXZlSW5kaWNhdG9yLnN0eWxlLmZvbnRTaXplID0gYCR7dGhpcy5zZXR0aW5ncy5mb250U2l6ZX1weGA7XHJcblx0XHRcclxuXHRcdGNvbnN0IHRvb2x0aXBDb250ZW50ID0gYEZsdXNoZWQ6ICR7aG91cnN9OiR7bWludXRlc31gO1xyXG5cdFx0XHJcblx0XHQvLyBBZGQgaG92ZXIgbGlzdGVuZXJzIGZvciBjdXN0b20gdG9vbHRpcFxyXG5cdFx0dGhpcy5hY3RpdmVJbmRpY2F0b3IuYWRkRXZlbnRMaXN0ZW5lcignbW91c2VlbnRlcicsIChlKSA9PiB7XHJcblx0XHRcdHRoaXMuc2hvd1Rvb2x0aXAodGhpcy5hY3RpdmVJbmRpY2F0b3IhLCB0b29sdGlwQ29udGVudCwgZSBhcyBNb3VzZUV2ZW50KTtcclxuXHRcdH0pO1xyXG5cdFx0XHJcblx0XHR0aGlzLmFjdGl2ZUluZGljYXRvci5hZGRFdmVudExpc3RlbmVyKCdtb3VzZWxlYXZlJywgKCkgPT4ge1xyXG5cdFx0XHR0aGlzLmhpZGVUb29sdGlwKCk7XHJcblx0XHR9KTtcclxuXHR9XHJcblxyXG5cdHVwZGF0ZVN0YXR1c0JhcigpIHtcclxuXHRcdHRoaXMudXBkYXRlQWN0aXZlSW5kaWNhdG9yKCk7XHJcblx0XHRcclxuXHRcdGZvciAoY29uc3QgZW50cnkgb2YgdGhpcy5zZXR0aW5ncy5zdGF0dXNCYXJFbnRyaWVzKSB7XHJcblx0XHRcdGNvbnN0IGVsZW1lbnQgPSB0aGlzLnN0YXR1c0JhckVsZW1lbnRzLmdldChlbnRyeS5pZCk7XHJcblx0XHRcdGlmIChlbGVtZW50KSB7XHJcblx0XHRcdFx0dGhpcy51cGRhdGVTdGF0dXNCYXJFbnRyeShlbnRyeSwgZWxlbWVudCk7XHJcblx0XHRcdH1cclxuXHRcdH1cclxuXHR9XHJcblxyXG5cdHVwZGF0ZVN0YXR1c0JhckVudHJ5KGVudHJ5OiBTdGF0dXNCYXJFbnRyeSwgZWxlbWVudDogSFRNTEVsZW1lbnQpIHtcclxuXHRcdGNvbnN0IHZhbHVlID0gdGhpcy5jb21wdXRlVmFsdWUoZW50cnkpO1xyXG5cdFx0Y29uc3QgZm9ybWF0dGVkID0gdmFsdWUgPT09IG51bGwgPyAnbm9EYXRhJyA6IHRoaXMuZm9ybWF0TnVtYmVyKHZhbHVlKTtcclxuXHRcdFxyXG5cdFx0Y29uc3QgaWNvbiA9IGVudHJ5Lmljb24gPyBgJHtlbnRyeS5pY29ufSBgIDogJyc7XHJcblx0XHRlbGVtZW50LnNldFRleHQoYCR7aWNvbn0ke2VudHJ5LnRpdGxlfSAke2Zvcm1hdHRlZH1gKTtcclxuXHRcdFxyXG5cdFx0ZWxlbWVudC5zdHlsZS5mb250U2l6ZSA9IGAke3RoaXMuc2V0dGluZ3MuZm9udFNpemV9cHhgO1xyXG5cdFx0ZWxlbWVudC5zdHlsZS5jb2xvciA9IHRoaXMuc2V0dGluZ3MuZm9udENvbG9yO1xyXG5cdFx0ZWxlbWVudC5zdHlsZS5iYWNrZ3JvdW5kQ29sb3IgPSB0aGlzLnNldHRpbmdzLmJhY2tncm91bmRDb2xvcjtcclxuXHJcblx0XHQvLyBBZGQgY3VzdG9tIHRvb2x0aXBcclxuXHRcdGNvbnN0IHRvb2x0aXBDb250ZW50ID0gdGhpcy5nZW5lcmF0ZVRvb2x0aXAoZW50cnksIHZhbHVlKTtcclxuXHRcdFxyXG5cdFx0Ly8gUmVtb3ZlIG9sZCBsaXN0ZW5lcnMgYnkgY2xvbmluZ1xyXG5cdFx0Y29uc3QgbmV3RWxlbWVudCA9IGVsZW1lbnQuY2xvbmVOb2RlKHRydWUpIGFzIEhUTUxFbGVtZW50O1xyXG5cdFx0ZWxlbWVudC5wYXJlbnROb2RlPy5yZXBsYWNlQ2hpbGQobmV3RWxlbWVudCwgZWxlbWVudCk7XHJcblx0XHR0aGlzLnN0YXR1c0JhckVsZW1lbnRzLnNldChlbnRyeS5pZCwgbmV3RWxlbWVudCk7XHJcblx0XHRcclxuXHRcdG5ld0VsZW1lbnQuYWRkRXZlbnRMaXN0ZW5lcignbW91c2VlbnRlcicsIChlKSA9PiB7XHJcblx0XHRcdHRoaXMuc2hvd1Rvb2x0aXAobmV3RWxlbWVudCwgdG9vbHRpcENvbnRlbnQsIGUgYXMgTW91c2VFdmVudCk7XHJcblx0XHR9KTtcclxuXHRcdFxyXG5cdFx0bmV3RWxlbWVudC5hZGRFdmVudExpc3RlbmVyKCdtb3VzZWxlYXZlJywgKCkgPT4ge1xyXG5cdFx0XHR0aGlzLmhpZGVUb29sdGlwKCk7XHJcblx0XHR9KTtcclxuXHR9XHJcblxyXG5cdGNvbXB1dGVWYWx1ZShlbnRyeTogU3RhdHVzQmFyRW50cnkpOiBudW1iZXIgfCBudWxsIHtcclxuXHRcdGNvbnN0IGNhY2hlS2V5ID0gYCR7ZW50cnkuaWR9LSR7dGhpcy5tZW1vcnlXb3JkQ291bnR9LSR7dGhpcy5sYXN0Rmx1c2hUaW1lfWA7XHJcblx0XHRjb25zdCBjYWNoZWQgPSB0aGlzLmNvbXB1dGVkQ2FjaGUuZ2V0KGNhY2hlS2V5KTtcclxuXHRcdFxyXG5cdFx0aWYgKGNhY2hlZCAmJiBEYXRlLm5vdygpIC0gY2FjaGVkLnRpbWVzdGFtcCA8IDEwMDApIHtcclxuXHRcdFx0cmV0dXJuIGNhY2hlZC52YWx1ZTtcclxuXHRcdH1cclxuXHJcblx0XHRjb25zdCB7IHN0YXJ0RGF0ZSwgZW5kRGF0ZSB9ID0gdGhpcy5nZXREYXRlUmFuZ2UoZW50cnkucmFuZ2UpO1xyXG5cdFx0Y29uc3QgZGF0YSA9IHRoaXMuZ2V0RGF0YUluUmFuZ2Uoc3RhcnREYXRlLCBlbmREYXRlKTtcclxuXHJcblx0XHRpZiAoZGF0YS5sZW5ndGggPT09IDAgJiYgdGhpcy5tZW1vcnlXb3JkQ291bnQgPT09IDApIHtcclxuXHRcdFx0cmV0dXJuIG51bGw7XHJcblx0XHR9XHJcblxyXG5cdFx0bGV0IHJlc3VsdDogbnVtYmVyO1xyXG5cclxuXHRcdHN3aXRjaCAoZW50cnkuZGlzcGxheVR5cGUpIHtcclxuXHRcdFx0Y2FzZSAndG90YWwnOlxyXG5cdFx0XHRcdHJlc3VsdCA9IGRhdGEucmVkdWNlKChzdW0sIHNlc3Npb24pID0+IHN1bSArIHNlc3Npb24ubWV0cmljcy53b3JkQ291bnQsIDApICsgdGhpcy5tZW1vcnlXb3JkQ291bnQ7XHJcblx0XHRcdFx0YnJlYWs7XHJcblx0XHRcdGNhc2UgJ2FjdGl2ZUF2ZXJhZ2UnOlxyXG5cdFx0XHRcdHJlc3VsdCA9IHRoaXMuY29tcHV0ZUFjdGl2ZUF2ZXJhZ2UoZGF0YSwgZW50cnkpO1xyXG5cdFx0XHRcdGJyZWFrO1xyXG5cdFx0XHRjYXNlICdwYWNlJzpcclxuXHRcdFx0XHRyZXN1bHQgPSB0aGlzLmNvbXB1dGVQYWNlKGRhdGEsIGVudHJ5KTtcclxuXHRcdFx0XHRicmVhaztcclxuXHRcdFx0ZGVmYXVsdDpcclxuXHRcdFx0XHRyZXN1bHQgPSAwO1xyXG5cdFx0fVxyXG5cclxuXHRcdHRoaXMuY29tcHV0ZWRDYWNoZS5zZXQoY2FjaGVLZXksIHsgdmFsdWU6IHJlc3VsdCwgdGltZXN0YW1wOiBEYXRlLm5vdygpIH0pO1xyXG5cdFx0cmV0dXJuIHJlc3VsdDtcclxuXHR9XHJcblxyXG5cdGNvbXB1dGVBY3RpdmVBdmVyYWdlKGRhdGE6IFNlc3Npb25EYXRhW10sIGVudHJ5OiBTdGF0dXNCYXJFbnRyeSk6IG51bWJlciB7XHJcblx0XHRjb25zdCB0b3RhbFdvcmRzID0gZGF0YS5yZWR1Y2UoKHN1bSwgcykgPT4gc3VtICsgcy5tZXRyaWNzLndvcmRDb3VudCwgMCkgKyB0aGlzLm1lbW9yeVdvcmRDb3VudDtcclxuXHRcdGNvbnN0IGludGVydmFsID0gZW50cnkuYXZlcmFnZUludGVydmFsIHx8ICdkYXknO1xyXG5cdFx0XHJcblx0XHQvLyBDb3VudCBhY3RpdmUgaW50ZXJ2YWxzXHJcblx0XHRjb25zdCBhY3RpdmVJbnRlcnZhbHMgPSBuZXcgU2V0PHN0cmluZz4oKTtcclxuXHRcdFxyXG5cdFx0Zm9yIChjb25zdCBzZXNzaW9uIG9mIGRhdGEpIHtcclxuXHRcdFx0Y29uc3QgZGF0ZSA9IG5ldyBEYXRlKHNlc3Npb24uc3RhcnQpO1xyXG5cdFx0XHRjb25zdCBrZXkgPSB0aGlzLmdldEludGVydmFsS2V5KGRhdGUsIGludGVydmFsKTtcclxuXHRcdFx0YWN0aXZlSW50ZXJ2YWxzLmFkZChrZXkpO1xyXG5cdFx0fVxyXG5cclxuXHRcdGlmICh0aGlzLm1lbW9yeVdvcmRDb3VudCA+IDApIHtcclxuXHRcdFx0Y29uc3Qga2V5ID0gdGhpcy5nZXRJbnRlcnZhbEtleShuZXcgRGF0ZSgpLCBpbnRlcnZhbCk7XHJcblx0XHRcdGFjdGl2ZUludGVydmFscy5hZGQoa2V5KTtcclxuXHRcdH1cclxuXHJcblx0XHRjb25zdCBjb3VudCA9IGFjdGl2ZUludGVydmFscy5zaXplIHx8IDE7XHJcblx0XHRyZXR1cm4gTWF0aC5yb3VuZCh0b3RhbFdvcmRzIC8gY291bnQpO1xyXG5cdH1cclxuXHJcblx0Z2V0SW50ZXJ2YWxLZXkoZGF0ZTogRGF0ZSwgaW50ZXJ2YWw6IHN0cmluZyk6IHN0cmluZyB7XHJcblx0XHRzd2l0Y2ggKGludGVydmFsKSB7XHJcblx0XHRcdGNhc2UgJ21pbnV0ZSc6IHJldHVybiBgJHtkYXRlLmdldEZ1bGxZZWFyKCl9LSR7ZGF0ZS5nZXRNb250aCgpfS0ke2RhdGUuZ2V0RGF0ZSgpfS0ke2RhdGUuZ2V0SG91cnMoKX0tJHtkYXRlLmdldE1pbnV0ZXMoKX1gO1xyXG5cdFx0XHRjYXNlICdob3VyJzogcmV0dXJuIGAke2RhdGUuZ2V0RnVsbFllYXIoKX0tJHtkYXRlLmdldE1vbnRoKCl9LSR7ZGF0ZS5nZXREYXRlKCl9LSR7ZGF0ZS5nZXRIb3VycygpfWA7XHJcblx0XHRcdGNhc2UgJ2RheSc6IHJldHVybiB0aGlzLmdldERhdGVTdHJpbmcoZGF0ZSk7XHJcblx0XHRcdGNhc2UgJ3dlZWsnOiByZXR1cm4gYCR7ZGF0ZS5nZXRGdWxsWWVhcigpfS1XJHt0aGlzLmdldFdlZWtOdW1iZXIoZGF0ZSl9YDtcclxuXHRcdFx0Y2FzZSAnbW9udGgnOiByZXR1cm4gYCR7ZGF0ZS5nZXRGdWxsWWVhcigpfS0ke2RhdGUuZ2V0TW9udGgoKX1gO1xyXG5cdFx0XHRjYXNlICd5ZWFyJzogcmV0dXJuIGAke2RhdGUuZ2V0RnVsbFllYXIoKX1gO1xyXG5cdFx0XHRkZWZhdWx0OiByZXR1cm4gdGhpcy5nZXREYXRlU3RyaW5nKGRhdGUpO1xyXG5cdFx0fVxyXG5cdH1cclxuXHJcblx0Z2V0V2Vla051bWJlcihkYXRlOiBEYXRlKTogbnVtYmVyIHtcclxuXHRcdGNvbnN0IGQgPSBuZXcgRGF0ZShEYXRlLlVUQyhkYXRlLmdldEZ1bGxZZWFyKCksIGRhdGUuZ2V0TW9udGgoKSwgZGF0ZS5nZXREYXRlKCkpKTtcclxuXHRcdGNvbnN0IGRheU51bSA9IGQuZ2V0VVRDRGF5KCkgfHwgNztcclxuXHRcdGQuc2V0VVRDRGF0ZShkLmdldFVUQ0RhdGUoKSArIDQgLSBkYXlOdW0pO1xyXG5cdFx0Y29uc3QgeWVhclN0YXJ0ID0gbmV3IERhdGUoRGF0ZS5VVEMoZC5nZXRVVENGdWxsWWVhcigpLCAwLCAxKSk7XHJcblx0XHRyZXR1cm4gTWF0aC5jZWlsKCgoKGQuZ2V0VGltZSgpIC0geWVhclN0YXJ0LmdldFRpbWUoKSkgLyA4NjQwMDAwMCkgKyAxKSAvIDcpO1xyXG5cdH1cclxuXHJcblx0Y29tcHV0ZVBhY2UoZGF0YTogU2Vzc2lvbkRhdGFbXSwgZW50cnk6IFN0YXR1c0JhckVudHJ5KTogbnVtYmVyIHtcclxuXHRcdC8vIFNpbXBsaWZpZWQgcGFjZSBjYWxjdWxhdGlvbiAtIGNvbXBhcmUgdG8gcHJldmlvdXMgcGVyaW9kXHJcblx0XHRjb25zdCBjdXJyZW50VG90YWwgPSBkYXRhLnJlZHVjZSgoc3VtLCBzKSA9PiBzdW0gKyBzLm1ldHJpY3Mud29yZENvdW50LCAwKTtcclxuXHRcdHJldHVybiBjdXJyZW50VG90YWw7IC8vIFdvdWxkIG5lZWQgcHJldmlvdXMgcGVyaW9kIGRhdGEgZm9yIHRydWUgcGFjZVxyXG5cdH1cclxuXHJcblx0Z2V0RGF0ZVJhbmdlKHJhbmdlOiBzdHJpbmcpOiB7IHN0YXJ0RGF0ZTogRGF0ZTsgZW5kRGF0ZTogRGF0ZSB9IHtcclxuXHRcdGNvbnN0IG5vdyA9IG5ldyBEYXRlKCk7XHJcblx0XHRjb25zdCBlbmREYXRlID0gbmV3IERhdGUobm93KTtcclxuXHRcdGxldCBzdGFydERhdGUgPSBuZXcgRGF0ZShub3cpO1xyXG5cclxuXHRcdHN3aXRjaCAocmFuZ2UpIHtcclxuXHRcdFx0Y2FzZSAnc2Vzc2lvbic6XHJcblx0XHRcdFx0c3RhcnREYXRlID0gbmV3IERhdGUodGhpcy5zZXNzaW9uU3RhcnRUaW1lKTtcclxuXHRcdFx0XHRicmVhaztcclxuXHRcdFx0Y2FzZSAnaG91cic6XHJcblx0XHRcdFx0c3RhcnREYXRlLnNldEhvdXJzKHN0YXJ0RGF0ZS5nZXRIb3VycygpIC0gMSk7XHJcblx0XHRcdFx0YnJlYWs7XHJcblx0XHRcdGNhc2UgJ2RheSc6XHJcblx0XHRcdFx0c3RhcnREYXRlLnNldEhvdXJzKDAsIDAsIDAsIDApO1xyXG5cdFx0XHRcdGJyZWFrO1xyXG5cdFx0XHRjYXNlICd3ZWVrJzpcclxuXHRcdFx0XHRzdGFydERhdGUuc2V0RGF0ZShzdGFydERhdGUuZ2V0RGF0ZSgpIC0gc3RhcnREYXRlLmdldERheSgpKTtcclxuXHRcdFx0XHRzdGFydERhdGUuc2V0SG91cnMoMCwgMCwgMCwgMCk7XHJcblx0XHRcdFx0YnJlYWs7XHJcblx0XHRcdGNhc2UgJ21vbnRoJzpcclxuXHRcdFx0XHRzdGFydERhdGUuc2V0RGF0ZSgxKTtcclxuXHRcdFx0XHRzdGFydERhdGUuc2V0SG91cnMoMCwgMCwgMCwgMCk7XHJcblx0XHRcdFx0YnJlYWs7XHJcblx0XHRcdGNhc2UgJ3F1YXJ0ZXInOlxyXG5cdFx0XHRcdGNvbnN0IHF1YXJ0ZXIgPSBNYXRoLmZsb29yKHN0YXJ0RGF0ZS5nZXRNb250aCgpIC8gMyk7XHJcblx0XHRcdFx0c3RhcnREYXRlLnNldE1vbnRoKHF1YXJ0ZXIgKiAzLCAxKTtcclxuXHRcdFx0XHRzdGFydERhdGUuc2V0SG91cnMoMCwgMCwgMCwgMCk7XHJcblx0XHRcdFx0YnJlYWs7XHJcblx0XHRcdGNhc2UgJ3llYXInOlxyXG5cdFx0XHRcdHN0YXJ0RGF0ZS5zZXRNb250aCgwLCAxKTtcclxuXHRcdFx0XHRzdGFydERhdGUuc2V0SG91cnMoMCwgMCwgMCwgMCk7XHJcblx0XHRcdFx0YnJlYWs7XHJcblx0XHRcdGNhc2UgJ2xhc3QyNGgnOlxyXG5cdFx0XHRcdHN0YXJ0RGF0ZS5zZXRIb3VycyhzdGFydERhdGUuZ2V0SG91cnMoKSAtIDI0KTtcclxuXHRcdFx0XHRicmVhaztcclxuXHRcdFx0Y2FzZSAnbGFzdDdkJzpcclxuXHRcdFx0XHRzdGFydERhdGUuc2V0RGF0ZShzdGFydERhdGUuZ2V0RGF0ZSgpIC0gNyk7XHJcblx0XHRcdFx0YnJlYWs7XHJcblx0XHRcdGNhc2UgJ2xhc3QzMGQnOlxyXG5cdFx0XHRcdHN0YXJ0RGF0ZS5zZXREYXRlKHN0YXJ0RGF0ZS5nZXREYXRlKCkgLSAzMCk7XHJcblx0XHRcdFx0YnJlYWs7XHJcblx0XHRcdGNhc2UgJ2xhc3Q5MGQnOlxyXG5cdFx0XHRcdHN0YXJ0RGF0ZS5zZXREYXRlKHN0YXJ0RGF0ZS5nZXREYXRlKCkgLSA5MCk7XHJcblx0XHRcdFx0YnJlYWs7XHJcblx0XHRcdGNhc2UgJ2xhc3QzNjVkJzpcclxuXHRcdFx0XHRzdGFydERhdGUuc2V0RGF0ZShzdGFydERhdGUuZ2V0RGF0ZSgpIC0gMzY1KTtcclxuXHRcdFx0XHRicmVhaztcclxuXHRcdFx0Y2FzZSAndG90YWwnOlxyXG5cdFx0XHRcdHN0YXJ0RGF0ZSA9IG5ldyBEYXRlKDApO1xyXG5cdFx0XHRcdGJyZWFrO1xyXG5cdFx0fVxyXG5cclxuXHRcdHJldHVybiB7IHN0YXJ0RGF0ZSwgZW5kRGF0ZSB9O1xyXG5cdH1cclxuXHJcblx0Z2V0RGF0YUluUmFuZ2Uoc3RhcnREYXRlOiBEYXRlLCBlbmREYXRlOiBEYXRlKTogU2Vzc2lvbkRhdGFbXSB7XHJcblx0XHRjb25zdCByZXN1bHQ6IFNlc3Npb25EYXRhW10gPSBbXTtcclxuXHRcdFxyXG5cdFx0Zm9yIChjb25zdCBbZGF0ZVN0ciwgc2Vzc2lvbnNdIG9mIE9iamVjdC5lbnRyaWVzKHRoaXMuZGF0YWJhc2UpKSB7XHJcblx0XHRcdGNvbnN0IGRhdGUgPSBuZXcgRGF0ZShkYXRlU3RyKTtcclxuXHRcdFx0aWYgKGRhdGUgPj0gc3RhcnREYXRlICYmIGRhdGUgPD0gZW5kRGF0ZSkge1xyXG5cdFx0XHRcdHJlc3VsdC5wdXNoKC4uLnNlc3Npb25zKTtcclxuXHRcdFx0fVxyXG5cdFx0fVxyXG5cclxuXHRcdHJldHVybiByZXN1bHQ7XHJcblx0fVxyXG5cclxuXHRnZW5lcmF0ZVRvb2x0aXAoZW50cnk6IFN0YXR1c0JhckVudHJ5LCB2YWx1ZTogbnVtYmVyIHwgbnVsbCk6IHN0cmluZyB7XHJcblx0XHRpZiAodmFsdWUgPT09IG51bGwpIHJldHVybiAnTm8gZGF0YSBhdmFpbGFibGUnO1xyXG5cclxuXHRcdGNvbnN0IGxpbmVzID0gW1xyXG5cdFx0XHRgJHt2YWx1ZX0gd29yZHNgLFxyXG5cdFx0XHRgUmFuZ2U6ICR7ZW50cnkucmFuZ2V9YCxcclxuXHRcdFx0YERpc3BsYXk6ICR7ZW50cnkuZGlzcGxheVR5cGV9YFxyXG5cdFx0XTtcclxuXHJcblx0XHQvLyBGaW5kIGhpZ2hlc3QgZGF5IGluIHJhbmdlXHJcblx0XHRjb25zdCB7IHN0YXJ0RGF0ZSwgZW5kRGF0ZSB9ID0gdGhpcy5nZXREYXRlUmFuZ2UoZW50cnkucmFuZ2UpO1xyXG5cdFx0bGV0IGhpZ2hlc3REYXkgPSB7IGRhdGU6ICcnLCBjb3VudDogMCB9O1xyXG5cclxuXHRcdGZvciAoY29uc3QgW2RhdGVTdHIsIHNlc3Npb25zXSBvZiBPYmplY3QuZW50cmllcyh0aGlzLmRhdGFiYXNlKSkge1xyXG5cdFx0XHRjb25zdCBkYXRlID0gbmV3IERhdGUoZGF0ZVN0cik7XHJcblx0XHRcdGlmIChkYXRlID49IHN0YXJ0RGF0ZSAmJiBkYXRlIDw9IGVuZERhdGUpIHtcclxuXHRcdFx0XHRjb25zdCBjb3VudCA9IHNlc3Npb25zLnJlZHVjZSgoc3VtLCBzKSA9PiBzdW0gKyBzLm1ldHJpY3Mud29yZENvdW50LCAwKTtcclxuXHRcdFx0XHRpZiAoY291bnQgPiBoaWdoZXN0RGF5LmNvdW50KSB7XHJcblx0XHRcdFx0XHRoaWdoZXN0RGF5ID0geyBkYXRlOiBkYXRlU3RyLCBjb3VudCB9O1xyXG5cdFx0XHRcdH1cclxuXHRcdFx0fVxyXG5cdFx0fVxyXG5cclxuXHRcdGlmIChoaWdoZXN0RGF5LmNvdW50ID4gMCkge1xyXG5cdFx0XHRjb25zdCBbeWVhciwgbW9udGgsIGRheV0gPSBoaWdoZXN0RGF5LmRhdGUuc3BsaXQoJy0nKTtcclxuXHRcdFx0bGluZXMucHVzaChgSGlnaGVzdDogJHtkYXl9LSR7bW9udGh9LSR7eWVhci5zbGljZSgyKX06ICR7dGhpcy5mb3JtYXROdW1iZXIoaGlnaGVzdERheS5jb3VudCl9YCk7XHJcblx0XHR9XHJcblxyXG5cdFx0cmV0dXJuIGxpbmVzLmpvaW4oJ1xcbicpO1xyXG5cdH1cclxuXHJcblx0Zm9ybWF0TnVtYmVyKG51bTogbnVtYmVyKTogc3RyaW5nIHtcclxuXHRcdGlmIChudW0gPCAxMDAwKSByZXR1cm4gbnVtLnRvU3RyaW5nKCk7XHJcblx0XHRpZiAobnVtIDwgMTAwMDApIHJldHVybiAobnVtIC8gMTAwMCkudG9GaXhlZCgxKSArICdrJztcclxuXHRcdGlmIChudW0gPCAxMDAwMDAwKSByZXR1cm4gTWF0aC5yb3VuZChudW0gLyAxMDAwKSArICdrJztcclxuXHRcdHJldHVybiAobnVtIC8gMTAwMDAwMCkudG9GaXhlZCgxKSArICdtJztcclxuXHR9XHJcblxyXG5cdGFzeW5jIGxvYWRTZXR0aW5ncygpIHtcclxuXHRcdHRoaXMuc2V0dGluZ3MgPSBPYmplY3QuYXNzaWduKHt9LCBERUZBVUxUX1NFVFRJTkdTLCBhd2FpdCB0aGlzLmxvYWREYXRhKCkpO1xyXG5cdH1cclxuXHJcblx0YXN5bmMgc2F2ZVNldHRpbmdzKCkge1xyXG5cdFx0YXdhaXQgdGhpcy5zYXZlRGF0YSh0aGlzLnNldHRpbmdzKTtcclxuXHRcdHRoaXMuc2V0dXBTdGF0dXNCYXIoKTtcclxuXHR9XHJcbn1cclxuXHJcbmNsYXNzIEVmZm9ydENvdW50ZXJTZXR0aW5nVGFiIGV4dGVuZHMgUGx1Z2luU2V0dGluZ1RhYiB7XHJcblx0cGx1Z2luOiBFZmZvcnRDb3VudGVyUGx1Z2luO1xyXG5cclxuXHRjb25zdHJ1Y3RvcihhcHA6IEFwcCwgcGx1Z2luOiBFZmZvcnRDb3VudGVyUGx1Z2luKSB7XHJcblx0XHRzdXBlcihhcHAsIHBsdWdpbik7XHJcblx0XHR0aGlzLnBsdWdpbiA9IHBsdWdpbjtcclxuXHR9XHJcblxyXG5cdGRpc3BsYXkoKTogdm9pZCB7XHJcblx0XHRjb25zdCB7IGNvbnRhaW5lckVsIH0gPSB0aGlzO1xyXG5cdFx0Y29udGFpbmVyRWwuZW1wdHkoKTtcclxuXHJcblx0XHRjb250YWluZXJFbC5jcmVhdGVFbCgnaDInLCB7IHRleHQ6ICdFZmZvcnQgQ291bnRlciBTZXR0aW5ncycgfSk7XHJcblxyXG5cdFx0Ly8gRGF0YWJhc2UgY2hlY2tcclxuXHRcdG5ldyBTZXR0aW5nKGNvbnRhaW5lckVsKVxyXG5cdFx0XHQuc2V0TmFtZSgnRGF0YWJhc2UgU3RhdHVzJylcclxuXHRcdFx0LnNldERlc2MoJ0NoZWNrIGFuZCBpbml0aWFsaXplIGRhdGFiYXNlLmpzb24nKVxyXG5cdFx0XHQuYWRkQnV0dG9uKGJ1dHRvbiA9PiBidXR0b25cclxuXHRcdFx0XHQuc2V0QnV0dG9uVGV4dCgnQ2hlY2sgRGF0YWJhc2UnKVxyXG5cdFx0XHRcdC5vbkNsaWNrKGFzeW5jICgpID0+IHtcclxuXHRcdFx0XHRcdGNvbnN0IHBhdGggPSBgJHt0aGlzLnBsdWdpbi5tYW5pZmVzdC5kaXJ9L2RhdGFiYXNlLmpzb25gO1xyXG5cdFx0XHRcdFx0Y29uc3QgZXhpc3RzID0gYXdhaXQgdGhpcy5hcHAudmF1bHQuYWRhcHRlci5leGlzdHMocGF0aCk7XHJcblx0XHRcdFx0XHRcclxuXHRcdFx0XHRcdGlmICghZXhpc3RzKSB7XHJcblx0XHRcdFx0XHRcdGF3YWl0IHRoaXMuYXBwLnZhdWx0LmFkYXB0ZXIud3JpdGUocGF0aCwgSlNPTi5zdHJpbmdpZnkoe30sIG51bGwsIDIpKTtcclxuXHRcdFx0XHRcdFx0bmV3IE5vdGljZSgnRGF0YWJhc2UgY3JlYXRlZCBzdWNjZXNzZnVsbHknKTtcclxuXHRcdFx0XHRcdH0gZWxzZSB7XHJcblx0XHRcdFx0XHRcdG5ldyBOb3RpY2UoJ0RhdGFiYXNlIGFscmVhZHkgZXhpc3RzJyk7XHJcblx0XHRcdFx0XHR9XHJcblx0XHRcdFx0fSkpO1xyXG5cclxuXHRcdC8vIEltcG9ydC9FeHBvcnRcclxuXHRcdG5ldyBTZXR0aW5nKGNvbnRhaW5lckVsKVxyXG5cdFx0XHQuc2V0TmFtZSgnSW1wb3J0L0V4cG9ydCBEYXRhYmFzZScpXHJcblx0XHRcdC5zZXREZXNjKCdCYWNrdXAgb3IgcmVzdG9yZSB5b3VyIHdvcmQgY291bnQgZGF0YScpXHJcblx0XHRcdC5hZGRCdXR0b24oYnV0dG9uID0+IGJ1dHRvblxyXG5cdFx0XHRcdC5zZXRCdXR0b25UZXh0KCdFeHBvcnQnKVxyXG5cdFx0XHRcdC5vbkNsaWNrKGFzeW5jICgpID0+IHtcclxuXHRcdFx0XHRcdGNvbnN0IGRhdGEgPSBKU09OLnN0cmluZ2lmeSh0aGlzLnBsdWdpbi5kYXRhYmFzZSwgbnVsbCwgMik7XHJcblx0XHRcdFx0XHRjb25zdCBibG9iID0gbmV3IEJsb2IoW2RhdGFdLCB7IHR5cGU6ICdhcHBsaWNhdGlvbi9qc29uJyB9KTtcclxuXHRcdFx0XHRcdGNvbnN0IHVybCA9IFVSTC5jcmVhdGVPYmplY3RVUkwoYmxvYik7XHJcblx0XHRcdFx0XHRjb25zdCBhID0gZG9jdW1lbnQuY3JlYXRlRWxlbWVudCgnYScpO1xyXG5cdFx0XHRcdFx0YS5ocmVmID0gdXJsO1xyXG5cdFx0XHRcdFx0YS5kb3dubG9hZCA9ICdlZmZvcnQtY291bnRlci1iYWNrdXAuanNvbic7XHJcblx0XHRcdFx0XHRhLmNsaWNrKCk7XHJcblx0XHRcdFx0XHRVUkwucmV2b2tlT2JqZWN0VVJMKHVybCk7XHJcblx0XHRcdFx0fSkpO1xyXG5cclxuXHRcdC8vIEFwcGVhcmFuY2Ugc2V0dGluZ3NcclxuXHRcdG5ldyBTZXR0aW5nKGNvbnRhaW5lckVsKVxyXG5cdFx0XHQuc2V0TmFtZSgnRm9udCBTaXplJylcclxuXHRcdFx0LnNldERlc2MoJ1N0YXR1cyBiYXIgZm9udCBzaXplIGluIHBpeGVscycpXHJcblx0XHRcdC5hZGRUZXh0KHRleHQgPT4gdGV4dFxyXG5cdFx0XHRcdC5zZXRQbGFjZWhvbGRlcignMTQnKVxyXG5cdFx0XHRcdC5zZXRWYWx1ZShTdHJpbmcodGhpcy5wbHVnaW4uc2V0dGluZ3MuZm9udFNpemUpKVxyXG5cdFx0XHRcdC5vbkNoYW5nZShhc3luYyAodmFsdWUpID0+IHtcclxuXHRcdFx0XHRcdHRoaXMucGx1Z2luLnNldHRpbmdzLmZvbnRTaXplID0gcGFyc2VJbnQodmFsdWUpIHx8IDE0O1xyXG5cdFx0XHRcdFx0YXdhaXQgdGhpcy5wbHVnaW4uc2F2ZVNldHRpbmdzKCk7XHJcblx0XHRcdFx0fSkpO1xyXG5cclxuXHRcdG5ldyBTZXR0aW5nKGNvbnRhaW5lckVsKVxyXG5cdFx0XHQuc2V0TmFtZSgnRm9udCBDb2xvcicpXHJcblx0XHRcdC5zZXREZXNjKCdTdGF0dXMgYmFyIHRleHQgY29sb3InKVxyXG5cdFx0XHQuYWRkVGV4dCh0ZXh0ID0+IHRleHRcclxuXHRcdFx0XHQuc2V0UGxhY2Vob2xkZXIoJyNkY2RkZGUnKVxyXG5cdFx0XHRcdC5zZXRWYWx1ZSh0aGlzLnBsdWdpbi5zZXR0aW5ncy5mb250Q29sb3IpXHJcblx0XHRcdFx0Lm9uQ2hhbmdlKGFzeW5jICh2YWx1ZSkgPT4ge1xyXG5cdFx0XHRcdFx0dGhpcy5wbHVnaW4uc2V0dGluZ3MuZm9udENvbG9yID0gdmFsdWU7XHJcblx0XHRcdFx0XHRhd2FpdCB0aGlzLnBsdWdpbi5zYXZlU2V0dGluZ3MoKTtcclxuXHRcdFx0XHR9KSk7XHJcblxyXG5cdFx0bmV3IFNldHRpbmcoY29udGFpbmVyRWwpXHJcblx0XHRcdC5zZXROYW1lKCdCYWNrZ3JvdW5kIENvbG9yJylcclxuXHRcdFx0LnNldERlc2MoJ1N0YXR1cyBiYXIgYmFja2dyb3VuZCBjb2xvcicpXHJcblx0XHRcdC5hZGRUZXh0KHRleHQgPT4gdGV4dFxyXG5cdFx0XHRcdC5zZXRQbGFjZWhvbGRlcigndHJhbnNwYXJlbnQnKVxyXG5cdFx0XHRcdC5zZXRWYWx1ZSh0aGlzLnBsdWdpbi5zZXR0aW5ncy5iYWNrZ3JvdW5kQ29sb3IpXHJcblx0XHRcdFx0Lm9uQ2hhbmdlKGFzeW5jICh2YWx1ZSkgPT4ge1xyXG5cdFx0XHRcdFx0dGhpcy5wbHVnaW4uc2V0dGluZ3MuYmFja2dyb3VuZENvbG9yID0gdmFsdWU7XHJcblx0XHRcdFx0XHRhd2FpdCB0aGlzLnBsdWdpbi5zYXZlU2V0dGluZ3MoKTtcclxuXHRcdFx0XHR9KSk7XHJcblxyXG5cdFx0bmV3IFNldHRpbmcoY29udGFpbmVyRWwpXHJcblx0XHRcdC5zZXROYW1lKCdBY3RpdmUgSW5kaWNhdG9yJylcclxuXHRcdFx0LnNldERlc2MoJ1Nob3cgdHJhY2tpbmcgc3RhdHVzIGluZGljYXRvcicpXHJcblx0XHRcdC5hZGRUb2dnbGUodG9nZ2xlID0+IHRvZ2dsZVxyXG5cdFx0XHRcdC5zZXRWYWx1ZSh0aGlzLnBsdWdpbi5zZXR0aW5ncy5zaG93QWN0aXZlSW5kaWNhdG9yKVxyXG5cdFx0XHRcdC5vbkNoYW5nZShhc3luYyAodmFsdWUpID0+IHtcclxuXHRcdFx0XHRcdHRoaXMucGx1Z2luLnNldHRpbmdzLnNob3dBY3RpdmVJbmRpY2F0b3IgPSB2YWx1ZTtcclxuXHRcdFx0XHRcdGF3YWl0IHRoaXMucGx1Z2luLnNhdmVTZXR0aW5ncygpO1xyXG5cdFx0XHRcdH0pKTtcclxuXHJcblx0XHQvLyBTdGF0dXMgYmFyIGVudHJpZXNcclxuXHRcdGNvbnRhaW5lckVsLmNyZWF0ZUVsKCdoMycsIHsgdGV4dDogJ1N0YXR1cyBCYXIgRW50cmllcycgfSk7XHJcblxyXG5cdFx0Y29uc3QgZW50cmllc0NvbnRhaW5lciA9IGNvbnRhaW5lckVsLmNyZWF0ZURpdignc3RhdHVzLWJhci1lbnRyaWVzJyk7XHJcblx0XHR0aGlzLmRpc3BsYXlTdGF0dXNCYXJFbnRyaWVzKGVudHJpZXNDb250YWluZXIpO1xyXG5cclxuXHRcdG5ldyBTZXR0aW5nKGNvbnRhaW5lckVsKVxyXG5cdFx0XHQuYWRkQnV0dG9uKGJ1dHRvbiA9PiBidXR0b25cclxuXHRcdFx0XHQuc2V0QnV0dG9uVGV4dCgnKyBBZGQgRW50cnknKVxyXG5cdFx0XHRcdC5vbkNsaWNrKCgpID0+IHtcclxuXHRcdFx0XHRcdGNvbnN0IG5ld0VudHJ5OiBTdGF0dXNCYXJFbnRyeSA9IHtcclxuXHRcdFx0XHRcdFx0aWQ6IGdlbmVyYXRlVVVJRCgpLFxyXG5cdFx0XHRcdFx0XHR0aXRsZTogJ1dvcmRzJyxcclxuXHRcdFx0XHRcdFx0dHlwZTogJ2NvdW50JyxcclxuXHRcdFx0XHRcdFx0cmFuZ2U6ICdkYXknLFxyXG5cdFx0XHRcdFx0XHRkaXNwbGF5VHlwZTogJ3RvdGFsJyxcclxuXHRcdFx0XHRcdFx0b3JkZXI6IHRoaXMucGx1Z2luLnNldHRpbmdzLnN0YXR1c0JhckVudHJpZXMubGVuZ3RoXHJcblx0XHRcdFx0XHR9O1xyXG5cdFx0XHRcdFx0dGhpcy5wbHVnaW4uc2V0dGluZ3Muc3RhdHVzQmFyRW50cmllcy5wdXNoKG5ld0VudHJ5KTtcclxuXHRcdFx0XHRcdHRoaXMucGx1Z2luLnNhdmVTZXR0aW5ncygpO1xyXG5cdFx0XHRcdFx0dGhpcy5kaXNwbGF5KCk7XHJcblx0XHRcdFx0fSkpO1xyXG5cdH1cclxuXHJcblx0ZGlzcGxheVN0YXR1c0JhckVudHJpZXMoY29udGFpbmVyOiBIVE1MRWxlbWVudCkge1xyXG5cdFx0Y29udGFpbmVyLmVtcHR5KCk7XHJcblxyXG5cdFx0Zm9yIChjb25zdCBlbnRyeSBvZiB0aGlzLnBsdWdpbi5zZXR0aW5ncy5zdGF0dXNCYXJFbnRyaWVzKSB7XHJcblx0XHRcdGNvbnN0IGVudHJ5RGl2ID0gY29udGFpbmVyLmNyZWF0ZURpdignc3RhdHVzLWJhci1lbnRyeScpO1xyXG5cdFx0XHRcclxuXHRcdFx0bmV3IFNldHRpbmcoZW50cnlEaXYpXHJcblx0XHRcdFx0LnNldE5hbWUoJ1RpdGxlJylcclxuXHRcdFx0XHQuYWRkVGV4dCh0ZXh0ID0+IHRleHRcclxuXHRcdFx0XHRcdC5zZXRWYWx1ZShlbnRyeS50aXRsZSlcclxuXHRcdFx0XHRcdC5vbkNoYW5nZShhc3luYyAodmFsdWUpID0+IHtcclxuXHRcdFx0XHRcdFx0ZW50cnkudGl0bGUgPSB2YWx1ZTtcclxuXHRcdFx0XHRcdFx0YXdhaXQgdGhpcy5wbHVnaW4uc2F2ZVNldHRpbmdzKCk7XHJcblx0XHRcdFx0XHR9KSk7XHJcblxyXG5cdFx0XHRuZXcgU2V0dGluZyhlbnRyeURpdilcclxuXHRcdFx0XHQuc2V0TmFtZSgnUmFuZ2UnKVxyXG5cdFx0XHRcdC5hZGREcm9wZG93bihkcm9wZG93biA9PiBkcm9wZG93blxyXG5cdFx0XHRcdFx0LmFkZE9wdGlvbnMoe1xyXG5cdFx0XHRcdFx0XHRzZXNzaW9uOiAnU2Vzc2lvbicsXHJcblx0XHRcdFx0XHRcdGhvdXI6ICdIb3VyJyxcclxuXHRcdFx0XHRcdFx0ZGF5OiAnRGF5JyxcclxuXHRcdFx0XHRcdFx0d2VlazogJ1dlZWsnLFxyXG5cdFx0XHRcdFx0XHRtb250aDogJ01vbnRoJyxcclxuXHRcdFx0XHRcdFx0cXVhcnRlcjogJ1F1YXJ0ZXInLFxyXG5cdFx0XHRcdFx0XHR5ZWFyOiAnWWVhcicsXHJcblx0XHRcdFx0XHRcdHRvdGFsOiAnVG90YWwnLFxyXG5cdFx0XHRcdFx0XHRsYXN0MjRoOiAnTGFzdCAyNGgnLFxyXG5cdFx0XHRcdFx0XHRsYXN0N2Q6ICdMYXN0IDdkJyxcclxuXHRcdFx0XHRcdFx0bGFzdDMwZDogJ0xhc3QgMzBkJyxcclxuXHRcdFx0XHRcdFx0bGFzdDkwZDogJ0xhc3QgOTBkJyxcclxuXHRcdFx0XHRcdFx0bGFzdDM2NWQ6ICdMYXN0IDM2NWQnXHJcblx0XHRcdFx0XHR9KVxyXG5cdFx0XHRcdFx0LnNldFZhbHVlKGVudHJ5LnJhbmdlKVxyXG5cdFx0XHRcdFx0Lm9uQ2hhbmdlKGFzeW5jICh2YWx1ZTogYW55KSA9PiB7XHJcblx0XHRcdFx0XHRcdGVudHJ5LnJhbmdlID0gdmFsdWU7XHJcblx0XHRcdFx0XHRcdGF3YWl0IHRoaXMucGx1Z2luLnNhdmVTZXR0aW5ncygpO1xyXG5cdFx0XHRcdFx0fSkpO1xyXG5cclxuXHRcdFx0bmV3IFNldHRpbmcoZW50cnlEaXYpXHJcblx0XHRcdFx0LnNldE5hbWUoJ0Rpc3BsYXkgVHlwZScpXHJcblx0XHRcdFx0LmFkZERyb3Bkb3duKGRyb3Bkb3duID0+IGRyb3Bkb3duXHJcblx0XHRcdFx0XHQuYWRkT3B0aW9ucyh7XHJcblx0XHRcdFx0XHRcdHRvdGFsOiAnVG90YWwnLFxyXG5cdFx0XHRcdFx0XHRhY3RpdmVBdmVyYWdlOiAnQWN0aXZlIEF2ZXJhZ2UnLFxyXG5cdFx0XHRcdFx0XHRwYWNlOiAnUGFjZSdcclxuXHRcdFx0XHRcdH0pXHJcblx0XHRcdFx0XHQuc2V0VmFsdWUoZW50cnkuZGlzcGxheVR5cGUpXHJcblx0XHRcdFx0XHQub25DaGFuZ2UoYXN5bmMgKHZhbHVlOiBhbnkpID0+IHtcclxuXHRcdFx0XHRcdFx0ZW50cnkuZGlzcGxheVR5cGUgPSB2YWx1ZTtcclxuXHRcdFx0XHRcdFx0YXdhaXQgdGhpcy5wbHVnaW4uc2F2ZVNldHRpbmdzKCk7XHJcblx0XHRcdFx0XHRcdHRoaXMuZGlzcGxheSgpO1xyXG5cdFx0XHRcdFx0fSkpO1xyXG5cclxuXHRcdFx0aWYgKGVudHJ5LmRpc3BsYXlUeXBlID09PSAnYWN0aXZlQXZlcmFnZScpIHtcclxuXHRcdFx0XHRuZXcgU2V0dGluZyhlbnRyeURpdilcclxuXHRcdFx0XHRcdC5zZXROYW1lKCdBdmVyYWdlIEludGVydmFsJylcclxuXHRcdFx0XHRcdC5hZGREcm9wZG93bihkcm9wZG93biA9PiBkcm9wZG93blxyXG5cdFx0XHRcdFx0XHQuYWRkT3B0aW9ucyh7XHJcblx0XHRcdFx0XHRcdFx0c2Vzc2lvbjogJ1Nlc3Npb24nLFxyXG5cdFx0XHRcdFx0XHRcdG1pbnV0ZTogJ01pbnV0ZScsXHJcblx0XHRcdFx0XHRcdFx0aG91cjogJ0hvdXInLFxyXG5cdFx0XHRcdFx0XHRcdGRheTogJ0RheScsXHJcblx0XHRcdFx0XHRcdFx0d2VlazogJ1dlZWsnLFxyXG5cdFx0XHRcdFx0XHRcdG1vbnRoOiAnTW9udGgnLFxyXG5cdFx0XHRcdFx0XHRcdHllYXI6ICdZZWFyJ1xyXG5cdFx0XHRcdFx0XHR9KVxyXG5cdFx0XHRcdFx0XHQuc2V0VmFsdWUoZW50cnkuYXZlcmFnZUludGVydmFsIHx8ICdkYXknKVxyXG5cdFx0XHRcdFx0XHQub25DaGFuZ2UoYXN5bmMgKHZhbHVlOiBhbnkpID0+IHtcclxuXHRcdFx0XHRcdFx0XHRlbnRyeS5hdmVyYWdlSW50ZXJ2YWwgPSB2YWx1ZTtcclxuXHRcdFx0XHRcdFx0XHRhd2FpdCB0aGlzLnBsdWdpbi5zYXZlU2V0dGluZ3MoKTtcclxuXHRcdFx0XHRcdFx0fSkpO1xyXG5cdFx0XHR9XHJcblxyXG5cdFx0XHRuZXcgU2V0dGluZyhlbnRyeURpdilcclxuXHRcdFx0XHQuYWRkQnV0dG9uKGJ1dHRvbiA9PiBidXR0b25cclxuXHRcdFx0XHRcdC5zZXRCdXR0b25UZXh0KCdEZWxldGUnKVxyXG5cdFx0XHRcdFx0LnNldFdhcm5pbmcoKVxyXG5cdFx0XHRcdFx0Lm9uQ2xpY2soYXN5bmMgKCkgPT4ge1xyXG5cdFx0XHRcdFx0XHR0aGlzLnBsdWdpbi5zZXR0aW5ncy5zdGF0dXNCYXJFbnRyaWVzID0gdGhpcy5wbHVnaW4uc2V0dGluZ3Muc3RhdHVzQmFyRW50cmllcy5maWx0ZXIoZSA9PiBlLmlkICE9PSBlbnRyeS5pZCk7XHJcblx0XHRcdFx0XHRcdGF3YWl0IHRoaXMucGx1Z2luLnNhdmVTZXR0aW5ncygpO1xyXG5cdFx0XHRcdFx0XHR0aGlzLmRpc3BsYXkoKTtcclxuXHRcdFx0XHRcdH0pKTtcclxuXHJcblx0XHRcdGVudHJ5RGl2LmNyZWF0ZUVsKCdocicpO1xyXG5cdFx0fVxyXG5cdH1cclxufSJdLAogICJtYXBwaW5ncyI6ICI7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7O0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBLHNCQUFxRjtBQUdyRixTQUFTLGVBQXVCO0FBQy9CLFNBQU8sdUNBQXVDLFFBQVEsU0FBUyxTQUFTLEdBQUc7QUFDMUUsVUFBTSxJQUFJLEtBQUssT0FBTyxJQUFJLEtBQUs7QUFDL0IsVUFBTSxJQUFJLE1BQU0sTUFBTSxJQUFLLElBQUksSUFBTTtBQUNyQyxXQUFPLEVBQUUsU0FBUyxFQUFFO0FBQUEsRUFDckIsQ0FBQztBQUNGO0FBcUNBLElBQU0sbUJBQW1DO0FBQUEsRUFDeEMsa0JBQWtCLENBQUM7QUFBQSxFQUNuQixVQUFVO0FBQUEsRUFDVixXQUFXO0FBQUEsRUFDWCxpQkFBaUI7QUFBQSxFQUNqQixxQkFBcUI7QUFDdEI7QUFFQSxJQUFxQixzQkFBckIsY0FBaUQsdUJBQU87QUFBQSxFQUF4RDtBQUFBO0FBRUMsb0JBQTJCLENBQUM7QUFHNUIsMkJBQTBCO0FBSTFCLDZCQUE4QyxvQkFBSSxJQUFJO0FBQ3RELDJCQUFzQztBQUN0Qyw0QkFBNEI7QUFDNUIseUJBQW1FLG9CQUFJLElBQUk7QUFDM0UsMEJBQXNDLG9CQUFJLElBQUk7QUFDOUMsMEJBQXFDO0FBQUE7QUFBQSxFQUVyQyxNQUFNLFNBQVM7QUFFZCxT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
