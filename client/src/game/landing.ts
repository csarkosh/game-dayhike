/** Shares the pause menu's visual language: same ground, type, and buttons. */
const STYLE = `
  .landing-bg {
    position: absolute; inset: 0; width: 100%; height: 100%;
    object-fit: cover;
    /* A 2 px blur: the world reads, the title and buttons stay in front.
       Blur samples past the edges; scaling hides the resulting bright rim. */
    filter: blur(2px);
    transform: scale(1.03);
    /* Hidden until ready: the page background shows through meanwhile, the
       dark grey the still settles into. */
    opacity: 0;
  }
  /* The transition lives on the revealed state, not on the base rule: the
     still enters the DOM before this stylesheet does, so a transition there
     would animate the initial 1 -> 0 and fade it out in view. */
  .landing-bg.ready { opacity: 1; transition: opacity 900ms ease-in; }
  /* The loop behind the still, shown once it can play through: the still
     fades off it, the loop's first frame and the still being one picture. */
  .landing-bg.ready.gone { opacity: 0; transition: opacity 500ms ease-out; }
  .landing-loop {
    position: absolute; inset: 0; width: 100%; height: 100%;
    object-fit: cover; filter: blur(2px); transform: scale(1.03);
  }
  .landing {
    /* The positioning context for the two panels below; they carry the layout
       and the scrolling, because each panel is now the box that holds the
       content a short viewport has to scroll. */
    position: relative; height: 100%;
    /* Translucent vignette over the still; reads as the old flat #101014
       when no still ships and nothing is behind it. */
    background: radial-gradient(
      ellipse at center,
      rgba(16, 16, 20, 0.35) 0%,
      rgba(16, 16, 20, 0.78) 100%
    );
    font-family: ui-monospace, monospace; color: #fff;

    /* The cold cast every control on this screen is drawn in. pauseMenu.ts and
       roster.ts carry the same tokens, deliberately repeated rather than
       shared: each renderer owns exactly one STYLE literal, and the pale slab
       these replace was already written out in all three. Change one, change
       all three. */
    --btn-sheen: linear-gradient(rgba(226, 236, 236, 0.16), rgba(198, 222, 222, 0));
    --btn-fill: rgba(198, 222, 222, 0.10);
    --btn-fill-lit: rgba(214, 234, 234, 0.20);
    --btn-fill-hit: rgba(230, 244, 244, 0.32);
    --btn-edge: rgba(198, 222, 222, 0.30);
    --btn-edge-lit: rgba(214, 234, 234, 0.58);
    --btn-rim: inset 0 1px 0 rgba(226, 236, 236, 0.30);
    --btn-bloom: rgba(198, 222, 222, 0.24);
    /* The filled variant, for the one control that outranks the page. */
    --btn-solid: rgba(214, 234, 234, 0.48);
    --btn-solid-lit: rgba(232, 248, 248, 0.68);
    --btn-solid-hit: rgba(242, 253, 253, 0.86);
  }
  /* Two panels in the same box: home slides out to the left as credits slides
     in from the right, and back reverses it. Both are absolutely positioned
     so the swap never shifts layout. */
  /* Each panel scrolls itself. index.html hides the document's overflow, so a
     viewport too short for a panel's content — a phone held sideways — would
     clip it with nothing to scroll. A panel is exactly one viewport tall
     (inset: 0 on a full-height parent) and takes the overflow, and the safe
     keyword keeps the centred layout wherever there is room while falling back
     to flex-start when there is not, so the top stays reachable rather than
     scrolled off. (No backticks in here: this is a template literal.) */
  .landing .panel {
    position: absolute; inset: 0;
    display: flex; flex-direction: column; align-items: center;
    justify-content: safe center; gap: 0.75rem;
    overflow-y: auto; box-sizing: border-box; padding: 1rem 0;
    transition: opacity 240ms ease-out, transform 240ms ease-out;
  }
  .landing .panel.home { opacity: 1; transform: translateX(0); }
  .landing.show-credits .panel.home, .landing.show-settings .panel.home {
    opacity: 0; transform: translateX(-24px); pointer-events: none;
  }
  .landing .panel.credits, .landing .panel.settings {
    opacity: 0; transform: translateX(24px); pointer-events: none;
  }
  .landing.show-credits .panel.credits, .landing.show-settings .panel.settings {
    opacity: 1; transform: translateX(0); pointer-events: auto;
  }
  .landing .panel.credits h2, .landing .panel.settings h2 {
    margin: 0; font-size: 1.4rem; letter-spacing: 0.1em; text-transform: uppercase;
  }
  /* The list scrolls, and at 1080p it shows about half of itself. macOS draws
     overlay scrollbars — nothing at all until something scrolls — so there was
     no cue that the rest existed, and the rows a licence actually REQUIRES were
     among the ones below the fold, so credits.ts now floats those to the top
     as well. The cue that does the work is the soft fade at
     the bottom edge, which reads as "this continues"; the trailing padding is
     what it eats when the list is scrolled to its end, so the last credit is
     never the thing being faded out. The scrollbar-width and scrollbar-gutter
     properties are asked for as well, but they are a REQUEST: macOS draws overlay
     scrollbars that ignore both and stay invisible until something scrolls, and
     that is the OS's call, not ours. Verified at 1920x1080 — the fade is
     present, the scrollbar is not. */
  .landing ul.credits {
    list-style: none; margin: 0; padding: 0 1rem 1.5rem; max-width: 40rem; max-height: 60vh;
    overflow-y: auto; font-size: 0.85rem; line-height: 1.6; color: rgba(255, 255, 255, 0.75);
    scrollbar-width: thin; scrollbar-gutter: stable;
    /* A recording's long file name breaks, or the list is wider than a phone. */
    overflow-wrap: anywhere;
    scrollbar-color: rgba(255, 255, 255, 0.35) transparent;
    -webkit-mask-image: linear-gradient(to bottom, #000 calc(100% - 1.5rem), transparent 100%);
    mask-image: linear-gradient(to bottom, #000 calc(100% - 1.5rem), transparent 100%);
  }
  .landing ul.credits a { color: rgba(255, 255, 255, 0.9); text-decoration: underline; text-underline-offset: 0.2em; }
  /* The list is a tab stop (credits.ts sets tabIndex) so it can be scrolled
     from the keyboard; that stop has to be visible when it is reached. */
  .landing ul.credits:focus-visible { outline: 1px solid rgba(255, 255, 255, 0.5); outline-offset: 4px; }
  /* Secondary: the same slab as the pause menu's, hollow rather than filled,
     so Play keeps the only solid shape on the screen. */
  .landing button.secondary {
    margin-top: 0.25rem; padding: 0.4rem 1.25rem; font-size: 0.85rem; color: #eaf1f1;
    background-image: var(--btn-sheen); background-color: var(--btn-fill);
    border-color: var(--btn-edge);
    box-shadow: var(--btn-rim), 0 0 0 rgba(198, 222, 222, 0);
  }
  .landing button.secondary:hover:not(:disabled) {
    background-color: var(--btn-fill-lit); border-color: var(--btn-edge-lit);
    box-shadow: var(--btn-rim), 0 0 14px var(--btn-bloom);
  }
  .landing button.secondary:active:not(:disabled) {
    background-color: var(--btn-fill-hit); border-color: var(--btn-edge-lit);
    box-shadow: var(--btn-rim), 0 0 6px var(--btn-bloom);
  }
  .landing h1 {
    margin: 0 0 0.25rem; font-size: 2rem; font-weight: 600;
    letter-spacing: 0.12em; text-transform: uppercase;
  }
  .landing p {
    margin: 0; max-width: 32rem; text-align: center;
    /* Alpha lives in the colour rather than in the opacity property: the
       emphasised span below has to reach full white, and a parent opacity
       would cap it. */
    color: rgba(255, 255, 255, 0.62);
    /* Display copy: balance the rag rather than filling line one greedily. */
    text-wrap: balance;
  }
  /* The turn in the sentence. Lifted above the innocent opening it
     interrupts, but by cast rather than by weight: a cold tint, letters drawn
     slightly apart, and a pale bloom that reads as mist-light caught on the
     words. The second, dark shadow is the legibility floor — the backdrop
     brightens and darkens as the camera pans. */
  .landing .dread {
    color: #dbe2e2; font-weight: 500; letter-spacing: 0.05em;
    /* An explicit angle rather than plain italic: a true mono italic lands
       near 14 degrees, which reads as quotation. A quarter of that is felt
       before it is seen. */
    font-style: oblique 4deg;
    text-shadow:
      0 0 14px rgba(198, 222, 222, 0.55),
      0 2px 8px rgba(0, 0, 0, 0.85);
    animation: dread-breathe 7s ease-in-out infinite;
  }
  /* Slow and shallow: the phrase should seem to surface and recede in the
     fog, never to blink. */
  @keyframes dread-breathe {
    0%, 100% { opacity: 0.8; }
    50% { opacity: 1; }
  }
  /* Filled with the subtitle's colour, held below its alpha: as a solid slab
     that colour reads far heavier than it does as thin monospace glyphs, and
     the button should not outshout the title. The label takes the page's
     ground colour to stay legible on it, and the border matches the fill so
     the shape reads as a slab rather than an outline with something inside.
     The fill is cold now rather than neutral white, and the rim-light along
     its top edge is what stops a flat slab reading as a sticker. */
  .landing button {
    margin-top: 1.25rem; padding: 0.6rem 2rem; font: inherit; font-size: 1rem;
    cursor: pointer; color: #0c0f11;
    /* The title's vocabulary, carried down onto the controls. */
    letter-spacing: 0.12em; text-transform: uppercase;
    /* A fixed gradient over an animated flat colour: only background-color
       moves between states, which interpolates cleanly and costs nothing,
       while the sheen keeps the slab from reading as a flat wash. */
    background-image: linear-gradient(rgba(255, 255, 255, 0.20), rgba(198, 222, 222, 0));
    background-color: var(--btn-solid);
    border: 1px solid var(--btn-solid); border-radius: 4px;
    box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.45), 0 0 0 rgba(198, 222, 222, 0);
    transition:
      background-color 160ms ease-out, border-color 160ms ease-out,
      box-shadow 160ms ease-out, transform 160ms ease-out;
  }
  .landing button:hover:not(:disabled) {
    background-color: var(--btn-solid-lit); border-color: var(--btn-solid-lit);
    /* Mist-light caught on the slab: the same bloom the dread line carries,
       at the same cold tint. */
    box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.5), 0 0 22px var(--btn-bloom);
    transform: translateY(-1px);
  }
  /* A finger gets no hover: the press itself has to show, and so does the
     wait that follows it. Faster than the rise, so the press reads as
     mechanical rather than soft. */
  .landing button:active:not(:disabled) {
    background-color: var(--btn-solid-hit); border-color: var(--btn-solid-hit);
    box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.5), 0 0 8px var(--btn-bloom);
    transform: translateY(1px);
    transition-duration: 70ms;
  }
  /* Every control here is keyboard-reachable and none of them showed focus. */
  .landing button:focus-visible { outline: 2px solid var(--btn-edge-lit); outline-offset: 3px; }
  .landing button:disabled {
    cursor: default; color: rgba(12, 15, 17, 0.7);
    background-color: rgba(214, 234, 234, 0.28); border-color: rgba(214, 234, 234, 0.28);
    box-shadow: none; transform: none;
  }
  /* Sits below the button rules on purpose: a media query carries no extra
     specificity, so these overrides win on source order alone. */
  @media (prefers-reduced-motion: reduce) {
    .landing .dread { animation: none; }
    /* Still hidden until ready — that is flash suppression, not decoration —
       but revealed without the cross-fade. */
    .landing-bg.ready { transition: none; }
    .landing .panel { transition: none; }
    /* Colour still moves under the pointer; the slab no longer does. */
    .landing button:hover:not(:disabled), .landing button:active:not(:disabled) { transform: none; }
  }
  .landing a.update {
    margin-top: 0.5rem; color: rgba(255, 255, 255, 0.85);
    text-decoration: underline; text-underline-offset: 0.2em;
  }
  .landing form.join { display: flex; gap: 0.5rem; margin-top: 1rem; }
  .landing form.join input {
    width: 24rem; max-width: 70vw; padding: 0.5rem 0.75rem; font: inherit;
    color: #fff; background: rgba(255, 255, 255, 0.08);
    border: 1px solid rgba(255, 255, 255, 0.25); border-radius: 4px;
  }
  .landing form.join button { margin-top: 0; padding: 0.5rem 1.25rem; }
  .landing .join-error { color: #ff8a7d; font-size: 0.9rem; }
  .landing .version {
    position: absolute; right: 0.75rem; bottom: 0.5rem;
    font-size: 0.75rem; color: rgba(255, 255, 255, 0.35);
  }
  /* Buy me tokens: the donate page's door, once, small at the bottom centre.
     The body copy's weight and muted colour, which stays over 4.5:1 on the
     brightest the picture gets under the vignette there, no colour of its own
     on the words: the icon is the only colour, a pixel sprite one line tall,
     on the baseline (tokens.ts). Positioned in the landing's box, not fixed,
     so it leaves with the title screen and is never there, or focusable,
     during a hike. */
  .landing a.tokens {
    position: absolute; z-index: 21; left: 50%; bottom: calc(10px + env(safe-area-inset-bottom, 0px)); transform: translateX(-50%);
    font-size: 12px; font-weight: normal; line-height: 16px;
    color: rgba(255, 255, 255, 0.62); text-decoration: none; white-space: nowrap;
    transition: opacity 200ms cubic-bezier(0.05, 0.7, 0.1, 1), visibility 0s;
  }
  /* 44 px to touch, reaching up from under the line. It stacks over the party box (z-index 20 in the engine's
     roster.ts), whose bottom 8 px it reaches are bare padding. */
  .landing a.tokens::after { content: ""; position: absolute; left: -12px; right: -12px; bottom: -10px; height: 44px; }
  /* Settings and Credits have no such line: it leaves with the home panel's buttons. */
  .landing:is(.show-settings, .show-credits) > a.tokens {
    opacity: 0; visibility: hidden;
    transition: opacity 150ms cubic-bezier(0.3, 0, 0.8, 0.15), visibility 0s linear 150ms;
  }
  @media (prefers-reduced-motion: reduce) {
    .landing > a.tokens, .landing:is(.show-settings, .show-credits) > a.tokens { transition: none; }
  }
  .landing a.tokens:hover { text-decoration: underline; text-underline-offset: 0.2em; }
  .landing a.tokens:focus-visible { outline: 2px solid var(--btn-edge-lit); outline-offset: 3px; }
  .landing .tokens-icon {
    width: calc(1em * 32 / 22); height: 1em; vertical-align: -0.12em; margin-right: 0.35em;
  }
  /* The roster beside the line. This sheet lives only while the title screen
     does, so these rules reach the roster there and never during a hike
     (body .roster outranks roster.ts's own .roster, whose sheet comes later).
     From 720 px the two share the bottom edge, so the roster is capped short
     of the centred line; narrower, it stands over the line. In a low window
     the cap keeps it beside the buttons as well, at any width, and ends it
     under the sentence: a party it cannot show whole scrolls. The height is
     half the window's, as where the sentence ends goes by that (the home
     panel centres), less or more by how far up the box stands. */
  @media (min-width: 720px) {
    body .roster { max-width: min(22rem, calc(50vw - 6.5rem)); }
  }
  @media (max-width: 719px) {
    body .roster { bottom: calc(36px + env(safe-area-inset-bottom, 0px)); }
  }
  @media (min-width: 481px) and (max-height: 420px) {
    body .roster { max-width: min(40vw, calc(50vw - 6.5rem)); }
    body .roster { max-height: calc(50dvh - 26px - env(safe-area-inset-bottom, 0px)); overflow-y: auto; }
  }
  @media (min-width: 720px) and (max-height: 420px) {
    body .roster { max-height: calc(50dvh + 8px - env(safe-area-inset-bottom, 0px)); }
  }
  /* A name too long for the capped roster ends in an ellipsis rather than
     wrapping or widening it; the host mark beside it keeps its size. The
     invite link's field already shrinks (flex: 1; min-width: 0). */
  body .roster li .name { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  body .roster li .mark { flex: none; }
  .landing .waiting { color: rgba(255, 255, 255, 0.62); margin-top: 1.25rem; }
  .landing .notice { color: #dbe2e2; margin-top: 1rem; }
  /* Phone widths: the title, copy and buttons scale to a 400 px screen with
     16 px gutters and nothing wider than the viewport. */
  @media (max-width: 480px) {
    /* The roster is a fixed full-width panel at the bottom here (roster.ts),
       over the tokens line, and publishes its height; leaving room for both
       keeps every panel's last control — Back, the last credit — above them
       however big the party. */
    .landing .panel { padding: 1rem 1rem calc(var(--roster-height, 0px) + 36px + 0.75rem + env(safe-area-inset-bottom, 0px)); gap: 0.6rem; }
    .landing h1 { font-size: 1.4rem; letter-spacing: 0.1em; }
    .landing p { font-size: 0.85rem; max-width: 100%; }
    .landing button { width: 100%; max-width: 20rem; margin-top: 0.75rem; }
    .landing button.secondary { width: auto; }
    .landing form.join { width: 100%; max-width: 20rem; }
    .landing form.join input { width: 100%; max-width: none; min-width: 0; }
  }
  /* The title's corners (titleCorners.ts): Games at the top left, the sound
     button under it down to 112 px, the account's circle at the top right. In
     a narrow, short window the sentence under the name would reach the sound
     button, so the home panel begins under it, and ends over the roster and
     the line: what does not fit scrolls, and is cut at those edges. */
  @media (max-width: 599px) and (max-height: 729px) {
    .landing:has(> .games-link) .panel.home {
      top: calc(112px + env(safe-area-inset-top, 0px));
      bottom: calc(var(--roster-height, 0px) + 36px + 0.75rem + env(safe-area-inset-bottom, 0px));
      padding-top: 0; padding-bottom: 0;
    }
  }
  /* A low window: what the home panel holds closes up. */
  @media (max-height: 480px) {
    .landing .panel.home { gap: 0.4rem; }
    .landing .panel.home h1 { margin-bottom: 0; font-size: 1.4rem; }
    .landing .panel.home p { font-size: 0.85rem; }
    .landing .panel.home button { margin-top: 0; }
    .landing .panel.home #create { margin-top: 0.5rem; }
    .landing .panel.settings { gap: 0.4rem; }
    .landing .panel.settings button { margin-top: 0; }
  }
  /* A low window wider than a phone's column (a phone held sideways): the
     sentence keeps between the top corners, 8rem a side, and the home panel
     starts at the top. */
  @media (min-width: 481px) and (max-height: 480px) {
    .landing .panel.home { bottom: calc(36px + env(safe-area-inset-bottom, 0px)); padding-top: 0.5rem; padding-bottom: 0; }
    .landing:has(> .games-link) .panel.home { top: 0; padding-top: 0.5rem; padding-bottom: 0; }
    .landing:has(> .games-link) .panel.home p { max-width: min(32rem, calc(100vw - 16rem)); }
  }
  /* Lower still, the roster is capped to the corner, so the home panel runs
     down to the line. */
  @media (min-width: 481px) and (max-height: 420px) {
    .landing:has(> .games-link) .panel.home { bottom: calc(36px + env(safe-area-inset-bottom, 0px)); }
  }
  /* 481 to 719 px wide and taller than that, the roster stands at the right,
     36 px up, under the centred buttons: the panels end over it, as they do on
     a phone, Settings and Credits at any height and the home panel in a window
     low enough for its buttons to meet it. */
  @media (min-width: 481px) and (max-width: 719px) and (min-height: 421px) {
    .landing .panel:is(.settings, .credits) { bottom: calc(var(--roster-height, 0px) + 36px + env(safe-area-inset-bottom, 0px)); }
  }
  @media (min-width: 481px) and (max-width: 719px) and (min-height: 421px) and (max-height: 729px) {
    .landing .panel.home { bottom: calc(var(--roster-height, 0px) + 36px + 0.75rem + env(safe-area-inset-bottom, 0px)); padding-bottom: 0; }
  }
  /* A little too tall for the closing up above, and Credits on home would
     still end under that edge. */
  @media (min-width: 481px) and (max-width: 719px) and (min-height: 421px) and (max-height: 520px) {
    .landing .panel.home { gap: 0.4rem; }
  }
  /* Too narrow besides for the roster to stand clear of Settings and Credits:
     they keep to the left of it, and to the right of the sound button. Under
     568 px there is no width for both, and they start under the button. */
  @media (min-width: 481px) and (max-width: 719px) and (max-height: 420px) {
    .landing .panel:is(.settings, .credits) { right: calc(50vw - 4rem); left: calc(6.5rem + env(safe-area-inset-left, 0px)); }
  }
  @media (min-width: 481px) and (max-width: 567px) and (max-height: 420px) {
    .landing .panel:is(.settings, .credits) { left: 0; top: calc(58px + env(safe-area-inset-top, 0px)); }
  }
  /* The credits list is as wide as a narrow window and, in a short one, as
     tall: it starts under the sound button. */
  @media (max-width: 719px) and (max-height: 729px) {
    .landing .panel.credits { top: calc(58px + env(safe-area-inset-top, 0px)); }
  }
`;

