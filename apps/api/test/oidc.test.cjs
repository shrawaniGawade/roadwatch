const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const { generateKeyPair, SignJWT, exportJWK } = require('jose');
const { OidcService, mapRole, discover, loadOidcConfig } = require('../dist/oidc');

// This exercises the real cryptographic verification path (signature, issuer,
// audience, nonce) against a live local HTTP server acting as a minimal OpenID
// provider, using a real generated key pair — not a mocked fetch call. It does
// not prove compatibility with any specific real-world identity provider
// (Okta, Auth0, Keycloak, Azure AD, etc.); only that this code correctly
// implements the OpenID Connect discovery + JWKS + ID-token verification
// contract those providers are all expected to follow.

let server, baseUrl, keyPair, jwk;

before(async () => {
  keyPair = await generateKeyPair('ES256');
  jwk = await exportJWK(keyPair.publicKey);
  jwk.kid = 'test-key-1';
  jwk.alg = 'ES256';
  jwk.use = 'sig';
  server = http.createServer((req, res) => {
    if (req.url === '/.well-known/openid-configuration') {
      res.setHeader('content-type', 'application/json');
      res.end(
        JSON.stringify({
          authorization_endpoint: `${baseUrl}/authorize`,
          token_endpoint: `${baseUrl}/token`,
          jwks_uri: `${baseUrl}/jwks`,
          end_session_endpoint: `${baseUrl}/logout`,
        }),
      );
      return;
    }
    if (req.url === '/jwks') {
      res.setHeader('content-type', 'application/json');
      res.end(JSON.stringify({ keys: [jwk] }));
      return;
    }
    res.statusCode = 404;
    res.end('not found');
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  baseUrl = `http://127.0.0.1:${server.address().port}`;
});
after(() => new Promise((resolve) => server.close(resolve)));

async function signIdToken(overrides = {}) {
  return new SignJWT({
    email: 'operator@example.test',
    name: 'Test Operator',
    roles: ['road-authority-reviewer'],
    nonce: 'test-nonce',
    ...overrides,
  })
    .setProtectedHeader({ alg: 'ES256', kid: 'test-key-1' })
    .setIssuedAt()
    .setIssuer(baseUrl)
    .setAudience('test-client-id')
    .setExpirationTime('5m')
    .sign(keyPair.privateKey);
}

test('loadOidcConfig is disabled by default and fails closed on a misconfigured default role', () => {
  const prior = { ...process.env };
  delete process.env.OIDC_ENABLED;
  assert.equal(loadOidcConfig(), null);
  process.env.OIDC_ENABLED = 'true';
  process.env.OIDC_ISSUER_URL = 'https://idp.example';
  process.env.OIDC_CLIENT_ID = 'c';
  process.env.OIDC_CLIENT_SECRET = 's';
  process.env.OIDC_REDIRECT_URI = 'https://app.example/callback';
  process.env.OIDC_TENANT_ID = 't1';
  process.env.OIDC_DEFAULT_ROLE = 'admin';
  assert.throws(() => loadOidcConfig(), /must never be "admin"/);
  process.env.OIDC_DEFAULT_ROLE = 'viewer';
  assert.doesNotThrow(() => loadOidcConfig());
  process.env = prior;
});

test('mapRole picks the highest-privilege mapped role and never invents admin', () => {
  const config = {
    roleMap: { 'road-authority-reviewer': 'reviewer', 'road-authority-planner': 'planner' },
    defaultRole: 'viewer',
  };
  assert.equal(mapRole(['road-authority-reviewer'], config), 'reviewer');
  assert.equal(
    mapRole(['road-authority-reviewer', 'road-authority-planner'], config),
    'planner',
  );
  assert.equal(mapRole(['unmapped-role'], config), 'viewer');
  assert.equal(mapRole(undefined, config), 'viewer');
  assert.equal(mapRole(['admin'], config), 'viewer'); // "admin" with no matching map entry does not become admin.
});

test('discover() fetches and caches the real discovery document from a live server', async () => {
  const doc = await discover(baseUrl);
  assert.equal(doc.token_endpoint, `${baseUrl}/token`);
  assert.equal(doc.jwks_uri, `${baseUrl}/jwks`);
  assert.equal(doc.end_session_endpoint, `${baseUrl}/logout`);
});

test('verifyIdToken accepts a correctly signed token from the real JWKS endpoint', async () => {
  const service = new OidcService({ collection: () => ({}) });
  const config = { issuerUrl: baseUrl, clientId: 'test-client-id' };
  const token = await signIdToken();
  const claims = await service.verifyIdToken(config, token, 'test-nonce');
  assert.equal(claims.email, 'operator@example.test');
  assert.deepEqual(claims.roles, ['road-authority-reviewer']);
});

test('verifyIdToken rejects a token with the wrong audience', async () => {
  const service = new OidcService({ collection: () => ({}) });
  const config = { issuerUrl: baseUrl, clientId: 'a-different-client-id' };
  const token = await signIdToken();
  await assert.rejects(() => service.verifyIdToken(config, token, 'test-nonce'));
});

test('verifyIdToken rejects a token signed with an unrelated key (forged signature)', async () => {
  const service = new OidcService({ collection: () => ({}) });
  const config = { issuerUrl: baseUrl, clientId: 'test-client-id' };
  const otherKeyPair = await generateKeyPair('ES256');
  const forged = await new SignJWT({ email: 'attacker@example.test', nonce: 'test-nonce' })
    .setProtectedHeader({ alg: 'ES256', kid: 'test-key-1' })
    .setIssuedAt()
    .setIssuer(baseUrl)
    .setAudience('test-client-id')
    .setExpirationTime('5m')
    .sign(otherKeyPair.privateKey);
  await assert.rejects(() => service.verifyIdToken(config, forged, 'test-nonce'));
});

test('verifyIdToken rejects a nonce that does not match the original login attempt', async () => {
  const service = new OidcService({ collection: () => ({}) });
  const config = { issuerUrl: baseUrl, clientId: 'test-client-id' };
  const token = await signIdToken();
  await assert.rejects(() => service.verifyIdToken(config, token, 'a-different-nonce'));
});

test('verifyIdToken rejects an expired token', async () => {
  const service = new OidcService({ collection: () => ({}) });
  const config = { issuerUrl: baseUrl, clientId: 'test-client-id' };
  const expired = await new SignJWT({ email: 'operator@example.test', nonce: 'test-nonce' })
    .setProtectedHeader({ alg: 'ES256', kid: 'test-key-1' })
    .setIssuedAt()
    .setIssuer(baseUrl)
    .setAudience('test-client-id')
    .setExpirationTime('-1s')
    .sign(keyPair.privateKey);
  await assert.rejects(() => service.verifyIdToken(config, expired, 'test-nonce'));
});
