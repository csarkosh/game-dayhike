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

const PORT = `IFNULL(JSON_VALUE(json_payload.sid), '') NOT IN (
      SELECT DISTINCT JSON_VALUE(json_payload.sid)
      FROM \`fps-csarko.global.dayhike-telemetry._AllLogs\`
      WHERE STARTS_WITH(JSON_VALUE(json_payload.path), '/portashford')`;
const ANOTHER_GAME = PORT.replace("WHERE STARTS_WITH(JSON_VALUE(json_payload.path), '/portashford')", "WHERE (STARTS_WITH(JSON_VALUE(json_payload.path), '/portashford') OR STARTS_WITH(JSON_VALUE(json_payload.path), '/downbelow') OR STARTS_WITH(JSON_VALUE(json_payload.path), '/ascentfromdarkness'))");
const THIS_GAME = PORT.replace('NOT IN (', 'IN (');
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
    // The stages' lines, and the most common `last` and `compileLast` of each line.
    expect(groups).toHaveLength(3);
    for (const g of groups) expect(g).toContain("STRUCT(device AS device, 'all' AS low), STRUCT('all' AS device, 'all' AS low)");
    expect(sql['machines.sql']).toContain('json_payload.black)');
  });

  it('reads what the black waited for, a field a row from before it lacks leaving no trace in a median', () => {
    const text = sql['transition.sql'];
    const fields = ['blackTown', 'blackEngine', 'blackSettle', 'blackRest', 'blackBlockMs', 'compiles', 'compileMs', 'waitPipelines', 'deviceKept', 'last', 'compileLast'];
    for (const field of fields) expect(text, field).toContain(`json_payload.${field})`);
    // A number is cast so that a missing or odd one is null; null medians ignore it, over the drives whose page was not hidden.
    for (const column of ['black_town_ms', 'black_engine_ms', 'black_settle_ms', 'black_rest_ms', 'black_block_ms', 'compile_ms', 'compiles', 'wait_pipelines']) {
      expect(text, column).toContain(`APPROX_QUANTILES(IF(IFNULL(hid_ms, 0) = 0, ${column}, NULL), 100 IGNORE NULLS)[OFFSET(50)]`);
      expect(text, column).toContain(`APPROX_QUANTILES(IF(IFNULL(hid_ms, 0) = 0, ${column}, NULL), 100 IGNORE NULLS)[OFFSET(90)]`);
    }
    expect(text).not.toMatch(/(?<!SAFE_)CAST\(JSON_VALUE\(json_payload\.(blackTown|blackEngine|blackSettle|blackRest|blackBlockMs|compiles|compileMs|waitPipelines|deviceKept)\) AS/);
    for (const field of fields.slice(0, 9)) expect(text, field).toMatch(new RegExp(`SAFE_CAST\\(JSON_VALUE\\(json_payload\\.${field}\\) AS`));
    // The engine's fields are `drive_why`'s, joined to `drive_in` by the session, a drive with none keeping its older columns.
    expect(text).toContain("'drive_in', 'drive_why', 'drive_first', 'drive_handed', 'drive_failed'");
    expect(cte(text, 'whys')).toContain("WHERE n = 'drive_why'");
    expect(cte(text, 'drives')).toContain('LEFT JOIN whys AS w ON w.sid = d.sid AND w.who = s.who');
    expect(cte(text, 'drives')).toContain("WHERE d.n = 'drive_in'");
    // `drive_first`, by the session the same way: the sum and the longest of the blocks, and the share of drives with a stall of 250 ms or more.
    expect(text).toContain("'drive_why', 'drive_first'");
    expect(cte(text, 'firsts')).toContain("WHERE n = 'drive_first'");
    expect(cte(text, 'drives')).toContain('LEFT JOIN firsts AS f ON f.sid = d.sid AND f.who = s.who');
    for (const field of ['blockMs', 'blockMax', 'blocks250']) expect(text, field).toMatch(new RegExp(`SAFE_CAST\\(JSON_VALUE\\(json_payload\\.${field}\\) AS`));
    for (const column of ['first_block_s_median', 'first_block_max_s_median']) expect(text, column).toContain(`AS ${column}`);
    expect(text).toContain('SAFE_DIVIDE(COUNTIF(first_blocks250 > 0), COUNTIF(first_blocks250 IS NOT NULL)), 2) AS first_stall_share');
    // `drive_handed`, the same again for the half minute from the hand-over, with the share whose models were left to read in it.
    expect(cte(text, 'handeds')).toContain("WHERE n = 'drive_handed'");
    expect(cte(text, 'drives')).toContain('LEFT JOIN handeds AS g ON g.sid = d.sid AND g.who = s.who');
    expect(text).toMatch(/SAFE_CAST\(JSON_VALUE\(json_payload\.modelsLeft\) AS BOOL\)/);
    expect(text).toContain('AS handed_block_max_s_median');
    expect(text).toContain('SAFE_DIVIDE(COUNTIF(handed_blocks250 > 0), COUNTIF(handed_blocks250 IS NOT NULL)), 2) AS handed_stall_share');
    expect(text).toContain('SAFE_DIVIDE(COUNTIF(models_left), COUNTIF(models_left IS NOT NULL)), 2) AS models_left_share');
    expect(text).toContain('SAFE_DIVIDE(COUNTIF(device_kept), COUNTIF(device_kept IS NOT NULL)), 2) AS device_kept_share');
    // The columns the admin page shows: the old ones stay, the new come after the stages' and before `last_seen`.
    const select = text.slice(text.lastIndexOf('\nSELECT o.who'));
    expect(select).toContain('s.* EXCEPT (who, device, low), c.last, c.compile_last, o.last_seen');
    for (const column of ['black_s_median', 'black_s_p90', 'engine_ready_s_median', 'kept_hit', 'black_town_s_median', 'black_rest_s_p90', 'black_block_s_median', 'compiles_median', 'wait_pipelines_p90', 'compile_s_median'])
      expect(text, column).toContain(`AS ${column}`);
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
