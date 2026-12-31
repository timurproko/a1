import { readFile } from "node:fs/promises";
import { runInNewContext } from "node:vm";
import { describe, expect, it } from "vitest";
import { parse } from "yaml";

const workflow = parse(await readFile(".github/workflows/ci.yml", "utf8"));
const head = "a".repeat(40), before = "b".repeat(40);
const headRef = "${{ github.event.pull_request.head.sha || github.sha }}";

function context(eventName: string) {
  return {
    github: {
      event_name: eventName, ref: "refs/heads/develop", sha: head, run_attempt: "1",
      event: { before, pull_request: {
        number: eventName === "pull_request" ? 1010 : undefined, draft: false,
        head: { sha: eventName === "pull_request" ? head : "" },
        base: { sha: eventName === "pull_request" ? before : "" },
      } },
    },
    inputs: { published_pair_version: "" },
    needs: {
      readiness: { result: "success", outputs: { validate: "true" } },
      changes: { result: "success", outputs: { "head-sha": head } },
      "full-selection": { result: "skipped", outputs: { selected: "false" } },
      "full-regression": { result: "skipped" },
    },
    always: () => true,
  };
}

// Rationale: these workflow expressions use the JS-compatible Actions operator subset;
// this is a wiring contract, not an emulator or proof of hosted execution.
function expression(source: string | boolean, value: ReturnType<typeof context>) {
  // A literal YAML boolean such as `cancel-in-progress: true` parses as a boolean, not an expression.
  if (typeof source !== "string") return source;
  return runInNewContext(source.replace(/^\$\{\{\s*|\s*\}\}$/gu, ""), value);
}

function step(job: string, name: string) {
  return workflow.jobs[job].steps.find((value: { name?: string }) => value.name === name);
}

