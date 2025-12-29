import { App, Plugin, PluginSettingTab, Setting, Notice, Editor, MarkdownView } from 'obsidian';

// Simple UUID generator - no external dependencies needed
function generateUUID(): string {
	return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, function(c) {
		const r = Math.random() * 16 | 0;
		const v = c === 'x' ? r : (r & 0x3 | 0x8);
		return v.toString(16);
	});
}

// Interfaces
interface StatusBarEntry {
	id: string;
	title: string;
	icon?: string;
	type: 'count';
	range: 'session' | 'hour' | 'day' | 'week' | 'month' | 'quarter' | 'year' | 'total' | 'last24h' | 'last7d' | 'last30d' | 'last90d' | 'last365d';
	displayType: 'activeAverage' | 'total' | 'pace';
	averageInterval?: 'session' | 'minute' | 'hour' | 'day' | 'week' | 'month' | 'year';
	order: number;
}

interface PluginSettings {
	statusBarEntries: StatusBarEntry[];
	fontSize: number;
	fontColor: string;
	backgroundColor: string;
	showActiveIndicator: boolean;
}

interface SessionData {
	schemaVersion: number;
	session: string;
	start: string;
	type: string;
	metrics: {
		wordCount: number;
		duration: number;
	};
}

interface DatabaseSchema {
	[date: string]: SessionData[];
}

const DEFAULT_SETTINGS: PluginSettings = {
	statusBarEntries: [],
	fontSize: 14,
	fontColor: '#dcddde',
	backgroundColor: 'transparent',
	showActiveIndicator: true
};

export default class EffortCounterPlugin extends Plugin {
	settings: PluginSettings;
	database: DatabaseSchema = {};
	currentSession: string;
	sessionStartTime: number;
	memoryWordCount: number = 0;
	lastFlushTime: number;
	flushInterval: number;
	midnightCheckInterval: number;
	statusBarElements: Map<string, HTMLElement> = new Map();
	activeIndicator: HTMLElement | null = null;
	lastFlushSuccess: boolean = true;
	computedCache: Map<string, { value: number; timestamp: number }> = new Map();
	lastContentMap: Map<string, string> = new Map();
	tooltipElement: HTMLElement | null = null;

