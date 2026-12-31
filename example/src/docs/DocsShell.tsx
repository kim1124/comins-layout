import { type ReactNode, useEffect, useMemo, useRef, useState } from "react";
import { NavLink, useLocation, useNavigate } from "react-router";
import { Highlight, themes } from "prism-react-renderer";
import { PanelLeft, Search } from "lucide-react";

import { apiFeatures, docsNavGroups, docsPages, searchDocs } from "./content";
import type { DocsCodeSample, DocsPage, DocsSearchItem } from "./types";
import { examplesForApi, getLiveExampleUrl, liveExamples, type LiveExampleId } from "./live-examples";
import type { Framework } from "../shared/example-catalog";
import { getVueExampleSource } from "../vue/examples/registry";
import { apiForFramework } from "../shared/framework-api";
import { frameworkExamplePath } from "../shared/framework-navigation";
import { FrameworkSource } from "../playground/FrameworkSource";
import { PaneResizer, PaneShellProvider, PaneToggle, usePaneShell } from "../playground/PaneShell";

function ApiReference() {
  const location = useLocation();
  const [framework, setFramework] = useState<Framework>(() => new URLSearchParams(location.search).get('framework') === 'vue' ? 'vue' : 'react');
  const [active, setActive] = useState<{ owner: string; id: LiveExampleId } | null>(null);
  const canonicalId = (id: LiveExampleId) => liveExamples[id].path.replace(/^\/examples\//, "");
  const vueSample = (id: LiveExampleId): DocsCodeSample => ({ title: "Vue 실행 예제 소스", language: "vue", code: getVueExampleSource(canonicalId(id)) });
  const renderExamples = (owner: string, sectionId: string, name?: string) => (
    <div className="docs-live-examples">
      <div className="docs-live-examples__buttons" aria-label={name ? `${name} 관련 예제` : "실행 예제 선택"}>
        {examplesForApi(sectionId, name).map((id) => (
          <button key={id} type="button" aria-pressed={active?.owner === owner && active.id === id}
            onClick={() => setActive({ owner, id })}>{liveExamples[id].label} 실행</button>
        ))}
      </div>
      {active?.owner === owner ? (
        <section className="docs-live-example" aria-label={`${liveExamples[active.id].label} 실행 영역`}>
          <header>
            <strong>{liveExamples[active.id].label}</strong>
            <a href={`${frameworkExamplePath(canonicalId(active.id), framework)}?locale=ko`} target="_blank" rel="noreferrer">플레이그라운드에서 열기</a>
            <button type="button" onClick={() => setActive(null)}>실행 예제 닫기</button>
          </header>
          <p>{liveExamples[active.id].instruction}</p>
          <iframe data-live-example key={`${framework}:${active.id}`} title={`${liveExamples[active.id].label} 실행 예제`}
            src={getLiveExampleUrl(canonicalId(active.id), framework, "ko")} />
          <FrameworkSource exampleId={canonicalId(active.id)} framework={framework} locale="ko" />
        </section>
      ) : null}
    </div>
  );
  return (
    <div className="docs-reference-list">
      <label>예제 프레임워크 <select aria-label="예제 프레임워크" value={framework} onChange={event => setFramework(event.target.value as Framework)}><option value="react">React</option><option value="vue">Vue 3</option></select></label>
      {framework === "vue" ? <aside><p>Vue 지원은 0.3.0 소스 기준이며 npm 공개 여부는 레지스트리에서 확인합니다. 실행 화면·코드·상세 API는 Vue 기준이며 layoutCommit 등 이벤트는 @layout-commit으로 연결합니다. default/actions 슬롯을 사용하고, onLayoutMutation은 Composable 옵션 콜백을 유지합니다.</p></aside> : null}
      <nav className="docs-api-index" aria-label="API 기능 목차">
        <p>기능을 선택하고 실행 예제로 동작을 확인하세요. 적용 코드 다음에 상세 API가 이어집니다.</p>
        {apiFeatures.map((section) => <a key={section.id} href={`#${section.id}`}>{section.title}</a>)}
      </nav>
      {apiFeatures.map(item => apiForFramework(item, framework)).map((section, index) => (
        <section className="docs-reference-list__group" id={section.id} key={section.id}>
          <h2>
            {index + 1}. {section.title}
          </h2>
          <p>{section.summary}</p>
          <h3>직접 실행하기</h3>
          <p>예제를 선택하면 이 문서 안에서 실행됩니다. 한 번에 하나만 실행하며, 다른 예제로 전환하면 이전 상태는 초기화됩니다.</p>
          {renderExamples(section.id, section.id)}
          <section className="docs-reference-list__subsection" aria-label={`${section.title} 예제 코드`}>
            <h3>최소 적용 코드</h3>
            {(framework === "vue" ? [vueSample(examplesForApi(section.id)[0]!)] : section.samples).map((sample) => (
              <div className="docs-reference-list__sample" key={sample.title}>
                <CodeExample sample={sample} />
              </div>
            ))}
          </section>
          <details className="docs-api-details" open={location.hash === `#${section.id}`}
            onToggle={event => {
              if (!event.currentTarget.open && active?.owner.startsWith(`${section.id}:`)) setActive(null);
            }}>
          <summary>상세 API 보기</summary>
          <p>각 항목의 관련 예제로 이동할 수 있습니다. 타입과 유틸리티의 호출 형태는 코드 및 파라미터 설명을 함께 확인하세요.</p>
          {section.props.length ? (
            <section className="docs-reference-list__subsection" aria-label={`${section.title} Props`}>
              <h3>Props</h3>
              <dl>
                {section.props.map((prop) => (
                  <div className="docs-reference-list__item" key={prop.name}>
                    <dt>
                      <span>{prop.name}</span>
                      <em>{prop.type}</em>
                    </dt>
                    <dd>
                      <p>{prop.description}</p>
                      <small>{prop.detail}</small>
                      {renderExamples(`${section.id}:prop:${prop.name}`, section.id, prop.name)}
                    </dd>
                  </div>
                ))}
              </dl>
            </section>
          ) : null}
          {section.methods?.length ? (
            <section className="docs-reference-list__subsection" aria-label={`${section.title} Methods`}>
              <h3>Methods</h3>
              <dl>
                {section.methods.map((method) => (
                  <div className="docs-reference-list__item" key={method.name}>
                    <dt>
                      <span>{method.name}</span>
                      <em>method</em>
                    </dt>
                    <dd>
                      <p>{method.description}</p>
                      <small>
                        <strong>파라미터:</strong> {method.params}
                      </small>
                      <small>
                        <strong>리턴값:</strong> {method.returns}
                      </small>
                      {renderExamples(`${section.id}:method:${method.name}`, section.id, method.name)}
                    </dd>
                  </div>
                ))}
              </dl>
              {section.methods.map((method) =>
                method.sample && framework === "react" ? (
                  <div className="docs-reference-list__sample" key={method.sample.title}>
                    <h4>간단한 예제 코드</h4>
                    <CodeExample sample={method.sample} />
                  </div>
                ) : null,
              )}
            </section>
          ) : null}
          {section.events?.length ? (
            <section className="docs-reference-list__subsection" aria-label={`${section.title} Events`}>
              <h3>Events</h3>
              <dl>
                {section.events.map((event) => (
                  <div className="docs-reference-list__item" key={event.name}>
                    <dt>
                      <span>{event.name}</span>
                      <em>event</em>
                    </dt>
                    <dd>
                      <p>{event.description}</p>
                      <small>
                        <strong>발생 시점:</strong> {event.when}
                      </small>
                      <small>
                        <strong>페이로드:</strong> {event.payload}
                      </small>
                      {renderExamples(`${section.id}:event:${event.name}`, section.id, event.name)}
                    </dd>
                  </div>
                ))}
              </dl>
            </section>
          ) : null}
          </details>
        </section>
      ))}
    </div>
  );
}

export function DocsShell() {
  const location = useLocation();
  const shellRef = useRef<HTMLDivElement | null>(null);
  const paneShell = usePaneShell(shellRef);
  const page = docsPages.find((candidate) => candidate.path === location.pathname) ?? docsPages[0]!;

  useEffect(() => {
    if (!location.hash) {
      return;
    }

    const frameId = requestAnimationFrame(() => {
      document.getElementById(decodeURIComponent(location.hash.slice(1)))?.scrollIntoView({ block: "start" });
    });

    return () => cancelAnimationFrame(frameId);
  }, [location.hash, location.pathname]);

  return (
    <div className="docs-shell" ref={shellRef}>
      <PaneShellProvider shell={paneShell}>
      <DocsTopNav />
      <div className="docs-shell__body">
        <DocsSidebar />
        <PaneResizer controls="docs-navigation-pane" label="탐색 패널 너비 조절" pane="nav" />
        <main className="docs-shell__content">
          <RouteLifecycleBoundary key={location.pathname} routePath={location.pathname}>
            <DocsArticle page={page} />
          </RouteLifecycleBoundary>
        </main>
      </div>
      </PaneShellProvider>
    </div>
  );
}

function DocsTopNav() {
  return (
    <header className="docs-topnav">
      <div className="docs-topnav__brand" style={{ display: "flex", alignItems: "center", gap: 12 }}>
        <PaneToggle controls="docs-navigation-pane" label="탐색 패널 접기/펼치기" pane="nav" />
        <img src="/comins-symbol.svg" width="36" height="36" alt="" style={{ flexShrink: 0 }} />
        <div>
          <p className="docs-topnav__eyebrow">Comins Playground</p>
          <h1>comins-grid-layout</h1>
        </div>
      </div>
      <GlobalDocsSearch />
    </header>
  );
}

function GlobalDocsSearch() {
  const location = useLocation();
  const navigate = useNavigate();
  const rootRef = useRef<HTMLDivElement | null>(null);
  const [query, setQuery] = useState("");
  const results = useMemo(() => searchDocs(query), [query]);

  useEffect(() => {
    setQuery("");
  }, [location.key]);

  useEffect(() => {
    const handlePointerDown = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) {
        setQuery("");
      }
    };

    document.addEventListener("pointerdown", handlePointerDown);

    return () => document.removeEventListener("pointerdown", handlePointerDown);
  }, []);

  const selectResult = (item: DocsSearchItem) => {
    navigate(`${item.path}${item.hash ?? ""}`);
    setQuery("");

    if (item.hash) {
      setTimeout(() => {
        document.getElementById(decodeURIComponent(item.hash!.slice(1)))?.scrollIntoView({ block: "start" });
      }, 0);
    }
  };

  return (
    <div className="global-docs-search" ref={rootRef}>
      <div className="example-search">
        <Search aria-hidden="true" size={16} />
        <input
          aria-controls={query.trim() ? "global-docs-search-results" : undefined}
          aria-expanded={Boolean(query.trim())}
          aria-label="전체 문서 검색"
          placeholder="전체 문서 검색"
          role="searchbox"
          type="search"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Escape") {
              setQuery("");
            }
          }}
        />
      </div>
      {query.trim() ? (
        <div aria-label="전체 문서 검색 결과" className="global-search-popup" id="global-docs-search-results" role="listbox">
          {results.length ? (
            results.map((item) => (
              <button
                aria-label={`${item.kind} ${item.title} ${item.description}`}
                className="global-search-popup__item"
                key={item.id}
                role="option"
                type="button"
                onClick={() => selectResult(item)}
              >
                <span className="global-search-popup__badge">{item.kind}</span>
                <span>
                  <strong>{item.title}</strong>
                  <small>{item.description}</small>
                </span>
              </button>
            ))
          ) : (
            <p className="global-search-popup__empty">검색된 결과가 없습니다.</p>
          )}
        </div>
      ) : null}
    </div>
  );
}

