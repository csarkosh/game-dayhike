// The engine's site tool (`@csarkosh/engine`, `tools/site/deploy.mjs`) is how this
// repository publishes: the site is shared with other games, and a Firebase deploy
// would replace them all. This is its argument list, pure, for the production deploy
// and the preview channels. This repository owns the game's path alone (the site's
// root is csarko.sh's repository's), so the rules file (`site.rules.json`) holds
// only that path's rules and no root folder is given.
import { siteDirFor } from './site.mjs';

export const SITE_TOOL = 'node_modules/@csarkosh/engine/tools/site/deploy.mjs';
export const SITE_RULES = 'tools/deploy/site.rules.json';

/**
 * The arguments of `node` for the tool. `channel` (a name) with `expiresDays` publishes to a
 * preview channel in place of live; `message` is a live release's. `dryRun` reads the site and
 * prints the plan only.
 */
export function siteDeployArgs({ project, site, sitePath, channel, expiresDays, message, dryRun = false }) {
  const args = [
    SITE_TOOL,
    '--project', project,
    '--site', site,
    '--path', sitePath,
    '--dir', siteDirFor(sitePath),
    '--rules', SITE_RULES,
  ];
  if (channel !== undefined) args.push('--channel', channel, '--expires', String(expiresDays));
  else if (message !== undefined) args.push('--message', message);
  if (dryRun) args.push('--dry-run');
  return args;
}
