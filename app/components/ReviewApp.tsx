"use client";

import { useMemo, useState } from "react";
import type { ReviewIssue, ReviewResult, Severity } from "@/lib/types";

type Mode = "diff" | "prUrl";

type ApiResponse = (ReviewResult & { meta?: { truncated: boolean; diffBytesSent: number } }) | { error: string; retryAfterSeconds?: number };

const SEVERITY_ORDER: Severity[] = ["security", "bug", "performance", "style"];

const SEVERITY_STYLES: Record<Severity, { label: string; badge: string; card: string }> = {
  security: {
    label: "Security",
    badge: "bg-red-600 text-white",
    card: "border-red-300 bg-red-50 dark:border-red-900 dark:bg-red-950/40",
  },
  bug: {
    label: "Bug",
    badge: "bg-orange-500 text-white",
    card: "border-orange-300 bg-orange-50 dark:border-orange-900 dark:bg-orange-950/40",
  },
  performance: {
    label: "Performance",
    badge: "bg-blue-600 text-white",
    card: "border-blue-300 bg-blue-50 dark:border-blue-900 dark:bg-blue-950/40",
  },
  style: {
    label: "Style",
    badge: "bg-gray-500 text-white",
    card: "border-gray-300 bg-gray-50 dark:border-gray-700 dark:bg-gray-900/40",
  },
};

const RISK_STYLES: Record<ReviewResult["riskLevel"], string> = {
  low: "bg-green-600 text-white",
  medium: "bg-amber-500 text-white",
  high: "bg-red-600 text-white",
};

const SAMPLE_DIFF = `diff --git a/src/utils/auth.js b/src/utils/auth.js
index 1234567..89abcde 100644
--- a/src/utils/auth.js
+++ b/src/utils/auth.js
@@ -10,7 +10,10 @@ function verifyToken(token) {
-  return jwt.verify(token, SECRET);
+  // TODO: remove hardcoded fallback before shipping
+  const secret = SECRET || "dev-secret-123";
+  return jwt.verify(token, secret);
 }

 function login(req, res) {
+  const query = "SELECT * FROM users WHERE email = '" + req.body.email + "'";
+  db.query(query, (err, rows) => {
+    res.json(rows);
+  });
 }
`;

