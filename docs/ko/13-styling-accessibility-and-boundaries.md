# 스타일, 접근성, 지원 경계

두 CSS를 한 번씩 import합니다. 패키지 스타일은 `.comins-grid-layout` 아래에 한정되고 global reset을 적용하지 않습니다.

```tsx
import "gridstack/dist/gridstack.min.css";
import "comins-grid-layout/styles.css";

<DashboardGrid
  className="brand-dashboard__grid"
  widgets={dashboard.widgets}
  actionLabels={{ restore: "복원", remove: "삭제" }}
  onLayoutCommit={dashboard.commands.applyLayoutSnapshot}
  renderWidget={(widget) => widget.title}
/>
```

Local container에서 `--comins-grid-layout-accent`, `--comins-grid-layout-border`, `--comins-grid-layout-surface`, `--comins-grid-layout-text`, `--comins-grid-layout-radius`, `--comins-grid-layout-shadow` 등을 override할 수 있습니다.

기본 액션 버튼은 키보드로 조작 가능하며 widget title과 `actionLabels`로 접근 가능한 이름을 만듭니다. `renderWidgetActions`로 교체하면 버튼 semantics, keyboard, focus, label을 소비자가 제공합니다. 위젯 이동/resize는 pointer/touch 전용이며 keyboard 이동/resize는 제공하지 않습니다.

## 지원 경계

- React/React DOM `>=18 <20` 또는 Vue `>=3.5 <4` 선택적 peer dependency, TypeScript declaration 제공
- Desktop Chrome 자동화, 대표 Firefox 및 mobile Chromium touch 시나리오 검증
- Branded Edge와 Safari 직접 인증 없음: 소비자 별도 검증 필요
- SSR은 client boundary 필요, Next.js 전용 API 없음
- 명시적 nested `DashboardGrid` 조합 지원, native dynamic GridStack sub-grid ownership 미지원
- 외부 HTML target은 같은 document light DOM만 지원
- Lazy rendering은 content 지연이며 virtualization/skeleton API가 아님
- Runtime network 요청, 저장소, telemetry, 인증, fetch, server integration 없음

`widgets`와 직렬화되는 `data`는 application 소유이므로 권한과 민감정보를 렌더링·저장 전에 검증해야 합니다.

GridStack 13.3 이상에서는 약 300ms 누르고 있어야 터치 이동과 크기 조절이 시작됩니다. 빠르게 쓸어 넘기면 페이지가 스크롤됩니다.

위젯 동작 버튼은 touch 시작을 조상 드래그 핸들로 전달하지 않아 기본 탭 클릭을 유지합니다. 좁은 컨테이너에서는 제목과 버튼 공간을 확보하도록 반응형 컬럼을 설정합니다. 콘텐츠 크기 맞춤 모드의 shell은 실제 콘텐츠 높이를 사용하므로 `height: 100%`로 덮어쓰면 위젯 높이 축소가 막힐 수 있습니다.

Comins 디자인 시스템 없이 사용할 수 있습니다. 위젯 이동·리사이즈의 키보드 대체 조작은 공개 상태 helper나 명령으로 구현할 수 있습니다.

패키지는 타입 선언과 선언 맵을 포함하며 TypeScript 6에서 이를 검증합니다. Firefox 대표 시나리오는 `@firefox-parity`, 모바일 터치 대표 시나리오는 Pixel 7 Chromium 프로필의 `@mobile-touch`로 실행합니다. Chrome 자동화에는 Playwright Chromium을 사용합니다. Chromium 엔진 호환 범위에 Edge 계열 엔진이 포함되며, Edge 제품 자체는 직접 인증하지 않습니다. `1.0.0` 이전에는 최신 공개 버전에만 보안 수정을 적용합니다.

런타임 요청, 원격 리소스 로딩, 텔레메트리와 오류 보고는 애플리케이션에서 처리합니다.
