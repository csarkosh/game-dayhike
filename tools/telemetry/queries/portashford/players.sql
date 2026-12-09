-- Port Ashford's players: one line a player (a browser, `vid`; a session whose
-- storage refused the id stands alone under its `sid`) over the range, the
-- most recently seen first. Engagement: their sessions, on how many calendar
-- days of the range (New York's when pasted, the viewer's on the page),
-- whether they are returning (seen in Port Ashford on more than one day in the
-- last ninety, as `kpis.sql` counts them), and how far through the opening
-- their sessions got: how many pressed Play (`played`), saw the loading screen
-- go (`loaded`), reached the title card (`carded`), cut to the drive in
-- (`drove`), or had their drive fail (`drive_failed`), and `farthest`, the
-- furthest stage any session of theirs reached (`landed`, `play`, `loaded`,
-- `card`, `drive`). And who they are: the machine they were last seen on (the
-- `gpu`, the `os`, the `load` row's tier and engine) and where they were last
-- placed (`geo` rows, from csarko.sh's analytics collector's city database;
-- never an address).
-- The rows that are real play, the same text in every query of this folder
-- (Day Hike's `README.md`, `The shared exclusion`, but for the last condition):
-- not the deploy's verification (`build = 'verify'` on a page's rows,
-- `verify` on signaling's), not the testers' browsers (`tester`), not a
-- session of the README's stills shoot (one with a `cmd` row, looked for over
-- the last ninety days), not a headless or automated browser (a `SwiftShader`
-- GPU, a `HeadlessChrome` user agent, or `wd`, the page's navigator.webdriver:
-- headless Chrome on a real GPU names NVIDIA or Apple, not SwiftShader), and
-- only Port Ashford's sessions: one with a row whose `path` starts
-- `/portashford` (its page reports to Day Hike's service, so its rows are in
-- Day Hike's table; by the session, since the server's `geo` row can come
-- without the page's `path`).
WITH real AS (
  SELECT timestamp, json_payload
  FROM `fps-csarko.global.dayhike-telemetry._AllLogs`
  WHERE IFNULL(JSON_VALUE(json_payload.build), '') != 'verify'
    AND IFNULL(JSON_VALUE(json_payload.tester), '') != 'true'
    AND IFNULL(JSON_VALUE(json_payload.verify), '') != 'true'
    AND IFNULL(JSON_VALUE(json_payload.gpu), '') NOT LIKE '%SwiftShader%'
    AND IFNULL(JSON_VALUE(json_payload.ua), '') NOT LIKE '%HeadlessChrome%'
    AND IFNULL(JSON_VALUE(json_payload.wd), '') != 'true'
    AND IFNULL(JSON_VALUE(json_payload.sid), '') NOT IN (
      SELECT DISTINCT JSON_VALUE(json_payload.sid)
      FROM `fps-csarko.global.dayhike-telemetry._AllLogs`
      WHERE JSON_VALUE(json_payload.n) = 'cmd'
        AND JSON_VALUE(json_payload.sid) IS NOT NULL
        AND timestamp >= TIMESTAMP_SUB(CURRENT_TIMESTAMP(), INTERVAL 90 DAY)
    )
    AND IFNULL(JSON_VALUE(json_payload.sid), '') IN (
      SELECT DISTINCT JSON_VALUE(json_payload.sid)
      FROM `fps-csarko.global.dayhike-telemetry._AllLogs`
      WHERE STARTS_WITH(JSON_VALUE(json_payload.path), '/portashford')
        AND JSON_VALUE(json_payload.sid) IS NOT NULL
        AND timestamp >= TIMESTAMP_SUB(CURRENT_TIMESTAMP(), INTERVAL 90 DAY)
    )
),
-- Each session's place: the `geo` row the server writes after a session's
-- first batch (the country, region and city; never the address).
places AS (
  SELECT
    JSON_VALUE(json_payload.sid) AS sid,
    ANY_VALUE(JSON_VALUE(json_payload.ct)) AS city,
    ANY_VALUE(JSON_VALUE(json_payload.rg)) AS region,
    ANY_VALUE(JSON_VALUE(json_payload.cc)) AS country
  FROM real
  WHERE JSON_VALUE(json_payload.svc) = 'telemetry'
    AND JSON_VALUE(json_payload.n) = 'geo'
    AND timestamp >= TIMESTAMP(DATE_SUB(DATE_ADD(CURRENT_DATE('America/New_York'), INTERVAL 1 DAY), INTERVAL 7 DAY), 'America/New_York') -- range
  GROUP BY sid
),
-- Each browser's days in the last ninety, whatever the range: returning is
-- more than one, the same test as `kpis.sql`'s returning visitors.
visitor_days AS (
  SELECT
    JSON_VALUE(json_payload.vid) AS vid,
    COUNT(DISTINCT DATE(timestamp, 'America/New_York')) AS days
  FROM real
  WHERE JSON_VALUE(json_payload.svc) = 'telemetry'
    AND IFNULL(JSON_VALUE(json_payload.vid), '') != ''
    AND timestamp >= TIMESTAMP_SUB(CURRENT_TIMESTAMP(), INTERVAL 90 DAY)
  GROUP BY vid
),
events AS (
  SELECT
    JSON_VALUE(json_payload.sid) AS sid,
    JSON_VALUE(json_payload.vid) AS vid,
    JSON_VALUE(json_payload.build) AS build,
    JSON_VALUE(json_payload.n) AS n,
    JSON_VALUE(json_payload.tier) AS tier,
    JSON_VALUE(json_payload.engine) AS engine,
    JSON_VALUE(json_payload.os) AS os,
    JSON_VALUE(json_payload.gpu) AS gpu,
    timestamp
  FROM real
  WHERE JSON_VALUE(json_payload.svc) = 'telemetry'
    AND timestamp >= TIMESTAMP(DATE_SUB(DATE_ADD(CURRENT_DATE('America/New_York'), INTERVAL 1 DAY), INTERVAL 7 DAY), 'America/New_York') -- range
),
per_session AS (
  SELECT
    sid,
    IFNULL(NULLIF(ANY_VALUE(vid), ''), sid) AS player,
    ANY_VALUE(build HAVING MAX timestamp) AS build,
    ANY_VALUE(os) AS os,
    MAX(gpu) AS gpu,
    MAX(IF(n = 'load', tier, NULL)) AS tier,
    MAX(IF(n = 'load', engine, NULL)) AS engine,
    LOGICAL_OR(n = 'play') AS played,
    LOGICAL_OR(n = 'cold_loaded') AS loaded,
    LOGICAL_OR(n = 'title_card') AS carded,
    LOGICAL_OR(n = 'drive_in') AS drove,
    LOGICAL_OR(n = 'drive_failed') AS failed,
    DATE(MIN(timestamp), 'America/New_York') AS day,
    MIN(timestamp) AS first_seen,
    MAX(timestamp) AS last_seen
  FROM events
  WHERE sid IS NOT NULL
  GROUP BY sid
),
-- How far each session got, nested as the funnel nests it: 0 landed, 1 pressed
-- Play, 2 the loading screen went, 3 the title card, 4 the drive in.
staged AS (
  SELECT
    *,
    CASE
      WHEN played AND loaded AND carded AND drove THEN 4
      WHEN played AND loaded AND carded THEN 3
      WHEN played AND loaded THEN 2
      WHEN played THEN 1
      ELSE 0
    END AS stage
  FROM per_session
)
SELECT
  s.player AS vid,
  COUNT(*) AS sessions,
  COUNT(DISTINCT s.day) AS days,
  IFNULL(ANY_VALUE(v.days), 0) > 1 AS returning,
  COUNTIF(s.played) AS played,
  COUNTIF(s.loaded) AS loaded,
  COUNTIF(s.carded) AS carded,
  COUNTIF(s.drove) AS drove,
  COUNTIF(s.failed AND NOT s.drove) AS drive_failed,
  ['landed', 'play', 'loaded', 'card', 'drive'][OFFSET(MAX(s.stage))] AS farthest,
  ANY_VALUE(s.build HAVING MAX s.last_seen) AS build,
  ANY_VALUE(s.os HAVING MAX s.last_seen) AS os,
  ANY_VALUE(s.gpu HAVING MAX s.last_seen) AS gpu,
  ANY_VALUE(s.tier HAVING MAX s.last_seen) AS tier,
  ANY_VALUE(s.engine HAVING MAX s.last_seen) AS engine,
  NULLIF(ARRAY_AGG(IF(pl.country IS NULL, NULL, IFNULL(pl.city, '')) IGNORE NULLS ORDER BY s.last_seen DESC LIMIT 1)[SAFE_OFFSET(0)], '') AS city,
  NULLIF(ARRAY_AGG(IF(pl.country IS NULL, NULL, IFNULL(pl.region, '')) IGNORE NULLS ORDER BY s.last_seen DESC LIMIT 1)[SAFE_OFFSET(0)], '') AS region,
  NULLIF(ARRAY_AGG(IFNULL(pl.country, '') ORDER BY IF(pl.country IS NULL, 0, 1) DESC, s.last_seen DESC LIMIT 1)[SAFE_OFFSET(0)], '') AS country,
  MIN(s.first_seen) AS first_seen,
  MAX(s.last_seen) AS last_seen
FROM staged s
LEFT JOIN places pl USING (sid)
LEFT JOIN visitor_days v ON v.vid = s.player
GROUP BY s.player
ORDER BY last_seen DESC
LIMIT 200;
