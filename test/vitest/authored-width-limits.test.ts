import { describe, expect, it } from "vitest";
import {
  addDashboardWidget,
  applyDashboardLayoutSnapshot,
  clearDashboardWidgets,
  createDashboardLayoutState,
  insertDashboardWidgetAtLayout,
  maximizeDashboardWidget,
  removeDashboardWidget,
  restoreDashboardWidget,
  serializeDashboardLayout,
  serializeDashboardState,
  setDashboardColumns,
  updateDashboardWidget,
  updateDashboardWidgetLayout,
} from "../../src/core";
import type {
  DashboardColumnLayoutSnapshot,
  DashboardLayoutState,
  DashboardStateSnapshot,
  DashboardStateSnapshotInput,
  DashboardWidget,
  DashboardWidgetLayout,
} from "../../src/core";
import { createDashboardTransferSourceWidget } from "../../src/gridstack/adapter";
import {
  registerDashboardGridDragSource,
  resolveDashboardDropSource,
} from "../../src/gridstack/transfer-registry";

type State = DashboardLayoutState<unknown>;
type Snapshot = DashboardStateSnapshot<unknown>;

const authored = (): State => createDashboardLayoutState({
  columns: 12,
  widgets: [
    { id: "a", layout: { id: "a", x: 0, y: 0, w: 10, h: 2, minW: 10, maxW: 12 } },
    { id: "b", layout: { id: "b", x: 0, y: 2, w: 3, h: 2 } },
  ],
});

const json = (state: State): Snapshot => JSON.parse(JSON.stringify(serializeDashboardState(state)));
const restore = (state: State): State => createDashboardLayoutState(json(state));
const top = (state: State, id: string) => state.widgets.find((widget) => widget.id === id)!.layout;
const entry = (state: State, columns: number): DashboardColumnLayoutSnapshot =>
  (json(state).layoutsByColumn as Record<number, DashboardColumnLayoutSnapshot>)[columns]!;
const cached = (state: State, columns: number, id: string) =>
  entry(state, columns).widgets.find((layout) => layout.id === id);
const limits = (state: State, columns: number) => entry(state, columns).authoredWidthLimits;

/** serialize → JSON → create → serialize is a fixed point and the next step gives the same result. */
function expectStable(state: State, next?: (value: State) => State) {
  expect(json(restore(state))).toEqual(json(state));
  if (next) expect(json(next(restore(state)))).toEqual(json(next(state)));
}

function expectNoWidthLimitsOnB(state: State) {
  expect(top(state, "b")).not.toHaveProperty("minW");
  expect(top(state, "b")).not.toHaveProperty("maxW");
  for (const value of Object.values(json(state).layoutsByColumn)) {
    expect(value?.authoredWidthLimits ?? {}).not.toHaveProperty("b");
  }
}

