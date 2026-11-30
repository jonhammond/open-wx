"use client";

import { RotateCw } from "lucide-react";
import { catchError, type ErrorInfo } from "next/error";
import { useTransition } from "react";

/**
 * The message never includes the error text: upstream failures are logged on
 * the server, and production builds replace server error messages anyway.
 */
export function ErrorMessage({
  title,
  retry,
}: {
  title: string;
  retry: () => void;
}) {
  const [pending, startTransition] = useTransition();
  return (
    <section className="max-w-[46rem] border-t border-line pt-10 pb-2">
      <h1 className="text-[clamp(1.75rem,4vw,2.75rem)] leading-[1.1] font-bold tracking-[-0.015em] text-balance">
        {title}
      </h1>
      <p className="mt-4 max-w-[60ch] text-[1.0625rem]">
        A data source did not respond. This is usually brief.
      </p>
      <button
        type="button"
        className="btn mt-6"
        disabled={pending}
        onClick={() => startTransition(() => retry())}
      >
        <RotateCw aria-hidden="true" className="size-5" strokeWidth={1.75} />
        {pending ? "Trying again…" : "Try again"}
      </button>
    </section>
  );
}

function Fallback({ title }: { title: string }, { retry }: ErrorInfo) {
  return <ErrorMessage title={title} retry={retry} />;
}

/** `retry()` re-fetches the server-rendered children; a plain reset would not. */
export const ErrorBoundary = catchError(Fallback);
