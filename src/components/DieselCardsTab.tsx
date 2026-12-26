import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  CreditCard,
  Database,
  Eye,
  EyeOff,
  Pencil,
  Plus,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import type {
  DieselCard,
  DieselCardProvider,
  DriverRecordView,
  Truck,
  VehicleExpiryRecord,
} from '../types/logistics';
import {
  formatCardExpiry,
  getDriverUnitCode,
  getResolvedTruckUnitCode,
  normalizePlateKey,
  resolveDieselCardUnitCode,
  sortDriversByUnitCode,
} from '../utils/dispatchEngine';
import { BulkActionBar, useBulkSelection } from './BulkActionBar';
import { useConfirmDelete } from './ConfirmDeleteModal';
import { RequiredMark } from './RequiredMark';
import { SortControl, compareValues, type SortDirection, type SortOption } from './SortControl';

type DieselSortKey = 'unitCode' | 'provider' | 'vehiclePlate' | 'driverName' | 'expDate' | 'cardNo';

const DIESEL_SORT_OPTIONS: SortOption<DieselSortKey>[] = [
  { value: 'unitCode', label: 'Unit Code' },
  { value: 'provider', label: 'Provider' },
  { value: 'vehiclePlate', label: 'Vehicle Plate' },
  { value: 'driverName', label: 'Driver Name' },
  { value: 'expDate', label: 'Exp Date' },
  { value: 'cardNo', label: 'Card No.' },
];

interface DieselCardsTabProps {
  dieselCards: DieselCard[];
  drivers?: DriverRecordView[];
  trucks?: Truck[];
  vehicleExpiryRecords?: VehicleExpiryRecord[];
  onSaveDieselCard: (input: Omit<DieselCard, 'id' | 'ownerId'> & { id?: string }) => Promise<void>;
  onDeleteDieselCard: (id: string) => Promise<void>;
  onSeedDieselCards?: () => Promise<number>;
}

