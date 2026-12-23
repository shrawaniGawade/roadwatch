import type { Db } from 'mongodb';

const COLLECTIONS = [
  'schema_migrations',
  'tenants',
  'users',
  'sessions',
  'login_limits',
  'roads',
  'segments',
  'devices',
  'calibrations',
  'surveys',
  'defects',
  'work_orders',
  'work_order_defects',
  'media',
  'evidence',
  'jobs',
  'upload_requests',
  'audit',
  'outbox',
  'notifications',
  'automation_status',
] as const;

async function ensureCollection(db: Db, name: string) {
  try {
    await db.createCollection(name);
  } catch (error: any) {
    if (error?.codeName !== 'NamespaceExists' && error?.code !== 48) throw error;
  }
}

export async function initializeSchema(db: Db): Promise<void> {
  for (const name of COLLECTIONS) {
    await ensureCollection(db, name);
  }

  await db.collection('schema_migrations').createIndex({ name: 1 }, { unique: true });

  await Promise.all([
    db.collection('tenants').createIndex({ id: 1 }, { unique: true }),

    db.collection('users').createIndexes([
      { key: { id: 1 }, unique: true },
      { key: { email: 1 }, unique: true },
      { key: { tenant_id: 1, id: 1 }, unique: true },
      { key: { tenant_id: 1, name: 1 } },
    ]),

    db.collection('sessions').createIndexes([
      { key: { token_hash: 1 }, unique: true },
      { key: { expires_at: 1 } },
      { key: { user_id: 1 } },
    ]),

    db.collection('login_limits').createIndexes([
      { key: { key: 1 }, unique: true },
      { key: { started_at: 1 } },
    ]),

    db.collection('roads').createIndexes([
      { key: { tenant_id: 1, id: 1 }, unique: true },
      { key: { tenant_id: 1, 'data.code': 1 }, unique: true },
    ]),

    db.collection('segments').createIndexes([
      { key: { tenant_id: 1, id: 1 }, unique: true },
      { key: { tenant_id: 1, road_id: 1 } },
    ]),

    db.collection('devices').createIndexes([
      { key: { tenant_id: 1, id: 1 }, unique: true },
      {
        key: { token_hash: 1 },
        unique: true,
        partialFilterExpression: { token_hash: { $type: 'string' } },
      },
    ]),

    db.collection('calibrations').createIndexes([
      { key: { tenant_id: 1, id: 1 }, unique: true },
      { key: { tenant_id: 1, device_id: 1 } },
    ]),

    db.collection('surveys').createIndexes([
      { key: { tenant_id: 1, id: 1 }, unique: true },
      { key: { tenant_id: 1, device_id: 1 } },
    ]),

    db.collection('defects').createIndexes([
      { key: { tenant_id: 1, id: 1 }, unique: true },
      { key: { tenant_id: 1, 'data.status': 1 } },
      { key: { tenant_id: 1, road_id: 1 } },
      { key: { tenant_id: 1, road_id: 1, 'data.type': 1, 'data.status': 1 } },
    ]),

    db.collection('work_orders').createIndexes([
      { key: { tenant_id: 1, id: 1 }, unique: true },
      { key: { 'data.status': 1, 'data.dueAt': 1 } },
    ]),

    db.collection('work_order_defects').createIndexes([
      { key: { tenant_id: 1, work_order_id: 1, defect_id: 1 }, unique: true },
      { key: { tenant_id: 1, defect_id: 1 } },
    ]),

    db.collection('media').createIndexes([
      { key: { tenant_id: 1, id: 1 }, unique: true },
      { key: { tenant_id: 1, survey_id: 1 } },
    ]),

    db.collection('evidence').createIndexes([
      { key: { tenant_id: 1, id: 1 }, unique: true },
      { key: { tenant_id: 1, media_id: 1 } },
      { key: { tenant_id: 1, defect_id: 1 } },
    ]),

    db.collection('jobs').createIndexes([
      { key: { tenant_id: 1, id: 1 }, unique: true },
      { key: { tenant_id: 1, media_id: 1, pipeline_version: 1 }, unique: true },
      { key: { status: 1, available_at: 1, lease_until: 1, created_at: 1 } },
      { key: { tenant_id: 1, survey_id: 1, status: 1 } },
    ]),

    db.collection('upload_requests').createIndex(
      { tenant_id: 1, idempotency_key: 1 },
      { unique: true },
    ),

    db.collection('audit').createIndexes([
      { key: { id: 1 }, unique: true },
      { key: { tenant_id: 1, created_at: -1 } },
    ]),

    db.collection('outbox').createIndexes([
      { key: { id: 1 }, unique: true },
      { key: { published_at: 1, created_at: 1 } },
      { key: { tenant_id: 1, aggregate_id: 1 } },
    ]),

    db.collection('notifications').createIndexes([
      { key: { id: 1 }, unique: true },
      { key: { event_key: 1 }, unique: true },
      {
        key: { source_event_id: 1 },
        unique: true,
        partialFilterExpression: { source_event_id: { $type: 'string' } },
      },
      { key: { tenant_id: 1, created_at: -1 } },
    ]),

    db.collection('automation_status').createIndex({ worker: 1 }, { unique: true }),
  ]);

  await db.collection('schema_migrations').updateOne(
    { name: '001_mongodb_schema' },
    { $setOnInsert: { name: '001_mongodb_schema', applied_at: new Date() } },
    { upsert: true },
  );
}
