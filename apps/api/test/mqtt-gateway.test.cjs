const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { Aedes } = require('aedes');
const net = require('node:net');
const mqtt = require('mqtt');
const { AssetsService } = require('../dist/assets.service');
const { digest } = require('../dist/credentials');
const { telemetryTopic, TELEMETRY_TOPIC_FILTER, MqttGatewayService } = require('../dist/mqtt-gateway');

// Runs against a real, live embedded MQTT 3.1.1 broker (aedes) and a real
// `mqtt` client acting as a device — not a mocked transport. This verifies
// the actual publish/subscribe wire protocol and this gateway's message
// handling together. It does not verify compatibility with any specific
// production broker (Mosquitto, EMQX, AWS IoT Core, etc.), only that this
// code correctly implements the standard MQTT client contract those brokers
// all expose, and correctly authenticates/validates the RoadWatch payload
// layered on top of it.

let broker, server, port, deviceClient;
const tenantId = 'tenant-mqtt-1';
const deviceId = 'device-mqtt-1';
const validToken = 'a-valid-device-token-with-enough-length';

function fakeDatabase(devices) {
  return {
    tx: async (callback) =>
      callback({
        collection: (name) => {
          assert.equal(name, 'devices');
          return {
            findOne: async (filter) => devices.find((d) => d.token_hash === filter.token_hash) || null,
            updateOne: async (filter, update) => {
              const d = devices.find((x) => x.id === filter.id && x.tenant_id === filter.tenant_id);
              if (d) d.data = update.$set.data;
              return { matchedCount: d ? 1 : 0 };
            },
          };
        },
      }),
  };
}

before(async () => {
  broker = await Aedes.createBroker();
  server = net.createServer(broker.handle);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  port = server.address().port;
});
after(async () => {
  if (deviceClient) deviceClient.end(true);
  await new Promise((resolve) => server.close(resolve));
  await broker.close();
});

test('a real MQTT publish on the telemetry topic reaches the gateway and updates the matching device', async () => {
  const devices = [
    {
      id: deviceId,
      tenant_id: tenantId,
      token_hash: digest(validToken),
      data: { id: deviceId, name: 'Field unit 1', status: 'offline', latitude: null, longitude: null },
    },
  ];
  const assets = new AssetsService(fakeDatabase(devices));
  const gateway = new MqttGatewayService(assets);

  const subscriber = mqtt.connect(`mqtt://127.0.0.1:${port}`, { clientId: 'test-subscriber' });
  await new Promise((resolve, reject) => {
    subscriber.on('connect', resolve);
    subscriber.on('error', reject);
  });
  await new Promise((resolve, reject) =>
    subscriber.subscribe(TELEMETRY_TOPIC_FILTER, { qos: 1 }, (err) => (err ? reject(err) : resolve())),
  );
  const received = new Promise((resolve) => {
    subscriber.on('message', (topic, payload) => {
      gateway.handleMessage(topic, payload).then(resolve);
    });
  });

  deviceClient = mqtt.connect(`mqtt://127.0.0.1:${port}`, { clientId: 'test-device' });
  await new Promise((resolve, reject) => {
    deviceClient.on('connect', resolve);
    deviceClient.on('error', reject);
  });
  const topic = telemetryTopic(tenantId, deviceId);
  assert.equal(topic, `roadwatch/${tenantId}/devices/${deviceId}/telemetry`);
  deviceClient.publish(
    topic,
    JSON.stringify({ deviceToken: validToken, latitude: 17.41, longitude: 78.48, status: 'online' }),
    { qos: 1 },
  );

  await received;
  assert.equal(devices[0].data.status, 'online');
  assert.equal(devices[0].data.latitude, 17.41);
  assert.equal(devices[0].data.longitude, 78.48);
  assert.ok(devices[0].data.lastSeenAt);
  assert.equal(gateway.accepted, 1);
  assert.equal(gateway.rejected, 0);

  subscriber.end(true);
});

test('a message with an unknown device token is rejected and leaves no device updated', async () => {
  const devices = [
    {
      id: deviceId,
      tenant_id: tenantId,
      token_hash: digest(validToken),
      data: { id: deviceId, name: 'Field unit 1', status: 'offline' },
    },
  ];
  const assets = new AssetsService(fakeDatabase(devices));
  const gateway = new MqttGatewayService(assets);
  const topic = telemetryTopic(tenantId, deviceId);
  const payload = Buffer.from(JSON.stringify({ deviceToken: 'not-the-real-token-at-all-00000', status: 'online' }));
  await gateway.handleMessage(topic, payload);
  assert.equal(devices[0].data.status, 'offline');
  assert.equal(gateway.rejected, 1);
  assert.equal(gateway.accepted, 0);
});

test('a revoked device is rejected even with its real former token', async () => {
  const devices = [
    {
      id: deviceId,
      tenant_id: tenantId,
      token_hash: digest(validToken),
      data: { id: deviceId, name: 'Field unit 1', status: 'revoked' },
    },
  ];
  const assets = new AssetsService(fakeDatabase(devices));
  const gateway = new MqttGatewayService(assets);
  const topic = telemetryTopic(tenantId, deviceId);
  await gateway.handleMessage(topic, Buffer.from(JSON.stringify({ deviceToken: validToken, status: 'online' })));
  assert.equal(gateway.rejected, 1);
});

test('malformed JSON and off-pattern topics are dropped without throwing', async () => {
  const assets = new AssetsService(fakeDatabase([]));
  const gateway = new MqttGatewayService(assets);
  await gateway.handleMessage('roadwatch/t/devices/d/telemetry', Buffer.from('{not json'));
  assert.equal(gateway.rejected, 1);
  await gateway.handleMessage('some/unrelated/topic', Buffer.from('{}'));
  assert.equal(gateway.rejected, 2);
});

test('status() reports disabled when MQTT_BROKER_URL is unset', () => {
  const prior = process.env.MQTT_BROKER_URL;
  delete process.env.MQTT_BROKER_URL;
  const gateway = new MqttGatewayService(new AssetsService(fakeDatabase([])));
  assert.equal(gateway.status().enabled, false);
  if (prior !== undefined) process.env.MQTT_BROKER_URL = prior;
});
