import { MongoClient } from 'mongodb';
import { randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { setTimeout as delay } from 'node:timers/promises';

export function overdueEvent(order, tenantId, now = Date.now()) {
  const due = Date.parse(order.dueAt);
  if (!Number.isFinite(due) || due >= now || order.status === 'closed') return null;
  return {
    key: `overdue:${tenantId}:${order.id}:${order.dueAt}`,
    title: `${order.code || 'Work order'} is overdue`,
    body: `Assigned to ${order.crew || 'unassigned crew'}. Due ${new Date(due).toISOString()}. Current status: ${order.status}. Review the maintenance schedule.`,
    entityType: 'work_order',
    entityId: order.id,
  };
}

function resolveMongoConfig() {
  const uri = process.env.MONGODB_URI || process.env.DATABASE_URL;
  if (!uri) throw new Error('DATABASE_URL (or MONGODB_URI) is required');
  // Read the path without WHATWG URL parsing, which rejects multi-host seed lists.
  const match = /^mongodb(?:\+srv)?:\/\/[^/?#]*\/([^?#]*)/i.exec(uri);
  let pathName;
  try {
    pathName = match?.[1] ? decodeURIComponent(match[1]) : undefined;
  } catch {}
  return { uri, dbName: pathName || process.env.MONGODB_DB || 'roadwatch' };
}

async function ensureCollection(db, name) {
  try {
    await db.createCollection(name);
  } catch (error) {
    if (error?.codeName !== 'NamespaceExists' && error?.code !== 48) throw error;
  }
}

export async function initialize(target) {
  const db = target?.db ?? target;
  for (const name of ['notifications', 'automation_status']) {
    await ensureCollection(db, name);
  }
  await db.collection('notifications').createIndexes([
    { key: { id: 1 }, unique: true },
    { key: { event_key: 1 }, unique: true },
    {
      key: { source_event_id: 1 },
      unique: true,
      partialFilterExpression: { source_event_id: { $type: 'string' } },
    },
    { key: { tenant_id: 1, created_at: -1 } },
  ]);
  await db.collection('automation_status').createIndex({ worker: 1 }, { unique: true });
}

// Outbox acknowledgement and inbox insertion share a transaction when a replica set is available.
// Atomic conditional claims and upsert unique keys keep replay idempotent across workers.
export async function tick(target, scope = undefined) {
  const db = target?.db ?? target;
  const client = target?.client;
  const transactionsSupported = Boolean(target?.transactionsSupported && client);

  const run = async (opts) => {
    const nowMs = Date.now();
    const nowDate = new Date(nowMs);
    const cutoff1Day = new Date(nowMs - 24 * 60 * 60 * 1000);

    const outboxFilter = {
      published_at: null,
      ...(scope?.tenantId ? { tenant_id: scope.tenantId } : {}),
    };
    const events = await db
      .collection('outbox')
      .find(outboxFilter, { ...opts, projection: { _id: 0 } })
      .sort({ created_at: 1 })
      .limit(100)
      .toArray();

    let created = 0;
    for (const event of events) {
      const claimed = await db.collection('outbox').updateOne(
        { id: event.id, published_at: null },
        { $set: { published_at: nowDate, last_error: null }, $inc: { attempts: 1 } },
        opts,
      );
      if (claimed.modifiedCount === 0) continue;

      if (/work.?order|job.*fail|defect.*(confirm|urgent)/i.test(event.event_type)) {
        const result = await db.collection('notifications').updateOne(
          { event_key: `event:${event.id}` },
          {
            $setOnInsert: {
              id: randomUUID(),
              tenant_id: event.tenant_id,
              source_event_id: event.id,
              event_key: `event:${event.id}`,
              title: event.event_type.replace(/[._]/g, ' '),
              body: `An update was recorded for ${event.payload?.entityType || 'record'} ${event.aggregate_id}. Open the audit trail for details.`,
              entity_type: event.payload?.entityType || 'record',
              entity_id: event.aggregate_id,
              created_at: nowDate,
              acknowledged_at: null,
              acknowledged_by: null,
            },
          },
          { ...opts, upsert: true },
        );
        created += result.upsertedCount;
      }
    }

    const overdueFilter = {
      ...(scope?.tenantId ? { tenant_id: scope.tenantId } : {}),
      'data.status': { $ne: 'closed' },
    };
    const workOrders = await db
      .collection('work_orders')
      .find(overdueFilter, { ...opts, projection: { _id: 0, tenant_id: 1, data: 1 } })
      .toArray();

    for (const row of workOrders) {
      const event = overdueEvent(row.data, row.tenant_id, nowMs);
      if (!event) continue;
      const notificationId = randomUUID();
      const result = await db.collection('notifications').updateOne(
        { event_key: event.key },
        {
          $setOnInsert: {
            id: notificationId,
            tenant_id: row.tenant_id,
            source_event_id: null,
            event_key: event.key,
            title: event.title,
            body: event.body,
            entity_type: event.entityType,
            entity_id: event.entityId,
            created_at: nowDate,
            acknowledged_at: null,
            acknowledged_by: null,
          },
        },
        { ...opts, upsert: true },
      );
      created += result.upsertedCount;
      if (result.upsertedCount) {
        await db.collection('audit').insertOne(
          {
            id: randomUUID(),
            tenant_id: row.tenant_id,
            actor: 'Automation',
            action: 'work_order.overdue',
            entity_type: 'work_order',
            entity_id: event.entityId,
            details: { dueAt: row.data.dueAt, notificationId },
            created_at: nowDate,
          },
          opts,
        );
      }
    }

    // Session data is transient; evidence records are retained pending an explicit
    // legal-hold-aware retention policy. Never silently remove a repair's evidence.
    if (scope?.tenantId) {
      const userIds = (
        await db
          .collection('users')
          .find({ tenant_id: scope.tenantId }, { ...opts, projection: { _id: 0, id: 1 } })
          .toArray()
      ).map((u) => u.id);
      if (userIds.length) {
        await db
          .collection('sessions')
          .deleteMany({ expires_at: { $lt: nowDate }, user_id: { $in: userIds } }, opts);
      }
    } else {
      await db.collection('sessions').deleteMany({ expires_at: { $lt: nowDate } }, opts);
    }

    if (scope?.accountLimitKeys) {
      if (scope.accountLimitKeys.length) {
        await db
          .collection('login_limits')
          .deleteMany({ started_at: { $lt: cutoff1Day }, key: { $in: scope.accountLimitKeys } }, opts);
      }
    } else {
      await db.collection('login_limits').deleteMany({ started_at: { $lt: cutoff1Day } }, opts);
    }

    const workerKey = scope?.workerId || 'inbox';
    await db.collection('automation_status').updateOne(
      { worker: workerKey },
      {
        $set: {
          worker: workerKey,
          last_success_at: nowDate,
          detail: { consumed: events.length, notificationsCreated: created },
        },
      },
      { ...opts, upsert: true },
    );

    return { consumed: events.length, notificationsCreated: created };
  };

  if (!transactionsSupported) return run({});

  const session = client.startSession();
  try {
    return await session.withTransaction(() => run({ session }), {
      readConcern: { level: 'majority' },
      writeConcern: { w: 'majority' },
    });
  } finally {
    await session.endSession();
  }
}

async function main() {
  const { uri, dbName } = resolveMongoConfig();
  const client = new MongoClient(uri, { maxPoolSize: 3, serverSelectionTimeoutMS: 5000 });
  let stopped = false;
  const abort = new AbortController();
  const stop = () => {
    stopped = true;
    abort.abort();
  };
  process.on('SIGTERM', stop);
  process.on('SIGINT', stop);
  const interval = Number(process.env.AUTOMATION_INTERVAL_MS || 30000);
  if (!Number.isFinite(interval) || interval < 1000 || interval > 3600000)
    throw new Error('Invalid AUTOMATION_INTERVAL_MS');

  await client.connect();
  const db = client.db(dbName);
  let transactionsSupported = false;
  try {
    const hello = await db.command({ hello: 1 });
    transactionsSupported = Boolean(hello?.setName || hello?.msg === 'isdbgrid');
  } catch {
    transactionsSupported = false;
  }
  const target = { db, client, transactionsSupported };
  await initialize(target);
  console.log('Durable inbox and overdue maintenance monitoring started.');
  try {
    while (!stopped) {
      try {
        const result = await tick(target);
        if (result.notificationsCreated) console.log(JSON.stringify(result));
      } catch (error) {
        console.error('Automation transaction aborted:', error.message);
      }
      try {
        await delay(interval, undefined, { signal: abort.signal });
      } catch {}
    }
  } finally {
    await client.close();
  }
}
if (process.argv[1] === fileURLToPath(import.meta.url))
  main().catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  });
