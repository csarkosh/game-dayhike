import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { siteDeployArgs } from "../lib/siteDeploy.mjs";

// The engine's own site tool, installed from its release: the rules file is held to what IT accepts.
const engineLib = (name) => import(pathToFileURL(resolve(import.meta.dirname, "../../../node_modules/@csarkosh/engine/tools/site/lib", name)).href);
const { loadRules } = await engineLib("rules.mjs");
const { mergeConfig } = await engineLib("config.mjs");
const { ownsRule } = await engineLib("owns.mjs");

const RULES_FILE = resolve(import.meta.dirname, "../site.rules.json");
// The root is csarko.sh's repository's: this deploy owns the game's path alone.
const OWNER = { path: "/dayhike", root: false };

describe("siteDeployArgs", () => {
  const base = { project: "fps-csarko", site: "fps-csarko", sitePath: "/dayhike" };
  it("is the engine's tool for the live site: the path, its folder, the rules, the message, and no folder for the root", () => {
    expect(siteDeployArgs({ ...base, message: "dayhike abc1234" })).toEqual([
      "node_modules/@csarkosh/engine/tools/site/deploy.mjs",
      "--project", "fps-csarko",
      "--site", "fps-csarko",
      "--path", "/dayhike",
      "--dir", "site/dayhike",
      "--rules", "tools/deploy/site.rules.json",
      "--message", "dayhike abc1234",
    ]);
  });
  it("releases to a channel for its days, and gives a channel no message", () => {
    const args = siteDeployArgs({ ...base, channel: "no-paint", expiresDays: 2, message: "ignored" });
    expect(args.slice(-4)).toEqual(["--channel", "no-paint", "--expires", "2"]);
    expect(args).not.toContain("--message");
    expect(args).not.toContain("--dry-run");
  });
  it("passes the tool's own dry run", () => {
    expect(siteDeployArgs({ ...base, channel: "x1", expiresDays: 7, dryRun: true }).at(-1)).toBe("--dry-run");
    expect(siteDeployArgs({ ...base, dryRun: true })).toContain("--dry-run");
    expect(siteDeployArgs({ ...base })).not.toContain("--dry-run");
  });
});

