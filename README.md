# AI PR / Code Reviewer Bot

A small Next.js demo that runs an LLM-based first-pass code review over a diff — either pasted
directly or fetched from a public GitHub pull request — and returns a structured, severity-tagged
result instead of a wall of freeform text.

## Why this exists

In production I've used AI tools (Copilot, Claude, ChatGPT) to speed up code generation and review
without loosening engineering standards — treating model output as a fast first draft that still
has to pass the same review bar as anything else. This project is a small, self-contained
demonstration of that idea applied specifically to code review: force the model into a fixed JSON
schema, cap what you send it, rate-limit it, and handle its failure modes explicitly, so the
"AI-assisted" step is predictable enough to build a real workflow around.

## What it does

1. **Paste a unified diff** directly into a textarea — always works, no external dependency.
2. **Paste a public GitHub PR URL** (`https://github.com/owner/repo/pull/123`) — the server parses
   `owner/repo/number` and fetches the diff, unauthenticated, from
   `https://patch-diff.githubusercontent.com/raw/{owner}/{repo}/pull/{number}.diff`. This only
   works for public repos and is subject to GitHub's unauthenticated rate limit, so it may
   occasionally fail for that reason alone — that's expected, not a bug.

Either way, the diff is capped at ~30KB before being sent to the model (truncated with a clear
note if longer) to bound token usage and cost.

The server calls Gemini with `responseSchema`-forced structured output:

```ts
{
  summary: string;
  riskLevel: "low" | "medium" | "high";
  issues: {
    file: string;
    line: number | null;
    severity: "bug" | "security" | "style" | "performance";
    comment: string;
  }[];
  suggestions: string[];
}
```

The UI renders a color-coded risk badge, the summary, issues grouped and color-coded by severity
(security = red, bug = orange, performance = blue, style = gray), and a suggestions list. Empty
diffs, "no issues found", and error states (bad PR URL, GitHub rate limit, Gemini rate limit,
missing API key) are all handled explicitly rather than left to crash or render blank.

## Tech stack

- **Next.js 13.5 (App Router)**, TypeScript, Tailwind CSS
- **Google Gemini** (`@google/generative-ai`) for the review itself, with `responseMimeType:
  "application/json"` + `responseSchema` to force structured output instead of parsing freeform
  text
- No database, no auth, no extra HTTP client — Node's built-in `fetch` is used for the GitHub diff
  fetch

> **Node/Next.js version note:** this was built against Node 18.16.0. Next.js 14.x hard-requires
> Node ≥18.17.0 and refuses to build below that, so this project pins **Next.js 13.5.11** (the
> latest patched 13.x release, App Router stable, Route Handlers supported) instead of 14, which
> is the closest compatible version that produces a clean `npm run build` on this machine. On Node
> ≥18.17 you can safely bump `next` and `eslint-config-next` to a current 14.x release with no
> code changes required.

## Architecture notes

- **Structured output, not prompt-and-hope**: `lib/gemini.ts` wraps the Gemini SDK and forces a
  JSON schema on the response (`responseSchema` + `responseMimeType: "application/json"`), so the
  API route can trust the shape of what comes back instead of regex-parsing model prose.
- **Diff-size capping**: `app/api/review/route.ts` truncates any diff to ~30KB (by UTF-8 bytes)
  before it's sent to the model, with a note surfaced to the user when truncation happens. This
  bounds token usage/cost per request regardless of how large a pasted diff or PR is.
- **In-memory rate limiting**: `lib/rateLimit.ts` implements a simple fixed-window limiter (5
  requests/minute per client IP) held in a `Map` in server memory. This is intentionally simple
  and has a known limitation: it resets on every server restart/redeploy and does **not** work
  correctly across multiple serverless instances (each instance gets its own map, so the effective
  limit multiplies with instance count). For a real multi-instance deployment, swap this for a
  shared store — e.g. Upstash Redis with `@upstash/ratelimit`, which is a near drop-in replacement
  behind the same `checkRateLimit`/`getClientIp` interface.
- **Unauthenticated GitHub diff fetch**: PR diffs are fetched from
  `patch-diff.githubusercontent.com` with no GitHub token, so it only works for public repositories
  and shares GitHub's unauthenticated-request rate limit with every other unauthenticated caller
  from the same IP. A 403/429 from GitHub is surfaced to the user as a clear, retryable error
  rather than a crash. Adding a `GITHUB_TOKEN` and an `Authorization` header would raise this limit
  substantially if needed.

## Running locally

```bash
npm install
cp .env.example .env.local   # then fill in GEMINI_API_KEY
npm run dev
```

Open [http://localhost:3000](http://localhost:3000). Without `GEMINI_API_KEY` set, the API route
still runs and returns a clean, explicit config error instead of crashing — useful for verifying
the rest of the app before wiring up a real key.

Get a Gemini API key from [Google AI Studio](https://aistudio.google.com/apikey).

## Deploying to Vercel

1. Push this repo to GitHub (or another Git provider Vercel supports).
2. Import the project in Vercel.
3. Set the `GEMINI_API_KEY` environment variable in the Vercel project settings.
4. Deploy — no other configuration is required.

Note that the in-memory rate limiter is per-instance, so on Vercel's serverless platform the
effective limit is per-instance-per-minute, not strictly global; see the architecture note above
for the upgrade path if that matters for your use case.
