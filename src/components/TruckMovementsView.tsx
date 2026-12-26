import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  Container,
  Link2,
  Pencil,
  Plus,
  Search,
  Settings2,
  Trash2,
  Truck as TruckIcon,
  X,
  XCircle,
} from 'lucide-react';
import {
  FIELD_LIMITS,
  TRUCK_MOVEMENT_OUTCOME_LABELS,
  TRUCK_MOVEMENT_OUTCOMES,
  type MovementAssetType,
  type Tank,
  type Trailer,
  type Truck,
  type TruckMovement,
  type TruckMovementOutcome,
  type TruckMovementType,
  type Workshop,
} from '../types/logistics';
import {
  findPuspakomTgLangsatWorkshop,
  getAvailableWorkshopsForMovementType,
  getMovementAssetType,
  getTodayISO,
  isPuspakomMovementType,
  isPuspakomTgLangsatWorkshop,
  PUSPAKOM_TG_LANGSAT_LABEL,
  sortWorkshopsAlphabetically,
} from '../utils/dispatchEngine';
import { BulkActionBar, useBulkSelection } from './BulkActionBar';
import { useConfirmDelete } from './ConfirmDeleteModal';
import { RequiredMark } from './RequiredMark';
import { SortControl, compareValues, type SortDirection, type SortOption } from './SortControl';

type MovementSortKey = 'date' | 'time' | 'asset' | 'movementType' | 'outcome' | 'location';

interface TruckMovementsViewProps {
  trucks: Truck[];
  trailers?: Trailer[];
  tanks?: Tank[];
  workshops?: Workshop[];
  movementTypes: TruckMovementType[];
  movements: TruckMovement[];
  onSaveMovementType: (
    input: Omit<TruckMovementType, 'id' | 'ownerId'> & { id?: string }
  ) => Promise<void>;
  onDeleteMovementType: (typeId: string) => Promise<void>;
  onSaveMovement: (
    input: Omit<TruckMovement, 'id' | 'ownerId'> & { id?: string }
  ) => Promise<void>;
  onDeleteMovement: (movementId: string) => Promise<void>;
  isAdmin?: boolean;
}

const SECTION_TABS: {
  id: MovementAssetType;
  label: string;
  singular: string;
  icon: React.ComponentType<{ className?: string }>;
}[] = [
  { id: 'truck', label: 'Truck', singular: 'Truck', icon: TruckIcon },
  { id: 'trailer', label: 'Trailer', singular: 'Trailer', icon: Link2 },
  { id: 'tank', label: 'Tank', singular: 'Tank', icon: Container },
];

function formatWorkshopDisplay(workshop: Workshop): string {
  return workshop.location ? `${workshop.name} (${workshop.location})` : workshop.name;
}

function getOutcomeBadgeClasses(outcome: TruckMovementOutcome): string {
  switch (outcome) {
    case 'passed':
      return 'bg-emerald-50 border-emerald-200 text-emerald-800';
    case 'failed':
      return 'bg-red-50 border-red-200 text-red-800';
    case 'completed':
      return 'bg-blue-50 border-blue-200 text-blue-800';
    case 'in_progress':
      return 'bg-amber-50 border-amber-200 text-amber-900';
    case 'cancelled':
      return 'bg-slate-100 border-slate-200 text-slate-500';
    case 'planned':
    default:
      return 'bg-slate-50 border-slate-300 text-slate-800';
  }
}

