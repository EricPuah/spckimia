import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  CreditCard,
  Pencil,
  Plus,
  Search,
  ShieldAlert,
  Trash2,
  X,
} from 'lucide-react';
import {
  CUSTOMER_SIC_CATALOG,
  DRIVER_PASS_CATALOG,
  EXPIRY_WARNING_DAYS,
  getDriverPrimaryPhone,
  getExpiryWarningThresholdLabel,
  getPassExpiryWarningDays,
  LEAVE_TYPE_LABELS,
  sortProducts,
  type CustomerSicSpec,
  type Driver,
  type DriverLeave,
  type DriverRecordView,
  type JurongIslandPass,
  type ProductConfig,
  type Truck,
} from '../types/logistics';
import {
  buildDriverSicEntries,
  countDriverComplianceAlerts,
  diffDaysISO,
  evaluateCustomerSicForDriver,
  evaluateDriverPassForDate,
  evaluateJurongIslandPassForDate,
  findDriverLeaveOnDate,
  getAvailableDriverSicSpecs,
  getExpiryHighlightLevel,
  getTodayISO,
  removeDriverSicTraining,
  upsertDriverSicTraining,
} from '../utils/dispatchEngine';
import { BulkActionBar, useBulkSelection } from './BulkActionBar';
import { useConfirmDelete } from './ConfirmDeleteModal';
import { DriverFormModal, type DriverModalSection } from './DriverFormModal';
import { ProductBadge } from './ProductBadge';
import { SortControl, compareValues, type SortDirection, type SortOption } from './SortControl';

type DriverSortKey =
  | 'dateJoined'
  | 'name'
  | 'staffNo'
  | 'homeDepot'
  | 'availability'
  | 'mainTruck'
  | 'sicCount';

const DRIVER_SORT_OPTIONS: SortOption<DriverSortKey>[] = [
  { value: 'dateJoined', label: 'Date Joined' },
  { value: 'name', label: 'Driver Name' },
  { value: 'staffNo', label: 'Staff No.' },
  { value: 'homeDepot', label: 'Home Depot' },
  { value: 'availability', label: 'Status' },
  { value: 'mainTruck', label: 'Main Truck' },
  { value: 'sicCount', label: 'SIC Count' },
];

interface DriversViewProps {
  drivers: DriverRecordView[];
  trucks: Truck[];
  driverLeaves: DriverLeave[];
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
  if (level === 'red') return 'text-red-900 font-semibold bg-red-100/80';
  if (level === 'yellow') return 'text-yellow-900 font-semibold bg-yellow-100/80';
  return 'text-slate-800';
}

