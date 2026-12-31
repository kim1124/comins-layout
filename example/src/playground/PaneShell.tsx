import { createContext, useContext, useEffect, useState, useSyncExternalStore, type ReactElement, type ReactNode, type RefObject } from "react";

/*
 * Comins Playground pane shell (local copy; no cross-repo runtime dependency).
 *
 * Wide-desktop docs layout with a left navigation pane and a right example pane.
 * Toggling or resizing writes data attributes and CSS variables on the shell root
 * directly, so panel content never re-renders or remounts. Only the small toggle
 * and separator controls subscribe to the pane state. CSS hides every control
 * below the wide breakpoint, where the existing stacked layout stays unchanged.
 */

export type PaneId = "nav" | "aside";

interface PaneState {
  readonly collapsed: boolean;
  /** Width chosen by the user; `null` keeps the responsive CSS default. */
  readonly width: number | null;
  /** Last measured or chosen width, reported through `aria-valuenow`. */
  readonly size: number;
}

export type PaneSnapshot = Readonly<Record<PaneId, PaneState>>;

export interface PaneShell {
  attach(root: HTMLElement): () => void;
  bounds(pane: PaneId): { min: number; max: number };
  getSnapshot(): PaneSnapshot;
  subscribe(listener: () => void): () => void;
}

const paneIds: readonly PaneId[] = ["nav", "aside"];
const limits: Readonly<Record<PaneId, { min: number; max: number }>> = {
  aside: { max: 1100, min: 360 },
  nav: { max: 420, min: 200 },
};
const centerMin = 420;
// The widest module shell uses 112px horizontal content padding + 32px gap;
// allow a further 16px for a scrollbar so the center remains readable.
const layoutReserve = 160;
const collapsedAsideRail = 44;
const keyStep = 16;
const largeKeyStep = 64;

