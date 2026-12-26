import React, { useEffect, useMemo, useState } from 'react';
import { AlertCircle, FlaskConical, Pencil, Plus, Trash2, X } from 'lucide-react';
import {
  DEFAULT_PRODUCT_COLOR_THEMES,
  FIELD_LIMITS,
  PRODUCT_COLOR_THEMES,
  isCargoProduct,
  normalizeProductName,
  sortProducts,
  type ProductColorTheme,
  type ProductConfig,
  type Tank,
} from '../types/logistics';
import { BulkActionBar, useBulkSelection } from './BulkActionBar';
import { useConfirmDelete } from './ConfirmDeleteModal';
import { ProductBadge } from './ProductBadge';
import { RequiredMark } from './RequiredMark';
import { SortControl, compareValues, type SortDirection, type SortOption } from './SortControl';

type ProductSortKey = 'default' | 'code' | 'name' | 'specificGravity' | 'unitCount';

const PRODUCT_SORT_OPTIONS: SortOption<ProductSortKey>[] = [
  { value: 'default', label: 'Standard Order' },
  { value: 'code', label: 'Code' },
  { value: 'name', label: 'Name' },
  { value: 'specificGravity', label: 'Specific Gravity' },
  { value: 'unitCount', label: 'Dedicated Units' },
];

interface ProductsViewProps {
  products: ProductConfig[];
  tanks: Tank[];
  onSaveProduct: (
    input: Omit<ProductConfig, 'ownerId' | 'workspaceId' | 'id'> & { id?: string }
  ) => Promise<void>;
  onDeleteProduct: (id: string) => Promise<void>;
  isAdmin?: boolean;
}

