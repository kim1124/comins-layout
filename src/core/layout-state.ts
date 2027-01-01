import { clampDashboardColumnCount, DASHBOARD_COLUMN_COUNTS } from "./columns";
import type {
  DashboardColumnCount,
  DashboardColumnLayoutSnapshot,
  DashboardLayoutSnapshot,
  DashboardLayoutState,
  DashboardLayoutsByColumn,
  DashboardStateSnapshot,
  DashboardStateSnapshotInput,
  DashboardWidget,
  DashboardWidgetId,
  DashboardWidgetInsertionResult,
  DashboardWidgetLayout,
} from "./types";

type DashboardLayoutStateInput<TData> =
  | DashboardLayoutSnapshot
  | DashboardStateSnapshotInput<TData>;

export function createDashboardLayoutState<TData = unknown>(
  snapshot: DashboardLayoutStateInput<TData>,
): DashboardLayoutState<TData> {
  const ids = new Set<DashboardWidgetId>();
  for (const widget of snapshot.widgets) {
    if (ids.has(widget.id)) throw new RangeError("Duplicate dashboard widget ID.");
    ids.add(widget.id);
  }
  const columns = clampDashboardColumnCount(snapshot.columns);
  const widgets: DashboardWidget<TData>[] = snapshot.widgets.map((widget): DashboardWidget<TData> =>
    "layout" in widget
      ? normalizeWidget<TData>(widget, columns)
      : normalizeWidget<TData>({ id: widget.id, layout: widget }, columns),
  );
  const previousLayouts = restorePreviousLayouts(snapshot, widgets, columns);

  return withActiveColumnSnapshot({
    columns,
    widgets,
    previousLayouts,
    layoutsByColumn: normalizeLayoutsByColumn(snapshot, widgets, previousLayouts, columns),
    refreshVersion: 0,
  });
}

export function addDashboardWidget<TData>(
  state: DashboardLayoutState<TData>,
  widget: DashboardWidget<TData>,
): DashboardLayoutState<TData> {
  const stateWithActiveSnapshot = withActiveColumnSnapshot(state);
  const nextWidget = normalizeWidget(widget, state.columns);
  const exists = state.widgets.some((item) => item.id === nextWidget.id);
  const widgets = exists
    ? state.widgets.map((item) => (item.id === nextWidget.id ? nextWidget : item))
    : [
        ...state.widgets,
        {
          ...nextWidget,
          layout: placeLayoutInFirstAvailableSpace(
            state.widgets.map((item) => item.layout),
            nextWidget.layout,
            state.columns,
          ),
        },
      ];
  const layoutsByColumn = DASHBOARD_COLUMN_COUNTS.reduce<DashboardLayoutsByColumn>((next, columns) => {
    const snapshot = stateWithActiveSnapshot.layoutsByColumn[columns];
    if (!snapshot) {
      return next;
    }

    if (columns === state.columns) {
      next[columns] = createColumnLayoutSnapshot(widgets, state.previousLayouts, columns);
      return next;
    }

    if (snapshot.widgets.some((layout) => layout.id === nextWidget.id)) {
      next[columns] = snapshot;
      return next;
    }

    const layout = placeLayoutInFirstAvailableSpace(
      snapshot.widgets,
      normalizeColumnLayout(nextWidget.layout, columns),
      columns,
    );
    next[columns] = appendColumnLayout(snapshot, nextWidget.layout, layout, columns);
    return next;
  }, {});

  return {
    ...state,
    widgets,
    layoutsByColumn,
  };
}

export function insertDashboardWidgetAtLayout<TData>(
  state: DashboardLayoutState<TData>,
  widget: DashboardWidget<TData>,
  targetLayout: DashboardWidgetLayout,
  targetSnapshot: DashboardLayoutSnapshot,
): DashboardWidgetInsertionResult<TData> {
  if (state.widgets.some((item) => item.id === widget.id)) {
    return { accepted: false, reason: "duplicate-id", state };
  }
  if (!isValidInsertionSnapshot(state, widget.id, targetLayout, targetSnapshot)) {
    return { accepted: false, reason: "invalid-layout", state };
  }

  const stateWithActiveSnapshot = withActiveColumnSnapshot(state);
  const nextWidget: DashboardWidget<TData> = {
    ...widget,
    id: widget.id,
    layout: { ...targetLayout, id: widget.id },
  };
  const layoutsByColumn = DASHBOARD_COLUMN_COUNTS.reduce<DashboardLayoutsByColumn>((next, columns) => {
    const snapshot = stateWithActiveSnapshot.layoutsByColumn[columns];
    if (!snapshot) {
      return next;
    }
    if (columns === state.columns) {
      next[columns] = snapshot;
      return next;
    }

    const layout = placeLayoutInFirstAvailableSpace(
      snapshot.widgets,
      normalizeColumnLayout(targetLayout, columns),
      columns,
    );
    next[columns] = appendColumnLayout(snapshot, nextWidget.layout, layout, columns);
    return next;
  }, {});
  const inserted = applyDashboardLayoutSnapshot(
    {
      ...stateWithActiveSnapshot,
      widgets: [...state.widgets, nextWidget],
      layoutsByColumn,
    },
    targetSnapshot,
  );

  return { accepted: true, state: inserted };
}

