const { test } = require('node:test');
const assert = require('node:assert/strict');
const { hashPassword, checkPassword, digest } = require('../dist/credentials');
const { validateOrigin, requireRole } = require('../dist/security');
const { csvCell } = require('../dist/utils');
const { mediaType } = require('../dist/media.service');
const {
  assessmentFor,
  priorityPolicySchema,
  FindingsService,
} = require('../dist/findings.service');
const { unknownMeasurement } = require('@roadwatch/domain');

test('password hashes have independent salts and reject wrong/corrupt credentials', async () => {
  const one = await hashPassword('a long test password'),
    two = await hashPassword('a long test password');
  assert.notEqual(one, two);
  assert.equal(await checkPassword('a long test password', one), true);
  assert.equal(await checkPassword('different password', one), false);
  assert.equal(await checkPassword('x', 'broken'), false);
  assert.equal(digest('opaque-session').length, 64);
  assert.notEqual(digest('opaque-session'), 'opaque-session');
});
test('cookie-authenticated mutations require a trusted browser origin', () => {
  const request = (origin, method = 'POST', cookie = true) => ({
    method,
    cookies: cookie ? { roadwatch_session: 'test' } : {},
    get: () => origin,
  });
  assert.throws(() => validateOrigin(request('https://attacker.example')), /trusted Origin/);
  assert.throws(() => validateOrigin(request(undefined)), /trusted Origin/);
  assert.doesNotThrow(() => validateOrigin(request('http://localhost:3000')));
  assert.doesNotThrow(() => validateOrigin(request(undefined, 'GET')));
});
test('role grants fail closed for read-only and device identities', () => {
  assert.throws(() => requireRole({ role: 'viewer' }, 'admin', 'reviewer'));
  assert.throws(() => requireRole({ role: 'device' }, 'admin', 'planner'));
  assert.doesNotThrow(() => requireRole({ role: 'reviewer' }, 'admin', 'reviewer'));
});
test('CSV protects spreadsheet formulas even behind control whitespace', () => {
  for (const s of ['=HYPERLINK("x")', '+1+1', '-1+1', '@SUM(A1)', '\t=1', '\u0000=1'])
    assert.match(csvCell(s), /^"'/);
  assert.equal(csvCell('ordinary,"text"'), '"ordinary,""text"""');
  assert.equal(csvCell(null), '""');
});
test('upload classifier rejects forged MIME without recognizable bytes', () => {
  assert.equal(mediaType(Buffer.from('<script>malicious</script>')), null);
  assert.equal(mediaType(Buffer.from([0xff, 0xd8, 0xff, ...Array(9).fill(0)])), 'image/jpeg');
  assert.equal(mediaType(Buffer.from('RIFFxxxxWEBPxxxx')), 'image/webp');
});
test('validated priority defaults change assessment while retaining assumed provenance', () => {
  const base = assessmentFor({ type: 'pothole', depthMm: 70 }, { version: 1 });
  const high = assessmentFor(
    { type: 'pothole', depthMm: 70 },
    {
      version: 2,
      priorityPolicy: {
        defaultTrafficExposure: 100,
        defaultVulnerableContext: 100,
        defaultGrowthScore: 100,
      },
    },
  );
  assert.ok(high.score > base.score);
  assert.equal(high.policyVersion, 'reference-1.0/org-2');
  assert.equal(high.components.find((c) => c.key === 'exposure').assumed, true);
  assert.equal(priorityPolicySchema.safeParse({ arbitraryWeight: 999 }).success, false);
  assert.equal(priorityPolicySchema.safeParse({ defaultTrafficExposure: -1 }).success, false);
});
test('reviewer field estimates preserve unknown depth, derive estimated area, and audit changes', async () => {
  const id = '11111111-1111-4111-8111-111111111111';
  const actor = { id, tenantId: id, role: 'reviewer', email: 'reviewer@example.test' };
  const defect = {
    id,
    version: 1,
    status: 'candidate',
    type: 'pothole',
    length: unknownMeasurement('m'),
    width: unknownMeasurement('m'),
    depth: unknownMeasurement('mm'),
    area: unknownMeasurement('m2'),
  };
  const writes = [];
  const client = {
    collection: (name) => ({
      updateOne: async (filter, update) => {
        writes.push({ op: 'updateOne', name, filter, update });
        return { matchedCount: 1 };
      },
      insertOne: async (doc) => {
        writes.push({ op: 'insertOne', name, doc });
        return { insertedId: doc.id };
      },
    }),
  };
  const service = new FindingsService(
    { tx: async (callback) => callback(client) },
    { get: async () => defect, settings: async () => ({ version: 1 }) },
  );
  const updated = await service.recordMeasurements(actor, id, {
    expectedVersion: 1,
    lengthM: 2,
    widthM: 0.5,
    note: 'Tape estimate at site',
  });
  assert.equal(updated.length.status, 'estimated');
  assert.equal(updated.width.status, 'estimated');
  assert.equal(updated.area.value, 1);
  assert.equal(updated.area.status, 'estimated');
  assert.equal(updated.depth.value, null);
  assert.equal(updated.version, 2);
  assert.ok(writes.some((w) => w.op === 'insertOne' && w.name === 'audit'));
  await assert.rejects(
    service.recordMeasurements(actor, id, {
      expectedVersion: 1,
      depthMm: 20,
      note: 'Measured at site',
    }),
  );
});

test('reviewer can enter area directly, and editing depth alone keeps the existing area', async () => {
  const id = '11111111-1111-4111-8111-111111111111';
  const actor = { id, tenantId: id, role: 'reviewer', email: 'reviewer@example.test' };
  const modelArea = { value: 0.4, unit: 'm2', status: 'estimated', method: 'model_calibrated' };
  const make = () => ({
    id,
    version: 1,
    status: 'candidate',
    type: 'pothole',
    length: unknownMeasurement('m'),
    width: unknownMeasurement('m'),
    depth: unknownMeasurement('mm'),
    area: { ...modelArea },
  });
  const run = (defect, body) => {
    const client = {
      collection: () => ({
        updateOne: async () => ({ matchedCount: 1 }),
        insertOne: async (doc) => ({ insertedId: doc.id }),
      }),
    };
    const service = new FindingsService(
      { tx: async (callback) => callback(client) },
      { get: async () => defect, settings: async () => ({ version: 1 }) },
    );
    return service.recordMeasurements(actor, id, {
      expectedVersion: 1,
      note: 'Tape at site',
      ...body,
    });
  };
  const depthOnly = await run(make(), { depthMm: 30 });
  assert.equal(depthOnly.depth.value, 30);
  assert.equal(depthOnly.area.value, 0.4);
  assert.equal(depthOnly.area.method, 'model_calibrated');
  const explicit = await run(make(), { areaM2: 0.75 });
  assert.equal(explicit.area.value, 0.75);
  assert.equal(explicit.area.status, 'estimated');
  assert.equal(explicit.area.method, 'reviewer_field_estimate');
  const both = await run(make(), { lengthM: 2, widthM: 0.5, areaM2: 0.8 });
  assert.equal(both.area.value, 0.8);
  const lengthOnly = await run(make(), { lengthM: 2 });
  assert.equal(lengthOnly.area.value, 0.4);
  await assert.rejects(run(make(), { areaM2: 0 }));
  await assert.rejects(run(make(), {}));
});
