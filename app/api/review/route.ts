import { NextRequest, NextResponse } from "next/server";
import { SchemaType } from "@google/generative-ai";
import { generateJson, GeminiConfigError, GeminiRequestError } from "@/lib/gemini";
import { checkRateLimit, getClientIp } from "@/lib/rateLimit";
import type { ReviewRequestBody, ReviewResult } from "@/lib/types";

export const runtime = "nodejs";

const MAX_DIFF_BYTES = 30 * 1024; // ~30KB cap to bound token usage
const PR_URL_PATTERN = /^https:\/\/github\.com\/([\w.-]+)\/([\w.-]+)\/pull\/(\d+)\/?$/i;

const RESPONSE_SCHEMA = {
  type: SchemaType.OBJECT,
  properties: {
    summary: { type: SchemaType.STRING },
    riskLevel: {
      type: SchemaType.STRING,
      enum: ["low", "medium", "high"],
    },
    issues: {
      type: SchemaType.ARRAY,
      items: {
        type: SchemaType.OBJECT,
        properties: {
          file: { type: SchemaType.STRING },
          line: { type: SchemaType.INTEGER, nullable: true },
          severity: {
            type: SchemaType.STRING,
            enum: ["bug", "security", "style", "performance"],
          },
          comment: { type: SchemaType.STRING },
        },
        required: ["file", "severity", "comment"],
      },
    },
    suggestions: {
      type: SchemaType.ARRAY,
      items: { type: SchemaType.STRING },
    },
  },
  required: ["summary", "riskLevel", "issues", "suggestions"],
};

const SYSTEM_INSTRUCTION = `You are a senior backend engineer performing a rigorous code review on a unified diff.
Review the diff for bugs, security issues, performance problems, and style/consistency issues.
Be specific and reference file paths and line numbers from the diff hunks when possible.
If a line number cannot be determined, use null for "line".
If you find no notable issues, return an empty "issues" array and explain why in "summary" (e.g. "no significant issues found").
Keep "summary" to 2-4 sentences. Keep each issue "comment" concise (1-3 sentences).
Always return valid JSON matching the provided schema, with no additional commentary.`;

function truncateDiff(diff: string): { text: string; truncated: boolean } {
  const bytes = Buffer.byteLength(diff, "utf8");
  if (bytes <= MAX_DIFF_BYTES) {
    return { text: diff, truncated: false };
  }
  // Truncate by bytes to stay accurate for multi-byte characters, then trim to a clean boundary.
  const truncatedBuffer = Buffer.from(diff, "utf8").subarray(0, MAX_DIFF_BYTES);
  const text = truncatedBuffer.toString("utf8");
  return { text, truncated: true };
}

function extractPrParts(prUrl: string): { owner: string; repo: string; number: string } | null {
  const match = prUrl.trim().match(PR_URL_PATTERN);
  if (!match) return null;
  const [, owner, repo, number] = match;
  return { owner, repo, number };
}

async function fetchDiffFromGitHub(prUrl: string): Promise<
  { ok: true; diff: string } | { ok: false; status: number; error: string }
> {
  const parts = extractPrParts(prUrl);
  if (!parts) {
    return {
      ok: false,
      status: 400,
      error: "That doesn't look like a GitHub PR URL. Expected format: https://github.com/{owner}/{repo}/pull/{number}",
    };
  }

  const diffUrl = `https://patch-diff.githubusercontent.com/raw/${parts.owner}/${parts.repo}/pull/${parts.number}.diff`;

  let res: Response;
  try {
    res = await fetch(diffUrl, { headers: { Accept: "text/plain" } });
  } catch {
    return {
      ok: false,
      status: 502,
      error: "Could not reach GitHub to fetch the diff. Check your connection and try again.",
    };
  }

  if (res.status === 404) {
    return {
      ok: false,
      status: 404,
      error: "PR not found. It may be private, deleted, or the URL may be incorrect.",
    };
  }

  if (res.status === 403 || res.status === 429) {
    return {
      ok: false,
      status: 429,
      error: "GitHub's unauthenticated rate limit was hit while fetching this diff. Please try again in a few minutes, or paste the diff directly instead.",
    };
  }

  if (!res.ok) {
    return {
      ok: false,
      status: 502,
      error: `GitHub returned an unexpected error (status ${res.status}) while fetching the diff.`,
    };
  }

  const diff = await res.text();
  if (!diff || !diff.trim()) {
    return {
      ok: false,
      status: 502,
      error: "GitHub returned an empty diff for this PR.",
    };
  }

  return { ok: true, diff };
}

export async function POST(req: NextRequest) {
  const ip = getClientIp(req.headers);
  const rateLimit = checkRateLimit(ip);
  if (!rateLimit.allowed) {
    return NextResponse.json(
      {
        error: "Too many requests. This demo is limited to 5 reviews per minute per client.",
        retryAfterSeconds: rateLimit.retryAfterSeconds,
      },
      { status: 429 }
    );
  }

  let body: ReviewRequestBody;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Request body must be valid JSON." }, { status: 400 });
  }

  const hasDiff = typeof body.diff === "string" && body.diff.trim().length > 0;
  const hasPrUrl = typeof body.prUrl === "string" && body.prUrl.trim().length > 0;

  if (hasDiff && hasPrUrl) {
    return NextResponse.json(
      { error: "Provide either 'diff' or 'prUrl', not both." },
      { status: 400 }
    );
  }

  if (!hasDiff && !hasPrUrl) {
    return NextResponse.json(
      { error: "Provide either a 'diff' (unified diff text) or a 'prUrl' (GitHub PR URL)." },
      { status: 400 }
    );
  }

  let rawDiff: string;

  if (hasPrUrl) {
    const result = await fetchDiffFromGitHub(body.prUrl as string);
    if (!result.ok) {
      return NextResponse.json({ error: result.error }, { status: result.status });
    }
    rawDiff = result.diff;
  } else {
    rawDiff = body.diff as string;
  }

  if (!rawDiff || !rawDiff.trim()) {
    return NextResponse.json({ error: "The diff is empty. Nothing to review." }, { status: 400 });
  }

  const { text: diffText, truncated } = truncateDiff(rawDiff);

  const prompt = `Review the following unified diff.${
    truncated
      ? `\n\nNote: the diff was truncated to roughly the first ${Math.round(MAX_DIFF_BYTES / 1024)}KB before being sent to you; only review what is shown below.`
      : ""
  }\n\n\`\`\`diff\n${diffText}\n\`\`\``;

  try {
    const result = await generateJson<ReviewResult>({
      prompt,
      responseSchema: RESPONSE_SCHEMA,
      systemInstruction: SYSTEM_INSTRUCTION,
    });

    return NextResponse.json({
      ...result,
      meta: {
        truncated,
        diffBytesSent: Buffer.byteLength(diffText, "utf8"),
      },
    });
  } catch (err) {
    if (err instanceof GeminiConfigError) {
      return NextResponse.json(
        {
          error:
            "GEMINI_API_KEY is not set on the server. Set it in your environment (see .env.example) before using this demo.",
        },
        { status: 500 }
      );
    }
    if (err instanceof GeminiRequestError) {
      return NextResponse.json({ error: err.message }, { status: err.status ?? 500 });
    }
    return NextResponse.json(
      { error: "Something went wrong while reviewing this diff. Please try again." },
      { status: 500 }
    );
  }
}
