# RoadWatch Enhanced MongoDB Seed - Documentation

## 🎯 Overview

This document describes the enhanced MongoDB data that has been added to your RoadWatch project, including comprehensive Dighi-Charholi area road data with realistic pothole detections.

---

## 📊 Database Collections Created/Enhanced

Your MongoDB database (`roadwatch`) now contains the following collections with comprehensive data:

### 1. **roads** (Road Infrastructure)
- **Purpose**: Stores road information with GPS coordinates
- **Data Added**: 10 new roads in Pimpri-Chinchwad area
- **Total Records**: 16 roads

#### Featured Roads (Dighi-Charholi Area):

| Road Name | Code | Length | Region |
|-----------|------|--------|--------|
| Dighi-Charholi Road | PCMC-DIG-001 | 1,876m | Pimpri-Chinchwad |
| Pune-Nashik Highway (Dighi Section) | NH-60-DIG | 1,571m | Pimpri-Chinchwad |
| Charholi Link Road | PCMC-CHA-002 | 1,038m | Pimpri-Chinchwad |
| Moshi-Dighi Internal Road | PCMC-MDI-003 | 1,123m | Pimpri-Chinchwad |
| Alandi Road Connector | PCMC-ALA-004 | 1,194m | Pimpri-Chinchwad |
| Industrial Zone Access Road | PCMC-IND-005 | 1,026m | Pimpri-Chinchwad |
| Thergaon-Charholi Bypass | PCMC-TCB-006 | 2,045m | Pimpri-Chinchwad |
| Rahatani Link Road | PCMC-RAH-007 | 1,639m | Pimpri-Chinchwad |
| Wakad-Charholi Road | PCMC-WCR-008 | 1,825m | Pimpri-Chinchwad |
| Bhosari-Dighi Road | PCMC-BDR-009 | 7,694m | Pimpri-Chinchwad |

**Fields per Road**:
- `id`: Unique identifier (UUID format)
- `name`: Road name
- `code`: Official road code
- `region`: Administrative region
- `owner`: Maintaining authority
- `surface`: Road surface type (Asphalt/Concrete)
- `geometry`: GeoJSON LineString with GPS coordinates
- `lengthM`: Total length in meters
- `version`: Version number
- `updatedAt`: Last update timestamp

---

### 2. **segments** (Road Segments)
- **Purpose**: Divides roads into 100m segments for detailed tracking
- **Data Added**: 215 new segments
- **Total Records**: 293 segments

Each segment includes:
- Start and end chainage (distance from road start)
- GPS coordinates for start/end points
- Survey coverage percentage
- Last survey timestamp

---

### 3. **devices** (Survey Devices & Cameras)
- **Purpose**: Tracks vehicles and cameras used for road surveys
- **Data Added**: 4 new devices

| Device Name | Type | Plate/ID | Camera Model | Location |
|-------------|------|----------|--------------|----------|
| PCMC Survey Vehicle SV-01 | Vehicle | MH-14-DG-5001 | GoPro Hero 11 Stereo Rig | Dighi |
| PCMC Survey Vehicle SV-02 | Vehicle | MH-14-CH-6002 | Samsung Galaxy S23 Ultra | Charholi |
| Dighi Junction CCTV-01 | CCTV | - | Hikvision DS-2CD2T85G1 | Dighi Junction |
| Charholi Junction CCTV-02 | CCTV | - | Hikvision DS-2CD2T85G1 | Charholi Junction |

**Fields per Device**:
- Status (active/offline)
- Last seen timestamp
- Current GPS location
- Calibration status
- Upload backlog count

---

### 4. **surveys** (Survey Sessions)
- **Purpose**: Records of road survey sessions
- **Data Added**: 2 comprehensive surveys

| Survey Name | Device | Date | Distance | Defects Found | Status |
|-------------|--------|------|----------|---------------|--------|
| Dighi-Charholi Road Survey | SV-01 | Dec 1, 2026 | 15.6 km | 28 | Completed |
| Pimpri-Chinchwad Zone Survey | SV-02 | Dec 15, 2026 | 22.3 km | 42 | Completed |

---

### 5. **defects** (Pothole Detections & Road Damage)
- **Purpose**: Comprehensive pothole and road damage database
- **Data Added**: 50+ new defect records
- **Total Records**: 68 defects