describe("authored width limits across column changes", () => {
  it("S1: 12 -> 1 -> 6 -> 9 -> 12 keeps the authored 10/12 and only clamps cache entries", () => {
    const one = setDashboardColumns(authored(), 1);
    expect(top(one, "a")).toMatchObject({ w: 1, minW: 10, maxW: 12 });
    expect(cached(one, 1, "a")).toMatchObject({ w: 1, minW: 1, maxW: 1 });
    expect(limits(one, 1)).toEqual({ a: { minW: 10, maxW: 12 } });
    expectStable(one, (state) => setDashboardColumns(state, 6));

    const six = setDashboardColumns(one, 6);
    expect(top(six, "a")).toMatchObject({ w: 6, minW: 10, maxW: 12 });
    expect(cached(six, 6, "a")).toMatchObject({ w: 6, minW: 6, maxW: 6 });
    expect(limits(six, 6)).toEqual({ a: { minW: 10, maxW: 12 } });
    expectStable(six, (state) => setDashboardColumns(state, 9));

    const nine = setDashboardColumns(six, 9);
    expect(top(nine, "a")).toMatchObject({ w: 9, minW: 10, maxW: 12 });
    expect(cached(nine, 9, "a")).toMatchObject({ w: 9, minW: 9, maxW: 9 });
    expect(limits(nine, 9)).toEqual({ a: { minW: 10, maxW: 12 } });
    expectStable(nine, (state) => setDashboardColumns(state, 12));

    const twelve = setDashboardColumns(nine, 12);
    expect(top(twelve, "a")).toEqual({ id: "a", x: 0, y: 0, w: 10, h: 2, minW: 10, maxW: 12 });
    expect(limits(twelve, 12)).toBeUndefined();
    for (const columns of [1, 6, 9]) expect(entry(twelve, columns)).toEqual(entry(nine, columns));
    expectStable(twelve);
    [one, six, nine, twelve].forEach(expectNoWidthLimitsOnB);
  });

  for (const [api, edit] of [
    ["updateDashboardWidgetLayout", (state: State) => updateDashboardWidgetLayout(state, "a", { minW: 6, maxW: 6 })],
    ["updateDashboardWidget", (state: State) =>
      updateDashboardWidget(state, "a", { layout: { ...top(state, "a"), minW: 6, maxW: 6 } })],
  ] as const) {
    it(`S2: an explicit 6/6 through ${api} is kept for 6 and does not leak into 9`, () => {
      const six = setDashboardColumns(authored(), 6);
      expect(top(six, "a")).toMatchObject({ w: 6, minW: 10, maxW: 12 });
      expect(limits(six, 6)).toEqual({ a: { minW: 10, maxW: 12 } });

      const edited = edit(six);
      expect(top(edited, "a")).toMatchObject({ w: 6, minW: 6, maxW: 6 });
      expect(limits(edited, 6)).toBeUndefined();
      expect(json(edited)).not.toEqual(json(six));
      expectStable(edited, (state) => setDashboardColumns(state, 12));

      const twelve = setDashboardColumns(edited, 12);
      expect(top(twelve, "a")).toMatchObject({ w: 10, minW: 10, maxW: 12 });
      expectStable(twelve, (state) => setDashboardColumns(state, 6));

      const backToSix = setDashboardColumns(twelve, 6);
      expect(top(backToSix, "a")).toMatchObject({ w: 6, minW: 6, maxW: 6 });
      expect(limits(backToSix, 6)).toBeUndefined();
      expectStable(backToSix, (state) => setDashboardColumns(state, 9));

      const nine = setDashboardColumns(backToSix, 9);
      expect(top(nine, "a")).toMatchObject({ w: 6, minW: 6, maxW: 6 });
      expect(cached(nine, 9, "a")).toMatchObject({ w: 6, minW: 6, maxW: 6 });
      expect(limits(nine, 9)).toBeUndefined();
      [six, edited, twelve, backToSix, nine].forEach(expectNoWidthLimitsOnB);
    });
  }

  it("treats a full layout echo of the authored values as no change", () => {
    const six = setDashboardColumns(authored(), 6);
    expect(json(updateDashboardWidgetLayout(six, "a", { ...top(six, "a") }))).toEqual(json(six));
    expect(json(updateDashboardWidget(six, "a", { layout: { ...top(six, "a") } }))).toEqual(json(six));
  });

  it("keeps legacy snapshots without metadata as stored instead of inferring limits", () => {
    const legacy = createDashboardLayoutState({
      columns: 6,
      widgets: [{ id: "a", layout: { id: "a", x: 0, y: 0, w: 6, h: 2, minW: 6, maxW: 6 } }],
      layoutsByColumn: {
        12: { widgets: [{ id: "a", x: 0, y: 0, w: 10, h: 2, minW: 10, maxW: 12 }], previousLayouts: {} },
      },
    });
    expect(top(setDashboardColumns(legacy, 9), "a")).toMatchObject({ w: 6, minW: 6, maxW: 6 });

    const raw = createDashboardLayoutState({
      columns: 6,
      widgets: [{ id: "a", layout: { id: "a", x: 0, y: 0, w: 6, h: 2, minW: 10, maxW: 12 } }],
    });
    expect(top(setDashboardColumns(raw, 9), "a")).toMatchObject({ w: 9, minW: 10, maxW: 12 });
  });
});

