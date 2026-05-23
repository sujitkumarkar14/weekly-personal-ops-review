/**
 * Gmail: label-scoped, snippet-first collection.
 */

function collectGmailThreads_(config, window, runCtx) {
  var labels = config.GMAIL_LABELS_TO_SCAN || [];
  var maxThreads = Math.max(1, config.MAX_EMAIL_THREADS || 30);
  var daysLook = Math.max(1, parseInt(config.GMAIL_DAYS_LOOKBACK || 7, 10));

  /** @type {!Object.<string,!GmailThread>} */
  var byId = {};
  var items = [];

  if (!labels.length) {
    logWarn(runCtx, 'GmailCollector', 'No Gmail labels configured', '');
    return items;
  }

  try {
    for (var li = 0; li < labels.length; li++) {
      var lblName = labels[li];
      var lbl = GmailApp.getUserLabelByName(lblName);
      if (!lbl) {
        logWarn(runCtx, 'GmailCollector', 'Missing Gmail label — create label or adjust Config', lblName);
        continue;
      }
      var threads = GmailApp.search('newer_than:' + daysLook + 'd label:' + quoteGmailPhrase_(lblName), 0, maxThreads * 5);
      for (var ti = 0; ti < threads.length; ti++) {
        var thr = threads[ti];
        byId[String(thr.getId())] = thr;
      }
    }

    var mergedKeys = [];
    for (var k in byId) mergedKeys.push(k);
    mergedKeys.sort(function (a, b) {
      return safeLastMsgMs_(byId[b]) - safeLastMsgMs_(byId[a]);
    });

    var count = Math.min(maxThreads, mergedKeys.length);

    for (var mi = 0; mi < count; mi++) {
      var thread = byId[mergedKeys[mi]];
      items.push(threadToNormalizedItem_(thread, config));
    }

    /** Optional date window pruning (beyond Gmail query) — keep items touching window */
    items = pruneByWindowApprox_(items, window);
  } catch (err) {
    logWarn(runCtx, 'GmailCollector', 'Gmail collection failed — continuing without email threads', String(err.message));
    return [];
  }

  return items;
}

function threadToNormalizedItem_(thread, config) {
  var msgs = thread.getMessages();
  var first = msgs[0];
  var last = msgs[msgs.length - 1];
  var subj = first.getSubject() || '(no subject)';
  var fromSnippet = truncateField_(safeSender_(first), 400);
  var labelObjs = thread.getLabels();
  var names = [];
  for (var i = 0; i < labelObjs.length; i++) names.push(labelObjs[i].getName());

  names.sort();
  names = dedupeUniqueStrings_(names);
  var labelNames = names.join(', ');

  var bodyExtra = '';
  if (config.INCLUDE_EMAIL_BODY) {
    try {
      bodyExtra = '\nLast message plaintext:\n' + truncateField_(last.getPlainBody() || '', 1200);
    } catch (_) {}
  }

  var gmailUrl = buildGmailThreadUrl_(last, thread);

  return normalizedItem({
    id: 'gmail_' + thread.getId(),
    source: 'gmail',
    source_id: String(thread.getId()),
    date: safeLastMsgDate_(thread),
    title: subj,
    summary:
      'From: ' +
      fromSnippet +
      '\nLabels: ' +
      labelNames +
      '\nLast message date: ' +
      formatIsoUtc_(safeLastMsgDate_(thread)) +
      '\nSnippet: ' +
      truncateField_(last.getSnippet() || '', 500) +
      bodyExtra,
    status: heuristicGmailWorkflowStatus_(names.map(function (x) {
      return x.toLowerCase();
    })),
    tags: names,
    url: gmailUrl,
    raw: {
      labels: labelNames,
      message_count: msgs.length,
      first_message_date: formatIsoUtc_(first.getDate()),
      last_message_date: formatIsoUtc_(safeLastMsgDate_(thread)),
    },
  });
}

function safeSender_(msg) {
  try {
    return msg.getFrom() || '';
  } catch (_) {
    return '';
  }
}

function heuristicGmailWorkflowStatus_(labelNamesLower) {
  if (labelNamesLower.some(function (n) { return matchesLabel_(n, 'waiting'); })) return 'waiting';
  if (labelNamesLower.some(function (n) { return matchesLabel_(n, 'action'); })) return 'needs_action_mail';
  if (labelNamesLower.some(function (n) { return matchesLabel_(n, 'follow'); })) return 'follow_up';
  if (labelNamesLower.some(function (n) { return matchesLabel_(n, 'decision'); })) return 'decision_mail';
  if (
    labelNamesLower.some(function (n) {
      return matchesLabel_(n, 'done') || matchesLabel_(n, 'sent');
    })
  ) {
    return 'completed_mail';
  }
  return '';
}

function matchesLabel_(nameLc, needle) {
  return nameLc.indexOf(needle) >= 0;
}

function pruneByWindowApprox_(items, window) {
  if (!window || !window.start || !window.end) return items;
  return items.filter(function (it) {
    var dt = itemPrimaryDateMs_(it);
    if (!dt) return true;
    return dt >= window.start.getTime() - 48 * 3600 * 1000 && dt <= window.end.getTime() + 48 * 3600 * 1000;
  });
}

function itemPrimaryDateMs_(it) {
  if (!it.date) return 0;
  try {
    return it.date instanceof Date ? it.date.getTime() : new Date(it.date).getTime();
  } catch (_) {
    return 0;
  }
}

function safeLastMsgDate_(thread) {
  try {
    return thread.getLastMessageDate();
  } catch (_) {
    return thread.getMessages()[0].getDate();
  }
}

function safeLastMsgMs_(thread) {
  var dt = safeLastMsgDate_(thread);
  return dt ? dt.getTime() : 0;
}

function quoteGmailPhrase_(name) {
  if (/\s/.test(name)) return '"' + name.replace(/\\/g, '\\\\').replace(/"/g, '\\"') + '"';
  return name;
}

/**
 * Builds a best-effort web URL to reopen the Gmail thread manually.
 */
function buildGmailThreadUrl_(lastMessage, thread) {
  try {
    var mid = lastMessage.getHeader('Message-Id');
    if (mid) {
      return 'https://mail.google.com/mail/u/0/#search/rfc822msgid%3A' + encodeURIComponent(mid.replace(/[<>]/g, '').trim());
    }
  } catch (_) {}
  /** Thread id fragments work in desktop Gmail URLs in many workspaces */
  try {
    return 'https://mail.google.com/mail/u/0/#inbox/' + encodeURIComponent(thread.getId());
  } catch (_) {
    return '';
  }
}
