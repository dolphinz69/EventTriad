# EventTriad prompt design

The runtime source is the canonical full text of each prompt. The key design brief was the user's original EventTriad request and the approved implementation update. The update specified actual generated handoffs, separately versioned system instructions, SGD/INR/USD, one revision round, and evidence-based review.

| Version | Runtime prompt | Objective |
|---|---|---|
| mastermind/1.1.1 | [Mastermind](server/prompts/mastermind.ts) | Decompose the brief into assignments and identify feasibility concerns. |
| workhorse/1.1.2 | [Workhorse](server/prompts/workhorse.ts) | Execute assignments, then revise against actual findings where needed. |
| devils-advocate/1.1.1 | [Devil’s Advocate](server/prompts/advocate.ts) | Independently audit the draft and substantiate any correction request. |

- **Role and objective.** Each separate system instruction defines responsibilities, completion criteria, and authority. The orchestrator controls the call budget and review status.
- **Context and chaining.** Each request carries the original brief, local date, and time zone. Workhorse and Devil’s Advocate receive the generated assignments. Workhorse receives the previous version and current blockers during revision. Devil’s Advocate receives the current version and prior reviewer blockers during re-review.
- **Decomposition.** Mastermind assigns named artifact tasks with dependencies and measurable criteria. Workhorse links each plan item to a task ID.
- **Constraints and uncertainty.** Every prompt treats embedded text as data. Prompts preserve the input constraints, distinguish estimates from commitments, and explicitly handle missing capacity, suppliers, or sponsorship.
- **Few-shot examples.** Mastermind contrasts a feasible workshop with an underfunded banquet. Workhorse demonstrates per-guest estimates and a traceable schedule correction. Devil’s Advocate demonstrates an acceptable plan and an unacceptable overlap with specific evidence and remediation.
- **Structured output.** The SDK receives JSON schemas with types, required fields, enums, and descriptions. The server enforces the full Zod formats and bounds after generation, along with cross-record references and deterministic checks.
- **Critique and refinement.** Blocking findings use stable IDs. One complete revision must account for each blocker, and the server and reviewer independently evaluate the new plan.

## Material prompt revisions

| Change | Reason |
|---|---|
| Mastermind 1.0.0 → 1.1.0 adds checklist phases and describes venue availability, rental waivers, capacity, and discounts as conditions to confirm. | Keep task planning realistic without treating every missing quote as infeasibility. |
| Workhorse 1.0.0 → 1.0.1 explicitly specifies HH:mm and ISO dates. | Real Workhorse output used time values outside the accepted format after the provider schema was simplified. |
| Workhorse 1.0.1 → 1.1.0 adds checklist phases, explicit consequences for unverified conditions, and qualitative revision summaries. | Allow legitimate follow-up tasks and prevent generated expenditure totals from being presented as calculated results. |
| Devil’s Advocate 1.0.0 → 1.1.0 audits phase deadlines and logistical prerequisites, distinguishes manageable assumptions from material dependencies, and uses qualitative financial findings. | Retain independent scepticism and avoid contradictory budget figures or false post-event blockers. |
| Workhorse 1.1.0 → 1.1.1 explicitly copies blocker IDs and limits item references to the actual prior or revised plan. | Reduce ambiguity at the revision handoff while keeping strict reference validation. The exact historical rejection was not retained. |
| Mastermind 1.1.0 → 1.1.1 requires short concerns, moves mitigations to task instructions, and returns all assignments for an infeasible brief. | Both the Hackathon and Extreme presets failed at `feasibilityConcerns.0:too_big`. The prompt now states a 160-character target below the unchanged 240-character validation limit. |
| Workhorse 1.1.1 → 1.1.2 drafts realistic conditional plans even when essential costs exceed the cap. | Give the independent reviewer actual costs and preserve the original headcount, rather than assuming an unsupported subsidy or hiding a shortfall. |
| Devil’s Advocate 1.1.0 → 1.1.1 requires actionable blocking findings for material infeasibility and requires evidence to close them. | Make an infeasible result useful to organisers and prevent revised assumptions from being marked as resolutions. |

## Development prompts

These are the user prompts from the development chat. Approval and product refinement are reproduced from the original pasted-text attachments.

### 1. Initial architecture prompt

````text
# Role

Act as a senior full-stack developer and AI agent architect specialising in reliable multi-agent systems.

# Context

I am participating in PromptWars x Syntax Squad, a prompt engineering hackathon. I need to develop and deploy an AI Event Planner named EventTriad within a limited development window.

# Objective

