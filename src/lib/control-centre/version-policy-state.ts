import type {
  ReleaseCatalogueEntry,
  VersionEnforcementMode,
  VersionPolicy,
} from "./types.ts";

export interface VersionPolicyReleaseSummary {
  tagName: string;
  versionCode: number;
}

export interface VersionPolicyValidationIssue {
  field: string;
  message: string;
}

export function resolveEffectiveVersionMode(
  vp: VersionPolicy
): VersionEnforcementMode {
  if (
    vp.enforcementMode === "disabled" ||
    vp.enforcementMode === "monitor" ||
    vp.enforcementMode === "enforce"
  ) {
    return vp.enforcementMode;
  }
  return vp.enforcementEnabled ? "enforce" : "disabled";
}

export function filterPublishedProductionReleases(
  releases: ReleaseCatalogueEntry[]
): ReleaseCatalogueEntry[] {
  return releases.filter((r) => r.versionCode > 0 && Boolean(r.tagName?.trim()));
}

export function findReleaseByVersionCode(
  releases: ReleaseCatalogueEntry[],
  versionCode: number
): ReleaseCatalogueEntry | undefined {
  if (versionCode <= 0) return undefined;
  return releases.find((r) => r.versionCode === versionCode);
}

function pickDefaultRelease(
  releases: ReleaseCatalogueEntry[],
  latestRelease: VersionPolicyReleaseSummary,
  minFloorCode = 0
): VersionPolicyReleaseSummary {
  const production = filterPublishedProductionReleases(releases);
  if (latestRelease.versionCode > 0 && latestRelease.versionCode >= minFloorCode) {
    return latestRelease;
  }
  const latestTagged = production.find((r) => r.isLatest) || production[0];
  if (latestTagged && latestTagged.versionCode >= minFloorCode) {
    return { tagName: latestTagged.tagName, versionCode: latestTagged.versionCode };
  }
  const aboveFloor = production.find((r) => r.versionCode >= minFloorCode);
  if (aboveFloor) {
    return { tagName: aboveFloor.tagName, versionCode: aboveFloor.versionCode };
  }
  return latestRelease.versionCode > 0 ? latestRelease : { tagName: "", versionCode: 0 };
}

export function applyVersionPolicyModeSelection(
  prev: VersionPolicy,
  nextMode: VersionEnforcementMode,
  releases: ReleaseCatalogueEntry[],
  latestRelease: VersionPolicyReleaseSummary
): VersionPolicy {
  if (nextMode === "disabled") {
    return {
      ...prev,
      enforcementMode: "disabled",
      enforcementEnabled: false,
      minimumSupportedVersionCode: 0,
      minimumSupportedTag: "",
      recommendLatestRelease: false,
      recommendedVersionCode: 0,
      recommendedTag: "",
    };
  }

  const production = filterPublishedProductionReleases(releases);
  const defaultRel = pickDefaultRelease(production, latestRelease);

  const existingMinValid =
    prev.minimumSupportedVersionCode > 0 &&
    (production.length === 0 ||
      Boolean(findReleaseByVersionCode(production, prev.minimumSupportedVersionCode)));
  const minCode = existingMinValid
    ? prev.minimumSupportedVersionCode
    : defaultRel.versionCode;
  const matchedMin = findReleaseByVersionCode(production, minCode);
  const minTag =
    matchedMin?.tagName ||
    (existingMinValid ? prev.minimumSupportedTag : defaultRel.tagName) ||
    "";

  if (nextMode === "monitor") {
    const recEnabled = prev.recommendedVersionCode > 0;
    const recMatched = findReleaseByVersionCode(production, prev.recommendedVersionCode);
    const recValid =
      recEnabled &&
      (production.length === 0 || Boolean(recMatched)) &&
      prev.recommendedVersionCode >= minCode;
    const fallbackRec =
      minCode > 0
        ? findReleaseByVersionCode(production, minCode)
          ? { tagName: minTag, versionCode: minCode }
          : defaultRel
        : defaultRel;

    return {
      ...prev,
      enforcementMode: "monitor",
      enforcementEnabled: false,
      minimumSupportedVersionCode: minCode,
      minimumSupportedTag: minTag,
      recommendedVersionCode: !recEnabled
        ? 0
        : recValid
        ? prev.recommendedVersionCode
        : fallbackRec.versionCode,
      recommendedTag: !recEnabled
        ? ""
        : recValid
        ? recMatched?.tagName || prev.recommendedTag
        : fallbackRec.tagName,
    };
  }

  // enforce mode: recommendation is required & locked ON
  const existingRecMatched = findReleaseByVersionCode(
    production,
    prev.recommendedVersionCode
  );
  const existingRecValid =
    prev.recommendedVersionCode > 0 &&
    (production.length === 0 || Boolean(existingRecMatched)) &&
    prev.recommendedVersionCode >= minCode;
  const enforceRecDefault = pickDefaultRelease(production, latestRelease, minCode);
  const recCode = existingRecValid
    ? prev.recommendedVersionCode
    : enforceRecDefault.versionCode >= minCode && enforceRecDefault.versionCode > 0
    ? enforceRecDefault.versionCode
    : minCode;
  const matchedRec = findReleaseByVersionCode(production, recCode);
  const recTag =
    matchedRec?.tagName ||
    (existingRecValid ? prev.recommendedTag : enforceRecDefault.tagName) ||
    minTag;

  return {
    ...prev,
    enforcementMode: "enforce",
    recommendLatestRelease: false,
    enforcementEnabled: true,
    minimumSupportedVersionCode: minCode,
    minimumSupportedTag: minTag,
    recommendedVersionCode: recCode,
    recommendedTag: recCode > 0 ? recTag : "",
  };
}

