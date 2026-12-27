import { isNewer, type DesktopRelease, type Platform } from "@csarkosh/engine/net/desktopRelease";
import { HIKE_MODES } from "./gameMode.js";
import { settingsModel, type SettingsInput, type SettingsView } from "@csarkosh/engine/game/settings";

export const WAITING_FOR_HOST = "Waiting for the host…";

export type LandingInput = {
  desktop: boolean;
  /** Which build this machine runs, or would: picks the desktop app's update. */
  host: Platform | "other";
  /** The desktop app's own version, read from its user agent; undefined on the web. */
  appVersion?: string;
  /** Parsed latest.json, or null while loading or when unavailable. */
  latest: DesktopRelease | null;
  /** A failed join attempt, reported inline under the join field. */
  joinError?: string;
  /** In a lobby someone else hosts. Followers do not start games or join
   * other lobbies; the host's navigation carries them. */
  follower?: boolean;
  /** Play was pressed and the world is about to build: the button says so
   * and takes no second press. */
  launching?: boolean;
  /** The graphics setting for the Settings panel: the player's choice, Auto's
   * pick once the GPU's signals are in, `?tier=`, and whether the browser keeps
   * the choice. Auto, with nothing known, when absent. */
  quality?: Omit<SettingsInput, "context" | "running" | "selectionTier" | "applying" | "error">;
  /** A line left for the landing by the hike that just ended, shown once. */
  notice?: string;
};

/** Which panel is showing. The route decides; see shell.ts. */
export type LandingPanel = "home" | "settings" | "credits";

const LANDING_PANELS: readonly LandingPanel[] = ["home", "settings", "credits"];

/**
 * What moving between panels does to the keyboard, as data. Every panel but
 * the one showing is inert: the panels are only slid and faded out of sight,
 * and without this Tab and a screen reader still reached them, where
 * Settings' choices would change the setting unseen. Focus goes into a panel
 * as it opens and back to its entry on the home panel as it closes; a page
 * load (`previous` null) moves nothing.
 */
export function landingPanelFocus(
  previous: LandingPanel | null,
  next: LandingPanel,
): { inert: LandingPanel[]; focus: { into: LandingPanel } | { entry: LandingPanel } | null } {
  const inert = LANDING_PANELS.filter((panel) => panel !== next);
  if (previous === null || previous === next) return { inert, focus: null };
  if (next !== "home") return { inert, focus: { into: next } };
  return { inert, focus: { entry: previous } };
}

export type LandingView = {
  /** The primary action. Absent for a follower, who gets `waiting` instead.
   * `busy` while the game it started is loading: disabled, with a label that
   * says so, because the build that follows blocks the page for a second or
   * more and a button that changed nothing reads as a missed tap. */
  play?: { label: string; busy?: boolean };
  waiting?: string;
  /** Always present: the CC-BY assets' credit has to be reachable from every
   * build, web and desktop alike, so this is not conditional on anything. */
  credits: { label: string };
  /** Always present, for a follower too: the setting is the player's own. */
  settings: { label: string };
  /** The Settings panel's content. */
  settingsPage: SettingsView;
  /** The way back to all the games and the account's circle, at the title's top corners. On the web alone: the
   * desktop app's window has no way back from another page. */
  corners?: true;
  /** Why the last hike ended, when it ended on its own. */
  notice?: string;
  join?: { placeholder: string; error?: string };
  versionLabel?: string;
  update?: { url: string; label: string };
};

/**
 * What the landing page shows, as data. The client has no DOM tests, so every
 * decision — Play or the waiting line, the join form, the update link — is made
 * here where vitest can reach it, and `renderLanding` only paints the result.
 */
export function landingModel(input: LandingInput): LandingView {
  const quality = input.quality ?? { choice: "auto", auto: null, override: null, stored: true, modes: HIKE_MODES };
  const view: LandingView = {
    credits: { label: "Credits" },
    settings: { label: "Settings" },
    settingsPage: settingsModel({ context: "title", ...quality }),
  };
  if (input.notice !== undefined) view.notice = input.notice;
  if (input.follower) view.waiting = WAITING_FOR_HOST;
  else view.play = input.launching ? { label: "Loading…", busy: true } : { label: "Play" };

  if (!input.desktop) {
    view.corners = true;
    return view;
  }

  if (!input.follower) view.join = { placeholder: "Paste an invite link or lobby id", error: input.joinError };
  if (input.appVersion) view.versionLabel = `v${input.appVersion}`;
  // A shell only ever updates itself: no build for the platform it runs on,
  // no banner.
  const own = input.host === "other" ? undefined : input.latest?.platforms[input.host];
  if (input.latest && own && input.appVersion && isNewer(input.latest.version, input.appVersion)) {
    view.update = { url: own.url, label: `Day Hike v${input.latest.version} is available — Download` };
  }
  return view;
}
