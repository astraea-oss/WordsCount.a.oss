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
var import_obsidian2 = require("obsidian");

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

// src/database-store.ts
var VaultDatabaseStore = class {
  constructor(adapter, path) {
    this.adapter = adapter;
    this.path = path;
  }
  async exists() {
    return this.adapter.exists(this.path);
  }
  async load() {
    if (!await this.exists()) {
      return {};
    }
    return parseDatabaseJson(await this.adapter.read(this.path));
  }
  async save(database) {
    if (!isDatabaseSchema(database)) {
      throw new Error("Invalid WordsCount database schema");
    }
    await this.adapter.write(this.path, JSON.stringify(database, null, 2));
  }
  async initialize() {
    if (await this.exists()) return;
    await this.save({});
  }
  importJson(text) {
    return parseDatabaseJson(text);
  }
};

// src/effort-intervals.ts
var systemClock = () => /* @__PURE__ */ new Date();
function pad(value, length = 2) {
  return String(value).padStart(length, "0");
}
function localDateKey(date) {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(
    date.getDate()
  )}`;
}
function startOfLocalDay(date) {
  const start = new Date(date);
  start.setHours(0, 0, 0, 0);
  return start;
}
function isDifferentLocalDay(a, b) {
  return localDateKey(a) !== localDateKey(b);
}
function startOfLocalWeek(date) {
  const start = startOfLocalDay(date);
  start.setDate(start.getDate() - start.getDay());
  return start;
}
function startOfLocalMonth(date) {
  const start = startOfLocalDay(date);
  start.setDate(1);
  return start;
}
function startOfLocalQuarter(date) {
  const start = startOfLocalMonth(date);
  start.setMonth(Math.floor(start.getMonth() / 3) * 3);
  return start;
}
function startOfLocalYear(date) {
  const start = startOfLocalMonth(date);
  start.setMonth(0);
  return start;
}
function startOfEffortInterval(date, interval) {
  switch (interval) {
    case "minute": {
      const start = new Date(date);
      start.setSeconds(0, 0);
      return start;
    }
    case "hour": {
      const start = new Date(date);
      start.setMinutes(0, 0, 0);
      return start;
    }
    case "day":
      return startOfLocalDay(date);
    case "week":
      return startOfLocalWeek(date);
    case "month":
      return startOfLocalMonth(date);
    case "year":
      return startOfLocalYear(date);
  }
}
function effortIntervalKey(date, interval) {
  switch (interval) {
    case "minute": {
      const start = startOfEffortInterval(date, interval);
      return `${localDateKey(start)}T${pad(start.getHours())}:${pad(
        start.getMinutes()
      )}`;
    }
    case "hour": {
      const start = startOfEffortInterval(date, interval);
      return `${localDateKey(start)}T${pad(start.getHours())}`;
    }
    case "day":
      return localDateKey(date);
    case "week":
      return localDateKey(startOfLocalWeek(date));
    case "month": {
      const start = startOfLocalMonth(date);
      return `${start.getFullYear()}-${pad(start.getMonth() + 1)}`;
    }
    case "year":
      return String(startOfLocalYear(date).getFullYear());
  }
}
function effortRangeBounds(range, clock) {
  const now = clock();
  const endDate = new Date(now);
  let startDate = new Date(now);
  switch (range) {
    case "hour":
      startDate.setHours(startDate.getHours() - 1);
      break;
    case "day":
      startDate = startOfLocalDay(now);
      break;
    case "week":
      startDate = startOfLocalWeek(now);
      break;
    case "month":
      startDate = startOfLocalMonth(now);
      break;
    case "quarter":
      startDate = startOfLocalQuarter(now);
      break;
    case "year":
      startDate = startOfLocalYear(now);
      break;
    case "last24h":
      startDate = new Date(now.getTime() - 24 * 60 * 60 * 1e3);
      break;
    case "last7d":
      startDate = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1e3);
      break;
    case "last30d":
      startDate = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1e3);
      break;
    case "last90d":
      startDate = new Date(now.getTime() - 90 * 24 * 60 * 60 * 1e3);
      break;
    case "last365d":
      startDate = new Date(now.getTime() - 365 * 24 * 60 * 60 * 1e3);
      break;
    case "total":
      startDate = /* @__PURE__ */ new Date(0);
      break;
  }
  return { startDate, endDate };
}
function collectEffortSessions(database, range, clock) {
  const { startDate, endDate } = effortRangeBounds(range, clock);
  return collectEffortSessionsBetween(database, startDate, endDate);
}
function collectEffortSessionsBetween(database, startDate, endDate) {
  const sessions = [];
  for (const bucket of Object.values(database)) {
    for (const session of bucket) {
      const start = new Date(session.start);
      if (start >= startDate && start <= endDate) {
        sessions.push(session);
      }
    }
  }
  return sessions;
}
function effortSessionTotal(sessions, pendingEffort = 0) {
  return sessions.reduce((sum, session) => sum + session.metrics.wordCount, 0) + pendingEffort;
}
function highestEffortDay(database, range, clock) {
  const { startDate, endDate } = effortRangeBounds(range, clock);
  const totals = /* @__PURE__ */ new Map();
  for (const bucket of Object.values(database)) {
    for (const session of bucket) {
      const start = new Date(session.start);
      if (start < startDate || start > endDate) continue;
      const key = localDateKey(start);
      totals.set(key, (totals.get(key) ?? 0) + session.metrics.wordCount);
    }
  }
  let highest = null;
  for (const [date, count] of totals) {
    if (!highest || count > highest.count) {
      highest = { date, count };
    }
  }
  return highest;
}

// src/effort-stats.ts
function formatEffortNumber(value) {
  if (value < 1e3) return value.toString();
  if (value < 1e4) return (value / 1e3).toFixed(1) + "k";
  if (value < 1e6) return Math.round(value / 1e3) + "k";
  return (value / 1e6).toFixed(1) + "m";
}
function formatEffortNumberWithCommas(value) {
  return value.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ",");
}
function totalEffort(sessions, pendingEffort = 0) {
  return effortSessionTotal(sessions, pendingEffort);
}
function activeEffortAverage(sessions, options) {
  const pendingEffort = options.pendingEffort ?? 0;
  const totalWords = effortSessionTotal(sessions, pendingEffort);
  const activeIntervals = /* @__PURE__ */ new Set();
  const averageInterval = options.averageInterval;
  if (averageInterval === "session") {
    for (const session of sessions) {
      activeIntervals.add(session.session);
    }
  } else {
    for (const session of sessions) {
      activeIntervals.add(
        effortIntervalKey(new Date(session.start), averageInterval)
      );
    }
  }
  if (pendingEffort > 0) {
    if (averageInterval === "session") {
      activeIntervals.add(
        options.currentSessionId ?? `pending:${options.clock().getTime()}`
      );
    } else {
      activeIntervals.add(effortIntervalKey(options.clock(), averageInterval));
    }
  }
  const count = activeIntervals.size || 1;
  return Math.round(totalWords / count);
}
function effortPace(database, range, options) {
  const pendingEffort = options.pendingEffort ?? 0;
  const { startDate } = effortRangeBounds(range, options.clock);
  const previousBounds = effortRangeBounds(
    range,
    () => new Date(startDate.getTime() - 1)
  );
  const currentSessions = collectEffortSessions(
    database,
    range,
    options.clock
  );
  const previousSessions = collectEffortSessionsBetween(
    database,
    previousBounds.startDate,
    previousBounds.endDate
  );
  const currentTotal = effortSessionTotal(currentSessions, pendingEffort);
  const previousTotal = effortSessionTotal(previousSessions);
  if (previousTotal === 0) {
    return currentTotal;
  }
  return currentTotal - previousTotal;
}

// src/word-count.ts
function countWordsInText(text) {
  if (!text || text.trim().length === 0) return 0;
  return text.trim().split(/\s+/).filter((word) => word.length > 0).length;
}

// src/counters.ts
var NoteWordCountProvider = class {
  constructor(source, clock, cacheTtlMs = 2e3) {
    this.cache = /* @__PURE__ */ new Map();
    this.source = source;
    this.clock = clock;
    this.cacheTtlMs = cacheTtlMs;
  }
  count(selectedWordCount) {
    if (selectedWordCount !== null && selectedWordCount !== void 0) {
      return selectedWordCount;
    }
    const note = this.source();
    if (!note) return null;
    const now = this.clock().getTime();
    const cached = this.cache.get(note.fileId);
    if (cached && cached.content === note.content && now - cached.timestamp < this.cacheTtlMs) {
      return cached.count;
    }
    const count = countWordsInText(note.content);
    this.cache.set(note.fileId, {
      content: note.content,
      count,
      timestamp: now
    });
    return count;
  }
  forget(fileId) {
    this.cache.delete(fileId);
  }
};
var VaultWordCountProvider = class {
  constructor(files, clock, cacheTtlMs = 3e4, yieldToUi = () => new Promise((resolve) => setTimeout(resolve, 0))) {
    this.cache = null;
    this.contentChanged = false;
    this.requestVersion = 0;
    this.files = files;
    this.clock = clock;
    this.cacheTtlMs = cacheTtlMs;
    this.yieldToUi = yieldToUi;
  }
  notifyContentChanged() {
    this.contentChanged = true;
  }
  async get() {
    const version = ++this.requestVersion;
    const vaultFiles = this.files();
    const fileCount = vaultFiles.length;
    const now = this.clock().getTime();
    if (this.cache && !this.contentChanged && now - this.cache.timestamp < this.cacheTtlMs && this.cache.fileCount === fileCount) {
      return { ...this.cache, version };
    }
    const count = await this.countFiles(vaultFiles);
    const result = { count, fileCount, version };
    if (this.requestVersion === version) {
      this.cache = {
        count,
        timestamp: now,
        fileCount
      };
      this.contentChanged = false;
    }
    return result;
  }
  getCurrent() {
    return this.cache ? { ...this.cache, version: this.requestVersion } : null;
  }
  async countFiles(files) {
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
};

// src/status-bar.ts
function preserveStatusBarSpaces(text) {
  return text.replace(/ /g, "\xA0");
}
function formatStatusBarValue(value) {
  return value === null ? "noData" : formatEffortNumber(value);
}
function buildEntrySpans(entry, formatted, style) {
  const icon = entry.icon ? `${entry.icon} ` : "";
  const title = preserveStatusBarSpaces(entry.title);
  const spans = [];
  if (icon) {
    spans.push({ text: icon, fontSize: style.fontSize });
  }
  if (entry.titleAfterValue) {
    spans.push({ text: formatted, fontSize: style.dataFontSize });
    spans.push({ text: title, fontSize: style.fontSize });
  } else {
    spans.push({ text: title, fontSize: style.fontSize });
    spans.push({ text: formatted, fontSize: style.dataFontSize });
  }
  return spans;
}
function renderEntrySpans(element, spans, style) {
  while (element.firstChild) {
    element.removeChild(element.firstChild);
  }
  for (const span of spans) {
    const spanElement = element.ownerDocument.createElement("span");
    spanElement.textContent = span.text;
    spanElement.style.fontSize = `${span.fontSize}px`;
    element.appendChild(spanElement);
  }
  element.style.color = style.fontColor;
  element.style.backgroundColor = style.backgroundColor;
}
var LatestRenderGuard = class {
  constructor() {
    this.latest = 0;
  }
  begin() {
    return ++this.latest;
  }
  isCurrent(version) {
    return version === this.latest;
  }
};
var EffortTooltip = class {
  constructor(document2, className = "effort-counter-tooltip") {
    this.element = null;
    this.document = document2;
    this.className = className;
  }
  ensure() {
    if (!this.element) {
      this.element = this.document.createElement("div");
      this.element.className = this.className;
      this.document.body.appendChild(this.element);
    }
    return this.element;
  }
  show(target, content, event) {
    const element = this.ensure();
    element.textContent = content;
    element.classList.add("show");
    const rect = target.getBoundingClientRect();
    const tooltipRect = element.getBoundingClientRect();
    let left = rect.left + rect.width / 2 - tooltipRect.width / 2;
    let top = rect.top - tooltipRect.height - 10;
    const padding = 10;
    if (left < padding) left = padding;
    if (left + tooltipRect.width > window.innerWidth - padding) {
      left = window.innerWidth - tooltipRect.width - padding;
    }
    if (top < padding) {
      top = rect.bottom + 10;
      element.style.setProperty("--arrow-flip", "1");
    } else {
      element.style.removeProperty("--arrow-flip");
    }
    element.style.left = `${left}px`;
    element.style.top = `${top}px`;
  }
  hide() {
    this.element?.classList.remove("show");
  }
  destroy() {
    this.element?.parentNode?.removeChild(this.element);
    this.element = null;
  }
};
var EffortStatusBar = class {
  constructor(options) {
    this.elements = /* @__PURE__ */ new Map();
    this.activeIndicator = null;
    this.renderGuard = new LatestRenderGuard();
    this.options = options;
  }
  setActiveIndicator(enabled) {
    if (!enabled) {
      this.removeActiveIndicator();
      return;
    }
    if (!this.activeIndicator) {
      this.activeIndicator = this.options.createItem();
      this.activeIndicator.classList.add("effort-counter-indicator");
      this.activeIndicator.setAttribute("aria-label", "WC-Indicator");
    }
    this.options.renderIndicator(this.activeIndicator);
  }
  setEntries(entries) {
    const elementIds = /* @__PURE__ */ new Set();
    for (const entry of entries) {
      elementIds.add(entry.id);
      let element = this.elements.get(entry.id);
      if (!element) {
        element = this.options.createItem();
        element.classList.add("effort-counter-status-item");
        element.setAttribute("aria-label", `WC: ${entry.title.trim()}`);
        this.elements.set(entry.id, element);
      }
      void this.refresh(entry);
    }
    for (const [id, element] of this.elements) {
      if (!elementIds.has(id)) {
        element.parentNode?.removeChild(element);
        this.elements.delete(id);
      }
    }
  }
  async refresh(entry) {
    const element = this.elements.get(entry.id);
    if (!element) return;
    const value = this.options.getValue(entry);
    if (!(value instanceof Promise)) {
      this.renderFinal(entry, element, value);
      return;
    }
    const version = this.renderGuard.begin();
    this.renderLoading(entry, element);
    const resolved = await value;
    if (!this.renderGuard.isCurrent(version) || !this.elements.has(entry.id)) {
      return;
    }
    this.renderFinal(entry, element, resolved);
  }
  destroy() {
    for (const element of this.elements.values()) {
      element.parentNode?.removeChild(element);
    }
    this.elements.clear();
    this.removeActiveIndicator();
    this.options.tooltip.destroy();
  }
  renderFinal(entry, element, value) {
    const style = this.options.style();
    renderEntrySpans(
      element,
      buildEntrySpans(entry, formatStatusBarValue(value), style),
      style
    );
    const tooltipContent = this.options.getTooltip(entry, value);
    element.onmouseenter = (event) => {
      this.options.tooltip.show(element, tooltipContent, event);
    };
    element.onmouseleave = () => {
      this.options.tooltip.hide();
    };
  }
  renderLoading(entry, element) {
    const style = this.options.style();
    renderEntrySpans(element, buildEntrySpans(entry, "...", style), style);
  }
  removeActiveIndicator() {
    this.activeIndicator?.parentNode?.removeChild(this.activeIndicator);
    this.activeIndicator = null;
  }
};

// src/settings.ts
var DEFAULT_SETTINGS = {
  statusBarEntries: [],
  fontSize: 14,
  dataFontSize: 14,
  indicatorFontSize: 10,
  fontColor: "#dcddde",
  backgroundColor: "transparent",
  showActiveIndicator: true
};
var RANGE_OPTIONS = {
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
var DISPLAY_OPTIONS = {
  total: "Total",
  activeAverage: "Active Average",
  pace: "Pace",
  note: "Note",
  vault: "Vault"
};
var AVERAGE_INTERVAL_OPTIONS = {
  session: "Session",
  minute: "Minute",
  hour: "Hour",
  day: "Day",
  week: "Week",
  month: "Month",
  year: "Year"
};
function sortStatusBarEntries(entries) {
  return [...entries].sort((a, b) => a.order - b.order);
}
function reorderStatusBarEntries(entries, draggedId, targetId) {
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
function removeStatusBarEntry(entries, id) {
  return entries.filter((entry) => entry.id !== id).map((entry, index) => ({ ...entry, order: index }));
}
function createStatusBarEntry(id, order) {
  return {
    id,
    title: "Words: ",
    type: "count",
    range: "day",
    displayType: "total",
    order
  };
}

// src/settings-tab.ts
var import_obsidian = require("obsidian");

// src/uuid.ts
function generateUUID() {
  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, function(c) {
    const r = Math.random() * 16 | 0;
    const v = c === "x" ? r : r & 3 | 8;
    return v.toString(16);
  });
}

// src/settings-tab.ts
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
    await this.plugin.saveAndApplySettings();
  }
  display() {
    const { containerEl } = this;
    containerEl.empty();
    containerEl.createEl("h2", { text: "Effort Counter Settings" });
    new import_obsidian.Setting(containerEl).setName("Database Status").setDesc("Check and initialize database.json").addButton(
      (button) => button.setButtonText("Check Database").onClick(async () => {
        try {
          const created = await this.plugin.initializeDatabase();
          new import_obsidian.Notice(
            created ? "Database created successfully" : "Database already exists"
          );
        } catch {
          new import_obsidian.Notice("Failed to create database");
        }
      })
    );
    new import_obsidian.Setting(containerEl).setName("Import/Export Database").setDesc("Backup or restore your word count data").addButton(
      (button) => button.setButtonText("Export").onClick(async () => {
        const data = this.plugin.exportDatabaseJson();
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
          if (!file) return;
          const text = await file.text();
          try {
            await this.plugin.importDatabaseJson(text);
            new import_obsidian.Notice("Database imported successfully");
          } catch {
            new import_obsidian.Notice("Failed to import: Invalid JSON file");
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
        await this.plugin.saveAndApplySettings();
      })
    );
    new import_obsidian.Setting(containerEl).setName("Data Font Size").setDesc("Status bar data/number font size in pixels").addText(
      (text) => text.setPlaceholder("14").setValue(String(this.plugin.settings.dataFontSize)).onChange(async (value) => {
        const size = this.parsePixelSize(value, 14, 8, 64);
        if (size === null) return;
        this.plugin.settings.dataFontSize = size;
        await this.plugin.saveAndApplySettings();
      })
    );
    new import_obsidian.Setting(containerEl).setName("Font Color").setDesc("Status bar text color").addText(
      (text) => text.setPlaceholder("#dcddde").setValue(this.plugin.settings.fontColor).onChange(async (value) => {
        await this.updateColorSetting(
          value,
          DEFAULT_SETTINGS.fontColor,
          (nextValue) => {
            this.plugin.settings.fontColor = nextValue;
          }
        );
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
        await this.plugin.saveAndApplySettings();
      })
    );
    if (this.plugin.settings.showActiveIndicator) {
      new import_obsidian.Setting(containerEl).setName("Indicator Font Size").setDesc("Active indicator icon size in pixels").addText(
        (text) => text.setPlaceholder("10").setValue(String(this.plugin.settings.indicatorFontSize)).onChange(async (value) => {
          const size = this.parsePixelSize(value, 10, 4, 32);
          if (size === null) return;
          this.plugin.settings.indicatorFontSize = size;
          await this.plugin.saveAndApplySettings();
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
      (button) => button.setButtonText("+ Add Entry").onClick(async () => {
        const newEntry = createStatusBarEntry(
          generateUUID(),
          this.plugin.settings.statusBarEntries.length
        );
        this.plugin.settings.statusBarEntries.push(newEntry);
        await this.plugin.saveAndApplySettings();
        this.display();
      })
    );
  }
  displayStatusBarEntries(container) {
    container.empty();
    const sortedEntries = [
      ...this.plugin.settings.statusBarEntries
    ].sort((a, b) => a.order - b.order);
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
          this.plugin.settings.statusBarEntries = reorderStatusBarEntries(
            this.plugin.settings.statusBarEntries,
            this.draggedEntry.id,
            entry.id
          );
          await this.plugin.saveAndApplySettings();
          this.display();
        }
      });
      const titleField = entryRow.createDiv();
      titleField.createEl("label", { text: "Title" });
      const titleInput = titleField.createEl("input", { type: "text" });
      titleInput.value = entry.title;
      titleInput.addEventListener("change", async () => {
        entry.title = titleInput.value;
        await this.plugin.saveAndApplySettings();
      });
      const rangeField = entryRow.createDiv();
      const isRangeDisabled = entry.displayType === "note" || entry.displayType === "vault";
      if (isRangeDisabled) {
        rangeField.addClass("field-disabled");
      }
      rangeField.createEl("label", { text: "Range" });
      const rangeSelect = rangeField.createEl("select");
      rangeSelect.disabled = isRangeDisabled;
      for (const [value, label] of Object.entries(RANGE_OPTIONS)) {
        const option = rangeSelect.createEl("option", { value, text: label });
        if (value === entry.range) option.selected = true;
      }
      rangeSelect.addEventListener("change", async () => {
        entry.range = rangeSelect.value;
        await this.plugin.saveAndApplySettings();
      });
      const displayField = entryRow.createDiv();
      displayField.createEl("label", { text: "Display Type" });
      const displaySelect = displayField.createEl("select");
      for (const [value, label] of Object.entries(DISPLAY_OPTIONS)) {
        const option = displaySelect.createEl("option", { value, text: label });
        if (value === entry.displayType) option.selected = true;
      }
      displaySelect.addEventListener("change", async () => {
        entry.displayType = displaySelect.value;
        await this.plugin.saveAndApplySettings();
        this.display();
      });
      const intervalField = entryRow.createDiv();
      if (entry.displayType === "activeAverage") {
        intervalField.createEl("label", { text: "Interval" });
        const intervalSelect = intervalField.createEl("select");
        for (const [value, label] of Object.entries(
          AVERAGE_INTERVAL_OPTIONS
        )) {
          const option = intervalSelect.createEl("option", {
            value,
            text: label
          });
          if (value === (entry.averageInterval || "day"))
            option.selected = true;
        }
        intervalSelect.addEventListener("change", async () => {
          entry.averageInterval = intervalSelect.value;
          await this.plugin.saveAndApplySettings();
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
        await this.plugin.saveAndApplySettings();
      });
      const deleteBtn = entryRow.createEl("button", {
        text: "\xD7",
        cls: "delete-btn"
      });
      deleteBtn.addEventListener("click", async () => {
        this.plugin.settings.statusBarEntries = removeStatusBarEntry(
          this.plugin.settings.statusBarEntries,
          entry.id
        );
        await this.plugin.saveAndApplySettings();
        this.display();
      });
    }
  }
};

// src/word-diff.ts
var WordDiffTracker = class {
  constructor(clock, pasteWindowMs = 1e3) {
    this.baselines = /* @__PURE__ */ new Map();
    this.baselineWordCounts = /* @__PURE__ */ new Map();
    this.pendingEffort = 0;
    this.pasteIgnoreUntil = -1;
    this.clock = clock;
    this.pasteWindowMs = pasteWindowMs;
  }
  initialize(snapshots) {
    this.baselines.clear();
    this.baselineWordCounts.clear();
    for (const snapshot of snapshots) {
      this.setBaseline(snapshot.fileId, snapshot.content);
    }
  }
  setBaseline(fileId, content) {
    this.baselines.set(fileId, content);
    this.baselineWordCounts.set(fileId, countWordsInText(content));
  }
  forget(fileId) {
    this.baselines.delete(fileId);
    this.baselineWordCounts.delete(fileId);
  }
  markPaste() {
    this.pasteIgnoreUntil = this.clock().getTime() + this.pasteWindowMs;
  }
  isRecentPaste() {
    return this.clock().getTime() <= this.pasteIgnoreUntil;
  }
  getPendingEffort() {
    return this.pendingEffort;
  }
  takePendingEffort() {
    const pendingEffort = this.pendingEffort;
    this.pendingEffort = 0;
    return pendingEffort;
  }
  observeEditor(fileId, content) {
    const baseline = this.baselines.get(fileId);
    if (baseline === void 0) {
      this.setBaseline(fileId, content);
      return 0;
    }
    const currentCount = countWordsInText(content);
    if (this.isRecentPaste()) {
      this.setBaseline(fileId, content);
      return 0;
    }
    const previousCount = this.baselineWordCounts.get(fileId) ?? countWordsInText(baseline);
    const delta = currentCount - previousCount;
    this.setBaseline(fileId, content);
    if (delta <= 0) return 0;
    this.pendingEffort += delta;
    return delta;
  }
};

// src/main.ts
var EffortCounterPlugin = class extends import_obsidian2.Plugin {
  constructor() {
    super(...arguments);
    this.database = {};
    this.selectedTextWordCount = null;
    this.lastFlushSuccess = true;
    this.leafIds = /* @__PURE__ */ new WeakMap();
  }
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
      renderIndicator: (element) => this.renderActiveIndicator(element)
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
    this.registerDomEvent(document, "beforeinput", (event) => {
      if (event.inputType === "insertFromPaste") {
        this.tracker.markPaste();
      }
    });
    this.registerEvent(
      this.app.workspace.on(
        "editor-change",
        (editor, view) => {
          if (view instanceof import_obsidian2.MarkdownView) {
            this.handleEditorChange(editor, view);
          }
        }
      )
    );
    this.registerInterval(
      window.setInterval(() => {
        const activeView = this.app.workspace.getActiveViewOfType(import_obsidian2.MarkdownView);
        if (activeView) {
          this.handleSelectionChange(activeView.editor, activeView);
        }
      }, 100)
    );
    this.registerEvent(
      this.app.workspace.on("file-open", (file) => {
        if (!file) return;
        const view = this.app.workspace.getActiveViewOfType(import_obsidian2.MarkdownView);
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
      }, 5 * 60 * 1e3)
    );
    this.registerInterval(
      window.setInterval(() => {
        this.checkMidnight();
      }, 60 * 1e3)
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
        showActiveIndicator: true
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
  async initializeDatabase() {
    const existed = await this.databaseStore.exists();
    if (!existed) {
      await this.databaseStore.initialize();
    }
    return !existed;
  }
  exportDatabaseJson() {
    return JSON.stringify(this.database, null, 2);
  }
  async importDatabaseJson(text) {
    const database = this.databaseStore.importJson(text);
    this.database = database;
    await this.databaseStore.save(database);
    this.refreshAll();
  }
  async loadDatabase() {
    try {
      this.database = await this.databaseStore.load();
    } catch (error) {
      console.error("Failed to load word count database:", error);
      new import_obsidian2.Notice("Failed to load word count database");
    }
  }
  initializeTrackers() {
    const snapshots = [];
    this.app.workspace.iterateAllLeaves((leaf) => {
      const view = leaf.view;
      if (view instanceof import_obsidian2.MarkdownView) {
        snapshots.push({
          fileId: this.getTrackingId(view),
          content: view.editor.getValue()
        });
      }
    });
    this.tracker.initialize(snapshots);
  }
  getTrackingId(view) {
    if (view.file?.path) return view.file.path;
    const leaf = view.leaf;
    let id = this.leafIds.get(leaf);
    if (!id) {
      id = generateUUID();
      this.leafIds.set(leaf, id);
    }
    return id;
  }
  getActiveNote() {
    const view = this.app.workspace.getActiveViewOfType(import_obsidian2.MarkdownView);
    if (!view?.file) return null;
    return {
      fileId: view.file.path,
      content: view.editor.getValue()
    };
  }
  getVaultFiles() {
    return this.app.vault.getMarkdownFiles().map((file) => ({
      path: file.path,
      read: () => this.app.vault.cachedRead(file)
    }));
  }
  handleEditorChange(editor, view) {
    const fileId = this.getTrackingId(view);
    const content = editor.getValue();
    const delta = this.tracker.observeEditor(fileId, content);
    this.vaultCounts.notifyContentChanged();
    if (delta > 0) {
      this.refreshAll();
    }
  }
  handleSelectionChange(editor, view) {
    const selection = editor.getSelection();
    const selectedTextWordCount = selection ? countWordsInText(selection) : null;
    if (this.selectedTextWordCount !== selectedTextWordCount) {
      this.selectedTextWordCount = selectedTextWordCount;
      this.refreshAll();
    }
  }
  checkMidnight() {
    const now = systemClock();
    const lastFlush = new Date(this.lastFlushTime);
    if (isDifferentLocalDay(now, lastFlush)) {
      void this.flushToDatabase();
    }
  }
  async flushToDatabase() {
    var _a;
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
            (now.getTime() - this.sessionStartTime) / 1e3
          )
        }
      };
      const dateKey = localDateKey(new Date(sessionData.start));
      (_a = this.database)[dateKey] ?? (_a[dateKey] = []);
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
      new import_obsidian2.Notice("Failed to save word count data");
    }
  }
  getStatusBarStyle() {
    return {
      fontSize: this.settings.fontSize,
      dataFontSize: this.settings.dataFontSize,
      fontColor: this.settings.fontColor,
      backgroundColor: this.settings.backgroundColor
    };
  }
  renderActiveIndicator(element) {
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
    element.onmouseenter = (event) => {
      this.tooltip.show(element, tooltipContent, event);
    };
    element.onmouseleave = () => {
      this.tooltip.hide();
    };
  }
  computeValue(entry) {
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
            currentSessionId: this.currentSession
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
          currentSessionId: this.currentSession
        });
      case "pace":
        return effortPace(this.database, entry.range, {
          pendingEffort,
          clock: systemClock
        });
      default:
        return 0;
    }
  }
  generateTooltip(entry, value) {
    if (value === null) return "No data available";
    const lines = [
      `${formatEffortNumberWithCommas(value)} words`,
      `Display: ${entry.displayType}`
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
};
//# sourceMappingURL=data:application/json;base64,ewogICJ2ZXJzaW9uIjogMywKICAic291cmNlcyI6IFsibWFpbi50cyIsICJkYXRhYmFzZS50cyIsICJkYXRhYmFzZS1zdG9yZS50cyIsICJlZmZvcnQtaW50ZXJ2YWxzLnRzIiwgImVmZm9ydC1zdGF0cy50cyIsICJ3b3JkLWNvdW50LnRzIiwgImNvdW50ZXJzLnRzIiwgInN0YXR1cy1iYXIudHMiLCAic2V0dGluZ3MudHMiLCAic2V0dGluZ3MtdGFiLnRzIiwgInV1aWQudHMiLCAid29yZC1kaWZmLnRzIl0sCiAgInNvdXJjZXNDb250ZW50IjogWyJpbXBvcnQge1xuICBFZGl0b3IsXG4gIE1hcmtkb3duRmlsZUluZm8sXG4gIE1hcmtkb3duVmlldyxcbiAgTm90aWNlLFxuICBQbHVnaW4sXG59IGZyb20gXCJvYnNpZGlhblwiO1xuaW1wb3J0IHR5cGUgeyBEYXRhYmFzZVNjaGVtYSB9IGZyb20gXCIuL2RhdGFiYXNlLnRzXCI7XG5pbXBvcnQgeyBWYXVsdERhdGFiYXNlU3RvcmUgfSBmcm9tIFwiLi9kYXRhYmFzZS1zdG9yZS50c1wiO1xuaW1wb3J0IHtcbiAgaXNEaWZmZXJlbnRMb2NhbERheSxcbiAgbG9jYWxEYXRlS2V5LFxuICBzeXN0ZW1DbG9jayxcbiAgY29sbGVjdEVmZm9ydFNlc3Npb25zLFxuICB0eXBlIEVmZm9ydFJhbmdlLFxufSBmcm9tIFwiLi9lZmZvcnQtaW50ZXJ2YWxzLnRzXCI7XG5pbXBvcnQge1xuICBhY3RpdmVFZmZvcnRBdmVyYWdlLFxuICBlZmZvcnRQYWNlLFxuICBmb3JtYXRFZmZvcnROdW1iZXJXaXRoQ29tbWFzLFxuICB0b3RhbEVmZm9ydCxcbn0gZnJvbSBcIi4vZWZmb3J0LXN0YXRzLnRzXCI7XG5pbXBvcnQgeyBoaWdoZXN0RWZmb3J0RGF5IH0gZnJvbSBcIi4vZWZmb3J0LWludGVydmFscy50c1wiO1xuaW1wb3J0IHtcbiAgTm90ZVdvcmRDb3VudFByb3ZpZGVyLFxuICBWYXVsdFdvcmRDb3VudFByb3ZpZGVyLFxuICB0eXBlIE5vdGVDb250ZW50LFxuICB0eXBlIFZhdWx0RmlsZSxcbn0gZnJvbSBcIi4vY291bnRlcnMudHNcIjtcbmltcG9ydCB7IEVmZm9ydFN0YXR1c0JhciwgRWZmb3J0VG9vbHRpcCB9IGZyb20gXCIuL3N0YXR1cy1iYXIudHNcIjtcbmltcG9ydCB7XG4gIHNvcnRTdGF0dXNCYXJFbnRyaWVzLFxuICB0eXBlIFBsdWdpblNldHRpbmdzLFxuICB0eXBlIFN0YXR1c0JhckVudHJ5LFxufSBmcm9tIFwiLi9zZXR0aW5ncy50c1wiO1xuaW1wb3J0IHsgRWZmb3J0Q291bnRlclNldHRpbmdUYWIgfSBmcm9tIFwiLi9zZXR0aW5ncy10YWIudHNcIjtcbmltcG9ydCB7IFdvcmREaWZmVHJhY2tlciwgdHlwZSBGaWxlQ29udGVudFNuYXBzaG90IH0gZnJvbSBcIi4vd29yZC1kaWZmLnRzXCI7XG5pbXBvcnQgeyBjb3VudFdvcmRzSW5UZXh0IH0gZnJvbSBcIi4vd29yZC1jb3VudC50c1wiO1xuaW1wb3J0IHsgZ2VuZXJhdGVVVUlEIH0gZnJvbSBcIi4vdXVpZC50c1wiO1xuXG5leHBvcnQgZGVmYXVsdCBjbGFzcyBFZmZvcnRDb3VudGVyUGx1Z2luIGV4dGVuZHMgUGx1Z2luIHtcbiAgc2V0dGluZ3MhOiBQbHVnaW5TZXR0aW5ncztcbiAgZGF0YWJhc2U6IERhdGFiYXNlU2NoZW1hID0ge307XG4gIHNlbGVjdGVkVGV4dFdvcmRDb3VudDogbnVtYmVyIHwgbnVsbCA9IG51bGw7XG5cbiAgcHJpdmF0ZSBkYXRhYmFzZVN0b3JlITogVmF1bHREYXRhYmFzZVN0b3JlO1xuICBwcml2YXRlIHRyYWNrZXIhOiBXb3JkRGlmZlRyYWNrZXI7XG4gIHByaXZhdGUgbm90ZUNvdW50cyE6IE5vdGVXb3JkQ291bnRQcm92aWRlcjtcbiAgcHJpdmF0ZSB2YXVsdENvdW50cyE6IFZhdWx0V29yZENvdW50UHJvdmlkZXI7XG4gIHByaXZhdGUgc3RhdHVzQmFyITogRWZmb3J0U3RhdHVzQmFyO1xuICBwcml2YXRlIHRvb2x0aXAhOiBFZmZvcnRUb29sdGlwO1xuICBwcml2YXRlIGN1cnJlbnRTZXNzaW9uITogc3RyaW5nO1xuICBwcml2YXRlIHNlc3Npb25TdGFydFRpbWUhOiBudW1iZXI7XG4gIHByaXZhdGUgbGFzdEZsdXNoVGltZSE6IG51bWJlcjtcbiAgcHJpdmF0ZSBsYXN0Rmx1c2hTdWNjZXNzID0gdHJ1ZTtcbiAgcHJpdmF0ZSBsZWFmSWRzID0gbmV3IFdlYWtNYXA8b2JqZWN0LCBzdHJpbmc+KCk7XG5cbiAgYXN5bmMgb25sb2FkKCkge1xuICAgIGF3YWl0IHRoaXMubG9hZFNldHRpbmdzKCk7XG5cbiAgICB0aGlzLmRhdGFiYXNlU3RvcmUgPSBuZXcgVmF1bHREYXRhYmFzZVN0b3JlKFxuICAgICAgdGhpcy5hcHAudmF1bHQuYWRhcHRlcixcbiAgICAgIGAke3RoaXMubWFuaWZlc3QuZGlyfS9kYXRhYmFzZS5qc29uYFxuICAgICk7XG4gICAgdGhpcy50cmFja2VyID0gbmV3IFdvcmREaWZmVHJhY2tlcihzeXN0ZW1DbG9jayk7XG4gICAgdGhpcy5ub3RlQ291bnRzID0gbmV3IE5vdGVXb3JkQ291bnRQcm92aWRlcihcbiAgICAgICgpID0+IHRoaXMuZ2V0QWN0aXZlTm90ZSgpLFxuICAgICAgc3lzdGVtQ2xvY2tcbiAgICApO1xuICAgIHRoaXMudmF1bHRDb3VudHMgPSBuZXcgVmF1bHRXb3JkQ291bnRQcm92aWRlcihcbiAgICAgICgpID0+IHRoaXMuZ2V0VmF1bHRGaWxlcygpLFxuICAgICAgc3lzdGVtQ2xvY2tcbiAgICApO1xuICAgIHRoaXMudG9vbHRpcCA9IG5ldyBFZmZvcnRUb29sdGlwKGRvY3VtZW50KTtcbiAgICB0aGlzLnN0YXR1c0JhciA9IG5ldyBFZmZvcnRTdGF0dXNCYXIoe1xuICAgICAgZG9jdW1lbnQsXG4gICAgICBjcmVhdGVJdGVtOiAoKSA9PiB0aGlzLmFkZFN0YXR1c0Jhckl0ZW0oKSxcbiAgICAgIHRvb2x0aXA6IHRoaXMudG9vbHRpcCxcbiAgICAgIHN0eWxlOiAoKSA9PiB0aGlzLmdldFN0YXR1c0JhclN0eWxlKCksXG4gICAgICBnZXRWYWx1ZTogKGVudHJ5KSA9PiB0aGlzLmNvbXB1dGVWYWx1ZShlbnRyeSksXG4gICAgICBnZXRUb29sdGlwOiAoZW50cnksIHZhbHVlKSA9PiB0aGlzLmdlbmVyYXRlVG9vbHRpcChlbnRyeSwgdmFsdWUpLFxuICAgICAgcmVuZGVySW5kaWNhdG9yOiAoZWxlbWVudCkgPT4gdGhpcy5yZW5kZXJBY3RpdmVJbmRpY2F0b3IoZWxlbWVudCksXG4gICAgfSk7XG5cbiAgICBhd2FpdCB0aGlzLmxvYWREYXRhYmFzZSgpO1xuXG4gICAgdGhpcy5jdXJyZW50U2Vzc2lvbiA9IGdlbmVyYXRlVVVJRCgpO1xuICAgIHRoaXMuc2Vzc2lvblN0YXJ0VGltZSA9IHN5c3RlbUNsb2NrKCkuZ2V0VGltZSgpO1xuICAgIHRoaXMubGFzdEZsdXNoVGltZSA9IHN5c3RlbUNsb2NrKCkuZ2V0VGltZSgpO1xuXG4gICAgdGhpcy5pbml0aWFsaXplVHJhY2tlcnMoKTtcbiAgICB0aGlzLmFwcGx5U2V0dGluZ3MoKTtcblxuICAgIHRoaXMucmVnaXN0ZXJEb21FdmVudChkb2N1bWVudCwgXCJwYXN0ZVwiLCAoKSA9PiB7XG4gICAgICB0aGlzLnRyYWNrZXIubWFya1Bhc3RlKCk7XG4gICAgfSk7XG5cbiAgICB0aGlzLnJlZ2lzdGVyRG9tRXZlbnQoZG9jdW1lbnQsIFwiYmVmb3JlaW5wdXRcIiwgKGV2ZW50OiBJbnB1dEV2ZW50KSA9PiB7XG4gICAgICBpZiAoZXZlbnQuaW5wdXRUeXBlID09PSBcImluc2VydEZyb21QYXN0ZVwiKSB7XG4gICAgICAgIHRoaXMudHJhY2tlci5tYXJrUGFzdGUoKTtcbiAgICAgIH1cbiAgICB9KTtcblxuICAgIHRoaXMucmVnaXN0ZXJFdmVudChcbiAgICAgIHRoaXMuYXBwLndvcmtzcGFjZS5vbihcbiAgICAgICAgXCJlZGl0b3ItY2hhbmdlXCIsXG4gICAgICAgIChlZGl0b3I6IEVkaXRvciwgdmlldzogTWFya2Rvd25WaWV3IHwgTWFya2Rvd25GaWxlSW5mbykgPT4ge1xuICAgICAgICAgIGlmICh2aWV3IGluc3RhbmNlb2YgTWFya2Rvd25WaWV3KSB7XG4gICAgICAgICAgICB0aGlzLmhhbmRsZUVkaXRvckNoYW5nZShlZGl0b3IsIHZpZXcpO1xuICAgICAgICAgIH1cbiAgICAgICAgfVxuICAgICAgKVxuICAgICk7XG5cbiAgICB0aGlzLnJlZ2lzdGVySW50ZXJ2YWwoXG4gICAgICB3aW5kb3cuc2V0SW50ZXJ2YWwoKCkgPT4ge1xuICAgICAgICBjb25zdCBhY3RpdmVWaWV3ID0gdGhpcy5hcHAud29ya3NwYWNlLmdldEFjdGl2ZVZpZXdPZlR5cGUoTWFya2Rvd25WaWV3KTtcbiAgICAgICAgaWYgKGFjdGl2ZVZpZXcpIHtcbiAgICAgICAgICB0aGlzLmhhbmRsZVNlbGVjdGlvbkNoYW5nZShhY3RpdmVWaWV3LmVkaXRvciwgYWN0aXZlVmlldyk7XG4gICAgICAgIH1cbiAgICAgIH0sIDEwMClcbiAgICApO1xuXG4gICAgdGhpcy5yZWdpc3RlckV2ZW50KFxuICAgICAgdGhpcy5hcHAud29ya3NwYWNlLm9uKFwiZmlsZS1vcGVuXCIsIChmaWxlKSA9PiB7XG4gICAgICAgIGlmICghZmlsZSkgcmV0dXJuO1xuXG4gICAgICAgIGNvbnN0IHZpZXcgPSB0aGlzLmFwcC53b3Jrc3BhY2UuZ2V0QWN0aXZlVmlld09mVHlwZShNYXJrZG93blZpZXcpO1xuICAgICAgICBpZiAodmlldykge1xuICAgICAgICAgIHRoaXMudHJhY2tlci5zZXRCYXNlbGluZShmaWxlLnBhdGgsIHZpZXcuZWRpdG9yLmdldFZhbHVlKCkpO1xuICAgICAgICAgIHRoaXMuc2VsZWN0ZWRUZXh0V29yZENvdW50ID0gbnVsbDtcbiAgICAgICAgICB0aGlzLnJlZnJlc2hBbGwoKTtcbiAgICAgICAgfVxuICAgICAgfSlcbiAgICApO1xuXG4gICAgdGhpcy5yZWdpc3RlckV2ZW50KFxuICAgICAgdGhpcy5hcHAudmF1bHQub24oXCJjcmVhdGVcIiwgKCkgPT4gdGhpcy5yZWZyZXNoQWxsKCkpXG4gICAgKTtcbiAgICB0aGlzLnJlZ2lzdGVyRXZlbnQoXG4gICAgICB0aGlzLmFwcC52YXVsdC5vbihcImRlbGV0ZVwiLCAoKSA9PiB0aGlzLnJlZnJlc2hBbGwoKSlcbiAgICApO1xuICAgIHRoaXMucmVnaXN0ZXJFdmVudChcbiAgICAgIHRoaXMuYXBwLnZhdWx0Lm9uKFwicmVuYW1lXCIsICgpID0+IHRoaXMucmVmcmVzaEFsbCgpKVxuICAgICk7XG5cbiAgICB0aGlzLnJlZ2lzdGVySW50ZXJ2YWwoXG4gICAgICB3aW5kb3cuc2V0SW50ZXJ2YWwoKCkgPT4ge1xuICAgICAgICB2b2lkIHRoaXMuZmx1c2hUb0RhdGFiYXNlKCk7XG4gICAgICB9LCA1ICogNjAgKiAxMDAwKVxuICAgICk7XG5cbiAgICB0aGlzLnJlZ2lzdGVySW50ZXJ2YWwoXG4gICAgICB3aW5kb3cuc2V0SW50ZXJ2YWwoKCkgPT4ge1xuICAgICAgICB0aGlzLmNoZWNrTWlkbmlnaHQoKTtcbiAgICAgIH0sIDYwICogMTAwMClcbiAgICApO1xuXG4gICAgdGhpcy5hZGRTZXR0aW5nVGFiKG5ldyBFZmZvcnRDb3VudGVyU2V0dGluZ1RhYih0aGlzLmFwcCwgdGhpcykpO1xuICAgIHRoaXMucmVnaXN0ZXIoKCkgPT4ge1xuICAgICAgdm9pZCB0aGlzLmZsdXNoVG9EYXRhYmFzZSgpO1xuICAgIH0pO1xuICB9XG5cbiAgb251bmxvYWQoKSB7XG4gICAgdGhpcy5zdGF0dXNCYXI/LmRlc3Ryb3koKTtcbiAgfVxuXG4gIGFzeW5jIGxvYWRTZXR0aW5ncygpIHtcbiAgICB0aGlzLnNldHRpbmdzID0gT2JqZWN0LmFzc2lnbihcbiAgICAgIHt9LFxuICAgICAge1xuICAgICAgICBzdGF0dXNCYXJFbnRyaWVzOiBbXSxcbiAgICAgICAgZm9udFNpemU6IDE0LFxuICAgICAgICBkYXRhRm9udFNpemU6IDE0LFxuICAgICAgICBpbmRpY2F0b3JGb250U2l6ZTogMTAsXG4gICAgICAgIGZvbnRDb2xvcjogXCIjZGNkZGRlXCIsXG4gICAgICAgIGJhY2tncm91bmRDb2xvcjogXCJ0cmFuc3BhcmVudFwiLFxuICAgICAgICBzaG93QWN0aXZlSW5kaWNhdG9yOiB0cnVlLFxuICAgICAgfSxcbiAgICAgIGF3YWl0IHRoaXMubG9hZERhdGEoKVxuICAgICk7XG4gIH1cblxuICBhc3luYyBzYXZlU2V0dGluZ3MoKSB7XG4gICAgYXdhaXQgdGhpcy5zYXZlRGF0YSh0aGlzLnNldHRpbmdzKTtcbiAgfVxuXG4gIGFzeW5jIHNhdmVBbmRBcHBseVNldHRpbmdzKCkge1xuICAgIGF3YWl0IHRoaXMuc2F2ZVNldHRpbmdzKCk7XG4gICAgdGhpcy5hcHBseVNldHRpbmdzKCk7XG4gIH1cblxuICBhcHBseVNldHRpbmdzKCkge1xuICAgIHRoaXMuc3RhdHVzQmFyPy5zZXRBY3RpdmVJbmRpY2F0b3IodGhpcy5zZXR0aW5ncy5zaG93QWN0aXZlSW5kaWNhdG9yKTtcbiAgICB0aGlzLnN0YXR1c0Jhcj8uc2V0RW50cmllcyhzb3J0U3RhdHVzQmFyRW50cmllcyhcbiAgICAgIHRoaXMuc2V0dGluZ3Muc3RhdHVzQmFyRW50cmllc1xuICAgICkpO1xuICB9XG5cbiAgcmVmcmVzaEFsbCgpIHtcbiAgICB0aGlzLmFwcGx5U2V0dGluZ3MoKTtcbiAgfVxuXG4gIGFzeW5jIGluaXRpYWxpemVEYXRhYmFzZSgpOiBQcm9taXNlPGJvb2xlYW4+IHtcbiAgICBjb25zdCBleGlzdGVkID0gYXdhaXQgdGhpcy5kYXRhYmFzZVN0b3JlLmV4aXN0cygpO1xuICAgIGlmICghZXhpc3RlZCkge1xuICAgICAgYXdhaXQgdGhpcy5kYXRhYmFzZVN0b3JlLmluaXRpYWxpemUoKTtcbiAgICB9XG4gICAgcmV0dXJuICFleGlzdGVkO1xuICB9XG5cbiAgZXhwb3J0RGF0YWJhc2VKc29uKCk6IHN0cmluZyB7XG4gICAgcmV0dXJuIEpTT04uc3RyaW5naWZ5KHRoaXMuZGF0YWJhc2UsIG51bGwsIDIpO1xuICB9XG5cbiAgYXN5bmMgaW1wb3J0RGF0YWJhc2VKc29uKHRleHQ6IHN0cmluZyk6IFByb21pc2U8dm9pZD4ge1xuICAgIGNvbnN0IGRhdGFiYXNlID0gdGhpcy5kYXRhYmFzZVN0b3JlLmltcG9ydEpzb24odGV4dCk7XG4gICAgdGhpcy5kYXRhYmFzZSA9IGRhdGFiYXNlO1xuICAgIGF3YWl0IHRoaXMuZGF0YWJhc2VTdG9yZS5zYXZlKGRhdGFiYXNlKTtcbiAgICB0aGlzLnJlZnJlc2hBbGwoKTtcbiAgfVxuXG4gIHByaXZhdGUgYXN5bmMgbG9hZERhdGFiYXNlKCkge1xuICAgIHRyeSB7XG4gICAgICB0aGlzLmRhdGFiYXNlID0gYXdhaXQgdGhpcy5kYXRhYmFzZVN0b3JlLmxvYWQoKTtcbiAgICB9IGNhdGNoIChlcnJvcikge1xuICAgICAgY29uc29sZS5lcnJvcihcIkZhaWxlZCB0byBsb2FkIHdvcmQgY291bnQgZGF0YWJhc2U6XCIsIGVycm9yKTtcbiAgICAgIG5ldyBOb3RpY2UoXCJGYWlsZWQgdG8gbG9hZCB3b3JkIGNvdW50IGRhdGFiYXNlXCIpO1xuICAgIH1cbiAgfVxuXG4gIHByaXZhdGUgaW5pdGlhbGl6ZVRyYWNrZXJzKCkge1xuICAgIGNvbnN0IHNuYXBzaG90czogRmlsZUNvbnRlbnRTbmFwc2hvdFtdID0gW107XG4gICAgdGhpcy5hcHAud29ya3NwYWNlLml0ZXJhdGVBbGxMZWF2ZXMoKGxlYWYpID0+IHtcbiAgICAgIGNvbnN0IHZpZXcgPSBsZWFmLnZpZXc7XG4gICAgICBpZiAodmlldyBpbnN0YW5jZW9mIE1hcmtkb3duVmlldykge1xuICAgICAgICBzbmFwc2hvdHMucHVzaCh7XG4gICAgICAgICAgZmlsZUlkOiB0aGlzLmdldFRyYWNraW5nSWQodmlldyksXG4gICAgICAgICAgY29udGVudDogdmlldy5lZGl0b3IuZ2V0VmFsdWUoKSxcbiAgICAgICAgfSk7XG4gICAgICB9XG4gICAgfSk7XG4gICAgdGhpcy50cmFja2VyLmluaXRpYWxpemUoc25hcHNob3RzKTtcbiAgfVxuXG4gIHByaXZhdGUgZ2V0VHJhY2tpbmdJZCh2aWV3OiBNYXJrZG93blZpZXcpOiBzdHJpbmcge1xuICAgIGlmICh2aWV3LmZpbGU/LnBhdGgpIHJldHVybiB2aWV3LmZpbGUucGF0aDtcblxuICAgIGNvbnN0IGxlYWYgPSB2aWV3LmxlYWY7XG4gICAgbGV0IGlkID0gdGhpcy5sZWFmSWRzLmdldChsZWFmKTtcbiAgICBpZiAoIWlkKSB7XG4gICAgICBpZCA9IGdlbmVyYXRlVVVJRCgpO1xuICAgICAgdGhpcy5sZWFmSWRzLnNldChsZWFmLCBpZCk7XG4gICAgfVxuICAgIHJldHVybiBpZDtcbiAgfVxuXG4gIHByaXZhdGUgZ2V0QWN0aXZlTm90ZSgpOiBOb3RlQ29udGVudCB8IG51bGwge1xuICAgIGNvbnN0IHZpZXcgPSB0aGlzLmFwcC53b3Jrc3BhY2UuZ2V0QWN0aXZlVmlld09mVHlwZShNYXJrZG93blZpZXcpO1xuICAgIGlmICghdmlldz8uZmlsZSkgcmV0dXJuIG51bGw7XG5cbiAgICByZXR1cm4ge1xuICAgICAgZmlsZUlkOiB2aWV3LmZpbGUucGF0aCxcbiAgICAgIGNvbnRlbnQ6IHZpZXcuZWRpdG9yLmdldFZhbHVlKCksXG4gICAgfTtcbiAgfVxuXG4gIHByaXZhdGUgZ2V0VmF1bHRGaWxlcygpOiBWYXVsdEZpbGVbXSB7XG4gICAgcmV0dXJuIHRoaXMuYXBwLnZhdWx0LmdldE1hcmtkb3duRmlsZXMoKS5tYXAoKGZpbGUpID0+ICh7XG4gICAgICBwYXRoOiBmaWxlLnBhdGgsXG4gICAgICByZWFkOiAoKSA9PiB0aGlzLmFwcC52YXVsdC5jYWNoZWRSZWFkKGZpbGUpLFxuICAgIH0pKTtcbiAgfVxuXG4gIHByaXZhdGUgaGFuZGxlRWRpdG9yQ2hhbmdlKGVkaXRvcjogRWRpdG9yLCB2aWV3OiBNYXJrZG93blZpZXcpIHtcbiAgICBjb25zdCBmaWxlSWQgPSB0aGlzLmdldFRyYWNraW5nSWQodmlldyk7XG4gICAgY29uc3QgY29udGVudCA9IGVkaXRvci5nZXRWYWx1ZSgpO1xuICAgIGNvbnN0IGRlbHRhID0gdGhpcy50cmFja2VyLm9ic2VydmVFZGl0b3IoZmlsZUlkLCBjb250ZW50KTtcblxuICAgIHRoaXMudmF1bHRDb3VudHMubm90aWZ5Q29udGVudENoYW5nZWQoKTtcbiAgICBpZiAoZGVsdGEgPiAwKSB7XG4gICAgICB0aGlzLnJlZnJlc2hBbGwoKTtcbiAgICB9XG4gIH1cblxuICBwcml2YXRlIGhhbmRsZVNlbGVjdGlvbkNoYW5nZShlZGl0b3I6IEVkaXRvciwgdmlldzogTWFya2Rvd25WaWV3KSB7XG4gICAgY29uc3Qgc2VsZWN0aW9uID0gZWRpdG9yLmdldFNlbGVjdGlvbigpO1xuICAgIGNvbnN0IHNlbGVjdGVkVGV4dFdvcmRDb3VudCA9IHNlbGVjdGlvblxuICAgICAgPyBjb3VudFdvcmRzSW5UZXh0KHNlbGVjdGlvbilcbiAgICAgIDogbnVsbDtcblxuICAgIGlmICh0aGlzLnNlbGVjdGVkVGV4dFdvcmRDb3VudCAhPT0gc2VsZWN0ZWRUZXh0V29yZENvdW50KSB7XG4gICAgICB0aGlzLnNlbGVjdGVkVGV4dFdvcmRDb3VudCA9IHNlbGVjdGVkVGV4dFdvcmRDb3VudDtcbiAgICAgIHRoaXMucmVmcmVzaEFsbCgpO1xuICAgIH1cbiAgfVxuXG4gIHByaXZhdGUgY2hlY2tNaWRuaWdodCgpIHtcbiAgICBjb25zdCBub3cgPSBzeXN0ZW1DbG9jaygpO1xuICAgIGNvbnN0IGxhc3RGbHVzaCA9IG5ldyBEYXRlKHRoaXMubGFzdEZsdXNoVGltZSk7XG5cbiAgICBpZiAoaXNEaWZmZXJlbnRMb2NhbERheShub3csIGxhc3RGbHVzaCkpIHtcbiAgICAgIHZvaWQgdGhpcy5mbHVzaFRvRGF0YWJhc2UoKTtcbiAgICB9XG4gIH1cblxuICBwcml2YXRlIGFzeW5jIGZsdXNoVG9EYXRhYmFzZSgpIHtcbiAgICBjb25zdCBwZW5kaW5nRWZmb3J0ID0gdGhpcy50cmFja2VyLmdldFBlbmRpbmdFZmZvcnQoKTtcbiAgICBpZiAocGVuZGluZ0VmZm9ydCA9PT0gMCkgcmV0dXJuO1xuXG4gICAgdHJ5IHtcbiAgICAgIGNvbnN0IG5vdyA9IHN5c3RlbUNsb2NrKCk7XG4gICAgICBjb25zdCBzZXNzaW9uRGF0YSA9IHtcbiAgICAgICAgc2NoZW1hVmVyc2lvbjogMSxcbiAgICAgICAgc2Vzc2lvbjogdGhpcy5jdXJyZW50U2Vzc2lvbixcbiAgICAgICAgc3RhcnQ6IG5ldyBEYXRlKHRoaXMuc2Vzc2lvblN0YXJ0VGltZSkudG9JU09TdHJpbmcoKSxcbiAgICAgICAgdHlwZTogXCJjb3VudFwiLFxuICAgICAgICBtZXRyaWNzOiB7XG4gICAgICAgICAgd29yZENvdW50OiBwZW5kaW5nRWZmb3J0LFxuICAgICAgICAgIGR1cmF0aW9uOiBNYXRoLmZsb29yKFxuICAgICAgICAgICAgKG5vdy5nZXRUaW1lKCkgLSB0aGlzLnNlc3Npb25TdGFydFRpbWUpIC8gMTAwMFxuICAgICAgICAgICksXG4gICAgICAgIH0sXG4gICAgICB9O1xuXG4gICAgICBjb25zdCBkYXRlS2V5ID0gbG9jYWxEYXRlS2V5KG5ldyBEYXRlKHNlc3Npb25EYXRhLnN0YXJ0KSk7XG4gICAgICB0aGlzLmRhdGFiYXNlW2RhdGVLZXldID8/PSBbXTtcbiAgICAgIHRoaXMuZGF0YWJhc2VbZGF0ZUtleV0ucHVzaChzZXNzaW9uRGF0YSk7XG5cbiAgICAgIGF3YWl0IHRoaXMuZGF0YWJhc2VTdG9yZS5zYXZlKHRoaXMuZGF0YWJhc2UpO1xuXG4gICAgICB0aGlzLmxhc3RGbHVzaFN1Y2Nlc3MgPSB0cnVlO1xuICAgICAgdGhpcy5sYXN0Rmx1c2hUaW1lID0gbm93LmdldFRpbWUoKTtcbiAgICAgIHRoaXMudHJhY2tlci50YWtlUGVuZGluZ0VmZm9ydCgpO1xuXG4gICAgICB0aGlzLmN1cnJlbnRTZXNzaW9uID0gZ2VuZXJhdGVVVUlEKCk7XG4gICAgICB0aGlzLnNlc3Npb25TdGFydFRpbWUgPSBub3cuZ2V0VGltZSgpO1xuXG4gICAgICB0aGlzLnJlZnJlc2hBbGwoKTtcbiAgICB9IGNhdGNoIChlcnJvcikge1xuICAgICAgY29uc29sZS5lcnJvcihcIkZhaWxlZCB0byBmbHVzaCB0byBkYXRhYmFzZTpcIiwgZXJyb3IpO1xuICAgICAgdGhpcy5sYXN0Rmx1c2hTdWNjZXNzID0gZmFsc2U7XG4gICAgICB0aGlzLnJlZnJlc2hBbGwoKTtcbiAgICAgIG5ldyBOb3RpY2UoXCJGYWlsZWQgdG8gc2F2ZSB3b3JkIGNvdW50IGRhdGFcIik7XG4gICAgfVxuICB9XG5cbiAgcHJpdmF0ZSBnZXRTdGF0dXNCYXJTdHlsZSgpIHtcbiAgICByZXR1cm4ge1xuICAgICAgZm9udFNpemU6IHRoaXMuc2V0dGluZ3MuZm9udFNpemUsXG4gICAgICBkYXRhRm9udFNpemU6IHRoaXMuc2V0dGluZ3MuZGF0YUZvbnRTaXplLFxuICAgICAgZm9udENvbG9yOiB0aGlzLnNldHRpbmdzLmZvbnRDb2xvcixcbiAgICAgIGJhY2tncm91bmRDb2xvcjogdGhpcy5zZXR0aW5ncy5iYWNrZ3JvdW5kQ29sb3IsXG4gICAgfTtcbiAgfVxuXG4gIHByaXZhdGUgcmVuZGVyQWN0aXZlSW5kaWNhdG9yKGVsZW1lbnQ6IEhUTUxFbGVtZW50KSB7XG4gICAgY29uc3QgY29sb3IgPSB0aGlzLmxhc3RGbHVzaFN1Y2Nlc3MgPyBcIiNhNjhmZjdcIiA6IFwiI2ZmNDQ0NFwiO1xuICAgIGNvbnN0IGZsdXNoVGltZSA9IG5ldyBEYXRlKHRoaXMubGFzdEZsdXNoVGltZSk7XG4gICAgY29uc3QgaG91cnMgPSBTdHJpbmcoZmx1c2hUaW1lLmdldEhvdXJzKCkpLnBhZFN0YXJ0KDIsIFwiMFwiKTtcbiAgICBjb25zdCBtaW51dGVzID0gU3RyaW5nKGZsdXNoVGltZS5nZXRNaW51dGVzKCkpLnBhZFN0YXJ0KDIsIFwiMFwiKTtcblxuICAgIHdoaWxlIChlbGVtZW50LmZpcnN0Q2hpbGQpIHtcbiAgICAgIGVsZW1lbnQucmVtb3ZlQ2hpbGQoZWxlbWVudC5maXJzdENoaWxkKTtcbiAgICB9XG5cbiAgICBjb25zdCBpbmRpY2F0b3JTcGFuID0gZG9jdW1lbnQuY3JlYXRlRWxlbWVudChcInNwYW5cIik7XG4gICAgY29uc3QgZG90ID0gZG9jdW1lbnQuY3JlYXRlRWxlbWVudChcImRpdlwiKTtcbiAgICBkb3QuY2xhc3NOYW1lID0gXCJlZmZvcnQtY291bnRlci1pbmRpY2F0b3ItZG90XCI7XG4gICAgaW5kaWNhdG9yU3Bhbi5hcHBlbmRDaGlsZChkb3QpO1xuICAgIGluZGljYXRvclNwYW4uc3R5bGUuY29sb3IgPSBjb2xvcjtcbiAgICBpbmRpY2F0b3JTcGFuLnN0eWxlLmZvbnRTaXplID0gYCR7dGhpcy5zZXR0aW5ncy5pbmRpY2F0b3JGb250U2l6ZX1weGA7XG4gICAgZWxlbWVudC5hcHBlbmRDaGlsZChpbmRpY2F0b3JTcGFuKTtcblxuICAgIGNvbnN0IHRvb2x0aXBDb250ZW50ID0gYEZsdXNoZWQ6ICR7aG91cnN9OiR7bWludXRlc31gO1xuICAgIGVsZW1lbnQub25tb3VzZWVudGVyID0gKGV2ZW50OiBNb3VzZUV2ZW50KSA9PiB7XG4gICAgICB0aGlzLnRvb2x0aXAuc2hvdyhlbGVtZW50LCB0b29sdGlwQ29udGVudCwgZXZlbnQpO1xuICAgIH07XG4gICAgZWxlbWVudC5vbm1vdXNlbGVhdmUgPSAoKSA9PiB7XG4gICAgICB0aGlzLnRvb2x0aXAuaGlkZSgpO1xuICAgIH07XG4gIH1cblxuICBwcml2YXRlIGNvbXB1dGVWYWx1ZShcbiAgICBlbnRyeTogU3RhdHVzQmFyRW50cnlcbiAgKTogbnVtYmVyIHwgbnVsbCB8IFByb21pc2U8bnVtYmVyIHwgbnVsbD4ge1xuICAgIGNvbnN0IHBlbmRpbmdFZmZvcnQgPSB0aGlzLnRyYWNrZXIuZ2V0UGVuZGluZ0VmZm9ydCgpO1xuXG4gICAgaWYgKGVudHJ5LmRpc3BsYXlUeXBlID09PSBcIm5vdGVcIikge1xuICAgICAgcmV0dXJuIHRoaXMubm90ZUNvdW50cy5jb3VudCh0aGlzLnNlbGVjdGVkVGV4dFdvcmRDb3VudCk7XG4gICAgfVxuXG4gICAgaWYgKGVudHJ5LmRpc3BsYXlUeXBlID09PSBcInZhdWx0XCIpIHtcbiAgICAgIHJldHVybiB0aGlzLnZhdWx0Q291bnRzLmdldCgpLnRoZW4oKHZhdWx0Q291bnQpID0+IHZhdWx0Q291bnQuY291bnQpO1xuICAgIH1cblxuICAgIGlmIChlbnRyeS5yYW5nZSA9PT0gXCJzZXNzaW9uXCIpIHtcbiAgICAgIGlmIChwZW5kaW5nRWZmb3J0ID09PSAwKSByZXR1cm4gbnVsbDtcblxuICAgICAgc3dpdGNoIChlbnRyeS5kaXNwbGF5VHlwZSkge1xuICAgICAgICBjYXNlIFwidG90YWxcIjpcbiAgICAgICAgICByZXR1cm4gcGVuZGluZ0VmZm9ydDtcbiAgICAgICAgY2FzZSBcImFjdGl2ZUF2ZXJhZ2VcIjpcbiAgICAgICAgICByZXR1cm4gYWN0aXZlRWZmb3J0QXZlcmFnZShbXSwge1xuICAgICAgICAgICAgcGVuZGluZ0VmZm9ydCxcbiAgICAgICAgICAgIGF2ZXJhZ2VJbnRlcnZhbDogZW50cnkuYXZlcmFnZUludGVydmFsIHx8IFwiZGF5XCIsXG4gICAgICAgICAgICBjbG9jazogc3lzdGVtQ2xvY2ssXG4gICAgICAgICAgICBjdXJyZW50U2Vzc2lvbklkOiB0aGlzLmN1cnJlbnRTZXNzaW9uLFxuICAgICAgICAgIH0pO1xuICAgICAgICBjYXNlIFwicGFjZVwiOlxuICAgICAgICAgIHJldHVybiBwZW5kaW5nRWZmb3J0O1xuICAgICAgICBkZWZhdWx0OlxuICAgICAgICAgIHJldHVybiAwO1xuICAgICAgfVxuICAgIH1cblxuICAgIGNvbnN0IHNlc3Npb25zID0gY29sbGVjdEVmZm9ydFNlc3Npb25zKFxuICAgICAgdGhpcy5kYXRhYmFzZSxcbiAgICAgIGVudHJ5LnJhbmdlLFxuICAgICAgc3lzdGVtQ2xvY2tcbiAgICApO1xuICAgIGlmIChzZXNzaW9ucy5sZW5ndGggPT09IDAgJiYgcGVuZGluZ0VmZm9ydCA9PT0gMCkge1xuICAgICAgcmV0dXJuIG51bGw7XG4gICAgfVxuXG4gICAgc3dpdGNoIChlbnRyeS5kaXNwbGF5VHlwZSkge1xuICAgICAgY2FzZSBcInRvdGFsXCI6XG4gICAgICAgIHJldHVybiB0b3RhbEVmZm9ydChzZXNzaW9ucywgcGVuZGluZ0VmZm9ydCk7XG4gICAgICBjYXNlIFwiYWN0aXZlQXZlcmFnZVwiOlxuICAgICAgICByZXR1cm4gYWN0aXZlRWZmb3J0QXZlcmFnZShzZXNzaW9ucywge1xuICAgICAgICAgIHBlbmRpbmdFZmZvcnQsXG4gICAgICAgICAgYXZlcmFnZUludGVydmFsOiBlbnRyeS5hdmVyYWdlSW50ZXJ2YWwgfHwgXCJkYXlcIixcbiAgICAgICAgICBjbG9jazogc3lzdGVtQ2xvY2ssXG4gICAgICAgICAgY3VycmVudFNlc3Npb25JZDogdGhpcy5jdXJyZW50U2Vzc2lvbixcbiAgICAgICAgfSk7XG4gICAgICBjYXNlIFwicGFjZVwiOlxuICAgICAgICByZXR1cm4gZWZmb3J0UGFjZSh0aGlzLmRhdGFiYXNlLCBlbnRyeS5yYW5nZSwge1xuICAgICAgICAgIHBlbmRpbmdFZmZvcnQsXG4gICAgICAgICAgY2xvY2s6IHN5c3RlbUNsb2NrLFxuICAgICAgICB9KTtcbiAgICAgIGRlZmF1bHQ6XG4gICAgICAgIHJldHVybiAwO1xuICAgIH1cbiAgfVxuXG4gIHByaXZhdGUgZ2VuZXJhdGVUb29sdGlwKFxuICAgIGVudHJ5OiBTdGF0dXNCYXJFbnRyeSxcbiAgICB2YWx1ZTogbnVtYmVyIHwgbnVsbFxuICApOiBzdHJpbmcge1xuICAgIGlmICh2YWx1ZSA9PT0gbnVsbCkgcmV0dXJuIFwiTm8gZGF0YSBhdmFpbGFibGVcIjtcblxuICAgIGNvbnN0IGxpbmVzID0gW1xuICAgICAgYCR7Zm9ybWF0RWZmb3J0TnVtYmVyV2l0aENvbW1hcyh2YWx1ZSl9IHdvcmRzYCxcbiAgICAgIGBEaXNwbGF5OiAke2VudHJ5LmRpc3BsYXlUeXBlfWAsXG4gICAgXTtcblxuICAgIGlmIChlbnRyeS5kaXNwbGF5VHlwZSA9PT0gXCJub3RlXCIpIHtcbiAgICAgIGxpbmVzLnB1c2goXG4gICAgICAgIHRoaXMuc2VsZWN0ZWRUZXh0V29yZENvdW50ICE9PSBudWxsID8gXCJTZWxlY3RlZCB0ZXh0XCIgOiBcIkN1cnJlbnQgbm90ZVwiXG4gICAgICApO1xuICAgICAgcmV0dXJuIGxpbmVzLmpvaW4oXCJcXG5cIik7XG4gICAgfVxuXG4gICAgaWYgKGVudHJ5LmRpc3BsYXlUeXBlID09PSBcInZhdWx0XCIpIHtcbiAgICAgIGxpbmVzLnB1c2goXCJFbnRpcmUgdmF1bHRcIik7XG4gICAgICBjb25zdCB2YXVsdENvdW50ID0gdGhpcy52YXVsdENvdW50cy5nZXRDdXJyZW50KCk7XG4gICAgICBpZiAodmF1bHRDb3VudCkge1xuICAgICAgICBsaW5lcy5wdXNoKGAke3ZhdWx0Q291bnQuZmlsZUNvdW50fSBmaWxlc2ApO1xuICAgICAgfVxuICAgICAgcmV0dXJuIGxpbmVzLmpvaW4oXCJcXG5cIik7XG4gICAgfVxuXG4gICAgbGluZXMuc3BsaWNlKDEsIDAsIGBSYW5nZTogJHtlbnRyeS5yYW5nZX1gKTtcblxuICAgIGlmIChlbnRyeS5yYW5nZSAhPT0gXCJzZXNzaW9uXCIpIHtcbiAgICAgIGNvbnN0IGhpZ2hlc3REYXkgPSBoaWdoZXN0RWZmb3J0RGF5KFxuICAgICAgICB0aGlzLmRhdGFiYXNlLFxuICAgICAgICBlbnRyeS5yYW5nZSxcbiAgICAgICAgc3lzdGVtQ2xvY2tcbiAgICAgICk7XG4gICAgICBpZiAoaGlnaGVzdERheSkge1xuICAgICAgICBjb25zdCBbeWVhciwgbW9udGgsIGRheV0gPSBoaWdoZXN0RGF5LmRhdGUuc3BsaXQoXCItXCIpO1xuICAgICAgICBsaW5lcy5wdXNoKFxuICAgICAgICAgIGBIaWdoZXN0OiAke2RheX0tJHttb250aH0tJHt5ZWFyLnNsaWNlKDIpfTogJHtmb3JtYXRFZmZvcnROdW1iZXJXaXRoQ29tbWFzKFxuICAgICAgICAgICAgaGlnaGVzdERheS5jb3VudFxuICAgICAgICAgICl9YFxuICAgICAgICApO1xuICAgICAgfVxuICAgIH1cblxuICAgIGlmIChlbnRyeS5kaXNwbGF5VHlwZSA9PT0gXCJwYWNlXCIpIHtcbiAgICAgIGlmICh2YWx1ZSA+IDApIHtcbiAgICAgICAgbGluZXMucHVzaChgKyR7Zm9ybWF0RWZmb3J0TnVtYmVyV2l0aENvbW1hcyh2YWx1ZSl9IHZzIGxhc3QgcGVyaW9kYCk7XG4gICAgICB9IGVsc2UgaWYgKHZhbHVlIDwgMCkge1xuICAgICAgICBsaW5lcy5wdXNoKGAke2Zvcm1hdEVmZm9ydE51bWJlcldpdGhDb21tYXModmFsdWUpfSB2cyBsYXN0IHBlcmlvZGApO1xuICAgICAgfSBlbHNlIHtcbiAgICAgICAgbGluZXMucHVzaChcIlNhbWUgYXMgbGFzdCBwZXJpb2RcIik7XG4gICAgICB9XG4gICAgfVxuXG4gICAgcmV0dXJuIGxpbmVzLmpvaW4oXCJcXG5cIik7XG4gIH1cbn1cbiIsICJleHBvcnQgaW50ZXJmYWNlIFNlc3Npb25EYXRhIHtcbiAgc2NoZW1hVmVyc2lvbjogbnVtYmVyO1xuICBzZXNzaW9uOiBzdHJpbmc7XG4gIHN0YXJ0OiBzdHJpbmc7XG4gIHR5cGU6IHN0cmluZztcbiAgbWV0cmljczoge1xuICAgIHdvcmRDb3VudDogbnVtYmVyO1xuICAgIGR1cmF0aW9uOiBudW1iZXI7XG4gIH07XG59XG5cbmV4cG9ydCBpbnRlcmZhY2UgRGF0YWJhc2VTY2hlbWEge1xuICBbZGF0ZTogc3RyaW5nXTogU2Vzc2lvbkRhdGFbXTtcbn1cblxuY29uc3QgREFURV9LRVlfUEFUVEVSTiA9IC9eXFxkezR9LVxcZHsyfS1cXGR7Mn0kLztcblxuZnVuY3Rpb24gaXNQbGFpbk9iamVjdCh2YWx1ZTogdW5rbm93bik6IHZhbHVlIGlzIFJlY29yZDxzdHJpbmcsIHVua25vd24+IHtcbiAgcmV0dXJuIHR5cGVvZiB2YWx1ZSA9PT0gXCJvYmplY3RcIiAmJiB2YWx1ZSAhPT0gbnVsbCAmJiAhQXJyYXkuaXNBcnJheSh2YWx1ZSk7XG59XG5cbmZ1bmN0aW9uIGlzRmluaXRlTm9uTmVnYXRpdmVOdW1iZXIodmFsdWU6IHVua25vd24pOiB2YWx1ZSBpcyBudW1iZXIge1xuICByZXR1cm4gdHlwZW9mIHZhbHVlID09PSBcIm51bWJlclwiICYmIE51bWJlci5pc0Zpbml0ZSh2YWx1ZSkgJiYgdmFsdWUgPj0gMDtcbn1cblxuZnVuY3Rpb24gaXNWYWxpZERhdGVLZXkoZGF0ZTogc3RyaW5nKTogYm9vbGVhbiB7XG4gIGlmICghREFURV9LRVlfUEFUVEVSTi50ZXN0KGRhdGUpKSByZXR1cm4gZmFsc2U7XG5cbiAgY29uc3QgcGFyc2VkID0gbmV3IERhdGUoYCR7ZGF0ZX1UMDA6MDA6MDAuMDAwWmApO1xuICBpZiAoTnVtYmVyLmlzTmFOKHBhcnNlZC5nZXRUaW1lKCkpKSByZXR1cm4gZmFsc2U7XG5cbiAgcmV0dXJuIHBhcnNlZC50b0lTT1N0cmluZygpLnN0YXJ0c1dpdGgoZGF0ZSk7XG59XG5cbmV4cG9ydCBmdW5jdGlvbiBpc0RhdGFiYXNlU2NoZW1hKHZhbHVlOiB1bmtub3duKTogdmFsdWUgaXMgRGF0YWJhc2VTY2hlbWEge1xuICBpZiAoIWlzUGxhaW5PYmplY3QodmFsdWUpKSByZXR1cm4gZmFsc2U7XG5cbiAgZm9yIChjb25zdCBbZGF0ZSwgc2Vzc2lvbnNdIG9mIE9iamVjdC5lbnRyaWVzKHZhbHVlKSkge1xuICAgIGlmICghaXNWYWxpZERhdGVLZXkoZGF0ZSkgfHwgIUFycmF5LmlzQXJyYXkoc2Vzc2lvbnMpKSByZXR1cm4gZmFsc2U7XG5cbiAgICBmb3IgKGNvbnN0IHNlc3Npb24gb2Ygc2Vzc2lvbnMpIHtcbiAgICAgIGlmICghaXNQbGFpbk9iamVjdChzZXNzaW9uKSkgcmV0dXJuIGZhbHNlO1xuXG4gICAgICBjb25zdCBtZXRyaWNzID0gc2Vzc2lvbi5tZXRyaWNzO1xuICAgICAgaWYgKCFpc1BsYWluT2JqZWN0KG1ldHJpY3MpKSByZXR1cm4gZmFsc2U7XG5cbiAgICAgIGlmIChzZXNzaW9uLnNjaGVtYVZlcnNpb24gIT09IDEpIHJldHVybiBmYWxzZTtcbiAgICAgIGlmICh0eXBlb2Ygc2Vzc2lvbi5zZXNzaW9uICE9PSBcInN0cmluZ1wiIHx8IHNlc3Npb24uc2Vzc2lvbi5sZW5ndGggPT09IDApIHtcbiAgICAgICAgcmV0dXJuIGZhbHNlO1xuICAgICAgfVxuICAgICAgaWYgKHR5cGVvZiBzZXNzaW9uLnN0YXJ0ICE9PSBcInN0cmluZ1wiIHx8IE51bWJlci5pc05hTihEYXRlLnBhcnNlKHNlc3Npb24uc3RhcnQpKSkge1xuICAgICAgICByZXR1cm4gZmFsc2U7XG4gICAgICB9XG4gICAgICBpZiAoc2Vzc2lvbi50eXBlICE9PSBcImNvdW50XCIpIHJldHVybiBmYWxzZTtcbiAgICAgIGlmICghaXNGaW5pdGVOb25OZWdhdGl2ZU51bWJlcihtZXRyaWNzLndvcmRDb3VudCkpIHJldHVybiBmYWxzZTtcbiAgICAgIGlmICghaXNGaW5pdGVOb25OZWdhdGl2ZU51bWJlcihtZXRyaWNzLmR1cmF0aW9uKSkgcmV0dXJuIGZhbHNlO1xuICAgIH1cbiAgfVxuXG4gIHJldHVybiB0cnVlO1xufVxuXG5leHBvcnQgZnVuY3Rpb24gcGFyc2VEYXRhYmFzZUpzb24odGV4dDogc3RyaW5nKTogRGF0YWJhc2VTY2hlbWEge1xuICBjb25zdCBwYXJzZWQ6IHVua25vd24gPSBKU09OLnBhcnNlKHRleHQpO1xuICBpZiAoIWlzRGF0YWJhc2VTY2hlbWEocGFyc2VkKSkge1xuICAgIHRocm93IG5ldyBFcnJvcihcIkludmFsaWQgV29yZHNDb3VudCBkYXRhYmFzZSBzY2hlbWFcIik7XG4gIH1cblxuICByZXR1cm4gcGFyc2VkO1xufVxuIiwgImltcG9ydCB7IGlzRGF0YWJhc2VTY2hlbWEsIHBhcnNlRGF0YWJhc2VKc29uIH0gZnJvbSBcIi4vZGF0YWJhc2UudHNcIjtcbmltcG9ydCB0eXBlIHsgRGF0YWJhc2VTY2hlbWEgfSBmcm9tIFwiLi9kYXRhYmFzZS50c1wiO1xuXG5leHBvcnQgaW50ZXJmYWNlIFRleHRGaWxlQWRhcHRlciB7XG4gIGV4aXN0cyhwYXRoOiBzdHJpbmcpOiBQcm9taXNlPGJvb2xlYW4+O1xuICByZWFkKHBhdGg6IHN0cmluZyk6IFByb21pc2U8c3RyaW5nPjtcbiAgd3JpdGUocGF0aDogc3RyaW5nLCBkYXRhOiBzdHJpbmcpOiBQcm9taXNlPHZvaWQ+O1xufVxuXG5leHBvcnQgaW50ZXJmYWNlIERhdGFiYXNlU3RvcmUge1xuICBleGlzdHMoKTogUHJvbWlzZTxib29sZWFuPjtcbiAgbG9hZCgpOiBQcm9taXNlPERhdGFiYXNlU2NoZW1hPjtcbiAgc2F2ZShkYXRhYmFzZTogRGF0YWJhc2VTY2hlbWEpOiBQcm9taXNlPHZvaWQ+O1xuICBpbml0aWFsaXplKCk6IFByb21pc2U8dm9pZD47XG4gIGltcG9ydEpzb24odGV4dDogc3RyaW5nKTogRGF0YWJhc2VTY2hlbWE7XG59XG5cbmV4cG9ydCBjbGFzcyBWYXVsdERhdGFiYXNlU3RvcmUgaW1wbGVtZW50cyBEYXRhYmFzZVN0b3JlIHtcbiAgcHJpdmF0ZSByZWFkb25seSBhZGFwdGVyOiBUZXh0RmlsZUFkYXB0ZXI7XG4gIHByaXZhdGUgcmVhZG9ubHkgcGF0aDogc3RyaW5nO1xuXG4gIGNvbnN0cnVjdG9yKGFkYXB0ZXI6IFRleHRGaWxlQWRhcHRlciwgcGF0aDogc3RyaW5nKSB7XG4gICAgdGhpcy5hZGFwdGVyID0gYWRhcHRlcjtcbiAgICB0aGlzLnBhdGggPSBwYXRoO1xuICB9XG5cbiAgYXN5bmMgZXhpc3RzKCk6IFByb21pc2U8Ym9vbGVhbj4ge1xuICAgIHJldHVybiB0aGlzLmFkYXB0ZXIuZXhpc3RzKHRoaXMucGF0aCk7XG4gIH1cblxuICBhc3luYyBsb2FkKCk6IFByb21pc2U8RGF0YWJhc2VTY2hlbWE+IHtcbiAgICBpZiAoIShhd2FpdCB0aGlzLmV4aXN0cygpKSkge1xuICAgICAgcmV0dXJuIHt9O1xuICAgIH1cblxuICAgIHJldHVybiBwYXJzZURhdGFiYXNlSnNvbihhd2FpdCB0aGlzLmFkYXB0ZXIucmVhZCh0aGlzLnBhdGgpKTtcbiAgfVxuXG4gIGFzeW5jIHNhdmUoZGF0YWJhc2U6IERhdGFiYXNlU2NoZW1hKTogUHJvbWlzZTx2b2lkPiB7XG4gICAgaWYgKCFpc0RhdGFiYXNlU2NoZW1hKGRhdGFiYXNlKSkge1xuICAgICAgdGhyb3cgbmV3IEVycm9yKFwiSW52YWxpZCBXb3Jkc0NvdW50IGRhdGFiYXNlIHNjaGVtYVwiKTtcbiAgICB9XG5cbiAgICBhd2FpdCB0aGlzLmFkYXB0ZXIud3JpdGUodGhpcy5wYXRoLCBKU09OLnN0cmluZ2lmeShkYXRhYmFzZSwgbnVsbCwgMikpO1xuICB9XG5cbiAgYXN5bmMgaW5pdGlhbGl6ZSgpOiBQcm9taXNlPHZvaWQ+IHtcbiAgICBpZiAoYXdhaXQgdGhpcy5leGlzdHMoKSkgcmV0dXJuO1xuICAgIGF3YWl0IHRoaXMuc2F2ZSh7fSk7XG4gIH1cblxuICBpbXBvcnRKc29uKHRleHQ6IHN0cmluZyk6IERhdGFiYXNlU2NoZW1hIHtcbiAgICByZXR1cm4gcGFyc2VEYXRhYmFzZUpzb24odGV4dCk7XG4gIH1cbn1cblxuZXhwb3J0IGNsYXNzIEluTWVtb3J5RGF0YWJhc2VTdG9yZSBpbXBsZW1lbnRzIERhdGFiYXNlU3RvcmUge1xuICBwcml2YXRlIGRhdGFiYXNlOiBEYXRhYmFzZVNjaGVtYSA9IHt9O1xuXG4gIGNvbnN0cnVjdG9yKGluaXRpYWxEYXRhYmFzZT86IERhdGFiYXNlU2NoZW1hKSB7XG4gICAgaWYgKGluaXRpYWxEYXRhYmFzZSAhPT0gdW5kZWZpbmVkKSB7XG4gICAgICBpZiAoIWlzRGF0YWJhc2VTY2hlbWEoaW5pdGlhbERhdGFiYXNlKSkge1xuICAgICAgICB0aHJvdyBuZXcgRXJyb3IoXCJJbnZhbGlkIFdvcmRzQ291bnQgZGF0YWJhc2Ugc2NoZW1hXCIpO1xuICAgICAgfVxuICAgICAgdGhpcy5kYXRhYmFzZSA9IGluaXRpYWxEYXRhYmFzZTtcbiAgICB9XG4gIH1cbiAgYXN5bmMgZXhpc3RzKCk6IFByb21pc2U8Ym9vbGVhbj4ge1xuICAgIHJldHVybiB0cnVlO1xuICB9XG5cbiAgYXN5bmMgbG9hZCgpOiBQcm9taXNlPERhdGFiYXNlU2NoZW1hPiB7XG4gICAgcmV0dXJuIHN0cnVjdHVyZWRDbG9uZSh0aGlzLmRhdGFiYXNlKTtcbiAgfVxuXG4gIGFzeW5jIHNhdmUoZGF0YWJhc2U6IERhdGFiYXNlU2NoZW1hKTogUHJvbWlzZTx2b2lkPiB7XG4gICAgaWYgKCFpc0RhdGFiYXNlU2NoZW1hKGRhdGFiYXNlKSkge1xuICAgICAgdGhyb3cgbmV3IEVycm9yKFwiSW52YWxpZCBXb3Jkc0NvdW50IGRhdGFiYXNlIHNjaGVtYVwiKTtcbiAgICB9XG5cbiAgICB0aGlzLmRhdGFiYXNlID0gc3RydWN0dXJlZENsb25lKGRhdGFiYXNlKTtcbiAgfVxuXG4gIGFzeW5jIGluaXRpYWxpemUoKTogUHJvbWlzZTx2b2lkPiB7XG4gICAgaWYgKE9iamVjdC5rZXlzKHRoaXMuZGF0YWJhc2UpLmxlbmd0aCA+IDApIHJldHVybjtcbiAgICB0aGlzLmRhdGFiYXNlID0ge307XG4gIH1cblxuICBpbXBvcnRKc29uKHRleHQ6IHN0cmluZyk6IERhdGFiYXNlU2NoZW1hIHtcbiAgICByZXR1cm4gcGFyc2VEYXRhYmFzZUpzb24odGV4dCk7XG4gIH1cbn1cbiIsICJleHBvcnQgdHlwZSBDbG9jayA9ICgpID0+IERhdGU7XG5cbmV4cG9ydCBjb25zdCBzeXN0ZW1DbG9jazogQ2xvY2sgPSAoKSA9PiBuZXcgRGF0ZSgpO1xuXG5leHBvcnQgdHlwZSBFZmZvcnRSYW5nZSA9XG4gIHwgXCJob3VyXCJcbiAgfCBcImRheVwiXG4gIHwgXCJ3ZWVrXCJcbiAgfCBcIm1vbnRoXCJcbiAgfCBcInF1YXJ0ZXJcIlxuICB8IFwieWVhclwiXG4gIHwgXCJ0b3RhbFwiXG4gIHwgXCJsYXN0MjRoXCJcbiAgfCBcImxhc3Q3ZFwiXG4gIHwgXCJsYXN0MzBkXCJcbiAgfCBcImxhc3Q5MGRcIlxuICB8IFwibGFzdDM2NWRcIjtcblxuZXhwb3J0IHR5cGUgRWZmb3J0SW50ZXJ2YWxVbml0ID1cbiAgfCBcIm1pbnV0ZVwiXG4gIHwgXCJob3VyXCJcbiAgfCBcImRheVwiXG4gIHwgXCJ3ZWVrXCJcbiAgfCBcIm1vbnRoXCJcbiAgfCBcInllYXJcIjtcblxuZXhwb3J0IGludGVyZmFjZSBFZmZvcnRSYW5nZUJvdW5kcyB7XG4gIHN0YXJ0RGF0ZTogRGF0ZTtcbiAgZW5kRGF0ZTogRGF0ZTtcbn1cblxuZnVuY3Rpb24gcGFkKHZhbHVlOiBudW1iZXIsIGxlbmd0aCA9IDIpOiBzdHJpbmcge1xuICByZXR1cm4gU3RyaW5nKHZhbHVlKS5wYWRTdGFydChsZW5ndGgsIFwiMFwiKTtcbn1cblxuZXhwb3J0IGZ1bmN0aW9uIGxvY2FsRGF0ZUtleShkYXRlOiBEYXRlKTogc3RyaW5nIHtcbiAgcmV0dXJuIGAke2RhdGUuZ2V0RnVsbFllYXIoKX0tJHtwYWQoZGF0ZS5nZXRNb250aCgpICsgMSl9LSR7cGFkKFxuICAgIGRhdGUuZ2V0RGF0ZSgpXG4gICl9YDtcbn1cblxuZXhwb3J0IGZ1bmN0aW9uIHN0YXJ0T2ZMb2NhbERheShkYXRlOiBEYXRlKTogRGF0ZSB7XG4gIGNvbnN0IHN0YXJ0ID0gbmV3IERhdGUoZGF0ZSk7XG4gIHN0YXJ0LnNldEhvdXJzKDAsIDAsIDAsIDApO1xuICByZXR1cm4gc3RhcnQ7XG59XG5cbmV4cG9ydCBmdW5jdGlvbiBpc0RpZmZlcmVudExvY2FsRGF5KGE6IERhdGUsIGI6IERhdGUpOiBib29sZWFuIHtcbiAgcmV0dXJuIGxvY2FsRGF0ZUtleShhKSAhPT0gbG9jYWxEYXRlS2V5KGIpO1xufVxuXG5leHBvcnQgZnVuY3Rpb24gc3RhcnRPZkxvY2FsV2VlayhkYXRlOiBEYXRlKTogRGF0ZSB7XG4gIGNvbnN0IHN0YXJ0ID0gc3RhcnRPZkxvY2FsRGF5KGRhdGUpO1xuICBzdGFydC5zZXREYXRlKHN0YXJ0LmdldERhdGUoKSAtIHN0YXJ0LmdldERheSgpKTtcbiAgcmV0dXJuIHN0YXJ0O1xufVxuXG5leHBvcnQgZnVuY3Rpb24gc3RhcnRPZkxvY2FsTW9udGgoZGF0ZTogRGF0ZSk6IERhdGUge1xuICBjb25zdCBzdGFydCA9IHN0YXJ0T2ZMb2NhbERheShkYXRlKTtcbiAgc3RhcnQuc2V0RGF0ZSgxKTtcbiAgcmV0dXJuIHN0YXJ0O1xufVxuXG5leHBvcnQgZnVuY3Rpb24gc3RhcnRPZkxvY2FsUXVhcnRlcihkYXRlOiBEYXRlKTogRGF0ZSB7XG4gIGNvbnN0IHN0YXJ0ID0gc3RhcnRPZkxvY2FsTW9udGgoZGF0ZSk7XG4gIHN0YXJ0LnNldE1vbnRoKE1hdGguZmxvb3Ioc3RhcnQuZ2V0TW9udGgoKSAvIDMpICogMyk7XG4gIHJldHVybiBzdGFydDtcbn1cblxuZXhwb3J0IGZ1bmN0aW9uIHN0YXJ0T2ZMb2NhbFllYXIoZGF0ZTogRGF0ZSk6IERhdGUge1xuICBjb25zdCBzdGFydCA9IHN0YXJ0T2ZMb2NhbE1vbnRoKGRhdGUpO1xuICBzdGFydC5zZXRNb250aCgwKTtcbiAgcmV0dXJuIHN0YXJ0O1xufVxuXG5leHBvcnQgZnVuY3Rpb24gc3RhcnRPZkVmZm9ydEludGVydmFsKFxuICBkYXRlOiBEYXRlLFxuICBpbnRlcnZhbDogRWZmb3J0SW50ZXJ2YWxVbml0XG4pOiBEYXRlIHtcbiAgc3dpdGNoIChpbnRlcnZhbCkge1xuICAgIGNhc2UgXCJtaW51dGVcIjoge1xuICAgICAgY29uc3Qgc3RhcnQgPSBuZXcgRGF0ZShkYXRlKTtcbiAgICAgIHN0YXJ0LnNldFNlY29uZHMoMCwgMCk7XG4gICAgICByZXR1cm4gc3RhcnQ7XG4gICAgfVxuICAgIGNhc2UgXCJob3VyXCI6IHtcbiAgICAgIGNvbnN0IHN0YXJ0ID0gbmV3IERhdGUoZGF0ZSk7XG4gICAgICBzdGFydC5zZXRNaW51dGVzKDAsIDAsIDApO1xuICAgICAgcmV0dXJuIHN0YXJ0O1xuICAgIH1cbiAgICBjYXNlIFwiZGF5XCI6XG4gICAgICByZXR1cm4gc3RhcnRPZkxvY2FsRGF5KGRhdGUpO1xuICAgIGNhc2UgXCJ3ZWVrXCI6XG4gICAgICByZXR1cm4gc3RhcnRPZkxvY2FsV2VlayhkYXRlKTtcbiAgICBjYXNlIFwibW9udGhcIjpcbiAgICAgIHJldHVybiBzdGFydE9mTG9jYWxNb250aChkYXRlKTtcbiAgICBjYXNlIFwieWVhclwiOlxuICAgICAgcmV0dXJuIHN0YXJ0T2ZMb2NhbFllYXIoZGF0ZSk7XG4gIH1cbn1cblxuZXhwb3J0IGZ1bmN0aW9uIGVmZm9ydEludGVydmFsS2V5KFxuICBkYXRlOiBEYXRlLFxuICBpbnRlcnZhbDogRWZmb3J0SW50ZXJ2YWxVbml0XG4pOiBzdHJpbmcge1xuICBzd2l0Y2ggKGludGVydmFsKSB7XG4gICAgY2FzZSBcIm1pbnV0ZVwiOiB7XG4gICAgICBjb25zdCBzdGFydCA9IHN0YXJ0T2ZFZmZvcnRJbnRlcnZhbChkYXRlLCBpbnRlcnZhbCk7XG4gICAgICByZXR1cm4gYCR7bG9jYWxEYXRlS2V5KHN0YXJ0KX1UJHtwYWQoc3RhcnQuZ2V0SG91cnMoKSl9OiR7cGFkKFxuICAgICAgICBzdGFydC5nZXRNaW51dGVzKClcbiAgICAgICl9YDtcbiAgICB9XG4gICAgY2FzZSBcImhvdXJcIjoge1xuICAgICAgY29uc3Qgc3RhcnQgPSBzdGFydE9mRWZmb3J0SW50ZXJ2YWwoZGF0ZSwgaW50ZXJ2YWwpO1xuICAgICAgcmV0dXJuIGAke2xvY2FsRGF0ZUtleShzdGFydCl9VCR7cGFkKHN0YXJ0LmdldEhvdXJzKCkpfWA7XG4gICAgfVxuICAgIGNhc2UgXCJkYXlcIjpcbiAgICAgIHJldHVybiBsb2NhbERhdGVLZXkoZGF0ZSk7XG4gICAgY2FzZSBcIndlZWtcIjpcbiAgICAgIHJldHVybiBsb2NhbERhdGVLZXkoc3RhcnRPZkxvY2FsV2VlayhkYXRlKSk7XG4gICAgY2FzZSBcIm1vbnRoXCI6IHtcbiAgICAgIGNvbnN0IHN0YXJ0ID0gc3RhcnRPZkxvY2FsTW9udGgoZGF0ZSk7XG4gICAgICByZXR1cm4gYCR7c3RhcnQuZ2V0RnVsbFllYXIoKX0tJHtwYWQoc3RhcnQuZ2V0TW9udGgoKSArIDEpfWA7XG4gICAgfVxuICAgIGNhc2UgXCJ5ZWFyXCI6XG4gICAgICByZXR1cm4gU3RyaW5nKHN0YXJ0T2ZMb2NhbFllYXIoZGF0ZSkuZ2V0RnVsbFllYXIoKSk7XG4gIH1cbn1cblxuZXhwb3J0IGZ1bmN0aW9uIGVmZm9ydFJhbmdlQm91bmRzKFxuICByYW5nZTogRWZmb3J0UmFuZ2UsXG4gIGNsb2NrOiBDbG9ja1xuKTogRWZmb3J0UmFuZ2VCb3VuZHMge1xuICBjb25zdCBub3cgPSBjbG9jaygpO1xuICBjb25zdCBlbmREYXRlID0gbmV3IERhdGUobm93KTtcbiAgbGV0IHN0YXJ0RGF0ZSA9IG5ldyBEYXRlKG5vdyk7XG5cbiAgc3dpdGNoIChyYW5nZSkge1xuICAgIGNhc2UgXCJob3VyXCI6XG4gICAgICBzdGFydERhdGUuc2V0SG91cnMoc3RhcnREYXRlLmdldEhvdXJzKCkgLSAxKTtcbiAgICAgIGJyZWFrO1xuICAgIGNhc2UgXCJkYXlcIjpcbiAgICAgIHN0YXJ0RGF0ZSA9IHN0YXJ0T2ZMb2NhbERheShub3cpO1xuICAgICAgYnJlYWs7XG4gICAgY2FzZSBcIndlZWtcIjpcbiAgICAgIHN0YXJ0RGF0ZSA9IHN0YXJ0T2ZMb2NhbFdlZWsobm93KTtcbiAgICAgIGJyZWFrO1xuICAgIGNhc2UgXCJtb250aFwiOlxuICAgICAgc3RhcnREYXRlID0gc3RhcnRPZkxvY2FsTW9udGgobm93KTtcbiAgICAgIGJyZWFrO1xuICAgIGNhc2UgXCJxdWFydGVyXCI6XG4gICAgICBzdGFydERhdGUgPSBzdGFydE9mTG9jYWxRdWFydGVyKG5vdyk7XG4gICAgICBicmVhaztcbiAgICBjYXNlIFwieWVhclwiOlxuICAgICAgc3RhcnREYXRlID0gc3RhcnRPZkxvY2FsWWVhcihub3cpO1xuICAgICAgYnJlYWs7XG4gICAgY2FzZSBcImxhc3QyNGhcIjpcbiAgICAgIHN0YXJ0RGF0ZSA9IG5ldyBEYXRlKG5vdy5nZXRUaW1lKCkgLSAyNCAqIDYwICogNjAgKiAxMDAwKTtcbiAgICAgIGJyZWFrO1xuICAgIGNhc2UgXCJsYXN0N2RcIjpcbiAgICAgIHN0YXJ0RGF0ZSA9IG5ldyBEYXRlKG5vdy5nZXRUaW1lKCkgLSA3ICogMjQgKiA2MCAqIDYwICogMTAwMCk7XG4gICAgICBicmVhaztcbiAgICBjYXNlIFwibGFzdDMwZFwiOlxuICAgICAgc3RhcnREYXRlID0gbmV3IERhdGUobm93LmdldFRpbWUoKSAtIDMwICogMjQgKiA2MCAqIDYwICogMTAwMCk7XG4gICAgICBicmVhaztcbiAgICBjYXNlIFwibGFzdDkwZFwiOlxuICAgICAgc3RhcnREYXRlID0gbmV3IERhdGUobm93LmdldFRpbWUoKSAtIDkwICogMjQgKiA2MCAqIDYwICogMTAwMCk7XG4gICAgICBicmVhaztcbiAgICBjYXNlIFwibGFzdDM2NWRcIjpcbiAgICAgIHN0YXJ0RGF0ZSA9IG5ldyBEYXRlKG5vdy5nZXRUaW1lKCkgLSAzNjUgKiAyNCAqIDYwICogNjAgKiAxMDAwKTtcbiAgICAgIGJyZWFrO1xuICAgIGNhc2UgXCJ0b3RhbFwiOlxuICAgICAgc3RhcnREYXRlID0gbmV3IERhdGUoMCk7XG4gICAgICBicmVhaztcbiAgfVxuXG4gIHJldHVybiB7IHN0YXJ0RGF0ZSwgZW5kRGF0ZSB9O1xufVxuXG5leHBvcnQgaW50ZXJmYWNlIEVmZm9ydFNlc3Npb25MaWtlIHtcbiAgc3RhcnQ6IHN0cmluZztcbiAgbWV0cmljczoge1xuICAgIHdvcmRDb3VudDogbnVtYmVyO1xuICB9O1xufVxuXG5leHBvcnQgZnVuY3Rpb24gY29sbGVjdEVmZm9ydFNlc3Npb25zPFNlc3Npb24gZXh0ZW5kcyBFZmZvcnRTZXNzaW9uTGlrZT4oXG4gIGRhdGFiYXNlOiBSZWNvcmQ8c3RyaW5nLCBTZXNzaW9uW10+LFxuICByYW5nZTogRWZmb3J0UmFuZ2UsXG4gIGNsb2NrOiBDbG9ja1xuKTogU2Vzc2lvbltdIHtcbiAgY29uc3QgeyBzdGFydERhdGUsIGVuZERhdGUgfSA9IGVmZm9ydFJhbmdlQm91bmRzKHJhbmdlLCBjbG9jayk7XG4gIHJldHVybiBjb2xsZWN0RWZmb3J0U2Vzc2lvbnNCZXR3ZWVuKGRhdGFiYXNlLCBzdGFydERhdGUsIGVuZERhdGUpO1xufVxuXG5leHBvcnQgZnVuY3Rpb24gY29sbGVjdEVmZm9ydFNlc3Npb25zQmV0d2VlbjxTZXNzaW9uIGV4dGVuZHMgRWZmb3J0U2Vzc2lvbkxpa2U+KFxuICBkYXRhYmFzZTogUmVjb3JkPHN0cmluZywgU2Vzc2lvbltdPixcbiAgc3RhcnREYXRlOiBEYXRlLFxuICBlbmREYXRlOiBEYXRlXG4pOiBTZXNzaW9uW10ge1xuICBjb25zdCBzZXNzaW9uczogU2Vzc2lvbltdID0gW107XG5cbiAgZm9yIChjb25zdCBidWNrZXQgb2YgT2JqZWN0LnZhbHVlcyhkYXRhYmFzZSkpIHtcbiAgICBmb3IgKGNvbnN0IHNlc3Npb24gb2YgYnVja2V0KSB7XG4gICAgICBjb25zdCBzdGFydCA9IG5ldyBEYXRlKHNlc3Npb24uc3RhcnQpO1xuICAgICAgaWYgKHN0YXJ0ID49IHN0YXJ0RGF0ZSAmJiBzdGFydCA8PSBlbmREYXRlKSB7XG4gICAgICAgIHNlc3Npb25zLnB1c2goc2Vzc2lvbik7XG4gICAgICB9XG4gICAgfVxuICB9XG5cbiAgcmV0dXJuIHNlc3Npb25zO1xufVxuXG5leHBvcnQgZnVuY3Rpb24gZWZmb3J0U2Vzc2lvblRvdGFsKFxuICBzZXNzaW9uczogRWZmb3J0U2Vzc2lvbkxpa2VbXSxcbiAgcGVuZGluZ0VmZm9ydCA9IDBcbik6IG51bWJlciB7XG4gIHJldHVybiAoXG4gICAgc2Vzc2lvbnMucmVkdWNlKChzdW0sIHNlc3Npb24pID0+IHN1bSArIHNlc3Npb24ubWV0cmljcy53b3JkQ291bnQsIDApICtcbiAgICBwZW5kaW5nRWZmb3J0XG4gICk7XG59XG5cbmV4cG9ydCBmdW5jdGlvbiBoaWdoZXN0RWZmb3J0RGF5PFNlc3Npb24gZXh0ZW5kcyBFZmZvcnRTZXNzaW9uTGlrZT4oXG4gIGRhdGFiYXNlOiBSZWNvcmQ8c3RyaW5nLCBTZXNzaW9uW10+LFxuICByYW5nZTogRWZmb3J0UmFuZ2UsXG4gIGNsb2NrOiBDbG9ja1xuKTogeyBkYXRlOiBzdHJpbmc7IGNvdW50OiBudW1iZXIgfSB8IG51bGwge1xuICBjb25zdCB7IHN0YXJ0RGF0ZSwgZW5kRGF0ZSB9ID0gZWZmb3J0UmFuZ2VCb3VuZHMocmFuZ2UsIGNsb2NrKTtcbiAgY29uc3QgdG90YWxzID0gbmV3IE1hcDxzdHJpbmcsIG51bWJlcj4oKTtcblxuICBmb3IgKGNvbnN0IGJ1Y2tldCBvZiBPYmplY3QudmFsdWVzKGRhdGFiYXNlKSkge1xuICAgIGZvciAoY29uc3Qgc2Vzc2lvbiBvZiBidWNrZXQpIHtcbiAgICAgIGNvbnN0IHN0YXJ0ID0gbmV3IERhdGUoc2Vzc2lvbi5zdGFydCk7XG4gICAgICBpZiAoc3RhcnQgPCBzdGFydERhdGUgfHwgc3RhcnQgPiBlbmREYXRlKSBjb250aW51ZTtcblxuICAgICAgY29uc3Qga2V5ID0gbG9jYWxEYXRlS2V5KHN0YXJ0KTtcbiAgICAgIHRvdGFscy5zZXQoa2V5LCAodG90YWxzLmdldChrZXkpID8/IDApICsgc2Vzc2lvbi5tZXRyaWNzLndvcmRDb3VudCk7XG4gICAgfVxuICB9XG5cbiAgbGV0IGhpZ2hlc3Q6IHsgZGF0ZTogc3RyaW5nOyBjb3VudDogbnVtYmVyIH0gfCBudWxsID0gbnVsbDtcbiAgZm9yIChjb25zdCBbZGF0ZSwgY291bnRdIG9mIHRvdGFscykge1xuICAgIGlmICghaGlnaGVzdCB8fCBjb3VudCA+IGhpZ2hlc3QuY291bnQpIHtcbiAgICAgIGhpZ2hlc3QgPSB7IGRhdGUsIGNvdW50IH07XG4gICAgfVxuICB9XG5cbiAgcmV0dXJuIGhpZ2hlc3Q7XG59XG4iLCAiaW1wb3J0IHR5cGUge1xuICBDbG9jayxcbiAgRWZmb3J0SW50ZXJ2YWxVbml0LFxuICBFZmZvcnRSYW5nZSxcbn0gZnJvbSBcIi4vZWZmb3J0LWludGVydmFscy50c1wiO1xuaW1wb3J0IHtcbiAgY29sbGVjdEVmZm9ydFNlc3Npb25zLFxuICBjb2xsZWN0RWZmb3J0U2Vzc2lvbnNCZXR3ZWVuLFxuICBlZmZvcnRJbnRlcnZhbEtleSxcbiAgZWZmb3J0UmFuZ2VCb3VuZHMsXG4gIGVmZm9ydFNlc3Npb25Ub3RhbCxcbiAgaGlnaGVzdEVmZm9ydERheSxcbn0gZnJvbSBcIi4vZWZmb3J0LWludGVydmFscy50c1wiO1xuaW1wb3J0IHR5cGUgeyBFZmZvcnRTZXNzaW9uTGlrZSB9IGZyb20gXCIuL2VmZm9ydC1pbnRlcnZhbHMudHNcIjtcblxuZXhwb3J0IHR5cGUgQXZlcmFnZUludGVydmFsVW5pdCA9IEVmZm9ydEludGVydmFsVW5pdCB8IFwic2Vzc2lvblwiO1xuXG5leHBvcnQgZnVuY3Rpb24gZm9ybWF0RWZmb3J0TnVtYmVyKHZhbHVlOiBudW1iZXIpOiBzdHJpbmcge1xuICBpZiAodmFsdWUgPCAxMDAwKSByZXR1cm4gdmFsdWUudG9TdHJpbmcoKTtcbiAgaWYgKHZhbHVlIDwgMTAwMDApIHJldHVybiAodmFsdWUgLyAxMDAwKS50b0ZpeGVkKDEpICsgXCJrXCI7XG4gIGlmICh2YWx1ZSA8IDEwMDAwMDApIHJldHVybiBNYXRoLnJvdW5kKHZhbHVlIC8gMTAwMCkgKyBcImtcIjtcbiAgcmV0dXJuICh2YWx1ZSAvIDEwMDAwMDApLnRvRml4ZWQoMSkgKyBcIm1cIjtcbn1cblxuZXhwb3J0IGZ1bmN0aW9uIGZvcm1hdEVmZm9ydE51bWJlcldpdGhDb21tYXModmFsdWU6IG51bWJlcik6IHN0cmluZyB7XG4gIHJldHVybiB2YWx1ZS50b1N0cmluZygpLnJlcGxhY2UoL1xcQig/PShcXGR7M30pKyg/IVxcZCkpL2csIFwiLFwiKTtcbn1cblxuZXhwb3J0IGZ1bmN0aW9uIHRvdGFsRWZmb3J0PFNlc3Npb24gZXh0ZW5kcyBFZmZvcnRTZXNzaW9uTGlrZT4oXG4gIHNlc3Npb25zOiBTZXNzaW9uW10sXG4gIHBlbmRpbmdFZmZvcnQgPSAwXG4pOiBudW1iZXIge1xuICByZXR1cm4gZWZmb3J0U2Vzc2lvblRvdGFsKHNlc3Npb25zLCBwZW5kaW5nRWZmb3J0KTtcbn1cblxuZXhwb3J0IGZ1bmN0aW9uIGFjdGl2ZUVmZm9ydEF2ZXJhZ2U8XG4gIFNlc3Npb24gZXh0ZW5kcyBFZmZvcnRTZXNzaW9uTGlrZSAmIHsgc2Vzc2lvbjogc3RyaW5nIH0sXG4+KFxuICBzZXNzaW9uczogU2Vzc2lvbltdLFxuICBvcHRpb25zOiB7XG4gICAgcGVuZGluZ0VmZm9ydD86IG51bWJlcjtcbiAgICBhdmVyYWdlSW50ZXJ2YWw6IEF2ZXJhZ2VJbnRlcnZhbFVuaXQ7XG4gICAgY2xvY2s6IENsb2NrO1xuICAgIGN1cnJlbnRTZXNzaW9uSWQ/OiBzdHJpbmc7XG4gIH1cbik6IG51bWJlciB7XG4gIGNvbnN0IHBlbmRpbmdFZmZvcnQgPSBvcHRpb25zLnBlbmRpbmdFZmZvcnQgPz8gMDtcbiAgY29uc3QgdG90YWxXb3JkcyA9IGVmZm9ydFNlc3Npb25Ub3RhbChzZXNzaW9ucywgcGVuZGluZ0VmZm9ydCk7XG4gIGNvbnN0IGFjdGl2ZUludGVydmFscyA9IG5ldyBTZXQ8c3RyaW5nPigpO1xuICBjb25zdCBhdmVyYWdlSW50ZXJ2YWwgPSBvcHRpb25zLmF2ZXJhZ2VJbnRlcnZhbDtcblxuICBpZiAoYXZlcmFnZUludGVydmFsID09PSBcInNlc3Npb25cIikge1xuICAgIGZvciAoY29uc3Qgc2Vzc2lvbiBvZiBzZXNzaW9ucykge1xuICAgICAgYWN0aXZlSW50ZXJ2YWxzLmFkZChzZXNzaW9uLnNlc3Npb24pO1xuICAgIH1cbiAgfSBlbHNlIHtcbiAgICBmb3IgKGNvbnN0IHNlc3Npb24gb2Ygc2Vzc2lvbnMpIHtcbiAgICAgIGFjdGl2ZUludGVydmFscy5hZGQoXG4gICAgICAgIGVmZm9ydEludGVydmFsS2V5KG5ldyBEYXRlKHNlc3Npb24uc3RhcnQpLCBhdmVyYWdlSW50ZXJ2YWwpXG4gICAgICApO1xuICAgIH1cbiAgfVxuXG4gIGlmIChwZW5kaW5nRWZmb3J0ID4gMCkge1xuICAgIGlmIChhdmVyYWdlSW50ZXJ2YWwgPT09IFwic2Vzc2lvblwiKSB7XG4gICAgICBhY3RpdmVJbnRlcnZhbHMuYWRkKFxuICAgICAgICBvcHRpb25zLmN1cnJlbnRTZXNzaW9uSWQgPz8gYHBlbmRpbmc6JHtvcHRpb25zLmNsb2NrKCkuZ2V0VGltZSgpfWBcbiAgICAgICk7XG4gICAgfSBlbHNlIHtcbiAgICAgIGFjdGl2ZUludGVydmFscy5hZGQoZWZmb3J0SW50ZXJ2YWxLZXkob3B0aW9ucy5jbG9jaygpLCBhdmVyYWdlSW50ZXJ2YWwpKTtcbiAgICB9XG4gIH1cblxuICBjb25zdCBjb3VudCA9IGFjdGl2ZUludGVydmFscy5zaXplIHx8IDE7XG4gIHJldHVybiBNYXRoLnJvdW5kKHRvdGFsV29yZHMgLyBjb3VudCk7XG59XG5cbmV4cG9ydCBmdW5jdGlvbiBlZmZvcnRQYWNlPFNlc3Npb24gZXh0ZW5kcyBFZmZvcnRTZXNzaW9uTGlrZT4oXG4gIGRhdGFiYXNlOiBSZWNvcmQ8c3RyaW5nLCBTZXNzaW9uW10+LFxuICByYW5nZTogRWZmb3J0UmFuZ2UsXG4gIG9wdGlvbnM6IHtcbiAgICBwZW5kaW5nRWZmb3J0PzogbnVtYmVyO1xuICAgIGNsb2NrOiBDbG9jaztcbiAgfVxuKTogbnVtYmVyIHtcbiAgY29uc3QgcGVuZGluZ0VmZm9ydCA9IG9wdGlvbnMucGVuZGluZ0VmZm9ydCA/PyAwO1xuICBjb25zdCB7IHN0YXJ0RGF0ZSB9ID0gZWZmb3J0UmFuZ2VCb3VuZHMocmFuZ2UsIG9wdGlvbnMuY2xvY2spO1xuXG4gIGNvbnN0IHByZXZpb3VzQm91bmRzID0gZWZmb3J0UmFuZ2VCb3VuZHMoXG4gICAgcmFuZ2UsXG4gICAgKCkgPT4gbmV3IERhdGUoc3RhcnREYXRlLmdldFRpbWUoKSAtIDEpXG4gICk7XG4gIGNvbnN0IGN1cnJlbnRTZXNzaW9ucyA9IGNvbGxlY3RFZmZvcnRTZXNzaW9ucyhcbiAgICBkYXRhYmFzZSxcbiAgICByYW5nZSxcbiAgICBvcHRpb25zLmNsb2NrXG4gICk7XG4gIGNvbnN0IHByZXZpb3VzU2Vzc2lvbnMgPSBjb2xsZWN0RWZmb3J0U2Vzc2lvbnNCZXR3ZWVuKFxuICAgIGRhdGFiYXNlLFxuICAgIHByZXZpb3VzQm91bmRzLnN0YXJ0RGF0ZSxcbiAgICBwcmV2aW91c0JvdW5kcy5lbmREYXRlXG4gICk7XG5cbiAgY29uc3QgY3VycmVudFRvdGFsID0gZWZmb3J0U2Vzc2lvblRvdGFsKGN1cnJlbnRTZXNzaW9ucywgcGVuZGluZ0VmZm9ydCk7XG4gIGNvbnN0IHByZXZpb3VzVG90YWwgPSBlZmZvcnRTZXNzaW9uVG90YWwocHJldmlvdXNTZXNzaW9ucyk7XG5cbiAgaWYgKHByZXZpb3VzVG90YWwgPT09IDApIHtcbiAgICByZXR1cm4gY3VycmVudFRvdGFsO1xuICB9XG5cbiAgcmV0dXJuIGN1cnJlbnRUb3RhbCAtIHByZXZpb3VzVG90YWw7XG59XG5cbmV4cG9ydCBmdW5jdGlvbiBoaWdoZXN0RWZmb3J0RGF5SW5EYXRhYmFzZTxTZXNzaW9uIGV4dGVuZHMgRWZmb3J0U2Vzc2lvbkxpa2U+KFxuICBkYXRhYmFzZTogUmVjb3JkPHN0cmluZywgU2Vzc2lvbltdPixcbiAgcmFuZ2U6IEVmZm9ydFJhbmdlLFxuICBjbG9jazogQ2xvY2tcbik6IHsgZGF0ZTogc3RyaW5nOyBjb3VudDogbnVtYmVyIH0gfCBudWxsIHtcbiAgcmV0dXJuIGhpZ2hlc3RFZmZvcnREYXkoZGF0YWJhc2UsIHJhbmdlLCBjbG9jayk7XG59XG4iLCAiZXhwb3J0IGZ1bmN0aW9uIGNvdW50V29yZHNJblRleHQodGV4dDogc3RyaW5nKTogbnVtYmVyIHtcbiAgaWYgKCF0ZXh0IHx8IHRleHQudHJpbSgpLmxlbmd0aCA9PT0gMCkgcmV0dXJuIDA7XG5cbiAgcmV0dXJuIHRleHRcbiAgICAudHJpbSgpXG4gICAgLnNwbGl0KC9cXHMrLylcbiAgICAuZmlsdGVyKCh3b3JkKSA9PiB3b3JkLmxlbmd0aCA+IDApLmxlbmd0aDtcbn1cbiIsICJpbXBvcnQgeyBjb3VudFdvcmRzSW5UZXh0IH0gZnJvbSBcIi4vd29yZC1jb3VudC50c1wiO1xuaW1wb3J0IHR5cGUgeyBDbG9jayB9IGZyb20gXCIuL2VmZm9ydC1pbnRlcnZhbHMudHNcIjtcblxuZXhwb3J0IGludGVyZmFjZSBOb3RlQ29udGVudCB7XG4gIGZpbGVJZDogc3RyaW5nO1xuICBjb250ZW50OiBzdHJpbmc7XG59XG5cbmV4cG9ydCBjbGFzcyBOb3RlV29yZENvdW50UHJvdmlkZXIge1xuICBwcml2YXRlIGNhY2hlID0gbmV3IE1hcDxcbiAgICBzdHJpbmcsXG4gICAgeyBjb250ZW50OiBzdHJpbmc7IGNvdW50OiBudW1iZXI7IHRpbWVzdGFtcDogbnVtYmVyIH1cbiAgPigpO1xuICBwcml2YXRlIHJlYWRvbmx5IHNvdXJjZTogKCkgPT4gTm90ZUNvbnRlbnQgfCBudWxsO1xuICBwcml2YXRlIHJlYWRvbmx5IGNsb2NrOiBDbG9jaztcbiAgcHJpdmF0ZSByZWFkb25seSBjYWNoZVR0bE1zOiBudW1iZXI7XG5cbiAgY29uc3RydWN0b3IoXG4gICAgc291cmNlOiAoKSA9PiBOb3RlQ29udGVudCB8IG51bGwsXG4gICAgY2xvY2s6IENsb2NrLFxuICAgIGNhY2hlVHRsTXMgPSAyMDAwXG4gICkge1xuICAgIHRoaXMuc291cmNlID0gc291cmNlO1xuICAgIHRoaXMuY2xvY2sgPSBjbG9jaztcbiAgICB0aGlzLmNhY2hlVHRsTXMgPSBjYWNoZVR0bE1zO1xuICB9XG5cbiAgY291bnQoc2VsZWN0ZWRXb3JkQ291bnQ/OiBudW1iZXIgfCBudWxsKTogbnVtYmVyIHwgbnVsbCB7XG4gICAgaWYgKHNlbGVjdGVkV29yZENvdW50ICE9PSBudWxsICYmIHNlbGVjdGVkV29yZENvdW50ICE9PSB1bmRlZmluZWQpIHtcbiAgICAgIHJldHVybiBzZWxlY3RlZFdvcmRDb3VudDtcbiAgICB9XG5cbiAgICBjb25zdCBub3RlID0gdGhpcy5zb3VyY2UoKTtcbiAgICBpZiAoIW5vdGUpIHJldHVybiBudWxsO1xuXG4gICAgY29uc3Qgbm93ID0gdGhpcy5jbG9jaygpLmdldFRpbWUoKTtcbiAgICBjb25zdCBjYWNoZWQgPSB0aGlzLmNhY2hlLmdldChub3RlLmZpbGVJZCk7XG4gICAgaWYgKFxuICAgICAgY2FjaGVkICYmXG4gICAgICBjYWNoZWQuY29udGVudCA9PT0gbm90ZS5jb250ZW50ICYmXG4gICAgICBub3cgLSBjYWNoZWQudGltZXN0YW1wIDwgdGhpcy5jYWNoZVR0bE1zXG4gICAgKSB7XG4gICAgICByZXR1cm4gY2FjaGVkLmNvdW50O1xuICAgIH1cblxuICAgIGNvbnN0IGNvdW50ID0gY291bnRXb3Jkc0luVGV4dChub3RlLmNvbnRlbnQpO1xuICAgIHRoaXMuY2FjaGUuc2V0KG5vdGUuZmlsZUlkLCB7XG4gICAgICBjb250ZW50OiBub3RlLmNvbnRlbnQsXG4gICAgICBjb3VudCxcbiAgICAgIHRpbWVzdGFtcDogbm93LFxuICAgIH0pO1xuICAgIHJldHVybiBjb3VudDtcbiAgfVxuXG4gIGZvcmdldChmaWxlSWQ6IHN0cmluZyk6IHZvaWQge1xuICAgIHRoaXMuY2FjaGUuZGVsZXRlKGZpbGVJZCk7XG4gIH1cbn1cblxuZXhwb3J0IGludGVyZmFjZSBWYXVsdEZpbGUge1xuICBwYXRoOiBzdHJpbmc7XG4gIHJlYWQoKTogUHJvbWlzZTxzdHJpbmc+O1xufVxuXG5leHBvcnQgaW50ZXJmYWNlIFZhdWx0Q291bnQge1xuICBjb3VudDogbnVtYmVyO1xuICBmaWxlQ291bnQ6IG51bWJlcjtcbiAgdmVyc2lvbjogbnVtYmVyO1xufVxuXG5leHBvcnQgY2xhc3MgVmF1bHRXb3JkQ291bnRQcm92aWRlciB7XG4gIHByaXZhdGUgY2FjaGU6IHtcbiAgICBjb3VudDogbnVtYmVyO1xuICAgIHRpbWVzdGFtcDogbnVtYmVyO1xuICAgIGZpbGVDb3VudDogbnVtYmVyO1xuICB9IHwgbnVsbCA9IG51bGw7XG4gIHByaXZhdGUgY29udGVudENoYW5nZWQgPSBmYWxzZTtcbiAgcHJpdmF0ZSByZXF1ZXN0VmVyc2lvbiA9IDA7XG4gIHByaXZhdGUgcmVhZG9ubHkgZmlsZXM6ICgpID0+IFZhdWx0RmlsZVtdO1xuICBwcml2YXRlIHJlYWRvbmx5IGNsb2NrOiBDbG9jaztcbiAgcHJpdmF0ZSByZWFkb25seSBjYWNoZVR0bE1zOiBudW1iZXI7XG4gIHByaXZhdGUgcmVhZG9ubHkgeWllbGRUb1VpOiAoKSA9PiBQcm9taXNlPHZvaWQ+O1xuXG4gIGNvbnN0cnVjdG9yKFxuICAgIGZpbGVzOiAoKSA9PiBWYXVsdEZpbGVbXSxcbiAgICBjbG9jazogQ2xvY2ssXG4gICAgY2FjaGVUdGxNcyA9IDMwMDAwLFxuICAgIHlpZWxkVG9VaTogKCkgPT4gUHJvbWlzZTx2b2lkPiA9ICgpID0+XG4gICAgICBuZXcgUHJvbWlzZSgocmVzb2x2ZSkgPT4gc2V0VGltZW91dChyZXNvbHZlLCAwKSlcbiAgKSB7XG4gICAgdGhpcy5maWxlcyA9IGZpbGVzO1xuICAgIHRoaXMuY2xvY2sgPSBjbG9jaztcbiAgICB0aGlzLmNhY2hlVHRsTXMgPSBjYWNoZVR0bE1zO1xuICAgIHRoaXMueWllbGRUb1VpID0geWllbGRUb1VpO1xuICB9XG5cbiAgbm90aWZ5Q29udGVudENoYW5nZWQoKTogdm9pZCB7XG4gICAgdGhpcy5jb250ZW50Q2hhbmdlZCA9IHRydWU7XG4gIH1cblxuICBhc3luYyBnZXQoKTogUHJvbWlzZTxWYXVsdENvdW50PiB7XG4gICAgY29uc3QgdmVyc2lvbiA9ICsrdGhpcy5yZXF1ZXN0VmVyc2lvbjtcbiAgICBjb25zdCB2YXVsdEZpbGVzID0gdGhpcy5maWxlcygpO1xuICAgIGNvbnN0IGZpbGVDb3VudCA9IHZhdWx0RmlsZXMubGVuZ3RoO1xuICAgIGNvbnN0IG5vdyA9IHRoaXMuY2xvY2soKS5nZXRUaW1lKCk7XG5cbiAgICBpZiAoXG4gICAgICB0aGlzLmNhY2hlICYmXG4gICAgICAhdGhpcy5jb250ZW50Q2hhbmdlZCAmJlxuICAgICAgbm93IC0gdGhpcy5jYWNoZS50aW1lc3RhbXAgPCB0aGlzLmNhY2hlVHRsTXMgJiZcbiAgICAgIHRoaXMuY2FjaGUuZmlsZUNvdW50ID09PSBmaWxlQ291bnRcbiAgICApIHtcbiAgICAgIHJldHVybiB7IC4uLnRoaXMuY2FjaGUsIHZlcnNpb24gfTtcbiAgICB9XG5cbiAgICBjb25zdCBjb3VudCA9IGF3YWl0IHRoaXMuY291bnRGaWxlcyh2YXVsdEZpbGVzKTtcbiAgICBjb25zdCByZXN1bHQgPSB7IGNvdW50LCBmaWxlQ291bnQsIHZlcnNpb24gfTtcblxuICAgIGlmICh0aGlzLnJlcXVlc3RWZXJzaW9uID09PSB2ZXJzaW9uKSB7XG4gICAgICB0aGlzLmNhY2hlID0ge1xuICAgICAgICBjb3VudCxcbiAgICAgICAgdGltZXN0YW1wOiBub3csXG4gICAgICAgIGZpbGVDb3VudCxcbiAgICAgIH07XG4gICAgICB0aGlzLmNvbnRlbnRDaGFuZ2VkID0gZmFsc2U7XG4gICAgfVxuXG4gICAgcmV0dXJuIHJlc3VsdDtcbiAgfVxuXG4gIGdldEN1cnJlbnQoKTogVmF1bHRDb3VudCB8IG51bGwge1xuICAgIHJldHVybiB0aGlzLmNhY2hlID8geyAuLi50aGlzLmNhY2hlLCB2ZXJzaW9uOiB0aGlzLnJlcXVlc3RWZXJzaW9uIH0gOiBudWxsO1xuICB9XG5cbiAgcHJpdmF0ZSBhc3luYyBjb3VudEZpbGVzKGZpbGVzOiBWYXVsdEZpbGVbXSk6IFByb21pc2U8bnVtYmVyPiB7XG4gICAgbGV0IGNvdW50ID0gMDtcbiAgICBjb25zdCBjaHVua1NpemUgPSA1MDtcblxuICAgIGZvciAobGV0IGluZGV4ID0gMDsgaW5kZXggPCBmaWxlcy5sZW5ndGg7IGluZGV4ICs9IGNodW5rU2l6ZSkge1xuICAgICAgY29uc3QgY2h1bmsgPSBmaWxlcy5zbGljZShpbmRleCwgaW5kZXggKyBjaHVua1NpemUpO1xuICAgICAgZm9yIChjb25zdCBmaWxlIG9mIGNodW5rKSB7XG4gICAgICAgIHRyeSB7XG4gICAgICAgICAgY29uc3QgY29udGVudCA9IGF3YWl0IGZpbGUucmVhZCgpO1xuICAgICAgICAgIGNvdW50ICs9IGNvdW50V29yZHNJblRleHQoY29udGVudCk7XG4gICAgICAgIH0gY2F0Y2ggKGVycm9yKSB7XG4gICAgICAgICAgY29uc29sZS5lcnJvcihgRmFpbGVkIHRvIHJlYWQgZmlsZSAke2ZpbGUucGF0aH06YCwgZXJyb3IpO1xuICAgICAgICB9XG4gICAgICB9XG5cbiAgICAgIGlmIChpbmRleCArIGNodW5rU2l6ZSA8IGZpbGVzLmxlbmd0aCkge1xuICAgICAgICBhd2FpdCB0aGlzLnlpZWxkVG9VaSgpO1xuICAgICAgfVxuICAgIH1cblxuICAgIHJldHVybiBjb3VudDtcbiAgfVxufVxuIiwgImltcG9ydCB7IGZvcm1hdEVmZm9ydE51bWJlciB9IGZyb20gXCIuL2VmZm9ydC1zdGF0cy50c1wiO1xuaW1wb3J0IHR5cGUgeyBTdGF0dXNCYXJFbnRyeSB9IGZyb20gXCIuL3NldHRpbmdzLnRzXCI7XG5cbmV4cG9ydCBpbnRlcmZhY2UgU3RhdHVzQmFyU3R5bGUge1xuICBmb250U2l6ZTogbnVtYmVyO1xuICBkYXRhRm9udFNpemU6IG51bWJlcjtcbiAgZm9udENvbG9yOiBzdHJpbmc7XG4gIGJhY2tncm91bmRDb2xvcjogc3RyaW5nO1xufVxuXG5leHBvcnQgaW50ZXJmYWNlIEVudHJ5U3BhbiB7XG4gIHRleHQ6IHN0cmluZztcbiAgZm9udFNpemU6IG51bWJlcjtcbn1cblxuZXhwb3J0IGZ1bmN0aW9uIHByZXNlcnZlU3RhdHVzQmFyU3BhY2VzKHRleHQ6IHN0cmluZyk6IHN0cmluZyB7XG4gIHJldHVybiB0ZXh0LnJlcGxhY2UoLyAvZywgXCJcXHUwMEEwXCIpO1xufVxuXG5leHBvcnQgZnVuY3Rpb24gZm9ybWF0U3RhdHVzQmFyVmFsdWUodmFsdWU6IG51bWJlciB8IG51bGwpOiBzdHJpbmcge1xuICByZXR1cm4gdmFsdWUgPT09IG51bGwgPyBcIm5vRGF0YVwiIDogZm9ybWF0RWZmb3J0TnVtYmVyKHZhbHVlKTtcbn1cblxuZXhwb3J0IGZ1bmN0aW9uIGJ1aWxkRW50cnlTcGFucyhcbiAgZW50cnk6IFBpY2s8U3RhdHVzQmFyRW50cnksIFwiaWNvblwiIHwgXCJ0aXRsZVwiIHwgXCJ0aXRsZUFmdGVyVmFsdWVcIj4sXG4gIGZvcm1hdHRlZDogc3RyaW5nLFxuICBzdHlsZTogU3RhdHVzQmFyU3R5bGVcbik6IEVudHJ5U3BhbltdIHtcbiAgY29uc3QgaWNvbiA9IGVudHJ5Lmljb24gPyBgJHtlbnRyeS5pY29ufSBgIDogXCJcIjtcbiAgY29uc3QgdGl0bGUgPSBwcmVzZXJ2ZVN0YXR1c0JhclNwYWNlcyhlbnRyeS50aXRsZSk7XG4gIGNvbnN0IHNwYW5zOiBFbnRyeVNwYW5bXSA9IFtdO1xuXG4gIGlmIChpY29uKSB7XG4gICAgc3BhbnMucHVzaCh7IHRleHQ6IGljb24sIGZvbnRTaXplOiBzdHlsZS5mb250U2l6ZSB9KTtcbiAgfVxuXG4gIGlmIChlbnRyeS50aXRsZUFmdGVyVmFsdWUpIHtcbiAgICBzcGFucy5wdXNoKHsgdGV4dDogZm9ybWF0dGVkLCBmb250U2l6ZTogc3R5bGUuZGF0YUZvbnRTaXplIH0pO1xuICAgIHNwYW5zLnB1c2goeyB0ZXh0OiB0aXRsZSwgZm9udFNpemU6IHN0eWxlLmZvbnRTaXplIH0pO1xuICB9IGVsc2Uge1xuICAgIHNwYW5zLnB1c2goeyB0ZXh0OiB0aXRsZSwgZm9udFNpemU6IHN0eWxlLmZvbnRTaXplIH0pO1xuICAgIHNwYW5zLnB1c2goeyB0ZXh0OiBmb3JtYXR0ZWQsIGZvbnRTaXplOiBzdHlsZS5kYXRhRm9udFNpemUgfSk7XG4gIH1cblxuICByZXR1cm4gc3BhbnM7XG59XG5cbmV4cG9ydCBmdW5jdGlvbiByZW5kZXJFbnRyeVNwYW5zKFxuICBlbGVtZW50OiBIVE1MRWxlbWVudCxcbiAgc3BhbnM6IEVudHJ5U3BhbltdLFxuICBzdHlsZTogU3RhdHVzQmFyU3R5bGVcbik6IHZvaWQge1xuICB3aGlsZSAoZWxlbWVudC5maXJzdENoaWxkKSB7XG4gICAgZWxlbWVudC5yZW1vdmVDaGlsZChlbGVtZW50LmZpcnN0Q2hpbGQpO1xuICB9XG5cbiAgZm9yIChjb25zdCBzcGFuIG9mIHNwYW5zKSB7XG4gICAgY29uc3Qgc3BhbkVsZW1lbnQgPSBlbGVtZW50Lm93bmVyRG9jdW1lbnQuY3JlYXRlRWxlbWVudChcInNwYW5cIik7XG4gICAgc3BhbkVsZW1lbnQudGV4dENvbnRlbnQgPSBzcGFuLnRleHQ7XG4gICAgc3BhbkVsZW1lbnQuc3R5bGUuZm9udFNpemUgPSBgJHtzcGFuLmZvbnRTaXplfXB4YDtcbiAgICBlbGVtZW50LmFwcGVuZENoaWxkKHNwYW5FbGVtZW50KTtcbiAgfVxuXG4gIGVsZW1lbnQuc3R5bGUuY29sb3IgPSBzdHlsZS5mb250Q29sb3I7XG4gIGVsZW1lbnQuc3R5bGUuYmFja2dyb3VuZENvbG9yID0gc3R5bGUuYmFja2dyb3VuZENvbG9yO1xufVxuXG5leHBvcnQgY2xhc3MgTGF0ZXN0UmVuZGVyR3VhcmQge1xuICBwcml2YXRlIGxhdGVzdCA9IDA7XG5cbiAgYmVnaW4oKTogbnVtYmVyIHtcbiAgICByZXR1cm4gKyt0aGlzLmxhdGVzdDtcbiAgfVxuXG4gIGlzQ3VycmVudCh2ZXJzaW9uOiBudW1iZXIpOiBib29sZWFuIHtcbiAgICByZXR1cm4gdmVyc2lvbiA9PT0gdGhpcy5sYXRlc3Q7XG4gIH1cbn1cblxuZXhwb3J0IGNsYXNzIEVmZm9ydFRvb2x0aXAge1xuICBwcml2YXRlIGVsZW1lbnQ6IEhUTUxFbGVtZW50IHwgbnVsbCA9IG51bGw7XG4gIHByaXZhdGUgcmVhZG9ubHkgZG9jdW1lbnQ6IERvY3VtZW50O1xuICBwcml2YXRlIHJlYWRvbmx5IGNsYXNzTmFtZTogc3RyaW5nO1xuXG4gIGNvbnN0cnVjdG9yKGRvY3VtZW50OiBEb2N1bWVudCwgY2xhc3NOYW1lID0gXCJlZmZvcnQtY291bnRlci10b29sdGlwXCIpIHtcbiAgICB0aGlzLmRvY3VtZW50ID0gZG9jdW1lbnQ7XG4gICAgdGhpcy5jbGFzc05hbWUgPSBjbGFzc05hbWU7XG4gIH1cblxuICBlbnN1cmUoKTogSFRNTEVsZW1lbnQge1xuICAgIGlmICghdGhpcy5lbGVtZW50KSB7XG4gICAgICB0aGlzLmVsZW1lbnQgPSB0aGlzLmRvY3VtZW50LmNyZWF0ZUVsZW1lbnQoXCJkaXZcIik7XG4gICAgICB0aGlzLmVsZW1lbnQuY2xhc3NOYW1lID0gdGhpcy5jbGFzc05hbWU7XG4gICAgICB0aGlzLmRvY3VtZW50LmJvZHkuYXBwZW5kQ2hpbGQodGhpcy5lbGVtZW50KTtcbiAgICB9XG4gICAgcmV0dXJuIHRoaXMuZWxlbWVudDtcbiAgfVxuXG4gIHNob3codGFyZ2V0OiBIVE1MRWxlbWVudCwgY29udGVudDogc3RyaW5nLCBldmVudDogTW91c2VFdmVudCk6IHZvaWQge1xuICAgIGNvbnN0IGVsZW1lbnQgPSB0aGlzLmVuc3VyZSgpO1xuICAgIGVsZW1lbnQudGV4dENvbnRlbnQgPSBjb250ZW50O1xuICAgIGVsZW1lbnQuY2xhc3NMaXN0LmFkZChcInNob3dcIik7XG5cbiAgICBjb25zdCByZWN0ID0gdGFyZ2V0LmdldEJvdW5kaW5nQ2xpZW50UmVjdCgpO1xuICAgIGNvbnN0IHRvb2x0aXBSZWN0ID0gZWxlbWVudC5nZXRCb3VuZGluZ0NsaWVudFJlY3QoKTtcbiAgICBsZXQgbGVmdCA9IHJlY3QubGVmdCArIHJlY3Qud2lkdGggLyAyIC0gdG9vbHRpcFJlY3Qud2lkdGggLyAyO1xuICAgIGxldCB0b3AgPSByZWN0LnRvcCAtIHRvb2x0aXBSZWN0LmhlaWdodCAtIDEwO1xuICAgIGNvbnN0IHBhZGRpbmcgPSAxMDtcblxuICAgIGlmIChsZWZ0IDwgcGFkZGluZykgbGVmdCA9IHBhZGRpbmc7XG4gICAgaWYgKGxlZnQgKyB0b29sdGlwUmVjdC53aWR0aCA+IHdpbmRvdy5pbm5lcldpZHRoIC0gcGFkZGluZykge1xuICAgICAgbGVmdCA9IHdpbmRvdy5pbm5lcldpZHRoIC0gdG9vbHRpcFJlY3Qud2lkdGggLSBwYWRkaW5nO1xuICAgIH1cblxuICAgIGlmICh0b3AgPCBwYWRkaW5nKSB7XG4gICAgICB0b3AgPSByZWN0LmJvdHRvbSArIDEwO1xuICAgICAgZWxlbWVudC5zdHlsZS5zZXRQcm9wZXJ0eShcIi0tYXJyb3ctZmxpcFwiLCBcIjFcIik7XG4gICAgfSBlbHNlIHtcbiAgICAgIGVsZW1lbnQuc3R5bGUucmVtb3ZlUHJvcGVydHkoXCItLWFycm93LWZsaXBcIik7XG4gICAgfVxuXG4gICAgZWxlbWVudC5zdHlsZS5sZWZ0ID0gYCR7bGVmdH1weGA7XG4gICAgZWxlbWVudC5zdHlsZS50b3AgPSBgJHt0b3B9cHhgO1xuICB9XG5cbiAgaGlkZSgpOiB2b2lkIHtcbiAgICB0aGlzLmVsZW1lbnQ/LmNsYXNzTGlzdC5yZW1vdmUoXCJzaG93XCIpO1xuICB9XG5cbiAgZGVzdHJveSgpOiB2b2lkIHtcbiAgICB0aGlzLmVsZW1lbnQ/LnBhcmVudE5vZGU/LnJlbW92ZUNoaWxkKHRoaXMuZWxlbWVudCk7XG4gICAgdGhpcy5lbGVtZW50ID0gbnVsbDtcbiAgfVxufVxuXG5leHBvcnQgaW50ZXJmYWNlIEVmZm9ydFN0YXR1c0Jhck9wdGlvbnMge1xuICBkb2N1bWVudDogRG9jdW1lbnQ7XG4gIGNyZWF0ZUl0ZW06ICgpID0+IEhUTUxFbGVtZW50O1xuICB0b29sdGlwOiBFZmZvcnRUb29sdGlwO1xuICBzdHlsZTogKCkgPT4gU3RhdHVzQmFyU3R5bGU7XG4gIGdldFZhbHVlOiAoXG4gICAgZW50cnk6IFN0YXR1c0JhckVudHJ5XG4gICkgPT4gbnVtYmVyIHwgbnVsbCB8IFByb21pc2U8bnVtYmVyIHwgbnVsbD47XG4gIGdldFRvb2x0aXA6IChlbnRyeTogU3RhdHVzQmFyRW50cnksIHZhbHVlOiBudW1iZXIgfCBudWxsKSA9PiBzdHJpbmc7XG4gIHJlbmRlckluZGljYXRvcjogKGVsZW1lbnQ6IEhUTUxFbGVtZW50KSA9PiB2b2lkO1xufVxuXG5leHBvcnQgY2xhc3MgRWZmb3J0U3RhdHVzQmFyIHtcbiAgcHJpdmF0ZSBlbGVtZW50cyA9IG5ldyBNYXA8c3RyaW5nLCBIVE1MRWxlbWVudD4oKTtcbiAgcHJpdmF0ZSBhY3RpdmVJbmRpY2F0b3I6IEhUTUxFbGVtZW50IHwgbnVsbCA9IG51bGw7XG4gIHByaXZhdGUgcmVuZGVyR3VhcmQgPSBuZXcgTGF0ZXN0UmVuZGVyR3VhcmQoKTtcbiAgcHJpdmF0ZSByZWFkb25seSBvcHRpb25zOiBFZmZvcnRTdGF0dXNCYXJPcHRpb25zO1xuXG4gIGNvbnN0cnVjdG9yKG9wdGlvbnM6IEVmZm9ydFN0YXR1c0Jhck9wdGlvbnMpIHtcbiAgICB0aGlzLm9wdGlvbnMgPSBvcHRpb25zO1xuICB9XG5cbiAgc2V0QWN0aXZlSW5kaWNhdG9yKGVuYWJsZWQ6IGJvb2xlYW4pOiB2b2lkIHtcbiAgICBpZiAoIWVuYWJsZWQpIHtcbiAgICAgIHRoaXMucmVtb3ZlQWN0aXZlSW5kaWNhdG9yKCk7XG4gICAgICByZXR1cm47XG4gICAgfVxuXG4gICAgaWYgKCF0aGlzLmFjdGl2ZUluZGljYXRvcikge1xuICAgICAgdGhpcy5hY3RpdmVJbmRpY2F0b3IgPSB0aGlzLm9wdGlvbnMuY3JlYXRlSXRlbSgpO1xuICAgICAgdGhpcy5hY3RpdmVJbmRpY2F0b3IuY2xhc3NMaXN0LmFkZChcImVmZm9ydC1jb3VudGVyLWluZGljYXRvclwiKTtcbiAgICAgIHRoaXMuYWN0aXZlSW5kaWNhdG9yLnNldEF0dHJpYnV0ZShcImFyaWEtbGFiZWxcIiwgXCJXQy1JbmRpY2F0b3JcIik7XG4gICAgfVxuICAgIHRoaXMub3B0aW9ucy5yZW5kZXJJbmRpY2F0b3IodGhpcy5hY3RpdmVJbmRpY2F0b3IpO1xuICB9XG5cbiAgc2V0RW50cmllcyhlbnRyaWVzOiBTdGF0dXNCYXJFbnRyeVtdKTogdm9pZCB7XG4gICAgY29uc3QgZWxlbWVudElkcyA9IG5ldyBTZXQ8c3RyaW5nPigpO1xuXG4gICAgZm9yIChjb25zdCBlbnRyeSBvZiBlbnRyaWVzKSB7XG4gICAgICBlbGVtZW50SWRzLmFkZChlbnRyeS5pZCk7XG5cbiAgICAgIGxldCBlbGVtZW50ID0gdGhpcy5lbGVtZW50cy5nZXQoZW50cnkuaWQpO1xuICAgICAgaWYgKCFlbGVtZW50KSB7XG4gICAgICAgIGVsZW1lbnQgPSB0aGlzLm9wdGlvbnMuY3JlYXRlSXRlbSgpO1xuICAgICAgICBlbGVtZW50LmNsYXNzTGlzdC5hZGQoXCJlZmZvcnQtY291bnRlci1zdGF0dXMtaXRlbVwiKTtcbiAgICAgICAgZWxlbWVudC5zZXRBdHRyaWJ1dGUoXCJhcmlhLWxhYmVsXCIsIGBXQzogJHtlbnRyeS50aXRsZS50cmltKCl9YCk7XG4gICAgICAgIHRoaXMuZWxlbWVudHMuc2V0KGVudHJ5LmlkLCBlbGVtZW50KTtcbiAgICAgIH1cblxuICAgICAgdm9pZCB0aGlzLnJlZnJlc2goZW50cnkpO1xuICAgIH1cblxuICAgIGZvciAoY29uc3QgW2lkLCBlbGVtZW50XSBvZiB0aGlzLmVsZW1lbnRzKSB7XG4gICAgICBpZiAoIWVsZW1lbnRJZHMuaGFzKGlkKSkge1xuICAgICAgICBlbGVtZW50LnBhcmVudE5vZGU/LnJlbW92ZUNoaWxkKGVsZW1lbnQpO1xuICAgICAgICB0aGlzLmVsZW1lbnRzLmRlbGV0ZShpZCk7XG4gICAgICB9XG4gICAgfVxuICB9XG5cbiAgYXN5bmMgcmVmcmVzaChlbnRyeTogU3RhdHVzQmFyRW50cnkpOiBQcm9taXNlPHZvaWQ+IHtcbiAgICBjb25zdCBlbGVtZW50ID0gdGhpcy5lbGVtZW50cy5nZXQoZW50cnkuaWQpO1xuICAgIGlmICghZWxlbWVudCkgcmV0dXJuO1xuXG4gICAgY29uc3QgdmFsdWUgPSB0aGlzLm9wdGlvbnMuZ2V0VmFsdWUoZW50cnkpO1xuXG4gICAgaWYgKCEodmFsdWUgaW5zdGFuY2VvZiBQcm9taXNlKSkge1xuICAgICAgdGhpcy5yZW5kZXJGaW5hbChlbnRyeSwgZWxlbWVudCwgdmFsdWUpO1xuICAgICAgcmV0dXJuO1xuICAgIH1cblxuICAgIGNvbnN0IHZlcnNpb24gPSB0aGlzLnJlbmRlckd1YXJkLmJlZ2luKCk7XG4gICAgdGhpcy5yZW5kZXJMb2FkaW5nKGVudHJ5LCBlbGVtZW50KTtcbiAgICBjb25zdCByZXNvbHZlZCA9IGF3YWl0IHZhbHVlO1xuXG4gICAgaWYgKCF0aGlzLnJlbmRlckd1YXJkLmlzQ3VycmVudCh2ZXJzaW9uKSB8fCAhdGhpcy5lbGVtZW50cy5oYXMoZW50cnkuaWQpKSB7XG4gICAgICByZXR1cm47XG4gICAgfVxuXG4gICAgdGhpcy5yZW5kZXJGaW5hbChlbnRyeSwgZWxlbWVudCwgcmVzb2x2ZWQpO1xuICB9XG5cbiAgZGVzdHJveSgpOiB2b2lkIHtcbiAgICBmb3IgKGNvbnN0IGVsZW1lbnQgb2YgdGhpcy5lbGVtZW50cy52YWx1ZXMoKSkge1xuICAgICAgZWxlbWVudC5wYXJlbnROb2RlPy5yZW1vdmVDaGlsZChlbGVtZW50KTtcbiAgICB9XG4gICAgdGhpcy5lbGVtZW50cy5jbGVhcigpO1xuICAgIHRoaXMucmVtb3ZlQWN0aXZlSW5kaWNhdG9yKCk7XG4gICAgdGhpcy5vcHRpb25zLnRvb2x0aXAuZGVzdHJveSgpO1xuICB9XG5cbiAgcHJpdmF0ZSByZW5kZXJGaW5hbChcbiAgICBlbnRyeTogU3RhdHVzQmFyRW50cnksXG4gICAgZWxlbWVudDogSFRNTEVsZW1lbnQsXG4gICAgdmFsdWU6IG51bWJlciB8IG51bGxcbiAgKTogdm9pZCB7XG4gICAgY29uc3Qgc3R5bGUgPSB0aGlzLm9wdGlvbnMuc3R5bGUoKTtcbiAgICByZW5kZXJFbnRyeVNwYW5zKFxuICAgICAgZWxlbWVudCxcbiAgICAgIGJ1aWxkRW50cnlTcGFucyhlbnRyeSwgZm9ybWF0U3RhdHVzQmFyVmFsdWUodmFsdWUpLCBzdHlsZSksXG4gICAgICBzdHlsZVxuICAgICk7XG5cbiAgICBjb25zdCB0b29sdGlwQ29udGVudCA9IHRoaXMub3B0aW9ucy5nZXRUb29sdGlwKGVudHJ5LCB2YWx1ZSk7XG4gICAgZWxlbWVudC5vbm1vdXNlZW50ZXIgPSAoZXZlbnQ6IE1vdXNlRXZlbnQpID0+IHtcbiAgICAgIHRoaXMub3B0aW9ucy50b29sdGlwLnNob3coZWxlbWVudCwgdG9vbHRpcENvbnRlbnQsIGV2ZW50KTtcbiAgICB9O1xuICAgIGVsZW1lbnQub25tb3VzZWxlYXZlID0gKCkgPT4ge1xuICAgICAgdGhpcy5vcHRpb25zLnRvb2x0aXAuaGlkZSgpO1xuICAgIH07XG4gIH1cblxuICBwcml2YXRlIHJlbmRlckxvYWRpbmcoZW50cnk6IFN0YXR1c0JhckVudHJ5LCBlbGVtZW50OiBIVE1MRWxlbWVudCk6IHZvaWQge1xuICAgIGNvbnN0IHN0eWxlID0gdGhpcy5vcHRpb25zLnN0eWxlKCk7XG4gICAgcmVuZGVyRW50cnlTcGFucyhlbGVtZW50LCBidWlsZEVudHJ5U3BhbnMoZW50cnksIFwiLi4uXCIsIHN0eWxlKSwgc3R5bGUpO1xuICB9XG5cbiAgcHJpdmF0ZSByZW1vdmVBY3RpdmVJbmRpY2F0b3IoKTogdm9pZCB7XG4gICAgdGhpcy5hY3RpdmVJbmRpY2F0b3I/LnBhcmVudE5vZGU/LnJlbW92ZUNoaWxkKHRoaXMuYWN0aXZlSW5kaWNhdG9yKTtcbiAgICB0aGlzLmFjdGl2ZUluZGljYXRvciA9IG51bGw7XG4gIH1cbn1cbiIsICJpbXBvcnQgdHlwZSB7IEVmZm9ydFJhbmdlIH0gZnJvbSBcIi4vZWZmb3J0LWludGVydmFscy50c1wiO1xuaW1wb3J0IHR5cGUgeyBBdmVyYWdlSW50ZXJ2YWxVbml0IH0gZnJvbSBcIi4vZWZmb3J0LXN0YXRzLnRzXCI7XG5cbmV4cG9ydCB0eXBlIFJhbmdlU2V0dGluZyA9IFwic2Vzc2lvblwiIHwgRWZmb3J0UmFuZ2U7XG5cbmV4cG9ydCB0eXBlIEVmZm9ydERpc3BsYXlUeXBlID1cbiAgfCBcImFjdGl2ZUF2ZXJhZ2VcIlxuICB8IFwidG90YWxcIlxuICB8IFwicGFjZVwiXG4gIHwgXCJub3RlXCJcbiAgfCBcInZhdWx0XCI7XG5cbmV4cG9ydCBpbnRlcmZhY2UgU3RhdHVzQmFyRW50cnkge1xuICBpZDogc3RyaW5nO1xuICB0aXRsZTogc3RyaW5nO1xuICBpY29uPzogc3RyaW5nO1xuICB0eXBlOiBcImNvdW50XCI7XG4gIHJhbmdlOiBSYW5nZVNldHRpbmc7XG4gIGRpc3BsYXlUeXBlOiBFZmZvcnREaXNwbGF5VHlwZTtcbiAgYXZlcmFnZUludGVydmFsPzogQXZlcmFnZUludGVydmFsVW5pdDtcbiAgdGl0bGVBZnRlclZhbHVlPzogYm9vbGVhbjtcbiAgb3JkZXI6IG51bWJlcjtcbn1cblxuZXhwb3J0IGludGVyZmFjZSBQbHVnaW5TZXR0aW5ncyB7XG4gIHN0YXR1c0JhckVudHJpZXM6IFN0YXR1c0JhckVudHJ5W107XG4gIGZvbnRTaXplOiBudW1iZXI7XG4gIGRhdGFGb250U2l6ZTogbnVtYmVyO1xuICBpbmRpY2F0b3JGb250U2l6ZTogbnVtYmVyO1xuICBmb250Q29sb3I6IHN0cmluZztcbiAgYmFja2dyb3VuZENvbG9yOiBzdHJpbmc7XG4gIHNob3dBY3RpdmVJbmRpY2F0b3I6IGJvb2xlYW47XG59XG5cbmV4cG9ydCBjb25zdCBERUZBVUxUX1NFVFRJTkdTOiBQbHVnaW5TZXR0aW5ncyA9IHtcbiAgc3RhdHVzQmFyRW50cmllczogW10sXG4gIGZvbnRTaXplOiAxNCxcbiAgZGF0YUZvbnRTaXplOiAxNCxcbiAgaW5kaWNhdG9yRm9udFNpemU6IDEwLFxuICBmb250Q29sb3I6IFwiI2RjZGRkZVwiLFxuICBiYWNrZ3JvdW5kQ29sb3I6IFwidHJhbnNwYXJlbnRcIixcbiAgc2hvd0FjdGl2ZUluZGljYXRvcjogdHJ1ZSxcbn07XG5cbmV4cG9ydCBjb25zdCBSQU5HRV9PUFRJT05TOiBSZWNvcmQ8UmFuZ2VTZXR0aW5nLCBzdHJpbmc+ID0ge1xuICBzZXNzaW9uOiBcIlNlc3Npb25cIixcbiAgaG91cjogXCJIb3VyXCIsXG4gIGRheTogXCJEYXlcIixcbiAgd2VlazogXCJXZWVrXCIsXG4gIG1vbnRoOiBcIk1vbnRoXCIsXG4gIHF1YXJ0ZXI6IFwiUXVhcnRlclwiLFxuICB5ZWFyOiBcIlllYXJcIixcbiAgdG90YWw6IFwiVG90YWxcIixcbiAgbGFzdDI0aDogXCJMYXN0IDI0aFwiLFxuICBsYXN0N2Q6IFwiTGFzdCA3ZFwiLFxuICBsYXN0MzBkOiBcIkxhc3QgMzBkXCIsXG4gIGxhc3Q5MGQ6IFwiTGFzdCA5MGRcIixcbiAgbGFzdDM2NWQ6IFwiTGFzdCAzNjVkXCIsXG59O1xuXG5leHBvcnQgY29uc3QgRElTUExBWV9PUFRJT05TOiBSZWNvcmQ8RWZmb3J0RGlzcGxheVR5cGUsIHN0cmluZz4gPSB7XG4gIHRvdGFsOiBcIlRvdGFsXCIsXG4gIGFjdGl2ZUF2ZXJhZ2U6IFwiQWN0aXZlIEF2ZXJhZ2VcIixcbiAgcGFjZTogXCJQYWNlXCIsXG4gIG5vdGU6IFwiTm90ZVwiLFxuICB2YXVsdDogXCJWYXVsdFwiLFxufTtcblxuZXhwb3J0IGNvbnN0IEFWRVJBR0VfSU5URVJWQUxfT1BUSU9OUzogUmVjb3JkPEF2ZXJhZ2VJbnRlcnZhbFVuaXQsIHN0cmluZz4gPSB7XG4gIHNlc3Npb246IFwiU2Vzc2lvblwiLFxuICBtaW51dGU6IFwiTWludXRlXCIsXG4gIGhvdXI6IFwiSG91clwiLFxuICBkYXk6IFwiRGF5XCIsXG4gIHdlZWs6IFwiV2Vla1wiLFxuICBtb250aDogXCJNb250aFwiLFxuICB5ZWFyOiBcIlllYXJcIixcbn07XG5cbmV4cG9ydCBmdW5jdGlvbiBzb3J0U3RhdHVzQmFyRW50cmllcyhcbiAgZW50cmllczogU3RhdHVzQmFyRW50cnlbXVxuKTogU3RhdHVzQmFyRW50cnlbXSB7XG4gIHJldHVybiBbLi4uZW50cmllc10uc29ydCgoYSwgYikgPT4gYS5vcmRlciAtIGIub3JkZXIpO1xufVxuXG5leHBvcnQgZnVuY3Rpb24gcmVvcmRlclN0YXR1c0JhckVudHJpZXMoXG4gIGVudHJpZXM6IFN0YXR1c0JhckVudHJ5W10sXG4gIGRyYWdnZWRJZDogc3RyaW5nLFxuICB0YXJnZXRJZDogc3RyaW5nXG4pOiBTdGF0dXNCYXJFbnRyeVtdIHtcbiAgaWYgKGRyYWdnZWRJZCA9PT0gdGFyZ2V0SWQpIHJldHVybiBlbnRyaWVzO1xuXG4gIGNvbnN0IGRyYWdnZWQgPSBlbnRyaWVzLmZpbmQoKGVudHJ5KSA9PiBlbnRyeS5pZCA9PT0gZHJhZ2dlZElkKTtcbiAgY29uc3QgdGFyZ2V0ID0gZW50cmllcy5maW5kKChlbnRyeSkgPT4gZW50cnkuaWQgPT09IHRhcmdldElkKTtcbiAgaWYgKCFkcmFnZ2VkIHx8ICF0YXJnZXQpIHJldHVybiBlbnRyaWVzO1xuXG4gIGNvbnN0IGRyYWdnZWRPcmRlciA9IGRyYWdnZWQub3JkZXI7XG4gIGNvbnN0IHRhcmdldE9yZGVyID0gdGFyZ2V0Lm9yZGVyO1xuICBjb25zdCByZW9yZGVyZWQgPSBlbnRyaWVzLmZpbHRlcigoZW50cnkpID0+IGVudHJ5LmlkICE9PSBkcmFnZ2VkSWQpO1xuICBjb25zdCBuZXdUYXJnZXRJbmRleCA9IHJlb3JkZXJlZC5maW5kSW5kZXgoXG4gICAgKGVudHJ5KSA9PiBlbnRyeS5pZCA9PT0gdGFyZ2V0SWRcbiAgKTtcblxuICByZW9yZGVyZWQuc3BsaWNlKFxuICAgIG5ld1RhcmdldEluZGV4ICsgKGRyYWdnZWRPcmRlciA8IHRhcmdldE9yZGVyID8gMSA6IDApLFxuICAgIDAsXG4gICAgZHJhZ2dlZFxuICApO1xuICByZXR1cm4gcmVvcmRlcmVkLm1hcCgoZW50cnksIGluZGV4KSA9PiAoeyAuLi5lbnRyeSwgb3JkZXI6IGluZGV4IH0pKTtcbn1cblxuZXhwb3J0IGZ1bmN0aW9uIHJlbW92ZVN0YXR1c0JhckVudHJ5KFxuICBlbnRyaWVzOiBTdGF0dXNCYXJFbnRyeVtdLFxuICBpZDogc3RyaW5nXG4pOiBTdGF0dXNCYXJFbnRyeVtdIHtcbiAgcmV0dXJuIGVudHJpZXNcbiAgICAuZmlsdGVyKChlbnRyeSkgPT4gZW50cnkuaWQgIT09IGlkKVxuICAgIC5tYXAoKGVudHJ5LCBpbmRleCkgPT4gKHsgLi4uZW50cnksIG9yZGVyOiBpbmRleCB9KSk7XG59XG5cbmV4cG9ydCBmdW5jdGlvbiBjcmVhdGVTdGF0dXNCYXJFbnRyeShpZDogc3RyaW5nLCBvcmRlcjogbnVtYmVyKTogU3RhdHVzQmFyRW50cnkge1xuICByZXR1cm4ge1xuICAgIGlkLFxuICAgIHRpdGxlOiBcIldvcmRzOiBcIixcbiAgICB0eXBlOiBcImNvdW50XCIsXG4gICAgcmFuZ2U6IFwiZGF5XCIsXG4gICAgZGlzcGxheVR5cGU6IFwidG90YWxcIixcbiAgICBvcmRlcixcbiAgfTtcbn1cbiIsICJpbXBvcnQgeyBBcHAsIE5vdGljZSwgUGx1Z2luU2V0dGluZ1RhYiwgU2V0dGluZyB9IGZyb20gXCJvYnNpZGlhblwiO1xuaW1wb3J0IHR5cGUgRWZmb3J0Q291bnRlclBsdWdpbiBmcm9tIFwiLi9tYWluLnRzXCI7XG5pbXBvcnQge1xuICBBVkVSQUdFX0lOVEVSVkFMX09QVElPTlMsXG4gIERFRkFVTFRfU0VUVElOR1MsXG4gIERJU1BMQVlfT1BUSU9OUyxcbiAgUkFOR0VfT1BUSU9OUyxcbiAgY3JlYXRlU3RhdHVzQmFyRW50cnksXG4gIHJlbW92ZVN0YXR1c0JhckVudHJ5LFxuICByZW9yZGVyU3RhdHVzQmFyRW50cmllcyxcbiAgdHlwZSBTdGF0dXNCYXJFbnRyeSxcbn0gZnJvbSBcIi4vc2V0dGluZ3MudHNcIjtcbmltcG9ydCB7IGdlbmVyYXRlVVVJRCB9IGZyb20gXCIuL3V1aWQudHNcIjtcblxuZXhwb3J0IGNsYXNzIEVmZm9ydENvdW50ZXJTZXR0aW5nVGFiIGV4dGVuZHMgUGx1Z2luU2V0dGluZ1RhYiB7XG4gIHBsdWdpbjogRWZmb3J0Q291bnRlclBsdWdpbjtcbiAgZHJhZ2dlZEVudHJ5OiBTdGF0dXNCYXJFbnRyeSB8IG51bGwgPSBudWxsO1xuXG4gIGNvbnN0cnVjdG9yKGFwcDogQXBwLCBwbHVnaW46IEVmZm9ydENvdW50ZXJQbHVnaW4pIHtcbiAgICBzdXBlcihhcHAsIHBsdWdpbik7XG4gICAgdGhpcy5wbHVnaW4gPSBwbHVnaW47XG4gIH1cblxuICBwYXJzZVBpeGVsU2l6ZShcbiAgICB2YWx1ZTogc3RyaW5nLFxuICAgIGZhbGxiYWNrOiBudW1iZXIsXG4gICAgbWluOiBudW1iZXIsXG4gICAgbWF4OiBudW1iZXJcbiAgKTogbnVtYmVyIHwgbnVsbCB7XG4gICAgY29uc3QgcGFyc2VkID0gTnVtYmVyKHZhbHVlKTtcbiAgICBpZiAoIU51bWJlci5pc0ludGVnZXIocGFyc2VkKSB8fCBwYXJzZWQgPCBtaW4gfHwgcGFyc2VkID4gbWF4KSB7XG4gICAgICBuZXcgTm90aWNlKGBFbnRlciBhIHdob2xlIG51bWJlciBmcm9tICR7bWlufSB0byAke21heH1gKTtcbiAgICAgIHJldHVybiBudWxsO1xuICAgIH1cblxuICAgIHJldHVybiBwYXJzZWQgfHwgZmFsbGJhY2s7XG4gIH1cblxuICBpc1ZhbGlkQ3NzQ29sb3IodmFsdWU6IHN0cmluZyk6IGJvb2xlYW4ge1xuICAgIHJldHVybiB2YWx1ZSA9PT0gXCJ0cmFuc3BhcmVudFwiIHx8IENTUy5zdXBwb3J0cyhcImNvbG9yXCIsIHZhbHVlKTtcbiAgfVxuXG4gIGFzeW5jIHVwZGF0ZUNvbG9yU2V0dGluZyhcbiAgICB2YWx1ZTogc3RyaW5nLFxuICAgIGZhbGxiYWNrOiBzdHJpbmcsXG4gICAgYXNzaWduOiAodmFsdWU6IHN0cmluZykgPT4gdm9pZFxuICApIHtcbiAgICBjb25zdCBuZXh0VmFsdWUgPSB2YWx1ZS50cmltKCkgfHwgZmFsbGJhY2s7XG4gICAgaWYgKCF0aGlzLmlzVmFsaWRDc3NDb2xvcihuZXh0VmFsdWUpKSB7XG4gICAgICBuZXcgTm90aWNlKFwiRW50ZXIgYSB2YWxpZCBDU1MgY29sb3IsIHN1Y2ggYXMgI2RjZGRkZSBvciB0cmFuc3BhcmVudFwiKTtcbiAgICAgIHJldHVybjtcbiAgICB9XG5cbiAgICBhc3NpZ24obmV4dFZhbHVlKTtcbiAgICBhd2FpdCB0aGlzLnBsdWdpbi5zYXZlQW5kQXBwbHlTZXR0aW5ncygpO1xuICB9XG5cbiAgZGlzcGxheSgpOiB2b2lkIHtcbiAgICBjb25zdCB7IGNvbnRhaW5lckVsIH0gPSB0aGlzO1xuICAgIGNvbnRhaW5lckVsLmVtcHR5KCk7XG5cbiAgICBjb250YWluZXJFbC5jcmVhdGVFbChcImgyXCIsIHsgdGV4dDogXCJFZmZvcnQgQ291bnRlciBTZXR0aW5nc1wiIH0pO1xuXG4gICAgLy8gRGF0YWJhc2UgY2hlY2tcbiAgICBuZXcgU2V0dGluZyhjb250YWluZXJFbClcbiAgICAgIC5zZXROYW1lKFwiRGF0YWJhc2UgU3RhdHVzXCIpXG4gICAgICAuc2V0RGVzYyhcIkNoZWNrIGFuZCBpbml0aWFsaXplIGRhdGFiYXNlLmpzb25cIilcbiAgICAgIC5hZGRCdXR0b24oKGJ1dHRvbikgPT5cbiAgICAgICAgYnV0dG9uLnNldEJ1dHRvblRleHQoXCJDaGVjayBEYXRhYmFzZVwiKS5vbkNsaWNrKGFzeW5jICgpID0+IHtcbiAgICAgICAgICB0cnkge1xuICAgICAgICAgICAgY29uc3QgY3JlYXRlZCA9IGF3YWl0IHRoaXMucGx1Z2luLmluaXRpYWxpemVEYXRhYmFzZSgpO1xuICAgICAgICAgICAgbmV3IE5vdGljZShcbiAgICAgICAgICAgICAgY3JlYXRlZCA/IFwiRGF0YWJhc2UgY3JlYXRlZCBzdWNjZXNzZnVsbHlcIiA6IFwiRGF0YWJhc2UgYWxyZWFkeSBleGlzdHNcIlxuICAgICAgICAgICAgKTtcbiAgICAgICAgICB9IGNhdGNoIHtcbiAgICAgICAgICAgIG5ldyBOb3RpY2UoXCJGYWlsZWQgdG8gY3JlYXRlIGRhdGFiYXNlXCIpO1xuICAgICAgICAgIH1cbiAgICAgICAgfSlcbiAgICAgICk7XG5cbiAgICAvLyBJbXBvcnQvRXhwb3J0XG4gICAgbmV3IFNldHRpbmcoY29udGFpbmVyRWwpXG4gICAgICAuc2V0TmFtZShcIkltcG9ydC9FeHBvcnQgRGF0YWJhc2VcIilcbiAgICAgIC5zZXREZXNjKFwiQmFja3VwIG9yIHJlc3RvcmUgeW91ciB3b3JkIGNvdW50IGRhdGFcIilcbiAgICAgIC5hZGRCdXR0b24oKGJ1dHRvbikgPT5cbiAgICAgICAgYnV0dG9uLnNldEJ1dHRvblRleHQoXCJFeHBvcnRcIikub25DbGljayhhc3luYyAoKSA9PiB7XG4gICAgICAgICAgY29uc3QgZGF0YSA9IHRoaXMucGx1Z2luLmV4cG9ydERhdGFiYXNlSnNvbigpO1xuICAgICAgICAgIGNvbnN0IGJsb2IgPSBuZXcgQmxvYihbZGF0YV0sIHsgdHlwZTogXCJhcHBsaWNhdGlvbi9qc29uXCIgfSk7XG4gICAgICAgICAgY29uc3QgdXJsID0gVVJMLmNyZWF0ZU9iamVjdFVSTChibG9iKTtcbiAgICAgICAgICBjb25zdCBhID0gZG9jdW1lbnQuY3JlYXRlRWxlbWVudChcImFcIik7XG4gICAgICAgICAgYS5ocmVmID0gdXJsO1xuICAgICAgICAgIGEuZG93bmxvYWQgPSBcImVmZm9ydC1jb3VudGVyLWJhY2t1cC5qc29uXCI7XG4gICAgICAgICAgYS5jbGljaygpO1xuICAgICAgICAgIFVSTC5yZXZva2VPYmplY3RVUkwodXJsKTtcbiAgICAgICAgfSlcbiAgICAgIClcbiAgICAgIC5hZGRCdXR0b24oKGJ1dHRvbikgPT5cbiAgICAgICAgYnV0dG9uLnNldEJ1dHRvblRleHQoXCJJbXBvcnRcIikub25DbGljayhhc3luYyAoKSA9PiB7XG4gICAgICAgICAgY29uc3QgaW5wdXQgPSBkb2N1bWVudC5jcmVhdGVFbGVtZW50KFwiaW5wdXRcIik7XG4gICAgICAgICAgaW5wdXQudHlwZSA9IFwiZmlsZVwiO1xuICAgICAgICAgIGlucHV0LmFjY2VwdCA9IFwiLmpzb25cIjtcbiAgICAgICAgICBpbnB1dC5vbmNoYW5nZSA9IGFzeW5jICgpID0+IHtcbiAgICAgICAgICAgIGNvbnN0IGZpbGUgPSBpbnB1dC5maWxlcz8uWzBdO1xuICAgICAgICAgICAgaWYgKCFmaWxlKSByZXR1cm47XG5cbiAgICAgICAgICAgIGNvbnN0IHRleHQgPSBhd2FpdCBmaWxlLnRleHQoKTtcbiAgICAgICAgICAgIHRyeSB7XG4gICAgICAgICAgICAgIGF3YWl0IHRoaXMucGx1Z2luLmltcG9ydERhdGFiYXNlSnNvbih0ZXh0KTtcbiAgICAgICAgICAgICAgbmV3IE5vdGljZShcIkRhdGFiYXNlIGltcG9ydGVkIHN1Y2Nlc3NmdWxseVwiKTtcbiAgICAgICAgICAgIH0gY2F0Y2gge1xuICAgICAgICAgICAgICBuZXcgTm90aWNlKFwiRmFpbGVkIHRvIGltcG9ydDogSW52YWxpZCBKU09OIGZpbGVcIik7XG4gICAgICAgICAgICB9XG4gICAgICAgICAgfTtcbiAgICAgICAgICBpbnB1dC5jbGljaygpO1xuICAgICAgICB9KVxuICAgICAgKTtcblxuICAgIC8vIEFwcGVhcmFuY2Ugc2V0dGluZ3NcbiAgICBuZXcgU2V0dGluZyhjb250YWluZXJFbClcbiAgICAgIC5zZXROYW1lKFwiVGl0bGUgRm9udCBTaXplXCIpXG4gICAgICAuc2V0RGVzYyhcIlN0YXR1cyBiYXIgdGl0bGUvbGFiZWwgZm9udCBzaXplIGluIHBpeGVsc1wiKVxuICAgICAgLmFkZFRleHQoKHRleHQpID0+XG4gICAgICAgIHRleHRcbiAgICAgICAgICAuc2V0UGxhY2Vob2xkZXIoXCIxNFwiKVxuICAgICAgICAgIC5zZXRWYWx1ZShTdHJpbmcodGhpcy5wbHVnaW4uc2V0dGluZ3MuZm9udFNpemUpKVxuICAgICAgICAgIC5vbkNoYW5nZShhc3luYyAodmFsdWUpID0+IHtcbiAgICAgICAgICAgIGNvbnN0IHNpemUgPSB0aGlzLnBhcnNlUGl4ZWxTaXplKHZhbHVlLCAxNCwgOCwgNDgpO1xuICAgICAgICAgICAgaWYgKHNpemUgPT09IG51bGwpIHJldHVybjtcblxuICAgICAgICAgICAgdGhpcy5wbHVnaW4uc2V0dGluZ3MuZm9udFNpemUgPSBzaXplO1xuICAgICAgICAgICAgYXdhaXQgdGhpcy5wbHVnaW4uc2F2ZUFuZEFwcGx5U2V0dGluZ3MoKTtcbiAgICAgICAgICB9KVxuICAgICAgKTtcblxuICAgIG5ldyBTZXR0aW5nKGNvbnRhaW5lckVsKVxuICAgICAgLnNldE5hbWUoXCJEYXRhIEZvbnQgU2l6ZVwiKVxuICAgICAgLnNldERlc2MoXCJTdGF0dXMgYmFyIGRhdGEvbnVtYmVyIGZvbnQgc2l6ZSBpbiBwaXhlbHNcIilcbiAgICAgIC5hZGRUZXh0KCh0ZXh0KSA9PlxuICAgICAgICB0ZXh0XG4gICAgICAgICAgLnNldFBsYWNlaG9sZGVyKFwiMTRcIilcbiAgICAgICAgICAuc2V0VmFsdWUoU3RyaW5nKHRoaXMucGx1Z2luLnNldHRpbmdzLmRhdGFGb250U2l6ZSkpXG4gICAgICAgICAgLm9uQ2hhbmdlKGFzeW5jICh2YWx1ZSkgPT4ge1xuICAgICAgICAgICAgY29uc3Qgc2l6ZSA9IHRoaXMucGFyc2VQaXhlbFNpemUodmFsdWUsIDE0LCA4LCA2NCk7XG4gICAgICAgICAgICBpZiAoc2l6ZSA9PT0gbnVsbCkgcmV0dXJuO1xuXG4gICAgICAgICAgICB0aGlzLnBsdWdpbi5zZXR0aW5ncy5kYXRhRm9udFNpemUgPSBzaXplO1xuICAgICAgICAgICAgYXdhaXQgdGhpcy5wbHVnaW4uc2F2ZUFuZEFwcGx5U2V0dGluZ3MoKTtcbiAgICAgICAgICB9KVxuICAgICAgKTtcblxuICAgIG5ldyBTZXR0aW5nKGNvbnRhaW5lckVsKVxuICAgICAgLnNldE5hbWUoXCJGb250IENvbG9yXCIpXG4gICAgICAuc2V0RGVzYyhcIlN0YXR1cyBiYXIgdGV4dCBjb2xvclwiKVxuICAgICAgLmFkZFRleHQoKHRleHQpID0+XG4gICAgICAgIHRleHRcbiAgICAgICAgICAuc2V0UGxhY2Vob2xkZXIoXCIjZGNkZGRlXCIpXG4gICAgICAgICAgLnNldFZhbHVlKHRoaXMucGx1Z2luLnNldHRpbmdzLmZvbnRDb2xvcilcbiAgICAgICAgICAub25DaGFuZ2UoYXN5bmMgKHZhbHVlKSA9PiB7XG4gICAgICAgICAgICBhd2FpdCB0aGlzLnVwZGF0ZUNvbG9yU2V0dGluZyhcbiAgICAgICAgICAgICAgdmFsdWUsXG4gICAgICAgICAgICAgIERFRkFVTFRfU0VUVElOR1MuZm9udENvbG9yLFxuICAgICAgICAgICAgICAobmV4dFZhbHVlKSA9PiB7XG4gICAgICAgICAgICAgICAgdGhpcy5wbHVnaW4uc2V0dGluZ3MuZm9udENvbG9yID0gbmV4dFZhbHVlO1xuICAgICAgICAgICAgICB9XG4gICAgICAgICAgICApO1xuICAgICAgICAgIH0pXG4gICAgICApO1xuXG4gICAgbmV3IFNldHRpbmcoY29udGFpbmVyRWwpXG4gICAgICAuc2V0TmFtZShcIkJhY2tncm91bmQgQ29sb3JcIilcbiAgICAgIC5zZXREZXNjKFwiU3RhdHVzIGJhciBiYWNrZ3JvdW5kIGNvbG9yXCIpXG4gICAgICAuYWRkVGV4dCgodGV4dCkgPT5cbiAgICAgICAgdGV4dFxuICAgICAgICAgIC5zZXRQbGFjZWhvbGRlcihcInRyYW5zcGFyZW50XCIpXG4gICAgICAgICAgLnNldFZhbHVlKHRoaXMucGx1Z2luLnNldHRpbmdzLmJhY2tncm91bmRDb2xvcilcbiAgICAgICAgICAub25DaGFuZ2UoYXN5bmMgKHZhbHVlKSA9PiB7XG4gICAgICAgICAgICBhd2FpdCB0aGlzLnVwZGF0ZUNvbG9yU2V0dGluZyhcbiAgICAgICAgICAgICAgdmFsdWUsXG4gICAgICAgICAgICAgIERFRkFVTFRfU0VUVElOR1MuYmFja2dyb3VuZENvbG9yLFxuICAgICAgICAgICAgICAobmV4dFZhbHVlKSA9PiB7XG4gICAgICAgICAgICAgICAgdGhpcy5wbHVnaW4uc2V0dGluZ3MuYmFja2dyb3VuZENvbG9yID0gbmV4dFZhbHVlO1xuICAgICAgICAgICAgICB9XG4gICAgICAgICAgICApO1xuICAgICAgICAgIH0pXG4gICAgICApO1xuXG4gICAgbmV3IFNldHRpbmcoY29udGFpbmVyRWwpXG4gICAgICAuc2V0TmFtZShcIkFjdGl2ZSBJbmRpY2F0b3JcIilcbiAgICAgIC5zZXREZXNjKFwiU2hvdyB0cmFja2luZyBzdGF0dXMgaW5kaWNhdG9yXCIpXG4gICAgICAuYWRkVG9nZ2xlKCh0b2dnbGUpID0+XG4gICAgICAgIHRvZ2dsZVxuICAgICAgICAgIC5zZXRWYWx1ZSh0aGlzLnBsdWdpbi5zZXR0aW5ncy5zaG93QWN0aXZlSW5kaWNhdG9yKVxuICAgICAgICAgIC5vbkNoYW5nZShhc3luYyAodmFsdWUpID0+IHtcbiAgICAgICAgICAgIHRoaXMucGx1Z2luLnNldHRpbmdzLnNob3dBY3RpdmVJbmRpY2F0b3IgPSB2YWx1ZTtcbiAgICAgICAgICAgIGF3YWl0IHRoaXMucGx1Z2luLnNhdmVBbmRBcHBseVNldHRpbmdzKCk7XG4gICAgICAgICAgfSlcbiAgICAgICk7XG5cbiAgICAvLyBJbmRpY2F0b3IgZm9udCBzaXplIHNldHRpbmcgKG9ubHkgc2hvdyBpZiBpbmRpY2F0b3IgaXMgZW5hYmxlZClcbiAgICBpZiAodGhpcy5wbHVnaW4uc2V0dGluZ3Muc2hvd0FjdGl2ZUluZGljYXRvcikge1xuICAgICAgbmV3IFNldHRpbmcoY29udGFpbmVyRWwpXG4gICAgICAgIC5zZXROYW1lKFwiSW5kaWNhdG9yIEZvbnQgU2l6ZVwiKVxuICAgICAgICAuc2V0RGVzYyhcIkFjdGl2ZSBpbmRpY2F0b3IgaWNvbiBzaXplIGluIHBpeGVsc1wiKVxuICAgICAgICAuYWRkVGV4dCgodGV4dCkgPT5cbiAgICAgICAgICB0ZXh0XG4gICAgICAgICAgICAuc2V0UGxhY2Vob2xkZXIoXCIxMFwiKVxuICAgICAgICAgICAgLnNldFZhbHVlKFN0cmluZyh0aGlzLnBsdWdpbi5zZXR0aW5ncy5pbmRpY2F0b3JGb250U2l6ZSkpXG4gICAgICAgICAgICAub25DaGFuZ2UoYXN5bmMgKHZhbHVlKSA9PiB7XG4gICAgICAgICAgICAgIGNvbnN0IHNpemUgPSB0aGlzLnBhcnNlUGl4ZWxTaXplKHZhbHVlLCAxMCwgNCwgMzIpO1xuICAgICAgICAgICAgICBpZiAoc2l6ZSA9PT0gbnVsbCkgcmV0dXJuO1xuXG4gICAgICAgICAgICAgIHRoaXMucGx1Z2luLnNldHRpbmdzLmluZGljYXRvckZvbnRTaXplID0gc2l6ZTtcbiAgICAgICAgICAgICAgYXdhaXQgdGhpcy5wbHVnaW4uc2F2ZUFuZEFwcGx5U2V0dGluZ3MoKTtcbiAgICAgICAgICAgIH0pXG4gICAgICAgICk7XG4gICAgfVxuXG4gICAgLy8gU3RhdHVzIGJhciBlbnRyaWVzXG4gICAgY29udGFpbmVyRWwuY3JlYXRlRWwoXCJoM1wiLCB7IHRleHQ6IFwiU3RhdHVzIEJhciBFbnRyaWVzXCIgfSk7XG4gICAgY29udGFpbmVyRWwuY3JlYXRlRWwoXCJwXCIsIHtcbiAgICAgIHRleHQ6IFwiRHJhZyB0aGUgXHUyNjMwIGhhbmRsZSB0byByZW9yZGVyIGVudHJpZXNcIixcbiAgICAgIGNsczogXCJzZXR0aW5nLWl0ZW0tZGVzY3JpcHRpb25cIixcbiAgICB9KTtcblxuICAgIGNvbnN0IGVudHJpZXNDb250YWluZXIgPSBjb250YWluZXJFbC5jcmVhdGVEaXYoXCJzdGF0dXMtYmFyLWVudHJpZXNcIik7XG4gICAgdGhpcy5kaXNwbGF5U3RhdHVzQmFyRW50cmllcyhlbnRyaWVzQ29udGFpbmVyKTtcblxuICAgIG5ldyBTZXR0aW5nKGNvbnRhaW5lckVsKS5hZGRCdXR0b24oKGJ1dHRvbikgPT5cbiAgICAgIGJ1dHRvbi5zZXRCdXR0b25UZXh0KFwiKyBBZGQgRW50cnlcIikub25DbGljayhhc3luYyAoKSA9PiB7XG4gICAgICAgIGNvbnN0IG5ld0VudHJ5ID0gY3JlYXRlU3RhdHVzQmFyRW50cnkoXG4gICAgICAgICAgZ2VuZXJhdGVVVUlEKCksXG4gICAgICAgICAgdGhpcy5wbHVnaW4uc2V0dGluZ3Muc3RhdHVzQmFyRW50cmllcy5sZW5ndGhcbiAgICAgICAgKTtcbiAgICAgICAgdGhpcy5wbHVnaW4uc2V0dGluZ3Muc3RhdHVzQmFyRW50cmllcy5wdXNoKG5ld0VudHJ5KTtcbiAgICAgICAgYXdhaXQgdGhpcy5wbHVnaW4uc2F2ZUFuZEFwcGx5U2V0dGluZ3MoKTtcbiAgICAgICAgdGhpcy5kaXNwbGF5KCk7XG4gICAgICB9KVxuICAgICk7XG4gIH1cblxuICBkaXNwbGF5U3RhdHVzQmFyRW50cmllcyhjb250YWluZXI6IEhUTUxFbGVtZW50KSB7XG4gICAgY29udGFpbmVyLmVtcHR5KCk7XG5cbiAgICBjb25zdCBzb3J0ZWRFbnRyaWVzID0gW1xuICAgICAgLi4udGhpcy5wbHVnaW4uc2V0dGluZ3Muc3RhdHVzQmFyRW50cmllcyxcbiAgICBdLnNvcnQoKGEsIGIpID0+IGEub3JkZXIgLSBiLm9yZGVyKTtcblxuICAgIGZvciAoY29uc3QgZW50cnkgb2Ygc29ydGVkRW50cmllcykge1xuICAgICAgY29uc3QgZW50cnlSb3cgPSBjb250YWluZXIuY3JlYXRlRGl2KFwic3RhdHVzLWJhci1lbnRyeS1yb3dcIik7XG4gICAgICBlbnRyeVJvdy5zZXRBdHRyaWJ1dGUoXCJkYXRhLWVudHJ5LWlkXCIsIGVudHJ5LmlkKTtcblxuICAgICAgLy8gRHJhZyBoYW5kbGUgd2l0aCBhY3R1YWwgZHJhZyBmdW5jdGlvbmFsaXR5XG4gICAgICBjb25zdCBkcmFnSGFuZGxlID0gZW50cnlSb3cuY3JlYXRlRGl2KFwiZHJhZy1oYW5kbGVcIik7XG4gICAgICBkcmFnSGFuZGxlLnNldFRleHQoXCJcdTI2MzBcIik7XG4gICAgICBkcmFnSGFuZGxlLnNldEF0dHJpYnV0ZShcImRyYWdnYWJsZVwiLCBcInRydWVcIik7XG5cbiAgICAgIGRyYWdIYW5kbGUuYWRkRXZlbnRMaXN0ZW5lcihcImRyYWdzdGFydFwiLCAoZSkgPT4ge1xuICAgICAgICB0aGlzLmRyYWdnZWRFbnRyeSA9IGVudHJ5O1xuICAgICAgICBlbnRyeVJvdy5hZGRDbGFzcyhcImRyYWdnaW5nXCIpO1xuICAgICAgICBlLmRhdGFUcmFuc2Zlcj8uc2V0RGF0YShcInRleHQvcGxhaW5cIiwgZW50cnkuaWQpO1xuICAgICAgfSk7XG5cbiAgICAgIGRyYWdIYW5kbGUuYWRkRXZlbnRMaXN0ZW5lcihcImRyYWdlbmRcIiwgKCkgPT4ge1xuICAgICAgICB0aGlzLmRyYWdnZWRFbnRyeSA9IG51bGw7XG4gICAgICAgIGVudHJ5Um93LnJlbW92ZUNsYXNzKFwiZHJhZ2dpbmdcIik7XG4gICAgICAgIGNvbnRhaW5lclxuICAgICAgICAgIC5xdWVyeVNlbGVjdG9yQWxsKFwiLnN0YXR1cy1iYXItZW50cnktcm93XCIpXG4gICAgICAgICAgLmZvckVhY2goKGVsKSA9PiBlbC5yZW1vdmVDbGFzcyhcImRyYWctb3ZlclwiKSk7XG4gICAgICB9KTtcblxuICAgICAgZW50cnlSb3cuYWRkRXZlbnRMaXN0ZW5lcihcImRyYWdvdmVyXCIsIChlKSA9PiB7XG4gICAgICAgIGUucHJldmVudERlZmF1bHQoKTtcbiAgICAgICAgaWYgKHRoaXMuZHJhZ2dlZEVudHJ5ICYmIHRoaXMuZHJhZ2dlZEVudHJ5LmlkICE9PSBlbnRyeS5pZCkge1xuICAgICAgICAgIGVudHJ5Um93LmFkZENsYXNzKFwiZHJhZy1vdmVyXCIpO1xuICAgICAgICB9XG4gICAgICB9KTtcblxuICAgICAgZW50cnlSb3cuYWRkRXZlbnRMaXN0ZW5lcihcImRyYWdsZWF2ZVwiLCAoKSA9PiB7XG4gICAgICAgIGVudHJ5Um93LnJlbW92ZUNsYXNzKFwiZHJhZy1vdmVyXCIpO1xuICAgICAgfSk7XG5cbiAgICAgIGVudHJ5Um93LmFkZEV2ZW50TGlzdGVuZXIoXCJkcm9wXCIsIGFzeW5jIChlKSA9PiB7XG4gICAgICAgIGUucHJldmVudERlZmF1bHQoKTtcbiAgICAgICAgZW50cnlSb3cucmVtb3ZlQ2xhc3MoXCJkcmFnLW92ZXJcIik7XG5cbiAgICAgICAgaWYgKHRoaXMuZHJhZ2dlZEVudHJ5ICYmIHRoaXMuZHJhZ2dlZEVudHJ5LmlkICE9PSBlbnRyeS5pZCkge1xuICAgICAgICAgIHRoaXMucGx1Z2luLnNldHRpbmdzLnN0YXR1c0JhckVudHJpZXMgPSByZW9yZGVyU3RhdHVzQmFyRW50cmllcyhcbiAgICAgICAgICAgIHRoaXMucGx1Z2luLnNldHRpbmdzLnN0YXR1c0JhckVudHJpZXMsXG4gICAgICAgICAgICB0aGlzLmRyYWdnZWRFbnRyeS5pZCxcbiAgICAgICAgICAgIGVudHJ5LmlkXG4gICAgICAgICAgKTtcbiAgICAgICAgICBhd2FpdCB0aGlzLnBsdWdpbi5zYXZlQW5kQXBwbHlTZXR0aW5ncygpO1xuICAgICAgICAgIHRoaXMuZGlzcGxheSgpO1xuICAgICAgICB9XG4gICAgICB9KTtcblxuICAgICAgLy8gVGl0bGUgZmllbGRcbiAgICAgIGNvbnN0IHRpdGxlRmllbGQgPSBlbnRyeVJvdy5jcmVhdGVEaXYoKTtcbiAgICAgIHRpdGxlRmllbGQuY3JlYXRlRWwoXCJsYWJlbFwiLCB7IHRleHQ6IFwiVGl0bGVcIiB9KTtcbiAgICAgIGNvbnN0IHRpdGxlSW5wdXQgPSB0aXRsZUZpZWxkLmNyZWF0ZUVsKFwiaW5wdXRcIiwgeyB0eXBlOiBcInRleHRcIiB9KTtcbiAgICAgIHRpdGxlSW5wdXQudmFsdWUgPSBlbnRyeS50aXRsZTtcbiAgICAgIHRpdGxlSW5wdXQuYWRkRXZlbnRMaXN0ZW5lcihcImNoYW5nZVwiLCBhc3luYyAoKSA9PiB7XG4gICAgICAgIGVudHJ5LnRpdGxlID0gdGl0bGVJbnB1dC52YWx1ZTtcbiAgICAgICAgYXdhaXQgdGhpcy5wbHVnaW4uc2F2ZUFuZEFwcGx5U2V0dGluZ3MoKTtcbiAgICAgIH0pO1xuXG4gICAgICAvLyBSYW5nZSBkcm9wZG93blxuICAgICAgY29uc3QgcmFuZ2VGaWVsZCA9IGVudHJ5Um93LmNyZWF0ZURpdigpO1xuICAgICAgY29uc3QgaXNSYW5nZURpc2FibGVkID1cbiAgICAgICAgZW50cnkuZGlzcGxheVR5cGUgPT09IFwibm90ZVwiIHx8IGVudHJ5LmRpc3BsYXlUeXBlID09PSBcInZhdWx0XCI7XG4gICAgICBpZiAoaXNSYW5nZURpc2FibGVkKSB7XG4gICAgICAgIHJhbmdlRmllbGQuYWRkQ2xhc3MoXCJmaWVsZC1kaXNhYmxlZFwiKTtcbiAgICAgIH1cbiAgICAgIHJhbmdlRmllbGQuY3JlYXRlRWwoXCJsYWJlbFwiLCB7IHRleHQ6IFwiUmFuZ2VcIiB9KTtcbiAgICAgIGNvbnN0IHJhbmdlU2VsZWN0ID0gcmFuZ2VGaWVsZC5jcmVhdGVFbChcInNlbGVjdFwiKTtcbiAgICAgIHJhbmdlU2VsZWN0LmRpc2FibGVkID0gaXNSYW5nZURpc2FibGVkO1xuICAgICAgZm9yIChjb25zdCBbdmFsdWUsIGxhYmVsXSBvZiBPYmplY3QuZW50cmllcyhSQU5HRV9PUFRJT05TKSkge1xuICAgICAgICBjb25zdCBvcHRpb24gPSByYW5nZVNlbGVjdC5jcmVhdGVFbChcIm9wdGlvblwiLCB7IHZhbHVlLCB0ZXh0OiBsYWJlbCB9KTtcbiAgICAgICAgaWYgKHZhbHVlID09PSBlbnRyeS5yYW5nZSkgb3B0aW9uLnNlbGVjdGVkID0gdHJ1ZTtcbiAgICAgIH1cbiAgICAgIHJhbmdlU2VsZWN0LmFkZEV2ZW50TGlzdGVuZXIoXCJjaGFuZ2VcIiwgYXN5bmMgKCkgPT4ge1xuICAgICAgICBlbnRyeS5yYW5nZSA9IHJhbmdlU2VsZWN0LnZhbHVlIGFzIFN0YXR1c0JhckVudHJ5W1wicmFuZ2VcIl07XG4gICAgICAgIGF3YWl0IHRoaXMucGx1Z2luLnNhdmVBbmRBcHBseVNldHRpbmdzKCk7XG4gICAgICB9KTtcblxuICAgICAgLy8gRGlzcGxheSBUeXBlIGRyb3Bkb3duXG4gICAgICBjb25zdCBkaXNwbGF5RmllbGQgPSBlbnRyeVJvdy5jcmVhdGVEaXYoKTtcbiAgICAgIGRpc3BsYXlGaWVsZC5jcmVhdGVFbChcImxhYmVsXCIsIHsgdGV4dDogXCJEaXNwbGF5IFR5cGVcIiB9KTtcbiAgICAgIGNvbnN0IGRpc3BsYXlTZWxlY3QgPSBkaXNwbGF5RmllbGQuY3JlYXRlRWwoXCJzZWxlY3RcIik7XG4gICAgICBmb3IgKGNvbnN0IFt2YWx1ZSwgbGFiZWxdIG9mIE9iamVjdC5lbnRyaWVzKERJU1BMQVlfT1BUSU9OUykpIHtcbiAgICAgICAgY29uc3Qgb3B0aW9uID0gZGlzcGxheVNlbGVjdC5jcmVhdGVFbChcIm9wdGlvblwiLCB7IHZhbHVlLCB0ZXh0OiBsYWJlbCB9KTtcbiAgICAgICAgaWYgKHZhbHVlID09PSBlbnRyeS5kaXNwbGF5VHlwZSkgb3B0aW9uLnNlbGVjdGVkID0gdHJ1ZTtcbiAgICAgIH1cbiAgICAgIGRpc3BsYXlTZWxlY3QuYWRkRXZlbnRMaXN0ZW5lcihcImNoYW5nZVwiLCBhc3luYyAoKSA9PiB7XG4gICAgICAgIGVudHJ5LmRpc3BsYXlUeXBlID1cbiAgICAgICAgICBkaXNwbGF5U2VsZWN0LnZhbHVlIGFzIFN0YXR1c0JhckVudHJ5W1wiZGlzcGxheVR5cGVcIl07XG4gICAgICAgIGF3YWl0IHRoaXMucGx1Z2luLnNhdmVBbmRBcHBseVNldHRpbmdzKCk7XG4gICAgICAgIHRoaXMuZGlzcGxheSgpO1xuICAgICAgfSk7XG5cbiAgICAgIC8vIEF2ZXJhZ2UgSW50ZXJ2YWwgKG9ubHkgZm9yIGFjdGl2ZUF2ZXJhZ2UpXG4gICAgICBjb25zdCBpbnRlcnZhbEZpZWxkID0gZW50cnlSb3cuY3JlYXRlRGl2KCk7XG4gICAgICBpZiAoZW50cnkuZGlzcGxheVR5cGUgPT09IFwiYWN0aXZlQXZlcmFnZVwiKSB7XG4gICAgICAgIGludGVydmFsRmllbGQuY3JlYXRlRWwoXCJsYWJlbFwiLCB7IHRleHQ6IFwiSW50ZXJ2YWxcIiB9KTtcbiAgICAgICAgY29uc3QgaW50ZXJ2YWxTZWxlY3QgPSBpbnRlcnZhbEZpZWxkLmNyZWF0ZUVsKFwic2VsZWN0XCIpO1xuICAgICAgICBmb3IgKGNvbnN0IFt2YWx1ZSwgbGFiZWxdIG9mIE9iamVjdC5lbnRyaWVzKFxuICAgICAgICAgIEFWRVJBR0VfSU5URVJWQUxfT1BUSU9OU1xuICAgICAgICApKSB7XG4gICAgICAgICAgY29uc3Qgb3B0aW9uID0gaW50ZXJ2YWxTZWxlY3QuY3JlYXRlRWwoXCJvcHRpb25cIiwge1xuICAgICAgICAgICAgdmFsdWUsXG4gICAgICAgICAgICB0ZXh0OiBsYWJlbCxcbiAgICAgICAgICB9KTtcbiAgICAgICAgICBpZiAodmFsdWUgPT09IChlbnRyeS5hdmVyYWdlSW50ZXJ2YWwgfHwgXCJkYXlcIikpXG4gICAgICAgICAgICBvcHRpb24uc2VsZWN0ZWQgPSB0cnVlO1xuICAgICAgICB9XG4gICAgICAgIGludGVydmFsU2VsZWN0LmFkZEV2ZW50TGlzdGVuZXIoXCJjaGFuZ2VcIiwgYXN5bmMgKCkgPT4ge1xuICAgICAgICAgIGVudHJ5LmF2ZXJhZ2VJbnRlcnZhbCA9XG4gICAgICAgICAgICBpbnRlcnZhbFNlbGVjdC52YWx1ZSBhcyBTdGF0dXNCYXJFbnRyeVtcImF2ZXJhZ2VJbnRlcnZhbFwiXTtcbiAgICAgICAgICBhd2FpdCB0aGlzLnBsdWdpbi5zYXZlQW5kQXBwbHlTZXR0aW5ncygpO1xuICAgICAgICB9KTtcbiAgICAgIH0gZWxzZSB7XG4gICAgICAgIGludGVydmFsRmllbGQuY3JlYXRlRWwoXCJsYWJlbFwiLCB7IHRleHQ6IFwiIFwiIH0pO1xuICAgICAgICBpbnRlcnZhbEZpZWxkLnN0eWxlLnZpc2liaWxpdHkgPSBcImhpZGRlblwiO1xuICAgICAgfVxuXG4gICAgICAvLyBUaXRsZSBwb3NpdGlvbiB0b2dnbGVcbiAgICAgIGNvbnN0IHBvc2l0aW9uRmllbGQgPSBlbnRyeVJvdy5jcmVhdGVEaXYoKTtcbiAgICAgIHBvc2l0aW9uRmllbGQuY3JlYXRlRWwoXCJsYWJlbFwiLCB7IHRleHQ6IFwiVGl0bGUgQWZ0ZXJcIiB9KTtcbiAgICAgIGNvbnN0IHBvc2l0aW9uQ2hlY2tib3ggPSBwb3NpdGlvbkZpZWxkLmNyZWF0ZUVsKFwiaW5wdXRcIiwge1xuICAgICAgICB0eXBlOiBcImNoZWNrYm94XCIsXG4gICAgICB9KTtcbiAgICAgIHBvc2l0aW9uQ2hlY2tib3guY2hlY2tlZCA9IGVudHJ5LnRpdGxlQWZ0ZXJWYWx1ZSB8fCBmYWxzZTtcbiAgICAgIHBvc2l0aW9uQ2hlY2tib3guYWRkRXZlbnRMaXN0ZW5lcihcImNoYW5nZVwiLCBhc3luYyAoKSA9PiB7XG4gICAgICAgIGVudHJ5LnRpdGxlQWZ0ZXJWYWx1ZSA9IHBvc2l0aW9uQ2hlY2tib3guY2hlY2tlZDtcbiAgICAgICAgYXdhaXQgdGhpcy5wbHVnaW4uc2F2ZUFuZEFwcGx5U2V0dGluZ3MoKTtcbiAgICAgIH0pO1xuXG4gICAgICAvLyBEZWxldGUgYnV0dG9uXG4gICAgICBjb25zdCBkZWxldGVCdG4gPSBlbnRyeVJvdy5jcmVhdGVFbChcImJ1dHRvblwiLCB7XG4gICAgICAgIHRleHQ6IFwiXHUwMEQ3XCIsXG4gICAgICAgIGNsczogXCJkZWxldGUtYnRuXCIsXG4gICAgICB9KTtcbiAgICAgIGRlbGV0ZUJ0bi5hZGRFdmVudExpc3RlbmVyKFwiY2xpY2tcIiwgYXN5bmMgKCkgPT4ge1xuICAgICAgICB0aGlzLnBsdWdpbi5zZXR0aW5ncy5zdGF0dXNCYXJFbnRyaWVzID0gcmVtb3ZlU3RhdHVzQmFyRW50cnkoXG4gICAgICAgICAgdGhpcy5wbHVnaW4uc2V0dGluZ3Muc3RhdHVzQmFyRW50cmllcyxcbiAgICAgICAgICBlbnRyeS5pZFxuICAgICAgICApO1xuICAgICAgICBhd2FpdCB0aGlzLnBsdWdpbi5zYXZlQW5kQXBwbHlTZXR0aW5ncygpO1xuICAgICAgICB0aGlzLmRpc3BsYXkoKTtcbiAgICAgIH0pO1xuICAgIH1cbiAgfVxufVxuIiwgImV4cG9ydCBmdW5jdGlvbiBnZW5lcmF0ZVVVSUQoKTogc3RyaW5nIHtcbiAgcmV0dXJuIFwieHh4eHh4eHgteHh4eC00eHh4LXl4eHgteHh4eHh4eHh4eHh4XCIucmVwbGFjZSgvW3h5XS9nLCBmdW5jdGlvbiAoYykge1xuICAgIGNvbnN0IHIgPSAoTWF0aC5yYW5kb20oKSAqIDE2KSB8IDA7XG4gICAgY29uc3QgdiA9IGMgPT09IFwieFwiID8gciA6IChyICYgMHgzKSB8IDB4ODtcbiAgICByZXR1cm4gdi50b1N0cmluZygxNik7XG4gIH0pO1xufVxuIiwgImltcG9ydCB7IGNvdW50V29yZHNJblRleHQgfSBmcm9tIFwiLi93b3JkLWNvdW50LnRzXCI7XG5pbXBvcnQgdHlwZSB7IENsb2NrIH0gZnJvbSBcIi4vZWZmb3J0LWludGVydmFscy50c1wiO1xuXG5leHBvcnQgaW50ZXJmYWNlIEZpbGVDb250ZW50U25hcHNob3Qge1xuICBmaWxlSWQ6IHN0cmluZztcbiAgY29udGVudDogc3RyaW5nO1xufVxuXG5leHBvcnQgY2xhc3MgV29yZERpZmZUcmFja2VyIHtcbiAgcHJpdmF0ZSBiYXNlbGluZXMgPSBuZXcgTWFwPHN0cmluZywgc3RyaW5nPigpO1xuICBwcml2YXRlIGJhc2VsaW5lV29yZENvdW50cyA9IG5ldyBNYXA8c3RyaW5nLCBudW1iZXI+KCk7XG4gIHByaXZhdGUgcGVuZGluZ0VmZm9ydCA9IDA7XG4gIHByaXZhdGUgcGFzdGVJZ25vcmVVbnRpbCA9IC0xO1xuICBwcml2YXRlIHJlYWRvbmx5IGNsb2NrOiBDbG9jaztcbiAgcHJpdmF0ZSByZWFkb25seSBwYXN0ZVdpbmRvd01zOiBudW1iZXI7XG5cbiAgY29uc3RydWN0b3IoY2xvY2s6IENsb2NrLCBwYXN0ZVdpbmRvd01zID0gMTAwMCkge1xuICAgIHRoaXMuY2xvY2sgPSBjbG9jaztcbiAgICB0aGlzLnBhc3RlV2luZG93TXMgPSBwYXN0ZVdpbmRvd01zO1xuICB9XG5cbiAgaW5pdGlhbGl6ZShzbmFwc2hvdHM6IEZpbGVDb250ZW50U25hcHNob3RbXSk6IHZvaWQge1xuICAgIHRoaXMuYmFzZWxpbmVzLmNsZWFyKCk7XG4gICAgdGhpcy5iYXNlbGluZVdvcmRDb3VudHMuY2xlYXIoKTtcblxuICAgIGZvciAoY29uc3Qgc25hcHNob3Qgb2Ygc25hcHNob3RzKSB7XG4gICAgICB0aGlzLnNldEJhc2VsaW5lKHNuYXBzaG90LmZpbGVJZCwgc25hcHNob3QuY29udGVudCk7XG4gICAgfVxuICB9XG5cbiAgc2V0QmFzZWxpbmUoZmlsZUlkOiBzdHJpbmcsIGNvbnRlbnQ6IHN0cmluZyk6IHZvaWQge1xuICAgIHRoaXMuYmFzZWxpbmVzLnNldChmaWxlSWQsIGNvbnRlbnQpO1xuICAgIHRoaXMuYmFzZWxpbmVXb3JkQ291bnRzLnNldChmaWxlSWQsIGNvdW50V29yZHNJblRleHQoY29udGVudCkpO1xuICB9XG5cbiAgZm9yZ2V0KGZpbGVJZDogc3RyaW5nKTogdm9pZCB7XG4gICAgdGhpcy5iYXNlbGluZXMuZGVsZXRlKGZpbGVJZCk7XG4gICAgdGhpcy5iYXNlbGluZVdvcmRDb3VudHMuZGVsZXRlKGZpbGVJZCk7XG4gIH1cblxuICBtYXJrUGFzdGUoKTogdm9pZCB7XG4gICAgdGhpcy5wYXN0ZUlnbm9yZVVudGlsID0gdGhpcy5jbG9jaygpLmdldFRpbWUoKSArIHRoaXMucGFzdGVXaW5kb3dNcztcbiAgfVxuXG4gIGlzUmVjZW50UGFzdGUoKTogYm9vbGVhbiB7XG4gICAgcmV0dXJuIHRoaXMuY2xvY2soKS5nZXRUaW1lKCkgPD0gdGhpcy5wYXN0ZUlnbm9yZVVudGlsO1xuICB9XG5cbiAgZ2V0UGVuZGluZ0VmZm9ydCgpOiBudW1iZXIge1xuICAgIHJldHVybiB0aGlzLnBlbmRpbmdFZmZvcnQ7XG4gIH1cblxuICB0YWtlUGVuZGluZ0VmZm9ydCgpOiBudW1iZXIge1xuICAgIGNvbnN0IHBlbmRpbmdFZmZvcnQgPSB0aGlzLnBlbmRpbmdFZmZvcnQ7XG4gICAgdGhpcy5wZW5kaW5nRWZmb3J0ID0gMDtcbiAgICByZXR1cm4gcGVuZGluZ0VmZm9ydDtcbiAgfVxuXG4gIG9ic2VydmVFZGl0b3IoZmlsZUlkOiBzdHJpbmcsIGNvbnRlbnQ6IHN0cmluZyk6IG51bWJlciB7XG4gICAgY29uc3QgYmFzZWxpbmUgPSB0aGlzLmJhc2VsaW5lcy5nZXQoZmlsZUlkKTtcbiAgICBpZiAoYmFzZWxpbmUgPT09IHVuZGVmaW5lZCkge1xuICAgICAgdGhpcy5zZXRCYXNlbGluZShmaWxlSWQsIGNvbnRlbnQpO1xuICAgICAgcmV0dXJuIDA7XG4gICAgfVxuXG4gICAgY29uc3QgY3VycmVudENvdW50ID0gY291bnRXb3Jkc0luVGV4dChjb250ZW50KTtcblxuICAgIGlmICh0aGlzLmlzUmVjZW50UGFzdGUoKSkge1xuICAgICAgdGhpcy5zZXRCYXNlbGluZShmaWxlSWQsIGNvbnRlbnQpO1xuICAgICAgcmV0dXJuIDA7XG4gICAgfVxuXG4gICAgY29uc3QgcHJldmlvdXNDb3VudCA9XG4gICAgICB0aGlzLmJhc2VsaW5lV29yZENvdW50cy5nZXQoZmlsZUlkKSA/PyBjb3VudFdvcmRzSW5UZXh0KGJhc2VsaW5lKTtcbiAgICBjb25zdCBkZWx0YSA9IGN1cnJlbnRDb3VudCAtIHByZXZpb3VzQ291bnQ7XG5cbiAgICB0aGlzLnNldEJhc2VsaW5lKGZpbGVJZCwgY29udGVudCk7XG5cbiAgICBpZiAoZGVsdGEgPD0gMCkgcmV0dXJuIDA7XG5cbiAgICB0aGlzLnBlbmRpbmdFZmZvcnQgKz0gZGVsdGE7XG4gICAgcmV0dXJuIGRlbHRhO1xuICB9XG59XG4iXSwKICAibWFwcGluZ3MiOiAiOzs7Ozs7Ozs7Ozs7Ozs7Ozs7OztBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQSxJQUFBQSxtQkFNTzs7O0FDU1AsSUFBTSxtQkFBbUI7QUFFekIsU0FBUyxjQUFjLE9BQWtEO0FBQ3ZFLFNBQU8sT0FBTyxVQUFVLFlBQVksVUFBVSxRQUFRLENBQUMsTUFBTSxRQUFRLEtBQUs7QUFDNUU7QUFFQSxTQUFTLDBCQUEwQixPQUFpQztBQUNsRSxTQUFPLE9BQU8sVUFBVSxZQUFZLE9BQU8sU0FBUyxLQUFLLEtBQUssU0FBUztBQUN6RTtBQUVBLFNBQVMsZUFBZSxNQUF1QjtBQUM3QyxNQUFJLENBQUMsaUJBQWlCLEtBQUssSUFBSSxFQUFHLFFBQU87QUFFekMsUUFBTSxTQUFTLG9CQUFJLEtBQUssR0FBRyxJQUFJLGdCQUFnQjtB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bkM7QUFBQSxVQUNBLGlCQUFpQixNQUFNLG1CQUFtQjtBQUFBLFVBQzFDLE9BQU87QUFBQSxVQUNQLGtCQUFrQixLQUFLO0FBQUEsUUFDekIsQ0FBQztBQUFBLE1BQ0gsS0FBSztBQUNILGVBQU8sV0FBVyxLQUFLLFVBQVUsTUFBTSxPQUFPO0FBQUEsVUFDNUM7QUFBQSxVQUNBLE9BQU87QUFBQSxRQUNULENBQUM7QUFBQSxNQUNIO0FBQ0UsZUFBTztBQUFBLElBQ1g7QUFBQSxFQUNGO0FBQUEsRUFFUSxnQkFDTixPQUNBLE9BQ1E7QUFDUixRQUFJLFVBQVUsS0FBTSxRQUFPO0FBRTNCLFVBQU0sUUFBUTtBQUFBLE1BQ1osR0FBRyw2QkFBNkIsS0FBSyxDQUFDO0FBQUEsTUFDdEMsWUFBWSxNQUFNLFdBQVc7QUFBQSxJQUMvQjtBQUVBLFFBQUksTUFBTSxnQkFBZ0IsUUFBUTtBQUNoQyxZQUFNO0FBQUEsUUFDSixLQUFLLDBCQUEwQixPQUFPLGtCQUFrQjtBQUFBLE1BQzFEO0FBQ0EsYUFBTyxNQUFNLEtBQUssSUFBSTtBQUFBLElBQ3hCO0FBRUEsUUFBSSxNQUFNLGdCQUFnQixTQUFTO0FBQ2pDLFlBQU0sS0FBSyxjQUFjO0FBQ3pCLFlBQU0sYUFBYSxLQUFLLFlBQVksV0FBVztBQUMvQyxVQUFJLFlBQVk7QUFDZCxjQUFNLEtBQUssR0FBRyxXQUFXLFNBQVMsUUFBUTtBQUFBLE1BQzVDO0FBQ0EsYUFBTyxNQUFNLEtBQUssSUFBSTtBQUFBLElBQ3hCO0FBRUEsVUFBTSxPQUFPLEdBQUcsR0FBRyxVQUFVLE1BQU0sS0FBSyxFQUFFO0FBRTFDLFFBQUksTUFBTSxVQUFVLFdBQVc7QUFDN0IsWUFBTSxhQUFhO0FBQUEsUUFDakIsS0FBSztBQUFBLFFBQ0wsTUFBTTtBQUFBLFFBQ047QUFBQSxNQUNGO0FBQ0EsVUFBSSxZQUFZO0FBQ2QsY0FBTSxDQUFDLE1BQU0sT0FBTyxHQUFHLElBQUksV0FBVyxLQUFLLE1BQU0sR0FBRztBQUNwRCxjQUFNO0FBQUEsVUFDSixZQUFZLEdBQUcsSUFBSSxLQUFLLElBQUksS0FBSyxNQUFNLENBQUMsQ0FBQyxLQUFLO0FBQUEsWUFDNUMsV0FBVztBQUFBLFVBQ2IsQ0FBQztBQUFBLFFBQ0g7QUFBQSxNQUNGO0FBQUEsSUFDRjtBQUVBLFFBQUksTUFBTSxnQkFBZ0IsUUFBUTtBQUNoQyxVQUFJLFFBQVEsR0FBRztBQUNiLGNBQU0sS0FBSyxJQUFJLDZCQUE2QixLQUFLLENBQUMsaUJBQWlCO0FBQUEsTUFDckUsV0FBVyxRQUFRLEdBQUc7QUFDcEIsY0FBTSxLQUFLLEdBQUcsNkJBQTZCLEtBQUssQ0FBQyxpQkFBaUI7QUFBQSxNQUNwRSxPQUFPO0FBQ0wsY0FBTSxLQUFLLHFCQUFxQjtBQUFBLE1BQ2xDO0FBQUEsSUFDRjtBQUVBLFdBQU8sTUFBTSxLQUFLLElBQUk7QUFBQSxFQUN4QjtBQUNGOyIsCiAgIm5hbWVzIjogWyJpbXBvcnRfb2JzaWRpYW4iLCAiZG9jdW1lbnQiXQp9Cg==
