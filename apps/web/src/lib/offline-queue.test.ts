import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  enqueueWrite,
  listQueuedWrites,
  removeQueuedWrite,
  clearQueuedWrites,
  flushQueuedWrites,
} from './offline-queue';

// jsdom-free unit tests: a minimal in-memory localStorage stand-in, since this
// file runs under Node's test runner, not a browser or jsdom environment.
function installMemoryStorage() {
  const store = new Map<string, string>();
  (globalThis as unknown as { localStorage: Storage }).localStorage = {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => void store.set(key, value),
    removeItem: (key: string) => void store.delete(key),
    clear: () => store.clear(),
    key: () => null,
    get length() {
      return store.size;
    },
  } as Storage;
}
installMemoryStorage();

test('enqueue, list and remove round-trip through storage', () => {
  clearQueuedWrites();
  const entry = enqueueWrite('/v1/defects', 'POST', { note: 'offline report' });
  assert.equal(listQueuedWrites().length, 1);
  assert.equal(listQueuedWrites()[0]!.path, '/v1/defects');
  assert.equal(listQueuedWrites()[0]!.method, 'POST');
  removeQueuedWrite(entry.id);
  assert.equal(listQueuedWrites().length, 0);
});

test('flush sends queued writes in order and stops at the first failure', async () => {
  clearQueuedWrites();
  enqueueWrite('/v1/a', 'POST', { n: 1 });
  enqueueWrite('/v1/b', 'POST', { n: 2 });
  enqueueWrite('/v1/c', 'POST', { n: 3 });
  const sentPaths: string[] = [];
  const result = await flushQueuedWrites(async (path) => {
    if (path === '/v1/b') throw new Error('still offline');
    sentPaths.push(path);
    return {};
  });
  assert.deepEqual(sentPaths, ['/v1/a']);
  assert.equal(result.sent, 1);
  assert.equal(result.remaining, 2);
  assert.equal(listQueuedWrites()[0]!.path, '/v1/b');
});

test('flush with no failures drains the entire queue', async () => {
  clearQueuedWrites();
  enqueueWrite('/v1/x', 'PATCH', { ok: true });
  enqueueWrite('/v1/y', 'PATCH', { ok: true });
  const result = await flushQueuedWrites(async () => ({}));
  assert.equal(result.sent, 2);
  assert.equal(result.remaining, 0);
  assert.equal(listQueuedWrites().length, 0);
});
