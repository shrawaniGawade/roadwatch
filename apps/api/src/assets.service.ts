import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
} from '@nestjs/common';
import { z } from 'zod';
import { randomBytes } from 'node:crypto';
import {
  lineGeometrySchema,
  lineLengthM,
  nearestPointOnRoad,
  splitRoadSegments,
  type Position,
  type Road,
} from '@roadwatch/domain';
import { Database, DbContext, sessionOptions } from './database';
import { Principal, requireRole } from './security';
import { digest } from './credentials';
import { audit, identifier, missing, now, parse, uuid } from './utils';

export type RecordTable =
  | 'roads'
  | 'segments'
  | 'defects'
  | 'devices'
  | 'surveys'
  | 'work_orders'
  | 'calibrations';
const deviceSchema = z
  .object({
    name: z.string().trim().min(2).max(120),
    kind: z.enum(['vehicle', 'cctv', 'mobile']),
    vehiclePlate: z.string().max(50).optional(),
    cameraModel: z.string().max(200).optional(),
  })
  .strict();
/** Shared by the HTTP heartbeat endpoint and the MQTT telemetry gateway, so a
 * device's GPS/status update is validated identically regardless of transport. */
export const telemetrySchema = z
  .object({
    latitude: z.number().min(-90).max(90).optional(),
    longitude: z.number().min(-180).max(180).optional(),
    uploadBacklog: z.number().int().min(0).max(1000000).optional(),
    status: z.enum(['online', 'degraded']).optional(),
  })
  .strict();
const matrix = z.array(z.array(z.number().finite()).length(3)).length(3);
const projectionSchema = z
  .object({
    kind: z.literal('planar'),
    imageWidth: z.number().int().positive().max(16384),
    imageHeight: z.number().int().positive().max(16384),
    imageToGround: matrix,
    cameraMatrix: matrix.optional(),
    distortion: z.array(z.number().finite()).max(14).default([]),
    validRoi: z
      .array(z.tuple([z.number().finite(), z.number().finite()]))
      .min(3)
      .max(1000),
    uncertainty95M: z.number().positive().max(10),
    cameraOffsetForwardM: z.number().min(-30).max(30).default(0),
    cameraOffsetRightM: z.number().min(-30).max(30).default(0),
    headingAccuracy95Deg: z.number().positive().max(180).default(5),
    validUntil: z.string().datetime({ offset: true }),
  })
  .strict()
  .refine((p) => !p.distortion.length || !!p.cameraMatrix, 'Distortion needs a camera matrix.')
  .refine(
    (p) => [0, 4, 5, 8, 12, 14].includes(p.distortion.length),
    'Unsupported distortion coefficient count.',
  );
const featureCollection = z
  .object({
    type: z.literal('FeatureCollection'),
    features: z
      .array(
        z.object({
          type: z.literal('Feature'),
          geometry: lineGeometrySchema,
          properties: z
            .object({
              name: z.string().trim().min(1).max(200),
              code: z.string().trim().min(1).max(100),
              owner: z.string().max(200).default('Unassigned'),
              region: z.string().max(100).default('Unassigned'),
              surface: z.string().max(100).default('Unknown'),
            })
            .passthrough(),
        }),
      )
      .min(1)
      .max(1000),
  })
  .strict();
