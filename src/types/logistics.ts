export type DriverAvailability = 'available' | 'on_route' | 'off_duty';
export type EmploymentStatus = 'ACTIVE' | 'NON ACTIVE';
export type LeaveType = 'annual_leave' | 'mc' | 'emergency_leave' | 'unpaid_leave';
export type TruckClass = 'prime_mover' | 'rigid_cargo_truck' | 'box_van';
export type TruckStatus = 'available' | 'dispatched' | 'maintenance';
export type MaintenanceStatus = 'scheduled' | 'cancelled';
export type TrailerChassisType = 'iso_20ft';
export type TankCleanStatus = 'clean' | 'requires_wash' | 'in_use';
export type OrderStatus = 'unassigned' | 'assigned' | 'completed' | 'cancelled';

export function normalizeOrderStatus(status?: string | null): OrderStatus {
  if (status === 'assigned' || status === 'in_transit') return 'assigned';
  if (status === 'completed') return 'completed';
  if (status === 'cancelled') return 'cancelled';
  return 'unassigned';
}
export type AuthorizedUserRole = 'admin' | 'dispatcher';
export type AuthorizedUserStatus = 'active' | 'revoked';
export type MovementAssetType = 'truck' | 'trailer' | 'tank';
export type TruckMovementOutcome =
  | 'planned'
  | 'in_progress'
  | 'completed'
  | 'passed'
  | 'failed'
  | 'cancelled';

export const TRUCK_MOVEMENT_OUTCOME_LABELS: Record<TruckMovementOutcome, string> = {
  planned: 'Planned',
  in_progress: 'In Progress',
  completed: 'Completed',
  passed: 'Passed',
  failed: 'Failed',
  cancelled: 'Cancelled',
};

export const TRUCK_MOVEMENT_OUTCOMES: readonly TruckMovementOutcome[] = [
  'planned',
  'in_progress',
  'passed',
  'failed',
  'completed',
  'cancelled',
] as const;

export const EXPIRY_WARNING_DAYS = {
  passport: 200,
  medical: 21,
  hazmat: 90,
  niosh: 60,
  amex: 45,
  default: 30,
} as const;

export function getPassExpiryWarningDays(passKey: string): number {
  const key = (passKey || '').trim().toUpperCase();
  if (key === 'HAZMAT') return EXPIRY_WARNING_DAYS.hazmat;
  if (key === 'NIOSH') return EXPIRY_WARNING_DAYS.niosh;
  if (key === 'AMEX') return EXPIRY_WARNING_DAYS.amex;
  return EXPIRY_WARNING_DAYS.default;
}

export function getExpiryWarningThresholdLabel(days: number): string {
  if (days === 90) return '3 months';
  if (days === 30) return '1 month';
  return `${days} days`;
}

export const WORKSPACE_ID = 'shared_fleet';
export const OWNER_ADMIN_EMAIL = 'ericpuah926@gmail.com';

export const COMPANY_EMAIL_DOMAIN = 'spckimiahab.com';

export const HOME_DEPOT_OPTIONS = ['Senai', 'Pasir Gudang'] as const;
export type HomeDepot = (typeof HOME_DEPOT_OPTIONS)[number];

export const CARGO_TYPE_OPTIONS = [
  'CSL',
  'KOH',
  'HCL',
  'HYPO',
  'H2SO4',
  'CARGO',
] as const;
export type ProductType = string;

export type ProductColorTheme =
  | 'blue'
  | 'emerald'
  | 'red'
  | 'orange'
  | 'yellow'
  | 'slate'
  | 'purple'
  | 'teal'
  | 'indigo'
  | 'rose';

export interface ProductColorStyle {
  badge: string;
  dot: string;
  label: string;
}

export const PRODUCT_COLOR_THEMES: Record<
  ProductColorTheme,
  { label: string; badge: string; dot: string }
> = {
  blue: {
    label: 'Blue',
    badge: 'bg-blue-100 text-blue-900 border-blue-300',
    dot: 'bg-blue-600',
  },
  emerald: {
    label: 'Green',
    badge: 'bg-emerald-100 text-emerald-900 border-emerald-300',
    dot: 'bg-emerald-600',
  },
  red: {
    label: 'Red',
    badge: 'bg-red-100 text-red-900 border-red-300',
    dot: 'bg-red-600',
  },
  orange: {
    label: 'Orange',
    badge: 'bg-orange-100 text-orange-900 border-orange-300',
    dot: 'bg-orange-500',
  },
  yellow: {
    label: 'Yellow',
    badge: 'bg-yellow-100 text-yellow-900 border-yellow-400',
    dot: 'bg-yellow-500',
  },
  slate: {
    label: 'Grey',
    badge: 'bg-slate-200 text-slate-800 border-slate-300',
    dot: 'bg-slate-500',
  },
  purple: {
    label: 'Purple',
    badge: 'bg-purple-100 text-purple-900 border-purple-300',
    dot: 'bg-purple-600',
  },
  teal: {
    label: 'Teal',
    badge: 'bg-teal-100 text-teal-900 border-teal-300',
    dot: 'bg-teal-600',
  },
  indigo: {
    label: 'Indigo',
    badge: 'bg-indigo-100 text-indigo-900 border-indigo-300',
    dot: 'bg-indigo-600',
  },
  rose: {
    label: 'Rose',
    badge: 'bg-rose-100 text-rose-900 border-rose-300',
    dot: 'bg-rose-600',
  },
};

export const DEFAULT_PRODUCT_COLOR_THEMES: Record<string, ProductColorTheme> = {
  CSL: 'blue',
  KOH: 'emerald',
  HCL: 'red',
  HYPO: 'orange',
  H2SO4: 'yellow',
  CARGO: 'slate',
};

export const PRODUCT_COLOR_MAP: Record<string, ProductColorStyle> = {
  CSL: { ...PRODUCT_COLOR_THEMES.blue, label: 'CSL' },
  KOH: { ...PRODUCT_COLOR_THEMES.emerald, label: 'KOH' },
  HCL: { ...PRODUCT_COLOR_THEMES.red, label: 'HCL' },
  HYPO: { ...PRODUCT_COLOR_THEMES.orange, label: 'HYPO' },
  H2SO4: { ...PRODUCT_COLOR_THEMES.yellow, label: 'H2SO4' },
  CARGO: { ...PRODUCT_COLOR_THEMES.slate, label: 'CARGO' },
};

let registeredProductsCache: ProductConfig[] = [];

export function syncRegisteredProducts(products: readonly ProductConfig[]): void {
  registeredProductsCache = [...products];
}

export function isDefaultProductCode(code: string): boolean {
  const upper = (code || '').trim().toUpperCase();
  return CARGO_TYPE_OPTIONS.some((def) => def.toUpperCase() === upper);
}

export function normalizeProductName(val: string): ProductType {
  const trimmed = (val || '').trim();
  if (!trimmed) return 'CSL';
  if (trimmed.toLowerCase() === 'caustic soda') return 'CSL';
  const upper = trimmed.toUpperCase();
  if (upper === 'CSL') return 'CSL';
  if (upper === 'KOH') return 'KOH';
  if (upper === 'HCL') return 'HCL';
  if (upper === 'HYPO') return 'HYPO';
  if (upper === 'H2SO4') return 'H2SO4';
  if (upper === 'CARGO') return 'CARGO';
  const registered = registeredProductsCache.find(
    (p) => (p.code || '').trim().toUpperCase() === upper || p.id.toUpperCase() === upper
  );
  if (registered?.code) return registered.code;
  return trimmed.slice(0, 40);
}