export function updateDashboardWidget<TData>(
  state: DashboardLayoutState<TData>,
  id: DashboardWidgetId,
  patch: Partial<DashboardWidget<TData>>,
): DashboardLayoutState<TData> {
  const nextState = {
    ...state,
    widgets: state.widgets.map((widget) =>
      widget.id === id
        ? normalizeWidget({
            ...widget,
            ...patch,
            id: widget.id,
            layout: patch.layout
              ? reconcileWidthLimitEdit(widget.layout, { ...patch.layout, id: widget.id }, state.columns)
              : widget.layout,
          }, state.columns)
        : widget,
    ),
  };

  return patch.layout ? withActiveColumnSnapshot(nextState) : nextState;
}

export function updateDashboardWidgetLayout<TData>(
  state: DashboardLayoutState<TData>,
  id: DashboardWidgetId,
  patch: Partial<Omit<DashboardWidgetLayout, "id">>,
): DashboardLayoutState<TData> {
  return withActiveColumnSnapshot({
    ...state,
    widgets: state.widgets.map((widget) =>
      widget.id === id
        ? {
            ...widget,
            layout: normalizeLayout(
              WIDTH_LIMIT_KEYS.every((key) => Object.hasOwn(patch, key))
                ? { ...widget.layout, ...patch, id: widget.id }
                : reconcileWidthLimitEdit(widget.layout, { ...widget.layout, ...patch, id: widget.id }, state.columns),
              state.columns,
            ),
          }
        : widget,
    ),
  });
}

export function removeDashboardWidget<TData>(
  state: DashboardLayoutState<TData>,
  id: DashboardWidgetId,
): DashboardLayoutState<TData> {
  const { [id]: _removed, ...previousLayouts } = state.previousLayouts;
  const layoutsByColumn = DASHBOARD_COLUMN_COUNTS.reduce<DashboardLayoutsByColumn>((next, columns) => {
    const snapshot = state.layoutsByColumn[columns];
    if (!snapshot) {
      return next;
    }

    const { [id]: _removedPrevious, ...cachedPreviousLayouts } = snapshot.previousLayouts;
    next[columns] = withAuthoredWidthLimits(
      {
        widgets: snapshot.widgets.filter((layout) => layout.id !== id),
        previousLayouts: cachedPreviousLayouts,
      },
      cachedAuthoredWidthLimitEntries(snapshot, columns, id),
    );
    return next;
  }, {});

  return {
    ...state,
    previousLayouts,
    widgets: state.widgets.filter((widget) => widget.id !== id),
    layoutsByColumn,
  };
}

export function clearDashboardWidgets<TData>(state: DashboardLayoutState<TData>): DashboardLayoutState<TData> {
  const layoutsByColumn = DASHBOARD_COLUMN_COUNTS.reduce<DashboardLayoutsByColumn>((next, columns) => {
    if (state.layoutsByColumn[columns]) {
      next[columns] = { widgets: [], previousLayouts: {} };
    }
    return next;
  }, {});

  return {
    ...state,
    previousLayouts: {},
    widgets: [],
    layoutsByColumn,
  };
}

/** @deprecated Use resizeDashboardWidget(state, id, { w, h }) for explicit dimensions. */
export function maximizeDashboardWidget<TData>(
  state: DashboardLayoutState<TData>,
  id: DashboardWidgetId,
): DashboardLayoutState<TData> {
  const widget = state.widgets.find((item) => item.id === id);
  if (!widget) {
    return state;
  }

  const previousLayouts = rememberPreviousLayout(state, widget);

  return withActiveColumnSnapshot({
    ...state,
    previousLayouts,
    widgets: state.widgets.map((item) =>
      item.id === id
        ? {
            ...item,
            maximized: true,
            minimized: false,
            layout: normalizeLayout({ ...item.layout, x: 0, y: 0, w: state.columns, h: Math.max(item.layout.h, 3) }, state.columns),
          }
        : item,
    ),
  });
}

/** @deprecated Use resizeDashboardWidget(state, id, { w, h }) for explicit dimensions. */
export function minimizeDashboardWidget<TData>(
  state: DashboardLayoutState<TData>,
  id: DashboardWidgetId,
): DashboardLayoutState<TData> {
  const widget = state.widgets.find((item) => item.id === id);
  if (!widget) {
    return state;
  }

  const previousLayouts = rememberPreviousLayout(state, widget);

  return withActiveColumnSnapshot({
    ...state,
    previousLayouts,
    widgets: state.widgets.map((item) =>
      item.id === id
        ? {
            ...item,
            maximized: false,
            minimized: true,
            layout: normalizeLayout({ ...item.layout, h: 1 }, state.columns),
          }
        : item,
    ),
  });
}

