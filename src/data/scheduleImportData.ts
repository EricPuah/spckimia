import {
  getNextLteNumber,
  WORKSPACE_ID,
  type CollectionPoint,
  type Customer,
  type CustomerSite,
  type DriverRecordView,
  type OrderStatus,
  type OrderStop,
  type Tank,
  type Trailer,
  type TransportOrder,
  type Truck,
} from '../types/logistics';

export const SCHEDULE_IMPORT_DEFAULT_START_DATE = '2026-12-15';

export interface ScheduleFleetSpec {
  key: 'fazdli' | 'tawfek' | 'fandy' | 'hilmi' | 'haziq';
  driverHint: string;
  truckPlate: string;
  trailerCode: string;
  tankCode: string;
  cargoType: 'HYPO';
}

export const SCHEDULE_FLEET_SPECS: ReadonlyArray<ScheduleFleetSpec> = [
  {
    key: 'fazdli',
    driverHint: 'fazdli',
    truckPlate: 'JUH1238',
    trailerCode: 'T/JA5198',
    tankCode: 'SPCU201015-5',
    cargoType: 'HYPO',
  },
  {
    key: 'tawfek',
    driverHint: 'tawfek',
    truckPlate: 'JVN5138',
    trailerCode: 'T/JA6173',
    tankCode: 'SPCU220216-2',
    cargoType: 'HYPO',
  },
  {
    key: 'fandy',
    driverHint: 'fandy',
    truckPlate: 'JWQ7738',
    trailerCode: 'T/JA7075',
    tankCode: 'SPCU230317-3',
    cargoType: 'HYPO',
  },
  {
    key: 'hilmi',
    driverHint: 'hilmi',
    truckPlate: 'JXQ1938',
    trailerCode: 'T/JA7778',
    tankCode: 'SPCU240619-2',
    cargoType: 'HYPO',
  },
  {
    key: 'haziq',
    driverHint: 'haziq',
    truckPlate: 'JYW1838',
    trailerCode: 'T/JA9132',
    tankCode: 'SPCU140801-4',
    cargoType: 'HYPO',
  },
] as const;

export interface RawScheduleEntry {
  dayOffset: number; // 0 = 2026-12-15 ... 11 = 2026-12-26
  fleetKey: ScheduleFleetSpec['key'];
  customer: 'CAL' | 'TMK' | 'Maychem' | 'CCM';
  pickupKey: 'PGW' | 'CIFE' | 'TMKCB' | 'Fortune';
  siteKey:
    | 'PCS'
    | 'Rawang'
    | 'BEWGI'
    | 'Backtank'
    | 'NPK'
    | 'Kranji'
    | 'SCP'
    | 'Sembcorp'
    | 'Penta'
    | 'Intel'
    | 'PG'
    | 'Fortune Bukom'
    | 'PRPC'
    | 'Fortune Whse'
    | 'VSMC'
    | 'CCPL';
  volumeTons: number;
  preload?: boolean;
  cancelled?: boolean;
  notes: string;
}

export interface SkippedScheduleCell {
  dayOffset: number;
  fleetKey: ScheduleFleetSpec['key'];
  label: string;
  reason: string;
}

interface SiteCatalogDef {
  key: RawScheduleEntry['siteKey'];
  name: string;
  matchTerms: string[];
  zone: string;
  sicNeeded: boolean;
  sicTrainingKey: string;
  requiresHazmat: boolean;
}

