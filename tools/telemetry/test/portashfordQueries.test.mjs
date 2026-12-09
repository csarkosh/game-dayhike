// Port Ashford's saved queries (tools/telemetry/queries/portashford/), which its admin routes run
// on the same table as Day Hike's: each keeps only Port Ashford's sessions, with the exclusions
// Day Hike's files make, and each is listed in the README.
import { describe, it, expect } from 'vitest';
import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const own = fileURLToPath(new URL('../queries/', import.meta.url));
const dir = `${own}portashford/`;
const names = readdirSync(dir).filter((name) => name.endsWith('.sql')).sort();
const sql = Object.fromEntries(names.map((name) => [name, readFileSync(`${dir}${name}`, 'utf8')]));
const dayhike = (name) => readFileSync(`${own}${name}`, 'utf8');
const readme = readFileSync(`${own}README.md`, 'utf8');

/** The body of the CTE named `name`, from its `(` to its closing line. */
function cte(text, name) {
  const from = text.indexOf(`${name} AS (\n`);
  if (from < 0) return null;
  return text.slice(from + `${name} AS (\n`.length, text.indexOf('\n),\n', from));
}

const ANOTHER_GAME = `IFNULL(JSON_VALUE(json_payload.sid), '') NOT IN (
      SELECT DISTINCT JSON_VALUE(json_payload.sid)
      FROM \`fps-csarko.global.dayhike-telemetry._AllLogs\`
      WHERE STARTS_WITH(JSON_VALUE(json_payload.path), '/portashford')`;
const THIS_GAME = ANOTHER_GAME.replace('NOT IN (', 'IN (');
/** The same, as the lookups ask it, two spaces further out. */
const THIS_GAME_LOOKUP = `IFNULL(JSON_VALUE(json_payload.sid), '') IN (
    SELECT DISTINCT JSON_VALUE(json_payload.sid)
    FROM \`fps-csarko.global.dayhike-telemetry._AllLogs\`
    WHERE STARTS_WITH(JSON_VALUE(json_payload.path), '/portashford')`;

describe("Port Ashford's telemetry queries", () => {
  it('are the names its admin routes allow, each listed in the README', () => {
    expect(names).toEqual(['errors.sql', 'funnel.sql', 'kpis.sql', 'machines.sql', 'now.sql', 'places.sql', 'players.sql', 'session.sql', 'transition.sql', 'visitor.sql']);
    const section = readme.slice(readme.indexOf("## Port Ashford's queries"));
    for (const name of names) expect(section, `${name} is not in the README`).toContain(`\`${name}\``);
  });

  for (const name of names) {
    it(`${name} explains itself and reads Port Ashford's rows only`, () => {
      const text = sql[name];
      expect(text.startsWith('--')).toBe(true);
      if (name === 'places.sql') {
        expect(text).toContain('`csarko-sh.csarko_visits._AllLogs`');
        expect(text).toContain("STARTS_WITH(JSON_VALUE(json_payload.p), '/portashford/')");
        expect(text).not.toContain('/dayhike/');
        return;
      }
      expect(text).toContain('`fps-csarko.global.dayhike-telemetry._AllLogs`');
      expect(text.includes(THIS_GAME) || text.includes(THIS_GAME_LOOKUP)).toBe(true);
      expect(text).not.toContain(ANOTHER_GAME);
    });
  }

  it("has one `real` in every query over a range: Day Hike's, keeping Port Ashford's sessions where Day Hike's leaves them out", () => {
    const expected = cte(dayhike('funnel.sql'), 'real').replace(ANOTHER_GAME, THIS_GAME);
    expect(expected).toContain(THIS_GAME);
    const withReal = names.filter((name) => cte(sql[name], 'real') !== null);
    expect(withReal).toEqual(['errors.sql', 'funnel.sql', 'kpis.sql', 'machines.sql', 'now.sql', 'players.sql', 'transition.sql']);
    for (const name of withReal) expect(cte(sql[name], 'real'), name).toBe(expected);
  });

  it('keeps the other exclusions as one text each: the software renderer turned away, and your own sessions', () => {
    const away = cte(dayhike('funnel.sql'), 'software_away').replace(ANOTHER_GAME, THIS_GAME);
    for (const name of ['funnel.sql', 'errors.sql']) expect(cte(sql[name], 'software_away'), name).toBe(away);
    const yours = cte(sql['funnel.sql'], 'yours');
    expect(yours).toContain("IFNULL(JSON_VALUE(json_payload.owner), '') = 'true'");
    expect(yours).toContain("IFNULL(JSON_VALUE(json_payload.preview), '') != 'true'");
    for (const rule of ["!= 'verify'", "NOT LIKE '%SwiftShader%'", "NOT LIKE '%HeadlessChrome%'", "wd), '') != 'true'", "= 'cmd'", THIS_GAME]) expect(yours).toContain(rule);
    for (const name of names) expect(cte(sql[name], 'yours') === null ? null : cte(sql[name], 'yours'), name).toBe(['funnel.sql', 'errors.sql', 'transition.sql'].includes(name) ? yours : null);
    expect(sql['funnel.sql']).toContain("'you' AS who FROM yours");
    expect(sql['transition.sql']).toContain("'you' AS who FROM yours");
    expect(sql['errors.sql']).toContain("'you' AS whose FROM yours");
  });

  it("returns exactly Day Hike's kpis columns, which the index card reads", () => {
    const columns = (text) => text.slice(text.lastIndexOf('\nSELECT\n')).match(/ AS (\w+),?\n|^ {2}s\.(\w+),?$/gm).map((c) => c.replace(/^ {2}s\.| AS |,|\n/g, ''));
    expect(columns(sql['kpis.sql'])).toEqual(columns(dayhike('kpis.sql')));
    expect(columns(sql['kpis.sql'])).toEqual(['kind', 'period', 'week_start', 'sessions', 'matches', 'ended', 'clean', 'erred', 'visitors', 'returning']);
  });

  it('reads its funnel as the opening, and the drive in as the page sends it', () => {
    for (const n of ['page', 'play', 'cold_loaded', 'title_card', 'drive_in', 'drive_failed', 'turned_away']) expect(sql['funnel.sql']).toContain(`'${n}'`);
    for (const field of ['black', 'hidMs', 'cutMs', 'bound', 'kept']) expect(sql['transition.sql']).toContain(`json_payload.${field})`);
    expect(sql['transition.sql']).toContain('APPROX_QUANTILES(IF(IFNULL(hid_ms, 0) = 0, black_ms, NULL), 100 IGNORE NULLS)');
    expect(sql['transition.sql']).toContain('COUNTIF(IFNULL(hid_ms, 0) > 0) AS hidden_drives');
    const groups = sql['transition.sql'].match(/UNNEST\(\[STRUCT\([^\n]*\]\) AS grp/g);
    expect(groups).toHaveLength(2);
    for (const g of groups) expect(g).toContain("STRUCT(device AS device, 'all' AS low), STRUCT('all' AS device, 'all' AS low)");
    expect(sql['machines.sql']).toContain('json_payload.black)');
  });

  it('reads every range and zone as the admin routes rewrite them', () => {
    for (const name of names) {
      if (['now.sql', 'session.sql', 'visitor.sql'].includes(name)) continue;
      expect(sql[name], name).toMatch(/INTERVAL \d+ DAY\), 'America\/New_York'\) -- range/);
    }
    expect(sql['session.sql']).toContain("'SID' -- session");
    expect(sql['visitor.sql']).toContain("'VID' -- visitor");
  });
});
