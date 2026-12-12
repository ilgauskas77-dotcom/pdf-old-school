interface CfEnv {
  GEMINI_API_KEY?: string;
}

interface CfPagesContext {
  request: Request;
  env: CfEnv;
}

interface IncomingDayRow {
  start?: string;
  finish?: string;
  lodge?: string;
  hours?: string;
  location?: string;
  amWork?: string;
  pmWork?: string;
}

interface IncomingHistoryItem {
  role: 'user' | 'assistant';
  text: string;
}

interface GeminiPart {
  text?: string;
  thought?: boolean;
}

interface GeminiCandidate {
  content?: {
    parts?: GeminiPart[];
  };
}

interface GeminiGenerateResponse {
  candidates?: GeminiCandidate[];
  error?: {
    code?: number;
    message?: string;
    status?: string;
  };
}

const DAY_NAMES = [
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
  'Sunday',
] as const;

function jsonResponse(payload: unknown, status = 200): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
    },
  });
}

function sanitizeShortString(value: unknown, maxLen: number): string {
  return typeof value === 'string' ? value.trim().slice(0, maxLen) : '';
}

function normalizeAudioMimeType(raw: string): string | null {
  const cleaned = raw.split(';')[0]?.trim().toLowerCase() ?? '';
  if (!cleaned.startsWith('audio/')) return null;
  const allowed = new Set([
    'audio/webm',
    'audio/mp4',
    'audio/m4a',
    'audio/mpeg',
    'audio/mp3',
    'audio/wav',
    'audio/ogg',
    'audio/aac',
    'audio/flac',
    'audio/x-m4a',
  ]);
  return allowed.has(cleaned) ? cleaned : null;
}

function formatCurrentSheetSummary(sheetRaw: unknown): string {
  const sheet =
    sheetRaw && typeof sheetRaw === 'object' ? (sheetRaw as Record<string, unknown>) : {};
  const employee = sanitizeShortString(sheet.employee, 80) || '(empty)';
  const foreman = sanitizeShortString(sheet.foreman, 80) || '(empty)';
  const weekCommencing = sanitizeShortString(sheet.weekCommencing, 40) || '(empty)';
  const rawDays = Array.isArray(sheet.days) ? sheet.days : [];

  const dayLines = DAY_NAMES.map((dayName, idx) => {
    const r = (rawDays[idx] && typeof rawDays[idx] === 'object'
      ? rawDays[idx]
      : {}) as IncomingDayRow;
    const parts: string[] = [];
    if (sanitizeShortString(r.start, 16) || sanitizeShortString(r.finish, 16)) {
      parts.push(
        `time=${sanitizeShortString(r.start, 16) || '?'}-${sanitizeShortString(r.finish, 16) || '?'}`
      );
    }
    if (sanitizeShortString(r.hours, 16)) parts.push(`hours=${sanitizeShortString(r.hours, 16)}`);
    if (sanitizeShortString(r.lodge, 16)) parts.push(`lodge=${sanitizeShortString(r.lodge, 16)}`);
    if (sanitizeShortString(r.location, 180)) {
      parts.push(`site="${sanitizeShortString(r.location, 180)}"`);
    }
    if (sanitizeShortString(r.amWork, 350)) {
      parts.push(`AM="${sanitizeShortString(r.amWork, 350)}"`);
    }
    if (sanitizeShortString(r.pmWork, 350)) {
      parts.push(`PM="${sanitizeShortString(r.pmWork, 350)}"`);
    }
    return `  ${idx} (${dayName}): ${parts.length ? parts.join(', ') : '(blank)'}`;
  });

  return [
    `Header: employee="${employee}", weekCommencing="${weekCommencing}", foreman="${foreman}"`,
    'Days:',
    ...dayLines,
  ].join('\n');
}

class GeminiHttpError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

async function callGeminiRest(
  apiKey: string,
  model: string,
  body: Record<string, unknown>,
  maxAttempts = 2
): Promise<string> {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;
  let lastError: unknown;

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      const resp = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': apiKey,
        },
        body: JSON.stringify(body),
      });

      const data = (await resp.json().catch(() => ({}))) as GeminiGenerateResponse;
      if (!resp.ok) {
        const msg = data.error?.message || `Gemini API error (${resp.status})`;
        if (attempt < maxAttempts && (resp.status === 429 || resp.status >= 500)) {
          await new Promise((r) => setTimeout(r, 450 * attempt));
          continue;
        }
        throw new GeminiHttpError(resp.status, msg);
      }

      const parts = data.candidates?.[0]?.content?.parts ?? [];
      return parts
        .filter((p) => !p.thought && typeof p.text === 'string')
        .map((p) => p.text as string)
        .join('')
        .trim();
    } catch (err) {
      lastError = err;
      if (err instanceof GeminiHttpError) throw err;
      if (attempt < maxAttempts) {
        await new Promise((r) => setTimeout(r, 450 * attempt));
        continue;
      }
      throw err;
    }
  }

  throw lastError;
}