const SITE_DEFS: Record<RawScheduleEntry['siteKey'], SiteCatalogDef> = {
  PCS: {
    key: 'PCS',
    name: 'PCS (Jurong Island)',
    matchTerms: ['pcs'],
    zone: 'Jurong Island',
    sicNeeded: true,
    sicTrainingKey: 'PCS_RHS',
    requiresHazmat: true,
  },
  Rawang: {
    key: 'Rawang',
    name: 'Rawang',
    matchTerms: ['rawang'],
    zone: 'Rawang',
    sicNeeded: false,
    sicTrainingKey: '',
    requiresHazmat: true,
  },
  BEWGI: {
    key: 'BEWGI',
    name: 'BEWGI (Tuas)',
    matchTerms: ['bewgi'],
    zone: 'Tuas',
    sicNeeded: true,
    sicTrainingKey: 'BEWGI',
    requiresHazmat: true,
  },
  Backtank: {
    key: 'Backtank',
    name: 'Backtank',
    matchTerms: ['backtank', 'back tank'],
    zone: 'Pasir Gudang',
    sicNeeded: false,
    sicTrainingKey: '',
    requiresHazmat: true,
  },
  NPK: {
    key: 'NPK',
    name: 'NPK',
    matchTerms: ['npk'],
    zone: 'Pasir Gudang',
    sicNeeded: false,
    sicTrainingKey: '',
    requiresHazmat: true,
  },
  Kranji: {
    key: 'Kranji',
    name: 'Kranji',
    matchTerms: ['kranji'],
    zone: 'Kranji',
    sicNeeded: false,
    sicTrainingKey: '',
    requiresHazmat: true,
  },
  SCP: {
    key: 'SCP',
    name: 'SCP',
    matchTerms: ['scp'],
    zone: 'Singapore (Other)',
    sicNeeded: false,
    sicTrainingKey: '',
    requiresHazmat: true,
  },
  Sembcorp: {
    key: 'Sembcorp',
    name: 'Sembcorp (Jurong Island)',
    matchTerms: ['sembcorp'],
    zone: 'Jurong Island',
    sicNeeded: true,
    sicTrainingKey: 'SEMBCORP_JI',
    requiresHazmat: true,
  },
  Penta: {
    key: 'Penta',
    name: 'Penta',
    matchTerms: ['penta'],
    zone: 'Pasir Gudang',
    sicNeeded: false,
    sicTrainingKey: '',
    requiresHazmat: true,
  },
  Intel: {
    key: 'Intel',
    name: 'Intel',
    matchTerms: ['intel'],
    zone: 'Pasir Gudang',
    sicNeeded: false,
    sicTrainingKey: '',
    requiresHazmat: true,
  },
  PG: {
    key: 'PG',
    name: 'PG (Pasir Gudang)',
    matchTerms: ['pasir gudang chemical plant'],
    zone: 'Pasir Gudang',
    sicNeeded: false,
    sicTrainingKey: '',
    requiresHazmat: true,
  },
  'Fortune Bukom': {
    key: 'Fortune Bukom',
    name: 'Pulau Bukom',
    matchTerms: ['bukom'],
    zone: 'Pulau Bukom',
    sicNeeded: true,
    sicTrainingKey: 'BUKOM',
    requiresHazmat: true,
  },
  PRPC: {
    key: 'PRPC',
    name: 'PRPC (Pengerang)',
    matchTerms: ['prpc', 'pengerang'],
    zone: 'Pengerang',
    sicNeeded: false,
    sicTrainingKey: '',
    requiresHazmat: true,
  },
  'Fortune Whse': {
    key: 'Fortune Whse',
    name: 'Fortune Warehouse',
    matchTerms: ['fortune whse', 'fortune warehouse'],
    zone: 'Pasir Gudang',
    sicNeeded: false,
    sicTrainingKey: '',
    requiresHazmat: true,
  },
  VSMC: {
    key: 'VSMC',
    name: 'VSMC',
    matchTerms: ['vsmc'],
    zone: 'Singapore (Other)',
    sicNeeded: false,
    sicTrainingKey: '',
    requiresHazmat: true,
  },
  CCPL: {
    key: 'CCPL',
    name: 'CCPL',
    matchTerms: ['ccpl'],
    zone: 'Singapore (Other)',
    sicNeeded: false,
    sicTrainingKey: '',
    requiresHazmat: true,
  },
};