export function DieselCardsTab({
  dieselCards,
  drivers = [],
  trucks = [],
  vehicleExpiryRecords = [],
  onSaveDieselCard,
  onDeleteDieselCard,
  onSeedDieselCards,
}: DieselCardsTabProps) {
  const [providerFilter, setProviderFilter] = useState<'ALL' | DieselCardProvider>('ALL');
  const [search, setSearch] = useState('');
  const [sortBy, setSortBy] = useState<DieselSortKey>('provider');
  const [sortDir, setSortDir] = useState<SortDirection>('asc');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<DieselCard | null>(null);
  const [seeding, setSeeding] = useState(false);
  const [revealedPinIds, setRevealedPinIds] = useState<Set<string>>(() => new Set());
  const confirmDelete = useConfirmDelete();
  const bulk = useBulkSelection<string>();
  const { pruneMissing } = bulk;

  useEffect(() => {
    pruneMissing(new Set(dieselCards.map((c) => c.id)));
  }, [dieselCards, pruneMissing]);

  const togglePinVisibility = (cardId: string) => {
    setRevealedPinIds((prev) => {
      const next = new Set(prev);
      if (next.has(cardId)) {
        next.delete(cardId);
      } else {
        next.add(cardId);
      }
      return next;
    });
  };

  const petronCount = useMemo(
    () => dieselCards.filter((c) => c.provider === 'PETRON').length,
    [dieselCards]
  );
  const shellCount = useMemo(
    () => dieselCards.filter((c) => c.provider === 'SHELL').length,
    [dieselCards]
  );

  const unitCodeByCardId = useMemo(() => {
    const map = new Map<string, string>();
    for (const card of dieselCards) {
      map.set(card.id, resolveDieselCardUnitCode(card, trucks, vehicleExpiryRecords));
    }
    return map;
  }, [dieselCards, trucks, vehicleExpiryRecords]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const mult = sortDir === 'asc' ? 1 : -1;
    return dieselCards
      .filter((card) => {
        if (providerFilter !== 'ALL' && card.provider !== providerFilter) return false;
        if (!q) return true;
        const unitCode = (unitCodeByCardId.get(card.id) ?? '').toLowerCase();
        return (
          unitCode.includes(q) ||
          card.vehiclePlate.toLowerCase().includes(q) ||
          card.cardNo.toLowerCase().includes(q) ||
          card.driverName.toLowerCase().includes(q) ||
          card.remark.toLowerCase().includes(q) ||
          card.provider.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => {
        const valA = sortBy === 'unitCode' ? (unitCodeByCardId.get(a.id) ?? '') : a[sortBy];
        const valB = sortBy === 'unitCode' ? (unitCodeByCardId.get(b.id) ?? '') : b[sortBy];
        const cmp = compareValues(valA, valB);
        if (cmp !== 0) return cmp * mult;
        const provCmp = compareValues(a.provider, b.provider);
        if (provCmp !== 0) return provCmp;
        return compareValues(a.vehiclePlate, b.vehiclePlate);
      });
  }, [dieselCards, providerFilter, search, sortBy, sortDir, unitCodeByCardId]);

  const visibleIds = useMemo(() => filtered.map((c) => c.id), [filtered]);
  const handleBulkDelete = () => {
    const targets = filtered.filter((c) => bulk.selectedIds.has(c.id));
    if (targets.length === 0) return;
    void confirmDelete({
      entryType: targets.length === 1 ? 'Diesel Card' : 'Diesel Cards',
      itemName:
        targets.length === 1
          ? `${targets[0].provider} · ${targets[0].vehiclePlate}`
          : `${targets.length} selected diesel cards`,
    }).then(async (confirmed) => {
      if (!confirmed) return;
      for (const item of targets) {
        await onDeleteDieselCard(item.id);
      }
      bulk.clear();
    });
  };

  const handleLoadInitial = async () => {
    if (!onSeedDieselCards) return;
    setSeeding(true);
    try {
      await onSeedDieselCards();
    } finally {
      setSeeding(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-200/70 rounded-lg w-fit">
          {[
            { id: 'ALL', label: `All (${dieselCards.length})` },
            { id: 'PETRON', label: `PETRON (${petronCount})` },
            { id: 'SHELL', label: `SHELL (${shellCount})` },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setProviderFilter(tab.id as 'ALL' | DieselCardProvider)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                providerFilter === tab.id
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
              aria-label="Search diesel cards"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full pl-9 pr-3 py-2 text-sm bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#132a52]"
            />
          </div>

          <SortControl
            label="Sort diesel cards"
            options={DIESEL_SORT_OPTIONS}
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
            Add Diesel Card
          </button>
        </div>
      </div>

      <BulkActionBar
        selectedCount={bulk.selectedCount}
        itemLabel="diesel card"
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

      {dieselCards.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl p-10 text-center space-y-3">
          <CreditCard className="w-8 h-8 text-slate-400 mx-auto" />
          <h3 className="text-base font-semibold text-slate-900">No diesel cards recorded yet</h3>
          <p className="text-sm text-slate-500 max-w-md mx-auto">
            Add PETRON or SHELL fuel cards manually, or load the 42 initial SPC fleet diesel card records into the database.
          </p>
          <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
            {onSeedDieselCards && (
              <button
                type="button"
                disabled={seeding}
                onClick={() => void handleLoadInitial()}
                className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-[#132a52] rounded-lg hover:bg-[#0e1f3d] disabled:opacity-50"
              >
                <Database className="w-4 h-4" />
                {seeding ? 'Loading...' : 'Load SPC Diesel Cards (42)'}
              </button>
            )}
          </div>
        </div>
      ) : filtered.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl p-10 text-center space-y-2">
          <h3 className="text-base font-semibold text-slate-900">No diesel cards match this filter</h3>
          <p className="text-sm text-slate-500">Adjust the provider filter or search text.</p>
        </div>
      ) : (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/80 text-xs font-semibold text-slate-600">
                  <th className="py-3 pl-4 pr-2 w-10">
                    <input
                      type="checkbox"
                      aria-label="Select all visible diesel cards"
                      checked={bulk.allVisibleSelected(visibleIds)}
                      ref={(el) => {
                        if (el) el.indeterminate = bulk.someVisibleSelected(visibleIds);
                      }}
                      onChange={() => bulk.toggleAll(visibleIds)}
                      className="w-4 h-4 rounded border-slate-300 text-[#132a52] focus:ring-[#132a52]"
                    />
                  </th>
                  <th className="py-3 px-4">Unit Code</th>
                  <th className="py-3 px-4">Provider</th>
                  <th className="py-3 px-4">Vehicle Plate</th>
                  <th className="py-3 px-4">Card No.</th>
                  <th className="py-3 px-4">PIN No.</th>
                  <th className="py-3 px-4">Exp Date</th>
                  <th className="py-3 px-4">Driver Name</th>
                  <th className="py-3 px-4">Remark</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 text-sm">
                {filtered.map((card) => {
                  const isPetron = card.provider === 'PETRON';
                  const resolvedUnitCode = unitCodeByCardId.get(card.id) || '';
                  return (
                    <tr
                      key={card.id}
                      className={`transition-colors ${
                        bulk.isSelected(card.id)
                          ? 'bg-blue-50/60'
                          : isPetron
                          ? 'hover:bg-orange-50/40'
                          : 'hover:bg-yellow-50/40'
                      }`}
                    >
                      <td className="py-3 pl-4 pr-2 w-10">
                        <input
                          type="checkbox"
                          aria-label={`Select ${card.provider} card ${card.vehiclePlate}`}
                          checked={bulk.isSelected(card.id)}
                          onChange={() => bulk.toggleOne(card.id)}
                          className="w-4 h-4 rounded border-slate-300 text-[#132a52] focus:ring-[#132a52]"
                        />
                      </td>
                      <td className="py-3 px-4 font-mono text-xs font-semibold text-slate-700 whitespace-nowrap">
                        {resolvedUnitCode || '—'}
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <span
                          className={`inline-flex items-center px-2 py-0.5 text-[11px] font-bold tracking-wide rounded border ${
                            isPetron
                              ? 'bg-orange-50 text-orange-900 border-orange-200'
                              : 'bg-yellow-50 text-yellow-900 border-yellow-300'
                          }`}
                        >
                          {card.provider}
                        </span>
                      </td>
                      <td className="py-3 px-4 font-mono font-semibold text-slate-900 whitespace-nowrap">
                        {card.vehiclePlate}
                      </td>
                      <td className="py-3 px-4 font-mono text-xs text-slate-700 tabular-nums whitespace-nowrap">
                        {card.cardNo || '—'}
                      </td>
                      <td className="py-3 px-4 font-mono text-xs text-slate-700 tabular-nums whitespace-nowrap">
                        {card.pinNo ? (
                          <div className="inline-flex items-center gap-1.5">
                            <span>
                              {revealedPinIds.has(card.id) ? card.pinNo : '••••'}
                            </span>
                            <button
                              type="button"
                              onClick={() => togglePinVisibility(card.id)}
                              aria-label={revealedPinIds.has(card.id) ? 'Hide PIN' : 'Show PIN'}
                              className="p-0.5 text-slate-400 hover:text-slate-700 rounded"
                            >
                              {revealedPinIds.has(card.id) ? (
                                <EyeOff className="w-3.5 h-3.5" />
                              ) : (
                                <Eye className="w-3.5 h-3.5" />
                              )}
                            </button>
                          </div>
                        ) : (
                          '—'
                        )}
                      </td>
                      <td className="py-3 px-4 font-mono text-xs text-slate-700 tabular-nums whitespace-nowrap">
                        {formatCardExpiry(card.expDate)}
                      </td>
                      <td className="py-3 px-4 text-xs font-medium text-slate-800 whitespace-nowrap">
                        {card.driverName || '—'}
                      </td>
                      <td className="py-3 px-4 text-xs text-slate-600 max-w-xs truncate">
                        {card.remark || '—'}
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap text-right">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => {
                              setEditing(card);
                              setModalOpen(true);
                            }}
                            aria-label={`Edit ${card.provider} card ${card.vehiclePlate}`}
                            className="p-1.5 text-slate-500 hover:text-slate-900 rounded-lg"
                          >
                            <Pencil className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              void confirmDelete({
                                entryType: 'Diesel Card',
                                itemName: `${card.provider} · ${card.vehiclePlate}`,
                              }).then((confirmed) => {
                                if (confirmed) void onDeleteDieselCard(card.id);
                              });
                            }}
                            aria-label={`Delete ${card.provider} card ${card.vehiclePlate}`}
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
        <DieselCardFormModal
          card={editing}
          drivers={drivers}
          trucks={trucks}
          vehicleExpiryRecords={vehicleExpiryRecords}
          defaultProvider={providerFilter === 'SHELL' ? 'SHELL' : 'PETRON'}
          onClose={() => setModalOpen(false)}
          onSave={onSaveDieselCard}
        />
      )}
    </div>
  );
}

const LEGACY_TRUCK_OPTION = '__legacy__';

function DieselCardFormModal({
  card,
  drivers,
  trucks,
  vehicleExpiryRecords,
  defaultProvider,
  onClose,
  onSave,
}: {
  card: DieselCard | null;
  drivers: DriverRecordView[];
  trucks: Truck[];
  vehicleExpiryRecords: VehicleExpiryRecord[];
  defaultProvider: DieselCardProvider;
  onClose: () => void;
  onSave: (input: Omit<DieselCard, 'id' | 'ownerId'> & { id?: string }) => Promise<void>;
}) {
  const sortedTruckOptions = useMemo(() => {
    return [...trucks].sort((a, b) => {
      const unitA = getResolvedTruckUnitCode(a, vehicleExpiryRecords);
      const unitB = getResolvedTruckUnitCode(b, vehicleExpiryRecords);
      const cmp = compareValues(unitA, unitB);
      if (cmp !== 0) return cmp;
      return compareValues(a.plateNumber, b.plateNumber);
    });
  }, [trucks, vehicleExpiryRecords]);

  const initialMatchedTruck = useMemo(() => {
    if (!card?.vehiclePlate?.trim()) return null;
    const key = normalizePlateKey(card.vehiclePlate);
    return sortedTruckOptions.find((t) => normalizePlateKey(t.plateNumber) === key) ?? null;
  }, [card, sortedTruckOptions]);

  const initialUnitCode = card
    ? resolveDieselCardUnitCode(card, trucks, vehicleExpiryRecords)
    : '';
  const [selectedTruckValue, setSelectedTruckValue] = useState<string>(() => {
    if (initialMatchedTruck) return initialMatchedTruck.id;
    if (card?.vehiclePlate?.trim()) return LEGACY_TRUCK_OPTION;
    return '';
  });
  const [unitCode, setUnitCode] = useState(initialUnitCode);
  const [provider, setProvider] = useState<DieselCardProvider>(card?.provider ?? defaultProvider);
  const [vehiclePlate, setVehiclePlate] = useState(
    initialMatchedTruck?.plateNumber ?? card?.vehiclePlate ?? ''
  );
  const [cardNo, setCardNo] = useState(card?.cardNo ?? '');
  const [pinNo, setPinNo] = useState(card?.pinNo ?? '');
  const [expDate, setExpDate] = useState(card?.expDate ?? '');
  const [driverName, setDriverName] = useState(card?.driverName ?? '');
  const [remark, setRemark] = useState(card?.remark ?? '');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const sortedDriverOptions = useMemo(() => {
    return sortDriversByUnitCode(
      drivers.filter((d) => Boolean(d.name?.trim())),
      trucks,
      vehicleExpiryRecords
    );
  }, [drivers, trucks, vehicleExpiryRecords]);

  const hasLegacyDriverOption = useMemo(() => {
    const clean = driverName.trim();
    if (!clean || clean.toUpperCase() === 'SPARE') return false;
    return !sortedDriverOptions.some((d) => d.name.trim() === clean);
  }, [driverName, sortedDriverOptions]);

  const handleTruckSelection = (nextVal: string) => {
    setSelectedTruckValue(nextVal);
    if (!nextVal) {
      setVehiclePlate('');
      setUnitCode('');
      return;
    }
    if (nextVal === LEGACY_TRUCK_OPTION && card) {
      setVehiclePlate(card.vehiclePlate);
      setUnitCode(initialUnitCode);
      return;
    }
    const chosen = sortedTruckOptions.find((t) => t.id === nextVal);
    if (chosen) {
      setVehiclePlate(chosen.plateNumber);
      setUnitCode(getResolvedTruckUnitCode(chosen, vehicleExpiryRecords));
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!vehiclePlate.trim()) {
      setError('Select an existing Prime Mover from the database.');
      return;
    }
    setSaving(true);
    try {
      await onSave({
        id: card?.id,
        unitCode: unitCode.trim(),
        provider,
        vehiclePlate: vehiclePlate.trim(),
        cardNo: cardNo.trim(),
        pinNo: pinNo.trim(),
        expDate: expDate.trim(),
        driverName: driverName.trim(),
        remark: remark.trim(),
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save diesel card.');
    } finally {
      setSaving(false);
    }
  };

  const noTrucksAvailable = sortedTruckOptions.length === 0 && !card;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="diesel-card-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50"
    >
      <div className="bg-white border border-slate-200 rounded-xl w-full max-w-2xl max-h-[90vh] flex flex-col">
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-3">
          <h2 id="diesel-card-modal-title" className="text-lg font-semibold text-slate-900">
            {card ? `Edit Diesel Card · ${card.vehiclePlate}` : 'Add Diesel Card'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close diesel card dialog"
            className="p-2 text-slate-400 hover:text-slate-700 rounded-lg"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={(e) => void handleSubmit(e)} className="p-6 space-y-4 overflow-y-auto">
          {noTrucksAvailable && (
            <div className="flex items-start gap-2 p-3 bg-amber-50 border border-amber-200 rounded-lg text-sm text-amber-900">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>No prime movers in database yet — add one under Prime Movers first.</span>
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
              <label htmlFor="dsl-provider" className="block text-xs font-medium text-slate-700 mb-1.5">
                Provider
                <RequiredMark />
              </label>
              <select
                id="dsl-provider"
                value={provider}
                onChange={(e) => setProvider(e.target.value as DieselCardProvider)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#132a52]"
              >
                <option value="PETRON">PETRON</option>
                <option value="SHELL">SHELL</option>
              </select>
            </div>
            <div>
              <label htmlFor="dsl-plate" className="block text-xs font-medium text-slate-700 mb-1.5">
                Prime Mover
                <RequiredMark />
              </label>
              <select
                id="dsl-plate"
                required
                value={selectedTruckValue}
                onChange={(e) => handleTruckSelection(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#132a52]"
              >
                <option value="">Select prime mover</option>
                {card && !initialMatchedTruck && card.vehiclePlate.trim() && (
                  <option value={LEGACY_TRUCK_OPTION}>
                    {card.vehiclePlate} (Not in Prime Movers DB)
                  </option>
                )}
                {sortedTruckOptions.map((truck) => {
                  const uc = getResolvedTruckUnitCode(truck, vehicleExpiryRecords);
                  return (
                    <option key={truck.id} value={truck.id}>
                      {uc ? `${uc} · ${truck.plateNumber}` : `${truck.plateNumber} (${truck.model})`}
                    </option>
                  );
                })}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="dsl-card-no" className="block text-xs font-medium text-slate-700 mb-1.5">
                Card No.
              </label>
              <input
                id="dsl-card-no"
                type="text"
                value={cardNo}
                onChange={(e) => setCardNo(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#132a52]"
              />
            </div>
            <div>
              <label htmlFor="dsl-pin" className="block text-xs font-medium text-slate-700 mb-1.5">
                PIN No.
              </label>
              <input
                id="dsl-pin"
                type="text"
                value={pinNo}
                onChange={(e) => setPinNo(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#132a52]"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="dsl-exp" className="block text-xs font-medium text-slate-700 mb-1.5">
                Exp Date (Month)
              </label>
              <input
                id="dsl-exp"
                type="month"
                value={expDate}
                onChange={(e) => setExpDate(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#132a52]"
              />
            </div>
            <div>
              <label htmlFor="dsl-driver" className="block text-xs font-medium text-slate-700 mb-1.5">
                Driver Name
              </label>
              <select
                id="dsl-driver"
                value={driverName}
                onChange={(e) => setDriverName(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#132a52]"
              >
                <option value="">Unassigned</option>
                <option value="SPARE">SPARE</option>
                {hasLegacyDriverOption && (
                  <option value={driverName.trim()}>{driverName.trim()}</option>
                )}
                {sortedDriverOptions.map((drv) => {
                  const uc = getDriverUnitCode(drv, trucks, vehicleExpiryRecords);
                  return (
                    <option key={drv.id} value={drv.name}>
                      {uc ? `${uc} · ` : ''}
                      {drv.staffNo ? `${drv.name} (${drv.staffNo})` : drv.name}
                    </option>
                  );
                })}
              </select>
            </div>
          </div>

          <div>
            <label htmlFor="dsl-remark" className="block text-xs font-medium text-slate-700 mb-1.5">
              Remark
            </label>
            <textarea
              id="dsl-remark"
              rows={2}
              value={remark}
              onChange={(e) => setRemark(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#132a52]"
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
              disabled={saving || noTrucksAvailable}
              className="px-4 py-2 text-sm font-medium text-white bg-[#132a52] rounded-lg hover:bg-[#0e1f3d] disabled:opacity-50"
            >
              {saving ? 'Saving...' : 'Save Diesel Card'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