export function DriversView({
  drivers,
  trucks,
  driverLeaves,
  products = [],
  sicCatalog,
  onSaveDriver,
  onSaveDriverSic,
  onSaveDriverLicense,
  onDeleteDriver,
  isAdmin = true,
}: DriversViewProps) {
  const effectiveSicCatalog = useMemo(
    () => (sicCatalog && sicCatalog.length > 0 ? sicCatalog : CUSTOMER_SIC_CATALOG),
    [sicCatalog]
  );
  const [viewTab, setViewTab] = useState<'roster' | 'sic_matrix' | 'passes_matrix'>('roster');
  const [search, setSearch] = useState('');
  const [rosterFilter, setRosterFilter] = useState<'all' | 'active' | 'alerts'>('all');
  const [sortBy, setSortBy] = useState<DriverSortKey>('dateJoined');
  const [sortDir, setSortDir] = useState<SortDirection>('asc');
  const [editing, setEditing] = useState<DriverRecordView | null>(null);
  const [editingSection, setEditingSection] = useState<DriverModalSection>('general');
  const [detailModal, setDetailModal] = useState<{
    driver: DriverRecordView;
    mode: 'sic' | 'passes';
  } | null>(null);
  const confirmDelete = useConfirmDelete();
  const bulk = useBulkSelection<string>();
  const { pruneMissing } = bulk;

  useEffect(() => {
    pruneMissing(new Set(drivers.map((d) => d.id)));
  }, [drivers, pruneMissing]);

  const openEdit = (driver: DriverRecordView, section: DriverModalSection = 'general') => {
    setEditing(driver);
    setEditingSection(section);
  };

  const todayIso = useMemo(() => getTodayISO(), []);
  const truckMap = useMemo(() => new Map(trucks.map((t) => [t.id, t])), [trucks]);
  const activeDetailDriver = useMemo(
    () =>
      detailModal
        ? drivers.find((d) => d.id === detailModal.driver.id) ?? detailModal.driver
        : null,
    [detailModal, drivers]
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const mult = sortDir === 'asc' ? 1 : -1;
    return drivers
      .filter((driver) => {
        const alerts = countDriverComplianceAlerts(driver, todayIso, effectiveSicCatalog);
        if (rosterFilter === 'active' && driver.employmentStatus === 'NON ACTIVE') return false;
        if (rosterFilter === 'alerts' && alerts.expiredCount === 0 && alerts.expiringSoonCount === 0) {
          return false;
        }
        if (!q) return true;
        const mainTruck = driver.mainTruckId ? truckMap.get(driver.mainTruckId) : undefined;
        return (
          driver.name.toLowerCase().includes(q) ||
          (driver.newNric ?? '').toLowerCase().includes(q) ||
          (driver.workPhone ?? '').toLowerCase().includes(q) ||
          (driver.personalPhone ?? '').toLowerCase().includes(q) ||
          (driver.passportNo ?? '').toLowerCase().includes(q) ||
          (driver.staffNo ?? '').toLowerCase().includes(q) ||
          (driver.cdlNo ?? '').toLowerCase().includes(q) ||
          (driver.gdlNo ?? '').toLowerCase().includes(q) ||
          driver.homeDepot.toLowerCase().includes(q) ||
          (mainTruck?.plateNumber.toLowerCase().includes(q) ?? false) ||
          (driver.allowedProducts ?? []).some((p) => p.toLowerCase().includes(q))
        );
      })
      .sort((a, b) => {
        let cmp = 0;
        switch (sortBy) {
          case 'dateJoined':
            cmp = compareValues(a.dateJoined ?? '', b.dateJoined ?? '');
            break;
          case 'name':
            cmp = compareValues(a.name, b.name);
            break;
          case 'staffNo':
            cmp = compareValues(a.staffNo ?? '', b.staffNo ?? '');
            break;
          case 'homeDepot':
            cmp = compareValues(a.homeDepot, b.homeDepot);
            break;
          case 'availability':
            cmp = compareValues(
              a.employmentStatus === 'NON ACTIVE' ? 'non_active' : a.availability,
              b.employmentStatus === 'NON ACTIVE' ? 'non_active' : b.availability
            );
            break;
          case 'mainTruck': {
            const pA = a.mainTruckId ? truckMap.get(a.mainTruckId)?.plateNumber ?? '' : '';
            const pB = b.mainTruckId ? truckMap.get(b.mainTruckId)?.plateNumber ?? '' : '';
            cmp = compareValues(pA, pB);
            break;
          }
          case 'sicCount':
            cmp = compareValues(
              Object.keys(a.customerTrainings ?? {}).length,
              Object.keys(b.customerTrainings ?? {}).length
            );
            break;
        }
        if (cmp !== 0) return cmp * mult;
        return compareValues(a.name, b.name);
      });
  }, [drivers, search, rosterFilter, truckMap, todayIso, sortBy, sortDir, effectiveSicCatalog]);

  const visibleIds = useMemo(() => filtered.map((d) => d.id), [filtered]);
  const handleBulkDelete = () => {
    const targets = filtered.filter((d) => bulk.selectedIds.has(d.id));
    if (targets.length === 0) return;
    void confirmDelete({
      entryType: targets.length === 1 ? 'Driver' : 'Drivers',
      itemName:
        targets.length === 1 ? targets[0].name : `${targets.length} selected drivers`,
      description:
        'Selected driver profiles and their linked SIC and license/pass records will be permanently removed.',
    }).then(async (confirmed) => {
      if (!confirmed) return;
      for (const item of targets) {
        await onDeleteDriver(item.id);
      }
      bulk.clear();
    });
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <div className="inline-flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg">
            <button
              type="button"
              onClick={() => setViewTab('roster')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                viewTab === 'roster'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Driver Roster &amp; Trucks
            </button>
            <button
              type="button"
              onClick={() => setViewTab('sic_matrix')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                viewTab === 'sic_matrix'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Customer SIC ({effectiveSicCatalog.length})
            </button>
            <button
              type="button"
              onClick={() => setViewTab('passes_matrix')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                viewTab === 'passes_matrix'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              License, GDL &amp; Passes
            </button>
          </div>

          {viewTab === 'roster' && (
            <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 border border-slate-200 rounded-lg">
              {[
                { id: 'all', label: 'All' },
                { id: 'active', label: 'Active' },
                { id: 'alerts', label: 'SIC / Pass Alerts' },
              ].map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setRosterFilter(tab.id as typeof rosterFilter)}
                  className={`px-2.5 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap ${
                    rosterFilter === tab.id
                      ? 'bg-[#132a52] text-white'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="relative flex-1 sm:w-60">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              aria-label="Search drivers"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full pl-9 pr-3 py-2 text-sm bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#132a52]"
            />
          </div>

          <SortControl
            label="Sort drivers"
            options={DRIVER_SORT_OPTIONS}
            sortBy={sortBy}
            sortDir={sortDir}
            onChangeSortBy={setSortBy}
            onToggleDir={() => setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'))}
          />
        </div>
      </div>

      {isAdmin && viewTab === 'roster' && (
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
        <div className="bg-white border border-slate-200 rounded-xl p-10 text-center space-y-3">
          <h3 className="text-base font-semibold text-slate-900">No drivers match this view</h3>
          <p className="text-sm text-slate-500">
            Use the Driver Database tab to add drivers, or adjust your search filter above.
          </p>
        </div>
      ) : viewTab === 'roster' ? (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-semibold text-slate-600">
                  {isAdmin && (
                    <th className="py-3 pl-3 pr-1 w-10">
                      <input
                        type="checkbox"
                        aria-label="Select all visible drivers"
                        checked={bulk.allVisibleSelected(visibleIds)}
                        ref={(el) => {
                          if (el) el.indeterminate = bulk.someVisibleSelected(visibleIds);
                        }}
                        onChange={() => bulk.toggleAll(visibleIds)}
                        className="w-4 h-4 rounded border-slate-300 text-[#132a52] focus:ring-[#132a52]"
                      />
                    </th>
                  )}
                  <th className="py-3 px-3">Driver</th>
                  <th className="py-3 px-3">Main Truck</th>
                  <th className="py-3 px-3">Allowed Products</th>
                  <th className="py-3 px-3">SIC, License &amp; Passes</th>
                  <th className="py-3 px-3">HR / Availability</th>
                  <th className="py-3 px-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 text-sm">
                {filtered.map((driver) => {
                  const alerts = countDriverComplianceAlerts(driver, todayIso, effectiveSicCatalog);
                  const mainTruck = driver.mainTruckId ? truckMap.get(driver.mainTruckId) : undefined;
                  const activeLeave = findDriverLeaveOnDate(driver.id, todayIso, driverLeaves);
                  const trainingsCount = Object.values(driver.customerTrainings ?? {}).filter((v) =>
                    Boolean(v?.trim())
                  ).length;
                  const passesCount = Object.values(driver.driverPasses ?? {}).filter((v) =>
                    Boolean(v?.trim())
                  ).length;
                  const staffNoDisplay = (driver.staffNo || '').trim();
                  const primaryPhone = getDriverPrimaryPhone(driver);

                  return (
                    <tr
                      key={driver.id}
                      className={`transition-colors align-top ${
                        bulk.isSelected(driver.id) ? 'bg-blue-50/60' : 'hover:bg-slate-50/60'
                      }`}
                    >
                      {isAdmin && (
                        <td className="py-3 pl-3 pr-1 w-10">
                          <input
                            type="checkbox"
                            aria-label={`Select driver ${driver.name}`}
                            checked={bulk.isSelected(driver.id)}
                            onChange={() => bulk.toggleOne(driver.id)}
                            className="w-4 h-4 rounded border-slate-300 text-[#132a52] focus:ring-[#132a52]"
                          />
                        </td>
                      )}
                      <td className="py-3 px-3 whitespace-nowrap">
                        <div className="flex items-center gap-2">
                          <span className="font-medium text-slate-900">{driver.name}</span>
                          {driver.employmentStatus === 'NON ACTIVE' && (
                            <span className="text-[10px] font-semibold text-red-700 bg-red-50 border border-red-200 px-1.5 py-0.5 rounded">
                              NON ACTIVE
                            </span>
                          )}
                        </div>
                        <div className="text-xs font-mono text-slate-600 tabular-nums mt-0.5">
                          Staff No.: {staffNoDisplay || '—'}
                        </div>
                        <div className="text-xs font-mono text-slate-600 tabular-nums mt-0.5">
                          {primaryPhone.number
                            ? primaryPhone.source === 'Personal'
                              ? `Personal: ${primaryPhone.number}`
                              : `Work: ${primaryPhone.number}`
                            : 'No phone'}
                        </div>
                      </td>

                      <td className="py-3 px-3 whitespace-nowrap">
                        {mainTruck ? (
                          <div className="space-y-1">
                            <div className="font-mono text-xs font-semibold text-slate-900">
                              {mainTruck.plateNumber}
                            </div>
                            <div className="flex items-center gap-1.5 text-xs text-slate-500">
                              <span>{mainTruck.model}</span>
                              <ProductBadge product={mainTruck.mainProduct} products={products} size="xs" />
                            </div>
                          </div>
                        ) : (
                          <span className="text-xs text-slate-500">Pool / Relief Driver</span>
                        )}
                      </td>

                      <td className="py-3 px-3 max-w-[240px]">
                        <div className="flex flex-wrap gap-1">
                          {(driver.allowedProducts ?? []).length > 0 ? (
                            sortProducts(driver.allowedProducts ?? [], products).map((p) => (
                              <ProductBadge key={p} product={p} products={products} size="xs" />
                            ))
                          ) : (
                            <span className="text-xs text-slate-400">None</span>
                          )}
                        </div>
                        <div className="text-[11px] text-slate-500 mt-1">
                          {driver.hazmatCertified ? 'Hazmat Certified' : 'Standard CARGO'}
                        </div>
                      </td>

                      <td className="py-3 px-3 whitespace-nowrap">
                        <div className="flex items-center gap-1.5">
                          {alerts.redCount > 0 ? (
                            <span className="inline-flex items-center gap-1 text-xs font-semibold text-red-700">
                              <ShieldAlert className="w-3.5 h-3.5" />
                              {alerts.expiredCount > 0
                                ? `${alerts.expiredCount} expired${
                                    alerts.expiringSoonCount > 0
                                      ? ` · ${alerts.expiringSoonCount} due soon`
                                      : ''
                                  }`
                                : `${alerts.redCount} due urgent`}
                            </span>
                          ) : alerts.yellowCount > 0 ? (
                            <span className="inline-flex items-center gap-1 text-xs font-semibold text-yellow-800">
                              <AlertTriangle className="w-3.5 h-3.5" />
                              {alerts.yellowCount} due soon
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700">
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              All Valid
                            </span>
                          )}
                        </div>
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 mt-1 text-[11px] text-slate-600">
                          <button
                            type="button"
                            onClick={() => setDetailModal({ driver, mode: 'sic' })}
                            className="hover:text-[#132a52] underline decoration-slate-300 underline-offset-2 font-medium"
                          >
                            {trainingsCount > 0 ? `${trainingsCount} SICs` : '+ Add SIC'}
                          </button>
                          <span className="text-slate-300">·</span>
                          <button
                            type="button"
                            onClick={() => setDetailModal({ driver, mode: 'passes' })}
                            className="inline-flex items-center gap-1 hover:text-[#132a52] underline decoration-slate-300 underline-offset-2 font-medium"
                          >
                            <CreditCard className="w-3 h-3 text-slate-400" />
                            <span>
                              {passesCount} passes
                              {driver.jurongIslandPass?.passNo ? ' · JI' : ''}
                            </span>
                          </button>
                        </div>
                      </td>

                      <td className="py-3 px-3 whitespace-nowrap text-xs">
                        {activeLeave ? (
                          <div>
                            <div className="font-semibold text-red-700">
                              On {LEAVE_TYPE_LABELS[activeLeave.leaveType]}
                            </div>
                            <div className="font-mono text-[11px] text-slate-500 tabular-nums">
                              Until {activeLeave.endDate}
                            </div>
                          </div>
                        ) : (
                          <span className="text-slate-700 capitalize">
                            {driver.availability.replace('_', ' ')}
                          </span>
                        )}
                      </td>

                      <td className="py-3 px-3 whitespace-nowrap text-right">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => openEdit(driver, 'general')}
                            aria-label={`Edit ${driver.name}`}
                            className="p-1.5 text-slate-500 hover:text-[#132a52] rounded-lg"
                          >
                            <Pencil className="w-4 h-4" />
                          </button>
                          {isAdmin && (
                            <button
                              type="button"
                              onClick={() => {
                                void confirmDelete({
                                  entryType: 'Driver',
                                  itemName: driver.name,
                                  description:
                                    'This driver profile and its linked SIC and license/pass records will be permanently removed.',
                                }).then((confirmed) => {
                                  if (confirmed) void onDeleteDriver(driver.id);
                                });
                              }}
                              aria-label={`Delete ${driver.name}`}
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
      ) : viewTab === 'sic_matrix' ? (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
            <span className="font-semibold text-slate-900">
              SPECIFIC TRAINING REQUIRED BY CUSTOMER (LINKED SIC TABLE)
            </span>
            <span>
              Red dates = expired Exp Date · Attd Date = one-time attendance recorded · Click a row to edit
            </span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-100/80 font-semibold text-slate-700">
                  <th className="py-2.5 px-3 sticky left-0 bg-slate-100 z-10 border-r border-slate-200 min-w-[150px]">
                    Driver
                  </th>
                  {effectiveSicCatalog.map((spec) => (
                    <th
                      key={spec.key}
                      className="py-2.5 px-2.5 text-center whitespace-nowrap border-r border-slate-200 last:border-r-0 min-w-[96px]"
                    >
                      <div className="text-slate-900">{spec.label}</div>
                      <div
                        className={`text-[10px] font-normal ${
                          spec.dateType === 'exp' ? 'text-red-700' : 'text-slate-600'
                        }`}
                      >
                        {spec.dateType === 'exp' ? '(Exp Date)' : '(Attd Date)'}
                      </div>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {filtered.map((driver) => (
                  <tr key={driver.id} className="hover:bg-slate-50/70">
                    <td className="py-2.5 px-3 sticky left-0 bg-white z-10 border-r border-slate-200 whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => openEdit(driver, 'sic')}
                        className="font-medium text-slate-900 hover:text-[#132a52] text-left"
                      >
                        {driver.name}
                      </button>
                    </td>
                    {effectiveSicCatalog.map((spec) => {
                      const dateStr = driver.customerTrainings?.[spec.key] ?? '';
                      const check = dateStr
                        ? evaluateCustomerSicForDriver(
                            driver,
                            spec.key,
                            todayIso,
                            effectiveSicCatalog
                          )
                        : null;
                      const level =
                        dateStr && spec.dateType === 'exp'
                          ? getExpiryHighlightLevel(
                              diffDaysISO(todayIso, dateStr),
                              EXPIRY_WARNING_DAYS.default
                            )
                          : 'none';
                      return (
                        <td
                          key={spec.key}
                          onClick={() => openEdit(driver, 'sic')}
                          className={`py-2.5 px-2 text-center font-mono tabular-nums whitespace-nowrap border-r border-slate-200 last:border-r-0 cursor-pointer ${
                            !dateStr
                              ? 'text-slate-400'
                              : !check?.eligible || level === 'red'
                              ? 'text-red-900 font-semibold bg-red-100/80'
                              : level === 'yellow' || check?.warning
                              ? 'text-yellow-900 font-semibold bg-yellow-100/80'
                              : 'text-slate-800'
                          }`}
                        >
                          {dateStr || '-'}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
            <span className="font-semibold text-slate-900">
              DRIVING LICENSE, GDL, MEDICAL &amp; TERMINAL PASSES (LINKED TABLE)
            </span>
            <span>
              Click any driver row to edit CDL, GDL, Medical Check-up, terminal passes &amp; Jurong Island Pass
            </span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-100/80 font-semibold text-slate-700">
                  <th className="py-2.5 px-3 sticky left-0 bg-slate-100 z-10 border-r border-slate-200 min-w-[140px]">
                    Driver
                  </th>
                  <th className="py-2.5 px-2.5 text-left whitespace-nowrap border-r border-slate-200 bg-[#e8eef7]/70 min-w-[100px]">
                    CDL No.
                  </th>
                  <th className="py-2.5 px-2.5 text-center whitespace-nowrap border-r border-slate-200 bg-[#e8eef7]/70 min-w-[96px]">
                    CDL Expiry
                  </th>
                  <th className="py-2.5 px-2.5 text-left whitespace-nowrap border-r border-slate-200 bg-[#e8eef7]/70 min-w-[100px]">
                    GDL No.
                  </th>
                  <th className="py-2.5 px-2.5 text-center whitespace-nowrap border-r border-slate-200 bg-[#e8eef7]/70 min-w-[96px]">
                    GDL Expiry
                  </th>
                  <th className="py-2.5 px-2.5 text-center whitespace-nowrap border-r border-slate-200 bg-[#e8eef7]/70 min-w-[96px]">
                    Medical Exp
                  </th>
                  {DRIVER_PASS_CATALOG.map((pass) => (
                    <th
                      key={pass.key}
                      className="py-2.5 px-2.5 text-center whitespace-nowrap border-r border-slate-200 min-w-[96px]"
                    >
                      <div className="text-slate-900">{pass.label}</div>
                      <div className="text-[10px] font-normal text-slate-600">
                        Alert {getExpiryWarningThresholdLabel(getPassExpiryWarningDays(pass.key))}
                      </div>
                    </th>
                  ))}
                  <th className="py-2.5 px-2.5 text-left whitespace-nowrap border-r border-slate-200 min-w-[130px] bg-indigo-50/60">
                    <div className="text-slate-900">Jurong Island Pass</div>
                    <div className="text-[10px] font-normal text-slate-600">Pass No</div>
                  </th>
                  <th className="py-2.5 px-2.5 text-left whitespace-nowrap border-r border-slate-200 min-w-[100px] bg-indigo-50/60">
                    Sponsored By
                  </th>
                  <th className="py-2.5 px-2.5 text-center whitespace-nowrap border-r border-slate-200 min-w-[96px] bg-indigo-50/60">
                    Issued On
                  </th>
                  <th className="py-2.5 px-2.5 text-center whitespace-nowrap min-w-[96px] bg-indigo-50/60">
                    JI Expiry
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {filtered.map((driver) => {
                  const jip = driver.jurongIslandPass;
                  const jipCheck = jip?.passNo
                    ? evaluateJurongIslandPassForDate(driver, todayIso)
                    : null;
                  return (
                    <tr key={driver.id} className="hover:bg-slate-50/70">
                      <td className="py-2.5 px-3 sticky left-0 bg-white z-10 border-r border-slate-200 whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => openEdit(driver, 'license')}
                          className="font-medium text-slate-900 hover:text-[#132a52] text-left"
                        >
                          {driver.name}
                        </button>
                      </td>

                      <td
                        onClick={() => openEdit(driver, 'license')}
                        className="py-2.5 px-2.5 font-mono whitespace-nowrap border-r border-slate-200 cursor-pointer text-slate-800"
                      >
                        {driver.cdlNo || '-'}
                      </td>
                      <td
                        onClick={() => openEdit(driver, 'license')}
                        className={`py-2.5 px-2 text-center font-mono tabular-nums whitespace-nowrap border-r border-slate-200 cursor-pointer ${getExpiryCellClass(
                          driver.cdlExpiry,
                          todayIso
                        )}`}
                      >
                        {driver.cdlExpiry || '-'}
                      </td>
                      <td
                        onClick={() => openEdit(driver, 'license')}
                        className="py-2.5 px-2.5 font-mono whitespace-nowrap border-r border-slate-200 cursor-pointer text-slate-800"
                      >
                        {driver.gdlNo || '-'}
                      </td>
                      <td
                        onClick={() => openEdit(driver, 'license')}
                        className={`py-2.5 px-2 text-center font-mono tabular-nums whitespace-nowrap border-r border-slate-200 cursor-pointer ${getExpiryCellClass(
                          driver.gdlExpiry,
                          todayIso
                        )}`}
                      >
                        {driver.gdlExpiry || '-'}
                      </td>
                      <td
                        onClick={() => openEdit(driver, 'license')}
                        className={`py-2.5 px-2 text-center font-mono tabular-nums whitespace-nowrap border-r border-slate-200 cursor-pointer ${getExpiryCellClass(
                          driver.medicalCheckupExpiry,
                          todayIso,
                          EXPIRY_WARNING_DAYS.medical
                        )}`}
                      >
                        {driver.medicalCheckupExpiry || '-'}
                      </td>

                      {DRIVER_PASS_CATALOG.map((pass) => {
                        const dateStr = driver.driverPasses?.[pass.key] ?? '';
                        const check = dateStr
                          ? evaluateDriverPassForDate(driver, pass.key, todayIso)
                          : null;
                        const level = dateStr
                          ? getExpiryHighlightLevel(
                              diffDaysISO(todayIso, dateStr),
                              getPassExpiryWarningDays(pass.key)
                            )
                          : 'none';
                        return (
                          <td
                            key={pass.key}
                            onClick={() => openEdit(driver, 'license')}
                            className={`py-2.5 px-2 text-center font-mono tabular-nums whitespace-nowrap border-r border-slate-200 cursor-pointer ${
                              !dateStr
                                ? 'text-slate-400'
                                : !check?.eligible || level === 'red'
                                ? 'text-red-900 font-semibold bg-red-100/80'
                                : level === 'yellow' || check?.warning
                                ? 'text-yellow-900 font-semibold bg-yellow-100/80'
                                : 'text-slate-800'
                            }`}
                          >
                            {dateStr || '-'}
                          </td>
                        );
                      })}

                      <td
                        onClick={() => openEdit(driver, 'license')}
                        className="py-2.5 px-2.5 font-mono tabular-nums whitespace-nowrap border-r border-slate-200 cursor-pointer text-slate-900"
                      >
                        {jip?.passNo || '-'}
                      </td>
                      <td
                        onClick={() => openEdit(driver, 'license')}
                        className="py-2.5 px-2.5 whitespace-nowrap border-r border-slate-200 cursor-pointer text-slate-700"
                      >
                        {jip?.sponsoredBy || '-'}
                      </td>
                      <td
                        onClick={() => openEdit(driver, 'license')}
                        className="py-2.5 px-2 text-center font-mono tabular-nums whitespace-nowrap border-r border-slate-200 cursor-pointer text-slate-600"
                      >
                        {jip?.issuedOn || '-'}
                      </td>
                      <td
                        onClick={() => openEdit(driver, 'license')}
                        className={`py-2.5 px-2 text-center font-mono tabular-nums whitespace-nowrap cursor-pointer ${
                          !jip?.expiryDate
                            ? 'text-slate-400'
                            : !jipCheck?.eligible ||
                              getExpiryHighlightLevel(
                                diffDaysISO(todayIso, jip.expiryDate),
                                EXPIRY_WARNING_DAYS.default
                              ) === 'red'
                            ? 'text-red-900 font-semibold bg-red-100/80'
                            : getExpiryHighlightLevel(
                                diffDaysISO(todayIso, jip.expiryDate),
                                EXPIRY_WARNING_DAYS.default
                              ) === 'yellow' || jipCheck?.warning
                            ? 'text-yellow-900 font-semibold bg-yellow-100/80'
                            : 'text-slate-800'
                        }`}
                      >
                        {jip?.expiryDate || '-'}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {detailModal && activeDetailDriver && (
        <DriverComplianceDetailModal
          driver={activeDetailDriver}
          mode={detailModal.mode}
          sicCatalog={effectiveSicCatalog}
          todayIso={todayIso}
          onClose={() => setDetailModal(null)}
          onSaveSic={onSaveDriverSic}
          onEdit={() => {
            const targetDriver = activeDetailDriver;
            const targetSection: DriverModalSection =
              detailModal.mode === 'sic' ? 'sic' : 'license';
            setDetailModal(null);
            openEdit(targetDriver, targetSection);
          }}
        />
      )}

      {editing && (
        <DriverFormModal
          driver={editing}
          trucks={trucks}
          products={products}
          sicCatalog={[...effectiveSicCatalog]}
          initialSection={editingSection}
          onClose={() => setEditing(null)}
          onSave={onSaveDriver}
          onSaveLicense={onSaveDriverLicense}
          onSaveSic={onSaveDriverSic}
        />
      )}
    </div>
  );
}

function DriverComplianceDetailModal({
  driver,
  mode,
  sicCatalog,
  todayIso,
  onClose,
  onSaveSic,
  onEdit,
}: {
  driver: DriverRecordView;
  mode: 'sic' | 'passes';
  sicCatalog: readonly CustomerSicSpec[];
  todayIso: string;
  onClose: () => void;
  onSaveSic: (driverId: string, trainings: Record<string, string>) => Promise<void>;
  onEdit: () => void;
}) {
  const [newSicKey, setNewSicKey] = useState('');
  const [newSicDate, setNewSicDate] = useState('');
  const [editingRowKey, setEditingRowKey] = useState<string | null>(null);
  const [editingRowDate, setEditingRowDate] = useState('');
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  const availableSicSpecs = useMemo(
    () =>
      mode === 'sic' ? getAvailableDriverSicSpecs(driver.customerTrainings, sicCatalog) : [],
    [mode, driver.customerTrainings, sicCatalog]
  );

  const selectedAddSicSpec = useMemo(
    () => availableSicSpecs.find((s) => s.key === newSicKey) ?? null,
    [availableSicSpecs, newSicKey]
  );

  const rows = useMemo(() => {
    const items: Array<{
      id: string;
      label: string;
      subtitle: string;
      date: string;
      daysLeft: number | null;
      status: 'expired' | 'red' | 'yellow' | 'valid' | 'attended';
      statusText: string;
    }> = [];

    if (mode === 'sic') {
      const resolved = buildDriverSicEntries(driver.customerTrainings, sicCatalog, todayIso);
      for (const entry of resolved) {
        items.push({
          id: entry.key,
          label: entry.label,
          subtitle: entry.dateType === 'attd' ? 'Attendance Date' : 'Expiry Date',
          date: entry.date,
          daysLeft: entry.daysLeft,
          status: entry.status,
          statusText: entry.statusText,
        });
      }
    } else {
      const seenPassKeys = new Set<string>();
      for (const pass of DRIVER_PASS_CATALOG) {
        const dateStr = driver.driverPasses?.[pass.key]?.trim() ?? '';
        if (!dateStr) continue;
        seenPassKeys.add(pass.key);
        const warnDays = getPassExpiryWarningDays(pass.key);
        const days = diffDaysISO(todayIso, dateStr);
        const level = getExpiryHighlightLevel(days, warnDays);
        const status =
          days !== null && days < 0
            ? 'expired'
            : level === 'red'
            ? 'red'
            : level === 'yellow'
            ? 'yellow'
            : 'valid';
        items.push({
          id: pass.key,
          label: pass.label,
          subtitle: `Alert ${getExpiryWarningThresholdLabel(warnDays)}`,
          date: dateStr,
          daysLeft: days,
          status,
          statusText:
            days === null
              ? 'Recorded'
              : days < 0
              ? `Expired (${Math.abs(days)}d ago)`
              : days === 0
              ? 'Expires today'
              : level === 'red'
              ? `Urgent (${days}d left)`
              : level === 'yellow'
              ? `Due soon (${days}d left)`
              : `Valid (${days}d left)`,
        });
      }
      for (const [key, rawDate] of Object.entries(driver.driverPasses ?? {})) {
        const dateStr = rawDate?.trim();
        if (!dateStr || seenPassKeys.has(key)) continue;
        const warnDays = getPassExpiryWarningDays(key);
        const days = diffDaysISO(todayIso, dateStr);
        const level = getExpiryHighlightLevel(days, warnDays);
        items.push({
          id: key,
          label: key,
          subtitle: 'Terminal Pass',
          date: dateStr,
          daysLeft: days,
          status:
            days !== null && days < 0
              ? 'expired'
              : level === 'red'
              ? 'red'
              : level === 'yellow'
              ? 'yellow'
              : 'valid',
          statusText:
            days === null
              ? 'Recorded'
              : days < 0
              ? `Expired (${Math.abs(days)}d ago)`
              : `Valid (${days}d left)`,
        });
      }
      const jip = driver.jurongIslandPass;
      if (jip?.passNo?.trim() || jip?.expiryDate?.trim()) {
        const dateStr = jip.expiryDate?.trim() ?? '';
        const days = dateStr ? diffDaysISO(todayIso, dateStr) : null;
        const level = dateStr
          ? getExpiryHighlightLevel(days, EXPIRY_WARNING_DAYS.default)
          : 'none';
        const status =
          days !== null && days < 0
            ? 'expired'
            : level === 'red'
            ? 'red'
            : level === 'yellow'
            ? 'yellow'
            : 'valid';
        items.push({
          id: 'jurong_island_pass',
          label: 'Jurong Island Pass',
          subtitle: [
            jip.passNo ? `No. ${jip.passNo}` : '',
            jip.sponsoredBy ? `Sponsor: ${jip.sponsoredBy}` : '',
          ]
            .filter(Boolean)
            .join(' · ') || 'Jurong Island',
          date: dateStr || 'No expiry date',
          daysLeft: days,
          status,
          statusText:
            !dateStr
              ? 'No expiry date'
              : days === null
              ? 'Recorded'
              : days < 0
              ? `Expired (${Math.abs(days)}d ago)`
              : days === 0
              ? 'Expires today'
              : level === 'red'
              ? `Urgent (${days}d left)`
              : level === 'yellow'
              ? `Due soon (${days}d left)`
              : `Valid (${days}d left)`,
        });
      }
    }

    const rank: Record<typeof items[number]['status'], number> = {
      expired: 0,
      red: 1,
      yellow: 2,
      valid: 3,
      attended: 4,
    };
    return items.sort((a, b) => {
      if (rank[a.status] !== rank[b.status]) return rank[a.status] - rank[b.status];
      if (a.daysLeft !== null && b.daysLeft !== null) return a.daysLeft - b.daysLeft;
      return a.label.localeCompare(b.label);
    });
  }, [driver, mode, sicCatalog, todayIso]);

  const handleQuickAddSic = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newSicKey) {
      setActionError('Select an SIC training from the database first.');
      return;
    }
    if (!newSicDate.trim()) {
      setActionError('Select the expiry or attendance date.');
      return;
    }
    setBusy(true);
    setActionError(null);
    try {
      const next = upsertDriverSicTraining(driver.customerTrainings, newSicKey, newSicDate);
      await onSaveSic(driver.id, next);
      setNewSicKey('');
      setNewSicDate('');
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Could not add SIC training.');
    } finally {
      setBusy(false);
    }
  };

  const handleQuickSaveEditSic = async (sicKey: string) => {
    if (!editingRowDate.trim()) {
      setActionError('Select a date before saving.');
      return;
    }
    setBusy(true);
    setActionError(null);
    try {
      const next = upsertDriverSicTraining(driver.customerTrainings, sicKey, editingRowDate);
      await onSaveSic(driver.id, next);
      setEditingRowKey(null);
      setEditingRowDate('');
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Could not update SIC training.');
    } finally {
      setBusy(false);
    }
  };

  const handleQuickDeleteSic = async (sicKey: string) => {
    setBusy(true);
    setActionError(null);
    try {
      const next = removeDriverSicTraining(driver.customerTrainings, sicKey);
      await onSaveSic(driver.id, next);
      if (editingRowKey === sicKey) {
        setEditingRowKey(null);
        setEditingRowDate('');
      }
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Could not delete SIC training.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="driver-compliance-detail-title"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50"
    >
      <div className="bg-white border border-slate-200 rounded-xl w-full max-w-2xl max-h-[85vh] flex flex-col shadow-xl">
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-3 shrink-0">
          <div>
            <h2
              id="driver-compliance-detail-title"
              className="text-lg font-semibold text-slate-900"
            >
              {mode === 'sic' ? 'Driver SIC Trainings' : 'Terminal & Safety Passes'} · {driver.name}
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              {mode === 'sic'
                ? 'Add SIC from your SIC Trainings database, or edit and delete entries anytime.'
                : 'Expired and due soon items are listed first.'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close compliance detail dialog"
            className="p-2 text-slate-400 hover:text-slate-700 rounded-lg shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-6 overflow-y-auto space-y-4">
          {actionError && (
            <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-xs text-red-800">
              {actionError}
            </div>
          )}

          {mode === 'sic' && (
            <form
              onSubmit={(e) => void handleQuickAddSic(e)}
              className="p-3.5 bg-slate-50 border border-slate-200 rounded-xl space-y-2.5"
            >
              <div className="text-xs font-semibold text-slate-900 uppercase tracking-wide">
                Add SIC from Database
              </div>
              {availableSicSpecs.length === 0 ? (
                <div className="text-xs text-slate-600 bg-white border border-slate-200 rounded-lg px-3 py-2">
                  All SIC trainings from your database are already added for this driver.
                </div>
              ) : (
                <div className="flex flex-col sm:flex-row sm:items-end gap-2.5">
                  <div className="flex-1 min-w-0">
                    <label
                      htmlFor="detail-add-sic-select"
                      className="block text-xs font-medium text-slate-700 mb-1"
                    >
                      SIC Training
                    </label>
                    <select
                      id="detail-add-sic-select"
                      value={newSicKey}
                      onChange={(e) => {
                        setNewSicKey(e.target.value);
                        setActionError(null);
                      }}
                      disabled={busy}
                      className="w-full px-2.5 py-1.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#132a52]"
                    >
                      <option value="">Select SIC Training...</option>
                      {availableSicSpecs.map((spec) => (
                        <option key={spec.key} value={spec.key}>
                          {spec.label} ({spec.dateType === 'exp' ? 'Exp Date' : 'Attd Date'})
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="sm:w-40">
                    <label
                      htmlFor="detail-add-sic-date"
                      className="block text-xs font-medium text-slate-700 mb-1"
                    >
                      {selectedAddSicSpec
                        ? selectedAddSicSpec.dateType === 'exp'
                          ? 'Expiry Date'
                          : 'Attendance Date'
                        : 'SIC Date'}
                    </label>
                    <input
                      id="detail-add-sic-date"
                      type="date"
                      value={newSicDate}
                      onChange={(e) => {
                        setNewSicDate(e.target.value);
                        setActionError(null);
                      }}
                      disabled={busy}
                      className="w-full px-2.5 py-1.5 text-sm font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#132a52]"
                    />
                  </div>

                  <button
                    type="submit"
                    disabled={busy}
                    className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-[#132a52] rounded-lg hover:bg-[#0e1f3d] disabled:opacity-50 whitespace-nowrap shrink-0"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Add SIC
                  </button>
                </div>
              )}
            </form>
          )}

          {rows.length === 0 ? (
            <div className="py-8 text-center text-sm text-slate-500 border border-dashed border-slate-300 rounded-xl bg-slate-50">
              No {mode === 'sic' ? 'SIC trainings' : 'terminal passes'} recorded yet for{' '}
              {driver.name}.
            </div>
          ) : (
            <div className="border border-slate-200 rounded-lg overflow-hidden divide-y divide-slate-200">
              {rows.map((row) => {
                const isEditingRow = mode === 'sic' && editingRowKey === row.id;
                return (
                  <div
                    key={row.id}
                    className={`px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-sm ${
                      row.status === 'expired' || row.status === 'red'
                        ? 'bg-red-50/80'
                        : row.status === 'yellow'
                        ? 'bg-yellow-50/80'
                        : 'bg-white'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="font-semibold text-slate-900">{row.label}</div>
                      <div className="text-xs text-slate-500">{row.subtitle}</div>
                    </div>

                    {isEditingRow ? (
                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        <input
                          type="date"
                          aria-label={`Edit date for ${row.label}`}
                          value={editingRowDate}
                          onChange={(e) => setEditingRowDate(e.target.value)}
                          disabled={busy}
                          className="px-2.5 py-1 text-xs font-mono bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-[#132a52]"
                        />
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void handleQuickSaveEditSic(row.id)}
                          aria-label={`Save ${row.label} SIC date`}
                          className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-white bg-emerald-700 rounded-md hover:bg-emerald-800 disabled:opacity-50"
                        >
                          <Check className="w-3.5 h-3.5" />
                          Save
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => {
                            setEditingRowKey(null);
                            setEditingRowDate('');
                          }}
                          className="px-2 py-1 text-xs font-medium text-slate-600 bg-white border border-slate-300 rounded-md hover:bg-slate-100"
                        >
                          Cancel
                        </button>
                      </div>
                    ) : (
                      <div className="flex items-center gap-3 shrink-0">
                        <div className="text-right">
                          <div className="font-mono text-xs font-semibold text-slate-900 tabular-nums">
                            {row.date}
                          </div>
                          <div
                            className={`text-xs font-semibold ${
                              row.status === 'expired' || row.status === 'red'
                                ? 'text-red-700'
                                : row.status === 'yellow'
                                ? 'text-yellow-800'
                                : row.status === 'valid'
                                ? 'text-emerald-700'
                                : 'text-slate-600'
                            }`}
                          >
                            {row.statusText}
                          </div>
                        </div>

                        {mode === 'sic' && (
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => {
                                setEditingRowKey(row.id);
                                setEditingRowDate(row.date);
                                setActionError(null);
                              }}
                              aria-label={`Edit ${row.label} SIC`}
                              title="Edit SIC date"
                              className="p-1.5 text-slate-600 hover:text-[#132a52] bg-white border border-slate-200 rounded-lg hover:bg-slate-50"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => void handleQuickDeleteSic(row.id)}
                              aria-label={`Delete ${row.label} SIC`}
                              title="Delete SIC from driver"
                              className="p-1.5 text-red-700 hover:text-red-800 bg-white border border-red-200 rounded-lg hover:bg-red-50"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <div className="px-6 py-3 border-t border-slate-200 flex items-center justify-end gap-2.5 shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50"
          >
            Close
          </button>
          {mode === 'passes' && (
            <button
              type="button"
              onClick={onEdit}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-white bg-[#132a52] rounded-lg hover:bg-[#0e1f3d]"
            >
              <Pencil className="w-3.5 h-3.5" />
              Edit Passes
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
