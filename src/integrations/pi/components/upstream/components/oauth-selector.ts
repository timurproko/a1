/**
 * Provenance: @earendil-works/pi-coding-agent 1.10.0 (MIT), commit 23b38e60d3506a7fefc2b31db65e680f4d7a8350,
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
||||||| pi 1.5.2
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

export type AuthSelectorProvider = {
	id: string;
	name: string;
	authType: "oauth" | "api_key";
	method?: ApiKeyAuth | OAuthAuth;
	status?: AuthCheck;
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
	if (!provider.status) return theme.fg("muted", " • not configured");
	if (provider.status.type !== provider.authType) {
		const label = `${formatAuthSelectorProviderType(provider.status.type, provider.subscription)} configured`;
		return theme.fg("muted", " • ") + theme.fg("warning", label);
	}
	if (
		!provider.status.source ||
		provider.status.source === "OAuth" ||
		provider.status.source === "stored credential"
	) {
		return theme.fg("success", " ✓ configured");
	}
	const source = /^[A-Z][A-Z0-9_]*(?:, [A-Z][A-Z0-9_]*)*$/.test(provider.status.source)
		? `env: ${provider.status.source}`
		: provider.status.source;
	return theme.fg("success", ` ✓ ${source}`);
}
=======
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
>>>>>>> pi 1.10.0

const MAX_VISIBLE = 8;

<<<<<<< a1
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
    else { this.#search.handleInput(data); this.#filter(); return; }
    this.#update();
  }

  #selectCurrent(): void {
    const provider = this.#filtered[this.#index];
    if (provider !== undefined) this.#select(provider.id);
  }

  #filter(): void {
    const query = this.#search.getValue();
    this.#filtered = query ? fuzzyFilter([...this.#providers], query, provider => `${provider.label} ${provider.providerId} ${provider.authType} `) : this.#providers;
    this.#index = Math.min(this.#index, Math.max(0, this.#filtered.length - 1));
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
||||||| pi 1.5.2
/**
 * Component that renders an auth provider selector. With `tui`, the selected row of a preferred partner provider
 * shows its animated brand style.
 */
export class OAuthSelectorComponent extends Container implements Focusable {
	readonly capturesViewportInput: boolean = true;
	private searchInput: Input;

	// Focusable implementation - propagate to search input for IME cursor positioning
	private _focused = false;
	get focused(): boolean {
		return this._focused;
	}
	set focused(value: boolean) {
		this._focused = value;
		this.searchInput.focused = value;
	}

	private listContainer: Container;
	private allProviders: AuthSelectorProvider[];
	private filteredProviders: AuthSelectorProvider[];
	private selectedIndex: number = 0;
	private mode: "login" | "logout";
	private onSelectCallback: (providerId: string, authType: AuthSelectorProvider["authType"]) => void;
	private onCancelCallback: () => void;
	private showAuthTypeLabels: boolean;
	private readonly animationStart = performance.now();
	private stopAnimation: (() => void) | undefined;

	constructor(
		mode: "login" | "logout",
		providers: AuthSelectorProvider[],
		onSelect: (providerId: string, authType: AuthSelectorProvider["authType"]) => void,
		onCancel: () => void,
		initialSearchInput?: string,
		tui?: TUI,
	) {
		super();

		this.mode = mode;
		this.allProviders = providers;
		this.filteredProviders = providers;
		this.showAuthTypeLabels = new Set(providers.map((provider) => provider.authType)).size > 1;
		this.onSelectCallback = onSelect;
		this.onCancelCallback = onCancel;

		// Add top border
		this.addChild(new DynamicBorder());
		this.addChild(new Spacer(1));

		// Add title
		const title = mode === "login" ? "Select provider to configure:" : "Select provider to logout:";
		this.addChild(new TruncatedText(theme.fg("accent", theme.bold(title)), 1, 0));
		this.addChild(new Spacer(1));

		this.searchInput = new Input();
		if (initialSearchInput) {
			this.searchInput.setValue(initialSearchInput);
		}
		this.searchInput.onSubmit = () => {
			const selectedProvider = this.filteredProviders[this.selectedIndex];
			if (selectedProvider) {
				this.onSelectCallback(selectedProvider.id, selectedProvider.authType);
			}
		};
		this.addChild(this.searchInput);
		this.addChild(new Spacer(1));

		// Create list container
		this.listContainer = new Container();
		this.addChild(this.listContainer);

		this.addChild(new Spacer(1));

		// Add bottom border
		this.addChild(new DynamicBorder());

		// Initial render
		this.filterProviders(initialSearchInput ?? "");

		if (tui) this.stopAnimation = startBrandAnimation(tui, () => this.getSelectedBrandStyle() !== undefined);
	}

