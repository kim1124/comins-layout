import { expect, test } from "@playwright/test";
import type { DashboardGridStack } from "../../../src";
import { openDashboardFixture } from "../framework-fixtures";
import legacy from "../../vitest/fixtures/legacy-state-0.2.2.json" with { type: "json" };
import rendererBaseline from "../../vitest/fixtures/legacy-renderer-13.json" with { type: "json" };
import { performTouchGesture } from "../touch-gesture";

for (const framework of ["react", "vue"] as const) {
  test(`${framework}: legacy borrowed engine options, methods and JSON remain usable @firefox-parity`, async ({ page }) => {
    const errors: string[] = [];
    page.on("pageerror", error => errors.push(error.message));
    await openDashboardFixture(page, framework);
    const result = await page.locator('[data-testid="dashboard-grid"]').first().evaluate(element => {
      const grid = (element as HTMLElement & { gridstack: DashboardGridStack }).gridstack;
      const original = grid.getFloat();
      const sameInstance = grid.margin(8).float(true) === grid;
      const saved = grid.save(false, true);
      if (Array.isArray(saved)) throw new Error("Expected grid options");
      const legacy = { float: false };
      grid.updateOptions(legacy);
      const updated = grid.getFloat();
      grid.opts.float = true;
      const optionWrite = grid.getFloat();
      grid.engine.float = false;
      const engineWrite = grid.getFloat();
      grid.float(original);
      return { sameInstance, savedFloat: saved.float, savedMode: saved.mode, updated, optionWrite, engineWrite, input: legacy };
    });
    expect(result).toEqual({ sameInstance: true, savedFloat: true, updated: false, optionWrite: true, engineWrite: false, input: { float: false } });
    expect(errors).toEqual([]);
  });

  test(`${framework}: old state metadata and column caches survive engine commits @firefox-parity`, async ({ page }) => {
    await openDashboardFixture(page, framework);
    const grid = page.locator('[data-testid="dashboard-grid"]').first();
    const json = page.getByLabel("전체 상태 및 컬럼 캐시 JSON", { exact: true });
    const save = page.getByRole("button", { name: framework === "react" ? "전체 상태 저장" : "Save state", exact: true });
    // float는 저장 schema에 포함되지 않는다. 좌표 자체를 비교할 때 packing을 명시적으로 끈다.
    await grid.evaluate(element => (element as HTMLElement & { gridstack: DashboardGridStack }).gridstack.float(true));
    for (const fixture of legacy.cases.filter(item => item.name !== "geometry-only")) {
      // 겹치는 legacy 최대화 상태는 13도 보정하므로 실측한 이전 renderer를 기준으로 한다.
      const expected = rendererBaseline.cases.find(item => item.name === fixture.name)!.state;
      await json.fill(JSON.stringify(fixture.snapshot));
      await page.getByRole("button", { name: "전체 상태 복원", exact: true }).click();
      await expect.poll(() => grid.evaluate(element => {
        const engine = (element as HTMLElement & { gridstack: DashboardGridStack }).gridstack;
        return engine.engine.nodes.map(({ id, x, y, w, h }) => ({ id, x, y, w, h })).sort((a, b) => a.id!.localeCompare(b.id!));
      }), { message: fixture.name }).toEqual(expected.widgets.map(widget => widget.layout).sort((a, b) => a.id.localeCompare(b.id)));
      await save.click();
      expect(JSON.parse(await json.inputValue()), fixture.name).toEqual(expected);
    }
    const columns = page.getByRole("combobox", { name: "컬럼 선택", exact: true });
    await columns.selectOption("6");
    await expect(grid).toHaveAttribute("data-columns", "6");
    await columns.selectOption("12");
    await expect(grid).toHaveAttribute("data-columns", "12");
    await save.click();
    expect(JSON.parse(await json.inputValue())).toEqual(rendererBaseline.afterColumnRoundtrip);
  });

  test(`${framework}: API update honors maxRow and retains synchronized geometry @firefox-parity`, async ({ page }) => {
    await openDashboardFixture(page, framework);
    const grid = page.locator('[data-testid="dashboard-grid"]').first();
    const json = page.getByLabel("전체 상태 및 컬럼 캐시 JSON", { exact: true });
    const widgets = [0, 1].map(index => ({ id: `bounded-${index}`, layout: { id: `bounded-${index}`, x: index * 6, y: 0, w: 6, h: 2 } }));
    await json.fill(JSON.stringify({ columns: 12, widgets }));
    await page.getByRole("button", { name: "전체 상태 복원", exact: true }).click();
    await expect(grid.locator('[data-widget-id="bounded-0"]')).toBeVisible();
    const result = await grid.evaluate(element => {
      const engine = (element as HTMLElement & { gridstack: DashboardGridStack }).gridstack;
      engine.updateOptions({ maxRow: 2 });
      const item = engine.engine.nodes.find(node => node.id === "bounded-0")!.el!;
      engine.update(item, { w: 12, h: 2 });
      return engine.engine.nodes.map(({ id, x, y, w, h }) => ({ id, x, y, w, h })).sort((a, b) => a.id!.localeCompare(b.id!));
    });
    expect(result).toEqual(widgets.map(widget => widget.layout));
    await page.getByRole("button", { name: framework === "react" ? "전체 상태 저장" : "Save state", exact: true }).click();
    expect(JSON.parse(await json.inputValue()).widgets.map((widget: { layout: unknown }) => widget.layout)).toEqual(result);
  });

  test(`${framework}: quick touch swipe does not drag, and a held touch still works @mobile-touch`, async ({ page }) => {
    await openDashboardFixture(page, framework);
    const widget = page.locator('[data-testid="dashboard-grid"]').first().locator(":scope > .grid-stack-item").first();
    const title = widget.locator(".comins-grid-layout-widget__title");
    const layout = () => widget.evaluate(element => ["x", "y", "w", "h"].map(key => element.getAttribute(`data-layout-${key}`)));
    const before = await layout();
    await title.scrollIntoViewIfNeeded();
    const box = (await title.boundingBox())!;
    const start = { id: 1, x: box.x + box.width / 2, y: box.y + box.height / 2 };
    const session = await page.context().newCDPSession(page);
    try {
      await session.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [start] });
      await session.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ ...start, y: start.y - 40 }] });
      await session.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    } finally {
      await session.detach();
    }
    expect(await layout()).toEqual(before);
    await expect(page.locator(".ui-draggable-armed, .ui-resizable-armed")).toHaveCount(0);
    await performTouchGesture(page, widget.locator(".ui-resizable-se"), { x: 0, y: 80 });
    await expect.poll(layout).not.toEqual(before);
  });
}

