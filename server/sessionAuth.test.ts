import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildSessionCookieHeader,
  isHttpsRequest,
  resolveSessionFromHeaders,
  signSessionToken,
  type SessionPayload,
} from './sessionAuth';

const SECRET = 'test-secret-0123456789abcdef0123456789abcdef';

test('resolveSessionFromHeaders authenticates Bearer token even when cookies are blocked', () => {
  const payload: SessionPayload = {
    uid: 'otp_gagants2006_gmail_com',
    email: 'gagants2006@gmail.com',
    displayName: 'gagants2006',
    authProvider: 'email_otp',
    exp: 200_000,
  };
  const token = signSessionToken(payload, SECRET);

  const resolved = resolveSessionFromHeaders(
    { authorization: `Bearer ${token}` },
    SECRET,
    100_000
  );
  assert.equal(resolved?.email, 'gagants2006@gmail.com');
  assert.equal(resolved?.uid, 'otp_gagants2006_gmail_com');
});

test('resolveSessionFromHeaders rejects tampered or expired Bearer tokens and falls back to cookie cleanly', () => {
  const payload: SessionPayload = {
    uid: 'otp_user',
    email: 'user@example.com',
    displayName: 'user',
    authProvider: 'email_otp',
    exp: 200_000,
  };
  const validToken = signSessionToken(payload, SECRET);

  assert.equal(
    resolveSessionFromHeaders({ authorization: `Bearer ${validToken}tampered` }, SECRET, 100_000),
    null
  );
  assert.equal(
    resolveSessionFromHeaders({ authorization: `Bearer ${validToken}` }, SECRET, 300_000),
    null
  );

  const fromCookie = resolveSessionFromHeaders(
    { cookie: `solargen_otp_session=${encodeURIComponent(validToken)}` },
    SECRET,
    100_000
  );
  assert.equal(fromCookie?.email, 'user@example.com');
});

test('isHttpsRequest and buildSessionCookieHeader emit iframe-safe Partitioned SameSite=None over HTTPS', () => {
  assert.equal(
    isHttpsRequest({
      secure: false,
      headers: { 'x-forwarded-proto': 'https', host: 'ais-dev-demo.asia-northeast1.run.app' },
    }),
    true
  );
  assert.equal(
    isHttpsRequest({
      secure: false,
      headers: { host: 'localhost:3000' },
    }),
    false
  );

  const httpsCookie = buildSessionCookieHeader('tok.sig', 3600, true);
  assert.match(httpsCookie, /SameSite=None/);
  assert.match(httpsCookie, /Secure/);
  assert.match(httpsCookie, /Partitioned/);

  const localCookie = buildSessionCookieHeader('tok.sig', 3600, false);
  assert.match(localCookie, /SameSite=Lax/);
});
