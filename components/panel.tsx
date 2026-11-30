import { Suspense, type ReactNode } from "react";
import { PanelErrorBoundary } from "./error-boundary";

/** A panel has a visible heading or, failing that, an accessible name. */
type Naming = { id: string; title: string } | { label: string };

/**
 * One dashboard panel: its own `Suspense`, so it streams when its data is
 * ready, and its own error boundary, so a failure replaces this panel only.
 * It sits inside the query boundary, which remounts it when `?q=` changes.
 */
export function Panel({
  className = "",
  errorTitle,
  skeleton,
  children,
  headingLevel = 2,
  ...naming
}: Naming & {
  className?: string;
  /** 3 inside a compare column, whose title is the `h2`. */
  headingLevel?: 2 | 3;
  errorTitle: string;
  skeleton: ReactNode;
  children: ReactNode;
}) {
  const body = (
    <PanelErrorBoundary title={errorTitle}>
      <Suspense fallback={skeleton}>{children}</Suspense>
    </PanelErrorBoundary>
  );
  const layout = `flex min-w-0 flex-col ${className}`;
  if ("label" in naming) {
    return (
      <section className={layout} aria-label={naming.label}>
        {body}
      </section>
    );
  }
  const headingId = `${naming.id}-heading`;
  const Heading = headingLevel === 3 ? "h3" : "h2";
  return (
    <section className={layout} aria-labelledby={headingId}>
      <Heading
        id={headingId}
        className="mb-3.5 text-sm font-semibold text-muted"
      >
        {naming.title}
      </Heading>
      {body}
    </section>
  );
}

/**
 * Placeholder blocks sized like the content they stand in for. Screen readers
 * get the label instead of the blocks.
 */
export function PanelSkeleton({
  label,
  children,
}: {
  label: string;
  children: ReactNode;
}) {
  return (
    <div>
      <p role="status" className="sr-only">
        {label}
      </p>
      <div aria-hidden="true" className="grid gap-3 motion-safe:animate-pulse">
        {children}
      </div>
    </div>
  );
}

/** A panel whose data loaded but holds nothing to show. */
export function PanelNote({ children }: { children: ReactNode }) {
  return <p className="text-[0.9375rem] text-muted">{children}</p>;
}
