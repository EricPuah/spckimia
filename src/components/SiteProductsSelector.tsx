import React, { useMemo } from 'react';
import { Check } from 'lucide-react';
import {
  CARGO_TYPE_OPTIONS,
  getProductColorStyle,
  normalizeProductName,
  sortProducts,
  type ProductConfig,
} from '../types/logistics';

interface SiteProductsSelectorProps {
  idPrefix: string;
  label: string;
  selectedProducts: string[];
  products?: readonly ProductConfig[];
  onChange: (next: string[]) => void;
}

export function SiteProductsSelector({
  idPrefix,
  label,
  selectedProducts,
  products = [],
  onChange,
}: SiteProductsSelectorProps) {
  const options = useMemo(() => {
    const codes = [
      ...(products.length > 0 ? products.map((p) => p.code || p.id) : CARGO_TYPE_OPTIONS),
      ...selectedProducts,
    ];
    return sortProducts(codes, products);
  }, [products, selectedProducts]);

  const selectedSet = useMemo(
    () => new Set(selectedProducts.map((p) => normalizeProductName(p).toUpperCase())),
    [selectedProducts]
  );

  const toggleProduct = (code: string) => {
    const upper = normalizeProductName(code).toUpperCase();
    if (selectedSet.has(upper)) {
      onChange(
        selectedProducts.filter((p) => normalizeProductName(p).toUpperCase() !== upper)
      );
    } else {
      const next = [...selectedProducts, normalizeProductName(code)];
      onChange(sortProducts(next, products));
    }
  };

  return (
    <div className="space-y-1.5 pt-1">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="block text-xs font-medium text-slate-700">{label}</span>
        {selectedProducts.length > 0 && (
          <button
            type="button"
            onClick={() => onChange([])}
            className="text-[11px] font-medium text-slate-500 hover:text-slate-900 hover:underline"
          >
            Allow all products
          </button>
        )}
      </div>

      <div
        role="group"
        aria-label={label}
        className="flex flex-wrap gap-2"
      >
        {options.map((code) => {
          const upper = normalizeProductName(code).toUpperCase();
          const isSelected = selectedSet.has(upper);
          const style = getProductColorStyle(code, products);
          return (
            <button
              key={code}
              id={`${idPrefix}-prod-${upper}`}
              type="button"
              aria-pressed={isSelected}
              onClick={() => toggleProduct(code)}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold rounded-lg border transition-colors ${
                isSelected
                  ? `${style.badge} border-[#132a52] ring-1 ring-[#132a52]/30`
                  : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50 hover:border-slate-300'
              }`}
            >
              {isSelected && <Check className="w-3 h-3 shrink-0" />}
              <span>{code}</span>
            </button>
          );
        })}
      </div>

      <p className="text-[11px] text-slate-500">
        {selectedProducts.length === 0
          ? 'All products allowed. Select specific products to auto-filter order dropdowns.'
          : `Filtered to ${selectedProducts.length} product${selectedProducts.length === 1 ? '' : 's'} when creating orders.`}
      </p>
    </div>
  );
}
