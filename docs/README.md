# comins-grid-layout Docs

## 현재 버전과 상태

이 디렉터리는 `comins-grid-layout` 0.3.3 기준 사용자 가이드, 패키지 설계, public API, 검증 기준을 관리한다.

변경 범위는 [0.3.3 변경 이력](../CHANGELOG.md#033)을 따른다. 0.3.0 이하에서 올리면 [0.3.1 마이그레이션 안내](../CHANGELOG.md#031)도 확인한다. 복원 전에 저장된 위젯의 ID 중복과 좌표의 유효성을 확인한다.

## 사용자 가이드

**0.3.3** `/core`·`/react`·`/vue` 범위는 [국문 Core/Vue 가이드](ko/15-core-and-vue.md)와 [영문 가이드](user/15-core-and-vue.md)에 별도로 기록한다. `/api`의 프레임워크 선택은 checkout의 React/Vue 실행 예제를 전환한다.

공통 Playground는 `/examples/widget/basic/react`, `/examples/widget/basic/vue`로 진입한다. 예제 메뉴·언어·코드 패널을 공유하고 React/Vue 탭은 초기화된 독립 renderer로 전환한다. 같은 예제는 초기 위젯·배치·컬럼·셀 높이·주요 옵션을 통일한다. API 상세 표도 선택한 프레임워크의 콜백 또는 emit/slot 표기를 사용한다. 기존 React 예제 링크는 유지한다.

- `docs/user`: 영문 primary 가이드. 현재 공개 API, 실행 예제, 상태 소유권, 실패·미지원 경계를 설명한다.
- `docs/ko`: 영문과 동일한 파일 구조의 국문 가이드다.
- 신규 사용자는 `docs/user/01-quick-start.md` 또는 `docs/ko/01-quick-start.md`부터 확인한다.

| English | 한국어 | Playground |
| --- | --- | --- |
| [Quick Start](user/01-quick-start.md) | [빠른 시작](ko/01-quick-start.md) | `/docs/getting-started`, `/examples/widget/basic` |
| [Controlled State and CRUD](user/02-controlled-state-and-crud.md) | [제어 상태와 CRUD](ko/02-controlled-state-and-crud.md) | `/examples/widget/manage` |
| [Widget Interactions and Actions](user/03-widget-interactions-and-actions.md) | [위젯 조작과 액션](ko/03-widget-interactions-and-actions.md) | `/examples/layout/basic`, `/examples/layout/lock`, `/examples/widget/events` |
| [Columns, Arrange, and Reset](user/04-columns-arrange-and-reset.md) | [컬럼, 정렬, 초기화](ko/04-columns-arrange-and-reset.md) | `/examples/layout/arrange` |
| [Persistence](user/05-persistence.md) | [영속화](ko/05-persistence.md) | `/examples/layout/persistence` |
| [Responsive Layouts](user/06-responsive-layouts.md) | [반응형 레이아웃](ko/06-responsive-layouts.md) | `/examples/advanced/responsive` |
| [External Drop Targets](user/07-external-drop-targets.md) | [외부 HTML 드롭 대상](ko/07-external-drop-targets.md) | `/examples/advanced/external-drop-trash` |
| [Palette and Grid Transfer](user/08-palette-and-grid-transfer.md) | [팔레트와 그리드 전송](ko/08-palette-and-grid-transfer.md) | `/examples/advanced/multi-grid/horizontal` |
| [Lazy Rendering](user/09-lazy-rendering.md) | [지연 렌더링](ko/09-lazy-rendering.md) | `/examples/advanced/lazy-load` |
| [Events and Content Resize](user/10-events-and-content-resize.md) | [이벤트와 content resize](ko/10-events-and-content-resize.md) | `/examples/layout/events`, `/examples/widget/events` |
| [Engine Options](user/11-engine-options.md) | [엔진 옵션](ko/11-engine-options.md) | `/examples/layout/lock`, `/examples/advanced/size-to-content` |
| [Advanced GridStack Access](user/12-advanced-gridstack-access.md) | [고급 GridStack 접근](ko/12-advanced-gridstack-access.md) | `/examples/advanced/public-api`, `/api` |
| [Styling, Accessibility, and Boundaries](user/13-styling-accessibility-and-boundaries.md) | [스타일, 접근성, 지원 경계](ko/13-styling-accessibility-and-boundaries.md) | — |
| [Playground](user/14-playground.md) | [Playground](ko/14-playground.md) | `/docs/getting-started`, `/api` |
| [Core and Vue 3 (0.3.3)](user/15-core-and-vue.md) | [Core와 Vue 3 (0.3.3)](ko/15-core-and-vue.md) | `/docs/core-and-vue` (0.3.0 기준), `/examples/widget/basic/react`, `/examples/widget/basic/vue` |

### 현재 예제 확인 순서

| 확인할 내용 | 로컬 경로 | 가이드 |
| --- | --- | --- |
| 기능 목적 → 실행 예제 → 최소 코드 → 상세 API | `/api` | [플레이그라운드](ko/14-playground.md) |
| 이동·리사이즈 잠금과 정적 모드의 차이 | `/examples/layout/lock` | [엔진 옵션](ko/11-engine-options.md) |
| 내용 추가·삭제에 따른 자동 높이 | `/examples/advanced/size-to-content` | [엔진 옵션](ko/11-engine-options.md) |
| 원본을 남기는 복사와 원본을 옮기는 이동 | `/examples/advanced/multi-grid/horizontal` | [팔레트와 그리드 전송](ko/08-palette-and-grid-transfer.md) |
| 컬럼 결정 방식과 배치 정책 비교 | `/examples/advanced/responsive` | [반응형 레이아웃](ko/06-responsive-layouts.md) |
| 내부 스크롤 후 콘텐츠 렌더링 개수 변화 | `/examples/advanced/lazy-load` | [지연 렌더링](ko/09-lazy-rendering.md) |

`npm run dev`로 실행한 서버에서 확인한다. README의 GIF는 전체 UI가 아닌 기능별 축약 촬영이며, 촬영 범위와 재생성 방법은 [GIF 안내](assets/README.md)를 따른다.

## Maintainer 문서

- `01-requirements.md`: 사용자 요구사항을 패키지 관점으로 정리한 문서
- `02-architecture.md`: React 어댑터, GridStack 엔진, transfer, lazy content 경계와 상태 모델 구조
- `03-component-api-draft.md`: 파일명은 유지하지만 내용은 `0.3.3` current 컴포넌트·훅 API reference
- `assets/README.md`: README GIF의 촬영 소스, 버전, 재생성 및 검증 방법
- `04-verification-strategy.md`: Vitest, Playwright, 빌드 검증 기준
- `05-open-questions.md`: resolved product decisions, explicit unsupported behavior, and provider-side boundaries
- `06-transfer-lazy-loading-plan.md`: transfer 구현 완료와 최소 lazy content boundary, 미구현 skeleton/full-lazy 범위를 함께 보존한 부분 구현 계획
- `superpowers/plans/2026-08-28-playground-example-restructure.md`: 3개 메뉴와 기능별 서브 메뉴 Playground 구현 계약

프로젝트 운영 및 기여 절차는 루트 `GUIDE.md`를 따른다.

## Historical Records

`reports/`와 완료된 `superpowers/specs`, `superpowers/plans` 문서는 당시의 결정과 검증 증적이다. 현재 운영 지침을 바꾸는 대상이 아니며, 과거 저장소·환경 참조는 이력으로 유지한다.
