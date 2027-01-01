import { MongoClient } from 'mongodb';

const client = new MongoClient(process.env.DATABASE_URL || 'mongodb://127.0.0.1:27017');
await client.connect();
const db = client.db('roadwatch');

const cursor = db.collection('defects').find({
  tenant_id: '00000000-0000-4000-8000-000000000001',
  'data.assessment.reasons': { $exists: false },
});

let patched = 0;
for await (const doc of cursor) {
  const a = doc.data.assessment;
  const priority = a.priority ?? 'low';
  const severity = a.severity ?? 'minor';
  const score = a.score ?? 0;
  const type = doc.data.type ?? 'unknown';

  // Build a human-readable reason from what we have
  const reasons = [`${severity} ${type.replace(/_/g, ' ')} detected (priority: ${priority}, score: ${score})`];

  // Build minimal components so the table renders
  const components = [
    { key: 'severity', label: 'Physical severity', value: score, weight: 1.0, contribution: score, assumed: true },
  ];

  await db.collection('defects').updateOne(
    { _id: doc._id },
    {
      $set: {
        'data.assessment.reasons': reasons,
        'data.assessment.components': components,
        'data.assessment.inspectionRequired': false,
        'data.assessment.policyVersion': 'demo-patch-1.0',
      },
    }
  );
  patched++;
}

console.log(`✅ Patched ${patched} DEMO defects`);
await client.close();
