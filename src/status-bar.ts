import { formatEffortNumber } from "./effort-stats.ts";
import type { StatusBarEntry } from "./settings.ts";

export interface StatusBarStyle {
  fontSize: number;
  dataFontSize: number;
  fontColor: string;
  backgroundColor: string;
}

export interface EntrySpan {
  text: string;
  fontSize: number;
}

export function preserveStatusBarSpaces(text: string): string {
  return text.replace(/ /g, "\u00A0");
}

export function formatStatusBarValue(value: number | null): string {
  return value === null ? "noData" : formatEffortNumber(value);
}

export function buildEntrySpans(
  entry: Pick<StatusBarEntry, "icon" | "title" | "titleAfterValue">,
  formatted: string,
  style: StatusBarStyle
): EntrySpan[] {
  const icon = entry.icon ? `${entry.icon} ` : "";
  const title = preserveStatusBarSpaces(entry.title);
  const spans: EntrySpan[] = [];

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

export function renderEntrySpans(
  element: HTMLElement,
  spans: EntrySpan[],
  style: StatusBarStyle
): void {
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

export class LatestRenderGuard {
  private latest = 0;

  begin(): number {
    return ++this.latest;
  }

  isCurrent(version: number): boolean {
    return version === this.latest;
  }
}

export class EffortTooltip {
  private element: HTMLElement | null = null;
  private readonly document: Document;
  private readonly className: string;

  constructor(document: Document, className = "effort-counter-tooltip") {
    this.document = document;
    this.className = className;
  }

  ensure(): HTMLElement {
    if (!this.element) {
      this.element = this.document.createElement("div");
      this.element.className = this.className;
      this.document.body.appendChild(this.element);
    }
    return this.element;
  }

  show(target: HTMLElement, content: string, event: MouseEvent): void {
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

  hide(): void {
    this.element?.classList.remove("show");
  }

  destroy(): void {
    this.element?.parentNode?.removeChild(this.element);
    this.element = null;
  }
}

export interface EffortStatusBarOptions {
  document: Document;
  createItem: () => HTMLElement;
  tooltip: EffortTooltip;
  style: () => StatusBarStyle;
  getValue: (
    entry: StatusBarEntry
  ) => number | null | Promise<number | null>;
  getTooltip: (entry: StatusBarEntry, value: number | null) => string;
  renderIndicator: (element: HTMLElement) => void;
}

export class EffortStatusBar {
  private elements = new Map<string, HTMLElement>();
  private activeIndicator: HTMLElement | null = null;
  private renderGuard = new LatestRenderGuard();
  private readonly options: EffortStatusBarOptions;

  constructor(options: EffortStatusBarOptions) {
    this.options = options;
  }

  setActiveIndicator(enabled: boolean): void {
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

  setEntries(entries: StatusBarEntry[]): void {
    const elementIds = new Set<string>();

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

  async refresh(entry: StatusBarEntry): Promise<void> {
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

  destroy(): void {
    for (const element of this.elements.values()) {
      element.parentNode?.removeChild(element);
    }
    this.elements.clear();
    this.removeActiveIndicator();
    this.options.tooltip.destroy();
  }

  private renderFinal(
    entry: StatusBarEntry,
    element: HTMLElement,
    value: number | null
  ): void {
    const style = this.options.style();
    renderEntrySpans(
      element,
      buildEntrySpans(entry, formatStatusBarValue(value), style),
      style
    );

    const tooltipContent = this.options.getTooltip(entry, value);
    element.onmouseenter = (event: MouseEvent) => {
      this.options.tooltip.show(element, tooltipContent, event);
    };
    element.onmouseleave = () => {
      this.options.tooltip.hide();
    };
  }

  private renderLoading(entry: StatusBarEntry, element: HTMLElement): void {
    const style = this.options.style();
    renderEntrySpans(element, buildEntrySpans(entry, "...", style), style);
  }

  private removeActiveIndicator(): void {
    this.activeIndicator?.parentNode?.removeChild(this.activeIndicator);
    this.activeIndicator = null;
  }
}
