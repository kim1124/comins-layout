import { DDManager, DDResizableHandle, GridStack, GridStackEngine } from "gridstack";
import type {
  CompactOptions,
  GridItemHTMLElement,
  GridStackNode,
  GridStackOptions,
  GridStackWidget,
} from "gridstack";
import { mapDashboardGridOptions, mapDashboardWidgetOptions } from "./option-mapper";
import { beginCopyDragPreview } from "./copy-drag-preview";
import type { DashboardGridOptionInput } from "./option-mapper";
import { clampDashboardColumnCount } from "../core/columns";
import { createDashboardLayoutState, insertDashboardWidgetAtLayout, toColumnWidthLimitLayout } from "../core/layout-state";
import type {
  DashboardExternalDropTarget,
  DashboardLayoutSnapshot,
  DashboardWidget,
  DashboardWidgetDropCandidate,
  DashboardWidgetDropRequest,
  DashboardWidgetExternalDropEvent,
  DashboardWidgetInteractionEvent,
  DashboardWidgetLayout,
  DashboardWidgetTransferMode,
} from "../core/types";
import {
  readDashboardClientPoint,
  resolveDashboardExternalDropTarget,
  type DashboardClientPoint,
} from "./external-drop-target";
import {
  registerDashboardGridDragSource,
  resolveDashboardDropSource,
  type DashboardResolvedDropSource,
} from "./transfer-registry";

/** GridStack 13.3's fixed long press delay, in milliseconds. */
const LONG_PRESS_DELAY = 300;

export type DashboardGridAdapterOptions<TData = unknown> = DashboardGridOptionInput & {
  widgets: DashboardWidget<TData>[];
  externalDropTargets?: ReadonlyArray<DashboardExternalDropTarget>;
  gridId?: string;
  acceptExternalWidgets?: boolean | ((candidate: DashboardWidgetDropCandidate<TData>) => boolean);
  gridTransferMode?: DashboardWidgetTransferMode;
  onColumnsChange?: (columns: DashboardLayoutSnapshot["columns"]) => void;
  onLayoutCommit?: (snapshot: DashboardLayoutSnapshot) => void;
  onWidgetLayoutChange?: (id: string, layout: DashboardWidgetLayout) => void;
  onWidgetResize?: (id: string, size: { width: number; height: number }) => void;
  onWidgetExternalDrop?: (event: DashboardWidgetExternalDropEvent) => void;
  onWidgetDropRequest?: (request: DashboardWidgetDropRequest<TData>) => void;
  onWidgetDragStart?: (event: DashboardWidgetInteractionEvent) => void;
  onWidgetDragStop?: (event: DashboardWidgetInteractionEvent) => void;
  onWidgetResizeStart?: (event: DashboardWidgetInteractionEvent) => void;
  onWidgetResizeStop?: (event: DashboardWidgetInteractionEvent) => void;
  onBeforeMove?: (event: DashboardWidgetInteractionEvent) => void;
  onMove?: (event: DashboardWidgetInteractionEvent) => void;
  onAfterMove?: (event: DashboardWidgetInteractionEvent) => void;
  onBeforeResize?: (event: DashboardWidgetInteractionEvent) => void;
  onResize?: (event: DashboardWidgetInteractionEvent) => void;
  onAfterResize?: (event: DashboardWidgetInteractionEvent) => void;
};

export type DashboardGridAdapter<TData = unknown> = {
  grid: GridStack;
  sync: (options: DashboardGridAdapterOptions<TData>) => void;
  refresh: () => void;
  compact: (layout?: CompactOptions, doSort?: boolean) => DashboardLayoutSnapshot;
  commit: () => DashboardLayoutSnapshot;
  destroy: () => void;
};

export interface DashboardGridHandle {
  getGridStack(): GridStack | null;
  getColumnCount(): number | null;
  getRowCount(): number | null;
  getFloat(): boolean | null;
  isAreaEmpty(layout: Omit<DashboardWidgetLayout, "id">): boolean | null;
  willItFit(layout: Omit<DashboardWidgetLayout, "id">): boolean | null;
  refresh(): void;
  compact(layout?: CompactOptions, doSort?: boolean): DashboardLayoutSnapshot | null;
  commitLayout(): DashboardLayoutSnapshot | null;
}

const layoutFields = ["id", "x", "y", "w", "h", "minW", "minH", "maxW", "maxH"] as const;
// Only one pointer drag runs at a time, so every pending hover belongs to it.
const pendingAcceptedHovers = new Set<() => void>();
let dashboardDropOperationSequence = 0;
type DashboardDragPointerOffset = { xRatio: number; yRatio: number };
const dashboardDragPointerOffsets = new WeakMap<Element, DashboardDragPointerOffset>();

export function sameDashboardLayoutSnapshot(
  left: DashboardLayoutSnapshot | undefined,
  right: DashboardLayoutSnapshot | undefined,
) {
  if (!left || !right || left.columns !== right.columns || left.widgets.length !== right.widgets.length) {
    return false;
  }

  const rightById = new Map(right.widgets.map((widget) => [widget.id, widget]));
  return left.widgets.every((widget) => {
    const candidate = rightById.get(widget.id);
    return Boolean(candidate && layoutFields.every((field) => widget[field] === candidate[field]));
  });
}

/** Internal: the widget with `minW`/`maxW` clamped to `columns`, or the same widget when unchanged. */
export function createDashboardTransferSourceWidget<TData>(
  widget: DashboardWidget<TData>,
  columns: number,
): DashboardWidget<TData> {
  const layout = toColumnWidthLimitLayout(widget.layout, columns);
  return layout === widget.layout ? widget : { ...widget, layout };
}

export function createDashboardWidgetDropRequest<TData>(
  candidate: DashboardWidgetDropCandidate<TData>,
  targetWidgets: DashboardWidget<TData>[],
  targetLayout: DashboardWidgetLayout,
  targetSnapshot: DashboardLayoutSnapshot,
  operationId: string,
): DashboardWidgetDropRequest<TData> | undefined {
  if (!operationId) {
    return undefined;
  }
  const targetState = createDashboardLayoutState<TData>({
    columns: targetSnapshot.columns,
    widgets: targetWidgets,
  });
  const insertion = insertDashboardWidgetAtLayout(
    targetState,
    candidate.widget,
    targetLayout,
    targetSnapshot,
  );
  if (!insertion.accepted) {
    return undefined;
  }
  return {
    ...candidate,
    operationId,
    targetLayout,
    targetSnapshot,
  };
}

export function completeDashboardWidgetDrop<TData>(
  request: DashboardWidgetDropRequest<TData> | undefined,
  rollback: () => void,
  onWidgetDropRequest: ((request: DashboardWidgetDropRequest<TData>) => void) | undefined,
): void {
  rollback();
  if (!request || !onWidgetDropRequest) {
    return;
  }
  try {
    onWidgetDropRequest(request);
  } catch {
    console.error("Failed to handle comins-grid-layout widget drop request.");
  }
}

export function rollbackDashboardExternalWidget(
  item: GridItemHTMLElement | undefined,
  removeTargetWidget: (item: GridItemHTMLElement) => void,
  restoreSource: ((item: HTMLElement) => void) | undefined,
  syncTarget: () => void,
): void {
  if (item) {
    removeTargetWidget(item);
    if (restoreSource) {
      restoreSource(item);
    } else {
      item.remove();
    }
  }
  syncTarget();
}

export function shouldSuppressDashboardExternalChange(
  nodes: GridStackNode[] | undefined,
  engineNodes: GridStackNode[],
  targetElement: HTMLElement,
  targetGridId: string,
): boolean {
  const isExternal = (node: GridStackNode) => Boolean(
    (node as GridStackNode & { _isExternal?: boolean; _sidebarOrig?: unknown })._isExternal
    || (node as GridStackNode & { _isExternal?: boolean; _sidebarOrig?: unknown })._sidebarOrig,
  );
  const containsDroppedItem = Boolean(nodes?.some((node) =>
    node.el?.parentElement === targetElement
    && resolveDashboardDropSource(node.el, targetGridId),
  ));
  return Boolean(nodes?.some(isExternal) || engineNodes.some(isExternal) || containsDroppedItem);
}