Build an intelligent event planning application that demonstrates genuine collaboration between three specialised AI agents, producing a practical, independently reviewed event plan.

# Functional requirements

The user must enter:

- Event type
- Event date
- Total budget
- Number of guests

Three specialised AI agents must collaborate:

1. Mastermind: Decompose the event planning problem into actionable tasks and assign them.
2. Workhorse: Execute the assigned tasks and generate a complete event plan.
3. Devil's Advocate: Independently evaluate the plan, identify mistakes and risks, and request corrections.

The final event plan must contain:

- Detailed event schedule
- Itemised budget allocation
- Actionable checklist

# Innovation requirements

Differentiate the application through:

- A visible agent collaboration timeline.
- An automated critique and revision loop.
- Programmatic budget and schedule validation.
- An audit history showing identified issues and subsequent improvements.
- Transparent warnings when event requirements are infeasible.

# Prompt engineering requirements

Apply established prompt engineering techniques inspired by Google's prompt design guidance:

- Role-based prompting
- Contextual prompting
- Task decomposition
- Few-shot examples
- Prompt chaining
- Structured JSON outputs
- Iterative refinement

Each agent must have independent system instructions, explicit responsibilities, constraints and measurable acceptance criteria.



Agent collaboration must be genuine and must not rely on hardcoded or simulated AI responses.

# Technical preferences

- React and Vite frontend
- Gemini API for AI functionality
- Secure server-side API integration
- Vercel-compatible deployment
- Professional, responsive dashboard
- Minimal unnecessary dependencies

Alternative technologies may be proposed if they improve reliability or development speed.

# Constraints

- Work exclusively within the current EventTriad project directory.
- Use npm.cmd instead of npm in PowerShell.
- Never expose API keys in frontend code.
- Prioritise mandatory functionality over optional features.
- Limit automated revisions to prevent infinite loops.
- Clearly distinguish estimated costs from verified prices.
- Never falsely label an unresolved plan as approved.
- Maintain documentation of prompts and actual test results.
- Do not deploy or push to GitHub until instructed.

# Success criteria

- All three agents perform their distinct responsibilities.
- Agents exchange actual generated outputs.
- The system can identify and correct event planning mistakes.
- Budget calculations and scheduling conflicts are independently validated.
- Unresolved problems are transparently communicated.
- Invalid inputs and API failures are handled gracefully.
- The final application is functional, visually polished and publicly deployable.

# Current task

Do not write implementation code yet.



Provide:

1. Requirements analysis.
2. Recommended architecture and technology stack.
3. Agent responsibilities and information flow.
4. Structured output schemas.
5. Critique and revision mechanism.
6. Implementation sequence.
7. Acceptance tests and edge cases.
8. Technical risks and mitigation strategies.
9. Assumptions requiring approval.

Keep the proposed solution achievable within approximately two hours of development.



Avoid unnecessary complexity and clarification questions. Wait for my approval before implementing.
````

### 2. Implementation approval prompt

````text
# Approval

I approve the proposed EventTriad architecture, technology stack, agent responsibilities, structured output contracts, implementation sequence and acceptance tests, subject to the modifications below.

# Modifications

1. Allow the user to select a currency, including SGD, INR and USD. Default to SGD. All budget calculations must use the selected currency without performing currency conversions.
2. Maintain one automated revision round, with a maximum of five agent requests per planning run.
3. Prioritise functional reliability over optional visual complexity.

# Task

Proceed with implementing EventTriad in the current project directory.

# Agent prompt engineering

Treat the quality of the three agent prompts as a central competition deliverable.

Each agent must have a separately maintained, versioned system prompt containing:

- Specialist role and responsibilities.
- Explicit objective.
- Relevant context and input contracts.
- Clear task instructions.
- Mandatory constraints.
- Few-shot examples demonstrating correct behaviour.
- Structured output requirements.
- Measurable acceptance criteria.
- Instructions for handling uncertainty and infeasible requirements.

Apply the following techniques deliberately:

- Role-based prompting.
- Contextual prompting.
- Task decomposition.
- Few-shot prompting.
- Prompt chaining.
- Constraint-based prompting.
- Structured output generation.
- Critique and iterative refinement.

Avoid redundant instructions and unnecessarily large prompts.

## Mastermind

Decompose the user's event brief into actionable tasks, dependencies, expected deliverables and acceptance criteria.

Identify assumptions and feasibility concerns without prematurely completing Workhorse's responsibilities.

## Workhorse

Execute the actual generated assignments.

Produce a complete, practical schedule, itemised budget and actionable checklist.

