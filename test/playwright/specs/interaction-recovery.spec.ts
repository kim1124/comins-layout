import { expect, test, type Page } from "@playwright/test";

const sourceUrl = `/@fs${process.cwd()}/src`;
type Layout = { id: string; x: number; y: number; w: number; h: number };
type Probe = {
  element: HTMLElement;
  item: HTMLElement;
  commits: number;
  drops: number;
  adapter: { grid: { engine: { nodes: Layout[] }; update: (item: Element, layout: Partial<Layout>) => void }; destroy: () => void };
};
declare global { interface Window { probes: Record<string, Probe> } }

/** Two real adapters side by side, so a growing source cannot push the target away. */
async function mountGrids(page: Page, float: boolean, targetSize = { w: 2, h: 1 }) {
  await page.goto("/browser-probe.html");
  await page.evaluate(async ({ url, float, targetSize }) => {
    const { createDashboardGridAdapter } = await import(/* @vite-ignore */ `${url}/gridstack/adapter.ts`);
    window.probes = {};
    for (const [index, name] of ["a", "b"].entries()) {
      const element = document.createElement("section");
      element.id = name;
      element.className = "grid-stack comins-grid-layout";
      element.style.cssText = `position:absolute;top:120px;left:${10 + index * 330}px;width:300px;min-height:300px`;
      const layout = { id: `${name}1`, x: 0, y: 0, ...(name === "b" ? targetSize : { w: 2, h: 1 }) };
      element.innerHTML = `<article class="grid-stack-item" data-widget-id="${layout.id}" gs-id="${layout.id}" gs-x="0" gs-y="0" gs-w="${layout.w}" gs-h="${layout.h}"><div class="grid-stack-item-content">${name}</div></article>`;
      document.body.append(element);
      const probe = { element, item: element.firstElementChild as HTMLElement, commits: 0, drops: 0 } as Probe;
      window.probes[name] = probe;
      probe.adapter = createDashboardGridAdapter(element, {
        columns: 6, gridId: name, acceptExternalWidgets: true, widgets: [{ id: layout.id, layout }],
        engineOptions: { cellHeight: 60, animate: false, float, alwaysShowResizeHandle: true },
        onLayoutCommit: () => { probe.commits += 1; },
        onWidgetDropRequest: () => { probe.drops += 1; },
      });
    }
  }, { url: sourceUrl, float, targetSize });
}

const read = (page: Page, name: string) => page.evaluate(key => {
  const { adapter, commits, drops } = window.probes[key]!;
  return { layouts: adapter.grid.engine.nodes.map(({ id, x, y, w, h }) => ({ id, x, y, w, h })), commits, drops };
}, name);

async function center(page: Page, selector: string) {
  const box = await page.locator(selector).boundingBox();
  if (!box) throw new Error(`${selector} geometry is unavailable`);
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}

const settle = (page: Page) => page.evaluate(() => new Promise<void>(resolve =>
  requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(() => resolve())))));

for (const float of [true, false]) {
  test(`a widget that hovers a grid and returns leaves that grid's next change intact (float ${float}) @firefox-parity`, async ({ page }) => {
    await mountGrids(page, float);
    const source = await center(page, "#a article");
    const target = await center(page, "#b article");
    await page.mouse.move(source.x, source.y);
    await page.mouse.down();
    await page.mouse.move(source.x + 12, source.y, { steps: 3 });
    await page.mouse.move(target.x, target.y, { steps: 12 });
    // Prove the target really accepted the hover before leaving it again.
    await expect(page.locator("#b .grid-stack-placeholder")).toHaveCount(1);
    await page.mouse.move(source.x, source.y, { steps: 12 });
    await page.mouse.up();
    await settle(page);
    // The hover pushed b1 aside; ending elsewhere restores the controlled layout without a commit.
    expect(await read(page, "b")).toEqual({ layouts: [{ id: "b1", x: 0, y: 0, w: 2, h: 1 }], commits: 0, drops: 0 });

    const own = await center(page, "#b article");
    await page.mouse.move(own.x, own.y);
    await page.mouse.down();
    await page.mouse.move(own.x + 12, own.y, { steps: 3 });
    await page.mouse.move(own.x + 150, own.y, { steps: 12 });
    await page.mouse.up();
    await settle(page);
    expect(await read(page, "b")).toEqual({ layouts: [{ id: "b1", x: 3, y: 0, w: 2, h: 1 }], commits: 1, drops: 0 });
  });
}

test("a programmatic change after a returned hover is committed @firefox-parity", async ({ page }) => {
  await mountGrids(page, true);
  const source = await center(page, "#a article");
  const target = await center(page, "#b");
  await page.mouse.move(source.x, source.y);
  await page.mouse.down();
  await page.mouse.move(source.x + 12, source.y, { steps: 3 });
  await page.mouse.move(target.x, target.y, { steps: 12 });
  await expect(page.locator("#b .grid-stack-placeholder")).toHaveCount(1);
  await page.mouse.move(source.x, source.y, { steps: 12 });
  await page.mouse.up();
  await settle(page);
  await page.evaluate(() => window.probes.b!.adapter.grid.update(window.probes.b!.item, { x: 4 }));
  await settle(page);
  expect(await read(page, "b")).toEqual({ layouts: [{ id: "b1", x: 4, y: 0, w: 2, h: 1 }], commits: 1, drops: 0 });
});

for (const phase of ["drag armed", "dragging", "dragging over another grid", "resize armed", "resizing"] as const) {
  for (const detachFirst of [false, true]) {
    test(`destroying a grid while ${phase} by touch frees other grids (detached first: ${detachFirst}) @mobile-touch`, async ({ page }) => {
      const errors: string[] = [];
      page.on("pageerror", error => errors.push(error.message));
      await page.setViewportSize({ width: 700, height: 700 });
      await mountGrids(page, true);
      await expect(page.locator("#a .ui-resizable-se")).toHaveCount(1);
      const session = await page.context().newCDPSession(page);
      const touch = (type: "touchStart" | "touchMove" | "touchEnd", point?: { x: number; y: number }) =>
        session.send("Input.dispatchTouchEvent", { type, touchPoints: point ? [{ id: 1, ...point }] : [] });
      const hold = async (selector: string) => {
        const point = await center(page, selector);
        await touch("touchStart", point);
        await expect(page.locator(".ui-draggable-armed, .ui-resizable-armed")).toHaveCount(1);
        return point;
      };
      const move = async (from: { x: number; y: number }, dx: number) => {
        for (let step = 1; step <= 10; step += 1) {
          await touch("touchMove", { x: from.x + (dx * step) / 10, y: from.y });
          await settle(page);
        }
      };

      const start = await hold(phase.startsWith("resiz") ? "#a .ui-resizable-se" : "#a article");
      if (phase === "dragging" || phase === "resizing") await move(start, 100);
      if (phase === "dragging over another grid") {
        await move(start, 400);
        await expect(page.locator("#b .grid-stack-placeholder")).toHaveCount(1);
      }
      const teardown = await page.evaluate(remove => {
        const { adapter, element, item } = window.probes.a!;
        if (remove) element.remove();
        adapter.destroy();
        return { owned: item.parentElement === element, children: element.children.length, classes: item.className };
      }, detachFirst);
      await touch("touchEnd");
      await settle(page);
      // The renderer still owns its item: KeepAlive reuses this DOM.
      expect(teardown.owned).toBe(true);
      expect(teardown.children).toBe(1);
      expect(teardown.classes).not.toMatch(/dragging|resizing|armed/);
      expect(await read(page, "b")).toEqual({ layouts: [{ id: "b1", x: 0, y: 0, w: 2, h: 1 }], commits: 0, drops: 0 });

      await move(await hold("#b article"), 165);
      await touch("touchEnd");
      await settle(page);
      expect(await read(page, "b")).toEqual({ layouts: [{ id: "b1", x: 3, y: 0, w: 2, h: 1 }], commits: 1, drops: 0 });
      expect(errors).toEqual([]);
    });
  }
}

