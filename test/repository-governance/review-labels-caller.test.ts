import { readFile } from "node:fs/promises";
import { describe, expect, it } from "vitest";
import { parse } from "yaml";

async function workflow(name: string) {
  return parse(await readFile(`.github/workflows/${name}.yml`, "utf8"));
}

const producers = [
  "Development validation", "Delivery", "Full regression", "Complete regression implementation", "Stable candidate validation",
];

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
