# 고급 GridStack 접근

제어 component가 선언적으로 제공하지 않는 query와 engine 작업에는 `DashboardGridHandle` ref를 사용합니다. Client adapter 준비 전 또는 unmount 후에는 query 결과가 `null`일 수 있습니다.

```tsx
import { useRef } from "react";
import {
  DashboardGrid,
  useDashboardGrid,
  type DashboardGridHandle,
} from "comins-grid-layout";

export function AdvancedGrid() {
  const gridRef = useRef<DashboardGridHandle>(null);
  const dashboard = useDashboardGrid({
    initialWidgets: [
      { id: "metric", title: "Metric", layout: { id: "metric", x: 0, y: 0, w: 3, h: 2 } },
    ],
  });

  const inspect = () => ({
    columns: gridRef.current?.getColumnCount(),
    rows: gridRef.current?.getRowCount(),
    float: gridRef.current?.getFloat(),
    areaEmpty: gridRef.current?.isAreaEmpty({ x: 3, y: 0, w: 2, h: 2 }),
    fits: gridRef.current?.willItFit({ x: 0, y: 4, w: 3, h: 2 }),
  });

  return (
    <>
      <button type="button" onClick={() => console.log(inspect())}>조회</button>
      <button type="button" onClick={() => gridRef.current?.compact("compact", true)}>압축</button>
      <button type="button" onClick={() => gridRef.current?.refresh()}>새로 고침</button>
      <DashboardGrid
        ref={gridRef}
        widgets={dashboard.widgets}
        onLayoutCommit={dashboard.commands.applyLayoutSnapshot}
        renderWidget={(widget) => widget.title}
      />
    </>
  );
}
```

- `getColumnCount`, `getRowCount`, `getFloat`: 현재 engine 상태를 조회합니다. `getRowCount`는 `minRow`를 포함한 현재 행 수이며 최대 수용량이 아닙니다.
- `isAreaEmpty`: 지정한 `x`, `y`, `w`, `h` 영역에 기존 위젯이 없는지 확인합니다.
- `willItFit`: 위젯 추가 시 엔진이 재배치하더라도 `maxRow` 높이 제한 안에 들어가는지 확인합니다. 빈 영역 검사와 다르며 `maxRow` 제한이 없으면 항상 `true`입니다. 0.3.2부터 전달한 layout 객체를 변경하지 않으므로 `maxRow`를 설정해도 동결된 객체를 사용할 수 있습니다.
- `refresh`: 콘텐츠와 핸들을 다시 측정하고 활성 조작이 끝난 뒤 보정 좌표를 commit합니다. 반환값은 없습니다. 일반적으로는 hook의 `refreshLayout`과 component `refreshKey`를 사용합니다.
- `compact`: GridStack compact를 실행하고 제어 commit을 발생시킨 뒤 layout snapshot을 반환합니다.
- `commitLayout`: 현재 snapshot을 emit/deduplicate하고 반환합니다.
- `getGridStack`: 마지막 escape hatch로 전체 GridStack instance를 빌려옵니다.

`compact`는 위 예제의 `onLayoutCommit` 경로를 이미 사용합니다. React 상태 반영은 위 코드처럼 소비자가 callback을 연결해야 이루어집니다. GridStack change를 발생시키지 않는 다른 원시 geometry 변경 후에는 `commitLayout`을 호출하면 같은 callback으로 snapshot을 전달합니다. Borrowed instance에서 raw widget CRUD, `destroy()`, package listener 제거를 실행하면 안 됩니다. Engine과 DOM lifecycle은 `DashboardGrid`가 소유합니다. `batchUpdate()`를 사용하면 `batchUpdate(false)` 후 commit합니다. 제어 상태 적용은 소비자 batch 종료까지 기다린 뒤 기존 위젯 DOM을 유지하며 최신 snapshot을 적용합니다.

Playground: `/examples/advanced/public-api`, API reference: `/api`.

## 핸들 반환 타입

| 핸들 메서드 | 반환 타입 | 동작 |
| --- | --- | --- |
| `getGridStack` | `GridStack \| null` | 그리드가 마운트된 동안 엔진 인스턴스를 빌립니다. |
| `getColumnCount` | `number \| null` | 활성 컬럼 수를 조회합니다. |
| `getRowCount` | `number \| null` | 현재 행 수를 조회합니다. |
| `getFloat` | `boolean \| null` | 활성 float 모드를 조회합니다. |
| `isAreaEmpty` | `boolean \| null` | 배치 영역이 비어 있는지 변경 없이 조회합니다. |
| `willItFit` | `boolean \| null` | 배치 영역이 엔진 제약 안에 들어가는지 조회합니다. |
| `refresh` | `void` | 콘텐츠와 핸들을 다시 측정한 뒤 조작이 끝나면 좌표를 확정합니다. |
| `compact` | `DashboardLayoutSnapshot \| null` | GridStack 압축을 실행해 한 번 커밋하고 스냅샷을 반환합니다. |
| `commitLayout` | `DashboardLayoutSnapshot \| null` | 직접 변경한 엔진 좌표를 제어 콜백으로 전달합니다. |

GridStack `change` 이벤트를 발생시키는 메서드는 자동으로 제어 커밋 경로에 연결됩니다. `compact()`는 한 번 커밋하고 확인용 스냅샷도 반환합니다. 소비자 배치의 범위는 완료된 단일 작업으로 제한합니다. 원시 GridStack add/remove/destroy와 `load`는 React 제어 상태를 거치지 않습니다.

커밋 콜백의 호출 순서는 [이벤트와 content resize](./10-events-and-content-resize.md)를 참고합니다.