export function ProductsView({
  products,
  tanks,
  onSaveProduct,
  onDeleteProduct,
  isAdmin = true,
}: ProductsViewProps) {
  const [editing, setEditing] = useState<ProductConfig | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [sortBy, setSortBy] = useState<ProductSortKey>('default');
  const [sortDir, setSortDir] = useState<SortDirection>('asc');
  const confirmDelete = useConfirmDelete();
  const bulk = useBulkSelection<string>();
  const { pruneMissing } = bulk;

  useEffect(() => {
    pruneMissing(new Set(products.map((p) => p.id)));
  }, [products, pruneMissing]);

  const tankCountByProduct = useMemo(() => {
    const counts = new Map<string, number>();
    for (const tank of tanks) {
      const code = normalizeProductName(tank.product).toUpperCase();
      counts.set(code, (counts.get(code) ?? 0) + 1);
    }
    return counts;
  }, [tanks]);

  const orderedProducts = useMemo(() => {
    const byCode = new Map(
      products.map((p) => [normalizeProductName(p.code || p.id).toUpperCase(), p])
    );
    const codes = sortProducts(
      products.map((p) => p.code || p.id),
      products
    );
    const base = codes
      .map((code) => byCode.get(code.toUpperCase()))
      .filter((p): p is ProductConfig => Boolean(p));
    if (sortBy === 'default') {
      return sortDir === 'asc' ? base : [...base].reverse();
    }
    const mult = sortDir === 'asc' ? 1 : -1;
    return [...base].sort((a, b) => {
      let cmp = 0;
      if (sortBy === 'unitCount') {
        cmp = compareValues(
          tankCountByProduct.get(a.code.toUpperCase()) ?? 0,
          tankCountByProduct.get(b.code.toUpperCase()) ?? 0
        );
      } else {
        cmp = compareValues(a[sortBy], b[sortBy]);
      }
      if (cmp !== 0) return cmp * mult;
      return compareValues(a.code, b.code);
    });
  }, [products, sortBy, sortDir, tankCountByProduct]);

  const deletableVisibleIds = useMemo(
    () => orderedProducts.map((p) => p.id),
    [orderedProducts]
  );

  const handleBulkDelete = () => {
    const targets = orderedProducts.filter((p) => bulk.selectedIds.has(p.id));
    if (targets.length === 0) return;
    void confirmDelete({
      entryType: targets.length === 1 ? 'Product' : 'Products',
      itemName:
        targets.length === 1
          ? `${targets[0].code} (${targets[0].name})`
          : `${targets.length} selected products`,
      description: 'Deleting products removes them from future product dropdowns.',
    }).then(async (confirmed) => {
      if (!confirmed) return;
      for (const item of targets) {
        await onDeleteProduct(item.id);
      }
      bulk.clear();
    });
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-xs text-slate-600">
          Add custom chemical or cargo products anytime. Note: <strong>CSL</strong> and{' '}
          <strong>KOH</strong> remain separate products but share interchangeable ISO tanks when planning.
        </p>

        <div className="flex flex-wrap items-center gap-3">
          <SortControl
            label="Sort products"
            options={PRODUCT_SORT_OPTIONS}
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
            Add Product
          </button>
        </div>
      </div>

      <BulkActionBar
        selectedCount={bulk.selectedCount}
        itemLabel="product"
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

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
          <div className="flex items-center gap-2 font-semibold text-slate-900">
            <FlaskConical className="w-4 h-4 text-blue-700" />
            <span>PRODUCTS &amp; SPECIFIC GRAVITY</span>
          </div>
          <span>
            Liquid tank fill checks convert order Tons into Liters using each product&apos;s Specific Gravity.
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/60 text-xs font-semibold text-slate-600">
                <th className="py-3 pl-4 pr-2 w-10">
                  <input
                    type="checkbox"
                    aria-label="Select all visible products"
                    disabled={deletableVisibleIds.length === 0}
                    checked={bulk.allVisibleSelected(deletableVisibleIds)}
                    ref={(el) => {
                      if (el) el.indeterminate = bulk.someVisibleSelected(deletableVisibleIds);
                    }}
                    onChange={() => bulk.toggleAll(deletableVisibleIds)}
                    className="w-4 h-4 rounded border-slate-300 text-[#132a52] focus:ring-[#132a52] disabled:opacity-40"
                  />
                </th>
                <th className="py-3 px-4">Product</th>
                <th className="py-3 px-4">Chemical Name &amp; Formula</th>
                <th className="py-3 px-4">Specific Gravity</th>
                <th className="py-3 px-4">Dedicated Units</th>
                <th className="py-3 px-4">Hazard &amp; Handling Notes</th>
                <th className="py-3 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 text-sm">
              {orderedProducts.map((prod) => {
                const displayCode = normalizeProductName(prod.code);
                const isCargo = isCargoProduct(displayCode);
                const unitCount = tankCountByProduct.get(displayCode.toUpperCase()) ?? 0;
                return (
                  <tr
                    key={prod.id}
                    className={`transition-colors align-top ${
                      bulk.isSelected(prod.id) ? 'bg-blue-50/60' : 'hover:bg-slate-50/60'
                    }`}
                  >
                    <td className="py-3.5 pl-4 pr-2 w-10">
                      <input
                        type="checkbox"
                        aria-label={`Select product ${prod.code}`}
                        checked={bulk.isSelected(prod.id)}
                        onChange={() => bulk.toggleOne(prod.id)}
                        className="w-4 h-4 rounded border-slate-300 text-[#132a52] focus:ring-[#132a52]"
                      />
                    </td>
                    <td className="py-3.5 px-4 whitespace-nowrap">
                      <ProductBadge product={displayCode} products={products} size="sm" />
                    </td>
                    <td className="py-3.5 px-4 min-w-[200px]">
                      <div className="font-medium text-slate-900">{prod.name}</div>
                      <div className="text-xs font-mono text-slate-500 mt-0.5">
                        {prod.formula || '—'}
                      </div>
                    </td>
                    <td className="py-3.5 px-4 whitespace-nowrap">
                      <span className="font-mono font-semibold text-slate-900 tabular-nums">
                        {isCargo ? 'N/A (CARGO)' : `SG ${prod.specificGravity.toFixed(2)}`}
                      </span>
                    </td>
                    <td className="py-3.5 px-4 whitespace-nowrap text-xs font-mono text-slate-700 tabular-nums">
                      {unitCount} {unitCount === 1 ? 'unit' : 'units'}
                    </td>
                    <td className="py-3.5 px-4 max-w-[360px] text-xs text-slate-600 space-y-0.5">
                      <div className="font-medium text-slate-800">{prod.hazardClass || '—'}</div>
                      <p className="leading-snug">{prod.handlingNotes || '—'}</p>
                    </td>
                    <td className="py-3.5 px-4 whitespace-nowrap text-right">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            setEditing(prod);
                            setModalOpen(true);
                          }}
                          aria-label={`Edit ${prod.code} details`}
                          className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                          Edit
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            void confirmDelete({
                              entryType: 'Product',
                              itemName: `${prod.code} (${prod.name})`,
                              description:
                                'Deleting this product removes it from future product dropdowns. You can re-add it anytime.',
                            }).then((confirmed) => {
                              if (confirmed) void onDeleteProduct(prod.id);
                            });
                          }}
                          aria-label={`Delete ${prod.code}`}
                          title="Delete product"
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

      {modalOpen && (
        <ProductFormModal
          product={editing}
          onClose={() => setModalOpen(false)}
          onSave={onSaveProduct}
          onDelete={onDeleteProduct}
        />
      )}
    </div>
  );
}

