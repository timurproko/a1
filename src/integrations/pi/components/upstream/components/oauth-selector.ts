/**
 * Provenance: @earendil-works/pi-coding-agent 1.12.0 (MIT), commit 145f6b3a1f9239e82e587ad60a17290227ae1b55,
 * packages/coding-agent/src/modes/interactive/components/oauth-selector.ts.
 * Modifications: Adapt the provider controller to injected neutral options, shared framing, live
 * roles, Title Case and circular navigation. Configured status uses a muted dot, success-green
 * configured text and trailing checkmark without method/source qualifiers. Omit decorative
 * preferred-partner badges while retaining filtering, paging, actions and comparison presentation.
 * Deviations: owned-dialog-independent-mouse, standard-sign-in-dialog-styling.
 */
<<<<<<< a1
import { Container, fuzzyFilter, getKeybindings, getSelectPageIndex, Input, Spacer, Text, TruncatedText } from "@earendil-works/pi-tui";
import { wrapChoiceIndex } from "../../../../../contracts/presentation/index.js";
import type { OwnedUiShellAuthProviderOption as Provider } from "../../../../../contracts/owned-ui/index.js";
import { DynamicBorder } from "../../../startup-public.js";
import { PiDialogChoice, paintPiDialogText } from "../../dialog-choice.js";
import { addPiModalHeader, addPiModalSearchInput, adoptPiModalFrame } from "../../modal-frame.js";
import { DIALOG_CLOSE_SHORTCUT_HINT, paintPiBorder, piTheme, renderPiModalShortcutHints } from "../../theme.js";
||||||| pi 1.10.0
import type { ApiKeyAuth, AuthCheck, OAuthAuth } from "@earendil-works/pi-ai";
import {
	Container,
	type Focusable,
	fuzzyFilter,
	getKeybindings,
	getSelectPageIndex,
	Input,
	Spacer,
	TruncatedText,
	type TUI,
} from "@earendil-works/pi-tui";
import { isPreferredProvider } from "../../../core/preferred-providers.ts";
import { theme } from "../theme/theme.ts";
import { DynamicBorder } from "./dynamic-border.ts";
import { getProviderBrandStyle, type ProviderBrandStyle, startBrandAnimation } from "./provider-brand.ts";

/**
 * Auth state of a login option: auth that works, or a stored credential that does not resolve to a key,
 * for example a failing `!command`.
 */
export type AuthSelectorStatus =
	| { kind: "configured"; type: AuthCheck["type"]; source?: string }
	| { kind: "unresolved" };

export type AuthSelectorProvider = {
	id: string;
	name: string;
	authType: "oauth" | "api_key";
	method?: ApiKeyAuth | OAuthAuth;
	/** Unset when nothing is configured. */
	status?: AuthSelectorStatus;
	/**
	 * Whether the provider's OAuth sign-in is backed by a subscription. `false` labels it as an account;
	 * unset keeps the "subscription" label.
	 */
	subscription?: boolean;
};

export function formatAuthSelectorProviderType(
	authType: AuthSelectorProvider["authType"],
	subscription?: boolean,
): string {
	if (authType === "api_key") return "API key";
	return subscription === false ? "account" : "subscription";
}

