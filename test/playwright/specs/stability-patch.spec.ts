import { expect, test } from "@playwright/test";

const adapterUrl = `/@fs${process.cwd()}/src/gridstack/adapter.ts`;

for (const maxRow of [1, 2]) test(`maxRow ${maxRow} controlled resize keeps engine, DOM and commit non-overlapping @firefox-parity`, async ({ page }) => {
  await page.goto("/browser-probe.html");
  const result = await page.evaluate(async ({ url, maxRow }) => {
    const { createDashboardGridAdapter } = await import(/* @vite-ignore */ url);
    const element = document.createElement("section");
    element.className = "grid-stack comins-grid-layout";
    element.style.width = "600px";
    for (const id of ["a", "b"]) {
      const item = document.createElement("article");
      item.className = "grid-stack-item";
      item.dataset.widgetId = id;
      item.setAttribute("gs-id", id);
      item.setAttribute("gs-x", id === "a" ? "0" : "3");
      item.setAttribute("gs-y", "0");
      item.setAttribute("gs-w", "3");
      item.setAttribute("gs-h", "1");
      item.innerHTML = '<div class="grid-stack-item-content">retained</div>';
      element.append(item);
    }
    document.body.append(element);
    const widgets = ["a", "b"].map((id, index) => ({ id, layout: { id, x: index * 3, y: 0, w: 3, h: 1 } }));
    let committed: { widgets: typeof widgets[number]["layout"][] } | undefined;
    const options = { columns: 6, widgets, engineOptions: { maxRow, cellHeight: 100, animate: false }, onLayoutCommit: (snapshot: typeof committed) => { committed = snapshot; } };
    const adapter = createDashboardGridAdapter(element, options);
    adapter.sync({ ...options, widgets: widgets.map((widget, i) => i ? widget : { ...widget, layout: { ...widget.layout, w: 6 } }) });
    await new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
    const engine: Array<{ id: string; x: number; y: number; w: number; h: number }> = adapter.grid.engine.nodes.map((node: { id: string; x: number; y: number; w: number; h: number }) => ({ id: node.id, x: node.x, y: node.y, w: node.w, h: node.h }));
    const dom = [...element.children].map(item => { const box = item.getBoundingClientRect(); return { left: box.left, right: box.right, top: box.top, bottom: box.bottom }; });
    adapter.destroy();
    element.remove();
    return { engine, dom, committed };
  }, { url: adapterUrl, maxRow });
  expect(result.engine.sort((a, b) => a.id.localeCompare(b.id))).toEqual([
    { id: "a", x: 0, y: 0, w: maxRow === 1 ? 3 : 6, h: 1 }, { id: "b", x: 3, y: maxRow === 1 ? 0 : 1, w: 3, h: 1 },
  ]);
  expect(result.dom[0]!.right <= result.dom[1]!.left || result.dom[0]!.bottom <= result.dom[1]!.top).toBe(true);
  expect(result.committed?.widgets.map(({ id, x, y, w, h }) => ({ id, x, y, w, h })).sort((a, b) => a.id.localeCompare(b.id))).toEqual(result.engine);
});