export const RAW_SCHEDULE_IMPORT_ENTRIES: ReadonlyArray<RawScheduleEntry> = [
  // ── Row 1: Fazdli (JUH1238 / T/JA5198 / SPCU201015-5 HYP) ──
  { dayOffset: 0, fleetKey: 'fazdli', customer: 'CAL', pickupKey: 'PGW', siteKey: 'PCS', volumeTons: 24, notes: 'Split 20+4T; cife' },
  { dayOffset: 1, fleetKey: 'fazdli', customer: 'Maychem', pickupKey: 'CIFE', siteKey: 'Rawang', volumeTons: 24, notes: 'maychem-cife-rawang 24' },
  { dayOffset: 2, fleetKey: 'fazdli', customer: 'CAL', pickupKey: 'PGW', siteKey: 'BEWGI', volumeTons: 24, preload: true, notes: 'preload' },
  { dayOffset: 3, fleetKey: 'fazdli', customer: 'CAL', pickupKey: 'PGW', siteKey: 'Backtank', volumeTons: 24, notes: 'cal-pgw-backtank 24' },
  { dayOffset: 3, fleetKey: 'fazdli', customer: 'TMK', pickupKey: 'PGW', siteKey: 'NPK', volumeTons: 20, preload: true, notes: 'preload' },
  { dayOffset: 4, fleetKey: 'fazdli', customer: 'CAL', pickupKey: 'PGW', siteKey: 'Backtank', volumeTons: 24, cancelled: true, notes: 'canceled' },
  { dayOffset: 6, fleetKey: 'fazdli', customer: 'CAL', pickupKey: 'PGW', siteKey: 'Kranji', volumeTons: 24, preload: true, notes: 'Split 20+4T; preload' },
  { dayOffset: 7, fleetKey: 'fazdli', customer: 'CAL', pickupKey: 'PGW', siteKey: 'BEWGI', volumeTons: 24, notes: 'cife' },
  { dayOffset: 8, fleetKey: 'fazdli', customer: 'Maychem', pickupKey: 'CIFE', siteKey: 'Rawang', volumeTons: 24, notes: 'tmkb' },
  { dayOffset: 9, fleetKey: 'fazdli', customer: 'CAL', pickupKey: 'TMKCB', siteKey: 'SCP', volumeTons: 24, preload: true, notes: 'Split 10+14T; preload' },
  { dayOffset: 11, fleetKey: 'fazdli', customer: 'CAL', pickupKey: 'PGW', siteKey: 'Sembcorp', volumeTons: 24, notes: 'Split 20+4T' },

  // ── Row 2: Tawfek (JVN5138 / T/JA6173 / SPCU220216-2 HYP) ──
  { dayOffset: 0, fleetKey: 'tawfek', customer: 'CAL', pickupKey: 'PGW', siteKey: 'Penta', volumeTons: 24, notes: 'Split 20+4T; sdd' },
  { dayOffset: 1, fleetKey: 'tawfek', customer: 'TMK', pickupKey: 'PGW', siteKey: 'NPK', volumeTons: 20, notes: 'tmk-pgw-npk 20' },
  { dayOffset: 1, fleetKey: 'tawfek', customer: 'TMK', pickupKey: 'PGW', siteKey: 'Intel', volumeTons: 20, preload: true, notes: 'preload' },
  { dayOffset: 2, fleetKey: 'tawfek', customer: 'CAL', pickupKey: 'PGW', siteKey: 'Kranji', volumeTons: 24, notes: 'Split 18+6T; cife' },
  { dayOffset: 3, fleetKey: 'tawfek', customer: 'Maychem', pickupKey: 'CIFE', siteKey: 'Rawang', volumeTons: 24, notes: 'maychem-cife-rawang 24' },
  { dayOffset: 4, fleetKey: 'tawfek', customer: 'CAL', pickupKey: 'PGW', siteKey: 'BEWGI', volumeTons: 24, notes: 'cal-pgw-bewgi 24' },
  { dayOffset: 6, fleetKey: 'tawfek', customer: 'CAL', pickupKey: 'PGW', siteKey: 'BEWGI', volumeTons: 24, notes: 'cife' },
  { dayOffset: 7, fleetKey: 'tawfek', customer: 'Maychem', pickupKey: 'CIFE', siteKey: 'Rawang', volumeTons: 24, notes: 'tmkb' },
  { dayOffset: 8, fleetKey: 'tawfek', customer: 'CAL', pickupKey: 'TMKCB', siteKey: 'BEWGI', volumeTons: 24, preload: true, notes: 'preload' },
  { dayOffset: 9, fleetKey: 'tawfek', customer: 'CAL', pickupKey: 'PGW', siteKey: 'BEWGI', volumeTons: 24, preload: true, notes: 'preload' },

  // ── Row 3: Fandy (JWQ7738 / T/JA7075 / SPCU230317-3 HYP) ──
  { dayOffset: 0, fleetKey: 'fandy', customer: 'CAL', pickupKey: 'PGW', siteKey: 'SCP', volumeTons: 24, notes: 'Split 10+14T; cife' },
  { dayOffset: 1, fleetKey: 'fandy', customer: 'Maychem', pickupKey: 'CIFE', siteKey: 'PG', volumeTons: 24, preload: true, notes: 'preload' },
  { dayOffset: 2, fleetKey: 'fandy', customer: 'CAL', pickupKey: 'PGW', siteKey: 'SCP', volumeTons: 24, preload: true, notes: 'Split 7+17T; preload' },
  { dayOffset: 3, fleetKey: 'fandy', customer: 'CAL', pickupKey: 'PGW', siteKey: 'BEWGI', volumeTons: 24, preload: true, notes: 'preload' },
  { dayOffset: 4, fleetKey: 'fandy', customer: 'CAL', pickupKey: 'PGW', siteKey: 'Sembcorp', volumeTons: 24, notes: 'Split 20+4T' },
  { dayOffset: 6, fleetKey: 'fandy', customer: 'CCM', pickupKey: 'Fortune', siteKey: 'Fortune Bukom', volumeTons: 20, notes: 'ccm-fortune-bukom 20' },
  { dayOffset: 7, fleetKey: 'fandy', customer: 'CAL', pickupKey: 'PGW', siteKey: 'Penta', volumeTons: 24, notes: 'Split 20+4T; sdd' },
  { dayOffset: 8, fleetKey: 'fandy', customer: 'CAL', pickupKey: 'PGW', siteKey: 'Backtank', volumeTons: 24, preload: true, notes: 'preload' },
  { dayOffset: 9, fleetKey: 'fandy', customer: 'CAL', pickupKey: 'PGW', siteKey: 'Kranji', volumeTons: 24, preload: true, notes: 'preload' },
  { dayOffset: 11, fleetKey: 'fandy', customer: 'CAL', pickupKey: 'PGW', siteKey: 'Backtank', volumeTons: 24, notes: 'cal-pgw-backtank 24' },

  // ── Row 4: Hilmi (JXQ1938 / T/JA7778 / SPCU240619-2 HYP) ──
  { dayOffset: 0, fleetKey: 'hilmi', customer: 'Maychem', pickupKey: 'CIFE', siteKey: 'Rawang', volumeTons: 24, notes: 'tmkb' },
  { dayOffset: 1, fleetKey: 'hilmi', customer: 'CAL', pickupKey: 'TMKCB', siteKey: 'BEWGI', volumeTons: 24, preload: true, notes: 'preload' },
  { dayOffset: 2, fleetKey: 'hilmi', customer: 'TMK', pickupKey: 'PGW', siteKey: 'PRPC', volumeTons: 20, preload: true, notes: 'puspakom 5pm-PASSED; preload' },
  { dayOffset: 3, fleetKey: 'hilmi', customer: 'CAL', pickupKey: 'PGW', siteKey: 'Penta', volumeTons: 24, notes: 'Split 20+4T; cife' },
  { dayOffset: 4, fleetKey: 'hilmi', customer: 'Maychem', pickupKey: 'CIFE', siteKey: 'PG', volumeTons: 24, preload: true, notes: 'preload' },
  { dayOffset: 6, fleetKey: 'hilmi', customer: 'CAL', pickupKey: 'PGW', siteKey: 'Sembcorp', volumeTons: 24, preload: true, notes: 'Split 20+4T; preload' },
  { dayOffset: 7, fleetKey: 'hilmi', customer: 'CAL', pickupKey: 'PGW', siteKey: 'PCS', volumeTons: 24, notes: 'Split 20+4T' },
  { dayOffset: 7, fleetKey: 'hilmi', customer: 'TMK', pickupKey: 'PGW', siteKey: 'Intel', volumeTons: 20, preload: true, notes: 'preload' },
  { dayOffset: 8, fleetKey: 'hilmi', customer: 'CAL', pickupKey: 'PGW', siteKey: 'VSMC', volumeTons: 24, notes: 'Split 12+12T; cife' },
  { dayOffset: 9, fleetKey: 'hilmi', customer: 'Maychem', pickupKey: 'CIFE', siteKey: 'PG', volumeTons: 24, notes: 'maychem-cife-pg 24' },
  { dayOffset: 9, fleetKey: 'hilmi', customer: 'TMK', pickupKey: 'PGW', siteKey: 'PRPC', volumeTons: 20, notes: 'tmk-pgw-prpc 20' },
  { dayOffset: 11, fleetKey: 'hilmi', customer: 'TMK', pickupKey: 'PGW', siteKey: 'NPK', volumeTons: 20, preload: true, notes: 'preload' },

  // ── Row 5: Haziq (JYW1838 / T/JA9132 / SPCU140801-4 HYP) ──
  { dayOffset: 0, fleetKey: 'haziq', customer: 'Maychem', pickupKey: 'CIFE', siteKey: 'PG', volumeTons: 24, notes: 'maychem-cife-pg 24' },
  { dayOffset: 0, fleetKey: 'haziq', customer: 'CAL', pickupKey: 'PGW', siteKey: 'Fortune Whse', volumeTons: 20, preload: true, notes: 'preload' },
  { dayOffset: 1, fleetKey: 'haziq', customer: 'CAL', pickupKey: 'PGW', siteKey: 'Backtank', volumeTons: 24, notes: 'cife' },
  { dayOffset: 2, fleetKey: 'haziq', customer: 'Maychem', pickupKey: 'CIFE', siteKey: 'Rawang', volumeTons: 24, notes: 'tmkb' },
  { dayOffset: 3, fleetKey: 'haziq', customer: 'CAL', pickupKey: 'TMKCB', siteKey: 'VSMC', volumeTons: 24, notes: 'Split 12+12T; cife' },
  { dayOffset: 4, fleetKey: 'haziq', customer: 'Maychem', pickupKey: 'CIFE', siteKey: 'Rawang', volumeTons: 24, notes: 'overnite' },
  { dayOffset: 6, fleetKey: 'haziq', customer: 'CAL', pickupKey: 'TMKCB', siteKey: 'Backtank', volumeTons: 24, notes: 'special' },
  { dayOffset: 6, fleetKey: 'haziq', customer: 'TMK', pickupKey: 'PGW', siteKey: 'NPK', volumeTons: 20, preload: true, notes: 'preload' },
  { dayOffset: 7, fleetKey: 'haziq', customer: 'CAL', pickupKey: 'PGW', siteKey: 'SCP', volumeTons: 24, preload: true, notes: 'Split 12+12T; preload' },
  { dayOffset: 8, fleetKey: 'haziq', customer: 'CCM', pickupKey: 'PGW', siteKey: 'CCPL', volumeTons: 20, notes: 'ccm-ccpl 20' },
  { dayOffset: 8, fleetKey: 'haziq', customer: 'TMK', pickupKey: 'PGW', siteKey: 'NPK', volumeTons: 20, notes: 'tmk-pgw-npk 20' },
  { dayOffset: 9, fleetKey: 'haziq', customer: 'CAL', pickupKey: 'PGW', siteKey: 'Penta', volumeTons: 24, preload: true, notes: 'Split 20+4T; preload' },
  { dayOffset: 11, fleetKey: 'haziq', customer: 'CAL', pickupKey: 'PGW', siteKey: 'BEWGI', volumeTons: 24, notes: 'cal-pgw-bewgi 24' },
];

