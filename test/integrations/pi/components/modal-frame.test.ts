import { Container, Input, Spacer, Text, stripTerminalSequences } from "@earendil-works/pi-tui";
import { describe, expect, it } from "vitest";
import {
  addPiModalHeader,
  adoptPiModalFrame,
  adoptPiModalHeader,
  adoptPiModalSearchInput,
  PiModalFrame,
  PiModalHeader,
} from "../../../../src/integrations/pi/components/modal-frame.js";
import { canonicalizePiSettingsHint, piTheme } from "../../../../src/integrations/pi/components/theme.js";
import { cellStyle } from "../../../support/ansi-cell-style.js";

const row = (text: string): Text => new Text(text, 0, 0);
const plain = (rows: readonly string[]): string[] => rows.map(value => value.trimEnd());

describe("settings footer normalization", () => {
  it.each(["Enter to select · Esc to go back", "enter to select · escape to go back", "ENTER to select · ESCAPE to go back"])("keeps the canonical close hint for %s", hint => {
    const styled = piTheme().fg("dim", `  ${hint}`);
    expect(stripTerminalSequences(canonicalizePiSettingsHint(styled, 80))).toBe("  Enter to select · Esc close");
    expect(stripTerminalSequences(canonicalizePiSettingsHint(styled, 9))).toBe("Esc close");
  });

  it("leaves non-footer content unchanged", () => {
    const content = piTheme().fg("accent", "Select a theme, or choose automatic to follow terminal appearance.");
    expect(canonicalizePiSettingsHint(content, 80)).toBe(content);
  });
});

describe("shared bare-A1 modal header", () => {
  it("renders the title immediately after the top rule and leaves body spacing below it", () => {
    const frame = new Container();
    addPiModalHeader(frame, row("rule"), row("title"));
    frame.addChild(new Spacer(1));
    frame.addChild(row("body"));

    expect(plain(frame.render(40))).toEqual(["rule", "title", "", "body"]);
  });

  it("applies one global content cell while leaving frame and separator rules full width", () => {
    const modal = new Container();
    const header = addPiModalHeader(modal, row("top-rule"), row("title"));
    modal.addChild(new Spacer(1));
    modal.addChild(row("body"));
    const separator = row("separator");
    modal.addChild(separator);
    modal.addChild(row("footer"));
    modal.addChild(row("bottom-rule"));

    adoptPiModalFrame(modal, {
      topIndex: 0,
      bottomIndex: modal.children.length - 1,
      header,
      fullWidthContent: [separator],
    });

    expect(modal.children[0]).toBeInstanceOf(PiModalFrame);
    expect(plain(modal.render(12))).toEqual([
      "top-rule", " title", "", " body", "separator", " footer", "bottom-rule",
    ]);
  });

  it("renders children against the reduced width and retains declared public pre-insets", () => {
    const widths: number[] = [];
    const dynamic = { invalidate() {}, render: (width: number) => { widths.push(width); return ["dynamic"]; } };
    const preInset = row(" inset");
    const frame = new PiModalFrame(row("top"), [dynamic, preInset], row("bottom"), [], [preInset]);

    expect(plain(frame.render(12))).toEqual(["top", " dynamic", " inset", "bottom"]);
    expect(widths).toEqual([11]);
  });

  it("keeps styled or wrapped title output adjacent at narrow widths", () => {
    const title = { invalidate() {}, render: () => ["title one", "title two"] };
    const header = new PiModalHeader(row("rule"), title);

    expect(plain(header.render(12))).toEqual(["rule", "title one", "title two"]);
  });

  it("structurally adopts public modal chrome without rewriting rendered rows", () => {
    const frame = new Container();
    frame.addChild(row("rule"));
    frame.addChild(new Spacer(1));
    frame.addChild(row("title"));
    frame.addChild(new Spacer(1));
    frame.addChild(row("body"));

    adoptPiModalHeader(frame, 0, 2);

    expect(frame.children[0]).toBeInstanceOf(PiModalHeader);
    expect(plain(frame.render(40))).toEqual(["rule", "title", "", "body"]);
  });

  it("styles one explicitly adopted search Input with the live accent while preserving its controller", () => {
    const frame = new Container();
    const input = new Input();
    input.handleInput("model");
    input.focused = true;
    frame.addChild(input);

    const presentation = adoptPiModalSearchInput(frame, input);
    const rendered = frame.render(20)[0]!;

    expect(frame.children).toContain(presentation);
    expect(frame.children).not.toContain(input);
    expect(stripTerminalSequences(rendered).trimEnd()).toBe("> model");
    expect(cellStyle(rendered, ">")).toEqual(cellStyle(piTheme().fg("accent", ">"), ">"));
    expect(rendered).toContain(`${piTheme().fg("accent", ">")} `);
    expect(rendered).not.toContain(piTheme().fg("accent", "> "));
    expect(presentation.focused).toBe(true);
    presentation.focused = false;
    expect(input.focused).toBe(false);
    input.handleInput("s");
    expect(stripTerminalSequences(frame.render(20)[0]!).trimEnd()).toBe("> models");
  });

  it("rejects ambiguous child ranges instead of inferring a title from output", () => {
    const frame = new Container();
    frame.addChild(row("rule"));
    frame.addChild(row("not a spacer"));
    frame.addChild(row("title"));

    expect(() => adoptPiModalHeader(frame, 0, 2)).toThrow(/optional single Spacer/u);
    expect(() => adoptPiModalHeader(frame, 2, 0)).toThrow(/positions/u);
    expect(() => adoptPiModalSearchInput(frame, row("not input"))).toThrow(/not an Input/u);
  });
});
