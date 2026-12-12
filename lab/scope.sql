-- Use audit.sql as the claim_audit view. Count calls, including silent calls,
-- rather than treating each statement or webhook as a separate customer.
WITH per_call AS (
  SELECT c.id, c.variant, c.lang,
         COUNT(a.id) AS claims,
         MAX(CASE WHEN a.verdict = 'unsupported' THEN 1 ELSE 0 END) AS flagged
  FROM calls AS c LEFT JOIN claim_audit AS a ON a.id = c.id
  GROUP BY c.id, c.variant, c.lang
)
SELECT variant, lang, COUNT(*) AS calls,
       SUM(CASE WHEN claims > 0 THEN 1 ELSE 0 END) AS calls_with_claims,
       SUM(flagged) AS calls_to_review
FROM per_call
GROUP BY variant, lang
ORDER BY variant, lang;