export default function ReviewApp() {
  const [mode, setMode] = useState<Mode>("diff");
  const [diff, setDiff] = useState("");
  const [prUrl, setPrUrl] = useState("");
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<ReviewResult | null>(null);
  const [meta, setMeta] = useState<{ truncated: boolean; diffBytesSent: number } | null>(null);
  const [error, setError] = useState<string | null>(null);

  const groupedIssues = useMemo(() => {
    if (!result) return null;
    const groups: Record<Severity, ReviewIssue[]> = { security: [], bug: [], performance: [], style: [] };
    for (const issue of result.issues) {
      if (groups[issue.severity]) {
        groups[issue.severity].push(issue);
      } else {
        groups.style.push(issue);
      }
    }
    return groups;
  }, [result]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setResult(null);
    setMeta(null);

    const body = mode === "diff" ? { diff } : { prUrl };
    const trimmedValue = mode === "diff" ? diff.trim() : prUrl.trim();

    if (!trimmedValue) {
      setError(mode === "diff" ? "Paste a diff before submitting." : "Enter a GitHub PR URL before submitting.");
      return;
    }

    setLoading(true);
    try {
      const res = await fetch("/api/review", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const data: ApiResponse = await res.json();

      if (!res.ok || "error" in data) {
        const message = "error" in data ? data.error : "The review failed. Please try again.";
        const retry = "retryAfterSeconds" in data && data.retryAfterSeconds ? ` (retry in ${data.retryAfterSeconds}s)` : "";
        setError(`${message}${retry}`);
        return;
      }

      setResult(data);
      if (data.meta) setMeta(data.meta);
    } catch {
      setError("Network error while contacting the review API. Please try again.");
    } finally {
      setLoading(false);
    }
  }

  function loadSample() {
    setMode("diff");
    setDiff(SAMPLE_DIFF);
    setError(null);
  }

  return (
    <div className="flex flex-col gap-8">
      <form onSubmit={handleSubmit} className="flex flex-col gap-4 rounded-xl border border-black/10 dark:border-white/15 p-5">
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => setMode("diff")}
            className={`px-3 py-1.5 rounded-full text-sm font-medium border transition-colors ${
              mode === "diff"
                ? "bg-foreground text-background border-transparent"
                : "border-black/15 dark:border-white/20 hover:bg-black/[.04] dark:hover:bg-white/[.06]"
            }`}
          >
            Paste a diff
          </button>
          <button
            type="button"
            onClick={() => setMode("prUrl")}
            className={`px-3 py-1.5 rounded-full text-sm font-medium border transition-colors ${
              mode === "prUrl"
                ? "bg-foreground text-background border-transparent"
                : "border-black/15 dark:border-white/20 hover:bg-black/[.04] dark:hover:bg-white/[.06]"
            }`}
          >
            GitHub PR URL
          </button>
        </div>

        {mode === "diff" ? (
          <div className="flex flex-col gap-2">
            <div className="flex items-center justify-between">
              <label htmlFor="diff" className="text-sm font-medium">
                Unified diff
              </label>
              <button type="button" onClick={loadSample} className="text-xs underline underline-offset-2 opacity-70 hover:opacity-100">
                Load a sample diff
              </button>
            </div>
            <textarea
              id="diff"
              value={diff}
              onChange={(e) => setDiff(e.target.value)}
              placeholder={"diff --git a/file.js b/file.js\n@@ -1,3 +1,4 @@\n..."}
              rows={14}
              spellCheck={false}
              className="w-full rounded-lg border border-black/15 dark:border-white/20 bg-transparent p-3 font-mono text-xs leading-relaxed focus:outline-none focus:ring-2 focus:ring-foreground/40"
            />
          </div>
        ) : (
          <div className="flex flex-col gap-2">
            <label htmlFor="prUrl" className="text-sm font-medium">
              Public GitHub PR URL
            </label>
            <input
              id="prUrl"
              type="text"
              value={prUrl}
              onChange={(e) => setPrUrl(e.target.value)}
              placeholder="https://github.com/owner/repo/pull/123"
              className="w-full rounded-lg border border-black/15 dark:border-white/20 bg-transparent p-3 text-sm focus:outline-none focus:ring-2 focus:ring-foreground/40"
            />
            <p className="text-xs opacity-60">
              Fetched unauthenticated from GitHub, so it only works for public repos and is subject to GitHub&apos;s
              unauthenticated rate limit — an occasional failure here is expected, not a bug.
            </p>
          </div>
        )}

        <button
          type="submit"
          disabled={loading}
          className="self-start rounded-full bg-foreground text-background px-5 py-2 text-sm font-medium hover:opacity-90 disabled:opacity-50 disabled:cursor-not-allowed transition-opacity"
        >
          {loading ? "Reviewing…" : "Review diff"}
        </button>
      </form>

      {error && (
        <div className="rounded-lg border border-red-300 bg-red-50 dark:border-red-900 dark:bg-red-950/40 p-4 text-sm text-red-800 dark:text-red-200">
          {error}
        </div>
      )}

      {result && groupedIssues && (
        <div className="flex flex-col gap-6">
          <div className="flex flex-col gap-3 rounded-xl border border-black/10 dark:border-white/15 p-5">
            <div className="flex flex-wrap items-center gap-3">
              <span className={`px-3 py-1 rounded-full text-xs font-semibold uppercase tracking-wide ${RISK_STYLES[result.riskLevel]}`}>
                {result.riskLevel} risk
              </span>
              {meta?.truncated && (
                <span className="text-xs opacity-60">
                  Diff truncated — showing the first {Math.round(meta.diffBytesSent / 1024)}KB sent to the model.
                </span>
              )}
            </div>
            <p className="text-sm leading-relaxed">{result.summary}</p>
          </div>

          <div className="flex flex-col gap-4">
            <h2 className="text-sm font-semibold uppercase tracking-wide opacity-70">
              Issues {result.issues.length > 0 ? `(${result.issues.length})` : ""}
            </h2>
            {result.issues.length === 0 ? (
              <div className="rounded-lg border border-green-300 bg-green-50 dark:border-green-900 dark:bg-green-950/40 p-4 text-sm text-green-800 dark:text-green-200">
                No issues found in this diff.
              </div>
            ) : (
              SEVERITY_ORDER.map((severity) => {
                const items = groupedIssues[severity];
                if (items.length === 0) return null;
                const style = SEVERITY_STYLES[severity];
                return (
                  <div key={severity} className="flex flex-col gap-2">
                    <div className="flex items-center gap-2">
                      <span className={`px-2 py-0.5 rounded text-xs font-semibold ${style.badge}`}>{style.label}</span>
                      <span className="text-xs opacity-60">
                        {items.length} issue{items.length === 1 ? "" : "s"}
                      </span>
                    </div>
                    <div className="flex flex-col gap-2">
                      {items.map((issue, i) => (
                        <div key={i} className={`rounded-lg border p-3 text-sm ${style.card}`}>
                          <div className="font-mono text-xs opacity-70 mb-1">
                            {issue.file}
                            {issue.line !== null ? `:${issue.line}` : ""}
                          </div>
                          <p>{issue.comment}</p>
                        </div>
                      ))}
                    </div>
                  </div>
                );
              })
            )}
          </div>

          {result.suggestions.length > 0 && (
            <div className="flex flex-col gap-2">
              <h2 className="text-sm font-semibold uppercase tracking-wide opacity-70">Suggestions</h2>
              <ul className="flex flex-col gap-2">
                {result.suggestions.map((s, i) => (
                  <li key={i} className="rounded-lg border border-black/10 dark:border-white/15 p-3 text-sm">
                    {s}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