export const SKIPPED_SCHEDULE_CELLS: ReadonlyArray<SkippedScheduleCell> = [
  { dayOffset: 5, fleetKey: 'fazdli', label: 'preload', reason: 'Preload marker only (next day order)' },
  { dayOffset: 5, fleetKey: 'tawfek', label: 'preload', reason: 'Preload marker only (next day order)' },
  { dayOffset: 5, fleetKey: 'fandy', label: 'preload', reason: 'Preload marker only (next day order)' },
  { dayOffset: 5, fleetKey: 'hilmi', label: 'rest day', reason: 'Rest day' },
  { dayOffset: 5, fleetKey: 'haziq', label: 'preload tmkcb', reason: 'Preload marker only (next day order)' },
  { dayOffset: 10, fleetKey: 'fazdli', label: 'ph-xmas', reason: 'Public Holiday (Christmas)' },
  { dayOffset: 10, fleetKey: 'tawfek', label: 'ph-xmas', reason: 'Public Holiday (Christmas)' },
  { dayOffset: 10, fleetKey: 'fandy', label: 'ph-xmas', reason: 'Public Holiday (Christmas)' },
  { dayOffset: 10, fleetKey: 'hilmi', label: 'ph-xmas', reason: 'Public Holiday (Christmas)' },
  { dayOffset: 10, fleetKey: 'haziq', label: 'ph-xmas', reason: 'Public Holiday (Christmas)' },
  { dayOffset: 11, fleetKey: 'tawfek', label: 'cuti', reason: 'Driver leave' },
];