/** Drag a1 with the mouse until the given grid shows its placeholder. */
async function hoverWithMouse(page: Page, targetSelector: string) {
  const source = await center(page, "#a article");
  const target = await center(page, targetSelector);
  await page.mouse.move(source.x, source.y);
  await page.mouse.down();
  await page.mouse.move(source.x + 12, source.y, { steps: 3 });
  await page.mouse.move(target.x, target.y, { steps: 12 });
  await expect(page.locator(`${targetSelector} > .grid-stack-placeholder`)).toHaveCount(1);
  return source;
}

async function dragOwnWidget(page: Page, name: string, dx: number) {
  const own = await center(page, `#${name} > article`);
  await page.mouse.move(own.x, own.y);
  await page.mouse.down();
  await page.mouse.move(own.x + 12, own.y, { steps: 3 });
  await page.mouse.move(own.x + dx, own.y, { steps: 12 });
  await page.mouse.up();
  await settle(page);
}

/** Reconnect a grid to the DOM its renderer kept, as KeepAlive does. */
const reconnect = (page: Page, name: string) => page.evaluate(async ({ url, name }) => {
  const { createDashboardGridAdapter } = await import(/* @vite-ignore */ `${url}/gridstack/adapter.ts`);
  const probe = window.probes[name]!;
  probe.commits = 0;
  probe.drops = 0;
  const layout = { id: `${name}1`, x: 0, y: 0, w: 2, h: 1 };
  probe.adapter = createDashboardGridAdapter(probe.element, {
    columns: 6, gridId: name, acceptExternalWidgets: true, widgets: [{ id: layout.id, layout }],
    engineOptions: { cellHeight: 60, animate: false, float: true, alwaysShowResizeHandle: true },
    onLayoutCommit: () => { probe.commits += 1; },
    onWidgetDropRequest: () => { probe.drops += 1; },
  });
}, { url: sourceUrl, name });

/** Put grid c inside b1, optionally with its own widget c1. */
const mountNested = (page: Page, withWidget = false) => page.evaluate(async ({ url, withWidget }) => {
  const { createDashboardGridAdapter } = await import(/* @vite-ignore */ `${url}/gridstack/adapter.ts`);
  const element = document.createElement("section");
  element.id = "c";
  element.className = "grid-stack comins-grid-layout";
  element.style.cssText = "width:100%;min-height:180px";
  const layout = { id: "c1", x: 0, y: 0, w: 2, h: 1 };
  if (withWidget) element.innerHTML = '<article class="grid-stack-item" data-widget-id="c1" gs-id="c1" gs-x="0" gs-y="0" gs-w="2" gs-h="1"><div class="grid-stack-item-content">c</div></article>';
  window.probes.b!.item.firstElementChild!.replaceChildren(element);
  const probe = { element, item: element.firstElementChild ?? element, commits: 0, drops: 0 } as unknown as Probe;
  window.probes.c = probe;
  probe.adapter = createDashboardGridAdapter(element, {
    columns: 6, gridId: "c", acceptExternalWidgets: true, widgets: withWidget ? [{ id: layout.id, layout }] : [],
    engineOptions: { cellHeight: 60, animate: false, float: true },
    onLayoutCommit: () => { probe.commits += 1; },
    onWidgetDropRequest: () => { probe.drops += 1; },
  });
}, { url: sourceUrl, withWidget });

test("cancelling over a grid with Escape leaves that grid's next change intact @firefox-parity", async ({ page }) => {
  await mountGrids(page, true);
  await hoverWithMouse(page, "#b");
  await page.keyboard.press("Escape");
  await page.mouse.up();
  await settle(page);
  expect(await read(page, "b")).toEqual({ layouts: [{ id: "b1", x: 0, y: 0, w: 2, h: 1 }], commits: 0, drops: 0 });
  await dragOwnWidget(page, "b", 150);
  expect(await read(page, "b")).toEqual({ layouts: [{ id: "b1", x: 3, y: 0, w: 2, h: 1 }], commits: 1, drops: 0 });
});

test("a programmatic change after Escape is committed before the button is released @firefox-parity", async ({ page }) => {
  await mountGrids(page, true);
  await hoverWithMouse(page, "#b");
  await page.keyboard.press("Escape");
  await page.evaluate(() => window.probes.b!.adapter.grid.update(window.probes.b!.item, { x: 4 }));
  await settle(page);
  expect(await read(page, "b")).toEqual({ layouts: [{ id: "b1", x: 4, y: 0, w: 2, h: 1 }], commits: 1, drops: 0 });
  await page.mouse.up();
  await settle(page);
  expect(await read(page, "b")).toEqual({ layouts: [{ id: "b1", x: 4, y: 0, w: 2, h: 1 }], commits: 1, drops: 0 });
});

/** Records the document listeners that are added from now on and still attached. */
const watchDocument = (page: Page) => page.evaluate(() => {
  const live: string[] = [];
  const add = document.addEventListener.bind(document);
  const remove = document.removeEventListener.bind(document);
  const entries = new Map<unknown, string>();
  document.addEventListener = (type: string, listener: EventListener, options?: AddEventListenerOptions | boolean) => {
    if (!entries.has(listener)) { entries.set(listener, type); live.push(type); }
    add(type, listener, options);
  };
  document.removeEventListener = (type: string, listener: EventListener, options?: EventListenerOptions | boolean) => {
    if (entries.delete(listener)) live.splice(live.indexOf(type), 1);
    remove(type, listener, options);
  };
  (window as unknown as { documentLive: string[] }).documentLive = live;
});
const documentListeners = (page: Page) => page.evaluate(() => (window as unknown as { documentLive: string[] }).documentLive);

