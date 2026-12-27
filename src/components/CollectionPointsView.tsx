import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  Pencil,
  Plus,
  Search,
  ShieldCheck,
  Trash2,
  Warehouse,
  X,
} from 'lucide-react';
import {
  CUSTOMER_SIC_CATALOG,
  DRIVER_PASS_CATALOG,
  buildAreaOptionGroups,
  getCustomerSicSpec,
  getDriverPassSpec,
  getMergedAreaOptions,
  normalizeSiteProducts,
  type CollectionPoint,
  type CustomerSicSpec,
  type DeliveryArea,
  type ProductConfig,
} from '../types/logistics';
import {
  collectionPointRequiresCcmEntry,
  locationRequiresJurongIslandPass,
} from '../utils/routeOptimizer';
import { useConfirmDelete } from './ConfirmDeleteModal';
import { BulkActionBar, useBulkSelection } from './BulkActionBar';
import { ProductBadge } from './ProductBadge';
import { RequiredMark } from './RequiredMark';
import { SiteProductsSelector } from './SiteProductsSelector';
import { SortControl, compareValues, type SortDirection, type SortOption } from './SortControl';

type PickupSortKey = 'name' | 'zone' | 'sicNeeded';

const PICKUP_SORT_OPTIONS: SortOption<PickupSortKey>[] = [
  { value: 'name', label: 'Location Name' },
  { value: 'zone', label: 'Area / Zone' },
  { value: 'sicNeeded', label: 'SIC / Pass Needed' },
];

interface CollectionPointsViewProps {
  collectionPoints: CollectionPoint[];
  sicCatalog?: CustomerSicSpec[];
  deliveryAreas?: DeliveryArea[];
  products?: ProductConfig[];
  onSaveCollectionPoint: (input: Omit<CollectionPoint, 'id' | 'ownerId'> & { id?: string }) => Promise<void>;
  onDeleteCollectionPoint: (id: string) => Promise<void>;
  isAdmin?: boolean;
}

function getPickupComplianceLabel(key: string, sicCatalog: readonly CustomerSicSpec[]): string {
  if (!key) return '';
  if (key === 'JURONG_ISLAND_PASS') return 'Jurong Island Pass';
  return getDriverPassSpec(key)?.label ?? getCustomerSicSpec(key, sicCatalog)?.label ?? key;
}

