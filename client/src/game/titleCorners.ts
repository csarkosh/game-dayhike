/**
 * The pieces at the top corners of the title screen: the way back to the page that lists all the games, and the box the
 * account's circle is drawn in. Both go into the title's `.landing` element, after its panels, so that the keyboard and a
 * controller reach every button of the title first. Their sheet stays on the page once a title has been made. The
 * sister game's `titleCorners.ts` is the same pieces, in its languages: change one, change both. Day Hike's alone, and
 * not to be lost in a copy: the sheet's sound button rules (the sister has its glide from its page's own sheet), with
 * their 150 ms wait off to Settings or Credits, and the link's and the box's 150 ms late arrival (`@starting-style`).
 */

/** What the account site's script offers: `mark` draws the circle into `slot` and keeps it current. */
export type AccountScript = { mark(title: string, slot: HTMLElement): void };
export const ACCOUNT_SCRIPT = "https://accounts.csarko.sh/v1/account.js";
/** Day Hike's name at the account site. */
const ACCOUNT_TITLE = "dayhike";

/** The rules, exported so a test can read them without a DOM. */
export const TITLE_CORNERS_STYLE = `
  .landing > .games-link, .landing > .acct-slot {
    position: absolute; z-index: 3; top: calc(14px + env(safe-area-inset-top, 0px)); height: 44px; box-sizing: border-box;
    transition: opacity 200ms cubic-bezier(0.05, 0.7, 0.1, 1) 150ms, visibility 0s, background 80ms ease-out;
  }
  .landing > .games-link {
    left: calc(14px + env(safe-area-inset-left, 0px)); display: flex; align-items: center; gap: 9px; padding: 0 17px 0 15px;
    white-space: nowrap; color: #fff; text-decoration: none; font: 500 15px/1 system-ui, sans-serif; opacity: 0.92;
    background: rgba(16, 16, 20, 0.72); border: 1px solid rgba(255, 255, 255, 0.18); border-radius: 22px; backdrop-filter: blur(4px);
  }
  .games-link .chevron { box-sizing: border-box; width: 8px; height: 8px; border: solid currentColor; border-width: 0 0 2px 2px; transform: rotate(45deg); }
  .landing > .games-link:hover { background: rgba(48, 48, 56, 0.85); }
  .landing > .games-link:focus-visible { outline: 2px solid var(--btn-edge-lit); outline-offset: 3px; }
  .landing > .acct-slot {
    right: calc(14px + env(safe-area-inset-right, 0px)); display: grid; width: 44px;
    --acct-ink: #fff; --acct-ground: rgba(16, 16, 20, 0.72);
  }
  .landing > .acct-slot:empty { pointer-events: none; }
  /* A title made again after play is put in the page with its corners, where no transition runs by itself. Then, and
     back from Settings, they arrive 150 ms late, when the sound button gliding down has cleared the link's place. */
  @starting-style {
    .landing > .games-link, .landing > .acct-slot { opacity: 0; }
  }
  /* Settings and Credits are the title's other panels: both corners leave with the home panel's buttons. */
  .landing:is(.show-settings, .show-credits) > :is(.games-link, .acct-slot) {
    opacity: 0; visibility: hidden;
    transition: opacity 150ms cubic-bezier(0.3, 0, 0.8, 0.15), visibility 0s linear 150ms;
  }
  /* The sound button stands under the link on the title's home panel, and glides there and back. The page's own button
     has no movement of its own, so it is given here, with the rest of what the engine gives it. */
  body:has(.landing:not(.show-settings, .show-credits) > .games-link) .mute { top: calc(68px + env(safe-area-inset-top, 0px)); }
  body .mute { transition: top 300ms cubic-bezier(0.2, 0, 0, 1), opacity 120ms ease-out, background 80ms ease-out; }
  /* Off to Settings or Credits it starts up once the link has faded, and so does not pass over it. */
  @media (prefers-reduced-motion: no-preference) {
    body:has(.landing:is(.show-settings, .show-credits) > .games-link) .mute { transition-delay: 150ms, 0s, 0s; }
  }
  @media (prefers-reduced-motion: reduce) {
    .landing > :is(.games-link, .acct-slot), .landing:is(.show-settings, .show-credits) > :is(.games-link, .acct-slot) { transition: none; }
    body .mute { transition: opacity 120ms ease-out, background 80ms ease-out; }
  }
`;

/** The pages that have the sheet, and listen for their own return. */
const sheeted = new WeakSet<Document>();

function installSheet(): void {
  if (sheeted.has(document)) return;
  sheeted.add(document);
  const style = document.createElement("style");
  style.id = "title-corners";
  style.textContent = TITLE_CORNERS_STYLE;
  // The stand-in document of the tests has no head.
  (document.head ?? document.body).append(style);
  window.addEventListener("pageshow", startAfresh);
}

/**
 * The browser's Back or Forward can bring a page back whole from memory, as it was left (by Games, by Back itself, by the address
 * bar), but the party's connection ended when it was left: so a title that comes back so starts afresh. A hike in play is left as it is.
 */
function startAfresh(event: PageTransitionEvent): void {
  if (event.persisted && document.body.querySelector("div.landing") !== null) location.reload();
}

/** From the account site itself, so that the circle is always the one that site draws. */
const accountScript = (): Promise<AccountScript> => import(/* @vite-ignore */ ACCOUNT_SCRIPT) as Promise<AccountScript>;

/** The link (`a.games-link`) and the account's box (`div.acct-slot`) of the title, and the sheet both need, put into the head once. */
export function titleCorners(load: () => Promise<AccountScript | null> = accountScript): { games: HTMLAnchorElement; account: HTMLDivElement } {
  installSheet();

  const games = document.createElement("a");
  games.className = "games-link";
  games.href = "/";
  // A title shown in a frame still leads the whole window there.
  games.target = "_top";
  const chevron = document.createElement("span");
  chevron.className = "chevron";
  chevron.setAttribute("aria-hidden", "true");
  const word = document.createElement("span");
  word.textContent = "Games";
  games.append(chevron, word);

  const account = document.createElement("div");
  account.className = "acct-slot";
  // Nothing waits for the script. Where it does not come, or fails, the box stays empty and the title is as complete.
  void load()
    .then((script) => script?.mark(ACCOUNT_TITLE, account))
    .catch(() => undefined);

  return { games, account };
}
