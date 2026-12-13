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

각 컬럼 수의 최근 배치는 캐시에 남습니다. 추가·삭제는 다른 컬럼의 캐시에도 동일한 위젯 ID로 반영합니다. 좌표만 바꾸는 명령은 활성 캐시만 갱신합니다. 최대화·최소화·복원은 활성 캐시의 복원 좌표를 유지합니다.

```ts
dashboard.commands.setColumns(12);
// 12컬럼에서 배치를 조정하면 전환 후에도 해당 좌표를 보관합니다.
dashboard.commands.setColumns(6);
// 6컬럼 배치를 조정합니다.
dashboard.commands.setColumns(12); // 캐시된 12컬럼 좌표를 복원합니다.

const stored = dashboard.commands.serializeState(); // 12 -> 6 -> 12 전환의 캐시를 포함합니다.
dashboard.commands.restoreLayout(stored);
```

기존 스냅샷에 `layoutsByColumn`이나 `previousLayouts`가 없어도 활성 상태를 복원할 수 있습니다.

```ts
const legacySnapshot = {
  columns: 6,
  widgets: [{ id: "sales", layout: { id: "sales", x: 0, y: 0, w: 3, h: 2 } }],
};

dashboard.commands.restoreLayout(legacySnapshot);
```
