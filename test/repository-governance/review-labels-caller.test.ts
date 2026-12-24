import { readdir, readFile } from "node:fs/promises";
import { describe, expect, it } from "vitest";
import { parse } from "yaml";

async function workflow(name: string) {
  return parse(await readFile(`.github/workflows/${name}.yml`, "utf8"));
}

describe("review-label policy declaration and release preservation", () => {
  it("retains every existing branch and tag declaration while expanding only workflow coverage", async () => {
    expect(JSON.parse(await readFile(".github/protection.json", "utf8"))).toEqual([
      { kind: "default-branch", checks: ["Development validation required"], mergeMethods: ["merge", "squash"] },
      { kind: "branch", branch: "master" },
      { kind: "release-tags", pattern: "v*", bypassApps: [4942462] },
      {
        kind: "workflow-events",
        workflows: [".github/workflows/delivery.yml", ".github/workflows/release-reopening-auto-merge.yml"],
        events: ["pull_request_target", "workflow_dispatch", "pull_request_review", "workflow_run", "check_run", "check_suite", "status"],
      },
    ]);
  });

  it("preserves successful release-reopening completion forwarding to delivery", async () => {
    const delivery = await workflow("delivery");
    expect(Object.keys(delivery.on).sort()).toEqual(["pull_request_target", "workflow_dispatch", "workflow_run"]);
    expect(delivery.on.pull_request_target.types).toEqual(["opened", "synchronize", "ready_for_review", "converted_to_draft", "reopened", "edited", "closed"]);
    expect(delivery.on.workflow_run).toEqual({ workflows: ["Release reopening auto-merge"], types: ["completed"] });
    expect(delivery.jobs).toEqual({
      delivery: {
        if: "github.event_name != 'workflow_run' || github.event.workflow_run.conclusion == 'success'",
        uses: "timurproko/MyWorkflows/.github/workflows/delivery.yml@main",
        with: { pr: "${{ inputs.pr }}", dry_run: "${{ inputs.dry_run || false }}" },
        secrets: { app_id: "${{ vars.DELIVERY_BOT_APP_ID }}", app_private_key: "${{ secrets.DELIVERY_BOT_PRIVATE_KEY }}" },
      },
    });
  });

  it("keeps release reopening on trusted base policy and the release branch guard", async () => {
    const reopening = await workflow("release-reopening-auto-merge");
    expect(reopening.on).toEqual({
      pull_request_target: {
        branches: ["develop"],
        types: ["opened", "synchronize", "reopened", "edited", "ready_for_review", "converted_to_draft", "auto_merge_enabled"],
      },
      workflow_run: { workflows: ["Development validation"], types: ["completed"] },
    });
    expect(Object.keys(reopening.jobs)).toEqual(["enforce"]);
    expect(reopening.jobs.enforce.if).toBe("startsWith(github.event.pull_request.head.ref || github.event.workflow_run.head_branch, 'chore/release-')");
    expect(reopening.jobs.enforce.steps[0].with).toEqual({ ref: "${{ github.event.repository.default_branch }}", "persist-credentials": false });
    expect(reopening.jobs.enforce.steps.at(-1)).toMatchObject({
      env: { GITHUB_TOKEN: "${{ secrets.GITHUB_TOKEN }}" },
      run: "node scripts/governance/manage-release-reopening-auto-merge.mjs",
    });
  });
});

describe("review-label caller removal", () => {
  it("leaves no workflow that calls the shared review-labels caller", async () => {
    const files = await readdir(".github/workflows");
    expect(files).not.toContain("review-labels.yml");
    for (const file of files) {
      expect(await readFile(`.github/workflows/${file}`, "utf8"), file).not.toContain("MyWorkflows/.github/workflows/review-labels.yml");
    }
  });

  it("keeps label and check events out of required validation and delivery", async () => {
    for (const name of ["ci", "delivery"]) {
      const value = await workflow(name);
      for (const event of ["pull_request_review", "check_run", "check_suite", "status"]) expect(value.on).not.toHaveProperty(event);
      for (const event of ["pull_request", "pull_request_target"]) {
        expect(value.on[event]?.types ?? []).not.toContain("labeled");
        expect(value.on[event]?.types ?? []).not.toContain("unlabeled");
      }
      for (const job of Object.values(value.jobs) as { uses?: string }[]) expect(job.uses ?? "").not.toContain("review-labels.yml");
    }
  });
});