test("runtime responsive defaults, one-column saves and caller content match the engine @firefox-parity", async ({ page }) => {
  await page.goto("/browser-probe.html");
  const result = await page.evaluate(async (url) => {
    const { createDashboardGridAdapter } = await import(/* @vite-ignore */ url);
    const make = () => {
      const element = document.createElement("section");
      element.className = "grid-stack comins-grid-layout";
      element.style.width = "600px";
      element.innerHTML = '<article class="grid-stack-item" data-widget-id="a" gs-id="a" gs-w="3" gs-h="1"><div class="grid-stack-item-content"><input value="owned"></div></article>';
      document.body.append(element);
      return element;
    };
    const widgets = [{ id: "a", layout: { id: "a", x: 0, y: 0, w: 3, h: 1, minW: 3, content: "overwrite" } }];
    const options = { columns: 12, widgets, engineOptions: { cellHeight: 100, animate: false } };
    const first = make(), second = make();
    const input = second.querySelector("input");
    const initial = createDashboardGridAdapter(first, { ...options, responsive: { columnWidth: 200 } });
    const dynamic = createDashboardGridAdapter(second, options);
    dynamic.sync({ ...options, responsive: { columnWidth: 200 } });
    await new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
    const columns = [initial.grid.getColumn(), dynamic.grid.getColumn()];
    dynamic.sync({ ...options, columns: 1 });
    const one = dynamic.commit();
    const width = dynamic.grid.engine.nodes[0].w;
    const rectWidth = second.firstElementChild!.getBoundingClientRect().width;
    dynamic.sync(options);
    const restored = dynamic.commit();
    const retained = input === second.querySelector("input") && input?.value === "owned";
    initial.destroy(); dynamic.destroy(); first.remove(); second.remove();
    return { columns, one, width, rectWidth, restored, retained };
  }, adapterUrl);
  expect(result.columns).toEqual([3, 3]);
  expect(result.one.widgets[0]).toMatchObject({ w: 1, minW: 3 });
  expect(result.width).toBe(1);
  expect(result.rectWidth).toBe(600);
  expect(result.restored.widgets[0]).toMatchObject({ w: 3, minW: 3 });
  expect(result.retained).toBe(true);
});

test("synchronous initial commit disconnect releases instances and observers @firefox-parity", async ({ page }) => {
  await page.goto("/browser-probe.html");
  const result = await page.evaluate(async (url) => {
    const { createDashboardGridAdapter } = await import(/* @vite-ignore */ url);
    const connectionUrl = url.replace("gridstack/adapter.ts", "browser/grid-connection.ts");
    const { createDashboardGridConnection } = await import(/* @vite-ignore */ connectionUrl);
    const Original = window.ResizeObserver;
    const observing = new Set<ResizeObserver>();
    window.ResizeObserver = class extends Original {
      observe(target: Element, options?: ResizeObserverOptions) { observing.add(this); super.observe(target, options); }
      disconnect() { observing.delete(this); super.disconnect(); }
    };
    let commits = 0, active = 0;
    for (let iteration = 0; iteration < 10; iteration++) {
      const element = document.createElement("section");
      element.className = "grid-stack comins-grid-layout";
      element.innerHTML = '<article class="grid-stack-item" data-widget-id="a" gs-id="a"><div class="grid-stack-item-content">owned</div></article>';
      document.body.append(element);
      const connection = createDashboardGridConnection(async () => ({ createDashboardGridAdapter }));
      connection.connect(element, { columns: 12, widgets: [{ id: "a", layout: { id: "a", x: 0, y: 5, w: 3, h: 1 } }], onLayoutCommit: () => { commits++; connection.disconnect(); } });
      await Promise.resolve();
      if (connection.getAdapter() || (element as HTMLElement & { gridstack?: unknown }).gridstack) active++;
      element.remove();
    }
    const observers = observing.size;
    window.ResizeObserver = Original;
    return { commits, active, observers };
  }, adapterUrl);
  expect(result).toEqual({ commits: 10, active: 0, observers: 0 });
});