function ProductFormModal({
  product,
  onClose,
  onSave,
  onDelete,
}: {
  product: ProductConfig | null;
  onClose: () => void;
  onSave: (
    input: Omit<ProductConfig, 'ownerId' | 'workspaceId' | 'id'> & { id?: string }
  ) => Promise<void>;
  onDelete?: (id: string) => Promise<void>;
}) {
  const confirmDelete = useConfirmDelete();
  const isEditing = Boolean(product);
  const [code, setCode] = useState(product ? normalizeProductName(product.code) : '');
  const [name, setName] = useState(product?.name ?? '');
  const [formula, setFormula] = useState(product?.formula ?? '');
  const [specificGravity, setSpecificGravity] = useState(
    product ? String(product.specificGravity) : '1.00'
  );
  const [colorTheme, setColorTheme] = useState<ProductColorTheme>(
    product?.colorTheme ??
      (product
        ? DEFAULT_PRODUCT_COLOR_THEMES[normalizeProductName(product.code)] ?? 'teal'
        : 'teal')
  );
  const [hazardClass, setHazardClass] = useState(product?.hazardClass ?? '');
  const [handlingNotes, setHandlingNotes] = useState(product?.handlingNotes ?? '');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const isCargo = isCargoProduct(product?.code ?? code.trim());
  const parsedSg = Number(specificGravity);
  const previewTheme = PRODUCT_COLOR_THEMES[colorTheme] ?? PRODUCT_COLOR_THEMES.teal;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const trimmedCode = code.trim();
    if (!trimmedCode) {
      setError('Product code is required.');
      return;
    }
    if (!name.trim()) {
      setError('Product full name is required.');
      return;
    }
    if (!isCargo && (!Number.isFinite(parsedSg) || parsedSg < 0.5 || parsedSg > 5)) {
      setError('Specific Gravity (SG) must be between 0.50 and 5.00.');
      return;
    }

    setSaving(true);
    try {
      await onSave({
        id: product?.id,
        code: normalizeProductName(product?.code ?? trimmedCode),
        name: name.trim(),
        formula: formula.trim(),
        specificGravity: isCargo ? 1.0 : Math.round(parsedSg * 1000) / 1000,
        hazardClass: hazardClass.trim(),
        handlingNotes: handlingNotes.trim(),
        colorTheme,
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save product.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="product-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50"
    >
      <div className="bg-white border border-slate-200 rounded-xl w-full max-w-2xl max-h-[90vh] flex flex-col">
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <h2 id="product-modal-title" className="text-lg font-semibold text-slate-900 truncate">
              {isEditing ? 'Edit Product' : 'Add New Product'}
            </h2>
            {isEditing && product && <ProductBadge product={product.code} size="sm" />}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close product dialog"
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
              <label htmlFor="prod-code" className="block text-xs font-medium text-slate-700 mb-1.5">
                Product Code
                <RequiredMark />
              </label>
              <input
                id="prod-code"
                type="text"
                maxLength={FIELD_LIMITS.productCodeMax}
                disabled={isEditing}
                value={code}
                onChange={(e) => setCode(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600 disabled:bg-slate-100 disabled:text-slate-500"
              />
            </div>

            <div>
              <label htmlFor="prod-color" className="block text-xs font-medium text-slate-700 mb-1.5">
                Badge Color
                <RequiredMark />
              </label>
              <div className="flex items-center gap-2">
                <select
                  id="prod-color"
                  value={colorTheme}
                  onChange={(e) => setColorTheme(e.target.value as ProductColorTheme)}
                  className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                >
                  {(Object.entries(PRODUCT_COLOR_THEMES) as Array<
                    [ProductColorTheme, { label: string; badge: string; dot: string }]
                  >).map(([key, cfg]) => (
                    <option key={key} value={key}>
                      {cfg.label}
                    </option>
                  ))}
                </select>
                <span
                  className={`inline-flex items-center gap-1.5 px-2 py-1 text-xs font-semibold rounded-md border whitespace-nowrap shrink-0 ${previewTheme.badge}`}
                >
                  <span className={`w-2 h-2 rounded-full ${previewTheme.dot}`} />
                  <span>{(code.trim() || 'CODE').toUpperCase()}</span>
                </span>
              </div>
            </div>
          </div>

          <div>
            <label htmlFor="prod-name" className="block text-xs font-medium text-slate-700 mb-1.5">
              Product Full Name
              <RequiredMark />
            </label>
            <input
              id="prod-name"
              type="text"
              maxLength={FIELD_LIMITS.nameMax}
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="prod-formula" className="block text-xs font-medium text-slate-700 mb-1.5">
                Formula / Grade (Optional)
              </label>
              <input
                id="prod-formula"
                type="text"
                maxLength={FIELD_LIMITS.formulaMax}
                value={formula}
                onChange={(e) => setFormula(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>

            <div>
              <label htmlFor="prod-sg" className="block text-xs font-medium text-slate-700 mb-1.5">
                Specific Gravity (SG)
                {!isCargo && <RequiredMark />}
              </label>
              <input
                id="prod-sg"
                type="number"
                step="0.01"
                min="0.5"
                max="5"
                disabled={isCargo}
                value={isCargo ? '1.00' : specificGravity}
                onChange={(e) => setSpecificGravity(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600 disabled:bg-slate-100 disabled:text-slate-500"
              />
            </div>
          </div>

          <div>
            <label htmlFor="prod-hazard" className="block text-xs font-medium text-slate-700 mb-1.5">
              Hazard Class (Optional)
            </label>
            <input
              id="prod-hazard"
              type="text"
              maxLength={FIELD_LIMITS.hazardClassMax}
              value={hazardClass}
              onChange={(e) => setHazardClass(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>

          <div>
            <label htmlFor="prod-notes" className="block text-xs font-medium text-slate-700 mb-1.5">
              Handling &amp; Tank Requirements (Optional)
            </label>
            <textarea
              id="prod-notes"
              rows={3}
              maxLength={FIELD_LIMITS.notesMax}
              value={handlingNotes}
              onChange={(e) => setHandlingNotes(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>

          <div className="pt-2 flex flex-wrap items-center justify-between gap-3 border-t border-slate-200">
            <div>
              {isEditing && product && onDelete && (
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => {
                    void (async () => {
                      const confirmed = await confirmDelete({
                        entryType: 'Product',
                        itemName: `${product.code} (${product.name})`,
                        description:
                          'Deleting this product removes it from future product dropdowns. You can re-add it anytime.',
                      });
                      if (!confirmed) return;
                      setSaving(true);
                      try {
                        await onDelete(product.id);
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
                {saving ? 'Saving...' : 'Save Product'}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
