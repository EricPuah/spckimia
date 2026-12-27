import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, ChevronDown, MapPin, Search, X } from 'lucide-react';
import {
  groupSitesByArea,
  resolveSiteAreaMeta,
  type AreaCountry,
  type CustomerSite,
  type DeliveryArea,
  type ProductConfig,
} from '../types/logistics';
import { ProductBadge } from './ProductBadge';

type RegionFilter = 'ALL' | 'Malaysia' | 'Singapore' | 'Other';

interface DeliverySitePickerProps {
  id: string;
  value: string;
  sites: CustomerSite[];
  deliveryAreas?: DeliveryArea[];
  products?: ProductConfig[];
  placeholder?: string;
  onChange: (siteId: string) => void;
}

interface StateSection {
  key: string;
  label: string;
  country: AreaCountry | 'Other';
  areas: Array<{
    key: string;
    areaName: string;
    sites: CustomerSite[];
  }>;
  totalSites: number;
}

function buildStateSections(
  list: readonly CustomerSite[],
  deliveryAreas: readonly DeliveryArea[]
): StateSection[] {
  const groupedAreas = groupSitesByArea(list, deliveryAreas);
  const sectionMap = new Map<string, StateSection>();

  for (const areaGroup of groupedAreas) {
    const sectionKey =
      areaGroup.country === 'Singapore'
        ? 'Singapore'
        : areaGroup.country === 'Malaysia'
        ? `MY::${areaGroup.state}`
        : 'Other';
    const sectionLabel =
      areaGroup.country === 'Singapore'
        ? 'Singapore'
        : areaGroup.country === 'Malaysia'
        ? areaGroup.state
        : 'Other Areas';

    let sec = sectionMap.get(sectionKey);
    if (!sec) {
      sec = {
        key: sectionKey,
        label: sectionLabel,
        country: areaGroup.country,
        areas: [],
        totalSites: 0,
      };
      sectionMap.set(sectionKey, sec);
    }
    sec.areas.push({
      key: areaGroup.key,
      areaName: areaGroup.areaName,
      sites: areaGroup.sites,
    });
    sec.totalSites += areaGroup.sites.length;
  }

  return Array.from(sectionMap.values());
}

