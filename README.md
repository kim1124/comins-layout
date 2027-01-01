# Comins Layout

[한국어 가이드](https://github.com/kim1124/comins-layout/blob/main/docs/ko/01-quick-start.md) · [English guide](https://github.com/kim1124/comins-layout/blob/main/docs/user/01-quick-start.md) · [Changelog](https://github.com/kim1124/comins-layout/blob/main/CHANGELOG.md) · [Comins website](https://comins-website.vercel.app/ko/)

<a href="https://comins-website.vercel.app/ko/"><img src="https://raw.githubusercontent.com/kim1124/comins-layout/main/example/public/comins-symbol.svg" width="64" height="64" alt="Comins brand website" /></a>

[![npm version](https://img.shields.io/npm/v/comins-grid-layout.svg)](https://www.npmjs.com/package/comins-grid-layout)
![TypeScript types](https://img.shields.io/badge/TypeScript-types%20included-3178C6?logo=typescript&logoColor=white)
[![Verify](https://github.com/kim1124/comins-layout/actions/workflows/verify.yml/badge.svg?branch=main)](https://github.com/kim1124/comins-layout/actions/workflows/verify.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](https://github.com/kim1124/comins-layout/blob/main/LICENSE)

`comins-grid-layout` builds draggable, resizable dashboards with GridStack 13.
Its React and Vue renderers display widgets from application state. Core provides framework-independent helpers for managing and serializing that state.

**Keywords:** dashboard, grid layout, GridStack, drag and drop, widget resizing, responsive columns, layout persistence, grid transfer, external drop targets, lazy rendering, React, Vue, TypeScript

## Demo

![Palette and grid transfer between controlled dashboards](https://raw.githubusercontent.com/kim1124/comins-layout/main/docs/assets/comins-grid-layout-transfer.gif)

![Responsive columns with per-column layout persistence](https://raw.githubusercontent.com/kim1124/comins-layout/main/docs/assets/comins-grid-layout-responsive-persistence.gif)

Recorded with the React renderer in 0.3.2.

## What's new in 0.3.3

- **Authored width limits survive column changes.** `widget.layout` keeps its `minW`/`maxW` after switching to fewer columns; each column count applies them clamped to its own count.
- Column layout snapshots can carry an optional `authoredWidthLimits` field. Snapshots without it restore as before; strict schemas that reject unknown keys must allow it.
- Editing only `minW` or only `maxW` keeps the other authored value.
- Grid-to-grid transfer uses the limits applied at the source grid's column count.
- Published type declarations resolve with `moduleResolution: "NodeNext"` as well as `"Bundler"`.

See the [0.3.3 release notes](https://github.com/kim1124/comins-layout/blob/main/CHANGELOG.md#033).

## Installation

**React 18 or 19**

```bash
npm install comins-grid-layout react react-dom
```

**Vue 3.5+**

```bash
npm install comins-grid-layout vue@^3.5
```

| Entry | Use |
| --- | --- |
| `comins-grid-layout` or `comins-grid-layout/react` | React component and hook |
| `comins-grid-layout/vue` | Vue component and composables |
| `comins-grid-layout/core` | State helpers and types without renderer or DOM imports |
| `comins-grid-layout/styles.css` | Shared widget styles |

Import GridStack CSS and the package CSS once in the client bundle.

## Quick Start

### React

```tsx
import { DashboardGrid, useDashboardGrid } from "comins-grid-layout/react";
import "gridstack/dist/gridstack.min.css";
import "comins-grid-layout/styles.css";

export function DashboardPage() {
  const dashboard = useDashboardGrid({
    initialColumns: 12,
    initialWidgets: [
      {
        id: "sales",
        title: "Sales",
        layout: { id: "sales", x: 0, y: 0, w: 3, h: 2 },
      },
    ],
  });

  return (
    <DashboardGrid
      widgets={dashboard.widgets}
      columns={dashboard.columns}
      refreshKey={dashboard.refreshVersion}
      onLayoutCommit={dashboard.commands.applyLayoutSnapshot}
      onRestoreWidget={dashboard.commands.restoreWidget}
      onRemoveWidget={dashboard.commands.removeWidget}
      renderWidget={(widget) => widget.title}
    />
  );
}
```

Use the same ID for the widget and its layout. Write back the snapshot from `onLayoutCommit` to keep layout changes.

Widget IDs must be unique within the grid. Layout fields `x`, `y`, `w`, and `h` must be finite numbers. See [controlled state](https://github.com/kim1124/comins-layout/blob/main/docs/user/02-controlled-state-and-crud.md).

### Vue

Import `DashboardGrid` and `useDashboardGrid` from `comins-grid-layout/vue`. Bind `@layout-commit` to `commands.applyLayoutSnapshot` from `useDashboardGrid` to keep layout changes.
See the [Core and Vue guide](https://github.com/kim1124/comins-layout/blob/main/docs/user/15-core-and-vue.md) for the full example, slots, responsive state, and lifecycle.

## Features

- **[State commands](https://github.com/kim1124/comins-layout/blob/main/docs/user/02-controlled-state-and-crud.md):** add, update, resize, restore, remove, [arrange, and reset](https://github.com/kim1124/comins-layout/blob/main/docs/user/04-columns-arrange-and-reset.md) widgets.
- **[Pointer and touch](https://github.com/kim1124/comins-layout/blob/main/docs/user/03-widget-interactions-and-actions.md):** drag and resize, with [resize notifications](https://github.com/kim1124/comins-layout/blob/main/docs/user/10-events-and-content-resize.md) for charts, tables, and canvases.
- **[Responsive columns](https://github.com/kim1124/comins-layout/blob/main/docs/user/06-responsive-layouts.md):** switch among 1–12 columns, and [save layouts per column](https://github.com/kim1124/comins-layout/blob/main/docs/user/05-persistence.md).
- **[Palette and grid transfer](https://github.com/kim1124/comins-layout/blob/main/docs/user/08-palette-and-grid-transfer.md):** copy widgets from a palette, move or copy them between grids, or report drops on [your own HTML](https://github.com/kim1124/comins-layout/blob/main/docs/user/07-external-drop-targets.md).
- **Sizing and engine access:** size height to content with [engine options](https://github.com/kim1124/comins-layout/blob/main/docs/user/11-engine-options.md), [defer content mounting](https://github.com/kim1124/comins-layout/blob/main/docs/user/09-lazy-rendering.md), and use the [advanced handle](https://github.com/kim1124/comins-layout/blob/main/docs/user/12-advanced-gridstack-access.md) for engine queries.

## Browser support and limits

- Desktop Chromium and representative Firefox and mobile Chromium touch scenarios are automated. Safari and branded Edge require consumer testing.
- Use a browser client boundary in SSR frameworks. The Vue renderer supports CSR only.
- Moving and resizing use pointer or touch. Use state commands to provide keyboard placement or resizing.
- The package has no virtualization, and native dynamic sub-grids and raw GridStack CRUD fall outside controlled state.
- The package makes no runtime network requests and loads no remote assets.
- Deprecated `0.2.x` lifecycle aliases still work. Their removal is deferred to a future version.

See [styling, accessibility, and boundaries](https://github.com/kim1124/comins-layout/blob/main/docs/user/13-styling-accessibility-and-boundaries.md) for details.

## Documentation

- [Documentation index](https://github.com/kim1124/comins-layout/blob/main/docs/README.md) · [English guides](https://github.com/kim1124/comins-layout/tree/main/docs/user) · [한국어 가이드](https://github.com/kim1124/comins-layout/tree/main/docs/ko) · [Component API reference](https://github.com/kim1124/comins-layout/blob/main/docs/03-component-api-draft.md)
- If you are upgrading from 0.3.0 or earlier, read the [0.3.1 migration notes](https://github.com/kim1124/comins-layout/blob/main/CHANGELOG.md#031) before restoring saved layouts.

The npm package includes the documentation index, both guide sets, and the API reference.

## Run the Playground locally

Run these commands from a source checkout.

```bash
npm install
npm run dev
```

Open `http://127.0.0.1:6001/docs/getting-started`, or `/api` for live API examples.
See the [Playground guide](https://github.com/kim1124/comins-layout/blob/main/docs/user/14-playground.md).

## Development

Run `npm run verify` for the package baseline. The [Playground guide](https://github.com/kim1124/comins-layout/blob/main/docs/user/14-playground.md#development-and-verification)
lists individual checks and the publication gate.

## License and support

[MIT](https://github.com/kim1124/comins-layout/blob/main/LICENSE) · [Third-party notices](https://github.com/kim1124/comins-layout/blob/main/THIRD_PARTY_NOTICES.md) ·
[Issues](https://github.com/kim1124/comins-layout/issues) ·
[Security policy](https://github.com/kim1124/comins-layout/blob/main/SECURITY.md) ·
[Report a vulnerability](https://github.com/kim1124/comins-layout/security/advisories/new)

Runtime and peer dependencies remain external to the bundle. This project is independent of GridStack.
