import React, { useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  GraduationCap,
  Pencil,
  Plus,
  Search,
  Trash2,
  Truck as TruckIcon,
  X,
} from 'lucide-react';
import {
  DRIVER_PASS_CATALOG,
  FIELD_LIMITS,
  type CustomerSicSpec,
  type DriverRecordView,
  type DriverTrainingBooking,
  type TrainingBookingStatus,
  type Truck,
  type VehicleExpiryRecord,
} from '../types/logistics';
import {
  getDriverUnitCode,
  getTodayISO,
  sortDriversByUnitCode,
} from '../utils/dispatchEngine';
import { BulkActionBar, useBulkSelection } from './BulkActionBar';
import { useConfirmDelete } from './ConfirmDeleteModal';
import { SortControl, compareValues, type SortDirection, type SortOption } from './SortControl';

type BookingSortBy = 'date' | 'driver' | 'truck' | 'training' | 'location' | 'status';

const BOOKING_SORT_OPTIONS: SortOption<BookingSortBy>[] = [
  { value: 'date', label: 'Date' },
  { value: 'driver', label: 'Driver' },
  { value: 'truck', label: 'Truck' },
  { value: 'training', label: 'Training' },
  { value: 'location', label: 'Location' },
  { value: 'status', label: 'Status' },
];

const BOOKING_STATUS_ORDER: Record<TrainingBookingStatus, number> = {
  scheduled: 0,
  completed: 1,
  cancelled: 2,
};

interface DriverTrainingViewProps {
  bookings: DriverTrainingBooking[];
  drivers: DriverRecordView[];
  trucks: Truck[];
  vehicleExpiryRecords?: VehicleExpiryRecord[];
  sicCatalog: CustomerSicSpec[];
  onSaveBooking: (
    input: Omit<DriverTrainingBooking, 'id' | 'ownerId'> & { id?: string }
  ) => Promise<void>;
  onDeleteBooking: (bookingId: string) => Promise<void>;
}

const STATUS_BADGE: Record<TrainingBookingStatus, string> = {
  scheduled: 'bg-amber-50 text-amber-800 border-amber-200',
  completed: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  cancelled: 'bg-slate-100 text-slate-600 border-slate-200',
};

