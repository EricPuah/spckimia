import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CalendarClock,
  CheckCircle2,
  Container,
  Link2,
  Route,
  ShieldAlert,
  ShieldCheck,
  SlidersHorizontal,
  Truck as TruckIcon,
  UserCheck,
  UserX,
  X,
  XCircle,
} from 'lucide-react';
import {
  TRUCK_CLASS_LABELS,
  getCustomerSicSpec,
  getOrderCollectionDate,
  getTankCapacityLiters,
  isCargoProduct,
  normalizeProductName,
  normalizeTruckClass,
  truckCanPullTrailer,
  type CollectionPoint,
  type CustomerSicSpec,
  type CustomerSite,
  type DriverLeave,
  type DriverRecordView,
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
} from '../types/logistics';
import {
  analyzeOrderAssignments,
  compareUnitCodes,
  evaluateManualAssignment,
  findDriverLeaveOnDate,
  findMonsantoReservedTank,
  findMonsantoReservedTrailer,
  findTrailerMaintenanceOnDate,
  findTruckMaintenanceOnDate,
  getConciseCandidateNotices,
  getDriverUnitCode,
  getResolvedTruckUnitCode,
  sortDriversByUnitCode,
  type AssignmentCandidate,
} from '../utils/dispatchEngine';
import { ProductBadge } from './ProductBadge';
import { RequiredMark } from './RequiredMark';
import { SortControl, type SortDirection } from './SortControl';

interface AssignmentModalProps {
  order: TransportOrder | null;
  preferredTruckId?: string;
  preferredDriverId?: string;
  sites: CustomerSite[];
  collectionPoints?: CollectionPoint[];
  products?: ProductConfig[];
  drivers: DriverRecordView[];
  driverLeaves: DriverLeave[];
  trainingBookings?: DriverTrainingBooking[];
  sicCatalog?: CustomerSicSpec[];
  trucks: Truck[];
  vehicleExpiryRecords?: VehicleExpiryRecord[];
  maintenancePlans?: MaintenancePlan[];
  truckMovements?: TruckMovement[];
  workshops?: Workshop[];
  trailers: Trailer[];
  tanks: Tank[];
  allOrders: TransportOrder[];
  onClose: () => void;
  onClearAssignment?: (orderId: string) => Promise<void>;
  onConfirmAssignment: (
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
  ) => Promise<void>;
}

type MatchSortBy = 'couple_score' | 'flow';

