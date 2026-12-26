import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  CalendarCheck,
  Database,
  Pencil,
  Plus,
  Search,
  ShieldAlert,
  Trash2,
  X,
} from 'lucide-react';
import {
  EMPTY_VEHICLE_EXPIRY_DATES,
  VEHICLE_EXPIRY_FIELDS,
  VEHICLE_EXPIRY_WARNING_DAYS,
  type Trailer,
  type Truck,
  type VehicleExpiryDates,
  type VehicleExpiryRecord,
} from '../types/logistics';
import {
  buildMergedVehicleExpiryRecords,
  diffDaysISO,
  formatShortDisplayDate,
  getExpiryHighlightLevel,
  getResolvedTruckUnitCode,
  getTodayISO,
  getVehicleExpiryNotices,
  normalizePlateKey,
  type VehicleExpiryNotice,
} from '../utils/dispatchEngine';
import { BulkActionBar, useBulkSelection } from './BulkActionBar';
import { useConfirmDelete } from './ConfirmDeleteModal';
import { SortControl, compareValues, type SortDirection, type SortOption } from './SortControl';

type ExpirySortKey = 'unitCode' | 'truckPlate' | 'trailerPlate' | 'soonest';

const EXPIRY_SORT_OPTIONS: SortOption<ExpirySortKey>[] = [
  { value: 'unitCode', label: 'Unit Code' },
  { value: 'truckPlate', label: 'Truck Plate' },
  { value: 'trailerPlate', label: 'Trailer Plate' },
  { value: 'soonest', label: 'Soonest Due' },
];

interface VehicleExpiryTabProps {
  records: VehicleExpiryRecord[];
  trucks?: Truck[];
  trailers?: Trailer[];
  onSaveRecord: (
    input: Omit<VehicleExpiryRecord, 'id' | 'ownerId'> & { id?: string }
  ) => Promise<void>;
  onDeleteRecord: (id: string) => Promise<void>;
  onSeedRecords?: () => Promise<number>;
}

function getDateCellStyle(isoDate: string | undefined, todayIso: string): {
  text: string;
  className: string;
  badge?: string;
  tone?: 'red' | 'yellow';
} {
  const clean = (isoDate || '').trim();
  if (!clean) {
    return { text: '—', className: 'text-slate-300' };
  }
  const days = diffDaysISO(todayIso, clean);
  if (days === null) {
    return { text: clean, className: 'text-slate-600' };
  }
  const level = getExpiryHighlightLevel(days, VEHICLE_EXPIRY_WARNING_DAYS);
  if (level === 'red') {
    return {
      text: formatShortDisplayDate(clean),
      className: 'text-red-900 bg-red-100 font-semibold rounded px-1.5 py-0.5',
      badge: days < 0 ? `${Math.abs(days)}d ago` : `${days}d`,
      tone: 'red',
    };
  }
  if (level === 'yellow') {
    return {
      text: formatShortDisplayDate(clean),
      className: 'text-yellow-900 bg-yellow-100 font-semibold rounded px-1.5 py-0.5',
      badge: `${days}d`,
      tone: 'yellow',
    };
  }
  return {
    text: formatShortDisplayDate(clean),
    className: 'text-slate-700',
  };
}

function getSoonestDays(record: VehicleExpiryRecord, todayIso: string): number {
  let min = Number.POSITIVE_INFINITY;
  const check = (plate: string, dates: VehicleExpiryDates) => {
    if (!plate.trim()) return;
    for (const f of VEHICLE_EXPIRY_FIELDS) {
      const val = (dates[f.key] || '').trim();
      if (!val) continue;
      const d = diffDaysISO(todayIso, val);
      if (d !== null && d < min) min = d;
    }
  };
  check(record.truckPlate, record.truckDates);
  check(record.trailerPlate, record.trailerDates);
  return Number.isFinite(min) ? min : 999999;
}