export function isDashboardDropCandidateAccepted<TData>(
  candidate: DashboardWidgetDropCandidate<TData>,
  targetWidgets: DashboardWidget<TData>[],
  acceptExternalWidgets: boolean | ((candidate: DashboardWidgetDropCandidate<TData>) => boolean) | undefined,
): boolean {
  if (!acceptExternalWidgets || targetWidgets.some((widget) => widget.id === candidate.widget.id)) {
    return false;
  }
  if (typeof acceptExternalWidgets !== "function") {
    return true;
  }
  try {
    return acceptExternalWidgets(candidate);
  } catch {
    return false;
  }
}

function createDashboardDropOperationId(targetGridId: string): string {
  dashboardDropOperationSequence += 1;
  return `${targetGridId}-drop-${Date.now().toString(36)}-${dashboardDropOperationSequence.toString(36)}`;
}

function readDashboardDroppedLayout(node: GridStackNode, widgetId: string): DashboardWidgetLayout {
  return {
    id: widgetId,
    x: node.x ?? 0,
    y: node.y ?? 0,
    w: node.w ?? 1,
    h: node.h ?? 1,
    minW: node.minW,
    minH: node.minH,
    maxW: node.maxW,
    maxH: node.maxH,
  };
}

function captureDashboardDragPointerOffset(item: GridItemHTMLElement, event: Event): void {
  const point = readDashboardClientPoint(event);
  const bounds = item.getBoundingClientRect();
  if (!point || bounds.width <= 0 || bounds.height <= 0) {
    return;
  }
  dashboardDragPointerOffsets.set(item, {
    xRatio: Math.min(1, Math.max(0, (point.clientX - bounds.left) / bounds.width)),
    yRatio: Math.min(1, Math.max(0, (point.clientY - bounds.top) / bounds.height)),
  });
}

export function readDashboardDroppedLayoutAtPointer(
  node: GridStackNode,
  widgetId: string,
  event: Event,
  targetElement: HTMLElement,
  columns: number,
  cellHeight: number,
  pointerOffset: DashboardDragPointerOffset | undefined,
): DashboardWidgetLayout {
  const layout = readDashboardDroppedLayout(node, widgetId);
  const point = readDashboardClientPoint(event);
  const bounds = targetElement.getBoundingClientRect();
  const cellWidth = bounds.width / columns;
  if (
    !point
    || !pointerOffset
    || !Number.isFinite(cellWidth)
    || cellWidth <= 0
    || !Number.isFinite(cellHeight)
    || cellHeight <= 0
  ) {
    return layout;
  }
  const x = Math.round((point.clientX - bounds.left) / cellWidth - pointerOffset.xRatio * layout.w);
  const y = Math.round((point.clientY - bounds.top) / cellHeight - pointerOffset.yRatio * layout.h);
  const maxX = Math.max(0, columns - layout.w);
  return {
    ...layout,
    x: Math.min(maxX, Math.max(0, x)),
    y: Math.max(0, y),
  };
}

