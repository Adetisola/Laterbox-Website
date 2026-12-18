import test from "node:test";
import assert from "node:assert/strict";
import {
  formatAnalyticsBucketLabel,
  formatAnalyticsBucketShortLabel,
  formatDate,
  formatDateTime,
  formatMonthDayLabel,
  formatTime,
} from "../control-centre/format-datetime.ts";

test("formatDate and formatDateTime standardize short weekday, date, month, year in WAT", () => {
  // 2026-12-18T13:30:00Z = Fri, 18 Dec 2026 · 2:30 PM WAT (UTC+1)
  const iso = "2026-12-18T13:30:00Z";
  assert.equal(formatDate(iso), "Fri, 18 Dec 2026");
  assert.equal(formatTime(iso), "2:30 PM");
  assert.equal(formatDateTime(iso), "Fri, 18 Dec 2026 · 2:30 PM WAT");
  assert.equal(formatDateTime(iso, false), "Fri, 18 Dec 2026 · 2:30 PM");
});

test("formatAnalyticsBucketLabel omits 1:00 AM on multi-day buckets (4d/7d/30d)", () => {
  // Daily UTC-midnight bucket must render as date-only without shifting to 1:00 AM WAT
  const dailyBucketIso = "2026-12-17T00:00:00Z";
  for (const range of ["4d", "7d", "30d"]) {
    const label = formatAnalyticsBucketLabel(dailyBucketIso, range);
    assert.equal(label, "Thu, 17 Dec 2026");
    assert.equal(label.includes("AM"), false);
    assert.equal(label.includes("am"), false);
    assert.equal(formatAnalyticsBucketShortLabel(dailyBucketIso, range), "Thu, 17 Dec");
  }
});

test("formatAnalyticsBucketLabel distinguishes Today vs Yesterday for 24h hourly buckets in WAT", () => {
  // Reference "now": Fri, 18 Dec 2026 14:00 WAT (13:00Z)
  const nowMs = Date.parse("2026-12-18T13:00:00Z");

  // Same WAT day (11:00 WAT = 10:00Z)
  assert.equal(
    formatAnalyticsBucketLabel("2026-12-18T10:00:00Z", "24h", nowMs),
    "Today, 11:00 AM"
  );
  assert.equal(
    formatAnalyticsBucketShortLabel("2026-12-18T10:00:00Z", "24h", nowMs),
    "11 AM"
  );

  // Previous WAT day (23:00 WAT on Thu Dec 17 = 22:00Z on Thu Dec 17)
  assert.equal(
    formatAnalyticsBucketLabel("2026-12-17T22:00:00Z", "24h", nowMs),
    "Yesterday, 11:00 PM"
  );
  assert.equal(
    formatAnalyticsBucketShortLabel("2026-12-17T22:00:00Z", "24h", nowMs),
    "Yest 11 PM"
  );
});

test("formatMonthDayLabel renders friendly Month-Day labels", () => {
  assert.equal(formatMonthDayLabel("12-25"), "25 Dec");
  assert.equal(formatMonthDayLabel("01-01"), "1 Jan");
  assert.equal(formatMonthDayLabel(""), "Select date");
});
