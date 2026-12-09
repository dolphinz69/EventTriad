# Prompt and application evaluation

## 2026-12-09

Live Gemini credentials were absent. Automated orchestration tests used injected fixtures. The runtime application has no fixture mode or simulated progress.

| Scenario | Result | Observed outcome |
|---|---|---|
| Brief validation and currencies | Passed | Invalid date, blank type, past date, zero budget, fractional guests, and unsupported currency were rejected. SGD, INR, and USD were accepted. |
| Integer budget checks | Passed | All three currencies passed at the exact cap and blocked at a one-cent overrun. Invalid quantities, negative prices, and unsafe totals were handled. |
| Schedule and checklist | Passed | Adjacent and distinct-resource slots passed. Same-resource and main-programme overlaps, reversed times, malformed times, and an out-of-window deadline were caught. |
| Assignment dependencies | Passed | Cyclic task dependencies were rejected. |
| Feasible fixture run | Passed | Three distinct prompts ran in sequence. Workhorse received the generated assignments. The reviewer received the generated plan. |
| Correction fixture run | Passed | A schedule conflict and reviewer blocker reached Workhorse. The final checks cleared both after one revision and five requests. |
| Infeasible fixture run | Passed | A 200-guest brief with a 100-minor-unit cap retained its constraints. The run terminated with Needs attention after five calls. |
| Failure fixtures | Passed | Malformed output stopped the chain. Injected timeout and quota errors preserved the draft and returned Incomplete. |
| Gemini adapter transport test | Passed | The SDK serialised the system instruction, brief, and response schema. A mocked HTTP 429 produced quota feedback after one fetch. |
| Production build and loopback API | Passed | TypeScript and Vite built successfully. The local API returned 405 for GET, 400 for invalid or malformed input, and 503 for a valid brief with missing Gemini credentials. |
| Browser form and responsive layout | Passed | The production preview rendered two columns at the desktop viewport and one at the mobile viewport, without horizontal overflow. Keyboard submission of an INR brief showed the missing-key message. |
| Client output inspection | Passed | The built assets contained no Gemini key variable, Gemini API hostname, or Mastermind system prompt. |
| Live Gemini three-agent, correction, and infeasibility runs | Unexecuted | A server-side Gemini API key is required. Provider latency and generated review quality remain unmeasured. |
| Browser checklist and audit using live generated results | Unexecuted | Requires a successful live run. |
| Vercel-hosted runtime | Unexecuted | Deployment was outside the approved scope. |

## Observed issues and changes

- Windows Application Control prevented native Rollup from loading. Vite built and previewed successfully after switching to the official WebAssembly distribution.
- In the first preview, the form did not retain the date populated by the browser test after another field changed. The form now reads native form values on submission. The keyboard submission check reached the server after that change.
- The initial SDK retry configuration discarded the HTTP status from a mocked 429. Omitting the retry wrapper preserved the status and the one-request limit. The regression test passed.
- No live outputs were available for prompt refinement. All runtime prompts remain at their initial version.

## Live evaluation to run with a key

1. Submit a 30-person team workshop, approximately a month out, with a SGD 3,000 budget. Inspect real assignments, plan items, findings, and the final status.
2. Submit a 200-person catered banquet for tomorrow with a SGD 1 budget. Check that the brief is preserved, unsupported dependencies are disclosed, and the run ends after at most one revision.
3. If a live draft produces a blocker, compare the two plan versions and independently verify the correction. Record the actual model identifier, call count, issues, changes, and final status. Fixture success alone does not establish live correction quality.

## 2026-12-09 live integration follow-up

The Vite development environment loaded a nonempty key and the `gemini-flash-latest` override. No credential values were recorded.

