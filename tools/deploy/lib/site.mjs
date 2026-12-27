// The folder the engine's site tool publishes (`site/dayhike/`, the client build
// under the site path). Nothing of the site's root is here: csarko.sh's repository
// owns it. Assembled fresh every time so a stale file can never ride along. The
// admin page is not in it: it is served from the shared admin host and shipped by
// `npm run deploy:admin` (`tools/deploy/admin.mjs`); its old address under the
// site 301s there (`site.rules.json`). Shared by the production deploy and the
// preview channels.
import { cpSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';

/** The folder served under the site path, the tool's `--dir`: `site/dayhike` for `/dayhike`. */
export const siteDirFor = (sitePath) => `site${sitePath}`;

/** Lays out `site/dayhike/` from `client/dist`; returns the site path (`/dayhike`). */
export function assembleSite({ siteUrl }) {
  const sitePath = new URL(siteUrl).pathname.replace(/\/+$/, '');
  rmSync('site', { recursive: true, force: true });
  mkdirSync(siteDirFor(sitePath), { recursive: true });
  // The source maps stay out of the site (`sourcemap: "hidden"` writes them
  // beside the chunks).
  cpSync('client/dist', siteDirFor(sitePath), { recursive: true, filter: (src) => !src.endsWith('.map') });
  // The sitemap sits under the game's path, not at /sitemap.xml: the site is shared, and
  // csarko.sh's admin judges every visited path of a host against that host's /sitemap.xml, so a
  // root one naming only the game would call each party and game route, and every other game's
  // page, a 404. The root's robots.txt, which csarko.sh's repository writes, names this one.
  const page = `${siteUrl.replace(/\/+$/, '')}/`;
  writeFileSync(
    `${siteDirFor(sitePath)}/sitemap.xml`,
    `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n  <url><loc>${page}</loc></url>\n</urlset>\n`,
  );
  return sitePath;
}
