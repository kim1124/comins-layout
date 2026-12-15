import { describe, expect, it, vi } from "vitest";
import { addDashboardWidget, createDashboardLayoutState, resizeDashboardWidget, restoreDashboardWidget, serializeDashboardState } from "../../src/core/layout-state";
import { createDashboardGridConnection } from "../../src/browser/grid-connection";
import { readDashboardLayoutSnapshot, toGridStackWidget, prepareBoundedDashboardWidgets, type DashboardGridAdapter } from "../../src/gridstack/adapter";
import { mapDashboardGridOptions } from "../../src/gridstack/option-mapper";
import type { GridStack } from "gridstack";

const layout = (id = "a") => ({ id, x: 0, y: 0, w: 2, h: 2 });
describe("0.3.1 stability", () => {
  it.each([NaN, Infinity, -Infinity])("rejects non-finite geometry %s before placement", value => {
    const state = createDashboardLayoutState({ columns: 12, widgets: [layout()] });
    const before = serializeDashboardState(state);
    for (const key of ["x", "y", "w", "h"]) {
      expect(() => createDashboardLayoutState({ columns: 12, widgets: [{ ...layout(), [key]: value }] })).toThrow(RangeError);
      expect(() => addDashboardWidget(state, { id: "b", layout: { ...layout("b"), [key]: value } })).toThrow(RangeError);
      expect(serializeDashboardState(state)).toEqual(before);
    }
  });
  it("keeps finite decimal normalization and finds gaps without scanning distant rows", () => {
    const state = createDashboardLayoutState({ columns: 12, widgets: [{ ...layout(), w: 12, h: 1e12 }] });
    const added = addDashboardWidget(state, { id: "b", layout: { ...layout("b"), w: 2.4, h: 1.7 } });
    expect(added.widgets[1]!.layout).toMatchObject({ x: 0, y: 1e12, w: 2, h: 2 });
  });
  it("rejects duplicate initial IDs without discarding input", () => {
    const widgets = [layout(), { ...layout(), x: 3 }];
    expect(() => createDashboardLayoutState({ columns: 12, widgets })).toThrow(/duplicate/i);
    expect(widgets).toHaveLength(2);
  });
  it.each(["constructor", "toString", "__proto__"])("restores and remembers own layouts for %s", id => {
    const state = createDashboardLayoutState({ columns: 12, widgets: [layout(id)] });
    expect(restoreDashboardWidget(state, id).widgets[0]!.layout).toEqual(layout(id));
    const resized = resizeDashboardWidget(state, id, { w: 4, h: 3 });
    expect(Object.hasOwn(resized.previousLayouts, id)).toBe(true);
    const restoredState = createDashboardLayoutState(serializeDashboardState(resized));
    expect(restoreDashboardWidget(restoredState, id).widgets[0]!.layout).toEqual(layout(id));
  });
  it("destroys only a stale synchronously disconnected creation", async () => {
    const stale = { destroy: vi.fn() } as unknown as DashboardGridAdapter;
    const fresh = { destroy: vi.fn() } as unknown as DashboardGridAdapter;
    let count = 0;
    const element = { isConnected: true } as HTMLElement;
    const options = { columns: 12 as const, widgets: [] };
    const connection = createDashboardGridConnection(async () => ({ createDashboardGridAdapter: <T,>() => {
      if (count++ === 0) {
        connection.disconnect();
        connection.connect(element, options);
        return stale as DashboardGridAdapter<T>;
      }
      return fresh as DashboardGridAdapter<T>;
    } }));
    connection.connect(element, options);
    await Promise.resolve();
    await Promise.resolve();
    expect(stale.destroy).toHaveBeenCalledTimes(1);
    expect(fresh.destroy).not.toHaveBeenCalled();
    expect(connection.getAdapter()).toBe(fresh);
    connection.disconnect();
  });
  it("saves visible one-column width without losing minW", () => {
    const grid = { save: () => [{ id: "a", minW: 3 }] } as unknown as GridStack;
    expect(readDashboardLayoutSnapshot(grid, 1).widgets[0]).toMatchObject({ w: 1, minW: 3 });
  });
  it("supplies a responsive maximum at every mapping", () => {
    expect(mapDashboardGridOptions({ responsive: { columnWidth: 200 } }).columnOpts?.columnMax).toBe(12);
  });
  it("does not forward engine-owned content or subgrid options from layout", () => {
    const widget = { id: "a", layout: { ...layout(), content: "replaced", subGridOpts: {}, noMove: true } };
    const mapped = toGridStackWidget(widget, {});
    expect(mapped).not.toHaveProperty("content");
    expect(mapped).not.toHaveProperty("subGridOpts");
    expect(mapped.noMove).toBe(false);
  });
});

// The planner uses only serializable input; no engine/DOM mutation is needed
// to decide whether a bounded transaction can be applied.
it("preflights bounded geometry without changing source widgets or locked positions", () => {
  const widgets = [
    { id: "a", layout: { id: "a", x: 0, y: 0, w: 5, h: 2 } },
    { id: "b", layout: { id: "b", x: 4, y: 0, w: 4, h: 1 } },
    { id: "c", layout: { id: "c", x: 8, y: 0, w: 4, h: 1 } },
  ];
  const before = JSON.stringify(widgets);
  const prepared = prepareBoundedDashboardWidgets(widgets, 12, 2)!;
  expect(prepared.map(widget => widget.id)).toEqual(["a", "b", "c"]);
  expect(prepared[0]!.layout).toMatchObject({ w: 5, h: 2 });
  expect(JSON.stringify(widgets)).toBe(before);
  expect(prepareBoundedDashboardWidgets(widgets.map(widget => ({ ...widget, locked: true })), 12, 2)).toBeUndefined();
  expect(prepareBoundedDashboardWidgets([{ id: "a", layout: { ...layout(), h: 3 } }], 12, 2)).toBeUndefined();
});

it.each([2, 3])("uses a separate wide-first fallback without losing input order or locked positions (height %i)", height => {
  const widgets = [
    { id: "a", layout: { id: "a", x: 1, y: 0, w: 1, h: height } },
    { id: "b", layout: { id: "b", x: 1, y: 0, w: 3, h: 2 } },
  ];
  const before = JSON.stringify(widgets);
  for (const input of [widgets, [...widgets].reverse()]) {
    const prepared = prepareBoundedDashboardWidgets(input, 4, height);
    expect(prepared?.map(widget => widget.id)).toEqual(input.map(widget => widget.id));
    expect(prepared?.find(widget => widget.id === "a")?.layout).toMatchObject({x:0,w:1,h:height});
    expect(prepared?.find(widget => widget.id === "b")?.layout).toMatchObject({x:1,w:3,h:2});
  }
  expect(JSON.stringify(widgets)).toBe(before);
  expect(prepareBoundedDashboardWidgets(widgets.map(widget => ({ ...widget, locked: widget.id === "a" })), 4, height)).toBeUndefined();
});

it("keeps the height-first tie break when a wide widget would split a tall region", () => {
  const widgets = [
    { id: "a", layout: { id: "a", x: 0, y: 0, w: 1, h: 1 } },
    { id: "b", layout: { id: "b", x: 0, y: 1, w: 1, h: 2 } },
    { id: "c", layout: { id: "c", x: 0, y: 1, w: 4, h: 1 } },
  ];
  expect(prepareBoundedDashboardWidgets(widgets, 4, 3)?.map(widget => widget.layout))
    .toMatchObject([{ x: 1, y: 1 }, { x: 0, y: 1 }, { x: 0, y: 0 }]);
});
