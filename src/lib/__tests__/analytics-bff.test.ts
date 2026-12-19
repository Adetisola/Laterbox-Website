import assert from "node:assert/strict";
import test from "node:test";
import { resolveAllowedAdminProxyPath } from "../control-centre/bff-helpers.ts";
import { describeValidationIssue } from "../control-centre/error-normalization.ts";

test("resolveAllowedAdminProxyPath allows analytics/overview and analytics/installs and blocks unauthorized analytics subpaths", () => {
  assert.equal(resolveAllowedAdminProxyPath(["analytics", "overview"]), "analytics/overview");
  assert.equal(resolveAllowedAdminProxyPath(["analytics", "installs"]), "analytics/installs");

  assert.equal(resolveAllowedAdminProxyPath(["analytics"]), null);
  assert.equal(resolveAllowedAdminProxyPath(["analytics", "overview", "extra"]), null);
  assert.equal(resolveAllowedAdminProxyPath(["analytics", "installs", "extra"]), null);
  assert.equal(resolveAllowedAdminProxyPath(["analytics", "export"]), null);
});

test("describeValidationIssue remains intact alongside analytics AdminSectionId addition", () => {
  const issue = describeValidationIssue({
    field: "maintenance.enabled",
    message: "Invalid maintenance setting.",
  });
  assert.equal(issue.section, "maintenance");
});
