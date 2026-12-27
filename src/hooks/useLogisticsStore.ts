import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  browserLocalPersistence,
  browserSessionPersistence,
  onAuthStateChanged,
  sendEmailVerification,
  setPersistence,
  signInWithEmailAndPassword,
  signOut,
  type User,
} from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
  type WriteBatch,
} from 'firebase/firestore';
import {
  auth,
  changeCurrentUserPassword,
  classifyFirestoreError,
  db,
  handleFirestoreError,
  logFirestoreListenerError,
  OperationType,
  provisionTeamMemberAuth,
} from '../lib/firebase';
import { createInitialDriverDataset } from '../data/driverRecordsData';
import { createCompactCloudSeed } from '../data/seedData';
import {
  createInitialDieselCards,
  createInitialVehicleExpiryRecords,
} from '../data/truckRecordsData';
import {
  canModifyAuthorizedUser,
  isOwnerAdminEmail,
  isValidEmailAddress,
  resolveUserAuthorization,
  validateTeamMemberPassword,
} from '../utils/accessControl';
import {
  buildMoveOrderUpdate,
  buildOrderUpdateDiagnosticContext,
  buildSwapOrdersUpdate,
  computeMoveOrderLteChanges,
  computePromoteSiblingsLtePatches,
  computeSwapOrdersLteChanges,
  filterEligibleSiblingLtePatches,
  isCanonicalOrderStatus,
  type FleetScheduleRow,
  type LteNumberPatch,
} from '../utils/planningCalendarUtils';
import {
  normalizePlateKey,
  normalizeUnitCodeKey,
} from '../utils/dispatchEngine';
import {
  CARGO_TYPE_OPTIONS,
  computeExperienceYears,
  createDefaultDeliveryAreas,
  createDefaultProductConfigs,
  CUSTOMER_SIC_CATALOG,
  DEFAULT_ANNUAL_LEAVE_DAYS,
  DEFAULT_MC_DAYS,
  DEFAULT_PRODUCT_COLOR_THEMES,
  DRIVER_PASS_CATALOG,
  EMPTY_VEHICLE_EXPIRY_DATES,
  FIELD_LIMITS,
  getDriverPrimaryPhone,
  getEffectiveSicCatalog,
  getOrderCollectionDate,
  getTankCapacityLiters,
  HOME_DEPOT_OPTIONS,
  hydrateDriverRecords,
  ID_REGEX,
  isCargoProduct,
  isDefaultProductCode,
  MAX_ORDER_TONS,
  normalizeEmail,
  normalizeOrderStatus,
  normalizeProductName,
  normalizeSicKey,
  normalizeSiteProducts,
  normalizeTrailerChassisType,
  normalizeTruckClass,
  OWNER_ADMIN_EMAIL,
  PRODUCT_COLOR_THEMES,
  sortProducts,
  syncRegisteredProducts,
  syncRegisteredSicCatalog,
  toProductDocId,
  toSicDocId,
  truckCanPullTrailer,
  VEHICLE_EXPIRY_FIELDS,
  WORKSPACE_ID,
  type AuthorizedUser,
  type AuthorizedUserRole,
  type AuthorizedUserStatus,
  type CollectionPoint,
  type Customer,
  type CustomerSicSpec,
  type AreaCountry,
  type CustomerSite,
  type DeliveryArea,
  type Driver,
  type DriverLeave,
  type DriverLicenseRecord,
  type DriverSicRecord,
  type DriverTrainingBooking,
  type EmploymentStatus,
  type HomeDepot,
  type JurongIslandPass,
  type LeaveType,
  type MaintenancePlan,
  type MaintenanceStatus,
  type MovementAssetType,
  type OrderStatus,
  type OrderStop,
  type ProductColorTheme,
  type ProductConfig,
  type ProductType,
  type SicTrainingDefinition,
  type Tank,
  type Trailer,
  type TrainingBookingStatus,
  type TransportOrder,
  type Truck,
  type TruckMovement,
  type TruckMovementOutcome,
  type TruckMovementType,
  type DieselCard,
  type DieselCardProvider,
  type VehicleExpiryDates,
  type VehicleExpiryRecord,
  type Workshop,
} from '../types/logistics';

const LOCAL_STORAGE_KEY_PREFIX = 'spc_dispatch_workspace_';
const DRIVER_MASTER_SYNC_SESSION_KEY = 'spc_driver_master_sync_v2';

interface LocalWorkspaceState {
  drivers: Driver[];
  driverSicRecords: DriverSicRecord[];
  driverLicenseRecords: DriverLicenseRecord[];
  driverLeaves: DriverLeave[];
  sicTrainings: SicTrainingDefinition[];
  driverTrainingBookings: DriverTrainingBooking[];
  trucks: Truck[];
  maintenancePlans: MaintenancePlan[];
  truckMovementTypes: TruckMovementType[];
  truckMovements: TruckMovement[];
  workshops: Workshop[];
  dieselCards: DieselCard[];
  vehicleExpiryRecords: VehicleExpiryRecord[];
  trailers: Trailer[];
  tanks: Tank[];
  products: ProductConfig[];
  customers: Customer[];
  sites: CustomerSite[];
  collectionPoints: CollectionPoint[];
  deliveryAreas: DeliveryArea[];
  orders: TransportOrder[];
}

function makeValidId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 8);
  const ts = Date.now().toString(36);
  const candidate = `${prefix}_${ts}_${rand}`;
  return ID_REGEX.test(candidate) ? candidate.slice(0, FIELD_LIMITS.idMax) : `${prefix}_${ts}`;
}

function clampStr(val: string, max: number): string {
  return (val || '').trim().slice(0, max);
}

function sanitizeExpiryDates(raw: Partial<VehicleExpiryDates> | undefined): VehicleExpiryDates {
  return {
    msiaRoadTax: clampStr(raw?.msiaRoadTax ?? '', FIELD_LIMITS.dateMax),
    sporeRoadTax: clampStr(raw?.sporeRoadTax ?? '', FIELD_LIMITS.dateMax),
    puspakom: clampStr(raw?.puspakom ?? '', FIELD_LIMITS.dateMax),
    insurance: clampStr(raw?.insurance ?? '', FIELD_LIMITS.dateMax),
    lpkp: clampStr(raw?.lpkp ?? '', FIELD_LIMITS.dateMax),
  };
}

function mergeExpiryDatesNonDestructive(
  existing: Partial<VehicleExpiryDates> | undefined,
  incoming: Partial<VehicleExpiryDates> | undefined
): VehicleExpiryDates {
  const base: VehicleExpiryDates = { ...EMPTY_VEHICLE_EXPIRY_DATES, ...(existing ?? {}) };
  const next = sanitizeExpiryDates(incoming);
  for (const field of VEHICLE_EXPIRY_FIELDS) {
    if (next[field.key]) {
      base[field.key] = next[field.key];
    }
  }
  return base;
}

function clampDepot(val: string): HomeDepot {
  return HOME_DEPOT_OPTIONS.includes(val as HomeDepot) ? (val as HomeDepot) : 'Senai';
}

function clampProduct(val: string): ProductType {
  return normalizeProductName(val);
}

function clampAllowedProducts(list: unknown): ProductType[] {
  if (!Array.isArray(list)) return [CARGO_TYPE_OPTIONS[0]];
  const sorted = sortProducts(
    list.filter((item): item is string => typeof item === 'string')
  ).slice(0, 50);
  return sorted.length > 0 ? sorted : [CARGO_TYPE_OPTIONS[0]];
}

const VALID_SIC_KEYS = new Set(CUSTOMER_SIC_CATALOG.map((c) => c.key));
const VALID_PASS_KEYS = new Set(DRIVER_PASS_CATALOG.map((p) => p.key));
const SIC_KEY_REGEX = /^[A-Z0-9_]{1,40}$/;

function isValidSicKey(key: string): boolean {
  return VALID_SIC_KEYS.has(key) || SIC_KEY_REGEX.test(key);
}

function isValidComplianceKey(key: string): boolean {
  return isValidSicKey(key) || VALID_PASS_KEYS.has(key) || key === 'JURONG_ISLAND_PASS';
}

function clampCustomerTrainings(raw: unknown): Record<string, string> {
  const result: Record<string, string> = {};
  if (!raw || typeof raw !== 'object') return result;
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    const cleanKey = normalizeSicKey(k);
    if (!cleanKey || !isValidSicKey(cleanKey)) continue;
    if (typeof v === 'string' && v.trim()) {
      result[cleanKey] = clampStr(v, FIELD_LIMITS.dateMax);
    }
  }
  return result;
}

function clampDriverPasses(raw: unknown): Record<string, string> {
  const result: Record<string, string> = {};
  if (!raw || typeof raw !== 'object') return result;
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    if (!VALID_PASS_KEYS.has(k)) continue;
    if (typeof v === 'string' && v.trim()) {
      result[k] = clampStr(v, FIELD_LIMITS.dateMax);
    }
  }
  return result;
}

function clampJurongIslandPass(raw: unknown): JurongIslandPass {
  const obj = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  return {
    passNo: clampStr(typeof obj.passNo === 'string' ? obj.passNo : '', FIELD_LIMITS.passNoMax),
    sponsoredBy: clampStr(
      typeof obj.sponsoredBy === 'string' ? obj.sponsoredBy : '',
      FIELD_LIMITS.sponsorMax
    ),
    issuedOn: clampStr(typeof obj.issuedOn === 'string' ? obj.issuedOn : '', FIELD_LIMITS.dateMax),
    expiryDate: clampStr(
      typeof obj.expiryDate === 'string' ? obj.expiryDate : '',
      FIELD_LIMITS.dateMax
    ),
  };
}

function clampDaysCount(val: unknown, fallback: number, max: number = 365): number {
  const num = Number(val);
  if (!Number.isFinite(num)) return fallback;
  return Math.max(0, Math.min(max, Math.round(num)));
}

function clampLeaveType(val: string): LeaveType {
  if (val === 'annual_leave' || val === 'mc' || val === 'emergency_leave' || val === 'unpaid_leave') {
    return val;
  }
  return 'annual_leave';
}

function clampColorTheme(val: unknown, fallback: ProductColorTheme = 'teal'): ProductColorTheme {
  if (typeof val === 'string' && val in PRODUCT_COLOR_THEMES) {
    return val as ProductColorTheme;
  }
  return fallback;
}

function mergeWithDefaultProducts(
  stored: ProductConfig[],
  ownerId: string = 'local-dispatcher'
): ProductConfig[] {
  const defaults = createDefaultProductConfigs(ownerId, WORKSPACE_ID);
  const byUpper = new Map<string, ProductConfig>();
  for (const item of stored) {
    const code = normalizeProductName(item.code || item.id);
    if (code) {
      byUpper.set(code.toUpperCase(), { ...item, code });
    }
  }
  const builtIns = CARGO_TYPE_OPTIONS.flatMap((code) => {
    const match = byUpper.get(code.toUpperCase());
    if (match?.hidden === true) return [];
    const def = defaults.find((d) => d.code === code)!;
    if (!match) return [def];
    return [
      {
        ...def,
        ...match,
        id: code,
        code,
        colorTheme: clampColorTheme(match.colorTheme, DEFAULT_PRODUCT_COLOR_THEMES[code] ?? 'teal'),
        workspaceId: WORKSPACE_ID,
      },
    ];
  });

  const extras: ProductConfig[] = [];
  for (const item of byUpper.values()) {
    if (item.hidden === true) continue;
    const code = normalizeProductName(item.code || item.id);
    if (isDefaultProductCode(code)) continue;
    extras.push({
      ...item,
      id: item.id && ID_REGEX.test(item.id) ? item.id : toProductDocId(code),
      ownerId: item.ownerId || ownerId,
      workspaceId: WORKSPACE_ID,
      code,
      name: clampStr(item.name || code, FIELD_LIMITS.nameMax) || code,
      formula: clampStr(item.formula || '', FIELD_LIMITS.formulaMax),
      specificGravity:
        Number.isFinite(Number(item.specificGravity)) && Number(item.specificGravity) > 0
          ? Number(item.specificGravity)
          : 1.0,
      hazardClass: clampStr(item.hazardClass || '', FIELD_LIMITS.hazardClassMax),
      handlingNotes: clampStr(item.handlingNotes || '', FIELD_LIMITS.notesMax),
      colorTheme: clampColorTheme(item.colorTheme, 'teal'),
    });
  }
  extras.sort((a, b) => a.code.localeCompare(b.code));
  return [...builtIns, ...extras];
}

function buildOrderSummaryFields(input: {
  lteNumber: string;
  soNumber?: string;
  customerId?: string;
  customerName: string;
  pickupLocation: string;
  stops: OrderStop[];
  cargoType: ProductType;
  cargoText?: string;
  collectionDate: string;
  deliveryDate: string;
  notes: string;
}) {
  const cargoType = clampProduct(input.cargoType);
  const isCargo = isCargoProduct(cargoType);

  const cleanedStops: OrderStop[] = (input.stops || [])
    .slice(0, FIELD_LIMITS.maxStops)
    .map((stop) => {
      const tons = Number(stop.volumeTons);
      const stopCargoText = clampStr(stop.cargoText || '', FIELD_LIMITS.cargoTextMax);
      return {
        siteId: clampStr(stop.siteId, FIELD_LIMITS.idMax),
        siteName: clampStr(stop.siteName, FIELD_LIMITS.siteNameMax),
        customerName: clampStr(stop.customerName || '', FIELD_LIMITS.customerNameMax),
        volumeTons: isCargo
          ? 0
          : Math.max(
              0.1,
              Math.min(100, Math.round((Number.isFinite(tons) ? tons : 1) * 100) / 100)
            ),
        ...(isCargo ? { cargoText: stopCargoText } : {}),
      };
    })
    .filter((s) => s.siteId && s.siteName);

  const primaryStop = cleanedStops[0];
  const totalTons = isCargo
    ? 0
    : Math.round(cleanedStops.reduce((sum, s) => sum + s.volumeTons, 0) * 100) / 100;

  const combinedCargoText = isCargo
    ? clampStr(
        input.cargoText?.trim() ||
          cleanedStops
            .map((s) => s.cargoText?.trim())
            .filter(Boolean)
            .join(' + ') ||
          'General CARGO',
        FIELD_LIMITS.cargoTextMax
      )
    : '';

  const siteSummary =
    cleanedStops.length > 1
      ? `${primaryStop.siteName} + ${cleanedStops.length - 1} more`
      : primaryStop?.siteName ?? '';

  const deliveryDate = clampStr(input.deliveryDate, FIELD_LIMITS.dateMax);
  const collectionDate = clampStr(input.collectionDate || deliveryDate, FIELD_LIMITS.dateMax);

  return {
    lteNumber: clampStr(input.lteNumber, FIELD_LIMITS.lteNumberMax),
    soNumber: clampStr(input.soNumber ?? '', FIELD_LIMITS.soNumberMax),
    customerId: clampStr(input.customerId ?? '', FIELD_LIMITS.idMax),
    customerName: clampStr(input.customerName, FIELD_LIMITS.customerNameMax),
    pickupLocation: clampStr(input.pickupLocation, FIELD_LIMITS.pickupMax),
    siteId: primaryStop?.siteId ?? '',
    siteName: clampStr(siteSummary, FIELD_LIMITS.siteNameMax),
    stops: cleanedStops,
    cargoType,
    volumeTons: isCargo ? 0 : Math.max(0.1, Math.min(MAX_ORDER_TONS, totalTons)),
    cargoText: combinedCargoText,
    collectionDate,
    deliveryDate,
    notes: clampStr(input.notes, FIELD_LIMITS.notesMax),
  };
}

async function applySiblingLtePromotions(
  patches: readonly LteNumberPatch[],
  rawOrders: readonly TransportOrder[],
  excludeOrderIds: readonly string[]
): Promise<void> {
  const eligible = filterEligibleSiblingLtePatches(
    patches,
    rawOrders,
    WORKSPACE_ID,
    excludeOrderIds
  );
  for (const { patch, legacyStatus } of eligible) {
    const rawSib = rawOrders.find((o) => o.id === patch.orderId);
    const payload: Record<string, unknown> = {
      lteNumber: clampStr(patch.lteNumber, FIELD_LIMITS.lteNumberMax),
      ...(legacyStatus ? { status: legacyStatus } : {}),
      updatedAt: serverTimestamp(),
    };
    try {
      await updateDoc(doc(db, 'orders', patch.orderId), payload);
    } catch (sibErr) {
      logFirestoreListenerError(
        sibErr,
        OperationType.UPDATE,
        `orders/${patch.orderId}`,
        buildOrderUpdateDiagnosticContext({
          action: 'promoteSiblingLte',
          payloadKeys: Object.keys(payload),
          rawOrder: rawSib as unknown as Record<string, unknown> | undefined,
        })
      );
    }
  }
}

function createEmptyLocalWorkspace(): LocalWorkspaceState {
  return {
    drivers: [],
    driverSicRecords: [],
    driverLicenseRecords: [],
    driverLeaves: [],
    sicTrainings: [],
    driverTrainingBookings: [],
    trucks: [],
    maintenancePlans: [],
    truckMovementTypes: [],
    truckMovements: [],
    workshops: [],
    dieselCards: [],
    vehicleExpiryRecords: [],
    trailers: [],
    tanks: [],
    products: createDefaultProductConfigs('local-dispatcher', WORKSPACE_ID),
    customers: [],
    sites: [],
    collectionPoints: [],
    deliveryAreas: createDefaultDeliveryAreas('local-dispatcher', WORKSPACE_ID),
    orders: [],
  };
}

function purgeLocalWorkspaceStorage(): void {
  try {
    const keysToRemove: string[] = [];
    for (let i = 0; i < window.localStorage.length; i += 1) {
      const key = window.localStorage.key(i);
      if (key && key.startsWith(LOCAL_STORAGE_KEY_PREFIX)) {
        keysToRemove.push(key);
      }
    }
    for (const key of keysToRemove) {
      window.localStorage.removeItem(key);
    }
  } catch {
    // Ignore storage removal errors
  }
}

async function commitBatchOperations(
  operations: Array<(batch: WriteBatch) => void>,
  chunkSize: number = 200
): Promise<void> {
  for (let i = 0; i < operations.length; i += chunkSize) {
    const batch = writeBatch(db);
    const slice = operations.slice(i, i + chunkSize);
    for (const apply of slice) {
      apply(batch);
    }
    await batch.commit();
  }
}

function stableRecordSignature(record: Record<string, string> | undefined): string {
  if (!record) return '{}';
  const sortedEntries = Object.entries(record)
    .filter(([, v]) => typeof v === 'string' && v.trim() !== '')
    .sort(([a], [b]) => a.localeCompare(b));
  return JSON.stringify(sortedEntries);
}

