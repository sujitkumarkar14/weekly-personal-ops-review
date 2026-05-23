/**
 * Deterministic weekly JSON scaffolding, optional Gemini merge, HTML/plain rendering.
 */

function deterministicWeeklyReviewJson_(weekLabels, buckets, counts) {
  buckets = buckets || {};

  counts = counts || {};

  var totalCollected = totalsFromCounts_(counts);

  var hints =
    totalCollected === 0
      ? ['Quiet ingest week — double-check Gmail labels, calendar bindings, and sheet tabs.']
      : ['Heuristic base layer (deterministic rules). Gemini refines wording when configured.'];

  return {
    executive_summary: hints,
    what_moved: liteToMovedTriple_(buckets.moved),

    what_stalled: liteToStalledQuad_(buckets.stalled),

    decisions_made: liteToDecisionTriple_(buckets.decision),

    open_loops: liteToOpenLoopQuad_(buckets.open_loop),

    followups_needed: liteToFollowUps_(concatUniqueLites_(buckets.needs_action, buckets.open_loop)),

    saved_links_worth_reviewing: liteToSavedLinksTriple_(concatUniqueLites_(

        buckets.saved_for_later,

        filterUrlLites_(buckets.needs_action)

      )),
    top_5_next_actions: topFiveFromBuckets_(buckets),

    suggested_focus_for_next_week: weeklyFocusSentence_(buckets, totalCollected),
  };
}

/** --- Gemini merge ---------------------------------------------- */

function mergeWeeklyStructuredReport_(deterministicDoc, aiMaybeDoc) {
  deterministicDoc = sanitizeWeeklyShape_(deterministicDoc);

  aiMaybeDoc = aiMaybeDoc && typeof aiMaybeDoc === 'object' ? aiMaybeDoc : null;

  if (!aiMaybeDoc) {

    return deterministicDoc;
  }

  /** start from deterministic scaffold so missing keys remain stable */

  var mergedWeekly = sanitizeWeeklyShape_(deepCloneWeekly_(deterministicDoc));

  mergedWeekly.executive_summary = aiArrayOrFallbackWeekly_(

    mergedWeekly.executive_summary,

    aiMaybeDoc.executive_summary

  );

  mergedWeekly.what_moved = aiObjsOrFallback_(mergedWeekly.what_moved, aiMaybeDoc.what_moved);

  mergedWeekly.what_stalled = aiObjsOrFallback_(mergedWeekly.what_stalled, aiMaybeDoc.what_stalled);

  mergedWeekly.decisions_made = aiObjsOrFallback_(mergedWeekly.decisions_made, aiMaybeDoc.decisions_made);

  mergedWeekly.open_loops = aiObjsOrFallback_(mergedWeekly.open_loops, aiMaybeDoc.open_loops);

  mergedWeekly.followups_needed = aiObjsOrFallback_(mergedWeekly.followups_needed, aiMaybeDoc.followups_needed);

  mergedWeekly.saved_links_worth_reviewing = aiObjsOrFallback_(mergedWeekly.saved_links_worth_reviewing,
    aiMaybeDoc.saved_links_worth_reviewing
  );

  mergedWeekly.top_5_next_actions = aiObjsOrFallback_(mergedWeekly.top_5_next_actions, aiMaybeDoc.top_5_next_actions);

  mergedWeekly.suggested_focus_for_next_week = pickBetterFocusText_(mergedWeekly.suggested_focus_for_next_week,

      aiMaybeDoc.suggested_focus_for_next_week);

  return sanitizeWeeklyShape_(mergedWeekly);

}

/** --- Rendering --------------------------------------------------- */

