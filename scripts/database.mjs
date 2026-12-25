import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs';
import { createConnection } from 'node:net';
import { resolve } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { MongoClient } from 'mongodb';

const root = resolve(fileURLToPath(new URL('..', import.meta.url)));
const data = resolve(root, '.local/mongo');
const pidFile = resolve(root, '.local/mongo.pid');
const logFile = resolve(root, '.local/mongo.log');
const port = Number(process.env.LOCAL_MONGO_PORT || '27017');

function isPortOpen(targetPort) {
  return new Promise((resolveOpen) => {
    const socket = createConnection({ host: '127.0.0.1', port: targetPort });
    socket.setTimeout(1000);
    socket.once('connect', () => {
      socket.destroy();
      resolveOpen(true);
    });
    socket.once('timeout', () => {
      socket.destroy();
      resolveOpen(false);
    });
    socket.once('error', () => {
      socket.destroy();
      resolveOpen(false);
    });
  });
}

async function ensureReplicaSet() {
  const client = new MongoClient(`mongodb://127.0.0.1:${port}/admin?directConnection=true`, {
    serverSelectionTimeoutMS: 5000,
  });
  try {
    await client.connect();
    const admin = client.db('admin');
    const hello = await admin.command({ hello: 1 });
    if (hello.setName && !hello.isWritablePrimary) {
      for (let i = 0; i < 30; i++) {
        const check = await admin.command({ hello: 1 });
        if (check.isWritablePrimary) break;
        await delay(500);
      }
      return;
    }
    if (!hello.setName && !hello.isreplicaset && hello.msg !== 'isdbgrid') {
      // Standalone instance without --replSet; nothing to initiate.
      // (A --replSet member with no config yet reports isreplicaset: true and falls through.)
      return;
    }
  } catch (error) {
    if (!/NotYetInitialized|no replset config/i.test(String(error?.message || ''))) return;
  } finally {
    await client.close().catch(() => undefined);
  }

  const initClient = new MongoClient(`mongodb://127.0.0.1:${port}/admin?directConnection=true`, {
    serverSelectionTimeoutMS: 5000,
  });
  try {
    await initClient.connect();
    const admin = initClient.db('admin');
    await admin.command({
      replSetInitiate: { _id: 'rs0', members: [{ _id: 0, host: `127.0.0.1:${port}` }] },
    });
    for (let i = 0; i < 30; i++) {
      const check = await admin.command({ hello: 1 });
      if (check.isWritablePrimary) break;
      await delay(500);
    }
  } catch (error) {
    if (!/already initialized/i.test(String(error?.message || ''))) throw error;
  } finally {
    await initClient.close().catch(() => undefined);
  }
}

export async function database(action = 'start') {
  if (action === 'stop') {
    if (existsSync(pidFile)) {
      const pid = Number(readFileSync(pidFile, 'utf8').trim());
      if (Number.isInteger(pid) && pid > 0) {
        try {
          process.kill(pid, 'SIGTERM');
        } catch {}
      }
      try {
        unlinkSync(pidFile);
      } catch {}
    }
    return;
  }

  mkdirSync(data, { recursive: true });
  if (!(await isPortOpen(port))) {
    const child = spawn(
      'mongod',
      [
        '--dbpath',
        data,
        '--port',
        String(port),
        '--bind_ip',
        '127.0.0.1',
        '--replSet',
        'rs0',
        '--logpath',
        logFile,
        '--logappend',
      ],
      { detached: true, stdio: 'ignore' },
    );
    child.on('error', (err) => {
      throw new Error(
        `mongod failed to start (${err.message}). Install MongoDB 7+ or use docker compose.`,
      );
    });
    if (child.pid) writeFileSync(pidFile, String(child.pid));
    child.unref();

    let ready = false;
    for (let i = 0; i < 60; i++) {
      if (await isPortOpen(port)) {
        ready = true;
        break;
      }
      await delay(500);
    }
    if (!ready) {
      throw new Error(`MongoDB did not start on 127.0.0.1:${port}. Inspect ${logFile}.`);
    }
  }

  await ensureReplicaSet();
  console.log(`Local development database: 127.0.0.1:${port}/roadwatch (loopback only).`);
}
if (process.argv[1] === fileURLToPath(import.meta.url))
  database(process.argv[2]).catch((err) => {
    console.error(err.message);
    process.exitCode = 1;
  });
