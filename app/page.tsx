import ReviewApp from "@/app/components/ReviewApp";

export default function Home() {
  return (
    <div className="min-h-screen px-4 py-10 sm:py-16">
      <main className="mx-auto flex max-w-3xl flex-col gap-8">
        <header className="flex flex-col gap-3">
          <h1 className="text-2xl sm:text-3xl font-semibold">AI PR / Code Reviewer Bot</h1>
          <p className="text-sm leading-relaxed opacity-80">
            This demo sends a unified diff — pasted directly or fetched from a public GitHub pull request — to
            Google&apos;s Gemini model and asks it to return a structured review: an overall risk level, a summary,
            issues tagged by severity (security, bug, performance, style), and concrete suggestions. It&apos;s a
            small, working example of using an LLM as a first-pass reviewer while keeping the output structured and
            predictable enough to act on, rather than a wall of freeform text.
          </p>
          <p className="text-xs opacity-60">
            This is a public demo backed by a free-tier Gemini API key and a simple in-memory rate limit (5 requests
            per minute per client), so it may occasionally return a rate-limit error under load — that&apos;s
            expected. Diffs are capped at ~30KB before being sent to the model to bound token usage.
          </p>
        </header>
        <ReviewApp />
      </main>
    </div>
  );
}
