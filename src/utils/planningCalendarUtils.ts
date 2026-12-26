import {
  areTankProductsCompatible,
  DEFAULT_PRODUCT_COLOR_THEMES,
  formatLteWithSuffix,
  getDriverPrimaryPhone,
  getLteBaseString,
  getNextLteNumber,
  getNextLteSuffixForBase,
  getOrderCollectionDate,
  isCargoProduct,
  normalizeProductName,
  normalizeTruckClass,
  parseLteParts,
  sortProducts,
  TRUCK_MOVEMENT_OUTCOME_LABELS,
  truckCanPullTrailer,
  type CustomerSite,
  type Driver,
  type DriverLeave,
  type DriverTrainingBooking,
  type MaintenancePlan,
  type ProductColorTheme,
  type ProductConfig,
  type ProductType,
  type Tank,
  type Trailer,
  type TransportOrder,
  type Truck,
  type TruckMovement,
  type VehicleExpiryRecord,
  type Workshop,
} from '../types/logistics';
import {
  compareUnitCodes,
  getDriverUnitCode,
  getMaintenanceAssetType,
  getMovementAssetType,
  getResolvedTruckUnitCode,
  sortDriversByUnitCode,
} from './dispatchEngine';

export function parseIsoUtc(dateIso: string): Date {
  const [y, m, d] = dateIso.split('-').map(Number);
  return new Date(Date.UTC(y || 2026, (m || 1) - 1, d || 1));
}

export function toIsoUtc(dt: Date): string {
  const y = dt.getUTCFullYear();
  const m = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const d = String(dt.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function addDaysIso(dateIso: string, delta: number): string {
  const dt = parseIsoUtc(dateIso);
  dt.setUTCDate(dt.getUTCDate() + delta);
  return toIsoUtc(dt);
}

export function addMonthsIso(dateIso: string, delta: number): string {
  const dt = parseIsoUtc(dateIso);
  dt.setUTCDate(1);
  dt.setUTCMonth(dt.getUTCMonth() + delta);
  return toIsoUtc(dt);
}

export function diffDaysUtc(fromIso: string, toIso: string): number {
  const a = parseIsoUtc(fromIso).getTime();
  const b = parseIsoUtc(toIso).getTime();
  return Math.round((b - a) / 86_400_000);
}

export function getMondayOfWeekIso(dateIso: string): string {
  const dt = parseIsoUtc(dateIso);
  const day = dt.getUTCDay();
  const diffToMon = day === 0 ? -6 : 1 - day;
  dt.setUTCDate(dt.getUTCDate() + diffToMon);
  return toIsoUtc(dt);
}

export function formatDayHeading(dateIso: string): string {
  const dt = parseIsoUtc(dateIso);
  return dt.toLocaleDateString('en-GB', {
    weekday: 'short',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  });
}

export function formatShortDay(dateIso: string): string {
  const dt = parseIsoUtc(dateIso);
  return dt.toLocaleDateString('en-GB', {
    weekday: 'short',
    day: '2-digit',
    month: 'short',
    timeZone: 'UTC',
  });
}

const MONTH_SHORT = [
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
];
const WEEKDAY_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export function formatMatrixDateParts(dateIso: string): {
  dateLabel: string;
  weekdayLabel: string;
} {
  const dt = parseIsoUtc(dateIso);
  const dd = String(dt.getUTCDate()).padStart(2, '0');
  const mon = MONTH_SHORT[dt.getUTCMonth()] ?? 'Dec';
  const yy = String(dt.getUTCFullYear()).slice(-2);
  const wd = WEEKDAY_SHORT[dt.getUTCDay()] ?? 'Mon';
  return {
    dateLabel: `${dd}-${mon}-${yy}`,
    weekdayLabel: wd,
  };
}

export function formatShortJoinedDate(dateIso?: string): string {
  if (!dateIso || !/^\d{4}-\d{2}-\d{2}$/.test(dateIso)) return '';
  const dt = parseIsoUtc(dateIso);
  const dd = dt.getUTCDate();
  const mon = MONTH_SHORT[dt.getUTCMonth()] ?? '';
  const yy = String(dt.getUTCFullYear()).slice(-2);
  return `${dd}-${mon}-${yy}`;
}

const KNOWN_DRIVER_SHORT_NAMES: ReadonlyArray<[RegExp, string]> = [
  [/hishamuddin/i, 'HISHAMUDDIN'],
  [/sahrizal/i, 'SAHRIZAL'],
  [/ismawi/i, 'ISMAWI'],
  [/\brahim\b/i, 'RAHIM'],
  [/zulkiflee/i, 'ZULKIFLEE'],
  [/\bradzi\b/i, 'RADZI'],
  [/\bnasir\b/i, 'NASIR'],
  [/zulkifli/i, 'ZULKIFLI'],
  [/amirul/i, 'AMIRUL'],
  [/sharil/i, 'SHARIL'],
  [/\bazli\b/i, 'AZLI'],
  [/syahnizam/i, 'SYAHNIZAM'],
  [/fazdli/i, 'FAZDLI'],
  [/tawfek/i, 'TAWFEK'],
  [/fandy/i, 'FANDY'],
  [/hilmi/i, 'HILMI'],
  [/haziq/i, 'HAZIQ'],
  [/noh\s+hidayat/i, 'NOH'],
  [/sawaluddin/i, 'SAWALUDDIN'],
  [/zulhakimi|hakimi/i, 'HAKIMI'],
];

export function formatDriverShortName(fullName: string): string {
  const clean = (fullName || '').trim();
  if (!clean) return '—';
  for (const [pattern, shortLabel] of KNOWN_DRIVER_SHORT_NAMES) {
    if (pattern.test(clean)) return shortLabel;
  }
  const withoutParens = clean.replace(/\([^)]*\)/g, ' ').trim();
  const beforeBin = withoutParens.split(/\b(?:bin|binti|bte|a\/l|a\/p|s\/o|d\/o)\b/i)[0].trim();
  const stripped = beforeBin
    .replace(/^(?:muhammad|mohammad|muhamad|mohamad|mohd|abd|abdul)\s+/i, '')
    .trim();
  const tokens = (stripped || beforeBin || withoutParens).split(/\s+/).filter(Boolean);
  if (tokens.length === 0) return clean.toUpperCase();
  if (tokens.length === 1) return tokens[0].toUpperCase();
  return `${tokens[0]} ${tokens[1]}`.toUpperCase();
}

export interface PublicHolidayInfo {
  dateIso: string;
  name: string;
  region: string;
  label: string;
  shortLabel: string;
  isCustom?: boolean;
  isReplacement?: boolean;
}

export interface CustomHoliday {
  id: string;
  dateIso: string;
  name: string;
  region: string;
  isReplacement?: boolean;
}

export const CUSTOM_HOLIDAYS_STORAGE_KEY = 'spc_custom_holidays_v1';

export function loadCustomHolidays(): CustomHoliday[] {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return [];
    const raw = window.localStorage.getItem(CUSTOM_HOLIDAYS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (h): h is CustomHoliday =>
          Boolean(h) &&
          typeof h.id === 'string' &&
          typeof h.dateIso === 'string' &&
          /^\d{4}-\d{2}-\d{2}$/.test(h.dateIso) &&
          typeof h.name === 'string' &&
          h.name.trim().length > 0
      )
      .map((h) => ({
        id: h.id,
        dateIso: h.dateIso.slice(0, 10),
        name: h.name.trim(),
        region: typeof h.region === 'string' && h.region.trim() ? h.region.trim() : 'MY · SG',
        isReplacement: Boolean(h.isReplacement),
      }))
      .sort((a, b) => a.dateIso.localeCompare(b.dateIso));
  } catch {
    return [];
  }
}

export function saveCustomHolidays(list: readonly CustomHoliday[]): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    window.localStorage.setItem(CUSTOM_HOLIDAYS_STORAGE_KEY, JSON.stringify(list));
  } catch {
    // ignore storage quota errors
  }
}

const FIXED_HOLIDAY_FALLBACK: Record<string, { name: string; region: string }> = {
  '01-01': { name: "New Year's Day", region: 'Selangor · SG' },
  '03-23': { name: 'Sultan of Johor Birthday', region: 'Johor' },
  '05-01': { name: 'Labour Day', region: 'MY · SG' },
  '08-09': { name: 'SG National Day', region: 'SG' },
  '08-31': { name: 'Merdeka Day', region: 'MY' },
  '09-16': { name: 'Malaysia Day', region: 'MY' },
  '12-11': { name: 'Sultan of Selangor Birthday', region: 'Selangor' },
  '12-25': { name: 'Christmas Day', region: 'MY · SG' },
};

const YEAR_SPECIFIC_HOLIDAYS: Record<string, { name: string; region: string }> = {
  // 2025
  '2025-01-01': { name: "New Year's Day", region: 'Selangor · SG' },
  '2025-01-29': { name: 'Chinese New Year (D1)', region: 'MY · SG' },
  '2025-01-30': { name: 'Chinese New Year (D2)', region: 'MY · SG' },
  '2025-02-11': { name: 'Thaipusam', region: 'Johor · Selangor' },
  '2025-03-02': { name: 'Awal Ramadan', region: 'Johor' },
  '2025-03-18': { name: 'Nuzul Al-Quran', region: 'Selangor' },
  '2025-03-23': { name: 'Sultan of Johor Birthday', region: 'Johor' },
  '2025-03-31': { name: 'Hari Raya Aidilfitri (D1)', region: 'MY · SG' },
  '2025-04-01': { name: 'Hari Raya Aidilfitri (D2)', region: 'MY' },
  '2025-04-18': { name: 'Good Friday', region: 'SG' },
  '2025-05-01': { name: 'Labour Day', region: 'MY · SG' },
  '2025-05-12': { name: 'Vesak Day', region: 'MY · SG' },
  '2025-06-02': { name: "Agong's Birthday", region: 'MY' },
  '2025-06-07': { name: 'Hari Raya Haji', region: 'MY · SG' },
  '2025-06-27': { name: 'Awal Muharram', region: 'MY' },
  '2025-07-31': { name: 'Hari Hol Sultan Iskandar', region: 'Johor' },
  '2025-08-09': { name: 'SG National Day', region: 'SG' },
  '2025-08-31': { name: 'Merdeka Day', region: 'MY' },
  '2025-09-05': { name: 'Maulidur Rasul', region: 'MY' },
  '2025-09-16': { name: 'Malaysia Day', region: 'MY' },
  '2025-10-20': { name: 'Deepavali', region: 'MY · SG' },
  '2025-12-11': { name: 'Sultan of Selangor Birthday', region: 'Selangor' },
  '2025-12-25': { name: 'Christmas Day', region: 'MY · SG' },

  // 2026 (MY National + Johor + Selangor + SG)
  '2026-01-01': { name: "New Year's Day", region: 'Selangor · SG' },
  '2026-02-01': { name: 'Thaipusam', region: 'Johor · Selangor' },
  '2026-02-02': { name: 'Thaipusam (Replacement)', region: 'Johor · Selangor' },
  '2026-02-17': { name: 'Chinese New Year (D1)', region: 'MY · SG' },
  '2026-02-18': { name: 'Chinese New Year (D2)', region: 'MY · SG' },
  '2026-03-07': { name: 'Nuzul Al-Quran', region: 'Selangor' },
  '2026-03-21': { name: 'Hari Raya Aidilfitri (D1)', region: 'MY · SG' },
  '2026-03-22': { name: 'Hari Raya Aidilfitri (D2)', region: 'MY' },
  '2026-03-23': { name: 'Sultan of Johor Bday / Raya (Replacement)', region: 'Johor · Selangor' },
  '2026-03-24': { name: 'Sultan of Johor Bday (Replacement)', region: 'Johor' },
  '2026-04-03': { name: 'Good Friday', region: 'SG' },
  '2026-05-01': { name: 'Labour Day', region: 'MY · SG' },
  '2026-05-27': { name: 'Hari Raya Haji', region: 'MY · SG' },
  '2026-05-31': { name: 'Vesak Day', region: 'MY · SG' },
  '2026-06-01': { name: "Agong's Birthday / Vesak (in lieu)", region: 'MY · SG' },
  '2026-06-17': { name: 'Awal Muharram', region: 'MY' },
  '2026-07-21': { name: 'Hari Hol Sultan Iskandar', region: 'Johor' },
  '2026-08-09': { name: 'SG National Day', region: 'SG' },
  '2026-08-10': { name: 'SG National Day (in lieu)', region: 'SG' },
  '2026-08-25': { name: 'Maulidur Rasul', region: 'MY' },
  '2026-08-31': { name: 'Merdeka Day', region: 'MY' },
  '2026-09-16': { name: 'Malaysia Day', region: 'MY' },
  '2026-11-08': { name: 'Deepavali', region: 'MY · SG' },
  '2026-11-09': { name: 'Deepavali (in lieu)', region: 'MY · SG' },
  '2026-12-11': { name: 'Sultan of Selangor Birthday', region: 'Selangor' },
  '2026-12-25': { name: 'Christmas Day', region: 'MY · SG' },

  // 2027 (MY National + Johor + Selangor + SG)
  '2027-01-01': { name: "New Year's Day", region: 'Selangor · SG' },
  '2027-01-22': { name: 'Thaipusam', region: 'Johor · Selangor' },
  '2027-02-06': { name: 'Chinese New Year (D1)', region: 'MY · SG' },
  '2027-02-07': { name: 'Chinese New Year (D2)', region: 'MY · SG' },
  '2027-02-08': { name: 'CNY (in lieu) / Awal Ramadan', region: 'MY · SG · Johor' },
  '2027-02-24': { name: 'Nuzul Al-Quran', region: 'Selangor' },
  '2027-03-10': { name: 'Hari Raya Aidilfitri (D1)', region: 'MY · SG' },
  '2027-03-11': { name: 'Hari Raya Aidilfitri (D2)', region: 'MY' },
  '2027-03-23': { name: 'Sultan of Johor Birthday', region: 'Johor' },
  '2027-03-26': { name: 'Good Friday', region: 'SG' },
  '2027-05-01': { name: 'Labour Day', region: 'MY · SG' },
  '2027-05-17': { name: 'Hari Raya Haji', region: 'MY · SG' },
  '2027-05-20': { name: 'Vesak Day', region: 'MY · SG' },
  '2027-06-06': { name: 'Awal Muharram', region: 'MY' },
  '2027-06-07': { name: "Agong's Birthday", region: 'MY' },
  '2027-06-08': { name: 'Awal Muharram (Replacement)', region: 'MY' },
  '2027-07-11': { name: 'Hari Hol Sultan Iskandar', region: 'Johor' },
  '2027-07-12': { name: 'Hari Hol (Replacement)', region: 'Johor' },
  '2027-08-09': { name: 'SG National Day', region: 'SG' },
  '2027-08-15': { name: 'Maulidur Rasul', region: 'MY' },
  '2027-08-16': { name: 'Maulidur Rasul (in lieu)', region: 'Johor' },
  '2027-08-31': { name: 'Merdeka Day', region: 'MY' },
  '2027-09-16': { name: 'Malaysia Day', region: 'MY' },
  '2027-10-28': { name: 'Deepavali', region: 'MY · SG' },
  '2027-12-11': { name: 'Sultan of Selangor Birthday', region: 'Selangor' },
  '2027-12-25': { name: 'Christmas Day', region: 'MY · SG' },
};

