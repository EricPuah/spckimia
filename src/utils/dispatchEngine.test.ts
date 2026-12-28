import test from 'node:test';
import assert from 'node:assert/strict';
import {
  analyzeOrderAssignments,
  buildDriverSicEntries,
  buildMergedVehicleExpiryRecords,
  checkMonsantoReservationCompliance,
  countDriverComplianceAlerts,
  countVehicleExpiryAlerts,
  evaluateCustomerSicForDriver,
  evaluateDriverForOrder,
  evaluateManualAssignment,
  evaluateTankForOrder,
  evaluateTrailerForOrder,
  evaluateTruckForOrder,
  findMonsantoReservedTank,
  findMonsantoReservedTrailer,
  findPuspakomTgLangsatWorkshop,
  formatCardExpiry,
  getAvailableDriverSicSpecs,
  getAvailableWorkshopsForMovementType,
  getConciseCandidateNotices,
  getDriverExpiryNotices,
  getDriverUnitCode,
  getExpiryHighlightLevel,
  getMovementAssetType,
  getResolvedTruckUnitCode,
  getVehicleExpiryNotices,
  isMonsantoDeliveryOrder,
  isMonsantoSite,
  isPuspakomMovementType,
  isPuspakomTgLangsatWorkshop,
  removeDriverSicTraining,
  resolveDieselCardUnitCode,
  resolveOutstationChainContext,
  sortDriversByUnitCode,
  sortWorkshopsAlphabetically,
  upsertDriverSicTraining,
} from './dispatchEngine';
import { createInitialDriverDataset } from '../data/driverRecordsData';
import {
  buildScheduleImportPlan,
  SCHEDULE_IMPORT_DEFAULT_START_DATE,
} from '../data/scheduleImportData';
import { createLocalSeedDataset } from '../data/seedData';
import {
  createInitialDieselCards,
  createInitialVehicleExpiryRecords,
} from '../data/truckRecordsData';
import {
  calculateDriverYearlyLeaveSummary,
  classifyOperationalRegion,
  detectRouteBacktrack,
  isLongRepositioningLeg,
  isNearbyTurnaround,
  optimizeOrderRoute,
  pickupRequiresCcmEntry,
  resolveGeoPoint,
  siteRequiresJurongIslandPass,
} from './routeOptimizer';
import {
  buildDailyShareSheetData,
  buildFleetScheduleRows,
  buildMoveOrderUpdate,
  buildOrderUpdateDiagnosticContext,
  buildSwapOrdersUpdate,
  compactPlateForShare,
  computeMoveOrderLteChanges,
  computePromoteSiblingsLtePatches,
  computeSwapOrdersLteChanges,
  filterEligibleSiblingLtePatches,
  isCanonicalOrderStatus,
  formatDailyShareSheetText,
  formatDriverShortName,
  formatMaintenanceCalendarLabel,
  formatOrderDriversLabel,
  formatOrderRouteTitle,
  formatOrderShareSummary,
  formatShareSheetDateHeader,
  formatTruckMovementCalendarLabel,
  formatWorkshopShortName,
  getCalendarMaintenanceAndInspectionsForDate,
  getOrderMatrixTone,
  getProductBandColorClass,
  getPublicHolidayInfo,
  getPublicHolidayLabel,
  getRowBlockersOnDate,
  getToneClasses,
  groupFleetRowsByProduct,
  isInspectionMovement,
  isSundayIso,
  matchesOrderDateFilter,
} from './planningCalendarUtils';
import {
  calculateAgeFromDob,
  CARGO_TYPE_OPTIONS,
  computeExperienceYears,
  createDefaultProductConfigs,
  EXPIRY_WARNING_DAYS,
  getDriverPrimaryPhone,
  getEffectiveSicCatalog,
  getOrderCollectionDate,
  getPassExpiryWarningDays,
  getProductColorStyle,
  groupCollectionPointsByArea,
  hydrateDriverRecords,
  matchesSiteProduct,
  normalizeOrderStatus,
  normalizeProductName,
  normalizeSiteProducts,
  normalizeTrailerChassisType,
  normalizeTruckClass,
  sortProducts,
  tonsToLiters,
  truckCanPullTrailer,
  EMPTY_VEHICLE_EXPIRY_DATES,
  type CollectionPoint,
  type CustomerSicSpec,
  type CustomerSite,
  type DeliveryArea,
  type Driver,
  type DriverLeave,
  type DriverLicenseRecord,
  type DriverRecordView,
  type DriverSicRecord,
  type DriverTrainingBooking,
  type MaintenancePlan,
  type ProductConfig,
  type Tank,
  type Trailer,
  type TransportOrder,
  type Truck,
  type TruckMovement,
  type VehicleExpiryRecord,
  type Workshop,
  buildAreaOptionGroups,
  createDefaultDeliveryAreas,
  getDefaultTonsForProduct,
  getNextLteNumber,
  getKohOrderDefaults,
  getStopLteLabel,
  groupSitesByArea,
  parseLteParts,
  pickDefaultCustomerId,
  pickDefaultPickupLocation,
  suggestTripLteNumber,
} from '../types/logistics';

const defaultProducts = createDefaultProductConfigs('user_1');

const chevronSite: CustomerSite = {
  id: 'site_chem',
  ownerId: 'user_1',
  name: 'Pasir Gudang Chemical Plant',
  customerName: 'Meridian Petrochem',
  zone: 'Pasir Gudang',
  sicNeeded: true,
  sicTrainingKey: 'CHEVRON',
  requiresHazmat: true,
  notes: 'CHEVRON SIC verified at security gate.',
};

const jurongIslandSite: CustomerSite = {
  id: 'site_ji',
  ownerId: 'user_1',
  name: 'Jurong Island Evonik Plant',
  customerName: 'Evonik',
  zone: 'Jurong Island',
  sicNeeded: true,
  sicTrainingKey: 'EVONIK',
  requiresHazmat: true,
  notes: 'Jurong Island Pass mandatory.',
};

const beechamSite: CustomerSite = {
  id: 'site_beecham',
  ownerId: 'user_1',
  name: 'Tuas Water Treatment',
  customerName: 'Ranhill',
  zone: 'Tuas',
  sicNeeded: true,
  sicTrainingKey: 'BEECHAM',
  requiresHazmat: true,
  notes: 'BEECHAM attendance date required.',
};

const rawangSite: CustomerSite = {
  id: 'site_rawang',
  ownerId: 'user_1',
  name: 'Rawang Industrial Chemical',
  customerName: 'Kansai MY',
  zone: 'Rawang',
  sicNeeded: false,
  sicTrainingKey: '',
  requiresHazmat: false,
  notes: 'Central MY site.',
};

const bantingSite: CustomerSite = {
  id: 'site_banting',
  ownerId: 'user_1',
  name: 'Banting Polymer Plant',
  customerName: 'Top Glove Chem',
  zone: 'Banting',
  sicNeeded: false,
  sicTrainingKey: '',
  requiresHazmat: false,
  notes: 'Selangor Banting plant.',
};

const nonSicSite: CustomerSite = {
  id: 'site_open',
  ownerId: 'user_1',
  name: 'Senai Commercial Dock',
  customerName: 'Southern Mfg',
  zone: 'Senai',
  sicNeeded: false,
  sicTrainingKey: '',
  requiresHazmat: false,
  notes: 'No SIC required.',
};

const collectionPoints: CollectionPoint[] = [
  {
    id: 'cp_ccm',
    ownerId: 'user_1',
    name: 'CCM / PGW',
    zone: 'Pasir Gudang',
    sicNeeded: true,
    sicTrainingKey: 'CCM_ENTRY_PASS',
    requiresHazmat: true,
    notes: 'Requires CCM Entry Pass.',
  },
  {
    id: 'cp_cife',
    ownerId: 'user_1',
    name: 'CIFE Jurong Island Terminal',
    zone: 'Jurong Island',
    sicNeeded: true,
    sicTrainingKey: 'SEMBCORP_JI',
    requiresHazmat: true,
    notes: 'Requires Jurong Island Pass & Sembcorp JI SIC.',
  },
  {
    id: 'cp_banting',
    ownerId: 'user_1',
    name: 'Banting Chemical Plant',
    zone: 'Banting',
    sicNeeded: false,
    sicTrainingKey: '',
    requiresHazmat: false,
    notes: 'Outstation pickup.',
  },
];

const baseOrder: TransportOrder = {
  id: 'ord_1',
  ownerId: 'user_1',
  lteNumber: 'LTE-2601',
  customerName: 'Meridian Petrochem',
  pickupLocation: 'Pasir Gudang Terminal',
  siteId: 'site_chem',
  siteName: chevronSite.name,
  stops: [
    {
      siteId: 'site_chem',
      siteName: chevronSite.name,
      customerName: chevronSite.customerName,
      volumeTons: 18,
    },
  ],
  cargoType: 'CSL',
  volumeTons: 18,
  deliveryDate: '2026-12-20',
  status: 'unassigned',
  assignedDriverId: '',
  assignedTruckId: '',
  assignedTrailerId: '',
  assignedTankId: '',
  assignmentScore: 0,
  assignmentNotes: '',
  notes: '',
};

const drivers: DriverRecordView[] = [
  {
    id: 'drv_valid',
    ownerId: 'user_1',
    staffNo: 'D01',
    name: 'Marcus Tan',
    dateJoined: '2017-01-01',
    dateResigned: '',
    employmentStatus: 'ACTIVE',
    newNric: '850101-01-1234',
    dateOfBirth: '1985-01-01',
    bloodGroup: 'O+',
    nationality: 'Malaysian',
    passportNo: 'A12345678',
    passportExpiry: '2029-01-01',
    email: 'marcus@spckimiahab.com',
    workPhone: '+60 12 718 8810',
    personalPhone: '',
    emergencyPhone: '',
    phone: '+60 12 718 8810',
    homeDepot: 'Pasir Gudang',
    mainTruckId: 'trk_main',
    allowedProducts: ['CSL', 'HCL', 'Cargo'],
    customerTrainings: {
      CHEVRON: '2028-03-03',
      EVONIK: '2028-03-03',
      BEECHAM: '2023-12-13',
      SEMBCORP_JI: '2028-05-05',
    },
    driverPasses: {
      CCM_ENTRY_PASS: '2027-05-22',
      HAZMAT: '2028-08-17',
    },
    jurongIslandPass: {
      passNo: 'SP15012100868',
      sponsoredBy: 'Evonik',
      issuedOn: '2015-01-21',
      expiryDate: '2028-06-30',
    },
    annualLeaveEntitlement: 14,
    extraAnnualLeave: 2,
    mcEntitlement: 14,
    extraMcLeave: 0,
    hazmatCertified: true,
    availability: 'available',
    experienceYears: 9,
  },
  {
    id: 'drv_expiring_before_delivery',
    ownerId: 'user_1',
    staffNo: 'D02',
    name: 'Kelvin Lim',
    dateJoined: '2020-01-01',
    dateResigned: '',
    employmentStatus: 'ACTIVE',
    newNric: '880202-01-2233',
    dateOfBirth: '1988-02-02',
    bloodGroup: 'A+',
    nationality: 'Malaysian',
    passportNo: 'A22334455',
    passportExpiry: '2029-01-01',
    email: 'kelvin@spckimiahab.com',
    workPhone: '+60 12 222 1100',
    personalPhone: '',
    emergencyPhone: '',
    phone: '+60 12 222 1100',
    homeDepot: 'Pasir Gudang',
    mainTruckId: 'trk_alt',
    allowedProducts: ['CSL', 'HCL', 'Cargo'],
    customerTrainings: {
      CHEVRON: '2026-12-18',
      EVONIK: '2028-03-03',
    },
    driverPasses: {
      CCM_ENTRY_PASS: '2026-12-10',
      HAZMAT: '2028-08-17',
    },
    jurongIslandPass: {
      passNo: '',
      sponsoredBy: '',
      issuedOn: '',
      expiryDate: '',
    },
    annualLeaveEntitlement: 14,
    extraAnnualLeave: 0,
    mcEntitlement: 14,
    extraMcLeave: 0,
    hazmatCertified: true,
    availability: 'available',
    experienceYears: 6,
  },
  {
    id: 'drv_pending',
    ownerId: 'user_1',
    staffNo: '',
    name: 'Ray Ng',
    dateJoined: '2022-01-01',
    dateResigned: '',
    employmentStatus: 'ACTIVE',
    newNric: '920303-01-3344',
    dateOfBirth: '1992-03-03',
    bloodGroup: 'B+',
    nationality: 'Malaysian',
    passportNo: 'A33445566',
    passportExpiry: '2029-01-01',
    email: 'ray@spckimiahab.com',
    workPhone: '',
    personalPhone: '+60 16 333 2211',
    emergencyPhone: '',
    phone: '+60 16 333 2211',
    homeDepot: 'Senai',
    mainTruckId: '',
    allowedProducts: ['HCL'],
    customerTrainings: {},
    driverPasses: {},
    jurongIslandPass: {
      passNo: '',
      sponsoredBy: '',
      issuedOn: '',
      expiryDate: '',
    },
    annualLeaveEntitlement: 14,
    extraAnnualLeave: 0,
    mcEntitlement: 14,
    extraMcLeave: 0,
    hazmatCertified: false,
    availability: 'available',
    experienceYears: 4,
  },
];

const trucks: Truck[] = [
  {
    id: 'trk_main',
    ownerId: 'user_1',
    plateNumber: 'JPM-4021',
    model: 'Volvo FM 380',
    truckClass: 'prime_mover',
    mainProduct: 'CSL',
    status: 'available',
    homeDepot: 'Pasir Gudang',
  },
  {
    id: 'trk_alt',
    ownerId: 'user_1',
    plateNumber: 'JPN-8810',
    model: 'Scania R500',
    truckClass: 'prime_mover',
    mainProduct: 'HCL',
    status: 'available',
    homeDepot: 'Senai',
  },
  {
    id: 'trk_rigid',
    ownerId: 'user_1',
    plateNumber: 'JSL-2204',
    model: 'Hino 500',
    truckClass: 'rigid_cargo_truck',
    mainProduct: 'Cargo',
    status: 'available',
    homeDepot: 'Senai',
  },
];

const trailers: Trailer[] = [
  {
    id: 'trl_01',
    ownerId: 'user_1',
    trailerCode: 'TRL-PG-01',
    chassisType: 'iso_20ft',
    mainTruckId: 'trk_main',
    status: 'available',
    homeDepot: 'Pasir Gudang',
  },
  {
    id: 'trl_02',
    ownerId: 'user_1',
    trailerCode: 'TRL-PG-02',
    chassisType: 'iso_20ft',
    mainTruckId: 'trk_alt',
    status: 'available',
    homeDepot: 'Senai',
  },
];

const tanks: Tank[] = [
  {
    id: 'tnk_cs_mounted',
    ownerId: 'user_1',
    tankCode: 'TNK-CS-20A',
    product: 'CSL',
    capacityLiters: 15000, // ~22.95 T CSL @ SG 1.53
    cleanStatus: 'clean',
    inspectionExpiry: '2027-08-01',
    currentTrailerId: 'trl_01',
  },
  {
    id: 'tnk_cs_other_trailer',
    ownerId: 'user_1',
    tankCode: 'TNK-CS-24B',
    product: 'CSL',
    capacityLiters: 19000,
    cleanStatus: 'clean',
    inspectionExpiry: '2027-08-01',
    currentTrailerId: 'trl_02',
  },
  {
    id: 'tnk_hcl',
    ownerId: 'user_1',
    tankCode: 'TNK-HCL-22C',
    product: 'HCL',
    capacityLiters: 20000,
    cleanStatus: 'clean',
    inspectionExpiry: '2027-08-01',
    currentTrailerId: '',
  },
  {
    id: 'tnk_cs_small',
    ownerId: 'user_1',
    tankCode: 'TNK-CS-07S',
    product: 'CSL',
    capacityLiters: 7000, // 18 T CSL @ SG 1.53 needs 11,765 L -> must be rejected
    cleanStatus: 'clean',
    inspectionExpiry: '2027-08-01',
    currentTrailerId: '',
  },
  {
    id: 'tnk_cargo',
    ownerId: 'user_1',
    tankCode: 'FLATBED-01',
    product: 'Cargo',
    capacityLiters: 25000,
    cleanStatus: 'clean',
    inspectionExpiry: '2027-08-01',
    currentTrailerId: '',
  },
];

test('Customer SIC matrix checks Exp Date vs Attd Date and counts expired matrix/pass alerts', () => {
  const chevronExpired = evaluateCustomerSicForDriver(drivers[1], 'CHEVRON', '2026-12-20');
  assert.equal(chevronExpired.eligible, false);
  assert.ok(chevronExpired.reason?.includes('CHEVRON SIC expired'));

  const beechamAttd = evaluateCustomerSicForDriver(drivers[0], 'BEECHAM', '2026-12-20');
  assert.equal(beechamAttd.eligible, true);

  const alerts = countDriverComplianceAlerts(drivers[1], '2026-12-20');
  assert.equal(alerts.expiredCount, 2);
});

test('Product normalization, canonical ordering (CSL, KOH, HCL, HYPO, H2SO4, CARGO) and experience years work', () => {
  assert.equal(normalizeProductName('Caustic Soda'), 'CSL');
  assert.deepEqual(
    sortProducts(['Cargo', 'H2SO4', 'Caustic Soda', 'HCL', 'Hypo', 'KOH']),
    ['CSL', 'KOH', 'HCL', 'HYPO', 'H2SO4', 'CARGO']
  );
  assert.ok(getProductColorStyle('CSL').badge.includes('blue'));
  assert.ok(getProductColorStyle('H2SO4').badge.includes('yellow'));
  assert.ok(getProductColorStyle('KOH').badge.includes('emerald'));
  assert.ok(getProductColorStyle('Hypo').badge.includes('orange'));
  assert.equal(getProductColorStyle('Hypo').label, 'HYPO');
  assert.ok(getProductColorStyle('HCL').badge.includes('red'));
  assert.ok(getProductColorStyle('Cargo').badge.includes('slate'));
  assert.equal(getProductColorStyle('Cargo').label, 'CARGO');
  assert.equal(computeExperienceYears('2010-10-01', '', '2026-12-18'), 16);
  assert.equal(computeExperienceYears('2023-10-11', '2026-01-15', '2026-12-18'), 2);
});

test('Specific gravity calculates tank fill in liters and rejects undersized liter capacity', () => {
  // 18T CSL @ SG 1.53 = 11,765 L
  assert.equal(tonsToLiters(18, 1.53), 11765);
  // 22T H2SO4 @ SG 1.84 = 11,957 L
  assert.equal(tonsToLiters(22, 1.84), 11957);

  assert.equal(
    evaluateTankForOrder(tanks[0], baseOrder, new Set(), undefined, undefined, defaultProducts)
      .eligible,
    true
  );

  const undersized = evaluateTankForOrder(
    tanks[3],
    baseOrder,
    new Set(),
    undefined,
    undefined,
    defaultProducts
  );
  assert.equal(undersized.eligible, false);
  assert.ok(undersized.reasons.some((r) => r.includes('7,000 L is below required 11,765 L')));
});

test('Cargo orders match standalone Rigid Cargo Truck without trailer or tank, and block Rigid Trucks from liquid/trailer orders', () => {
  const cargoOrder: TransportOrder = {
    ...baseOrder,
    id: 'ord_cargo',
    cargoType: 'Cargo',
    volumeTons: 0,
    cargoText: '12 Pallets Chemical Drums',
    siteId: nonSicSite.id,
    siteName: nonSicSite.name,
    stops: [
      {
        siteId: nonSicSite.id,
        siteName: nonSicSite.name,
        customerName: nonSicSite.customerName,
        volumeTons: 0,
        cargoText: '12 Pallets Chemical Drums',
      },
    ],
  };

  const cargoAnalysis = analyzeOrderAssignments(
    cargoOrder,
    [nonSicSite],
    drivers,
    trucks,
    trailers,
    tanks,
    [cargoOrder],
    [],
    [],
    defaultProducts,
    collectionPoints
  );
  assert.equal(cargoAnalysis.requiredLiters, 0);
  assert.ok(cargoAnalysis.candidates.length > 0);
  assert.equal(cargoAnalysis.candidates[0].truck.id, 'trk_rigid');
  assert.equal(cargoAnalysis.candidates[0].trailer, null);
  assert.equal(cargoAnalysis.candidates[0].tank, null);
  assert.equal(cargoAnalysis.candidates[0].isStandaloneCargoTruck, true);
  assert.ok(cargoAnalysis.candidates[0].reasons.some((r) => r.includes('12 Pallets Chemical Drums')));
  assert.ok(
    cargoAnalysis.candidates.every((c) => c.trailer === null && c.tank === null),
    'Cargo orders should match standalone trucks without pairing trailers'
  );

  // Rigid cargo truck must be disqualified for liquid chemical orders requiring 20ft ISOTank Chassis
  const cslCheck = evaluateTruckForOrder(trucks[2], baseOrder, new Set());
  assert.equal(cslCheck.eligible, false);
  assert.ok(cslCheck.reasons.some((r) => r.includes('cannot pair with 20ft ISOTank Chassis trailers')));

  // Normalization & trailer pairing helpers
  assert.equal(truckCanPullTrailer('prime_mover'), true);
  assert.equal(truckCanPullTrailer('rigid_cargo_truck'), false);
  assert.equal(truckCanPullTrailer('box_van'), false);
  assert.equal(normalizeTruckClass('rigid_heavy'), 'rigid_cargo_truck');
  assert.equal(normalizeTruckClass('low_loader'), 'rigid_cargo_truck');
  assert.equal(normalizeTrailerChassisType('flatbed_cargo'), 'iso_20ft');
});

test('Scheduled maintenance blocks truck automatically on matching date while cancelled plan allows dispatch', () => {
  const activePlan: MaintenancePlan = {
    id: 'mnt_1',
    ownerId: 'user_1',
    truckId: 'trk_main',
    startDate: '2026-12-19',
    endDate: '2026-12-21',
    reason: 'Annual Puspakom Inspection',
    status: 'scheduled',
    notes: '',
  };
  const blocked = evaluateTruckForOrder(trucks[0], baseOrder, new Set(), [activePlan]);
  assert.equal(blocked.eligible, false);
  assert.ok(blocked.reasons.some((r) => r.includes('Annual Puspakom Inspection')));

  const cancelledPlan: MaintenancePlan = { ...activePlan, status: 'cancelled' };
  const allowed = evaluateTruckForOrder(trucks[0], baseOrder, new Set(), [cancelledPlan]);
  assert.equal(allowed.eligible, true);
});

test('CollectionPoint compliance enforces CIFE Jurong Island & CCM Entry Pass dynamically', () => {
  assert.equal(pickupRequiresCcmEntry('CCM / PGW'), true);
  assert.equal(pickupRequiresCcmEntry('Pasir Gudang'), false);
  assert.equal(siteRequiresJurongIslandPass(jurongIslandSite), true);
  assert.equal(siteRequiresJurongIslandPass(nonSicSite), false);

  const cifePickupOrder: TransportOrder = {
    ...baseOrder,
    pickupLocation: 'CIFE Jurong Island Terminal',
    siteId: nonSicSite.id,
    siteName: nonSicSite.name,
    stops: [
      {
        siteId: nonSicSite.id,
        siteName: nonSicSite.name,
        customerName: nonSicSite.customerName,
        volumeTons: 18,
      },
    ],
  };

  const analysis = analyzeOrderAssignments(
    cifePickupOrder,
    [nonSicSite],
    drivers,
    trucks,
    trailers,
    tanks,
    [cifePickupOrder],
    [],
    [],
    defaultProducts,
    collectionPoints
  );

  assert.equal(analysis.jurongIslandRequired, true);
  assert.equal(analysis.sicRequired, true);
  assert.equal(analysis.candidates.every((c) => c.driver.id === 'drv_valid'), true);
  const kelvinDisq = analysis.disqualified.find(
    (d) => d.assetType === 'driver' && d.id === 'drv_expiring_before_delivery'
  );
  assert.ok(kelvinDisq?.reasons.some((r) => r.includes('Missing Jurong Island Pass')));
  assert.ok(kelvinDisq?.reasons.some((r) => r.includes('SEMBCORP JI SIC')));
});

test('Multi-day outstation route chaining (19/12 PG->SG, 20/12 SG->Rawang, 21/12 Banting->SG) minimizes deadhead', () => {
  const day1Assigned: TransportOrder = {
    ...baseOrder,
    id: 'ord_d1',
    lteNumber: 'LTE-D1',
    pickupLocation: 'CCM / PGW',
    siteId: beechamSite.id,
    siteName: beechamSite.name,
    stops: [
      {
        siteId: beechamSite.id,
        siteName: beechamSite.name,
        customerName: beechamSite.customerName,
        volumeTons: 18,
      },
    ],
    deliveryDate: '2026-12-19',
    status: 'assigned',
    assignedDriverId: 'drv_valid',
    assignedTruckId: 'trk_main',
    assignedTrailerId: 'trl_01',
    assignedTankId: 'tnk_cs_mounted',
  };

  const day3Assigned: TransportOrder = {
    ...baseOrder,
    id: 'ord_d3',
    lteNumber: 'LTE-D3',
    pickupLocation: 'Banting Chemical Plant',
    siteId: beechamSite.id,
    siteName: beechamSite.name,
    stops: [
      {
        siteId: beechamSite.id,
        siteName: beechamSite.name,
        customerName: beechamSite.customerName,
        volumeTons: 18,
      },
    ],
    collectionDate: '2026-12-20',
    deliveryDate: '2026-12-21',
    status: 'assigned',
    assignedDriverId: 'drv_valid',
    assignedTruckId: 'trk_main',
    assignedTrailerId: 'trl_01',
    assignedTankId: 'tnk_cs_mounted',
  };

  const day2Order: TransportOrder = {
    ...baseOrder,
    id: 'ord_d2',
    lteNumber: 'LTE-D2',
    pickupLocation: 'CIFE Jurong Island Terminal',
    siteId: rawangSite.id,
    siteName: rawangSite.name,
    stops: [
      {
        siteId: rawangSite.id,
        siteName: rawangSite.name,
        customerName: rawangSite.customerName,
        volumeTons: 18,
      },
    ],
    collectionDate: '2026-12-19',
    deliveryDate: '2026-12-20',
    status: 'unassigned',
  };

  const analysis = analyzeOrderAssignments(
    day2Order,
    [beechamSite, rawangSite, bantingSite],
    drivers,
    trucks,
    trailers,
    tanks,
    [day1Assigned, day2Order, day3Assigned],
    [],
    [],
    defaultProducts,
    collectionPoints
  );

  const top = analysis.candidates[0];
  assert.equal(top.truck.id, 'trk_main');
  assert.equal(top.isChainedRoute, true);
  assert.equal(top.routeAnalysis.startLocationLabel, 'Tuas');
  assert.equal(top.routeAnalysis.endTargetLabel, 'Banting');
  assert.equal(top.routeAnalysis.routeFlow, 'smooth_chain');
  assert.equal(top.routeAnalysis.hasBacktrack, false);
});

test('HR yearly annual leave and MC summary includes base + extra allowances', () => {
  const leaves: DriverLeave[] = [
    {
      id: 'lv_al',
      ownerId: 'user_1',
      driverId: 'drv_valid',
      leaveType: 'annual_leave',
      startDate: '2026-06-10',
      endDate: '2026-06-12',
      notes: '3 days AL',
    },
    {
      id: 'lv_mc',
      ownerId: 'user_1',
      driverId: 'drv_valid',
      leaveType: 'mc',
      startDate: '2026-08-01',
      endDate: '2026-08-02',
      notes: '2 days MC',
    },
  ];
  const summary = calculateDriverYearlyLeaveSummary(drivers[0], leaves, 2026);
  assert.equal(summary.annualUsed, 3);
  assert.equal(summary.annualAllowed, 16);
  assert.equal(summary.annualRemaining, 13);
  assert.equal(summary.mcUsed, 2);
  assert.equal(summary.mcAllowed, 14);
  assert.equal(summary.mcRemaining, 12);
});

test('route optimizer preserves stop order, treats Senai and Pasir Gudang equally, and flags redundant U-turns', () => {
  const pasirGudangRoute = optimizeOrderRoute({
    homeDepot: 'Pasir Gudang',
    pickupLocation: 'CCM / PGW',
    stops: [
      { siteId: 's1', siteName: 'Changi Plant', area: 'Changi', volumeTons: 9 },
      { siteId: 's2', siteName: 'Woodlands Plant', area: 'Woodlands', volumeTons: 9 },
    ],
    volumeTons: 18,
    requiredLiters: 11765,
    tankCapacityLiters: 15000,
    isMainCouple: true,
    requiresTankMove: false,
  });

  const senaiRoute = optimizeOrderRoute({
    homeDepot: 'Senai',
    pickupLocation: 'CCM / PGW',
    stops: [
      { siteId: 's1', siteName: 'Changi Plant', area: 'Changi', volumeTons: 9 },
      { siteId: 's2', siteName: 'Woodlands Plant', area: 'Woodlands', volumeTons: 9 },
    ],
    volumeTons: 18,
    requiredLiters: 11765,
    tankCapacityLiters: 15000,
    isMainCouple: true,
    requiresTankMove: false,
  });

  assert.equal(pasirGudangRoute.optimizedAreasLabel, 'Changi → Woodlands');
  assert.equal(senaiRoute.optimizedAreasLabel, 'Changi → Woodlands');
  assert.equal(pasirGudangRoute.routeFlow, 'smooth');
  assert.equal(senaiRoute.routeFlow, 'smooth');
  assert.equal(pasirGudangRoute.hasBacktrack, false);
  assert.equal(senaiRoute.hasBacktrack, false);
  assert.equal(pasirGudangRoute.routeEfficiencyPoints, senaiRoute.routeEfficiencyPoints);

  const backtrackRoute = optimizeOrderRoute({
    homeDepot: 'Pasir Gudang',
    pickupLocation: 'CCM / PGW',
    stops: [
      { siteId: 's1', siteName: 'Kranji Plant', area: 'Kranji', volumeTons: 8 },
      { siteId: 's2', siteName: 'JB Plant', area: 'Johor Bahru', volumeTons: 8 },
      { siteId: 's3', siteName: 'Tuas Plant', area: 'Tuas', volumeTons: 8 },
    ],
    volumeTons: 24,
    isMainCouple: true,
  });
  assert.equal(backtrackRoute.routeFlow, 'backtrack');
  assert.equal(backtrackRoute.hasBacktrack, true);
  assert.ok(backtrackRoute.routeEfficiencyPoints < pasirGudangRoute.routeEfficiencyPoints);
  assert.equal(detectRouteBacktrack(['local_johor', 'singapore', 'singapore']), false);
  assert.equal(detectRouteBacktrack(['local_johor', 'singapore', 'local_johor']), true);
});

test('driver allowedProducts checklist & HR Leave/MC block drivers properly', () => {
  const openOrder: TransportOrder = {
    ...baseOrder,
    siteId: nonSicSite.id,
    siteName: nonSicSite.name,
    stops: [
      {
        siteId: nonSicSite.id,
        siteName: nonSicSite.name,
        customerName: nonSicSite.customerName,
        volumeTons: 15,
      },
    ],
    volumeTons: 15,
    cargoType: 'HCL',
  };
  const analysisHcl = analyzeOrderAssignments(
    openOrder,
    [chevronSite, nonSicSite],
    drivers,
    trucks,
    trailers,
    tanks,
    [openOrder],
    [],
    [],
    defaultProducts,
    collectionPoints
  );
  assert.ok(analysisHcl.candidates.some((c) => c.driver.id === 'drv_pending'));

  const leaves: DriverLeave[] = [
    {
      id: 'lv_1',
      ownerId: 'user_1',
      driverId: 'drv_valid',
      leaveType: 'mc',
      startDate: '2026-12-19',
      endDate: '2026-12-21',
      notes: 'Clinic MC',
    },
  ];
  const blocked = analyzeOrderAssignments(
    baseOrder,
    [chevronSite, beechamSite],
    drivers,
    trucks,
    trailers,
    tanks,
    [baseOrder],
    leaves,
    [],
    defaultProducts,
    collectionPoints
  );
  assert.equal(blocked.candidates.length, 0);
  const marcusDisq = blocked.disqualified.find(
    (d) => d.assetType === 'driver' && d.id === 'drv_valid'
  );
  assert.ok(marcusDisq?.reasons.some((r) => r.includes('On MC (Medical Leave)')));
});

test('evaluateTruckForOrder, evaluateTrailerForOrder, and main driver-truck couple ranking', () => {
  assert.equal(evaluateTruckForOrder(trucks[0], baseOrder, new Set()).eligible, true);
  assert.equal(evaluateTrailerForOrder(trailers[0], baseOrder, new Set()).eligible, true);

  const analysis = analyzeOrderAssignments(
    baseOrder,
    [chevronSite, nonSicSite],
    drivers,
    trucks,
    trailers,
    tanks,
    [baseOrder],
    [],
    [],
    defaultProducts,
    collectionPoints
  );

  // 1 eligible driver × 2 eligible trucks × 2 fixed trailer+tank pairs (no cross-trailer tank moves)
  assert.equal(analysis.candidates.length, 4);
  assert.ok(analysis.candidates.every((c) => c.requiresTankMove === false));
  assert.ok(
    analysis.candidates.every((c) => !c.warnings.some((w) => /move tank/i.test(w)))
  );
  const top = analysis.candidates[0];
  assert.equal(top.driver.id, 'drv_valid');
  assert.equal(top.truck.id, 'trk_main');
  assert.equal(top.trailer?.id, 'trl_01');
  assert.equal(top.tank?.id, 'tnk_cs_mounted');
  assert.equal(top.isDriverMainTruck, true);
  assert.equal(top.isMainCouple, true);
  assert.equal(top.isFullFixedCouple, true);
  assert.equal(top.fixedCoupleTier, 3);
  assert.equal(top.requiresTankMove, false);
  assert.equal(top.routeAnalysis.hasBacktrack, false);
});

