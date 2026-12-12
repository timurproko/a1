/**
 * Provenance: @earendil-works/pi-coding-agent 1.10.0 (MIT), commit 23b38e60d3506a7fefc2b31db65e680f4d7a8350,
 * packages/coding-agent/src/core/keybindings.ts.
 * Modifications: Mechanical source port with Node import prefixes, public package-root agent-directory
 * resolution, and an opt-in bare-A1 input profile including Ctrl+L level cycling, Ctrl+M model cycling
 * with ordinary Enter preserved, Ctrl+P Launcher, command-only model selection, Tab tree-filter
 * cycling, tree-local navigation aliases, cross-platform Alt+Up queued-message restoration, and an
 * implicit Ctrl+C selection-cancel alias omitted from shortcut labels.
 * Deviations: keybindings-public-config-boundary, owned-level-cycle-shortcut, owned-apps-shortcuts,
 * owned-input-keybinding-aliases, owned-session-tree-dialog, owned-dialog-ctrl-c-cancel.
 */
import {
	type Keybinding,
	type KeybindingDefinitions,
	type KeybindingsConfig,
	type KeyId,
	Key,
	matchesKey,
	TUI_KEYBINDINGS,
	KeybindingsManager as TuiKeybindingsManager,
} from "@earendil-works/pi-tui";
<<<<<<< a1
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { getAgentDir } from "@earendil-works/pi-coding-agent";

export interface AppKeybindings {
	"owned.apps.open": true;
	"app.interrupt": true;
	"app.clear": true;
	"app.exit": true;
	"app.suspend": true;
	"app.thinking.cycle": true;
	"app.thinking.save": true;
	"app.model.cycleForward": true;
	"app.model.cycleBackward": true;
	"app.model.select": true;
	"app.tools.expand": true;
	"app.thinking.toggle": true;
	"app.session.toggleNamedFilter": true;
	"app.editor.external": true;
	"app.message.copy": true;
	"app.message.followUp": true;
	"app.message.dequeue": true;
	"app.clipboard.pasteImage": true;
	"app.session.new": true;
	"app.session.tree": true;
	"app.session.fork": true;
	"app.session.resume": true;
	"app.tree.foldOrUp": true;
	"app.tree.unfoldOrDown": true;
	"app.tree.editLabel": true;
	"app.tree.toggleLabelTimestamp": true;
	"app.session.togglePath": true;
	"app.session.toggleSort": true;
	"app.session.rename": true;
	"app.session.delete": true;
	"app.session.deleteNoninvasive": true;
	"app.models.save": true;
	"app.models.enableAll": true;
	"app.models.clearAll": true;
	"app.models.toggleProvider": true;
	"app.models.reorderUp": true;
	"app.models.reorderDown": true;
	"app.tree.filter.default": true;
	"app.tree.filter.noTools": true;
	"app.tree.filter.userOnly": true;
	"app.tree.filter.labeledOnly": true;
	"app.tree.filter.all": true;
	"app.tree.filter.cycleForward": true;
	"app.tree.filter.cycleBackward": true;
	"owned.editor.selectAll": true;
	"owned.editor.cut": true;
	"owned.editor.paste": true;
	"owned.editor.redo": true;
	"owned.editor.extendLeft": true;
	"owned.editor.extendRight": true;
	"owned.tree.collapse": true;
	"owned.tree.expand": true;
	"owned.tree.first": true;
	"owned.tree.last": true;
}

export type AppKeybinding = keyof AppKeybindings;
||||||| pi 1.5.2
import { existsSync, readFileSync } from "fs";
import { join } from "path";
import { Compile } from "typebox/compile";
import { getAgentDir } from "../config.ts";
import { stripBom } from "../utils/text.ts";
import { KeybindingValueSchema } from "./key-id-schema.ts";
=======
import { existsSync, readFileSync } from "fs";
import { join } from "path";
import { Compile } from "typebox/compile";
import { getAgentDir } from "../config.ts";
import { stripBom } from "../utils/text.ts";
import { isWSL } from "../utils/wsl.ts";
import { KeybindingValueSchema } from "./key-id-schema.ts";
>>>>>>> pi 1.10.0

