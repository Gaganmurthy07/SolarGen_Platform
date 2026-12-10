import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { verifyFirebaseIdTokenWithCerts } from './firebaseTokenVerifier';

function signRs256Jwt(
  header: Record<string, unknown>,
  payload: Record<string, unknown>,
  privateKeyPem: string
): string {
  const h = Buffer.from(JSON.stringify(header), 'utf8').toString('base64url');
  const p = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const signer = crypto.createSign('RSA-SHA256');
  signer.update(`${h}.${p}`);
  signer.end();
  const sig = signer.sign(privateKeyPem).toString('base64url');
  return `${h}.${p}.${sig}`;
}

test('verifyFirebaseIdTokenWithCerts validates valid signed RS256 token and rejects tampered or unverified tokens', () => {
  const { publicKey, privateKey } = crypto.generateKeyPairSync('rsa', {
    modulusLength: 2048,
    publicKeyEncoding: { type: 'spki', format: 'pem' },
    privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
  });

  const now = 1_800_000_000;
  const projectId = 'brilliant-arcana-z4cnq';
  const certsByKid = { 'kid-1': publicKey };

  const validToken = signRs256Jwt(
    { alg: 'RS256', kid: 'kid-1', typ: 'JWT' },
    {
      aud: projectId,
      iss: `https://securetoken.google.com/${projectId}`,
      sub: 'uid_abc_123',
      iat: now - 30,
      exp: now + 3600,
      email: 'Investor.User@gmail.com',
      email_verified: true,
      name: 'Investor User',
    },
    privateKey
  );

  const verified = verifyFirebaseIdTokenWithCerts({
    idToken: validToken,
    certsByKid,
    expectedProjectId: projectId,
    nowSeconds: now,
  });
  assert.deepEqual(verified, {
    uid: 'uid_abc_123',
    email: 'investor.user@gmail.com',
    emailVerified: true,
    name: 'Investor User',
  });

  const unverifiedEmailToken = signRs256Jwt(
    { alg: 'RS256', kid: 'kid-1', typ: 'JWT' },
    {
      aud: projectId,
      iss: `https://securetoken.google.com/${projectId}`,
      sub: 'uid_abc_123',
      iat: now - 30,
      exp: now + 3600,
      email: 'investor@gmail.com',
      email_verified: false,
    },
    privateKey
  );
  assert.equal(
    verifyFirebaseIdTokenWithCerts({
      idToken: unverifiedEmailToken,
      certsByKid,
      expectedProjectId: projectId,
      nowSeconds: now,
    }),
    null
  );

  const expiredToken = signRs256Jwt(
    { alg: 'RS256', kid: 'kid-1', typ: 'JWT' },
    {
      aud: projectId,
      iss: `https://securetoken.google.com/${projectId}`,
      sub: 'uid_abc_123',
      iat: now - 4000,
      exp: now - 10,
      email: 'investor@gmail.com',
      email_verified: true,
    },
    privateKey
  );
  assert.equal(
    verifyFirebaseIdTokenWithCerts({
      idToken: expiredToken,
      certsByKid,
      expectedProjectId: projectId,
      nowSeconds: now,
    }),
    null
  );

  const wrongAudienceToken = signRs256Jwt(
    { alg: 'RS256', kid: 'kid-1', typ: 'JWT' },
    {
      aud: 'other-project',
      iss: 'https://securetoken.google.com/other-project',
      sub: 'uid_abc_123',
      iat: now - 30,
      exp: now + 3600,
      email: 'investor@gmail.com',
      email_verified: true,
    },
    privateKey
  );
  assert.equal(
    verifyFirebaseIdTokenWithCerts({
      idToken: wrongAudienceToken,
      certsByKid,
      expectedProjectId: projectId,
      nowSeconds: now,
    }),
    null
  );
});