function DocsSidebar() {
  return (
    <aside aria-label="GridStack 문서" className="docs-sidebar" data-cx-pg-pane="nav" id="docs-navigation-pane">
      <div className="docs-sidebar__heading">
        <PanelLeft aria-hidden="true" size={16} />
        <strong>문서</strong>
      </div>
      <nav aria-label="문서 메뉴">
        {docsNavGroups.map((group) => (
          <section className="docs-sidebar__group" key={group.category}>
            <h2>{group.category}</h2>
            <div className="docs-sidebar__links">
              {group.pages.map((page) => (
                <NavLink className="docs-sidebar__link" key={page.path} to={page.path}>
                  {page.label}
                </NavLink>
              ))}
            </div>
          </section>
        ))}
      </nav>
    </aside>
  );
}

function DocsArticle({ page }: { page: DocsPage }) {
  // /api keeps its inline, per-section live previews; other pages move their example
  // code into the right pane on wide desktop. Below the wide breakpoint the wrappers
  // use `display: contents`, so the existing single-column order is unchanged.
  const hasAside = page.path !== "/api" && page.examples.length > 0;
  const examples = page.examples.map((example, index) => (
    <section className="docs-example-case" id={`${page.path}-example-${index + 1}`} key={`${page.path}-${example.title}`}>
      <header className="docs-example-case__header">
        <h2>
          {index + 1}. {example.title}
        </h2>
        <p>{example.description}</p>
      </header>

      {example.codeSamples.map((sample) => (
        <CodeExample key={`${page.path}-${example.title}-${sample.title}`} sample={sample} />
      ))}
    </section>
  ));
  return (
    <article className={hasAside ? "docs-article docs-article--with-aside" : "docs-article"}>
      <div className="docs-article__main">
      <header className="docs-article__header">
        <p className="docs-article__eyebrow">{page.category}</p>
        <h1>{page.title}</h1>
        <p>{page.summary}</p>
      </header>

      {page.path === "/api" ? (
        <section className="docs-article__body">
          <ApiReference />
        </section>
      ) : page.body ? (
        <section className="docs-article__body">{page.body}</section>
      ) : null}
      </div>

      {hasAside ? (
        <aside aria-label="예제 코드" className="docs-article__aside cx-pg-aside" data-cx-pg-pane="aside" id="docs-example-pane">
          <div className="cx-pg-aside__bar">
            <span className="cx-pg-aside__title">예제 코드</span>
            <PaneToggle controls="docs-example-pane" label="예제 패널 접기/펼치기" pane="aside" />
          </div>
          <PaneResizer controls="docs-example-pane" label="예제 패널 너비 조절" pane="aside" />
          <div className="cx-pg-aside__body">{examples}</div>
        </aside>
      ) : examples}
    </article>
  );
}