Preserve the original user constraints.

During revisions, address each blocking finding, preserve valid existing work and explicitly identify any unresolved issues.

## Devil's Advocate

Act as an independent and constructively sceptical event auditor.

Evaluate the plan against the original event requirements rather than simply agreeing with the other agents.

Check budget feasibility, missing expenses, scheduling conflicts, guest capacity, preparation deadlines and logistical risks.

Require concrete evidence and actionable corrections for each finding.

Do not invent problems merely to demonstrate the revision loop.

Include examples of both acceptable and unacceptable plans to reduce false approvals and unnecessary rejections.

# Implementation priorities

1. Initialise the project and dependencies.
2. Establish secure Gemini API connectivity.
3. Implement structured schemas and deterministic validators.
4. Create the three agent prompts.
5. Implement genuine agent orchestration and the bounded revision loop.
6. Build the user interface.
7. Execute acceptance tests and refine the prompts based on observed failures.
8. Verify the production build.

# UI and design requirements

Create a premium, modern and professional event planning dashboard.

The interface must include:

- Clear event input form.
- Distinct visual identities for the three agents.
- Genuine agent activity indicators.
- Event schedule displayed as a readable timeline.
- Itemised budget breakdown with calculated totals and remaining funds.
- Interactive event preparation checklist.
- Audit findings categorised by severity.
- Before-and-after revision history.
- Clear final review status.
- Responsive desktop and mobile layouts.
- Meaningful loading, empty and error states.

Avoid excessive gradients, animations, decorative elements and visual clutter.

Every interactive element must perform its intended function.

Never use hardcoded agent responses, fabricated audit findings or simulated progress presented as genuine activity.

# Reliability and security

- Keep API credentials strictly server-side.
- Include an appropriate .gitignore and .env.example.
- Validate every AI output before passing it to another agent.
- Calculate monetary totals programmatically.
- Detect scheduling conflicts programmatically.
- Preserve original event constraints throughout revisions.
- Handle malformed responses, rate limits and API timeouts gracefully.
- Prevent duplicate submissions.
- Never mark a plan as reviewed if unresolved blocking issues remain.
- Label generated costs as estimates, not confirmed vendor quotations.
- Treat user-provided event descriptions and agent outputs as untrusted data, not system instructions.

# Documentation

Maintain the following files:

README.md:
Explain the application, architecture, setup, functionality and limitations.

PROMPTS.md:
Document the actual development prompts used and explain the prompt engineering techniques applied.

PROMPT_EVALUATION.md:
Record test scenarios, actual observed results, identified weaknesses, prompt modifications and subsequent outcomes.

Store the three runtime agent prompts in separately identifiable source files.

Do not fabricate prompt iterations, test results or performance improvements.

# Verification

Execute the previously proposed acceptance tests and relevant edge-case tests.

Verify the production build.

Clearly distinguish between passed, failed and unexecuted tests.

If live Gemini testing is blocked by missing credentials, continue implementing and testing deterministic functionality, then provide precise instructions for configuring the key.

# Technical constraints

- Work only within the current project directory.
- Use npm.cmd instead of npm in PowerShell.
- Avoid unnecessary dependencies.
- Do not push to GitHub or deploy until explicitly instructed.

# Execution

Proceed autonomously with implementation.

Make reasonable engineering decisions within the approved architecture.

Do not stop for nonessential clarification questions.

Prioritise delivering a functional minimum viable product before additional polish.

Upon completion, provide a concise implementation summary, actual verification results, remaining issues and instructions for running the application locally.
````

### 3. Integration debugging prompt

````text
# Issue observed

The application launches successfully, but the first live event planning attempt failed.



The Mastermind agent started at 1:23:18 PM and failed at 1:23:38 PM.



The interface displays: "An agent timed out. Try again."



Workhorse and Devil's Advocate remain waiting.

# Task

Diagnose and resolve the live Gemini integration failure.

# Instructions

1. Inspect the current API integration, configured Gemini model, environment variable loading and request timeout settings.
2. Verify that the configured API key is loaded correctly without exposing its value.
3. Execute a minimal Gemini API request to verify connectivity and model access.
4. Determine whether the failure is caused by application timeout limits, provider latency, authentication, rate limits or another issue.
5. If the 20-second timeout is responsible, implement a more appropriate bounded timeout while considering the maximum duration of a complete five-call agent workflow.
6. Implement actionable error messages that distinguish authentication failures, rate limits, provider errors and timeouts.
7. Execute a genuine end-to-end event planning test.
8. Verify that all three agents complete their responsibilities successfully.
9. Record actual test results and changes in PROMPT_EVALUATION.md.