export function createPaneShell(): PaneShell {
  let root: HTMLElement | null = null;
  let cancelDrag: (() => void) | null = null;
  let snapshot: PaneSnapshot = {
    aside: { collapsed: false, size: limits.aside.min, width: null },
    nav: { collapsed: false, size: limits.nav.min, width: null },
  };
  const listeners = new Set<() => void>();

  const paneElement = (pane: PaneId) => root?.querySelector<HTMLElement>(`[data-cx-pg-pane="${pane}"]`) ?? null;
  const measure = (pane: PaneId) => {
    const state = snapshot[pane];
    if (state.width !== null) return state.width;
    const element = paneElement(pane);
    const width = element ? Math.round(element.getBoundingClientRect().width) : 0;
    return width > 0 ? width : state.size;
  };
  const bounds = (pane: PaneId) => {
    const { max, min } = limits[pane];
    if (!root) return { max, min };
    const other: PaneId = pane === "nav" ? "aside" : "nav";
    const otherWidth = snapshot[other].collapsed ? (other === "aside" ? collapsedAsideRail : 0) : measure(other);
    return { max: Math.max(min, Math.min(max, root.clientWidth - otherWidth - centerMin - layoutReserve)), min };
  };
  const apply = () => {
    if (!root) return;
    for (const pane of paneIds) {
      const state = snapshot[pane];
      if (state.collapsed) root.setAttribute(`data-cx-pg-${pane}`, "collapsed");
      else root.removeAttribute(`data-cx-pg-${pane}`);
      if (state.width === null) root.style.removeProperty(`--cx-pg-${pane}-w`);
      else root.style.setProperty(`--cx-pg-${pane}-w`, `${state.width}px`);
    }
  };
  const update = (pane: PaneId, patch: Partial<PaneState>) => {
    const next = { ...snapshot[pane], ...patch };
    const current = snapshot[pane];
    if (next.collapsed === current.collapsed && next.width === current.width && next.size === current.size) return;
    snapshot = { ...snapshot, [pane]: next };
    apply();
    listeners.forEach(listener => listener());
  };
  const resizeTo = (pane: PaneId, width: number) => {
    const { max, min } = bounds(pane);
    const next = Math.round(Math.min(max, Math.max(min, width)));
    update(pane, { collapsed: false, size: next, width: next });
  };
  const toggle = (pane: PaneId) => {
    update(pane, { collapsed: !snapshot[pane].collapsed });
    remeasure();
  };
  const remeasure = () => {
    for (const pane of paneIds) {
      if (snapshot[pane].collapsed) continue;
      if (snapshot[pane].width !== null) resizeTo(pane, snapshot[pane].width ?? 0);
      else update(pane, { size: measure(pane) });
    }
  };

  const paneOf = (target: EventTarget | null, attribute: "data-cx-pg-toggle" | "data-cx-pg-resizer"): { control: HTMLElement; pane: PaneId } | null => {
    if (!root || !(target instanceof Element)) return null;
    const control = target.closest<HTMLElement>(`[${attribute}]`);
    const pane = control?.getAttribute(attribute);
    return control && root.contains(control) && (pane === "nav" || pane === "aside") ? { control, pane } : null;
  };

  const onClick = (event: MouseEvent) => {
    const match = paneOf(event.target, "data-cx-pg-toggle");
    if (match) toggle(match.pane);
  };
  const onKeyDown = (event: KeyboardEvent) => {
    const match = paneOf(event.target, "data-cx-pg-resizer");
    if (!match) return;
    const { pane } = match;
    const step = event.shiftKey ? largeKeyStep : keyStep;
    // The navigation separator sits on its right edge; the example separator on its left edge.
    const grow = pane === "nav" ? "ArrowRight" : "ArrowLeft";
    const shrink = pane === "nav" ? "ArrowLeft" : "ArrowRight";
    if (event.key === grow || event.key === shrink) resizeTo(pane, measure(pane) + (event.key === grow ? step : -step));
    else if (event.key === "Home") resizeTo(pane, bounds(pane).min);
    else if (event.key === "End") resizeTo(pane, bounds(pane).max);
    else if (event.key === "Enter") {
      toggle(pane);
      // A collapsed pane hides its separator; keep focus on the matching toggle.
      root?.querySelector<HTMLElement>(`[data-cx-pg-toggle="${pane}"]`)?.focus();
    } else return;
    event.preventDefault();
  };
  const onFocusIn = (event: FocusEvent) => {
    const match = paneOf(event.target, "data-cx-pg-resizer");
    if (match) update(match.pane, { size: measure(match.pane) });
  };
  const onPointerDown = (event: PointerEvent) => {
    const match = paneOf(event.target, "data-cx-pg-resizer");
    if (!match || event.button !== 0 || !root) return;
    cancelDrag?.();
    const { control, pane } = match;
    const shellRoot = root;
    const startX = event.clientX;
    const startWidth = measure(pane);
    const pointerId = event.pointerId;
    event.preventDefault();
    control.setPointerCapture(pointerId);
    control.classList.add("cx-pg-dragging");
    shellRoot.setAttribute("data-cx-pg-resizing", "");
    const onMove = (move: PointerEvent) => {
      if (move.pointerId !== pointerId) return;
      const delta = move.clientX - startX;
      resizeTo(pane, pane === "nav" ? startWidth + delta : startWidth - delta);
    };
    const onEnd = (end: PointerEvent) => {
      if (end.pointerId === pointerId) cleanup();
    };
    const cleanup = () => {
      if (cancelDrag !== cleanup) return;
      cancelDrag = null;
      control.removeEventListener("pointermove", onMove);
      control.removeEventListener("pointerup", onEnd);
      control.removeEventListener("pointercancel", onEnd);
      control.removeEventListener("lostpointercapture", onEnd);
      if (control.hasPointerCapture(pointerId)) control.releasePointerCapture(pointerId);
      control.classList.remove("cx-pg-dragging");
      shellRoot.removeAttribute("data-cx-pg-resizing");
    };
    cancelDrag = cleanup;
    control.addEventListener("pointermove", onMove);
    control.addEventListener("pointerup", onEnd);
    control.addEventListener("pointercancel", onEnd);
    control.addEventListener("lostpointercapture", onEnd);
  };

  return {
    attach(element) {
      root = element;
      apply();
      remeasure();
      element.addEventListener("click", onClick);
      element.addEventListener("keydown", onKeyDown);
      element.addEventListener("focusin", onFocusIn);
      element.addEventListener("pointerdown", onPointerDown);
      window.addEventListener("resize", remeasure);
      return () => {
        if (root === element) cancelDrag?.();
        element.removeEventListener("click", onClick);
        element.removeEventListener("keydown", onKeyDown);
        element.removeEventListener("focusin", onFocusIn);
        element.removeEventListener("pointerdown", onPointerDown);
        window.removeEventListener("resize", remeasure);
        element.removeAttribute("data-cx-pg-resizing");
        if (root === element) root = null;
      };
    },
    bounds,
    getSnapshot: () => snapshot,
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}

const PaneShellContext = createContext<PaneShell | null>(null);

/** Creates one pane controller for the shell root and attaches it after mount. */
export function usePaneShell(rootRef: RefObject<HTMLElement | null>): PaneShell {
  const [shell] = useState(createPaneShell);
  useEffect(() => {
    const element = rootRef.current;
    return element ? shell.attach(element) : undefined;
  }, [rootRef, shell]);
  return shell;
}

export function PaneShellProvider({ children, shell }: { children: ReactNode; shell: PaneShell }): ReactElement {
  return <PaneShellContext.Provider value={shell}>{children}</PaneShellContext.Provider>;
}

const emptySubscribe = () => () => undefined;
const fallbackSnapshot: PaneSnapshot = createPaneShell().getSnapshot();

function usePaneSnapshot(): { shell: PaneShell | null; snapshot: PaneSnapshot } {
  const shell = useContext(PaneShellContext);
  const snapshot = useSyncExternalStore(
    shell?.subscribe ?? emptySubscribe,
    shell?.getSnapshot ?? (() => fallbackSnapshot),
    shell?.getSnapshot ?? (() => fallbackSnapshot),
  );
  return { shell, snapshot };
}

export function PaneToggle({ className, controls, label, pane }: { className?: string; controls: string; label: string; pane: PaneId }): ReactElement {
  const { snapshot } = usePaneSnapshot();
  return (
    <button
      aria-controls={controls}
      aria-expanded={!snapshot[pane].collapsed}
      aria-label={label}
      className={`cx-pg-toggle cx-pg-toggle--${pane}${className ? ` ${className}` : ""}`}
      data-cx-pg-toggle={pane}
      title={label}
      type="button"
    >
      <svg aria-hidden="true" fill="none" focusable="false" height="16" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.8" viewBox="0 0 24 24" width="16">
        <rect height="16" rx="2.5" width="18" x="3" y="4" />
        {pane === "nav" ? <path d="M9 4v16" /> : <path d="M15 4v16" />}
      </svg>
    </button>
  );
}

export function PaneResizer({ controls, label, pane }: { controls: string; label: string; pane: PaneId }): ReactElement {
  const { shell, snapshot } = usePaneSnapshot();
  const { max, min } = shell?.bounds(pane) ?? limits[pane];
  return (
    <div
      aria-controls={controls}
      aria-label={label}
      aria-orientation="vertical"
      aria-valuemax={max}
      aria-valuemin={min}
      aria-valuenow={Math.min(max, Math.max(min, snapshot[pane].size))}
      className={`cx-pg-resizer cx-pg-resizer--${pane}`}
      data-cx-pg-resizer={pane}
      role="separator"
      tabIndex={0}
    />
  );
}
