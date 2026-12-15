# comins-grid-layout

<a href="https://comins-website.vercel.app/ko/"><img src="https://raw.githubusercontent.com/kim1124/comins-layout/main/example/public/comins-symbol.svg" width="64" height="64" alt="Comins brand website" /></a>

[Comins Brand](https://comins-website.vercel.app/ko/)

[![npm version](https://img.shields.io/npm/v/comins-grid-layout.svg)](https://www.npmjs.com/package/comins-grid-layout)
![TypeScript types](https://img.shields.io/badge/TypeScript-types%20included-3178C6?logo=typescript&logoColor=white)
[![Verify](https://github.com/kim1124/comins-layout/actions/workflows/verify.yml/badge.svg?branch=main)](https://github.com/kim1124/comins-layout/actions/workflows/verify.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](https://github.com/kim1124/comins-layout/blob/main/LICENSE)

`comins-grid-layout` builds draggable, resizable dashboards with GridStack 13.
Use the React or Vue renderer to display widgets and keep layout state in your
application. The framework-independent Core exposes serializable state helpers.

This README covers `0.3.1`. See the [release notes](https://github.com/kim1124/comins-layout/blob/main/CHANGELOG.md#031)
for version changes and migration details. The npm package includes the guide index
at `docs/README.md`, English and Korean guides in `docs/user` and `docs/ko`, and the
component API reference in `docs/03-component-api-draft.md`.

## Installation

Install the package and the peers for your renderer.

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

Import GridStack CSS and the package CSS once in the client bundle, as shown
below. React and Vue are optional peers. Install the renderer's own framework
without needing the other one.

## Quick start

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

Use the same ID for the widget and its layout. Apply `onLayoutCommit` to retain
changes made through grid interactions.

### Vue

```vue
<script setup lang="ts">
import { DashboardGrid, useDashboardGrid } from "comins-grid-layout/vue";
import "gridstack/dist/gridstack.min.css";
import "comins-grid-layout/styles.css";

const { widgets, columns, commands, refreshVersion } = useDashboardGrid({
  initialColumns: 12,
  initialWidgets: [
    {
      id: "sales",
      title: "Sales",
      layout: { id: "sales", x: 0, y: 0, w: 3, h: 2 },
    },
  ],
});
</script>

<template>
  <DashboardGrid
    :widgets="widgets"
    :columns="columns"
    :refresh-key="refreshVersion"
    @layout-commit="commands.applyLayoutSnapshot"
    @restore-widget="commands.restoreWidget"
    @remove-widget="commands.removeWidget"
  >
    <template #default="{ widget }">{{ widget.title }}</template>
  </DashboardGrid>
</template>
```

Bind `@columns-change="commands.setColumns"` when using responsive columns.
The [Core and Vue guide](https://github.com/kim1124/comins-layout/blob/main/docs/user/15-core-and-vue.md) covers slots,
responsive state, and lifecycle.

## Features

- Add, update, resize, restore, remove, arrange, and reset widgets through state commands.
- Drag and resize with desktop pointer or mobile touch input. Schedule pixel resize notifications for charts, tables, and canvases.
- Switch among 1–12 columns manually or by responsive width. Save the active geometry with `serializeLayout` or include the visited column layouts with `serializeState`.
- Copy widgets from a palette or move and copy between controlled grids. Report drops on application-owned HTML for the consumer to handle.
- Size widget height to content, defer the initial widget content mount, and tune supported GridStack options. Use the advanced handle for engine-level queries and controlled commits.
- The Chromium resource gate covers 100 widgets and repeated runtime column changes.

### Palette and grid transfer

![Palette and grid transfer between controlled dashboards](https://raw.githubusercontent.com/kim1124/comins-layout/main/docs/assets/comins-grid-layout-transfer.gif)

### Responsive columns with layout persistence

![Responsive columns with per-column layout persistence](https://raw.githubusercontent.com/kim1124/comins-layout/main/docs/assets/comins-grid-layout-responsive-persistence.gif)

## Current boundaries

- Use a browser client boundary in SSR frameworks. The Vue renderer supports CSR. React and Vue are the supported renderers.
- Widget movement and resizing use pointer or touch. Header action buttons support keyboard input. Use public state commands to provide keyboard placement or resizing.
- Desktop Chromium and representative Firefox and mobile Chromium touch scenarios are automated. Safari and branded Edge require consumer testing.
- Content deferral keeps widget geometry mounted and retains content after its first mount. The package has no virtualization or loading-state UI.
- External HTML drops require same-document light DOM. Use explicit controlled components for nested grids. Native dynamic sub-grids and raw GridStack CRUD fall outside controlled state.
- Storage, authentication, and telemetry are application responsibilities. The package makes no runtime network requests and loads no remote assets.
- Deprecated `0.2.x` lifecycle aliases retain their behavior in `0.3.0`. Their removal is deferred to a future version.

## Documentation

The repository provides [complete English guides](https://github.com/kim1124/comins-layout/tree/main/docs/user) and [matching Korean guides](https://github.com/kim1124/comins-layout/tree/main/docs/ko). Start with the [Quick Start guide](https://github.com/kim1124/comins-layout/blob/main/docs/user/01-quick-start.md), then use the topic guide that matches the feature.

| Topic | Guide |
| --- | --- |
| Widget model, React props, and state commands | [Controlled state and CRUD](https://github.com/kim1124/comins-layout/blob/main/docs/user/02-controlled-state-and-crud.md) |
| Widget actions and lifecycle | [Interactions and actions](https://github.com/kim1124/comins-layout/blob/main/docs/user/03-widget-interactions-and-actions.md) |
| Columns and arrange | [Columns, arrange, and reset](https://github.com/kim1124/comins-layout/blob/main/docs/user/04-columns-arrange-and-reset.md) |
| Complete serializable snapshots | [Persistence](https://github.com/kim1124/comins-layout/blob/main/docs/user/05-persistence.md) |
| Responsive columns | [Responsive layouts](https://github.com/kim1124/comins-layout/blob/main/docs/user/06-responsive-layouts.md) |
| Grid → HTML release | [External drop targets](https://github.com/kim1124/comins-layout/blob/main/docs/user/07-external-drop-targets.md) |
| Palette and grid → grid transfer | [Palette and grid transfer](https://github.com/kim1124/comins-layout/blob/main/docs/user/08-palette-and-grid-transfer.md) |
| React content deferral | [Lazy rendering](https://github.com/kim1124/comins-layout/blob/main/docs/user/09-lazy-rendering.md) |
| Event selection and content resize | [Events and content resize](https://github.com/kim1124/comins-layout/blob/main/docs/user/10-events-and-content-resize.md) |
| Supported GridStack mapping | [Engine options](https://github.com/kim1124/comins-layout/blob/main/docs/user/11-engine-options.md) |
| Engine escape hatch | [Advanced GridStack access](https://github.com/kim1124/comins-layout/blob/main/docs/user/12-advanced-gridstack-access.md) |
| CSS, accessibility, and support | [Styling and boundaries](https://github.com/kim1124/comins-layout/blob/main/docs/user/13-styling-accessibility-and-boundaries.md) |
| Executable examples | [Playground](https://github.com/kim1124/comins-layout/blob/main/docs/user/14-playground.md) |
| Core, Vue, and React-to-Vue mapping | [Core and Vue](https://github.com/kim1124/comins-layout/blob/main/docs/user/15-core-and-vue.md) |

## Playground

### Run the demo

From a source checkout, install dependencies and start the local examples.

```bash
npm install
npm run dev
```

Open `http://127.0.0.1:6001/docs/getting-started` or
`http://127.0.0.1:6001/examples/widget/basic/react`. Use the React/Vue tabs to
switch renderers, or open `/api` for live API examples.

## Development

Run `npm run verify` for the package baseline. The [Playground guide](https://github.com/kim1124/comins-layout/blob/main/docs/user/14-playground.md#development-and-verification)
lists individual checks and the publication gate.

## State validation in 0.3.1

Initial/restored widget IDs must be unique, and layout coordinates/dimensions must be finite numbers (`RangeError` otherwise). Finite decimal rounding remains supported. Adding an existing ID replaces that widget; explicit insertion returns `duplicate-id`. See the [controlled state guide](https://github.com/kim1124/comins-layout/blob/main/docs/user/02-controlled-state-and-crud.md) for bounded placement, one-column persistence and `maxRow` correction behavior.

## Verification and security

Report vulnerabilities through [GitHub Private Vulnerability Reporting](https://github.com/kim1124/comins-layout/security/advisories/new).
See the [security policy](https://github.com/kim1124/comins-layout/blob/main/SECURITY.md), [changelog](https://github.com/kim1124/comins-layout/blob/main/CHANGELOG.md),
and [example source](https://github.com/kim1124/comins-layout/tree/main/example).

## License

[MIT](https://github.com/kim1124/comins-layout/blob/main/LICENSE). See [Third-Party Notices](https://github.com/kim1124/comins-layout/blob/main/THIRD_PARTY_NOTICES.md)
for SPDX identifiers and upstream licenses. Runtime and peer dependencies
remain external to the bundle. This project is independent of GridStack.
