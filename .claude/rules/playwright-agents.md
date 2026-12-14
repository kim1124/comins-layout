---
paths:
  - "test/playwright/**"
  - "specs/**"
---
# Playwright 테스트 에이전트 규칙

- 토큰 절약 순서: 먼저 CLI로 전체 e2e를 돌리고(`npm run test:e2e`), 실패한 spec만 healer에게 넘긴다. 통과한 테스트에는 에이전트를 쓰지 않는다.
- planner: 새 기능·흐름만 탐색한다. 결과는 `specs/<feature>.md`에 쓰고, 사람이 승인하기 전에는 generator를 부르지 않는다.
- generator: 승인된 `specs/*.md`만 입력으로 쓴다. 기존 spec 파일의 패턴(헬퍼, fixture, 태그)을 따른다.
- healer: locator, 대기 조건, 테스트 데이터 준비만 고친다. assertion과 기대값은 바꾸지 않는다. 앱 동작 때문에 assertion이 실패하면 고치지 말고 "앱 버그 가능성"으로 보고한다.
- healer가 고친 뒤에는 바뀐 테스트 파일의 diff를 사용자에게 보여 준다.
- `seed.spec.ts`는 에이전트 실행 환경을 맞추는 시드 파일이다. 로그인 등 공통 준비가 필요하면 여기에 둔다.