test('driver primary phone falls back to personal when work phone is missing and age calculates accurately', () => {
  assert.deepEqual(
    getDriverPrimaryPhone({ workPhone: '018-98 999 47', personalPhone: '018-3665035', phone: '' }),
    { number: '018-98 999 47', source: 'Work' }
  );
  assert.deepEqual(
    getDriverPrimaryPhone({ workPhone: '', personalPhone: '018-3665035', phone: '' }),
    { number: '018-3665035', source: 'Personal' }
  );
  assert.deepEqual(
    getDriverPrimaryPhone({ workPhone: '-', personalPhone: '016-8114029', phone: '' }),
    { number: '016-8114029', source: 'Personal' }
  );
  assert.equal(calculateAgeFromDob('1974-06-23', '2026-12-20'), 52);
  assert.equal(calculateAgeFromDob('1994-12-25', '2026-12-20'), 31);
});

test('NON ACTIVE status, expired CDL, and expired passport on SG runs block driver assignment', () => {
  const inactiveDriver: DriverRecordView = {
    ...drivers[0],
    employmentStatus: 'NON ACTIVE',
    cdlExpiry: '2026-12-10',
    passportExpiry: '2026-12-15',
  };
  const sgOrder: TransportOrder = {
    ...baseOrder,
    siteId: jurongIslandSite.id,
    siteName: jurongIslandSite.name,
    stops: [
      {
        siteId: jurongIslandSite.id,
        siteName: jurongIslandSite.name,
        customerName: jurongIslandSite.customerName,
        volumeTons: 18,
      },
    ],
  };

  const res = evaluateDriverForOrder(
    inactiveDriver,
    sgOrder,
    [jurongIslandSite],
    new Set(),
    [],
    collectionPoints
  );
  assert.equal(res.eligible, false);
  assert.ok(res.reasons.some((r) => r.includes('NON ACTIVE')));
  assert.ok(res.reasons.some((r) => r.includes('CDL expired 2026-12-10')));
  assert.ok(res.reasons.some((r) => r.includes('Passport expired 2026-12-15')));
});

test('Order collectionDate spans multi-day leave, maintenance, and asset overlap checks and falls back for legacy orders', () => {
  assert.equal(getOrderCollectionDate(baseOrder), '2026-12-20');

  const multiDayOrder: TransportOrder = {
    ...baseOrder,
    id: 'ord_multi',
    lteNumber: 'LTE-2690',
    soNumber: 'SO-90012',
    collectionDate: '2026-12-19',
    deliveryDate: '2026-12-20',
    siteId: nonSicSite.id,
    siteName: nonSicSite.name,
    stops: [
      {
        siteId: nonSicSite.id,
        siteName: nonSicSite.name,
        customerName: nonSicSite.customerName,
        volumeTons: 18,
      },
    ],
  };
  assert.equal(getOrderCollectionDate(multiDayOrder), '2026-12-19');

  // Driver on leave only on collectionDate (19th) must still be blocked
  const leaveOnCollectionOnly: DriverLeave[] = [
    {
      id: 'lv_col',
      ownerId: 'user_1',
      driverId: 'drv_valid',
      leaveType: 'annual_leave',
      startDate: '2026-12-19',
      endDate: '2026-12-19',
      notes: 'Off on collection day',
    },
  ];
  const leaveBlocked = evaluateDriverForOrder(
    drivers[0],
    multiDayOrder,
    [nonSicSite],
    new Set(),
    leaveOnCollectionOnly,
    collectionPoints
  );
  assert.equal(leaveBlocked.eligible, false);
  assert.ok(leaveBlocked.reasons.some((r) => r.includes('Annual Leave')));

  // Truck scheduled for maintenance on collectionDate (19th) must be blocked
  const maintOnCollectionOnly: MaintenancePlan[] = [
    {
      id: 'mnt_col',
      ownerId: 'user_1',
      truckId: 'trk_main',
      startDate: '2026-12-19',
      endDate: '2026-12-19',
      reason: 'Brake Calibration',
      status: 'scheduled',
      notes: '',
    },
  ];
  const maintBlocked = evaluateTruckForOrder(
    trucks[0],
    multiDayOrder,
    new Set(),
    maintOnCollectionOnly
  );
  assert.equal(maintBlocked.eligible, false);
  assert.ok(maintBlocked.reasons.some((r) => r.includes('Brake Calibration')));

  // Another assigned order overlapping 2026-12-19..2026-12-20 must mark drv_valid & trk_main busy for multiDayOrder (19..20)
  const busyOn19th: TransportOrder = {
    ...multiDayOrder,
    id: 'ord_busy_19',
    lteNumber: 'LTE-2689',
    collectionDate: '2026-12-19',
    deliveryDate: '2026-12-20',
    status: 'assigned',
    assignedDriverId: 'drv_valid',
    assignedTruckId: 'trk_main',
    assignedTrailerId: 'trl_01',
    assignedTankId: 'tnk_cs_mounted',
  };
  const overlapAnalysis = analyzeOrderAssignments(
    multiDayOrder,
    [nonSicSite],
    drivers,
    trucks,
    trailers,
    tanks,
    [busyOn19th, multiDayOrder],
    [],
    [],
    defaultProducts,
    collectionPoints
  );
  const disqDriver = overlapAnalysis.disqualified.find(
    (d) => d.assetType === 'driver' && d.id === 'drv_valid'
  );
  assert.ok(
    disqDriver?.reasons.some(
      (r) => r.includes('LTE-2689') && /already assigned|already scheduled/i.test(r)
    )
  );
});

test('CSL and KOH tanks are interchangeable while keeping CSL/KOH separate and using order SG', () => {
  const cslTank: Tank = {
    id: 'tnk_csl_20k',
    ownerId: 'user_1',
    tankCode: 'TNK-CSL-20K',
    product: 'CSL',
    capacityLiters: 20000,
    cleanStatus: 'clean',
    inspectionExpiry: '2027-09-01',
    currentTrailerId: 'trl_01',
  };
  const kohTank: Tank = {
    id: 'tnk_koh_15k',
    ownerId: 'user_1',
    tankCode: 'TNK-KOH-15K',
    product: 'KOH',
    capacityLiters: 15000,
    cleanStatus: 'clean',
    inspectionExpiry: '2027-09-01',
    currentTrailerId: 'trl_02',
  };

  const kohOrder: TransportOrder = {
    ...baseOrder,
    id: 'ord_koh_swap',
    lteNumber: 'LTE-2695',
    siteId: nonSicSite.id,
    siteName: nonSicSite.name,
    stops: [
      {
        siteId: nonSicSite.id,
        siteName: nonSicSite.name,
        customerName: '',
        volumeTons: 18,
      },
    ],
    volumeTons: 18,
    cargoType: 'KOH',
  };
  // 18T KOH @ SG 1.52 = 11,842 L -> eligible on both 20k CSL tank and 15k KOH tank
  assert.equal(
    evaluateTankForOrder(cslTank, kohOrder, new Set(), undefined, undefined, defaultProducts).eligible,
    true
  );
  assert.equal(
    evaluateTankForOrder(kohTank, kohOrder, new Set(), undefined, undefined, defaultProducts).eligible,
    true
  );

  // Acid tanks remain strictly incompatible with KOH
  const hclTank: Tank = {
    ...cslTank,
    id: 'tnk_hcl_only',
    tankCode: 'TNK-HCL-20K',
    product: 'HCL',
  };
  assert.equal(
    evaluateTankForOrder(hclTank, kohOrder, new Set(), undefined, undefined, defaultProducts).eligible,
    false
  );
});

test('Custom user-defined products work end-to-end with SG fill checks and dispatch matching', () => {
  const customProduct: ProductConfig = {
    id: 'PAC_10',
    ownerId: 'user_1',
    code: 'PAC-10',
    name: 'Polyaluminium Chloride (10%)',
    formula: 'PAC',
    specificGravity: 1.25,
    hazardClass: 'Class 8 · Mild Corrosive',
    handlingNotes: 'Custom flocculant grade.',
    colorTheme: 'purple',
  };
  const customCatalog = [...defaultProducts, customProduct];
  const customDriver: DriverRecordView = {
    ...drivers[0],
    allowedProducts: ['CSL', 'PAC-10'],
  };
  const customTank: Tank = {
    id: 'tnk_pac_18k',
    ownerId: 'user_1',
    tankCode: 'TNK-PAC-18K',
    product: 'PAC-10',
    capacityLiters: 18000,
    cleanStatus: 'clean',
    inspectionExpiry: '2027-09-01',
    currentTrailerId: 'trl_01',
  };
  const customOrder: TransportOrder = {
    ...baseOrder,
    id: 'ord_pac_custom',
    lteNumber: 'LTE-2699',
    siteId: nonSicSite.id,
    siteName: nonSicSite.name,
    stops: [
      {
        siteId: nonSicSite.id,
        siteName: nonSicSite.name,
        customerName: '',
        volumeTons: 20,
      },
    ],
    volumeTons: 20,
    cargoType: 'PAC-10',
  };

  // 20T @ SG 1.25 = 16,000 L <= 18,000 L -> fits!
  const analysis = analyzeOrderAssignments(
    customOrder,
    [nonSicSite],
    [customDriver],
    trucks,
    trailers,
    [customTank],
    [customOrder],
    [],
    [],
    customCatalog,
    collectionPoints
  );
  assert.equal(analysis.requiredLiters, 16000);
  assert.ok(analysis.candidates.length >= 1);
});

test('hydrateDriverRecords joins separate SIC and License/GDL/Medical/Passes tables by driverId', () => {
  const coreDriver: Driver = {
    id: 'drv_fk',
    ownerId: 'user_1',
    staffNo: '',
    name: 'Normalized Driver',
    dateJoined: '',
    dateResigned: '',
    employmentStatus: 'ACTIVE',
    newNric: '900101-01-9999',
    dateOfBirth: '',
    bloodGroup: '',
    nationality: 'Malaysian',
    passportNo: '',
    passportExpiry: '',
    email: '',
    workPhone: '',
    personalPhone: '012-3456789',
    emergencyPhone: '',
    phone: '012-3456789',
    homeDepot: 'Pasir Gudang',
    mainTruckId: '',
    allowedProducts: ['CSL'],
    annualLeaveEntitlement: 14,
    extraAnnualLeave: 0,
    mcEntitlement: 14,
    extraMcLeave: 0,
    hazmatCertified: true,
    availability: 'available',
    experienceYears: 0,
  };
  const sicRecord: DriverSicRecord = {
    id: 'drv_fk',
    ownerId: 'user_1',
    driverId: 'drv_fk',
    trainings: { CHEVRON: '2028-05-01' },
  };
  const licenseRecord: DriverLicenseRecord = {
    id: 'drv_fk',
    ownerId: 'user_1',
    driverId: 'drv_fk',
    cdlNo: 'CDL-999',
    cdlClass: 'E',
    cdlExpiry: '2028-06-01',
    gdlNo: 'GDL-888',
    gdlExpiry: '2028-07-01',
    medicalCheckupExpiry: '2028-08-01',
    driverPasses: { HAZMAT: '2028-09-01' },
    jurongIslandPass: {
      passNo: 'SP001',
      sponsoredBy: 'Evonik',
      issuedOn: '2024-01-01',
      expiryDate: '2028-10-01',
    },
  };

  const joined = hydrateDriverRecords([coreDriver], [sicRecord], [licenseRecord]);
  assert.equal(joined.length, 1);
  assert.equal(joined[0].customerTrainings.CHEVRON, '2028-05-01');
  assert.equal(joined[0].cdlNo, 'CDL-999');
  assert.equal(joined[0].gdlExpiry, '2028-07-01');
  assert.equal(joined[0].medicalCheckupExpiry, '2028-08-01');
  assert.equal(joined[0].driverPasses.HAZMAT, '2028-09-01');
  assert.equal(joined[0].jurongIslandPass.passNo, 'SP001');

  const unlinked = hydrateDriverRecords([coreDriver], [], []);
  assert.deepEqual(unlinked[0].customerTrainings, {});
  assert.deepEqual(unlinked[0].driverPasses, {});
  assert.equal(unlinked[0].cdlNo, '');
  assert.equal(unlinked[0].jurongIslandPass.passNo, '');
});

test('fixed driver+truck+trailer couple ALWAYS ranks above non-fixed couple', () => {
  const analysis = analyzeOrderAssignments(
    baseOrder,
    [chevronSite, nonSicSite],
    drivers,
    trucks,
    trailers,
    tanks,
    [baseOrder],
    [],
    [],
    defaultProducts,
    collectionPoints
  );

  assert.equal(analysis.hasFullFixedCoupleCandidate, true);
  const top = analysis.candidates[0];
  assert.equal(top.isFullFixedCouple, true);
  assert.equal(top.fixedCoupleTier, 3);
  assert.equal(top.driver.id, 'drv_valid');
  assert.equal(top.truck.id, 'trk_main');
  assert.equal(top.trailer?.id, 'trl_01');
  assert.equal(top.tank?.id, 'tnk_cs_mounted');

  for (const cand of analysis.candidates.slice(1)) {
    assert.ok(cand.fixedCoupleTier <= top.fixedCoupleTier);
  }
});

test('same-day assigned and unassigned orders are tracked and enrich disqualified reasons with LTE No.', () => {
  const existingAssigned: TransportOrder = {
    ...baseOrder,
    id: 'ord_existing_same_day',
    lteNumber: 'LTE-9001',
    status: 'assigned',
    assignedDriverId: 'drv_valid',
    assignedTruckId: 'trk_main',
    assignedTrailerId: 'trl_01',
    assignedTankId: 'tnk_cs_mounted',
  };
  const competingUnassigned: TransportOrder = {
    ...baseOrder,
    id: 'ord_competing_ji',
    lteNumber: 'LTE-9002',
    siteId: jurongIslandSite.id,
    siteName: jurongIslandSite.name,
    stops: [
      {
        siteId: jurongIslandSite.id,
        siteName: jurongIslandSite.name,
        customerName: jurongIslandSite.customerName,
        volumeTons: 18,
      },
    ],
    status: 'unassigned',
  };
  const targetOrder: TransportOrder = {
    ...baseOrder,
    id: 'ord_target',
    lteNumber: 'LTE-9003',
    status: 'unassigned',
  };

  const analysis = analyzeOrderAssignments(
    targetOrder,
    [chevronSite, nonSicSite, jurongIslandSite],
    drivers,
    trucks,
    trailers,
    tanks,
    [existingAssigned, competingUnassigned, targetOrder],
    [],
    [],
    defaultProducts,
    collectionPoints
  );

  assert.equal(analysis.sameDayAssignedOrders.length, 1);
  assert.equal(analysis.sameDayAssignedOrders[0].lteNumber, 'LTE-9001');
  assert.equal(analysis.sameDayUnassignedOrders.length, 1);
  assert.equal(analysis.sameDayUnassignedOrders[0].lteNumber, 'LTE-9002');
  assert.equal(analysis.driverConflicts['drv_valid']?.[0]?.lteNumber, 'LTE-9001');
  assert.equal(analysis.truckConflicts['trk_main']?.[0]?.lteNumber, 'LTE-9001');
  assert.equal(analysis.trailerConflicts['trl_01']?.[0]?.lteNumber, 'LTE-9001');
  assert.equal(analysis.tankConflicts['tnk_cs_mounted']?.[0]?.lteNumber, 'LTE-9001');

  const drvDisq = analysis.disqualified.find(
    (d) => d.assetType === 'driver' && d.id === 'drv_valid'
  );
  assert.ok(drvDisq?.reasons.some((r) => r.includes('LTE-9001')));
});

test('evaluateManualAssignment approves valid fixed couple, warns on changed couple, and blocks conflicts', () => {
  const baseAnalysis = analyzeOrderAssignments(
    baseOrder,
    [chevronSite, nonSicSite],
    drivers,
    trucks,
    trailers,
    tanks,
    [baseOrder],
    [],
    [],
    defaultProducts,
    collectionPoints
  );

  const validEval = evaluateManualAssignment({
    order: baseOrder,
    analysis: baseAnalysis,
    driver: drivers[0],
    truck: trucks[0],
    trailer: trailers[0],
    tank: tanks[0],
    sites: [chevronSite, nonSicSite],
    drivers,
    trucks,
    trailers,
    tanks,
    allOrders: [baseOrder],
    driverLeaves: [],
    maintenancePlans: [],
    products: defaultProducts,
    collectionPoints,
  });
  assert.equal(validEval.eligible, true);
  assert.equal(validEval.isFullFixedCouple, true);
  assert.equal(validEval.blockers.length, 0);

  const wrongCoupleEval = evaluateManualAssignment({
    order: baseOrder,
    analysis: baseAnalysis,
    driver: drivers[0],
    truck: trucks[1],
    trailer: trailers[0],
    tank: tanks[0],
    sites: [chevronSite, nonSicSite],
    drivers,
    trucks,
    trailers,
    tanks,
    allOrders: [baseOrder],
    driverLeaves: [],
    maintenancePlans: [],
    products: defaultProducts,
    collectionPoints,
  });
  assert.equal(wrongCoupleEval.isFullFixedCouple, false);
  assert.ok(wrongCoupleEval.warnings.length > 0);

  const wrongTankTrailerEval = evaluateManualAssignment({
    order: baseOrder,
    analysis: baseAnalysis,
    driver: drivers[0],
    truck: trucks[0],
    trailer: trailers[1],
    tank: tanks[0], // fixed to trailers[0], not trailers[1]
    sites: [chevronSite, nonSicSite],
    drivers,
    trucks,
    trailers,
    tanks,
    allOrders: [baseOrder],
    driverLeaves: [],
    maintenancePlans: [],
    products: defaultProducts,
    collectionPoints,
  });
  assert.equal(wrongTankTrailerEval.eligible, false);
  assert.ok(wrongTankTrailerEval.blockers.some((b) => /fixed to/i.test(b)));

  const conflictOrder: TransportOrder = {
    ...baseOrder,
    id: 'ord_conflict_manual',
    lteNumber: 'LTE-7777',
    status: 'assigned',
    assignedDriverId: drivers[0].id,
    assignedTruckId: trucks[0].id,
    assignedTrailerId: trailers[0].id,
    assignedTankId: tanks[0].id,
  };
  const targetOrder: TransportOrder = {
    ...baseOrder,
    id: 'ord_new_manual',
    lteNumber: 'LTE-7778',
  };
  const conflictAnalysis = analyzeOrderAssignments(
    targetOrder,
    [chevronSite, nonSicSite],
    drivers,
    trucks,
    trailers,
    tanks,
    [conflictOrder, targetOrder],
    [],
    [],
    defaultProducts,
    collectionPoints
  );
  const busyEval = evaluateManualAssignment({
    order: targetOrder,
    analysis: conflictAnalysis,
    driver: drivers[0],
    truck: trucks[0],
    trailer: trailers[0],
    tank: tanks[0],
    sites: [chevronSite, nonSicSite],
    drivers,
    trucks,
    trailers,
    tanks,
    allOrders: [conflictOrder, targetOrder],
    driverLeaves: [],
    maintenancePlans: [],
    products: defaultProducts,
    collectionPoints,
  });
  assert.equal(busyEval.eligible, false);
  assert.ok(busyEval.blockers.some((b) => b.includes('LTE-7777')));
});

test('Custom expiry warning thresholds flag passport(200d), medical(21d), HAZMAT(90d), NIOSH(60d), AMEX(45d), and others(30d)', () => {
  assert.equal(EXPIRY_WARNING_DAYS.passport, 200);
  assert.equal(EXPIRY_WARNING_DAYS.medical, 21);
  assert.equal(getPassExpiryWarningDays('HAZMAT'), 90);
  assert.equal(getPassExpiryWarningDays('NIOSH'), 60);
  assert.equal(getPassExpiryWarningDays('AMEX'), 45);
  assert.equal(getPassExpiryWarningDays('CCM_ENTRY'), 30);

  // Reference date: 2026-12-01
  // Passport due in 180d (2027-05-30) -> WARNING
  // Medical due in 25d (2026-12-26) -> NOT WARNING (threshold 21d)
  // HAZMAT due in 80d (2027-02-19) -> WARNING (threshold 90d)
  // NIOSH due in 55d (2027-01-25) -> WARNING (threshold 60d)
  // AMEX due in 40d (2027-01-10) -> WARNING (threshold 45d)
  // CDL due in 28d (2026-12-29) -> WARNING (threshold 30d)
  // GDL due in 35d (2027-01-05) -> NOT WARNING (threshold 30d)
  // Customer SIC due in 20d (2026-12-21) -> WARNING (threshold 30d)
  const testDriver: DriverRecordView = {
    ...drivers[0],
    passportExpiry: '2027-05-30',
    medicalCheckupExpiry: '2026-12-26',
    cdlExpiry: '2026-12-29',
    gdlExpiry: '2027-01-05',
    driverPasses: {
      HAZMAT: '2027-02-19',
      NIOSH: '2027-01-25',
      AMEX: '2027-01-10',
      CCM_ENTRY: '2027-01-15',
    },
    customerTrainings: {
      CHEVRON: '2026-12-21',
    },
    jurongIslandPass: {
      passNo: 'JI-99',
      sponsoredBy: 'Evonik',
      issuedOn: '2025-01-01',
      expiryDate: '2027-01-20',
    },
  };

  const notices = getDriverExpiryNotices(testDriver, '2026-12-01');
  const keys = notices.map((n) => n.itemKey);
  assert.ok(keys.includes('passport'), 'passport at 180d must warn (200d threshold)');
  assert.ok(!keys.includes('medical'), 'medical at 25d must NOT warn (21d threshold)');
  assert.ok(keys.includes('pass_HAZMAT'), 'HAZMAT at 80d must warn (90d threshold)');
  assert.ok(keys.includes('pass_NIOSH'), 'NIOSH at 55d must warn (60d threshold)');
  assert.ok(keys.includes('pass_AMEX'), 'AMEX at 40d must warn (45d threshold)');
  assert.ok(!keys.includes('pass_CCM_ENTRY'), 'CCM_ENTRY at 45d must NOT warn (30d threshold)');
  assert.ok(keys.includes('cdl'), 'CDL at 28d must warn (30d threshold)');
  assert.ok(!keys.includes('gdl'), 'GDL at 35d must NOT warn (30d threshold)');
  assert.ok(keys.includes('sic_CHEVRON'), 'SIC at 20d must warn (30d threshold)');
  assert.ok(!keys.includes('jurong_island'), 'JI pass at 50d must NOT warn (30d threshold)');

  const alerts = countDriverComplianceAlerts(testDriver, '2026-12-01');
  assert.equal(alerts.expiredCount, 0);
  assert.equal(alerts.expiringSoonCount, 6);

  // Medical due in 20d MUST warn
  const medicalDueSoon = { ...testDriver, medicalCheckupExpiry: '2026-12-21' };
  assert.ok(
    getDriverExpiryNotices(medicalDueSoon, '2026-12-01').some((n) => n.itemKey === 'medical')
  );
});

test('Vehicle expiry reminders trigger at 60 days for all 5 fields on truck and trailer', () => {
  const sampleRecord = {
    id: 'vex_test',
    ownerId: 'user_1',
    unitCode: 'SPC 99',
    truckPlate: 'JQA 5838',
    trailerPlate: 'T/JA 1178',
    truckDates: {
      msiaRoadTax: '2027-02-17', // 60 days from 2026-12-19 -> warning
      sporeRoadTax: '2026-12-18', // -1 day -> expired
      puspakom: '2027-02-18', // 61 days -> OK (not flagged)
      insurance: '2027-02-16', // 59 days -> warning
      lpkp: '2029-09-02', // OK
    },
    trailerDates: {
      msiaRoadTax: '2027-01-31', // 43 days -> warning
      sporeRoadTax: '2026-12-31', // 12 days -> warning
      puspakom: '2027-02-17', // 60 days -> warning
      insurance: '2027-02-19', // 62 days -> OK
      lpkp: '2027-02-17', // 60 days -> warning
    },
    notes: '',
  };

  const notices = getVehicleExpiryNotices(sampleRecord, '2026-12-19', 60);
  const expired = notices.filter((n) => n.severity === 'expired');
  const warnings = notices.filter((n) => n.severity === 'warning');

  assert.equal(expired.length, 1);
  assert.equal(expired[0].vehicleRole, 'truck');
  assert.equal(expired[0].fieldKey, 'sporeRoadTax');
  assert.equal(expired[0].daysLeft, -1);

  assert.equal(warnings.length, 6);
  assert.ok(!notices.some((n) => n.vehicleRole === 'truck' && n.fieldKey === 'puspakom'));
  assert.ok(!notices.some((n) => n.vehicleRole === 'trailer' && n.fieldKey === 'insurance'));

  // Standalone trailer record skips empty truck dates cleanly
  const trailerOnly = {
    ...sampleRecord,
    id: 'vex_trl_only',
    unitCode: '',
    truckPlate: '',
    trailerPlate: 'T/JA 2995',
  };
  const trlNotices = getVehicleExpiryNotices(trailerOnly, '2026-12-19', 60);
  assert.ok(trlNotices.every((n) => n.vehicleRole === 'trailer'));
  assert.equal(trlNotices.length, 4);

  const summary = countVehicleExpiryAlerts([sampleRecord, trailerOnly], '2026-12-19', 60);
  assert.equal(summary.expiredCount, 1);
  assert.equal(summary.expiringSoonCount, 10);
  assert.equal(summary.totalCount, 11);
  assert.equal(summary.affectedUnits, 2);

  assert.equal(formatCardExpiry('2029-04'), 'Apr-29');
  assert.equal(formatCardExpiry('2029-03'), 'Mar-29');
  assert.equal(formatCardExpiry(''), '—');
});

test('Initial diesel cards and vehicle expiry datasets match verified counts and valid IDs', () => {
  const cards = createInitialDieselCards('owner_1');
  assert.equal(cards.length, 42);
  assert.equal(cards.filter((c) => c.provider === 'PETRON').length, 21);
  assert.equal(cards.filter((c) => c.provider === 'SHELL').length, 21);
  assert.equal(new Set(cards.map((c) => c.id)).size, 42);
  const shellJxq = cards.find(
    (c) => c.provider === 'SHELL' && c.vehiclePlate === 'JXQ1938'
  );
  assert.equal(shellJxq?.expDate, '2029-03');
  assert.equal(shellJxq?.driverName, 'HILMI');

  const expiries = createInitialVehicleExpiryRecords('owner_1');
  assert.equal(expiries.length, 21);
  assert.equal(new Set(expiries.map((r) => r.id)).size, 21);
  assert.ok(expiries.every((r) => r.truckPlate.length > 0 || r.trailerPlate.length > 0));
  const alerts = countVehicleExpiryAlerts(expiries, '2026-12-19');
  assert.ok(alerts.expiringSoonCount > 0, '2026-12-31 & 2027-01-31 road tax must trigger 60-day reminders');
  assert.equal(cards[0].unitCode, 'SPC 01');
  assert.equal(cards.find((c) => c.vehiclePlate === 'JK2538J')?.unitCode ?? '', '');
});

test('getExpiryHighlightLevel marks yellow for due window and red for half due window or expired', () => {
  assert.equal(getExpiryHighlightLevel(null, 60), 'none');
  // 60-day window -> yellow 31..60, red <=30
  assert.equal(getExpiryHighlightLevel(61, 60), 'none');
  assert.equal(getExpiryHighlightLevel(60, 60), 'yellow');
  assert.equal(getExpiryHighlightLevel(31, 60), 'yellow');
  assert.equal(getExpiryHighlightLevel(30, 60), 'red');
  assert.equal(getExpiryHighlightLevel(0, 60), 'red');
  assert.equal(getExpiryHighlightLevel(-5, 60), 'red');

  // 200-day passport window -> yellow 101..200, red <=100
  assert.equal(getExpiryHighlightLevel(201, 200), 'none');
  assert.equal(getExpiryHighlightLevel(200, 200), 'yellow');
  assert.equal(getExpiryHighlightLevel(101, 200), 'yellow');
  assert.equal(getExpiryHighlightLevel(100, 200), 'red');

  // 21-day medical window -> half is 10.5 -> 11..21 yellow, <=10 red
  assert.equal(getExpiryHighlightLevel(22, 21), 'none');
  assert.equal(getExpiryHighlightLevel(21, 21), 'yellow');
  assert.equal(getExpiryHighlightLevel(11, 21), 'yellow');
  assert.equal(getExpiryHighlightLevel(10, 21), 'red');

  // Driver notice highlights split red/yellow cleanly
  const sampleDriver: DriverRecordView = {
    ...drivers[0],
    passportExpiry: '2027-05-30', // 180d -> <=200 and >100 -> yellow
    cdlExpiry: '2026-12-10', // 9d -> <=30 and <=15 -> red
    gdlExpiry: '2026-12-21', // 20d -> <=30 and >15 -> yellow
    medicalCheckupExpiry: '2026-12-09', // 8d -> <=21 and <=10.5 -> red
    driverPasses: {},
    customerTrainings: {},
    jurongIslandPass: { passNo: '', sponsoredBy: '', issuedOn: '', expiryDate: '' },
  };
  const driverNotices = getDriverExpiryNotices(sampleDriver, '2026-12-01');
  assert.equal(driverNotices.find((n) => n.itemKey === 'passport')?.highlight, 'yellow');
  assert.equal(driverNotices.find((n) => n.itemKey === 'gdl')?.highlight, 'yellow');
  assert.equal(driverNotices.find((n) => n.itemKey === 'cdl')?.highlight, 'red');
  assert.equal(driverNotices.find((n) => n.itemKey === 'medical')?.highlight, 'red');
  const driverSummary = countDriverComplianceAlerts(sampleDriver, '2026-12-01');
  assert.equal(driverSummary.redCount, 2);
  assert.equal(driverSummary.yellowCount, 2);

  // Vehicle notice highlights split red (<=30d) vs yellow (31..60d)
  const sampleVehRecord = {
    id: 'vex_hl',
    ownerId: 'user_1',
    unitCode: 'SPC 01',
    truckPlate: 'JQA 5838',
    trailerPlate: '',
    truckDates: {
      msiaRoadTax: '2027-02-01', // 44d from 2026-12-19 -> yellow
      sporeRoadTax: '2027-01-10', // 22d from 2026-12-19 -> red
      puspakom: '2026-12-10', // expired -> red
      insurance: '2027-02-17', // 60d -> yellow
      lpkp: '2028-01-01',
    },
    trailerDates: { ...EMPTY_VEHICLE_EXPIRY_DATES },
    notes: '',
  };
  const vehNotices = getVehicleExpiryNotices(sampleVehRecord, '2026-12-19', 60);
  assert.equal(vehNotices.find((n) => n.fieldKey === 'msiaRoadTax')?.highlight, 'yellow');
  assert.equal(vehNotices.find((n) => n.fieldKey === 'insurance')?.highlight, 'yellow');
  assert.equal(vehNotices.find((n) => n.fieldKey === 'sporeRoadTax')?.highlight, 'red');
  assert.equal(vehNotices.find((n) => n.fieldKey === 'puspakom')?.highlight, 'red');
  const vehSummary = countVehicleExpiryAlerts([sampleVehRecord], '2026-12-19', 60);
  assert.equal(vehSummary.redCount, 2);
  assert.equal(vehSummary.yellowCount, 2);
});

test('resolveDieselCardUnitCode and buildMergedVehicleExpiryRecords sync Trucks DB while preserving existing data', () => {
  const fleetTrucks: Truck[] = [
    {
      ...trucks[0],
      id: 'trk_jqa',
      unitCode: 'SPC 01',
      plateNumber: 'JQA5838',
      expiryDates: {
        ...EMPTY_VEHICLE_EXPIRY_DATES,
        puspakom: '2027-04-04', // Truck DB has update while other fields stay blank
      },
    },
    {
      ...trucks[1],
      id: 'trk_new_unit',
      unitCode: 'SPC 99',
      plateNumber: 'JZZ 9999',
      expiryDates: {
        ...EMPTY_VEHICLE_EXPIRY_DATES,
        msiaRoadTax: '2027-01-15',
      },
    },
  ];
  const fleetTrailers: Trailer[] = [
    {
      ...trailers[0],
      id: 'trl_jzz',
      trailerCode: 'T/JA 9999',
      mainTruckId: 'trk_new_unit',
    },
  ];
  const existingExpiries = createInitialVehicleExpiryRecords('user_1');

  // Unit code resolution priority: card own -> truck plate -> expiry record plate
  assert.equal(
    resolveDieselCardUnitCode({ unitCode: 'SPC-OWN', vehiclePlate: 'JQA5838' }, fleetTrucks, existingExpiries),
    'SPC-OWN'
  );
  assert.equal(
    resolveDieselCardUnitCode({ unitCode: '', vehiclePlate: 'JZZ-9999' }, fleetTrucks, existingExpiries),
    'SPC 99'
  );
  assert.equal(
    resolveDieselCardUnitCode({ unitCode: '', vehiclePlate: 'JTS1038' }, fleetTrucks, existingExpiries),
    'SPC 010'
  );

  const merged = buildMergedVehicleExpiryRecords(fleetTrucks, fleetTrailers, existingExpiries);
  // Existing 21 records retained + 1 unlinked truck (trk_new_unit) appended
  assert.equal(merged.length, existingExpiries.length + 1);

  const jqaRow = merged.find((r) => r.truckPlate === 'JQA 5838');
  assert.ok(jqaRow);
  // Existing non-empty dates from existingExpiries are preserved; truck's non-empty date enriches
  assert.equal(jqaRow.truckDates.msiaRoadTax, '2027-03-04');
  assert.equal(jqaRow.truckDates.puspakom, '2027-04-04');

  const newRow = merged.find((r) => r.truckId === 'trk_new_unit');
  assert.ok(newRow);
  assert.equal(newRow.id, 'trk_exp_trk_new_unit');
  assert.equal(newRow.unitCode, 'SPC 99');
  assert.equal(newRow.trailerPlate, 'T/JA 9999');
  assert.equal(newRow.truckDates.msiaRoadTax, '2027-01-15');
});

