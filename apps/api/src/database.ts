import { Injectable, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { ClientSession, Collection, Db, Document, MongoClient } from 'mongodb';
import { initializeSchema } from './schema';
import { seed } from './seed';
import { initializeSpatial, type SpatialMode } from './spatial';

export interface DbContext {
  collection<T extends Document = Document>(name: string): Collection<T>;
  session?: ClientSession;
}

export function sessionOptions(ctx?: DbContext): { session?: ClientSession } {
  return ctx?.session ? { session: ctx.session } : {};
}

export function isDuplicateKeyError(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;
  const err = error as any;
  if (err.code === 11000 || err.code === '11000') return true;
  if (Array.isArray(err.writeErrors)) {
    return err.writeErrors.some((w: any) => w?.code === 11000 || w?.code === '11000');
  }
  return false;
}

export function resolveMongoConfig(): { uri: string; dbName: string } {
  const uri = process.env.MONGODB_URI || process.env.DATABASE_URL;
  if (!uri) {
    throw new Error(
      'DATABASE_URL (or MONGODB_URI) is required; durable MongoDB storage must be configured.',
    );
  }
  if (!/^mongodb(\+srv)?:\/\//i.test(uri)) {
    throw new Error('DATABASE_URL must be a valid MongoDB connection URI (mongodb:// or mongodb+srv://).');
  }
  return { uri, dbName: databaseNameFromUri(uri) || process.env.MONGODB_DB || 'roadwatch' };
}

/**
 * Reads the database path segment without WHATWG URL parsing, which rejects multi-host
 * seed lists (e.g. Atlas standard connection strings) and would silently drop the name.
 */
export function databaseNameFromUri(uri: string): string | undefined {
  const match = /^mongodb(?:\+srv)?:\/\/[^/?#]*\/([^?#]*)/i.exec(uri);
  if (!match?.[1]) return undefined;
  try {
    return decodeURIComponent(match[1]);
  } catch {
    return undefined;
  }
}

@Injectable()
export class Database implements OnModuleInit, OnModuleDestroy, DbContext {
  readonly client: MongoClient;
  readonly db: Db;
  spatialMode: SpatialMode = 'local_approximation';
  transactionsSupported = false;

  constructor() {
    const { uri, dbName } = resolveMongoConfig();
    this.client = new MongoClient(uri, {
      maxPoolSize: 12,
      serverSelectionTimeoutMS: 5000,
      connectTimeoutMS: 5000,
      socketTimeoutMS: 30000,
    });
    this.db = this.client.db(dbName);
    this.client.on('error', (err) => console.error('MongoDB client error:', err.message));
  }

  collection<T extends Document = Document>(name: string): Collection<T> {
    return this.db.collection<T>(name);
  }

  async ping(): Promise<void> {
    await this.db.command({ ping: 1 });
  }

  async onModuleInit() {
    await this.client.connect();
    try {
      const hello = await this.db.command({ hello: 1 });
      this.transactionsSupported = Boolean(hello?.setName || hello?.msg === 'isdbgrid');
    } catch {
      this.transactionsSupported = false;
    }
    if (!this.transactionsSupported) {
      if (process.env.MONGODB_REQUIRE_TRANSACTIONS === 'true') {
        throw new Error(
          'MONGODB_REQUIRE_TRANSACTIONS=true requires a MongoDB replica set or sharded cluster.',
        );
      }
      console.warn(
        'MongoDB standalone detected (no replica set); multi-document transactions are disabled. Configure --replSet for full ACID transactions.',
      );
    }
    await initializeSchema(this.db);
    this.spatialMode = await initializeSpatial(this.db);
    await seed(this);
  }

  async tx<T>(
    fn: (ctx: DbContext) => Promise<T>,
    options?: { repeatableRead?: boolean },
  ): Promise<T> {
    if (!this.transactionsSupported) {
      return fn(this);
    }
    const session = this.client.startSession();
    try {
      return await session.withTransaction(
        async () => fn({ collection: (name) => this.db.collection(name), session }),
        {
          readConcern: { level: options?.repeatableRead ? 'snapshot' : 'majority' },
          writeConcern: { w: 'majority' },
        },
      );
    } finally {
      await session.endSession();
    }
  }

  async onModuleDestroy() {
    await this.client.close();
  }
}
