'use client';

import { useCallback, useEffect, useRef, useState, type DragEvent } from 'react';
import Image from 'next/image';
import { api, write } from '@/lib/api';
import type { DashboardData } from '@roadwatch/domain';
import {
  CheckCircle2,
  CircleAlert,
  Clock3,
  FileWarning,
  ImageIcon,
  ImageOff,
  LoaderCircle,
  ScanLine,
  ShieldCheck,
  Trash2,
  Upload,
  Video,
  X,
} from 'lucide-react';

type Detection = {
  type: string;
  confidence: number;
  bbox?: number[];
  mask?: number[][];
  length?: { value: number | null; unit: string };
  width?: { value: number | null; unit: string };
  depth?: { value: number | null; unit: string };
};

type JobResult = {
  model?: { name: string; version: string; validationStatus?: string };
  detections?: Detection[];
  quality?: { eligible: boolean; reasons?: string[] };
  /** Optional pipeline signal. Only an explicit `isRoad: false` counts as "not a road". */
  scene?: { isRoad?: boolean };
  frameCount?: number;
};

const NOT_ROAD_REASONS = ['not_a_road', 'not_road'];
/** True only when the pipeline itself says the image is not a road. Never inferred in the UI. */
const isNotRoad = (r?: JobResult | null) =>
  Boolean(
    r &&
    (r.scene?.isRoad === false || r.quality?.reasons?.some((x) => NOT_ROAD_REASONS.includes(x))),
  );

type Job = {
  id: string;
  surveyId: string;
  mediaId: string;
  status: string;
  attempts: number;
  error?: string | null;
  createdAt: string;
  updatedAt: string;
  pipelineVersion?: string | null;
  /** Stored vision-service payload; null until the worker completes. */
  result?: JobResult | null;
};

const human = (v?: string | null) =>
  v ? v.replaceAll('_', ' ').replace(/^\w/, (c) => c.toUpperCase()) : 'Not recorded';

const ACCEPT = 'image/jpeg,image/png,image/webp,video/mp4,video/webm';
const MAX_BYTES = 32 * 1024 * 1024;

/**
 * Detection workspace — frontend for the real vision pipeline.
 *
 * Files go to the real /v1/uploads endpoint and the real persisted job queue.
 * No detection is ever fabricated: the panel renders `job.result`, which the
 * API stores verbatim from the vision service. When no model is configured the
 * job stays queued and the page says exactly that.
 */
