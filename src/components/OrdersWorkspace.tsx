import React, { useMemo, useState } from 'react';
import {
  ArrowRight,
  Ban,
  CheckCircle2,
  Clock,
  Copy,
  Pencil,
  Plus,
  RotateCcw,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import {
  getOrderCollectionDate,
  isCargoProduct,
  normalizeTruckClass,
  TRUCK_CLASS_LABELS,
  type DriverRecordView,
  type OrderStatus,
  type ProductConfig,
  type Tank,
  type Trailer,
  type TransportOrder,
  type Truck,
} from '../types/logistics';
import {
  formatDriverShortName,
  formatOrderDriversLabel,
  matchesOrderDateFilter,
} from '../utils/planningCalendarUtils';
import { useConfirmDelete } from './ConfirmDeleteModal';
import { BulkActionBar, useBulkSelection } from './BulkActionBar';
import { CancelOrderModal } from './CancelOrderModal';
import { ProductBadge } from './ProductBadge';
import { SortControl, compareValues, type SortDirection, type SortOption } from './SortControl';

type OrderSortKey =
  | 'deliveryDate'
  | 'collectionDate'
  | 'lteNumber'
  | 'customerName'
  | 'cargoType'
  | 'volumeTons'
  | 'status';

const ORDER_SORT_OPTIONS: SortOption<OrderSortKey>[] = [
  { value: 'deliveryDate', label: 'Delivery Date' },
  { value: 'collectionDate', label: 'Collection Date' },
  { value: 'lteNumber', label: 'LTE No.' },
  { value: 'customerName', label: 'Customer' },
  { value: 'cargoType', label: 'Product' },
  { value: 'volumeTons', label: 'Tons' },
  { value: 'status', label: 'Status' },
];

interface OrdersWorkspaceProps {
  orders: TransportOrder[];
  products?: ProductConfig[];
  drivers: DriverRecordView[];
  trucks: Truck[];
  trailers: Trailer[];
  tanks: Tank[];
  onOpenNewOrder: () => void;
  onEditOrder: (order: TransportOrder) => void;
  onCopyOrder?: (order: TransportOrder) => void;
  onUpdateStatus: (orderId: string, status: OrderStatus) => Promise<void>;
  onCancelOrderWithReason?: (order: TransportOrder, reason: string) => Promise<void>;
  onReactivateOrder?: (orderId: string) => Promise<void>;
  onDeleteOrder: (orderId: string) => Promise<void>;
}

const STATUS_TABS: Array<{ id: 'all' | OrderStatus; label: string }> = [
  { id: 'all', label: 'All Orders' },
  { id: 'unassigned', label: 'Unassigned' },
  { id: 'assigned', label: 'Assigned' },
  { id: 'completed', label: 'Completed' },
  { id: 'cancelled', label: 'Cancelled' },
];

export function OrdersWorkspace({
  orders,
  products = [],
  drivers,
  trucks,
  trailers,
  tanks,
  onOpenNewOrder,
  onEditOrder,
  onCopyOrder,
  onUpdateStatus,
  onCancelOrderWithReason,
  onReactivateOrder,
  onDeleteOrder,
}: OrdersWorkspaceProps) {
  const [statusFilter, setStatusFilter] = useState<'all' | OrderStatus>('all');
  const [filterDate, setFilterDate] = useState<string>('');
  const [searchQuery, setSearchQuery] = useState('');
  const [sortBy, setSortBy] = useState<OrderSortKey>('deliveryDate');
  const [sortDir, setSortDir] = useState<SortDirection>('desc');
  const [cancelTargets, setCancelTargets] = useState<TransportOrder[]>([]);
  const [bulkBusy, setBulkBusy] = useState(false);
  const confirmDelete = useConfirmDelete();
  const selection = useBulkSelection<string>();

  const driverMap = useMemo(() => new Map(drivers.map((d) => [d.id, d])), [drivers]);
  const truckMap = useMemo(() => new Map(trucks.map((t) => [t.id, t])), [trucks]);
  const trailerMap = useMemo(() => new Map(trailers.map((r) => [r.id, r])), [trailers]);
  const tankMap = useMemo(() => new Map(tanks.map((t) => [t.id, t])), [tanks]);

  const dateScopedOrders = useMemo(
    () => (filterDate ? orders.filter((o) => matchesOrderDateFilter(o, filterDate)) : orders),
    [orders, filterDate]
  );

  const statusCounts = useMemo(() => {
    const counts: Record<'all' | OrderStatus, number> = {
      all: dateScopedOrders.length,
      unassigned: 0,
      assigned: 0,
      completed: 0,
      cancelled: 0,
    };
    for (const o of dateScopedOrders) {
      counts[o.status] = (counts[o.status] || 0) + 1;
    }
    return counts;
  }, [dateScopedOrders]);

  const filteredOrders = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const mult = sortDir === 'asc' ? 1 : -1;
    return dateScopedOrders
      .filter((order) => {
        if (statusFilter !== 'all' && order.status !== statusFilter) return false;
        if (!q) return true;
        const stopMatch = order.stops?.some(
          (st) =>
            st.siteName.toLowerCase().includes(q) ||
            (st.customerName ?? '').toLowerCase().includes(q)
        );
        return (
          order.lteNumber.toLowerCase().includes(q) ||
          (order.soNumber ?? '').toLowerCase().includes(q) ||
          order.pickupLocation.toLowerCase().includes(q) ||
          (order.customerName ?? '').toLowerCase().includes(q) ||
          order.siteName.toLowerCase().includes(q) ||
          order.cargoType.toLowerCase().includes(q) ||
          Boolean(stopMatch)
        );
      })
      .sort((a, b) => {
        let cmp = 0;
        switch (sortBy) {
          case 'deliveryDate':
            cmp = compareValues(a.deliveryDate, b.deliveryDate);
            break;
          case 'collectionDate':
            cmp = compareValues(getOrderCollectionDate(a), getOrderCollectionDate(b));
            break;
          case 'lteNumber':
            cmp = compareValues(a.lteNumber, b.lteNumber);
            break;
          case 'customerName':
            cmp = compareValues(a.customerName, b.customerName);
            break;
          case 'cargoType':
            cmp = compareValues(a.cargoType, b.cargoType);
            break;
          case 'volumeTons':
            cmp = compareValues(a.volumeTons, b.volumeTons);
            break;
          case 'status':
            cmp = compareValues(a.status, b.status);
            break;
        }
        if (cmp !== 0) return cmp * mult;
        return compareValues(b.lteNumber, a.lteNumber);
      });
  }, [dateScopedOrders, statusFilter, searchQuery, sortBy, sortDir]);

  return (
    <div className="space-y-4 sm:space-y-6">
      <div className="grid grid-cols-2 lg:grid-cols-4 bg-white border border-slate-200 rounded-xl divide-y lg:divide-y-0 lg:divide-x divide-slate-200">
        <div className="p-3.5 sm:p-5 space-y-1">
          <p className="text-xs font-medium text-slate-500">Total Logged Orders</p>
          <p className="text-xl sm:text-2xl font-bold text-slate-900 tabular-nums">
            {statusCounts.all}
          </p>
          <p className="text-[11px] sm:text-xs text-slate-500">
            {filterDate ? `On ${filterDate}` : 'Full order database'}
          </p>
        </div>

        <div className="p-3.5 sm:p-5 space-y-1">
          <p className="text-xs font-medium text-slate-500">Unassigned</p>
          <p
            className={`text-xl sm:text-2xl font-bold tabular-nums ${
              statusCounts.unassigned > 0 ? 'text-amber-700' : 'text-slate-900'
            }`}
          >
            {statusCounts.unassigned}
          </p>
          <p className="text-[11px] sm:text-xs text-slate-500">Assign via Planning Calendar</p>
        </div>

        <div className="p-3.5 sm:p-5 space-y-1">
          <p className="text-xs font-medium text-slate-500">Assigned</p>
          <p className="text-xl sm:text-2xl font-bold text-blue-700 tabular-nums">
            {statusCounts.assigned}
          </p>
          <p className="text-[11px] sm:text-xs text-slate-500">Scheduled with unit &amp; driver</p>
        </div>

        <div className="p-3.5 sm:p-5 space-y-1">
          <p className="text-xs font-medium text-slate-500">Completed / Cancelled</p>
          <p className="text-xl sm:text-2xl font-bold text-slate-900 tabular-nums">
            {statusCounts.completed}{' '}
            <span className="text-sm font-normal text-slate-400">/</span>{' '}
            <span className="text-slate-500">{statusCounts.cancelled}</span>
          </p>
          <p className="text-[11px] sm:text-xs text-slate-500">Completed / Cancelled records</p>
        </div>
      </div>

      <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3">
        <div className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg w-full sm:w-fit overflow-x-auto max-w-full">
          {STATUS_TABS.map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setStatusFilter(tab.id)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 tabular-nums ${
                statusFilter === tab.id
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {tab.label} ({statusCounts[tab.id]})
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2 sm:gap-3">
          <div className="relative w-full sm:w-56">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              aria-label="Search customer orders"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full pl-9 pr-3 py-2 text-sm bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#132a52]"
            />
          </div>

          <div className="flex items-center gap-1.5 px-2.5 py-1.5 bg-white border border-slate-200 rounded-lg w-full sm:w-auto justify-between sm:justify-start">
            <div className="flex items-center gap-1.5">
              <label
                htmlFor="orders-date-filter"
                className="text-xs font-medium text-slate-500 whitespace-nowrap"
              >
                Date:
              </label>
              <input
                id="orders-date-filter"
                type="date"
                aria-label="Filter orders by date"
                value={filterDate}
                onChange={(e) => setFilterDate(e.target.value)}
                className="text-xs font-mono text-slate-800 bg-transparent focus:outline-none"
              />
            </div>
            {filterDate && (
              <button
                type="button"
                onClick={() => setFilterDate('')}
                aria-label="Clear date filter"
                className="p-0.5 text-slate-400 hover:text-slate-800 rounded"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          <SortControl
            label="Sort orders"
            options={ORDER_SORT_OPTIONS}
            sortBy={sortBy}
            sortDir={sortDir}
            onChangeSortBy={setSortBy}
            onToggleDir={() => setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'))}
          />
        </div>
      </div>

      <BulkActionBar
        selectedCount={selection.selectedCount}
        itemLabel="order"
        onClear={selection.clear}
      >
        <button
          type="button"
          disabled={bulkBusy}
          onClick={() => {
            const cancellable = orders.filter(
              (o) =>
                selection.isSelected(o.id) &&
                o.status !== 'cancelled' &&
                o.status !== 'completed'
            );
            if (cancellable.length === 0) return;
            setCancelTargets(cancellable);
          }}
          className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-semibold text-amber-900 bg-amber-100 border border-amber-300 rounded-md hover:bg-amber-200 disabled:opacity-50"
          title="Keep orders on record as cancelled for last-minute cancellation tracking"
        >
          <Ban className="w-3.5 h-3.5" />
          Cancel Selected
        </button>
        <button
          type="button"
          disabled={bulkBusy}
          onClick={() => {
            const completable = orders.filter(
              (o) =>
                selection.isSelected(o.id) &&
                o.status !== 'completed' &&
                o.status !== 'cancelled'
            );
            if (completable.length === 0) return;
            setBulkBusy(true);
            void (async () => {
              try {
                for (const o of completable) {
                  await onUpdateStatus(o.id, 'completed');
                }
                selection.clear();
              } finally {
                setBulkBusy(false);
              }
            })();
          }}
          className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-semibold text-emerald-800 bg-emerald-50 border border-emerald-300 rounded-md hover:bg-emerald-100 disabled:opacity-50"
        >
          <CheckCircle2 className="w-3.5 h-3.5" />
          Complete Selected
        </button>
        <button
          type="button"
          disabled={bulkBusy}
          onClick={() => {
            const ids = selection.selectedList;
            if (ids.length === 0) return;
            void confirmDelete({
              entryType: 'Orders',
              itemName: `${ids.length} selected order${ids.length === 1 ? '' : 's'}`,
              description:
                'Delete removes orders permanently (only for orders that should never have existed). Use Cancel instead to record last-minute cancellations.',
            }).then(async (confirmed) => {
              if (!confirmed) return;
              setBulkBusy(true);
              try {
                for (const id of ids) {
                  await onDeleteOrder(id);
                }
                selection.clear();
              } finally {
                setBulkBusy(false);
              }
            });
          }}
          className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-semibold text-white bg-red-700 rounded-md hover:bg-red-800 disabled:opacity-50"
          title="Permanently delete orders that should never have existed"
        >
          <Trash2 className="w-3.5 h-3.5" />
          Delete Selected
        </button>
      </BulkActionBar>

      {filteredOrders.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl p-10 text-center space-y-3">
          <h3 className="text-base font-semibold text-slate-900">
            {orders.length === 0 ? 'No customer orders logged yet' : 'No matching order records'}
          </h3>
          <p className="text-sm text-slate-500 max-w-md mx-auto">
            {orders.length === 0
              ? 'Create a customer transport order here or directly from the Planning Calendar.'
              : 'Adjust the status filter, date filter, or search text to view other order records.'}
          </p>
          <div className="flex flex-wrap items-center justify-center gap-2.5 pt-1">
            {(filterDate || searchQuery.trim() || statusFilter !== 'all') && orders.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  setFilterDate('');
                  setSearchQuery('');
                  setStatusFilter('all');
                }}
                className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50"
              >
                View All Orders
              </button>
            )}
            <button
              type="button"
              onClick={onOpenNewOrder}
              className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-[#132a52] rounded-lg hover:bg-[#0e1f3d]"
            >
              <Plus className="w-4 h-4" />
              New Customer Order
            </button>
          </div>
        </div>
      ) : (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-semibold text-slate-600">
                  <th className="py-3 px-3 w-10">
                    <input
                      type="checkbox"
                      aria-label="Select all visible orders"
                      checked={selection.allVisibleSelected(filteredOrders.map((o) => o.id))}
                      onChange={() => selection.toggleAll(filteredOrders.map((o) => o.id))}
                      className="rounded border-slate-300 accent-[#132a52]"
                    />
                  </th>
                  <th className="py-3 px-3">LTE No.</th>
                  <th className="py-3 px-3">SO No.</th>
                  <th className="py-3 px-3">Customer</th>
                  <th className="py-3 px-3">Pickup &amp; Delivery Sites</th>
                  <th className="py-3 px-3">Product &amp; Tons</th>
                  <th className="py-3 px-3">Collection &amp; Delivery</th>
                  <th className="py-3 px-3">Assigned Unit</th>
                  <th className="py-3 px-3">Status</th>
                  <th className="py-3 px-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 text-sm">
                {filteredOrders.map((order) => {
                  const driver = order.assignedDriverId
                    ? driverMap.get(order.assignedDriverId)
                    : undefined;
                  const secondDriver =
                    order.secondaryDriverId && order.secondaryDriverId !== order.assignedDriverId
                      ? driverMap.get(order.secondaryDriverId)
                      : undefined;
                  const truck = order.assignedTruckId
                    ? truckMap.get(order.assignedTruckId)
                    : undefined;
                  const trailer = order.assignedTrailerId
                    ? trailerMap.get(order.assignedTrailerId)
                    : undefined;
                  const tank = order.assignedTankId ? tankMap.get(order.assignedTankId) : undefined;
                  const stopsList =
                    order.stops && order.stops.length > 0
                      ? order.stops
                      : [
                          {
                            siteId: order.siteId,
                            siteName: order.siteName,
                            customerName: order.customerName,
                            volumeTons: order.volumeTons,
                          },
                        ];
                  const collectionDate = getOrderCollectionDate(order);
                  const isCargoOrder = isCargoProduct(order.cargoType);
                  const isCancelled = order.status === 'cancelled';

                  return (
                    <tr
                      key={order.id}
                      className={`transition-colors align-top ${
                        isCancelled ? 'bg-white text-slate-500' : 'hover:bg-slate-50/60'
                      }`}
                    >
                      <td className="py-3 px-3 w-10">
                        <input
                          type="checkbox"
                          aria-label={`Select order ${order.lteNumber}`}
                          checked={selection.isSelected(order.id)}
                          onChange={() => selection.toggleOne(order.id)}
                          className="rounded border-slate-300 accent-[#132a52]"
                        />
                      </td>
                      <td className="py-3 px-3 whitespace-nowrap">
                        <div
                          className={`font-mono font-semibold tabular-nums ${
                            isCancelled ? 'line-through text-slate-500' : 'text-slate-900'
                          }`}
                        >
                          {order.lteNumber}
                        </div>
                        {stopsList.length > 1 && (
                          <div
                            className={`text-[11px] font-medium mt-0.5 ${
                              isCancelled ? 'line-through text-slate-400' : 'text-blue-700'
                            }`}
                          >
                            Shared · {stopsList.length} sites
                          </div>
                        )}
                      </td>

                      <td
                        className={`py-3 px-3 whitespace-nowrap font-mono text-xs tabular-nums ${
                          isCancelled ? 'line-through text-slate-400' : 'text-slate-700'
                        }`}
                      >
                        {order.soNumber ? order.soNumber : <span className="text-slate-400">—</span>}
                      </td>

                      <td className="py-3 px-3 max-w-[190px]">
                        <div
                          className={`font-medium text-xs leading-snug truncate ${
                            isCancelled ? 'line-through text-slate-500' : 'text-slate-900'
                          }`}
                        >
                          {order.customerName || <span className="text-slate-400">—</span>}
                        </div>
                      </td>

                      <td className="py-3 px-3 max-w-[250px]">
                        <div
                          className={`text-xs font-medium truncate ${
                            isCancelled ? 'line-through text-slate-500' : 'text-slate-700'
                          }`}
                        >
                          From {order.pickupLocation}
                        </div>
                        <div
                          className={`text-xs mt-0.5 leading-snug ${
                            isCancelled ? 'line-through text-slate-400' : 'text-slate-600'
                          }`}
                        >
                          {stopsList.map((st, idx) => (
                            <div key={`${st.siteId}-${idx}`} className="truncate">
                              → {st.siteName} (
                              {isCargoOrder
                                ? st.cargoText || order.cargoText || 'CARGO'
                                : `${st.volumeTons} T`}
                              )
                            </div>
                          ))}
                        </div>
                      </td>

                      <td className="py-3 px-3 whitespace-nowrap">
                        <div>
                          {isCancelled ? (
                            <span className="inline-block px-1.5 py-0.5 text-[11px] font-semibold border border-slate-300 rounded text-slate-500 line-through bg-white">
                              {order.cargoType}
                            </span>
                          ) : (
                            <ProductBadge product={order.cargoType} products={products} size="sm" />
                          )}
                        </div>
                        <div
                          className={`text-xs font-mono tabular-nums mt-1 max-w-[160px] truncate ${
                            isCancelled ? 'line-through text-slate-400' : 'text-slate-600'
                          }`}
                        >
                          {isCargoOrder
                            ? order.cargoText || 'General CARGO'
                            : `${order.volumeTons} Tons`}
                        </div>
                      </td>

                      <td
                        className={`py-3 px-3 whitespace-nowrap font-mono text-xs tabular-nums space-y-0.5 ${
                          isCancelled ? 'line-through text-slate-400' : 'text-slate-700'
                        }`}
                      >
                        <div>
                          <span className="text-slate-500">Collect:</span> {collectionDate}
                        </div>
                        <div>
                          <span className="text-slate-500">Deliver:</span> {order.deliveryDate}
                        </div>
                      </td>

                      <td className="py-3 px-3 max-w-[230px]">
                        {driver && truck ? (
                          <div className={`space-y-0.5 ${isCancelled ? 'line-through text-slate-400' : ''}`}>
                            <div className="text-xs font-semibold text-slate-900 uppercase leading-snug">
                              {formatOrderDriversLabel({
                                primaryName: formatDriverShortName(driver.name),
                                secondaryName: secondDriver
                                  ? formatDriverShortName(secondDriver.name)
                                  : '',
                              })}
                            </div>
                            <div className="text-xs text-slate-600 font-mono tabular-nums leading-snug">
                              {truck.plateNumber}
                              {trailer ? ` · ${trailer.trailerCode}` : ''}
                              {tank
                                ? ` · ${tank.tankCode}`
                                : ` · ${TRUCK_CLASS_LABELS[normalizeTruckClass(truck.truckClass)]}`}
                            </div>
                          </div>
                        ) : (
                          <span className="text-xs text-slate-400">Unassigned</span>
                        )}
                      </td>

                      <td className="py-3 px-3 whitespace-nowrap">
                        <OrderStatusText status={order.status} />
                      </td>

                      <td className="py-3 px-3 whitespace-nowrap text-right">
                        <div className="inline-flex items-center gap-1">
                          {order.status === 'assigned' && (
                            <button
                              type="button"
                              onClick={() => void onUpdateStatus(order.id, 'completed')}
                              aria-label={`Complete ${order.lteNumber}`}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-lg hover:bg-emerald-100 whitespace-nowrap"
                            >
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              Complete
                            </button>
                          )}

                          {order.status !== 'completed' && order.status !== 'cancelled' && (
                            <>
                              <button
                                type="button"
                                onClick={() => onEditOrder(order)}
                                aria-label={`Edit ${order.lteNumber}`}
                                className="p-1.5 text-slate-500 hover:text-slate-900 rounded-lg transition-colors"
                              >
                                <Pencil className="w-4 h-4" />
                              </button>
                              <button
                                type="button"
                                onClick={() => setCancelTargets([order])}
                                aria-label={`Cancel ${order.lteNumber}`}
                                title="Cancel planned order (keeps record for customer tracking)"
                                className="inline-flex items-center gap-1 px-2 py-1.5 text-xs font-medium text-amber-800 bg-amber-50 border border-amber-300 rounded-lg hover:bg-amber-100 whitespace-nowrap"
                              >
                                <Ban className="w-3.5 h-3.5" />
                                Cancel
                              </button>
                            </>
                          )}

                          {onCopyOrder && (
                            <button
                              type="button"
                              onClick={() => onCopyOrder(order)}
                              aria-label={`Copy ${order.lteNumber}`}
                              title="Copy order (same details, new LTE no.)"
                              className="p-1.5 text-slate-500 hover:text-slate-900 rounded-lg transition-colors"
                            >
                              <Copy className="w-4 h-4" />
                            </button>
                          )}

                          {order.status === 'cancelled' && onReactivateOrder && (
                            <button
                              type="button"
                              onClick={() => void onReactivateOrder(order.id)}
                              aria-label={`Reactivate ${order.lteNumber}`}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-800 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 whitespace-nowrap"
                            >
                              <RotateCcw className="w-3.5 h-3.5" />
                              Reactivate
                            </button>
                          )}

                          <button
                            type="button"
                            onClick={() => {
                              void confirmDelete({
                                entryType: 'Order',
                                itemName: `${order.lteNumber}${
                                  order.soNumber ? ` (SO: ${order.soNumber})` : ''
                                }`,
                                description:
                                  'Delete removes this order permanently (use only if it should never have existed). Use Cancel instead to record last-minute cancellations.',
                              }).then((confirmed) => {
                                if (confirmed) void onDeleteOrder(order.id);
                              });
                            }}
                            aria-label={`Delete ${order.lteNumber}`}
                            title="Delete order permanently (wrong/duplicate entry)"
                            className="p-1.5 text-slate-400 hover:text-red-700 rounded-lg transition-colors"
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

      <CancelOrderModal
        open={cancelTargets.length > 0}
        orders={cancelTargets}
        onClose={() => setCancelTargets([])}
        onConfirm={async (reason) => {
          setBulkBusy(true);
          try {
            for (const o of cancelTargets) {
              if (onCancelOrderWithReason) {
                await onCancelOrderWithReason(o, reason);
              } else {
                await onUpdateStatus(o.id, 'cancelled');
              }
            }
            selection.clear();
          } finally {
            setBulkBusy(false);
          }
        }}
      />
    </div>
  );
}

function OrderStatusText({ status }: { status: OrderStatus }) {
  if (status === 'unassigned') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-amber-700">
        <Clock className="w-3.5 h-3.5" />
        Unassigned
      </span>
    );
  }
  if (status === 'assigned') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-blue-700">
        <ArrowRight className="w-3.5 h-3.5" />
        Assigned
      </span>
    );
  }
  if (status === 'completed') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700">
        <CheckCircle2 className="w-3.5 h-3.5" />
        Completed
      </span>
    );
  }
  return <span className="text-xs font-medium text-slate-500">Cancelled</span>;
}