export function useWindowsKeybindings(
	platform: NodeJS.Platform = process.platform,
	env: NodeJS.ProcessEnv = process.env,
): boolean {
	return platform === "win32" || isWSL(platform, env);
}

declare module "@earendil-works/pi-tui" {
	interface Keybindings extends AppKeybindings {}
}

const windowsKeybindings = useWindowsKeybindings();

export const KEYBINDINGS = {
	...TUI_KEYBINDINGS,
	"tui.editor.undo": {
		...TUI_KEYBINDINGS["tui.editor.undo"],
		defaultKeys: process.platform === "win32" ? "ctrl+z" : windowsKeybindings ? "alt+z" : "ctrl+-",
	},
	"tui.altScreen.previousPrompt": {
		...TUI_KEYBINDINGS["tui.altScreen.previousPrompt"],
		defaultKeys: windowsKeybindings ? "ctrl+up" : ["ctrl+shift+up", "ctrl+up"],
	},
	"tui.altScreen.nextPrompt": {
		...TUI_KEYBINDINGS["tui.altScreen.nextPrompt"],
		defaultKeys: windowsKeybindings ? "ctrl+down" : ["ctrl+shift+down", "ctrl+down"],
	},
	"tui.altScreen.search": {
		...TUI_KEYBINDINGS["tui.altScreen.search"],
		defaultKeys: windowsKeybindings ? "ctrl+f" : "ctrl+shift+f",
	},
	"app.interrupt": { defaultKeys: "escape", description: "Cancel or abort" },
	"app.clear": { defaultKeys: "ctrl+c", description: "Clear editor" },
	"app.exit": { defaultKeys: "ctrl+d", description: "Exit when editor is empty" },
	"app.suspend": {
		defaultKeys: process.platform === "win32" ? [] : "ctrl+z",
		description: "Suspend to background",
	},
	"app.thinking.cycle": {
		defaultKeys: "shift+tab",
		description: "Cycle thinking level",
	},
	"app.thinking.save": {
		defaultKeys: "ctrl+s",
		description: "Save thinking level",
	},
	"app.model.cycleForward": {
		defaultKeys: "ctrl+p",
		description: "Cycle to next model",
	},
	"app.model.cycleBackward": {
		defaultKeys: windowsKeybindings ? "alt+p" : "shift+ctrl+p",
		description: "Cycle to previous model",
	},
	"app.model.select": { defaultKeys: "ctrl+l", description: "Open model selector" },
	"app.tools.expand": { defaultKeys: "ctrl+o", description: "Toggle tool output" },
	"app.thinking.toggle": {
		defaultKeys: "ctrl+t",
		description: "Toggle thinking blocks",
	},
	"app.session.toggleNamedFilter": {
		defaultKeys: "ctrl+n",
		description: "Toggle named session filter",
	},
	"app.editor.external": {
		defaultKeys: "ctrl+g",
		description: "Open external editor",
	},
	"app.message.copy": {
		defaultKeys: "ctrl+x",
		description: "Copy selection or last assistant message",
	},
	"app.message.followUp": {
		defaultKeys: windowsKeybindings ? "ctrl+q" : "alt+enter",
		description: "Queue follow-up message",
	},
	"app.message.dequeue": {
		defaultKeys: windowsKeybindings ? "alt+q" : "alt+up",
		description: "Restore queued messages",
	},
	"app.clipboard.pasteImage": {
		defaultKeys: windowsKeybindings ? ["alt+v", "ctrl+v"] : "ctrl+v",
		description: "Paste files on macOS, images, or text from clipboard",
	},
	"app.session.new": { defaultKeys: [], description: "Start a new session" },
	"app.session.tree": { defaultKeys: [], description: "Open session tree" },
	"app.session.fork": { defaultKeys: [], description: "Fork current session" },
	"app.session.resume": { defaultKeys: [], description: "Resume a session" },
	"app.tree.foldOrUp": {
		defaultKeys: process.platform === "darwin" ? ["alt+left", "ctrl+left"] : ["ctrl+left", "alt+left"],
		description: "Fold tree branch or move up",
	},
	"app.tree.unfoldOrDown": {
		defaultKeys: process.platform === "darwin" ? ["alt+right", "ctrl+right"] : ["ctrl+right", "alt+right"],
		description: "Unfold tree branch or move down",
	},
	"app.tree.editLabel": {
		defaultKeys: "shift+l",
		description: "Edit tree label",
	},
	"app.tree.toggleLabelTimestamp": {
		defaultKeys: "shift+t",
		description: "Toggle tree label timestamps",
	},
	"app.session.togglePath": {
		defaultKeys: "ctrl+p",
		description: "Toggle session path display",
	},
	"app.session.toggleSort": {
		defaultKeys: "ctrl+s",
		description: "Toggle session sort mode",
	},
	"app.session.rename": {
		defaultKeys: "ctrl+r",
		description: "Rename session",
	},
	"app.session.delete": {
		defaultKeys: "ctrl+d",
		description: "Delete session",
	},
	"app.session.deleteNoninvasive": {
		defaultKeys: "ctrl+backspace",
		description: "Delete session when query is empty",
	},
	"app.models.save": {
		defaultKeys: "ctrl+s",
		description: "Save model selection",
	},
	"app.models.enableAll": {
		defaultKeys: "ctrl+a",
		description: "Enable all models",
	},
	"app.models.clearAll": {
		defaultKeys: "ctrl+x",
		description: "Clear all models",
	},
	"app.models.toggleProvider": {
		defaultKeys: "ctrl+p",
		description: "Toggle all models for provider",
	},
	"app.models.reorderUp": {
		defaultKeys: "alt+up",
		description: "Move model up in order",
	},
	"app.models.reorderDown": {
		defaultKeys: "alt+down",
		description: "Move model down in order",
	},
	"app.tree.filter.default": {
		defaultKeys: "ctrl+d",
		description: "Tree filter: default view",
	},
	"app.tree.filter.noTools": {
		defaultKeys: "ctrl+t",
		description: "Tree filter: hide tool results",
	},
	"app.tree.filter.userOnly": {
		defaultKeys: "ctrl+u",
		description: "Tree filter: user messages only",
	},
	"app.tree.filter.labeledOnly": {
		defaultKeys: "ctrl+l",
		description: "Tree filter: labeled entries only",
	},
	"app.tree.filter.all": {
		defaultKeys: "ctrl+a",
		description: "Tree filter: show all entries",
	},
	"app.tree.filter.cycleForward": {
		defaultKeys: "ctrl+o",
		description: "Tree filter: cycle forward",
	},
	"app.tree.filter.cycleBackward": {
		defaultKeys: "shift+ctrl+o",
		description: "Tree filter: cycle backward",
	},
} as const satisfies KeybindingDefinitions;

