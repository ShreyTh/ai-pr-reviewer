import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "AI PR / Code Reviewer Bot",
  description:
    "A Gemini-powered demo that reviews unified diffs or public GitHub PRs and returns structured, severity-tagged findings.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className="antialiased font-sans">{children}</body>
    </html>
  );
}
