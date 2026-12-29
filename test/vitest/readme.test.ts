import { existsSync, readFileSync, statSync } from "node:fs";
import { describe, expect, it } from "vitest";

import {
  dashboardGridCommandNames,
  dashboardGridHandleNames,
  dashboardGridPropNames,
  publicDocTypeContract,
} from "./public-doc-contract";
import { inspectReadmeGif } from "../../scripts/inspect-readme-gif.mjs";

const readme = readFileSync("README.md", "utf8");
const apiContent = readFileSync("example/src/docs/content.tsx", "utf8");
const guideFiles = {
  state: "02-controlled-state-and-crud.md",
  interactions: "03-widget-interactions-and-actions.md",
  persistence: "05-persistence.md",
  responsive: "06-responsive-layouts.md",
  externalDrop: "07-external-drop-targets.md",
  transfer: "08-palette-and-grid-transfer.md",
  lazy: "09-lazy-rendering.md",
  engine: "11-engine-options.md",
  advanced: "12-advanced-gridstack-access.md",
  boundaries: "13-styling-accessibility-and-boundaries.md",
  playground: "14-playground.md",
  vue: "15-core-and-vue.md",
} as const;
const guide = (file: string, language: "user" | "ko" = "user") =>
  readFileSync(`docs/${language}/${file}`, "utf8");
const guideBase = "https://github.com/kim1124/comins-layout/blob/main/docs/user/";
const rawBase = "https://raw.githubusercontent.com/kim1124/comins-layout/main/";
const legacyGifPath = "docs/assets/comins-grid-layout-demo.gif";
const featureGifs = [
  {
    path: "docs/assets/comins-grid-layout-transfer.gif",
    marker: "Palette and grid transfer between controlled dashboards",
    file: guideFiles.transfer,
    inReadme: true,
  },
  {
    path: "docs/assets/comins-grid-layout-external-drop.gif",
    marker: "External HTML drop target with consumer-owned state removal",
    file: guideFiles.externalDrop,
    inReadme: false,
  },
  {
    path: "docs/assets/comins-grid-layout-responsive-persistence.gif",
    marker: "Responsive columns with per-column layout persistence",
    file: guideFiles.responsive,
    inReadme: true,
  },
  {
    path: "docs/assets/comins-grid-layout-lazy-rendering.gif",
    marker: "React widget content rendering after lazy-scroll intersection",
    file: guideFiles.lazy,
    inReadme: false,
  },
  {
    path: "docs/assets/comins-grid-layout-content-sizing.gif",
    marker: "Widget content height growing and shrinking with synchronized React state",
    file: guideFiles.engine,
    inReadme: false,
  },
] as const;