test('getResolvedTruckUnitCode enables unit-code sorting from trucks or expiry records and getMovementAssetType handles legacy docs', () => {
  const existingExpiries = createInitialVehicleExpiryRecords('user_1');
  const unsortedTrucks: Truck[] = [
    { ...trucks[0], id: 't_10', unitCode: '', plateNumber: 'JTS1038' },
    { ...trucks[0], id: 't_02', unitCode: '', plateNumber: 'JQH7838' },
    { ...trucks[0], id: 't_01', unitCode: 'SPC 01', plateNumber: 'JQA 5838' },
  ];

  const sortedByUnit = [...unsortedTrucks].sort((a, b) =>
    getResolvedTruckUnitCode(a, existingExpiries).localeCompare(
      getResolvedTruckUnitCode(b, existingExpiries),
      undefined,
      { numeric: true, sensitivity: 'base' }
    )
  );
  assert.deepEqual(
    sortedByUnit.map((t) => getResolvedTruckUnitCode(t, existingExpiries)),
    ['SPC 01', 'SPC 02', 'SPC 010']
  );

  assert.equal(getMovementAssetType({}), 'truck');
  assert.equal(getMovementAssetType({ assetType: 'truck' }), 'truck');
  assert.equal(getMovementAssetType({ assetType: 'trailer' }), 'trailer');
  assert.equal(getMovementAssetType({ assetType: 'tank' }), 'tank');
});

test('Repeated Rawang Hypo loads keep bound Hypo drivers ranked ahead of CSL drivers with equal scores (no fairness penalty)', () => {
  const hypoDrivers: DriverRecordView[] = [1, 2, 3, 4, 5].map((n) => ({
    ...drivers[0],
    id: `drv_hypo_${n}`,
    staffNo: `H-0${n}`,
    name: `Hypo Driver ${n}`,
    mainTruckId: `trk_hypo_${n}`,
    allowedProducts: ['Hypo'],
    driverPasses: {
      HAZMAT: '2029-01-01',
      CCM_ENTRY_PASS: '2029-01-01',
    },
    customerTrainings: {},
    jurongIslandPass: { passNo: '', sponsoredBy: '', issuedOn: '', expiryDate: '' },
  }));

  const cslDrivers: DriverRecordView[] = [1, 2].map((n) => ({
    ...drivers[0],
    id: `drv_csl_${n}`,
    staffNo: `C-0${n}`,
    name: `CSL Driver ${n}`,
    mainTruckId: `trk_csl_${n}`,
    allowedProducts: ['CSL', 'Hypo'],
    driverPasses: {
      HAZMAT: '2029-01-01',
      CCM_ENTRY_PASS: '2029-01-01',
    },
    customerTrainings: {},
    jurongIslandPass: { passNo: '', sponsoredBy: '', issuedOn: '', expiryDate: '' },
  }));

  const fleetDrivers = [...hypoDrivers, ...cslDrivers];

  const fleetTrucks: Truck[] = [
    ...[1, 2, 3, 4, 5].map((n) => ({
      ...trucks[0],
      id: `trk_hypo_${n}`,
      unitCode: `HYP 0${n}`,
      plateNumber: `JHY 100${n}`,
      mainProduct: 'Hypo',
      truckClass: 'prime_mover' as const,
    })),
    ...[1, 2].map((n) => ({
      ...trucks[0],
      id: `trk_csl_${n}`,
      unitCode: `CSL 0${n}`,
      plateNumber: `JCS 200${n}`,
      mainProduct: 'CSL',
      truckClass: 'prime_mover' as const,
    })),
  ];

  const fleetTrailers: Trailer[] = fleetTrucks.map((t, idx) => ({
    ...trailers[0],
    id: `trl_f_${idx + 1}`,
    trailerCode: `TRL-F0${idx + 1}`,
    mainTruckId: t.id,
  }));

  const fleetTanks: Tank[] = [
    ...[1, 2, 3, 4, 5].map((n, idx) => ({
      ...tanks[0],
      id: `tnk_hypo_${n}`,
      tankCode: `TNK-HYP-0${n}`,
      product: 'Hypo',
      capacityLiters: 18000,
      inspectionExpiry: '2028-12-31',
      currentTrailerId: fleetTrailers[idx].id,
    })),
    ...[1, 2].map((n, idx) => ({
      ...tanks[0],
      id: `tnk_csl_${n}`,
      tankCode: `TNK-CSL-0${n}`,
      product: 'Hypo',
      capacityLiters: 18000,
      inspectionExpiry: '2028-12-31',
      currentTrailerId: fleetTrailers[5 + idx].id,
    })),
  ];

  const plannedOrders: TransportOrder[] = [1, 2, 3, 4].map((dayOffset) => ({
    ...baseOrder,
    id: `ord_rwg_${dayOffset}`,
    lteNumber: `LTE-RWG-${dayOffset}`,
    pickupLocation: 'Pasir Gudang Terminal',
    siteId: rawangSite.id,
    siteName: rawangSite.name,
    stops: [
      {
        siteId: rawangSite.id,
        siteName: rawangSite.name,
        volumeTons: 18,
      },
    ],
    cargoType: 'Hypo',
    volumeTons: 18,
    collectionDate: `2027-01-1${dayOffset}`,
    deliveryDate: `2027-01-1${dayOffset}`,
    status: 'unassigned',
    assignedDriverId: '',
    assignedTruckId: '',
    assignedTrailerId: '',
    assignedTankId: '',
  }));

  const virtualOrders: TransportOrder[] = plannedOrders.map((o) => ({ ...o }));

  for (const order of plannedOrders) {
    const analysis = analyzeOrderAssignments(
      order,
      [rawangSite],
      fleetDrivers,
      fleetTrucks,
      fleetTrailers,
      fleetTanks,
      virtualOrders,
      [],
      [],
      defaultProducts,
      collectionPoints
    );
    const best = analysis.candidates[0];
    assert.ok(best, `Expected candidate for ${order.lteNumber}`);
    assert.equal(best.isBoundProductMatch, true, 'Bound Hypo couple must outrank CSL alternate');
    assert.ok(best.driver.id.startsWith('drv_hypo_'));

    const boundCands = analysis.candidates.filter(
      (c) => c.isFullFixedCouple && c.driver.id.startsWith('drv_hypo_')
    );
    assert.equal(boundCands.length, 5);
    const distinctBoundScores = new Set(boundCands.map((c) => c.score));
    assert.equal(
      distinctBoundScores.size,
      1,
      `Expected all bound Hypo drivers to share the same score without fairness penalty; got ${Array.from(distinctBoundScores).join(', ')}`
    );
    for (const c of boundCands) {
      assert.ok(
        !c.reasons.some((r) => /fairness|workload/i.test(r)),
        `Unexpected fairness/workload reason: ${c.reasons.join('; ')}`
      );
      assert.ok(
        !getConciseCandidateNotices(c).some((n) => /fairness|workload/i.test(n)),
        `Unexpected fairness/workload notice: ${getConciseCandidateNotices(c).join('; ')}`
      );
    }

    const idx = virtualOrders.findIndex((o) => o.id === order.id);
    virtualOrders[idx] = {
      ...virtualOrders[idx],
      status: 'assigned',
      assignedDriverId: best.driver.id,
      assignedTruckId: best.truck.id,
      assignedTrailerId: best.trailer?.id ?? '',
      assignedTankId: best.tank?.id ?? '',
    };
  }
});

test('Location-wise fleet movements penalize distant workshop conflicts, warn failed inspections, and recognize pre-positioning', () => {
  const cleanDrivers: DriverRecordView[] = [
    {
      ...drivers[0],
      id: 'drv_mv_1',
      name: 'Driver A (Klang Workshop)',
      mainTruckId: 'trk_mv_1',
      allowedProducts: ['HCL'],
      driverPasses: { HAZMAT: '2029-01-01' },
      customerTrainings: {},
    },
    {
      ...drivers[0],
      id: 'drv_mv_2',
      name: 'Driver B (Clear Near Rawang)',
      mainTruckId: 'trk_mv_2',
      allowedProducts: ['HCL'],
      driverPasses: { HAZMAT: '2029-01-01' },
      customerTrainings: {},
    },
  ];
  const mvTrucks: Truck[] = [
    { ...trucks[0], id: 'trk_mv_1', plateNumber: 'JMV 1111', mainProduct: 'HCL', homeDepot: 'Pasir Gudang' },
    { ...trucks[0], id: 'trk_mv_2', plateNumber: 'JMV 2222', mainProduct: 'HCL', homeDepot: 'Pasir Gudang' },
  ];
  const mvTrailers: Trailer[] = [
    { ...trailers[0], id: 'trl_mv_1', trailerCode: 'TRL-MV-1', mainTruckId: 'trk_mv_1' },
    { ...trailers[0], id: 'trl_mv_2', trailerCode: 'TRL-MV-2', mainTruckId: 'trk_mv_2' },
  ];
  const mvTanks: Tank[] = [
    {
      ...tanks[0],
      id: 'tnk_mv_1',
      tankCode: 'TNK-MV-1',
      product: 'HCL',
      capacityLiters: 19000,
      inspectionExpiry: '2028-12-31',
      currentTrailerId: 'trl_mv_1',
    },
    {
      ...tanks[0],
      id: 'tnk_mv_2',
      tankCode: 'TNK-MV-2',
      product: 'HCL',
      capacityLiters: 19000,
      inspectionExpiry: '2028-12-31',
      currentTrailerId: 'trl_mv_2',
    },
  ];

  const sampleWorkshops: Workshop[] = [
    {
      id: 'wrk_klang',
      ownerId: 'user_1',
      name: 'Klang Heavy Inspection & Workshop',
      address: 'Port Klang Industrial Area',
      location: 'Klang',
    },
    {
      id: 'wrk_rawang',
      ownerId: 'user_1',
      name: 'Rawang Fleet Yard',
      address: 'Rawang Integrated Park',
      location: 'Rawang',
    },
  ];

  const sampleMovements: TruckMovement[] = [
    // Truck 1 has a planned Klang PUSPAKOM right on order date + unresolved prior failure
    {
      id: 'mv_fail_1',
      ownerId: 'user_1',
      assetType: 'truck',
      truckId: 'trk_mv_1',
      date: '2027-02-09',
      time: '15:00',
      movementType: 'PUSPAKOM',
      location: 'PUSPAKOM Pasir Gudang',
      outcome: 'failed',
      linkedOrderRef: '',
      notes: 'Smoke test failed',
    },
    {
      id: 'mv_plan_1',
      ownerId: 'user_1',
      assetType: 'truck',
      truckId: 'trk_mv_1',
      workshopId: 'wrk_klang',
      date: '2027-02-10',
      time: '11:00',
      movementType: 'Workshop',
      location: 'Klang Heavy Inspection & Workshop (Klang)',
      outcome: 'planned',
      linkedOrderRef: '',
      notes: 'Full day brake & smoke repair in Klang',
    },
    // Truck 2 completed servicing in Rawang the day before (aligned near Banting pickup)
    {
      id: 'mv_pos_2',
      ownerId: 'user_1',
      assetType: 'truck',
      truckId: 'trk_mv_2',
      workshopId: 'wrk_rawang',
      date: '2027-02-09',
      time: '17:00',
      movementType: 'Workshop',
      location: 'Rawang Fleet Yard (Rawang)',
      outcome: 'completed',
      linkedOrderRef: '',
      notes: 'Completed check in Rawang',
    },
  ];

  const order: TransportOrder = {
    ...baseOrder,
    id: 'ord_mv_test',
    lteNumber: 'LTE-MV-01',
    pickupLocation: 'Banting Chemical Plant',
    siteId: rawangSite.id,
    siteName: rawangSite.name,
    stops: [{ siteId: rawangSite.id, siteName: rawangSite.name, volumeTons: 18 }],
    cargoType: 'HCL',
    volumeTons: 18,
    collectionDate: '2027-02-10',
    deliveryDate: '2027-02-10',
    status: 'unassigned',
    assignedDriverId: '',
    assignedTruckId: '',
    assignedTrailerId: '',
    assignedTankId: '',
  };

  const analysis = analyzeOrderAssignments(
    order,
    [rawangSite],
    cleanDrivers,
    mvTrucks,
    mvTrailers,
    mvTanks,
    [order],
    [],
    [],
    defaultProducts,
    collectionPoints,
    sampleMovements,
    sampleWorkshops
  );

  assert.equal(analysis.candidates[0]?.truck.id, 'trk_mv_2');
  assert.equal(analysis.candidates[0]?.routeAnalysis.startLocationLabel, 'Rawang');
  const trk1Cand = analysis.candidates.find((c) => c.truck.id === 'trk_mv_1');
  assert.ok(trk1Cand);
  assert.ok(
    trk1Cand.movementWarnings.some((w) => w.includes('Klang')),
    'Should warn about distant planned Klang workshop'
  );
  assert.ok(
    trk1Cand.movementWarnings.some((w) => w.toLowerCase().includes('failed')),
    'Should warn about unresolved failed PUSPAKOM'
  );
});

test('20-driver master dataset and full fleet seed link cleanly with zero orphan foreign keys', () => {
  const { drivers: drv20, driverSicRecords: sic20, driverLicenseRecords: lic20 } =
    createInitialDriverDataset('user_1');

  assert.equal(drv20.length, 20);
  assert.equal(sic20.length, 20);
  assert.equal(lic20.length, 20);
  assert.equal(new Set(drv20.map((d) => d.id)).size, 20);
  assert.equal(new Set(drv20.map((d) => d.staffNo)).size, 20);

  const hydrated = hydrateDriverRecords(drv20, sic20, lic20);
  const zulkifli = hydrated.find((d) => d.staffNo === 'D06-10');
  assert.equal(zulkifli?.name, 'Zulkifli Bin Mohamed');
  assert.equal(zulkifli?.cdlExpiry, '2027-06-23');
  assert.equal(zulkifli?.jurongIslandPass.passNo, 'SP15012100868');
  assert.equal(zulkifli?.customerTrainings.SERAYA, '2028-06-24');

  const sahrizal = hydrated.find((d) => d.staffNo === 'D05-13');
  assert.equal(sahrizal?.customerTrainings.EXXON, '2015-01-17');
  assert.equal(sahrizal?.customerTrainings.PCS_RHS, undefined);

  const zulkiflee = hydrated.find((d) => d.staffNo === 'D10-19');
  assert.equal(zulkiflee?.customerTrainings.MICRON, undefined);

  const syahnizam = hydrated.find((d) => d.staffNo === 'D28-26');
  assert.equal(syahnizam?.name, 'Mohamad Syahnizam Bin Mohamad');
  assert.equal(syahnizam?.email, 'syahnizam23@icloud.com');
  assert.equal(syahnizam?.customerTrainings.BEWGI, '2027-12-31');

  for (const row of hydrated) {
    assert.ok(row.cdlNo && row.cdlExpiry, `${row.staffNo} must include CDL no and expiry`);
    assert.ok(row.gdlNo && row.gdlExpiry, `${row.staffNo} must include GDL no and expiry`);
    assert.ok(row.medicalCheckupExpiry, `${row.staffNo} must include medical check-up expiry`);
    assert.equal(
      'MULTI_JOURNEY' in row.driverPasses,
      false,
      `${row.staffNo} must not contain Multi Journey Pass`
    );
  }

  const seed = createLocalSeedDataset('user_1');
  const truckIds = new Set(seed.trucks.map((t) => t.id));
  const trailerIds = new Set(seed.trailers.map((r) => r.id));
  const tankIds = new Set(seed.tanks.map((k) => k.id));
  const driverIds = new Set(seed.drivers.map((d) => d.id));

  assert.equal(seed.drivers.length, 20);
  for (const d of seed.drivers) {
    assert.ok(d.allowedProducts.length > 0, `${d.name} must have allowedProducts`);
    if (d.mainTruckId) {
      assert.ok(truckIds.has(d.mainTruckId), `${d.name} mainTruckId ${d.mainTruckId} must exist`);
    }
  }
  for (const o of seed.orders) {
    if (o.status === 'assigned') {
      assert.ok(driverIds.has(o.assignedDriverId));
      assert.ok(truckIds.has(o.assignedTruckId));
      if (o.assignedTrailerId) assert.ok(trailerIds.has(o.assignedTrailerId));
      if (o.assignedTankId) assert.ok(tankIds.has(o.assignedTankId));
    }
  }
});

test('Training bookings surface non-blocking notices without disqualifying driver or truck', () => {
  const booking: DriverTrainingBooking = {
    id: 'trn_hazmat_1',
    ownerId: 'user_1',
    driverId: 'drv_valid',
    truckId: 'trk_main',
    trainingType: 'Hazmat Renewal',
    startDate: '2026-12-20',
    endDate: '2026-12-20',
    time: '09:00',
    location: 'Senai Training Centre',
    status: 'scheduled',
    notes: 'Half-day refresher',
  };

  const analysis = analyzeOrderAssignments(
    baseOrder,
    [chevronSite],
    drivers,
    trucks,
    trailers,
    tanks,
    [baseOrder],
    [],
    [],
    defaultProducts,
    collectionPoints,
    [],
    [],
    [booking]
  );

  assert.ok(analysis.candidates.length > 0, 'Driver/truck with training must still be eligible');
  const top = analysis.candidates.find(
    (c) => c.driver.id === 'drv_valid' && c.truck.id === 'trk_main'
  );
  assert.ok(top, 'Expected drv_valid + trk_main candidate to remain available');
  assert.ok(
    (top.trainingNotices ?? []).some((n) => n.includes('Hazmat Renewal')),
    'Should include training notice on candidate'
  );
  const concise = getConciseCandidateNotices(top);
  assert.ok(
    concise.some((n) => n.includes('Hazmat Renewal')),
    'Should surface training warning in concise notices'
  );
});

test('Scheduled maintenance plans block matching trailers and tanks while cancelled plans allow dispatch', () => {
  const trailerPlan: MaintenancePlan = {
    id: 'mnt_trl_1',
    ownerId: 'user_1',
    assetType: 'trailer',
    truckId: '',
    trailerId: 'trl_01',
    tankId: '',
    startDate: '2026-12-20',
    endDate: '2026-12-20',
    reason: 'Brake & Axle Service',
    status: 'scheduled',
    notes: '',
  };
  const blockedTrailer = evaluateTrailerForOrder(trailers[0], baseOrder, new Set(), [trailerPlan]);
  assert.equal(blockedTrailer.eligible, false);
  assert.ok(blockedTrailer.reasons.some((r) => r.includes('Brake & Axle Service')));

  const allowedTrailer = evaluateTrailerForOrder(trailers[0], baseOrder, new Set(), [
    { ...trailerPlan, status: 'cancelled' },
  ]);
  assert.equal(allowedTrailer.eligible, true);

  const tankPlan: MaintenancePlan = {
    id: 'mnt_tnk_1',
    ownerId: 'user_1',
    assetType: 'tank',
    truckId: '',
    trailerId: '',
    tankId: 'tnk_cs_mounted',
    startDate: '2026-12-20',
    endDate: '2026-12-20',
    reason: 'Hydrostatic Valve Test',
    status: 'scheduled',
    notes: '',
  };
  const blockedTank = evaluateTankForOrder(
    tanks[0],
    baseOrder,
    new Set(),
    undefined,
    undefined,
    defaultProducts,
    [tankPlan]
  );
  assert.equal(blockedTank.eligible, false);
  assert.ok(blockedTank.reasons.some((r) => r.includes('Hydrostatic Valve Test')));

  const allowedTank = evaluateTankForOrder(
    tanks[0],
    baseOrder,
    new Set(),
    undefined,
    undefined,
    defaultProducts,
    [{ ...tankPlan, status: 'cancelled' }]
  );
  assert.equal(allowedTank.eligible, true);
});

test('Same-day empty-tank turnaround chains 2026-12-20 Singapore delivery into same-day collection for 2026-12-21 delivery', () => {
  const day20Delivered: TransportOrder = {
    ...baseOrder,
    id: 'ord_sg_20',
    lteNumber: 'LTE-SG20',
    pickupLocation: 'CCM / PGW',
    siteId: beechamSite.id,
    siteName: beechamSite.name,
    stops: [
      {
        siteId: beechamSite.id,
        siteName: beechamSite.name,
        customerName: beechamSite.customerName,
        volumeTons: 18,
      },
    ],
    collectionDate: '2026-12-20',
    deliveryDate: '2026-12-20',
    status: 'assigned',
    assignedDriverId: 'drv_valid',
    assignedTruckId: 'trk_main',
    assignedTrailerId: 'trl_01',
    assignedTankId: 'tnk_cs_mounted',
  };

  const day21Order: TransportOrder = {
    ...baseOrder,
    id: 'ord_sg_21',
    lteNumber: 'LTE-SG21',
    pickupLocation: 'CIFE Jurong Island Terminal',
    siteId: rawangSite.id,
    siteName: rawangSite.name,
    stops: [
      {
        siteId: rawangSite.id,
        siteName: rawangSite.name,
        customerName: rawangSite.customerName,
        volumeTons: 18,
      },
    ],
    collectionDate: '2026-12-20',
    deliveryDate: '2026-12-21',
    status: 'unassigned',
    assignedDriverId: '',
    assignedTruckId: '',
    assignedTrailerId: '',
    assignedTankId: '',
  };

  const analysis = analyzeOrderAssignments(
    day21Order,
    [beechamSite, rawangSite],
    drivers,
    trucks,
    trailers,
    tanks,
    [day20Delivered, day21Order],
    [],
    [],
    defaultProducts,
    collectionPoints
  );

  const chained = analysis.candidates.find(
    (c) => c.driver.id === 'drv_valid' && c.truck.id === 'trk_main'
  );
  assert.ok(chained, 'Same-day empty-tank turnaround should keep drv_valid + trk_main eligible');
  assert.equal(chained.isChainedRoute, true);
  assert.equal(chained.routeAnalysis.startLocationLabel, 'Tuas');
  assert.ok(
    chained.reasons.some((r) => r.toLowerCase().includes('empty') || r.toLowerCase().includes('turnaround') || r.toLowerCase().includes('same-day')),
    'Should explain same-day empty-tank turnaround chaining'
  );
});

test('Dynamic custom SIC catalog supports both expiry-based and attendance-based trainings', () => {
  const customCatalog: CustomerSicSpec[] = [
    { key: 'APEX_PLANT', label: 'APEX PLANT', dateType: 'exp' },
    { key: 'NEW_PORT_ATTD', label: 'NEW PORT', dateType: 'attd' },
  ];

  const expiredDriver: DriverRecordView = {
    ...drivers[0],
    customerTrainings: {
      APEX_PLANT: '2026-12-01',
      NEW_PORT_ATTD: '2025-01-15',
    },
  };
  const expCheck = evaluateCustomerSicForDriver(
    expiredDriver,
    'APEX_PLANT',
    '2026-12-20',
    customCatalog
  );
  assert.equal(expCheck.eligible, false);
  assert.ok(expCheck.reason?.includes('APEX PLANT'));

  const attdCheck = evaluateCustomerSicForDriver(
    expiredDriver,
    'NEW_PORT_ATTD',
    '2026-12-20',
    customCatalog
  );
  assert.equal(attdCheck.eligible, true);
});

test('Auto-match suggestions have non-increasing scores by rank and omit Est. profit text', () => {
  const analysis = analyzeOrderAssignments(
    baseOrder,
    [chevronSite, nonSicSite],
    drivers,
    trucks,
    trailers,
    tanks,
    [baseOrder],
    [],
    [],
    defaultProducts,
    collectionPoints
  );
  assert.ok(analysis.candidates.length >= 2);
  for (let i = 1; i < analysis.candidates.length; i += 1) {
    assert.ok(
      analysis.candidates[i - 1].score >= analysis.candidates[i].score,
      `Rank #${i + 1} score (${analysis.candidates[i].score}) must not exceed rank #${i} score (${analysis.candidates[i - 1].score})`
    );
  }
  for (const cand of analysis.candidates) {
    assert.ok(
      !cand.reasons.some((r) => /est\.\s*profit/i.test(r)),
      'Candidate reasons must not show Est. profit pricing'
    );
  }
});

test('Chained driver beats idle driver when saving >= 25 km deadhead, while unchained reload rotates for fairness', () => {
  const twoDrivers: DriverRecordView[] = [
    {
      ...drivers[0],
      id: 'drv_haziq',
      name: 'Mohamad Haziq Bin Sutikno',
      mainTruckId: 'trk_haziq',
      allowedProducts: ['Hypo'],
      homeDepot: 'Pasir Gudang',
      driverPasses: { HAZMAT: '2029-01-01', CCM_ENTRY_PASS: '2029-01-01' },
      jurongIslandPass: {
        passNo: 'SP-HZQ',
        sponsoredBy: 'Evonik',
        issuedOn: '2025-01-01',
        expiryDate: '2029-01-01',
      },
      customerTrainings: {},
    },
    {
      ...drivers[0],
      id: 'drv_fandy',
      name: 'Mohd Fandy Lim Bin Mahzan (2)',
      mainTruckId: 'trk_fandy',
      allowedProducts: ['Hypo'],
      homeDepot: 'Pasir Gudang',
      driverPasses: { HAZMAT: '2029-01-01', CCM_ENTRY_PASS: '2029-01-01' },
      jurongIslandPass: {
        passNo: 'SP-FND',
        sponsoredBy: 'Evonik',
        issuedOn: '2025-01-01',
        expiryDate: '2029-01-01',
      },
      customerTrainings: {},
    },
  ];
  const twoTrucks: Truck[] = [
    {
      id: 'trk_haziq',
      ownerId: 'user_1',
      plateNumber: 'JYW 1838',
      model: 'Scania',
      truckClass: 'prime_mover',
      mainProduct: 'Hypo',
      status: 'available',
      homeDepot: 'Pasir Gudang',
    },
    {
      id: 'trk_fandy',
      ownerId: 'user_1',
      plateNumber: 'JWQ 7738',
      model: 'Scania',
      truckClass: 'prime_mover',
      mainProduct: 'Hypo',
      status: 'available',
      homeDepot: 'Pasir Gudang',
    },
  ];
  const twoTrailers: Trailer[] = [
    {
      id: 'trl_haziq',
      ownerId: 'user_1',
      trailerCode: 'T/JA 9132',
      chassisType: 'iso_20ft',
      mainTruckId: 'trk_haziq',
      status: 'available',
      homeDepot: 'Pasir Gudang',
    },
    {
      id: 'trl_fandy',
      ownerId: 'user_1',
      trailerCode: 'T/JA 7075',
      chassisType: 'iso_20ft',
      mainTruckId: 'trk_fandy',
      status: 'available',
      homeDepot: 'Pasir Gudang',
    },
  ];
  const twoTanks: Tank[] = [
    {
      id: 'tnk_haziq',
      ownerId: 'user_1',
      tankCode: 'TNK-HZQ',
      product: 'Hypo',
      capacityLiters: 20000,
      cleanStatus: 'clean',
      inspectionExpiry: '2029-01-01',
      currentTrailerId: 'trl_haziq',
    },
    {
      id: 'tnk_fandy',
      ownerId: 'user_1',
      tankCode: 'TNK-FND',
      product: 'Hypo',
      capacityLiters: 20000,
      cleanStatus: 'clean',
      inspectionExpiry: '2029-01-01',
      currentTrailerId: 'trl_fandy',
    },
  ];
  const tuasNoSic: CustomerSite = {
    id: 'site_tuas_open',
    ownerId: 'user_1',
    name: 'Tuas Plant',
    customerName: 'Test Co',
    zone: 'Tuas',
    sicNeeded: false,
    sicTrainingKey: '',
    requiresHazmat: true,
    notes: '',
  };

  // Order #1 already assigned to Haziq finishing in Tuas (SG) on 2026-12-20
  const order1Assigned: TransportOrder = {
    ...baseOrder,
    id: 'ord_hzq_1',
    lteNumber: 'LTE-HZQ-1',
    cargoType: 'Hypo',
    volumeTons: 18,
    pickupLocation: 'CCM / PGW',
    siteId: tuasNoSic.id,
    siteName: tuasNoSic.name,
    stops: [{ siteId: tuasNoSic.id, siteName: tuasNoSic.name, volumeTons: 18 }],
    collectionDate: '2026-12-20',
    deliveryDate: '2026-12-20',
    status: 'assigned',
    assignedDriverId: 'drv_haziq',
    assignedTruckId: 'trk_haziq',
    assignedTrailerId: 'trl_haziq',
    assignedTankId: 'tnk_haziq',
  };

  // Order #2 collects in Jurong Island / Tuas on 2026-12-20 for 2026-12-21 delivery (chains in SG!)
  const chainedOrder2: TransportOrder = {
    ...order1Assigned,
    id: 'ord_hzq_2_chain',
    lteNumber: 'LTE-HZQ-2',
    pickupLocation: 'CIFE Jurong Island Terminal',
    siteId: rawangSite.id,
    siteName: rawangSite.name,
    stops: [{ siteId: rawangSite.id, siteName: rawangSite.name, volumeTons: 18 }],
    collectionDate: '2026-12-20',
    deliveryDate: '2026-12-21',
    status: 'unassigned',
    assignedDriverId: '',
    assignedTruckId: '',
    assignedTrailerId: '',
    assignedTankId: '',
  };
  const openRawang: CustomerSite = { ...rawangSite, sicNeeded: false, sicTrainingKey: '' };
  const chainAnalysis = analyzeOrderAssignments(
    chainedOrder2,
    [tuasNoSic, openRawang],
    twoDrivers,
    twoTrucks,
    twoTrailers,
    twoTanks,
    [order1Assigned, chainedOrder2],
    [],
    [],
    defaultProducts,
    [{ ...collectionPoints[0], name: 'CIFE Jurong Island Terminal', zone: 'Jurong Island', sicNeeded: false, sicTrainingKey: '' }]
  );
  assert.equal(chainAnalysis.candidates[0]?.driver.id, 'drv_haziq');
  assert.equal(chainAnalysis.candidates[0]?.isChainedRoute, true);

  // Order #2 that reloads back at Pasir Gudang on 2026-12-25 (unchained) -> no fairness penalty, equal score with Fandy
  const unchainedOrder2: TransportOrder = {
    ...order1Assigned,
    id: 'ord_fnd_2_fair',
    lteNumber: 'LTE-FND-2',
    pickupLocation: 'CCM / PGW',
    siteId: tuasNoSic.id,
    siteName: tuasNoSic.name,
    stops: [{ siteId: tuasNoSic.id, siteName: tuasNoSic.name, volumeTons: 18 }],
    collectionDate: '2026-12-25',
    deliveryDate: '2026-12-25',
    status: 'unassigned',
    assignedDriverId: '',
    assignedTruckId: '',
    assignedTrailerId: '',
    assignedTankId: '',
  };
  const unchainedAnalysis = analyzeOrderAssignments(
    unchainedOrder2,
    [tuasNoSic],
    twoDrivers,
    twoTrucks,
    twoTrailers,
    twoTanks,
    [order1Assigned, unchainedOrder2],
    [],
    [],
    defaultProducts,
    collectionPoints
  );
  const haziqUnchained = unchainedAnalysis.candidates.find((c) => c.driver.id === 'drv_haziq');
  const fandyUnchained = unchainedAnalysis.candidates.find((c) => c.driver.id === 'drv_fandy');
  assert.ok(haziqUnchained && fandyUnchained);
  assert.equal(haziqUnchained.isChainedRoute, false);
  assert.equal(haziqUnchained.score, fandyUnchained.score);
});

