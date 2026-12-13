import { Resend } from 'resend';

const EMAIL_MAX_LENGTH = 320;
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const CONFIRMATION_PURPOSE = 'newsletter_confirmation';
const DEFAULT_CONFIRMATION_TTL_SECONDS = 24 * 60 * 60;
const EMAIL_RATE_LIMITS = [
  { name: 'short', limit: 3, windowSeconds: 15 * 60 },
  { name: 'daily', limit: 5, windowSeconds: 24 * 60 * 60 },
];
const CONFIRMATION_SUCCESS_MESSAGE =
  'Tu suscripción a El Panoramax se ha confirmado correctamente';

function jsonResponse(body, status, headers) {
  return Response.json(body, { status, headers });
}

function htmlResponse(body, status, headers = {}) {
  return new Response(body, {
    status,
    headers: {
      ...headers,
      'Content-Type': 'text/html; charset=utf-8',
      'Cache-Control': 'no-store',
      'Referrer-Policy': 'no-referrer',
      'X-Content-Type-Options': 'nosniff',
      'Content-Security-Policy':
        "default-src 'none'; base-uri 'none'; form-action 'none'",
    },
  });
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

function hasControlChars(value) {
  for (let i = 0; i < value.length; i += 1) {
    const code = value.charCodeAt(i);
    if (code < 32 || code === 127) return true;
  }
  return false;
}

function isValidEmail(email) {
  return (
    email.length > 0 &&
    email.length <= EMAIL_MAX_LENGTH &&
    !hasControlChars(email) &&
    EMAIL_PATTERN.test(email)
  );
}

function trimmedEnv(env, key) {
  const value = env[key];
  return typeof value === 'string' ? value.trim() : '';
}

function missingRequiredConfiguration(env, keys) {
  return keys.filter((key) => !trimmedEnv(env, key));
}

function retryAfterSeconds(resetAt, now = Date.now()) {
  return Math.max(1, Math.ceil((resetAt - now) / 1000));
}

async function hashRateLimitKey(value) {
  const digest = await crypto.subtle.digest(
    'SHA-256',
    new TextEncoder().encode(value),
  );
  return base64UrlEncode(new Uint8Array(digest));
}

async function checkEmailRateLimit(email, env) {
  const store = env.NEWSLETTER_RATE_LIMIT_KV;
  // Keep local development and existing deployments functional until the
  // production KV binding is configured.
  if (!store || typeof store.get !== 'function' || typeof store.put !== 'function') {
    return { allowed: true };
  }

  const emailKey = await hashRateLimitKey(email);
  const now = Date.now();
  const entries = [];
  let retryAfter = 0;

  for (const window of EMAIL_RATE_LIMITS) {
    const key = `newsletter:subscribe:email:${window.name}:${emailKey}`;
    const current = await store.get(key, 'json');
    const resetAt = current && Number.isSafeInteger(current.resetAt)
      ? current.resetAt
      : now + window.windowSeconds * 1000;
    const count = resetAt > now && Number.isSafeInteger(current?.count)
      ? current.count
      : 0;

    entries.push({ key, count, resetAt, window });
    if (count >= window.limit && resetAt > now) {
      retryAfter = Math.max(retryAfter, retryAfterSeconds(resetAt, now));
    }
  }

  if (retryAfter > 0) {
    return { allowed: false, retryAfter };
  }

  for (const entry of entries) {
    await store.put(
      entry.key,
      JSON.stringify({
        count: entry.count + 1,
        resetAt: entry.resetAt,
      }),
      { expirationTtl: Math.max(1, Math.ceil((entry.resetAt - now) / 1000)) },
    );
  }

  return { allowed: true };
}

function tooManyRequestsResponse(headers, retryAfter) {
  return jsonResponse(
    { error: 'Too many requests' },
    429,
    {
      ...headers,
      'Retry-After': String(retryAfter),
    },
  );
}

function confirmationTtlSeconds(env) {
  const rawValue = trimmedEnv(env, 'CONFIRMATION_TTL_SECONDS');
  if (!rawValue) return DEFAULT_CONFIRMATION_TTL_SECONDS;

  const parsed = Number(rawValue);
  if (!Number.isSafeInteger(parsed) || parsed <= 0) {
    return DEFAULT_CONFIRMATION_TTL_SECONDS;
  }

  return parsed;
}

function base64UrlEncode(bytes) {
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);

  return btoa(binary)
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/g, '');
}

