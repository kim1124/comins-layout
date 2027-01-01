# 팔레트와 그리드 전송

전송은 request/commit 구조입니다. DOM drop이 typed request를 만들면 패키지는 임시 engine 이동을 rollback하고, 소비자가 React 상태를 갱신하여 승인 여부를 결정합니다.

```tsx
import {
  DashboardGrid,
  insertDashboardWidgetAtLayout,
  serializeDashboardState,
  useDashboardDragIn,
  useDashboardGrid,
} from "comins-grid-layout";

let sequence = 0;

export function TransferTarget() {
  const target = useDashboardGrid({ initialColumns: 12 });
  const paletteRef = useDashboardDragIn({
    sourceId: "metric-palette",
    previewLayout: { w: 2, h: 2 },
    createWidget: () => {
      const id = `metric-${++sequence}`;
      return { id, title: "지표", layout: { id, x: 0, y: 0, w: 2, h: 2 } };
    },
  });

  return (
    <>
      <button ref={paletteRef} type="button">지표 드래그</button>
      <DashboardGrid
        gridId="target-grid"
        acceptExternalWidgets
        widgets={target.widgets}
        onLayoutCommit={target.commands.applyLayoutSnapshot}
        onWidgetDropRequest={(request) => {
          const result = insertDashboardWidgetAtLayout(
            target.state,
            request.widget,
            request.targetLayout,
            request.targetSnapshot,
          );
          if (result.accepted) target.commands.restoreLayout(serializeDashboardState(result.state));
        }}
        renderWidget={(widget) => widget.title}
      />
    </>
  );
}
```

`useDashboardDragIn`의 `sourceId`는 팔레트 출처, `previewLayout`은 drag geometry입니다. `createWidget`은 drag마다 새로운 안정 ID를 반환해야 합니다. `dragOptions`로 source 조작을 설정하고 `disabled`로 연결을 해제합니다.

Grid 간 전송에서는 source/target마다 고유 `gridId`를 지정합니다. source의 `gridTransferMode`는 `move` 또는 `copy`, target의 `acceptExternalWidgets`는 boolean 또는 predicate입니다. target은 `onWidgetDropRequest`를 처리합니다.

복사 모드에서는 원래 자리에 원본 모양을 남기고 + 윤곽선만 포인터를 따라갑니다. 이 정적 미리보기는 드래그 시작 시점의 표시용 복제이며 별도 React 위젯이나 엔진 노드가 아닙니다. 드롭·취소 시 제거됩니다. 같은 Grid 안에 놓으면 기존처럼 위치만 변경하며, 복사는 다른 Grid로 전송할 때 적용됩니다.

source와 target Grid의 컬럼 너비가 달라도 adapter는 포인터로 잡은 지점의 비율을 보존해 target 셀 좌표로 환산합니다. 최종 배치는 대상의 컬럼 경계와 기존 위젯 충돌에 따라 보정될 수 있습니다.

Grid source request는 `transferDashboardWidget`에 source/target 상태와 request 좌표, snapshot, widget ID, mode를 전달합니다. 승인 결과의 양쪽 상태를 `serializeDashboardState` 후 각 hook에 `restoreLayout`합니다. `move`는 source에서 위젯을 제거하고, `copy`는 source에 남깁니다. 두 모드 모두 ID를 유지하므로 target에 같은 ID가 있으면 거부됩니다. `copy`가 새 ID를 자동 생성하지는 않습니다.

거부 사유는 `missing-widget`, `duplicate-id`, `not-transferable`, `invalid-layout`입니다. 동일 상태 전송, locked/이동 불가/최소화/최대화 위젯, 잘못된 mode는 거부되며 양쪽 상태는 변경되지 않아야 합니다.

Playground: `/examples/advanced/multi-grid/horizontal`. 페이지의 배치 방향 컨트롤로 전송 계약은 유지한 채 가로/세로 Grid 배치를 비교합니다. 키보드용 전송 버튼도 같은 helper를 사용하지만 대상 Grid의 하단에 배치합니다. 드래그는 놓은 위치를 사용합니다.

React/Vue 예제의 `A → B 전송 허용/차단` 토글은 같은 위젯으로 허용 조건을 비교합니다. 차단 시 A → B 이동·복사는 드래그와 버튼 모두 적용되지 않으며 양쪽 목록을 유지합니다. B → A와 팔레트 추가는 계속 허용합니다. 드래그에는 `acceptExternalWidgets`를 사용하고 버튼도 같은 조건을 검사한 뒤 helper를 호출합니다. 신규 팔레트 위젯은 6×2로 추가되어 6컬럼 Grid A에서는 전체 너비, 12컬럼 Grid B에서는 절반 너비를 차지합니다.

외부 DOM 드롭 대상에서 consumer 제어 상태로 삭제하는 예제는 `/examples/advanced/external-drop-trash`에서 별도로 확인합니다.

## 전송과 외부 드롭

| 방향 | 공개 API | 상태 관리 |
| --- | --- | --- |
| 그리드 위젯 → 일반 HTML | `externalDropTargets`, `onWidgetExternalDrop` | 콜백을 받은 소비자가 상태 변경 여부를 결정합니다. |
| 팔레트·그리드 → 제어 그리드 | `useDashboardDragIn`, `gridId`, `acceptExternalWidgets`, `gridTransferMode`, `onWidgetDropRequest` | 어댑터가 임시 DOM을 되돌린 뒤 소비자가 요청을 제어 상태에 적용합니다. |

