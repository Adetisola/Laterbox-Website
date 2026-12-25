# Laterbox Control Centre Deployment & Branch Maintenance

## Deployment Separation

- **Public Website**: Branch `main` -> AWS EC2 Docker service `website` (`https://laterbox.xyz`) — publicly accessible, SEO-indexed download, share, and changelog portal.
- **Control Centre**: Branch `control-centre` -> AWS EC2 Docker service `control-centre` (`https://admin.laterbox.xyz`) — private, crawler-disallowed (`robots.txt` + `noindex` + empty sitemap), Firebase Admin authenticated administrative portal deployed via `.github/workflows/deploy-aws.yml`.

## Security Architecture

1. **Network & Edge Isolation**: Reverse-proxied via Caddy over HTTPS on AWS EC2 (`admin.laterbox.xyz` -> `control-centre:3000`, `LATERBOX_BACKEND_URL=http://api-prod:8000`).
2. **Firebase Authentication**: Supports Email/Password and Google Sign-In (`browserSessionPersistence`).
3. **BFF HttpOnly Session Cookie (`/api/auth/session` & `/api/admin/[...path]`)**: Next.js exchanges the Firebase ID token via FastAPI into a short-lived `HttpOnly; Secure; SameSite=Lax` cookie verified by `firebase-admin` (`check_revoked=True`, `admin == true` custom claim) on every FastAPI call. Mutating BFF routes enforce same-origin `Origin`/`Referer` CSRF verification and restrict routes to an explicit proxy allowlist.

## Required Environment Variables (`control-centre`)

- `LATERBOX_BACKEND_URL=http://api-prod:8000` (inside Docker Compose) or `https://api.laterbox.xyz` (server-side only)
- `NEXT_PUBLIC_FIREBASE_API_KEY`
- `NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN=gen-lang-client-0860665988.firebaseapp.com`
- `NEXT_PUBLIC_FIREBASE_PROJECT_ID=gen-lang-client-0860665988`
- `NEXT_PUBLIC_FIREBASE_APP_ID`

## Keeping `control-centre` Synchronized With `main`

Because both branches share design tokens (`src/app/globals.css`), fonts, and utilities (`src/lib/*`), keep `control-centre` updated with upstream fixes from `main` without letting `main` overwrite Control Centre entrypoints:

```bash
git checkout control-centre
git fetch origin
git merge origin/main
# Keep Control Centre versions if conflicts occur in:
# - src/app/page.tsx
# - src/app/layout.tsx
# - src/app/robots.ts
# - next.config.ts
# - .env.example
npm test && npm run lint && npm run build
git push origin control-centre
```
