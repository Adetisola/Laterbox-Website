# Laterbox Control Centre & Backend Data Integrity Audit

**Date:** 2026-12-20
**Audited Repositories & Branches:**
- `Adetisola/Laterbox-API` — branch **`staging`** (never modified `main`; untracked `AGENTS.md` preserved untouched)
- `Adetisola/Laterbox-Website` — branch **`control-centre`** (never modified `main`)
- `Adetisola/Laterbox-Android` — **read-only** reference (zero modifications)

> **Backward compatibility:** Every Control Centre frontend update remains compatible with the currently live production API (`main`) via optional TypeScript fields and legacy flat-to-nested normalizers (`normalizeEiV3Stats`), while surfacing the improved fields added on `staging`.

---

## (A) Audit Coverage

Every Control Centre surface, Next.js BFF proxy route, FastAPI endpoint, persistence store, caching layer, and client telemetry emitter was traced end-to-end:

- **Overview & Governance:** `OverviewSection.tsx`, `ControlCentreShell.tsx`, `PublishDiffModal.tsx`, `GovernanceSections.tsx`, `config/service.py`, `config/validation.py`, `config/repository.py`, `config/routes.py`, `updates.py`, `src/app/page.tsx`, `src/app/api/admin/[...path]/route.ts`, `src/app/api/auth/session/route.ts`
- **System Status Monitoring:** `SystemStatusSection.tsx`, `StatusTimelineBar.tsx`, `status_monitoring/checker.py`, `status_monitoring/repository.py`, `status_monitoring/alerts.py`, `status_monitoring/routes.py`, `firestore_telemetry.py`
- **Traffic Monitoring:** `TrafficSection.tsx`, `src/lib/control-centre/traffic.ts`, `traffic/store.py`, `traffic/classifier.py`, `traffic/routes.py`, `api.py`
- **Analytics, Daily Installs & Nigeria Geo:** `AnalyticsSection.tsx`, `DailyInstallsChart.tsx`, `NigeriaActivityMap.tsx`, `analytics/repository.py`, `analytics/routes.py`
- **Experience Intelligence 3.0 & Model Gateway:** `ExperienceIntelligenceSection.tsx`, `src/lib/control-centre/ei-metrics.ts`, `gateway/service.py`, `ai/orchestrator.py`, `ai/tts.py`, `ai/titles.py`, `ei/repository.py`, `ei/v3_repository.py`, `ei/v3_ingestion.py`, `ei/routes.py`
- **Notification Intelligence:** `NotificationIntelligenceSection.tsx`, `notifications_intel/models.py`, `notifications_intel/repository.py`, `notifications_intel/routes.py`
- **Remote Config Editors & Pickers:** `ApplicationConfigSection.tsx`, `FeatureManagementSection.tsx`, `FestiveExperienceSection.tsx`, `UiConfigurationSection.tsx`, `VersionPolicySection.tsx`, `LaterboxPickers.tsx`, `compatibility.ts`, `error-normalization.ts`, `festive-state.ts`, `format-datetime.ts`, `maintenance-state.ts`, `publish-summary.ts`

---

## (B) Data-Lineage Inventory

