/**
 * Provenance: @earendil-works/pi-coding-agent 1.12.0 (MIT), commit 145f6b3a1f9239e82e587ad60a17290227ae1b55,
 * packages/coding-agent/src/modes/interactive/components/tool-execution.ts.
 * Modifications: Retain pinned shell/public renderers. Own image conversion; replace private APIs with
 * public/local equivalents. Use bare-A1 secondary-accent read ranges and concise collapse shortcut
 * hints. Restore enclosing default and built-in self-shell backgrounds after nested renderer resets.
 * Omit non-actionable image fallback rows when images are hidden or the terminal has no image
 * protocol. See docs/architecture/tool-image-presentation.md.
 * Deviations: current-tool-image-conversion-ownership, read-range-secondary-accent,
 * concise-tool-expand-shortcut-hint, default-shell-background-reset-scoping,
 * unsupported-image-fallback-omission, hidden-image-fallback-omission.
 */
import { stripVTControlCharacters } from "node:util";
import { Box, type Component, Container, MouseRegion, Spacer, Text, type TUI, type TuiMouseEvent } from "@earendil-works/pi-tui";
import { createReadToolDefinition, createBashToolDefinition, createEditToolDefinition, createWriteToolDefinition,
  createGrepToolDefinition, createFindToolDefinition, createLsToolDefinition, keyHint, keyText, type ToolDefinition,
  type ToolRenderers,
} from "@earendil-works/pi-coding-agent";
import { renderPiModalShortcutHints } from "../../theme.js";
import { isPiAccentProjectionEnabled, piTheme } from "../theme/theme.js";
import { ToolImagePresentation } from "../../tool-image-presentation.js";

type ToolRenderContext = Parameters<NonNullable<ToolDefinition["renderCall"]>>[2];
type ToolPresentationResult = Parameters<NonNullable<ToolDefinition["renderResult"]>>[0] & {
	isError: boolean;
	durationMs?: number;
};
type ToolRendererInput = ToolRenderers | ToolDefinition<any, any, any>;

function conciseExpandHint(): string {
	return renderPiModalShortcutHints([{ key: keyText("app.tools.expand"), action: "expand" }]);
}

function withConciseExpandHint(component: Component): Component {
	return new Proxy(component, { get(target, property) {
		if (property === "render") return (width: number) => {
			const theme = piTheme(), key = keyText("app.tools.expand"), concise = conciseExpandHint();
			const compact = theme.fg("dim", ` (${key} to expand)`);
			return target.render(width).map(row => row.replaceAll(keyHint("app.tools.expand", "to expand"), concise)
				.replaceAll(compact, `${theme.fg("dim", " (")}${concise}${theme.fg("dim", ")")}`));
		};
		const value: unknown = Reflect.get(target, property, target);
		return typeof value === "function" ? value.bind(target) : value;
	} });
}

