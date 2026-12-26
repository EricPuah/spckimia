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
  CARGO_TYPE_OPTIONS,
  EXPIRY_WARNING_DAYS,
  getProductSpecificGravity,
  getTankCapacityLiters,
  isCargoProduct,
  litersToTons,
  normalizeProductName,
  sortProducts,
  type MaintenancePlan,
  type ProductConfig,
  type ProductType,
  type Tank,
  type TankCleanStatus,
  type Trailer,
} from '../types/logistics';
import {
  diffDaysISO,
  findMonsantoReservedTrailer,
  findTankMaintenanceOnDate,
  getExpiryHighlightLevel,
  getMaintenanceAssetType,
  getTodayISO,
} from '../utils/dispatchEngine';
import { BulkActionBar, useBulkSelection } from './BulkActionBar';
import { useConfirmDelete } from './ConfirmDeleteModal';
import { ProductBadge } from './ProductBadge';
import { RequiredMark } from './RequiredMark';
import { SortControl, compareValues, type SortDirection, type SortOption } from './SortControl';

type TankSortKey = 'tankCode' | 'product' | 'capacityLiters' | 'inspectionExpiry' | 'cleanStatus';

const TANK_SORT_OPTIONS: SortOption<TankSortKey>[] = [
  { value: 'tankCode', label: 'Tank Code' },
  { value: 'product', label: 'Product' },
  { value: 'capacityLiters', label: 'Capacity (L)' },
  { value: 'inspectionExpiry', label: 'Inspection Expiry' },
  { value: 'cleanStatus', label: 'Clean Status' },
];

interface TanksViewProps {
  tanks: Tank[];
  trailers: Trailer[];
  products: ProductConfig[];
  maintenancePlans?: MaintenancePlan[];
  onSaveTank: (input: Omit<Tank, 'id' | 'ownerId'> & { id?: string }) => Promise<void>;
  onDeleteTank: (id: string) => Promise<void>;
  isAdmin?: boolean;
}

