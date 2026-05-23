# Classifier heuristic tests (manual / mental model)

These are lightweight expectations for `Classifier.gs` rule tagging. Apps Script lacks a bundled unit-test runner here, so translate them into spreadsheet fixtures or Gmail label smoke tests during onboarding.

## Bucket: **moved**

| Signal | Fixture idea | Expected |
| --- | --- | --- |
| Task completed flag | Tasks tab `status=done` with `completed_date` inside operational week window | Lands in **moved** |
| Gmail done label | Thread tagged `Done`/`Sent`, status becomes `completed_mail` | Lands in **moved** |
| Calendar happened | Collector sets `event_occurred`-style status OR end timestamp before review moment without cancel keywords | Lands in **moved** |

## Bucket: **stalled**

| Signal | Fixture idea | Expected |
| --- | --- | --- |
| Overdue sheet task | `due_date` before review moment while not done | Lands in **stalled** |
| Waiting mail age | Gmail label `Waiting` + `last_message_date` older than ~3 days | Lands in **stalled** (+ **open_loop** for younger waits) |
| Stale bookmarks | Saved link marked `open` + `date_saved` ~14 days old | Lands in **stalled** |

## Bucket: **needs_action**

| Signal | Fixture idea | Expected |
| --- | --- | --- |
| Task due soon horizon | Sheet/API due date falls between Monday lookback slack and Friday+10 days | Lands in **needs_action** |
| Gmail Action/Follow-Up | Threads tagged `Action` or `FollowUp` | Lands in **needs_action** via Gmail status heuristic |
| Note with scratchpad next step | Notes tab `next_action` length meaningful | Lands in **needs_action** |

## Bucket: **decision**

| Signal | Fixture idea | Expected |
| --- | --- | --- |
| Note type literal | Notes `type=decision` | Lands in **decision** |
| Gmail Decision label | Labels include `Decision` | Lands via Gmail status heuristic |
| Calendar keyword | Title includes `retro`, `strategy`, etc. | Heuristic buckets into **decision** |

## Bucket: **saved_for_later**

| Fixture | Saved link flagged `research/later/consume/open` **without** priority flag and not stale (>14 days) |

## Quiet week path

Collectors return empty arrays ⇒ counts all zero ⇒ deterministic scaffolding inserts “quiet ingest” executive summary bullets.
