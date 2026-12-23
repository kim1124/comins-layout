import type {
  DashboardColumnCount,
  DashboardColumnLayout,
  DashboardExternalDropTarget,
  DashboardGridEngineOptions,
  DashboardResponsiveOptions,
  DashboardWidgetDropCandidate,
  DashboardWidgetTransferMode,
} from "./types";

const CONFIGURATION_ERROR_MESSAGE = "Invalid comins-grid-layout configuration.";
const COLUMN_LAYOUTS = new Set<DashboardColumnLayout>(["list", "compact", "moveScale", "move", "scale", "none"]);
const CELL_HEIGHT_KEYWORDS = new Set(["auto", "initial"]);
const CELL_HEIGHT_PATTERN = /^(?:-?\d+(?:\.\d+)?|\.\d+)(?:px|em|rem|vh|vw|%|cm|mm)?$/;
const NO_DIMENSION_KEYWORDS = new Set<string>();

export class DashboardGridConfigurationError extends Error {
  constructor() {
    super(CONFIGURATION_ERROR_MESSAGE);
    this.name = "DashboardGridConfigurationError";
  }
}

export type DashboardGridConfiguration<TData = unknown> = {
  engineOptions?: DashboardGridEngineOptions;
  responsive?: DashboardResponsiveOptions;
  externalDropTargets?: ReadonlyArray<DashboardExternalDropTarget>;
  gridId?: string;
  acceptExternalWidgets?: boolean | ((candidate: DashboardWidgetDropCandidate<TData>) => boolean);
  gridTransferMode?: DashboardWidgetTransferMode;
};

function fail(): never {
  throw new DashboardGridConfigurationError();
}

function isColumnCount(value: unknown): value is DashboardColumnCount {
  return Number.isInteger(value) && Number(value) >= 1 && Number(value) <= 12;
}

function isNonNegativeFinite(value: number | undefined) {
  return value === undefined || (Number.isFinite(value) && value >= 0);
}

function isDimension(value: number | string | undefined, allowedKeywords: ReadonlySet<string> = NO_DIMENSION_KEYWORDS) {
  if (value === undefined) {
    return true;
  }
  if (typeof value === "number") {
    return Number.isFinite(value) && value >= 0;
  }

  const parts = value.trim().split(/\s+/);
  return parts.length > 0 && parts.every((part) => {
    if (allowedKeywords.has(part)) {
      return true;
    }
    const match = part.match(/^(-?(?:\d+\.?\d*|\.\d+))(?:px|em|rem|vh|vw|%|cm|mm)?$/);
    return Boolean(match && Number.isFinite(Number(match[1])) && Number(match[1]) >= 0);
  });
}

/** Unlike margin, a cell height is one value in the exact form the engine parses. */
function isCellHeight(value: number | string | undefined) {
  return isDimension(value, CELL_HEIGHT_KEYWORDS)
    && (typeof value !== "string" || CELL_HEIGHT_KEYWORDS.has(value) || CELL_HEIGHT_PATTERN.test(value));
}

function isLayout(value: unknown): value is DashboardColumnLayout {
  return value === undefined || COLUMN_LAYOUTS.has(value as DashboardColumnLayout);
}

export function validateDashboardGridConfiguration<TData>(configuration: DashboardGridConfiguration<TData>): void {
  const gridId = configuration.gridId?.trim();
  if (
    (configuration.gridId !== undefined && !gridId)
    || (Boolean(configuration.acceptExternalWidgets) && !gridId)
    || (configuration.gridTransferMode !== undefined && !gridId)
    || (
      configuration.gridTransferMode !== undefined
      && configuration.gridTransferMode !== "copy"
      && configuration.gridTransferMode !== "move"
    )
  ) {
    fail();
  }

  const targetIds = new Set<string>();
  for (const target of configuration.externalDropTargets ?? []) {
    const id = target.id.trim();
    const selector = target.selector.trim();
    if (!id || !selector || targetIds.has(id)) {
      fail();
    }
    targetIds.add(id);
  }

  const engine = configuration.engineOptions;
  if (engine) {
    if (!isCellHeight(engine.cellHeight) || !isDimension(engine.margin)) {
      fail();
    }
    if (!isNonNegativeFinite(engine.minRow) || !isNonNegativeFinite(engine.maxRow)) {
      fail();
    }
    if (
      (engine.minRow !== undefined && !Number.isInteger(engine.minRow))
      || (engine.maxRow !== undefined && !Number.isInteger(engine.maxRow))
    ) {
      fail();
    }
    if ((engine.maxRow ?? 0) > 0 && (engine.minRow ?? 0) > (engine.maxRow ?? 0)) {
      fail();
    }
    if (
      (engine.dragHandle !== undefined && engine.dragHandle.trim().length === 0)
      || (engine.resizeHandles !== undefined && engine.resizeHandles.trim().length === 0)
    ) {
      fail();
    }
  }

  const responsive = configuration.responsive;
  if (!responsive) {
    return;
  }
  const breakpoints = responsive.breakpoints ?? [];
  if (responsive.columnWidth === undefined && breakpoints.length === 0) {
    fail();
  }
  if (
    responsive.columnWidth !== undefined
    && (!Number.isFinite(responsive.columnWidth) || responsive.columnWidth <= 0)
  ) {
    fail();
  }
  if (responsive.columnMax !== undefined && !isColumnCount(responsive.columnMax)) {
    fail();
  }
  if (!isLayout(responsive.layout)) {
    fail();
  }

  const widths = new Set<number>();
  for (const breakpoint of breakpoints) {
    if (
      !Number.isFinite(breakpoint.maxWidth)
      || breakpoint.maxWidth <= 0
      || widths.has(breakpoint.maxWidth)
      || !isColumnCount(breakpoint.columns)
      || !isLayout(breakpoint.layout)
    ) {
      fail();
    }
    widths.add(breakpoint.maxWidth);
  }
}