	override render(width: number): string[] {
		// The list is built from styled text, so an animated row needs a rebuild for each frame.
		if (this.stopAnimation && this.getSelectedBrandStyle()) this.updateList();
		return super.render(width);
	}

	/** Stops the brand animation. */
	dispose(): void {
		this.stopAnimation?.();
		this.stopAnimation = undefined;
	}

	private getSelectedBrandStyle(): ProviderBrandStyle | undefined {
		const selectedProvider = this.filteredProviders[this.selectedIndex];
		return selectedProvider && getProviderBrandStyle(selectedProvider.id);
	}

	private filterProviders(query: string): void {
		this.filteredProviders = query
			? fuzzyFilter(
					this.allProviders,
					query,
					(provider) => `${provider.name} ${provider.id} ${provider.authType} ${provider.method?.name ?? ""}`,
				)
			: this.allProviders;
		this.selectedIndex = Math.max(0, Math.min(this.selectedIndex, Math.max(0, this.filteredProviders.length - 1)));
		this.updateList();
	}

	private updateList(): void {
		this.listContainer.clear();

		const startIndex = Math.max(
			0,
			Math.min(this.selectedIndex - Math.floor(MAX_VISIBLE / 2), this.filteredProviders.length - MAX_VISIBLE),
		);
		const endIndex = Math.min(startIndex + MAX_VISIBLE, this.filteredProviders.length);

		for (let i = startIndex; i < endIndex; i++) {
			const provider = this.filteredProviders[i];
			if (!provider) continue;

			const isSelected = i === this.selectedIndex;

			const statusIndicator = formatAuthSelectorProviderStatus(provider);
			// U+2726 is single-width in every terminal, unlike star emoji or ambiguous-width symbols such as U+2605.
			const partnerMarker = isPreferredProvider(provider.id) ? theme.fg("muted", " ✦") : "";
			const authTypeLabel = this.showAuthTypeLabels
				? theme.fg("muted", ` [${formatAuthSelectorProviderType(provider.authType, provider.subscription)}]`)
				: "";
			let line = "";
			if (isSelected) {
				const prefix = theme.fg("accent", "→ ");
				const brandStyle = this.stopAnimation && getProviderBrandStyle(provider.id);
				const text = brandStyle
					? brandStyle(provider.name, performance.now() - this.animationStart)
					: theme.fg("accent", provider.name);
				line = prefix + text + partnerMarker + authTypeLabel + statusIndicator;
			} else {
				const text = `  ${theme.fg("text", provider.name)}`;
				line = text + partnerMarker + authTypeLabel + statusIndicator;
			}

			this.listContainer.addChild(new TruncatedText(line, 1, 0));
		}

		if (startIndex > 0 || endIndex < this.filteredProviders.length) {
			const scrollInfo = theme.fg("muted", `  (${this.selectedIndex + 1}/${this.filteredProviders.length})`);
			this.listContainer.addChild(new TruncatedText(scrollInfo, 1, 0));
		}

		// Show "no providers" if empty
		if (this.filteredProviders.length === 0) {
			const message =
				this.allProviders.length === 0
					? this.mode === "login"
						? "No providers available"
						: "No providers logged in. Use /login first."
					: "No matching providers";
			this.listContainer.addChild(new TruncatedText(theme.fg("muted", `  ${message}`), 1, 0));
		}
	}
=======
/**
 * Component that renders an auth provider selector. With `tui`, the selected row of a preferred partner provider
 * shows its animated brand style.
 */
export class OAuthSelectorComponent extends Container implements Focusable {
	readonly capturesViewportInput: boolean = true;
	private searchInput: Input;

	// Focusable implementation - propagate to search input for IME cursor positioning
	private _focused = false;
	get focused(): boolean {
		return this._focused;
	}
	set focused(value: boolean) {
		this._focused = value;
		this.searchInput.focused = value;
	}

	private listContainer: Container;
	private allProviders: AuthSelectorProvider[];
	private filteredProviders: AuthSelectorProvider[];
	private selectedIndex: number = 0;
	private mode: "login" | "logout";
	private onSelectCallback: (providerId: string, authType: AuthSelectorProvider["authType"]) => void;
	private onCancelCallback: () => void;
	private showAuthTypeLabels: boolean;
	private readonly animationStart = performance.now();
	private stopAnimation: (() => void) | undefined;