export function getPublicHolidayInfo(
  dateIso: string,
  customHolidays?: readonly CustomHoliday[]
): PublicHolidayInfo | null {
  if (!dateIso || dateIso.length < 10) return null;
  const key = dateIso.slice(0, 10);
  if (customHolidays && customHolidays.length > 0) {
    const custom = customHolidays.find((h) => h.dateIso === key);
    if (custom) {
      const displayName =
        custom.isReplacement && !/replacement|in lieu/i.test(custom.name)
          ? `${custom.name} (Replacement)`
          : custom.name;
      const regionText = custom.region.trim() || 'MY · SG';
      return {
        dateIso: key,
        name: displayName,
        region: regionText,
        label: `PH · ${displayName} (${regionText})`,
        shortLabel: `${displayName} (${regionText})`,
        isCustom: true,
        isReplacement: Boolean(custom.isReplacement),
      };
    }
  }
  const year = Number(key.slice(0, 4));
  const specific = YEAR_SPECIFIC_HOLIDAYS[key];
  if (specific) {
    return {
      dateIso: key,
      name: specific.name,
      region: specific.region,
      label: `PH · ${specific.name} (${specific.region})`,
      shortLabel: `${specific.name} (${specific.region})`,
      isReplacement: /replacement|in lieu/i.test(specific.name),
    };
  }
  if (year >= 2025 && year <= 2027) {
    return null;
  }
  const mmdd = key.slice(5, 10);
  const fallback = FIXED_HOLIDAY_FALLBACK[mmdd];
  if (!fallback) return null;
  return {
    dateIso: key,
    name: fallback.name,
    region: fallback.region,
    label: `PH · ${fallback.name} (${fallback.region})`,
    shortLabel: `${fallback.name} (${fallback.region})`,
  };
}

export function getPublicHolidayLabel(
  dateIso: string,
  customHolidays?: readonly CustomHoliday[]
): string | null {
  return getPublicHolidayInfo(dateIso, customHolidays)?.label ?? null;
}

export function isSundayIso(dateIso: string): boolean {
  if (!dateIso || dateIso.length < 10) return false;
  const [y, m, d] = dateIso.slice(0, 10).split('-').map(Number);
  if (!y || !m || !d) return false;
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay() === 0;
}

export interface FleetScheduleRow {
  rowId: string;
  unitCode: string;
  isReliefDriver: boolean;
  isCrossProductRow?: boolean;
  homeProductGroup?: ProductType;
  productGroup: ProductType;
  driver: Driver | null;
  truck: Truck | null;
  trailer: Trailer | null;
  tank: Tank | null;
  plateNumber: string;
  trailerCode: string;
  tankCode: string;
  productLabel: string;
  capacityLabel: string;
  specLabel: string;
  driverName: string;
  driverShortName: string;
  dateJoined: string;
  phone: string;
  isStandaloneCargo: boolean;
}

export interface OtherProductPlaceholder {
  product: ProductType;
  lteNumbers: string[];
  isPreloadOnly: boolean;
}

export interface BoardScheduleData {
  allRows: FleetScheduleRow[];
  deliveryMap: Map<string, TransportOrder[]>;
  preloadMap: Map<string, TransportOrder[]>;
  unassignedMap: Map<string, TransportOrder[]>;
  otherProductPlaceholderMap: Map<string, OtherProductPlaceholder[]>;
  orderPlacedRowMap: Map<string, string>;
}

export interface FleetProductGroup {
  product: ProductType;
  rows: FleetScheduleRow[];
}

const PRODUCT_BAND_COLORS: Record<ProductColorTheme, string> = {
  blue: 'bg-[#c6d9f1] text-slate-950',
  emerald: 'bg-[#c9e2c9] text-slate-950',
  red: 'bg-[#f7b7ba] text-slate-950',
  orange: 'bg-[#fcd5b5] text-slate-950',
  yellow: 'bg-[#fee9a7] text-slate-950',
  slate: 'bg-slate-200 text-slate-950',
  purple: 'bg-purple-200 text-purple-950',
  teal: 'bg-teal-200 text-teal-950',
  indigo: 'bg-indigo-200 text-indigo-950',
  rose: 'bg-rose-200 text-rose-950',
};

export function getProductBandColorClass(
  product: string,
  products?: readonly ProductConfig[]
): string {
  const norm = normalizeProductName(product).toUpperCase();
  const cfg = products?.find(
    (p) => normalizeProductName(p.code || p.id).toUpperCase() === norm
  );
  const theme = cfg?.colorTheme ?? DEFAULT_PRODUCT_COLOR_THEMES[norm] ?? 'teal';
  return PRODUCT_BAND_COLORS[theme] ?? PRODUCT_BAND_COLORS.slate;
}

export function buildFleetScheduleRows(params: {
  drivers: readonly Driver[];
  trucks: readonly Truck[];
  trailers: readonly Trailer[];
  tanks: readonly Tank[];
  vehicleExpiryRecords?: readonly VehicleExpiryRecord[];
  products?: readonly ProductConfig[];
}): FleetScheduleRow[] {
  const { drivers, trucks, trailers, tanks, vehicleExpiryRecords = [], products } = params;
  const truckMap = new Map(trucks.map((t) => [t.id, t]));
  const sortedDrivers = sortDriversByUnitCode(drivers, trucks, vehicleExpiryRecords);

  const usedTruckIds = new Set<string>();
  const rawRows: FleetScheduleRow[] = [];

  for (const drv of sortedDrivers) {
    const mainTruck = drv.mainTruckId ? truckMap.get(drv.mainTruckId) ?? null : null;
    if (mainTruck) {
      usedTruckIds.add(mainTruck.id);
    }
    const isStandaloneCargo = Boolean(
      mainTruck && !truckCanPullTrailer(normalizeTruckClass(mainTruck.truckClass))
    );
    const coupledTrailer =
      mainTruck && !isStandaloneCargo
        ? trailers.find((r) => r.mainTruckId === mainTruck.id) ?? null
        : null;
    const mountedTank = coupledTrailer
      ? tanks.find((k) => k.currentTrailerId === coupledTrailer.id) ?? null
      : null;

    const unitCode = getDriverUnitCode(drv, trucks, vehicleExpiryRecords);
    const productRaw =
      (mainTruck?.mainProduct ? mainTruck.mainProduct : '') ||
      mountedTank?.product ||
      drv.allowedProducts?.[0] ||
      'CARGO';
    const productGroup = normalizeProductName(productRaw);
    const productLabel = productGroup;
    const isReliefDriver = !mainTruck;
    const capacityLabel = mountedTank
      ? `${Math.round(mountedTank.capacityLiters / 1000)}K`
      : '';
    const specLabel = isStandaloneCargo
      ? mainTruck?.model || 'CARGO'
      : isReliefDriver
      ? 'RELIEF'
      : mainTruck?.model || '';

    rawRows.push({
      rowId: mainTruck ? `trk_${mainTruck.id}` : `drv_${drv.id}`,
      unitCode,
      isReliefDriver,
      productGroup,
      driver: drv,
      truck: mainTruck,
      trailer: coupledTrailer,
      tank: mountedTank,
      plateNumber: mainTruck?.plateNumber ?? 'Relief / Pool',
      trailerCode: isStandaloneCargo ? 'CARGO' : coupledTrailer?.trailerCode ?? '—',
      tankCode: isStandaloneCargo ? 'CARGO' : mountedTank?.tankCode ?? '—',
      productLabel,
      capacityLabel,
      specLabel,
      driverName: drv.name,
      driverShortName: formatDriverShortName(drv.name),
      dateJoined: drv.dateJoined ?? '',
      phone: getDriverPrimaryPhone(drv).number,
      isStandaloneCargo,
    });
  }

  const remainingTrucks = trucks
    .filter((t) => !usedTruckIds.has(t.id))
    .sort((a, b) => {
      const ucA = getResolvedTruckUnitCode(a, vehicleExpiryRecords);
      const ucB = getResolvedTruckUnitCode(b, vehicleExpiryRecords);
      const cmp = compareUnitCodes(ucA, ucB);
      return cmp !== 0 ? cmp : a.plateNumber.localeCompare(b.plateNumber);
    });

  for (const trk of remainingTrucks) {
    const isStandaloneCargo = !truckCanPullTrailer(normalizeTruckClass(trk.truckClass));
    const coupledTrailer = !isStandaloneCargo
      ? trailers.find((r) => r.mainTruckId === trk.id) ?? null
      : null;
    const mountedTank = coupledTrailer
      ? tanks.find((k) => k.currentTrailerId === coupledTrailer.id) ?? null
      : null;
    const unitCode = getResolvedTruckUnitCode(trk, vehicleExpiryRecords);
    const productRaw = trk.mainProduct || mountedTank?.product || 'CARGO';
    const productGroup = normalizeProductName(productRaw);
    const capacityLabel = mountedTank
      ? `${Math.round(mountedTank.capacityLiters / 1000)}K`
      : '';

    rawRows.push({
      rowId: `trk_${trk.id}`,
      unitCode,
      isReliefDriver: false,
      productGroup,
      driver: null,
      truck: trk,
      trailer: coupledTrailer,
      tank: mountedTank,
      plateNumber: trk.plateNumber,
      trailerCode: isStandaloneCargo ? 'CARGO' : coupledTrailer?.trailerCode ?? '—',
      tankCode: isStandaloneCargo ? 'CARGO' : mountedTank?.tankCode ?? '—',
      productLabel: productGroup,
      capacityLabel,
      specLabel: trk.model || '',
      driverName: 'Unassigned Driver',
      driverShortName: 'UNASSIGNED',
      dateJoined: '',
      phone: '',
      isStandaloneCargo,
    });
  }

  const orderedProducts = sortProducts(
    rawRows.map((r) => r.productGroup),
    products
  );
  const rankMap = new Map(orderedProducts.map((p, idx) => [p.toUpperCase(), idx]));

  return [...rawRows].sort((a, b) => {
    const rA = rankMap.get(a.productGroup.toUpperCase()) ?? 999;
    const rB = rankMap.get(b.productGroup.toUpperCase()) ?? 999;
    if (rA !== rB) return rA - rB;

    const hasTruckA = Boolean(a.truck);
    const hasTruckB = Boolean(b.truck);
    if (hasTruckA !== hasTruckB) return hasTruckA ? -1 : 1;

    const ucCmp = compareUnitCodes(a.unitCode, b.unitCode);
    if (ucCmp !== 0) return ucCmp;

    const plateCmp = a.plateNumber.localeCompare(b.plateNumber);
    if (plateCmp !== 0) return plateCmp;

    return a.driverName.localeCompare(b.driverName);
  });
}