export function TruckMovementsView({
  trucks,
  trailers = [],
  tanks = [],
  workshops = [],
  movementTypes,
  movements,
  onSaveMovementType,
  onDeleteMovementType,
  onSaveMovement,
  onDeleteMovement,
  isAdmin = true,
}: TruckMovementsViewProps) {
  const [activeSection, setActiveSection] = useState<MovementAssetType>('truck');
  const [search, setSearch] = useState('');
  const [assetFilter, setAssetFilter] = useState<string>('all');
  const [typeFilter, setTypeFilter] = useState<string>('all');
  const [outcomeFilter, setOutcomeFilter] = useState<'all' | TruckMovementOutcome>('all');
  const [dateFilter, setDateFilter] = useState('');
  const [sortBy, setSortBy] = useState<MovementSortKey>('date');
  const [sortDir, setSortDir] = useState<SortDirection>('desc');

  const [movementModalOpen, setMovementModalOpen] = useState(false);
  const [editingMovement, setEditingMovement] = useState<TruckMovement | null>(null);
  const [typesModalOpen, setTypesModalOpen] = useState(false);
  const [statusBusyId, setStatusBusyId] = useState<string | null>(null);
  const confirmDelete = useConfirmDelete();
  const bulk = useBulkSelection<string>();
  const { pruneMissing } = bulk;

  useEffect(() => {
    pruneMissing(new Set(movements.map((m) => m.id)));
  }, [movements, pruneMissing]);

  const truckMap = useMemo(() => new Map(trucks.map((t) => [t.id, t])), [trucks]);
  const trailerMap = useMemo(() => new Map(trailers.map((t) => [t.id, t])), [trailers]);
  const tankMap = useMemo(() => new Map(tanks.map((t) => [t.id, t])), [tanks]);
  const workshopMap = useMemo(() => new Map(workshops.map((w) => [w.id, w])), [workshops]);

  const sortedTrucks = useMemo(
    () => [...trucks].sort((a, b) => compareValues(a.unitCode || a.plateNumber, b.unitCode || b.plateNumber)),
    [trucks]
  );
  const sortedTrailers = useMemo(
    () => [...trailers].sort((a, b) => compareValues(a.trailerCode, b.trailerCode)),
    [trailers]
  );
  const sortedTanks = useMemo(
    () => [...tanks].sort((a, b) => compareValues(a.tankCode, b.tankCode)),
    [tanks]
  );
  const sortedWorkshops = useMemo(
    () => [...workshops].sort((a, b) => compareValues(a.name, b.name)),
    [workshops]
  );

  const sortedTypes = useMemo(
    () => [...movementTypes].sort((a, b) => a.label.localeCompare(b.label)),
    [movementTypes]
  );

  const sectionCounts = useMemo(() => {
    const counts: Record<MovementAssetType, number> = { truck: 0, trailer: 0, tank: 0 };
    for (const m of movements) {
      counts[getMovementAssetType(m)] += 1;
    }
    return counts;
  }, [movements]);

  const sectionMovements = useMemo(
    () => movements.filter((m) => getMovementAssetType(m) === activeSection),
    [movements, activeSection]
  );

  const summaryCounts = useMemo(() => {
    const counts = { planned: 0, in_progress: 0, passed: 0, failed: 0 };
    for (const m of sectionMovements) {
      if (m.outcome === 'planned') counts.planned += 1;
      else if (m.outcome === 'in_progress') counts.in_progress += 1;
      else if (m.outcome === 'passed') counts.passed += 1;
      else if (m.outcome === 'failed') counts.failed += 1;
    }
    return counts;
  }, [sectionMovements]);

  const resolveAssetInfo = useMemo(
    () => (m: TruckMovement): { id: string; primary: string; secondary: string } => {
      const type = getMovementAssetType(m);
      if (type === 'trailer') {
        const tr = m.trailerId ? trailerMap.get(m.trailerId) : undefined;
        const primary = tr?.trailerCode ?? m.trailerId ?? '—';
        const secondary = tr?.homeDepot ?? '';
        return { id: m.trailerId ?? '', primary, secondary };
      }
      if (type === 'tank') {
        const tk = m.tankId ? tankMap.get(m.tankId) : undefined;
        const primary = tk?.tankCode ?? m.tankId ?? '—';
        const secondary = tk?.product ?? '';
        return { id: m.tankId ?? '', primary, secondary };
      }
      const truck = truckMap.get(m.truckId);
      const primary = truck?.plateNumber ?? (m.truckId || '—');
      const secondary = truck ? [truck.unitCode, truck.homeDepot].filter(Boolean).join(' · ') : '';
      return { id: m.truckId, primary, secondary };
    },
    [truckMap, trailerMap, tankMap]
  );

  const resolveWorkshopDisplay = useMemo(
    () => (m: TruckMovement): string => {
      if (m.workshopId) {
        const w = workshopMap.get(m.workshopId);
        if (w) return formatWorkshopDisplay(w);
      }
      return m.location || '';
    },
    [workshopMap]
  );

  const activeTabMeta = SECTION_TABS.find((t) => t.id === activeSection) ?? SECTION_TABS[0];

  const sortOptions: SortOption<MovementSortKey>[] = useMemo(
    () => [
      { value: 'date', label: 'Date' },
      { value: 'time', label: 'Time' },
      { value: 'asset', label: activeTabMeta.singular },
      { value: 'movementType', label: 'Movement Type' },
      { value: 'outcome', label: 'Outcome' },
      { value: 'location', label: 'Workshop / Branch' },
    ],
    [activeTabMeta.singular]
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const mult = sortDir === 'asc' ? 1 : -1;
    return sectionMovements
      .filter((m) => {
        const asset = resolveAssetInfo(m);
        if (assetFilter !== 'all' && asset.id !== assetFilter) return false;
        if (typeFilter !== 'all' && m.movementType !== typeFilter) return false;
        if (outcomeFilter !== 'all' && m.outcome !== outcomeFilter) return false;
        if (dateFilter && m.date !== dateFilter) return false;
        if (!q) return true;
        const workshopText = resolveWorkshopDisplay(m).toLowerCase();
        return (
          asset.primary.toLowerCase().includes(q) ||
          asset.secondary.toLowerCase().includes(q) ||
          m.movementType.toLowerCase().includes(q) ||
          workshopText.includes(q) ||
          m.linkedOrderRef.toLowerCase().includes(q) ||
          m.notes.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => {
        let cmp = 0;
        switch (sortBy) {
          case 'date':
            cmp = compareValues(a.date, b.date);
            if (cmp === 0) cmp = compareValues(a.time || '00:00', b.time || '00:00');
            break;
          case 'time':
            cmp = compareValues(a.time, b.time);
            break;
          case 'asset':
            cmp = compareValues(resolveAssetInfo(a).primary, resolveAssetInfo(b).primary);
            break;
          case 'movementType':
            cmp = compareValues(a.movementType, b.movementType);
            break;
          case 'outcome':
            cmp = compareValues(a.outcome, b.outcome);
            break;
          case 'location':
            cmp = compareValues(resolveWorkshopDisplay(a), resolveWorkshopDisplay(b));
            break;
        }
        if (cmp !== 0) return cmp * mult;
        return compareValues(a.date, b.date) * -1;
      });
  }, [
    sectionMovements,
    search,
    assetFilter,
    typeFilter,
    outcomeFilter,
    dateFilter,
    sortBy,
    sortDir,
    resolveAssetInfo,
    resolveWorkshopDisplay,
  ]);

  const visibleIds = useMemo(() => filtered.map((m) => m.id), [filtered]);
  const handleBulkDelete = () => {
    const targets = filtered.filter((m) => bulk.selectedIds.has(m.id));
    if (targets.length === 0) return;
    void confirmDelete({
      entryType:
        targets.length === 1
          ? `${activeTabMeta.singular} Movement`
          : `${activeTabMeta.singular} Movements`,
      itemName:
        targets.length === 1
          ? `${resolveAssetInfo(targets[0]).primary} · ${targets[0].movementType} (${targets[0].date})`
          : `${targets.length} selected ${activeSection} movements`,
    }).then(async (confirmed) => {
      if (!confirmed) return;
      for (const item of targets) {
        await onDeleteMovement(item.id);
      }
      bulk.clear();
    });
  };

  const handleQuickOutcomeChange = async (movement: TruckMovement, outcome: TruckMovementOutcome) => {
    setStatusBusyId(movement.id);
    try {
      await onSaveMovement({
        id: movement.id,
        assetType: getMovementAssetType(movement),
        truckId: movement.truckId,
        trailerId: movement.trailerId,
        tankId: movement.tankId,
        workshopId: movement.workshopId,
        date: movement.date,
        time: movement.time,
        movementType: movement.movementType,
        location: movement.location,
        outcome,
        linkedOrderRef: movement.linkedOrderRef,
        notes: movement.notes,
      });
    } finally {
      setStatusBusyId(null);
    }
  };

  const hasAssetsForSection =
    activeSection === 'truck'
      ? trucks.length > 0
      : activeSection === 'trailer'
      ? trailers.length > 0
      : tanks.length > 0;

  return (
    <div className="space-y-5">
      <div
        role="tablist"
        aria-label="Fleet movement sections"
        className="flex flex-wrap items-center gap-1 border-b border-slate-200"
      >
        {SECTION_TABS.map((tab) => {
          const Icon = tab.icon;
          const isSelected = activeSection === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={isSelected}
              onClick={() => {
                setActiveSection(tab.id);
                setAssetFilter('all');
                bulk.clear();
              }}
              className={`inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium border-b-2 transition-colors whitespace-nowrap ${
                isSelected
                  ? 'border-[#132a52] text-[#132a52]'
                  : 'border-transparent text-slate-600 hover:text-slate-900'
              }`}
            >
              <Icon className="w-4 h-4" />
              <span>{tab.label}</span>
              <span className="text-xs font-mono text-slate-500">({sectionCounts[tab.id]})</span>
            </button>
          );
        })}
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-white border border-slate-200 rounded-xl p-4 flex items-center justify-between">
          <div>
            <div className="text-xs font-medium text-slate-500">Planned</div>
            <div className="text-2xl font-bold font-mono tabular-nums text-slate-900 mt-0.5">
              {summaryCounts.planned}
            </div>
          </div>
          <Clock className="w-5 h-5 text-slate-400" />
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4 flex items-center justify-between">
          <div>
            <div className="text-xs font-medium text-slate-500">In Progress</div>
            <div className="text-2xl font-bold font-mono tabular-nums text-amber-800 mt-0.5">
              {summaryCounts.in_progress}
            </div>
          </div>
          <ClipboardCheck className="w-5 h-5 text-amber-600" />
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4 flex items-center justify-between">
          <div>
            <div className="text-xs font-medium text-slate-500">Passed</div>
            <div className="text-2xl font-bold font-mono tabular-nums text-emerald-700 mt-0.5">
              {summaryCounts.passed}
            </div>
          </div>
          <CheckCircle2 className="w-5 h-5 text-emerald-600" />
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4 flex items-center justify-between">
          <div>
            <div className="text-xs font-medium text-slate-500">Failed</div>
            <div className="text-2xl font-bold font-mono tabular-nums text-red-700 mt-0.5">
              {summaryCounts.failed}
            </div>
          </div>
          <XCircle className="w-5 h-5 text-red-600" />
        </div>
      </div>

      <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative flex-1 sm:w-56">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              aria-label={`Search ${activeSection} movements`}
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full pl-9 pr-3 py-2 text-sm bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#132a52]"
            />
          </div>

          <select
            aria-label={`Filter by ${activeSection}`}
            value={assetFilter}
            onChange={(e) => setAssetFilter(e.target.value)}
            className="px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg text-slate-700 focus:outline-none focus:ring-2 focus:ring-[#132a52]"
          >
            {activeSection === 'truck' && (
              <>
                <option value="all">All trucks</option>
                {sortedTrucks.map((truck) => (
                  <option key={truck.id} value={truck.id}>
                    {truck.unitCode ? `${truck.unitCode} · ${truck.plateNumber}` : truck.plateNumber}
                  </option>
                ))}
              </>
            )}
            {activeSection === 'trailer' && (
              <>
                <option value="all">All trailers</option>
                {sortedTrailers.map((trailer) => (
                  <option key={trailer.id} value={trailer.id}>
                    {trailer.trailerCode}
                  </option>
                ))}
              </>
            )}
            {activeSection === 'tank' && (
              <>
                <option value="all">All tanks</option>
                {sortedTanks.map((tank) => (
                  <option key={tank.id} value={tank.id}>
                    {tank.tankCode}
                  </option>
                ))}
              </>
            )}
          </select>

          <select
            aria-label="Filter by movement type"
            value={typeFilter}
            onChange={(e) => setTypeFilter(e.target.value)}
            className="px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg text-slate-700 focus:outline-none focus:ring-2 focus:ring-[#132a52]"
          >
            <option value="all">All types</option>
            {sortedTypes.map((t) => (
              <option key={t.id} value={t.label}>
                {t.label}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter by outcome"
            value={outcomeFilter}
            onChange={(e) => setOutcomeFilter(e.target.value as 'all' | TruckMovementOutcome)}
            className="px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg text-slate-700 focus:outline-none focus:ring-2 focus:ring-[#132a52]"
          >
            <option value="all">All outcomes</option>
            {TRUCK_MOVEMENT_OUTCOMES.map((o) => (
              <option key={o} value={o}>
                {TRUCK_MOVEMENT_OUTCOME_LABELS[o]}
              </option>
            ))}
          </select>

          <input
            type="date"
            aria-label="Filter by date"
            value={dateFilter}
            onChange={(e) => setDateFilter(e.target.value)}
            className="px-2.5 py-2 text-xs bg-white border border-slate-200 rounded-lg text-slate-700 focus:outline-none focus:ring-2 focus:ring-[#132a52]"
          />
          {dateFilter && (
            <button
              type="button"
              onClick={() => setDateFilter('')}
              className="text-xs text-slate-600 hover:text-slate-900 underline"
            >
              Clear date
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <SortControl
            label="Sort movements"
            options={sortOptions}
            sortBy={sortBy}
            sortDir={sortDir}
            onChangeSortBy={setSortBy}
            onToggleDir={() => setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'))}
          />

          <button
            type="button"
            onClick={() => setTypesModalOpen(true)}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-800 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 whitespace-nowrap"
          >
            <Settings2 className="w-3.5 h-3.5 text-[#132a52]" />
            Movement Types ({sortedTypes.length})
          </button>

          <button
            type="button"
            disabled={!hasAssetsForSection}
            onClick={() => {
              setEditingMovement(null);
              setMovementModalOpen(true);
            }}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-[#132a52] rounded-lg hover:bg-[#0e1f3d] disabled:opacity-50 whitespace-nowrap shrink-0"
          >
            <Plus className="w-4 h-4" />
            Log {activeTabMeta.singular} Movement
          </button>
        </div>
      </div>

      <BulkActionBar
        selectedCount={bulk.selectedCount}
        itemLabel="movement"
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
          <h3 className="text-base font-semibold text-slate-900">
            No {activeSection} movements recorded
          </h3>
          <p className="text-sm text-slate-500">
            Log workshop visits, PUSPAKOM inspections, tyre changes, tank washes, and pass or fail outcomes.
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
                      aria-label={`Select all visible ${activeSection} movements`}
                      checked={bulk.allVisibleSelected(visibleIds)}
                      ref={(el) => {
                        if (el) el.indeterminate = bulk.someVisibleSelected(visibleIds);
                      }}
                      onChange={() => bulk.toggleAll(visibleIds)}
                      className="w-4 h-4 rounded border-slate-300 text-[#132a52] focus:ring-[#132a52]"
                    />
                  </th>
                  <th className="py-3 px-4">Date &amp; Time</th>
                  <th className="py-3 px-4">{activeTabMeta.singular}</th>
                  <th className="py-3 px-4">Movement Type</th>
                  <th className="py-3 px-4">Workshop / Branch</th>
                  <th className="py-3 px-4">Outcome / Status</th>
                  <th className="py-3 px-4">Notes / Ref</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 text-sm">
                {filtered.map((movement) => {
                  const asset = resolveAssetInfo(movement);
                  const workshopDisplay = resolveWorkshopDisplay(movement);
                  return (
                    <tr
                      key={movement.id}
                      className={`transition-colors align-top ${
                        bulk.isSelected(movement.id) ? 'bg-blue-50/60' : 'hover:bg-slate-50/60'
                      }`}
                    >
                      <td className="py-3.5 pl-4 pr-2 w-10">
                        <input
                          type="checkbox"
                          aria-label={`Select movement for ${asset.primary} on ${movement.date}`}
                          checked={bulk.isSelected(movement.id)}
                          onChange={() => bulk.toggleOne(movement.id)}
                          className="w-4 h-4 rounded border-slate-300 text-[#132a52] focus:ring-[#132a52]"
                        />
                      </td>
                      <td className="py-3.5 px-4 whitespace-nowrap font-mono text-xs text-slate-800">
                        <div className="font-semibold text-slate-900">{movement.date}</div>
                        <div className="text-slate-500">{movement.time || '—'}</div>
                      </td>
                      <td className="py-3.5 px-4 whitespace-nowrap">
                        <div className="font-mono font-semibold text-slate-900">{asset.primary}</div>
                        {asset.secondary && (
                          <div className="text-xs text-slate-500">{asset.secondary}</div>
                        )}
                      </td>
                      <td className="py-3.5 px-4 whitespace-nowrap font-medium text-slate-900">
                        {movement.movementType}
                      </td>
                      <td className="py-3.5 px-4 text-xs text-slate-700">
                        {workshopDisplay || '—'}
                      </td>
                      <td className="py-3.5 px-4 whitespace-nowrap">
                        <select
                          aria-label={`Outcome for ${asset.primary} ${movement.movementType}`}
                          disabled={statusBusyId === movement.id}
                          value={movement.outcome}
                          onChange={(e) =>
                            void handleQuickOutcomeChange(
                              movement,
                              e.target.value as TruckMovementOutcome
                            )
                          }
                          className={`px-2.5 py-1 text-xs font-semibold border rounded-lg focus:outline-none focus:ring-2 focus:ring-[#132a52] ${getOutcomeBadgeClasses(
                            movement.outcome
                          )}`}
                        >
                          {TRUCK_MOVEMENT_OUTCOMES.map((o) => (
                            <option key={o} value={o}>
                              {TRUCK_MOVEMENT_OUTCOME_LABELS[o]}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td className="py-3.5 px-4 text-xs text-slate-600 max-w-xs">
                        {movement.linkedOrderRef && (
                          <div className="font-mono text-slate-800 font-medium">
                            Ref: {movement.linkedOrderRef}
                          </div>
                        )}
                        <div className="truncate">{movement.notes || '—'}</div>
                      </td>
                      <td className="py-3.5 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => {
                              setEditingMovement(movement);
                              setMovementModalOpen(true);
                            }}
                            aria-label={`Edit movement for ${asset.primary}`}
                            className="p-2 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-lg"
                          >
                            <Pencil className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              void confirmDelete({
                                entryType: `${activeTabMeta.singular} Movement`,
                                itemName: `${asset.primary} · ${movement.movementType} (${movement.date})`,
                              }).then((confirmed) => {
                                if (confirmed) void onDeleteMovement(movement.id);
                              });
                            }}
                            aria-label={`Delete movement for ${asset.primary}`}
                            title="Delete movement"
                            className="p-2 text-slate-500 hover:text-red-700 hover:bg-red-50 rounded-lg"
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

      {movementModalOpen && (
        <TruckMovementModal
          editing={editingMovement}
          defaultAssetType={activeSection}
          trucks={sortedTrucks}
          trailers={sortedTrailers}
          tanks={sortedTanks}
          workshops={sortedWorkshops}
          movementTypes={sortedTypes}
          onClose={() => {
            setMovementModalOpen(false);
            setEditingMovement(null);
          }}
          onSubmit={onSaveMovement}
          onDelete={onDeleteMovement}
        />
      )}

      {typesModalOpen && (
        <MovementTypesModal
          movementTypes={sortedTypes}
          isAdmin={isAdmin}
          onClose={() => setTypesModalOpen(false)}
          onSaveType={onSaveMovementType}
          onDeleteType={onDeleteMovementType}
        />
      )}
    </div>
  );
}

const LEGACY_WORKSHOP_OPTION = '__legacy_workshop__';
const PUSPAKOM_TG_LANGSAT_OPTION = '__puspakom_tg_langsat__';

export interface TruckMovementModalProps {
  editing: TruckMovement | null;
  defaultAssetType: MovementAssetType;
  initialDate?: string;
  initialMovementType?: string;
  initialTruckId?: string;
  initialTrailerId?: string;
  initialTankId?: string;
  allowAssetTypeSwitch?: boolean;
  trucks: Truck[];
  trailers: Trailer[];
  tanks: Tank[];
  workshops: Workshop[];
  movementTypes: TruckMovementType[];
  onClose: () => void;
  onSubmit: (
    input: Omit<TruckMovement, 'id' | 'ownerId'> & { id?: string }
  ) => Promise<void>;
  onDelete?: (movementId: string) => Promise<void>;
}

export function TruckMovementModal({
  editing,
  defaultAssetType,
  initialDate,
  initialMovementType,
  initialTruckId,
  initialTrailerId,
  initialTankId,
  allowAssetTypeSwitch = false,
  trucks,
  trailers,
  tanks,
  workshops,
  movementTypes,
  onClose,
  onSubmit,
  onDelete,
}: TruckMovementModalProps) {
  const confirmDelete = useConfirmDelete();
  const [assetType, setAssetType] = useState<MovementAssetType>(() =>
    editing ? getMovementAssetType(editing) : defaultAssetType
  );
  const assetLabel =
    assetType === 'truck' ? 'Truck' : assetType === 'trailer' ? 'Trailer' : 'Tank';

  const [truckId, setTruckId] = useState(() => {
    if (editing?.truckId) return editing.truckId;
    if (initialTruckId && trucks.some((t) => t.id === initialTruckId)) return initialTruckId;
    if (initialTrailerId) {
      const trl = trailers.find((r) => r.id === initialTrailerId);
      if (trl?.mainTruckId && trucks.some((t) => t.id === trl.mainTruckId)) return trl.mainTruckId;
    }
    return trucks[0]?.id ?? '';
  });
  const [trailerId, setTrailerId] = useState(() => {
    if (editing?.trailerId) return editing.trailerId;
    if (initialTrailerId && trailers.some((r) => r.id === initialTrailerId)) return initialTrailerId;
    if (initialTruckId) {
      const linked = trailers.find((r) => r.mainTruckId === initialTruckId);
      if (linked) return linked.id;
    }
    return trailers[0]?.id ?? '';
  });
  const [tankId, setTankId] = useState(() => {
    if (editing?.tankId) return editing.tankId;
    if (initialTankId && tanks.some((k) => k.id === initialTankId)) return initialTankId;
    return tanks[0]?.id ?? '';
  });

  const handleAssetTypeSwitch = (nextType: MovementAssetType) => {
    setAssetType(nextType);
    if (nextType === 'truck') {
      if (!truckId || !trucks.some((t) => t.id === truckId)) {
        const linkedTruck = trailers.find((r) => r.id === trailerId)?.mainTruckId;
        setTruckId(
          (linkedTruck && trucks.some((t) => t.id === linkedTruck) ? linkedTruck : undefined) ??
            initialTruckId ??
            trucks[0]?.id ??
            ''
        );
      }
    } else if (nextType === 'trailer') {
      const coupledToCurrentTruck = truckId
        ? trailers.find((r) => r.mainTruckId === truckId)?.id
        : undefined;
      if (
        !trailerId ||
        !trailers.some((r) => r.id === trailerId) ||
        (assetType === 'truck' && coupledToCurrentTruck)
      ) {
        setTrailerId(coupledToCurrentTruck ?? initialTrailerId ?? trailers[0]?.id ?? '');
      }
    } else if (nextType === 'tank') {
      if (!tankId || !tanks.some((k) => k.id === tankId)) {
        setTankId(initialTankId ?? tanks[0]?.id ?? '');
      }
    }
  };

  const [date, setDate] = useState(editing?.date ?? initialDate ?? getTodayISO());
  const [time, setTime] = useState(editing?.time ?? '');
  const [movementType, setMovementType] = useState(
    editing?.movementType ?? initialMovementType ?? movementTypes[0]?.label ?? ''
  );

  const sortedWorkshops = useMemo(() => sortWorkshopsAlphabetically(workshops), [workshops]);
  const puspakomTgLangsatWorkshop = useMemo(
    () => findPuspakomTgLangsatWorkshop(sortedWorkshops),
    [sortedWorkshops]
  );
  const isPuspakom = isPuspakomMovementType(movementType);
  const availableWorkshops = useMemo(
    () => getAvailableWorkshopsForMovementType(sortedWorkshops, movementType),
    [sortedWorkshops, movementType]
  );

  const initialMatchedWorkshop = useMemo(() => {
    if (!editing) return null;
    if (editing.workshopId) {
      const byId = sortedWorkshops.find((w) => w.id === editing.workshopId);
      if (byId) return byId;
    }
    const cleanLoc = (editing.location || '').trim().toLowerCase();
    if (!cleanLoc) return null;
    return (
      sortedWorkshops.find(
        (w) =>
          w.name.trim().toLowerCase() === cleanLoc ||
          formatWorkshopDisplay(w).toLowerCase() === cleanLoc
      ) ?? null
    );
  }, [editing, sortedWorkshops]);

  const initialMovType = editing?.movementType ?? initialMovementType ?? movementTypes[0]?.label ?? '';
  const initialIsPuspakom = isPuspakomMovementType(initialMovType);

  const [selectedWorkshopValue, setSelectedWorkshopValue] = useState<string>(() => {
    if (initialIsPuspakom) {
      return puspakomTgLangsatWorkshop
        ? puspakomTgLangsatWorkshop.id
        : PUSPAKOM_TG_LANGSAT_OPTION;
    }
    if (initialMatchedWorkshop && !isPuspakomTgLangsatWorkshop(initialMatchedWorkshop)) {
      return initialMatchedWorkshop.id;
    }
    if (
      editing?.location?.trim() &&
      !(isPuspakomTgLangsatWorkshop({ name: editing.location, location: editing.location }))
    ) {
      return LEGACY_WORKSHOP_OPTION;
    }
    return '';
  });
  const [workshopId, setWorkshopId] = useState<string>(() => {
    if (initialIsPuspakom) return puspakomTgLangsatWorkshop?.id ?? '';
    if (initialMatchedWorkshop && !isPuspakomTgLangsatWorkshop(initialMatchedWorkshop)) {
      return initialMatchedWorkshop.id;
    }
    return '';
  });
  const [location, setLocation] = useState<string>(() => {
    if (initialIsPuspakom) {
      return puspakomTgLangsatWorkshop
        ? formatWorkshopDisplay(puspakomTgLangsatWorkshop)
        : PUSPAKOM_TG_LANGSAT_LABEL;
    }
    if (initialMatchedWorkshop && !isPuspakomTgLangsatWorkshop(initialMatchedWorkshop)) {
      return formatWorkshopDisplay(initialMatchedWorkshop);
    }
    if (
      editing?.location?.trim() &&
      !isPuspakomTgLangsatWorkshop({ name: editing.location, location: editing.location })
    ) {
      return editing.location;
    }
    return '';
  });

  const [outcome, setOutcome] = useState<TruckMovementOutcome>(editing?.outcome ?? 'planned');
  const [linkedOrderRef, setLinkedOrderRef] = useState(editing?.linkedOrderRef ?? '');
  const [notes, setNotes] = useState(editing?.notes ?? '');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleMovementTypeChange = (nextType: string) => {
    setMovementType(nextType);
    if (isPuspakomMovementType(nextType)) {
      if (puspakomTgLangsatWorkshop) {
        setSelectedWorkshopValue(puspakomTgLangsatWorkshop.id);
        setWorkshopId(puspakomTgLangsatWorkshop.id);
        setLocation(formatWorkshopDisplay(puspakomTgLangsatWorkshop));
      } else {
        setSelectedWorkshopValue(PUSPAKOM_TG_LANGSAT_OPTION);
        setWorkshopId('');
        setLocation(PUSPAKOM_TG_LANGSAT_LABEL);
      }
      return;
    }
    const chosen = sortedWorkshops.find((w) => w.id === selectedWorkshopValue);
    if (
      selectedWorkshopValue === PUSPAKOM_TG_LANGSAT_OPTION ||
      (chosen && isPuspakomTgLangsatWorkshop(chosen)) ||
      isPuspakomTgLangsatWorkshop({ name: location, location })
    ) {
      setSelectedWorkshopValue('');
      setWorkshopId('');
      setLocation('');
    }
  };

  const handleWorkshopChange = (nextVal: string) => {
    if (isPuspakom) return;
    setSelectedWorkshopValue(nextVal);
    if (!nextVal) {
      setWorkshopId('');
      setLocation('');
      return;
    }
    if (nextVal === LEGACY_WORKSHOP_OPTION && editing) {
      setWorkshopId(editing.workshopId ?? '');
      setLocation(editing.location ?? '');
      return;
    }
    const chosen = availableWorkshops.find((w) => w.id === nextVal);
    if (chosen) {
      setWorkshopId(chosen.id);
      setLocation(formatWorkshopDisplay(chosen));
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (assetType === 'truck' && !truckId) {
      setError('Select a truck.');
      return;
    }
    if (assetType === 'trailer' && !trailerId) {
      setError('Select a trailer.');
      return;
    }
    if (assetType === 'tank' && !tankId) {
      setError('Select a tank.');
      return;
    }
    if (!date) {
      setError('Select a date.');
      return;
    }
    if (!movementType.trim()) {
      setError('Select or enter a movement type.');
      return;
    }
    setSaving(true);
    try {
      await onSubmit({
        id: editing?.id,
        assetType,
        truckId: assetType === 'truck' ? truckId : '',
        trailerId: assetType === 'trailer' ? trailerId : undefined,
        tankId: assetType === 'tank' ? tankId : undefined,
        workshopId: workshopId || undefined,
        date,
        time: time.trim(),
        movementType: movementType.trim(),
        location: location.trim(),
        outcome,
        linkedOrderRef: linkedOrderRef.trim(),
        notes: notes.trim(),
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : `Unable to save ${assetLabel.toLowerCase()} movement.`);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[90] flex items-center justify-center p-4 bg-slate-900/50"
      role="dialog"
      aria-modal="true"
      aria-labelledby="movement-modal-title"
    >
      <form
        onSubmit={(e) => void handleSubmit(e)}
        className="bg-white rounded-2xl border border-slate-200 max-w-2xl w-full shadow-xl overflow-hidden flex flex-col max-h-[90vh]"
      >
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
          <h2 id="movement-modal-title" className="text-base font-bold text-slate-900">
            {editing ? `Edit ${assetLabel} Movement` : `Log ${assetLabel} Movement`}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="p-2 text-slate-500 hover:text-slate-900 rounded-lg"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-6 space-y-4 overflow-y-auto">
          {error && (
            <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-xs text-red-800 flex items-start gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          {allowAssetTypeSwitch && (
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-semibold text-slate-700">Asset:</span>
              <div className="inline-flex rounded-lg border border-slate-200 bg-slate-100 p-0.5 text-xs">
                <button
                  type="button"
                  onClick={() => handleAssetTypeSwitch('truck')}
                  className={`px-3 py-1 rounded-md font-semibold transition-colors ${
                    assetType === 'truck'
                      ? 'bg-[#132a52] text-white'
                      : 'text-slate-700 hover:text-slate-900'
                  }`}
                >
                  Truck
                </button>
                <button
                  type="button"
                  onClick={() => handleAssetTypeSwitch('trailer')}
                  className={`px-3 py-1 rounded-md font-semibold transition-colors ${
                    assetType === 'trailer'
                      ? 'bg-[#132a52] text-white'
                      : 'text-slate-700 hover:text-slate-900'
                  }`}
                >
                  Trailer
                </button>
                {assetType === 'tank' && (
                  <button
                    type="button"
                    onClick={() => handleAssetTypeSwitch('tank')}
                    className="px-3 py-1 rounded-md font-semibold bg-[#132a52] text-white"
                  >
                    Tank
                  </button>
                )}
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="mov-asset" className="block text-xs font-semibold text-slate-700 mb-1">
                {assetLabel}
                <RequiredMark />
              </label>
              {assetType === 'truck' && (
                <select
                  id="mov-asset"
                  value={truckId}
                  onChange={(e) => setTruckId(e.target.value)}
                  required
                  className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#132a52]"
                >
                  {trucks.map((truck) => (
                    <option key={truck.id} value={truck.id}>
                      {truck.unitCode
                        ? `${truck.unitCode} · ${truck.plateNumber}`
                        : `${truck.plateNumber} — ${truck.homeDepot}`}
                    </option>
                  ))}
                </select>
              )}
              {assetType === 'trailer' && (
                <select
                  id="mov-asset"
                  value={trailerId}
                  onChange={(e) => setTrailerId(e.target.value)}
                  required
                  className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#132a52]"
                >
                  {trailers.map((trailer) => (
                    <option key={trailer.id} value={trailer.id}>
                      {trailer.trailerCode} — {trailer.homeDepot}
                    </option>
                  ))}
                </select>
              )}
              {assetType === 'tank' && (
                <select
                  id="mov-asset"
                  value={tankId}
                  onChange={(e) => setTankId(e.target.value)}
                  required
                  className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#132a52]"
                >
                  {tanks.map((tank) => (
                    <option key={tank.id} value={tank.id}>
                      {tank.tankCode} ({tank.product})
                    </option>
                  ))}
                </select>
              )}
            </div>

            <div>
              <label htmlFor="mov-type" className="block text-xs font-semibold text-slate-700 mb-1">
                Movement Type
                <RequiredMark />
              </label>
              <select
                id="mov-type"
                value={movementType}
                onChange={(e) => handleMovementTypeChange(e.target.value)}
                required
                className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#132a52]"
              >
                <option value="">Select movement type</option>
                {movementTypes.map((t) => (
                  <option key={t.id} value={t.label}>
                    {t.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label htmlFor="mov-date" className="block text-xs font-semibold text-slate-700 mb-1">
                Date
                <RequiredMark />
              </label>
              <input
                id="mov-date"
                type="date"
                required
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#132a52]"
              />
            </div>

            {/puspakom|insp|jpj/i.test(movementType) && (
              <div>
                <label htmlFor="mov-time" className="block text-xs font-semibold text-slate-700 mb-1">
                  Time
                </label>
                <input
                  id="mov-time"
                  type="time"
                  value={time}
                  onChange={(e) => setTime(e.target.value)}
                  className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#132a52]"
                />
              </div>
            )}

            <div>
              <label
                htmlFor="mov-outcome"
                className="block text-xs font-semibold text-slate-700 mb-1"
              >
                Outcome / Status
              </label>
              <select
                id="mov-outcome"
                value={outcome}
                onChange={(e) => setOutcome(e.target.value as TruckMovementOutcome)}
                className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#132a52]"
              >
                {TRUCK_MOVEMENT_OUTCOMES.map((o) => (
                  <option key={o} value={o}>
                    {TRUCK_MOVEMENT_OUTCOME_LABELS[o]}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label
                htmlFor="mov-workshop"
                className="block text-xs font-semibold text-slate-700 mb-1"
              >
                Workshop / Branch
              </label>
              <select
                id="mov-workshop"
                value={
                  isPuspakom
                    ? puspakomTgLangsatWorkshop
                      ? puspakomTgLangsatWorkshop.id
                      : PUSPAKOM_TG_LANGSAT_OPTION
                    : selectedWorkshopValue
                }
                disabled={isPuspakom}
                onChange={(e) => handleWorkshopChange(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#132a52] disabled:bg-slate-100 disabled:text-slate-600 disabled:cursor-not-allowed"
              >
                {isPuspakom ? (
                  <option
                    value={
                      puspakomTgLangsatWorkshop
                        ? puspakomTgLangsatWorkshop.id
                        : PUSPAKOM_TG_LANGSAT_OPTION
                    }
                  >
                    {puspakomTgLangsatWorkshop
                      ? formatWorkshopDisplay(puspakomTgLangsatWorkshop)
                      : PUSPAKOM_TG_LANGSAT_LABEL}
                  </option>
                ) : (
                  <>
                    <option value="">None / Not specified</option>
                    {editing &&
                      !initialMatchedWorkshop &&
                      editing.location.trim() &&
                      !isPuspakomTgLangsatWorkshop({
                        name: editing.location,
                        location: editing.location,
                      }) && (
                        <option value={LEGACY_WORKSHOP_OPTION}>{editing.location}</option>
                      )}
                    {availableWorkshops.map((w) => (
                      <option key={w.id} value={w.id}>
                        {formatWorkshopDisplay(w)}
                      </option>
                    ))}
                  </>
                )}
              </select>
            </div>

            <div>
              <label htmlFor="mov-ref" className="block text-xs font-semibold text-slate-700 mb-1">
                Linked Order / Job Ref
              </label>
              <input
                id="mov-ref"
                type="text"
                maxLength={FIELD_LIMITS.orderRefMax}
                value={linkedOrderRef}
                onChange={(e) => setLinkedOrderRef(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#132a52]"
              />
            </div>
          </div>

          <div>
            <label htmlFor="mov-notes" className="block text-xs font-semibold text-slate-700 mb-1">
              Notes / Inspection Result Details
            </label>
            <textarea
              id="mov-notes"
              rows={3}
              maxLength={FIELD_LIMITS.notesMax}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#132a52]"
            />
          </div>
        </div>

        <div className="px-6 py-4 border-t border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-3">
          <div>
            {editing && onDelete && (
              <button
                type="button"
                disabled={saving}
                onClick={() => {
                  void (async () => {
                    const ok = await confirmDelete({
                      title: 'Delete Planned Inspection / Workshop?',
                      entryType: 'inspection / workshop',
                      itemName: `${editing.movementType} (${editing.date})`,
                      description:
                        'This removes the inspection or workshop entry from the calendar and fleet movement log.',
                      confirmLabel: 'Delete Entry',
                    });
                    if (!ok) return;
                    setSaving(true);
                    try {
                      await onDelete(editing.id);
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
              className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-5 py-2 text-sm font-medium text-white bg-[#132a52] rounded-lg hover:bg-[#0e1f3d] disabled:opacity-50"
            >
              {saving ? 'Saving...' : editing ? 'Save Changes' : 'Save Movement'}
            </button>
          </div>
        </div>
      </form>
    </div>
  );
}

interface MovementTypesModalProps {
  movementTypes: TruckMovementType[];
  isAdmin: boolean;
  onClose: () => void;
  onSaveType: (
    input: Omit<TruckMovementType, 'id' | 'ownerId'> & { id?: string }
  ) => Promise<void>;
  onDeleteType: (typeId: string) => Promise<void>;
}

function MovementTypesModal({
  movementTypes,
  isAdmin,
  onClose,
  onSaveType,
  onDeleteType,
}: MovementTypesModalProps) {
  const [editingId, setEditingId] = useState<string | null>(null);
  const [label, setLabel] = useState('');
  const [category, setCategory] = useState('Operations');
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const confirmDelete = useConfirmDelete();

  const resetForm = () => {
    setEditingId(null);
    setLabel('');
    setCategory('Operations');
    setNotes('');
    setError(null);
  };

  const startEdit = (item: TruckMovementType) => {
    setEditingId(item.id);
    setLabel(item.label);
    setCategory(item.category);
    setNotes(item.notes);
    setError(null);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!label.trim()) {
      setError('Movement type name is required.');
      return;
    }
    setSaving(true);
    try {
      await onSaveType({
        id: editingId ?? undefined,
        label: label.trim(),
        category: category.trim() || 'Operations',
        notes: notes.trim(),
      });
      resetForm();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save movement type.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[90] flex items-center justify-center p-4 bg-slate-900/50"
      role="dialog"
      aria-modal="true"
      aria-labelledby="movement-types-modal-title"
    >
      <div className="bg-white rounded-2xl border border-slate-200 max-w-3xl w-full shadow-xl overflow-hidden flex flex-col max-h-[90vh]">
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
          <div>
            <h2 id="movement-types-modal-title" className="text-base font-bold text-slate-900">
              Manage Movement Types
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Customize the list of movement purposes selectable when logging fleet movements.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="p-2 text-slate-500 hover:text-slate-900 rounded-lg"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-6 space-y-5 overflow-y-auto">
          <form
            onSubmit={(e) => void handleSave(e)}
            className="bg-slate-50 border border-slate-200 rounded-xl p-4 space-y-3"
          >
            <div className="text-xs font-semibold text-slate-800">
              {editingId ? 'Edit Movement Type' : 'Add Movement Type'}
            </div>
            {error && (
              <div className="p-2.5 bg-red-50 border border-red-200 rounded-lg text-xs text-red-800 flex items-start gap-2">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{error}</span>
              </div>
            )}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label
                  htmlFor="mvt-label"
                  className="block text-xs font-medium text-slate-700 mb-1"
                >
                  Type Name
                  <RequiredMark />
                </label>
                <input
                  id="mvt-label"
                  type="text"
                  required
                  maxLength={FIELD_LIMITS.movementTypeMax}
                  value={label}
                  onChange={(e) => setLabel(e.target.value)}
                  className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#132a52]"
                />
              </div>
              <div>
                <label
                  htmlFor="mvt-category"
                  className="block text-xs font-medium text-slate-700 mb-1"
                >
                  Category
                </label>
                <select
                  id="mvt-category"
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                  className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#132a52]"
                >
                  <option value="Maintenance">Maintenance</option>
                  <option value="Inspection">Inspection</option>
                  <option value="Operations">Operations</option>
                  <option value="Other">Other</option>
                </select>
              </div>
            </div>
            <div>
              <label htmlFor="mvt-notes" className="block text-xs font-medium text-slate-700 mb-1">
                Notes
              </label>
              <input
                id="mvt-notes"
                type="text"
                maxLength={FIELD_LIMITS.notesMax}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#132a52]"
              />
            </div>
            <div className="flex items-center justify-end gap-2">
              {editingId && (
                <button
                  type="button"
                  onClick={resetForm}
                  className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50"
                >
                  Cancel Edit
                </button>
              )}
              <button
                type="submit"
                disabled={saving}
                className="px-4 py-1.5 text-xs font-medium text-white bg-[#132a52] rounded-lg hover:bg-[#0e1f3d] disabled:opacity-50"
              >
                {saving ? 'Saving...' : editingId ? 'Update Type' : 'Add Type'}
              </button>
            </div>
          </form>

          <div className="border border-slate-200 rounded-xl divide-y divide-slate-200">
            {movementTypes.length === 0 ? (
              <div className="p-6 text-center text-xs text-slate-500">
                No movement types defined yet. Add one above.
              </div>
            ) : (
              movementTypes.map((item) => (
                <div
                  key={item.id}
                  className="px-4 py-3 flex items-center justify-between gap-3 hover:bg-slate-50/60"
                >
                  <div className="min-w-0">
                    <div className="text-sm font-semibold text-slate-900">
                      {item.label}{' '}
                      <span className="text-xs font-normal text-slate-500">· {item.category}</span>
                    </div>
                    {item.notes && (
                      <div className="text-xs text-slate-500 truncate">{item.notes}</div>
                    )}
                  </div>
                  <div className="inline-flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => startEdit(item)}
                      aria-label={`Edit ${item.label}`}
                      className="p-1.5 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-lg"
                    >
                      <Pencil className="w-4 h-4" />
                    </button>
                    {isAdmin && (
                      <button
                        type="button"
                        onClick={() => {
                          void confirmDelete({
                            entryType: 'Movement Type',
                            itemName: item.label,
                          }).then((confirmed) => {
                            if (confirmed) void onDeleteType(item.id);
                          });
                        }}
                        aria-label={`Delete ${item.label}`}
                        className="p-1.5 text-slate-500 hover:text-red-700 hover:bg-red-50 rounded-lg"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                </div>
              ))
            )}
          </div>
        </div>

        <div className="px-6 py-3.5 border-t border-slate-200 bg-slate-50 flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
}
