import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import test from 'node:test';
import worker, {
  createConfirmationToken,
  verifyConfirmationToken,
} from '../src/index.js';

const ORIGIN = 'https://alfesito.github.io';
const CONFIRMATION_SECRET = 'test-confirmation-secret';
const CONFIRMATION_PURPOSE = 'newsletter_confirmation';
const SUCCESS_MESSAGE =
  'Tu suscripción a El Panoramax se ha confirmado correctamente';

const env = {
  ALLOWED_ORIGIN: ORIGIN,
  RESEND_API_KEY: 'test-api-key',
  RESEND_AUDIENCE_ID: 'test-audience-id',
  RESEND_FROM_EMAIL: 'newsletter@example.com',
  NEWSLETTER_CONFIRMATION_SECRET: CONFIRMATION_SECRET,
};

function request({
  method = 'POST',
  body = {},
  path = '/subscribe',
  origin = ORIGIN,
} = {}) {
  const headers = { Origin: origin };
  const init = { method, headers };

  if (method !== 'GET' && method !== 'HEAD' && method !== 'OPTIONS') {
    headers['Content-Type'] = 'application/json';
    init.body = typeof body === 'string' ? body : JSON.stringify(body);
  }

  return new Request(`https://newsletter.example.com${path}`, {
    ...init,
    headers,
  });
}

function mockFetch(t, implementation) {
  const originalFetch = globalThis.fetch;
  t.after(() => {
    globalThis.fetch = originalFetch;
  });
  globalThis.fetch = implementation;
}

async function captureRequests(t, implementation) {
  const captured = [];
  mockFetch(t, async (input, init) => {
    const outgoing = input instanceof Request ? input : new Request(input, init);
    captured.push({
      url: outgoing.url,
      method: outgoing.method,
      authorization: outgoing.headers.get('Authorization'),
      contentType: outgoing.headers.get('Content-Type'),
      body: outgoing.method === 'GET' ? '' : await outgoing.clone().text(),
    });
    return implementation(outgoing, captured);
  });
  return captured;
}

function notFound() {
  return Response.json(
    { name: 'not_found', message: 'Contact not found', statusCode: 404 },
    { status: 404 },
  );
}

function createdContact() {
  return Response.json(
    { object: 'contact', id: 'test-contact-id' },
    { status: 200 },
  );
}

function fakeKv() {
  const values = new Map();
  return {
    async get(key, type) {
      const value = values.get(key);
      if (value === undefined) return null;
      return type === 'json' ? JSON.parse(value) : value;
    },
    async put(key, value) {
      values.set(key, value);
    },
  };
}

async function submitAndCaptureConfirmation(t, body = {}) {
  const captured = await captureRequests(t, async () =>
    Response.json({ id: 'test-email-id' }, { status: 200 }),
  );

  const response = await worker.fetch(
    request({
      body: {
        email: '  Persona@Example.COM  ',
        consent: true,
        source: 'home',
        ...body,
      },
    }),
    env,
  );

  const responseBody = await response.text();
  assert.equal(response.status, 200, responseBody);
  const emailRequest = captured.find(
    (outgoing) => new URL(outgoing.url).pathname === '/emails',
  );
  assert.ok(emailRequest, 'Resend email was called');

  const email = JSON.parse(emailRequest.body);
  const confirmationLink = email.text.match(/https:\/\/\S+/)?.[0];
  assert.ok(confirmationLink, 'Confirmation link was included');

  return {
    captured,
    email,
    confirmationUrl: new URL(confirmationLink),
    response,
    responseBody,
  };
}

test('OPTIONS /subscribe returns CORS preflight headers for an allowed origin', async () => {
  const response = await worker.fetch(request({ method: 'OPTIONS' }), env);

  assert.equal(response.status, 204);
  assert.equal(response.headers.get('Access-Control-Allow-Origin'), ORIGIN);
  assert.equal(response.headers.get('Access-Control-Allow-Methods'), 'POST, OPTIONS');
  assert.equal(response.headers.get('Access-Control-Allow-Headers'), 'Content-Type');
});

test('unknown routes return 404', async () => {
  const response = await worker.fetch(request({ path: '/' }), env);
  assert.equal(response.status, 404);
});

