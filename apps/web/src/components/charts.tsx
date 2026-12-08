'use client';

import { useId, useState, type ReactNode } from 'react';

/**
 * Chart primitives for RoadWatch analytics.
 *
 * Deliberately dependency-free inline SVG: the repo already ships no chart
 * library, and adding one for three small charts would outweigh the benefit.
 *
 * Colour rules (validated with the dataviz palette validator, light mode,
 * surface #ffffff):
 *   series-1 #285ddd  blue    (brand)
 *   series-2 #db702e  orange  (brand)
 *   series-3 #1baf7a  aqua
 *   series-4 #6250d6  violet
 *   series-5 #eda100  yellow
 * Worst adjacent pair: CVD dE 9.0, normal-vision dE 24.7 - both pass.
 * Aqua and yellow fall below 3:1 contrast on white, so every chart that uses
 * them carries direct value labels or a table view (the "relief" rule).
 */

export const SERIES = ['#285ddd', '#db702e', '#1baf7a', '#6250d6', '#eda100'] as const;

type Point = { label: string; value: number };

function niceMax(max: number) {
  if (max <= 0) return 5;
  const mag = Math.pow(10, Math.floor(Math.log10(max)));
  for (const step of [1, 2, 2.5, 5, 10]) {
    const candidate = step * mag;
    if (max <= candidate) return candidate;
  }
  return 10 * mag;
}

/* ------------------------------------------------------------------ */
/* Horizontal bar list - categories with long names                    */
/* ------------------------------------------------------------------ */

export function BarList({
  data,
  title,
  caption,
  emptyText = 'No data recorded yet.',
  variant = 'categorical',
  maxValue,
  colourMap,
}: {
  data: Point[];
  title: string;
  caption?: string;
  emptyText?: string;
  /**
   * categorical - each row is a distinct identity (hues in fixed slot order)
   * single      - one measure across many rows: one hue, bars differ by length
   * ordinal     - ordered scale: one hue, darkest first (most urgent leads)
   */
  variant?: 'categorical' | 'single' | 'ordinal';
  /** Override the scale's ceiling, e.g. 100 for percentage measures. */
  maxValue?: number;
  /** Explicit per-row colour, for scales that mix states (unknown vs ordered). */
  colourMap?: Record<string, string>;
}) {
  const total = data.reduce((sum, d) => sum + d.value, 0);
  const max = maxValue ?? Math.max(1, ...data.map((d) => d.value));
  const ORDINAL = ['#cde2fb', '#9ec5f4', '#6da7ec', '#3987e5', '#256abf', '#184f95'];
  const colourFor = (i: number, label: string) => {
    if (colourMap?.[label]) return colourMap[label];
    if (variant === 'single') return SERIES[0];
    if (variant === 'ordinal') {
      // Reversed: the first row is the strongest tone.
      const step =
        data.length <= 1
          ? ORDINAL.length - 1
          : Math.round(((data.length - 1 - i) / (data.length - 1)) * (ORDINAL.length - 1));
      return ORDINAL[step];
    }
    return SERIES[i % SERIES.length];
  };
  return (
    <figure className="chart chart-barlist">
      <figcaption>
        <strong>{title}</strong>
        {caption && <span>{caption}</span>}
      </figcaption>
      {data.length ? (
        <ul>
          {data.map((d, i) => (
            <li key={d.label}>
              <div className="bar-label">
                <span>
                  <i style={{ background: colourFor(i, d.label) }} aria-hidden="true" />
                  {d.label}
                </span>
                {/* Direct label - the relief rule for low-contrast fills. */}
                <b>{d.value}</b>
              </div>
              <div className="bar-track">
                <span
                  style={{
                    width: `${Math.min(100, (d.value / max) * 100)}%`,
                    background: colourFor(i, d.label),
                  }}
                />
              </div>
              <small>
                {variant === 'single'
                  ? `${Math.round((d.value / max) * 100)}% of ${max}`
                  : `${total ? Math.round((d.value / total) * 100) : 0}% of total`}
              </small>
            </li>
          ))}
        </ul>
      ) : (
        <p className="chart-empty">{emptyText}</p>
      )}
    </figure>
  );
}