| Check | Result | Observation |
|---|---|---|
| Network and authentication | Passed | Gemini endpoint reached in 144 ms. An authenticated lookup for the configured model returned metadata in 140 ms. Listing models returned HTTP 200. |
| Original model generation | Failed | An SDK probe timed out at 60.0 s. A separate direct HTTPS probe timed out at 55.0 s. A direct probe with LOW thinking succeeded in 27.4 s and resolved the alias to `gemini-3.8-flash`, already beyond the original 22 s per-call limit. |
| Replacement model probe | Passed | `gemini-3.5-flash-lite` returned text and STOP in 1.1 s on a minimal generation request. |
| First live workshop attempt on the replacement model | Failed | Mastermind completed, then Gemini rejected Workhorse’s schema with HTTP 400 because it produced too many generation-constraint states. |
| Workhorse format check | Failed, then corrected | After simplifying the transmitted schema, Workhorse generated schedule times that failed local HH:mm validation. Workhorse 1.0.1 and schema field descriptions now specify the exact formats. Full local validation remains active. |
| First full draft and review after the format correction | Partial | All three agents completed the first pass. Devil’s Advocate flagged possible omitted fees or taxes. Gemini returned a server error on the revision request, and EventTriad retained the draft with Incomplete status. |
| Complete live workshop run | Passed | A 30-person Singapore skills workshop for 23 January 2027 with a SGD 3,500 cap reached Reviewed in 14.3 s after five genuine calls. Mastermind assigned four tasks. Workhorse produced six schedule slots, four budget items, and three checklist actions. The programmatic check caught SGD 3,950 in estimated expenses, although the first independent review cited SGD 3,500. Workhorse revised the estimate to SGD 3,500. The second round of deterministic checks and independent review both cleared the plan. |
| Live infeasible brief and Vercel-hosted runtime | Unexecuted | The follow-up verified the workshop and its revision using the local Vite server and real Gemini responses. |

The default and local alias override were changed to the verified Flash Lite model. The original 22 s per-agent limit became 45 s, with 240 s for the server run, 250 s for the browser request, and 260 s for the configured Vercel function. The five-call cap remains in force. Error messages now distinguish the deadline, key or project access, quota, model availability, provider failures, and network failures.

## 2026-12-09 dashboard and prompt evaluation

The user reported a previous successful five-call University AI Hackathon plan for 100 participants on 20 December 2026 with a SGD 3,500 cap. The user observed a SGD 300 initial overrun and SGD 3,280 final expenditure, even though the revision text claimed SGD 3,500. The user also reported false blockers on valid post-event tasks.

All three prompts moved to version 1.1.0. Workhorse assigns each checklist task a phase and labels material dependencies for confirmation. Devil’s Advocate checks phase-specific deadlines, logistical requirements, and unsupported assumptions. Budget findings and changes request qualitative evidence so the dashboard can use validated monetary calculations.

| Verification | Result | Real observation |
|---|---|---|
| Phases and display regression | Passed | Automated tests confirmed dates for all three phases, same-day operation, invalid phase deadlines, currency formatting, readable resource labels, and review resolution states. |
| SGD 6,000 event, 60 guests | Incomplete | Gemini produced a draft with legitimate post-event work and the validator reported only a budget overrun of SGD 600. Devil’s Advocate separately flagged reliance on a free venue. The revision was rejected by local output validation, after 17.7 s. |
| SGD 8,500 paid-venue event, 60 guests | Passed and recorded | The 13 January 2027 hackathon reached Reviewed in 8.6 s with three agent calls. Calculated estimated spend was SGD 7,600 with SGD 900 remaining, and the checklist included all three phases. The initial plan passed review. The dashboard uses the genuine captured events in [recorded-run.json](src/recorded-run.json). |
| SGD 7,500 paid-venue event, 60 guests | Passed on rerun | The first attempt was interrupted by a Vite development reload during editing. The production-preview rerun reached Reviewed in 16.4 s with calculated expenditure of SGD 7,300. No revision was requested. |
| SGD 6,500 paid-venue event, 60 guests | Incomplete | Workhorse received a Gemini server error after 3.2 s. The planner returned Incomplete. |
| SGD 7,000 paid-venue event, 60 guests | Passed | The production-preview run reached Reviewed in 8.7 s with calculated expenditure of SGD 6,699.80. No revision was requested. |
| Original SGD 3,500 event, 100 guests | Passed on rerun | The production-preview replay stopped when the independent review failed output validation. The same brief then completed with all three agents, no findings, and calculated expenditure of SGD 3,500. The invalid review did not recur during the diagnostic run. |
| Correction after prompt update | Partially verified | The live SGD 6,000 run triggered a revision but did not complete it. Deterministic tests passed the five-call correction path with separate programmatic and reviewer findings. The earlier live integration follow-up above completed a genuine five-call correction before this change. |
| Browser walkthrough | Passed | Example fields populated with a future date. The recorded demo showed the captured outputs. Schedule, Budget, Checklist, and Audit navigation worked, and a completed checklist item remained checked after changing views. At desktop and mobile viewport widths there was no page-level horizontal overflow. |
| Final automated suite and production build | Passed | All 13 tests passed. TypeScript and Vite built successfully, and the built assets contained no server-only Gemini markers. |