/** Resize in grid units. Restore retains the geometry before the first resize. */
export function resizeDashboardWidget<TData>(
  state: DashboardLayoutState<TData>,
  id: DashboardWidgetId,
  size: Pick<DashboardWidgetLayout, "w" | "h">,
): DashboardLayoutState<TData> {
  const widget = state.widgets.find(item => item.id === id);
  if (!widget || !Number.isFinite(size.w) || !Number.isFinite(size.h)) return state;
  const maxW = Math.max(1, Math.min(state.columns, widget.layout.maxW ?? state.columns));
  const minW = Math.min(maxW, Math.max(1, widget.layout.minW ?? 1));
  const minH = Math.max(1, widget.layout.minH ?? 1);
  const maxH = Math.max(minH, widget.layout.maxH ?? Infinity);
  const w = Math.min(maxW, Math.max(minW, Math.round(size.w)));
  const h = Math.min(maxH, Math.max(minH, Math.round(size.h)));
  if (w === widget.layout.w && h === widget.layout.h && !widget.maximized && !widget.minimized) return state;
  return withActiveColumnSnapshot({
    ...state,
    previousLayouts: rememberPreviousLayout(state, widget),
    widgets: state.widgets.map(item => item.id === id
      ? { ...item, maximized: false, minimized: false, layout: normalizeLayout({ ...item.layout, w, h }, state.columns) }
      : item),
  });
}

export function restoreDashboardWidget<TData>(
  state: DashboardLayoutState<TData>,
  id: DashboardWidgetId,
): DashboardLayoutState<TData> {
  const widget = state.widgets.find((item) => item.id === id);
  if (!widget) {
    return state;
  }

  const previous = Object.hasOwn(state.previousLayouts, id) ? state.previousLayouts[id] : undefined;
  const { [id]: _restored, ...previousLayouts } = state.previousLayouts;

  return withActiveColumnSnapshot({
    ...state,
    previousLayouts,
    widgets: state.widgets.map((widget) =>
      widget.id === id
        ? {
            ...widget,
            maximized: false,
            minimized: false,
            layout: previous ? normalizeLayout(previous, state.columns) : widget.layout,
          }
        : widget,
    ),
  });
}

export function setDashboardColumns<TData>(
  state: DashboardLayoutState<TData>,
  columns: number,
): DashboardLayoutState<TData> {
  const nextColumns = clampDashboardColumnCount(columns);
  if (nextColumns === state.columns) {
    return state;
  }

  const stateWithSourceSnapshot = withActiveColumnSnapshot(state);
  const targetSnapshot = stateWithSourceSnapshot.layoutsByColumn[nextColumns];
  // Cached geometry wins; cached width limits resolve to their authored values.
  const targetLayouts = new Map(
    targetSnapshot
      ? resolveCachedWidgetLayouts(targetSnapshot, nextColumns).map(({ layout }) => [layout.id, layout])
      : [],
  );
  const widgetIds = new Set(state.widgets.map((widget) => widget.id));
  const occupiedLayouts = (targetSnapshot?.widgets ?? [])
    .filter((layout) => widgetIds.has(layout.id))
    .map((layout) => normalizeColumnLayout(layout, nextColumns));
  const widgets = state.widgets.map((widget) => {
    const cachedLayout = targetLayouts.get(widget.id);
    const layout = cachedLayout
      ?? placeLayoutInFirstAvailableSpace(
          occupiedLayouts,
          fitAuthoredLayout(widget.layout, nextColumns),
          nextColumns,
        );
    if (!cachedLayout) {
      occupiedLayouts.push(layout);
    }
    return { ...widget, layout };
  });
  const previousLayouts = createColumnLayoutSnapshot(
    widgets,
    targetSnapshot?.previousLayouts ?? {},
    nextColumns,
  ).previousLayouts;

  return withActiveColumnSnapshot({
    ...stateWithSourceSnapshot,
    columns: nextColumns,
    widgets,
    previousLayouts,
  });
}

export function applyDashboardLayoutSnapshot<TData>(
  state: DashboardLayoutState<TData>,
  snapshot: DashboardLayoutSnapshot,
): DashboardLayoutState<TData> {
  const columns = clampDashboardColumnCount(snapshot.columns);
  const layouts = new Map(snapshot.widgets.map((layout) => [layout.id, layout]));
  const stateWithSourceSnapshot = columns === state.columns ? state : withActiveColumnSnapshot(state);
  const previousLayouts =
    columns === state.columns
      ? state.previousLayouts
      : (stateWithSourceSnapshot.layoutsByColumn[columns]?.previousLayouts ?? {});

  return withActiveColumnSnapshot({
    ...stateWithSourceSnapshot,
    columns,
    widgets: state.widgets.map((widget) => {
      const layout = layouts.get(widget.id);
      return {
        ...widget,
        layout: normalizeLayout(layout ? reconcileWidthLimitEdit(widget.layout, layout, columns) : widget.layout, columns),
      };
    }),
    previousLayouts,
  });
}