import { renderCredits } from "@csarkosh/engine/game/credits";
import { creditsEntries } from "./hikeCredits.js";
import { landingPanelFocus, type LandingPanel, type LandingView } from "./landingModel.js";
import { openerOf, renderSettings, type Opener } from "@csarkosh/engine/game/settings";
import { tokensLink } from "@csarkosh/engine/game/tokens";
import { HIKE_TOKENS_URL } from "../hikeIdentity.js";
import { titleCorners } from "./titleCorners.js";
import type { TierChoice } from "@csarkosh/engine/game/tierChoice";

export type { LandingPanel } from "./landingModel.js";

export type LandingHandle = {
  setView(view: LandingView): void;
  /** Swaps panels in place. shell.ts calls this instead of rebuilding the page,
   * because a rebuild would replace the nodes mid-transition and kill it. */
  setPanel(panel: LandingPanel): void;
  dispose(): void;
};

/**
 * Built with DOM APIs rather than innerHTML on purpose. The view carries
 * server-supplied text (disconnect reasons, error codes), and bucket-supplied
 * text (a release version), and textContent makes injection structurally
 * impossible instead of depending on every future caller remembering to escape.
 *
 * Paints a `LandingView` and repaints on `setView`: latest.json arrives after
 * the page is up, and a failed join reports inline, so the page changes while
 * it is showing. Everything below the title is rebuilt each time; the title
 * and the blurb are not, so they never flicker.
 */