test("rotating over a grid keeps the hover until the drop @firefox-parity", async ({ page }) => {
  await mountGrids(page, true);
  await hoverWithMouse(page, "#b");
  await page.keyboard.press("x");
  await page.keyboard.press("r");
  await expect(page.locator("#b > .grid-stack-placeholder")).toHaveCount(1);
  expect(await read(page, "b")).toMatchObject({ commits: 0, drops: 0 });
  // Still an accepted hover: the drop reaches the grid as a request, not as its own commit.
  await page.mouse.up();
  await settle(page);
  expect(await read(page, "b")).toMatchObject({ commits: 0, drops: 1 });
});

test("destroying a hovered grid leaves no document listener @firefox-parity", async ({ page }) => {
  await mountGrids(page, true);
  await watchDocument(page);
  await hoverWithMouse(page, "#b");
  expect(await documentListeners(page)).toEqual(expect.arrayContaining(["mouseup", "keydown"]));
  await page.evaluate(() => window.probes.b!.adapter.destroy());
  await page.mouse.up();
  await settle(page);
  expect(await documentListeners(page)).toEqual([]);
});

/** Replace grid b with one whose acceptance callback destroys it on the given call. */
const destroyOnAcceptance = (page: Page, call: number, answer: boolean) => page.evaluate(async ({ url, call, answer }) => {
  const { createDashboardGridAdapter } = await import(/* @vite-ignore */ `${url}/gridstack/adapter.ts`);
  const probe = window.probes.b!;
  probe.adapter.destroy();
  const calls = { count: 0 };
  (window as unknown as { calls: typeof calls }).calls = calls;
  probe.adapter = createDashboardGridAdapter(probe.element, {
    columns: 6, gridId: "b", widgets: [{ id: "b1", layout: { id: "b1", x: 0, y: 0, w: 2, h: 1 } }],
    acceptExternalWidgets: () => {
      calls.count += 1;
      if (calls.count < call) return true;
      if (calls.count === call) probe.adapter.destroy();
      return answer;
    },
    engineOptions: { cellHeight: 60, animate: false, float: true },
    onWidgetDropRequest: () => { probe.drops += 1; },
  });
}, { url: sourceUrl, call, answer });
const targetState = (page: Page) => page.evaluate(() => ({
  calls: (window as unknown as { calls: { count: number } }).calls.count,
  drops: window.probes.b!.drops,
  owned: window.probes.a!.item.parentElement === window.probes.a!.element,
}));

test("a grid destroyed by its own acceptance callback stays destroyed @firefox-parity", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", error => errors.push(error.message));
  await mountGrids(page, true);
  await destroyOnAcceptance(page, 1, true);
  const source = await center(page, "#a article");
  const target = await center(page, "#b");
  await page.mouse.move(source.x, source.y);
  await page.mouse.down();
  await page.mouse.move(source.x + 12, source.y, { steps: 3 });
  // The source's own drag listeners are already there.
  await watchDocument(page);
  await page.mouse.move(target.x, target.y, { steps: 12 });
  expect((await targetState(page)).calls).toBe(1);
  expect(await documentListeners(page)).toEqual([]);
  await expect(page.locator("#b .grid-stack-placeholder")).toHaveCount(0);
  await page.mouse.up();
  await settle(page);
  expect(await targetState(page)).toEqual({ calls: 1, drops: 0, owned: true });
  expect(errors).toEqual([]);
});

for (const answer of [true, false]) {
  test(`a grid destroyed by its acceptance callback on release returns the widget (answer: ${answer}) @firefox-parity`, async ({ page }) => {
    const errors: string[] = [];
    page.on("pageerror", error => errors.push(error.message));
    await mountGrids(page, true);
    await destroyOnAcceptance(page, 2, answer);
    await watchDocument(page);
    await hoverWithMouse(page, "#b");
    await page.mouse.up();
    await settle(page);
    expect(await targetState(page)).toEqual({ calls: 2, drops: 0, owned: true });
    expect(await documentListeners(page)).toEqual([]);
    expect((await read(page, "a")).layouts).toEqual([{ id: "a1", x: 0, y: 0, w: 2, h: 1 }]);
    await dragOwnWidget(page, "a", 150);
    expect((await read(page, "a")).layouts).toEqual([{ id: "a1", x: 3, y: 0, w: 2, h: 1 }]);
    expect(errors).toEqual([]);
  });
}

for (const callback of ["acceptExternalWidgets", "onWidgetDropRequest"] as const) {
  test(`a nested grid destroyed by ${callback} on a palette drop leaves its parent alone @firefox-parity`, async ({ page }) => {
    const errors: string[] = [];
    page.on("pageerror", error => errors.push(error.message));
    await mountGrids(page, true, { w: 6, h: 4 });
    await mountNested(page);
    await mountPalette(page);
    await page.evaluate(async ({ url, callback }) => {
      const { createDashboardGridAdapter } = await import(/* @vite-ignore */ `${url}/gridstack/adapter.ts`);
      const probe = window.probes.c!;
      probe.adapter.destroy();
      let calls = 0;
      probe.adapter = createDashboardGridAdapter(probe.element, {
        columns: 6, gridId: "c", widgets: [],
        acceptExternalWidgets: () => {
          calls += 1;
          if (calls === 2 && callback === "acceptExternalWidgets") { probe.commits += 1; probe.adapter.destroy(); }
          return true;
        },
        onWidgetDropRequest: () => { probe.drops += 1; probe.adapter.destroy(); },
        engineOptions: { cellHeight: 60, animate: false, float: true },
      });
    }, { url: sourceUrl, callback });
    await settle(page);
    const before = await read(page, "b");
    await watchDocument(page);
    const start = await center(page, "#palette");
    const target = await center(page, "#c");
    await page.mouse.move(start.x, start.y);
    await page.mouse.down();
    await page.mouse.move(start.x + 12, start.y, { steps: 3 });
    await page.mouse.move(target.x, target.y, { steps: 12 });
    await expect(page.locator("#c > .grid-stack-placeholder")).toHaveCount(1);
    await page.mouse.up();
    await settle(page);
    // Counts the release callback that destroyed the grid.
    expect(await page.evaluate(() => window.probes.c!.commits + window.probes.c!.drops)).toBe(1);
    expect(await read(page, "b")).toEqual(before);
    await expect(page.locator("#b .grid-stack-item")).toHaveCount(1);
    await expect(page.locator(".grid-stack-placeholder")).toHaveCount(0);
    expect(await documentListeners(page)).toEqual([]);
    expect(errors).toEqual([]);
  });
}