	constructor(
		mode: "login" | "logout",
		providers: AuthSelectorProvider[],
		onSelect: (providerId: string, authType: AuthSelectorProvider["authType"]) => void,
		onCancel: () => void,
		initialSearchInput?: string,
		tui?: TUI,
	) {
		super();

		this.mode = mode;
		this.allProviders = providers;
		this.filteredProviders = providers;
		this.showAuthTypeLabels = new Set(providers.map((provider) => provider.authType)).size > 1;
		this.onSelectCallback = onSelect;
		this.onCancelCallback = onCancel;

		// Add top border
		this.addChild(new DynamicBorder());
		this.addChild(new Spacer(1));

		// Add title
		const title = mode === "login" ? "Select provider to configure:" : "Select provider to logout:";
		this.addChild(new TruncatedText(theme.fg("accent", theme.bold(title)), 1, 0));
		this.addChild(new Spacer(1));

		this.searchInput = new Input();
		if (initialSearchInput) {
			this.searchInput.setValue(initialSearchInput);
		}
		this.searchInput.onSubmit = () => {
			const selectedProvider = this.filteredProviders[this.selectedIndex];
			if (selectedProvider) {
				this.onSelectCallback(selectedProvider.id, selectedProvider.authType);
			}
		};
		this.addChild(this.searchInput);
		this.addChild(new Spacer(1));

		// Create list container
		this.listContainer = new Container();
		this.addChild(this.listContainer);

		this.addChild(new Spacer(1));

		// Add bottom border
		this.addChild(new DynamicBorder());

		// Initial render
		this.filterProviders(initialSearchInput ?? "");

		if (tui) this.stopAnimation = startBrandAnimation(tui, () => this.getSelectedBrandStyle() !== undefined);
	}

	override render(width: number): readonly string[] {
		// The list is built from styled text, so an animated row needs a rebuild for each frame.
		if (this.stopAnimation && this.getSelectedBrandStyle()) this.updateList();
		return super.render(width);
	}

	/** Stops the brand animation. */
	dispose(): void {
		this.stopAnimation?.();
		this.stopAnimation = undefined;
	}

	private getSelectedBrandStyle(): ProviderBrandStyle | undefined {
		const selectedProvider = this.filteredProviders[this.selectedIndex];
		return selectedProvider && getProviderBrandStyle(selectedProvider.id);
	}

	private filterProviders(query: string): void {
		this.filteredProviders = query
			? fuzzyFilter(
					this.allProviders,
					query,
					(provider) => `${provider.name} ${provider.id} ${provider.authType} ${provider.method?.name ?? ""}`,
				)
			: this.allProviders;
		// A query moves the selection to the top row, so the best match is highlighted.
		this.selectedIndex = query ? 0 : Math.min(this.selectedIndex, Math.max(0, this.filteredProviders.length - 1));
		this.updateList();
	}

