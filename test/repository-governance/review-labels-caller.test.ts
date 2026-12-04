import { readFile } from "node:fs/promises";
import { describe, expect, it } from "vitest";
import { parse } from "yaml";

async function workflow(name: string) {
  return parse(await readFile(`.github/workflows/${name}.yml`, "utf8"));
}

const producers = [
  "Development validation", "Delivery", "Full regression", "Complete regression implementation", "Stable candidate validation",
];

describe("review-label policy declaration and release preservation", () => {
  it("retains every existing branch and tag declaration while expanding only workflow coverage", async () => {
    expect(JSON.parse(await readFile(".github/protection.json", "utf8"))).toEqual([
      { kind: "default-branch", checks: ["Development validation required"], mergeMethods: ["merge", "squash"] },
      { kind: "branch", branch: "master" },
      { kind: "release-tags", pattern: "v*", bypassApps: [4942462] },
      {
        kind: "workflow-events",
        workflows: [".github/workflows/delivery.yml", ".github/workflows/review-labels.yml", ".github/workflows/release-reopening-auto-merge.yml"],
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

describe("isolated shared review-label caller", () => {
  it("forwards exactly the shared template events, permissions, and credentials", async () => {
    expect(await workflow("review-labels")).toEqual({
      name: "Review labels",
      on: {
        pull_request_target: { types: ["labeled", "unlabeled", "synchronize", "edited", "converted_to_draft", "ready_for_review", "reopened", "closed"] },
        pull_request_review: { types: ["submitted", "dismissed"] },
        workflow_run: { workflows: producers, types: ["requested", "in_progress", "completed"] },
        check_run: { types: ["created", "completed", "rerequested"] },
        check_suite: { types: ["completed", "rerequested", "requested"] },
        status: null,
      },
      permissions: { contents: "read", "pull-requests": "read", actions: "read", checks: "read", statuses: "read" },
      jobs: {
        "review-labels": {
          uses: "timurproko/MyWorkflows/.github/workflows/review-labels.yml@main",
          secrets: {
            app_id: "${{ vars.DELIVERY_BOT_APP_ID }}",
            app_private_key: "${{ secrets.DELIVERY_BOT_PRIVATE_KEY }}",
          },
        },
      },
    });
  });

  it("uses real producer names without subscribing to itself or a wildcard", async () => {
    const caller = await workflow("review-labels");
    expect(caller.on.workflow_run.workflows).toEqual(producers);
    expect(producers).not.toContain(caller.name);
    expect(producers.some(name => name.includes("*"))).toBe(false);
    const names = await Promise.all(["ci", "delivery", "full-regression", "full-regression-shared", "release-candidate"].map(async name => (await workflow(name)).name));
    expect(names).toEqual(producers);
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
