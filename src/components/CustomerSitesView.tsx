import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  MapPin,
  Pencil,
  Plus,
  Search,
  ShieldCheck,
  Trash2,
  X,
} from 'lucide-react';
import {
  CUSTOMER_SIC_CATALOG,
  MALAYSIA_STATE_OPTIONS,
  buildAreaOptionGroups,
  getCustomerSicSpec,
  getMergedAreaOptions,
  normalizeSiteProducts,
  type AreaCountry,
  type CustomerSicSpec,
  type CustomerSite,
  type DeliveryArea,
  type ProductConfig,
} from '../types/logistics';
import { siteRequiresJurongIslandPass } from '../utils/routeOptimizer';
import { extractFirestoreUserMessage } from '../lib/firebase';
import { useConfirmDelete } from './ConfirmDeleteModal';
import { BulkActionBar, useBulkSelection } from './BulkActionBar';
import { ProductBadge } from './ProductBadge';
import { RequiredMark } from './RequiredMark';
import { SiteProductsSelector } from './SiteProductsSelector';
import { SortControl, compareValues, type SortDirection, type SortOption } from './SortControl';

type SiteSortKey = 'name' | 'zone' | 'sicNeeded';

const SITE_SORT_OPTIONS: SortOption<SiteSortKey>[] = [
  { value: 'name', label: 'Site Name' },
  { value: 'zone', label: 'Area / Zone' },
  { value: 'sicNeeded', label: 'SIC Needed' },
];

interface CustomerSitesViewProps {
  sites: CustomerSite[];
  sicCatalog?: CustomerSicSpec[];
  deliveryAreas?: DeliveryArea[];
  products?: ProductConfig[];
  onSaveSite: (input: Omit<CustomerSite, 'id' | 'ownerId'> & { id?: string }) => Promise<void>;
  onDeleteSite: (id: string) => Promise<void>;
  onSaveArea?: (input: {
    id?: string;
    name: string;
    country: AreaCountry;
    state: string;
    notes?: string;
  }) => Promise<void>;
  onDeleteArea?: (id: string) => Promise<void>;
  isAdmin?: boolean;
}