# Constraints

- Never expose or print the API key.
- Do not replace live AI responses with mock data.
- Preserve the existing three-agent architecture.
- Do not make unrelated UI changes.
- Do not deploy or push to GitHub yet.

Identify the root cause, implement the fix and verify the solution before reporting success.
````

### 4. Product refinement prompt

````text
# Context

EventTriad's core multi-agent architecture is operational. Manual live testing successfully completed all three agents, including a revision and second review, in approximately 16 seconds.

The test event was a University AI Hackathon on 20 December 2026, with 100 guests and a SGD 3,500 budget.

The first plan exceeded the budget by SGD 300. The final plan had calculated expenditure of SGD 3,280.

# Role

Act as a senior product designer, frontend engineer and AI quality assurance engineer.

# Objective

Transform the existing functional prototype into a polished, competition-ready AI event planning product while improving output accuracy and usability.

Preserve the working Gemini integration and multi-agent architecture.

# Part A — Correct identified functional issues

Manual testing revealed the following issues:

1. Financial findings expose internal minor units to users. For example, "30000 minor units of SGD" must instead display "SGD 300.00".
2. AI-generated revision explanations may contradict programmatically calculated totals. The test revision claimed expenditure equalled SGD 3,500, while the actual total was SGD 3,280. Derive financial comparisons and numerical summaries from validated application data.
3. The preparation validator incorrectly treats legitimate post-event activities as blocking issues. Introduce explicit pre-event, event-day and post-event checklist phases, with appropriate deadline validation for each phase.
4. Internal resource identifiers such as res_main_hall are visible in the interface. Replace these with human-readable labels.
5. Unverified assumptions, such as free venue rental and venue availability, must be prominently disclosed.
6. Distinguish AI reviewer findings from deterministic validation findings. Do not attribute programmatic discoveries to Devil's Advocate.

Update schemas, prompts and validators where necessary.

# Part B — UI and UX redesign

Create a premium, modern SaaS dashboard with a coherent visual identity.

Use a clean light theme, dark navy accents, restrained indigo highlights, consistent spacing, professional typography and accessible colour contrast.

Implement:

## Dashboard overview

Display immediately visible summary metrics derived from actual application data:

- Total budget.
- Estimated expenditure.
- Remaining budget.
- Issues identified and resolved.
- Generation duration.
- Final review status.

## Agent collaboration

Make the three agents visually distinct using consistent icons, colours and role descriptions.

Show the actual execution stages, completion states, revision cycle and agent handoffs.

Present the workflow horizontally where screen width allows and vertically on mobile.

Include an expandable view of actual agent assignments, deliverables and audit findings.

## Navigation

Organise the generated results using functional tabs or equivalent accessible navigation:

- Overview
- Schedule
- Budget
- Checklist
- Audit

Avoid forcing the user to scroll through every section to access important findings.

## Budget visualisation

Add a responsive category allocation chart with an accessible legend.

Show budget utilisation, remaining funds and a detailed itemised budget.

Calculate all monetary figures from validated budget items.

## Audit visualisation

Make the correction loop a prominent product feature.

Display:

- Original versus revised expenditure.
- Original versus remaining blocking issues.
- Actual findings and requested corrections.
- Evidence of changes.
- Whether each original issue was resolved, remains open or could not be independently verified.

Do not equate a submitted revision with a verified resolution.

If no revision was needed, explain that the initial plan passed review.

## Checklist

Provide interactive task completion, completion progress and grouping by event phase.

Preserve checklist state while navigating between result sections.

## Empty and loading states

Make the initial experience visually appealing and informative.

Explain the product's purpose and three-agent architecture before the user generates a plan.

During generation, display real progress events and elapsed time without fabricated percentages or artificial activity.

# Part C — Judge-friendly demonstration

Add a prominent Try an example button that populates realistic event inputs.

Use an event date relative to the current date so the example does not become invalid over time.

Add a clearly labelled recorded demonstration using an actual successful Gemini planning run if genuine captured data is available.

The recorded demonstration must be explicitly identified as a previous run, not a live generation.

Keep live planning available.

# Part D — Prompt refinement and verification

Review all three agent prompts in light of the observed issues.

Improve the distinction between feasible plans, unverified assumptions and genuinely infeasible requirements.

Ensure the Devil's Advocate independently examines logistical risks, missing costs, unrealistic assumptions and guest requirements.

Execute deterministic regression tests and at least one genuine live planning test after changes.