export const DriverTrainingView: React.FC<DriverTrainingViewProps> = ({
  bookings,
  drivers,
  trucks,
  vehicleExpiryRecords = [],
  sicCatalog,
  onSaveBooking,
  onDeleteBooking,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | TrainingBookingStatus>('all');
  const [sortBy, setSortBy] = useState<BookingSortBy>('date');
  const [sortDir, setSortDir] = useState<SortDirection>('desc');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<DriverTrainingBooking | null>(null);

  const [driverId, setDriverId] = useState('');
  const [truckId, setTruckId] = useState('');
  const [trainingType, setTrainingType] = useState('');
  const [startDate, setStartDate] = useState(getTodayISO());
  const [endDate, setEndDate] = useState(getTodayISO());
  const [time, setTime] = useState('');
  const [location, setLocation] = useState('');
  const [status, setStatus] = useState<TrainingBookingStatus>('scheduled');
  const [notes, setNotes] = useState('');
  const [formError, setFormError] = useState('');
  const [saving, setSaving] = useState(false);
  const confirmDelete = useConfirmDelete();
  const bulk = useBulkSelection<string>();
  const { pruneMissing } = bulk;

  useEffect(() => {
    pruneMissing(new Set(bookings.map((b) => b.id)));
  }, [bookings, pruneMissing]);

  const driverMap = useMemo(() => new Map(drivers.map((d) => [d.id, d])), [drivers]);
  const truckMap = useMemo(() => new Map(trucks.map((t) => [t.id, t])), [trucks]);

  const sortedDrivers = useMemo(
    () => sortDriversByUnitCode(drivers, trucks, vehicleExpiryRecords),
    [drivers, trucks, vehicleExpiryRecords]
  );

  const sortedTrucks = useMemo(
    () =>
      [...trucks].sort((a, b) =>
        (a.unitCode || a.plateNumber).localeCompare(b.unitCode || b.plateNumber, undefined, {
          numeric: true,
        })
      ),
    [trucks]
  );

  const trainingSuggestions = useMemo(() => {
    const items = [
      'HAZMAT Renewal',
      'Defensive Driving',
      'Renew SIC Training',
      ...DRIVER_PASS_CATALOG.map((p) => p.label),
      ...sicCatalog.map((s) => `${s.label} SIC`),
    ];
    return Array.from(new Set(items));
  }, [sicCatalog]);

  const filteredBookings = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const dir = sortDir === 'asc' ? 1 : -1;
    return [...bookings]
      .filter((b) => {
        if (statusFilter !== 'all' && b.status !== statusFilter) return false;
        if (!q) return true;
        const drv = driverMap.get(b.driverId);
        const trk = b.truckId ? truckMap.get(b.truckId) : undefined;
        return (
          b.trainingType.toLowerCase().includes(q) ||
          (drv?.name ?? '').toLowerCase().includes(q) ||
          (trk?.plateNumber ?? '').toLowerCase().includes(q) ||
          (b.location ?? '').toLowerCase().includes(q)
        );
      })
      .sort((a, b) => {
        let cmp = 0;
        switch (sortBy) {
          case 'date':
            cmp = compareValues(a.startDate, b.startDate);
            if (cmp === 0) cmp = compareValues(a.time ?? '', b.time ?? '');
            break;
          case 'driver':
            cmp = compareValues(
              driverMap.get(a.driverId)?.name ?? '',
              driverMap.get(b.driverId)?.name ?? ''
            );
            break;
          case 'truck': {
            const trkA = a.truckId ? truckMap.get(a.truckId) : undefined;
            const trkB = b.truckId ? truckMap.get(b.truckId) : undefined;
            cmp = compareValues(
              trkA ? `${trkA.unitCode || ''} ${trkA.plateNumber}`.trim() : '',
              trkB ? `${trkB.unitCode || ''} ${trkB.plateNumber}`.trim() : ''
            );
            break;
          }
          case 'training':
            cmp = compareValues(a.trainingType, b.trainingType);
            break;
          case 'location':
            cmp = compareValues(a.location ?? '', b.location ?? '');
            break;
          case 'status':
            cmp = compareValues(
              BOOKING_STATUS_ORDER[a.status] ?? 99,
              BOOKING_STATUS_ORDER[b.status] ?? 99
            );
            break;
        }
        if (cmp === 0) cmp = compareValues(b.startDate, a.startDate);
        return cmp * dir;
      });
  }, [bookings, statusFilter, searchQuery, sortBy, sortDir, driverMap, truckMap]);

  const visibleIds = useMemo(() => filteredBookings.map((b) => b.id), [filteredBookings]);
  const handleBulkDelete = () => {
    const targets = filteredBookings.filter((b) => bulk.selectedIds.has(b.id));
    if (targets.length === 0) return;
    void confirmDelete({
      entryType: targets.length === 1 ? 'Training Booking' : 'Training Bookings',
      itemName:
        targets.length === 1
          ? `${driverMap.get(targets[0].driverId)?.name ?? 'Driver'} · ${targets[0].trainingType}`
          : `${targets.length} selected training bookings`,
    }).then(async (confirmed) => {
      if (!confirmed) return;
      for (const item of targets) {
        await onDeleteBooking(item.id);
      }
      bulk.clear();
    });
  };

  const openAddModal = () => {
    const firstDriver = sortedDrivers[0];
    setEditing(null);
    setDriverId(firstDriver?.id ?? '');
    setTruckId(firstDriver?.mainTruckId ?? '');
    setTrainingType('Renew SIC Training');
    const today = getTodayISO();
    setStartDate(today);
    setEndDate(today);
    setTime('');
    setLocation('');
    setStatus('scheduled');
    setNotes('');
    setFormError('');
    setModalOpen(true);
  };

  const openEditModal = (booking: DriverTrainingBooking) => {
    setEditing(booking);
    setDriverId(booking.driverId);
    setTruckId(booking.truckId ?? '');
    setTrainingType(booking.trainingType);
    setStartDate(booking.startDate);
    setEndDate(booking.endDate);
    setTime(booking.time ?? '');
    setLocation(booking.location ?? '');
    setStatus(booking.status);
    setNotes(booking.notes ?? '');
    setFormError('');
    setModalOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!driverId) {
      setFormError('Select a driver.');
      return;
    }
    if (!trainingType.trim()) {
      setFormError('Enter a training type.');
      return;
    }
    if (!startDate) {
      setFormError('Select a start date.');
      return;
    }
    setSaving(true);
    setFormError('');
    try {
      await onSaveBooking({
        id: editing?.id,
        workspaceId: editing?.workspaceId,
        driverId,
        truckId,
        trainingType: trainingType.trim(),
        startDate,
        endDate: endDate || startDate,
        time,
        location,
        status,
        notes,
      });
      setModalOpen(false);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Could not save training booking.');
    } finally {
      setSaving(false);
    }
  };

  const handleQuickStatus = async (
    booking: DriverTrainingBooking,
    nextStatus: TrainingBookingStatus
  ) => {
    await onSaveBooking({
      ...booking,
      status: nextStatus,
    });
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 bg-white border border-slate-200 rounded-xl p-4">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-lg bg-slate-900 text-white flex items-center justify-center shrink-0">
            <GraduationCap className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Driver Training Bookings
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Book drivers (and optionally a truck) for SIC renewals, HAZMAT, or safety training. Booked drivers remain selectable in dispatch with a non-blocking notice.
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={openAddModal}
          className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-lg bg-slate-900 text-white text-xs font-medium hover:bg-slate-800 transition shrink-0"
        >
          <Plus className="w-4 h-4" />
          Book Training
        </button>
      </div>

      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="inline-flex flex-wrap rounded-lg border border-slate-200 bg-white p-1 gap-1">
          {(['all', 'scheduled', 'completed', 'cancelled'] as const).map((s) => (
            <button
              key={s}
              type="button"
              onClick={() => setStatusFilter(s)}
              className={`px-3 py-1.5 rounded-md text-xs font-medium capitalize transition ${
                statusFilter === s
                  ? 'bg-slate-900 text-white'
                  : 'text-slate-600 hover:bg-slate-100'
              }`}
            >
              {s}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
          <div className="relative flex-1 sm:flex-none sm:w-64">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              aria-label="Filter training bookings"
              className="w-full pl-8 pr-3 py-2 rounded-lg border border-slate-200 bg-white text-xs text-slate-800"
            />
          </div>
          <SortControl<BookingSortBy>
            label="Sort training bookings"
            options={BOOKING_SORT_OPTIONS}
            sortBy={sortBy}
            sortDir={sortDir}
            onChangeSortBy={setSortBy}
            onToggleDir={() => setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'))}
          />
        </div>
      </div>

      <BulkActionBar
        selectedCount={bulk.selectedCount}
        itemLabel="booking"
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
                    aria-label="Select all visible training bookings"
                    checked={bulk.allVisibleSelected(visibleIds)}
                    ref={(el) => {
                      if (el) el.indeterminate = bulk.someVisibleSelected(visibleIds);
                    }}
                    onChange={() => bulk.toggleAll(visibleIds)}
                    className="w-4 h-4 rounded border-slate-300 text-[#132a52] focus:ring-[#132a52]"
                  />
                </th>
                <th className="px-4 py-3">Date / Time</th>
                <th className="px-4 py-3">Driver</th>
                <th className="px-4 py-3">Truck</th>
                <th className="px-4 py-3">Training</th>
                <th className="px-4 py-3">Location</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredBookings.map((booking) => {
                const drv = driverMap.get(booking.driverId);
                const trk = booking.truckId ? truckMap.get(booking.truckId) : undefined;
                return (
                  <tr
                    key={booking.id}
                    className={
                      bulk.isSelected(booking.id) ? 'bg-blue-50/60' : 'hover:bg-slate-50/70'
                    }
                  >
                    <td className="pl-4 pr-2 py-3 w-10">
                      <input
                        type="checkbox"
                        aria-label={`Select training booking for ${drv?.name ?? 'Driver'} (${booking.trainingType})`}
                        checked={bulk.isSelected(booking.id)}
                        onChange={() => bulk.toggleOne(booking.id)}
                        className="w-4 h-4 rounded border-slate-300 text-[#132a52] focus:ring-[#132a52]"
                      />
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      <div className="font-medium text-slate-900">
                        {booking.startDate === booking.endDate
                          ? booking.startDate
                          : `${booking.startDate} → ${booking.endDate}`}
                      </div>
                      {booking.time && (
                        <div className="text-[11px] text-slate-500">{booking.time}</div>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      <div className="font-medium text-slate-900">
                        {drv?.name ?? 'Unknown Driver'}
                      </div>
                      {drv?.staffNo && (
                        <div className="text-[11px] text-slate-500">{drv.staffNo}</div>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      {trk ? (
                        <div className="inline-flex items-center gap-1.5 text-slate-800">
                          <TruckIcon className="w-3.5 h-3.5 text-slate-400" />
                          <span>
                            {trk.unitCode ? `${trk.unitCode} · ` : ''}
                            {trk.plateNumber}
                          </span>
                        </div>
                      ) : (
                        <span className="text-slate-400">No truck</span>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      <div className="font-medium text-slate-900">{booking.trainingType}</div>
                      {booking.notes && (
                        <div className="text-[11px] text-slate-500 max-w-xs truncate">
                          {booking.notes}
                        </div>
                      )}
                    </td>
                    <td className="px-4 py-3 text-slate-600">
                      {booking.location || '—'}
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className={`inline-flex px-2 py-0.5 rounded-full text-[11px] font-medium border capitalize ${STATUS_BADGE[booking.status]}`}
                      >
                        {booking.status}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        {booking.status === 'scheduled' && (
                          <button
                            type="button"
                            onClick={() => void handleQuickStatus(booking, 'completed')}
                            className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-emerald-200 text-emerald-700 hover:bg-emerald-50 text-[11px] font-medium"
                          >
                            <CheckCircle2 className="w-3 h-3" />
                            Done
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => openEditModal(booking)}
                          className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-slate-200 text-slate-700 hover:bg-slate-100 text-[11px] font-medium"
                        >
                          <Pencil className="w-3 h-3" />
                          Edit
                        </button>
                        <button
                          type="button"
                          onClick={() => void onDeleteBooking(booking.id)}
                          className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-red-200 text-red-700 hover:bg-red-50 text-[11px] font-medium"
                        >
                          <Trash2 className="w-3 h-3" />
                          Delete
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
              {filteredBookings.length === 0 && (
                <tr>
                  <td colSpan={8} className="px-4 py-10 text-center text-slate-500">
                    No driver training bookings found.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="w-full max-w-2xl rounded-2xl bg-white shadow-xl border border-slate-200 overflow-hidden">
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200">
              <h3 className="text-base font-semibold text-slate-900">
                {editing ? 'Edit Training Booking' : 'Book Driver Training'}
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
            <form onSubmit={handleSubmit} className="p-6 space-y-4">
              {formError && (
                <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
                  {formError}
                </div>
              )}
              <div className="rounded-lg border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-900">
                Drivers booked here will NOT be blocked from dispatch recommendations. Instead, a notice appears so dispatchers can still assign a quick delivery if time allows.
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Driver *
                  </label>
                  <select
                    required
                    value={driverId}
                    onChange={(e) => {
                      const nextDrvId = e.target.value;
                      setDriverId(nextDrvId);
                      const matched = driverMap.get(nextDrvId);
                      if (matched && !editing) {
                        setTruckId(matched.mainTruckId ?? '');
                      }
                    }}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900"
                  >
                    <option value="">Select driver</option>
                    {sortedDrivers.map((d) => {
                      const uc = getDriverUnitCode(d, trucks, vehicleExpiryRecords);
                      return (
                        <option key={d.id} value={d.id}>
                          {uc ? `${uc} · ` : ''}{d.name} {d.staffNo ? `(${d.staffNo})` : ''}
                        </option>
                      );
                    })}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Truck (Optional)
                  </label>
                  <select
                    value={truckId}
                    onChange={(e) => setTruckId(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900"
                  >
                    <option value="">No truck booked</option>
                    {sortedTrucks.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.unitCode ? `${t.unitCode} · ` : ''}
                        {t.plateNumber}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Training Type *
                  </label>
                  <input
                    type="text"
                    required
                    list="training-type-options"
                    maxLength={FIELD_LIMITS.trainingTypeMax}
                    value={trainingType}
                    onChange={(e) => setTrainingType(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900"
                  />
                  <datalist id="training-type-options">
                    {trainingSuggestions.map((opt) => (
                      <option key={opt} value={opt} />
                    ))}
                  </datalist>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Status
                  </label>
                  <select
                    value={status}
                    onChange={(e) => setStatus(e.target.value as TrainingBookingStatus)}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900"
                  >
                    <option value="scheduled">Scheduled</option>
                    <option value="completed">Completed</option>
                    <option value="cancelled">Cancelled</option>
                  </select>
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Start Date *
                  </label>
                  <input
                    type="date"
                    required
                    value={startDate}
                    onChange={(e) => {
                      setStartDate(e.target.value);
                      if (endDate < e.target.value) setEndDate(e.target.value);
                    }}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    End Date
                  </label>
                  <input
                    type="date"
                    value={endDate}
                    min={startDate}
                    onChange={(e) => setEndDate(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Time (Optional)
                  </label>
                  <input
                    type="text"
                    maxLength={FIELD_LIMITS.timeMax}
                    value={time}
                    onChange={(e) => setTime(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Location / Training Centre
                </label>
                <input
                  type="text"
                  maxLength={FIELD_LIMITS.locationMax}
                  value={location}
                  onChange={(e) => setLocation(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Notes
                </label>
                <textarea
                  rows={2}
                  maxLength={FIELD_LIMITS.notesMax}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900"
                />
              </div>
              <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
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
                  {saving ? 'Saving...' : editing ? 'Save Changes' : 'Book Training'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
