import { MongoClient } from 'mongodb';
const client = new MongoClient('mongodb://127.0.0.1:27017');
await client.connect();
const docs = await client.db('roadwatch').collection('defects').find(
  { tenant_id: '00000000-0000-4000-8000-000000000001', 'data.code': { $regex: '^DEMO-' } },
  { projection: { 'data.assessment': 1, 'data.code': 1 } }
).limit(3).toArray();
docs.forEach(d => console.log(d.data.code, JSON.stringify(d.data.assessment)));
await client.close();
