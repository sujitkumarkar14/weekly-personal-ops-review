/**
 * Bootstraps the hub workbook schema + installs the Friday cadence safely.
 */

var REQUIRED_TABS_META_ = [
  {
    tab: 'Config',

    headers: ['key', 'value', 'notes'],

    starterRowsHint: [],

  },
  {
    tab: 'Tasks',
    headers: ['id', 'title', 'status', 'due_date', 'completed_date', 'project', 'notes', 'created_at', 'updated_at'],
  },
  {

    tab: 'Notes',

    headers: ['date', 'topic', 'note', 'type', 'status', 'next_action', 'created_at'],

  },

  {

    tab: 'SavedLinks',

    headers: ['date_saved', 'title', 'url', 'topic', 'why_saved', 'status', 'notes'],

  },

  {

    tab: 'RawItems',

    headers: ['run_id', 'source', 'source_id', 'date', 'title', 'summary', 'status', 'owner', 'url', 'tags', 'raw_json'],

  },

  {
    tab: 'WeeklyReports',

    headers: ['run_id', 'week_start', 'week_end', 'report_doc_url', 'email_sent', 'created_at', 'status'],

  },

  {

    tab: 'RunLog',

    headers: ['timestamp', 'run_id', 'level', 'step', 'message', 'details'],
  },
];

function setup() {

  var spreadsheetSs = SpreadsheetApp.getActiveSpreadsheet();

  if (!spreadsheetSs) throw new Error('Open your hub spreadsheet bound to this script.');

  for (var tIdxYy = 0; tIdxYy < REQUIRED_TABS_META_.length; tIdxYy++) {

    var metaYy = REQUIRED_TABS_META_[tIdxYy];

    createTabIfAbsent_(spreadsheetSs, metaYy);

  }

  seedConfigStarterRowsYy_(spreadsheetSs);

  logInfo({ run_id: 'setup_manual' }, 'Setup', 'Workbook scaffolding ready', 'Rename workbook to Personal Ops Review Hub if desired.');

}

function installTrigger() {

  var existingYy = ScriptApp.getProjectTriggers();

  for (var iyYy = 0; iyYy < existingYy.length; iyYy++) {
    if (existingYy[iyYy].getHandlerFunction() === 'runWeeklyReview') {
      Logger.log('Friday trigger already installed — skipping duplicates.');
      return;
    }
  }

  ScriptApp.newTrigger('runWeeklyReview')

    .timeBased()

    .everyWeek()

    .onWeekDay(ScriptApp.WeekDay.FRIDAY)

    .atHour(17)

    .nearMinute(0)

    .inTimezone(Session.getScriptTimeZone())

    .create();

  Logger.log('Installed weekly Friday trigger (17:00) in timezone ' + Session.getScriptTimeZone());

}

function createTabIfAbsent_(ssYy, metaObjYy) {

  var shYy = ssYy.getSheetByName(metaObjYy.tab);

  if (!shYy) {

    shYy = ssYy.insertSheet(metaObjYy.tab);

  }

  maybeWriteHeadersHeaderRowYu_(shYy, metaObjYy.headers);

}

function maybeWriteHeadersHeaderRowYu_(shYy, hdrsYy) {

  /** enforce header row formatting */

  var firstRowYy = shYy.getRange(1, 1, 1, hdrsYy.length).getValues()[0];

  var staleYy = false;

  if (!firstRowYy || !firstRowYy.length)

    staleYy = true;

  if (!staleYy) {

    for (var hy = 0; hy < hdrsYy.length && !staleYy; hy++)
      if (

        truncateField_(String(firstRowYy[hy] || ''), 520) !==

        truncateField_(String(hdrsYy[hy] || ''), 520)

      )
        staleYy = true;

  }

  if (staleYy) {

    shYy.getRange(1, 1, 1, hdrsYy.length).setValues([hdrsYy]).setFontWeight('bold');

  }

}

function seedConfigStarterRowsYy_(ssYySeed) {

  var cfgYy = ssYySeed.getSheetByName('Config');

  if (!cfgYy) throw new Error('Config tab absent after scaffolding — rerun setup()?');

  var rngYy = cfgYy.getDataRange();

  if (rngYy.getNumRows() > 2) {

    /** user already seeded */

    return;

  }

  var seedRowsYy = [];

  seedRowsYy.push(['REPORT_RECIPIENT_EMAIL', Session.getActiveUser().getEmail(), 'Only this mailbox receives summaries.']);

  seedRowsYy.push(['TIMEZONE', Session.getScriptTimeZone(), 'Match Project timezone for clean Friday cadence.']);

  seedRowsYy.push(['CALENDAR_IDS', 'primary', 'Comma separated calendar IDs or nicknames']);

  seedRowsYy.push([

      'GMAIL_LABELS_TO_SCAN',

      'Action, Waiting, FollowUp, Decision',

      'Comma separated EXACT label names',

    ]);

  seedRowsYy.push(['GMAIL_DAYS_LOOKBACK', '7', 'Gmail newer_than:Xd window']);

  seedRowsYy.push(['TASK_SOURCE', 'sheet', '`sheet` · `tasks_api` · `both`']);

  seedRowsYy.push(['NOTES_SOURCE', 'sheet', '`sheet`']);

  seedRowsYy.push(['SAVED_LINKS_SOURCE', 'sheet', '`sheet`']);

  seedRowsYy.push(['GEMINI_MODEL', 'gemini-2.0-flash', 'Prefer free/low-cost text models']);

  seedRowsYy.push([
    'GEMINI_API_KEY',
    '',
    'Leave blank — add to Script Properties (File ▸ Project ▸ Script properties)',
  ]);

  seedRowsYy.push(['REPORT_DRIVE_FOLDER_ID', '', 'Drive folder for saved reports']);

  seedRowsYy.push(['MAX_EMAIL_THREADS', '30', 'Hard cap ingest']);

  seedRowsYy.push(['MAX_CALENDAR_EVENTS', '50', '']);

  seedRowsYy.push(['MAX_TASKS', '50', '']);

  seedRowsYy.push(['MAX_LINKS', '25', '']);

  seedRowsYy.push(['INCLUDE_EMAIL_BODY', 'false', 'Rarely recommended']);

  seedRowsYy.push(['SEND_EMAIL', 'false', 'Flip after dry-run']);

  seedRowsYy.push(['SAVE_GOOGLE_DOC', 'false', 'Writes Doc + hyperlink to WeeklyReports tab']);

  cfgYy.clearContents();

  cfgYy.getRange(1, 1, 1, 3).setValues([['key', 'value', 'notes']]).setFontWeight('bold');

  cfgYy.getRange(2, 1, 2 + seedRowsYy.length - 1, 3).setValues(seedRowsYy);

}

