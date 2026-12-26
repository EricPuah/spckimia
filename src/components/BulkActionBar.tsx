import React, { useCallback, useMemo, useState } from 'react';
import { X } from 'lucide-react';

export interface BulkSelectionState<T extends string = string> {
  selectedIds: Set<T>;
  selectedList: T[];
  selectedCount: number;
  isSelected: (id: T) => boolean;
  allVisibleSelected: (visibleIds: T[]) => boolean;
  someVisibleSelected: (visibleIds: T[]) => boolean;
  toggleOne: (id: T) => void;
  toggleAll: (visibleIds: T[]) => void;
  clear: () => void;
  pruneMissing: (validIds: Set<T>) => void;
}

export function useBulkSelection<T extends string = string>(): BulkSelectionState<T> {
  const [selectedIds, setSelectedIds] = useState<Set<T>>(() => new Set());

  const toggleOne = useCallback((id: T) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }, []);

  const toggleAll = useCallback((visibleIds: T[]) => {
    setSelectedIds((prev) => {
      if (visibleIds.length === 0) return prev;
      const allSelected = visibleIds.every((id) => prev.has(id));
      const next = new Set(prev);
      if (allSelected) {
        for (const id of visibleIds) next.delete(id);
      } else {
        for (const id of visibleIds) next.add(id);
      }
      return next;
    });
  }, []);

  const clear = useCallback(() => {
    setSelectedIds((prev) => (prev.size === 0 ? prev : new Set()));
  }, []);

  const pruneMissing = useCallback((validIds: Set<T>) => {
    setSelectedIds((prev) => {
      if (prev.size === 0) return prev;
      let changed = false;
      const next = new Set<T>();
      for (const id of prev) {
        if (validIds.has(id)) next.add(id);
        else changed = true;
      }
      return changed ? next : prev;
    });
  }, []);

  const isSelected = useCallback((id: T) => selectedIds.has(id), [selectedIds]);

  const allVisibleSelected = useCallback(
    (visibleIds: T[]) => visibleIds.length > 0 && visibleIds.every((id) => selectedIds.has(id)),
    [selectedIds]
  );

  const someVisibleSelected = useCallback(
    (visibleIds: T[]) =>
      visibleIds.some((id) => selectedIds.has(id)) &&
      !visibleIds.every((id) => selectedIds.has(id)),
    [selectedIds]
  );

  const selectedList = useMemo(() => Array.from(selectedIds), [selectedIds]);

  return {
    selectedIds,
    selectedList,
    selectedCount: selectedIds.size,
    isSelected,
    allVisibleSelected,
    someVisibleSelected,
    toggleOne,
    toggleAll,
    clear,
    pruneMissing,
  };
}

interface BulkActionBarProps {
  selectedCount: number;
  itemLabel?: string;
  onClear: () => void;
  children: React.ReactNode;
}

export function BulkActionBar({
  selectedCount,
  itemLabel = 'item',
  onClear,
  children,
}: BulkActionBarProps) {
  if (selectedCount <= 0) return null;
  const label = selectedCount === 1 ? itemLabel : `${itemLabel}s`;

  return (
    <div
      role="region"
      aria-label={`Bulk actions for ${selectedCount} selected ${label}`}
      className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 bg-[#eef3fa] border border-[#c5d3e8] rounded-xl text-xs"
    >
      <div className="flex items-center gap-2 font-semibold text-[#132a52]">
        <span className="tabular-nums">
          {selectedCount} {label} selected
        </span>
        <button
          type="button"
          onClick={onClear}
          className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-medium text-slate-600 bg-white border border-slate-300 rounded-md hover:bg-slate-50"
        >
          <X className="w-3 h-3" />
          Clear
        </button>
      </div>
      <div className="flex flex-wrap items-center gap-1.5">{children}</div>
    </div>
  );
}