export function TanksView({
  tanks,
  trailers,
  products,
  maintenancePlans = [],
  onSaveTank,
  onDeleteTank,
  isAdmin = true,
}: TanksViewProps) {
  const [search, setSearch] = useState('');
  const [sortBy, setSortBy] = useState<TankSortKey>('tankCode');
  const [sortDir, setSortDir] = useState<SortDirection>('asc');
  const [editing, setEditing] = useState<Tank | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const confirmDelete = useConfirmDelete();
  const bulk = useBulkSelection<string>();
  const { pruneMissing } = bulk;

  useEffect(() => {
    pruneMissing(new Set(tanks.map((t) => t.id)));
  }, [tanks, pruneMissing]);

  const todayIso = useMemo(() => getTodayISO(), []);
  const trailerMap = useMemo(() => new Map(trailers.map((r) => [r.id, r])), [trailers]);
  const tankMaintenancePlans = useMemo(
    () => maintenancePlans.filter((m) => getMaintenanceAssetType(m) === 'tank'),
    [maintenancePlans]
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const mult = sortDir === 'asc' ? 1 : -1;
    return tanks
      .filter((tank) => {
        if (!q) return true;
        const mountedTrailer = tank.currentTrailerId
          ? trailerMap.get(tank.currentTrailerId)
          : undefined;
        return (
          tank.tankCode.toLowerCase().includes(q) ||
          tank.product.toLowerCase().includes(q) ||
          (mountedTrailer?.trailerCode.toLowerCase().includes(q) ?? false)
        );
      })
      .sort((a, b) => {
        let cmp = 0;
        if (sortBy === 'capacityLiters') {
          cmp = compareValues(
            getTankCapacityLiters(a, products),
            getTankCapacityLiters(b, products)
          );
        } else {
          cmp = compareValues(a[sortBy], b[sortBy]);
        }
        if (cmp !== 0) return cmp * mult;
        return compareValues(a.tankCode, b.tankCode);
      });
  }, [tanks, search, trailerMap, sortBy, sortDir, products]);

  const visibleIds = useMemo(() => filtered.map((t) => t.id), [filtered]);
  const handleBulkDelete = () => {
    const targets = filtered.filter((t) => bulk.selectedIds.has(t.id));
    if (targets.length === 0) return;
    void confirmDelete({
      entryType: targets.length === 1 ? 'Tank' : 'Tanks',
      itemName:
        targets.length === 1 ? targets[0].tankCode : `${targets.length} selected tanks`,
    }).then(async (confirmed) => {
      if (!confirmed) return;
      for (const item of targets) {
        await onDeleteTank(item.id);
      }
      bulk.clear();
    });
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3 flex-1">
          <div className="relative flex-1 sm:max-w-xs">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              aria-label="Search tanks"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full pl-9 pr-3 py-2 text-sm bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#132a52]"
            />
          </div>
          <SortControl
            label="Sort tanks"
            options={TANK_SORT_OPTIONS}
            sortBy={sortBy}
            sortDir={sortDir}
            onChangeSortBy={setSortBy}
            onToggleDir={() => setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'))}
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => {
              setEditing(null);
              setModalOpen(true);
            }}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 whitespace-nowrap shrink-0"
          >
            <Plus className="w-4 h-4" />
            Add Tank
          </button>
        </div>
      </div>

      <BulkActionBar
        selectedCount={bulk.selectedCount}
        itemLabel="tank"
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
          <h3 className="text-base font-semibold text-slate-900">No tanks registered</h3>
          <p className="text-sm text-slate-500">
            Add tanks with capacity in Liters, dedicated product, inspection expiry, and current trailer placement.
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
                      aria-label="Select all visible tanks"
                      checked={bulk.allVisibleSelected(visibleIds)}
                      ref={(el) => {
                        if (el) el.indeterminate = bulk.someVisibleSelected(visibleIds);
                      }}
                      onChange={() => bulk.toggleAll(visibleIds)}
                      className="w-4 h-4 rounded border-slate-300 text-[#132a52] focus:ring-[#132a52]"
                    />
                  </th>
                  <th className="py-3 px-4">Tank Code</th>
                  <th className="py-3 px-4">Product</th>
                  <th className="py-3 px-4">Capacity (Liters &amp; Max Tons)</th>
                  <th className="py-3 px-4">Mounted Trailer</th>
                  <th className="py-3 px-4 whitespace-nowrap">Insp. Exp</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 text-sm">
                {filtered.map((tank) => {
                  const mountedTrailer = tank.currentTrailerId
                    ? trailerMap.get(tank.currentTrailerId)
                    : undefined;
                  const capLiters = getTankCapacityLiters(tank, products);
                  const prodCode = normalizeProductName(tank.product);
                  const sg = getProductSpecificGravity(products, prodCode);
                  const maxTons = litersToTons(capLiters, sg);
                  const inspDays = tank.inspectionExpiry
                    ? diffDaysISO(todayIso, tank.inspectionExpiry)
                    : null;
                  const inspLevel = getExpiryHighlightLevel(inspDays, EXPIRY_WARNING_DAYS.default);
                  const activeTodayPlan = findTankMaintenanceOnDate(
                    tank.id,
                    todayIso,
                    tankMaintenancePlans
                  );
                  const upcomingPlan = tankMaintenancePlans
                    .filter(
                      (m) =>
                        m.tankId === tank.id &&
                        m.status === 'scheduled' &&
                        m.endDate >= todayIso
                    )
                    .sort((a, b) => a.startDate.localeCompare(b.startDate))[0];

                  return (
                    <tr
                      key={tank.id}
                      className={`transition-colors ${
                        bulk.isSelected(tank.id) ? 'bg-blue-50/60' : 'hover:bg-slate-50/60'
                      }`}
                    >
                      <td className="py-3.5 pl-4 pr-2 w-10">
                        <input
                          type="checkbox"
                          aria-label={`Select tank ${tank.tankCode}`}
                          checked={bulk.isSelected(tank.id)}
                          onChange={() => bulk.toggleOne(tank.id)}
                          className="w-4 h-4 rounded border-slate-300 text-[#132a52] focus:ring-[#132a52]"
                        />
                      </td>
                      <td className="py-3.5 px-4 whitespace-nowrap">
                        <div className="font-mono font-semibold text-slate-900">
                          {tank.tankCode}
                        </div>
                      </td>

                      <td className="py-3.5 px-4 whitespace-nowrap">
                        <ProductBadge product={tank.product} products={products} size="sm" />
                      </td>

                      <td className="py-3.5 px-4 whitespace-nowrap tabular-nums">
                        <div className="font-mono font-semibold text-slate-900">
                          {capLiters.toLocaleString()} L
                        </div>
                        <div className="text-[11px] font-mono text-slate-500">
                          {isCargoProduct(prodCode)
                            ? 'CARGO / Flatbed'
                            : `Max ${maxTons} T @ SG ${sg.toFixed(2)}`}
                        </div>
                      </td>

                      <td className="py-3.5 px-4 whitespace-nowrap text-xs">
                        {mountedTrailer ? (
                          <div>
                            <div>
                              <span className="font-mono font-medium text-slate-900">
                                {mountedTrailer.trailerCode}
                              </span>
                              <span className="text-slate-500"> · {mountedTrailer.homeDepot}</span>
                            </div>
                            {findMonsantoReservedTrailer(trailers)?.id === mountedTrailer.id && (
                              <div className="mt-1">
                                <span className="inline-flex items-center px-1.5 py-0.5 rounded bg-purple-100 text-purple-900 text-[10px] font-semibold">
                                  Reserved: Monsanto Only
                                </span>
                              </div>
                            )}
                          </div>
                        ) : (
                          <span className="text-slate-500">Unmounted (yard pool)</span>
                        )}
                      </td>

                      <td className="py-3.5 px-4 whitespace-nowrap text-xs font-mono tabular-nums">
                        {tank.inspectionExpiry ? (
                          <span
                            className={
                              inspLevel === 'red'
                                ? 'inline-flex items-center px-2 py-0.5 rounded bg-red-100 text-red-900 font-semibold'
                                : inspLevel === 'yellow'
                                ? 'inline-flex items-center px-2 py-0.5 rounded bg-yellow-100 text-yellow-900 font-semibold'
                                : 'text-slate-700'
                            }
                          >
                            {tank.inspectionExpiry}
                          </span>
                        ) : (
                          <span className="text-slate-400">Not set</span>
                        )}
                      </td>

                      <td className="py-3.5 px-4 whitespace-nowrap text-xs">
                        <div className="flex flex-col items-start gap-1">
                          <span
                            className={
                              tank.cleanStatus === 'clean'
                                ? 'text-emerald-700 font-medium inline-flex items-center gap-1'
                                : 'text-amber-700 font-medium'
                            }
                          >
                            {tank.cleanStatus === 'clean' && <CheckCircle2 className="w-3.5 h-3.5" />}
                            {tank.cleanStatus === 'clean'
                              ? 'Clean'
                              : tank.cleanStatus === 'requires_wash'
                              ? 'Requires Wash'
                              : 'In Use'}
                          </span>
                          {activeTodayPlan && (
                            <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-amber-700">
                              <Wrench className="w-3 h-3" />
                              Planned Maint Today ({activeTodayPlan.reason})
                            </span>
                          )}
                          {upcomingPlan && !activeTodayPlan && (
                            <span className="text-[11px] font-mono text-amber-800">
                              Next service: {upcomingPlan.startDate}
                              {upcomingPlan.endDate !== upcomingPlan.startDate
                                ? ` to ${upcomingPlan.endDate}`
                                : ''}{' '}
                              · {upcomingPlan.reason}
                            </span>
                          )}
                        </div>
                      </td>

                      <td className="py-3.5 px-4 whitespace-nowrap text-right">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => {
                              setEditing(tank);
                              setModalOpen(true);
                            }}
                            aria-label={`Edit ${tank.tankCode}`}
                            className="p-1.5 text-slate-500 hover:text-slate-900 rounded-lg"
                          >
                            <Pencil className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              void confirmDelete({
                                entryType: 'Tank',
                                itemName: tank.tankCode,
                              }).then((confirmed) => {
                                if (confirmed) void onDeleteTank(tank.id);
                              });
                            }}
                            aria-label={`Delete ${tank.tankCode}`}
                            title="Delete tank"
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
        <TankFormModal
          tank={editing}
          trailers={trailers}
          products={products}
          onClose={() => setModalOpen(false)}
          onSave={onSaveTank}
          onDelete={onDeleteTank}
        />
      )}
    </div>
  );
}

