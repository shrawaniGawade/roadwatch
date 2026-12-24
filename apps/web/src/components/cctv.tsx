'use client';

import { CircleAlert, MapPinOff, Radio, Video, WifiOff } from 'lucide-react';
import type { DashboardData, Device, Road } from '@roadwatch/domain';
import { nearestPointOnRoad, formatChainage } from '@roadwatch/domain';
import { Badge, Empty } from './ui';
import { useTranslation } from '@/lib/i18n';

const lastSeen = (value: string | null) =>
  value && !Number.isNaN(Date.parse(value))
    ? new Date(value).toLocaleString('en-IN', {
        day: 'numeric',
        month: 'short',
        hour: '2-digit',
        minute: '2-digit',
      })
    : null;

/** Nearest road to a camera's reported position. Approximate: it is a straight-line
 * proximity match against imported road geometry, not an installed-location record
 * from the backend, which stores no camera-to-road association today. */
function nearestRoad(device: Device, roads: Road[]) {
  if (device.latitude == null || device.longitude == null || roads.length === 0) return null;
  const point: [number, number] = [device.longitude, device.latitude];
  let best: { road: Road; distanceM: number; chainageM: number } | null = null;
  for (const road of roads) {
    const hit = nearestPointOnRoad(point, road);
    if (!best || hit.distanceM < best.distanceM) best = { road, distanceM: hit.distanceM, chainageM: hit.chainageM };
  }
  return best;
}

function ConnectionIcon({ status }: { status: Device['status'] }) {
  if (status === 'online') return <Radio size={16} className="status-online" aria-hidden />;
  if (status === 'degraded') return <CircleAlert size={16} className="status-degraded" aria-hidden />;
  return <WifiOff size={16} className="status-offline" aria-hidden />;
}

function CameraCard({ device, roads }: { device: Device; roads: Road[] }) {
  const { t } = useTranslation();
  const near = nearestRoad(device, roads);
  const seen = lastSeen(device.lastSeenAt);
  return (
    <article className="cctv-card">
      <header>
        <span className="device-icon">
          <Video size={20} aria-hidden />
        </span>
        <div>
          <strong>{device.name}</strong>
          <small>{device.cameraModel || 'Camera model not specified'}</small>
        </div>
        <Badge value={device.status} />
      </header>
      <dl className="cctv-meta">
        <div>
          <dt>Connection</dt>
          <dd>
            <ConnectionIcon status={device.status} />
            {device.status === 'online' ? 'Online' : device.status === 'degraded' ? 'Degraded' : 'Offline'}
          </dd>
        </div>
        <div>
          <dt>{t('cctv.lastSeen')}</dt>
          <dd>{seen || t('cctv.neverSeen')}</dd>
        </div>
        <div>
          <dt>{t('cctv.nearestRoad')}</dt>
          <dd>
            {near ? (
              <>
                {near.road.name || near.road.code}
                <small>
                  {' '}
                  ~{Math.round(near.distanceM)} m away, chainage {formatChainage(near.chainageM)}
                </small>
              </>
            ) : (
              <>
                <MapPinOff size={14} aria-hidden /> {t('cctv.noLocation')}
              </>
            )}
          </dd>
        </div>
      </dl>
      <div className="cctv-stream">
        <Empty icon={<Video size={24} aria-hidden />} title={t('cctv.noStream')}>
          {t('cctv.noStreamBody')}
        </Empty>
      </div>
    </article>
  );
}

export default function CctvView({ data }: { data: DashboardData }) {
  const { t } = useTranslation();
  const cameras = data.devices.filter((d) => d.kind === 'cctv');
  return (
    <section className="content-panel">
      <div className="panel-heading">
        <div>
          <h2>{t('cctv.heading')}</h2>
          <span>{t('cctv.subtitle')}</span>
        </div>
      </div>
      {cameras.length === 0 ? (
        <Empty icon={<Video size={27} aria-hidden />} title={t('cctv.noCameras')}>
          {t('cctv.noCamerasBody')}
        </Empty>
      ) : (
        <div className="cctv-grid">
          {cameras.map((device) => (
            <CameraCard key={device.id} device={device} roads={data.roads} />
          ))}
        </div>
      )}
    </section>
  );
}