export function groupFleetRowsByProduct(
  rows: readonly FleetScheduleRow[],
  products?: readonly ProductConfig[]
): FleetProductGroup[] {
  const byProduct = new Map<string, FleetScheduleRow[]>();
  for (const row of rows) {
    const key = normalizeProductName(row.productGroup).toUpperCase();
    const list = byProduct.get(key) ?? [];
    list.push(row);
    byProduct.set(key, list);
  }
  const orderedKeys = sortProducts(
    rows.map((r) => normalizeProductName(r.productGroup)),
    products
  );
  return orderedKeys
    .map((prod) => {
      const groupRows = [...(byProduct.get(prod.toUpperCase()) ?? [])].sort((a, b) => {
        const aCross = Boolean(a.isCrossProductRow);
        const bCross = Boolean(b.isCrossProductRow);
        if (aCross !== bCross) return aCross ? 1 : -1;
        return 0;
      });
      return {
        product: prod,
        rows: groupRows,
      };
    })
    .filter((g) => g.rows.length > 0);
}

export function sortOrdersProductFirst(
  orders: readonly TransportOrder[],
  products?: readonly ProductConfig[]
): TransportOrder[] {
  const orderedProducts = sortProducts(
    orders.map((o) => o.cargoType),
    products
  );
  const rankMap = new Map(orderedProducts.map((p, idx) => [p.toUpperCase(), idx]));
  return [...orders].sort((a, b) => {
    if (a.deliveryDate !== b.deliveryDate) {
      return a.deliveryDate.localeCompare(b.deliveryDate);
    }
    const prodA = normalizeProductName(a.cargoType).toUpperCase();
    const prodB = normalizeProductName(b.cargoType).toUpperCase();
    const rankA = rankMap.get(prodA) ?? 999;
    const rankB = rankMap.get(prodB) ?? 999;
    if (rankA !== rankB) return rankA - rankB;
    if (prodA !== prodB) return prodA.localeCompare(prodB);
    return a.lteNumber.localeCompare(b.lteNumber);
  });
}

export function resolveRowForOrder(
  order: TransportOrder,
  rows: readonly FleetScheduleRow[]
): FleetScheduleRow | null {
  const orderProduct = normalizeProductName(order.cargoType).toUpperCase();
  const productRows = rows.filter(
    (r) => normalizeProductName(r.productGroup).toUpperCase() === orderProduct
  );
  if (order.assignedTruckId) {
    const byTruckInProduct = productRows.find((r) => r.truck?.id === order.assignedTruckId);
    if (byTruckInProduct) return byTruckInProduct;
  }
  if (order.assignedDriverId) {
    const byDriverInProduct = productRows.find((r) => r.driver?.id === order.assignedDriverId);
    if (byDriverInProduct) return byDriverInProduct;
  }
  if (order.assignedTruckId) {
    const byTruck = rows.find((r) => r.truck?.id === order.assignedTruckId);
    if (byTruck) return byTruck;
  }
  if (order.assignedDriverId) {
    const byDriver = rows.find((r) => r.driver?.id === order.assignedDriverId);
    if (byDriver) return byDriver;
  }
  return null;
}

export function buildBoardScheduleData(params: {
  orders: readonly TransportOrder[];
  boardDates: readonly string[];
  baseRows: readonly FleetScheduleRow[];
  drivers: readonly Driver[];
  trucks: readonly Truck[];
  trailers: readonly Trailer[];
  tanks: readonly Tank[];
  vehicleExpiryRecords?: readonly VehicleExpiryRecord[];
  products?: readonly ProductConfig[];
}): BoardScheduleData {
  const {
    orders,
    boardDates,
    baseRows,
    drivers,
    trucks,
    trailers,
    tanks,
    vehicleExpiryRecords = [],
    products,
  } = params;

  const boardSet = new Set(boardDates);

  const homeRowByDriverId = new Map<string, FleetScheduleRow>();
  const homeRowByTruckId = new Map<string, FleetScheduleRow>();
  for (const row of baseRows) {
    if (row.driver && !homeRowByDriverId.has(row.driver.id)) {
      homeRowByDriverId.set(row.driver.id, row);
    }
    if (row.truck && !homeRowByTruckId.has(row.truck.id)) {
      homeRowByTruckId.set(row.truck.id, row);
    }
  }

  const extraRowsByProduct = new Map<string, FleetScheduleRow[]>();
  const extraSlotDeliveryDates = new Map<string, Set<string>>();
  const extraSlotPreloadDates = new Map<string, Set<string>>();
  const orderedExtraRows: FleetScheduleRow[] = [];
  const deliveryMap = new Map<string, TransportOrder[]>();
  const preloadMap = new Map<string, TransportOrder[]>();
  const unassignedMap = new Map<string, TransportOrder[]>();
  const rawPlaceholderMap = new Map<
    string,
    Array<{ product: ProductType; lteNumber: string; isPreloadOnly: boolean }>
  >();
  const orderPlacedRowMap = new Map<string, string>();

  const pushPlaceholder = (
    homeRowId: string,
    dateIso: string,
    entry: { product: ProductType; lteNumber: string; isPreloadOnly: boolean }
  ) => {
    const key = `${homeRowId}__${dateIso}`;
    const list = rawPlaceholderMap.get(key) ?? [];
    list.push(entry);
    rawPlaceholderMap.set(key, list);
  };

  const getOrCreateExtraSlot = (
    orderProduct: ProductType,
    orderProductUpper: string,
    slotMap: Map<string, Set<string>>,
    targetDate: string
  ): FleetScheduleRow => {
    const slots = extraRowsByProduct.get(orderProductUpper) ?? [];
    let chosenRow: FleetScheduleRow | undefined;

    for (const slotRow of slots) {
      const usedDates = slotMap.get(slotRow.rowId);
      if (!usedDates || !usedDates.has(targetDate)) {
        chosenRow = slotRow;
        break;
      }
    }

    if (!chosenRow) {
      const slotNum = slots.length + 1;
      const xKey = `xprod_${orderProductUpper}_slot_${slotNum}`;
      chosenRow = {
        rowId: xKey,
        unitCode: '',
        isReliefDriver: false,
        isCrossProductRow: true,
        productGroup: orderProduct,
        driver: null,
        truck: null,
        trailer: null,
        tank: null,
        plateNumber: 'Cross-Product',
        trailerCode: '—',
        tankCode: '—',
        productLabel: orderProduct,
        capacityLabel: '',
        specLabel: '',
        driverName: 'Cross-Product',
        driverShortName: '',
        dateJoined: '',
        phone: '',
        isStandaloneCargo: false,
      };
      slots.push(chosenRow);
      extraRowsByProduct.set(orderProductUpper, slots);
      extraSlotDeliveryDates.set(xKey, new Set<string>());
      extraSlotPreloadDates.set(xKey, new Set<string>());
      orderedExtraRows.push(chosenRow);
    }

    return chosenRow;
  };

  // Sort by delivery date first, active orders before cancelled (so cancelled orders never push active ones down), then product & LTE.
  const sortedOrders = sortOrdersProductFirst(orders, products).sort((a, b) => {
    if (a.deliveryDate !== b.deliveryDate) return 0;
    const aCancelled = a.status === 'cancelled';
    const bCancelled = b.status === 'cancelled';
    if (aCancelled !== bCancelled) return aCancelled ? 1 : -1;
    return 0;
  });

  const preloadOnlyEntries: Array<{
    order: TransportOrder;
    colDate: string;
    orderProduct: ProductType;
    orderProductUpper: string;
    targetRow: FleetScheduleRow | undefined;
    homeRow: FleetScheduleRow | undefined;
  }> = [];

  const placeOrderIntoMaps = (params: {
    order: TransportOrder;
    colDate: string;
    isDeliveryInRange: boolean;
    isPreloadInRange: boolean;
    orderProduct: ProductType;
    orderProductUpper: string;
    targetRow: FleetScheduleRow;
    homeRow: FleetScheduleRow | undefined;
  }) => {
    const {
      order,
      colDate,
      isDeliveryInRange,
      isPreloadInRange,
      orderProduct,
      orderProductUpper,
      targetRow,
      homeRow,
    } = params;

    orderPlacedRowMap.set(order.id, targetRow.rowId);

    if (isDeliveryInRange) {
      const key = `${targetRow.rowId}__${order.deliveryDate}`;
      const list = deliveryMap.get(key) ?? [];
      list.push(order);
      deliveryMap.set(key, list);
    }
    if (isPreloadInRange) {
      const pKey = `${targetRow.rowId}__${colDate}`;
      const pList = preloadMap.get(pKey) ?? [];
      pList.push(order);
      preloadMap.set(pKey, pList);
    }

    if (
      order.status !== 'cancelled' &&
      homeRow &&
      homeRow.rowId !== targetRow.rowId &&
      normalizeProductName(homeRow.productGroup).toUpperCase() !== orderProductUpper
    ) {
      if (isDeliveryInRange) {
        pushPlaceholder(homeRow.rowId, order.deliveryDate, {
          product: orderProduct,
          lteNumber: order.lteNumber,
          isPreloadOnly: false,
        });
      }
      if (isPreloadInRange) {
        pushPlaceholder(homeRow.rowId, colDate, {
          product: orderProduct,
          lteNumber: order.lteNumber,
          isPreloadOnly: true,
        });
      }
    }
  };

  // Pass 1: In-range deliveries pack strictly by deliveryDate so preload dates never leave empty extra rows above a delivery.
  for (const order of sortedOrders) {
    const colDate = getOrderCollectionDate(order);
    const isDeliveryInRange = boardSet.has(order.deliveryDate);
    const isPreloadInRange = colDate < order.deliveryDate && boardSet.has(colDate);
    if (!isDeliveryInRange && !isPreloadInRange) continue;

    const hasAssignedAsset = Boolean(order.assignedTruckId || order.assignedDriverId);
    if (!hasAssignedAsset) {
      if (isDeliveryInRange && order.status !== 'cancelled') {
        const list = unassignedMap.get(order.deliveryDate) ?? [];
        list.push(order);
        unassignedMap.set(order.deliveryDate, list);
      }
      continue;
    }

    const orderProduct = normalizeProductName(order.cargoType);
    const orderProductUpper = orderProduct.toUpperCase();
    const productBaseRows = baseRows.filter(
      (r) => normalizeProductName(r.productGroup).toUpperCase() === orderProductUpper
    );

    let targetRow: FleetScheduleRow | undefined =
      (order.assignedTruckId
        ? productBaseRows.find((r) => r.truck?.id === order.assignedTruckId)
        : undefined) ??
      (order.assignedDriverId
        ? productBaseRows.find((r) => r.driver?.id === order.assignedDriverId)
        : undefined);

    const homeRow =
      (order.assignedDriverId ? homeRowByDriverId.get(order.assignedDriverId) : undefined) ??
      (order.assignedTruckId ? homeRowByTruckId.get(order.assignedTruckId) : undefined);

    if (!isDeliveryInRange) {
      preloadOnlyEntries.push({
        order,
        colDate,
        orderProduct,
        orderProductUpper,
        targetRow,
        homeRow,
      });
      continue;
    }

    if (!targetRow) {
      const chosenRow = getOrCreateExtraSlot(
        orderProduct,
        orderProductUpper,
        extraSlotDeliveryDates,
        order.deliveryDate
      );
      extraSlotDeliveryDates.get(chosenRow.rowId)!.add(order.deliveryDate);
      if (isPreloadInRange) {
        extraSlotPreloadDates.get(chosenRow.rowId)!.add(colDate);
      }
      targetRow = chosenRow;
    }

    placeOrderIntoMaps({
      order,
      colDate,
      isDeliveryInRange,
      isPreloadInRange,
      orderProduct,
      orderProductUpper,
      targetRow,
      homeRow,
    });
  }

  // Pass 2: Preload-only orders (delivery falls after the visible board) reuse existing extra slots before creating new ones.
  for (const entry of preloadOnlyEntries) {
    let targetRow = entry.targetRow;
    if (!targetRow) {
      const chosenRow = getOrCreateExtraSlot(
        entry.orderProduct,
        entry.orderProductUpper,
        extraSlotPreloadDates,
        entry.colDate
      );
      extraSlotPreloadDates.get(chosenRow.rowId)!.add(entry.colDate);
      targetRow = chosenRow;
    }
    placeOrderIntoMaps({
      order: entry.order,
      colDate: entry.colDate,
      isDeliveryInRange: false,
      isPreloadInRange: true,
      orderProduct: entry.orderProduct,
      orderProductUpper: entry.orderProductUpper,
      targetRow,
      homeRow: entry.homeRow,
    });
  }

  const otherProductPlaceholderMap = new Map<string, OtherProductPlaceholder[]>();
  const productOrderAll = sortProducts(
    Array.from(rawPlaceholderMap.values()).flatMap((items) => items.map((i) => i.product)),
    products
  );
  const prodRank = new Map(productOrderAll.map((p, idx) => [p.toUpperCase(), idx]));

  for (const [cellKey, entries] of rawPlaceholderMap.entries()) {
    const dedup = new Map<string, OtherProductPlaceholder>();
    for (const entry of entries) {
      const pKey = normalizeProductName(entry.product).toUpperCase();
      const existing = dedup.get(pKey);
      if (!existing) {
        dedup.set(pKey, {
          product: entry.product,
          lteNumbers: [entry.lteNumber],
          isPreloadOnly: entry.isPreloadOnly,
        });
      } else {
        if (!existing.lteNumbers.includes(entry.lteNumber)) {
          existing.lteNumbers.push(entry.lteNumber);
        }
        if (!entry.isPreloadOnly) {
          existing.isPreloadOnly = false;
        }
      }
    }
    const list = Array.from(dedup.values()).sort(
      (a, b) =>
        (prodRank.get(a.product.toUpperCase()) ?? 999) -
        (prodRank.get(b.product.toUpperCase()) ?? 999)
    );
    otherProductPlaceholderMap.set(cellKey, list);
  }

  const allRows = [...baseRows, ...orderedExtraRows];

  return {
    allRows,
    deliveryMap,
    preloadMap,
    unassignedMap,
    otherProductPlaceholderMap,
    orderPlacedRowMap,
  };
}

