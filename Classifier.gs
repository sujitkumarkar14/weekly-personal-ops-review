/**
 * Rule tagging for Gemini prompts + deterministic report stitching.
 */

function classifyBucketsFromItems(items, operationalWindow, runCtx) {
  runCtx = runCtx || {};

  var buckets = emptyBucketsTemplate_();

  var reviewMoment = new Date();

  for (var idx = 0; idx < items.length; idx++) {
    var lite = liteItemBrief_(items[idx]);
    var mask = buildClassificationMask_(items[idx], operationalWindow, reviewMoment);
    distributeMaskIntoBuckets_(mask, lite, buckets);
  }

  logInfo(runCtx, 'Classifier', 'Classifier buckets materialized', stringifySafeTruncate_(buckets, 980));
  return buckets;
}

function emptyBucketsTemplate_() {
  return {
    moved: [],
    stalled: [],
    needs_action: [],
    decision: [],
    open_loop: [],
    saved_for_later: [],
    noise: [],
  };
}

function liteItemBrief_(item) {
  return {
    id: item.id,
    source: item.source,
    title: truncateField_(item.title, 620),
    evidence: summarizeEvidence_(item),
    snippet: truncateField_(item.summary || '', 760),
    status: item.status || '',
    url: truncateField_(item.url || '', 780),
    owner: truncateField_(item.owner || '', 260),
    tags_lc: normalizeTagsLc_(item.tags || []),
  };
}

function summarizeEvidence_(item) {
  var bits = [];

  bits.push(truncateField_(item.title || '', 260));

  bits.push(formatIsoUtc_(coerceFlexibleDate_(item.date)));

  if ((item.summary || '').indexOf('Snippet: ') >= 0) bits.push('email_snippet_only');

  if (item.tags && item.tags.length) bits.push(truncateField_('tags:' + item.tags.join(','), 360));

  if (item.url) bits.push('has_url');

  return bits.join(' | ');
}

function coerceFlexibleDate_(maybe) {
  if (maybe !== 0 && !maybe) return null;

  if (maybe instanceof Date && isFinite(maybe.getTime())) return maybe;

  try {
    var parsed = coerceDateFlexible_(maybe);
    return parsed && isFinite(parsed.getTime()) ? parsed : null;
  } catch (_) {
    return null;
  }
}

function normalizeTagsLc_(tags) {
  if (!tags || !tags.length) return '';

  var arr = [];

  for (var i = 0; i < tags.length; i++) arr.push(lower_(tags[i]));

  return arr.join('|');
}

function stringifySafeTruncate_(obj, max) {
  try {
    return truncateField_(JSON.stringify(obj), max || 980);
  } catch (_) {
    return '';
  }
}

function distributeMaskIntoBuckets_(mask, lite, buckets) {
  bucketPushUnique_(mask.moved, buckets.moved, lite);
  bucketPushUnique_(mask.stalled, buckets.stalled, lite);
  bucketPushUnique_(mask.needs_action, buckets.needs_action, lite);
  bucketPushUnique_(mask.decision, buckets.decision, lite);
  bucketPushUnique_(mask.open_loop, buckets.open_loop, lite);
  bucketPushUnique_(mask.saved_for_later, buckets.saved_for_later, lite);
  bucketPushUnique_(mask.noise, buckets.noise, lite);
}

function bucketPushUnique_(flag, bucketArray, lite) {
  if (!flag) return;

  if (liteExists_(bucketArray, lite.id)) return;

  bucketArray.push(lite);
}

function liteExists_(arr, liteId) {
  for (var i = 0; i < arr.length; i++) if (arr[i].id === liteId) return true;

  return false;
}

function meaningfulMaskSansNoise_(mask) {
  return !!(
    mask.moved ||
    mask.stalled ||
    mask.needs_action ||
    mask.decision ||
    mask.open_loop ||
    mask.saved_for_later
  );
}

function buildClassificationMask_(item, window, reviewMoment) {
  var mask = {
    moved: false,
    stalled: false,
    needs_action: false,
    decision: false,
    open_loop: false,
    saved_for_later: false,
    noise: false,
  };

  classifyTasksBucket_(mask, item, window, reviewMoment);

  classifyCalendarBucket_(mask, item, window, reviewMoment);

  classifyNotesBucket_(mask, item, window, reviewMoment);

  classifySavedLinksBucket_(mask, item, window, reviewMoment);

  classifyGmailBucket_(mask, item, window, reviewMoment);

  if (!meaningfulMaskSansNoise_(mask)) mask.noise = true;

  return mask;
}

function classifyTasksBucket_(mask, item, window, reviewMoment) {
  if (!(item.source === 'tasks_api' || item.source === 'tasks_sheet')) return;

  var done = taskMarkedDone_(item);

  var completedTs = coerceMs_(item.raw && item.raw.completed_date);

  if (done || isFinite(completedTs)) {
    if (
      isFinite(completedTs) &&
      completedTs >= window.start.getTime() &&
      completedTs <= window.end.getTime() + 2 * 86400000
    )
      mask.moved = true;

    if (done && (inWindowRough_(coerceMs_(item.date), window) || !isFinite(completedTs)))

      mask.moved = true;
  }

  if (!done && taskOverduePlain_(item, reviewMoment)) mask.stalled = true;

  if (!done && taskDueSoonHorizonPlain_(item, window, reviewMoment)) mask.needs_action = true;
}

