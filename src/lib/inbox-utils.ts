export type InboxContentType =
  | "ARTICLE"
  | "VIDEO"
  | "DISCUSSION"
  | "PRODUCT"
  | "LINK";

export type InboxViewMode = "hero" | "editorial" | "compact";

export type InboxQuickFilter = "all" | "unread" | "media" | "scheduled";

export type InboxSubTab = "inbox" | "collections" | "archive";

export interface SavedLinkRecord {
  id: string;
  url: string;
  domain: string;
  platform: string;
  title: string;
  description: string;
  thumbnailUrl: string | null;
  contentType: InboxContentType;
  isUnread: boolean;
  isArchived: boolean;
  mediaReady: boolean;
  scheduledLabel: string | null;
  collection: string | null;
  note: string;
  articleParagraphs: string[];
  readMinutes: number;
  savedAt: number;
  accentGradient: string;
}

export interface CollectionRecord {
  id: string;
  name: string;
  createdAt: number;
}

export interface ExtractedLinkPreview {
  url: string;
  domain: string;
  platform: string;
  title: string;
  description: string;
  thumbnailUrl: string | null;
  contentType: InboxContentType;
  mediaReady: boolean;
  articleParagraphs: string[];
  readMinutes: number;
}

const ACCENT_GRADIENTS = [
  "linear-gradient(135deg,#6B3221 0%,#231F1D 100%)",
  "linear-gradient(135deg,#3E372E 0%,#1E1D1B 100%)",
  "linear-gradient(135deg,#2B2F30 0%,#1A1B1C 100%)",
  "linear-gradient(135deg,#4B352A 0%,#1F1D1C 100%)",
  "linear-gradient(135deg,#2E4239 0%,#1B201D 100%)",
];

export function pickInboxGradient(seed: string): string {
  let acc = 0;
  for (let i = 0; i < seed.length; i += 1) {
    acc = (acc * 31 + seed.charCodeAt(i)) >>> 0;
  }
  return ACCENT_GRADIENTS[acc % ACCENT_GRADIENTS.length];
}

function isPrivateOrLocalHostBrowserSafe(hostOrIp: string): boolean {
  let clean = hostOrIp.trim().toLowerCase();
  if (clean.startsWith("[") && clean.endsWith("]")) {
    clean = clean.slice(1, -1);
  }
  const zoneIdx = clean.indexOf("%");
  if (zoneIdx !== -1) {
    clean = clean.slice(0, zoneIdx);
  }
  if (!clean) return true;

  if (
    clean === "localhost" ||
    clean.endsWith(".local") ||
    clean.endsWith(".internal") ||
    clean.endsWith(".localdomain")
  ) {
    return true;
  }

  // Obfuscated single integer / hex host literals (e.g., 2130706433 or 0x7f000001)
  if (/^\d+$/.test(clean) || /^0x[0-9a-f]+$/i.test(clean)) {
    return true;
  }

  const ipv4Match = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(clean);
  if (ipv4Match) {
    const a = Number(ipv4Match[1]);
    const b = Number(ipv4Match[2]);
    return (
      a === 0 ||
      a === 10 ||
      a === 127 ||
      (a === 100 && b >= 64 && b <= 127) || // CGNAT 100.64.0.0/10
      (a === 169 && b === 254) || // Link-local & cloud metadata
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168) ||
      a >= 224
    );
  }

  if (clean.includes(":")) {
    if (
      clean === "::" ||
      clean === "::1" ||
      clean === "0:0:0:0:0:0:0:1" ||
      clean === "0:0:0:0:0:0:0:0"
    ) {
      return true;
    }
    if (clean.startsWith("fc") || clean.startsWith("fd")) return true;
    if (/^fe[89ab][0-9a-f]?:/i.test(clean)) return true;
    if (clean.startsWith("ff")) return true;
    if (clean.includes("::ffff:") || /(?:^|:)ffff:/i.test(clean)) {
      const mapped = clean.split(/ffff:/i).pop() || "";
      return mapped.includes(".") ? isPrivateOrLocalHostBrowserSafe(mapped) : true;
    }
    return false;
  }

  return false;
}