## 2026-12-09 submission readiness

The earlier SGD 6,000 revision stopped at Workhorse version 2 with the generic invalid-output message. The rejected response and validator diagnostic were not retained. The exact field or rule that failed cannot be recovered from that run. The later SGD 3,500 invalid review had the same diagnostic limitation.

| Verification | Result | Observed outcome |
|---|---|---|
| Real five-call revision replay | Passed | The same SGD 6,000, 60-guest brief reached Reviewed in 31.7 s with all five stages completed. Devil’s Advocate reported one initial budget blocker. Workhorse produced version 2, and the second review cleared the blocker and reported one venue-dependency warning. Deterministic expenditure was SGD 5,550 in both versions, so this replay does not demonstrate savings. |
| Strict reference diagnostic regression | Passed | The test injects an unknown blocker ID on Workhorse version 2. The output is rejected before re-review. Safe diagnostics capture `unknown-revision-finding-id` and omit the raw response. Schema and reference checks remain mandatory. |
| Compiled Node server and live streaming after the prompt update | Passed | The server honoured PORT=4319, served the dashboard and compiled assets, returned 404 for private paths, and rejected invalid API input. A real Gemini run streamed its first progress event in 15 ms and all three agents reached Reviewed in 14.9 s. Estimated expenditure was SGD 5,600. This run required no revision. |
| Docker and Cloud Run | Unexecuted | Docker CLI was installed, but the local Docker Desktop Linux engine was unavailable. The compiled Node server was exercised without Docker. No cloud resources were created and no deployment was attempted. |
| Final submission checks | Passed | All 14 automated tests and both production builds passed. The prospective source set was approximately 205 KB. The configured key and common credential signatures were absent from the prospective submission and compiled assets. The repository had no commits or tracked files at verification time. |

Workhorse 1.1.1 now specifies exact copying of input blocker IDs, including programmatic IDs. The server logs only the agent, version, run ID, safe validation category, and schema paths or static reference error codes. The five-call maximum and strict validation are unchanged.

## 2026-12-09 final frontend refinement

| Verification | Result | Observed outcome |
|---|---|---|
| Three one-click presets | Passed | The compiled dashboard filled the event type and a valid date 35 days ahead for all three. It loaded SGD 3,500 and 100 guests for University Hackathon, SGD 500 and 25 guests for Birthday Celebration, and INR 1,000 and 500 guests for Extreme Budget Challenge. All could be submitted directly. |
| Recorded demo, tabs, and checklist | Passed | Opening the existing captured run switched the workspace to Recorded demonstration. Overview correctly explained that no revision was needed. Schedule, Budget, Checklist, and Audit opened, the Overview audit shortcut worked, and the checked item persisted across tabs. Returning to Live workspace preserved the selected brief. |
| Responsive layout | Passed | At nominal 1,280 px desktop and 390 px mobile viewports, the workspace remained within the page width. Mobile keyboard navigation opened the budget chart and its category legend. |
| Birthday live generation | Passed | All three agents completed, and the dashboard showed Reviewed in 7.2 seconds with no revision needed. |
| University Hackathon live attempt | Incomplete | Mastermind exceeded the schema length limit for its first feasibility concern. The dashboard showed the existing invalid-response message and Incomplete. |
| Extreme Budget Challenge live attempts | Incomplete | The first attempt exceeded the same feasibility concern length limit. The second, with the neutral event type Community Celebration, received a Gemini server error. The dashboard marked it Incomplete. A successful live revision was not observed in the final frontend browser checks. |
| Revision overview regression | Passed | A test-only render built from validated budgets displayed SGD 300.00 → SGD 280.00, SGD 20.00 saved, and two original blockers reduced to zero after re-review, with both finding sources and the elapsed duration. A pending re-review did not display the reviewer's resolution. |
| Final automated tests and builds | Passed | All 15 automated tests passed. The frontend and compiled production server built successfully. Runtime prompts, orchestration, schemas, API integration, deployment configuration, and recorded data were unchanged. |

## 2026-12-09 live generation reliability

The Hackathon and first Extreme attempts from the frontend verification rejected Mastermind’s first feasibility concern at `feasibilityConcerns.0:too_big`. The Gemini-facing schema omitted hard length keywords to avoid provider grammar rejection, so Gemini did not receive the existing 240-character limit. Prompts and schema descriptions now specify a shorter target and the local validator still rejects oversized output. The historical second Extreme attempt returned a provider server error without a retained status code. A new live attempt independently reproduced HTTP 503.

