import React from 'react';
import {
  getProductColorStyle,
  normalizeProductName,
  type ProductConfig,
} from '../types/logistics';

interface ProductBadgeProps {
  product: string;
  products?: readonly ProductConfig[];
  size?: 'xs' | 'sm';
  className?: string;
}

export function ProductBadge({
  product,
  products,
  size = 'sm',
  className = '',
}: ProductBadgeProps) {
  const normalized = normalizeProductName(product);
  const style = getProductColorStyle(normalized, products);
  const sizeClass =
    size === 'xs'
      ? 'px-1.5 py-0.5 text-[11px] gap-1'
      : 'px-2 py-0.5 text-xs gap-1.5';
  const dotSizeClass = size === 'xs' ? 'w-1.5 h-1.5' : 'w-2 h-2';

  return (
    <span
      className={`inline-flex items-center rounded-md border font-semibold whitespace-nowrap ${style.badge} ${sizeClass} ${className}`}
    >
      <span className={`rounded-full shrink-0 ${style.dot} ${dotSizeClass}`} aria-hidden="true" />
      <span>{style.label}</span>
    </span>
  );
}