export function isCargoProduct(val?: string | null): boolean {
  return normalizeProductName(val || '').toUpperCase() === 'CARGO';
}

export function toProductDocId(code: string): string {
  const norm = normalizeProductName(code);
  if (isDefaultProductCode(norm)) return norm;
  const cleaned = norm
    .replace(/[^a-zA-Z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 40);
  return cleaned || `prd_${Date.now().toString(36)}`;
}

export function sortProducts(
  products: readonly string[],
  catalog?: readonly ProductConfig[]
): ProductType[] {
  const seen = new Map<string, ProductType>();
  for (const item of products) {
    const norm = normalizeProductName(item);
    const key = norm.toUpperCase();
    if (!seen.has(key)) {
      seen.set(key, norm);
    }
  }
  const ordered: ProductType[] = [];
  for (const def of CARGO_TYPE_OPTIONS) {
    const key = def.toUpperCase();
    if (seen.has(key)) {
      ordered.push(seen.get(key)!);
      seen.delete(key);
    }
  }
  const extraOrder = (catalog ?? registeredProductsCache)
    .map((p) => normalizeProductName(p.code || p.id))
    .filter((code) => !isDefaultProductCode(code));
  for (const code of extraOrder) {
    const key = code.toUpperCase();
    if (seen.has(key)) {
      ordered.push(seen.get(key)!);
      seen.delete(key);
    }
  }
  const remaining = Array.from(seen.values()).sort((a, b) => a.localeCompare(b));
  return [...ordered, ...remaining];
}

export function getProductColorStyle(
  product: string,
  catalog?: readonly ProductConfig[]
): ProductColorStyle {
  const normalized = normalizeProductName(product);
  const builtIn = PRODUCT_COLOR_MAP[normalized];
  const source = catalog ?? registeredProductsCache;
  const found = source.find(
    (p) =>
      normalizeProductName(p.code || p.id).toUpperCase() === normalized.toUpperCase()
  );
  if (found?.colorTheme && PRODUCT_COLOR_THEMES[found.colorTheme]) {
    const theme = PRODUCT_COLOR_THEMES[found.colorTheme];
    return {
      badge: theme.badge,
      dot: theme.dot,
      label: builtIn?.label ?? normalized.toUpperCase(),
    };
  }
  if (builtIn) return builtIn;
  const fallback = PRODUCT_COLOR_THEMES.teal;
  return {
    badge: fallback.badge,
    dot: fallback.dot,
    label: normalized.toUpperCase(),
  };
}

export function areTankProductsCompatible(tankProduct: string, orderProduct: string): boolean {
  const a = normalizeProductName(tankProduct).toUpperCase();
  const b = normalizeProductName(orderProduct).toUpperCase();
  if (a === b) return true;
  return (a === 'CSL' && b === 'KOH') || (a === 'KOH' && b === 'CSL');
}

export interface ProductConfig {
  id: ProductType;
  ownerId: string;
  workspaceId?: string;
  code: ProductType;
  name: string;
  formula: string;
  specificGravity: number;
  hazardClass: string;
  handlingNotes: string;
  colorTheme?: ProductColorTheme;
  hidden?: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export const DEFAULT_PRODUCT_SPECS: ReadonlyArray<Omit<ProductConfig, 'ownerId' | 'workspaceId'>> = [
  {
    id: 'CSL',
    code: 'CSL',
    name: 'Caustic Soda Liquid (50%)',
    formula: 'NaOH',
    specificGravity: 1.53,
    hazardClass: 'Class 8 · Corrosive',
    handlingNotes: 'Stainless or rubber-lined ISO tank; maintain temperature above 15°C to avoid crystallization. Tanks shared cleanly with KOH.',
    colorTheme: 'blue',
  },
  {
    id: 'KOH',
    code: 'KOH',
    name: 'Potassium Hydroxide Liquid (45-50%)',
    formula: 'KOH',
    specificGravity: 1.52,
    hazardClass: 'Class 8 · Corrosive',
    handlingNotes: 'Alkali tank (interchangeable with CSL ISO tanks); full PPE and chemical splash visor mandatory during offloading.',
    colorTheme: 'emerald',
  },
  {
    id: 'HCL',
    code: 'HCL',
    name: 'Hydrochloric Acid (33%)',
    formula: 'HCl',
    specificGravity: 1.18,
    hazardClass: 'Class 8 · Acidic Corrosive',
    handlingNotes: 'FRP or rubber-lined tank only; verify fume scrubber valve before loading.',
    colorTheme: 'red',
  },
  {
    id: 'HYPO',
    code: 'HYPO',
    name: 'Sodium Hypochlorite (10-12%)',
    formula: 'NaOCl',
    specificGravity: 1.21,
    hazardClass: 'Class 8 · Oxidizing Corrosive',
    handlingNotes: 'Keep vented cap clear; avoid direct heat and incompatible acid traces.',
    colorTheme: 'orange',
  },
  {
    id: 'H2SO4',
    code: 'H2SO4',
    name: 'Sulphuric Acid (98%)',
    formula: 'H₂SO₄',
    specificGravity: 1.84,
    hazardClass: 'Class 8 · Heavy Acid',
    handlingNotes: 'High-density acid (SG 1.84); verify payload weight limits against tank liter capacity.',
    colorTheme: 'yellow',
  },
  {
    id: 'CARGO',
    code: 'CARGO',
    name: 'General & Drummed CARGO',
    formula: 'Non-Bulk / Pallet',
    specificGravity: 1.0,
    hazardClass: 'General / Non-Tank',
    handlingNotes: 'Flatbed / CARGO load described by item count, pallets, or IBC totes instead of liquid tonnage.',
    colorTheme: 'slate',
  },
] as const;

export function createDefaultProductConfigs(
  ownerId: string = 'local-dispatcher',
  workspaceId: string = WORKSPACE_ID
): ProductConfig[] {
  return DEFAULT_PRODUCT_SPECS.map((spec) => ({
    ...spec,
    ownerId,
    workspaceId,
  }));
}

export function getProductSpecificGravity(
  products: readonly ProductConfig[] | undefined,
  productCode: string
): number {
  const code = normalizeProductName(productCode);
  const found = (products ?? registeredProductsCache).find(
    (p) => normalizeProductName(p.code || p.id).toUpperCase() === code.toUpperCase()
  );
  if (found && Number.isFinite(found.specificGravity) && found.specificGravity > 0) {
    return found.specificGravity;
  }
  const def = DEFAULT_PRODUCT_SPECS.find((p) => p.code === code);
  return def?.specificGravity ?? 1.0;
}

export function tonsToLiters(volumeTons: number, specificGravity: number): number {
  const sg = Number.isFinite(specificGravity) && specificGravity > 0 ? specificGravity : 1.0;
  const tons = Number.isFinite(volumeTons) && volumeTons > 0 ? volumeTons : 0;
  return Math.round((tons * 1000) / sg);
}

export function litersToTons(liters: number, specificGravity: number): number {
  const sg = Number.isFinite(specificGravity) && specificGravity > 0 ? specificGravity : 1.0;
  const volL = Number.isFinite(liters) && liters > 0 ? liters : 0;
  return Math.round(((volL * sg) / 1000) * 100) / 100;
}

export interface CustomerSicSpec {
  key: string;
  label: string;
  dateType: 'exp' | 'attd';
}

export interface SicTrainingDefinition {
  id: string;
  ownerId: string;
  workspaceId?: string;
  key: string;
  label: string;
  dateType: 'exp' | 'attd';
  notes: string;
  hidden?: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export const CUSTOMER_SIC_CATALOG: readonly CustomerSicSpec[] = [
  { key: 'CHEVRON', label: 'CHEVRON', dateType: 'exp' },
  { key: 'SERAYA', label: 'SERAYA', dateType: 'exp' },
  { key: 'INFINEUM', label: 'INFINEUM', dateType: 'exp' },
  { key: 'SMAG', label: 'SMAG', dateType: 'exp' },
  { key: 'BUKOM', label: 'BUKOM', dateType: 'exp' },
  { key: 'GFS', label: 'GFS', dateType: 'exp' },
  { key: 'EVONIK', label: 'EVONIK', dateType: 'exp' },
  { key: 'SENOKO', label: 'SENOKO', dateType: 'exp' },
  { key: 'SRC', label: 'SRC', dateType: 'exp' },
  { key: 'SEMBCORP_JI', label: 'SEMBCORP JI', dateType: 'exp' },
  { key: 'FUJIOIL', label: 'FUJIOIL', dateType: 'exp' },
  { key: 'BEWGI', label: 'BEWGI', dateType: 'exp' },
  { key: 'ECO', label: 'ECO', dateType: 'exp' },
  { key: 'BEECHAM', label: 'BEECHAM', dateType: 'attd' },
  { key: 'TPU', label: 'TPU', dateType: 'attd' },
  { key: 'EXXON', label: 'EXXON', dateType: 'attd' },
  { key: 'PCS_RHS', label: 'PCS/RHS', dateType: 'attd' },
  { key: 'MICRON', label: 'MICRON', dateType: 'attd' },
  { key: 'UMC', label: 'UMC', dateType: 'exp' },
] as const;

let registeredSicCatalogCache: CustomerSicSpec[] = [...CUSTOMER_SIC_CATALOG];

export function normalizeSicKey(raw: string): string {
  return (raw || '')
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 40);
}

export function toSicDocId(key: string): string {
  const norm = normalizeSicKey(key);
  return norm || `SIC_${Date.now().toString(36).toUpperCase()}`;
}

export function getEffectiveSicCatalog(
  customItems?: readonly (CustomerSicSpec | SicTrainingDefinition)[]
): CustomerSicSpec[] {
  const base = customItems ?? registeredSicCatalogCache;
  if (!customItems) {
    return [...base];
  }
  const byKey = new Map<string, CustomerSicSpec>();
  for (const def of CUSTOMER_SIC_CATALOG) {
    byKey.set(def.key, { ...def });
  }
  for (const item of customItems) {
    const key = normalizeSicKey(item.key);
    if (!key) continue;
    if ('hidden' in item && item.hidden === true) {
      byKey.delete(key);
      continue;
    }
    byKey.set(key, {
      key,
      label: (item.label || key).trim().slice(0, 60) || key,
      dateType: item.dateType === 'attd' ? 'attd' : 'exp',
    });
  }
  return Array.from(byKey.values());
}

export function syncRegisteredSicCatalog(
  customItems: readonly (CustomerSicSpec | SicTrainingDefinition)[]
): void {
  registeredSicCatalogCache = getEffectiveSicCatalog(customItems);
}

export interface DriverPassSpec {
  key: string;
  label: string;
}

export const DRIVER_PASS_CATALOG: readonly DriverPassSpec[] = [
  { key: 'HAZMAT', label: 'HAZMAT' },
  { key: 'SOC', label: 'SOC' },
  { key: 'DEFENSIVE_DRIVING', label: 'Defensive Driving' },
  { key: 'CCM_PRODUCT', label: 'CCM Product' },
  { key: 'CCM_ENTRY_PASS', label: 'CCM Entry Pass' },
  { key: 'NIOSH', label: 'NIOSH' },
  { key: 'AMEX', label: 'AMEX' },
  { key: 'JOHOR_PORT_PASS', label: 'Johor Port Pass' },
] as const;

export interface JurongIslandPass {
  passNo: string;
  sponsoredBy: string;
  issuedOn: string;
  expiryDate: string;
}

export type AreaCountry = 'Malaysia' | 'Singapore';

export const MALAYSIA_STATE_OPTIONS = [
  'Johor',
  'Selangor',
  'Kuala Lumpur',
  'Putrajaya',
  'Melaka',
  'Negeri Sembilan',
  'Perak',
  'Penang',
  'Kedah',
  'Perlis',
  'Pahang',
  'Terengganu',
  'Kelantan',
  'Sabah',
  'Sarawak',
  'Labuan',
] as const;

export interface DeliveryArea {
  id: string;
  ownerId: string;
  workspaceId?: string;
  name: string;
  country: AreaCountry;
  state: string;
  notes?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface SiteAreaOption {
  value: string;
  label: string;
  region: string;
  country: AreaCountry;
  state: string;
  isCustom?: boolean;
  customId?: string;
  notes?: string;
}

export const SITE_AREA_OPTIONS: readonly SiteAreaOption[] = [
  { value: 'Pasir Gudang', label: 'Pasir Gudang (Johor)', region: 'Johor', country: 'Malaysia', state: 'Johor' },
  { value: 'Senai', label: 'Senai (Johor)', region: 'Johor', country: 'Malaysia', state: 'Johor' },
  { value: 'Pengerang', label: 'Pengerang (Johor)', region: 'Johor', country: 'Malaysia', state: 'Johor' },
  { value: 'Banting', label: 'Banting (Selangor)', region: 'Central MY', country: 'Malaysia', state: 'Selangor' },
  { value: 'Klang', label: 'Klang (Selangor)', region: 'Central MY', country: 'Malaysia', state: 'Selangor' },
  { value: 'Rawang', label: 'Rawang (Selangor)', region: 'Central MY', country: 'Malaysia', state: 'Selangor' },
  { value: 'Changi', label: 'Changi (Singapore)', region: 'Singapore', country: 'Singapore', state: 'Singapore' },
  { value: 'Jurong Island', label: 'Jurong Island (Singapore)', region: 'Singapore', country: 'Singapore', state: 'Singapore' },
  { value: 'Kranji', label: 'Kranji (Singapore)', region: 'Singapore', country: 'Singapore', state: 'Singapore' },
  { value: 'Pasir Ris', label: 'Pasir Ris (Singapore)', region: 'Singapore', country: 'Singapore', state: 'Singapore' },
  { value: 'Pulau Bukom', label: 'Pulau Bukom (Singapore)', region: 'Singapore', country: 'Singapore', state: 'Singapore' },
  { value: 'Tampines', label: 'Tampines (Singapore)', region: 'Singapore', country: 'Singapore', state: 'Singapore' },
  { value: 'Tuas', label: 'Tuas (Singapore)', region: 'Singapore', country: 'Singapore', state: 'Singapore' },
  { value: 'Woodlands', label: 'Woodlands (Singapore)', region: 'Singapore', country: 'Singapore', state: 'Singapore' },
  { value: 'Singapore (Other)', label: 'Singapore (Other Area)', region: 'Singapore', country: 'Singapore', state: 'Singapore' },
];

const MALAYSIA_STATE_RANK = new Map<string, number>(
  MALAYSIA_STATE_OPTIONS.map((state, idx) => [state.toLowerCase(), idx])
);

export function getAreaStateRank(country: AreaCountry, state: string): number {
  if (country === 'Singapore') return 1000;
  const rank = MALAYSIA_STATE_RANK.get(state.trim().toLowerCase());
  return rank !== undefined ? rank : 500;
}

export function toDefaultAreaDocId(areaName: string): string {
  const slug = areaName
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 40);
  return `area_def_${slug || 'area'}`;
}

export function createDefaultDeliveryAreas(
  ownerId: string,
  workspaceId: string = WORKSPACE_ID
): DeliveryArea[] {
  return SITE_AREA_OPTIONS.map((opt) => ({
    id: toDefaultAreaDocId(opt.value),
    ownerId,
    workspaceId,
    name: opt.value,
    country: opt.country,
    state: opt.country === 'Singapore' ? 'Singapore' : opt.state,
    notes: '',
  }));
}

export function getMergedAreaOptions(
  customAreas: readonly DeliveryArea[] = [],
  includeBuiltIns: boolean = true
): SiteAreaOption[] {
  const byKey = new Map<string, SiteAreaOption>();
  if (includeBuiltIns) {
    for (const base of SITE_AREA_OPTIONS) {
      byKey.set(base.value.toLowerCase(), base);
    }
  }
  for (const area of customAreas) {
    const cleanName = (area.name || '').trim();
    if (!cleanName) continue;
    const country: AreaCountry = area.country === 'Singapore' ? 'Singapore' : 'Malaysia';
    const state =
      country === 'Singapore' ? 'Singapore' : (area.state || 'Other Malaysia').trim();
    const key = cleanName.toLowerCase();
    byKey.set(key, {
      value: cleanName,
      label: country === 'Singapore' ? `${cleanName} (Singapore)` : `${cleanName} (${state})`,
      region: country === 'Singapore' ? 'Singapore' : state,
      country,
      state,
      isCustom: true,
      customId: area.id,
      notes: area.notes ?? '',
    });
  }
  return Array.from(byKey.values()).sort((a, b) => {
    if (a.country !== b.country) return a.country === 'Malaysia' ? -1 : 1;
    const rA = getAreaStateRank(a.country, a.state);
    const rB = getAreaStateRank(b.country, b.state);
    if (rA !== rB) return rA - rB;
    const stateCmp = a.state.localeCompare(b.state, undefined, { sensitivity: 'base' });
    if (stateCmp !== 0) return stateCmp;
    return a.value.localeCompare(b.value, undefined, { sensitivity: 'base' });
  });
}

export interface AreaOptionGroup {
  key: string;
  label: string;
  country: AreaCountry;
  state: string;
  options: SiteAreaOption[];
}

export function buildAreaOptionGroups(
  customAreas: readonly DeliveryArea[] = [],
  includeBuiltIns: boolean = true
): AreaOptionGroup[] {
  const merged = getMergedAreaOptions(customAreas, includeBuiltIns);
  const groupMap = new Map<string, AreaOptionGroup>();
  for (const opt of merged) {
    const key = `${opt.country}::${opt.state.toLowerCase()}`;
    const existing = groupMap.get(key);
    if (existing) {
      existing.options.push(opt);
    } else {
      groupMap.set(key, {
        key,
        label: opt.country === 'Singapore' ? 'Singapore' : `${opt.state} (Malaysia)`,
        country: opt.country,
        state: opt.state,
        options: [opt],
      });
    }
  }
  return Array.from(groupMap.values());
}

export function resolveSiteAreaMeta(
  zoneName: string,
  customAreas: readonly DeliveryArea[] = []
): { country: AreaCountry | 'Other'; state: string; areaName: string } {
  const clean = (zoneName || '').trim();
  const norm = clean.toLowerCase();
  if (!norm) return { country: 'Other', state: 'Other', areaName: 'Unspecified' };

  const merged = getMergedAreaOptions(customAreas);
  const exact = merged.find((o) => o.value.toLowerCase() === norm);
  if (exact) {
    return { country: exact.country, state: exact.state, areaName: exact.value };
  }

  if (/(pasir gudang|senai|johor|pengerang|prpc|tmk-pgw|pgw|skudai|gelang patah|kulai|batu pahat|muar|kluang|kotatinggi|kota tinggi)/i.test(norm)) {
    return { country: 'Malaysia', state: 'Johor', areaName: clean };
  }
  if (/(banting|klang|rawang|shah alam|petaling|puchong|kajang|sepang|tmkcb|tmkb|selangor|port klang|kapar|subang|sungai buloh|seri kembangan)/i.test(norm)) {
    return { country: 'Malaysia', state: 'Selangor', areaName: clean };
  }
  if (/(kuala lumpur|\bkl\b|kepong|cheras|bangsar|sentul)/i.test(norm)) {
    return { country: 'Malaysia', state: 'Kuala Lumpur', areaName: clean };
  }
  if (/(melaka|malacca|ayer keroh|alor gajah)/i.test(norm)) {
    return { country: 'Malaysia', state: 'Melaka', areaName: clean };
  }
  if (/(seremban|nilai|port dickson|negeri sembilan|senawang)/i.test(norm)) {
    return { country: 'Malaysia', state: 'Negeri Sembilan', areaName: clean };
  }
  if (/(penang|butterworth|prai|perai|bayan lepas|seberang perai|kulim|bukit mertajam)/i.test(norm)) {
    return { country: 'Malaysia', state: 'Penang', areaName: clean };
  }
  if (/(ipoh|perak|taiping|lumut|manjung)/i.test(norm)) {
    return { country: 'Malaysia', state: 'Perak', areaName: clean };
  }
  if (/(kuantan|pahang|gebeng|bentong|temerloh)/i.test(norm)) {
    return { country: 'Malaysia', state: 'Pahang', areaName: clean };
  }
  if (/(kemaman|terengganu|kerteh|kuala terengganu|paka)/i.test(norm)) {
    return { country: 'Malaysia', state: 'Terengganu', areaName: clean };
  }
  if (/(singapore|tuas|jurong|cife|woodlands|kranji|changi|bewgi|pasir ris|tampines|vsmc|sembcorp|bukom|yishun|senoko|pioneer|benoi|gul|pandan|loyang|sungei kadut|defu|ubi)/i.test(norm)) {
    return { country: 'Singapore', state: 'Singapore', areaName: clean };
  }
  return { country: 'Other', state: 'Other', areaName: clean };
}

export interface GroupedSitesByArea {
  key: string;
  label: string;
  country: AreaCountry | 'Other';
  state: string;
  areaName: string;
  sites: CustomerSite[];
}

export function groupSitesByArea(
  sites: readonly CustomerSite[],
  customAreas: readonly DeliveryArea[] = []
): GroupedSitesByArea[] {
  const map = new Map<string, GroupedSitesByArea>();
  for (const site of sites) {
    const meta = resolveSiteAreaMeta(site.zone, customAreas);
    const key = `${meta.country}::${meta.state.toLowerCase()}::${meta.areaName.toLowerCase()}`;
    const existing = map.get(key);
    if (existing) {
      existing.sites.push(site);
    } else {
      const label =
        meta.country === 'Malaysia'
          ? `${meta.state} — ${meta.areaName}`
          : meta.country === 'Singapore'
          ? `Singapore — ${meta.areaName}`
          : meta.areaName;
      map.set(key, {
        key,
        label,
        country: meta.country,
        state: meta.state,
        areaName: meta.areaName,
        sites: [site],
      });
    }
  }

  const countryRank = (c: AreaCountry | 'Other') =>
    c === 'Malaysia' ? 0 : c === 'Singapore' ? 1 : 2;

  return Array.from(map.values())
    .map((group) => ({
      ...group,
      sites: [...group.sites].sort((a, b) =>
        a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' })
      ),
    }))
    .sort((a, b) => {
      const cCmp = countryRank(a.country) - countryRank(b.country);
      if (cCmp !== 0) return cCmp;
      if (a.country === 'Malaysia' && b.country === 'Malaysia') {
        const rA = getAreaStateRank('Malaysia', a.state);
        const rB = getAreaStateRank('Malaysia', b.state);
        if (rA !== rB) return rA - rB;
        const sCmp = a.state.localeCompare(b.state, undefined, { sensitivity: 'base' });
        if (sCmp !== 0) return sCmp;
      }
      return a.areaName.localeCompare(b.areaName, undefined, { sensitivity: 'base' });
    });
}

export interface GroupedCollectionPointsByArea {
  key: string;
  label: string;
  country: AreaCountry | 'Other';
  state: string;
  areaName: string;
  collectionPoints: CollectionPoint[];
}

export function groupCollectionPointsByArea(
  collectionPoints: readonly CollectionPoint[],
  customAreas: readonly DeliveryArea[] = []
): GroupedCollectionPointsByArea[] {
  const map = new Map<string, GroupedCollectionPointsByArea>();
  for (const cp of collectionPoints) {
    const zoneMeta = resolveSiteAreaMeta(cp.zone, customAreas);
    const meta =
      zoneMeta.country === 'Other' && cp.name
        ? (() => {
            const nameMeta = resolveSiteAreaMeta(cp.name, customAreas);
            return nameMeta.country !== 'Other' ? nameMeta : zoneMeta;
          })()
        : zoneMeta;
    const key = `${meta.country}::${meta.state.toLowerCase()}::${meta.areaName.toLowerCase()}`;
    const existing = map.get(key);
    if (existing) {
      existing.collectionPoints.push(cp);
    } else {
      const label =
        meta.country === 'Malaysia'
          ? `${meta.state} — ${meta.areaName}`
          : meta.country === 'Singapore'
          ? `Singapore — ${meta.areaName}`
          : meta.areaName;
      map.set(key, {
        key,
        label,
        country: meta.country,
        state: meta.state,
        areaName: meta.areaName,
        collectionPoints: [cp],
      });
    }
  }

  const countryRank = (c: AreaCountry | 'Other') =>
    c === 'Malaysia' ? 0 : c === 'Singapore' ? 1 : 2;

  return Array.from(map.values())
    .map((group) => ({
      ...group,
      collectionPoints: [...group.collectionPoints].sort((a, b) =>
        a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' })
      ),
    }))
    .sort((a, b) => {
      const cCmp = countryRank(a.country) - countryRank(b.country);
      if (cCmp !== 0) return cCmp;
      if (a.country === 'Malaysia' && b.country === 'Malaysia') {
        const rA = getAreaStateRank('Malaysia', a.state);
        const rB = getAreaStateRank('Malaysia', b.state);
        if (rA !== rB) return rA - rB;
        const sCmp = a.state.localeCompare(b.state, undefined, { sensitivity: 'base' });
        if (sCmp !== 0) return sCmp;
      }
      return a.areaName.localeCompare(b.areaName, undefined, { sensitivity: 'base' });
    });
}

export const PICKUP_PRESETS = [
  'CCM / PGW',
  'Pasir Gudang',
  'Pasir Gudang Terminal',
  'Senai',
  'Senai Depot',
  'CIFE Jurong Island Terminal',
] as const;

export function pickDefaultPickupLocation(
  options: readonly Pick<CollectionPoint, 'name'>[],
  cargoType?: string
): string {
  const candidates = options
    .map((o) => (o.name || '').trim())
    .filter((name) => name.length > 0);
  const normalizedProduct = normalizeProductName(cargoType || '').toUpperCase();
  const isKoh = normalizedProduct === 'KOH';
  const isH2so4 = normalizedProduct === 'H2SO4';

  if (isKoh) {
    if (candidates.length === 0) return 'NPBT';
    const exactNpbt = candidates.find((name) => name.toUpperCase() === 'NPBT');
    if (exactNpbt) return exactNpbt;
    const wordNpbt = candidates
      .filter((name) => /\bNPBT\b/i.test(name))
      .sort((a, b) => a.length - b.length)[0];
    if (wordNpbt) return wordNpbt;
  }

  if (isH2so4) {
    if (candidates.length === 0) return 'CAL';
    const exactCal = candidates.find((name) => name.toUpperCase() === 'CAL');
    if (exactCal) return exactCal;
    const wordCal = candidates
      .filter((name) => /\bCAL\b/i.test(name))
      .sort((a, b) => a.length - b.length)[0];
    if (wordCal) return wordCal;
  }

  if (candidates.length === 0) return PICKUP_PRESETS[0];

  const exactPgw = candidates.find((name) => name.toUpperCase() === 'PGW');
  if (exactPgw) return exactPgw;

  const tmkPgw = candidates.find((name) => {
    const u = name.toUpperCase();
    return u === 'TMK-PGW' || u === 'TMK PGW' || u === 'CCM / PGW' || u === 'CCM/PGW';
  });
  if (tmkPgw) return tmkPgw;

  const wordPgw = candidates
    .filter((name) => /\bPGW\b/i.test(name))
    .sort((a, b) => a.length - b.length)[0];
  if (wordPgw) return wordPgw;

  const pasirGudang = candidates
    .filter((name) => name.toLowerCase().includes('pasir gudang'))
    .sort((a, b) => a.length - b.length)[0];
  if (pasirGudang) return pasirGudang;

  return candidates[0];
}

export function pickDefaultCustomerId(
  customers: readonly Pick<Customer, 'id' | 'name'>[],
  cargoType?: string
): string {
  if (customers.length === 0) return '';
  const isKoh = normalizeProductName(cargoType || '').toUpperCase() === 'KOH';
  if (isKoh) {
    const exactTmk = customers.find((c) => (c.name || '').trim().toUpperCase() === 'TMK');
    if (exactTmk) return exactTmk.id;
    const wordTmk = customers
      .filter((c) => /\bTMK\b/i.test((c.name || '').trim()))
      .sort((a, b) => (a.name || '').trim().length - (b.name || '').trim().length)[0];
    if (wordTmk) return wordTmk.id;
  }
  return customers[0].id;
}

export function getKohOrderDefaults(params: {
  cargoType?: string;
  customerName?: string;
  siteNames?: readonly (string | undefined)[];
}): { volumeTons: number; notes: string } | null {
  if (normalizeProductName(params.cargoType || '').toUpperCase() !== 'KOH') {
    return null;
  }
  const haystack = [params.customerName || '', ...(params.siteNames || [])]
    .join(' ')
    .toLowerCase();
  if (/monsanto/.test(haystack)) {
    return { volumeTons: 20, notes: 'k1' };
  }
  if (/evonik/.test(haystack)) {
    return { volumeTons: 25, notes: 'k8' };
  }
  return null;
}

export function getCustomerSicSpec(
  key: string,
  catalog?: readonly CustomerSicSpec[]
): CustomerSicSpec | undefined {
  const source = catalog ?? registeredSicCatalogCache;
  return source.find((item) => item.key === key) ?? CUSTOMER_SIC_CATALOG.find((item) => item.key === key);
}

export function getDriverPassSpec(key: string): DriverPassSpec | undefined {
  return DRIVER_PASS_CATALOG.find((item) => item.key === key);
}

export const LEAVE_TYPE_LABELS: Record<LeaveType, string> = {
  annual_leave: 'Annual Leave',
  mc: 'MC (Medical Leave)',
  emergency_leave: 'Emergency Leave',
  unpaid_leave: 'Unpaid Leave',
};

export const DEFAULT_ANNUAL_LEAVE_DAYS = 14;
export const DEFAULT_MC_DAYS = 14;

export interface DriverSicRecord {
  id: string;
  ownerId: string;
  workspaceId?: string;
  driverId: string;
  trainings: Record<string, string>;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface DriverLicenseRecord {
  id: string;
  ownerId: string;
  workspaceId?: string;
  driverId: string;
  cdlNo: string;
  cdlClass: string;
  cdlExpiry: string;
  gdlNo: string;
  gdlExpiry: string;
  medicalCheckupExpiry: string;
  driverPasses: Record<string, string>;
  jurongIslandPass: JurongIslandPass;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface Driver {
  id: string;
  ownerId: string;
  workspaceId?: string;
  staffNo: string;
  name: string;
  dateJoined: string;
  dateResigned: string;
  employmentStatus: EmploymentStatus;
  newNric: string;
  dateOfBirth: string;
  bloodGroup: string;
  nationality: string;
  passportNo: string;
  passportExpiry: string;
  email: string;
  workPhone: string;
  personalPhone: string;
  emergencyPhone: string;
  phone: string;
  homeDepot: HomeDepot;
  mainTruckId: string;
  allowedProducts: ProductType[];
  annualLeaveEntitlement: number;
  extraAnnualLeave: number;
  mcEntitlement: number;
  extraMcLeave: number;
  hazmatCertified: boolean;
  availability: DriverAvailability;
  experienceYears: number;
  createdAt?: unknown;
  updatedAt?: unknown;
}

/**
 * In-memory joined view combining `drivers`, `driverSicRecords`, and `driverLicenseRecords`
 * by foreign key `driverId`. Never persisted back into `drivers` directly.
 */
export interface DriverRecordView extends Driver {
  cdlNo?: string;
  cdlClass?: string;
  cdlExpiry?: string;
  gdlNo?: string;
  gdlExpiry?: string;
  medicalCheckupExpiry?: string;
  customerTrainings: Record<string, string>;
  driverPasses: Record<string, string>;
  jurongIslandPass: JurongIslandPass;
}

export const EMPTY_JURONG_ISLAND_PASS: JurongIslandPass = {
  passNo: '',
  sponsoredBy: '',
  issuedOn: '',
  expiryDate: '',
};

export function hydrateDriverRecords(
  drivers: Driver[],
  sicRecords: DriverSicRecord[],
  licenseRecords: DriverLicenseRecord[]
): DriverRecordView[] {
  const sicByDriver = new Map(sicRecords.map((r) => [r.driverId, r]));
  const licByDriver = new Map(licenseRecords.map((r) => [r.driverId, r]));
  return drivers.map((d) => {
    const sic = sicByDriver.get(d.id);
    const lic = licByDriver.get(d.id);
    return {
      ...d,
      cdlNo: lic?.cdlNo ?? '',
      cdlClass: lic?.cdlClass ?? '',
      cdlExpiry: lic?.cdlExpiry ?? '',
      gdlNo: lic?.gdlNo ?? '',
      gdlExpiry: lic?.gdlExpiry ?? '',
      medicalCheckupExpiry: lic?.medicalCheckupExpiry ?? '',
      customerTrainings: sic?.trainings ?? {},
      driverPasses: lic?.driverPasses ?? {},
      jurongIslandPass: lic?.jurongIslandPass ?? EMPTY_JURONG_ISLAND_PASS,
    };
  });
}

export function getDriverPrimaryPhone(
  driver: Pick<Driver, 'workPhone' | 'personalPhone' | 'phone'>
): { number: string; source: 'Work' | 'Personal' | 'Phone' | null } {
  const work = (driver.workPhone || '').trim();
  if (work && work !== '-') {
    return { number: work, source: 'Work' };
  }
  const personal = (driver.personalPhone || '').trim();
  if (personal && personal !== '-') {
    return { number: personal, source: 'Personal' };
  }
  const fallback = (driver.phone || '').trim();
  if (fallback && fallback !== '-') {
    return { number: fallback, source: 'Phone' };
  }
  return { number: '', source: null };
}

export function calculateAgeFromDob(dobIso?: string, referenceIso?: string): number | null {
  if (!dobIso || !/^\d{4}-\d{2}-\d{2}$/.test(dobIso)) return null;
  const [by, bm, bd] = dobIso.split('-').map(Number);
  const ref =
    referenceIso && /^\d{4}-\d{2}-\d{2}$/.test(referenceIso)
      ? referenceIso.split('-').map(Number)
      : (() => {
          const now = new Date();
          return [now.getFullYear(), now.getMonth() + 1, now.getDate()];
        })();
  let age = ref[0] - by;
  if (ref[1] < bm || (ref[1] === bm && ref[2] < bd)) {
    age -= 1;
  }
  return age >= 0 && age <= 120 ? age : null;
}

export function computeExperienceYears(
  dateJoined?: string,
  dateResigned?: string,
  referenceIso?: string
): number {
  if (!dateJoined || !/^\d{4}-\d{2}-\d{2}$/.test(dateJoined)) return 0;
  const endStr =
    dateResigned && /^\d{4}-\d{2}-\d{2}$/.test(dateResigned)
      ? dateResigned
      : referenceIso && /^\d{4}-\d{2}-\d{2}$/.test(referenceIso)
      ? referenceIso
      : (() => {
          const now = new Date();
          return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(
            now.getDate()
          ).padStart(2, '0')}`;
        })();
  const [sy, sm, sd] = dateJoined.split('-').map(Number);
  const [ey, em, ed] = endStr.split('-').map(Number);
  let years = ey - sy;
  if (em < sm || (em === sm && ed < sd)) {
    years -= 1;
  }
  return Math.max(0, Math.min(70, years));
}

export interface DriverLeave {
  id: string;
  ownerId: string;
  workspaceId?: string;
  driverId: string;
  leaveType: LeaveType;
  startDate: string;
  endDate: string;
  notes: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface Truck {
  id: string;
  ownerId: string;
  workspaceId?: string;
  unitCode?: string;
  plateNumber: string;
  model: string;
  truckClass: TruckClass;
  mainProduct: ProductType;
  status: TruckStatus;
  homeDepot: HomeDepot;
  expiryDates?: VehicleExpiryDates;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export type TrainingBookingStatus = 'scheduled' | 'completed' | 'cancelled';

export interface DriverTrainingBooking {
  id: string;
  ownerId: string;
  workspaceId?: string;
  driverId: string;
  truckId?: string;
  trainingType: string;
  startDate: string;
  endDate: string;
  time: string;
  location: string;
  status: TrainingBookingStatus;
  notes: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface MaintenancePlan {
  id: string;
  ownerId: string;
  workspaceId?: string;
  assetType?: MovementAssetType;
  truckId: string;
  trailerId?: string;
  tankId?: string;
  startDate: string;
  endDate: string;
  reason: string;
  status: MaintenanceStatus;
  notes: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface Trailer {
  id: string;
  ownerId: string;
  workspaceId?: string;
  trailerCode: string;
  chassisType: TrailerChassisType;
  mainTruckId: string;
  status: TruckStatus;
  homeDepot: HomeDepot;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface Tank {
  id: string;
  ownerId: string;
  workspaceId?: string;
  tankCode: string;
  product: ProductType;
  capacityLiters: number;
  cleanStatus: TankCleanStatus;
  inspectionExpiry: string;
  currentTrailerId: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export function getTankCapacityLiters(
  tank: Pick<Tank, 'capacityLiters' | 'product'> & { capacityTons?: number },
  products?: readonly ProductConfig[]
): number {
  if (typeof tank.capacityLiters === 'number' && Number.isFinite(tank.capacityLiters) && tank.capacityLiters > 0) {
    return Math.round(tank.capacityLiters);
  }
  const legacyTons = typeof tank.capacityTons === 'number' ? tank.capacityTons : 20;
  const sg = getProductSpecificGravity(products, tank.product);
  return Math.max(500, tonsToLiters(legacyTons, sg));
}

export interface CollectionPoint {
  id: string;
  ownerId: string;
  workspaceId?: string;
  name: string;
  zone: string;
  products?: string[];
  sicNeeded: boolean;
  sicTrainingKey: string;
  requiresHazmat: boolean;
  notes: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface Customer {
  id: string;
  ownerId: string;
  workspaceId?: string;
  name: string;
  contactPerson: string;
  phone: string;
  email: string;
  address: string;
  notes: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface CustomerSite {
  id: string;
  ownerId: string;
  workspaceId?: string;
  name: string;
  customerName?: string;
  zone: string;
  products?: string[];
  sicNeeded: boolean;
  sicTrainingKey: string;
  requiresHazmat: boolean;
  notes: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export function normalizeSiteProducts(products?: readonly string[] | null): string[] {
  if (!Array.isArray(products) || products.length === 0) return [];
  const seen = new Set<string>();
  const result: string[] = [];
  for (const item of products) {
    if (typeof item !== 'string') continue;
    const trimmed = item.trim();
    if (!trimmed) continue;
    const norm = normalizeProductName(trimmed);
    const key = norm.toUpperCase();
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(norm);
    if (result.length >= 25) break;
  }
  return result;
}

export function matchesSiteProduct(
  location: { products?: readonly string[] | null },
  product: string
): boolean {
  const assigned = normalizeSiteProducts(location.products);
  if (assigned.length === 0) return true;
  const target = normalizeProductName(product).toUpperCase();
  return assigned.some((p) => p.toUpperCase() === target);
}

export interface OrderStop {
  siteId: string;
  siteName: string;
  customerName?: string;
  volumeTons: number;
  cargoText?: string;
}

export interface TransportOrder {
  id: string;
  ownerId: string;
  workspaceId?: string;
  lteNumber: string;
  soNumber?: string;
  customerId?: string;
  customerName: string;
  pickupLocation: string;
  siteId: string;
  siteName: string;
  stops: OrderStop[];
  cargoType: ProductType;
  volumeTons: number;
  cargoText?: string;
  collectionDate?: string;
  deliveryDate: string;
  status: OrderStatus;
  assignedDriverId: string;
  secondaryDriverId?: string;
  assignedTruckId: string;
  assignedTrailerId: string;
  assignedTankId: string;
  assignmentScore: number;
  assignmentNotes: string;
  notes: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export function getOrderCollectionDate(
  order: Pick<TransportOrder, 'collectionDate' | 'deliveryDate'>
): string {
  const col = (order.collectionDate || '').trim();
  return col || order.deliveryDate;
}

export const FIELD_LIMITS = {
  idMax: 128,
  nameMax: 100,
  staffNoMax: 20,
  nricMax: 30,
  bloodGroupMax: 10,
  cdlNoMax: 40,
  cdlClassMax: 20,
  gdlNoMax: 30,
  nationalityMax: 40,
  passportNoMax: 30,
  emailMax: 120,
  addressMax: 240,
  licenseMax: 40,
  phoneMax: 30,
  depotMax: 80,
  workshopShortNameMax: 40,
  dateMax: 20,
  plateMax: 30,
  modelMax: 80,
  trailerCodeMax: 30,
  tankCodeMax: 30,
  siteNameMax: 120,
  customerNameMax: 120,
  pickupMax: 120,
  zoneMax: 80,
  cargoMax: 80,
  productCodeMax: 40,
  cargoTextMax: 200,
  formulaMax: 40,
  hazardClassMax: 60,
  reasonMax: 120,
  lteNumberMax: 40,
  soNumberMax: 40,
  sicKeyMax: 40,
  sicLabelMax: 60,
  trainingTypeMax: 80,
  passNoMax: 40,
  sponsorMax: 60,
  movementTypeMax: 60,
  locationMax: 120,
  orderRefMax: 60,
  timeMax: 10,
  notesMax: 300,
  maxStops: 10,
  cardNoMax: 40,
  pinNoMax: 20,
  unitCodeMax: 20,
  driverLabelMax: 60,
  remarkMax: 200,
} as const;

export const MAX_ORDER_TONS = 300;

export const VEHICLE_EXPIRY_WARNING_DAYS = 60;

export type DieselCardProvider = 'PETRON' | 'SHELL';

export interface DieselCard {
  id: string;
  ownerId: string;
  workspaceId?: string;
  unitCode?: string;
  provider: DieselCardProvider;
  vehiclePlate: string;
  cardNo: string;
  pinNo: string;
  expDate: string;
  driverName: string;
  remark: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface VehicleExpiryDates {
  msiaRoadTax: string;
  sporeRoadTax: string;
  puspakom: string;
  insurance: string;
  lpkp: string;
}

export const EMPTY_VEHICLE_EXPIRY_DATES: VehicleExpiryDates = {
  msiaRoadTax: '',
  sporeRoadTax: '',
  puspakom: '',
  insurance: '',
  lpkp: '',
};

export interface VehicleExpiryRecord {
  id: string;
  ownerId: string;
  workspaceId?: string;
  truckId?: string;
  unitCode: string;
  truckPlate: string;
  trailerPlate: string;
  truckDates: VehicleExpiryDates;
  trailerDates: VehicleExpiryDates;
  notes: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export const VEHICLE_EXPIRY_FIELDS: ReadonlyArray<{
  key: keyof VehicleExpiryDates;
  label: string;
  shortLabel: string;
}> = [
  { key: 'msiaRoadTax', label: 'Malaysia Road Tax', shortLabel: 'Malaysia RT' },
  { key: 'sporeRoadTax', label: 'Singapore Road Tax', shortLabel: 'Singapore RT' },
  { key: 'puspakom', label: 'Puspakom', shortLabel: 'Puspakom' },
  { key: 'insurance', label: 'Insurance', shortLabel: 'Insurance' },
  { key: 'lpkp', label: 'LPKP', shortLabel: 'LPKP' },
] as const;

export interface Workshop {
  id: string;
  ownerId: string;
  workspaceId?: string;
  name: string;
  shortName?: string;
  address: string;
  location: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface TruckMovementType {
  id: string;
  ownerId: string;
  workspaceId?: string;
  label: string;
  category: string;
  notes: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface TruckMovement {
  id: string;
  ownerId: string;
  workspaceId?: string;
  assetType?: MovementAssetType;
  truckId: string;
  trailerId?: string;
  tankId?: string;
  workshopId?: string;
  date: string;
  time: string;
  movementType: string;
  location: string;
  outcome: TruckMovementOutcome;
  linkedOrderRef: string;
  notes: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export const DEFAULT_TRUCK_MOVEMENT_TYPE_SEED: ReadonlyArray<{
  id: string;
  label: string;
  category: string;
  notes: string;
}> = [
  { id: 'mvt_workshop', label: 'Workshop', category: 'Maintenance', notes: 'Scheduled repair, servicing, or pre-inspection check' },
  { id: 'mvt_puspakom', label: 'PUSPAKOM', category: 'Inspection', notes: 'Commercial vehicle inspection — record Pass or Fail outcome' },
  { id: 'mvt_tyre', label: 'Tyre Shop', category: 'Maintenance', notes: 'Tyre replacement, balancing, or alignment' },
  { id: 'mvt_wash', label: 'Tank / Truck Wash', category: 'Operations', notes: 'Internal chemical wash or exterior cleaning' },
  { id: 'mvt_depot', label: 'Depot Transfer', category: 'Operations', notes: 'Relocation between Senai and Pasir Gudang depots' },
];

export interface AuthorizedUser {
  id: string;
  ownerId: string;
  workspaceId?: string;
  email: string;
  displayName: string;
  role: AuthorizedUserRole;
  status: AuthorizedUserStatus;
  addedBy: string;
  notes: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export const ID_REGEX = /^[a-zA-Z0-9_-]+$/;
export const EMAIL_REGEX = /^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/;

export function normalizeEmail(email?: string | null): string {
  return (email || '').trim().toLowerCase();
}

export const TRUCK_CLASS_LABELS: Record<TruckClass, string> = {
  prime_mover: 'Prime Mover',
  rigid_cargo_truck: 'Rigid CARGO Truck',
  box_van: 'Box Van',
};

export function normalizeTruckClass(val?: string | null): TruckClass {
  if (val === 'prime_mover') return 'prime_mover';
  if (val === 'box_van') return 'box_van';
  if (
    val === 'rigid_cargo_truck' ||
    val === 'rigid_compact' ||
    val === 'rigid_heavy' ||
    val === 'low_loader'
  ) {
    return 'rigid_cargo_truck';
  }
  return 'prime_mover';
}

export function truckCanPullTrailer(truckClass?: string | null): boolean {
  return normalizeTruckClass(truckClass) === 'prime_mover';
}

export const TRAILER_CHASSIS_LABELS: Record<TrailerChassisType, string> = {
  iso_20ft: '20ft ISOTank Chassis',
};

export function normalizeTrailerChassisType(_val?: string | null): TrailerChassisType {
  return 'iso_20ft';
}

export function getDefaultTonsForProduct(product?: string | null): number {
  const norm = normalizeProductName(product || '');
  if (norm === 'CARGO') return 0;
  if (norm === 'CSL' || norm === 'HYPO') return 24;
  if (norm === 'HCL' || norm === 'KOH' || norm === 'H2SO4') return 25;
  return 18;
}

export const DEFAULT_LTE_START_NUMBER = 46500;

export interface ParsedLteParts {
  raw: string;
  prefix: string;
  baseNum: number | null;
  baseKey: string;
  suffix: number | null;
}

export function parseLteParts(lteNumber?: string | null): ParsedLteParts {
  const raw = (lteNumber || '').trim();
  if (!raw) {
    return { raw: '', prefix: '', baseNum: null, baseKey: '', suffix: null };
  }
  const match = raw.match(/^(LTE[-\s]*)?(\d+)(?:-(\d+))?$/i);
  if (match) {
    const prefix = match[1] || '';
    const baseDigits = match[2];
    const baseNum = Number(baseDigits);
    const suffix = match[3] ? Number(match[3]) : null;
    return {
      raw,
      prefix,
      baseNum: Number.isSafeInteger(baseNum) ? baseNum : null,
      baseKey: baseDigits.toUpperCase(),
      suffix: suffix !== null && Number.isSafeInteger(suffix) ? suffix : null,
    };
  }
  const fallbackMatch = raw.match(/^(.+?)-(\d+)$/);
  if (fallbackMatch) {
    return {
      raw,
      prefix: '',
      baseNum: null,
      baseKey: fallbackMatch[1].trim().toUpperCase(),
      suffix: Number(fallbackMatch[2]),
    };
  }
  return { raw, prefix: '', baseNum: null, baseKey: raw.toUpperCase(), suffix: null };
}

export function getLteBaseString(lteNumber?: string | null): string {
  const raw = (lteNumber || '').trim();
  if (!raw) return '';
  const match = raw.match(/^((?:LTE[-\s]*)?\d+)(?:-\d+)?$/i);
  if (match) return match[1];
  const fallbackMatch = raw.match(/^(.+?)-\d+$/);
  return fallbackMatch ? fallbackMatch[1].trim() : raw;
}

export function formatLteWithSuffix(baseLte: string, suffix: number): string {
  const base = getLteBaseString(baseLte);
  if (!base) return String(suffix);
  return `${base}-${suffix}`;
}

export function getStopLteLabel(
  orderLte: string,
  stopIndex: number,
  totalStops: number
): string {
  const trimmed = (orderLte || '').trim();
  if (!trimmed) return '';
  if (totalStops <= 1) return trimmed;
  return formatLteWithSuffix(trimmed, stopIndex + 1);
}

export function getNextLteNumber(
  existingOrders: ReadonlyArray<Pick<TransportOrder, 'lteNumber'>>,
  startFrom: number = DEFAULT_LTE_START_NUMBER
): string {
  const safeStart =
    Number.isSafeInteger(startFrom) && startFrom > 0
      ? startFrom
      : DEFAULT_LTE_START_NUMBER;
  const usedBases = new Set<string>();
  let maxNumber = safeStart - 1;

  for (const order of existingOrders) {
    const raw = (order.lteNumber || '').trim();
    if (!raw) continue;
    const parts = parseLteParts(raw);
    if (parts.baseKey) {
      usedBases.add(parts.baseKey);
    }
    usedBases.add(raw.toUpperCase());
    if (parts.baseNum !== null && parts.baseNum >= safeStart && parts.baseNum > maxNumber) {
      maxNumber = parts.baseNum;
    }
  }

  let candidateNum = maxNumber + 1;
  while (
    usedBases.has(`LTE-${candidateNum}`) ||
    usedBases.has(String(candidateNum))
  ) {
    candidateNum += 1;
  }
  return String(candidateNum);
}

export function getNextLteSuffixForBase(
  orders: ReadonlyArray<Pick<TransportOrder, 'id' | 'lteNumber' | 'stops'>>,
  baseLte: string,
  excludeOrderId?: string
): number {
  const targetParts = parseLteParts(baseLte);
  if (!targetParts.baseKey) return 1;
  let maxSuffix = 0;
  let matchingCount = 0;
  for (const o of orders) {
    if (excludeOrderId && o.id === excludeOrderId) continue;
    const p = parseLteParts(o.lteNumber);
    if (!p.baseKey || p.baseKey !== targetParts.baseKey) continue;
    matchingCount += 1;
    if (p.suffix !== null && p.suffix > maxSuffix) {
      maxSuffix = p.suffix;
    } else if (p.suffix === null) {
      const stopCount = o.stops && o.stops.length > 0 ? o.stops.length : 1;
      if (stopCount > maxSuffix) maxSuffix = stopCount;
    }
  }
  return Math.max(maxSuffix, matchingCount) + 1;
}

export function suggestTripLteNumber(
  existingOrders: ReadonlyArray<
    Pick<
      TransportOrder,
      'id' | 'lteNumber' | 'deliveryDate' | 'assignedDriverId' | 'assignedTruckId' | 'status' | 'stops'
    >
  >,
  options: {
    deliveryDate?: string;
    driverId?: string;
    truckId?: string;
    excludeOrderId?: string;
  } = {}
): string {
  const { deliveryDate, driverId, truckId, excludeOrderId } = options;
  if (deliveryDate && (driverId || truckId)) {
    const tripPeers = existingOrders.filter((o) => {
      if (excludeOrderId && o.id === excludeOrderId) return false;
      if (o.status === 'cancelled') return false;
      if (o.deliveryDate !== deliveryDate) return false;
      if (truckId && o.assignedTruckId === truckId) return true;
      if (driverId && o.assignedDriverId === driverId) return true;
      return false;
    });
    if (tripPeers.length > 0) {
      const anchorBase = getLteBaseString(tripPeers[0].lteNumber);
      if (anchorBase) {
        const nextSuffix = getNextLteSuffixForBase(existingOrders, anchorBase, excludeOrderId);
        return formatLteWithSuffix(anchorBase, nextSuffix);
      }
    }
  }
  return getNextLteNumber(existingOrders);
}
