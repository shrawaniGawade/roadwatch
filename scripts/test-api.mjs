#!/usr/bin/env node

/**
 * API Integration Test Script
 * Tests all major endpoints with the seeded data
 */

const API_BASE = process.env.API_URL || 'http://127.0.0.1:3001';

async function testAPI() {
  console.log('🧪 Testing RoadWatch API\n');
  console.log(`📡 API Base URL: ${API_BASE}\n`);

  const results = {
    passed: 0,
    failed: 0,
    tests: [],
  };

  async function test(name, fn) {
    try {
      await fn();
      results.passed++;
      results.tests.push({ name, status: 'PASS' });
      console.log(`✅ ${name}`);
    } catch (error) {
      results.failed++;
      results.tests.push({ name, status: 'FAIL', error: error.message });
      console.log(`❌ ${name}`);
      console.log(`   Error: ${error.message}`);
    }
  }

  // Test 1: Health check
  await test('Health Check', async () => {
    const res = await fetch(`${API_BASE}/health`);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    if (data.status !== 'ok') throw new Error('Health check failed');
  });

  // Test 2: Get all roads
  await test('GET /roads - Fetch all roads', async () => {
    const res = await fetch(`${API_BASE}/roads`);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    if (!Array.isArray(data)) throw new Error('Expected array');
    if (data.length < 10) throw new Error(`Expected at least 10 roads, got ${data.length}`);
    console.log(`   Found ${data.length} roads`);
  });

  // Test 3: Get road segments
  await test('GET /segments - Fetch road segments', async () => {
    const res = await fetch(`${API_BASE}/segments`);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    if (!Array.isArray(data)) throw new Error('Expected array');
    if (data.length < 100) throw new Error(`Expected at least 100 segments, got ${data.length}`);
    console.log(`   Found ${data.length} segments`);
  });

  // Test 4: Get all defects (potholes)
  await test('GET /defects - Fetch all defects', async () => {
    const res = await fetch(`${API_BASE}/defects`);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    if (!Array.isArray(data)) throw new Error('Expected array');
    if (data.length < 50) throw new Error(`Expected at least 50 defects, got ${data.length}`);
    console.log(`   Found ${data.length} defects`);
  });

  // Test 5: Get defects by priority
  await test('GET /defects?priority=critical - Filter by priority', async () => {
    const res = await fetch(`${API_BASE}/defects?priority=critical`);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    if (!Array.isArray(data)) throw new Error('Expected array');
    console.log(`   Found ${data.length} critical defects`);
  });

  // Test 6: Get dashboard statistics
  await test('GET /dashboard/statistics - Dashboard stats', async () => {
    const res = await fetch(`${API_BASE}/dashboard/statistics`);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    if (!data.roads) throw new Error('Missing roads count');
    if (!data.defects) throw new Error('Missing defects count');
    console.log(`   Roads: ${data.roads.total}, Defects: ${data.defects.total}`);
  });

  // Test 7: Get devices
  await test('GET /devices - Fetch survey devices', async () => {
    const res = await fetch(`${API_BASE}/devices`);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    if (!Array.isArray(data)) throw new Error('Expected array');
    if (data.length < 4) throw new Error(`Expected at least 4 devices, got ${data.length}`);
    console.log(`   Found ${data.length} devices`);
  });

  // Test 8: Get surveys
  await test('GET /surveys - Fetch survey sessions', async () => {
    const res = await fetch(`${API_BASE}/surveys`);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    if (!Array.isArray(data)) throw new Error('Expected array');
    if (data.length < 2) throw new Error(`Expected at least 2 surveys, got ${data.length}`);
    console.log(`   Found ${data.length} surveys`);
  });

  // Test 9: Get work orders
  await test('GET /work-orders - Fetch work orders', async () => {
    const res = await fetch(`${API_BASE}/work-orders`);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    if (!Array.isArray(data)) throw new Error('Expected array');
    console.log(`   Found ${data.length} work orders`);
  });

  // Test 10: Get defect by ID
  await test('GET /defects/:id - Fetch single defect', async () => {
    // First get a defect ID
    const listRes = await fetch(`${API_BASE}/defects`);
    const defects = await listRes.json();
    if (defects.length === 0) throw new Error('No defects to test with');

    const defectId = defects[0].id;
    const res = await fetch(`${API_BASE}/defects/${defectId}`);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    if (data.id !== defectId) throw new Error('ID mismatch');
    console.log(`   Defect: ${data.code} - ${data.type}`);
  });

  // Test 11: Get road by ID
  await test('GET /roads/:id - Fetch single road', async () => {
    const listRes = await fetch(`${API_BASE}/roads`);
    const roads = await listRes.json();
    if (roads.length === 0) throw new Error('No roads to test with');

    const roadId = roads[0].id;
    const res = await fetch(`${API_BASE}/roads/${roadId}`);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    if (data.id !== roadId) throw new Error('ID mismatch');
    console.log(`   Road: ${data.name}`);
  });

  // Test 12: Get defects by road
  await test('GET /defects?roadId=... - Filter by road', async () => {
    const roadsRes = await fetch(`${API_BASE}/roads`);
    const roads = await roadsRes.json();
    if (roads.length === 0) throw new Error('No roads to test with');

    const roadId = roads[0].id;
    const res = await fetch(`${API_BASE}/defects?roadId=${roadId}`);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    if (!Array.isArray(data)) throw new Error('Expected array');
    console.log(`   Found ${data.length} defects on this road`);
  });

  // Summary
  console.log('\n' + '='.repeat(60));
  console.log('📊 TEST SUMMARY');
  console.log('='.repeat(60));
  console.log(`✅ Passed: ${results.passed}`);
  console.log(`❌ Failed: ${results.failed}`);
  console.log(`📈 Total: ${results.passed + results.failed}`);
  console.log(`🎯 Success Rate: ${((results.passed / (results.passed + results.failed)) * 100).toFixed(1)}%`);

  if (results.failed > 0) {
    console.log('\n❌ Failed Tests:');
    results.tests
      .filter((t) => t.status === 'FAIL')
      .forEach((t) => {
        console.log(`   - ${t.name}: ${t.error}`);
      });
    process.exit(1);
  } else {
    console.log('\n✅ All tests passed!');
  }
}

// Wait for API to be ready
async function waitForAPI(maxAttempts = 30) {
  console.log('⏳ Waiting for API to be ready...\n');
  for (let i = 0; i < maxAttempts; i++) {
    try {
      const res = await fetch(`${API_BASE}/health`, { signal: AbortSignal.timeout(2000) });
      if (res.ok) {
        console.log('✅ API is ready!\n');
        return true;
      }
    } catch (error) {
      // Ignore connection errors
    }
    await new Promise((resolve) => setTimeout(resolve, 1000));
    process.stdout.write('.');
  }
  console.log('\n❌ API did not become ready in time');
  process.exit(1);
}

// Run tests
waitForAPI()
  .then(() => testAPI())
  .catch((err) => {
    console.error('Fatal error:', err);
    process.exit(1);
  });