describe("single width-limit edits", () => {
  const six = () => setDashboardColumns(authored(), 6);

  it("{ maxW: 6 } on authored 10/12 at 6 columns becomes 6/6 and stays 6/6 at 9", () => {
    for (const edited of [
      updateDashboardWidgetLayout(six(), "a", { maxW: 6 }),
      updateDashboardWidget(six(), "a", { layout: { ...top(six(), "a"), maxW: 6 } }),
      applyDashboardLayoutSnapshot(six(), {
        columns: 6,
        widgets: serializeDashboardLayout(six()).widgets.map((layout) => (layout.id === "a" ? { ...layout, maxW: 6 } : layout)),
      }),
    ]) {
      expect(top(edited, "a")).toMatchObject({ minW: 6, maxW: 6 });
      expect(limits(edited, 6)).toBeUndefined();
      expect(top(setDashboardColumns(edited, 9), "a")).toMatchObject({ minW: 6, maxW: 6 });
      expect(top(setDashboardColumns(setDashboardColumns(edited, 12), 6), "a")).toMatchObject({ minW: 6, maxW: 6 });
      expectStable(edited, (state) => setDashboardColumns(state, 9));
    }
  });

  it("{ minW: 3 } on authored 10/12 at 6 columns keeps the authored maxW 12", () => {
    const edited = updateDashboardWidgetLayout(six(), "a", { minW: 3 });
    expect(top(edited, "a")).toMatchObject({ minW: 3, maxW: 12 });
    expect(cached(edited, 6, "a")).toMatchObject({ minW: 3, maxW: 6 });
    expect(limits(edited, 6)).toEqual({ a: { maxW: 12 } });
    const nine = setDashboardColumns(edited, 9);
    expect(cached(nine, 9, "a")).toMatchObject({ minW: 3, maxW: 9 });
    expect(top(nine, "a")).toMatchObject({ minW: 3, maxW: 12 });
    expectStable(edited, (state) => setDashboardColumns(state, 9));
  });

  it("corrects the inherited key only when the result pair is inverted", () => {
    const at6 = (layout: Partial<DashboardWidgetLayout>) => createDashboardLayoutState({
      columns: 6,
      widgets: [{ id: "a", layout: { id: "a", x: 0, y: 0, w: 6, h: 2, ...layout } }],
    });
    // No inversion: keep the inherited authored value.
    expect(top(updateDashboardWidgetLayout(at6({ minW: 3, maxW: 12 }), "a", { minW: 4 }), "a"))
      .toMatchObject({ minW: 4, maxW: 12 });
    expect(top(updateDashboardWidgetLayout(at6({ minW: 4, maxW: 12 }), "a", { maxW: 6 }), "a"))
      .toMatchObject({ minW: 4, maxW: 6 });
    // max patch: inherited minW = min(effective minW, patch maxW).
    expect(top(updateDashboardWidgetLayout(at6({ minW: 10, maxW: 12 }), "a", { maxW: 4 }), "a"))
      .toMatchObject({ minW: 4, maxW: 4 });
    expect(top(updateDashboardWidgetLayout(at6({ minW: 10, maxW: 12 }), "a", { maxW: 8 }), "a"))
      .toMatchObject({ minW: 6, maxW: 8 });
    // min patch: inherited maxW = max(effective maxW, patch minW).
    expect(top(updateDashboardWidgetLayout(at6({ minW: 2, maxW: 8 }), "a", { minW: 10 }), "a"))
      .toMatchObject({ minW: 10, maxW: 10 });
    // One-sided authored limit: the pair check applies once both are defined.
    expect(top(updateDashboardWidgetLayout(at6({ minW: 10 }), "a", { maxW: 6 }), "a"))
      .toMatchObject({ minW: 6, maxW: 6 });
    expect(top(updateDashboardWidgetLayout(at6({ maxW: 12 }), "a", { minW: 3 }), "a"))
      .toEqual({ id: "a", x: 0, y: 0, w: 6, h: 2, minW: 3, maxW: 12 });
  });

  it("keeps today's raw values when the inherited key already equals its effective value or the edit is not a valid single key", () => {
    const at12 = createDashboardLayoutState({
      columns: 12,
      widgets: [{ id: "a", layout: { id: "a", x: 0, y: 0, w: 6, h: 2, minW: 4, maxW: 8 } }],
    });
    const inverted = updateDashboardWidgetLayout(at12, "a", { maxW: 2 });
    expect(top(inverted, "a")).toMatchObject({ minW: 4, maxW: 2 });
    expect(cached(inverted, 12, "a")).toMatchObject({ minW: 4, maxW: 4 });

    expect(top(updateDashboardWidgetLayout(six(), "a", { minW: 8, maxW: 6 }), "a")).toMatchObject({ minW: 8, maxW: 6 });
    expect(top(updateDashboardWidgetLayout(six(), "a", { maxW: 0 }), "a")).toMatchObject({ minW: 10, maxW: 0 });
    expect(top(updateDashboardWidgetLayout(six(), "a", { maxW: 1.5 }), "a")).toMatchObject({ minW: 10, maxW: 1.5 });
  });

  it("keeps a partial patch with both own keys raw even when only one value changes", () => {
    // maxW changes while minW echoes the authored 10.
    const maxChanged = updateDashboardWidgetLayout(six(), "a", { minW: 10, maxW: 6 });
    expect(top(maxChanged, "a")).toMatchObject({ minW: 10, maxW: 6 });
    expect(cached(maxChanged, 6, "a")).toMatchObject({ minW: 6, maxW: 6 });

    // Inverse: minW changes while maxW echoes the authored 8 above the column count.
    const state = createDashboardLayoutState({
      columns: 6,
      widgets: [{ id: "a", layout: { id: "a", x: 0, y: 0, w: 6, h: 2, minW: 2, maxW: 8 } }],
    });
    const minChanged = updateDashboardWidgetLayout(state, "a", { minW: 10, maxW: 8 });
    expect(top(minChanged, "a")).toMatchObject({ minW: 10, maxW: 8 });
    expect(cached(minChanged, 6, "a")).toMatchObject({ minW: 6, maxW: 6 });

    // The same values as a single own key still use the inherited-key correction.
    expect(top(updateDashboardWidgetLayout(six(), "a", { maxW: 6 }), "a")).toMatchObject({ minW: 6, maxW: 6 });
    expect(top(updateDashboardWidgetLayout(state, "a", { minW: 10 }), "a")).toMatchObject({ minW: 10, maxW: 10 });
  });
});