test('real-world MY/SG hub geo resolution, Rawang-to-TMKCB triangle chaining, and destination-first fairness', () => {
  // 1. Real-world chemical hub coordinates resolve to their true regions (not fallback Pasir Gudang)
  const tmkcb = resolveGeoPoint('TMKCB');
  const tmkPgw = resolveGeoPoint('TMK-PGW');
  const bewgi = resolveGeoPoint('BEWGI');
  const vsmc = resolveGeoPoint('VSMC');
  const kranji = resolveGeoPoint('Kranji');

  assert.equal(tmkcb.country, 'MY');
  assert.equal(tmkcb.label, 'Banting');
  assert.ok(tmkcb.lat > 2.5 && tmkcb.lat < 3.0, `Expected TMKCB in Banting, got ${tmkcb.lat}`);
  assert.equal(tmkPgw.country, 'MY');
  assert.equal(tmkPgw.label, 'CCM / PGW');
  assert.ok(tmkPgw.lat < 1.6, `Expected TMK-PGW in Pasir Gudang, got ${tmkPgw.lat}`);
  assert.equal(bewgi.country, 'SG');
  assert.equal(bewgi.label, 'Changi');
  assert.ok(bewgi.lng > 103.9, `Expected BEWGI in Changi, got ${bewgi.lng}`);
  assert.equal(vsmc.country, 'SG');
  assert.equal(vsmc.label, 'Tampines');
  assert.equal(kranji.country, 'SG');
  assert.equal(kranji.label, 'Kranji');

  const pairDrivers: DriverRecordView[] = [
    {
      ...drivers[0],
      id: 'drv_fazdli',
      name: 'Mohd Fazdli Bin Ghali@Ghazali',
      mainTruckId: 'trk_fazdli',
      allowedProducts: ['Hypo'],
      homeDepot: 'Pasir Gudang',
      driverPasses: { HAZMAT: '2029-01-01', CCM_ENTRY_PASS: '2029-01-01' },
      jurongIslandPass: { passNo: 'SP-FZD', sponsoredBy: 'Evonik', issuedOn: '2025-01-01', expiryDate: '2029-01-01' },
      customerTrainings: {},
    },
    {
      ...drivers[0],
      id: 'drv_hilmi',
      name: 'Muhamad Hilmi Bin Othman',
      mainTruckId: 'trk_hilmi',
      allowedProducts: ['Hypo'],
      homeDepot: 'Pasir Gudang',
      driverPasses: { HAZMAT: '2029-01-01', CCM_ENTRY_PASS: '2029-01-01' },
      jurongIslandPass: { passNo: 'SP-HLM', sponsoredBy: 'Evonik', issuedOn: '2025-01-01', expiryDate: '2029-01-01' },
      customerTrainings: {},
    },
  ];
  const pairTrucks: Truck[] = [
    {
      id: 'trk_fazdli',
      ownerId: 'user_1',
      plateNumber: 'JUH 1238',
      model: 'Scania',
      truckClass: 'prime_mover',
      mainProduct: 'Hypo',
      status: 'available',
      homeDepot: 'Pasir Gudang',
    },
    {
      id: 'trk_hilmi',
      ownerId: 'user_1',
      plateNumber: 'JXQ 1938',
      model: 'Scania',
      truckClass: 'prime_mover',
      mainProduct: 'Hypo',
      status: 'available',
      homeDepot: 'Pasir Gudang',
    },
  ];
  const pairTrailers: Trailer[] = [
    {
      id: 'trl_fazdli',
      ownerId: 'user_1',
      trailerCode: 'T/JA 5198',
      chassisType: 'iso_20ft',
      mainTruckId: 'trk_fazdli',
      status: 'available',
      homeDepot: 'Pasir Gudang',
    },
    {
      id: 'trl_hilmi',
      ownerId: 'user_1',
      trailerCode: 'T/JA 7778',
      chassisType: 'iso_20ft',
      mainTruckId: 'trk_hilmi',
      status: 'available',
      homeDepot: 'Pasir Gudang',
    },
  ];
  const pairTanks: Tank[] = [
    {
      id: 'tnk_fazdli',
      ownerId: 'user_1',
      tankCode: 'SPCU201015-5',
      product: 'Hypo',
      capacityLiters: 20000,
      cleanStatus: 'clean',
      inspectionExpiry: '2029-01-01',
      currentTrailerId: 'trl_fazdli',
    },
    {
      id: 'tnk_hilmi',
      ownerId: 'user_1',
      tankCode: 'SPCU240619-2',
      product: 'Hypo',
      capacityLiters: 20000,
      cleanStatus: 'clean',
      inspectionExpiry: '2029-01-01',
      currentTrailerId: 'trl_hilmi',
    },
  ];

  const rawangOpen: CustomerSite = {
    id: 'site_maychem_rawang',
    ownerId: 'user_1',
    name: 'Maychem Rawang',
    customerName: 'Maychem',
    zone: 'Rawang',
    sicNeeded: false,
    sicTrainingKey: '',
    requiresHazmat: true,
    notes: '',
  };
  const bewgiSite: CustomerSite = {
    id: 'site_bewgi',
    ownerId: 'user_1',
    name: 'BEWGI',
    customerName: 'BEWGI',
    zone: 'BEWGI',
    sicNeeded: false,
    sicTrainingKey: '',
    requiresHazmat: true,
    notes: '',
  };
  const kranjiSite: CustomerSite = {
    id: 'site_kranji',
    ownerId: 'user_1',
    name: 'Kranji',
    customerName: 'PUB',
    zone: 'Kranji',
    sicNeeded: false,
    sicTrainingKey: '',
    requiresHazmat: true,
    notes: '',
  };
  const tmkcbPickup: CollectionPoint = {
    ...collectionPoints[0],
    id: 'cp_tmkcb',
    name: 'TMKCB',
    zone: 'TMKCB',
    sicNeeded: false,
    sicTrainingKey: '',
  };

  // 2. Triangle chaining: Fazdli finishes Rawang on 2026-12-20, Hilmi is idle at PGW.
  //    Next load collects at TMKCB (Banting) on 2026-12-20 -> delivers BEWGI on 2026-12-21.
  //    Fazdli MUST win because Rawang -> TMKCB saves ~300+ km deadhead vs PGW -> TMKCB.
  const fazdliRawangDone: TransportOrder = {
    ...baseOrder,
    id: 'ord_tri_1',
    ownerId: 'user_1',
    lteNumber: 'LTE-TRI-1',
    customerName: 'Maychem',
    cargoType: 'Hypo',
    volumeTons: 24,
    pickupLocation: 'CIFE Jurong Island Terminal',
    siteId: rawangOpen.id,
    siteName: rawangOpen.name,
    stops: [{ siteId: rawangOpen.id, siteName: rawangOpen.name, volumeTons: 24 }],
    collectionDate: '2026-12-19',
    deliveryDate: '2026-12-20',
    status: 'assigned',
    assignedDriverId: 'drv_fazdli',
    assignedTruckId: 'trk_fazdli',
    assignedTrailerId: 'trl_fazdli',
    assignedTankId: 'tnk_fazdli',
  };
  const tmkcbReloadOrder: TransportOrder = {
    ...fazdliRawangDone,
    id: 'ord_tri_2',
    lteNumber: 'LTE-TRI-2',
    pickupLocation: 'TMKCB',
    siteId: bewgiSite.id,
    siteName: bewgiSite.name,
    stops: [{ siteId: bewgiSite.id, siteName: bewgiSite.name, volumeTons: 24 }],
    collectionDate: '2026-12-20',
    deliveryDate: '2026-12-21',
    status: 'unassigned',
    assignedDriverId: '',
    assignedTruckId: '',
    assignedTrailerId: '',
    assignedTankId: '',
  };
  const triResult = analyzeOrderAssignments(
    tmkcbReloadOrder,
    [rawangOpen, bewgiSite],
    pairDrivers,
    pairTrucks,
    pairTrailers,
    pairTanks,
    [fazdliRawangDone, tmkcbReloadOrder],
    [],
    [],
    defaultProducts,
    [...collectionPoints, tmkcbPickup]
  );
  assert.equal(triResult.candidates[0]?.driver.id, 'drv_fazdli');
  assert.equal(triResult.candidates[0]?.isChainedRoute, true);
  assert.equal(triResult.candidates[0]?.routeAnalysis.routeFlow, 'smooth_chain');
  assert.equal(triResult.candidates[0]?.routeAnalysis.hasBacktrack, false);

  // 3. Destination-first fairness:
  //    Fazdli has 3 total loads (all to Kranji, 0 to BEWGI).
  //    Hilmi has 2 total loads (both to BEWGI).
  //    A new unchained CCM/PGW -> BEWGI load on 2026-12-25 MUST prefer Fazdli (0 BEWGI vs 2 BEWGI).
  const historyOrders: TransportOrder[] = [
    { ...fazdliRawangDone, id: 'h1', pickupLocation: 'CCM / PGW', siteId: kranjiSite.id, siteName: kranjiSite.name, stops: [{ siteId: kranjiSite.id, siteName: kranjiSite.name, volumeTons: 20 }], collectionDate: '2026-12-10', deliveryDate: '2026-12-10', assignedDriverId: 'drv_fazdli', assignedTruckId: 'trk_fazdli', assignedTrailerId: 'trl_fazdli', assignedTankId: 'tnk_fazdli' },
    { ...fazdliRawangDone, id: 'h2', pickupLocation: 'CCM / PGW', siteId: kranjiSite.id, siteName: kranjiSite.name, stops: [{ siteId: kranjiSite.id, siteName: kranjiSite.name, volumeTons: 20 }], collectionDate: '2026-12-12', deliveryDate: '2026-12-12', assignedDriverId: 'drv_fazdli', assignedTruckId: 'trk_fazdli', assignedTrailerId: 'trl_fazdli', assignedTankId: 'tnk_fazdli' },
    { ...fazdliRawangDone, id: 'h3', pickupLocation: 'CCM / PGW', siteId: kranjiSite.id, siteName: kranjiSite.name, stops: [{ siteId: kranjiSite.id, siteName: kranjiSite.name, volumeTons: 20 }], collectionDate: '2026-12-14', deliveryDate: '2026-12-14', assignedDriverId: 'drv_fazdli', assignedTruckId: 'trk_fazdli', assignedTrailerId: 'trl_fazdli', assignedTankId: 'tnk_fazdli' },
    { ...fazdliRawangDone, id: 'h4', pickupLocation: 'CCM / PGW', siteId: bewgiSite.id, siteName: bewgiSite.name, stops: [{ siteId: bewgiSite.id, siteName: bewgiSite.name, volumeTons: 20 }], collectionDate: '2026-12-11', deliveryDate: '2026-12-11', assignedDriverId: 'drv_hilmi', assignedTruckId: 'trk_hilmi', assignedTrailerId: 'trl_hilmi', assignedTankId: 'tnk_hilmi' },
    { ...fazdliRawangDone, id: 'h5', pickupLocation: 'CCM / PGW', siteId: bewgiSite.id, siteName: bewgiSite.name, stops: [{ siteId: bewgiSite.id, siteName: bewgiSite.name, volumeTons: 20 }], collectionDate: '2026-12-13', deliveryDate: '2026-12-13', assignedDriverId: 'drv_hilmi', assignedTruckId: 'trk_hilmi', assignedTrailerId: 'trl_hilmi', assignedTankId: 'tnk_hilmi' },
  ];
  const newBewgiOrder: TransportOrder = {
    ...fazdliRawangDone,
    id: 'ord_bewgi_fair',
    lteNumber: 'LTE-BWG-FAIR',
    pickupLocation: 'CCM / PGW',
    siteId: bewgiSite.id,
    siteName: bewgiSite.name,
    stops: [{ siteId: bewgiSite.id, siteName: bewgiSite.name, volumeTons: 24 }],
    collectionDate: '2026-12-25',
    deliveryDate: '2026-12-25',
    status: 'unassigned',
    assignedDriverId: '',
    assignedTruckId: '',
    assignedTrailerId: '',
    assignedTankId: '',
  };
  const destFairResult = analyzeOrderAssignments(
    newBewgiOrder,
    [kranjiSite, bewgiSite],
    pairDrivers,
    pairTrucks,
    pairTrailers,
    pairTanks,
    [...historyOrders, newBewgiOrder],
    [],
    [],
    defaultProducts,
    collectionPoints
  );
  assert.equal(destFairResult.candidates[0]?.driver.id, 'drv_fazdli');
  assert.equal(destFairResult.candidates[0]?.driverSameSiteLoadCount, 0);
  assert.equal(destFairResult.candidates[1]?.driver.id, 'drv_hilmi');
  assert.equal(destFairResult.candidates[1]?.driverSameSiteLoadCount, 2);
});

test('sortDriversByUnitCode sorts drivers numerically by resolved lorry unit code and pushes relief drivers last', () => {
  const sampleTrucks: Truck[] = [
    { id: 't1', ownerId: 'u', plateNumber: 'JAA 10', model: 'Scania', truckClass: 'prime_mover', mainProduct: 'Hypo', status: 'available', homeDepot: 'Pasir Gudang', unitCode: 'PM 10' },
    { id: 't2', ownerId: 'u', plateNumber: 'JBB 2', model: 'Scania', truckClass: 'prime_mover', mainProduct: 'Hypo', status: 'available', homeDepot: 'Pasir Gudang', unitCode: 'PM 2' },
    { id: 't3', ownerId: 'u', plateNumber: 'JCC 5', model: 'Scania', truckClass: 'prime_mover', mainProduct: 'Hypo', status: 'available', homeDepot: 'Pasir Gudang', unitCode: '' },
  ];
  const expiryFallback = [
    { id: 'e1', ownerId: 'u', truckId: 't3', truckPlate: 'JCC 5', unitCode: 'PM 5', puspakom: '', malaysiaRoadTax: '', singaporeRoadTax: '', insurance: '', permit: '' },
  ] as unknown as VehicleExpiryRecord[];

  const sampleDrivers = [
    { id: 'd_relief_z', name: 'Zaki', mainTruckId: '' },
    { id: 'd_pm10', name: 'Ali', mainTruckId: 't1' },
    { id: 'd_relief_a', name: 'Bala', mainTruckId: '' },
    { id: 'd_pm5', name: 'Chong', mainTruckId: 't3' },
    { id: 'd_pm2', name: 'Daud', mainTruckId: 't2' },
  ];

  assert.equal(getDriverUnitCode(sampleDrivers[3], sampleTrucks, expiryFallback), 'PM 5');
  assert.equal(getDriverUnitCode(sampleDrivers[0], sampleTrucks, expiryFallback), '');

  const sorted = sortDriversByUnitCode(sampleDrivers, sampleTrucks, expiryFallback);
  assert.deepEqual(
    sorted.map((d) => d.id),
    ['d_pm2', 'd_pm5', 'd_pm10', 'd_relief_a', 'd_relief_z']
  );
});

test('groupSitesByArea orders Malaysia states first, then Singapore, then Other with alphabetical sites', () => {
  const customAreas: DeliveryArea[] = [
    {
      id: 'area_prai',
      ownerId: 'u1',
      name: 'Prai',
      country: 'Malaysia',
      state: 'Penang',
      notes: 'Northern MY industrial estate',
    },
    {
      id: 'area_pg_override',
      ownerId: 'u1',
      name: 'pasir gudang',
      country: 'Malaysia',
      state: 'Johor',
      notes: 'Custom override note',
    },
    {
      id: 'area_benoi',
      ownerId: 'u1',
      name: 'Benoi',
      country: 'Singapore',
      state: 'Singapore',
      notes: '',
    },
  ];

  const optionGroups = buildAreaOptionGroups(customAreas);
  assert.equal(optionGroups[0].country, 'Malaysia');
  assert.equal(optionGroups[0].state, 'Johor');
  assert.equal(optionGroups[1].country, 'Malaysia');
  assert.equal(optionGroups[1].state, 'Selangor');
  assert.equal(optionGroups[2].country, 'Malaysia');
  assert.equal(optionGroups[2].state, 'Penang');
  assert.equal(optionGroups[optionGroups.length - 1].country, 'Singapore');

  const johorOptions = optionGroups[0].options.filter(
    (opt) => opt.value.toLowerCase() === 'pasir gudang'
  );
  assert.equal(johorOptions.length, 1, 'Case-insensitive duplicate area must merge/override');
  assert.equal(johorOptions[0].isCustom, true);

  const penangOptions = optionGroups[2].options.map((opt) => opt.value);
  assert.deepEqual(penangOptions, ['Prai']);

  const sgOptions = optionGroups[optionGroups.length - 1].options.map((opt) => opt.value);
  assert.ok(sgOptions.includes('Benoi'));

  const testSites: CustomerSite[] = [
    { id: 's_sg_b', ownerId: 'u1', name: 'Zeta Tuas', customerName: 'Z', zone: 'Tuas', sicNeeded: false, sicTrainingKey: '', requiresHazmat: false, notes: '' },
    { id: 's_other', ownerId: 'u1', name: 'Unknown Port', customerName: 'U', zone: 'Batam', sicNeeded: false, sicTrainingKey: '', requiresHazmat: false, notes: '' },
    { id: 's_pg_b', ownerId: 'u1', name: 'BPlant PG', customerName: 'B', zone: 'Pasir Gudang', sicNeeded: false, sicTrainingKey: '', requiresHazmat: false, notes: '' },
    { id: 's_pg_a', ownerId: 'u1', name: 'APlant PG', customerName: 'A', zone: 'Pasir Gudang', sicNeeded: false, sicTrainingKey: '', requiresHazmat: false, notes: '' },
    { id: 's_senai', ownerId: 'u1', name: 'Senai Hub', customerName: 'S', zone: 'Senai', sicNeeded: false, sicTrainingKey: '', requiresHazmat: false, notes: '' },
    { id: 's_rawang', ownerId: 'u1', name: 'Rawang Site', customerName: 'R', zone: 'Rawang', sicNeeded: false, sicTrainingKey: '', requiresHazmat: false, notes: '' },
    { id: 's_prai', ownerId: 'u1', name: 'Prai Chemical', customerName: 'P', zone: 'Prai', sicNeeded: false, sicTrainingKey: '', requiresHazmat: false, notes: '' },
    { id: 's_sg_a', ownerId: 'u1', name: 'Alpha Tuas', customerName: 'A', zone: 'Tuas', sicNeeded: false, sicTrainingKey: '', requiresHazmat: false, notes: '' },
  ];

  const grouped = groupSitesByArea(testSites, customAreas);
  assert.deepEqual(
    grouped.map((g) => g.label),
    [
      'Johor — pasir gudang',
      'Johor — Senai',
      'Selangor — Rawang',
      'Penang — Prai',
      'Singapore — Tuas',
      'Batam',
    ]
  );
  assert.deepEqual(
    grouped[0].sites.map((s) => s.name),
    ['APlant PG', 'BPlant PG']
  );
  assert.deepEqual(
    grouped[4].sites.map((s) => s.name),
    ['Alpha Tuas', 'Zeta Tuas']
  );
});

test('getNextLteNumber starts from 46500 without prefix and continues from highest used LTE across formats', () => {
  // Empty list defaults to 46500
  assert.equal(getNextLteNumber([]), '46500');

  // Legacy numbers below 46500 are ignored
  assert.equal(
    getNextLteNumber([
      { lteNumber: 'LTE-2601' },
      { lteNumber: 'LTE-9005' },
      { lteNumber: 'LTE-RWG-1' },
      { lteNumber: '46499' },
    ]),
    '46500'
  );

  // Continues from highest used LTE even if out of order or includes legacy prefix/dash
  assert.equal(
    getNextLteNumber([
      { lteNumber: 'LTE-46500' },
      { lteNumber: 'LTE-46508' },
      { lteNumber: '46503' },
      { lteNumber: 'lte 46505' },
    ]),
    '46509'
  );

  // Plain numeric entry at or above start increments cleanly
  assert.equal(
    getNextLteNumber([{ lteNumber: '46500' }]),
    '46501'
  );

  // Uppercase/lowercase LTE prefix with no separator
  assert.equal(
    getNextLteNumber([{ lteNumber: 'LTE46512' }]),
    '46513'
  );

  // Custom start overrides default
  assert.equal(
    getNextLteNumber([{ lteNumber: '46500' }], 50000),
    '50000'
  );
});

test('buildScheduleImportPlan parses all 56 orders (55 assigned, 1 cancelled), matches fleet, and prevents duplicates', () => {
  const seed = createLocalSeedDataset('u1');
  const hydratedDrivers = hydrateDriverRecords(
    seed.drivers,
    seed.driverSicRecords,
    seed.driverLicenseRecords
  );

  const plan = buildScheduleImportPlan({
    startDate: SCHEDULE_IMPORT_DEFAULT_START_DATE,
    ownerId: 'u1',
    existingOrders: [],
    customers: seed.customers,
    sites: seed.sites,
    collectionPoints: seed.collectionPoints,
    drivers: hydratedDrivers,
    trucks: seed.trucks,
    trailers: seed.trailers,
    tanks: seed.tanks,
  });

  assert.equal(plan.startDate, '2026-12-15');
  assert.equal(plan.endDate, '2026-12-26');
  assert.equal(plan.toImportOrders.length, 56);
  assert.equal(plan.assignedCount, 55);
  assert.equal(plan.cancelledCount, 1);
  assert.equal(plan.unassignedCount, 0);
  assert.equal(plan.duplicateCount, 0);
  assert.equal(plan.toImportOrders[0].lteNumber, '46500');
  assert.equal(plan.toImportOrders[55].lteNumber, '46555');
  assert.ok(
    plan.matchedFleetSummary.every((m) => m.ok),
    `Expected all 5 fleet units to match, got ${JSON.stringify(plan.matchedFleetSummary)}`
  );

  // Re-running with imported orders skips all 56 as duplicates
  const rerun = buildScheduleImportPlan({
    startDate: SCHEDULE_IMPORT_DEFAULT_START_DATE,
    ownerId: 'u1',
    existingOrders: plan.toImportOrders,
    customers: [...seed.customers, ...plan.newCustomers],
    sites: [...seed.sites, ...plan.newSites],
    collectionPoints: seed.collectionPoints,
    drivers: hydratedDrivers,
    trucks: seed.trucks,
    trailers: seed.trailers,
    tanks: seed.tanks,
  });
  assert.equal(rerun.toImportOrders.length, 0);
  assert.equal(rerun.duplicateCount, 56);
});

test('CARGO_TYPE_OPTIONS and normalizeProductName enforce uppercase HYPO and CARGO', () => {
  assert.deepEqual(CARGO_TYPE_OPTIONS, ['CSL', 'KOH', 'HCL', 'HYPO', 'H2SO4', 'CARGO']);
  assert.equal(normalizeProductName('Hypo'), 'HYPO');
  assert.equal(normalizeProductName('hypo'), 'HYPO');
  assert.equal(normalizeProductName('Cargo'), 'CARGO');
  assert.equal(normalizeProductName('cargo'), 'CARGO');
  assert.deepEqual(sortProducts(['Hypo', 'Cargo', 'CSL']), ['CSL', 'HYPO', 'CARGO']);
});

test('matchesOrderDateFilter matches deliveryDate and preload collectionDate cleanly', () => {
  const preloadOrder = { collectionDate: '2026-12-19', deliveryDate: '2026-12-20' };
  const sameDayOrder = { collectionDate: '2026-12-20', deliveryDate: '2026-12-20' };

  assert.equal(matchesOrderDateFilter(preloadOrder, ''), true);
  assert.equal(matchesOrderDateFilter(preloadOrder, '2026-12-20'), true);
  assert.equal(matchesOrderDateFilter(preloadOrder, '2026-12-19'), true);
  assert.equal(matchesOrderDateFilter(preloadOrder, '2026-12-21'), false);
  assert.equal(matchesOrderDateFilter(sameDayOrder, '2026-12-19'), false);
});

test('planningCalendarUtils swap, move, and tone helpers exchange units and preserve preload offsets', () => {
  const seed = createLocalSeedDataset('u1');
  const rows = buildFleetScheduleRows({
    drivers: seed.drivers,
    trucks: seed.trucks,
    trailers: seed.trailers,
    tanks: seed.tanks,
  });
  assert.ok(rows.length >= 2);
  const fazdliRow = rows.find((r) => r.plateNumber === 'JUH 1238')!;
  const tawfekRow = rows.find((r) => r.plateNumber === 'JVN 5138')!;
  assert.ok(fazdliRow?.driver && tawfekRow?.driver);

  const ordA: TransportOrder = {
    id: 'ord_swap_a',
    ownerId: 'u1',
    lteNumber: '46500',
    customerName: 'CAL',
    pickupLocation: 'PGW',
    siteId: 's1',
    siteName: 'Backtank',
    stops: [{ siteId: 's1', siteName: 'Backtank', volumeTons: 24 }],
    cargoType: 'HYPO',
    volumeTons: 24,
    collectionDate: '2026-12-19',
    deliveryDate: '2026-12-20',
    status: 'assigned',
    assignedDriverId: fazdliRow.driver.id,
    assignedTruckId: fazdliRow.truck!.id,
    assignedTrailerId: fazdliRow.trailer?.id ?? '',
    assignedTankId: fazdliRow.tank?.id ?? '',
    assignmentScore: 95,
    assignmentNotes: 'Unit A',
    notes: '',
  };
  const ordB: TransportOrder = {
    id: 'ord_swap_b',
    ownerId: 'u1',
    lteNumber: '46501',
    customerName: 'TMK',
    pickupLocation: 'TMKCB',
    siteId: 's2',
    siteName: 'BEWGI',
    stops: [{ siteId: 's2', siteName: 'BEWGI', volumeTons: 24 }],
    cargoType: 'HYPO',
    volumeTons: 24,
    collectionDate: '2026-12-21',
    deliveryDate: '2026-12-21',
    status: 'assigned',
    assignedDriverId: tawfekRow.driver.id,
    assignedTruckId: tawfekRow.truck!.id,
    assignedTrailerId: tawfekRow.trailer?.id ?? '',
    assignedTankId: tawfekRow.tank?.id ?? '',
    assignmentScore: 90,
    assignmentNotes: 'Unit B',
    notes: '',
  };

  assert.equal(getOrderMatrixTone(ordB), 'tmkcb');

  const [upA, upB] = buildSwapOrdersUpdate(ordA, ordB, false);
  assert.equal(upA.assignedDriverId, tawfekRow.driver.id);
  assert.equal(upA.deliveryDate, '2026-12-20');
  assert.equal(upB.assignedDriverId, fazdliRow.driver.id);
  assert.equal(upB.deliveryDate, '2026-12-21');

  const [upDateA, upDateB] = buildSwapOrdersUpdate(ordA, ordB, true);
  assert.equal(upDateA.deliveryDate, '2026-12-21');
  assert.equal(upDateB.collectionDate, '2026-12-19');
  assert.equal(upDateB.deliveryDate, '2026-12-20');

  const moved = buildMoveOrderUpdate({
    order: ordA,
    targetRow: tawfekRow,
    targetDeliveryDate: '2026-12-24',
  });
  assert.equal(moved.assignedDriverId, tawfekRow.driver.id);
  assert.equal(moved.collectionDate, '2026-12-23');
  assert.equal(moved.deliveryDate, '2026-12-24');
});

test('Fleet schedule groups units by Main Product and unit code, and routes new trucks by mainProduct', () => {
  const seed = createLocalSeedDataset('u1');
  const rows = buildFleetScheduleRows({
    drivers: seed.drivers,
    trucks: seed.trucks,
    trailers: seed.trailers,
    tanks: seed.tanks,
    vehicleExpiryRecords: seed.vehicleExpiryRecords,
    products: seed.products,
  });
  const groups = groupFleetRowsByProduct(rows, seed.products);

  assert.deepEqual(
    groups.map((g) => g.product),
    ['CSL', 'KOH', 'HCL', 'HYPO', 'H2SO4', 'CARGO']
  );

  const cslUnits = groups[0].rows.map((r) => r.unitCode || (r.isReliefDriver ? 'SPARE' : ''));
  assert.deepEqual(cslUnits, ['SPC 03', 'SPC 06', 'SPC 08', 'SPC 010', 'SPC 020', 'SPARE']);

  const hclGroup = groups.find((g) => g.product === 'HCL')!;
  const spc11 = hclGroup.rows.find((r) => r.unitCode === 'SPC 011');
  const spc23 = hclGroup.rows.find((r) => r.unitCode === 'SPC 023');
  assert.ok(spc11?.driver?.name.includes('Amirul'), 'Amirul must be paired with SPC 011');
  assert.ok(spc23?.driver?.name.includes('Syahnizam'), 'Syahnizam must be paired with SPC 023');

  const cargoGroup = groups.find((g) => g.product === 'CARGO')!;
  const spc18 = cargoGroup.rows.find((r) => r.unitCode === 'SPC 018');
  assert.ok(spc18?.driver?.name.includes('Zulhakimi'), 'Hakimi (SPC 018) must appear under CARGO');

  // Verify band colors match canonical product palette
  assert.ok(getProductBandColorClass('CSL', seed.products).includes('c6d9f1'));
  assert.ok(getProductBandColorClass('HYPO', seed.products).includes('fcd5b5'));

  // Newly added trucks follow their mainProduct dynamically
  const newHypoTruck: Truck = {
    ...seed.trucks[0],
    id: 'trk_new_hypo',
    unitCode: 'SPC 014',
    plateNumber: 'JXY 1438',
    mainProduct: 'HYPO',
  };
  const newCustomTruck: Truck = {
    ...seed.trucks[0],
    id: 'trk_new_nitric',
    unitCode: 'SPC 099',
    plateNumber: 'JXY 9938',
    mainProduct: 'NITRIC',
  };

  const extendedRows = buildFleetScheduleRows({
    drivers: seed.drivers,
    trucks: [...seed.trucks, newHypoTruck, newCustomTruck],
    trailers: seed.trailers,
    tanks: seed.tanks,
    vehicleExpiryRecords: seed.vehicleExpiryRecords,
    products: [
      ...seed.products,
      {
        id: 'NITRIC',
        ownerId: 'u1',
        code: 'NITRIC',
        name: 'Nitric Acid',
        formula: 'HNO3',
        specificGravity: 1.4,
        hazardClass: 'Class 8',
        handlingNotes: '',
        colorTheme: 'purple',
      },
    ],
  });
  const extendedGroups = groupFleetRowsByProduct(extendedRows, seed.products);
  const hypoRows = extendedGroups.find((g) => g.product === 'HYPO')!.rows;
  assert.deepEqual(
    hypoRows.map((r) => r.unitCode),
    ['SPC 02', 'SPC 012', 'SPC 013', 'SPC 014', 'SPC 016', 'SPC 019', 'SPC 022']
  );

  const nitricGroup = extendedGroups.find((g) => g.product === 'NITRIC');
  assert.equal(nitricGroup?.rows.length, 1);
  assert.equal(nitricGroup?.rows[0].unitCode, 'SPC 099');
});

test('formatDriverShortName returns compact uppercase names matching the fleet schedule sheet', () => {
  assert.equal(formatDriverShortName('Muhammad Hishamuddin Bin Roslan'), 'HISHAMUDDIN');
  assert.equal(formatDriverShortName('Rahim Bin Ismail'), 'RAHIM');
  assert.equal(formatDriverShortName('Mohd Azli Bin Hassan'), 'AZLI');
  assert.equal(formatDriverShortName('Fandy Bin Ahmad'), 'FANDY');
  assert.equal(formatDriverShortName('Noh Hidayat Bin Salleh'), 'NOH');
  assert.equal(formatDriverShortName('Muhammad Zulhakimi Bin Aziz'), 'HAKIMI');
  assert.equal(formatDriverShortName(''), '—');
  assert.equal(formatDriverShortName('Ahmad Faris Bin Yusuf'), 'AHMAD FARIS');
});

test('Order coloring rules match CAL, Maychem, CCM, TMK, TMKCB pickup, JPJ, preload, and cancelled strikethrough', () => {
  const cancelledOrder: TransportOrder = {
    ...baseOrder,
    id: 'ord_tone_cancel',
    customerName: 'CAL',
    pickupLocation: 'TMKCB',
    notes: 'JPJ inspection',
    status: 'cancelled',
  };
  assert.equal(getOrderMatrixTone(cancelledOrder), 'cancelled');
  const cancelStyle = getToneClasses('cancelled');
  assert.ok(cancelStyle.card.includes('bg-white'));
  assert.ok(cancelStyle.headerText.includes('line-through'));

  const jpjOrder: TransportOrder = {
    ...baseOrder,
    id: 'ord_tone_jpj',
    customerName: 'CAL',
    notes: 'JPJ Puspakom inspection slot',
    status: 'assigned',
  };
  assert.equal(getOrderMatrixTone(jpjOrder), 'jpj');
  assert.ok(getToneClasses('jpj').card.includes('#8e8eff'));

  const tmkcbOrder: TransportOrder = {
    ...baseOrder,
    id: 'ord_tone_tmkcb',
    customerName: 'Maychem',
    pickupLocation: 'TMKCB',
    status: 'assigned',
  };
  assert.equal(getOrderMatrixTone(tmkcbOrder), 'tmkcb');
  assert.ok(getToneClasses('tmkcb').card.includes('#d9dfe9'));
  assert.ok(getToneClasses('tmkcb').headerText.includes('#0000ff'));

  // Maychem order from CIFE with bare 'tmkb' in notes must remain maychem green, not tmkcb blue
  const maychemCifeOrder: TransportOrder = {
    ...baseOrder,
    id: 'ord_tone_maychem_cife',
    customerName: 'Maychem',
    pickupLocation: 'CIFE',
    notes: 'tmkb',
    status: 'assigned',
  };
  assert.equal(getOrderMatrixTone(maychemCifeOrder), 'maychem');
  assert.ok(getToneClasses('maychem').card.includes('#e6f2df'));

  const calOrder: TransportOrder = {
    ...baseOrder,
    id: 'ord_tone_cal',
    customerName: 'CAL',
    pickupLocation: 'PGW',
    status: 'assigned',
  };
  assert.equal(getOrderMatrixTone(calOrder), 'cal');
  assert.ok(getToneClasses('cal').card.includes('#e6ffff'));

  const ccmOrder: TransportOrder = {
    ...baseOrder,
    id: 'ord_tone_ccm',
    customerName: 'CCM Chemicals',
    pickupLocation: 'CCM / PGW',
    status: 'assigned',
  };
  assert.equal(getOrderMatrixTone(ccmOrder), 'ccm');
  assert.ok(getToneClasses('ccm').card.includes('bg-white'));
  assert.ok(getToneClasses('ccm').headerText.includes('#ff0000'));

  const tmkOrder: TransportOrder = {
    ...baseOrder,
    id: 'ord_tone_tmk',
    customerName: 'TMK Chemical',
    pickupLocation: 'PGW',
    status: 'assigned',
  };
  assert.equal(getOrderMatrixTone(tmkOrder), 'tmk');
  assert.ok(getToneClasses('tmk').card.includes('#e6eaf7'));

  assert.ok(getToneClasses('preload').headerText.includes('#00a650'));
});

