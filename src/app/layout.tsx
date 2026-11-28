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
    default: "Laterbox — Movies, TV, Inbox & Offline Media for Android",
    template: "%s | Laterbox",
  },
  description:
    "Download the official Laterbox Android APK. Stream and download movies and TV shows, save links to your personal inbox, and keep your media offline without user accounts or ads.",
  openGraph: {
    type: "website",
    siteName: "Laterbox",
    title: "Laterbox — Official Android Download",
    description:
      "Stream movies and TV shows, save links to a calmer inbox, and keep downloaded media offline on Android 8.0+.",
    images: [{ url: "/screenshots/Laterbox_inbox_link_cards.png", width: 720, height: 1530, alt: "Laterbox Android app" }],
  },
  twitter: {
    card: "summary",
    title: "Laterbox — Official Android Download",
    description:
      "Your calm, local-first Android library. Discover movies and TV, save links, and keep your media offline.",
  },
};

const THEME_INIT_SCRIPT = `
(function() {
  try {
    var saved = localStorage.getItem('laterbox-theme');
    document.documentElement.setAttribute('data-theme', saved === 'light' ? 'light' : 'dark');
  } catch (e) {
    document.documentElement.setAttribute('data-theme', 'dark');
  }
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
      <body
        suppressHydrationWarning
        className="min-h-screen bg-[var(--bg-primary)] text-[var(--text-primary)] antialiased"
      >
        {children}
      </body>
    </html>
  );
}