function base64UrlEncodeText(value) {
  return base64UrlEncode(new TextEncoder().encode(value));
}

function base64UrlDecode(value) {
  if (typeof value !== 'string' || !/^[A-Za-z0-9_-]+$/.test(value)) {
    throw new Error('Invalid base64url value');
  }

  const base64 = value.replace(/-/g, '+').replace(/_/g, '/');
  const padded = base64.padEnd(Math.ceil(base64.length / 4) * 4, '=');
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);

  for (let index = 0; index < binary.length; index += 1) {
    bytes[index] = binary.charCodeAt(index);
  }

  return bytes;
}

async function hmacKey(secret, usages) {
  return crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(secret.trim()),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    usages,
  );
}

async function createSignedToken(payload, secret) {
  const payloadB64 = base64UrlEncodeText(JSON.stringify(payload));
  const key = await hmacKey(secret, ['sign']);
  const signature = await crypto.subtle.sign(
    'HMAC',
    key,
    new TextEncoder().encode(payloadB64),
  );

  return `${payloadB64}.${base64UrlEncode(new Uint8Array(signature))}`;
}

export async function createConfirmationToken(
  email,
  secret,
  expiresInSeconds = DEFAULT_CONFIRMATION_TTL_SECONDS,
  purpose = CONFIRMATION_PURPOSE,
) {
  const normalizedEmail = normalizeEmail(email);

  if (!isValidEmail(normalizedEmail)) throw new Error('Invalid email');
  if (typeof secret !== 'string' || !secret.trim()) {
    throw new Error('Missing confirmation secret');
  }

  const payload = {
    email: normalizedEmail,
    exp: Math.floor(Date.now() / 1000) + expiresInSeconds,
    purpose,
  };

  return createSignedToken(payload, secret);
}

function invalidToken() {
  return { ok: false, reason: 'invalid' };
}

export async function verifyConfirmationToken(
  token,
  secret,
  nowSeconds = Math.floor(Date.now() / 1000),
) {
  try {
    if (typeof token !== 'string' || !token) return invalidToken();
    if (typeof secret !== 'string' || !secret.trim()) return invalidToken();

    const parts = token.split('.');
    if (parts.length !== 2 || !parts[0] || !parts[1]) return invalidToken();

    const [payloadB64, signatureB64] = parts;
    const key = await hmacKey(secret, ['verify']);
    const signatureIsValid = await crypto.subtle.verify(
      'HMAC',
      key,
      base64UrlDecode(signatureB64),
      new TextEncoder().encode(payloadB64),
    );

    if (!signatureIsValid) return invalidToken();

    const payload = JSON.parse(
      new TextDecoder().decode(base64UrlDecode(payloadB64)),
    );

    if (
      typeof payload !== 'object' ||
      payload === null ||
      Array.isArray(payload)
    ) {
      return invalidToken();
    }

    if (payload.purpose !== CONFIRMATION_PURPOSE) return invalidToken();
    if (!Number.isSafeInteger(payload.exp)) return invalidToken();

    if (typeof payload.email !== 'string') return invalidToken();
    const email = normalizeEmail(payload.email);
    if (payload.email !== email || !isValidEmail(email)) return invalidToken();

    if (payload.exp <= nowSeconds) {
      return { ok: false, reason: 'expired' };
    }

    return { ok: true, email };
  } catch {
    return invalidToken();
  }
}