test('buildSwapOrdersUpdate defaults swapDates=true and buildMoveOrderUpdate supports truck/trailer/tank overrides', () => {
  const seed = createLocalSeedDataset('u1');
  const rows = buildFleetScheduleRows({
    drivers: seed.drivers,
    trucks: seed.trucks,
    trailers: seed.trailers,
    tanks: seed.tanks,
    vehicleExpiryRecords: seed.vehicleExpiryRecords,
    products: seed.products,
  });
  const fazdliRow = rows.find((r) => r.plateNumber === 'JUH 1238')!;
  const tawfekRow = rows.find((r) => r.plateNumber === 'JVN 5138')!;
  const spareRow =
    rows.find(
      (r) =>
        r.driver &&
        r.truck &&
        r.rowId !== fazdliRow.rowId &&
        r.truck.id !== tawfekRow.truck?.id
    ) ??
    rows.find(
      (r) => r.driver && r.truck && r.rowId !== tawfekRow.rowId && r.rowId !== fazdliRow.rowId
    )!;

  const ordA: TransportOrder = {
    ...baseOrder,
    id: 'ord_def_swap_a',
    lteNumber: '46510',
    collectionDate: '2026-12-18',
    deliveryDate: '2026-12-19',
    status: 'assigned',
    assignedDriverId: fazdliRow.driver!.id,
    assignedTruckId: fazdliRow.truck!.id,
    assignedTrailerId: fazdliRow.trailer?.id ?? '',
    assignedTankId: fazdliRow.tank?.id ?? '',
    assignmentScore: 95,
  };
  const ordB: TransportOrder = {
    ...baseOrder,
    id: 'ord_def_swap_b',
    lteNumber: '46511',
    collectionDate: '2026-12-21',
    deliveryDate: '2026-12-22',
    status: 'assigned',
    assignedDriverId: tawfekRow.driver!.id,
    assignedTruckId: tawfekRow.truck!.id,
    assignedTrailerId: tawfekRow.trailer?.id ?? '',
    assignedTankId: tawfekRow.tank?.id ?? '',
    assignmentScore: 92,
  };

  // Omitted 3rd parameter must default swapDates to true
  const [swappedA, swappedB] = buildSwapOrdersUpdate(ordA, ordB);
  assert.equal(swappedA.assignedDriverId, tawfekRow.driver!.id);
  assert.equal(swappedA.collectionDate, '2026-12-21');
  assert.equal(swappedA.deliveryDate, '2026-12-22');
  assert.equal(swappedB.assignedDriverId, fazdliRow.driver!.id);
  assert.equal(swappedB.collectionDate, '2026-12-18');
  assert.equal(swappedB.deliveryDate, '2026-12-19');

  // Truck & trailer override when target row's asset is unavailable
  const altTruck = tawfekRow.truck!;
  const altTrailer = fazdliRow.trailer!;
  const altTank = fazdliRow.tank!;
  const movedWithOverrides = buildMoveOrderUpdate({
    order: ordA,
    targetRow: spareRow,
    targetDeliveryDate: '2026-12-23',
    truckOverride: altTruck,
    trailerOverride: altTrailer,
    tankOverride: altTank,
  });
  assert.equal(movedWithOverrides.assignedDriverId, spareRow.driver!.id);
  assert.equal(movedWithOverrides.assignedTruckId, altTruck.id);
  assert.equal(movedWithOverrides.assignedTrailerId, altTrailer.id);
  assert.equal(movedWithOverrides.assignedTankId, altTank.id);
  assert.equal(movedWithOverrides.collectionDate, '2026-12-22');
  assert.equal(movedWithOverrides.deliveryDate, '2026-12-23');

  // Rigid truck override clears trailer & tank automatically
  const rigidTruck: Truck = { ...trucks[2], id: 'trk_rigid_override' };
  const movedRigid = buildMoveOrderUpdate({
    order: { ...ordA, cargoType: 'CARGO' },
    targetRow: tawfekRow,
    truckOverride: rigidTruck,
  });
  assert.equal(movedRigid.assignedTruckId, rigidTruck.id);
  assert.equal(movedRigid.assignedTrailerId, '');
  assert.equal(movedRigid.assignedTankId, '');
});

test('normalizeOrderStatus migrates legacy in_transit to assigned without losing other statuses', () => {
  assert.equal(normalizeOrderStatus('in_transit'), 'assigned');
  assert.equal(normalizeOrderStatus('assigned'), 'assigned');
  assert.equal(normalizeOrderStatus('completed'), 'completed');
  assert.equal(normalizeOrderStatus('cancelled'), 'cancelled');
  assert.equal(normalizeOrderStatus('unassigned'), 'unassigned');
  assert.equal(normalizeOrderStatus(undefined), 'unassigned');
  assert.equal(normalizeOrderStatus(''), 'unassigned');
});

test('Planning calendar surfaces active maintenancePlans and non-cancelled truckMovements inspections by asset and date', () => {
  const seed = createLocalSeedDataset('u1');
  const rows = buildFleetScheduleRows({
    drivers: seed.drivers,
    trucks: seed.trucks,
    trailers: seed.trailers,
    tanks: seed.tanks,
    vehicleExpiryRecords: seed.vehicleExpiryRecords,
    products: seed.products,
  });
  const targetRow = rows.find((r) => r.truck && r.trailer && r.tank)!;

  const plans: MaintenancePlan[] = [
    {
      id: 'mnt_cal_trk',
      ownerId: 'u1',
      assetType: 'truck',
      truckId: targetRow.truck!.id,
      trailerId: '',
      tankId: '',
      startDate: '2026-12-22',
      endDate: '2026-12-24',
      reason: 'Gearbox Service',
      status: 'scheduled',
      notes: '',
    },
    {
      id: 'mnt_cal_cancelled',
      ownerId: 'u1',
      assetType: 'truck',
      truckId: targetRow.truck!.id,
      startDate: '2026-12-23',
      endDate: '2026-12-23',
      reason: 'Cancelled Plan',
      status: 'cancelled',
      notes: '',
    },
  ];

  const movements: TruckMovement[] = [
    {
      id: 'mov_cal_insp_pass',
      ownerId: 'u1',
      assetType: 'truck',
      truckId: targetRow.truck!.id,
      date: '2026-12-23',
      time: '09:00',
      movementType: 'PUSPAKOM',
      location: 'Senai',
      outcome: 'passed',
      linkedOrderRef: '',
      notes: '',
    },
    {
      id: 'mov_cal_trl_fail',
      ownerId: 'u1',
      assetType: 'trailer',
      truckId: '',
      trailerId: targetRow.trailer!.id,
      date: '2026-12-23',
      time: '14:00',
      movementType: 'Workshop',
      location: 'Pasir Gudang',
      outcome: 'failed',
      linkedOrderRef: '',
      notes: '',
    },
    {
      id: 'mov_cal_cancelled',
      ownerId: 'u1',
      assetType: 'tank',
      truckId: '',
      tankId: targetRow.tank!.id,
      date: '2026-12-23',
      time: '16:00',
      movementType: 'Tank Wash',
      location: 'PGW',
      outcome: 'cancelled',
      linkedOrderRef: '',
      notes: '',
    },
  ];

  const blockers = getRowBlockersOnDate({
    row: targetRow,
    dateIso: '2026-12-23',
    driverLeaves: [],
    maintenancePlans: plans,
    trainingBookings: [],
    truckMovements: movements,
  });

  assert.equal(blockers.maintenancePlans.length, 1);
  assert.equal(blockers.maintenancePlans[0].id, 'mnt_cal_trk');
  assert.equal(blockers.maintenanceLabel, 'REPAIR Gearbox Service');
  assert.equal(blockers.inspections.length, 2);
  assert.deepEqual(
    blockers.inspections.map((m) => m.id),
    ['mov_cal_insp_pass', 'mov_cal_trl_fail']
  );
  assert.equal(blockers.inspectionLabel, 'PUSPAKOM (Passed)');

  const dayAll = getCalendarMaintenanceAndInspectionsForDate({
    dateIso: '2026-12-23',
    maintenancePlans: plans,
    truckMovements: movements,
    filterTruckId: targetRow.truck!.id,
    trailers: seed.trailers,
    tanks: seed.tanks,
  });
  assert.equal(dayAll.maintenancePlans.length, 1);
  assert.equal(dayAll.inspections.length, 2);

  const otherTruck = rows.find((r) => r.truck && r.truck.id !== targetRow.truck!.id)!.truck!;
  const dayOther = getCalendarMaintenanceAndInspectionsForDate({
    dateIso: '2026-12-23',
    maintenancePlans: plans,
    truckMovements: movements,
    filterTruckId: otherTruck.id,
    trailers: seed.trailers,
    tanks: seed.tanks,
  });
  assert.equal(dayOther.maintenancePlans.length, 0);
  assert.equal(dayOther.inspections.length, 0);
});

test('formatOrderRouteTitle matches Share Daily format without product code or stop count', () => {
  const hypoOrder: TransportOrder = {
    ...baseOrder,
    id: 'ord_route_hypo',
    customerName: 'CAL',
    pickupLocation: 'CCM PGW',
    siteName: 'PCS (Jurong Island)',
    cargoType: 'Hypo',
    volumeTons: 24,
    stops: [
      {
        siteId: 's_pcs',
        siteName: 'PCS (Jurong Island)',
        customerName: 'CAL',
        volumeTons: 24,
      },
    ],
  };
  assert.equal(formatOrderRouteTitle(hypoOrder), 'cal-ccm pgw-pcs 24');

  const multiOrder: TransportOrder = {
    ...baseOrder,
    id: 'ord_route_multi',
    customerName: 'CAL',
    pickupLocation: 'PGW',
    siteName: 'CCPL + 1 more',
    cargoType: 'CSL',
    volumeTons: 24,
    stops: [
      { siteId: 's_1', siteName: 'CCPL', customerName: 'CAL', volumeTons: 20 },
      { siteId: 's_2', siteName: 'Penta', customerName: 'CAL', volumeTons: 4 },
    ],
  };
  assert.equal(formatOrderRouteTitle(multiOrder), 'cal-pgw-ccpl-penta 20+4');
  assert.ok(!formatOrderRouteTitle(multiOrder).includes('stop'));
  assert.ok(!/CSL/i.test(formatOrderRouteTitle(multiOrder)));

  const cargoOrder: TransportOrder = {
    ...baseOrder,
    id: 'ord_route_cargo',
    customerName: 'CAL',
    pickupLocation: 'PGW',
    siteName: 'Afton',
    cargoType: 'Cargo',
    cargoText: '5 Drums CL2',
    volumeTons: 0,
    stops: [
      {
        siteId: 's_afton',
        siteName: 'Afton',
        customerName: 'CAL',
        volumeTons: 0,
        cargoText: '5 Drums CL2',
      },
    ],
  };
  assert.equal(formatOrderRouteTitle(cargoOrder), 'cal-pgw-afton 5 drums cl2');
});

test('Public holiday lookup covers MY National + Johor + Selangor + SG only, and isSundayIso detects Sundays', () => {
  const nyd2026 = getPublicHolidayInfo('2026-01-01');
  assert.ok(nyd2026);
  assert.equal(nyd2026?.region, 'Selangor · SG');
  assert.ok(!nyd2026?.region.includes('Johor'));
  assert.equal(getPublicHolidayLabel('2026-01-01'), "PH · New Year's Day (Selangor · SG)");

  const christmas2026 = getPublicHolidayInfo('2026-12-25');
  assert.ok(christmas2026);
  assert.equal(christmas2026?.region, 'MY · SG');

  const johorHol = getPublicHolidayInfo('2027-07-11');
  assert.equal(johorHol?.region, 'Johor');

  const selangorHol = getPublicHolidayInfo('2027-12-11');
  assert.equal(selangorHol?.region, 'Selangor');

  assert.equal(getPublicHolidayInfo('2026-12-21'), null);

  // Statutory replacement holidays
  assert.ok(getPublicHolidayInfo('2026-02-02')?.name.includes('Replacement'));
  assert.ok(getPublicHolidayInfo('2026-03-23')?.name.includes('Replacement'));
  assert.ok(getPublicHolidayInfo('2027-06-08')?.name.includes('Replacement'));
  assert.ok(getPublicHolidayInfo('2027-07-12')?.name.includes('Replacement'));

  // Custom announced replacement holiday override
  const customHolidays = [
    {
      id: 'ch_1',
      dateIso: '2026-12-21',
      name: 'Special Announced Holiday',
      region: 'Johor',
      isReplacement: true,
    },
  ];
  const customHit = getPublicHolidayInfo('2026-12-21', customHolidays);
  assert.equal(customHit?.name, 'Special Announced Holiday (Replacement)');
  assert.equal(customHit?.isCustom, true);
  assert.equal(customHit?.isReplacement, true);
  assert.ok(getPublicHolidayLabel('2026-12-21', customHolidays)?.includes('Special Announced Holiday'));

  assert.equal(isSundayIso('2026-12-20'), true);
  assert.equal(isSundayIso('2026-12-21'), false);
});

test('Daily Driver Share Sheet formats header, compact plates, product order, relief drivers, and omits LTE numbers', () => {
  assert.equal(formatShareSheetDateHeader('2026-12-21'), 'MON 21/12');
  assert.equal(compactPlateForShare('JQT 4838'), 'JQT4838');

  const drvRegular: Driver = {
    ...drivers[0],
    id: 'drv_s1',
    name: 'Hishamuddin Bin Ali',
    mainTruckId: 'trk_s1',
  };
  const drvRelief: Driver = {
    ...drivers[0],
    id: 'drv_s2',
    name: 'Radzi Bin Ahmad',
    mainTruckId: 'trk_other',
  };
  const trk1: Truck = {
    ...trucks[0],
    id: 'trk_s1',
    plateNumber: 'JQT 4838',
    mainProduct: 'CSL',
  };
  const trk2: Truck = {
    ...trucks[0],
    id: 'trk_s2',
    plateNumber: 'JSJ 6838',
    mainProduct: 'CSL',
  };
  const trkHypo: Truck = {
    ...trucks[0],
    id: 'trk_s3',
    plateNumber: 'JUH 1238',
    mainProduct: 'HYPO',
  };

  const ordCsl: TransportOrder = {
    ...baseOrder,
    id: 'ord_sh_1',
    lteNumber: 'LTE-SECRET-999',
    customerName: 'CAL',
    pickupLocation: 'PGW',
    siteName: 'CCPL',
    cargoType: 'CSL',
    volumeTons: 24,
    deliveryDate: '2026-12-21',
    status: 'assigned',
    assignedDriverId: drvRegular.id,
    assignedTruckId: trk1.id,
    stops: [
      { siteId: 's1', siteName: 'CCPL', customerName: 'CAL', volumeTons: 20 },
      { siteId: 's2', siteName: 'CCPL', customerName: 'CAL', volumeTons: 4 },
    ],
    notes: '<12pm',
  };
  const ordRelief: TransportOrder = {
    ...baseOrder,
    id: 'ord_sh_2',
    lteNumber: 'LTE-SECRET-888',
    customerName: 'CAL',
    pickupLocation: 'PGW',
    siteName: 'Penta',
    cargoType: 'CSL',
    volumeTons: 20,
    deliveryDate: '2026-12-21',
    status: 'assigned',
    assignedDriverId: drvRelief.id,
    assignedTruckId: trk2.id,
    stops: [{ siteId: 's3', siteName: 'Penta', customerName: 'CAL', volumeTons: 20 }],
  };
  const ordHypo: TransportOrder = {
    ...baseOrder,
    id: 'ord_sh_3',
    lteNumber: 'LTE-SECRET-777',
    customerName: 'CAL',
    pickupLocation: 'PGW',
    siteName: 'Kranji',
    cargoType: 'Hypo',
    volumeTons: 24,
    collectionDate: '2026-12-20',
    deliveryDate: '2026-12-21',
    status: 'assigned',
    assignedDriverId: drvRegular.id,
    assignedTruckId: trkHypo.id,
    stops: [{ siteId: 's4', siteName: 'Kranji', customerName: 'CAL', volumeTons: 24 }],
  };

  const sheet = buildDailyShareSheetData({
    dateIso: '2026-12-21',
    orders: [ordHypo, ordCsl, ordRelief],
    trucks: [trk1, trk2, trkHypo],
    drivers: [drvRegular, drvRelief],
  });

  assert.equal(sheet.dateHeader, 'MON 21/12');
  assert.deepEqual(
    sheet.groups.map((g) => g.product),
    ['CSL', 'HYPO']
  );
  assert.equal(sheet.totalRows, 3);
  const cslRows = sheet.groups[0].rows;
  const reliefRow = cslRows.find((r) => r.plate === 'JSJ6838');
  assert.ok(reliefRow);
  assert.equal(reliefRow?.isRelief, true);
  assert.equal(reliefRow?.driver, 'radzi');
  const regRow = cslRows.find((r) => r.plate === 'JQT4838');
  assert.equal(regRow?.isRelief, false);
  assert.ok(regRow?.summary.includes('<12pm'));
  assert.ok(regRow?.summary.includes('20+4'));

  const text = formatDailyShareSheetText(sheet);
  assert.ok(text.includes('MON 21/12'));
  assert.ok(text.includes('*CSL*'));
  assert.ok(text.includes('*HYPO*'));
  assert.ok(text.includes('radzi (relief)'));
  assert.ok(!text.includes('LTE-SECRET'));
});

test('createDefaultDeliveryAreas seeds editable custom areas and buildAreaOptionGroups respects includeBuiltIns=false', () => {
  const seededAreas = createDefaultDeliveryAreas('user_1');
  assert.ok(seededAreas.length > 0);
  assert.ok(seededAreas.every((a) => a.ownerId === 'user_1' && a.name.length > 0 && a.id.length > 0));

  const emptyGroups = buildAreaOptionGroups([], false);
  assert.equal(emptyGroups.length, 0);

  const customOnly = buildAreaOptionGroups(seededAreas.slice(0, 2), false);
  const totalCount = customOnly.reduce((sum, g) => sum + g.options.length, 0);
  assert.equal(totalCount, 2);
});

test('getDefaultTonsForProduct returns 24 for CSL/HYPO, 25 for HCL/KOH/H2SO4, and 0 for CARGO', () => {
  assert.equal(getDefaultTonsForProduct('CSL'), 24);
  assert.equal(getDefaultTonsForProduct('Hypo'), 24);
  assert.equal(getDefaultTonsForProduct('HYPO'), 24);
  assert.equal(getDefaultTonsForProduct('HCL'), 25);
  assert.equal(getDefaultTonsForProduct('KOH'), 25);
  assert.equal(getDefaultTonsForProduct('H2SO4'), 25);
  assert.equal(getDefaultTonsForProduct('CARGO'), 0);
  assert.equal(getDefaultTonsForProduct('PAC-10'), 18);
});

test('LTE sharing, suffix labels, trip continuation on move, and new LTE on swap away from shared trip', () => {
  assert.deepEqual(parseLteParts('46501-2'), {
    raw: '46501-2',
    prefix: '',
    baseNum: 46501,
    baseKey: '46501',
    suffix: 2,
  });
  assert.equal(getStopLteLabel('46500', 0, 1), '46500');
  assert.equal(getStopLteLabel('46500', 0, 2), '46500-1');
  assert.equal(getStopLteLabel('46500', 1, 2), '46500-2');

  // getNextLteNumber treats suffixed 46501-2 as base 46501 -> next fresh is 46502
  assert.equal(
    getNextLteNumber([
      { lteNumber: '46501-1' },
      { lteNumber: '46501-2' },
    ]),
    '46502'
  );

  const ordTrip1: TransportOrder = {
    ...baseOrder,
    id: 'ord_trip_1',
    lteNumber: '46501',
    customerName: 'CAL',
    deliveryDate: '2026-12-22',
    status: 'assigned',
    assignedDriverId: 'drv_1',
    assignedTruckId: 'trk_jqt',
    stops: [{ siteId: 's1', siteName: 'Backtank', customerName: 'CAL', volumeTons: 18 }],
  };

  // Suggesting LTE for same truck & day continues trip base -> 46501-2
  assert.equal(
    suggestTripLteNumber([ordTrip1], {
      deliveryDate: '2026-12-22',
      driverId: 'drv_1',
      truckId: 'trk_jqt',
    }),
    '46501-2'
  );
  // Suggesting LTE for different truck/day gets fresh base -> 46502
  assert.equal(
    suggestTripLteNumber([ordTrip1], {
      deliveryDate: '2026-12-22',
      driverId: 'drv_2',
      truckId: 'trk_other',
    }),
    '46502'
  );

  // Promoting unsuffixed sibling when adding 46501-2
  const promote = computePromoteSiblingsLtePatches([ordTrip1], '46501-2');
  assert.deepEqual(promote, [{ orderId: 'ord_trip_1', lteNumber: '46501-1' }]);

  const ordOther: TransportOrder = {
    ...baseOrder,
    id: 'ord_other',
    lteNumber: '46502',
    customerName: 'CCM',
    deliveryDate: '2026-12-22',
    status: 'assigned',
    assignedDriverId: 'drv_2',
    assignedTruckId: 'trk_other',
    stops: [{ siteId: 's2', siteName: 'Backtank', customerName: 'CCM', volumeTons: 18 }],
  };

  // Moving ordOther onto JQT4838 on 22/12 continues 46501 -> promotes ordTrip1 to 46501-1 and gives ordOther 46501-2
  const moveIntoTrip = computeMoveOrderLteChanges({
    order: ordOther,
    allOrders: [ordTrip1, ordOther],
    nextDeliveryDate: '2026-12-22',
    nextDriverId: 'drv_1',
    nextTruckId: 'trk_jqt',
  });
  assert.equal(moveIntoTrip.lteNumber, '46501-2');
  assert.deepEqual(moveIntoTrip.extraUpdates, [{ orderId: 'ord_trip_1', lteNumber: '46501-1' }]);

  // Moving ordTrip1b away from shared trip to empty cell assigns new base LTE -> 46502
  const ordTrip1a: TransportOrder = { ...ordTrip1, lteNumber: '46501-1' };
  const ordTrip1b: TransportOrder = {
    ...ordTrip1,
    id: 'ord_trip_1b',
    lteNumber: '46501-2',
    customerName: 'CCM',
  };
  const moveAway = computeMoveOrderLteChanges({
    order: ordTrip1b,
    allOrders: [ordTrip1a, ordTrip1b],
    nextDeliveryDate: '2026-12-23',
    nextDriverId: 'drv_3',
    nextTruckId: 'trk_free',
  });
  assert.equal(moveAway.lteNumber, '46502');
  assert.equal(moveAway.extraUpdates.length, 0);

  // Swapping ordTrip1b away from shared trip with solo order ordSolo (46505) on empty cell:
  // ordTrip1b leaves sibling ordTrip1a behind -> gets new LTE 46506
  // ordSolo moves into ordTrip1a's cell on 22/12 -> continues 46501 -> 46501-2
  const ordSolo: TransportOrder = {
    ...baseOrder,
    id: 'ord_solo',
    lteNumber: '46505',
    deliveryDate: '2026-12-24',
    status: 'assigned',
    assignedDriverId: 'drv_9',
    assignedTruckId: 'trk_solo',
    stops: [{ siteId: 's3', siteName: 'Solo', customerName: 'CAL', volumeTons: 24 }],
  };
  const swapRes = computeSwapOrdersLteChanges({
    orderA: ordTrip1b,
    orderB: ordSolo,
    allOrders: [ordTrip1a, ordTrip1b, ordSolo],
    nextA: { deliveryDate: '2026-12-24', driverId: 'drv_9', truckId: 'trk_solo' },
    nextB: { deliveryDate: '2026-12-22', driverId: 'drv_1', truckId: 'trk_jqt' },
  });
  assert.equal(swapRes.lteA, '46506');
  assert.equal(swapRes.lteB, '46501-2');
});

test('Calendar movement/maintenance labels omit prefixes and PLANNED, shorten workshops without area, and Daily Share Sheet includes fleet activities', () => {
  const workshops = [
    {
      id: 'wrk_pg',
      ownerId: 'u1',
      name: 'Pasir Gudang Fleet Workshop',
      address: 'Lot 42',
      location: 'Pasir Gudang',
    },
    {
      id: 'wrk_tyre',
      ownerId: 'u1',
      name: 'Senai Heavy Truck Tyre & Alignment',
      address: 'No. 18',
      location: 'Senai',
    },
    {
      id: 'wrk_custom',
      ownerId: 'u1',
      name: 'Ah Seng Motor Sdn Bhd',
      shortName: 'Ah Seng',
      address: 'No. 9',
      location: 'Johor Bahru',
    },
  ];

  assert.equal(
    formatWorkshopShortName('Pasir Gudang Fleet Workshop (Pasir Gudang)', 'Pasir Gudang'),
    'Fleet'
  );
  assert.equal(
    formatWorkshopShortName('Ah Seng Motor Sdn Bhd (Johor Bahru)', 'Johor Bahru'),
    'Ah Seng Motor'
  );
  assert.equal(
    formatWorkshopShortName('Senai Heavy Truck Tyre & Alignment (Senai)', 'Senai'),
    'Tyre'
  );

  assert.equal(
    formatTruckMovementCalendarLabel(
      {
        movementType: 'PUSPAKOM',
        workshopId: '',
        location: 'PUSPAKOM Pasir Gudang (Pasir Gudang)',
      },
      workshops
    ),
    'PUSPAKOM'
  );
  assert.equal(
    formatTruckMovementCalendarLabel(
      {
        movementType: 'Workshop',
        workshopId: 'wrk_pg',
        location: 'Pasir Gudang Fleet Workshop (Pasir Gudang)',
      },
      workshops
    ),
    'REPAIR Fleet'
  );
  assert.equal(
    formatTruckMovementCalendarLabel(
      {
        movementType: 'Tyre Shop',
        workshopId: 'wrk_tyre',
        location: 'Senai Heavy Truck Tyre & Alignment (Senai)',
      },
      workshops
    ),
    'REPAIR Tyre'
  );
  assert.equal(
    formatTruckMovementCalendarLabel(
      {
        movementType: 'Workshop',
        workshopId: 'wrk_custom',
        location: 'Ah Seng Motor Sdn Bhd (Johor Bahru)',
      },
      workshops
    ),
    'REPAIR Ah Seng'
  );
  assert.equal(isInspectionMovement({ movementType: 'PUSPAKOM' }), true);
  assert.equal(isInspectionMovement({ movementType: 'JPJ Inspection' }), true);
  assert.equal(isInspectionMovement({ movementType: 'Workshop' }), false);
  assert.equal(isInspectionMovement({ movementType: 'Tyre Shop' }), false);
  assert.equal(
    formatMaintenanceCalendarLabel({ reason: 'MAINT · Planned Gearbox Service' }),
    'REPAIR Gearbox Service'
  );
  assert.equal(
    formatMaintenanceCalendarLabel({ reason: 'Repair brake valve' }),
    'REPAIR brake valve'
  );

  const seed = createLocalSeedDataset('u1');
  const drv = seed.drivers.find((d) => d.mainTruckId)!;
  const trk = seed.trucks.find((t) => t.id === drv.mainTruckId)!;
  const share = buildDailyShareSheetData({
    dateIso: '2026-12-22',
    orders: [],
    trucks: [trk],
    drivers: [drv],
    workshops,
    truckMovements: [
      {
        id: 'm1',
        ownerId: 'u1',
        assetType: 'truck',
        truckId: trk.id,
        workshopId: '',
        date: '2026-12-22',
        time: '17:00',
        movementType: 'PUSPAKOM',
        location: 'PUSPAKOM Pasir Gudang (Pasir Gudang)',
        outcome: 'planned',
        linkedOrderRef: '',
        notes: '',
      },
      {
        id: 'm2',
        ownerId: 'u1',
        assetType: 'truck',
        truckId: trk.id,
        workshopId: 'wrk_pg',
        date: '2026-12-22',
        time: '09:00',
        movementType: 'Workshop',
        location: 'Pasir Gudang Fleet Workshop (Pasir Gudang)',
        outcome: 'planned',
        linkedOrderRef: '',
        notes: '',
      },
    ],
    maintenancePlans: [
      {
        id: 'mp1',
        ownerId: 'u1',
        assetType: 'truck',
        truckId: trk.id,
        startDate: '2026-12-22',
        endDate: '2026-12-22',
        reason: 'Brake service',
        status: 'scheduled',
        notes: '',
      },
    ],
    trainingBookings: [
      {
        id: 'tb1',
        ownerId: 'u1',
        driverId: drv.id,
        truckId: trk.id,
        trainingType: 'SIC Safety',
        startDate: '2026-12-22',
        endDate: '2026-12-22',
        time: '08:30',
        location: 'PGW',
        status: 'scheduled',
        notes: '',
      },
    ],
  });

  assert.equal(share.activities.length, 1);
  assert.equal(
    share.activities[0].summary,
    'PUSPAKOM 17:00, REPAIR Fleet, REPAIR Brake service, TRAINING SIC Safety 08:30'
  );
  const text = formatDailyShareSheetText(share);
  assert.ok(text.includes('*INSPECTION / WORKSHOP / TRAINING*'));
  assert.ok(
    text.includes('PUSPAKOM 17:00, REPAIR Fleet, REPAIR Brake service, TRAINING SIC Safety 08:30')
  );
  assert.ok(!text.includes('REPAIR Fleet 09:00'));
  assert.ok(!/planned/i.test(text));
  assert.ok(!text.includes('INSP ·'));
  assert.ok(!text.includes('MAINT ·'));

  // Leave label shows HR notes / MC Ref directly without leave/MC type
  const rows = buildFleetScheduleRows({
    drivers: [drv],
    trucks: [trk],
    trailers: seed.trailers,
    tanks: seed.tanks,
    vehicleExpiryRecords: seed.vehicleExpiryRecords,
    products: seed.products,
  });
  const drvRow = rows.find((r) => r.driver?.id === drv.id)!;
  const leaveBlockers = getRowBlockersOnDate({
    row: drvRow,
    dateIso: '2026-12-22',
    driverLeaves: [
      {
        id: 'lv_notes',
        ownerId: 'u1',
        driverId: drv.id,
        leaveType: 'mc',
        startDate: '2026-12-22',
        endDate: '2026-12-22',
        notes: 'MC Clinic A',
      },
    ],
    maintenancePlans: [],
    trainingBookings: [],
    truckMovements: [],
  });
  assert.equal(leaveBlockers.leaveLabel, 'MC Clinic A');
  assert.ok(!leaveBlockers.leaveLabel.includes('CUTI ·'));

  const emptyNoteBlockers = getRowBlockersOnDate({
    row: drvRow,
    dateIso: '2026-12-22',
    driverLeaves: [
      {
        id: 'lv_empty',
        ownerId: 'u1',
        driverId: drv.id,
        leaveType: 'annual_leave',
        startDate: '2026-12-22',
        endDate: '2026-12-22',
        notes: '',
      },
    ],
    maintenancePlans: [],
    trainingBookings: [],
    truckMovements: [],
  });
  assert.equal(emptyNoteBlockers.leaveLabel, 'CUTI');
});

test('getEffectiveSicCatalog excludes deleted/hidden built-in SIC trainings and restores them when unhidden', () => {
  const baseline = getEffectiveSicCatalog([]);
  assert.ok(baseline.some((s) => s.key === 'UMC'));

  const withHidden = getEffectiveSicCatalog([
    {
      id: 'UMC',
      ownerId: 'u1',
      key: 'UMC',
      label: 'UMC',
      dateType: 'exp',
      notes: '',
      hidden: true,
    },
    {
      id: 'PETRONAS_KERTEH',
      ownerId: 'u1',
      key: 'PETRONAS_KERTEH',
      label: 'Petronas Kerteh',
      dateType: 'exp',
      notes: '',
      hidden: false,
    },
  ]);
  assert.ok(!withHidden.some((s) => s.key === 'UMC'));
  assert.ok(withHidden.some((s) => s.key === 'PETRONAS_KERTEH'));

  const restored = getEffectiveSicCatalog([
    {
      id: 'UMC',
      ownerId: 'u1',
      key: 'UMC',
      label: 'UMC',
      dateType: 'exp',
      notes: '',
      hidden: false,
    },
  ]);
  assert.ok(restored.some((s) => s.key === 'UMC'));
});
test('Driver SIC add, filter-available, edit, and delete helpers manage only assigned SICs cleanly', () => {
  const catalog = [
    { key: 'UMC', label: 'UMC', dateType: 'exp' as const, notes: '' },
    { key: 'TMKCB', label: 'TMKCB', dateType: 'exp' as const, notes: '' },
    { key: 'LOTTE', label: 'Lotte Chemical', dateType: 'attd' as const, notes: '' },
  ];

  let trainings: Record<string, string> = {};
  assert.equal(getAvailableDriverSicSpecs(trainings, catalog).length, 3);
  assert.equal(buildDriverSicEntries(trainings, catalog, '2026-12-21').length, 0);

  // Add UMC & Lotte
  trainings = upsertDriverSicTraining(trainings, 'UMC', '2026-12-10');
  trainings = upsertDriverSicTraining(trainings, 'LOTTE', '2025-06-01');
  const availableAfterAdd = getAvailableDriverSicSpecs(trainings, catalog);
  assert.deepEqual(
    availableAfterAdd.map((s) => s.key),
    ['TMKCB']
  );

  const entries = buildDriverSicEntries(trainings, catalog, '2026-12-21');
  assert.equal(entries.length, 2);
  assert.equal(entries[0].key, 'LOTTE');
  assert.equal(entries[0].status, 'attended');
  assert.equal(entries[1].key, 'UMC');
  assert.equal(entries[1].status, 'expired');

  // Edit UMC expiry date
  trainings = upsertDriverSicTraining(trainings, 'UMC', '2027-06-30');
  const afterEdit = buildDriverSicEntries(trainings, catalog, '2026-12-21');
  assert.equal(afterEdit.find((e) => e.key === 'UMC')?.date, '2027-06-30');
  assert.equal(afterEdit.find((e) => e.key === 'UMC')?.status, 'valid');

  // Delete LOTTE
  trainings = removeDriverSicTraining(trainings, 'LOTTE');
  assert.deepEqual(Object.keys(trainings), ['UMC']);
  assert.deepEqual(
    getAvailableDriverSicSpecs(trainings, catalog).map((s) => s.key),
    ['LOTTE', 'TMKCB']
  );
});