describe("Development validation event and source contracts", () => {
  it("subscribes only to develop pushes without path or tag filters, preserving PR and dispatch routes", () => {
    expect(Object.keys(workflow.on).sort()).toEqual(["pull_request", "push", "workflow_dispatch"]);
    expect(workflow.on.push).toEqual({ branches: ["develop"] });
    expect(workflow.on.pull_request).toEqual({
      branches: ["develop"],
      types: ["opened", "edited", "synchronize", "reopened", "ready_for_review", "converted_to_draft"],
    });
    expect(workflow.on.workflow_dispatch.inputs).toEqual({
      published_pair_version: {
        description: "Read-only Windows reproduction of an existing published pair; skips ordinary diagnostic validation",
        required: false, type: "string", default: "",
      },
    });
    expect(workflow.permissions).toEqual({ contents: "read" });
  });

  it.each(["pull_request", "push", "workflow_dispatch"])("isolates %s concurrency and retains same-event cancellation", eventName => {
    const group = (value: ReturnType<typeof context>) => workflow.concurrency.group.replace(/\$\{\{.*?\}\}/gu, (source: string) => String(expression(source, value)));
    const current = context(eventName);
    const otherEvent = context(eventName === "push" ? "workflow_dispatch" : "push");
    expect(group(current)).toBe(`development-validation-${eventName}-${eventName === "pull_request" ? "1010" : "refs/heads/develop"}`);
    expect(group(current)).not.toBe(group(otherEvent));
    expect(group({ ...current, github: { ...current.github, sha: before } })).toBe(group(current));
    // Re-run all jobs on a replaced run must not cancel the current head's run; a first attempt still cancels its older group member.
    expect(expression(workflow.concurrency["cancel-in-progress"], current)).toBe(true);
    expect(expression(workflow.concurrency["cancel-in-progress"], { ...current, github: { ...current.github, run_attempt: "2" } })).toBe(false);
  });

  it.each(["pull_request", "push", "workflow_dispatch"])("uses the intended aggregate name for %s", eventName => {
    expect(expression(workflow.jobs.required.name, context(eventName))).toBe(
      eventName === "workflow_dispatch" ? "Development validation diagnostic" : "Development validation required",
    );
  });

  it("allows push readiness without PR metadata and keeps draft and published-pair deferrals", () => {
    expect(expression(workflow.jobs.readiness.if, context("push"))).toBe(true);
    const draft = context("pull_request"); draft.github.event.pull_request.draft = true;
    expect(expression(workflow.jobs.readiness.if, draft)).toBe(false);
    const diagnostic = context("workflow_dispatch"); diagnostic.inputs.published_pair_version = "0.2.6-dev.100";
    expect(expression(workflow.jobs.readiness.if, diagnostic)).toBe(false);
    expect(expression(workflow.jobs["published-pair-diagnostic"].if, diagnostic)).toBe(true);
    expect(expression(workflow.jobs["published-pair-diagnostic"].if, context("push"))).toBe(false);
    expect(step("readiness", "Check out trusted readiness policy").with.ref)
      .toBe("${{ github.event.pull_request.base.sha || github.sha }}");
    expect(step("readiness", "Classify candidate readiness").env.EVENT_NAME).toBe("${{ github.event_name }}");
  });

  it("wires immutable pushed head and before history into conservative non-PR selection", () => {
    expect(step("changes", "Check out head").with).toMatchObject({ ref: headRef, "fetch-depth": 0, "persist-credentials": false });
    const selection = step("changes", "Select validation from the complete impact");
    expect(selection.env).toEqual({
      EVENT_NAME: "${{ github.event_name }}",
      EVENT_BASE_SHA: "${{ github.event.pull_request.base.sha || github.event.before }}",
      EVENT_HEAD_SHA: headRef,
    });
    expect(expression(selection.env.EVENT_BASE_SHA, context("push"))).toBe(before);
    expect(expression(selection.env.EVENT_HEAD_SHA, context("push"))).toBe(head);
    expect(selection.run).toContain('base_args=(--base "$EVENT_BASE_SHA")');
    expect(selection.run).toContain('if [ "$EVENT_NAME" != "pull_request" ]; then manual_args=(--manual-no-comparison); fi');
    expect(selection.run).toContain('"${base_args[@]}" "${manual_args[@]}"');
    expect(selection.run).toContain('--head "$EVENT_HEAD_SHA"');
    expect(selection.run).toContain("set -euo pipefail");
    expect(step("required", "Require current impact-selected validation").env).toMatchObject({
      SELECTED_HEAD: "${{ needs.changes.outputs.head-sha }}", EXPECTED_HEAD: headRef,
      MODULAR_RESULT: "${{ needs.modular.result }}", CHANGES_RESULT: "${{ needs.changes.result }}",
    });
  });

  it("executes the push aggregate despite skipped PR-only jobs, retaining all evidence gates", () => {
    const push = context("push");
    expect(workflow.jobs.required.needs).toEqual([
      "readiness", "changes", "docs", "naming", "documentation", "modular", "rendering", "full-selection", "full-regression",
    ]);
    expect(workflow.jobs.required.if).toContain("always()");
    expect(expression(workflow.jobs.required.if, push)).toBe(true);
    expect(expression(workflow.jobs["full-selection"].if, push)).toBe(false);
    expect(expression(workflow.jobs["full-regression"].if.replaceAll("needs.full-selection", 'needs["full-selection"]'), push)).toBe(false);
    for (const name of ["Check out trusted aggregate policy", "Download exact PR full-regression selection", "Require current PR full-regression selection and result"]) {
      expect(step("required", name).if).toBe("github.event_name == 'pull_request'");
      expect(expression(step("required", name).if, push)).toBe(false);
      expect(expression(step("required", name).if, context("pull_request"))).toBe(true);
    }
    expect(step("required", "Check out selected head").with.ref)
      .toBe("${{ needs.changes.outputs.head-sha || github.event.pull_request.head.sha || github.sha }}");
    for (const name of ["Require current impact-selected validation", "Require exact selected owner outcomes"]) {
      const gate = step("required", name);
      expect(gate["continue-on-error"]).toBeUndefined();
      expect(gate.if ?? "").not.toContain("event_name");
      expect(gate.run).toMatch(/^node scripts\/release\/require-(?:development|modular)-validation\.mjs$/u);
    }
    push.needs.readiness.outputs.validate = "false";
    expect(expression(workflow.jobs.required.if, push)).toBe(false);
    push.needs.readiness.outputs.validate = "true"; push.needs.readiness.result = "failure";
    expect(expression(workflow.jobs.required.if, push)).toBe(false);
  });
});
