export type Severity = "bug" | "security" | "style" | "performance";
export type RiskLevel = "low" | "medium" | "high";

export interface ReviewIssue {
  file: string;
  line: number | null;
  severity: Severity;
  comment: string;
}

export interface ReviewResult {
  summary: string;
  riskLevel: RiskLevel;
  issues: ReviewIssue[];
  suggestions: string[];
}

export interface ReviewRequestBody {
  diff?: string;
  prUrl?: string;
}

export interface ReviewApiError {
  error: string;
  retryAfterSeconds?: number;
}
