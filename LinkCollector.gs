/**
 * Saved-links tab reader (paired conceptually with Notes — isolated for clarity).
 */

/**
 * @param {OpsConfig} config
 * @param {{start: Date, end: Date}} window
 */
function collectSavedLinksFromSheet_(config, window, runCtx) {
  if (config.SAVED_LINKS_SOURCE !== 'sheet') return [];

  var items = [];
  var limit = Math.max(1, config.MAX_LINKS || 25);

  try {
    var ss = openPersonalOpsHub_();
    var sh = ss.getSheetByName('SavedLinks');
    if (!sh) {
      logWarn(runCtx, 'LinkCollector', 'SavedLinks sheet tab missing', '');
      return [];
    }

    var data = sh.getDataRange().getValues();

    /** date_saved | title | url | topic | why_saved | status | notes */
    for (var r = data.length - 1; r >= 1 && items.length < limit; r--) {
      var rawRow = data[r];
      var linkObj = normalizeSavedLinksRow_(rawRow);

      /** Skip blanks */
      if (!linkObj.title && !linkObj.url) continue;

      if (!linkPassesFilter_(linkObj, window)) continue;

      items.push(
        normalizedItem({
          id: 'link_' + shortHashStable_(JSON.stringify(linkObj) + '#' + String(r)),
          source: 'saved_links_sheet',
          source_id: String(r),
          date: coerceDateFlexible_(linkObj.date_saved) || new Date(),
          title: linkObj.title || '(Untitled)',
          summary: truncateField_(
            ['Why saved:', linkObj.why_saved, '', 'Notes:', linkObj.notes].join('\n'),
            2200
          ),
          status: linkObj.status_lc,
          url: sanitizeUrlFriendly_(linkObj.url),
          tags: dedupeUniqueStrings_([trimTopicTag_(linkObj.topic)].filter(Boolean)),
          raw: {
            sheet_row_plain: truncateField_(JSON.stringify(rawRow), 3600),
            topic: linkObj.topic,
            priority_flag_link: !!linkObj.priority,
          },
        })
      );
    }
  } catch (err) {
    logWarn(runCtx, 'LinkCollector', 'Reading SavedLinks sheet failed — continuing without bookmarks', String(err.message));
    return [];
  }

  items.reverse();
  return items;
}

function normalizeSavedLinksRow_(row) {
  var statusLc = String(row[5] !== undefined ? row[5] : '').trim().toLowerCase();
  return {
    date_saved: row[0],
    title: String(row[1] !== undefined ? row[1] : '').trim(),
    url: String(row[2] !== undefined ? row[2] : '').trim(),
    topic: String(row[3] !== undefined ? row[3] : ''),
    why_saved: String(row[4] !== undefined ? row[4] : ''),
    status_lc: statusLc,
    status: String(row[5] !== undefined ? row[5] : ''),
    priority:
      /\bprior(it(y|ised|ized))?$/i.test(String(row[5] !== undefined ? row[5] : '').trim()) ||
      /!/i.test(String(row[5] !== undefined ? row[5] : '')),
    notes: String(row[6] !== undefined ? row[6] : ''),
  };
}

function linkPassesFilter_(linkObj, window) {
  var statusRaw = linkObj.status || '';
  /** Keep open/active/review-ish rows even if timestamps drift */
  if (/open|review|prior|later|research|blocked|waiting|queue/i.test(statusRaw)) return true;

  var anchor = coerceDateFlexible_(linkObj.date_saved);
  if (anchor && window && window.start && window.end) {
    if (
      anchor.getTime() >= window.start.getTime() - 2 * 86400000 &&
      anchor.getTime() <= window.end.getTime() + 2 * 86400000
    )
      return true;
  }

  /** Otherwise require both title + sane URL string */
  if (linkObj.title && /^https?:\/\//i.test(linkObj.url)) return true;

  return false;
}

function sanitizeUrlFriendly_(u) {
  if (!/^https?:\/\//i.test(u)) return '';
  return truncateField_(String(u || ''), 1800);
}

function trimTopicTag_(topicRaw) {
  var t = String(topicRaw || '').trim();
  if (!t) return '';
  return 'topic:' + t.substring(0, 140);
}

/** Cheap stable short id */
function shortHashStable_(payload) {
  var digestBytes = Utilities.computeDigest(Utilities.DigestAlgorithm.MD5, payload, Utilities.Charset.UTF_8);
  return digestBytes.map(function ch(bx) {
    var v = (bx & 0xff).toString(16);
    return v.length === 1 ? '0' + v : v;
  }).join('');

}
