import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  CreditCard,
  Pencil,
  Plus,
  Search,
  ShieldAlert,
  Trash2,
  Truck as TruckIcon,
  Wrench,
  X,
} from 'lucide-react';
import {
  CARGO_TYPE_OPTIONS,
  EMPTY_VEHICLE_EXPIRY_DATES,
  HOME_DEPOT_OPTIONS,
  normalizeProductName,
  normalizeTruckClass,
  sortProducts,
  TRUCK_CLASS_LABELS,
  truckCanPullTrailer,
  VEHICLE_EXPIRY_FIELDS,
  VEHICLE_EXPIRY_WARNING_DAYS,
  type DieselCard,
  type DriverRecordView,
  type HomeDepot,
  type MaintenancePlan,
  type ProductConfig,
  type ProductType,
  type Trailer,
  type Truck,
  type TruckClass,
  type TruckStatus,
  type VehicleExpiryDates,
  type VehicleExpiryRecord,
} from '../types/logistics';
import {
  buildMergedVehicleExpiryRecords,
  countVehicleExpiryAlerts,
  findTruckMaintenanceOnDate,
  getMaintenanceAssetType,
  getResolvedTruckUnitCode,
  getTodayISO,
  getVehicleExpiryNotices,
  normalizePlateKey,
  normalizeUnitCodeKey,
} from '../utils/dispatchEngine';
import { BulkActionBar, useBulkSelection } from './BulkActionBar';
import { useConfirmDelete } from './ConfirmDeleteModal';
import { DieselCardsTab } from './DieselCardsTab';
import { VehicleExpiryTab } from './VehicleExpiryTab';
import { ProductBadge } from './ProductBadge';
import { RequiredMark } from './RequiredMark';
import { SortControl, compareValues, type SortDirection, type SortOption } from './SortControl';

type TruckSortKey = 'unitCode' | 'plateNumber' | 'model' | 'truckClass' | 'mainProduct' | 'homeDepot' | 'status';

const TRUCK_SORT_OPTIONS: SortOption<TruckSortKey>[] = [
  { value: 'unitCode', label: 'Unit Code' },
  { value: 'plateNumber', label: 'Plate No.' },
  { value: 'model', label: 'Model' },
  { value: 'truckClass', label: 'Class' },
  { value: 'mainProduct', label: 'Main Product' },
  { value: 'homeDepot', label: 'Home Depot' },
  { value: 'status', label: 'Status' },
];

interface TrucksViewProps {
  trucks: Truck[];
  trailers?: Trailer[];
  drivers?: DriverRecordView[];
  maintenancePlans: MaintenancePlan[];
  dieselCards: DieselCard[];
  vehicleExpiryRecords: VehicleExpiryRecord[];
  products?: ProductConfig[];
  onSaveTruck: (input: Omit<Truck, 'id' | 'ownerId'> & { id?: string }) => Promise<void>;
  onDeleteTruck: (id: string) => Promise<void>;
  onSaveDieselCard: (input: Omit<DieselCard, 'id' | 'ownerId'> & { id?: string }) => Promise<void>;
  onDeleteDieselCard: (id: string) => Promise<void>;
  onSeedDieselCards?: () => Promise<number>;
  onSaveVehicleExpiryRecord: (
    input: Omit<VehicleExpiryRecord, 'id' | 'ownerId'> & { id?: string }
  ) => Promise<void>;
  onDeleteVehicleExpiryRecord: (id: string) => Promise<void>;
  onSeedVehicleExpiryRecords?: () => Promise<number>;
  isAdmin?: boolean;
}

