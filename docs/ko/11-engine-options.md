# 엔진 옵션

지원되는 GridStack 설정은 `engineOptions`로 전달합니다. Application 상태는 React에서 관리하고 패키지가 명시적으로 mapping하는 엔진 동작만 사용합니다.

```tsx
<DashboardGrid
  widgets={dashboard.widgets}
  engineOptions={{
    cellHeight: 88,
    margin: 8,
    float: false,
    animate: true,
    dragHandle: ".comins-grid-layout-widget__header",
    resizeHandles: "se",
    alwaysShowResizeHandle: "mobile",
  }}
  onLayoutCommit={dashboard.commands.applyLayoutSnapshot}
  renderWidget={(widget) => widget.title}
/>
```

지원 필드는 `cellHeight`, `margin`, `float`, `animate`, `staticGrid`, `rtl`, `minRow`, `maxRow`, `sizeToContent`, `dragHandle`, `resizeHandles`, `alwaysShowResizeHandle`, `nonce`입니다. 패키지 기본값은 cell height `96`, margin `8`, float `false`, resize handle `se`입니다.

`sizeToContent`는 콘텐츠 높이에 맞춰 위젯의 행 수 `h`를 조정하는 선택 기능이며 기본적으로 꺼져 있습니다. 셀 한 칸의 픽셀 높이인 `cellHeight`를 바꾸는 기능은 아닙니다. 고정 높이 대시보드에는 끈 상태를 유지하고, 콘텐츠 길이에 따라 카드 높이가 달라져야 할 때 켭니다. 이미 콘텐츠가 현재 높이에 들어가면 켜도 `h`가 같을 수 있습니다. 옵션을 끄는 것만으로 이전 `h`가 복원되지는 않습니다.

콘텐츠 높이 측정에는 위젯 헤더가 포함되며 `minH`/`maxH`를 따릅니다. 콘텐츠 변경 후 다시 측정하려면 `refreshKey` 또는 핸들의 `refresh()`를 사용합니다. 변경된 높이를 React 상태와 저장 데이터에 반영하려면 `onLayoutCommit`을 연결합니다. 최대화·최소화 중에는 콘텐츠 크기 맞춤을 일시 중단하고 복원 또는 resizeWidget 호출 후 재개합니다. 위젯의 `sizeToContent: false`는 전역 크기 맞춤에서 해당 위젯을 제외합니다.

`staticGrid: true`는 엔진의 드래그 이동과 리사이즈를 막습니다. 위젯 내부 입력이나 앱에서 연결한 삭제·최대화 버튼까지 비활성화하는 읽기 전용 모드는 아닙니다. 플레이그라운드의 위젯 표는 정적 모드까지 반영한 현재 이동·리사이즈 가능 여부를 표시합니다. 위젯별 설정은 보존되어 전체 잠금을 해제한 뒤 다시 적용됩니다.

레이아웃 잠금/해제 페이지의 잠금 방식 선택에서 정적 모드와 이동·리사이즈 잠금을 비교합니다. 정적 모드는 외부 위젯 드롭 수신도 차단하지만 앱의 버튼이나 명령 호출을 막지는 않습니다.

Size To Content 예제는 활동 내역을 추가·삭제하며 높이 증가와 감소를 확인합니다. 예제의 1px 행 단위로 실제 콘텐츠 높이에 맞추며 카드 외곽과 리사이즈 핸들도 같은 높이를 따릅니다. 수동 리사이즈는 별도 설정이며, 자동 높이를 켠 상태에서는 재측정 시 콘텐츠 높이가 다시 적용됩니다.

`float: true`는 위젯 위의 빈 공간을 유지할 수 있게 하고, 기본값인 `false`는 위로 당겨 빈 공간을 줄입니다. `dragHandle`은 드래그를 시작할 영역을 제한하며 리사이즈 핸들과는 별개입니다. `alwaysShowResizeHandle`은 핸들의 표시 정책이지 리사이즈 권한 설정이 아닙니다.

Widget의 `sizeToContent`와 `resizeToContentParent`로 item별 content sizing을 지정할 수 있습니다. Widget의 `locked`, `movable`, `resizable`은 grid의 `editable`, `movable`, `resizable`과 함께 적용됩니다.

엔진 `lazyLoad` 필드는 `0.2.x` 전반에 유지되는 deprecated 호환 mapping이며 React content를 지연하지 않습니다. 신규 코드는 `lazyRenderWidget`과 widget `lazyLoad`를 사용합니다.

`cellHeight`에는 음수가 아닌 숫자나 단위가 있는 값 하나, 또는 `auto`·`initial`을 지정합니다. `margin`과 달리 `"96px 10px"`처럼 여러 값을 지정할 수 없습니다. 0.3.2부터 GridStack이 해석할 수 없는 문자열은 설정 검증 중 `DashboardGridConfigurationError`를 발생시킵니다.

유효하지 않은 지원 설정은 `DashboardGridConfigurationError`를 발생시킵니다. 목록에 없는 GridStack option은 의도적으로 pass-through하지 않습니다.

이 예제는 cellHeight=1px을 사용하여 헤더·여백·줄바꿈을 포함한 실제 콘텐츠 높이에 1px 단위로 맞춥니다. 항목 추가·삭제 시 실제 요소 높이만큼 증감하며, 저장되는 h도 1px 단위입니다. 항목 하나를 그리드 한 칸으로 환산하지 않습니다.

## 엔진 옵션 갱신

| 적용 방식 | 옵션 | 동작 |
| --- | --- | --- |
| 실행 중 동기화 | `cellHeight`, `margin`, `float`, `animate`, `staticGrid`, `minRow`, `maxRow`, `dragHandle`, `resizeHandles`, `alwaysShowResizeHandle` | 어댑터가 실행 중 적용합니다. |
| 안전한 재초기화 | `rtl`, `sizeToContent` | 제어 상태를 유지하면서 패키지 어댑터를 재생성합니다. |
| 초기화 전용 | `nonce` | 변경 시 그리드를 다시 마운트합니다. 레이아웃 상태에는 저장하지 않습니다. |
| `0.2.1`부터 deprecated | `lazyLoad` | GridStack 자체 옵션입니다. React 콘텐츠에는 `lazyRenderWidget`을 사용합니다. |

오류 메시지에는 거부된 설정값이 포함되지 않습니다. 너비 기반 컬럼은 [반응형 레이아웃](./06-responsive-layouts.md), 명시적 크기 조절과 제목 더블 클릭은 [위젯 조작과 액션](./03-widget-interactions-and-actions.md)을 참고합니다.

React/Vue Size To Content 예제 `/examples/advanced/size-to-content`는 `engineOptions={{ sizeToContent: true, cellHeight: 1 }}`을 설정합니다. 저장하는 `h`, `minH`, `maxH`는 1px 단위입니다. 높이가 바뀌어도 위젯 ID와 마운트된 콘텐츠를 유지합니다.

![콘텐츠 높이의 증감이 React 상태에 반영되는 예제](../assets/comins-grid-layout-content-sizing.gif)