describe("consumer README", () => {
  it("contains the required badges, demo, and consumer sections in order", () => {
    for (const marker of [
      "img.shields.io/npm/v/comins-grid-layout",
      "TypeScript-types%20included",
      "actions/workflows/verify.yml/badge.svg?branch=main",
      "License-MIT",
    ]) expect(readme).toContain(marker);

    const { version } = JSON.parse(readFileSync("package.json", "utf8"));
    const headings = [
      "## Demo",
      `## What's new in ${version}`,
      "## Installation",
      "## Quick Start",
      "### React",
      "### Vue",
      "## Features",
      "## Browser support and limits",
      "## Documentation",
      "## Run the Playground locally",
      "## Development",
      "## License and support",
    ];
    const positions = headings.map((heading) => readme.indexOf(heading));
    expect(positions.every((position) => position >= 0)).toBe(true);
    expect(positions).toEqual([...positions].sort((left, right) => left - right));

    const movedSections = [
      [guideFiles.vue, "## Vue installation and minimal controlled grid"],
      [guideFiles.state, "## Widget model"],
      [guideFiles.state, "## DashboardGrid props"],
      [guideFiles.state, "## useDashboardGrid commands"],
      [guideFiles.interactions, "## Compatibility aliases"],
      [guideFiles.externalDrop, "# External Drop Targets"],
      [guideFiles.transfer, "# Palette and Grid Transfer"],
      [guideFiles.engine, "# Engine Options"],
      [guideFiles.responsive, "# Responsive Layouts"],
      [guideFiles.lazy, "# Lazy Rendering"],
      [guideFiles.advanced, "# Advanced GridStack Access"],
      [guideFiles.persistence, "# Persistence"],
      [guideFiles.boundaries, "# Styling, Accessibility, and Boundaries"],
      [guideFiles.boundaries, "## Supported and unsupported boundaries"],
    ] as const;
    for (const [file, heading] of movedSections) {
      expect(readme).toContain(`${guideBase}${file}`);
      expect(guide(file)).toContain(`${heading}\n`);
    }
  });

  it("places the local demo command in the Playground section after module installation", () => {
    const installationStart = readme.indexOf("## Installation");
    const quickStart = readme.indexOf("## Quick Start");
    const installation = readme.slice(installationStart, quickStart);

    expect(installation).toContain("npm install comins-grid-layout react react-dom");
    const playgroundStart = readme.indexOf("## Run the Playground locally");
    const developmentStart = readme.indexOf("## Development");
    const playground = readme.slice(playgroundStart, developmentStart);

    expect(quickStart).toBeLessThan(playgroundStart);
    expect(playground).toContain("npm run dev");
    expect(playground).toContain("http://127.0.0.1:6001/docs/getting-started");
  });

  it("documents every public prop, command, and advanced handle method in the linked guides", () => {
    expect(publicDocTypeContract).toEqual([true, true, true]);
    for (const language of ["user", "ko"] as const) {
      const state = guide(guideFiles.state, language);
      const props = state + guide(guideFiles.interactions, language);
      const advanced = guide(guideFiles.advanced, language);
      for (const name of dashboardGridPropNames) expect(props).toContain(`\`${name}\``);
      for (const name of dashboardGridCommandNames) expect(state).toContain(`\`${name}\``);
      for (const name of dashboardGridHandleNames) expect(advanced).toContain(`\`${name}\``);
    }
  });

  it("keeps the in-app API reference complete against the same public inventory", () => {
    for (const name of [
      ...dashboardGridPropNames,
      ...dashboardGridCommandNames,
      ...dashboardGridHandleNames,
    ]) expect(apiContent).toContain(name);
  });

  it("keeps deprecated aliases out of canonical TSX examples", () => {
    const tsxExamples = [...readme.matchAll(/```tsx\n([\s\S]*?)```/g)]
      .map((match) => match[1] ?? "")
      .join("\n");
    for (const name of [
      "onWidgetDragStart",
      "onWidgetDragStop",
      "onWidgetResizeStart",
      "onWidgetResizeStop",
      "onWidgetHeaderDoubleClick",
    ]) expect(tsxExamples).not.toContain(name);
    expect(tsxExamples).not.toMatch(/engineOptions=\{\{[^}]*lazyLoad/s);
  });

  it("documents transfer, lazy rendering, deprecation, and browser boundaries", () => {
    const transfer = guide(guideFiles.transfer);
    for (const text of [
      "fail-closed",
      "insertDashboardWidgetAtLayout",
      "transferDashboardWidget",
    ]) expect(transfer).toContain(text);
    const lazy = guide(guideFiles.lazy);
    for (const text of [
      "IntersectionObserver",
      "does not delay React-owned widget content",
      "no skeleton/loading-state API",
    ]) expect(lazy).toContain(text);
    expect(readme).toContain("removal is deferred to a future version");
    expect(guide(guideFiles.boundaries)).toContain("branded Edge is not directly certified");
  });

  it("documents the per-column persistence and controlled GridStack contracts", () => {
    const persistence = guide(guideFiles.persistence);
    for (const text of [
      "DashboardColumnLayoutSnapshot",
      "DashboardLayoutsByColumn",
      "layoutsByColumn",
      "active columns' layout-only snapshot",
      "complete state snapshot",
      "Legacy snapshots",
      "12 -> 6 -> 12",
    ]) expect(persistence).toContain(text);
    const advanced = guide(guideFiles.advanced);
    for (const text of [
      "escape hatch",
      "raw GridStack add/remove/destroy",
    ]) expect(advanced).toContain(text);
  });

  it("keeps current-feature animations within the GIF contract", async () => {
    expect(existsSync(legacyGifPath)).toBe(false);
    expect(readme).not.toContain(legacyGifPath.split("/").at(-1));

    for (const { marker, path, file, inReadme } of featureGifs) {
      const fileName = path.split("/").at(-1)!;
      expect(guide(file)).toContain(`![${marker}](../assets/${fileName})`);
      const koreanImages = [...guide(file, "ko").matchAll(/!\[[^\]]+\]\(([^)]+)\)/gu)];
      expect(koreanImages.map((match) => match[1])).toContain(`../assets/${fileName}`);
      if (inReadme) {
        expect(readme).toContain(`![${marker}](${rawBase}${path})`);
      } else {
        expect(readme).not.toContain(fileName);
      }
      expect(existsSync(path), `${path} must exist`).toBe(true);
      if (!existsSync(path)) continue;
      const header = readFileSync(path).subarray(0, 6).toString("ascii");
      expect(["GIF87a", "GIF89a"]).toContain(header);
      expect(statSync(path).size).toBeLessThanOrEqual(5 * 1024 * 1024);
      const metadata = await inspectReadmeGif(path);
      expect(metadata.width).toBeLessThanOrEqual(960);
      expect(metadata.height).toBeLessThanOrEqual(720);
      expect(metadata.duration).toBeLessThanOrEqual(12);
      expect(metadata.frameCount).toBeGreaterThan(1);
      expect(metadata.loopCount).toBe(0);
    }
  });
});