| Control Centre Panel | Frontend Lib / BFF Proxy | Backend Endpoint (`Laterbox-API`) | Persistence / Cache Layer | Source Emitter |
|---|---|---|---|---|
| **Overview** | `OverviewSection.tsx`, `AdminOverview` | `GET /config/v1/admin/overview` | Config repository + in-RAM published SWR cache | Admin publishes / rollbacks |
| **System Status** | `SystemStatusSection.tsx`, `StatusTimelineBar.tsx` | `GET /config/v1/admin/status/overview`, `POST /refresh` | Firestore status snapshots/incidents + transactional refresh lock + 15m rolling quota-error window | Scheduled/manual probes + `traffic_overview` 5xx + analytics recent window |
| **Traffic** | `TrafficSection.tsx`, `traffic.ts` | `GET /config/v1/admin/traffic/overview` | Local SQLite WAL + Firestore `traffic_hours` rollups (400-write batch chunks) | FastAPI request middleware (`api.py`, `traffic/classifier.py`) |
| **Analytics & Daily Installs** | `AnalyticsSection.tsx`, `DailyInstallsChart.tsx` | `GET /config/v1/admin/analytics/overview`, `GET /installs` | Firestore `analytics_daily`, `analytics_installs`, `analytics_live_sessions`, `analytics_session_windows`, `analytics_meta` + 600s overview cache | Android batched telemetry ingest (`analytics/routes.py`) |
| **Geographic Activity (Nigeria)** | `NigeriaActivityMap.tsx` | Embedded `geoActivity` in `/analytics/overview` | Hourly `analytics_daily.hourly[HH].geo` + live sessions | Reverse-proxy geo headers (`x-vercel-ip-*` where present) |
| **EI 3.0 & Model Gateway** | `ExperienceIntelligenceSection.tsx`, `ei-metrics.ts` | `GET /config/v1/admin/ei/overview`, `GET /ei/catalog/status`, `POST /ei/catalog/sync` | Worker-process Gateway counters + EI V3 warm catalog shards & Firestore catalog/feedback + 60s overview cache | `gateway/service.py`, `ai/{orchestrator,tts,titles}.py`, Android EI V3 feedback |
| **Notification Intelligence** | `NotificationIntelligenceSection.tsx` | `GET /config/v1/admin/notifications/overview` | Firestore daily notification buckets (prefixed outside `laterbox`) + 600s overview cache | Android notification outcome batches |
| **Version Policy & Releases** | `VersionPolicySection.tsx`, `src/app/page.tsx` | `GET /config/v1/admin/releases` + public GitHub release check | Cached GitHub Releases metadata (`updates.py`) | `Adetisola/Laterbox` GitHub releases |
| **Auth & Admin Proxy** | `src/app/api/auth/session/route.ts`, `src/app/api/admin/[...path]/route.ts` | `POST /config/v1/admin/session`, `POST /session/revoke` | Firebase Admin session cookies + HttpOnly BFF cookie | Admin browser session |

---

## (C) Defects Discovered & Fixed

### 1. Analytics, Installs & Geo (`Laterbox-API/analytics/{repository,routes}.py`, `AnalyticsSection.tsx`, `DailyInstallsChart.tsx`, `NigeriaActivityMap.tsx`)
- **Lifecycle pollution & zero-denominator rates:** Excluded `app_session_ended` and `application_version_seen` from `eventsCount` (preserved in `totalRawSignals`), returned `errorRatePercent: None` / `stickinessPercent: None` / `screensPerSession: None` when denominators are zero, and rendered `"—"` in the UI instead of misleading `0.0%`.
- **Nested `dataQuality` schema alignment:** Aligned `analytics/repository.py` output (`InMemoryAnalyticsRepository` and `FirestoreAnalyticsRepository`) with the nested `AnalyticsDataQuality` interface (`cacheStatus`, `windowSemantics`, `windowStartIso`, `windowEndIso`, `installCutoffIso`, `truncated`, `limits`, `droppedContradictoryBuckets`, `backfilledSessionBuckets`, `versionCoveragePercent`, `missingVersionInstalls`, plus `versionDistributionTruncated`/`otherVersionsCount`/`otherVersionsSharePercent`) and stopped mutating cached dicts on cache hits (returning shallow copy with `cacheStatus: "hit"`).
- **Enforcement & ordering:** Fixed 4d/7d/30d `_merge_enforcement_counts` prefix handling, added ordered bounded Firestore queries (`order_by(..., descending=True)`), fixed out-of-order `firstSeenAtMs` day double-counting in `InMemoryAnalyticsRepository`, excluded unflagged stale geo replay >1h, sorted batched ingest timestamps with `batch.create` + `AlreadyExists` retry, kept heartbeat-only batches zero-cost (no cache clear), and refined lifetime `installs` `max()` clamping and gap detection.
- **UI honesty & polling alignment:** Matched Overview staleness threshold (`12m`) and copy (`"every 11 min"`) to the 660s poll interval; added `range` guards (`data?.range === range`); renamed `"Show raw signals"` to `"Show meaningful events"` to match the plotted `eventsCount` series; replaced hardcoded `"UTC"`/`"WAT"` mismatch on multi-day `Activity Trend`; hid fake `0` KPIs on error; added `social_download_error`/`download_retry_error` labels, dynamic `liveWindowMinutes`, corrected critical legend text (`>=15% or >=20 errs`), and live 15s relative-age ticker in `NigeriaActivityMap.tsx`; labeled today `"Today (UTC)"` in `DailyInstallsChart.tsx`.

