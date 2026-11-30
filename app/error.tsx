"use client";

import { ErrorMessage } from "@/components/error-boundary";

// Catches what the boundaries inside the page do not. `retry` re-fetches the
// segment, which a server-component failure needs.
export default function PageError({ retry }: { retry: () => void }) {
  return (
    <main id="main">
      <ErrorMessage title="This page could not be loaded" retry={retry} />
    </main>
  );
}
