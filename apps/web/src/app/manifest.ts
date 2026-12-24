import type { MetadataRoute } from 'next';

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'RoadWatch — Road condition intelligence',
    short_name: 'RoadWatch',
    description: 'Inspect road conditions, review evidence, and coordinate verified maintenance.',
    start_url: '/',
    display: 'standalone',
    background_color: '#f3f6fa',
    theme_color: '#192c49',
    icons: [
      { src: '/icon.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'any' },
      { src: '/icon.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'maskable' },
    ],
  };
}
