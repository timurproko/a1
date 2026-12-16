import { appendFile, readFile, writeFile } from "node:fs/promises";
import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";

export default function installFixtureLifecycle(pi: ExtensionAPI): void {
  let timer: ReturnType<typeof setInterval> | undefined;
  let generation = 0;
  let inFlight: Promise<void> | undefined;
  const invalidate = () => { generation++; clearInterval(timer); timer = undefined; };
  pi.registerCommand("fixture-replace", { handler: async (_args, ctx) => { await ctx.newSession(); } });
  pi.on("session_start", async (event, ctx) => {
    invalidate();
    const current = generation;
    await new Promise(done => setTimeout(done, 25));
    if (generation !== current) return;
    await appendFile(process.env.FIXTURE_AUDIT!, JSON.stringify({
      reason: event.reason,
      session: ctx.sessionManager.getSessionId(),
      runtime: process.env[process.env.FIXTURE_RUNTIME_ID_KEY!],
    }) + "\n");
    // Concurrency: shutdown can invalidate startup or a pending control read, not only an installed timer.
    if (generation !== current) return;
    timer = setInterval(() => {
      if (generation !== current || inFlight) return;
      inFlight = (async () => {
        const action = await readFile(process.env.FIXTURE_CONTROL!, "utf8").catch(() => "");
        if (generation !== current || !action) return;
        await writeFile(process.env.FIXTURE_CONTROL!, "");
        if (generation !== current) return;
        if (action === "stop") ctx.shutdown();
        if (action === "replace") pi.sendUserMessage("/fixture-replace", { expandPromptTemplates: true });
      })().finally(() => { inFlight = undefined; });
    }, 50);
  });
  pi.on("session_shutdown", async () => {
    invalidate();
    // Concurrency: finish old control I/O before a replacement instance shares the same file.
    await inFlight;
  });
}
