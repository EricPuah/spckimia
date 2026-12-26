import {
  DEFAULT_ANNUAL_LEAVE_DAYS,
  DEFAULT_MC_DAYS,
  resolveSiteAreaMeta,
  type CollectionPoint,
  type CustomerSite,
  type Driver,
  type DriverLeave,
  type HomeDepot,
} from '../types/logistics';

interface GeoPoint {
  lat: number;
  lng: number;
  country: 'MY' | 'SG';
  label: string;
}

export type OperationalRegion =
  | 'local_johor'
  | 'singapore'
  | 'selangor'
  | 'other_outstation';

const AREA_GEO_MAP: Record<string, GeoPoint> = {
  senai: { lat: 1.6006, lng: 103.6419, country: 'MY', label: 'Senai' },
  'senai depot': { lat: 1.6006, lng: 103.6419, country: 'MY', label: 'Senai' },
  'pasir gudang': { lat: 1.4694, lng: 103.9022, country: 'MY', label: 'Pasir Gudang' },
  'pasir gudang terminal': { lat: 1.462, lng: 103.91, country: 'MY', label: 'Pasir Gudang' },
  'ccm / pgw': { lat: 1.454, lng: 103.918, country: 'MY', label: 'CCM / PGW' },
  ccm: { lat: 1.454, lng: 103.918, country: 'MY', label: 'CCM / PGW' },
  'tmk-pgw': { lat: 1.454, lng: 103.918, country: 'MY', label: 'CCM / PGW' },
  'tanjung langsat': { lat: 1.458, lng: 104.006, country: 'MY', label: 'Tanjung Langsat' },
  'tg langsat': { lat: 1.458, lng: 104.006, country: 'MY', label: 'Tanjung Langsat' },
  'johor bahru': { lat: 1.4927, lng: 103.7414, country: 'MY', label: 'Johor Bahru' },
  jb: { lat: 1.4927, lng: 103.7414, country: 'MY', label: 'Johor Bahru' },
  johor: { lat: 1.4927, lng: 103.7414, country: 'MY', label: 'Johor Bahru' },
  skudai: { lat: 1.5374, lng: 103.6578, country: 'MY', label: 'Skudai' },
  'gelang patah': { lat: 1.4526, lng: 103.591, country: 'MY', label: 'Gelang Patah' },
  kulai: { lat: 1.6561, lng: 103.6032, country: 'MY', label: 'Kulai' },
  prpc: { lat: 1.378, lng: 104.165, country: 'MY', label: 'Pengerang' },
  pengerang: { lat: 1.378, lng: 104.165, country: 'MY', label: 'Pengerang' },
  'customs (sg)': { lat: 1.445, lng: 103.775, country: 'SG', label: 'Customs (SG)' },
  'sg customs': { lat: 1.445, lng: 103.775, country: 'SG', label: 'Customs (SG)' },
  'jb customs': { lat: 1.445, lng: 103.775, country: 'SG', label: 'Customs (SG)' },
  customs: { lat: 1.445, lng: 103.775, country: 'SG', label: 'Customs (SG)' },
  woodlands: { lat: 1.4382, lng: 103.789, country: 'SG', label: 'Woodlands' },
  kranji: { lat: 1.4252, lng: 103.7618, country: 'SG', label: 'Kranji' },
  tuas: { lat: 1.3197, lng: 103.636, country: 'SG', label: 'Tuas' },
  'jurong island': { lat: 1.266, lng: 103.699, country: 'SG', label: 'Jurong Island' },
  'cife jurong island terminal': {
    lat: 1.266,
    lng: 103.699,
    country: 'SG',
    label: 'Jurong Island',
  },
  cife: { lat: 1.266, lng: 103.699, country: 'SG', label: 'Jurong Island' },
  sembcorp: { lat: 1.266, lng: 103.699, country: 'SG', label: 'Jurong Island' },
  bukom: { lat: 1.2333, lng: 103.7667, country: 'SG', label: 'Pulau Bukom' },
  'pulau bukom': { lat: 1.2333, lng: 103.7667, country: 'SG', label: 'Pulau Bukom' },
  'pasir ris': { lat: 1.3721, lng: 103.9474, country: 'SG', label: 'Pasir Ris' },
  changi: { lat: 1.3644, lng: 103.9915, country: 'SG', label: 'Changi' },
  bewgi: { lat: 1.3644, lng: 103.9915, country: 'SG', label: 'Changi' },
  tampines: { lat: 1.3691, lng: 103.9497, country: 'SG', label: 'Tampines' },
  vsmc: { lat: 1.3691, lng: 103.9497, country: 'SG', label: 'Tampines' },
  'singapore (other)': { lat: 1.3521, lng: 103.8198, country: 'SG', label: 'Singapore' },
  singapore: { lat: 1.3521, lng: 103.8198, country: 'SG', label: 'Singapore' },
  'port klang': { lat: 3.0004, lng: 101.3928, country: 'MY', label: 'Port Klang' },
  'pelabuhan klang': { lat: 3.0004, lng: 101.3928, country: 'MY', label: 'Port Klang' },
  klang: { lat: 3.0449, lng: 101.4456, country: 'MY', label: 'Klang' },
  rawang: { lat: 3.3213, lng: 101.5767, country: 'MY', label: 'Rawang' },
  'shah alam': { lat: 3.0733, lng: 101.5185, country: 'MY', label: 'Shah Alam' },
  selangor: { lat: 3.0738, lng: 101.5183, country: 'MY', label: 'Selangor' },
  banting: { lat: 2.8136, lng: 101.5019, country: 'MY', label: 'Banting' },
  'banting chemical plant': { lat: 2.8136, lng: 101.5019, country: 'MY', label: 'Banting' },
  tmkcb: { lat: 2.8136, lng: 101.5019, country: 'MY', label: 'Banting' },
  tmkb: { lat: 2.8136, lng: 101.5019, country: 'MY', label: 'Banting' },
  'tmk chemical': { lat: 2.8136, lng: 101.5019, country: 'MY', label: 'Banting' },
  'kuala lumpur': { lat: 3.139, lng: 101.6869, country: 'MY', label: 'Kuala Lumpur' },
  melaka: { lat: 2.1896, lng: 102.2501, country: 'MY', label: 'Melaka' },
  seremban: { lat: 2.7258, lng: 101.9424, country: 'MY', label: 'Seremban' },
  nilai: { lat: 2.8155, lng: 101.7972, country: 'MY', label: 'Nilai' },
  penang: { lat: 5.4141, lng: 100.3288, country: 'MY', label: 'Penang' },
  ipoh: { lat: 4.5975, lng: 101.0901, country: 'MY', label: 'Ipoh' },
  kuantan: { lat: 3.8077, lng: 103.326, country: 'MY', label: 'Kuantan' },
  kemaman: { lat: 4.2302, lng: 103.4207, country: 'MY', label: 'Kemaman' },
};