test('disallowed browser origins are rejected on /subscribe', async (t) => {
  mockFetch(t, async () => {
    throw new Error('Resend must not be called');
  });

  const response = await worker.fetch(
    request({
      body: { email: 'persona@example.com', consent: true },
      origin: 'https://example.invalid',
    }),
    env,
  );
  assert.equal(response.status, 403);
});

test('invalid JSON returns 400', async () => {
  const response = await worker.fetch(request({ body: '{' }), env);
  assert.equal(response.status, 400);
});

test('non-object JSON returns 400', async () => {
  for (const body of [null, [], 'value', 1]) {
    const response = await worker.fetch(request({ body: JSON.stringify(body) }), env);
    assert.equal(response.status, 400);
  }
});

test('invalid email returns 400 without calling Resend', async (t) => {
  mockFetch(t, async () => {
    throw new Error('Resend must not be called');
  });

  for (const email of ['', 'invalid', 'persona@example', 'a b@example.com', null]) {
    const response = await worker.fetch(
      request({ body: { email, consent: true } }),
      env,
    );
    assert.equal(response.status, 400, String(email));
  }
});

test('missing or false consent returns 400 without calling Resend', async (t) => {
  mockFetch(t, async () => {
    throw new Error('Resend must not be called');
  });

  for (const consent of [undefined, false, 'true', 1, null]) {
    const response = await worker.fetch(
      request({ body: { email: 'persona@example.com', consent } }),
      env,
    );
    assert.equal(response.status, 400, String(consent));
  }
});

test('email rate limit returns 429 after three requests in fifteen minutes', async (t) => {
  let resendCalls = 0;
  mockFetch(t, async () => {
    resendCalls += 1;
    return Response.json({ id: `test-email-${resendCalls}` }, { status: 200 });
  });

  const rateLimitedEnv = {
    ...env,
    NEWSLETTER_RATE_LIMIT_KV: fakeKv(),
  };

  for (let attempt = 0; attempt < 3; attempt += 1) {
    const response = await worker.fetch(
      request({
        body: { email: 'persona@example.com', consent: true },
      }),
      rateLimitedEnv,
    );
    assert.equal(response.status, 200);
  }

  const response = await worker.fetch(
    request({
      body: { email: 'persona@example.com', consent: true },
    }),
    rateLimitedEnv,
  );

  assert.equal(response.status, 429);
  assert.equal(response.headers.get('Retry-After') !== null, true);
  assert.deepEqual(await response.json(), { error: 'Too many requests' });
  assert.equal(resendCalls, 3);
});

test('missing server configuration returns safe 500 without calling Resend', async (t) => {
  mockFetch(t, async () => {
    throw new Error('Resend must not be called');
  });

  const response = await worker.fetch(
    request({ body: { email: 'persona@example.com', consent: true } }),
    {
      ...env,
      RESEND_API_KEY: '',
      RESEND_AUDIENCE_ID: '',
      RESEND_FROM_EMAIL: '',
      NEWSLETTER_CONFIRMATION_SECRET: '',
    },
  );

  assert.equal(response.status, 500);
  assert.deepEqual(await response.json(), {
    error: 'Newsletter service is not configured',
  });
});

test('non-POST methods on /subscribe return 405', async () => {
  const response = await worker.fetch(request({ method: 'GET' }), env);
  assert.equal(response.status, 405);
});

test('POST /subscribe sends a confirmation email but does not create a contact', async (t) => {
  const { captured, email, confirmationUrl } = await submitAndCaptureConfirmation(t);

  assert.equal(email.from, env.RESEND_FROM_EMAIL);
  assert.equal(email.to, 'persona@example.com');
  assert.equal(email.subject, 'Confirma tu suscripción a El Panoramax');
  assert.ok(email.html.includes('Confirmar suscripción'));
  assert.ok(email.text.includes('Confirmar') || email.text.includes('Confirma'));

  assert.equal(confirmationUrl.origin, 'https://newsletter.example.com');
  assert.equal(confirmationUrl.pathname, '/confirm');
  const token = confirmationUrl.searchParams.get('token');
  assert.ok(token);

  assert.equal(
    captured.some((outgoing) => outgoing.url.includes('/audiences/')),
    false,
    'No audience contact was created or queried before confirmation',
  );

  const verification = await verifyConfirmationToken(token, CONFIRMATION_SECRET);
  assert.deepEqual(verification, { ok: true, email: 'persona@example.com' });
});

