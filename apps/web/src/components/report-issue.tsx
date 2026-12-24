'use client';

import { useCallback, useEffect, useMemo, useRef, useState, type ChangeEvent } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import type { DashboardData, Road } from '@roadwatch/domain';
import {
  ArrowLeft,
  ArrowRight,
  Camera,
  Check,
  CheckCircle2,
  LoaderCircle,
  MapPin,
  Shuffle,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { api, write } from '@/lib/api';
import RoadMap from './road-map';
import { Empty, ErrorMessage, Field } from './ui';
import { blockers } from './workflow';
import DetectionPopup from './detection-popup';

type Point = { latitude: number; longitude: number };
type PointSource = 'map' | 'mock';

const MAX_BYTES = 32 * 1024 * 1024;
const STEPS = ['Location', 'Photo', 'Review & send'] as const;
const CAPTURE_ROLES = ['admin', 'planner', 'crew'];

/** Distance in metres from a point to the nearest part of a road line (local flat-earth maths). */
function distanceToRoadM(point: Point, road: Road): number {
  const k = 111_320;
  const cos = Math.cos((point.latitude * Math.PI) / 180);
  const xy = ([lng, lat]: number[]) => [
    (lng - point.longitude) * k * cos,
    (lat - point.latitude) * k,
  ];
  const line = road.geometry.coordinates.map(xy);
  let best = Infinity;
  for (let i = 0; i < line.length - 1; i++) {
    const [ax, ay] = line[i];
    const [bx, by] = line[i + 1];
    const dx = bx - ax;
    const dy = by - ay;
    const len2 = dx * dx + dy * dy;
    const t = len2 ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / len2)) : 0;
    best = Math.min(best, Math.hypot(ax + t * dx, ay + t * dy));
  }
  return best;
}

/** A random point on the road line, for demos. It is not a surveyed or GPS position. */
function mockPointOn(road: Road): Point {
  const line = road.geometry.coordinates;
  const lengths = line.slice(1).map((p, i) => Math.hypot(p[0] - line[i][0], p[1] - line[i][1]));
  const total = lengths.reduce((a, b) => a + b, 0);
  let pick = Math.random() * total;
  let i = 0;
  while (i < lengths.length - 1 && pick > lengths[i]) pick -= lengths[i++];
  const t = lengths[i] ? pick / lengths[i] : 0;
  const [ax, ay] = line[i];
  const [bx, by] = line[i + 1];
  return {
    longitude: Number((ax + (bx - ax) * t).toFixed(7)),
    latitude: Number((ay + (by - ay) * t).toFixed(7)),
  };
}