export function autoArrangeDashboardWidgets<TData>(state: DashboardLayoutState<TData>): DashboardLayoutState<TData> {
  let cursorX = 0;
  let cursorY = 0;
  let rowHeight = 0;

  return withActiveColumnSnapshot({
    ...state,
    widgets: state.widgets.map((widget) => {
      const width = Math.min(widget.layout.w, state.columns);
      if (cursorX > 0 && cursorX + width > state.columns) {
        cursorX = 0;
        cursorY += rowHeight;
        rowHeight = 0;
      }

      const layout = normalizeLayout(
        {
          ...widget.layout,
          x: cursorX,
          y: cursorY,
          w: width,
        },
        state.columns,
      );

      cursorX += width;
      rowHeight = Math.max(rowHeight, layout.h);

      return { ...widget, layout };
    }),
  });
}

export function fitDashboardWidgetsToColumns<TData>(state: DashboardLayoutState<TData>): DashboardLayoutState<TData> {
  const rows = new Map<number, DashboardWidget<TData>[]>();
  state.widgets.forEach((widget) => {
    const row = rows.get(widget.layout.y) ?? [];
    row.push(widget);
    rows.set(widget.layout.y, row);
  });

  const nextLayouts = new Map<DashboardWidgetId, DashboardWidgetLayout>();
  rows.forEach((rowWidgets) => {
    const sorted = [...rowWidgets].sort((a, b) => a.layout.x - b.layout.x || a.id.localeCompare(b.id));
    if (!hasEmptyColumnSpace(sorted, state.columns)) {
      sorted.forEach((widget) => {
        nextLayouts.set(widget.id, widget.layout);
      });
      return;
    }

    const baseWidth = sorted.length > 0 ? Math.floor(state.columns / sorted.length) : state.columns;
    let remainder = sorted.length > 0 ? state.columns % sorted.length : 0;
    let cursorX = 0;

    sorted.forEach((widget, index) => {
      const width = index === sorted.length - 1 ? state.columns - cursorX : baseWidth + (remainder > 0 ? 1 : 0);
      remainder = Math.max(0, remainder - 1);

      nextLayouts.set(widget.id, normalizeLayout({ ...widget.layout, x: cursorX, w: width }, state.columns));
      cursorX += width;
    });
  });

  return withActiveColumnSnapshot({
    ...state,
    widgets: state.widgets.map((widget) => ({
      ...widget,
      layout: nextLayouts.get(widget.id) ?? widget.layout,
    })),
  });
}

export function fitDashboardWidgetToColumns<TData>(
  state: DashboardLayoutState<TData>,
  id: DashboardWidgetId,
): DashboardLayoutState<TData> {
  const target = state.widgets.find((widget) => widget.id === id);
  if (!target) {
    return state;
  }

  const rowWidgets = state.widgets
    .filter((widget) => widget.layout.y === target.layout.y)
    .sort((a, b) => a.layout.x - b.layout.x || a.id.localeCompare(b.id));
  const totalWidth = rowWidgets.reduce((sum, widget) => sum + widget.layout.w, 0);
  const emptyWidth = state.columns - totalWidth;
  if (emptyWidth <= 0) {
    return state;
  }

  let cursorX = 0;
  const nextLayouts = new Map<DashboardWidgetId, DashboardWidgetLayout>();
  rowWidgets.forEach((widget) => {
    const width = widget.id === id ? Math.min(widget.layout.w + emptyWidth, widget.layout.maxW ?? state.columns) : widget.layout.w;
    nextLayouts.set(widget.id, normalizeLayout({ ...widget.layout, x: cursorX, w: width }, state.columns));
    cursorX += width;
  });

  return withActiveColumnSnapshot({
    ...state,
    widgets: state.widgets.map((widget) => ({
      ...widget,
      layout: nextLayouts.get(widget.id) ?? widget.layout,
    })),
  });
}

function hasEmptyColumnSpace<TData>(widgets: DashboardWidget<TData>[], columns: number): boolean {
  let cursorX = 0;

  for (const widget of widgets) {
    if (widget.layout.x > cursorX) {
      return true;
    }
    cursorX = Math.max(cursorX, widget.layout.x + widget.layout.w);
  }

  return cursorX < columns;
}

export function serializeDashboardLayout<TData>(state: DashboardLayoutState<TData>): DashboardLayoutSnapshot {
  return {
    columns: state.columns,
    widgets: state.widgets.map((widget) => ({ ...widget.layout })),
  };
}

export function serializeDashboardState<TData>(state: DashboardLayoutState<TData>): DashboardStateSnapshot<TData> {
  return {
    columns: state.columns,
    widgets: state.widgets.map((widget) => ({
      ...widget,
      layout: { ...widget.layout },
    })),
    previousLayouts: Object.fromEntries(
      Object.entries(state.previousLayouts)
        .filter((entry): entry is [DashboardWidgetId, DashboardWidgetLayout] => entry[1] !== undefined)
        .map(([id, layout]) => [id, { ...layout, id }]),
    ),
    layoutsByColumn: DASHBOARD_COLUMN_COUNTS.reduce<DashboardLayoutsByColumn>((layoutsByColumn, columns) => {
      const snapshot = state.layoutsByColumn[columns];
      if (!snapshot) {
        return layoutsByColumn;
      }

      layoutsByColumn[columns] = createColumnLayoutSnapshot(
        resolveCachedWidgetLayouts(snapshot, columns),
        snapshot.previousLayouts,
        columns,
      );
      return layoutsByColumn;
    }, {}),
  };
}

