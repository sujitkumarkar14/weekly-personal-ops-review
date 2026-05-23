/**
 * Hybrid Google Tasks Advanced Service → fallback to Tasks sheet rows.
 */

/**
 * @param {OpsConfig} config
 * @param {{start: Date, end: Date}} window
 */
function collectTasksHybrid_(config, window, runCtx, nowApprox) {
  nowApprox = nowApprox || new Date();
  var merged = [];

  try {
    if (config.TASK_SOURCE === 'tasks_api' || config.TASK_SOURCE === 'both') {
      merged = merged.concat(collectTasksFromTasksApi_(config, window, runCtx, nowApprox));
    }
    if (config.TASK_SOURCE === 'sheet' || config.TASK_SOURCE === 'both' || merged.length === 0) {
      merged = merged.concat(collectTasksFromSheetHub_(config, window, runCtx, nowApprox));
    }
  } catch (e) {
    logWarn(runCtx, 'TasksCollector', 'Hybrid task collection issue', String(e.message));
  }

  return dedupeTaskItems_(merged).slice(0, Math.max(1, config.MAX_TASKS || 50));
}

function dedupeTaskItems_(items) {
  /** Prefer Tasks API rows over mirrored sheet clones */
  items.sort(function (a, b) {
    var rankDiff = sourceRank_(b.source) - sourceRank_(a.source);
    if (rankDiff !== 0) return rankDiff;
    return dateOrZero_(b.date) - dateOrZero_(a.date);
  });

  var seen = {};
  var out = [];
  for (var i = 0; i < items.length; i++) {
    var sig = canonicalTaskSignature_(items[i]);
    if (seen[sig]) continue;
    seen[sig] = true;
    out.push(items[i]);
  }
  return out;
}

function sourceRank_(src) {
  if (src === 'tasks_api') return 2;
  if (src === 'tasks_sheet') return 1;
  return 0;
}

function canonicalTaskSignature_(item) {
  var raw = item.raw || {};
  var ext = raw.task_id_external ? String(raw.task_id_external) : '';
  return ext + '|' + String(item.title || '').trim().toLowerCase();
}

function collectTasksFromTasksApi_(config, window, runCtx, nowApprox) {
  var list = [];

  if (typeof Tasks === 'undefined') {
    logWarn(runCtx, 'TasksCollector', 'Tasks advanced service unavailable', 'Enable Tasks API + advanced service in the Apps Script UI.');
    return list;
  }

  try {
    var tl = Tasks.Tasklists.list();
    if (!tl || !tl.items || !tl.items.length) return list;

    var targetListIds = tl.items.slice(0, 10).map(function (x) {
      return x.id;
    });

    for (var i = 0; i < targetListIds.length && list.length < config.MAX_TASKS; i++) {
      var rsp = Tasks.Tasks.list(targetListIds[i], {
        showCompleted: true,
        maxResults: 100,
        showHidden: true,
      });

      if (!rsp || !rsp.items) continue;
      for (var t = 0; t < rsp.items.length && list.length < config.MAX_TASKS; t++) {
        var taskItem = rsp.items[t];
        var due = apiParseDueMaybe_(taskItem.due);
        var updated = isoOrNullDate_(taskItem.updated);
        var completedDt = isoOrNullDate_(taskItem.completed);
        list.push(buildTaskNormalized_(taskItem, due, updated, completedDt));
      }
    }
  } catch (err) {
    logWarn(runCtx, 'TasksCollector', 'Tasks API failed — falling back when allowed', String(err.message));
  }

  return list;
}

function apiParseDueMaybe_(dueIso) {
  if (!dueIso) return null;
  try {
    var d = new Date(dueIso);
    return isFinite(d.getTime()) ? d : null;
  } catch (_) {
    return null;
  }
}

function isoOrNullDate_(isoMaybe) {
  if (!isoMaybe) return null;
  try {
    var d = new Date(isoMaybe);
    return isFinite(d.getTime()) ? d : null;
  } catch (_) {
    return null;
  }
}

function buildTaskNormalized_(taskItem, due, updated, completedDt) {
  var notes = truncateField_(taskItem.notes || '', 1200);
  var st = String(taskItem.status || '');
  if ((taskItem.completed || '').trim() !== '') {
    st = 'completed';
  }

  var completedNormalized = isoOrNullDate_(taskItem.completed);

  return normalizedItem({
    id: 'task_' + (taskItem.id || Utilities.getUuid()),
    source: 'tasks_api',
    source_id: taskItem.id || '',
    date: updated || completedNormalized || due || new Date(),
    title: taskItem.title || '(untitled task)',
    summary: ['Notes:', notes, 'Due:', formatIsoUtc_(due)].join('\n'),
    status: mapTaskOperationalStatus_(st.toLowerCase(), completedNormalized ? formatIsoUtc_(completedNormalized) : ''),
    tags:
      completedNormalized || st.toLowerCase().indexOf('complete') >= 0
        ? dedupeUniqueStrings_(['completed_flag'])
        : [],
    raw: {
      completed_date: completedNormalized ? formatIsoUtc_(completedNormalized) : '',
      due_date: formatIsoUtc_(due || null),
      project: '',
      notes: notes,
      task_from: 'tasks_api',
      task_id_external: taskItem.id,
    },
  });
}

