import { describe, it, expect, afterEach, vi } from "vitest";
import { HIKE_MODES } from "../../src/game/gameMode.js";
import { renderLanding } from "../../src/game/landing.js";
import { WAITING_FOR_HOST, landingModel, landingPanelFocus, type LandingInput } from "../../src/game/landingModel.js";
import { asHtml, installStandInDom } from "@csarkosh/engine/testing/standInDom";

const MAC = {
  url: "https://storage.googleapis.com/fps-csarko-downloads/desktop/DayHike-1.2.0-arm64.dmg",
  sha256: "a".repeat(64),
  size: 148_400_000,
};
const WIN = {
  url: "https://storage.googleapis.com/fps-csarko-downloads/desktop/DayHike-Setup-1.2.0-x64.exe",
  sha256: "b".repeat(64),
  size: 118_000_000,
};
const latest = { version: "1.2.0", platforms: { "darwin-arm64": MAC, "win32-x64": WIN } };

describe("landingModel on the web", () => {
  it("offers Play, Settings and Credits and no downloads, before the release is known and after", () => {
    for (const release of [null, latest]) {
      const view = landingModel({ desktop: false, host: "darwin-arm64", latest: release });
      expect(view.play).toEqual({ label: "Play" });
      expect(view.settings).toEqual({ label: "Settings" });
      expect(view.credits).toEqual({ label: "Credits" });
      expect(view).not.toHaveProperty("downloadsPage");
      expect(view.waiting).toBeUndefined();
      expect(view.join).toBeUndefined();
      expect(view.versionLabel).toBeUndefined();
      expect(view.update).toBeUndefined();
    }
  });
  it("replaces Play with a waiting line for a lobby follower", () => {
    const view = landingModel({ desktop: false, host: "other", latest: null, follower: true });
    expect(view.play).toBeUndefined();
    expect(view.waiting).toBe(WAITING_FOR_HOST);
  });
});

describe("landingModel on desktop", () => {
  it("shows the join field and version", () => {
    const view = landingModel({ desktop: true, host: "darwin-arm64", appVersion: "1.2.0", latest });
    expect(view.play).toEqual({ label: "Play" });
    expect(view.credits).toEqual({ label: "Credits" });
    expect(view.join).toEqual({ placeholder: "Paste an invite link or lobby id", error: undefined });
    expect(view.versionLabel).toBe("v1.2.0");
  });
  it("offers an update for its own platform only when latest is strictly newer", () => {
    expect(landingModel({ desktop: true, host: "darwin-arm64", appVersion: "1.2.0", latest }).update).toBeUndefined();
    expect(landingModel({ desktop: true, host: "win32-x64", appVersion: "1.1.9", latest }).update).toEqual({
      url: WIN.url,
      label: "Day Hike v1.2.0 is available — Download",
    });
    expect(landingModel({ desktop: true, host: "darwin-arm64", appVersion: "1.1.9", latest }).update?.url).toBe(MAC.url);
    const macOnly = { version: "1.2.0", platforms: { "darwin-arm64": MAC } };
    expect(landingModel({ desktop: true, host: "win32-x64", appVersion: "1.1.9", latest: macOnly }).update).toBeUndefined();
    expect(landingModel({ desktop: true, host: "darwin-arm64", appVersion: "1.1.9", latest: null }).update).toBeUndefined();
    expect(landingModel({ desktop: true, host: "darwin-arm64", latest }).update).toBeUndefined();
  });
  it("reports a join error inline", () => {
    const view = landingModel({
      desktop: true,
      host: "darwin-arm64",
      appVersion: "1.2.0",
      latest: null,
      joinError: "Not an invite.",
    });
    expect(view.join?.error).toBe("Not an invite.");
  });
  it("hides the join field and Play from a follower", () => {
    const view = landingModel({ desktop: true, host: "darwin-arm64", appVersion: "1.2.0", latest: null, follower: true });
    expect(view.play).toBeUndefined();
    expect(view.join).toBeUndefined();
    expect(view.waiting).toBe(WAITING_FOR_HOST);
  });
});

describe("landingModel while a game is launching", () => {
  it("turns Play into a disabled Loading… the moment it is pressed", () => {
    const view = landingModel({ desktop: false, host: "darwin-arm64", latest: null, launching: true });
    expect(view.play).toEqual({ label: "Loading…", busy: true });
  });

  it("leaves a follower's waiting line alone", () => {
    const view = landingModel({ desktop: false, host: "darwin-arm64", latest: null, follower: true, launching: true });
    expect(view.play).toBeUndefined();
    expect(view.waiting).toBe(WAITING_FOR_HOST);
  });
});