function createColumnLayoutSnapshot<TData>(
  widgets: DashboardWidget<TData>[],
  previousLayouts: DashboardLayoutState<TData>["previousLayouts"],
  columns: DashboardColumnCount,
): DashboardColumnLayoutSnapshot {
  const widgetIds = new Set(widgets.map((widget) => widget.id));
  const authoredWidthLimits: WidthLimitEntry[] = [];
  const layouts = widgets.map((widget) => {
    const layout = normalizeColumnLayout({ ...widget.layout, id: widget.id }, columns);
    const limits = clampedAuthoredWidthLimits(widget.layout, layout);
    if (limits) authoredWidthLimits.push([widget.id, limits]);
    return layout;
  });

  return withAuthoredWidthLimits({
    widgets: layouts,
    previousLayouts: Object.fromEntries(
      Object.entries(previousLayouts)
        .filter(
          (entry): entry is [DashboardWidgetId, DashboardWidgetLayout] =>
            entry[1] !== undefined && widgetIds.has(entry[0]) && entry[1].id === entry[0],
        )
        .map(([id, layout]) => [id, normalizeColumnLayout({ ...layout, id }, columns)]),
    ),
  }, authoredWidthLimits);
}

function normalizeLayoutsByColumn<TData>(
  snapshot: DashboardLayoutStateInput<TData>,
  widgets: DashboardWidget<TData>[],
  activePreviousLayouts: DashboardLayoutState<TData>["previousLayouts"],
  activeColumns: DashboardColumnCount,
): DashboardLayoutsByColumn {
  if (!("layoutsByColumn" in snapshot) || !snapshot.layoutsByColumn) {
    return {};
  }

  const widgetIds = new Set(widgets.map((widget) => widget.id));
  const layoutsByColumn: DashboardLayoutsByColumn = {};

  DASHBOARD_COLUMN_COUNTS.forEach((columns) => {
    const cachedSnapshot = snapshot.layoutsByColumn?.[columns];
    if (!cachedSnapshot || !Array.isArray(cachedSnapshot.widgets)) {
      return;
    }

    const cachedWidgets = resolveCachedWidgetLayouts(
      {
        widgets: cachedSnapshot.widgets.filter(
          (layout): layout is DashboardWidgetLayout => Boolean(layout) && widgetIds.has(layout.id),
        ),
        authoredWidthLimits: ownDataValue(cachedSnapshot, "authoredWidthLimits"),
      },
      columns,
    );
    const cachedPreviousLayouts = cachedSnapshot.previousLayouts ?? {};

    layoutsByColumn[columns] = createColumnLayoutSnapshot(cachedWidgets, cachedPreviousLayouts, columns);
  });

  layoutsByColumn[activeColumns] = createColumnLayoutSnapshot(widgets, activePreviousLayouts, activeColumns);
  return layoutsByColumn;
}

function withActiveColumnSnapshot<TData>(state: DashboardLayoutState<TData>): DashboardLayoutState<TData> {
  return {
    ...state,
    layoutsByColumn: {
      ...state.layoutsByColumn,
      [state.columns]: createColumnLayoutSnapshot(state.widgets, state.previousLayouts, state.columns),
    },
  };
}

function restorePreviousLayouts<TData>(
  snapshot: DashboardLayoutStateInput<TData>,
  widgets: DashboardWidget<TData>[],
  columns: number,
): Record<DashboardWidgetId, DashboardWidgetLayout | undefined> {
  if (!("previousLayouts" in snapshot) || !snapshot.previousLayouts) {
    return {};
  }

  const widgetIds = new Set(widgets.map((widget) => widget.id));

  return Object.fromEntries(
    Object.entries(snapshot.previousLayouts)
      .filter(([id, layout]) => widgetIds.has(id) && layout?.id === id)
      .map(([id, layout]) => [id, normalizeLayout({ ...layout, id }, columns)]),
  );
}