export function CollectionPointsView({
  collectionPoints,
  sicCatalog,
  deliveryAreas = [],
  products = [],
  onSaveCollectionPoint,
  onDeleteCollectionPoint,
  isAdmin = true,
}: CollectionPointsViewProps) {
  const effectiveSicCatalog = useMemo(
    () => (sicCatalog && sicCatalog.length > 0 ? sicCatalog : CUSTOMER_SIC_CATALOG),
    [sicCatalog]
  );
  const [search, setSearch] = useState('');
  const [sortBy, setSortBy] = useState<PickupSortKey>('name');
  const [sortDir, setSortDir] = useState<SortDirection>('asc');
  const [editing, setEditing] = useState<CollectionPoint | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const confirmDelete = useConfirmDelete();
  const selection = useBulkSelection<string>();

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const mult = sortDir === 'asc' ? 1 : -1;
    return collectionPoints
      .filter(
        (cp) =>
          !q ||
          cp.name.toLowerCase().includes(q) ||
          cp.zone.toLowerCase().includes(q) ||
          cp.notes.toLowerCase().includes(q) ||
          (cp.products ?? []).some((p) => p.toLowerCase().includes(q))
      )
      .sort((a, b) => {
        const cmp = compareValues(a[sortBy], b[sortBy]);
        if (cmp !== 0) return cmp * mult;
        return compareValues(a.name, b.name);
      });
  }, [collectionPoints, search, sortBy, sortDir]);

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3 flex-1">
          <div className="relative flex-1 sm:max-w-xs">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              aria-label="Search pickup locations"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full pl-9 pr-3 py-2 text-sm bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#132a52]"
            />
          </div>
          <SortControl
            label="Sort pickup locations"
            options={PICKUP_SORT_OPTIONS}
            sortBy={sortBy}
            sortDir={sortDir}
            onChangeSortBy={setSortBy}
            onToggleDir={() => setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'))}
          />
        </div>

        <button
          type="button"
          onClick={() => {
            setEditing(null);
            setModalOpen(true);
          }}
          className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 whitespace-nowrap shrink-0"
        >
          <Plus className="w-4 h-4" />
          Add Pickup Location
        </button>
      </div>

      {isAdmin && (
        <BulkActionBar
          selectedCount={selection.selectedCount}
          itemLabel="location"
          onClear={selection.clear}
        >
          <button
            type="button"
            onClick={() => {
              const ids = selection.selectedList;
              if (ids.length === 0) return;
              void confirmDelete({
                entryType: 'Pickup Locations',
                itemName: `${ids.length} selected pickup location${ids.length === 1 ? '' : 's'}`,
              }).then(async (confirmed) => {
                if (!confirmed) return;
                for (const id of ids) {
                  await onDeleteCollectionPoint(id);
                }
                selection.clear();
              });
            }}
            className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-semibold text-white bg-red-700 rounded-md hover:bg-red-800"
          >
            <Trash2 className="w-3.5 h-3.5" />
            Delete Selected
          </button>
        </BulkActionBar>
      )}

      {filtered.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl p-10 text-center space-y-2">
          <Warehouse className="w-8 h-8 text-slate-400 mx-auto" />
          <h3 className="text-base font-semibold text-slate-900">No pickup locations found</h3>
          <p className="text-sm text-slate-500">
            Define pickup locations and whether SIC / Passes (like CCM Entry Pass or Jurong Island Pass) are needed.
          </p>
        </div>
      ) : (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-semibold text-slate-600">
                  {isAdmin && (
                    <th className="py-3 px-3 w-10">
                      <input
                        type="checkbox"
                        aria-label="Select all visible pickup locations"
                        checked={selection.allVisibleSelected(filtered.map((cp) => cp.id))}
                        onChange={() => selection.toggleAll(filtered.map((cp) => cp.id))}
                        className="rounded border-slate-300 accent-[#132a52]"
                      />
                    </th>
                  )}
                  <th className="py-3 px-4">Pickup Location Name</th>
                  <th className="py-3 px-4">Area / Zone</th>
                  <th className="py-3 px-4">Products</th>
                  <th className="py-3 px-4">SIC &amp; Entry Requirements</th>
                  <th className="py-3 px-4">Hazmat Policy</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 text-sm">
                {filtered.map((cp) => {
                  const needsJip =
                    cp.sicTrainingKey === 'JURONG_ISLAND_PASS' ||
                    locationRequiresJurongIslandPass(`${cp.zone} ${cp.name}`);
                  const needsCcm = collectionPointRequiresCcmEntry(cp, cp.name);
                  return (
                    <tr key={cp.id} className="hover:bg-slate-50/60 transition-colors align-top">
                      {isAdmin && (
                        <td className="py-3.5 px-3 w-10">
                          <input
                            type="checkbox"
                            aria-label={`Select ${cp.name}`}
                            checked={selection.isSelected(cp.id)}
                            onChange={() => selection.toggleOne(cp.id)}
                            className="rounded border-slate-300 accent-[#132a52]"
                          />
                        </td>
                      )}
                      <td className="py-3.5 px-4 min-w-[220px]">
                        <div className="font-medium text-slate-900">{cp.name}</div>
                        {cp.notes && (
                          <p className="text-xs text-slate-500 mt-1 line-clamp-1">{cp.notes}</p>
                        )}
                      </td>

                      <td className="py-3.5 px-4 whitespace-nowrap text-slate-700">{cp.zone}</td>

                      <td className="py-3.5 px-4">
                        {cp.products && cp.products.length > 0 ? (
                          <div className="flex flex-wrap gap-1">
                            {cp.products.map((prod) => (
                              <ProductBadge
                                key={prod}
                                product={prod}
                                products={products}
                                size="xs"
                              />
                            ))}
                          </div>
                        ) : (
                          <span className="text-xs text-slate-400">All products</span>
                        )}
                      </td>

                      <td className="py-3.5 px-4 whitespace-nowrap text-xs space-y-1">
                        <div>
                          {cp.sicNeeded ? (
                            <span className="inline-flex items-center gap-1.5 font-medium text-blue-700">
                              <ShieldCheck className="w-3.5 h-3.5" />
                              SIC / Pass Needed
                              {cp.sicTrainingKey
                                ? ` · ${getPickupComplianceLabel(
                                    cp.sicTrainingKey,
                                    effectiveSicCatalog
                                  )}`
                                : ''}
                            </span>
                          ) : (
                            <span className="text-slate-500">No SIC Needed</span>
                          )}
                        </div>
                        {needsCcm && (
                          <div className="text-[11px] font-medium text-indigo-700">
                            CCM Entry Pass Required
                          </div>
                        )}
                        {needsJip && (
                          <div className="text-[11px] font-medium text-amber-700">
                            Jurong Island Pass Required
                          </div>
                        )}
                      </td>

                      <td className="py-3.5 px-4 whitespace-nowrap text-xs text-slate-600">
                        {cp.requiresHazmat ? 'Hazmat Required' : 'Standard CARGO Allowed'}
                      </td>

                      <td className="py-3.5 px-4 whitespace-nowrap text-right">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => {
                              setEditing(cp);
                              setModalOpen(true);
                            }}
                            aria-label={`Edit ${cp.name}`}
                            className="p-1.5 text-slate-500 hover:text-slate-900 rounded-lg"
                          >
                            <Pencil className="w-4 h-4" />
                          </button>
                          {isAdmin && (
                            <button
                              type="button"
                              onClick={() => {
                                void confirmDelete({
                                  entryType: 'Pickup Location',
                                  itemName: cp.name,
                                }).then((confirmed) => {
                                  if (confirmed) void onDeleteCollectionPoint(cp.id);
                                });
                              }}
                              aria-label={`Delete ${cp.name}`}
                              className="p-1.5 text-slate-400 hover:text-red-700 rounded-lg"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          )}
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
        <CollectionPointFormModal
          collectionPoint={editing}
          sicCatalog={effectiveSicCatalog}
          deliveryAreas={deliveryAreas}
          products={products}
          onClose={() => setModalOpen(false)}
          onSave={onSaveCollectionPoint}
        />
      )}
    </div>
  );
}

function CollectionPointFormModal({
  collectionPoint,
  sicCatalog,
  deliveryAreas,
  products,
  onClose,
  onSave,
}: {
  collectionPoint: CollectionPoint | null;
  sicCatalog: readonly CustomerSicSpec[];
  deliveryAreas: readonly DeliveryArea[];
  products: readonly ProductConfig[];
  onClose: () => void;
  onSave: (input: Omit<CollectionPoint, 'id' | 'ownerId'> & { id?: string }) => Promise<void>;
}) {
  const areaGroups = useMemo(() => buildAreaOptionGroups(deliveryAreas, false), [deliveryAreas]);
  const presetValues = useMemo(
    () => getMergedAreaOptions(deliveryAreas, false).map((o) => o.value),
    [deliveryAreas]
  );
  const initialIsCustom = Boolean(collectionPoint?.zone && !presetValues.includes(collectionPoint.zone));
  const [name, setName] = useState(collectionPoint?.name ?? '');
  const [areaSelect, setAreaSelect] = useState(
    initialIsCustom ? '__custom__' : collectionPoint?.zone || 'Pasir Gudang'
  );
  const [customArea, setCustomArea] = useState(initialIsCustom ? collectionPoint?.zone ?? '' : '');
  const [sicNeeded, setSicNeeded] = useState(collectionPoint?.sicNeeded ?? true);
  const [sicTrainingKey, setSicTrainingKey] = useState(collectionPoint?.sicTrainingKey ?? '');
  const [requiresHazmat, setRequiresHazmat] = useState(collectionPoint?.requiresHazmat ?? true);
  const [selectedProducts, setSelectedProducts] = useState<string[]>(() =>
    normalizeSiteProducts(collectionPoint?.products)
  );
  const [notes, setNotes] = useState(collectionPoint?.notes ?? '');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const effectiveArea = areaSelect === '__custom__' ? customArea.trim() : areaSelect;
  const isJurongIslandArea =
    sicTrainingKey === 'JURONG_ISLAND_PASS' ||
    locationRequiresJurongIslandPass(`${effectiveArea} ${name}`);
  const isCcm =
    sicTrainingKey === 'CCM_ENTRY_PASS' ||
    collectionPointRequiresCcmEntry(undefined, `${name} ${effectiveArea}`);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!name.trim()) {
      setError('Pickup location name is required.');
      return;
    }
    if (!effectiveArea) {
      setError('Select or enter the pickup location Area.');
      return;
    }

    setSaving(true);
    try {
      await onSave({
        id: collectionPoint?.id,
        name: name.trim(),
        zone: effectiveArea,
        sicNeeded,
        sicTrainingKey: sicNeeded ? sicTrainingKey : '',
        requiresHazmat,
        products: normalizeSiteProducts(selectedProducts),
        notes: notes.trim(),
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save pickup location.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="cp-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50"
    >
      <div className="bg-white border border-slate-200 rounded-xl w-full max-w-2xl max-h-[90vh] flex flex-col">
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-3">
          <h2 id="cp-modal-title" className="text-lg font-semibold text-slate-900 truncate">
            {collectionPoint ? `Edit Pickup Location · ${collectionPoint.name}` : 'Add Pickup Location'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close pickup location dialog"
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

          <div>
            <label htmlFor="cp-name" className="block text-xs font-medium text-slate-700 mb-1.5">
              Pickup / Loading Location Name
              <RequiredMark />
            </label>
            <input
              id="cp-name"
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>

          <div>
            <label htmlFor="cp-area" className="block text-xs font-medium text-slate-700 mb-1.5">
              Area / Zone
              <RequiredMark />
            </label>
            <select
              id="cp-area"
              value={areaSelect}
              onChange={(e) => setAreaSelect(e.target.value)}
              className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
            >
              {areaGroups.map((group) => (
                <optgroup key={group.key} label={group.label}>
                  {group.options.map((a) => (
                    <option key={a.value} value={a.value}>
                      {a.label}
                    </option>
                  ))}
                </optgroup>
              ))}
              <option value="__custom__">Other Custom Area...</option>
            </select>
          </div>

          {areaSelect === '__custom__' && (
            <div>
              <label htmlFor="cp-custom-area" className="block text-xs font-medium text-slate-700 mb-1.5">
                Custom Area Name
                <RequiredMark />
              </label>
              <input
                id="cp-custom-area"
                type="text"
                value={customArea}
                onChange={(e) => setCustomArea(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>
          )}

          {isCcm && (
            <div className="px-3.5 py-2.5 bg-indigo-50 border border-indigo-200 rounded-lg text-xs text-indigo-900">
              <strong>CCM Rule:</strong> Drivers assigned to orders picking up here will be checked for a valid <strong>CCM Entry Pass</strong>.
            </div>
          )}

          {isJurongIslandArea && (
            <div className="px-3.5 py-2.5 bg-amber-50 border border-amber-200 rounded-lg text-xs text-amber-900">
              <strong>Jurong Island Rule:</strong> Requires valid <strong>Jurong Island Pass</strong>.
            </div>
          )}

          <div className="space-y-2.5 pt-1">
            <label className="flex items-center gap-2.5 text-sm text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={sicNeeded}
                onChange={(e) => setSicNeeded(e.target.checked)}
                className="w-4 h-4 rounded border-slate-300 text-blue-700"
              />
              <span>SIC / Pass Needed for Entry</span>
            </label>

            {sicNeeded && (
              <div className="pl-6">
                <label htmlFor="cp-sic-key" className="block text-xs font-medium text-slate-700 mb-1">
                  Specific SIC / Pass Requirement (Optional)
                </label>
                <select
                  id="cp-sic-key"
                  value={sicTrainingKey}
                  onChange={(e) => setSicTrainingKey(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                >
                  <option value="">Any Customer SIC / Pass</option>
                  <optgroup label="Entry Passes">
                    <option value="JURONG_ISLAND_PASS">Jurong Island Pass</option>
                    {DRIVER_PASS_CATALOG.map((pass) => (
                      <option key={pass.key} value={pass.key}>
                        {pass.label}
                      </option>
                    ))}
                  </optgroup>
                  <optgroup label="Customer SIC">
                    {sicCatalog.map((spec) => (
                      <option key={spec.key} value={spec.key}>
                        {spec.label}
                      </option>
                    ))}
                  </optgroup>
                </select>
              </div>
            )}

            <label className="flex items-center gap-2.5 text-sm text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={requiresHazmat}
                onChange={(e) => setRequiresHazmat(e.target.checked)}
                className="w-4 h-4 rounded border-slate-300 text-blue-700"
              />
              <span>Hazmat Equipment &amp; Certification Mandatory</span>
            </label>
          </div>

          <SiteProductsSelector
            idPrefix="cp"
            label="Products Collected Here"
            selectedProducts={selectedProducts}
            products={products}
            onChange={setSelectedProducts}
          />

          <div>
            <label htmlFor="cp-notes" className="block text-xs font-medium text-slate-700 mb-1.5">
              Access &amp; Loading Notes (Optional)
            </label>
            <textarea
              id="cp-notes"
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>

          <div className="pt-2 flex justify-end gap-3 border-t border-slate-200">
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
              {saving ? 'Saving...' : 'Save Pickup Location'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
