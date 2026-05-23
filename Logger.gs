/**
 * Structured logging into the RunLog tab.
 */

/** @typedef {{timestamp:Date, run_id:string, level:string, step:string, message:string, details:string}} LogRow */

var LOG_LEVELS = {
  INFO: 'INFO',
  WARN: 'WARN',
  ERROR: 'ERROR',
};

function logInfo(runContext, step, message, details) {
  writeLog_(runContext, LOG_LEVELS.INFO, step, message, details || '');
}

function logWarn(runContext, step, message, details) {
  writeLog_(runContext, LOG_LEVELS.WARN, step, message, details || '');
}

function logError(runContext, step, message, details) {
  writeLog_(runContext, LOG_LEVELS.ERROR, step, message, details || '');
}

function writeLog_(runContext, level, step, message, details) {
  details = sanitizeForLog_(String(details || ''));
  message = sanitizeForLog_(String(message || ''));
  try {
    var ss = openPersonalOpsHub_();
    var sh = ss.getSheetByName('RunLog');
    if (!sh) {
      Logger.log('[RunLog missing] %s %s %s — %s', level, step, message, details);
      return;
    }
    sh.appendRow([new Date(), runContext.run_id, level, step, message, truncateForCell_(details, 45000)]);
  } catch (e) {
    Logger.log('[Logger failed] %s | %s', e.message, message);
  }
}

function sanitizeForLog_(text) {
  return text.replace(/AIza[A-Za-z0-9_-]{10,}/gi, '[REDACTED]').replace(/\bBearer\s+[A-Za-z0-9._+-]+\b/gi, 'Bearer [REDACTED]');
}

function truncateForCell_(s, maxLen) {
  if (s.length <= maxLen) return s;
  return s.substring(0, maxLen) + '\n…(truncated)';
}