const SORTED_AREA_GEO_ENTRIES = Object.entries(AREA_GEO_MAP).sort(
  (a, b) => b[0].length - a[0].length
);

export function resolveGeoPoint(locationText: string): GeoPoint {
  const norm = (locationText || '').trim().toLowerCase();
  if (AREA_GEO_MAP[norm]) return AREA_GEO_MAP[norm];

  if (/\btmkcb\b|\btmkb\b/.test(norm)) return AREA_GEO_MAP['tmkcb'];
  if (norm.includes('tmk-pgw') || norm.includes('tmk pgw')) return AREA_GEO_MAP['tmk-pgw'];

  for (const [key, point] of SORTED_AREA_GEO_ENTRIES) {
    if (key.length <= 3) {
      const escaped = key.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      if (new RegExp(`\\b${escaped}\\b`, 'i').test(norm)) return point;
    } else if (norm.includes(key)) {
      return point;
    }
  }
  if (norm.includes('pgw')) return AREA_GEO_MAP['ccm / pgw'];
  return AREA_GEO_MAP['pasir gudang'];
}

export function classifyOperationalRegion(locationText: string): OperationalRegion {
  const norm = (locationText || '').trim().toLowerCase();
  if (!norm) return 'local_johor';
  if (/\bcustoms\b/.test(norm)) return 'singapore';

  const meta = resolveSiteAreaMeta(locationText);
  if (meta.country === 'Singapore') return 'singapore';
  if (meta.state === 'Johor') return 'local_johor';
  if (meta.state === 'Selangor' || meta.state === 'Kuala Lumpur') return 'selangor';
  if (meta.country === 'Malaysia') return 'other_outstation';

  const geo = resolveGeoPoint(locationText);
  if (geo.country === 'SG') return 'singapore';
  if (geo.lat < 2.1) return 'local_johor';
  if (geo.lat >= 2.6 && geo.lat <= 3.6 && geo.lng < 102.1) return 'selangor';
  return 'other_outstation';
}