for (const callback of ["acceptExternalWidgets", "onWidgetDropRequest"] as const) {
  for (const destroyed of ["a", "c", "ac"]) {
    test(`destroying ${destroyed} in ${callback} on a drop into a nested grid leaves its parent alone @firefox-parity`, async ({ page }) => {
      const errors: string[] = [];
      page.on("pageerror", error => errors.push(error.message));
      await mountGrids(page, true, { w: 6, h: 4 });
      await mountNested(page);
      await page.evaluate(async ({ url, callback, destroyed }) => {
        const { createDashboardGridAdapter } = await import(/* @vite-ignore */ `${url}/gridstack/adapter.ts`);
        const log = { parentAsked: 0, released: 0, snapshot: [] as string[] };
        (window as unknown as { log: typeof log }).log = log;
        const release = () => {
          log.released += 1;
          [...destroyed].forEach(name => window.probes[name]!.adapter.destroy());
        };
        const parent = window.probes.b!;
        parent.adapter.destroy();
        parent.adapter = createDashboardGridAdapter(parent.element, {
          columns: 6, gridId: "b", widgets: [{ id: "b1", layout: { id: "b1", x: 0, y: 0, w: 6, h: 4 } }],
          acceptExternalWidgets: () => { log.parentAsked += 1; return true; },
          engineOptions: { cellHeight: 60, animate: false, float: true },
          onLayoutCommit: () => { parent.commits += 1; },
          onWidgetDropRequest: () => { parent.drops += 1; },
        });
        const nested = window.probes.c!;
        nested.adapter.destroy();
        let calls = 0;
        nested.adapter = createDashboardGridAdapter(nested.element, {
          columns: 6, gridId: "c", widgets: [],
          acceptExternalWidgets: () => {
            calls += 1;
            if (calls === 2 && callback === "acceptExternalWidgets") release();
            return true;
          },
          onWidgetDropRequest: (request: { targetSnapshot: { widgets: Array<{ id: string }> } }) => {
            nested.drops += 1;
            log.snapshot = request.targetSnapshot.widgets.map(({ id }) => id);
            if (callback === "onWidgetDropRequest") release();
          },
          engineOptions: { cellHeight: 60, animate: false, float: true },
        });
      }, { url: sourceUrl, callback, destroyed });
      await settle(page);
      const before = await read(page, "b");
      const log = () => page.evaluate(() => (window as unknown as { log: { parentAsked: number; released: number; snapshot: string[] } }).log);
      await watchDocument(page);
      await hoverWithMouse(page, "#c");
      const { parentAsked } = await log();
      await page.mouse.up();
      await settle(page);
      expect(await log()).toMatchObject({ parentAsked, released: 1 });
      expect(await read(page, "b")).toEqual(before);
      await expect(page.locator(".grid-stack-placeholder")).toHaveCount(0);
      await expect(page.locator("#b > .grid-stack-item")).toHaveCount(1);
      // A refused widget goes back to grid a, unless that grid is gone by then.
      const returned = callback === "onWidgetDropRequest" || destroyed === "c";
      await expect(page.locator("#a > .grid-stack-item")).toHaveCount(returned ? 1 : 0);
      if (destroyed === "a") expect((await log()).snapshot).toEqual(["a1"]);
      expect(await documentListeners(page)).toEqual([]);
      expect(errors).toEqual([]);
    });
  }
}

test("a grid destroyed by its own resize start leaves no resize mark on the widget @firefox-parity", async ({ page }) => {
  await mountGrids(page, true);
  await page.evaluate(async url => {
    const { createDashboardGridAdapter } = await import(/* @vite-ignore */ `${url}/gridstack/adapter.ts`);
    const probe = window.probes.b!;
    probe.adapter.destroy();
    probe.adapter = createDashboardGridAdapter(probe.element, {
      columns: 6, gridId: "b", widgets: [{ id: "b1", layout: { id: "b1", x: 0, y: 0, w: 2, h: 1 } }],
      engineOptions: { cellHeight: 60, animate: false, float: true, alwaysShowResizeHandle: true },
      onBeforeResize: () => { probe.drops += 1; probe.adapter.destroy(); },
    });
    probe.adapter.grid.update(probe.item, { x: 1 });
  }, sourceUrl);
  await settle(page);
  const start = await center(page, "#b .ui-resizable-se");
  await page.mouse.move(start.x, start.y);
  await page.mouse.down();
  await page.mouse.move(start.x + 40, start.y, { steps: 5 });
  await page.mouse.up();
  await settle(page);
  expect(await page.evaluate(() => window.probes.b!.drops)).toBe(1);
  // GridStack itself still reports an error here: it measures the grid after the callback.
  await expect(page.locator("#b .ui-resizable-resizing")).toHaveCount(0);
});

const mountPalette = async (page: Page) => {
  await page.evaluate(async url => {
    const { setupDashboardDragInSource } = await import(/* @vite-ignore */ `${url}/gridstack/drag-in.ts`);
    const palette = document.createElement("div");
    palette.id = "palette";
    palette.className = "grid-stack-item";
    palette.style.cssText = "position:absolute;top:500px;left:20px;width:80px;height:40px;background:#ccc";
    palette.innerHTML = '<div class="grid-stack-item-content">new</div>';
    document.body.append(palette);
    setupDashboardDragInSource(palette, {
      sourceId: "palette", previewLayout: { w: 2, h: 1 }, createWidget: () => ({ id: "new", layout: { id: "new", x: 0, y: 0, w: 2, h: 1 } }),
    });
  }, sourceUrl);
};

test("a palette item that leaves a grid keeps that grid's next change intact @firefox-parity", async ({ page }) => {
  await mountGrids(page, true);
  await mountPalette(page);
  const start = await center(page, "#palette");
  const target = await center(page, "#b article");
  await page.mouse.move(start.x, start.y);
  await page.mouse.down();
  await page.mouse.move(start.x + 12, start.y, { steps: 3 });
  await page.mouse.move(target.x, target.y, { steps: 12 });
  await expect(page.locator("#b .grid-stack-placeholder")).toHaveCount(1);
  await page.mouse.move(start.x, start.y, { steps: 12 });
  await page.mouse.up();
  await settle(page);
  expect(await read(page, "b")).toEqual({ layouts: [{ id: "b1", x: 0, y: 0, w: 2, h: 1 }], commits: 0, drops: 0 });
  await dragOwnWidget(page, "b", 150);
  expect(await read(page, "b")).toEqual({ layouts: [{ id: "b1", x: 3, y: 0, w: 2, h: 1 }], commits: 1, drops: 0 });
});