function normAlnum(value: string): string {
  return (value || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
}

function addDaysISO(baseDateISO: string, deltaDays: number): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(baseDateISO);
  if (!match) return baseDateISO;
  const dt = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])));
  dt.setUTCDate(dt.getUTCDate() + deltaDays);
  const y = dt.getUTCFullYear();
  const m = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const d = String(dt.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function slugId(prefix: string, raw: string): string {
  const clean = raw
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 48);
  return `${prefix}_${clean || 'item'}`;
}

function resolvePickupLocation(
  pickupKey: RawScheduleEntry['pickupKey'],
  collectionPoints: readonly CollectionPoint[]
): string {
  if (pickupKey === 'PGW') {
    const match = collectionPoints.find((cp) => /ccm|pgw/i.test(cp.name));
    return match?.name ?? 'CCM / PGW';
  }
  if (pickupKey === 'CIFE') {
    const match = collectionPoints.find((cp) => /cife/i.test(cp.name));
    return match?.name ?? 'CIFE Jurong Island Terminal';
  }
  if (pickupKey === 'TMKCB') {
    const match = collectionPoints.find((cp) => /tmkcb|tmkb|banting/i.test(cp.name));
    return match?.name ?? 'TMKCB (Banting)';
  }
  const fortuneMatch = collectionPoints.find((cp) => /fortune/i.test(cp.name));
  return fortuneMatch?.name ?? 'Fortune';
}

