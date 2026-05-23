import {
	App,
	MarkdownFileInfo,
	Plugin,
	PluginSettingTab,
	Setting,
	Notice,
	Editor,
	MarkdownView,
  } from "obsidian";
import { DatabaseSchema, parseDatabaseJson, SessionData } from "./database";
import { countWordsInText } from "./word-count";
  
  // Simple UUID generator - no external dependencies needed
  function generateUUID(): string {
	return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, function (c) {
	  const r = (Math.random() * 16) | 0;
	  const v = c === "x" ? r : (r & 0x3) | 0x8;
	  return v.toString(16);
	});
  }
  
  // Interfaces
  interface StatusBarEntry {
	id: string;
	title: string;
	icon?: string;
	type: "count";
	range:
	  | "session"
	  | "hour"
	  | "day"
	  | "week"
	  | "month"
	  | "quarter"
	  | "year"
	  | "total"
	  | "last24h"
	  | "last7d"
	  | "last30d"
	  | "last90d"
	  | "last365d";
	displayType: "activeAverage" | "total" | "pace" | "note" | "vault";
	averageInterval?:
	  | "session"
	  | "minute"
	  | "hour"
	  | "day"
	  | "week"
	  | "month"
	  | "year";
	titleAfterValue?: boolean;
	order: number;
  }
  
  interface PluginSettings {
	statusBarEntries: StatusBarEntry[];
	fontSize: number;
	dataFontSize: number;
	indicatorFontSize: number;
	fontColor: string;
	backgroundColor: string;
	showActiveIndicator: boolean;
  }
  
  const DEFAULT_SETTINGS: PluginSettings = {
	statusBarEntries: [],
	fontSize: 14,
	dataFontSize: 14,
	indicatorFontSize: 10,
	fontColor: "#dcddde",
	backgroundColor: "transparent",
	showActiveIndicator: true,
  };
  
  export default class EffortCounterPlugin extends Plugin {
	settings!: PluginSettings;
	database: DatabaseSchema = {};
	currentSession!: string;
	sessionStartTime!: number;
	memoryWordCount: number = 0;
	lastFlushTime!: number;
	flushInterval!: number;
	midnightCheckInterval!: number;
	statusBarElements: Map<string, HTMLElement> = new Map();
	activeIndicator: HTMLElement | null = null;
	lastFlushSuccess: boolean = true;
	computedCache: Map<string, { value: number; timestamp: number }> = new Map();
	lastContentMap: Map<string, string> = new Map();
	tooltipElement: HTMLElement | null = null;
	vaultWordCountCache: {
	  count: number;
	  timestamp: number;
	  fileCount: number;
	} | null = null;
	noteWordCountCache: Map<string, { count: number; timestamp: number }> =
	  new Map();
	selectedTextWordCount: number | null = null;
  
	// Track paste events to ignore pasted content without discarding large typed edits.
	pasteIgnoreUntil: number = 0;
  
	async onload() {
	  // Inject CSS styles
	  this.injectStyles();
  
	  // Create tooltip element
	  this.createTooltipElement();
  
	  // Settings stored in data.json (handled automatically by Obsidian)
	  await this.loadSettings();
  
	  // Word count data stored in database.json (manually managed)
	  await this.loadDatabase();
  
	  // Initialize session
	  this.currentSession = generateUUID();
	  this.sessionStartTime = Date.now();
	  this.lastFlushTime = Date.now();
  
	  // Setup status bar
	  this.setupStatusBar();
  
	  // Initialize baseline word counts for all open files
	  this.app.workspace.iterateAllLeaves((leaf) => {
		if (leaf.view instanceof MarkdownView) {
		  const editor = leaf.view.editor;
		  const filePath = leaf.view.file?.path || "unknown";
		  const content = editor.getValue();
		  this.lastContentMap.set(filePath, content);
		}
	  });
  
	  // Register paste event handler to detect paste operations
	  this.registerDomEvent(document, "paste", () => {
		this.markPasteEvent();
	  });

	  this.registerDomEvent(document, "beforeinput", (event: InputEvent) => {
		if (event.inputType === "insertFromPaste") {
		  this.markPasteEvent();
		}
	  });
  
	  // Register editor change handler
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
  
	  // Register selection change handler via interval
	  this.registerInterval(
		window.setInterval(() => {
		  const activeView = this.app.workspace.getActiveViewOfType(MarkdownView);
		  if (activeView) {
			this.handleSelectionChange(activeView.editor, activeView);
		  }
		}, 100)
	  );
  
	  // Register file open handler to initialize baseline
	  this.registerEvent(
		this.app.workspace.on("file-open", (file) => {
		  if (file) {
			const leaf = this.app.workspace.getActiveViewOfType(MarkdownView);
			if (leaf) {
			  const editor = leaf.editor;
			  const filePath = file.path;
			  const content = editor.getValue();
			  this.lastContentMap.set(filePath, content);
  
			  // Invalidate note cache when switching files
			  this.invalidateNoteCache(filePath);
			}
		  }
		})
	  );
  
	  // Register vault events for cache invalidation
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
  
	  // Periodic flush every 5 minutes
	  this.flushInterval = window.setInterval(() => {
		this.flushToDatabase();
	  }, 5 * 60 * 1000);
  
	  // Check for midnight every minute
	  this.midnightCheckInterval = window.setInterval(() => {
		this.checkMidnight();
	  }, 60 * 1000);
  
	  // Add settings tab
	  this.addSettingTab(new EffortCounterSettingTab(this.app, this));
  
	  // Flush on unload
	  this.register(() => {
		this.flushToDatabase();
	  });
	}
  
	onunload() {
	  clearInterval(this.flushInterval);
	  clearInterval(this.midnightCheckInterval);
	  this.flushToDatabase();
  
	  // Clean up status bar elements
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
  
	  // Remove tooltip element
	  if (this.tooltipElement && this.tooltipElement.parentNode) {
		this.tooltipElement.parentNode.removeChild(this.tooltipElement);
		this.tooltipElement = null;
	  }
  
	  // Remove injected styles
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
  
	showTooltip(element: HTMLElement, content: string, event: MouseEvent) {
	  if (!this.tooltipElement) return;
  
	  this.tooltipElement.textContent = content;
	  this.tooltipElement.classList.add("show");
  
	  // Position tooltip above the element
	  const rect = element.getBoundingClientRect();
	  const tooltipRect = this.tooltipElement.getBoundingClientRect();
  
	  // Center horizontally on the element
	  let left = rect.left + rect.width / 2 - tooltipRect.width / 2;
  
	  // Position above the element with some spacing
	  let top = rect.top - tooltipRect.height - 10;
  
	  // Keep tooltip within viewport bounds
	  const padding = 10;
	  if (left < padding) left = padding;
	  if (left + tooltipRect.width > window.innerWidth - padding) {
		left = window.innerWidth - tooltipRect.width - padding;
	  }
  
	  // If tooltip would go off top of screen, show below instead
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
  
	handleEditorChange(editor: Editor, view: MarkdownView) {
	  const filePath = view.file?.path || "unknown";
	  const content = editor.getValue();
	  const wordCount = this.countWords(content);
  
	  // Get last content for this file
	  const lastContent = this.lastContentMap.get(filePath) || "";
	  const lastWordCount = this.countWords(lastContent);
  
	  // Check if this is a paste event - if so, ignore the word count change
	  if (this.isRecentPasteEvent()) {
		// Update the stored content but don't count the words
		this.lastContentMap.set(filePath, content);
		this.invalidateNoteCache(filePath);
		this.invalidateVaultCache();
		return;
	  }
  
	  const diff = wordCount - lastWordCount;
  
	  // Only count positive diffs (typing, not deleting)
	  if (wordCount > lastWordCount) {
		this.memoryWordCount += diff;
		this.invalidateCache();
		this.updateStatusBar();
	  }
  
	  // Store current content for this file
	  this.lastContentMap.set(filePath, content);
  
	  // Invalidate caches for note and vault calculations
	  this.invalidateNoteCache(filePath);
	  this.invalidateVaultCache();
	}

	markPasteEvent() {
	  this.pasteIgnoreUntil = Date.now() + 1000;
	}

	isRecentPasteEvent(): boolean {
	  return Date.now() <= this.pasteIgnoreUntil;
	}
  
	handleSelectionChange(editor: Editor, view: MarkdownView) {
	  const selection = editor.getSelection();
  
	  if (selection && selection.length > 0) {
		// Text is selected - count words in selection
		const wordCount = this.countWords(selection);
		if (this.selectedTextWordCount !== wordCount) {
		  this.selectedTextWordCount = wordCount;
		  this.updateStatusBar();
		}
	  } else {
		// No selection - clear selected text count
		if (this.selectedTextWordCount !== null) {
		  this.selectedTextWordCount = null;
		  this.updateStatusBar();
		}
	  }
	}
  
	countWords(text: string): number {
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
		new Notice("Failed to load word count database");
	  }
	}
  
	async flushToDatabase() {
	  if (this.memoryWordCount === 0) return;
  
	  try {
		const today = this.getDateString(new Date());
		const duration = Math.floor((Date.now() - this.sessionStartTime) / 1000);
  
		if (!this.database[today]) {
		  this.database[today] = [];
		}
  
		const sessionData: SessionData = {
		  schemaVersion: 1,
		  session: this.currentSession,
		  start: new Date(this.sessionStartTime).toISOString(),
		  type: "count",
		  metrics: {
			wordCount: this.memoryWordCount,
			duration: duration,
		  },
		};
  
		this.database[today].push(sessionData);
  
		const adapter = this.app.vault.adapter;
		const path = `${this.manifest.dir}/database.json`;
		await adapter.write(path, JSON.stringify(this.database, null, 2));
  
		this.lastFlushSuccess = true;
		this.lastFlushTime = Date.now();
		this.memoryWordCount = 0;
  
		// Start new session
		this.currentSession = generateUUID();
		this.sessionStartTime = Date.now();
  
		this.invalidateCache();
		this.updateStatusBar();
	  } catch (error) {
		console.error("Failed to flush to database:", error);
		this.lastFlushSuccess = false;
		this.updateActiveIndicator();
		new Notice("Failed to save word count data");
	  }
	}
  
	checkMidnight() {
	  const now = new Date();
	  const lastFlush = new Date(this.lastFlushTime);
  
	  if (now.getDate() !== lastFlush.getDate()) {
		this.flushToDatabase();
	  }
	}
  
	invalidateCache() {
	  this.computedCache.clear();
	}
  
	invalidateNoteCache(filePath: string) {
	  this.noteWordCountCache.delete(filePath);
	  this.invalidateCache();
	}
  
	invalidateVaultCache() {
	  this.vaultWordCountCache = null;
	  this.invalidateCache();
	}
  
	getDateString(date: Date): string {
	  return date.toISOString().split("T")[0];
	}
  
	setupStatusBar() {
	  // Clear existing elements - properly remove from DOM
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
  
	  // Add active indicator
	  if (this.settings.showActiveIndicator) {
		this.activeIndicator = this.addStatusBarItem();
		this.activeIndicator.addClass("effort-counter-indicator");
		this.activeIndicator.setAttribute("aria-label", "WC-Indicator");
		this.updateActiveIndicator();
	  }
  
	  // Add status bar entries
	  const sortedEntries = [...this.settings.statusBarEntries].sort(
		(a, b) => a.order - b.order
	  );
  
	  for (const entry of sortedEntries) {
		const element = this.addStatusBarItem();
		element.addClass("effort-counter-status-item");
		// Use the entry title for the aria-label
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
  
	  // Remove old listeners by using a stored handler reference
	  const newIndicator = this.activeIndicator;
	  newIndicator.onmouseenter = (e: MouseEvent) => {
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
	preserveSpaces(text: string): string {
	  // Replace leading spaces with &nbsp; and preserve other spaces
	  return text.replace(/ /g, "\u00A0"); // Use non-breaking space character
	}
  
	updateStatusBarEntry(entry: StatusBarEntry, element: HTMLElement) {
	  // For vault type, handle async computation
	  if (entry.displayType === "vault") {
		this.updateVaultStatusBarEntry(entry, element);
		return;
	  }
  
	  const value = this.computeValue(entry);
	  const formatted = value === null ? "noData" : this.formatNumber(value);
  
	  const icon = entry.icon ? `${entry.icon} ` : "";
	  const title = this.preserveSpaces(entry.title);
  
	  // Clear element and build with styled spans
	  element.empty();
  
	  if (entry.titleAfterValue) {
		// Value comes before title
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
		// Title comes before value (default)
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
  
	  // Add custom tooltip
	  const tooltipContent = this.generateTooltip(entry, value);
  
	  // Use direct event handler assignment (cleaner than cloning)
	  element.onmouseenter = (e: MouseEvent) => {
		this.showTooltip(element, tooltipContent, e);
	  };
	  element.onmouseleave = () => {
		this.hideTooltip();
	  };
	}
  
	async updateVaultStatusBarEntry(entry: StatusBarEntry, element: HTMLElement) {
	  const icon = entry.icon ? `${entry.icon} ` : "";
	  const title = this.preserveSpaces(entry.title);
  
	  // Show loading state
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
  
	  // Compute vault word count asynchronously
	  const value = await this.computeVaultWordCount();
	  const formatted = this.formatNumber(value);
  
	  // Update with actual value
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
  
	  // Add custom tooltip
	  const tooltipContent = this.generateTooltip(entry, value);
  
	  element.onmouseenter = (e: MouseEvent) => {
		this.showTooltip(element, tooltipContent, e);
	  };
	  element.onmouseleave = () => {
		this.hideTooltip();
	  };
	}
  
	computeValue(entry: StatusBarEntry): number | null {
	  // Handle note and vault display types separately (they ignore range)
	  if (entry.displayType === "note") {
		return this.computeNoteWordCount();
	  }
  
	  if (entry.displayType === "vault") {
		// This is handled async elsewhere, return cached value or null
		return this.vaultWordCountCache?.count ?? null;
	  }
  
	  const cacheKey = `${entry.id}-${this.memoryWordCount}-${this.lastFlushTime}`;
	  const cached = this.computedCache.get(cacheKey);
  
	  if (cached && Date.now() - cached.timestamp < 1000) {
		return cached.value;
	  }
  
	  const { startDate, endDate } = this.getDateRange(entry.range);
	  const data = this.getDataInRange(startDate, endDate);
  
	  if (data.length === 0 && this.memoryWordCount === 0) {
		return null;
	  }
  
	  let result: number;
  
	  switch (entry.displayType) {
		case "total":
		  result =
			data.reduce((sum, session) => sum + session.metrics.wordCount, 0) +
			this.memoryWordCount;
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
  
	computeNoteWordCount(): number | null {
	  // If text is selected, show selected text word count instead
	  if (this.selectedTextWordCount !== null) {
		return this.selectedTextWordCount;
	  }
  
	  const activeView = this.app.workspace.getActiveViewOfType(MarkdownView);
	  if (!activeView || !activeView.file) {
		return null;
	  }
  
	  const filePath = activeView.file.path;
  
	  // Check cache first (cache for 2 seconds to avoid recounting on every keystroke)
	  const cached = this.noteWordCountCache.get(filePath);
	  if (cached && Date.now() - cached.timestamp < 2000) {
		return cached.count;
	  }
  
	  // Count words in current note
	  const content = activeView.editor.getValue();
	  const count = this.countWords(content);
  
	  // Cache the result
	  this.noteWordCountCache.set(filePath, {
		count: count,
		timestamp: Date.now(),
	  });
  
	  return count;
	}
  
	async computeVaultWordCount(): Promise<number> {
	  // Check cache first (cache for 30 seconds and only recalculate if file count changed)
	  const currentFileCount = this.app.vault.getMarkdownFiles().length;
  
	  if (
		this.vaultWordCountCache &&
		Date.now() - this.vaultWordCountCache.timestamp < 30000 &&
		this.vaultWordCountCache.fileCount === currentFileCount
	  ) {
		return this.vaultWordCountCache.count;
	  }
  
	  // Calculate vault word count asynchronously in chunks to avoid blocking
	  let totalWords = 0;
	  const files = this.app.vault.getMarkdownFiles();
  
	  // Process in chunks of 50 files to avoid UI freeze
	  const chunkSize = 50;
	  for (let i = 0; i < files.length; i += chunkSize) {
		const chunk = files.slice(i, i + chunkSize);
  
		// Process chunk
		for (const file of chunk) {
		  try {
			const content = await this.app.vault.cachedRead(file);
			totalWords += this.countWords(content);
		  } catch (error) {
			console.error(`Failed to read file ${file.path}:`, error);
		  }
		}
  
		// Yield to UI thread every chunk
		if (i + chunkSize < files.length) {
		  await new Promise((resolve) => setTimeout(resolve, 0));
		}
	  }
  
	  // Cache the result
	  this.vaultWordCountCache = {
		count: totalWords,
		timestamp: Date.now(),
		fileCount: currentFileCount,
	  };
  
	  return totalWords;
	}
  
	computeActiveAverage(data: SessionData[], entry: StatusBarEntry): number {
	  const totalWords =
		data.reduce((sum, s) => sum + s.metrics.wordCount, 0) +
		this.memoryWordCount;
	  const interval = entry.averageInterval || "day";
  
	  // Count active intervals
	  const activeIntervals = new Set<string>();
  
	  for (const session of data) {
		const date = new Date(session.start);
		const key = this.getIntervalKey(date, interval);
		activeIntervals.add(key);
	  }
  
	  if (this.memoryWordCount > 0) {
		const key = this.getIntervalKey(new Date(), interval);
		activeIntervals.add(key);
	  }
  
	  const count = activeIntervals.size || 1;
	  return Math.round(totalWords / count);
	}
  
	getIntervalKey(date: Date, interval: string): string {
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
  
	getWeekNumber(date: Date): number {
	  const d = new Date(
		Date.UTC(date.getFullYear(), date.getMonth(), date.getDate())
	  );
	  const dayNum = d.getUTCDay() || 7;
	  d.setUTCDate(d.getUTCDate() + 4 - dayNum);
	  const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
	  return Math.ceil((d.getTime() - yearStart.getTime()) / 86400000 + 1 / 7);
	}
  
	computePace(entry: StatusBarEntry): number {
	  // Pace = current period total vs previous period total (as percentage or difference)
	  // Returns words per day compared to previous equivalent period
  
	  const { startDate, endDate } = this.getDateRange(entry.range);
	  const periodLength = endDate.getTime() - startDate.getTime();
  
	  // Get previous period dates
	  const prevEndDate = new Date(startDate.getTime() - 1); // Day before current period start
	  const prevStartDate = new Date(prevEndDate.getTime() - periodLength);
  
	  // Get data for both periods
	  const currentData = this.getDataInRange(startDate, endDate);
	  const previousData = this.getDataInRange(prevStartDate, prevEndDate);
  
	  const currentTotal =
		currentData.reduce((sum, s) => sum + s.metrics.wordCount, 0) +
		this.memoryWordCount;
	  const previousTotal = previousData.reduce(
		(sum, s) => sum + s.metrics.wordCount,
		0
	  );
  
	  if (previousTotal === 0) {
		// No previous data, just return current total
		return currentTotal;
	  }
  
	  // Return the difference (positive = ahead, negative = behind)
	  return currentTotal - previousTotal;
	}
  
	getDateRange(range: string): { startDate: Date; endDate: Date } {
	  const now = new Date();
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
		  startDate = new Date(0);
		  break;
	  }
  
	  return { startDate, endDate };
	}
  
	getDataInRange(startDate: Date, endDate: Date): SessionData[] {
	  const result: SessionData[] = [];
  
	  for (const [dateStr, sessions] of Object.entries(this.database)) {
		const date = new Date(dateStr);
		if (date >= startDate && date <= endDate) {
		  result.push(...sessions);
		}
	  }
  
	  return result;
	}
  
	generateTooltip(entry: StatusBarEntry, value: number | null): string {
	  if (value === null) return "No data available";
  
	  const lines = [
		`${this.formatNumberWithCommas(value)} words`,
		`Display: ${entry.displayType}`,
	  ];
  
	  // Add range info only for non-note/vault types
	  if (entry.displayType !== "note" && entry.displayType !== "vault") {
		lines.splice(1, 0, `Range: ${entry.range}`);
  
		// Find highest day in range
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
  
		// Add pace info if applicable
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
  
	formatNumber(num: number): string {
	  if (num < 1000) return num.toString();
	  if (num < 10000) return (num / 1000).toFixed(1) + "k";
	  if (num < 1000000) return Math.round(num / 1000) + "k";
	  return (num / 1000000).toFixed(1) + "m";
	}
  
	formatNumberWithCommas(num: number): string {
	  return num.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ",");
	}
  
	async loadSettings() {
	  // Settings are stored in data.json (Obsidian's default)
	  this.settings = Object.assign({}, DEFAULT_SETTINGS, await this.loadData());
	}
  
	async saveSettings() {
	  // Settings saved to data.json (Obsidian's default)
	  await this.saveData(this.settings);
	  this.setupStatusBar();
	}
  }
  
  class EffortCounterSettingTab extends PluginSettingTab {
	plugin: EffortCounterPlugin;
	draggedEntry: StatusBarEntry | null = null;
  
	constructor(app: App, plugin: EffortCounterPlugin) {
	  super(app, plugin);
	  this.plugin = plugin;
	}

	parsePixelSize(value: string, fallback: number, min: number, max: number): number | null {
	  const parsed = Number(value);
	  if (!Number.isInteger(parsed) || parsed < min || parsed > max) {
		new Notice(`Enter a whole number from ${min} to ${max}`);
		return null;
	  }

	  return parsed || fallback;
	}

	isValidCssColor(value: string): boolean {
	  return value === "transparent" || CSS.supports("color", value);
	}

	async updateColorSetting(
	  value: string,
	  fallback: string,
	  assign: (value: string) => void
	) {
	  const nextValue = value.trim() || fallback;
	  if (!this.isValidCssColor(nextValue)) {
		new Notice("Enter a valid CSS color, such as #dcddde or transparent");
		return;
	  }

	  assign(nextValue);
	  await this.plugin.saveSettings();
	}
  
	display(): void {
	  const { containerEl } = this;
	  containerEl.empty();
  
	  containerEl.createEl("h2", { text: "Effort Counter Settings" });
  
	  // Database check
	  new Setting(containerEl)
		.setName("Database Status")
		.setDesc("Check and initialize database.json")
		.addButton((button) =>
		  button.setButtonText("Check Database").onClick(async () => {
			const path = `${this.plugin.manifest.dir}/database.json`;
			const exists = await this.app.vault.adapter.exists(path);
  
			if (!exists) {
			  await this.app.vault.adapter.write(
				path,
				JSON.stringify({}, null, 2)
			  );
			  new Notice("Database created successfully");
			} else {
			  new Notice("Database already exists");
			}
		  })
		);
  
	  // Import/Export
	  new Setting(containerEl)
		.setName("Import/Export Database")
		.setDesc("Backup or restore your word count data")
		.addButton((button) =>
		  button.setButtonText("Export").onClick(async () => {
			const data = JSON.stringify(this.plugin.database, null, 2);
			const blob = new Blob([data], { type: "application/json" });
			const url = URL.createObjectURL(blob);
			const a = document.createElement("a");
			a.href = url;
			a.download = "effort-counter-backup.json";
			a.click();
			URL.revokeObjectURL(url);
		  })
		)
		.addButton((button) =>
		  button.setButtonText("Import").onClick(async () => {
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
				  new Notice("Database imported successfully");
				  this.plugin.invalidateCache();
				  this.plugin.updateStatusBar();
				} catch (e) {
				  new Notice("Failed to import: Invalid JSON file");
				}
			  }
			};
			input.click();
		  })
		);
  
	  // Appearance settings
	  new Setting(containerEl)
		.setName("Title Font Size")
		.setDesc("Status bar title/label font size in pixels")
		.addText((text) =>
		  text
			.setPlaceholder("14")
			.setValue(String(this.plugin.settings.fontSize))
			.onChange(async (value) => {
			  const size = this.parsePixelSize(value, 14, 8, 48);
			  if (size === null) return;

			  this.plugin.settings.fontSize = size;
			  await this.plugin.saveSettings();
			})
		);
  
	  new Setting(containerEl)
		.setName("Data Font Size")
		.setDesc("Status bar data/number font size in pixels")
		.addText((text) =>
		  text
			.setPlaceholder("14")
			.setValue(String(this.plugin.settings.dataFontSize))
			.onChange(async (value) => {
			  const size = this.parsePixelSize(value, 14, 8, 64);
			  if (size === null) return;

			  this.plugin.settings.dataFontSize = size;
			  await this.plugin.saveSettings();
			})
		);
  
	  new Setting(containerEl)
		.setName("Font Color")
		.setDesc("Status bar text color")
		.addText((text) =>
		  text
			.setPlaceholder("#dcddde")
			.setValue(this.plugin.settings.fontColor)
			.onChange(async (value) => {
			  await this.updateColorSetting(value, DEFAULT_SETTINGS.fontColor, (nextValue) => {
				this.plugin.settings.fontColor = nextValue;
			  });
			})
		);
  
	  new Setting(containerEl)
		.setName("Background Color")
		.setDesc("Status bar background color")
		.addText((text) =>
		  text
			.setPlaceholder("transparent")
			.setValue(this.plugin.settings.backgroundColor)
			.onChange(async (value) => {
			  await this.updateColorSetting(
				value,
				DEFAULT_SETTINGS.backgroundColor,
				(nextValue) => {
				  this.plugin.settings.backgroundColor = nextValue;
				}
			  );
			})
		);
  
	  new Setting(containerEl)
		.setName("Active Indicator")
		.setDesc("Show tracking status indicator")
		.addToggle((toggle) =>
		  toggle
			.setValue(this.plugin.settings.showActiveIndicator)
			.onChange(async (value) => {
			  this.plugin.settings.showActiveIndicator = value;
			  await this.plugin.saveSettings();
			})
		);
  
	  // Indicator font size setting (only show if indicator is enabled)
	  if (this.plugin.settings.showActiveIndicator) {
		new Setting(containerEl)
		  .setName("Indicator Font Size")
		  .setDesc("Active indicator icon size in pixels")
		  .addText((text) =>
			text
			  .setPlaceholder("10")
			  .setValue(String(this.plugin.settings.indicatorFontSize))
			  .onChange(async (value) => {
				const size = this.parsePixelSize(value, 10, 4, 32);
				if (size === null) return;

				this.plugin.settings.indicatorFontSize = size;
				await this.plugin.saveSettings();
			  })
		  );
	  }
  
	  // Status bar entries
	  containerEl.createEl("h3", { text: "Status Bar Entries" });
	  containerEl.createEl("p", {
		text: "Drag the ☰ handle to reorder entries",
		cls: "setting-item-description",
	  });
  
	  const entriesContainer = containerEl.createDiv("status-bar-entries");
	  this.displayStatusBarEntries(entriesContainer);
  
	  new Setting(containerEl).addButton((button) =>
		button.setButtonText("+ Add Entry").onClick(() => {
		  const newEntry: StatusBarEntry = {
			id: generateUUID(),
			title: "Words: ",
			type: "count",
			range: "day",
			displayType: "total",
			order: this.plugin.settings.statusBarEntries.length,
		  };
		  this.plugin.settings.statusBarEntries.push(newEntry);
		  this.plugin.saveSettings();
		  this.display();
		})
	  );
	}
  
	displayStatusBarEntries(container: HTMLElement) {
	  container.empty();
  
	  // Sort entries by order before displaying
	  const sortedEntries = [...this.plugin.settings.statusBarEntries].sort(
		(a, b) => a.order - b.order
	  );
  
	  for (const entry of sortedEntries) {
		const entryRow = container.createDiv("status-bar-entry-row");
		entryRow.setAttribute("data-entry-id", entry.id);
  
		// Drag handle with actual drag functionality
		const dragHandle = entryRow.createDiv("drag-handle");
		dragHandle.setText("☰");
		dragHandle.setAttribute("draggable", "true");
  
		// Make the entire row draggable via the handle
		dragHandle.addEventListener("dragstart", (e) => {
		  this.draggedEntry = entry;
		  entryRow.addClass("dragging");
		  e.dataTransfer?.setData("text/plain", entry.id);
		});
  
		dragHandle.addEventListener("dragend", () => {
		  this.draggedEntry = null;
		  entryRow.removeClass("dragging");
		  container
			.querySelectorAll(".status-bar-entry-row")
			.forEach((el) => el.removeClass("drag-over"));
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
			// Swap orders
			const draggedOrder = this.draggedEntry.order;
			const targetOrder = entry.order;
  
			// Find entries and update their orders
			const entries = this.plugin.settings.statusBarEntries;
			const draggedIdx = entries.findIndex(
			  (e) => e.id === this.draggedEntry!.id
			);
			const targetIdx = entries.findIndex((e) => e.id === entry.id);
  
			if (draggedIdx !== -1 && targetIdx !== -1) {
			  // Reorder: insert dragged item at target position
			  const [draggedItem] = entries.splice(draggedIdx, 1);
			  const newTargetIdx = entries.findIndex((e) => e.id === entry.id);
			  entries.splice(
				newTargetIdx + (draggedOrder < targetOrder ? 1 : 0),
				0,
				draggedItem
			  );
  
			  // Update all order values
			  entries.forEach((e, idx) => {
				e.order = idx;
			  });
  
			  await this.plugin.saveSettings();
			  this.display();
			}
		  }
		});
  
		// Title field
		const titleField = entryRow.createDiv();
		titleField.createEl("label", { text: "Title" });
		const titleInput = titleField.createEl("input", { type: "text" });
		titleInput.value = entry.title;
		titleInput.addEventListener("change", async () => {
		  entry.title = titleInput.value;
		  await this.plugin.saveSettings();
		});
  
		// Range dropdown
		const rangeField = entryRow.createDiv();
		const isRangeDisabled =
		  entry.displayType === "note" || entry.displayType === "vault";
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
		  last365d: "Last 365d",
		};
		for (const [value, label] of Object.entries(rangeOptions)) {
		  const option = rangeSelect.createEl("option", { value, text: label });
		  if (value === entry.range) option.selected = true;
		}
		rangeSelect.addEventListener("change", async () => {
		  entry.range = rangeSelect.value as StatusBarEntry["range"];
		  await this.plugin.saveSettings();
		});
  
		// Display Type dropdown
		const displayField = entryRow.createDiv();
		displayField.createEl("label", { text: "Display Type" });
		const displaySelect = displayField.createEl("select");
		const displayOptions = {
		  total: "Total",
		  activeAverage: "Active Average",
		  pace: "Pace",
		  note: "Note",
		  vault: "Vault",
		};
		for (const [value, label] of Object.entries(displayOptions)) {
		  const option = displaySelect.createEl("option", { value, text: label });
		  if (value === entry.displayType) option.selected = true;
		}
		displaySelect.addEventListener("change", async () => {
		  entry.displayType =
			displaySelect.value as StatusBarEntry["displayType"];
		  await this.plugin.saveSettings();
		  this.display();
		});
  
		// Average Interval (only for activeAverage)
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
			year: "Year",
		  };
		  for (const [value, label] of Object.entries(intervalOptions)) {
			const option = intervalSelect.createEl("option", {
			  value,
			  text: label,
			});
			if (value === (entry.averageInterval || "day"))
			  option.selected = true;
		  }
		  intervalSelect.addEventListener("change", async () => {
			entry.averageInterval =
			  intervalSelect.value as StatusBarEntry["averageInterval"];
			await this.plugin.saveSettings();
		  });
		} else {
		  // Empty placeholder to maintain grid layout
		  intervalField.createEl("label", { text: " " });
		  intervalField.style.visibility = "hidden";
		}
  
		// Title position toggle
		const positionField = entryRow.createDiv();
		positionField.createEl("label", { text: "Title After" });
		const positionCheckbox = positionField.createEl("input", {
		  type: "checkbox",
		});
		positionCheckbox.checked = entry.titleAfterValue || false;
		positionCheckbox.addEventListener("change", async () => {
		  entry.titleAfterValue = positionCheckbox.checked;
		  await this.plugin.saveSettings();
		});
  
		// Delete button
		const deleteBtn = entryRow.createEl("button", {
		  text: "×",
		  cls: "delete-btn",
		});
		deleteBtn.addEventListener("click", async () => {
		  this.plugin.settings.statusBarEntries =
			this.plugin.settings.statusBarEntries.filter(
			  (e) => e.id !== entry.id
			);
		  // Re-index orders
		  this.plugin.settings.statusBarEntries.forEach((e, idx) => {
			e.order = idx;
		  });
		  await this.plugin.saveSettings();
		  this.display();
		});
	  }
	}
  }