test("a widget that leaves a grid by touch keeps that grid's next change intact @mobile-touch", async ({ page }) => {
  await page.setViewportSize({ width: 700, height: 700 });
  await mountGrids(page, true);
  const session = await page.context().newCDPSession(page);
  const send = (type: "touchStart" | "touchMove" | "touchEnd", point?: { x: number; y: number }) =>
    session.send("Input.dispatchTouchEvent", { type, touchPoints: point ? [{ id: 1, ...point }] : [] });
  const start = await center(page, "#a article");
  await send("touchStart", start);
  await expect(page.locator("#a .ui-draggable-armed")).toHaveCount(1);
  const move = async (from: number, to: number) => {
    for (let step = 1; step <= 10; step += 1) {
      await send("touchMove", { x: start.x + from + ((to - from) * step) / 10, y: start.y });
      await settle(page);
    }
  };
  await move(0, 330);
  await expect(page.locator("#b .grid-stack-placeholder")).toHaveCount(1);
  await move(330, 0);
  await expect(page.locator("#b .grid-stack-placeholder")).toHaveCount(0);
  await send("touchEnd");
  await settle(page);
  expect(await read(page, "b")).toEqual({ layouts: [{ id: "b1", x: 0, y: 0, w: 2, h: 1 }], commits: 0, drops: 0 });
  await page.evaluate(() => window.probes.b!.adapter.grid.update(window.probes.b!.item, { x: 4 }));
  await settle(page);
  expect(await read(page, "b")).toEqual({ layouts: [{ id: "b1", x: 4, y: 0, w: 2, h: 1 }], commits: 1, drops: 0 });
});

for (const kind of ["drag", "resize"] as const) {
  test(`destroying a grid during a mouse ${kind} keeps its widget reusable @firefox-parity`, async ({ page }) => {
    const errors: string[] = [];
    page.on("pageerror", error => errors.push(error.message));
    await mountGrids(page, true);
    const start = await center(page, kind === "drag" ? "#a article" : "#a .ui-resizable-se");
    await page.mouse.move(start.x, start.y);
    await page.mouse.down();
    await page.mouse.move(start.x + 60, start.y, { steps: 6 });
    await page.evaluate(() => window.probes.a!.adapter.destroy());
    await page.mouse.up();
    await settle(page);
    await reconnect(page, "a");
    await settle(page);
    await dragOwnWidget(page, "a", 150);
    expect(await read(page, "a")).toEqual({ layouts: [{ id: "a1", x: 3, y: 0, w: 2, h: 1 }], commits: 1, drops: 0 });
    expect(errors).toEqual([]);
  });
}

for (const detachFirst of [false, true]) {
  test(`destroying the source over a nested grid keeps its widget (nested detached first: ${detachFirst}) @firefox-parity`, async ({ page }) => {
    const errors: string[] = [];
    page.on("pageerror", error => errors.push(error.message));
    await mountGrids(page, true, { w: 6, h: 4 });
    await mountNested(page);
    await settle(page);
    const before = await read(page, "b");
    await hoverWithMouse(page, "#c");
    const owned = await page.evaluate(detach => {
      const { a, c } = window.probes;
      if (detach) c!.element.remove();
      a!.adapter.destroy();
      return a!.item.parentElement === a!.element;
    }, detachFirst);
    await page.mouse.up();
    await settle(page);
    expect(owned).toBe(true);
    expect(await read(page, "c")).toEqual({ layouts: [], commits: 0, drops: 0 });
    expect(await read(page, "b")).toEqual(before);
    expect(errors).toEqual([]);
  });
}

// The undestroyed run is the control: the drag must end exactly the same way.
for (const destroyed of [false, true]) {
  test(`a drag keeps going in its own grid after a hover (hovered grid destroyed: ${destroyed}) @firefox-parity`, async ({ page }) => {
    const errors: string[] = [];
    page.on("pageerror", error => errors.push(error.message));
    await mountGrids(page, true);
    const source = await hoverWithMouse(page, "#b");
    if (destroyed) await page.evaluate(() => window.probes.b!.adapter.destroy());
    await settle(page);
    // The button is still down, so the source must not treat this as a release.
    await expect(page.locator("#a > .ui-draggable-dragging")).toHaveCount(1);
    expect((await read(page, "a")).commits).toBe(0);
    await page.mouse.move(source.x + 150, source.y, { steps: 8 });
    await page.mouse.up();
    await settle(page);
    expect(await read(page, "a")).toEqual({ layouts: [{ id: "a1", x: 4, y: 0, w: 2, h: 1 }], commits: 1, drops: 0 });
    expect(await page.evaluate(() => window.probes.a!.item.parentElement === window.probes.a!.element)).toBe(true);
    expect(errors).toEqual([]);
  });
}

for (const order of [["a", "b"], ["b", "a"]]) {
  test(`destroying both grids of a drag (${order.join(" then ")}) keeps them reusable @firefox-parity`, async ({ page }) => {
    const errors: string[] = [];
    page.on("pageerror", error => errors.push(error.message));
    await mountGrids(page, true);
    await hoverWithMouse(page, "#b");
    await page.evaluate(names => names.forEach(name => window.probes[name]!.adapter.destroy()), order);
    await page.mouse.up();
    await settle(page);
    for (const name of ["a", "b"]) await reconnect(page, name);
    await settle(page);
    for (const name of ["a", "b"]) {
      await dragOwnWidget(page, name, 150);
      expect(await read(page, name)).toEqual({ layouts: [{ id: `${name}1`, x: 3, y: 0, w: 2, h: 1 }], commits: 1, drops: 0 });
    }
    await expect(page.locator(".grid-stack-placeholder")).toHaveCount(0);
    expect(errors).toEqual([]);
  });
}

for (const scenario of ["waiting for a long press", "resizing after a second finger"] as const) {
  test(`destroying a grid while ${scenario} frees other grids @mobile-touch`, async ({ page }) => {
    const errors: string[] = [];
    page.on("pageerror", error => errors.push(error.message));
    await page.setViewportSize({ width: 700, height: 700 });
    await mountGrids(page, true);
    await expect(page.locator("#a .ui-resizable-se")).toHaveCount(1);
    const session = await page.context().newCDPSession(page);
    const send = (type: "touchStart" | "touchMove" | "touchEnd", ...points: { x: number; y: number }[]) =>
      session.send("Input.dispatchTouchEvent", { type, touchPoints: points.map((point, id) => ({ id, ...point })) });
    if (scenario === "waiting for a long press") {
      // Destroy inside touchstart's own task, before GridStack's 300ms timer can run.
      await page.evaluate(() => window.probes.a!.item.addEventListener("touchstart", () =>
        setTimeout(() => window.probes.a!.adapter.destroy()), { once: true }));
      await send("touchStart", await center(page, "#a article"));
      await page.waitForTimeout(450);
    } else {
      const handle = await center(page, "#a .ui-resizable-se");
      const second = await center(page, "#a article");
      await send("touchStart", handle);
      await expect(page.locator(".ui-resizable-armed")).toHaveCount(1);
      const moved = { x: handle.x + 60, y: handle.y };
      await send("touchMove", { x: handle.x + 30, y: handle.y });
      await send("touchMove", moved);
      await expect(page.locator("#a .grid-stack-placeholder")).toHaveCount(1);
      await send("touchStart", moved, second);
      await page.evaluate(() => window.probes.a!.adapter.destroy());
    }
    await send("touchEnd");
    await settle(page);
    const start = await center(page, "#b article");
    await send("touchStart", start);
    await expect(page.locator("#b .ui-draggable-armed")).toHaveCount(1);
    for (let step = 1; step <= 10; step += 1) {
      await send("touchMove", { x: start.x + 16.5 * step, y: start.y });
      await settle(page);
    }
    await send("touchEnd");
    await settle(page);
    expect(await read(page, "b")).toEqual({ layouts: [{ id: "b1", x: 3, y: 0, w: 2, h: 1 }], commits: 1, drops: 0 });
    expect(errors).toEqual([]);
  });
}

