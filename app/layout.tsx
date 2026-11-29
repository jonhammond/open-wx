import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  metadataBase: new URL("https://open-wx.jonhammond.org"),
  title: "open-wx",
  description:
    "Live radar, current conditions, active alerts, and a 3-day forecast for any US location.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className="h-full antialiased">
      <body className="flex min-h-full flex-col">{children}</body>
    </html>
  );
}
