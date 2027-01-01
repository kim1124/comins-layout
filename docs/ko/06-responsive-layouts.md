# 반응형 레이아웃

컨테이너 또는 window 폭으로 활성 컬럼을 계산하려면 `responsive`를 사용합니다. `columns`는 React 상태로 유지하고 `onColumnsChange`를 `setColumns`에 연결해야 렌더링, 직렬화, 엔진 상태가 일치합니다.

```tsx
<DashboardGrid
  columns={dashboard.columns}
  widgets={dashboard.widgets}
  responsive={{
    breakpoints: [
      { maxWidth: 640, columns: 1, layout: "list" },
      { maxWidth: 960, columns: 6, layout: "moveScale" },
      { maxWidth: 1280, columns: 12, layout: "moveScale" },
    ],
    breakpointForWindow: false,
  }}
  onColumnsChange={dashboard.commands.setColumns}
  onLayoutCommit={dashboard.commands.applyLayoutSnapshot}
  renderWidget={(widget) => widget.title}
/>
```

`columnMax`를 생략하면 초기 설정과 이후 반응형 설정 변경에 모두 12를 적용합니다. 한 열에서는 `w: 1`을 저장하고 여러 열로 돌아갈 때 사용할 `minW`는 유지합니다. 열 수를 바꿔도 `widget.layout`에는 위젯에 지정한 `minW`/`maxW`가 그대로 남으므로 현재 열 수보다 클 수 있습니다. 각 열 수에서는 이 값을 그 열 수에 맞춰 줄여 적용합니다.

`responsive`에는 양수 `columnWidth` 또는 하나 이상의 breakpoint가 필요합니다. `columnMax`와 breakpoint `columns`는 `1..12`, `maxWidth`는 중복되지 않는 양수여야 합니다. layout 전략은 `list`, `compact`, `moveScale`, `move`, `scale`, `none`입니다.

`breakpointForWindow: true`일 때만 window 폭을 기준으로 합니다. 기본은 grid container 기준입니다. 방문한 컬럼마다 별도 좌표를 보관하므로 `12 → 6 → 12` 전환 시 기존 12컬럼 좌표가 복원됩니다. 이 cache까지 저장하려면 `serializeState`를 사용합니다.

유효하지 않은 설정은 `DashboardGridConfigurationError`를 발생시킵니다.

`columnWidth`는 컬럼 개수를 계산하는 기준 폭이며 고정 셀 너비가 아닙니다. 기준 폭으로 나눈 값을 반올림하고 `columnMax` 범위로 제한하므로 실제 셀 너비는 달라질 수 있습니다. `breakpoints`를 함께 지정하면 breakpoint 규칙이 우선합니다. 예제의 폭과 컬럼 수는 비교용 설정이며 패키지 기본값이 아닙니다.

`none`은 반응형 기능을 끄는 값이 아니라 컬럼 변경 시 위치와 크기를 비례 변환하지 않는 전략입니다. 가능한 한 그리드 단위의 `x`와 `w`를 유지하지만 픽셀 크기를 고정하지는 않습니다. 활성 컬럼 경계를 벗어나거나 위젯이 겹치는 경우에는 좌표와 너비가 보정될 수 있습니다. 이미 방문한 컬럼은 해당 컬럼에 저장된 배치를 복원합니다.

Playground: `/examples/advanced/responsive`.

한 화면에서 **컬럼 결정 방식**(목표 너비 또는 breakpoint)과 **배치 정책**(moveScale 또는 none)을 독립적으로 선택합니다. 컨테이너 너비를 바꾸며 실제 너비, 현재 컬럼 수, 위젯별 x/y/w/h를 확인합니다. 화면이 좁으면 실제 너비는 입력값보다 작을 수 있습니다. 방식·정책 변경 또는 다시 실험은 Grid와 배치 캐시를 초기화하며, 너비만 바꾸면 기존 컬럼 캐시를 유지합니다. 기존 세 반응형 주소는 이 통합 페이지로 연결됩니다.

`responsive`가 없으면 제어 상태의 `columns`를 사용합니다. `responsive`가 있으면 GridStack이 활성 컬럼 수를 정하고, `columns`는 초기값 또는 대체값으로 사용합니다.

GIF는 12컬럼·6컬럼 버튼으로 캐시 복원을 보여 줍니다. 자동 반응형 전환은 Playground의 컨테이너 너비 컨트롤에서 확인할 수 있습니다.

![반응형 컬럼과 컬럼별 레이아웃 복원 예제](../assets/comins-grid-layout-responsive-persistence.gif)

## 엔진 옵션과 창 너비 breakpoint

다음 예제는 창 너비가 720px 이하일 때 1컬럼, 1200px 이하의 다음 구간에서 6컬럼을 사용합니다.

```tsx
<DashboardGrid
  columns={dashboard.columns}
  widgets={dashboard.widgets}
  engineOptions={{ cellHeight: 88, margin: 8, dragHandle: ".comins-grid-layout-widget__title" }}
  responsive={{
    columnMax: 12,
    breakpointForWindow: true,
    breakpoints: [
      { maxWidth: 720, columns: 1, layout: "list" },
      { maxWidth: 1200, columns: 6, layout: "moveScale" },
    ],
  }}
  onColumnsChange={dashboard.commands.setColumns}
  onLayoutCommit={dashboard.commands.applyLayoutSnapshot}
  renderWidget={renderWidget}
/>
```