export function isLocalOrSingaporeRegion(region: OperationalRegion): boolean {
  return region === 'local_johor' || region === 'singapore';
}

export function isSelangorAreaRegion(region: OperationalRegion): boolean {
  return region === 'selangor';
}

export function pickupRequiresCcmEntry(pickupLocation: string): boolean {
  const norm = (pickupLocation || '').toLowerCase();
  return /\bccm\b/.test(norm) || norm.includes('ccm/pgw') || norm.includes('ccm / pgw');
}

export function locationRequiresJurongIslandPass(zoneOrName: string): boolean {
  const norm = (zoneOrName || '').toLowerCase();
  return norm.includes('jurong island') || /\bcife\b/.test(norm);
}

export function siteRequiresJurongIslandPass(site: Pick<CustomerSite, 'zone' | 'name'>): boolean {
  return locationRequiresJurongIslandPass(`${site.zone || ''} ${site.name || ''}`);
}

export function collectionPointRequiresCcmEntry(
  cp?: CollectionPoint | null,
  pickupLocation?: string
): boolean {
  if (pickupRequiresCcmEntry(pickupLocation || '')) return true;
  if (!cp) return false;
  if (cp.sicTrainingKey === 'CCM_ENTRY_PASS') return true;
  return pickupRequiresCcmEntry(`${cp.name || ''} ${cp.zone || ''}`);
}

export const MAX_NEARBY_CHAIN_KM = 100;

export function haversineDistanceKm(a: GeoPoint, b: GeoPoint): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const lat1 = toRad(a.lat);
  const lat2 = toRad(b.lat);
  const sinDLat = Math.sin(dLat / 2);
  const sinDLng = Math.sin(dLng / 2);
  const h =
    sinDLat * sinDLat +
    Math.cos(lat1) * Math.cos(lat2) * sinDLng * sinDLng;
  return 2 * 6371 * Math.asin(Math.min(1, Math.sqrt(h)));
}

export function isNearbyTurnaround(fromLocation: string, toLocation: string): boolean {
  const fromClean = (fromLocation || '').trim();
  const toClean = (toLocation || '').trim();
  if (!fromClean || !toClean) return false;
  const fromRegion = classifyOperationalRegion(fromClean);
  const toRegion = classifyOperationalRegion(toClean);
  if (fromRegion !== toRegion) return false;
  const fromGeo = resolveGeoPoint(fromClean);
  const toGeo = resolveGeoPoint(toClean);
  return haversineDistanceKm(fromGeo, toGeo) <= MAX_NEARBY_CHAIN_KM;
}

export function isLongRepositioningLeg(
  fromLocation: string,
  toLocation: string
): { isLong: boolean; approxKm: number } {
  const fromClean = (fromLocation || '').trim();
  const toClean = (toLocation || '').trim();
  if (!fromClean || !toClean) return { isLong: false, approxKm: 0 };
  const fromGeo = resolveGeoPoint(fromClean);
  const toGeo = resolveGeoPoint(toClean);
  const approxKm = Math.round(haversineDistanceKm(fromGeo, toGeo));
  const fromRegion = classifyOperationalRegion(fromClean);
  const toRegion = classifyOperationalRegion(toClean);
  const involvesOutstation =
    !isLocalOrSingaporeRegion(fromRegion) || !isLocalOrSingaporeRegion(toRegion);
  const isLong =
    approxKm > MAX_NEARBY_CHAIN_KM || (fromRegion !== toRegion && involvesOutstation);
  return { isLong, approxKm };
}

export type RouteFlowStatus = 'smooth_chain' | 'smooth' | 'backtrack' | 'long_deadhead';

export interface RouteStopInput {
  siteId: string;
  siteName: string;
  area: string;
  volumeTons: number;
}

export interface RouteProfitAnalysis {
  optimizedStopOrder: RouteStopInput[];
  optimizedAreasLabel: string;
  startLocationLabel: string;
  endTargetLabel: string;
  routeFlow: RouteFlowStatus;
  hasBacktrack: boolean;
  hasLongDeadhead: boolean;
  longDeadheadKm?: number;
  isSmoothChain: boolean;
  chainSummary: string;
  crossesSgBorder: boolean;
  routeEfficiencyPoints: number;
}

