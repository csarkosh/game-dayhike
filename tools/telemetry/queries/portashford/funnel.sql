-- Port Ashford's funnel: of the sessions in the range, how many landed
-- (rendered a route: a `page` row), pressed Play (`play`), saw the opening's
-- loading screen go (`cold_loaded`), reached the title card (`title_card`) and
-- cut to the drive in (`drive_in`). The stages nest per session over the
-- whole range: a session counts at a stage only where it counted at the one
-- before, so each number is at most the last. Port Ashford has no matches, outcomes or
-- climbs; its opening is its funnel.
-- Beside the stages: `turned_away`, of the sessions that landed, those the
-- page's load check turned away (as Day Hike's `funnel.sql` counts them,
-- `software_away` included); `resumed`, of those that pressed Play, the ones
-- whose Play was Resume (`play` with `resume`), which never plays the opening
-- and so reaches no later stage; and `drive_failed`, of those that reached the
-- card, the ones whose drive failed (`drive_failed`) and never cut to it.
-- `who` is `players` or `you`: your own sessions (`yours`, below) are out of
-- the players' lines and have one line of their own, `you` over every build.
-- The players have one line a build, newest first, and one line `all` over
-- every build, the headline; a session is on the build of its last row.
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
-- The visitors the load check turned away on a software renderer: hardware
-- acceleration is off in their browser, or it found no graphics card. Their
-- `gpu` names SwiftShader as an automated browser's does, so `real` drops
-- every row of theirs, and they are who the `turned_away` row was made for.
-- These are the `turned_away` rows `real` dropped for that name alone: from a
-- browser that is not automated (no `wd`, no `HeadlessChrome`) and is none of
-- the rest `real` leaves out. The same text in `funnel.sql` and `errors.sql`.
software_away AS (
  SELECT timestamp, json_payload
  FROM `fps-csarko.global.dayhike-telemetry._AllLogs`
  WHERE JSON_VALUE(json_payload.n) = 'turned_away'
    AND IFNULL(JSON_VALUE(json_payload.gpu), '') LIKE '%SwiftShader%'
    AND IFNULL(JSON_VALUE(json_payload.build), '') != 'verify'
    AND IFNULL(JSON_VALUE(json_payload.tester), '') != 'true'
    AND IFNULL(JSON_VALUE(json_payload.verify), '') != 'true'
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
-- Your own sessions: the rows the server marked as yours by your home address
-- (`owner`), which `real` drops as a tester's, of Port Ashford's sessions only,
-- and otherwise as `real` reads them: not the deploy's verification, not a
-- preview channel's page (`preview`), not the stills shoot, not a headless or
-- automated browser. A browser marked a tester by hand is in neither line.
yours AS (
  SELECT timestamp, json_payload
  FROM `fps-csarko.global.dayhike-telemetry._AllLogs`
  WHERE IFNULL(JSON_VALUE(json_payload.owner), '') = 'true'
    AND IFNULL(JSON_VALUE(json_payload.preview), '') != 'true'
    AND IFNULL(JSON_VALUE(json_payload.build), '') != 'verify'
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
play AS (
  SELECT timestamp, json_payload, 'players' AS who FROM real
  UNION ALL
  SELECT timestamp, json_payload, 'players' AS who FROM software_away
  UNION ALL
  SELECT timestamp, json_payload, 'you' AS who FROM yours
),
events AS (
  SELECT
    who,
    JSON_VALUE(json_payload.sid) AS sid,
    JSON_VALUE(json_payload.build) AS build,
    JSON_VALUE(json_payload.n) AS n,
    JSON_VALUE(json_payload.resume) AS resume,
    timestamp
  FROM play
  WHERE JSON_VALUE(json_payload.svc) = 'telemetry'
    AND timestamp >= TIMESTAMP(DATE_SUB(DATE_ADD(CURRENT_DATE('America/New_York'), INTERVAL 1 DAY), INTERVAL 7 DAY), 'America/New_York') -- range
),
per_session AS (
  SELECT
    who,
    sid,
    ANY_VALUE(build HAVING MAX timestamp) AS build,
    LOGICAL_OR(n IN ('page', 'turned_away')) AS landed,
    LOGICAL_OR(n = 'turned_away') AS turned,
    LOGICAL_OR(n = 'play') AS played,
    LOGICAL_OR(n = 'play' AND IFNULL(resume, '') NOT IN ('', '0', 'false')) AS resumed,
    LOGICAL_OR(n = 'cold_loaded') AS loaded,
    LOGICAL_OR(n = 'title_card') AS carded,
    LOGICAL_OR(n = 'drive_in') AS drove,
    LOGICAL_OR(n = 'drive_failed') AS failed,
    MIN(timestamp) AS first_seen,
    MAX(timestamp) AS last_seen
  FROM events
  WHERE sid IS NOT NULL
  GROUP BY who, sid
),
nested AS (
  SELECT
    who,
    sid,
    build,
    landed,
    landed AND turned AS turned_away,
    landed AND played AS pressed_play,
    landed AND played AND resumed AS resumed,
    landed AND played AND loaded AS loaded,
    landed AND played AND loaded AND carded AS carded,
    landed AND played AND loaded AND carded AND drove AS drove,
    landed AND played AND loaded AND carded AND failed AND NOT drove AS drive_failed,
    first_seen,
    last_seen
  FROM per_session
)
SELECT
  who,
  grp AS build,
  COUNTIF(landed) AS landed,
  COUNTIF(turned_away) AS turned_away,
  COUNTIF(pressed_play) AS pressed_play,
  COUNTIF(resumed) AS resumed,
  COUNTIF(loaded) AS loaded,
  COUNTIF(carded) AS carded,
  COUNTIF(drove) AS drove,
  COUNTIF(drive_failed) AS drive_failed,
  COUNT(*) AS sessions,
  MIN(first_seen) AS first_seen,
  MAX(last_seen) AS last_seen
FROM nested, UNNEST(IF(nested.who = 'you', ['all'], [nested.build, 'all'])) AS grp
GROUP BY who, grp
ORDER BY IF(who = 'players', 0, 1), IF(grp = 'all', 0, 1), last_seen DESC;
