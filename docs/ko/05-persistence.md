# 영속화

장기 저장에는 `serializeState`를 사용합니다. 활성 위젯, 최대화/최소화 복원 좌표, 방문한 컬럼별 좌표를 모두 포함합니다. 현재 컬럼과 좌표만 필요하면 `serializeLayout`을 사용합니다.

```tsx
const STORAGE_KEY = "dashboard:v1";

function saveDashboard() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(dashboard.commands.serializeState()));
}

function restoreDashboard() {
  const value = localStorage.getItem(STORAGE_KEY);
  if (value) dashboard.commands.restoreLayout(JSON.parse(value));
}

function resetDashboard() {
  dashboard.commands.resetLayout();
}
```

`serializeLayout`은 `{ columns, widgets }` 형식의 geometry snapshot입니다. `serializeState`는 top-level `widgets`, `previousLayouts`, `layoutsByColumn`을 포함하는 전체 상태입니다.

`restoreLayout` 입력에서는 이전 버전 호환을 위해 `previousLayouts`와 `layoutsByColumn`을 생략할 수 있습니다. 활성 cache와 top-level 상태가 다르면 top-level `widgets`와 `previousLayouts`가 우선합니다. `resetLayout(snapshot)`은 같은 교체 경로를 사용합니다.

React 외부 reducer에서는 순수 helper `serializeDashboardState`를 사용할 수 있습니다. 저장소 선택, schema migration, 암호화, 서버 동기화는 소비자 책임입니다. 신뢰할 수 없는 JSON은 application validation 후 복원해야 합니다.

Playground: `/examples/layout/persistence`. 이 예제의 저장 버튼은 페이지 내부 메모리에만 snapshot을 보관합니다. 페이지를 벗어나거나 새로고침하면 사라지며, 위 코드처럼 저장소에 기록하는 기능은 애플리케이션에서 구현해야 합니다.

저장 전에 `onLayoutCommit={dashboard.commands.applyLayoutSnapshot}` 연결을 유지합니다. 어댑터가 배치와 콘텐츠 크기 보정 결과를 React에 반영하므로 삭제·정렬·Float 변경 후 저장 상태와 실제 화면이 일치합니다. 소비자가 엔진 batch를 열었으면 해당 batch 종료 후 제어 상태를 동기화합니다.

## 컬럼별 캐시와 이전 버전 입력

`DashboardColumnLayoutSnapshot`은 한 컬럼 수의 위젯 좌표와 최대화·최소화 복원용 `previousLayouts`를 보관합니다. `DashboardLayoutsByColumn`은 이 스냅샷을 1~12 범위의 컬럼 수에 연결하는 부분 맵입니다. 출력 `DashboardStateSnapshot<TData>`에는 `layoutsByColumn: DashboardLayoutsByColumn`이 항상 포함되고 입력 `DashboardStateSnapshotInput<TData>`에서는 선택 항목입니다.

캐시 항목은 `minW`/`maxW`를 해당 컬럼 수에 맞춰 줄여 저장합니다. 이때 위젯에 지정한 값이 줄어들면 선택 필드 `authoredWidthLimits` 맵에 원래 정수 값(1~12)을 함께 기록합니다. 예: `{ "a": { "minW": 10, "maxW": 12 } }`. 그 컬럼 수로 돌아가면 `widget.layout`에 원래 값을 복원합니다. 복원 시 맵 항목이 올바르지 않으면 그 위젯의 항목을 버리고 저장된 값을 사용합니다. 이 필드가 없는 스냅샷도 이전과 같이 복원됩니다. 알 수 없는 키를 거부하는 엄격한 스키마로 스냅샷을 검증한다면 이 필드를 허용해야 합니다.

각 컬럼 수의 최근 배치는 캐시에 남습니다. 추가·삭제는 다른 컬럼의 캐시에도 동일한 위젯 ID로 반영합니다. 좌표만 바꾸는 명령은 활성 캐시만 갱신합니다. 최대화·최소화·복원은 활성 캐시의 복원 좌표를 유지합니다.

React에서 `12 -> 6 -> 12` 열 전환과 저장을 별도 이벤트로 실행합니다. `setColumns`는 다음 렌더링을 요청하므로 같은 이벤트에서 바로 `serializeState()`를 호출하면 변경 전 상태를 읽습니다. 아래 버튼은 앞의 저장·복원 함수와 같은 컴포넌트에서 사용합니다. 12열로 시작해 6열로 전환하고, 화면이 바뀐 뒤 다시 12열로 전환합니다. 12열이 표시되면 저장합니다. 이후 복원하면 두 열 수의 배치가 모두 남습니다.

```tsx
<div>
  <button type="button" onClick={() => dashboard.commands.setColumns(6)}>6열</button>
  <button type="button" onClick={() => dashboard.commands.setColumns(12)}>12열</button>
  <button type="button" onClick={saveDashboard}>배치 저장</button>
  <button type="button" onClick={restoreDashboard}>저장 상태 복원</button>
</div>
```

0.3.1부터 중복된 위젯 ID나 유한하지 않은 좌표·크기(`x`, `y`, `w`, `h`)는 상태 생성 중 `RangeError`를 발생시킵니다. 위 예제는 앱이 직접 저장한 유효한 데이터를 가정합니다. 외부 저장본은 스키마를 먼저 검증하고, React에 복원을 요청하기 전에 `comins-grid-layout/core`의 `createDashboardLayoutState(snapshot)`으로 동기 검사할 수 있습니다.

기존 스냅샷에 `layoutsByColumn`이나 `previousLayouts`가 없어도 활성 상태를 복원할 수 있습니다.

```ts
const legacySnapshot = {
  columns: 6,
  widgets: [{ id: "sales", layout: { id: "sales", x: 0, y: 0, w: 3, h: 2 } }],
};

dashboard.commands.restoreLayout(legacySnapshot);
```