function escapeHtml(value) {
  const replacements = {
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  };

  return String(value).replace(/[&<>"']/g, (character) => replacements[character]);
}

function renderConfirmationPage({ title, message, success = false }) {
  const safeTitle = escapeHtml(title);
  const safeMessage = escapeHtml(message);
  const resultRole = success ? 'status' : 'alert';

  return `<!doctype html>
<html lang="es">
  <head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <meta name="robots" content="noindex">
    <title>${safeTitle}</title>
  </head>
  <body>
    <main>
      <h1>${safeTitle}</h1>
      <p role="${resultRole}">${safeMessage}</p>
    </main>
  </body>
</html>`;
}

function confirmationSuccess(headers) {
  return htmlResponse(
    renderConfirmationPage({
      title: 'Suscripción confirmada',
      message: CONFIRMATION_SUCCESS_MESSAGE,
      success: true,
    }),
    200,
    headers,
  );
}

function confirmationFailure(message, status, headers) {
  return htmlResponse(
    renderConfirmationPage({
      title: 'No se ha podido confirmar',
      message,
    }),
    status,
    headers,
  );
}

function buildConfirmationUrl(request, env, token) {
  const requestUrl = new URL(request.url);
  const base = trimmedEnv(env, 'PUBLIC_WORKER_URL') || requestUrl.origin;
  const confirmationUrl = new URL('/confirm', base);
  confirmationUrl.searchParams.set('token', token);
  return confirmationUrl.toString();
}

function confirmationEmail(confirmationUrl, expiresInSeconds) {
  const expirationText = `Este enlace caduca en ${expiresInSeconds} segundo${expiresInSeconds === 1 ? '' : 's'}.`;

  const text = [
    'Has solicitado recibir la newsletter diaria de El Panoramax.',
    '',
    'Confirma tu suscripción abriendo este enlace:',
    confirmationUrl,
    '',
    expirationText,
    'Si no has solicitado esta suscripción, puedes ignorar este correo.',
  ].join('\n');

  const html = `
    <p>Has solicitado recibir la newsletter diaria de El Panoramax.</p>
    <p><a href="${escapeHtml(confirmationUrl)}">Confirmar suscripción</a></p>
    <p>${escapeHtml(expirationText)}</p>
    <p>Si no has solicitado esta suscripción, puedes ignorar este correo.</p>
  `;

  return { text, html };
}

async function reactivateContact(resend, email, audienceId) {
  const updated = await resend.contacts.update({
    email,
    audienceId,
    unsubscribed: false,
  });
  return !updated.error;
}

async function ensureContactConfirmed(resend, email, audienceId) {
  const existing = await resend.contacts.get({ email, audienceId });

  if (existing.data) {
    if (!existing.data.unsubscribed) return true;
    return reactivateContact(resend, email, audienceId);
  }

  if (existing.error && existing.error.name !== 'not_found') return false;

  const created = await resend.contacts.create({
    email,
    audienceId,
    unsubscribed: false,
  });

  return !created.error;
}

async function handleSubscribe(request, env, headers) {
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

  // Capa 2: honeypot (bots often fill hidden fields)
  if (typeof payload.website === 'string' && payload.website.trim().length > 0) {
    return jsonResponse({ success: true, status: 'confirmation_required' }, 200, headers);
  }

  // Capa 2: minimum submit time (client-provided timestamp). Silent success if too fast.
  const MIN_SUBMIT_MS = 1500;
  if (payload.formStartedAt !== undefined && payload.formStartedAt !== null && payload.formStartedAt !== '') {
    const startedAt = Number(payload.formStartedAt);
    if (Number.isFinite(startedAt)) {
      const elapsed = Date.now() - startedAt;
      if (elapsed >= 0 && elapsed < MIN_SUBMIT_MS) {
        return jsonResponse({ success: true, status: 'confirmation_required' }, 200, headers);
      }
    }
  }

  const { email, consent } = payload;
  const normalizedEmail = normalizeEmail(email);

  if (!isValidEmail(normalizedEmail)) {
    return jsonResponse({ error: 'Invalid email' }, 400, headers);
  }

  if (consent !== true) {
    return jsonResponse({ error: 'Consent required' }, 400, headers);
  }

  try {
    const rateLimit = await checkEmailRateLimit(normalizedEmail, env);
    if (!rateLimit.allowed) {
      return tooManyRequestsResponse(headers, rateLimit.retryAfter);
    }
  } catch {
    // A KV outage must not expose internal details or break the existing
    // subscription flow. Cloudflare KV remains an anti-abuse layer.
  }

  const requiredConfiguration = [
    'RESEND_API_KEY',
    'RESEND_AUDIENCE_ID',
    'RESEND_FROM_EMAIL',
    'NEWSLETTER_CONFIRMATION_SECRET',
  ];

  if (missingRequiredConfiguration(env, requiredConfiguration).length > 0) {
    return jsonResponse(
      { error: 'Newsletter service is not configured' },
      500,
      headers,
    );
  }

  try {
    const confirmationSecret = trimmedEnv(env, 'NEWSLETTER_CONFIRMATION_SECRET');
    const expiresInSeconds = confirmationTtlSeconds(env);
    const token = await createConfirmationToken(
      normalizedEmail,
      confirmationSecret,
      expiresInSeconds,
    );
    const confirmationUrl = buildConfirmationUrl(request, env, token);
    const emailContent = confirmationEmail(confirmationUrl, expiresInSeconds);

    const resend = new Resend(trimmedEnv(env, 'RESEND_API_KEY'));
    const { error } = await resend.emails.send({
      from: trimmedEnv(env, 'RESEND_FROM_EMAIL'),
      to: normalizedEmail,
      subject: 'Confirma tu suscripción a El Panoramax',
      html: emailContent.html,
      text: emailContent.text,
    });

    if (error) {
      return jsonResponse({ error: 'Confirmation email failed' }, 502, headers);
    }

    return jsonResponse(
      { success: true, status: 'confirmation_required' },
      200,
      headers,
    );
  } catch {
    return jsonResponse({ error: 'Internal server error' }, 500, headers);
  }
}

async function handleConfirm(request, env, headers) {
  if (request.method !== 'GET') {
    return confirmationFailure(
      'Este enlace solo puede abrirse con GET.',
      405,
      headers,
    );
  }

  const confirmationSecret = trimmedEnv(env, 'NEWSLETTER_CONFIRMATION_SECRET');
  if (!confirmationSecret) {
    return confirmationFailure(
      'No se ha podido completar la suscripción. Inténtalo de nuevo más tarde.',
      500,
      headers,
    );
  }

  const token = new URL(request.url).searchParams.get('token') ?? '';
  const verification = await verifyConfirmationToken(token, confirmationSecret);

  if (!verification.ok) {
    if (verification.reason === 'expired') {
      return confirmationFailure(
        'El enlace de confirmación ha caducado. Solicita uno nuevo.',
        410,
        headers,
      );
    }

    return confirmationFailure(
      'El enlace de confirmación no es válido. Solicita uno nuevo.',
      400,
      headers,
    );
  }

  const apiKey = trimmedEnv(env, 'RESEND_API_KEY');
  const audienceId = trimmedEnv(env, 'RESEND_AUDIENCE_ID');
  if (!apiKey || !audienceId) {
    return confirmationFailure(
      'No se ha podido completar la suscripción. Inténtalo de nuevo más tarde.',
      500,
      headers,
    );
  }

  try {
    const resend = new Resend(apiKey);
    const contactConfirmed = await ensureContactConfirmed(
      resend,
      verification.email,
      audienceId,
    );

    if (!contactConfirmed) {
      return confirmationFailure(
        'No se ha podido completar la suscripción. Solicita un enlace nuevo.',
        502,
        headers,
      );
    }

    return confirmationSuccess(headers);
  } catch {
    return confirmationFailure(
      'No se ha podido completar la suscripción. Inténtalo de nuevo.',
      500,
      headers,
    );
  }
}

export default {
  async fetch(request, env) {
    const headers = corsHeaders(request, env);
    const url = new URL(request.url);

    if (url.pathname === '/subscribe') {
      return handleSubscribe(request, env, headers);
    }

    if (url.pathname === '/confirm') {
      return handleConfirm(request, env, headers);
    }

    return jsonResponse({ error: 'Not found' }, 404, headers);
  },
};