export interface PlannedImportOrder {
  order: TransportOrder;
  fleetKey: ScheduleFleetSpec['key'];
  driverLabel: string;
  truckLabel: string;
  trailerLabel: string;
  tankLabel: string;
  driverMatched: boolean;
  truckMatched: boolean;
  trailerMatched: boolean;
  tankMatched: boolean;
  isDuplicate: boolean;
  createsNewSite: boolean;
  createsNewCustomer: boolean;
}

export interface ScheduleImportPlan {
  startDate: string;
  endDate: string;
  newCustomers: Customer[];
  newSites: CustomerSite[];
  items: PlannedImportOrder[];
  toImportOrders: TransportOrder[];
  duplicateCount: number;
  assignedCount: number;
  cancelledCount: number;
  unassignedCount: number;
  matchedFleetSummary: Array<{
    key: ScheduleFleetSpec['key'];
    label: string;
    driverName: string;
    truckPlate: string;
    trailerCode: string;
    tankCode: string;
    ok: boolean;
  }>;
}

export function buildScheduleImportPlan(params: {
  startDate: string;
  ownerId: string;
  existingOrders: readonly TransportOrder[];
  customers: readonly Customer[];
  sites: readonly CustomerSite[];
  collectionPoints: readonly CollectionPoint[];
  drivers: readonly DriverRecordView[];
  trucks: readonly Truck[];
  trailers: readonly Trailer[];
  tanks: readonly Tank[];
}): ScheduleImportPlan {
  const {
    startDate,
    ownerId,
    existingOrders,
    customers,
    sites,
    collectionPoints,
    drivers,
    trucks,
    trailers,
    tanks,
  } = params;

  const endDate = addDaysISO(startDate, 11);

  // Resolve fleet rows against live workspace assets
  const fleetResolved = new Map<
    ScheduleFleetSpec['key'],
    {
      spec: ScheduleFleetSpec;
      driver: DriverRecordView | null;
      truck: Truck | null;
      trailer: Trailer | null;
      tank: Tank | null;
    }
  >();

  for (const spec of SCHEDULE_FLEET_SPECS) {
    const driver =
      drivers.find((d) => d.name.toLowerCase().includes(spec.driverHint)) ?? null;
    const truck =
      trucks.find((t) => normAlnum(t.plateNumber) === normAlnum(spec.truckPlate)) ?? null;
    const trailer =
      trailers.find((tr) => normAlnum(tr.trailerCode) === normAlnum(spec.trailerCode)) ?? null;
    const tank =
      tanks.find((tk) => normAlnum(tk.tankCode).includes(normAlnum(spec.tankCode))) ??
      (trailer ? tanks.find((tk) => tk.currentTrailerId === trailer.id) ?? null : null);
    fleetResolved.set(spec.key, { spec, driver, truck, trailer, tank });
  }

  // Resolve or prepare customers
  const customerByKey = new Map<string, Customer>();
  const newCustomers: Customer[] = [];
  const getOrCreateCustomer = (name: RawScheduleEntry['customer']): { customer: Customer; isNew: boolean } => {
    const lower = name.toLowerCase();
    const cached = customerByKey.get(lower);
    if (cached) return { customer: cached, isNew: newCustomers.some((c) => c.id === cached.id) };

    const existing = customers.find((c) => c.name.trim().toLowerCase() === lower);
    if (existing) {
      customerByKey.set(lower, existing);
      return { customer: existing, isNew: false };
    }
    const created: Customer = {
      id: slugId('cust_imp', name),
      ownerId,
      workspaceId: WORKSPACE_ID,
      name,
      contactPerson: '',
      phone: '',
      email: '',
      address: '',
      notes: 'Created during schedule import.',
    };
    customerByKey.set(lower, created);
    newCustomers.push(created);
    return { customer: created, isNew: true };
  };

  // Resolve or prepare delivery sites
  const siteByKey = new Map<RawScheduleEntry['siteKey'], CustomerSite>();
  const newSites: CustomerSite[] = [];
  const getOrCreateSite = (siteKey: RawScheduleEntry['siteKey']): { site: CustomerSite; isNew: boolean } => {
    const cached = siteByKey.get(siteKey);
    if (cached) return { site: cached, isNew: newSites.some((s) => s.id === cached.id) };

    const def = SITE_DEFS[siteKey];
    const existing = sites.find((s) => {
      const sName = s.name.trim().toLowerCase();
      if (sName === def.name.toLowerCase()) return true;
      if (siteKey === 'PG') {
        return sName === 'pg' || sName.includes('pasir gudang chemical plant');
      }
      return def.matchTerms.some((term) => sName.includes(term));
    });
    if (existing) {
      siteByKey.set(siteKey, existing);
      return { site: existing, isNew: false };
    }

    const created: CustomerSite = {
      id: slugId('site_imp', siteKey),
      ownerId,
      workspaceId: WORKSPACE_ID,
      name: def.name,
      customerName: '',
      zone: def.zone,
      sicNeeded: def.sicNeeded,
      sicTrainingKey: def.sicTrainingKey,
      requiresHazmat: def.requiresHazmat,
      notes: 'Created during schedule import.',
    };
    siteByKey.set(siteKey, created);
    newSites.push(created);
    return { site: created, isNew: true };
  };

  // Build duplicate fingerprint index from existing orders
  const makeDupKey = (o: {
    deliveryDate: string;
    customerName: string;
    siteName: string;
    pickupLocation: string;
    volumeTons: number;
    status: OrderStatus;
    assignedDriverId: string;
  }) =>
    [
      o.deliveryDate.trim(),
      o.customerName.trim().toLowerCase(),
      o.siteName.trim().toLowerCase(),
      o.pickupLocation.trim().toLowerCase(),
      String(o.volumeTons),
      o.status === 'cancelled' ? 'cancelled' : 'active',
      o.assignedDriverId.trim().toLowerCase(),
    ].join('|');

  const existingDupKeys = new Set<string>(existingOrders.map(makeDupKey));
  const virtualOrdersForLte: Array<Pick<TransportOrder, 'lteNumber'>> = existingOrders.map((o) => ({
    lteNumber: o.lteNumber,
  }));

  const items: PlannedImportOrder[] = [];
  const toImportOrders: TransportOrder[] = [];

  for (let i = 0; i < RAW_SCHEDULE_IMPORT_ENTRIES.length; i += 1) {
    const entry = RAW_SCHEDULE_IMPORT_ENTRIES[i];
    const fleet = fleetResolved.get(entry.fleetKey)!;
    const deliveryDate = addDaysISO(startDate, entry.dayOffset);
    const collectionDate = entry.preload ? addDaysISO(deliveryDate, -1) : deliveryDate;
    const pickupLocation = resolvePickupLocation(entry.pickupKey, collectionPoints);
    const { customer, isNew: createsNewCustomer } = getOrCreateCustomer(entry.customer);
    const { site, isNew: createsNewSite } = getOrCreateSite(entry.siteKey);

    const status: OrderStatus = entry.cancelled
      ? 'cancelled'
      : fleet.driver
      ? 'assigned'
      : 'unassigned';

    const assignedDriverId = fleet.driver?.id ?? '';
    const assignedTruckId = fleet.truck?.id ?? '';
    const assignedTrailerId = fleet.trailer?.id ?? '';
    const assignedTankId = fleet.tank?.id ?? '';

    const dupKey = makeDupKey({
      deliveryDate,
      customerName: customer.name,
      siteName: site.name,
      pickupLocation,
      volumeTons: entry.volumeTons,
      status,
      assignedDriverId,
    });
    const isDuplicate = existingDupKeys.has(dupKey);

    const lteNumber = getNextLteNumber(virtualOrdersForLte);
    if (!isDuplicate) {
      virtualOrdersForLte.push({ lteNumber });
      existingDupKeys.add(dupKey);
    }

    const stop: OrderStop = {
      siteId: site.id,
      siteName: site.name,
      customerName: customer.name,
      volumeTons: entry.volumeTons,
      cargoText: '',
    };

    const orderId = `ord_imp_${deliveryDate.replace(/-/g, '')}_${entry.fleetKey}_${String(i + 1).padStart(2, '0')}`;
    const order: TransportOrder = {
      id: orderId,
      ownerId,
      workspaceId: WORKSPACE_ID,
      lteNumber,
      soNumber: '',
      customerId: customer.id,
      customerName: customer.name,
      pickupLocation,
      siteId: site.id,
      siteName: site.name,
      stops: [stop],
      cargoType: 'HYPO',
      volumeTons: entry.volumeTons,
      cargoText: '',
      collectionDate,
      deliveryDate,
      status,
      assignedDriverId,
      assignedTruckId,
      assignedTrailerId,
      assignedTankId,
      assignmentScore: 0,
      assignmentNotes: entry.cancelled ? 'Imported (cancelled in schedule)' : 'Imported from schedule',
      notes: entry.notes,
    };

    items.push({
      order,
      fleetKey: entry.fleetKey,
      driverLabel: fleet.driver?.name ?? entry.fleetKey.toUpperCase(),
      truckLabel: fleet.truck?.plateNumber ?? fleet.spec.truckPlate,
      trailerLabel: fleet.trailer?.trailerCode ?? fleet.spec.trailerCode,
      tankLabel: fleet.tank?.tankCode ?? fleet.spec.tankCode,
      driverMatched: Boolean(fleet.driver),
      truckMatched: Boolean(fleet.truck),
      trailerMatched: Boolean(fleet.trailer),
      tankMatched: Boolean(fleet.tank),
      isDuplicate,
      createsNewSite,
      createsNewCustomer,
    });

    if (!isDuplicate) {
      toImportOrders.push(order);
    }
  }

  const assignedCount = toImportOrders.filter((o) => o.status === 'assigned').length;
  const cancelledCount = toImportOrders.filter((o) => o.status === 'cancelled').length;
  const unassignedCount = toImportOrders.filter((o) => o.status === 'unassigned').length;

  const matchedFleetSummary = SCHEDULE_FLEET_SPECS.map((spec) => {
    const res = fleetResolved.get(spec.key)!;
    return {
      key: spec.key,
      label: spec.key.charAt(0).toUpperCase() + spec.key.slice(1),
      driverName: res.driver?.name ?? 'Missing',
      truckPlate: res.truck?.plateNumber ?? 'Missing',
      trailerCode: res.trailer?.trailerCode ?? 'Missing',
      tankCode: res.tank?.tankCode ?? 'Missing',
      ok: Boolean(res.driver && res.truck && res.trailer && res.tank),
    };
  });

  // Only keep new customers/sites referenced by orders that will actually be imported
  const usedCustomerIds = new Set(toImportOrders.map((o) => o.customerId));
  const usedSiteIds = new Set(toImportOrders.map((o) => o.siteId));

  return {
    startDate,
    endDate,
    newCustomers: newCustomers.filter((c) => usedCustomerIds.has(c.id)),
    newSites: newSites.filter((s) => usedSiteIds.has(s.id)),
    items,
    toImportOrders,
    duplicateCount: items.filter((it) => it.isDuplicate).length,
    assignedCount,
    cancelledCount,
    unassignedCount,
    matchedFleetSummary,
  };
}
