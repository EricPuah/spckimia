import React, { useMemo, useState } from 'react';
import {
  CalendarOff,
  ChevronLeft,
  ChevronRight,
  GraduationCap,
  Plus,
  Truck as TruckIcon,
  UserCheck,
  Wrench,
} from 'lucide-react';
import {
  CARGO_TYPE_OPTIONS,
  LEAVE_TYPE_LABELS,
  getOrderCollectionDate,
  normalizeProductName,
  sortProducts,
  type Driver,
  type DriverLeave,
  type DriverTrainingBooking,
  type MaintenancePlan,
  type ProductConfig,
  type ProductType,
  type Tank,
  type Trailer,
  type TransportOrder,
  type Truck,
  type TruckMovement,
  type VehicleExpiryRecord,
} from '../types/logistics';
import {
  compareUnitCodes,
  findDriverLeaveOnDate,
  findDriverTrainingOnDate,
  findTankMaintenanceOnDate,
  findTrailerMaintenanceOnDate,
  findTruckMaintenanceOnDate,
  findTruckTrainingOnDate,
  formatTrainingBookingNotice,
  getMovementAssetType,
  getResolvedTruckUnitCode,
  getTodayISO,
} from '../utils/dispatchEngine';
import { ProductBadge } from './ProductBadge';

interface DayAvailabilityViewProps {
  selectedDate: string;
  onChangeDate: (dateIso: string) => void;
  orders: TransportOrder[];
  drivers: Driver[];
  driverLeaves: DriverLeave[];
  trainingBookings?: DriverTrainingBooking[];
  trucks: Truck[];
  trailers?: Trailer[];
  tanks?: Tank[];
  maintenancePlans?: MaintenancePlan[];
  truckMovements?: TruckMovement[];
  vehicleExpiryRecords?: VehicleExpiryRecord[];
  products?: ProductConfig[];
  onOpenNewOrderForDate: (dateIso: string) => void;
}