	async onload() {
		// Inject CSS styles
		this.injectStyles();
		
		// Create tooltip element
		this.createTooltipElement();
		
		await this.loadSettings();
		await this.loadDatabase();

		// Initialize session
		this.currentSession = generateUUID();
		this.sessionStartTime = Date.now();
		this.lastFlushTime = Date.now();

		// Setup status bar
		this.setupStatusBar();

		// Register editor change handler
		this.registerEvent(
			this.app.workspace.on('editor-change', (editor: Editor, view: MarkdownView) => {
				this.handleEditorChange(editor, view);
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
		
		// Remove tooltip element
		if (this.tooltipElement) {
			this.tooltipElement.remove();
		}
	}

	createTooltipElement() {
		this.tooltipElement = document.createElement('div');
		this.tooltipElement.className = 'effort-counter-tooltip';
		document.body.appendChild(this.tooltipElement);
	}

	showTooltip(element: HTMLElement, content: string, event: MouseEvent) {
		if (!this.tooltipElement) return;
		
		this.tooltipElement.textContent = content;
		this.tooltipElement.classList.add('show');
		
		// Position tooltip above the element
		const rect = element.getBoundingClientRect();
		const tooltipRect = this.tooltipElement.getBoundingClientRect();
		
		// Center horizontally on the element
		let left = rect.left + (rect.width / 2) - (tooltipRect.width / 2);
		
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
			// Flip the arrow by adding a class
			this.tooltipElement.style.setProperty('--arrow-flip', '1');
		} else {
			this.tooltipElement.style.removeProperty('--arrow-flip');
		}
		
		this.tooltipElement.style.left = `${left}px`;
		this.tooltipElement.style.top = `${top}px`;
	}

	hideTooltip() {
		if (this.tooltipElement) {
			this.tooltipElement.classList.remove('show');
		}
	}

	injectStyles() {
		const style = document.createElement('style');
		style.id = 'effort-counter-styles';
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

	handleEditorChange(editor: Editor, view: MarkdownView) {
		const filePath = view.file?.path || 'unknown';
		const content = editor.getValue();
		const wordCount = this.countWords(content);
		
		// Get last content for this file
		const lastContent = this.lastContentMap.get(filePath) || '';
		const lastWordCount = this.countWords(lastContent);
		
		// Only count positive diffs (typing, not deleting)
		if (wordCount > lastWordCount) {
			const diff = wordCount - lastWordCount;
			this.memoryWordCount += diff;
			this.invalidateCache();
			this.updateStatusBar();
		}
		
		// Store current content for this file
		this.lastContentMap.set(filePath, content);
	}

	countWords(text: string): number {
		if (!text || text.trim().length === 0) return 0;
		return text.trim().split(/\s+/).filter(word => word.length > 0).length;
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
			console.error('Failed to load database:', error);
			new Notice('Failed to load word count database');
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
				type: 'count',
				metrics: {
					wordCount: this.memoryWordCount,
					duration: duration
				}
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
			console.error('Failed to flush to database:', error);
			this.lastFlushSuccess = false;
			this.updateActiveIndicator();
			new Notice('Failed to save word count data');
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

	getDateString(date: Date): string {
		return date.toISOString().split('T')[0];
	}

	setupStatusBar() {
		// Clear existing elements
		this.statusBarElements.forEach(el => el.remove());
		this.statusBarElements.clear();
		if (this.activeIndicator) this.activeIndicator.remove();

		// Add active indicator
		if (this.settings.showActiveIndicator) {
			this.activeIndicator = this.addStatusBarItem();
			this.updateActiveIndicator();
		}

		// Add status bar entries
		const sortedEntries = [...this.settings.statusBarEntries].sort((a, b) => a.order - b.order);
		
		for (const entry of sortedEntries) {
			const element = this.addStatusBarItem();
			this.statusBarElements.set(entry.id, element);
			this.updateStatusBarEntry(entry, element);
		}
	}

	updateActiveIndicator() {
		if (!this.activeIndicator) return;

		const color = this.lastFlushSuccess ? '#a68ff7' : '#ff4444';
		const flushTime = new Date(this.lastFlushTime);
		const hours = String(flushTime.getHours()).padStart(2, '0');
		const minutes = String(flushTime.getMinutes()).padStart(2, '0');

		this.activeIndicator.setText('●');
		this.activeIndicator.style.color = color;
		this.activeIndicator.style.fontSize = `${this.settings.fontSize}px`;
		
		const tooltipContent = `Flushed: ${hours}:${minutes}`;
		
		// Add hover listeners for custom tooltip
		this.activeIndicator.addEventListener('mouseenter', (e) => {
			this.showTooltip(this.activeIndicator!, tooltipContent, e as MouseEvent);
		});
		
		this.activeIndicator.addEventListener('mouseleave', () => {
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

	updateStatusBarEntry(entry: StatusBarEntry, element: HTMLElement) {
		const value = this.computeValue(entry);
		const formatted = value === null ? 'noData' : this.formatNumber(value);
		
		const icon = entry.icon ? `${entry.icon} ` : '';
		element.setText(`${icon}${entry.title} ${formatted}`);
		
		element.style.fontSize = `${this.settings.fontSize}px`;
		element.style.color = this.settings.fontColor;
		element.style.backgroundColor = this.settings.backgroundColor;

		// Add custom tooltip
		const tooltipContent = this.generateTooltip(entry, value);
		
		// Remove old listeners by cloning
		const newElement = element.cloneNode(true) as HTMLElement;
		element.parentNode?.replaceChild(newElement, element);
		this.statusBarElements.set(entry.id, newElement);
		
		newElement.addEventListener('mouseenter', (e) => {
			this.showTooltip(newElement, tooltipContent, e as MouseEvent);
		});
		
		newElement.addEventListener('mouseleave', () => {
			this.hideTooltip();
		});
	}

	computeValue(entry: StatusBarEntry): number | null {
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
			case 'total':
				result = data.reduce((sum, session) => sum + session.metrics.wordCount, 0) + this.memoryWordCount;
				break;
			case 'activeAverage':
				result = this.computeActiveAverage(data, entry);
				break;
			case 'pace':
				result = this.computePace(data, entry);
				break;
			default:
				result = 0;
		}

		this.computedCache.set(cacheKey, { value: result, timestamp: Date.now() });
		return result;
	}

	computeActiveAverage(data: SessionData[], entry: StatusBarEntry): number {
		const totalWords = data.reduce((sum, s) => sum + s.metrics.wordCount, 0) + this.memoryWordCount;
		const interval = entry.averageInterval || 'day';
		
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
			case 'minute': return `${date.getFullYear()}-${date.getMonth()}-${date.getDate()}-${date.getHours()}-${date.getMinutes()}`;
			case 'hour': return `${date.getFullYear()}-${date.getMonth()}-${date.getDate()}-${date.getHours()}`;
			case 'day': return this.getDateString(date);
			case 'week': return `${date.getFullYear()}-W${this.getWeekNumber(date)}`;
			case 'month': return `${date.getFullYear()}-${date.getMonth()}`;
			case 'year': return `${date.getFullYear()}`;
			default: return this.getDateString(date);
		}
	}

	getWeekNumber(date: Date): number {
		const d = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()));
		const dayNum = d.getUTCDay() || 7;
		d.setUTCDate(d.getUTCDate() + 4 - dayNum);
		const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
		return Math.ceil((((d.getTime() - yearStart.getTime()) / 86400000) + 1) / 7);
	}

	computePace(data: SessionData[], entry: StatusBarEntry): number {
		// Simplified pace calculation - compare to previous period
		const currentTotal = data.reduce((sum, s) => sum + s.metrics.wordCount, 0);
		return currentTotal; // Would need previous period data for true pace
	}

	getDateRange(range: string): { startDate: Date; endDate: Date } {
		const now = new Date();
		const endDate = new Date(now);
		let startDate = new Date(now);

		switch (range) {
			case 'session':
				startDate = new Date(this.sessionStartTime);
				break;
			case 'hour':
				startDate.setHours(startDate.getHours() - 1);
				break;
			case 'day':
				startDate.setHours(0, 0, 0, 0);
				break;
			case 'week':
				startDate.setDate(startDate.getDate() - startDate.getDay());
				startDate.setHours(0, 0, 0, 0);
				break;
			case 'month':
				startDate.setDate(1);
				startDate.setHours(0, 0, 0, 0);
				break;
			case 'quarter':
				const quarter = Math.floor(startDate.getMonth() / 3);
				startDate.setMonth(quarter * 3, 1);
				startDate.setHours(0, 0, 0, 0);
				break;
			case 'year':
				startDate.setMonth(0, 1);
				startDate.setHours(0, 0, 0, 0);
				break;
			case 'last24h':
				startDate.setHours(startDate.getHours() - 24);
				break;
			case 'last7d':
				startDate.setDate(startDate.getDate() - 7);
				break;
			case 'last30d':
				startDate.setDate(startDate.getDate() - 30);
				break;
			case 'last90d':
				startDate.setDate(startDate.getDate() - 90);
				break;
			case 'last365d':
				startDate.setDate(startDate.getDate() - 365);
				break;
			case 'total':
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
		if (value === null) return 'No data available';

		const lines = [
			`${value} words`,
			`Range: ${entry.range}`,
			`Display: ${entry.displayType}`
		];

		// Find highest day in range
		const { startDate, endDate } = this.getDateRange(entry.range);
		let highestDay = { date: '', count: 0 };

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
			const [year, month, day] = highestDay.date.split('-');
			lines.push(`Highest: ${day}-${month}-${year.slice(2)}: ${this.formatNumber(highestDay.count)}`);
		}

		return lines.join('\n');
	}

	formatNumber(num: number): string {
		if (num < 1000) return num.toString();
		if (num < 10000) return (num / 1000).toFixed(1) + 'k';
		if (num < 1000000) return Math.round(num / 1000) + 'k';
		return (num / 1000000).toFixed(1) + 'm';
	}

	async loadSettings() {
		this.settings = Object.assign({}, DEFAULT_SETTINGS, await this.loadData());
	}

	async saveSettings() {
		await this.saveData(this.settings);
		this.setupStatusBar();
	}
}

class EffortCounterSettingTab extends PluginSettingTab {
	plugin: EffortCounterPlugin;

	constructor(app: App, plugin: EffortCounterPlugin) {
		super(app, plugin);
		this.plugin = plugin;
	}

	display(): void {
		const { containerEl } = this;
		containerEl.empty();

		containerEl.createEl('h2', { text: 'Effort Counter Settings' });

		// Database check
		new Setting(containerEl)
			.setName('Database Status')
			.setDesc('Check and initialize database.json')
			.addButton(button => button
				.setButtonText('Check Database')
				.onClick(async () => {
					const path = `${this.plugin.manifest.dir}/database.json`;
					const exists = await this.app.vault.adapter.exists(path);
					
					if (!exists) {
						await this.app.vault.adapter.write(path, JSON.stringify({}, null, 2));
						new Notice('Database created successfully');
					} else {
						new Notice('Database already exists');
					}
				}));

		// Import/Export
		new Setting(containerEl)
			.setName('Import/Export Database')
			.setDesc('Backup or restore your word count data')
			.addButton(button => button
				.setButtonText('Export')
				.onClick(async () => {
					const data = JSON.stringify(this.plugin.database, null, 2);
					const blob = new Blob([data], { type: 'application/json' });
					const url = URL.createObjectURL(blob);
					const a = document.createElement('a');
					a.href = url;
					a.download = 'effort-counter-backup.json';
					a.click();
					URL.revokeObjectURL(url);
				}));

		// Appearance settings
		new Setting(containerEl)
			.setName('Font Size')
			.setDesc('Status bar font size in pixels')
			.addText(text => text
				.setPlaceholder('14')
				.setValue(String(this.plugin.settings.fontSize))
				.onChange(async (value) => {
					this.plugin.settings.fontSize = parseInt(value) || 14;
					await this.plugin.saveSettings();
				}));

		new Setting(containerEl)
			.setName('Font Color')
			.setDesc('Status bar text color')
			.addText(text => text
				.setPlaceholder('#dcddde')
				.setValue(this.plugin.settings.fontColor)
				.onChange(async (value) => {
					this.plugin.settings.fontColor = value;
					await this.plugin.saveSettings();
				}));

		new Setting(containerEl)
			.setName('Background Color')
			.setDesc('Status bar background color')
			.addText(text => text
				.setPlaceholder('transparent')
				.setValue(this.plugin.settings.backgroundColor)
				.onChange(async (value) => {
					this.plugin.settings.backgroundColor = value;
					await this.plugin.saveSettings();
				}));

		new Setting(containerEl)
			.setName('Active Indicator')
			.setDesc('Show tracking status indicator')
			.addToggle(toggle => toggle
				.setValue(this.plugin.settings.showActiveIndicator)
				.onChange(async (value) => {
					this.plugin.settings.showActiveIndicator = value;
					await this.plugin.saveSettings();
				}));

		// Status bar entries
		containerEl.createEl('h3', { text: 'Status Bar Entries' });

		const entriesContainer = containerEl.createDiv('status-bar-entries');
		this.displayStatusBarEntries(entriesContainer);

		new Setting(containerEl)
			.addButton(button => button
				.setButtonText('+ Add Entry')
				.onClick(() => {
					const newEntry: StatusBarEntry = {
						id: generateUUID(),
						title: 'Words',
						type: 'count',
						range: 'day',
						displayType: 'total',
						order: this.plugin.settings.statusBarEntries.length
					};
					this.plugin.settings.statusBarEntries.push(newEntry);
					this.plugin.saveSettings();
					this.display();
				}));
	}

	displayStatusBarEntries(container: HTMLElement) {
		container.empty();

		for (const entry of this.plugin.settings.statusBarEntries) {
			const entryDiv = container.createDiv('status-bar-entry');
			
			new Setting(entryDiv)
				.setName('Title')
				.addText(text => text
					.setValue(entry.title)
					.onChange(async (value) => {
						entry.title = value;
						await this.plugin.saveSettings();
					}));

			new Setting(entryDiv)
				.setName('Range')
				.addDropdown(dropdown => dropdown
					.addOptions({
						session: 'Session',
						hour: 'Hour',
						day: 'Day',
						week: 'Week',
						month: 'Month',
						quarter: 'Quarter',
						year: 'Year',
						total: 'Total',
						last24h: 'Last 24h',
						last7d: 'Last 7d',
						last30d: 'Last 30d',
						last90d: 'Last 90d',
						last365d: 'Last 365d'
					})
					.setValue(entry.range)
					.onChange(async (value: any) => {
						entry.range = value;
						await this.plugin.saveSettings();
					}));

			new Setting(entryDiv)
				.setName('Display Type')
				.addDropdown(dropdown => dropdown
					.addOptions({
						total: 'Total',
						activeAverage: 'Active Average',
						pace: 'Pace'
					})
					.setValue(entry.displayType)
					.onChange(async (value: any) => {
						entry.displayType = value;
						await this.plugin.saveSettings();
						this.display();
					}));

			if (entry.displayType === 'activeAverage') {
				new Setting(entryDiv)
					.setName('Average Interval')
					.addDropdown(dropdown => dropdown
						.addOptions({
							session: 'Session',
							minute: 'Minute',
							hour: 'Hour',
							day: 'Day',
							week: 'Week',
							month: 'Month',
							year: 'Year'
						})
						.setValue(entry.averageInterval || 'day')
						.onChange(async (value: any) => {
							entry.averageInterval = value;
							await this.plugin.saveSettings();
						}));
			}

			new Setting(entryDiv)
				.addButton(button => button
					.setButtonText('Delete')
					.setWarning()
					.onClick(async () => {
						this.plugin.settings.statusBarEntries = this.plugin.settings.statusBarEntries.filter(e => e.id !== entry.id);
						await this.plugin.saveSettings();
						this.display();
					}));

			entryDiv.createEl('hr');
		}
	}
}