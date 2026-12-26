import {
  areTankProductsCompatible,
  DRIVER_PASS_CATALOG,
  EMPTY_VEHICLE_EXPIRY_DATES,
  EXPIRY_WARNING_DAYS,
  LEAVE_TYPE_LABELS,
  TRUCK_CLASS_LABELS,
  getCustomerSicSpec,
  getDriverPassSpec,
  getEffectiveSicCatalog,
  getOrderCollectionDate,
  getPassExpiryWarningDays,
  getProductSpecificGravity,
  getTankCapacityLiters,
  isCargoProduct,
  normalizeProductName,
  normalizeTruckClass,
  tonsToLiters,
  truckCanPullTrailer,
  VEHICLE_EXPIRY_FIELDS,
  VEHICLE_EXPIRY_WARNING_DAYS,
  type CollectionPoint,
  type CustomerSicSpec,
  type CustomerSite,
  type DieselCard,
  type DriverLeave,
  type DriverRecordView,
  type DriverTrainingBooking,
  type MaintenancePlan,
  type MovementAssetType,
  type ProductConfig,
  type Tank,
  type Trailer,
  type TransportOrder,
  type Truck,
  type TruckMovement,
  type VehicleExpiryDates,
  type VehicleExpiryRecord,
  type Workshop,
} from '../types/logistics';
import {
  classifyOperationalRegion,
  collectionPointRequiresCcmEntry,
  isLocalOrSingaporeRegion,
  isNearbyTurnaround,
  isSelangorAreaRegion,
  locationRequiresJurongIslandPass,
  optimizeOrderRoute,
  pickupRequiresCcmEntry,
  resolveGeoPoint,
  siteRequiresJurongIslandPass,
  type RouteProfitAnalysis,
} from './routeOptimizer';

export interface DisqualifiedAsset {
  assetType: 'driver' | 'truck' | 'trailer' | 'tank';
  id: string;
  name: string;
  reasons: string[];
}

export interface SameDayOrderConflict {
  orderId: string;
  lteNumber: string;
  pickupLocation: string;
  siteName: string;
  cargoType: string;
  collectionDate: string;
  deliveryDate: string;
  status: string;
}

export interface AssignmentCandidate {
  driver: DriverRecordView;
  truck: Truck;
  trailer: Trailer | null;
  tank: Tank | null;
  score: number;
  utilizationPct: number;
  requiredLiters: number;
  tankCapacityLiters: number;
  isMainCouple: boolean;
  isStandaloneCargoTruck?: boolean;
  isDriverMainTruck: boolean;
  isFullFixedCouple: boolean;
  isBoundProductMatch: boolean;
  fixedCoupleTier: 0 | 1 | 2 | 3;
  driverWindowLoadCount: number;
  driverSameAreaLoadCount: number;
  driverSameSiteLoadCount?: number;
  movementWarnings: string[];
  trainingNotices?: string[];
  requiresTankMove: boolean;
  isChainedRoute: boolean;
  routeAnalysis: RouteProfitAnalysis;
  reasons: string[];
  warnings: string[];
}

export function getConciseCandidateNotices(cand: AssignmentCandidate): string[] {
  const notices: string[] = [];
  const pushUnique = (text: string) => {
    const clean = (text || '').trim();
    if (clean && !notices.includes(clean)) notices.push(clean);
  };

  for (const t of cand.trainingNotices ?? []) pushUnique(t);
  for (const w of cand.warnings ?? []) {
    if (
      w.toLowerCase().includes('training') ||
      w.toLowerCase().includes('changed') ||
      w.toLowerCase().includes('outside fixed couple') ||
      w.toLowerCase().includes('not driver main truck') ||
      w.toLowerCase().includes('expir') ||
      w.toLowerCase().includes('fail') ||
      w.toLowerCase().includes('workshop') ||
      w.toLowerCase().includes('puspakom') ||
      w.toLowerCase().includes('movement') ||
      w.toLowerCase().includes('ji pass') ||
      w.toLowerCase().includes('ccm pass') ||
      w.toLowerCase().includes('cross-depot') ||
      w.toLowerCase().includes('trailer at') ||
      w.toLowerCase().includes('same-day') ||
      w.toLowerCase().includes('main product is')
    ) {
      pushUnique(w);
    }
  }
  for (const r of cand.reasons ?? []) {
    if (
      r.toLowerCase().includes('relief driver') ||
      r.toLowerCase().includes('chain') ||
      r.toLowerCase().includes('same day once empty') ||
      r.toLowerCase().includes('collect same day') ||
      r.toLowerCase().includes('shared csl/koh')
    ) {
      pushUnique(r);
    }
  }
  return notices;
}

export interface AssignmentAnalysis {
  order: TransportOrder;
  site: CustomerSite | null;
  orderSites: CustomerSite[];
  matchedCollectionPoint: CollectionPoint | null;
  requiredLiters: number;
  specificGravity: number;
  sicRequired: boolean;
  hazmatRequired: boolean;
  ccmEntryRequired: boolean;
  jurongIslandRequired: boolean;
  sameDayAssignedOrders: SameDayOrderConflict[];
  sameDayUnassignedOrders: SameDayOrderConflict[];
  driverConflicts: Record<string, SameDayOrderConflict[]>;
  truckConflicts: Record<string, SameDayOrderConflict[]>;
  trailerConflicts: Record<string, SameDayOrderConflict[]>;
  tankConflicts: Record<string, SameDayOrderConflict[]>;
  hasFullFixedCoupleCandidate: boolean;
  isMonsantoDelivery?: boolean;
  monsantoReservedTrailerCode?: string;
  candidates: AssignmentCandidate[];
  disqualified: DisqualifiedAsset[];
}

export interface ManualAssignmentEvaluation {
  eligible: boolean;
  blockers: string[];
  hardBlockers: string[];
  warnings: string[];
  isFullFixedCouple: boolean;
  isDriverMainTruck: boolean;
  isMainCouple: boolean;
  coupleLabel: string;
  requiredLiters: number;
  tankCapacityLiters: number;
  utilizationPct: number;
  routeAnalysis: RouteProfitAnalysis | null;
  score: number;
}

function parseIsoDateUTC(dateStr: string): number | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return null;
  const [y, m, d] = dateStr.split('-').map(Number);
  return Date.UTC(y, m - 1, d);
}

export function diffDaysISO(fromDate: string, toDate: string): number | null {
  const fromMs = parseIsoDateUTC(fromDate);
  const toMs = parseIsoDateUTC(toDate);
  if (fromMs === null || toMs === null) return null;
  return Math.round((toMs - fromMs) / 86_400_000);
}