test('groupCollectionPointsByArea orders Malaysia states first, then Singapore, then Other', () => {
  const seed = createLocalSeedDataset('u1', 'ws1');
  const points: CollectionPoint[] = [
    ...seed.collectionPoints,
    {
      id: 'cp_tuas',
      ownerId: 'u1',
      workspaceId: 'ws1',
      name: 'Tuas Terminal',
      zone: 'Tuas',
      sicNeeded: false,
      sicTrainingKey: '',
      requiresHazmat: false,
      notes: '',
    },
    {
      id: 'cp_kerteh',
      ownerId: 'u1',
      workspaceId: 'ws1',
      name: 'Kerteh Depot',
      zone: 'Kerteh',
      sicNeeded: false,
      sicTrainingKey: '',
      requiresHazmat: true,
      notes: '',
    },
    {
      id: 'cp_senai_empty_zone',
      ownerId: 'u1',
      workspaceId: 'ws1',
      name: 'Senai Hub',
      zone: '',
      sicNeeded: false,
      sicTrainingKey: '',
      requiresHazmat: false,
      notes: '',
    },
  ];

  const grouped = groupCollectionPointsByArea(points);
  const countries = grouped.map((g) => g.country);
  const firstSgIdx = countries.indexOf('Singapore');
  const lastMyIdx = countries.lastIndexOf('Malaysia');
  assert.ok(lastMyIdx >= 0 && firstSgIdx > lastMyIdx);

  // Within Malaysia, Johor appears before Selangor and Terengganu
  const johorIdx = grouped.findIndex((g) => g.country === 'Malaysia' && g.state === 'Johor');
  const selangorIdx = grouped.findIndex((g) => g.country === 'Malaysia' && g.state === 'Selangor');
  const terengganuIdx = grouped.findIndex((g) => g.country === 'Malaysia' && g.state === 'Terengganu');
  assert.ok(johorIdx >= 0 && selangorIdx > johorIdx && terengganuIdx > selangorIdx);

  // Items inside Pasir Gudang group sorted alphabetically
  const pgGroup = grouped.find((g) => g.areaName.toLowerCase() === 'pasir gudang');
  assert.deepEqual(
    pgGroup?.collectionPoints.map((c) => c.name),
    ['CCM / PGW', 'Pasir Gudang Terminal']
  );

  // Empty zone falls back to name classification (Senai Hub -> Johor)
  const senaiHubGroup = grouped.find((g) =>
    g.collectionPoints.some((c) => c.id === 'cp_senai_empty_zone')
  );
  assert.equal(senaiHubGroup?.country, 'Malaysia');
  assert.equal(senaiHubGroup?.state, 'Johor');
});

test('Monsanto delivery exclusively requires T/JA1391(S) and its mounted tank, and blocks them from non-Monsanto orders', () => {
  const monsantoSite: CustomerSite = {
    id: 'site_monsanto',
    ownerId: 'user_1',
    name: 'Monsanto Pasir Gudang Plant',
    customerName: 'Monsanto Malaysia',
    zone: 'Pasir Gudang',
    sicNeeded: false,
    sicTrainingKey: '',
    requiresHazmat: true,
    notes: '',
  };

  const trk1: Truck = {
    id: 'trk_m1',
    ownerId: 'user_1',
    plateNumber: 'JVA 1001',
    model: 'Volvo FH16',
    truckClass: 'prime_mover',
    mainProduct: 'CSL',
    status: 'available',
    homeDepot: 'Pasir Gudang',
  };
  const trk2: Truck = {
    id: 'trk_m2',
    ownerId: 'user_1',
    plateNumber: 'JVA 1002',
    model: 'Scania R500',
    truckClass: 'prime_mover',
    mainProduct: 'CSL',
    status: 'available',
    homeDepot: 'Pasir Gudang',
  };

  const drv1: DriverRecordView = {
    ...drivers[0],
    id: 'drv_m1',
    name: 'Ahmad Razak',
    mainTruckId: trk1.id,
  };
  const drv2: DriverRecordView = {
    ...drivers[0],
    id: 'drv_m2',
    name: 'Bala Subramaniam',
    mainTruckId: trk2.id,
  };

  const otherTrailer: Trailer = {
    id: 'trl_other',
    ownerId: 'user_1',
    trailerCode: 'T/JA 5198',
    chassisType: 'iso_20ft',
    mainTruckId: trk1.id,
    status: 'available',
    homeDepot: 'Pasir Gudang',
  };
  const plain1391Trailer: Trailer = {
    id: 'trl_1391_plain',
    ownerId: 'user_1',
    trailerCode: 'T/JA 1391',
    chassisType: 'iso_20ft',
    mainTruckId: '',
    status: 'available',
    homeDepot: 'Pasir Gudang',
  };
  const monsantoTrailer: Trailer = {
    id: 'trl_1391s',
    ownerId: 'user_1',
    trailerCode: 'T/JA1391(S)',
    chassisType: 'iso_20ft',
    mainTruckId: trk2.id,
    status: 'available',
    homeDepot: 'Pasir Gudang',
  };

  const otherTank: Tank = {
    id: 'tnk_other',
    ownerId: 'user_1',
    tankCode: 'TNK-5198',
    product: 'CSL',
    capacityLiters: 24000,
    cleanStatus: 'clean',
    inspectionExpiry: '2028-12-31',
    currentTrailerId: otherTrailer.id,
  };
  const monsantoTank: Tank = {
    id: 'tnk_1391s',
    ownerId: 'user_1',
    tankCode: 'TNK-1391S',
    product: 'CSL',
    capacityLiters: 24000,
    cleanStatus: 'clean',
    inspectionExpiry: '2028-12-31',
    currentTrailerId: monsantoTrailer.id,
  };
  const spareUnmountedTank: Tank = {
    id: 'tnk_spare',
    ownerId: 'user_1',
    tankCode: 'TNK-SPARE',
    product: 'CSL',
    capacityLiters: 24000,
    cleanStatus: 'clean',
    inspectionExpiry: '2028-12-31',
    currentTrailerId: '',
  };

  const testTrailers = [otherTrailer, plain1391Trailer, monsantoTrailer];
  const testTanks = [otherTank, monsantoTank, spareUnmountedTank];
  const testTrucks = [trk1, trk2];
  const testDrivers = [drv1, drv2];

  // Prefers exact T/JA1391(S) over plain T/JA 1391 when both exist
  assert.equal(findMonsantoReservedTrailer(testTrailers)?.id, monsantoTrailer.id);
  assert.equal(findMonsantoReservedTank(testTanks, testTrailers)?.id, monsantoTank.id);
  // Falls back to T/JA 1391 if (S) variant doesn't exist
  assert.equal(
    findMonsantoReservedTrailer([otherTrailer, plain1391Trailer])?.id,
    plain1391Trailer.id
  );

  const monsantoOrder: TransportOrder = {
    ...baseOrder,
    id: 'ord_monsanto',
    lteNumber: 'LTE-9001',
    customerName: 'Monsanto',
    siteId: monsantoSite.id,
    siteName: monsantoSite.name,
    stops: [
      {
        siteId: monsantoSite.id,
        siteName: monsantoSite.name,
        customerName: 'Monsanto Malaysia',
        volumeTons: 18,
      },
    ],
  };

  assert.equal(isMonsantoDeliveryOrder(monsantoOrder, [monsantoSite]), true);
  assert.equal(isMonsantoDeliveryOrder(baseOrder, [chevronSite]), false);

  // 1. Auto-match for Monsanto ONLY yields T/JA1391(S) + TNK-1391S; other trailers & tanks are disqualified
  const monsantoAnalysis = analyzeOrderAssignments(
    monsantoOrder,
    [monsantoSite, chevronSite],
    testDrivers,
    testTrucks,
    testTrailers,
    testTanks,
    [],
    [],
    [],
    defaultProducts,
    collectionPoints
  );
  assert.equal(monsantoAnalysis.isMonsantoDelivery, true);
  assert.ok(monsantoAnalysis.candidates.length > 0);
  assert.ok(
    monsantoAnalysis.candidates.every(
      (c) => c.trailer?.id === monsantoTrailer.id && c.tank?.id === monsantoTank.id
    )
  );
  assert.equal(
    monsantoAnalysis.disqualified.some(
      (d) =>
        d.assetType === 'trailer' &&
        d.id === otherTrailer.id &&
        d.reasons.some((r) => r.includes('T/JA1391(S)'))
    ),
    true
  );
  assert.equal(
    monsantoAnalysis.disqualified.some(
      (d) =>
        d.assetType === 'tank' &&
        d.id === otherTank.id &&
        d.reasons.some((r) => r.includes('TNK-1391S'))
    ),
    true
  );

  // 2. Manual assignment on Monsanto rejects wrong trailer/tank with non-overridable hardBlockers
  const badMonsantoManual = evaluateManualAssignment({
    order: monsantoOrder,
    analysis: monsantoAnalysis,
    driver: drv1,
    truck: trk1,
    trailer: otherTrailer,
    tank: otherTank,
    sites: [monsantoSite],
    drivers: testDrivers,
    trucks: testTrucks,
    trailers: testTrailers,
    tanks: testTanks,
    allOrders: [],
    products: defaultProducts,
    collectionPoints,
  });
  assert.equal(badMonsantoManual.eligible, false);
  assert.ok(badMonsantoManual.hardBlockers.length >= 2);

  // Good Monsanto manual assignment with reserved trailer & its mounted tank succeeds (even with alternate prime mover)
  const goodMonsantoManual = evaluateManualAssignment({
    order: monsantoOrder,
    analysis: monsantoAnalysis,
    driver: drv1,
    truck: trk1,
    trailer: monsantoTrailer,
    tank: monsantoTank,
    sites: [monsantoSite],
    drivers: testDrivers,
    trucks: testTrucks,
    trailers: testTrailers,
    tanks: testTanks,
    allOrders: [],
    products: defaultProducts,
    collectionPoints,
  });
  assert.equal(goodMonsantoManual.eligible, true);
  assert.equal(goodMonsantoManual.hardBlockers.length, 0);

  // 3. Non-Monsanto order MUST disqualify T/JA1391(S) and its mounted tank
  const nonMonsantoAnalysis = analyzeOrderAssignments(
    baseOrder,
    [monsantoSite, chevronSite],
    testDrivers,
    testTrucks,
    testTrailers,
    testTanks,
    [],
    [],
    [],
    defaultProducts,
    collectionPoints
  );
  assert.equal(nonMonsantoAnalysis.isMonsantoDelivery, false);
  assert.ok(nonMonsantoAnalysis.candidates.length > 0);
  assert.equal(
    nonMonsantoAnalysis.candidates.some(
      (c) => c.trailer?.id === monsantoTrailer.id || c.tank?.id === monsantoTank.id
    ),
    false
  );
  assert.equal(
    nonMonsantoAnalysis.disqualified.some(
      (d) =>
        d.assetType === 'trailer' &&
        d.id === monsantoTrailer.id &&
        d.reasons.some((r) => r.toLowerCase().includes('monsanto'))
    ),
    true
  );
  assert.equal(
    nonMonsantoAnalysis.disqualified.some(
      (d) =>
        d.assetType === 'tank' &&
        d.id === monsantoTank.id &&
        d.reasons.some((r) => r.toLowerCase().includes('monsanto'))
    ),
    true
  );

  // Trying to manually force T/JA1391(S) onto a non-Monsanto order produces hardBlockers
  const forcedReservedOnOther = evaluateManualAssignment({
    order: baseOrder,
    analysis: nonMonsantoAnalysis,
    driver: drv2,
    truck: trk2,
    trailer: monsantoTrailer,
    tank: monsantoTank,
    sites: [chevronSite],
    drivers: testDrivers,
    trucks: testTrucks,
    trailers: testTrailers,
    tanks: testTanks,
    allOrders: [],
    products: defaultProducts,
    collectionPoints,
  });
  assert.equal(forcedReservedOnOther.eligible, false);
  assert.ok(forcedReservedOnOther.hardBlockers.length >= 2);

  // 4. If no tank is mounted on T/JA1391(S), Monsanto order must not fall back to spare unmounted tank
  const noMountedTankList = testTanks.map((t) =>
    t.id === monsantoTank.id ? { ...t, currentTrailerId: '' } : t
  );
  const unmountedAnalysis = analyzeOrderAssignments(
    monsantoOrder,
    [monsantoSite],
    testDrivers,
    testTrucks,
    testTrailers,
    noMountedTankList,
    [],
    [],
    [],
    defaultProducts,
    collectionPoints
  );
  assert.equal(unmountedAnalysis.candidates.length, 0);

  // 5. Dynamic tank remounting moves reservation onto the newly mounted tank
  const remountedTanks: Tank[] = [
    { ...otherTank, currentTrailerId: monsantoTrailer.id },
    { ...monsantoTank, currentTrailerId: otherTrailer.id },
  ];
  const complianceCheck = checkMonsantoReservationCompliance({
    order: baseOrder,
    sites: [chevronSite],
    trailer: otherTrailer,
    tank: remountedTanks[1],
    trailers: testTrailers,
    tanks: remountedTanks,
  });
  // Old tank moved off T/JA1391(S) is now allowed on non-Monsanto; new tank on T/JA1391(S) is reserved
  assert.equal(complianceCheck.blockers.length, 0);
  const remountedBlockedCheck = checkMonsantoReservationCompliance({
    order: baseOrder,
    sites: [chevronSite],
    trailer: otherTrailer,
    tank: remountedTanks[0],
    trailers: testTrailers,
    tanks: remountedTanks,
  });
  assert.equal(remountedBlockedCheck.blockers.length, 1);
});

test('Monsanto site repeat helper identifies Monsanto sites regardless of casing', () => {
  assert.equal(isMonsantoSite({ name: 'Monsanto Tuas', customerName: 'Monsanto' }), true);
  assert.equal(isMonsantoSite({ name: 'Tuas Plant 2', customerName: 'MONSANTO SG' }), true);
  assert.equal(isMonsantoSite({ name: 'Chevron Jurong', customerName: 'Chevron' }), false);
  assert.equal(isMonsantoSite(null), false);
});

test('PUSPAKOM vs repair workshop rules sort alphabetically, lock PUSPAKOM to Tg Langsat, and exclude it from repair lists', () => {
  const workshops = [
    { id: 'w3', name: 'Zeta Truck Repair', location: 'Senai' },
    { id: 'w2', name: 'PUSPAKOM Tg Langsat', location: 'Pasir Gudang' },
    { id: 'w1', name: 'Ah Seng Motor', location: 'Pasir Gudang' },
    { id: 'w4', name: 'Bintang Tyre Centre', location: 'Johor Bahru' },
  ];

  assert.equal(isPuspakomMovementType('PUSPAKOM'), true);
  assert.equal(isPuspakomMovementType('PUSPAKOM Inspection'), true);
  assert.equal(isPuspakomMovementType('Workshop'), false);
  assert.equal(isPuspakomMovementType('Repair'), false);

  assert.equal(isPuspakomTgLangsatWorkshop(workshops[1]), true);
  assert.equal(
    isPuspakomTgLangsatWorkshop({ name: 'PUSPAKOM', location: 'Tanjung Langsat' }),
    true
  );
  assert.equal(isPuspakomTgLangsatWorkshop(workshops[2]), false);

  const sorted = sortWorkshopsAlphabetically(workshops);
  assert.deepEqual(
    sorted.map((w) => w.name),
    ['Ah Seng Motor', 'Bintang Tyre Centre', 'PUSPAKOM Tg Langsat', 'Zeta Truck Repair']
  );

  assert.equal(findPuspakomTgLangsatWorkshop(workshops)?.id, 'w2');

  const puspakomChoices = getAvailableWorkshopsForMovementType(workshops, 'PUSPAKOM');
  assert.deepEqual(
    puspakomChoices.map((w) => w.name),
    ['PUSPAKOM Tg Langsat']
  );

  const repairChoices = getAvailableWorkshopsForMovementType(workshops, 'Workshop');
  assert.deepEqual(
    repairChoices.map((w) => w.name),
    ['Ah Seng Motor', 'Bintang Tyre Centre', 'Zeta Truck Repair']
  );
});

test('computePromoteSiblingsLtePatches skips completed and cancelled orders', () => {
  const baseOrder: TransportOrder = {
    id: 'o1',
    ownerId: 'u1',
    lteNumber: '46501',
    customerName: 'Test Co',
    pickupLocation: 'PG',
    siteId: 's1',
    siteName: 'Site 1',
    stops: [{ siteId: 's1', siteName: 'Site 1', volumeTons: 25 }],
    cargoType: 'SBE',
    volumeTons: 25,
    collectionDate: '2026-12-22',
    deliveryDate: '2026-12-22',
    status: 'completed',
    assignedDriverId: 'd1',
    assignedTruckId: 't1',
    assignedTrailerId: '',
    assignedTankId: '',
    assignmentScore: 100,
    assignmentNotes: '',
    notes: '',
  };

  const completedSiblingPatches = computePromoteSiblingsLtePatches(
    [baseOrder],
    '46501-2',
    'o2'
  );
  assert.equal(completedSiblingPatches.length, 0);

  const activeSiblingPatches = computePromoteSiblingsLtePatches(
    [{ ...baseOrder, status: 'assigned' }],
    '46501-2',
    'o2'
  );
  assert.deepEqual(activeSiblingPatches, [{ orderId: 'o1', lteNumber: '46501-1' }]);
});

test('Daily Share Sheet places trailer movements and maintenance under their main coupled truck', () => {
  const seed = createLocalSeedDataset('u1');
  const truck = { ...seed.trucks[0], id: 'trk_main', plateNumber: 'JSJ 6838' };
  const driver = { ...seed.drivers[0], id: 'drv_main', name: 'ALI BIN ABU', mainTruckId: truck.id };
  const trailer = {
    ...seed.trailers[0],
    id: 'trl_coupled',
    trailerCode: 'T/JA1391(S)',
    mainTruckId: truck.id,
  };
  const orphanTrailer = {
    ...seed.trailers[0],
    id: 'trl_orphan',
    trailerCode: 'T/XX9999',
    mainTruckId: '',
  };

  const share = buildDailyShareSheetData({
    dateIso: '2026-12-22',
    orders: [],
    trucks: [truck],
    drivers: [driver],
    trailers: [trailer, orphanTrailer],
    includeActivities: true,
    workshops: [{ id: 'w1', ownerId: 'u1', name: 'Ah Seng Motor', location: 'Senai', address: '' }],
    truckMovements: [
      {
        id: 'mov_trl',
        ownerId: 'u1',
        assetType: 'trailer',
        truckId: '',
        trailerId: trailer.id,
        workshopId: 'w1',
        date: '2026-12-22',
        time: '',
        movementType: 'Workshop',
        location: 'Ah Seng Motor (Senai)',
        outcome: 'planned',
        linkedOrderRef: '',
        notes: '',
      },
      {
        id: 'mov_orphan',
        ownerId: 'u1',
        assetType: 'trailer',
        truckId: '',
        trailerId: orphanTrailer.id,
        workshopId: 'w1',
        date: '2026-12-22',
        time: '',
        movementType: 'Workshop',
        location: 'Ah Seng Motor (Senai)',
        outcome: 'planned',
        linkedOrderRef: '',
        notes: '',
      },
    ],
    maintenancePlans: [
      {
        id: 'mp_trl',
        ownerId: 'u1',
        assetType: 'trailer',
        truckId: '',
        trailerId: trailer.id,
        startDate: '2026-12-22',
        endDate: '2026-12-22',
        reason: 'Brake lining',
        status: 'scheduled',
        notes: '',
      },
    ],
  });

  const coupledAct = share.activities.find(
    (a) => a.unitLabel === compactPlateForShare(truck.plateNumber)
  );
  assert.ok(coupledAct);
  assert.equal(share.activities.length, 2);
  assert.match(
    coupledAct?.summary ?? '',
    /^\(T\/JA1391\(S\)\)\s+REPAIR[^,]+,\s+\(T\/JA1391\(S\)\)\s+REPAIR/
  );

  const orphanMov = share.activities.find((a) => a.id === 'mov_mov_orphan');
  assert.equal(orphanMov?.unitLabel, 'T/XX9999');
});

test('isCanonicalOrderStatus, filterEligibleSiblingLtePatches, and buildOrderUpdateDiagnosticContext handle legacy orders safely', () => {
  assert.equal(isCanonicalOrderStatus('unassigned'), true);
  assert.equal(isCanonicalOrderStatus('assigned'), true);
  assert.equal(isCanonicalOrderStatus('completed'), true);
  assert.equal(isCanonicalOrderStatus('cancelled'), true);
  assert.equal(isCanonicalOrderStatus('in_transit'), false);
  assert.equal(isCanonicalOrderStatus(undefined), false);

  const rawOrders = [
    { ...baseOrder, id: 'ord_done', workspaceId: 'shared_fleet', status: 'completed' as const },
    { ...baseOrder, id: 'ord_cancel', workspaceId: 'shared_fleet', status: 'cancelled' as const },
    { ...baseOrder, id: 'ord_other_ws', workspaceId: 'other_ws', status: 'assigned' as const },
    {
      ...baseOrder,
      id: 'ord_legacy',
      workspaceId: 'shared_fleet',
      status: 'in_transit' as unknown as TransportOrder['status'],
      assignedDriverId: 'drv_1',
    },
    { ...baseOrder, id: 'ord_ok', workspaceId: 'shared_fleet', status: 'unassigned' as const },
  ];

  const eligible = filterEligibleSiblingLtePatches(
    [
      { orderId: 'ord_done', lteNumber: 'LTE-100-1' },
      { orderId: 'ord_cancel', lteNumber: 'LTE-100-1' },
      { orderId: 'ord_other_ws', lteNumber: 'LTE-100-1' },
      { orderId: 'ord_legacy', lteNumber: 'LTE-100-1' },
      { orderId: 'ord_ok', lteNumber: 'LTE-100-1' },
      { orderId: 'ord_ok', lteNumber: 'LTE-100-1' },
    ],
    rawOrders,
    'shared_fleet',
    ['ord_excluded']
  );

  assert.equal(eligible.length, 2);
  assert.equal(eligible[0].patch.orderId, 'ord_legacy');
  assert.equal(eligible[0].legacyStatus, 'assigned');
  assert.equal(eligible[1].patch.orderId, 'ord_ok');
  assert.equal(eligible[1].legacyStatus, undefined);

  const diag = buildOrderUpdateDiagnosticContext({
    action: 'updateOrder',
    payloadKeys: ['lteNumber', 'notes', 'updatedAt'],
    rawOrder: {
      id: 'ord_test',
      workspaceId: 'shared_fleet',
      status: 'in_transit',
      cargoType: 'CSL',
      volumeTons: 20,
      stops: [{ siteId: 's1', siteName: 'S1', volumeTons: 20 }],
      legacyExtraField: true,
    },
    promotePatchIds: ['ord_legacy'],
    siteIdChanged: false,
  });

  assert.equal(diag.action, 'updateOrder');
  assert.equal(diag.existingStatus, 'in_transit');
  assert.equal(diag.hasCreatedAt, false);
  assert.deepEqual(diag.extraKeys, ['legacyExtraField']);
  assert.ok(Array.isArray(diag.missingCoreKeys) && diag.missingCoreKeys.includes('lteNumber'));
  assert.deepEqual(diag.promotePatchIds, ['ord_legacy']);
  assert.equal(diag.siteIdChanged, false);
});

test('Daily Share Sheet combines multiple orders for the same truck onto one single line', () => {
  const drv = { ...drivers[0], id: 'drv_merge', name: 'Ali Bin Abu', mainTruckId: 'trk_merge' };
  const trk = { ...trucks[0], id: 'trk_merge', plateNumber: 'JQT 4838', mainProduct: 'CSL' };

  const ord1: TransportOrder = {
    ...baseOrder,
    id: 'ord_m1',
    customerName: 'CAL',
    pickupLocation: 'PGW',
    siteName: 'Site A',
    cargoType: 'CSL',
    volumeTons: 12,
    deliveryDate: '2026-12-22',
    status: 'assigned',
    assignedDriverId: drv.id,
    assignedTruckId: trk.id,
    stops: [{ siteId: 's_a', siteName: 'Site A', customerName: 'CAL', volumeTons: 12 }],
  };
  const ord2: TransportOrder = {
    ...baseOrder,
    id: 'ord_m2',
    customerName: 'CAL',
    pickupLocation: 'PGW',
    siteName: 'Site B',
    cargoType: 'CSL',
    volumeTons: 10,
    deliveryDate: '2026-12-22',
    status: 'assigned',
    assignedDriverId: drv.id,
    assignedTruckId: trk.id,
    stops: [{ siteId: 's_b', siteName: 'Site B', customerName: 'CAL', volumeTons: 10 }],
  };

  const sheet = buildDailyShareSheetData({
    dateIso: '2026-12-22',
    orders: [ord1, ord2],
    trucks: [trk],
    drivers: [drv],
  });

  assert.equal(sheet.groups.length, 1);
  assert.equal(sheet.groups[0].rows.length, 1);
  assert.equal(sheet.totalRows, 1);
  assert.equal(sheet.groups[0].rows[0].plate, 'JQT4838');
  assert.equal(sheet.groups[0].rows[0].summary, 'cal-pgw-site a 12; cal-pgw-site b 10');
  assert.equal(sheet.groups[0].rows[0].driver, 'ali');

  const text = formatDailyShareSheetText(sheet);
  const plateLines = text.split('\n').filter((l) => l.startsWith('JQT4838'));
  assert.equal(plateLines.length, 1);

  // Multiple orders with LTE suffixes (-1, -2, -3, -10) sort numerically by LTE suffix
  // (not alphabetically by summary) and join with "; "
  const lteOrd1: TransportOrder = {
    ...ord1,
    id: 'ord_lte_1',
    lteNumber: 'LTE-46510-1',
    siteName: 'Zeta Site',
    stops: [{ siteId: 's_z', siteName: 'Zeta Site', customerName: 'CAL', volumeTons: 12 }],
  };
  const lteOrd2: TransportOrder = {
    ...ord1,
    id: 'ord_lte_2',
    lteNumber: 'LTE-46510-2',
    siteName: 'Alpha Site',
    volumeTons: 10,
    stops: [{ siteId: 's_a2', siteName: 'Alpha Site', customerName: 'CAL', volumeTons: 10 }],
  };
  const lteOrd3: TransportOrder = {
    ...ord1,
    id: 'ord_lte_3',
    lteNumber: 'LTE-46510-3',
    siteName: 'Middle Site',
    volumeTons: 8,
    stops: [{ siteId: 's_m', siteName: 'Middle Site', customerName: 'CAL', volumeTons: 8 }],
  };
  const lteOrd10: TransportOrder = {
    ...ord1,
    id: 'ord_lte_10',
    lteNumber: 'LTE-46510-10',
    siteName: 'Beta Site',
    volumeTons: 6,
    stops: [{ siteId: 's_b2', siteName: 'Beta Site', customerName: 'CAL', volumeTons: 6 }],
  };
  const lteSheet = buildDailyShareSheetData({
    dateIso: '2026-12-22',
    orders: [lteOrd10, lteOrd3, lteOrd1, lteOrd2],
    trucks: [trk],
    drivers: [drv],
  });
  assert.equal(
    lteSheet.groups[0].rows[0].summary,
    'cal-pgw-zeta site 12; cal-pgw-alpha site 10; cal-pgw-middle site 8; cal-pgw-beta site 6'
  );
});

test('Daily Share Sheet hides next order details on preload collection day and only appends preload', () => {
  const drv = { ...drivers[0], id: 'drv_jxq', name: 'Azlan Bin Omar', mainTruckId: 'trk_jxq' };
  const trk = { ...trucks[0], id: 'trk_jxq', plateNumber: 'JXQ 1938', mainProduct: 'CSL' };
  const drv2 = { ...drivers[0], id: 'drv_only_pl', name: 'Bakar Bin Ali', mainTruckId: 'trk_only_pl' };
  const trk2 = { ...trucks[0], id: 'trk_only_pl', plateNumber: 'JQT 9999', mainProduct: 'KOH' };

  const mainOrder28: TransportOrder = {
    ...baseOrder,
    id: 'ord_jxq_28_main',
    customerName: 'CAL',
    pickupLocation: 'PGW',
    siteName: 'PUB BEWGI',
    cargoType: 'CSL',
    volumeTons: 24,
    collectionDate: '2026-12-28',
    deliveryDate: '2026-12-28',
    status: 'assigned',
    assignedDriverId: drv.id,
    assignedTruckId: trk.id,
    stops: [{ siteId: 's_pub', siteName: 'PUB BEWGI', customerName: 'CAL', volumeTons: 24 }],
  };

  const nextPreloadOrder29: TransportOrder = {
    ...baseOrder,
    id: 'ord_jxq_29_next',
    customerName: 'SECRETCO',
    pickupLocation: 'PGW',
    siteName: 'SECRETSITE',
    cargoType: 'HYPO',
    volumeTons: 25,
    notes: 'secret note',
    collectionDate: '2026-12-28',
    deliveryDate: '2026-12-29',
    status: 'assigned',
    assignedDriverId: drv.id,
    assignedTruckId: trk.id,
    stops: [{ siteId: 's_sec', siteName: 'SECRETSITE', customerName: 'SECRETCO', volumeTons: 25 }],
  };

  const secondPreloadOrder29: TransportOrder = {
    ...baseOrder,
    id: 'ord_jxq_29_next_b',
    customerName: 'ANOTHERCO',
    pickupLocation: 'SENAI',
    siteName: 'ANOTHERSITE',
    cargoType: 'CSL',
    volumeTons: 12,
    collectionDate: '2026-12-28',
    deliveryDate: '2026-12-29',
    status: 'assigned',
    assignedDriverId: drv.id,
    assignedTruckId: trk.id,
    stops: [{ siteId: 's_oth', siteName: 'ANOTHERSITE', customerName: 'ANOTHERCO', volumeTons: 12 }],
  };

  const preloadOnlyTruckOrder: TransportOrder = {
    ...baseOrder,
    id: 'ord_only_pl',
    customerName: 'HIDDENCUST',
    pickupLocation: 'PGW',
    siteName: 'HIDDENSITE',
    cargoType: 'KOH',
    volumeTons: 24,
    collectionDate: '2026-12-28',
    deliveryDate: '2026-12-29',
    status: 'assigned',
    assignedDriverId: drv2.id,
    assignedTruckId: trk2.id,
    stops: [{ siteId: 's_hid', siteName: 'HIDDENSITE', customerName: 'HIDDENCUST', volumeTons: 24 }],
  };

  const sheet28 = buildDailyShareSheetData({
    dateIso: '2026-12-28',
    orders: [mainOrder28, nextPreloadOrder29, secondPreloadOrder29, preloadOnlyTruckOrder],
    trucks: [trk, trk2],
    drivers: [drv, drv2],
  });

  // Cross-product preload is folded into CSL; HYPO section is NOT emitted
  assert.deepEqual(
    sheet28.groups.map((g) => g.product),
    ['CSL', 'KOH']
  );

  const cslRow = sheet28.groups[0].rows[0];
  assert.equal(cslRow.plate, 'JXQ1938');
  assert.equal(cslRow.summary, 'cal-pgw-pub bewgi 24, preload');
  assert.equal(cslRow.driver, 'azlan');

  const kohRow = sheet28.groups[1].rows[0];
  assert.equal(kohRow.plate, 'JQT9999');
  assert.equal(kohRow.summary, 'preload');

  const text28 = formatDailyShareSheetText(sheet28);
  assert.ok(text28.includes('JXQ1938  cal-pgw-pub bewgi 24, preload  —  azlan'));
  assert.ok(text28.includes('JQT9999  preload  —  bakar'));
  assert.ok(!text28.includes('secretco'));
  assert.ok(!text28.includes('secretsite'));
  assert.ok(!text28.includes('secret note'));
  assert.ok(!text28.includes('anotherco'));
  assert.ok(!text28.includes('hiddencust'));
  assert.ok(!text28.includes('*HYPO*'));

  // Yesterday's preload does NOT add "preload" on today's delivery day when there is no preload for tomorrow
  const sheet28NoTomorrowPreload = buildDailyShareSheetData({
    dateIso: '2026-12-28',
    orders: [{ ...mainOrder28, collectionDate: '2026-12-27' }],
    trucks: [trk],
    drivers: [drv],
  });
  assert.equal(
    sheet28NoTomorrowPreload.groups[0].rows[0].summary,
    'cal-pgw-pub bewgi 24'
  );

  // When tomorrow's order IS preloaded today, "preload" appears once on today's line
  const sheet28Dup = buildDailyShareSheetData({
    dateIso: '2026-12-28',
    orders: [{ ...mainOrder28, collectionDate: '2026-12-27' }, nextPreloadOrder29],
    trucks: [trk],
    drivers: [drv],
  });
  assert.equal(sheet28Dup.groups[0].rows[0].summary, 'cal-pgw-pub bewgi 24, preload');

  // Next day (delivery day) shows the full order details without "preload"
  const sheet29 = buildDailyShareSheetData({
    dateIso: '2026-12-29',
    orders: [nextPreloadOrder29],
    trucks: [trk],
    drivers: [drv],
  });
  assert.equal(
    sheet29.groups[0].rows[0].summary,
    'secretco-pgw-secretsite 25, secret note'
  );

  // Preload wording depends on pickup location:
  // PGW / others -> "preload", TMKCB -> "preload tmkcb", CIFE -> "cife"
  const tmkcbPreloadOrder29: TransportOrder = {
    ...preloadOnlyTruckOrder,
    id: 'ord_pl_tmkcb',
    pickupLocation: 'TMKCB (Banting)',
  };
  const cifePreloadOrder29: TransportOrder = {
    ...nextPreloadOrder29,
    id: 'ord_pl_cife',
    pickupLocation: 'CIFE Jurong Island Terminal',
  };
  const senaiPreloadOrder29: TransportOrder = {
    ...preloadOnlyTruckOrder,
    id: 'ord_pl_senai',
    pickupLocation: 'SENAI',
  };

  assert.equal(formatOrderShareSummary({ ...tmkcbPreloadOrder29, pickupLocation: 'PGW' }, '2026-12-28'), 'preload');
  assert.equal(formatOrderShareSummary(tmkcbPreloadOrder29, '2026-12-28'), 'preload tmkcb');
  assert.equal(formatOrderShareSummary(cifePreloadOrder29, '2026-12-28'), 'cife');
  assert.equal(formatOrderShareSummary(senaiPreloadOrder29, '2026-12-28'), 'preload');
  assert.equal(
    formatOrderShareSummary({ ...tmkcbPreloadOrder29, status: 'cancelled' }, '2026-12-28'),
    'preload tmkcb, cancelled'
  );
  assert.equal(
    formatOrderShareSummary({ ...cifePreloadOrder29, status: 'cancelled' }, '2026-12-28'),
    'cife, cancelled'
  );

  // Folded onto today's main order, keeping "cife" even when route already mentions "cife"
  const maychemMain28: TransportOrder = {
    ...mainOrder28,
    id: 'ord_maychem_28',
    customerName: 'Maychem',
    pickupLocation: 'CIFE',
    siteName: 'PG',
    stops: [{ siteId: 's_pg', siteName: 'PG', customerName: 'Maychem', volumeTons: 24 }],
  };
  const sheet28Cife = buildDailyShareSheetData({
    dateIso: '2026-12-28',
    orders: [maychemMain28, cifePreloadOrder29],
    trucks: [trk],
    drivers: [drv],
  });
  assert.equal(sheet28Cife.groups[0].rows[0].summary, 'maychem-cife-pg 24, cife');

  const sheet28Tmkcb = buildDailyShareSheetData({
    dateIso: '2026-12-28',
    orders: [mainOrder28, { ...tmkcbPreloadOrder29, assignedTruckId: trk.id, assignedDriverId: drv.id }],
    trucks: [trk],
    drivers: [drv],
  });
  assert.equal(sheet28Tmkcb.groups[0].rows[0].summary, 'cal-pgw-pub bewgi 24, preload tmkcb');

  const sheet28TmkcbOnly = buildDailyShareSheetData({
    dateIso: '2026-12-28',
    orders: [tmkcbPreloadOrder29],
    trucks: [trk2],
    drivers: [drv2],
  });
  assert.equal(sheet28TmkcbOnly.groups[0].rows[0].summary, 'preload tmkcb');

  // Cancelled TMKCB preload alongside active main order
  const sheet28TmkcbCancelled = buildDailyShareSheetData({
    dateIso: '2026-12-28',
    orders: [
      mainOrder28,
      { ...tmkcbPreloadOrder29, assignedTruckId: trk.id, assignedDriverId: drv.id, status: 'cancelled' },
    ],
    trucks: [trk],
    drivers: [drv],
    includeCancelled: true,
  });
  assert.equal(
    sheet28TmkcbCancelled.groups[0].rows[0].summary,
    'cal-pgw-pub bewgi 24 / ~preload tmkcb, cancelled~'
  );
});

