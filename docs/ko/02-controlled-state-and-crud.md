# 제어 상태와 CRUD

대시보드를 직렬화 가능한 React 상태로 유지하려면 `useDashboardGrid`를 사용합니다. `initialColumns`와 `initialWidgets`는 최초 한 번만 초기화에 쓰며, 이후 변경은 command 또는 복원 스냅샷으로 적용합니다.

```tsx
export function EditableDashboard() {
  const dashboard = useDashboardGrid({
    initialColumns: 12,
    initialWidgets: [],
    onLayoutMutation: (event) => console.log(event.kind, event.snapshot),
  });

  const addMetric = () => {
    const id = crypto.randomUUID();
    dashboard.commands.addWidget({
      id,
      title: "지표",
      layout: { id, x: 0, y: 0, w: 3, h: 2 },
    });
  };

  return (
    <>
      <button type="button" onClick={addMetric}>지표 추가</button>
      <DashboardGrid
        columns={dashboard.columns}
        widgets={dashboard.widgets}
        onLayoutCommit={dashboard.commands.applyLayoutSnapshot}
        renderWidget={(widget) => widget.title}
      />
    </>
  );
}
```

`widget.id`와 `widget.layout.id`에는 같은 ID를 사용합니다. 중복 ID 또는 유효하지 않은 삽입 좌표는 거부됩니다.



root export의 `insertDashboardWidgetAtLayout`, `serializeDashboardState`, `transferDashboardWidget`은 입력을 직접 변경하지 않는 순수 helper입니다. 원시 GridStack add/remove는 React 상태를 갱신하지 않으므로 사용하지 않습니다.

Playground: `/examples/widget/manage`.

0.2.3 어댑터는 위젯 DOM을 유지하면서 전체 제어 좌표를 한 번에 적용합니다. 삭제나 Float 변경 후 엔진이 좌표를 보정할 수 있으므로 `onLayoutCommit`을 `applyLayoutSnapshot`에 연결해 React 상태에도 반영합니다. 순수 command 자체는 브라우저 크기를 측정하지 않습니다.

## 위젯 모델

```ts
type DashboardWidget<TData = unknown> = {
  id: string;
  title?: string;
  layout: {
    id: string;
    x: number;
    y: number;
    w: number;
    h: number;
    minW?: number;
    minH?: number;
    maxW?: number;
    maxH?: number;
  };
  data?: TData;
  minimized?: boolean;
  maximized?: boolean;
  locked?: boolean;
  movable?: boolean;
  resizable?: boolean;
  lazyLoad?: boolean;
  sizeToContent?: boolean | number;
  resizeToContentParent?: string;
};
```

위젯 ID는 CRUD, 이동, 리사이즈, 직렬화, 복원, 최대화, 최소화 과정에서 유지됩니다.

`DashboardWidget.lazyLoad`는 `DashboardGrid.lazyRenderWidget`의 위젯별 재정의입니다. 이 값만으로 지연 렌더링을 켤 수 없습니다. 그리드에서 기능을 켠 상태에서 `lazyLoad: false`를 지정하면 해당 위젯의 콘텐츠를 즉시 렌더링합니다.

## DashboardGrid props

| Prop | 타입 | 기본값 | 동작 |
| --- | --- | --- | --- |
| `widgets` | `DashboardWidget<TData>[]` | 필수 | 제어 위젯 모델과 배치 좌표 |
| `renderWidget` | `(widget) => ReactNode` | 필수 | 소비자 위젯 콘텐츠 렌더러 |
| `renderWidgetActions` | `(widget) => ReactNode` | — | 기본 헤더 액션을 소비자 액션으로 교체 |
| `columns` | `DashboardColumnCount` | `12` | 실행 중 적용할 1~12 컬럼 수 |
| `responsive` | `DashboardResponsiveOptions` | — | 너비나 breakpoint로 활성 컬럼 수 계산 |
| `engineOptions` | `DashboardGridEngineOptions` | — | 지원되는 엔진 렌더링, 행, 핸들, 방향 및 CSP 설정 |
| `externalDropTargets` | `ReadonlyArray<DashboardExternalDropTarget>` | — | 대상 ID와 같은 문서의 CSS 선택자를 연결 |
| `gridId` | `string` | — | 팔레트 또는 그리드 전송에 참여하는 그리드 ID |
| `acceptExternalWidgets` | `boolean \| (candidate) => boolean` | `false` | 전송 수신 활성화 및 후보 필터링 |
| `gridTransferMode` | `"move" \| "copy"` | `"move"` | 송신 그리드의 전송 모드 |
| `editable` | `boolean` | `true` | 개별 플래그가 허용하는 이동과 리사이즈 활성화 |
| `movable` | `boolean` | `true` | 그리드 전체 이동 허용 |
| `resizable` | `boolean` | `true` | 그리드 전체 리사이즈 허용 |
| `className` | `string` | — | 그리드 section에 추가할 클래스 |
| `refreshKey` | `number` | — | 값 변경 시 어댑터 갱신 요청 |
| `showControls` | `boolean` | `true` | 위젯 헤더 액션 표시 |
| `lazyRenderWidget` | `boolean` | `false` | 콘텐츠가 스크롤 경계와 처음 교차할 때 마운트 |
| `actionLabels` | `Partial<DashboardWidgetActionLabels>` | 기본 레이블 | 액션의 접근성 레이블 변경 |
| `onColumnsChange` | `(columns) => void` | — | 실제 반응형 컬럼 변경을 프레임당 한 번 전달 |
| `onLayoutCommit` | `(snapshot) => void` | — | 확정 레이아웃 스냅샷 전달 |
| `onWidgetLayoutChange` | `(id, layout) => void` | — | 확정된 위젯별 좌표 전달 |
| `onWidgetResizeFrame` | `(event) => void` | — | 리사이즈 중 프레임에 맞춰 콘텐츠 크기 전달 |
| `onWidgetExternalDrop` | `(event: DashboardWidgetExternalDropEvent) => void` | — | 설정된 대상 안에서 포인터나 터치를 놓으면 알림 |
| `onWidgetDropRequest` | `(request: DashboardWidgetDropRequest<TData>) => void` | — | 임시 GridStack DOM을 되돌린 뒤 요청 전달. 제어 상태는 소비자가 갱신 |
| `onBeforeMove` / `onMove` / `onAfterMove` | `(event) => void` | — | 이동 시작, 프레임별 진행, 확정 이벤트 전달 |
| `onBeforeResize` / `onResize` / `onAfterResize` | `(event) => void` | — | 리사이즈 시작, 프레임별 진행, 확정 이벤트 전달 |
| `titleDoubleClickAction` | `"fill" \| "none"` | `"fill"` | 기본 제목 더블 클릭 확장 활성화 또는 소비자 동작 사용 |
| `onBeforeTitleDoubleClick` / `onTitleDoubleClick` / `onAfterTitleDoubleClick` | `(event) => void` | — | 제목 영역 더블 클릭 이벤트를 순서대로 전달 |
| `onMaximizeWidget` | `(id) => void` | — | Deprecated 호환 콜백. 기본 버튼 없음 |
| `onMinimizeWidget` | `(id) => void` | — | Deprecated 호환 콜백. 기본 버튼 없음 |
| `onRestoreWidget` | `(id) => void` | — | 복원 액션 처리 |
| `onRemoveWidget` | `(id) => void` | — | 삭제 액션 처리 |