function CodeExample({ sample }: { sample: DocsCodeSample }) {
  return (
    <section aria-label={sample.title} className="docs-code">
      <div className="docs-code__header">
        <span>{sample.title}</span>
        <span>{sample.language}</span>
      </div>
      <Highlight code={sample.code.trim()} language={sample.language} theme={themes.github}>
        {({ className, style, tokens, getLineProps, getTokenProps }) => (
          <pre className={`${className} docs-code__pre`} style={style}>
            {tokens.map((line, lineIndex) => (
              <div key={lineIndex} {...getLineProps({ className: "docs-code__line", line })}>
                <span className="docs-code__line-number">{lineIndex + 1}</span>
                <span className="docs-code__line-content">
                  {line.map((token, tokenIndex) => (
                    <span key={tokenIndex} {...getTokenProps({ token })} />
                  ))}
                </span>
              </div>
            ))}
          </pre>
        )}
      </Highlight>
    </section>
  );
}

function RouteLifecycleBoundary({ children, routePath }: { children: ReactNode; routePath: string }) {
  const cleanupCountRef = useRef(0);

  useEffect(() => {
    return () => {
      cleanupCountRef.current += 1;
      if (cleanupCountRef.current > 1) {
        window.__cominsGridLayoutLastUnmount = { routePath };
      }
    };
  }, [routePath]);

  return <>{children}</>;
}
