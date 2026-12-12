# Incident review | Where is Tuesday’s request?

**Scope** — Reproducible courier fault injection using fictional orders. The defect described here is a test condition, not a customer outage.

**Buyer complaint** — “I changed Monday to Tuesday, but the delivery page still has no confirmation.”

## Investigation

1. Check the last transcript and the proposed date. “Haan, par Monday nahi. Tuesday ko bhejna.” supersedes Monday. A subsequent time question must leave the POST count at zero.
2. Reproduce with **Timeout after save**. Approve Tuesday. The courier inserts a ledger row keyed by case and revision, then returns 504. The agent makes one read-only status request. Only a matching case, date, revision, accepted status and valid reference support acceptance.
3. Reproduce with **Timeout · unresolved**. The same status lookup returns 404. A missing receipt leaves the outcome unknown. It cannot justify announcing acceptance or blindly submitting again.
4. Compare **Wrong date on receipt**. Even an HTTP 200 must fail the business check if the receipt day differs. Route for review.
5. Inspect [the claim query](lab/audit.sql) and [scope query](lab/scope.sql). A receipt arriving after an assertion cannot justify it retroactively. Aggregate by call before calculating affected counts. The SQL audits emitted application claims. An audio audit would additionally require listening to what actually played.

## Root cause and mitigation

In the first fixture, the courier committed the change but the acknowledgement was lost. The failure was downstream of the date correction. In the second, the available evidence is insufficient to identify the cause. Do not conflate the two based on the shared HTTP status.

Preserve the request key, check status once and suppress duplicate submissions. Keep unknown outcomes pending. A real deployment needs durable reconciliation, operator ownership and a policy for late receipts.

## Merchant update for the unresolved case

> We recorded the buyer’s Tuesday preference. The courier hasn’t confirmed the request, so we have held off on submitting it again. Please check the original request reference before arranging a second attempt.

## Verification

Run `node test.mjs`. Two concurrent confirmations return one success and one conflict. Check the actual ledger row count independently. The test also exercises a wrong-date response and rate limit. Run `node lab/check.mjs` for negative controls and duplicate-count checks.