/* ------------------------------------------------------------------ */
/* Donut - part-to-whole with at most five slices                      */
/* ------------------------------------------------------------------ */

export function Donut({
  data,
  title,
  caption,
  centerLabel,
  emptyText = 'No data recorded yet.',
}: {
  data: Point[];
  title: string;
  caption?: string;
  centerLabel: string;
  emptyText?: string;
}) {
  const [active, setActive] = useState<number | null>(null);
  const total = data.reduce((sum, d) => sum + d.value, 0);
  const radius = 54;
  const circumference = 2 * Math.PI * radius;
  let offset = 0;
  const shown = active != null ? data[active] : null;

  return (
    <figure className="chart chart-donut">
      <figcaption>
        <strong>{title}</strong>
        {caption && <span>{caption}</span>}
      </figcaption>
      {data.length && total ? (
        <div className="donut-body">
          <svg viewBox="0 0 140 140" role="img" aria-label={`${title}: ${total} total`}>
            <circle cx="70" cy="70" r={radius} className="donut-track" />
            {data.map((d, i) => {
              const length = total ? (d.value / total) * circumference : 0;
              const dash = ` ${Math.max(length - 2, 0)} ${circumference}`;
              const segment = (
                <circle
                  key={d.label}
                  cx="70"
                  cy="70"
                  r={radius}
                  fill="none"
                  stroke={SERIES[i % SERIES.length]}
                  strokeWidth={active === i ? 22 : 17}
                  strokeDasharray={dash}
                  strokeDashoffset={-offset}
                  transform="rotate(-90 70 70)"
                  className="donut-segment"
                  onMouseEnter={() => setActive(i)}
                  onMouseLeave={() => setActive(null)}
                />
              );
              offset += length;
              return segment;
            })}
            <text x="70" y="66" textAnchor="middle" className="donut-value">
              {shown ? shown.value : total}
            </text>
            <text x="70" y="84" textAnchor="middle" className="donut-label">
              {shown ? shown.label : centerLabel}
            </text>
          </svg>
          {/* Legend is always present for >= 2 series; identity is never colour alone. */}
          <ul className="donut-legend">
            {data.map((d, i) => (
              <li key={d.label}>
                <i style={{ background: SERIES[i % SERIES.length] }} aria-hidden="true" />
                <span>{d.label}</span>
                <b>{d.value}</b>
              </li>
            ))}
          </ul>
        </div>
      ) : (
        <p className="chart-empty">{emptyText}</p>
      )}
    </figure>
  );
}

/* ------------------------------------------------------------------ */
/* Monthly bars - change over time, single series                      */
/* ------------------------------------------------------------------ */