for (const phase of ["armed", "dragging"] as const) {
  test(`destroying a parent grid leaves a nested grid's ${phase} touch alone @mobile-touch`, async ({ page }) => {
    await page.setViewportSize({ width: 700, height: 700 });
    await mountGrids(page, true, { w: 6, h: 4 });
    await mountNested(page, true);
    await settle(page);
    const session = await page.context().newCDPSession(page);
    const send = (type: "touchStart" | "touchMove" | "touchEnd", point?: { x: number; y: number }) =>
      session.send("Input.dispatchTouchEvent", { type, touchPoints: point ? [{ id: 1, ...point }] : [] });
    const start = await center(page, "#c article");
    await send("touchStart", start);
    await expect(page.locator("#c .ui-draggable-armed")).toHaveCount(1);
    const cell = await page.evaluate(() => window.probes.c!.element.clientWidth / 6);
    const move = async (from: number, to: number) => {
      for (let step = 1; step <= 6; step += 1) {
        await send("touchMove", { x: start.x + from + ((to - from) * step) / 6, y: start.y });
        await settle(page);
      }
    };
    if (phase === "dragging") await move(0, cell);
    await page.evaluate(() => window.probes.b!.adapter.destroy());
    await move(phase === "dragging" ? cell : 0, cell * 3.2);
    await send("touchEnd");
    await settle(page);
    expect(await read(page, "c")).toEqual({ layouts: [{ id: "c1", x: 3, y: 0, w: 2, h: 1 }], commits: 1, drops: 0 });
  });
}

for (const end of ["touchend", "touchcancel"]) test(`a touch finished by ${end} leaves no listener on the renderer's widget @mobile-touch`, async ({ page }) => {
  await mountGrids(page, true);
  await page.evaluate(() => {
    const content = window.probes.a!.item.firstElementChild!;
    const live: { type: string; listener: EventListener }[] = [];
    const add = content.addEventListener.bind(content);
    const remove = content.removeEventListener.bind(content);
    content.addEventListener = (type: string, listener: EventListener, options?: AddEventListenerOptions) => {
      if (type.startsWith("touch")) live.push({ type, listener });
      add(type, listener, options);
    };
    content.removeEventListener = (type: string, listener: EventListener, options?: EventListenerOptions) => {
      const index = live.findIndex(entry => entry.type === type && entry.listener === listener);
      if (index >= 0) live.splice(index, 1);
      remove(type, listener, options);
    };
    (window as unknown as { live: typeof live }).live = live;
  });
  const live = () => page.evaluate(() => (window as unknown as { live: { type: string }[] }).live.map(({ type }) => type));
  // Same task, so GridStack's long press never starts and adds its own listeners.
  const during = await page.evaluate(end => {
    const target = window.probes.a!.item.firstElementChild!;
    const touch = new Touch({ identifier: 7, target, clientX: 20, clientY: 130 });
    target.dispatchEvent(new TouchEvent("touchstart", { bubbles: true, touches: [touch], changedTouches: [touch] }));
    const count = (window as unknown as { live: unknown[] }).live.length;
    target.dispatchEvent(new TouchEvent(end, { bubbles: true, changedTouches: [touch] }));
    return count;
  }, end);
  expect(during).toBeGreaterThan(0);
  expect(await live()).toEqual([]);
});

test("destroying a nested grid, then its parent, leaves no listener on the touched element @mobile-touch", async ({ page }) => {
  await mountGrids(page, true, { w: 6, h: 4 });
  await mountNested(page, true);
  await settle(page);
  const counts = await page.evaluate(() => {
    // GridStack listens on the drag handle, so only the adapters listen on this child.
    const target = document.createElement("span");
    window.probes.c!.item.firstElementChild!.append(target);
    const live = new Set<EventListenerOrEventListenerObject>();
    const add = target.addEventListener.bind(target);
    const remove = target.removeEventListener.bind(target);
    target.addEventListener = (type: string, listener: EventListener, options?: AddEventListenerOptions) => {
      if (type === "touchend") live.add(listener);
      add(type, listener, options);
    };
    target.removeEventListener = (type: string, listener: EventListener, options?: EventListenerOptions) => {
      if (type === "touchend") live.delete(listener);
      remove(type, listener, options);
    };
    const touch = new Touch({ identifier: 0, target, clientX: 20, clientY: 130 });
    target.dispatchEvent(new TouchEvent("touchstart", { bubbles: true, touches: [touch], changedTouches: [touch] }));
    const during = live.size;
    window.probes.c!.adapter.destroy();
    window.probes.b!.adapter.destroy();
    return { during, after: live.size };
  });
  expect(counts).toEqual({ during: 2, after: 0 });
});

test("react reports a widget added in the same batch when clearing @firefox-parity", async ({ page }) => {
  await page.goto("/browser-probe.html");
  const events = await page.evaluate(async url => (await import(/* @vite-ignore */ url)).clearInAddBatch(),
    `/@fs${process.cwd()}/test/playwright/fixtures/react-clear-batch.ts`);
  expect(events).toEqual([
    { kind: "widget:add", widgetIds: ["b"], remaining: 2 },
    { kind: "widgets:clear", widgetIds: ["a", "b"], remaining: 0 },
  ]);
});