export function detectRouteBacktrack(regions: readonly OperationalRegion[]): boolean {
  const collapsed: OperationalRegion[] = [];
  for (const reg of regions) {
    if (collapsed.length === 0 || collapsed[collapsed.length - 1] !== reg) {
      collapsed.push(reg);
    }
  }
  const seen = new Set<OperationalRegion>();
  for (const reg of collapsed) {
    if (seen.has(reg)) return true;
    seen.add(reg);
  }
  return false;
}

export function optimizeOrderRoute(params: {
  homeDepot: HomeDepot;
  startLocation?: string;
  nextChainPickupLocation?: string;
  returnToDepotAfterNextPickup?: boolean;
  suppressChainBonus?: boolean;
  chainNote?: string;
  pickupLocation: string;
  stops: RouteStopInput[];
  volumeTons: number;
  isCargoOrder?: boolean;
  requiredLiters?: number;
  tankCapacityLiters?: number;
  tankCapacityTons?: number;
  isMainCouple: boolean;
  requiresTankMove?: boolean;
}): RouteProfitAnalysis {
  const depotGeo = resolveGeoPoint(params.homeDepot);
  const startGeo = resolveGeoPoint(params.startLocation || params.homeDepot);
  const endGeo = resolveGeoPoint(params.nextChainPickupLocation || params.homeDepot);
  const depotAfterEndGeo =
    params.returnToDepotAfterNextPickup &&
    params.nextChainPickupLocation &&
    endGeo.label !== depotGeo.label
      ? depotGeo
      : undefined;
  const pickupGeo = resolveGeoPoint(params.pickupLocation);

  // Drivers always visit stops in the entered order: Site 1 -> Site 2 -> ...
  const orderedStops = params.stops.map((stop) => ({
    stop,
    geo: resolveGeoPoint(stop.area || stop.siteName),
    region: classifyOperationalRegion(stop.area || stop.siteName),
  }));

  const crossesSgBorder =
    pickupGeo.country === 'SG' ||
    startGeo.country === 'SG' ||
    orderedStops.some((s) => s.geo.country === 'SG');

  const startReposition =
    params.startLocation?.trim() && params.pickupLocation?.trim()
      ? isLongRepositioningLeg(params.startLocation, params.pickupLocation)
      : { isLong: false, approxKm: 0 };

  const lastStop = orderedStops[orderedStops.length - 1];
  const lastStopLocation = lastStop ? lastStop.stop.area || lastStop.stop.siteName : '';
  const isNightReturnToCustoms =
    Boolean(params.nextChainPickupLocation?.trim()) &&
    endGeo.label === 'Customs (SG)';
  const nextReposition =
    params.nextChainPickupLocation?.trim() &&
    lastStopLocation &&
    !isNightReturnToCustoms
      ? isLongRepositioningLeg(lastStopLocation, params.nextChainPickupLocation)
      : { isLong: false, approxKm: 0 };

  const hasLongDeadhead = startReposition.isLong || nextReposition.isLong;
  const longDeadheadKm = hasLongDeadhead
    ? Math.max(
        startReposition.isLong ? startReposition.approxKm : 0,
        nextReposition.isLong ? nextReposition.approxKm : 0
      )
    : undefined;

  const isSmoothChain =
    !params.suppressChainBonus &&
    !hasLongDeadhead &&
    Boolean(params.startLocation?.trim() || params.nextChainPickupLocation?.trim());

  // Build active working regional flow (exclude normal home-depot start/end so depot location never skews scoring)
  const flowRegions: OperationalRegion[] = [];
  if (params.startLocation?.trim()) {
    flowRegions.push(classifyOperationalRegion(params.startLocation));
  }
  if (params.pickupLocation.trim()) {
    flowRegions.push(classifyOperationalRegion(params.pickupLocation));
  }
  for (const item of orderedStops) {
    flowRegions.push(item.region);
  }
  if (params.nextChainPickupLocation?.trim() && !depotAfterEndGeo) {
    flowRegions.push(classifyOperationalRegion(params.nextChainPickupLocation));
  }

  const hasBacktrack = detectRouteBacktrack(flowRegions);
  const routeFlow: RouteFlowStatus = hasBacktrack
    ? 'backtrack'
    : hasLongDeadhead
    ? 'long_deadhead'
    : isSmoothChain
    ? 'smooth_chain'
    : 'smooth';

  // Flat, depot-agnostic scoring: Senai and Pasir Gudang score identically.
  const routeEfficiencyPoints =
    routeFlow === 'smooth_chain'
      ? 18
      : routeFlow === 'backtrack' || routeFlow === 'long_deadhead'
      ? 6
      : 12;

  const optimizedAreasLabel = orderedStops
    .map((item) => item.geo.label || item.stop.area || item.stop.siteName)
    .join(' → ');

  const longDeadheadNote = startReposition.isLong
    ? `Long repositioning (${startGeo.label} → ${pickupGeo.label}, ~${startReposition.approxKm} km) — nearer unit preferred`
    : nextReposition.isLong && lastStop
    ? `Long repositioning (${lastStop.geo.label} → ${endGeo.label}, ~${nextReposition.approxKm} km) — nearer unit preferred`
    : '';

  const chainSummary =
    longDeadheadNote ||
    params.chainNote ||
    (isSmoothChain && !hasBacktrack
      ? `Smooth chain from ${startGeo.label}`
      : hasBacktrack
      ? 'Redundant routing (backtracks between regions)'
      : '');

  const endTargetLabel = params.nextChainPickupLocation
    ? depotAfterEndGeo
      ? `${endGeo.label} → ${params.homeDepot}`
      : endGeo.label
    : params.homeDepot;

  return {
    optimizedStopOrder: orderedStops.map((item) => item.stop),
    optimizedAreasLabel,
    startLocationLabel: params.startLocation ? startGeo.label : params.homeDepot,
    endTargetLabel,
    routeFlow,
    hasBacktrack,
    hasLongDeadhead,
    ...(longDeadheadKm !== undefined ? { longDeadheadKm } : {}),
    isSmoothChain,
    chainSummary,
    crossesSgBorder,
    routeEfficiencyPoints,
  };
}

