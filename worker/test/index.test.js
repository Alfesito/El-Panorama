import assert from 'node:assert/strict';
import test from 'node:test';
import worker from '../src/index.js';

const ORIGIN = 'https://alfesito.github.io';

const env = {
  ALLOWED_ORIGIN: ORIGIN,
  RESEND_API_KEY: 'test-api-key',
  RESEND_AUDIENCE_ID: 'test-audience-id',
};

function request({ method = 'POST', body = {}, path = '/subscribe', origin = ORIGIN } = {}) {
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

test('disallowed browser origins are rejected', async () => {
  const response = await worker.fetch(
    request({ origin: 'https://example.invalid' }),
    env,
  );
  assert.equal(response.status, 403);
});

test('invalid JSON returns 400', async () => {
  const response = await worker.fetch(request({ body: '{' }), env);
  assert.equal(response.status, 400);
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

test('missing server configuration returns safe 500 without calling Resend', async (t) => {
  mockFetch(t, async () => {
    throw new Error('Resend must not be called');
  });

  const response = await worker.fetch(
    request({ body: { email: 'persona@example.com', consent: true } }),
    { ...env, RESEND_API_KEY: '', RESEND_AUDIENCE_ID: '' },
  );

  assert.equal(response.status, 500);
  assert.deepEqual(await response.json(), { error: 'Newsletter service is not configured' });
});

test('valid consented email creates normalized contact in legacy audience', async (t) => {
  let captured;

  mockFetch(t, async (input, init) => {
    const outgoing = input instanceof Request ? input : new Request(input, init);
    captured = {
      url: outgoing.url,
      method: outgoing.method,
      authorization: outgoing.headers.get('Authorization'),
      contentType: outgoing.headers.get('Content-Type'),
      body: await outgoing.clone().text(),
    };

    return Response.json(
      { object: 'contact', id: 'test-contact-id' },
      { status: 200 },
    );
  });

  const response = await worker.fetch(
    request({
      body: {
        email: '  Persona@Example.COM  ',
        consent: true,
        source: 'home',
      },
    }),
    env,
  );

  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { success: true });
  assert.equal(response.headers.get('Access-Control-Allow-Origin'), ORIGIN);

  assert.ok(captured, 'Resend was called');
  assert.equal(captured.method, 'POST');
  assert.equal(captured.url, 'https://api.resend.com/audiences/test-audience-id/contacts');
  assert.equal(captured.authorization, 'Bearer test-api-key');
  assert.match(captured.contentType ?? '', /application\/json/);
  assert.deepEqual(JSON.parse(captured.body), {
    unsubscribed: false,
    email: 'persona@example.com',
  });
});

test('Resend error response returns safe failure without leaking details', async (t) => {
  mockFetch(t, async () =>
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

  assert.equal(response.status, 400);
  assert.deepEqual(JSON.parse(responseBody), { error: 'Subscription failed' });
  assert.doesNotMatch(responseBody, /Sensitive provider detail|invalid_api_key|test-api-key/);
});

test('Resend network error returns safe failure without leaking details', async (t) => {
  mockFetch(t, async () => {
    throw new Error('Sensitive network detail');
  });

  const response = await worker.fetch(
    request({ body: { email: 'persona@example.com', consent: true } }),
    env,
  );
  const responseBody = await response.text();

  assert.equal(response.status, 400);
  assert.deepEqual(JSON.parse(responseBody), { error: 'Subscription failed' });
  assert.doesNotMatch(responseBody, /Sensitive network detail/);
});

test('non-POST methods on /subscribe return 405', async () => {
  const response = await worker.fetch(request({ method: 'GET' }), env);
  assert.equal(response.status, 405);
});