팔레트 후보는 항상 `copy`를 사용합니다. 그리드 송신 기본값은 `move`입니다. 수신 조건에서 거부하면 두 그리드 상태가 유지됩니다. `acceptExternalWidgets`를 설정하고 `onWidgetDropRequest`를 처리하지 않아도 어댑터가 임시 노드를 제거하며 제어 상태를 변경하지 않습니다. 비어 있지 않은 `gridId`는 `acceptExternalWidgets`와 `gridTransferMode`의 필수 조건이며, 잘못된 설정은 `DashboardGridConfigurationError`를 발생시킵니다. 요청을 재처리할 수 있는 앱은 `operationId`로 중복을 제거합니다. 드래그 대체 버튼에서도 같은 순수 삽입·전송 helper를 호출할 수 있습니다. `/examples/transfer`는 `0.2.x` 호환 리디렉션입니다.

0.3.3부터 그리드 간 전송은 송신 그리드의 컬럼 수에 맞춰 적용한 `minW`/`maxW`로 검증하고 놓습니다. 위젯에 지정한 `minW`가 송신 그리드의 컬럼 수보다 커도 전송할 수 있으며, 수신 그리드는 줄어든 제한값을 받습니다.

## 취소되거나 중단된 드래그

다음 규칙은 0.3.2부터 적용됩니다.

- 다른 그리드의 위젯이 그리드 위에 올라왔다가 밖에서 놓이거나 Escape로 취소되면, 그 그리드는 밀려난 위젯을 원래 자리로 되돌립니다. 그 그리드의 다음 이동, 크기 변경 또는 코드로 적용한 변경도 정상적으로 반영됩니다.
- 위젯을 드래그하거나 크기를 바꾸는 중에 해당 그리드를 제거하면 조작이 끝납니다. 중첩 그리드를 포함해 포인터 아래의 다른 그리드는 드롭을 받지 않습니다. 위젯 요소는 렌더러가 그대로 유지하며, 남은 그리드의 터치 드래그는 계속 동작합니다.
- 다른 그리드의 위젯이 올라와 있는 그리드를 제거하면 위젯을 원래 그리드로 돌려줍니다. 원래 그리드가 다음에 확정하는 레이아웃에도 이 위젯이 포함됩니다. `acceptExternalWidgets` 콜백이 자기 그리드를 제거하는 경우에도 같으며, 위젯을 놓는 순간도 포함합니다.

## 팔레트와 그리드 전송 예제

```tsx
import {
  DashboardGrid,
  insertDashboardWidgetAtLayout,
  serializeDashboardState,
  transferDashboardWidget,
  useDashboardDragIn,
  useDashboardGrid,
  type DashboardWidget,
  type DashboardWidgetDropRequest,
} from "comins-grid-layout";

type Data = { kind: "metric" | "restricted" };

const sourceWidget: DashboardWidget<Data> = {
  id: "source-metric",
  title: "지표",
  layout: { id: "source-metric", x: 0, y: 0, w: 2, h: 2 },
  data: { kind: "metric" },
};

export function TransferDashboard() {
  const source = useDashboardGrid<Data>({ initialColumns: 6, initialWidgets: [sourceWidget] });
  const target = useDashboardGrid<Data>({ initialColumns: 12 });
  const paletteRef = useDashboardDragIn<Data>({
    sourceId: "metric-palette",
    previewLayout: { w: 2, h: 2 },
    createWidget: () => {
      const id = crypto.randomUUID();
      return {
        id,
        title: "새 지표",
        layout: { id, x: 0, y: 0, w: 2, h: 2 },
        data: { kind: "metric" },
      };
    },
  });

  const applyDrop = (request: DashboardWidgetDropRequest<Data>) => {
    if (request.source.kind === "palette") {
      const inserted = insertDashboardWidgetAtLayout(
        target.state,
        request.widget,
        request.targetLayout,
        request.targetSnapshot,
      );
      if (inserted.accepted) {
        target.commands.restoreLayout(serializeDashboardState(inserted.state));
      }
      return;
    }

    const transferred = transferDashboardWidget({
      source: source.state,
      target: target.state,
      widgetId: request.source.widgetId,
      targetLayout: request.targetLayout,
      targetSnapshot: request.targetSnapshot,
      mode: request.mode,
    });
    if (transferred.accepted) {
      source.commands.restoreLayout(serializeDashboardState(transferred.source));
      target.commands.restoreLayout(serializeDashboardState(transferred.target));
    }
  };

  return (
    <>
      <button ref={paletteRef} type="button">지표 드래그</button>
      <DashboardGrid
        gridId="source-grid"
        gridTransferMode="move"
        columns={source.columns}
        widgets={source.widgets}
        onLayoutCommit={source.commands.applyLayoutSnapshot}
        renderWidget={(widget) => widget.title}
      />
      <DashboardGrid
        gridId="target-grid"
        acceptExternalWidgets={(candidate) => candidate.widget.data?.kind !== "restricted"}
        columns={target.columns}
        widgets={target.widgets}
        onLayoutCommit={target.commands.applyLayoutSnapshot}
        onWidgetDropRequest={applyDrop}
        renderWidget={(widget) => widget.title}
      />
    </>
  );
}
```

GIF는 팔레트 삽입과 그리드 간 이동을 보여 줍니다. Playground에서 복사 모드를 선택하면 복사 미리보기를 비교할 수 있습니다.

![팔레트 삽입과 제어 그리드 간 전송 예제](../assets/comins-grid-layout-transfer.gif)