	private updateList(): void {
		this.listContainer.clear();

		const startIndex = Math.max(
			0,
			Math.min(this.selectedIndex - Math.floor(MAX_VISIBLE / 2), this.filteredProviders.length - MAX_VISIBLE),
		);
		const endIndex = Math.min(startIndex + MAX_VISIBLE, this.filteredProviders.length);

		for (let i = startIndex; i < endIndex; i++) {
			const provider = this.filteredProviders[i];
			if (!provider) continue;

			const isSelected = i === this.selectedIndex;

			const statusIndicator = formatAuthSelectorProviderStatus(provider);
			// U+2726 is single-width in every terminal, unlike star emoji or ambiguous-width symbols such as U+2605.
			const partnerMarker = isPreferredProvider(provider.id) ? theme.fg("muted", " ✦") : "";
			const authTypeLabel = this.showAuthTypeLabels
				? theme.fg("muted", ` [${formatAuthSelectorProviderType(provider.authType, provider.subscription)}]`)
				: "";
			let line = "";
			if (isSelected) {
				const prefix = theme.fg("accent", "→ ");
				const brandStyle = this.stopAnimation && getProviderBrandStyle(provider.id);
				const text = brandStyle
					? brandStyle(provider.name, performance.now() - this.animationStart)
					: theme.fg("accent", provider.name);
				line = prefix + text + partnerMarker + authTypeLabel + statusIndicator;
			} else {
				const text = `  ${theme.fg("text", provider.name)}`;
				line = text + partnerMarker + authTypeLabel + statusIndicator;
			}

			this.listContainer.addChild(new TruncatedText(line, 1, 0));
		}

		if (startIndex > 0 || endIndex < this.filteredProviders.length) {
			const scrollInfo = theme.fg("muted", `  (${this.selectedIndex + 1}/${this.filteredProviders.length})`);
			this.listContainer.addChild(new TruncatedText(scrollInfo, 1, 0));
		}

		// Show "no providers" if empty
		if (this.filteredProviders.length === 0) {
			const message =
				this.allProviders.length === 0
					? this.mode === "login"
						? "No providers available"
						: "No providers logged in. Use /login first."
					: "No matching providers";
			this.listContainer.addChild(new TruncatedText(theme.fg("muted", `  ${message}`), 1, 0));
		}
	}
>>>>>>> pi 1.10.0

<<<<<<< a1
function providerStatus(provider: Provider, hovered: boolean): string {
  const separator = paintPiDialogText(hovered, "muted", " • ");
  if (provider.status === undefined) return separator + paintPiDialogText(hovered, "muted", "not configured");
  return separator + paintPiDialogText(hovered, "success", "configured ✓");
||||||| pi 1.5.2
	handleInput(keyData: string): void {
		const kb = getKeybindings();
		const pageIndex = getSelectPageIndex(kb, keyData, this.selectedIndex, this.filteredProviders.length, MAX_VISIBLE);
		// Up arrow
		if (kb.matches(keyData, "tui.select.up")) {
			if (this.filteredProviders.length === 0) return;
			this.selectedIndex = Math.max(0, this.selectedIndex - 1);
			this.updateList();
		}
		// Down arrow
		else if (kb.matches(keyData, "tui.select.down")) {
			if (this.filteredProviders.length === 0) return;
			this.selectedIndex = Math.min(this.filteredProviders.length - 1, this.selectedIndex + 1);
			this.updateList();
		}
		// Page up/down
		else if (pageIndex !== undefined) {
			if (this.filteredProviders.length === 0) return;
			this.selectedIndex = pageIndex;
			this.updateList();
		}
		// Enter
		else if (kb.matches(keyData, "tui.select.confirm")) {
			const selectedProvider = this.filteredProviders[this.selectedIndex];
			if (selectedProvider) {
				this.onSelectCallback(selectedProvider.id, selectedProvider.authType);
			}
		}
		// Escape or Ctrl+C
		else if (kb.matches(keyData, "tui.select.cancel")) {
			this.onCancelCallback();
		}
		// Pass everything else to search input
		else {
			this.searchInput.handleInput(keyData);
			this.filterProviders(this.searchInput.getValue());
		}
	}
=======
	handleInput(keyData: string): void {
		const kb = getKeybindings();
		const pageIndex = getSelectPageIndex(kb, keyData, this.selectedIndex, this.filteredProviders.length, MAX_VISIBLE);
		// Up arrow
		if (kb.matches(keyData, "tui.select.up")) {
			if (this.filteredProviders.length === 0) return;
			this.selectedIndex = Math.max(0, this.selectedIndex - 1);
			this.updateList();
		}
		// Down arrow
		else if (kb.matches(keyData, "tui.select.down")) {
			if (this.filteredProviders.length === 0) return;
			this.selectedIndex = Math.min(this.filteredProviders.length - 1, this.selectedIndex + 1);
			this.updateList();
		}
		// Page up/down
		else if (pageIndex !== undefined) {
			if (this.filteredProviders.length === 0) return;
			this.selectedIndex = pageIndex;
			this.updateList();
		}
		// Enter
		else if (kb.matches(keyData, "tui.select.confirm")) {
			const selectedProvider = this.filteredProviders[this.selectedIndex];
			if (selectedProvider) {
				this.onSelectCallback(selectedProvider.id, selectedProvider.authType);
			}
		}
		// Escape or Ctrl+C
		else if (kb.matches(keyData, "tui.select.cancel")) {
			this.onCancelCallback();
		}
		// Pass everything else to search input. Cursor keys leave the query as it is and must not move the selection.
		else {
			const previousQuery = this.searchInput.getValue();
			this.searchInput.handleInput(keyData);
			const query = this.searchInput.getValue();
			if (query !== previousQuery) this.filterProviders(query);
		}
	}
>>>>>>> pi 1.10.0
}