export function applyMonitorRecommendationToggle(
  prev: VersionPolicy,
  enabled: boolean,
  releases: ReleaseCatalogueEntry[],
  latestRelease: VersionPolicyReleaseSummary
): VersionPolicy {
  const mode = resolveEffectiveVersionMode(prev);
  if (mode !== "monitor") {
    return prev;
  }
  if (!enabled) {
    return {
      ...prev,
      recommendLatestRelease: false,
      recommendedVersionCode: 0,
      recommendedTag: "",
    };
  }
  const production = filterPublishedProductionReleases(releases);
  const minFloor = prev.minimumSupportedVersionCode > 0 ? prev.minimumSupportedVersionCode : 0;
  const preferred = pickDefaultRelease(production, latestRelease, minFloor);
  const effectivePreferred =
    preferred.versionCode >= minFloor
      ? preferred
      : { versionCode: minFloor, tagName: prev.minimumSupportedTag || "" };
  return {
    ...prev,
    recommendLatestRelease: effectivePreferred.versionCode <= 0,
    recommendedVersionCode: effectivePreferred.versionCode,
    recommendedTag: effectivePreferred.tagName,
  };
}

export function validateVersionPolicyInline(
  vp: VersionPolicy,
  releases: ReleaseCatalogueEntry[]
): VersionPolicyValidationIssue[] {
  const mode = resolveEffectiveVersionMode(vp);
  if (mode === "disabled") {
    return [];
  }

  const issues: VersionPolicyValidationIssue[] = [];
  const production = filterPublishedProductionReleases(releases);
  const hasCatalogue = production.length > 0;

  if (vp.minimumSupportedVersionCode <= 0) {
    issues.push({
      field: "versionPolicy.minimumSupportedVersionCode",
      message: "Select a published production minimum release.",
    });
  } else if (
    hasCatalogue &&
    !findReleaseByVersionCode(production, vp.minimumSupportedVersionCode)
  ) {
    issues.push({
      field: "versionPolicy.minimumSupportedVersionCode",
      message: "Minimum release must match a published production release.",
    });
  }

  if (mode === "enforce") {
    if (vp.recommendedVersionCode <= 0) {
      issues.push({
        field: "versionPolicy.recommendedVersionCode",
        message: "Select a published production recommended release while Enforce blocking is active.",
      });
    } else if (
      hasCatalogue &&
      !findReleaseByVersionCode(production, vp.recommendedVersionCode)
    ) {
      issues.push({
        field: "versionPolicy.recommendedVersionCode",
        message: "Recommended release must match a published production release.",
      });
    }
  } else if (vp.recommendedVersionCode > 0 && hasCatalogue) {
    if (!findReleaseByVersionCode(production, vp.recommendedVersionCode)) {
      issues.push({
        field: "versionPolicy.recommendedVersionCode",
        message: "Recommended release must match a published production release.",
      });
    }
  }

  if (
    vp.minimumSupportedVersionCode > 0 &&
    vp.recommendedVersionCode > 0 &&
    vp.minimumSupportedVersionCode > vp.recommendedVersionCode
  ) {
    issues.push({
      field: "versionPolicy.minimumSupportedVersionCode",
      message: "Minimum supported version cannot exceed Recommended version.",
    });
  }

  return issues;
}
