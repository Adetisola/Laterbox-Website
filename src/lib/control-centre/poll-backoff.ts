import {
  computePollBackoffDelayMs,
  normalizeThrownError,
  type NormalizedAdminError,
} from "./error-normalization.ts";

export type PollBackoff = Partial<Record<string, { untilMs: number; failures: number }>>;

export function shouldSkipPoll(
  backoff: PollBackoff,
  key: string,
  silent = true,
  forceRefresh = false,
  now = Date.now(),
): boolean {
  const entry = backoff[key];
  return silent && !forceRefresh && entry !== undefined && now < entry.untilMs;
}

export function recordPollFailure(
  backoff: PollBackoff,
  key: string,
  error: NormalizedAdminError,
  now = Date.now(),
): void {
  const failures = backoff[key]?.failures ?? 0;
  const delayMs = computePollBackoffDelayMs(error, failures);
  if (delayMs > 0) {
    backoff[key] = { untilMs: now + delayMs, failures: failures + 1 };
  }
}

export function recordPollSuccess(backoff: PollBackoff, key: string, now = Date.now()): void {
  // A foreground request can succeed while the passive Retry-After window is still active.
  if (!shouldSkipPoll(backoff, key, true, false, now)) delete backoff[key];
}

type PollResult = { data: unknown } | { error: NormalizedAdminError } | null;

export async function fetchWatchRetentionPolls({
  days,
  backoff,
  silent,
  forceRefresh,
  signal,
  fetchMetric,
}: {
  days: number;
  backoff: PollBackoff;
  silent: boolean;
  forceRefresh: boolean;
  signal: AbortSignal;
  fetchMetric: (path: string) => Promise<unknown>;
}): Promise<[PollResult, PollResult]> {
  async function fetchEndpoint(endpoint: "watch-retention" | "experiments"): Promise<PollResult> {
    if (shouldSkipPoll(backoff, endpoint, silent, forceRefresh)) return null;
    try {
      const data = await fetchMetric(`analytics/${endpoint}?days=${days}`);
      if (signal.aborted) return null;
      recordPollSuccess(backoff, endpoint);
      return { data };
    } catch (error) {
      if (signal.aborted) return null;
      const normalized = normalizeThrownError(error, `Failed loading ${endpoint} metrics.`);
      recordPollFailure(backoff, endpoint, normalized);
      return { error: normalized };
    }
  }

  return Promise.all([fetchEndpoint("watch-retention"), fetchEndpoint("experiments")]);
}
