import type { Metadata, Viewport } from "next";
import Link from "next/link";
import { Footer } from "@/components/footer";
import { SearchForm } from "@/components/search-form";
import "./globals.css";

const DESCRIPTION =
  "Live radar, current conditions, active alerts, and a 3-day forecast for any US location.";

export const metadata: Metadata = {
  metadataBase: new URL("https://open-wx.jonhammond.org"),
  title: "open-wx",
  description: DESCRIPTION,
  alternates: { canonical: "/" },
  openGraph: {
    type: "website",
    siteName: "open-wx",
    title: "open-wx",
    description: DESCRIPTION,
    url: "/",
    images: [{ url: "/og", width: 1200, height: 630, alt: "open-wx" }],
  },
  twitter: { card: "summary_large_image" },
};

// `--bg` in globals.css, so the browser chrome matches the page in each scheme.
export const viewport: Viewport = {
  colorScheme: "light dark",
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#edf0f2" },
    { media: "(prefers-color-scheme: dark)", color: "#141d27" },
  ],
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className="h-full antialiased">
      <body className="min-h-full">
        <a href="#main" className="skip-link">
          Skip to content
        </a>
        <div className="mx-auto w-full max-w-[1280px] px-4 pb-10 sm:px-6 sm:pb-12">
          <header className="flex flex-wrap items-center gap-x-8 gap-y-3 py-5">
            <Link
              href="/"
              className="text-lg font-extrabold tracking-[-0.01em] text-ink no-underline"
            >
              open-wx
            </Link>
            <SearchForm />
          </header>
          {children}
          <Footer />
        </div>
      </body>
    </html>
  );
}
