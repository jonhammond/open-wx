import Link from "next/link";

export default function NotFound() {
  return (
    <main id="main">
      <section className="max-w-[46rem] border-t border-line pt-10 pb-2">
        <h1 className="text-[clamp(1.75rem,4vw,2.75rem)] leading-[1.1] font-bold tracking-[-0.015em] text-balance">
          Page not found
        </h1>
        <p className="mt-4 max-w-[60ch] text-[1.0625rem]">
          Nothing lives at this address. Search for a location above, or go to
          the <Link href="/">start page</Link>.
        </p>
      </section>
    </main>
  );
}
