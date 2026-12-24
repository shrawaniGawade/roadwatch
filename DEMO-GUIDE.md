# RoadWatch — demo guide (college review)

Everything below was **run and verified on this laptop** (8 Dec 2026).
Screenshots of every screen are in `docs/screenshots/` — keep that folder open as a
backup in case the laptop misbehaves.

---

## Start it (2 commands)

```powershell
cd C:\Users\shraw\OneDrive\Desktop\roadwatch
powershell -File .\start-demo.ps1
```

Wait for `RoadWatch demo is ready`, then open **http://localhost:3000**

| Field | Value |
|---|---|
| Email | `operator@roadwatch.local` |
| Password | see `.local\credentials.txt` |

First page load takes ~20 s (Next.js compiles). **Open it once before the session**
so the slow first load is already done.
Stop everything with `powershell -File .\stop-demo.ps1`.

> Close Chrome tabs / VS Code / PowerPoint before presenting — this laptop has
> 8 GB RAM and the servers get killed if memory runs out.

---

## The 9 screens

| Screen | What it shows |
|---|---|
| **Dashboard** (`/`) | 4 KPI cards, interactive map with priority markers + legend, inspection queue, coverage table, audit feed |
| **Report an issue** (`/report-issue`) | 3 steps: pick the road and click the map (or use the mock coordinate), take a photo, send. The model result opens as a pop-up |
| **Defect review** (`/defects`) | Search/filter, full evidence detail, measurements, confirm/reject workflow |
| **Road network** (`/roads`) | 6 roads, chainage segments, coverage, GeoJSON import |
| **Fleet & devices** (`/fleet`) | Device registry, calibration status, upload backlog |
| **Surveys & capture** (`/surveys`) | Camera capture, evidence upload (result opens as a pop-up), processing jobs |
| **Maintenance** (`/maintenance`) | Work orders, crew assignment, verified repairs |
| **Reports & analytics** (`/reports`) | 5 stat tiles, daily volume bar chart, resolved-vs-pending, defect-type donut, priority + severity bars, coverage bars, latest reports table, CSV/GeoJSON/JSON export |
| **Administration** (`/settings`) | Org settings, users, roles, audit trail |

---

## 7-minute demo script

1. **(30 s) Problem.** Road defects are reported ad-hoc: no evidence trail, no
   accountability that a repair actually happened. RoadWatch =
   **observe → review → repair → verify**.

2. **(1 min) Dashboard.** Point at the map: 6 roads, 14.9 km, 16 open defects
   colour-coded by priority. Click a marker → that defect opens. Mention the
   legend and that markers are *illustrative demo geometry, not an official map*.

3. **(1.5 min) Reports & analytics.** This is the strongest screen for an
   AI/ML review. Say: *"Every number here is computed from the database, not
   mocked."* Show the daily-volume chart, the defect-type donut, and the
   priority breakdown. Then click **Defect CSV** → file downloads. Say:
   *"Unknown measurements stay unknown — we never fill a missing depth with
   zero, because zero is a different measurement."*

4. **(1.5 min) Report an issue.** Pick a road, click **Use mock coordinate** (or click the
   road on the map), take or choose a photo, then **Send issue**. A pop-up opens with the
   model result: *No pothole detected*, *This is not a road image* (only when the pipeline
   says so), or the list of detections. Then say the honest line below.

5. **(1 min) Defect review.** Open RW-2401. Show length/width/depth marked
   **Estimated** and area **Unknown**. Then **Report defect**, fill the form,
   submit — it appears instantly with an auto-computed priority.

6. **(1 min) Maintenance.** WO-1001 assigned to a crew. Explain the rule:
   *the person who reports a repair cannot verify it* — independent verification
   is enforced by the API.

7. **(30 s) Architecture.** Next.js 16 → NestJS API → MongoDB (2dsphere) →
   FastAPI vision service. 5 roles, multi-tenant isolation, job queue with
   leases and retries, SHA-256 evidence storage, 67 automated tests.

---

## What is real vs. not — say it exactly like this

**Real, and you can prove it live:**
- 44 API routes, 20 database collections, 5 roles, session auth, audit trail
- Live defect creation with the weighted priority formula
- Review workflow with version-conflict protection
- Work orders with enforced independent verification
- CSV / GeoJSON / JSON export
- Evidence upload with SHA-256 checksum + persisted job queue
- Analytics computed from the database

**Not running in this demo:**
- **AI inference.** The vision service is a separate Python process. This
  laptop's app-control policy blocks the Python virtual environment, and no
  trained model weights are in the repository. **The UI says so on screen.**

Say: *"The inference service is built — FastAPI, ONNX Runtime, checksummed
model manifests and four model adapters. What is not done is the trained and
field-validated model. The upload and review pipeline is complete, and it
honestly reports a queued job instead of faking a detection."*

**Never say** "the AI detects potholes" or "accuracy is X%" — there is no
measured accuracy yet, and examiners who look at the screen will see the
honest queue state anyway.

---

## Anticipated questions

**"Where is the AI?"**
Inference is a separate FastAPI service with ONNX Runtime: four model adapters,
checksum-verified manifests, model provenance and license tracking. The
training and evaluation pipeline (`roadwatch-train`, `roadwatch-evaluate`) is
implemented. Detection results feed into the same review workflow you saw.

**"How accurate is it?"**
"There is no field accuracy measurement yet — that needs a validated model and
labelled local road data. Every result records model identity, checksum and
pipeline version so it is auditable." This is a much better answer than a
number you cannot defend.

**"Is this only a UI?"**
No — show the Reports screen (live DB aggregation) and upload a defect. Point
out 20 tables, 44 endpoints, role enforcement and the audit trail.

**"What's the progress?"**
"Platform, workflow and analytics are ~85% complete. The AI model is ~35%:
service and pipeline built, trained and validated model pending."

**"Which charts library?"**
None — they are hand-built inline SVG. That avoids adding a dependency and
keeps full control of colour accessibility (the categorical palette was checked
for colour-blind separation).

---

## If something breaks

| Problem | Fix |
|---|---|
| Blank page / 500 | Refresh once — Next.js may still be compiling |
| Login does nothing | Wait 2 s for the button to enable, then click |
| Login fails | `.local\credentials.txt` has the exact password |
| API down | `Get-Content .local\api.err.log` |
| Everything down | Re-run `start-demo.ps1` (safe to run twice) |
| Laptop too slow | Show `docs/screenshots/*.png` instead |

## Notes for you (not to present)

- A rejected test record (description "Live demo defect…") and a "Demo
  detection survey" with one queued job exist from my verification runs. They
  are genuine records showing the workflow — no need to remove them, and they
  are not presented as detections.
- `docs/screenshots/` holds full-page captures of every screen, generated from
  the running app.