export function DeliverySitePicker({
  id,
  value,
  sites,
  deliveryAreas = [],
  products = [],
  placeholder = 'Select delivery site...',
  onChange,
}: DeliverySitePickerProps) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [regionFilter, setRegionFilter] = useState<RegionFilter>('ALL');
  const [selectedStateKey, setSelectedStateKey] = useState<string>('ALL');
  const [selectedAreaKey, setSelectedAreaKey] = useState<string>('ALL');
  const [activeIndex, setActiveIndex] = useState(0);

  const triggerRef = useRef<HTMLButtonElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const itemRefs = useRef<Map<string, HTMLButtonElement>>(new Map());

  const selectedSite = useMemo(
    () => sites.find((s) => s.id === value) ?? null,
    [sites, value]
  );

  const selectedAreaMeta = useMemo(
    () => (selectedSite ? resolveSiteAreaMeta(selectedSite.zone, deliveryAreas) : null),
    [selectedSite, deliveryAreas]
  );

  const regionCounts = useMemo(() => {
    const counts = { Malaysia: 0, Singapore: 0, Other: 0 };
    for (const s of sites) {
      const meta = resolveSiteAreaMeta(s.zone, deliveryAreas);
      if (meta.country === 'Malaysia') counts.Malaysia += 1;
      else if (meta.country === 'Singapore') counts.Singapore += 1;
      else counts.Other += 1;
    }
    return counts;
  }, [sites, deliveryAreas]);

  // Filter by region + search query first so sidebar state/area counts reflect live matches
  const regionAndSearchSites = useMemo(() => {
    const q = query.trim().toLowerCase();
    const tokens = q ? q.split(/\s+/) : [];
    return sites.filter((site) => {
      const meta = resolveSiteAreaMeta(site.zone, deliveryAreas);
      if (regionFilter !== 'ALL' && meta.country !== regionFilter) {
        return false;
      }
      if (tokens.length === 0) return true;
      const haystack = [
        site.name,
        site.zone,
        site.customerName,
        meta.areaName,
        meta.state,
        meta.country,
        meta.country === 'Singapore' ? 'sg' : meta.country === 'Malaysia' ? 'my' : '',
        site.sicNeeded ? 'sic' : '',
        site.sicTrainingKey || '',
        site.requiresHazmat ? 'hazmat' : '',
        ...(site.products ?? []),
      ]
        .join(' ')
        .toLowerCase();
      return tokens.every((token) => haystack.includes(token));
    });
  }, [sites, deliveryAreas, query, regionFilter]);

  const sidebarSections = useMemo(
    () => buildStateSections(regionAndSearchSites, deliveryAreas),
    [regionAndSearchSites, deliveryAreas]
  );

  // Filter the right pane by selected state / area from the sidebar
  const visibleSections = useMemo<StateSection[]>(() => {
    if (selectedStateKey === 'ALL' && selectedAreaKey === 'ALL') {
      return sidebarSections;
    }
    return sidebarSections
      .filter((sec) => selectedStateKey === 'ALL' || sec.key === selectedStateKey)
      .map((sec) => {
        if (selectedAreaKey === 'ALL') return sec;
        const matchedAreas = sec.areas.filter((a) => a.key === selectedAreaKey);
        return {
          ...sec,
          areas: matchedAreas,
          totalSites: matchedAreas.reduce((sum, a) => sum + a.sites.length, 0),
        };
      })
      .filter((sec) => sec.totalSites > 0);
  }, [sidebarSections, selectedStateKey, selectedAreaKey]);

  const flatVisibleSites = useMemo(
    () => visibleSections.flatMap((sec) => sec.areas.flatMap((a) => a.sites)),
    [visibleSections]
  );

  useEffect(() => {
    setActiveIndex(0);
  }, [query, regionFilter, selectedStateKey, selectedAreaKey, open]);

  // Reset invalid state/area selection when region or search hides it
  useEffect(() => {
    if (selectedStateKey === 'ALL' && selectedAreaKey === 'ALL') return;
    const stateExists =
      selectedStateKey === 'ALL' || sidebarSections.some((sec) => sec.key === selectedStateKey);
    const areaExists =
      selectedAreaKey === 'ALL' ||
      sidebarSections.some((sec) => sec.areas.some((a) => a.key === selectedAreaKey));
    if (!stateExists || !areaExists) {
      setSelectedStateKey('ALL');
      setSelectedAreaKey('ALL');
    }
  }, [sidebarSections, selectedStateKey, selectedAreaKey]);

  useEffect(() => {
    if (!open) return;
    window.requestAnimationFrame(() => {
      searchInputRef.current?.focus();
    });

    const handleKeyDown = (evt: KeyboardEvent) => {
      if (evt.key === 'Escape') {
        evt.stopPropagation();
        setOpen(false);
        triggerRef.current?.focus();
      }
    };

    document.addEventListener('keydown', handleKeyDown, true);
    return () => {
      document.removeEventListener('keydown', handleKeyDown, true);
    };
  }, [open]);

  const resetFilters = () => {
    setQuery('');
    setRegionFilter('ALL');
    setSelectedStateKey('ALL');
    setSelectedAreaKey('ALL');
    searchInputRef.current?.focus();
  };

  const handleClose = () => {
    setOpen(false);
    window.requestAnimationFrame(() => triggerRef.current?.focus());
  };

  const handleSelect = (siteId: string) => {
    onChange(siteId);
    setOpen(false);
    setQuery('');
    setRegionFilter('ALL');
    setSelectedStateKey('ALL');
    setSelectedAreaKey('ALL');
    window.requestAnimationFrame(() => triggerRef.current?.focus());
  };

  const handleSearchKeyDown = (evt: React.KeyboardEvent<HTMLInputElement>) => {
    if (flatVisibleSites.length === 0) return;
    if (evt.key === 'ArrowDown') {
      evt.preventDefault();
      setActiveIndex((prev) => {
        const next = Math.min(prev + 1, flatVisibleSites.length - 1);
        const site = flatVisibleSites[next];
        if (site) itemRefs.current.get(site.id)?.scrollIntoView({ block: 'nearest' });
        return next;
      });
    } else if (evt.key === 'ArrowUp') {
      evt.preventDefault();
      setActiveIndex((prev) => {
        const next = Math.max(prev - 1, 0);
        const site = flatVisibleSites[next];
        if (site) itemRefs.current.get(site.id)?.scrollIntoView({ block: 'nearest' });
        return next;
      });
    } else if (evt.key === 'Enter') {
      evt.preventDefault();
      const target = flatVisibleSites[activeIndex];
      if (target) handleSelect(target.id);
    }
  };

  const regionTabs: Array<{ key: RegionFilter; label: string; count: number }> = [
    { key: 'ALL', label: 'All', count: sites.length },
    ...(regionCounts.Malaysia > 0
      ? [{ key: 'Malaysia' as const, label: 'Malaysia', count: regionCounts.Malaysia }]
      : []),
    ...(regionCounts.Singapore > 0
      ? [{ key: 'Singapore' as const, label: 'Singapore', count: regionCounts.Singapore }]
      : []),
    ...(regionCounts.Other > 0
      ? [{ key: 'Other' as const, label: 'Other', count: regionCounts.Other }]
      : []),
  ];

  const hasActiveFilter =
    Boolean(query.trim()) ||
    regionFilter !== 'ALL' ||
    selectedStateKey !== 'ALL' ||
    selectedAreaKey !== 'ALL';

  let runningIndex = -1;

  return (
    <div className="relative">
      <button
        ref={triggerRef}
        id={id}
        type="button"
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => setOpen(true)}
        className={`w-full px-2.5 py-1.5 text-left text-sm bg-white border rounded-lg flex items-center justify-between gap-2 transition-colors ${
          open
            ? 'border-[#132a52] ring-2 ring-[#132a52]/20'
            : 'border-slate-300 hover:border-slate-400 focus:outline-none focus:ring-2 focus:ring-[#132a52]'
        }`}
      >
        {selectedSite ? (
          <span className="min-w-0 flex items-center gap-2">
            <span className="truncate font-medium text-slate-900">{selectedSite.name}</span>
            {selectedAreaMeta && (
              <span className="hidden sm:inline truncate text-[11px] text-slate-500">
                {selectedAreaMeta.areaName}
              </span>
            )}
          </span>
        ) : (
          <span className="truncate text-slate-400">{placeholder}</span>
        )}
        <ChevronDown className="w-4 h-4 text-slate-400 shrink-0" />
      </button>

      {open &&
        createPortal(
          <div
            className="fixed inset-0 z-[140] flex items-center justify-center p-3 sm:p-6 bg-slate-900/55"
            onMouseDown={(e) => {
              if (e.target === e.currentTarget) {
                e.stopPropagation();
                handleClose();
              }
            }}
          >
            <div
              role="dialog"
              aria-modal="true"
              aria-labelledby={`${id}-modal-title`}
              className="w-full max-w-4xl h-[min(680px,86vh)] bg-white border border-slate-200 rounded-xl shadow-2xl flex flex-col overflow-hidden"
            >
              {/* Header */}
              <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between gap-3 bg-white shrink-0">
                <div className="min-w-0">
                  <h2
                    id={`${id}-modal-title`}
                    className="text-base font-semibold text-slate-900"
                  >
                    Select Delivery Site
                  </h2>
                  <p className="text-xs text-slate-500 tabular-nums mt-0.5">
                    {flatVisibleSites.length} of {sites.length} site{sites.length === 1 ? '' : 's'} shown
                    {selectedSite ? ` · Current: ${selectedSite.name}` : ''}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleClose}
                  aria-label="Close delivery site picker"
                  className="p-2 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-lg transition-colors"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* Search & Region Filter */}
              <div className="px-5 py-3 border-b border-slate-200 bg-slate-50 space-y-2.5 shrink-0">
                <div className="relative">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    ref={searchInputRef}
                    type="text"
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    onKeyDown={handleSearchKeyDown}
                    placeholder="Search site name, customer, area, state, product, or SIC..."
                    aria-label="Search delivery sites"
                    className="w-full pl-9 pr-9 py-2.5 text-sm bg-white border border-slate-300 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#132a52]/25 focus:border-[#132a52]"
                  />
                  {query && (
                    <button
                      type="button"
                      onClick={() => {
                        setQuery('');
                        searchInputRef.current?.focus();
                      }}
                      aria-label="Clear search"
                      className="p-1 text-slate-400 hover:text-slate-700 absolute right-2 top-1/2 -translate-y-1/2 rounded"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  {regionTabs.map((tab) => {
                    const isActive = regionFilter === tab.key;
                    return (
                      <button
                        key={tab.key}
                        type="button"
                        onClick={() => {
                          setRegionFilter(tab.key);
                          setSelectedStateKey('ALL');
                          setSelectedAreaKey('ALL');
                        }}
                        className={`px-3 py-1 text-xs font-medium rounded-lg transition-colors ${
                          isActive
                            ? 'bg-[#132a52] text-white'
                            : 'bg-white text-slate-600 border border-slate-200 hover:bg-slate-100'
                        }`}
                      >
                        {tab.label}{' '}
                        <span className={isActive ? 'text-slate-200' : 'text-slate-400'}>
                          {tab.count}
                        </span>
                      </button>
                    );
                  })}

                  {hasActiveFilter && (
                    <button
                      type="button"
                      onClick={resetFilters}
                      className="ml-auto text-xs font-medium text-[#132a52] hover:underline"
                    >
                      Reset filters
                    </button>
                  )}
                </div>
              </div>

              {/* Two-Pane Browser */}
              <div className="flex-1 min-h-0 flex flex-col md:flex-row">
                {/* Left Sidebar: State & Area Jump List */}
                {sidebarSections.length > 0 && (
                  <aside className="md:w-60 shrink-0 border-b md:border-b-0 md:border-r border-slate-200 bg-slate-50/70 overflow-y-auto">
                    <div className="p-2.5 flex md:flex-col gap-1 overflow-x-auto md:overflow-x-visible">
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedStateKey('ALL');
                          setSelectedAreaKey('ALL');
                        }}
                        className={`shrink-0 md:w-full px-3 py-2 text-left text-xs rounded-lg flex items-center justify-between gap-2 transition-colors ${
                          selectedStateKey === 'ALL' && selectedAreaKey === 'ALL'
                            ? 'bg-[#132a52] text-white font-semibold'
                            : 'text-slate-700 hover:bg-slate-200/70 font-medium'
                        }`}
                      >
                        <span className="truncate">All Locations</span>
                        <span
                          className={`tabular-nums ${
                            selectedStateKey === 'ALL' && selectedAreaKey === 'ALL'
                              ? 'text-slate-200'
                              : 'text-slate-400'
                          }`}
                        >
                          {regionAndSearchSites.length}
                        </span>
                      </button>

                      {sidebarSections.map((sec) => {
                        const isStateSelected =
                          selectedStateKey === sec.key && selectedAreaKey === 'ALL';
                        const showAreaSublist = !(
                          sec.areas.length === 1 && sec.areas[0].areaName === sec.label
                        );

                        return (
                          <div key={sec.key} className="shrink-0 md:shrink md:pt-1">
                            <button
                              type="button"
                              onClick={() => {
                                setSelectedStateKey(sec.key);
                                setSelectedAreaKey('ALL');
                              }}
                              className={`md:w-full px-3 py-1.5 text-left text-xs rounded-lg flex items-center justify-between gap-2 transition-colors ${
                                isStateSelected
                                  ? 'bg-[#e8eef7] text-[#132a52] font-semibold'
                                  : 'text-slate-800 hover:bg-slate-200/60 font-semibold'
                              }`}
                            >
                              <span className="truncate">{sec.label}</span>
                              <span className="text-[11px] font-normal text-slate-400 tabular-nums">
                                {sec.totalSites}
                              </span>
                            </button>

                            {showAreaSublist && (
                              <div className="hidden md:block pl-3 pr-1 mt-0.5 space-y-0.5">
                                {sec.areas.map((area) => {
                                  const isAreaSelected = selectedAreaKey === area.key;
                                  return (
                                    <button
                                      key={area.key}
                                      type="button"
                                      onClick={() => {
                                        setSelectedStateKey(sec.key);
                                        setSelectedAreaKey(area.key);
                                      }}
                                      className={`w-full px-2.5 py-1 text-left text-xs rounded-md flex items-center justify-between gap-2 transition-colors ${
                                        isAreaSelected
                                          ? 'bg-[#132a52] text-white font-medium'
                                          : 'text-slate-600 hover:bg-slate-200/60'
                                      }`}
                                    >
                                      <span className="truncate">{area.areaName}</span>
                                      <span
                                        className={`text-[11px] tabular-nums ${
                                          isAreaSelected ? 'text-slate-200' : 'text-slate-400'
                                        }`}
                                      >
                                        {area.sites.length}
                                      </span>
                                    </button>
                                  );
                                })}
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </aside>
                )}

                {/* Right Pane: Spacious 2-Column Site List */}
                <div
                  role="listbox"
                  aria-label="Delivery sites"
                  className="flex-1 min-w-0 overflow-y-auto bg-white"
                >
                  {visibleSections.length === 0 ? (
                    <div className="h-full flex flex-col items-center justify-center px-6 py-12 text-center space-y-2.5">
                      <p className="text-sm text-slate-600">
                        No delivery sites match your current search or filter.
                      </p>
                      {hasActiveFilter && (
                        <button
                          type="button"
                          onClick={resetFilters}
                          className="px-3 py-1.5 text-xs font-medium text-white bg-[#132a52] rounded-lg hover:bg-[#1c3b73]"
                        >
                          Clear filters
                        </button>
                      )}
                    </div>
                  ) : (
                    <div className="divide-y divide-slate-100">
                      {visibleSections.map((section) => (
                        <div key={section.key} className="pb-3">
                          <div className="sticky top-0 z-10 px-4 py-2 bg-slate-100/95 backdrop-blur-xs border-b border-slate-200 flex items-center justify-between">
                            <span className="text-xs font-bold uppercase tracking-wider text-slate-700">
                              {section.label}
                            </span>
                            <span className="text-xs text-slate-500 tabular-nums">
                              {section.totalSites} site{section.totalSites === 1 ? '' : 's'}
                            </span>
                          </div>

                          <div className="px-4 pt-2.5 space-y-3">
                            {section.areas.map((area) => (
                              <div key={area.key}>
                                {!(
                                  section.areas.length === 1 &&
                                  area.areaName === section.label
                                ) && (
                                  <div className="mb-1.5 flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                                    <MapPin className="w-3 h-3 text-slate-400 shrink-0" />
                                    <span>{area.areaName}</span>
                                    <span className="font-normal text-slate-400 tabular-nums">
                                      ({area.sites.length})
                                    </span>
                                  </div>
                                )}

                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                                  {area.sites.map((site) => {
                                    runningIndex += 1;
                                    const idx = runningIndex;
                                    const isSelected = site.id === value;
                                    const isActive = idx === activeIndex;
                                    return (
                                      <button
                                        key={site.id}
                                        ref={(el) => {
                                          if (el) itemRefs.current.set(site.id, el);
                                          else itemRefs.current.delete(site.id);
                                        }}
                                        type="button"
                                        role="option"
                                        aria-selected={isSelected}
                                        onMouseEnter={() => setActiveIndex(idx)}
                                        onClick={() => handleSelect(site.id)}
                                        className={`w-full px-3.5 py-2.5 text-left rounded-lg border transition-colors flex items-start justify-between gap-2.5 ${
                                          isSelected
                                            ? 'bg-[#e8eef7] border-[#132a52] text-[#132a52]'
                                            : isActive
                                            ? 'bg-slate-50 border-slate-400 text-slate-900'
                                            : 'bg-white border-slate-200 text-slate-800 hover:bg-slate-50 hover:border-slate-300'
                                        }`}
                                      >
                                        <div className="min-w-0 flex-1">
                                          <div className="flex items-center gap-1.5">
                                            {isSelected && (
                                              <Check className="w-3.5 h-3.5 shrink-0 text-[#132a52]" />
                                            )}
                                            <span
                                              className={`text-sm truncate ${
                                                isSelected ? 'font-semibold' : 'font-medium'
                                              }`}
                                            >
                                              {site.name}
                                            </span>
                                          </div>
                                          <div className="mt-0.5 text-xs text-slate-500 truncate">
                                            {[area.areaName, site.customerName]
                                              .filter(Boolean)
                                              .join(' · ')}
                                          </div>
                                          {site.products && site.products.length > 0 && (
                                            <div className="mt-1 flex flex-wrap gap-1">
                                              {site.products.map((prod) => (
                                                <ProductBadge
                                                  key={prod}
                                                  product={prod}
                                                  products={products}
                                                  size="xs"
                                                />
                                              ))}
                                            </div>
                                          )}
                                        </div>

                                        {(site.sicNeeded || site.requiresHazmat) && (
                                          <div className="flex items-center gap-1.5 shrink-0 text-[10px] font-bold pt-0.5">
                                            {site.sicNeeded && (
                                              <span
                                                className="text-amber-700"
                                                title={site.sicTrainingKey || 'SIC required'}
                                              >
                                                SIC
                                              </span>
                                            )}
                                            {site.requiresHazmat && (
                                              <span
                                                className="text-red-700"
                                                title="Hazmat required"
                                              >
                                                HAZ
                                              </span>
                                            )}
                                          </div>
                                        )}
                                      </button>
                                    );
                                  })}
                                </div>
                              </div>
                            ))}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              {/* Footer hint */}
              <div className="px-5 py-2.5 border-t border-slate-200 bg-slate-50 flex items-center justify-between text-xs text-slate-500 shrink-0">
                <span>Use arrow keys &amp; Enter to pick quickly, or Esc to close.</span>
                <button
                  type="button"
                  onClick={handleClose}
                  className="px-3 py-1 font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-100"
                >
                  Cancel
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}
    </div>
  );
}