### 2. Traffic Monitoring (`Laterbox-API/traffic/{store,routes,classifier}.py`, `api.py`, `traffic.ts`, `TrafficSection.tsx`)
- **Live rates & boundary accuracy:** Separated minute-level 1m/5m rate lookup on `7d`/`30d` without double-counting; fixed sawtooth boundary weighting; moved `_get_firestore_db()` inside `try`; cached earliest `trackingStartedAtMs`; chunked Firestore flushes to 400 writes; released leases in `finally`; skipped pending writes when Firestore is unconfigured; tracked rollback overflow drops; pruned pending tables in `cleanup_expired`.
- **Staleness & SSE accuracy:** Fixed `isStale` in `sqlite_local`/`firestore_hybrid`/quota-breaker modes; set `lastUpdatedAt=None` when `remote_unavailable`; removed Kotlin identifier from `downloadsNote`; added `refresh=1` query support; tightened `/docs/oauth2-redirect` and `/api/assistant/tts` classification; recorded SSE TTFB and HTTP `499` on `asyncio.CancelledError`.
- **Timezone & chart fixes:** Switched multi-day `traffic.ts` ticks and tooltips to `formatWatShortDate` (fixing a 24-hour date jump across `23:00Z` / `00:00 WAT`); hid fake `0` KPIs and charts on `remote_unavailable`; rendered `"—"` for zero-denominator percentages; aligned 5 equidistant X-axis ticks; omitted duplicate midpoint Y-tick when `maxTotal === 1`; clamped SVG `yCursor >= 0`; capped legend chips with `"+N other"` overflow pill and click-driven filter readout.

### 3. System Status Monitoring (`Laterbox-API/status_monitoring/{checker,repository,alerts,routes}.py`, `firestore_telemetry.py`, `SystemStatusSection.tsx`, `StatusTimelineBar.tsx`)
- **Scoring & quota window:** Applied 15-minute rolling window for Firestore quota errors (commit `7110472` cherry-picked onto `staging`); scored `core_api` 5xx rates from `traffic_overview` when `totalRequests >= 10`; removed fake `0ms` latency; fixed `catalogue` high-p95 `failure_category="high_latency"`; decoupled empty-stream probe from `syn_cdn`; graded low-volume 1/1 & 1/2 streaming failures as `degraded`; fixed double-counted `dl_total`/`ai_total` (`max(uses, errs)`); aligned reader keys (`openCircuits`/`projectQuotaCooldownSec`, `status`/`lastSuccessfulSyncAtMs`, `catalogFreshness`); fixed `"last 24h"` -> `{window_label}` and `"in Vercel"` copy.
- **Incidents, locking & alerts:** Sorted timeline slots and merged worst status per 5m slot; auto-closed >4h `unknown` incidents; applied ongoing-first cap and >45d resolved prune; added transactional `try_acquire_refresh_lock` + cross-worker cache invalidation; tracked `alertedOutageServiceIds` for multi-hop recovery alerts.
- **UI fixes:** Added dedicated `STATUS_POLL_INTERVAL_MS = 300_000` (5 min); guarded `matchingData = data?.range === range ? data : null`; reset `StatusTimelineBar` `activeIdx` using derived state (zero effect cascading renders); displayed `n=${svc.sampleCount}` when non-null; added Maintenance summary tile and stale error warning on Overview.