test('POST /subscribe reports confirmation_required instead of a completed subscription', async (t) => {
  const { responseBody } = await submitAndCaptureConfirmation(t);
  assert.deepEqual(JSON.parse(responseBody), {
    success: true,
    status: 'confirmation_required',
  });
});

test('createConfirmationToken creates an independently verifiable HMAC-SHA256 token', async () => {
  const token = await createConfirmationToken(
    'Persona@Example.COM',
    CONFIRMATION_SECRET,
    3600,
  );
  const [payloadB64, signatureB64] = token.split('.');
  const payload = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8'));

  assert.deepEqual(Object.keys(payload).sort(), ['email', 'exp', 'purpose']);
  assert.equal(payload.email, 'persona@example.com');
  assert.equal(payload.purpose, CONFIRMATION_PURPOSE);
  assert.ok(Number.isSafeInteger(payload.exp));
  assert.ok(payload.exp > Math.floor(Date.now() / 1000));
  assert.ok(payload.exp <= Math.floor(Date.now() / 1000) + 3600);

  const expectedSignature = createHmac('sha256', CONFIRMATION_SECRET)
    .update(payloadB64)
    .digest('base64url');
  assert.equal(signatureB64, expectedSignature);
});

test('token verification rejects a bad signature', async () => {
  const token = await createConfirmationToken(
    'persona@example.com',
    CONFIRMATION_SECRET,
    3600,
  );
  const [payloadB64, signatureB64] = token.split('.');
  const replacement = signatureB64[0] === 'A' ? 'B' : 'A';
  const tamperedToken = `${payloadB64}.${replacement}${signatureB64.slice(1)}`;

  assert.equal((await verifyConfirmationToken(tamperedToken, CONFIRMATION_SECRET)).ok, false);
  assert.equal((await verifyConfirmationToken(token, 'wrong-secret')).ok, false);
});

test('token verification rejects a tampered payload', async () => {
  const token = await createConfirmationToken(
    'persona@example.com',
    CONFIRMATION_SECRET,
    3600,
  );
  const [payloadB64, signatureB64] = token.split('.');
  const replacement = payloadB64[0] === 'A' ? 'B' : 'A';
  const tamperedToken = `${replacement}${payloadB64.slice(1)}.${signatureB64}`;

  assert.equal((await verifyConfirmationToken(tamperedToken, CONFIRMATION_SECRET)).ok, false);
});

test('token verification rejects incorrect purpose even with a valid HMAC signature', async () => {
  const token = await createConfirmationToken(
    'persona@example.com',
    CONFIRMATION_SECRET,
    3600,
    'newsletter_unsubscribe',
  );

  assert.deepEqual(await verifyConfirmationToken(token, CONFIRMATION_SECRET), {
    ok: false,
    reason: 'invalid',
  });
});

test('token verification rejects expired tokens', async () => {
  const token = await createConfirmationToken(
    'persona@example.com',
    CONFIRMATION_SECRET,
    -1,
  );

  assert.deepEqual(await verifyConfirmationToken(token, CONFIRMATION_SECRET), {
    ok: false,
    reason: 'expired',
  });
});

test('token verification rejects malformed tokens', async () => {
  for (const token of ['', 'invalid', 'a.b', 'a.b.c', 'a.*', 'a.', '.a', `${'a'}.${'b'}`]) {
    assert.equal((await verifyConfirmationToken(token, CONFIRMATION_SECRET)).ok, false, token);
  }
});

test('GET /confirm with invalid signature returns safe failure without calling Resend', async (t) => {
  mockFetch(t, async () => {
    throw new Error('Resend must not be called');
  });

  const response = await worker.fetch(
    request({ method: 'GET', path: '/confirm?token=invalid' }),
    env,
  );
  const body = await response.text();

  assert.equal(response.status, 400);
  assert.equal(response.headers.get('Cache-Control'), 'no-store');
  assert.equal(response.headers.get('Referrer-Policy'), 'no-referrer');
  assert.doesNotMatch(body, /Sensitive provider detail|test-api-key|invalid-token-value/);
  assert.equal(body.includes(SUCCESS_MESSAGE), false);
});