export function MonthlyBars({
  data,
  title,
  caption,
  emptyText = 'No dated records yet.',
  colour = SERIES[0],
}: {
  data: Point[];
  title: string;
  caption?: string;
  emptyText?: string;
  colour?: string;
}) {
  const gid = useId().replace(/[^a-zA-Z0-9]/g, '');
  const max = niceMax(Math.max(0, ...data.map((d) => d.value)));
  const width = 520;
  const height = 200;
  const pad = { top: 18, right: 8, bottom: 34, left: 34 };
  const plotW = width - pad.left - pad.right;
  const plotH = height - pad.top - pad.bottom;
  const slot = data.length ? plotW / data.length : plotW;
  const barW = Math.min(46, slot * 0.5);

  return (
    <figure className="chart chart-monthly">
      <figcaption>
        <strong>{title}</strong>
        {caption && <span>{caption}</span>}
      </figcaption>
      {data.some((d) => d.value > 0) ? (
        <svg viewBox={`0 0 ${width} ${height}`} role="img" aria-label={title} className="chart-svg">
          {/* Recessive gridlines and axis labels. */}
          {[0, 0.25, 0.5, 0.75, 1].map((t) => {
            const y = pad.top + plotH - t * plotH;
            return (
              <g key={t}>
                <line
                  x1={pad.left}
                  x2={width - pad.right}
                  y1={y}
                  y2={y}
                  className={t === 0 ? 'chart-baseline' : 'chart-grid'}
                />
                <text x={pad.left - 8} y={y + 4} textAnchor="end" className="chart-tick">
                  {Math.round(t * max)}
                </text>
              </g>
            );
          })}
          {data.map((d, i) => {
            const h = max ? (d.value / max) * plotH : 0;
            const x = pad.left + slot * i + (slot - barW) / 2;
            const y = pad.top + plotH - h;
            return (
              <g key={d.label} className="chart-bar-group">
                <title>{`${d.label}: ${d.value}`}</title>
                <rect
                  x={x}
                  y={y}
                  width={barW}
                  height={Math.max(h, d.value > 0 ? 2 : 0)}
                  rx={4}
                  fill={colour}
                />
                <text x={x + barW / 2} y={height - 12} textAnchor="middle" className="chart-tick">
                  {d.label}
                </text>
                {/* Selective direct label - only non-zero bars. */}
                {d.value > 0 && (
                  <text x={x + barW / 2} y={y - 6} textAnchor="middle" className="chart-value">
                    {d.value}
                  </text>
                )}
              </g>
            );
          })}
          <defs>
            <clipPath id={`clip-${gid}`}>
              <rect x={pad.left} y={pad.top} width={plotW} height={plotH} />
            </clipPath>
          </defs>
        </svg>
      ) : (
        <p className="chart-empty">{emptyText}</p>
      )}
    </figure>
  );
}

/* ------------------------------------------------------------------ */
/* Stacked status bar - resolved vs pending, one row                   */
/* ------------------------------------------------------------------ */

export function StatusSplit({
  resolved,
  pending,
  title,
  caption,
}: {
  resolved: number;
  pending: number;
  title: string;
  caption?: string;
}) {
  const total = resolved + pending;
  const pct = total ? Math.round((resolved / total) * 100) : 0;
  return (
    <figure className="chart chart-split">
      <figcaption>
        <strong>{title}</strong>
        {caption && <span>{caption}</span>}
      </figcaption>
      {total ? (
        <>
          <div className="split-track" role="img" aria-label={`${resolved} resolved, ${pending} pending`}>
            <span className="split-resolved" style={{ width: `${pct}%` }}>
              {pct >= 18 && <b>{resolved} resolved</b>}
            </span>
            <span className="split-pending" style={{ width: `${100 - pct}%` }}>
              {100 - pct >= 18 && <b>{pending} pending</b>}
            </span>
          </div>
          <ul className="split-legend">
            <li>
              <i className="dot-resolved" aria-hidden="true" />
              Resolved <b>{resolved}</b>
            </li>
            <li>
              <i className="dot-pending" aria-hidden="true" />
              Pending <b>{pending}</b>
            </li>
            <li>
              <i className="dot-rate" aria-hidden="true" />
              Resolution rate <b>{pct}%</b>
            </li>
          </ul>
        </>
      ) : (
        <p className="chart-empty">No closed or open records yet.</p>
      )}
    </figure>
  );
}

/* ------------------------------------------------------------------ */
/* Stat tile - a single headline number, not a chart                   */
/* ------------------------------------------------------------------ */

export function StatTile({
  label,
  value,
  unit,
  detail,
  tone = 'neutral',
  icon,
}: {
  label: string;
  value: string | number;
  unit?: string;
  detail?: ReactNode;
  tone?: 'neutral' | 'positive' | 'warning' | 'critical';
  icon?: ReactNode;
}) {
  return (
    <div className={`analytics-tile tone-${tone}`}>
      <div className="analytics-tile-head">
        <span>{label}</span>
        {icon}
      </div>
      <strong>
        {value}
        {unit && <small>{unit}</small>}
      </strong>
      {detail && <p>{detail}</p>}
    </div>
  );
}