function renderWeeklyEmailBodies_(weekLabels, structuredDoc, counts) {
  structuredDoc = sanitizeWeeklyShape_(structuredDoc);

  counts = counts || {};

  var subjectCombined = truncateField_(

      'Weekly Personal Ops Review: ' +
        weekLabels.week_start_display +
        ' → ' +
        weekLabels.week_end_display,

      250

    );

  /** Plain */

  var plainPieces = [];

  plainPieces.push(subjectCombined);

  plainPieces.push('');

  plainPieces.push(renderPlainBulletsWeekly_('Executive Summary', structuredDoc.executive_summary));

  plainPieces.push(renderPlainTuplesWeekly_('What Moved', structuredDoc.what_moved, function rowMoved(rmSel) {

    return rmSel.item + '\n • evidence:' + rmSel.evidence + '\n • src:' + rmSel.source;

  }));

  plainPieces.push(renderPlainTuplesWeekly_('What Stalled', structuredDoc.what_stalled, function rowSt(rsObj) {

    return rsObj.item + '\n • reason:' + rsObj.reason + '\n • next:' + rsObj.suggested_next_action + '\n • src:' + rsObj.source;

  }));

  plainPieces.push(renderPlainTuplesWeekly_('Decisions Made', structuredDoc.decisions_made, function rowDM(dmObj) {

    return dmObj.decision + '\n • context:' + dmObj.context + '\n • src:' + dmObj.source;

  }));

  plainPieces.push(renderPlainTuplesWeekly_('Open Loops', structuredDoc.open_loops, function loopRow(olr) {

    return olr.loop + '\n • owner:' + olr.owner + '\n • next:' + olr.suggested_next_action + '\n • src:' + olr.source;

  }));

  plainPieces.push(

      renderPlainTuplesWeekly_(

          'Follow-ups Needed',

          structuredDoc.followups_needed,

          function fuMapped(fuuObj) {

            return fuuObj.person_or_topic + '\n • why:' + fuuObj.why + '\n • outline:' + fuuObj.suggested_message;

          }

        )

    );

  plainPieces.push(renderPlainTuplesWeekly_('Saved Links Worth Reviewing', structuredDoc.saved_links_worth_reviewing, function lkRow(lkx) {

    return (lkx.title || '') + '\n • url:' + (lkx.url || '') + '\n • why:' + (lkx.why_review || '');

  }));

  plainPieces.push(renderPlainTuplesWeekly_('Top 5 Next Actions', structuredDoc.top_5_next_actions, function tnMap(tnj) {

    return '[' + (tnj.priority || 'medium') + '] ' + (tnj.action || '') + ' — ' + (tnj.why || '');

  }));

  plainPieces.push('Focus for Next Week\n' + String(structuredDoc.suggested_focus_for_next_week || ''));

  plainPieces.push('Source Counts\n' + JSON.stringify(counts || {}, null, 2));

  var plainTextFull = truncateField_(plainPieces.join('\n'), 185000);

  /** HTML */

  var htmlPieces = [];

  htmlPieces.push('<h2>Executive Summary</h2>' + unorderedListWeekly_(structuredDoc.executive_summary));

  htmlPieces.push(sectionTableWeekly_('What Moved', structuredDoc.what_moved, ['item', 'evidence', 'source']));

  htmlPieces.push(sectionTableWeekly_('What Stalled', structuredDoc.what_stalled, ['item', 'reason', 'suggested_next_action', 'source']));

  htmlPieces.push(sectionTableWeekly_('Decisions Made', structuredDoc.decisions_made, ['decision', 'context', 'source']));

  htmlPieces.push(sectionTableWeekly_('Open Loops', structuredDoc.open_loops, ['loop', 'owner', 'suggested_next_action', 'source']));

  htmlPieces.push(sectionTableWeekly_(

      'Follow-ups Needed',

      structuredDoc.followups_needed,

      ['person_or_topic', 'why', 'suggested_message', 'source']

    ));

  htmlPieces.push(sectionLinksWeekly_(structuredDoc.saved_links_worth_reviewing));

  htmlPieces.push(sectionTableWeekly_('Top 5 Next Actions', structuredDoc.top_5_next_actions, ['priority', 'action', 'why']));

  htmlPieces.push(

      '<h2>Focus for Next Week</h2><p>' + escapeHtmlWeeklyRender_(structuredDoc.suggested_focus_for_next_week || '') + '</p>'

    );

  htmlPieces.push('<h2>Source Counts</h2><pre>' + escapeHtmlWeeklyRender_(JSON.stringify(counts || {}, null, 2)) + '</pre>');

  var htmlBodyFull = truncateField_(htmlPieces.join('\n'), 185000);

  return {
    plainTextEmail: plainTextFull,
    htmlBodyEmail: htmlBodyFull,
    subjectEmailWeekly: subjectCombined,
  };
}

function totalsFromCounts_(counts) {
  counts = counts || {};
  return (
    Number(counts.calendar_events_collected || 0) +
    Number(counts.email_threads_collected || 0) +
    Number(counts.tasks_collected || 0) +
    Number(counts.notes_collected || 0) +
    Number(counts.saved_links_collected || 0)
  );
}

function liteToMovedTriple_(items) {
  return mapCapWeeklyBrief_(items, 22, function mv(x) {
    return {
      item: truncateField_(String(x.title || ''), 740),
      evidence: truncateField_(String(x.evidence || x.snippet || ''), 980),
      source: String(x.source || ''),
    };
  });
}

function liteToStalledQuad_(itemsSel) {
  return mapCapWeeklyBrief_(itemsSel, 24, function st(rsObj) {
    return {
      item: truncateField_(String(rsObj.title || ''), 740),
      reason: truncateField_(stallReasonBrief_(rsObj), 820),
      suggested_next_action: truncateField_(tinyNextBrief_(rsObj), 820),
      source: String(rsObj.source || ''),
    };
  });
}

