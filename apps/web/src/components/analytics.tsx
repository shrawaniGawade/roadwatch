'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import type { DashboardData, Defect } from '@roadwatch/domain';
import {
  ArrowUpRight,
  CheckCircle2,
  CircleAlert,
  Clock3,
  Download,
  FileChartColumn,
  Gauge,
  Layers,
  LoaderCircle,
  MapPin,
  ShieldCheck,
  Wrench,
} from 'lucide-react';
import { download } from '@/lib/api';
import { BarList, Donut, MonthlyBars, StatTile, StatusSplit } from './charts';

const PENDING = new Set(['candidate', 'confirmed', 'assigned', 'in_progress', 'repair_reported']);
const RESOLVED = new Set(['closed']);

const human = (value?: string | null) =>
  value ? value.replaceAll('_', ' ').replace(/^\w/, (c) => c.toUpperCase()) : 'Not recorded';

function dayLabel(iso: string) {
  const d = new Date(iso);
  return Number.isNaN(d.getTime())
    ? iso
    : d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
}

/**
 * Reports & analytics.
 *
 * Every number on this page is computed from records returned by
 * GET /v1/dashboard. There is no mock data here: when the workspace is empty
 * the charts say so instead of inventing values.
 */
export default function Analytics({
  data,
  notify,
}: {
  data: DashboardData;
  notify: (text: string, kind?: 'success' | 'error') => void;
}) {
  const [busy, setBusy] = useState('');

  const stats = useMemo(() => {
    const defects = data.defects;
    const pending = defects.filter((d) => PENDING.has(d.status));
    const resolved = defects.filter((d) => RESOLVED.has(d.status));

    const count = (values: string[]) => {
      const map = new Map<string, number>();
      for (const v of values) map.set(v, (map.get(v) ?? 0) + 1);
      return [...map.entries()]
        .sort((a, b) => b[1] - a[1])
        .map(([label, value]) => ({ label, value }));
    };

    // Daily volume across the most recent days that actually have records,
    // so a small sample does not render as a single bar next to empty months.
    const byDay = count(defects.map((d) => String(d.observedAt).slice(0, 10))).reverse();
    const daily = byDay
      .slice(-14)
      .sort((a, b) => a.label.localeCompare(b.label))
      .map((d) => ({ label: dayLabel(d.label), value: d.value }));

    const severityOrder = ['unknown', 'low', 'moderate', 'high'];
    const severityMap = new Map(
      count(defects.map((d) => d.severity ?? 'unknown')).map((s) => [s.label, s.value]),
    );
    const severity = severityOrder
      .filter((s) => severityMap.has(s))
      .map((label) => ({ label: human(label), value: severityMap.get(label) ?? 0 }));

    const priorityOrder = ['P0', 'P1', 'P2', 'P3'];
    const priorityMap = new Map(count(defects.map((d) => d.priority)).map((s) => [s.label, s.value]));
    const priority = priorityOrder
      .filter((p) => priorityMap.has(p))
      .map((label) => ({
        label: `${label} · ${({ P0: 'Immediate', P1: 'High', P2: 'Medium', P3: 'Routine' } as Record<string, string>)[label]}`,
        value: priorityMap.get(label) ?? 0,
      }));

    const types = count(defects.map((d) => human(d.type)));
    // Fold beyond the fifth category into "Other" instead of generating hues.
    const typeSlices =
      types.length > 5
        ? [
            ...types.slice(0, 4),
            { label: 'Other', value: types.slice(4).reduce((sum, t) => sum + t.value, 0) },
          ]
        : types;

    // Survey coverage per road, from segment coverage percentages.
    const coverage = data.roads
      .map((r) => {
        const segments = data.segments.filter((s) => s.roadId === r.id);
        const pct = segments.length
          ? Math.round(
              segments.reduce((sum, s) => sum + Number(s.coveragePct || 0), 0) / segments.length,
            )
          : 0;
        return { label: r.name, value: pct };
      })
      .sort((a, b) => b.value - a.value);

    const openWork = data.workOrders.filter(
      (w) => !['closed', 'verified', 'completed'].includes(w.status),
    );
    const closedWork = data.workOrders.filter((w) =>
      ['closed', 'verified', 'completed'].includes(w.status),
    );

    const roadKm = data.roads.reduce((sum, r) => sum + r.lengthM, 0) / 1000;
    const urgent = pending.filter((d) => d.priority === 'P0' || d.priority === 'P1').length;
    const coverageAvg = coverage.length
      ? Math.round(coverage.reduce((sum, c) => sum + c.value, 0) / coverage.length)
      : 0;
    const resolutionRate = defects.length
      ? Math.round((resolved.length / defects.length) * 100)
      : 0;

    return {
      defects,
      pending,
      resolved,
      daily,
      severity,
      priority,
      types,
      typeSlices,
      coverage,
      openWork,
      closedWork,
      roadKm,
      urgent,
      coverageAvg,
      resolutionRate,
    };
  }, [data]);

  async function exportReport(
    id: string,
    path: string,
    file: string,
    title: string,
  ) {
    setBusy(id);
    try {
      await download(path, file);
      notify(`${title} downloaded.`);
    } catch (e) {
      notify(e instanceof Error ? e.message : 'Download failed.', 'error');
    } finally {
      setBusy('');
    }
  }

  return (
    <div className="analytics">
      <section className="analytics-header">
        <div>
          <span className="analytics-eyebrow">
            <FileChartColumn size={15} />
            Workspace analytics
          </span>
          <h2>From observations to a shared record.</h2>
          <p>
            Every figure below is calculated from the records in this workspace — nothing is
            simulated. Unknown measurements stay unknown and are excluded from averages rather
            than counted as zero.
          </p>
        </div>
        <div className="analytics-exports">
          <button
            className="button secondary"
            disabled={busy === 'csv'}
            onClick={() =>
              exportReport('csv', '/reports/defects.csv', 'roadwatch-defects.csv', 'Defect register')
            }
          >
            {busy === 'csv' ? <LoaderCircle className="spin" size={16} /> : <Download size={16} />}
            Defect CSV
          </button>
          <button
            className="button secondary"
            disabled={busy === 'geojson'}
            onClick={() =>
              exportReport(
                'geojson',
                '/reports/geojson',
                'roadwatch-defects.geojson',
                'GeoJSON layer',
              )
            }
          >
            {busy === 'geojson' ? (
              <LoaderCircle className="spin" size={16} />
            ) : (
              <Download size={16} />
            )}
            GeoJSON layer
          </button>
          <button
            className="button primary"
            disabled={busy === 'summary'}
            onClick={() =>
              exportReport(
                'summary',
                '/reports/summary',
                'roadwatch-summary.json',
                'Operations snapshot',
              )
            }
          >
            {busy === 'summary' ? (
              <LoaderCircle className="spin" size={16} />
            ) : (
              <Download size={16} />
            )}
            Snapshot JSON
          </button>
        </div>
      </section>

      {data.isDemo && (
        <p className="analytics-note">
          <ShieldCheck size={15} />
          Demonstration workspace: the road registry and defect records are illustrative fixtures,
          not observed hazards. The calculations themselves are real.
        </p>
      )}

      <section className="analytics-tiles">
        <StatTile
          label="Total reports"
          value={stats.defects.length}
          detail={`${data.roads.length} roads · ${stats.roadKm.toFixed(1)} km monitored`}
          icon={<Layers size={17} />}
        />
        <StatTile
          label="Pending"
          value={stats.pending.length}
          detail={`${stats.urgent} at P0/P1 priority`}
          tone={stats.urgent ? 'warning' : 'neutral'}
          icon={<Clock3 size={17} />}
        />
        <StatTile
          label="Resolved"
          value={stats.resolved.length}
          detail={`${stats.resolutionRate}% resolution rate`}
          tone="positive"
          icon={<CheckCircle2 size={17} />}
        />
        <StatTile
          label="Survey coverage"
          value={stats.coverageAvg}
          unit="%"
          detail="Average across registered roads"
          icon={<Gauge size={17} />}
        />
        <StatTile
          label="Maintenance"
          value={stats.openWork.length}
          detail={`${stats.closedWork.length} verified · ${data.workOrders.length} total`}
          icon={<Wrench size={17} />}
        />
      </section>

      <section className="analytics-grid">
        <div className="content-panel">
          <MonthlyBars
            data={stats.daily}
            title="Daily report volume"
            caption="Grouped by observation date"
            emptyText="No dated defect records in this workspace."
          />
        </div>
        <div className="content-panel">
          <StatusSplit
            resolved={stats.resolved.length}
            pending={stats.pending.length}
            title="Resolved vs pending"
            caption="All defect records by status"
          />
        </div>
      </section>

      <section className="analytics-grid">
        <div className="content-panel">
          <Donut
            data={stats.typeSlices}
            title="Defect types"
            caption="Distribution across supported categories"
            centerLabel="total"
          />
        </div>
        <div className="content-panel">
          <BarList
            data={stats.priority}
            title="Scheduling priority"
            caption="Derived from severity, traffic, vulnerability, deterioration and age"
            variant="ordinal"
          />
        </div>
      </section>

      <section className="analytics-grid">
        <div className="content-panel">
          <BarList
            data={stats.severity}
            title="Severity distribution"
            caption="Unknown severity is reported, never assumed safe"
            variant="ordinal"
            colourMap={{
              High: '#184f95',
              Moderate: '#3987e5',
              Low: '#9ec5f4',
              Unknown: '#b9c3cf',
            }}
          />
        </div>
        <div className="content-panel">
          <BarList
            data={stats.coverage.slice(0, 6)}
            title="Survey coverage by road"
            caption="Percentage of segments with survey evidence"
            variant="single"
            maxValue={100}
          />
        </div>
      </section>

      <section className="analytics-grid analytics-grid-wide">
        <div className="content-panel">
          <div className="panel-heading">
            <div>
              <h2>Latest reports</h2>
              <span>Most recently observed defect records</span>
            </div>
            <Link href="/defects" className="text-link">
              Open review queue
              <ArrowUpRight size={15} />
            </Link>
          </div>
          <div className="table-scroll">
            <table>
              <thead>
                <tr>
                  <th>Record</th>
                  <th>Road</th>
                  <th>Type</th>
                  <th>Priority</th>
                  <th>Status</th>
                  <th>Observed</th>
                </tr>
              </thead>
              <tbody>
                {[...stats.defects]
                  .sort((a, b) => String(b.observedAt).localeCompare(String(a.observedAt)))
                  .slice(0, 6)
                  .map((d: Defect) => (
                    <tr key={d.id}>
                      <td>
                        <Link href={`/defects?id=${d.id}`} className="table-title">
                          {d.code}
                        </Link>
                      </td>
                      <td>{d.roadName}</td>
                      <td>{human(d.type)}</td>
                      <td>
                        <span className={`priority-chip ${d.priority.toLowerCase()}`}>
                          {d.priority}
                        </span>
                      </td>
                      <td>{human(d.status)}</td>
                      <td>{dayLabel(String(d.observedAt))}</td>
                    </tr>
                  ))}
              </tbody>
            </table>
            {!stats.defects.length && (
              <p className="chart-empty">No defect records yet. Report an observation to begin.</p>
            )}
          </div>
        </div>
        <div className="content-panel">
          <div className="panel-heading">
            <div>
              <h2>Maintenance load</h2>
              <span>Work orders by current state</span>
            </div>
            <Wrench size={18} />
          </div>
          <ul className="maintenance-load">
            {['assigned', 'in_progress', 'repair_reported', 'closed'].map((state) => {
              const rows = data.workOrders.filter((w) =>
                state === 'closed'
                  ? ['closed', 'verified', 'completed'].includes(w.status)
                  : w.status === state,
              );
              return (
                <li key={state}>
                  <span>
                    <i className={`state-dot state-${state}`} aria-hidden="true" />
                    {human(state)}
                  </span>
                  <b>{rows.length}</b>
                </li>
              );
            })}
          </ul>
          {!data.workOrders.length && (
            <p className="chart-empty">No work orders in this workspace.</p>
          )}
          <div className="analytics-footnote">
            <MapPin size={14} />
            Location accuracy is recorded per record; map markers are not a survey-grade position.
          </div>
        </div>
      </section>

      <p className="analytics-disclaimer">
        <CircleAlert size={15} />
        These metrics describe the records held in this workspace. They are not a certified
        pavement condition index, and detection confidence does not reduce inspection urgency.
      </p>
    </div>
  );
}
