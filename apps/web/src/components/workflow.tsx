'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import type { DashboardData } from '@roadwatch/domain';
import { CircleAlert, TriangleAlert, X } from 'lucide-react';
import { Dialog } from './ui';

/**
 * Administration workflow. Every step is derived from workspace data, never stored,
 * so the guide cannot drift from what has actually been set up.
 */
export type WorkflowStep = {
  n: number;
  key: string;
  title: string;
  what: string;
  done: boolean;
};

export function workflowSteps(data: DashboardData | null): WorkflowStep[] {
  const roads = data?.roads.length ?? 0;
  const devices = data?.devices.length ?? 0;
  const surveys = data?.surveys.length ?? 0;
  const reviewed = data?.defects.some((d) => d.status !== 'candidate') ?? false;
  return [
    {
      n: 1,
      key: 'roads',
      title: 'Road network',
      what: 'Import the roads you are responsible for.',
      done: roads > 0,
    },
    {
      n: 2,
      key: 'fleet',
      title: 'Fleet & devices',
      what: 'Register the camera or phone that captures evidence.',
      done: devices > 0,
    },
    {
      n: 3,
      key: 'surveys',
      title: 'Surveys & capture',
      what: 'Start a survey. Photos you upload are checked by the model and the result opens as a pop-up.',
      done: surveys > 0,
    },
    {
      n: 4,
      key: 'defects',
      title: 'Defect review',
      what: 'Confirm or reject each candidate before repair.',
      done: reviewed,
    },
  ];
}

export type Blocker = {
  id: string;
  severity: 'error' | 'warning';
  title: string;
  body: string;
  href: string;
  action: string;
  /** Roles that can fix this. Others are told to ask an administrator. */
  fixedBy: string[];
};

/** Setup problems that stop evidence from being captured. Most urgent first. */
export function blockers(data: DashboardData | null): Blocker[] {
  if (!data) return [];
  const out: Blocker[] = [];
  if (!data.roads.length)
    out.push({
      id: 'no-roads',
      severity: 'error',
      title: 'No roads imported',
      body: 'Surveys and defect locations need a road network. Import your roads first.',
      href: '/roads',
      action: 'Import roads',
      fixedBy: ['admin', 'planner'],
    });
  if (!data.devices.length)
    out.push({
      id: 'no-device',
      severity: 'error',
      title: 'No capture device registered',
      body: 'A survey needs a capture device. Register a vehicle camera, CCTV or mobile device.',
      href: '/fleet',
      action: 'Register a device',
      fixedBy: ['admin'],
    });
  else if (!data.devices.some((d) => d.status === 'online'))
    out.push({
      id: 'device-offline',
      severity: 'warning',
      title: 'No capture device is online',
      body: 'Every registered device is offline or degraded. Check its connection before a field survey.',
      href: '/fleet',
      action: 'Check devices',
      fixedBy: ['admin'],
    });
  if (data.roads.length && data.devices.length && !data.surveys.some((s) => s.status === 'active'))
    out.push({
      id: 'no-survey',
      severity: 'warning',
      title: 'No active survey',
      body: 'Evidence must belong to an open survey. Start one before uploading photos.',
      href: '/surveys',
      action: 'Start a survey',
      fixedBy: ['admin', 'planner', 'crew'],
    });
  return out;
}

const roleText = (b: Blocker, role?: string) =>
  role && !b.fixedBy.includes(role) ? ' Ask an administrator to fix this.' : '';

/**
 * Priority alerts. Banners stay on screen while the problem exists. The most urgent
 * error also opens once per browser session as a pop-up so it cannot be missed.
 */
export function PriorityAlerts({
  data,
  role,
  section,
}: {
  data: DashboardData | null;
  role?: string;
  section?: string;
}) {
  // Report an issue starts a survey by itself, so a missing survey is not a problem there.
  const list = blockers(data).filter((b) => !(b.id === 'no-survey' && section === 'report-issue'));
  const top = list.find((b) => b.severity === 'error');
  const [popup, setPopup] = useState<Blocker | null>(null);
  const topId = top?.id;
  useEffect(() => {
    if (!top) {
      setPopup(null);
      return;
    }
    const key = `rw-priority-alert:${top.id}`;
    try {
      if (sessionStorage.getItem(key)) return;
      sessionStorage.setItem(key, '1');
    } catch {
      /* storage blocked: still show the pop-up */
    }
    setPopup(top);
    // `top` is derived from `topId`; re-running on every data refresh would re-open it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [topId]);
  if (!list.length) return null;
  return (
    <>
      <div className="priority-alerts" role="region" aria-label="Setup problems">
        {list.map((b, i) => (
          <div key={b.id} className={`priority-alert ${b.severity}`} role="alert">
            {b.severity === 'error' ? <CircleAlert size={18} /> : <TriangleAlert size={18} />}
            <div>
              <span className="priority-rank">Priority {i + 1}</span>
              <strong>{b.title}</strong>
              <p>
                {b.body}
                {roleText(b, role)}
              </p>
            </div>
            <Link className="button primary small" href={b.href}>
              {b.action}
            </Link>
          </div>
        ))}
      </div>
      {popup && (
        <Dialog title={popup.title} subtitle="Fix this first" onClose={() => setPopup(null)}>
          <div className="priority-popup">
            <span className="priority-popup-icon">
              <CircleAlert size={30} />
            </span>
            <p>
              {popup.body}
              {roleText(popup, role)}
            </p>
            {list.length > 1 && (
              <p className="priority-more">
                {list.length - 1} more setup {list.length - 1 === 1 ? 'problem is' : 'problems are'}{' '}
                listed at the top of the page.
              </p>
            )}
          </div>
          <div className="form-actions">
            <button className="button secondary" onClick={() => setPopup(null)}>
              <X size={15} />
              Later
            </button>
            <Link className="button primary" href={popup.href} onClick={() => setPopup(null)}>
              {popup.action}
            </Link>
          </div>
        </Dialog>
      )}
    </>
  );
}

/** Numbered sidebar guide. The first unfinished step is marked as the next one to do. */
export function StepNav({
  steps,
  section,
  pending,
  onNavigate,
}: {
  steps: WorkflowStep[];
  section: string;
  pending: number;
  onNavigate: () => void;
}) {
  const next = steps.find((s) => !s.done)?.n;
  return (
    <div className="step-nav">
      <div className="nav-group-head">
        <span>Setup guide</span>
      </div>
      {steps.map((step) => (
        <Link
          key={step.key}
          href={`/${step.key}`}
          title={step.what}
          className={`nav-item step-item ${section === step.key ? 'active' : ''} ${step.n === next ? 'is-next' : ''}`}
          onClick={onNavigate}
        >
          <span className="step-badge" aria-hidden>
            {step.n}
          </span>
          <span>{step.title}</span>
          {step.key === 'defects' && pending > 0 ? (
            <span className="nav-count">{pending}</span>
          ) : step.n === next ? (
            <span className="sr-only">Next step to do</span>
          ) : null}
        </Link>
      ))}
    </div>
  );
}
