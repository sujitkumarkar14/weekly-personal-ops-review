# weekly-personal-ops-review

Weekly **personal operations review** on Google’s free stack: Sheets as source of truth, Calendar + Gmail (label‑scoped, snippet‑first), optional Tasks, Gemini (optional), MailApp email, optional Drive Docs. Built for solo founders/builders/operators—**signals, not surveillance**.

**Step-by-step setup for every feature:** see [`HOW-TO.md`](HOW-TO.md) (plug-and-play for founders, agencies, freelancers, students, and ops-minded individuals).

---

## Architecture

```mermaid
flowchart LR
  Sheet[Spreadsheet Hub]
  Cal[CalendarCollector]
  Gm[GmailCollector]
  Ts[TasksCollector]
  N[Sheets/Link collectors]
  Cl[Classifier]
  Gem[GeminiClient]
  Rpt[ReportBuilder]
  Mail[MailApp email]
  Doc[Google Doc]

  Sheet --> Cal
  Sheet --> Gm
  Sheet --> Ts
  Sheet --> N
  Cal --> Cl
  Gm --> Cl
  Ts --> Cl
  N --> Cl
  Cl --> Gem
  Gem --> Rpt
  Cl --> Rpt
  Rpt --> Mail
  Rpt --> Doc
```

Execution window: Monday 00:00 → Friday 23:59:59 **in the Apps Script project timezone** (keep `TIMEZONE` in Config aligned for display).

---

## Free‑tier constraints

| Limit | Default |
| ----- | ------- |
| `MAX_EMAIL_THREADS` | 30 |
| `MAX_CALENDAR_EVENTS` | 50 |
| `MAX_TASKS` | 50 |
| `MAX_LINKS` | 25 |

Fits Apps Script ~6‑minute quota for typical personal volumes.

---

## Final file tree

```
weekly-personal-ops-review/
  README.md
  HOW-TO.md
  appsscript.json
  Code.gs
  Config.gs
  CalendarCollector.gs
  GmailCollector.gs
  TasksCollector.gs
  SheetsCollector.gs
  LinkCollector.gs
  Normalizer.gs
  Classifier.gs
  GeminiClient.gs
  ReportBuilder.gs
  EmailSender.gs
  DriveStorage.gs
  Logger.gs
  Setup.gs
  tests/
    classifier_tests.md
    sample_input.json
    sample_report.md
```

---

## Setup steps

For a full plug-and-play walkthrough (tabs, Script Properties, every Config key, and triggers), open **[`HOW-TO.md`](HOW-TO.md)**.

1. Create a Google Sheet bound to this Apps Script project (paste/clasp-push these `.gs` files + `appsscript.json`).
2. Open the spreadsheet, run **`setup()`** — creates tabs and seeds **Config**.
3. Set **Script property** `ACTIVE_SPREADSHEET_ID` to the spreadsheet ID if triggers run headless without an “active” sheet.
4. Add **`GEMINI_API_KEY`** under **Project Settings → Script properties** (preferred; do not commit).
5. Create Gmail labels listed in **`GMAIL_LABELS_TO_SCAN`** (exact names).
6. Run **`generateSampleReport()`** or **`runDryRun()`** before **`SEND_EMAIL=true`**.
7. Run **`installTrigger()`** once for the Friday cadence.

**Suggested workbook title:** “Personal Ops Review Hub” (`SUGGESTED_SPREADSHEET_TITLE` in `Config.gs`).

### Sheet tabs & columns

| Tab | Purpose |
| --- | ------- |
| `Config` | `key \| value \| notes` |
| `Tasks` | `id \| title \| status \| due_date \| completed_date \| project \| notes \| created_at \| updated_at` |
| `Notes` | `date \| topic \| note \| type \| status \| next_action \| created_at` |
| `SavedLinks` | `date_saved \| title \| url \| topic \| why_saved \| status \| notes` |
| `RawItems` | per‑run ingest audit |
| `WeeklyReports` | `run_id \| week_start \| week_end \| report_doc_url \| email_sent \| created_at \| status` |
| `RunLog` | structured logs |

---

