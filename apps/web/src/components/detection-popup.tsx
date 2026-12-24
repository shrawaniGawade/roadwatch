'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { CheckCircle2, CircleAlert, FileWarning, ImageOff, LoaderCircle, X } from 'lucide-react';
import { api } from '@/lib/api';

type Detection = { type: string; confidence: number };
type JobResult = {
  model?: { name: string; version: string; validationStatus?: string };
  detections?: Detection[];
  quality?: { eligible: boolean; reasons?: string[] };
  /** Optional pipeline signal. Only an explicit `isRoad: false` counts as "not a road". */
  scene?: { isRoad?: boolean };
  frameCount?: number;
  createdDefects?: number;
  unlocatedDetections?: number;
};
type Job = {
  id: string;
  status: string;
  attempts: number;
  error?: string | null;
  pipelineVersion?: string | null;
  result?: JobResult | null;
};

const NOT_ROAD_REASONS = ['not_a_road', 'not_road'];
/** True only when the pipeline itself says the image is not a road. Never inferred in the UI. */
export const isNotRoad = (r?: JobResult | null) =>
  Boolean(
    r &&
    (r.scene?.isRoad === false || r.quality?.reasons?.some((x) => NOT_ROAD_REASONS.includes(x))),
  );

const human = (v?: string | null) =>
  v ? v.replaceAll('_', ' ').replace(/^\w/, (c) => c.toUpperCase()) : 'Not recorded';
const FAILED = ['failed', 'dead_letter', 'blocked'];
const POLL_MS = 2500;

type Outcome = 'waiting' | 'failed' | 'not-road' | 'none' | 'found';

function outcomeOf(job: Job | null): Outcome {
  if (!job) return 'waiting';
  if (job.status === 'completed' && job.result) {
    if (isNotRoad(job.result)) return 'not-road';
    return job.result.detections?.length ? 'found' : 'none';
  }
  return FAILED.includes(job.status) ? 'failed' : 'waiting';
}

/**
 * Shows what the model reported for one uploaded photo. It polls the real job record and
 * renders only what the pipeline returned. Nothing is guessed while the job is running.
 */