function addDaysIso(dateIso: string, delta: number): string {
  const [y, m, d] = dateIso.split('-').map(Number);
  const dt = new Date(Date.UTC(y || 2026, (m || 1) - 1, d || 1));
  dt.setUTCDate(dt.getUTCDate() + delta);
  return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}-${String(
    dt.getUTCDate()
  ).padStart(2, '0')}`;
}

function formatDayHeading(dateIso: string): string {
  const [y, m, d] = dateIso.split('-').map(Number);
  const dt = new Date(Date.UTC(y || 2026, (m || 1) - 1, d || 1));
  return dt.toLocaleDateString('en-GB', {
    weekday: 'long',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  });
}

export function DayAvailabilityView({
  selectedDate,
  onChangeDate,
  orders,
  drivers,
  driverLeaves,
  trainingBookings = [],
  trucks,
  trailers = [],
  tanks = [],
  maintenancePlans = [],
  truckMovements = [],
  vehicleExpiryRecords = [],
  products = [],
  onOpenNewOrderForDate,
}: DayAvailabilityViewProps) {
  const todayIso = useMemo(() => getTodayISO(), []);
  const [filterProduct, setFilterProduct] = useState<'all' | ProductType>('all');

  const truckMap = useMemo(() => new Map(trucks.map((t) => [t.id, t])), [trucks]);
  const productFilterOptions = useMemo(
    () =>
      sortProducts(
        [
          ...(products.length > 0 ? products.map((p) => p.code || p.id) : CARGO_TYPE_OPTIONS),
          ...trucks.map((t) => t.mainProduct),
        ],
        products
      ),
    [products, trucks]
  );
  const sortedDrivers = useMemo(() => {
    return [...drivers].sort((a, b) => {
      const dateA = (a.dateJoined ?? '').trim();
      const dateB = (b.dateJoined ?? '').trim();
      if (dateA && !dateB) return -1;
      if (!dateA && dateB) return 1;
      if (dateA && dateB) {
        const cmp = dateA.localeCompare(dateB);
        if (cmp !== 0) return cmp;
      }
      return a.name.localeCompare(b.name, undefined, { sensitivity: 'base' });
    });
  }, [drivers]);
  const sortedTrucks = useMemo(() => {
    return [...trucks].sort((a, b) => {
      const unitA = getResolvedTruckUnitCode(a, vehicleExpiryRecords);
      const unitB = getResolvedTruckUnitCode(b, vehicleExpiryRecords);
      const cmp = compareUnitCodes(unitA, unitB);
      if (cmp !== 0) return cmp;
      return a.plateNumber.localeCompare(b.plateNumber, undefined, {
        numeric: true,
        sensitivity: 'base',
      });
    });
  }, [trucks, vehicleExpiryRecords]);

  const availability = useMemo(() => {
    const bookedDriverIds = new Set<string>();
    const bookedTruckIds = new Set<string>();

    for (const order of orders) {
      const startIso = getOrderCollectionDate(order);
      const endIso = order.deliveryDate >= startIso ? order.deliveryDate : startIso;
      if (selectedDate < startIso || selectedDate > endIso) continue;
      if (order.status !== 'assigned') continue;
      if (order.assignedDriverId) bookedDriverIds.add(order.assignedDriverId);
      if (order.secondaryDriverId) bookedDriverIds.add(order.secondaryDriverId);
      if (order.assignedTruckId) bookedTruckIds.add(order.assignedTruckId);
    }

    const availableDrivers: Driver[] = [];
    const onLeaveDrivers: { driver: Driver; leave: DriverLeave }[] = [];
    let bookedDriverCount = 0;
    let inactiveDriverCount = 0;

    for (const driver of sortedDrivers) {
      const leave = findDriverLeaveOnDate(driver.id, selectedDate, driverLeaves);
      if (leave) {
        onLeaveDrivers.push({ driver, leave });
        continue;
      }
      if (bookedDriverIds.has(driver.id)) {
        bookedDriverCount += 1;
        continue;
      }
      if (driver.availability !== 'available' || driver.employmentStatus === 'NON ACTIVE') {
        inactiveDriverCount += 1;
        continue;
      }
      if (filterProduct !== 'all') {
        const cleared = (driver.allowedProducts ?? []).map((p) => normalizeProductName(p));
        if (!cleared.includes(filterProduct)) continue;
      }
      availableDrivers.push(driver);
    }

    const truckMovementsOnDate = new Map<string, TruckMovement[]>();
    for (const mov of truckMovements) {
      if (mov.outcome === 'cancelled' || mov.date !== selectedDate) continue;
      if (getMovementAssetType(mov) !== 'truck' || !mov.truckId) continue;
      const list = truckMovementsOnDate.get(mov.truckId);
      if (list) list.push(mov);
      else truckMovementsOnDate.set(mov.truckId, [mov]);
    }

    const availableTrucks: Truck[] = [];
    const scheduledMaintenanceTrucks: { truck: Truck; plan: MaintenancePlan }[] = [];
    const scheduledMovementTrucks: { truck: Truck; movements: TruckMovement[] }[] = [];
    let bookedTruckCount = 0;
    let unavailableTruckCount = 0;

    for (const truck of sortedTrucks) {
      if (bookedTruckIds.has(truck.id)) {
        bookedTruckCount += 1;
        continue;
      }
      const plannedMaint = findTruckMaintenanceOnDate(truck.id, selectedDate, maintenancePlans);
      if (plannedMaint) {
        unavailableTruckCount += 1;
        scheduledMaintenanceTrucks.push({ truck, plan: plannedMaint });
        continue;
      }
      const dayMovements = truckMovementsOnDate.get(truck.id);
      if (dayMovements && dayMovements.length > 0) {
        unavailableTruckCount += 1;
        scheduledMovementTrucks.push({ truck, movements: dayMovements });
        continue;
      }
      if (truck.status !== 'available') {
        unavailableTruckCount += 1;
        continue;
      }
      if (filterProduct !== 'all' && normalizeProductName(truck.mainProduct) !== filterProduct) {
        continue;
      }
      availableTrucks.push(truck);
    }

    const trainingDrivers = sortedDrivers
      .map((driver) => ({
        driver,
        trainings: findDriverTrainingOnDate(driver.id, selectedDate, trainingBookings),
      }))
      .filter((entry) => entry.trainings.length > 0);

    const trainingTrucks = sortedTrucks
      .map((truck) => ({
        truck,
        trainings: findTruckTrainingOnDate(truck.id, selectedDate, trainingBookings),
      }))
      .filter((entry) => entry.trainings.length > 0);

    const scheduledMaintenanceTrailers = trailers
      .map((trailer) => ({
        trailer,
        plan: findTrailerMaintenanceOnDate(trailer.id, selectedDate, maintenancePlans),
      }))
      .filter((entry): entry is { trailer: Trailer; plan: MaintenancePlan } => Boolean(entry.plan));

    const scheduledMaintenanceTanks = tanks
      .map((tank) => ({
        tank,
        plan: findTankMaintenanceOnDate(tank.id, selectedDate, maintenancePlans),
      }))
      .filter((entry): entry is { tank: Tank; plan: MaintenancePlan } => Boolean(entry.plan));

    return {
      availableDrivers,
      onLeaveDrivers,
      bookedDriverCount,
      inactiveDriverCount,
      availableTrucks,
      scheduledMaintenanceTrucks,
      scheduledMovementTrucks,
      scheduledMaintenanceTrailers,
      scheduledMaintenanceTanks,
      trainingDrivers,
      trainingTrucks,
      bookedTruckCount,
      unavailableTruckCount,
    };
  }, [
    orders,
    sortedDrivers,
    sortedTrucks,
    trailers,
    tanks,
    driverLeaves,
    trainingBookings,
    maintenancePlans,
    truckMovements,
    selectedDate,
    filterProduct,
  ]);

  return (
    <div className="space-y-5">
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => onChangeDate(addDaysIso(selectedDate, -1))}
              aria-label="Previous day"
              className="p-2 bg-white border border-slate-200 rounded-lg text-slate-600 hover:text-slate-900 hover:bg-slate-50"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <input
              id="avail-date-picker"
              aria-label="Inspect day availability date"
              type="date"
              value={selectedDate}
              onChange={(e) => {
                if (e.target.value) onChangeDate(e.target.value);
              }}
              className="px-3 py-1.5 text-sm font-mono bg-white border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
            <button
              type="button"
              onClick={() => onChangeDate(todayIso)}
              className="px-3 py-1.5 text-xs font-medium bg-white border border-slate-200 rounded-lg text-slate-700 hover:bg-slate-50"
            >
              Today
            </button>
            <button
              type="button"
              onClick={() => onChangeDate(addDaysIso(selectedDate, 1))}
              aria-label="Next day"
              className="p-2 bg-white border border-slate-200 rounded-lg text-slate-600 hover:text-slate-900 hover:bg-slate-50"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>

          <div className="flex items-center gap-2">
            <label htmlFor="avail-product-filter" className="text-xs font-medium text-slate-500">
              Product:
            </label>
            <select
              id="avail-product-filter"
              value={filterProduct}
              onChange={(e) => setFilterProduct(e.target.value as 'all' | ProductType)}
              className="px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-lg text-slate-800 focus:outline-none focus:ring-2 focus:ring-[#132a52]"
            >
              <option value="all">All Products</option>
              {productFilterOptions.map((p) => (
                <option key={p} value={p}>
                  {p}
                </option>
              ))}
            </select>
          </div>
        </div>

        <button
          type="button"
          onClick={() => onOpenNewOrderForDate(selectedDate)}
          className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 whitespace-nowrap shrink-0"
        >
          <Plus className="w-3.5 h-3.5" />
          Plan Order on {selectedDate}
        </button>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 bg-white border border-slate-200 rounded-xl divide-y lg:divide-y-0 lg:divide-x divide-slate-200">
        <div className="p-4 space-y-1">
          <p className="text-xs font-medium text-slate-500">Free Drivers</p>
          <p className="text-2xl font-bold text-emerald-700 tabular-nums">
            {availability.availableDrivers.length}
          </p>
          <p className="text-xs text-slate-500">
            {filterProduct === 'all' ? 'Ready for dispatch' : `Cleared for ${filterProduct}`}
          </p>
        </div>
        <div className="p-4 space-y-1">
          <p className="text-xs font-medium text-slate-500">Booked / Off Duty</p>
          <p className="text-2xl font-bold text-slate-900 tabular-nums">
            {availability.bookedDriverCount}{' '}
            <span className="text-sm font-normal text-slate-400">booked</span>
          </p>
          <p className="text-xs text-amber-700 font-medium">
            {availability.onLeaveDrivers.length} on Leave / MC
          </p>
        </div>
        <div className="p-4 space-y-1">
          <p className="text-xs font-medium text-slate-500">Free Trucks</p>
          <p className="text-2xl font-bold text-emerald-700 tabular-nums">
            {availability.availableTrucks.length}
          </p>
          <p className="text-xs text-slate-500">
            {filterProduct === 'all' ? 'Available at depot' : `${filterProduct} main trucks`}
          </p>
        </div>
        <div className="p-4 space-y-1">
          <p className="text-xs font-medium text-slate-500">Booked / Maintenance</p>
          <p className="text-2xl font-bold text-slate-900 tabular-nums">
            {availability.bookedTruckCount}{' '}
            <span className="text-sm font-normal text-slate-400">booked</span>
          </p>
          <p className="text-xs text-slate-500">
            {availability.unavailableTruckCount} in maintenance/offline
          </p>
        </div>
      </div>

      <section
        aria-label="Available fleet for selected day"
        className="bg-white border border-slate-200 rounded-xl overflow-hidden"
      >
        <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-semibold text-slate-900 tabular-nums">
            Available Fleet on {formatDayHeading(selectedDate)}
          </h2>
          {filterProduct !== 'all' && <ProductBadge product={filterProduct} products={products} />}
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 divide-y lg:divide-y-0 lg:divide-x divide-slate-200">
          <div className="p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-slate-600">
                <UserCheck className="w-3.5 h-3.5 text-emerald-700" />
                Available Drivers ({availability.availableDrivers.length})
              </div>
            </div>

            {availability.availableDrivers.length === 0 ? (
              <p className="text-xs text-slate-500 py-4 text-center">
                No matching drivers are free on {selectedDate}.
              </p>
            ) : (
              <div className="divide-y divide-slate-100 border border-slate-200 rounded-lg">
                {availability.availableDrivers.map((driver) => {
                  const mainTruck = driver.mainTruckId
                    ? truckMap.get(driver.mainTruckId)
                    : undefined;
                  const training = findDriverTrainingOnDate(
                    driver.id,
                    selectedDate,
                    trainingBookings
                  );
                  return (
                    <div
                      key={driver.id}
                      className="px-3.5 py-2.5 flex items-start justify-between gap-3 text-xs"
                    >
                      <div className="space-y-1.5 min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="font-semibold text-slate-900">{driver.name}</span>
                          {training.length > 0 && (
                            <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-amber-800 bg-amber-50 border border-amber-200 px-1.5 py-0.5 rounded">
                              <GraduationCap className="w-3 h-3" />
                              Training: {training.map((b) => b.trainingType).join(', ')}
                            </span>
                          )}
                        </div>
                        <div className="flex flex-wrap gap-1">
                          {sortProducts(driver.allowedProducts ?? [], products).map((p) => (
                            <ProductBadge key={p} product={p} products={products} size="xs" />
                          ))}
                        </div>
                      </div>
                      <div className="text-right shrink-0">
                        <div className="font-mono font-semibold text-slate-800">
                          {mainTruck ? mainTruck.plateNumber : 'Relief'}
                        </div>
                        <div className="text-[11px] text-slate-500">{driver.homeDepot}</div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {availability.onLeaveDrivers.length > 0 && (
              <div className="p-3 bg-amber-50/70 border border-amber-200 rounded-lg text-xs text-amber-900 space-y-1">
                <div className="flex items-center gap-1.5 font-semibold">
                  <CalendarOff className="w-3.5 h-3.5" />
                  Drivers on Leave / MC ({availability.onLeaveDrivers.length})
                </div>
                <p>
                  {availability.onLeaveDrivers
                    .map(({ driver, leave }) => `${driver.name} (${LEAVE_TYPE_LABELS[leave.leaveType]})`)
                    .join(', ')}
                </p>
              </div>
            )}
          </div>

          <div className="p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-slate-600">
                <TruckIcon className="w-3.5 h-3.5 text-emerald-700" />
                Available Trucks ({availability.availableTrucks.length})
              </div>
            </div>

            {availability.availableTrucks.length === 0 ? (
              <p className="text-xs text-slate-500 py-4 text-center">
                No matching trucks are free on {selectedDate}.
              </p>
            ) : (
              <div className="divide-y divide-slate-100 border border-slate-200 rounded-lg">
                {availability.availableTrucks.map((truck) => {
                  return (
                    <div
                      key={truck.id}
                      className="px-3.5 py-2.5 flex items-center justify-between gap-3 text-xs"
                    >
                      <div className="min-w-0">
                        <div className="font-mono font-semibold text-slate-900">
                          {truck.plateNumber}
                        </div>
                        <div className="text-[11px] text-slate-500 truncate">{truck.model}</div>
                      </div>
                      <div className="flex items-center gap-3 shrink-0">
                        <ProductBadge product={truck.mainProduct} products={products} size="xs" />
                        <span className="text-[11px] text-slate-500 w-24 text-right">
                          {truck.homeDepot}
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {availability.scheduledMaintenanceTrucks.length > 0 && (
              <div className="p-3 bg-amber-50/70 border border-amber-200 rounded-lg text-xs text-amber-900 space-y-1">
                <div className="flex items-center gap-1.5 font-semibold">
                  <Wrench className="w-3.5 h-3.5" />
                  Scheduled Maintenance ({availability.scheduledMaintenanceTrucks.length})
                </div>
                <p>
                  {availability.scheduledMaintenanceTrucks
                    .map(({ truck, plan }) => `${truck.plateNumber} (${plan.reason})`)
                    .join(', ')}
                </p>
              </div>
            )}
            {availability.scheduledMovementTrucks.length > 0 && (
              <div className="p-3 bg-amber-50/70 border border-amber-200 rounded-lg text-xs text-amber-900 space-y-1">
                <div className="flex items-center gap-1.5 font-semibold">
                  <Wrench className="w-3.5 h-3.5" />
                  Repair / Inspection Movements ({availability.scheduledMovementTrucks.length})
                </div>
                <p>
                  {availability.scheduledMovementTrucks
                    .map(({ truck, movements }) => {
                      const summary = movements
                        .map((m) => (m.location ? `${m.movementType} — ${m.location}` : m.movementType))
                        .join(' / ');
                      return `${truck.plateNumber} (${summary})`;
                    })
                    .join(', ')}
                </p>
              </div>
            )}
            {(availability.scheduledMaintenanceTrailers.length > 0 ||
              availability.scheduledMaintenanceTanks.length > 0) && (
              <div className="p-3 bg-amber-50/70 border border-amber-200 rounded-lg text-xs text-amber-900 space-y-1">
                <div className="flex items-center gap-1.5 font-semibold">
                  <Wrench className="w-3.5 h-3.5" />
                  Trailers &amp; Tanks in Maintenance (
                  {availability.scheduledMaintenanceTrailers.length +
                    availability.scheduledMaintenanceTanks.length}
                  )
                </div>
                {availability.scheduledMaintenanceTrailers.length > 0 && (
                  <p>
                    Trailers:{' '}
                    {availability.scheduledMaintenanceTrailers
                      .map(({ trailer, plan }) => `${trailer.trailerCode} (${plan.reason})`)
                      .join(', ')}
                  </p>
                )}
                {availability.scheduledMaintenanceTanks.length > 0 && (
                  <p>
                    Tanks:{' '}
                    {availability.scheduledMaintenanceTanks
                      .map(({ tank, plan }) => `${tank.tankCode} (${plan.reason})`)
                      .join(', ')}
                  </p>
                )}
              </div>
            )}
          </div>
        </div>

        {(availability.trainingDrivers.length > 0 || availability.trainingTrucks.length > 0) && (
          <div className="px-4 py-3 border-t border-slate-200 bg-amber-50/50 text-xs text-amber-900 space-y-1">
            <div className="flex items-center gap-1.5 font-semibold">
              <GraduationCap className="w-3.5 h-3.5" />
              Scheduled Trainings on {selectedDate} (Non-blocking for dispatch)
            </div>
            {availability.trainingDrivers.flatMap(({ driver, trainings }) =>
              trainings.map((training) => (
                <p key={`${driver.id}_${training.id}`}>
                  {driver.name}: {formatTrainingBookingNotice(training)}
                </p>
              ))
            )}
            {availability.trainingTrucks.flatMap(({ truck, trainings }) =>
              trainings
                .filter(
                  (t) =>
                    !availability.trainingDrivers.some((td) =>
                      td.trainings.some((d) => d.id === t.id)
                    )
                )
                .map((training) => (
                  <p key={`${truck.id}_${training.id}`}>
                    {truck.plateNumber}: {formatTrainingBookingNotice(training)}
                  </p>
                ))
            )}
          </div>
        )}
      </section>
    </div>
  );
}