test("Vue releases a touch interrupted by KeepAlive and accepts the next gesture @mobile-touch", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", error => errors.push(error.message));
  await page.goto("/vue.html?example=__test__/lifecycle");
  await expect(page.locator('[data-test="engine-count"]')).toHaveText("1");
  const title = page.locator('[data-widget-id="a"] .comins-grid-layout-widget__title');
  await title.scrollIntoViewIfNeeded();
  const box = (await title.boundingBox())!;
  const start = { id: 1, x: box.x + box.width / 2, y: box.y + box.height / 2 };
  const session = await page.context().newCDPSession(page);
  try {
    await session.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [start] });
    await expect(page.locator(".ui-draggable-armed")).toHaveCount(1);
    await session.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ ...start, x: start.x + 16 }] });
    // 소비자가 조작 도중 컴포넌트를 해제하는 수명주기를 발생시킨다.
    await page.getByRole("button", { name: "Toggle active", exact: true }).evaluate((button: HTMLButtonElement) => button.click());
    await expect(page.locator('[data-test="engine-count"]')).toHaveText("0");
    await session.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  } finally {
    await session.detach();
  }
  await page.getByRole("button", { name: "Toggle active", exact: true }).click();
  await expect(page.locator('[data-test="engine-count"]')).toHaveText("1");
  const widget = page.locator('[data-widget-id="a"]');
  const before = await widget.getAttribute("gs-x");
  await performTouchGesture(page, title, { x: 80, y: 0 });
  await expect.poll(() => widget.getAttribute("gs-x")).not.toBe(before);
  expect(errors).toEqual([]);
});
