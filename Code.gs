/**
 * Weekly personal ops orchestration.
 * Collect signals → classify → optional Gemini enrichment → Doc + Mail.
 * Keeps Gmail label-scoped, snippet-first defaults.
 */

var SAMPLE_INPUT_EMBEDDED_JSON = "[{\"id\": \"demo_task_1\", \"source\": \"tasks_sheet\", \"title\": \"Ship pricing page tweaks\", \"summary\": \"\", \"status\": \"done\", \"category\": \"\", \"owner\": \"\", \"url\": \"\", \"tags\": [\"ops\"], \"source_id\": \"1\", \"date\": \"2026-05-20T17:30:00.000Z\", \"raw\": {\"completed_date\": \"\", \"due_date\": \"\", \"project\": \"Growth\"}}, {\"id\": \"demo_task_2\", \"source\": \"tasks_sheet\", \"title\": \"Invoice Acme backlog\", \"summary\": \"\", \"status\": \"open\", \"category\": \"\", \"owner\": \"\", \"url\": \"\", \"tags\": [\"finance\"], \"source_id\": \"2\", \"date\": \"2026-05-19T12:00:00.000Z\", \"raw\": {\"completed_date\": \"\", \"due_date\": \"2026-05-18\", \"project\": \"Finance\"}}, {\"id\": \"demo_mail_1\", \"source\": \"gmail\", \"title\": \"Partnership diligence thread\", \"summary\": \"Snippet-only mail demo payload.\", \"status\": \"waiting\", \"category\": \"\", \"owner\": \"\", \"url\": \"\", \"tags\": [\"Partners\"], \"source_id\": \"th1\", \"date\": \"2026-05-16T09:45:00.000Z\", \"raw\": {\"labels\": \"Partners, Waiting\", \"last_message_date\": \"2026-05-15T09:45:00.000Z\"}}, {\"id\": \"demo_cal_1\", \"source\": \"calendar\", \"title\": \"Retro / planning \\u00b7 Friday\", \"summary\": \"Calendar demo.\", \"status\": \"event_occurred\", \"category\": \"\", \"owner\": \"\", \"url\": \"\", \"tags\": [], \"source_id\": \"ev1\", \"date\": \"2026-05-22T15:45:00.000Z\", \"raw\": {\"end_time\": \"2026-05-23T01:45:00.000Z\"}}, {\"id\": \"demo_note_1\", \"source\": \"notes_sheet\", \"title\": \"Pricing experiment decision\", \"summary\": \"\", \"status\": \"open\", \"category\": \"\", \"owner\": \"\", \"url\": \"\", \"tags\": [\"decision\"], \"source_id\": \"n5\", \"date\": \"2026-05-18T03:44:46.857Z\", \"raw\": {\"next_action_plain\": \"Assign owner\"}}, {\"id\": \"demo_link_1\", \"source\": \"saved_links_sheet\", \"title\": \"AI memo worth skimming\", \"summary\": \"\", \"status\": \"open\", \"category\": \"\", \"owner\": \"\", \"url\": \"https://example.com/strategy-ai\", \"tags\": [\"topic:strategy\"], \"source_id\": \"l9\", \"date\": \"2026-05-10T07:58:51.856Z\", \"raw\": {\"priority_flag_link\": false}}]";

function runWeeklyReview() {
  orchestrateWeeklyRun_(false, false);
}

function runDryRun() {
  orchestrateWeeklyRun_(true, false);
}

function generateSampleReport() {
  orchestrateWeeklyRun_(true, true);
}

