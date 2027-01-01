# Persistence

Use `serializeState` for durable application storage. It includes the active widgets, maximize/minimize restore geometry, and layouts cached for every visited column count. Use `serializeLayout` only when you need the active columns and geometry.

```tsx
const STORAGE_KEY = "dashboard:v1";

function saveDashboard() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(dashboard.commands.serializeState()));
}

function restoreDashboard() {
  const value = localStorage.getItem(STORAGE_KEY);
  if (value) dashboard.commands.restoreLayout(JSON.parse(value));
}

function resetDashboard() {
  dashboard.commands.resetLayout();
}
```

`serializeLayout` returns a `DashboardLayoutSnapshot`: `{ columns, widgets }`, where widgets are geometry only. `serializeState` returns a `DashboardStateSnapshot<TData>` with top-level `widgets`, `previousLayouts`, and `layoutsByColumn`.

`restoreLayout` accepts `DashboardStateSnapshotInput<TData>`. For compatibility, `previousLayouts` and `layoutsByColumn` may be omitted. If an active cached entry conflicts with the top-level state, the top-level `widgets` and `previousLayouts` are authoritative. `resetLayout(snapshot)` uses the same validation and replacement path; without an argument it returns to hook initialization.

The pure helper `serializeDashboardState` is available when state is managed outside React. `applyLayoutSnapshot` should be used for engine geometry commits, not as a replacement for full-state restoration.

Storage, schema migration, encryption, authentication, and server synchronization are consumer responsibilities. Parse and validate untrusted persisted JSON before passing it to application state.

Playground: `/examples/layout/persistence`. Its Save button keeps a snapshot only in page-local memory; leaving or reloading the page discards it. Applications must implement durable storage, as in the example above.

Keep `onLayoutCommit={dashboard.commands.applyLayoutSnapshot}` connected before saving. The adapter commits final packing and content-sizing corrections to React, so the saved state matches the visible layout after removal, arrange, or Float changes. If a consumer opens an engine batch, controlled synchronization waits until that batch closes.

## Per-column cache and legacy input

`DashboardColumnLayoutSnapshot` stores one column count's widget geometry and its maximize/minimize `previousLayouts`. `DashboardLayoutsByColumn` is the partial `1..12` map of those snapshots. `DashboardStateSnapshot<TData>` always writes `layoutsByColumn: DashboardLayoutsByColumn`; `DashboardStateSnapshotInput<TData>` accepts the same optional `layoutsByColumn` member so legacy input remains valid.

Cached entries store `minW`/`maxW` clamped to their column count. When that clamps a widget's authored value, the entry also writes the optional `authoredWidthLimits` map, for example `{ "a": { "minW": 10, "maxW": 12 } }`, holding the authored integers `1..12`. Returning to that column count restores the authored values to `widget.layout`. Restore discards an invalid map entry for that widget and keeps the stored clamped values. Snapshots without the field restore as before. If you validate snapshots with a strict schema that rejects unknown keys, allow this field.

Column changes retain each visited column's geometry. CRUD removes or adds the same widget identity across cached layouts, layout-only commands update only the active cache entry, and maximize/minimize/restore preserve the active cache's restore geometry.

`serializeLayout()` is the active columns' layout-only snapshot. `serializeState()` is the complete state snapshot.

In React, perform each column change (`12 -> 6 -> 12`) and save in separate events. `setColumns` schedules a render, so calling `serializeState()` immediately in the same handler reads the previous state. Put these buttons in the component with the save and restore functions above. Start at 12 columns, switch to 6, then switch back once the 6-column layout appears. Save after the 12-column layout appears. Restoring later retains both layouts.

```tsx
<div>
  <button type="button" onClick={() => dashboard.commands.setColumns(6)}>6 columns</button>
  <button type="button" onClick={() => dashboard.commands.setColumns(12)}>12 columns</button>
  <button type="button" onClick={saveDashboard}>Save layout</button>
  <button type="button" onClick={restoreDashboard}>Restore saved</button>
</div>
```

Since 0.3.1, duplicate widget IDs or non-finite positions and dimensions (`x`, `y`, `w`, `h`) raise `RangeError` during state creation. The example above assumes valid data saved by the app. For external snapshots, validate the schema first. You can then run `createDashboardLayoutState(snapshot)` from `comins-grid-layout/core` synchronously before requesting a React restore.

Legacy snapshots can omit `layoutsByColumn` (and the older `previousLayouts`) and still restore the active state:

```ts
const legacySnapshot = {
  columns: 6,
  widgets: [{ id: "sales", layout: { id: "sales", x: 0, y: 0, w: 3, h: 2 } }],
};

dashboard.commands.restoreLayout(legacySnapshot);
```
