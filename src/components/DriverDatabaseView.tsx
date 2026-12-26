import React, { useEffect, useMemo, useState } from 'react';
import { Pencil, Plus, Search, Trash2 } from 'lucide-react';
import {
  calculateAgeFromDob,
  EXPIRY_WARNING_DAYS,
  sortProducts,
  type CustomerSicSpec,
  type Driver,
  type DriverRecordView,
  type JurongIslandPass,
  type ProductConfig,
  type Truck,
} from '../types/logistics';
import {
  diffDaysISO,
  getExpiryHighlightLevel,
  getTodayISO,
} from '../utils/dispatchEngine';
import { BulkActionBar, useBulkSelection } from './BulkActionBar';
import { useConfirmDelete } from './ConfirmDeleteModal';
import { DriverFormModal, type DriverModalSection } from './DriverFormModal';
import { ProductBadge } from './ProductBadge';
import { SortControl, compareValues, type SortDirection, type SortOption } from './SortControl';

type DriverDbSortKey =
  | 'name'
  | 'staffNo'
  | 'dateJoined'
  | 'employmentStatus'
  | 'cdlExpiry'
  | 'medicalCheckupExpiry'
  | 'homeDepot';

const DRIVER_DB_SORT_OPTIONS: SortOption<DriverDbSortKey>[] = [
  { value: 'name', label: 'Driver Name' },
  { value: 'staffNo', label: 'Staff No.' },
  { value: 'dateJoined', label: 'Date Joined' },
  { value: 'employmentStatus', label: 'Status' },
  { value: 'cdlExpiry', label: 'CDL Expiry' },
  { value: 'medicalCheckupExpiry', label: 'Medical Expiry' },
  { value: 'homeDepot', label: 'Depot' },
];

interface DriverDatabaseViewProps {
  drivers: DriverRecordView[];
  trucks: Truck[];
  products?: ProductConfig[];
  sicCatalog?: CustomerSicSpec[];
  onSaveDriver: (input: Omit<Driver, 'id' | 'ownerId'> & { id?: string }) => Promise<void>;
  onSaveDriverSic: (driverId: string, trainings: Record<string, string>) => Promise<void>;
  onSaveDriverLicense: (
    driverId: string,
    input: {
      cdlNo: string;
      cdlClass: string;
      cdlExpiry: string;
      gdlNo: string;
      gdlExpiry: string;
      medicalCheckupExpiry: string;
      driverPasses: Record<string, string>;
      jurongIslandPass: JurongIslandPass;
    }
  ) => Promise<void>;
  onDeleteDriver: (id: string) => Promise<void>;
  isAdmin?: boolean;
}

function getExpiryCellClass(
  dateStr: string | undefined,
  todayIso: string,
  thresholdDays: number = EXPIRY_WARNING_DAYS.default
): string {
  if (!dateStr) return 'text-slate-400';
  const days = diffDaysISO(todayIso, dateStr);
  if (days === null) return 'text-slate-700';
  const level = getExpiryHighlightLevel(days, thresholdDays);
  if (level === 'red') return 'bg-red-100 text-red-900 font-semibold';
  if (level === 'yellow') return 'bg-yellow-100 text-yellow-900 font-semibold';
  return 'text-slate-700';
}

