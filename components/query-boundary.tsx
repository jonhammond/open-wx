"use client";

import { useSearchParams } from "next/navigation";
import { Suspense, type ReactNode } from "react";
import { ErrorBoundary } from "./error-boundary";

/**
 * Suspense plus an error boundary, both remounted when `?q=` changes. Without
 * the key a client navigation to another query would keep the previous result
 * on screen until the new one resolved, and an error from one query would
 * stay up for the next (the built-in boundary resets on a pathname change
 * only).
 */
export function QueryBoundary({
  fallback,
  errorTitle,
  children,
}: {
  fallback: ReactNode;
  errorTitle: string;
  children: ReactNode;
}) {
  const query = useSearchParams().get("q") ?? "";
  return (
    <ErrorBoundary key={query} title={errorTitle}>
      <Suspense fallback={fallback}>{children}</Suspense>
    </ErrorBoundary>
  );
}
