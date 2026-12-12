import { sliceByColumn, visibleWidth } from "@earendil-works/pi-tui";
import type { TerminalPort, TerminalRailCell } from "../../../contracts/presentation/index.js";
import { paintScrollbarCells, validRailCells } from "./scrollbar-paint.js";

export const PINNED_PI_TUI_DAMAGE_GRAMMAR = "@earendil-works/pi-tui@1.10.0:tui-alt-screen-one-write-v1";

import type {
  TerminalDamageDecision,
  TerminalDamageDecisionReason,
  TerminalDamageFrameDescriptor,
  TerminalDamageFrameSafety,
} from "../../../contracts/presentation/index.js";

export type PiTuiDamageFrameDescriptor = TerminalDamageFrameDescriptor;
export type PiTuiDamageFrameSafety = TerminalDamageFrameSafety;
export type PiTuiDamageDecisionReason = TerminalDamageDecisionReason;
export type PiTuiDamageDecision = TerminalDamageDecision;

export interface DamageAwareTerminalOptions {
  readonly regionalScroll: boolean;
  /** The shell supplies visible-row analysis; the terminal layer owns no UI parser. */
  readonly inspectHyperlinks: (content: string) => {
    readonly ranges: readonly unknown[];
    readonly hasExplicitLink: boolean;
    readonly signature: string;
    readonly replaySafe: boolean;
    readonly width: number;
  };
  readonly onResize?: () => void;
  readonly onHyperlinkCleanupRequired?: () => void;
  /** Exact-artifact fault controls evaluated before physical writes; absent in ordinary sessions. */
  readonly allowWrite?: () => boolean;
  readonly writeChunks?: (data: string) => readonly string[];
  /** Optional payload-free observation after a terminal write returns. */
  readonly onWrite?: (metadata: { readonly bytes: number; readonly fragments: number;
    readonly transaction: "synchronized-output" | "ordinary"; readonly frameId?: number; readonly cause?: string }) => void;
}

interface ArmedFrame {
  readonly descriptor: PiTuiDamageFrameDescriptor;
  readonly safety: PiTuiDamageFrameSafety;
}

interface ParsedFullscreenWrite {
  readonly structuralPrefix: string;
  readonly rows: readonly ParsedRow[];
  readonly cursorSuffix: string;
}

interface ParsedRow {
  readonly row: number;
  readonly content: string;
  readonly segment: string;
}

