import type {
  GridStack, GridStackEngine, GridStackOptions, GridStackWidget,
  GridStackDroppedHandler, GridStackEventHandler, GridStackNodesHandler,
  GridStackElementHandler, GridStackEventHandlerCallback,
} from "gridstack";

/** GridStack 14 options plus the retained 13.x boolean bridge. */
export type DashboardGridStackOptions = GridStackOptions & { float?: boolean };

// 반환 인스턴스는 동일하다. 기존 margin(...).float(...) 같은 체인의 타입도 유지한다.
type DashboardGridStackChains = {
  [K in keyof GridStack as GridStack[K] extends (...args: never[]) => GridStack ? K : never]:
    GridStack[K] extends (...args: infer Args) => GridStack ? (...args: Args) => DashboardGridStack : never;
};

/** Borrowed GridStack 14 instance with package-owned legacy float aliases. */
export type DashboardGridStack = {
  opts: DashboardGridStackOptions;
  engine: GridStackEngine & { float: boolean };
  float(value: boolean): DashboardGridStack;
  getFloat(): boolean;
  updateOptions(options: DashboardGridStackOptions): DashboardGridStack;
  save(...args: Parameters<GridStack["save"]>): GridStackWidget[] | DashboardGridStackOptions;
  on(name: "dropped", callback: GridStackDroppedHandler): DashboardGridStack;
  on(name: "enable" | "disable", callback: GridStackEventHandler): DashboardGridStack;
  on(name: "change" | "added" | "removed" | "resizecontent", callback: GridStackNodesHandler): DashboardGridStack;
  on(name: "resizestart" | "resize" | "resizestop" | "dragstart" | "drag" | "dragstop", callback: GridStackElementHandler): DashboardGridStack;
  on(name: string, callback: GridStackEventHandlerCallback): DashboardGridStack;
} & Omit<DashboardGridStackChains, "updateOptions" | "save" | "on" | "makeSubGrid"> & GridStack;

const installed = new WeakSet<GridStack>();

/** Never let upstream's legacy migration delete fields on a consumer-owned object. */
export function normalizeDashboardGridStackOptions(options: DashboardGridStackOptions): GridStackOptions {
  const { float, ...normalized } = options;
  if (normalized.mode === undefined && float !== undefined) {
    normalized.mode = float ? "float" : "top";
  }
  return normalized;
}

function legacySavedOptions(options: GridStackOptions): DashboardGridStackOptions {
  const saved: DashboardGridStackOptions = { ...options };
  // top/float JSON은 13.x에서도 읽을 수 있게 기존 형식으로 저장한다.
  // 새 list/compact는 boolean으로 표현할 수 없으므로 mode를 보존한다.
  if (saved.mode === undefined || saved.mode === "top" || saved.mode === "float") {
    const floating = saved.mode === "float";
    delete saved.mode;
    if (floating) saved.float = true;
  }
  if (saved.subGridOpts) saved.subGridOpts = legacySavedOptions(saved.subGridOpts);
  if (saved.children) {
    saved.children = saved.children.map(widget => widget.subGridOpts
      ? { ...widget, subGridOpts: legacySavedOptions(widget.subGridOpts) }
      : widget);
  }
  return saved;
}

/** Install on this controlled instance only; never patch GridStack's prototype. */
export function retainDashboardGridStackCompatibility(grid: GridStack): DashboardGridStack {
  if (installed.has(grid)) return grid as DashboardGridStack;
  const updateOptions = grid.updateOptions.bind(grid);
  const save = grid.save.bind(grid);
  const compatible = grid as DashboardGridStack;

  Object.assign(compatible, {
    float(value: boolean) {
      grid.mode(value ? "float" : "top");
      return compatible;
    },
    getFloat: () => grid.getMode() === "float",
    updateOptions(options: DashboardGridStackOptions) {
      if (options !== grid.opts) updateOptions(normalizeDashboardGridStackOptions(options));
      return compatible;
    },
    save(...args: Parameters<GridStack["save"]>) {
      const saved = save(...args);
      return Array.isArray(saved) ? saved : legacySavedOptions(saved);
    },
  });
  // 열거에서 제외해 upstream save/옵션 migration과 충돌하지 않게 한다.
  Object.defineProperty(grid.opts, "float", {
    configurable: true,
    get: () => grid.opts.mode === "float",
    set: (value: boolean) => { compatible.float(value); },
  });
  Object.defineProperty(grid.engine, "float", {
    configurable: true,
    get: () => grid.engine.mode === "float",
    set: (value: boolean) => { grid.engine.mode = value ? "float" : "top"; },
  });
  installed.add(grid);
  return compatible;
}