export type MatrixCellTone =
  | 'cancelled'
  | 'jpj'
  | 'tmkcb'
  | 'cal'
  | 'maychem'
  | 'ccm'
  | 'tmk'
  | 'preload'
  | 'unassigned'
  | 'completed'
  | 'default';

export function getOrderMatrixTone(order: TransportOrder): MatrixCellTone {
  if (order.status === 'cancelled') return 'cancelled';

  const customerLower = (order.customerName || '').trim().toLowerCase();
  const pickupLower = (order.pickupLocation || '').trim().toLowerCase();
  const siteLower = (order.siteName || '').trim().toLowerCase();
  const notesLower = (order.notes || '').trim().toLowerCase();
  const stopsLower = (order.stops || [])
    .map((s) => `${s.siteName || ''} ${s.customerName || ''}`)
    .join(' ')
    .toLowerCase();
  const fullText = `${customerLower} ${pickupLower} ${siteLower} ${notesLower} ${stopsLower}`;
  const nonPickupText = `${customerLower} ${siteLower} ${notesLower} ${stopsLower}`;

  if (/\bjpj\b/i.test(fullText) || fullText.includes('jpj')) {
    return 'jpj';
  }
  if (
    pickupLower.includes('tmkcb') ||
    pickupLower.includes('tmkb') ||
    pickupLower.includes('banting') ||
    nonPickupText.includes('tmkcb')
  ) {
    return 'tmkcb';
  }
  if (customerLower.startsWith('cal')) {
    return 'cal';
  }
  if (customerLower.startsWith('maychem') || customerLower.includes('maychem')) {
    return 'maychem';
  }
  if (customerLower.includes('ccm')) {
    return 'ccm';
  }
  if (customerLower.startsWith('tmk')) {
    return 'tmk';
  }
  if (order.status === 'unassigned') return 'unassigned';
  if (order.status === 'completed') return 'completed';
  return 'default';
}

export function getToneClasses(tone: MatrixCellTone): {
  card: string;
  headerText: string;
  subText: string;
  footerText: string;
} {
  switch (tone) {
    case 'cancelled':
      return {
        card: 'bg-white border-slate-300',
        headerText: 'text-slate-600 line-through',
        subText: 'text-slate-500 line-through',
        footerText: 'text-slate-500 line-through',
      };
    case 'jpj':
      return {
        card: 'bg-[#8e8eff] border-indigo-500 hover:border-indigo-700',
        headerText: 'text-white',
        subText: 'text-white/95',
        footerText: 'text-white',
      };
    case 'tmkcb':
      return {
        card: 'bg-[#d9dfe9] border-slate-400 hover:border-blue-600',
        headerText: 'text-[#0000ff]',
        subText: 'text-[#0000ff]',
        footerText: 'text-[#0000ff]',
      };
    case 'cal':
      return {
        card: 'bg-[#e6ffff] border-cyan-300 hover:border-cyan-500',
        headerText: 'text-slate-950',
        subText: 'text-slate-800',
        footerText: 'text-slate-700',
      };
    case 'maychem':
      return {
        card: 'bg-[#e6f2df] border-emerald-300 hover:border-emerald-500',
        headerText: 'text-slate-950',
        subText: 'text-slate-800',
        footerText: 'text-slate-700',
      };
    case 'ccm':
      return {
        card: 'bg-white border-slate-300 hover:border-red-400',
        headerText: 'text-[#ff0000]',
        subText: 'text-[#ff0000]',
        footerText: 'text-red-700',
      };
    case 'tmk':
      return {
        card: 'bg-[#e6eaf7] border-indigo-200 hover:border-indigo-400',
        headerText: 'text-slate-950',
        subText: 'text-slate-800',
        footerText: 'text-slate-700',
      };
    case 'preload':
      return {
        card: 'bg-white border-emerald-300',
        headerText: 'text-[#00a650]',
        subText: 'text-[#00a650]',
        footerText: 'text-[#00a650]',
      };
    case 'unassigned':
      return {
        card: 'bg-white border-amber-400 border-dashed hover:border-amber-600',
        headerText: 'text-amber-950',
        subText: 'text-amber-900',
        footerText: 'text-amber-800',
      };
    case 'completed':
      return {
        card: 'bg-slate-100 border-slate-300 hover:border-slate-400',
        headerText: 'text-slate-700',
        subText: 'text-slate-600',
        footerText: 'text-slate-600',
      };
    default:
      return {
        card: 'bg-white border-slate-300 hover:border-slate-500',
        headerText: 'text-slate-900',
        subText: 'text-slate-700',
        footerText: 'text-slate-700',
      };
  }
}

export function formatOrderRouteTitle(order: TransportOrder): string {
  return formatOrderShareSummary(order, order.deliveryDate);
}

const COMMON_AREA_NAMES = [
  'pasir gudang',
  'johor bahru',
  'tanjung langsat',
  'ulu tiram',
  'shah alam',
  'senai',
  'skudai',
  'kempas',
  'tebrau',
  'masai',
  'kulai',
  'banting',
  'rawang',
  'klang',
  'petaling jaya',
  'kuala lumpur',
  'melaka',
  'penang',
  'singapore',
  'jb',
  'pgw',
  'pg',
];

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function formatWorkshopShortName(
  rawNameOrLocation: string,
  knownArea?: string
): string {
  let clean = (rawNameOrLocation || '')
    .trim()
    .replace(/\s*\([^)]*\)\s*/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!clean) return '';

  const fallback = clean;

  if (knownArea && knownArea.trim()) {
    const areaRe = new RegExp(`\\b${escapeRegExp(knownArea.trim())}\\b`, 'gi');
    const withoutKnownArea = clean.replace(areaRe, ' ').replace(/\s+/g, ' ').trim();
    if (withoutKnownArea) clean = withoutKnownArea;
  }

  for (const area of COMMON_AREA_NAMES) {
    const areaRe = new RegExp(`\\b${escapeRegExp(area)}\\b`, 'gi');
    const candidate = clean.replace(areaRe, ' ').replace(/\s+/g, ' ').trim();
    if (candidate) clean = candidate;
  }

  const noiseRemoved = clean
    .replace(/\b(?:sdn\.?\s*bhd\.?|bhd\.?|enterprise|trading|malaysia)\b/gi, ' ')
    .replace(/\b(?:heavy\s+truck|&\s*alignment|alignment|workshop|services?|centre|center|auto)\b/gi, ' ')
    .replace(/^[-–—·,:&\s]+|[-–—·,:&\s]+$/g, '')
    .replace(/\s+/g, ' ')
    .trim();

  const result = noiseRemoved || clean || fallback;
  const words = result.split(/\s+/).filter(Boolean);
  return words.slice(0, 3).join(' ');
}

export function isInspectionMovement(
  mov: Pick<TruckMovement, 'movementType'>
): boolean {
  const lower = (mov.movementType || '').trim().toLowerCase();
  return lower.includes('puspakom') || lower.includes('insp') || lower.includes('jpj');
}

export function formatTruckMovementCalendarLabel(
  mov: Pick<TruckMovement, 'movementType' | 'workshopId' | 'location'>,
  workshops?: readonly Workshop[]
): string {
  const typeClean = (mov.movementType || '').trim();
  const typeLower = typeClean.toLowerCase();

  if (typeLower.includes('puspakom')) {
    return 'PUSPAKOM';
  }

  if (
    typeLower.includes('workshop') ||
    typeLower.includes('repair') ||
    typeLower.includes('service') ||
    typeLower.includes('tyre') ||
    typeLower.includes('tire') ||
    typeLower.includes('maint')
  ) {
    const linked = mov.workshopId
      ? workshops?.find((w) => w.id === mov.workshopId)
      : undefined;
    const customShort = linked?.shortName?.trim();
    if (customShort) {
      return /^repair\b/i.test(customShort) ? customShort : `REPAIR ${customShort}`;
    }
    const rawWs = linked?.name || mov.location || '';
    const wsShort = formatWorkshopShortName(rawWs, linked?.location || '');
    if (wsShort && !/^repair$/i.test(wsShort) && !/^workshop$/i.test(wsShort)) {
      return `REPAIR ${wsShort}`;
    }
    if (typeLower.includes('tyre') || typeLower.includes('tire')) {
      return 'REPAIR Tyre';
    }
    return 'REPAIR';
  }

  if (typeLower.includes('wash')) {
    return 'WASH';
  }

  if (typeLower.includes('depot')) {
    return 'DEPOT';
  }

  return typeClean.replace(/^(?:insp|main|maint|ws)\.?\s*[·:-]?\s*/i, '').trim() || 'REPAIR';
}

