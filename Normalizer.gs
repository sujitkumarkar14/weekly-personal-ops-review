/**
 * Canonical item shape shared across collectors, classifier, and reporting.
 */

/**
 * @param {object} props
 */
function normalizedItem(props) {
  return {
    id: props.id,
    source: props.source || 'unknown',
    source_id: props.source_id || '',
    date: props.date || null,
    title: truncateField_(props.title, 900),
    summary: truncateField_(props.summary || '', 2200),
    status: props.status || '',
    category: props.category || '',
    owner: props.owner || '',
    url: props.url || '',
    tags: Array.isArray(props.tags) ? props.tags : [],
    raw: props.raw || {},
  };
}

function mergeRaw_(baseRaw, patch) {
  var out = baseRaw ? JSON.parse(JSON.stringify(baseRaw)) : {};
  patch = patch || {};
  for (var k in patch) {
    if (Object.prototype.hasOwnProperty.call(patch, k)) out[k] = patch[k];
  }
  return out;
}

function truncateField_(s, max) {
  s = String(s === undefined || s === null ? '' : s);
  if (s.length <= max) return s;
  return s.substring(0, max - 18) + '…(truncated)';
}

/** ISO-ish timestamp for summaries (UTC Z). */
function formatIsoUtc_(d) {
  try {
    return d instanceof Date ? d.toISOString() : new Date(String(d)).toISOString();
  } catch (_) {
    return '';
  }
}

function dedupeUniqueStrings_(arr) {
  var seen = {};
  var out = [];
  for (var i = 0; i < (arr || []).length; i++) {
    var v = arr[i];
    if (!v || seen[v]) continue;
    seen[v] = true;
    out.push(v);
  }
  return out;
}
