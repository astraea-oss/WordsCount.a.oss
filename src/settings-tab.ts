import { App, Notice, PluginSettingTab, Setting } from "obsidian";
import type EffortCounterPlugin from "./main.ts";
import {
  AVERAGE_INTERVAL_OPTIONS,
  DEFAULT_SETTINGS,
  DISPLAY_OPTIONS,
  RANGE_OPTIONS,
  createStatusBarEntry,
  removeStatusBarEntry,
  reorderStatusBarEntries,
  type StatusBarEntry,
} from "./settings.ts";
import { generateUUID } from "./uuid.ts";

export class EffortCounterSettingTab extends PluginSettingTab {
  plugin: EffortCounterPlugin;
  draggedEntry: StatusBarEntry | null = null;

  constructor(app: App, plugin: EffortCounterPlugin) {
    super(app, plugin);
    this.plugin = plugin;
  }

  parsePixelSize(
    value: string,
    fallback: number,
    min: number,
    max: number
  ): number | null {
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
    await this.plugin.saveAndApplySettings();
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
          try {
            const created = await this.plugin.initializeDatabase();
            new Notice(
              created ? "Database created successfully" : "Database already exists"
            );
          } catch {
            new Notice("Failed to create database");
          }
        })
      );

    // Import/Export
    new Setting(containerEl)
      .setName("Import/Export Database")
      .setDesc("Backup or restore your word count data")
      .addButton((button) =>
        button.setButtonText("Export").onClick(async () => {
          const data = this.plugin.exportDatabaseJson();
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
            if (!file) return;

            const text = await file.text();
            try {
              await this.plugin.importDatabaseJson(text);
              new Notice("Database imported successfully");
            } catch {
              new Notice("Failed to import: Invalid JSON file");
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
            await this.plugin.saveAndApplySettings();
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
            await this.plugin.saveAndApplySettings();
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
            await this.updateColorSetting(
              value,
              DEFAULT_SETTINGS.fontColor,
              (nextValue) => {
                this.plugin.settings.fontColor = nextValue;
              }
            );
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
            await this.plugin.saveAndApplySettings();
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
              await this.plugin.saveAndApplySettings();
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
      button.setButtonText("+ Add Entry").onClick(async () => {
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

  displayStatusBarEntries(container: HTMLElement) {
    container.empty();

    const sortedEntries = [
      ...this.plugin.settings.statusBarEntries,
    ].sort((a, b) => a.order - b.order);

    for (const entry of sortedEntries) {
      const entryRow = container.createDiv("status-bar-entry-row");
      entryRow.setAttribute("data-entry-id", entry.id);

      // Drag handle with actual drag functionality
      const dragHandle = entryRow.createDiv("drag-handle");
      dragHandle.setText("☰");
      dragHandle.setAttribute("draggable", "true");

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
          this.plugin.settings.statusBarEntries = reorderStatusBarEntries(
            this.plugin.settings.statusBarEntries,
            this.draggedEntry.id,
            entry.id
          );
          await this.plugin.saveAndApplySettings();
          this.display();
        }
      });

      // Title field
      const titleField = entryRow.createDiv();
      titleField.createEl("label", { text: "Title" });
      const titleInput = titleField.createEl("input", { type: "text" });
      titleInput.value = entry.title;
      titleInput.addEventListener("change", async () => {
        entry.title = titleInput.value;
        await this.plugin.saveAndApplySettings();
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
      for (const [value, label] of Object.entries(RANGE_OPTIONS)) {
        const option = rangeSelect.createEl("option", { value, text: label });
        if (value === entry.range) option.selected = true;
      }
      rangeSelect.addEventListener("change", async () => {
        entry.range = rangeSelect.value as StatusBarEntry["range"];
        await this.plugin.saveAndApplySettings();
      });

      // Display Type dropdown
      const displayField = entryRow.createDiv();
      displayField.createEl("label", { text: "Display Type" });
      const displaySelect = displayField.createEl("select");
      for (const [value, label] of Object.entries(DISPLAY_OPTIONS)) {
        const option = displaySelect.createEl("option", { value, text: label });
        if (value === entry.displayType) option.selected = true;
      }
      displaySelect.addEventListener("change", async () => {
        entry.displayType =
          displaySelect.value as StatusBarEntry["displayType"];
        await this.plugin.saveAndApplySettings();
        this.display();
      });

      // Average Interval (only for activeAverage)
      const intervalField = entryRow.createDiv();
      if (entry.displayType === "activeAverage") {
        intervalField.createEl("label", { text: "Interval" });
        const intervalSelect = intervalField.createEl("select");
        for (const [value, label] of Object.entries(
          AVERAGE_INTERVAL_OPTIONS
        )) {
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
          await this.plugin.saveAndApplySettings();
        });
      } else {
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
        await this.plugin.saveAndApplySettings();
      });

      // Delete button
      const deleteBtn = entryRow.createEl("button", {
        text: "×",
        cls: "delete-btn",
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
}
