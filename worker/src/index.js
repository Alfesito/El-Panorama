import { Resend } from 'resend';

const EMAIL_MAX_LENGTH = 320;
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function jsonResponse(body, status, headers) {
  return Response.json(body, { status, headers });
}

function allowedOrigins(env) {
  return (env.ALLOWED_ORIGIN ?? '')
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);
}

function corsHeaders(request, env) {
  const origin = request.headers.get('Origin') ?? '';
  const origins = allowedOrigins(env);
  const responseOrigin = origins.includes(origin)
    ? origin
    : (origins[0] ?? '');

  return {
    'Access-Control-Allow-Origin': responseOrigin,
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
    'Vary': 'Origin',
  };
}

function originIsAllowed(request, env) {
  const origin = request.headers.get('Origin');
  // Non-browser clients do not send Origin. Browser origins are checked.
  if (!origin) return true;
  return allowedOrigins(env).includes(origin);
}

function normalizeEmail(value) {
  return typeof value === 'string' ? value.trim().toLowerCase() : '';
}

function isValidEmail(email) {
  return (
    email.length > 0 &&
    email.length <= EMAIL_MAX_LENGTH &&
    EMAIL_PATTERN.test(email)
  );
}

export default {
  async fetch(request, env) {
    const headers = corsHeaders(request, env);
    const url = new URL(request.url);

    if (url.pathname !== '/subscribe') {
      return jsonResponse({ error: 'Not found' }, 404, headers);
    }

    if (!originIsAllowed(request, env)) {
      return jsonResponse({ error: 'Origin not allowed' }, 403, headers);
    }

    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers });
    }

    if (request.method !== 'POST') {
      return jsonResponse({ error: 'Method not allowed' }, 405, headers);
    }

    let payload;
    try {
      payload = await request.json();
    } catch {
      return jsonResponse({ error: 'Invalid JSON' }, 400, headers);
    }

    if (typeof payload !== 'object' || payload === null || Array.isArray(payload)) {
      return jsonResponse({ error: 'Invalid request' }, 400, headers);
    }

    const { email, consent } = payload;
    const normalizedEmail = normalizeEmail(email);

    if (!isValidEmail(normalizedEmail)) {
      return jsonResponse({ error: 'Invalid email' }, 400, headers);
    }

    if (consent !== true) {
      return jsonResponse({ error: 'Consent required' }, 400, headers);
    }

    const apiKey = (env.RESEND_API_KEY ?? '').trim();
    const audienceId = (env.RESEND_AUDIENCE_ID ?? '').trim();

    if (!apiKey || !audienceId) {
      return jsonResponse(
        { error: 'Newsletter service is not configured' },
        500,
        headers,
      );
    }

    try {
      const resend = new Resend(apiKey);
      const { error } = await resend.contacts.create({
        email: normalizedEmail,
        audienceId,
        unsubscribed: false,
      });

      if (error) {
        return jsonResponse({ error: 'Subscription failed' }, 400, headers);
      }

      return jsonResponse({ success: true }, 200, headers);
    } catch {
      return jsonResponse({ error: 'Internal server error' }, 500, headers);
    }
  },
};