for (const maxRow of [1, 2]) test(`maxRow ${maxRow} pointer preview and stop preserve bounded geometry @firefox-parity`, async ({ page }, testInfo) => {
  await page.goto("/browser-probe.html");
  await page.evaluate(async ({ url, maxRow }) => {
    const { createDashboardGridAdapter } = await import(/* @vite-ignore */ url);
    const element = document.createElement("section");
    element.id = "bounded-pointer";
    element.className = "grid-stack comins-grid-layout";
    element.style.width = "600px";
    element.innerHTML = ['a', 'b'].map((id, i) => `<article class="grid-stack-item" data-widget-id="${id}" gs-id="${id}" gs-x="${i * 3}" gs-y="0" gs-w="3" gs-h="1"><div class="grid-stack-item-content">owned</div></article>`).join('');
    document.body.append(element);
    createDashboardGridAdapter(element, {
      columns: 6,
      widgets: ['a', 'b'].map((id, i) => ({ id, layout: { id, x: i * 3, y: 0, w: 3, h: 1 } })),
      engineOptions: { maxRow, cellHeight: 100, animate: false, alwaysShowResizeHandle: true },
      onLayoutCommit: (value: unknown) => { element.dataset.commit = JSON.stringify(value); },
      onAfterResize: (value: unknown) => { element.dataset.stop = JSON.stringify(value); },
    });
  }, { url: adapterUrl, maxRow });
  const grid = page.locator('#bounded-pointer');
  const handle = grid.locator('[data-widget-id="a"] .ui-resizable-se');
  await handle.scrollIntoViewIfNeeded();
  const box = (await handle.boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2 + 290, box.y + box.height / 2, { steps: 20 });
  const preview = await grid.evaluate(el => {
    const engine = (el as HTMLElement & { gridstack: import('gridstack').GridStack }).gridstack;
    return engine.engine.nodes.map(node => ({ id: node.id, x: node.x, y: node.y, w: node.w, h: node.h }));
  });
  await page.mouse.up();
  await expect(grid).toHaveAttribute('data-stop', /"id":"a"/);
  const final = await grid.evaluate(async (el, url) => {
    const { readDashboardLayoutSnapshot } = await import(/* @vite-ignore */ url);
    const engine = (el as HTMLElement & { gridstack: import('gridstack').GridStack }).gridstack;
    return { nodes: engine.engine.nodes.map(node => ({ id: node.id, x: node.x, y: node.y, w: node.w, h: node.h })),
      saved: readDashboardLayoutSnapshot(engine, engine.getColumn()), commit: (el as HTMLElement).dataset.commit ? JSON.parse((el as HTMLElement).dataset.commit!) : undefined, stop: JSON.parse((el as HTMLElement).dataset.stop!),
      boxes: [...el.children].filter(item => item.classList.contains('grid-stack-item')).map(item => { const b = item.getBoundingClientRect(); return { left: b.left, right: b.right, top: b.top, bottom: b.bottom }; }) };
  }, adapterUrl);
  expect(final.nodes).toEqual(preview);
  expect(final.nodes.find(node => node.id === 'a')!.w).toBe(maxRow === 1 ? 3 : 6);
  expect(final.stop.layout.w).toBe(maxRow === 1 ? 3 : 6);
  if (maxRow === 1) expect(final.commit).toBeUndefined();
  else expect(final.commit).toEqual(final.saved);
  for (const node of final.nodes) expect(final.saved.widgets.find((item: { id: string }) => item.id === node.id)).toMatchObject(node);
  await grid.screenshot({ path: `reports/artifacts/0.3.1-evidence/maxrow-${testInfo.project.name}-${maxRow}.png` });
  const [a, b] = final.boxes;
  expect(a!.right <= b!.left || a!.bottom <= b!.top || b!.bottom <= a!.top).toBe(true);
});