### 4. Experience Intelligence 3.0 & Model Gateway (`Laterbox-API/gateway/service.py`, `ai/{orchestrator,tts,titles}.py`, `ei/{v3_ingestion,repository,v3_repository,routes}.py`, `ei-metrics.ts`, `ExperienceIntelligenceSection.tsx`)
- **UTC rollover & accounting:** Reset daily breakdowns, model stats, and cache hits/misses on UTC day rollover; swept expired cache entries before counting `cacheEntries`; added `telemetryScope: "worker_process"` and `costIsEstimated: True`; billed tokens on `SCHEMA_MISMATCH` without incrementing `dailyRequests`; truncated text before `len//4` token estimation in `embed_text()`; fixed `check_gate`, `GatewayErrorKind.GATEWAY_PAUSED`, per-attempt latency timestamps, and `generate_structured(options=..., contents=...)`; added fail-open gateway recording in `tts.py` and `titles.py`.
- **EI V3 cache staleness & locking:** Added `invalidate_admin_ei_overview_cache()` in `ei/routes.py` with `copy.deepcopy` on cache hit/miss, calling invalidation from `upsert_catalog_records()` and `reset_ei_v3_repository_for_testing()` (fixing `id(repo_v3)` address-reuse stale reads); locked `_fs_writes` and `_catalog_shards` with cold sync-state fallback; restricted `ev.completed` to playback actions; returned `openRate: None` / `completionRate: None` when `impressions == 0`.
- **Schema bridge & UI honesty:** Added `normalizeEiV3Stats`, `formatCatalogSyncActionMessage`, and `formatGatewayPercent` in `ei-metrics.ts`; eliminated misleading `"0 indexed"` sync messages; separated live vs draft gateway pause and model-disabled states; displayed live `monthlyCostBudgetUsd`, `"Est. spend (UTC)"`, `"Unlimited"` on budget `0`, unclamped `>100%` utilization text, `"—"` on zero denominators, `"0 ms"` when `requests > 0 && avgLatencyMs === 0`, and worker-process telemetry scope note.

### 5. Notification Intelligence (`Laterbox-API/notifications_intel/{models,repository,routes}.py`, `NotificationIntelligenceSection.tsx`)
- **Schema & semantics:** Defaulted empty suppression reason to `"unspecified"`; validated `actionType` allowlist; prefixed non-`laterbox` Firestore collections; checked `FIREBASE_CREDENTIALS_JSON`/`GOOGLE_APPLICATION_CREDENTIALS`; excluded `negativeActions` (`not_interested`) from positive `engaged`/`openRate`; kept `byTier[].opened` and `hourlyPerformance[].opened` pure alongside `actioned` and `suppressed`; exposed `windowSemantics`/`windowStartIso`/`windowEndIso` and quota stale fallback; added `AlreadyExists` retry and Firestore read telemetry; preserved `"600.0"` default TTL literal.
- **Field-name mismatch fix:** Fixed `_build_overview_from_daily_docs` to read real `NotificationIntelligenceControlConfig` fields (`minTier3SpacingSeconds`, `moviesNudgeCooldownSeconds`) instead of nonexistent `minSpacingSeconds`/`sameTitleCooldownSeconds`.
- **UI fixes:** Separated live vs draft pause banners; added 18+ `SUPPRESSION_LABELS`; added `range` guard; displayed `"—"` when `posted === 0`; formatted `generatedAt` in WAT; labeled `24h` as `"Today (UTC)"`; used `.toLocaleString("en-US")`; renamed `"Delivery by category"` to `"Delivery by domain"`; preserved fallback on empty numeric inputs; wired `fieldErrors` onto all numeric inputs.