/** Themed suffix describing whether and how a login option is configured, for example " ✓ configured". */
export function formatAuthSelectorProviderStatus(provider: AuthSelectorProvider): string {
	const { status } = provider;
	if (!status) return theme.fg("muted", " • not configured");
	if (status.kind === "unresolved") return theme.fg("muted", " • ") + theme.fg("error", "stored key did not resolve");
	if (status.type !== provider.authType) {
		const label = `${formatAuthSelectorProviderType(status.type, provider.subscription)} configured`;
		return theme.fg("muted", " • ") + theme.fg("warning", label);
	}
	if (!status.source || status.source === "OAuth" || status.source === "stored credential") {
		return theme.fg("success", " ✓ configured");
	}
	const source = /^[A-Z][A-Z0-9_]*(?:, [A-Z][A-Z0-9_]*)*$/.test(status.source)
		? `env: ${status.source}`
		: status.source;
	return theme.fg("success", ` ✓ ${source}`);
}
=======
import type { ApiKeyAuth, AuthCheck, OAuthAuth } from "@earendil-works/pi-ai";
import { isPreferredProvider } from "@earendil-works/pi-ai/providers/preferred";
import {
	Container,
	type Focusable,
	fuzzyFilter,
	getKeybindings,
	getSelectPageIndex,
	Input,
	Spacer,
	TruncatedText,
	type TUI,
} from "@earendil-works/pi-tui";
import { theme } from "../theme/theme.ts";
import { DynamicBorder } from "./dynamic-border.ts";
import { getProviderBrandStyle, type ProviderBrandStyle, startBrandAnimation } from "./provider-brand.ts";

/**
 * Auth state of a login option: auth that works, or a stored credential that does not resolve to a key,
 * for example a failing `!command`.
 */
export type AuthSelectorStatus =
	| { kind: "configured"; type: AuthCheck["type"]; source?: string }
	| { kind: "unresolved" };

export type AuthSelectorProvider = {
	id: string;
	name: string;
	authType: "oauth" | "api_key";
	method?: ApiKeyAuth | OAuthAuth;
	/** Unset when nothing is configured. */
	status?: AuthSelectorStatus;
	/**
	 * Whether the provider's OAuth sign-in is backed by a subscription. `false` labels it as an account;
	 * unset keeps the "subscription" label.
	 */
	subscription?: boolean;
};

export function formatAuthSelectorProviderType(
	authType: AuthSelectorProvider["authType"],
	subscription?: boolean,
): string {
	if (authType === "api_key") return "API key";
	return subscription === false ? "account" : "subscription";
}

/** Themed suffix describing whether and how a login option is configured, for example " ✓ configured". */
export function formatAuthSelectorProviderStatus(provider: AuthSelectorProvider): string {
	const { status } = provider;
	if (!status) return theme.fg("muted", " • not configured");
	if (status.kind === "unresolved") return theme.fg("muted", " • ") + theme.fg("error", "stored key did not resolve");
	if (status.type !== provider.authType) {
		const label = `${formatAuthSelectorProviderType(status.type, provider.subscription)} configured`;
		return theme.fg("muted", " • ") + theme.fg("warning", label);
	}
	if (!status.source || status.source === "OAuth" || status.source === "stored credential") {
		return theme.fg("success", " ✓ configured");
	}
	const source = /^[A-Z][A-Z0-9_]*(?:, [A-Z][A-Z0-9_]*)*$/.test(status.source)
		? `env: ${status.source}`
		: status.source;
	return theme.fg("success", ` ✓ ${source}`);
}
>>>>>>> pi 1.12.0

const MAX_VISIBLE = 8;

/** Owned provider controller with pinned content/status semantics and circular choice navigation. */
export class AuthProviderSelector extends Container {
  readonly #search = new Input();
  readonly #list = new Container();
  readonly #providers: readonly Provider[];
  readonly #select: (id: string) => void;
  readonly #cancel: () => void;
  readonly #showTypes: boolean;
  readonly #mode: "login" | "logout";
  #filtered: readonly Provider[];
  #index = 0;