function orchestrateWeeklyRun_(isDryRunFlag, sampleOnlyFlag) {
  var rc = { run_id: Utilities.getUuid() };
  try {
    var cfg = loadOpsConfig({ isDryRun: !!isDryRunFlag });
    var chk = validateOpsConfig(cfg, { isDryRun: !!isDryRunFlag });
    if (!chk.ok) {
      throw new Error(chk.errors.join("; "));
    }
    var win = operationalWeekMondayToFridayEnds_();
    var labels = operationalWeekLabelsFromWindow_(cfg, win.start, win.end);
    logInfo(rc, "Orchestrator", "Week window computed", compactJsonSnippet_(labels, 800));

    var itemsAll = [];
    if (sampleOnlyFlag) {
      itemsAll = hydrateEmbeddedSamplePack_(JSON.parse(SAMPLE_INPUT_EMBEDDED_JSON));
    } else {
      itemsAll = itemsAll.concat(collectSafely_(rc, cfg, "Calendar", function () {
        return collectCalendarEvents_(cfg, win, rc);
      }));
      itemsAll = itemsAll.concat(collectSafely_(rc, cfg, "Gmail", function () {
        return collectGmailThreads_(cfg, win, rc);
      }));
      itemsAll = itemsAll.concat(collectSafely_(rc, cfg, "Tasks", function () {
        return collectTasksHybrid_(cfg, win, rc, new Date());
      }));
      itemsAll = itemsAll.concat(collectSafely_(rc, cfg, "Notes", function () {
        return collectNotesFromSheet_(cfg, win, rc);
      }));
      itemsAll = itemsAll.concat(collectSafely_(rc, cfg, "SavedLinks", function () {
        return collectSavedLinksFromSheet_(cfg, win, rc);
      }));
    }

    var counts = summarizeSourceCounts_(itemsAll);
    appendRawAuditRows_(rc, cfg, itemsAll);

    var buckets = classifyBucketsFromItems(itemsAll, win, rc);
    var deterministic = deterministicWeeklyReviewJson_(labels, buckets, counts);
    var gemPack = buildGemPack_(labels, counts, buckets, deterministic, itemsAll);
    var aiJsonMaybe = geminiTryWeeklyJson_(cfg, rc, gemPack);
    var merged = mergeWeeklyStructuredReport_(deterministic, aiJsonMaybe);
    var bodies = renderWeeklyEmailBodies_(labels, merged, counts);
    var structuredDump = truncateField_(JSON.stringify(merged, null, 2), 180000);

    var docUrl = maybePersistWeeklyGoogleDoc_(cfg, labels, bodies.plainTextEmail, structuredDump, rc);
    var emailed = !!sendWeeklyEmailIfEnabled_(cfg, bodies, rc);
    appendWeeklyReportRow_(rc, labels.week_start_display, labels.week_end_display, docUrl, emailed);
    logInfo(rc, "Orchestrator", "Run complete", compactJsonSnippet_(counts, 950));
  } catch (errOrc) {
    logError(rc, "Orchestrator", "Fatal run failure", truncateField_(String(errOrc.message || errOrc), 1900));
  }
}

function buildGemPack_(labels, counts, buckets, deterministic, itemsAll) {
  return {
    counts: counts,
    week_labels: labels,
    bucket_preview: summarizeBucketTitlesForGemini_(buckets),
    item_micro_samples: microSamplesForGemini_(itemsAll, 40),
    deterministic_preview_json: truncateField_(JSON.stringify(deterministic || {}), 8500),
  };
}

function hydrateEmbeddedSamplePack_(rowsmaybe) {
  var out = [];
  rowsmaybe = rowsmaybe || [];
  for (var i = 0; i < rowsmaybe.length; i++) {
    var cloned = JSON.parse(JSON.stringify(rowsmaybe[i]));
    cloned.raw = cloned.raw || {};
    cloned.tags = cloned.tags || [];
    cloned.date = cloned.date ? new Date(cloned.date) : null;
    cloned.source_id = String(cloned.source_id || i);
    cloned.id = cloned.id || ("sample_dyn_" + i);
    out.push(normalizedItem(cloned));
  }
  return out;
}

function operationalWeekMondayToFridayEnds_() {
  var anchor = new Date();
  var dow = anchor.getDay();
  var delta = dow === 0 ? -6 : 1 - dow;
  var mon = new Date(anchor);
  mon.setDate(anchor.getDate() + delta);
  mon.setHours(0, 0, 0, 0);
  var fri = new Date(mon);
  fri.setDate(mon.getDate() + 4);
  fri.setHours(23, 59, 59, 999);
  return { start: mon, end: fri };
}

function operationalWeekLabelsFromWindow_(cfg, startDd, endDd) {
  var tz = cfg.TIMEZONE || Session.getScriptTimeZone();
  return {
    week_start_display: Utilities.formatDate(startDd, tz, "yyyy-MM-dd"),
    week_end_display: Utilities.formatDate(endDd, tz, "yyyy-MM-dd"),
  };
}

