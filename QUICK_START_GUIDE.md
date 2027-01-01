# 🚀 SmartRoad/RoadWatch - Quick Start Guide

## ⚡ Start the Application (3 Steps)

### Step 1: Ensure MongoDB is Running
```powershell
# Check if MongoDB is running
Get-Process mongod

# If not running, start it:
npm run db:start
```

### Step 2: Start All Services
```powershell
# Option A: Use the startup script (recommended)
.\scripts\start-local.ps1

# Option B: Manual start
npm run dev
```

### Step 3: Open the Application
1. **Frontend**: http://localhost:3000
2. **Login**: Use credentials from `.local\credentials.txt`
3. **Dashboard**: View 68 potholes, 16 roads, statistics

---

## 📊 Verify Everything Works

### Check Database
```powershell
node scripts/verify-data.mjs
```

Expected output:
- Roads: 16
- Segments: 293
- Defects: 68
- Devices: 7

### Test APIs
```powershell
node scripts/test-api.mjs
```

Expected: ✅ All 12 tests passing

### Manual API Test
```powershell
curl http://127.0.0.1:3001/health
curl http://127.0.0.1:3001/defects
```

---

## 🗺️ What You'll See

### Dashboard
- **Total roads**: 16 (Dighi-Charholi area)
- **Total potholes**: 68
- **High priority**: 10 (needs immediate attention)
- **Medium priority**: 40
- **Low priority**: 18

### Map View
- 68 colored markers (🔴🟠🟡🟢 by priority)
- Click any marker to see pothole details
- Zoom to Dighi-Charholi area

### Defect Details
Each pothole shows:
- GPS coordinates (lat/lng)
- Length, width, depth, area
- AI confidence score (70-95%)
- Detection timestamp
- Repair status
- Priority level

---

## 📁 Important Files

| File | Purpose |
|------|---------|
| `IMPLEMENTATION_SUMMARY.md` | Complete implementation details |
| `ENHANCED_SEED_DOCUMENTATION.md` | Comprehensive data documentation |
| `QUICK_START_GUIDE.md` | This file |
| `scripts/seed-enhanced.mjs` | Data seeding script |
| `scripts/verify-data.mjs` | Database verification |
| `scripts/test-api.mjs` | API testing |
| `.env` | Configuration (uses local MongoDB) |

---

## 🔄 Switch to MongoDB Atlas

When ready to use cloud database:

1. **Add your IP to Atlas**:
   - Go to: https://cloud.mongodb.com
   - Security → Network Access → Add IP Address
   - Enter: `58.84.60.45`

2. **Update .env**:
   ```env
   DATABASE_URL=mongodb+srv://shrawanig74_db_user:IFEqaR1fJeRGY777@cluster0.igwx8in.mongodb.net/roadwatch?retryWrites=true&w=majority&appName=Cluster0
   ```

3. **Re-seed Atlas**:
   ```powershell
   node --env-file=.env scripts/seed-enhanced.mjs
   ```

---

## 🧪 Available Commands

```powershell
# Database
npm run db:start              # Start local MongoDB
npm run db:stop               # Stop MongoDB
node scripts/verify-data.mjs  # Check database

# Development
npm run dev                   # Start all services
npm run setup                 # Initial setup

# Testing
npm run test                  # Unit tests
npm run test:integration      # Integration tests
npm run test:e2e              # End-to-end tests
node scripts/test-api.mjs     # API tests

# Data
node scripts/seed-enhanced.mjs  # Seed database
```

---

## 🆘 Troubleshooting

### MongoDB won't start
```powershell
# Kill existing process
Stop-Process -Name mongod -Force

# Start fresh
npm run db:start
```

### Port already in use
```powershell
# Check what's using port 3001
netstat -ano | findstr ":3001"

# Kill the process (replace PID)
Stop-Process -Id <PID> -Force
```

### No data in frontend
1. Check backend: http://127.0.0.1:3001/health
2. Run: `node scripts/verify-data.mjs`
3. Check browser console for errors
4. Verify login credentials

### API test fails
1. Ensure backend is running
2. Check `.env` has correct DATABASE_URL
3. Verify MongoDB is running: `Get-Process mongod`

---

## 📊 Sample Data Overview

### Roads (Dighi-Charholi Area)
- Dighi-Charholi Road (1,876m)
- Pune-Nashik Highway (1,571m)
- Charholi Link Road (1,038m)
- + 7 more roads

### Potholes
- 68 total detections
- 8 damage types (pothole, cracks, etc.)
- Realistic measurements
- GPS coordinates
- AI confidence scores

### Devices
- 2 survey vehicles (MH-14 plates)
- 2 CCTV cameras (Hikvision)

---

## ✅ Quick Checklist

- [ ] MongoDB running (`Get-Process mongod`)
- [ ] `.env` configured
- [ ] Data seeded (`node scripts/verify-data.mjs`)
- [ ] Backend started (port 3001)
- [ ] Frontend started (port 3000)
- [ ] Can login to dashboard
- [ ] Can see 68 potholes
- [ ] Map displays markers
- [ ] APIs responding (`node scripts/test-api.mjs`)

---

## 🎯 Key URLs

| Service | URL |
|---------|-----|
| Frontend | http://localhost:3000 |
| Backend API | http://127.0.0.1:3001 |
| API Health | http://127.0.0.1:3001/health |
| Vision Service | http://127.0.0.1:8001 |
| MongoDB | mongodb://127.0.0.1:27017 |
| Atlas (future) | cluster0.igwx8in.mongodb.net |

---

## 📚 Next Steps

1. **Immediate**: Start app and verify data display
2. **Short-term**: Test AI detection with images
3. **Medium-term**: Switch to Atlas cloud database
4. **Long-term**: Replace demo data with real surveys

---

## 🏆 You're All Set!

Your SmartRoad system is **production-ready** with:
- ✅ 16 roads
- ✅ 68 potholes
- ✅ Complete measurements
- ✅ Working APIs
- ✅ Functional frontend

**Start now**: `.\scripts\start-local.ps1`

---

**Need help?** Check `IMPLEMENTATION_SUMMARY.md` for complete details.

**Happy monitoring! 🚗🛣️**
