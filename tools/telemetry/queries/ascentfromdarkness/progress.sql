-- Group by event, splitting out safe lights, threats and stages. Never expose raw visitor IDs.
WITH real AS (
  SELECT timestamp, json_payload
  FROM `fps-csarko.global.dayhike-telemetry._AllLogs`
  WHERE IFNULL(JSON_VALUE(json_payload.build), '') != 'verify'
    AND (IFNULL(JSON_VALUE(json_payload.tester), '') != 'true' OR JSON_VALUE(json_payload.owner) = 'true')
    AND IFNULL(JSON_VALUE(json_payload.preview), '') != 'true'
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
      WHERE STARTS_WITH(JSON_VALUE(json_payload.path), '/ascentfromdarkness')
        AND JSON_VALUE(json_payload.sid) IS NOT NULL
        AND timestamp >= TIMESTAMP_SUB(CURRENT_TIMESTAMP(), INTERVAL 90 DAY)
    )
),
activity AS (
  SELECT JSON_VALUE(json_payload.sid) AS sid,
    IF(JSON_VALUE(json_payload.owner) = 'true', 'you', 'players') AS who,
    JSON_VALUE(json_payload.n) AS event_name,
    CASE JSON_VALUE(json_payload.n)
      WHEN 'phase' THEN JSON_VALUE(json_payload.phase)
      WHEN 'checkpoint' THEN JSON_VALUE(json_payload.light)
      WHEN 'respawn' THEN JSON_VALUE(json_payload.light)
      WHEN 'death' THEN JSON_VALUE(json_payload.cause)
    END AS detail
  FROM real
  WHERE JSON_VALUE(json_payload.svc) = 'telemetry'
    AND timestamp >= TIMESTAMP(DATE_SUB(DATE_ADD(CURRENT_DATE('America/New_York'), INTERVAL 1 DAY), INTERVAL 7 DAY), 'America/New_York') -- range
)
SELECT who, event_name, detail, COUNT(DISTINCT sid) AS sessions, COUNT(*) AS occurrences
FROM activity
WHERE event_name IS NOT NULL
GROUP BY who, event_name, detail
ORDER BY sessions DESC, event_name, detail;
