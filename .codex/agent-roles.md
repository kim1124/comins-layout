# Comins agent roles

Use this guide only when selecting a task model or delegated role. Governance
owns this source; adopted checkouts carry its identical `.codex/agent-roles.md`
copy. This role profile revision is local and unpublished (v1.14).

Claude Opus is the main agent. It owns scope, decisions, implementation and the
final report, and directs Codex CLI for cross-verification, documentation and
other delegated work. Codex roles return results to Claude; they do not expand
the task or report completion to the maintainer. Only in a session started
directly in Codex does `comins_orchestrator` take the lead's place.

| Task | Lead | Codex role | Codex model | Reasoning | Scope |
|---|---|---|---|---|---|
| Scope, orchestration and completion | Claude Opus | `comins_orchestrator` | Astra | medium | Codex profile only for a session started directly in Codex |
| Research and evidence gathering | Claude Opus/high | `comins_explorer` | Sol | high | Independent read-only findings, with live web search when the repository does not settle a fact |
| Design review and planning | Claude Opus/high | `comins_planner` | Sol | high | Cross-check design, Core/framework boundaries and migration dependencies |
| Difficult design decisions | Claude Opus/high | `comins_architect` | Astra | high | Cross-check compatibility, state ownership and conflicting alternatives |
| Complex debugging and root cause | Claude Opus/high | `comins_debugger` | Astra | high | Cross-check failure mechanisms in virtualization, drag, async state and type boundaries |
| Review and acceptance | Claude Opus/high | `comins_reviewer` | Sol | high | Cross-check correctness, missing tests and UI/API regressions |
| High-risk integration review | Claude Opus/high | `comins_integrator` | Astra | high | Cross-check public API, security-boundary and cross-worker integration |
| Documentation and other delegated work | Codex, directed by Claude | `comins_worker` | Sol | medium | Write the assigned documents or complete a bounded routine task |
| Deterministic check execution | Codex, directed by Claude | `comins_verifier` | Sol | medium | Run agreed lint/type/unit/E2E/build checks and collect exact-target evidence |
| Deployment, CI and branch operations | Codex, directed by Claude | `comins_operator` | Sol | medium | Execute confirmed procedures within existing target-specific authorization |

Claude Opus writes the implementation and its regression tests, including fixes
for confirmed debugging and review findings.

## Select and run

Name models by family in guidance. Exact model IDs belong only in
`.codex/config.toml`, the role files and the launcher; Codex CLI requires a full
ID there. Never silently substitute an unavailable model.

From the module root, Claude runs Codex through the official CLI with the
maintainer's own login. Set `MODEL_ID` from the matching role file, and name that
role file and `.codex/agent-handoff.md` in `BRIEF`; `-m` alone does not select a
role. Use read-only for research and review. Use live web search actively when
research needs facts outside the repository:

```sh
env -i PATH="$PATH" HOME="$HOME" TMPDIR="${TMPDIR:-/tmp}" \
  codex exec --ephemeral --sandbox read-only -m "$MODEL_ID" \
  -c model_reasoning_effort=high -c 'web_search="live"' "$BRIEF" </dev/null
```

Codex inherits its parent environment, and the Claude Code shell holds session
tokens, an email address and account IDs. Keep `env -i` or an equivalent
allow-list wrapper on every call, including `workspace-write` ones, and add only
the variable names a task needs.

For documentation and other delegated edits, use `--sandbox workspace-write`
with Sol and `model_reasoning_effort=medium`, name the owned paths, and inspect
the resulting diff before accepting it. Do not bypass approvals or the sandbox,
and never pass secrets, credentials or personal data in a brief, search,
environment variable, log or attached file.

For cross-verification, Claude and Codex first reach their findings
independently. Claude checks each Codex finding against the code, tests or cited
source, adopts only confirmed ones, and reports any material disagreement. Use
Sol/high by default and Astra for the roles listed above or when a second view
is warranted. A clear, low-risk edit may skip separate research, planning or
review and rely on its affected checks; when one of those is performed,
cross-verify it. No role is a mandatory workflow stage.

Base Codex execution, planning and unspecified subagents use Sol/medium; named
role files override model and effort for both execution and Plan mode. For a
session started directly in Codex, `scripts/comins-orchestrator.sh` launches
Astra/medium without changing base configuration. A stage change or Markdown
instruction does not switch an active model.

## Verification and escalation

Research, planning, debugging and review use high; delegated documentation,
checks and operations use medium. High is the ceiling for every role, including
Claude. A failure count alone does not justify escalation. Explicitly select any
changed effort in the host; it does not switch automatically.

The implementation owner completes relevant regression checks. A verifier may
execute additional agreed gates and collect logs when useful; assigning one is
optional. Successful evidence remains valid while its source, dependencies and
relevant configuration are unchanged. Reviewers inspect the actual diff, scope,
acceptance criteria and check results and exercise missing high-value UI/API
flows when required; they do not automatically rerun all gates.

Distinguish deterministic test execution from acceptance judgment. A passing
command is evidence for its checked behavior, not full security, browser or
release coverage. Compare expected and actual UI behavior. Report local, CI,
production, failed, skipped and not-run results separately.

Routine status and deployment steps stay with the operator. Unresolved complex
failures, ambiguous merge conflicts or compatibility decisions route to the
architect/debugger within existing scope. This is a judgment-based escalation,
not an automatic retry or model-switch loop. Model roles do not widen approval,
permissions, cost or publication authority.

## Handoff and installation

Use `.codex/agent-handoff.md` once for an assigned delegated task. Pass a bounded
brief containing the actual root, branch/base or dirty snapshot, owned paths,
pre-existing changes, objective, constraints, completion criteria and checks.
Independent reviewers remain read-only; fixes return to Claude.
Do not use the implementation narrative as the only basis for independent review.

From the verified Governance checkout, synchronize managed root guidance/base
config with `comins-reference`, then install project roles:

```sh
node scripts/sync-agent-roles.mjs --target <module-root>
```

Existing conflicting role files require a reviewed migration rather than silent
overwrite. Installation preserves unrelated agents and records source version,
revision, checkout source state and content digests. Project role copies
allow each adopted Comins checkout to resolve this policy independently of
personal defaults. Personal `comins_` copies can be synchronized separately;
other personal agents and global base configuration remain outside this policy.

Repository trust and host support govern whether project config is loaded.
Custom agent files take precedence for their explicit model/effort values.
Begin a fresh session or restart Codex if newly installed roles are not visible;
file validation does not establish actual spawned model behavior or change
already-running chats.

Checked 2026-10-13 against OpenAI's [model guidance](https://developers.openai.com/api/docs/guides/latest-model),
[reasoning effort](https://developers.openai.com/api/docs/guides/reasoning#reasoning-effort)
and [subagent configuration](https://learn.chatgpt.com/docs/agent-configuration/subagents#custom-agents).
The v1.14 assignments follow the maintainer's 2026-12-13 direction and replace
the v1.13 effort adjustments. These assignments are operational choices,
not measured Comins model rankings or verified quality/latency improvements.