describe("public restore", () => {
  for (const current of [{ minW: 10, maxW: 12 }, { minW: 3, maxW: 12 }]) {
    it(`uses the previous 6/6 pair exactly when the current limits are ${current.minW}/${current.maxW}`, () => {
      const state = createDashboardLayoutState({
        columns: 6,
        widgets: [{ id: "a", layout: { id: "a", x: 0, y: 0, w: 6, h: 2, minW: 6, maxW: 6 } }],
      });
      const maximized = maximizeDashboardWidget(state, "a");
      const changed = updateDashboardWidgetLayout(maximized, "a", current);
      expect(top(changed, "a")).toMatchObject(current);
      const restored = restoreDashboardWidget(changed, "a");
      expect(top(restored, "a")).toMatchObject({ minW: 6, maxW: 6 });
      expect(limits(restored, 6)).toBeUndefined();
    });
  }
});

describe("authored width limit metadata validation", () => {
  const input = (
    authoredWidthLimits: unknown,
    stored: Partial<DashboardWidgetLayout> = { minW: 6, maxW: 6 },
  ): DashboardStateSnapshotInput => ({
    columns: 12,
    widgets: [
      { id: "a", layout: { id: "a", x: 0, y: 0, w: 6, h: 2, minW: 6, maxW: 6 } },
      { id: "b", layout: { id: "b", x: 6, y: 0, w: 3, h: 2 } },
    ],
    layoutsByColumn: {
      6: {
        widgets: [{ id: "a", x: 0, y: 0, w: 6, h: 2, ...stored }],
        previousLayouts: {},
        authoredWidthLimits,
      } as never,
    },
  });
  const atSix = (snapshot: DashboardStateSnapshotInput) =>
    top(setDashboardColumns(createDashboardLayoutState(snapshot), 6), "a");

  it("adopts a valid entry and drops unknown keys", () => {
    expect(atSix(input({ a: { minW: 10, maxW: 12 } }))).toMatchObject({ minW: 10, maxW: 12 });
    const state = createDashboardLayoutState(input({ a: { minW: 10, maxW: 12, extra: 1 }, ghost: { minW: 2 } }));
    expect(limits(state, 6)).toEqual({ a: { minW: 10, maxW: 12 } });
    expect(atSix(input({ a: { maxW: 12 } }, { minW: 3, maxW: 6 }))).toMatchObject({ minW: 3, maxW: 12 });
  });

  it("discards the whole widget entry when the resolved pair is inverted", () => {
    expect(atSix(input({ a: { minW: 10, maxW: 4 } }, { minW: 2, maxW: 6 }))).toMatchObject({ minW: 2, maxW: 6 });
  });

  for (const value of [0, -1, 1.5, Number.NaN, "10", 20, null]) {
    it(`discards the whole widget entry for an invalid value ${String(value)}`, () => {
      expect(atSix(input({ a: { minW: value, maxW: 12 } }))).toMatchObject({ minW: 6, maxW: 6 });
      expect(atSix(input({ a: { minW: 10, maxW: value } }))).toMatchObject({ minW: 6, maxW: 6 });
    });
  }

  it("discards entries without a stored key, unknown widgets, or mismatched effective values", () => {
    expect(atSix(input({ a: { maxW: 12 } }, { minW: 6 }))).toEqual({ id: "a", x: 0, y: 0, w: 6, h: 2, minW: 6 });
    expect(atSix(input({ a: { minW: 4 } }))).toMatchObject({ minW: 6, maxW: 6 });
    const missingFromEntry = createDashboardLayoutState(input({ b: { minW: 2 } }));
    expect(limits(missingFromEntry, 6)).toBeUndefined();
    expect(top(setDashboardColumns(missingFromEntry, 6), "b")).not.toHaveProperty("minW");
  });

  for (const map of ["x", 1, [], null, Object.create({ a: { minW: 10, maxW: 12 } })]) {
    it(`discards a non-own or non-object map ${JSON.stringify(map)}`, () => {
      expect(atSix(input(map))).toMatchObject({ minW: 6, maxW: 6 });
    });
  }

  it("discards a non-object widget entry", () => {
    expect(atSix(input({ a: 5 }))).toMatchObject({ minW: 6, maxW: 6 });
    expect(atSix(input({ a: [10, 12] }))).toMatchObject({ minW: 6, maxW: 6 });
  });

  it("discards accessor metadata at the field, widget ID, or limit key without calling it", () => {
    let calls = 0;
    const accessor = (target: object, key: string) => Object.defineProperty(target, key, {
      enumerable: true,
      configurable: true,
      get() {
        calls += 1;
        throw new Error("metadata getter");
      },
    });
    const field = input(undefined);
    accessor((field.layoutsByColumn as Record<number, object>)[6]!, "authoredWidthLimits");
    for (const snapshot of [
      field,
      input(accessor({}, "a")),
      input({ a: accessor({ maxW: 12 }, "minW") }),
      input({ a: accessor({ minW: 10 }, "maxW") }),
    ]) {
      expect(() => createDashboardLayoutState(snapshot)).not.toThrow();
      expect(limits(createDashboardLayoutState(snapshot), 6)).toBeUndefined();
      expect(atSix(snapshot)).toMatchObject({ w: 6, minW: 6, maxW: 6 });
    }
    expect(calls).toBe(0);
  });

  it("neither throws nor mutates deep-frozen input and state", () => {
    const deepFreeze = <T>(value: T): T => {
      if (value && typeof value === "object") {
        Object.values(value).forEach(deepFreeze);
        Object.freeze(value);
      }
      return value;
    };
    for (const meta of [{ a: { minW: 10, maxW: 12 } }, { a: { minW: "x" } }, "x"]) {
      const snapshot = input(meta);
      const before = structuredClone(snapshot);
      deepFreeze(snapshot);
      const state = deepFreeze(createDashboardLayoutState(snapshot));
      const stateBefore = structuredClone(state);
      expect(() => {
        const six = setDashboardColumns(state, 6);
        updateDashboardWidgetLayout(six, "a", { maxW: 6 });
        serializeDashboardState(setDashboardColumns(six, 9));
      }).not.toThrow();
      expect(snapshot).toEqual(before);
      expect(state).toEqual(stateBefore);
    }
  });
});