export function renderLanding(
  container: HTMLElement,
  view: LandingView,
  handlers: {
    onCreate(): void;
    onJoin(text: string): void;
    onSettings(): void;
    /** A choice picked on the Settings panel: kept at once, for the hike Play starts. */
    onChooseTier(choice: TierChoice): void;
    onChooseMode(mode: string): void;
    onCredits(): void;
    onBack(): void;
  },
  panel: LandingPanel = "home",
): LandingHandle {
  // Appends rather than clearing: shell.ts owns the container and may have
  // already placed the still this overlay sits on.
  const style = document.createElement("style");
  style.textContent = STYLE;

  const root = document.createElement("div");
  root.className = "landing";

  const title = document.createElement("h1");
  title.textContent = "Day Hike";

  // Two nodes rather than innerHTML, keeping this file's no-markup rule: the
  // sentence turns at "the woods", and the turn is styled to recede.
  const blurb = document.createElement("p");
  const dread = document.createElement("span");
  dread.className = "dread";
  dread.textContent = "the woods were counting us.";
  blurb.append("A mild morning; an easy trail; and the peculiar conviction that ", dread);

  const dynamic = document.createElement("div");
  dynamic.style.display = "contents";

  const home = document.createElement("div");
  home.className = "panel home";
  home.append(title, blurb, dynamic);

  // Built once, up front: the entries come from a build-time import, so there
  // is nothing to wait for, and having the panel already in the DOM is what
  // lets the class toggle animate rather than pop.
  const credits = document.createElement("div");
  credits.className = "panel credits";
  renderCredits(credits, creditsEntries(), handlers.onBack);

  // The Settings panel, painted by the shared Settings screen and repainted
  // with the view: Auto's pick lands once the GPU's signals are in.
  const settings = document.createElement("div");
  settings.className = "panel settings";
  const settingsUi = renderSettings(settings, view.settingsPage, {
    onChoose: handlers.onChooseTier,
    onChooseMode: handlers.onChooseMode,
    onBack: handlers.onBack,
  });

  // After the panels, so they paint over them and come after every button in the
  // keyboard's order. The corners are made once a title, never by a repaint.
  root.append(home, settings, credits, tokensLink(HIKE_TOKENS_URL));
  if (view.corners) {
    const corners = titleCorners();
    root.append(corners.games, corners.account);
  }
  // How the Settings button was last pressed, taken once by the panel's
  // opening: the panel is reached otherwise too (the browser's Forward), and
  // with no press to go by it opens as for a pointer.
  let settingsOpener: Opener = "pointer";
  const takeSettingsOpener = (): Opener => {
    const how = settingsOpener;
    settingsOpener = "pointer";
    return how;
  };
  const panels: Record<LandingPanel, HTMLElement> = { home, settings, credits };
  /** Where focus lands inside each panel as it opens. */
  const into: Record<LandingPanel, () => HTMLElement | null> = {
    home: () => null,
    settings: () => settingsUi.entry(takeSettingsOpener()),
    credits: () => credits.querySelector<HTMLElement>("ul.credits"),
  };
  let showing: LandingPanel | null = null;
  function showPanel(next: LandingPanel): void {
    root.classList.toggle("show-settings", next === "settings");
    root.classList.toggle("show-credits", next === "credits");
    const moved = landingPanelFocus(showing, next);
    showing = next;
    for (const name of Object.keys(panels) as LandingPanel[]) panels[name].inert = moved.inert.includes(name);
    if (moved.focus === null) return;
    if ("into" in moved.focus) into[moved.focus.into]()?.focus();
    else home.querySelector<HTMLElement>(`button.secondary.${moved.focus.entry}`)?.focus();
  }
  showPanel(panel);

  function paint(v: LandingView): void {
    const parts: Node[] = [];

    if (v.notice !== undefined) {
      const notice = document.createElement("p");
      notice.className = "notice";
      notice.setAttribute("role", "status");
      notice.textContent = v.notice;
      parts.push(notice);
    }

    if (v.play !== undefined) {
      const button = document.createElement("button");
      button.id = "create";
      button.type = "button";
      button.textContent = v.play.label;
      button.disabled = v.play.busy === true;
      button.addEventListener("click", handlers.onCreate);
      parts.push(button);
    }
    if (v.waiting !== undefined) {
      const waiting = document.createElement("p");
      waiting.className = "waiting";
      waiting.textContent = v.waiting;
      parts.push(waiting);
    }

    if (v.join !== undefined) {
      const form = document.createElement("form");
      form.className = "join";
      const input = document.createElement("input");
      input.type = "text";
      input.className = "join";
      input.placeholder = v.join.placeholder;
      input.autocomplete = "off";
      input.spellcheck = false;
      const join = document.createElement("button");
      join.type = "submit";
      join.textContent = "Join";
      form.append(input, join);
      form.addEventListener("submit", (event) => {
        event.preventDefault();
        handlers.onJoin(input.value);
      });
      parts.push(form);
      if (v.join.error !== undefined) {
        const error = document.createElement("p");
        error.className = "join-error";
        error.textContent = v.join.error;
        parts.push(error);
      }
    }

    // Beneath the primary action — Play on the web, the join form on desktop.
    // The intended ordering: Play → Settings → Credits.
    const settingsButton = document.createElement("button");
    settingsButton.type = "button";
    settingsButton.className = "secondary settings";
    settingsButton.textContent = v.settings.label;
    settingsButton.addEventListener("click", (e) => {
      settingsOpener = openerOf(e);
      handlers.onSettings();
    });
    parts.push(settingsButton);
    const creditsButton = document.createElement("button");
    creditsButton.type = "button";
    creditsButton.className = "secondary credits";
    creditsButton.textContent = v.credits.label;
    creditsButton.addEventListener("click", handlers.onCredits);
    parts.push(creditsButton);

    if (v.update !== undefined) {
      const link = document.createElement("a");
      link.className = "update";
      link.href = v.update.url;
      link.target = "_blank";
      link.rel = "noreferrer";
      link.textContent = v.update.label;
      parts.push(link);
    }

    if (v.versionLabel !== undefined) {
      const version = document.createElement("p");
      version.className = "version";
      version.textContent = v.versionLabel;
      parts.push(version);
    }

    dynamic.replaceChildren(...parts);

    settingsUi.setView(v.settingsPage);
  }

  paint(view);
  container.append(style, root);

  // The party box gives its height only when it is painted (the engine's
  // roster.ts), and a turned phone or a resized window changes that height
  // without a paint: the panels would end under the box, or far above it.
  const measureRoster = (): void => {
    const roster = document.body.querySelector<HTMLElement>("aside.roster");
    if (roster) document.documentElement.style.setProperty("--roster-height", `${roster.offsetHeight}px`);
  };
  window.addEventListener("resize", measureRoster);

  return {
    setView: paint,
    setPanel(next) {
      showPanel(next);
    },
    dispose() {
      window.removeEventListener("resize", measureRoster);
      root.remove();
      style.remove();
    },
  };
}