/** Pi actions with bare-A1 aliases; the comparison profile keeps KEYBINDINGS unchanged. */
const OWNED_INPUT_KEYBINDINGS = {
	...KEYBINDINGS,
	"tui.altScreen.previousPrompt": { ...KEYBINDINGS["tui.altScreen.previousPrompt"], defaultKeys: "ctrl+shift+up" },
	"tui.altScreen.nextPrompt": { ...KEYBINDINGS["tui.altScreen.nextPrompt"], defaultKeys: "ctrl+shift+down" },
	"app.thinking.cycle": { ...KEYBINDINGS["app.thinking.cycle"], defaultKeys: "ctrl+l" },
	"app.model.select": { ...KEYBINDINGS["app.model.select"], defaultKeys: [] },
	"app.model.cycleForward": { ...KEYBINDINGS["app.model.cycleForward"], defaultKeys: "ctrl+m" },
	"owned.apps.open": { defaultKeys: "ctrl+p", description: "Open Launcher" },
	"app.message.dequeue": { ...KEYBINDINGS["app.message.dequeue"], defaultKeys: "alt+up" },
	"app.tree.filter.cycleForward": { ...KEYBINDINGS["app.tree.filter.cycleForward"], defaultKeys: "tab" },
	"tui.editor.deleteWordBackward": {
		...KEYBINDINGS["tui.editor.deleteWordBackward"],
		defaultKeys: [...KEYBINDINGS["tui.editor.deleteWordBackward"].defaultKeys, "ctrl+backspace"],
	},
	"tui.editor.deleteWordForward": {
		...KEYBINDINGS["tui.editor.deleteWordForward"],
		defaultKeys: [...KEYBINDINGS["tui.editor.deleteWordForward"].defaultKeys, "ctrl+delete"],
	},
	"tui.editor.undo": {
		...KEYBINDINGS["tui.editor.undo"],
		defaultKeys: [KEYBINDINGS["tui.editor.undo"].defaultKeys, "ctrl+z"],
	},
	// Ctrl+Z edits the prompt in bare A1 instead of suspending the process.
	"app.suspend": { ...KEYBINDINGS["app.suspend"], defaultKeys: [] },
	// Owned prompt-selection actions remain declarative and take priority.
	"owned.editor.selectAll": { defaultKeys: "ctrl+a", description: "Select all prompt text" },
	"owned.editor.cut": { defaultKeys: "ctrl+x", description: "Cut selected prompt text" },
	"owned.editor.paste": { defaultKeys: "ctrl+v", description: "Paste clipboard text" },
	"owned.editor.redo": { defaultKeys: "ctrl+y", description: "Redo prompt edit" },
	"owned.editor.extendLeft": { defaultKeys: "shift+left", description: "Extend prompt selection left" },
	"owned.editor.extendRight": { defaultKeys: "shift+right", description: "Extend prompt selection right" },
	"owned.tree.collapse": { defaultKeys: "left", description: "Collapse selected tree branch" },
	"owned.tree.expand": { defaultKeys: "right", description: "Expand selected tree branch" },
	"owned.tree.first": { defaultKeys: "home", description: "Select first tree entry" },
	"owned.tree.last": { defaultKeys: "end", description: "Select last tree entry" },
} as const satisfies KeybindingDefinitions;

