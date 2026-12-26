/**
 * Provenance: @earendil-works/pi-coding-agent 1.12.0 (MIT), commit 145f6b3a1f9239e82e587ad60a17290227ae1b55,
 * packages/coding-agent/src/modes/interactive/components/skill-invocation-message.ts.
 * Modifications: Mechanical port uses A1's public pi-tui instance, owned theme boundary, and
 * root-instance keybinding registry because the public coding-agent component closes over a second
 * nested pi-tui singleton and cannot observe A1's keybindings.
 * Deviations: none.
 */
import { Box, Container, getKeybindings, Markdown, MouseRegion, Text, type MarkdownTheme } from "@earendil-works/pi-tui";
import type { MarkdownTransformer } from "@earendil-works/pi-coding-agent";
import { piTheme } from "../theme/theme.js";

export interface SkillInvocationBlock {
  readonly name: string;
  readonly content: string;
}

export class SkillInvocationMessageComponent extends Box {
  #expanded = false;

  private readonly skillBlock: SkillInvocationBlock;
  private readonly markdownTheme: MarkdownTheme;
  private readonly markdownTransformers: readonly MarkdownTransformer[];
  private readonly messageId: string | undefined;
  private readonly timestamp: string | undefined;

  constructor(
    skillBlock: SkillInvocationBlock,
    markdownTheme: MarkdownTheme,
    outputPad = 1,
    markdownTransformers: readonly MarkdownTransformer[] = [],
    messageId?: string,
    timestamp?: string,
  ) {
    super(outputPad, 1, text => piTheme().bg("customMessageBg", text));
    this.skillBlock = skillBlock;
    this.markdownTheme = markdownTheme;
    this.markdownTransformers = markdownTransformers;
    this.messageId = messageId;
    this.timestamp = timestamp;
    this.#updateDisplay();
  }

  setExpanded(expanded: boolean): void {
    this.#expanded = expanded;
    this.#updateDisplay();
  }

  setOutputPad(outputPad: number): void {
    this.setPaddingX(outputPad);
  }

  override invalidate(): void {
    super.invalidate();
    this.#updateDisplay();
  }

  #updateDisplay(): void {
    this.clear();
    const content = new Container();
    if (this.#expanded) {
      const label = piTheme().fg("customMessageLabel", "\x1b[1m[skill]\x1b[22m");
      content.addChild(new Text(label, 0, 0));
      const header = `**${this.skillBlock.name}**\n\n`;
      content.addChild(new Markdown(this.skillBlock.content, 0, 0, this.markdownTheme, {
        color: text => piTheme().fg("customMessageText", text),
      }, {
        transform: (markdown, availableWidth) => {
          // Transformers see only skill content, not Pi's header; failed transforms leave it intact.
          let transformed = markdown;
          for (const transformer of this.markdownTransformers) {
            try {
              const next = transformer(transformed, {
                messageType: "custom", isStreaming: false, availableWidth,
                ...(this.messageId === undefined ? {} : { messageId: this.messageId }),
                ...(this.timestamp === undefined ? {} : { timestamp: this.timestamp }),
              });
              if (typeof next === "string") transformed = next;
            } catch { /* Preserve the current Markdown and continue with the next transformer. */ }
          }
          return header + transformed;
        },
      }));
    } else {
      const expandKey = getKeybindings().getKeys("app.tools.expand")[0] ?? "";
      const line = piTheme().fg("customMessageLabel", "\x1b[1m[skill]\x1b[22m ")
        + piTheme().fg("customMessageText", this.skillBlock.name)
        + piTheme().fg("dim", ` (${expandKey} to expand)`);
      content.addChild(new Text(line, 0, 0));
    }

    this.addChild(new MouseRegion(content, event => {
      if (event.type !== "click" || event.button !== "left") return undefined;
      this.setExpanded(!this.#expanded);
      return { handled: true };
    }));
  }
}