function TankFormModal({
  tank,
  trailers,
  products,
  onClose,
  onSave,
  onDelete,
}: {
  tank: Tank | null;
  trailers: Trailer[];
  products: ProductConfig[];
  onClose: () => void;
  onSave: (input: Omit<Tank, 'id' | 'ownerId'> & { id?: string }) => Promise<void>;
  onDelete?: (id: string) => Promise<void>;
}) {
  const confirmDelete = useConfirmDelete();
  const [tankCode, setTankCode] = useState(tank?.tankCode ?? '');
  const [product, setProduct] = useState<ProductType>(
    tank?.product ? normalizeProductName(tank.product) : CARGO_TYPE_OPTIONS[0]
  );
  const productOptions = useMemo(
    () =>
      sortProducts(
        [
          ...(products.length > 0 ? products.map((p) => p.code || p.id) : CARGO_TYPE_OPTIONS),
          product,
        ],
        products
      ),
    [products, product]
  );
  const [capacityLiters, setCapacityLiters] = useState(
    String(tank ? getTankCapacityLiters(tank, products) : 18000)
  );
  const [cleanStatus, setCleanStatus] = useState<TankCleanStatus>(tank?.cleanStatus ?? 'clean');
  const [inspectionExpiry, setInspectionExpiry] = useState(tank?.inspectionExpiry ?? '');
  const [currentTrailerId, setCurrentTrailerId] = useState(tank?.currentTrailerId ?? '');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const sg = getProductSpecificGravity(products, product);
  const parsedLiters = Number(capacityLiters);
  const previewMaxTons =
    Number.isFinite(parsedLiters) && parsedLiters > 0 ? litersToTons(parsedLiters, sg) : 0;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!tankCode.trim()) {
      setError('Tank code is required.');
      return;
    }
    if (!Number.isFinite(parsedLiters) || parsedLiters < 100 || parsedLiters > 100000) {
      setError('Capacity must be between 100 and 100,000 Liters.');
      return;
    }

    setSaving(true);
    try {
      await onSave({
        id: tank?.id,
        tankCode: tankCode.trim(),
        product,
        capacityLiters: Math.round(parsedLiters),
        cleanStatus,
        inspectionExpiry: inspectionExpiry.trim(),
        currentTrailerId,
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save tank.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="tank-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50"
    >
      <div className="bg-white border border-slate-200 rounded-xl w-full max-w-2xl max-h-[90vh] flex flex-col">
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-3">
          <h2 id="tank-modal-title" className="text-lg font-semibold text-slate-900 truncate">
            {tank ? `Edit Tank · ${tank.tankCode}` : 'Add Fleet Tank'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close tank dialog"
            className="p-2 text-slate-400 hover:text-slate-700 rounded-lg shrink-0"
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
              <label htmlFor="tnk-code" className="block text-xs font-medium text-slate-700 mb-1.5">
                Tank Code
                <RequiredMark />
              </label>
              <input
                id="tnk-code"
                type="text"
                value={tankCode}
                onChange={(e) => setTankCode(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>

            <div>
              <label htmlFor="tnk-product" className="block text-xs font-medium text-slate-700 mb-1.5">
                Product
                <RequiredMark />
              </label>
              <select
                id="tnk-product"
                value={product}
                onChange={(e) => setProduct(e.target.value as ProductType)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
              >
                {productOptions.map((prod) => (
                  <option key={prod} value={prod}>
                    {prod}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="tnk-cap" className="block text-xs font-medium text-slate-700 mb-1.5">
                Capacity (Liters)
                <RequiredMark />
              </label>
              <input
                id="tnk-cap"
                type="number"
                min={100}
                max={100000}
                step={100}
                value={capacityLiters}
                onChange={(e) => setCapacityLiters(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
              <p className="text-[11px] text-slate-500 mt-1 tabular-nums">
                {isCargoProduct(product)
                  ? 'CARGO load unit'
                  : `Max payload for ${product} (SG ${sg.toFixed(2)}): ${previewMaxTons} Tons`}
              </p>
            </div>

            <div>
              <label htmlFor="tnk-insp" className="block text-xs font-medium text-slate-700 mb-1.5">
                Inspection Expiry (Optional)
              </label>
              <input
                id="tnk-insp"
                type="date"
                value={inspectionExpiry}
                onChange={(e) => setInspectionExpiry(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="tnk-clean" className="block text-xs font-medium text-slate-700 mb-1.5">
                Clean Status
                <RequiredMark />
              </label>
              <select
                id="tnk-clean"
                value={cleanStatus}
                onChange={(e) => setCleanStatus(e.target.value as TankCleanStatus)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
              >
                <option value="clean">Clean</option>
                <option value="requires_wash">Requires Wash</option>
                <option value="in_use">In Use</option>
              </select>
            </div>

            <div>
              <label htmlFor="tnk-trailer" className="block text-xs font-medium text-slate-700 mb-1.5">
                Mounted Trailer (Fixed)
              </label>
              <select
                id="tnk-trailer"
                value={currentTrailerId}
                onChange={(e) => setCurrentTrailerId(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
              >
                <option value="">Unmounted (yard pool)</option>
                {trailers.map((trailer) => (
                  <option key={trailer.id} value={trailer.id}>
                    {trailer.trailerCode} ({trailer.homeDepot})
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="pt-2 flex flex-wrap items-center justify-between gap-3 border-t border-slate-200">
            <div>
              {tank && onDelete && (
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => {
                    void (async () => {
                      const confirmed = await confirmDelete({
                        entryType: 'Tank',
                        itemName: tank.tankCode,
                      });
                      if (!confirmed) return;
                      setSaving(true);
                      try {
                        await onDelete(tank.id);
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
                {saving ? 'Saving...' : 'Save Tank'}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