test('GET /confirm with incorrect purpose returns safe failure without calling Resend', async (t) => {
  mockFetch(t, async () => {
    throw new Error('Resend must not be called');
  });

  const token = await createConfirmationToken(
    'persona@example.com',
    CONFIRMATION_SECRET,
    3600,
    'other_purpose',
  );
  const response = await worker.fetch(
    request({ method: 'GET', path: `/confirm?token=${encodeURIComponent(token)}` }),
    env,
  );

  assert.equal(response.status, 400);
  assert.equal((await response.text()).includes(SUCCESS_MESSAGE), false);
});

test('GET /confirm with expired token returns safe failure without calling Resend', async (t) => {
  mockFetch(t, async () => {
    throw new Error('Resend must not be called');
  });

  const token = await createConfirmationToken(
    'persona@example.com',
    CONFIRMATION_SECRET,
    -1,
  );
  const response = await worker.fetch(
    request({ method: 'GET', path: `/confirm?token=${encodeURIComponent(token)}` }),
    env,
  );

  assert.equal(response.status, 410);
  assert.equal((await response.text()).includes(SUCCESS_MESSAGE), false);
});

test('valid consented confirmation creates normalized contact in legacy audience', async (t) => {
  const token = await createConfirmationToken(
    '  Persona@Example.COM  ',
    CONFIRMATION_SECRET,
    3600,
  );
  // `createConfirmationToken` normalizes email; use its verified output rather than raw input.
  const verified = await verifyConfirmationToken(token, CONFIRMATION_SECRET);
  assert.ok(verified.ok);

  const captured = await captureRequests(t, async (outgoing) => {
    if (outgoing.method === 'GET') return notFound();
    if (outgoing.method === 'POST') return createdContact();
    throw new Error(`Unexpected Resend request: ${outgoing.method}`);
  });

  const response = await worker.fetch(
    request({
      method: 'GET',
      path: `/confirm?token=${encodeURIComponent(token)}`,
    }),
    env,
  );
  const body = await response.text();

  assert.equal(response.status, 200, body);
  assert.ok(body.includes(SUCCESS_MESSAGE));
  assert.equal(response.headers.get('Content-Type'), 'text/html; charset=utf-8');
  assert.equal(response.headers.get('Cache-Control'), 'no-store');
  assert.equal(response.headers.get('Referrer-Policy'), 'no-referrer');
  assert.equal(response.headers.get('Access-Control-Allow-Origin'), ORIGIN);

  const contactCreate = captured.find((outgoing) => outgoing.method === 'POST');
  assert.ok(contactCreate, 'Contact was created');
  assert.equal(
    contactCreate.url,
    'https://api.resend.com/audiences/test-audience-id/contacts',
  );
  assert.equal(contactCreate.authorization, 'Bearer test-api-key');
  assert.match(contactCreate.contentType ?? '', /application\/json/);
  assert.deepEqual(JSON.parse(contactCreate.body), {
    unsubscribed: false,
    email: 'persona@example.com',
  });
  assert.equal(
    captured.some((outgoing) => new URL(outgoing.url).pathname === '/emails'),
    false,
  );
});

test('repeated valid confirmation is idempotent when contact already exists', async (t) => {
  const token = await createConfirmationToken(
    'persona@example.com',
    CONFIRMATION_SECRET,
    3600,
  );
  const captured = await captureRequests(t, async (outgoing) => {
    if (outgoing.method !== 'GET') throw new Error('Contact must not be changed');
    return Response.json({
      object: 'contact',
      id: 'test-contact-id',
      email: 'persona@example.com',
      created_at: new Date().toISOString(),
      first_name: null,
      last_name: null,
      unsubscribed: false,
      properties: {},
    });
  });

  const response = await worker.fetch(
    request({ method: 'GET', path: `/confirm?token=${encodeURIComponent(token)}` }),
    env,
  );

  assert.equal(response.status, 200);
  assert.ok((await response.text()).includes(SUCCESS_MESSAGE));
  assert.equal(captured.filter((outgoing) => outgoing.method !== 'GET').length, 0);
});