export function createDashboardGridAdapter<TData>(
  element: HTMLElement,
  options: DashboardGridAdapterOptions<TData>,
): DashboardGridAdapter<TData> | undefined {
  let currentOptions = options;
  // A rejected GridStack droppable never emits `dropped`. Keep only per-drag
  // target metadata so its release cannot commit a clamped source-grid move.
  const rejectedTransferTargets = new Set<HTMLElement>();
  let pendingAcceptedExternalSource: Element | undefined;
  const resolveAcceptedDropSource = (
    sourceElement: Element | null | undefined,
  ): DashboardResolvedDropSource<TData> | undefined => {
    const gridId = currentOptions.gridId?.trim();
    if (!gridId || !currentOptions.acceptExternalWidgets) {
      return undefined;
    }
    const resolved = resolveDashboardDropSource<TData>(sourceElement, gridId);
    if (!resolved || !isDashboardDropCandidateAccepted(
      resolved.candidate,
      currentOptions.widgets,
      currentOptions.acceptExternalWidgets,
    )) {
      return undefined;
    }
    // The acceptance callback may destroy this grid.
    return destroyed ? undefined : resolved;
  };
  const acceptExternalWidget = (sourceElement: Element) => {
    const accepted = Boolean(resolveAcceptedDropSource(sourceElement));
    resolveDashboardDropSource<TData>(sourceElement, currentOptions.gridId?.trim() ?? "")
      ?.onTargetAcceptance?.(element, accepted);
    if (accepted) {
      pendingAcceptedExternalSource = sourceElement;
      pendingAcceptedHovers.add(settleAcceptedExternalSource);
      // GridStack emits nothing when an accepted item leaves and is released
      // elsewhere. Its own mouseup listener (touch is simulated as mouse) was
      // registered at mousedown, so a real drop has already been handled here.
      document.addEventListener("mouseup", settleAcceptedExternalSource, true);
      document.addEventListener("keydown", settleCancelledExternalSource);
    }
    return accepted;
  };
  const clearAcceptedExternalSource = () => {
    pendingAcceptedExternalSource = undefined;
    pendingAcceptedHovers.delete(settleAcceptedExternalSource);
    document.removeEventListener("mouseup", settleAcceptedExternalSource, true);
    document.removeEventListener("keydown", settleCancelledExternalSource);
  };
  const settleAcceptedExternalSource = () => {
    if (!pendingAcceptedExternalSource) return;
    clearAcceptedExternalSource();
    // The hover may have displaced this grid's widgets without a change event.
    runSync(appliedOptions, currentOptions);
  };
  // Escape ends the drag without a mouseup. GridStack's own keydown listener was
  // registered at dragstart, so the drag is already over when this one runs.
  const settleCancelledExternalSource = () => {
    if (!DDManager.dragElement) settleAcceptedExternalSource();
  };
  const adapterOptionOverrides = (candidateOptions: DashboardGridAdapterOptions<TData>) => ({
    acceptWidgets: candidateOptions.acceptExternalWidgets ? acceptExternalWidget : undefined,
  });
  const initializationOptions = options.engineOptions?.rtl === "auto"
    ? {
        ...options,
        engineOptions: {
          ...options.engineOptions,
          rtl: window.getComputedStyle(element).direction === "rtl",
        },
      }
    : options;
  const resolvedRtl = initializationOptions.engineOptions?.rtl === true;
  element.classList.toggle("grid-stack-rtl", resolvedRtl);
  element.querySelectorAll<HTMLElement>(":scope > .grid-stack-item").forEach((item) => {
    item.style.removeProperty("left");
    item.style.removeProperty("right");
  });
  const bounded = options.engineOptions?.maxRow;
  const grid = GridStack.init(
    { ...mapDashboardGridOptions(initializationOptions, adapterOptionOverrides(initializationOptions)),
      // Register a validated bounded layout explicitly; auto-scanning caller
      // attributes can already recurse before the adapter gets control.
      ...(bounded ? { auto: false } : {}),
    },
    element,
  );
  if (!grid) {
    return undefined;
  }
  detachControlledDashboardGridOwner(grid);
  const registeredItems = new Map<string, GridItemHTMLElement>();
  const rejectedItems = new Map<HTMLElement, { hidden: string | null; display: string; priority: string; style: string | null; isolatedStyle: string | null }>();
  const restoreRejectedItems = () => {
    rejectedItems.forEach((original, item) => {
      if (original.hidden === null) item.removeAttribute("hidden");
      else item.setAttribute("hidden", original.hidden);
      if (item.getAttribute("style") === original.isolatedStyle) {
        if (original.style === null) item.removeAttribute("style");
        else item.setAttribute("style", original.style);
      } else {
        if (original.display) item.style.setProperty("display", original.display, original.priority);
        else item.style.removeProperty("display");
        if (original.style === null && !item.style.length) item.removeAttribute("style");
      }
    });
    rejectedItems.clear();
  };
  const isolateRejectedItems = () => {
    restoreRejectedItems();
    const accepted = new Set(grid.engine.nodes.map(node => node.el));
    element.querySelectorAll<HTMLElement>(":scope > .grid-stack-item").forEach(item => {
      if (accepted.has(item)) return;
      rejectedItems.set(item, { hidden: item.getAttribute("hidden"), display: item.style.getPropertyValue("display"),
        priority: item.style.getPropertyPriority("display"), style: item.getAttribute("style"), isolatedStyle: null });
      item.setAttribute("hidden", "");
      item.style.setProperty("display", "none", "important");
      rejectedItems.get(item)!.isolatedStyle = item.getAttribute("style");
    });
    // Frameworks may render requested gs-* before sync. Reassert the accepted
    // engine geometry without deleting or recreating caller-owned elements.
    grid.engine.nodes.forEach(node => {
      if (!node.el) return;
      for (const key of ["x", "y", "w", "h"] as const) node.el.setAttribute(`gs-${key}`, String(node[key] ?? (key === "w" || key === "h" ? 1 : 0)));
    });
  };
  const registeredTransferSources = new Map<string, { element: HTMLElement; dispose: () => void }>();
  let appliedOptions = options;
  let hasAppliedLayout = false;
  let destroyed = false;
  let isInteracting = false;
  let isSyncingControlledState = false;
  let pendingCommit = false;
  let pendingSync = false;
  let finishInteractionFrame: number | undefined;
  let deferredSyncFrame: number | undefined;
  let controlledSyncFrame: number | undefined;
  let forceEndFrame: number | undefined;
  let refreshFrame: number | undefined;
  let columnsFrame: number | undefined;
  let interactionActionFrame: number | undefined;
  let pendingInteractionAction: DashboardWidgetInteractionEvent | undefined;
  let lastPointer: DashboardClientPoint | undefined;
  let activeInteractionItem: GridItemHTMLElement | undefined;
  let activeInteractionKind: "drag" | "resize" | undefined;
  let pendingExternalDropTarget: DashboardExternalDropTarget | undefined;
  let pendingForcedRevealItem: GridItemHTMLElement | undefined;
  let pendingForcedRevealId: string | undefined;
  let interactionGuardsAttached = false;
  let touchPointerActive = false;
  let lastObservedColumns = clampDashboardColumnCount(options.columns ?? grid.getColumn());

  let lastCommittedLayout: DashboardLayoutSnapshot | undefined;
  let lastRejectedBoundedLayout: { maxRow: number; snapshot: DashboardLayoutSnapshot } | undefined;

  const commitLayout = () => {
    const snapshot = readDashboardLayoutSnapshot(grid, grid.getColumn());
    if (!hasAppliedLayout) return snapshot;
    const controlledColumns = clampDashboardColumnCount(currentOptions.columns ?? 12);
    if (!currentOptions.responsive && snapshot.columns !== controlledColumns) {
      return snapshot;
    }
    if (sameDashboardLayoutSnapshot(lastCommittedLayout, snapshot)) {
      return snapshot;
    }

    lastCommittedLayout = snapshot;
    snapshot.widgets.forEach((layout) => currentOptions.onWidgetLayoutChange?.(layout.id, layout));
    currentOptions.onLayoutCommit?.(snapshot);
    return snapshot;
  };

  const readInteractionEvent = (item: GridItemHTMLElement | undefined): DashboardWidgetInteractionEvent | undefined => {
    const node = item?.gridstackNode;
    const id = item?.getAttribute("gs-id") ?? item?.getAttribute("data-widget-id") ?? node?.id;
    if (!node || typeof id !== "string") {
      return undefined;
    }

    return {
      id,
      layout: {
        id,
        x: node.x ?? 0,
        y: node.y ?? 0,
        w: node.w ?? 1,
        h: node.h ?? 1,
        minW: node.minW,
        minH: node.minH,
        maxW: node.maxW,
        maxH: node.maxH,
      },
    };
  };

  const resizeHandler = (_event: Event, item: GridItemHTMLElement) => {
    const id = item.getAttribute("gs-id") ?? item.getAttribute("data-widget-id");
    if (!id) {
      return;
    }
    const rect = item.getBoundingClientRect();
    currentOptions.onWidgetResize?.(id, { width: rect.width, height: rect.height });
  };

  const sameMappedValue = (left: unknown, right: unknown) => JSON.stringify(left) === JSON.stringify(right);

  const resolveMobileResizeHandle = (value: boolean | "mobile" | undefined) => {
    if (typeof value === "boolean") {
      return value;
    }
    return window.matchMedia?.("(pointer: coarse)").matches ?? false;
  };

  const applyRuntimeEngineOptions = (
    previousOptions: DashboardGridAdapterOptions<TData>,
    nextOptions: DashboardGridAdapterOptions<TData>,
  ) => {
    const previous = mapDashboardGridOptions(previousOptions, adapterOptionOverrides(previousOptions));
    const next = mapDashboardGridOptions(nextOptions, adapterOptionOverrides(nextOptions));
    const update: GridStackOptions = {};

    if (previous.acceptWidgets !== next.acceptWidgets) {
      update.acceptWidgets = next.acceptWidgets ?? false;
    }

    if (previous.staticGrid !== next.staticGrid) {
      grid.setStatic(next.staticGrid ?? false);
    }

    if (!sameMappedValue(previous.columnOpts, next.columnOpts)) {
      update.columnOpts = (next.columnOpts ?? null) as GridStackOptions["columnOpts"];
    }
    if (previous.disableDrag !== next.disableDrag) {
      update.disableDrag = next.disableDrag;
    }
    if (previous.disableResize !== next.disableResize) {
      update.disableResize = next.disableResize;
    }
    if (previous.minRow !== next.minRow) {
      update.minRow = next.minRow ?? 0;
    }
    if (previous.maxRow !== next.maxRow) {
      update.maxRow = next.maxRow ?? 0;
    }
    if (Object.keys(update).length > 0) {
      grid.updateOptions(update);
    }

    if (previous.animate !== next.animate) {
      grid.setAnimation(next.animate ?? true);
    }
    if (previous.cellHeight !== next.cellHeight && next.cellHeight !== undefined) {
      grid.cellHeight(next.cellHeight);
    }
    if (previous.margin !== next.margin && next.margin !== undefined) {
      grid.margin(next.margin);
    }
    if (previous.float !== next.float) {
      grid.float(next.float ?? false);
    }
    const previousEngine = previousOptions.engineOptions ?? {};
    const nextEngine = nextOptions.engineOptions ?? {};
    const dragDropConfigurationChanged =
      previousEngine.dragHandle !== nextEngine.dragHandle
      || previousEngine.resizeHandles !== nextEngine.resizeHandles
      || previousEngine.alwaysShowResizeHandle !== nextEngine.alwaysShowResizeHandle;

    if (dragDropConfigurationChanged) {
      const draggable = typeof grid.opts.draggable === "object" ? grid.opts.draggable : {};
      const resizableOptions = typeof grid.opts.resizable === "object" ? grid.opts.resizable : {};
      grid.opts.draggable = { ...draggable, handle: nextEngine.dragHandle ?? ".grid-stack-item-content" };
      grid.opts.resizable = { ...resizableOptions, handles: nextEngine.resizeHandles ?? "se" };
      grid.opts.alwaysShowResizeHandle = resolveMobileResizeHandle(nextEngine.alwaysShowResizeHandle);
      grid.getGridItems().forEach((item) => grid.prepareDragDrop(item, true).refreshDragHandles(item));
    }

    if (!nextOptions.responsive && grid.getColumn() !== clampDashboardColumnCount(nextOptions.columns ?? 12)) {
      grid.column(clampDashboardColumnCount(nextOptions.columns ?? 12), "move");
    }
  };

  const scheduleColumnsChange = (commitChange = true) => {
    cancelFrame(columnsFrame);
    columnsFrame = window.requestAnimationFrame(() => {
      columnsFrame = undefined;
      const columns = clampDashboardColumnCount(grid.getColumn());
      element.dataset.columns = String(columns);
      if (columns === lastObservedColumns) {
        return;
      }
      lastObservedColumns = columns;
      currentOptions.onColumnsChange?.(columns);
      if (commitChange) {
        commitLayout();
      }
    });
  };

  const restoreTransferredGridItem = (transferredItem: HTMLElement, widgetId: string) => {
    if (destroyed || !element.isConnected) {
      transferredItem.remove();
      return;
    }

    const widgetIndex = currentOptions.widgets.findIndex((widget) => widget.id === widgetId);
    const nextItem = currentOptions.widgets
      .slice(widgetIndex + 1)
      .map((widget) => registeredItems.get(widget.id))
      .find((item) => item?.parentElement === element);
    if (nextItem) {
      element.insertBefore(transferredItem, nextItem);
    } else {
      element.appendChild(transferredItem);
    }
    registeredItems.set(widgetId, transferredItem as GridItemHTMLElement);
    pendingCommit = false;
    runSync(appliedOptions, currentOptions);
  };

  const syncTransferSourceRegistry = (columns: number) => {
    registeredTransferSources.forEach(({ dispose }) => dispose());
    registeredTransferSources.clear();

    const gridId = currentOptions.gridId?.trim();
    if (!gridId) {
      return;
    }
    currentOptions.widgets.forEach((widget) => {
      const item = registeredItems.get(widget.id);
      if (!item) {
        return;
      }
      const dispose = registerDashboardGridDragSource(item, {
        gridId,
        // Authored width limits may exceed the active column count; transfer
        // validates and drops with the limits this grid applies.
        widget: createDashboardTransferSourceWidget(widget, columns),
        mode: currentOptions.gridTransferMode ?? "move",
        restoreSource: (transferredItem) => restoreTransferredGridItem(transferredItem, widget.id),
        onTargetAcceptance: (target, accepted) => {
          if (accepted) rejectedTransferTargets.delete(target);
          else rejectedTransferTargets.add(target);
        },
      });
      registeredTransferSources.set(widget.id, { element: item, dispose });
    });
  };

  const runSync = (
    previousOptions: DashboardGridAdapterOptions<TData>,
    nextOptions: DashboardGridAdapterOptions<TData>,
  ) => {
    cancelFrame(controlledSyncFrame);
    controlledSyncFrame = undefined;
    // load() owns its batch boundary. Wait for a consumer's transaction to
    // finish instead of closing it or publishing its intermediate geometry.
    if (grid.engine.batchMode) {
      controlledSyncFrame = window.requestAnimationFrame(() => {
        controlledSyncFrame = undefined;
        if (isInteracting) {
          pendingSync = true;
          return;
        }
        runSync(appliedOptions, currentOptions);
      });
      return;
    }
    const maxRow = nextOptions.engineOptions?.maxRow;
    const previousResponsive = mapDashboardGridOptions(previousOptions).columnOpts;
    const nextResponsive = mapDashboardGridOptions(nextOptions).columnOpts;
    const effectiveColumns = nextOptions.responsive
      ? resolveResponsiveColumns(element, sameMappedValue(previousResponsive, nextResponsive) ? grid.opts.columnOpts : nextResponsive, grid.getColumn())
      : clampDashboardColumnCount(nextOptions.columns ?? 12);
    const prepared = maxRow ? prepareBoundedDashboardWidgets(nextOptions.widgets, effectiveColumns, maxRow) : nextOptions.widgets;
    if (!prepared) {
      // Reject the transaction before touching the engine or caller-owned DOM.
      // Keep the previous options operational while notifying the latest owner.
      const rejected = { columns: effectiveColumns,
        widgets: nextOptions.widgets.map(widget => ({ ...widget.layout })) };
      currentOptions = previousOptions;
      isolateRejectedItems();
      if (lastRejectedBoundedLayout && lastRejectedBoundedLayout.maxRow === maxRow
        && sameDashboardLayoutSnapshot(lastRejectedBoundedLayout.snapshot, rejected)) return;
      // Set the guard before callbacks: an owner may synchronously re-submit
      // the same rejected props, or do so again on the next render.
      lastRejectedBoundedLayout = { maxRow: maxRow!, snapshot: rejected };
      const snapshot = readDashboardLayoutSnapshot(grid, grid.getColumn());
      console.warn("comins-grid-layout: rejected bounded layout; no supported placement within maxRow.");
      if (!hasAppliedLayout) return;
      snapshot.widgets.forEach(layout => nextOptions.onWidgetLayoutChange?.(layout.id, layout));
      nextOptions.onLayoutCommit?.(snapshot);
      return;
    }
    lastRejectedBoundedLayout = undefined;
    restoreRejectedItems();
    isSyncingControlledState = true;
    try {
      if (previousOptions.columns !== nextOptions.columns) {
        // Moving items between cached column layouts can strand GridStack's
        // hover owner without a mouseout. Disable through the public API to
        // clear it; syncGridWidgets restores each widget's resize permission.
        grid.getGridItems().forEach((item) => grid.resizable(item, false));
      }
      // Runtime Float must change before batching: GridStack restores the
      // Float value captured when its batch opens.
      applyRuntimeEngineOptions(previousOptions, nextOptions);
      grid.batchUpdate();
      // Even a valid final layout can pass through colliding intermediate
      // coordinates in GridStack 13 load(). Its bounded collision recursion is
      // unsafe there. Preflight has validated the final geometry, so apply it
      // with the engine bound disabled and restore that bound before emitting.
      const engineMaxRow = grid.engine.maxRow;
      if (maxRow) grid.engine.maxRow = 0;
      try {
        syncGridWidgets(grid, element, registeredItems, prepared, nextOptions);
      } finally {
        grid.engine.maxRow = engineMaxRow;
      }
      syncTransferSourceRegistry(effectiveColumns);
    } finally {
      grid.batchUpdate(false);
      isSyncingControlledState = false;
    }
    appliedOptions = nextOptions;
    hasAppliedLayout = true;
    const controlled = {
      columns: clampDashboardColumnCount(nextOptions.columns ?? 12),
      widgets: nextOptions.widgets.map((widget) => widget.layout),
    };
    const snapshot = readDashboardLayoutSnapshot(grid, grid.getColumn());
    if (sameDashboardLayoutSnapshot(controlled, snapshot)) {
      lastCommittedLayout = snapshot;
    } else if (
      snapshot.columns === controlled.columns
      && !pendingAcceptedExternalSource
      && !shouldSuppressDashboardExternalChange(undefined, grid.engine.nodes, element, nextOptions.gridId?.trim() ?? "")
    ) {
      // Acknowledge packing/bounds corrections once. Merely remembering the
      // engine result here leaves React and serialized state behind.
      if (!sameDashboardLayoutSnapshot(controlled, {
        columns: clampDashboardColumnCount(previousOptions.columns ?? 12),
        widgets: previousOptions.widgets.map((widget) => widget.layout),
      })) lastCommittedLayout = undefined;
      commitLayout();
    }
    scheduleColumnsChange(false);
  };

  const cancelFrame = (frame: number | undefined) => {
    if (frame !== undefined) {
      window.cancelAnimationFrame(frame);
    }
  };

  const resetGridStackItemDragDrop = (item: GridItemHTMLElement) => {
    if (!item.gridstackNode) {
      return;
    }

    grid.prepareDragDrop(item, true);

    const id = item.getAttribute("data-widget-id") ?? item.getAttribute("gs-id");
    const widget = currentOptions.widgets.find((candidate) => candidate.id === id);
    const gridWidget = widget ? toGridStackWidget(widget, currentOptions) : undefined;
    grid.movable(item, !(gridWidget?.noMove ?? false));
    grid.resizable(item, !(gridWidget?.noResize ?? false));
  };

  const captureInteractionPoint = (event: Event) => {
    if (!isInteracting) {
      return;
    }
    lastPointer = readDashboardClientPoint(event) ?? lastPointer;
  };

  const flushInteractionAction = () => {
    cancelFrame(interactionActionFrame);
    interactionActionFrame = undefined;
    const interactionEvent = pendingInteractionAction;
    pendingInteractionAction = undefined;
    if (!interactionEvent) {
      return;
    }
    if (activeInteractionKind === "drag") {
      currentOptions.onMove?.(interactionEvent);
    } else if (activeInteractionKind === "resize") {
      currentOptions.onResize?.(interactionEvent);
    }
  };

  const scheduleInteractionAction = (event?: Event, item?: GridItemHTMLElement) => {
    if (event) {
      captureInteractionPoint(event);
    }
    if (item) {
      activeInteractionItem = item;
    }
    pendingInteractionAction = readInteractionEvent(activeInteractionItem);
    if (!pendingInteractionAction || interactionActionFrame !== undefined) {
      return;
    }
    interactionActionFrame = window.requestAnimationFrame(flushInteractionAction);
  };

  const findActiveInteractionItem = () =>
    element.querySelector<GridItemHTMLElement>(".grid-stack-item.ui-resizable-resizing, .grid-stack-item.ui-draggable-dragging") ??
    activeInteractionItem;

  const hasActiveInteractionClass = (item: GridItemHTMLElement | undefined) =>
    Boolean(item?.classList.contains("ui-resizable-resizing") || item?.classList.contains("ui-draggable-dragging"));

  const scheduleInteractionFallback = (event?: Event) => {
    if (!isInteracting || forceEndFrame !== undefined) {
      return;
    }

    if (event) {
      captureInteractionPoint(event);
    }
    if (!lastPointer) {
      return;
    }

    const point = { ...lastPointer };

    forceEndFrame = window.requestAnimationFrame(() => {
      forceEndFrame = undefined;
      if (!isInteracting) {
        return;
      }

      const forcedInteractionItem = findActiveInteractionItem();
      if (!hasActiveInteractionClass(forcedInteractionItem)) {
        stopInteraction();
        return;
      }

      document.dispatchEvent(
        new MouseEvent("mouseup", {
          bubbles: true,
          cancelable: true,
          button: 0,
          buttons: 0,
          clientX: point.clientX,
          clientY: point.clientY,
        }),
      );
      forcedInteractionItem?.dispatchEvent(
        new MouseEvent("mouseout", {
          bubbles: true,
          cancelable: true,
          clientX: point.clientX,
          clientY: point.clientY,
          relatedTarget: null,
        }),
      );
      forcedInteractionItem?.classList.remove("ui-resizable-autohide");
      pendingForcedRevealItem = forcedInteractionItem;
      pendingForcedRevealId =
        forcedInteractionItem?.getAttribute("data-widget-id") ?? forcedInteractionItem?.getAttribute("gs-id") ?? undefined;
      if (isInteracting && finishInteractionFrame === undefined) {
        stopInteraction();
      }
    });
  };

  const handleDocumentMouseMove = (event: MouseEvent) => {
    captureInteractionPoint(event);
    if (event.buttons === 0 && !touchPointerActive) {
      scheduleInteractionFallback(event);
    }
  };

  const handleDocumentPointerMove = (event: PointerEvent) => {
    touchPointerActive = event.pointerType === "touch";
    captureInteractionPoint(event);
  };

  const handleDocumentMouseLeave = (event: MouseEvent) => {
    captureInteractionPoint(event);
    if (event.relatedTarget !== null) {
      return;
    }
    if (event.buttons === 0) {
      scheduleInteractionFallback(event);
    }
  };

  const handleInteractionRelease = (event: MouseEvent | PointerEvent) => {
    scheduleInteractionFallback(event);
  };

  const attachInteractionGuards = () => {
    if (interactionGuardsAttached) {
      return;
    }
    interactionGuardsAttached = true;
    document.addEventListener("mousemove", handleDocumentMouseMove, true);
    document.addEventListener("pointermove", handleDocumentPointerMove, true);
    document.documentElement.addEventListener("mouseleave", handleDocumentMouseLeave, true);
    window.addEventListener("mouseup", handleInteractionRelease, true);
    window.addEventListener("pointerup", handleInteractionRelease, true);
  };

  const detachInteractionGuards = () => {
    if (!interactionGuardsAttached) {
      return;
    }
    interactionGuardsAttached = false;
    document.removeEventListener("mousemove", handleDocumentMouseMove, true);
    document.removeEventListener("pointermove", handleDocumentPointerMove, true);
    document.documentElement.removeEventListener("mouseleave", handleDocumentMouseLeave, true);
    window.removeEventListener("mouseup", handleInteractionRelease, true);
    window.removeEventListener("pointerup", handleInteractionRelease, true);
  };

  const findPendingForcedRevealItem = () => {
    if (pendingForcedRevealItem?.isConnected && pendingForcedRevealItem.gridstackNode) {
      return pendingForcedRevealItem;
    }
    if (!pendingForcedRevealId) {
      return undefined;
    }
    return [...element.querySelectorAll<GridItemHTMLElement>(".grid-stack-item")].find(
      (item) =>
        item.gridstackNode &&
        (item.getAttribute("data-widget-id") === pendingForcedRevealId || item.getAttribute("gs-id") === pendingForcedRevealId),
    );
  };

  const revealPendingForcedItem = () => {
    const item = findPendingForcedRevealItem();
    if (item) {
      resetGridStackItemDragDrop(item);
    }
    item?.classList.remove("ui-resizable-autohide");
    window.requestAnimationFrame(() => item?.classList.remove("ui-resizable-autohide"));
    pendingForcedRevealItem = undefined;
    pendingForcedRevealId = undefined;
  };

  const scheduleDeferredSync = () => {
    cancelFrame(deferredSyncFrame);
    deferredSyncFrame = window.requestAnimationFrame(() => {
      deferredSyncFrame = undefined;
      if (isInteracting) {
        pendingSync = true;
        return;
      }
      runSync(appliedOptions, currentOptions);
      revealPendingForcedItem();
    });
  };

  let clearCopyDragPreview: (() => void) | undefined;
  const clearCopyPreview = () => {
    clearCopyDragPreview?.();
    clearCopyDragPreview = undefined;
  };

  const flushInteraction = () => {
    clearCopyPreview();
    finishInteractionFrame = undefined;
    detachInteractionGuards();
    const stoppedKind = activeInteractionKind;
    const rejectedTransfer = stoppedKind === "drag" && lastPointer && [...rejectedTransferTargets].some(target => {
      if (!target.isConnected) return false;
      const bounds = target.getBoundingClientRect();
      return lastPointer!.clientX >= bounds.left && lastPointer!.clientX <= bounds.right
        && lastPointer!.clientY >= bounds.top && lastPointer!.clientY <= bounds.bottom;
    });
    rejectedTransferTargets.clear();
    if (rejectedTransfer) {
      pendingCommit = false;
      runSync(appliedOptions, currentOptions);
    }
    flushInteractionAction();
    const stoppedInteraction = readInteractionEvent(activeInteractionItem);
    const externalTarget = pendingExternalDropTarget;
    pendingExternalDropTarget = undefined;
    lastPointer = undefined;
    activeInteractionItem = undefined;
    activeInteractionKind = undefined;
    touchPointerActive = false;
    isInteracting = false;

    const shouldCommit = pendingCommit;
    const shouldSync = pendingSync;
    pendingCommit = false;
    pendingSync = false;

    const snapshot = shouldCommit ? commitLayout() : undefined;
    const stoppedLayout =
      snapshot?.widgets.find((layout) => layout.id === stoppedInteraction?.id)
      ?? stoppedInteraction?.layout;
    if (stoppedLayout) {
      const interactionEvent = { id: stoppedLayout.id, layout: stoppedLayout };
      if (stoppedKind === "drag") {
        if (externalTarget) {
          currentOptions.onWidgetExternalDrop?.({
            widgetId: stoppedLayout.id,
            targetId: externalTarget.id,
            columns: snapshot?.columns ?? clampDashboardColumnCount(grid.getColumn()),
            layout: stoppedLayout,
          });
        }
        currentOptions.onWidgetDragStop?.(interactionEvent);
        currentOptions.onAfterMove?.(interactionEvent);
      } else if (stoppedKind === "resize") {
        currentOptions.onWidgetResizeStop?.(interactionEvent);
        currentOptions.onAfterResize?.(interactionEvent);
      }
    }
    if (shouldSync) {
      scheduleDeferredSync();
    } else {
      revealPendingForcedItem();
    }
  };

  const startInteraction = (
    kind: "drag" | "resize",
    event?: Event,
    item?: GridItemHTMLElement,
  ) => {
    isInteracting = true;
    clearAcceptedExternalSource();
    rejectedTransferTargets.clear();
    lastPointer = undefined;
    pendingExternalDropTarget = undefined;
    touchPointerActive = false;
    activeInteractionKind = kind;
    activeInteractionItem =
      item ??
      (event?.target instanceof HTMLElement
        ? (event.target.closest(".grid-stack-item") as GridItemHTMLElement | null) ?? undefined
        : undefined);
    if (kind === "drag" && event && activeInteractionItem) {
      captureDashboardDragPointerOffset(activeInteractionItem, event);
      clearCopyPreview();
      if (currentOptions.gridId?.trim() && currentOptions.gridTransferMode === "copy") {
        clearCopyDragPreview = beginCopyDragPreview(grid, activeInteractionItem);
      }
    }
    // GridStack marks a resize only after this event. Mark it first, so another
    // grid destroyed by the callbacks below can see whose gesture this is.
    if (kind === "resize") activeInteractionItem?.classList.add("ui-resizable-resizing");
    cancelFrame(finishInteractionFrame);
    cancelFrame(forceEndFrame);
    cancelFrame(interactionActionFrame);
    finishInteractionFrame = undefined;
    forceEndFrame = undefined;
    interactionActionFrame = undefined;
    pendingInteractionAction = undefined;
    if (event) {
      captureInteractionPoint(event);
    }
    attachInteractionGuards();
    const interactionEvent = readInteractionEvent(activeInteractionItem);
    if (interactionEvent) {
      if (kind === "drag") {
        currentOptions.onBeforeMove?.(interactionEvent);
        currentOptions.onWidgetDragStart?.(interactionEvent);
      } else {
        currentOptions.onBeforeResize?.(interactionEvent);
        currentOptions.onWidgetResizeStart?.(interactionEvent);
      }
    }
  };

  const stopInteraction = (event?: Event, item?: GridItemHTMLElement) => {
    clearCopyPreview();
    if (event) {
      captureInteractionPoint(event);
    }
    if (item) {
      activeInteractionItem = item;
    }
    pendingExternalDropTarget = activeInteractionKind === "drag"
      ? resolveDashboardExternalDropTarget(
          element.ownerDocument,
          element,
          currentOptions.externalDropTargets,
          lastPointer,
        )
      : undefined;
    pendingCommit = true;
    detachInteractionGuards();
    cancelFrame(forceEndFrame);
    cancelFrame(finishInteractionFrame);
    forceEndFrame = undefined;
    finishInteractionFrame = window.requestAnimationFrame(flushInteraction);
  };

  const rollbackExternalDrop = (
    item: GridItemHTMLElement | undefined,
    resolvedSource: DashboardResolvedDropSource<TData> | undefined,
  ) => {
    rollbackDashboardExternalWidget(
      item,
      (targetItem) => {
        if (!destroyed) grid.removeWidget(targetItem, false, false);
      },
      resolvedSource?.restoreSource,
      () => {
        if (!destroyed) runSync(appliedOptions, currentOptions);
      },
    );
  };

  // Set while a released widget is being handled: its hover is already over.
  let isHandlingDrop = false;
  const droppedHandler = (
    event: Event,
    previousNode: GridStackNode | undefined,
    newNode: GridStackNode | undefined,
  ) => {
    const item = newNode?.el ?? previousNode?.el;
    const gridId = currentOptions.gridId?.trim() ?? "";
    const resolvedSource = resolveDashboardDropSource<TData>(item, gridId);
    const acceptedSource = resolveAcceptedDropSource(item);
    let request: DashboardWidgetDropRequest<TData> | undefined;
    if (acceptedSource && newNode) {
      const pointerLayout = readDashboardDroppedLayoutAtPointer(
        newNode,
        acceptedSource.candidate.widget.id,
        event,
        element,
        grid.getColumn(),
        grid.getCellHeight(true),
        item ? dashboardDragPointerOffsets.get(item) : undefined,
      );
      if (newNode.el && (pointerLayout.x !== newNode.x || pointerLayout.y !== newNode.y)) {
        grid.update(newNode.el, { x: pointerLayout.x, y: pointerLayout.y });
      }
      const targetLayout = readDashboardDroppedLayout(newNode, acceptedSource.candidate.widget.id);
      const targetSnapshot = readDashboardLayoutSnapshot(grid, grid.getColumn());
      request = createDashboardWidgetDropRequest(
        acceptedSource.candidate,
        currentOptions.widgets,
        targetLayout,
        targetSnapshot,
        createDashboardDropOperationId(acceptedSource.candidate.targetGridId),
      );
    }

    if (item) {
      dashboardDragPointerOffsets.delete(item);
    }
    clearAcceptedExternalSource();
    completeDashboardWidgetDrop(
      request,
      () => rollbackExternalDrop(item, resolvedSource),
      currentOptions.onWidgetDropRequest,
    );
  };

  const changeHandler = (_event: Event, nodes: GridStackNode[] | undefined) => {
    if (isSyncingControlledState || controlledSyncFrame !== undefined) {
      return;
    }
    if (pendingAcceptedExternalSource) {
      const targetGridId = currentOptions.gridId?.trim() ?? "";
      if (shouldSuppressDashboardExternalChange(nodes, grid.engine.nodes, element, targetGridId)) {
        return;
      }
      clearAcceptedExternalSource();
      runSync(appliedOptions, currentOptions);
      return;
    }
    if (shouldSuppressDashboardExternalChange(nodes, grid.engine.nodes, element, currentOptions.gridId?.trim() ?? "")) {
      return;
    }
    scheduleColumnsChange();
    if (isInteracting) {
      pendingCommit = true;
      return;
    }
    commitLayout();
  };

  // GridStack keeps "a touch is being handled" in module state shared by every
  // grid. Remember every finger on this grid so destroy() can release that state,
  // whichever of them GridStack is following.
  const activeTouches = new Map<number, EventTarget>();
  const unlistenTouchTarget = (target: EventTarget) => {
    target.removeEventListener("touchend", forgetTouches);
    target.removeEventListener("touchcancel", forgetTouches);
  };
  function forgetTouches(event: Event) {
    [...(event as TouchEvent).changedTouches].forEach(({ identifier, target }) => {
      // Ignore the stand-in touch another adapter sends to cancel a gesture.
      if (activeTouches.get(identifier) !== target) return;
      activeTouches.delete(identifier);
      if (![...activeTouches.values()].includes(target)) unlistenTouchTarget(target);
    });
  }
  /** False while the gesture is on another grid's widget, which that adapter owns. */
  const ownsTouch = (touched: EventTarget) => {
    // A touch may start on a text node, which its renderer may have removed since.
    const target = touched instanceof Text ? touched.parentElement ?? document.documentElement : touched;
    if (!(target instanceof Element)) return true;
    const gridOf = (node: Element) => node.closest(".grid-stack-item")?.closest(".grid-stack");
    // GridStack follows one gesture at a time, which may belong to another finger
    // or, when a nested widget cannot move, to its parent widget.
    const active = ".ui-draggable-armed, .ui-draggable-dragging, .ui-resizable-armed, .ui-resizable-resizing";
    const gesture = target.closest(active);
    const other = gesture ? null : document.querySelector(active);
    // Another finger's gesture may also be a palette item outside every grid.
    if (other) return gridOf(other) === element;
    const owner = gridOf(gesture ?? target);
    return !owner || owner === element;
  };
  const rememberTouches = (event: TouchEvent) => {
    [...event.changedTouches].forEach(({ identifier, target }) => {
      activeTouches.set(identifier, target);
      // Listen on the target itself: it still receives the end after detaching.
      target.addEventListener("touchend", forgetTouches, { passive: true });
      target.addEventListener("touchcancel", forgetTouches, { passive: true });
    });
  };
  element.addEventListener("touchstart", rememberTouches, { capture: true, passive: true });

  /** Ends GridStack's hover; true when the pointer moved on to another grid or none. */
  const leaveHoveredGrid = () => {
    const hovered = DDManager.dropElement;
    if (!hovered) return false;
    // A nested grid listens on its parent item, even after being detached from it.
    const { eventEl = hovered.el } = hovered as unknown as { eventEl?: HTMLElement };
    // The pointer is still down: without a button the source would see a release.
    eventEl.dispatchEvent(new MouseEvent("mouseleave", { buttons: 1 }));
    return DDManager.dropElement !== hovered;
  };

  const cancelTouch = (target: EventTarget) => {
    // The simulated mouseup goes to an inert node, so this only clears the
    // touch state; it cannot finish the drag as a drop on another grid.
    const touch = new Touch({ identifier: 0, target: document.createElement("div") });
    target.dispatchEvent(new TouchEvent("touchcancel", { bubbles: true, changedTouches: [touch] }));
  };

  /** Clears the touch mark even when the pressed widget's own listeners are gone. */
  const releaseTouchMark = () => {
    // Only an element that took the press can clear the mark, so lend it one. A
    // resize handle, unlike a draggable, does not blur the focused element.
    const sink = document.createElement("div");
    const handle = new DDResizableHandle(sink, "se", { element: sink });
    sink.dispatchEvent(new MouseEvent("mousedown"));
    cancelTouch(sink);
    handle.destroy();
  };

  /**
   * Nested grids each start a long press timer, but GridStack can only cancel the
   * last one. The other still marks the touch as handled when it fires, and with
   * its widget gone nothing would ever clear that mark.
   */
  const absorbLateLongPress = (target: EventTarget) => {
    const absorb = (event: Event) => {
      if (event.isTrusted) return;
      event.stopImmediatePropagation();
      releaseTouchMark();
    };
    target.addEventListener("mousedown", absorb, true);
    // Queued after the pending timer, which has the same delay but started earlier.
    window.setTimeout(() => target.removeEventListener("mousedown", absorb, true), LONG_PRESS_DELAY);
  };

  const releaseActiveGesture = () => {
    const touchTargets = new Set(activeTouches.values());
    activeTouches.clear();
    touchTargets.forEach((target) => {
      unlistenTouchTarget(target);
      if (!ownsTouch(target) || typeof TouchEvent !== "function" || typeof Touch !== "function") return;
      cancelTouch(target);
      releaseTouchMark();
      absorbLateLongPress(target);
    });
    const item = isInteracting ? activeInteractionItem : undefined;
    if (!item) {
      // Hand a widget hovering this grid back to its own grid while we still can.
      // Not after a release: leaving would enter the parent grid with a finished drag.
      if (!isHandlingDrop && DDManager.dropElement?.el === element) leaveHoveredGrid();
      return;
    }
    // During a gesture engine nodes point at the placeholder, so grid.destroy()
    // would miss the renderer-owned item and leave its document listeners alive.
    // Leave a hovered grid first; otherwise ending the drag drops the item there.
    // Leaving a nested grid enters its parent, so repeat until nothing changes.
    while (DDManager.dropElement && DDManager.dropElement.el !== element && leaveHoveredGrid());
    // Ending a resize restores the parent's style, so a widget that was already
    // removed needs a stand-in parent.
    const standIn = item.parentElement ? undefined : document.createElement("div");
    standIn?.append(item);
    try {
      GridStack.getDD().draggable(item, "destroy").resizable(item, "destroy");
    } finally {
      if (item.parentElement === standIn) item.remove();
      [...pendingAcceptedHovers].forEach((settle) => settle());
    }
  };

  grid.on("change", changeHandler);
  grid.on("dragstart", (event, item) => startInteraction("drag", event, item));
  grid.on("resizestart", (event, item) => startInteraction("resize", event, item));
  grid.on("drag", (event, item) => scheduleInteractionAction(event, item));
  grid.on("dragstop", (event, item) => stopInteraction(event, item));
  grid.on("resizestop", (event, item) => stopInteraction(event, item));
  grid.on("resize", (event, item) => {
    resizeHandler(event, item);
    if (isInteracting && activeInteractionKind === "resize") {
      scheduleInteractionAction(event, item);
    }
  });
  grid.on("dropped", (event, previousNode, newNode) => {
    isHandlingDrop = true;
    try {
      droppedHandler(event, previousNode, newNode);
    } finally {
      isHandlingDrop = false;
    }
  });

  const columnsObserver = typeof ResizeObserver === "undefined"
    ? undefined
    : new ResizeObserver((entries) => {
        grid.onResize(entries[0]?.contentRect.width);
        scheduleColumnsChange();
      });
  columnsObserver?.observe(element);

  const notifyWidgetSizes = () => {
    grid.getGridItems().forEach((item) => resizeHandler(new Event("resize"), item));
  };

  const adapter: DashboardGridAdapter<TData> = {
    grid,
    sync(nextOptions) {
      currentOptions = nextOptions;
      if (isInteracting) {
        pendingSync = true;
        return;
      }
      runSync(appliedOptions, nextOptions);
    },
    refresh() {
      grid.onResize();
      grid.getGridItems().forEach((item) => grid.refreshDragHandles(item));
      cancelFrame(refreshFrame);
      refreshFrame = window.requestAnimationFrame(() => {
        refreshFrame = undefined;
        grid.onResize();
        grid.getGridItems().forEach((item) => {
          const sizing = item.gridstackNode?.sizeToContent ?? currentOptions.engineOptions?.sizeToContent;
          if (sizing) grid.resizeToContent(item);
        });
        // Reuse interaction and external-preview guards for refreshed sizes.
        if (!grid.engine.batchMode) changeHandler(new Event("change"), undefined);
        notifyWidgetSizes();
        scheduleColumnsChange();
      });
    },
    compact(layout = "compact", doSort = true) {
      grid.compact(layout, doSort);
      return commitLayout();
    },
    commit: commitLayout,
    destroy() {
      destroyed = true;
      restoreRejectedItems();
      lastRejectedBoundedLayout = undefined;
      rejectedTransferTargets.clear();
      clearCopyPreview();
      detachInteractionGuards();
      columnsObserver?.disconnect();
      pendingForcedRevealItem = undefined;
      pendingForcedRevealId = undefined;
      pendingExternalDropTarget = undefined;
      clearAcceptedExternalSource();
      lastPointer = undefined;
      touchPointerActive = false;
      cancelFrame(finishInteractionFrame);
      cancelFrame(deferredSyncFrame);
      cancelFrame(controlledSyncFrame);
      cancelFrame(forceEndFrame);
      cancelFrame(refreshFrame);
      cancelFrame(columnsFrame);
      cancelFrame(interactionActionFrame);
      pendingInteractionAction = undefined;
      registeredTransferSources.forEach(({ dispose }) => dispose());
      registeredTransferSources.clear();
      registeredItems.clear();
      grid.offAll();
      element.removeEventListener("touchstart", rememberTouches, true);
      try {
        releaseActiveGesture();
      } finally {
        grid.destroy(false);
      }
    },
  };

  try {
    adapter.sync(options);
  } catch (error) {
    // A synchronous initial commit may disconnect its owner and throw before
    // the connection can receive this adapter. Preserve the original failure.
    try { adapter.destroy(); } catch { /* Cleanup must not replace the cause. */ }
    throw error;
  }

  return adapter;
}