function isValidInsertionSnapshot<TData>(
  state: DashboardLayoutState<TData>,
  widgetId: DashboardWidgetId,
  targetLayout: DashboardWidgetLayout,
  targetSnapshot: DashboardLayoutSnapshot,
): boolean {
  if (
    targetLayout.id !== widgetId
    || targetSnapshot.columns !== state.columns
    || !isExactLayoutForColumns(targetLayout, state.columns)
  ) {
    return false;
  }

  const expectedIds = new Set([...state.widgets.map((widget) => widget.id), widgetId]);
  if (targetSnapshot.widgets.length !== expectedIds.size) {
    return false;
  }

  const snapshotById = new Map<DashboardWidgetId, DashboardWidgetLayout>();
  for (const layout of targetSnapshot.widgets) {
    if (
      !expectedIds.has(layout.id)
      || snapshotById.has(layout.id)
      || !isExactLayoutForColumns(layout, state.columns)
    ) {
      return false;
    }
    snapshotById.set(layout.id, layout);
  }

  const snapshotLayouts = [...snapshotById.values()];
  const overlaps = snapshotLayouts.some((layout, index) =>
    snapshotLayouts.slice(index + 1).some((candidate) => layoutsOverlap(layout, candidate)),
  );
  const insertedLayout = snapshotById.get(widgetId);
  return !overlaps
    && expectedIds.size === snapshotById.size
    && Boolean(insertedLayout && sameExactLayout(insertedLayout, targetLayout));
}

function isExactLayoutForColumns(layout: DashboardWidgetLayout, columns: DashboardColumnCount): boolean {
  const dimensions = [layout.x, layout.y, layout.w, layout.h];
  if (
    dimensions.some((value) => !Number.isFinite(value) || !Number.isInteger(value))
    || layout.x < 0
    || layout.y < 0
    || layout.w < 1
    || layout.h < 1
    || layout.x + layout.w > columns
  ) {
    return false;
  }

  const limits = [layout.minW, layout.minH, layout.maxW, layout.maxH];
  if (limits.some((value) => value !== undefined && (!Number.isFinite(value) || !Number.isInteger(value) || value < 1))) {
    return false;
  }
  if (
    (layout.minW !== undefined && layout.maxW !== undefined && layout.minW > layout.maxW)
    || (layout.minH !== undefined && layout.maxH !== undefined && layout.minH > layout.maxH)
  ) {
    return false;
  }

  return true;
}

function sameExactLayout(left: DashboardWidgetLayout, right: DashboardWidgetLayout): boolean {
  return (
    left.id === right.id
    && left.x === right.x
    && left.y === right.y
    && left.w === right.w
    && left.h === right.h
    && left.minW === right.minW
    && left.minH === right.minH
    && left.maxW === right.maxW
    && left.maxH === right.maxH
  );
}

function placeLayoutInFirstAvailableSpace(
  layouts: DashboardWidgetLayout[],
  layout: DashboardWidgetLayout,
  columns: DashboardColumnCount,
): DashboardWidgetLayout {
  const { w, h } = layout;

  // The earliest free row is zero or the bottom edge of an existing widget.
  // Enumerating those edges also bounds work when a widget is extremely tall.
  const rows = [...new Set([0, ...layouts.map((item) => item.y + item.h)])]
    .filter(Number.isFinite).sort((left, right) => left - right);
  for (const y of rows) {
    for (let x = 0; x <= columns - w; x += 1) {
      const candidate = { ...layout, x, y, w, h };
      const overlaps = layouts.some((item) => layoutsOverlap(candidate, item));
      if (!overlaps) {
        return candidate;
      }
    }
  }
  throw new RangeError("Dashboard layout exceeds the finite coordinate range.");
}

function layoutsOverlap(left: DashboardWidgetLayout, right: DashboardWidgetLayout): boolean {
  return left.x < right.x + right.w && left.x + left.w > right.x && left.y < right.y + right.h && left.y + left.h > right.y;
}

function normalizeWidget<TData>(widget: DashboardWidget<TData>, columns = 12): DashboardWidget<TData> {
  return {
    ...widget,
    layout: normalizeLayout({ ...widget.layout, id: widget.id }, columns),
  };
}

function normalizeLayout(layout: DashboardWidgetLayout, columns: number): DashboardWidgetLayout {
  if (![layout.x, layout.y, layout.w, layout.h].every(Number.isFinite)) {
    throw new RangeError("Dashboard layout coordinates and dimensions must be finite numbers.");
  }
  const w = Math.max(1, Math.min(Math.round(layout.w), columns));
  const x = Math.max(0, Math.min(Math.round(layout.x), columns - w));

  return {
    ...layout,
    x,
    y: Math.max(0, Math.round(layout.y)),
    w,
    h: Math.max(1, Math.round(layout.h)),
  };
}

function normalizeColumnLayout(layout: DashboardWidgetLayout, columns: DashboardColumnCount): DashboardWidgetLayout {
  const { minW: _minW, minH: _minH, maxW: _maxW, maxH: _maxH, ...normalized } = normalizeLayout(layout, columns);
  const minW = normalizeLayoutLimit(layout.minW, 1, columns);
  const minH = normalizeLayoutLimit(layout.minH, 1);
  const maxW = normalizeLayoutLimit(layout.maxW, minW ?? 1, columns);
  const maxH = normalizeLayoutLimit(layout.maxH, minH ?? 1);

  return {
    ...normalized,
    ...(minW === undefined ? {} : { minW }),
    ...(minH === undefined ? {} : { minH }),
    ...(maxW === undefined ? {} : { maxW }),
    ...(maxH === undefined ? {} : { maxH }),
  };
}