function liteToDecisionTriple_(decisions) {
  return mapCapWeeklyBrief_(decisions, 18, function dm(dmObj) {
    return {
      decision: truncateField_(String(dmObj.title || ''), 800),
      context: truncateField_(String(dmObj.snippet || ''), 980),
      source: String(dmObj.source || ''),
    };
  });
}

function liteToOpenLoopQuad_(openLoops) {
  return mapCapWeeklyBrief_(openLoops, 22, function loopMap(olr) {
    return {
      loop: truncateField_(String(olr.title || ''), 780),
      owner: truncateField_(String(olr.owner || '(you)'), 240),
      suggested_next_action: truncateField_(tinyNextBrief_(olr), 840),
      source: String(olr.source || ''),
    };
  });
}

function liteToFollowUps_(mixed) {
  return mapCapWeeklyBrief_(mixed, 20, function fu(obj) {
    return {
      person_or_topic: truncateField_(String(obj.title || ''), 740),
      why: truncateField_(String(obj.evidence || obj.snippet || ''), 980),
      suggested_message: truncateField_(
        'Brief check-in using snippets only — do not paste full mail bodies verbatim.',
        900
      ),
      source: String(obj.source || ''),
    };
  });
}

function liteToSavedLinksTriple_(rows) {
  return mapCapWeeklyBrief_(rows, 16, function lk(ln) {
    return {
      title: truncateField_(String(ln.title || ''), 520),
      url: truncateField_(String(ln.url || ''), 1200),
      why_review: truncateField_(String(ln.evidence || ln.snippet || ''), 940),
    };
  });
}

function topFiveFromBuckets_(buckets) {
  var pool = ([]).concat(buckets.needs_action || [], buckets.open_loop || []);
  return mapCapWeeklyBrief_(pool, 5, function act(item, ordinal) {
    var pri = ordinal < 2 ? 'high' : ordinal < 4 ? 'medium' : 'low';
    if (item.source === 'gmail') pri = 'high';
    if ((item.raw && item.raw.priority_flag_link) || /prior\b/i.test(String(item.status || ''))) pri = 'high';
    return {
      action: truncateField_(String(item.title || ''), 760),
      priority: pri,
      why: truncateField_(String(item.snippet || item.evidence || ''), 960),
    };
  });
}

function weeklyFocusSentence_(buckets, totals) {
  if (!totals) return 'Signals empty — rerun after wiring labels/tabs/timezone.';
  if ((buckets.stalled || []).length)
    return 'Drain the smallest stalled wedge first (waiting mail or overdue sheet task) before new bets.';
  if ((buckets.needs_action || []).length)
    return 'Monday shallow follow-ups, Wednesday deep-building, Friday reflection — protect transition days.';
  return 'Preserve deep-work blocks; prune noise early so Friday recap stays honest.';
}

function concatUniqueLites_(a, b) {
  return dedupeWeeklyLites_(([]).concat(a || [], b || []));
}