export interface DriverYearlyLeaveSummary {
  year: number;
  annualUsed: number;
  annualBase: number;
  annualExtra: number;
  annualAllowed: number;
  annualRemaining: number;
  mcUsed: number;
  mcBase: number;
  mcExtra: number;
  mcAllowed: number;
  mcRemaining: number;
  emergencyUsed: number;
  unpaidUsed: number;
}

function parseIsoUtcMs(dateStr: string): number | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return null;
  const [y, m, d] = dateStr.split('-').map(Number);
  return Date.UTC(y, m - 1, d);
}

export function calculateOverlapDaysInYear(
  startDate: string,
  endDate: string,
  year: number
): number {
  const sMs = parseIsoUtcMs(startDate);
  const eMs = parseIsoUtcMs(endDate || startDate);
  if (sMs === null || eMs === null) return 0;

  const yearStartMs = Date.UTC(year, 0, 1);
  const yearEndMs = Date.UTC(year, 11, 31);
  const from = Math.max(Math.min(sMs, eMs), yearStartMs);
  const to = Math.min(Math.max(sMs, eMs), yearEndMs);
  if (to < from) return 0;
  return Math.round((to - from) / 86_400_000) + 1;
}

export function calculateDriverYearlyLeaveSummary(
  driver: Driver,
  driverLeaves: DriverLeave[],
  year: number
): DriverYearlyLeaveSummary {
  let annualUsed = 0;
  let mcUsed = 0;
  let emergencyUsed = 0;
  let unpaidUsed = 0;

  for (const lv of driverLeaves) {
    if (lv.driverId !== driver.id) continue;
    const days = calculateOverlapDaysInYear(lv.startDate, lv.endDate, year);
    if (days <= 0) continue;
    if (lv.leaveType === 'annual_leave') annualUsed += days;
    else if (lv.leaveType === 'mc') mcUsed += days;
    else if (lv.leaveType === 'emergency_leave') emergencyUsed += days;
    else if (lv.leaveType === 'unpaid_leave') unpaidUsed += days;
  }

  const annualBase = driver.annualLeaveEntitlement ?? DEFAULT_ANNUAL_LEAVE_DAYS;
  const annualExtra = driver.extraAnnualLeave ?? 0;
  const annualAllowed = annualBase + annualExtra;
  const annualRemaining = annualAllowed - annualUsed;

  const mcBase = driver.mcEntitlement ?? DEFAULT_MC_DAYS;
  const mcExtra = driver.extraMcLeave ?? 0;
  const mcAllowed = mcBase + mcExtra;
  const mcRemaining = mcAllowed - mcUsed;

  return {
    year,
    annualUsed,
    annualBase,
    annualExtra,
    annualAllowed,
    annualRemaining,
    mcUsed,
    mcBase,
    mcExtra,
    mcAllowed,
    mcRemaining,
    emergencyUsed,
    unpaidUsed,
  };
}