for (const framework of ["react", "vue"] as const) {
  for (const kind of ["drag", "resize"] as const) {
    for (const removed of ["the grid", "the widget, then the grid"] as const) {
      test(`${framework} removing ${removed} during a ${kind} leaves the page usable @firefox-parity`, async ({ page }) => {
        const errors: string[] = [];
        page.on("pageerror", error => errors.push(error.message));
        page.on("console", message => { if (message.type() === "error") errors.push(message.text()); });
        await page.goto("/browser-probe.html");
        await page.evaluate(async ({ url, framework }) => (await import(/* @vite-ignore */ url)).mountInterrupted(framework),
          { url: `/@fs${process.cwd()}/test/playwright/fixtures/interrupted-gesture.ts`, framework });
        for (const id of ["a", "b"]) await expect(page.locator(`#${id} .ui-resizable-se`)).toHaveCount(1);
        const start = await center(page, kind === "drag" ? "#a .comins-grid-layout-widget__title" : "#a .ui-resizable-se");
        await page.mouse.move(start.x, start.y);
        await page.mouse.down();
        await page.mouse.move(start.x + 60, start.y, { steps: 6 });
        await expect(page.locator("#a .grid-stack-placeholder")).toHaveCount(1);
        if (removed !== "the grid") {
          await page.evaluate(() => window.interrupted.removeWidget());
          await expect(page.locator("#a [data-widget-id=a1]")).toHaveCount(0);
        }
        await page.evaluate(() => window.interrupted.show(false));
        await expect(page.locator("#a .grid-stack")).toHaveCount(0);
        await page.mouse.move(start.x + 80, start.y);
        await page.mouse.up();
        await settle(page);
        expect(await page.evaluate(() => window.interrupted.commits.b!.length)).toBe(0);

        const own = await center(page, "#b .comins-grid-layout-widget__title");
        await page.mouse.move(own.x, own.y);
        await page.mouse.down();
        await page.mouse.move(own.x + 150, own.y, { steps: 12 });
        await page.mouse.up();
        await settle(page);
        expect(await page.evaluate(() => window.interrupted.commits.b!.map(({ widgets }) => widgets.map(({ x }) => x)))).toEqual([[3]]);

        await page.evaluate(() => window.interrupted.show(true));
        if (removed === "the grid") {
          await expect(page.locator("#a .ui-resizable-se")).toHaveCount(1);
          const again = await center(page, "#a .comins-grid-layout-widget__title");
          await page.evaluate(() => { window.interrupted.commits.a!.length = 0; });
          await page.mouse.move(again.x, again.y);
          await page.mouse.down();
          await page.mouse.move(again.x + 150, again.y, { steps: 12 });
          await page.mouse.up();
          await settle(page);
          expect(await page.evaluate(() => window.interrupted.commits.a!.map(({ widgets }) => widgets.map(({ x }) => x)))).toEqual([[3]]);
        }
        expect(errors).toEqual([]);
      });
    }
  }
}

for (const order of [["b", "c"], ["c", "b"]]) {
  test(`destroying nested grids (${order.join(" then ")}) while waiting for a long press frees other grids @mobile-touch`, async ({ page }) => {
    await page.setViewportSize({ width: 700, height: 700 });
    await mountGrids(page, true, { w: 6, h: 4 });
    await mountNested(page, true);
    await settle(page);
    const session = await page.context().newCDPSession(page);
    const send = (type: "touchStart" | "touchMove" | "touchEnd", point?: { x: number; y: number }) =>
      session.send("Input.dispatchTouchEvent", { type, touchPoints: point ? [{ id: 1, ...point }] : [] });
    await page.evaluate(names => window.probes.c!.item.addEventListener("touchstart", () =>
      setTimeout(() => names.forEach(name => window.probes[name]!.adapter.destroy())), { once: true }), order);
    await send("touchStart", await center(page, "#c article"));
    // The app may focus its next view right away.
    await page.evaluate(() => {
      const input = document.createElement("input");
      input.id = "next";
      document.body.append(input);
      input.focus();
    });
    // Outlast GridStack's 300ms long press timer.
    await page.waitForTimeout(450);
    await expect(page.locator("#next")).toBeFocused();
    await send("touchEnd");
    await settle(page);
    const start = await center(page, "#a article");
    await send("touchStart", start);
    await expect(page.locator("#a .ui-draggable-armed")).toHaveCount(1);
    for (let step = 1; step <= 10; step += 1) {
      await send("touchMove", { x: start.x + 16.5 * step, y: start.y });
      await settle(page);
    }
    await send("touchEnd");
    await settle(page);
    expect(await read(page, "a")).toEqual({ layouts: [{ id: "a1", x: 3, y: 0, w: 2, h: 1 }], commits: 1, drops: 0 });
  });
}

for (const touched of ["an element", "text", "removed text"] as const) {
  test(`destroying a grid under a second finger on ${touched} leaves another grid's drag alone @mobile-touch`, async ({ page }) => {
    await page.setViewportSize({ width: 700, height: 700 });
    await mountGrids(page, true);
    const session = await page.context().newCDPSession(page);
    const send = (type: "touchStart" | "touchMove" | "touchEnd", ...points: { x: number; y: number }[]) =>
      session.send("Input.dispatchTouchEvent", { type, touchPoints: points.map((point, id) => ({ id, ...point })) });
    const drag = async (from: number, to: number, start: { x: number; y: number }) => {
      for (let step = 1; step <= 8; step += 1) {
        await send("touchMove", { x: start.x + from + ((to - from) * step) / 8, y: start.y });
        await settle(page);
      }
    };
    // A finished drag leaves GridStack's own touch listeners on a1.
    const first = await center(page, "#a article");
    await send("touchStart", first);
    await expect(page.locator("#a .ui-draggable-armed")).toHaveCount(1);
    await drag(0, 60, first);
    await send("touchEnd");
    await settle(page);

    const start = await center(page, "#b article");
    const second = await center(page, "#a article");
    await send("touchStart", start);
    await expect(page.locator("#b .ui-draggable-armed")).toHaveCount(1);
    await drag(0, 60, start);
    await page.evaluate(({ x, y, touched }) => {
      // Only a1 needs to see this finger; a real one would pause b's moves.
      const hit = document.elementFromPoint(x, y)!;
      const target = touched === "an element" ? hit : hit.firstChild!;
      const touch = new Touch({ identifier: 9, target, clientX: x, clientY: y });
      target.dispatchEvent(new TouchEvent("touchstart", { bubbles: true, touches: [touch], changedTouches: [touch] }));
      if (touched === "removed text") (target as Text).remove();
      window.probes.a!.adapter.destroy();
    }, { ...second, touched });
    await drag(60, 165, start);
    await send("touchEnd");
    await settle(page);
    expect(await read(page, "b")).toEqual({ layouts: [{ id: "b1", x: 3, y: 0, w: 2, h: 1 }], commits: 1, drops: 0 });
  });
}

for (const framework of ["react", "vue"] as const) {
  test(`${framework} willItFit keeps the queried layout unchanged @firefox-parity`, async ({ page }) => {
    await page.goto("/browser-probe.html");
    const result = await page.evaluate(async ({ url, framework }) => {
      const { checkWillItFit } = await import(/* @vite-ignore */ url);
      return checkWillItFit(framework);
    }, { url: `/@fs${process.cwd()}/test/playwright/fixtures/will-it-fit.ts`, framework });
    expect(result).toEqual({ fits: true, tooTall: false, keys: ["x", "y", "w", "h"] });
  });
}

