import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  CalendarOff,
  Pencil,
  Plus,
  Search,
  SlidersHorizontal,
  Stethoscope,
  Trash2,
  X,
} from 'lucide-react';
import {
  DEFAULT_ANNUAL_LEAVE_DAYS,
  DEFAULT_MC_DAYS,
  LEAVE_TYPE_LABELS,
  type Driver,
  type DriverLeave,
  type LeaveType,
  type Truck,
  type VehicleExpiryRecord,
} from '../types/logistics';
import {
  diffDaysISO,
  getDriverUnitCode,
  getTodayISO,
  sortDriversByUnitCode,
} from '../utils/dispatchEngine';
import { calculateDriverYearlyLeaveSummary } from '../utils/routeOptimizer';
import { BulkActionBar, useBulkSelection } from './BulkActionBar';
import { useConfirmDelete } from './ConfirmDeleteModal';
import { RequiredMark } from './RequiredMark';
import { SortControl, compareValues, type SortDirection, type SortOption } from './SortControl';

type BalanceSortKey = 'name' | 'annualRemaining' | 'mcRemaining' | 'annualUsed' | 'mcUsed';
type LeaveSortKey = 'startDate' | 'endDate' | 'driverName' | 'leaveType';

const BALANCE_SORT_OPTIONS: SortOption<BalanceSortKey>[] = [
  { value: 'name', label: 'Driver Name' },
  { value: 'annualRemaining', label: 'AL Remaining' },
  { value: 'mcRemaining', label: 'MC Remaining' },
  { value: 'annualUsed', label: 'AL Used' },
  { value: 'mcUsed', label: 'MC Used' },
];

const LEAVE_SORT_OPTIONS: SortOption<LeaveSortKey>[] = [
  { value: 'startDate', label: 'Start Date' },
  { value: 'endDate', label: 'End Date' },
  { value: 'driverName', label: 'Driver Name' },
  { value: 'leaveType', label: 'Leave Type' },
];

interface HrLeaveViewProps {
  drivers: Driver[];
  trucks?: Truck[];
  vehicleExpiryRecords?: VehicleExpiryRecord[];
  driverLeaves: DriverLeave[];
  onSaveLeave: (input: Omit<DriverLeave, 'id' | 'ownerId'> & { id?: string }) => Promise<void>;
  onDeleteLeave: (id: string) => Promise<void>;
  onSaveDriver: (input: Omit<Driver, 'id' | 'ownerId'> & { id?: string }) => Promise<void>;
}