@Injectable()
export class AssetsService {
  constructor(@Inject(Database) readonly db: Database) {}
  async list(actor: Principal, table: RecordTable, c: DbContext = this.db) {
    const rows = await c
      .collection(table)
      .find(
        { tenant_id: actor.tenantId },
        { ...sessionOptions(c), projection: { _id: 0, data: 1 } },
      )
      .sort({ id: 1 })
      .toArray();
    return rows.map((r) => r.data);
  }
  async get(
    actor: Principal,
    table: RecordTable,
    id: string,
    c: DbContext = this.db,
    _lock = false,
  ) {
    identifier(id);
    const row = await c
      .collection(table)
      .findOne(
        { tenant_id: actor.tenantId, id },
        { ...sessionOptions(c), projection: { _id: 0, data: 1 } },
      );
    return row?.data || missing(table.replaceAll('_', ' '));
  }
  async nearbyRoads(
    actor: Principal,
    point: Position,
    radiusM: number,
    roadIds: string[] | null = null,
    c: DbContext = this.db,
  ) {
    if (roadIds !== null && roadIds.length === 0) return [];
    if (this.db.spatialMode === 'mongodb_2dsphere') {
      const query: Record<string, any> = { tenant_id: actor.tenantId };
      if (roadIds !== null) query.id = { $in: roadIds };
      const rows = await c
        .collection('roads')
        .aggregate(
          [
            {
              $geoNear: {
                near: { type: 'Point', coordinates: [point[0], point[1]] },
                distanceField: 'distance_m',
                maxDistance: radiusM,
                spherical: true,
                key: 'data.geometry',
                query,
              },
            },
            { $sort: { distance_m: 1, id: 1 } },
            { $limit: 50 },
            { $project: { _id: 0, data: 1, distance_m: 1 } },
          ],
          sessionOptions(c),
        )
        .toArray();
      // Radius eligibility and ranking use MongoDB 2dsphere spherical metres. The display chainage remains an explicitly approximate local projection.
      return rows.map((row) => ({
        road: row.data,
        ...nearestPointOnRoad(point, row.data),
        distanceM: Number(row.distance_m),
      }));
    }
    return (await this.list(actor, 'roads', c))
      .filter((road) => roadIds === null || roadIds.includes(road.id))
      .map((road) => ({ road, ...nearestPointOnRoad(point, road) }))
      .filter((candidate) => candidate.distanceM <= radiusM)
      .sort((a, b) => a.distanceM - b.distanceM)
      .slice(0, 50);
  }
  async activity(actor: Principal, c: DbContext = this.db) {
    const rows = await c
      .collection('audit')
      .find({ tenant_id: actor.tenantId }, { ...sessionOptions(c), projection: { _id: 0 } })
      .sort({ created_at: -1 })
      .limit(250)
      .toArray();
    return rows.map((r) => ({
      id: r.id,
      actor: r.actor,
      action: r.action,
      entityType: r.entity_type,
      entityId: r.entity_id,
      createdAt: new Date(r.created_at).toISOString(),
      details: r.details,
    }));
  }
  async settings(actor: Principal, c: DbContext = this.db) {
    const row = await c
      .collection('tenants')
      .findOne(
        { id: actor.tenantId },
        { ...sessionOptions(c), projection: { _id: 0, name: 1, settings: 1, version: 1 } },
      );
    if (!row) missing('Organization');
    return { ...(row.settings || {}), organizationName: row.name, version: row.version };
  }
  async dashboard(actor: Principal, c: DbContext = this.db) {
    const fetchTenant = () =>
      c.collection('tenants').findOne(
        { id: actor.tenantId },
        { ...sessionOptions(c), projection: { _id: 0, name: 1, is_demo: 1 } },
      );
    // MongoDB ClientSessions do not support concurrent operations; run sequentially inside a transaction.
    if (c.session) {
      const roads = await this.list(actor, 'roads', c);
      const segments = await this.list(actor, 'segments', c);
      const defects = await this.list(actor, 'defects', c);
      const devices = await this.list(actor, 'devices', c);
      const surveys = await this.list(actor, 'surveys', c);
      const workOrders = await this.list(actor, 'work_orders', c);
      const activity = await this.activity(actor, c);
      const tenant = await fetchTenant();
      return {
        roads,
        segments,
        defects,
        devices,
        surveys,
        workOrders,
        activity,
        isDemo: tenant?.is_demo ?? false,
        organizationName: tenant?.name ?? '',
      };
    }
    const [roads, segments, defects, devices, surveys, workOrders, activity, tenant] =
      await Promise.all([
        this.list(actor, 'roads', c),
        this.list(actor, 'segments', c),
        this.list(actor, 'defects', c),
        this.list(actor, 'devices', c),
        this.list(actor, 'surveys', c),
        this.list(actor, 'work_orders', c),
        this.activity(actor, c),
        fetchTenant(),
      ]);
    return {
      roads,
      segments,
      defects,
      devices,
      surveys,
      workOrders,
      activity,
      isDemo: tenant?.is_demo ?? false,
      organizationName: tenant?.name ?? '',
    };
  }
  async createDevice(actor: Principal, body: unknown) {
    requireRole(actor, 'admin');
    const input = parse(deviceSchema, body),
      id = uuid(),
      token = randomBytes(32).toString('base64url');
    const device = {
      id,
      ...input,
      vehiclePlate: input.vehiclePlate || null,
      cameraModel: input.cameraModel || null,
      status: 'offline',
      lastSeenAt: null,
      latitude: null,
      longitude: null,
      calibrationStatus: 'missing',
      uploadBacklog: 0,
    };
    await this.db.tx(async (c) => {
      await c.collection('devices').insertOne(
        {
          id,
          tenant_id: actor.tenantId,
          token_hash: digest(token),
          data: device,
        },
        sessionOptions(c),
      );
      await audit(c, actor, 'device.provisioned', 'device', id);
    });
    return { ...device, device, token, deviceToken: token };
  }
  async heartbeat(actor: Principal, body: unknown) {
    if (!actor.deviceId) throw new ForbiddenException('Device credentials are required.');
    const input = parse(telemetrySchema, body);
    return this.db.tx(async (c) => {
      const d = await this.get(actor, 'devices', actor.deviceId!, c, true);
      Object.assign(d, input, { lastSeenAt: now(), status: input.status || 'online' });
      await c
        .collection('devices')
        .updateOne({ tenant_id: actor.tenantId, id: d.id }, { $set: { data: d } }, sessionOptions(c));
      return d;
    });
  }
  /**
   * The MQTT path has no HTTP session or Authorization header to resolve a
   * Principal from, since the device publishes directly to a broker. The
   * device token travels inside the message payload instead, and is
   * validated against the exact same `devices.token_hash` the bearer-token
   * HTTP path checks — the device is authenticated the same way regardless
   * of transport, and the resulting update reuses the same validated schema.
   * Returns null (not an exception) for an unknown/revoked token or invalid
   * payload, since a misbehaving or spoofed MQTT publisher should be dropped
   * and logged, not allowed to crash the subscriber.
   */
  async applyTelemetryByToken(deviceToken: string, body: unknown) {
    const parsed = telemetrySchema.extend({ deviceToken: z.string().min(16).max(200) }).safeParse({
      ...(typeof body === 'object' && body ? body : {}),
      deviceToken,
    });
    if (!parsed.success) return { ok: false as const, reason: 'invalid_payload' };
    return this.db.tx(async (c) => {
      const device = await c
        .collection('devices')
        .findOne({ token_hash: digest(deviceToken) }, { ...sessionOptions(c), projection: { _id: 0 } });
      if (!device || device.data.status === 'revoked') return { ok: false as const, reason: 'unknown_device' };
      const d = device.data;
      Object.assign(d, {
        latitude: parsed.data.latitude,
        longitude: parsed.data.longitude,
        uploadBacklog: parsed.data.uploadBacklog,
        lastSeenAt: now(),
        status: parsed.data.status || 'online',
      });
      // Not audited: GPS/telemetry updates can arrive every few seconds per
      // device, and the existing HTTP heartbeat (above) does not audit every
      // call either, for the same reason — an audit+outbox row per message
      // would grow those collections unboundedly under normal fleet operation.
      await c
        .collection('devices')
        .updateOne({ tenant_id: device.tenant_id, id: d.id }, { $set: { data: d } }, sessionOptions(c));
      return { ok: true as const, device: d };
      return d;
    });
  }
  async rotateDeviceToken(actor: Principal, id: string) {
    requireRole(actor, 'admin');
    identifier(id);
    const token = randomBytes(32).toString('base64url');
    return this.db.tx(async (c) => {
      const device = await this.get(actor, 'devices', id, c, true);
      device.credentialStatus = 'active';
      device.credentialRotatedAt = now();
      delete device.revokedReason;
      device.status = 'offline';
      await c.collection('devices').updateOne(
        { tenant_id: actor.tenantId, id },
        { $set: { token_hash: digest(token), data: device } },
        sessionOptions(c),
      );
      await audit(c, actor, 'device.token_rotated', 'device', id);
      return { ...device, device, token, deviceToken: token };
    });
  }
  async revokeDevice(actor: Principal, id: string, body: unknown) {
    requireRole(actor, 'admin');
    identifier(id);
    const input = parse(
      z
        .object({
          reason: z
            .string()
            .trim()
            .min(3)
            .max(1000)
            .default('Device credential revoked by an administrator.'),
        })
        .strict(),
      body || {},
    );
    return this.db.tx(async (c) => {
      const device = await this.get(actor, 'devices', id, c, true);
      device.status = 'offline';
      device.credentialStatus = 'revoked';
      device.revokedReason = input.reason;
      device.revokedAt = now();
      await c.collection('devices').updateOne(
        { tenant_id: actor.tenantId, id },
        { $set: { token_hash: null, data: device } },
        sessionOptions(c),
      );
      await audit(c, actor, 'device.revoked', 'device', id, { reason: input.reason });
      return device;
    });
  }
  async createSurvey(actor: Principal, body: unknown) {
    requireRole(actor, 'admin', 'planner', 'crew', 'device');
    const input = parse(
      z
        .object({
          deviceId: z.string().uuid(),
          name: z.string().trim().min(2).max(200),
          roadIds: z.array(z.string().uuid()).max(1000).default([]),
        })
        .strict(),
      body,
    );
    if (actor.deviceId && input.deviceId !== actor.deviceId)
      throw new ForbiddenException('A device can create only its own surveys.');
    return this.db.tx(async (c) => {
      await this.get(actor, 'devices', input.deviceId, c);
      for (const roadId of input.roadIds) await this.get(actor, 'roads', roadId, c);
      const survey = {
        id: uuid(),
        ...input,
        roadIds: [...new Set(input.roadIds)],
        status: 'active',
        startedAt: now(),
        completedAt: null,
        framesProcessed: 0,
        defectsDetected: 0,
        distanceKm: 0,
      };
      await c.collection('surveys').insertOne(
        {
          id: survey.id,
          tenant_id: actor.tenantId,
          device_id: input.deviceId,
          data: survey,
        },
        sessionOptions(c),
      );
      await audit(c, actor, 'survey.started', 'survey', survey.id);
      return survey;
    });
  }
  async completeSurvey(actor: Principal, id: string) {
    requireRole(actor, 'admin', 'planner', 'crew', 'device');
    return this.db.tx(async (c) => {
      const s = await this.get(actor, 'surveys', id, c, true);
      if (actor.deviceId && s.deviceId !== actor.deviceId) throw new ForbiddenException();
      if (s.status === 'completed') return s;
      const pending = await c.collection('jobs').findOne(
        { tenant_id: actor.tenantId, survey_id: id, status: { $in: ['queued', 'processing'] } },
        { ...sessionOptions(c), projection: { _id: 1 } },
      );
      if (pending)
        throw new ConflictException(
          'Wait for queued media processing before completing this survey.',
        );
      s.status = 'completed';
      s.completedAt = now();
      await c
        .collection('surveys')
        .updateOne({ tenant_id: actor.tenantId, id }, { $set: { data: s } }, sessionOptions(c));
      await audit(c, actor, 'survey.completed', 'survey', id);
      return s;
    });
  }
  async importRoads(actor: Principal, body: unknown) {
    requireRole(actor, 'admin', 'planner');
    const input = parse(featureCollection, body);
    return this.db.tx(async (c) => {
      const created = [];
      for (const feature of input.features) {
        const existing = await c.collection('roads').findOne(
          { tenant_id: actor.tenantId, 'data.code': feature.properties.code },
          { ...sessionOptions(c), projection: { _id: 1 } },
        );
        if (existing)
          throw new ConflictException(
            `Road code ${feature.properties.code} already exists; import uses unique codes.`,
          );
        const road: Road = {
          id: uuid(),
          name: feature.properties.name,
          code: feature.properties.code,
          owner: feature.properties.owner,
          region: feature.properties.region,
          surface: feature.properties.surface,
          geometry: feature.geometry,
          lengthM: lineLengthM(feature.geometry),
          version: 1,
          updatedAt: now(),
        };
        if (road.lengthM < 1 || road.lengthM > 100000)
          throw new BadRequestException('Each imported road link must be between 1 m and 100 km.');
        await c.collection('roads').insertOne(
          {
            id: road.id,
            tenant_id: actor.tenantId,
            data: road,
          },
          sessionOptions(c),
        );
        for (const segment of splitRoadSegments(road, 100)) {
          segment.id = uuid();
          await c.collection('segments').insertOne(
            {
              id: segment.id,
              tenant_id: actor.tenantId,
              road_id: road.id,
              data: segment,
            },
            sessionOptions(c),
          );
        }
        await audit(c, actor, 'road.imported', 'road', road.id, {
          source: 'user_geojson',
          code: road.code,
          authorityVerified: false,
        });
        created.push(road);
      }
      return created;
    });
  }
  async createCalibration(actor: Principal, body: unknown) {
    requireRole(actor, 'admin', 'reviewer');
    const input = parse(
      z
        .object({
          deviceId: z.string().uuid(),
          name: z.string().max(120).optional(),
          method: z.string().trim().min(2).max(100),
          cameraHeightM: z.number().positive().max(10).optional(),
          intrinsics: z.array(z.array(z.number().finite()).length(3)).length(3).optional(),
          distortion: z.array(z.number().finite()).max(14).optional(),
          validUntil: z.string().datetime({ offset: true }).optional(),
          notes: z.string().max(4000).optional(),
          metadata: z.record(z.string(), z.unknown()).optional(),
          projection: projectionSchema.optional(),
        })
        .strict(),
      body,
    );
    return this.db.tx(async (c) => {
      const d = await this.get(actor, 'devices', input.deviceId, c, true),
        id = uuid(),
        calibration = {
          ...input,
          id,
          projection: input.projection ? { ...input.projection, id } : undefined,
          createdAt: now(),
          createdBy: actor.id,
          status: 'recorded',
          verified: false,
          reason:
            'Declared calibration parameters yield estimates only. Operational acceptance requires independent field validation.',
        };
      await c.collection('calibrations').insertOne(
        {
          id: calibration.id,
          tenant_id: actor.tenantId,
          device_id: d.id,
          data: calibration,
          created_at: new Date(),
        },
        sessionOptions(c),
      );
      // Metadata entry alone must not advertise a physically validated camera.
      d.calibrationStatus =
        input.validUntil && new Date(input.validUntil) < new Date() ? 'expired' : 'missing';
      await c
        .collection('devices')
        .updateOne({ tenant_id: actor.tenantId, id: d.id }, { $set: { data: d } }, sessionOptions(c));
      await audit(c, actor, 'calibration.recorded', 'calibration', calibration.id, {
        deviceId: d.id,
      });
      return calibration;
    });
  }
}
