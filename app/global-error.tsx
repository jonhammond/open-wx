"use client";

import { ErrorMessage } from "@/components/error-boundary";
import "./globals.css";

// Replaces the root layout when it fails, so it renders its own document.
export default function GlobalError({ retry }: { retry: () => void }) {
  return (
    <html lang="en" className="h-full antialiased">
      <body className="min-h-full">
        <title>open-wx</title>
        <main id="main" className="mx-auto w-full max-w-[1280px] px-4 py-10 sm:px-6">
          <ErrorMessage title="open-wx could not be loaded" retry={retry} />
        </main>
      </body>
    </html>
  );
}