describe("authored width limit metadata on cache rebuilds", () => {
  const nineWithSixCache = () => setDashboardColumns(setDashboardColumns(authored(), 6), 9);

  it("add keeps existing metadata and creates it for inactive entries from the new widget", () => {
    const added = addDashboardWidget(nineWithSixCache(), {
      id: "c",
      layout: { id: "c", x: 0, y: 0, w: 8, h: 1, minW: 8 },
    });
    expect(limits(added, 6)).toEqual({ a: { minW: 10, maxW: 12 }, c: { minW: 8 } });
    expect(limits(added, 12)).toBeUndefined();
    expect(limits(added, 9)).toEqual({ a: { minW: 10, maxW: 12 } });
    expect(top(setDashboardColumns(added, 6), "c")).toMatchObject({ minW: 8 });
    expectStable(added, (state) => setDashboardColumns(state, 6));
  });

  it("insert creates inactive metadata from the target layout", () => {
    const state = nineWithSixCache();
    const targetLayout = { id: "c", x: 0, y: 4, w: 8, h: 1, minW: 8, maxW: 12 };
    const result = insertDashboardWidgetAtLayout(state, { id: "c", layout: targetLayout }, targetLayout, {
      columns: 9,
      widgets: [...serializeDashboardLayout(state).widgets, targetLayout],
    });
    expect(result.accepted).toBe(true);
    expect(limits(result.state, 6)).toEqual({ a: { minW: 10, maxW: 12 }, c: { minW: 8, maxW: 12 } });
    expect(limits(result.state, 9)).toEqual({ a: { minW: 10, maxW: 12 }, c: { maxW: 12 } });
    expect(top(setDashboardColumns(result.state, 6), "c")).toMatchObject({ minW: 8, maxW: 12 });
  });

  it("remove deletes the widget metadata and clear deletes all metadata", () => {
    const removed = removeDashboardWidget(nineWithSixCache(), "a");
    expect(limits(removed, 6)).toBeUndefined();
    expect(limits(removed, 9)).toBeUndefined();
    const cleared = clearDashboardWidgets(nineWithSixCache());
    for (const columns of [6, 9, 12]) expect(limits(cleared, columns)).toBeUndefined();
  });

  it("does not add metadata when no width limit is clamped", () => {
    const plain = createDashboardLayoutState({
      columns: 12,
      widgets: [{ id: "b", layout: { id: "b", x: 0, y: 0, w: 3, h: 2, minW: 2, maxW: 4 } }],
    });
    const cycled = setDashboardColumns(setDashboardColumns(plain, 6), 12);
    for (const value of Object.values(json(cycled).layoutsByColumn)) expect(value).not.toHaveProperty("authoredWidthLimits");
  });

  it("keeps 100 widgets x 12 column cycles linear in work", () => {
    let state = createDashboardLayoutState({
      columns: 12,
      widgets: Array.from({ length: 100 }, (_, index): DashboardWidget => ({
        id: `w${index}`,
        layout: { id: `w${index}`, x: (index % 3) * 4, y: Math.floor(index / 3) * 2, w: 4, h: 2, minW: 4, maxW: 12 },
      })),
    });
    const started = performance.now();
    for (let round = 0; round < 2; round += 1) {
      for (const columns of [11, 10, 9, 8, 7, 6, 5, 4, 3, 2, 1, 12]) state = setDashboardColumns(state, columns);
    }
    expect(performance.now() - started).toBeLessThan(5_000);
    expect(top(state, "w99")).toMatchObject({ minW: 4, maxW: 12 });
    expect(limits(state, 1)?.w0).toEqual({ minW: 4, maxW: 12 });
  });
});