export default function ReportIssue({
  data,
  role,
  notify,
  onDone,
}: {
  data: DashboardData;
  role?: string;
  notify: (text: string, kind?: 'success' | 'error') => void;
  onDone: () => Promise<void>;
}) {
  const [step, setStep] = useState(0);
  const [roadId, setRoadId] = useState('');
  const [point, setPoint] = useState<Point | null>(null);
  const [source, setSource] = useState<PointSource>('map');
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState('');
  const [cameraOpen, setCameraOpen] = useState(false);
  const [cameraError, setCameraError] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [sent, setSent] = useState(false);
  const [jobId, setJobId] = useState('');
  const [popupOpen, setPopupOpen] = useState(false);
  const video = useRef<HTMLVideoElement>(null);
  const stream = useRef<MediaStream | null>(null);

  const canCapture = CAPTURE_ROLES.includes(role ?? '');
  const road = data.roads.find((r) => r.id === roadId);
  // Reuse an open survey only if it covers the chosen road (or has no road limit).
  const activeSurvey = data.surveys.find(
    (s) =>
      s.status === 'active' && (!s.roadIds?.length || (!!roadId && s.roadIds.includes(roadId))),
  );
  const blocking = blockers(data).filter((b) => b.severity === 'error');
  const offRoadM = useMemo(
    () => (point && road ? Math.round(distanceToRoadM(point, road)) : null),
    [point, road],
  );

  const stopCamera = useCallback(() => {
    stream.current?.getTracks().forEach((t) => t.stop());
    stream.current = null;
    setCameraOpen(false);
  }, []);
  useEffect(() => stopCamera, [stopCamera]);
  useEffect(
    () => () => {
      if (preview) URL.revokeObjectURL(preview);
    },
    [preview],
  );

  function setPhoto(next: File | null) {
    if (preview) URL.revokeObjectURL(preview);
    setFile(next);
    setPreview(next ? URL.createObjectURL(next) : '');
  }

  function choosePoint(next: Point, from: PointSource) {
    setPoint(next);
    setSource(from);
    setError('');
  }

  function mock() {
    const target = road ?? data.roads[0];
    if (!target) return;
    if (!road) setRoadId(target.id);
    choosePoint(mockPointOn(target), 'mock');
  }

  async function startCamera() {
    setCameraError('');
    setCameraOpen(true);
    try {
      if (!navigator.mediaDevices?.getUserMedia)
        throw new Error('Camera access requires HTTPS or localhost in a supported browser.');
      stream.current = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: 'environment' } },
        audio: false,
      });
      if (video.current) {
        video.current.srcObject = stream.current;
        await video.current.play();
      }
    } catch (e) {
      setCameraError(e instanceof Error ? e.message : 'Camera permission was denied.');
      setCameraOpen(false);
    }
  }

  function takePhoto() {
    const el = video.current;
    if (!el || !el.videoWidth) return;
    const canvas = document.createElement('canvas');
    canvas.width = el.videoWidth;
    canvas.height = el.videoHeight;
    canvas.getContext('2d')?.drawImage(el, 0, 0);
    canvas.toBlob(
      (blob) => {
        if (!blob) return;
        setPhoto(new File([blob], `roadwatch-issue-${Date.now()}.jpg`, { type: 'image/jpeg' }));
        stopCamera();
      },
      'image/jpeg',
      0.92,
    );
  }

  function onFile(event: ChangeEvent<HTMLInputElement>) {
    const next = event.target.files?.[0];
    setError('');
    if (!next) return;
    if (next.size > MAX_BYTES) {
      setError('The photo must be 32 MB or smaller.');
      event.target.value = '';
      return;
    }
    setPhoto(next);
  }

  function next() {
    setError('');
    if (step === 0) {
      if (!roadId) return setError('Select the road first.');
      if (!point) return setError('Click the road on the map, or use the mock coordinate.');
    }
    if (step === 1 && !file) return setError('Capture or choose a photo of the road.');
    setStep((s) => Math.min(s + 1, 2));
  }

  async function send() {
    if (!file || !point || !road) return;
    setBusy(true);
    setError('');
    try {
      // Every upload belongs to a survey. Reuse the open one, or open one for these reports.
      let surveyId = activeSurvey?.id;
      if (!surveyId) {
        const device = data.devices.find((d) => d.status === 'online') ?? data.devices[0];
        if (!device) throw new Error('Register a capture device first from Fleet & devices.');
        const created = await write<{ id?: string; survey?: { id?: string } }>('/surveys', {
          deviceId: device.id,
          name: `Issue reports · ${new Date().toLocaleDateString('en-IN')}`,
          roadIds: [road.id],
        });
        surveyId = created?.id ?? created?.survey?.id;
        if (!surveyId) throw new Error('A survey could not be started for this report.');
      }
      const form = new FormData();
      form.set('file', file);
      form.set('surveyId', surveyId);
      form.set('capturedAt', new Date(file.lastModified || Date.now()).toISOString());
      form.set('latitude', String(point.latitude));
      form.set('longitude', String(point.longitude));
      const uploaded = await api<{ jobId?: string }>('/uploads', { method: 'POST', body: form });
      notify('Issue sent. The model is checking the photo.');
      if (uploaded?.jobId) {
        setJobId(uploaded.jobId);
        setPopupOpen(true);
      }
      setSent(true);
      await onDone();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'The report could not be sent. Try again.');
    } finally {
      setBusy(false);
    }
  }

  function reset() {
    setStep(0);
    setRoadId('');
    setPoint(null);
    setPhoto(null);
    setSent(false);
    setJobId('');
    setPopupOpen(false);
    setError('');
  }

  if (!canCapture)
    return (
      <section className="content-panel">
        <Empty icon={<Camera size={27} />} title="Capture access required">
          Administrators, planners and crew can send photos. Ask one of them to report this issue.
        </Empty>
      </section>
    );

  if (blocking.length)
    return (
      <section className="content-panel">
        <Empty
          icon={<MapPin size={27} />}
          title={blocking[0].title}
          action={
            <Link className="button primary" href={blocking[0].href}>
              {blocking[0].action}
            </Link>
          }
        >
          {blocking[0].body} Then come back to report the issue.
        </Empty>
      </section>
    );

  if (sent)
    return (
      <>
        <section className="content-panel">
          <div className="issue-done">
            <CheckCircle2 size={38} />
            <h2>Issue sent</h2>
            <p>
              The photo is saved and the model is checking it. The result opens in a pop-up. You can
              find it later under Surveys &amp; capture.
            </p>
            <div className="issue-done-actions">
              <button className="button secondary" onClick={reset}>
                Report another
              </button>
              {jobId && (
                <button className="button primary" onClick={() => setPopupOpen(true)}>
                  Show result
                </button>
              )}
            </div>
          </div>
        </section>
        {jobId && popupOpen && <DetectionPopup jobId={jobId} onClose={() => setPopupOpen(false)} />}
      </>
    );

  return (
    <div className="issue">
      <ol className="issue-steps" aria-label="Report progress">
        {STEPS.map((label, i) => (
          <li key={label} className={i === step ? 'current' : i < step ? 'done' : ''}>
            <span>{i < step ? <Check size={13} strokeWidth={3} /> : i + 1}</span>
            <b>
              Step {i + 1}
              <small>{label}</small>
            </b>
          </li>
        ))}
      </ol>

      {step === 0 && (
        <section className="content-panel">
          <div className="panel-heading">
            <div>
              <h2>Step 1 · Where is the issue?</h2>
              <span>Pick the road, then click it on the map</span>
            </div>
            <MapPin size={20} />
          </div>
          <div className="issue-body">
            <Field label="Road">
              <select
                value={roadId}
                onChange={(e) => {
                  setRoadId(e.target.value);
                  setPoint(null);
                }}
              >
                <option value="">Select the road</option>
                {data.roads.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.name}
                  </option>
                ))}
              </select>
            </Field>
            <p className="map-pick-hint">
              <MapPin size={15} />
              Click the road on the map to take its coordinate.
            </p>
            <RoadMap
              roads={road ? [road] : data.roads}
              defects={[]}
              onSelect={() => {}}
              demo={data.isDemo}
              compact
              onPick={(p) => choosePoint(p, 'map')}
              pickedPoint={point}
            />
            <div className="issue-coords">
              <div>
                <span>Coordinate</span>
                <strong>
                  {point
                    ? `${point.latitude.toFixed(6)}, ${point.longitude.toFixed(6)}`
                    : 'Not selected yet'}
                </strong>
                {point && (
                  <small className={offRoadM != null && offRoadM > 30 ? 'warn' : ''}>
                    {source === 'mock' ? 'Mock coordinate for demo. ' : 'Taken from the map. '}
                    {offRoadM != null &&
                      (offRoadM > 30
                        ? `${offRoadM} m from the selected road.`
                        : 'On the selected road.')}
                  </small>
                )}
              </div>
              <button className="button secondary" type="button" onClick={mock}>
                <Shuffle size={15} />
                Use mock coordinate
              </button>
              {point && (
                <button
                  className="icon-button"
                  type="button"
                  aria-label="Clear coordinate"
                  onClick={() => setPoint(null)}
                >
                  <X size={15} />
                </button>
              )}
            </div>
          </div>
        </section>
      )}

      {step === 1 && (
        <section className="content-panel">
          <div className="panel-heading">
            <div>
              <h2>Step 2 · Capture the photo</h2>
              <span>No pothole type, size or coordinates to type. The model reads the photo.</span>
            </div>
            <Camera size={20} />
          </div>
          <div className="issue-body">
            {preview ? (
              <div className="captured-preview">
                <Image
                  src={preview}
                  width={220}
                  height={130}
                  alt="Photo for this report"
                  unoptimized
                />
                <span>{file?.name}</span>
                <button
                  type="button"
                  className="icon-button"
                  onClick={() => setPhoto(null)}
                  aria-label="Remove photo"
                >
                  <Trash2 size={17} />
                </button>
              </div>
            ) : (
              <>
                <div className={`camera-preview ${cameraOpen ? 'active' : ''}`}>
                  <video ref={video} autoPlay playsInline muted hidden={!cameraOpen} />
                  {!cameraOpen && (
                    <>
                      <div className="camera-reticle">
                        <Camera size={35} />
                      </div>
                      <h3>Photograph the road surface</h3>
                      <p>Keep the damaged area in frame, in good light.</p>
                    </>
                  )}
                </div>
                <ErrorMessage>{cameraError}</ErrorMessage>
                <div className="camera-actions">
                  {cameraOpen ? (
                    <>
                      <button className="button secondary" type="button" onClick={stopCamera}>
                        Stop camera
                      </button>
                      <button className="button primary" type="button" onClick={takePhoto}>
                        <Camera size={16} />
                        Capture photo
                      </button>
                    </>
                  ) : (
                    <button className="button primary" type="button" onClick={startCamera}>
                      <Camera size={16} />
                      Open camera
                    </button>
                  )}
                </div>
                <label className="upload-zone">
                  <Upload size={24} />
                  <strong>Or choose a photo from this device</strong>
                  <span>JPEG, PNG or WebP · up to 32 MB</span>
                  <input type="file" accept="image/jpeg,image/png,image/webp" onChange={onFile} />
                </label>
              </>
            )}
          </div>
        </section>
      )}

      {step === 2 && point && road && file && (
        <section className="content-panel">
          <div className="panel-heading">
            <div>
              <h2>Step 3 · Review and send</h2>
              <span>Check the details, then send the photo for detection</span>
            </div>
            <Check size={20} />
          </div>
          <div className="issue-body">
            <dl className="notice-facts">
              <div>
                <dt>Road</dt>
                <dd>{road.name}</dd>
              </div>
              <div>
                <dt>Coordinate</dt>
                <dd>
                  {point.latitude.toFixed(6)}, {point.longitude.toFixed(6)}
                </dd>
              </div>
              <div>
                <dt>Coordinate source</dt>
                <dd>{source === 'mock' ? 'Mock (demo)' : 'Map click'}</dd>
              </div>
              <div>
                <dt>Photo</dt>
                <dd>{file.name}</dd>
              </div>
              <div className="wide-fact">
                <dt>Survey</dt>
                <dd>
                  {activeSurvey
                    ? activeSurvey.name
                    : 'A survey called “Issue reports” will be started for you'}
                </dd>
              </div>
            </dl>
            <p className="field-hint">
              The coordinate is saved as the capture location. It does not mark the exact pothole. A
              reviewer places each detection after the model has run. Unknown sizes stay unknown.
            </p>
          </div>
        </section>
      )}

      <ErrorMessage>{error}</ErrorMessage>
      <div className="issue-nav">
        <button
          className="button secondary"
          type="button"
          disabled={step === 0 || busy}
          onClick={() => {
            stopCamera();
            setStep((s) => s - 1);
          }}
        >
          <ArrowLeft size={15} />
          Back
        </button>
        {step < 2 ? (
          <button className="button primary" type="button" onClick={next}>
            Next
            <ArrowRight size={15} />
          </button>
        ) : (
          <button className="button primary" type="button" disabled={busy} onClick={send}>
            {busy ? <LoaderCircle className="spin" size={16} /> : <Upload size={16} />}
            {busy ? 'Sending…' : 'Send issue'}
          </button>
        )}
      </div>
    </div>
  );
}