export function detachControlledDashboardGridOwner(grid: GridStack) {
  const parentNode = grid.parentGridNode;
  if (!parentNode) {
    return;
  }
  if (parentNode.subGrid === grid) {
    delete parentNode.subGrid;
  }
  delete grid.parentGridNode;
  grid.el.classList.remove("grid-stack-nested");
  parentNode.el?.classList.remove("grid-stack-sub-grid");
}

export function toGridStackWidget<TData>(
  widget: DashboardWidget<TData>,
  options: DashboardGridOptionInput,
): GridStackWidget {
  const widgetOptions = mapDashboardWidgetOptions(widget, options);

  return {
    x: widget.layout.x,
    y: widget.layout.y,
    w: widget.layout.w,
    h: widget.layout.h,
    minW: widget.layout.minW,
    minH: widget.layout.minH,
    maxW: widget.layout.maxW,
    maxH: widget.layout.maxH,
    id: widget.id,
    ...widgetOptions,
  };
}

export function readDashboardLayoutSnapshot(grid: GridStack, columns: number): DashboardLayoutSnapshot {
  const activeColumns = clampDashboardColumnCount(columns);
  const saved = grid.save(false, false, undefined, activeColumns) as GridStackWidget[];

  return {
    columns: activeColumns,
    widgets: saved
      .filter((item): item is GridStackWidget & { id: string } => typeof item.id === "string")
      .map((item) => ({
        id: item.id,
        x: item.x ?? 0,
        y: item.y ?? 0,
        // GridStack omits dimensions equal to their configured minimum.
        w: Math.min(activeColumns, item.w ?? item.minW ?? 1),
        h: item.h ?? item.minH ?? 1,
        minW: item.minW,
        minH: item.minH,
        maxW: item.maxW,
        maxH: item.maxH,
      })),
  };
}