describe("authored width limit metadata on returned runtime state", () => {
  const validC = { minW: 8, maxW: 12 };
  const base = () => setDashboardColumns(setDashboardColumns(createDashboardLayoutState({
    columns: 12,
    widgets: [
      { id: "a", layout: { id: "a", x: 0, y: 0, w: 10, h: 2, minW: 10, maxW: 12 } },
      { id: "b", layout: { id: "b", x: 0, y: 2, w: 3, h: 2 } },
      { id: "c", layout: { id: "c", x: 0, y: 4, w: 8, h: 2, minW: 8, maxW: 12 } },
    ],
  }), 6), 9);
  /** The own data value at a key; accessors are never invoked. */
  const own = (target: unknown, key: string): unknown => {
    const descriptor = target && typeof target === "object" ? Object.getOwnPropertyDescriptor(target, key) : undefined;
    return descriptor && "value" in descriptor ? descriptor.value : undefined;
  };
  const rawLimits = (state: State, columns: number) => own(own(state.layoutsByColumn, String(columns)), "authoredWidthLimits");

  let calls = 0;
  const accessor = <T extends object>(target: T, key: string): T => Object.defineProperty(target, key, {
    enumerable: true,
    configurable: true,
    get() {
      calls += 1;
      throw new Error("runtime metadata getter");
    },
  });
  /** The base state with its inactive 6-column entry rebuilt around `meta`. */
  const withSixMeta = (meta: (entry: DashboardColumnLayoutSnapshot) => DashboardColumnLayoutSnapshot): State => {
    const state = base();
    const six = state.layoutsByColumn[6]!;
    const entry = meta({ widgets: six.widgets, previousLayouts: six.previousLayouts });
    return { ...state, layoutsByColumn: { ...state.layoutsByColumn, 6: entry } };
  };
  const withMap = (map: object) => withSixMeta((entry) => ({ ...entry, authoredWidthLimits: map as never }));
  const cases = [
    ["the field", () => withSixMeta((entry) => accessor(entry, "authoredWidthLimits")), () => withSixMeta((entry) => entry)],
    ["a widget ID", () => withMap(accessor({ c: { ...validC } }, "a")), () => withMap({ c: { ...validC } })],
    ["a minW key", () => withMap({ a: accessor({ maxW: 12 }, "minW"), c: { ...validC } }), () => withMap({ c: { ...validC } })],
    ["a maxW key", () => withMap({ a: accessor({ minW: 10 }, "maxW"), c: { ...validC } }), () => withMap({ c: { ...validC } })],
  ] as const;
  const target = { id: "d", x: 0, y: 10, w: 2, h: 1 };
  const operations = [
    ["serializeDashboardState", (state: State) => createDashboardLayoutState(serializeDashboardState(state))],
    ["setDashboardColumns", (state: State) => setDashboardColumns(state, 6)],
    ["removeDashboardWidget", (state: State) => removeDashboardWidget(state, "b")],
    ["addDashboardWidget", (state: State) => addDashboardWidget(state, { id: "d", layout: { ...target } })],
    ["insertDashboardWidgetAtLayout", (state: State) => {
      const result = insertDashboardWidgetAtLayout(state, { id: "d", layout: { ...target } }, { ...target }, {
        columns: 9,
        widgets: [...serializeDashboardLayout(state).widgets, { ...target }],
      });
      expect(result.accepted).toBe(true);
      return result.state;
    }],
  ] as const;

  it("the valid cache keeps a and c metadata for 6 columns", () => {
    expect(limits(base(), 6)).toEqual({ a: { minW: 10, maxW: 12 }, c: validC });
  });

  for (const [name, operation] of operations) {
    for (const [where, tampered, clean] of cases) {
      it(`${name} ignores accessor metadata at ${where} without calling it and keeps valid siblings`, () => {
        calls = 0;
        const result = operation(tampered());
        const expected = operation(clean());
        expect(calls).toBe(0);

        const sixLimits = rawLimits(result, 6);
        const expectedSix = where === "the field" ? undefined : { c: validC };
        if (name === "setDashboardColumns") {
          // 6 is active: metadata is rebuilt from the resolved top-level layouts.
          expect(top(result, "a")).toMatchObject({ w: 6, minW: 6, maxW: 6 });
          expect(top(result, "c")).toMatchObject(where === "the field" ? { minW: 6, maxW: 6 } : validC);
        } else {
          expect(sixLimits).toEqual(expectedSix);
        }
        expect(own(sixLimits, "a")).toBeUndefined();
        expect(json(result)).toEqual(json(expected));
        expect(calls).toBe(0);

        // narrow → wide → narrow keeps the valid sibling's authored pair.
        const wide = setDashboardColumns(setDashboardColumns(result, 6), 12);
        expect(json(wide)).toEqual(json(setDashboardColumns(setDashboardColumns(expected, 6), 12)));
        if (where !== "the field") expect(top(wide, "c")).toMatchObject({ w: 8, ...validC });
        expect(top(setDashboardColumns(wide, 6), "c")).toMatchObject(where === "the field" ? { w: 6 } : validC);
        expect(calls).toBe(0);
      });
    }
  }

  it("a legacy 6-column entry without the field behaves like an ignored accessor field", () => {
    calls = 0;
    const legacy = withSixMeta((entry) => entry);
    expect(Object.hasOwn(legacy.layoutsByColumn[6]!, "authoredWidthLimits")).toBe(false);
    for (const [, operation] of operations) {
      expect(json(operation(withSixMeta((entry) => accessor(entry, "authoredWidthLimits"))))).toEqual(json(operation(legacy)));
    }
    expect(calls).toBe(0);
  });

  it("keeps valid plain metadata, including special widget IDs, through remove and add", () => {
    const valid = withMap(Object.fromEntries([["a", { minW: 10, maxW: 12 }], ["c", { ...validC }]]));
    expect(rawLimits(removeDashboardWidget(valid, "b"), 6)).toEqual({ a: { minW: 10, maxW: 12 }, c: validC });
    expect(rawLimits(removeDashboardWidget(valid, "a"), 6)).toEqual({ c: validC });
    expect(rawLimits(addDashboardWidget(valid, { id: "d", layout: { ...target } }), 6))
      .toEqual({ a: { minW: 10, maxW: 12 }, c: validC });

    const special = createDashboardLayoutState({
      columns: 12,
      widgets: [{ id: "__proto__", layout: { id: "__proto__", x: 0, y: 0, w: 10, h: 2, minW: 10, maxW: 12 } }],
    });
    const cached = setDashboardColumns(setDashboardColumns(special, 6), 12);
    const added = addDashboardWidget(cached, { id: "d", layout: { ...target } });
    expect(Object.hasOwn(rawLimits(added, 6) as object, "__proto__")).toBe(true);
    expect(own(rawLimits(added, 6), "__proto__")).toEqual({ minW: 10, maxW: 12 });
    expect(top(setDashboardColumns(removeDashboardWidget(added, "d"), 6), "__proto__")).toMatchObject({ minW: 10, maxW: 12 });
  });

  it("does not promote non-enumerable widget metadata through remove (exact regression)", () => {
    const seed = setDashboardColumns(setDashboardColumns(createDashboardLayoutState({
      columns: 12,
      widgets: [
        { id: "a", layout: { id: "a", x: 0, y: 0, w: 10, h: 2, minW: 10, maxW: 12 } },
        { id: "b", layout: { id: "b", x: 0, y: 2, w: 1, h: 2 } },
      ],
    }), 6), 12);
    const map = seed.layoutsByColumn[6]!.authoredWidthLimits!;
    Object.defineProperty(map, "a", { enumerable: false });
    const next = removeDashboardWidget(seed, "b");
    expect(own(rawLimits(next, 6), "a")).toBeUndefined();
    expect(setDashboardColumns(next, 6).widgets[0]?.layout).toMatchObject({ w: 6, minW: 6, maxW: 6 });
  });

  const rebuildOperations = operations.filter(([name]) => name !== "serializeDashboardState" && name !== "setDashboardColumns");
  const nonEnumerableDescriptors: Array<[string, PropertyDescriptor]> = [
    ["data", { value: { minW: 10, maxW: 12 }, writable: true }],
    ["accessor", { get() { calls += 1; throw new Error("non-enumerable metadata getter"); } }],
  ];
  for (const [name, operation] of rebuildOperations) {
    for (const [kind, descriptor] of nonEnumerableDescriptors) {
      it(`${name} omits a non-enumerable ${kind} widget ID without calling it and keeps valid siblings`, () => {
        calls = 0;
        const map = Object.defineProperty({ c: { ...validC } }, "a", { ...descriptor, enumerable: false, configurable: true });
        const result = operation(withMap(map));
        const expected = operation(withMap({ c: { ...validC } }));
        expect(calls).toBe(0);

        const sixLimits = rawLimits(result, 6);
        expect(sixLimits).toEqual({ c: validC });
        expect(Object.getOwnPropertyDescriptor(sixLimits, "a")).toBeUndefined();
        expect(json(result)).toEqual(json(expected));

        // The later 6-column row width stays at the stored 6/6 instead of the authored 10/12.
        const six = setDashboardColumns(result, 6);
        expect(top(six, "a")).toMatchObject({ w: 6, minW: 6, maxW: 6 });
        expect(top(six, "c")).toMatchObject(validC);
        expect(calls).toBe(0);
      });
    }
  }
});

