import type { Locator, Page } from "@playwright/test";

export async function startDashboardPointerDrag(page: Page, source: Locator, start: { x: number; y: number }) {
  const palette = await source.evaluate(element => !element.closest(".grid-stack"));
  await page.mouse.move(start.x, start.y);
  await page.mouse.down();
  if (!palette || page.context().browser()?.browserType().name() !== "chromium") return;

  // GridStack 14의 CustomEvent('dragstart')를 Playwright가 HTML DnD로 오인한다.
  // 첫 4px만 실제 CDP 마우스 입력으로 보낸 뒤 일반 mouse 경로를 계속 사용한다.
  // 이벤트를 차단하거나 엔진/상태를 변경하지 않는다.
  const session = await page.context().newCDPSession(page);
  try {
    await session.send("Input.dispatchMouseEvent", {
      type: "mouseMoved", x: start.x + 4, y: start.y, button: "left", buttons: 1,
    });
  } finally {
    await session.detach();
  }
}
