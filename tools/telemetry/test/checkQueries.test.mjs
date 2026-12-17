import { describe, it, expect } from 'vitest';
import { allSavedQueries, CHECK_ZONE, checkQueries, forBigQuery, QUERIES_DIR, savedQueries } from '../lib/checkQueries.mjs';

describe('checkQueries', () => {
  it('rewrites each saved query as the server does, and reports the ones the engine refuses', async () => {
    const queries = savedQueries(QUERIES_DIR);
    expect(queries.map((q) => q.name)).toContain('session');
    const seen = [];
    const problems = await checkQueries(queries, 'p', 'd', async (sql, params) => {
      seen.push({ sql, params });
      // The queries over a range: the telemetry's, and the places, over csarko.sh's analytics.
      if (sql.includes('WITH real AS') || sql.includes('csarko_visits')) return;
      throw new Error(`Syntax error at [1:1]`);
    });
    for (const { sql } of seen) {
      expect(sql).toContain(sql.includes('csarko_visits') ? '`csarko-sh.csarko_visits._AllLogs`' : '`p.d._AllLogs`');
      expect(sql).not.toContain('global.dayhike-telemetry');
      expect(sql).not.toContain('-- range');
      expect(sql).not.toContain('America/New_York');
      expect(sql).not.toContain("'SID'");
      expect(sql).not.toContain("'VID'");
      expect(sql).not.toContain("'GAME'");
    }
    // The lookups by id: the three the page's routes run, and the GPU query, which is pasted.
    expect(problems).toEqual(['gpu.sql: Syntax error at [1:1]', 'match.sql: Syntax error at [1:1]', 'session.sql: Syntax error at [1:1]', 'visitor.sql: Syntax error at [1:1]']);
    // Every query over a range reads its days in the zone given, not New York.
    expect(seen.filter((q) => q.params.days !== undefined).every((q) => q.params.tz === CHECK_ZONE)).toBe(true);
  });

  it("checks Port Ashford's folder too, each file as the server rewrites it", async () => {
    const queries = allSavedQueries();
    const theirs = queries.filter((q) => q.name.startsWith('portashford/')).map((q) => q.name);
    expect(theirs).toEqual(['portashford/errors', 'portashford/funnel', 'portashford/kpis', 'portashford/machines', 'portashford/now', 'portashford/places', 'portashford/players', 'portashford/session', 'portashford/transition', 'portashford/visitor']);
    const mine = queries.filter((q) => q.name.startsWith('downbelow/'));
    expect(mine.map((q) => q.name)).toEqual(['downbelow/kpis', 'downbelow/progress']);
    for (const q of mine) expect(q.sql).toContain("STARTS_WITH(JSON_VALUE(json_payload.path), '/downbelow')");
    const ascent = queries.filter((q) => q.name.startsWith('ascentfromdarkness/'));
    expect(ascent.map((q) => q.name)).toEqual(['ascentfromdarkness/kpis', 'ascentfromdarkness/progress']);
    for (const q of ascent) expect(q.sql).toContain("STARTS_WITH(JSON_VALUE(json_payload.path), '/ascentfromdarkness')");
    expect(queries.length).toBe(savedQueries(QUERIES_DIR).length + theirs.length + mine.length + ascent.length);
    const problems = await checkQueries(queries.filter((q) => q.name.startsWith('portashford/')), 'p', 'd', async (sql) => {
      expect(sql).not.toContain('global.dayhike-telemetry');
      expect(sql).not.toContain('-- range');
      expect(sql).not.toContain('America/New_York');
      if (sql.includes("'SID'") || sql.includes("'VID'")) throw new Error('a lookup id left in');
    });
    expect(problems).toEqual([]);
  });

  it('names no reserved word as a table alias in any saved query', () => {
    for (const { name, sql } of allSavedQueries()) {
      expect(sql, `${name}.sql names a CTE "rows"`).not.toMatch(/\bWITH rows AS\b|\bFROM rows\b|,\s*rows AS \(/);
    }
  });

  it('turns every New York date into the zone parameter', () => {
    expect(forBigQuery("DATE(timestamp, 'America/New_York'), CURRENT_DATE('America/New_York')", 'p', 'd')).toEqual({ sql: 'DATE(timestamp, @tz), CURRENT_DATE(@tz)', params: { tz: CHECK_ZONE } });
  });

  it('keeps the session placeholder as a parameter', () => {
    expect(forBigQuery("WHERE x = 'SID' -- session", 'p', 'd')).toEqual({ sql: 'WHERE x = @sid', params: { sid: 'x' } });
  });

  it('takes the range line whatever days the file reads when pasted', () => {
    expect(forBigQuery("INTERVAL 7 DAY), 'America/New_York') -- range", 'p', 'd')).toEqual({ sql: 'INTERVAL @days DAY), @tz)', params: { days: 7, tz: CHECK_ZONE } });
    expect(forBigQuery("INTERVAL 84 DAY), 'America/New_York') -- range", 'p', 'd')).toEqual({ sql: 'INTERVAL @days DAY), @tz)', params: { days: 7, tz: CHECK_ZONE } });
    expect(savedQueries(QUERIES_DIR).map((q) => q.name)).toContain('kpis');
  });
});