function collectSafely_(rc, cfg, label, callable) {
  try {
    return callable();
  } catch (err) {
    logWarn(rc, label, "Collector degraded — continuing", truncateField_(String(err.message || err), 1200));
    return [];
  }
}

function summarizeSourceCounts_(items) {
  items = items || [];
  return {
    calendar_events_collected: items.filter(matchesSource_("calendar")).length,
    email_threads_collected: items.filter(matchesSource_("gmail")).length,
    tasks_collected: items.filter(matchesTasksSourceBundle_).length,
    notes_collected: items.filter(matchesSource_("notes_sheet")).length,
    saved_links_collected: items.filter(matchesSource_("saved_links_sheet")).length,
  };
}

function matchesSource_(want) {
  return function matcher(itm) {
    return String(itm.source || "") === want;
  };
}

function matchesTasksSourceBundle_(itm) {
  return /tasks_sheet|tasks_api/.test(String(itm.source));
}

function summarizeBucketTitlesForGemini_(buckets) {
  buckets = buckets || {};
  var keys = ["moved", "stalled", "needs_action", "decision", "open_loop", "saved_for_later", "noise"];
  var outMap = {};
  for (var ix = 0; ix < keys.length; ix++) {
    var bk = keys[ix];
    outMap[bk] = (buckets[bk] || []).map(function mapTitleOnly(lite) {
      return truncateField_(lite.title || "", 340);
    });
  }
  return outMap;
}

function microSamplesForGemini_(items, cap) {
  var list = [];
  cap = Math.min(cap || 0, items.length);
  for (var j = 0; j < cap; j++) {
    var it = items[j];
    list.push({
      source: String(it.source || ""),
      title: truncateField_(it.title || "", 320),
      status: String(it.status || ""),
      excerpt: truncateField_(it.summary || "", 760),
    });
  }
  return list;
}

function appendRawAuditRows_(rc, cfg, items) {
  try {
    var hub = openPersonalOpsHub_();
    var sh = hub.getSheetByName("RawItems");
    if (!sh) {
      logWarn(rc, "RawItems", "RawItems tab missing — skipped audit flush", "");
      return;
    }
    var tz = cfg.TIMEZONE || Session.getScriptTimeZone();
    for (var r = 0; r < items.length; r++) {
      var row = items[r];
      sh.appendRow([
        rc.run_id,
        row.source,
        row.source_id,
        row.date ? Utilities.formatDate(row.date, tz, "yyyy-MM-dd HH:mm:ss") : "",
        truncateField_(String(row.title || ""), 800),
        truncateField_(String(row.summary || ""), 2200),
        row.status,
        row.owner,
        truncateField_(String(row.url || ""), 1500),
        truncateField_((row.tags || []).join("|"), 1200),
        truncateField_(JSON.stringify(row.raw || {}), 49000),
      ]);
    }
  } catch (persistErr) {
    logWarn(rc, "RawItems", "Raw audit append skipped", truncateField_(String(persistErr.message || persistErr), 900));
  }
}

function appendWeeklyReportRow_(rc, isoStartDd, isoEndDd, docUrlDd, mailedFlag) {
  try {
    var hub = openPersonalOpsHub_();
    var weekly = hub.getSheetByName("WeeklyReports");
    if (!weekly) {
      logWarn(rc, "WeeklyReports", "WeeklyReports tab missing — archival row skipped", "");
      return;
    }
    weekly.appendRow([
      rc.run_id,
      isoStartDd,
      isoEndDd,
      docUrlDd || "",
      mailedFlag ? "true" : "false",
      Utilities.formatDate(new Date(), Session.getScriptTimeZone(), "yyyy-MM-dd HH:mm:ss"),
      "COMPLETE",
    ]);
  } catch (errWk) {
    logWarn(rc, "WeeklyReports", "Weekly report row skipped", truncateField_(String(errWk.message || errWk), 900));
  }
}

function compactJsonSnippet_(obj, maxlen) {
  try {
    return truncateField_(JSON.stringify(obj || {}), maxlen);
  } catch (_) {
    return "";
  }
}