export function validatePublicWebUrl(raw: string): URL | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const normalized = /^https?:\/\//i.test(trimmed)
    ? trimmed
    : `https://${trimmed}`;

  try {
    const parsed = new URL(normalized);
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
      return null;
    }
    if (parsed.username || parsed.password) return null;
    const host = parsed.hostname.toLowerCase();
    const unbracketed =
      host.startsWith("[") && host.endsWith("]") ? host.slice(1, -1) : host;
    if (!unbracketed || isPrivateOrLocalHostBrowserSafe(unbracketed)) {
      return null;
    }
    if (!unbracketed.includes(".") && !unbracketed.includes(":")) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function inferPlatformAndType(url: URL): {
  domain: string;
  platform: string;
  contentType: InboxContentType;
  mediaReady: boolean;
} {
  const domain = url.hostname.replace(/^www\./i, "").toLowerCase();

  if (
    domain === "youtube.com" ||
    domain === "youtu.be" ||
    domain === "vimeo.com" ||
    domain === "twitch.tv" ||
    domain === "tiktok.com"
  ) {
    return {
      domain,
      platform: domain.includes("youtu") ? "YouTube" : domain.split(".")[0].toUpperCase(),
      contentType: "VIDEO",
      mediaReady: true,
    };
  }

  if (
    domain === "x.com" ||
    domain === "twitter.com" ||
    domain === "reddit.com" ||
    domain === "news.ycombinator.com" ||
    domain === "threads.net"
  ) {
    return {
      domain,
      platform:
        domain === "x.com" || domain === "twitter.com"
          ? "X"
          : domain === "news.ycombinator.com"
          ? "Hacker News"
          : "Discussion",
      contentType: "DISCUSSION",
      mediaReady: false,
    };
  }

  if (
    domain === "github.com" ||
    domain === "producthunt.com" ||
    domain === "npmjs.com" ||
    domain === "figma.com"
  ) {
    return {
      domain,
      platform: domain === "github.com" ? "GitHub" : "Web Tool",
      contentType: "PRODUCT",
      mediaReady: false,
    };
  }

  return {
    domain,
    platform: "Web",
    contentType: "ARTICLE",
    mediaReady: false,
  };
}

function decodeHtmlEntities(input: string): string {
  return input
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&nbsp;/g, " ")
    .replace(/&#(\d+);/g, (_, num) => {
      const code = Number(num);
      return Number.isFinite(code) ? String.fromCharCode(code) : "";
    })
    .replace(/\s+/g, " ")
    .trim();
}

