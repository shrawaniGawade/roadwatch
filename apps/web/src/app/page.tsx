import { Suspense } from 'react';
import RoadWatch from '@/components/roadwatch';
import WorkspaceSkeleton from '@/components/workspace-skeleton';

export default function Page() {
  return (
    <Suspense fallback={<WorkspaceSkeleton />}>
      <RoadWatch section="overview" />
    </Suspense>
  );
}