export function DriverDatabaseView({
  drivers,
  trucks,
  products = [],
  sicCatalog,
  onSaveDriver,
  onSaveDriverSic,
  onSaveDriverLicense,
  onDeleteDriver,
  isAdmin = true,
}: DriverDatabaseViewProps) {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'ACTIVE' | 'NON ACTIVE'>('all');
  const [sortBy, setSortBy] = useState<DriverDbSortKey>('dateJoined');
  const [sortDir, setSortDir] = useState<SortDirection>('asc');
  const [editing, setEditing] = useState<DriverRecordView | null>(null);
  const [initialSection, setInitialSection] = useState<DriverModalSection>('general');
  const [modalOpen, setModalOpen] = useState(false);
  const confirmDelete = useConfirmDelete();
  const bulk = useBulkSelection<string>();
  const { pruneMissing } = bulk;

  useEffect(() => {
    pruneMissing(new Set(drivers.map((d) => d.id)));
  }, [drivers, pruneMissing]);

  const todayIso = useMemo(() => getTodayISO(), []);
  const truckMap = useMemo(() => new Map(trucks.map((t) => [t.id, t])), [trucks]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const mult = sortDir === 'asc' ? 1 : -1;
    return drivers
      .filter((d) => {
        const empStatus = d.employmentStatus ?? 'ACTIVE';
        if (statusFilter !== 'all' && empStatus !== statusFilter) return false;
        if (!q) return true;
        const truck = d.mainTruckId ? truckMap.get(d.mainTruckId) : undefined;
        return (
          d.name.toLowerCase().includes(q) ||
          (d.staffNo ?? '').toLowerCase().includes(q) ||
          (d.newNric ?? '').toLowerCase().includes(q) ||
          (d.passportNo ?? '').toLowerCase().includes(q) ||
          (d.cdlNo ?? '').toLowerCase().includes(q) ||
          (d.gdlNo ?? '').toLowerCase().includes(q) ||
          (d.email ?? '').toLowerCase().includes(q) ||
          (d.workPhone ?? '').toLowerCase().includes(q) ||
          (d.personalPhone ?? '').toLowerCase().includes(q) ||
          (truck?.plateNumber.toLowerCase().includes(q) ?? false)
        );
      })
      .sort((a, b) => {
        const valA =
          sortBy === 'employmentStatus' ? a.employmentStatus ?? 'ACTIVE' : a[sortBy];
        const valB =
          sortBy === 'employmentStatus' ? b.employmentStatus ?? 'ACTIVE' : b[sortBy];
        const cmp = compareValues(valA, valB);
        if (cmp !== 0) return cmp * mult;
        return compareValues(a.name, b.name);
      });
  }, [drivers, search, statusFilter, truckMap, sortBy, sortDir]);

  const visibleIds = useMemo(() => filtered.map((d) => d.id), [filtered]);
  const handleBulkDelete = () => {
    const targets = filtered.filter((d) => bulk.selectedIds.has(d.id));
    if (targets.length === 0) return;
    void confirmDelete({
      entryType: targets.length === 1 ? 'Driver' : 'Drivers',
      itemName:
        targets.length === 1 ? targets[0].name : `${targets.length} selected drivers`,
      description:
        'Selected driver records and their linked SIC and license/pass records will be permanently removed.',
    }).then(async (confirmed) => {
      if (!confirmed) return;
      for (const item of targets) {
        await onDeleteDriver(item.id);
      }
      bulk.clear();
    });
  };

  const openAddModal = () => {
    setEditing(null);
    setInitialSection('general');
    setModalOpen(true);
  };

  const openEditModal = (driver: DriverRecordView, section: DriverModalSection = 'hr_contact') => {
    setEditing(driver);
    setInitialSection(section);
    setModalOpen(true);
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-200/70 rounded-lg w-fit">
          {(
            [
              { id: 'all', label: `All Drivers (${drivers.length})` },
              {
                id: 'ACTIVE',
                label: `ACTIVE (${drivers.filter((d) => (d.employmentStatus ?? 'ACTIVE') === 'ACTIVE').length})`,
              },
              {
                id: 'NON ACTIVE',
                label: `NON ACTIVE (${drivers.filter((d) => d.employmentStatus === 'NON ACTIVE').length})`,
              },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setStatusFilter(tab.id)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                statusFilter === tab.id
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
              aria-label="Search driver database"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full pl-9 pr-3 py-2 text-sm bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#132a52]"
            />
          </div>

          <SortControl
            label="Sort driver database"
            options={DRIVER_DB_SORT_OPTIONS}
            sortBy={sortBy}
            sortDir={sortDir}
            onChangeSortBy={setSortBy}
            onToggleDir={() => setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'))}
          />

          <button
            type="button"
            onClick={openAddModal}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-[#132a52] rounded-lg hover:bg-[#0e1f3d] whitespace-nowrap shrink-0"
          >
            <Plus className="w-4 h-4" />
            Add Driver
          </button>
        </div>
      </div>

      {isAdmin && (
        <BulkActionBar
          selectedCount={bulk.selectedCount}
          itemLabel="driver"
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
      )}

      {filtered.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl p-10 text-center space-y-2">
          <h3 className="text-base font-semibold text-slate-900">No driver records match this search</h3>
          <p className="text-sm text-slate-500">
            Click Add Driver to create a driver profile, then fill in HR, License &amp; Passes, and SIC separately.
          </p>
        </div>
      ) : (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
            <span className="font-semibold text-slate-900">
              DRIVER DATABASE — CORE, HR, LICENSE &amp; LINKED RECORDS
            </span>
            <span>
              Add drivers with core details first, then update HR, License/Passes, or SIC per row
            </span>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-300 bg-slate-100 text-[11px] font-bold text-slate-700 uppercase tracking-wide">
                  {isAdmin && (
                    <th
                      rowSpan={2}
                      className="py-2 pl-3 pr-2 w-10 border-r border-slate-300 bg-slate-100 text-center align-middle"
                    >
                      <input
                        type="checkbox"
                        aria-label="Select all visible drivers in database"
                        checked={bulk.allVisibleSelected(visibleIds)}
                        ref={(el) => {
                          if (el) el.indeterminate = bulk.someVisibleSelected(visibleIds);
                        }}
                        onChange={() => bulk.toggleAll(visibleIds)}
                        className="w-4 h-4 rounded border-slate-300 text-[#132a52] focus:ring-[#132a52]"
                      />
                    </th>
                  )}
                  <th
                    colSpan={10}
                    className="py-1.5 px-3 border-r border-slate-300 bg-[#e8eef7] text-[#132a52]"
                  >
                    Identity &amp; Employment
                  </th>
                  <th
                    colSpan={3}
                    className="py-1.5 px-3 text-center border-r border-slate-300 bg-sky-100/70 text-slate-900"
                  >
                    Passport
                  </th>
                  <th
                    colSpan={4}
                    className="py-1.5 px-3 text-center border-r border-slate-300 bg-slate-200/70 text-slate-900"
                  >
                    Contact
                  </th>
                  <th
                    colSpan={6}
                    className="py-1.5 px-3 text-center border-r border-slate-300 bg-indigo-100/70 text-slate-900"
                  >
                    Driving License, GDL &amp; Medical (Linked Table)
                  </th>
                  <th colSpan={4} className="py-1.5 px-3 text-center bg-slate-200 text-slate-900">
                    Fleet &amp; Actions
                  </th>
                </tr>

                <tr className="border-b border-slate-300 bg-slate-50 font-semibold text-slate-700 whitespace-nowrap">
                  <th className="py-2 px-2.5 border-r border-slate-200 text-center">No</th>
                  <th className="py-2 px-2.5 border-r border-slate-200">Staff No</th>
                  <th className="py-2 px-3 sticky left-0 bg-slate-50 z-10 border-r border-slate-300 min-w-[190px]">
                    Drivers Name
                  </th>
                  <th className="py-2 px-2.5 border-r border-slate-200 text-center">Age</th>
                  <th className="py-2 px-2.5 border-r border-slate-200">Date Joined</th>
                  <th className="py-2 px-2.5 border-r border-slate-200">Date Resigned</th>
                  <th className="py-2 px-2.5 border-r border-slate-200">Status</th>
                  <th className="py-2 px-2.5 border-r border-slate-200">New NRIC No.</th>
                  <th className="py-2 px-2.5 border-r border-slate-200">Date of Birth</th>
                  <th className="py-2 px-2.5 border-r border-slate-300 text-center">Blood</th>

                  <th className="py-2 px-2.5 border-r border-slate-200">Nationality</th>
                  <th className="py-2 px-2.5 border-r border-slate-200">Passport No.</th>
                  <th className="py-2 px-2.5 border-r border-slate-300 text-center">Expiry</th>

                  <th className="py-2 px-2.5 border-r border-slate-200">Email</th>
                  <th className="py-2 px-2.5 border-r border-slate-200">Work</th>
                  <th className="py-2 px-2.5 border-r border-slate-200">Personal</th>
                  <th className="py-2 px-2.5 border-r border-slate-300">Emergency</th>

                  <th className="py-2 px-2.5 border-r border-slate-200">CDL No.</th>
                  <th className="py-2 px-2.5 border-r border-slate-200 text-center">Class</th>
                  <th className="py-2 px-2.5 border-r border-slate-200 text-center">CDL Expiry</th>
                  <th className="py-2 px-2.5 border-r border-slate-200">GDL No.</th>
                  <th className="py-2 px-2.5 border-r border-slate-200 text-center">GDL Expiry</th>
                  <th className="py-2 px-2.5 border-r border-slate-300 text-center">Medical</th>

                  <th className="py-2 px-2.5 border-r border-slate-200">Depot</th>
                  <th className="py-2 px-2.5 border-r border-slate-200">Main Truck</th>
                  <th className="py-2 px-2.5 border-r border-slate-200 min-w-[200px]">
                    Allowed Products
                  </th>
                  <th className="py-2 px-3 text-right">Actions</th>
                </tr>
              </thead>

              <tbody className="divide-y divide-slate-200">
                {filtered.map((driver, idx) => {
                  const age = calculateAgeFromDob(driver.dateOfBirth, todayIso);
                  const empStatus = driver.employmentStatus ?? 'ACTIVE';
                  const mainTruck = driver.mainTruckId ? truckMap.get(driver.mainTruckId) : undefined;
                  return (
                    <tr
                      key={driver.id}
                      className={`whitespace-nowrap ${
                        bulk.isSelected(driver.id) ? 'bg-blue-50/60' : 'hover:bg-slate-50/70'
                      }`}
                    >
                      {isAdmin && (
                        <td className="py-2 pl-3 pr-2 w-10 border-r border-slate-200 text-center">
                          <input
                            type="checkbox"
                            aria-label={`Select driver ${driver.name}`}
                            checked={bulk.isSelected(driver.id)}
                            onChange={() => bulk.toggleOne(driver.id)}
                            className="w-4 h-4 rounded border-slate-300 text-[#132a52] focus:ring-[#132a52]"
                          />
                        </td>
                      )}
                      <td className="py-2 px-2.5 border-r border-slate-200 text-center font-mono text-slate-500">
                        {idx + 1}
                      </td>
                      <td className="py-2 px-2.5 border-r border-slate-200 font-mono text-slate-700">
                        {driver.staffNo || '-'}
                      </td>
                      <td className="py-2 px-3 sticky left-0 bg-white z-10 border-r border-slate-300">
                        <button
                          type="button"
                          onClick={() => openEditModal(driver, 'hr_contact')}
                          className="font-semibold text-slate-900 hover:text-[#132a52] text-left"
                        >
                          {driver.name}
                        </button>
                      </td>
                      <td className="py-2 px-2.5 border-r border-slate-200 text-center font-mono tabular-nums">
                        {age ?? '-'}
                      </td>
                      <td className="py-2 px-2.5 border-r border-slate-200 font-mono text-slate-700">
                        {driver.dateJoined || '-'}
                      </td>
                      <td className="py-2 px-2.5 border-r border-slate-200 font-mono text-slate-500">
                        {driver.dateResigned || '-'}
                      </td>
                      <td className="py-2 px-2.5 border-r border-slate-200">
                        <span
                          className={`inline-block px-1.5 py-0.5 rounded text-[10px] font-bold ${
                            empStatus === 'ACTIVE'
                              ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                              : 'bg-red-50 text-red-700 border border-red-200'
                          }`}
                        >
                          {empStatus}
                        </span>
                      </td>
                      <td className="py-2 px-2.5 border-r border-slate-200 font-mono text-slate-800">
                        {driver.newNric || '-'}
                      </td>
                      <td className="py-2 px-2.5 border-r border-slate-200 font-mono text-slate-700">
                        {driver.dateOfBirth || '-'}
                      </td>
                      <td className="py-2 px-2.5 border-r border-slate-300 text-center font-semibold text-slate-700">
                        {driver.bloodGroup || '-'}
                      </td>

                      <td className="py-2 px-2.5 border-r border-slate-200 text-slate-700">
                        {driver.nationality || '-'}
                      </td>
                      <td className="py-2 px-2.5 border-r border-slate-200 font-mono text-slate-800">
                        {driver.passportNo || '-'}
                      </td>
                      <td
                        className={`py-2 px-2.5 border-r border-slate-300 text-center font-mono tabular-nums ${getExpiryCellClass(
                          driver.passportExpiry,
                          todayIso,
                          EXPIRY_WARNING_DAYS.passport
                        )}`}
                      >
                        {driver.passportExpiry || '-'}
                      </td>

                      <td className="py-2 px-2.5 border-r border-slate-200 text-[#132a52]">
                        {driver.email || '-'}
                      </td>
                      <td className="py-2 px-2.5 border-r border-slate-200 font-mono text-slate-800">
                        {driver.workPhone || '-'}
                      </td>
                      <td className="py-2 px-2.5 border-r border-slate-200 font-mono text-slate-700">
                        {driver.personalPhone || '-'}
                      </td>
                      <td className="py-2 px-2.5 border-r border-slate-300 font-mono text-slate-700">
                        {driver.emergencyPhone || '-'}
                      </td>

                      <td className="py-2 px-2.5 border-r border-slate-200 font-mono text-slate-700">
                        {driver.cdlNo || '-'}
                      </td>
                      <td className="py-2 px-2.5 border-r border-slate-200 text-center font-mono text-slate-700">
                        {driver.cdlClass || '-'}
                      </td>
                      <td
                        className={`py-2 px-2.5 border-r border-slate-200 text-center font-mono tabular-nums ${getExpiryCellClass(
                          driver.cdlExpiry,
                          todayIso
                        )}`}
                      >
                        {driver.cdlExpiry || '-'}
                      </td>
                      <td className="py-2 px-2.5 border-r border-slate-200 font-mono text-slate-700">
                        {driver.gdlNo || '-'}
                      </td>
                      <td
                        className={`py-2 px-2.5 border-r border-slate-200 text-center font-mono tabular-nums ${getExpiryCellClass(
                          driver.gdlExpiry,
                          todayIso
                        )}`}
                      >
                        {driver.gdlExpiry || '-'}
                      </td>
                      <td
                        className={`py-2 px-2.5 border-r border-slate-300 text-center font-mono tabular-nums ${getExpiryCellClass(
                          driver.medicalCheckupExpiry,
                          todayIso,
                          EXPIRY_WARNING_DAYS.medical
                        )}`}
                      >
                        {driver.medicalCheckupExpiry || '-'}
                      </td>

                      <td className="py-2 px-2.5 border-r border-slate-200 text-slate-700">
                        {driver.homeDepot}
                      </td>
                      <td className="py-2 px-2.5 border-r border-slate-200 font-mono text-slate-800">
                        {mainTruck ? mainTruck.plateNumber : 'Relief'}
                      </td>
                      <td className="py-2 px-2.5 border-r border-slate-200 whitespace-normal">
                        <div className="flex flex-wrap gap-1">
                          {sortProducts(driver.allowedProducts ?? [], products).map((p) => (
                            <ProductBadge key={p} product={p} products={products} size="xs" />
                          ))}
                        </div>
                      </td>

                      <td className="py-2 px-3 text-right">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => openEditModal(driver, 'general')}
                            title="Edit driver profile, HR, License/Passes & Customer SIC"
                            aria-label={`Edit ${driver.name}`}
                            className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium text-[#132a52] bg-[#e8eef7] border border-[#c5d3e8] rounded hover:bg-[#d6e1f2]"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                            <span>Edit</span>
                          </button>
                          {isAdmin && (
                            <button
                              type="button"
                              onClick={() => {
                                void confirmDelete({
                                  entryType: 'Driver',
                                  itemName: driver.name,
                                  description:
                                    'This driver record and its linked SIC and license/pass records will be permanently removed.',
                                }).then((confirmed) => {
                                  if (confirmed) void onDeleteDriver(driver.id);
                                });
                              }}
                              aria-label={`Delete ${driver.name} from database`}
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
        <DriverFormModal
          driver={editing}
          trucks={trucks}
          products={products}
          sicCatalog={sicCatalog}
          initialSection={initialSection}
          onClose={() => setModalOpen(false)}
          onSave={onSaveDriver}
          onSaveLicense={onSaveDriverLicense}
          onSaveSic={onSaveDriverSic}
        />
      )}
    </div>
  );
}