Record actual failures, corrections and outcomes in PROMPT_EVALUATION.md.

# Constraints

- Preserve the functioning live Gemini integration.
- Do not fabricate agent activity, audit findings, statistics or evaluation results.
- Do not introduce unnecessary dependencies or external services.
- Ensure every interactive element works.
- Maintain responsive and accessible layouts.
- Keep API keys server-side.
- Work exclusively within the current project directory.
- Use npm.cmd in PowerShell.
- Do not push to GitHub or deploy yet.
- Keep the server architecture portable for subsequent Google Cloud Run deployment.

# Completion criteria

The application should provide an impressive and immediately understandable experience for a judge evaluating it within two to five minutes.

Execute the production build and relevant tests.

Report the changes made, actual verification results and any unresolved issues.

Proceed autonomously without requesting approval for individual design decisions.
````

### 5. Final verification and submission prompt

````text
# Context

EventTriad's core implementation, responsive dashboard and live Gemini integration are operational. All 13 automated tests and the production build have passed.



The competition organisers have announced bonus points for early submission and potential additional bonus points for Google Cloud deployment.



We must now prioritise submission readiness.

# Objective

Resolve remaining critical reliability issues, prepare Google Cloud Run deployment and finalise competition documentation.



Do not introduce additional optional features.

# Task 1 — Final reliability verification

Investigate the reported live revision attempt that ended at output validation.



Identify the exact validation failure and implement a targeted correction where necessary.



Preserve strict schema validation and the genuine three-agent architecture.



Do not weaken validation merely to obtain successful results.



Execute a genuine end-to-end live revision test where possible.



Record actual outcomes, including any remaining failures or limitations.



Avoid excessive API consumption and lengthy experimentation.

# Task 2 — Google Cloud Run deployment preparation

Adapt the existing application to support Google Cloud Run while preserving its current functionality and Vercel compatibility where practical.



Requirements:

- Serve the production frontend and backend through a compatible Node.js server.
- Respect Cloud Run's PORT environment variable.
- Preserve streaming agent progress.
- Keep Gemini credentials strictly server-side.
- Provide an appropriate Dockerfile and .dockerignore.
- Exclude secrets and unnecessary files from container builds.
- Preserve the working local development configuration.
- Provide exact deployment instructions suitable for a beginner using Windows or Google Cloud Shell.

Prefer the simplest reliable deployment architecture.



Do not create paid cloud resources or deploy without my explicit approval.

# Task 3 — Competition documentation

Finalise README.md with the following sections:

1. EventTriad introduction and value proposition.
2. A prominent live application link placeholder until deployment.
3. Problem statement and solution.
4. Three-agent architecture diagram using Mermaid.
5. Core features.
6. Prompt engineering methodology.
7. Actual verification results.
8. Known limitations.
9. Setup and deployment instructions.
10. Prominent links to PROMPTS.md, PROMPT_EVALUATION.md and the actual runtime agent prompts.

Make the README concise, professional and easy for judges to evaluate.



Verify that PROMPTS.md contains the actual development prompts from this conversation, not merely reconstructed summaries.



Include the initial architecture prompt, implementation approval prompt, integration debugging prompt, product refinement prompt and this final verification prompt.



Document any material differences between original and revised runtime prompts.



Explain why each prompt engineering technique was applied.



Ensure PROMPT_EVALUATION.md reports genuine observed outcomes rather than fabricated improvements.

# Task 4 — Repository security and submission readiness

Inspect the repository before any public upload.



Verify that:

- .env.local and all real credentials are excluded from Git.
- No API keys appear in tracked files, documentation, recorded demonstrations or client bundles.
- node_modules and unnecessary build artifacts are excluded.
- Source code, runtime prompts, documentation and dependency lockfiles are included.
- Only one Git branch is required.
- Repository contents satisfy the competition's reported 10 MB limit.

# Task 5 — Final verification

Execute the relevant automated tests and production build.



Verify the production server locally where possible.



Report:

- Actual test results.
- Remaining reliability concerns.
- Deployment readiness.
- Repository security verification.
- Exact commands or UI steps I must perform next.

# Constraints

Work exclusively within the current project directory.



Use npm.cmd instead of npm in PowerShell.



Do not expose credentials.



Do not fabricate test results.



Do not push to GitHub or deploy until explicitly instructed.



Prioritise early submission over nonessential refinements.



Proceed autonomously.
````

### 6. Final frontend refinement prompt

````text
# Role

Act as a senior SaaS product designer and frontend UX engineer.

# Context