### 6. Config, Governance, Release Metadata & Shell (`config/*`, `updates.py`, `ControlCentreShell.tsx`, `PublishDiffModal.tsx`, `src/app/*`, config sections)
- **Backend overview & validation fixes:** Fixed `config/service.py` `get_admin_overview()` to emit `disabledModelCount`, `moviesTvNotificationsEnabled`, and `minTier3SpacingSeconds` (resolving `AttributeError` on `minSpacingSeconds`); added `_sync_cross_worker_stamp_locked()` in `try_get_active_maintenance_nonblocking()`; bracket-indexed Pydantic `loc`; added markup check on `intelligence.pausedReason` and whitespace-only check on `ann.message`; prevented `updates.py` from promoting `idx == 1` to `isLatest=True` when the top release lacks `versionCode` (emitting `latestUnresolvedTag`).
- **BFF honesty:** `src/app/api/admin/[...path]/route.ts` 504 message no longer falsely claims `"Live settings were not modified"`; `src/app/api/auth/session/route.ts` `DELETE ?revoke=1` honestly returns `{ status: "signed_out", revoked, warning? }`.
- **Release code fabrication guard:** `src/app/page.tsx` no longer synthesizes fake `versionCode` `73..98` for tags newer than `v1.0.72` (CI build numbers diverged to `193+`); returns `versionCode: null, versionCodeVerified: false` until authenticated `/api/admin/releases` supplies verified build metadata.
- **Race guards & stale workspace safety:** Added `AbortController` + monotonic sequence refs to `loadAnalytics`, `loadAnalyticsInstalls`, `loadSystemStatus`, `loadNotifications`, and `loadEiOverview`; scoped localStorage stale cache by `me.uid`, required matching `publishedRevision`, cleared on sign-out, and disabled Publish/Rollback while `usingStaleWorkspace` is true; blocked opening `PublishDiffModal` on conflict/validation failure and disabled Confirm when 0 diffs; fixed 409 conflict validation payload sanitization; passed `refresh=1` on manual refreshes; removed duplicate Escape listener; included `"festive"` in `isConfigSection`; wired `releasesError` and `analyticsRange` to `VersionPolicySection`.
- **Editor & picker fixes:** Updated `publish-summary.ts` (maintenance title/schedule diffs, combined notification pause + policy diffs, sub-hour/sub-minute duration formatting), `festive-state.ts` (master kill switch copy, dynamic winter end date, `winterAtmosphere.enabled`, `headerPresentationEnabled`), `maintenance-state.ts` (clear expired past window when disabling), `error-normalization.ts` (dot-to-bracket path normalization, `starts_at`/`ends_at` labels, `15–86400s` refresh hint), `compatibility.ts` (`hero_carousel` badgeLabel), `FestiveExperienceSection.tsx` (`"Unsupported by API"` badge), `FeatureManagementSection.tsx` (`"Pending vCode X+"`), `ApplicationConfigSection.tsx` (`15s`/`30s` options + `"View current draft JSON snapshot"`), `UiConfigurationSection.tsx` (eliminated stale closure in `updateHeroComponent` / `updateSlides`, `vCode 62+`), and `LaterboxPickers.tsx` (clamped day in `commitWat` to prevent Feb 31 -> Mar 3 rollover).

---

## (D) Metrics Confirmed Accurate

- `Analytics` `totalEvents` strictly counts meaningful activity events (heartbeats, `app_session_ended`, and `application_version_seen` excluded from numerator/denominator and tracked separately in `totalRawSignals`).
- `Analytics` `errorRatePercent`, `stickinessPercent`, `screensPerSession`, `Notification` `openRate`/`dismissalRate`, `EI` `openRate`/`completionRate`, and `Gateway` `cacheHitRate` return `null` / `"—"` on zero denominators rather than misleading `0.0%`.
- `Notification` reconciliation invariant holds (`totals.suppressed === sum(byDomain.suppressed)`), `effectivePolicy.independentCategoryBudgets === true`, and `effectivePolicy.globalAntiBurstSeconds === 7200`.
- `Traffic` production and staging metrics remain strictly isolated (`environment` filter), `2xx+3xx` = `successfulRequests`, `4xx+5xx` = `errorRequests`, and internal/admin/health/cron/preflight traffic stays separated in `excludedBreakdown`.
- `System Status` uptime percentages exclude missing (`unknown`) segments and never report unobserved windows as `100%` uptime.

