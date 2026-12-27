import { HIKE_MODES } from "../../src/game/gameMode.js";
import { describe, it, expect, afterEach, vi } from "vitest";
import "../../src/sim/passes/index.js";
import { createHud } from "../../src/game/hud.js";
import { renderLanding } from "../../src/game/landing.js";
import { landingModel } from "../../src/game/landingModel.js";
import { TOKENS_PALETTE, TOKENS_PIXELS } from "@csarkosh/engine/game/tokens";
import { HIKE_TOKENS_URL } from "../../src/hikeIdentity.js";
import { StandInElement, asHtml, installStandInDom } from "@csarkosh/engine/testing/standInDom";

/** Every link on the page to the donate page's door. */
const doors = (root: StandInElement): StandInElement[] =>
  root.descendants().filter((el) => el.tagName === "A" && (el as unknown as { href?: string }).href === HIKE_TOKENS_URL);

describe("the title screen's Buy me tokens line", () => {
  afterEach(() => vi.unstubAllGlobals());

  /** The title screen on its home panel, as shell.ts mounts it. */
  function title() {
    const doc = installStandInDom();
    const container = doc.createElement("div");
    doc.body.append(container);
    const noop = () => {};
    const view = landingModel({ desktop: false, host: "darwin-arm64", latest: null, quality: { choice: "auto", auto: null, override: null, stored: true, modes: HIKE_MODES } });
    const page = renderLanding(asHtml(container), view, {
      onCreate: noop, onJoin: noop, onSettings: noop, onChooseTier: noop,
      onChooseMode: noop, onCredits: noop, onBack: noop,
    });
    return { doc, container, page };
  }

  it("is there once, opening the dayhike door in a new tab with the icon before the words", () => {
    const { doc, page } = title();
    const links = doors(doc.body);
    expect(links).toHaveLength(1);
    const link = links[0]! as unknown as { target: string; rel: string } & StandInElement;
    expect(link.classList.contains("tokens")).toBe(true);
    expect(link.target).toBe("_blank");
    expect(link.rel).toBe("noopener");
    expect(link.textContent).toBe("Buy me tokens");
    const [icon, words] = link.children;
    expect(icon?.tagName).toBe("SVG");
    expect(icon?.getAttribute("aria-hidden")).toBe("true");
    expect(words?.tagName).toBe("#TEXT");
    // One line a page, not one a panel: it sits beside the panels, so it
    // stays put while they slide, and a repaint does not add another.
    expect(link.parent?.classList.contains("landing")).toBe(true);
    page.setPanel("credits");
    page.setView(landingModel({ desktop: false, host: "darwin-arm64", latest: null, quality: { choice: "auto", auto: null, override: null, stored: true, modes: HIKE_MODES } }));
    expect(doors(doc.body)).toHaveLength(1);
  });

  it("draws the sprite from the pixel map, one crisp path a colour, in the icon's ten colours", () => {
    const { doc } = title();
    const icon = doors(doc.body)[0]!.querySelector("svg")!;
    expect(icon.getAttribute("viewBox")).toBe("0 0 32 22");
    expect(icon.getAttribute("shape-rendering")).toBe("crispEdges");
    expect(TOKENS_PIXELS).toHaveLength(22);
    for (const row of TOKENS_PIXELS) expect(row).toHaveLength(32);
    expect(Object.values(TOKENS_PALETTE)).toEqual([
      "#6b1113", "#e5484d", "#b32d33", "#ff7a80", "#ffd6d8",
      "#7a5600", "#f0c040", "#c8962a", "#ffe08a", "#fff7d6",
    ]);
    const paths = icon.querySelectorAll("path");
    expect(paths.map((p) => p.getAttribute("fill"))).toEqual(Object.values(TOKENS_PALETTE));
    // Each path's runs cover exactly the pixels of its colour.
    const letters = Object.keys(TOKENS_PALETTE);
    paths.forEach((path, i) => {
      const covered = new Set<string>();
      for (const [, x, y, w] of (path.getAttribute("d") ?? "").matchAll(/M(\d+) (\d+)h(\d+)v1h-\d+z/g)) {
        for (let dx = 0; dx < Number(w); dx++) covered.add(`${Number(x) + dx},${y}`);
      }
      const want = new Set<string>();
      TOKENS_PIXELS.forEach((row, y) => [...row].forEach((c, x) => c === letters[i] && want.add(`${x},${y}`)));
      expect(covered).toEqual(want);
    });
  });

  const sheetOf = (container: StandInElement): string => container.descendants().find((el) => el.tagName === "STYLE")!.textContent;

  it("stands at the bottom centre, small, with 44 px to touch, and leaves on Settings and Credits", () => {
    const sheet = sheetOf(title().container);
    const line = sheet.slice(sheet.indexOf(".landing a.tokens {"), sheet.indexOf("}", sheet.indexOf(".landing a.tokens {")));
    expect(line).toContain("left: 50%; bottom: calc(10px + env(safe-area-inset-bottom, 0px)); transform: translateX(-50%);");
    expect(line).toContain("font-size: 12px;");
    expect(line).toContain("line-height: 16px;");
    expect(sheet).toContain('.landing a.tokens::after { content: ""; position: absolute; left: -12px; right: -12px; bottom: -10px; height: 44px; }');
    expect(sheet).toContain(".landing:is(.show-settings, .show-credits) > a.tokens {");
  });

  it("caps the title screen's roster beside the line, lifts it over the line where they would share a row, and ends a long name in an ellipsis", () => {
    const sheet = sheetOf(title().container);
    expect(sheet).toMatch(/@media \(min-width: 720px\) \{\s*body \.roster \{ max-width: min\(22rem, calc\(50vw - 6\.5rem\)\); \}/);
    expect(sheet).toMatch(/@media \(max-width: 719px\) \{\s*body \.roster \{ bottom: calc\(36px \+ env\(safe-area-inset-bottom, 0px\)\); \}/);
    expect(sheet.match(/body \.roster \{ bottom:/g)).toHaveLength(1);
    expect(sheet).toContain("body .roster li .name { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }");
    expect(sheet).not.toContain("--tokens-band");
    expect(sheet).not.toContain("--roster-cap");
  });

  /** What the sheet holds under one media query. */
  const under = (sheet: string, query: string): string =>
    sheet.split(`@media ${query} {`).slice(1).map((rest) => rest.slice(0, rest.indexOf("\n  }"))).join("\n");

  it("stacks the line over the party box, so that the whole 44 px can be touched", () => {
    const sheet = sheetOf(title().container);
    const line = sheet.slice(sheet.indexOf(".landing a.tokens {"), sheet.indexOf("}", sheet.indexOf(".landing a.tokens {")));
    // The roster is at 20 (the engine's roster.ts).
    expect(line).toContain("z-index: 21;");
  });

  it("runs the home panel down to the line in a low window only where the party box is capped to the corner", () => {
    const sheet = sheetOf(title().container);
    // As specific as the narrow, short window's rule, which these two override.
    expect(under(sheet, "(min-width: 481px) and (max-height: 480px)")).toContain(".landing:has(> .games-link) .panel.home { top: 0; padding-top: 0.5rem; padding-bottom: 0; }");
    expect(under(sheet, "(min-width: 481px) and (max-height: 420px)")).toContain(".landing:has(> .games-link) .panel.home { bottom: calc(36px + env(safe-area-inset-bottom, 0px)); }");
  });

  it("bounds the party box of a low window under the sentence, and lets it scroll", () => {
    const sheet = sheetOf(title().container);
    expect(under(sheet, "(min-width: 481px) and (max-height: 420px)")).toContain(
      "body .roster { max-height: calc(50dvh - 26px - env(safe-area-inset-bottom, 0px)); overflow-y: auto; }",
    );
    // From 720 px it stands 24 px lower, and the sentence is never more than two lines.
    expect(under(sheet, "(min-width: 720px) and (max-height: 420px)")).toContain("body .roster { max-height: calc(50dvh + 8px - env(safe-area-inset-bottom, 0px)); }");
  });

  it("closes Settings up in a low window, so that Back ends over the party box", () => {
    const sheet = sheetOf(title().container);
    expect(under(sheet, "(max-height: 480px)")).toContain(".landing .panel.settings { gap: 0.4rem; }");
    expect(under(sheet, "(max-height: 480px)")).toContain(".landing .panel.settings button { margin-top: 0; }");
    // A little taller, where the party box stands under the buttons, the home panel closes up too, for Credits.
    expect(under(sheet, "(min-width: 481px) and (max-width: 719px) and (min-height: 421px) and (max-height: 520px)")).toContain(".landing .panel.home { gap: 0.4rem; }");
  });

  it("ends the panels over the party box where it stands under their buttons", () => {
    const sheet = sheetOf(title().container);
    expect(under(sheet, "(min-width: 481px) and (max-width: 719px) and (min-height: 421px)")).toContain(
      ".landing .panel:is(.settings, .credits) { bottom: calc(var(--roster-height, 0px) + 36px + env(safe-area-inset-bottom, 0px)); }",
    );
    expect(under(sheet, "(min-width: 481px) and (max-width: 719px) and (min-height: 421px) and (max-height: 729px)")).toContain(
      ".landing .panel.home { bottom: calc(var(--roster-height, 0px) + 36px + 0.75rem + env(safe-area-inset-bottom, 0px)); padding-bottom: 0; }",
    );
  });

  it("starts Credits under the sound button where its list would reach it, and wraps a long file name", () => {
    const sheet = sheetOf(title().container);
    expect(under(sheet, "(max-width: 719px) and (max-height: 729px)")).toContain(".landing .panel.credits { top: calc(58px + env(safe-area-inset-top, 0px)); }");
    // Where they keep left of the party box, they keep right of the sound button too: no height to spare there.
    expect(under(sheet, "(min-width: 481px) and (max-width: 719px) and (max-height: 420px)")).toContain("left: calc(6.5rem + env(safe-area-inset-left, 0px));");
    expect(under(sheet, "(min-width: 481px) and (max-width: 567px) and (max-height: 420px)")).toContain("left: 0; top: calc(58px + env(safe-area-inset-top, 0px));");
    expect(sheet.slice(sheet.indexOf(".landing ul.credits {"), sheet.indexOf("}", sheet.indexOf(".landing ul.credits {")))).toContain("overflow-wrap: anywhere;");
  });

  it("gives Play alone the extra margin of a low window, so that Join stays level with its field", () => {
    const sheet = sheetOf(title().container);
    expect(under(sheet, "(max-height: 480px)")).toContain(".landing .panel.home #create { margin-top: 0.5rem; }");
    expect(sheet).not.toContain("button:not(.secondary)");
  });

  it("leaves with the title screen: a hike's HUD carries none", () => {
    const { doc, container } = title();
    // The route change into a hike clears the container (shell.ts) before the HUD is built.
    container.replaceChildren();
    const hud = createHud(asHtml(container), { onPause: () => {} });
    hud.setPause({ key: "Esc" });
    expect(doors(doc.body)).toHaveLength(0);
    expect(container.descendants().some((el) => el.classList.contains("tokens"))).toBe(false);
    hud.dispose();
  });
});