export function getTodayISO(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export type ExpiryHighlightLevel = 'none' | 'yellow' | 'red';

export function getExpiryHighlightLevel(
  daysLeft: number | null,
  thresholdDays: number
): ExpiryHighlightLevel {
  if (daysLeft === null || daysLeft > thresholdDays) return 'none';
  return daysLeft <= thresholdDays / 2 ? 'red' : 'yellow';
}

export function findDriverLeaveOnDate(
  driverId: string,
  dateIso: string,
  driverLeaves: DriverLeave[],
  endDateIso?: string
): DriverLeave | null {
  const start = dateIso;
  const end = endDateIso && endDateIso >= start ? endDateIso : start;
  for (const lv of driverLeaves) {
    if (lv.driverId !== driverId) continue;
    if (lv.startDate <= end && start <= lv.endDate) {
      return lv;
    }
  }
  return null;
}

export function getMaintenanceAssetType(plan: Pick<MaintenancePlan, 'assetType' | 'trailerId' | 'tankId'>): MovementAssetType {
  if (plan.assetType === 'trailer' || plan.assetType === 'tank' || plan.assetType === 'truck') {
    return plan.assetType;
  }
  if (plan.trailerId) return 'trailer';
  if (plan.tankId) return 'tank';
  return 'truck';
}

export function findTruckMaintenanceOnDate(
  truckId: string,
  dateIso: string,
  maintenancePlans: MaintenancePlan[] = [],
  endDateIso?: string
): MaintenancePlan | null {
  const start = dateIso;
  const end = endDateIso && endDateIso >= start ? endDateIso : start;
  for (const plan of maintenancePlans) {
    if (getMaintenanceAssetType(plan) !== 'truck') continue;
    if (plan.truckId !== truckId || plan.status !== 'scheduled') continue;
    if (plan.startDate <= end && start <= plan.endDate) {
      return plan;
    }
  }
  return null;
}

export function findTrailerMaintenanceOnDate(
  trailerId: string,
  dateIso: string,
  maintenancePlans: MaintenancePlan[] = [],
  endDateIso?: string
): MaintenancePlan | null {
  const start = dateIso;
  const end = endDateIso && endDateIso >= start ? endDateIso : start;
  for (const plan of maintenancePlans) {
    if (getMaintenanceAssetType(plan) !== 'trailer') continue;
    if (plan.trailerId !== trailerId || plan.status !== 'scheduled') continue;
    if (plan.startDate <= end && start <= plan.endDate) {
      return plan;
    }
  }
  return null;
}

export function findTankMaintenanceOnDate(
  tankId: string,
  dateIso: string,
  maintenancePlans: MaintenancePlan[] = [],
  endDateIso?: string
): MaintenancePlan | null {
  const start = dateIso;
  const end = endDateIso && endDateIso >= start ? endDateIso : start;
  for (const plan of maintenancePlans) {
    if (getMaintenanceAssetType(plan) !== 'tank') continue;
    if (plan.tankId !== tankId || plan.status !== 'scheduled') continue;
    if (plan.startDate <= end && start <= plan.endDate) {
      return plan;
    }
  }
  return null;
}

export function findDriverTrainingOnDate(
  driverId: string,
  dateIso: string,
  trainingBookings: DriverTrainingBooking[] = [],
  endDateIso?: string
): DriverTrainingBooking[] {
  const start = dateIso;
  const end = endDateIso && endDateIso >= start ? endDateIso : start;
  return trainingBookings.filter(
    (b) =>
      b.status === 'scheduled' &&
      b.driverId === driverId &&
      b.startDate <= end &&
      start <= b.endDate
  );
}

export function findTruckTrainingOnDate(
  truckId: string,
  dateIso: string,
  trainingBookings: DriverTrainingBooking[] = [],
  endDateIso?: string
): DriverTrainingBooking[] {
  const start = dateIso;
  const end = endDateIso && endDateIso >= start ? endDateIso : start;
  return trainingBookings.filter(
    (b) =>
      b.status === 'scheduled' &&
      b.truckId === truckId &&
      b.startDate <= end &&
      start <= b.endDate
  );
}

export function formatTrainingBookingNotice(
  booking: DriverTrainingBooking,
  scope: 'driver' | 'truck' = 'driver'
): string {
  const datePart =
    booking.startDate === booking.endDate
      ? booking.startDate
      : `${booking.startDate} to ${booking.endDate}`;
  const timePart = booking.time ? ` ${booking.time}` : '';
  const locPart = booking.location ? ` · ${booking.location}` : '';
  const prefix = scope === 'truck' ? 'Truck booked for training' : 'Booked for training';
  return `${prefix}: ${booking.trainingType} (${datePart}${timePart}${locPart}) — can still do quick delivery if time permits`;
}

export function ordersDateRangesOverlap(
  a: Pick<TransportOrder, 'collectionDate' | 'deliveryDate'>,
  b: Pick<TransportOrder, 'collectionDate' | 'deliveryDate'>
): boolean {
  const startA = getOrderCollectionDate(a);
  const endA = a.deliveryDate >= startA ? a.deliveryDate : startA;
  const startB = getOrderCollectionDate(b);
  const endB = b.deliveryDate >= startB ? b.deliveryDate : startB;
  return startA <= endB && startB <= endA;
}

/**
 * Allows same-day empty-tank turnaround chaining:
 * e.g. Order A delivers on 20/12 (tank becomes empty) and Order B collects on 20/12
 * for a later delivery on 21/12. This should chain rather than hard-block.
 */
export function isSameDayEmptyTurnaroundChain(
  prevOrder: Pick<TransportOrder, 'collectionDate' | 'deliveryDate'>,
  nextOrder: Pick<TransportOrder, 'collectionDate' | 'deliveryDate'>
): boolean {
  const prevStart = getOrderCollectionDate(prevOrder);
  const prevEnd = prevOrder.deliveryDate >= prevStart ? prevOrder.deliveryDate : prevStart;
  const nextStart = getOrderCollectionDate(nextOrder);
  const nextEnd = nextOrder.deliveryDate >= nextStart ? nextOrder.deliveryDate : nextStart;
  return prevEnd === nextStart && nextEnd > nextStart;
}

export function resolveCollectionPointForPickup(
  pickupLocation: string,
  collectionPoints: CollectionPoint[] = []
): CollectionPoint | null {
  const norm = (pickupLocation || '').trim().toLowerCase();
  if (!norm || collectionPoints.length === 0) return null;
  const exact = collectionPoints.find((cp) => cp.name.trim().toLowerCase() === norm);
  if (exact) return exact;
  return (
    collectionPoints.find((cp) => {
      const cpName = cp.name.trim().toLowerCase();
      return cpName && (norm.includes(cpName) || cpName.includes(norm));
    }) ?? null
  );
}

export function evaluateCustomerSicForDriver(
  driver: DriverRecordView,
  sicTrainingKey: string,
  referenceDate: string,
  sicCatalog?: readonly CustomerSicSpec[]
): { eligible: boolean; warning?: string; reason?: string } {
  const catalog = sicCatalog ?? getEffectiveSicCatalog();
  const spec = getCustomerSicSpec(sicTrainingKey, catalog);
  if (!spec) {
    const hasAnyValid = Object.keys(driver.customerTrainings ?? {}).some((key) => {
      const check = evaluateCustomerSicForDriver(driver, key, referenceDate, catalog);
      return check.eligible;
    });
    return hasAnyValid
      ? { eligible: true }
      : { eligible: false, reason: 'No valid Customer SIC record' };
  }

  const dateStr = driver.customerTrainings?.[spec.key] ?? '';
  if (!dateStr) {
    return {
      eligible: false,
      reason: `Missing ${spec.label} SIC (${spec.dateType === 'attd' ? 'Attd Date' : 'Exp Date'})`,
    };
  }

  if (spec.dateType === 'attd') {
    const daysSinceAttd = diffDaysISO(dateStr, referenceDate);
    if (daysSinceAttd === null) {
      return { eligible: false, reason: `Invalid ${spec.label} Attd Date` };
    }
    if (daysSinceAttd < 0) {
      return {
        eligible: false,
        reason: `${spec.label} SIC Attd Date (${dateStr}) is after ${referenceDate}`,
      };
    }
    return { eligible: true };
  }

  const daysUntilExp = diffDaysISO(referenceDate, dateStr);
  if (daysUntilExp === null) {
    return { eligible: false, reason: `Invalid ${spec.label} Exp Date` };
  }
  if (daysUntilExp < 0) {
    return {
      eligible: false,
      reason: `${spec.label} SIC expired ${dateStr} (before ${referenceDate})`,
    };
  }
  if (daysUntilExp <= EXPIRY_WARNING_DAYS.default) {
    return {
      eligible: true,
      warning: `${spec.label} SIC expiring in ${daysUntilExp}d`,
    };
  }
  return { eligible: true };
}

export function evaluateDriverPassForDate(
  driver: DriverRecordView,
  passKey: string,
  referenceDate: string
): { eligible: boolean; warning?: string; reason?: string; thresholdDays: number } {
  const label = getDriverPassSpec(passKey)?.label ?? passKey;
  const thresholdDays = getPassExpiryWarningDays(passKey);
  const dateStr = driver.driverPasses?.[passKey] ?? '';
  if (!dateStr) {
    return {
      eligible: false,
      reason: `Missing ${label}`,
      thresholdDays,
    };
  }
  const days = diffDaysISO(referenceDate, dateStr);
  if (days === null) {
    return { eligible: false, reason: `Invalid ${label} expiry date`, thresholdDays };
  }
  if (days < 0) {
    return {
      eligible: false,
      reason: `${label} expired ${dateStr} (before ${referenceDate})`,
      thresholdDays,
    };
  }
  if (days <= thresholdDays) {
    return {
      eligible: true,
      warning: `${label} expiring in ${days}d`,
      thresholdDays,
    };
  }
  return { eligible: true, thresholdDays };
}

export function evaluateJurongIslandPassForDate(
  driver: DriverRecordView,
  referenceDate: string
): { eligible: boolean; warning?: string; reason?: string } {
  const jip = driver.jurongIslandPass;
  if (!jip || !jip.passNo?.trim() || !jip.expiryDate?.trim()) {
    return {
      eligible: false,
      reason: 'Missing Jurong Island Pass',
    };
  }
  const days = diffDaysISO(referenceDate, jip.expiryDate);
  if (days === null) {
    return { eligible: false, reason: 'Invalid Jurong Island Pass expiry date' };
  }
  if (days < 0) {
    return {
      eligible: false,
      reason: `Jurong Island Pass expired ${jip.expiryDate} (before ${referenceDate})`,
    };
  }
  if (days <= EXPIRY_WARNING_DAYS.default) {
    return {
      eligible: true,
      warning: `Jurong Island Pass expiring in ${days}d`,
    };
  }
  return { eligible: true };
}

export interface DriverExpiryNotice {
  driverId: string;
  driverName: string;
  itemKey: string;
  label: string;
  expiryDate: string;
  daysLeft: number;
  thresholdDays: number;
  severity: 'expired' | 'warning';
  highlight: 'red' | 'yellow';
}

export function getDriverExpiryNotices(
  driver: DriverRecordView,
  referenceDate: string = getTodayISO(),
  sicCatalog?: readonly CustomerSicSpec[]
): DriverExpiryNotice[] {
  const notices: DriverExpiryNotice[] = [];
  const effectiveSicCatalog = sicCatalog ?? getEffectiveSicCatalog();

  const checkDate = (itemKey: string, label: string, expiryDate: string | undefined, thresholdDays: number) => {
    const clean = (expiryDate || '').trim();
    if (!clean) return;
    const daysLeft = diffDaysISO(referenceDate, clean);
    if (daysLeft === null) return;
    const level = getExpiryHighlightLevel(daysLeft, thresholdDays);
    if (level === 'none') return;
    if (daysLeft < 0) {
      notices.push({
        driverId: driver.id,
        driverName: driver.name,
        itemKey,
        label,
        expiryDate: clean,
        daysLeft,
        thresholdDays,
        severity: 'expired',
        highlight: 'red',
      });
    } else {
      notices.push({
        driverId: driver.id,
        driverName: driver.name,
        itemKey,
        label,
        expiryDate: clean,
        daysLeft,
        thresholdDays,
        severity: 'warning',
        highlight: level === 'red' ? 'red' : 'yellow',
      });
    }
  };

  checkDate('passport', 'Passport', driver.passportExpiry, EXPIRY_WARNING_DAYS.passport);
  checkDate('medical', 'Medical Check-up', driver.medicalCheckupExpiry, EXPIRY_WARNING_DAYS.medical);
  checkDate('cdl', 'CDL License', driver.cdlExpiry, EXPIRY_WARNING_DAYS.default);
  checkDate('gdl', 'GDL License', driver.gdlExpiry, EXPIRY_WARNING_DAYS.default);

  for (const pass of DRIVER_PASS_CATALOG) {
    checkDate(
      `pass_${pass.key}`,
      pass.label,
      driver.driverPasses?.[pass.key],
      getPassExpiryWarningDays(pass.key)
    );
  }

  for (const key of Object.keys(driver.driverPasses ?? {})) {
    if (!DRIVER_PASS_CATALOG.some((p) => p.key === key)) {
      checkDate(`pass_${key}`, key, driver.driverPasses?.[key], getPassExpiryWarningDays(key));
    }
  }

  if (driver.jurongIslandPass?.expiryDate) {
    checkDate(
      'jurong_island',
      'Jurong Island Pass',
      driver.jurongIslandPass.expiryDate,
      EXPIRY_WARNING_DAYS.default
    );
  }

  for (const spec of effectiveSicCatalog) {
    if (spec.dateType !== 'exp') continue;
    checkDate(
      `sic_${spec.key}`,
      `${spec.label} SIC`,
      driver.customerTrainings?.[spec.key],
      EXPIRY_WARNING_DAYS.default
    );
  }

  return notices.sort((a, b) => a.daysLeft - b.daysLeft);
}

export function countDriverComplianceAlerts(
  driver: DriverRecordView,
  referenceDate: string = getTodayISO(),
  sicCatalog?: readonly CustomerSicSpec[]
): { expiredCount: number; expiringSoonCount: number; redCount: number; yellowCount: number } {
  const notices = getDriverExpiryNotices(driver, referenceDate, sicCatalog);
  let expiredCount = 0;
  let expiringSoonCount = 0;
  let redCount = 0;
  let yellowCount = 0;
  for (const notice of notices) {
    if (notice.severity === 'expired') expiredCount += 1;
    else expiringSoonCount += 1;
    if (notice.highlight === 'red') redCount += 1;
    else yellowCount += 1;
  }
  return { expiredCount, expiringSoonCount, redCount, yellowCount };
}

function resolveOrderSites(
  order: TransportOrder,
  siteOrSites: CustomerSite | CustomerSite[] | null
): CustomerSite[] {
  if (!siteOrSites) return [];
  if (!Array.isArray(siteOrSites)) return [siteOrSites];
  const map = new Map(siteOrSites.map((s) => [s.id, s]));
  const stopSiteIds =
    order.stops && order.stops.length > 0
      ? order.stops.map((st) => st.siteId)
      : order.siteId
      ? [order.siteId]
      : [];
  const matched: CustomerSite[] = [];
  const seen = new Set<string>();
  for (const id of stopSiteIds) {
    if (seen.has(id)) continue;
    const found = map.get(id);
    if (found) {
      matched.push(found);
      seen.add(id);
    }
  }
  return matched;
}

function getOrderEndDate(order: Pick<TransportOrder, 'collectionDate' | 'deliveryDate'>): string {
  const start = getOrderCollectionDate(order);
  return order.deliveryDate >= start ? order.deliveryDate : start;
}

function getOrderLastDeliveryLocation(
  order: TransportOrder,
  siteMap: Map<string, CustomerSite>
): string {
  const lastStop =
    order.stops && order.stops.length > 0 ? order.stops[order.stops.length - 1] : null;
  const lastSite = lastStop ? siteMap.get(lastStop.siteId) : siteMap.get(order.siteId);
  return lastSite?.zone || lastStop?.siteName || order.siteName || '';
}

function orderHasOutstationDelivery(
  order: TransportOrder,
  siteMap: Map<string, CustomerSite>
): boolean {
  const stopZones =
    order.stops && order.stops.length > 0
      ? order.stops.map((st) => siteMap.get(st.siteId)?.zone || st.siteName)
      : [siteMap.get(order.siteId)?.zone || order.siteName];
  return stopZones.some((loc) => !isLocalOrSingaporeRegion(classifyOperationalRegion(loc)));
}

function orderIsSelangorDelivery(
  order: TransportOrder,
  siteMap: Map<string, CustomerSite>
): boolean {
  const stopZones =
    order.stops && order.stops.length > 0
      ? order.stops.map((st) => siteMap.get(st.siteId)?.zone || st.siteName)
      : [siteMap.get(order.siteId)?.zone || order.siteName];
  return stopZones.some((loc) => isSelangorAreaRegion(classifyOperationalRegion(loc)));
}

function orderInvolvesOutstation(
  order: TransportOrder,
  siteMap: Map<string, CustomerSite>
): boolean {
  if (!isLocalOrSingaporeRegion(classifyOperationalRegion(order.pickupLocation))) {
    return true;
  }
  return orderHasOutstationDelivery(order, siteMap);
}

export function resolveOutstationChainContext(
  truckId: string,
  driverId: string,
  targetOrder: TransportOrder,
  allOrders: TransportOrder[],
  siteMap: Map<string, CustomerSite>
): {
  startLocation?: string;
  nextChainPickupLocation?: string;
  returnToDepotAfterNextPickup?: boolean;
  involvesOutstationChain: boolean;
  chainNote?: string;
} {
  const relevant = allOrders.filter(
    (other) =>
      other.id !== targetOrder.id &&
      (other.status === 'assigned' || other.status === 'completed') &&
      (other.assignedTruckId === truckId ||
        (!other.assignedTruckId && other.assignedDriverId === driverId))
  );

  const targetStart = getOrderCollectionDate(targetOrder);
  const targetEnd = getOrderEndDate(targetOrder);
  const targetPickupRegion = classifyOperationalRegion(targetOrder.pickupLocation);
  const targetDeliveryArea = getOrderLastDeliveryLocation(targetOrder, siteMap);
  const targetDeliveryRegion = classifyOperationalRegion(targetDeliveryArea);
  const targetIsSelangor = orderIsSelangorDelivery(targetOrder, siteMap);
  const targetHasOutstation = orderInvolvesOutstation(targetOrder, siteMap);

  let prevOrder: TransportOrder | null = null;
  let minPrevDelta = 99;
  let prevIsSameDayPreload = false;
  let nextOrder: TransportOrder | null = null;
  let minNextDelta = 99;
  let nextIsSameDayPreload = false;

  for (const other of relevant) {
    const otherStart = getOrderCollectionDate(other);
    const otherEnd = getOrderEndDate(other);

    const sameDayPrevChain = isSameDayEmptyTurnaroundChain(other, targetOrder);
    const prevCollectionDelta = diffDaysISO(otherEnd, targetStart);
    if (
      sameDayPrevChain ||
      (prevCollectionDelta !== null && prevCollectionDelta === 1)
    ) {
      const effectiveDelta = sameDayPrevChain ? 0 : (prevCollectionDelta as number);
      if (
        effectiveDelta < minPrevDelta ||
        (effectiveDelta === minPrevDelta && sameDayPrevChain && !prevIsSameDayPreload)
      ) {
        minPrevDelta = effectiveDelta;
        prevOrder = other;
        prevIsSameDayPreload = sameDayPrevChain;
      }
    }

    const sameDayNextChain = isSameDayEmptyTurnaroundChain(targetOrder, other);
    const nextCollectionDelta = diffDaysISO(targetEnd, otherStart);
    if (
      sameDayNextChain ||
      (nextCollectionDelta !== null && nextCollectionDelta === 1)
    ) {
      const effectiveDelta = sameDayNextChain ? 0 : (nextCollectionDelta as number);
      if (
        effectiveDelta < minNextDelta ||
        (effectiveDelta === minNextDelta && sameDayNextChain && !nextIsSameDayPreload)
      ) {
        minNextDelta = effectiveDelta;
        nextOrder = other;
        nextIsSameDayPreload = sameDayNextChain;
      }
    }
  }

  let startLocation: string | undefined;
  let involvesOutstationChain = false;
  const noteParts: string[] = [];

  if (prevOrder) {
    const prevEnd = getOrderEndDate(prevOrder);
    const prevLastArea = getOrderLastDeliveryLocation(prevOrder, siteMap);
    const prevIsSelangor = orderIsSelangorDelivery(prevOrder, siteMap);
    const prevHasOutstation = orderInvolvesOutstation(prevOrder, siteMap);
    const prevDeliveryRegion = classifyOperationalRegion(prevLastArea);

    if (prevIsSameDayPreload) {
      // Coming out of Singapore to load at Pasir Gudang / local Johor is treated as a reset.
      const isSgToLocalReset =
        prevDeliveryRegion === 'singapore' && targetPickupRegion === 'local_johor';
      const isNearbyPrevChain = isNearbyTurnaround(prevLastArea, targetOrder.pickupLocation);
      if (!isSgToLocalReset && prevLastArea) {
        startLocation = prevLastArea;
        if (isNearbyPrevChain && (prevHasOutstation || targetHasOutstation)) {
          involvesOutstationChain = true;
          noteParts.push(
            `Chain after ${prevOrder.lteNumber} delivery (${prevEnd} @ ${prevLastArea}) — collect same day once empty`
          );
        }
      }
    } else if (prevIsSelangor && minPrevDelta === 1) {
      // Selangor delivery returning at night goes straight to Customs for Singapore next day.
      if (targetPickupRegion === 'singapore') {
        startLocation = 'Customs (SG)';
        involvesOutstationChain = true;
        noteParts.push(
          `Straight to Customs after ${prevEnd} (${prevLastArea}) night return for Singapore`
        );
      }
      // If targetOrder loads in Johor or Selangor next day, driver already returned down south at night -> starts from home depot.
    } else if (!isLocalOrSingaporeRegion(prevDeliveryRegion) && minPrevDelta === 1) {
      // Non-local, non-Selangor outstation corridor (e.g. Penang / Kuantan multi-day outstation)
      if (!isLocalOrSingaporeRegion(targetPickupRegion) && prevLastArea) {
        startLocation = prevLastArea;
        involvesOutstationChain = true;
        noteParts.push(`Chained from ${prevEnd} (${prevLastArea})`);
      }
    }
    // Local (Johor) and Singapore deliveries without same-day preload return straight to home depot.
  }

  let nextChainPickupLocation: string | undefined;
  let returnToDepotAfterNextPickup = false;

  if (nextOrder && nextOrder.pickupLocation) {
    const nextPickupRegion = classifyOperationalRegion(nextOrder.pickupLocation);
    const nextDeliveryArea = getOrderLastDeliveryLocation(nextOrder, siteMap);
    const nextDeliveryRegion = classifyOperationalRegion(nextDeliveryArea);
    const nextHasOutstation = orderInvolvesOutstation(nextOrder, siteMap);

    if (targetIsSelangor) {
      if (nextIsSameDayPreload) {
        // Preloading in/near Selangor on delivery day (e.g. Rawang -> TMKCB -> SG next day)
        const isNearbyNextChain = isNearbyTurnaround(targetDeliveryArea, nextOrder.pickupLocation);
        nextChainPickupLocation = nextOrder.pickupLocation;
        returnToDepotAfterNextPickup = false;
        if (isNearbyNextChain) {
          involvesOutstationChain = true;
          noteParts.push(
            `Same-day empty pickup for ${nextOrder.lteNumber} (${nextOrder.deliveryDate} · ${nextOrder.pickupLocation})`
          );
        }
      } else if (
        minNextDelta === 1 &&
        (nextPickupRegion === 'singapore' || nextDeliveryRegion === 'singapore')
      ) {
        // Night return from Selangor skips home depot and heads straight to Customs for SG next day.
        nextChainPickupLocation = 'Customs (SG)';
        returnToDepotAfterNextPickup = false;
        involvesOutstationChain = true;
        noteParts.push(
          `Night return straight to Customs for ${nextOrder.deliveryDate} Singapore (${nextOrder.lteNumber})`
        );
      }
    } else if (isLocalOrSingaporeRegion(targetDeliveryRegion) && !targetHasOutstation) {
      // Local (Johor) or Singapore delivery: go to same-day preload first if planned, then back to home depot.
      if (nextIsSameDayPreload) {
        nextChainPickupLocation = nextOrder.pickupLocation;
        returnToDepotAfterNextPickup = true;
        if (nextHasOutstation && isNearbyTurnaround(targetDeliveryArea, nextOrder.pickupLocation)) {
          involvesOutstationChain = true;
        }
      }
      // If no same-day preload, driver returns straight to home depot (nextChainPickupLocation remains undefined).
    } else {
      // Other outstation delivery (or Selangor pickup -> local delivery)
      if (nextIsSameDayPreload) {
        const isNearbyNextChain = isNearbyTurnaround(targetDeliveryArea, nextOrder.pickupLocation);
        nextChainPickupLocation = nextOrder.pickupLocation;
        returnToDepotAfterNextPickup = isLocalOrSingaporeRegion(targetDeliveryRegion);
        if (isNearbyNextChain && (targetHasOutstation || nextHasOutstation)) {
          involvesOutstationChain = true;
          noteParts.push(
            `Same-day empty pickup for ${nextOrder.lteNumber} (${nextOrder.deliveryDate} · ${nextOrder.pickupLocation})`
          );
        }
      } else if (minNextDelta === 1 && !isLocalOrSingaporeRegion(nextPickupRegion)) {
        nextChainPickupLocation = nextOrder.pickupLocation;
        returnToDepotAfterNextPickup = false;
        involvesOutstationChain = true;
        noteParts.push(`Next ${nextOrder.deliveryDate} (${nextOrder.pickupLocation})`);
      }
    }
  }

  return {
    startLocation,
    nextChainPickupLocation,
    returnToDepotAfterNextPickup,
    involvesOutstationChain,
    chainNote: noteParts.length > 0 ? noteParts.join(' · ') : undefined,
  };
}

interface MovementOrderEvaluation {
  scoreAdjustment: number;
  hasConflict: boolean;
  suggestedStartLocation?: string;
  reasons: string[];
  warnings: string[];
}

function addDaysIsoLocal(isoDate: string, deltaDays: number): string {
  const ms = parseIsoDateUTC(isoDate);
  if (ms === null) return isoDate;
  const d = new Date(ms + deltaDays * 86_400_000);
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, '0');
  const day = String(d.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function evaluateAssetMovementsForOrder(params: {
  truck: Truck;
  trailerId?: string;
  tankId?: string;
  order: TransportOrder;
  destinationArea: string;
  truckMovements: TruckMovement[];
  workshops: Workshop[];
}): MovementOrderEvaluation {
  const {
    truck,
    trailerId = '',
    tankId = '',
    order,
    destinationArea,
    truckMovements,
    workshops,
  } = params;

  if (truckMovements.length === 0) {
    return { scoreAdjustment: 0, hasConflict: false, reasons: [], warnings: [] };
  }

  const workshopMap = new Map(workshops.map((w) => [w.id, w]));
  const matching = truckMovements.filter((mv) => {
    if (mv.outcome === 'cancelled') return false;
    const assetType = getMovementAssetType(mv);
    if (assetType === 'truck') return mv.truckId === truck.id;
    if (assetType === 'trailer') return Boolean(trailerId) && mv.trailerId === trailerId;
    if (assetType === 'tank') return Boolean(tankId) && mv.tankId === tankId;
    return false;
  });

  if (matching.length === 0) {
    return { scoreAdjustment: 0, hasConflict: false, reasons: [], warnings: [] };
  }

  const orderStartDate = getOrderCollectionDate(order);
  const orderEndDate =
    order.deliveryDate >= orderStartDate ? order.deliveryDate : orderStartDate;
  const dayBeforeStart = addDaysIsoLocal(orderStartDate, -1);
  const dayAfterEnd = addDaysIsoLocal(orderEndDate, 1);

  let scoreAdjustment = 0;
  let hasConflict = false;
  const reasons: string[] = [];
  const warnings: string[] = [];

  const getMvLocationText = (mv: TruckMovement): { raw: string; areaLabel: string } => {
    const wrk = mv.workshopId ? workshopMap.get(mv.workshopId) : undefined;
    const raw = [mv.location, wrk?.location, wrk?.address, wrk?.name]
      .filter((s) => Boolean(s && s.trim()))
      .join(' ');
    const areaLabel =
      wrk?.location?.trim() || (raw.trim() ? resolveGeoPoint(raw).label : truck.homeDepot);
    return { raw, areaLabel };
  };

  // 1. Overlapping planned / in-progress movements on order dates
  const pickupRegion = classifyOperationalRegion(order.pickupLocation);
  for (const mv of matching) {
    if (mv.outcome !== 'planned' && mv.outcome !== 'in_progress') continue;
    if (mv.date < orderStartDate || mv.date > orderEndDate) continue;

    const { raw, areaLabel } = getMvLocationText(mv);
    const mvRegion = raw.trim() ? classifyOperationalRegion(raw) : pickupRegion;
    const isFarRegion =
      isLocalOrSingaporeRegion(mvRegion) !== isLocalOrSingaporeRegion(pickupRegion) ||
      (mvRegion !== pickupRegion && !isLocalOrSingaporeRegion(mvRegion));
    hasConflict = true;
    if (isFarRegion) {
      scoreAdjustment -= 18;
      warnings.push(
        `Scheduled ${mv.movementType} on ${mv.date} in ${areaLabel} (different region from ${order.pickupLocation})`
      );
    } else {
      scoreAdjustment -= 6;
      warnings.push(
        `Same-day ${mv.movementType} on ${mv.date} in ${areaLabel}${mv.time ? ` @ ${mv.time}` : ''}`
      );
    }
  }

  // 2. Unresolved failed PUSPAKOM / workshop inspections on or before order end date
  for (const mv of matching) {
    if (mv.outcome !== 'failed') continue;
    if (mv.date > orderEndDate) continue;
    const resolvedLater = matching.some(
      (other) =>
        other.id !== mv.id &&
        (other.outcome === 'passed' || other.outcome === 'completed') &&
        other.movementType.trim().toLowerCase() === mv.movementType.trim().toLowerCase() &&
        other.date >= mv.date &&
        other.date <= orderEndDate
    );
    if (!resolvedLater) {
      hasConflict = true;
      scoreAdjustment -= 10;
      warnings.push(
        `Unresolved failed ${mv.movementType} (${mv.date}) — confirm clearance before dispatch`
      );
    }
  }

  // 3. Pre-dispatch positioning from recent completed/passed or prior-day movement
  let suggestedStartLocation: string | undefined;
  const positioningCandidates = matching
    .filter(
      (mv) =>
        mv.outcome !== 'failed' &&
        mv.date >= dayBeforeStart &&
        mv.date <= orderStartDate &&
        (mv.outcome === 'completed' || mv.outcome === 'passed' || mv.date < orderStartDate)
    )
    .sort((a, b) => {
      if (a.date !== b.date) return b.date.localeCompare(a.date);
      return (b.time || '').localeCompare(a.time || '');
    });

  for (const mv of positioningCandidates) {
    const { raw, areaLabel } = getMvLocationText(mv);
    if (!raw.trim()) continue;
    const mvPt = resolveGeoPoint(raw);
    const mvRegion = classifyOperationalRegion(raw);
    if (!isLocalOrSingaporeRegion(mvRegion) && mvRegion === pickupRegion) {
      suggestedStartLocation = mvPt.label;
      scoreAdjustment += 4;
      reasons.push(`Positioned near ${areaLabel} via ${mv.movementType} (${mv.date})`);
      break;
    }
  }

  // 4. Next-day planned movement alignment relative to last delivery stop
  const dropRegion = classifyOperationalRegion(destinationArea);
  const nextMovements = matching.filter(
    (mv) =>
      (mv.outcome === 'planned' || mv.outcome === 'in_progress') &&
      mv.date > orderEndDate &&
      mv.date <= dayAfterEnd
  );
  for (const mv of nextMovements) {
    const { raw, areaLabel } = getMvLocationText(mv);
    if (!raw.trim()) continue;
    const mvRegion = classifyOperationalRegion(raw);
    if (mvRegion === dropRegion) {
      scoreAdjustment += 4;
      reasons.push(`Next ${mv.movementType} in ${areaLabel} (${mv.date}) aligned with delivery area`);
    } else if (isLocalOrSingaporeRegion(mvRegion) !== isLocalOrSingaporeRegion(dropRegion)) {
      scoreAdjustment -= 8;
      warnings.push(
        `Next-day ${mv.movementType} in ${areaLabel} (${mv.date}) after ${resolveGeoPoint(destinationArea).label} delivery`
      );
    }
  }

  return {
    scoreAdjustment,
    hasConflict,
    suggestedStartLocation,
    reasons,
    warnings,
  };
}

function getOrderLastDestinationArea(
  order: TransportOrder,
  siteMap: Map<string, CustomerSite>
): string {
  const lastStop =
    order.stops && order.stops.length > 0 ? order.stops[order.stops.length - 1] : null;
  const lastSite = lastStop ? siteMap.get(lastStop.siteId) : siteMap.get(order.siteId);
  return lastSite?.zone || lastStop?.siteName || order.siteName || '';
}

export function countDriverFairnessWorkload(
  driverId: string,
  targetOrder: TransportOrder,
  allOrders: TransportOrder[],
  siteMap: Map<string, CustomerSite>,
  windowDays: number = 14
): { windowLoadCount: number; sameAreaLoadCount: number; sameSiteLoadCount: number } {
  const targetArea = resolveGeoPoint(getOrderLastDestinationArea(targetOrder, siteMap)).label;
  const targetSiteKey = (targetOrder.siteId || targetOrder.siteName || '').trim().toLowerCase();
  let windowLoadCount = 0;
  let sameAreaLoadCount = 0;
  let sameSiteLoadCount = 0;

  for (const other of allOrders) {
    if (other.id === targetOrder.id) continue;
    if (other.assignedDriverId !== driverId) continue;
    if (other.status !== 'assigned' && other.status !== 'completed') {
      continue;
    }
    const delta = diffDaysISO(targetOrder.deliveryDate, other.deliveryDate);
    if (delta === null || Math.abs(delta) > windowDays) continue;
    windowLoadCount += 1;
    const otherArea = resolveGeoPoint(getOrderLastDestinationArea(other, siteMap)).label;
    if (otherArea === targetArea) {
      sameAreaLoadCount += 1;
    }
    const otherSiteKey = (other.siteId || other.siteName || '').trim().toLowerCase();
    if (targetSiteKey && otherSiteKey === targetSiteKey) {
      sameSiteLoadCount += 1;
    }
  }

  return { windowLoadCount, sameAreaLoadCount, sameSiteLoadCount };
}

export function evaluateDriverForOrder(
  driver: DriverRecordView,
  order: TransportOrder,
  siteOrSites: CustomerSite | CustomerSite[] | null,
  busyDriverIds: Set<string>,
  driverLeaves: DriverLeave[] = [],
  collectionPoints: CollectionPoint[] = [],
  sicCatalog?: readonly CustomerSicSpec[]
): {
  eligible: boolean;
  reasons: string[];
  sicWarnings: string[];
} {
  const reasons: string[] = [];
  const sicWarnings: string[] = [];
  const orderSites = resolveOrderSites(order, siteOrSites);
  const matchedCp = resolveCollectionPointForPickup(order.pickupLocation, collectionPoints);
  const hazmatRequired =
    orderSites.some((s) => s.requiresHazmat) || Boolean(matchedCp?.requiresHazmat);
  const normalizedCargo = normalizeProductName(order.cargoType);

  const ccmRequired =
    pickupRequiresCcmEntry(order.pickupLocation) ||
    collectionPointRequiresCcmEntry(matchedCp, order.pickupLocation);
  const jurongIslandRequired =
    orderSites.some((s) => siteRequiresJurongIslandPass(s)) ||
    locationRequiresJurongIslandPass(
      matchedCp ? `${matchedCp.zone} ${matchedCp.name}` : order.pickupLocation
    );

  if (driver.employmentStatus === 'NON ACTIVE') {
    reasons.push('Driver employment status is NON ACTIVE');
  }

  if (driver.availability !== 'available') {
    reasons.push(`Driver status is ${driver.availability.replace('_', ' ')}`);
  }

  const orderStartDate = getOrderCollectionDate(order);
  const orderEndDate =
    order.deliveryDate >= orderStartDate ? order.deliveryDate : orderStartDate;

  const leave = findDriverLeaveOnDate(
    driver.id,
    orderStartDate,
    driverLeaves,
    orderEndDate
  );
  if (leave) {
    reasons.push(
      `On ${LEAVE_TYPE_LABELS[leave.leaveType]} (${leave.startDate} to ${leave.endDate})`
    );
  }

  if (busyDriverIds.has(driver.id)) {
    reasons.push(
      orderStartDate !== orderEndDate
        ? `Already scheduled (${orderStartDate} to ${orderEndDate})`
        : `Already scheduled on ${order.deliveryDate}`
    );
  }

  const allowed = (driver.allowedProducts ?? []).map((p) => normalizeProductName(p));
  if (!allowed.includes(normalizedCargo)) {
    reasons.push(`Not cleared for product "${normalizedCargo}"`);
  }

  if (driver.cdlExpiry) {
    const cdlDays = diffDaysISO(order.deliveryDate, driver.cdlExpiry);
    if (cdlDays !== null && cdlDays < 0) {
      reasons.push(`CDL expired ${driver.cdlExpiry} (before ${order.deliveryDate})`);
    } else if (cdlDays !== null && cdlDays <= EXPIRY_WARNING_DAYS.default) {
      sicWarnings.push(`CDL expiring in ${cdlDays}d`);
    }
  }

  if (driver.gdlExpiry) {
    const gdlDays = diffDaysISO(order.deliveryDate, driver.gdlExpiry);
    if (gdlDays !== null && gdlDays < 0) {
      reasons.push(`GDL expired ${driver.gdlExpiry} (before ${order.deliveryDate})`);
    } else if (gdlDays !== null && gdlDays <= EXPIRY_WARNING_DAYS.default) {
      sicWarnings.push(`GDL expiring in ${gdlDays}d`);
    }
  }

  if (driver.medicalCheckupExpiry) {
    const medDays = diffDaysISO(order.deliveryDate, driver.medicalCheckupExpiry);
    if (medDays !== null && medDays < 0) {
      reasons.push(
        `Medical Check-up expired ${driver.medicalCheckupExpiry} (before ${order.deliveryDate})`
      );
    } else if (medDays !== null && medDays <= EXPIRY_WARNING_DAYS.medical) {
      sicWarnings.push(`Medical Check-up expiring in ${medDays}d`);
    }
  }

  const sgTokens = ['tuas', 'jurong island', 'woodlands', 'pasir ris', 'changi', 'singapore', 'cife'];
  const crossesSgSite =
    orderSites.some((s) =>
      sgTokens.some((k) => `${s.zone} ${s.name}`.toLowerCase().includes(k))
    ) ||
    sgTokens.some((k) =>
      `${matchedCp?.zone || ''} ${matchedCp?.name || ''} ${order.pickupLocation}`
        .toLowerCase()
        .includes(k)
    );
  if (crossesSgSite && driver.passportExpiry) {
    const passDays = diffDaysISO(order.deliveryDate, driver.passportExpiry);
    if (passDays !== null && passDays < 0) {
      reasons.push(`Passport expired ${driver.passportExpiry} (before ${order.deliveryDate})`);
    } else if (passDays !== null && passDays <= EXPIRY_WARNING_DAYS.passport) {
      sicWarnings.push(`Passport expiring in ${passDays}d`);
    }
  }

  if (ccmRequired) {
    const ccmCheck = evaluateDriverPassForDate(driver, 'CCM_ENTRY_PASS', order.deliveryDate);
    if (!ccmCheck.eligible && ccmCheck.reason) {
      reasons.push(`${ccmCheck.reason} (needed for ${order.pickupLocation})`);
    } else if (ccmCheck.warning) {
      sicWarnings.push(ccmCheck.warning);
    }
  }

  if (jurongIslandRequired) {
    const jipCheck = evaluateJurongIslandPassForDate(driver, order.deliveryDate);
    if (!jipCheck.eligible && jipCheck.reason) {
      reasons.push(jipCheck.reason);
    } else if (jipCheck.warning) {
      sicWarnings.push(jipCheck.warning);
    }
  }

  if (matchedCp?.sicNeeded && matchedCp.sicTrainingKey) {
    const cpKey = matchedCp.sicTrainingKey;
    if (cpKey !== 'CCM_ENTRY_PASS' && cpKey !== 'JURONG_ISLAND_PASS') {
      const cpCheck = getDriverPassSpec(cpKey)
        ? evaluateDriverPassForDate(driver, cpKey, order.deliveryDate)
        : evaluateCustomerSicForDriver(driver, cpKey, order.deliveryDate, sicCatalog);
      if (!cpCheck.eligible && cpCheck.reason) {
        const msg = `${cpCheck.reason} (pickup ${matchedCp.name})`;
        if (!reasons.includes(msg)) reasons.push(msg);
      } else if (cpCheck.warning && !sicWarnings.includes(cpCheck.warning)) {
        sicWarnings.push(cpCheck.warning);
      }
    }
  }

  for (const site of orderSites) {
    if (!site.sicNeeded) continue;
    const custRes = evaluateCustomerSicForDriver(
      driver,
      site.sicTrainingKey || '',
      order.deliveryDate,
      sicCatalog
    );
    if (!custRes.eligible && custRes.reason) {
      if (!reasons.includes(custRes.reason)) reasons.push(custRes.reason);
    } else if (custRes.warning && !sicWarnings.includes(custRes.warning)) {
      sicWarnings.push(custRes.warning);
    }
  }

  if (hazmatRequired) {
    const hazmatPassDate = driver.driverPasses?.HAZMAT;
    if (hazmatPassDate) {
      const hazmatCheck = evaluateDriverPassForDate(driver, 'HAZMAT', order.deliveryDate);
      if (!hazmatCheck.eligible && hazmatCheck.reason) {
        reasons.push(hazmatCheck.reason);
      } else if (hazmatCheck.warning) {
        sicWarnings.push(hazmatCheck.warning);
      }
    } else if (!driver.hazmatCertified) {
      reasons.push('Missing HAZMAT pass / certification');
    }
  }

  return {
    eligible: reasons.length === 0,
    reasons,
    sicWarnings,
  };
}

export function evaluateTruckForOrder(
  truck: Truck,
  order: TransportOrder,
  busyTruckIds: Set<string>,
  maintenancePlans: MaintenancePlan[] = []
): { eligible: boolean; reasons: string[] } {
  const reasons: string[] = [];
  const normalizedCargo = normalizeProductName(order.cargoType);
  const isCargoOrder = isCargoProduct(normalizedCargo);
  const cls = normalizeTruckClass(truck.truckClass);
  const canPullTrailer = truckCanPullTrailer(cls);

  const orderStartDate = getOrderCollectionDate(order);
  const orderEndDate =
    order.deliveryDate >= orderStartDate ? order.deliveryDate : orderStartDate;
  if (truck.status !== 'available') {
    reasons.push(`Truck status is ${truck.status}`);
  }
  if (busyTruckIds.has(truck.id)) {
    reasons.push(
      orderStartDate !== orderEndDate
        ? `Already dispatched (${orderStartDate} to ${orderEndDate})`
        : `Already dispatched on ${order.deliveryDate}`
    );
  }
  const plannedMaintenance = findTruckMaintenanceOnDate(
    truck.id,
    orderStartDate,
    maintenancePlans,
    orderEndDate
  );
  if (plannedMaintenance) {
    reasons.push(
      `Scheduled maintenance: ${plannedMaintenance.reason} (${plannedMaintenance.startDate} to ${plannedMaintenance.endDate})`
    );
  }

  if (!isCargoOrder && !canPullTrailer) {
    reasons.push(
      `${TRUCK_CLASS_LABELS[cls]} cannot pair with 20ft ISOTank Chassis trailers for ${normalizedCargo}`
    );
  }
  if (isCargoOrder && canPullTrailer) {
    reasons.push(
      `Prime Mover pulls 20ft ISOTank Chassis only; assign a Rigid CARGO Truck or Box Van for CARGO`
    );
  }

  return {
    eligible: reasons.length === 0,
    reasons,
  };
}

export const MONSANTO_RESERVED_TRAILER_CODE_LABEL = 'T/JA1391(S)';

function normalizeTrailerReservationKey(trailerCode?: string | null): string {
  return (trailerCode || '').replace(/[^a-zA-Z0-9]/g, '').toUpperCase();
}

export function isMonsantoDeliveryOrder(
  order: Pick<TransportOrder, 'customerName' | 'siteId' | 'siteName' | 'stops'>,
  siteOrSites?: CustomerSite | readonly CustomerSite[] | null
): boolean {
  const orderSites = resolveOrderSites(
    order as TransportOrder,
    (siteOrSites ?? null) as CustomerSite | CustomerSite[] | null
  );
  const fields: Array<string | undefined | null> = [order.customerName, order.siteName];
  if (order.stops) {
    for (const stop of order.stops) {
      fields.push(stop.siteName, stop.customerName);
    }
  }
  for (const site of orderSites) {
    fields.push(site.name, site.customerName);
  }
  return fields.some((val) => typeof val === 'string' && /monsanto/i.test(val));
}

export function findMonsantoReservedTrailer(
  trailers: readonly Trailer[] = []
): Trailer | null {
  if (!trailers || trailers.length === 0) return null;
  const exactWithS = trailers.find((t) => {
    const key = normalizeTrailerReservationKey(t.trailerCode);
    return key === 'TJA1391S' || key === 'JA1391S';
  });
  if (exactWithS) return exactWithS;
  const baseMatch = trailers.find((t) => {
    const key = normalizeTrailerReservationKey(t.trailerCode);
    return key === 'TJA1391' || key === 'JA1391';
  });
  return baseMatch ?? null;
}

export function findMonsantoReservedTank(
  tanks: readonly Tank[] = [],
  trailers: readonly Trailer[] = []
): Tank | null {
  const reservedTrailer = findMonsantoReservedTrailer(trailers);
  if (!reservedTrailer) return null;
  return tanks.find((t) => t.currentTrailerId === reservedTrailer.id) ?? null;
}

export function isMonsantoReservedTrailer(
  trailer: Pick<Trailer, 'id' | 'trailerCode'>,
  trailers: readonly Trailer[] = []
): boolean {
  if (trailers.length > 0) {
    const found = findMonsantoReservedTrailer(trailers);
    return Boolean(found && found.id === trailer.id);
  }
  const key = normalizeTrailerReservationKey(trailer.trailerCode);
  return key === 'TJA1391S' || key === 'JA1391S' || key === 'TJA1391' || key === 'JA1391';
}

export function isTankOnMonsantoReservedTrailer(
  tank: Pick<Tank, 'id' | 'currentTrailerId'>,
  trailers: readonly Trailer[] = []
): boolean {
  if (!tank.currentTrailerId) return false;
  const reservedTrailer = findMonsantoReservedTrailer(trailers);
  return Boolean(reservedTrailer && tank.currentTrailerId === reservedTrailer.id);
}

export interface MonsantoReservationCheckResult {
  isMonsanto: boolean;
  reservedTrailer: Trailer | null;
  reservedTank: Tank | null;
  trailerViolation: string | null;
  tankViolation: string | null;
  blockers: string[];
}

export function checkMonsantoReservationCompliance(params: {
  order: Pick<TransportOrder, 'cargoType' | 'customerName' | 'siteId' | 'siteName' | 'stops'>;
  sites?: CustomerSite | readonly CustomerSite[] | null;
  trailer?: Trailer | null;
  tank?: Tank | null;
  trailers?: readonly Trailer[];
  tanks?: readonly Tank[];
}): MonsantoReservationCheckResult {
  const {
    order,
    sites = null,
    trailer = null,
    tank = null,
    trailers = [],
    tanks = [],
  } = params;
  const isCargoOrder = isCargoProduct(order.cargoType);
  const isMonsanto = isMonsantoDeliveryOrder(order, sites);
  const reservedTrailer = findMonsantoReservedTrailer(trailers);
  const reservedTank = reservedTrailer ? findMonsantoReservedTank(tanks, trailers) : null;

  if (isCargoOrder || !reservedTrailer) {
    return {
      isMonsanto,
      reservedTrailer,
      reservedTank,
      trailerViolation: null,
      tankViolation: null,
      blockers: [],
    };
  }

  let trailerViolation: string | null = null;
  let tankViolation: string | null = null;

  if (isMonsanto) {
    if (trailer && trailer.id !== reservedTrailer.id) {
      trailerViolation = `Monsanto delivery must use reserved trailer ${reservedTrailer.trailerCode} (selected: ${trailer.trailerCode}).`;
    }
    if (!reservedTank) {
      tankViolation = `No tank is mounted on reserved trailer ${reservedTrailer.trailerCode} for Monsanto delivery.`;
    } else if (tank && tank.id !== reservedTank.id) {
      tankViolation = `Monsanto delivery must use tank ${reservedTank.tankCode} mounted on ${reservedTrailer.trailerCode} (selected: ${tank.tankCode}).`;
    }
  } else {
    if (trailer && trailer.id === reservedTrailer.id) {
      trailerViolation = `Trailer ${reservedTrailer.trailerCode} is reserved exclusively for Monsanto deliveries.`;
    }
    if (tank && tank.currentTrailerId === reservedTrailer.id) {
      tankViolation = `Tank ${tank.tankCode} mounted on ${reservedTrailer.trailerCode} is reserved exclusively for Monsanto deliveries.`;
    }
  }

  const blockers = [trailerViolation, tankViolation].filter((v): v is string => Boolean(v));
  return {
    isMonsanto,
    reservedTrailer,
    reservedTank,
    trailerViolation,
    tankViolation,
    blockers,
  };
}

export function evaluateTrailerForOrder(
  trailer: Trailer,
  order: TransportOrder,
  busyTrailerIds: Set<string>,
  maintenancePlans: MaintenancePlan[] = [],
  reservationContext?: {
    sites?: CustomerSite | readonly CustomerSite[] | null;
    trailers?: readonly Trailer[];
  }
): { eligible: boolean; reasons: string[] } {
  const reasons: string[] = [];
  const orderStartDate = getOrderCollectionDate(order);
  const orderEndDate =
    order.deliveryDate >= orderStartDate ? order.deliveryDate : orderStartDate;

  if (trailer.status !== 'available') {
    reasons.push(`Trailer status is ${trailer.status}`);
  }
  if (busyTrailerIds.has(trailer.id)) {
    reasons.push(`Trailer already booked on ${order.deliveryDate}`);
  }
  const plannedMaintenance = findTrailerMaintenanceOnDate(
    trailer.id,
    orderStartDate,
    maintenancePlans,
    orderEndDate
  );
  if (plannedMaintenance) {
    reasons.push(
      `Scheduled maintenance: ${plannedMaintenance.reason} (${plannedMaintenance.startDate} to ${plannedMaintenance.endDate})`
    );
  }

  if (!isCargoProduct(order.cargoType)) {
    const trailerPool = reservationContext?.trailers ?? [];
    const isMonsanto = isMonsantoDeliveryOrder(order, reservationContext?.sites);
    const reservedTrailer =
      trailerPool.length > 0 ? findMonsantoReservedTrailer(trailerPool) : null;
    if (isMonsanto) {
      if (reservedTrailer && trailer.id !== reservedTrailer.id) {
        reasons.push(
          `Monsanto delivery must use reserved trailer ${reservedTrailer.trailerCode}`
        );
      }
    } else if (isMonsantoReservedTrailer(trailer, trailerPool)) {
      reasons.push(`Reserved exclusively for Monsanto deliveries (${trailer.trailerCode})`);
    }
  }

  return {
    eligible: reasons.length === 0,
    reasons,
  };
}

export function evaluateTankForOrder(
  tank: Tank,
  order: TransportOrder,
  busyTankIds: Set<string>,
  trailerMap?: Map<string, Trailer>,
  busyTrailerIds?: Set<string>,
  products: ProductConfig[] = [],
  maintenancePlans: MaintenancePlan[] = [],
  reservationContext?: {
    sites?: CustomerSite | readonly CustomerSite[] | null;
    trailers?: readonly Trailer[];
    tanks?: readonly Tank[];
  }
): { eligible: boolean; reasons: string[] } {
  const reasons: string[] = [];
  const normalizedCargo = normalizeProductName(order.cargoType);
  const capLiters = getTankCapacityLiters(tank, products);
  const orderStartDate = getOrderCollectionDate(order);
  const orderEndDate =
    order.deliveryDate >= orderStartDate ? order.deliveryDate : orderStartDate;

  if (tank.cleanStatus !== 'clean') {
    reasons.push(`Tank status is ${tank.cleanStatus.replace('_', ' ')}`);
  }
  if (busyTankIds.has(tank.id)) {
    reasons.push(`Already assigned on ${order.deliveryDate}`);
  }
  const plannedMaintenance = findTankMaintenanceOnDate(
    tank.id,
    orderStartDate,
    maintenancePlans,
    orderEndDate
  );
  if (plannedMaintenance) {
    reasons.push(
      `Scheduled maintenance: ${plannedMaintenance.reason} (${plannedMaintenance.startDate} to ${plannedMaintenance.endDate})`
    );
  }
  if (tank.currentTrailerId && trailerMap) {
    const mountedTrailer = trailerMap.get(tank.currentTrailerId);
    if (
      mountedTrailer &&
      (mountedTrailer.status === 'dispatched' || busyTrailerIds?.has(mountedTrailer.id))
    ) {
      reasons.push(`Currently mounted on active trailer ${mountedTrailer.trailerCode}`);
    }
  }

  if (!isCargoProduct(normalizedCargo)) {
    const trailerPool =
      reservationContext?.trailers ?? (trailerMap ? Array.from(trailerMap.values()) : []);
    const reservedTrailer = findMonsantoReservedTrailer(trailerPool);
    const isMonsanto = isMonsantoDeliveryOrder(order, reservationContext?.sites);
    if (reservedTrailer) {
      if (isMonsanto) {
        const tankPool = reservationContext?.tanks ?? [];
        const reservedTank =
          tankPool.length > 0 ? findMonsantoReservedTank(tankPool, trailerPool) : null;
        if (reservedTank) {
          if (tank.id !== reservedTank.id) {
            reasons.push(
              `Monsanto delivery must use tank ${reservedTank.tankCode} mounted on ${reservedTrailer.trailerCode}`
            );
          }
        } else if (tank.currentTrailerId !== reservedTrailer.id) {
          reasons.push(
            `Monsanto delivery must use the tank mounted on reserved trailer ${reservedTrailer.trailerCode}`
          );
        }
      } else if (tank.currentTrailerId === reservedTrailer.id) {
        reasons.push(
          `Mounted on ${reservedTrailer.trailerCode} — reserved exclusively for Monsanto deliveries`
        );
      }
    }
  }

  if (!isCargoProduct(normalizedCargo)) {
    const sg = getProductSpecificGravity(products, normalizedCargo);
    const reqLiters = tonsToLiters(order.volumeTons, sg);
    if (capLiters < reqLiters) {
      reasons.push(
        `Capacity ${capLiters.toLocaleString()} L is below required ${reqLiters.toLocaleString()} L (${order.volumeTons} T @ SG ${sg})`
      );
    }
  }

  const tankProduct = normalizeProductName(tank.product);
  if (!areTankProductsCompatible(tankProduct, normalizedCargo)) {
    reasons.push(
      `Dedicated to "${tankProduct}", not "${normalizedCargo}"`
    );
  }

  const inspectionDays = diffDaysISO(order.deliveryDate, tank.inspectionExpiry);
  if (inspectionDays === null || inspectionDays < 0) {
    reasons.push(
      tank.inspectionExpiry
        ? `Inspection expires ${tank.inspectionExpiry} before delivery`
        : 'Missing inspection expiry date'
    );
  }

  return {
    eligible: reasons.length === 0,
    reasons,
  };
}

export interface AnalyzeOrderAssignmentOptions {
  preferredTruckId?: string;
  preferredDriverId?: string;
}

export function analyzeOrderAssignments(
  order: TransportOrder,
  siteOrSites: CustomerSite | CustomerSite[] | null,
  drivers: DriverRecordView[],
  trucks: Truck[],
  trailers: Trailer[],
  tanks: Tank[],
  allOrders: TransportOrder[],
  driverLeaves: DriverLeave[] = [],
  maintenancePlans: MaintenancePlan[] = [],
  products: ProductConfig[] = [],
  collectionPoints: CollectionPoint[] = [],
  truckMovements: TruckMovement[] = [],
  workshops: Workshop[] = [],
  trainingBookings: DriverTrainingBooking[] = [],
  sicCatalog?: readonly CustomerSicSpec[],
  options?: AnalyzeOrderAssignmentOptions
): AssignmentAnalysis {
  const orderSites = resolveOrderSites(order, siteOrSites);
  const primarySite = orderSites[0] ?? null;
  const matchedCollectionPoint = resolveCollectionPointForPickup(
    order.pickupLocation,
    collectionPoints
  );
  const normalizedCargo = normalizeProductName(order.cargoType);
  const isCargoOrder = isCargoProduct(normalizedCargo);
  const specificGravity = getProductSpecificGravity(products, normalizedCargo);
  const requiredLiters = isCargoOrder ? 0 : tonsToLiters(order.volumeTons, specificGravity);

  const sicRequired =
    orderSites.some((s) => s.sicNeeded) || Boolean(matchedCollectionPoint?.sicNeeded);
  const hazmatRequired =
    orderSites.some((s) => s.requiresHazmat) || Boolean(matchedCollectionPoint?.requiresHazmat);
  const ccmEntryRequired =
    pickupRequiresCcmEntry(order.pickupLocation) ||
    collectionPointRequiresCcmEntry(matchedCollectionPoint, order.pickupLocation);
  const jurongIslandRequired =
    orderSites.some((s) => siteRequiresJurongIslandPass(s)) ||
    locationRequiresJurongIslandPass(
      matchedCollectionPoint
        ? `${matchedCollectionPoint.zone} ${matchedCollectionPoint.name}`
        : order.pickupLocation
    );

  const siteMap = new Map(
    (Array.isArray(siteOrSites) ? siteOrSites : siteOrSites ? [siteOrSites] : []).map((s) => [
      s.id,
      s,
    ])
  );
  const routeStops =
    order.stops && order.stops.length > 0
      ? order.stops.map((st) => ({
          siteId: st.siteId,
          siteName: st.siteName,
          area: siteMap.get(st.siteId)?.zone || st.siteName,
          volumeTons: st.volumeTons,
        }))
      : [
          {
            siteId: order.siteId,
            siteName: order.siteName,
            area: primarySite?.zone || order.siteName,
            volumeTons: order.volumeTons,
          },
        ];

  const busyDriverIds = new Set<string>();
  const busyTruckIds = new Set<string>();
  const busyTrailerIds = new Set<string>();
  const busyTankIds = new Set<string>();

  const sameDayAssignedOrders: SameDayOrderConflict[] = [];
  const sameDayUnassignedOrders: SameDayOrderConflict[] = [];
  const driverConflicts: Record<string, SameDayOrderConflict[]> = {};
  const truckConflicts: Record<string, SameDayOrderConflict[]> = {};
  const trailerConflicts: Record<string, SameDayOrderConflict[]> = {};
  const tankConflicts: Record<string, SameDayOrderConflict[]> = {};

  const pushConflict = (
    map: Record<string, SameDayOrderConflict[]>,
    assetId: string,
    conflict: SameDayOrderConflict
  ) => {
    if (!map[assetId]) map[assetId] = [];
    map[assetId].push(conflict);
  };

  for (const other of allOrders) {
    if (other.id === order.id) continue;
    if (!ordersDateRangesOverlap(other, order)) continue;
    if (other.status === 'cancelled') continue;

    // Allow same-day empty-tank turnaround chaining (e.g. deliver 20/12 then collect 20/12 for 21/12).
    const isTurnaroundChain =
      isSameDayEmptyTurnaroundChain(other, order) ||
      isSameDayEmptyTurnaroundChain(order, other);

    const summary: SameDayOrderConflict = {
      orderId: other.id,
      lteNumber: other.lteNumber,
      pickupLocation: other.pickupLocation,
      siteName: other.siteName,
      cargoType: other.cargoType,
      collectionDate: getOrderCollectionDate(other),
      deliveryDate: other.deliveryDate,
      status: other.status,
    };

    if (other.status === 'unassigned') {
      if (!isTurnaroundChain) {
        sameDayUnassignedOrders.push(summary);
      }
    } else if (other.status === 'assigned') {
      if (isTurnaroundChain) {
        continue;
      }
      sameDayAssignedOrders.push(summary);
      if (other.assignedDriverId) {
        busyDriverIds.add(other.assignedDriverId);
        pushConflict(driverConflicts, other.assignedDriverId, summary);
      }
      if (other.secondaryDriverId && other.secondaryDriverId !== other.assignedDriverId) {
        busyDriverIds.add(other.secondaryDriverId);
        pushConflict(driverConflicts, other.secondaryDriverId, {
          ...summary,
          lteNumber: `${summary.lteNumber} (2nd driver)`,
        });
      }
      if (other.assignedTruckId) {
        busyTruckIds.add(other.assignedTruckId);
        pushConflict(truckConflicts, other.assignedTruckId, summary);
      }
      if (other.assignedTrailerId) {
        busyTrailerIds.add(other.assignedTrailerId);
        pushConflict(trailerConflicts, other.assignedTrailerId, summary);
      }
      if (other.assignedTankId) {
        busyTankIds.add(other.assignedTankId);
        pushConflict(tankConflicts, other.assignedTankId, summary);
      }
    }
  }

  // Check if any OTHER unassigned order on the same day needs specialized permits or products
  const sameDayNeedsJiOther =
    !jurongIslandRequired &&
    sameDayUnassignedOrders.some((o) => {
      const otherSites = resolveOrderSites(
        {
          ...order,
          id: o.orderId,
          siteId: '',
          siteName: o.siteName,
          pickupLocation: o.pickupLocation,
          stops: [],
        },
        null
      );
      const cp = resolveCollectionPointForPickup(o.pickupLocation, collectionPoints);
      const hasJiSite = Array.from(siteMap.values()).some(
        (s) => s.name === o.siteName && siteRequiresJurongIslandPass(s)
      );
      return (
        hasJiSite ||
        otherSites.some((s) => siteRequiresJurongIslandPass(s)) ||
        locationRequiresJurongIslandPass(
          cp ? `${cp.zone} ${cp.name}` : `${o.pickupLocation} ${o.siteName}`
        )
      );
    });
  const sameDayNeedsCcmOther =
    !ccmEntryRequired &&
    sameDayUnassignedOrders.some((o) => {
      const cp = resolveCollectionPointForPickup(o.pickupLocation, collectionPoints);
      return (
        pickupRequiresCcmEntry(o.pickupLocation) ||
        collectionPointRequiresCcmEntry(cp, o.pickupLocation)
      );
    });
  const sameDayOtherProducts = new Set(
    sameDayUnassignedOrders
      .map((o) => normalizeProductName(o.cargoType).toUpperCase())
      .filter((p) => p !== normalizedCargo.toUpperCase())
  );

  const truckMap = new Map(trucks.map((t) => [t.id, t]));
  const trailerMap = new Map(trailers.map((r) => [r.id, r]));
  const disqualified: DisqualifiedAsset[] = [];
  const eligibleDrivers: Array<{
    driver: DriverRecordView;
    sicWarnings: string[];
  }> = [];
  const eligibleTrucks: Truck[] = [];
  const eligibleTrailers: Trailer[] = [];
  const eligibleTanks: Tank[] = [];

  for (const driver of drivers) {
    const res = evaluateDriverForOrder(
      driver,
      order,
      orderSites,
      busyDriverIds,
      driverLeaves,
      collectionPoints,
      sicCatalog
    );
    if (res.eligible) {
      eligibleDrivers.push({
        driver,
        sicWarnings: res.sicWarnings,
      });
    } else {
      const conflicts = driverConflicts[driver.id] ?? [];
      const enrichedReasons = res.reasons.map((reason) =>
        reason.startsWith('Already scheduled') && conflicts.length > 0
          ? `Already assigned on same day: ${conflicts.map((c) => `${c.lteNumber} (${c.siteName})`).join(', ')}`
          : reason
      );
      disqualified.push({
        assetType: 'driver',
        id: driver.id,
        name: driver.name,
        reasons: enrichedReasons,
      });
    }
  }

  for (const truck of trucks) {
    const res = evaluateTruckForOrder(truck, order, busyTruckIds, maintenancePlans);
    if (res.eligible) {
      eligibleTrucks.push(truck);
    } else {
      const conflicts = truckConflicts[truck.id] ?? [];
      const enrichedReasons = res.reasons.map((reason) =>
        reason.startsWith('Already dispatched') && conflicts.length > 0
          ? `Already dispatched on same day: ${conflicts.map((c) => `${c.lteNumber} (${c.siteName})`).join(', ')}`
          : reason
      );
      disqualified.push({
        assetType: 'truck',
        id: truck.id,
        name: `${truck.plateNumber} (${truck.model})`,
        reasons: enrichedReasons,
      });
    }
  }

  const isMonsantoOrder = isMonsantoDeliveryOrder(order, orderSites);
  const monsantoReservedTrailer = findMonsantoReservedTrailer(trailers);

  if (!isCargoOrder) {
    for (const trailer of trailers) {
      const res = evaluateTrailerForOrder(trailer, order, busyTrailerIds, maintenancePlans, {
        sites: orderSites,
        trailers,
      });
      if (res.eligible) {
        eligibleTrailers.push(trailer);
      } else {
        const conflicts = trailerConflicts[trailer.id] ?? [];
        const enrichedReasons = res.reasons.map((reason) =>
          reason.startsWith('Trailer already booked') && conflicts.length > 0
            ? `Trailer booked on same day: ${conflicts.map((c) => `${c.lteNumber} (${c.siteName})`).join(', ')}`
            : reason
        );
        disqualified.push({
          assetType: 'trailer',
          id: trailer.id,
          name: trailer.trailerCode,
          reasons: enrichedReasons,
        });
      }
    }

    for (const tank of tanks) {
      const res = evaluateTankForOrder(
        tank,
        order,
        busyTankIds,
        trailerMap,
        busyTrailerIds,
        products,
        maintenancePlans,
        {
          sites: orderSites,
          trailers,
          tanks,
        }
      );
      if (res.eligible) {
        eligibleTanks.push(tank);
      } else {
        const capLiters = getTankCapacityLiters(tank, products);
        const conflicts = tankConflicts[tank.id] ?? [];
        const mountedConflicts = tank.currentTrailerId ? trailerConflicts[tank.currentTrailerId] ?? [] : [];
        const allTankConflicts = conflicts.length > 0 ? conflicts : mountedConflicts;
        const enrichedReasons = res.reasons.map((reason) =>
          (reason.startsWith('Already assigned') || reason.startsWith('Currently mounted on active trailer')) &&
          allTankConflicts.length > 0
            ? `Booked on same day: ${allTankConflicts.map((c) => `${c.lteNumber} (${c.siteName})`).join(', ')}`
            : reason
        );
        disqualified.push({
          assetType: 'tank',
          id: tank.id,
          name: `${tank.tankCode} (${normalizeProductName(tank.product)} · ${capLiters.toLocaleString()} L)`,
          reasons: enrichedReasons,
        });
      }
    }
  }

  const candidates: AssignmentCandidate[] = [];

  const destinationArea =
    routeStops.length > 0
      ? routeStops[routeStops.length - 1].area || order.siteName
      : order.siteName;

  const fairnessByDriver = new Map<
    string,
    { windowLoadCount: number; sameAreaLoadCount: number; sameSiteLoadCount: number }
  >();
  for (const { driver } of eligibleDrivers) {
    fairnessByDriver.set(
      driver.id,
      countDriverFairnessWorkload(driver.id, order, allOrders, siteMap)
    );
  }

  const candidateConflictMap = new WeakMap<AssignmentCandidate, boolean>();

  for (const { driver, sicWarnings } of eligibleDrivers) {
    const fairness = fairnessByDriver.get(driver.id) ?? {
      windowLoadCount: 0,
      sameAreaLoadCount: 0,
      sameSiteLoadCount: 0,
    };

    for (const truck of eligibleTrucks) {
      const chainCtx = resolveOutstationChainContext(
        truck.id,
        driver.id,
        order,
        allOrders,
        siteMap
      );
      const cls = normalizeTruckClass(truck.truckClass);
      const canPullTrailer = truckCanPullTrailer(cls);

      if (!canPullTrailer) {
        if (!isCargoOrder) continue;

        const mvEval = evaluateAssetMovementsForOrder({
          truck,
          order,
          destinationArea,
          truckMovements,
          workshops,
        });

        const orderStartDate = getOrderCollectionDate(order);
        const orderEndDate =
          order.deliveryDate >= orderStartDate ? order.deliveryDate : orderStartDate;
        const drvTrainings = findDriverTrainingOnDate(
          driver.id,
          orderStartDate,
          trainingBookings,
          orderEndDate
        );
        const trkTrainings = findTruckTrainingOnDate(
          truck.id,
          orderStartDate,
          trainingBookings,
          orderEndDate
        );
        const trainingNotices = [
          ...drvTrainings.map((b) => formatTrainingBookingNotice(b, 'driver')),
          ...trkTrainings
            .filter((b) => !drvTrainings.some((d) => d.id === b.id))
            .map((b) => formatTrainingBookingNotice(b, 'truck')),
        ];

        const reasons: string[] = [];
        const warnings: string[] = [...sicWarnings, ...mvEval.warnings, ...trainingNotices];
        let score = 12 + mvEval.scoreAdjustment;

        let isDriverMainTruck = false;
        if (driver.mainTruckId === truck.id) {
          isDriverMainTruck = true;
          score += 12;
          reasons.push(`Driver main truck (${truck.plateNumber})`);
        } else if (!driver.mainTruckId) {
          score += 5;
          reasons.push('Relief driver');
        } else {
          const drvMain = truckMap.get(driver.mainTruckId);
          warnings.push(
            drvMain ? `Driver main truck is ${drvMain.plateNumber}` : 'Not driver main truck'
          );
        }

        score += 28;
        reasons.push(`Standalone ${TRUCK_CLASS_LABELS[cls]} (no trailer)`);

        const allowOutstationChain =
          chainCtx.involvesOutstationChain ||
          Boolean(
            !chainCtx.startLocation &&
              mvEval.suggestedStartLocation &&
              !isLocalOrSingaporeRegion(
                classifyOperationalRegion(mvEval.suggestedStartLocation)
              )
          );
        const routeAnalysis = optimizeOrderRoute({
          homeDepot: truck.homeDepot,
          startLocation: chainCtx.startLocation || mvEval.suggestedStartLocation,
          nextChainPickupLocation: chainCtx.nextChainPickupLocation,
          returnToDepotAfterNextPickup: chainCtx.returnToDepotAfterNextPickup,
          suppressChainBonus: !allowOutstationChain,
          chainNote: chainCtx.chainNote,
          pickupLocation: order.pickupLocation,
          stops: routeStops,
          volumeTons: order.volumeTons,
          isCargoOrder: true,
          requiredLiters: 0,
          tankCapacityLiters: 0,
          isMainCouple: true,
          requiresTankMove: false,
        });
        score += routeAnalysis.routeEfficiencyPoints;

        const isChainedRoute =
          allowOutstationChain &&
          routeAnalysis.isSmoothChain &&
          !routeAnalysis.hasBacktrack &&
          !routeAnalysis.hasLongDeadhead;
        if (isChainedRoute && routeAnalysis.chainSummary) {
          score += 6;
          reasons.push(routeAnalysis.chainSummary);
        } else if (routeAnalysis.hasLongDeadhead && routeAnalysis.chainSummary) {
          warnings.push(routeAnalysis.chainSummary);
        } else if (routeAnalysis.hasBacktrack) {
          warnings.push('Redundant routing (backtracks between regions)');
        }
        for (const r of mvEval.reasons) {
          if (!reasons.includes(r)) reasons.push(r);
        }

        score += 10;
        reasons.push(
          order.cargoText?.trim()
            ? `CARGO load: ${order.cargoText.trim()}`
            : 'General cargo load'
        );

        const normalizedTruckProduct = normalizeProductName(truck.mainProduct);
        const isTruckMainProduct =
          normalizedTruckProduct.toLowerCase() === normalizedCargo.toLowerCase();
        const isBoundProductMatch = isDriverMainTruck && isTruckMainProduct;
        if (isTruckMainProduct) {
          score += 7;
          reasons.push(`Truck main product (${normalizedTruckProduct})`);
        } else {
          warnings.push(`Truck main product is ${normalizedTruckProduct}`);
        }

        if (driver.homeDepot === truck.homeDepot) {
          score += 4;
          reasons.push(`All based at ${driver.homeDepot}`);
        } else {
          warnings.push(`Cross-depot (${driver.homeDepot} / ${truck.homeDepot})`);
        }

        if (sicRequired || ccmEntryRequired || jurongIslandRequired) {
          score += 2;
          reasons.push('All permits & SIC verified');
        } else {
          score += 2;
        }

        const fixedCoupleTier: 0 | 1 | 2 | 3 = isDriverMainTruck
          ? 3
          : !driver.mainTruckId
          ? 2
          : 0;
        if (sameDayNeedsJiOther && driver.jurongIslandPass?.passNo) {
          score -= 2;
          warnings.push('Driver holds JI Pass (another same-day order needs JI)');
        }
        if (sameDayNeedsCcmOther && driver.driverPasses?.CCM_ENTRY_PASS) {
          score -= 2;
          warnings.push('Driver holds CCM Pass (another same-day order needs CCM)');
        }

        const cand: AssignmentCandidate = {
          driver,
          truck,
          trailer: null,
          tank: null,
          score: Math.min(100, Math.max(0, score)),
          utilizationPct: 100,
          requiredLiters: 0,
          tankCapacityLiters: 0,
          isMainCouple: false,
          isStandaloneCargoTruck: true,
          isDriverMainTruck,
          isFullFixedCouple: isDriverMainTruck,
          isBoundProductMatch,
          fixedCoupleTier,
          driverWindowLoadCount: fairness.windowLoadCount,
          driverSameAreaLoadCount: fairness.sameAreaLoadCount,
          driverSameSiteLoadCount: fairness.sameSiteLoadCount,
          movementWarnings: mvEval.warnings,
          trainingNotices,
          requiresTankMove: false,
          isChainedRoute,
          routeAnalysis,
          reasons,
          warnings,
        };
        candidateConflictMap.set(cand, mvEval.hasConflict);
        candidates.push(cand);
        continue;
      }

      for (const trailer of eligibleTrailers) {
        // Tanks are fixed to their assigned trailers — never move a tank from one trailer to another.
        const fixedTanksForTrailer = eligibleTanks.filter(
          (tank) => tank.currentTrailerId === trailer.id
        );
        const compatibleTanks =
          fixedTanksForTrailer.length > 0
            ? fixedTanksForTrailer
            : eligibleTanks.filter((tank) => !tank.currentTrailerId);

        for (const tank of compatibleTanks) {
          const capLiters = getTankCapacityLiters(tank, products);
          const mvEval = evaluateAssetMovementsForOrder({
            truck,
            trailerId: trailer.id,
            tankId: tank.id,
            order,
            destinationArea,
            truckMovements,
            workshops,
          });
          const orderStartDate = getOrderCollectionDate(order);
          const orderEndDate =
            order.deliveryDate >= orderStartDate ? order.deliveryDate : orderStartDate;
          const drvTrainings = findDriverTrainingOnDate(
            driver.id,
            orderStartDate,
            trainingBookings,
            orderEndDate
          );
          const trkTrainings = findTruckTrainingOnDate(
            truck.id,
            orderStartDate,
            trainingBookings,
            orderEndDate
          );
          const trainingNotices = [
            ...drvTrainings.map((b) => formatTrainingBookingNotice(b, 'driver')),
            ...trkTrainings
              .filter((b) => !drvTrainings.some((d) => d.id === b.id))
              .map((b) => formatTrainingBookingNotice(b, 'truck')),
          ];
          const reasons: string[] = [];
          const warnings: string[] = [...sicWarnings, ...mvEval.warnings, ...trainingNotices];
          let score = 12 + mvEval.scoreAdjustment;

          let isDriverMainTruck = false;
          if (driver.mainTruckId === truck.id) {
            isDriverMainTruck = true;
            score += 18;
            reasons.push(`Fixed driver main truck (${truck.plateNumber})`);
          } else if (!driver.mainTruckId) {
            score += 6;
            reasons.push('Relief driver');
          } else {
            const drvMain = truckMap.get(driver.mainTruckId);
            warnings.push(
              drvMain
                ? `Outside fixed couple (driver main truck is ${drvMain.plateNumber})`
                : 'Not driver main truck'
            );
          }

          let isMainCouple = false;
          if (trailer.mainTruckId === truck.id) {
            isMainCouple = true;
            score += 22;
            reasons.push(`Fixed truck & trailer couple (${truck.plateNumber} + ${trailer.trailerCode})`);
          } else if (!trailer.mainTruckId) {
            score += 8;
            reasons.push('Pool trailer');
          } else {
            const mainTruck = truckMap.get(trailer.mainTruckId);
            warnings.push(
              mainTruck
                ? `Changed couple (${trailer.trailerCode} fixed to ${mainTruck.plateNumber})`
                : 'Changed truck-trailer couple'
            );
          }

          if (tank.currentTrailerId === trailer.id) {
            score += 10;
            reasons.push(`Fixed tank on ${trailer.trailerCode}`);
          } else {
            score += 6;
            reasons.push('Spare unmounted tank');
          }
          if (
            isMonsantoOrder &&
            monsantoReservedTrailer &&
            trailer.id === monsantoReservedTrailer.id
          ) {
            reasons.push(`Mandatory Monsanto unit (${trailer.trailerCode} + ${tank.tankCode})`);
          }

          const isFullFixedCouple = isDriverMainTruck && isMainCouple;
          const fixedCoupleTier: 0 | 1 | 2 | 3 = isFullFixedCouple
            ? 3
            : isMainCouple && !driver.mainTruckId
            ? 2
            : isDriverMainTruck || isMainCouple
            ? 1
            : 0;

          const allowOutstationChain =
            chainCtx.involvesOutstationChain ||
            Boolean(
              !chainCtx.startLocation &&
                mvEval.suggestedStartLocation &&
                !isLocalOrSingaporeRegion(
                  classifyOperationalRegion(mvEval.suggestedStartLocation)
                )
            );
          const routeAnalysis = optimizeOrderRoute({
            homeDepot: truck.homeDepot,
            startLocation: chainCtx.startLocation || mvEval.suggestedStartLocation,
            nextChainPickupLocation: chainCtx.nextChainPickupLocation,
            returnToDepotAfterNextPickup: chainCtx.returnToDepotAfterNextPickup,
            suppressChainBonus: !allowOutstationChain,
            chainNote: chainCtx.chainNote,
            pickupLocation: order.pickupLocation,
            stops: routeStops,
            volumeTons: order.volumeTons,
            isCargoOrder,
            requiredLiters,
            tankCapacityLiters: capLiters,
            isMainCouple,
            requiresTankMove: false,
          });
          score += routeAnalysis.routeEfficiencyPoints;

          const isChainedRoute =
            allowOutstationChain &&
            routeAnalysis.isSmoothChain &&
            !routeAnalysis.hasBacktrack &&
            !routeAnalysis.hasLongDeadhead;
          if (isChainedRoute && routeAnalysis.chainSummary) {
            score += 6;
            reasons.push(routeAnalysis.chainSummary);
          } else if (routeAnalysis.hasLongDeadhead && routeAnalysis.chainSummary) {
            warnings.push(routeAnalysis.chainSummary);
          } else if (routeAnalysis.hasBacktrack) {
            warnings.push('Redundant routing (backtracks between regions)');
          }
          for (const r of mvEval.reasons) {
            if (!reasons.includes(r)) reasons.push(r);
          }

          let utilizationPct = 100;
          if (isCargoOrder) {
            score += 10;
            reasons.push(
              order.cargoText?.trim()
                ? `CARGO load: ${order.cargoText.trim()}`
                : 'General cargo load'
            );
          } else {
            const utilization = capLiters > 0 ? Math.min(1, requiredLiters / capLiters) : 0;
            utilizationPct = Math.round(utilization * 100);
            score += Math.round(utilization * 10);
            reasons.push(
              `${utilizationPct}% tank fill (${requiredLiters.toLocaleString()} / ${capLiters.toLocaleString()} L)`
            );
            const tankProductNorm = normalizeProductName(tank.product);
            if (tankProductNorm.toUpperCase() !== normalizedCargo.toUpperCase()) {
              reasons.push(
                `Shared CSL/KOH tank compatibility (${tankProductNorm} unit · SG ${specificGravity})`
              );
              if (sameDayOtherProducts.has(tankProductNorm.toUpperCase())) {
                score -= 3;
                warnings.push(
                  `Another same-day unassigned order needs ${tankProductNorm}`
                );
              }
            }
          }

          if (sameDayNeedsJiOther && driver.jurongIslandPass?.passNo) {
            score -= 2;
            warnings.push('Driver holds JI Pass (another same-day order needs JI)');
          }
          if (sameDayNeedsCcmOther && driver.driverPasses?.CCM_ENTRY_PASS) {
            score -= 2;
            warnings.push('Driver holds CCM Pass (another same-day order needs CCM)');
          }

          const normalizedTruckProduct = normalizeProductName(truck.mainProduct);
          const isTruckMainProduct =
            normalizedTruckProduct.toLowerCase() === normalizedCargo.toLowerCase();
          const isBoundProductMatch = isDriverMainTruck && isTruckMainProduct;
          if (isTruckMainProduct) {
            score += 7;
            reasons.push(`Truck main product (${normalizedTruckProduct})`);
          } else {
            warnings.push(`Truck main product is ${normalizedTruckProduct}`);
          }

          if (
            driver.homeDepot === truck.homeDepot &&
            truck.homeDepot === trailer.homeDepot
          ) {
            score += 4;
            reasons.push(`All based at ${driver.homeDepot}`);
          } else if (driver.homeDepot === truck.homeDepot) {
            score += 2;
            warnings.push(`Trailer at ${trailer.homeDepot}`);
          } else {
            warnings.push(`Cross-depot (${driver.homeDepot} / ${truck.homeDepot})`);
          }

          if (sicRequired || ccmEntryRequired || jurongIslandRequired) {
            score += 2;
            reasons.push('All permits & SIC verified');
          } else {
            score += 2;
          }

          const clampedScore = Math.min(100, Math.max(0, score));

          const cand: AssignmentCandidate = {
            driver,
            truck,
            trailer,
            tank,
            score: clampedScore,
            utilizationPct,
            requiredLiters,
            tankCapacityLiters: capLiters,
            isMainCouple,
            isStandaloneCargoTruck: false,
            isDriverMainTruck,
            isFullFixedCouple,
            isBoundProductMatch,
            fixedCoupleTier,
            driverWindowLoadCount: fairness.windowLoadCount,
            driverSameAreaLoadCount: fairness.sameAreaLoadCount,
            driverSameSiteLoadCount: fairness.sameSiteLoadCount,
            movementWarnings: mvEval.warnings,
            trainingNotices,
            requiresTankMove: false,
            isChainedRoute,
            routeAnalysis,
            reasons,
            warnings,
          };
          candidateConflictMap.set(cand, mvEval.hasConflict);
          candidates.push(cand);
        }
      }
    }
  }

  const preferredTruckId = options?.preferredTruckId?.trim() || '';
  const preferredDriverId = options?.preferredDriverId?.trim() || '';
  const hasRowPreference = Boolean(preferredTruckId || preferredDriverId);
  const getRowPreferenceTier = (cand: AssignmentCandidate): number => {
    const truckMatch = Boolean(preferredTruckId && cand.truck.id === preferredTruckId);
    const driverMatch = Boolean(preferredDriverId && cand.driver.id === preferredDriverId);
    if (preferredTruckId) {
      if (truckMatch && driverMatch) return 3;
      if (truckMatch) return 2;
      if (driverMatch) return 1;
      return 0;
    }
    return driverMatch ? 2 : 0;
  };

  // ALWAYS prioritize fixed couple + bound main product first, then location-wise movement health & route flow.
  // Driver fairness/workload is intentionally excluded from scoring and ranking.
  candidates.sort((a, b) => {
    if (b.fixedCoupleTier !== a.fixedCoupleTier) return b.fixedCoupleTier - a.fixedCoupleTier;
    if (a.isBoundProductMatch !== b.isBoundProductMatch) return a.isBoundProductMatch ? -1 : 1;

    const aTruckProd =
      normalizeProductName(a.truck.mainProduct).toLowerCase() === normalizedCargo.toLowerCase();
    const bTruckProd =
      normalizeProductName(b.truck.mainProduct).toLowerCase() === normalizedCargo.toLowerCase();
    if (aTruckProd !== bTruckProd) return aTruckProd ? -1 : 1;

    if (a.isDriverMainTruck !== b.isDriverMainTruck) return a.isDriverMainTruck ? -1 : 1;
    if (a.isMainCouple !== b.isMainCouple) return a.isMainCouple ? -1 : 1;

    const aHasConflict = candidateConflictMap.get(a) ?? false;
    const bHasConflict = candidateConflictMap.get(b) ?? false;
    if (aHasConflict !== bHasConflict) return aHasConflict ? 1 : -1;

    if (a.isChainedRoute !== b.isChainedRoute) {
      return a.isChainedRoute ? -1 : 1;
    }
    const aRoutePenalty = a.routeAnalysis.hasBacktrack || a.routeAnalysis.hasLongDeadhead;
    const bRoutePenalty = b.routeAnalysis.hasBacktrack || b.routeAnalysis.hasLongDeadhead;
    if (aRoutePenalty !== bRoutePenalty) {
      return aRoutePenalty ? 1 : -1;
    }

    if (b.score !== a.score) return b.score - a.score;
    if (hasRowPreference) {
      const prefDiff = getRowPreferenceTier(b) - getRowPreferenceTier(a);
      if (prefDiff !== 0) return prefDiff;
    }

    return b.utilizationPct - a.utilizationPct;
  });

  // Keep displayed scores monotonically aligned with the actual priority rank
  // so a lower-ranked candidate (e.g. #4) can never display a higher score than #1–#3.
  let maxAllowedScore = 100;
  for (const cand of candidates) {
    if (cand.score > maxAllowedScore) {
      cand.score = maxAllowedScore;
    } else {
      maxAllowedScore = cand.score;
    }
  }

  const hasFullFixedCoupleCandidate = candidates.some((c) => c.isFullFixedCouple);

  return {
    order,
    site: primarySite,
    orderSites,
    matchedCollectionPoint,
    requiredLiters,
    specificGravity,
    sicRequired,
    hazmatRequired,
    ccmEntryRequired,
    jurongIslandRequired,
    sameDayAssignedOrders,
    sameDayUnassignedOrders,
    driverConflicts,
    truckConflicts,
    trailerConflicts,
    tankConflicts,
    hasFullFixedCoupleCandidate,
    isMonsantoDelivery: isMonsantoOrder,
    monsantoReservedTrailerCode: monsantoReservedTrailer?.trailerCode,
    candidates,
    disqualified,
  };
}

export function evaluateManualAssignment(params: {
  order: TransportOrder;
  analysis: AssignmentAnalysis;
  driver: DriverRecordView | null;
  truck: Truck | null;
  trailer: Trailer | null;
  tank: Tank | null;
  sites: CustomerSite[];
  drivers: DriverRecordView[];
  trucks: Truck[];
  trailers: Trailer[];
  tanks: Tank[];
  allOrders: TransportOrder[];
  driverLeaves?: DriverLeave[];
  maintenancePlans?: MaintenancePlan[];
  products?: ProductConfig[];
  collectionPoints?: CollectionPoint[];
  truckMovements?: TruckMovement[];
  workshops?: Workshop[];
  trainingBookings?: DriverTrainingBooking[];
  sicCatalog?: readonly CustomerSicSpec[];
}): ManualAssignmentEvaluation {
  const {
    order,
    analysis,
    driver,
    truck,
    trailer,
    tank,
    sites,
    trucks,
    trailers,
    tanks,
    allOrders,
    driverLeaves = [],
    maintenancePlans = [],
    products = [],
    collectionPoints = [],
    truckMovements = [],
    workshops = [],
    trainingBookings = [],
    sicCatalog,
  } = params;

  const blockers: string[] = [];
  const warnings: string[] = [];
  const normalizedCargo = normalizeProductName(order.cargoType);
  const isCargoOrder = isCargoProduct(normalizedCargo);
  const truckMap = new Map(trucks.map((t) => [t.id, t]));
  const trailerMap = new Map(trailers.map((r) => [r.id, r]));

  if (!driver) blockers.push('Select a driver.');
  if (!truck) blockers.push('Select a truck.');

  if (driver) {
    const busyDrivers = new Set(Object.keys(analysis.driverConflicts));
    const drvCheck = evaluateDriverForOrder(
      driver,
      order,
      analysis.orderSites,
      busyDrivers,
      driverLeaves,
      collectionPoints,
      sicCatalog
    );
    const conflicts = analysis.driverConflicts[driver.id] ?? [];
    for (const r of drvCheck.reasons) {
      blockers.push(
        r.startsWith('Already scheduled') && conflicts.length > 0
          ? `Driver already assigned same day: ${conflicts.map((c) => `${c.lteNumber} (${c.siteName})`).join(', ')}`
          : `Driver: ${r}`
      );
    }
    for (const w of drvCheck.sicWarnings) warnings.push(`Driver: ${w}`);
  }

  if (truck) {
    const busyTrucks = new Set(Object.keys(analysis.truckConflicts));
    const trkCheck = evaluateTruckForOrder(truck, order, busyTrucks, maintenancePlans);
    const conflicts = analysis.truckConflicts[truck.id] ?? [];
    for (const r of trkCheck.reasons) {
      blockers.push(
        r.startsWith('Already dispatched') && conflicts.length > 0
          ? `Truck already dispatched same day: ${conflicts.map((c) => `${c.lteNumber} (${c.siteName})`).join(', ')}`
          : `Truck: ${r}`
      );
    }
  }

  const manualStartDate = getOrderCollectionDate(order);
  const manualEndDate =
    order.deliveryDate >= manualStartDate ? order.deliveryDate : manualStartDate;
  const drvManualTrainings = driver
    ? findDriverTrainingOnDate(driver.id, manualStartDate, trainingBookings, manualEndDate)
    : [];
  for (const b of drvManualTrainings) {
    warnings.push(formatTrainingBookingNotice(b, 'driver'));
  }
  if (truck) {
    const trkManualTrainings = findTruckTrainingOnDate(
      truck.id,
      manualStartDate,
      trainingBookings,
      manualEndDate
    );
    for (const b of trkManualTrainings) {
      if (!drvManualTrainings.some((d) => d.id === b.id)) {
        warnings.push(formatTrainingBookingNotice(b, 'truck'));
      }
    }
  }

  const isDriverMainTruck = Boolean(driver && truck && driver.mainTruckId === truck.id);
  const isMainCouple = Boolean(trailer && truck && trailer.mainTruckId === truck.id);
  const isStandaloneCargo = Boolean(truck && !truckCanPullTrailer(normalizeTruckClass(truck.truckClass)));
  const isFullFixedCouple = isDriverMainTruck && (isStandaloneCargo || isMainCouple);

  if (driver && truck && !isDriverMainTruck) {
    if (driver.mainTruckId) {
      const drvMain = truckMap.get(driver.mainTruckId);
      warnings.push(
        drvMain
          ? `Outside preferred fixed couple (driver main truck is ${drvMain.plateNumber})`
          : 'Not paired with driver main truck'
      );
    } else {
      warnings.push('Relief driver (no fixed main truck)');
    }
  }

  const monsantoCheck = checkMonsantoReservationCompliance({
    order,
    sites: analysis.orderSites,
    trailer,
    tank,
    trailers,
    tanks,
  });

  if (!isCargoOrder) {
    if (!trailer) {
      blockers.push('Select a trailer for liquid chemical order.');
    } else {
      const busyTrailers = new Set(Object.keys(analysis.trailerConflicts));
      const trlCheck = evaluateTrailerForOrder(trailer, order, busyTrailers, maintenancePlans, {
        sites: analysis.orderSites,
        trailers,
      });
      const conflicts = analysis.trailerConflicts[trailer.id] ?? [];
      for (const r of trlCheck.reasons) {
        blockers.push(
          r.startsWith('Trailer already booked') && conflicts.length > 0
            ? `Trailer booked same day: ${conflicts.map((c) => `${c.lteNumber} (${c.siteName})`).join(', ')}`
            : `Trailer: ${r}`
        );
      }
      if (truck && trailer.mainTruckId && trailer.mainTruckId !== truck.id) {
        const mainTruck = truckMap.get(trailer.mainTruckId);
        warnings.push(
          mainTruck
            ? `Changed couple (${trailer.trailerCode} fixed to ${mainTruck.plateNumber})`
            : 'Changed truck-trailer couple'
        );
      }
    }

    if (!tank) {
      blockers.push('Select a tank for liquid chemical order.');
      if (monsantoCheck.tankViolation && !blockers.includes(monsantoCheck.tankViolation)) {
        blockers.push(monsantoCheck.tankViolation);
      }
    } else {
      const busyTanks = new Set(Object.keys(analysis.tankConflicts));
      const busyTrailers = new Set(Object.keys(analysis.trailerConflicts));
      const tnkCheck = evaluateTankForOrder(
        tank,
        order,
        busyTanks,
        trailerMap,
        busyTrailers,
        products,
        maintenancePlans,
        {
          sites: analysis.orderSites,
          trailers,
          tanks,
        }
      );
      const conflicts = analysis.tankConflicts[tank.id] ?? [];
      for (const r of tnkCheck.reasons) {
        blockers.push(
          r.startsWith('Already assigned') && conflicts.length > 0
            ? `Tank booked same day: ${conflicts.map((c) => `${c.lteNumber} (${c.siteName})`).join(', ')}`
            : `Tank: ${r}`
        );
      }
      if (trailer && tank.currentTrailerId && tank.currentTrailerId !== trailer.id) {
        const fixedTrailer = trailerMap.get(tank.currentTrailerId);
        blockers.push(
          fixedTrailer
            ? `Tank ${tank.tankCode} is fixed to trailer ${fixedTrailer.trailerCode}`
            : `Tank ${tank.tankCode} is fixed to a different trailer`
        );
      }
    }
  }

  let routeAnalysis: RouteProfitAnalysis | null = null;
  const siteMap = new Map(sites.map((s) => [s.id, s]));
  const capLiters = tank ? getTankCapacityLiters(tank, products) : 0;
  const utilizationPct = isCargoOrder
    ? 100
    : capLiters > 0
    ? Math.round(Math.min(1, analysis.requiredLiters / capLiters) * 100)
    : 0;

  if (driver && truck) {
    const chainCtx = resolveOutstationChainContext(
      truck.id,
      driver.id,
      order,
      allOrders,
      siteMap
    );
    const routeStops =
      order.stops && order.stops.length > 0
        ? order.stops.map((st) => ({
            siteId: st.siteId,
            siteName: st.siteName,
            area: siteMap.get(st.siteId)?.zone || st.siteName,
            volumeTons: st.volumeTons,
          }))
        : [
            {
              siteId: order.siteId,
              siteName: order.siteName,
              area: analysis.site?.zone || order.siteName,
              volumeTons: order.volumeTons,
            },
          ];
    const destinationArea =
      routeStops.length > 0
        ? routeStops[routeStops.length - 1].area || order.siteName
        : order.siteName;
    const mvEval = evaluateAssetMovementsForOrder({
      truck,
      trailerId: trailer?.id ?? '',
      tankId: tank?.id ?? '',
      order,
      destinationArea,
      truckMovements,
      workshops,
    });
    for (const mw of mvEval.warnings) {
      if (!warnings.includes(mw)) warnings.push(mw);
    }
    const allowOutstationChain =
      chainCtx.involvesOutstationChain ||
      Boolean(
        !chainCtx.startLocation &&
          mvEval.suggestedStartLocation &&
          !isLocalOrSingaporeRegion(
            classifyOperationalRegion(mvEval.suggestedStartLocation)
          )
      );
    routeAnalysis = optimizeOrderRoute({
      homeDepot: truck.homeDepot,
      startLocation: chainCtx.startLocation || mvEval.suggestedStartLocation,
      nextChainPickupLocation: chainCtx.nextChainPickupLocation,
      returnToDepotAfterNextPickup: chainCtx.returnToDepotAfterNextPickup,
      suppressChainBonus: !allowOutstationChain,
      chainNote: chainCtx.chainNote,
      pickupLocation: order.pickupLocation,
      stops: routeStops,
      volumeTons: order.volumeTons,
      isCargoOrder,
      requiredLiters: analysis.requiredLiters,
      tankCapacityLiters: capLiters,
      isMainCouple: isStandaloneCargo || isMainCouple,
      requiresTankMove: false,
    });
    if (routeAnalysis.hasLongDeadhead && routeAnalysis.chainSummary) {
      warnings.push(routeAnalysis.chainSummary);
    }
  }

  const score = Math.max(
    0,
    Math.min(
      100,
      (isFullFixedCouple ? 90 : isDriverMainTruck || isMainCouple ? 72 : 55) -
        blockers.length * 15 -
        warnings.length * 4
    )
  );

  const coupleLabel = isFullFixedCouple
    ? 'Preferred Fixed Couple'
    : isDriverMainTruck
    ? 'Driver Main Truck (Changed Trailer)'
    : isMainCouple
    ? 'Fixed Truck & Trailer Couple (Relief Driver)'
    : 'Manual Custom Pairing';

  return {
    eligible: blockers.length === 0,
    blockers,
    hardBlockers: monsantoCheck.blockers,
    warnings,
    isFullFixedCouple,
    isDriverMainTruck,
    isMainCouple,
    coupleLabel,
    requiredLiters: analysis.requiredLiters,
    tankCapacityLiters: capLiters,
    utilizationPct,
    routeAnalysis,
    score,
  };
}

export function normalizePlateKey(plate?: string | null): string {
  return (plate || '').replace(/[\s-]+/g, '').toUpperCase();
}

export function normalizeUnitCodeKey(code?: string | null): string {
  return (code || '').replace(/[\s-]+/g, '').toUpperCase();
}

export function getResolvedTruckUnitCode(
  truck: Pick<Truck, 'id' | 'unitCode' | 'plateNumber'>,
  vehicleExpiryRecords: readonly Pick<VehicleExpiryRecord, 'truckId' | 'unitCode' | 'truckPlate'>[] = []
): string {
  const own = (truck.unitCode || '').trim();
  if (own) return own;
  const plateKey = normalizePlateKey(truck.plateNumber);
  const expMatch = vehicleExpiryRecords.find(
    (r) =>
      (r.truckId && r.truckId === truck.id) ||
      (plateKey !== '' && normalizePlateKey(r.truckPlate) === plateKey)
  );
  return expMatch?.unitCode?.trim() ?? '';
}

export function getDriverUnitCode(
  driver: { mainTruckId?: string | null },
  trucks: readonly Pick<Truck, 'id' | 'unitCode' | 'plateNumber'>[] = [],
  vehicleExpiryRecords: readonly Pick<VehicleExpiryRecord, 'truckId' | 'unitCode' | 'truckPlate'>[] = []
): string {
  if (!driver.mainTruckId) return '';
  const truck = trucks.find((t) => t.id === driver.mainTruckId);
  if (!truck) return '';
  return getResolvedTruckUnitCode(truck, vehicleExpiryRecords);
}

export function compareUnitCodes(codeA: string, codeB: string): number {
  const a = (codeA || '').trim();
  const b = (codeB || '').trim();
  if (a && !b) return -1;
  if (!a && b) return 1;
  if (a && b) {
    return a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' });
  }
  return 0;
}

export function sortDriversByUnitCode<T extends { name: string; mainTruckId?: string | null }>(
  drivers: readonly T[],
  trucks: readonly Pick<Truck, 'id' | 'unitCode' | 'plateNumber'>[] = [],
  vehicleExpiryRecords: readonly Pick<VehicleExpiryRecord, 'truckId' | 'unitCode' | 'truckPlate'>[] = []
): T[] {
  const truckById = new Map(trucks.map((t) => [t.id, t]));
  const unitCodeOf = (driver: T): string => {
    if (!driver.mainTruckId) return '';
    const truck = truckById.get(driver.mainTruckId);
    return truck ? getResolvedTruckUnitCode(truck, vehicleExpiryRecords) : '';
  };

  return [...drivers].sort((a, b) => {
    const cmp = compareUnitCodes(unitCodeOf(a), unitCodeOf(b));
    if (cmp !== 0) return cmp;
    return a.name.localeCompare(b.name, undefined, { sensitivity: 'base' });
  });
}

export function getMovementAssetType(
  movement: Pick<TruckMovement, 'assetType'>
): MovementAssetType {
  if (movement.assetType === 'trailer' || movement.assetType === 'tank') {
    return movement.assetType;
  }
  return 'truck';
}

export function resolveDieselCardUnitCode(
  card: Pick<DieselCard, 'unitCode' | 'vehiclePlate'>,
  trucks: readonly Pick<Truck, 'unitCode' | 'plateNumber'>[] = [],
  vehicleExpiryRecords: readonly Pick<VehicleExpiryRecord, 'unitCode' | 'truckPlate'>[] = []
): string {
  const own = (card.unitCode || '').trim();
  if (own) return own;
  const plateKey = normalizePlateKey(card.vehiclePlate);
  if (!plateKey) return '';
  const truckMatch = trucks.find(
    (t) => normalizePlateKey(t.plateNumber) === plateKey && (t.unitCode || '').trim()
  );
  if (truckMatch?.unitCode?.trim()) return truckMatch.unitCode.trim();
  const expMatch = vehicleExpiryRecords.find(
    (r) => normalizePlateKey(r.truckPlate) === plateKey && (r.unitCode || '').trim()
  );
  return expMatch?.unitCode?.trim() ?? '';
}

export function buildMergedVehicleExpiryRecords(
  trucks: readonly Truck[] = [],
  trailers: readonly Trailer[] = [],
  records: readonly VehicleExpiryRecord[] = []
): VehicleExpiryRecord[] {
  const truckById = new Map(trucks.map((t) => [t.id, t]));
  const truckByPlate = new Map<string, Truck>();
  const truckByUnit = new Map<string, Truck>();
  for (const t of trucks) {
    const pKey = normalizePlateKey(t.plateNumber);
    if (pKey && !truckByPlate.has(pKey)) truckByPlate.set(pKey, t);
    const uKey = normalizeUnitCodeKey(t.unitCode);
    if (uKey && !truckByUnit.has(uKey)) truckByUnit.set(uKey, t);
  }

  const trailerByTruckId = new Map<string, Trailer>();
  for (const r of trailers) {
    if (r.mainTruckId && !trailerByTruckId.has(r.mainTruckId)) {
      trailerByTruckId.set(r.mainTruckId, r);
    }
  }

  const matchedTruckIds = new Set<string>();

  const merged: VehicleExpiryRecord[] = records.map((rec) => {
    const plateKey = normalizePlateKey(rec.truckPlate);
    const unitKey = normalizeUnitCodeKey(rec.unitCode);
    const matchedTruck =
      (rec.truckId ? truckById.get(rec.truckId) : undefined) ??
      (plateKey ? truckByPlate.get(plateKey) : undefined) ??
      (unitKey ? truckByUnit.get(unitKey) : undefined);

    if (matchedTruck) {
      matchedTruckIds.add(matchedTruck.id);
    }

    const coupledTrailer = matchedTruck ? trailerByTruckId.get(matchedTruck.id) : undefined;
    const baseDates: VehicleExpiryDates = { ...EMPTY_VEHICLE_EXPIRY_DATES, ...rec.truckDates };
    if (matchedTruck?.expiryDates) {
      for (const field of VEHICLE_EXPIRY_FIELDS) {
        const fromTruck = (matchedTruck.expiryDates[field.key] || '').trim();
        if (fromTruck) {
          baseDates[field.key] = fromTruck;
        }
      }
    }

    return {
      ...rec,
      truckId: rec.truckId || matchedTruck?.id,
      unitCode: (matchedTruck?.unitCode || '').trim() || rec.unitCode || '',
      truckPlate: rec.truckPlate.trim() || matchedTruck?.plateNumber || '',
      trailerPlate: rec.trailerPlate.trim() || coupledTrailer?.trailerCode || '',
      truckDates: baseDates,
      trailerDates: { ...EMPTY_VEHICLE_EXPIRY_DATES, ...rec.trailerDates },
    };
  });

  for (const truck of trucks) {
    if (matchedTruckIds.has(truck.id)) continue;
    const coupledTrailer = trailerByTruckId.get(truck.id);
    merged.push({
      id: `trk_exp_${truck.id}`,
      ownerId: truck.ownerId,
      workspaceId: truck.workspaceId,
      truckId: truck.id,
      unitCode: (truck.unitCode || '').trim(),
      truckPlate: truck.plateNumber,
      trailerPlate: coupledTrailer?.trailerCode ?? '',
      truckDates: { ...EMPTY_VEHICLE_EXPIRY_DATES, ...(truck.expiryDates ?? {}) },
      trailerDates: { ...EMPTY_VEHICLE_EXPIRY_DATES },
      notes: '',
    });
  }

  return merged;
}

export interface VehicleExpiryNotice {
  recordId: string;
  unitCode: string;
  vehicleRole: 'truck' | 'trailer';
  plate: string;
  fieldKey: keyof VehicleExpiryDates;
  label: string;
  expiryDate: string;
  daysLeft: number;
  thresholdDays: number;
  severity: 'expired' | 'warning';
  highlight: 'red' | 'yellow';
}

export function getVehicleExpiryNotices(
  record: VehicleExpiryRecord,
  referenceDate: string = getTodayISO(),
  warningDays: number = VEHICLE_EXPIRY_WARNING_DAYS
): VehicleExpiryNotice[] {
  const notices: VehicleExpiryNotice[] = [];

  const checkRole = (
    vehicleRole: 'truck' | 'trailer',
    rawPlate: string,
    dates: VehicleExpiryDates | undefined
  ) => {
    const plate = (rawPlate || '').trim();
    if (!plate || !dates) return;
    for (const field of VEHICLE_EXPIRY_FIELDS) {
      const clean = (dates[field.key] || '').trim();
      if (!clean) continue;
      const daysLeft = diffDaysISO(referenceDate, clean);
      if (daysLeft === null) continue;
      const level = getExpiryHighlightLevel(daysLeft, warningDays);
      if (level === 'none') continue;
      if (daysLeft < 0) {
        notices.push({
          recordId: record.id,
          unitCode: record.unitCode,
          vehicleRole,
          plate,
          fieldKey: field.key,
          label: field.label,
          expiryDate: clean,
          daysLeft,
          thresholdDays: warningDays,
          severity: 'expired',
          highlight: 'red',
        });
      } else {
        notices.push({
          recordId: record.id,
          unitCode: record.unitCode,
          vehicleRole,
          plate,
          fieldKey: field.key,
          label: field.label,
          expiryDate: clean,
          daysLeft,
          thresholdDays: warningDays,
          severity: 'warning',
          highlight: level === 'red' ? 'red' : 'yellow',
        });
      }
    }
  };

  checkRole('truck', record.truckPlate, record.truckDates);
  checkRole('trailer', record.trailerPlate, record.trailerDates);

  return notices.sort((a, b) => a.daysLeft - b.daysLeft);
}

export function countVehicleExpiryAlerts(
  records: readonly VehicleExpiryRecord[],
  referenceDate: string = getTodayISO(),
  warningDays: number = VEHICLE_EXPIRY_WARNING_DAYS
): {
  expiredCount: number;
  expiringSoonCount: number;
  redCount: number;
  yellowCount: number;
  totalCount: number;
  affectedUnits: number;
} {
  let expiredCount = 0;
  let expiringSoonCount = 0;
  let redCount = 0;
  let yellowCount = 0;
  let affectedUnits = 0;

  for (const record of records) {
    const notices = getVehicleExpiryNotices(record, referenceDate, warningDays);
    if (notices.length > 0) affectedUnits += 1;
    for (const n of notices) {
      if (n.severity === 'expired') expiredCount += 1;
      else expiringSoonCount += 1;
      if (n.highlight === 'red') redCount += 1;
      else yellowCount += 1;
    }
  }

  return {
    expiredCount,
    expiringSoonCount,
    redCount,
    yellowCount,
    totalCount: expiredCount + expiringSoonCount,
    affectedUnits,
  };
}

const MONTH_ABBRS = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
] as const;

export function formatCardExpiry(yearMonth?: string): string {
  const clean = (yearMonth || '').trim();
  if (!clean) return '—';
  const match = clean.match(/^(\d{4})-(\d{2})$/);
  if (!match) return clean;
  const monthIdx = Number(match[2]) - 1;
  if (monthIdx < 0 || monthIdx > 11) return clean;
  return `${MONTH_ABBRS[monthIdx]}-${match[1].slice(2)}`;
}

export function formatShortDisplayDate(isoDate?: string): string {
  const clean = (isoDate || '').trim();
  if (!clean) return '—';
  const match = clean.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return clean;
  const monthIdx = Number(match[2]) - 1;
  if (monthIdx < 0 || monthIdx > 11) return clean;
  return `${match[3]}-${MONTH_ABBRS[monthIdx]}-${match[1].slice(2)}`;
}

export interface ResolvedDriverSicEntry {
  key: string;
  label: string;
  dateType: 'exp' | 'attd';
  date: string;
  daysLeft: number | null;
  status: 'expired' | 'red' | 'yellow' | 'valid' | 'attended';
  statusText: string;
}

export function buildDriverSicEntries(
  customerTrainings: Record<string, string> | undefined,
  sicCatalog: readonly CustomerSicSpec[],
  todayIso: string = getTodayISO()
): ResolvedDriverSicEntry[] {
  const catalogByKey = new Map(sicCatalog.map((s) => [s.key, s]));
  const items: ResolvedDriverSicEntry[] = [];
  for (const [key, rawDate] of Object.entries(customerTrainings ?? {})) {
    const dateStr = rawDate?.trim();
    if (!dateStr) continue;
    const spec = catalogByKey.get(key);
    const label = spec?.label ?? key;
    const dateType = spec?.dateType ?? 'exp';
    if (dateType === 'attd') {
      items.push({
        key,
        label,
        dateType,
        date: dateStr,
        daysLeft: null,
        status: 'attended',
        statusText: 'Attended',
      });
    } else {
      const days = diffDaysISO(todayIso, dateStr);
      const level = getExpiryHighlightLevel(days, EXPIRY_WARNING_DAYS.default);
      const status =
        days !== null && days < 0
          ? 'expired'
          : level === 'red'
          ? 'red'
          : level === 'yellow'
          ? 'yellow'
          : 'valid';
      items.push({
        key,
        label,
        dateType,
        date: dateStr,
        daysLeft: days,
        status,
        statusText:
          days === null
            ? 'Recorded'
            : days < 0
            ? `Expired (${Math.abs(days)}d ago)`
            : days === 0
            ? 'Expires today'
            : level === 'red'
            ? `Urgent (${days}d left)`
            : level === 'yellow'
            ? `Due soon (${days}d left)`
            : `Valid (${days}d left)`,
      });
    }
  }
  return items.sort((a, b) => a.label.localeCompare(b.label));
}

export function getAvailableDriverSicSpecs(
  customerTrainings: Record<string, string> | undefined,
  sicCatalog: readonly CustomerSicSpec[]
): CustomerSicSpec[] {
  return [...sicCatalog]
    .filter((spec) => !customerTrainings?.[spec.key]?.trim())
    .sort((a, b) => a.label.localeCompare(b.label));
}

export function upsertDriverSicTraining(
  customerTrainings: Record<string, string> | undefined,
  sicKey: string,
  dateStr: string
): Record<string, string> {
  const next: Record<string, string> = {};
  for (const [k, v] of Object.entries(customerTrainings ?? {})) {
    const clean = v?.trim();
    if (clean) next[k] = clean;
  }
  const cleanKey = sicKey.trim();
  const cleanDate = dateStr.trim();
  if (cleanKey && cleanDate) {
    next[cleanKey] = cleanDate;
  }
  return next;
}

export function removeDriverSicTraining(
  customerTrainings: Record<string, string> | undefined,
  sicKey: string
): Record<string, string> {
  const next: Record<string, string> = {};
  for (const [k, v] of Object.entries(customerTrainings ?? {})) {
    if (k === sicKey) continue;
    const clean = v?.trim();
    if (clean) next[k] = clean;
  }
  return next;
}

export function isMonsantoSite(
  site?: { name?: string | null; customerName?: string | null } | null
): boolean {
  if (!site) return false;
  return /monsanto/i.test(`${site.name ?? ''} ${site.customerName ?? ''}`);
}

export const PUSPAKOM_TG_LANGSAT_LABEL = 'PUSPAKOM Tg Langsat';

export function isPuspakomMovementType(movementType?: string | null): boolean {
  return /puspakom/i.test((movementType ?? '').trim());
}

export function isPuspakomTgLangsatWorkshop(
  workshop?: { name?: string | null; location?: string | null; shortName?: string | null } | null
): boolean {
  if (!workshop) return false;
  const combined = `${workshop.name ?? ''} ${workshop.location ?? ''} ${workshop.shortName ?? ''}`;
  return /puspakom/i.test(combined) && /(tg\.?|tanjung|tj\.?)\s*langsat/i.test(combined);
}

export function sortWorkshopsAlphabetically<T extends { name: string }>(
  workshops: readonly T[]
): T[] {
  return [...workshops].sort((a, b) =>
    (a.name || '').localeCompare(b.name || '', undefined, {
      numeric: true,
      sensitivity: 'base',
    })
  );
}

export function findPuspakomTgLangsatWorkshop<
  T extends { name: string; location?: string | null; shortName?: string | null }
>(workshops: readonly T[]): T | undefined {
  return sortWorkshopsAlphabetically(workshops).find((w) => isPuspakomTgLangsatWorkshop(w));
}

export function getAvailableWorkshopsForMovementType<
  T extends { name: string; location?: string | null; shortName?: string | null }
>(workshops: readonly T[], movementType?: string | null): T[] {
  const sorted = sortWorkshopsAlphabetically(workshops);
  if (isPuspakomMovementType(movementType)) {
    const matched = sorted.filter((w) => isPuspakomTgLangsatWorkshop(w));
    return matched;
  }
  return sorted.filter((w) => !isPuspakomTgLangsatWorkshop(w));
}