for (const scenario of ["tall-impossible", "tall-fit", "add-impossible"] as const) test(`bounded preflight ${scenario} preserves caller DOM and avoids engine recursion @firefox-parity`, async ({ page }) => {
  await page.goto('/browser-probe.html');
  const result = await page.evaluate(async ({ url, scenario }) => {
    const { createDashboardGridAdapter } = await import(/* @vite-ignore */ url);
    const columns = scenario === 'add-impossible' ? 6 : 12;
    const count = scenario === 'tall-fit' ? 3 : 2;
    const width = columns / count;
    const maxRow = scenario === 'add-impossible' ? 1 : 2;
    const element = document.createElement('section');
    element.className = 'grid-stack comins-grid-layout';
    element.style.width = '600px';
    const widgets = Array.from({ length: count }, (_, i) => ({ id: String(i), layout: { id: String(i), x: i * width, y: 0, w: width, h: 1 } }));
    const append = (id: string, x: number, w: number) => {
      const item = document.createElement('article');
      item.className = 'grid-stack-item'; item.dataset.widgetId = id;
      for (const [key, value] of Object.entries({ id, x, y: 0, w, h: 1 })) item.setAttribute(`gs-${key}`, String(value));
      item.innerHTML = '<div class="grid-stack-item-content"><input value="retained"></div>';
      element.append(item); return item;
    };
    widgets.forEach(widget => append(widget.id, widget.layout.x, widget.layout.w));
    document.body.append(element);
    let commits = 0;
    let resubmit: (() => void) | undefined;
    const options = { columns, widgets, engineOptions: { maxRow, cellHeight: 100, animate: false }, onLayoutCommit: () => { commits++; if (commits < 4) resubmit?.(); } };
    const adapter = createDashboardGridAdapter(element, options);
    const previous = adapter.commit(); commits = 0;
    const before = [...element.children];
    let added: Element | undefined;
    const next = scenario === 'add-impossible'
      ? [...widgets, { id: 'new', layout: { id: 'new', x: 0, y: 0, w: 3, h: 1 } }]
      : widgets.map((widget, i) => i ? widget : { ...widget, layout: { ...widget.layout, w: scenario === 'tall-fit' ? 5 : 10, h: 2 } });
    if (scenario === 'add-impossible') added = append('new', 0, 3);
    if (scenario === "add-impossible") resubmit = () => adapter.sync({ ...options, widgets: next });
    let error = false;
    try { adapter.sync({ ...options, widgets: next }); } catch { error = true; }
    if (scenario === "add-impossible") adapter.sync({ ...options, widgets: next });
    const snapshot = adapter.commit();
    const retained = before.every(item => item.parentElement === element && item.querySelector('input')?.value === 'retained');
    const addedRetained = !added || added.parentElement === element;
    adapter.destroy(); element.remove();
    return { error, previous, snapshot, retained, addedRetained, commits };
  }, { url: adapterUrl, scenario });
  expect(result.error).toBe(false);
  expect(result.retained).toBe(true); expect(result.addedRetained).toBe(true);
  if (scenario === "add-impossible") expect(result.commits).toBe(1);
  if (scenario !== 'tall-fit') expect(result.snapshot).toEqual(result.previous);
  else {
    expect(result.snapshot.widgets.find((item: { id: string }) => item.id === '0')).toMatchObject({ w: 5, h: 2 });
    const widgets = result.snapshot.widgets as Array<{ x: number; y: number; w: number; h: number }>;
    for (const [i, item] of widgets.entries()) {
      expect(item.y + item.h).toBeLessThanOrEqual(2);
      for (const other of widgets.slice(i + 1)) expect(item.x >= other.x + other.w || item.x + item.w <= other.x || item.y >= other.y + other.h || item.y + item.h <= other.y).toBe(true);
    }
  }
});

test('initial commit exception destroys the adapter and preserves the original error @firefox-parity', async ({ page }) => {
  await page.goto('/browser-probe.html');
  const result = await page.evaluate(async url => {
    const { createDashboardGridAdapter } = await import(/* @vite-ignore */ url);
    const Original = window.ResizeObserver;
    const active = new Set<ResizeObserver>();
    window.ResizeObserver = class extends Original {
      observe(target: Element) { active.add(this); super.observe(target); }
      disconnect() { active.delete(this); super.disconnect(); }
    };
    const element = document.createElement('section'); element.className = 'grid-stack comins-grid-layout';
    element.innerHTML = '<article class="grid-stack-item" data-widget-id="a" gs-id="a"><div class="grid-stack-item-content">retained</div></article>';
    document.body.append(element);
    const original = new Error('test callback');
    let same = false;
    try { createDashboardGridAdapter(element, { columns: 12, widgets: [{ id: 'a', layout: { id: 'a', x: 0, y: 5, w: 3, h: 1 } }], onLayoutCommit: () => { throw original; } }); }
    catch (error) { same = error === original; }
    const result = { same, observers: active.size, engine: Boolean((element as HTMLElement & { gridstack?: unknown }).gridstack), retained: element.children.length };
    element.remove(); window.ResizeObserver = Original;
    return result;
  }, adapterUrl);
  expect(result).toEqual({ same: true, observers: 0, engine: false, retained: 1 });
});

