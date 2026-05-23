/**
 * Pull Notes rows from hub spreadsheet (signal-only — does not mutate user rows).
 */

/**
 * @param {OpsConfig} config
 * @param {{start: Date, end: Date}} window
 */
function collectNotesFromSheet_(config, window, runCtx) {
  if (config.NOTES_SOURCE !== 'sheet') return [];

  var items = [];

  try {
    var ss = openPersonalOpsHub_();
    var sh = ss.getSheetByName('Notes');
    if (!sh) {
      logWarn(runCtx, 'SheetsCollector', 'Notes sheet tab missing — skipping notes', '');
      return [];
    }

    var data = sh.getDataRange().getValues();

    /** date | topic | note | type | status | next_action | created_at */
    for (var r = 1; r < data.length; r++) {
      var rowObj = normalizeNoteSheetRow_(data[r]);
      if (!rowPassesNoteFilter_(rowObj, window)) continue;

      var noteDate = coerceDateFlexible_(rowObj.date) || coerceDateFlexible_(rowObj.created_at) || new Date();

      items.push(
        normalizedItem({
          id: 'note_' + (rowObj.note ? shortHash_(rowObj.note.substring(0, 80)) : r),
          source: 'notes_sheet',
          source_id: String(r),
          date: noteDate,
          title: rowObj.topic || truncateField_(rowObj.note || '', 120),
          summary:
            truncateField_(rowObj.note || '', 2200) +
            (rowObj.next_action ? '\nNext action scratchpad: ' + truncateField_(rowObj.next_action, 500) : ''),
          status: rowObj.status_lc,
          tags: dedupeUniqueStrings_([trimOrEmptyLower_(rowObj.type_lc)].filter(Boolean)),
          raw: {
            sheet_row_plain: truncateField_(JSON.stringify(data[r]), 3600),
            next_action_plain: truncateField_(rowObj.next_action || '', 1200),
            note_type_lc: rowObj.type_lc || '',
          },
        })
      );

      /** Safety cap */
      if (items.length >= 500) break;
    }
  } catch (e) {
    logWarn(runCtx, 'SheetsCollector', 'Notes extraction failed — continuing without notes rows', String(e.message));
    return [];
  }

  return items;
}

function normalizeNoteSheetRow_(row) {
  var statusLc = String(row[4] !== undefined ? row[4] : '').trim().toLowerCase();
  var topic = String(row[1] !== undefined ? row[1] : '').trim();
  var note = String(row[2] !== undefined ? row[2] : '').trim();
  var createdAtMaybe = coerceDateFlexible_(row[6]);
  return {
    date: row[0],
    topic: topic || '(untitled)',
    note: note,
    type_lc: String(row[3] !== undefined ? row[3] : '').trim().toLowerCase(),
    status_lc: statusLc,
    next_action: String(row[5] !== undefined ? row[5] : ''),
    created_at: row[6],
    resolved_created: createdAtMaybe,
  };
}

function rowPassesNoteFilter_(rowObj, window) {
  if (!window || !window.start || !window.end) return false;

  /** Always include unresolved / actionable notes */
  if (rowContainsOpenSignal_(rowObj)) return true;

  var anchors = [];

  anchors.push(coerceDateFlexible_(rowObj.date));

  anchors.push(coerceDateFlexible_(rowObj.created_at));

  for (var i = 0; i < anchors.length; i++) {
    var anchor = anchors[i];
    if (!anchor) continue;
    if (
      anchor.getTime &&
      anchor.getTime() >= window.start.getTime() - 86400000 &&
      anchor.getTime() <= window.end.getTime() + 86400000
    ) {
      return true;
    }
  }

  return false;
}

function rowContainsOpenSignal_(rowObj) {
  /** status open-ish */
  var st = rowObj.status_lc || '';
  if (/(open|holding|later|blocked|doing|doing_now|doing now|research|brainstorm)/.test(st)) return true;
  /** explicit next_action */
  if (String(rowObj.next_action || '').trim().length >= 6) return true;
  /** decision without owner heuristic happens later classifier */
  if (rowObj.type_lc.indexOf('decision') >= 0) return true;

  /** review sentinel */
  if (st === 'review') return true;
  return false;
}

function trimOrEmptyLower_(v) {
  return String(v || '').trim().toLowerCase();
}

function shortHash_(s) {
  var h = 0;
  for (var i = 0; i < s.length; i++) {
    h = (h << 5) - h + s.charCodeAt(i);
    h |= 0;
  }
  return String(h >>> 0);
}