describe("the Settings entry", () => {
  it("is on every build, for a follower too, and carries the title screen's Settings page", () => {
    const inputs = [
      { desktop: false, host: "darwin-arm64" as const, latest: null },
      { desktop: true, host: "win32-x64" as const, latest: null, appVersion: "1.2.0" },
      { desktop: false, host: "darwin-arm64" as const, latest: null, follower: true },
    ];
    for (const input of inputs) {
      const view = landingModel(input);
      expect(view.settings).toEqual({ label: "Settings" });
      expect(view.settingsPage.heading).toBe("Settings");
      expect(view.settingsPage.choices.map((c) => c.selected)).toEqual([true, false, false, false]);
    }
  });

  it("paints the player's choice and Auto's pick on the Settings page", () => {
    const view = landingModel({
      desktop: false, host: "darwin-arm64", latest: null,
      quality: { choice: "low", auto: { tier: "medium", probePending: false }, override: null, stored: true, modes: HIKE_MODES },
    });
    expect(view.settingsPage.choices.map((c) => c.selected)).toEqual([false, false, false, true]);
    expect(view.settingsPage.lines).toEqual(["Auto picks Medium on this computer."]);
    expect(view.settingsPage.apply).toBe(undefined);
  });
});

describe("the painted title", () => {
  afterEach(() => vi.unstubAllGlobals());

  /** Every element of the title as `renderLanding` paints it for `input`. */
  function painted(input: LandingInput) {
    const doc = installStandInDom();
    const container = doc.createElement("div");
    doc.body.append(container);
    const noop = () => {};
    renderLanding(asHtml(container), landingModel(input), {
      onCreate: noop, onJoin: noop, onSettings: noop, onChooseTier: noop,
      onChooseMode: noop, onCredits: noop, onBack: noop,
    });
    return container.descendants().filter((el) => el.tagName !== "STYLE");
  }

  it("has nothing that offers downloads, on the web or in the desktop app", () => {
    const inputs: LandingInput[] = [
      { desktop: false, host: "darwin-arm64", latest },
      { desktop: false, host: "other", latest: null },
      { desktop: true, host: "darwin-arm64", appVersion: "1.2.0", latest },
    ];
    for (const input of inputs) {
      const elements = painted(input);
      expect(elements.some((el) => el.classList.contains("panel"))).toBe(true);
      expect(elements.filter((el) => el.classList.contains("downloads") || el.classList.contains("download"))).toEqual([]);
      expect(elements.filter((el) => el.textContent.includes("Downloads"))).toEqual([]);
    }
  });

  it("still links the desktop app to its newer build", () => {
    const elements = painted({ desktop: true, host: "win32-x64", appVersion: "1.1.9", latest });
    const update = elements.filter((el) => el.tagName === "A" && el.classList.contains("update"));
    expect(update.map((el) => [(el as unknown as { href: string }).href, el.textContent])).toEqual([
      [WIN.url, "Day Hike v1.2.0 is available — Download"],
    ]);
  });
});

describe("landingPanelFocus", () => {
  it("leaves only the panel showing reachable, so no hidden control can be tabbed to or pressed", () => {
    expect(landingPanelFocus(null, "home").inert).toEqual(["settings", "credits"]);
    expect(landingPanelFocus("home", "settings").inert).toEqual(["home", "credits"]);
    expect(landingPanelFocus("home", "credits").inert).toEqual(["home", "settings"]);
  });

  it("takes focus into a panel as it opens and back to its entry as it closes, and not on a page load", () => {
    expect(landingPanelFocus("home", "settings").focus).toEqual({ into: "settings" });
    expect(landingPanelFocus("settings", "home").focus).toEqual({ entry: "settings" });
    expect(landingPanelFocus("credits", "home").focus).toEqual({ entry: "credits" });
    expect(landingPanelFocus(null, "settings").focus).toBe(null);
    expect(landingPanelFocus("home", "home").focus).toBe(null);
  });
});

describe("the landing's notice", () => {
  it("shows a notice left by a hike that ended, and nothing without one", () => {
    expect(landingModel({ desktop: false, host: "darwin-arm64", latest: null, notice: "The graphics could not be restarted." }).notice)
      .toBe("The graphics could not be restarted.");
    expect(landingModel({ desktop: false, host: "darwin-arm64", latest: null }).notice).toBe(undefined);
  });
});