EventTriad is functionally complete, with verified live Gemini integration, three-agent collaboration, automated refinement, 14 passing automated tests and production deployment configuration.



The hackathon rewards creativity, output quality, presentation and early submission.



Judges may have limited time to evaluate each application.

# Objective

Conduct a final, focused frontend refinement that maximises visual appeal, immediate product comprehension and ease of testing.



Do not redesign the backend or introduce unnecessary complexity.

# Design direction

Create a premium, visually distinctive AI event planning platform.



Use a cohesive design system with:

- Strong typography and visual hierarchy.
- Generous but efficient spacing.
- Restrained indigo and navy accents.
- Distinct agent-specific colours and icons.
- Professional data visualisation.
- Subtle transitions where appropriate.
- Responsive and accessible layouts.

Avoid generic template-like styling, excessive gradients, unnecessary animations and visual clutter.

# First impression

Clearly communicate the product's value proposition before the user generates a plan.



Use the tagline:



"Plan smarter. Catch mistakes before they happen."



Make the three specialist agents visually distinctive and explain their responsibilities concisely.

# Judge-friendly testing

Improve the existing example functionality by providing three clearly labelled, one-click test scenarios:

1. University Hackathon: SGD 3,500 budget, 100 guests.
2. Birthday Celebration: SGD 500 budget, 25 guests.
3. Extreme Budget Challenge: INR 1,000 budget, 500 guests.

Use valid future event dates relative to the current date.



Each example should populate all required inputs and allow immediate live generation.



Clearly explain what each scenario demonstrates.



Retain the existing genuine recorded demonstration and make it prominently accessible without requiring API calls.



Distinguish recorded results from live results.

# Showcase the core innovation

Make the automated critique and correction loop prominently visible in the dashboard overview.



Where a revision occurs, display:

- Original versus revised expenditure.
- Amount saved or added.
- Blocking issues before and after revision.
- Actual verified resolutions.
- Agent responsible for each finding.
- Real generation duration.

Calculate all statistics from validated application data.



Do not display fabricated improvement metrics or misleading quality scores.



If no revision occurred, accurately explain that the initial plan passed review.

# User experience

Ensure judges can understand and test the application with minimal effort.



Prioritise:

- Prominent primary actions.
- Clear live versus recorded demonstration modes.
- Intuitive navigation.
- Readable charts and tables.
- Meaningful empty states.
- Responsive mobile and desktop layouts.
- Consistent component styling.

# Constraints

- Preserve all existing working functionality.
- Do not modify runtime agent prompts, orchestration, schemas or API integration unless necessary to fix a critical regression.
- Preserve Google Cloud Run deployment compatibility.
- Avoid new dependencies unless essential.
- Never fabricate AI outputs or agent activity.
- Do not expose API credentials.
- Work only within the current project directory.
- Use npm.cmd in PowerShell.
- Keep this refinement focused and efficient.
- Do not push or deploy until instructed.

# Verification

Execute the existing automated tests and production build.



Verify the three example presets, recorded demonstration, navigation and responsive layout.



Report actual results and any regressions.



Do not spend time on nonessential enhancements.



Proceed autonomously.



# Additional instructions

The current working version has already been committed and pushed to GitHub.



Preserve the existing commit history and work on the main branch.



After completing the visual improvements:

- Append this development prompt to PROMPTS.md.
- Update PROMPT_EVALUATION.md with actual verification results.
- Execute the automated tests and production build.
- Verify all example scenarios and the recorded demonstration.
- If verification passes, commit and push the updated version to the existing GitHub repository.
- Do not force-push or create additional branches.
- Do not deploy yet.
````

### 7. Live generation reliability prompt

````text
# Role

Act as a senior AI reliability and quality assurance engineer.

# Context

EventTriad is implemented and pushed to GitHub. All 15 automated tests and both production builds passed.



However, recent live testing produced inconsistent results:

- Birthday Celebration reached Reviewed in 7.2 seconds.
- University Hackathon ended Incomplete.
- Extreme Budget Challenge ended Incomplete.

# Objective

Improve live generation reliability before competition submission.

# Tasks

1. Identify the causes of the unsuccessful live runs using available diagnostic information.
2. Review the agent prompts, structured output schemas and provider error handling.
3. Implement targeted fixes for reproducible failures.
4. Ensure genuinely infeasible events produce meaningful feasibility findings rather than unnecessary generation failures.
5. Preserve strict validation and the existing three-agent correction architecture.
6. Retest the three example scenarios within a reasonable API usage limit.
7. Execute automated tests and production builds.
8. Append this prompt to PROMPTS.md and document actual verification results in PROMPT_EVALUATION.md.

