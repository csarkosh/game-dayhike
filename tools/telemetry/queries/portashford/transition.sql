-- The black between Port Ashford's title card and its drive in, over the last
-- thirty days: one line for each kind of machine (`device`: `phone` where the
-- page's main input is touch, `desktop` otherwise; `low`: the session ran on
-- the low tier), a line for each device with every tier together (`low` is
-- `all`), and one line `all`.
-- Port Ashford's rows go to Day Hike's telemetry service, so they are in Day
-- Hike's table: they are read here by the session's `path` (`/portashford/...`).
-- `who` is `players` or `you`: your own sessions (`yours`, below), which
-- `real` drops, have lines of their own beside the players'.
-- Each `drive_in` row (`client/src/game/opening/openingRows.ts`) is the cut to
-- the drive in: `black_s` is the black past the card's own time (the title,
-- then the least of black after it: 7.05 s), and each stage's figures are
-- seconds from the card to when it first stood (`launched`, the session
-- launched under the card; `engine_ready`, the engine's ready; `road_wait_over`,
-- the road and the car's wait before the town is made; `built`, the town made;
-- `meshes`; `town`; `textures`; `car_made`; `car`; `models`; `stands`, all the
-- black waits for standing). `images_ahead_in` and `images_kept` come before
-- the card, so they read below zero. Each is a median and a 90th percentile;
-- a stage no row of a line had reads null. The black and the stages are read
-- over the drives whose page was never hidden between the card and the cut
-- (`hidMs` 0 or absent); `hidden_drives` counts the rest, and `hid_s_median`
-- is how long theirs was hidden. `cut_s_*` is from the engage to the cut
-- (`cutMs`), over every drive. `bound` counts the cuts that came by
-- the wait's bound (the road and the car were enough), and `kept_hit`,
-- `kept_built` and `kept_miss` how the drive in's town found the one the cold
-- open kept.
-- Of the sessions that had a `title_card`: `carded`; `cut`, those with a
-- `drive_in` after it; `failed`, a `drive_failed`; `hidden`, neither, and the
-- page was put in the background after the card (a `visibility` of `hidden`);
-- `lost`, none of those: the page was lost in the black, or still on it.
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
  SELECT timestamp, json_payload, 'you' AS who FROM yours
),
events AS (
  SELECT
    who,
    JSON_VALUE(json_payload.sid) AS sid,
    JSON_VALUE(json_payload.n) AS n,
    CAST(JSON_VALUE(json_payload.t) AS INT64) AS t,
    JSON_VALUE(json_payload.touch) = 'true' AS touch,
    JSON_VALUE(json_payload.low) = 'true' AS low,
    JSON_VALUE(json_payload.state) AS state,
    CAST(JSON_VALUE(json_payload.black) AS INT64) AS black_ms,
    CAST(JSON_VALUE(json_payload.launched) AS INT64) AS launched_ms,
    CAST(JSON_VALUE(json_payload.engineReady) AS INT64) AS engine_ready_ms,
    CAST(JSON_VALUE(json_payload.roadWaitOver) AS INT64) AS road_wait_over_ms,
    CAST(JSON_VALUE(json_payload.built) AS INT64) AS built_ms,
    CAST(JSON_VALUE(json_payload.meshes) AS INT64) AS meshes_ms,
    CAST(JSON_VALUE(json_payload.town) AS INT64) AS town_ms,
    CAST(JSON_VALUE(json_payload.textures) AS INT64) AS textures_ms,
    CAST(JSON_VALUE(json_payload.carMade) AS INT64) AS car_made_ms,
    CAST(JSON_VALUE(json_payload.car) AS INT64) AS car_ms,
    CAST(JSON_VALUE(json_payload.models) AS INT64) AS models_ms,
    CAST(JSON_VALUE(json_payload.stands) AS INT64) AS stands_ms,
    CAST(JSON_VALUE(json_payload.imagesAheadIn) AS INT64) AS images_ahead_in_ms,
    CAST(JSON_VALUE(json_payload.imagesKept) AS INT64) AS images_kept_ms,
    JSON_VALUE(json_payload.bound) = 'true' AS bound,
    JSON_VALUE(json_payload.kept) AS kept,
    CAST(JSON_VALUE(json_payload.hidMs) AS INT64) AS hid_ms,
    CAST(JSON_VALUE(json_payload.cutMs) AS INT64) AS cut_ms,
    timestamp
  FROM play
  WHERE JSON_VALUE(json_payload.svc) = 'telemetry'
    AND JSON_VALUE(json_payload.n) IN ('title_card', 'drive_in', 'drive_failed', 'visibility')
    AND timestamp >= TIMESTAMP(DATE_SUB(DATE_ADD(CURRENT_DATE('America/New_York'), INTERVAL 1 DAY), INTERVAL 30 DAY), 'America/New_York') -- range
),
cards AS (
  SELECT who, sid, MIN(t) AS card_t, LOGICAL_OR(touch) AS touch, LOGICAL_OR(low) AS low
  FROM events
  WHERE n = 'title_card'
  GROUP BY who, sid
),
per_session AS (
  SELECT
    c.who,
    c.sid,
    IF(c.touch, 'phone', 'desktop') AS device,
    IFNULL(c.low, FALSE) AS low,
    LOGICAL_OR(e.n = 'drive_in' AND e.t >= c.card_t) AS cut,
    LOGICAL_OR(e.n = 'drive_failed' AND e.t >= c.card_t) AS failed,
    LOGICAL_OR(e.n = 'visibility' AND e.state = 'hidden' AND e.t >= c.card_t) AS hidden,
    MAX(timestamp) AS last_at
  FROM cards AS c
  JOIN events AS e USING (sid)
  GROUP BY c.who, c.sid, c.touch, c.low
),
drives AS (
  SELECT d.* EXCEPT (who), s.who, s.device, s.low AS low_tier
  FROM events AS d
  JOIN per_session AS s USING (sid)
  WHERE d.n = 'drive_in'
),
outcomes AS (
  SELECT
    who,
    grp.device,
    grp.low,
    COUNT(*) AS carded,
    COUNTIF(cut) AS cut,
    COUNTIF(NOT cut AND failed) AS failed,
    COUNTIF(NOT cut AND NOT failed AND hidden) AS hidden,
    COUNTIF(NOT cut AND NOT failed AND NOT hidden) AS lost,
    MAX(last_at) AS last_seen
  FROM per_session,
    UNNEST([STRUCT(device AS device, CAST(low AS STRING) AS low), STRUCT(device AS device, 'all' AS low), STRUCT('all' AS device, 'all' AS low)]) AS grp
  GROUP BY who, grp.device, grp.low
),
stages AS (
  SELECT
    who,
    grp.device,
    grp.low,
    COUNT(*) AS drives,
    COUNTIF(IFNULL(hid_ms, 0) > 0) AS hidden_drives,
    ROUND(APPROX_QUANTILES(IF(IFNULL(hid_ms, 0) > 0, hid_ms, NULL), 100 IGNORE NULLS)[OFFSET(50)] / 1000, 1) AS hid_s_median,
    ROUND(APPROX_QUANTILES(cut_ms, 100 IGNORE NULLS)[OFFSET(50)] / 1000, 1) AS cut_s_median,
    ROUND(APPROX_QUANTILES(cut_ms, 100 IGNORE NULLS)[OFFSET(90)] / 1000, 1) AS cut_s_p90,
    ROUND(APPROX_QUANTILES(IF(IFNULL(hid_ms, 0) = 0, black_ms, NULL), 100 IGNORE NULLS)[OFFSET(50)] / 1000, 1) AS black_s_median,
    ROUND(APPROX_QUANTILES(IF(IFNULL(hid_ms, 0) = 0, black_ms, NULL), 100 IGNORE NULLS)[OFFSET(90)] / 1000, 1) AS black_s_p90,
    ROUND(APPROX_QUANTILES(IF(IFNULL(hid_ms, 0) = 0, launched_ms, NULL), 100 IGNORE NULLS)[OFFSET(50)] / 1000, 1) AS launched_s_median,
    ROUND(APPROX_QUANTILES(IF(IFNULL(hid_ms, 0) = 0, launched_ms, NULL), 100 IGNORE NULLS)[OFFSET(90)] / 1000, 1) AS launched_s_p90,
    ROUND(APPROX_QUANTILES(IF(IFNULL(hid_ms, 0) = 0, engine_ready_ms, NULL), 100 IGNORE NULLS)[OFFSET(50)] / 1000, 1) AS engine_ready_s_median,
    ROUND(APPROX_QUANTILES(IF(IFNULL(hid_ms, 0) = 0, engine_ready_ms, NULL), 100 IGNORE NULLS)[OFFSET(90)] / 1000, 1) AS engine_ready_s_p90,
    ROUND(APPROX_QUANTILES(IF(IFNULL(hid_ms, 0) = 0, road_wait_over_ms, NULL), 100 IGNORE NULLS)[OFFSET(50)] / 1000, 1) AS road_wait_over_s_median,
    ROUND(APPROX_QUANTILES(IF(IFNULL(hid_ms, 0) = 0, road_wait_over_ms, NULL), 100 IGNORE NULLS)[OFFSET(90)] / 1000, 1) AS road_wait_over_s_p90,
    ROUND(APPROX_QUANTILES(IF(IFNULL(hid_ms, 0) = 0, built_ms, NULL), 100 IGNORE NULLS)[OFFSET(50)] / 1000, 1) AS built_s_median,
    ROUND(APPROX_QUANTILES(IF(IFNULL(hid_ms, 0) = 0, built_ms, NULL), 100 IGNORE NULLS)[OFFSET(90)] / 1000, 1) AS built_s_p90,
    ROUND(APPROX_QUANTILES(IF(IFNULL(hid_ms, 0) = 0, meshes_ms, NULL), 100 IGNORE NULLS)[OFFSET(50)] / 1000, 1) AS meshes_s_median,
    ROUND(APPROX_QUANTILES(IF(IFNULL(hid_ms, 0) = 0, meshes_ms, NULL), 100 IGNORE NULLS)[OFFSET(90)] / 1000, 1) AS meshes_s_p90,
    ROUND(APPROX_QUANTILES(IF(IFNULL(hid_ms, 0) = 0, town_ms, NULL), 100 IGNORE NULLS)[OFFSET(50)] / 1000, 1) AS town_s_median,
    ROUND(APPROX_QUANTILES(IF(IFNULL(hid_ms, 0) = 0, town_ms, NULL), 100 IGNORE NULLS)[OFFSET(90)] / 1000, 1) AS town_s_p90,
    ROUND(APPROX_QUANTILES(IF(IFNULL(hid_ms, 0) = 0, textures_ms, NULL), 100 IGNORE NULLS)[OFFSET(50)] / 1000, 1) AS textures_s_median,
    ROUND(APPROX_QUANTILES(IF(IFNULL(hid_ms, 0) = 0, textures_ms, NULL), 100 IGNORE NULLS)[OFFSET(90)] / 1000, 1) AS textures_s_p90,
    ROUND(APPROX_QUANTILES(IF(IFNULL(hid_ms, 0) = 0, car_made_ms, NULL), 100 IGNORE NULLS)[OFFSET(50)] / 1000, 1) AS car_made_s_median,
    ROUND(APPROX_QUANTILES(IF(IFNULL(hid_ms, 0) = 0, car_made_ms, NULL), 100 IGNORE NULLS)[OFFSET(90)] / 1000, 1) AS car_made_s_p90,
    ROUND(APPROX_QUANTILES(IF(IFNULL(hid_ms, 0) = 0, car_ms, NULL), 100 IGNORE NULLS)[OFFSET(50)] / 1000, 1) AS car_s_median,
    ROUND(APPROX_QUANTILES(IF(IFNULL(hid_ms, 0) = 0, car_ms, NULL), 100 IGNORE NULLS)[OFFSET(90)] / 1000, 1) AS car_s_p90,
    ROUND(APPROX_QUANTILES(IF(IFNULL(hid_ms, 0) = 0, models_ms, NULL), 100 IGNORE NULLS)[OFFSET(50)] / 1000, 1) AS models_s_median,
    ROUND(APPROX_QUANTILES(IF(IFNULL(hid_ms, 0) = 0, models_ms, NULL), 100 IGNORE NULLS)[OFFSET(90)] / 1000, 1) AS models_s_p90,
    ROUND(APPROX_QUANTILES(IF(IFNULL(hid_ms, 0) = 0, stands_ms, NULL), 100 IGNORE NULLS)[OFFSET(50)] / 1000, 1) AS stands_s_median,
    ROUND(APPROX_QUANTILES(IF(IFNULL(hid_ms, 0) = 0, stands_ms, NULL), 100 IGNORE NULLS)[OFFSET(90)] / 1000, 1) AS stands_s_p90,
    ROUND(APPROX_QUANTILES(IF(IFNULL(hid_ms, 0) = 0, images_ahead_in_ms, NULL), 100 IGNORE NULLS)[OFFSET(50)] / 1000, 1) AS images_ahead_in_s_median,
    ROUND(APPROX_QUANTILES(IF(IFNULL(hid_ms, 0) = 0, images_ahead_in_ms, NULL), 100 IGNORE NULLS)[OFFSET(90)] / 1000, 1) AS images_ahead_in_s_p90,
    ROUND(APPROX_QUANTILES(IF(IFNULL(hid_ms, 0) = 0, images_kept_ms, NULL), 100 IGNORE NULLS)[OFFSET(50)] / 1000, 1) AS images_kept_s_median,
    ROUND(APPROX_QUANTILES(IF(IFNULL(hid_ms, 0) = 0, images_kept_ms, NULL), 100 IGNORE NULLS)[OFFSET(90)] / 1000, 1) AS images_kept_s_p90,
    COUNTIF(bound) AS bound,
    COUNTIF(kept = 'hit') AS kept_hit,
    COUNTIF(kept = 'built') AS kept_built,
    COUNTIF(kept = 'miss') AS kept_miss
  FROM drives,
    UNNEST([STRUCT(device AS device, CAST(low_tier AS STRING) AS low), STRUCT(device AS device, 'all' AS low), STRUCT('all' AS device, 'all' AS low)]) AS grp
  GROUP BY who, grp.device, grp.low
)
SELECT o.who, o.device, o.low, o.carded, o.cut, o.failed, o.hidden, o.lost, s.* EXCEPT (who, device, low), o.last_seen
FROM outcomes AS o
LEFT JOIN stages AS s ON s.who = o.who AND s.device = o.device AND s.low = o.low
ORDER BY IF(o.who = 'players', 0, 1), IF(o.device = 'all', 0, 1), o.device, o.low;
