import React, { useEffect, useMemo, useState } from 'react';
import {
  Award,
  Check,
  Pencil,
  Plus,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import {
  CUSTOMER_SIC_CATALOG,
  EXPIRY_WARNING_DAYS,
  FIELD_LIMITS,
  normalizeSicKey,
  type CustomerSicSpec,
  type DriverRecordView,
  type SicTrainingDefinition,
  type Truck,
  type VehicleExpiryRecord,
} from '../types/logistics';
import {
  diffDaysISO,
  getDriverUnitCode,
  getExpiryHighlightLevel,
  getTodayISO,
  sortDriversByUnitCode,
} from '../utils/dispatchEngine';
import { BulkActionBar, useBulkSelection } from './BulkActionBar';
import { useConfirmDelete } from './ConfirmDeleteModal';
import { SortControl, compareValues, type SortDirection, type SortOption } from './SortControl';

type SicSortBy = 'label' | 'key' | 'dateType' | 'source' | 'notes';

const SIC_SORT_OPTIONS: SortOption<SicSortBy>[] = [
  { value: 'label', label: 'SIC Name' },
  { value: 'key', label: 'System Key' },
  { value: 'dateType', label: 'Date Basis' },
  { value: 'source', label: 'Source' },
  { value: 'notes', label: 'Notes' },
];

interface SicCatalogViewProps {
  sicCatalog: CustomerSicSpec[];
  sicTrainings: SicTrainingDefinition[];
  drivers: DriverRecordView[];
  trucks?: Truck[];
  vehicleExpiryRecords?: VehicleExpiryRecord[];
  onSaveSicTraining: (input: {
    id?: string;
    key: string;
    label: string;
    dateType: 'exp' | 'attd';
    notes?: string;
  }) => Promise<void>;
  onDeleteSicTraining: (sicId: string) => Promise<void>;
  onSaveDriverSicRecord: (
    driverId: string,
    trainings: Record<string, string>
  ) => Promise<void>;
}

export const SicCatalogView: React.FC<SicCatalogViewProps> = ({
  sicCatalog,
  sicTrainings,
  drivers,
  trucks = [],
  vehicleExpiryRecords = [],
  onSaveSicTraining,
  onDeleteSicTraining,
  onSaveDriverSicRecord,
}) => {
  const [activeSubTab, setActiveSubTab] = useState<'catalog' | 'dates'>('catalog');
  const [searchQuery, setSearchQuery] = useState('');
  const [sortBy, setSortBy] = useState<SicSortBy>('label');
  const [sortDir, setSortDir] = useState<SortDirection>('asc');
  const [modalOpen, setModalOpen] = useState(false);
  const [editingKey, setEditingKey] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | undefined>(undefined);
  const [label, setLabel] = useState('');
  const [sicKey, setSicKey] = useState('');
  const [dateType, setDateType] = useState<'exp' | 'attd'>('exp');
  const [notes, setNotes] = useState('');
  const [formError, setFormError] = useState('');
  const [saving, setSaving] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const [selectedDriverId, setSelectedDriverId] = useState<string>('');
  const [driverDrafts, setDriverDrafts] = useState<Record<string, Record<string, string>>>({});
  const [savingDriverId, setSavingDriverId] = useState<string | null>(null);
  const [savedDriverId, setSavedDriverId] = useState<string | null>(null);

  const today = getTodayISO();
  const builtInKeySet = useMemo(
    () => new Set(CUSTOMER_SIC_CATALOG.map((c) => c.key)),
    []
  );
  const customByKey = useMemo(
    () => new Map(sicTrainings.map((item) => [item.key, item])),
    [sicTrainings]
  );
  const confirmDelete = useConfirmDelete();
  const bulk = useBulkSelection<string>();
  const { pruneMissing } = bulk;

  useEffect(() => {
    pruneMissing(new Set(sicCatalog.map((item) => item.key)));
  }, [sicCatalog, pruneMissing]);

  const sortSicSpecs = useMemo(() => {
    const dir = sortDir === 'asc' ? 1 : -1;
    const getSourceLabel = (spec: CustomerSicSpec) => {
      const custom = customByKey.get(spec.key);
      const isBuiltIn = builtInKeySet.has(spec.key);
      return isBuiltIn ? (custom ? 'Default (Edited)' : 'Default') : 'Custom';
    };
    return (specs: CustomerSicSpec[]) =>
      [...specs].sort((a, b) => {
        let cmp = 0;
        switch (sortBy) {
          case 'label':
            cmp = compareValues(a.label, b.label);
            break;
          case 'key':
            cmp = compareValues(a.key, b.key);
            break;
          case 'dateType':
            cmp = compareValues(
              a.dateType === 'exp' ? 'Expiry Date' : 'Attendance Date',
              b.dateType === 'exp' ? 'Expiry Date' : 'Attendance Date'
            );
            break;
          case 'source':
            cmp = compareValues(getSourceLabel(a), getSourceLabel(b));
            break;
          case 'notes':
            cmp = compareValues(
              customByKey.get(a.key)?.notes ?? '',
              customByKey.get(b.key)?.notes ?? ''
            );
            break;
        }
        if (cmp === 0) cmp = compareValues(a.label, b.label);
        return cmp * dir;
      });
  }, [sortBy, sortDir, customByKey, builtInKeySet]);

  const sortedCatalog = useMemo(
    () => sortSicSpecs(sicCatalog),
    [sicCatalog, sortSicSpecs]
  );

  const filteredCatalog = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const matched = sicCatalog.filter((spec) => {
      if (!q) return true;
      const custom = customByKey.get(spec.key);
      return (
        spec.label.toLowerCase().includes(q) ||
        spec.key.toLowerCase().includes(q) ||
        (custom?.notes ?? '').toLowerCase().includes(q)
      );
    });
    return sortSicSpecs(matched);
  }, [sicCatalog, customByKey, searchQuery, sortSicSpecs]);

  const deletableVisibleIds = useMemo(
    () => filteredCatalog.map((spec) => spec.key),
    [filteredCatalog]
  );

  const handleBulkDelete = () => {
    const targets = filteredCatalog
      .map((spec) => ({ spec, custom: customByKey.get(spec.key) }))
      .filter((entry) => bulk.selectedIds.has(entry.spec.key));
    if (targets.length === 0) return;
    void confirmDelete({
      entryType: targets.length === 1 ? 'SIC Training' : 'SIC Trainings',
      itemName:
        targets.length === 1
          ? targets[0].spec.label
          : `${targets.length} selected SIC trainings`,
      description:
        'Selected SIC trainings will be removed from the SIC catalog and driver training editors.',
    }).then(async (confirmed) => {
      if (!confirmed) return;
      for (const item of targets) {
        await onDeleteSicTraining(item.custom?.id ?? item.spec.key);
      }
      bulk.clear();
    });
  };

  const sortedDrivers = useMemo(
    () => sortDriversByUnitCode(drivers, trucks, vehicleExpiryRecords),
    [drivers, trucks, vehicleExpiryRecords]
  );

  const activeDriver = useMemo(() => {
    if (selectedDriverId) {
      return sortedDrivers.find((d) => d.id === selectedDriverId) ?? sortedDrivers[0] ?? null;
    }
    return sortedDrivers[0] ?? null;
  }, [sortedDrivers, selectedDriverId]);

  const openAddModal = () => {
    setEditingKey(null);
    setEditingId(undefined);
    setLabel('');
    setSicKey('');
    setDateType('exp');
    setNotes('');
    setFormError('');
    setModalOpen(true);
  };

  const openEditModal = (spec: CustomerSicSpec) => {
    const custom = customByKey.get(spec.key);
    setEditingKey(spec.key);
    setEditingId(custom?.id);
    setLabel(spec.label);
    setSicKey(spec.key);
    setDateType(spec.dateType);
    setNotes(custom?.notes ?? '');
    setFormError('');
    setModalOpen(true);
  };

  const handleSaveCatalog = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanLabel = label.trim();
    const cleanKey = normalizeSicKey(sicKey || cleanLabel);
    if (!cleanLabel) {
      setFormError('Enter a SIC name.');
      return;
    }
    if (!cleanKey) {
      setFormError('Enter a valid key using letters, numbers, or underscores.');
      return;
    }
    setSaving(true);
    setFormError('');
    try {
      await onSaveSicTraining({
        id: editingId,
        key: editingKey ?? cleanKey,
        label: cleanLabel,
        dateType,
        notes,
      });
      setModalOpen(false);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Could not save SIC training.');
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteSpec = async (spec: CustomerSicSpec): Promise<boolean> => {
    const custom = customByKey.get(spec.key);
    const targetId = custom?.id ?? spec.key;
    const confirmed = await confirmDelete({
      entryType: 'SIC Training',
      itemName: spec.label,
      description:
        'This removes the SIC training from the catalog and driver training editors. You can re-add it anytime.',
    });
    if (!confirmed) return false;
    setDeletingId(spec.key);
    try {
      await onDeleteSicTraining(targetId);
      return true;
    } finally {
      setDeletingId(null);
    }
  };

  const getDraftTrainings = (driver: DriverRecordView): Record<string, string> => {
    return driverDrafts[driver.id] ?? driver.customerTrainings ?? {};
  };

  const handleDateChange = (driver: DriverRecordView, key: string, value: string) => {
    setSavedDriverId(null);
    setDriverDrafts((prev) => ({
      ...prev,
      [driver.id]: {
        ...(prev[driver.id] ?? driver.customerTrainings ?? {}),
        [key]: value,
      },
    }));
  };

  const handleSaveDriverDates = async (driver: DriverRecordView) => {
    const draft = getDraftTrainings(driver);
    setSavingDriverId(driver.id);
    setSavedDriverId(null);
    try {
      await onSaveDriverSicRecord(driver.id, draft);
      setSavedDriverId(driver.id);
    } finally {
      setSavingDriverId(null);
    }
  };

  const getCellTone = (dateTypeVal: 'exp' | 'attd', dateStr: string) => {
    if (!dateStr) return 'border-slate-200 bg-white text-slate-800';
    if (dateTypeVal === 'attd') return 'border-slate-200 bg-slate-50 text-slate-800';
    const daysLeft = diffDaysISO(today, dateStr);
    const level = getExpiryHighlightLevel(daysLeft, EXPIRY_WARNING_DAYS.default);
    if (level === 'red') return 'border-red-300 bg-red-50 text-red-900';
    if (level === 'yellow') return 'border-amber-300 bg-amber-50 text-amber-900';
    return 'border-emerald-200 bg-emerald-50/40 text-slate-800';
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 bg-white border border-slate-200 rounded-xl p-4">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-lg bg-slate-900 text-white flex items-center justify-center shrink-0">
            <Award className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              SIC Trainings Catalog & Date Editor
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Add or customize SIC trainings (expiry or attendance based). Changes sync immediately with the Driver Roster & SIC table and driver edit form.
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={openAddModal}
          className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-lg bg-slate-900 text-white text-xs font-medium hover:bg-slate-800 transition shrink-0"
        >
          <Plus className="w-4 h-4" />
          Add SIC Training
        </button>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex rounded-lg border border-slate-200 bg-white p-1">
          <button
            type="button"
            onClick={() => setActiveSubTab('catalog')}
            className={`px-3 py-1.5 rounded-md text-xs font-medium transition ${
              activeSubTab === 'catalog'
                ? 'bg-slate-900 text-white'
                : 'text-slate-600 hover:bg-slate-100'
            }`}
          >
            SIC Types ({sicCatalog.length})
          </button>
          <button
            type="button"
            onClick={() => setActiveSubTab('dates')}
            className={`px-3 py-1.5 rounded-md text-xs font-medium transition ${
              activeSubTab === 'dates'
                ? 'bg-slate-900 text-white'
                : 'text-slate-600 hover:bg-slate-100'
            }`}
          >
            Edit Driver SIC Dates ({drivers.length})
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
          {activeSubTab === 'catalog' && (
            <div className="relative flex-1 sm:flex-none sm:w-64">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                aria-label="Filter SIC trainings"
                className="w-full pl-8 pr-3 py-2 rounded-lg border border-slate-200 bg-white text-xs text-slate-800 focus:outline-none focus:ring-2 focus:ring-slate-900/10"
              />
            </div>
          )}
          <SortControl<SicSortBy>
            label="Sort SIC trainings"
            options={SIC_SORT_OPTIONS}
            sortBy={sortBy}
            sortDir={sortDir}
            onChangeSortBy={setSortBy}
            onToggleDir={() => setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'))}
          />
        </div>
      </div>

      {activeSubTab === 'catalog' ? (
        <div className="space-y-3">
          <BulkActionBar
            selectedCount={bulk.selectedCount}
            itemLabel="SIC entry"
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
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold">
                <tr>
                  <th className="pl-4 pr-2 py-3 w-10">
                    <input
                      type="checkbox"
                      aria-label="Select all deletable SIC trainings"
                      disabled={deletableVisibleIds.length === 0}
                      checked={bulk.allVisibleSelected(deletableVisibleIds)}
                      ref={(el) => {
                        if (el) el.indeterminate = bulk.someVisibleSelected(deletableVisibleIds);
                      }}
                      onChange={() => bulk.toggleAll(deletableVisibleIds)}
                      className="w-4 h-4 rounded border-slate-300 text-[#132a52] focus:ring-[#132a52] disabled:opacity-40"
                    />
                  </th>
                  <th className="px-4 py-3">SIC Name</th>
                  <th className="px-4 py-3">System Key</th>
                  <th className="px-4 py-3">Date Basis</th>
                  <th className="px-4 py-3">Source</th>
                  <th className="px-4 py-3">Notes</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredCatalog.map((spec) => {
                  const custom = customByKey.get(spec.key);
                  const isBuiltIn = builtInKeySet.has(spec.key);
                  const isSelected = bulk.isSelected(spec.key);
                  return (
                    <tr
                      key={spec.key}
                      className={isSelected ? 'bg-blue-50/60' : 'hover:bg-slate-50/70'}
                    >
                      <td className="pl-4 pr-2 py-3 w-10">
                        <input
                          type="checkbox"
                          aria-label={`Select SIC training ${spec.label}`}
                          checked={isSelected}
                          onChange={() => bulk.toggleOne(spec.key)}
                          className="w-4 h-4 rounded border-slate-300 text-[#132a52] focus:ring-[#132a52]"
                        />
                      </td>
                      <td className="px-4 py-3 font-medium text-slate-900">{spec.label}</td>
                      <td className="px-4 py-3 font-mono text-[11px] text-slate-600">
                        {spec.key}
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={`inline-flex px-2 py-0.5 rounded-full text-[11px] font-medium border ${
                            spec.dateType === 'exp'
                              ? 'bg-amber-50 text-amber-800 border-amber-200'
                              : 'bg-sky-50 text-sky-800 border-sky-200'
                          }`}
                        >
                          {spec.dateType === 'exp' ? 'Expiry Date' : 'Attendance Date'}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-slate-600">
                        {isBuiltIn ? (custom ? 'Default (Edited)' : 'Default') : 'Custom'}
                      </td>
                      <td className="px-4 py-3 text-slate-500 max-w-xs truncate">
                        {custom?.notes || '—'}
                      </td>
                      <td className="px-4 py-3 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => openEditModal(spec)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-slate-200 text-slate-700 hover:bg-slate-100 text-[11px] font-medium"
                          >
                            <Pencil className="w-3 h-3" />
                            Edit
                          </button>
                          <button
                            type="button"
                            disabled={deletingId === spec.key}
                            onClick={() => void handleDeleteSpec(spec)}
                            aria-label={`Delete SIC training ${spec.label}`}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-red-200 text-red-700 hover:bg-red-50 text-[11px] font-medium disabled:opacity-50"
                          >
                            <Trash2 className="w-3 h-3" />
                            Delete
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
                {filteredCatalog.length === 0 && (
                  <tr>
                    <td colSpan={7} className="px-4 py-10 text-center text-slate-500">
                      No SIC trainings match your search.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
        </div>
      ) : (
        <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
            <div className="w-full sm:w-80">
              <label className="block text-[11px] font-semibold uppercase tracking-wide text-slate-500 mb-1">
                Select Driver (Sorted by Lorry Unit Code)
              </label>
              <select
                value={activeDriver?.id ?? ''}
                onChange={(e) => {
                  setSelectedDriverId(e.target.value);
                  setSavedDriverId(null);
                }}
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900"
              >
                {sortedDrivers.map((d) => {
                  const uc = getDriverUnitCode(d, trucks, vehicleExpiryRecords);
                  return (
                    <option key={d.id} value={d.id}>
                      {uc ? `${uc} · ` : ''}{d.name} {d.staffNo ? `(${d.staffNo})` : ''} {d.dateJoined ? `· Joined ${d.dateJoined}` : ''}
                    </option>
                  );
                })}
              </select>
            </div>
            {activeDriver && (
              <button
                type="button"
                disabled={savingDriverId === activeDriver.id}
                onClick={() => void handleSaveDriverDates(activeDriver)}
                className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg bg-slate-900 text-white text-xs font-medium hover:bg-slate-800 disabled:opacity-50"
              >
                <Check className="w-4 h-4" />
                {savingDriverId === activeDriver.id
                  ? 'Saving...'
                  : savedDriverId === activeDriver.id
                  ? 'Saved'
                  : 'Save Driver SIC Dates'}
              </button>
            )}
          </div>

          {activeDriver ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {sortedCatalog.map((spec) => {
                const draft = getDraftTrainings(activeDriver);
                const val = draft[spec.key] ?? '';
                const daysLeft =
                  spec.dateType === 'exp' && val ? diffDaysISO(today, val) : null;
                return (
                  <div
                    key={spec.key}
                    className={`rounded-lg border p-3 ${getCellTone(spec.dateType, val)}`}
                  >
                    <div className="flex items-center justify-between gap-2 mb-1.5">
                      <span className="text-xs font-semibold text-slate-900 truncate">
                        {spec.label}
                      </span>
                      <span className="text-[10px] font-medium uppercase text-slate-500 shrink-0">
                        {spec.dateType === 'exp' ? 'Expiry' : 'Attd'}
                      </span>
                    </div>
                    <input
                      type="date"
                      value={val}
                      onChange={(e) => handleDateChange(activeDriver, spec.key, e.target.value)}
                      className="w-full rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-900"
                    />
                    {daysLeft !== null && (
                      <p
                        className={`text-[10px] font-medium mt-1 ${
                          daysLeft < 0
                            ? 'text-red-700'
                            : daysLeft <= EXPIRY_WARNING_DAYS.default / 2
                            ? 'text-red-700'
                            : daysLeft <= EXPIRY_WARNING_DAYS.default
                            ? 'text-amber-700'
                            : 'text-emerald-700'
                        }`}
                      >
                        {daysLeft < 0
                          ? `Expired ${Math.abs(daysLeft)}d ago`
                          : daysLeft === 0
                          ? 'Expires today'
                          : `${daysLeft}d left`}
                      </p>
                    )}
                  </div>
                );
              })}
            </div>
          ) : (
            <p className="text-xs text-slate-500 py-8 text-center">
              No drivers available yet.
            </p>
          )}
        </div>
      )}

      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="w-full max-w-2xl rounded-2xl bg-white shadow-xl border border-slate-200 overflow-hidden">
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200">
              <h3 className="text-base font-semibold text-slate-900">
                {editingKey ? 'Edit SIC Training' : 'Add New SIC Training'}
              </h3>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100"
                aria-label="Close modal"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleSaveCatalog} className="p-6 space-y-4">
              {formError && (
                <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
                  {formError}
                </div>
              )}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    SIC Display Name *
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={FIELD_LIMITS.sicLabelMax}
                    value={label}
                    onChange={(e) => {
                      setLabel(e.target.value);
                      if (!editingKey) {
                        setSicKey(normalizeSicKey(e.target.value));
                      }
                    }}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    System Key
                  </label>
                  <input
                    type="text"
                    maxLength={FIELD_LIMITS.sicKeyMax}
                    disabled={Boolean(editingKey)}
                    value={sicKey}
                    onChange={(e) => setSicKey(normalizeSicKey(e.target.value))}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono text-slate-900 disabled:bg-slate-100 disabled:text-slate-500"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Tracking Date Basis *
                </label>
                <div className="grid grid-cols-2 gap-3">
                  <button
                    type="button"
                    onClick={() => setDateType('exp')}
                    className={`rounded-lg border px-4 py-2.5 text-left transition ${
                      dateType === 'exp'
                        ? 'border-slate-900 bg-slate-900 text-white'
                        : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    <div className="text-xs font-semibold">Expiry Date</div>
                    <div
                      className={`text-[11px] mt-0.5 ${
                        dateType === 'exp' ? 'text-slate-300' : 'text-slate-500'
                      }`}
                    >
                      Flags expiring soon and expired alerts
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => setDateType('attd')}
                    className={`rounded-lg border px-4 py-2.5 text-left transition ${
                      dateType === 'attd'
                        ? 'border-slate-900 bg-slate-900 text-white'
                        : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    <div className="text-xs font-semibold">Attendance Date</div>
                    <div
                      className={`text-[11px] mt-0.5 ${
                        dateType === 'attd' ? 'text-slate-300' : 'text-slate-500'
                      }`}
                    >
                      Tracks date completed (no expiry warning)
                    </div>
                  </button>
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Notes
                </label>
                <textarea
                  rows={3}
                  maxLength={FIELD_LIMITS.notesMax}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900"
                />
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100">
                <div>
                  {editingKey && (
                    <button
                      type="button"
                      disabled={saving || deletingId === editingKey}
                      onClick={() => {
                        void (async () => {
                          const targetSpec = sicCatalog.find((s) => s.key === editingKey) ?? {
                            key: editingKey,
                            label: label || editingKey,
                            dateType,
                          };
                          const deleted = await handleDeleteSpec(targetSpec);
                          if (deleted) setModalOpen(false);
                        })();
                      }}
                      className="inline-flex items-center gap-1 px-3 py-2 rounded-lg border border-red-200 bg-red-50 text-xs font-medium text-red-700 hover:bg-red-100 disabled:opacity-50"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      Delete
                    </button>
                  )}
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setModalOpen(false)}
                    className="px-4 py-2 rounded-lg border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-50"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={saving}
                    className="px-4 py-2 rounded-lg bg-slate-900 text-white text-xs font-medium hover:bg-slate-800 disabled:opacity-50"
                  >
                    {saving ? 'Saving...' : editingKey ? 'Save Changes' : 'Add SIC Training'}
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