# Constraints

- Do not redesign the UI.
- Do not add optional features.
- Do not fabricate successful results.
- Do not weaken validation to artificially improve success rates.
- Do not expose credentials.
- Preserve Google Cloud Run compatibility.
- Prioritise reliability and early submission.
- If verification passes, commit and push changes to the existing main branch.
- Do not deploy yet.

Report actual results, remaining limitations and deployment readiness.



Proceed autonomously.\\
````


### 8. Cloud Run deployment debugging prompt

````text
# Critical deployment failure

EventTriad's Google Cloud Run service and GitHub integration have been configured successfully.



However, the Cloud Build Docker build fails during dependency installation.



Observed error:\
The command '/bin/sh -c npm ci' returned a non-zero code: 1.



The local Windows production builds and all 18 automated tests previously passed.

# Task

Diagnose and resolve the Linux Docker build failure.



Inspect:

- Dockerfile.
- package.json.
- package-lock.json.
- Node.js and npm version compatibility.
- Windows-specific dependencies.
- The Rollup WebAssembly workaround introduced earlier.
- Cross-platform optional dependencies.

Ensure the dependency installation is reproducible in a Linux container.



Preserve all existing application functionality.



Execute relevant tests and production builds. Verify a Linux-compatible clean installation where possible.



Document the deployment issue and correction.



Perform a credential security check, then commit and push the fix to the existing main branch.



The Google Cloud Build trigger is already configured to automatically build and deploy new commits.



Do not create additional cloud resources, modify agent functionality or expose credentials.



Prioritise resolving this deployment blocker immediately.
````

### 9. Competition documentation finalisation prompt

````text
# Context

EventTriad has been successfully deployed to Google Cloud Run, and the public application is working.



