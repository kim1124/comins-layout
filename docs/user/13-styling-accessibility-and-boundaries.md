# Styling, Accessibility, and Boundaries

Import both stylesheets once. Package rules are scoped under `.comins-grid-layout` and do not apply a global reset.

```tsx
import "gridstack/dist/gridstack.min.css";
import "comins-grid-layout/styles.css";

export function BrandedDashboard() {
  return (
    <div className="brand-dashboard">
      <DashboardGrid
        className="brand-dashboard__grid"
        widgets={dashboard.widgets}
        actionLabels={{ restore: "Restore", remove: "Delete" }}
        onLayoutCommit={dashboard.commands.applyLayoutSnapshot}
        renderWidget={(widget) => widget.title}
      />
    </div>
  );
}
```

Override package variables on a local container. Common variables include `--comins-grid-layout-accent`, `--comins-grid-layout-border`, `--comins-grid-layout-surface`, `--comins-grid-layout-text`, `--comins-grid-layout-radius`, `--comins-grid-layout-shadow`, and `--comins-grid-layout-header-min-height`.

Built-in action buttons are keyboard-operable and use the widget title plus `actionLabels` for accessible names. When `renderWidgetActions` replaces them, supply button semantics, keyboard behavior, focus indicators, and labels. Widget move/resize is pointer/touch only; the package does not provide keyboard movement or resizing.

## Supported and unsupported boundaries

- React and React DOM `>=18 <20` and Vue `>=3.5 <4` are optional peer dependencies. Type declarations are included.
- Desktop Chrome is automated; representative Firefox and mobile Chromium touch scenarios are covered. Branded Edge and Safari are not directly certified and require consumer validation.
- SSR frameworks require a client boundary. There are no Next.js-only APIs.
- Explicit nested `DashboardGrid` composition is supported. Native dynamic GridStack sub-grid ownership is not.
- External HTML targets are same-document light DOM. Cross-frame and shadow-root targeting are not supported.
- Lazy rendering defers React content only; it is not virtualization and has no package skeleton API.
- The package makes no runtime requests and provides no storage, telemetry, authentication, data fetching, or server integration.
- `widgets` and serialized `data` are application-owned; validate permissions and sensitive content before rendering or persisting them.

Use `showControls`, `renderWidget`, and `renderWidgetActions` to adapt the shell without bypassing controlled state.

With GridStack 13.3 or later, touch dragging and resizing start after a hold of about 300ms; a quick swipe scrolls the page.

Widget action controls preserve native touch taps instead of forwarding their touch start into the ancestor drag handle. For narrow containers, configure responsive columns that leave room for the title and actions. In content-sizing mode, the shell uses intrinsic height; overriding it with `height: 100%` can prevent content from shrinking the widget.

No Comins design system is required. Consumers can provide keyboard alternatives to pointer/touch placement and resizing through public state helpers or commands.

Type declarations and declaration maps are included and verified with TypeScript 6. The representative Firefox scenarios use `@firefox-parity`; the mobile touch scenarios use `@mobile-touch` with a Pixel 7 Chromium profile. Chrome automation uses Playwright Chromium. Chromium engine compatibility includes Edge-class engines, but branded Edge is not directly certified. Before `1.0.0`, only the latest published version receives security fixes.

Runtime requests, remote asset loading, telemetry, and error reporting are application-owned.