export function findWidgetElementById(element: HTMLElement, widgetId: string) {
  return element.querySelector<HTMLElement>(`:scope > [data-widget-id="${CSS.escape(widgetId)}"]`);
}

function syncGridWidgets<TData>(
  grid: GridStack,
  element: HTMLElement,
  registeredItems: Map<string, GridItemHTMLElement>,
  widgets: DashboardWidget<TData>[],
  options: DashboardGridOptionInput,
) {
  const nextIds = new Set(widgets.map((widget) => widget.id));
  registeredItems.forEach((item, id) => {
    if (!nextIds.has(id)) {
      grid.removeWidget(item, false, false);
      registeredItems.delete(id);
    }
  });

  widgets.forEach((widget) => {
    const item = findWidgetElementById(element, widget.id);
    if (!item) {
      return;
    }

    const gridItem = item as GridItemHTMLElement;
    const registeredItem = registeredItems.get(widget.id);
    if (registeredItem && registeredItem !== gridItem) {
      grid.removeWidget(registeredItem, false, false);
    }
    const gridWidget = toGridStackWidget(widget, options);
    if (!gridItem.gridstackNode) {
      grid.makeWidget(gridItem, gridWidget);
    } else if (gridItem.gridstackNode.sizeToContent !== gridWidget.sizeToContent) {
      // Update sizing before load() decides whether to retain the old height.
      grid.update(gridItem, { sizeToContent: gridWidget.sizeToContent });
    }
    gridItem.classList.toggle("size-to-content", Boolean(gridWidget.sizeToContent ?? options.engineOptions?.sizeToContent));
    registeredItems.set(widget.id, gridItem);
    grid.movable(gridItem, !(gridWidget.noMove ?? false));
    grid.resizable(gridItem, !(gridWidget.noResize ?? false));
  });
  // Updating coordinates one widget at a time lets old positions displace
  // already updated widgets. load() resolves the complete layout together,
  // retaining registered DOM and React content. Pass fresh objects because
  // GridStack normalizes its input; React still owns widget creation/removal.
  grid.load(widgets.map((widget) => toGridStackWidget(widget, options)), false);
  const contentItems = grid.getGridItems().filter((item) => item.classList.contains("size-to-content"));
  if (contentItems.length) {
    grid.batchUpdate();
    try {
      contentItems.forEach((item) => grid.resizeToContent(item));
    } finally {
      grid.batchUpdate(false);
    }
  }
}

