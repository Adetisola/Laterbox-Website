import assert from "node:assert/strict";
import test from "node:test";
import { normalizeAdminApiError } from "../control-centre/error-normalization.ts";
import {
  fetchWatchRetentionPolls,
  recordPollFailure,
  recordPollSuccess,
  shouldSkipPoll,
  type PollBackoff,
} from "../control-centre/poll-backoff.ts";

test("a forced silent readback bypasses EI backoff without releasing passive polling early", () => {
  const backoff: PollBackoff = {};
  recordPollFailure(backoff, "ei", normalizeAdminApiError(429, {}, undefined, "90"), 1_000);

  assert.equal(shouldSkipPoll(backoff, "ei", true, false, 1_001), true);
  assert.equal(shouldSkipPoll(backoff, "ei", true, true, 1_001), false);
  recordPollSuccess(backoff, "ei", 1_002);
  assert.equal(shouldSkipPoll(backoff, "ei", true, false, 90_999), true);
  assert.equal(shouldSkipPoll(backoff, "ei", true, false, 91_000), false);
  recordPollSuccess(backoff, "ei", 91_000);
  assert.equal(backoff.ei, undefined);
});

for (const status of [429, 503]) {
  test(`an experiments ${status} retains its own Retry-After when the overview succeeds`, async (t) => {
    let now = 1_000;
    t.mock.method(Date, "now", () => now);
    const backoff: PollBackoff = {};
    let experimentReady = false;
    const fetchMetric = t.mock.fn(async (path: string) => {
      if (path === "analytics/experiments?days=30" && !experimentReady) {
        throw { normalized: normalizeAdminApiError(status, {}, undefined, "90") };
      }
      return path;
    });
    const input = {
      days: 30,
      backoff,
      silent: true,
      forceRefresh: false,
      signal: new AbortController().signal,
      fetchMetric,
    };

    const [overview, experiments] = await fetchWatchRetentionPolls(input);
    assert.deepEqual(overview, { data: "analytics/watch-retention?days=30" });
    assert.ok(experiments && "error" in experiments);
    assert.equal(experiments.error.status, status);
    assert.equal(backoff.experiments?.untilMs, 91_000);
    assert.equal(backoff["watch-retention"], undefined);

    experimentReady = true;
    now = 75_000;
    assert.deepEqual(await fetchWatchRetentionPolls(input), [
      { data: "analytics/watch-retention?days=30" }, null,
    ]);
    assert.equal(fetchMetric.mock.callCount(), 3);

    now = 91_000;
    assert.deepEqual(await fetchWatchRetentionPolls(input), [
      { data: "analytics/watch-retention?days=30" }, { data: "analytics/experiments?days=30" },
    ]);
    assert.equal(backoff.experiments, undefined);
  });
}

test("a throttled overview does not suppress experiment polls", async () => {
  const backoff: PollBackoff = {};
  recordPollFailure(backoff, "watch-retention", normalizeAdminApiError(503, {}, undefined, "90"));
  const result = await fetchWatchRetentionPolls({
    days: 7,
    backoff,
    silent: true,
    forceRefresh: false,
    signal: new AbortController().signal,
    fetchMetric: async (path) => path,
  });
  assert.deepEqual(result, [null, { data: "analytics/experiments?days=7" }]);
});
