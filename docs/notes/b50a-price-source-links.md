# b50a-price-source-links

The WAF detection runs of 27 Dec flagged the source link of the staff electricity price and exchange rate entries (rule 931130). Both get the same scoped exclusion as the fuel price.

## CHANGELOG

### Fixed

- B50a: the test WAF no longer flags the source link of an electricity price or an exchange rate.

## AI-USAGE

| Date            | Step | What was done                                                        |
| --------------- | ---- | -------------------------------------------------------------------- |
| Mon 28 Dec 2026 | B50a | Cloud thread (Claude Sonnet): two scoped exclusions, proven by test. |

## decisions-log

| Date            | Step | Decision                                                                                                               | Why                                                             |
| --------------- | ---- | ---------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------- |
| Mon 28 Dec 2026 | B50a | Decided by Claude (technical): exclude 931130 for `p_source_url` on the electricity price and exchange rate calls too. | A source link on another domain is the expected value in these. |
