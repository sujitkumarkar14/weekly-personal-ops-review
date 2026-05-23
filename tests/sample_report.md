# Sample weekly report narrative (deterministic scaffolding)

_Subject_: `Weekly Personal Ops Review: 2026-05-19 → 2026-05-23`

## Executive Summary

- Quiet ingest week — double-check Gmail labels, calendar bindings, and sheet tabs. *(shown when collectors return zero signals)*
- Heuristic scaffolding + optional Gemini polishing when `GEMINI_API_KEY` configured.

## What Moved

| item | evidence | source |
| --- | --- | --- |
| Ship pricing page tweaks | … | `tasks_sheet` |
| Retro / planning · Friday | … | `calendar` |

## What Stalled

| item | reason | suggested_next_action |
| --- | --- | --- |
| Invoice Acme backlog | Likely overdue task vs due heuristic. | Schedule a crisp 25-minute unblock. |

## Decisions Made

| decision | context | source |
| --- | --- | --- |
| Pricing experiment decision | … | `notes_sheet` |

## Open Loops

| loop | owner | suggested_next_action |
| --- | --- | --- |
| Partnership diligence thread *(when waiting <3 days)* | (you) | Draft a concise follow-up anchored on snippets only. |

## Follow-ups Needed

| person_or_topic | why |
| --- | --- |
| **Top 5 next-action pool** surfaced from Gmail + waiting buckets | Guided by heuristic templates — never quoting full threads. |

## Saved Links Worth Reviewing

| title | url | why_review |
| --- | --- | --- |
| AI memo worth skimming | https://example.com/strategy-ai | Evidence / bookmark notes |

## Source Counts (footer)

```
{
  "calendar_events_collected": 1,
  "email_threads_collected": 1,
  "tasks_collected": 2,
  "notes_collected": 1,
  "saved_links_collected": 1
}
```

> **Privacy note**: real runs intentionally avoid full Gmail bodies (`INCLUDE_EMAIL_BODY=false` by default) and only crawl configured labels listed in `GMAIL_LABELS_TO_SCAN`.
