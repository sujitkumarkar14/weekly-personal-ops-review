/**
 * Sends MailApp deliveries honoring SEND_EMAIL guards.
 */

function sendWeeklyEmailIfEnabled_(cfg, renderedBodies, runCtx) {
  if (!cfg.SEND_EMAIL) {
    Logger.log(renderedBodies.plainTextEmail);

    logInfo(runCtx, 'EmailSender', 'Preview only (SEND_EMAIL=false)', truncateField_(renderedBodies.subjectEmailWeekly, 220));

    return false;
  }

  var recipient = String(cfg.REPORT_RECIPIENT_EMAIL || '').trim();

  MailApp.sendEmail({
    to: recipient,
    subject: renderedBodies.subjectEmailWeekly,
    htmlBody: truncateField_(renderedBodies.htmlBodyEmail, 195000),

    body: truncateField_(renderedBodies.plainTextEmail, 195000),

  });

  logInfo(runCtx, 'EmailSender', 'Weekly email dispatched', truncateField_(recipient, 520));

  return true;
}

