# HOW-TO: Plug-and-play Weekly Personal Ops Review

This guide is for **founders, agency owners, freelancers, students, and anyone** who wants a calm, repeatable weekly review on Google’s free stack (Sheets + Apps Script). You wire up each feature once, then automation does the heavy lifting every week.

High-level architecture and limits are summarized in [`README.md`](README.md)—use this doc for step-by-step setup and every knob.

---

## Table of contents

1. [What you get](#1-what-you-get)
2. [Prerequisites](#2-prerequisites)
3. [Install the code on your Spreadsheet](#3-install-the-code-on-your-spreadsheet)
4. [Run `setup()` and understand your workbook](#4-run-setup-and-understand-your-workbook)
5. [Script Properties (secrets & headless runs)](#5-script-properties-secrets--headless-runs)
6. [Config sheet: every key explained](#6-config-sheet-every-key-explained)
7. [Feature guides (plug-in order)](#7-feature-guides-plug-in-order)
   - [Calendar](#71-calendar)
   - [Gmail](#72-gmail)
   - [Tasks (sheet vs Google Tasks API)](#73-tasks-sheet-vs-google-tasks-api)
   - [Notes (`Notes` tab)](#74-notes-notes-tab)
   - [Saved links (`SavedLinks` tab)](#75-saved-links-savedlinks-tab)
   - [Classifier & report sections (automatic)](#76-classifier--report-sections-automatic)
   - [Gemini enrichment (optional)](#77-gemini-enrichment-optional)
   - [Email delivery](#78-email-delivery)
   - [Archived Google Doc in Drive](#79-archived-google-doc-in-drive)
8. [The “week” window (Monday–Friday)](#8-the-week-window-mondayfriday)
9. [Running the automation](#9-running-the-automation)
10. [Where to look after each run](#10-where-to-look-after-each-run)
11. [Weekly trigger (Friday)](#11-weekly-trigger-friday)
12. [Troubleshooting](#12-troubleshooting)
13. [Quick starts by persona](#13-quick-starts-by-persona)

---

## 1. What you get

- **One Spreadsheet hub** (`Config`, `Tasks`, `Notes`, `SavedLinks`, plus audit tabs).
- A weekly pull of **signals** from Calendar, **label-scoped** Gmail (not your whole inbox), optional **Google Tasks** and/or sheet tasks, plus your structured notes and links.
- **Classification** into buckets used to build your report (moved vs stalled vs follow-ups, etc.).
- Optional **Gemini** pass to tighten narrative; if Gemini is missing or fails, you still get a **full deterministic** report section set.
- **One email** to the address you choose (HTML + plain text), and optionally a **Google Doc** saved into a Drive folder.

Design goal: **signals, not surveillance**—defaults favor snippets over full bodies and labeled mail only.

---

## 2. Prerequisites

| Requirement | Notes |
|-------------|--------|
| Google account | Same account owns the spreadsheet and authorizes Gmail/Calendar/etc. |
| New or existing Google Sheet | Bound Apps Script projects are easiest (“container-bound”). |
| Optional: Gemini API key | From [Google AI Studio](https://aistudio.google.com/) (`GEMINI_API_KEY` via Script Properties). |
| Gmail labels | You create labels matching **exact** names in Config (case-sensitive). |

No paid subscription is required for the core workflow; Gemini may have its own quotas/pricing depending on your key.

---

## 3. Install the code on your Spreadsheet

You can deploy either way—the bound-script path is fastest for beginners.

### Option A — Spreadsheet-bound script (recommended)

1. Create a blank Google Sheet (suggested title: **Personal Ops Review Hub**—matches `SUGGESTED_SPREADSHEET_TITLE` in `Config.gs`).
2. **Extensions → Apps Script**.
3. Delete any default content in `Code.gs`.
4. Add each `.gs` file from this repo (plus `appsscript.json` via manifest if you use **clasp**; in the UI, Advanced Services mirror `appsscript.json`).

**Critical:** Ensure these match this repo:

- **`appsscript.json`** OAuth scopes (`spreadsheets`, `calendar.events.readonly`, `gmail.readonly`, `gmail.compose`, `drive`, `documents`).
- **Advanced service “Tasks API”**: In the Apps Script editor, **Services** (+) → add **Tasks API v1**. Required when `TASK_SOURCE` is `tasks_api` or `both`.

Save the project (Ctrl/Cmd-S).

### Option B — `clasp` (developers)

Use [clasp](https://github.com/google/clasp) to push this folder to a Sheets-bound or standalone project. Bind the deployment to your hub spreadsheet ID in Google Cloud / Apps Script project settings so `SpreadsheetApp.getActiveSpreadsheet()` works—or rely on **`ACTIVE_SPREADSHEET_ID`** (see below).

---

## 4. Run `setup()` and understand your workbook

All functions below live in **`Code.gs`** / **`Setup.gs`** unless noted.

### First open

1. Open your **human-facing** Spreadsheet tab (not only the Apps Script tab).
2. In Apps Script, select **`setup`** → **Run**.
3. Approve OAuth the first time (Calendar, Gmail, etc., per `README.md`).
4. Return to the Sheet: tabs and Config seed rows appear.

### Tabs created (`setup()` → `Setup.gs`)

| Tab | Your job | System job |
|-----|----------|------------|
| **Config** | Edit `value` cells for behavior | Read on every run |
| **Tasks** | Maintain tasks (sheet mode) | Ingest rows |
| **Notes** | Log decisions / open thoughts | Ingest qualifying rows |
| **SavedLinks** | Bookmarks worth revisiting | Ingest HTTPS links |
| **RawItems** | Optional audit / privacy hygiene | Append one row **per collected item** per run |
| **WeeklyReports** | History | Append one summary row per run |
| **RunLog** | Debug trail | Structured append-only log |

Header rows are enforced by **`setup()`**; don’t rename headers without updating code.

---

## 5. Script Properties (secrets & headless runs)

Apps Script → **Project Settings** → **Script properties**.

| Property | Required? | Purpose |
|----------|-----------|---------|
| **`ACTIVE_SPREADSHEET_ID`** | When triggers run **without** an active Sheet UI, or automation is detached | Spreadsheet ID from the URL (`/d/` **this_part** `/edit`). Lets `openPersonalOpsHub_()` open the workbook. |
| **`GEMINI_API_KEY`** | Only if using Gemini | Never put bare keys only in Git; Script Properties override the Config sheet for this key (`Config.gs` → `SECRET_PROP_KEYS`). |

If you see *“Open the hub spreadsheet first or set ACTIVE_SPREADSHEET_ID”*, set **`ACTIVE_SPREADSHEET_ID`**.

---

## 6. Config sheet: every key explained

Each row is `key | value | notes`. Keys are loaded in **`Config.gs`** (`CONFIG_KEYS`). Values are trimmed; booleans accept `true`/`false`, `yes`/`no`, `1`/`0`, `on`/`off`.

| Key | Default (after seed) | What to set |
|-----|---------------------|-------------|
| **REPORT_RECIPIENT_EMAIL** | Active user email | Mailbox that receives **the only** scheduled summary. |
| **TIMEZONE** | Script timezone string | Used for labeling week boundaries on the report. Align with **File → Project Settings → timezone** mentally for Fridays. |
| **CALENDAR_IDS** | `primary` | Comma-separated: `primary`, calendar **email**, or **[Calendar ID](https://developers.google.com/calendar/api/guides/overview)** (opaque string). Friendly **names**: first calendar matching name is used (`CalendarCollector.gs`). |
| **GMAIL_LABELS_TO_SCAN** | Example list | **Exact** Gmail label names, comma-separated. Only threads matching **`newer_than:{GMAIL_DAYS_LOOKBACK}d`** + `label:"Name"` are read. |
| **GMAIL_DAYS_LOOKBACK** | `7` | Gmail search window in days (`GmailCollector.gs`). |
| **TASK_SOURCE** | `sheet` | `sheet` · `tasks_api` · `both` (`TasksCollector.gs`). |
| **NOTES_SOURCE** | `sheet` | Only `sheet` is implemented; other values effectively skip Notes. |
| **SAVED_LINKS_SOURCE** | `sheet` | Only `sheet` is implemented for links. |
| **GEMINI_MODEL** | `gemini-2.0-flash` | Model id for REST `generateContent` (`GeminiClient.gs`). Change if your API offers a different slug. |
| **GEMINI_API_KEY** | empty in sheet | Prefer **Script Property** override; avoids accidental sharing. |
| **REPORT_DRIVE_FOLDER_ID** | empty | Folder ID from Drive URL (**required** if `SAVE_GOOGLE_DOC=true`). |
| **MAX_EMAIL_THREADS** | `30` | Hard cap after merge across labels (`GMAIL_LABELS_TO_SCAN`). |
| **MAX_CALENDAR_EVENTS** | `50` | Across all configured calendars combined. |
| **MAX_TASKS** | `50` | Tasks after hybrid merge/dedupe. |
| **MAX_LINKS** | `25` | Saved links collected (recent-first scan). |
| **INCLUDE_EMAIL_BODY** | `false` | **`true`** appends truncated **last-message plain body** (`GmailCollector.gs`); Snippets-only is safer/default. |
| **SEND_EMAIL** | `false` (safe) | Set **`true`** after successful dry-run. **`runDryRun()` forces false** internally. |
| **SAVE_GOOGLE_DOC** | `false` | Creates a Doc title with week dates, fills narrative + truncated JSON snapshot, moves to folder (`DriveStorage.gs`). |

---

## 7. Feature guides (plug-in order)

Follow this order the first time: **spreadsheet tabs → Config → Calendar → Gmail → Tasks → Gemini → Email → Doc → Dry run → Trigger**.

### 7.1 Calendar

1. Decide which calendars matter (personal, sprint, shared “team”, client calendars).
2. Set **`CALENDAR_IDS`**:  
   - `primary` uses your default calendar.  
   - Add more IDs/emails separated by commas.
3. Events are fetched for **[current ISO week Monday 00:00 → Friday 23:59:59.999](#8-the-week-window-mondayfriday)** in **`operationalWeekMondayToFridayEnds_()`** logic (see **`Code.gs`**).

**Plug-and-play checklist**

- [ ] At least one valid calendar resolves (`CalendarCollector` logs WARN if lookup fails).

### 7.2 Gmail

1. Create Gmail labels matching **`GMAIL_LABELS_TO_SCAN`** exactly (examples: `Action`, `Waiting`, `FollowUp`, `Decision`).
2. Apply those labels only to threads you want in the weekly review (not bulk “Inbox”).
3. Tune **`GMAIL_DAYS_LOOKBACK`** (default 7) if you’re always missing threads.
4. Leave **`INCLUDE_EMAIL_BODY=false`** unless you accept more sensitive content in `RawItems` / logs.

Threads are searched with `newer_than:Xd label:"Exact Name"` (**`collectGmailThreads_`**).

**Plug-and-play checklist**

- [ ] Every label exists; typos ⇒ WARN in **RunLog** and empty subsets.
- [ ] Optional: open the generated Gmail link in reports (collector stores thread URL).

### 7.3 Tasks (sheet vs Google Tasks API)

**Sheet columns** (`Tasks` tab, row 1 headers from `Setup.gs`):

`id | title | status | due_date | completed_date | project | notes | created_at | updated_at`

- Fill **`title`**; other fields sharpen dates and classifier hints.
- **Status** wording: matches like `done`, `completed`, `blocked`, `waiting`, `open`, `doing` influence operational status (**`TasksCollector.gs`**).

**`TASK_SOURCE`**

| Value | Behavior |
|-------|----------|
| `sheet` | Read only **`Tasks`** tab. |
| `tasks_api` | First up to **10** tasklists, up to **`MAX_TASKS`**, **`showCompleted: true`** (`collectTasksFromTasksApi_`). |
| `both` | API **and** sheet; duplicates removed with **API preferred** (`dedupeTaskItems_`). Fallback: if API yields nothing unexpectedly, hybrid logic can still ingest sheet (**read `collectTasksHybrid_`**). |

**Enable Tasks API in Apps Script**

1. Left rail **Services (+)** → **Tasks API v1**.
2. Re-run **`runDryRun()`** once to refresh auth if prompted.

### 7.4 Notes (`Notes` tab)

Columns (`Setup.gs`): **`date | topic | note | type | status | next_action | created_at`**

Tips that improve classification:

- Use **`next_action`** (≥ ~6 chars) → row treated as actionable even outside strict date window (**`rowContainsOpenSignal_`**).
- **`status`**: `open`, `doing`, `blocked`, `review`, … surface as relevant (**`SheetsCollector.gs`**).
- **`type`** containing **`decision`** flags decision-oriented notes even before week alignment.

Requires **`NOTES_SOURCE=sheet`** (default).

### 7.5 Saved links (`SavedLinks` tab)

Columns: **`date_saved | title | url | topic | why_saved | status | notes`**

- Only **`http` / `https`** URLs survive sanitization (**`sanitizeUrlFriendly_`**); others become empty URLs in the normalized item.
- Collector walks **bottom-up**, newest-feeling rows first; stops at **`MAX_LINKS`**.
- **Priority heuristic**: Status containing `prior…` regex or **`!`** sets `priority_flag_link` in `raw`, which feeds classifier “needs_action” styling (see README persona notes).

### 7.6 Classifier & report sections (automatic)

You don’t toggle this in Config. **`Classifier.gs`** reads normalized items plus the operational window and fills buckets consumed by **`ReportBuilder.gs`** and optional Gemini inputs.

Rendered email sections match **`renderWeeklyEmailBodies_`**: Executive summary, what moved/stalled, decisions, open loops, follow-ups, saved links, top 5 actions, focus for next week, plus raw **Source Counts**.

### 7.7 Gemini enrichment (optional)

1. Put **`GEMINI_API_KEY`** in **Script Properties** (recommended).
2. Optionally tweak **`GEMINI_MODEL`** on the Config sheet (`gemini-2.0-flash` seeds well on free tiers when available).

If the key is missing, HTTP non-200, or JSON malformed, **`geminiTryWeeklyJson_`** returns `null` and **`mergeWeeklyStructuredReport_`** still builds on the deterministic scaffold.

### 7.8 Email delivery

Controlled by **`SEND_EMAIL`** + **`MailApp.sendEmail`** (**`EmailSender.gs`**).

- **`false`**: Logs “Preview only”; **Plain text preview** is appended to **`Logger`** / executions log—you still get **`RawItems`**, **`WeeklyReports`**, **`RunLog`** (`emailed=false` in summary row).

Set **`REPORT_RECIPIENT_EMAIL`** to the inbox that should receive the Friday mail (can differ from executor).

Subject format: **`Weekly Personal Ops Review: yyyy-MM-dd → yyyy-MM-dd`** (from **`weekLabels`** in **`ReportBuilder.gs`**).

### 7.9 Archived Google Doc in Drive

1. Create/get a Drive folder; copy its ID from URL.
2. Set **`REPORT_DRIVE_FOLDER_ID`** + **`SAVE_GOOGLE_DOC`** = **`true`**.
3. **`maybePersistWeeklyGoogleDoc_`** creates a Doc with title + truncated plain narrative + truncated JSON (**`DriveStorage.gs`**), **moves** file into folder, returns URL logged to **`WeeklyReports.report_doc_url`**.

Your Google account needs permission on that folder. Doc creation uses **`DocumentApp.create`** → **`DriveApp`** move (**scopes** in **`appsscript.json`**).

---

## 8. The “week” window (Monday–Friday)

Orchestration uses **`operationalWeekMondayToFridayEnds_()`**:

- Computes **Monday 00:00:00** and **Friday 23:59:59.999** of the calendar week containing “today”.
- Labels use **`TIMEZONE`** from Config (**`operationalWeekLabelsFromWindow_`**).

Collectors intersect this window differently (Calendar is native range; Gmail is query + pruning; Tasks/Notes/links use hybrid heuristics). That’s intentional so “open loops” survive even if timestamps slip.

---

## 9. Running the automation

| Entry point (`Code.gs`) | When to use |
|-------------------------|-------------|
| **`generateSampleReport()`** | No Calendar/Gmail/Tasks I/O—uses embedded **`SAMPLE_INPUT_EMBEDDED_JSON`**. Validates pipeline + Gemini wiring fast. **`SEND_EMAIL` forced effectively via dry semantics** paired with **`isDryRun: true`** in **`loadOpsConfig`**. |
| **`runDryRun()`** | Full collectors; **`SEND_EMAIL` forced `false`**; exercises OAuth + quotas safely. Use before first real email. |
| **`runWeeklyReview()`** | Production path (same orchestration **`orchestrateWeeklyRun_(false,false)`**)—respects **`SEND_EMAIL`** from sheet. |

All runs generate **`run_id`** (UUID) for correlating **`RunLog`** / **`RawItems`** / **`WeeklyReports`** rows.

---

## 10. Where to look after each run

| Location | Look for |
|---------|----------|
| **Apps Script → Executions** | Wall-clock duration, coarse errors. |
| **RunLog** tab | Structured **INFO/WARN/ERROR**, step names (`Orchestrator`, `GeminiClient`, collectors…). Sensitive patterns in `details` are **redacted** (`Logger.gs` → **`sanitizeForLog_`**). |
| **RawItems** | Every ingested artifact row for that **`run_id`**. Rotate/clear periodically if snippets concern you (**`README.md` privacy**). |
| **WeeklyReports** | **`email_sent`** true/false, **`report_doc_url`**, **`status`** `COMPLETE`. |
| **`Logger`** (when `SEND_EMAIL=false`) | Plaintext email preview echoed from **`sendWeeklyEmailIfEnabled_`**. |

---

## 11. Weekly trigger (Friday)

Once Config is trustworthy:

1. In Apps Script, run **`installTrigger()`** (**`Setup.gs`**).

Behavior:

- If a time-based trigger for **`runWeeklyReview`** already exists, logs and **skips** duplicate.
- Otherwise creates **`everyWeek().onWeekDay(FRIDAY).atHour(17).nearMinute(0)`** in **`Session.getScriptTimeZone()`**.

To customize time/day, edit **`installTrigger()`** or add another trigger manually in Apps Script (**Triggers** page)—see Google’s Trigger UI for limits.

**Recommendation:** Leave **`ACTIVE_SPREADSHEET_ID`** set so Friday runs succeed without a browser tab open.

---

## 12. Troubleshooting

| Symptom | Fix |
|---------|-----|
| “Open spreadsheet first” / hub not found | Bind script to Sheet **or** set **`ACTIVE_SPREADSHEET_ID`**. |
| Gmail always empty | Create labels exactly as Config; widen **`GMAIL_DAYS_LOOKBACK`**. |
| Tasks API errors | Enable **Advanced Service** Tasks API v1; try **`TASK_SOURCE=sheet`** only. |
| Doc not saved | `SAVE_GOOGLE_DOC=true` requires **`REPORT_DRIVE_FOLDER_ID`** + folder access (**`validateOpsConfig`** prod path). Dry-run skips strict doc validation—still try/catch WARN in **`DriveStorage`**. |
| Gemini warnings | Expected if key/quota/formatting fails; deterministic report still sends (if **`SEND_EMAIL=true`**). |
| Huge **RawItems** | Lower Caps (`MAX_*` keys) or clear old runs. |

---

## 13. Quick starts by persona

**Startup founder**

- Calendars: `primary` + fundraising or product calendar IDs.
- Gmail labels: `Decision`, `Investor`, `Hiring`.
- Notes: **`type`=decision** for major calls; **`next_action`** for post-meeting deltas.

**Freelancer**

- Labels per client **`Client/Foo`** (spaces ok inside quoted label search phrase).
- **Tasks**: sheet columns `project`=client codes.
- **`MAX_EMAIL_THREADS`** small (20) for fast quotas.

**Agency owner**

- Shared calendars + **`CALENDAR_IDS`** comma list.
- Notes for scope decisions; **`SavedLinks`** for SOWs/contracts PDF links (HTTPS only).

**Student**

- Lightweight: **`TASK_SOURCE=sheet`** only + **`SAVE_GOOGLE_DOC=false`**.
- **`GMAIL_LABELS_TO_SCAN`** for applications, admins, supervisors.
- Use **`generateSampleReport()`** in week one without wiring Gmail.

---

You’re ready when **`runDryRun()`** completes with sensible counts in **`RunLog`**, you’ve skimmed **`RawItems`**, and you consciously flip **`SEND_EMAIL`** to **`true`**. Questions about architecture limits stay in **`README.md`**; operational detail lives here in **`HOW-TO.md`**.
