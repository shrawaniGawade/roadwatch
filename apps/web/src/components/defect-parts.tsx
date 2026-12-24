'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import type { Defect } from '@roadwatch/domain';
import { CircleAlert, MapPin } from 'lucide-react';

/** One region the model found in a photo or video frame. */
export type Part = {
  type: string;
  confidence: number;
  mask?: number[][];
  bbox?: number[];
  widthPx?: number;
  heightPx?: number;
  timeOffsetMs?: number;
};
export type PartsJob = {
  id: string;
  mediaId: string;
  result?: {
    detections?: Part[];
    observationDefectIds?: Record<string, string>;
  } | null;
};
export type DefectWithSource = Defect & { jobId?: string; observationIndex?: number };

/** Distinct, colour-blind-safe-ish colours. Each part also carries its number on the photo. */
export const PART_COLORS = [
  '#e4572e',
  '#2e86de',
  '#17a589',
  '#8e44ad',
  '#f0a202',
  '#d81b60',
  '#00838f',
  '#6d4c41',
];
export const partColor = (index: number) => PART_COLORS[index % PART_COLORS.length];

const human = (v?: string | null) =>
  v ? v.replaceAll('_', ' ').replace(/^\w/, (c) => c.toUpperCase()) : 'Not recorded';

/** Outline points for a part: its mask, else its box corners. */
function outline(part: Part): number[][] | null {
  if (part.mask && part.mask.length >= 3) return part.mask;
  if (part.bbox?.length === 4) {
    const [x1, y1, x2, y2] = part.bbox;
    return [
      [x1, y1],
      [x2, y1],
      [x2, y2],
      [x1, y2],
    ];
  }
  return null;
}

/** Size of the part on the picture in pixels. This is NOT a physical size. */
export function partPixelSize(part?: Part): { width: number; height: number } | null {
  const points = part && outline(part);
  if (!points) return null;
  const xs = points.map((p) => p[0]);
  const ys = points.map((p) => p[1]);
  return {
    width: Math.round(Math.max(...xs) - Math.min(...xs)),
    height: Math.round(Math.max(...ys) - Math.min(...ys)),
  };
}

/**
 * The photo with every part the model found, each in its own colour and number, plus a list
 * that matches. The part belonging to the open defect is drawn heavier.
 */
