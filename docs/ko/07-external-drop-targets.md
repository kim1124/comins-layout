# 외부 HTML 드롭 대상

위젯을 소비자 소유 HTML 위에 놓는 동작을 감지하려면 `externalDropTargets`를 사용합니다. 패키지는 `onWidgetExternalDrop`으로 release를 알릴 뿐 제어 상태를 직접 삭제하거나 수정하지 않습니다.

```tsx
<>
  <DashboardGrid
    widgets={dashboard.widgets}
    externalDropTargets={[{ id: "trash", selector: "#dashboard-trash" }]}
    onLayoutCommit={dashboard.commands.applyLayoutSnapshot}
    onWidgetExternalDrop={(event) => {
      if (event.targetId === "trash") dashboard.commands.removeWidget(event.widgetId);
    }}
    renderWidget={(widget) => widget.title}
  />
  <aside id="dashboard-trash" aria-label="위젯 삭제">여기에 놓아 삭제</aside>
</>
```

event에는 `widgetId`, `targetId`, 활성 `columns`, 확정 `layout`이 포함됩니다. callback은 move layout commit 이후 실행되므로 `onLayoutCommit`도 연결합니다.

target ID는 비어 있지 않고 서로 달라야 합니다. selector는 dashboard owner document에서 해석 가능한 유효한 selector여야 합니다. 동일 document의 light DOM만 지원하며 iframe과 shadow root 대상은 지원하지 않습니다. 대상 밖에 놓으면 외부 드롭 event가 발생하지 않습니다. 대상 밖에 놓거나 삭제 callback을 연결하지 않으면 위젯은 삭제되지 않지만, 일반 이동에 따른 좌표 변경은 반영될 수 있습니다.

잘못된 설정은 `DashboardGridConfigurationError`를 발생시킵니다. Grid 간 transfer는 [팔레트와 그리드 전송](./08-palette-and-grid-transfer.md)을 사용합니다.

플레이그라운드: `/examples/advanced/external-drop-trash`. 전체 너비의 삭제 영역으로 위젯을 드래그한 뒤 제어 상태에서 제거되는지 확인합니다. **초기화**는 실행 예제 제목 오른쪽에 있습니다. 삭제 영역 크기와 버튼 배치는 예제 UI이며 패키지가 강제하는 규칙은 아닙니다.

선택자는 드롭 순간에 조회하므로 그리드 초기화 이후에 대상을 마운트할 수 있습니다. 대상이 겹치면 설정 순서상 첫 대상이 선택됩니다. 패키지는 이 드롭을 `onWidgetExternalDrop`으로 전달하며 DOM `CustomEvent`는 발행하지 않습니다. GridStack `removable`은 제어 엔진 옵션 범위 밖입니다.

![소비자 상태에서 위젯을 제거하는 외부 HTML 드롭 예제](../assets/comins-grid-layout-external-drop.gif)