export function prepareBoundedDashboardWidgets<TData>(
  widgets: DashboardWidget<TData>[], columns: number, maxRow: number,
): DashboardWidget<TData>[] | undefined {
  const column = clampDashboardColumnCount(columns);
  if (new Set(widgets.map(widget => widget.id)).size !== widgets.length) return undefined;
  const normalizer = new GridStackEngine({ column });
  const normalized = widgets.map(widget => {
    const node = normalizer.prepareNode(toGridStackWidget(widget, {}));
    return { ...widget, layout: { ...widget.layout, x: node.x!, y: node.y!, w: node.w!, h: node.h! } };
  });
  const place = (priority: "height" | "height-width" | "width-height"): DashboardWidget<TData>[] | undefined => {
    // Each attempt starts from the same normalized input, including coordinates
    // changed by a failed first attempt. Return the consumer's original order.
    const candidates = normalized.map(widget => ({ ...widget, layout: { ...widget.layout } }));
    const occupied: Array<Array<{ y: number; bottom: number }>> = Array.from({ length: column }, () => []);
    const rows = new Set([0]);
    const isFree = (layout: DashboardWidgetLayout, x: number, y: number) => {
      if (x < 0 || x + layout.w > column || y < 0 || y + layout.h > maxRow) return false;
      for (let c = x; c < x + layout.w; c++) {
        if (occupied[c]!.some(item => y < item.bottom && y + layout.h > item.y)) return false;
      }
      return true;
    };
    // Lock requested positions before ordering movable widgets by size.
    const ordered = [...candidates].sort((a, b) => Number(Boolean(b.locked)) - Number(Boolean(a.locked))
      || (priority === "width-height" ? b.layout.w - a.layout.w : 0)
      || b.layout.h - a.layout.h
      || (priority === "height-width" ? b.layout.w - a.layout.w : 0)
      || a.layout.y - b.layout.y || a.layout.x - b.layout.x);
    for (const widget of ordered) {
      const layout = widget.layout;
      if (![layout.x, layout.y, layout.w, layout.h].every(Number.isInteger)
        || layout.w < 1 || layout.h < 1 || layout.w > column || layout.h > maxRow) return undefined;
      if (!isFree(layout, layout.x, layout.y)) {
        if (widget.locked) return undefined;
        let found = false;
        for (const y of [...rows].sort((a, b) => a - b)) {
          const xs = [layout.x, ...Array.from({ length: column - layout.w + 1 }, (_, x) => x)];
          for (const x of xs) {
            if (!isFree(layout, x, y)) continue;
            layout.x = x; layout.y = y; found = true; break;
          }
          if (found) break;
        }
        if (!found) return undefined;
      }
      const interval = { y: layout.y, bottom: layout.y + layout.h };
      for (let c = layout.x; c < layout.x + layout.w; c++) occupied[c]!.push(interval);
      rows.add(interval.bottom);
    }
    return candidates;
  };
  // A tall, narrow widget in the middle can split the only usable row.
  // Retry by width only after preserving both height-first placements.
  return place("height") ?? place("height-width") ?? place("width-height");
}

function resolveResponsiveColumns(element: HTMLElement, responsive: GridStackOptions["columnOpts"], current: number) {
  if (!responsive || (!responsive.columnWidth && !responsive.breakpoints?.length)) return clampDashboardColumnCount(current);
  // Match GridStack 13's checkDynamicColumn before updateOptions mutates it.
  const width = responsive.breakpointForWindow ? window.innerWidth
    : element.clientWidth || element.parentElement?.clientWidth || window.innerWidth;
  if (responsive.columnWidth) return clampDashboardColumnCount(Math.min(Math.round(width / responsive.columnWidth) || 1, responsive.columnMax ?? 12));
  let columns = responsive.columnMax ?? 12;
  for (const breakpoint of responsive.breakpoints ?? []) {
    if (!(width <= (breakpoint.w ?? NaN))) break;
    columns = breakpoint.c || current;
  }
  return clampDashboardColumnCount(columns);
}