export const onRequestPost = async (context: CfPagesContext): Promise<Response> => {
  const apiKey = context.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    return jsonResponse(
      {
        error:
          'GEMINI_API_KEY is not configured yet. Add GEMINI_API_KEY in Cloudflare Pages > Settings > Variables and Secrets (or Settings > Secrets), then redeploy.',
      },
      500
    );
  }

  let body: Record<string, unknown> = {};
  try {
    const parsed = await context.request.json();
    if (parsed && typeof parsed === 'object') {
      body = parsed as Record<string, unknown>;
    }
  } catch {
    return jsonResponse({ error: 'Invalid JSON request body.' }, 400);
  }

  let userText = sanitizeShortString(body.text, 2000);
  const audioBase64 = typeof body.audioBase64 === 'string' ? body.audioBase64.trim() : '';
  const rawMime = typeof body.audioMimeType === 'string' ? body.audioMimeType : '';
  const audioMimeType = audioBase64 ? normalizeAudioMimeType(rawMime) : null;

  if (!userText && !audioBase64) {
    return jsonResponse({ error: 'Please record a voice note or type a message.' }, 400);
  }

  if (audioBase64 && (!audioMimeType || audioBase64.length > 10_000_000)) {
    return jsonResponse({ error: 'Invalid or oversized audio recording.' }, 400);
  }

  try {
    let transcript = '';
    if (audioBase64 && audioMimeType) {
      transcript = await callGeminiRest(apiKey, 'gemini-3.5-transcribe', {
        contents: [
          {
            role: 'user',
            parts: [
              {
                inlineData: {
                  mimeType: audioMimeType,
                  data: audioBase64,
                },
              },
              {
                text: 'Transcribe this speech accurately in the exact language spoken (Lithuanian or English, including construction/shopfitting terms, weekdays, times, lodge amounts, and UK retail site names like Spar, Iceland, Cognita). Return only the transcribed words without extra commentary.',
              },
            ],
          },
        ],
      });

      if (!transcript) {
        return jsonResponse(
          { error: 'Could not catch any speech from the recording. Please try speaking again.' },
          422
        );
      }
      userText = userText ? `${userText}\n${transcript}` : transcript;
    }

    const sitePresets = Array.isArray(body.sitePresets)
      ? body.sitePresets
          .filter((x): x is string => typeof x === 'string')
          .map((x) => x.trim().slice(0, 120))
          .filter(Boolean)
          .slice(0, 60)
      : [];

    const workPresets = Array.isArray(body.workPresets)
      ? body.workPresets
          .filter((x): x is string => typeof x === 'string')
          .map((x) => x.trim().slice(0, 220))
          .filter(Boolean)
          .slice(0, 100)
      : [];

    const history: IncomingHistoryItem[] = Array.isArray(body.history)
      ? body.history
          .filter(
            (m): m is IncomingHistoryItem =>
              Boolean(
                m &&
                  typeof m === 'object' &&
                  ((m as IncomingHistoryItem).role === 'user' ||
                    (m as IncomingHistoryItem).role === 'assistant') &&
                  typeof (m as IncomingHistoryItem).text === 'string'
              )
          )
          .slice(-6)
          .map((m) => ({
            role: m.role,
            text: m.text.trim().slice(0, 600),
          }))
      : [];

    const sheetSummary = formatCurrentSheetSummary(body.sheet);
    const historyBlock =
      history.length > 0
        ? `Recent conversation:\n${history
            .map((h) => `${h.role === 'user' ? 'User' : 'Assistant'}: ${h.text}`)
            .join('\n')}\n`
        : '';

    const prompt = [
      sheetSummary,
      sitePresets.length ? `Saved sites: ${sitePresets.join(' | ')}` : '',
      workPresets.length ? `Saved work tasks: ${workPresets.join(' | ')}` : '',
      historyBlock,
      `User message: ${userText}`,
    ]
      .filter(Boolean)
      .join('\n\n');

    const systemInstruction = `You are the GranSheet voice & text assistant for a UK shopfitting/construction worker.
The user speaks or writes in Lithuanian, English, or mixed site slang (e.g., "Icelande", "Spare", "lodge 50", "dariau duris", "sukt gipsą", "lubas", "grindis", "plintusus", "nuo 7 iki 19").

RULES:
1. Map weekdays cleanly: 0=Monday (Pirmadienis), 1=Tuesday (Antradienis), 2=Wednesday (Trečiadienis), 3=Thursday (Ketvirtadienis), 4=Friday (Penktadienis), 5=Saturday (Šeštadienis), 6=Sunday (Sekmadienis).
2. All timesheet box fields (location, amWork, pmWork) MUST be written in crisp, natural UK shopfitting English. Prefer matching exact saved site names (e.g., "Spar", "Iceland", "Cognita") and saved work phrasing where it fits, or write concise English work notes ending with a period (e.g., "Fitted doors and ironmongery.", "Installed ceiling grid and tiles.", "Laid flooring.").
3. If the user names only one job for a day without saying morning vs afternoon (e.g. "ketvirtadienį dariau lubas"):
   - If both AM and PM on that day are currently blank, fill amWork with that task and pmWork with "Continued with the morning’s work." (unless they mentioned two distinct tasks, in which case split them into amWork and pmWork).
   - If amWork is already filled and pmWork is blank, fill pmWork unless they clearly asked to replace morning work.
4. Times: Use HH:MM 24-hour format (e.g., "07:00", "19:00", "16:30"). In UK construction, "nuo 7 iki 7" or "7 to 7" means "07:00" to "19:00"; "iki pusės penkių" or "until 4:30" means "16:30". Do not fabricate start/finish times if the user only mentioned work or site!
5. Lodge: Format as "£50" etc. only if mentioned or implied (e.g. standard week).
6. Standard week: Mon-Thu 07:00-19:00 with £50 lodge, Fri 07:00-16:30 with no lodge.
7. Only return fields the user actually asked to set, change, or clear. If the user is just asking a question (e.g., total hours, what is missing), return dayUpdates: [] and answer clearly in reply.
8. Reply briefly (1-3 sentences) in the SAME language the user used (Lithuanian if user spoke/typed Lithuanian, English if English).`;

    const rawJson = await callGeminiRest(apiKey, 'gemini-4-hydrogen', {
      systemInstruction: {
        parts: [{ text: systemInstruction }],
      },
      contents: [
        {
          role: 'user',
          parts: [{ text: prompt }],
        },
      ],
      generationConfig: {
        thinkingConfig: { thinkingLevel: 'LOW' },
        responseMimeType: 'application/json',
        responseSchema: {
          type: 'OBJECT',
          properties: {
            reply: {
              type: 'STRING',
              description:
                'Short, helpful reply in the same language the user used (Lithuanian or English).',
            },
            headerUpdates: {
              type: 'OBJECT',
              properties: {
                employee: { type: 'STRING' },
                foreman: { type: 'STRING' },
                weekOffset: {
                  type: 'INTEGER',
                  description: '0=this week, -1=last week, -2=2 weeks ago, -3=3 weeks ago.',
                },
              },
            },
            dayUpdates: {
              type: 'ARRAY',
              items: {
                type: 'OBJECT',
                properties: {
                  dayIndex: { type: 'INTEGER' },
                  start: { type: 'STRING' },
                  finish: { type: 'STRING' },
                  lodge: { type: 'STRING' },
                  hours: { type: 'STRING' },
                  location: { type: 'STRING' },
                  amWork: { type: 'STRING' },
                  pmWork: { type: 'STRING' },
                  clearDay: { type: 'BOOLEAN' },
                  clearJobs: { type: 'BOOLEAN' },
                },
                required: ['dayIndex'],
              },
            },
          },
          required: ['reply', 'dayUpdates'],
        },
      },
    });

    const parsed = JSON.parse(rawJson || '{}') as Record<string, unknown>;
    return jsonResponse({
      transcript: transcript || undefined,
      reply: typeof parsed.reply === 'string' ? parsed.reply : 'Done.',
      headerUpdates:
        parsed.headerUpdates && typeof parsed.headerUpdates === 'object'
          ? parsed.headerUpdates
          : undefined,
      dayUpdates: Array.isArray(parsed.dayUpdates) ? parsed.dayUpdates : [],
    });
  } catch (err) {
    if (err instanceof GeminiHttpError) {
      if (err.status === 403 || err.message.includes('API_KEY_INVALID')) {
        return jsonResponse(
          { error: 'Gemini API key error. Please check your GEMINI_API_KEY secret.' },
          400
        );
      }
      if (err.status === 429) {
        return jsonResponse(
          { error: 'Too many requests right now. Please wait a moment and try again.' },
          429
        );
      }
      const safeStatus = err.status >= 400 && err.status < 500 && err.status !== 403 ? err.status : 500;
      return jsonResponse({ error: err.message }, safeStatus);
    }

    return jsonResponse(
      {
        error:
          err instanceof Error ? err.message : 'Assistant request failed. Please try again.',
      },
      500
    );
  }
};
