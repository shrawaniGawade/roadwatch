#!/usr/bin/env node

/**
 * Enhanced MongoDB Seed Script
 * Populates the RoadWatch database with comprehensive sample data
 * including Dighi-Charholi roads and realistic pothole detections
 */

import { MongoClient } from 'mongodb';
import * as crypto from 'crypto';

const DEMO_TENANT = '00000000-0000-4000-8000-000000000001';

function fixed(kind, index) {
  return `${String(kind).padStart(8, '0')}-0000-4000-8000-${String(index).padStart(12, '0')}`;
}

function calculateDistance(coord1, coord2) {
  const R = 6371000; // Earth's radius in meters
  const lat1 = (coord1[1] * Math.PI) / 180;
  const lat2 = (coord2[1] * Math.PI) / 180;
  const deltaLat = ((coord2[1] - coord1[1]) * Math.PI) / 180;
  const deltaLon = ((coord2[0] - coord1[0]) * Math.PI) / 180;

  const a =
    Math.sin(deltaLat / 2) * Math.sin(deltaLat / 2) +
    Math.cos(lat1) * Math.cos(lat2) * Math.sin(deltaLon / 2) * Math.sin(deltaLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));

  return R * c;
}

function calculateLineLength(coordinates) {
  let total = 0;
  for (let i = 1; i < coordinates.length; i++) {
    total += calculateDistance(coordinates[i - 1], coordinates[i]);
  }
  return total;
}

function pointAtChainage(coordinates, targetDistance) {
  let accumulated = 0;
  for (let i = 1; i < coordinates.length; i++) {
    const segmentLength = calculateDistance(coordinates[i - 1], coordinates[i]);
    if (accumulated + segmentLength >= targetDistance) {
      const fraction = (targetDistance - accumulated) / segmentLength;
      return [
        coordinates[i - 1][0] + (coordinates[i][0] - coordinates[i - 1][0]) * fraction,
        coordinates[i - 1][1] + (coordinates[i][1] - coordinates[i - 1][1]) * fraction,
      ];
    }
    accumulated += segmentLength;
  }
  return coordinates[coordinates.length - 1];
}

function splitRoadSegments(road, segmentLengthM) {
  const segments = [];
  const totalLength = road.lengthM;
  let chainage = 0;
  let segmentIndex = 0;

  while (chainage < totalLength) {
    const start = chainage;
    const end = Math.min(chainage + segmentLengthM, totalLength);
    const startPoint = pointAtChainage(road.geometry.coordinates, start);
    const endPoint = pointAtChainage(road.geometry.coordinates, end);

    segments.push({
      roadId: road.id,
      roadName: road.name,
      chainageStartM: start,
      chainageEndM: end,
      lengthM: end - start,
      startPoint: { type: 'Point', coordinates: startPoint },
      endPoint: { type: 'Point', coordinates: endPoint },
      geometry: { type: 'LineString', coordinates: [startPoint, endPoint] },
    });

    chainage = end;
    segmentIndex++;
  }

  return segments;
}

function assessPriority(params) {
  const { type, depthMm, trafficExposure, vulnerableContext, growthScore, ageDays } = params;

  let severityScore = 0;
  let priority = 'low';

  // Severity calculation
  if (type === 'pothole') {
    if (depthMm >= 60) severityScore = 90;
    else if (depthMm >= 40) severityScore = 70;
    else if (depthMm >= 25) severityScore = 50;
    else severityScore = 30;
  } else if (type === 'alligator_crack') {
    severityScore = 75;
  } else if (type === 'longitudinal_crack') {
    severityScore = 45;
  } else {
    severityScore = 40;
  }

  const contextScore = (trafficExposure + vulnerableContext + growthScore) / 3;
  const finalScore = severityScore * 0.6 + contextScore * 0.3 + Math.min(ageDays * 2, 20) * 0.1;

  if (finalScore >= 80) {
    priority = 'critical';
  } else if (finalScore >= 60) {
    priority = 'high';
  } else if (finalScore >= 40) {
    priority = 'medium';
  } else {
    priority = 'low';
  }

  const severity = finalScore >= 70 ? 'major' : finalScore >= 50 ? 'moderate' : 'minor';

  return { priority, severity, score: Math.round(finalScore) };
}

