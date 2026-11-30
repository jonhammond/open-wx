"use client";

import { useSearchParams } from "next/navigation";
import { Suspense, type ReactNode } from "react";
import { ErrorBoundary } from "./error-boundary";

/**
 * Suspense plus an error boundary, both remounted when `?q=`, `?units=`, or `?vs=` changes. Without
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
  const params = useSearchParams();
  const key = [params.get("q"), params.get("units"), params.get("vs")]
    .map((value) => value ?? "")
    .join("\u0000");
  return (
    <ErrorBoundary key={key} title={errorTitle}>
      <Suspense fallback={fallback}>{children}</Suspense>
    </ErrorBoundary>
  );
}