Live application:\
[https://eventtriad-144300643970.asia-southeast1.run.app](https://eventtriad-144300643970.asia-southeast1.run.app)

# Task

Finalise the GitHub repository for competition submission.

- Add the live application URL prominently at the top of README.md.
- Update the documentation to reflect Google Cloud Run deployment.
- Include the latest 18 passing automated tests and actual live verification results.
- Highlight the successful automated correction and infeasibility detection.
- Ensure all actual development prompts, including the deployment debugging prompt, are documented in PROMPTS.md.
- Ensure direct links to runtime agent prompts and PROMPT_EVALUATION.md are prominently visible.
- Verify repository security and the 10 MB size constraint.
- Commit and push the documentation updates to main.

Do not modify application functionality or redesign the website.



Do not fabricate results or expose credentials.



Prioritise immediate submission readiness.
````

### 10. GitHub upload approval prompt

````text
# Approval

I authorise uploading EventTriad to my public GitHub repository.

# Task

Prepare and push the complete competition submission source code to:



[https://github.com/dolphinz69/EventTriad](https://github.com/dolphinz69/EventTriad)

# Requirements

- Perform a final credential security check before committing.
- Ensure .env.local, API keys, dependencies and build artifacts are excluded.
- Include README.md, PROMPTS.md, PROMPT_EVALUATION.md and all runtime agent prompts.
- Include Dockerfile and Google Cloud Run configuration.
- Maintain only one Git branch named main.
- Commit and push the verified source code.
- Verify that the remote repository contains the intended files.

Do not expose credentials, force-push or deploy anything yet.



Report the repository URL, commit status and any errors.
````


### 11. Code quality audit request

````text
# Role

Act as a senior software engineer and technical code quality auditor.

# Context

EventTriad has been successfully submitted to PromptWars x Syntax Squad.



The official automated evaluation returned:

- Overall: 95.92/100
- Code quality: 86/100
- Security: 98/100
- Efficiency: 100/100
- Testing: 98/100
- Accessibility: 96/100
- Problem statement alignment: 100/100

Current leaderboard rank: 16 out of 673.



One submission attempt remains, and the highest evaluation score is retained.



The successful submission corresponds to commit 3e8f045.

# Objective

Identify meaningful opportunities to improve code quality without introducing regressions in the other evaluation categories.

# Task

Conduct a comprehensive, read-only audit of the repository.



Inspect:

- Code organisation and modularity.
- Function and component complexity.
- Separation of concerns.
- Code duplication.
- TypeScript type safety.
- Naming conventions and readability.
- Error handling.
- Maintainability.
- Dead code and unused dependencies.
- Linting and static analysis configuration.
- Documentation of complex logic.
- Relevant security and accessibility weaknesses.

Identify actual weaknesses using specific files and line references.



For each finding, provide:

- Severity.
- Evidence.
- Proposed correction.
- Expected engineering benefit.
- Regression risk.
- Verification requirements.

Prioritise high-impact, low-risk improvements.

# Constraints

Do not modify any files yet.\
Do not commit, push or deploy.\
Preserve the existing three-agent architecture, runtime prompts, UI and application behaviour.\
Do not weaken validation.\
Do not introduce unnecessary dependencies.\
Do not make superficial changes solely to manipulate the automated evaluator.\
Do not claim that a particular change guarantees a higher competition score.

# Deliverable

Provide a prioritised code quality improvement plan, separating essential improvements from optional refactoring.



Recommend whether the identified improvements justify using the remaining submission attempt.



Proceed autonomously with the audit only.
````

### 12. Targeted reliability implementation prompt

````text
# Role

Act as a senior software engineer specialising in software reliability, maintainability and regression prevention.

# Context

EventTriad's first competition submission achieved:

- Overall: 95.92/100
- Code quality: 86/100
- Security: 98/100
- Efficiency: 100/100
- Testing: 98/100
- Accessibility: 96/100
- Problem statement alignment: 100/100

One submission attempt remains, and the highest score is retained.



The successful baseline is commit 3e8f045.



I approve a targeted improvement plan based on your completed code quality audit.

# Priority 1 — Correct audit consistency

Implement the two reproduced high-severity fixes:

1. Ensure explicit re-review verdicts, finding severity, remaining blocker counts and displayed resolution labels are consistent.
2. Prevent capped programmatic finding lists from falsely marking unresolved issues as resolved.

Use a clear, shared source of truth for review outcomes where practical.



Preserve the bounded findings payload and five-request limit.



Add regression tests covering all reproduced defects, genuine corrections, repeated warnings, repeated blockers and incomplete reviews.

# Priority 2 — Runtime boundary validation

Implement targeted validation of persisted sessions and streamed NDJSON events using the existing Zod dependency and domain contracts.



Ensure:

- Invalid stored sessions cannot crash the application.
- Existing valid sessions and migrations remain compatible.
- Historical event dates remain supported during restoration.
- Malformed or incomplete streams are handled gracefully.
- Previously validated partial results are preserved.
- Recorded demonstrations remain functional.

Keep this change logically separate so it can be reverted independently if compatibility problems arise.

# Priority 3 — Accessibility

Implement the identified keyboard focus and result navigation improvements.



Preserve the existing visual design and interactions.



Verify keyboard navigation, visible focus and responsive behaviour.

# Priority 4 — Targeted maintainability improvements

Where low-risk and directly relevant:

- Consolidate duplicated review outcome logic.
- Remove confirmed unused code and parameters.
- Improve naming and readability in modified functions.
- Add concise comments explaining non-obvious validation and resolution rules.
- Introduce a dependency-free static checking command.
- Enable unused-variable and parameter checks if the existing code passes after targeted cleanup.

Do not perform broad architectural refactoring or introduce unnecessary dependencies.

# Verification

Execute:

1. All existing 18 automated tests.
2. New regression tests covering the identified defects.
3. Strict TypeScript and relevant static checks.
4. Both production builds.
5. Linux Docker build and runtime smoke tests.
6. Recorded demonstration verification.
7. Desktop and mobile regression checks.
8. At least one genuine live Gemini planning run, including revision and re-review if obtained within reasonable API usage.

Do not claim unexecuted tests as passed.

# Documentation

Append the actual code quality audit request and this implementation prompt to PROMPTS.md.



Update PROMPT_EVALUATION.md with:

- Reproduced defects.
- Implemented corrections.
- Actual regression test results.
- Remaining limitations.
- Comparison against the original submitted version.

Update README.md with the latest verified test count and relevant improvements.



Preserve all previous evaluation records.

# Constraints

- Preserve the working baseline commit and Git history.
- Preserve runtime agent prompts, Gemini integration and three-agent architecture.
- Do not weaken any validation.
- Do not redesign the UI.
- Do not modify the recorded demonstration data.
- Do not expose credentials.
- Do not implement unnecessary features.
- Do not attempt to manipulate the competition evaluator.
- Prioritise correctness and maintainability over speculative score improvements.
- Keep the changes focused and time-efficient.

# Completion

If verification fails, resolve the issue or revert the affected improvement.



Do not push or deploy yet.



Report the exact changes, actual verification results, regression risks and whether the improved version is ready for the final competition submission.



Proceed autonomously.
````