test('bounded column changes and valid controlled add/remove retain caller nodes @firefox-parity', async ({ page }) => {
  await page.goto('/browser-probe.html');
  const result = await page.evaluate(async url => {
    const { createDashboardGridAdapter } = await import(/* @vite-ignore */ url);
    const element = document.createElement('section'); element.className = 'grid-stack comins-grid-layout';
    const append = (id: string) => { const node = document.createElement('article'); node.className = 'grid-stack-item'; node.dataset.widgetId = id; node.setAttribute('gs-id', id); node.innerHTML = '<div class="grid-stack-item-content"><input value="retained"></div>'; element.append(node); return node; };
    const a = append('a'), b = append('b'); document.body.append(element);
    const widgets = ['a', 'b'].map((id, i) => ({ id, layout: { id, x: i * 6, y: 0, w: 6, h: 1 } }));
    let options = { columns: 12, widgets, engineOptions: { maxRow: 2, animate: false } };
    const adapter = createDashboardGridAdapter(element, options);
    options = { ...options, columns: 6, widgets: widgets.map((widget, i) => ({ ...widget, layout: { ...widget.layout, x: i * 3, w: 3 } })) };
    adapter.sync(options); const narrowed = adapter.commit();
    const c = append('c'); options = { ...options, widgets: [...options.widgets, { id: 'c', layout: { id: 'c', x: 0, y: 1, w: 3, h: 1 } }] };
    adapter.sync(options); const added = adapter.commit();
    b.remove(); options = { ...options, widgets: options.widgets.filter(widget => widget.id !== 'b') };
    adapter.sync(options); const removed = adapter.commit();
    options = { ...options, columns: 12, engineOptions: { ...options.engineOptions, maxRow: 1 }, widgets: options.widgets.map((widget, i) => ({ ...widget, layout: { ...widget.layout, x: i * 6, y: 0, w: 6 } })) };
    adapter.sync(options); const widened = adapter.commit();
    const retained = a.parentElement === element && c.parentElement === element && a.querySelector('input')?.value === 'retained' && c.querySelector('input')?.value === 'retained' && !b.isConnected;
    a.remove(); c.remove(); options = { ...options, widgets: [] }; adapter.sync(options);
    const empty = adapter.commit();
    const maxRow = adapter.grid.engine.maxRow;
    adapter.destroy(); element.remove();
    return { narrowed, added, removed, widened, empty, retained, maxRow };
  }, adapterUrl);
  expect(result.narrowed.columns).toBe(6);
  expect(result.narrowed.widgets.map((w: { id: string }) => w.id).sort()).toEqual(['a', 'b']);
  expect(result.added.widgets.map((w: { id: string }) => w.id).sort()).toEqual(['a', 'b', 'c']);
  expect(result.removed.widgets.map((w: { id: string }) => w.id).sort()).toEqual(['a', 'c']);
  expect(result.empty.widgets).toEqual([]);
  expect(result.widened.columns).toBe(12); expect(result.maxRow).toBe(1); expect(result.retained).toBe(true);
  for (const widget of result.widened.widgets) expect(widget.y + widget.h).toBeLessThanOrEqual(1);
});

test('an initially rejected bounded layout stays uncommitted and accepts a later valid input @firefox-parity', async ({ page }) => {
  await page.goto('/browser-probe.html');
  const result = await page.evaluate(async url => {
    const { createDashboardGridAdapter } = await import(/* @vite-ignore */ url);
    const element = document.createElement('section'); element.className = 'grid-stack comins-grid-layout';
    element.innerHTML = '<article class="grid-stack-item" data-widget-id="a" gs-id="a"><div class="grid-stack-item-content">retained</div></article>';
    document.body.append(element); const item = element.firstElementChild;
    let commits = 0;
    const options = { columns: 6, widgets: [{ id: 'a', layout: { id: 'a', x: 0, y: 0, w: 3, h: 2 } }], engineOptions: { maxRow: 1 }, onLayoutCommit: () => commits++ };
    const adapter = createDashboardGridAdapter(element, options);
    adapter.refresh(); element.style.width = '480px'; window.dispatchEvent(new Event('resize'));
    await new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
    adapter.commit();
    const rejected = { nodes: adapter.grid.engine.nodes.length, commits, retained: item === element.firstElementChild };
    adapter.sync({ ...options, widgets: [{ id: 'a', layout: { id: 'a', x: 0, y: 0, w: 3, h: 1 } }] });
    const accepted = adapter.commit(); adapter.destroy(); element.remove();
    return { rejected, accepted };
  }, adapterUrl);
  expect(result.rejected).toEqual({ nodes: 0, commits: 0, retained: true });
  expect(result.accepted.widgets).toHaveLength(1); expect(result.accepted.widgets[0]).toMatchObject({ id: 'a', h: 1 });
});