export function TrucksView({
  trucks,
  trailers = [],
  drivers = [],
  maintenancePlans,
  dieselCards,
  vehicleExpiryRecords,
  products = [],
  onSaveTruck,
  onDeleteTruck,
  onSaveDieselCard,
  onDeleteDieselCard,
  onSeedDieselCards,
  onSaveVehicleExpiryRecord,
  onDeleteVehicleExpiryRecord,
  onSeedVehicleExpiryRecords,
  isAdmin = true,
}: TrucksViewProps) {
  const [sectionTab, setSectionTab] = useState<'fleet' | 'diesel' | 'expiry'>('fleet');
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | TruckStatus>('all');
  const [sortBy, setSortBy] = useState<TruckSortKey>('unitCode');
  const [sortDir, setSortDir] = useState<SortDirection>('asc');
  const [editing, setEditing] = useState<Truck | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const confirmDelete = useConfirmDelete();
  const bulk = useBulkSelection<string>();
  const { pruneMissing } = bulk;

  useEffect(() => {
    pruneMissing(new Set(trucks.map((t) => t.id)));
  }, [trucks, pruneMissing]);

  const todayIso = useMemo(() => getTodayISO(), []);
  const mergedExpiryRecords = useMemo(
    () => buildMergedVehicleExpiryRecords(trucks, trailers, vehicleExpiryRecords),
    [trucks, trailers, vehicleExpiryRecords]
  );
  const expiryAlertSummary = useMemo(
    () =>
      countVehicleExpiryAlerts(
        mergedExpiryRecords,
        todayIso,
        VEHICLE_EXPIRY_WARNING_DAYS
      ),
    [mergedExpiryRecords, todayIso]
  );

  const expiryByTruckId = useMemo(() => {
    const map = new Map<string, VehicleExpiryRecord>();
    for (const truck of trucks) {
      const plateKey = normalizePlateKey(truck.plateNumber);
      const unitKey = normalizeUnitCodeKey(truck.unitCode);
      const match = mergedExpiryRecords.find(
        (r) =>
          r.truckId === truck.id ||
          (plateKey !== '' && normalizePlateKey(r.truckPlate) === plateKey) ||
          (unitKey !== '' && normalizeUnitCodeKey(r.unitCode) === unitKey)
      );
      if (match) map.set(truck.id, match);
    }
    return map;
  }, [trucks, mergedExpiryRecords]);

  const truckMaintenancePlans = useMemo(
    () => maintenancePlans.filter((m) => getMaintenanceAssetType(m) === 'truck'),
    [maintenancePlans]
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const mult = sortDir === 'asc' ? 1 : -1;
    return trucks
      .filter((truck) => {
        if (statusFilter !== 'all' && truck.status !== statusFilter) return false;
        if (!q) return true;
        const resolvedUnitCode = getResolvedTruckUnitCode(truck, mergedExpiryRecords).toLowerCase();
        return (
          resolvedUnitCode.includes(q) ||
          truck.plateNumber.toLowerCase().includes(q) ||
          truck.model.toLowerCase().includes(q) ||
          truck.mainProduct.toLowerCase().includes(q) ||
          truck.homeDepot.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => {
        const valA =
          sortBy === 'truckClass'
            ? TRUCK_CLASS_LABELS[normalizeTruckClass(a.truckClass)]
            : sortBy === 'unitCode'
            ? getResolvedTruckUnitCode(a, mergedExpiryRecords)
            : a[sortBy];
        const valB =
          sortBy === 'truckClass'
            ? TRUCK_CLASS_LABELS[normalizeTruckClass(b.truckClass)]
            : sortBy === 'unitCode'
            ? getResolvedTruckUnitCode(b, mergedExpiryRecords)
            : b[sortBy];
        const cmp = compareValues(valA, valB);
        if (cmp !== 0) return cmp * mult;
        return compareValues(a.plateNumber, b.plateNumber);
      });
  }, [trucks, mergedExpiryRecords, search, statusFilter, sortBy, sortDir]);

  const visibleIds = useMemo(() => filtered.map((t) => t.id), [filtered]);
  const handleBulkDelete = () => {
    const targets = filtered.filter((t) => bulk.selectedIds.has(t.id));
    if (targets.length === 0) return;
    void confirmDelete({
      entryType: targets.length === 1 ? 'Truck' : 'Trucks',
      itemName:
        targets.length === 1
          ? `${targets[0].plateNumber} (${targets[0].model})`
          : `${targets.length} selected trucks`,
    }).then(async (confirmed) => {
      if (!confirmed) return;
      for (const item of targets) {
        await onDeleteTruck(item.id);
      }
      bulk.clear();
    });
  };

  return (
    <div className="space-y-6">
      <div
        role="tablist"
        aria-label="Prime movers management sections"
        className="flex flex-wrap items-center gap-1 border-b border-slate-200"
      >
        <button
          type="button"
          role="tab"
          aria-selected={sectionTab === 'fleet'}
          onClick={() => setSectionTab('fleet')}
          className={`inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium border-b-2 transition-colors whitespace-nowrap ${
            sectionTab === 'fleet'
              ? 'border-[#132a52] text-[#132a52]'
              : 'border-transparent text-slate-600 hover:text-slate-900'
          }`}
        >
          <TruckIcon className="w-4 h-4" />
          <span>Prime Movers</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={sectionTab === 'diesel'}
          onClick={() => setSectionTab('diesel')}
          className={`inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium border-b-2 transition-colors whitespace-nowrap ${
            sectionTab === 'diesel'
              ? 'border-[#132a52] text-[#132a52]'
              : 'border-transparent text-slate-600 hover:text-slate-900'
          }`}
        >
          <CreditCard className="w-4 h-4" />
          <span>Diesel Cards</span>
          <span className="text-xs font-mono text-slate-500">({dieselCards.length})</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={sectionTab === 'expiry'}
          onClick={() => setSectionTab('expiry')}
          className={`inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium border-b-2 transition-colors whitespace-nowrap ${
            sectionTab === 'expiry'
              ? 'border-[#132a52] text-[#132a52]'
              : 'border-transparent text-slate-600 hover:text-slate-900'
          }`}
        >
          <ShieldAlert className="w-4 h-4" />
          <span>Expiry Dates</span>
          {expiryAlertSummary.totalCount > 0 && (
            <span
              className={`text-xs font-mono font-semibold tabular-nums ${
                expiryAlertSummary.redCount > 0 ? 'text-red-700' : 'text-yellow-700'
              }`}
            >
              {expiryAlertSummary.totalCount} due
            </span>
          )}
        </button>
      </div>

      {sectionTab === 'diesel' && (
        <DieselCardsTab
          dieselCards={dieselCards}
          drivers={drivers}
          trucks={trucks}
          vehicleExpiryRecords={mergedExpiryRecords}
          onSaveDieselCard={onSaveDieselCard}
          onDeleteDieselCard={onDeleteDieselCard}
          onSeedDieselCards={onSeedDieselCards}
        />
      )}

      {sectionTab === 'expiry' && (
        <VehicleExpiryTab
          records={vehicleExpiryRecords}
          trucks={trucks}
          trailers={trailers}
          onSaveRecord={onSaveVehicleExpiryRecord}
          onDeleteRecord={onDeleteVehicleExpiryRecord}
          onSeedRecords={onSeedVehicleExpiryRecords}
        />
      )}

      {sectionTab === 'fleet' && (
        <>
          <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-200/70 rounded-lg w-fit">
          {[
            { id: 'all', label: 'All Prime Movers' },
            { id: 'available', label: 'Available' },
            { id: 'dispatched', label: 'Dispatched' },
            { id: 'maintenance', label: 'Maintenance' },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setStatusFilter(tab.id as typeof statusFilter)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                statusFilter === tab.id
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="relative flex-1 sm:w-60">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              aria-label="Search prime movers"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full pl-9 pr-3 py-2 text-sm bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#132a52]"
            />
          </div>

          <SortControl
            label="Sort prime movers"
            options={TRUCK_SORT_OPTIONS}
            sortBy={sortBy}
            sortDir={sortDir}
            onChangeSortBy={setSortBy}
            onToggleDir={() => setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'))}
          />

          <button
            type="button"
            onClick={() => {
              setEditing(null);
              setModalOpen(true);
            }}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 whitespace-nowrap shrink-0"
          >
            <Plus className="w-4 h-4" />
            Add Prime Mover
          </button>
        </div>
      </div>

      <BulkActionBar
        selectedCount={bulk.selectedCount}
        itemLabel="truck"
        onClear={bulk.clear}
      >
        <button
          type="button"
          onClick={handleBulkDelete}
          className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-semibold text-white bg-red-700 rounded-md hover:bg-red-800"
        >
          <Trash2 className="w-3.5 h-3.5" />
          Delete Selected
        </button>
      </BulkActionBar>

      {filtered.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl p-10 text-center space-y-2">
          <h3 className="text-base font-semibold text-slate-900">No prime movers match this filter</h3>
          <p className="text-sm text-slate-500">
            Register prime movers with their main product and home depot (Senai or Pasir Gudang).
          </p>
        </div>
      ) : (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-semibold text-slate-600">
                  <th className="py-3 pl-4 pr-2 w-10">
                    <input
                      type="checkbox"
                      aria-label="Select all visible prime movers"
                      checked={bulk.allVisibleSelected(visibleIds)}
                      ref={(el) => {
                        if (el) el.indeterminate = bulk.someVisibleSelected(visibleIds);
                      }}
                      onChange={() => bulk.toggleAll(visibleIds)}
                      className="w-4 h-4 rounded border-slate-300 text-[#132a52] focus:ring-[#132a52]"
                    />
                  </th>
                  <th className="py-3 px-4">Unit Code</th>
                  <th className="py-3 px-4">Prime Mover &amp; Class</th>
                  <th className="py-3 px-4">Main Product</th>
                  <th className="py-3 px-4">Home Depot</th>
                  <th className="py-3 px-4">Status &amp; Compliance</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 text-sm">
                {filtered.map((truck) => {
                  const activeTodayPlan = findTruckMaintenanceOnDate(
                    truck.id,
                    todayIso,
                    maintenancePlans
                  );
                  const upcomingPlan = truckMaintenancePlans
                    .filter(
                      (m) =>
                        m.truckId === truck.id &&
                        m.status === 'scheduled' &&
                        m.endDate >= todayIso
                    )
                    .sort((a, b) => a.startDate.localeCompare(b.startDate))[0];

                  const matchedExpiry = expiryByTruckId.get(truck.id);
                  const expiryNotices = matchedExpiry
                    ? getVehicleExpiryNotices(matchedExpiry, todayIso, VEHICLE_EXPIRY_WARNING_DAYS)
                    : [];
                  const hasRedExpiry = expiryNotices.some((n) => n.highlight === 'red');

                  return (
                    <tr
                      key={truck.id}
                      className={`transition-colors align-top ${
                        bulk.isSelected(truck.id) ? 'bg-blue-50/60' : 'hover:bg-slate-50/60'
                      }`}
                    >
                      <td className="py-3.5 pl-4 pr-2 w-10">
                        <input
                          type="checkbox"
                          aria-label={`Select truck ${truck.plateNumber}`}
                          checked={bulk.isSelected(truck.id)}
                          onChange={() => bulk.toggleOne(truck.id)}
                          className="w-4 h-4 rounded border-slate-300 text-[#132a52] focus:ring-[#132a52]"
                        />
                      </td>
                      <td className="py-3.5 px-4 whitespace-nowrap font-mono text-xs font-semibold text-slate-800">
                        {getResolvedTruckUnitCode(truck, mergedExpiryRecords) || '—'}
                      </td>

                      <td className="py-3.5 px-4 whitespace-nowrap">
                        <div className="font-mono font-semibold text-slate-900">
                          {truck.plateNumber}
                        </div>
                        <div className="text-xs text-slate-500">
                          {truck.model} · {TRUCK_CLASS_LABELS[normalizeTruckClass(truck.truckClass)]}
                        </div>
                      </td>

                      <td className="py-3.5 px-4 whitespace-nowrap">
                        <ProductBadge product={truck.mainProduct} products={products} size="sm" />
                      </td>

                      <td className="py-3.5 px-4 whitespace-nowrap text-slate-700">
                        {truck.homeDepot}
                      </td>

                      <td className="py-3.5 px-4 whitespace-nowrap space-y-1">
                        <div>
                          {activeTodayPlan || truck.status === 'maintenance' ? (
                            <span className="inline-flex items-center gap-1.5 text-xs font-medium text-amber-700">
                              <Wrench className="w-3.5 h-3.5" />
                              {activeTodayPlan
                                ? `Planned Maint Today (${activeTodayPlan.reason})`
                                : 'Maintenance'}
                            </span>
                          ) : truck.status === 'available' ? (
                            <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700">
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              Available
                            </span>
                          ) : (
                            <span className="text-xs font-medium text-blue-700">Dispatched</span>
                          )}
                        </div>
                        {upcomingPlan && !activeTodayPlan && (
                          <div className="text-[11px] font-mono text-amber-800">
                            Next service: {upcomingPlan.startDate}
                            {upcomingPlan.endDate !== upcomingPlan.startDate
                              ? ` to ${upcomingPlan.endDate}`
                              : ''}{' '}
                            · {upcomingPlan.reason}
                          </div>
                        )}
                        {expiryNotices.length > 0 && (
                          <button
                            type="button"
                            onClick={() => setSectionTab('expiry')}
                            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-semibold ${
                              hasRedExpiry
                                ? 'bg-red-100 text-red-800 hover:bg-red-200'
                                : 'bg-yellow-100 text-yellow-900 hover:bg-yellow-200'
                            }`}
                          >
                            {expiryNotices[0].label}{' '}
                            {expiryNotices[0].daysLeft < 0
                              ? `(${Math.abs(expiryNotices[0].daysLeft)}d ago)`
                              : `(${expiryNotices[0].daysLeft}d)`}
                            {expiryNotices.length > 1 ? ` +${expiryNotices.length - 1}` : ''}
                          </button>
                        )}
                      </td>

                      <td className="py-3.5 px-4 whitespace-nowrap text-right">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => {
                              setEditing(truck);
                              setModalOpen(true);
                            }}
                            aria-label={`Edit ${truck.plateNumber}`}
                            className="p-1.5 text-slate-500 hover:text-slate-900 rounded-lg"
                          >
                            <Pencil className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              void confirmDelete({
                                entryType: 'Prime Mover',
                                itemName: `${truck.plateNumber} (${truck.model})`,
                              }).then((confirmed) => {
                                if (confirmed) void onDeleteTruck(truck.id);
                              });
                            }}
                            aria-label={`Delete ${truck.plateNumber}`}
                            title="Delete prime mover"
                            className="p-1.5 text-slate-400 hover:text-red-700 rounded-lg"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
        </>
      )}

      {modalOpen && (
        <TruckFormModal
          truck={editing}
          matchedExpiryRecord={editing ? expiryByTruckId.get(editing.id) ?? null : null}
          products={products}
          onClose={() => setModalOpen(false)}
          onSave={onSaveTruck}
          onDelete={onDeleteTruck}
        />
      )}
    </div>
  );
}

function TruckFormModal({
  truck,
  matchedExpiryRecord,
  products,
  onClose,
  onSave,
  onDelete,
}: {
  truck: Truck | null;
  matchedExpiryRecord: VehicleExpiryRecord | null;
  products: ProductConfig[];
  onClose: () => void;
  onSave: (input: Omit<Truck, 'id' | 'ownerId'> & { id?: string }) => Promise<void>;
  onDelete?: (id: string) => Promise<void>;
}) {
  const confirmDelete = useConfirmDelete();
  const [unitCode, setUnitCode] = useState(
    truck?.unitCode || matchedExpiryRecord?.unitCode || ''
  );
  const [plateNumber, setPlateNumber] = useState(truck?.plateNumber ?? '');
  const [model, setModel] = useState(truck?.model ?? '');
  const [truckClass, setTruckClass] = useState<TruckClass>(
    truck?.truckClass ? normalizeTruckClass(truck.truckClass) : 'prime_mover'
  );
  const [mainProduct, setMainProduct] = useState<ProductType>(
    truck?.mainProduct ? normalizeProductName(truck.mainProduct) : CARGO_TYPE_OPTIONS[0]
  );
  const productOptions = useMemo(
    () =>
      sortProducts(
        [
          ...(products.length > 0 ? products.map((p) => p.code || p.id) : CARGO_TYPE_OPTIONS),
          mainProduct,
        ],
        products
      ),
    [products, mainProduct]
  );
  const [status, setStatus] = useState<TruckStatus>(truck?.status ?? 'available');
  const [homeDepot, setHomeDepot] = useState<HomeDepot>(truck?.homeDepot ?? HOME_DEPOT_OPTIONS[0]);
  const [expiryDates, setExpiryDates] = useState<VehicleExpiryDates>(() => ({
    ...EMPTY_VEHICLE_EXPIRY_DATES,
    ...(matchedExpiryRecord?.truckDates ?? {}),
    ...(truck?.expiryDates ?? {}),
  }));
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!plateNumber.trim()) {
      setError('Plate number is required.');
      return;
    }
    if (!model.trim()) {
      setError('Truck model is required.');
      return;
    }

    setSaving(true);
    try {
      await onSave({
        id: truck?.id,
        unitCode: unitCode.trim(),
        plateNumber: plateNumber.trim(),
        model: model.trim(),
        truckClass,
        mainProduct,
        status,
        homeDepot,
        expiryDates,
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save truck.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="truck-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50"
    >
      <div className="bg-white border border-slate-200 rounded-xl w-full max-w-3xl max-h-[90vh] flex flex-col">
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
          <h2 id="truck-modal-title" className="text-lg font-semibold text-slate-900">
            {truck ? `Edit Prime Mover · ${truck.plateNumber}` : 'Add Prime Mover'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close truck dialog"
            className="p-2 text-slate-400 hover:text-slate-700 rounded-lg"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={(e) => void handleSubmit(e)} className="p-6 space-y-4 overflow-y-auto">
          {error && (
            <div className="flex items-start gap-2 p-3 bg-red-50 border border-red-200 rounded-lg text-sm text-red-800">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label htmlFor="trk-unit-code" className="block text-xs font-medium text-slate-700 mb-1.5">
                Unit Code
              </label>
              <input
                id="trk-unit-code"
                type="text"
                value={unitCode}
                onChange={(e) => setUnitCode(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>
            <div>
              <label htmlFor="trk-plate" className="block text-xs font-medium text-slate-700 mb-1.5">
                Plate Number
                <RequiredMark />
              </label>
              <input
                id="trk-plate"
                type="text"
                value={plateNumber}
                onChange={(e) => setPlateNumber(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>
            <div>
              <label htmlFor="trk-model" className="block text-xs font-medium text-slate-700 mb-1.5">
                Truck Model
                <RequiredMark />
              </label>
              <input
                id="trk-model"
                type="text"
                value={model}
                onChange={(e) => setModel(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="trk-main-product" className="block text-xs font-medium text-slate-700 mb-1.5">
                Main Product
                <RequiredMark />
              </label>
              <select
                id="trk-main-product"
                value={mainProduct}
                onChange={(e) => setMainProduct(e.target.value as ProductType)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
              >
                {productOptions.map((prod) => (
                  <option key={prod} value={prod}>
                    {prod}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="trk-class" className="block text-xs font-medium text-slate-700 mb-1.5">
                Truck Class
                <RequiredMark />
              </label>
              <select
                id="trk-class"
                value={truckClass}
                onChange={(e) => setTruckClass(e.target.value as TruckClass)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
              >
                {Object.entries(TRUCK_CLASS_LABELS).map(([k, label]) => (
                  <option key={k} value={k}>
                    {label}
                  </option>
                ))}
              </select>
              {!truckCanPullTrailer(truckClass) && (
                <p className="mt-1 text-[11px] text-slate-500">
                  Standalone unit — cannot pair up with 20ft ISOTank Chassis trailers.
                </p>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="trk-status" className="block text-xs font-medium text-slate-700 mb-1.5">
                Status
                <RequiredMark />
              </label>
              <select
                id="trk-status"
                value={status}
                onChange={(e) => setStatus(e.target.value as TruckStatus)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
              >
                <option value="available">Available</option>
                <option value="dispatched">Dispatched</option>
                <option value="maintenance">Maintenance</option>
              </select>
            </div>
            <div>
              <label htmlFor="trk-depot" className="block text-xs font-medium text-slate-700 mb-1.5">
                Home Depot
                <RequiredMark />
              </label>
              <select
                id="trk-depot"
                value={homeDepot}
                onChange={(e) => setHomeDepot(e.target.value as HomeDepot)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
              >
                {HOME_DEPOT_OPTIONS.map((depot) => (
                  <option key={depot} value={depot}>
                    {depot}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <fieldset className="border border-slate-200 rounded-lg p-3.5 space-y-2.5 bg-slate-50/50">
            <legend className="px-1.5 text-xs font-semibold text-slate-700">
              Compliance Expiry Dates (Optional — Synced to Expiry Dates)
            </legend>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
              {VEHICLE_EXPIRY_FIELDS.map((field) => (
                <div key={field.key}>
                  <label
                    htmlFor={`trk-exp-${field.key}`}
                    className="block text-[11px] font-medium text-slate-600 mb-1"
                  >
                    {field.label}
                  </label>
                  <input
                    id={`trk-exp-${field.key}`}
                    type="date"
                    value={expiryDates[field.key]}
                    onChange={(e) =>
                      setExpiryDates((prev) => ({
                        ...prev,
                        [field.key]: e.target.value,
                      }))
                    }
                    className="w-full px-2.5 py-1.5 text-xs font-mono tabular-nums bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#132a52]"
                  />
                </div>
              ))}
            </div>
          </fieldset>

          <div className="pt-2 flex flex-wrap items-center justify-between gap-3 border-t border-slate-200">
            <div>
              {truck && onDelete && (
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => {
                    void (async () => {
                      const confirmed = await confirmDelete({
                        entryType: 'Prime Mover',
                        itemName: `${truck.plateNumber} (${truck.model})`,
                      });
                      if (!confirmed) return;
                      setSaving(true);
                      try {
                        await onDelete(truck.id);
                        onClose();
                      } finally {
                        setSaving(false);
                      }
                    })();
                  }}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-sm font-medium text-red-700 bg-red-50 border border-red-200 rounded-lg hover:bg-red-100 disabled:opacity-50"
                >
                  <Trash2 className="w-4 h-4" />
                  Delete
                </button>
              )}
            </div>
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="px-4 py-2 text-sm font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 disabled:opacity-50"
              >
                {saving ? 'Saving...' : 'Save Prime Mover'}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
