import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Pencil,
  Plus,
  Search,
  Trash2,
  Wrench,
  X,
} from 'lucide-react';
import {
  HOME_DEPOT_OPTIONS,
  TRAILER_CHASSIS_LABELS,
  normalizeTrailerChassisType,
  truckCanPullTrailer,
  type HomeDepot,
  type MaintenancePlan,
  type ProductConfig,
  type Trailer,
  type TrailerChassisType,
  type Truck,
  type TruckStatus,
} from '../types/logistics';
import {
  findMonsantoReservedTrailer,
  findTrailerMaintenanceOnDate,
  getMaintenanceAssetType,
  getTodayISO,
} from '../utils/dispatchEngine';
import { BulkActionBar, useBulkSelection } from './BulkActionBar';
import { useConfirmDelete } from './ConfirmDeleteModal';
import { ProductBadge } from './ProductBadge';
import { RequiredMark } from './RequiredMark';
import { SortControl, compareValues, type SortDirection, type SortOption } from './SortControl';

type TrailerSortKey = 'trailerCode' | 'mainTruck' | 'homeDepot' | 'status';

const TRAILER_SORT_OPTIONS: SortOption<TrailerSortKey>[] = [
  { value: 'trailerCode', label: 'Trailer Code' },
  { value: 'mainTruck', label: 'Main Truck' },
  { value: 'homeDepot', label: 'Home Depot' },
  { value: 'status', label: 'Status' },
];

interface TrailersViewProps {
  trailers: Trailer[];
  trucks: Truck[];
  products?: ProductConfig[];
  maintenancePlans?: MaintenancePlan[];
  onSaveTrailer: (input: Omit<Trailer, 'id' | 'ownerId'> & { id?: string }) => Promise<void>;
  onDeleteTrailer: (id: string) => Promise<void>;
  isAdmin?: boolean;
}

