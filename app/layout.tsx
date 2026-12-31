import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Stagehand — the call sheet stays live",
  description:
    "Claude writes the run of show. Stagehand keeps it on a link the crew can open, and a person can still change the time. No AI runs inside the app.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="" />
        <link
          href="https://fonts.googleapis.com/css2?family=IBM+Plex+Mono:wght@400;500&family=Instrument+Serif:ital@0;1&family=Outfit:wght@400;500;600&display=swap"
          rel="stylesheet"
        />
      </head>
      <body>{children}</body>
    </html>
  );
}
