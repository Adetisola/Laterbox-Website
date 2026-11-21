# Laterbox Website

Official download and release-information website for **Laterbox** for Android, built with Next.js (App Router), TypeScript, and Tailwind CSS for Vercel deployment.

## Routes

- `/` — Hero with Universal/ARM64/ARM32 APK selector, Product Overview with genuine screenshots, Installation Guide, What's New preview, FAQ (including Play Protect, Delta Patch, and Offline Playback), and Footer.
- `/changelog` — Paginated reverse-chronological archive of all published stable releases.
- `/releases/[tag]` — Per-release APK downloads, file sizes, SHA-256 checksums, sanitized release notes, and signing certificate fingerprint.

## Environment Variables

Copy `.env.example` to `.env.local` for local development or configure in Vercel Project Settings:

| Variable | Required | Default | Purpose |
| --- | --- | --- | --- |
| `GITHUB_DISTRIBUTION_REPO` | Recommended | `Adetisola/Laterbox` | Server-side public distribution repository (`owner/repo`) |
| `NEXT_PUBLIC_DISTRIBUTION_REPO` | Optional | `Adetisola/Laterbox` | Public distribution repository slug for footer link |
| `GITHUB_RELEASE_READ_TOKEN` | Optional | Unset | Optional server-side token if higher GitHub API rate limits are needed (never expose to client) |
| `NEXT_PUBLIC_SITE_URL` | Optional | Auto (`VERCEL_URL`) | Canonical site URL once custom domain is attached |

## Local Commands

```bash
npm install
npm test
npm run lint
npm run build
```