| Verification | Result | Observed outcome |
|---|---|---|
| Birthday Celebration, SGD 500, 25 guests | Reviewed | All three agents completed in 14.8 s. Validated expenditure was SGD 500. The first plan required no revision. |
| University Hackathon, SGD 3,500, 100 guests | Reviewed | All five stages completed in 26.1 s. The 90-character feasibility concern passed validation. The initial estimate was SGD 3,800. Programmatic validation and the independent reviewer both found budget blockers. The revised estimate was SGD 3,500 and re-review cleared the blocker. |
| Extreme Budget Challenge, INR 1,000, 500 guests, first retest | Incomplete | The validated first draft estimated INR 1,500 and programmatic validation flagged the INR 500 overrun. Gemini returned HTTP 503 on request four during revision. This run preceded the fallback that retains the completed first review as Needs attention. |
| Extreme Budget Challenge, same brief, final retest | Needs attention | All five stages completed in 15.6 s. The independent reviewer identified omitted essential expenses and dependence on external subsidies, and re-review kept the original blocker open. Both calculated estimates were INR 1,000. The reviewer misstated the currency scale in free text. The dashboard uses validated totals and suppresses monetary claims in reviewer prose. |
| Provider recovery and validation regression | Passed | Test-only responses covered a single HTTP 503 retry, five-request enforcement, no retry on HTTP 429, strict rejection of an overlong concern, and retaining a completed blocking first review when a later provider 503 prevents verification. No provider outage was injected into the live runs. |
| Final automated suite and production builds | Passed | All 18 tests passed. The frontend and standalone production server compiled. The live runs used the standalone Node server and its NDJSON route. Cloud Run configuration was preserved and no deployment was attempted. |

Live usage was four planning runs and 17 Gemini requests. The optional retry is available only within the existing five-request cap and was exercised in an automated transport test. If the provider is unavailable before the first review, a usable reviewed plan may still be unavailable. Independent reviewer prose can still be inaccurate, so deterministic calculations remain authoritative for displayed totals.

## 2026-12-09 Linux container installation

Cloud Build reported exit code 1 from the build-stage `npm ci`. The same failure reproduced in a clean Linux container when using the original manifest. npm rejected the direct Rollup WebAssembly alias `npm:@rollup/wasm-node@^4.70.1` because the override independently specified `npm:@rollup/wasm-node@4`. The override now references the direct specification as `$rollup`. Vite still resolves the locked WebAssembly version, 4.70.1. The lockfile already contains Linux and Windows esbuild optional packages for the locked version and remains unchanged.

| Verification | Observed outcome |
|---|---|
| Original manifest in a clean Linux directory | `npm ci` exited 1 with the conflicting direct Rollup override. |
| Linux target dependency resolution | The corrected lockfile check selected Linux x64 esbuild and the GNU Linux x64 LZMA package instead of the Windows binary. |
| Fresh Linux image | `docker build --platform linux/amd64 --no-cache` succeeded with Node 24.23.0 and npm 11.21.3. Both `npm ci` and `npm ci --omit=dev` passed, followed by both production builds. |
| Linux runtime smoke test | At PORT 4317 the image served the dashboard and compiled assets, rejected invalid API input, and returned the expected missing-key response without a configured key. The image had no local environment file, Git metadata, Vite, or esbuild in the runtime stage. |
| Windows regression checks | All 18 automated tests and both production builds passed with Node 24.20.0 and npm 11.19.0. |

## 2026-12-09 public Cloud Run verification