const KEYBINDING_NAME_MIGRATIONS = {
	cursorUp: "tui.editor.cursorUp",
	cursorDown: "tui.editor.cursorDown",
	cursorLeft: "tui.editor.cursorLeft",
	cursorRight: "tui.editor.cursorRight",
	cursorWordLeft: "tui.editor.cursorWordLeft",
	cursorWordRight: "tui.editor.cursorWordRight",
	cursorLineStart: "tui.editor.cursorLineStart",
	cursorLineEnd: "tui.editor.cursorLineEnd",
	jumpForward: "tui.editor.jumpForward",
	jumpBackward: "tui.editor.jumpBackward",
	pageUp: "tui.editor.pageUp",
	pageDown: "tui.editor.pageDown",
	deleteCharBackward: "tui.editor.deleteCharBackward",
	deleteCharForward: "tui.editor.deleteCharForward",
	deleteWordBackward: "tui.editor.deleteWordBackward",
	deleteWordForward: "tui.editor.deleteWordForward",
	deleteToLineStart: "tui.editor.deleteToLineStart",
	deleteToLineEnd: "tui.editor.deleteToLineEnd",
	yank: "tui.editor.yank",
	yankPop: "tui.editor.yankPop",
	undo: "tui.editor.undo",
	newLine: "tui.input.newLine",
	submit: "tui.input.submit",
	tab: "tui.input.tab",
	copy: "tui.input.copy",
	selectUp: "tui.select.up",
	selectDown: "tui.select.down",
	selectPageUp: "tui.select.pageUp",
	selectPageDown: "tui.select.pageDown",
	selectConfirm: "tui.select.confirm",
	selectCancel: "tui.select.cancel",
	interrupt: "app.interrupt",
	clear: "app.clear",
	exit: "app.exit",
	suspend: "app.suspend",
	cycleThinkingLevel: "app.thinking.cycle",
	cycleModelForward: "app.model.cycleForward",
	cycleModelBackward: "app.model.cycleBackward",
	selectModel: "app.model.select",
	expandTools: "app.tools.expand",
	toggleThinking: "app.thinking.toggle",
	toggleSessionNamedFilter: "app.session.toggleNamedFilter",
	externalEditor: "app.editor.external",
	followUp: "app.message.followUp",
	dequeue: "app.message.dequeue",
	pasteImage: "app.clipboard.pasteImage",
	newSession: "app.session.new",
	tree: "app.session.tree",
	fork: "app.session.fork",
	resume: "app.session.resume",
	treeFoldOrUp: "app.tree.foldOrUp",
	treeUnfoldOrDown: "app.tree.unfoldOrDown",
	treeEditLabel: "app.tree.editLabel",
	treeToggleLabelTimestamp: "app.tree.toggleLabelTimestamp",
	toggleSessionPath: "app.session.togglePath",
	toggleSessionSort: "app.session.toggleSort",
	renameSession: "app.session.rename",
	deleteSession: "app.session.delete",
	deleteSessionNoninvasive: "app.session.deleteNoninvasive",
} as const satisfies Record<string, Keybinding>;