export default function DetectionWorkspace({
  data,
  notify,
  onUploadComplete,
}: {
  data: DashboardData;
  notify: (text: string, kind?: 'success' | 'error') => void;
  onUploadComplete: () => Promise<void>;
}) {
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState('');
  const openSurveys = data.surveys.filter((s) => !['completed', 'closed'].includes(s.status));
  const [surveyId, setSurveyId] = useState(() => openSurveys[0]?.id ?? '');
  const [dragging, setDragging] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [jobs, setJobs] = useState<Job[]>([]);
  const [jobsError, setJobsError] = useState('');
  const [activeId, setActiveId] = useState('');
  const [startingSurvey, setStartingSurvey] = useState(false);
  const [surveyName, setSurveyName] = useState('');
  const [dismissedNotices, setDismissedNotices] = useState<string[]>([]);
  const input = useRef<HTMLInputElement>(null);
  const noticeClose = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!surveyId && openSurveys[0]) setSurveyId(openSurveys[0].id);
  }, [openSurveys, surveyId]);

  const loadJobs = useCallback(async () => {
    try {
      setJobs(await api<Job[]>('/jobs'));
      setJobsError('');
    } catch (e) {
      setJobsError(e instanceof Error ? e.message : 'Detection history could not load.');
    }
  }, []);

  useEffect(() => {
    void loadJobs();
  }, [loadJobs]);

  useEffect(() => {
    const timer = setInterval(() => {
      if (document.visibilityState === 'visible') void loadJobs();
    }, 8000);
    return () => clearInterval(timer);
  }, [loadJobs]);

  useEffect(
    () => () => {
      if (preview) URL.revokeObjectURL(preview);
    },
    [preview],
  );

  function choose(next: File | undefined | null) {
    setError('');
    if (!next) return;
    if (next.size > MAX_BYTES) {
      setError('Evidence must be 32 MB or smaller. Keep the original and upload a shorter clip.');
      return;
    }
    if (preview) URL.revokeObjectURL(preview);
    setFile(next);
    setPreview(URL.createObjectURL(next));
  }

  function onDrop(event: DragEvent<HTMLLabelElement>) {
    event.preventDefault();
    setDragging(false);
    choose(event.dataTransfer.files?.[0]);
  }

  async function submit() {
    if (!file) {
      setError('Choose a road image or video first.');
      return;
    }
    if (!surveyId) {
      setError('Start a survey first — evidence must belong to a survey.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      const form = new FormData();
      form.set('file', file);
      form.set('surveyId', surveyId);
      form.set('capturedAt', new Date(file.lastModified || Date.now()).toISOString());
      const response = await api<{ jobId: string }>('/uploads', { method: 'POST', body: form });
      notify('Evidence uploaded and queued for detection.');
      if (response?.jobId) setActiveId(response.jobId);
      await loadJobs();
      await onUploadComplete();
      if (preview) URL.revokeObjectURL(preview);
      setFile(null);
      setPreview('');
      if (input.current) input.current.value = '';
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Upload failed. Keep the original and try again.');
    } finally {
      setBusy(false);
    }
  }

  async function startSurvey() {
    const name =
      surveyName.trim() || `Detection upload · ${new Date().toLocaleDateString('en-IN')}`;
    if (!data.devices.length) {
      setError('Register a capture device first from Fleet & devices.');
      return;
    }
    setStartingSurvey(true);
    setError('');
    try {
      const response = await write<Record<string, unknown>>('/surveys', {
        deviceId: data.devices[0].id,
        name,
        roadIds: data.roads.map((r) => r.id),
      });
      await onUploadComplete();
      const created = response as { id?: string; survey?: { id?: string } };
      const id = created?.id ?? created?.survey?.id;
      if (id) setSurveyId(id);
      setSurveyName('');
      notify('Survey started. Evidence can now be uploaded.');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Survey could not be started.');
    } finally {
      setStartingSurvey(false);
    }
  }

  async function retry(job: Job) {
    try {
      await write(`/jobs/${job.id}/retry`, {});
      notify('Job re-queued.');
      await loadJobs();
    } catch (e) {
      notify(e instanceof Error ? e.message : 'Retry failed.', 'error');
    }
  }

  const active = jobs.find((j) => j.id === activeId);
  const queued = jobs.filter((j) => ['queued', 'processing'].includes(j.status)).length;
  const failedJobs = jobs.filter((j) => j.status === 'failed').length;
  const notRoad = isNotRoad(active?.result);
  const noPothole = Boolean(active?.result && !notRoad && !active.result.detections?.length);
  const noticeOpen = (notRoad || noPothole) && !!active && !dismissedNotices.includes(active.id);

  const closeNotice = useCallback(() => {
    if (active) setDismissedNotices((ids) => [...ids, active.id]);
  }, [active]);

  useEffect(() => {
    if (!noticeOpen) return;
    noticeClose.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') closeNotice();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [noticeOpen, closeNotice]);

  return (
    <div className="detection">
      <section className="detection-intro">
        <div>
          <span className="analytics-eyebrow">
            <ScanLine size={15} />
            Detection workspace
          </span>
          <h2>Upload road evidence. Review what the model reports.</h2>
          <p>
            Evidence is stored privately with a SHA-256 checksum and queued for the vision service.
            When no approved model is configured the job waits instead of guessing — this page never
            shows a detection the pipeline did not return.
          </p>
        </div>
        <dl className="detection-stats">
          <div>
            <dt>Queued</dt>
            <dd>{queued}</dd>
          </div>
          <div>
            <dt>Failed</dt>
            <dd>{failedJobs}</dd>
          </div>
          <div>
            <dt>Total jobs</dt>
            <dd>{jobs.length}</dd>
          </div>
        </dl>
      </section>

      <div className="detection-grid">
        <section className="content-panel">
          <div className="panel-heading">
            <div>
              <h2>New detection</h2>
              <span>JPEG, PNG, WebP, MP4 or WebM · up to 32 MB</span>
            </div>
            <Upload size={20} />
          </div>

          <label
            className={`dropzone ${dragging ? 'dragging' : ''} ${preview ? 'has-file' : ''}`}
            onDragOver={(e) => {
              e.preventDefault();
              setDragging(true);
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={onDrop}
          >
            {preview ? (
              <div className="dropzone-preview">
                {file?.type.startsWith('video/') ? (
                  <video src={preview} controls muted aria-label="Selected video preview" />
                ) : (
                  <Image
                    src={preview}
                    width={640}
                    height={360}
                    alt="Selected road evidence preview"
                    unoptimized
                  />
                )}
                <span className="dropzone-file">
                  <ImageIcon size={14} />
                  {file?.name}
                  <b>{(Number(file?.size ?? 0) / 1024).toFixed(0)} KB</b>
                </span>
              </div>
            ) : (
              <div className="dropzone-empty">
                <span className="dropzone-icon">
                  <Upload size={26} />
                </span>
                <strong>Drop a road photo here</strong>
                <span>or click to browse your device</span>
              </div>
            )}
            <input
              ref={input}
              type="file"
              accept={ACCEPT}
              className="sr-only"
              onChange={(e) => choose(e.target.files?.[0])}
            />
          </label>

          {file && (
            <div className="detection-actions">
              <button
                className="button secondary"
                type="button"
                onClick={() => {
                  if (preview) URL.revokeObjectURL(preview);
                  setFile(null);
                  setPreview('');
                  if (input.current) input.current.value = '';
                }}
              >
                <Trash2 size={15} />
                Remove file
              </button>
            </div>
          )}

          <div className="detection-fields">
            {openSurveys.length ? (
              <label>
                <span>Survey</span>
                <select value={surveyId} onChange={(e) => setSurveyId(e.target.value)}>
                  <option value="">Select a survey</option>
                  {openSurveys.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </select>
              </label>
            ) : (
              <div className="detection-new-survey">
                <span className="field-hint">
                  {data.surveys.length
                    ? 'Every survey is completed. Start an open survey to attach new evidence.'
                    : 'No survey exists yet. Start one to attach evidence.'}
                </span>
                <div className="inline-form">
                  <input
                    value={surveyName}
                    placeholder="Survey name (optional)"
                    onChange={(e) => setSurveyName(e.target.value)}
                    aria-label="New survey name"
                  />
                  <button
                    className="button secondary"
                    onClick={() => void startSurvey()}
                    disabled={startingSurvey || !data.devices.length}
                  >
                    {startingSurvey ? <LoaderCircle className="spin" size={15} /> : null}
                    Start survey
                  </button>
                </div>
                {!data.devices.length && (
                  <span className="field-hint">
                    Register a capture device first from Fleet &amp; devices.
                  </span>
                )}
              </div>
            )}
          </div>

          {error && (
            <p className="error-message" role="alert">
              <CircleAlert size={15} />
              {error}
            </p>
          )}

          <div className="detection-submit">
            <p>
              <ShieldCheck size={14} />
              Evidence is private to your organization.
            </p>
            <button className="button primary" disabled={busy || !file} onClick={submit}>
              {busy ? <LoaderCircle className="spin" size={16} /> : <ScanLine size={16} />}
              {busy ? 'Queueing…' : 'Upload and queue detection'}
            </button>
          </div>
          {!openSurveys.length && (
            <p className="field-hint">An open survey is required before evidence can be queued.</p>
          )}
        </section>

        <section className="content-panel">
          <div className="panel-heading">
            <div>
              <h2>Detection result</h2>
              <span>Recorded by the configured model</span>
            </div>
            <ScanLine size={20} />
          </div>

          {!active && (
            <div className="detection-placeholder">
              <ScanLine size={28} />
              <strong>No job selected</strong>
              <p>Upload evidence, or choose a job in the history below, to inspect its result.</p>
            </div>
          )}

          {active && !active.result && active.status !== 'failed' && (
            <div className="detection-placeholder">
              <Clock3 size={28} />
              <strong>Waiting for the vision service</strong>
              <p>
                Job <code>{active.id.slice(0, 8)}</code> is <b>{human(active.status)}</b>. The
                evidence is stored and will be processed once an approved model is available. No
                result is invented in the meantime.
              </p>
            </div>
          )}

          {active && active.status === 'failed' && (
            <div className="detection-placeholder">
              <FileWarning size={28} />
              <strong>Processing failed</strong>
              <p>{active.error || 'The worker reported a failure.'}</p>
              <button className="button secondary" onClick={() => void retry(active)}>
                Retry job
              </button>
            </div>
          )}

          {active?.result && (
            <div className="detection-result">
              <div className="detection-model">
                <span>
                  <b>{active.result.model?.name ?? 'Unnamed model'}</b>
                  {active.result.model?.version && <small>v{active.result.model.version}</small>}
                </span>
                {active.result.model?.validationStatus && (
                  <span className="badge badge-experimental">
                    {human(active.result.model.validationStatus)}
                  </span>
                )}
              </div>

              {notRoad ? (
                <div className="detection-none is-not-road" role="status">
                  <ImageOff size={16} />
                  <div>
                    <p>
                      <b>This is not a road image.</b> It was not checked for potholes. Upload a
                      clear photo of the road surface.
                    </p>
                    {!noticeOpen && (
                      <button
                        className="button secondary small"
                        onClick={() =>
                          setDismissedNotices((ids) => ids.filter((id) => id !== active.id))
                        }
                      >
                        View details
                      </button>
                    )}
                  </div>
                </div>
              ) : active.result.detections?.length ? (
                <>
                  <ul className="detection-list">
                    {active.result.detections.map((det, i) => (
                      <li key={i}>
                        <CheckCircle2 size={15} />
                        <span>{human(det.type)}</span>
                        <b>{Math.round((det.confidence ?? 0) * 100)}% confidence</b>
                      </li>
                    ))}
                  </ul>
                  {'bbox' in (active.result.detections[0] ?? {}) && (
                    <p className="field-hint">
                      Bounding boxes are returned by the model. Draw them over the original image
                      once segmentation masks are supplied by the trained model.
                    </p>
                  )}
                </>
              ) : (
                <div className="detection-none" role="status">
                  <FileWarning size={16} />
                  <div>
                    <p>
                      <b>No pothole detected.</b> The model reported no detections above its
                      threshold. That does not prove the road is undamaged.
                    </p>
                    {active.result.quality?.eligible === false && (
                      <p>The evidence was flagged as low quality, which can hide damage.</p>
                    )}
                    {!noticeOpen && (
                      <button
                        className="button secondary small"
                        onClick={() =>
                          setDismissedNotices((ids) => ids.filter((id) => id !== active.id))
                        }
                      >
                        View details
                      </button>
                    )}
                  </div>
                </div>
              )}

              {active.result.quality?.reasons?.length ? (
                <p className="field-hint">
                  Quality notes: {active.result.quality.reasons.join(', ')}
                </p>
              ) : null}
              <p className="field-hint">
                Frames examined: {active.result.frameCount ?? '—'} · pipeline{' '}
                {active.pipelineVersion || 'unversioned'}
              </p>
            </div>
          )}
        </section>
      </div>

      <section className="content-panel">
        <div className="panel-heading">
          <div>
            <h2>Detection history</h2>
            <span>Processing jobs for this workspace</span>
          </div>
          <button className="button secondary" onClick={() => void loadJobs()}>
            <Clock3 size={15} />
            Refresh
          </button>
        </div>
        {jobsError && (
          <p className="error-message" role="alert">
            <CircleAlert size={15} />
            {jobsError}
          </p>
        )}
        {jobs.length ? (
          <div className="table-scroll">
            <table>
              <thead>
                <tr>
                  <th>Job</th>
                  <th>Status</th>
                  <th>Attempts</th>
                  <th>Created</th>
                  <th>Detail</th>
                  <th>
                    <span className="sr-only">Actions</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {jobs.map((job) => (
                  <tr key={job.id} className={job.id === activeId ? 'is-active' : ''}>
                    <td>
                      <code className="table-code">{job.id.slice(0, 8)}</code>
                    </td>
                    <td>
                      <span className={`job-status job-${job.status}`}>{human(job.status)}</span>
                    </td>
                    <td>{job.attempts}</td>
                    <td>{new Date(job.createdAt).toLocaleString('en-IN')}</td>
                    <td className="job-detail">{job.error || job.pipelineVersion || '—'}</td>
                    <td className="job-actions">
                      <button
                        className="button secondary small"
                        onClick={() => setActiveId(job.id)}
                      >
                        View
                      </button>
                      {job.status === 'failed' && (
                        <button className="button secondary small" onClick={() => void retry(job)}>
                          Retry
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="detection-placeholder small">
            <Video size={24} />
            <strong>No detection jobs yet</strong>
            <p>Upload evidence above to create the first job.</p>
          </div>
        )}
      </section>

      {noticeOpen && active?.result && (
        <div className="notice-backdrop" onClick={closeNotice}>
          <aside
            className={`notice-drawer ${notRoad ? 'is-not-road' : ''}`}
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="notice-title"
            aria-describedby="notice-desc"
            onClick={(e) => e.stopPropagation()}
          >
            <header className="notice-head">
              <span className="notice-icon">
                {notRoad ? <ImageOff size={22} /> : <FileWarning size={22} />}
              </span>
              <div>
                <span className="notice-eyebrow">
                  {notRoad ? 'Image not accepted' : 'Result needs review'}
                </span>
                <h3 id="notice-title">
                  {notRoad ? 'This is not a road image' : 'No pothole detected'}
                </h3>
              </div>
              <button
                ref={noticeClose}
                className="notice-x"
                onClick={closeNotice}
                aria-label="Close notice"
              >
                <X size={18} />
              </button>
            </header>

            <p id="notice-desc" className="notice-lead">
              {notRoad ? (
                <>
                  The image does not appear to show a road, so it was{' '}
                  <b>not checked for potholes</b>. Upload a clear, well-lit photo of the road
                  surface.
                </>
              ) : (
                <>
                  The model reported no detections above its threshold.{' '}
                  <b>That does not prove the road is undamaged.</b>
                </>
              )}
            </p>

            <dl className="notice-facts">
              <div>
                <dt>Model</dt>
                <dd>
                  {active.result.model?.name ?? 'Unnamed model'}
                  {active.result.model?.version ? ` v${active.result.model.version}` : ''}
                </dd>
              </div>
              <div>
                <dt>Validation</dt>
                <dd>{human(active.result.model?.validationStatus)}</dd>
              </div>
              <div>
                <dt>Frames examined</dt>
                <dd>{active.result.frameCount ?? '—'}</dd>
              </div>
              <div>
                <dt>Evidence quality</dt>
                <dd>
                  {active.result.quality
                    ? active.result.quality.eligible
                      ? 'Eligible'
                      : 'Flagged'
                    : 'Not recorded'}
                </dd>
              </div>
              <div>
                <dt>Job</dt>
                <dd>
                  <code>{active.id.slice(0, 8)}</code>
                </dd>
              </div>
              <div>
                <dt>Pipeline</dt>
                <dd>{active.pipelineVersion || 'Unversioned'}</dd>
              </div>
            </dl>

            {!notRoad && active.result.quality?.reasons?.length ? (
              <div className="notice-block">
                <strong>Quality notes</strong>
                <ul>
                  {active.result.quality.reasons.map((r) => (
                    <li key={r}>{r}</li>
                  ))}
                </ul>
              </div>
            ) : null}

            <div className="notice-block">
              <strong>{notRoad ? 'What to do next' : 'Before treating this road as clear'}</strong>
              {notRoad ? (
                <ul>
                  <li>Point the camera at the road surface, not the surroundings.</li>
                  <li>Keep the pothole area in the frame, in good light.</li>
                  <li>Upload the new photo as a fresh job.</li>
                </ul>
              ) : (
                <ul>
                  <li>The model can miss damage it was not trained on or cannot see.</li>
                  <li>Poor light, blur, or a bad camera angle lowers what it can detect.</li>
                  <li>Confirm with a field inspection or a clearer capture.</li>
                </ul>
              )}
            </div>

            <footer className="notice-actions">
              <button className="button primary" onClick={closeNotice}>
                I understand
              </button>
            </footer>
          </aside>
        </div>
      )}

      <p className="analytics-disclaimer">
        <CircleAlert size={15} />
        Detection confidence is not a safety rating and does not measure defect size. Physical
        dimensions require a validated camera calibration or a field measurement.
      </p>
    </div>
  );
}