const BEGIN_SYNCHRONIZED_OUTPUT = "\u001b[?2026h";
const END_SYNCHRONIZED_OUTPUT = "\u001b[?2026l";
const ROW_MARKER = /\u001b\[(\d+);1H\u001b\[2K/gu;
// Invariant: in this grammar a row's painted content never repositions the cursor. The pinned engine
// batches every row erase ahead of the paints for WezTerm frames that place Kitty images, so those
// paints would otherwise be read as one row's content; an unrecognized frame is forwarded unchanged.
const ROW_CONTENT_CURSOR = /\u001b\[\d+;1H/u;
const CURSOR_SUFFIX = /(?:\u001b\[(\d+);(\d+)H)?\u001b\[\?25[hl]\u001b\[\?2026l$/u;
const OUT_OF_BAND = /^(?:\u001b\](?:0|2|9|52);[^\u0007\u001b]*(?:\u0007|\u001b\\)|\u001b\[\?25[hl])+$/u;
const SGR_SEQUENCE = /\u001b\[([0-9:;]*)m/gu;

/**
 * A fail-closed adapter for one pinned Pi fullscreen write grammar. Semantic
 * viewport metadata authorizes a shift; bytes are inspected only to validate
 * and preserve Pi's complete row paint and cursor syntax.
 */
export class DamageAwareTerminalAdapter implements TerminalPort {
  readonly #rows = new Map<number, string>();
  #railCells: readonly TerminalRailCell[] = [];
  readonly #links = new Map<number, ReturnType<DamageAwareTerminalOptions["inspectHyperlinks"]>>();
  #cleanupRevision = 0;
  readonly #cleanupRows = new Set<number>();
  #cleanupNeedsCompleteFrame = false;
  #cleanedRevision = 0;
  #recoveryRevision = 0;
  #epoch = 0;
  #presentationEpoch = 0;
  #armed: ArmedFrame | undefined;
  #lastConsumedFrameId = 0;
  readonly #cacheGeometry = { width: 0, height: 0 };
  #canvasBackgroundAnsi: string | null = null;
  #decision: PiTuiDamageDecision = {
    frameId: null,
    transformed: false,
    reason: "not-armed",
    shiftRows: 0,
    paintedRows: [],
  };

  readonly inner: TerminalPort;
  readonly options: DamageAwareTerminalOptions;
  constructor(
    inner: TerminalPort,
    options: DamageAwareTerminalOptions,
  ) { this.inner = inner; this.options = options; }

  get columns(): number { return this.inner.columns; }
  get rows(): number { return this.inner.rows; }
  get kittyProtocolActive(): boolean { return this.inner.kittyProtocolActive; }
  get lastDecision(): PiTuiDamageDecision { return this.#decision; }
  get hyperlinkCleanupPending(): boolean { return this.#cleanupRevision > this.#cleanedRevision; }
  get canvasBackgroundAnsi(): string | null { return this.#canvasBackgroundAnsi; }
  get presentationEpoch(): number { return this.#presentationEpoch; }

  /**
   * Starts a new presentation epoch: the remembered cells and the armed frame are discarded and frame ids
   * restart, so the next frame is painted in full rather than reconciled against another presenter's.
   */
  invalidatePresentation(): void {
    this.#presentationEpoch += 1;
    this.#armed = undefined;
    this.#lastConsumedFrameId = 0;
    this.#invalidatePresentation();
  }

  /** Invalidates remembered terminal cells before the shell forces one complete canvas repaint. */
  setCanvasBackground(ansi: string | null): boolean {
    if (this.#canvasBackgroundAnsi === ansi) return false;
    this.#canvasBackgroundAnsi = ansi;
    this.#invalidatePresentation();
    return true;
  }

  /**
   * The rows as last forwarded to the terminal, top to bottom, with styling
   * intact. A row the adapter has not seen since its last invalidation is empty.
   * The quit outro animates over this snapshot because it is what the terminal
   * shows, not what a fresh render would produce.
   */
  presentedRows(): readonly string[] {
    const presented: string[] = [];
    const cells = new Map(this.#railCells.map(cell => [cell.row, cell]));
    for (let row = 1; row <= this.rows; row += 1) {
      const content = this.#rows.get(row) ?? "";
      const cell = cells.get(row);
      const head = cell === undefined ? content : sliceByColumn(content, 0, cell.column - 1, true);
      presented.push(cell === undefined ? content : `${head}${" ".repeat(Math.max(0, cell.column - 1 - visibleWidth(head)))}${cell.text}`);
    }
    return presented;
  }

  /** Latches the former link rows, including rows whose replacement contains no link. */
  requestHyperlinkCleanup(rows?: readonly number[]): void {
    this.#cleanupRevision += 1;
    if (rows !== undefined) {
      for (const row of rows) {
        if (Number.isSafeInteger(row) && row >= 1 && row <= this.rows) this.#cleanupRows.add(row);
      }
    } else {
      // Invariant: no known pointer is not proof of no host-hover decoration. Unscoped
      // removal/invalidation repairs every previously linked row, not every screen row.
      for (const [row, state] of this.#links) if (state.ranges.length > 0) this.#cleanupRows.add(row);
    }
  }

  arm(descriptor: PiTuiDamageFrameDescriptor, safety: PiTuiDamageFrameSafety): void {
    this.#armed = { descriptor, safety };
  }

  start(onInput: (data: string) => void, onResize: () => void): void {
    this.inner.start(onInput, () => {
      this.#epoch += 1;
      this.#recoveryRevision = 0;
      this.#invalidatePresentation();
      this.options.onResize?.();
      onResize();
    });
  }

  stop(): void {
    this.#epoch += 1;
    this.#armed = undefined;
    this.#cleanupRevision = this.#cleanedRevision = this.#recoveryRevision = 0;
    this.#cleanupRows.clear();
    this.#cleanupNeedsCompleteFrame = false;
    this.#lastConsumedFrameId = 0;
    this.#railCells = [];
    this.#invalidateRows();
    this.inner.stop();
  }

  drainInput(maxMs?: number, idleMs?: number): Promise<void> { return this.inner.drainInput(maxMs, idleMs); }

  write(data: string): void {
    const armed = this.#armed;
    this.#armed = undefined;
    const parsed = parsePinnedFullscreenWrite(data);
    if (armed !== undefined && this.#isStale(armed.descriptor)) {
      // Concurrency: a recognized obsolete frame must never repaint newer cells,
      // acknowledge cleanup, or become the reference for a subsequent differential.
      this.#decision = this.#decide(armed, parsed);
      return;
    }
    const sameGeometry = this.#cacheGeometry.width === this.columns && this.#cacheGeometry.height === this.rows;
    const unknownPaint = parsed === null && !OUT_OF_BAND.test(data);
    if (!sameGeometry || unknownPaint) this.#invalidatePresentation();
    if (unknownPaint && !this.hyperlinkCleanupPending && this.options.inspectHyperlinks(data).ranges.length > 0) {
      this.requestHyperlinkCleanup();
      this.#cleanupNeedsCompleteFrame = true;
    }
    // Invariant: a deliberate same-geometry reset discards presented link state. Ordinary streamed
    // row changes are not cleanup requests: candidate-looking text is not terminal state.
    if (sameGeometry && parsed?.structuralPrefix === "\u001b[2J"
      && hasCompleteScreenRows(parsed.rows, this.rows) && !this.hyperlinkCleanupPending
      && !this.#hasSameHyperlinkState(parsed.rows)) this.requestHyperlinkCleanup();
    const decision = this.#decide(armed, parsed);
    const coveredRevision = this.#cleanupRevision;
    const cleanup = this.hyperlinkCleanupPending && parsed !== null
      && (armed === undefined || (armed.descriptor.width === this.columns && armed.descriptor.height === this.rows))
      ? this.#boundedCleanupFrame(parsed) : null;
    const epoch = this.#epoch;
    let output = data;
    if (cleanup !== null) {
      output = buildCompleteWrite(cleanup);
      this.#decision = {
        frameId: armed?.descriptor.frameId ?? null, transformed: output !== data,
        reason: "hyperlink-cleanup", shiftRows: 0, paintedRows: cleanup.rows.map(row => row.row),
      };
    } else {
      this.#decision = decision;
      if (decision.reason === "suppressed-redundant-clear" && parsed !== null) {
        output = buildClearlessWrite(parsed, this.#rows);
      } else if (decision.transformed && armed !== undefined && parsed !== null) {
        output = buildDamageWrite(parsed, armed.descriptor, new Set(decision.paintedRows), this.#rows);
      }
    }
    const railDescriptor = armed?.descriptor;
    const railFrame = railDescriptor !== undefined && railDescriptor.width === this.columns
      && railDescriptor.height === this.rows && validRailCells(railDescriptor)
      && output.startsWith(BEGIN_SYNCHRONIZED_OUTPUT) && CURSOR_SUFFIX.test(output);
    if (railFrame) {
      const painted = parsePinnedFullscreenWrite(output);
      const desiredRows = new Map(this.#rows);
      for (const row of parsed?.rows ?? []) desiredRows.set(row.row, row.content);
      const railPaint = paintScrollbarCells(output, railDescriptor, this.#railCells, desiredRows,
        painted === null ? null : new Set(painted.rows.map(row => row.row)), decision.reason === "transformed" || output.includes("\u001b[2J"));
      output = railPaint.output;
      this.#decision = { ...this.#decision, paintedCells: railPaint.cells };
    }
    const forwarded = this.#canvasBackgroundAnsi === null
      ? output
      : paintTerminalCanvasFrame(output, this.#canvasBackgroundAnsi);
    let writeAllowed = true;
    try { writeAllowed = this.options.allowWrite?.() ?? true; } catch { /* Invariant: fixture controls fail open. */ }
    if (!writeAllowed) return;
    let chunks: readonly string[] = [forwarded];
    try {
      const controlled = this.options.writeChunks?.(forwarded);
      if (controlled !== undefined && controlled.length > 0 && controlled.length <= 4_096
        && controlled.join("") === forwarded) chunks = controlled;
    } catch { /* Invariant: fixture controls fail open without corrupting the renderer write. */ }
    for (const chunk of chunks) this.inner.write(chunk);
    try {
      this.options.onWrite?.({
        bytes: Buffer.byteLength(forwarded),
        fragments: chunks.length,
        transaction: forwarded.startsWith(BEGIN_SYNCHRONIZED_OUTPUT) && forwarded.endsWith(END_SYNCHRONIZED_OUTPUT)
          ? "synchronized-output" : "ordinary",
        ...(armed === undefined ? {} : {
          frameId: armed.descriptor.frameId,
          cause: armed.descriptor.cause,
        }),
      });
    } catch { /* Invariant: observation never changes rendering or write completion. */ }
    if (epoch !== this.#epoch
      || (armed !== undefined && this.#lastConsumedFrameId !== armed.descriptor.frameId)) return;
    // Invariant: cache invalidation follows forwarded bytes, not a suppressed clear.
    // A bounded cleanup preserves prior rows and publishes all changed or invalidated rows.
    this.#rememberFrame(armed?.descriptor, cleanup ?? parsed, output);
    if (railFrame) this.#railCells = railDescriptor.railCells!;
    if (cleanup !== null) {
      this.#cleanedRevision = Math.max(this.#cleanedRevision, coveredRevision);
      if (this.#cleanupRevision === coveredRevision) {
        this.#cleanupRows.clear();
        this.#cleanupNeedsCompleteFrame = false;
      }
    }
    this.#scheduleCleanupRecovery();
  }

  moveBy(lines: number): void { this.inner.moveBy(lines); }
  hideCursor(): void { this.inner.hideCursor(); }
  showCursor(): void { this.inner.showCursor(); }
  clearLine(): void { this.#invalidatePresentation(); this.inner.clearLine(); }
  clearFromCursor(): void { this.#invalidatePresentation(); this.inner.clearFromCursor(); }
  clearScreen(): void { this.#invalidatePresentation(); this.inner.clearScreen(); }
  setTitle(title: string): void { this.inner.setTitle(title); }
  setProgress(active: boolean): void { this.inner.setProgress(active); }

  #decide(armed: ArmedFrame | undefined, parsed: ParsedFullscreenWrite | null): PiTuiDamageDecision {
    if (armed === undefined) {
      return { frameId: null, transformed: false, reason: "not-armed", shiftRows: 0, paintedRows: [] };
    }
    const descriptor = armed.descriptor;
    const base = {
      frameId: descriptor.frameId,
      transformed: false,
      shiftRows: descriptor.verticalShiftRows,
      paintedRows: [] as readonly number[],
    };
    if (this.#isStale(descriptor)) return { ...base, reason: "stale-frame" };
    this.#lastConsumedFrameId = descriptor.frameId;
    if (this.hyperlinkCleanupPending) return { ...base, reason: "pending-hyperlink-cleanup" };
    if (parsed !== null && parsed.structuralPrefix === "\u001b[2J"
      && this.#cacheGeometry.width === descriptor.width && this.#cacheGeometry.height === descriptor.height
      && descriptor.width === this.columns && descriptor.height === this.rows
      && hasCompleteScreenRows(parsed.rows, descriptor.height) && this.#hasSameHyperlinkState(parsed.rows)) {
      return {
        frameId: descriptor.frameId,
        transformed: true,
        reason: "suppressed-redundant-clear",
        shiftRows: 0,
        paintedRows: parsed.rows.map(row => row.row),
      };
    }
    if (!descriptor.safeVerticalShift || armed.safety.overlayActive || armed.safety.selectionActive
      || armed.safety.replacementSurfaceActive || descriptor.transcript === null) {
      return { ...base, reason: "unsafe-frame" };
    }
    if (!this.options.regionalScroll) return { ...base, reason: "unsupported-region-scroll" };
    if (descriptor.width !== this.columns || descriptor.height !== this.rows
      || descriptor.verticalShiftRows < 1
      || descriptor.verticalShiftRows >= descriptor.transcript.rowEnd - descriptor.transcript.rowStart + 1) {
      return { ...base, reason: "geometry-mismatch" };
    }
    if (parsed === null) return { ...base, reason: "grammar-mismatch" };
    if (parsed.structuralPrefix.length > 0
      || hasUnsafeTerminalContent(parsed, this.options.inspectHyperlinks, descriptor.transcript)
      || this.#hasExplicitLinkRisk(descriptor.transcript) || this.#hasUnsafeRows(descriptor.transcript)) {
      return { ...base, reason: "unsafe-terminal-content" };
    }

    const { rowStart, rowEnd } = descriptor.transcript;
    const desired = new Map(parsed.rows.map(row => [row.row, row.content]));
    for (let row = rowStart; row <= rowEnd; row += 1) {
      if (!desired.has(row) && !this.#rows.has(row)) return { ...base, reason: "incomplete-prior-frame" };
      if (row <= rowEnd - descriptor.verticalShiftRows && !this.#rows.has(row + descriptor.verticalShiftRows)) {
        return { ...base, reason: "incomplete-prior-frame" };
      }
    }
    for (const row of parsed.rows) {
      const inTranscript = row.row >= rowStart && row.row <= rowEnd;
      const inDock = descriptor.dock !== null && row.row >= descriptor.dock.rowStart && row.row <= descriptor.dock.rowEnd;
      if (!inTranscript && !inDock) return { ...base, reason: "grammar-mismatch" };
    }

    const painted = new Set<number>();
    for (let row = rowStart; row <= rowEnd; row += 1) {
      const source = row + descriptor.verticalShiftRows;
      const desiredContent = desired.get(row) ?? this.#rows.get(row)!;
      if (source > rowEnd || desiredContent !== this.#rows.get(source)) painted.add(row);
    }
    for (const row of parsed.rows) {
      if (descriptor.dock !== null && row.row >= descriptor.dock.rowStart && row.row <= descriptor.dock.rowEnd) painted.add(row.row);
    }
    // Rationale: a followed frame may repaint the live tail it declares, expose the shifted
    // suffix, and restyle one sticky boundary row. A frame that declares no tail keeps the
    // historical one-row allowance. Anything beyond that reaches settled rows and fails closed.
    const liveTailRows = Math.max(1, descriptor.liveTailRows ?? 1);
    if (painted.size > descriptor.verticalShiftRows + liveTailRows + 1 + countDockRows(parsed.rows, descriptor.dock)) {
      return { ...base, reason: "excessive-real-damage" };
    }
    return {
      frameId: descriptor.frameId,
      transformed: true,
      reason: "transformed",
      shiftRows: descriptor.verticalShiftRows,
      paintedRows: [...painted].sort((left, right) => left - right),
    };
  }

  #isStale(descriptor: PiTuiDamageFrameDescriptor): boolean {
    return (descriptor.epoch ?? this.#presentationEpoch) !== this.#presentationEpoch
      || descriptor.frameId <= this.#lastConsumedFrameId;
  }

  #rememberFrame(
    descriptor: PiTuiDamageFrameDescriptor | undefined,
    parsed: ParsedFullscreenWrite | null,
    raw: string,
  ): void {
    if (raw.includes("\u001b[2J") || raw.includes("\u001b[?1049") || raw.includes("\u001b_G") || raw.includes("\u001bPq")) {
      this.#invalidateRows();
    }
    if (parsed === null) return;
    const width = descriptor?.width ?? this.columns;
    const height = descriptor?.height ?? this.rows;
    if (width !== this.#cacheGeometry.width || height !== this.#cacheGeometry.height) {
      this.#invalidateRows();
      this.#cacheGeometry.width = width;
      this.#cacheGeometry.height = height;
    }
    if (parsed.rows.some(row => row.row > this.rows)) { this.#invalidatePresentation(); return; }
    for (const row of parsed.rows) {
      if (this.#rows.get(row.row) !== row.content) this.#links.set(row.row, this.options.inspectHyperlinks(row.content));
      this.#rows.set(row.row, row.content);
    }
  }

  #hasSameHyperlinkState(rows: readonly ParsedRow[]): boolean {
    return rows.every(row => {
      const previous = this.#links.get(row.row);
      const next = row.content === this.#rows.get(row.row) ? previous : this.options.inspectHyperlinks(row.content);
      return next?.replaySafe === true && (previous?.signature ?? "") === next.signature;
    });
  }

  #hasExplicitLinkRisk(region: { readonly rowStart: number; readonly rowEnd: number }): boolean {
    for (const [row, state] of this.#links) {
      if (row >= region.rowStart && row <= region.rowEnd && state.hasExplicitLink) return true;
    }
    return false;
  }

  #hasUnsafeRows(region: { readonly rowStart: number; readonly rowEnd: number }): boolean {
    for (const [row, state] of this.#links) {
      if (row >= region.rowStart && row <= region.rowEnd && !state.replaySafe) return true;
    }
    return false;
  }

  #boundedCleanupFrame(parsed: ParsedFullscreenWrite): ParsedFullscreenWrite | null {
    const sameGeometry = this.#cacheGeometry.width === this.columns && this.#cacheGeometry.height === this.rows;
    const complete = hasCompleteScreenRows(parsed.rows, this.rows);
    if (this.#cleanupNeedsCompleteFrame && !complete) return null;
    const suppressReset = sameGeometry && !this.#cleanupNeedsCompleteFrame
      && parsed.structuralPrefix === "\u001b[2J" && complete;
    const structuralPrefix = suppressReset ? "" : parsed.structuralPrefix;
    const desired = structuralPrefix.length === 0 ? new Map(this.#rows) : new Map<number, string>();
    const dirty = new Set([...this.#cleanupRows].filter(row => row <= this.rows));
    for (const row of parsed.rows) {
      if (row.row > this.rows) return null;
      desired.set(row.row, row.content);
      if (structuralPrefix.length > 0 || this.#cleanupNeedsCompleteFrame
        || this.#rows.get(row.row) !== row.content) dirty.add(row.row);
    }
    // Invariant: validate all incoming rows before dropping an apparent redundant reset. Unknown
    // content must pass through unchanged, never become a partially transformed frame.
    for (const row of parsed.rows) {
      const state = row.content === this.#rows.get(row.row) ? this.#links.get(row.row) : this.options.inspectHyperlinks(row.content);
      if (state?.replaySafe !== true || state.width > this.columns) return null;
    }
    const rows: ParsedRow[] = [];
    for (const row of [...dirty].sort((left, right) => left - right)) {
      const content = desired.get(row);
      if (content === undefined) return null;
      const state = content === this.#rows.get(row) ? this.#links.get(row) : this.options.inspectHyperlinks(content);
      if (state?.replaySafe !== true || state.width > this.columns) return null;
      rows.push({ row, content, segment: `\u001b[${row};1H\u001b[2K${content}` });
    }
    // Invariant: only preserve a structural clear supplied by Pi; cleanup never manufactures one.
    return { structuralPrefix, rows, cursorSuffix: parsed.cursorSuffix };
  }

  #scheduleCleanupRecovery(): void {
    if (!this.hyperlinkCleanupPending || this.#recoveryRevision === this.#cleanupRevision
      || this.options.onHyperlinkCleanupRequired === undefined) return;
    this.#recoveryRevision = this.#cleanupRevision;
    const epoch = this.#epoch;
    // Concurrency: force only after Pi finishes updating its previous-screen
    // state. One recovery per revision avoids loops on unsupported image frames.
    queueMicrotask(() => {
      if (epoch === this.#epoch && this.hyperlinkCleanupPending) this.options.onHyperlinkCleanupRequired?.();
    });
  }

  #invalidatePresentation(): void {
    this.#railCells = [];
    if ([...this.#links.values()].some(state => state.ranges.length > 0) && !this.hyperlinkCleanupPending) {
      this.requestHyperlinkCleanup();
    }
    // Invariant: after unknown paint or geometry loss, exact former row locations are no longer
    // authoritative. Wait for a complete safe frame instead of guessing a partial repair.
    if (this.hyperlinkCleanupPending) this.#cleanupNeedsCompleteFrame = true;
    this.#invalidateRows();
  }

  #invalidateRows(): void {
    this.#rows.clear();
    this.#links.clear();
    this.#cacheGeometry.width = 0;
    this.#cacheGeometry.height = 0;
  }
}

/** Makes SGR background resets return to A1's canvas while preserving explicit backgrounds. */
export function rebaseTerminalDefaultBackground(content: string, backgroundAnsi: string): string {
  return content.replace(SGR_SEQUENCE, (sequence, parameters: string) => (
    sgrLeavesDefaultBackground(parameters) ? `${sequence}${backgroundAnsi}` : sequence
  ));
}

/** Paints only synchronized fullscreen rows; clipboard/title/progress controls remain byte-identical. */
export function paintTerminalCanvasFrame(data: string, backgroundAnsi: string): string {
  if (!data.startsWith(BEGIN_SYNCHRONIZED_OUTPUT) || !data.endsWith(END_SYNCHRONIZED_OUTPUT)
    || !ROW_MARKER.test(data)) {
    ROW_MARKER.lastIndex = 0;
    return data;
  }
  ROW_MARKER.lastIndex = 0;
  const rows = data.replace(ROW_MARKER, (_marker, row: string) => (
    `\u001b[${row};1H${backgroundAnsi}\u001b[2K${backgroundAnsi}`
  ));
  ROW_MARKER.lastIndex = 0;
  const rebased = rebaseTerminalDefaultBackground(rows, backgroundAnsi);
  return `${rebased.slice(0, -END_SYNCHRONIZED_OUTPUT.length)}\u001b[49m${END_SYNCHRONIZED_OUTPUT}`;
}

function sgrLeavesDefaultBackground(parameters: string): boolean {
  if (parameters.length === 0) return true;
  const values = parameters.split(";");
  let defaultBackground: boolean | undefined;
  for (let index = 0; index < values.length; index += 1) {
    const token = values[index]!;
    const code = Number.parseInt(token.split(":", 1)[0] || "0", 10);
    if (!Number.isFinite(code)) continue;
    if (code === 0 || code === 49) {
      defaultBackground = true;
      continue;
    }
    if (code >= 40 && code <= 47 || code >= 100 && code <= 107) {
      defaultBackground = false;
      continue;
    }
    if (code !== 38 && code !== 48 && code !== 58) continue;
    if (code === 48) defaultBackground = false;
    if (token.includes(":")) continue;
    const mode = Number.parseInt(values[index + 1] ?? "", 10);
    if (mode === 5) index += 2;
    else if (mode === 2) index += 4;
    else index += 1;
  }
  return defaultBackground === true;
}

function parsePinnedFullscreenWrite(data: string): ParsedFullscreenWrite | null {
  if (!data.startsWith(BEGIN_SYNCHRONIZED_OUTPUT) || !data.endsWith(END_SYNCHRONIZED_OUTPUT)) return null;
  const suffix = data.match(CURSOR_SUFFIX);
  if (suffix?.index === undefined) return null;
  const body = data.slice(BEGIN_SYNCHRONIZED_OUTPUT.length, suffix.index);
  const matches = [...body.matchAll(ROW_MARKER)];
  if (matches.length === 0) return body.length === 0
    ? { structuralPrefix: "", rows: [], cursorSuffix: data.slice(suffix.index) } : null;
  const structuralPrefix = body.slice(0, matches[0]!.index);
  if (structuralPrefix !== "" && structuralPrefix !== "\u001b[2J") return null;
  const rows: ParsedRow[] = [];
  let previousRow = 0;
  for (let index = 0; index < matches.length; index += 1) {
    const match = matches[index]!;
    const row = Number.parseInt(match[1]!, 10);
    if (!Number.isSafeInteger(row) || row < 1 || row <= previousRow) return null;
    previousRow = row;
    const start = match.index!;
    const contentStart = start + match[0].length;
    const end = matches[index + 1]?.index ?? body.length;
    const content = body.slice(contentStart, end);
    if (ROW_CONTENT_CURSOR.test(content)) return null;
    rows.push({ row, content, segment: body.slice(start, end) });
  }
  return { structuralPrefix, rows, cursorSuffix: data.slice(suffix.index) };
}

function hasUnsafeTerminalContent(
  parsed: ParsedFullscreenWrite,
  inspect: DamageAwareTerminalOptions["inspectHyperlinks"],
  linkRegion?: { readonly rowStart: number; readonly rowEnd: number },
): boolean {
  const data = parsed.rows.map(row => row.content).join("");
  if (data.includes("\u001b_G") || data.includes("\u001bPq") || data.includes("\u001b[2J")) return true;
  return parsed.rows.some(row => {
    if (linkRegion !== undefined && (row.row < linkRegion.rowStart || row.row > linkRegion.rowEnd)) return false;
    const state = inspect(row.content);
    return !state.replaySafe || state.hasExplicitLink;
  });
}

function buildDamageWrite(
  parsed: ParsedFullscreenWrite,
  descriptor: PiTuiDamageFrameDescriptor,
  paintedRows: ReadonlySet<number>,
  previousRows: ReadonlyMap<number, string>,
): string {
  const transcript = descriptor.transcript!;
  const regionShift = `\u001b[${transcript.rowStart};${transcript.rowEnd}r`
    + `\u001b[${transcript.rowStart};1H`
    + `\u001b[${descriptor.verticalShiftRows}S`
    + "\u001b[r";
  const parsedRows = new Map(parsed.rows.map(row => [row.row, row]));
  const rowPaint = [...paintedRows].sort((left, right) => left - right).map(row => {
    const parsedRow = parsedRows.get(row);
    if (parsedRow !== undefined) return parsedRow.segment;
    return `\u001b[${row};1H\u001b[2K${previousRows.get(row) ?? ""}`;
  }).join("");
  return `${BEGIN_SYNCHRONIZED_OUTPUT}${regionShift}${rowPaint}${parsed.cursorSuffix}`;
}

/** Keeps required cleanup rows and current content in one synchronized transaction. */
function buildCompleteWrite(parsed: ParsedFullscreenWrite): string {
  return `${BEGIN_SYNCHRONIZED_OUTPUT}${parsed.structuralPrefix}${parsed.rows.map(row => row.segment).join("")}${parsed.cursorSuffix}`;
}

function buildClearlessWrite(parsed: ParsedFullscreenWrite, previousRows: ReadonlyMap<number, string>): string {
  const changed = parsed.rows.filter(row => previousRows.get(row.row) !== row.content);
  return `${BEGIN_SYNCHRONIZED_OUTPUT}${changed.map(row => row.segment).join("")}${parsed.cursorSuffix}`;
}

function hasCompleteScreenRows(rows: readonly ParsedRow[], height: number): boolean {
  return rows.length === height && rows.every((row, index) => row.row === index + 1);
}

function countDockRows(
  rows: readonly ParsedRow[],
  dock: PiTuiDamageFrameDescriptor["dock"],
): number {
  if (dock === null) return 0;
  return rows.filter(row => row.row >= dock.rowStart && row.row <= dock.rowEnd).length;
}