`renderWidgetActions`는 `showControls=true`일 때 기본 액션 그룹을 대체합니다. `showControls=false`이면 기본·사용자 정의 액션이 모두 렌더링되지 않습니다.

## useDashboardGrid 명령

제어 상태 변경이 성공하면 `useDashboardGrid`의 `onLayoutMutation`에서 의미를 나타내는 `kind`, 영향받은 `widgetIds`, 활성 `columns`, 직렬화 가능한 전체 `snapshot`을 받습니다. 제목 더블 클릭이나 콘텐츠 리사이즈 프레임 같은 위젯 내부 이벤트는 이 콜백의 대상에서 제외됩니다.

| 명령 | 시그니처 | 동작 |
| --- | --- | --- |
| `addWidget` | `(widget) => void` | ID를 유지해 위젯을 추가합니다. |
| `insertWidgetAt` | `(widget, targetLayout, targetSnapshot) => void` | 검증된 단일 그리드 삽입을 reducer 상태에 적용합니다. 거부 이유는 순수 helper로 확인합니다. |
| `updateWidget` | `(id, patch) => void` | 위젯 데이터, 제목, 상태, 조작 플래그를 갱신합니다. |
| `updateWidgetLayout` | `(id, patch) => void` | 직렬화할 배치 좌표를 갱신합니다. |
| `removeWidget` | `(id) => void` | 위젯 하나를 제거합니다. |
| `clearWidgets` | `() => void` | 위젯 전체를 제거합니다. |
| `resizeWidget` | `(id, { w, h }) => void` | 컬럼과 위젯 제약 안에서 크기를 조정하고 첫 조정 전 좌표를 저장합니다. |
| `maximizeWidget` | `(id) => void` | Deprecated. x=0/y=0, 전체 컬럼 너비, 최소 3행을 적용합니다. |
| `minimizeWidget` | `(id) => void` | Deprecated. 너비를 유지하고 높이를 1행으로 변경합니다. |
| `restoreWidget` | `(id) => void` | 첫 API 리사이즈나 기존 보기 전환 전 좌표를 복원합니다. 일반 실행 취소와는 별개입니다. |
| `autoArrangeWidgets` | `() => void` | 패키지의 배치 규칙으로 위젯을 정렬합니다. |
| `fitWidgetsToColumns` | `() => void` | 모든 위젯을 현재 컬럼에 맞춥니다. |
| `fitWidgetToColumns` | `(id) => void` | 선택한 위젯을 현재 컬럼에 맞춥니다. |
| `setColumns` | `(columns) => void` | 컬럼 수를 1~12 범위로 보정해 적용합니다. |
| `applyLayoutSnapshot` | `(snapshot) => void` | 활성 컬럼 수와 일치하는 위젯 좌표를 한 번에 적용합니다. |
| `resetLayout` | `(snapshot?) => void` | 초기 상태 또는 제공한 레이아웃·상태 스냅샷으로 초기화합니다. |
| `restoreLayout` | `(snapshot) => void` | 전체 상태 스냅샷을 복원합니다. |
| `refreshLayout` | `() => void` | 어댑터 갱신을 위해 `refreshVersion`을 올립니다. |
| `serializeLayout` | `() => DashboardLayoutSnapshot` | 활성 컬럼 수와 배치 좌표를 직렬화합니다. |
| `serializeState` | `() => DashboardStateSnapshot<TData>` | 활성 상태와 캐시된 모든 컬럼별 배치를 직렬화합니다. |

컬럼·정렬·초기화 흐름과 저장 절차는 [컬럼, 정렬, 초기화](./04-columns-arrange-and-reset.md), [영속화](./05-persistence.md)를 참고합니다.
