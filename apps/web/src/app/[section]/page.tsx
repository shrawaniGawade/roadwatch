import { Suspense } from 'react';
import { notFound } from 'next/navigation';
import RoadWatch from '@/components/roadwatch';
import WorkspaceSkeleton from '@/components/workspace-skeleton';

const sections = [
  'overview',
  'detection',
  'defects',
  'roads',
  'fleet',
  'surveys',
  'maintenance',
  'reports',
  'report-issue',
  'settings',
];

export function generateStaticParams() {
  return sections.map((section) => ({ section }));
}

export default async function Page({ params }: { params: Promise<{ section: string }> }) {
  const { section } = await params;
  if (!sections.includes(section)) notFound();
  return (
    <Suspense fallback={<WorkspaceSkeleton />}>
      <RoadWatch section={section} />
    </Suspense>
  );
}