type WidthLimits = Pick<DashboardWidgetLayout, "minW" | "maxW">;
type WidthLimitEntry = [DashboardWidgetId, WidthLimits];
const WIDTH_LIMIT_KEYS = ["minW", "maxW"] as const;
const MAX_DASHBOARD_COLUMNS = DASHBOARD_COLUMN_COUNTS.length;

/** The `minW`/`maxW` pair a column count stores, matching normalizeColumnLayout. */
function effectiveWidthLimits(limits: WidthLimits, columns: number): WidthLimits {
  const minW = normalizeLayoutLimit(limits.minW, 1, columns);
  return { minW, maxW: normalizeLayoutLimit(limits.maxW, minW ?? 1, columns) };
}

/**
 * Internal (not part of the public `/core` facade): the layout with `minW`/`maxW`
 * as `columns` applies them. Returns the same layout when nothing is clamped.
 */
export function toColumnWidthLimitLayout(layout: DashboardWidgetLayout, columns: number): DashboardWidgetLayout {
  const effective = effectiveWidthLimits(layout, clampDashboardColumnCount(columns));
  if (Object.is(effective.minW, layout.minW) && Object.is(effective.maxW, layout.maxW)) return layout;
  const { minW: _minW, maxW: _maxW, ...rest } = layout;
  return {
    ...rest,
    ...(effective.minW === undefined ? {} : { minW: effective.minW }),
    ...(effective.maxW === undefined ? {} : { maxW: effective.maxW }),
  };
}

function isAuthoredWidthLimitValue(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= 1 && value <= MAX_DASHBOARD_COLUMNS;
}

/** Keys whose 12-column value differs from the stored value, as integers `1..12`. */
function clampedAuthoredWidthLimits(authored: WidthLimits, stored: WidthLimits): WidthLimits | undefined {
  const wide = effectiveWidthLimits(authored, MAX_DASHBOARD_COLUMNS);
  const limits: WidthLimits = {};
  let clamped = false;
  for (const key of WIDTH_LIMIT_KEYS) {
    const value = wide[key];
    if (value !== undefined && value !== stored[key]) {
      limits[key] = value;
      clamped = true;
    }
  }
  return clamped ? limits : undefined;
}

function withAuthoredWidthLimits(
  snapshot: Omit<DashboardColumnLayoutSnapshot, "authoredWidthLimits">,
  entries: WidthLimitEntry[],
): DashboardColumnLayoutSnapshot {
  // fromEntries defines own properties, so IDs such as "__proto__" stay data.
  return entries.length > 0 ? { ...snapshot, authoredWidthLimits: Object.fromEntries(entries) } : snapshot;
}

function appendColumnLayout(
  snapshot: DashboardColumnLayoutSnapshot,
  authored: DashboardWidgetLayout,
  layout: DashboardWidgetLayout,
  columns: DashboardColumnCount,
): DashboardColumnLayoutSnapshot {
  const entries = cachedAuthoredWidthLimitEntries(snapshot, columns, layout.id);
  const limits = clampedAuthoredWidthLimits(authored, layout);
  return withAuthoredWidthLimits(
    { widgets: [...snapshot.widgets, layout], previousLayouts: snapshot.previousLayouts },
    limits ? [...entries, [layout.id, limits]] : entries,
  );
}

/**
 * Validates one widget's metadata against its normalized stored layout. The
 * whole entry is discarded unless every present value is an integer `1..12`
 * for a stored key, and the resolved pair is ordered and clamps back to the
 * stored pair. Unknown keys are ignored.
 */
function readAuthoredWidthLimits(
  value: unknown,
  stored: WidthLimits,
  columns: DashboardColumnCount,
): WidthLimits | undefined {
  if (!value || typeof value !== "object" || Array.isArray(value)) return undefined;
  const limits: WidthLimits = {};
  let present = false;
  for (const key of WIDTH_LIMIT_KEYS) {
    const descriptor = Object.getOwnPropertyDescriptor(value, key);
    if (!descriptor) continue;
    // An accessor key is invalid metadata: discard the entry without calling it.
    const limit = "value" in descriptor ? descriptor.value : undefined;
    if (!isAuthoredWidthLimitValue(limit) || stored[key] === undefined) return undefined;
    limits[key] = limit;
    present = true;
  }
  if (!present) return undefined;
  const minW = limits.minW ?? stored.minW;
  const maxW = limits.maxW ?? stored.maxW;
  if (minW !== undefined && maxW !== undefined && minW > maxW) return undefined;
  const effective = effectiveWidthLimits({ minW, maxW }, columns);
  return effective.minW === stored.minW && effective.maxW === stored.maxW ? limits : undefined;
}

/** An own data property's value; accessors and missing or inherited keys are never read. */
function ownDataValue(target: object, key: PropertyKey): unknown {
  const descriptor = Object.getOwnPropertyDescriptor(target, key);
  return descriptor && "value" in descriptor ? descriptor.value : undefined;
}