test('analyzeOrderAssignments prioritizes clicked row truck (JWQ7738 / JXQ1938) as 1st choice when tankers have the same score', () => {
  const sameSite: CustomerSite = {
    id: 'site_pref_test',
    ownerId: 'user_1',
    name: 'Test Customer Site',
    customerName: 'Test Customer',
    zone: 'Pasir Gudang',
    sicNeeded: false,
    sicTrainingKey: '',
    requiresHazmat: false,
    notes: '',
  };

  const trkJwq: Truck = {
    id: 'trk_jwq7738',
    ownerId: 'user_1',
    plateNumber: 'JWQ7738',
    model: 'Scania',
    truckClass: 'prime_mover',
    mainProduct: 'CSL',
    status: 'available',
    homeDepot: 'Pasir Gudang',
  };
  const trkJxq: Truck = {
    id: 'trk_jxq1938',
    ownerId: 'user_1',
    plateNumber: 'JXQ1938',
    model: 'Scania',
    truckClass: 'prime_mover',
    mainProduct: 'CSL',
    status: 'available',
    homeDepot: 'Pasir Gudang',
  };

  const drvJwq: DriverRecordView = {
    ...drivers[0],
    id: 'drv_jwq',
    name: 'Driver JWQ',
    mainTruckId: trkJwq.id,
    allowedProducts: ['CSL'],
    homeDepot: 'Pasir Gudang',
    driverPasses: { HAZMAT: '2029-01-01', CCM_ENTRY_PASS: '2029-01-01' },
    jurongIslandPass: { passNo: '', sponsoredBy: '', issuedOn: '', expiryDate: '' },
    customerTrainings: {},
  };
  const drvJxq: DriverRecordView = {
    ...drivers[0],
    id: 'drv_jxq',
    name: 'Driver JXQ',
    mainTruckId: trkJxq.id,
    allowedProducts: ['CSL'],
    homeDepot: 'Pasir Gudang',
    driverPasses: { HAZMAT: '2029-01-01', CCM_ENTRY_PASS: '2029-01-01' },
    jurongIslandPass: { passNo: '', sponsoredBy: '', issuedOn: '', expiryDate: '' },
    customerTrainings: {},
  };

  const trlJwq: Trailer = {
    id: 'trl_jwq',
    ownerId: 'user_1',
    trailerCode: 'T/JWQ1',
    chassisType: 'iso_20ft',
    mainTruckId: trkJwq.id,
    status: 'available',
    homeDepot: 'Pasir Gudang',
  };
  const trlJxq: Trailer = {
    id: 'trl_jxq',
    ownerId: 'user_1',
    trailerCode: 'T/JXQ1',
    chassisType: 'iso_20ft',
    mainTruckId: trkJxq.id,
    status: 'available',
    homeDepot: 'Pasir Gudang',
  };

  const tnkJwq: Tank = {
    id: 'tnk_jwq',
    ownerId: 'user_1',
    tankCode: 'TNK-JWQ',
    product: 'CSL',
    capacityLiters: 20000,
    cleanStatus: 'clean',
    inspectionExpiry: '2029-01-01',
    currentTrailerId: trlJwq.id,
  };
  const tnkJxq: Tank = {
    id: 'tnk_jxq',
    ownerId: 'user_1',
    tankCode: 'TNK-JXQ',
    product: 'CSL',
    capacityLiters: 20000,
    cleanStatus: 'clean',
    inspectionExpiry: '2029-01-01',
    currentTrailerId: trlJxq.id,
  };

  const newOrder: TransportOrder = {
    ...baseOrder,
    id: 'ord_pref_new',
    lteNumber: 'LTE-PREF-1',
    pickupLocation: 'CCM / PGW',
    siteId: sameSite.id,
    siteName: sameSite.name,
    stops: [{ siteId: sameSite.id, siteName: sameSite.name, volumeTons: 25 }],
    cargoType: 'CSL',
    volumeTons: 25,
    collectionDate: '2026-12-26',
    deliveryDate: '2026-12-26',
    status: 'unassigned',
    assignedDriverId: '',
    assignedTruckId: '',
    assignedTrailerId: '',
    assignedTankId: '',
  };

  // 1. Both tankers have identical scores (0 loads each) — clicking JWQ7738 puts JWQ7738 #1 even if JXQ1938 appears first in trucks list
  const equalFirstJxq = analyzeOrderAssignments(
    newOrder,
    [sameSite],
    [drvJxq, drvJwq],
    [trkJxq, trkJwq],
    [trlJxq, trlJwq],
    [tnkJxq, tnkJwq],
    [newOrder],
    [],
    [],
    defaultProducts,
    collectionPoints
  );
  assert.equal(equalFirstJxq.candidates[0]?.truck.plateNumber, 'JXQ1938');
  assert.equal(equalFirstJxq.candidates[0]?.score, equalFirstJxq.candidates[1]?.score);

  const jwqOverJxq = analyzeOrderAssignments(
    newOrder,
    [sameSite],
    [drvJxq, drvJwq],
    [trkJxq, trkJwq],
    [trlJxq, trlJwq],
    [tnkJxq, tnkJwq],
    [newOrder],
    [],
    [],
    defaultProducts,
    collectionPoints,
    [],
    [],
    [],
    undefined,
    { preferredTruckId: trkJwq.id, preferredDriverId: drvJwq.id }
  );
  assert.equal(jwqOverJxq.candidates[0]?.truck.plateNumber, 'JWQ7738');
  assert.equal(jwqOverJxq.candidates[0]?.score, jwqOverJxq.candidates[1]?.score);

  // 2. Clicking JXQ1938 row puts JXQ1938 #1 even when JWQ7738 appears first in trucks list
  const jxqOverJwq = analyzeOrderAssignments(
    newOrder,
    [sameSite],
    [drvJwq, drvJxq],
    [trkJwq, trkJxq],
    [trlJwq, trlJxq],
    [tnkJwq, tnkJxq],
    [newOrder],
    [],
    [],
    defaultProducts,
    collectionPoints,
    [],
    [],
    [],
    undefined,
    { preferredTruckId: trkJxq.id, preferredDriverId: drvJxq.id }
  );
  assert.equal(jxqOverJwq.candidates[0]?.truck.plateNumber, 'JXQ1938');
  assert.equal(jxqOverJwq.candidates[0]?.score, jxqOverJwq.candidates[1]?.score);

  // 3. Even when JXQ1938 has higher utilizationPct at the exact same score, clicking JWQ7738 puts JWQ7738 #1
  const sharedUtilOrder: TransportOrder = {
    ...newOrder,
    volumeTons: 21,
    stops: [{ siteId: sameSite.id, siteName: sameSite.name, volumeTons: 21 }],
  };
  const jwqSlightlyLargerTank: Tank = { ...tnkJwq, capacityLiters: 20500 };
  const withoutPrefUtilTie = analyzeOrderAssignments(
    sharedUtilOrder,
    [sameSite],
    [drvJxq, drvJwq],
    [trkJxq, trkJwq],
    [trlJxq, trlJwq],
    [tnkJxq, jwqSlightlyLargerTank],
    [sharedUtilOrder],
    [],
    [],
    defaultProducts,
    collectionPoints
  );
  assert.equal(withoutPrefUtilTie.candidates[0]?.score, withoutPrefUtilTie.candidates[1]?.score);
  assert.equal(withoutPrefUtilTie.candidates[0]?.truck.plateNumber, 'JXQ1938');

  const withPrefUtilTie = analyzeOrderAssignments(
    sharedUtilOrder,
    [sameSite],
    [drvJxq, drvJwq],
    [trkJxq, trkJwq],
    [trlJxq, trlJwq],
    [tnkJxq, jwqSlightlyLargerTank],
    [sharedUtilOrder],
    [],
    [],
    defaultProducts,
    collectionPoints,
    [],
    [],
    [],
    undefined,
    { preferredTruckId: trkJwq.id, preferredDriverId: drvJwq.id }
  );
  assert.equal(withPrefUtilTie.candidates[0]?.score, withPrefUtilTie.candidates[1]?.score);
  assert.equal(withPrefUtilTie.candidates[0]?.truck.plateNumber, 'JWQ7738');

  const priorLoadForJwq: TransportOrder = {
    ...newOrder,
    id: 'ord_prior_jwq',
    lteNumber: 'LTE-PRIOR-1',
    siteId: 'site_penang_other',
    siteName: 'Penang Plant',
    stops: [{ siteId: 'site_penang_other', siteName: 'Penang Plant', volumeTons: 20 }],
    collectionDate: '2026-12-20',
    deliveryDate: '2026-12-20',
    status: 'assigned',
    assignedDriverId: drvJwq.id,
    assignedTruckId: trkJwq.id,
    assignedTrailerId: trlJwq.id,
    assignedTankId: tnkJwq.id,
  };

  // 4. Prior workload no longer lowers JWQ7738's score, so clicked JWQ7738 still ties and ranks #1
  const busySiteOrders: TransportOrder[] = [
    priorLoadForJwq,
    { ...priorLoadForJwq, id: 'ord_p2', collectionDate: '2026-12-18', deliveryDate: '2026-12-18', siteId: sameSite.id, siteName: sameSite.name, stops: [{ siteId: sameSite.id, siteName: sameSite.name, volumeTons: 20 }] },
    { ...priorLoadForJwq, id: 'ord_p3', collectionDate: '2026-12-19', deliveryDate: '2026-12-19', siteId: sameSite.id, siteName: sameSite.name, stops: [{ siteId: sameSite.id, siteName: sameSite.name, volumeTons: 20 }] },
    { ...priorLoadForJwq, id: 'ord_p4', collectionDate: '2026-12-21', deliveryDate: '2026-12-21', siteId: sameSite.id, siteName: sameSite.name, stops: [{ siteId: sameSite.id, siteName: sameSite.name, volumeTons: 20 }] },
  ];
  const workloadNeutralPref = analyzeOrderAssignments(
    newOrder,
    [sameSite],
    [drvJwq, drvJxq],
    [trkJwq, trkJxq],
    [trlJwq, trlJxq],
    [tnkJwq, tnkJxq],
    [...busySiteOrders, newOrder],
    [],
    [],
    defaultProducts,
    collectionPoints,
    [],
    [],
    [],
    undefined,
    { preferredTruckId: trkJwq.id, preferredDriverId: drvJwq.id }
  );
  assert.equal(
    workloadNeutralPref.candidates.find((c) => c.truck.id === trkJxq.id)?.score,
    workloadNeutralPref.candidates.find((c) => c.truck.id === trkJwq.id)?.score
  );
  assert.equal(workloadNeutralPref.candidates[0]?.truck.plateNumber, 'JWQ7738');

  // 5. Home depot mismatch (Senai vs Pasir Gudang) does NOT lower JWQ7738's score anymore — it still ties and ranks #1 when clicked
  const depotNeutralPref = analyzeOrderAssignments(
    newOrder,
    [sameSite],
    [drvJwq, drvJxq],
    [{ ...trkJwq, homeDepot: 'Senai' }, trkJxq],
    [trlJwq, trlJxq],
    [tnkJwq, tnkJxq],
    [newOrder],
    [],
    [],
    defaultProducts,
    collectionPoints,
    [],
    [],
    [],
    undefined,
    { preferredTruckId: trkJwq.id, preferredDriverId: drvJwq.id }
  );
  assert.equal(
    depotNeutralPref.candidates.find((c) => c.truck.id === trkJxq.id)?.score,
    depotNeutralPref.candidates.find((c) => c.truck.id === trkJwq.id)?.score
  );
  assert.equal(depotNeutralPref.candidates[0]?.truck.plateNumber, 'JWQ7738');

  // 6. Truly lower-scoring clicked truck (e.g. non-matching main product) does NOT overtake a strictly higher-scoring tanker
  const lowerScorePref = analyzeOrderAssignments(
    newOrder,
    [sameSite],
    [drvJwq, drvJxq],
    [{ ...trkJwq, mainProduct: 'HCL' }, trkJxq],
    [trlJwq, trlJxq],
    [tnkJwq, tnkJxq],
    [newOrder],
    [],
    [],
    defaultProducts,
    collectionPoints,
    [],
    [],
    [],
    undefined,
    { preferredTruckId: trkJwq.id, preferredDriverId: drvJwq.id }
  );
  assert.ok(
    (lowerScorePref.candidates.find((c) => c.truck.id === trkJxq.id)?.score ?? 0) >
      (lowerScorePref.candidates.find((c) => c.truck.id === trkJwq.id)?.score ?? 0)
  );
  assert.equal(lowerScorePref.candidates[0]?.truck.plateNumber, 'JXQ1938');
});

test('Local and Singapore deliveries return straight to home depot when no preload is planned, go preload->depot when planned without fairness override, and Selangor night returns go straight to Customs (SG)', () => {
  assert.equal(classifyOperationalRegion('Johor Bahru'), 'local_johor');
  assert.equal(classifyOperationalRegion('Pasir Gudang'), 'local_johor');
  assert.equal(classifyOperationalRegion('Pengerang'), 'local_johor');
  assert.equal(classifyOperationalRegion('Senai'), 'local_johor');
  assert.equal(classifyOperationalRegion('Tuas'), 'singapore');
  assert.equal(classifyOperationalRegion('Customs (SG)'), 'singapore');
  assert.equal(classifyOperationalRegion('Rawang'), 'selangor');
  assert.equal(classifyOperationalRegion('Port Klang'), 'selangor');

  const customsGeo = resolveGeoPoint('Customs (SG)');
  assert.equal(customsGeo.label, 'Customs (SG)');
  assert.equal(customsGeo.country, 'SG');
  assert.equal(resolveGeoPoint('JB').label, 'Johor Bahru');
  assert.equal(resolveGeoPoint('Port Klang').label, 'Port Klang');

  const tuasNoSic: CustomerSite = {
    ...beechamSite,
    id: 'site_tuas_local',
    name: 'Tuas Local Customer',
    zone: 'Tuas',
    sicNeeded: false,
    sicTrainingKey: '',
  };
  const woodlandsNoSic: CustomerSite = {
    ...beechamSite,
    id: 'site_wl_local',
    name: 'Woodlands Plant',
    zone: 'Woodlands',
    sicNeeded: false,
    sicTrainingKey: '',
  };
  const jbSite: CustomerSite = {
    ...nonSicSite,
    id: 'site_jb_local',
    name: 'JB Larkin Factory',
    zone: 'Johor Bahru',
  };
  const klangNoSic: CustomerSite = {
    ...rawangSite,
    id: 'site_klang_open',
    name: 'Port Klang Terminal Plant',
    zone: 'Port Klang',
    sicNeeded: false,
    sicTrainingKey: '',
  };

  const cifeNoSic: CollectionPoint = {
    ...collectionPoints[1],
    sicNeeded: false,
    sicTrainingKey: '',
  };
  const pgwNoSic: CollectionPoint = {
    ...collectionPoints[0],
    sicNeeded: false,
    sicTrainingKey: '',
  };
  const localCollectionPoints = [pgwNoSic, cifeNoSic];
  const localSites = [tuasNoSic, woodlandsNoSic, jbSite, klangNoSic];

  // Driver A (already has 1 load) vs Driver B (0 recent loads) — both identical Senai depot CSL couples
  const trkA: Truck = {
    ...trucks[0],
    id: 'trk_loc_a',
    plateNumber: 'JQA1111',
    unitCode: 'L1',
    truckClass: 'prime_mover',
    mainProduct: 'CSL',
    homeDepot: 'Pasir Gudang',
    status: 'available',
  };
  const trkB: Truck = { ...trkA, id: 'trk_loc_b', plateNumber: 'JQB2222', unitCode: 'L2' };
  const drvA: DriverRecordView = {
    ...drivers[0],
    id: 'drv_loc_a',
    name: 'Azlan',
    mainTruckId: trkA.id,
    homeDepot: 'Pasir Gudang',
  };
  const drvB: DriverRecordView = {
    ...drivers[0],
    id: 'drv_loc_b',
    name: 'Bakar',
    mainTruckId: trkB.id,
    homeDepot: 'Pasir Gudang',
  };
  const trlA: Trailer = { ...trailers[0], id: 'trl_loc_a', trailerCode: 'T/LA', mainTruckId: trkA.id, homeDepot: 'Pasir Gudang' };
  const trlB: Trailer = { ...trailers[0], id: 'trl_loc_b', trailerCode: 'T/LB', mainTruckId: trkB.id, homeDepot: 'Pasir Gudang' };
  const tnkA: Tank = { ...tanks[0], id: 'tnk_loc_a', tankCode: 'TNK-LA', product: 'CSL', currentTrailerId: trlA.id };
  const tnkB: Tank = { ...tanks[0], id: 'tnk_loc_b', tankCode: 'TNK-LB', product: 'CSL', currentTrailerId: trlB.id };

  // 1. Local/SG delivery on 20/12 with NO same-day preload -> driver goes straight back to home depot (next day starts at Pasir Gudang, not Tuas!)
  const sgDay20NoPreload: TransportOrder = {
    ...baseOrder,
    id: 'ord_loc_sg_20',
    lteNumber: 'LTE-LOC-1',
    cargoType: 'CSL',
    pickupLocation: 'CCM / PGW',
    siteId: tuasNoSic.id,
    siteName: tuasNoSic.name,
    stops: [{ siteId: tuasNoSic.id, siteName: tuasNoSic.name, volumeTons: 18 }],
    collectionDate: '2026-12-20',
    deliveryDate: '2026-12-20',
    status: 'assigned',
    assignedDriverId: drvA.id,
    assignedTruckId: trkA.id,
    assignedTrailerId: trlA.id,
    assignedTankId: tnkA.id,
  };
  const sgDay21SamePickupOrder: TransportOrder = {
    ...baseOrder,
    id: 'ord_loc_sg_21',
    lteNumber: 'LTE-LOC-2',
    cargoType: 'CSL',
    pickupLocation: 'CIFE Jurong Island Terminal',
    siteId: woodlandsNoSic.id,
    siteName: woodlandsNoSic.name,
    stops: [{ siteId: woodlandsNoSic.id, siteName: woodlandsNoSic.name, volumeTons: 18 }],
    collectionDate: '2026-12-21',
    deliveryDate: '2026-12-21',
    status: 'unassigned',
    assignedDriverId: '',
    assignedTruckId: '',
    assignedTrailerId: '',
    assignedTankId: '',
  };

  const noPreloadAnalysis = analyzeOrderAssignments(
    sgDay21SamePickupOrder,
    localSites,
    [drvA, drvB],
    [trkA, trkB],
    [trlA, trlB],
    [tnkA, tnkB],
    [sgDay20NoPreload, sgDay21SamePickupOrder],
    [],
    [],
    defaultProducts,
    localCollectionPoints
  );
  const drvACandNoPreload = noPreloadAnalysis.candidates.find((c) => c.driver.id === drvA.id);
  const drvBCandNoPreload = noPreloadAnalysis.candidates.find((c) => c.driver.id === drvB.id);
  assert.ok(drvACandNoPreload && drvBCandNoPreload);
  assert.equal(drvACandNoPreload.routeAnalysis.startLocationLabel, '');
  assert.equal(drvACandNoPreload.isChainedRoute, false);
  assert.equal(drvACandNoPreload.score, drvBCandNoPreload.score);

  // 2. Local/SG delivery on 20/12 WITH same-day preload (20/12 CIFE -> 21/12 Woodlands):
  //    a) Day-1 local order goes to preload first, then returns to home depot (`Jurong Island → Pasir Gudang`)
  //    b) Local-to-local preload does NOT mark isChainedRoute and does not penalize workload
  const sgDay20PreloadOrder: TransportOrder = {
    ...sgDay21SamePickupOrder,
    id: 'ord_loc_preload_20_21',
    lteNumber: 'LTE-LOC-PRE',
    collectionDate: '2026-12-20',
    deliveryDate: '2026-12-21',
    status: 'assigned',
    assignedDriverId: drvA.id,
    assignedTruckId: trkA.id,
    assignedTrailerId: trlA.id,
    assignedTankId: tnkA.id,
  };
  const day1BaseAnalysis = analyzeOrderAssignments(
    sgDay20NoPreload,
    localSites,
    [drvA, drvB],
    [trkA, trkB],
    [trlA, trlB],
    [tnkA, tnkB],
    [sgDay20NoPreload, sgDay20PreloadOrder],
    [],
    [],
    defaultProducts,
    localCollectionPoints
  );
  const day1Check = evaluateManualAssignment({
    order: sgDay20NoPreload,
    analysis: day1BaseAnalysis,
    driver: drvA,
    truck: trkA,
    trailer: trlA,
    tank: tnkA,
    sites: localSites,
    drivers: [drvA, drvB],
    trucks: [trkA, trkB],
    trailers: [trlA, trlB],
    tanks: [tnkA, tnkB],
    allOrders: [sgDay20NoPreload, sgDay20PreloadOrder],
    products: defaultProducts,
    collectionPoints: localCollectionPoints,
  });
  assert.equal(day1Check.routeAnalysis?.endTargetLabel, 'Jurong Island');

  const preloadAnalysis = analyzeOrderAssignments(
    {
      ...sgDay20PreloadOrder,
      status: 'unassigned',
      assignedDriverId: '',
      assignedTruckId: '',
      assignedTrailerId: '',
      assignedTankId: '',
    },
    localSites,
    [drvA, drvB],
    [trkA, trkB],
    [trlA, trlB],
    [tnkA, tnkB],
    [sgDay20NoPreload, sgDay20PreloadOrder],
    [],
    [],
    defaultProducts,
    localCollectionPoints
  );
  const drvACandPreload = preloadAnalysis.candidates.find((c) => c.driver.id === drvA.id);
  const drvBCandPreload = preloadAnalysis.candidates.find((c) => c.driver.id === drvB.id);
  assert.ok(drvACandPreload && drvBCandPreload);
  assert.equal(drvACandPreload.isChainedRoute, false);
  assert.equal(drvACandPreload.score, drvBCandPreload.score);

  // 3. Selangor schedule: load 21/12 -> deliver Klang/Rawang 22/12 -> night return straight to Customs (SG) for 23/12 SG entry
  const selangorOrder: TransportOrder = {
    ...baseOrder,
    id: 'ord_sel_21_22',
    lteNumber: 'LTE-SEL-22',
    cargoType: 'CSL',
    pickupLocation: 'CCM / PGW',
    siteId: klangNoSic.id,
    siteName: klangNoSic.name,
    stops: [{ siteId: klangNoSic.id, siteName: klangNoSic.name, volumeTons: 20 }],
    collectionDate: '2026-12-21',
    deliveryDate: '2026-12-22',
    status: 'assigned',
    assignedDriverId: drvA.id,
    assignedTruckId: trkA.id,
    assignedTrailerId: trlA.id,
    assignedTankId: tnkA.id,
  };
  const nextDaySgFromCife: TransportOrder = {
    ...baseOrder,
    id: 'ord_sg_23_cife',
    lteNumber: 'LTE-SG-23',
    cargoType: 'CSL',
    pickupLocation: 'CIFE Jurong Island Terminal',
    siteId: tuasNoSic.id,
    siteName: tuasNoSic.name,
    stops: [{ siteId: tuasNoSic.id, siteName: tuasNoSic.name, volumeTons: 18 }],
    collectionDate: '2026-12-23',
    deliveryDate: '2026-12-23',
    status: 'unassigned',
    assignedDriverId: '',
    assignedTruckId: '',
    assignedTrailerId: '',
    assignedTankId: '',
  };

  // Forward view from Selangor 22/12 when 23/12 SG is assigned -> endTargetLabel is Customs (SG), NOT home depot
  const assignedNextSg = {
    ...nextDaySgFromCife,
    status: 'assigned' as const,
    assignedDriverId: drvA.id,
    assignedTruckId: trkA.id,
    assignedTrailerId: trlA.id,
    assignedTankId: tnkA.id,
  };
  const selangorBaseAnalysis = analyzeOrderAssignments(
    selangorOrder,
    localSites,
    [drvA, drvB],
    [trkA, trkB],
    [trlA, trlB],
    [tnkA, tnkB],
    [selangorOrder, assignedNextSg],
    [],
    [],
    defaultProducts,
    localCollectionPoints
  );
  const selangorForwardCheck = evaluateManualAssignment({
    order: selangorOrder,
    analysis: selangorBaseAnalysis,
    driver: drvA,
    truck: trkA,
    trailer: trlA,
    tank: tnkA,
    sites: localSites,
    drivers: [drvA, drvB],
    trucks: [trkA, trkB],
    trailers: [trlA, trlB],
    tanks: [tnkA, tnkB],
    allOrders: [selangorOrder, assignedNextSg],
    products: defaultProducts,
    collectionPoints: localCollectionPoints,
  });
  assert.equal(selangorForwardCheck.routeAnalysis?.endTargetLabel, 'Customs (SG)');

  // Reverse view when assigning 23/12 SG order after 22/12 Selangor -> starts from Customs (SG) and beats idle depot truck via chaining
  const sgAfterSelangorAnalysis = analyzeOrderAssignments(
    nextDaySgFromCife,
    localSites,
    [drvA, drvB],
    [trkA, trkB],
    [trlA, trlB],
    [tnkA, tnkB],
    [selangorOrder, nextDaySgFromCife],
    [],
    [],
    defaultProducts,
    localCollectionPoints
  );
  const drvAAfterSelangor = sgAfterSelangorAnalysis.candidates.find(
    (c) => c.driver.id === drvA.id
  );
  assert.ok(drvAAfterSelangor);
  assert.equal(drvAAfterSelangor.routeAnalysis.startLocationLabel, 'Customs (SG)');
  assert.equal(drvAAfterSelangor.isChainedRoute, true);
  assert.equal(drvAAfterSelangor.routeAnalysis.routeFlow, 'smooth_chain');
  assert.equal(sgAfterSelangorAnalysis.candidates[0]?.driver.id, drvA.id);

  // Confirm 23/12 JB local order does NOT start from Klang or Customs (SG) after 22/12 Klang night return
  const nextDayJbCtx = resolveOutstationChainContext(
    trkA.id,
    drvA.id,
    {
      ...baseOrder,
      id: 'ord_jb_23',
      pickupLocation: 'CCM / PGW',
      siteId: jbSite.id,
      siteName: jbSite.name,
      stops: [{ siteId: jbSite.id, siteName: jbSite.name, volumeTons: 18 }],
      collectionDate: '2026-12-23',
      deliveryDate: '2026-12-23',
    },
    [selangorOrder],
    new Map(localSites.map((s) => [s.id, s]))
  );
  assert.equal(nextDayJbCtx.startLocation, undefined);
  assert.equal(nextDayJbCtx.involvesOutstationChain, false);
});