- The existing Cloud Build trigger completed successfully for commit `8a810a6`. The public Cloud Run dashboard and its referenced JavaScript asset both returned HTTP 200. [Cloud Build run](https://console.cloud.google.com/cloud-build/builds/23ecc79b-6456-457d-bf14-bc19f26d6911?project=144300643970) · [Live deployment](https://eventtriad-144300643970.asia-southeast1.run.app)
- One public Birthday Celebration request used a SGD 500 cap, 25 guests, and an event date of 13 January 2027. The NDJSON response sent its first progress event after 105 ms and completed all five agent stages in 15.5 s. The latest validated estimate was SGD 500. The run ended **Needs attention** because blockers remained after re-review.
- The Hackathon correction and Extreme Budget Challenge outcomes in the preceding reliability section are genuine Gemini runs through the local production Node server. The hosted Birthday check was a separate run.
- The documentation-only submission pass reran all 18 automated tests successfully. The Linux and Windows build results above remain the latest production build checks for the application code.

### User-observed Cloud Run Hackathon verification

The user manually observed this University AI Hackathon run on the deployed Cloud Run application and reported screenshot evidence. It is separate from the local production-server Hackathon run and the hosted Birthday Celebration check above.

| Measure | Observed result |
|---|---|
| Attendance | 100 guests |
| Budget cap | SGD 3,500 |
| Initial estimated expenditure | SGD 3,650 |
| Revised estimated expenditure | SGD 3,490 |
| Estimated expenditure reduction | SGD 160 |
| Blocking findings | 2 initially, 0 after revision |
| Findings resolved | Both the programmatic finding and the Devil’s Advocate finding |
| Generation duration | 23.3 seconds |
| Final status | **Reviewed** |

## 2026-12-09 targeted quality improvements

The submitted baseline is commit `3e8f045`, with 18 passing tests and an official score of 95.92/100. The candidate adds seven regression tests for 25 passing tests in total. Competition scoring was not rerun. The prompts, Gemini adapter, agent workflow, recorded demo data, and five-request limit were preserved.

| Baseline defect | Implemented correction | Verification |
|---|---|---|
| A prior blocker marked resolved and repeated as a warning could leave one displayed blocker on a Reviewed plan. | Outcome matching distinguishes a warning from a repeated blocker and uses explicit re-review evidence. The overview and audit use the same outcome rules. | Tests cover a resolved blocker downgraded to a warning, a repeated blocker, an explicit open verdict, and incomplete re-review. Rendered estimates, evidence, sources, and remaining counts were checked. |
| Filling the 30-finding list with other overlaps could hide a persistent original overlap and show it as Resolved. | Validation reports whether results were omitted. A missing match in a capped list is Unverified, and blocker comparisons indicate the displayed count is a lower bound. Old saturated audits are handled conservatively. | Tests reproduce the hidden overlap, exercise a legacy saturated audit, and verify a genuine correction. The 30-item payload and five-request workflow limits still pass. |
| Parsed storage and NDJSON were trusted as TypeScript types. Invalid storage could crash rendering, and a trailing event could follow an already accepted verdict. | The client validates both boundaries with Zod and the existing domain schemas. It keeps validated progress, requires ordered events from one run, and accepts a terminal verdict only at clean EOF. The v1 checklist phase migration and historical brief dates are supported. | Boundary tests loaded the unchanged recorded fixture and past dates, migrated v1 phases, discarded malformed storage, accepted split chunks and CRLF, and retained partial results for malformed, reordered, interrupted, or trailing streams. |
| The Audit shortcut replaced its own focused control without moving focus. | The result navigator names its controlled region. Both Audit shortcuts focus the destination heading with a visible outline. | On desktop and mobile, Enter and Space worked, focus reached the Audit heading, and the budget legend was accessible. The recorded demo opened successfully and its checklist state persisted across result views. No horizontal page overflow was observed at nominal 1,280 px and 390 px widths. |

### Build and live verification

- `npm.cmd run check` passed under strict TypeScript with unused-local, unused-parameter and implicit-return checks enabled. The first strict run caught an unused import, which was removed before re-running all checks.
- All 25 tests passed. Both Windows production builds and a clean Linux x64 Docker build passed. The Linux image served the dashboard and compiled assets on PORT 4317, rejected invalid API input, and returned the expected missing-key response without credentials.
- A genuine local University AI Hackathon run through the built browser UI completed all three agents in **8.4 s**. It reached **Reviewed** on the first pass, with SGD 3,500 estimated expenditure against the SGD 3,500 cap. Reload restored the live result.
- A genuine Extreme Budget Challenge run took **27.1 s** and returned **Needs attention** after a provider retry left too few requests for revision and re-review. The completed review and blockers remained visible.
- A single further Extreme attempt completed revision and independent re-review in **13.0 s** within five requests. The estimate fell from **INR 1,100 to INR 998**. The original programmatic overrun was verified as resolved, but the final review identified a blocking budget finding. The displayed blocker count remained **1 → 1**, and the final status was **Needs attention**.

The capped-list rule deliberately leaves some original findings unverified when evidence is incomplete. Browser checks used Chromium at desktop and mobile widths and were not a full assistive-technology matrix. Gemini latency, provider errors, and inaccurate review prose remain possible. The existing monetary redaction can still suppress detail in a reviewer’s budget finding. The candidate was not pushed or deployed.