function isLegacyKeybindingName(key: string): key is keyof typeof KEYBINDING_NAME_MIGRATIONS {
	return key in KEYBINDING_NAME_MIGRATIONS;
}

const KEYBINDING_MODIFIERS = ["ctrl", "shift", "alt", "super"] as const;
const BASE_KEY_PATTERN = `(?:[a-z0-9]|${Object.values(Key)
	.flatMap((value) => (typeof value === "string" ? [value.replace(/[\\^$.*+?()[\]{}|]/g, "\\$&")] : []))
	.join("|")})`;
const DUPLICATE_MODIFIER_PATTERN = KEYBINDING_MODIFIERS
	.map((modifier) => `${modifier}\\+.*${modifier}\\+`)
	.join("|");
const KEY_ID_PATTERN = new RegExp(
	`^(?!.*(?:${DUPLICATE_MODIFIER_PATTERN}))(?:(?:${KEYBINDING_MODIFIERS.join("|")})\\+){0,4}${BASE_KEY_PATTERN}$`,
);

function isKeyId(value: unknown): value is KeyId {
	return typeof value === "string" && KEY_ID_PATTERN.test(value);
}

function toKeybindingsConfig(value: Record<string, unknown>): KeybindingsConfig {
	const config: KeybindingsConfig = {};
	for (const [key, binding] of Object.entries(value)) {
		if (key === "$schema") continue;
		if (isKeyId(binding)) {
			config[key] = binding;
			continue;
		}
		if (Array.isArray(binding) && binding.every(isKeyId)) {
			config[key] = binding;
		}
	}
	return config;
}

export function migrateKeybindingsConfig(rawConfig: Record<string, unknown>): {
	config: Record<string, unknown>;
	migrated: boolean;
} {
	const config: Record<string, unknown> = {};
	let migrated = false;

	for (const [key, value] of Object.entries(rawConfig)) {
		const nextKey = isLegacyKeybindingName(key) ? KEYBINDING_NAME_MIGRATIONS[key] : key;
		if (nextKey !== key) {
			migrated = true;
		}
		if (key !== nextKey && Object.hasOwn(rawConfig, nextKey)) {
			migrated = true;
			continue;
		}
		config[nextKey] = value;
	}

	return { config: orderKeybindingsConfig(config), migrated };
}

function orderKeybindingsConfig(config: Record<string, unknown>): Record<string, unknown> {
	const ordered: Record<string, unknown> = {};
	for (const keybinding of Object.keys(KEYBINDINGS)) {
		if (Object.hasOwn(config, keybinding)) {
			ordered[keybinding] = config[keybinding];
		}
	}

	const extras = Object.keys(config)
		.filter((key) => !Object.hasOwn(ordered, key))
		.sort();
	for (const key of extras) {
		ordered[key] = config[key];
	}

	return ordered;
}

<<<<<<< a1
// Rationale: upstream strips the BOM through a private util the package does not export; the one-line helper lives here.
function stripBom(content: string): string {
	return content.startsWith("\uFEFF") ? content.slice(1) : content;
}