export function AssignmentModal({
  order,
  preferredTruckId,
  preferredDriverId,
  sites,
  collectionPoints = [],
  products = [],
  drivers,
  driverLeaves,
  trainingBookings = [],
  sicCatalog,
  trucks,
  vehicleExpiryRecords = [],
  maintenancePlans = [],
  truckMovements = [],
  workshops = [],
  trailers,
  tanks,
  allOrders,
  onClose,
  onClearAssignment,
  onConfirmAssignment,
}: AssignmentModalProps) {
  const [viewMode, setViewMode] = useState<'match' | 'disqualified'>('match');
  const [showAlternates, setShowAlternates] = useState(false);
  const [matchSortBy, setMatchSortBy] = useState<MatchSortBy>('couple_score');
  const [matchSortDir, setMatchSortDir] = useState<SortDirection>('desc');
  const [selectedIdx, setSelectedIdx] = useState(0);
  const [saving, setSaving] = useState(false);

  // Manual assignment state (tank automatically follows the selected trailer)
  const [manualDriverId, setManualDriverId] = useState('');
  const [manualTruckId, setManualTruckId] = useState('');
  const [manualTrailerId, setManualTrailerId] = useState('');
  const [secondaryDriverId, setSecondaryDriverId] = useState('');

  const analysis = useMemo(() => {
    if (!order) return null;
    return analyzeOrderAssignments(
      order,
      sites,
      drivers,
      trucks,
      trailers,
      tanks,
      allOrders,
      driverLeaves,
      maintenancePlans,
      products,
      collectionPoints,
      truckMovements,
      workshops,
      trainingBookings,
      sicCatalog,
      preferredTruckId || preferredDriverId
        ? {
            preferredTruckId,
            preferredDriverId,
          }
        : undefined
    );
  }, [
    order,
    preferredTruckId,
    preferredDriverId,
    sites,
    collectionPoints,
    products,
    drivers,
    driverLeaves,
    trainingBookings,
    sicCatalog,
    trucks,
    maintenancePlans,
    truckMovements,
    workshops,
    trailers,
    tanks,
    allOrders,
  ]);

  useEffect(() => {
    if (!order || !analysis) return;
    setViewMode('match');
    setShowAlternates(false);
    setSelectedIdx(0);
    setMatchSortBy('couple_score');
    setMatchSortDir('desc');

    const top = analysis.candidates[0];
    const reservedTrailer = findMonsantoReservedTrailer(trailers);
    setManualDriverId(order.assignedDriverId || top?.driver.id || '');
    setSecondaryDriverId(
      order.secondaryDriverId && order.secondaryDriverId !== (order.assignedDriverId || top?.driver.id || '')
        ? order.secondaryDriverId
        : ''
    );
    setManualTruckId(order.assignedTruckId || top?.truck.id || '');
    setManualTrailerId(
      order.assignedTrailerId ||
        top?.trailer?.id ||
        (!isCargoProduct(order.cargoType) && analysis.isMonsantoDelivery && reservedTrailer
          ? reservedTrailer.id
          : '')
    );
  }, [order?.id, preferredTruckId, preferredDriverId]); // eslint-disable-line react-hooks/exhaustive-deps

  const truckMap = useMemo(() => new Map(trucks.map((t) => [t.id, t])), [trucks]);
  const trailerMap = useMemo(() => new Map(trailers.map((r) => [r.id, r])), [trailers]);
  const isCargoOrder = order ? isCargoProduct(order.cargoType) : false;
  const reservedMonsantoTrailer = useMemo(
    () => findMonsantoReservedTrailer(trailers),
    [trailers]
  );
  const reservedMonsantoTank = useMemo(
    () => findMonsantoReservedTank(tanks, trailers),
    [tanks, trailers]
  );

  const visibleCandidates = useMemo(() => {
    if (!analysis) return [];
    const base =
      analysis.hasFullFixedCoupleCandidate && !showAlternates
        ? analysis.candidates.filter((c) => c.isFullFixedCouple)
        : analysis.candidates;

    const dir = matchSortDir === 'asc' ? 1 : -1;
    if (matchSortBy === 'couple_score') {
      return dir === -1 ? [...base] : [...base].reverse();
    }
    const flowRank = (cand: AssignmentCandidate) =>
      cand.isChainedRoute
        ? 2
        : cand.routeAnalysis.hasBacktrack || cand.routeAnalysis.hasLongDeadhead
        ? 0
        : 1;
    return [...base].sort((a, b) => {
      switch (matchSortBy) {
        case 'flow':
          return (flowRank(a) - flowRank(b)) * dir;
        default:
          return 0;
      }
    });
  }, [analysis, showAlternates, matchSortBy, matchSortDir]);

  const derivedManualTank = useMemo(() => {
    if (isCargoOrder || !manualTrailerId) return null;
    return tanks.find((k) => k.currentTrailerId === manualTrailerId) ?? null;
  }, [isCargoOrder, manualTrailerId, tanks]);

  const manualEvaluation = useMemo(() => {
    if (!order || !analysis) return null;
    const drv = drivers.find((d) => d.id === manualDriverId) ?? null;
    const trk = trucks.find((t) => t.id === manualTruckId) ?? null;
    const trl = isCargoOrder ? null : trailers.find((r) => r.id === manualTrailerId) ?? null;
    return evaluateManualAssignment({
      order,
      analysis,
      driver: drv,
      truck: trk,
      trailer: trl,
      tank: derivedManualTank,
      sites,
      drivers,
      trucks,
      trailers,
      tanks,
      allOrders,
      driverLeaves,
      maintenancePlans,
      products,
      collectionPoints,
      truckMovements,
      workshops,
      trainingBookings,
      sicCatalog,
    });
  }, [
    order,
    analysis,
    drivers,
    trucks,
    trailers,
    tanks,
    manualDriverId,
    manualTruckId,
    manualTrailerId,
    derivedManualTank,
    isCargoOrder,
    sites,
    allOrders,
    driverLeaves,
    trainingBookings,
    sicCatalog,
    maintenancePlans,
    products,
    collectionPoints,
    truckMovements,
    workshops,
  ]);

  if (!order || !analysis) return null;

  const activeCandidate: AssignmentCandidate | null =
    visibleCandidates[selectedIdx] ?? visibleCandidates[0] ?? null;

  const alternateCount =
    analysis.hasFullFixedCoupleCandidate
      ? analysis.candidates.length -
        analysis.candidates.filter((c) => c.isFullFixedCouple).length
      : 0;

  const handleManualDriverChange = (nextDriverId: string) => {
    setManualDriverId(nextDriverId);
    if (nextDriverId && nextDriverId === secondaryDriverId) {
      setSecondaryDriverId('');
    }
    const drv = drivers.find((d) => d.id === nextDriverId);
    if (!drv?.mainTruckId) return;
    const mainTruck = truckMap.get(drv.mainTruckId);
    if (!mainTruck) return;
    setManualTruckId(mainTruck.id);
    if (!isCargoOrder && truckCanPullTrailer(normalizeTruckClass(mainTruck.truckClass))) {
      if (analysis.isMonsantoDelivery && reservedMonsantoTrailer) {
        setManualTrailerId(reservedMonsantoTrailer.id);
      } else {
        const coupledTrailer = trailers.find((r) => r.mainTruckId === mainTruck.id);
        if (coupledTrailer) {
          setManualTrailerId(coupledTrailer.id);
        }
      }
    } else if (isCargoOrder) {
      setManualTrailerId('');
    }
  };

  const handleManualTruckChange = (nextTruckId: string) => {
    setManualTruckId(nextTruckId);
    const trk = truckMap.get(nextTruckId);
    if (!trk) return;
    if (!isCargoOrder && truckCanPullTrailer(normalizeTruckClass(trk.truckClass))) {
      if (analysis.isMonsantoDelivery && reservedMonsantoTrailer) {
        setManualTrailerId(reservedMonsantoTrailer.id);
      } else {
        const coupledTrailer = trailers.find((r) => r.mainTruckId === trk.id);
        if (coupledTrailer) {
          setManualTrailerId(coupledTrailer.id);
        }
      }
    }
  };

  const handleManualTrailerChange = (nextTrailerId: string) => {
    setManualTrailerId(nextTrailerId);
  };

  const handleConfirm = async (candidate: AssignmentCandidate) => {
    setSaving(true);
    try {
      const validSecondId =
        secondaryDriverId && secondaryDriverId !== candidate.driver.id ? secondaryDriverId : '';
      const baseNotes = getConciseCandidateNotices(candidate).slice(0, 3).join(' · ');
      const secondTag = validSecondId ? '2nd driver assigned' : '';
      const conciseNotes = [baseNotes, secondTag].filter(Boolean).join(' · ').slice(0, 290);
      await onConfirmAssignment(order.id, {
        driverId: candidate.driver.id,
        secondaryDriverId: validSecondId,
        truckId: candidate.truck.id,
        trailerId: candidate.trailer?.id ?? '',
        tankId: candidate.tank?.id ?? '',
        score: candidate.score,
        notes: conciseNotes || 'Preferred fixed couple',
      });
      onClose();
    } finally {
      setSaving(false);
    }
  };

  const handleClear = async () => {
    if (!onClearAssignment) return;
    setSaving(true);
    try {
      await onClearAssignment(order.id);
      onClose();
    } finally {
      setSaving(false);
    }
  };

  const handleConfirmManual = async () => {
    if (!manualDriverId || !manualTruckId || !manualEvaluation) return;
    if (!isCargoOrder && !manualTrailerId) return;
    setSaving(true);
    try {
      const validSecondId =
        secondaryDriverId && secondaryDriverId !== manualDriverId ? secondaryDriverId : '';
      const noteParts = [
        manualEvaluation.coupleLabel,
        manualEvaluation.eligible ? 'Manual assignment verified' : 'Manual override',
      ];
      if (validSecondId) {
        noteParts.push('2nd driver assigned');
      }
      if (manualEvaluation.blockers.length > 0) {
        noteParts.push(manualEvaluation.blockers[0]);
      }
      await onConfirmAssignment(order.id, {
        driverId: manualDriverId,
        secondaryDriverId: validSecondId,
        truckId: manualTruckId,
        trailerId: isCargoOrder ? '' : manualTrailerId,
        tankId: isCargoOrder ? '' : (derivedManualTank?.id ?? ''),
        score: manualEvaluation.score,
        notes: noteParts.join(' · ').slice(0, 290),
      });
      onClose();
    } finally {
      setSaving(false);
    }
  };

  const sortedDrivers = sortDriversByUnitCode(drivers, trucks, vehicleExpiryRecords);
  const sortedTrucks = [...trucks].sort((a, b) => {
    const ucA = getResolvedTruckUnitCode(a, vehicleExpiryRecords);
    const ucB = getResolvedTruckUnitCode(b, vehicleExpiryRecords);
    const cmp = compareUnitCodes(ucA, ucB);
    return cmp !== 0 ? cmp : a.plateNumber.localeCompare(b.plateNumber);
  });
  const sortedTrailers = [...trailers].sort((a, b) => a.trailerCode.localeCompare(b.trailerCode));
  const orderColDate = getOrderCollectionDate(order);
  const orderDelDate = order.deliveryDate;
  const selectedManualTruck = manualTruckId ? truckMap.get(manualTruckId) ?? null : null;
  const selectedManualTrailer = manualTrailerId ? trailerMap.get(manualTrailerId) ?? null : null;
  const selectedManualTruckMaint = selectedManualTruck
    ? findTruckMaintenanceOnDate(selectedManualTruck.id, orderColDate, maintenancePlans, orderDelDate)
    : null;
  const selectedManualTrailerMaint = selectedManualTrailer
    ? findTrailerMaintenanceOnDate(selectedManualTrailer.id, orderColDate, maintenancePlans, orderDelDate)
    : null;
  const manualTruckUnavailable = Boolean(
    selectedManualTruck && (selectedManualTruck.status === 'maintenance' || selectedManualTruckMaint)
  );
  const manualTrailerUnavailable = Boolean(
    selectedManualTrailer &&
      (selectedManualTrailer.status === 'maintenance' || selectedManualTrailerMaint)
  );

  const sameDayTotal =
    analysis.sameDayAssignedOrders.length + analysis.sameDayUnassignedOrders.length;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="assignment-modal-title"
      className="fixed inset-0 z-[100] flex items-center justify-center p-2 sm:p-4 bg-slate-900/50"
    >
      <div className="bg-white border border-slate-200 rounded-xl w-full max-w-6xl max-h-[92dvh] flex flex-col shadow-xl">
        <div className="px-4 sm:px-6 py-3.5 sm:py-4 border-b border-slate-200 flex items-center justify-between gap-3 sm:gap-4 shrink-0">
          <div className="min-w-0">
            <h2 id="assignment-modal-title" className="text-lg font-semibold text-slate-900 truncate">
              Assign Unit · {order.lteNumber}
              {order.soNumber ? ` · SO ${order.soNumber}` : ''}
              {order.customerName ? ` · ${order.customerName}` : ''}
            </h2>
            <div className="flex flex-wrap items-center gap-2 mt-1">
              <ProductBadge product={order.cargoType} products={products} size="xs" />
              <p className="text-xs text-slate-500 truncate">
                Pickup {order.pickupLocation} → {order.siteName} ·{' '}
                {isCargoOrder ? (
                  <span className="font-medium text-slate-700">
                    {order.cargoText || 'General CARGO'}
                  </span>
                ) : (
                  <span className="font-mono tabular-nums">
                    {order.volumeTons} Tons · {analysis.requiredLiters.toLocaleString()} L (SG{' '}
                    {analysis.specificGravity.toFixed(2)})
                  </span>
                )}{' '}
                · Collect {getOrderCollectionDate(order)} · Delivery {order.deliveryDate}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {order.assignedDriverId && onClearAssignment && (
              <button
                type="button"
                disabled={saving}
                onClick={() => void handleClear()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-red-700 bg-red-50 border border-red-200 rounded-lg hover:bg-red-100 disabled:opacity-50 whitespace-nowrap"
              >
                <UserX className="w-3.5 h-3.5" />
                Clear Assignment
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Close assignment dialog"
              className="p-2 text-slate-400 hover:text-slate-700 rounded-lg shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="px-6 py-3 bg-slate-50 border-b border-slate-200 space-y-2 shrink-0">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="text-xs text-slate-600 flex flex-wrap items-center gap-x-2.5 gap-y-1 tabular-nums">
              <span className="font-medium text-slate-800">Requirements:</span>
              <span className={analysis.sicRequired ? 'font-medium text-slate-900' : 'text-slate-600'}>
                {analysis.sicRequired
                  ? `SIC (${
                      [
                        ...analysis.orderSites
                          .filter((s) => s.sicNeeded)
                          .map((s) =>
                            s.sicTrainingKey
                              ? getCustomerSicSpec(s.sicTrainingKey, sicCatalog)?.label ??
                                s.sicTrainingKey
                              : 'Any Customer SIC'
                          ),
                        ...(analysis.matchedCollectionPoint?.sicNeeded &&
                        analysis.matchedCollectionPoint.sicTrainingKey
                          ? [
                              `${analysis.matchedCollectionPoint.name}: ${
                                getCustomerSicSpec(
                                  analysis.matchedCollectionPoint.sicTrainingKey,
                                  sicCatalog
                                )?.label ?? analysis.matchedCollectionPoint.sicTrainingKey
                              }`,
                            ]
                          : []),
                      ].join(', ') || 'Any Customer SIC'
                    })`
                  : 'No SIC Needed'}
              </span>
              {analysis.ccmEntryRequired && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="font-medium text-[#132a52]">CCM Entry Pass</span>
                </>
              )}
              {analysis.jurongIslandRequired && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="font-medium text-[#132a52]">Jurong Island Pass</span>
                </>
              )}
              <span aria-hidden="true">·</span>
              <span>{analysis.hazmatRequired ? 'Hazmat Required' : 'Standard CARGO'}</span>
              {!isCargoOrder && analysis.isMonsantoDelivery && reservedMonsantoTrailer && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="font-semibold text-purple-900">
                    Mandatory Monsanto Unit: {reservedMonsantoTrailer.trailerCode}
                    {reservedMonsantoTank ? ` + ${reservedMonsantoTank.tankCode}` : ''}
                  </span>
                </>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-200/70 rounded-lg shrink-0">
              <button
                type="button"
                onClick={() => setViewMode('match')}
                className={`px-3 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  viewMode === 'match'
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Auto &amp; Manual ({visibleCandidates.length})
              </button>
              <button
                type="button"
                onClick={() => setViewMode('disqualified')}
                className={`px-3 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  viewMode === 'disqualified'
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Excluded ({analysis.disqualified.length})
              </button>
            </div>
          </div>

          {sameDayTotal > 0 && (
            <div className="flex flex-wrap items-center gap-2 text-[11px] bg-[#e8eef7]/70 border border-[#c5d3e8] rounded-lg px-3 py-1.5 text-slate-700">
              <CalendarClock className="w-3.5 h-3.5 text-[#132a52] shrink-0" />
              <span className="font-semibold text-[#132a52]">
                Other Orders Same Day ({sameDayTotal}):
              </span>
              {analysis.sameDayAssignedOrders.length > 0 && (
                <span>
                  <strong>{analysis.sameDayAssignedOrders.length}</strong> assigned (
                  {analysis.sameDayAssignedOrders
                    .slice(0, 3)
                    .map((o) => `${o.lteNumber} ${o.cargoType}`)
                    .join(', ')}
                  {analysis.sameDayAssignedOrders.length > 3 ? '…' : ''})
                </span>
              )}
              {analysis.sameDayUnassignedOrders.length > 0 && (
                <span className="text-amber-800 font-medium">
                  · <strong>{analysis.sameDayUnassignedOrders.length}</strong> unassigned (
                  {analysis.sameDayUnassignedOrders
                    .slice(0, 3)
                    .map((o) => `${o.lteNumber} ${o.cargoType}`)
                    .join(', ')}
                  {analysis.sameDayUnassignedOrders.length > 3 ? '…' : ''})
                </span>
              )}
            </div>
          )}
        </div>

        <div className="flex-1 overflow-y-auto p-6">
          {viewMode === 'match' ? (
            <div className="space-y-6">
              <div className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <SlidersHorizontal className="w-4 h-4 text-[#132a52]" />
                    <div>
                      <h3 className="text-sm font-semibold text-slate-900">
                        Manual Assign
                      </h3>
                      <p className="text-xs text-slate-500">
                        Select driver, truck, and trailer directly. The mounted tank follows the selected trailer automatically.
                      </p>
                    </div>
                  </div>
                  {manualEvaluation && (
                    <span
                      className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-semibold ${
                        manualEvaluation.isFullFixedCouple
                          ? 'bg-[#e8eef7] text-[#132a52]'
                          : 'bg-amber-50 text-amber-800 border border-amber-200'
                      }`}
                    >
                      {manualEvaluation.isFullFixedCouple ? (
                        <CheckCircle2 className="w-3.5 h-3.5" />
                      ) : (
                        <AlertTriangle className="w-3.5 h-3.5" />
                      )}
                      {manualEvaluation.coupleLabel}
                    </span>
                  )}
                </div>

                <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 space-y-4">
                  <div className={`grid grid-cols-1 gap-4 ${isCargoOrder ? 'md:grid-cols-2' : 'md:grid-cols-3'}`}>
                    <div>
                      <label htmlFor="manual-driver" className="block text-xs font-medium text-slate-700 mb-1">
                        Driver
                        <RequiredMark />
                      </label>
                      <select
                        id="manual-driver"
                        value={manualDriverId}
                        onChange={(e) => handleManualDriverChange(e.target.value)}
                        className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#132a52]"
                      >
                        <option value="">Select driver</option>
                        {sortedDrivers.map((d) => {
                          const conflicts = analysis.driverConflicts[d.id] ?? [];
                          const mainTrk = d.mainTruckId ? truckMap.get(d.mainTruckId) : undefined;
                          const uc = getDriverUnitCode(d, trucks, vehicleExpiryRecords);
                          return (
                            <option key={d.id} value={d.id}>
                              {uc ? `${uc} · ` : ''}{d.name} ({d.homeDepot}
                              {mainTrk ? ` · Fixed ${mainTrk.plateNumber}` : ' · Relief'})
                              {conflicts.length > 0
                                ? ` — BUSY: ${conflicts.map((c) => c.lteNumber).join(', ')}`
                                : ''}
                            </option>
                          );
                        })}
                      </select>
                    </div>

                    <div>
                      <label htmlFor="manual-truck" className="block text-xs font-medium text-slate-700 mb-1">
                        Truck
                        <RequiredMark />
                      </label>
                      <select
                        id="manual-truck"
                        value={manualTruckId}
                        onChange={(e) => handleManualTruckChange(e.target.value)}
                        className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#132a52]"
                      >
                        <option value="">Select truck</option>
                        {sortedTrucks.map((t) => {
                          const conflicts = analysis.truckConflicts[t.id] ?? [];
                          const uc = getResolvedTruckUnitCode(t, vehicleExpiryRecords);
                          const maint = findTruckMaintenanceOnDate(
                            t.id,
                            orderColDate,
                            maintenancePlans,
                            orderDelDate
                          );
                          const isMaint = t.status === 'maintenance' || Boolean(maint);
                          return (
                            <option key={t.id} value={t.id}>
                              {uc ? `${uc} · ` : ''}{t.plateNumber} · {t.model} ({TRUCK_CLASS_LABELS[normalizeTruckClass(t.truckClass)]} · {t.homeDepot})
                              {isMaint ? ' — [MAINT]' : ''}
                              {conflicts.length > 0
                                ? ` — BUSY: ${conflicts.map((c) => c.lteNumber).join(', ')}`
                                : ''}
                            </option>
                          );
                        })}
                      </select>
                    </div>

                    {!isCargoOrder && (
                      <div>
                        <label htmlFor="manual-trailer" className="block text-xs font-medium text-slate-700 mb-1">
                          Trailer
                          <RequiredMark />
                        </label>
                        <select
                          id="manual-trailer"
                          value={manualTrailerId}
                          onChange={(e) => handleManualTrailerChange(e.target.value)}
                          className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#132a52]"
                        >
                          <option value="">Select trailer</option>
                          {sortedTrailers.map((r) => {
                            const conflicts = analysis.trailerConflicts[r.id] ?? [];
                            const fixedTruck = r.mainTruckId ? truckMap.get(r.mainTruckId) : undefined;
                            const fixedTank = tanks.find((t) => t.currentTrailerId === r.id);
                            const maint = findTrailerMaintenanceOnDate(
                              r.id,
                              orderColDate,
                              maintenancePlans,
                              orderDelDate
                            );
                            const isMaint = r.status === 'maintenance' || Boolean(maint);
                            const isReservedMonsanto = Boolean(
                              reservedMonsantoTrailer && r.id === reservedMonsantoTrailer.id
                            );
                            const isMonsantoOrder = Boolean(analysis.isMonsantoDelivery);
                            const optionBlocked =
                              (isReservedMonsanto && !isMonsantoOrder && manualTrailerId !== r.id) ||
                              (isMonsantoOrder &&
                                Boolean(reservedMonsantoTrailer) &&
                                !isReservedMonsanto &&
                                manualTrailerId !== r.id);
                            return (
                              <option key={r.id} value={r.id} disabled={optionBlocked}>
                                {r.trailerCode} ({r.homeDepot}
                                {fixedTruck ? ` · Fixed ${fixedTruck.plateNumber}` : ''}
                                {fixedTank ? ` · Tank ${fixedTank.tankCode}` : ''})
                                {isReservedMonsanto ? ' — [MONSANTO ONLY]' : ''}
                                {isMaint ? ' — [MAINT]' : ''}
                                {conflicts.length > 0
                                  ? ` — BUSY: ${conflicts.map((c) => c.lteNumber).join(', ')}`
                                  : ''}
                              </option>
                            );
                          })}
                        </select>
                        <p className="text-[11px] text-slate-600 mt-1 font-mono">
                          {derivedManualTank
                            ? `Auto-paired tank: ${derivedManualTank.tankCode} (${getTankCapacityLiters(derivedManualTank, products).toLocaleString()} L · ${normalizeProductName(derivedManualTank.product)})`
                            : manualTrailerId
                            ? 'No fixed tank mounted on this trailer.'
                            : 'Tank follows the selected trailer.'}
                        </p>
                      </div>
                    )}
                  </div>

                  <div className="pt-3 border-t border-slate-200 space-y-2">
                    <div>
                      <label
                        htmlFor="secondary-driver"
                        className="block text-xs font-medium text-slate-700 mb-1"
                      >
                        2nd Driver (Optional)
                      </label>
                      <select
                        id="secondary-driver"
                        value={secondaryDriverId}
                        onChange={(e) => setSecondaryDriverId(e.target.value)}
                        className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#132a52]"
                      >
                        <option value="">None (1 driver only)</option>
                        {sortedDrivers
                          .filter((d) => d.id !== manualDriverId)
                          .map((d) => {
                            const conflicts = analysis.driverConflicts[d.id] ?? [];
                            const leave = findDriverLeaveOnDate(d.id, orderDelDate, driverLeaves);
                            const uc = getDriverUnitCode(d, trucks, vehicleExpiryRecords);
                            return (
                              <option key={d.id} value={d.id}>
                                {uc ? `${uc} · ` : ''}{d.name} ({d.homeDepot})
                                {leave ? ` — [LEAVE: ${leave.leaveType}]` : ''}
                                {conflicts.length > 0
                                  ? ` — BUSY: ${conflicts.map((c) => c.lteNumber).join(', ')}`
                                  : ''}
                              </option>
                            );
                          })}
                      </select>
                    </div>

                    {secondaryDriverId && (() => {
                      const secConflicts = analysis.driverConflicts[secondaryDriverId] ?? [];
                      const secLeave = findDriverLeaveOnDate(
                        secondaryDriverId,
                        orderDelDate,
                        driverLeaves
                      );
                      if (secConflicts.length === 0 && !secLeave) return null;
                      return (
                        <div className="p-2.5 bg-amber-50 border border-amber-300 rounded-lg flex items-start gap-2 text-xs text-amber-900">
                          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-700" />
                          <span>
                            {secLeave ? `2nd driver is on leave (${secLeave.leaveType}). ` : ''}
                            {secConflicts.length > 0
                              ? `2nd driver is already booked on ${secConflicts.map((c) => c.lteNumber).join(', ')}.`
                              : ''}
                          </span>
                        </div>
                      );
                    })()}
                  </div>

                  {(manualTruckUnavailable || manualTrailerUnavailable) && (
                    <div className="p-2.5 bg-amber-50 border border-amber-300 rounded-lg flex items-start gap-2 text-xs text-amber-900">
                      <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-700" />
                      <span>
                        {manualTruckUnavailable && manualTrailerUnavailable
                          ? 'Selected truck and trailer are marked unavailable / under maintenance. Pick another available truck or trailer above.'
                          : manualTruckUnavailable
                          ? `Truck ${selectedManualTruck?.plateNumber} is under maintenance — select a replacement truck above.`
                          : `Trailer ${selectedManualTrailer?.trailerCode} is under maintenance — select a replacement trailer above.`}
                      </span>
                    </div>
                  )}

                  {manualEvaluation && (
                    <div className="space-y-2.5">
                      {manualEvaluation.eligible ? (
                        <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-lg flex flex-wrap items-center justify-between gap-2 text-xs text-emerald-900">
                          <div className="flex items-start gap-2">
                            <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-emerald-700" />
                            <div>
                              <div className="font-semibold">All compliance &amp; same-day checks passed</div>
                              {manualEvaluation.routeAnalysis && (
                                <div className="text-emerald-800 mt-0.5">
                                  {[
                                    manualEvaluation.routeAnalysis.startLocationLabel,
                                    order.pickupLocation,
                                    manualEvaluation.routeAnalysis.optimizedAreasLabel,
                                  ]
                                    .filter(Boolean)
                                    .join(' → ')}
                                  {manualEvaluation.routeAnalysis.endTargetLabel
                                    ? ` · Next: ${manualEvaluation.routeAnalysis.endTargetLabel}`
                                    : ''}
                                  {!isCargoOrder &&
                                    ` · Tank fits (${manualEvaluation.requiredLiters.toLocaleString()} / ${manualEvaluation.tankCapacityLiters.toLocaleString()} L)`}
                                </div>
                              )}
                            </div>
                          </div>
                          <button
                            type="button"
                            disabled={
                              saving ||
                              !manualDriverId ||
                              !manualTruckId ||
                              (!isCargoOrder && !manualTrailerId)
                            }
                            onClick={() => void handleConfirmManual()}
                            className="px-4 py-2 text-xs font-medium text-white bg-[#132a52] rounded-lg hover:bg-[#0e1f3d] disabled:opacity-50 whitespace-nowrap"
                          >
                            {saving ? 'Assigning...' : 'Assign Manual Unit'}
                          </button>
                        </div>
                      ) : (
                        <div className="p-3 bg-red-50 border border-red-200 rounded-lg flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                          <div className="space-y-1">
                            <div className="flex items-center gap-1.5 text-xs font-semibold text-red-900">
                              <ShieldAlert className="w-4 h-4 shrink-0" />
                              <span>Compliance / Same-Day Conflict Alerts ({manualEvaluation.blockers.length})</span>
                            </div>
                            <ul className="space-y-0.5 text-xs text-red-800 list-disc pl-5">
                              {manualEvaluation.blockers.map((b) => (
                                <li key={b}>{b}</li>
                              ))}
                            </ul>
                          </div>
                          <button
                            type="button"
                            disabled={
                              saving ||
                              !manualDriverId ||
                              !manualTruckId ||
                              (!isCargoOrder && !manualTrailerId) ||
                              manualEvaluation.hardBlockers.length > 0
                            }
                            onClick={() => void handleConfirmManual()}
                            title={
                              manualEvaluation.hardBlockers.length > 0
                                ? manualEvaluation.hardBlockers[0]
                                : undefined
                            }
                            className="px-4 py-2 text-xs font-medium text-white bg-amber-700 rounded-lg hover:bg-amber-800 disabled:opacity-50 disabled:cursor-not-allowed whitespace-nowrap shrink-0"
                          >
                            {saving
                              ? 'Assigning...'
                              : manualEvaluation.hardBlockers.length > 0
                              ? 'Blocked (Monsanto Rule)'
                              : 'Assign Manually (Override)'}
                          </button>
                        </div>
                      )}

                      {manualEvaluation.warnings.length > 0 && (
                        <div className="p-2.5 bg-amber-50 border border-amber-200 rounded-lg space-y-1">
                          <div className="flex items-center gap-1.5 text-xs font-semibold text-amber-900">
                            <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                            <span>Pairing &amp; Expiry Warnings</span>
                          </div>
                          <ul className="space-y-0.5 text-xs text-amber-800 list-disc pl-5">
                            {manualEvaluation.warnings.map((w) => (
                              <li key={w}>{w}</li>
                            ))}
                          </ul>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              </div>

              <div className="pt-5 border-t border-slate-200 space-y-4">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-semibold text-slate-900">
                      Auto Match Suggestions
                    </h3>
                    <p className="text-xs text-slate-500">
                      Ranked compliant combinations prioritizing preferred fixed driver + truck + trailer couples.
                    </p>
                  </div>
                </div>

                {analysis.candidates.length > 0 && (
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex flex-wrap items-center gap-3 text-xs text-slate-600">
                      {analysis.hasFullFixedCoupleCandidate ? (
                        <span className="inline-flex items-center gap-1.5 font-medium text-[#132a52]">
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          Showing preferred fixed driver + truck + trailer couples
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1.5 font-medium text-amber-700">
                          <AlertTriangle className="w-3.5 h-3.5" />
                          No full fixed couple available on this date — showing compliant alternates
                        </span>
                      )}
                      {alternateCount > 0 && (
                        <label className="inline-flex items-center gap-1.5 text-slate-600 cursor-pointer select-none">
                          <input
                            type="checkbox"
                            checked={showAlternates}
                            onChange={(e) => {
                              setShowAlternates(e.target.checked);
                              setSelectedIdx(0);
                            }}
                            className="rounded border-slate-300 accent-[#132a52]"
                          />
                          <span>Show alternate pairings (+{alternateCount})</span>
                        </label>
                      )}
                    </div>

                    <SortControl<MatchSortBy>
                      label="Sort matches"
                      sortBy={matchSortBy}
                      sortDir={matchSortDir}
                      onChangeSortBy={(v) => {
                        setMatchSortBy(v);
                        setSelectedIdx(0);
                      }}
                      onToggleDir={() => {
                        setMatchSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
                        setSelectedIdx(0);
                      }}
                      options={[
                        { value: 'couple_score', label: 'Fixed Couple & Score' },
                        { value: 'flow', label: 'Route Flow' },
                      ]}
                    />
                  </div>
                )}

                {visibleCandidates.length === 0 ? (
                  <div className="border border-slate-200 rounded-xl p-8 text-center space-y-3">
                    <div className="inline-flex items-center justify-center w-10 h-10 rounded-lg bg-red-50 text-red-700">
                      <ShieldAlert className="w-5 h-5" />
                    </div>
                    <h3 className="text-base font-semibold text-slate-900">
                      No compliant fleet combination found
                    </h3>
                    <p className="text-sm text-slate-600 max-w-md mx-auto">
                      Every fixed couple was blocked by SIC/pass expiration, product compatibility,
                      tank capacity, or same-day order conflicts.
                    </p>
                    <div className="flex flex-wrap items-center justify-center gap-2">
                      <button
                        type="button"
                        onClick={() => setViewMode('disqualified')}
                        className="px-4 py-2 text-xs font-medium text-slate-800 bg-slate-100 rounded-lg hover:bg-slate-200"
                      >
                        Inspect Excluded Assets ({analysis.disqualified.length})
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="space-y-3">
                    {visibleCandidates.map((cand, idx) => {
                      const isSelected = idx === selectedIdx;
                      const isBest = idx === 0;
                      const route = cand.routeAnalysis;
                      const truckClassLabel =
                        TRUCK_CLASS_LABELS[normalizeTruckClass(cand.truck.truckClass)];
                      return (
                        <div
                          key={`${cand.driver.id}-${cand.truck.id}-${cand.trailer?.id ?? 'standalone'}-${cand.tank?.id ?? 'notank'}`}
                          className={`border rounded-xl p-4 transition-colors ${
                            isSelected
                              ? 'border-[#132a52] bg-[#e8eef7]/30'
                              : 'border-slate-200 bg-white hover:border-slate-300'
                          }`}
                        >
                          <div className="space-y-3">
                            <div className="flex flex-wrap items-center justify-between gap-3">
                              <div className="flex flex-wrap items-center gap-2 text-xs">
                                <span className="font-mono font-semibold text-slate-900 tabular-nums">
                                  #{idx + 1} · {cand.score}/100
                                </span>
                                {cand.isFullFixedCouple && (
                                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[#e8eef7] text-[#132a52] font-semibold">
                                    <CheckCircle2 className="w-3 h-3" />
                                    Preferred Fixed Couple
                                  </span>
                                )}
                                {isBest && !cand.isFullFixedCouple && (
                                  <span className="inline-flex items-center gap-1 font-medium text-[#132a52]">
                                    <CheckCircle2 className="w-3.5 h-3.5" />
                                    Best Available Match
                                  </span>
                                )}
                              </div>

                              <div className="flex items-center gap-2 shrink-0">
                                <button
                                  type="button"
                                  onClick={() => setSelectedIdx(idx)}
                                  className={`px-3 py-1.5 text-xs font-medium rounded-lg border whitespace-nowrap ${
                                    isSelected
                                      ? 'border-[#132a52] text-[#132a52] bg-white'
                                      : 'border-slate-200 text-slate-700 bg-white hover:bg-slate-50'
                                  }`}
                                >
                                  {isSelected ? 'Selected' : 'Select'}
                                </button>
                                <button
                                  type="button"
                                  disabled={saving}
                                  onClick={() => void handleConfirm(cand)}
                                  className="px-3.5 py-1.5 text-xs font-medium text-white bg-[#132a52] rounded-lg hover:bg-[#0e1f3d] disabled:opacity-50 whitespace-nowrap"
                                >
                                  Assign Unit
                                </button>
                              </div>
                            </div>

                            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 pt-1 border-t border-slate-100">
                              <div className="space-y-0.5">
                                <div className="flex items-center gap-1.5 text-xs font-medium text-slate-500">
                                  <UserCheck className="w-3.5 h-3.5 text-slate-400" />
                                  Driver
                                </div>
                                <p className="text-sm font-semibold text-slate-900">
                                  {cand.driver.name}
                                </p>
                                <p
                                  className={`text-xs flex items-center gap-1 ${
                                    cand.isDriverMainTruck ? 'text-emerald-700' : 'text-amber-700'
                                  }`}
                                >
                                  <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
                                  <span>
                                    {cand.isDriverMainTruck ? 'Fixed main truck' : 'Relief driver'} ·
                                    SIC &amp; Passes Valid
                                  </span>
                                </p>
                              </div>

                              <div className="space-y-0.5">
                                <div className="flex items-center gap-1.5 text-xs font-medium text-slate-500">
                                  <TruckIcon className="w-3.5 h-3.5 text-slate-400" />
                                  Truck
                                </div>
                                <p className="text-sm font-semibold text-slate-900">
                                  <span className="font-mono">{cand.truck.plateNumber}</span> ·{' '}
                                  {cand.truck.model}
                                </p>
                                <div className="flex items-center gap-1.5 text-xs text-slate-600 pt-0.5">
                                  <span>Main:</span>
                                  <ProductBadge product={cand.truck.mainProduct} products={products} size="xs" />
                                  <span>· {cand.truck.homeDepot}</span>
                                </div>
                              </div>

                              <div className="space-y-0.5">
                                <div className="flex items-center gap-1.5 text-xs font-medium text-slate-500">
                                  <Link2 className="w-3.5 h-3.5 text-slate-400" />
                                  Trailer
                                </div>
                                {cand.trailer ? (
                                  <>
                                    <p className="text-sm font-semibold text-slate-900 font-mono">
                                      {cand.trailer.trailerCode}
                                    </p>
                                    <p
                                      className={`text-xs ${
                                        cand.isMainCouple ? 'text-emerald-700' : 'text-amber-700'
                                      }`}
                                    >
                                      {cand.isMainCouple ? 'Fixed truck couple' : 'Changed couple'} ·{' '}
                                      {cand.trailer.homeDepot}
                                    </p>
                                  </>
                                ) : (
                                  <>
                                    <p className="text-sm font-semibold text-slate-900">
                                      No Trailer
                                    </p>
                                    <p className="text-xs text-emerald-700">
                                      Standalone {truckClassLabel}
                                    </p>
                                  </>
                                )}
                              </div>

                              <div className="space-y-0.5">
                                <div className="flex items-center gap-1.5 text-xs font-medium text-slate-500">
                                  <Container className="w-3.5 h-3.5 text-slate-400" />
                                  Tank / Load Unit
                                </div>
                                {cand.tank ? (
                                  <>
                                    <p className="text-sm font-semibold text-slate-900">
                                      <span className="font-mono">{cand.tank.tankCode}</span> ·{' '}
                                      <span className="font-mono tabular-nums">
                                        {cand.tankCapacityLiters.toLocaleString()} L
                                      </span>
                                    </p>
                                    <div className="flex flex-wrap items-center gap-1.5 text-xs text-slate-600 tabular-nums pt-0.5">
                                      <ProductBadge product={cand.tank.product} products={products} size="xs" />
                                      <span>
                                        {isCargoOrder
                                          ? '· CARGO unit'
                                          : `· ${cand.requiredLiters.toLocaleString()} / ${cand.tankCapacityLiters.toLocaleString()} L`}
                                      </span>
                                    </div>
                                  </>
                                ) : (
                                  <>
                                    <p className="text-sm font-semibold text-slate-900">
                                      Direct CARGO Body
                                    </p>
                                    <div className="flex flex-wrap items-center gap-1.5 text-xs text-slate-600 pt-0.5">
                                      <ProductBadge product="CARGO" products={products} size="xs" />
                                      <span>· No ISO tank required</span>
                                    </div>
                                  </>
                                )}
                              </div>
                            </div>

                            <div className="bg-slate-50 border border-slate-200/80 rounded-lg px-3 py-2 flex flex-col lg:flex-row lg:items-center justify-between gap-2 text-xs">
                              <div className="flex items-center gap-2 text-slate-700 min-w-0">
                                <Route className="w-3.5 h-3.5 text-[#132a52] shrink-0" />
                                <span className="truncate font-medium">
                                  {[
                                    route.startLocationLabel,
                                    order.pickupLocation,
                                    route.optimizedAreasLabel,
                                  ]
                                    .filter(Boolean)
                                    .join(' → ')}
                                  {route.endTargetLabel && (
                                    <span className="text-slate-500 font-normal">
                                      {' '}· Next: {route.endTargetLabel}
                                    </span>
                                  )}
                                </span>
                              </div>
                              <div className="flex flex-wrap items-center gap-x-2 shrink-0">
                                {cand.isChainedRoute ? (
                                  <span className="text-[11px] font-semibold text-emerald-700 whitespace-nowrap">
                                    Smooth chain
                                    {typeof route.emptyDistanceKm === 'number'
                                      ? ` (~${route.emptyDistanceKm} km)`
                                      : ''}
                                  </span>
                                ) : route.hasLongDeadhead ? (
                                  <span className="text-[11px] font-semibold text-amber-700 whitespace-nowrap">
                                    Long deadhead
                                    {typeof route.longDeadheadKm === 'number'
                                      ? ` (~${route.longDeadheadKm} km)`
                                      : ''}
                                  </span>
                                ) : route.hasBacktrack ? (
                                  <span className="text-[11px] font-semibold text-amber-700 whitespace-nowrap">
                                    Out-of-order stops
                                  </span>
                                ) : route.emptyLegStatus === 'nearby' ? (
                                  <span className="text-[11px] font-medium text-emerald-700 whitespace-nowrap">
                                    Nearby
                                    {typeof route.emptyDistanceKm === 'number'
                                      ? ` (~${route.emptyDistanceKm} km)`
                                      : ''}
                                  </span>
                                ) : route.emptyLegStatus === 'chain' ? (
                                  <span className="text-[11px] font-medium text-slate-700 whitespace-nowrap">
                                    Nearby
                                    {typeof route.emptyDistanceKm === 'number'
                                      ? ` (~${route.emptyDistanceKm} km)`
                                      : ''}
                                  </span>
                                ) : route.emptyLegStatus === 'border' ? (
                                  <span className="text-[11px] text-slate-600 whitespace-nowrap">
                                    Border crossing
                                  </span>
                                ) : (
                                  <span className="text-[11px] text-slate-500 whitespace-nowrap">
                                    Open
                                  </span>
                                )}
                              </div>
                            </div>

                            {(() => {
                              const notices = getConciseCandidateNotices(cand);
                              if (notices.length === 0) {
                                return (
                                  <div className="text-xs text-emerald-700 pt-0.5 flex items-center gap-1.5">
                                    <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                                    <span>No alerts — fixed couple &amp; valid</span>
                                  </div>
                                );
                              }
                              return (
                                <div className="text-xs pt-0.5 flex flex-wrap items-center gap-x-2.5 gap-y-1">
                                  {notices.map((n) => {
                                    const lower = n.toLowerCase();
                                    const isImportant =
                                      lower.includes('training') ||
                                      lower.includes('expir') ||
                                      lower.includes('fail') ||
                                      lower.includes('workshop') ||
                                      lower.includes('puspakom') ||
                                      lower.includes('changed') ||
                                      lower.includes('outside fixed') ||
                                      lower.includes('not driver main');
                                    return (
                                      <span
                                        key={n}
                                        className={`inline-flex items-center gap-1 ${
                                          isImportant
                                            ? 'text-amber-800 font-medium bg-amber-50 border border-amber-200 px-2 py-0.5 rounded'
                                            : 'text-slate-600'
                                        }`}
                                      >
                                        {isImportant && (
                                          <AlertTriangle className="w-3 h-3 shrink-0" />
                                        )}
                                        {n}
                                      </span>
                                    );
                                  })}
                                </div>
                              );
                            })()}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          ) : (
            <div className="space-y-2">
              {analysis.disqualified.length === 0 ? (
                <p className="text-sm text-slate-600 py-6 text-center">
                  All drivers, trucks, trailers, and tanks passed compliance checks for this order.
                </p>
              ) : (
                <div className="border border-slate-200 rounded-xl divide-y divide-slate-200">
                  {analysis.disqualified.map((item) => (
                    <div
                      key={`${item.assetType}-${item.id}`}
                      className="px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <XCircle className="w-4 h-4 text-red-600 shrink-0" />
                        <span className="text-xs font-mono text-slate-500 uppercase w-16 shrink-0">
                          {item.assetType}
                        </span>
                        <span className="text-sm font-medium text-slate-900 truncate">
                          {item.name}
                        </span>
                      </div>
                      <p className="text-xs text-red-700 sm:text-right">
                        {item.reasons.join(' · ')}
                      </p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>

        <div className="px-6 py-4 border-t border-slate-200 flex items-center justify-between gap-4 shrink-0 bg-white rounded-b-xl">
          <p className="text-xs text-slate-500 truncate">
            {activeCandidate
              ? `Top match ready: ${activeCandidate.driver.name} + ${activeCandidate.truck.plateNumber}${
                  activeCandidate.trailer
                    ? ` + ${activeCandidate.trailer.trailerCode}`
                    : ' (Standalone)'
                }${activeCandidate.tank ? ` + ${activeCandidate.tank.tankCode}` : ''}`
              : 'Use Manual Assign above or review excluded assets.'}
          </p>
          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 whitespace-nowrap"
            >
              Close
            </button>
            {viewMode === 'match' && activeCandidate && (
              <button
                type="button"
                disabled={saving}
                onClick={() => void handleConfirm(activeCandidate)}
                className="px-4 py-2 text-sm font-medium text-white bg-[#132a52] rounded-lg hover:bg-[#0e1f3d] disabled:opacity-50 whitespace-nowrap"
              >
                {saving ? 'Assigning...' : 'Confirm Top Match'}
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