describe("site.rules.json", () => {
  it("parses, and holds the admin page's two redirects, the game's rewrite and its two headers", () => {
    const rules = JSON.parse(readFileSync(RULES_FILE, "utf8"));
    expect(Object.keys(rules).sort()).toEqual(["headers", "redirects", "rewrites"]);
    expect(rules.redirects).toHaveLength(2);
    expect(rules.rewrites).toHaveLength(1);
    expect(rules.headers).toHaveLength(2);
  });

  // The page's beacon goes to csarko.sh's collector, another origin, so Chrome sends it the network
  // hints only when the page both asks for them and delegates each one to csarko.sh.
  it("asks for the connection hints on the game's pages and delegates every one to csarko.sh", () => {
    const rules = JSON.parse(readFileSync(RULES_FILE, "utf8"));
    const page = rules.headers.find((r) => r.source === "/dayhike/**");
    const value = (key) => page.headers.find((h) => h.key === key)?.value;
    const asked = value("Accept-CH").split(",").map((s) => s.trim());
    expect(asked).toEqual(["ECT", "RTT", "Downlink", "Save-Data"]);
    for (const hint of asked) expect(value("Permissions-Policy")).toContain(`ch-${hint.toLowerCase()}=(self "https://csarko.sh")`);
  });

  it("is accepted by the engine's reader for the owner of /dayhike without the root, and for no other game", () => {
    const loaded = loadRules(RULES_FILE, OWNER);
    for (const list of ["redirects", "rewrites", "headers"]) for (const rule of loaded[list]) expect(ownsRule(OWNER, rule)).toBe(true);
    expect(() => loadRules(RULES_FILE, { path: "/capesorrow", root: false })).toThrow(/not of \/capesorrow/);
  });

  // What the root's owner publishes (csarko.sh's repository, `fronts/site.rules.json`), in the API's form.
  // Only the headers this file's tests read are spelled out.
  const ROOT = {
    rewrites: [{ glob: "**", path: "/stray.html" }],
    headers: [
      { glob: "**", headers: { "Cache-Control": "no-cache" } },
      { glob: "/", headers: { "Cache-Control": "no-cache", "X-Frame-Options": "DENY" } },
      { glob: "/home/**", headers: { "Cache-Control": "no-cache", "X-Frame-Options": "DENY" } },
      { glob: "/home/assets/**", headers: { "Cache-Control": "public, max-age=31536000, immutable" } },
    ],
  };
  const CAPE = {
    rewrites: [{ glob: "/capesorrow/**", path: "/capesorrow/index.html" }],
    headers: [{ glob: "/capesorrow/assets/**", headers: { "Cache-Control": "public, max-age=31536000, immutable" } }],
  };
  const ADMIN = [
    { glob: "/dayhike/admin", statusCode: 301, location: "https://admin.csarko.sh/game-dayhike/" },
    { glob: "/dayhike/admin/**", statusCode: 301, location: "https://admin.csarko.sh/game-dayhike/" },
  ];
  const ASSETS = { glob: "/dayhike/assets/**", headers: { "Cache-Control": "public, max-age=31536000, immutable" } };
  const GAME = { glob: "/dayhike/**", path: "/dayhike/index.html" };

  // The live config once the root is csarko.sh's, with another game beside this one.
  const NEW_LIVE = {
    redirects: ADMIN,
    rewrites: [CAPE.rewrites[0], GAME, ROOT.rewrites[0]],
    headers: [ROOT.headers[0], ROOT.headers[1], ROOT.headers[2], ROOT.headers[3], CAPE.headers[0], ASSETS],
  };
  // The live config as it is today, where the root is still this game's old forward.
  const OLD_LIVE = {
    redirects: [{ glob: "/", statusCode: 301, location: "https://csarko.sh/games" }, ...ADMIN],
    rewrites: [GAME, { glob: "**", path: "/index.html" }],
    headers: [{ glob: "**", headers: { "Cache-Control": "no-cache" } }, ASSETS],
  };
  const deploy = (live) => mergeConfig(live, loadRules(RULES_FILE, OWNER), OWNER);
  const others = (config) =>
    Object.fromEntries(["redirects", "rewrites", "headers"].map((list) => [list, (config[list] ?? []).filter((r) => !r.glob.startsWith("/dayhike"))]));

  it("leaves every rule of the root and of another game as it was, and adds no redirect at /", () => {
    const merged = deploy(NEW_LIVE);
    expect(others(merged)).toEqual(others(NEW_LIVE));
    expect(merged.redirects.map((r) => r.glob)).not.toContain("/");
    expect(merged.rewrites).toEqual(NEW_LIVE.rewrites);
    expect(merged.headers.map((r) => r.glob)).toEqual(["**", "/", "/home/**", "/home/assets/**", "/capesorrow/assets/**", "/dayhike/assets/**", "/dayhike/**"]);
  });

  it("merged into today's live config leaves the old root rules alone too", () => {
    const merged = deploy(OLD_LIVE);
    expect(others(merged)).toEqual(others(OLD_LIVE));
    expect(merged.redirects).toEqual([...ADMIN, OLD_LIVE.redirects[0]]);
    expect(merged.rewrites).toEqual(OLD_LIVE.rewrites);
  });

  it("gives the same config when merged twice", () => {
    for (const live of [NEW_LIVE, OLD_LIVE]) expect(deploy(deploy(live))).toEqual(deploy(live));
  });

  // verify.mjs demands an uncached page, and it is the root's `**` header that says so.
  it("keeps the game's page uncached and its assets immutable under the root owner's rules", () => {
    const covers = (glob, path) => glob === "**" || glob === path || (glob.endsWith("/**") && path.startsWith(glob.slice(0, -2)));
    // A later header rule overrides an earlier one.
    const cacheControl = (config, path) =>
      Object.assign({}, ...config.headers.filter((r) => covers(r.glob, path)).map((r) => r.headers))["Cache-Control"];
    const merged = deploy(NEW_LIVE);
    expect(cacheControl(merged, "/dayhike/")).toBe("no-cache");
    expect(cacheControl(merged, "/dayhike/assets/app-1.js")).toBe("public, max-age=31536000, immutable");
  });
});
