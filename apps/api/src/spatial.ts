import type { Db } from 'mongodb';

export type SpatialMode = 'mongodb_2dsphere' | 'local_approximation';

export async function initializeSpatial(db: Db): Promise<SpatialMode> {
  try {
    await Promise.all([
      db.collection('roads').createIndex({ 'data.geometry': '2dsphere' }),
      db.collection('segments').createIndex({ 'data.geometry': '2dsphere' }),
      db.collection('defects').createIndex({ location: '2dsphere' }),
    ]);

    const cursor = db
      .collection('defects')
      .find(
        {
          location: { $exists: false },
          'data.longitude': { $type: 'number' },
          'data.latitude': { $type: 'number' },
        },
        { projection: { _id: 1, 'data.longitude': 1, 'data.latitude': 1 } },
      );

    for await (const doc of cursor) {
      const lon = doc.data?.longitude;
      const lat = doc.data?.latitude;
      if (Number.isFinite(lon) && Number.isFinite(lat)) {
        await db.collection('defects').updateOne(
          { _id: doc._id },
          { $set: { location: { type: 'Point', coordinates: [lon, lat] } } },
        );
      }
    }

    return 'mongodb_2dsphere';
  } catch (error) {
    if (process.env.SPATIAL_REQUIRED === 'true') {
      throw new Error(
        `SPATIAL_REQUIRED=true but MongoDB 2dsphere index setup failed: ${(error as Error).message}`,
      );
    }
    return 'local_approximation';
  }
}