export function VehicleExpiryTab({
  records,
  trucks = [],
  trailers = [],
  onSaveRecord,
  onDeleteRecord,
  onSeedRecords,
}: VehicleExpiryTabProps) {
  const [filterMode, setFilterMode] = useState<'all' | 'expired' | 'due_soon'>('all');
  const [search, setSearch] = useState('');
  const [sortBy, setSortBy] = useState<ExpirySortKey>('unitCode');
  const [sortDir, setSortDir] = useState<SortDirection>('asc');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<VehicleExpiryRecord | null>(null);
  const [seeding, setSeeding] = useState(false);
  const confirmDelete = useConfirmDelete();
  const bulk = useBulkSelection<string>();
  const { pruneMissing } = bulk;

  useEffect(() => {
    pruneMissing(new Set(records.map((r) => r.id)));
  }, [records, pruneMissing]);

  const todayIso = useMemo(() => getTodayISO(), []);

  const mergedRecords = useMemo(
    () => buildMergedVehicleExpiryRecords(trucks, trailers, records),
    [trucks, trailers, records]
  );

  const allNotices = useMemo(() => {
    const collected: VehicleExpiryNotice[] = [];
    for (const rec of mergedRecords) {
      collected.push(...getVehicleExpiryNotices(rec, todayIso, VEHICLE_EXPIRY_WARNING_DAYS));
    }
    return collected.sort((a, b) => a.daysLeft - b.daysLeft);
  }, [mergedRecords, todayIso]);

  const noticesByRecord = useMemo(() => {
    const map = new Map<string, VehicleExpiryNotice[]>();
    for (const notice of allNotices) {
      const list = map.get(notice.recordId) ?? [];
      list.push(notice);
      map.set(notice.recordId, list);
    }
    return map;
  }, [allNotices]);

  const expiredUnitCount = useMemo(
    () =>
      mergedRecords.filter((r) =>
        (noticesByRecord.get(r.id) ?? []).some((n) => n.severity === 'expired')
      ).length,
    [mergedRecords, noticesByRecord]
  );

  const dueSoonUnitCount = useMemo(
    () =>
      mergedRecords.filter((r) =>
        (noticesByRecord.get(r.id) ?? []).some((n) => n.severity === 'warning')
      ).length,
    [mergedRecords, noticesByRecord]
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const mult = sortDir === 'asc' ? 1 : -1;
    return mergedRecords
      .filter((rec) => {
        const recNotices = noticesByRecord.get(rec.id) ?? [];
        if (filterMode === 'expired' && !recNotices.some((n) => n.severity === 'expired')) {
          return false;
        }
        if (filterMode === 'due_soon' && !recNotices.some((n) => n.severity === 'warning')) {
          return false;
        }
        if (!q) return true;
        return (
          rec.unitCode.toLowerCase().includes(q) ||
          rec.truckPlate.toLowerCase().includes(q) ||
          rec.trailerPlate.toLowerCase().includes(q) ||
          rec.notes.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => {
        if (sortBy === 'soonest') {
          return (getSoonestDays(a, todayIso) - getSoonestDays(b, todayIso)) * mult;
        }
        const cmp = compareValues(a[sortBy], b[sortBy]);
        if (cmp !== 0) return cmp * mult;
        return compareValues(a.truckPlate || a.trailerPlate, b.truckPlate || b.trailerPlate);
      });
  }, [mergedRecords, noticesByRecord, filterMode, search, sortBy, sortDir, todayIso]);

  const deletableVisibleIds = useMemo(
    () => filtered.filter((r) => !r.id.startsWith('trk_exp_')).map((r) => r.id),
    [filtered]
  );

  const handleBulkDelete = () => {
    const targets = filtered.filter(
      (r) => !r.id.startsWith('trk_exp_') && bulk.selectedIds.has(r.id)
    );
    if (targets.length === 0) return;
    void confirmDelete({
      entryType: targets.length === 1 ? 'Vehicle Expiry Record' : 'Vehicle Expiry Records',
      itemName:
        targets.length === 1
          ? [targets[0].unitCode, targets[0].truckPlate, targets[0].trailerPlate]
              .filter(Boolean)
              .join(' · ')
          : `${targets.length} selected expiry records`,
    }).then(async (confirmed) => {
      if (!confirmed) return;
      for (const item of targets) {
        await onDeleteRecord(item.id);
      }
      bulk.clear();
    });
  };

  const handleLoadInitial = async () => {
    if (!onSeedRecords) return;
    setSeeding(true);
    try {
      await onSeedRecords();
    } finally {
      setSeeding(false);
    }
  };

  return (
    <div className="space-y-4">

      <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-200/70 rounded-lg w-fit">
          {[
            { id: 'all', label: `All Units (${mergedRecords.length})` },
            { id: 'expired', label: `Expired (${expiredUnitCount})` },
            { id: 'due_soon', label: `Due ≤60d (${dueSoonUnitCount})` },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setFilterMode(tab.id as typeof filterMode)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                filterMode === tab.id
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="relative flex-1 sm:w-64">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              aria-label="Search vehicle expiry records"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full pl-9 pr-3 py-2 text-sm bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#132a52]"
            />
          </div>

          <SortControl
            label="Sort expiry records"
            options={EXPIRY_SORT_OPTIONS}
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
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-[#132a52] rounded-lg hover:bg-[#0e1f3d] whitespace-nowrap shrink-0"
          >
            <Plus className="w-4 h-4" />
            Add Expiry Record
          </button>
        </div>
      </div>

      <BulkActionBar
        selectedCount={bulk.selectedCount}
        itemLabel="expiry record"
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

      {mergedRecords.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl p-10 text-center space-y-3">
          <CalendarCheck className="w-8 h-8 text-slate-400 mx-auto" />
          <h3 className="text-base font-semibold text-slate-900">No vehicle expiry records yet</h3>
          <p className="text-sm text-slate-500 max-w-md mx-auto">
            Add truck and trailer expiry dates manually, or load the 21 initial SPC expiry records to enable 60-day reminders.
          </p>
          {onSeedRecords && (
            <div className="pt-1">
              <button
                type="button"
                disabled={seeding}
                onClick={() => void handleLoadInitial()}
                className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-[#132a52] rounded-lg hover:bg-[#0e1f3d] disabled:opacity-50"
              >
                <Database className="w-4 h-4" />
                {seeding ? 'Loading...' : 'Load SPC Expiry Records (21)'}
              </button>
            </div>
          )}
        </div>
      ) : filtered.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl p-10 text-center space-y-2">
          <h3 className="text-base font-semibold text-slate-900">No expiry records match this filter</h3>
          <p className="text-sm text-slate-500">Adjust the status filter or search text.</p>
        </div>
      ) : (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/80 text-xs font-semibold text-slate-600">
                  <th className="py-3 pl-3 pr-1 w-9">
                    <input
                      type="checkbox"
                      aria-label="Select all deletable expiry records"
                      disabled={deletableVisibleIds.length === 0}
                      checked={bulk.allVisibleSelected(deletableVisibleIds)}
                      ref={(el) => {
                        if (el) el.indeterminate = bulk.someVisibleSelected(deletableVisibleIds);
                      }}
                      onChange={() => bulk.toggleAll(deletableVisibleIds)}
                      className="w-4 h-4 rounded border-slate-300 text-[#132a52] focus:ring-[#132a52] disabled:opacity-40"
                    />
                  </th>
                  <th className="py-3 px-3 whitespace-nowrap">Unit</th>
                  <th className="py-3 px-3 whitespace-nowrap">Truck / Trailer</th>
                  <th className="py-3 px-3 whitespace-nowrap bg-slate-100/80">Malaysia Road Tax</th>
                  <th className="py-3 px-3 whitespace-nowrap bg-sky-50/60">Singapore Road Tax</th>
                  <th className="py-3 px-3 whitespace-nowrap bg-orange-50/40">Puspakom</th>
                  <th className="py-3 px-3 whitespace-nowrap bg-rose-50/40">Insurance</th>
                  <th className="py-3 px-3 whitespace-nowrap bg-emerald-50/40">LPKP</th>
                  <th className="py-3 px-3 whitespace-nowrap">Status</th>
                  <th className="py-3 px-3 text-right whitespace-nowrap">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 text-xs">
                {filtered.map((rec) => {
                  const notices = noticesByRecord.get(rec.id) ?? [];
                  const expiredCount = notices.filter((n) => n.severity === 'expired').length;
                  const redCount = notices.filter((n) => n.highlight === 'red').length;
                  const yellowCount = notices.filter((n) => n.highlight === 'yellow').length;
                  const isSynthetic = rec.id.startsWith('trk_exp_');
                  const hasTruck = Boolean(rec.truckPlate.trim());
                  const hasTrailer = Boolean(rec.trailerPlate.trim());

                  return (
                    <tr
                      key={rec.id}
                      className={`transition-colors align-top ${
                        bulk.isSelected(rec.id) ? 'bg-blue-50/60' : 'hover:bg-slate-50/60'
                      }`}
                    >
                      <td className="py-3 pl-3 pr-1 w-9">
                        {!isSynthetic && (
                          <input
                            type="checkbox"
                            aria-label={`Select expiry record ${rec.unitCode || rec.truckPlate || rec.trailerPlate}`}
                            checked={bulk.isSelected(rec.id)}
                            onChange={() => bulk.toggleOne(rec.id)}
                            className="w-4 h-4 rounded border-slate-300 text-[#132a52] focus:ring-[#132a52]"
                          />
                        )}
                      </td>
                      <td className="py-3 px-3 font-semibold text-slate-900 whitespace-nowrap">
                        {rec.unitCode || '—'}
                      </td>
                      <td className="py-3 px-3 whitespace-nowrap font-mono space-y-1">
                        {hasTruck && (
                          <div className="font-semibold text-slate-900">{rec.truckPlate}</div>
                        )}
                        {hasTrailer && (
                          <div className="text-slate-600">{rec.trailerPlate}</div>
                        )}
                      </td>

                      {VEHICLE_EXPIRY_FIELDS.map((field) => {
                        const truckCell = hasTruck
                          ? getDateCellStyle(rec.truckDates?.[field.key], todayIso)
                          : null;
                        const trailerCell = hasTrailer
                          ? getDateCellStyle(rec.trailerDates?.[field.key], todayIso)
                          : null;
                        return (
                          <td key={field.key} className="py-3 px-3 whitespace-nowrap font-mono tabular-nums space-y-1">
                            {truckCell && (
                              <div className="flex items-center gap-1.5">
                                <span className={truckCell.className}>{truckCell.text}</span>
                                {truckCell.badge && (
                                  <span
                                    className={`text-[10px] font-sans font-medium ${
                                      truckCell.tone === 'red' ? 'text-red-700' : 'text-yellow-800'
                                    }`}
                                  >
                                    {truckCell.badge}
                                  </span>
                                )}
                              </div>
                            )}
                            {trailerCell && (
                              <div className="flex items-center gap-1.5">
                                <span className={trailerCell.className}>{trailerCell.text}</span>
                                {trailerCell.badge && (
                                  <span
                                    className={`text-[10px] font-sans font-medium ${
                                      trailerCell.tone === 'red' ? 'text-red-700' : 'text-yellow-800'
                                    }`}
                                  >
                                    {trailerCell.badge}
                                  </span>
                                )}
                              </div>
                            )}
                          </td>
                        );
                      })}

                      <td className="py-3 px-3 whitespace-nowrap">
                        {redCount > 0 ? (
                          <span className="inline-flex items-center gap-1 text-red-700 font-semibold">
                            <ShieldAlert className="w-3.5 h-3.5" />
                            {expiredCount > 0 ? `${expiredCount} expired` : `${redCount} due ≤30d`}
                          </span>
                        ) : yellowCount > 0 ? (
                          <span className="inline-flex items-center gap-1 text-yellow-800 font-semibold">
                            <AlertTriangle className="w-3.5 h-3.5" />
                            {yellowCount} due 31–60d
                          </span>
                        ) : (
                          <span className="text-emerald-700 font-medium">OK</span>
                        )}
                      </td>

                      <td className="py-3 px-3 whitespace-nowrap text-right">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => {
                              setEditing(rec);
                              setModalOpen(true);
                            }}
                            aria-label={`Edit expiry record ${rec.unitCode || rec.truckPlate || rec.trailerPlate}`}
                            className="p-1.5 text-slate-500 hover:text-slate-900 rounded-lg"
                          >
                            <Pencil className="w-4 h-4" />
                          </button>
                          {!isSynthetic && (
                            <button
                              type="button"
                              onClick={() => {
                                void confirmDelete({
                                  entryType: 'Vehicle Expiry Record',
                                  itemName: [rec.unitCode, rec.truckPlate, rec.trailerPlate]
                                    .filter(Boolean)
                                    .join(' · '),
                                }).then((confirmed) => {
                                  if (confirmed) void onDeleteRecord(rec.id);
                                });
                              }}
                              aria-label={`Delete expiry record ${rec.unitCode || rec.truckPlate || rec.trailerPlate}`}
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
        <VehicleExpiryFormModal
          record={editing}
          trucks={trucks}
          trailers={trailers}
          existingRecords={mergedRecords}
          onClose={() => setModalOpen(false)}
          onSave={onSaveRecord}
        />
      )}
    </div>
  );
}

const LEGACY_EXPIRY_TRUCK = '__legacy_truck__';
const LEGACY_EXPIRY_TRAILER = '__legacy_trailer__';

function VehicleExpiryFormModal({
  record,
  trucks,
  trailers,
  existingRecords,
  onClose,
  onSave,
}: {
  record: VehicleExpiryRecord | null;
  trucks: Truck[];
  trailers: Trailer[];
  existingRecords: VehicleExpiryRecord[];
  onClose: () => void;
  onSave: (
    input: Omit<VehicleExpiryRecord, 'id' | 'ownerId'> & { id?: string }
  ) => Promise<void>;
}) {
  const sortedTruckOptions = useMemo(() => {
    return [...trucks].sort((a, b) => {
      const unitA = getResolvedTruckUnitCode(a, existingRecords);
      const unitB = getResolvedTruckUnitCode(b, existingRecords);
      const cmp = compareValues(unitA, unitB);
      if (cmp !== 0) return cmp;
      return compareValues(a.plateNumber, b.plateNumber);
    });
  }, [trucks, existingRecords]);

  const sortedTrailerOptions = useMemo(() => {
    return [...trailers].sort((a, b) => compareValues(a.trailerCode, b.trailerCode));
  }, [trailers]);

  const initialMatchedTruck = useMemo(() => {
    if (!record) return null;
    const plateKey = normalizePlateKey(record.truckPlate);
    return (
      sortedTruckOptions.find(
        (t) =>
          (record.truckId && t.id === record.truckId) ||
          (plateKey !== '' && normalizePlateKey(t.plateNumber) === plateKey)
      ) ?? null
    );
  }, [record, sortedTruckOptions]);

  const initialMatchedTrailer = useMemo(() => {
    if (!record?.trailerPlate?.trim()) return null;
    const plateKey = normalizePlateKey(record.trailerPlate);
    return (
      sortedTrailerOptions.find((tr) => normalizePlateKey(tr.trailerCode) === plateKey) ?? null
    );
  }, [record, sortedTrailerOptions]);

  const [selectedTruckValue, setSelectedTruckValue] = useState<string>(() => {
    if (initialMatchedTruck) return initialMatchedTruck.id;
    if (record?.truckPlate?.trim()) return LEGACY_EXPIRY_TRUCK;
    return '';
  });
  const [selectedTrailerValue, setSelectedTrailerValue] = useState<string>(() => {
    if (initialMatchedTrailer) return initialMatchedTrailer.id;
    if (record?.trailerPlate?.trim()) return LEGACY_EXPIRY_TRAILER;
    return '';
  });

  const [truckId, setTruckId] = useState<string | undefined>(
    initialMatchedTruck?.id ?? record?.truckId
  );
  const [unitCode, setUnitCode] = useState(
    initialMatchedTruck
      ? getResolvedTruckUnitCode(initialMatchedTruck, existingRecords) || (record?.unitCode ?? '')
      : (record?.unitCode ?? '')
  );
  const [truckPlate, setTruckPlate] = useState(
    initialMatchedTruck?.plateNumber ?? record?.truckPlate ?? ''
  );
  const [trailerPlate, setTrailerPlate] = useState(
    initialMatchedTrailer?.trailerCode ?? record?.trailerPlate ?? ''
  );
  const [truckDates, setTruckDates] = useState<VehicleExpiryDates>(
    record?.truckDates ? { ...record.truckDates } : { ...EMPTY_VEHICLE_EXPIRY_DATES }
  );
  const [trailerDates, setTrailerDates] = useState<VehicleExpiryDates>(
    record?.trailerDates ? { ...record.trailerDates } : { ...EMPTY_VEHICLE_EXPIRY_DATES }
  );
  const [notes, setNotes] = useState(record?.notes ?? '');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const handleTruckChange = (nextVal: string) => {
    setSelectedTruckValue(nextVal);
    if (!nextVal) {
      setTruckId(undefined);
      setTruckPlate('');
      setUnitCode('');
      return;
    }
    if (nextVal === LEGACY_EXPIRY_TRUCK && record) {
      setTruckId(record.truckId);
      setTruckPlate(record.truckPlate);
      setUnitCode(record.unitCode);
      return;
    }
    const chosen = sortedTruckOptions.find((t) => t.id === nextVal);
    if (chosen) {
      setTruckId(chosen.id);
      setTruckPlate(chosen.plateNumber);
      setUnitCode(
        getResolvedTruckUnitCode(chosen, existingRecords) ||
          (record &&
          normalizePlateKey(record.truckPlate) === normalizePlateKey(chosen.plateNumber)
            ? record.unitCode
            : '')
      );
      if (!record) {
        const coupled = sortedTrailerOptions.find((tr) => tr.mainTruckId === chosen.id);
        if (coupled) {
          setSelectedTrailerValue(coupled.id);
          setTrailerPlate(coupled.trailerCode);
        }
      }
    }
  };

  const handleTrailerChange = (nextVal: string) => {
    setSelectedTrailerValue(nextVal);
    if (!nextVal) {
      setTrailerPlate('');
      return;
    }
    if (nextVal === LEGACY_EXPIRY_TRAILER && record) {
      setTrailerPlate(record.trailerPlate);
      return;
    }
    const chosen = sortedTrailerOptions.find((tr) => tr.id === nextVal);
    if (chosen) {
      setTrailerPlate(chosen.trailerCode);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!truckPlate.trim() && !trailerPlate.trim()) {
      setError('Select at least an existing Prime Mover or Trailer from the database.');
      return;
    }

    setSaving(true);
    try {
      await onSave({
        id: record?.id,
        truckId,
        unitCode: unitCode.trim(),
        truckPlate: truckPlate.trim(),
        trailerPlate: trailerPlate.trim(),
        truckDates,
        trailerDates,
        notes: notes.trim(),
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save expiry record.');
    } finally {
      setSaving(false);
    }
  };

  const noUnitsInDb = sortedTruckOptions.length === 0 && sortedTrailerOptions.length === 0 && !record;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="vehicle-expiry-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50"
    >
      <div className="bg-white border border-slate-200 rounded-xl w-full max-w-4xl max-h-[90vh] flex flex-col">
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-3">
          <h2 id="vehicle-expiry-modal-title" className="text-lg font-semibold text-slate-900">
            {record
              ? `Edit Expiry Dates · ${record.unitCode || record.truckPlate || record.trailerPlate}`
              : 'Add Vehicle Expiry Record'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close vehicle expiry dialog"
            className="p-2 text-slate-400 hover:text-slate-700 rounded-lg"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={(e) => void handleSubmit(e)} className="p-6 space-y-5 overflow-y-auto">
          {noUnitsInDb && (
            <div className="flex items-start gap-2 p-3 bg-amber-50 border border-amber-200 rounded-lg text-sm text-amber-900">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>No prime movers or trailers in database yet — register vehicles first.</span>
            </div>
          )}
          {error && (
            <div className="flex items-start gap-2 p-3 bg-red-50 border border-red-200 rounded-lg text-sm text-red-800">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="vex-truck-plate" className="block text-xs font-medium text-slate-700 mb-1.5">
                Prime Mover
              </label>
              <select
                id="vex-truck-plate"
                value={selectedTruckValue}
                onChange={(e) => handleTruckChange(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#132a52]"
              >
                <option value="">None</option>
                {record && !initialMatchedTruck && record.truckPlate.trim() && (
                  <option value={LEGACY_EXPIRY_TRUCK}>
                    {record.truckPlate} (Not in Prime Movers DB)
                  </option>
                )}
                {sortedTruckOptions.map((truck) => {
                  const uc = getResolvedTruckUnitCode(truck, existingRecords);
                  return (
                    <option key={truck.id} value={truck.id}>
                      {uc ? `${uc} · ${truck.plateNumber}` : truck.plateNumber}
                    </option>
                  );
                })}
              </select>
            </div>
            <div>
              <label htmlFor="vex-trailer-plate" className="block text-xs font-medium text-slate-700 mb-1.5">
                Trailer
              </label>
              <select
                id="vex-trailer-plate"
                value={selectedTrailerValue}
                onChange={(e) => handleTrailerChange(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#132a52]"
              >
                <option value="">None</option>
                {record && !initialMatchedTrailer && record.trailerPlate.trim() && (
                  <option value={LEGACY_EXPIRY_TRAILER}>
                    {record.trailerPlate} (Not in Trailers DB)
                  </option>
                )}
                {sortedTrailerOptions.map((trailer) => (
                  <option key={trailer.id} value={trailer.id}>
                    {trailer.trailerCode}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            <fieldset className="border border-slate-200 rounded-lg p-4 space-y-3">
              <legend className="text-xs font-semibold text-slate-900 px-1">
                Truck Expiry Dates
              </legend>
              {VEHICLE_EXPIRY_FIELDS.map((field) => (
                <div key={`truck_${field.key}`}>
                  <label
                    htmlFor={`vex-trk-${field.key}`}
                    className="block text-xs font-medium text-slate-600 mb-1"
                  >
                    {field.label}
                  </label>
                  <input
                    id={`vex-trk-${field.key}`}
                    type="date"
                    value={truckDates[field.key]}
                    onChange={(e) =>
                      setTruckDates((prev) => ({ ...prev, [field.key]: e.target.value }))
                    }
                    className="w-full px-3 py-1.5 text-sm font-mono border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#132a52]"
                  />
                </div>
              ))}
            </fieldset>

            <fieldset className="border border-slate-200 rounded-lg p-4 space-y-3">
              <legend className="text-xs font-semibold text-slate-900 px-1">
                Trailer Expiry Dates
              </legend>
              {VEHICLE_EXPIRY_FIELDS.map((field) => (
                <div key={`trailer_${field.key}`}>
                  <label
                    htmlFor={`vex-trl-${field.key}`}
                    className="block text-xs font-medium text-slate-600 mb-1"
                  >
                    {field.label}
                  </label>
                  <input
                    id={`vex-trl-${field.key}`}
                    type="date"
                    value={trailerDates[field.key]}
                    onChange={(e) =>
                      setTrailerDates((prev) => ({ ...prev, [field.key]: e.target.value }))
                    }
                    className="w-full px-3 py-1.5 text-sm font-mono border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#132a52]"
                  />
                </div>
              ))}
            </fieldset>
          </div>

          <div>
            <label htmlFor="vex-notes" className="block text-xs font-medium text-slate-700 mb-1.5">
              Notes
            </label>
            <textarea
              id="vex-notes"
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#132a52]"
            />
          </div>

          <p className="text-xs text-slate-500">
            All 5 compliance expiry dates generate automatic reminders starting {VEHICLE_EXPIRY_WARNING_DAYS} days before the due date.
          </p>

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
              disabled={saving || noUnitsInDb}
              className="px-4 py-2 text-sm font-medium text-white bg-[#132a52] rounded-lg hover:bg-[#0e1f3d] disabled:opacity-50"
            >
              {saving ? 'Saving...' : 'Save Expiry Record'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