function loadRawConfig(path: string): Record<string, unknown> | undefined {
	if (!existsSync(path)) return undefined;
||||||| pi 1.5.2
function loadRawConfig(path: string): Record<string, unknown> | undefined {
	if (!existsSync(path)) return undefined;
=======
interface RawConfigLoadResult {
	config?: Record<string, unknown>;
	error?: string;
}

function loadRawConfig(path: string): RawConfigLoadResult {
	if (!existsSync(path)) return {};
>>>>>>> pi 1.10.0
	try {
		const parsed = JSON.parse(stripBom(readFileSync(path, "utf-8"))) as unknown;
		if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
			return { error: "expected a JSON object" };
		}
		return { config: parsed as Record<string, unknown> };
	} catch (error) {
		return { error: error instanceof Error ? error.message : String(error) };
	}
}

export class KeybindingsManager extends TuiKeybindingsManager {
	private configPath: string | undefined;
	private loadError: string | undefined;

<<<<<<< a1
	constructor(
		userBindings: KeybindingsConfig = {},
		configPath?: string,
		definitions: KeybindingDefinitions = KEYBINDINGS,
	) {
		super(definitions, userBindings);
||||||| pi 1.5.2
	constructor(userBindings: KeybindingsConfig = {}, configPath?: string) {
		super(KEYBINDINGS, userBindings);
=======
	constructor(userBindings: KeybindingsConfig = {}, configPath?: string, loadError?: string) {
		super(KEYBINDINGS, userBindings);
>>>>>>> pi 1.10.0
		this.configPath = configPath;
		this.loadError = loadError;
	}

	static create(agentDir: string = getAgentDir()): KeybindingsManager {
		return KeybindingsManager.createWithDefinitions(agentDir, KEYBINDINGS);
	}

	static fromOwnedBindings(bindings: KeybindingsConfig = {}): KeybindingsManager {
		return new KeybindingsManager(bindings, undefined, OWNED_INPUT_KEYBINDINGS);
	}

	static createForOwnedInput(agentDir: string = getAgentDir()): KeybindingsManager {
		return KeybindingsManager.createWithDefinitions(agentDir, OWNED_INPUT_KEYBINDINGS);
	}

	// Protocol: Ctrl+C is a conventional dialog escape hatch, not advertised keybinding chrome.
	override matches(data: string, keybinding: Keybinding): boolean {
		// Compatibility: legacy Ctrl+M is indistinguishable from Enter; never steal ordinary submission.
		if (data === "\r" && this.getKeys(keybinding).includes("ctrl+m")) {
			return this.getKeys(keybinding).some(key => key !== "ctrl+m" && matchesKey(data, key));
		}
		return keybinding === "tui.select.cancel" && matchesKey(data, "ctrl+c")
			|| super.matches(data, keybinding);
	}

	override getKeys(keybinding: Keybinding): KeyId[] {
		const keys = super.getKeys(keybinding);
		return keybinding === "tui.select.cancel" ? keys.filter(key => key !== "ctrl+c") : keys;
	}

	private static createWithDefinitions(agentDir: string, definitions: KeybindingDefinitions): KeybindingsManager {
		const configPath = join(agentDir, "keybindings.json");
<<<<<<< a1
		const userBindings = KeybindingsManager.loadFromFile(configPath);
		return new KeybindingsManager(userBindings, configPath, definitions);
||||||| pi 1.5.2
		const userBindings = KeybindingsManager.loadFromFile(configPath);
		return new KeybindingsManager(userBindings, configPath);
=======
		const { bindings, error } = KeybindingsManager.loadFromFile(configPath);
		return new KeybindingsManager(bindings, configPath, error);
>>>>>>> pi 1.10.0
	}

	reload(): void {
		if (!this.configPath) return;
		const { bindings, error } = KeybindingsManager.loadFromFile(this.configPath);
		this.loadError = error;
		this.setUserBindings(bindings);
	}

	/** Warning for a keybindings file that could not be used, or undefined when it loaded or does not exist. */
	getLoadError(): string | undefined {
		return this.loadError;
	}

	getEffectiveConfig(): KeybindingsConfig {
		return this.getResolvedBindings();
	}

	private static loadFromFile(path: string): { bindings: KeybindingsConfig; error?: string } {
		const { config, error } = loadRawConfig(path);
		if (error) return { bindings: {}, error: `Invalid keybindings file ${path}: ${error}` };
		if (!config) return { bindings: {} };
		return { bindings: toKeybindingsConfig(migrateKeybindingsConfig(config).config) };
	}
}

export type { Keybinding, KeyId, KeybindingsConfig };