function mapTaskOperationalStatus_(apiStatusLc, completedStr) {
  var s = String(apiStatusLc || '').toLowerCase();
  if ((completedStr || '').trim()) return 'done';
  if (s.indexOf('completed') >= 0 || s.indexOf('done') >= 0) return 'done';
  if (s === 'needsaction') return 'open';
  return s || '';
}

function collectTasksFromSheetHub_(config, window, runCtx, nowApprox) {
  var list = [];

  try {
    var ss = openPersonalOpsHub_();
    var sh = ss.getSheetByName('Tasks');
    if (!sh) {
      logWarn(runCtx, 'TasksCollector', 'Tasks sheet tab missing — skipping sheet tasks', '');
      return [];
    }

    var data = sh.getDataRange().getValues();
    /** headers assumed row 1 */
    for (var r = 1; r < data.length && list.length < config.MAX_TASKS; r++) {
      var rowObj = normalizeTaskSheetRow_(data[r]);
      if (!rowObj.title) continue;

      var dueDt = coerceDateFlexible_(rowObj.due_date);
      var completedDt = coerceDateFlexible_(rowObj.completed_date);

      list.push(
        normalizedItem({
          id: 'task_sheet_' + (rowObj.id || r),
          source: 'tasks_sheet',
          source_id: String(rowObj.id || r),
          date: coerceDateFlexible_(rowObj.updated_at) || coerceDateFlexible_(rowObj.created_at) || dueDt || completedDt || new Date(),
          title: rowObj.title || '(Untitled)',
          summary:
            truncateField_(rowObj.notes || '', 2200) +
            (dueDt ? '\nDue: ' + formatIsoUtc_(dueDt) : '') +
            (completedDt ? '\nCompleted: ' + formatIsoUtc_(completedDt) : ''),
          status: sheetTaskOperationalStatusHint_(String(rowObj.status || '').trim().toLowerCase(), completedDt),
          raw: {
            sheet_row_plain: truncateField_(JSON.stringify(data[r]), 3800),
            due_date: dueDt ? formatIsoUtc_(dueDt) : '',
            completed_date: completedDt ? formatIsoUtc_(completedDt) : '',
            project: String(rowObj.project || ''),
          },
          tags: dedupeUniqueStrings_([String(rowObj.project || '').substring(0, 80)].filter(Boolean)),
        })
      );
    }

    return list;
  } catch (err) {
    logWarn(runCtx, 'TasksCollector', 'Reading Tasks sheet failed', String(err.message));
    return [];
  }
}

/** Map columns exactly as specified */
function normalizeTaskSheetRow_(row) {
  return {
    id: row[0],
    title: row[1],
    status: row[2],
    due_date: row[3],
    completed_date: row[4],
    project: row[5],
    notes: row[6],
    created_at: row[7],
    updated_at: row[8],
  };
}

function sheetTaskOperationalStatusHint_(statusLc, completedDt) {
  if (completedDt) return 'done';
  if (!statusLc) return '';
  if (/(done|completed|cancelled|canceled)/.test(statusLc)) return 'done';
  if (/(blocked|waiting|hold)/.test(statusLc)) return 'blocked';
  if (/(open|active|doing)/.test(statusLc)) return 'active';
  return statusLc || '';
}

function coerceDateFlexible_(val) {
  if (val === null || val === undefined || val === '') return null;
  if (val instanceof Date && isFinite(val.getTime())) return val;
  if (typeof val === 'string') {
    var s = String(val).trim();
    if (!s) return null;
    var dIso = new Date(s);
    if (isFinite(dIso.getTime())) return dIso;
    return null;
  }
  if (typeof val === 'number') {
    return serialSheetDateUtc_(val);
  }
  return null;
}

function serialSheetDateUtc_(serial) {
  /** Typical serial range for Sheets civil dates (~1950 onward) approximated loosely */
  if (!isFinite(serial) || serial < 20000) return null;
  return new Date(Math.round((serial - 25569) * 86400000));
}

function dateOrZero_(maybeDate) {
  try {
    if (maybeDate instanceof Date && isFinite(maybeDate.getTime())) return maybeDate.getTime();
    var dx = coerceDateFlexible_(maybeDate);
    return dx ? dx.getTime() : 0;
  } catch (_) {
    return 0;
  }
}