export function useLogisticsStore() {
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [loadingData, setLoadingData] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [authRevision, setAuthRevision] = useState(0);
  const [cloudSeeded, setCloudSeeded] = useState(false);
  const [ownerBootstrapped, setOwnerBootstrapped] = useState(false);
  const driverMasterSyncStartedRef = useRef(false);
  const loadedAuthKeyRef = useRef('');

  const [allowlistRecord, setAllowlistRecord] = useState<AuthorizedUser | null>(null);
  const [allowlistLoaded, setAllowlistLoaded] = useState(false);
  const [cloudAuthorizedUsers, setCloudAuthorizedUsers] = useState<AuthorizedUser[]>([]);

  const [localState, setLocalState] = useState<LocalWorkspaceState>(() =>
    createEmptyLocalWorkspace()
  );
  const [cloudDrivers, setCloudDrivers] = useState<Driver[]>([]);
  const [cloudDriverSicRecords, setCloudDriverSicRecords] = useState<DriverSicRecord[]>([]);
  const [cloudDriverLicenseRecords, setCloudDriverLicenseRecords] = useState<DriverLicenseRecord[]>([]);
  const [cloudDriverLeaves, setCloudDriverLeaves] = useState<DriverLeave[]>([]);
  const [cloudSicTrainings, setCloudSicTrainings] = useState<SicTrainingDefinition[]>([]);
  const [cloudDriverTrainingBookings, setCloudDriverTrainingBookings] = useState<DriverTrainingBooking[]>([]);
  const [cloudTrucks, setCloudTrucks] = useState<Truck[]>([]);
  const [cloudMaintenancePlans, setCloudMaintenancePlans] = useState<MaintenancePlan[]>([]);
  const [cloudTruckMovementTypes, setCloudTruckMovementTypes] = useState<TruckMovementType[]>([]);
  const [cloudTruckMovements, setCloudTruckMovements] = useState<TruckMovement[]>([]);
  const [cloudWorkshops, setCloudWorkshops] = useState<Workshop[]>([]);
  const [cloudDieselCards, setCloudDieselCards] = useState<DieselCard[]>([]);
  const [cloudVehicleExpiryRecords, setCloudVehicleExpiryRecords] = useState<VehicleExpiryRecord[]>([]);
  const [cloudTrailers, setCloudTrailers] = useState<Trailer[]>([]);
  const [cloudTanks, setCloudTanks] = useState<Tank[]>([]);
  const [cloudProducts, setCloudProducts] = useState<ProductConfig[]>([]);
  const [cloudCustomers, setCloudCustomers] = useState<Customer[]>([]);
  const [cloudSites, setCloudSites] = useState<CustomerSite[]>([]);
  const [cloudCollectionPoints, setCloudCollectionPoints] = useState<CollectionPoint[]>([]);
  const [cloudDeliveryAreas, setCloudDeliveryAreas] = useState<DeliveryArea[]>([]);
  const [cloudOrders, setCloudOrders] = useState<TransportOrder[]>([]);

  useEffect(() => {
    purgeLocalWorkspaceStorage();
    const unsub = onAuthStateChanged(auth, (nextUser) => {
      if (!nextUser) {
        purgeLocalWorkspaceStorage();
        setLocalState(createEmptyLocalWorkspace());
        driverMasterSyncStartedRef.current = false;
        loadedAuthKeyRef.current = '';
      }
      setUser(nextUser);
      setAuthRevision((n) => n + 1);
      setAuthReady(true);
    });
    return unsub;
  }, []);

  const uid = user?.uid ?? '';
  const emailVerified = Boolean(user?.emailVerified);
  const userEmailLower = normalizeEmail(user?.email);

  useEffect(() => {
    if (!authReady || !uid || !emailVerified || !userEmailLower) {
      loadedAuthKeyRef.current = '';
      setAllowlistRecord(null);
      setAllowlistLoaded(false);
      setCloudAuthorizedUsers([]);
      return;
    }

    const authKey = `${uid}|${userEmailLower}`;
    let cancelled = false;
    let unsub: (() => void) | null = null;
    let retryTimer: number | null = null;

    // Prevent spontaneous "Verifying access..." flash on background token refresh for the same session.
    if (loadedAuthKeyRef.current !== authKey) {
      setAllowlistLoaded(false);
    }

    const subscribe = (attempt: number) => {
      if (cancelled) return;
      const docRef = doc(db, 'authorizedUsers', userEmailLower);
      unsub = onSnapshot(
        docRef,
        (snap) => {
          if (cancelled) return;
          loadedAuthKeyRef.current = authKey;
          setAllowlistRecord(snap.exists() ? (snap.data() as AuthorizedUser) : null);
          setAllowlistLoaded(true);
          setAuthError(null);
        },
        (err) => {
          if (cancelled) return;
          const code = (err as { code?: string })?.code ?? '';
          if (code === 'permission-denied' && attempt < 2 && auth.currentUser) {
            void auth.currentUser
              .getIdToken(true)
              .catch(() => undefined)
              .finally(() => {
                if (cancelled) return;
                retryTimer = window.setTimeout(() => subscribe(attempt + 1), 600);
              });
            return;
          }
          // If already verified for this exact session, keep UI steady instead of flashing error.
          if (loadedAuthKeyRef.current === authKey) {
            return;
          }
          loadedAuthKeyRef.current = authKey;
          setAllowlistRecord(null);
          setAllowlistLoaded(true);
          if (!isOwnerAdminEmail(userEmailLower)) {
            setAuthError(
              err instanceof Error
                ? `Could not verify access record: ${err.message}`
                : 'Could not verify access record. Please try signing in again.'
            );
          }
        }
      );
    };

    subscribe(0);

    return () => {
      cancelled = true;
      if (retryTimer !== null) window.clearTimeout(retryTimer);
      if (unsub) unsub();
    };
  }, [authReady, uid, emailVerified, userEmailLower]);

  useEffect(() => {
    if (
      !authReady ||
      !uid ||
      !emailVerified ||
      !isOwnerAdminEmail(userEmailLower) ||
      !allowlistLoaded ||
      allowlistRecord !== null ||
      ownerBootstrapped
    ) {
      return;
    }

    setOwnerBootstrapped(true);
    const ownerEmail = normalizeEmail(OWNER_ADMIN_EMAIL);
    const path = `authorizedUsers/${ownerEmail}`;
    void setDoc(doc(db, 'authorizedUsers', ownerEmail), {
      id: ownerEmail,
      ownerId: uid,
      workspaceId: WORKSPACE_ID,
      email: ownerEmail,
      displayName: clampStr(user?.displayName || 'Fleet Owner', FIELD_LIMITS.nameMax),
      role: 'admin',
      status: 'active',
      addedBy: ownerEmail,
      notes: 'Primary account owner & team access administrator.',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    }).catch((err) => {
      logFirestoreListenerError(err, OperationType.CREATE, path);
    });
  }, [authReady, uid, emailVerified, user?.displayName, userEmailLower, allowlistLoaded, allowlistRecord, ownerBootstrapped]);

  const authResolution = useMemo(
    () =>
      resolveUserAuthorization({
        authReady,
        hasUser: Boolean(uid),
        email: user?.email,
        emailVerified,
        allowlistRecord,
        recordLoaded: allowlistLoaded,
      }),
    [authReady, uid, user?.email, emailVerified, authRevision, allowlistRecord, allowlistLoaded]
  );

  const isCloudMode = authResolution.status === 'authorized';
  const currentUserRole: AuthorizedUserRole | null = authResolution.role;
  const isOwnerAdmin = authResolution.isOwner;

  useEffect(() => {
    if (!isCloudMode || !uid) {
      setLoadingData(false);
      setCloudDrivers([]);
      setCloudDriverSicRecords([]);
      setCloudDriverLicenseRecords([]);
      setCloudDriverLeaves([]);
      setCloudSicTrainings([]);
      setCloudDriverTrainingBookings([]);
      setCloudTrucks([]);
      setCloudMaintenancePlans([]);
      setCloudTruckMovementTypes([]);
      setCloudTruckMovements([]);
      setCloudWorkshops([]);
      setCloudDieselCards([]);
      setCloudVehicleExpiryRecords([]);
      setCloudTrailers([]);
      setCloudTanks([]);
      setCloudProducts([]);
      setCloudCustomers([]);
      setCloudSites([]);
      setCloudCollectionPoints([]);
      setCloudDeliveryAreas([]);
      setCloudOrders([]);
      return;
    }

    setLoadingData(true);
    const settledKeys = new Set<string>();
    const totalListeners = 21;
    const markSettled = (key: string) => {
      settledKeys.add(key);
      if (settledKeys.size >= totalListeners) {
        setLoadingData(false);
      }
    };

    const onListenerError = (path: string, key: string) => (err: unknown) => {
      logFirestoreListenerError(err, OperationType.LIST, path);
      markSettled(key);
    };

    const unsubDrivers = onSnapshot(
      query(collection(db, 'drivers'), where('workspaceId', '==', WORKSPACE_ID), limit(100)),
      (snap) => {
        setCloudDrivers(snap.docs.map((d) => d.data() as Driver));
        markSettled('drivers');
      },
      onListenerError('drivers', 'drivers')
    );

    const unsubDriverSic = onSnapshot(
      query(
        collection(db, 'driverSicRecords'),
        where('workspaceId', '==', WORKSPACE_ID),
        limit(100)
      ),
      (snap) => {
        setCloudDriverSicRecords(snap.docs.map((d) => d.data() as DriverSicRecord));
        markSettled('driverSicRecords');
      },
      onListenerError('driverSicRecords', 'driverSicRecords')
    );

    const unsubDriverLicenses = onSnapshot(
      query(
        collection(db, 'driverLicenseRecords'),
        where('workspaceId', '==', WORKSPACE_ID),
        limit(100)
      ),
      (snap) => {
        setCloudDriverLicenseRecords(snap.docs.map((d) => d.data() as DriverLicenseRecord));
        markSettled('driverLicenseRecords');
      },
      onListenerError('driverLicenseRecords', 'driverLicenseRecords')
    );

    const unsubLeaves = onSnapshot(
      query(collection(db, 'driverLeaves'), where('workspaceId', '==', WORKSPACE_ID), limit(150)),
      (snap) => {
        setCloudDriverLeaves(snap.docs.map((d) => d.data() as DriverLeave));
        markSettled('driverLeaves');
      },
      onListenerError('driverLeaves', 'driverLeaves')
    );

    const unsubSicTrainings = onSnapshot(
      query(collection(db, 'sicTrainings'), where('workspaceId', '==', WORKSPACE_ID), limit(100)),
      (snap) => {
        setCloudSicTrainings(snap.docs.map((d) => d.data() as SicTrainingDefinition));
        markSettled('sicTrainings');
      },
      () => {
        setCloudSicTrainings([]);
        markSettled('sicTrainings');
      }
    );

    const unsubTrainingBookings = onSnapshot(
      query(
        collection(db, 'driverTrainingBookings'),
        where('workspaceId', '==', WORKSPACE_ID),
        limit(200)
      ),
      (snap) => {
        setCloudDriverTrainingBookings(snap.docs.map((d) => d.data() as DriverTrainingBooking));
        markSettled('driverTrainingBookings');
      },
      () => {
        setCloudDriverTrainingBookings([]);
        markSettled('driverTrainingBookings');
      }
    );

    const unsubTrucks = onSnapshot(
      query(collection(db, 'trucks'), where('workspaceId', '==', WORKSPACE_ID), limit(100)),
      (snap) => {
        setCloudTrucks(snap.docs.map((d) => d.data() as Truck));
        markSettled('trucks');
      },
      onListenerError('trucks', 'trucks')
    );

    const unsubMaintenance = onSnapshot(
      query(
        collection(db, 'maintenancePlans'),
        where('workspaceId', '==', WORKSPACE_ID),
        limit(100)
      ),
      (snap) => {
        setCloudMaintenancePlans(snap.docs.map((d) => d.data() as MaintenancePlan));
        markSettled('maintenancePlans');
      },
      onListenerError('maintenancePlans', 'maintenancePlans')
    );

    const unsubMovementTypes = onSnapshot(
      query(
        collection(db, 'truckMovementTypes'),
        where('workspaceId', '==', WORKSPACE_ID),
        limit(100)
      ),
      (snap) => {
        setCloudTruckMovementTypes(snap.docs.map((d) => d.data() as TruckMovementType));
        markSettled('truckMovementTypes');
      },
      () => {
        setCloudTruckMovementTypes([]);
        markSettled('truckMovementTypes');
      }
    );

    const unsubMovements = onSnapshot(
      query(
        collection(db, 'truckMovements'),
        where('workspaceId', '==', WORKSPACE_ID),
        limit(200)
      ),
      (snap) => {
        setCloudTruckMovements(snap.docs.map((d) => d.data() as TruckMovement));
        markSettled('truckMovements');
      },
      () => {
        setCloudTruckMovements([]);
        markSettled('truckMovements');
      }
    );

    const unsubWorkshops = onSnapshot(
      query(
        collection(db, 'workshops'),
        where('workspaceId', '==', WORKSPACE_ID),
        limit(150)
      ),
      (snap) => {
        setCloudWorkshops(snap.docs.map((d) => d.data() as Workshop));
        markSettled('workshops');
      },
      () => {
        setCloudWorkshops([]);
        markSettled('workshops');
      }
    );

    const unsubDieselCards = onSnapshot(
      query(
        collection(db, 'dieselCards'),
        where('workspaceId', '==', WORKSPACE_ID),
        limit(200)
      ),
      (snap) => {
        setCloudDieselCards(snap.docs.map((d) => d.data() as DieselCard));
        markSettled('dieselCards');
      },
      () => {
        setCloudDieselCards([]);
        markSettled('dieselCards');
      }
    );

    const unsubVehicleExpiries = onSnapshot(
      query(
        collection(db, 'vehicleExpiryRecords'),
        where('workspaceId', '==', WORKSPACE_ID),
        limit(200)
      ),
      (snap) => {
        setCloudVehicleExpiryRecords(snap.docs.map((d) => d.data() as VehicleExpiryRecord));
        markSettled('vehicleExpiryRecords');
      },
      () => {
        setCloudVehicleExpiryRecords([]);
        markSettled('vehicleExpiryRecords');
      }
    );

    const unsubTrailers = onSnapshot(
      query(collection(db, 'trailers'), where('workspaceId', '==', WORKSPACE_ID), limit(100)),
      (snap) => {
        setCloudTrailers(snap.docs.map((d) => d.data() as Trailer));
        markSettled('trailers');
      },
      onListenerError('trailers', 'trailers')
    );

    const unsubTanks = onSnapshot(
      query(collection(db, 'tanks'), where('workspaceId', '==', WORKSPACE_ID), limit(100)),
      (snap) => {
        setCloudTanks(snap.docs.map((d) => d.data() as Tank));
        markSettled('tanks');
      },
      onListenerError('tanks', 'tanks')
    );

    const unsubProducts = onSnapshot(
      query(collection(db, 'products'), where('workspaceId', '==', WORKSPACE_ID), limit(50)),
      (snap) => {
        setCloudProducts(snap.docs.map((d) => d.data() as ProductConfig));
        markSettled('products');
      },
      onListenerError('products', 'products')
    );

    const unsubCustomers = onSnapshot(
      query(collection(db, 'customers'), where('workspaceId', '==', WORKSPACE_ID), limit(100)),
      (snap) => {
        setCloudCustomers(snap.docs.map((d) => d.data() as Customer));
        markSettled('customers');
      },
      onListenerError('customers', 'customers')
    );

    const unsubSites = onSnapshot(
      query(
        collection(db, 'customerSites'),
        where('workspaceId', '==', WORKSPACE_ID),
        limit(100)
      ),
      (snap) => {
        setCloudSites(snap.docs.map((d) => d.data() as CustomerSite));
        markSettled('customerSites');
      },
      onListenerError('customerSites', 'customerSites')
    );

    const unsubCollectionPoints = onSnapshot(
      query(
        collection(db, 'collectionPoints'),
        where('workspaceId', '==', WORKSPACE_ID),
        limit(100)
      ),
      (snap) => {
        setCloudCollectionPoints(snap.docs.map((d) => d.data() as CollectionPoint));
        markSettled('collectionPoints');
      },
      onListenerError('collectionPoints', 'collectionPoints')
    );

    const unsubDeliveryAreas = onSnapshot(
      query(
        collection(db, 'deliveryAreas'),
        where('workspaceId', '==', WORKSPACE_ID),
        limit(100)
      ),
      (snap) => {
        setCloudDeliveryAreas(snap.docs.map((d) => d.data() as DeliveryArea));
        markSettled('deliveryAreas');
      },
      onListenerError('deliveryAreas', 'deliveryAreas')
    );

    const unsubOrders = onSnapshot(
      query(collection(db, 'orders'), where('workspaceId', '==', WORKSPACE_ID)),
      (snap) => {
        setCloudOrders(snap.docs.map((d) => d.data() as TransportOrder));
        markSettled('orders');
      },
      onListenerError('orders', 'orders')
    );

    return () => {
      unsubDrivers();
      unsubDriverSic();
      unsubDriverLicenses();
      unsubLeaves();
      unsubSicTrainings();
      unsubTrainingBookings();
      unsubTrucks();
      unsubMaintenance();
      unsubMovementTypes();
      unsubMovements();
      unsubWorkshops();
      unsubDieselCards();
      unsubVehicleExpiries();
      unsubTrailers();
      unsubTanks();
      unsubProducts();
      unsubCustomers();
      unsubSites();
      unsubCollectionPoints();
      unsubDeliveryAreas();
      unsubOrders();
    };
  }, [isCloudMode, uid]);

  useEffect(() => {
    if (!isCloudMode || !uid || !isOwnerAdmin) {
      setCloudAuthorizedUsers([]);
      return;
    }
    const unsub = onSnapshot(
      query(collection(db, 'authorizedUsers'), where('workspaceId', '==', WORKSPACE_ID), limit(100)),
      (snap) => {
        setCloudAuthorizedUsers(snap.docs.map((d) => d.data() as AuthorizedUser));
      },
      (err) => {
        logFirestoreListenerError(err, OperationType.LIST, 'authorizedUsers');
      }
    );
    return unsub;
  }, [isCloudMode, uid, isOwnerAdmin]);

const areasConvertedRef = useRef(false);
  const areasBlockedRef = useRef(false);

  useEffect(() => {
    if (
      !isCloudMode ||
      !uid ||
      !isOwnerAdmin || // remove if dispatchers are allowed to seed deliveryAreas in rules
      loadingData ||
      areasConvertedRef.current ||
      areasBlockedRef.current
    ) {
      return;
    }

    const storageKey = `spc_areas_converted_v1_${WORKSPACE_ID}`;
    try {
      if (window.localStorage.getItem(storageKey) === '1') {
        areasConvertedRef.current = true;
        return;
      }
    } catch {
      // Ignore storage access errors
    }

    if (cloudDeliveryAreas.length > 0) {
      areasConvertedRef.current = true;
      try {
        window.localStorage.setItem(storageKey, '1');
      } catch {
        // Ignore storage write errors
      }
      return;
    }

    const defaults = createDefaultDeliveryAreas(uid, WORKSPACE_ID);
    const missing = defaults;

    if (missing.length === 0) {
      areasConvertedRef.current = true;
      try {
        window.localStorage.setItem(storageKey, '1');
      } catch {
        // Ignore storage write errors
      }
      return;
    }

    // Lock in-flight before committing so cloudDeliveryAreas updates don't overlap
    areasConvertedRef.current = true;

    void commitBatchOperations(
      missing.map((area) => (batch) => {
        batch.set(doc(db, 'deliveryAreas', area.id), {
          id: area.id,
          ownerId: uid,
          workspaceId: WORKSPACE_ID,
          name: clampStr(area.name, 80),
          country: area.country === 'Singapore' ? 'Singapore' : 'Malaysia',
          state: clampStr(area.country === 'Singapore' ? 'Singapore' : area.state, 60),
          notes: clampStr(area.notes ?? '', 200),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      })
    )
      .then(() => {
        try {
          window.localStorage.setItem(storageKey, '1');
        } catch {
          // Ignore storage write errors
        }
      })
      .catch((err: unknown) => {
        const classified = classifyFirestoreError(err);
        // Latch blocked on any permission, client-block, or offline failure so auto-seed never loops
        areasBlockedRef.current = true;
        console.warn(
          `[deliveryAreas] Auto-seed skipped (${classified.category}):`,
          classified.userMessage
        );
      });
  }, [isCloudMode, uid, isOwnerAdmin, loadingData, cloudDeliveryAreas]);

  const updateLocal = useCallback(
    (updater: (prev: LocalWorkspaceState) => LocalWorkspaceState) => {
      setLocalState((prev) => updater(prev));
    },
    []
  );

  const rawDrivers = isCloudMode ? cloudDrivers : localState.drivers;
  const driverSicRecords = isCloudMode ? cloudDriverSicRecords : localState.driverSicRecords;
  const driverLicenseRecords = isCloudMode
    ? cloudDriverLicenseRecords
    : localState.driverLicenseRecords;
  const drivers = useMemo(
    () => hydrateDriverRecords(rawDrivers, driverSicRecords, driverLicenseRecords),
    [rawDrivers, driverSicRecords, driverLicenseRecords]
  );
  const driverLeaves = isCloudMode ? cloudDriverLeaves : localState.driverLeaves;
  const sicTrainings = isCloudMode ? cloudSicTrainings : localState.sicTrainings;
  const sicCatalog: CustomerSicSpec[] = useMemo(
    () => getEffectiveSicCatalog(sicTrainings),
    [sicTrainings]
  );
  useEffect(() => {
    syncRegisteredSicCatalog(sicTrainings);
  }, [sicTrainings]);
  const driverTrainingBookings = isCloudMode
    ? cloudDriverTrainingBookings
    : localState.driverTrainingBookings;
  const trucks = useMemo(
    () =>
      (isCloudMode ? cloudTrucks : localState.trucks).map((t) => ({
        ...t,
        truckClass: normalizeTruckClass(t.truckClass),
      })),
    [isCloudMode, cloudTrucks, localState.trucks]
  );
  const maintenancePlans = isCloudMode
    ? cloudMaintenancePlans
    : localState.maintenancePlans;
  const truckMovementTypes = isCloudMode
    ? cloudTruckMovementTypes
    : localState.truckMovementTypes;
  const truckMovements = isCloudMode ? cloudTruckMovements : localState.truckMovements;
  const workshops = isCloudMode ? cloudWorkshops : localState.workshops;
  const deliveryAreas = isCloudMode ? cloudDeliveryAreas : localState.deliveryAreas;
  const dieselCards = isCloudMode ? cloudDieselCards : localState.dieselCards;
  const vehicleExpiryRecords = isCloudMode
    ? cloudVehicleExpiryRecords
    : localState.vehicleExpiryRecords;
  const trailers = useMemo(
    () =>
      (isCloudMode ? cloudTrailers : localState.trailers).map((r) => ({
        ...r,
        chassisType: normalizeTrailerChassisType(r.chassisType),
      })),
    [isCloudMode, cloudTrailers, localState.trailers]
  );
  const tanks = isCloudMode ? cloudTanks : localState.tanks;
  const products = useMemo(
    () =>
      isCloudMode
        ? mergeWithDefaultProducts(cloudProducts, uid || 'shared')
        : mergeWithDefaultProducts(localState.products),
    [isCloudMode, cloudProducts, uid, localState.products]
  );
  useEffect(() => {
    syncRegisteredProducts(products);
  }, [products]);
  const customers = isCloudMode ? cloudCustomers : localState.customers;
  const sites = isCloudMode ? cloudSites : localState.sites;
  const collectionPoints = isCloudMode
    ? cloudCollectionPoints
    : localState.collectionPoints;
  const orders = useMemo(
    () =>
      (isCloudMode ? cloudOrders : localState.orders).map((o) => ({
        ...o,
        status: normalizeOrderStatus(o.status),
        soNumber: o.soNumber ?? '',
        collectionDate: getOrderCollectionDate(o),
      })),
    [isCloudMode, cloudOrders, localState.orders]
  );

  const formatFirebaseAuthError = (error: unknown, fallback: string): string => {
    const code = (error as { code?: string })?.code ?? '';
    switch (code) {
      case 'auth/invalid-credential':
      case 'auth/wrong-password':
      case 'auth/user-not-found':
        return 'Incorrect email or password.';
      case 'auth/invalid-email':
        return 'Enter a valid email address.';
      case 'auth/email-already-in-use':
        return 'An account with this email already exists. Sign in instead.';
      case 'auth/weak-password':
        return 'Password must be at least 6 characters.';
      case 'auth/too-many-requests':
        return 'Too many attempts. Please wait a moment and try again.';
      case 'auth/operation-not-allowed':
        return 'Email/Password sign-in is not enabled yet in Firebase Console (Authentication → Sign-in method).';
      default:
        return error instanceof Error ? error.message : fallback;
    }
  };

  const signInWithEmail = useCallback(
    async (email: string, password: string, rememberMe: boolean): Promise<boolean> => {
      setAuthError(null);
      const cleanEmail = normalizeEmail(email);
      if (!isValidEmailAddress(cleanEmail)) {
        setAuthError('Enter a valid email address.');
        return false;
      }
      if (!password) {
        setAuthError('Enter your password.');
        return false;
      }
      try {
        await setPersistence(
          auth,
          rememberMe ? browserLocalPersistence : browserSessionPersistence
        );
        await signInWithEmailAndPassword(auth, cleanEmail, password);
        if (auth.currentUser) {
          await auth.currentUser.getIdToken(true).catch(() => undefined);
          setUser(auth.currentUser);
          setAuthRevision((n) => n + 1);
        }
        return true;
      } catch (error) {
        setAuthError(formatFirebaseAuthError(error, 'Sign-in failed.'));
        return false;
      }
    },
    []
  );

  const resendVerificationEmail = useCallback(async (): Promise<boolean> => {
    setAuthError(null);
    if (!auth.currentUser) return false;
    try {
      await sendEmailVerification(auth.currentUser);
      return true;
    } catch (error) {
      setAuthError(formatFirebaseAuthError(error, 'Could not send verification email.'));
      return false;
    }
  }, []);

  const refreshAuthUser = useCallback(async (): Promise<boolean> => {
    setAuthError(null);
    if (!auth.currentUser) return false;
    try {
      await auth.currentUser.reload();
      await auth.currentUser.getIdToken(true);
      setUser(auth.currentUser);
      setAuthRevision((n) => n + 1);
      return Boolean(auth.currentUser?.emailVerified);
    } catch (error) {
      setAuthError(formatFirebaseAuthError(error, 'Could not refresh verification status.'));
      return false;
    }
  }, []);

  const signOutUser = useCallback(async () => {
    setAuthError(null);
    purgeLocalWorkspaceStorage();
    setLocalState(createEmptyLocalWorkspace());
    driverMasterSyncStartedRef.current = false;
    try {
      window.sessionStorage.removeItem(DRIVER_MASTER_SYNC_SESSION_KEY);
    } catch {
      // Ignore sessionStorage errors
    }
    await signOut(auth);
  }, []);

  const syncCloudDriverMasterRecords = useCallback(async () => {
    if (!isCloudMode || !uid || !isOwnerAdmin) return;
    const master = createInitialDriverDataset(uid, WORKSPACE_ID);
    const masterSicById = new Map(master.driverSicRecords.map((r) => [r.driverId, r]));
    const masterLicById = new Map(master.driverLicenseRecords.map((r) => [r.driverId, r]));

    const driverOps: Array<(batch: WriteBatch) => void> = [];
    const subRecordOps: Array<(batch: WriteBatch) => void> = [];
    const now = serverTimestamp();

    const cloudDriverById = new Map(cloudDrivers.map((d) => [d.id, d]));
    const cloudDriverByStaff = new Map<string, Driver>();
    const cloudDriverByName = new Map<string, Driver>();
    for (const d of cloudDrivers) {
      const sKey = (d.staffNo || '').trim().toUpperCase();
      if (sKey && !cloudDriverByStaff.has(sKey)) cloudDriverByStaff.set(sKey, d);
      const nKey = (d.name || '').trim().toLowerCase();
      if (nKey && !cloudDriverByName.has(nKey)) cloudDriverByName.set(nKey, d);
    }

    const cloudSicByDriver = new Map<string, DriverSicRecord>();
    for (const r of cloudDriverSicRecords) {
      cloudSicByDriver.set(r.driverId || r.id, r);
    }

    const cloudLicByDriver = new Map<string, DriverLicenseRecord>();
    for (const r of cloudDriverLicenseRecords) {
      cloudLicByDriver.set(r.driverId || r.id, r);
    }

    const cloudTruckIdSet = new Set(cloudTrucks.map((t) => t.id));
    const handledLicIds = new Set<string>();

    for (const masterDriver of master.drivers) {
      const existing =
        cloudDriverById.get(masterDriver.id) ??
        cloudDriverByStaff.get(masterDriver.staffNo.trim().toUpperCase()) ??
        cloudDriverByName.get(masterDriver.name.trim().toLowerCase());

      const targetDriverId = existing?.id ?? masterDriver.id;
      const resolvedMainTruckId =
        (existing?.mainTruckId || '').trim() ||
        (cloudTruckIdSet.has(masterDriver.mainTruckId) ? masterDriver.mainTruckId : masterDriver.mainTruckId);

      if (!existing) {
        driverOps.push((batch) => {
          batch.set(doc(db, 'drivers', targetDriverId), {
            ...masterDriver,
            id: targetDriverId,
            ownerId: uid,
            workspaceId: WORKSPACE_ID,
            mainTruckId: clampStr(resolvedMainTruckId, FIELD_LIMITS.idMax),
            createdAt: now,
            updatedAt: now,
          });
        });
      } else {
        const nextStaffNo = clampStr((existing.staffNo || '').trim() || masterDriver.staffNo, FIELD_LIMITS.staffNoMax);
        const nextName = clampStr((existing.name || '').trim() || masterDriver.name, FIELD_LIMITS.nameMax);
        const nextJoined = clampStr((existing.dateJoined || '').trim() || masterDriver.dateJoined, FIELD_LIMITS.dateMax);
        const nextResigned = clampStr((existing.dateResigned || '').trim() || masterDriver.dateResigned, FIELD_LIMITS.dateMax);
        const nextEmpStatus: EmploymentStatus =
          existing.employmentStatus === 'NON ACTIVE' ? 'NON ACTIVE' : masterDriver.employmentStatus;
        const nextNric = clampStr((existing.newNric || '').trim() || masterDriver.newNric, FIELD_LIMITS.nricMax);
        const nextDob = clampStr((existing.dateOfBirth || '').trim() || masterDriver.dateOfBirth, FIELD_LIMITS.dateMax);
        const nextBlood = clampStr((existing.bloodGroup || '').trim() || masterDriver.bloodGroup, FIELD_LIMITS.bloodGroupMax);
        const nextNationality = clampStr((existing.nationality || '').trim() || masterDriver.nationality, FIELD_LIMITS.nationalityMax);
        const nextPassportNo = clampStr((existing.passportNo || '').trim() || masterDriver.passportNo, FIELD_LIMITS.passportNoMax);
        const nextPassportExpiry = clampStr((existing.passportExpiry || '').trim() || masterDriver.passportExpiry, FIELD_LIMITS.dateMax);
        const nextEmail = clampStr((existing.email || '').trim() || masterDriver.email, FIELD_LIMITS.emailMax);
        const nextWorkPhone = clampStr((existing.workPhone || '').trim() || masterDriver.workPhone, FIELD_LIMITS.phoneMax);
        const nextPersonalPhone = clampStr((existing.personalPhone || '').trim() || masterDriver.personalPhone, FIELD_LIMITS.phoneMax);
        const nextEmergencyPhone = clampStr((existing.emergencyPhone || '').trim() || masterDriver.emergencyPhone, FIELD_LIMITS.phoneMax);
        const nextPhone = clampStr(
          getDriverPrimaryPhone({
            workPhone: nextWorkPhone,
            personalPhone: nextPersonalPhone,
            phone: existing.phone,
          }).number || masterDriver.phone,
          FIELD_LIMITS.phoneMax
        );
        const nextDepot = clampDepot(existing.homeDepot || masterDriver.homeDepot);
        const nextMainTruck = clampStr(resolvedMainTruckId, FIELD_LIMITS.idMax);
        const nextProducts =
          Array.isArray(existing.allowedProducts) && existing.allowedProducts.length > 0
            ? clampAllowedProducts(existing.allowedProducts)
            : masterDriver.allowedProducts;
        const nextAnnual = clampDaysCount(existing.annualLeaveEntitlement, DEFAULT_ANNUAL_LEAVE_DAYS);
        const nextExtraAnnual = clampDaysCount(existing.extraAnnualLeave, 0);
        const nextMc = clampDaysCount(existing.mcEntitlement, DEFAULT_MC_DAYS);
        const nextExtraMc = clampDaysCount(existing.extraMcLeave, 0);
        const nextHazmat = Boolean(existing.hazmatCertified || masterDriver.hazmatCertified);
        const nextAvail = existing.availability || masterDriver.availability;
        const nextExp =
          typeof existing.experienceYears === 'number' && existing.experienceYears > 0
            ? existing.experienceYears
            : computeExperienceYears(nextJoined, nextResigned);

        const changed =
          (existing.staffNo || '') !== nextStaffNo ||
          (existing.name || '') !== nextName ||
          (existing.dateJoined || '') !== nextJoined ||
          (existing.dateResigned || '') !== nextResigned ||
          existing.employmentStatus !== nextEmpStatus ||
          (existing.newNric || '') !== nextNric ||
          (existing.dateOfBirth || '') !== nextDob ||
          (existing.bloodGroup || '') !== nextBlood ||
          (existing.nationality || '') !== nextNationality ||
          (existing.passportNo || '') !== nextPassportNo ||
          (existing.passportExpiry || '') !== nextPassportExpiry ||
          (existing.email || '') !== nextEmail ||
          (existing.workPhone || '') !== nextWorkPhone ||
          (existing.personalPhone || '') !== nextPersonalPhone ||
          (existing.emergencyPhone || '') !== nextEmergencyPhone ||
          (existing.phone || '') !== nextPhone ||
          existing.homeDepot !== nextDepot ||
          (existing.mainTruckId || '') !== nextMainTruck ||
          JSON.stringify(existing.allowedProducts || []) !== JSON.stringify(nextProducts) ||
          Boolean(existing.hazmatCertified) !== nextHazmat ||
          existing.experienceYears !== nextExp;

        if (changed) {
          driverOps.push((batch) => {
            batch.update(doc(db, 'drivers', targetDriverId), {
              staffNo: nextStaffNo,
              name: nextName,
              dateJoined: nextJoined,
              dateResigned: nextResigned,
              employmentStatus: nextEmpStatus,
              newNric: nextNric,
              dateOfBirth: nextDob,
              bloodGroup: nextBlood,
              nationality: nextNationality,
              passportNo: nextPassportNo,
              passportExpiry: nextPassportExpiry,
              email: nextEmail,
              workPhone: nextWorkPhone,
              personalPhone: nextPersonalPhone,
              emergencyPhone: nextEmergencyPhone,
              phone: nextPhone,
              homeDepot: nextDepot,
              mainTruckId: nextMainTruck,
              allowedProducts: nextProducts,
              annualLeaveEntitlement: nextAnnual,
              extraAnnualLeave: nextExtraAnnual,
              mcEntitlement: nextMc,
              extraMcLeave: nextExtraMc,
              hazmatCertified: nextHazmat,
              availability: nextAvail,
              experienceYears: nextExp,
              updatedAt: now,
            });
          });
        }
      }

      const masterSic = masterSicById.get(masterDriver.id);
      if (masterSic) {
        const existingSic = cloudSicByDriver.get(targetDriverId);
        const mergedTrainings = clampCustomerTrainings({
          ...masterSic.trainings,
          ...(existingSic?.trainings ?? {}),
        });
        if (!existingSic) {
          subRecordOps.push((batch) => {
            batch.set(doc(db, 'driverSicRecords', targetDriverId), {
              id: targetDriverId,
              ownerId: uid,
              workspaceId: WORKSPACE_ID,
              driverId: targetDriverId,
              trainings: mergedTrainings,
              createdAt: now,
              updatedAt: now,
            });
          });
        } else if (
          stableRecordSignature(existingSic.trainings) !== stableRecordSignature(mergedTrainings)
        ) {
          subRecordOps.push((batch) => {
            batch.update(doc(db, 'driverSicRecords', existingSic.id), {
              trainings: mergedTrainings,
              updatedAt: now,
            });
          });
        }
      }

      const masterLic = masterLicById.get(masterDriver.id);
      if (masterLic) {
        const existingLic = cloudLicByDriver.get(targetDriverId);
        if (existingLic) {
          handledLicIds.add(existingLic.id);
        }
        const mergedCdlNo = clampStr((existingLic?.cdlNo || '').trim() || masterLic.cdlNo, FIELD_LIMITS.cdlNoMax);
        const mergedCdlClass = clampStr((existingLic?.cdlClass || '').trim() || masterLic.cdlClass, FIELD_LIMITS.cdlClassMax);
        const mergedCdlExpiry = clampStr((existingLic?.cdlExpiry || '').trim() || masterLic.cdlExpiry, FIELD_LIMITS.dateMax);
        const mergedGdlNo = clampStr((existingLic?.gdlNo || '').trim() || masterLic.gdlNo, FIELD_LIMITS.gdlNoMax);
        const mergedGdlExpiry = clampStr((existingLic?.gdlExpiry || '').trim() || masterLic.gdlExpiry, FIELD_LIMITS.dateMax);
        const mergedMedExpiry = clampStr(
          (existingLic?.medicalCheckupExpiry || '').trim() || masterLic.medicalCheckupExpiry,
          FIELD_LIMITS.dateMax
        );
        const mergedPasses = clampDriverPasses({
          ...masterLic.driverPasses,
          ...(existingLic?.driverPasses ?? {}),
        });
        const mergedJip = clampJurongIslandPass({
          passNo: (existingLic?.jurongIslandPass?.passNo || '').trim() || masterLic.jurongIslandPass.passNo,
          sponsoredBy:
            (existingLic?.jurongIslandPass?.sponsoredBy || '').trim() ||
            masterLic.jurongIslandPass.sponsoredBy,
          issuedOn:
            (existingLic?.jurongIslandPass?.issuedOn || '').trim() ||
            masterLic.jurongIslandPass.issuedOn,
          expiryDate:
            (existingLic?.jurongIslandPass?.expiryDate || '').trim() ||
            masterLic.jurongIslandPass.expiryDate,
        });

        if (!existingLic) {
          subRecordOps.push((batch) => {
            batch.set(doc(db, 'driverLicenseRecords', targetDriverId), {
              id: targetDriverId,
              ownerId: uid,
              workspaceId: WORKSPACE_ID,
              driverId: targetDriverId,
              cdlNo: mergedCdlNo,
              cdlClass: mergedCdlClass,
              cdlExpiry: mergedCdlExpiry,
              gdlNo: mergedGdlNo,
              gdlExpiry: mergedGdlExpiry,
              medicalCheckupExpiry: mergedMedExpiry,
              driverPasses: mergedPasses,
              jurongIslandPass: mergedJip,
              createdAt: now,
              updatedAt: now,
            });
          });
        } else {
          const hadInvalidPassKey = Object.keys(existingLic.driverPasses || {}).some(
            (k) => !VALID_PASS_KEYS.has(k)
          );
          const licChanged =
            hadInvalidPassKey ||
            (existingLic.cdlNo || '') !== mergedCdlNo ||
            (existingLic.cdlClass || '') !== mergedCdlClass ||
            (existingLic.cdlExpiry || '') !== mergedCdlExpiry ||
            (existingLic.gdlNo || '') !== mergedGdlNo ||
            (existingLic.gdlExpiry || '') !== mergedGdlExpiry ||
            (existingLic.medicalCheckupExpiry || '') !== mergedMedExpiry ||
            stableRecordSignature(existingLic.driverPasses) !==
              stableRecordSignature(mergedPasses) ||
            JSON.stringify(clampJurongIslandPass(existingLic.jurongIslandPass)) !==
              JSON.stringify(mergedJip);

          if (licChanged) {
            subRecordOps.push((batch) => {
              batch.update(doc(db, 'driverLicenseRecords', existingLic.id), {
                cdlNo: mergedCdlNo,
                cdlClass: mergedCdlClass,
                cdlExpiry: mergedCdlExpiry,
                gdlNo: mergedGdlNo,
                gdlExpiry: mergedGdlExpiry,
                medicalCheckupExpiry: mergedMedExpiry,
                driverPasses: mergedPasses,
                jurongIslandPass: mergedJip,
                updatedAt: now,
              });
            });
          }
        }
      }
    }

    for (const lic of cloudDriverLicenseRecords) {
      if (handledLicIds.has(lic.id)) continue;
      const hasLegacyPass = Object.keys(lic.driverPasses || {}).some(
        (k) => !VALID_PASS_KEYS.has(k)
      );
      if (hasLegacyPass) {
        const cleanedPasses = clampDriverPasses(lic.driverPasses);
        subRecordOps.push((batch) => {
          batch.update(doc(db, 'driverLicenseRecords', lic.id), {
            driverPasses: cleanedPasses,
            updatedAt: now,
          });
        });
      }
    }

    try {
      if (driverOps.length > 0) {
        await commitBatchOperations(driverOps, 200);
      }
      if (subRecordOps.length > 0) {
        await commitBatchOperations(subRecordOps, 200);
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'drivers_master_sync');
    }
  }, [
    isCloudMode,
    uid,
    isOwnerAdmin,
    cloudDrivers,
    cloudDriverSicRecords,
    cloudDriverLicenseRecords,
    cloudTrucks,
  ]);

  useEffect(() => {
    if (
      !isCloudMode ||
      !uid ||
      !isOwnerAdmin ||
      loadingData ||
      cloudDrivers.length === 0 ||
      driverMasterSyncStartedRef.current
    ) {
      return;
    }
    try {
      if (window.sessionStorage.getItem(DRIVER_MASTER_SYNC_SESSION_KEY) === '1') {
        driverMasterSyncStartedRef.current = true;
        return;
      }
      window.sessionStorage.setItem(DRIVER_MASTER_SYNC_SESSION_KEY, '1');
    } catch {
      // Ignore sessionStorage restrictions
    }
    driverMasterSyncStartedRef.current = true;
    void syncCloudDriverMasterRecords().catch(() => undefined);
  }, [isCloudMode, uid, isOwnerAdmin, loadingData, cloudDrivers.length, syncCloudDriverMasterRecords]);

  const seedCloudSampleFleet = useCallback(async () => {
    if (!isCloudMode || !uid || cloudSeeded) return;
    const seed = createCompactCloudSeed(uid);
    const ops: Array<(batch: WriteBatch) => void> = [];
    const now = serverTimestamp();

    for (const p of seed.products) {
      ops.push((b) => b.set(doc(db, 'products', p.id), { ...p, createdAt: now, updatedAt: now }));
    }
    for (const c of seed.customers) {
      ops.push((b) => b.set(doc(db, 'customers', c.id), { ...c, createdAt: now, updatedAt: now }));
    }
    for (const s of seed.sites) {
      ops.push((b) => b.set(doc(db, 'customerSites', s.id), { ...s, createdAt: now, updatedAt: now }));
    }
    for (const cp of seed.collectionPoints) {
      ops.push((b) => b.set(doc(db, 'collectionPoints', cp.id), { ...cp, createdAt: now, updatedAt: now }));
    }
    for (const d of seed.drivers) {
      ops.push((b) => b.set(doc(db, 'drivers', d.id), { ...d, createdAt: now, updatedAt: now }));
    }
    for (const sic of seed.driverSicRecords) {
      ops.push((b) => b.set(doc(db, 'driverSicRecords', sic.id), { ...sic, createdAt: now, updatedAt: now }));
    }
    for (const lic of seed.driverLicenseRecords) {
      ops.push((b) => b.set(doc(db, 'driverLicenseRecords', lic.id), { ...lic, createdAt: now, updatedAt: now }));
    }
    for (const lv of seed.driverLeaves) {
      ops.push((b) => b.set(doc(db, 'driverLeaves', lv.id), { ...lv, createdAt: now, updatedAt: now }));
    }
    for (const t of seed.trucks) {
      ops.push((b) => b.set(doc(db, 'trucks', t.id), { ...t, createdAt: now, updatedAt: now }));
    }
    for (const mp of seed.maintenancePlans) {
      ops.push((b) => b.set(doc(db, 'maintenancePlans', mp.id), { ...mp, createdAt: now, updatedAt: now }));
    }
    for (const mt of seed.truckMovementTypes) {
      ops.push((b) => b.set(doc(db, 'truckMovementTypes', mt.id), { ...mt, createdAt: now, updatedAt: now }));
    }
    for (const wrk of seed.workshops) {
      ops.push((b) => b.set(doc(db, 'workshops', wrk.id), { ...wrk, createdAt: now, updatedAt: now }));
    }
    for (const mv of seed.truckMovements) {
      ops.push((b) => b.set(doc(db, 'truckMovements', mv.id), { ...mv, createdAt: now, updatedAt: now }));
    }
    for (const r of seed.trailers) {
      ops.push((b) => b.set(doc(db, 'trailers', r.id), { ...r, createdAt: now, updatedAt: now }));
    }
    for (const k of seed.tanks) {
      ops.push((b) => b.set(doc(db, 'tanks', k.id), { ...k, createdAt: now, updatedAt: now }));
    }
    for (const dc of seed.dieselCards) {
      ops.push((b) => b.set(doc(db, 'dieselCards', dc.id), { ...dc, createdAt: now, updatedAt: now }));
    }
    for (const vr of seed.vehicleExpiryRecords) {
      ops.push((b) => b.set(doc(db, 'vehicleExpiryRecords', vr.id), { ...vr, createdAt: now, updatedAt: now }));
    }
    for (const o of seed.orders) {
      ops.push((b) => b.set(doc(db, 'orders', o.id), { ...o, createdAt: now, updatedAt: now }));
    }

    try {
      await commitBatchOperations(ops, 200);
      setCloudSeeded(true);
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'batch_seed');
    }
  }, [isCloudMode, uid, cloudSeeded]);

  const saveDriver = useCallback(
    async (input: Omit<Driver, 'id' | 'ownerId'> & { id?: string }) => {
      const id = input.id && ID_REGEX.test(input.id) ? input.id : makeValidId('drv');
      const employmentStatus: EmploymentStatus =
        input.employmentStatus === 'NON ACTIVE' ? 'NON ACTIVE' : 'ACTIVE';
      const dateJoined = clampStr(input.dateJoined ?? '', FIELD_LIMITS.dateMax);
      const dateResigned = clampStr(input.dateResigned ?? '', FIELD_LIMITS.dateMax);
      const workPhone = clampStr(input.workPhone ?? '', FIELD_LIMITS.phoneMax);
      const personalPhone = clampStr(input.personalPhone ?? '', FIELD_LIMITS.phoneMax);
      const primaryPhone = clampStr(
        getDriverPrimaryPhone({ workPhone, personalPhone, phone: input.phone }).number,
        FIELD_LIMITS.phoneMax
      );

      const sanitized: Driver = {
        id,
        ownerId: isCloudMode ? uid : 'local-dispatcher',
        workspaceId: WORKSPACE_ID,
        staffNo: clampStr(input.staffNo ?? '', FIELD_LIMITS.staffNoMax),
        name: clampStr(input.name, FIELD_LIMITS.nameMax),
        dateJoined,
        dateResigned,
        employmentStatus,
        newNric: clampStr(input.newNric ?? '', FIELD_LIMITS.nricMax),
        dateOfBirth: clampStr(input.dateOfBirth ?? '', FIELD_LIMITS.dateMax),
        bloodGroup: clampStr(input.bloodGroup ?? '', FIELD_LIMITS.bloodGroupMax),
        nationality: clampStr(input.nationality ?? 'Malaysian', FIELD_LIMITS.nationalityMax),
        passportNo: clampStr(input.passportNo ?? '', FIELD_LIMITS.passportNoMax),
        passportExpiry: clampStr(input.passportExpiry ?? '', FIELD_LIMITS.dateMax),
        email: clampStr(input.email ?? '', FIELD_LIMITS.emailMax),
        workPhone,
        personalPhone,
        emergencyPhone: clampStr(input.emergencyPhone ?? '', FIELD_LIMITS.phoneMax),
        phone: primaryPhone,
        homeDepot: clampDepot(input.homeDepot),
        mainTruckId: clampStr(input.mainTruckId, FIELD_LIMITS.idMax),
        allowedProducts: clampAllowedProducts(input.allowedProducts),
        annualLeaveEntitlement: clampDaysCount(
          input.annualLeaveEntitlement,
          DEFAULT_ANNUAL_LEAVE_DAYS
        ),
        extraAnnualLeave: clampDaysCount(input.extraAnnualLeave, 0),
        mcEntitlement: clampDaysCount(input.mcEntitlement, DEFAULT_MC_DAYS),
        extraMcLeave: clampDaysCount(input.extraMcLeave, 0),
        hazmatCertified: Boolean(input.hazmatCertified),
        availability: input.availability,
        experienceYears: computeExperienceYears(dateJoined, dateResigned),
      };

      if (!isCloudMode) {
        updateLocal((prev) => ({
          ...prev,
          drivers: prev.drivers.some((d) => d.id === id)
            ? prev.drivers.map((d) => (d.id === id ? sanitized : d))
            : [sanitized, ...prev.drivers],
        }));
        return;
      }

      const exists = cloudDrivers.some((d) => d.id === id);
      const path = `drivers/${id}`;
      try {
        if (exists) {
          await updateDoc(doc(db, 'drivers', id), {
            staffNo: sanitized.staffNo,
            name: sanitized.name,
            dateJoined: sanitized.dateJoined,
            dateResigned: sanitized.dateResigned,
            employmentStatus: sanitized.employmentStatus,
            newNric: sanitized.newNric,
            dateOfBirth: sanitized.dateOfBirth,
            bloodGroup: sanitized.bloodGroup,
            nationality: sanitized.nationality,
            passportNo: sanitized.passportNo,
            passportExpiry: sanitized.passportExpiry,
            email: sanitized.email,
            workPhone: sanitized.workPhone,
            personalPhone: sanitized.personalPhone,
            emergencyPhone: sanitized.emergencyPhone,
            phone: sanitized.phone,
            homeDepot: sanitized.homeDepot,
            mainTruckId: sanitized.mainTruckId,
            allowedProducts: sanitized.allowedProducts,
            annualLeaveEntitlement: sanitized.annualLeaveEntitlement,
            extraAnnualLeave: sanitized.extraAnnualLeave,
            mcEntitlement: sanitized.mcEntitlement,
            extraMcLeave: sanitized.extraMcLeave,
            hazmatCertified: sanitized.hazmatCertified,
            availability: sanitized.availability,
            experienceYears: sanitized.experienceYears,
            updatedAt: serverTimestamp(),
          });
        } else {
          // Lightweight core payload on initial creation; HR/contact, SIC, and licenses are entered after creation.
          await setDoc(doc(db, 'drivers', id), {
            id: sanitized.id,
            ownerId: sanitized.ownerId,
            workspaceId: WORKSPACE_ID,
            staffNo: sanitized.staffNo,
            name: sanitized.name,
            employmentStatus: 'ACTIVE',
            homeDepot: sanitized.homeDepot,
            mainTruckId: sanitized.mainTruckId,
            allowedProducts: sanitized.allowedProducts,
            annualLeaveEntitlement: sanitized.annualLeaveEntitlement,
            extraAnnualLeave: sanitized.extraAnnualLeave,
            mcEntitlement: sanitized.mcEntitlement,
            extraMcLeave: sanitized.extraMcLeave,
            hazmatCertified: sanitized.hazmatCertified,
            availability: sanitized.availability,
            experienceYears: 0,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }
      } catch (err) {
        handleFirestoreError(err, exists ? OperationType.UPDATE : OperationType.CREATE, path);
      }
    },
    [isCloudMode, uid, cloudDrivers, updateLocal]
  );

  const saveDriverSicRecord = useCallback(
    async (driverId: string, trainings: Record<string, string>) => {
      if (!ID_REGEX.test(driverId)) {
        throw new Error('Invalid driver ID.');
      }
      const sanitized: DriverSicRecord = {
        id: driverId,
        ownerId: isCloudMode ? uid : 'local-dispatcher',
        workspaceId: WORKSPACE_ID,
        driverId,
        trainings: clampCustomerTrainings(trainings),
      };

      if (!isCloudMode) {
        updateLocal((prev) => ({
          ...prev,
          driverSicRecords: prev.driverSicRecords.some((r) => r.driverId === driverId)
            ? prev.driverSicRecords.map((r) => (r.driverId === driverId ? sanitized : r))
            : [...prev.driverSicRecords, sanitized],
        }));
        return;
      }

      const exists = cloudDriverSicRecords.some((r) => r.id === driverId);
      const path = `driverSicRecords/${driverId}`;
      try {
        if (exists) {
          await updateDoc(doc(db, 'driverSicRecords', driverId), {
            trainings: sanitized.trainings,
            updatedAt: serverTimestamp(),
          });
        } else {
          await setDoc(doc(db, 'driverSicRecords', driverId), {
            ...sanitized,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }
      } catch (err) {
        handleFirestoreError(err, exists ? OperationType.UPDATE : OperationType.CREATE, path);
      }
    },
    [isCloudMode, uid, cloudDriverSicRecords, updateLocal]
  );

  const saveDriverLicenseRecord = useCallback(
    async (
      driverId: string,
      input: {
        cdlNo: string;
        cdlClass: string;
        cdlExpiry: string;
        gdlNo: string;
        gdlExpiry: string;
        medicalCheckupExpiry: string;
        driverPasses: Record<string, string>;
        jurongIslandPass: JurongIslandPass;
      }
    ) => {
      if (!ID_REGEX.test(driverId)) {
        throw new Error('Invalid driver ID.');
      }
      const sanitized: DriverLicenseRecord = {
        id: driverId,
        ownerId: isCloudMode ? uid : 'local-dispatcher',
        workspaceId: WORKSPACE_ID,
        driverId,
        cdlNo: clampStr(input.cdlNo ?? '', FIELD_LIMITS.cdlNoMax),
        cdlClass: clampStr(input.cdlClass ?? '', FIELD_LIMITS.cdlClassMax),
        cdlExpiry: clampStr(input.cdlExpiry ?? '', FIELD_LIMITS.dateMax),
        gdlNo: clampStr(input.gdlNo ?? '', FIELD_LIMITS.gdlNoMax),
        gdlExpiry: clampStr(input.gdlExpiry ?? '', FIELD_LIMITS.dateMax),
        medicalCheckupExpiry: clampStr(input.medicalCheckupExpiry ?? '', FIELD_LIMITS.dateMax),
        driverPasses: clampDriverPasses(input.driverPasses),
        jurongIslandPass: clampJurongIslandPass(input.jurongIslandPass),
      };

      if (!isCloudMode) {
        updateLocal((prev) => ({
          ...prev,
          driverLicenseRecords: prev.driverLicenseRecords.some((r) => r.driverId === driverId)
            ? prev.driverLicenseRecords.map((r) => (r.driverId === driverId ? sanitized : r))
            : [...prev.driverLicenseRecords, sanitized],
        }));
        return;
      }

      const exists = cloudDriverLicenseRecords.some((r) => r.id === driverId);
      const path = `driverLicenseRecords/${driverId}`;
      try {
        if (exists) {
          await updateDoc(doc(db, 'driverLicenseRecords', driverId), {
            cdlNo: sanitized.cdlNo,
            cdlClass: sanitized.cdlClass,
            cdlExpiry: sanitized.cdlExpiry,
            gdlNo: sanitized.gdlNo,
            gdlExpiry: sanitized.gdlExpiry,
            medicalCheckupExpiry: sanitized.medicalCheckupExpiry,
            driverPasses: sanitized.driverPasses,
            jurongIslandPass: sanitized.jurongIslandPass,
            updatedAt: serverTimestamp(),
          });
        } else {
          await setDoc(doc(db, 'driverLicenseRecords', driverId), {
            ...sanitized,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }
      } catch (err) {
        handleFirestoreError(err, exists ? OperationType.UPDATE : OperationType.CREATE, path);
      }
    },
    [isCloudMode, uid, cloudDriverLicenseRecords, updateLocal]
  );

  const deleteDriver = useCallback(
    async (driverId: string) => {
      if (!isCloudMode) {
        updateLocal((prev) => ({
          ...prev,
          drivers: prev.drivers.filter((d) => d.id !== driverId),
          driverSicRecords: prev.driverSicRecords.filter((r) => r.driverId !== driverId),
          driverLicenseRecords: prev.driverLicenseRecords.filter((r) => r.driverId !== driverId),
          driverLeaves: prev.driverLeaves.filter((lv) => lv.driverId !== driverId),
        }));
        return;
      }
      try {
        const batch = writeBatch(db);
        batch.delete(doc(db, 'drivers', driverId));
        if (cloudDriverSicRecords.some((r) => r.id === driverId)) {
          batch.delete(doc(db, 'driverSicRecords', driverId));
        }
        if (cloudDriverLicenseRecords.some((r) => r.id === driverId)) {
          batch.delete(doc(db, 'driverLicenseRecords', driverId));
        }
        await batch.commit();
      } catch (err) {
        handleFirestoreError(err, OperationType.DELETE, `drivers/${driverId}`);
      }
    },
    [isCloudMode, cloudDriverSicRecords, cloudDriverLicenseRecords, updateLocal]
  );

  const saveDriverLeave = useCallback(
    async (input: Omit<DriverLeave, 'id' | 'ownerId'> & { id?: string }) => {
      const id = input.id && ID_REGEX.test(input.id) ? input.id : makeValidId('lv');
      const start = clampStr(input.startDate, FIELD_LIMITS.dateMax);
      const end = clampStr(input.endDate, FIELD_LIMITS.dateMax) || start;
      const sanitized: DriverLeave = {
        id,
        ownerId: isCloudMode ? uid : 'local-dispatcher',
        workspaceId: WORKSPACE_ID,
        driverId: clampStr(input.driverId, FIELD_LIMITS.idMax),
        leaveType: clampLeaveType(input.leaveType),
        startDate: start <= end ? start : end,
        endDate: start <= end ? end : start,
        notes: clampStr(input.notes, FIELD_LIMITS.notesMax),
      };

      if (!isCloudMode) {
        updateLocal((prev) => ({
          ...prev,
          driverLeaves: prev.driverLeaves.some((lv) => lv.id === id)
            ? prev.driverLeaves.map((lv) => (lv.id === id ? sanitized : lv))
            : [sanitized, ...prev.driverLeaves],
        }));
        return;
      }

      const exists = cloudDriverLeaves.some((lv) => lv.id === id);
      const path = `driverLeaves/${id}`;
      try {
        if (exists) {
          await updateDoc(doc(db, 'driverLeaves', id), {
            driverId: sanitized.driverId,
            leaveType: sanitized.leaveType,
            startDate: sanitized.startDate,
            endDate: sanitized.endDate,
            notes: sanitized.notes,
            updatedAt: serverTimestamp(),
          });
        } else {
          await setDoc(doc(db, 'driverLeaves', id), {
            ...sanitized,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }
      } catch (err) {
        handleFirestoreError(err, exists ? OperationType.UPDATE : OperationType.CREATE, path);
      }
    },
    [isCloudMode, uid, cloudDriverLeaves, updateLocal]
  );

  const deleteDriverLeave = useCallback(
    async (leaveId: string) => {
      if (!isCloudMode) {
        updateLocal((prev) => ({
          ...prev,
          driverLeaves: prev.driverLeaves.filter((lv) => lv.id !== leaveId),
        }));
        return;
      }
      try {
        await deleteDoc(doc(db, 'driverLeaves', leaveId));
      } catch (err) {
        handleFirestoreError(err, OperationType.DELETE, `driverLeaves/${leaveId}`);
      }
    },
    [isCloudMode, updateLocal]
  );

  const saveTruck = useCallback(
    async (input: Omit<Truck, 'id' | 'ownerId'> & { id?: string }) => {
      const id = input.id && ID_REGEX.test(input.id) ? input.id : makeValidId('trk');
      const normalizedClass = normalizeTruckClass(input.truckClass);
      const unitCode = clampStr(input.unitCode ?? '', FIELD_LIMITS.unitCodeMax);
      const expiryDates = sanitizeExpiryDates(input.expiryDates);
      const hasAnyExpiry = Object.values(expiryDates).some(Boolean);
      const sanitized: Truck = {
        id,
        ownerId: isCloudMode ? uid : 'local-dispatcher',
        workspaceId: WORKSPACE_ID,
        unitCode,
        plateNumber: clampStr(input.plateNumber, FIELD_LIMITS.plateMax),
        model: clampStr(input.model, FIELD_LIMITS.modelMax),
        truckClass: normalizedClass,
        mainProduct: clampProduct(input.mainProduct),
        status: input.status,
        homeDepot: clampDepot(input.homeDepot),
        expiryDates,
      };

      const plateKey = normalizePlateKey(sanitized.plateNumber);
      const unitKey = normalizeUnitCodeKey(unitCode);

      if (!isCloudMode) {
        updateLocal((prev) => ({
          ...prev,
          trucks: prev.trucks.some((t) => t.id === id)
            ? prev.trucks.map((t) => (t.id === id ? sanitized : t))
            : [sanitized, ...prev.trucks],
          vehicleExpiryRecords: prev.vehicleExpiryRecords.map((rec) => {
            const matched =
              rec.truckId === id ||
              (plateKey !== '' && normalizePlateKey(rec.truckPlate) === plateKey) ||
              (unitKey !== '' && normalizeUnitCodeKey(rec.unitCode) === unitKey);
            if (!matched) return rec;
            return {
              ...rec,
              truckId: id,
              unitCode: unitCode || rec.unitCode,
              truckDates: hasAnyExpiry
                ? mergeExpiryDatesNonDestructive(rec.truckDates, expiryDates)
                : rec.truckDates,
            };
          }),
          trailers: !truckCanPullTrailer(normalizedClass)
            ? prev.trailers.map((r) =>
                r.mainTruckId === id
                  ? { ...r, chassisType: normalizeTrailerChassisType(r.chassisType), mainTruckId: '' }
                  : r
              )
            : prev.trailers,
        }));
        return;
      }

      const exists = cloudTrucks.some((t) => t.id === id);
      const path = `trucks/${id}`;
      try {
        if (exists) {
          const batch = writeBatch(db);
          batch.update(doc(db, 'trucks', id), {
            unitCode: sanitized.unitCode,
            plateNumber: sanitized.plateNumber,
            model: sanitized.model,
            truckClass: sanitized.truckClass,
            mainProduct: sanitized.mainProduct,
            status: sanitized.status,
            homeDepot: sanitized.homeDepot,
            expiryDates: sanitized.expiryDates,
            updatedAt: serverTimestamp(),
          });
          for (const rec of cloudVehicleExpiryRecords) {
            const matched =
              rec.truckId === id ||
              (plateKey !== '' && normalizePlateKey(rec.truckPlate) === plateKey) ||
              (unitKey !== '' && normalizeUnitCodeKey(rec.unitCode) === unitKey);
            if (matched && (hasAnyExpiry || (unitCode && unitCode !== rec.unitCode) || rec.truckId !== id)) {
              batch.update(doc(db, 'vehicleExpiryRecords', rec.id), {
                truckId: id,
                unitCode: unitCode || rec.unitCode,
                truckDates: hasAnyExpiry
                  ? mergeExpiryDatesNonDestructive(rec.truckDates, expiryDates)
                  : rec.truckDates,
                updatedAt: serverTimestamp(),
              });
            }
          }
          if (!truckCanPullTrailer(normalizedClass)) {
            for (const r of cloudTrailers) {
              if (r.mainTruckId === id) {
                batch.update(doc(db, 'trailers', r.id), {
                  mainTruckId: '',
                  updatedAt: serverTimestamp(),
                });
              }
            }
          }
          await batch.commit();
        } else {
          await setDoc(doc(db, 'trucks', id), {
            ...sanitized,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }
      } catch (err) {
        handleFirestoreError(err, exists ? OperationType.UPDATE : OperationType.CREATE, path);
      }
    },
    [isCloudMode, uid, cloudTrucks, cloudTrailers, cloudVehicleExpiryRecords, updateLocal]
  );

  const deleteTruck = useCallback(
    async (truckId: string) => {
      if (!isCloudMode) {
        updateLocal((prev) => ({
          ...prev,
          trucks: prev.trucks.filter((t) => t.id !== truckId),
          maintenancePlans: prev.maintenancePlans.filter((m) => m.truckId !== truckId),
        }));
        return;
      }
      try {
        await deleteDoc(doc(db, 'trucks', truckId));
      } catch (err) {
        handleFirestoreError(err, OperationType.DELETE, `trucks/${truckId}`);
      }
    },
    [isCloudMode, updateLocal]
  );

  const saveSicTraining = useCallback(
    async (input: {
      id?: string;
      key: string;
      label: string;
      dateType: 'exp' | 'attd';
      notes?: string;
    }) => {
      const normalizedKey = normalizeSicKey(input.key || input.label);
      if (!normalizedKey || !SIC_KEY_REGEX.test(normalizedKey)) {
        throw new Error('SIC key must use letters, numbers, or underscores.');
      }
      const label = clampStr(input.label || normalizedKey, FIELD_LIMITS.sicLabelMax) || normalizedKey;
      const dateType: 'exp' | 'attd' = input.dateType === 'attd' ? 'attd' : 'exp';
      const id = input.id && ID_REGEX.test(input.id) ? input.id : toSicDocId(normalizedKey);
      const sanitized: SicTrainingDefinition = {
        id,
        ownerId: isCloudMode ? uid : 'local-dispatcher',
        workspaceId: WORKSPACE_ID,
        key: normalizedKey,
        label,
        dateType,
        notes: clampStr(input.notes ?? '', FIELD_LIMITS.notesMax),
        hidden: false,
      };

      if (!isCloudMode) {
        updateLocal((prev) => ({
          ...prev,
          sicTrainings: prev.sicTrainings.some((s) => s.id === id || s.key === normalizedKey)
            ? prev.sicTrainings.map((s) => (s.id === id || s.key === normalizedKey ? sanitized : s))
            : [...prev.sicTrainings, sanitized],
        }));
        return;
      }

      const exists = cloudSicTrainings.some((s) => s.id === id);
      const path = `sicTrainings/${id}`;
      try {
        if (exists) {
          await updateDoc(doc(db, 'sicTrainings', id), {
            key: sanitized.key,
            label: sanitized.label,
            dateType: sanitized.dateType,
            notes: sanitized.notes,
            hidden: false,
            updatedAt: serverTimestamp(),
          });
        } else {
          await setDoc(doc(db, 'sicTrainings', id), {
            ...sanitized,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }
      } catch (err) {
        handleFirestoreError(err, exists ? OperationType.UPDATE : OperationType.CREATE, path);
      }
    },
    [isCloudMode, uid, cloudSicTrainings, updateLocal]
  );

  const deleteSicTraining = useCallback(
    async (sicId: string) => {
      const normalizedKey = normalizeSicKey(sicId);
      const builtInMatch = CUSTOMER_SIC_CATALOG.find(
        (c) => c.key === sicId || toSicDocId(c.key) === sicId || c.key === normalizedKey
      );
      if (builtInMatch) {
        const docId = toSicDocId(builtInMatch.key);
        if (!isCloudMode) {
          updateLocal((prev) => {
            const existing = prev.sicTrainings.find(
              (s) => s.id === docId || s.key === builtInMatch.key
            );
            const hiddenEntry: SicTrainingDefinition = existing
              ? { ...existing, hidden: true }
              : {
                  id: docId,
                  ownerId: 'local-dispatcher',
                  workspaceId: WORKSPACE_ID,
                  key: builtInMatch.key,
                  label: builtInMatch.label,
                  dateType: builtInMatch.dateType,
                  notes: '',
                  hidden: true,
                };
            return {
              ...prev,
              sicTrainings: existing
                ? prev.sicTrainings.map((s) =>
                    s.id === docId || s.key === builtInMatch.key ? hiddenEntry : s
                  )
                : [...prev.sicTrainings, hiddenEntry],
            };
          });
          return;
        }
        const existing = cloudSicTrainings.find(
          (s) => s.id === docId || s.key === builtInMatch.key
        );
        const targetId = existing?.id ?? docId;
        const path = `sicTrainings/${targetId}`;
        try {
          if (existing) {
            await updateDoc(doc(db, 'sicTrainings', targetId), {
              hidden: true,
              updatedAt: serverTimestamp(),
            });
          } else {
            await setDoc(doc(db, 'sicTrainings', targetId), {
              id: targetId,
              ownerId: uid,
              workspaceId: WORKSPACE_ID,
              key: builtInMatch.key,
              label: builtInMatch.label,
              dateType: builtInMatch.dateType,
              notes: '',
              hidden: true,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });
          }
        } catch (err) {
          handleFirestoreError(err, existing ? OperationType.UPDATE : OperationType.CREATE, path);
        }
        return;
      }

      if (!isCloudMode) {
        updateLocal((prev) => ({
          ...prev,
          sicTrainings: prev.sicTrainings.filter((s) => s.id !== sicId && s.key !== sicId),
        }));
        return;
      }
      try {
        await deleteDoc(doc(db, 'sicTrainings', sicId));
      } catch (err) {
        handleFirestoreError(err, OperationType.DELETE, `sicTrainings/${sicId}`);
      }
    },
    [isCloudMode, uid, cloudSicTrainings, updateLocal]
  );

  const saveDriverTrainingBooking = useCallback(
    async (input: Omit<DriverTrainingBooking, 'id' | 'ownerId'> & { id?: string }) => {
      const id = input.id && ID_REGEX.test(input.id) ? input.id : makeValidId('trn');
      const start = clampStr(input.startDate, FIELD_LIMITS.dateMax);
      const end = clampStr(input.endDate, FIELD_LIMITS.dateMax) || start;
      const status: TrainingBookingStatus =
        input.status === 'completed' || input.status === 'cancelled'
          ? input.status
          : 'scheduled';
      const trainingType = clampStr(input.trainingType, FIELD_LIMITS.trainingTypeMax);
      if (!input.driverId) throw new Error('Select a driver for the training booking.');
      if (!trainingType) throw new Error('Enter a training type.');
      if (!start) throw new Error('Select a training date.');

      const sanitized: DriverTrainingBooking = {
        id,
        ownerId: isCloudMode ? uid : 'local-dispatcher',
        workspaceId: WORKSPACE_ID,
        driverId: clampStr(input.driverId, FIELD_LIMITS.idMax),
        truckId: clampStr(input.truckId ?? '', FIELD_LIMITS.idMax),
        trainingType,
        startDate: start <= end ? start : end,
        endDate: start <= end ? end : start,
        time: clampStr(input.time ?? '', FIELD_LIMITS.timeMax),
        location: clampStr(input.location ?? '', FIELD_LIMITS.locationMax),
        status,
        notes: clampStr(input.notes ?? '', FIELD_LIMITS.notesMax),
      };

      if (!isCloudMode) {
        updateLocal((prev) => ({
          ...prev,
          driverTrainingBookings: prev.driverTrainingBookings.some((b) => b.id === id)
            ? prev.driverTrainingBookings.map((b) => (b.id === id ? sanitized : b))
            : [sanitized, ...prev.driverTrainingBookings],
        }));
        return;
      }

      const exists = cloudDriverTrainingBookings.some((b) => b.id === id);
      const path = `driverTrainingBookings/${id}`;
      try {
        if (exists) {
          await updateDoc(doc(db, 'driverTrainingBookings', id), {
            driverId: sanitized.driverId,
            truckId: sanitized.truckId,
            trainingType: sanitized.trainingType,
            startDate: sanitized.startDate,
            endDate: sanitized.endDate,
            time: sanitized.time,
            location: sanitized.location,
            status: sanitized.status,
            notes: sanitized.notes,
            updatedAt: serverTimestamp(),
          });
        } else {
          await setDoc(doc(db, 'driverTrainingBookings', id), {
            ...sanitized,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }
      } catch (err) {
        handleFirestoreError(err, exists ? OperationType.UPDATE : OperationType.CREATE, path);
      }
    },
    [isCloudMode, uid, cloudDriverTrainingBookings, updateLocal]
  );

  const deleteDriverTrainingBooking = useCallback(
    async (bookingId: string) => {
      if (!isCloudMode) {
        updateLocal((prev) => ({
          ...prev,
          driverTrainingBookings: prev.driverTrainingBookings.filter((b) => b.id !== bookingId),
        }));
        return;
      }
      try {
        await deleteDoc(doc(db, 'driverTrainingBookings', bookingId));
      } catch (err) {
        handleFirestoreError(err, OperationType.DELETE, `driverTrainingBookings/${bookingId}`);
      }
    },
    [isCloudMode, updateLocal]
  );

  const saveMaintenancePlan = useCallback(
    async (input: Omit<MaintenancePlan, 'id' | 'ownerId'> & { id?: string }) => {
      const id = input.id && ID_REGEX.test(input.id) ? input.id : makeValidId('mnt');
      const start = clampStr(input.startDate, FIELD_LIMITS.dateMax);
      const end = clampStr(input.endDate, FIELD_LIMITS.dateMax) || start;
      const status: MaintenanceStatus =
        input.status === 'cancelled' ? 'cancelled' : 'scheduled';
      const assetType: MovementAssetType =
        input.assetType === 'trailer' || input.assetType === 'tank'
          ? input.assetType
          : input.trailerId && !input.truckId
          ? 'trailer'
          : input.tankId && !input.truckId
          ? 'tank'
          : 'truck';
      const sanitized: MaintenancePlan = {
        id,
        ownerId: isCloudMode ? uid : 'local-dispatcher',
        workspaceId: WORKSPACE_ID,
        assetType,
        truckId: assetType === 'truck' ? clampStr(input.truckId, FIELD_LIMITS.idMax) : '',
        trailerId: assetType === 'trailer' ? clampStr(input.trailerId ?? '', FIELD_LIMITS.idMax) : '',
        tankId: assetType === 'tank' ? clampStr(input.tankId ?? '', FIELD_LIMITS.idMax) : '',
        startDate: start <= end ? start : end,
        endDate: start <= end ? end : start,
        reason: clampStr(input.reason, FIELD_LIMITS.reasonMax) || 'Scheduled Service',
        status,
        notes: clampStr(input.notes, FIELD_LIMITS.notesMax),
      };

      if (!isCloudMode) {
        updateLocal((prev) => ({
          ...prev,
          maintenancePlans: prev.maintenancePlans.some((m) => m.id === id)
            ? prev.maintenancePlans.map((m) => (m.id === id ? sanitized : m))
            : [sanitized, ...prev.maintenancePlans],
        }));
        return;
      }

      const exists = cloudMaintenancePlans.some((m) => m.id === id);
      const path = `maintenancePlans/${id}`;
      try {
        if (exists) {
          await updateDoc(doc(db, 'maintenancePlans', id), {
            assetType: sanitized.assetType,
            truckId: sanitized.truckId,
            trailerId: sanitized.trailerId,
            tankId: sanitized.tankId,
            startDate: sanitized.startDate,
            endDate: sanitized.endDate,
            reason: sanitized.reason,
            status: sanitized.status,
            notes: sanitized.notes,
            updatedAt: serverTimestamp(),
          });
        } else {
          await setDoc(doc(db, 'maintenancePlans', id), {
            ...sanitized,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }
      } catch (err) {
        handleFirestoreError(err, exists ? OperationType.UPDATE : OperationType.CREATE, path);
      }
    },
    [isCloudMode, uid, cloudMaintenancePlans, updateLocal]
  );

  const cancelMaintenancePlan = useCallback(
    async (planId: string) => {
      if (!isCloudMode) {
        updateLocal((prev) => ({
          ...prev,
          maintenancePlans: prev.maintenancePlans.map((m) =>
            m.id === planId ? { ...m, status: 'cancelled' } : m
          ),
        }));
        return;
      }
      try {
        await updateDoc(doc(db, 'maintenancePlans', planId), {
          status: 'cancelled',
          updatedAt: serverTimestamp(),
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `maintenancePlans/${planId}`);
      }
    },
    [isCloudMode, updateLocal]
  );

  const deleteMaintenancePlan = useCallback(
    async (planId: string) => {
      if (!isCloudMode) {
        updateLocal((prev) => ({
          ...prev,
          maintenancePlans: prev.maintenancePlans.filter((m) => m.id !== planId),
        }));
        return;
      }
      try {
        await deleteDoc(doc(db, 'maintenancePlans', planId));
      } catch (err) {
        handleFirestoreError(err, OperationType.DELETE, `maintenancePlans/${planId}`);
      }
    },
    [isCloudMode, updateLocal]
  );

  const saveTruckMovementType = useCallback(
    async (input: Omit<TruckMovementType, 'id' | 'ownerId'> & { id?: string }) => {
      const id = input.id && ID_REGEX.test(input.id) ? input.id : makeValidId('mvt');
      const label = clampStr(input.label, FIELD_LIMITS.movementTypeMax);
      if (!label) {
        throw new Error('Movement type name is required.');
      }
      const duplicate = truckMovementTypes.find(
        (t) => t.id !== id && t.label.trim().toLowerCase() === label.toLowerCase()
      );
      if (duplicate) {
        throw new Error(`Movement type "${label}" already exists.`);
      }
      const sanitized: TruckMovementType = {
        id,
        ownerId: isCloudMode ? uid : 'local-dispatcher',
        workspaceId: WORKSPACE_ID,
        label,
        category: clampStr(input.category || 'Operations', FIELD_LIMITS.movementTypeMax) || 'Operations',
        notes: clampStr(input.notes, FIELD_LIMITS.notesMax),
      };

      if (!isCloudMode) {
        updateLocal((prev) => ({
          ...prev,
          truckMovementTypes: prev.truckMovementTypes.some((t) => t.id === id)
            ? prev.truckMovementTypes.map((t) => (t.id === id ? sanitized : t))
            : [...prev.truckMovementTypes, sanitized],
        }));
        return;
      }

      const exists = cloudTruckMovementTypes.some((t) => t.id === id);
      const path = `truckMovementTypes/${id}`;
      try {
        if (exists) {
          await updateDoc(doc(db, 'truckMovementTypes', id), {
            label: sanitized.label,
            category: sanitized.category,
            notes: sanitized.notes,
            updatedAt: serverTimestamp(),
          });
        } else {
          await setDoc(doc(db, 'truckMovementTypes', id), {
            ...sanitized,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }
      } catch (err) {
        handleFirestoreError(err, exists ? OperationType.UPDATE : OperationType.CREATE, path);
      }
    },
    [isCloudMode, uid, truckMovementTypes, cloudTruckMovementTypes, updateLocal]
  );

  const deleteTruckMovementType = useCallback(
    async (typeId: string) => {
      if (!isCloudMode) {
        updateLocal((prev) => ({
          ...prev,
          truckMovementTypes: prev.truckMovementTypes.filter((t) => t.id !== typeId),
        }));
        return;
      }
      try {
        await deleteDoc(doc(db, 'truckMovementTypes', typeId));
      } catch (err) {
        handleFirestoreError(err, OperationType.DELETE, `truckMovementTypes/${typeId}`);
      }
    },
    [isCloudMode, updateLocal]
  );

  const saveWorkshop = useCallback(
    async (input: Omit<Workshop, 'id' | 'ownerId'> & { id?: string }) => {
      const id = input.id && ID_REGEX.test(input.id) ? input.id : makeValidId('wrk');
      const name = clampStr(input.name, FIELD_LIMITS.customerNameMax);
      if (!name) {
        throw new Error('Workshop name is required.');
      }
      const sanitized: Workshop = {
        id,
        ownerId: isCloudMode ? uid : 'local-dispatcher',
        workspaceId: WORKSPACE_ID,
        name,
        shortName: clampStr(input.shortName ?? '', FIELD_LIMITS.workshopShortNameMax),
        address: clampStr(input.address, FIELD_LIMITS.addressMax),
        location: clampStr(input.location, FIELD_LIMITS.locationMax),
      };

      if (!isCloudMode) {
        updateLocal((prev) => ({
          ...prev,
          workshops: prev.workshops.some((w) => w.id === id)
            ? prev.workshops.map((w) => (w.id === id ? sanitized : w))
            : [sanitized, ...prev.workshops],
        }));
        return;
      }

      const exists = cloudWorkshops.some((w) => w.id === id);
      const path = `workshops/${id}`;
      try {
        if (exists) {
          await updateDoc(doc(db, 'workshops', id), {
            name: sanitized.name,
            shortName: sanitized.shortName ?? '',
            address: sanitized.address,
            location: sanitized.location,
            updatedAt: serverTimestamp(),
          });
        } else {
          await setDoc(doc(db, 'workshops', id), {
            ...sanitized,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }
      } catch (err) {
        handleFirestoreError(err, exists ? OperationType.UPDATE : OperationType.CREATE, path);
      }
    },
    [isCloudMode, uid, cloudWorkshops, updateLocal]
  );

  const deleteWorkshop = useCallback(
    async (workshopId: string) => {
      if (!isCloudMode) {
        updateLocal((prev) => ({
          ...prev,
          workshops: prev.workshops.filter((w) => w.id !== workshopId),
        }));
        return;
      }
      try {
        await deleteDoc(doc(db, 'workshops', workshopId));
      } catch (err) {
        handleFirestoreError(err, OperationType.DELETE, `workshops/${workshopId}`);
      }
    },
    [isCloudMode, updateLocal]
  );

  const saveDeliveryArea = useCallback(
    async (input: {
      id?: string;
      name: string;
      country: AreaCountry;
      state: string;
      notes?: string;
    }) => {
      const id = input.id && ID_REGEX.test(input.id) ? input.id : makeValidId('area');
      const name = clampStr(input.name, FIELD_LIMITS.zoneMax);
      if (!name) {
        throw new Error('Area name is required.');
      }
      const country: AreaCountry = input.country === 'Singapore' ? 'Singapore' : 'Malaysia';
      const state =
        country === 'Singapore'
          ? 'Singapore'
          : clampStr(input.state || 'Johor', 60) || 'Johor';
      const sanitized: DeliveryArea = {
        id,
        ownerId: isCloudMode ? uid : 'local-dispatcher',
        workspaceId: WORKSPACE_ID,
        name,
        country,
        state,
        notes: clampStr(input.notes ?? '', 200),
      };

      if (!isCloudMode) {
        updateLocal((prev) => ({
          ...prev,
          deliveryAreas: prev.deliveryAreas.some(
            (a) => a.id === id || a.name.toLowerCase() === name.toLowerCase()
          )
            ? prev.deliveryAreas.map((a) =>
                a.id === id || a.name.toLowerCase() === name.toLowerCase() ? sanitized : a
              )
            : [...prev.deliveryAreas, sanitized],
        }));
        return;
      }

      const existingMatch = cloudDeliveryAreas.find(
        (a) => a.id === id || a.name.toLowerCase() === name.toLowerCase()
      );
      const targetId = existingMatch?.id ?? id;
      const path = `deliveryAreas/${targetId}`;
      try {
        if (existingMatch) {
          await updateDoc(doc(db, 'deliveryAreas', targetId), {
            name: sanitized.name,
            country: sanitized.country,
            state: sanitized.state,
            notes: sanitized.notes ?? '',
            updatedAt: serverTimestamp(),
          });
        } else {
          await setDoc(doc(db, 'deliveryAreas', targetId), {
            ...sanitized,
            id: targetId,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }
      } catch (err) {
        handleFirestoreError(err, existingMatch ? OperationType.UPDATE : OperationType.CREATE, path);
      }
    },
    [isCloudMode, uid, cloudDeliveryAreas, updateLocal]
  );

  const deleteDeliveryArea = useCallback(
    async (areaId: string) => {
      if (!isCloudMode) {
        updateLocal((prev) => ({
          ...prev,
          deliveryAreas: prev.deliveryAreas.filter((a) => a.id !== areaId),
        }));
        return;
      }
      try {
        areasConvertedRef.current = true;
        try {
          window.localStorage.setItem(`spc_areas_converted_v1_${WORKSPACE_ID}`, '1');
        } catch {
          // Ignore storage write errors
        }
        await deleteDoc(doc(db, 'deliveryAreas', areaId));
      } catch (err) {
        handleFirestoreError(err, OperationType.DELETE, `deliveryAreas/${areaId}`);
      }
    },
    [isCloudMode, updateLocal]
  );

  const saveTruckMovement = useCallback(
    async (input: Omit<TruckMovement, 'id' | 'ownerId'> & { id?: string }) => {
      const id = input.id && ID_REGEX.test(input.id) ? input.id : makeValidId('tmv');
      const assetType: MovementAssetType =
        input.assetType === 'trailer' || input.assetType === 'tank' ? input.assetType : 'truck';
      const truckId = assetType === 'truck' ? clampStr(input.truckId, FIELD_LIMITS.idMax) : '';
      const trailerId = assetType === 'trailer' ? clampStr(input.trailerId ?? '', FIELD_LIMITS.idMax) : '';
      const tankId = assetType === 'tank' ? clampStr(input.tankId ?? '', FIELD_LIMITS.idMax) : '';
      const workshopId = clampStr(input.workshopId ?? '', FIELD_LIMITS.idMax);
      const date = clampStr(input.date, FIELD_LIMITS.dateMax);
      const movementType = clampStr(input.movementType, FIELD_LIMITS.movementTypeMax);
      if (assetType === 'truck' && !truckId) throw new Error('Select a truck.');
      if (assetType === 'trailer' && !trailerId) throw new Error('Select a trailer.');
      if (assetType === 'tank' && !tankId) throw new Error('Select a tank.');
      if (!date) throw new Error('Movement date is required.');
      if (!movementType) throw new Error('Select or enter a movement type.');
      const validOutcomes: TruckMovementOutcome[] = [
        'planned',
        'in_progress',
        'completed',
        'passed',
        'failed',
        'cancelled',
      ];
      const outcome: TruckMovementOutcome = validOutcomes.includes(input.outcome)
        ? input.outcome
        : 'planned';

      const sanitized: TruckMovement = {
        id,
        ownerId: isCloudMode ? uid : 'local-dispatcher',
        workspaceId: WORKSPACE_ID,
        assetType,
        truckId,
        trailerId,
        tankId,
        workshopId,
        date,
        time: clampStr(input.time, FIELD_LIMITS.timeMax),
        movementType,
        location: clampStr(input.location, FIELD_LIMITS.locationMax),
        outcome,
        linkedOrderRef: clampStr(input.linkedOrderRef, FIELD_LIMITS.orderRefMax),
        notes: clampStr(input.notes, FIELD_LIMITS.notesMax),
      };

      if (!isCloudMode) {
        updateLocal((prev) => ({
          ...prev,
          truckMovements: prev.truckMovements.some((m) => m.id === id)
            ? prev.truckMovements.map((m) => (m.id === id ? sanitized : m))
            : [sanitized, ...prev.truckMovements],
        }));
        return;
      }

      const exists = cloudTruckMovements.some((m) => m.id === id);
      const path = `truckMovements/${id}`;
      try {
        if (exists) {
          await updateDoc(doc(db, 'truckMovements', id), {
            assetType: sanitized.assetType,
            truckId: sanitized.truckId,
            trailerId: sanitized.trailerId,
            tankId: sanitized.tankId,
            workshopId: sanitized.workshopId,
            date: sanitized.date,
            time: sanitized.time,
            movementType: sanitized.movementType,
            location: sanitized.location,
            outcome: sanitized.outcome,
            linkedOrderRef: sanitized.linkedOrderRef,
            notes: sanitized.notes,
            updatedAt: serverTimestamp(),
          });
        } else {
          await setDoc(doc(db, 'truckMovements', id), {
            ...sanitized,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }
      } catch (err) {
        handleFirestoreError(err, exists ? OperationType.UPDATE : OperationType.CREATE, path);
      }
    },
    [isCloudMode, uid, cloudTruckMovements, updateLocal]
  );

  const deleteTruckMovement = useCallback(
    async (movementId: string) => {
      if (!isCloudMode) {
        updateLocal((prev) => ({
          ...prev,
          truckMovements: prev.truckMovements.filter((m) => m.id !== movementId),
        }));
        return;
      }
      try {
        await deleteDoc(doc(db, 'truckMovements', movementId));
      } catch (err) {
        handleFirestoreError(err, OperationType.DELETE, `truckMovements/${movementId}`);
      }
    },
    [isCloudMode, updateLocal]
  );

  const saveDieselCard = useCallback(
    async (input: Omit<DieselCard, 'id' | 'ownerId'> & { id?: string }) => {
      const id = input.id && ID_REGEX.test(input.id) ? input.id : makeValidId('dsl');
      const provider: DieselCardProvider = input.provider === 'SHELL' ? 'SHELL' : 'PETRON';
      const vehiclePlate = clampStr(input.vehiclePlate, FIELD_LIMITS.plateMax);
      if (!vehiclePlate) throw new Error('Vehicle plate number is required.');

      const sanitized: DieselCard = {
        id,
        ownerId: isCloudMode ? uid : 'local-dispatcher',
        workspaceId: WORKSPACE_ID,
        unitCode: clampStr(input.unitCode ?? '', FIELD_LIMITS.unitCodeMax),
        provider,
        vehiclePlate,
        cardNo: clampStr(input.cardNo, FIELD_LIMITS.cardNoMax),
        pinNo: clampStr(input.pinNo, FIELD_LIMITS.pinNoMax),
        expDate: clampStr(input.expDate, FIELD_LIMITS.dateMax),
        driverName: clampStr(input.driverName, FIELD_LIMITS.driverLabelMax),
        remark: clampStr(input.remark, FIELD_LIMITS.remarkMax),
      };

      if (!isCloudMode) {
        updateLocal((prev) => ({
          ...prev,
          dieselCards: prev.dieselCards.some((c) => c.id === id)
            ? prev.dieselCards.map((c) => (c.id === id ? sanitized : c))
            : [...prev.dieselCards, sanitized],
        }));
        return;
      }

      const exists = cloudDieselCards.some((c) => c.id === id);
      const path = `dieselCards/${id}`;
      try {
        if (exists) {
          await updateDoc(doc(db, 'dieselCards', id), {
            unitCode: sanitized.unitCode,
            provider: sanitized.provider,
            vehiclePlate: sanitized.vehiclePlate,
            cardNo: sanitized.cardNo,
            pinNo: sanitized.pinNo,
            expDate: sanitized.expDate,
            driverName: sanitized.driverName,
            remark: sanitized.remark,
            updatedAt: serverTimestamp(),
          });
        } else {
          await setDoc(doc(db, 'dieselCards', id), {
            ...sanitized,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }
      } catch (err) {
        handleFirestoreError(err, exists ? OperationType.UPDATE : OperationType.CREATE, path);
      }
    },
    [isCloudMode, uid, cloudDieselCards, updateLocal]
  );

  const deleteDieselCard = useCallback(
    async (cardId: string) => {
      if (!isCloudMode) {
        updateLocal((prev) => ({
          ...prev,
          dieselCards: prev.dieselCards.filter((c) => c.id !== cardId),
        }));
        return;
      }
      try {
        await deleteDoc(doc(db, 'dieselCards', cardId));
      } catch (err) {
        handleFirestoreError(err, OperationType.DELETE, `dieselCards/${cardId}`);
      }
    },
    [isCloudMode, updateLocal]
  );

  const seedDieselCards = useCallback(async () => {
    const ownerId = isCloudMode ? uid : 'local-dispatcher';
    const initial = createInitialDieselCards(ownerId, WORKSPACE_ID);
    if (!isCloudMode) {
      updateLocal((prev) => {
        const map = new Map(prev.dieselCards.map((c) => [c.id, c]));
        for (const card of initial) {
          if (!map.has(card.id)) map.set(card.id, card);
        }
        return { ...prev, dieselCards: Array.from(map.values()) };
      });
      return initial.length;
    }

    const existingIds = new Set(cloudDieselCards.map((c) => c.id));
    const toWrite = initial.filter((c) => !existingIds.has(c.id));
    if (toWrite.length === 0) return 0;
    const now = serverTimestamp();
    const batch = writeBatch(db);
    for (const card of toWrite) {
      batch.set(doc(db, 'dieselCards', card.id), {
        ...card,
        createdAt: now,
        updatedAt: now,
      });
    }
    try {
      await batch.commit();
      return toWrite.length;
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'batch_seed_diesel_cards');
    }
  }, [isCloudMode, uid, cloudDieselCards, updateLocal]);

  const saveVehicleExpiryRecord = useCallback(
    async (input: Omit<VehicleExpiryRecord, 'id' | 'ownerId'> & { id?: string }) => {
      const isSyntheticTruckRow = typeof input.id === 'string' && input.id.startsWith('trk_exp_');
      const derivedTruckId = isSyntheticTruckRow ? input.id!.slice('trk_exp_'.length) : '';
      const truckId = clampStr(input.truckId ?? derivedTruckId, FIELD_LIMITS.idMax);
      const id =
        !isSyntheticTruckRow && input.id && ID_REGEX.test(input.id)
          ? input.id
          : truckId && ID_REGEX.test(`vex_${truckId}`)
          ? `vex_${truckId}`
          : makeValidId('vex');
      const truckPlate = clampStr(input.truckPlate, FIELD_LIMITS.plateMax);
      const trailerPlate = clampStr(input.trailerPlate, FIELD_LIMITS.plateMax);
      if (!truckPlate && !trailerPlate) {
        throw new Error('Enter at least a truck plate or trailer plate.');
      }

      const sanitized: VehicleExpiryRecord = {
        id,
        ownerId: isCloudMode ? uid : 'local-dispatcher',
        workspaceId: WORKSPACE_ID,
        ...(truckId ? { truckId } : {}),
        unitCode: clampStr(input.unitCode, FIELD_LIMITS.unitCodeMax),
        truckPlate,
        trailerPlate,
        truckDates: sanitizeExpiryDates(input.truckDates),
        trailerDates: sanitizeExpiryDates(input.trailerDates),
        notes: clampStr(input.notes, FIELD_LIMITS.notesMax),
      };

      const plateKey = normalizePlateKey(truckPlate);
      const unitKey = normalizeUnitCodeKey(sanitized.unitCode);

      if (!isCloudMode) {
        updateLocal((prev) => ({
          ...prev,
          vehicleExpiryRecords: prev.vehicleExpiryRecords.some((r) => r.id === id)
            ? prev.vehicleExpiryRecords.map((r) => (r.id === id ? sanitized : r))
            : [...prev.vehicleExpiryRecords, sanitized],
          trucks: prev.trucks.map((t) => {
            const matched =
              (truckId !== '' && t.id === truckId) ||
              (plateKey !== '' && normalizePlateKey(t.plateNumber) === plateKey) ||
              (unitKey !== '' && normalizeUnitCodeKey(t.unitCode) === unitKey);
            if (!matched) return t;
            return {
              ...t,
              unitCode: sanitized.unitCode || t.unitCode,
              expiryDates: mergeExpiryDatesNonDestructive(t.expiryDates, sanitized.truckDates),
            };
          }),
        }));
        return;
      }

      const exists = cloudVehicleExpiryRecords.some((r) => r.id === id);
      const path = `vehicleExpiryRecords/${id}`;
      try {
        const batch = writeBatch(db);
        if (exists) {
          batch.update(doc(db, 'vehicleExpiryRecords', id), {
            ...(truckId ? { truckId } : {}),
            unitCode: sanitized.unitCode,
            truckPlate: sanitized.truckPlate,
            trailerPlate: sanitized.trailerPlate,
            truckDates: sanitized.truckDates,
            trailerDates: sanitized.trailerDates,
            notes: sanitized.notes,
            updatedAt: serverTimestamp(),
          });
        } else {
          batch.set(doc(db, 'vehicleExpiryRecords', id), {
            ...sanitized,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }
        for (const t of cloudTrucks) {
          const matched =
            (truckId !== '' && t.id === truckId) ||
            (plateKey !== '' && normalizePlateKey(t.plateNumber) === plateKey) ||
            (unitKey !== '' && normalizeUnitCodeKey(t.unitCode) === unitKey);
          if (matched) {
            batch.update(doc(db, 'trucks', t.id), {
              unitCode: sanitized.unitCode || t.unitCode || '',
              expiryDates: mergeExpiryDatesNonDestructive(t.expiryDates, sanitized.truckDates),
              updatedAt: serverTimestamp(),
            });
          }
        }
        await batch.commit();
      } catch (err) {
        handleFirestoreError(err, exists ? OperationType.UPDATE : OperationType.CREATE, path);
      }
    },
    [isCloudMode, uid, cloudVehicleExpiryRecords, cloudTrucks, updateLocal]
  );

  const deleteVehicleExpiryRecord = useCallback(
    async (recordId: string) => {
      if (!isCloudMode) {
        updateLocal((prev) => ({
          ...prev,
          vehicleExpiryRecords: prev.vehicleExpiryRecords.filter((r) => r.id !== recordId),
        }));
        return;
      }
      try {
        await deleteDoc(doc(db, 'vehicleExpiryRecords', recordId));
      } catch (err) {
        handleFirestoreError(err, OperationType.DELETE, `vehicleExpiryRecords/${recordId}`);
      }
    },
    [isCloudMode, updateLocal]
  );

  const seedVehicleExpiryRecords = useCallback(async () => {
    const ownerId = isCloudMode ? uid : 'local-dispatcher';
    const initial = createInitialVehicleExpiryRecords(ownerId, WORKSPACE_ID);
    if (!isCloudMode) {
      updateLocal((prev) => {
        const map = new Map(prev.vehicleExpiryRecords.map((r) => [r.id, r]));
        for (const rec of initial) {
          if (!map.has(rec.id)) map.set(rec.id, rec);
        }
        return { ...prev, vehicleExpiryRecords: Array.from(map.values()) };
      });
      return initial.length;
    }

    const existingIds = new Set(cloudVehicleExpiryRecords.map((r) => r.id));
    const toWrite = initial.filter((r) => !existingIds.has(r.id));
    if (toWrite.length === 0) return 0;
    const now = serverTimestamp();
    const batch = writeBatch(db);
    for (const rec of toWrite) {
      batch.set(doc(db, 'vehicleExpiryRecords', rec.id), {
        ...rec,
        createdAt: now,
        updatedAt: now,
      });
    }
    try {
      await batch.commit();
      return toWrite.length;
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'batch_seed_vehicle_expiries');
    }
  }, [isCloudMode, uid, cloudVehicleExpiryRecords, updateLocal]);

  const saveTrailer = useCallback(
    async (input: Omit<Trailer, 'id' | 'ownerId'> & { id?: string }) => {
      const id = input.id && ID_REGEX.test(input.id) ? input.id : makeValidId('trl');
      const mainTruckId = clampStr(input.mainTruckId, FIELD_LIMITS.idMax);
      if (mainTruckId) {
        const coupledTruck = trucks.find((t) => t.id === mainTruckId);
        if (!coupledTruck || !truckCanPullTrailer(coupledTruck.truckClass)) {
          throw new Error(
            'Rigid Cargo Truck and Box Van cannot pair up with a trailer. Select a Prime Mover or leave as Pool trailer.'
          );
        }
      }

      const sanitized: Trailer = {
        id,
        ownerId: isCloudMode ? uid : 'local-dispatcher',
        workspaceId: WORKSPACE_ID,
        trailerCode: clampStr(input.trailerCode, FIELD_LIMITS.trailerCodeMax),
        chassisType: normalizeTrailerChassisType(input.chassisType),
        mainTruckId,
        status: input.status,
        homeDepot: clampDepot(input.homeDepot),
      };

      if (!isCloudMode) {
        updateLocal((prev) => ({
          ...prev,
          trailers: prev.trailers.some((r) => r.id === id)
            ? prev.trailers.map((r) => (r.id === id ? sanitized : r))
            : [sanitized, ...prev.trailers],
        }));
        return;
      }

      const exists = cloudTrailers.some((r) => r.id === id);
      const path = `trailers/${id}`;
      try {
        if (exists) {
          await updateDoc(doc(db, 'trailers', id), {
            trailerCode: sanitized.trailerCode,
            chassisType: sanitized.chassisType,
            mainTruckId: sanitized.mainTruckId,
            status: sanitized.status,
            homeDepot: sanitized.homeDepot,
            updatedAt: serverTimestamp(),
          });
        } else {
          await setDoc(doc(db, 'trailers', id), {
            ...sanitized,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }
      } catch (err) {
        handleFirestoreError(err, exists ? OperationType.UPDATE : OperationType.CREATE, path);
      }
    },
    [isCloudMode, uid, trucks, cloudTrailers, updateLocal]
  );

  const deleteTrailer = useCallback(
    async (trailerId: string) => {
      if (!isCloudMode) {
        updateLocal((prev) => ({
          ...prev,
          trailers: prev.trailers.filter((r) => r.id !== trailerId),
        }));
        return;
      }
      try {
        await deleteDoc(doc(db, 'trailers', trailerId));
      } catch (err) {
        handleFirestoreError(err, OperationType.DELETE, `trailers/${trailerId}`);
      }
    },
    [isCloudMode, updateLocal]
  );

  const saveTank = useCallback(
    async (input: Omit<Tank, 'id' | 'ownerId'> & { id?: string }) => {
      const id = input.id && ID_REGEX.test(input.id) ? input.id : makeValidId('tnk');
      const rawLiters = Number(input.capacityLiters);
      const capacityLiters = Math.max(
        100,
        Math.min(100000, Math.round(Number.isFinite(rawLiters) ? rawLiters : 18000))
      );
      const sanitized: Tank = {
        id,
        ownerId: isCloudMode ? uid : 'local-dispatcher',
        workspaceId: WORKSPACE_ID,
        tankCode: clampStr(input.tankCode, FIELD_LIMITS.tankCodeMax),
        product: clampProduct(input.product),
        capacityLiters,
        cleanStatus: input.cleanStatus,
        inspectionExpiry: clampStr(input.inspectionExpiry, FIELD_LIMITS.dateMax),
        currentTrailerId: clampStr(input.currentTrailerId, FIELD_LIMITS.idMax),
      };

      if (!isCloudMode) {
        updateLocal((prev) => ({
          ...prev,
          tanks: prev.tanks.some((t) => t.id === id)
            ? prev.tanks.map((t) => (t.id === id ? sanitized : t))
            : [sanitized, ...prev.tanks],
        }));
        return;
      }

      const exists = cloudTanks.some((t) => t.id === id);
      const path = `tanks/${id}`;
      try {
        if (exists) {
          await updateDoc(doc(db, 'tanks', id), {
            tankCode: sanitized.tankCode,
            product: sanitized.product,
            capacityLiters: sanitized.capacityLiters,
            cleanStatus: sanitized.cleanStatus,
            inspectionExpiry: sanitized.inspectionExpiry,
            currentTrailerId: sanitized.currentTrailerId,
            updatedAt: serverTimestamp(),
          });
        } else {
          await setDoc(doc(db, 'tanks', id), {
            ...sanitized,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }
      } catch (err) {
        handleFirestoreError(err, exists ? OperationType.UPDATE : OperationType.CREATE, path);
      }
    },
    [isCloudMode, uid, cloudTanks, updateLocal]
  );

  const deleteTank = useCallback(
    async (tankId: string) => {
      if (!isCloudMode) {
        updateLocal((prev) => ({
          ...prev,
          tanks: prev.tanks.filter((t) => t.id !== tankId),
        }));
        return;
      }
      try {
        await deleteDoc(doc(db, 'tanks', tankId));
      } catch (err) {
        handleFirestoreError(err, OperationType.DELETE, `tanks/${tankId}`);
      }
    },
    [isCloudMode, updateLocal]
  );

  const saveProduct = useCallback(
    async (input: Omit<ProductConfig, 'ownerId' | 'workspaceId' | 'id'> & { id?: string }) => {
      const trimmedCode = clampStr(input.code, FIELD_LIMITS.productCodeMax);
      if (!trimmedCode) {
        throw new Error('Product Code is required.');
      }
      if (!/^[a-zA-Z0-9._\-/ ]+$/.test(trimmedCode)) {
        throw new Error(
          'Product Code can only use letters, numbers, spaces, dots, hyphens, slashes, or underscores.'
        );
      }
      const normalizedCode = isDefaultProductCode(trimmedCode)
        ? normalizeProductName(trimmedCode)
        : trimmedCode;
      const docId =
        input.id && ID_REGEX.test(input.id)
          ? input.id
          : toProductDocId(normalizedCode);
      const existingByCode = products.find(
        (p) => p.code.trim().toUpperCase() === normalizedCode.toUpperCase() && p.id !== docId
      );
      if (existingByCode) {
        throw new Error(`Product code "${normalizedCode}" already exists.`);
      }

      const rawSg = Number(input.specificGravity);
      const specificGravity = Math.max(
        0.5,
        Math.min(5, Math.round((Number.isFinite(rawSg) ? rawSg : 1.0) * 1000) / 1000)
      );
      const defaultTheme = DEFAULT_PRODUCT_COLOR_THEMES[normalizedCode] ?? 'teal';
      const sanitized: ProductConfig = {
        id: docId,
        ownerId: isCloudMode ? uid : 'local-dispatcher',
        workspaceId: WORKSPACE_ID,
        code: normalizedCode,
        name: clampStr(input.name, FIELD_LIMITS.nameMax) || normalizedCode,
        formula: clampStr(input.formula, FIELD_LIMITS.formulaMax),
        specificGravity,
        hazardClass: clampStr(input.hazardClass, FIELD_LIMITS.hazardClassMax),
        handlingNotes: clampStr(input.handlingNotes, FIELD_LIMITS.notesMax),
        colorTheme: clampColorTheme(input.colorTheme, defaultTheme),
        hidden: false,
      };

      if (!isCloudMode) {
        updateLocal((prev) => ({
          ...prev,
          products: mergeWithDefaultProducts(
            prev.products.some((p) => p.id === docId || p.code.toUpperCase() === normalizedCode.toUpperCase())
              ? prev.products.map((p) =>
                  p.id === docId || p.code.toUpperCase() === normalizedCode.toUpperCase() ? sanitized : p
                )
              : [...prev.products, sanitized]
          ),
        }));
        return;
      }

      const exists = cloudProducts.some((p) => p.id === docId);
      const path = `products/${docId}`;
      try {
        if (exists) {
          await updateDoc(doc(db, 'products', docId), {
            name: sanitized.name,
            formula: sanitized.formula,
            specificGravity: sanitized.specificGravity,
            hazardClass: sanitized.hazardClass,
            handlingNotes: sanitized.handlingNotes,
            colorTheme: sanitized.colorTheme,
            hidden: false,
            updatedAt: serverTimestamp(),
          });
        } else {
          await setDoc(doc(db, 'products', docId), {
            ...sanitized,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }
      } catch (err) {
        handleFirestoreError(err, exists ? OperationType.UPDATE : OperationType.CREATE, path);
      }
    },
    [isCloudMode, uid, products, cloudProducts, updateLocal]
  );

  const deleteProduct = useCallback(
    async (productId: string) => {
      if (isDefaultProductCode(productId)) {
        const canonicalCode = normalizeProductName(productId);
        const docId = toProductDocId(canonicalCode);
        const def = createDefaultProductConfigs(isCloudMode ? uid : 'local-dispatcher', WORKSPACE_ID).find(
          (p) => p.code.toUpperCase() === canonicalCode.toUpperCase()
        );
        if (!isCloudMode) {
          updateLocal((prev) => {
            const existing = prev.products.find(
              (p) => p.id === docId || p.code.toUpperCase() === canonicalCode.toUpperCase()
            );
            const hiddenEntry: ProductConfig = existing
              ? { ...existing, hidden: true }
              : {
                  ...(def ?? {
                    id: docId,
                    ownerId: 'local-dispatcher',
                    workspaceId: WORKSPACE_ID,
                    code: canonicalCode,
                    name: canonicalCode,
                    formula: '',
                    specificGravity: 1.0,
                    hazardClass: '',
                    handlingNotes: '',
                  }),
                  hidden: true,
                };
            return {
              ...prev,
              products: existing
                ? prev.products.map((p) =>
                    p.id === docId || p.code.toUpperCase() === canonicalCode.toUpperCase()
                      ? hiddenEntry
                      : p
                  )
                : [...prev.products, hiddenEntry],
            };
          });
          return;
        }
        const existing = cloudProducts.find(
          (p) => p.id === docId || p.code.toUpperCase() === canonicalCode.toUpperCase()
        );
        const targetId = existing?.id ?? docId;
        const path = `products/${targetId}`;
        try {
          if (existing) {
            await updateDoc(doc(db, 'products', targetId), {
              hidden: true,
              updatedAt: serverTimestamp(),
            });
          } else {
            await setDoc(doc(db, 'products', targetId), {
              ...(def ?? {
                id: targetId,
                ownerId: uid,
                workspaceId: WORKSPACE_ID,
                code: canonicalCode,
                name: canonicalCode,
                formula: '',
                specificGravity: 1.0,
                hazardClass: '',
                handlingNotes: '',
              }),
              id: targetId,
              ownerId: uid,
              workspaceId: WORKSPACE_ID,
              hidden: true,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });
          }
        } catch (err) {
          handleFirestoreError(err, existing ? OperationType.UPDATE : OperationType.CREATE, path);
        }
        return;
      }

      if (!isCloudMode) {
        updateLocal((prev) => ({
          ...prev,
          products: prev.products.filter((p) => p.id !== productId),
        }));
        return;
      }
      try {
        await deleteDoc(doc(db, 'products', productId));
      } catch (err) {
        handleFirestoreError(err, OperationType.DELETE, `products/${productId}`);
      }
    },
    [isCloudMode, uid, cloudProducts, updateLocal]
  );

  const saveCustomer = useCallback(
    async (input: Omit<Customer, 'id' | 'ownerId'> & { id?: string }) => {
      const id = input.id && ID_REGEX.test(input.id) ? input.id : makeValidId('cust');
      const name = clampStr(input.name, FIELD_LIMITS.customerNameMax);
      if (!name) {
        throw new Error('Customer name is required.');
      }
      const sanitized: Customer = {
        id,
        ownerId: isCloudMode ? uid : 'local-dispatcher',
        workspaceId: WORKSPACE_ID,
        name,
        contactPerson: clampStr(input.contactPerson, FIELD_LIMITS.nameMax),
        phone: clampStr(input.phone, FIELD_LIMITS.phoneMax),
        email: clampStr(input.email, FIELD_LIMITS.emailMax),
        address: clampStr(input.address, FIELD_LIMITS.addressMax),
        notes: clampStr(input.notes, FIELD_LIMITS.notesMax),
      };

      if (!isCloudMode) {
        updateLocal((prev) => ({
          ...prev,
          customers: prev.customers.some((c) => c.id === id)
            ? prev.customers.map((c) => (c.id === id ? sanitized : c))
            : [sanitized, ...prev.customers],
        }));
        return;
      }

      const exists = cloudCustomers.some((c) => c.id === id);
      const path = `customers/${id}`;
      try {
        if (exists) {
          await updateDoc(doc(db, 'customers', id), {
            name: sanitized.name,
            contactPerson: sanitized.contactPerson,
            phone: sanitized.phone,
            email: sanitized.email,
            address: sanitized.address,
            notes: sanitized.notes,
            updatedAt: serverTimestamp(),
          });
        } else {
          await setDoc(doc(db, 'customers', id), {
            ...sanitized,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }
      } catch (err) {
        handleFirestoreError(err, exists ? OperationType.UPDATE : OperationType.CREATE, path);
      }
    },
    [isCloudMode, uid, cloudCustomers, updateLocal]
  );

  const deleteCustomer = useCallback(
    async (customerId: string) => {
      if (!isCloudMode) {
        updateLocal((prev) => ({
          ...prev,
          customers: prev.customers.filter((c) => c.id !== customerId),
        }));
        return;
      }
      try {
        await deleteDoc(doc(db, 'customers', customerId));
      } catch (err) {
        handleFirestoreError(err, OperationType.DELETE, `customers/${customerId}`);
      }
    },
    [isCloudMode, updateLocal]
  );

  const saveSite = useCallback(
    async (input: Omit<CustomerSite, 'id' | 'ownerId'> & { id?: string }) => {
      const id = input.id && ID_REGEX.test(input.id) ? input.id : makeValidId('site');
      const sicNeeded = Boolean(input.sicNeeded);
      const normalizedSicKey = normalizeSicKey(input.sicTrainingKey);
      const sicKey =
        sicNeeded && isValidSicKey(normalizedSicKey)
          ? clampStr(normalizedSicKey, FIELD_LIMITS.sicKeyMax)
          : '';
      const sanitized: CustomerSite = {
        id,
        ownerId: isCloudMode ? uid : 'local-dispatcher',
        workspaceId: WORKSPACE_ID,
        name: clampStr(input.name, FIELD_LIMITS.siteNameMax),
        customerName: clampStr(input.customerName ?? '', FIELD_LIMITS.customerNameMax),
        zone: clampStr(input.zone, FIELD_LIMITS.zoneMax),
        sicNeeded,
        sicTrainingKey: sicKey,
        requiresHazmat: Boolean(input.requiresHazmat),
        products: normalizeSiteProducts(input.products),
        notes: clampStr(input.notes, FIELD_LIMITS.notesMax),
      };

      if (!isCloudMode) {
        updateLocal((prev) => ({
          ...prev,
          sites: prev.sites.some((s) => s.id === id)
            ? prev.sites.map((s) => (s.id === id ? sanitized : s))
            : [sanitized, ...prev.sites],
        }));
        return;
      }

      const exists = cloudSites.some((s) => s.id === id);
      const path = `customerSites/${id}`;
      try {
        if (exists) {
          await updateDoc(doc(db, 'customerSites', id), {
            name: sanitized.name,
            customerName: sanitized.customerName,
            zone: sanitized.zone,
            sicNeeded: sanitized.sicNeeded,
            sicTrainingKey: sanitized.sicTrainingKey,
            requiresHazmat: sanitized.requiresHazmat,
            products: sanitized.products,
            notes: sanitized.notes,
            updatedAt: serverTimestamp(),
          });
        } else {
          await setDoc(doc(db, 'customerSites', id), {
            ...sanitized,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }
      } catch (err) {
        handleFirestoreError(err, exists ? OperationType.UPDATE : OperationType.CREATE, path);
      }
    },
    [isCloudMode, uid, cloudSites, updateLocal]
  );

  const deleteSite = useCallback(
    async (siteId: string) => {
      if (!isCloudMode) {
        updateLocal((prev) => ({
          ...prev,
          sites: prev.sites.filter((s) => s.id !== siteId),
        }));
        return;
      }
      try {
        await deleteDoc(doc(db, 'customerSites', siteId));
      } catch (err) {
        handleFirestoreError(err, OperationType.DELETE, `customerSites/${siteId}`);
      }
    },
    [isCloudMode, updateLocal]
  );

  const saveCollectionPoint = useCallback(
    async (input: Omit<CollectionPoint, 'id' | 'ownerId'> & { id?: string }) => {
      const id = input.id && ID_REGEX.test(input.id) ? input.id : makeValidId('cp');
      const sicNeeded = Boolean(input.sicNeeded);
      const sicKey =
        sicNeeded && isValidComplianceKey(input.sicTrainingKey)
          ? clampStr(input.sicTrainingKey, FIELD_LIMITS.sicKeyMax)
          : '';
      const sanitized: CollectionPoint = {
        id,
        ownerId: isCloudMode ? uid : 'local-dispatcher',
        workspaceId: WORKSPACE_ID,
        name: clampStr(input.name, FIELD_LIMITS.siteNameMax),
        zone: clampStr(input.zone, FIELD_LIMITS.zoneMax),
        sicNeeded,
        sicTrainingKey: sicKey,
        requiresHazmat: Boolean(input.requiresHazmat),
        products: normalizeSiteProducts(input.products),
        notes: clampStr(input.notes, FIELD_LIMITS.notesMax),
      };

      if (!isCloudMode) {
        updateLocal((prev) => ({
          ...prev,
          collectionPoints: prev.collectionPoints.some((cp) => cp.id === id)
            ? prev.collectionPoints.map((cp) => (cp.id === id ? sanitized : cp))
            : [sanitized, ...prev.collectionPoints],
        }));
        return;
      }

      const exists = cloudCollectionPoints.some((cp) => cp.id === id);
      const path = `collectionPoints/${id}`;
      try {
        if (exists) {
          await updateDoc(doc(db, 'collectionPoints', id), {
            name: sanitized.name,
            zone: sanitized.zone,
            sicNeeded: sanitized.sicNeeded,
            sicTrainingKey: sanitized.sicTrainingKey,
            requiresHazmat: sanitized.requiresHazmat,
            products: sanitized.products,
            notes: sanitized.notes,
            updatedAt: serverTimestamp(),
          });
        } else {
          await setDoc(doc(db, 'collectionPoints', id), {
            ...sanitized,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }
      } catch (err) {
        handleFirestoreError(err, exists ? OperationType.UPDATE : OperationType.CREATE, path);
      }
    },
    [isCloudMode, uid, cloudCollectionPoints, updateLocal]
  );

  const deleteCollectionPoint = useCallback(
    async (cpId: string) => {
      if (!isCloudMode) {
        updateLocal((prev) => ({
          ...prev,
          collectionPoints: prev.collectionPoints.filter((cp) => cp.id !== cpId),
        }));
        return;
      }
      try {
        await deleteDoc(doc(db, 'collectionPoints', cpId));
      } catch (err) {
        handleFirestoreError(err, OperationType.DELETE, `collectionPoints/${cpId}`);
      }
    },
    [isCloudMode, updateLocal]
  );

  const createOrder = useCallback(
    async (input: {
      lteNumber: string;
      soNumber?: string;
      customerId?: string;
      customerName: string;
      pickupLocation: string;
      stops: OrderStop[];
      cargoType: ProductType;
      cargoText?: string;
      collectionDate: string;
      deliveryDate: string;
      notes: string;
    }) => {
      const lteTrimmed = clampStr(input.lteNumber, FIELD_LIMITS.lteNumberMax);
      if (!lteTrimmed) {
        throw new Error('LTE No. is required.');
      }
      if (!clampStr(input.customerName, FIELD_LIMITS.customerNameMax)) {
        throw new Error('Customer is required.');
      }
      const promotePatches = computePromoteSiblingsLtePatches(orders, lteTrimmed);

      const id = makeValidId('ord');
      const fields = buildOrderSummaryFields(input);

      const sanitized: TransportOrder = {
        id,
        ownerId: isCloudMode ? uid : 'local-dispatcher',
        workspaceId: WORKSPACE_ID,
        ...fields,
        status: 'unassigned',
        assignedDriverId: '',
        assignedTruckId: '',
        assignedTrailerId: '',
        assignedTankId: '',
        assignmentScore: 0,
        assignmentNotes: '',
      };

      if (!isCloudMode) {
        const promoteMap = new Map(promotePatches.map((p) => [p.orderId, p.lteNumber]));
        updateLocal((prev) => ({
          ...prev,
          orders: [
            sanitized,
            ...prev.orders.map((o) => {
              const nextLte = promoteMap.get(o.id);
              return nextLte ? { ...o, lteNumber: nextLte } : o;
            }),
          ],
        }));
        return sanitized;
      }

      try {
        await setDoc(doc(db, 'orders', id), {
          ...sanitized,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        if (promotePatches.length > 0) {
          await applySiblingLtePromotions(promotePatches, cloudOrders, [id]);
        }
        return sanitized;
      } catch (err) {
        handleFirestoreError(
          err,
          OperationType.CREATE,
          `orders/${id}`,
          buildOrderUpdateDiagnosticContext({
            action: 'createOrder',
            payloadKeys: Object.keys(sanitized),
            promotePatchIds: promotePatches.map((p) => p.orderId),
          })
        );
      }
    },
    [isCloudMode, uid, orders, cloudOrders, updateLocal]
  );

  const importScheduleOrders = useCallback(
    async (payload: {
      customers: Customer[];
      sites: CustomerSite[];
      orders: TransportOrder[];
    }): Promise<number> => {
      const ownerId = isCloudMode ? uid : 'local-dispatcher';
      const existingCustomerIds = new Set(customers.map((c) => c.id));
      const existingSiteIds = new Set(sites.map((s) => s.id));
      const existingOrderIds = new Set(orders.map((o) => o.id));

      const customersToCreate: Customer[] = payload.customers
        .filter((c) => c.id && !existingCustomerIds.has(c.id))
        .map((c) => ({
          id: clampStr(c.id, FIELD_LIMITS.idMax),
          ownerId,
          workspaceId: WORKSPACE_ID,
          name: clampStr(c.name, FIELD_LIMITS.customerNameMax),
          contactPerson: clampStr(c.contactPerson, FIELD_LIMITS.nameMax),
          phone: clampStr(c.phone, FIELD_LIMITS.phoneMax),
          email: clampStr(c.email, FIELD_LIMITS.emailMax),
          address: clampStr(c.address, FIELD_LIMITS.addressMax),
          notes: clampStr(c.notes, FIELD_LIMITS.notesMax),
        }));

      const sitesToCreate: CustomerSite[] = payload.sites
        .filter((s) => s.id && !existingSiteIds.has(s.id))
        .map((s) => ({
          id: clampStr(s.id, FIELD_LIMITS.idMax),
          ownerId,
          workspaceId: WORKSPACE_ID,
          name: clampStr(s.name, FIELD_LIMITS.siteNameMax),
          customerName: clampStr(s.customerName ?? '', FIELD_LIMITS.customerNameMax),
          zone: clampStr(s.zone, FIELD_LIMITS.zoneMax),
          sicNeeded: Boolean(s.sicNeeded),
          sicTrainingKey: clampStr(s.sicTrainingKey, FIELD_LIMITS.productCodeMax),
          requiresHazmat: Boolean(s.requiresHazmat),
          notes: clampStr(s.notes, FIELD_LIMITS.notesMax),
        }));

      const ordersToCreate: TransportOrder[] = payload.orders
        .filter((o) => o.id && !existingOrderIds.has(o.id))
        .map((o) => ({
          id: clampStr(o.id, FIELD_LIMITS.idMax),
          ownerId,
          workspaceId: WORKSPACE_ID,
          lteNumber: clampStr(o.lteNumber, FIELD_LIMITS.lteNumberMax),
          soNumber: clampStr(o.soNumber ?? '', FIELD_LIMITS.soNumberMax),
          customerId: clampStr(o.customerId ?? '', FIELD_LIMITS.idMax),
          customerName: clampStr(o.customerName, FIELD_LIMITS.customerNameMax),
          pickupLocation: clampStr(o.pickupLocation, FIELD_LIMITS.pickupMax),
          siteId: clampStr(o.siteId, FIELD_LIMITS.idMax),
          siteName: clampStr(o.siteName, FIELD_LIMITS.siteNameMax),
          stops: o.stops.slice(0, 10).map((st) => ({
            siteId: clampStr(st.siteId, FIELD_LIMITS.idMax),
            siteName: clampStr(st.siteName, FIELD_LIMITS.siteNameMax),
            customerName: clampStr(st.customerName ?? '', FIELD_LIMITS.customerNameMax),
            volumeTons: Math.min(100, Math.max(0, Number(st.volumeTons) || 0)),
            cargoText: clampStr(st.cargoText ?? '', FIELD_LIMITS.cargoTextMax),
          })),
          cargoType: o.cargoType,
          volumeTons: Math.min(MAX_ORDER_TONS, Math.max(0, Number(o.volumeTons) || 0)),
          cargoText: clampStr(o.cargoText ?? '', FIELD_LIMITS.cargoTextMax),
          collectionDate: clampStr(o.collectionDate || o.deliveryDate, FIELD_LIMITS.dateMax),
          deliveryDate: clampStr(o.deliveryDate, FIELD_LIMITS.dateMax),
          status: o.status,
          assignedDriverId: clampStr(o.assignedDriverId, FIELD_LIMITS.idMax),
          assignedTruckId: clampStr(o.assignedTruckId, FIELD_LIMITS.idMax),
          assignedTrailerId: clampStr(o.assignedTrailerId, FIELD_LIMITS.idMax),
          assignedTankId: clampStr(o.assignedTankId, FIELD_LIMITS.idMax),
          assignmentScore: Math.min(100, Math.max(0, Number(o.assignmentScore) || 0)),
          assignmentNotes: clampStr(o.assignmentNotes, FIELD_LIMITS.notesMax),
          notes: clampStr(o.notes, FIELD_LIMITS.notesMax),
        }));

      if (ordersToCreate.length === 0) return 0;

      if (!isCloudMode) {
        updateLocal((prev) => ({
          ...prev,
          customers: [...prev.customers, ...customersToCreate],
          sites: [...prev.sites, ...sitesToCreate],
          orders: [...ordersToCreate, ...prev.orders],
        }));
        return ordersToCreate.length;
      }

      const batch = writeBatch(db);
      for (const customer of customersToCreate) {
        batch.set(doc(db, 'customers', customer.id), {
          ...customer,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      for (const site of sitesToCreate) {
        batch.set(doc(db, 'customerSites', site.id), {
          ...site,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      for (const order of ordersToCreate) {
        batch.set(doc(db, 'orders', order.id), {
          ...order,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }

      try {
        await batch.commit();
        return ordersToCreate.length;
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, 'orders/importSchedule');
      }
    },
    [isCloudMode, uid, customers, sites, orders, updateLocal]
  );

  const updateOrder = useCallback(
    async (
      orderId: string,
      input: {
        lteNumber: string;
        soNumber?: string;
        customerId?: string;
        customerName: string;
        pickupLocation: string;
        stops: OrderStop[];
        cargoType: ProductType;
        cargoText?: string;
        collectionDate: string;
        deliveryDate: string;
        notes: string;
      }
    ) => {
      const lteTrimmed = clampStr(input.lteNumber, FIELD_LIMITS.lteNumberMax);
      if (!lteTrimmed) {
        throw new Error('LTE No. is required.');
      }
      if (!clampStr(input.customerName, FIELD_LIMITS.customerNameMax)) {
        throw new Error('Customer is required.');
      }
      const existingOrderForLte = orders.find((o) => o.id === orderId);
      const rawExistingOrder = isCloudMode ? cloudOrders.find((o) => o.id === orderId) : undefined;
      if (existingOrderForLte?.status === 'completed') {
        throw new Error('Completed orders cannot be edited.');
      }
      if (existingOrderForLte?.status === 'cancelled') {
        throw new Error('Cancelled orders must be reactivated before editing.');
      }
      const lteChanged = !existingOrderForLte || existingOrderForLte.lteNumber !== lteTrimmed;
      const promotePatches = lteChanged
        ? computePromoteSiblingsLtePatches(orders, lteTrimmed, orderId).filter((p) => {
            const sib = orders.find((o) => o.id === p.orderId);
            return Boolean(sib && sib.status !== 'completed' && sib.status !== 'cancelled');
          })
        : [];
      const fields = buildOrderSummaryFields(input);

      if (!isCloudMode) {
        const promoteMap = new Map(promotePatches.map((p) => [p.orderId, p.lteNumber]));
        let updatedRecord: TransportOrder | undefined;
        updateLocal((prev) => ({
          ...prev,
          orders: prev.orders.map((o) => {
            if (o.id === orderId) {
              updatedRecord = { ...o, ...fields };
              return updatedRecord;
            }
            const nextLte = promoteMap.get(o.id);
            return nextLte ? { ...o, lteNumber: nextLte } : o;
          }),
        }));
        return updatedRecord;
      }

      const needsStatusHeal = Boolean(
        rawExistingOrder && !isCanonicalOrderStatus(rawExistingOrder.status)
      );
      const healedStatus = needsStatusHeal
        ? rawExistingOrder?.assignedDriverId || rawExistingOrder?.assignedTruckId
          ? 'assigned'
          : 'unassigned'
        : undefined;
      const mainPayload: Record<string, unknown> = {
        ...fields,
        ...(healedStatus ? { status: healedStatus } : {}),
        updatedAt: serverTimestamp(),
      };

      try {
        await updateDoc(doc(db, 'orders', orderId), mainPayload);
        if (promotePatches.length > 0) {
          await applySiblingLtePromotions(promotePatches, cloudOrders, [orderId]);
        }
        return rawExistingOrder
          ? {
              ...rawExistingOrder,
              ...fields,
              status: healedStatus ?? normalizeOrderStatus(rawExistingOrder.status),
            }
          : undefined;
      } catch (err) {
        handleFirestoreError(
          err,
          OperationType.UPDATE,
          `orders/${orderId}`,
          buildOrderUpdateDiagnosticContext({
            action: 'updateOrder',
            payloadKeys: Object.keys(mainPayload),
            rawOrder: rawExistingOrder as unknown as Record<string, unknown> | undefined,
            promotePatchIds: promotePatches.map((p) => p.orderId),
            siteIdChanged: rawExistingOrder ? rawExistingOrder.siteId !== fields.siteId : undefined,
          })
        );
      }
    },
    [isCloudMode, orders, cloudOrders, updateLocal]
  );

  const assignOrder = useCallback(
    async (
      orderId: string,
      payload: {
        driverId: string;
        secondaryDriverId?: string;
        truckId: string;
        trailerId: string;
        tankId: string;
        score: number;
        notes: string;
      }
    ) => {
      const notes = clampStr(payload.notes, FIELD_LIMITS.notesMax);
      const score = Math.max(0, Math.min(100, Math.round(payload.score)));
      const cleanSecondaryId =
        payload.secondaryDriverId && payload.secondaryDriverId !== payload.driverId
          ? clampStr(payload.secondaryDriverId, FIELD_LIMITS.idMax)
          : '';

      if (!isCloudMode) {
        updateLocal((prev) => ({
          ...prev,
          orders: prev.orders.map((o) =>
            o.id === orderId
              ? {
                  ...o,
                  status: 'assigned',
                  assignedDriverId: payload.driverId,
                  secondaryDriverId: cleanSecondaryId,
                  assignedTruckId: payload.truckId,
                  assignedTrailerId: payload.trailerId,
                  assignedTankId: payload.tankId,
                  assignmentScore: score,
                  assignmentNotes: notes,
                }
              : o
          ),
        }));
        return;
      }

      const assignPayload = {
        status: 'assigned' as const,
        assignedDriverId: payload.driverId,
        secondaryDriverId: cleanSecondaryId,
        assignedTruckId: payload.truckId,
        assignedTrailerId: payload.trailerId,
        assignedTankId: payload.tankId,
        assignmentScore: score,
        assignmentNotes: notes,
        updatedAt: serverTimestamp(),
      };
      try {
        await updateDoc(doc(db, 'orders', orderId), assignPayload);
      } catch (err) {
        const rawOrder = cloudOrders.find((o) => o.id === orderId);
        handleFirestoreError(
          err,
          OperationType.UPDATE,
          `orders/${orderId}`,
          buildOrderUpdateDiagnosticContext({
            action: 'assignOrder',
            payloadKeys: Object.keys(assignPayload),
            rawOrder: rawOrder as unknown as Record<string, unknown> | undefined,
          })
        );
      }
    },
    [isCloudMode, cloudOrders, updateLocal]
  );

  const swapOrderAssignments = useCallback(
    async (
      orderAId: string,
      orderBId: string,
      options?: { swapDates?: boolean }
    ) => {
      const orderA = orders.find((o) => o.id === orderAId);
      const orderB = orders.find((o) => o.id === orderBId);
      if (!orderA || !orderB) {
        throw new Error('Selected order could not be found.');
      }
      const swapDates = options?.swapDates ?? true;
      const [updateA, updateB] = buildSwapOrdersUpdate(orderA, orderB, swapDates, orders);
      const { extraUpdates } = computeSwapOrdersLteChanges({
        orderA,
        orderB,
        allOrders: orders,
        nextA: {
          deliveryDate: updateA.deliveryDate,
          driverId: updateA.assignedDriverId,
          truckId: updateA.assignedTruckId,
        },
        nextB: {
          deliveryDate: updateB.deliveryDate,
          driverId: updateB.assignedDriverId,
          truckId: updateB.assignedTruckId,
        },
      });

      if (!isCloudMode) {
        const byId = new Map([
          [updateA.orderId, updateA],
          [updateB.orderId, updateB],
        ]);
        const extraLteMap = new Map(extraUpdates.map((u) => [u.orderId, u.lteNumber]));
        updateLocal((prev) => ({
          ...prev,
          orders: prev.orders.map((o) => {
            const patch = byId.get(o.id);
            if (patch) {
              return {
                ...o,
                lteNumber: patch.lteNumber ?? o.lteNumber,
                status: patch.status,
                assignedDriverId: patch.assignedDriverId,
                secondaryDriverId: patch.secondaryDriverId ?? '',
                assignedTruckId: patch.assignedTruckId,
                assignedTrailerId: patch.assignedTrailerId,
                assignedTankId: patch.assignedTankId,
                assignmentScore: patch.assignmentScore,
                assignmentNotes: patch.assignmentNotes,
                collectionDate: patch.collectionDate,
                deliveryDate: patch.deliveryDate,
              };
            }
            const nextLte = extraLteMap.get(o.id);
            return nextLte ? { ...o, lteNumber: nextLte } : o;
          }),
        }));
        return;
      }

      try {
        const batch = writeBatch(db);
        for (const item of [updateA, updateB]) {
          batch.update(doc(db, 'orders', item.orderId), {
            ...(item.lteNumber
              ? { lteNumber: clampStr(item.lteNumber, FIELD_LIMITS.lteNumberMax) }
              : {}),
            status: item.status,
            assignedDriverId: item.assignedDriverId,
            secondaryDriverId: item.secondaryDriverId ?? '',
            assignedTruckId: item.assignedTruckId,
            assignedTrailerId: item.assignedTrailerId,
            assignedTankId: item.assignedTankId,
            assignmentScore: item.assignmentScore,
            assignmentNotes: clampStr(item.assignmentNotes, FIELD_LIMITS.notesMax),
            collectionDate: clampStr(item.collectionDate, FIELD_LIMITS.dateMax),
            deliveryDate: clampStr(item.deliveryDate, FIELD_LIMITS.dateMax),
            updatedAt: serverTimestamp(),
          });
        }
        await batch.commit();
        if (extraUpdates.length > 0) {
          await applySiblingLtePromotions(extraUpdates, cloudOrders, [orderAId, orderBId]);
        }
      } catch (err) {
        handleFirestoreError(
          err,
          OperationType.WRITE,
          `swap_orders/${orderAId}_${orderBId}`,
          buildOrderUpdateDiagnosticContext({
            action: 'swapOrderAssignments',
            payloadKeys: [
              'lteNumber',
              'status',
              'assignedDriverId',
              'assignedTruckId',
              'assignedTrailerId',
              'assignedTankId',
              'assignmentScore',
              'assignmentNotes',
              'collectionDate',
              'deliveryDate',
              'updatedAt',
            ],
            rawOrder: cloudOrders.find((o) => o.id === orderAId) as unknown as
              | Record<string, unknown>
              | undefined,
            promotePatchIds: extraUpdates.map((u) => u.orderId),
          })
        );
      }
    },
    [isCloudMode, orders, cloudOrders, updateLocal]
  );

  const moveOrderAssignment = useCallback(
    async (
      orderId: string,
      payload: {
        targetRow: FleetScheduleRow;
        targetDeliveryDate?: string;
        driverOverride?: Driver | null;
        truckOverride?: Truck | null;
        trailerOverride?: Trailer | null;
        tankOverride?: Tank | null;
        score?: number;
        notes?: string;
      }
    ) => {
      const order = orders.find((o) => o.id === orderId);
      if (!order) {
        throw new Error('Order not found.');
      }
      const patch = buildMoveOrderUpdate({
        order,
        targetRow: payload.targetRow,
        targetDeliveryDate: payload.targetDeliveryDate,
        driverOverride: payload.driverOverride,
        truckOverride: payload.truckOverride,
        trailerOverride: payload.trailerOverride,
        tankOverride: payload.tankOverride,
        score: payload.score,
        notes: payload.notes,
        allOrders: orders,
      });
      const { extraUpdates } = computeMoveOrderLteChanges({
        order,
        allOrders: orders,
        nextDeliveryDate: patch.deliveryDate,
        nextDriverId: patch.assignedDriverId,
        nextTruckId: patch.assignedTruckId,
      });

      if (!isCloudMode) {
        const extraLteMap = new Map(extraUpdates.map((u) => [u.orderId, u.lteNumber]));
        updateLocal((prev) => ({
          ...prev,
          orders: prev.orders.map((o) => {
            if (o.id === orderId) {
              return {
                ...o,
                lteNumber: patch.lteNumber ?? o.lteNumber,
                status: patch.status,
                assignedDriverId: patch.assignedDriverId,
                secondaryDriverId: patch.secondaryDriverId ?? '',
                assignedTruckId: patch.assignedTruckId,
                assignedTrailerId: patch.assignedTrailerId,
                assignedTankId: patch.assignedTankId,
                assignmentScore: patch.assignmentScore,
                assignmentNotes: patch.assignmentNotes,
                collectionDate: patch.collectionDate,
                deliveryDate: patch.deliveryDate,
              };
            }
            const nextLte = extraLteMap.get(o.id);
            return nextLte ? { ...o, lteNumber: nextLte } : o;
          }),
        }));
        return;
      }

      const mainUpdate = {
        ...(patch.lteNumber
          ? { lteNumber: clampStr(patch.lteNumber, FIELD_LIMITS.lteNumberMax) }
          : {}),
        status: patch.status,
        assignedDriverId: patch.assignedDriverId,
        secondaryDriverId: patch.secondaryDriverId ?? '',
        assignedTruckId: patch.assignedTruckId,
        assignedTrailerId: patch.assignedTrailerId,
        assignedTankId: patch.assignedTankId,
        assignmentScore: patch.assignmentScore,
        assignmentNotes: clampStr(patch.assignmentNotes, FIELD_LIMITS.notesMax),
        collectionDate: clampStr(patch.collectionDate, FIELD_LIMITS.dateMax),
        deliveryDate: clampStr(patch.deliveryDate, FIELD_LIMITS.dateMax),
        updatedAt: serverTimestamp(),
      };
      try {
        await updateDoc(doc(db, 'orders', orderId), mainUpdate);
        if (extraUpdates.length > 0) {
          await applySiblingLtePromotions(extraUpdates, cloudOrders, [orderId]);
        }
      } catch (err) {
        const rawOrder = cloudOrders.find((o) => o.id === orderId);
        handleFirestoreError(
          err,
          OperationType.UPDATE,
          `orders/${orderId}`,
          buildOrderUpdateDiagnosticContext({
            action: 'moveOrderAssignment',
            payloadKeys: Object.keys(mainUpdate),
            rawOrder: rawOrder as unknown as Record<string, unknown> | undefined,
            promotePatchIds: extraUpdates.map((u) => u.orderId),
          })
        );
      }
    },
    [isCloudMode, orders, cloudOrders, updateLocal]
  );

  const clearOrderAssignment = useCallback(
    async (orderId: string) => {
      if (!isCloudMode) {
        updateLocal((prev) => ({
          ...prev,
          orders: prev.orders.map((o) =>
            o.id === orderId
              ? {
                  ...o,
                  status: 'unassigned',
                  assignedDriverId: '',
                  secondaryDriverId: '',
                  assignedTruckId: '',
                  assignedTrailerId: '',
                  assignedTankId: '',
                  assignmentScore: 0,
                  assignmentNotes: '',
                }
              : o
          ),
        }));
        return;
      }

      const clearPayload = {
        status: 'unassigned' as const,
        assignedDriverId: '',
        secondaryDriverId: '',
        assignedTruckId: '',
        assignedTrailerId: '',
        assignedTankId: '',
        assignmentScore: 0,
        assignmentNotes: '',
        updatedAt: serverTimestamp(),
      };
      try {
        await updateDoc(doc(db, 'orders', orderId), clearPayload);
      } catch (err) {
        const rawOrder = cloudOrders.find((o) => o.id === orderId);
        handleFirestoreError(
          err,
          OperationType.UPDATE,
          `orders/${orderId}`,
          buildOrderUpdateDiagnosticContext({
            action: 'clearOrderAssignment',
            payloadKeys: Object.keys(clearPayload),
            rawOrder: rawOrder as unknown as Record<string, unknown> | undefined,
          })
        );
      }
    },
    [isCloudMode, cloudOrders, updateLocal]
  );

  const updateOrderStatus = useCallback(
    async (orderId: string, status: OrderStatus) => {
      const nextStatus = normalizeOrderStatus(status);
      if (!isCloudMode) {
        updateLocal((prev) => ({
          ...prev,
          orders: prev.orders.map((o) => (o.id === orderId ? { ...o, status: nextStatus } : o)),
        }));
        return;
      }

      const statusPayload = {
        status: nextStatus,
        updatedAt: serverTimestamp(),
      };
      try {
        await updateDoc(doc(db, 'orders', orderId), statusPayload);
      } catch (err) {
        const rawOrder = cloudOrders.find((o) => o.id === orderId);
        handleFirestoreError(
          err,
          OperationType.UPDATE,
          `orders/${orderId}`,
          buildOrderUpdateDiagnosticContext({
            action: 'updateOrderStatus',
            payloadKeys: Object.keys(statusPayload),
            rawOrder: rawOrder as unknown as Record<string, unknown> | undefined,
            extra: { nextStatus },
          })
        );
      }
    },
    [isCloudMode, cloudOrders, updateLocal]
  );

  const reactivateOrder = useCallback(
    async (orderId: string) => {
      const notes = 'Reactivated from cancelled';
      if (!isCloudMode) {
        updateLocal((prev) => ({
          ...prev,
          orders: prev.orders.map((o) =>
            o.id === orderId
              ? {
                  ...o,
                  status: 'unassigned',
                  assignedDriverId: '',
                  secondaryDriverId: '',
                  assignedTruckId: '',
                  assignedTrailerId: '',
                  assignedTankId: '',
                  assignmentScore: 0,
                  assignmentNotes: notes,
                }
              : o
          ),
        }));
        return;
      }

      const reactivatePayload = {
        status: 'unassigned' as const,
        assignedDriverId: '',
        secondaryDriverId: '',
        assignedTruckId: '',
        assignedTrailerId: '',
        assignedTankId: '',
        assignmentScore: 0,
        assignmentNotes: notes,
        updatedAt: serverTimestamp(),
      };
      try {
        await updateDoc(doc(db, 'orders', orderId), reactivatePayload);
      } catch (err) {
        const rawOrder = cloudOrders.find((o) => o.id === orderId);
        handleFirestoreError(
          err,
          OperationType.UPDATE,
          `orders/${orderId}`,
          buildOrderUpdateDiagnosticContext({
            action: 'reactivateOrder',
            payloadKeys: Object.keys(reactivatePayload),
            rawOrder: rawOrder as unknown as Record<string, unknown> | undefined,
          })
        );
      }
    },
    [isCloudMode, cloudOrders, updateLocal]
  );

  const deleteOrder = useCallback(
    async (orderId: string) => {
      if (!isCloudMode) {
        updateLocal((prev) => ({
          ...prev,
          orders: prev.orders.filter((o) => o.id !== orderId),
        }));
        return;
      }

      try {
        await deleteDoc(doc(db, 'orders', orderId));
      } catch (err) {
        const rawOrder = cloudOrders.find((o) => o.id === orderId);
        handleFirestoreError(
          err,
          OperationType.DELETE,
          `orders/${orderId}`,
          buildOrderUpdateDiagnosticContext({
            action: 'deleteOrder',
            payloadKeys: [],
            rawOrder: rawOrder as unknown as Record<string, unknown> | undefined,
            extra: {
              batchStep: 'single_deleteDoc',
              userRole: currentUserRole ?? 'unknown',
            },
          })
        );
      }
    },
    [isCloudMode, cloudOrders, currentUserRole, updateLocal]
  );

  const saveAuthorizedUser = useCallback(
    async (input: {
      email: string;
      displayName: string;
      password?: string;
      linkExistingAuth?: boolean;
      role: AuthorizedUserRole;
      status?: AuthorizedUserStatus;
      notes: string;
    }) => {
      if (!isCloudMode || !uid || !isOwnerAdmin) {
        throw new Error('Only the primary account owner can manage team access.');
      }
      const targetEmail = normalizeEmail(input.email);
      if (!isValidEmailAddress(targetEmail)) {
        throw new Error('Please enter a valid email address.');
      }

      const existingUser = cloudAuthorizedUsers.find(
        (item) => normalizeEmail(item.email) === targetEmail
      );
      const nextRole: AuthorizedUserRole = isOwnerAdminEmail(targetEmail)
        ? 'admin'
        : input.role === 'admin'
        ? 'admin'
        : 'dispatcher';
      const nextStatus: AuthorizedUserStatus = isOwnerAdminEmail(targetEmail)
        ? 'active'
        : input.status === 'revoked'
        ? 'revoked'
        : 'active';

      const guard = canModifyAuthorizedUser({
        actorEmail: userEmailLower,
        actorRole: currentUserRole,
        targetEmail,
        action: existingUser ? 'update_role' : 'create',
        nextRole,
        nextStatus,
      });
      if (!guard.allowed) {
        throw new Error(guard.reason || 'Permission denied.');
      }

      const displayName = clampStr(input.displayName, FIELD_LIMITS.nameMax);
      if (!displayName) {
        throw new Error('Enter the team member name.');
      }
      const notes = clampStr(input.notes, FIELD_LIMITS.notesMax);
      const path = `authorizedUsers/${targetEmail}`;

      if (!existingUser && !input.linkExistingAuth) {
        const pwdCheck = validateTeamMemberPassword(input.password ?? '');
        if (!pwdCheck.valid) {
          throw new Error(pwdCheck.reason || 'Enter a stronger password.');
        }
        try {
          await provisionTeamMemberAuth({
            email: targetEmail,
            password: input.password!,
            displayName,
          });
        } catch (authErr) {
          const code = (authErr as { code?: string })?.code ?? '';
          if (code === 'auth/email-already-in-use') {
            throw new Error(
              'AUTH_EMAIL_EXISTS: A login account already exists for this email. Tick "Re-authorize existing login account" below to grant access without changing its password.'
            );
          }
          throw new Error(formatFirebaseAuthError(authErr, 'Could not create team login account.'));
        }
      }

      try {
        if (existingUser) {
          await updateDoc(doc(db, 'authorizedUsers', targetEmail), {
            displayName,
            role: nextRole,
            status: nextStatus,
            notes,
            updatedAt: serverTimestamp(),
          });
        } else {
          await setDoc(doc(db, 'authorizedUsers', targetEmail), {
            id: targetEmail,
            ownerId: uid,
            workspaceId: WORKSPACE_ID,
            email: targetEmail,
            displayName,
            role: nextRole,
            status: nextStatus,
            addedBy: clampStr(userEmailLower || uid, FIELD_LIMITS.emailMax),
            notes,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }
      } catch (err) {
        handleFirestoreError(err, existingUser ? OperationType.UPDATE : OperationType.CREATE, path);
      }
    },
    [isCloudMode, uid, isOwnerAdmin, cloudAuthorizedUsers, userEmailLower, currentUserRole]
  );

  const updateOwnPassword = useCallback(
    async (currentPassword: string, newPassword: string) => {
      if (!isCloudMode || !uid || !isOwnerAdmin) {
        throw new Error('Only the primary account owner can change the owner password here.');
      }
      if (!currentPassword) {
        throw new Error('Enter your current password to confirm this change.');
      }
      const pwdCheck = validateTeamMemberPassword(newPassword);
      if (!pwdCheck.valid) {
        throw new Error(pwdCheck.reason || 'Enter a stronger new password.');
      }
      try {
        await changeCurrentUserPassword({ currentPassword, newPassword });
      } catch (err) {
        throw new Error(formatFirebaseAuthError(err, 'Could not update your password.'));
      }
    },
    [isCloudMode, uid, isOwnerAdmin]
  );

  const toggleAuthorizedUserStatus = useCallback(
    async (targetEmailRaw: string) => {
      if (!isCloudMode || !uid || !isOwnerAdmin) {
        throw new Error('Only the primary account owner can manage team access.');
      }
      const targetEmail = normalizeEmail(targetEmailRaw);
      const target = cloudAuthorizedUsers.find(
        (u) => normalizeEmail(u.email) === targetEmail
      );
      if (!target) return;
      const nextStatus: AuthorizedUserStatus = target.status === 'active' ? 'revoked' : 'active';
      const guard = canModifyAuthorizedUser({
        actorEmail: userEmailLower,
        actorRole: currentUserRole,
        targetEmail,
        action: 'toggle_status',
        nextStatus,
      });
      if (!guard.allowed) {
        throw new Error(guard.reason || 'Cannot change access status.');
      }
      try {
        await updateDoc(doc(db, 'authorizedUsers', targetEmail), {
          status: nextStatus,
          updatedAt: serverTimestamp(),
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `authorizedUsers/${targetEmail}`);
      }
    },
    [isCloudMode, uid, isOwnerAdmin, cloudAuthorizedUsers, userEmailLower, currentUserRole]
  );

  const deleteAuthorizedUser = useCallback(
    async (targetEmailRaw: string) => {
      if (!isCloudMode || !uid || !isOwnerAdmin) {
        throw new Error('Only the primary account owner can manage team access.');
      }
      const targetEmail = normalizeEmail(targetEmailRaw);
      const guard = canModifyAuthorizedUser({
        actorEmail: userEmailLower,
        actorRole: currentUserRole,
        targetEmail,
        action: 'delete',
      });
      if (!guard.allowed) {
        throw new Error(guard.reason || 'Cannot delete authorized user.');
      }
      try {
        await deleteDoc(doc(db, 'authorizedUsers', targetEmail));
      } catch (err) {
        handleFirestoreError(err, OperationType.DELETE, `authorizedUsers/${targetEmail}`);
      }
    },
    [isCloudMode, uid, isOwnerAdmin, userEmailLower, currentUserRole]
  );

  const authorizedUsers = useMemo(
    () =>
      [...cloudAuthorizedUsers].sort((a, b) => {
        if (isOwnerAdminEmail(a.email)) return -1;
        if (isOwnerAdminEmail(b.email)) return 1;
        if (a.status !== b.status) return a.status === 'active' ? -1 : 1;
        return a.email.localeCompare(b.email);
      }),
    [cloudAuthorizedUsers]
  );

  return {
    authReady,
    user,
    authorizationStatus: authResolution.status,
    currentUserRole,
    isOwnerAdmin,
    authorizedUsers,
    isCloudMode,
    loadingData,
    authError,
    drivers,
    driverSicRecords,
    driverLicenseRecords,
    driverLeaves,
    sicTrainings,
    sicCatalog,
    driverTrainingBookings,
    trucks,
    maintenancePlans,
    truckMovementTypes,
    truckMovements,
    workshops,
    dieselCards,
    vehicleExpiryRecords,
    trailers,
    tanks,
    products,
    customers,
    sites,
    collectionPoints,
    deliveryAreas,
    orders,
    signInWithEmail,
    resendVerificationEmail,
    refreshAuthUser,
    signOutUser,
    seedCloudSampleFleet,
    syncCloudDriverMasterRecords,
    saveAuthorizedUser,
    updateOwnPassword,
    toggleAuthorizedUserStatus,
    deleteAuthorizedUser,
    saveDriver,
    saveDriverSicRecord,
    saveDriverLicenseRecord,
    deleteDriver,
    saveDriverLeave,
    deleteDriverLeave,
    saveSicTraining,
    deleteSicTraining,
    saveDriverTrainingBooking,
    deleteDriverTrainingBooking,
    saveTruck,
    deleteTruck,
    saveMaintenancePlan,
    cancelMaintenancePlan,
    deleteMaintenancePlan,
    saveTruckMovementType,
    deleteTruckMovementType,
    saveWorkshop,
    deleteWorkshop,
    saveTruckMovement,
    deleteTruckMovement,
    saveDieselCard,
    deleteDieselCard,
    seedDieselCards,
    saveVehicleExpiryRecord,
    deleteVehicleExpiryRecord,
    seedVehicleExpiryRecords,
    saveTrailer,
    deleteTrailer,
    saveTank,
    deleteTank,
    saveProduct,
    deleteProduct,
    saveCustomer,
    deleteCustomer,
    saveSite,
    deleteSite,
    saveCollectionPoint,
    deleteCollectionPoint,
    saveDeliveryArea,
    deleteDeliveryArea,
    createOrder,
    importScheduleOrders,
    updateOrder,
    assignOrder,
    clearOrderAssignment,
    swapOrderAssignments,
    moveOrderAssignment,
    updateOrderStatus,
    reactivateOrder,
    deleteOrder,
  };
}
