// Demo-request leads from the sales page (/home).
//
// POST /api/lead  { name, agency, email, role?, phone?, crew_size?, message?, utm?, website?, elapsed_ms? }
//
// Stores one row in the Supabase `leads` table (see
// supabase/migrations/002_leads.sql). The table is insert-only for the public
// key: this function can add a lead but nobody can read leads back with it.
// If the table is missing or Supabase is down, this returns 502 and the page
// falls back to a pre-filled email, so a lead is never silently dropped.
//
// Optional env (Vercel → Project → Settings → Environment Variables):
//   SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY — default to the project's public
//   values, the same ones already shipped in public/index.html.

const SB_URL = process.env.SUPABASE_URL || 'https://qxqrvaxewtodsfrwfdyh.supabase.co';
const SB_KEY = process.env.SUPABASE_PUBLISHABLE_KEY || 'sb_publishable_E6VIgQxAVAjbOKD8GTEeww_9yHD4Frb';

const LIMITS = { name: 120, agency: 160, email: 200, role: 60, phone: 40, crew_size: 40, message: 2000 };
const UTM_KEYS = ['utm_source', 'utm_medium', 'utm_campaign', 'utm_content', 'utm_term'];
const EMAIL_RE = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

function clean(v, max) {
  if (typeof v !== 'string') return '';
  return v.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '').trim().slice(0, max);
}

// Returns { ok: true, row } | { ok: false, code, error } | { ok: true, spam: true }
export function validateLead(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return { ok: false, code: 400, error: 'Invalid request.' };
  }
  // Honeypot field is hidden from people; bots fill it. Pretend success.
  if (clean(body.website, 200)) return { ok: true, spam: true };
  // A real person takes more than 2 seconds to fill the form.
  if (typeof body.elapsed_ms === 'number' && body.elapsed_ms < 2000) return { ok: true, spam: true };

  const row = {};
  for (const k of Object.keys(LIMITS)) row[k] = clean(body[k], LIMITS[k]);
  if (!row.name) return { ok: false, code: 400, error: 'Name is required.' };
  if (!row.agency) return { ok: false, code: 400, error: 'Agency is required.' };
  if (!EMAIL_RE.test(row.email)) return { ok: false, code: 400, error: 'A valid email is required.' };

  const utm = {};
  if (body.utm && typeof body.utm === 'object' && !Array.isArray(body.utm)) {
    for (const k of UTM_KEYS) {
      const v = clean(body.utm[k], 120);
      if (v) utm[k] = v;
    }
  }
  for (const k of ['role', 'phone', 'crew_size', 'message']) if (!row[k]) row[k] = null;
  row.utm = utm;
  row.source = 'home';
  return { ok: true, row };
}

function send(res, code, body) {
  res.statusCode = code;
  res.setHeader('content-type', 'application/json');
  res.setHeader('cache-control', 'no-store');
  res.end(JSON.stringify(body));
}

async function readJson(req) {
  if (req.body && typeof req.body === 'object') return req.body;
  if (typeof req.body === 'string') return JSON.parse(req.body);
  const chunks = [];
  let size = 0;
  for await (const c of req) {
    size += c.length;
    if (size > 16 * 1024) throw new Error('too large');
    chunks.push(c);
  }
  return JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}');
}

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    res.setHeader('allow', 'POST');
    return send(res, 405, { error: 'POST only.' });
  }
  let body;
  try {
    body = await readJson(req);
  } catch {
    return send(res, 400, { error: 'Invalid request.' });
  }
  const v = validateLead(body);
  if (!v.ok) return send(res, v.code, { error: v.error });
  if (v.spam) return send(res, 200, { ok: true });

  try {
    const r = await fetch(`${SB_URL}/rest/v1/leads`, {
      method: 'POST',
      headers: {
        apikey: SB_KEY,
        authorization: `Bearer ${SB_KEY}`,
        'content-type': 'application/json',
        prefer: 'return=minimal',
      },
      body: JSON.stringify(v.row),
    });
    if (!r.ok) {
      console.error('lead insert failed', r.status, (await r.text()).slice(0, 300));
      return send(res, 502, { error: 'Could not save your request.' });
    }
  } catch (err) {
    console.error('lead insert error', err && err.message);
    return send(res, 502, { error: 'Could not save your request.' });
  }
  return send(res, 200, { ok: true });
}
