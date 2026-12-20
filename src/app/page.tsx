import { ControlCentreShell, type LatestAndroidReleaseInfo } from "@/components/control-centre/ControlCentreShell";
import {
  LATEST_PUBLISHED_FALLBACK,
  parseVersionCodeFromTag,
} from "@/lib/control-centre/compatibility";
import { fetchLatestReleaseTagFallback, fetchStableReleases } from "@/lib/releases";

export const dynamic = "force-dynamic";

function resolveInitialVersionCode(tagName: string): {
  versionCode: number | null;
  versionCodeVerified: boolean;
} {
  if (tagName === LATEST_PUBLISHED_FALLBACK.tagName) {
    return {
      versionCode: LATEST_PUBLISHED_FALLBACK.versionCode,
      versionCodeVerified: true,
    };
  }
  const parsed = parseVersionCodeFromTag(tagName);
  // CI build numbers diverged from semantic patch versions after v1.0.72 (e.g., 193+).
  // Avoid fabricating synthetic versionCodes for newer tags until /api/admin/releases resolves exact metadata.
  if (parsed !== null && parsed <= 72) {
    return {
      versionCode: parsed,
      versionCodeVerified: true,
    };
  }
  return {
    versionCode: null,
    versionCodeVerified: false,
  };
}

export default async function ControlCentreHomePage() {
  let latestAndroidRelease: LatestAndroidReleaseInfo = {
    tagName: LATEST_PUBLISHED_FALLBACK.tagName,
    version: LATEST_PUBLISHED_FALLBACK.version,
    versionCode: LATEST_PUBLISHED_FALLBACK.versionCode,
    versionCodeVerified: true,
    publishedDateFormatted: "Latest stable release",
    releaseUrl: "https://github.com/Adetisola/Laterbox/releases",
  };

  try {
    const result = await fetchStableReleases();
    if (result.ok && result.latest) {
      const resolved = resolveInitialVersionCode(result.latest.tagName);
      latestAndroidRelease = {
        tagName: result.latest.tagName,
        version: result.latest.version,
        versionCode: resolved.versionCode,
        versionCodeVerified: resolved.versionCodeVerified,
        publishedDateFormatted: result.latest.publishedDateFormatted,
        releaseUrl: result.latest.releaseUrl,
      };
    } else {
      const redirectLatest = await fetchLatestReleaseTagFallback();
      if (redirectLatest) {
        const resolved = resolveInitialVersionCode(redirectLatest.tagName);
        latestAndroidRelease = {
          tagName: redirectLatest.tagName,
          version: redirectLatest.version,
          versionCode: resolved.versionCode,
          versionCodeVerified: resolved.versionCodeVerified,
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
