import { Inject, Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import mqtt, { MqttClient } from 'mqtt';
import { AssetsService } from './assets.service';

/**
 * Optional MQTT ingestion for device telemetry (GPS, status), parallel to the
 * existing HTTP heartbeat endpoint (POST /v1/devices/heartbeat), which is
 * unchanged and keeps working regardless of whether this is enabled.
 *
 * This connects outward as an MQTT *client* to a broker the operator already
 * runs (Mosquitto, EMQX, AWS IoT Core, HiveMQ, etc.) — it does not run a
 * broker itself. Broker-side authentication (TLS client certs, broker
 * username/password, IoT Core policies) is the operator's own concern and is
 * outside what this code can verify. What this code does verify, itself, is
 * the RoadWatch device identity: every telemetry message must carry a
 * `deviceToken` that is checked against the same `devices.token_hash` the
 * HTTP path checks, via `AssetsService.applyTelemetryByToken`. A message
 * without a valid token is dropped and logged, never trusted.
 *
 * Disabled unless MQTT_BROKER_URL is set. See .env.example for all options.
 */
export function mqttEnabled() {
  return !!process.env.MQTT_BROKER_URL;
}

export function telemetryTopic(tenantId: string, deviceId: string) {
  return `roadwatch/${tenantId}/devices/${deviceId}/telemetry`;
}
export const TELEMETRY_TOPIC_FILTER = 'roadwatch/+/devices/+/telemetry';
const TOPIC_PATTERN = /^roadwatch\/([^/]+)\/devices\/([^/]+)\/telemetry$/;

@Injectable()
export class MqttGatewayService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(MqttGatewayService.name);
  private client?: MqttClient;
  // Counters only, for the status endpoint; not persisted. A restart resets them.
  received = 0;
  accepted = 0;
  rejected = 0;

  constructor(@Inject(AssetsService) readonly assets: AssetsService) {}

  async onModuleInit() {
    if (!mqttEnabled()) {
      this.logger.log('MQTT_BROKER_URL not set; MQTT telemetry ingestion is disabled.');
      return;
    }
    const url = process.env.MQTT_BROKER_URL!;
    const options: mqtt.IClientOptions = {
      clientId: process.env.MQTT_CLIENT_ID || `roadwatch-api-${process.pid}`,
      username: process.env.MQTT_USERNAME,
      password: process.env.MQTT_PASSWORD,
      reconnectPeriod: Number(process.env.MQTT_RECONNECT_MS || 5000),
      connectTimeout: Number(process.env.MQTT_CONNECT_TIMEOUT_MS || 10000),
      rejectUnauthorized: process.env.MQTT_ALLOW_INSECURE_TLS !== 'true',
    };
    this.client = mqtt.connect(url, options);
    this.client.on('connect', () => {
      this.logger.log(`Connected to MQTT broker at ${redactUrl(url)}.`);
      this.client!.subscribe(TELEMETRY_TOPIC_FILTER, { qos: 1 }, (err) => {
        if (err) this.logger.error(`Failed to subscribe to device telemetry: ${err.message}`);
      });
    });
    this.client.on('reconnect', () => this.logger.warn('Reconnecting to MQTT broker…'));
    this.client.on('offline', () => this.logger.warn('MQTT client is offline; telemetry is not being received.'));
    this.client.on('error', (err) => this.logger.error(`MQTT client error: ${err.message}`));
    this.client.on('message', (topic, payload) => {
      this.handleMessage(topic, payload).catch((err) =>
        this.logger.error(`Unhandled error processing MQTT message on ${topic}: ${err.message}`),
      );
    });
  }

  async onModuleDestroy() {
    if (this.client) await new Promise<void>((resolve) => this.client!.end(false, {}, () => resolve()));
  }

  async handleMessage(topic: string, payload: Buffer) {
    this.received++;
    const match = TOPIC_PATTERN.exec(topic);
    if (!match) {
      this.rejected++;
      this.logger.warn(`Ignoring message on unexpected topic: ${topic}`);
      return;
    }
    let body: unknown;
    try {
      body = JSON.parse(payload.toString('utf8'));
    } catch {
      this.rejected++;
      this.logger.warn(`Ignoring malformed JSON payload on ${topic}.`);
      return;
    }
    const deviceToken = (body as { deviceToken?: unknown })?.deviceToken;
    if (typeof deviceToken !== 'string') {
      this.rejected++;
      this.logger.warn(`Ignoring message on ${topic}: missing deviceToken.`);
      return;
    }
    const result = await this.assets.applyTelemetryByToken(deviceToken, body);
    if (!result.ok) {
      this.rejected++;
      this.logger.warn(`Rejected telemetry on ${topic}: ${result.reason}.`);
      return;
    }
    this.accepted++;
  }

  status() {
    return {
      enabled: mqttEnabled(),
      connected: this.client?.connected ?? false,
      received: this.received,
      accepted: this.accepted,
      rejected: this.rejected,
    };
  }
}

function redactUrl(url: string) {
  try {
    const parsed = new URL(url);
    parsed.username = parsed.username ? '***' : '';
    parsed.password = parsed.password ? '***' : '';
    return parsed.toString();
  } catch {
    return 'mqtt-broker';
  }
}