export function CustomerSitesView({
  sites,
  sicCatalog,
  deliveryAreas = [],
  products = [],
  onSaveSite,
  onDeleteSite,
  onSaveArea,
  onDeleteArea,
}: CustomerSitesViewProps) {
  const effectiveSicCatalog = useMemo(
    () => (sicCatalog && sicCatalog.length > 0 ? sicCatalog : CUSTOMER_SIC_CATALOG),
    [sicCatalog]
  );
  const [search, setSearch] = useState('');
  const [sortBy, setSortBy] = useState<SiteSortKey>('name');
  const [sortDir, setSortDir] = useState<SortDirection>('asc');
  const [editing, setEditing] = useState<CustomerSite | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [areasModalOpen, setAreasModalOpen] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const confirmDelete = useConfirmDelete();
  const selection = useBulkSelection<string>();

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const mult = sortDir === 'asc' ? 1 : -1;
    return sites
      .filter(
        (site) =>
          !q ||
          site.name.toLowerCase().includes(q) ||
          site.zone.toLowerCase().includes(q) ||
          (site.notes ?? '').toLowerCase().includes(q) ||
          (site.products ?? []).some((p) => p.toLowerCase().includes(q))
      )
      .sort((a, b) => {
        const cmp = compareValues(a[sortBy], b[sortBy]);
        if (cmp !== 0) return cmp * mult;
        return compareValues(a.name, b.name);
      });
  }, [sites, search, sortBy, sortDir]);

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3 flex-1">
          <div className="relative flex-1 sm:max-w-xs">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              aria-label="Search delivery sites"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full pl-9 pr-3 py-2 text-sm bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#132a52]"
            />
          </div>
          <SortControl
            label="Sort delivery sites"
            options={SITE_SORT_OPTIONS}
            sortBy={sortBy}
            sortDir={sortDir}
            onChangeSortBy={setSortBy}
            onToggleDir={() => setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'))}
          />
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {onSaveArea && (
            <button
              type="button"
              onClick={() => setAreasModalOpen(true)}
              className="inline-flex items-center gap-2 px-3.5 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 whitespace-nowrap"
            >
              <MapPin className="w-4 h-4 text-slate-500" />
              Manage Areas
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              setEditing(null);
              setModalOpen(true);
            }}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 whitespace-nowrap shrink-0"
          >
            <Plus className="w-4 h-4" />
            Add Delivery Site
          </button>
        </div>
      </div>

      {deleteError && (
        <div
          role="alert"
          className="flex items-start gap-2.5 p-3 bg-red-50 border border-red-200 rounded-lg text-sm text-red-800"
        >
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <span className="flex-1">{deleteError}</span>
          <button
            type="button"
            onClick={() => setDeleteError(null)}
            aria-label="Dismiss error"
            className="text-red-500 hover:text-red-800"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      <BulkActionBar
        selectedCount={selection.selectedCount}
        itemLabel="site"
        onClear={selection.clear}
      >
        <button
          type="button"
          onClick={() => {
            const ids = selection.selectedList;
            if (ids.length === 0) return;
            void confirmDelete({
              entryType: 'Delivery Sites',
              itemName: `${ids.length} selected delivery site${ids.length === 1 ? '' : 's'}`,
            }).then(async (confirmed) => {
              if (!confirmed) return;
              setDeleteError(null);
              try {
                for (const id of ids) {
                  await onDeleteSite(id);
                }
                selection.clear();
              } catch (err) {
                setDeleteError(
                  extractFirestoreUserMessage(err, 'Could not delete selected delivery sites.')
                );
              }
            });
          }}
          className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-semibold text-white bg-red-700 rounded-md hover:bg-red-800"
        >
          <Trash2 className="w-3.5 h-3.5" />
          Delete Selected
        </button>
      </BulkActionBar>

      {filtered.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl p-10 text-center space-y-2">
          <h3 className="text-base font-semibold text-slate-900">No delivery sites found</h3>
          <p className="text-sm text-slate-500">
            Define delivery sites by site name, area, and SIC / entry pass rules.
          </p>
        </div>
      ) : (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-semibold text-slate-600">
                  <th className="py-3 px-3 w-10">
                    <input
                      type="checkbox"
                      aria-label="Select all visible delivery sites"
                      checked={selection.allVisibleSelected(filtered.map((s) => s.id))}
                      onChange={() => selection.toggleAll(filtered.map((s) => s.id))}
                      className="rounded border-slate-300 accent-[#132a52]"
                    />
                  </th>
                  <th className="py-3 px-4">Delivery Site</th>
                  <th className="py-3 px-4">Area</th>
                  <th className="py-3 px-4">Products</th>
                  <th className="py-3 px-4">Site Entry &amp; Passes</th>
                  <th className="py-3 px-4">CARGO Policy</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 text-sm">
                {filtered.map((site) => {
                  const needsJip = siteRequiresJurongIslandPass(site);
                  return (
                  <tr key={site.id} className="hover:bg-slate-50/60 transition-colors align-top">
                    <td className="py-3.5 px-3 w-10">
                      <input
                        type="checkbox"
                        aria-label={`Select ${site.name}`}
                        checked={selection.isSelected(site.id)}
                        onChange={() => selection.toggleOne(site.id)}
                        className="rounded border-slate-300 accent-[#132a52]"
                      />
                    </td>
                    <td className="py-3.5 px-4 min-w-[220px]">
                      <div className="font-medium text-slate-900">{site.name}</div>
                      {site.notes && (
                        <p className="text-xs text-slate-500 mt-1 line-clamp-1">{site.notes}</p>
                      )}
                    </td>

                    <td className="py-3.5 px-4 whitespace-nowrap text-slate-700">{site.zone}</td>

                    <td className="py-3.5 px-4">
                      {site.products && site.products.length > 0 ? (
                        <div className="flex flex-wrap gap-1">
                          {site.products.map((prod) => (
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
                        {site.sicNeeded ? (
                          <span className="inline-flex items-center gap-1.5 font-medium text-blue-700">
                            <ShieldCheck className="w-3.5 h-3.5" />
                            SIC Needed
                            {site.sicTrainingKey
                              ? ` · ${
                                  getCustomerSicSpec(site.sicTrainingKey, effectiveSicCatalog)
                                    ?.label ?? site.sicTrainingKey
                                }`
                              : ' · Any Customer SIC'}
                          </span>
                        ) : (
                          <span className="text-slate-500">No SIC Needed</span>
                        )}
                      </div>
                      {needsJip && (
                        <div className="text-[11px] font-medium text-amber-700">
                          Jurong Island Pass Required
                        </div>
                      )}
                    </td>

                    <td className="py-3.5 px-4 whitespace-nowrap text-xs text-slate-600">
                      {site.requiresHazmat ? 'Hazmat Required' : 'Standard CARGO Allowed'}
                    </td>

                    <td className="py-3.5 px-4 whitespace-nowrap text-right">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            setEditing(site);
                            setModalOpen(true);
                          }}
                          aria-label={`Edit ${site.name}`}
                          className="p-1.5 text-slate-500 hover:text-slate-900 rounded-lg"
                        >
                          <Pencil className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            void confirmDelete({
                              entryType: 'Delivery Site',
                              itemName: site.name,
                            }).then(async (confirmed) => {
                              if (!confirmed) return;
                              setDeleteError(null);
                              try {
                                await onDeleteSite(site.id);
                                if (selection.isSelected(site.id)) {
                                  selection.toggleOne(site.id);
                                }
                              } catch (err) {
                                setDeleteError(
                                  extractFirestoreUserMessage(err, 'Could not delete delivery site.')
                                );
                              }
                            });
                          }}
                          aria-label={`Delete ${site.name}`}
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
        <SiteFormModal
          site={editing}
          sicCatalog={effectiveSicCatalog}
          deliveryAreas={deliveryAreas}
          products={products}
          onSaveArea={onSaveArea}
          onClose={() => setModalOpen(false)}
          onSave={onSaveSite}
        />
      )}

      {areasModalOpen && onSaveArea && (
        <ManageAreasModal
          deliveryAreas={deliveryAreas}
          onSaveArea={onSaveArea}
          onDeleteArea={onDeleteArea}
          onClose={() => setAreasModalOpen(false)}
        />
      )}
    </div>
  );
}

function SiteFormModal({
  site,
  sicCatalog,
  deliveryAreas,
  products,
  onSaveArea,
  onClose,
  onSave,
}: {
  site: CustomerSite | null;
  sicCatalog: readonly CustomerSicSpec[];
  deliveryAreas: readonly DeliveryArea[];
  products: readonly ProductConfig[];
  onSaveArea?: (input: {
    id?: string;
    name: string;
    country: AreaCountry;
    state: string;
    notes?: string;
  }) => Promise<void>;
  onClose: () => void;
  onSave: (input: Omit<CustomerSite, 'id' | 'ownerId'> & { id?: string }) => Promise<void>;
}) {
  const areaGroups = useMemo(() => buildAreaOptionGroups(deliveryAreas, false), [deliveryAreas]);
  const presetValues = useMemo(
    () => getMergedAreaOptions(deliveryAreas, false).map((o) => o.value),
    [deliveryAreas]
  );
  const initialIsCustom = Boolean(site?.zone && !presetValues.includes(site.zone));
  const [name, setName] = useState(site?.name ?? '');
  const [areaSelect, setAreaSelect] = useState(
    initialIsCustom ? '__custom__' : site?.zone || 'Pasir Gudang'
  );
  const [customArea, setCustomArea] = useState(initialIsCustom ? site?.zone ?? '' : '');
  const [customCountry, setCustomCountry] = useState<AreaCountry>('Malaysia');
  const [customState, setCustomState] = useState<string>('Johor');
  const [sicNeeded, setSicNeeded] = useState(site?.sicNeeded ?? true);
  const [sicTrainingKey, setSicTrainingKey] = useState(site?.sicTrainingKey ?? '');
  const [requiresHazmat, setRequiresHazmat] = useState(site?.requiresHazmat ?? false);
  const [selectedProducts, setSelectedProducts] = useState<string[]>(() =>
    normalizeSiteProducts(site?.products)
  );
  const [notes, setNotes] = useState(site?.notes ?? '');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const effectiveArea = areaSelect === '__custom__' ? customArea.trim() : areaSelect;
  const isJurongIslandArea = effectiveArea.toLowerCase().includes('jurong island');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!name.trim()) {
      setError('Delivery site name is required.');
      return;
    }
    if (!effectiveArea) {
      setError('Select or enter the delivery site Area.');
      return;
    }

    setSaving(true);
    try {
      if (areaSelect === '__custom__' && onSaveArea) {
        await onSaveArea({
          name: effectiveArea,
          country: customCountry,
          state: customCountry === 'Singapore' ? 'Singapore' : customState,
        });
      }
      await onSave({
        id: site?.id,
        name: name.trim(),
        customerName: '',
        zone: effectiveArea,
        sicNeeded,
        sicTrainingKey: sicNeeded ? sicTrainingKey : '',
        requiresHazmat,
        products: normalizeSiteProducts(selectedProducts),
        notes: notes.trim(),
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save delivery site.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="site-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50"
    >
      <div className="bg-white border border-slate-200 rounded-xl w-full max-w-2xl max-h-[90vh] flex flex-col">
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
          <h2 id="site-modal-title" className="text-lg font-semibold text-slate-900">
            {site ? `Edit Delivery Site · ${site.name}` : 'Add Delivery Site'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close delivery site dialog"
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

          <div>
            <label htmlFor="site-name" className="block text-xs font-medium text-slate-700 mb-1.5">
              Site / Gate Name
              <RequiredMark />
            </label>
            <input
              id="site-name"
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>

          <div>
            <label htmlFor="site-area" className="block text-xs font-medium text-slate-700 mb-1.5">
              Area
              <RequiredMark />
            </label>
            <select
              id="site-area"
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
              <option value="__custom__">+ Add New Area...</option>
            </select>
          </div>

          {areaSelect === '__custom__' && (
            <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-lg space-y-3">
              <div>
                <label htmlFor="site-custom-area" className="block text-xs font-medium text-slate-700 mb-1.5">
                  New Area Name
                  <RequiredMark />
                </label>
                <input
                  id="site-custom-area"
                  type="text"
                  value={customArea}
                  onChange={(e) => setCustomArea(e.target.value)}
                  className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label htmlFor="site-custom-country" className="block text-xs font-medium text-slate-700 mb-1">
                    Country
                  </label>
                  <select
                    id="site-custom-country"
                    value={customCountry}
                    onChange={(e) => setCustomCountry(e.target.value as AreaCountry)}
                    className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                  >
                    <option value="Malaysia">Malaysia</option>
                    <option value="Singapore">Singapore</option>
                  </select>
                </div>
                {customCountry === 'Malaysia' && (
                  <div>
                    <label htmlFor="site-custom-state" className="block text-xs font-medium text-slate-700 mb-1">
                      State
                    </label>
                    <select
                      id="site-custom-state"
                      value={customState}
                      onChange={(e) => setCustomState(e.target.value)}
                      className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                    >
                      {MALAYSIA_STATE_OPTIONS.map((st) => (
                        <option key={st} value={st}>
                          {st}
                        </option>
                      ))}
                    </select>
                  </div>
                )}
              </div>
              <p className="text-[11px] text-slate-500">
                This new area will be saved automatically and available in all destination dropdowns.
              </p>
            </div>
          )}

          {isJurongIslandArea && (
            <div className="px-3.5 py-2.5 bg-amber-50 border border-amber-200 rounded-lg text-xs text-amber-900">
              <strong>Jurong Island Entry Rule:</strong> Only drivers holding a valid, unexpired{' '}
              <strong>Jurong Island Pass</strong> will be matched to this site.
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
              <span>SIC (Security Induction Course) Needed for Site Entry</span>
            </label>

            {sicNeeded && (
              <div className="pl-6">
                <label htmlFor="site-sic-key" className="block text-xs font-medium text-slate-700 mb-1">
                  Customer-Specific SIC Requirement (Optional)
                </label>
                <select
                  id="site-sic-key"
                  value={sicTrainingKey}
                  onChange={(e) => setSicTrainingKey(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                >
                  <option value="">Any Customer SIC</option>
                  {sicCatalog.map((spec) => (
                    <option key={spec.key} value={spec.key}>
                      {spec.label} ({spec.dateType === 'exp' ? 'Exp Date' : 'Attd Date'})
                    </option>
                  ))}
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
            idPrefix="site"
            label="Products Delivered Here"
            selectedProducts={selectedProducts}
            products={products}
            onChange={setSelectedProducts}
          />

          <div>
            <label htmlFor="site-notes" className="block text-xs font-medium text-slate-700 mb-1.5">
              Site Access Notes (Optional)
            </label>
            <textarea
              id="site-notes"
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
              {saving ? 'Saving...' : 'Save Delivery Site'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

function ManageAreasModal({
  deliveryAreas,
  onSaveArea,
  onDeleteArea,
  onClose,
}: {
  deliveryAreas: readonly DeliveryArea[];
  onSaveArea: (input: {
    id?: string;
    name: string;
    country: AreaCountry;
    state: string;
    notes?: string;
  }) => Promise<void>;
  onDeleteArea?: (id: string) => Promise<void>;
  onClose: () => void;
}) {
  const [editingId, setEditingId] = useState<string | undefined>(undefined);
  const [name, setName] = useState('');
  const [country, setCountry] = useState<AreaCountry>('Malaysia');
  const [state, setState] = useState<string>('Johor');
  const [notes, setNotes] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const confirmDelete = useConfirmDelete();

  const areaGroups = useMemo(() => buildAreaOptionGroups(deliveryAreas, false), [deliveryAreas]);
  const areaSelection = useBulkSelection<string>();

  const resetForm = () => {
    setEditingId(undefined);
    setName('');
    setCountry('Malaysia');
    setState('Johor');
    setNotes('');
    setError(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!name.trim()) {
      setError('Area name is required.');
      return;
    }
    setSaving(true);
    try {
      await onSaveArea({
        id: editingId,
        name: name.trim(),
        country,
        state: country === 'Singapore' ? 'Singapore' : state,
        notes: notes.trim(),
      });
      resetForm();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save area.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="manage-areas-title"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50"
    >
      <div className="bg-white border border-slate-200 rounded-xl w-full max-w-3xl max-h-[90vh] flex flex-col">
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
          <div>
            <h2 id="manage-areas-title" className="text-lg font-semibold text-slate-900">
              Manage Delivery &amp; Pickup Areas
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Malaysia states appear first in destination dropdowns, followed by Singapore.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close manage areas dialog"
            className="p-2 text-slate-400 hover:text-slate-700 rounded-lg"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-6 space-y-5 overflow-y-auto">
          <form
            onSubmit={(e) => void handleSubmit(e)}
            className="p-4 bg-slate-50 border border-slate-200 rounded-xl space-y-3"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-semibold text-slate-900 uppercase tracking-wide">
                {editingId ? 'Edit Custom Area' : 'Add New Area'}
              </h3>
              {editingId && (
                <button
                  type="button"
                  onClick={resetForm}
                  className="text-xs font-medium text-slate-600 hover:text-slate-900"
                >
                  Cancel edit
                </button>
              )}
            </div>

            {error && (
              <div className="flex items-start gap-2 p-2.5 bg-red-50 border border-red-200 rounded-lg text-xs text-red-800">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{error}</span>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label htmlFor="area-name-input" className="block text-xs font-medium text-slate-700 mb-1">
                  Area Name
                  <RequiredMark />
                </label>
                <input
                  id="area-name-input"
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>

              <div>
                <label htmlFor="area-country-input" className="block text-xs font-medium text-slate-700 mb-1">
                  Country
                </label>
                <select
                  id="area-country-input"
                  value={country}
                  onChange={(e) => setCountry(e.target.value as AreaCountry)}
                  className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                >
                  <option value="Malaysia">Malaysia</option>
                  <option value="Singapore">Singapore</option>
                </select>
              </div>

              {country === 'Malaysia' ? (
                <div>
                  <label htmlFor="area-state-input" className="block text-xs font-medium text-slate-700 mb-1">
                    State
                  </label>
                  <select
                    id="area-state-input"
                    value={state}
                    onChange={(e) => setState(e.target.value)}
                    className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                  >
                    {MALAYSIA_STATE_OPTIONS.map((st) => (
                      <option key={st} value={st}>
                        {st}
                      </option>
                    ))}
                  </select>
                </div>
              ) : (
                <div className="flex items-end pb-2 text-xs text-slate-500">
                  Grouped under Singapore
                </div>
              )}
            </div>

            <div className="flex flex-col sm:flex-row sm:items-end gap-3">
              <div className="flex-1">
                <label htmlFor="area-notes-input" className="block text-xs font-medium text-slate-700 mb-1">
                  Notes (Optional)
                </label>
                <input
                  id="area-notes-input"
                  type="text"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>
              <button
                type="submit"
                disabled={saving}
                className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-sm font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 disabled:opacity-50 whitespace-nowrap"
              >
                <Plus className="w-4 h-4" />
                {saving ? 'Saving...' : editingId ? 'Update Area' : 'Add Area'}
              </button>
            </div>
          </form>

          {onDeleteArea && (
            <BulkActionBar
              selectedCount={areaSelection.selectedCount}
              itemLabel="area"
              onClear={areaSelection.clear}
            >
              <button
                type="button"
                onClick={() => {
                  const ids = areaSelection.selectedList;
                  if (ids.length === 0) return;
                  void confirmDelete({
                    entryType: 'Areas',
                    itemName: `${ids.length} selected area${ids.length === 1 ? '' : 's'}`,
                  }).then(async (confirmed) => {
                    if (!confirmed) return;
                    setError(null);
                    try {
                      for (const id of ids) {
                        await onDeleteArea(id);
                      }
                      if (editingId && ids.includes(editingId)) {
                        resetForm();
                      }
                      areaSelection.clear();
                    } catch (err) {
                      setError(err instanceof Error ? err.message : 'Could not delete selected areas.');
                    }
                  });
                }}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-semibold text-white bg-red-700 rounded-md hover:bg-red-800"
              >
                <Trash2 className="w-3.5 h-3.5" />
                Delete Selected
              </button>
            </BulkActionBar>
          )}

          <div className="space-y-3">
            {areaGroups.length === 0 ? (
              <div className="p-6 text-center text-xs text-slate-500 border border-slate-200 rounded-xl bg-slate-50/50">
                No areas yet. Use the form above to add a delivery or pickup area.
              </div>
            ) : (
              areaGroups.map((group) => (
                <div key={group.key} className="border border-slate-200 rounded-xl overflow-hidden">
                  <div className="px-4 py-2 bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-700 flex items-center justify-between">
                    <span>{group.label}</span>
                    <span className="text-[11px] font-normal text-slate-500 tabular-nums">
                      {group.options.length}
                    </span>
                  </div>
                  <div className="divide-y divide-slate-100">
                    {group.options.map((opt) => (
                      <div
                        key={opt.customId || opt.value}
                        className="px-4 py-2.5 flex items-center justify-between gap-3 text-sm"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          {onDeleteArea && opt.customId && (
                            <input
                              type="checkbox"
                              aria-label={`Select area ${opt.value}`}
                              checked={areaSelection.isSelected(opt.customId)}
                              onChange={() => areaSelection.toggleOne(opt.customId!)}
                              className="rounded border-slate-300 accent-[#132a52] shrink-0"
                            />
                          )}
                          <div className="min-w-0">
                            <span className="font-medium text-slate-900">{opt.value}</span>
                            {opt.notes && (
                              <p className="text-xs text-slate-500 truncate">{opt.notes}</p>
                            )}
                          </div>
                        </div>
                        {opt.customId && (
                          <div className="inline-flex items-center gap-1 shrink-0">
                            <button
                              type="button"
                              onClick={() => {
                                setEditingId(opt.customId);
                                setName(opt.value);
                                setCountry(opt.country);
                                setState(opt.country === 'Singapore' ? 'Johor' : opt.state);
                                setNotes(opt.notes ?? '');
                                setError(null);
                              }}
                              aria-label={`Edit area ${opt.value}`}
                              className="p-1.5 text-slate-500 hover:text-slate-900 rounded-lg"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                            </button>
                            {onDeleteArea && (
                              <button
                                type="button"
                                onClick={() => {
                                  const targetId = opt.customId!;
                                  void confirmDelete({
                                    entryType: 'Area',
                                    itemName: opt.value,
                                  }).then(async (confirmed) => {
                                    if (!confirmed) return;
                                    setError(null);
                                    try {
                                      await onDeleteArea(targetId);
                                      if (editingId === targetId) {
                                        resetForm();
                                      }
                                      if (areaSelection.isSelected(targetId)) {
                                        areaSelection.toggleOne(targetId);
                                      }
                                    } catch (err) {
                                      setError(err instanceof Error ? err.message : 'Could not delete area.');
                                    }
                                  });
                                }}
                                aria-label={`Delete area ${opt.value}`}
                                className="p-1.5 text-slate-400 hover:text-red-700 rounded-lg"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              ))
            )}
          </div>
        </div>

        <div className="px-6 py-3.5 border-t border-slate-200 flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
}
