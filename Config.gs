/**
 * Loads configuration from the "Config" sheet and merges Script Properties
 * for sensitive keys (GEMINI_API_KEY prefers Script Properties).
 */

/** Display name suggestion for your spreadsheet file (see README); tabs live under Config, Tasks, etc. */
var SUGGESTED_SPREADSHEET_TITLE = 'Personal Ops Review Hub';

var CONFIG_KEYS = [
  'REPORT_RECIPIENT_EMAIL',
  'TIMEZONE',
  'CALENDAR_IDS',
  'GMAIL_LABELS_TO_SCAN',
  'GMAIL_DAYS_LOOKBACK',
  'TASK_SOURCE',
  'NOTES_SOURCE',
  'SAVED_LINKS_SOURCE',
  'GEMINI_API_KEY',
  'GEMINI_MODEL',
  'REPORT_DRIVE_FOLDER_ID',
  'MAX_EMAIL_THREADS',
  'MAX_CALENDAR_EVENTS',
  'MAX_TASKS',
  'MAX_LINKS',
  'INCLUDE_EMAIL_BODY',
  'SEND_EMAIL',
  'SAVE_GOOGLE_DOC',
];

var SECRET_PROP_KEYS = ['GEMINI_API_KEY'];

/** @typedef {Object} OpsConfig */

/**
 * Opens the hub spreadsheet: Script Property ACTIVE_SPREADSHEET_ID, else active.
 */
function openPersonalOpsHub_() {
  var id = PropertiesService.getScriptProperties().getProperty('ACTIVE_SPREADSHEET_ID');
  if (id) {
    try {
      return SpreadsheetApp.openById(id);
    } catch (e) {
      throw new Error('Cannot open spreadsheet by ACTIVE_SPREADSHEET_ID: ' + id);
    }
  }
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  if (!ss) {
    throw new Error('Open the hub spreadsheet first or set ACTIVE_SPREADSHEET_ID in Script Properties.');
  }
  return ss;
}

/**
 * @returns {OpsConfig}
 */
function loadOpsConfig(opts) {
  opts = opts || {};
  var ss = openPersonalOpsHub_();
  var configSheet = ss.getSheetByName('Config');
  if (!configSheet) {
    throw new Error('Config tab missing. Run setup() first.');
  }
  var data = configSheet.getDataRange().getValues();
  var map = {};
  for (var r = 1; r < data.length; r++) {
    var k = normalizeKey_(data[r][0]);
    if (!k) continue;
    map[k] = data[r][1] === undefined || data[r][1] === null ? '' : String(data[r][1]);
  }
  mergeScriptSecrets_(map);
  return normalizeConfigShape_(map, opts);
}

function normalizeKey_(v) {
  if (v === null || v === undefined) return '';
  return String(v).trim();
}

function mergeScriptSecrets_(map) {
  var props = PropertiesService.getScriptProperties();
  for (var i = 0; i < SECRET_PROP_KEYS.length; i++) {
    var pk = SECRET_PROP_KEYS[i];
    var pv = props.getProperty(pk);
    if (pv !== null && pv !== undefined && pv !== '') {
      map[pk] = pv;
    }
  }
}

/**
 * @returns {OpsConfig}
 */
function normalizeConfigShape_(map, opts) {
  opts = opts || {};
  var tz = trimOrDefault_(map.TIMEZONE, Session.getScriptTimeZone());
  return {
    REPORT_RECIPIENT_EMAIL: trimOrDefault_(map.REPORT_RECIPIENT_EMAIL, Session.getActiveUser().getEmail()),
    TIMEZONE: tz,
    CALENDAR_IDS: splitList_(map.CALENDAR_IDS),
    GMAIL_LABELS_TO_SCAN: splitList_(map.GMAIL_LABELS_TO_SCAN),
    GMAIL_DAYS_LOOKBACK: numOrDefault_(map.GMAIL_DAYS_LOOKBACK, 7),
    TASK_SOURCE: trimOrDefault_(map.TASK_SOURCE, 'sheet').toLowerCase(),
    NOTES_SOURCE: trimOrDefault_(map.NOTES_SOURCE, 'sheet').toLowerCase(),
    SAVED_LINKS_SOURCE: trimOrDefault_(map.SAVED_LINKS_SOURCE, 'sheet').toLowerCase(),
    GEMINI_API_KEY: (map.GEMINI_API_KEY || '').trim(),
    GEMINI_MODEL: trimOrDefault_(map.GEMINI_MODEL, 'gemini-2.0-flash'),
    REPORT_DRIVE_FOLDER_ID: (map.REPORT_DRIVE_FOLDER_ID || '').trim(),
    MAX_EMAIL_THREADS: numOrDefault_(map.MAX_EMAIL_THREADS, 30),
    MAX_CALENDAR_EVENTS: numOrDefault_(map.MAX_CALENDAR_EVENTS, 50),
    MAX_TASKS: numOrDefault_(map.MAX_TASKS, 50),
    MAX_LINKS: numOrDefault_(map.MAX_LINKS, 25),
    INCLUDE_EMAIL_BODY: parseBool_(map.INCLUDE_EMAIL_BODY, false),
    SEND_EMAIL: opts.isDryRun ? false : (opts.forceSendEmail === true ? true : parseBool_(map.SEND_EMAIL, true)),
    SAVE_GOOGLE_DOC: opts.forceSaveDoc === true ? true : parseBool_(map.SAVE_GOOGLE_DOC, false),
    _timezone: tz,
  };
}

function trimOrDefault_(v, def) {
  if (v === undefined || v === null) return def;
  var s = String(v).trim();
  return s === '' ? def : s;
}

function numOrDefault_(v, def) {
  var n = parseInt(String(v), 10);
  return isFinite(n) && n > 0 ? n : def;
}

function parseBool_(v, def) {
  if (v === true || v === false) return v;
  if (v === undefined || v === null || String(v).trim() === '') return def;
  var s = String(v).trim().toLowerCase();
  if (['true', 'yes', '1', 'on'].indexOf(s) >= 0) return true;
  if (['false', 'no', '0', 'off'].indexOf(s) >= 0) return false;
  return def;
}

function splitList_(raw) {
  if (!raw) return [];
  return String(raw)
    .split(',')
    .map(function (s) {
      return s.trim();
    })
    .filter(function (s) {
      return s.length > 0;
    });
}

/**
 * Validates config for production runs (dry-run is more permissive).
 * @returns {{ok:boolean, errors:string[]}}
 */
function validateOpsConfig(config, opts) {
  opts = opts || {};
  var errors = [];
  if (!config.REPORT_RECIPIENT_EMAIL) {
    errors.push('REPORT_RECIPIENT_EMAIL is empty.');
  }
  if (!opts.isDryRun && config.SAVE_GOOGLE_DOC && !config.REPORT_DRIVE_FOLDER_ID) {
    errors.push('REPORT_DRIVE_FOLDER_ID required when SAVE_GOOGLE_DOC is true.');
  }
  return { ok: errors.length === 0, errors: errors };
}
