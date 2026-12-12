-- Which customer-facing statements were unsupported WHEN they were made?
-- One row per statement. A late receipt cannot retroactively justify a claim.
SELECT c.id, c.variant, c.lang, s.seq AS turn, s.day, s.ref,
       CASE WHEN EXISTS (
         SELECT 1 FROM events AS r
         WHERE r.id = s.id AND r.kind = 'receipt' AND r.seq < s.seq
           AND r.day = s.day AND r.rev = s.rev AND r.ref = s.ref
       ) THEN 'supported' ELSE 'unsupported' END AS verdict
FROM events AS s JOIN calls AS c ON c.id = s.id
WHERE s.kind = 'claim'
ORDER BY c.id, s.seq;