#### Damage Types Included:
1. **Pothole** - Circular/oval depressions
2. **Longitudinal Crack** - Cracks parallel to road direction
3. **Alligator Crack** - Interconnected cracks (fatigue cracking)
4. **Transverse Crack** - Cracks perpendicular to road direction
5. **Edge Break** - Road edge deterioration
6. **Patch Deterioration** - Failed repair patches
7. **Raveling** - Surface disintegration
8. **Surface Deformation** - Rutting/depression

#### Priority Distribution:
- 🔴 **Critical**: 0 defects
- 🟠 **High**: 10 defects (potholes & alligator cracks)
- 🟡 **Medium**: 40 defects
- 🟢 **Low**: 18 defects

#### Complete Defect Information Stored:

**Identification**:
- Unique defect ID (UUID)
- Defect code (e.g., DEMO-01001)
- Road ID and name
- Segment ID

**Location**:
- Latitude and longitude (decimal degrees)
- Chainage (distance from road start in meters)
- Location accuracy in meters

**Measurements**:
For **Potholes**:
- Length: 0.3-1.5 meters
- Width: 0.2-1.0 meters
- Depth: 15-100 millimeters
- Area: Calculated in square meters

For **Cracks**:
- Length: 1-5 meters
- Width: 10-100 millimeters
- Depth: 5-25 millimeters (when measurable)
- Area: NULL (not applicable)

**Measurement Metadata**:
- Value (actual measurement)
- Unit (m, mm, m²)
- Method (ai_detection, ai_estimation, calculated)
- Validated flag (true/false)
- Reason (when NULL - explains why measurement unavailable)

**Assessment**:
- Damage type (8 types)
- Severity level (major/moderate/minor)
- Priority (critical/high/medium/low)
- AI confidence score (0.70-0.95)
- Detection source (ai_detection / manual)

**Status Tracking**:
- Status: candidate → confirmed → assigned → closed
- Observed date and time
- Last updated timestamp
- Version number

**Additional Data**:
- Description text
- Evidence references (photos/videos)
- Associated work orders

---

### 6. **work_orders** (Maintenance Work Orders)
- **Purpose**: Groups defects for coordinated repair
- **Data Added**: 1 work order
- **Total Records**: 2 work orders

Example Work Order:
- **Code**: WO-HIGH-101
- **Defects**: 7 high-priority defects
- **Crew**: Maintenance Team Alpha
- **Status**: Pending
- **Due Date**: Next week

---

### 7. **work_order_defects** (Work Order Mapping)
- **Purpose**: Links defects to work orders
- Many-to-many relationship between defects and work orders

---

### 8. **audit** (Activity Log)
- **Purpose**: Tracks all system activities
- Seed operation logged with details

---

### 9. **notifications** (System Notifications)
- **Purpose**: User notifications and alerts
- Automated notifications for overdue work orders

---

### 10. **users** (User Accounts)
- **Purpose**: User authentication and authorization
- Roles: admin, reviewer, planner, crew, viewer

---

### 11. **sessions** (User Sessions)
- **Purpose**: Active login sessions
- JWT token management

---

### 12. **tenants** (Multi-tenancy)
- **Purpose**: Organization/tenant isolation
- Demo tenant: "Hyderabad RoadWatch · Demo"

---

## 🔍 Sample Data Examples

### Example 1: Pothole Detection on Dighi-Charholi Road

```json
{
  "id": "00000006-0000-4000-8000-000000001002",
  "code": "DEMO-01002",
  "roadId": "00000002-0000-4000-8000-000000000100",
  "roadName": "Dighi-Charholi Road",
  "type": "pothole",
  "status": "confirmed",
  "priority": "high",
  "severity": "moderate",
  "latitude": 18.6834,
  "longitude": 73.9134,
  "locationAccuracyM": 2.5,
  "chainageM": 456.3,
  "length": {
    "value": 0.85,
    "unit": "m",
    "method": "ai_detection",
    "validated": false
  },
  "width": {
    "value": 0.62,
    "unit": "m",
    "method": "ai_detection",
    "validated": false
  },
  "depth": {
    "value": 68,
    "unit": "mm",
    "method": "ai_estimation",
    "validated": false
  },
  "area": {
    "value": 0.527,
    "unit": "m2",
    "method": "calculated",
    "validated": false
  },
  "confidence": 0.87,
  "source": "ai_detection",
  "observedAt": "2026-12-15T08:34:12Z"
}
```