export default function DetectionPopup({ jobId, onClose }: { jobId: string; onClose: () => void }) {
  const [job, setJob] = useState<Job | null>(null);
  const [loadError, setLoadError] = useState('');
  const closeButton = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    let live = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const tick = async () => {
      try {
        const jobs = await api<Job[]>('/jobs');
        if (!live) return;
        const current = jobs.find((j) => j.id === jobId) ?? null;
        setJob(current);
        setLoadError('');
        if (current && (current.status === 'completed' || FAILED.includes(current.status))) return;
      } catch (e) {
        if (!live) return;
        setLoadError(e instanceof Error ? e.message : 'The result could not be loaded.');
      }
      timer = setTimeout(tick, POLL_MS);
    };
    void tick();
    return () => {
      live = false;
      if (timer) clearTimeout(timer);
    };
  }, [jobId]);

  useEffect(() => {
    closeButton.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const outcome = outcomeOf(job);
  const result = job?.result;
  const detections = result?.detections ?? [];

  const view = {
    waiting: {
      icon: <LoaderCircle size={22} className="spin" />,
      eyebrow: 'Checking your photo',
      title: 'Detection in progress',
      lead: (
        <>
          The photo is saved and the model is reading it. This page updates by itself. You can close
          this and find the result later in <b>Surveys &amp; capture</b>.
        </>
      ),
    },
    failed: {
      icon: <CircleAlert size={22} />,
      eyebrow: 'Processing stopped',
      title: 'The photo could not be processed',
      lead: <>{job?.error || 'The worker reported a failure.'} The original photo is kept.</>,
    },
    'not-road': {
      icon: <ImageOff size={22} />,
      eyebrow: 'Image not accepted',
      title: 'This is not a road image',
      lead: (
        <>
          The image does not appear to show a road, so it was <b>not checked for potholes</b>.
          Upload a clear, well-lit photo of the road surface.
        </>
      ),
    },
    none: {
      icon: <FileWarning size={22} />,
      eyebrow: 'Result needs review',
      title: 'No pothole detected',
      lead: (
        <>
          The model reported no detections above its threshold.{' '}
          <b>That does not prove the road is undamaged.</b>
        </>
      ),
    },
    found: {
      icon: <CheckCircle2 size={22} />,
      eyebrow: 'Model result',
      title: `${detections.length} ${detections.length === 1 ? 'detection' : 'detections'} found`,
      lead: (
        <>
          The model reported the items below. Confidence is how sure the model is, not a safety
          rating and not a measurement of size.
        </>
      ),
    },
  }[outcome];

  const next: Record<Outcome, string[]> = {
    waiting: [],
    failed: ['Check the job in Surveys & capture, then retry it.'],
    'not-road': [
      'Point the camera at the road surface, not the surroundings.',
      'Keep the damaged area in the frame, in good light.',
      'Send the new photo as a fresh report.',
    ],
    none: [
      'The model can miss damage it was not trained on or cannot see.',
      'Poor light, blur, or a bad camera angle lowers what it can detect.',
      'Confirm with a field inspection or a clearer photo.',
    ],
    found: [
      'A reviewer places each detection on the road before it becomes a defect to review.',
      'Open the result to place it, or leave it for the review team.',
    ],
  };

  return (
    <div className="notice-backdrop" onClick={onClose}>
      <aside
        className={`notice-drawer is-${outcome}`}
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="notice-title"
        aria-describedby="notice-desc"
        onClick={(e) => e.stopPropagation()}
      >
        <header className="notice-head">
          <span className="notice-icon">{view.icon}</span>
          <div>
            <span className="notice-eyebrow">{view.eyebrow}</span>
            <h3 id="notice-title">{view.title}</h3>
          </div>
          <button
            ref={closeButton}
            className="notice-x"
            onClick={onClose}
            aria-label="Close result"
          >
            <X size={18} />
          </button>
        </header>

        <p id="notice-desc" className="notice-lead">
          {view.lead}
        </p>
        {loadError && outcome === 'waiting' && (
          <p className="field-hint" role="alert">
            Could not refresh the result: {loadError}. Trying again.
          </p>
        )}

        {outcome === 'found' && (
          <ul className="detection-list">
            {detections.map((det, i) => (
              <li key={i}>
                <CheckCircle2 size={15} />
                <span>{human(det.type)}</span>
                <b>{Math.round((det.confidence ?? 0) * 100)}% confidence</b>
              </li>
            ))}
          </ul>
        )}

        {job && (
          <dl className="notice-facts">
            {result ? (
              <>
                <div>
                  <dt>Model</dt>
                  <dd>
                    {result.model?.name ?? 'Unnamed model'}
                    {result.model?.version ? ` v${result.model.version}` : ''}
                  </dd>
                </div>
                <div>
                  <dt>Validation</dt>
                  <dd>{human(result.model?.validationStatus)}</dd>
                </div>
                <div>
                  <dt>Frames examined</dt>
                  <dd>{result.frameCount ?? '—'}</dd>
                </div>
                <div>
                  <dt>Evidence quality</dt>
                  <dd>
                    {result.quality
                      ? result.quality.eligible
                        ? 'Eligible'
                        : 'Flagged'
                      : 'Not recorded'}
                  </dd>
                </div>
              </>
            ) : (
              <>
                <div>
                  <dt>Status</dt>
                  <dd>{human(job.status)}</dd>
                </div>
                <div>
                  <dt>Attempts</dt>
                  <dd>{job.attempts}</dd>
                </div>
              </>
            )}
            <div>
              <dt>Job</dt>
              <dd>
                <code>{job.id.slice(0, 8)}</code>
              </dd>
            </div>
            <div>
              <dt>Pipeline</dt>
              <dd>{job.pipelineVersion || 'Unversioned'}</dd>
            </div>
          </dl>
        )}

        {outcome !== 'not-road' && result?.quality?.reasons?.length ? (
          <div className="notice-block">
            <strong>Quality notes</strong>
            <ul>
              {result.quality.reasons.map((r) => (
                <li key={r}>{human(r)}</li>
              ))}
            </ul>
          </div>
        ) : null}

        {next[outcome].length > 0 && (
          <div className="notice-block">
            <strong>
              {outcome === 'none'
                ? 'Before treating this road as clear'
                : outcome === 'found'
                  ? 'What happens next'
                  : 'What to do next'}
            </strong>
            <ul>
              {next[outcome].map((line) => (
                <li key={line}>{line}</li>
              ))}
            </ul>
          </div>
        )}

        <footer className="notice-actions">
          {outcome === 'found' && (
            <Link className="button secondary" href={`/surveys?id=${job?.id}`} onClick={onClose}>
              Open result
            </Link>
          )}
          <button className="button primary" onClick={onClose}>
            {outcome === 'waiting' ? 'Close' : 'I understand'}
          </button>
        </footer>
      </aside>
    </div>
  );
}