describe("grid transfer eligibility with authored limits above the column count", () => {
  const widget: DashboardWidget = { id: "a", layout: { id: "a", x: 0, y: 0, w: 6, h: 2, minW: 10, maxW: 12 } };
  const resolve = (source: DashboardWidget) => {
    const element = {} as HTMLElement;
    const dispose = registerDashboardGridDragSource(element, {
      gridId: "source",
      widget: source,
      mode: "move",
      restoreSource: () => undefined,
    });
    const resolved = resolveDashboardDropSource(element, "target");
    dispose();
    return resolved;
  };

  it("registers the effective layout so the widget stays transferable", () => {
    expect(resolve(widget)).toBeUndefined();
    const effective = createDashboardTransferSourceWidget(widget, 6);
    expect(effective.layout).toEqual({ id: "a", x: 0, y: 0, w: 6, h: 2, minW: 6, maxW: 6 });
    expect(resolve(effective)?.candidate.widget.layout).toMatchObject({ minW: 6, maxW: 6 });
    expect(widget.layout).toMatchObject({ minW: 10, maxW: 12 });
  });

  it("keeps the widget unchanged when authored and effective limits match", () => {
    const same: DashboardWidget = { id: "b", layout: { id: "b", x: 0, y: 0, w: 4, h: 2, minW: 2, maxW: 6 } };
    expect(createDashboardTransferSourceWidget(same, 6)).toBe(same);
  });
});