function classifyCalendarBucket_(mask, item, window, reviewMoment) {
  if (item.source !== 'calendar') return;

  var titleLc = lower_(item.title);

  var statusLc = lower_(item.status);

  if (statusLc.indexOf('event_occurred') >= 0) mask.moved = true;

  var endedMs = coerceMs_(item.raw && item.raw.end_time);

  if (isFinite(endedMs) && endedMs <= reviewMoment.getTime() && !/\b(cancel|canceled)\b/i.test(titleLc))

    mask.moved = mask.moved || true;

  if (statusLc.match(/cancel|declined|tentative/) || /\b(postpone|canceled|cancelled|moved meeting|rescheduled)\b/.test(titleLc))

    mask.stalled = true;

  if (/\b(decision|review|planning|retro|strategy|board)\b/.test(titleLc)) mask.decision = true;
}

function classifyNotesBucket_(mask, item, window, reviewMoment) {
  if (item.source !== 'notes_sheet') return;

  var st = lower_(item.status);

  var hayType = ';' + lower_(normalizeTagsLc_(item.tags || []));

  var nextScratch = truncateField_(readNextPlainMaybe_(item.raw), 760);

  if (/\b(done|completed|handled|posted|published)\b/.test(st)) mask.moved = true;

  if (hayType.indexOf('decision') >= 0 || /\bdecision\b/.test(lower_(item.title))) mask.decision = true;

  if ((nextScratch || '').trim().length >= 8) mask.needs_action = true;

  var openish = /\b(open|draft|thinking|research|later|blocked|brainstorm)\b/.test(st) || st.trim() === '';

  if (openish && !(nextScratch || '').trim()) mask.stalled = true;

  if (hayType.indexOf('decision') >= 0 && !(nextScratch || '').trim()) mask.needs_action = true;
}

function classifySavedLinksBucket_(mask, item, window, reviewMoment) {
  if (item.source !== 'saved_links_sheet') return;

  var st = lower_(item.status);

  var anchor = coerceFlexibleDate_(item.date);

  var ageDays =
    anchor && isFinite(anchor.getTime()) ? Math.max(0, (reviewMoment.getTime() - anchor.getTime()) / 86400000) : NaN;

  var priority = !!(item.raw && item.raw.priority_flag_link);

  if (
    priority ||
    /\bprior(it(y|ised|ized))?\b|urgent\b|!!/.test(lower_(truncateField_(item.status || '', 200)))
  )

    mask.needs_action = true;

  if (
    /\b(open|research|later|consume|queue)\b/.test(st) &&
    isFinite(ageDays) &&
    ageDays > 14
  )

    mask.stalled = true;

  if (!mask.stalled && !priority && /\b(open|research|later|consume|queue)\b/.test(st)) mask.saved_for_later = true;
}

function classifyGmailBucket_(mask, item, window, reviewMoment) {
  if (item.source !== 'gmail') return;

  switch (item.status) {
    case 'completed_mail':
      mask.moved = true;

      break;

    case 'needs_action_mail':
      mask.needs_action = true;

      break;

    case 'follow_up':
      mask.needs_action = true;

      break;

    case 'decision_mail':
      mask.decision = true;

      break;

    case 'waiting': {
      var age = gmailThreadAgeDays_(item, reviewMoment);

      if (age >= 3) mask.stalled = true;

      else mask.open_loop = true;

      break;
    }

    default:
      break;
  }
}

function coerceMs_(maybe) {
  if (maybe === null || maybe === undefined || maybe === '') return NaN;

  try {
    if (maybe instanceof Date && isFinite(maybe.getTime())) return maybe.getTime();

    /** Numbers can be millis or Sheets serial dates */
    if (typeof maybe === 'number' && isFinite(maybe)) {
      /** Serial-style range */
      if (maybe >= 25000 && maybe <= 65000) {
        var serialDate = coerceDateFlexible_(maybe);

        return serialDate ? serialDate.getTime() : NaN;
      }

      /** millis */
      return maybe > 1e11 ? maybe : coerceMs_(new Date(String(maybe)));
    }

    var d = coerceFlexibleDate_(maybe);

    return d && isFinite(d.getTime()) ? d.getTime() : NaN;
  } catch (_) {
    return NaN;
  }
}

function gmailThreadAgeDays_(item, nowDt) {
  var lmTs = coerceMs_(item.raw && item.raw.last_message_date);

  if (!isFinite(lmTs)) lmTs = coerceMs_(item.date);

  if (!isFinite(lmTs)) return 0;

  return Math.max(0, (nowDt.getTime() - lmTs) / 86400000);
}

function lower_(txt) {
  return String(txt || '').toLowerCase();
}

function taskMarkedDone_(item) {
  var completedRawMs = coerceMs_(item.raw && item.raw.completed_date);

  var stLc = lower_(item.status);

  var hasCompletedTs = !!(isFinite(completedRawMs) && String(item.raw.completed_date || '').trim() !== '');

  return (
    hasCompletedTs ||
    /\b(done|completed|handled|canceled|cancelled)\b/.test(stLc)
  );
}

function taskOverduePlain_(item, nowMoment) {
  if (taskMarkedDone_(item)) return false;

  var ms = coerceMs_(item.raw && item.raw.due_date);

  if (!isFinite(ms)) return false;

  return ms + 86399999 < nowMoment.getTime();
}

function taskDueSoonHorizonPlain_(item, window, _) {
  if (taskMarkedDone_(item)) return false;

  var ms = coerceMs_(item.raw && item.raw.due_date);

  if (!isFinite(ms)) return false;

  var horizon = window.end.getTime() + 10 * 86400000;

  var slackLower = window.start.getTime() - 2 * 86400000;

  return ms >= slackLower && ms <= horizon;
}

function inWindowRough_(msTs, window) {
  return isFinite(msTs) && msTs >= window.start.getTime() && msTs <= window.end.getTime() + 2 * 86400000;
}

function readNextPlainMaybe_(raw) {
  if (!raw || !raw.next_action_plain) return '';

  return raw.next_action_plain;
}
