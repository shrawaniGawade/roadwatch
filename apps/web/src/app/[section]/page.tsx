import { Suspense } from 'react';
import { notFound, redirect } from 'next/navigation';
import RoadWatch from '@/components/roadwatch';
import WorkspaceSkeleton from '@/components/workspace-skeleton';

const sections = [
  'overview',
  'defects',
  'roads',
  'fleet',
  'surveys',
  'maintenance',
  'reports',
  'report-issue',
  'settings',
  'cctv',
  'coverage',
];

export function generateStaticParams() {
  return sections.map((section) => ({ section }));
}

export default async function Page({ params }: { params: Promise<{ section: string }> }) {
  const { section } = await params;
  // The detection page was removed. Results now open as a pop-up after each upload.
  if (section === 'detection') redirect('/report-issue');
  if (!sections.includes(section)) notFound();
  return (
    <Suspense fallback={<WorkspaceSkeleton />}>
      <RoadWatch section={section} />
    </Suspense>
  );
}