export function TrailersView({
  trailers,
  trucks,
  products = [],
  maintenancePlans = [],
  onSaveTrailer,
  onDeleteTrailer,
  isAdmin = true,
}: TrailersViewProps) {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | TruckStatus>('all');
  const [sortBy, setSortBy] = useState<TrailerSortKey>('trailerCode');
  const [sortDir, setSortDir] = useState<SortDirection>('asc');
  const [editing, setEditing] = useState<Trailer | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const confirmDelete = useConfirmDelete();
  const bulk = useBulkSelection<string>();
  const { pruneMissing } = bulk;

  useEffect(() => {
    pruneMissing(new Set(trailers.map((t) => t.id)));
  }, [trailers, pruneMissing]);

  const todayIso = useMemo(() => getTodayISO(), []);
  const truckMap = useMemo(() => new Map(trucks.map((t) => [t.id, t])), [trucks]);
  const trailerMaintenancePlans = useMemo(
    () => maintenancePlans.filter((m) => getMaintenanceAssetType(m) === 'trailer'),
    [maintenancePlans]
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const mult = sortDir === 'asc' ? 1 : -1;
    return trailers
      .filter((trailer) => {
        if (statusFilter !== 'all' && trailer.status !== statusFilter) return false;
        if (!q) return true;
        const mainTruck = trailer.mainTruckId ? truckMap.get(trailer.mainTruckId) : undefined;
        return (
          trailer.trailerCode.toLowerCase().includes(q) ||
          trailer.homeDepot.toLowerCase().includes(q) ||
          (mainTruck?.plateNumber.toLowerCase().includes(q) ?? false) ||
          (mainTruck?.model.toLowerCase().includes(q) ?? false)
        );
      })
      .sort((a, b) => {
        let cmp = 0;
        if (sortBy === 'mainTruck') {
          const plateA = a.mainTruckId ? truckMap.get(a.mainTruckId)?.plateNumber ?? '' : '';
          const plateB = b.mainTruckId ? truckMap.get(b.mainTruckId)?.plateNumber ?? '' : '';
          cmp = compareValues(plateA, plateB);
        } else {
          cmp = compareValues(a[sortBy], b[sortBy]);
        }
        if (cmp !== 0) return cmp * mult;
        return compareValues(a.trailerCode, b.trailerCode);
      });
  }, [trailers, statusFilter, search, truckMap, sortBy, sortDir]);

  const visibleIds = useMemo(() => filtered.map((t) => t.id), [filtered]);
  const handleBulkDelete = () => {
    const targets = filtered.filter((t) => bulk.selectedIds.has(t.id));
    if (targets.length === 0) return;
    void confirmDelete({
      entryType: targets.length === 1 ? 'Trailer' : 'Trailers',
      itemName:
        targets.length === 1
          ? targets[0].trailerCode
          : `${targets.length} selected trailers`,
    }).then(async (confirmed) => {
      if (!confirmed) return;
      for (const item of targets) {
        await onDeleteTrailer(item.id);
      }
      bulk.clear();
    });
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-200/70 rounded-lg w-fit">
          {[
            { id: 'all', label: 'All Trailers' },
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
              aria-label="Search trailers"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full pl-9 pr-3 py-2 text-sm bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#132a52]"
            />
          </div>

          <SortControl
            label="Sort trailers"
            options={TRAILER_SORT_OPTIONS}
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
            Add Trailer
          </button>
        </div>
      </div>

      <BulkActionBar
        selectedCount={bulk.selectedCount}
        itemLabel="trailer"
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
          <h3 className="text-base font-semibold text-slate-900">No trailers match this filter</h3>
          <p className="text-sm text-slate-500">
            Register trailers and pair each one with its main truck couple at Senai or Pasir Gudang.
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
                      aria-label="Select all visible trailers"
                      checked={bulk.allVisibleSelected(visibleIds)}
                      ref={(el) => {
                        if (el) el.indeterminate = bulk.someVisibleSelected(visibleIds);
                      }}
                      onChange={() => bulk.toggleAll(visibleIds)}
                      className="w-4 h-4 rounded border-slate-300 text-[#132a52] focus:ring-[#132a52]"
                    />
                  </th>
                  <th className="py-3 px-4">Trailer &amp; Chassis</th>
                  <th className="py-3 px-4">Main Truck Couple</th>
                  <th className="py-3 px-4">Home Depot</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 text-sm">
                {filtered.map((trailer) => {
                  const mainTruck = trailer.mainTruckId
                    ? truckMap.get(trailer.mainTruckId)
                    : undefined;
                  const activeTodayPlan = findTrailerMaintenanceOnDate(
                    trailer.id,
                    todayIso,
                    trailerMaintenancePlans
                  );
                  const upcomingPlan = trailerMaintenancePlans
                    .filter(
                      (m) =>
                        m.trailerId === trailer.id &&
                        m.status === 'scheduled' &&
                        m.endDate >= todayIso
                    )
                    .sort((a, b) => a.startDate.localeCompare(b.startDate))[0];
                  return (
                    <tr
                      key={trailer.id}
                      className={`transition-colors ${
                        bulk.isSelected(trailer.id) ? 'bg-blue-50/60' : 'hover:bg-slate-50/60'
                      }`}
                    >
                      <td className="py-3.5 pl-4 pr-2 w-10">
                        <input
                          type="checkbox"
                          aria-label={`Select trailer ${trailer.trailerCode}`}
                          checked={bulk.isSelected(trailer.id)}
                          onChange={() => bulk.toggleOne(trailer.id)}
                          className="w-4 h-4 rounded border-slate-300 text-[#132a52] focus:ring-[#132a52]"
                        />
                      </td>
                      <td className="py-3.5 px-4 whitespace-nowrap">
                        <div className="font-mono font-semibold text-slate-900 flex items-center gap-2">
                          <span>{trailer.trailerCode}</span>
                          {findMonsantoReservedTrailer(trailers)?.id === trailer.id && (
                            <span className="inline-flex items-center px-1.5 py-0.5 rounded bg-purple-100 text-purple-900 font-sans text-[10px] font-semibold">
                              Reserved: Monsanto Only
                            </span>
                          )}
                        </div>
                        <div className="text-xs text-slate-500">
                          {TRAILER_CHASSIS_LABELS[normalizeTrailerChassisType(trailer.chassisType)]}
                        </div>
                      </td>

                      <td className="py-3.5 px-4 whitespace-nowrap">
                        {mainTruck ? (
                          <div>
                            <div className="font-mono font-medium text-slate-900">
                              {mainTruck.plateNumber} · {mainTruck.model}
                            </div>
                            <div className="flex items-center gap-1.5 text-xs text-slate-500 mt-0.5">
                              <span>Preferred main couple</span>
                              <ProductBadge product={mainTruck.mainProduct} products={products} size="xs" />
                            </div>
                          </div>
                        ) : (
                          <span className="text-xs text-slate-500">Pool trailer (any truck)</span>
                        )}
                      </td>

                      <td className="py-3.5 px-4 whitespace-nowrap text-slate-700">
                        {trailer.homeDepot}
                      </td>

                      <td className="py-3.5 px-4 whitespace-nowrap space-y-1">
                        <div>
                          {activeTodayPlan || trailer.status === 'maintenance' ? (
                            <span className="inline-flex items-center gap-1.5 text-xs font-medium text-amber-700">
                              <Wrench className="w-3.5 h-3.5" />
                              {activeTodayPlan
                                ? `Planned Maint Today (${activeTodayPlan.reason})`
                                : 'Maintenance'}
                            </span>
                          ) : trailer.status === 'available' ? (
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
                      </td>

                      <td className="py-3.5 px-4 whitespace-nowrap text-right">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => {
                              setEditing(trailer);
                              setModalOpen(true);
                            }}
                            aria-label={`Edit ${trailer.trailerCode}`}
                            className="p-1.5 text-slate-500 hover:text-slate-900 rounded-lg"
                          >
                            <Pencil className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              void confirmDelete({
                                entryType: 'Trailer',
                                itemName: trailer.trailerCode,
                              }).then((confirmed) => {
                                if (confirmed) void onDeleteTrailer(trailer.id);
                              });
                            }}
                            aria-label={`Delete ${trailer.trailerCode}`}
                            title="Delete trailer"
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

      {modalOpen && (
        <TrailerFormModal
          trailer={editing}
          trucks={trucks}
          onClose={() => setModalOpen(false)}
          onSave={onSaveTrailer}
          onDelete={onDeleteTrailer}
        />
      )}
    </div>
  );
}

function TrailerFormModal({
  trailer,
  trucks,
  onClose,
  onSave,
  onDelete,
}: {
  trailer: Trailer | null;
  trucks: Truck[];
  onClose: () => void;
  onSave: (input: Omit<Trailer, 'id' | 'ownerId'> & { id?: string }) => Promise<void>;
  onDelete?: (id: string) => Promise<void>;
}) {
  const confirmDelete = useConfirmDelete();
  const eligibleCoupleTrucks = useMemo(
    () => trucks.filter((t) => truckCanPullTrailer(t.truckClass)),
    [trucks]
  );
  const initialTruckId = useMemo(() => {
    if (!trailer?.mainTruckId) return '';
    const match = trucks.find((t) => t.id === trailer.mainTruckId);
    return match && truckCanPullTrailer(match.truckClass) ? trailer.mainTruckId : '';
  }, [trailer, trucks]);

  const [trailerCode, setTrailerCode] = useState(trailer?.trailerCode ?? '');
  const [chassisType, setChassisType] = useState<TrailerChassisType>(
    normalizeTrailerChassisType(trailer?.chassisType)
  );
  const [mainTruckId, setMainTruckId] = useState(initialTruckId);
  const [status, setStatus] = useState<TruckStatus>(trailer?.status ?? 'available');
  const [homeDepot, setHomeDepot] = useState<HomeDepot>(trailer?.homeDepot ?? HOME_DEPOT_OPTIONS[0]);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!trailerCode.trim()) {
      setError('Trailer code is required.');
      return;
    }
    if (mainTruckId) {
      const chosen = trucks.find((t) => t.id === mainTruckId);
      if (!chosen || !truckCanPullTrailer(chosen.truckClass)) {
        setError('Rigid CARGO Trucks and Box Vans cannot pair up with a trailer. Pick a Prime Mover.');
        return;
      }
    }

    setSaving(true);
    try {
      await onSave({
        id: trailer?.id,
        trailerCode: trailerCode.trim(),
        chassisType,
        mainTruckId,
        status,
        homeDepot,
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save trailer.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="trailer-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50"
    >
      <div className="bg-white border border-slate-200 rounded-xl w-full max-w-2xl max-h-[90vh] flex flex-col">
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
          <h2 id="trailer-modal-title" className="text-lg font-semibold text-slate-900">
            {trailer ? `Edit Trailer · ${trailer.trailerCode}` : 'Add Fleet Trailer'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close trailer dialog"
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

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="trl-code" className="block text-xs font-medium text-slate-700 mb-1.5">
                Trailer Code
                <RequiredMark />
              </label>
              <input
                id="trl-code"
                type="text"
                value={trailerCode}
                onChange={(e) => setTrailerCode(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>

            <div>
              <label htmlFor="trl-chassis" className="block text-xs font-medium text-slate-700 mb-1.5">
                Chassis Type
                <RequiredMark />
              </label>
              <select
                id="trl-chassis"
                value={chassisType}
                onChange={(e) => setChassisType(e.target.value as TrailerChassisType)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
              >
                {Object.entries(TRAILER_CHASSIS_LABELS).map(([k, label]) => (
                  <option key={k} value={k}>
                    {label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label htmlFor="trl-main-truck" className="block text-xs font-medium text-slate-700 mb-1.5">
              Main Truck Couple (Prime Movers Only)
            </label>
            <select
              id="trl-main-truck"
              value={mainTruckId}
              onChange={(e) => setMainTruckId(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
            >
              <option value="">Pool trailer (no fixed main truck)</option>
              {eligibleCoupleTrucks.map((truck) => (
                <option key={truck.id} value={truck.id}>
                  {truck.plateNumber} · {truck.model} ({truck.homeDepot} · {truck.mainProduct})
                </option>
              ))}
            </select>
            <p className="mt-1.5 text-xs text-slate-500">
              Only Prime Movers can pull 20ft ISOTank Chassis trailers. Rigid CARGO Trucks and Box Vans operate standalone and cannot pair with trailers.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="trl-depot" className="block text-xs font-medium text-slate-700 mb-1.5">
                Home Depot
                <RequiredMark />
              </label>
              <select
                id="trl-depot"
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

            <div>
              <label htmlFor="trl-status" className="block text-xs font-medium text-slate-700 mb-1.5">
                Status
                <RequiredMark />
              </label>
              <select
                id="trl-status"
                value={status}
                onChange={(e) => setStatus(e.target.value as TruckStatus)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
              >
                <option value="available">Available</option>
                <option value="dispatched">Dispatched</option>
                <option value="maintenance">Maintenance</option>
              </select>
            </div>
          </div>

          <div className="pt-2 flex flex-wrap items-center justify-between gap-3 border-t border-slate-200">
            <div>
              {trailer && onDelete && (
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => {
                    void (async () => {
                      const confirmed = await confirmDelete({
                        entryType: 'Trailer',
                        itemName: trailer.trailerCode,
                      });
                      if (!confirmed) return;
                      setSaving(true);
                      try {
                        await onDelete(trailer.id);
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
                {saving ? 'Saving...' : 'Save Trailer'}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