/** A cache entry's own data metadata map; accessor, inherited and non-object fields are ignored without a call. */
function authoredWidthLimitsMap(snapshot: object): object | undefined {
  const map = ownDataValue(snapshot, "authoredWidthLimits");
  return map && typeof map === "object" && !Array.isArray(map) ? map : undefined;
}

/**
 * Validated, data-only metadata entries for the widgets a cache entry stores,
 * in cached order, checked against each cached layout's stored width limits at
 * `columns`. Invalid, accessor, inherited, non-enumerable and unknown-widget
 * entries are omitted, so a rebuild never promotes an entry the previous own
 * enumerable map iteration would not have copied.
 */
function cachedAuthoredWidthLimitEntries(
  snapshot: Pick<DashboardColumnLayoutSnapshot, "widgets">,
  columns: DashboardColumnCount,
  excludedId: DashboardWidgetId,
): WidthLimitEntry[] {
  const limitsById = authoredWidthLimitsMap(snapshot);
  if (!limitsById) return [];
  const entries: WidthLimitEntry[] = [];
  for (const cached of snapshot.widgets) {
    if (cached.id === excludedId) continue;
    const descriptor = Object.getOwnPropertyDescriptor(limitsById, cached.id);
    if (!descriptor?.enumerable || !("value" in descriptor)) continue;
    const limits = readAuthoredWidthLimits(
      descriptor.value,
      effectiveWidthLimits(cached, columns),
      columns,
    );
    if (limits) entries.push([cached.id, limits]);
  }
  return entries;
}

/** Cached layouts normalized for their column count, with valid authored width limits applied. */
function resolveCachedWidgetLayouts(
  snapshot: Pick<DashboardColumnLayoutSnapshot, "widgets"> & { authoredWidthLimits?: unknown },
  columns: DashboardColumnCount,
): Array<{ id: DashboardWidgetId; layout: DashboardWidgetLayout }> {
  const limitsById = authoredWidthLimitsMap(snapshot);
  return snapshot.widgets.map((cached) => {
    const stored = normalizeColumnLayout({ ...cached, id: cached.id }, columns);
    const limits = limitsById
      ? readAuthoredWidthLimits(ownDataValue(limitsById, cached.id), stored, columns)
      : undefined;
    return { id: cached.id, layout: limits ? { ...stored, ...limits } : stored };
  });
}

/** A widget entering a column without cached geometry keeps its authored width limits. */
function fitAuthoredLayout(layout: DashboardWidgetLayout, columns: DashboardColumnCount): DashboardWidgetLayout {
  const normalized = normalizeColumnLayout(layout, columns);
  const w = Math.min(normalized.maxW ?? columns, Math.max(normalized.minW ?? 1, normalized.w));
  const authored: WidthLimits = {};
  for (const key of WIDTH_LIMIT_KEYS) {
    if (layout[key] !== undefined) authored[key] = layout[key];
  }
  return { ...normalized, ...authored, w, x: Math.min(normalized.x, columns - w) };
}

/**
 * An explicit single `minW` or `maxW` edit that inverts the pair corrects the
 * inherited key only when its authored value differs from its effective value
 * at `columns`: a `maxW` edit uses min(effective minW, maxW) and a `minW` edit
 * uses max(effective maxW, minW). Other edits are adopted unchanged; a partial
 * patch that names both keys as own properties skips this correction.
 */
function reconcileWidthLimitEdit(
  current: DashboardWidgetLayout,
  next: DashboardWidgetLayout,
  columns: number,
): DashboardWidgetLayout {
  const changed = WIDTH_LIMIT_KEYS.filter((key) => !Object.is(next[key], current[key]));
  if (changed.length !== 1) return next;
  const key = changed[0]!;
  const inherited = key === "minW" ? "maxW" : "minW";
  const value = next[key];
  const inheritedValue = next[inherited];
  if (!isAuthoredWidthLimitValue(value) || inheritedValue === undefined) return next;
  const inverted = key === "maxW" ? inheritedValue > value : value > inheritedValue;
  if (!inverted) return next;
  const effective = effectiveWidthLimits(current, columns)[inherited];
  if (effective === undefined || effective === current[inherited]) return next;
  const corrected = { ...next };
  corrected[inherited] = key === "maxW" ? Math.min(effective, value) : Math.max(effective, value);
  return corrected;
}

function normalizeLayoutLimit(value: number | undefined, minimum: number, maximum?: number): number | undefined {
  if (value === undefined || !Number.isFinite(value)) {
    return undefined;
  }

  const rounded = Math.round(value);
  return maximum === undefined ? Math.max(minimum, rounded) : Math.max(minimum, Math.min(rounded, maximum));
}

function rememberPreviousLayout<TData>(
  state: DashboardLayoutState<TData>,
  widget: DashboardWidget<TData>,
): Record<DashboardWidgetId, DashboardWidgetLayout | undefined> {
  if (Object.hasOwn(state.previousLayouts, widget.id) && state.previousLayouts[widget.id]) {
    return state.previousLayouts;
  }

  return {
    ...state.previousLayouts,
    [widget.id]: { ...widget.layout },
  };
}
