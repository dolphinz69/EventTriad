# EventTriad

**[Open EventTriad on Google Cloud Run](https://eventtriad-144300643970.asia-southeast1.run.app)**

EventTriad turns an event brief into a schedule, budget, and preparation checklist. Three Gemini agents plan, draft, and independently review the result. The audit shows why a plan changed and which issues remain open.

[Development prompts](PROMPTS.md) · [Verification log](PROMPT_EVALUATION.md) · Runtime prompts [Mastermind](server/prompts/mastermind.ts) · [Workhorse](server/prompts/workhorse.ts) · [Devil’s Advocate](server/prompts/advocate.ts)

## Problem and solution

A single planning draft can hide conflicting activities, missing costs, or assumptions about space and staffing. EventTriad pairs independent AI review with deterministic budget, schedule, and deadline checks. A blocker can trigger one revision. The dashboard only marks the plan **Reviewed** when all required checks and reviews finish without unresolved blockers.

## Architecture

```mermaid
flowchart LR
    Brief[Event brief] --> M[Mastermind]
    M -->|Assignments| W[Workhorse]
    W -->|Plan| A[Devil's Advocate]
    W -->|Plan| V[Programmatic checks]
    A --> G{Blocking issues?}
    V --> G
    G -->|First pass with blockers| W
    G -->|No blockers or revision used| R[Plan and audit]
```

The Node route streams real progress and review events. Vite serves the dashboard in development, the production Node server serves it on Cloud Run, and Vercel can use the same API handler.

## Core features

- Detailed schedule, estimated budget in SGD, INR or USD, and a phased interactive checklist.
- Agent timeline, source-labelled findings, and before-and-after comparisons calculated from validated data.
- **Try an example** fills a current brief for the University Hackathon, Birthday Celebration, or Extreme Budget Challenge. **View recorded demo** opens a genuine previous Gemini run without an API request.

## Prompt engineering

Role-specific system prompts separate drafting from independent review. Decomposition produces explicit task assignments. Chaining passes the actual output between agents. Few-shot examples specify useful estimates, feasible assumptions, and evidence-based blockers. Structured JSON and strict validation protect each handoff. One bounded revision lets Workhorse address concrete findings while preserving the brief. [Prompt history and rationale](PROMPTS.md)

## Verified results

All **18 automated tests** and both production builds passed. A clean Linux Docker build, runtime smoke test, and the automated Cloud Build check passed. [Deployment build](https://console.cloud.google.com/cloud-build/builds/23ecc79b-6456-457d-bf14-bc19f26d6911?project=144300643970)

The local submission candidate passed **25 automated tests**, strict TypeScript checks, both production builds, and a clean Linux image smoke test. It keeps verified review verdicts consistent with blocker counts, avoids inferring resolutions from capped findings, validates saved sessions and streamed results, and puts keyboard focus on the Audit heading. [Candidate verification](PROMPT_EVALUATION.md#2026-12-09-targeted-quality-improvements)

On the public Cloud Run service, the dashboard and JavaScript asset returned HTTP 200. A live Birthday Celebration request streamed all five agent stages in 15.5 s and ended **Needs attention**, with blockers still open after revision. [Hosted verification](PROMPT_EVALUATION.md#2026-12-09-public-cloud-run-verification)

**User-verified Cloud Run run:** University AI Hackathon, 100 guests, SGD 3,500 budget. The estimated expenditure fell from **SGD 3,650 to SGD 3,490**, a reduction of **SGD 160**. Both blocking findings, one programmatic and one from Devil’s Advocate, were resolved. The run finished in **23.3 s** with status **Reviewed**. [Screenshot-backed manual verification](PROMPT_EVALUATION.md#user-observed-cloud-run-hackathon-verification)

| Live Gemini scenario | Observed outcome on the local production Node server |
|---|---|
| University Hackathon · 100 guests · SGD 3,500 cap | **Reviewed** in 26.1 s. Programmatic checks and the reviewer caught an estimated SGD 300 overrun. A five-call revision brought the estimate from SGD 3,800 to SGD 3,500, and re-review cleared the blocker. |
| Extreme Budget Challenge · 500 guests · INR 1,000 cap | **Needs attention** in 15.6 s. The reviewer identified omitted essential expenses and reliance on subsidies. All five calls completed, with the blocker still open after re-review. |

[Live test details and remaining failure modes](PROMPT_EVALUATION.md#2026-12-09-live-generation-reliability)

## Limitations

EventTriad plans one event day in Singapore time. Estimates, venue availability, and third-party commitments require confirmation. A run allows up to five Gemini requests, including one retry for eligible server errors. If an outage prevents a completed review, the result can be **Incomplete**. The live endpoint has no durable per-user rate limiter.

## Run locally

Use Node.js 22.12 or later. In PowerShell, from the repository root:

```powershell
npm.cmd ci
Copy-Item .env.example .env.local
```

Set `GEMINI_API_KEY` in the ignored `.env.local` file. `GEMINI_MODEL` defaults to `gemini-3.5-flash-lite`. Run `npm.cmd run dev` for development, or use the commands below for the compiled Node server at [localhost:8080](http://localhost:8080).

```powershell
npm.cmd run check
npm.cmd test
npm.cmd run build
npm.cmd start
```

## Google Cloud Run deployment

The public service runs in `asia-southeast1`. The repository’s GitHub integration triggers Cloud Build on pushes to `main`.

The steps below reproduce the setup in another authorised project. Source deployment uses Cloud Build and Artifact Registry and can incur charges. [Deploy from source](https://docs.cloud.google.com/run/docs/deploying-source-code) · [Configure secrets](https://docs.cloud.google.com/run/docs/configuring/services/secrets)

1. In Google Cloud Console, select a project with billing enabled. Note its **project ID** and **project number**. On Windows, install the Google Cloud CLI and run `gcloud auth login`. Alternatively, open Cloud Shell and upload and extract a source-only ZIP made with `git archive` after committing the reviewed files. In either shell, change to the directory containing `Dockerfile`.
2. Replace `PROJECT_ID` and `PROJECT_NUMBER` in the commands below. Use a project administrator account for the one-time API and IAM setup.

   ```text
   gcloud config set project PROJECT_ID
   gcloud services enable run.googleapis.com cloudbuild.googleapis.com artifactregistry.googleapis.com secretmanager.googleapis.com
   gcloud projects add-iam-policy-binding PROJECT_ID --member=serviceAccount:PROJECT_NUMBER-compute@developer.gserviceaccount.com --role=roles/run.builder
   gcloud iam service-accounts create eventtriad-runtime --display-name=EventTriad-runtime
   ```

3. Open **Security → Secret Manager → Create secret** in Cloud Console. Name it `eventtriad-gemini-key`, enter the key directly in **Secret value**, and create it. Grant the runtime identity access only to this secret. If an administrator is running setup for a different deployer, that deployer needs **Cloud Run Source Developer** and **Service Usage Consumer** on the project and **Service Account User** on the runtime identity. They also need permission to make the service public.

   ```text
   gcloud secrets add-iam-policy-binding eventtriad-gemini-key --member=serviceAccount:eventtriad-runtime@PROJECT_ID.iam.gserviceaccount.com --role=roles/secretmanager.secretAccessor
   ```

4. Check the source upload list with `gcloud meta list-files-for-upload`. Confirm it excludes `.env.local`, dependencies, and generated output. Then deploy with the repository Dockerfile. The command grants unauthenticated access so judges can use the URL.

   ```text
   gcloud run deploy eventtriad --source . --region asia-southeast1 --service-account=eventtriad-runtime@PROJECT_ID.iam.gserviceaccount.com --set-secrets=GEMINI_API_KEY=eventtriad-gemini-key:1 --set-env-vars=GEMINI_MODEL=gemini-3.5-flash-lite --timeout=260s --min-instances=0 --max-instances=2 --allow-unauthenticated
   gcloud run services describe eventtriad --region asia-southeast1 --format="value(status.url)"
   ```

5. Open the new URL in a signed-out browser, check the recorded demo, and generate one live plan.

The container listens on Cloud Run’s `PORT`. The server caps planning at 240 seconds and streams NDJSON progress on the same connection. Vercel remains available with the Vite preset, Fluid compute, and server-side `GEMINI_API_KEY`. [Cloud Run runtime contract](https://docs.cloud.google.com/run/docs/container-contract)

## Source submission

One Git branch is sufficient. Inspect `git status --short --ignored` and stage only the source, configs, prompts, tests, documentation, lockfile, and the recorded demo. After reviewing the staged paths and committing, create a source-only archive with `git archive --format=zip --output=EventTriad.zip HEAD`. Submit that archive or the repository link as requested by the organisers.
