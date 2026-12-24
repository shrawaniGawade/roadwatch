// English is the base dictionary. Keys are the shell/navigation strings that render
// on every workspace, plus headings for the newer CCTV, coverage and redaction UI.
// This is not a translation of every string in the application — see mr.ts for the
// same note. Workspace-specific body copy stays in English until it is migrated here.
const en = {
  'nav.overview': 'Dashboard',
  'nav.defects': 'Defect review',
  'nav.roads': 'Road network',
  'nav.fleet': 'Fleet & devices',
  'nav.surveys': 'Surveys & capture',
  'nav.maintenance': 'Maintenance',
  'nav.reports': 'Report analysis',
  'nav.reportIssue': 'Report an issue',
  'nav.settings': 'Administration',
  'nav.cctv': 'CCTV cameras',
  'nav.coverage': 'Coverage',
  'shell.signOut': 'Sign out',
  'shell.workspaceConnected': 'Workspace connected',
  'shell.refreshWorkspace': 'Refresh workspace',
  'shell.openAlerts': 'Open workspace alerts',
  'shell.searchPlaceholder': 'Search roads or defect IDs…',
  'shell.language': 'Language',
  'cctv.heading': 'CCTV cameras',
  'cctv.subtitle': 'Registered fixed cameras and their connection status',
  'cctv.noCameras': 'No fixed CCTV cameras registered',
  'cctv.noCamerasBody': 'Register one from Fleet & devices to see it listed here.',
  'cctv.noStream': 'No live stream source configured',
  'cctv.noStreamBody':
    'RoadWatch does not yet integrate a camera streaming gateway. This camera is tracked for identity and status only.',
  'cctv.nearestRoad': 'Nearest road',
  'cctv.noLocation': 'Location not set',
  'cctv.lastSeen': 'Last seen',
  'cctv.neverSeen': 'Never reported in',
  'coverage.heading': 'Survey coverage',
  'coverage.subtitle': 'Surveyed vs unsurveyed road segments',
  'coverage.noSegments': 'No road segments yet',
  'coverage.noSegmentsBody': 'Import roads to generate 100 m analysis segments.',
  'coverage.overall': 'Overall coverage',
  'coverage.fullySurveyed': 'Fully surveyed segments',
  'coverage.unsurveyed': 'Unsurveyed segments',
  'coverage.filterRoad': 'Road',
  'coverage.filterRegion': 'Region',
  'coverage.filterAllRoads': 'All roads',
  'coverage.filterAllRegions': 'All regions',
  'coverage.filterSince': 'Surveyed since',
  'coverage.dataNote':
    'Coverage percentage is read directly from each segment record. RoadWatch does not yet calculate it automatically from completed surveys, so a value only reflects what was last recorded for that segment, manually or as demonstration data.',
  'redaction.status': 'Not redacted',
  'redaction.notice':
    'Automatic face and number-plate redaction is not implemented. Review this evidence before sharing it outside the reviewing team.',
} as const;
export default en;
export type DictionaryKey = keyof typeof en;
