/**
 * Optional Google Docs history inside a Drive folder you control.
 */

function maybePersistWeeklyGoogleDoc_(cfg, weekLabels, plainTextSnapshot, structuredJsonTrunc, runCtx) {
  if (!cfg.SAVE_GOOGLE_DOC) return '';

  if (!cfg.REPORT_DRIVE_FOLDER_ID) {
    logWarn(runCtx, 'DriveStorage', 'SAVE_GOOGLE_DOC true but REPORT_DRIVE_FOLDER_ID missing', '');
    return '';
  }

  try {
    var title =
      'Weekly Personal Ops Review · ' +
      weekLabels.week_start_display +
      ' → ' +
      weekLabels.week_end_display +
      ' · ' +
      String(runCtx.run_id || '').substring(0, 10);

    var doc = DocumentApp.create(truncateField_(title, 240));

    var body = doc.getBody();

    body.clear();

    body.appendParagraph(truncateField_(title, 240));

    body.appendParagraph('');
    body.appendParagraph('Plain narrative (minimal sensitive detail)');
    body.appendParagraph('');
    body.appendParagraph(truncateField_(plainTextSnapshot || '', 95000));

    body.appendParagraph('');
    body.appendParagraph('Structured snapshot (truncated JSON)');
    body.appendParagraph(truncateField_(structuredJsonTrunc || '{}', 120000));

    var folder = DriveApp.getFolderById(cfg.REPORT_DRIVE_FOLDER_ID);

    DriveApp.getFileById(doc.getId()).moveTo(folder);

    return doc.getUrl();
  } catch (errDd) {

    logWarn(runCtx, 'DriveStorage', 'Doc persistence failed — email still queued', truncateField_(String(errDd.message || errDd), 1200));

    return '';

  }

}
