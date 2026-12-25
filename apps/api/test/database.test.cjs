const { test } = require('node:test');
const assert = require('node:assert/strict');
const {
  resolveMongoConfig,
  isDuplicateKeyError,
  sessionOptions,
} = require('../dist/database');
const { AuthService } = require('../dist/security');
const { hashPassword, digest } = require('../dist/credentials');

test('resolveMongoConfig parses MongoDB URIs and rejects invalid schemes', () => {
  const prevUrl = process.env.DATABASE_URL;
  const prevMongo = process.env.MONGODB_URI;
  const prevDb = process.env.MONGODB_DB;
  try {
    delete process.env.MONGODB_URI;
    delete process.env.MONGODB_DB;
    process.env.DATABASE_URL = 'mongodb://127.0.0.1:27017/roadwatch_custom';
    assert.deepEqual(resolveMongoConfig(), {
      uri: 'mongodb://127.0.0.1:27017/roadwatch_custom',
      dbName: 'roadwatch_custom',
    });

    process.env.MONGODB_URI = 'mongodb+srv://cluster.example.net/roadwatch_atlas?retryWrites=true';
    assert.deepEqual(resolveMongoConfig(), {
      uri: 'mongodb+srv://cluster.example.net/roadwatch_atlas?retryWrites=true',
      dbName: 'roadwatch_atlas',
    });

    // Multi-host seed lists (Atlas standard strings) must keep their database name.
    process.env.MONGODB_URI =
      'mongodb://u:p%40ss@h0.example.net:27017,h1.example.net:27017,h2.example.net:27017/roadwatch_seed?ssl=true&replicaSet=atlas-abc';
    assert.equal(resolveMongoConfig().dbName, 'roadwatch_seed');

    // No path: MONGODB_DB, then the default.
    process.env.MONGODB_URI = 'mongodb+srv://u:p@cluster.example.net/?retryWrites=true';
    assert.equal(resolveMongoConfig().dbName, 'roadwatch');
    process.env.MONGODB_DB = 'roadwatch_named';
    assert.equal(resolveMongoConfig().dbName, 'roadwatch_named');
    delete process.env.MONGODB_DB;

    delete process.env.MONGODB_URI;
    process.env.DATABASE_URL = 'postgresql://roadwatch@127.0.0.1:5432/roadwatch';
    assert.throws(() => resolveMongoConfig(), /valid MongoDB connection URI/);
  } finally {
    if (prevUrl === undefined) delete process.env.DATABASE_URL;
    else process.env.DATABASE_URL = prevUrl;
    if (prevMongo === undefined) delete process.env.MONGODB_URI;
    else process.env.MONGODB_URI = prevMongo;
    if (prevDb === undefined) delete process.env.MONGODB_DB;
    else process.env.MONGODB_DB = prevDb;
  }
});

test('isDuplicateKeyError and sessionOptions handle MongoDB driver error shapes', () => {
  assert.equal(isDuplicateKeyError({ code: 11000 }), true);
  assert.equal(isDuplicateKeyError({ code: '11000' }), true);
  assert.equal(isDuplicateKeyError({ writeErrors: [{ code: 11000 }] }), true);
  assert.equal(isDuplicateKeyError({ code: 121 }), false);
  assert.equal(isDuplicateKeyError(null), false);

  const session = { id: 'mock-session' };
  assert.deepEqual(sessionOptions(undefined), {});
  assert.deepEqual(sessionOptions({}), {});
  assert.deepEqual(sessionOptions({ session }), { session });
});

test('AuthService login and session authentication use MongoDB collections safely', async () => {
  const passwordHash = await hashPassword('a very strong local password');
  const userDoc = {
    id: '00000000-0000-4000-8000-000000000010',
    tenant_id: '00000000-0000-4000-8000-000000000001',
    email: 'admin@roadwatch.local',
    name: 'Admin',
    role: 'admin',
    active: true,
    password_hash: passwordHash,
  };
  const sessions = new Map();
  const deletedLimits = [];
  const fakeDb = {
    collection: (name) => {
      if (name === 'login_limits') {
        return {
          findOneAndUpdate: async () => ({ attempts: 1 }),
          deleteOne: async (filter) => {
            deletedLimits.push(filter.key);
            return { deletedCount: 1 };
          },
        };
      }
      if (name === 'users') {
        return {
          findOne: async (filter) =>
            filter.email === userDoc.email || filter.id === userDoc.id ? userDoc : null,
        };
      }
      if (name === 'sessions') {
        return {
          insertOne: async (doc) => {
            sessions.set(doc.token_hash, doc);
            return { insertedId: doc.token_hash };
          },
          findOne: async (filter) => sessions.get(filter.token_hash) || null,
        };
      }
      throw new Error(`Unexpected collection: ${name}`);
    },
  };

  const auth = new AuthService(fakeDb);
  const res = await auth.login('Admin@roadwatch.local', 'a very strong local password', '127.0.0.1');
  assert.equal(res.user.email, 'admin@roadwatch.local');
  assert.ok(sessions.has(digest(res.token)));
  assert.ok(deletedLimits.includes(`email:${digest('admin@roadwatch.local')}`));

  const principal = await auth.authenticate({
    method: 'GET',
    path: '/v1/auth/me',
    cookies: { roadwatch_session: res.token },
    get: () => undefined,
  });
  assert.equal(principal.id, userDoc.id);
  assert.equal(principal.tenantId, userDoc.tenant_id);
});