test('valid confirmation reactivates an existing unsubscribed contact', async (t) => {
  const token = await createConfirmationToken(
    'persona@example.com',
    CONFIRMATION_SECRET,
    3600,
  );
  const captured = await captureRequests(t, async (outgoing) => {
    if (outgoing.method === 'GET') {
      return Response.json({
        object: 'contact',
        id: 'test-contact-id',
        email: 'persona@example.com',
        created_at: new Date().toISOString(),
        first_name: null,
        last_name: null,
        unsubscribed: true,
        properties: {},
      });
    }
    if (outgoing.method === 'PATCH') {
      return Response.json({ object: 'contact', id: 'test-contact-id' });
    }
    throw new Error(`Unexpected Resend request: ${outgoing.method}`);
  });

  const response = await worker.fetch(
    request({ method: 'GET', path: `/confirm?token=${encodeURIComponent(token)}` }),
    env,
    );

  assert.equal(response.status, 200);
  const update = captured.find((outgoing) => outgoing.method === 'PATCH');
  assert.ok(update, 'Contact was reactivated');
  assert.deepEqual(JSON.parse(update.body), { unsubscribed: false });
});

test('Resend confirmation email error returns safe failure without leaking details or creating contact', async (t) => {
  const captured = await captureRequests(t, async () =>
    Response.json(
      { message: 'Sensitive provider detail', name: 'invalid_api_key' },
      { status: 401 },
    ),
  );

  const response = await worker.fetch(
    request({ body: { email: 'persona@example.com', consent: true } }),
    env,
  );
  const responseBody = await response.text();

  assert.equal(response.status, 502);
  assert.deepEqual(JSON.parse(responseBody), { error: 'Confirmation email failed' });
  assert.doesNotMatch(responseBody, /Sensitive provider detail|invalid_api_key|test-api-key/);
  assert.equal(captured.some((outgoing) => outgoing.url.includes('/audiences/')), false);
});

test('Resend network error sending confirmation returns safe failure', async (t) => {
  mockFetch(t, async () => {
    throw new Error('Sensitive network detail');
  });

  const response = await worker.fetch(
    request({ body: { email: 'persona@example.com', consent: true } }),
    env,
  );
  const responseBody = await response.text();

  assert.equal(response.status, 502);
  assert.deepEqual(JSON.parse(responseBody), { error: 'Confirmation email failed' });
  assert.doesNotMatch(responseBody, /Sensitive network detail/);
});

test('Resend contact error returns safe confirmation failure without leaking details', async (t) => {
  const token = await createConfirmationToken(
    'persona@example.com',
    CONFIRMATION_SECRET,
    3600,
  );
  mockFetch(t, async (outgoing) => {
    if (outgoing.method === 'GET') return notFound();
    return Response.json(
      { message: 'Sensitive provider detail', name: 'invalid_api_key' },
      { status: 401 },
    );
  });

  const response = await worker.fetch(
    request({ method: 'GET', path: `/confirm?token=${encodeURIComponent(token)}` }),
    env,
  );
  const responseBody = await response.text();

  assert.equal(response.status, 502);
  assert.doesNotMatch(responseBody, /Sensitive provider detail|invalid_api_key|test-api-key/);
  assert.equal(responseBody.includes(SUCCESS_MESSAGE), false);
});

test('Resend network error creating contact returns safe confirmation failure', async (t) => {
  const token = await createConfirmationToken(
    'persona@example.com',
    CONFIRMATION_SECRET,
    3600,
  );
  mockFetch(t, async (outgoing) => {
    if (outgoing.method === 'GET') return notFound();
    throw new Error('Sensitive network detail');
  });

  const response = await worker.fetch(
    request({ method: 'GET', path: `/confirm?token=${encodeURIComponent(token)}` }),
    env,
  );
  const responseBody = await response.text();

  assert.equal(response.status, 502);
  assert.doesNotMatch(responseBody, /Sensitive network detail/);
  assert.equal(responseBody.includes(SUCCESS_MESSAGE), false);
});

test('GET /confirm requires secret server configuration', async (t) => {
  mockFetch(t, async () => {
    throw new Error('Resend must not be called');
  });

  const response = await worker.fetch(
    request({ method: 'GET', path: '/confirm?token=invalid' }),
    { ...env, NEWSLETTER_CONFIRMATION_SECRET: '' },
  );

  assert.equal(response.status, 500);
  assert.equal((await response.text()).includes(SUCCESS_MESSAGE), false);
});

test('non-GET methods on /confirm return 405', async () => {
  const response = await worker.fetch(request({ method: 'POST', path: '/confirm' }), env);
  assert.equal(response.status, 405);
});
