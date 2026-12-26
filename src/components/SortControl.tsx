import React from 'react';
import { ArrowDownWideNarrow, ArrowUpNarrowWide } from 'lucide-react';

export interface SortOption<T extends string = string> {
  value: T;
  label: string;
}

export type SortDirection = 'asc' | 'desc';

interface SortControlProps<T extends string> {
  label?: string;
  options: SortOption<T>[];
  sortBy: T;
  sortDir: SortDirection;
  onChangeSortBy: (value: T) => void;
  onToggleDir: () => void;
  className?: string;
}

export function SortControl<T extends string>({
  label = 'Sort',
  options,
  sortBy,
  sortDir,
  onChangeSortBy,
  onToggleDir,
  className = '',
}: SortControlProps<T>) {
  return (
    <div className={`inline-flex items-center gap-1.5 shrink-0 ${className}`}>
      <label className="sr-only">{label}</label>
      <select
        aria-label={label}
        value={sortBy}
        onChange={(e) => onChangeSortBy(e.target.value as T)}
        className="px-2.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#132a52]"
      >
        {options.map((opt) => (
          <option key={opt.value} value={opt.value}>
            Sort: {opt.label}
          </option>
        ))}
      </select>
      <button
        type="button"
        onClick={onToggleDir}
        aria-label={sortDir === 'asc' ? 'Sort ascending (click for descending)' : 'Sort descending (click for ascending)'}
        title={sortDir === 'asc' ? 'Ascending' : 'Descending'}
        className="p-2 text-slate-600 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 hover:text-[#132a52] transition-colors shrink-0"
      >
        {sortDir === 'asc' ? (
          <ArrowUpNarrowWide className="w-3.5 h-3.5" />
        ) : (
          <ArrowDownWideNarrow className="w-3.5 h-3.5" />
        )}
      </button>
    </div>
  );
}

export function compareValues(a: string | number | boolean | undefined | null, b: string | number | boolean | undefined | null): number {
  if (a === b) return 0;
  if (a === undefined || a === null || a === '') return 1;
  if (b === undefined || b === null || b === '') return -1;
  if (typeof a === 'number' && typeof b === 'number') return a - b;
  if (typeof a === 'boolean' && typeof b === 'boolean') return Number(a) - Number(b);
  return String(a).localeCompare(String(b), undefined, { numeric: true, sensitivity: 'base' });
}