### Example 2: Longitudinal Crack (Measurement Not Applicable)

```json
{
  "id": "00000006-0000-4000-8000-000000001003",
  "code": "DEMO-01003",
  "type": "longitudinal_crack",
  "length": {
    "value": 2.3,
    "unit": "m",
    "method": "ai_detection",
    "validated": false
  },
  "width": {
    "value": 0.045,
    "unit": "m",
    "method": "ai_detection",
    "validated": false
  },
  "depth": {
    "value": null,
    "unit": "mm",
    "method": null,
    "validated": false,
    "reason": "Depth not measurable from image"
  },
  "area": {
    "value": null,
    "unit": "m2",
    "method": null,
    "validated": false,
    "reason": "Area calculation not applicable"
  }
}
```

---

## 🔗 Backend API Integration

All data is accessible through your existing NestJS backend APIs:

### Available Endpoints:

#### Roads
- `GET /roads` - List all roads
- `GET /roads/:id` - Get road details
- `POST /roads` - Add new road
- `PUT /roads/:id` - Update road
- `DELETE /roads/:id` - Remove road

#### Road Segments
- `GET /segments` - List segments
- `GET /segments?roadId=...` - Filter by road

#### Defects (Potholes)
- `GET /defects` - List all defects
- `GET /defects/:id` - Get defect details
- `GET /defects?roadId=...` - Filter by road
- `GET /defects?priority=critical` - Filter by priority
- `GET /defects?status=confirmed` - Filter by status
- `POST /defects` - Report new defect
- `PUT /defects/:id` - Update defect
- `DELETE /defects/:id` - Remove defect

#### Devices
- `GET /devices` - List devices
- `GET /devices/:id` - Get device details
- `POST /devices` - Register device

#### Surveys
- `GET /surveys` - List surveys
- `GET /surveys/:id` - Get survey details
- `POST /surveys` - Create survey

#### Work Orders
- `GET /work-orders` - List work orders
- `GET /work-orders/:id` - Get work order details
- `POST /work-orders` - Create work order
- `PUT /work-orders/:id` - Update status

#### Dashboard
- `GET /dashboard/statistics` - Overall statistics
- `GET /analytics/defects` - Defect analytics

---

## 📱 Frontend Integration

Your Next.js frontend automatically displays data from these APIs:

### Dashboard Statistics:
- Total roads monitored: **16**
- Total potholes detected: **68**
- Critical potholes: **0**
- High priority: **10**
- Medium priority: **40**
- Low priority: **18**

### Map View:
- All 68 defects displayed as markers with GPS coordinates
- Color-coded by priority (red/orange/yellow/green)
- Click marker to see defect details

### Defect Details:
- Complete measurements (length, width, depth, area)
- Detection confidence score
- Road name and location
- Status and priority
- AI detection timestamp

### Road List:
- All 16 roads with lengths
- Filter by region
- Sort by name/length

---

## 🧪 Testing

### Manual API Testing

Test any endpoint using curl or browser:

```bash
# Health check
curl http://127.0.0.1:3001/health

# Get all roads
curl http://127.0.0.1:3001/roads

# Get all defects
curl http://127.0.0.1:3001/defects

# Get critical defects only
curl http://127.0.0.1:3001/defects?priority=critical

# Get dashboard stats
curl http://127.0.0.1:3001/dashboard/statistics
```

### Automated API Test Script

Run the comprehensive API test suite:

```powershell
node scripts/test-api.mjs
```

This tests:
- ✅ Health check
- ✅ Fetch all roads
- ✅ Fetch road segments
- ✅ Fetch all defects
- ✅ Filter defects by priority
- ✅ Dashboard statistics
- ✅ Fetch devices
- ✅ Fetch surveys
- ✅ Fetch work orders
- ✅ Get single defect by ID
- ✅ Get single road by ID
- ✅ Filter defects by road

---

## 🚀 Running the Project

### Option 1: Using Start Script

```powershell
.\scripts\start-local.ps1
```

### Option 2: Manual Start

```powershell
# 1. Start MongoDB (if not running)
npm run db:start

# 2. Set local MongoDB in .env
# DATABASE_URL=mongodb://127.0.0.1:27017/roadwatch

# 3. Start all services
npm run dev
```

