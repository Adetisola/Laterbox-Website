import { ControlCentreShell, type LatestAndroidReleaseInfo } from "@/components/control-centre/ControlCentreShell";
import {
  LATEST_PUBLISHED_FALLBACK,
  parseVersionCodeFromTag,
} from "@/lib/control-centre/compatibility";
import { fetchLatestReleaseTagFallback, fetchStableReleases } from "@/lib/releases";

export const dynamic = "force-dynamic";

export default async function ControlCentreHomePage() {
  let latestAndroidRelease: LatestAndroidReleaseInfo = {
    tagName: LATEST_PUBLISHED_FALLBACK.tagName,
    version: LATEST_PUBLISHED_FALLBACK.version,
    versionCode: LATEST_PUBLISHED_FALLBACK.versionCode,
    publishedDateFormatted: "Latest stable release",
    releaseUrl: "https://github.com/Adetisola/Laterbox/releases",
  };

  try {
    const result = await fetchStableReleases();
    if (result.ok && result.latest) {
      latestAndroidRelease = {
        tagName: result.latest.tagName,
        version: result.latest.version,
        versionCode:
          result.latest.tagName === LATEST_PUBLISHED_FALLBACK.tagName
            ? LATEST_PUBLISHED_FALLBACK.versionCode
            : parseVersionCodeFromTag(result.latest.tagName) ??
              LATEST_PUBLISHED_FALLBACK.versionCode,
        publishedDateFormatted: result.latest.publishedDateFormatted,
        releaseUrl: result.latest.releaseUrl,
      };
    } else {
      const redirectLatest = await fetchLatestReleaseTagFallback();
      if (redirectLatest) {
        latestAndroidRelease = {
          tagName: redirectLatest.tagName,
          version: redirectLatest.version,
          versionCode:
            redirectLatest.tagName === LATEST_PUBLISHED_FALLBACK.tagName
              ? LATEST_PUBLISHED_FALLBACK.versionCode
              : parseVersionCodeFromTag(redirectLatest.tagName) ??
                LATEST_PUBLISHED_FALLBACK.versionCode,
          publishedDateFormatted: "Latest stable release",
          releaseUrl: redirectLatest.releaseUrl,
        };
      }
    }
  } catch {
    // Fall back safely to baseline metadata until authenticated /api/admin/releases loads exact versionCode
  }

  return <ControlCentreShell latestAndroidRelease={latestAndroidRelease} />;
}
