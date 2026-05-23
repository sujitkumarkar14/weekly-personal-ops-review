/**
 * Optional Gemini enrichment via generateContent REST.
 * Failures degrade gracefully — never throws to callers.
 */

var GEMINI_BASE_URL = 'https://generativelanguage.googleapis.com/v1beta/';

function geminiTryWeeklyJson_(opsConfig, runCtx, pack) {
  if (!opsConfig.GEMINI_API_KEY) {

    logInfo(runCtx, 'GeminiClient', 'Gemini skipped', 'GEMINI_API_KEY absent (prefer Script Properties).');

    return null;
  }

  try {
    var body = geminiWeeklyRequestBody_(opsConfig, JSON.stringify(pack));

    /** model id should not encode slashes */
    var url =
      GEMINI_BASE_URL +
      'models/' +
      encodeURIComponent(opsConfig.GEMINI_MODEL) +
      ':generateContent?key=' +
      encodeURIComponent(opsConfig.GEMINI_API_KEY);

    var resp = UrlFetchApp.fetch(url, {
      method: 'post',
      contentType: 'application/json',
      muteHttpExceptions: true,

      payload: JSON.stringify(body),
    });

    var code = resp.getResponseCode();

    var txt = resp.getContentText() || '{}';

    if (code !== 200) {
      logWarn(runCtx, 'GeminiClient', 'Gemini non-200', truncateField_(code + ' ' + txt, 950));

      return null;
    }

    /** parse candidate text JSON */
    var parsedOuter = JSON.parse(txt);

    var candidate = parsedOuter.candidates && parsedOuter.candidates[0];

    var parts =
      candidate &&
      candidate.content &&
      candidate.content.parts;

    var textJoined = '';

    if (parts) {
      for (var i = 0; i < parts.length; i++) {
        textJoined += parts[i].text || '';
      }
    }

    if (!textJoined) {
      logWarn(runCtx, 'GeminiClient', 'Gemini returned empty candidate text', '');

      return null;
    }

    /** strip markdown fences lightly */
    var cleaned = textJoined.replace(/^```json\s*/i, '').replace(/```$/i, '').trim();

    return JSON.parse(cleaned);

  } catch (errGem) {
    logWarn(runCtx, 'GeminiClient', 'Gemini parse/runtime failure — using deterministic scaffold', truncateField_(String(errGem.message || errGem), 800));

    return null;
  }
}

function geminiWeeklyRequestBody_(cfg, bundledJsonCompact) {

  /** User-facing instruction block mirrored from README/spec */
  var promptPieces = [];

  promptPieces.push(

      'You are generating a weekly personal operations review for a solo founder/builder/operator.',

      '',

      'Input:',
      bundledJsonCompact,

      '',

      'Task:',

      'Create a concise weekly review.',

      'Rules:',
      '- Be practical and direct.',
      '- Do not invent facts.',
      '- Do not claim something moved unless the input supports it.',
      '- Separate completed progress from stalled items.',
      '- Identify open loops.',
      '- Suggest next actions.',
      '- If information is missing, say so.',
      '- Keep sensitive details minimal.',
      '- Do not include full email bodies.',
      '- Do not expose private data unnecessarily.',
      '- Use the user compiled inputs as source of truth.',

      '',

      'Return STRICT JSON ONLY with this schema:',

      '{',

      '"executive_summary":["","",""],',

      '"what_moved":[{"item":"","evidence":"","source":""}],',

      '"what_stalled":[{"item":"","reason":"","suggested_next_action":"","source":""}],',

      '"decisions_made":[{"decision":"","context":"","source":""}],',

      '"open_loops":[{"loop":"","owner":"","suggested_next_action":"","source":""}],',

      '"followups_needed":[{"person_or_topic":"","why":"","suggested_message":"","source":""}],',

      '"saved_links_worth_reviewing":[{"title":"","url":"","why_review":""}],',

      '"top_5_next_actions":[{"action":"","priority":"high|medium|low","why":""}],',

      '"suggested_focus_for_next_week":""',

      '}'

  );


  return {

    contents: [
      {

        parts: [{ text: promptPieces.join('\n') }],

      },

    ],

    generationConfig: {
      temperature: 0.2,

      /** JSON mode when supported; ignored safely on older gateways */
      responseMimeType: 'application/json',

    },

  };


}

