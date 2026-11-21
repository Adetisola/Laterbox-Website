import type { Metadata } from "next";
import localFont from "next/font/local";
import { getSiteBaseUrl } from "@/lib/releases";
import "./globals.css";

const inter = localFont({
  src: "./fonts/inter.ttf",
  variable: "--font-inter",
  display: "swap",
});

const newsreader = localFont({
  src: [
    { path: "./fonts/newsreader.ttf", style: "normal" },
    { path: "./fonts/newsreader_italic.ttf", style: "italic" },
  ],
  variable: "--font-newsreader",
  display: "swap",
});

const jetbrainsMono = localFont({
  src: "./fonts/jetbrainsmono.ttf",
  variable: "--font-jetbrains-mono",
  display: "swap",
});

const siteUrl = getSiteBaseUrl();

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),
  title: {
    default: "Laterbox Control Centre — Remote Configuration Plane",
    template: "%s | Laterbox Control Centre",
  },
  description:
    "Authenticated administrative console for managing Laterbox Android remote configuration, feature flags, version policies, maintenance windows, and audit history.",
  robots: {
    index: false,
    follow: false,
    nocache: true,
  },
};

const THEME_INIT_SCRIPT = `
(function() {
  try {
    var saved = localStorage.getItem('laterbox-theme');
    if (saved === 'light' || saved === 'dark') {
      document.documentElement.setAttribute('data-theme', saved);
    }
  } catch (e) {}
})();
`;

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      suppressHydrationWarning
      className={`${inter.variable} ${newsreader.variable} ${jetbrainsMono.variable}`}
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }} />
      </head>
      <body className="min-h-screen bg-[var(--bg-primary)] text-[var(--text-primary)] antialiased">
        {children}
      </body>
    </html>
  );
}
