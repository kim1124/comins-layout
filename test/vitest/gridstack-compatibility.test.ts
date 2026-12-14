import { describe, expect, it, vi } from "vitest";
import { GridStack } from "gridstack";
import { mapDashboardGridOptions } from "../../src";
import {
  normalizeDashboardGridStackOptions,
  retainDashboardGridStackCompatibility,
} from "../../src/gridstack/legacy-compatibility";
import { createDashboardLayoutState, serializeDashboardState } from "../../src/core";
import type { DashboardLayoutSnapshot, DashboardStateSnapshotInput, DashboardWidget } from "../../src/core";
import legacy from "./fixtures/legacy-state-0.2.2.json";
import compactFixture from "./fixtures/gridstack14-compact.json";

function borrowedGrid() {
  const engine = new GridStack.Engine({ column: 12 });
  const grid: GridStack = Object.assign(Object.create(GridStack.prototype), {
    engine,
    opts: { column: 12, mode: "top" },
    el: { style: { direction: "" } },
    _triggerChangeEvent: vi.fn(),
  });
  return retainDashboardGridStackCompatibility(grid);
}

describe("GridStack 14 legacy compatibility", () => {
  it("preserves the public mapper output while normalizing a separate engine input", () => {
    const options = Object.freeze(mapDashboardGridOptions({ engineOptions: { float: true } }));
    const normalized = normalizeDashboardGridStackOptions(options);
    expect(options.float).toBe(true);
    expect(options).not.toHaveProperty("mode");
    expect(normalized).toMatchObject({ mode: "float", column: 12 });
    expect(normalized).not.toHaveProperty("float");
    expect(normalizeDashboardGridStackOptions({ float: false }).mode).toBe("top");
    expect(normalizeDashboardGridStackOptions({ float: true, mode: "top" }).mode).toBe("top");
  });

  it("retains legacy chaining and options without modifying the upstream prototype or caller input", () => {
    const grid = borrowedGrid();
    expect(grid.float(true).float(false)).toBe(grid);
    const options = Object.freeze({ float: true });
    expect(grid.updateOptions(options)).toBe(grid);
    expect(options).toEqual({ float: true });
    expect(grid.getFloat()).toBe(true);
    expect(grid.opts.float).toBe(true);
    grid.opts.float = false;
    expect(grid.getMode()).toBe("top");
    grid.engine.float = true;
    expect(grid.getFloat()).toBe(true);
    expect(Reflect.get(GridStack.prototype, "getFloat")).toBeUndefined();
    const setter = grid.float;
    expect(retainDashboardGridStackCompatibility(grid).float).toBe(setter);
  });

  it("keeps the old engine float query semantics during an open batch", () => {
    const grid = borrowedGrid();
    expect(grid.getFloat()).toBe(false);
    grid.batchUpdate();
    expect(grid.getFloat()).toBe(true);
    expect(grid.opts.float).toBe(false);
    grid.batchUpdate(false);
    expect(grid.getFloat()).toBe(false);
  });

  it("saves top/float grid JSON in the old schema without changing widget-only saves", () => {
    const grid = borrowedGrid();
    grid.engine.addNode({ id: "one", x: 0, y: 0, w: 2, h: 2 });
    const widgets = grid.save(false, false);
    const top = grid.save(false, true);
    expect(top).not.toHaveProperty("mode");
    expect(top).not.toHaveProperty("float");
    grid.float(true);
    const floating = grid.save(false, true);
    expect(floating).toMatchObject({ float: true, children: widgets });
    expect(floating).not.toHaveProperty("mode");
    expect(grid.save(false, false)).toEqual(widgets);
    expect(grid.opts.mode).toBe("float");
  });

  it("does not silently downgrade a native list/compact mode to a boolean", () => {
    const grid = borrowedGrid();
    grid.mode("list");
    expect(grid.save(false, true)).toMatchObject({ mode: "list" });
    expect(grid.save(false, true)).not.toHaveProperty("float");
  });

  it("retains IDs and locked geometry while using the new explicit compact packing", () => {
    const engine = new GridStack.Engine({ column: 12, mode: "top" });
    engine.nodes = compactFixture.input.map(node => engine.prepareNode({ ...node }));
    engine.compact("compact", true);
    const nodes = engine.nodes.map(({ id, x, y, w, h, locked }) => ({ id, x, y, w, h, ...(locked ? { locked } : {}) }))
      .sort((a, b) => a.id!.localeCompare(b.id!));
    expect({ row: engine.getRow(), nodes }).toEqual(compactFixture.expected);
    expect(nodes.map(node => node.id)).toEqual(compactFixture.input.map(node => node.id).sort());
  });
});

describe("frozen v0.2.2 state snapshots", () => {
  for (const fixture of legacy.cases) {
    it(`restores and reserializes ${fixture.name}`, () => {
      const input = structuredClone(fixture.snapshot) as DashboardStateSnapshotInput | DashboardLayoutSnapshot;
      const before = structuredClone(input);
      const state = createDashboardLayoutState(input);
      expect(JSON.parse(JSON.stringify(serializeDashboardState(state)))).toEqual(fixture.expected);
      expect(input).toEqual(before);
      const widgets: DashboardWidget[] = state.widgets;
      expect(widgets.map(widget => widget.id)).toEqual(fixture.expected.widgets.map(widget => widget.id));
    });
  }
});