---

## (E) Remaining Uncertainty, Out-of-Scope & Infrastructure Limitations

1. **Read-only Android client (`Adetisola/Laterbox-Android`):** Not modified per audit scope. Any client-side telemetry emission nuances (e.g., retry timing, client-side suppression reason completeness, or background WorkManager flush lag) remain governed by installed Android builds.
2. **AWS EC2 vs Vercel `x-vercel-ip-*` geo headers:** Live Nigerian state attribution relies on trusted reverse-proxy geo headers (such as `x-vercel-ip-country` / `x-vercel-ip-country-region`). On EC2 deployments without a proxy injecting those headers, live geo attribution remains unmapped rather than guessed.
3. **Worker-local Model Gateway & EI V3 counters:** `gateway/service.py` budgets/token/cost/cache counters (`telemetryScope: "worker_process"`) and EI V3 warm catalog/metric snapshots (`telemetryScope: "warm_worker_cache"`) live per Python worker process rather than in a shared cross-worker store. Multi-worker deployments therefore report serving-worker state, which the UI now discloses explicitly.
4. **`staging` vs production `main` API rollout:** Backend fixes land on `Adetisola/Laterbox-API` branch **`staging`**, while live production remains on **`main`**. Until `staging` is promoted to `main`, production API responses will continue omitting the new optional fields (handled gracefully by the backward-compatible `control-centre` frontend).
5. **Workflow & Firestore operational items (not modified in AWS/infra):**
   - `docs/system-status-tick.workflow.yml` is not installed in `.github/workflows/`.
   - `traffic_hours` Firestore indexing exemptions should be kept aligned with production queries to avoid index bloat or errors.
   - `LATERBOX_ENVIRONMENT=staging` must remain set on the staging API host so production and staging traffic stay isolated.
6. **Intentionally preserved `config/validation.py:664` behavior:** Left unchanged because `tests/test_remote_config_propagation.py:224-243` explicitly asserts that existing behavior.

---

## (F) Actual Verification Commands & Outputs

### Backend (`Laterbox-API`, branch `staging`)
```bash
cd /home/ubuntu/Laterbox-API && PYTHONPATH=. uv run --with-requirements requirements.txt --with pytest --with httpx python -m pytest -q
```
- **Observed result:** `485 passed, 1 failed, 8 warnings in 19.62s`
- **Only failure (pre-existing baseline on `main`, unrelated to audit):** `tests/test_inbox_resolver.py::test_spotify_returns_no_youtube_match_or_timeout_with_spotify_metadata` (extra `"message"` key in unsupported Spotify payload). Zero new failures across all existing and new audit regression tests (`tests/test_data_integrity_audit_regressions.py`).

### Frontend (`Laterbox-Website`, branch `control-centre`)
```bash
cd /home/ubuntu/Laterbox-Website && npm test && npx tsc --noEmit && npm run lint && npm run build
```
- `npm test`: `62 pass, 0 fail` (55 existing + 7 new tests in `src/lib/__tests__/data-integrity-audit.test.ts`).
- `npx tsc --noEmit`: passed with `0` errors.
- `npm run lint`: passed with `0` errors and `0` warnings.
- `npm run build`: `Next.js 16.4.6 (Turbopack)` compiled cleanly (`Finished TypeScript in 4.0s`, `Generating static pages using 3 workers (9/9) in 1258ms`). Note: Next.js logged an informational notice that the GitHub releases API response (`3050533 bytes`) exceeded the 2MB data cache limit.