async function seedEnhancedData() {
  const uri = process.env.DATABASE_URL || process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017';
  const dbName = uri.includes('mongodb://') ? 'roadwatch' : uri.match(/\.net\/([^?]*)/)?.[1] || 'roadwatch';
  
  console.log('🔗 Connecting to MongoDB...');
  console.log(`   Database: ${dbName}`);
  
  const client = new MongoClient(uri, {
    serverSelectionTimeoutMS: 5000,
  });

  try {
    await client.connect();
    console.log('✅ Connected to MongoDB');

    const db = client.db(dbName);

    // Check if tenant exists
    const tenant = await db.collection('tenants').findOne({ id: DEMO_TENANT });
    if (!tenant) {
      console.log('⚠️  Demo tenant not found. Run the main application first to initialize.');
      return;
    }

    console.log('\n📍 Adding Enhanced Road Data...\n');

    const stamp = new Date().toISOString();

    // Enhanced road specifications including Dighi-Charholi area
    const roadSpecs = [
      {
        name: 'Dighi-Charholi Road',
        code: 'PCMC-DIG-001',
        region: 'Pimpri-Chinchwad',
        owner: 'PCMC Roads Division',
        surface: 'Asphalt',
        coordinates: [
          [73.9122, 18.6823], // Dighi
          [73.9145, 18.6845],
          [73.9178, 18.6878],
          [73.9212, 18.6912],
          [73.9245, 18.6945], // Charholi
        ],
      },
      {
        name: 'Pune-Nashik Highway (Dighi Section)',
        code: 'NH-60-DIG',
        region: 'Pimpri-Chinchwad',
        owner: 'National Highways Authority',
        surface: 'Concrete',
        coordinates: [
          [73.9089, 18.6798],
          [73.9112, 18.6834],
          [73.9145, 18.6867],
          [73.9189, 18.6901],
        ],
      },
      {
        name: 'Charholi Link Road',
        code: 'PCMC-CHA-002',
        region: 'Pimpri-Chinchwad',
        owner: 'PCMC Roads Division',
        surface: 'Asphalt',
        coordinates: [
          [73.9234, 18.6956],
          [73.9256, 18.6978],
          [73.9289, 18.6998],
          [73.9312, 18.7012],
        ],
      },
      {
        name: 'Moshi-Dighi Internal Road',
        code: 'PCMC-MDI-003',
        region: 'Pimpri-Chinchwad',
        owner: 'PCMC Roads Division',
        surface: 'Asphalt',
        coordinates: [
          [73.9067, 18.6756],
          [73.9089, 18.6789],
          [73.9112, 18.6812],
          [73.9134, 18.6834],
        ],
      },
      {
        name: 'Alandi Road Connector',
        code: 'PCMC-ALA-004',
        region: 'Pimpri-Chinchwad',
        owner: 'PCMC Roads Division',
        surface: 'Asphalt',
        coordinates: [
          [73.9178, 18.6923],
          [73.9201, 18.6945],
          [73.9234, 18.6967],
          [73.9267, 18.6989],
        ],
      },
      {
        name: 'Industrial Zone Access Road',
        code: 'PCMC-IND-005',
        region: 'Pimpri-Chinchwad',
        owner: 'MIDC',
        surface: 'Concrete',
        coordinates: [
          [73.9145, 18.6756],
          [73.9167, 18.6778],
          [73.9189, 18.6801],
          [73.9212, 18.6823],
        ],
      },
      {
        name: 'Thergaon-Charholi Bypass',
        code: 'PCMC-TCB-006',
        region: 'Pimpri-Chinchwad',
        owner: 'PCMC Roads Division',
        surface: 'Asphalt',
        coordinates: [
          [73.9023, 18.6689],
          [73.9067, 18.6734],
          [73.9112, 18.6778],
          [73.9156, 18.6823],
        ],
      },
      {
        name: 'Rahatani Link Road',
        code: 'PCMC-RAH-007',
        region: 'Pimpri-Chinchwad',
        owner: 'PCMC Roads Division',
        surface: 'Asphalt',
        coordinates: [
          [73.9312, 18.6645],
          [73.9289, 18.6689],
          [73.9267, 18.6734],
          [73.9245, 18.6778],
        ],
      },
      {
        name: 'Wakad-Charholi Road',
        code: 'PCMC-WCR-008',
        region: 'Pimpri-Chinchwad',
        owner: 'PCMC Roads Division',
        surface: 'Asphalt',
        coordinates: [
          [73.9389, 18.6567],
          [73.9356, 18.6612],
          [73.9323, 18.6656],
          [73.9289, 18.6701],
        ],
      },
      {
        name: 'Bhosari-Dighi Road',
        code: 'PCMC-BDR-009',
        region: 'Pimpri-Chinchwad',
        owner: 'PCMC Roads Division',
        surface: 'Asphalt',
        coordinates: [
          [73.8456, 18.6445],
          [73.8678, 18.6556],
          [73.8912, 18.6678],
          [73.9089, 18.6789],
        ],
      },
    ];

    const roads = [];
    const segments = [];
    let roadIndex = 100;

    for (const spec of roadSpecs) {
      const roadId = fixed(2, roadIndex++);
      const road = {
        id: roadId,
        name: spec.name,
        code: spec.code,
        region: spec.region,
        owner: spec.owner,
        surface: spec.surface,
        geometry: {
          type: 'LineString',
          coordinates: spec.coordinates,
        },
        lengthM: 0,
        version: 1,
        updatedAt: stamp,
      };

      road.lengthM = calculateLineLength(road.geometry.coordinates);

      const result = await db.collection('roads').updateOne(
        { tenant_id: DEMO_TENANT, id: road.id },
        { $setOnInsert: { id: road.id, tenant_id: DEMO_TENANT, data: road } },
        { upsert: true }
      );

      if (result.upsertedCount > 0) {
        console.log(`✅ Added road: ${road.name} (${road.lengthM.toFixed(0)}m)`);
      } else {
        console.log(`ℹ️  Road exists: ${road.name}`);
      }

      roads.push(road);

      // Create segments
      const roadSegments = splitRoadSegments(road, 100);
      let segmentIndex = roadIndex * 100;

      for (const segment of roadSegments) {
        const segmentId = fixed(3, segmentIndex++);
        const segmentData = {
          ...segment,
          id: segmentId,
          coveragePct: 100,
          lastSurveyAt: stamp,
        };

        await db.collection('segments').updateOne(
          { tenant_id: DEMO_TENANT, id: segmentId },
          {
            $setOnInsert: {
              id: segmentId,
              tenant_id: DEMO_TENANT,
              road_id: roadId,
              data: segmentData,
            },
          },
          { upsert: true }
        );

        segments.push({ ...segmentData, roadId });
      }
    }

    console.log(`\n📊 Total roads: ${roads.length}`);
    console.log(`📊 Total segments: ${segments.length}\n`);

    // Add devices
    console.log('🚗 Adding Survey Devices...\n');

    const devices = [
      {
        id: fixed(4, 100),
        name: 'PCMC Survey Vehicle SV-01',
        kind: 'vehicle',
        status: 'active',
        vehiclePlate: 'MH-14-DG-5001',
        cameraModel: 'GoPro Hero 11 Stereo Rig',
        lastSeenAt: stamp,
        latitude: 18.6823,
        longitude: 73.9122,
        calibrationStatus: 'valid',
        uploadBacklog: 0,
      },
      {
        id: fixed(4, 101),
        name: 'PCMC Survey Vehicle SV-02',
        kind: 'vehicle',
        status: 'active',
        vehiclePlate: 'MH-14-CH-6002',
        cameraModel: 'Samsung Galaxy S23 Ultra',
        lastSeenAt: stamp,
        latitude: 18.6945,
        longitude: 73.9245,
        calibrationStatus: 'valid',
        uploadBacklog: 0,
      },
      {
        id: fixed(4, 102),
        name: 'Dighi Junction CCTV-01',
        kind: 'cctv',
        status: 'active',
        vehiclePlate: null,
        cameraModel: 'Hikvision DS-2CD2T85G1',
        lastSeenAt: stamp,
        latitude: 18.6845,
        longitude: 73.9145,
        calibrationStatus: 'valid',
        uploadBacklog: 0,
      },
      {
        id: fixed(4, 103),
        name: 'Charholi Junction CCTV-02',
        kind: 'cctv',
        status: 'active',
        vehiclePlate: null,
        cameraModel: 'Hikvision DS-2CD2T85G1',
        lastSeenAt: stamp,
        latitude: 18.6967,
        longitude: 73.9234,
        calibrationStatus: 'valid',
        uploadBacklog: 0,
      },
    ];

    for (const device of devices) {
      const result = await db.collection('devices').updateOne(
        { tenant_id: DEMO_TENANT, id: device.id },
        { $setOnInsert: { id: device.id, tenant_id: DEMO_TENANT, token_hash: null, data: device } },
        { upsert: true }
      );

      if (result.upsertedCount > 0) {
        console.log(`✅ Added device: ${device.name}`);
      }
    }

    // Add survey sessions
    console.log('\n📹 Adding Survey Sessions...\n');

    const surveys = [
      {
        id: fixed(5, 100),
        name: 'Dighi-Charholi Road Survey - December 2026',
        deviceId: devices[0].id,
        status: 'completed',
        startedAt: '2026-12-01T06:00:00Z',
        completedAt: '2026-12-01T09:30:00Z',
        roadIds: roads.slice(0, 5).map((r) => r.id),
        framesProcessed: 1245,
        defectsDetected: 28,
        distanceKm: 15.6,
      },
      {
        id: fixed(5, 101),
        name: 'Pimpri-Chinchwad Zone Survey - December 2026',
        deviceId: devices[1].id,
        status: 'completed',
        startedAt: '2026-12-15T07:00:00Z',
        completedAt: '2026-12-15T11:00:00Z',
        roadIds: roads.slice(5, 10).map((r) => r.id),
        framesProcessed: 2156,
        defectsDetected: 42,
        distanceKm: 22.3,
      },
    ];

    for (const survey of surveys) {
      const result = await db.collection('surveys').updateOne(
        { tenant_id: DEMO_TENANT, id: survey.id },
        {
          $setOnInsert: {
            id: survey.id,
            tenant_id: DEMO_TENANT,
            device_id: survey.deviceId,
            data: survey,
          },
        },
        { upsert: true }
      );

      if (result.upsertedCount > 0) {
        console.log(`✅ Added survey: ${survey.name}`);
      }
    }

    // Add comprehensive pothole detections
    console.log('\n🕳️  Adding Pothole Detections...\n');

    const damageTypes = [
      'pothole',
      'longitudinal_crack',
      'alligator_crack',
      'transverse_crack',
      'edge_break',
      'patch_deterioration',
      'raveling',
      'surface_deformation',
    ];

    const defects = [];
    let defectIndex = 1000;

    // Create realistic defects for each road
    for (let roadIdx = 0; roadIdx < roads.length; roadIdx++) {
      const road = roads[roadIdx];
      const defectCount = 3 + Math.floor(Math.random() * 5); // 3-7 defects per road

      for (let i = 0; i < defectCount; i++) {
        const type = damageTypes[Math.floor(Math.random() * damageTypes.length)];
        const distance = road.lengthM * (0.1 + Math.random() * 0.8);
        const position = pointAtChainage(road.geometry.coordinates, distance);

        // Realistic measurements based on damage type
        let length, width, depth, area;
        let confidence = 0.7 + Math.random() * 0.25; // 70-95% confidence

        if (type === 'pothole') {
          length = 0.3 + Math.random() * 1.2; // 0.3-1.5m
          width = 0.2 + Math.random() * 0.8; // 0.2-1.0m
          depth = 15 + Math.random() * 85; // 15-100mm
          area = length * width;
        } else if (type.includes('crack')) {
          length = 1.0 + Math.random() * 4.0; // 1-5m
          width = 0.01 + Math.random() * 0.09; // 10-100mm
          depth = 5 + Math.random() * 20; // 5-25mm
          area = null;
        } else {
          length = 0.5 + Math.random() * 2.0;
          width = 0.3 + Math.random() * 1.0;
          depth = null;
          area = null;
        }

        const trafficExposure = road.code.includes('NH') ? 95 : 60 + Math.random() * 30;
        const vulnerableContext = road.name.includes('School') || road.name.includes('Hospital') ? 100 : 40 + Math.random() * 40;
        const growthScore = 40 + Math.random() * 40;
        const ageDays = Math.floor(Math.random() * 30);

        const assessment = assessPriority({
          type,
          depthMm: depth,
          trafficExposure,
          vulnerableContext,
          growthScore,
          ageDays,
        });

        const statusRoll = Math.random();
        let status;
        if (statusRoll < 0.2) status = 'candidate';
        else if (statusRoll < 0.6) status = 'confirmed';
        else if (statusRoll < 0.85) status = 'assigned';
        else status = 'closed';

        const segmentMatch = segments.find(
          (s) =>
            s.roadId === road.id &&
            s.chainageStartM <= distance &&
            s.chainageEndM >= distance
        );

        const observedDate = new Date(Date.now() - ageDays * 24 * 60 * 60 * 1000);

        const defect = {
          id: fixed(6, defectIndex++),
          code: `DEMO-${String(defectIndex).padStart(5, '0')}`,
          roadId: road.id,
          roadName: road.name,
          segmentId: segmentMatch?.id || null,
          type,
          status,
          priority: assessment.priority,
          severity: assessment.severity,
          latitude: position[1],
          longitude: position[0],
          locationAccuracyM: type === 'pothole' ? 2.5 : 5.0,
          chainageM: distance,
          description: `${type.replace(/_/g, ' ').replace(/\b\w/g, l => l.toUpperCase())} detected on ${road.name}. ${status === 'closed' ? 'Repair completed and verified.' : 'Requires maintenance attention.'}`,
          length: length
            ? { value: length, unit: 'm', method: 'ai_detection', validated: false }
            : { value: null, unit: 'm', method: null, validated: false, reason: 'Not applicable for this damage type' },
          width: width
            ? { value: width, unit: 'm', method: 'ai_detection', validated: false }
            : { value: null, unit: 'm', method: null, validated: false, reason: 'Not applicable for this damage type' },
          depth: depth
            ? { value: depth, unit: 'mm', method: 'ai_estimation', validated: false }
            : { value: null, unit: 'mm', method: null, validated: false, reason: 'Depth not measurable from image' },
          area: area
            ? { value: area, unit: 'm2', method: 'calculated', validated: false }
            : { value: null, unit: 'm2', method: null, validated: false, reason: 'Area calculation not applicable' },
          confidence: Math.round(confidence * 100) / 100,
          source: 'ai_detection',
          observedAt: observedDate.toISOString(),
          updatedAt: stamp,
          version: 1,
          evidence: [],
          assessment,
        };

        defects.push(defect);

        const result = await db.collection('defects').updateOne(
          { tenant_id: DEMO_TENANT, id: defect.id },
          {
            $setOnInsert: {
              id: defect.id,
              tenant_id: DEMO_TENANT,
              road_id: road.id,
              segment_id: defect.segmentId,
              version: 1,
              data: defect,
              location: {
                type: 'Point',
                coordinates: [defect.longitude, defect.latitude],
              },
            },
          },
          { upsert: true }
        );

        if (result.upsertedCount > 0) {
          const severityLabel =
            assessment.priority === 'critical'
              ? '🔴'
              : assessment.priority === 'high'
                ? '🟠'
                : assessment.priority === 'medium'
                  ? '🟡'
                  : '🟢';
          console.log(
            `${severityLabel} ${defect.code}: ${type} on ${road.name.substring(0, 25)} - ${assessment.priority} priority`
          );
        }
      }
    }

    console.log(`\n📊 Total defects added: ${defects.filter(d => d.id.startsWith('00000006')).length}`);

    // Add work orders for defects that need repair
    console.log('\n📋 Adding Work Orders...\n');

    const criticalDefects = defects.filter(
      (d) => d.priority === 'critical' && d.status === 'confirmed'
    );
    const highDefects = defects.filter((d) => d.priority === 'high' && d.status === 'confirmed');

    const workOrders = [];
    let orderIndex = 100;

    if (criticalDefects.length > 0) {
      const order = {
        id: fixed(7, orderIndex++),
        code: `WO-CRIT-${orderIndex}`,
        defectIds: criticalDefects.slice(0, 5).map((d) => d.id),
        crew: 'Emergency Response Team',
        description: 'Critical potholes requiring immediate repair - Dighi-Charholi area',
        status: 'assigned',
        dueAt: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString(), // Tomorrow
        createdAt: stamp,
        updatedAt: stamp,
        version: 1,
        notes: 'High priority - safety hazard',
      };

      await db.collection('work_orders').updateOne(
        { tenant_id: DEMO_TENANT, id: order.id },
        { $setOnInsert: { id: order.id, tenant_id: DEMO_TENANT, version: 1, data: order } },
        { upsert: true }
      );

      for (const defectId of order.defectIds) {
        await db.collection('work_order_defects').updateOne(
          { tenant_id: DEMO_TENANT, work_order_id: order.id, defect_id: defectId },
          {
            $setOnInsert: { tenant_id: DEMO_TENANT, work_order_id: order.id, defect_id: defectId },
          },
          { upsert: true }
        );
      }

      workOrders.push(order);
      console.log(`✅ Created: ${order.code} (${order.defectIds.length} critical defects)`);
    }

    if (highDefects.length > 0) {
      const order = {
        id: fixed(7, orderIndex++),
        code: `WO-HIGH-${orderIndex}`,
        defectIds: highDefects.slice(0, 8).map((d) => d.id),
        crew: 'Maintenance Team Alpha',
        description: 'High priority defects - scheduled maintenance',
        status: 'pending',
        dueAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString(), // Next week
        createdAt: stamp,
        updatedAt: stamp,
        version: 1,
        notes: 'Routine maintenance cycle',
      };

      await db.collection('work_orders').updateOne(
        { tenant_id: DEMO_TENANT, id: order.id },
        { $setOnInsert: { id: order.id, tenant_id: DEMO_TENANT, version: 1, data: order } },
        { upsert: true }
      );

      for (const defectId of order.defectIds) {
        await db.collection('work_order_defects').updateOne(
          { tenant_id: DEMO_TENANT, work_order_id: order.id, defect_id: defectId },
          {
            $setOnInsert: { tenant_id: DEMO_TENANT, work_order_id: order.id, defect_id: defectId },
          },
          { upsert: true }
        );
      }

      workOrders.push(order);
      console.log(`✅ Created: ${order.code} (${order.defectIds.length} high priority defects)`);
    }

    // Add audit log entry
    await db.collection('audit').updateOne(
      { id: fixed(8, 100) },
      {
        $setOnInsert: {
          id: fixed(8, 100),
          tenant_id: DEMO_TENANT,
          actor: 'System',
          action: 'enhanced_seed.completed',
          entity_type: 'database',
          entity_id: DEMO_TENANT,
          details: {
            message: 'Enhanced demo data seeded - Dighi-Charholi area',
            roads: roads.length,
            segments: segments.length,
            defects: defects.length,
            workOrders: workOrders.length,
          },
          created_at: new Date(),
        },
      },
      { upsert: true }
    );

    // Final statistics
    console.log('\n' + '='.repeat(60));
    console.log('✅ ENHANCED SEED COMPLETED');
    console.log('='.repeat(60));

    const stats = {
      roads: await db.collection('roads').countDocuments({ tenant_id: DEMO_TENANT }),
      segments: await db.collection('segments').countDocuments({ tenant_id: DEMO_TENANT }),
      devices: await db.collection('devices').countDocuments({ tenant_id: DEMO_TENANT }),
      surveys: await db.collection('surveys').countDocuments({ tenant_id: DEMO_TENANT }),
      defects: await db.collection('defects').countDocuments({ tenant_id: DEMO_TENANT }),
      workOrders: await db.collection('work_orders').countDocuments({ tenant_id: DEMO_TENANT }),
    };

    console.log('\n📊 Database Statistics:');
    console.log(`   Roads: ${stats.roads}`);
    console.log(`   Segments: ${stats.segments}`);
    console.log(`   Devices: ${stats.devices}`);
    console.log(`   Surveys: ${stats.surveys}`);
    console.log(`   Defects: ${stats.defects}`);
    console.log(`   Work Orders: ${stats.workOrders}`);

    const severityCounts = await db
      .collection('defects')
      .aggregate([
        { $match: { tenant_id: DEMO_TENANT } },
        {
          $group: {
            _id: '$data.priority',
            count: { $sum: 1 },
          },
        },
      ])
      .toArray();

    console.log('\n🎯 Defects by Priority:');
    for (const item of severityCounts) {
      const icon =
        item._id === 'critical'
          ? '🔴'
          : item._id === 'high'
            ? '🟠'
            : item._id === 'medium'
              ? '🟡'
              : '🟢';
      console.log(`   ${icon} ${item._id}: ${item.count}`);
    }

    console.log('\n✅ All data successfully seeded!');
    console.log('   Ready to test APIs and frontend\n');
  } catch (error) {
    console.error('❌ Error:', error.message);
    throw error;
  } finally {
    await client.close();
  }
}

// Run the seed
seedEnhancedData().catch((err) => {
  console.error('Fatal error:', err);
  process.exit(1);
});