for (const mode of ['initial-reject', 'dynamic-reject', 'dynamic-expand'] as const) test(`bounded responsive effective columns ${mode} @firefox-parity`, async ({ page }) => {
  await page.goto('/browser-probe.html');
  const result = await page.evaluate(async ({ url, mode }) => {
    const { createDashboardGridAdapter } = await import(/* @vite-ignore */ url);
    const element = document.createElement('section'); element.className = 'grid-stack comins-grid-layout'; element.style.width = '600px';
    const append = (id: string, w: number) => { const el = document.createElement('article'); el.className = 'grid-stack-item'; el.dataset.widgetId = id; el.setAttribute('gs-id', id); el.setAttribute('gs-w', String(w)); el.innerHTML = '<div class="grid-stack-item-content">owned</div>'; element.append(el); return el; };
    const expand = mode === 'dynamic-expand';
    let widgets = (expand ? ['a'] : ['a','b']).map((id, i) => ({ id, layout: { id, x: expand ? 0 : i * 6, y: 0, w: expand ? 1 : 6, h: 1 } }));
    widgets.forEach(w => append(w.id, w.layout.w)); document.body.append(element);
    const commits: Array<{ columns: number; widgets: Array<{ id: string; y: number; h: number }> }> = [];
    const responsive = expand ? { columnWidth: 600, columnMax: 12 } : mode === 'initial-reject' ? { columnWidth: 200, columnMax: 12 } : undefined;
    const options = { columns: 12, widgets, responsive, engineOptions: { maxRow: 1, animate: false }, onLayoutCommit: (s: typeof commits[number]) => commits.push(s) };
    const adapter = createDashboardGridAdapter(element, options);
    const before = mode === "initial-reject" ? undefined : adapter.commit(); commits.length = 0;
    if (expand) { append('b', 1); widgets = [...widgets, { id: 'b', layout: { id: 'b', x: 1, y: 0, w: 1, h: 1 } }]; }
    if (mode !== 'initial-reject') adapter.sync({ ...options, widgets, responsive: { columnWidth: expand ? 100 : 200, columnMax: 12 } });
    await new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))));
    adapter.refresh(); await new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
    const after = adapter.commit();
    adapter.destroy(); element.remove(); return { before, after, commits };
  }, { url: adapterUrl, mode });
  if (mode === 'initial-reject') { expect(result.after.widgets).toEqual([]); expect(result.commits).toEqual([]); }
  else if (mode === 'dynamic-reject') expect(result.after).toEqual(result.before);
  else { expect(result.after.columns).toBe(6); expect(result.after.widgets).toHaveLength(2); }
  for (const commit of result.commits) for (const widget of commit.widgets) expect(widget.y + widget.h).toBeLessThanOrEqual(1);
});