export default function DefectParts({
  defect,
  job,
  defects,
  onOpenDefect,
  canPlace,
}: {
  defect: DefectWithSource;
  job: PartsJob;
  defects: Defect[];
  onOpenDefect: (d: Defect) => void;
  canPlace: boolean;
}) {
  const parts = useMemo(() => job.result?.detections ?? [], [job]);
  const own = defect.observationIndex;
  const evidence = defect.evidence?.[0];
  const isVideo = evidence?.mimeType?.startsWith('video/') ?? false;
  const source = evidence?.url || `/api/v1/media/${job.mediaId}`;
  const [focus, setFocus] = useState<number | null>(own ?? null);
  const [failed, setFailed] = useState(false);
  const [currentMs, setCurrentMs] = useState(0);
  const [size, setSize] = useState({
    width: parts[own ?? 0]?.widthPx || evidence?.width || 1280,
    height: parts[own ?? 0]?.heightPx || evidence?.height || 720,
  });
  const video = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    setFocus(own ?? null);
    setFailed(false);
  }, [defect.id, own]);

  const seek = (part: Part) => {
    if (video.current && part.timeOffsetMs != null) {
      video.current.pause();
      video.current.currentTime = part.timeOffsetMs / 1000;
    }
  };
  const visible = (part: Part) =>
    !isVideo || part.timeOffsetMs == null || Math.abs(currentMs - part.timeOffsetMs) < 150;
  const stroke = Math.max(size.width / 300, 2);

  return (
    <div className="parts-view">
      <div className="parts-heading">
        <strong>
          {parts.length} {parts.length === 1 ? 'part' : 'parts'} found in this photo
        </strong>
        <span>Each colour and number matches the list.</span>
      </div>
      <div
        className="observation-media defect-evidence-media"
        style={{ aspectRatio: `${size.width} / ${size.height}` }}
      >
        {failed ? (
          <div className="inline-error" role="alert">
            <CircleAlert size={17} />
            <span>Evidence could not load. Refresh the record or check your connection.</span>
          </div>
        ) : isVideo ? (
          <video
            ref={video}
            src={source}
            controls
            preload="metadata"
            onError={() => setFailed(true)}
            onTimeUpdate={(e) => setCurrentMs(e.currentTarget.currentTime * 1000)}
            onLoadedMetadata={(e) => {
              setSize({ width: e.currentTarget.videoWidth, height: e.currentTarget.videoHeight });
              if (own != null && parts[own]) seek(parts[own]);
            }}
          />
        ) : (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={source}
            alt={`Road evidence for ${defect.code}, ${parts.length} marked parts`}
            onError={() => setFailed(true)}
            onLoad={(e) =>
              setSize({
                width: parts[own ?? 0]?.widthPx || e.currentTarget.naturalWidth,
                height: parts[own ?? 0]?.heightPx || e.currentTarget.naturalHeight,
              })
            }
          />
        )}
        {!failed && (
          <svg
            className="observation-overlay"
            viewBox={`0 0 ${size.width} ${size.height}`}
            aria-label="Detected parts, each in its own colour"
          >
            {parts.map((part, i) => {
              const points = outline(part);
              if (!points || !visible(part)) return null;
              const color = partColor(i);
              const isOwn = i === own;
              const isFocus = i === focus;
              const xs = points.map((p) => p[0]);
              const ys = points.map((p) => p[1]);
              const r = Math.max(size.width / 70, 11);
              return (
                <g key={i} opacity={focus != null && !isFocus && !isOwn ? 0.55 : 1}>
                  <polygon
                    points={points.map((p) => p.join(',')).join(' ')}
                    fill={color}
                    fillOpacity={isFocus ? 0.38 : 0.2}
                    stroke={color}
                    strokeWidth={isOwn || isFocus ? stroke * 1.9 : stroke}
                    strokeDasharray={isOwn ? undefined : `${stroke * 3} ${stroke * 2}`}
                  />
                  <circle cx={Math.min(...xs) + r} cy={Math.min(...ys) + r} r={r} fill={color} />
                  <text
                    x={Math.min(...xs) + r}
                    y={Math.min(...ys) + r}
                    fill="#fff"
                    fontSize={r * 1.15}
                    fontWeight={800}
                    textAnchor="middle"
                    dominantBaseline="central"
                  >
                    {i + 1}
                  </text>
                </g>
              );
            })}
          </svg>
        )}
      </div>
      <ul className="parts-list">
        {parts.map((part, i) => {
          const linkedId = job.result?.observationDefectIds?.[String(i)];
          const linked = linkedId ? defects.find((d) => d.id === linkedId) : undefined;
          const px = partPixelSize(part);
          return (
            <li key={i} className={`${focus === i ? 'selected' : ''} ${i === own ? 'own' : ''}`}>
              <button
                type="button"
                className="part-select"
                onClick={() => {
                  setFocus(i);
                  seek(part);
                }}
                aria-pressed={focus === i}
              >
                <span className="part-swatch" style={{ background: partColor(i) }}>
                  {i + 1}
                </span>
                <span className="part-info">
                  <strong>{human(part.type)}</strong>
                  <small>
                    {Math.round((part.confidence ?? 0) * 100)}% confidence
                    {px ? ` · ${px.width} × ${px.height} px on photo` : ''}
                  </small>
                </span>
              </button>
              <span className="part-status">
                {i === own ? (
                  <b>This defect</b>
                ) : linked ? (
                  <button type="button" className="text-link" onClick={() => onOpenDefect(linked)}>
                    {linked.code}
                  </button>
                ) : (
                  <em>Not placed yet</em>
                )}
              </span>
            </li>
          );
        })}
      </ul>
      {canPlace && parts.some((_, i) => !job.result?.observationDefectIds?.[String(i)]) && (
        <p className="parts-place">
          <MapPin size={14} />
          Parts marked “Not placed yet” need a map location before they become defects.{' '}
          <Link href={`/surveys?id=${job.id}`}>Place them on the map</Link>
        </p>
      )}
    </div>
  );
}
