import { mkdir, mkdtemp, readFile, rm } from "node:fs/promises";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { ModelRuntime } from "@earendil-works/pi-coding-agent";
import { supportedThinkingLevels } from "../../../../src/integrations/pi/engine/settings-bridge.js";
import { PINNED_DEFAULT_MODEL_BY_PROVIDER } from "../../../../src/integrations/pi/engine/workflow-support.js";

describe("Pi 1.10 bundled model catalog", () => {
  it("matches every pinned provider default used after sign-in", async () => {
    const source = await readFile("node_modules/@earendil-works/pi-coding-agent/dist/core/model-resolver.js", "utf8");
    const literal = /export const defaultModelPerProvider = (\{[\s\S]*?\n\});/.exec(source)?.[1];
    expect(literal).toBeDefined();
    const json = literal!.replace(/^(\s*)([A-Za-z_]\w*):/gm, '$1"$2":').replace(/,(\s*})/g, "$1");
    expect(PINNED_DEFAULT_MODEL_BY_PROVIDER).toEqual(JSON.parse(json));
  });

  it("offers GPT-6.3 Astra for API-key and subscription providers without a network refresh", async () => {
    await mkdir(".artifacts", { recursive: true });
    const root = await mkdtemp(join(".artifacts", "pi-model-catalog-"));
    try {
      const runtime = await ModelRuntime.create({
        authPath: join(root, "auth.json"), modelsStorePath: join(root, "models-store.json"),
        modelsPath: null, allowModelNetwork: false, refreshOnCreate: false,
      });
      for (const provider of ["openai", "openai-codex"]) {
        const model = runtime.getModel(provider, "gpt-6.3-astra");
        expect(model, provider).toMatchObject({ id: "gpt-6.3-astra", provider, reasoning: true });
        const levels = supportedThinkingLevels(model!);
        expect(levels).toContain("medium");
        expect(levels).not.toContain("off");
        if (provider === "openai") expect(levels).not.toContain("minimal");
        else expect(model?.thinkingLevelMap?.minimal).toBe("low");
      }
      await runtime.settleCredentialWrites();
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });
});