test('rejected caller DOM is visually isolated and restored on acceptance and destroy @firefox-parity', async ({ page }) => {
  await page.goto('/browser-probe.html');
  const result = await page.evaluate(async url => {
    const { createDashboardGridAdapter } = await import(/* @vite-ignore */ url);
    const element = document.createElement('section'); element.className = 'grid-stack comins-grid-layout'; element.style.width = '600px';
    const append = (id: string, x: number) => { const el = document.createElement('article'); el.className = 'grid-stack-item'; el.dataset.widgetId = id; for (const [key,value] of Object.entries({id,x,y:0,w:3,h:1})) el.setAttribute(`gs-${key}`,String(value)); el.innerHTML = '<div class="grid-stack-item-content">owned</div>'; element.append(el); return el; };
    const a = append('a',0), b = append('b',3); document.body.append(element);
    const widgets = ['a','b'].map((id,i) => ({id,layout:{id,x:i*3,y:0,w:3,h:1}}));
    const options = {columns:6,widgets,engineOptions:{maxRow:1,cellHeight:100,animate:false}};
    const adapter = createDashboardGridAdapter(element,options);
    const c = append('c',0); c.setAttribute('style','display: inline-block !important; color: red'); const originalC = c.getAttribute('style');
    a.setAttribute('gs-w','6'); // Simulate framework rendering requested props before sync.
    const added = [...widgets,{id:'c',layout:{id:'c',x:0,y:0,w:3,h:1}}];
    adapter.sync({...options,widgets:added});
    const rejected = {parent:c.parentElement===element,width:c.getBoundingClientRect().width,aWidth:a.getBoundingClientRect().width,bWidth:b.getBoundingClientRect().width,gsW:a.getAttribute('gs-w'),nodes:adapter.grid.engine.nodes.length};
    adapter.sync({...options,widgets:added,engineOptions:{...options.engineOptions,maxRow:2}});
    const accepted = {parent:c.parentElement===element,hidden:c.hasAttribute('hidden'),display:c.style.getPropertyValue('display'),priority:c.style.getPropertyPriority('display'),color:c.style.color,nodes:adapter.grid.engine.nodes.length};
    const d = append('d',0); d.setAttribute('hidden','until-found'); d.setAttribute('style','display: inline-block; color: blue'); const originalD = {hidden:d.getAttribute('hidden'),style:d.getAttribute('style')};
    adapter.sync({...options,widgets:[...added,{id:'d',layout:{id:'d',x:0,y:0,w:6,h:3}}],engineOptions:{...options.engineOptions,maxRow:2}});
    adapter.destroy();
    const destroyed = {parent:d.parentElement===element,hidden:d.getAttribute('hidden'),style:d.getAttribute('style')}; element.remove();
    return {rejected,accepted,destroyed,originalD,originalC};
  },adapterUrl);
  expect(result.rejected).toEqual({parent:true,width:0,aWidth:300,bWidth:300,gsW:'3',nodes:2});
  expect(result.accepted).toEqual({parent:true,hidden:false,display:'inline-block',priority:'important',color:'red',nodes:3});
  expect(result.destroyed).toEqual({parent:true,...result.originalD});
});

for (const height of [2, 3]) for (const reverse of [false, true]) test(`bounded resize tries wide-first fallback without input-order rejection h=${height} ${reverse} @firefox-parity`, async ({ page }) => {
  await page.goto('/browser-probe.html');
  const result = await page.evaluate(async ({url, reverse, height}) => {
    const { createDashboardGridAdapter } = await import(/* @vite-ignore */ url);
    const { createDashboardLayoutState, resizeDashboardWidget } = await import(/* @vite-ignore */ url.replace('gridstack/adapter.ts','core/layout-state.ts'));
    const widgets = [{id:'a',layout:{id:'a',x:1,y:0,w:1,h:height}},{id:'b',layout:{id:'b',x:2,y:0,w:2,h:2}}];
    if (reverse) widgets.reverse();
    const state = createDashboardLayoutState({columns:4,widgets});
    const element = document.createElement('section'); element.className='grid-stack comins-grid-layout';element.style.width='600px';
    widgets.forEach(widget=>{ const item=document.createElement('article');item.className='grid-stack-item';item.dataset.widgetId=widget.id;item.setAttribute('gs-id',widget.id);item.innerHTML='<div class="grid-stack-item-content">owned</div>';element.append(item); });
    document.body.append(element);
    const options={columns:4,widgets:state.widgets,engineOptions:{maxRow:height,animate:false}};
    const adapter=createDashboardGridAdapter(element,options);
    const next=resizeDashboardWidget(state,'b',{w:3,h:2});
    adapter.sync({...options,widgets:next.widgets});
    const snapshot=adapter.commit();adapter.destroy();element.remove();return snapshot;
  },{url:adapterUrl,reverse,height});
  expect(result.widgets.find((w:{id:string})=>w.id==='a')).toMatchObject({x:0,y:0,w:1,h:height});
  expect(result.widgets.find((w:{id:string})=>w.id==='b')).toMatchObject({x:1,y:0,w:3,h:2});
});
