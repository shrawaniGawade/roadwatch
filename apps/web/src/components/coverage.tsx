'use client';

import { useMemo, useState } from 'react';
import { Info, Layers } from 'lucide-react';
import type { DashboardData } from '@roadwatch/domain';
import { coverageSummary, coverageByRoad } from '@roadwatch/domain';
import { Empty } from './ui';
import { useTranslation } from '@/lib/i18n';

const dateLabel = (value: string | null) =>
  value && !Number.isNaN(Date.parse(value))
    ? new Date(value).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })
    : 'Never';

export default function Coverage({ data }: { data: DashboardData }) {
  const { t } = useTranslation();
  const [roadId, setRoadId] = useState('all');
  const [region, setRegion] = useState('all');
  const [since, setSince] = useState('');

  const regions = useMemo(
    () => Array.from(new Set(data.roads.map((r) => r.region))).sort(),
    [data.roads],
  );
  const filteredRoads = useMemo(
    () => data.roads.filter((r) => region === 'all' || r.region === region),
    [data.roads, region],
  );
  const filteredSegments = useMemo(() => {
    const roadIds = new Set(filteredRoads.map((r) => r.id));
    return data.segments.filter((s) => {
      if (roadId !== 'all' && s.roadId !== roadId) return false;
      if (!roadIds.has(s.roadId)) return false;
      if (since && (!s.lastSurveyAt || s.lastSurveyAt < since)) return false;
      return true;
    });
  }, [data.segments, filteredRoads, roadId, since]);

  const summary = useMemo(() => coverageSummary(filteredSegments), [filteredSegments]);
  const byRoad = useMemo(
    () => coverageByRoad(filteredRoads, filteredSegments),
    [filteredRoads, filteredSegments],
  );

  if (data.segments.length === 0) {
    return (
      <section className="content-panel">
        <div className="panel-heading">
          <div>
            <h2>{t('coverage.heading')}</h2>
            <span>{t('coverage.subtitle')}</span>
          </div>
        </div>
        <Empty icon={<Layers size={27} aria-hidden />} title={t('coverage.noSegments')}>
          {t('coverage.noSegmentsBody')}
        </Empty>
      </section>
    );
  }

  return (
    <section className="content-panel">
      <div className="panel-heading">
        <div>
          <h2>{t('coverage.heading')}</h2>
          <span>{t('coverage.subtitle')}</span>
        </div>
        <div className="coverage-filters">
          <label>
            <span>{t('coverage.filterRoad')}</span>
            <select aria-label={t('coverage.filterRoad')} value={roadId} onChange={(e) => setRoadId(e.target.value)}>
              <option value="all">{t('coverage.filterAllRoads')}</option>
              {data.roads.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.name || r.code}
                </option>
              ))}
            </select>
          </label>
          <label>
            <span>{t('coverage.filterRegion')}</span>
            <select
              aria-label={t('coverage.filterRegion')}
              value={region}
              onChange={(e) => setRegion(e.target.value)}
            >
              <option value="all">{t('coverage.filterAllRegions')}</option>
              {regions.map((r) => (
                <option key={r} value={r}>
                  {r}
                </option>
              ))}
            </select>
          </label>
          <label>
            <span>{t('coverage.filterSince')}</span>
            <input
              type="date"
              aria-label={t('coverage.filterSince')}
              value={since}
              onChange={(e) => setSince(e.target.value)}
            />
          </label>
        </div>
      </div>

      <div className="coverage-stats">
        <div className="coverage-stat">
          <span>{t('coverage.overall')}</span>
          <strong>{summary.averagePct.toFixed(1)}%</strong>
          <small>
            {summary.observedKm.toFixed(1)} / {summary.totalKm.toFixed(1)} km
          </small>
        </div>
        <div className="coverage-stat">
          <span>{t('coverage.fullySurveyed')}</span>
          <strong>{summary.fullCount}</strong>
          <small>of {summary.totalSegments} segments</small>
        </div>
        <div className="coverage-stat">
          <span>{t('coverage.unsurveyed')}</span>
          <strong>{summary.noneCount}</strong>
          <small>of {summary.totalSegments} segments</small>
        </div>
      </div>

      <p className="coverage-note">
        <Info size={15} aria-hidden />
        {t('coverage.dataNote')}
      </p>

      <div className="table-scroll">
        <table>
          <thead>
            <tr>
              <th>Road</th>
              <th>Region</th>
              <th>Segments</th>
              <th>Coverage</th>
              <th>Last recorded survey</th>
            </tr>
          </thead>
          <tbody>
            {byRoad.map((row) => (
              <tr key={row.roadId}>
                <td>{row.roadName}</td>
                <td>{row.region}</td>
                <td>{row.segmentCount}</td>
                <td>
                  <div className="coverage-bar" aria-hidden>
                    <span style={{ width: `${Math.min(100, Math.max(0, row.averagePct))}%` }} />
                  </div>
                  {row.averagePct.toFixed(0)}%
                </td>
                <td>{dateLabel(row.lastSurveyAt)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