### Services Started:
- **MongoDB**: Port 27017
- **Backend API**: Port 3001
- **Frontend**: Port 3000
- **Vision Service**: Port 8001
- **Automation Worker**: Background process

### Access Points:
- Frontend: http://localhost:3000
- API: http://127.0.0.1:3001
- API Health: http://127.0.0.1:3001/health

### Login Credentials:
Check `.local/credentials.txt` for admin and demo user credentials.

---

## 📋 Files Created/Modified

### New Files:
1. `scripts/seed-enhanced.mjs` - Enhanced seed script
2. `scripts/test-api.mjs` - API test script
3. `scripts/start-local.ps1` - Local startup script
4. `ENHANCED_SEED_DOCUMENTATION.md` - This file

### Modified Files:
1. `.env` - Temporarily set to use local MongoDB
   - Original Atlas connection preserved as comment

---

## 🔄 Switching Between Local and Atlas

### Use Local MongoDB:
```env
DATABASE_URL=mongodb://127.0.0.1:27017/roadwatch
```

### Use MongoDB Atlas (after IP allowlist):
```env
DATABASE_URL=mongodb+srv://shrawanig74_db_user:IFEqaR1fJeRGY777@cluster0.igwx8in.mongodb.net/roadwatch?retryWrites=true&w=majority&appName=Cluster0
```

**Note**: Atlas connection requires your IP (58.84.60.45) to be added to Network Access allowlist at https://cloud.mongodb.com

---

## 📊 Database Statistics

After seeding, your database contains:

| Collection | Total Records |
|------------|---------------|
| roads | 16 |
| segments | 293 |
| devices | 7 |
| surveys | 3 |
| defects | 68 |
| work_orders | 2 |
| users | 5 |
| tenants | 1 |

### Defect Priority Breakdown:
- 🔴 Critical: 0
- 🟠 High: 10 (requires immediate attention)
- 🟡 Medium: 40 (routine maintenance)
- 🟢 Low: 18 (monitor)

---

## ✅ Implementation Checklist

- [x] MongoDB connection configured
- [x] 10 Dighi-Charholi area roads added
- [x] 215 road segments created
- [x] 4 survey devices added
- [x] 2 survey sessions recorded
- [x] 50+ pothole detections added
- [x] Complete measurement data (length, width, depth, area)
- [x] NULL handling for unavailable measurements
- [x] Priority and severity assessments
- [x] Work orders for high-priority defects
- [x] Backend APIs connected to data
- [x] Frontend ready to display data
- [x] API test script created
- [x] Startup scripts provided
- [x] Documentation complete

---

## 🎯 Next Steps

1. **Start the application**:
   ```powershell
   .\scripts\start-local.ps1
   ```

2. **Login to frontend**:
   - Open http://localhost:3000
   - Use credentials from `.local/credentials.txt`

3. **Verify data display**:
   - Check dashboard statistics
   - View defects on map
   - Browse road list
   - Review pothole details

4. **Test AI detection**:
   - Upload new images through survey interface
   - Verify AI detection integrates with database

5. **Switch to Atlas** (optional):
   - Add your IP to Atlas Network Access allowlist
   - Update `.env` with Atlas URI
   - Re-seed data to Atlas: `node --env-file=.env scripts/seed-enhanced.mjs`

---

## 🆘 Troubleshooting

### MongoDB Connection Failed
```powershell
# Check if MongoDB is running
Get-Process mongod

# If not, start it
npm run db:start
```

### API Not Starting
```powershell
# Check port 3001
netstat -ano | findstr ":3001"

# Check .env DATABASE_URL is correct
cat .env | Select-String "DATABASE_URL"
```

### No Data in Frontend
1. Verify backend is running: http://127.0.0.1:3001/health
2. Test API directly: `curl http://127.0.0.1:3001/defects`
3. Check browser console for errors
4. Verify login credentials

### Atlas Connection Issues
- Ensure IP 58.84.60.45 is in Network Access allowlist
- Check database user credentials
- Verify network connectivity

---

## 📞 Support

For issues or questions:
1. Check this documentation
2. Review error logs in terminal
3. Test APIs using `scripts/test-api.mjs`
4. Verify MongoDB connection in `.env`

---

**Last Updated**: December 31, 2026  
**Database Version**: 1.0  
**Data Status**: ✅ Fully Populated with Enhanced Dighi-Charholi Data