function readMetaContent(html: string, names: string[]): string | null {
  const tags = /<meta(?=[\s/>])((?:[^"'<>]|"[^"]*"|'[^']*')*)>/gi;
  const attributes = /([^\s=/<>"']+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=`<>]+)))?/g;
  const values = new Map<string, string>();
  for (const tag of html.matchAll(tags)) {
    const attrs = new Map<string, string>();
    for (const [, name, doubleQuoted, singleQuoted, unquoted] of tag[1].matchAll(attributes)) {
      const key = name.toLowerCase();
      if (!attrs.has(key)) attrs.set(key, doubleQuoted ?? singleQuoted ?? unquoted ?? "");
    }
    const name = (attrs.get("property") ?? attrs.get("name"))?.trim().toLowerCase();
    const content = attrs.get("content");
    if (name && content && !values.has(name)) {
      const cleaned = decodeHtmlEntities(content);
      if (cleaned) values.set(name, cleaned);
    }
  }
  for (const name of names) {
    const value = values.get(name.toLowerCase());
    if (value) return value;
  }
  return null;
}

export function extractMetadataAndReaderFromHtml(
  html: string,
  pageUrl: URL
): ExtractedLinkPreview {
  const inferred = inferPlatformAndType(pageUrl);

  const rawTitleTag = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] ?? "";
  const title =
    readMetaContent(html, ["og:title", "twitter:title"]) ||
    decodeHtmlEntities(rawTitleTag) ||
    `Saved from ${inferred.domain}`;

  const description =
    readMetaContent(html, [
      "og:description",
      "twitter:description",
      "description",
    ]) || `Saved from ${pageUrl.toString()}`;

  const rawImage = readMetaContent(html, [
    "og:image",
    "twitter:image",
    "twitter:image:src",
  ]);
  let thumbnailUrl: string | null = null;
  if (rawImage) {
    try {
      const resolved = new URL(rawImage, pageUrl);
      if (resolved.protocol === "https:") {
        thumbnailUrl = resolved.toString();
      }
    } catch {
      thumbnailUrl = null;
    }
  }

  // Strip noisy non-article blocks before reading paragraph text
  const stripped = html
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<noscript[\s\S]*?<\/noscript>/gi, " ")
    .replace(/<(?:nav|footer|header|aside|svg)[\s\S]*?<\/(?:nav|footer|header|aside|svg)>/gi, " ");

  const paragraphs: string[] = [];
  const pRegex = /<(?:p|blockquote)[^>]*>([\s\S]*?)<\/(?:p|blockquote)>/gi;
  let match: RegExpExecArray | null;
  while ((match = pRegex.exec(stripped)) !== null && paragraphs.length < 18) {
    const clean = decodeHtmlEntities(match[1].replace(/<[^>]+>/g, " "));
    if (clean.length >= 45) {
      paragraphs.push(clean);
    }
  }

  if (paragraphs.length === 0) {
    paragraphs.push(
      description,
      `Saved offline in your local-first Laterbox Inbox from ${inferred.domain}. Open the original link anytime or add your own highlights under Details & Notes.`
    );
  }

  const wordCount = paragraphs
    .join(" ")
    .split(/\s+/)
    .filter(Boolean).length;
  const readMinutes = Math.max(1, Math.round(wordCount / 210));

  return {
    url: pageUrl.toString(),
    domain: inferred.domain,
    platform: inferred.platform,
    title,
    description,
    thumbnailUrl,
    contentType: inferred.contentType,
    mediaReady: inferred.mediaReady,
    articleParagraphs: paragraphs,
    readMinutes,
  };
}

export function getDateGroupLabel(
  savedAtMs: number,
  nowMs = Date.now()
): "Today" | "Yesterday" | "Earlier this week" | "Older" {
  const now = new Date(nowMs);
  const startOfToday = new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate()
  ).getTime();
  const oneDayMs = 24 * 60 * 60 * 1000;

  if (savedAtMs >= startOfToday) return "Today";
  if (savedAtMs >= startOfToday - oneDayMs) return "Yesterday";
  if (savedAtMs >= startOfToday - 7 * oneDayMs) return "Earlier this week";
  return "Older";
}

export function getSeedCollections(nowMs = Date.now()): CollectionRecord[] {
  return [
    { id: "col-design", name: "Design & Architecture", createdAt: nowMs - 86400_000 * 3 },
    { id: "col-weekend", name: "Weekend Reading", createdAt: nowMs - 86400_000 * 2 },
    { id: "col-tools", name: "Offline Tools", createdAt: nowMs - 86400_000 },
  ];
}

export function getSeedInboxLinks(nowMs = Date.now()): SavedLinkRecord[] {
  const hr = 3600 * 1000;
  const day = 24 * hr;

  return [
    {
      id: "seed-link-1",
      url: "https://www.youtube.com/watch?v=design-craft-laterbox",
      domain: "youtube.com",
      platform: "YouTube",
      title: "This is Next-Gen Design Craft",
      description:
        "Calm offline media playback, squircle tactile elevation, and searchable chapters saved inside your Laterbox Inbox.",
      thumbnailUrl: null,
      contentType: "VIDEO",
      isUnread: true,
      isArchived: false,
      mediaReady: true,
      scheduledLabel: null,
      collection: "Weekend Reading",
      note: "Watch typography breakdown at 14:20",
      articleParagraphs: [
        "When interfaces quiet down, content breathes. Across reading tools and media archives, the best systems avoid shouting for your attention.",
        "Look closely at soft paper elevation: hairline specular edges on warm dark stone or ivory paper separate interactive tiers without heavy drop shadows.",
        "Saved links work best when they stay local-first—instant search, readable offline text, and zero mandatory account wall before you read a single paragraph.",
      ],
      readMinutes: 4,
      savedAt: nowMs - 2 * hr,
      accentGradient: ACCENT_GRADIENTS[0],
    },
    {
      id: "seed-link-2",
      url: "https://gwern.net/about",
      domain: "gwern.net",
      platform: "Web",
      title: "Why Digital Bookshelves Still Matter",
      description:
        "Turning scattered browser tabs into an intentional personal archive you actually revisit.",
      thumbnailUrl: null,
      contentType: "ARTICLE",
      isUnread: true,
      isArchived: false,
      mediaReady: false,
      scheduledLabel: "Tonight 8 PM",
      collection: "Design & Architecture",
      note: "Scheduled for tonight's reading block",
      articleParagraphs: [
        "Open browser tabs are anxiety masquerading as intention. Putting an essay onto a deliberate shelf restores a boundary between discovery and deep reading.",
        "Notice how Newsreader serif typography paired with generous line-height shifts your pace from skimming headlines into thoughtful reading.",
        "Keep collections light: three to five enduring shelves outperform forty neglected tags.",
      ],
      readMinutes: 5,
      savedAt: nowMs - 4 * hr,
      accentGradient: ACCENT_GRADIENTS[1],
    },
    {
      id: "seed-link-3",
      url: "https://x.com/laterboxapp",
      domain: "x.com",
      platform: "X",
      title: "Calm local-first reading workflows on desktop and Android",
      description:
        "Notes on Room + IndexedDB schema parity, quiet typography, and zero-tracker archives.",
      thumbnailUrl: null,
      contentType: "DISCUSSION",
      isUnread: false,
      isArchived: false,
      mediaReady: true,
      scheduledLabel: null,
      collection: "Weekend Reading",
      note: "",
      articleParagraphs: [
        "1. Never block first-time users behind a login screen before showing real utility.",
        "2. Cache extracted article text locally so links stay readable on flights and trains.",
        "3. Keep downloads transparent with explicit MB sizes and clean file names.",
      ],
      readMinutes: 2,
      savedAt: nowMs - 1 * day - 2 * hr,
      accentGradient: ACCENT_GRADIENTS[2],
    },
    {
      id: "seed-link-4",
      url: "https://github.com/Adetisola/Laterbox",
      domain: "github.com",
      platform: "GitHub",
      title: "IndexedDB + Sync Checkpoints Reference Pattern",
      description:
        "Architecture notes for keeping web saves instant today and ready to sync with your Android library later.",
      thumbnailUrl: null,
      contentType: "PRODUCT",
      isUnread: false,
      isArchived: false,
      mediaReady: false,
      scheduledLabel: null,
      collection: "Offline Tools",
      note: "Matches SavedLinkEntity fields",
      articleParagraphs: [
        "Storing links locally in IndexedDB with clean UUIDs and timestamps mirrors Android's Room database, making cloud sync effortless once sign-in lands.",
      ],
      readMinutes: 3,
      savedAt: nowMs - 3 * day,
      accentGradient: ACCENT_GRADIENTS[3],
    },
  ];
}