export function formatMaintenanceCalendarLabel(
  plan: Pick<MaintenancePlan, 'reason'>
): string {
  const raw = (plan.reason || '')
    .trim()
    .replace(/^(?:maint|main|planned|insp)\.?\s*[·:-]?\s*/i, '')
    .replace(/\bplanned\b/gi, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (!raw) return 'REPAIR';
  if (/puspakom/i.test(raw)) return 'PUSPAKOM';
  if (/^repair\b/i.test(raw)) return `REPAIR${raw.slice(6)}`;
  return `REPAIR ${raw}`;
}

export function getRowBlockersOnDate(params: {
  row: FleetScheduleRow;
  dateIso: string;
  driverLeaves: readonly DriverLeave[];
  maintenancePlans: readonly MaintenancePlan[];
  trainingBookings: readonly DriverTrainingBooking[];
  truckMovements?: readonly TruckMovement[];
  workshops?: readonly Workshop[];
}): {
  leaveLabel: string | null;
  maintenanceLabel: string | null;
  inspectionLabel: string | null;
  trainingLabel: string | null;
  maintenancePlans: MaintenancePlan[];
  inspections: TruckMovement[];
} {
  const {
    row,
    dateIso,
    driverLeaves,
    maintenancePlans,
    trainingBookings,
    truckMovements = [],
    workshops = [],
  } = params;

  let leaveLabel: string | null = null;
  if (row.driver) {
    const leave = driverLeaves.find(
      (l) => l.driverId === row.driver!.id && dateIso >= l.startDate && dateIso <= l.endDate
    );
    if (leave) {
      leaveLabel = leave.notes.trim() || 'CUTI';
    }
  }

  const matchedMaintenance: MaintenancePlan[] = [];
  for (const plan of maintenancePlans) {
    if (plan.status === 'cancelled') continue;
    if (dateIso < plan.startDate || dateIso > plan.endDate) continue;
    const assetType = getMaintenanceAssetType(plan);
    const matchesTruck = assetType === 'truck' && row.truck && plan.truckId === row.truck.id;
    const matchesTrailer =
      assetType === 'trailer' && row.trailer && plan.trailerId === row.trailer.id;
    const matchesTank = assetType === 'tank' && row.tank && plan.tankId === row.tank.id;
    if (matchesTruck || matchesTrailer || matchesTank) {
      matchedMaintenance.push(plan);
    }
  }
  const maintenanceLabel =
    matchedMaintenance.length > 0
      ? formatMaintenanceCalendarLabel(matchedMaintenance[0])
      : null;

  const matchedInspections: TruckMovement[] = [];
  for (const mov of truckMovements) {
    if (mov.outcome === 'cancelled' || mov.date !== dateIso) continue;
    const assetType = getMovementAssetType(mov);
    const matchesTruck = assetType === 'truck' && row.truck && mov.truckId === row.truck.id;
    const matchesTrailer =
      assetType === 'trailer' && row.trailer && mov.trailerId === row.trailer.id;
    const matchesTank = assetType === 'tank' && row.tank && mov.tankId === row.tank.id;
    if (matchesTruck || matchesTrailer || matchesTank) {
      matchedInspections.push(mov);
    }
  }
  let inspectionLabel: string | null = null;
  if (matchedInspections.length > 0) {
    const firstMov = matchedInspections[0];
    const baseLabel = formatTruckMovementCalendarLabel(firstMov, workshops);
    const outcomeText =
      firstMov.outcome && firstMov.outcome !== 'planned'
        ? ` (${TRUCK_MOVEMENT_OUTCOME_LABELS[firstMov.outcome] ?? firstMov.outcome})`
        : '';
    inspectionLabel = `${baseLabel}${outcomeText}`;
  }

  let trainingLabel: string | null = null;
  for (const bk of trainingBookings) {
    if (bk.status === 'cancelled') continue;
    const endDate = bk.endDate && bk.endDate >= bk.startDate ? bk.endDate : bk.startDate;
    if (dateIso < bk.startDate || dateIso > endDate) continue;
    const matchesDriver = row.driver && bk.driverId === row.driver.id;
    const matchesTruck = row.truck && bk.truckId && bk.truckId === row.truck.id;
    if (matchesDriver || matchesTruck) {
      trainingLabel = `TRAINING · ${bk.trainingType}`;
      break;
    }
  }

  return {
    leaveLabel,
    maintenanceLabel,
    inspectionLabel,
    trainingLabel,
    maintenancePlans: matchedMaintenance,
    inspections: matchedInspections,
  };
}

export function getCalendarMaintenanceAndInspectionsForDate(params: {
  dateIso: string;
  maintenancePlans: readonly MaintenancePlan[];
  truckMovements: readonly TruckMovement[];
  filterTruckId?: string;
  trailers?: readonly Trailer[];
  tanks?: readonly Tank[];
}): {
  maintenancePlans: MaintenancePlan[];
  inspections: TruckMovement[];
} {
  const {
    dateIso,
    maintenancePlans,
    truckMovements,
    filterTruckId = 'all',
    trailers = [],
    tanks = [],
  } = params;

  const trailerToTruck = new Map(trailers.map((r) => [r.id, r.mainTruckId]));
  const tankToTruck = new Map(
    tanks.map((k) => [k.id, k.currentTrailerId ? trailerToTruck.get(k.currentTrailerId) ?? '' : ''])
  );

  const matchesTruckFilter = (
    assetType: 'truck' | 'trailer' | 'tank',
    truckId?: string,
    trailerId?: string,
    tankId?: string
  ) => {
    if (!filterTruckId || filterTruckId === 'all') return true;
    if (assetType === 'truck') return truckId === filterTruckId;
    if (assetType === 'trailer') {
      return trailerId ? trailerToTruck.get(trailerId) === filterTruckId : false;
    }
    if (assetType === 'tank') {
      return tankId ? tankToTruck.get(tankId) === filterTruckId : false;
    }
    return false;
  };

  const dayMaintenance = maintenancePlans.filter((plan) => {
    if (plan.status === 'cancelled') return false;
    if (dateIso < plan.startDate || dateIso > plan.endDate) return false;
    const assetType = getMaintenanceAssetType(plan);
    return matchesTruckFilter(assetType, plan.truckId, plan.trailerId, plan.tankId);
  });

  const dayInspections = truckMovements.filter((mov) => {
    if (mov.outcome === 'cancelled') return false;
    if (mov.date !== dateIso) return false;
    const assetType = getMovementAssetType(mov);
    return matchesTruckFilter(assetType, mov.truckId, mov.trailerId, mov.tankId);
  });

  return {
    maintenancePlans: dayMaintenance,
    inspections: dayInspections,
  };
}

export function shiftCollectionDateForTargetDelivery(
  order: TransportOrder,
  targetDeliveryDate: string
): { collectionDate: string; deliveryDate: string } {
  const currentCollection = getOrderCollectionDate(order);
  const currentDelivery = order.deliveryDate || currentCollection;
  const preloadDays = Math.max(0, diffDaysUtc(currentCollection, currentDelivery));
  const nextCollection = addDaysIso(targetDeliveryDate, -preloadDays);
  return {
    collectionDate: nextCollection,
    deliveryDate: targetDeliveryDate,
  };
}

export interface SwapOrderUpdateItem {
  orderId: string;
  lteNumber?: string;
  status: 'unassigned' | 'assigned';
  assignedDriverId: string;
  secondaryDriverId?: string;
  assignedTruckId: string;
  assignedTrailerId: string;
  assignedTankId: string;
  assignmentScore: number;
  assignmentNotes: string;
  collectionDate: string;
  deliveryDate: string;
}

export interface LteNumberPatch {
  orderId: string;
  lteNumber: string;
}

function findActiveTripPeers(
  allOrders: readonly TransportOrder[],
  deliveryDate: string,
  driverId: string,
  truckId: string,
  excludeIds: Set<string>
): TransportOrder[] {
  if (!deliveryDate || (!driverId && !truckId)) return [];
  return allOrders.filter((o) => {
    if (excludeIds.has(o.id)) return false;
    if (o.status === 'cancelled') return false;
    if (o.deliveryDate !== deliveryDate) return false;
    if (truckId && o.assignedTruckId === truckId) return true;
    if (driverId && o.assignedDriverId === driverId) return true;
    return false;
  });
}

function findUnsuffixedPromotionPatch(
  allOrders: readonly TransportOrder[],
  baseLte: string,
  excludeIds: Set<string>
): LteNumberPatch | null {
  const baseParts = parseLteParts(baseLte);
  if (!baseParts.baseKey) return null;
  const unsuffixed = allOrders.find((o) => {
    if (excludeIds.has(o.id)) return false;
    if (o.status === 'cancelled' || o.status === 'completed') return false;
    const p = parseLteParts(o.lteNumber);
    return p.baseKey === baseParts.baseKey && p.suffix === null;
  });
  if (!unsuffixed) return null;
  return {
    orderId: unsuffixed.id,
    lteNumber: formatLteWithSuffix(baseLte, 1),
  };
}

export function computePromoteSiblingsLtePatches(
  existingOrders: readonly TransportOrder[],
  newOrderLte: string,
  excludeOrderId?: string
): LteNumberPatch[] {
  const parts = parseLteParts(newOrderLte);
  if (!parts.baseKey || parts.suffix === null) return [];
  const baseLte = getLteBaseString(newOrderLte);
  if (!baseLte) return [];
  const excludeIds = new Set<string>(excludeOrderId ? [excludeOrderId] : []);
  const promote = findUnsuffixedPromotionPatch(existingOrders, baseLte, excludeIds);
  return promote ? [promote] : [];
}

const CANONICAL_ORDER_STATUS_SET = new Set(['unassigned', 'assigned', 'completed', 'cancelled']);
const ALLOWED_ORDER_DOC_KEYS = new Set([
  'id', 'ownerId', 'workspaceId', 'lteNumber', 'soNumber', 'customerId', 'customerName',
  'pickupLocation', 'siteId', 'siteName', 'stops', 'cargoType', 'volumeTons', 'cargoText',
  'collectionDate', 'deliveryDate', 'status', 'assignedDriverId', 'assignedTruckId',
  'assignedTrailerId', 'assignedTankId', 'assignmentScore', 'assignmentNotes', 'notes',
  'createdAt', 'updatedAt',
]);
const REQUIRED_ORDER_CORE_KEYS = [
  'id', 'ownerId', 'workspaceId', 'lteNumber', 'customerName', 'pickupLocation',
  'siteId', 'siteName', 'stops', 'cargoType', 'volumeTons',
  'deliveryDate', 'status', 'assignedDriverId', 'assignedTruckId',
] as const;

export function isCanonicalOrderStatus(status?: string | null): boolean {
  return typeof status === 'string' && CANONICAL_ORDER_STATUS_SET.has(status);
}

export function filterEligibleSiblingLtePatches(
  patches: readonly LteNumberPatch[],
  rawOrders: readonly TransportOrder[],
  workspaceId: string,
  excludeOrderIds: readonly string[] = []
): Array<{ patch: LteNumberPatch; legacyStatus?: 'unassigned' | 'assigned' }> {
  const excluded = new Set(excludeOrderIds);
  const byId = new Map(rawOrders.map((o) => [o.id, o]));
  const eligible: Array<{ patch: LteNumberPatch; legacyStatus?: 'unassigned' | 'assigned' }> = [];
  for (const patch of patches) {
    if (!patch.orderId || excluded.has(patch.orderId)) continue;
    excluded.add(patch.orderId);
    const raw = byId.get(patch.orderId);
    if (!raw) continue;
    if (raw.workspaceId !== workspaceId) continue;
    const rawStatus = String(raw.status ?? '');
    if (rawStatus === 'completed' || rawStatus === 'cancelled') continue;
    if (!isCanonicalOrderStatus(rawStatus)) {
      const normalized = raw.assignedDriverId || raw.assignedTruckId ? 'assigned' : 'unassigned';
      eligible.push({ patch, legacyStatus: normalized });
    } else {
      eligible.push({ patch });
    }
  }
  return eligible;
}

export function buildOrderUpdateDiagnosticContext(params: {
  action: string;
  payloadKeys: readonly string[];
  rawOrder?: Record<string, unknown> | null;
  promotePatchIds?: readonly string[];
  siteIdChanged?: boolean;
  extra?: Record<string, unknown>;
}): Record<string, unknown> {
  const raw = params.rawOrder ?? null;
  const rawKeys = raw ? Object.keys(raw) : [];
  const extraKeys = rawKeys.filter((k) => !ALLOWED_ORDER_DOC_KEYS.has(k));
  const missingCoreKeys = raw
    ? REQUIRED_ORDER_CORE_KEYS.filter((k) => !(k in raw))
    : [];
  return {
    action: params.action,
    payloadKeys: [...params.payloadKeys],
    ...(raw
      ? {
          existingStatus: raw.status ?? null,
          existingWorkspaceId: raw.workspaceId ?? null,
          hasCreatedAt: 'createdAt' in raw,
          hasCollectionDate: 'collectionDate' in raw,
          hasSoNumber: 'soNumber' in raw,
          existingCargoType: raw.cargoType ?? null,
          existingVolumeTons: raw.volumeTons ?? null,
          existingStopCount: Array.isArray(raw.stops) ? raw.stops.length : null,
          extraKeys,
          missingCoreKeys,
        }
      : { existingFound: false }),
    ...(params.promotePatchIds && params.promotePatchIds.length > 0
      ? { promotePatchIds: [...params.promotePatchIds] }
      : {}),
    ...(params.siteIdChanged !== undefined ? { siteIdChanged: params.siteIdChanged } : {}),
    ...(params.extra ?? {}),
  };
}

export function computeMoveOrderLteChanges(params: {
  order: TransportOrder;
  allOrders: readonly TransportOrder[];
  nextDeliveryDate: string;
  nextDriverId: string;
  nextTruckId: string;
}): { lteNumber: string; extraUpdates: LteNumberPatch[] } {
  const { order, allOrders, nextDeliveryDate, nextDriverId, nextTruckId } = params;
  const excludeIds = new Set([order.id]);
  const destPeers = findActiveTripPeers(
    allOrders,
    nextDeliveryDate,
    nextDriverId,
    nextTruckId,
    excludeIds
  );
  const myParts = parseLteParts(order.lteNumber);

  if (destPeers.length > 0) {
    const destBase = getLteBaseString(destPeers[0].lteNumber);
    const destBaseParts = parseLteParts(destBase);
    if (destBase && myParts.baseKey !== destBaseParts.baseKey) {
      const extraUpdates: LteNumberPatch[] = [];
      const promote = findUnsuffixedPromotionPatch(allOrders, destBase, excludeIds);
      if (promote) {
        extraUpdates.push(promote);
      }
      const nextSuffix = getNextLteSuffixForBase(allOrders, destBase, order.id);
      return {
        lteNumber: formatLteWithSuffix(destBase, nextSuffix),
        extraUpdates,
      };
    }
    return { lteNumber: order.lteNumber, extraUpdates: [] };
  }

  const sharedSourceSibling = myParts.baseKey
    ? allOrders.find((o) => {
        if (o.id === order.id || o.status === 'cancelled') return false;
        const p = parseLteParts(o.lteNumber);
        return p.baseKey === myParts.baseKey;
      })
    : undefined;

  if (sharedSourceSibling) {
    const sameCell =
      order.deliveryDate === nextDeliveryDate &&
      order.assignedDriverId === nextDriverId &&
      order.assignedTruckId === nextTruckId;
    if (!sameCell) {
      return {
        lteNumber: getNextLteNumber(allOrders),
        extraUpdates: [],
      };
    }
  }

  return { lteNumber: order.lteNumber, extraUpdates: [] };
}

export function computeSwapOrdersLteChanges(params: {
  orderA: TransportOrder;
  orderB: TransportOrder;
  allOrders: readonly TransportOrder[];
  nextA: { deliveryDate: string; driverId: string; truckId: string };
  nextB: { deliveryDate: string; driverId: string; truckId: string };
}): {
  lteA: string;
  lteB: string;
  extraUpdates: LteNumberPatch[];
} {
  const { orderA, orderB, allOrders, nextA, nextB } = params;
  const excludeBoth = new Set([orderA.id, orderB.id]);
  const extraUpdates: LteNumberPatch[] = [];
  const virtualOrders: TransportOrder[] = allOrders.filter((o) => !excludeBoth.has(o.id));
  const usedForNextBase: TransportOrder[] = [...allOrders];

  const hasExternalSibling = (ord: TransportOrder): boolean => {
    const p = parseLteParts(ord.lteNumber);
    if (!p.baseKey) return false;
    return allOrders.some((other) => {
      if (excludeBoth.has(other.id) || other.status === 'cancelled') return false;
      return parseLteParts(other.lteNumber).baseKey === p.baseKey;
    });
  };

  const resolveFor = (
    ord: TransportOrder,
    dest: { deliveryDate: string; driverId: string; truckId: string }
  ): string => {
    const destPeers = findActiveTripPeers(
      allOrders,
      dest.deliveryDate,
      dest.driverId,
      dest.truckId,
      excludeBoth
    );
    const myParts = parseLteParts(ord.lteNumber);
    if (destPeers.length > 0) {
      const destBase = getLteBaseString(destPeers[0].lteNumber);
      const destParts = parseLteParts(destBase);
      if (destBase && myParts.baseKey !== destParts.baseKey) {
        const promote = findUnsuffixedPromotionPatch(allOrders, destBase, excludeBoth);
        if (promote && !extraUpdates.some((u) => u.orderId === promote.orderId)) {
          extraUpdates.push(promote);
          const idx = virtualOrders.findIndex((x) => x.id === promote.orderId);
          if (idx !== -1) {
            virtualOrders[idx] = { ...virtualOrders[idx], lteNumber: promote.lteNumber };
          }
        }
        const nextSuffix = getNextLteSuffixForBase(virtualOrders, destBase, ord.id);
        const assignedLte = formatLteWithSuffix(destBase, nextSuffix);
        virtualOrders.push({ ...ord, id: `__virtual_${ord.id}`, lteNumber: assignedLte });
        usedForNextBase.push({ ...ord, id: `__virtual_${ord.id}`, lteNumber: assignedLte });
        return assignedLte;
      }
      return ord.lteNumber;
    }

    if (hasExternalSibling(ord)) {
      const freshLte = getNextLteNumber(usedForNextBase);
      virtualOrders.push({ ...ord, id: `__virtual_${ord.id}`, lteNumber: freshLte });
      usedForNextBase.push({ ...ord, id: `__virtual_${ord.id}`, lteNumber: freshLte });
      return freshLte;
    }

    return ord.lteNumber;
  };

  const lteA = resolveFor(orderA, nextA);
  const lteB = resolveFor(orderB, nextB);
  return { lteA, lteB, extraUpdates };
}

export function buildSwapOrdersUpdate(
  orderA: TransportOrder,
  orderB: TransportOrder,
  swapDates: boolean = true,
  allOrders?: readonly TransportOrder[]
): [SwapOrderUpdateItem, SwapOrderUpdateItem] {
  if (
    orderA.status === 'completed' ||
    orderA.status === 'cancelled' ||
    orderB.status === 'completed' ||
    orderB.status === 'cancelled'
  ) {
    throw new Error('Completed or cancelled orders cannot be exchanged.');
  }
  if (orderA.id === orderB.id) {
    throw new Error('Select two different orders to swap.');
  }

  const colA = getOrderCollectionDate(orderA);
  const colB = getOrderCollectionDate(orderB);

  const bHasUnit = Boolean(orderB.assignedDriverId && orderB.assignedTruckId);
  const aHasUnit = Boolean(orderA.assignedDriverId && orderA.assignedTruckId);

  const nextDateA = swapDates ? orderB.deliveryDate : orderA.deliveryDate;
  const nextDateB = swapDates ? orderA.deliveryDate : orderB.deliveryDate;

  const lteChanges =
    allOrders && allOrders.length > 0
      ? computeSwapOrdersLteChanges({
          orderA,
          orderB,
          allOrders,
          nextA: {
            deliveryDate: nextDateA,
            driverId: orderB.assignedDriverId || '',
            truckId: orderB.assignedTruckId || '',
          },
          nextB: {
            deliveryDate: nextDateB,
            driverId: orderA.assignedDriverId || '',
            truckId: orderA.assignedTruckId || '',
          },
        })
      : null;

  const updateA: SwapOrderUpdateItem = {
    orderId: orderA.id,
    lteNumber: lteChanges ? lteChanges.lteA : orderA.lteNumber,
    status: bHasUnit ? 'assigned' : 'unassigned',
    assignedDriverId: orderB.assignedDriverId || '',
    secondaryDriverId:
      bHasUnit && orderB.secondaryDriverId && orderB.secondaryDriverId !== orderB.assignedDriverId
        ? orderB.secondaryDriverId
        : '',
    assignedTruckId: orderB.assignedTruckId || '',
    assignedTrailerId: orderB.assignedTrailerId || '',
    assignedTankId: orderB.assignedTankId || '',
    assignmentScore: bHasUnit ? orderB.assignmentScore : 0,
    assignmentNotes: bHasUnit
      ? `Swapped with ${orderB.lteNumber}${orderB.assignmentNotes ? ` · ${orderB.assignmentNotes}` : ''}`.slice(0, 290)
      : '',
    collectionDate: swapDates ? colB : colA,
    deliveryDate: nextDateA,
  };

  const updateB: SwapOrderUpdateItem = {
    orderId: orderB.id,
    lteNumber: lteChanges ? lteChanges.lteB : orderB.lteNumber,
    status: aHasUnit ? 'assigned' : 'unassigned',
    assignedDriverId: orderA.assignedDriverId || '',
    secondaryDriverId:
      aHasUnit && orderA.secondaryDriverId && orderA.secondaryDriverId !== orderA.assignedDriverId
        ? orderA.secondaryDriverId
        : '',
    assignedTruckId: orderA.assignedTruckId || '',
    assignedTrailerId: orderA.assignedTrailerId || '',
    assignedTankId: orderA.assignedTankId || '',
    assignmentScore: aHasUnit ? orderA.assignmentScore : 0,
    assignmentNotes: aHasUnit
      ? `Swapped with ${orderA.lteNumber}${orderA.assignmentNotes ? ` · ${orderA.assignmentNotes}` : ''}`.slice(0, 290)
      : '',
    collectionDate: swapDates ? colA : colB,
    deliveryDate: nextDateB,
  };

  return [updateA, updateB];
}

export function buildMoveOrderUpdate(params: {
  order: TransportOrder;
  targetRow: FleetScheduleRow;
  targetDeliveryDate?: string;
  driverOverride?: Driver | null;
  truckOverride?: Truck | null;
  trailerOverride?: Trailer | null;
  tankOverride?: Tank | null;
  score?: number;
  notes?: string;
  allOrders?: readonly TransportOrder[];
}): SwapOrderUpdateItem {
  const {
    order,
    targetRow,
    targetDeliveryDate,
    driverOverride,
    truckOverride,
    trailerOverride,
    tankOverride,
    score = 80,
    notes,
    allOrders,
  } = params;
  if (order.status === 'completed' || order.status === 'cancelled') {
    throw new Error('Completed or cancelled orders cannot be moved.');
  }
  const driver = driverOverride ?? targetRow.driver;
  const truck = truckOverride ?? targetRow.truck;
  if (!driver || !truck) {
    throw new Error('Target row does not have both a driver and truck bound.');
  }

  const nextDates =
    targetDeliveryDate && targetDeliveryDate !== order.deliveryDate
      ? shiftCollectionDateForTargetDelivery(order, targetDeliveryDate)
      : {
          collectionDate: getOrderCollectionDate(order),
          deliveryDate: order.deliveryDate,
        };

  const lteChanges =
    allOrders && allOrders.length > 0
      ? computeMoveOrderLteChanges({
          order,
          allOrders,
          nextDeliveryDate: nextDates.deliveryDate,
          nextDriverId: driver.id,
          nextTruckId: truck.id,
        })
      : null;

  const isCargo = isCargoProduct(order.cargoType);
  const resolvedTrailer =
    isCargo || !truckCanPullTrailer(normalizeTruckClass(truck.truckClass))
      ? null
      : trailerOverride !== undefined
      ? trailerOverride
      : targetRow.trailer;
  const resolvedTank =
    isCargo || !resolvedTrailer
      ? null
      : tankOverride !== undefined
      ? tankOverride
      : trailerOverride && trailerOverride.id !== targetRow.trailer?.id
      ? null
      : targetRow.tank;

  const keepSecondary =
    order.secondaryDriverId && order.secondaryDriverId !== driver.id
      ? order.secondaryDriverId
      : '';

  return {
    orderId: order.id,
    lteNumber: lteChanges ? lteChanges.lteNumber : order.lteNumber,
    status: 'assigned',
    assignedDriverId: driver.id,
    secondaryDriverId: keepSecondary,
    assignedTruckId: truck.id,
    assignedTrailerId: resolvedTrailer?.id ?? '',
    assignedTankId: resolvedTank?.id ?? '',
    assignmentScore: Math.max(0, Math.min(100, Math.round(score))),
    assignmentNotes: (notes || `Moved on calendar to ${truck.plateNumber} · ${driver.name}`).slice(
      0,
      290
    ),
    collectionDate: nextDates.collectionDate,
    deliveryDate: nextDates.deliveryDate,
  };
}

export function checkProductColorBadge(
  product: string,
  products?: readonly ProductConfig[]
): string {
  const norm = normalizeProductName(product);
  const found = products?.find((p) => normalizeProductName(p.code || p.id) === norm);
  return found ? normalizeProductName(found.code) : norm;
}

export function getRowSiteConflictHint(
  order: TransportOrder,
  sites: readonly CustomerSite[],
  row: FleetScheduleRow
): string | null {
  if (!row.driver) return null;
  const isCargo = isCargoProduct(order.cargoType);
  if (!isCargo && row.tank && !areTankProductsCompatible(row.tank.product, order.cargoType)) {
    return `Tank ${row.tank.tankCode} is ${normalizeProductName(row.tank.product)}, order is ${normalizeProductName(order.cargoType)}`;
  }
  const orderSites = sites.filter(
    (s) => s.id === order.siteId || order.stops?.some((st) => st.siteId === s.id)
  );
  if (orderSites.some((s) => s.requiresHazmat) && !row.driver.hazmatCertified) {
    return `${row.driver.name} is not Hazmat certified`;
  }
  return null;
}

export function matchesOrderDateFilter(
  order: Pick<TransportOrder, 'collectionDate' | 'deliveryDate'>,
  filterDate: string
): boolean {
  if (!filterDate) return true;
  const colDate = getOrderCollectionDate(order as TransportOrder);
  return order.deliveryDate === filterDate || colDate === filterDate;
}

export interface DailyShareSheetRow {
  orderId: string;
  plate: string;
  summary: string;
  driver: string;
  isRelief: boolean;
  isPreload: boolean;
  isCancelled: boolean;
}

export interface DailyShareSheetGroup {
  product: string;
  rows: DailyShareSheetRow[];
}

export interface DailyShareSheetActivity {
  id: string;
  category: 'inspection' | 'repair' | 'maintenance' | 'training';
  unitLabel: string;
  summary: string;
  person: string;
}

export interface DailyShareSheetData {
  dateIso: string;
  dateHeader: string;
  groups: DailyShareSheetGroup[];
  activities: DailyShareSheetActivity[];
  totalRows: number;
}

const SHARE_WEEKDAYS = ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'];

export function formatShareSheetDateHeader(dateIso: string): string {
  const clean = (dateIso || '').slice(0, 10);
  const [y, m, d] = clean.split('-').map(Number);
  if (!y || !m || !d) return clean.toUpperCase();
  const dt = new Date(Date.UTC(y, m - 1, d));
  const weekday = SHARE_WEEKDAYS[dt.getUTCDay()] ?? '';
  return `${weekday} ${d}/${m}`;
}

export function compactPlateForShare(plate: string): string {
  return (plate || '').replace(/\s+/g, '').toUpperCase() || '—';
}

function compactLocationToken(raw: string): string {
  return (raw || '')
    .trim()
    .toLowerCase()
    .replace(/\s*\([^)]*\)\s*/g, ' ')
    .replace(/\bpasir gudang\b/gi, 'pgw')
    .replace(/\bchemical\b/gi, '')
    .replace(/\bmalaysia\b/gi, '')
    .replace(/\bsingapore\b/gi, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export function formatPreloadShareLabel(pickupLocation?: string): string {
  const norm = compactLocationToken(pickupLocation || '');
  if (/\btmkcb\b|\btmkb\b/.test(norm)) {
    return 'preload tmkcb';
  }
  if (/\bcife\b/.test(norm)) {
    return 'cife';
  }
  return 'preload';
}

export function formatOrderShareSummary(order: TransportOrder, targetDateIso: string): string {
  const isCargo = isCargoProduct(order.cargoType);
  const colDate = getOrderCollectionDate(order);
  const isPreloadDay = colDate < order.deliveryDate && colDate === targetDateIso;

  if (isPreloadDay) {
    const preloadLabel = formatPreloadShareLabel(order.pickupLocation);
    return order.status === 'cancelled' ? `${preloadLabel}, cancelled` : preloadLabel;
  }

  const cust = compactLocationToken(order.customerName);
  const pickup = compactLocationToken(order.pickupLocation);
  const stops =
    order.stops && order.stops.length > 0
      ? order.stops
      : [
          {
            siteId: order.siteId,
            siteName: order.siteName,
            volumeTons: order.volumeTons,
            cargoText: order.cargoText,
          },
        ];

  const stopLabels = stops.map((s) => compactLocationToken(s.siteName)).filter(Boolean);
  const routeLeft = [cust, pickup].filter(Boolean).join('-');
  const routeFull = [routeLeft, ...stopLabels].filter(Boolean).join('-');

  let qtyPart = '';
  if (isCargo) {
    qtyPart = (order.cargoText || stops.map((s) => s.cargoText).filter(Boolean).join(' + ') || 'cargo')
      .trim()
      .toLowerCase();
  } else if (stops.length > 1) {
    qtyPart = stops.map((s) => String(s.volumeTons)).join('+');
  } else {
    qtyPart = String(order.volumeTons);
  }

  const remarks: string[] = [];
  const cleanNotes = (order.notes || '')
    .replace(/\[Cancelled:[^\]]*\]/gi, '')
    .trim()
    .toLowerCase();
  if (cleanNotes) {
    remarks.push(cleanNotes);
  }
  if (order.status === 'cancelled') {
    remarks.push('cancelled');
  }

  const main = `${routeFull} ${qtyPart}`.trim();
  return remarks.length > 0 ? `${main}, ${remarks.join(', ')}` : main;
}

const SHARE_PRODUCT_ORDER = ['CSL', 'KOH', 'HCL', 'HYPO', 'H2SO4', 'CARGO'];
const ACTIVITY_SORT_RANK: Record<DailyShareSheetActivity['category'], number> = {
  inspection: 0,
  repair: 1,
  maintenance: 2,
  training: 3,
};

export function buildDailyShareSheetData(params: {
  dateIso: string;
  orders: readonly TransportOrder[];
  trucks: readonly Truck[];
  drivers: readonly Driver[];
  products?: readonly ProductConfig[];
  maintenancePlans?: readonly MaintenancePlan[];
  truckMovements?: readonly TruckMovement[];
  trainingBookings?: readonly DriverTrainingBooking[];
  workshops?: readonly Workshop[];
  trailers?: readonly Trailer[];
  tanks?: readonly Tank[];
  includeUnassigned?: boolean;
  includeCancelled?: boolean;
  includePreloadCollectionDay?: boolean;
  includeActivities?: boolean;
}): DailyShareSheetData {
  const {
    dateIso,
    orders,
    trucks,
    drivers,
    maintenancePlans = [],
    truckMovements = [],
    trainingBookings = [],
    workshops = [],
    trailers = [],
    tanks = [],
    includeUnassigned = false,
    includeCancelled = false,
    includePreloadCollectionDay = true,
    includeActivities = true,
  } = params;

  const truckMap = new Map(trucks.map((t) => [t.id, t]));
  const driverMap = new Map(drivers.map((d) => [d.id, d]));
  const trailerMap = new Map(trailers.map((r) => [r.id, r]));
  const tankMap = new Map(tanks.map((k) => [k.id, k]));
  const truckMainDriverMap = new Map<string, Driver>();
  for (const d of drivers) {
    if (d.mainTruckId && !truckMainDriverMap.has(d.mainTruckId)) {
      truckMainDriverMap.set(d.mainTruckId, d);
    }
  }

  const resolveAssetUnit = (
    assetType: 'truck' | 'trailer' | 'tank',
    truckId?: string,
    trailerId?: string,
    tankId?: string
  ): { unitLabel: string; person: string; summaryPrefix?: string } => {
    if (assetType === 'truck' && truckId) {
      const trk = truckMap.get(truckId);
      const drv = truckMainDriverMap.get(truckId);
      return {
        unitLabel: trk ? compactPlateForShare(trk.plateNumber) : '—',
        person: drv ? formatDriverShortName(drv.name).toLowerCase() : '—',
      };
    }
    if (assetType === 'trailer' && trailerId) {
      const trl = trailerMap.get(trailerId);
      const mainTruck = trl?.mainTruckId ? truckMap.get(trl.mainTruckId) : undefined;
      const drv = trl?.mainTruckId ? truckMainDriverMap.get(trl.mainTruckId) : undefined;
      return {
        unitLabel: mainTruck
          ? compactPlateForShare(mainTruck.plateNumber)
          : trl
          ? trl.trailerCode
          : 'TRAILER',
        person: drv ? formatDriverShortName(drv.name).toLowerCase() : '—',
        summaryPrefix: mainTruck && trl ? `(${trl.trailerCode}) ` : '',
      };
    }
    if (assetType === 'tank' && tankId) {
      const tnk = tankMap.get(tankId);
      const trl = tnk?.currentTrailerId ? trailerMap.get(tnk.currentTrailerId) : undefined;
      const drv = trl?.mainTruckId ? truckMainDriverMap.get(trl.mainTruckId) : undefined;
      return {
        unitLabel: tnk ? tnk.tankCode : 'TANK',
        person: drv ? formatDriverShortName(drv.name).toLowerCase() : '—',
      };
    }
    return { unitLabel: '—', person: '—' };
  };

  const relevant = orders.filter((order) => {
    if (order.status === 'cancelled' && !includeCancelled) return false;
    if (order.status === 'unassigned' && !includeUnassigned) return false;
    const colDate = getOrderCollectionDate(order);
    if (order.deliveryDate === dateIso) return true;
    if (includePreloadCollectionDay && colDate < order.deliveryDate && colDate === dateIso) {
      return true;
    }
    return false;
  });

  interface InternalShareRow extends DailyShareSheetRow {
    product: string;
    isPreloadDay: boolean;
    lteNumber: string;
  }

  const allInternalRows: InternalShareRow[] = [];
  for (const order of relevant) {
    const product = normalizeProductName(order.cargoType) || 'OTHER';
    const truck = order.assignedTruckId ? truckMap.get(order.assignedTruckId) : undefined;
    const driver = order.assignedDriverId ? driverMap.get(order.assignedDriverId) : undefined;
    const secondDriver =
      order.secondaryDriverId && order.secondaryDriverId !== order.assignedDriverId
        ? driverMap.get(order.secondaryDriverId)
        : undefined;
    const plate = truck ? compactPlateForShare(truck.plateNumber) : order.status === 'unassigned' ? 'TBA' : '—';
    const driverShort = driver ? formatDriverShortName(driver.name).toLowerCase() : order.status === 'unassigned' ? 'unassigned' : '—';
    const secondDriverShort = secondDriver ? formatDriverShortName(secondDriver.name).toLowerCase() : '';

    // Determine if the primary driver is acting as a relief driver for the assigned truck
    const isRelief = Boolean(
      driver && (!driver.mainTruckId || (truck && driver.mainTruckId !== truck.id))
    );

    const formattedDriver = formatOrderDriversLabel({
      primaryName: driverShort,
      secondaryName: secondDriverShort,
    });

    const colDate = getOrderCollectionDate(order);
    const isPreloadDay = colDate < order.deliveryDate && colDate === dateIso;
    allInternalRows.push({
      orderId: order.id,
      plate,
      summary: formatOrderShareSummary(order, dateIso),
      driver: formattedDriver,
      isRelief,
      isPreload: colDate < order.deliveryDate,
      isCancelled: order.status === 'cancelled',
      product,
      isPreloadDay,
      lteNumber: order.lteNumber || '',
    });
  }

  // Fold preload-day entries into the truck's main delivery product group on the same date
  // so the next order's product section is not exposed separately.
  const primaryProductByPlate = new Map<string, string>();
  const sortedMainRows = allInternalRows
    .filter((r) => !r.isPreloadDay && r.plate && r.plate !== 'TBA' && r.plate !== '—')
    .sort((a, b) => {
      if (Number(a.isCancelled) !== Number(b.isCancelled)) {
        return Number(a.isCancelled) - Number(b.isCancelled);
      }
      const ia = SHARE_PRODUCT_ORDER.indexOf(a.product);
      const ib = SHARE_PRODUCT_ORDER.indexOf(b.product);
      if (ia !== -1 && ib !== -1) return ia - ib;
      if (ia !== -1) return -1;
      if (ib !== -1) return 1;
      return a.product.localeCompare(b.product);
    });
  for (const r of sortedMainRows) {
    if (!primaryProductByPlate.has(r.plate)) {
      primaryProductByPlate.set(r.plate, r.product);
    }
  }

  const groupMap = new Map<string, InternalShareRow[]>();
  for (const row of allInternalRows) {
    const targetProduct =
      row.isPreloadDay && primaryProductByPlate.has(row.plate)
        ? primaryProductByPlate.get(row.plate)!
        : row.product;
    const list = groupMap.get(targetProduct);
    if (list) list.push(row);
    else groupMap.set(targetProduct, [row]);
  }

  const orderedProducts = Array.from(groupMap.keys()).sort((a, b) => {
    const ia = SHARE_PRODUCT_ORDER.indexOf(a);
    const ib = SHARE_PRODUCT_ORDER.indexOf(b);
    if (ia !== -1 && ib !== -1) return ia - ib;
    if (ia !== -1) return -1;
    if (ib !== -1) return 1;
    return a.localeCompare(b);
  });

  const stripInternal = ({
    product: _product,
    isPreloadDay: _isPreloadDay,
    lteNumber: _lteNumber,
    ...rest
  }: InternalShareRow): DailyShareSheetRow => rest;

  const compareShareRowsByLte = (a: InternalShareRow, b: InternalShareRow): number => {
    const pa = parseLteParts(a.lteNumber);
    const pb = parseLteParts(b.lteNumber);
    if (pa.baseNum !== null && pb.baseNum !== null && pa.baseNum !== pb.baseNum) {
      return pa.baseNum - pb.baseNum;
    }
    if (pa.baseKey && pb.baseKey && pa.baseKey !== pb.baseKey) {
      return pa.baseKey.localeCompare(pb.baseKey);
    }
    const sa = pa.suffix ?? 0;
    const sb = pb.suffix ?? 0;
    if (sa !== sb) return sa - sb;
    return a.summary.localeCompare(b.summary);
  };

  const groups: DailyShareSheetGroup[] = orderedProducts.map((product) => {
    const rawRows = (groupMap.get(product) ?? []).sort((a, b) => {
      if (a.plate !== b.plate) return a.plate.localeCompare(b.plate);
      if (Number(a.isPreloadDay) !== Number(b.isPreloadDay)) {
        return Number(a.isPreloadDay) - Number(b.isPreloadDay);
      }
      return compareShareRowsByLte(a, b);
    });

    const mergedRows: DailyShareSheetRow[] = [];
    const byPlate = new Map<string, InternalShareRow[]>();
    for (const row of rawRows) {
      if (!row.plate || row.plate === 'TBA' || row.plate === '—') {
        mergedRows.push(stripInternal(row));
        continue;
      }
      const bucket = byPlate.get(row.plate);
      if (bucket) bucket.push(row);
      else byPlate.set(row.plate, [row]);
    }

    for (const [plate, bucket] of byPlate.entries()) {
      if (bucket.length === 1) {
        mergedRows.push(stripInternal(bucket[0]));
        continue;
      }
      const mainRows = bucket.filter((r) => !r.isPreloadDay);
      const preloadRows = bucket.filter((r) => r.isPreloadDay);
      const allCancelled = bucket.every((r) => r.isCancelled);

      const extractUniquePreloadLabels = (rows: InternalShareRow[]): string[] => {
        const labels: string[] = [];
        for (const r of rows) {
          const cleanLabel = r.summary.replace(/,\s*cancelled$/i, '').trim() || 'preload';
          if (!labels.includes(cleanLabel)) {
            labels.push(cleanLabel);
          }
        }
        return labels;
      };

      const hasStandaloneLabel = (text: string, label: string): boolean => {
        const escaped = label.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        return new RegExp(`(?:^|,)\\s*${escaped}\\s*(?:$|,)`, 'i').test(text);
      };

      let summary: string;
      if (mainRows.length === 0) {
        const activeLabels = extractUniquePreloadLabels(preloadRows.filter((r) => !r.isCancelled));
        const allLabels =
          activeLabels.length > 0 ? activeLabels : extractUniquePreloadLabels(preloadRows);
        const joined = allLabels.join(', ') || 'preload';
        summary = allCancelled ? `${joined}, cancelled` : joined;
      } else {
        const mainSummaryParts = mainRows.map((r) =>
          !allCancelled && r.isCancelled ? `~${r.summary}~` : r.summary
        );
        summary = mainSummaryParts.join('; ');
        const activePreloadRows = preloadRows.filter((r) => !r.isCancelled);
        const cancelledPreloadRows = preloadRows.filter((r) => r.isCancelled);
        if (activePreloadRows.length > 0) {
          for (const label of extractUniquePreloadLabels(activePreloadRows)) {
            if (!hasStandaloneLabel(summary, label)) {
              summary = `${summary}, ${label}`;
            }
          }
        } else if (cancelledPreloadRows.length > 0) {
          const cancelledLabels = extractUniquePreloadLabels(cancelledPreloadRows);
          if (allCancelled) {
            for (const label of cancelledLabels) {
              if (!hasStandaloneLabel(summary, label)) {
                summary = `${summary}, ${label}`;
              }
            }
          } else {
            const cancelledText = cancelledLabels.map((l) => `~${l}, cancelled~`).join(' / ');
            summary = `${summary} / ${cancelledText}`;
          }
        }
      }

      const driverLabels: string[] = [];
      for (const r of bucket) {
        const isAlreadyCompound = r.driver.includes(' + ') || r.driver.includes('(relief)');
        const label = r.isRelief && !isAlreadyCompound ? `${r.driver} (relief)` : r.driver;
        if (!driverLabels.includes(label)) {
          driverLabels.push(label);
        }
      }
      const hasMixedDrivers = driverLabels.length > 1;
      const anyRelief = bucket.some((r) => r.isRelief);
      mergedRows.push({
        orderId: bucket.map((r) => r.orderId).join('__'),
        plate,
        summary,
        driver: hasMixedDrivers ? driverLabels.join(' / ') : bucket[0].driver,
        isRelief: hasMixedDrivers ? false : anyRelief,
        isPreload: bucket.some((r) => r.isPreload),
        isCancelled: allCancelled,
      });
    }

    mergedRows.sort((a, b) => {
      if (a.plate !== b.plate) return a.plate.localeCompare(b.plate);
      return a.summary.localeCompare(b.summary);
    });

    return { product, rows: mergedRows };
  });

  const activities: DailyShareSheetActivity[] = [];
  if (includeActivities) {
    for (const mov of truckMovements) {
      if (mov.outcome === 'cancelled' || mov.date !== dateIso) continue;
      const assetType = getMovementAssetType(mov);
      const { unitLabel, person, summaryPrefix = '' } = resolveAssetUnit(
        assetType,
        mov.truckId,
        mov.trailerId,
        mov.tankId
      );
      const baseLabel = formatTruckMovementCalendarLabel(mov, workshops);
      const outcomePart =
        mov.outcome && mov.outcome !== 'planned'
          ? ` (${TRUCK_MOVEMENT_OUTCOME_LABELS[mov.outcome] ?? mov.outcome})`
          : '';
      const timePart = isInspectionMovement(mov) && mov.time ? ` ${mov.time}` : '';
      activities.push({
        id: `mov_${mov.id}`,
        category: /puspakom/i.test(mov.movementType) ? 'inspection' : 'repair',
        unitLabel,
        summary: `${summaryPrefix}${baseLabel}${outcomePart}${timePart}`.trim(),
        person,
      });
    }

    for (const plan of maintenancePlans) {
      if (plan.status === 'cancelled') continue;
      if (dateIso < plan.startDate || dateIso > plan.endDate) continue;
      const assetType = getMaintenanceAssetType(plan);
      const { unitLabel, person, summaryPrefix = '' } = resolveAssetUnit(
        assetType,
        plan.truckId,
        plan.trailerId,
        plan.tankId
      );
      activities.push({
        id: `mnt_${plan.id}`,
        category: 'maintenance',
        unitLabel,
        summary: `${summaryPrefix}${formatMaintenanceCalendarLabel(plan)}`.trim(),
        person,
      });
    }

    for (const bk of trainingBookings) {
      if (bk.status === 'cancelled') continue;
      const endDate = bk.endDate && bk.endDate >= bk.startDate ? bk.endDate : bk.startDate;
      if (dateIso < bk.startDate || dateIso > endDate) continue;
      const drv = bk.driverId ? driverMap.get(bk.driverId) : undefined;
      const trk = bk.truckId
        ? truckMap.get(bk.truckId)
        : drv?.mainTruckId
        ? truckMap.get(drv.mainTruckId)
        : undefined;
      const timePart = bk.time ? ` ${bk.time}` : '';
      activities.push({
        id: `trn_${bk.id}`,
        category: 'training',
        unitLabel: trk ? compactPlateForShare(trk.plateNumber) : 'TRAINING',
        summary: `TRAINING ${bk.trainingType}${timePart}`.trim(),
        person: drv ? formatDriverShortName(drv.name).toLowerCase() : '—',
      });
    }

    activities.sort((a, b) => {
      const rankDiff = ACTIVITY_SORT_RANK[a.category] - ACTIVITY_SORT_RANK[b.category];
      if (rankDiff !== 0) return rankDiff;
      if (a.unitLabel !== b.unitLabel) return a.unitLabel.localeCompare(b.unitLabel);
      return a.summary.localeCompare(b.summary);
    });

    const mergedActivities: DailyShareSheetActivity[] = [];
    const byUnit = new Map<string, DailyShareSheetActivity[]>();
    for (const act of activities) {
      if (!act.unitLabel || act.unitLabel === '—' || act.unitLabel === 'TRAINING') {
        mergedActivities.push(act);
        continue;
      }
      const bucket = byUnit.get(act.unitLabel);
      if (bucket) bucket.push(act);
      else byUnit.set(act.unitLabel, [act]);
    }

    for (const [unitLabel, bucket] of byUnit.entries()) {
      if (bucket.length === 1) {
        mergedActivities.push(bucket[0]);
        continue;
      }
      const summaries: string[] = [];
      const people: string[] = [];
      for (const item of bucket) {
        if (item.summary && !summaries.includes(item.summary)) {
          summaries.push(item.summary);
        }
        if (item.person && item.person !== '—' && !people.includes(item.person)) {
          people.push(item.person);
        }
      }
      mergedActivities.push({
        id: bucket.map((item) => item.id).join('__'),
        category: bucket[0].category,
        unitLabel,
        summary: summaries.join(', '),
        person: people.length > 0 ? people.join(', ') : '—',
      });
    }

    mergedActivities.sort((a, b) => {
      const rankDiff = ACTIVITY_SORT_RANK[a.category] - ACTIVITY_SORT_RANK[b.category];
      if (rankDiff !== 0) return rankDiff;
      if (a.unitLabel !== b.unitLabel) return a.unitLabel.localeCompare(b.unitLabel);
      return a.summary.localeCompare(b.summary);
    });

    activities.length = 0;
    activities.push(...mergedActivities);
  }

  return {
    dateIso,
    dateHeader: formatShareSheetDateHeader(dateIso),
    groups,
    activities,
    totalRows: groups.reduce((acc, g) => acc + g.rows.length, 0),
  };
}

export function formatOrderDriversLabel(params: {
  primaryName: string;
  secondaryName?: string;
}): string {
  const p = params.primaryName.trim();
  const s = (params.secondaryName || '').trim();
  return s ? `${p} + ${s}` : p;
}

export function formatDailyShareSheetText(data: DailyShareSheetData): string {
  const lines: string[] = [data.dateHeader];
  if (data.groups.length === 0) {
    lines.push('No orders scheduled.');
  } else {
    for (const group of data.groups) {
      lines.push('');
      lines.push(`*${group.product}*`);
      for (const row of group.rows) {
        const isAlreadyCompound =
          row.driver.includes(' + ') || row.driver.includes('(relief)');
        const driverLabel =
          row.isRelief && !isAlreadyCompound
            ? `${row.driver} (relief)`
            : row.isRelief && row.driver.includes(' + ')
            ? `${row.driver.split(' + ')[0]} (relief) + ${row.driver.split(' + ').slice(1).join(' + ')}`
            : row.driver;
        const summaryLabel = row.isCancelled ? `~${row.summary}~` : row.summary;
        lines.push(`${row.plate}  ${summaryLabel}  —  ${driverLabel}`);
      }
    }
  }
  if (data.activities && data.activities.length > 0) {
    lines.push('');
    lines.push('*INSPECTION / WORKSHOP / TRAINING*');
    for (const act of data.activities) {
      lines.push(`${act.unitLabel}  ${act.summary}  —  ${act.person}`);
    }
  }
  return lines.join('\n');
}
