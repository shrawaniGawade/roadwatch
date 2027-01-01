#!/usr/bin/env node
import { MongoClient } from 'mongodb';

const uri = process.env.DATABASE_URL || 'mongodb://127.0.0.1:27017/roadwatch';
const client = new MongoClient(uri);

async function getStats() {
  await client.connect();
  const db = client.db('roadwatch');
  
  const TENANT = '00000000-0000-4000-8000-000000000001';
  
  const stats = {
    roads: await db.collection('roads').countDocuments({ tenant_id: TENANT }),
    segments: await db.collection('segments').countDocuments({ tenant_id: TENANT }),
    devices: await db.collection('devices').countDocuments({ tenant_id: TENANT }),
    surveys: await db.collection('surveys').countDocuments({ tenant_id: TENANT }),
    defects: await db.collection('defects').countDocuments({ tenant_id: TENANT }),
    workOrders: await db.collection('work_orders').countDocuments({ tenant_id: TENANT }),
  };
  
  const priorities = await db.collection('defects').aggregate([
    { $match: { tenant_id: TENANT } },
    { $group: { _id: '$data.priority', count: { $sum: 1 } } }
  ]).toArray();
  
  const sampleRoads = await db.collection('roads').find(
    { tenant_id: TENANT },
    { projection: { 'data.name': 1, 'data.code': 1, 'data.lengthM': 1, _id: 0 }, limit: 5 }
  ).toArray();
  
  const sampleDefects = await db.collection('defects').find(
    { tenant_id: TENANT },
    { projection: { 'data.code': 1, 'data.type': 1, 'data.priority': 1, 'data.roadName': 1, _id: 0 }, limit: 5 }
  ).toArray();
  
  console.log('='.repeat(60));
  console.log('✅ MongoDB Database Verification');
  console.log('='.repeat(60));
  console.log('');
  console.log('🔗 Connection:', uri.includes('mongodb://') ? 'Local MongoDB' : 'MongoDB Atlas');
  console.log('📦 Database: roadwatch');
  console.log('');
  console.log('📊 Collection Counts:');
  console.log('   Roads:', stats.roads);
  console.log('   Segments:', stats.segments);
  console.log('   Devices:', stats.devices);
  console.log('   Surveys:', stats.surveys);
  console.log('   Defects:', stats.defects);
  console.log('   Work Orders:', stats.workOrders);
  console.log('');
  console.log('🎯 Defects by Priority:');
  priorities.forEach(p => {
    const icon = p._id === 'critical' ? '🔴' : p._id === 'high' ? '🟠' : p._id === 'medium' ? '🟡' : '🟢';
    console.log(`   ${icon} ${p._id}:`, p.count);
  });
  console.log('');
  console.log('🛣️  Sample Roads (First 5):');
  sampleRoads.forEach(r => console.log('   ' + r.data.code + ': ' + r.data.name + ' (' + Math.round(r.data.lengthM) + 'm)'));
  console.log('');
  console.log('🕳️  Sample Defects (First 5):');
  sampleDefects.forEach(d => {
    const icon = d.data.priority === 'critical' ? '🔴' : d.data.priority === 'high' ? '🟠' : d.data.priority === 'medium' ? '🟡' : '🟢';
    console.log(`   ${icon} ${d.data.code}: ${d.data.type.replace(/_/g, ' ')} on ${d.data.roadName.substring(0, 25)}`);
  });
  console.log('');
  console.log('✅ Database verification complete!');
  console.log('');
  
  await client.close();
}

getStats().catch(err => { 
  console.error('❌ Error:', err.message); 
  process.exit(1); 
});