  constructor(mode: "login" | "logout", providers: readonly Provider[], select: (id: string) => void, cancel: () => void, query = "") {
    super();
    this.#providers = providers;
    this.#filtered = providers;
    this.#select = select;
    this.#cancel = cancel;
    this.#mode = mode;
    this.#showTypes = new Set(providers.map(provider => provider.authType)).size > 1;
    this.#search.setValue(query);
    this.#search.onSubmit = () => this.#selectCurrent();
    const title = mode === "login" ? "Select Provider to Configure" : "Select Provider to Log Out";
    const header = addPiModalHeader(this, new DynamicBorder(paintPiBorder), {
      render: width => new TruncatedText(piTheme().fg("accent", piTheme().bold(title)), 0, 0).render(width),
      invalidate: () => {},
    });
    this.addChild(new Spacer(1));
    addPiModalSearchInput(this, this.#search);
    this.addChild(new Spacer(1));
    this.addChild(this.#list);
    this.addChild(new Spacer(1));
    this.addChild(new Text(renderPiModalShortcutHints([
      { key: "↑↓", action: "navigate" },
      { key: getKeybindings().getKeys("tui.select.confirm").join("/"), action: "select" },
      DIALOG_CLOSE_SHORTCUT_HINT,
    ]), 0, 0));
    this.addChild(new DynamicBorder(paintPiBorder));
    adoptPiModalFrame(this, { topIndex: 0, bottomIndex: this.children.length - 1, header });
    this.#filter();
  }

  get focused(): boolean { return this.#search.focused; }
  set focused(value: boolean) { this.#search.focused = value; }

  handleInput(data: string): void {
    const keys = getKeybindings();
    const page = getSelectPageIndex(keys, data, this.#index, this.#filtered.length, MAX_VISIBLE);
    if (keys.matches(data, "tui.select.up") || keys.matches(data, "tui.select.down")) {
      this.#index = wrapChoiceIndex(this.#index, keys.matches(data, "tui.select.down") ? 1 : -1, this.#filtered.length);
    } else if (page !== undefined) this.#index = page;
    else if (keys.matches(data, "tui.select.confirm")) { this.#selectCurrent(); return; }
    else if (keys.matches(data, "tui.select.cancel")) { this.#cancel(); return; }
    else {
      const previousQuery = this.#search.getValue();
      this.#search.handleInput(data);
      if (this.#search.getValue() !== previousQuery) this.#filter();
      return;
    }
    this.#update();
  }

  #selectCurrent(): void {
    const provider = this.#filtered[this.#index];
    if (provider !== undefined) this.#select(provider.id);
  }

  #filter(): void {
    const query = this.#search.getValue();
    this.#filtered = query ? fuzzyFilter([...this.#providers], query, provider => `${provider.label} ${provider.providerId} ${provider.authType} `) : this.#providers;
    this.#index = query ? 0 : Math.min(this.#index, Math.max(0, this.#filtered.length - 1));
    this.#update();
  }

  #update(): void {
    this.#list.clear();
    const start = Math.max(0, Math.min(this.#index - Math.floor(MAX_VISIBLE / 2), this.#filtered.length - MAX_VISIBLE));
    const end = Math.min(start + MAX_VISIBLE, this.#filtered.length);
    for (let index = start; index < end; index++) {
      const provider = this.#filtered[index]!;
      const selected = index === this.#index;
      this.#list.addChild(new PiDialogChoice(hovered => {
        const prefix = selected ? piTheme().fg("accent", "→ ") : "  ";
        const type = this.#showTypes ? paintPiDialogText(hovered, "muted", ` [${provider.authType === "api_key" ? "API key" : "subscription"}]`) : "";
        return `${prefix}${paintPiDialogText(hovered, "text", provider.label)}${type}${providerStatus(provider, hovered)}`;
      }, selected, () => this.#select(provider.id)));
    }
    if (start > 0 || end < this.#filtered.length) this.#list.addChild(new TruncatedText(piTheme().fg("muted", `  (${this.#index + 1}/${this.#filtered.length})`), 0, 0));
    if (this.#filtered.length === 0) {
      const empty = this.#mode === "login" ? "No providers available" : "No providers logged in. Use /login first.";
      this.#list.addChild(new TruncatedText(piTheme().fg("muted", `  ${this.#providers.length === 0 ? empty : "No matching providers"}`), 0, 0));
    }
  }
}

function providerStatus(provider: Provider, hovered: boolean): string {
  const separator = paintPiDialogText(hovered, "muted", " • ");
  if (provider.status === undefined) return separator + paintPiDialogText(hovered, "muted", "not configured");
  return separator + paintPiDialogText(hovered, "success", "configured ✓");
}