export function HrLeaveView({
  drivers,
  trucks = [],
  vehicleExpiryRecords = [],
  driverLeaves,
  onSaveLeave,
  onDeleteLeave,
  onSaveDriver,
}: HrLeaveViewProps) {
  const todayIso = useMemo(() => getTodayISO(), []);
  const currentYear = Number(todayIso.slice(0, 4)) || 2026;
  const [selectedYear, setSelectedYear] = useState<number>(currentYear);
  const [typeFilter, setTypeFilter] = useState<'all' | 'mc' | 'annual_leave' | 'other'>('all');
  const [search, setSearch] = useState('');
  const [balanceSortBy, setBalanceSortBy] = useState<BalanceSortKey>('name');
  const [balanceSortDir, setBalanceSortDir] = useState<SortDirection>('asc');
  const [leaveSortBy, setLeaveSortBy] = useState<LeaveSortKey>('startDate');
  const [leaveSortDir, setLeaveSortDir] = useState<SortDirection>('desc');
  const [editing, setEditing] = useState<DriverLeave | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [allowanceDriver, setAllowanceDriver] = useState<Driver | null>(null);
  const confirmDelete = useConfirmDelete();
  const bulk = useBulkSelection<string>();
  const { pruneMissing } = bulk;

  useEffect(() => {
    pruneMissing(new Set(driverLeaves.map((lv) => lv.id)));
  }, [driverLeaves, pruneMissing]);

  const driverMap = useMemo(() => new Map(drivers.map((d) => [d.id, d])), [drivers]);

  const yearOptions = useMemo(() => {
    const years = new Set<number>([currentYear - 1, currentYear, currentYear + 1]);
    for (const lv of driverLeaves) {
      const sy = Number(lv.startDate.slice(0, 4));
      const ey = Number(lv.endDate.slice(0, 4));
      if (sy > 2000) years.add(sy);
      if (ey > 2000) years.add(ey);
    }
    return Array.from(years).sort((a, b) => a - b);
  }, [currentYear, driverLeaves]);

  const driverBalances = useMemo(() => {
    const mult = balanceSortDir === 'asc' ? 1 : -1;
    return drivers
      .map((driver) => ({
        driver,
        summary: calculateDriverYearlyLeaveSummary(driver, driverLeaves, selectedYear),
      }))
      .sort((a, b) => {
        const cmp =
          balanceSortBy === 'name'
            ? compareValues(a.driver.name, b.driver.name)
            : compareValues(a.summary[balanceSortBy], b.summary[balanceSortBy]);
        if (cmp !== 0) return cmp * mult;
        return compareValues(a.driver.name, b.driver.name);
      });
  }, [drivers, driverLeaves, selectedYear, balanceSortBy, balanceSortDir]);

  const metrics = useMemo(() => {
    const offTodayDriverIds = new Set(
      driverLeaves
        .filter((lv) => lv.startDate <= todayIso && todayIso <= lv.endDate)
        .map((lv) => lv.driverId)
    );
    const mcDaysInYear = driverBalances.reduce((sum, item) => sum + item.summary.mcUsed, 0);
    const annualDaysInYear = driverBalances.reduce((sum, item) => sum + item.summary.annualUsed, 0);
    const extraDaysGranted = driverBalances.reduce(
      (sum, item) => sum + item.summary.annualExtra + item.summary.mcExtra,
      0
    );
    return {
      offToday: offTodayDriverIds.size,
      mcDaysInYear,
      annualDaysInYear,
      extraDaysGranted,
    };
  }, [driverLeaves, driverBalances, todayIso]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const mult = leaveSortDir === 'asc' ? 1 : -1;
    return [...driverLeaves]
      .filter((lv) => {
        if (typeFilter === 'mc' && lv.leaveType !== 'mc') return false;
        if (typeFilter === 'annual_leave' && lv.leaveType !== 'annual_leave') return false;
        if (
          typeFilter === 'other' &&
          lv.leaveType !== 'emergency_leave' &&
          lv.leaveType !== 'unpaid_leave'
        ) {
          return false;
        }
        if (!q) return true;
        const drvName = driverMap.get(lv.driverId)?.name.toLowerCase() ?? '';
        return (
          drvName.includes(q) ||
          LEAVE_TYPE_LABELS[lv.leaveType].toLowerCase().includes(q) ||
          lv.notes.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => {
        let cmp = 0;
        if (leaveSortBy === 'driverName') {
          cmp = compareValues(
            driverMap.get(a.driverId)?.name ?? '',
            driverMap.get(b.driverId)?.name ?? ''
          );
        } else if (leaveSortBy === 'leaveType') {
          cmp = compareValues(LEAVE_TYPE_LABELS[a.leaveType], LEAVE_TYPE_LABELS[b.leaveType]);
        } else {
          cmp = compareValues(a[leaveSortBy], b[leaveSortBy]);
        }
        if (cmp !== 0) return cmp * mult;
        return compareValues(b.startDate, a.startDate);
      });
  }, [driverLeaves, typeFilter, search, driverMap, leaveSortBy, leaveSortDir]);

  const visibleIds = useMemo(() => filtered.map((lv) => lv.id), [filtered]);
  const handleBulkDelete = () => {
    const targets = filtered.filter((lv) => bulk.selectedIds.has(lv.id));
    if (targets.length === 0) return;
    void confirmDelete({
      entryType: targets.length === 1 ? 'Leave / MC Record' : 'Leave / MC Records',
      itemName:
        targets.length === 1
          ? `${driverMap.get(targets[0].driverId)?.name ?? 'Driver'} · ${LEAVE_TYPE_LABELS[targets[0].leaveType]} (${targets[0].startDate})`
          : `${targets.length} selected leave records`,
    }).then(async (confirmed) => {
      if (!confirmed) return;
      for (const item of targets) {
        await onDeleteLeave(item.id);
      }
      bulk.clear();
    });
  };

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 lg:grid-cols-4 bg-white border border-slate-200 rounded-xl divide-y lg:divide-y-0 lg:divide-x divide-slate-200">
        <div className="p-4 space-y-1">
          <p className="text-xs font-medium text-slate-500">On Leave / MC Today</p>
          <p
            className={`text-2xl font-bold tabular-nums ${
              metrics.offToday > 0 ? 'text-amber-700' : 'text-slate-900'
            }`}
          >
            {metrics.offToday}
          </p>
          <p className="text-xs text-slate-500">Blocked from today&apos;s dispatch</p>
        </div>

        <div className="p-4 space-y-1">
          <p className="text-xs font-medium text-slate-500">Annual Leave Used ({selectedYear})</p>
          <p className="text-2xl font-bold text-slate-900 tabular-nums">
            {metrics.annualDaysInYear} d
          </p>
          <p className="text-xs text-slate-500">Across all fleet drivers</p>
        </div>

        <div className="p-4 space-y-1">
          <p className="text-xs font-medium text-slate-500">MC Days Taken ({selectedYear})</p>
          <p className="text-2xl font-bold text-slate-900 tabular-nums">{metrics.mcDaysInYear} d</p>
          <p className="text-xs text-slate-500">Total medical leave days</p>
        </div>

        <div className="p-4 space-y-1">
          <p className="text-xs font-medium text-slate-500">Extra Leave Allowed</p>
          <p className="text-2xl font-bold text-blue-700 tabular-nums">
            +{metrics.extraDaysGranted} d
          </p>
          <p className="text-xs text-slate-500">Discretionary extra AL &amp; MC</p>
        </div>
      </div>

      {/* Yearly Leave & MC Entitlement Tracker */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">
              Yearly Annual Leave &amp; MC Balance ({selectedYear})
            </h2>
            <p className="text-xs text-slate-500">
              Tracks used vs total allowance (Base + Extra) per driver. Grant extra leaves when needed.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2.5">
            <SortControl
              label="Sort driver leave balances"
              options={BALANCE_SORT_OPTIONS}
              sortBy={balanceSortBy}
              sortDir={balanceSortDir}
              onChangeSortBy={setBalanceSortBy}
              onToggleDir={() => setBalanceSortDir((d) => (d === 'asc' ? 'desc' : 'asc'))}
            />
            <div className="flex items-center gap-2">
              <label htmlFor="hr-year-select" className="text-xs font-medium text-slate-600">
                Year
              </label>
              <select
                id="hr-year-select"
                value={selectedYear}
                onChange={(e) => setSelectedYear(Number(e.target.value))}
                className="px-2.5 py-1.5 text-xs font-mono bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#132a52]"
              >
                {yearOptions.map((y) => (
                  <option key={y} value={y}>
                    {y}
                  </option>
                ))}
              </select>
            </div>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/50 text-xs font-semibold text-slate-600">
                <th className="py-2.5 px-4">Driver</th>
                <th className="py-2.5 px-4">Annual Leave (Used / Allowed)</th>
                <th className="py-2.5 px-4">AL Remaining</th>
                <th className="py-2.5 px-4">MC (Used / Allowed)</th>
                <th className="py-2.5 px-4">MC Remaining</th>
                <th className="py-2.5 px-4">Other (EL / Unpaid)</th>
                <th className="py-2.5 px-4 text-right">Allowance</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 text-sm">
              {driverBalances.map(({ driver, summary }) => (
                <tr key={driver.id} className="hover:bg-slate-50/60">
                  <td className="py-3 px-4 whitespace-nowrap">
                    <div className="font-medium text-slate-900">{driver.name}</div>
                    <div className="text-xs text-slate-500">{driver.homeDepot}</div>
                  </td>

                  <td className="py-3 px-4 whitespace-nowrap font-mono text-xs tabular-nums text-slate-800">
                    {summary.annualUsed} / {summary.annualAllowed} d
                    {summary.annualExtra > 0 && (
                      <span className="ml-1.5 text-blue-700 font-sans font-medium">
                        (+{summary.annualExtra} extra)
                      </span>
                    )}
                  </td>

                  <td className="py-3 px-4 whitespace-nowrap font-mono text-xs tabular-nums">
                    <span
                      className={`font-semibold ${
                        summary.annualRemaining <= 0
                          ? 'text-red-700'
                          : summary.annualRemaining <= 3
                          ? 'text-amber-700'
                          : 'text-emerald-700'
                      }`}
                    >
                      {summary.annualRemaining} d left
                    </span>
                  </td>

                  <td className="py-3 px-4 whitespace-nowrap font-mono text-xs tabular-nums text-slate-800">
                    {summary.mcUsed} / {summary.mcAllowed} d
                    {summary.mcExtra > 0 && (
                      <span className="ml-1.5 text-blue-700 font-sans font-medium">
                        (+{summary.mcExtra} extra)
                      </span>
                    )}
                  </td>

                  <td className="py-3 px-4 whitespace-nowrap font-mono text-xs tabular-nums">
                    <span
                      className={`font-semibold ${
                        summary.mcRemaining <= 0
                          ? 'text-red-700'
                          : summary.mcRemaining <= 3
                          ? 'text-amber-700'
                          : 'text-emerald-700'
                      }`}
                    >
                      {summary.mcRemaining} d left
                    </span>
                  </td>

                  <td className="py-3 px-4 whitespace-nowrap font-mono text-xs text-slate-600 tabular-nums">
                    {summary.emergencyUsed} EL · {summary.unpaidUsed} Unpaid
                  </td>

                  <td className="py-3 px-4 whitespace-nowrap text-right">
                    <button
                      type="button"
                      onClick={() => setAllowanceDriver(driver)}
                      aria-label={`Allow extra leave for ${driver.name}`}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-blue-700 bg-blue-50 border border-blue-200 rounded-lg hover:bg-blue-100 whitespace-nowrap"
                    >
                      <SlidersHorizontal className="w-3.5 h-3.5" />
                      Allow Extra Leave
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Leave & MC History Log */}
      <div className="space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-200/70 rounded-lg w-fit">
            {(
              [
                { id: 'all', label: 'All Records' },
                { id: 'mc', label: 'MC' },
                { id: 'annual_leave', label: 'Annual Leave' },
                { id: 'other', label: 'Emergency / Unpaid' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setTypeFilter(tab.id)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  typeFilter === tab.id
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <div className="relative flex-1 sm:w-60">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                aria-label="Search HR leave records"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="w-full pl-9 pr-3 py-2 text-sm bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#132a52]"
              />
            </div>

            <SortControl
              label="Sort leave records"
              options={LEAVE_SORT_OPTIONS}
              sortBy={leaveSortBy}
              sortDir={leaveSortDir}
              onChangeSortBy={setLeaveSortBy}
              onToggleDir={() => setLeaveSortDir((d) => (d === 'asc' ? 'desc' : 'asc'))}
            />

            <button
              type="button"
              disabled={drivers.length === 0}
              onClick={() => {
                setEditing(null);
                setModalOpen(true);
              }}
              className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 disabled:opacity-50 whitespace-nowrap shrink-0"
            >
              <Plus className="w-4 h-4" />
              Log Leave / MC
            </button>
          </div>
        </div>

        <BulkActionBar
          selectedCount={bulk.selectedCount}
          itemLabel="leave record"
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
            <CalendarOff className="w-6 h-6 text-slate-400 mx-auto" />
            <h3 className="text-base font-semibold text-slate-900">No leave or MC records found</h3>
            <p className="text-sm text-slate-500">
              Log driver Annual Leave or MC dates so the dispatch engine automatically blocks scheduling conflicts.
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
                        aria-label="Select all visible leave records"
                        checked={bulk.allVisibleSelected(visibleIds)}
                        ref={(el) => {
                          if (el) el.indeterminate = bulk.someVisibleSelected(visibleIds);
                        }}
                        onChange={() => bulk.toggleAll(visibleIds)}
                        className="w-4 h-4 rounded border-slate-300 text-[#132a52] focus:ring-[#132a52]"
                      />
                    </th>
                    <th className="py-3 px-4">Driver</th>
                    <th className="py-3 px-4">Type</th>
                    <th className="py-3 px-4">Dates</th>
                    <th className="py-3 px-4">Duration</th>
                    <th className="py-3 px-4">Status</th>
                    <th className="py-3 px-4">Notes</th>
                    <th className="py-3 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 text-sm">
                  {filtered.map((lv) => {
                    const driver = driverMap.get(lv.driverId);
                    const diff = diffDaysISO(lv.startDate, lv.endDate);
                    const daysCount = diff !== null && diff >= 0 ? diff + 1 : 1;
                    const isActive = lv.startDate <= todayIso && todayIso <= lv.endDate;
                    const isUpcoming = lv.startDate > todayIso;

                    return (
                      <tr
                        key={lv.id}
                        className={`transition-colors ${
                          bulk.isSelected(lv.id) ? 'bg-blue-50/60' : 'hover:bg-slate-50/60'
                        }`}
                      >
                        <td className="py-3.5 pl-4 pr-2 w-10">
                          <input
                            type="checkbox"
                            aria-label={`Select leave record for ${driver?.name ?? 'Driver'} on ${lv.startDate}`}
                            checked={bulk.isSelected(lv.id)}
                            onChange={() => bulk.toggleOne(lv.id)}
                            className="w-4 h-4 rounded border-slate-300 text-[#132a52] focus:ring-[#132a52]"
                          />
                        </td>
                        <td className="py-3.5 px-4 whitespace-nowrap">
                          <div className="font-medium text-slate-900">
                            {driver ? driver.name : 'Removed Driver'}
                          </div>
                          {driver && (
                            <div className="text-xs text-slate-500">{driver.homeDepot}</div>
                          )}
                        </td>

                        <td className="py-3.5 px-4 whitespace-nowrap">
                          <span
                            className={`inline-flex items-center gap-1.5 text-xs font-medium ${
                              lv.leaveType === 'mc' ? 'text-red-700' : 'text-slate-800'
                            }`}
                          >
                            {lv.leaveType === 'mc' ? (
                              <Stethoscope className="w-3.5 h-3.5" />
                            ) : (
                              <CalendarOff className="w-3.5 h-3.5 text-slate-400" />
                            )}
                            {LEAVE_TYPE_LABELS[lv.leaveType]}
                          </span>
                        </td>

                        <td className="py-3.5 px-4 whitespace-nowrap font-mono text-xs text-slate-700 tabular-nums">
                          {lv.startDate === lv.endDate
                            ? lv.startDate
                            : `${lv.startDate} → ${lv.endDate}`}
                        </td>

                        <td className="py-3.5 px-4 whitespace-nowrap font-mono text-xs text-slate-600 tabular-nums">
                          {daysCount} {daysCount === 1 ? 'day' : 'days'}
                        </td>

                        <td className="py-3.5 px-4 whitespace-nowrap text-xs">
                          {isActive ? (
                            <span className="font-semibold text-amber-700">Active Today</span>
                          ) : isUpcoming ? (
                            <span className="font-medium text-blue-700">Upcoming</span>
                          ) : (
                            <span className="text-slate-500">Completed</span>
                          )}
                        </td>

                        <td className="py-3.5 px-4 max-w-[260px] text-xs text-slate-600 truncate">
                          {lv.notes || '—'}
                        </td>

                        <td className="py-3.5 px-4 whitespace-nowrap text-right">
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => {
                                setEditing(lv);
                                setModalOpen(true);
                              }}
                              aria-label={`Edit leave for ${driver?.name ?? lv.driverId}`}
                              className="p-1.5 text-slate-500 hover:text-slate-900 rounded-lg"
                            >
                              <Pencil className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                void confirmDelete({
                                  entryType: 'Leave / MC Record',
                                  itemName: `${driver?.name ?? 'Driver'} · ${
                                    LEAVE_TYPE_LABELS[lv.leaveType]
                                  } (${lv.startDate})`,
                                }).then((confirmed) => {
                                  if (confirmed) void onDeleteLeave(lv.id);
                                });
                              }}
                              aria-label={`Delete leave for ${driver?.name ?? lv.driverId}`}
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
      </div>

      {modalOpen && (
        <LeaveFormModal
          leave={editing}
          drivers={drivers}
          trucks={trucks}
          vehicleExpiryRecords={vehicleExpiryRecords}
          driverLeaves={driverLeaves}
          onClose={() => setModalOpen(false)}
          onSave={onSaveLeave}
        />
      )}

      {allowanceDriver && (
        <ExtraLeaveModal
          driver={allowanceDriver}
          driverLeaves={driverLeaves}
          year={selectedYear}
          onClose={() => setAllowanceDriver(null)}
          onSave={onSaveDriver}
        />
      )}
    </div>
  );
}

function ExtraLeaveModal({
  driver,
  driverLeaves,
  year,
  onClose,
  onSave,
}: {
  driver: Driver;
  driverLeaves: DriverLeave[];
  year: number;
  onClose: () => void;
  onSave: (input: Omit<Driver, 'id' | 'ownerId'> & { id?: string }) => Promise<void>;
}) {
  const [annualBase, setAnnualBase] = useState(
    String(driver.annualLeaveEntitlement ?? DEFAULT_ANNUAL_LEAVE_DAYS)
  );
  const [extraAnnual, setExtraAnnual] = useState(String(driver.extraAnnualLeave ?? 0));
  const [mcBase, setMcBase] = useState(String(driver.mcEntitlement ?? DEFAULT_MC_DAYS));
  const [extraMc, setExtraMc] = useState(String(driver.extraMcLeave ?? 0));
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const summary = useMemo(
    () => calculateDriverYearlyLeaveSummary(driver, driverLeaves, year),
    [driver, driverLeaves, year]
  );

  const nextAnnualTotal = (Number(annualBase) || 0) + (Number(extraAnnual) || 0);
  const nextMcTotal = (Number(mcBase) || 0) + (Number(extraMc) || 0);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const aBase = Number(annualBase);
    const aExtra = Number(extraAnnual);
    const mBase = Number(mcBase);
    const mExtra = Number(extraMc);

    if (
      !Number.isFinite(aBase) ||
      aBase < 0 ||
      !Number.isFinite(aExtra) ||
      aExtra < 0 ||
      !Number.isFinite(mBase) ||
      mBase < 0 ||
      !Number.isFinite(mExtra) ||
      mExtra < 0
    ) {
      setError('Entitlement and extra days must be 0 or greater.');
      return;
    }

    setSaving(true);
    try {
      await onSave({
        ...driver,
        annualLeaveEntitlement: Math.round(aBase),
        extraAnnualLeave: Math.round(aExtra),
        mcEntitlement: Math.round(mBase),
        extraMcLeave: Math.round(mExtra),
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update leave allowance.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="extra-leave-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50"
    >
      <div className="bg-white border border-slate-200 rounded-xl w-full max-w-2xl max-h-[90vh] flex flex-col">
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
          <div>
            <h2 id="extra-leave-modal-title" className="text-lg font-semibold text-slate-900">
              Leave Allowance · {driver.name}
            </h2>
            <p className="text-xs text-slate-500">
              Adjust yearly entitlement or grant extra Annual Leave / MC days for {year}.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close leave allowance dialog"
            className="p-2 text-slate-400 hover:text-slate-700 rounded-lg"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={(e) => void handleSubmit(e)} className="p-6 space-y-4 overflow-y-auto">
          {error && (
            <div className="flex items-start gap-2 p-3 bg-red-50 border border-red-200 rounded-lg text-sm text-red-800">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-lg space-y-3">
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold text-slate-900">Annual Leave ({year})</span>
              <span className="font-mono text-slate-600 tabular-nums">
                Used: {summary.annualUsed} d → Remaining: {nextAnnualTotal - summary.annualUsed} d
              </span>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="al-base" className="block text-xs font-medium text-slate-700 mb-1">
                  Yearly Base Days
                  <RequiredMark />
                </label>
                <input
                  id="al-base"
                  type="number"
                  min={0}
                  max={365}
                  value={annualBase}
                  onChange={(e) => setAnnualBase(e.target.value)}
                  className="w-full px-3 py-1.5 text-sm font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>
              <div>
                <label htmlFor="al-extra" className="block text-xs font-medium text-slate-700 mb-1">
                  Extra Annual Leave Allowed
                  <RequiredMark />
                </label>
                <input
                  id="al-extra"
                  type="number"
                  min={0}
                  max={365}
                  value={extraAnnual}
                  onChange={(e) => setExtraAnnual(e.target.value)}
                  className="w-full px-3 py-1.5 text-sm font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>
            </div>
            <div className="flex items-center gap-2">
              <span className="text-[11px] text-slate-500">Quick add extra AL:</span>
              {[1, 2, 5].map((inc) => (
                <button
                  key={inc}
                  type="button"
                  onClick={() => setExtraAnnual(String((Number(extraAnnual) || 0) + inc))}
                  className="px-2 py-0.5 text-xs font-medium text-blue-700 bg-white border border-blue-200 rounded hover:bg-blue-50"
                >
                  +{inc}d
                </button>
              ))}
            </div>
          </div>

          <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-lg space-y-3">
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold text-slate-900">Medical Certificate / MC ({year})</span>
              <span className="font-mono text-slate-600 tabular-nums">
                Used: {summary.mcUsed} d → Remaining: {nextMcTotal - summary.mcUsed} d
              </span>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="mc-base" className="block text-xs font-medium text-slate-700 mb-1">
                  Yearly MC Days
                  <RequiredMark />
                </label>
                <input
                  id="mc-base"
                  type="number"
                  min={0}
                  max={365}
                  value={mcBase}
                  onChange={(e) => setMcBase(e.target.value)}
                  className="w-full px-3 py-1.5 text-sm font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>
              <div>
                <label htmlFor="mc-extra" className="block text-xs font-medium text-slate-700 mb-1">
                  Extra MC Allowed
                  <RequiredMark />
                </label>
                <input
                  id="mc-extra"
                  type="number"
                  min={0}
                  max={365}
                  value={extraMc}
                  onChange={(e) => setExtraMc(e.target.value)}
                  className="w-full px-3 py-1.5 text-sm font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>
            </div>
            <div className="flex items-center gap-2">
              <span className="text-[11px] text-slate-500">Quick add extra MC:</span>
              {[1, 2, 5].map((inc) => (
                <button
                  key={inc}
                  type="button"
                  onClick={() => setExtraMc(String((Number(extraMc) || 0) + inc))}
                  className="px-2 py-0.5 text-xs font-medium text-blue-700 bg-white border border-blue-200 rounded hover:bg-blue-50"
                >
                  +{inc}d
                </button>
              ))}
            </div>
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
              disabled={saving}
              className="px-4 py-2 text-sm font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 disabled:opacity-50"
            >
              {saving ? 'Saving...' : 'Save Allowance'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

function LeaveFormModal({
  leave,
  drivers,
  trucks,
  vehicleExpiryRecords,
  driverLeaves,
  onClose,
  onSave,
}: {
  leave: DriverLeave | null;
  drivers: Driver[];
  trucks: Truck[];
  vehicleExpiryRecords: VehicleExpiryRecord[];
  driverLeaves: DriverLeave[];
  onClose: () => void;
  onSave: (input: Omit<DriverLeave, 'id' | 'ownerId'> & { id?: string }) => Promise<void>;
}) {
  const sortedDrivers = useMemo(
    () => sortDriversByUnitCode(drivers, trucks, vehicleExpiryRecords),
    [drivers, trucks, vehicleExpiryRecords]
  );
  const todayIso = getTodayISO();
  const [driverId, setDriverId] = useState(leave?.driverId ?? sortedDrivers[0]?.id ?? '');
  const [leaveType, setLeaveType] = useState<LeaveType>(leave?.leaveType ?? 'mc');
  const [startDate, setStartDate] = useState(leave?.startDate ?? todayIso);
  const [endDate, setEndDate] = useState(leave?.endDate ?? todayIso);
  const [notes, setNotes] = useState(leave?.notes ?? '');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const selectedDriver = useMemo(
    () => drivers.find((d) => d.id === driverId) ?? null,
    [drivers, driverId]
  );

  const selectedYear = Number((startDate || todayIso).slice(0, 4)) || 2026;
  const balance = useMemo(() => {
    if (!selectedDriver) return null;
    return calculateDriverYearlyLeaveSummary(selectedDriver, driverLeaves, selectedYear);
  }, [selectedDriver, driverLeaves, selectedYear]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!driverId) {
      setError('Select a driver.');
      return;
    }
    if (!startDate || !endDate) {
      setError('Both start date and end date are required.');
      return;
    }
    if (endDate < startDate) {
      setError('End date cannot be earlier than start date.');
      return;
    }

    setSaving(true);
    try {
      await onSave({
        id: leave?.id,
        driverId,
        leaveType,
        startDate,
        endDate,
        notes: notes.trim(),
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save leave record.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="leave-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50"
    >
      <div className="bg-white border border-slate-200 rounded-xl w-full max-w-2xl max-h-[90vh] flex flex-col">
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
          <h2 id="leave-modal-title" className="text-lg font-semibold text-slate-900">
            {leave ? 'Edit Driver Leave / MC' : 'Log Driver Leave / MC'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close leave dialog"
            className="p-2 text-slate-400 hover:text-slate-700 rounded-lg"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={(e) => void handleSubmit(e)} className="p-6 space-y-4 overflow-y-auto">
          {error && (
            <div className="flex items-start gap-2 p-3 bg-red-50 border border-red-200 rounded-lg text-sm text-red-800">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="lv-driver" className="block text-xs font-medium text-slate-700 mb-1.5">
                Driver
                <RequiredMark />
              </label>
              <select
                id="lv-driver"
                value={driverId}
                onChange={(e) => setDriverId(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
              >
                {sortedDrivers.map((drv) => {
                  const uc = getDriverUnitCode(drv, trucks, vehicleExpiryRecords);
                  return (
                    <option key={drv.id} value={drv.id}>
                      {uc ? `${uc} · ` : ''}{drv.name} ({drv.homeDepot})
                    </option>
                  );
                })}
              </select>
            </div>

            <div>
              <label htmlFor="lv-type" className="block text-xs font-medium text-slate-700 mb-1.5">
                Leave / MC Type
                <RequiredMark />
              </label>
              <select
                id="lv-type"
                value={leaveType}
                onChange={(e) => setLeaveType(e.target.value as LeaveType)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
              >
                <option value="mc">MC (Medical Leave)</option>
                <option value="annual_leave">Annual Leave</option>
                <option value="emergency_leave">Emergency Leave</option>
                <option value="unpaid_leave">Unpaid Leave</option>
              </select>
            </div>
          </div>

          {balance && (
            <div className="px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-lg text-xs flex flex-wrap items-center justify-between gap-2 tabular-nums">
              <span className="text-slate-600">
                {selectedYear} Balance for <strong className="text-slate-900">{selectedDriver?.name}</strong>:
              </span>
              <span className="font-mono text-slate-800">
                AL {balance.annualRemaining}/{balance.annualAllowed}d · MC {balance.mcRemaining}/
                {balance.mcAllowed}d
              </span>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="lv-start" className="block text-xs font-medium text-slate-700 mb-1.5">
                Start Date
                <RequiredMark />
              </label>
              <input
                id="lv-start"
                type="date"
                value={startDate}
                onChange={(e) => {
                  const nextStart = e.target.value;
                  setStartDate(nextStart);
                  if (nextStart && (!endDate || endDate < nextStart)) {
                    setEndDate(nextStart);
                  }
                  if (error === 'End date cannot be earlier than start date.') {
                    setError(null);
                  }
                }}
                className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>

            <div>
              <label htmlFor="lv-end" className="block text-xs font-medium text-slate-700 mb-1.5">
                End Date
                <RequiredMark />
              </label>
              <input
                id="lv-end"
                type="date"
                min={startDate || undefined}
                value={endDate}
                onChange={(e) => {
                  const nextEnd = e.target.value;
                  if (startDate && nextEnd && nextEnd < startDate) {
                    setEndDate(startDate);
                    setError('End date cannot be earlier than start date.');
                    return;
                  }
                  setEndDate(nextEnd);
                  if (error === 'End date cannot be earlier than start date.') {
                    setError(null);
                  }
                }}
                className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>
          </div>

          <div>
            <label htmlFor="lv-notes" className="block text-xs font-medium text-slate-700 mb-1.5">
              HR Notes / MC Ref (Optional)
            </label>
            <textarea
              id="lv-notes"
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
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
              disabled={saving}
              className="px-4 py-2 text-sm font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 disabled:opacity-50"
            >
              {saving ? 'Saving...' : 'Save Record'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