function restoreToolBackground(text: string, background: string): string {
	return text.replace(/\u001b\[([0-9:;]*)m/gu, (ansi, parameters: string) => {
		const values = parameters.split(";");
		let restore = false;
		for (let index = 0; index < values.length; index++) {
			const token = values[index]!, code = Number(token.split(":", 1)[0] || "0");
			if (code === 0 || code === 49) restore = true;
			else if (code >= 40 && code <= 47 || code >= 100 && code <= 107) restore = false;
			else if (code === 38 || code === 48 || code === 58) {
				if (code === 48) restore = false;
				if (!token.includes(":")) {
					const mode = Number(values[index + 1]);
					index += mode === 2 ? 4 : mode === 5 ? 2 : 1;
				}
			}
		}
		return restore ? ansi + background : ansi;
	});
}

function enclosingToolBackground(
	theme: ReturnType<typeof piTheme>,
	role: "toolPendingBg" | "toolErrorBg" | "toolSuccessBg",
): (text: string) => string {
	const background = theme.bg(role, "\u0000").split("\u0000")[0]!;
	// Invariant: child defaults return to the enclosing shell, not the terminal canvas.
	return text => theme.bg(role, restoreToolBackground(text, background));
}

function restoreSelfShellBackground(row: string): string {
	if (!isPiAccentProjectionEnabled) return row;
	const background = /\u001b\[(?:4[0-7]|10[0-7]|48;(?:2;\d+;\d+;\d+|5;\d+))m/u.exec(row)?.[0];
	if (background === undefined || !(["toolPendingBg", "toolSuccessBg", "toolErrorBg"] as const)
		.some(role => piTheme().bg(role, "\u0000").startsWith(`${background}\u0000`))) return row;
	// Self-rendered edit previews bypass contentBox. Preserve their chosen surface, not the tool's
	// lifecycle-derived role, and leave the enclosing final close in place so it cannot leak.
	const close = row.lastIndexOf("\u001b[49m");
	return close < 0 ? restoreToolBackground(row, background)
		: restoreToolBackground(row.slice(0, close), background) + row.slice(close);
}

export function mergeBuiltInRenderers(definition: ToolRendererInput | undefined, builtIn: ToolRendererInput | undefined): ToolRenderers | undefined {
	if (definition === undefined) return builtIn;
	if (builtIn === undefined) return definition;
	const selected: ToolRenderers = definition;
	const fallback: ToolRenderers = builtIn;
	const merged: ToolRenderers = { ...selected };
	if (selected.renderCall === undefined && fallback.renderCall !== undefined) merged.renderCall = fallback.renderCall;
	if (selected.renderResult === undefined && fallback.renderResult !== undefined) merged.renderResult = fallback.renderResult;
	return merged;
}

const definitions = { read: createReadToolDefinition, bash: createBashToolDefinition, edit: createEditToolDefinition,
  write: createWriteToolDefinition, grep: createGrepToolDefinition, find: createFindToolDefinition, ls: createLsToolDefinition };

const FALLBACK_PREVIEW_LINES = 10;
const COLLAPSED_ARGS_CHARS = 100;
function formatToolCallWithArgs(title: string, args: unknown, expanded: boolean): string {
  const theme = piTheme();
  const header = theme.fg("toolTitle", theme.bold(title));
  if (args === null || args === undefined) return header;
  const entries = typeof args === "object" && !Array.isArray(args)
    ? Object.entries(args)
    : [["args", args] as const];
  if (entries.length === 0) return header;
  if (expanded) {
    const lines = entries.map(([key, value]) => {
      const text = typeof value === "string" ? value : JSON.stringify(value, null, 2) ?? String(value);
      return `  ${key}: ${text.replace(/\t/g, "   ").replace(/\r/g, "").split("\n").join("\n    ")}`;
    });
    return `${header}\n${theme.fg("muted", lines.join("\n"))}`;
  }
  const pairs = entries.map(([key, value]) => `${key}=${JSON.stringify(value) ?? String(value)}`).join(" ");
  const preview = pairs.length > COLLAPSED_ARGS_CHARS ? `${pairs.slice(0, COLLAPSED_ARGS_CHARS - 3)}...` : pairs;
  return `${header} ${theme.fg("muted", preview)}`;
}

export interface ToolExecutionOptions {
	showImages?: boolean;
	imageWidthCells?: number;
	outputPad?: number;
}

export class ToolExecutionComponent extends Container {
	private contentBox: Box;
	private contentText: Text;
	private selfRenderContainer: Container;
	private selfRenderHeight = 0;
<<<<<<< a1
	private callRendererComponent: Component | undefined;
	private resultRendererComponent: Component | undefined;
||||||| pi 1.10.0
	private callRendererComponent?: Component;
	private resultRendererComponent?: Component;
=======
	// Self-rendered output for the content lines it was built from, so an unchanged tool returns the same array.
	private selfLines?: { source: readonly string[]; lines: readonly string[] };
	private callRendererComponent?: Component;
	private resultRendererComponent?: Component;
>>>>>>> pi 1.12.0
	private rendererState: any = {};
	private imageComponents: Component[] = [];
	private readonly images: ToolImagePresentation;
	private disposed = false;
	private updatingDisplay = false;
	private imageSpacers: Spacer[] = [];
	private toolName: string;
	private toolCallId: string;
	private args: any;
	private expanded = false;
	private showImages: boolean;
	private imageWidthCells: number;
	private outputPad: number;
	private isPartial = true;
	private toolDefinition: ToolRenderers | undefined;
	private builtInToolDefinition: ToolDefinition<any, any> | undefined;
	private ui: TUI;
	private cwd: string;
	private executionStarted = false;
	private argsComplete = false;
	/** `updateArgs()` ran since the last display update; the next render applies it. */
	private argsPending = false;
	private result: ToolPresentationResult | undefined;
	private hideComponent = false;

	constructor(
		toolName: string,
		toolCallId: string,
		args: any,
		options: ToolExecutionOptions = {},
		toolDefinition: ToolRenderers | ToolDefinition<any, any, any> | undefined,
		ui: TUI,
		cwd: string,
	) {
		super();
		this.toolName = toolName;
		this.toolCallId = toolCallId;
		this.args = args;
		this.builtInToolDefinition = Object.hasOwn(definitions, toolName)
      ? definitions[toolName as keyof typeof definitions](cwd) : undefined;
		this.toolDefinition = mergeBuiltInRenderers(toolDefinition, this.builtInToolDefinition);
		this.showImages = options.showImages ?? true;
		this.imageWidthCells = options.imageWidthCells ?? 60;
		this.outputPad = options.outputPad ?? 1;
		this.ui = ui;
		this.cwd = cwd;
    this.images = new ToolImagePresentation(() => {
      if (this.disposed) return;
      this.updateDisplay();
      this.ui.requestRender();
    });

		this.addChild(new Spacer(1));

		this.contentBox = new Box(1, 1, enclosingToolBackground(piTheme(), "toolPendingBg"));
		this.contentText = new Text("", 1, 1, enclosingToolBackground(piTheme(), "toolPendingBg"));
		this.selfRenderContainer = new Container();

		if (this.toolDefinition !== undefined) {
			this.addChild(this.getRenderShell() === "self" ? this.selfRenderContainer : this.contentBox);
		} else {
			this.addChild(this.createResultRegion(this.contentText));
		}

		this.updateDisplay();
	}

	private getRenderShell(): "default" | "self" {
		return this.toolDefinition?.renderShell ?? "default";
	}

	private getRenderContext(lastComponent: Component | undefined): ToolRenderContext {
		return {
			args: this.args,
			toolCallId: this.toolCallId,
			invalidate: () => {
        if (this.disposed || this.updatingDisplay) return;
				this.invalidate();
				this.ui.requestRender();
			},
			lastComponent,
			state: this.rendererState,
			cwd: this.cwd,
			executionStarted: this.executionStarted,
			argsComplete: this.argsComplete,
			isPartial: this.isPartial,
			expanded: this.expanded,
			showImages: this.showImages,
			isError: this.result?.isError ?? false,
			durationMs: this.isPartial ? undefined : this.result?.durationMs,
			outputPad: this.outputPad,
			keyText,
			keyHint,
		};
	}

	private createCallFallback(): Component {
		return new Text(formatToolCallWithArgs(this.toolName, this.args, this.expanded), 0, 0);
	}

	private createResultFallback(): Component | undefined {
    const theme = piTheme();
		const output = this.getTextOutput();
		if (!output) return undefined;

		const lines = output.split("\n");
		const displayLines = this.expanded ? lines : lines.slice(0, FALLBACK_PREVIEW_LINES);
		const remaining = lines.length - displayLines.length;
		let text = displayLines.map((line) => theme.fg("toolOutput", line)).join("\n");
		if (remaining > 0) {
			text += `${theme.fg("muted", `\n... (${remaining} more lines,`)} ${conciseExpandHint()}${theme.fg("muted", ")")}`;
		}
		return new Text(text, 0, 0);
	}

	private createResultRegion(component: Component): MouseRegion {
		return new MouseRegion(component, (event) => {
			if (!this.result || event.type !== "click" || event.button !== "left") return undefined;
			this.setExpanded(!this.expanded);
			return { handled: true };
		});
	}

	/**
	 * Show new partial arguments. Applied at the next render, so a call streaming many argument deltas between two
	 * frames runs its renderer once per frame, not once per delta (#9265).
	 */
	updateArgs(args: any): void {
		this.args = args;
		this.argsPending = true;
		this.ui.requestRender();
	}

	markExecutionStarted(): void {
		this.executionStarted = true;
		this.updateDisplay();
		this.ui.requestRender();
	}

	setArgsComplete(): void {
		this.argsComplete = true;
		this.updateDisplay();
		this.ui.requestRender();
	}

	updateResult(
		result: ToolPresentationResult,
		isPartial = false,
	): void {
		this.result = result;
		this.isPartial = isPartial;
		this.updateDisplay();
	}

  dispose(): void {
    this.disposed = true;
    this.images.dispose();
    this.result = undefined;
    this.callRendererComponent = undefined;
    this.resultRendererComponent = undefined;
    this.rendererState = {};
    this.imageComponents = [];
    this.imageSpacers = [];
    this.clear();
  }

	setExpanded(expanded: boolean): void {
		this.expanded = expanded;
		this.updateDisplay();
	}

	setOutputPad(outputPad: number): void {
		this.outputPad = outputPad;
		this.updateDisplay();
	}

	setShowImages(show: boolean): void {
		this.showImages = show;
		this.updateDisplay();
	}

	setImageWidthCells(width: number): void {
		this.imageWidthCells = Math.max(1, Math.floor(width));
		this.updateDisplay();
	}

	override invalidate(): void {
		super.invalidate();
		this.updateDisplay();
	}

	override render(width: number): readonly string[] {
		if (this.argsPending) this.updateDisplay();
		if (this.hideComponent) {
			this.selfLines = undefined;
			return [];
		}

		if (this.toolDefinition !== undefined && this.getRenderShell() === "self") {
			const contentLines = this.selfRenderContainer.render(width).map(restoreSelfShellBackground);
			this.selfRenderHeight = contentLines.length;
			if (contentLines.length === 0 && this.imageComponents.length === 0) {
				this.selfLines = undefined;
				return [];
			}
			if (this.imageComponents.length === 0 && this.selfLines?.source === contentLines) return this.selfLines.lines;

			const lines: string[] = [];
			if (contentLines.length > 0) {
				lines.push("");
				// Append in a loop: spreading hundreds of thousands of wrapped lines exceeds V8's argument limit.
				for (const line of contentLines) lines.push(line);
			}
			for (let i = 0; i < this.imageComponents.length; i++) {
				const spacer = this.imageSpacers[i];
				if (spacer) {
					lines.push(...spacer.render(width));
				}
				const imageComponent = this.imageComponents[i];
				if (imageComponent) {
					lines.push(...imageComponent.render(width));
				}
			}
			// Image lines depend on the image components, not on contentLines, so they are not kept.
			this.selfLines = this.imageComponents.length === 0 ? { source: contentLines, lines } : undefined;
			return lines;
		}

		return super.render(width);
	}

	override handleMouse(event: TuiMouseEvent): ReturnType<Container["handleMouse"]> {
		if (this.toolDefinition === undefined || this.getRenderShell() !== "self") return super.handleMouse(event);
		if (event.y <= 0 || event.y > this.selfRenderHeight) return undefined;
		return this.selfRenderContainer.handleMouse({
			...event,
			y: event.y - 1,
			height: this.selfRenderHeight,
		});
	}

	private updateDisplay(): void {
    if (this.disposed || this.updatingDisplay) return;
    this.updatingDisplay = true;
    try { this.composeDisplay(); } finally { this.updatingDisplay = false; }
  }

  private callTheme(theme: ReturnType<typeof piTheme>, renderer: ToolRenderers["renderCall"]): ReturnType<typeof piTheme> {
    if (this.toolName !== "read" || renderer !== this.builtInToolDefinition?.renderCall || !isPiAccentProjectionEnabled) return theme;
    return new Proxy(theme, { get(target, property) {
      if (property === "fg") return (...args: Parameters<typeof target.fg>) => target.fg(args[0] === "warning" ? "mdHeading" : args[0], args[1]);
      const value: unknown = Reflect.get(target, property, target);
      return typeof value === "function" ? value.bind(target) : value;
    } });
  }

  private appendRenderer(container: Pick<Container, "addChild">, field: "callRendererComponent" | "resultRendererComponent",
    render: ((context: ToolRenderContext) => Component) | undefined, fallback: () => Component | undefined, builtIn: boolean): boolean {
    if (render) {
      try {
        const component = render(this.getRenderContext(this[field]));
        this[field] = component;
        container.addChild(this.createResultRegion(builtIn ? withConciseExpandHint(component) : component));
        return true;
      } catch { this[field] = undefined; }
    }
    const component = fallback();
    if (component) container.addChild(this.createResultRegion(component));
    return component !== undefined;
  }

  private composeDisplay(): void {
    const theme = piTheme();
    this.argsPending = false;
		const bgFn = enclosingToolBackground(theme, this.isPartial ? "toolPendingBg"
      : this.result?.isError ? "toolErrorBg" : "toolSuccessBg");

		let hasContent = false;
		this.hideComponent = false;
		if (this.toolDefinition !== undefined) {
			const renderContainer = this.getRenderShell() === "self" ? this.selfRenderContainer : this.contentBox;
			if (renderContainer instanceof Box) {
				renderContainer.setBgFn(bgFn);
				renderContainer.setPaddingX(this.outputPad);
			}
			renderContainer.clear();

      const call = this.toolDefinition?.renderCall;
      hasContent = this.appendRenderer(renderContainer, "callRendererComponent",
        call ? context => call(this.args, this.callTheme(theme, call), context) : undefined,
        () => this.createCallFallback(), call === this.builtInToolDefinition?.renderCall);
      const result = this.result;
      if (result) {
        const render = this.toolDefinition?.renderResult;
        hasContent = this.appendRenderer(renderContainer, "resultRendererComponent",
          render ? context => render({ content: result.content, details: result.details },
            { expanded: this.expanded, isPartial: this.isPartial }, theme, context) : undefined,
          () => this.createResultFallback(), render === this.builtInToolDefinition?.renderResult) || hasContent;
      }
		} else {
			this.contentText.setCustomBgFn(bgFn);
			this.contentText.setPaddingX(this.outputPad);
			this.contentText.setText(this.formatToolExecution());
			hasContent = true;
		}

    for (const child of [...this.imageComponents, ...this.imageSpacers]) this.removeChild(child);
    this.imageComponents = [];
    this.imageSpacers = [];

    this.images.update(this.result?.content ?? [], this.showImages);
    for (const imageComponent of this.images.components(this.imageWidthCells)) {
      const spacer = new Spacer(1);
      this.addChild(spacer);
      this.imageSpacers.push(spacer);
      this.imageComponents.push(imageComponent);
      this.addChild(imageComponent);
    }

		if (this.toolDefinition !== undefined && !hasContent && this.imageComponents.length === 0) {
			this.hideComponent = true;
		}
	}

	private getTextOutput(): string {
    if (!this.result) return "";
    return this.result.content.filter(part => part.type === "text").map(part =>
      stripVTControlCharacters(part.text ?? "").replace(/[\u0000-\u0008\u000b-\u001f\ufff9-\ufffb]/gu, "")).join("\n");
	}

	private formatToolExecution(): string {
    const theme = piTheme();
		let text = theme.fg("toolTitle", theme.bold(this.toolName));
		const content = JSON.stringify(this.args, null, 2);
		if (content) text += `\n\n${content}`;
		const output = this.getTextOutput();
		if (output) text += `\n${output}`;
		return text;
	}
}
