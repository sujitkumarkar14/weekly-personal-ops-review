/**
 * Calendar signal collection via CalendarApp.
 */

var CAL_DESC_TRUNCATE = 500;

/**
 * @param {OpsConfig} config
 * @param {{start: Date, end: Date}} window
 */
function collectCalendarEvents_(config, window, runCtx) {
  var items = [];
  var calendarIds = config.CALENDAR_IDS;
  var maxEvents = Math.max(1, config.MAX_CALENDAR_EVENTS || 50);
  if (!calendarIds || calendarIds.length === 0) {
    calendarIds = ['primary'];
  }

  for (var cIndex = 0; cIndex < calendarIds.length && items.length < maxEvents; cIndex++) {
    try {
      var cal = openCalendarByIdMaybe_(calendarIds[cIndex]);
      if (!cal) continue;
      var events = cal.getEvents(window.start, window.end);
      for (var eIdx = 0; eIdx < events.length && items.length < maxEvents; eIdx++) {
        var ev = events[eIdx];
        var descSnippet = truncateField_(ev.getDescription() || '', CAL_DESC_TRUNCATE);
        var attendeeCount = 0;
        try {
          attendeeCount = ev.getGuestList ? ev.getGuestList().length : 0;
        } catch (ignoreGuest) {}

        var techStatus = classifyEventTechnicalStatus_(ev);
        items.push(
          normalizedItem({
            id: 'cal_' + ev.getId(),
            source: 'calendar',
            source_id: ev.getId(),
            date: ev.getStartTime(),
            title: ev.getTitle(),
            summary: [
              truncateField_(ev.getTitle(), 280),
              'Starts: ' + formatIsoUtc_(ev.getStartTime()),
              'Ends: ' + formatIsoUtc_(ev.getEndTime()),
              'Guests: ' + attendeeCount,
              'Technical status: ' + techStatus,
              'Snippet: ' + descSnippet,
            ].join('\n'),
            status: heuristicCalendarStatus_(ev, techStatus),
            tags: dedupeUniqueStrings_([normalizeLocationTag_(ev.getLocation())]).filter(Boolean),
            raw: {
              start_time: formatIsoUtc_(ev.getStartTime()),
              end_time: formatIsoUtc_(ev.getEndTime()),
              attendees_count: attendeeCount,
              location: truncateField_(ev.getLocation() || '', 300),
              event_technical_status: techStatus,
              description_snippet: descSnippet,
            },
          })
        );
      }
    } catch (err) {
      logWarn(runCtx, 'CalendarCollector', 'Calendar fetch warning', calendarIds[cIndex] + ': ' + err.message);
    }
  }

  return items;
}

function openCalendarByIdMaybe_(calendarIdSpec) {
  var spec = String(calendarIdSpec || '').trim();
  if (!spec || spec.toLowerCase() === 'primary') {
    return CalendarApp.getDefaultCalendar();
  }
  try {
    return CalendarApp.getCalendarById(spec);
  } catch (eMissing) {
    try {
      var byName = CalendarApp.getCalendarsByName(spec);
      return byName && byName.length ? byName[0] : null;
    } catch (_) {
      return null;
    }
  }
}

function normalizeLocationTag_(loc) {
  if (!loc) return '';
  return 'loc:' + String(loc).split('\n')[0].substring(0, 120);
}

function heuristicCalendarStatus_(ev, technical) {
  if (technical && technical.indexOf('declined') >= 0) return 'cancelled_guest';
  if (technical === 'guest_maybe' || technical === 'tentative') return 'tentative_event';
  if (technical.indexOf('invited') >= 0 || technical.indexOf('pending') >= 0) return 'invite_pending';

  /** Past events this week counted as momentum */
  var nowMs = Date.now();
  try {
    if (ev.getEndTime().getTime() < nowMs) return 'event_occurred';
  } catch (_) {}
  return '';
}

function classifyEventTechnicalStatus_(ev) {
  /** Best-effort: guest response + heuristic flags Apps Script exposes */
  try {
    if (ev.myStatus && ev.myStatus === CalendarApp.GuestStatus.NO) return 'guest_declined';
    if (ev.myStatus === CalendarApp.GuestStatus.MAYBE) return 'guest_maybe';
    if (ev.myStatus === CalendarApp.GuestStatus.INVITED) return 'guest_invited_pending';
    if (ev.myStatus === CalendarApp.GuestStatus.YES || ev.myStatus === CalendarApp.GuestStatus.OWNER) {
      /** continue */
      return ev.isAllDayEvent && ev.isAllDayEvent() ? 'accepted_all_day' : 'accepted_timed_event';
    }
  } catch (ignoreGuestMap) {}

  /** Title-based cancellation/postponement hint */
  var titleLc = String(ev.getTitle() || '').toLowerCase();
  if (/(cancel|canceled|postpone|postponed|reschedule|moved)/.test(titleLc)) return 'possibly_cancel_or_move';

  try {
    if (ev.isAllDayEvent && ev.isAllDayEvent()) return 'all_day';
  } catch (_) {}
  return '';
}