for (const touched of ["an element", "removed text"] as const) {
  test(`destroying a grid under a second finger on ${touched} leaves a palette drag alone @mobile-touch`, async ({ page }) => {
    await page.setViewportSize({ width: 700, height: 700 });
    await mountGrids(page, true);
    await page.evaluate(() => {
      const palette = document.createElement("div");
      palette.id = "palette";
      palette.className = "grid-stack-item";
      palette.style.cssText = "position:absolute;top:500px;left:20px;width:80px;height:40px;background:#ccc";
      document.body.append(palette);
      const { setupDragIn } = window.probes.a!.adapter.grid.constructor as unknown as {
        setupDragIn: (items: HTMLElement[], options: object) => void;
      };
      setupDragIn([palette], { helper: "clone", appendTo: "body" });
    });
    const session = await page.context().newCDPSession(page);
    const send = (type: "touchStart" | "touchMove" | "touchEnd", ...points: { x: number; y: number }[]) =>
      session.send("Input.dispatchTouchEvent", { type, touchPoints: points.map((point, id) => ({ id, ...point })) });
    const first = await center(page, "#a article");
    await send("touchStart", first);
    await expect(page.locator("#a .ui-draggable-armed")).toHaveCount(1);
    for (let step = 1; step <= 6; step += 1) await send("touchMove", { x: first.x + 10 * step, y: first.y });
    await send("touchEnd");
    await settle(page);

    const start = await center(page, "#palette");
    const second = await center(page, "#a article");
    await send("touchStart", start);
    await expect(page.locator("#palette.ui-draggable-armed")).toHaveCount(1);
    await send("touchMove", { x: start.x + 40, y: start.y });
    const helper = page.locator(".ui-draggable-dragging");
    await expect(helper).toHaveCount(1);
    await page.evaluate(({ x, y, touched }) => {
      const hit = document.elementFromPoint(x, y)!;
      const target = touched === "an element" ? hit : hit.firstChild!;
      const touch = new Touch({ identifier: 9, target, clientX: x, clientY: y });
      target.dispatchEvent(new TouchEvent("touchstart", { bubbles: true, touches: [touch], changedTouches: [touch] }));
      if (touched === "removed text") (target as Text).remove();
      window.probes.a!.adapter.destroy();
    }, { ...second, touched });
    const before = (await helper.boundingBox())!.x;
    await send("touchMove", { x: start.x + 140, y: start.y });
    await settle(page);
    expect((await helper.boundingBox())!.x - before).toBeCloseTo(100, 0);
    await send("touchEnd");
    await expect(helper).toHaveCount(0);
  });
}

test("destroying a grid from another grid's resize start keeps that touch resize @mobile-touch", async ({ page }) => {
  await page.setViewportSize({ width: 700, height: 700 });
  await mountGrids(page, true);
  await page.evaluate(async url => {
    const { createDashboardGridAdapter } = await import(/* @vite-ignore */ `${url}/gridstack/adapter.ts`);
    const probe = window.probes.b!;
    probe.adapter.destroy();
    probe.adapter = createDashboardGridAdapter(probe.element, {
      columns: 6, gridId: "b", widgets: [{ id: "b1", layout: { id: "b1", x: 0, y: 0, w: 2, h: 1 } }],
      engineOptions: { cellHeight: 60, animate: false, float: true, alwaysShowResizeHandle: true },
      onBeforeResize: () => window.probes.a!.adapter.destroy(),
      onLayoutCommit: () => { probe.commits += 1; },
    });
  }, sourceUrl);
  await expect(page.locator("#b .ui-resizable-se")).toHaveCount(1);
  const session = await page.context().newCDPSession(page);
  const send = (type: "touchStart" | "touchMove" | "touchEnd", point?: { x: number; y: number }) =>
    session.send("Input.dispatchTouchEvent", { type, touchPoints: point ? [{ id: 1, ...point }] : [] });
  const start = await center(page, "#b .ui-resizable-se");
  await send("touchStart", start);
  await expect(page.locator("#b .ui-resizable-armed")).toHaveCount(1);
  await page.evaluate(() => {
    const target = window.probes.a!.item.firstElementChild!;
    const touch = new Touch({ identifier: 9, target, clientX: 20, clientY: 130 });
    target.dispatchEvent(new TouchEvent("touchstart", { bubbles: true, touches: [touch], changedTouches: [touch] }));
  });
  for (let step = 1; step <= 10; step += 1) {
    await send("touchMove", { x: start.x + 10 * step, y: start.y });
    await settle(page);
  }
  await send("touchEnd");
  await settle(page);
  expect(await read(page, "b")).toEqual({ layouts: [{ id: "b1", x: 0, y: 0, w: 4, h: 1 }], commits: 1, drops: 0 });
});

for (const framework of ["react", "vue"] as const) {
  test(`${framework} removing a widget held by its resize handle, then the grid, frees other grids @mobile-touch`, async ({ page }) => {
    await page.setViewportSize({ width: 700, height: 700 });
    await page.goto("/browser-probe.html");
    await page.evaluate(async ({ url, framework }) => (await import(/* @vite-ignore */ url)).mountInterrupted(framework),
      { url: `/@fs${process.cwd()}/test/playwright/fixtures/interrupted-gesture.ts`, framework });
    for (const id of ["a", "b"]) await expect(page.locator(`#${id} .ui-resizable-se`)).toHaveCount(1);
    const session = await page.context().newCDPSession(page);
    const send = (type: "touchStart" | "touchEnd", ...touchPoints: { x: number; y: number }[]) =>
      session.send("Input.dispatchTouchEvent", { type, touchPoints });
    // A trusted press on this page's own widget underneath would hide the problem.
    await page.locator("[data-widget-id=probe]").evaluate(element => { (element.parentElement as HTMLElement).style.display = "none"; });
    await send("touchStart", await center(page, "#a .ui-resizable-se"));
    await expect(page.locator("#a .ui-resizable-armed")).toHaveCount(1);
    await page.evaluate(() => window.interrupted.removeWidget());
    await expect(page.locator("#a [data-widget-id=a1]")).toHaveCount(0);
    await page.evaluate(() => window.interrupted.show(false));
    await expect(page.locator("#a .grid-stack")).toHaveCount(0);
    await send("touchEnd");
    await settle(page);
    // Press the lower left corner; a finger near the title snaps to its buttons.
    const box = (await page.locator("#b .grid-stack-item").boundingBox())!;
    await send("touchStart", { x: box.x + 14, y: box.y + box.height - 10 });
    await expect(page.locator("#b .ui-draggable-armed")).toHaveCount(1);
    await send("touchEnd");
  });
}