function filterUrlLites_(arr) {
  return (arr || []).filter(function hasUrl(xx) {
    return !!(xx && xx.url && /^https?:\/\//i.test(String(xx.url)));
  });
}

function dedupeWeeklyLites_(arrDedup) {
  var seen = {};
  var out = [];
  for (var i = 0; i < arrDedup.length; i++) {
    var k = liteDupKey_(arrDedup[i]);
    if (seen[k]) continue;
    seen[k] = true;
    out.push(arrDedup[i]);
  }
  return out;
}

function liteDupKey_(lite) {
  if (lite && lite.id) return String(lite.id);
  return truncateField_(String(lite && lite.source ? lite.source : '') + '|' + String(lite && lite.title ? lite.title : ''), 760);
}

function sanitizeWeeklyShape_(weeklyDoc) {
  weeklyDoc = weeklyDoc || {};
  return {
    executive_summary: Array.isArray(weeklyDoc.executive_summary) ? weeklyDoc.executive_summary : [],
    what_moved: Array.isArray(weeklyDoc.what_moved) ? weeklyDoc.what_moved.slice(0, 40) : [],
    what_stalled: Array.isArray(weeklyDoc.what_stalled) ? weeklyDoc.what_stalled.slice(0, 40) : [],
    decisions_made: Array.isArray(weeklyDoc.decisions_made) ? weeklyDoc.decisions_made.slice(0, 36) : [],
    open_loops: Array.isArray(weeklyDoc.open_loops) ? weeklyDoc.open_loops.slice(0, 36) : [],
    followups_needed: Array.isArray(weeklyDoc.followups_needed) ? weeklyDoc.followups_needed.slice(0, 38) : [],
    saved_links_worth_reviewing: Array.isArray(weeklyDoc.saved_links_worth_reviewing)
      ? weeklyDoc.saved_links_worth_reviewing.slice(0, 22)
      : [],
    top_5_next_actions: Array.isArray(weeklyDoc.top_5_next_actions)
      ? weeklyDoc.top_5_next_actions.slice(0, 6)
      : [],
    suggested_focus_for_next_week: truncateField_(String(weeklyDoc.suggested_focus_for_next_week || ''), 4200),
  };
}

function deepCloneWeekly_(obj) {
  try {
    return JSON.parse(JSON.stringify(obj));
  } catch (_) {
    return sanitizeWeeklyShape_(obj);
  }
}

function aiArrayOrFallbackWeekly_(fallback, aiMaybe) {
  aiMaybe = Array.isArray(aiMaybe) ? aiMaybe : fallback;
  return aiMaybe && aiMaybe.length ? aiMaybe.slice(0, 6) : fallback;
}

function aiObjsOrFallback_(fallback, aiMaybe) {
  fallback = fallback || [];
  aiMaybe = Array.isArray(aiMaybe) ? aiMaybe : fallback;
  return aiMaybe && aiMaybe.length ? aiMaybe : fallback;
}

function pickBetterFocusText_(baseText, aiText) {
  var aa = truncateField_(String(aiText || ''), 4200);
  var bb = truncateField_(String(baseText || ''), 4200);
  return aa.trim().length && aa.trim().length >= bb.trim().length ? aa : bb;
}

function stallReasonBrief_(row) {
  var st = lowerWeeklyBrief_(row.status);
  var src = lowerWeeklyBrief_(row.source);
  if (/waiting/.test(st)) return 'Waiting thread heuristic — confirm age before nudging.';
  if (/task/.test(src)) return 'Likely overdue task vs due heuristic.';
  if (/saved_links/.test(src)) return 'Bookmark flagged stale while still open heuristic.';
  if (/notes/.test(src)) return 'Captured thought missing explicit micro next-step.';
  return 'Matched stalled pattern — sanity check before escalating.';
}

function tinyNextBrief_(row) {
  if ((row.snippet || '').trim()) {
    return truncateField_('Tiny next-step rooted in excerpt: ' + String(row.snippet), 900);
  }
  return 'Schedule a crisp 25-minute unblock.';
}

function renderPlainBulletsWeekly_(titleTxt, bullets) {
  var lines = [];
  lines.push(titleTxt);
  for (var i = 0; i < (bullets || []).length; i++) lines.push('- ' + String(bullets[i]));
  return lines.join('\n');
}

function renderPlainTuplesWeekly_(sectionTitle, rows, mapperFn) {
  var lines = [];
  lines.push(sectionTitle);
  for (var r = 0; r < (rows || []).length; r++) {
    lines.push('');
    lines.push(mapperFn(rows[r]));
  }
  return lines.join('\n');
}

function unorderedListWeekly_(items) {
  var lis = '';
  for (var i = 0; i < (items || []).length; i++) lis += '<li>' + escapeHtmlWeeklyRender_(String(items[i] || '')) + '</li>';
  return '<ul>' + lis + '</ul>';
}

function sectionTableWeekly_(titleTxt, objs, cols) {
  var html =
    '<h2>' +
    escapeHtmlWeeklyRender_(titleTxt) +
    '</h2><table border="1" cellpadding="6" cellspacing="0" width="100%" style="border-collapse:collapse">';
  for (var o = 0; o < (objs || []).length; o++) {
    html += '<tr>';
    var row = objs[o];
    for (var c = 0; c < cols.length; c++) {
      var k = cols[c];
      html +=
        '<td><strong>' +
        escapeHtmlWeeklyRender_(k) +
        '</strong><br/>' +
        escapeHtmlWeeklyRender_(String(row[k] || '')) +
        '</td>';
    }
    html += '</tr>';
  }
  html += '</table>';
  return html;
}

function sectionLinksWeekly_(rows) {
  var html = '<h2>Saved Links Worth Reviewing</h2><ul>';
  for (var i = 0; i < (rows || []).length; i++) {
    var r = rows[i];
    html +=
      '<li><strong>' +
      escapeHtmlWeeklyRender_(String(r.title || '')) +
      '</strong><br/><a href="' +
      escapeHtmlWeeklyRender_(String(r.url || '')) +
      '">' +
      escapeHtmlWeeklyRender_(String(r.url || '')) +
      '</a><br/>' +
      escapeHtmlWeeklyRender_(String(r.why_review || '')) +
      '</li>';
  }
  html += '</ul>';
  return html;
}

function escapeHtmlWeeklyRender_(t) {
  return String(t || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function lowerWeeklyBrief_(t) {
  return String(t || '').toLowerCase();
}

function mapCapWeeklyBrief_(arr, cap, mapperFn) {
  var outArr = [];
  arr = arr || [];
  var limit = Math.min(cap, arr.length);
  for (var i = 0; i < limit; i++) outArr.push(mapperFn(arr[i], i));
  return outArr;
}