test('LTE stop order stays Site 1 -> Site 2, home-depot return leg is neutralized in scoring, default pickup prefers PGW over NPBT, and SG -> PGW/local resets chaining', () => {
  // 1. Stop order NEVER flips from Kranji -> Tuas to Tuas -> Kranji even with different nextChainPickupLocation
  const normalDepotRoute = optimizeOrderRoute({
    homeDepot: 'Pasir Gudang',
    pickupLocation: 'CCM / PGW',
    stops: [
      { siteId: 's_kranji', siteName: 'Kranji Site', area: 'Kranji', volumeTons: 12 },
      { siteId: 's_tuas', siteName: 'Tuas Site', area: 'Tuas', volumeTons: 12 },
    ],
    volumeTons: 24,
    requiredLiters: 15000,
    tankCapacityLiters: 20000,
    isMainCouple: true,
  });
  const chainedEndRoute = optimizeOrderRoute({
    homeDepot: 'Pasir Gudang',
    nextChainPickupLocation: 'Banting Chemical Plant',
    pickupLocation: 'CCM / PGW',
    stops: [
      { siteId: 's_kranji', siteName: 'Kranji Site', area: 'Kranji', volumeTons: 12 },
      { siteId: 's_tuas', siteName: 'Tuas Site', area: 'Tuas', volumeTons: 12 },
    ],
    volumeTons: 24,
    requiredLiters: 15000,
    tankCapacityLiters: 20000,
    isMainCouple: true,
  });
  assert.equal(normalDepotRoute.optimizedAreasLabel, 'Kranji → Tuas');
  assert.equal(chainedEndRoute.optimizedAreasLabel, 'Kranji → Tuas');
  assert.equal(normalDepotRoute.hasBacktrack, false);
  assert.equal(chainedEndRoute.hasBacktrack, false);

  // 2. Senai vs Pasir Gudang home depots receive identical route flow & scoring value
  const returnToPg = optimizeOrderRoute({
    homeDepot: 'Pasir Gudang',
    pickupLocation: 'CCM / PGW',
    stops: [
      { siteId: 's_kranji', siteName: 'Kranji Site', area: 'Kranji', volumeTons: 12 },
      { siteId: 's_tuas', siteName: 'Tuas Site', area: 'Tuas', volumeTons: 12 },
    ],
    volumeTons: 24,
    requiredLiters: 15000,
    tankCapacityLiters: 20000,
    isMainCouple: true,
  });
  const returnToSenai = optimizeOrderRoute({
    homeDepot: 'Senai',
    pickupLocation: 'CCM / PGW',
    stops: [
      { siteId: 's_kranji', siteName: 'Kranji Site', area: 'Kranji', volumeTons: 12 },
      { siteId: 's_tuas', siteName: 'Tuas Site', area: 'Tuas', volumeTons: 12 },
    ],
    volumeTons: 24,
    requiredLiters: 15000,
    tankCapacityLiters: 20000,
    isMainCouple: true,
  });
  assert.equal(returnToPg.routeFlow, 'smooth');
  assert.equal(returnToSenai.routeFlow, 'smooth');
  assert.equal(returnToPg.routeEfficiencyPoints, returnToSenai.routeEfficiencyPoints);

  // 3. Default pickup prefers PGW over alphabetically earlier NPBT
  assert.equal(
    pickDefaultPickupLocation([{ name: 'NPBT' }, { name: 'PGW' }, { name: 'TMKCB' }]),
    'PGW'
  );
  assert.equal(
    pickDefaultPickupLocation([{ name: 'NPBT' }, { name: 'CCM / PGW' }, { name: 'Senai' }]),
    'CCM / PGW'
  );
  assert.equal(
    pickDefaultPickupLocation([{ name: 'NPBT' }, { name: 'TMK-PGW' }, { name: 'Senai' }]),
    'TMK-PGW'
  );
  // KOH defaults to NPBT
  assert.equal(
    pickDefaultPickupLocation([{ name: 'PGW' }, { name: 'NPBT' }, { name: 'TMKCB' }], 'KOH'),
    'NPBT'
  );
  assert.equal(
    pickDefaultPickupLocation([{ name: 'PGW' }, { name: 'NPBT Terminal' }, { name: 'Senai' }], 'koh'),
    'NPBT Terminal'
  );
  assert.equal(
    pickDefaultPickupLocation([{ name: 'PGW' }, { name: 'NPBT' }, { name: 'TMKCB' }], 'CSL'),
    'PGW'
  );
  assert.equal(pickDefaultPickupLocation([], 'KOH'), 'NPBT');
  // H2SO4 defaults to CAL (word-boundary safe so e.g. 'Local Depot' is ignored)
  assert.equal(
    pickDefaultPickupLocation([{ name: 'PGW' }, { name: 'CAL' }, { name: 'NPBT' }], 'H2SO4'),
    'CAL'
  );
  assert.equal(
    pickDefaultPickupLocation([{ name: 'PGW' }, { name: 'Local Depot' }, { name: 'CAL Terminal' }], 'h2so4'),
    'CAL Terminal'
  );
  assert.equal(pickDefaultPickupLocation([], 'H2SO4'), 'CAL');
  // KOH defaults customer to TMK
  assert.equal(
    pickDefaultCustomerId(
      [
        { id: 'c_cal', name: 'CAL' },
        { id: 'c_tmkcb', name: 'TMKCB' },
        { id: 'c_tmk', name: 'TMK' },
      ],
      'KOH'
    ),
    'c_tmk'
  );
  assert.equal(
    pickDefaultCustomerId(
      [
        { id: 'c_cal', name: 'CAL' },
        { id: 'c_tmk_sub', name: 'TMK Chemical' },
      ],
      'koh'
    ),
    'c_tmk_sub'
  );
  assert.equal(
    pickDefaultCustomerId(
      [
        { id: 'c_cal', name: 'CAL' },
        { id: 'c_tmk', name: 'TMK' },
      ],
      'CSL'
    ),
    'c_cal'
  );
  assert.equal(pickDefaultCustomerId([], 'KOH'), '');
  // KOH Evonik -> 25T + k8, KOH Monsanto -> 20T + k1
  assert.deepEqual(
    getKohOrderDefaults({ cargoType: 'KOH', customerName: 'TMK', siteNames: ['Evonik Jurong'] }),
    { volumeTons: 25, notes: 'k8' }
  );
  assert.deepEqual(
    getKohOrderDefaults({ cargoType: 'koh', customerName: 'Evonik', siteNames: ['Any Site'] }),
    { volumeTons: 25, notes: 'k8' }
  );
  assert.deepEqual(
    getKohOrderDefaults({ cargoType: 'KOH', customerName: 'TMK', siteNames: ['Monsanto Tuas'] }),
    { volumeTons: 20, notes: 'k1' }
  );
  assert.deepEqual(
    getKohOrderDefaults({ cargoType: 'KOH', customerName: 'Monsanto', siteNames: ['Any Site'] }),
    { volumeTons: 20, notes: 'k1' }
  );
  assert.equal(
    getKohOrderDefaults({ cargoType: 'CSL', customerName: 'TMK', siteNames: ['Evonik Jurong'] }),
    null
  );
  assert.equal(
    getKohOrderDefaults({ cargoType: 'KOH', customerName: 'TMK', siteNames: ['Backtank'] }),
    null
  );

  // 4. Coming out of Singapore to load at Pasir Gudang / local resets chain state (even for Rawang destination)
  const sgDelivered20: TransportOrder = {
    ...baseOrder,
    id: 'ord_sg_reset_prev',
    lteNumber: 'LTE-SG-RST1',
    pickupLocation: 'CCM / PGW',
    siteId: beechamSite.id,
    siteName: beechamSite.name,
    stops: [{ siteId: beechamSite.id, siteName: beechamSite.name, volumeTons: 24 }],
    collectionDate: '2026-12-20',
    deliveryDate: '2026-12-20',
    status: 'assigned',
    assignedDriverId: 'drv_valid',
    assignedTruckId: 'trk_main',
    assignedTrailerId: 'trl_01',
    assignedTankId: 'tnk_cs_mounted',
  };
  const pgwToRawangPreload20: TransportOrder = {
    ...baseOrder,
    id: 'ord_sg_reset_next',
    lteNumber: 'LTE-SG-RST2',
    pickupLocation: 'CCM / PGW',
    siteId: rawangSite.id,
    siteName: rawangSite.name,
    stops: [{ siteId: rawangSite.id, siteName: rawangSite.name, volumeTons: 24 }],
    collectionDate: '2026-12-20',
    deliveryDate: '2026-12-21',
    status: 'unassigned',
    assignedDriverId: '',
    assignedTruckId: '',
    assignedTrailerId: '',
    assignedTankId: '',
  };
  const resetCtx = resolveOutstationChainContext(
    'trk_main',
    'drv_valid',
    pgwToRawangPreload20,
    [sgDelivered20],
    new Map([
      [beechamSite.id, beechamSite],
      [rawangSite.id, rawangSite],
    ])
  );
  assert.equal(resetCtx.startLocation, undefined);
  assert.equal(resetCtx.involvesOutstationChain, false);
});

test('2-driver orders work across Share Daily, conflicts, swap, and move without roles', () => {
  const drvSenior: DriverRecordView = {
    ...drivers[0],
    id: 'drv_2d_sr',
    name: 'Azlan Bin Omar',
    mainTruckId: 'trk_2d_1',
    customerTrainings: {},
    driverPasses: {},
    jurongIslandPass: { passNo: '', sponsoredBy: '', issuedOn: '', expiryDate: '' },
  };
  const drvSecond: DriverRecordView = {
    ...drivers[0],
    id: 'drv_2d_tr',
    name: 'Bakar Bin Ali',
    mainTruckId: 'trk_2d_2',
    customerTrainings: {},
    driverPasses: {},
    jurongIslandPass: { passNo: '', sponsoredBy: '', issuedOn: '', expiryDate: '' },
  };
  const trk1: Truck = {
    ...trucks[0],
    id: 'trk_2d_1',
    plateNumber: 'JQT 4838',
    mainProduct: 'CSL',
  };
  const trk2: Truck = {
    ...trucks[0],
    id: 'trk_2d_2',
    plateNumber: 'JXQ 1938',
    mainProduct: 'CSL',
  };

  assert.equal(
    formatOrderDriversLabel({
      primaryName: 'azlan',
      secondaryName: 'bakar',
    }),
    'azlan + bakar'
  );
  assert.equal(
    formatOrderDriversLabel({
      primaryName: 'AZLAN',
      secondaryName: '',
    }),
    'AZLAN'
  );

  const ordTwoDrivers: TransportOrder = {
    ...baseOrder,
    id: 'ord_2d_main',
    lteNumber: 'LTE-2D-MAIN',
    customerName: 'CAL',
    pickupLocation: 'PGW',
    siteName: 'CCPL',
    cargoType: 'CSL',
    volumeTons: 24,
    collectionDate: '2026-12-28',
    deliveryDate: '2026-12-28',
    status: 'assigned',
    assignedDriverId: drvSenior.id,
    secondaryDriverId: drvSecond.id,
    assignedTruckId: trk1.id,
    stops: [{ siteId: 's_ccpl', siteName: 'CCPL', volumeTons: 24 }],
  };
  const ordTwoDriversRelief: TransportOrder = {
    ...ordTwoDrivers,
    id: 'ord_2d_relief',
    lteNumber: 'LTE-2D-REL',
    siteName: 'Tuas',
    assignedDriverId: drvSecond.id,
    secondaryDriverId: drvSenior.id,
    assignedTruckId: trk1.id, // relief primary driver on trk1
    stops: [{ siteId: 's_tuas', siteName: 'Tuas', volumeTons: 24 }],
  };

  // Share Daily text formatting (including relief driver + 2nd driver)
  const sheetMain = buildDailyShareSheetData({
    dateIso: '2026-12-28',
    orders: [ordTwoDrivers],
    trucks: [trk1, trk2],
    drivers: [drvSenior, drvSecond],
  });
  assert.ok(
    formatDailyShareSheetText(sheetMain).includes('JQT4838  cal-pgw-ccpl 24  —  azlan + bakar')
  );

  const sheetRelief = buildDailyShareSheetData({
    dateIso: '2026-12-28',
    orders: [ordTwoDriversRelief],
    trucks: [trk1, trk2],
    drivers: [drvSenior, drvSecond],
  });
  assert.ok(
    formatDailyShareSheetText(sheetRelief).includes(
      'JQT4838  cal-pgw-tuas 24  —  bakar (relief) + azlan'
    )
  );

  // Conflict detection flags 2nd driver as busy
  const otherOrder: TransportOrder = {
    ...baseOrder,
    id: 'ord_2d_other',
    lteNumber: 'LTE-2D-OTH',
    collectionDate: '2026-12-28',
    deliveryDate: '2026-12-28',
    status: 'unassigned',
    assignedDriverId: '',
    assignedTruckId: '',
    assignedTrailerId: '',
    assignedTankId: '',
    stops: [{ siteId: 's_ccpl', siteName: 'CCPL', volumeTons: 24 }],
  };
  const analysis = analyzeOrderAssignments(
    otherOrder,
    [rawangSite],
    [drvSenior, drvSecond],
    [trk1, trk2],
    trailers,
    tanks,
    [ordTwoDrivers, otherOrder],
    [],
    [],
    defaultProducts,
    collectionPoints
  );
  assert.ok(
    (analysis.driverConflicts[drvSecond.id] ?? []).some((c) =>
      c.lteNumber.includes('LTE-2D-MAIN (2nd driver)')
    )
  );

  // Swap transfers secondary driver cleanly
  const [updA, updB] = buildSwapOrdersUpdate(ordTwoDrivers, otherOrder);
  assert.equal(updA.secondaryDriverId, '');
  assert.equal(updB.secondaryDriverId, drvSecond.id);

  // Move keeps secondary driver unless primary becomes the same person
  const moveKeep = buildMoveOrderUpdate({
    order: ordTwoDrivers,
    targetRow: {
      rowId: 'row_keep',
      unitCode: 'CSL 1',
      isReliefDriver: false,
      productGroup: 'CSL',
      driver: drvSenior,
      truck: trk1,
      trailer: null,
      tank: null,
      plateNumber: trk1.plateNumber,
      trailerCode: '',
      tankCode: '',
      productLabel: 'CSL',
      capacityLabel: '',
      specLabel: '',
      driverName: drvSenior.name,
      driverShortName: 'AZLAN',
      dateJoined: '',
      phone: '',
      isStandaloneCargo: false,
    },
  });
  assert.equal(moveKeep.secondaryDriverId, drvSecond.id);

  const moveSame = buildMoveOrderUpdate({
    order: ordTwoDrivers,
    targetRow: {
      rowId: 'row_same',
      unitCode: 'CSL 2',
      isReliefDriver: false,
      productGroup: 'CSL',
      driver: drvSecond,
      truck: trk2,
      trailer: null,
      tank: null,
      plateNumber: trk2.plateNumber,
      trailerCode: '',
      tankCode: '',
      productLabel: 'CSL',
      capacityLabel: '',
      specLabel: '',
      driverName: drvSecond.name,
      driverShortName: 'BAKAR',
      dateJoined: '',
      phone: '',
      isStandaloneCargo: false,
    },
  });
  assert.equal(moveSame.secondaryDriverId, '');
});

test('Same-day turnaround rejects Rawang -> CIFE as a smooth chain and ranks nearer Tuas -> CIFE ahead with long_deadhead warning on Rawang', () => {
  // Distance/region helpers
  assert.equal(isNearbyTurnaround('Tuas', 'CIFE'), true);
  assert.equal(isNearbyTurnaround('Rawang', 'TMKCB'), true);
  assert.equal(isNearbyTurnaround('Customs (SG)', 'CIFE'), true);
  assert.equal(isNearbyTurnaround('Rawang', 'CIFE'), false);
  assert.equal(isNearbyTurnaround('Penang', 'Kuantan'), false);

  const rawangToCife = isLongRepositioningLeg('Rawang', 'CIFE');
  assert.equal(rawangToCife.isLong, true);
  assert.ok(rawangToCife.approxKm > 300);

  const tuasToCife = isLongRepositioningLeg('Tuas', 'CIFE');
  assert.equal(tuasToCife.isLong, false);
  assert.ok(tuasToCife.approxKm < 25);

  const penangToKuantan = isLongRepositioningLeg('Penang', 'Kuantan');
  assert.equal(penangToKuantan.isLong, true);

  const pgSite: CustomerSite = {
    id: 'site_pg_hypo_local',
    ownerId: 'user_1',
    name: 'Pasir Gudang Plant',
    customerName: 'PG Customer',
    zone: 'Pasir Gudang',
    sicNeeded: false,
    sicTrainingKey: '',
    requiresHazmat: true,
    notes: '',
  };
  const tuasSite: CustomerSite = {
    id: 'site_tuas_hypo',
    ownerId: 'user_1',
    name: 'Tuas Water Treatment',
    customerName: 'Tuas Customer',
    zone: 'Tuas',
    sicNeeded: false,
    sicTrainingKey: '',
    requiresHazmat: true,
    notes: '',
  };
  const rawangOpen: CustomerSite = {
    id: 'site_rawang_hypo',
    ownerId: 'user_1',
    name: 'Rawang Chemical Plant',
    customerName: 'Rawang Customer',
    zone: 'Rawang',
    sicNeeded: false,
    sicTrainingKey: '',
    requiresHazmat: true,
    notes: '',
  };
  const cifeOpen: CollectionPoint = {
    ...collectionPoints[0],
    id: 'cp_cife_open',
    name: 'CIFE',
    zone: 'Jurong Island',
    sicNeeded: false,
    sicTrainingKey: '',
  };

  const trkHilmi: Truck = {
    ...trucks[0],
    id: 'trk_jxq1938',
    plateNumber: 'JXQ1938',
    mainProduct: 'HYPO',
    homeDepot: 'Senai',
  };
  const trkFandy: Truck = {
    ...trucks[0],
    id: 'trk_jwq7738',
    plateNumber: 'JWQ7738',
    mainProduct: 'HYPO',
    homeDepot: 'Senai',
  };
  const drvHilmi: DriverRecordView = {
    ...drivers[0],
    id: 'drv_hilmi_hypo',
    name: 'Muhamad Hilmi Bin Othman',
    mainTruckId: trkHilmi.id,
    allowedProducts: ['HYPO'],
    homeDepot: 'Senai',
  };
  const drvFandy: DriverRecordView = {
    ...drivers[0],
    id: 'drv_fandy_hypo',
    name: 'Mohd Fandy Lim Bin Mahzan',
    mainTruckId: trkFandy.id,
    allowedProducts: ['HYPO'],
    homeDepot: 'Senai',
  };
  const trlHilmi: Trailer = {
    ...trailers[0],
    id: 'trl_ja7778',
    trailerCode: 'T/JA7778',
    mainTruckId: trkHilmi.id,
    homeDepot: 'Senai',
  };
  const trlFandy: Trailer = {
    ...trailers[0],
    id: 'trl_ja7075',
    trailerCode: 'T/JA7075',
    mainTruckId: trkFandy.id,
    homeDepot: 'Senai',
  };
  const tnkHilmi: Tank = {
    ...tanks[0],
    id: 'tnk_spcu_hilmi',
    tankCode: 'SPCU240619-2',
    product: 'HYPO',
    capacityLiters: 24000,
    currentTrailerId: trlHilmi.id,
  };
  const tnkFandy: Tank = {
    ...tanks[0],
    id: 'tnk_spcu_fandy',
    tankCode: 'SPCU230317-3',
    product: 'HYPO',
    capacityLiters: 24000,
    currentTrailerId: trlFandy.id,
  };

  // JXQ1938 finishes in Rawang (Selangor) on 2026-12-15
  const prevRawangOrder: TransportOrder = {
    ...baseOrder,
    id: 'ord_46376',
    lteNumber: '46376',
    cargoType: 'HYPO',
    volumeTons: 20,
    pickupLocation: 'CCM / PGW',
    siteId: rawangOpen.id,
    siteName: rawangOpen.name,
    stops: [{ siteId: rawangOpen.id, siteName: rawangOpen.name, volumeTons: 20 }],
    collectionDate: '2026-12-14',
    deliveryDate: '2026-12-15',
    status: 'assigned',
    assignedDriverId: drvHilmi.id,
    assignedTruckId: trkHilmi.id,
    assignedTrailerId: trlHilmi.id,
    assignedTankId: tnkHilmi.id,
  };
  // JWQ7738 finishes in Tuas (Singapore) on 2026-12-15
  const prevTuasOrder: TransportOrder = {
    ...baseOrder,
    id: 'ord_46375',
    lteNumber: '46375',
    cargoType: 'HYPO',
    volumeTons: 20,
    pickupLocation: 'CCM / PGW',
    siteId: tuasSite.id,
    siteName: tuasSite.name,
    stops: [{ siteId: tuasSite.id, siteName: tuasSite.name, volumeTons: 20 }],
    collectionDate: '2026-12-15',
    deliveryDate: '2026-12-15',
    status: 'assigned',
    assignedDriverId: drvFandy.id,
    assignedTruckId: trkFandy.id,
    assignedTrailerId: trlFandy.id,
    assignedTankId: tnkFandy.id,
  };
  // Target order collects at CIFE on 2026-12-15 -> delivers to Pasir Gudang on 2026-12-16
  const targetCifeOrder: TransportOrder = {
    ...baseOrder,
    id: 'ord_cife_target',
    lteNumber: '46380',
    cargoType: 'HYPO',
    volumeTons: 20,
    pickupLocation: 'CIFE',
    siteId: pgSite.id,
    siteName: pgSite.name,
    stops: [{ siteId: pgSite.id, siteName: pgSite.name, volumeTons: 20 }],
    collectionDate: '2026-12-15',
    deliveryDate: '2026-12-16',
    status: 'unassigned',
    assignedDriverId: '',
    assignedTruckId: '',
    assignedTrailerId: '',
    assignedTankId: '',
  };

  const analysis = analyzeOrderAssignments(
    targetCifeOrder,
    [pgSite, tuasSite, rawangOpen],
    [drvHilmi, drvFandy],
    [trkHilmi, trkFandy],
    [trlHilmi, trlFandy],
    [tnkHilmi, tnkFandy],
    [prevRawangOrder, prevTuasOrder, targetCifeOrder],
    [],
    [],
    defaultProducts,
    [cifeOpen]
  );

  const fandyCand = analysis.candidates.find((c) => c.truck.id === trkFandy.id);
  const hilmiCand = analysis.candidates.find((c) => c.truck.id === trkHilmi.id);
  assert.ok(fandyCand && hilmiCand);

  // Tuas -> CIFE MUST rank #1 above Rawang -> CIFE
  assert.equal(analysis.candidates[0]?.truck.id, trkFandy.id);
  assert.equal(fandyCand.routeAnalysis.startLocationLabel, 'Tuas');
  assert.equal(fandyCand.routeAnalysis.hasLongDeadhead, false);
  assert.equal(fandyCand.routeAnalysis.routeFlow, 'smooth');
  assert.ok(fandyCand.score > hilmiCand.score);

  // Rawang -> CIFE MUST NOT be a smooth chain; it is flagged as long_deadhead with warning
  assert.equal(hilmiCand.routeAnalysis.startLocationLabel, 'Rawang');
  assert.equal(hilmiCand.isChainedRoute, false);
  assert.equal(hilmiCand.routeAnalysis.hasLongDeadhead, true);
  assert.equal(hilmiCand.routeAnalysis.routeFlow, 'long_deadhead');
  assert.ok((hilmiCand.routeAnalysis.longDeadheadKm ?? 0) > 300);
  assert.ok(
    hilmiCand.warnings.some((w) => w.toLowerCase().includes('long repositioning')),
    'Should warn dispatcher about Rawang -> CIFE long repositioning'
  );
});

test('Routing and scoring ignore home depot and tank fill %, keep open routes clean, allow Nilai -> Banting nearby chain, and scope backtrack checks to a single order', () => {
  const pgSite: CustomerSite = {
    ...nonSicSite,
    id: 'site_neutral_pg',
    name: 'Pasir Gudang Plant',
    zone: 'Pasir Gudang',
    sicNeeded: false,
    sicTrainingKey: '',
  };
  const pgPickup: CollectionPoint = {
    ...collectionPoints[0],
    id: 'cp_neutral_pg',
    name: 'PGW',
    zone: 'Pasir Gudang',
    sicNeeded: false,
    sicTrainingKey: '',
  };
  const trkPg: Truck = {
    ...trucks[0],
    id: 'trk_neutral_pg',
    plateNumber: 'JPA1001',
    unitCode: 'N1',
    truckClass: 'prime_mover',
    mainProduct: 'HYPO',
    homeDepot: 'Pasir Gudang',
    status: 'available',
  };
  const trkSenai: Truck = {
    ...trkPg,
    id: 'trk_neutral_senai',
    plateNumber: 'JSB2002',
    unitCode: 'N2',
    homeDepot: 'Senai',
  };
  const drvPg: DriverRecordView = {
    ...drivers[0],
    id: 'drv_neutral_pg',
    name: 'Driver PG',
    mainTruckId: trkPg.id,
    allowedProducts: ['HYPO'],
    homeDepot: 'Pasir Gudang',
  };
  const drvSenai: DriverRecordView = {
    ...drivers[0],
    id: 'drv_neutral_senai',
    name: 'Driver Senai',
    mainTruckId: trkSenai.id,
    allowedProducts: ['HYPO'],
    homeDepot: 'Senai',
  };
  const trlPg: Trailer = {
    ...trailers[0],
    id: 'trl_neutral_pg',
    trailerCode: 'T/N1',
    mainTruckId: trkPg.id,
    homeDepot: 'Pasir Gudang',
  };
  const trlSenai: Trailer = {
    ...trailers[0],
    id: 'trl_neutral_senai',
    trailerCode: 'T/N2',
    mainTruckId: trkSenai.id,
    homeDepot: 'Senai',
  };
  // Different tank capacities (24,000 L vs 32,000 L) on the exact same load -> different utilization %, identical score
  const tnkPg: Tank = {
    ...tanks[0],
    id: 'tnk_neutral_pg',
    tankCode: 'TNK-N1',
    product: 'HYPO',
    capacityLiters: 24000,
    currentTrailerId: trlPg.id,
  };
  const tnkSenai: Tank = {
    ...tanks[0],
    id: 'tnk_neutral_senai',
    tankCode: 'TNK-N2',
    product: 'HYPO',
    capacityLiters: 32000,
    currentTrailerId: trlSenai.id,
  };
  const order: TransportOrder = {
    ...baseOrder,
    id: 'ord_neutral_1',
    lteNumber: '47001',
    cargoType: 'HYPO',
    volumeTons: 20,
    pickupLocation: 'PGW',
    siteId: pgSite.id,
    siteName: pgSite.name,
    stops: [{ siteId: pgSite.id, siteName: pgSite.name, volumeTons: 20 }],
    collectionDate: '2026-12-22',
    deliveryDate: '2026-12-22',
    status: 'unassigned',
    assignedDriverId: '',
    assignedTruckId: '',
    assignedTrailerId: '',
    assignedTankId: '',
  };

  // Senai driver/truck/trailer with a bigger 32k tank (lower fill %) listed FIRST to confirm tank fill % does not break ties either
  const analysis = analyzeOrderAssignments(
    order,
    [pgSite],
    [drvSenai, drvPg],
    [trkSenai, trkPg],
    [trlSenai, trlPg],
    [tnkSenai, tnkPg],
    [order],
    [],
    [],
    defaultProducts,
    [pgPickup]
  );
  const pgCand = analysis.candidates.find((c) => c.truck.id === trkPg.id);
  const senaiCand = analysis.candidates.find((c) => c.truck.id === trkSenai.id);
  assert.ok(pgCand && senaiCand);
  assert.ok(pgCand.utilizationPct > senaiCand.utilizationPct);
  assert.equal(pgCand.score, senaiCand.score);
  assert.equal(analysis.candidates[0]?.truck.id, trkSenai.id);
  for (const cand of [pgCand, senaiCand]) {
    assert.equal(cand.routeAnalysis.startLocationLabel, '');
    assert.equal(cand.routeAnalysis.endTargetLabel, '');
    assert.equal(cand.routeAnalysis.emptyLegStatus, 'none');
    const allNotes = [...cand.reasons, ...cand.warnings].join(' | ');
    assert.ok(!/cross-depot|all based at|trailer at |tank fill/i.test(allNotes));
  }

  // Same-country short turnaround (Nilai -> Banting) is accepted as nearby chain
  assert.equal(isNearbyTurnaround('Nilai', 'Banting'), true);

  // Normal reload across prev -> current -> next orders (SG -> PGW -> SG) is NOT flagged as a backtrack
  const reloadRoute = optimizeOrderRoute({
    startLocation: 'Tuas',
    pickupLocation: 'PGW',
    stops: [{ siteId: pgSite.id, siteName: pgSite.name, area: 'Pasir Gudang', volumeTons: 20 }],
    nextChainPickupLocation: 'Jurong Island',
    volumeTons: 20,
    isCargoOrder: false,
    requiredLiters: 16000,
    tankCapacityLiters: 24000,
    isMainCouple: true,
    requiresTankMove: false,
  });
  assert.equal(reloadRoute.hasBacktrack, false);
  assert.equal(reloadRoute.startLocationLabel, 'Tuas');
  assert.equal(reloadRoute.endTargetLabel, 'Jurong Island');
});

test('normalizeSiteProducts and matchesSiteProduct handle empty unrestricted sites, normalization, and filtering', () => {
  // Empty / undefined means all products allowed
  assert.deepEqual(normalizeSiteProducts(undefined), []);
  assert.deepEqual(normalizeSiteProducts([]), []);
  assert.equal(matchesSiteProduct({}, 'HYPO'), true);
  assert.equal(matchesSiteProduct({ products: [] }, 'H2SO4'), true);

  // Deduplicates case-insensitively and normalizes product aliases
  const normalized = normalizeSiteProducts(['hypo', 'HYPO', '  NaOH ', 'h2so4', '']);
  assert.deepEqual(normalized, ['HYPO', 'NaOH', 'H2SO4']);

  // Filtering checks exact product match ignoring case & aliases
  assert.equal(matchesSiteProduct({ products: normalized }, 'HYPO'), true);
  assert.equal(matchesSiteProduct({ products: normalized }, 'NaOH'), true);
  assert.equal(matchesSiteProduct({ products: normalized }, 'KOH'), false);
  assert.equal(matchesSiteProduct({ products: ['KOH'] }, 'KOH'), true);
  assert.equal(matchesSiteProduct({ products: ['KOH'] }, 'HYPO'), false);
});

test('Chaining judges smoothness strictly from the day before, flags far outstation starts, surfaces long repositioning notices, and prefers closer empty legs', () => {
  const penangSite: CustomerSite = {
    id: 'site_penang_chain',
    ownerId: 'user_1',
    name: 'Penang Plant',
    customerName: 'North Customer',
    zone: 'Penang',
    sicNeeded: false,
    sicTrainingKey: '',
    requiresHazmat: true,
    notes: '',
  };
  const pgSite: CustomerSite = {
    id: 'site_pg_chain',
    ownerId: 'user_1',
    name: 'PG Plant',
    customerName: 'PG Customer',
    zone: 'Pasir Gudang',
    sicNeeded: false,
    sicTrainingKey: '',
    requiresHazmat: true,
    notes: '',
  };
  const bantingPickup: CollectionPoint = {
    ...collectionPoints[0],
    id: 'cp_banting_chain',
    name: 'Banting',
    zone: 'Banting',
    sicNeeded: false,
    sicTrainingKey: '',
  };
  const pgPickup: CollectionPoint = {
    ...collectionPoints[0],
    id: 'cp_pg_chain',
    name: 'PGW',
    zone: 'Pasir Gudang',
    sicNeeded: false,
    sicTrainingKey: '',
  };

  // 1. Future order alone does NOT mark smooth_chain or trigger long_deadhead on today's order
  const futureOnlyRoute = optimizeOrderRoute({
    pickupLocation: 'PGW',
    nextChainPickupLocation: 'Penang',
    stops: [{ siteId: pgSite.id, siteName: pgSite.name, area: 'Pasir Gudang', volumeTons: 20 }],
    volumeTons: 20,
    requiredLiters: 16000,
    tankCapacityLiters: 24000,
    isMainCouple: true,
  });
  assert.equal(futureOnlyRoute.isSmoothChain, false);
  assert.equal(futureOnlyRoute.hasLongDeadhead, false);
  assert.equal(futureOnlyRoute.routeFlow, 'smooth');
  assert.equal(futureOnlyRoute.endTargetLabel, 'Penang');

  // 2. Smooth start from the day before stays smooth even if a far next-day pickup exists
  const smoothFromPrevRoute = optimizeOrderRoute({
    startLocation: 'Tuas',
    pickupLocation: 'CIFE',
    nextChainPickupLocation: 'Penang',
    stops: [{ siteId: pgSite.id, siteName: pgSite.name, area: 'Pasir Gudang', volumeTons: 20 }],
    volumeTons: 20,
    requiredLiters: 16000,
    tankCapacityLiters: 24000,
    isMainCouple: true,
  });
  assert.equal(smoothFromPrevRoute.isSmoothChain, true);
  assert.equal(smoothFromPrevRoute.hasLongDeadhead, false);
  assert.equal(smoothFromPrevRoute.routeFlow, 'smooth_chain');
  assert.equal(smoothFromPrevRoute.routeEfficiencyPoints, 20);

  // 3. Close previous-day chain (<= 30 km) scores higher than 31-90 km chain
  const nearbyChainRoute = optimizeOrderRoute({
    startLocation: 'Rawang',
    pickupLocation: 'Banting',
    stops: [{ siteId: pgSite.id, siteName: pgSite.name, area: 'Pasir Gudang', volumeTons: 20 }],
    volumeTons: 20,
    requiredLiters: 16000,
    tankCapacityLiters: 24000,
    isMainCouple: true,
  });
  assert.equal(nearbyChainRoute.routeFlow, 'smooth_chain');
  assert.equal(nearbyChainRoute.routeEfficiencyPoints, 18);
  assert.ok(smoothFromPrevRoute.routeEfficiencyPoints > nearbyChainRoute.routeEfficiencyPoints);

  // 4. Truck finishing in Penang yesterday before a Pasir Gudang pickup today is flagged as long_deadhead
  //    with a visible concise warning and ranks below an open truck.
  const trkFar: Truck = { ...trucks[0], id: 'trk_far_pg', plateNumber: 'JAA1111', mainProduct: 'HYPO', homeDepot: 'Senai' };
  const trkOpen: Truck = { ...trucks[0], id: 'trk_open_pg', plateNumber: 'JBB2222', mainProduct: 'HYPO', homeDepot: 'Senai' };
  const drvFar: DriverRecordView = { ...drivers[0], id: 'drv_far_pg', name: 'Far Driver', mainTruckId: trkFar.id, allowedProducts: ['HYPO'] };
  const drvOpen: DriverRecordView = { ...drivers[0], id: 'drv_open_pg', name: 'Open Driver', mainTruckId: trkOpen.id, allowedProducts: ['HYPO'] };
  const trlFar: Trailer = { ...trailers[0], id: 'trl_far_pg', trailerCode: 'T/F1', mainTruckId: trkFar.id };
  const trlOpen: Trailer = { ...trailers[0], id: 'trl_open_pg', trailerCode: 'T/O1', mainTruckId: trkOpen.id };
  const tnkFar: Tank = { ...tanks[0], id: 'tnk_far_pg', tankCode: 'TNK-F1', product: 'HYPO', capacityLiters: 24000, currentTrailerId: trlFar.id };
  const tnkOpen: Tank = { ...tanks[0], id: 'tnk_open_pg', tankCode: 'TNK-O1', product: 'HYPO', capacityLiters: 24000, currentTrailerId: trlOpen.id };

  const yesterdayPenang: TransportOrder = {
    ...baseOrder,
    id: 'ord_penang_prev',
    lteNumber: '48001',
    cargoType: 'HYPO',
    volumeTons: 20,
    pickupLocation: 'Banting',
    siteId: penangSite.id,
    siteName: penangSite.name,
    stops: [{ siteId: penangSite.id, siteName: penangSite.name, volumeTons: 20 }],
    collectionDate: '2026-12-20',
    deliveryDate: '2026-12-21',
    status: 'assigned',
    assignedDriverId: drvFar.id,
    assignedTruckId: trkFar.id,
    assignedTrailerId: trlFar.id,
    assignedTankId: tnkFar.id,
  };
  const todayPg: TransportOrder = {
    ...baseOrder,
    id: 'ord_pg_today',
    lteNumber: '48002',
    cargoType: 'HYPO',
    volumeTons: 20,
    pickupLocation: 'PGW',
    siteId: pgSite.id,
    siteName: pgSite.name,
    stops: [{ siteId: pgSite.id, siteName: pgSite.name, volumeTons: 20 }],
    collectionDate: '2026-12-22',
    deliveryDate: '2026-12-22',
    status: 'unassigned',
    assignedDriverId: '',
    assignedTruckId: '',
    assignedTrailerId: '',
    assignedTankId: '',
  };

  const analysis = analyzeOrderAssignments(
    todayPg,
    [penangSite, pgSite],
    [drvFar, drvOpen],
    [trkFar, trkOpen],
    [trlFar, trlOpen],
    [tnkFar, tnkOpen],
    [yesterdayPenang, todayPg],
    [],
    [],
    defaultProducts,
    [bantingPickup, pgPickup]
  );
  assert.equal(analysis.candidates[0]?.truck.id, trkOpen.id);
  const farCand = analysis.candidates.find((c) => c.truck.id === trkFar.id);
  assert.ok(farCand);
  assert.equal(farCand.routeAnalysis.startLocationLabel, 'Penang');
  assert.equal(farCand.routeAnalysis.hasLongDeadhead, true);
  assert.equal(farCand.isChainedRoute, false);
  const farNotices = getConciseCandidateNotices(farCand);
  assert.ok(
    farNotices.some((n) => n.toLowerCase().includes('long repositioning')),
    'Concise candidate notices must surface long repositioning warning'
  );
});



