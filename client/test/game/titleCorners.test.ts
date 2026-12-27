import { afterEach, describe, expect, it, vi } from "vitest";
import { asHtml, installStandInDom } from "@csarkosh/engine/testing/standInDom";
import { titleCorners, TITLE_CORNERS_STYLE, type AccountScript } from "../../src/game/titleCorners.js";

/** A stand-in page with a head, which the shared one has not. */
function page() {
  const doc = installStandInDom();
  const head = doc.createElement("head");
  Object.assign(doc, { head });
  return { doc, head };
}

/** Past the account script's arrival, and anything it did. */
const settled = (): Promise<unknown> => new Promise((r) => setTimeout(r));
const noScript = async (): Promise<null> => null;

describe("the way back to all the games", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("leads to all the games, in the whole window, a chevron before the word", () => {
    page();
    const { games } = titleCorners(noScript);
    expect([games.tagName, games.getAttribute("href") ?? games.href, games.target]).toEqual(["A", "/", "_top"]);
    expect(games.className).toBe("games-link");
    expect(games.textContent).toBe("Games");
    expect(games.children[0]!.getAttribute("aria-hidden")).toBe("true");
  });

  it("starts a title afresh however it was left, when the page is brought back whole", () => {
    const { doc } = page();
    const reload = vi.fn();
    vi.stubGlobal("location", { reload });
    const show = (persisted: boolean): void => doc.window.fire({ type: "pageshow", persisted } as never);
    const root = doc.createElement("div");
    root.className = "landing";
    doc.body.append(root);
    // Two titles made, one listener: Games is not pressed, as for the browser's own Back.
    titleCorners(noScript);
    titleCorners(noScript);
    show(false);
    expect(reload).not.toHaveBeenCalled();
    show(true);
    expect(reload).toHaveBeenCalledTimes(1);
    // The title gone, in play: the hike is not thrown away, also after Games was opened in another tab.
    titleCorners(noScript).games.click();
    root.remove();
    show(true);
    expect(reload).toHaveBeenCalledTimes(1);
  });
});

describe("the account's circle", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("has the account's circle drawn in its box, under Day Hike's id", async () => {
    page();
    const mark = vi.fn<AccountScript["mark"]>();
    const { account } = titleCorners(async () => ({ mark }));
    expect(account.className).toBe("acct-slot");
    await settled();
    expect(mark).toHaveBeenCalledExactlyOnceWith("dayhike", account);
  });

  it("does not wait for the script: the box is there, empty, at once", () => {
    page();
    const { account } = titleCorners(() => new Promise<null>(() => undefined));
    expect(asHtml(account as never).children.length).toBe(0);
  });

  it("leaves the box empty, and says nothing, where the script does not come or fails", async () => {
    page();
    const said = vi.spyOn(console, "error");
    const failing: (() => Promise<AccountScript | null>)[] = [
      noScript,
      async () => {
        throw new Error("blocked");
      },
      async () => ({
        mark() {
          throw new Error("old browser");
        },
      }),
    ];
    for (const load of failing) {
      const { account } = titleCorners(load);
      await settled(); // an unhandled rejection fails the run
      expect(account.children.length).toBe(0);
    }
    expect(said).not.toHaveBeenCalled();
    said.mockRestore();
  });
});

describe("the sheet the corners need", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("puts its sheet on the page once, however often a title is made", () => {
    const { head } = page();
    titleCorners(noScript);
    titleCorners(noScript);
    const sheets = head.children.filter((el) => el.tagName === "STYLE" && el.id === "title-corners");
    expect(sheets.map((el) => el.textContent)).toEqual([TITLE_CORNERS_STYLE]);
  });

  it("moves the sound button down on a title's home panel only", () => {
    expect(TITLE_CORNERS_STYLE).toContain("body:has(.landing:not(.show-settings, .show-credits) > .games-link) .mute { top: calc(68px + env(safe-area-inset-top, 0px)); }");
  });

  it("glides the sound button between its two places, and moves it at once under reduced motion", () => {
    const [moving, still] = TITLE_CORNERS_STYLE.split("@media (prefers-reduced-motion: reduce)");
    expect(moving).toContain("body .mute { transition: top 300ms cubic-bezier(0.2, 0, 0, 1), opacity 120ms ease-out, background 80ms ease-out; }");
    expect(still).toContain("body .mute { transition: opacity 120ms ease-out, background 80ms ease-out; }");
  });

  it("holds the sound button for the link's fade-out on the way to Settings and Credits, and not on the way to play", () => {
    const [moving] = TITLE_CORNERS_STYLE.split("@media (prefers-reduced-motion: reduce)");
    // Only while a title shows one of the two: with the title gone, or back on the home panel, it moves at once.
    expect(moving).toContain(
      "@media (prefers-reduced-motion: no-preference) {\n    body:has(.landing:is(.show-settings, .show-credits) > .games-link) .mute { transition-delay: 150ms, 0s, 0s; }\n  }",
    );
  });

  it("takes the link and the box away on Settings and Credits, after a fade, and moves nothing under reduced motion", () => {
    const [moving, still] = TITLE_CORNERS_STYLE.split("@media (prefers-reduced-motion: reduce)");
    expect(moving).toContain(".landing:is(.show-settings, .show-credits) > :is(.games-link, .acct-slot)");
    expect(moving).toContain("visibility: hidden");
    expect(still).toContain(".landing > :is(.games-link, .acct-slot), .landing:is(.show-settings, .show-credits) > :is(.games-link, .acct-slot) { transition: none; }");
  });

  it("fades the link and the box in, once the sound button has glided clear of their place", () => {
    // Put in the page with a title, or back from Settings: the same 200 ms, 150 ms late.
    expect(TITLE_CORNERS_STYLE).toContain("transition: opacity 200ms cubic-bezier(0.05, 0.7, 0.1, 1) 150ms, visibility 0s, background 80ms ease-out;");
    const start = "@starting-style {\n    .landing > .games-link, .landing > .acct-slot { opacity: 0; }\n  }";
    // After the rule that gives the link its opacity, which it has to win over.
    expect(TITLE_CORNERS_STYLE.indexOf(start)).toBeGreaterThan(TITLE_CORNERS_STYLE.indexOf("opacity: 0.92;"));
  });

  it("lets no press into the box while it is empty", () => {
    expect(TITLE_CORNERS_STYLE).toContain(".landing > .acct-slot:empty { pointer-events: none; }");
  });
});