## Required scopes & APIs (`appsscript.json`)

| OAuth scope | Role |
| ----------- | ---- |
| `spreadsheets` | Hub CRUD |
| `calendar.events.readonly` | Events |
| `gmail.readonly` | Label‑scoped searches only |
| `gmail.compose` | `MailApp.sendEmail` |
| `drive` | Move Docs into folder |
| `documents` | Create archived report |

**Advanced service:** **Tasks API** — enable under **Services** in the script editor when `TASK_SOURCE` is `tasks_api` or `both`.

---

## Gemini API key (Script properties)

1. Apps Script → **Project settings** → **Script properties**.
2. Add `GEMINI_API_KEY` with your AI Studio key.
3. Optionally set **`GEMINI_MODEL`** in Config (seed default aligns with widely available **`gemini-2.0-flash`**).

If Gemini is missing or errors, **`ReportBuilder`** still builds a deterministic JSON scaffold and email sections.

---

## Authorize Calendar / Gmail / Drive

Running **`runDryRun()`** prompts OAuth for the scopes above. Gmail only reads threads matching **`GMAIL_LABELS_TO_SCAN`** plus `newer_than:<GMAIL_DAYS_LOOKBACK>d`. **`INCLUDE_EMAIL_BODY`** defaults to snippets only.

---

## How to run a dry‑run

In the Apps Script editor, run **`runDryRun()`**.

- **`SEND_EMAIL` is forced off** (`Config.gs`).
- Outputs go to **`RunLog`**, **`RawItems`**, optional **Google Doc** if `SAVE_GOOGLE_DOC=true`.
- Check **Executions** and **Logs** if something degrades.

**`generateSampleReport()`** runs the pipeline on embedded/sample items (no Calendar/Gmail I/O).

---

## Install the Friday trigger

Run **`installTrigger()`** once. It skips creation if **`runWeeklyReview`** trigger already exists. Default: **Friday 17:00** in **`Session.getScriptTimeZone()`**.

---

## Customize Gmail labels & Notes / Saved Links

- **`GMAIL_LABELS_TO_SCAN`:** comma‑separate exact label names (`Action`, `Waiting`, …). Under the hood each label uses `label:"Name"` in search.
- **Notes:** use `next_action`, `status`, `type=decision` to steer classifier buckets.
- **SavedLinks:** HTTPS URLs only in collector; **`priority`** in status/`priority_flag_link` boosts **needs_action**; stale open links (>~14 days) surface as **stalled**.

---

## Troubleshooting

| Issue | Hint |
| ----- | ---- |
| “Open spreadsheet first” | Set `ACTIVE_SPREADSHEET_ID` or bind script to sheet. |
| Gmail always empty | Fix label spelling; labels must exist. |
| Tasks API missing | Advanced service + `TASK_SOURCE` or fall back to `sheet`. |
| Doc save fails | `REPORT_DRIVE_FOLDER_ID`, sharing, **`drive` + `documents`**. |
| Gemini 400/JSON | Logs warn; deterministic report still lands. |

---

## Privacy & safety

- Recipient = **`REPORT_RECIPIENT_EMAIL`** only.
- No global inbox crawl; labelled threads only; **`INCLUDE_EMAIL_BODY=false`** default.
- **Logger** masks API‑key‑like tokens in **`details`**.
- Raw rows may contain snippets — rotate/clear **`RawItems`** periodically if you want zero retention.

---

## Persona tweaks

| Persona | Knobs |
| ------- | ----- |
| **Founder** | Strong `Decision` label + sprint/review calendars + decision‑type Notes. |
| **Developer** | Labels for PRs/on‑call/incidents; SavedLinks for RFCs/design docs. |
| **Agency owner** | Nested client labels (`Client/Acme/Waiting`) — still label‑scoped queries. |

---

## Main entry points (`Code.gs`)

| Function | Use |
| -------- | --- |
| `setup()` | First‑time workbook schema |
| `installTrigger()` | Weekly Friday automation |
| `runWeeklyReview()` | Production |
| `runDryRun()` | Safe rehearsal |
| `generateSampleReport()` | Demo/sample path |
