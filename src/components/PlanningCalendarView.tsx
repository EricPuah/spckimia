import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeftRight,
  Ban,
  Calendar as CalendarIcon,
  CalendarCheck2,
  CalendarPlus,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  ClipboardCheck,
  Copy,
  Maximize2,
  Minimize2,
  MoveRight,
  Pencil,
  Plus,
  RotateCcw,
  Share2,
  Sparkles,
  Trash2,
  Truck as TruckIcon,
  UserX,
  Wrench,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import {
  CARGO_TYPE_OPTIONS,
  DEFAULT_TRUCK_MOVEMENT_TYPE_SEED,
  getOrderCollectionDate,
  getProductColorStyle,
  getStopLteLabel,
  isCargoProduct,
  normalizeProductName,
  normalizeTruckClass,
  sortProducts,
  TRUCK_MOVEMENT_OUTCOME_LABELS,
  TRUCK_MOVEMENT_OUTCOMES,
  truckCanPullTrailer,
  type CollectionPoint,
  type CustomerSicSpec,
  type CustomerSite,
  type Driver,
  type DriverLeave,
  type DriverRecordView,
  type DriverTrainingBooking,
  type MaintenancePlan,
  type MovementAssetType,
  type OrderStatus,
  type ProductConfig,
  type ProductType,
  type Tank,
  type Trailer,
  type TransportOrder,
  type Truck,
  type TruckMovement,
  type TruckMovementOutcome,
  type TruckMovementType,
  type VehicleExpiryRecord,
  type Workshop,
} from '../types/logistics';
import {
  analyzeOrderAssignments,
  compareUnitCodes,
  evaluateManualAssignment,
  findMonsantoReservedTrailer,
  findPuspakomTgLangsatWorkshop,
  findTrailerMaintenanceOnDate,
  findTruckMaintenanceOnDate,
  getAvailableWorkshopsForMovementType,
  getDriverUnitCode,
  getMaintenanceAssetType,
  getMovementAssetType,
  getResolvedTruckUnitCode,
  getTodayISO,
  isMonsantoDeliveryOrder,
  isPuspakomMovementType,
  isPuspakomTgLangsatWorkshop,
  PUSPAKOM_TG_LANGSAT_LABEL,
  sortDriversByUnitCode,
  sortWorkshopsAlphabetically,
} from '../utils/dispatchEngine';
import {
  addDaysIso,
  addMonthsIso,
  buildBoardScheduleData,
  buildFleetScheduleRows,
  formatDayHeading,
  formatDriverShortName,
  formatMaintenanceCalendarLabel,
  formatMatrixDateParts,
  formatOrderDriversLabel,
  formatOrderRouteTitle,
  formatShortDay,
  formatShortJoinedDate,
  formatTruckMovementCalendarLabel,
  getCalendarMaintenanceAndInspectionsForDate,
  getMondayOfWeekIso,
  getOrderMatrixTone,
  getProductBandColorClass,
  getPublicHolidayInfo,
  getPublicHolidayLabel,
  getRowBlockersOnDate,
  getRowSiteConflictHint,
  getToneClasses,
  groupFleetRowsByProduct,
  isInspectionMovement,
  isSundayIso,
  loadCustomHolidays,
  saveCustomHolidays,
  shiftCollectionDateForTargetDelivery,
  sortOrdersProductFirst,
  type CustomHoliday,
  type FleetScheduleRow,
} from '../utils/planningCalendarUtils';
import { ProductBadge } from './ProductBadge';
import { useConfirmDelete } from './ConfirmDeleteModal';
import { CancelOrderModal } from './CancelOrderModal';
import { DailyShareSheetModal } from './DailyShareSheetModal';
import { TruckMovementModal } from './TruckMovementsView';

type CalendarMode = 'board' | 'daily' | 'weekly' | 'monthly';
type DailyScope = 'all' | 'week' | 'month';
type BoardSpan = 7 | 14;

interface PlanningCalendarViewProps {
  orders: TransportOrder[];
  drivers: DriverRecordView[];
  trucks: Truck[];
  trailers: Trailer[];
  tanks: Tank[];
  sites?: CustomerSite[];
  collectionPoints?: CollectionPoint[];
  driverLeaves?: DriverLeave[];
  maintenancePlans?: MaintenancePlan[];
  trainingBookings?: DriverTrainingBooking[];
  truckMovements?: TruckMovement[];
  truckMovementTypes?: TruckMovementType[];
  workshops?: Workshop[];
  sicCatalog?: readonly CustomerSicSpec[];
  vehicleExpiryRecords?: VehicleExpiryRecord[];
  products?: ProductConfig[];
  onOpenNewOrderForDate: (
    dateIso: string,
    defaults?: {
      defaultProduct?: string;
      driverId?: string;
      truckId?: string;
    }
  ) => void;
  onEditOrder: (order: TransportOrder) => void;
  onCopyOrder?: (order: TransportOrder) => void;
  onOpenMatchModal: (order: TransportOrder) => void;
  onOpenAvailabilityForDate: (dateIso: string) => void;
  onSwapOrders?: (
    orderAId: string,
    orderBId: string,
    options?: { swapDates?: boolean }
  ) => Promise<void>;
  onMoveOrder?: (
    orderId: string,
    payload: {
      targetRow: FleetScheduleRow;
      targetDeliveryDate?: string;
      driverOverride?: Driver | null;
      truckOverride?: Truck | null;
      trailerOverride?: Trailer | null;
      tankOverride?: Tank | null;
      score?: number;
      notes?: string;
    }
  ) => Promise<void>;
  onClearAssignment?: (orderId: string) => Promise<void>;
  onUpdateOrderStatus?: (orderId: string, status: OrderStatus) => Promise<void>;
  onCancelOrderWithReason?: (order: TransportOrder, reason: string) => Promise<void>;
  onDeleteOrder?: (orderId: string) => Promise<void>;
  onReactivateOrder?: (orderId: string) => Promise<void>;
  onSaveMaintenancePlan?: (
    input: Omit<MaintenancePlan, 'id' | 'ownerId'> & { id?: string }
  ) => Promise<void>;
  onCancelMaintenancePlan?: (planId: string) => Promise<void>;
  onDeleteMaintenancePlan?: (planId: string) => Promise<void>;
  onSaveTruckMovement?: (
    input: Omit<TruckMovement, 'id' | 'ownerId'> & { id?: string }
  ) => Promise<void>;
  onDeleteTruckMovement?: (movementId: string) => Promise<void>;
}

type ScheduleEditorModalState =
  | {
      kind: 'maintenance';
      editingPlan: MaintenancePlan | null;
      dateIso: string;
      assetType: MovementAssetType;
      assetId: string;
    }
  | {
      kind: 'inspection';
      editingMovement: TruckMovement | null;
      dateIso: string;
      assetType: MovementAssetType;
      assetId: string;
    };

const WEEKDAY_LABELS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const MONTH_NAMES = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

function roundTons(val: number): number {
  return Math.round(val * 100) / 100;
}

const BOARD_DATE_COL_WIDTH = 128;

function getInspectionToneClasses(outcome: TruckMovementOutcome): string {
  if (outcome === 'passed' || outcome === 'completed') {
    return 'bg-emerald-100 border-emerald-400 text-emerald-950 hover:border-emerald-600';
  }
  if (outcome === 'failed') {
    return 'bg-red-100 border-red-400 text-red-950 hover:border-red-600';
  }
  return 'bg-amber-100 border-amber-400 text-amber-950 hover:border-amber-600';
}

export function PlanningCalendarView({
  orders,
  drivers,
  trucks,
  trailers,
  tanks,
  sites = [],
  collectionPoints = [],
  driverLeaves = [],
  maintenancePlans = [],
  trainingBookings = [],
  truckMovements = [],
  truckMovementTypes = [],
  workshops = [],
  sicCatalog,
  vehicleExpiryRecords = [],
  products = [],
  onOpenNewOrderForDate,
  onEditOrder,
  onCopyOrder,
  onOpenMatchModal,
  onOpenAvailabilityForDate,
  onSwapOrders,
  onMoveOrder,
  onClearAssignment,
  onUpdateOrderStatus,
  onCancelOrderWithReason,
  onDeleteOrder,
  onReactivateOrder,
  onSaveMaintenancePlan,
  onCancelMaintenancePlan,
  onDeleteMaintenancePlan,
  onSaveTruckMovement,
  onDeleteTruckMovement,
}: PlanningCalendarViewProps) {
  const todayIso = useMemo(() => getTodayISO(), []);
  const confirmDelete = useConfirmDelete();
  const [mode, setMode] = useState<CalendarMode>('board');
  const [boardSpan, setBoardSpan] = useState<BoardSpan>(14);
  const [boardZoom, setBoardZoom] = useState<number>(100);
  const boardTopScrollRef = useRef<HTMLDivElement | null>(null);
  const boardTableScrollRef = useRef<HTMLDivElement | null>(null);
  const isSyncingBoardScrollRef = useRef<boolean>(false);
  const [boardScrollContentWidth, setBoardScrollContentWidth] = useState<number>(0);
  const [dailyScope, setDailyScope] = useState<DailyScope>('all');
  const [anchorDate, setAnchorDate] = useState<string>(todayIso);
  const [selectedDay, setSelectedDay] = useState<string>(todayIso);
  const [filterDriverId, setFilterDriverId] = useState<string>('all');
  const [filterTruckId, setFilterTruckId] = useState<string>('all');
  const [filterProduct, setFilterProduct] = useState<'all' | ProductType>('all');
  const [filterDate, setFilterDate] = useState<string>('');
  const [isFullscreen, setIsFullscreen] = useState<boolean>(false);
  const calendarRootRef = useRef<HTMLDivElement | null>(null);
  const nativeFullscreenActiveRef = useRef<boolean>(false);
  const [customHolidays, setCustomHolidays] = useState<CustomHoliday[]>(() =>
    loadCustomHolidays()
  );
  const [holidayModalOpen, setHolidayModalOpen] = useState<boolean>(false);
  const [newHolidayDate, setNewHolidayDate] = useState<string>(todayIso);
  const [newHolidayName, setNewHolidayName] = useState<string>('');
  const [newHolidayRegion, setNewHolidayRegion] = useState<string>('MY · SG');
  const [newHolidayIsReplacement, setNewHolidayIsReplacement] = useState<boolean>(true);

  // Exchange / Move interactive state
  const [sourceOrderId, setSourceOrderId] = useState<string | null>(null);
  const [targetSwapOrderId, setTargetSwapOrderId] = useState<string | null>(null);
  const [swapDatesAlso, setSwapDatesAlso] = useState<boolean>(true);
  const [moveTarget, setMoveTarget] = useState<{
    rowId: string;
    dateIso: string;
  } | null>(null);
  const [moveTruckId, setMoveTruckId] = useState<string>('');
  const [moveTrailerId, setMoveTrailerId] = useState<string>('');
  const [draggingOrderId, setDraggingOrderId] = useState<string | null>(null);
  const [dragOverKey, setDragOverKey] = useState<string | null>(null);
  const [actionBusy, setActionBusy] = useState<boolean>(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [scheduleEditor, setScheduleEditor] = useState<ScheduleEditorModalState | null>(null);
  const [movementModalState, setMovementModalState] = useState<{
    editing: TruckMovement | null;
    defaultAssetType: MovementAssetType;
    initialDate: string;
    initialTruckId?: string;
    initialTrailerId?: string;
    initialTankId?: string;
    allowAssetTypeSwitch?: boolean;
  } | null>(null);
  const [cancelOrderTarget, setCancelOrderTarget] = useState<TransportOrder | null>(null);
  const [shareModalDate, setShareModalDate] = useState<string | null>(null);

  const driverMap = useMemo(() => new Map(drivers.map((d) => [d.id, d])), [drivers]);
  const truckMap = useMemo(() => new Map(trucks.map((t) => [t.id, t])), [trucks]);
  const trailerMap = useMemo(() => new Map(trailers.map((r) => [r.id, r])), [trailers]);
  const tankMap = useMemo(() => new Map(tanks.map((k) => [k.id, k])), [tanks]);
  const orderMap = useMemo(() => new Map(orders.map((o) => [o.id, o])), [orders]);

  const productFilterOptions = useMemo(
    () =>
      sortProducts(
        [
          ...(products.length > 0 ? products.map((p) => p.code || p.id) : CARGO_TYPE_OPTIONS),
          ...orders.map((o) => o.cargoType),
        ],
        products
      ),
    [products, orders]
  );

  const sortedDrivers = useMemo(
    () => sortDriversByUnitCode(drivers, trucks, vehicleExpiryRecords),
    [drivers, trucks, vehicleExpiryRecords]
  );
  const sortedTrucks = useMemo(
    () =>
      [...trucks].sort((a, b) => {
        const ucA = getResolvedTruckUnitCode(a, vehicleExpiryRecords);
        const ucB = getResolvedTruckUnitCode(b, vehicleExpiryRecords);
        const cmp = compareUnitCodes(ucA, ucB);
        return cmp !== 0 ? cmp : a.plateNumber.localeCompare(b.plateNumber);
      }),
    [trucks, vehicleExpiryRecords]
  );
  const sortedTrailers = useMemo(
    () => [...trailers].sort((a, b) => a.trailerCode.localeCompare(b.trailerCode)),
    [trailers]
  );

  const fleetRows = useMemo(
    () =>
      buildFleetScheduleRows({
        drivers,
        trucks,
        trailers,
        tanks,
        vehicleExpiryRecords,
        products,
      }),
    [drivers, trucks, trailers, tanks, vehicleExpiryRecords, products]
  );

  useEffect(() => {
    const onFullscreenChange = () => {
      if (document.fullscreenElement) {
        nativeFullscreenActiveRef.current = true;
      } else if (nativeFullscreenActiveRef.current) {
        nativeFullscreenActiveRef.current = false;
        setIsFullscreen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (
        e.key === 'Escape' &&
        isFullscreen &&
        !holidayModalOpen &&
        !shareModalDate &&
        !scheduleEditor &&
        !movementModalState &&
        !cancelOrderTarget
      ) {
        if (document.fullscreenElement) {
          void document.exitFullscreen().catch(() => {});
        }
        nativeFullscreenActiveRef.current = false;
        setIsFullscreen(false);
      }
    };
    document.addEventListener('fullscreenchange', onFullscreenChange);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('fullscreenchange', onFullscreenChange);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [isFullscreen, holidayModalOpen, shareModalDate, scheduleEditor, movementModalState, cancelOrderTarget]);

  useEffect(() => {
    return () => {
      if (nativeFullscreenActiveRef.current && document.fullscreenElement) {
        void document.exitFullscreen().catch(() => {});
      }
    };
  }, []);

  const toggleFullscreen = () => {
    if (isFullscreen) {
      if (document.fullscreenElement) {
        void document.exitFullscreen().catch(() => {});
      }
      nativeFullscreenActiveRef.current = false;
      setIsFullscreen(false);
      return;
    }
    setIsFullscreen(true);
    // Request fullscreen on documentElement rather than calendarRootRef so sibling modals (Plan Order, Assign, Delete) stay in the top layer
    const docEl = document.documentElement;
    if (docEl && typeof docEl.requestFullscreen === 'function') {
      void docEl.requestFullscreen().catch(() => {
        // Graceful fallback to fixed full-viewport overlay if iframe blocks native fullscreen
      });
    }
  };

  const handleAddCustomHoliday = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanDate = newHolidayDate.trim().slice(0, 10);
    const cleanName = newHolidayName.trim();
    if (!cleanDate || !cleanName) return;
    const entry: CustomHoliday = {
      id: `hol_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      dateIso: cleanDate,
      name: cleanName,
      region: newHolidayRegion.trim() || 'MY · SG',
      isReplacement: newHolidayIsReplacement,
    };
    setCustomHolidays((prev) => {
      const next = [...prev.filter((h) => h.dateIso !== cleanDate), entry].sort((a, b) =>
        a.dateIso.localeCompare(b.dateIso)
      );
      saveCustomHolidays(next);
      return next;
    });
    setNewHolidayName('');
  };

  const handleDeleteCustomHoliday = (id: string) => {
    setCustomHolidays((prev) => {
      const next = prev.filter((h) => h.id !== id);
      saveCustomHolidays(next);
      return next;
    });
  };

  const filteredOrders = useMemo(() => {
    return orders.filter((order) => {
      if (filterDate && order.deliveryDate !== filterDate) {
        return false;
      }
      if (
        filterDriverId !== 'all' &&
        order.assignedDriverId !== filterDriverId &&
        order.secondaryDriverId !== filterDriverId
      ) {
        return false;
      }
      if (filterTruckId !== 'all' && order.assignedTruckId !== filterTruckId) {
        return false;
      }
      if (
        filterProduct !== 'all' &&
        normalizeProductName(order.cargoType) !== filterProduct
      ) {
        return false;
      }
      return true;
    });
  }, [orders, filterDate, filterDriverId, filterTruckId, filterProduct]);

  const hasActiveFilter =
    filterDate !== '' ||
    filterDriverId !== 'all' ||
    filterTruckId !== 'all' ||
    filterProduct !== 'all';

  const ordersByDate = useMemo(() => {
    const map = new Map<string, TransportOrder[]>();
    const sorted = sortOrdersProductFirst(filteredOrders, products);
    for (const order of sorted) {
      if (!order.deliveryDate) continue;
      const list = map.get(order.deliveryDate) ?? [];
      list.push(order);
      map.set(order.deliveryDate, list);
    }
    return map;
  }, [filteredOrders, products]);

  const boardDates = useMemo(() => {
    const mon = getMondayOfWeekIso(anchorDate);
    return Array.from({ length: boardSpan }, (_, i) => addDaysIso(mon, i));
  }, [anchorDate, boardSpan]);

  useEffect(() => {
    if (mode !== 'board') return;
    const el = boardTableScrollRef.current;
    if (!el) return;
    const updateWidth = () => {
      setBoardScrollContentWidth(el.scrollWidth);
      if (boardTopScrollRef.current && boardTopScrollRef.current.scrollLeft !== el.scrollLeft) {
        boardTopScrollRef.current.scrollLeft = el.scrollLeft;
      }
    };
    updateWidth();
    const rafId = window.requestAnimationFrame(updateWidth);
    const ro =
      typeof ResizeObserver !== 'undefined' ? new ResizeObserver(updateWidth) : null;
    if (ro) {
      ro.observe(el);
      const tbl = el.firstElementChild;
      if (tbl) ro.observe(tbl);
    }
    window.addEventListener('resize', updateWidth);
    return () => {
      window.cancelAnimationFrame(rafId);
      ro?.disconnect();
      window.removeEventListener('resize', updateWidth);
    };
  }, [mode, boardSpan, boardZoom, boardDates]);

  const weekDates = useMemo(() => {
    const mon = getMondayOfWeekIso(anchorDate);
    return Array.from({ length: 7 }, (_, i) => addDaysIso(mon, i));
  }, [anchorDate]);

  const monthMeta = useMemo(() => {
    const dt = new Date(Date.UTC(Number(anchorDate.slice(0, 4)) || 2026, (Number(anchorDate.slice(5, 7)) || 1) - 1, 1));
    const year = dt.getUTCFullYear();
    const month = dt.getUTCMonth();
    const firstIso = `${year}-${String(month + 1).padStart(2, '0')}-01`;
    const gridStartIso = getMondayOfWeekIso(firstIso);
    const days = Array.from({ length: 42 }, (_, i) => addDaysIso(gridStartIso, i));
    return {
      year,
      month,
      monthKey: `${year}-${String(month + 1).padStart(2, '0')}`,
      label: `${MONTH_NAMES[month]} ${year}`,
      days,
    };
  }, [anchorDate]);

  const visibleOrders = useMemo(() => {
    if (mode === 'board') {
      const set = new Set(boardDates);
      return filteredOrders.filter((o) => set.has(o.deliveryDate));
    }
    if (mode === 'weekly') {
      const set = new Set(weekDates);
      return filteredOrders.filter((o) => set.has(o.deliveryDate));
    }
    if (mode === 'monthly') {
      return filteredOrders.filter((o) => o.deliveryDate.startsWith(monthMeta.monthKey));
    }
    if (dailyScope === 'week') {
      const set = new Set(weekDates);
      return filteredOrders.filter((o) => set.has(o.deliveryDate));
    }
    if (dailyScope === 'month') {
      return filteredOrders.filter((o) => o.deliveryDate.startsWith(monthMeta.monthKey));
    }
    return filteredOrders;
  }, [mode, dailyScope, filteredOrders, boardDates, weekDates, monthMeta.monthKey]);

  // Index board orders + preload cues + cross-product driver placeholders following product first
  const boardCellIndex = useMemo(
    () =>
      buildBoardScheduleData({
        orders: filteredOrders,
        boardDates,
        baseRows: fleetRows,
        drivers,
        trucks,
        trailers,
        tanks,
        vehicleExpiryRecords,
        products,
      }),
    [
      filteredOrders,
      boardDates,
      fleetRows,
      drivers,
      trucks,
      trailers,
      tanks,
      vehicleExpiryRecords,
      products,
    ]
  );

  const fleetRowMap = useMemo(
    () => new Map(boardCellIndex.allRows.map((r) => [r.rowId, r])),
    [boardCellIndex.allRows]
  );

  const visibleFleetRows = useMemo(() => {
    const boardSet = new Set(boardDates);
    return boardCellIndex.allRows.filter((row) => {
      if (filterDriverId !== 'all') {
        const matchesDriverRow = row.driver?.id === filterDriverId;
        const hasDriverOrderOnRow = visibleOrders.some(
          (o) =>
            (o.assignedDriverId === filterDriverId || o.secondaryDriverId === filterDriverId) &&
            boardSet.has(o.deliveryDate) &&
            boardCellIndex.orderPlacedRowMap.get(o.id) === row.rowId
        );
        if (!matchesDriverRow && !hasDriverOrderOnRow) return false;
      }
      if (filterTruckId !== 'all') {
        const matchesTruckRow = row.truck?.id === filterTruckId;
        const hasTruckOrderOnRow = visibleOrders.some(
          (o) =>
            o.assignedTruckId === filterTruckId &&
            boardSet.has(o.deliveryDate) &&
            boardCellIndex.orderPlacedRowMap.get(o.id) === row.rowId
        );
        if (!matchesTruckRow && !hasTruckOrderOnRow) return false;
      }
      if (filterProduct !== 'all') {
        if (normalizeProductName(row.productGroup) !== filterProduct) {
          return false;
        }
      }
      return true;
    });
  }, [
    boardCellIndex.allRows,
    boardCellIndex.orderPlacedRowMap,
    boardDates,
    filterDriverId,
    filterTruckId,
    filterProduct,
    visibleOrders,
  ]);

  const groupedVisibleFleetRows = useMemo(
    () => groupFleetRowsByProduct(visibleFleetRows, products),
    [visibleFleetRows, products]
  );

  const canManageMaintenanceOrInspection = Boolean(onSaveMaintenancePlan || onSaveTruckMovement);

  const openNewScheduleEntry = (
    kind: 'maintenance' | 'inspection',
    dateIso: string,
    row?: FleetScheduleRow
  ) => {
    let assetType: MovementAssetType = 'truck';
    if (row) {
      if (row.truck) assetType = 'truck';
      else if (row.trailer) assetType = 'trailer';
      else if (row.tank) assetType = 'tank';
    }
    const targetDate = dateIso || selectedDay || todayIso;
    if (onSaveTruckMovement) {
      setMovementModalState({
        editing: null,
        defaultAssetType: assetType,
        initialDate: targetDate,
        initialTruckId: row?.truck?.id,
        initialTrailerId: row?.trailer?.id,
        initialTankId: row?.tank?.id,
        allowAssetTypeSwitch: true,
      });
      return;
    }
    let assetId = sortedTrucks[0]?.id ?? '';
    if (row) {
      if (row.truck) assetId = row.truck.id;
      else if (row.trailer) assetId = row.trailer.id;
      else if (row.tank) assetId = row.tank.id;
    }
    setScheduleEditor({
      kind,
      editingPlan: null,
      editingMovement: null,
      dateIso: targetDate,
      assetType,
      assetId,
    } as ScheduleEditorModalState);
  };

  const openEditMaintenancePlanModal = (plan: MaintenancePlan) => {
    const assetType = getMaintenanceAssetType(plan);
    const assetId =
      assetType === 'trailer'
        ? plan.trailerId ?? ''
        : assetType === 'tank'
        ? plan.tankId ?? ''
        : plan.truckId;
    setScheduleEditor({
      kind: 'maintenance',
      editingPlan: plan,
      dateIso: plan.startDate,
      assetType,
      assetId,
    });
  };

  const openEditInspectionModal = (movement: TruckMovement) => {
    const assetType = getMovementAssetType(movement);
    if (onSaveTruckMovement) {
      setMovementModalState({
        editing: movement,
        defaultAssetType: assetType,
        initialDate: movement.date,
        initialTruckId: movement.truckId || undefined,
        initialTrailerId: movement.trailerId || undefined,
        initialTankId: movement.tankId || undefined,
        allowAssetTypeSwitch: true,
      });
      return;
    }
    const assetId =
      assetType === 'trailer'
        ? movement.trailerId ?? ''
        : assetType === 'tank'
        ? movement.tankId ?? ''
        : movement.truckId;
    setScheduleEditor({
      kind: 'inspection',
      editingMovement: movement,
      dateIso: movement.date,
      assetType,
      assetId,
    });
  };

  const requestDeleteOrder = (order: TransportOrder) => {
    if (!onDeleteOrder) return;
    void confirmDelete({
      entryType: 'Order',
      itemName: `${order.lteNumber} (${order.customerName} — ${order.siteName})`,
      description:
        'Delete removes this order permanently (use only if it should never have existed). Use Cancel instead to keep last-minute cancellations for customer tracking.',
    }).then((confirmed) => {
      if (confirmed) void onDeleteOrder(order.id);
    });
  };

  const getScheduleAssetLabel = (
    assetType: MovementAssetType,
    truckId?: string,
    trailerId?: string,
    tankId?: string
  ): string => {
    if (assetType === 'trailer') {
      const trl = trailerId ? trailerMap.get(trailerId) : undefined;
      return trl ? `Trailer ${trl.trailerCode}` : 'Trailer';
    }
    if (assetType === 'tank') {
      const tnk = tankId ? tankMap.get(tankId) : undefined;
      return tnk ? `Tank ${tnk.tankCode}` : 'Tank';
    }
    const trk = truckId ? truckMap.get(truckId) : undefined;
    if (!trk) return 'Prime Mover';
    const uc = getResolvedTruckUnitCode(trk, vehicleExpiryRecords);
    return uc ? `${uc} · ${trk.plateNumber}` : trk.plateNumber;
  };

  const dailyGroups = useMemo(() => {
    const dateSet = new Set<string>();
    for (const o of visibleOrders) {
      if (o.deliveryDate) dateSet.add(o.deliveryDate);
    }

    const inScope = (dateIso: string) => {
      if (filterDate && dateIso !== filterDate) return false;
      if (dailyScope === 'week') return weekDates.includes(dateIso);
      if (dailyScope === 'month') return dateIso.startsWith(monthMeta.monthKey);
      return true;
    };

    if (filterDriverId === 'all' && filterProduct === 'all') {
      for (const plan of maintenancePlans) {
        if (plan.status === 'cancelled' || !plan.startDate) continue;
        const end = plan.endDate && plan.endDate >= plan.startDate ? plan.endDate : plan.startDate;
        let cur = plan.startDate;
        let guard = 0;
        while (cur <= end && guard < 45) {
          if (inScope(cur)) dateSet.add(cur);
          cur = addDaysIso(cur, 1);
          guard += 1;
        }
      }
      for (const mov of truckMovements) {
        if (mov.outcome === 'cancelled' || !mov.date) continue;
        if (inScope(mov.date)) dateSet.add(mov.date);
      }
    }

    const dates = Array.from(dateSet).sort();
    return dates
      .map((dateIso) => {
        const dayOrders = ordersByDate.get(dateIso) ?? [];
        const totalTons = roundTons(dayOrders.reduce((s, o) => s + o.volumeTons, 0));
        const unassigned = dayOrders.filter((o) => o.status === 'unassigned').length;
        const dayProducts = sortProducts(dayOrders.map((o) => o.cargoType), products);
        const dayMaint = getCalendarMaintenanceAndInspectionsForDate({
          dateIso,
          maintenancePlans,
          truckMovements,
          filterTruckId,
          trailers,
          tanks,
        });
        return {
          dateIso,
          orders: dayOrders,
          totalTons,
          unassigned,
          products: dayProducts,
          maintenancePlans: dayMaint.maintenancePlans,
          inspections: dayMaint.inspections,
        };
      })
      .filter(
        (g) =>
          g.orders.length > 0 ||
          g.maintenancePlans.length > 0 ||
          g.inspections.length > 0
      );
  }, [
    visibleOrders,
    ordersByDate,
    products,
    maintenancePlans,
    truckMovements,
    filterDate,
    dailyScope,
    weekDates,
    monthMeta.monthKey,
    filterDriverId,
    filterProduct,
    filterTruckId,
    trailers,
    tanks,
  ]);

  const handleNavigate = (dir: -1 | 1) => {
    if (mode === 'monthly' || (mode === 'daily' && dailyScope === 'month')) {
      setAnchorDate((prev) => addMonthsIso(prev, dir));
    } else if (mode === 'board') {
      setAnchorDate((prev) => addDaysIso(prev, dir * 7));
    } else {
      setAnchorDate((prev) => addDaysIso(prev, dir * 7));
    }
  };

  const handleToday = () => {
    setAnchorDate(todayIso);
    setSelectedDay(todayIso);
  };

  const periodLabel =
    mode === 'monthly' || (mode === 'daily' && dailyScope === 'month')
      ? monthMeta.label
      : mode === 'daily' && dailyScope === 'all'
      ? 'All Scheduled Days'
      : mode === 'board'
      ? `${formatMatrixDateParts(boardDates[0]).dateLabel} – ${
          formatMatrixDateParts(boardDates[boardDates.length - 1]).dateLabel
        }`
      : `Week of ${formatShortDay(weekDates[0])} – ${formatShortDay(weekDates[6])}`;

  const selectedDayOrders = ordersByDate.get(selectedDay) ?? [];
  const selectedDayMaintAndInsp = useMemo(
    () =>
      getCalendarMaintenanceAndInspectionsForDate({
        dateIso: selectedDay,
        maintenancePlans,
        truckMovements,
        filterTruckId,
        trailers,
        tanks,
      }),
    [selectedDay, maintenancePlans, truckMovements, filterTruckId, trailers, tanks]
  );

  const sourceOrder = sourceOrderId ? orderMap.get(sourceOrderId) ?? null : null;
  const targetSwapOrder = targetSwapOrderId ? orderMap.get(targetSwapOrderId) ?? null : null;
  const moveTargetRow = moveTarget ? fleetRowMap.get(moveTarget.rowId) ?? null : null;

  const resetExchangeSelection = () => {
    setSourceOrderId(null);
    setTargetSwapOrderId(null);
    setMoveTarget(null);
    setMoveTruckId('');
    setMoveTrailerId('');
    setSwapDatesAlso(true);
    setActionError(null);
  };

  const canModifyOrder = (order: TransportOrder) =>
    order.status !== 'completed' && order.status !== 'cancelled';

  const handleSelectOrderForSwap = (order: TransportOrder) => {
    if (!canModifyOrder(order)) return;
    setActionError(null);

    if (!sourceOrderId) {
      setSourceOrderId(order.id);
      setTargetSwapOrderId(null);
      setMoveTarget(null);
      setMoveTruckId('');
      setMoveTrailerId('');
      return;
    }

    if (sourceOrderId === order.id) {
      resetExchangeSelection();
      return;
    }

    setTargetSwapOrderId(order.id);
    setMoveTarget(null);
    setMoveTruckId('');
    setMoveTrailerId('');
  };

  const reservedMonsantoTrailer = useMemo(
    () => findMonsantoReservedTrailer(trailers),
    [trailers]
  );

  const initMoveTarget = (row: FleetScheduleRow, dateIso: string, orderToMove: TransportOrder) => {
    const isCargo = isCargoProduct(orderToMove.cargoType);
    const isMonsanto = isMonsantoDeliveryOrder(orderToMove, sites);
    setTargetSwapOrderId(null);
    setMoveTarget({ rowId: row.rowId, dateIso });
    setMoveTruckId(row.truck?.id ?? '');
    setMoveTrailerId(
      isCargo || !row.truck || !truckCanPullTrailer(normalizeTruckClass(row.truck.truckClass))
        ? ''
        : isMonsanto && reservedMonsantoTrailer
        ? reservedMonsantoTrailer.id
        : row.trailer?.id ?? ''
    );
  };

  const handleSelectEmptyCellMove = (row: FleetScheduleRow, dateIso: string) => {
    if (!sourceOrder || !row.driver || !row.truck) return;
    setActionError(null);
    initMoveTarget(row, dateIso, sourceOrder);
  };

  // Live compliance preview for swap
  const swapPreviewCheck = useMemo(() => {
    if (!sourceOrder || !targetSwapOrder) return null;

    const evalPair = (ord: TransportOrder, partner: TransportOrder, nextDate: string) => {
      if (!partner.assignedDriverId || !partner.assignedTruckId) {
        return {
          label: `${ord.lteNumber} becomes Unassigned`,
          blockers: [] as string[],
          hardBlockers: [] as string[],
          warnings: [] as string[],
        };
      }
      const drv = driverMap.get(partner.assignedDriverId) ?? null;
      const trk = truckMap.get(partner.assignedTruckId) ?? null;
      const trl = partner.assignedTrailerId ? trailerMap.get(partner.assignedTrailerId) ?? null : null;
      const tnk = partner.assignedTankId ? tankMap.get(partner.assignedTankId) ?? null : null;
      const shiftedDates = shiftCollectionDateForTargetDelivery(ord, nextDate);
      const patchedOrder: TransportOrder = {
        ...ord,
        deliveryDate: shiftedDates.deliveryDate,
        collectionDate: shiftedDates.collectionDate,
      };
      const remainingOrders = orders.filter(
        (o) => o.id !== sourceOrder.id && o.id !== targetSwapOrder.id
      );
      const analysis = analyzeOrderAssignments(
        patchedOrder,
        sites,
        drivers,
        trucks,
        trailers,
        tanks,
        remainingOrders,
        driverLeaves,
        maintenancePlans,
        products,
        collectionPoints,
        truckMovements,
        workshops,
        trainingBookings,
        sicCatalog
      );
      const res = evaluateManualAssignment({
        order: patchedOrder,
        analysis,
        driver: drv,
        truck: trk,
        trailer: trl,
        tank: tnk,
        sites,
        drivers,
        trucks,
        trailers,
        tanks,
        allOrders: remainingOrders,
        driverLeaves,
        maintenancePlans,
        products,
        collectionPoints,
        truckMovements,
        workshops,
        trainingBookings,
        sicCatalog,
      });
      return {
        label: `${ord.lteNumber} → ${drv?.name ?? 'Driver'} · ${trk?.plateNumber ?? 'Truck'}`,
        blockers: res.blockers,
        hardBlockers: res.hardBlockers,
        warnings: res.warnings,
      };
    };

    const aNextDate = swapDatesAlso ? targetSwapOrder.deliveryDate : sourceOrder.deliveryDate;
    const bNextDate = swapDatesAlso ? sourceOrder.deliveryDate : targetSwapOrder.deliveryDate;
    const sideA = evalPair(sourceOrder, targetSwapOrder, aNextDate);
    const sideB = evalPair(targetSwapOrder, sourceOrder, bNextDate);
    return {
      sideA,
      sideB,
      allBlockers: [...sideA.blockers, ...sideB.blockers],
      allHardBlockers: [...sideA.hardBlockers, ...sideB.hardBlockers],
      allWarnings: [...sideA.warnings, ...sideB.warnings],
    };
  }, [
    sourceOrder,
    targetSwapOrder,
    swapDatesAlso,
    driverMap,
    truckMap,
    trailerMap,
    tankMap,
    orders,
    sites,
    drivers,
    trucks,
    trailers,
    tanks,
    driverLeaves,
    maintenancePlans,
    products,
    collectionPoints,
    truckMovements,
    workshops,
    trainingBookings,
    sicCatalog,
  ]);

  const selectedMoveTruck = useMemo(() => {
    if (!moveTargetRow) return null;
    if (moveTruckId) return truckMap.get(moveTruckId) ?? moveTargetRow.truck;
    return moveTargetRow.truck;
  }, [moveTargetRow, moveTruckId, truckMap]);

  const selectedMoveTrailer = useMemo(() => {
    if (!sourceOrder || !moveTargetRow) return null;
    if (isCargoProduct(sourceOrder.cargoType)) return null;
    if (selectedMoveTruck && !truckCanPullTrailer(normalizeTruckClass(selectedMoveTruck.truckClass))) {
      return null;
    }
    if (moveTrailerId) return trailerMap.get(moveTrailerId) ?? null;
    return null;
  }, [sourceOrder, moveTargetRow, selectedMoveTruck, moveTrailerId, trailerMap]);

  const selectedMoveTank = useMemo(() => {
    if (!sourceOrder || !selectedMoveTrailer || isCargoProduct(sourceOrder.cargoType)) return null;
    return tanks.find((k) => k.currentTrailerId === selectedMoveTrailer.id) ?? null;
  }, [sourceOrder, selectedMoveTrailer, tanks]);

  // Live compliance preview for move to row+date
  const movePreviewCheck = useMemo(() => {
    if (!sourceOrder || !moveTarget || !moveTargetRow) return null;
    const driver = moveTargetRow.driver
      ? driverMap.get(moveTargetRow.driver.id) ?? null
      : null;
    const truck = selectedMoveTruck;
    if (!driver || !truck) {
      return {
        blockers: ['Target row does not have a bound driver and truck.'],
        hardBlockers: [] as string[],
        warnings: [] as string[],
        score: 0,
      };
    }
    const shifted = shiftCollectionDateForTargetDelivery(sourceOrder, moveTarget.dateIso);
    const patchedOrder: TransportOrder = {
      ...sourceOrder,
      collectionDate: shifted.collectionDate,
      deliveryDate: shifted.deliveryDate,
    };
    const remainingOrders = orders.filter((o) => o.id !== sourceOrder.id);
    const analysis = analyzeOrderAssignments(
      patchedOrder,
      sites,
      drivers,
      trucks,
      trailers,
      tanks,
      remainingOrders,
      driverLeaves,
      maintenancePlans,
      products,
      collectionPoints,
      truckMovements,
      workshops,
      trainingBookings,
      sicCatalog
    );
    const isCargo = isCargoProduct(sourceOrder.cargoType);
    const res = evaluateManualAssignment({
      order: patchedOrder,
      analysis,
      driver,
      truck,
      trailer: isCargo ? null : selectedMoveTrailer,
      tank: isCargo ? null : selectedMoveTank,
      sites,
      drivers,
      trucks,
      trailers,
      tanks,
      allOrders: remainingOrders,
      driverLeaves,
      maintenancePlans,
      products,
      collectionPoints,
      truckMovements,
      workshops,
      trainingBookings,
      sicCatalog,
    });
    const effectiveRow: FleetScheduleRow = {
      ...moveTargetRow,
      truck,
      trailer: isCargo ? null : selectedMoveTrailer,
      tank: isCargo ? null : selectedMoveTank,
    };
    const quickHint = getRowSiteConflictHint(patchedOrder, sites, effectiveRow);
    const blockers = quickHint && !res.blockers.includes(quickHint)
      ? [quickHint, ...res.blockers]
      : res.blockers;
    return {
      blockers,
      hardBlockers: res.hardBlockers,
      warnings: res.warnings,
      score: res.score,
    };
  }, [
    sourceOrder,
    moveTarget,
    moveTargetRow,
    selectedMoveTruck,
    selectedMoveTrailer,
    selectedMoveTank,
    driverMap,
    orders,
    sites,
    drivers,
    trucks,
    trailers,
    tanks,
    driverLeaves,
    maintenancePlans,
    products,
    collectionPoints,
    truckMovements,
    workshops,
    trainingBookings,
    sicCatalog,
  ]);

  const executeConfirmSwap = async () => {
    if (!sourceOrder || !targetSwapOrder || !onSwapOrders) return;
    setActionBusy(true);
    setActionError(null);
    try {
      await onSwapOrders(sourceOrder.id, targetSwapOrder.id, {
        swapDates: swapDatesAlso,
      });
      resetExchangeSelection();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Could not swap orders.');
    } finally {
      setActionBusy(false);
    }
  };

  const executeConfirmMove = async () => {
    if (!sourceOrder || !moveTarget || !moveTargetRow || !onMoveOrder) return;
    setActionBusy(true);
    setActionError(null);
    try {
      const isCargo = isCargoProduct(sourceOrder.cargoType);
      await onMoveOrder(sourceOrder.id, {
        targetRow: moveTargetRow,
        targetDeliveryDate: moveTarget.dateIso,
        truckOverride: selectedMoveTruck,
        trailerOverride: isCargo ? null : selectedMoveTrailer,
        tankOverride: isCargo ? null : selectedMoveTank,
        score: movePreviewCheck?.score ?? 80,
      });
      resetExchangeSelection();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Could not move order.');
    } finally {
      setActionBusy(false);
    }
  };

  const executeUnassignSource = async () => {
    if (!sourceOrder || !onClearAssignment) return;
    setActionBusy(true);
    setActionError(null);
    try {
      await onClearAssignment(sourceOrder.id);
      resetExchangeSelection();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Could not unassign order.');
    } finally {
      setActionBusy(false);
    }
  };

  const unassignedBoardTotal = useMemo(() => {
    let count = 0;
    for (const list of boardCellIndex.unassignedMap.values()) {
      count += list.length;
    }
    return count;
  }, [boardCellIndex.unassignedMap]);

  return (
    <div
      ref={calendarRootRef}
      className={
        isFullscreen
          ? 'fixed inset-0 z-[60] bg-slate-50 p-2 sm:p-3 overflow-hidden flex flex-col gap-2'
          : 'space-y-2.5'
      }
    >
      <div className="bg-white border border-slate-200 rounded-xl p-2.5 sm:p-3 space-y-2 shrink-0">
        {/* Row 1: Views, Span/Scope, Zoom, Fullscreen, Navigation, Share Daily, Plan Order */}
        <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2 sm:gap-2.5 min-w-0">
            <div className="inline-flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg overflow-x-auto max-w-full">
              {(
                [
                  { id: 'board', label: 'Schedule Board' },
                  { id: 'daily', label: 'Daily Summary' },
                  { id: 'weekly', label: 'Weekly Plan' },
                  { id: 'monthly', label: 'Monthly Plan' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setMode(tab.id)}
                  className={`px-2.5 sm:px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                    mode === tab.id
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            {mode === 'board' && (
              <div className="inline-flex items-center gap-1 p-1 bg-slate-100 border border-slate-200 rounded-lg">
                {([7, 14] as const).map((span) => (
                  <button
                    key={span}
                    type="button"
                    onClick={() => setBoardSpan(span)}
                    className={`px-2.5 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap ${
                      boardSpan === span
                        ? 'bg-slate-900 text-white'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {span} Days
                  </button>
                ))}
              </div>
            )}

            {mode === 'daily' && (
              <div className="inline-flex items-center gap-1 p-1 bg-slate-100 border border-slate-200 rounded-lg">
                {(
                  [
                    { id: 'all', label: 'All Dates' },
                    { id: 'week', label: 'This Week' },
                    { id: 'month', label: 'This Month' },
                  ] as const
                ).map((scope) => (
                  <button
                    key={scope.id}
                    type="button"
                    onClick={() => setDailyScope(scope.id)}
                    className={`px-2.5 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap ${
                      dailyScope === scope.id
                        ? 'bg-slate-900 text-white'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {scope.label}
                  </button>
                ))}
              </div>
            )}

            {mode === 'board' && (
              <div
                className="inline-flex items-center bg-white border border-slate-200 rounded-lg overflow-hidden"
                role="group"
                aria-label="Schedule board zoom"
              >
                <button
                  type="button"
                  onClick={() => setBoardZoom((z) => Math.max(60, z - 10))}
                  aria-label="Zoom out schedule board"
                  title="Zoom out"
                  className="p-1.5 text-slate-600 hover:text-slate-900 hover:bg-slate-100 disabled:opacity-40"
                  disabled={boardZoom <= 60}
                >
                  <ZoomOut className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => setBoardZoom(100)}
                  title="Reset zoom to 100%"
                  className="px-2 py-1 text-[11px] font-mono font-semibold text-slate-700 border-x border-slate-200 hover:bg-slate-50 tabular-nums min-w-[44px]"
                >
                  {boardZoom}%
                </button>
                <button
                  type="button"
                  onClick={() => setBoardZoom((z) => Math.min(140, z + 10))}
                  aria-label="Zoom in schedule board"
                  title="Zoom in"
                  className="p-1.5 text-slate-600 hover:text-slate-900 hover:bg-slate-100 disabled:opacity-40"
                  disabled={boardZoom >= 140}
                >
                  <ZoomIn className="w-3.5 h-3.5" />
                </button>
              </div>
            )}

            <button
              type="button"
              onClick={toggleFullscreen}
              title={isFullscreen ? 'Exit fullscreen calendar' : 'Expand calendar fullscreen'}
              aria-label={isFullscreen ? 'Exit fullscreen calendar' : 'Expand calendar fullscreen'}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-800 bg-white border border-slate-300 rounded-lg hover:bg-slate-100 whitespace-nowrap"
            >
              {isFullscreen ? (
                <>
                  <Minimize2 className="w-3.5 h-3.5" />
                  Exit Fullscreen
                </>
              ) : (
                <>
                  <Maximize2 className="w-3.5 h-3.5" />
                  Fullscreen
                </>
              )}
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {!(mode === 'daily' && dailyScope === 'all') && (
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => handleNavigate(-1)}
                  aria-label="Previous period"
                  className="p-2 bg-white border border-slate-200 rounded-lg text-slate-600 hover:text-slate-900 hover:bg-slate-50"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={handleToday}
                  className="px-3 py-1.5 text-xs font-medium bg-white border border-slate-200 rounded-lg text-slate-700 hover:bg-slate-50"
                >
                  Today
                </button>
                <button
                  type="button"
                  onClick={() => handleNavigate(1)}
                  aria-label="Next period"
                  className="p-2 bg-white border border-slate-200 rounded-lg text-slate-600 hover:text-slate-900 hover:bg-slate-50"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>
            )}

            <span className="text-sm font-semibold text-slate-900 px-1 tabular-nums">
              {periodLabel}
            </span>

            <button
              type="button"
              onClick={() => setShareModalDate(selectedDay)}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-[#132a52] bg-[#e8eef7] border border-[#c5d3e8] rounded-lg hover:bg-[#d6e1f2] whitespace-nowrap"
            >
              <Share2 className="w-3.5 h-3.5" />
              Share Daily
            </button>

            <button
              type="button"
              onClick={() => onOpenNewOrderForDate(selectedDay)}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              Plan Order
            </button>
          </div>
        </div>

        {/* Row 2: Filters + Availability + Maint / Inspection + Holidays */}
        <div className="pt-2 border-t border-slate-100 flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1.5 w-full sm:w-auto">
            <label htmlFor="calendar-driver-filter" className="text-xs font-medium text-slate-500 shrink-0">
              Driver:
            </label>
            <select
              id="calendar-driver-filter"
              value={filterDriverId}
              onChange={(e) => setFilterDriverId(e.target.value)}
              className="flex-1 sm:flex-initial min-w-0 px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-lg text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-600"
            >
              <option value="all">All Drivers ({drivers.length})</option>
              {sortedDrivers.map((d) => {
                const uc = getDriverUnitCode(d, trucks, vehicleExpiryRecords);
                return (
                  <option key={d.id} value={d.id}>
                    {uc ? `${uc} · ` : ''}
                    {d.name}
                    {d.mainTruckId && truckMap.get(d.mainTruckId)
                      ? ` (${truckMap.get(d.mainTruckId)?.plateNumber})`
                      : ''}
                  </option>
                );
              })}
            </select>
          </div>

          <div className="flex items-center gap-1.5 w-full sm:w-auto">
            <label htmlFor="calendar-truck-filter" className="text-xs font-medium text-slate-500 shrink-0">
              Truck:
            </label>
            <select
              id="calendar-truck-filter"
              value={filterTruckId}
              onChange={(e) => setFilterTruckId(e.target.value)}
              className="flex-1 sm:flex-initial min-w-0 px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-lg text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-600"
            >
              <option value="all">All Trucks ({trucks.length})</option>
              {sortedTrucks.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.plateNumber} · {normalizeProductName(t.mainProduct)}
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-center gap-1.5">
            <label htmlFor="calendar-product-filter" className="text-xs font-medium text-slate-500 shrink-0">
              Product:
            </label>
            <select
              id="calendar-product-filter"
              value={filterProduct}
              onChange={(e) => setFilterProduct(e.target.value as 'all' | ProductType)}
              className="px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-lg text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-600"
            >
              <option value="all">All Products</option>
              {productFilterOptions.map((prod) => (
                <option key={prod} value={prod}>
                  {prod}
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-center gap-1.5">
            <label htmlFor="calendar-date-filter" className="text-xs font-medium text-slate-500 shrink-0">
              Go to Date:
            </label>
            <input
              id="calendar-date-filter"
              type="date"
              value={filterDate}
              onChange={(e) => {
                const next = e.target.value;
                setFilterDate(next);
                if (next) {
                  setAnchorDate(next);
                  setSelectedDay(next);
                }
              }}
              className="px-2.5 py-1.5 text-xs font-mono bg-white border border-slate-200 rounded-lg text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>

          {hasActiveFilter && (
            <button
              type="button"
              onClick={() => {
                setFilterDate('');
                setFilterDriverId('all');
                setFilterTruckId('all');
                setFilterProduct('all');
              }}
              className="px-2.5 py-1.5 text-xs font-medium text-blue-700 bg-blue-50 border border-blue-200 rounded-lg hover:bg-blue-100"
            >
              Clear Filters
            </button>
          )}

          <div className="sm:ml-auto flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => onOpenAvailabilityForDate(selectedDay)}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-slate-50 border border-slate-200 rounded-lg hover:bg-slate-100 whitespace-nowrap"
            >
              <CalendarCheck2 className="w-3.5 h-3.5 text-emerald-700" />
              Check Day Availability ({selectedDay})
            </button>

            {canManageMaintenanceOrInspection && (
              <button
                type="button"
                onClick={() => openNewScheduleEntry('inspection', selectedDay)}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-amber-950 bg-amber-100 border border-amber-300 rounded-lg hover:bg-amber-200 whitespace-nowrap"
              >
                <Wrench className="w-3.5 h-3.5" />
                + Maint / Inspection
              </button>
            )}

            <button
              type="button"
              onClick={() => {
                setNewHolidayDate(selectedDay);
                setHolidayModalOpen(true);
              }}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-fuchsia-950 bg-fuchsia-50 border border-fuchsia-200 rounded-lg hover:bg-fuchsia-100 whitespace-nowrap"
            >
              <CalendarPlus className="w-3.5 h-3.5" />
              Holidays{customHolidays.length > 0 ? ` (${customHolidays.length})` : ''}
            </button>
          </div>
        </div>
      </div>

      {mode === 'board' && (
        <div className={isFullscreen ? 'flex-1 min-h-0 flex flex-col gap-2' : 'space-y-2'}>
          {/* Active Swap / Move Controls (only displayed when an order is picked or an action error occurs) */}
          {(sourceOrder || actionError) && (
            <div className="bg-white border border-slate-200 rounded-xl p-3 space-y-2.5">
              {sourceOrder && (
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div className="flex flex-wrap items-center gap-2 text-[#132a52] font-medium">
                    <ArrowLeftRight className="w-4 h-4 text-[#132a52] shrink-0" />
                    <span>
                      Selected <strong>{sourceOrder.lteNumber}</strong> ({sourceOrder.customerName} ·{' '}
                      {sourceOrder.deliveryDate}) — click another order to swap, or click an empty
                      unit-day cell to move/reassign.
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {sourceOrder.status === 'assigned' && onClearAssignment && (
                      <button
                        type="button"
                        disabled={actionBusy}
                        onClick={() => void executeUnassignSource()}
                        className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-red-700 bg-red-50 border border-red-200 rounded-lg hover:bg-red-100 disabled:opacity-50"
                      >
                        <UserX className="w-3.5 h-3.5" />
                        Unassign {sourceOrder.lteNumber}
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={resetExchangeSelection}
                      className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-slate-700 bg-slate-100 rounded-lg hover:bg-slate-200"
                    >
                      <X className="w-3.5 h-3.5" />
                      Cancel Selection
                    </button>
                  </div>
                </div>
              )}

              {actionError && (
                <div className="flex items-start gap-2 p-2.5 bg-red-50 border border-red-200 rounded-lg text-xs text-red-800">
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{actionError}</span>
                </div>
              )}

              {/* Side-by-Side Swap Confirmation Card */}
              {sourceOrder && targetSwapOrder && swapPreviewCheck && (
                <div className="p-3 bg-[#e8eef7]/60 border border-[#132a52]/30 rounded-xl space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2 text-xs font-semibold text-[#132a52]">
                      <ArrowLeftRight className="w-4 h-4" />
                      <span>
                        Confirm Order Exchange: {sourceOrder.lteNumber} ↔ {targetSwapOrder.lteNumber}
                      </span>
                    </div>
                    <label className="inline-flex items-center gap-2 text-xs text-slate-800 cursor-pointer select-none">
                      <input
                        type="checkbox"
                        checked={swapDatesAlso}
                        onChange={(e) => setSwapDatesAlso(e.target.checked)}
                        className="rounded border-slate-300 accent-[#132a52]"
                      />
                      <span>Also swap Collection &amp; Delivery dates</span>
                    </label>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                    <div className="bg-white border border-slate-200 rounded-lg p-2.5 space-y-1">
                      <div className="font-semibold text-slate-900 flex items-center justify-between gap-2">
                        <span>
                          {sourceOrder.lteNumber} · {sourceOrder.customerName}
                        </span>
                        <span className="font-mono text-[11px] text-slate-600 tabular-nums">
                          C: {swapDatesAlso ? getOrderCollectionDate(targetSwapOrder) : getOrderCollectionDate(sourceOrder)} · D:{' '}
                          {swapDatesAlso ? targetSwapOrder.deliveryDate : sourceOrder.deliveryDate}
                        </span>
                      </div>
                      <div className="text-slate-600 truncate">
                        {formatOrderRouteTitle(sourceOrder)}
                      </div>
                      <div className="font-medium text-[#132a52]">
                        New Unit: {swapPreviewCheck.sideA.label}
                      </div>
                    </div>

                    <div className="bg-white border border-slate-200 rounded-lg p-2.5 space-y-1">
                      <div className="font-semibold text-slate-900 flex items-center justify-between gap-2">
                        <span>
                          {targetSwapOrder.lteNumber} · {targetSwapOrder.customerName}
                        </span>
                        <span className="font-mono text-[11px] text-slate-600 tabular-nums">
                          C: {swapDatesAlso ? getOrderCollectionDate(sourceOrder) : getOrderCollectionDate(targetSwapOrder)} · D:{' '}
                          {swapDatesAlso ? sourceOrder.deliveryDate : targetSwapOrder.deliveryDate}
                        </span>
                      </div>
                      <div className="text-slate-600 truncate">
                        {formatOrderRouteTitle(targetSwapOrder)}
                      </div>
                      <div className="font-medium text-[#132a52]">
                        New Unit: {swapPreviewCheck.sideB.label}
                      </div>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-3">
                    {swapPreviewCheck.allBlockers.length === 0 ? (
                      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-800">
                        <CheckCircle2 className="w-4 h-4 text-emerald-700" />
                        All compliance, SIC, tank, and schedule checks pass
                      </span>
                    ) : (
                      <div className="text-xs text-red-800 flex items-start gap-1.5">
                        <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-red-700" />
                        <span>
                          Alert: {swapPreviewCheck.allBlockers.slice(0, 2).join(' · ')}
                          {swapPreviewCheck.allBlockers.length > 2
                            ? ` (+${swapPreviewCheck.allBlockers.length - 2} more)`
                            : ''}
                        </span>
                      </div>
                    )}

                    <div className="flex items-center gap-2 ml-auto">
                      <button
                        type="button"
                        onClick={resetExchangeSelection}
                        className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50"
                      >
                        Cancel
                      </button>
                      {onSwapOrders && (
                        <button
                          type="button"
                          disabled={actionBusy || swapPreviewCheck.allHardBlockers.length > 0}
                          onClick={() => void executeConfirmSwap()}
                          title={
                            swapPreviewCheck.allHardBlockers.length > 0
                              ? swapPreviewCheck.allHardBlockers[0]
                              : undefined
                          }
                          className={`px-3.5 py-1.5 text-xs font-medium text-white rounded-lg disabled:opacity-50 disabled:cursor-not-allowed ${
                            swapPreviewCheck.allBlockers.length > 0
                              ? 'bg-amber-700 hover:bg-amber-800'
                              : 'bg-[#132a52] hover:bg-[#0e1f3d]'
                          }`}
                        >
                          {actionBusy
                            ? 'Swapping...'
                            : swapPreviewCheck.allHardBlockers.length > 0
                            ? 'Blocked (Monsanto Rule)'
                            : swapPreviewCheck.allBlockers.length > 0
                            ? 'Confirm Swap (Override)'
                            : 'Confirm Swap'}
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              )}

              {/* Move / Reassign Confirmation Card with Truck & Trailer Substitution */}
              {sourceOrder && moveTarget && moveTargetRow && movePreviewCheck && (
                <div className="p-3 bg-[#e8eef7]/60 border border-[#132a52]/30 rounded-xl space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div className="flex items-center gap-2 font-semibold text-[#132a52]">
                      <MoveRight className="w-4 h-4" />
                      <span>
                        Move {sourceOrder.lteNumber} ({sourceOrder.customerName}) →{' '}
                        {selectedMoveTruck?.plateNumber ?? moveTargetRow.plateNumber} ·{' '}
                        {moveTargetRow.driverShortName} on {moveTarget.dateIso}
                      </span>
                    </div>
                    <span className="font-mono text-slate-600">
                      Collect:{' '}
                      {shiftCollectionDateForTargetDelivery(sourceOrder, moveTarget.dateIso).collectionDate}{' '}
                      · Deliver: {moveTarget.dateIso}
                    </span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
                    <div>
                      <label
                        htmlFor="move-override-truck"
                        className="block text-[11px] font-medium text-slate-700 mb-1"
                      >
                        Truck (switch if unavailable)
                      </label>
                      <select
                        id="move-override-truck"
                        value={moveTruckId}
                        onChange={(e) => {
                          const nextId = e.target.value;
                          setMoveTruckId(nextId);
                          const nextTrk = truckMap.get(nextId);
                          const isMonsantoMove = isMonsantoDeliveryOrder(sourceOrder, sites);
                          if (
                            nextTrk &&
                            !isCargoProduct(sourceOrder.cargoType) &&
                            truckCanPullTrailer(normalizeTruckClass(nextTrk.truckClass))
                          ) {
                            if (isMonsantoMove && reservedMonsantoTrailer) {
                              setMoveTrailerId(reservedMonsantoTrailer.id);
                            } else {
                              const coupled = trailers.find((r) => r.mainTruckId === nextTrk.id);
                              if (coupled) setMoveTrailerId(coupled.id);
                            }
                          } else if (
                            nextTrk &&
                            !truckCanPullTrailer(normalizeTruckClass(nextTrk.truckClass))
                          ) {
                            setMoveTrailerId('');
                          }
                        }}
                        className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#132a52]"
                      >
                        {sortedTrucks.map((t) => {
                          const uc = getResolvedTruckUnitCode(t, vehicleExpiryRecords);
                          const maint = findTruckMaintenanceOnDate(
                            t.id,
                            shiftCollectionDateForTargetDelivery(sourceOrder, moveTarget.dateIso).collectionDate,
                            maintenancePlans,
                            moveTarget.dateIso
                          );
                          const isMaint = t.status === 'maintenance' || Boolean(maint);
                          return (
                            <option key={t.id} value={t.id}>
                              {uc ? `${uc} · ` : ''}{t.plateNumber} ({normalizeProductName(t.mainProduct)})
                              {isMaint ? ' — [MAINT]' : ''}
                            </option>
                          );
                        })}
                      </select>
                    </div>

                    {!isCargoProduct(sourceOrder.cargoType) && (
                      <div>
                        <label
                          htmlFor="move-override-trailer"
                          className="block text-[11px] font-medium text-slate-700 mb-1"
                        >
                          Trailer &amp; Auto-Paired Tank
                        </label>
                        <select
                          id="move-override-trailer"
                          value={moveTrailerId}
                          onChange={(e) => setMoveTrailerId(e.target.value)}
                          className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#132a52]"
                        >
                          <option value="">No Trailer</option>
                          {sortedTrailers.map((r) => {
                            const fixedTank = tanks.find((k) => k.currentTrailerId === r.id);
                            const maint = findTrailerMaintenanceOnDate(
                              r.id,
                              shiftCollectionDateForTargetDelivery(sourceOrder, moveTarget.dateIso).collectionDate,
                              maintenancePlans,
                              moveTarget.dateIso
                            );
                            const isMaint = r.status === 'maintenance' || Boolean(maint);
                            const isReservedMonsanto = Boolean(
                              reservedMonsantoTrailer && r.id === reservedMonsantoTrailer.id
                            );
                            const isMonsantoMove = isMonsantoDeliveryOrder(sourceOrder, sites);
                            const optionBlocked =
                              (isReservedMonsanto && !isMonsantoMove && moveTrailerId !== r.id) ||
                              (isMonsantoMove &&
                                Boolean(reservedMonsantoTrailer) &&
                                !isReservedMonsanto &&
                                moveTrailerId !== r.id);
                            return (
                              <option key={r.id} value={r.id} disabled={optionBlocked}>
                                {r.trailerCode}
                                {fixedTank
                                  ? ` · ${fixedTank.tankCode} (${normalizeProductName(fixedTank.product)})`
                                  : ''}
                                {isReservedMonsanto ? ' — [MONSANTO ONLY]' : ''}
                                {isMaint ? ' — [MAINT]' : ''}
                              </option>
                            );
                          })}
                        </select>
                      </div>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-3">
                    {movePreviewCheck.blockers.length === 0 ? (
                      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-800">
                        <CheckCircle2 className="w-4 h-4 text-emerald-700" />
                        Target unit passes compliance &amp; product checks
                      </span>
                    ) : (
                      <div className="text-xs text-red-800 flex items-start gap-1.5">
                        <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-red-700" />
                        <span>{movePreviewCheck.blockers.slice(0, 2).join(' · ')}</span>
                      </div>
                    )}

                    <div className="flex items-center gap-2 ml-auto">
                      <button
                        type="button"
                        onClick={resetExchangeSelection}
                        className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50"
                      >
                        Cancel
                      </button>
                      {onMoveOrder && (
                        <button
                          type="button"
                          disabled={actionBusy || movePreviewCheck.hardBlockers.length > 0}
                          onClick={() => void executeConfirmMove()}
                          title={
                            movePreviewCheck.hardBlockers.length > 0
                              ? movePreviewCheck.hardBlockers[0]
                              : undefined
                          }
                          className={`px-3.5 py-1.5 text-xs font-medium text-white rounded-lg disabled:opacity-50 disabled:cursor-not-allowed ${
                            movePreviewCheck.blockers.length > 0
                              ? 'bg-amber-700 hover:bg-amber-800'
                              : 'bg-[#132a52] hover:bg-[#0e1f3d]'
                          }`}
                        >
                          {actionBusy
                            ? 'Moving...'
                            : movePreviewCheck.hardBlockers.length > 0
                            ? 'Blocked (Monsanto Rule)'
                            : movePreviewCheck.blockers.length > 0
                            ? 'Confirm Move (Override)'
                            : 'Confirm Move'}
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Master Fleet Roster Matrix */}
          <div
            className={`bg-white border border-slate-200 rounded-xl overflow-hidden ${
              isFullscreen ? 'flex-1 min-h-0 flex flex-col' : ''
            }`}
          >
            {/* Sticky top horizontal scrollbar + quick left/right buttons so users never have to scroll to the bottom */}
            <div className="sticky top-0 z-30 flex items-center gap-1.5 px-2 py-1 bg-slate-50 border-b border-slate-200 shrink-0">
              <button
                type="button"
                onClick={() => {
                  if (boardTableScrollRef.current) {
                    boardTableScrollRef.current.scrollBy({
                      left: -BOARD_DATE_COL_WIDTH * 2,
                      behavior: 'smooth',
                    });
                  }
                }}
                aria-label="Scroll calendar left"
                title="Scroll left"
                className="p-0.5 rounded bg-white border border-slate-300 text-slate-700 hover:bg-slate-100 shrink-0"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
              </button>
              <div
                ref={boardTopScrollRef}
                onScroll={(e) => {
                  if (isSyncingBoardScrollRef.current) return;
                  if (boardTableScrollRef.current) {
                    isSyncingBoardScrollRef.current = true;
                    boardTableScrollRef.current.scrollLeft = e.currentTarget.scrollLeft;
                    window.requestAnimationFrame(() => {
                      isSyncingBoardScrollRef.current = false;
                    });
                  }
                }}
                className="flex-1 overflow-x-auto h-3.5 flex items-center"
                aria-label="Calendar horizontal scrollbar"
              >
                <div
                  style={{
                    width:
                      boardScrollContentWidth > 0
                        ? `${boardScrollContentWidth}px`
                        : `${(36 + (boardSpan === 7 ? 88 : 100) + boardDates.length * BOARD_DATE_COL_WIDTH) * (boardZoom / 100)}px`,
                    height: '1px',
                  }}
                />
              </div>
              <button
                type="button"
                onClick={() => {
                  if (boardTableScrollRef.current) {
                    boardTableScrollRef.current.scrollBy({
                      left: BOARD_DATE_COL_WIDTH * 2,
                      behavior: 'smooth',
                    });
                  }
                }}
                aria-label="Scroll calendar right"
                title="Scroll right"
                className="p-0.5 rounded bg-white border border-slate-300 text-slate-700 hover:bg-slate-100 shrink-0"
              >
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>
            <div
              ref={boardTableScrollRef}
              onScroll={(e) => {
                if (isSyncingBoardScrollRef.current) return;
                if (boardTopScrollRef.current) {
                  isSyncingBoardScrollRef.current = true;
                  boardTopScrollRef.current.scrollLeft = e.currentTarget.scrollLeft;
                  window.requestAnimationFrame(() => {
                    isSyncingBoardScrollRef.current = false;
                  });
                }
              }}
              className={`overflow-auto ${
                isFullscreen
                  ? 'flex-1 min-h-0'
                  : 'h-[max(810px,calc(100dvh-195px))]'
              }`}
            >
              <table
                data-testid="schedule-board-table"
                style={{
                  zoom: `${boardZoom}%`,
                  minWidth: `${36 + (boardSpan === 7 ? 88 : 100) + boardDates.length * BOARD_DATE_COL_WIDTH}px`,
                }}
                className="table-fixed w-full border-collapse text-left text-xs"
              >
                <colgroup>
                  <col className="hidden sm:table-column w-[36px]" />
                  <col
                    className={
                      boardSpan === 7 ? 'w-[76px] sm:w-[88px]' : 'w-[82px] sm:w-[100px]'
                    }
                  />
                  {boardDates.map((dateIso) => (
                    <col key={`col_${dateIso}`} />
                  ))}
                </colgroup>
                <thead className="sticky top-0 z-30 bg-slate-100 border-b border-slate-300">
                  <tr>
                    <th
                      scope="col"
                      className="hidden sm:table-cell sticky left-0 z-40 bg-slate-100 border-r border-slate-300 px-0.5 py-1 w-9 min-w-[36px] max-w-[36px] text-center text-[9.5px] font-bold uppercase tracking-wider text-slate-600"
                      title="Main Product Group"
                    >
                      Prod
                    </th>
                    <th
                      className={`sticky left-0 sm:left-[36px] z-40 bg-slate-100 border-r border-slate-300 px-1 py-1 text-center font-semibold text-slate-900 ${
                        boardSpan === 7
                          ? 'w-[76px] min-w-[76px] max-w-[76px] sm:w-[88px] sm:min-w-[88px] sm:max-w-[88px]'
                          : 'w-[82px] min-w-[82px] max-w-[82px] sm:w-[100px] sm:min-w-[100px] sm:max-w-[100px]'
                      }`}
                    >
                      <div className="leading-none text-[10.5px]">Unit / Driver</div>
                      <div className="text-[9px] leading-tight font-normal text-slate-500 truncate mt-0.5">
                        {visibleFleetRows.filter((r) => !r.isCrossProductRow).length} units
                      </div>
                    </th>
                    {boardDates.map((dateIso) => {
                      const { dateLabel, weekdayLabel } = formatMatrixDateParts(dateIso);
                      const dayOrders = ordersByDate.get(dateIso) ?? [];
                      const dayTons = roundTons(dayOrders.reduce((s, o) => s + o.volumeTons, 0));
                      const holidayInfo = getPublicHolidayInfo(dateIso, customHolidays);
                      const isToday = dateIso === todayIso;
                      const isSelected = dateIso === selectedDay;
                      const isSunday = weekdayLabel === 'Sun' || isSundayIso(dateIso);

                      return (
                        <th
                          key={dateIso}
                          onClick={() => setSelectedDay(dateIso)}
                          className={`border-r border-slate-300 px-1 py-1 text-center cursor-pointer transition-colors ${
                            holidayInfo
                              ? 'bg-fuchsia-100/90 text-fuchsia-950'
                              : isSelected
                              ? 'bg-blue-100/80 text-slate-950'
                              : isToday
                              ? 'bg-sky-50 text-blue-950'
                              : isSunday
                              ? 'bg-slate-200/80 text-slate-800'
                              : 'bg-slate-100 text-slate-900'
                          }`}
                        >
                          <div className="flex items-center justify-center gap-1 leading-tight whitespace-nowrap">
                            <span className="font-mono font-semibold text-[10.5px] tabular-nums">
                              {dateLabel}
                            </span>
                            <span className="text-[10.5px] font-medium">
                              {weekdayLabel}
                              {isSunday && !holidayInfo ? ' · REST' : ''}
                            </span>
                          </div>
                          {holidayInfo ? (
                            <div
                              className="text-[9px] font-semibold text-fuchsia-900 leading-tight truncate"
                              title={holidayInfo.label}
                            >
                              {holidayInfo.shortLabel}
                              {dayOrders.length > 0 ? ` · ${dayOrders.length} · ${dayTons}T` : ''}
                            </div>
                          ) : (
                            <div className="text-[9.5px] leading-tight font-mono text-slate-500 tabular-nums">
                              {dayOrders.length > 0 ? `${dayOrders.length} · ${dayTons}T` : '—'}
                            </div>
                          )}
                        </th>
                      );
                    })}
                  </tr>
                </thead>

                <tbody className="divide-y divide-slate-300">
                  {/* Unassigned Orders Row (shown whenever unassigned orders exist in range) */}
                  {unassignedBoardTotal > 0 && (
                    <tr className="bg-amber-50/40">
                      <th className="hidden sm:table-cell sticky left-0 z-20 bg-amber-100/90 border-r border-slate-300 px-0.5 py-2 w-9 min-w-[36px] max-w-[36px] text-center text-[10px] font-bold text-amber-900">
                        •
                      </th>
                      <th
                        className={`sticky left-0 sm:left-[36px] z-20 bg-amber-50 border-r border-slate-300 px-1 py-2 align-top font-semibold text-amber-950 ${
                          boardSpan === 7
                            ? 'w-[76px] min-w-[76px] max-w-[76px] sm:w-[88px] sm:min-w-[88px] sm:max-w-[88px]'
                            : 'w-[82px] min-w-[82px] max-w-[82px] sm:w-[100px] sm:min-w-[100px] sm:max-w-[100px]'
                        }`}
                      >
                        <div className="text-[11px]">Unassigned</div>
                        <div className="text-[10px] font-normal text-amber-800">
                          {unassignedBoardTotal} open
                        </div>
                      </th>
                      {boardDates.map((dateIso) => {
                        const pendingList = boardCellIndex.unassignedMap.get(dateIso) ?? [];
                        const holiday = getPublicHolidayLabel(dateIso, customHolidays);
                        return (
                          <td
                            key={`unassigned_${dateIso}`}
                            className={`border-r border-slate-300 p-1.5 align-top ${
                              holiday ? 'bg-fuchsia-50/60' : ''
                            }`}
                          >
                            {pendingList.length === 0 ? (
                              <div className="h-8 flex items-center justify-center text-[10px] text-slate-300">
                                —
                              </div>
                            ) : (
                              <div className="space-y-1.5">
                                {pendingList.map((order) => {
                                  const isSource = sourceOrderId === order.id;
                                  const modifiable = canModifyOrder(order);
                                  const tone = getOrderMatrixTone(order);
                                  const toneCls = getToneClasses(tone);
                                  return (
                                    <div
                                      key={order.id}
                                      draggable={modifiable}
                                      onDragStart={() => setDraggingOrderId(order.id)}
                                      onDragEnd={() => {
                                        setDraggingOrderId(null);
                                        setDragOverKey(null);
                                      }}
                                      className={`rounded border border-dashed p-1.5 text-[11px] space-y-1 ${toneCls.card} ${
                                        isSource ? 'ring-2 ring-[#132a52]' : ''
                                      }`}
                                    >
                                      <div className={`font-semibold leading-tight break-words ${toneCls.headerText}`}>
                                        {formatOrderRouteTitle(order)}
                                      </div>
                                      <div className="flex items-center justify-between gap-1 text-[10px]">
                                        <span className={`font-mono ${toneCls.footerText}`}>
                                          {order.lteNumber}
                                        </span>
                                        <div className="flex items-center gap-1">
                                          <button
                                            type="button"
                                            onClick={() => onOpenMatchModal(order)}
                                            aria-label={`Assign ${order.lteNumber}`}
                                            title="Assign truck / driver"
                                            className="p-1 rounded bg-[#132a52] text-white hover:bg-[#0e1f3d]"
                                          >
                                            <TruckIcon className="w-3 h-3" />
                                          </button>
                                          {modifiable && (
                                            <button
                                              type="button"
                                              onClick={() => handleSelectOrderForSwap(order)}
                                              aria-label={`Select ${order.lteNumber} for move or swap`}
                                              className={`px-1.5 py-0.5 rounded font-medium border ${
                                                isSource
                                                  ? 'bg-[#132a52] text-white border-[#132a52]'
                                                  : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-100'
                                              }`}
                                            >
                                              {isSource ? 'Picked' : 'Move'}
                                            </button>
                                          )}
                                          {modifiable && onCancelOrderWithReason && (
                                            <button
                                              type="button"
                                              onClick={() => setCancelOrderTarget(order)}
                                              aria-label={`Cancel ${order.lteNumber}`}
                                              title="Cancel planned order (keeps record for analysis)"
                                              className="p-0.5 rounded bg-white text-amber-700 border border-amber-300 hover:bg-amber-50"
                                            >
                                              <Ban className="w-3 h-3" />
                                            </button>
                                          )}
                                          {onDeleteOrder && (
                                            <button
                                              type="button"
                                              onClick={() => requestDeleteOrder(order)}
                                              aria-label={`Delete ${order.lteNumber}`}
                                              title="Delete order permanently"
                                              className="p-0.5 rounded bg-white text-red-700 border border-red-200 hover:bg-red-50"
                                            >
                                              <Trash2 className="w-3 h-3" />
                                            </button>
                                          )}
                                        </div>
                                      </div>
                                    </div>
                                  );
                                })}
                              </div>
                            )}
                          </td>
                        );
                      })}
                    </tr>
                  )}

                  {groupedVisibleFleetRows.length === 0 ? (
                    <tr>
                      <td
                        colSpan={boardDates.length + 2}
                        className="p-10 text-center text-sm text-slate-500"
                      >
                        No fleet units match the current filter. Reset filters above to view all units.
                      </td>
                    </tr>
                  ) : (
                    groupedVisibleFleetRows.flatMap((group) => {
                      const bandClass = getProductBandColorClass(group.product, products);
                      return group.rows.map((row, rowIdx) => {
                        const joinedShort = formatShortJoinedDate(row.dateJoined);
                        const unitHeadline = row.unitCode || (row.isReliefDriver ? 'SPARE' : 'CARGO');
                        return (
                          <tr
                            key={row.rowId}
                            className={`hover:bg-slate-50/40 ${
                              rowIdx === 0 ? 'border-t-2 border-slate-400' : ''
                            }`}
                          >
                            {rowIdx === 0 && (
                              <th
                                rowSpan={group.rows.length}
                                scope="rowgroup"
                                className={`hidden sm:table-cell sticky left-0 z-20 border-r border-slate-300 px-0.5 py-2 align-middle text-center select-none w-9 min-w-[36px] max-w-[36px] ${bandClass}`}
                              >
                                <div className="mx-auto flex items-center justify-center">
                                  <span className="inline-block [writing-mode:vertical-rl] rotate-180 text-xs sm:text-sm font-extrabold tracking-widest uppercase whitespace-nowrap">
                                    {group.product}
                                  </span>
                                </div>
                              </th>
                            )}
                            <th
                              className={`sticky left-0 sm:left-[36px] z-20 bg-white border-r border-slate-300 px-1 py-1.5 align-top font-normal ${
                                boardSpan === 7
                                  ? 'w-[76px] min-w-[76px] max-w-[76px] sm:w-[88px] sm:min-w-[88px] sm:max-w-[88px]'
                                  : 'w-[82px] min-w-[82px] max-w-[82px] sm:w-[100px] sm:min-w-[100px] sm:max-w-[100px]'
                              }`}
                            >
                              {!row.isCrossProductRow && (
                                <div className="space-y-0.5 text-center leading-tight">
                                  <div className="sm:hidden flex justify-center pb-0.5">
                                    <span
                                      className={`inline-block text-[9px] font-bold px-1 py-0.5 rounded ${bandClass}`}
                                    >
                                      {row.productGroup}
                                    </span>
                                  </div>
                                  <div className="text-[10px] font-bold text-slate-900 uppercase">
                                    {row.productGroup}
                                    {row.capacityLabel ? ` ${row.capacityLabel}` : ''}
                                  </div>
                                  <div className="font-mono text-[11px] font-extrabold text-red-700 tracking-tight">
                                    {unitHeadline}
                                  </div>
                                  <div className="font-mono font-bold text-slate-900 text-[10px] truncate">
                                    {row.plateNumber}
                                  </div>
                                  {!row.isStandaloneCargo && row.trailerCode !== '—' && (
                                    <div className="font-mono text-[9.5px] text-slate-600 truncate">
                                      {row.trailerCode}
                                    </div>
                                  )}
                                  {!row.isStandaloneCargo && row.tankCode !== '—' && (
                                    <div className="font-mono text-[9.5px] text-slate-600 truncate">
                                      {row.tankCode}
                                    </div>
                                  )}
                                  <div className="font-bold text-slate-950 text-[10.5px] uppercase truncate">
                                    {row.driverShortName}
                                  </div>
                                  {joinedShort && (
                                    <div className="font-mono text-[9.5px] text-slate-500 tabular-nums">
                                      {joinedShort}
                                    </div>
                                  )}
                                  {row.phone && (
                                    <div className="font-mono text-[9.5px] text-slate-600 tabular-nums truncate">
                                      {row.phone}
                                    </div>
                                  )}
                                </div>
                              )}
                            </th>

                        {boardDates.map((dateIso) => {
                          const cellKey = `${row.rowId}__${dateIso}`;
                          const cellOrders = boardCellIndex.deliveryMap.get(cellKey) ?? [];
                          const preloadOrders = boardCellIndex.preloadMap.get(cellKey) ?? [];
                          const otherProductPlaceholders = !row.isCrossProductRow
                            ? boardCellIndex.otherProductPlaceholderMap.get(cellKey) ?? []
                            : [];
                          const blockers = row.isCrossProductRow
                            ? {
                                leaveLabel: null,
                                maintenanceLabel: null,
                                inspectionLabel: null,
                                trainingLabel: null,
                                maintenancePlans: [],
                                inspections: [],
                              }
                            : getRowBlockersOnDate({
                                row,
                                dateIso,
                                driverLeaves,
                                maintenancePlans,
                                trainingBookings,
                                truckMovements,
                                workshops,
                              });
                          const holidayInfo = getPublicHolidayInfo(dateIso, customHolidays);
                          const isSunday = isSundayIso(dateIso);
                          const hasWorkOnCell =
                            cellOrders.length > 0 ||
                            preloadOrders.length > 0 ||
                            otherProductPlaceholders.length > 0 ||
                            Boolean(blockers.leaveLabel) ||
                            blockers.maintenancePlans.length > 0 ||
                            blockers.inspections.length > 0 ||
                            Boolean(blockers.trainingLabel);
                          const showSundayRest = !row.isCrossProductRow && isSunday && !hasWorkOnCell;
                          const isDragTarget = dragOverKey === cellKey;
                          const isMoveTarget =
                            moveTarget?.rowId === row.rowId && moveTarget?.dateIso === dateIso;

                          const cellBgClass = blockers.maintenancePlans.length > 0
                            ? 'bg-yellow-200/70'
                            : blockers.leaveLabel
                            ? 'bg-slate-200/80'
                            : blockers.inspections.length > 0
                            ? 'bg-amber-50/75'
                            : blockers.trainingLabel
                            ? 'bg-indigo-50/80'
                            : holidayInfo
                            ? 'bg-fuchsia-100/60'
                            : showSundayRest
                            ? 'bg-slate-200/65'
                            : dateIso === selectedDay
                            ? 'bg-blue-50/25'
                            : 'bg-white';

                          const canMoveHere =
                            Boolean(sourceOrder) &&
                            Boolean(row.driver) &&
                            Boolean(row.truck);

                          return (
                            <td
                              key={cellKey}
                              onDragOver={(e) => {
                                if (!draggingOrderId || !row.driver || !row.truck) return;
                                e.preventDefault();
                                if (dragOverKey !== cellKey) setDragOverKey(cellKey);
                              }}
                              onDragLeave={() => {
                                if (dragOverKey === cellKey) setDragOverKey(null);
                              }}
                              onDrop={(e) => {
                                e.preventDefault();
                                setDragOverKey(null);
                                const dragged = draggingOrderId
                                  ? orderMap.get(draggingOrderId)
                                  : null;
                                setDraggingOrderId(null);
                                if (!dragged || !canModifyOrder(dragged)) return;
                                if (cellOrders.length === 1 && canModifyOrder(cellOrders[0]) && cellOrders[0].id !== dragged.id) {
                                  setSourceOrderId(dragged.id);
                                  setTargetSwapOrderId(cellOrders[0].id);
                                  setMoveTarget(null);
                                  setMoveTruckId('');
                                  setMoveTrailerId('');
                                } else if (row.driver && row.truck) {
                                  setSourceOrderId(dragged.id);
                                  initMoveTarget(row, dateIso, dragged);
                                }
                              }}
                              className={`border-r border-slate-300 p-1.5 align-top transition-colors ${cellBgClass} ${
                                isDragTarget || isMoveTarget
                                  ? 'ring-2 ring-inset ring-[#132a52]'
                                  : ''
                              }`}
                            >
                              <div className="space-y-1.5 min-h-[76px] flex flex-col justify-between">
                                <div className="space-y-1.5">
                                  {blockers.maintenancePlans.map((plan) => (
                                    <button
                                      key={plan.id}
                                      type="button"
                                      onClick={() =>
                                        canManageMaintenanceOrInspection &&
                                        openEditMaintenancePlanModal(plan)
                                      }
                                      title="Edit or cancel scheduled maintenance"
                                      className="w-full text-left px-1.5 py-1 rounded bg-yellow-300/95 border border-yellow-500 hover:border-yellow-700 text-[11px] font-semibold text-slate-950 leading-tight break-words"
                                    >
                                      {formatMaintenanceCalendarLabel(plan)}
                                    </button>
                                  ))}
                                  {blockers.inspections.map((mov) => {
                                    const label = formatTruckMovementCalendarLabel(mov, workshops);
                                    const showOutcome = Boolean(mov.outcome && mov.outcome !== 'planned');
                                    return (
                                      <div
                                        key={mov.id}
                                        onClick={() =>
                                          canManageMaintenanceOrInspection &&
                                          openEditInspectionModal(mov)
                                        }
                                        role={canManageMaintenanceOrInspection ? 'button' : undefined}
                                        tabIndex={canManageMaintenanceOrInspection ? 0 : undefined}
                                        onKeyDown={(e) => {
                                          if (
                                            canManageMaintenanceOrInspection &&
                                            (e.key === 'Enter' || e.key === ' ')
                                          ) {
                                            e.preventDefault();
                                            openEditInspectionModal(mov);
                                          }
                                        }}
                                        title="Edit inspection / workshop movement or update Pass/Fail"
                                        className={`w-full text-left px-1.5 py-1 rounded border text-[11px] font-semibold leading-tight space-y-0.5 ${
                                          canManageMaintenanceOrInspection ? 'cursor-pointer' : ''
                                        } ${getInspectionToneClasses(mov.outcome)}`}
                                      >
                                        <div className="flex items-start justify-between gap-1">
                                          <span className="break-words min-w-0">
                                            {label}
                                          </span>
                                          <div className="flex items-center gap-0.5 shrink-0">
                                            {showOutcome && (
                                              <span className="text-[10px] font-bold uppercase">
                                                {TRUCK_MOVEMENT_OUTCOME_LABELS[mov.outcome] ?? mov.outcome}
                                              </span>
                                            )}
                                            {onDeleteTruckMovement && (
                                              <button
                                                type="button"
                                                onClick={(e) => {
                                                  e.stopPropagation();
                                                  void (async () => {
                                                    const ok = await confirmDelete({
                                                      title: 'Delete Planned Inspection / Workshop?',
                                                      entryType: 'inspection / workshop',
                                                      itemName: `${label} (${mov.date})`,
                                                      description:
                                                        'This removes the inspection or workshop entry from the calendar and fleet movement log.',
                                                      confirmLabel: 'Delete Entry',
                                                    });
                                                    if (ok) {
                                                      await onDeleteTruckMovement(mov.id);
                                                    }
                                                  })();
                                                }}
                                                title="Delete inspection / workshop"
                                                aria-label={`Delete ${label} on ${mov.date}`}
                                                className="p-0.5 rounded hover:bg-red-100 text-red-700"
                                              >
                                                <Trash2 className="w-3 h-3" />
                                              </button>
                                            )}
                                          </div>
                                        </div>
                                        {isInspectionMovement(mov) && mov.time && (
                                          <div className="text-[10px] font-normal opacity-85 truncate">
                                            {mov.time}
                                          </div>
                                        )}
                                      </div>
                                    );
                                  })}
                                  {blockers.leaveLabel && (
                                    <div className="px-1.5 py-1 rounded bg-slate-300 border border-slate-400 text-[11px] font-semibold text-slate-900 leading-tight">
                                      {blockers.leaveLabel}
                                    </div>
                                  )}
                                  {blockers.trainingLabel && (
                                    <div className="px-1.5 py-1 rounded bg-indigo-100 border border-indigo-300 text-[11px] font-semibold text-indigo-950 leading-tight">
                                      {blockers.trainingLabel}
                                    </div>
                                  )}

                                  {preloadOrders.map((pOrder) => {
                                    const preloadCls = getToneClasses('preload');
                                    const pTone = pOrder.status === 'cancelled' ? 'cancelled' : 'preload';
                                    const effectiveCls = pTone === 'cancelled' ? getToneClasses('cancelled') : preloadCls;
                                    const pTruck = pOrder.assignedTruckId
                                      ? truckMap.get(pOrder.assignedTruckId)
                                      : undefined;
                                    const pDriver = pOrder.assignedDriverId
                                      ? driverMap.get(pOrder.assignedDriverId)
                                      : undefined;
                                    const extraAssetLabel =
                                      row.isCrossProductRow && (pTruck || pDriver)
                                        ? ` · ${[
                                            pTruck?.plateNumber,
                                            pDriver ? formatDriverShortName(pDriver.name) : null,
                                          ]
                                            .filter(Boolean)
                                            .join(' / ')}`
                                        : '';
                                    return (
                                      <div
                                        key={`preload_${pOrder.id}`}
                                        className={`px-1.5 py-1 rounded border text-[10px] font-semibold leading-tight ${effectiveCls.card} ${effectiveCls.headerText}`}
                                      >
                                        preload · {pOrder.lteNumber} ({pOrder.siteName})
                                        {extraAssetLabel}
                                      </div>
                                    );
                                  })}

                                  {cellOrders.map((order) => {
                                    const tone = getOrderMatrixTone(order);
                                    const toneCls = getToneClasses(tone);
                                    const isSource = sourceOrderId === order.id;
                                    const isSwapTarget = targetSwapOrderId === order.id;
                                    const modifiable = canModifyOrder(order);

                                    const ordDriver = order.assignedDriverId
                                      ? driverMap.get(order.assignedDriverId)
                                      : undefined;
                                    const ordSecondDriver =
                                      order.secondaryDriverId &&
                                      order.secondaryDriverId !== order.assignedDriverId
                                        ? driverMap.get(order.secondaryDriverId)
                                        : undefined;
                                    const ordTruck = order.assignedTruckId
                                      ? truckMap.get(order.assignedTruckId)
                                      : undefined;
                                    const ordTrailer = order.assignedTrailerId
                                      ? trailerMap.get(order.assignedTrailerId)
                                      : undefined;
                                    const ordTank = order.assignedTankId
                                      ? tankMap.get(order.assignedTankId)
                                      : undefined;
                                    const ordProduct = normalizeProductName(order.cargoType);

                                    const isDifferentDriver = Boolean(
                                      ordDriver &&
                                        (row.isCrossProductRow ||
                                          !row.driver ||
                                          ordDriver.id !== row.driver.id)
                                    );
                                    const isDifferentTruck = Boolean(
                                      ordTruck &&
                                        (row.isCrossProductRow ||
                                          !row.truck ||
                                          ordTruck.id !== row.truck.id)
                                    );
                                    const isDifferentTrailer = Boolean(
                                      ordTrailer &&
                                        (row.isCrossProductRow ||
                                          (row.trailer && ordTrailer.id !== row.trailer.id))
                                    );
                                    const isDifferentTank = Boolean(
                                      ordTank &&
                                        (row.isCrossProductRow ||
                                          (row.tank && ordTank.id !== row.tank.id))
                                    );

                                    return (
                                      <div
                                        key={order.id}
                                        draggable={modifiable}
                                        onDragStart={() => setDraggingOrderId(order.id)}
                                        onDragEnd={() => {
                                          setDraggingOrderId(null);
                                          setDragOverKey(null);
                                        }}
                                        onDragOver={(e) => {
                                          if (!draggingOrderId || draggingOrderId === order.id || !modifiable) return;
                                          e.preventDefault();
                                        }}
                                        onDrop={(e) => {
                                          if (!draggingOrderId || draggingOrderId === order.id || !modifiable) return;
                                          e.preventDefault();
                                          e.stopPropagation();
                                          const dragged = orderMap.get(draggingOrderId);
                                          setDraggingOrderId(null);
                                          setDragOverKey(null);
                                          if (!dragged || !canModifyOrder(dragged)) return;
                                          setSourceOrderId(dragged.id);
                                          setTargetSwapOrderId(order.id);
                                          setMoveTarget(null);
                                          setMoveTruckId('');
                                          setMoveTrailerId('');
                                        }}
                                        className={`rounded border p-1.5 space-y-1 transition-all ${toneCls.card} ${
                                          isSource
                                            ? 'ring-2 ring-[#132a52]'
                                            : isSwapTarget
                                            ? 'ring-2 ring-emerald-600'
                                            : ''
                                        }`}
                                      >
                                        <div
                                          className={`font-semibold text-[11px] leading-tight break-words ${toneCls.headerText}`}
                                        >
                                          {formatOrderRouteTitle(order)}
                                        </div>

                                        {(isDifferentTruck ||
                                          isDifferentTrailer ||
                                          isDifferentTank ||
                                          isDifferentDriver ||
                                          Boolean(ordSecondDriver)) && (
                                          <div
                                            className={`text-[9.5px] font-mono leading-tight space-y-0.5 text-center border-t border-black/10 pt-1 ${toneCls.subText}`}
                                          >
                                            {isDifferentTruck && ordTruck && (
                                              <div className="font-bold text-amber-900 bg-amber-100/90 rounded px-1">
                                                {ordTruck.plateNumber}
                                              </div>
                                            )}
                                            {isDifferentTrailer && ordTrailer && (
                                              <div className="font-bold text-amber-900 bg-amber-100/90 rounded px-1">
                                                {ordTrailer.trailerCode}
                                              </div>
                                            )}
                                            {isDifferentTank && ordTank && (
                                              <div className="font-bold text-amber-900 bg-amber-100/90 rounded px-1">
                                                {ordTank.tankCode} ({normalizeProductName(ordTank.product)})
                                              </div>
                                            )}
                                            {isDifferentDriver && ordDriver && (
                                              <div className="font-sans font-bold uppercase text-red-700 bg-red-50/90 rounded px-1">
                                                {formatDriverShortName(ordDriver.name)}
                                              </div>
                                            )}
                                            {ordSecondDriver && (
                                              <div className="font-sans font-semibold uppercase text-indigo-900 bg-indigo-50/90 rounded px-1">
                                                + {formatDriverShortName(ordSecondDriver.name)}
                                              </div>
                                            )}
                                          </div>
                                        )}

                                        <div className="pt-1 border-t border-black/10 flex flex-wrap items-center justify-between gap-1 text-[10px]">
                                          <div className="min-w-0 flex flex-col">
                                            <span className={`font-mono font-semibold ${toneCls.footerText}`}>
                                              {order.stops && order.stops.length > 1
                                                ? order.stops
                                                    .map((_, sIdx) =>
                                                      getStopLteLabel(
                                                        order.lteNumber,
                                                        sIdx,
                                                        order.stops.length
                                                      )
                                                    )
                                                    .join(', ')
                                                : order.lteNumber}
                                            </span>
                                            {order.soNumber?.trim() && (
                                              <span
                                                title={`SO: ${order.soNumber.trim()}`}
                                                className={`font-mono text-[9.5px] leading-tight truncate ${toneCls.subText}`}
                                              >
                                                SO: {order.soNumber.trim()}
                                              </span>
                                            )}
                                          </div>
                                          <div className="flex flex-wrap items-center gap-0.5">
                                            {modifiable && (
                                              <button
                                                type="button"
                                                onClick={() => handleSelectOrderForSwap(order)}
                                                aria-label={
                                                  isSource
                                                    ? `Cancel swap for ${order.lteNumber}`
                                                    : sourceOrderId
                                                    ? `Swap ${sourceOrder?.lteNumber ?? ''} with ${order.lteNumber}`
                                                    : `Select ${order.lteNumber} to swap or move`
                                                }
                                                className={`px-1 py-0.5 rounded font-semibold border transition-colors ${
                                                  isSource
                                                    ? 'bg-[#132a52] text-white border-[#132a52]'
                                                    : sourceOrderId
                                                    ? 'bg-emerald-700 text-white border-emerald-700 hover:bg-emerald-800'
                                                    : 'bg-white/90 text-[#132a52] border-slate-300 hover:bg-white'
                                                }`}
                                              >
                                                {isSource
                                                  ? 'Picked'
                                                  : sourceOrderId
                                                  ? 'Swap Here'
                                                  : 'Swap'}
                                              </button>
                                            )}
                                            {modifiable && (
                                              <button
                                                type="button"
                                                onClick={() => onOpenMatchModal(order)}
                                                aria-label={`Change truck or trailer for ${order.lteNumber}`}
                                                title="Change driver / truck / trailer"
                                                className="p-0.5 rounded bg-white/85 text-slate-800 border border-slate-300 hover:bg-white"
                                              >
                                                <TruckIcon className="w-3 h-3" />
                                              </button>
                                            )}
                                            {modifiable && (
                                              <button
                                                type="button"
                                                onClick={() => onEditOrder(order)}
                                                aria-label={`Edit ${order.lteNumber}`}
                                                title="Edit order"
                                                className="p-0.5 rounded bg-white/80 text-slate-700 border border-slate-300 hover:bg-white"
                                              >
                                                <Pencil className="w-3 h-3" />
                                              </button>
                                            )}
                                            {onCopyOrder && (
                                              <button
                                                type="button"
                                                onClick={() => onCopyOrder(order)}
                                                aria-label={`Copy ${order.lteNumber}`}
                                                title="Copy order (same details, new LTE no.)"
                                                className="p-0.5 rounded bg-white/80 text-slate-700 border border-slate-300 hover:bg-white"
                                              >
                                                <Copy className="w-3 h-3" />
                                              </button>
                                            )}
                                            {order.status === 'assigned' && onUpdateOrderStatus && (
                                              <button
                                                type="button"
                                                onClick={() => void onUpdateOrderStatus(order.id, 'completed')}
                                                aria-label={`Complete ${order.lteNumber}`}
                                                title="Mark order completed"
                                                className="p-0.5 rounded bg-emerald-50 text-emerald-700 border border-emerald-300 hover:bg-emerald-100"
                                              >
                                                <CheckCircle2 className="w-3 h-3" />
                                              </button>
                                            )}
                                            {modifiable && onCancelOrderWithReason && (
                                              <button
                                                type="button"
                                                onClick={() => setCancelOrderTarget(order)}
                                                aria-label={`Cancel ${order.lteNumber}`}
                                                title="Cancel planned order (keeps record)"
                                                className="p-0.5 rounded bg-white/85 text-amber-700 border border-amber-300 hover:bg-amber-50"
                                              >
                                                <Ban className="w-3 h-3" />
                                              </button>
                                            )}
                                            {onDeleteOrder && (
                                              <button
                                                type="button"
                                                onClick={() => requestDeleteOrder(order)}
                                                aria-label={`Delete ${order.lteNumber}`}
                                                title="Delete order permanently"
                                                className="p-0.5 rounded bg-white/85 text-red-700 border border-red-200 hover:bg-red-50"
                                              >
                                                <Trash2 className="w-3 h-3" />
                                              </button>
                                            )}
                                            {order.status === 'cancelled' && onReactivateOrder && (
                                              <button
                                                type="button"
                                                onClick={() => void onReactivateOrder(order.id)}
                                                aria-label={`Reactivate ${order.lteNumber}`}
                                                className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-white text-slate-800 border border-slate-400 hover:bg-slate-100 font-semibold"
                                              >
                                                <RotateCcw className="w-2.5 h-2.5" />
                                                Reactivate
                                              </button>
                                            )}
                                          </div>
                                        </div>
                                      </div>
                                    );
                                  })}

                                  {otherProductPlaceholders.map((ph) => (
                                    <div
                                      key={`other_prod_${ph.product}`}
                                      title={`${row.driverShortName} assigned to ${ph.product} (${ph.lteNumbers.join(', ')}) — see ${ph.product} rows`}
                                      className={`px-1.5 py-1.5 rounded border border-dashed border-slate-500/60 text-center font-bold text-[11px] uppercase tracking-wide leading-tight ${getProductBandColorClass(
                                        ph.product,
                                        products
                                      )}`}
                                    >
                                      {ph.product}
                                      {ph.isPreloadOnly ? ' (PRELOAD)' : ''}
                                    </div>
                                  ))}

                                  {!hasWorkOnCell && holidayInfo && (
                                    <div className="text-[10px] font-semibold text-fuchsia-900 text-center py-2 leading-tight">
                                      {holidayInfo.shortLabel}
                                    </div>
                                  )}
                                  {showSundayRest && !holidayInfo && (
                                    <div className="px-1.5 py-1 rounded bg-slate-300/90 border border-slate-400/80 text-[10px] font-bold text-slate-800 text-center uppercase tracking-wide">
                                      REST
                                    </div>
                                  )}
                                </div>

                                <div className="flex items-center justify-center gap-1 pt-0.5">
                                  {canMoveHere && (
                                    <button
                                      type="button"
                                      onClick={() => handleSelectEmptyCellMove(row, dateIso)}
                                      aria-label={`Move ${sourceOrder?.lteNumber} to ${row.plateNumber} on ${dateIso}`}
                                      className="w-full py-1 px-1.5 text-[10px] font-semibold rounded border border-dashed border-[#132a52]/60 text-[#132a52] bg-white/80 hover:bg-[#e8eef7]"
                                    >
                                      Move Here
                                    </button>
                                  )}
                                  {!sourceOrder && (
                                    <button
                                      type="button"
                                      onClick={() =>
                                        onOpenNewOrderForDate(dateIso, {
                                          defaultProduct: row.productGroup || row.truck?.mainProduct,
                                          driverId: row.driver?.id,
                                          truckId: row.truck?.id,
                                        })
                                      }
                                      aria-label={`Plan new order for ${row.plateNumber} on ${dateIso}`}
                                      title={`Add order (${row.productGroup || row.truck?.mainProduct || 'order'})`}
                                      className="opacity-45 hover:opacity-100 p-1 rounded text-slate-600 hover:text-slate-900 hover:bg-slate-100"
                                    >
                                      <Plus className="w-3.5 h-3.5" />
                                    </button>
                                  )}
                                  {!sourceOrder &&
                                    canManageMaintenanceOrInspection &&
                                    (row.truck || row.trailer || row.tank) && (
                                      <button
                                        type="button"
                                        onClick={() =>
                                          openNewScheduleEntry('inspection', dateIso, row)
                                        }
                                        aria-label={`Schedule maintenance or inspection for ${row.plateNumber} on ${dateIso}`}
                                        title="Add maintenance or inspection"
                                        className="opacity-35 hover:opacity-100 p-1 rounded text-amber-700 hover:text-amber-950 hover:bg-amber-100"
                                      >
                                        <Wrench className="w-3 h-3" />
                                      </button>
                                    )}
                                </div>
                              </div>
                            </td>
                          );
                        })}
                      </tr>
                        );
                      });
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {mode === 'daily' && (
        <div className="space-y-4">
          {dailyGroups.length === 0 ? (
            <div className="bg-white border border-slate-200 rounded-xl p-10 text-center space-y-3">
              <CalendarIcon className="w-6 h-6 text-slate-400 mx-auto" />
              <h3 className="text-base font-semibold text-slate-900">
                {hasActiveFilter
                  ? 'No orders match the selected driver, truck, or product filter'
                  : 'No orders scheduled in this period'}
              </h3>
              <p className="text-sm text-slate-500">
                {hasActiveFilter
                  ? 'Reset your calendar filters above, or plan a new order.'
                  : 'Schedule a new LTE transport order for any day in this week or month.'}
              </p>
              <button
                type="button"
                onClick={() => onOpenNewOrderForDate(selectedDay)}
                className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-[#132a52] rounded-lg hover:bg-[#0e1f3d]"
              >
                <Plus className="w-4 h-4" />
                Plan Order
              </button>
            </div>
          ) : (
            dailyGroups.map((group) => {
              const isSelected = group.dateIso === selectedDay;
              return (
                <section
                  key={group.dateIso}
                  className={`bg-white border rounded-xl overflow-hidden ${
                    isSelected ? 'border-blue-500' : 'border-slate-200'
                  }`}
                >
                  <div
                    onClick={() => setSelectedDay(group.dateIso)}
                    className="px-4 py-3 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3 cursor-pointer hover:bg-slate-100/70"
                  >
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
                      <h2 className="text-sm font-semibold text-slate-900 tabular-nums">
                        {formatDayHeading(group.dateIso)}
                      </h2>
                      <span className="text-xs font-mono text-slate-600 tabular-nums">
                        {group.orders.length} {group.orders.length === 1 ? 'Order' : 'Orders'} ·{' '}
                        {group.totalTons} T
                        {group.unassigned > 0 ? ` · ${group.unassigned} Unassigned` : ''}
                      </span>
                      <div className="flex flex-wrap items-center gap-1">
                        {group.products.map((prod) => (
                          <ProductBadge key={prod} product={prod} products={products} size="xs" />
                        ))}
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setShareModalDate(group.dateIso);
                        }}
                        className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-[#132a52] bg-[#e8eef7] border border-[#c5d3e8] rounded-lg hover:bg-[#d6e1f2]"
                      >
                        <Share2 className="w-3.5 h-3.5" />
                        Share
                      </button>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onOpenNewOrderForDate(group.dateIso);
                        }}
                        className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        Add to Day
                      </button>
                    </div>
                  </div>

                  <div className="divide-y divide-slate-200">
                    {(group.maintenancePlans.length > 0 || group.inspections.length > 0) && (
                      <div className="px-4 py-2.5 bg-amber-50/50 space-y-2">
                        <div className="text-[11px] font-semibold uppercase tracking-wider text-amber-900 flex items-center gap-1.5">
                          <Wrench className="w-3.5 h-3.5" />
                          Scheduled Maintenance &amp; Inspections ({group.maintenancePlans.length + group.inspections.length})
                        </div>
                        <div className="flex flex-wrap gap-2">
                          {group.maintenancePlans.map((plan) => {
                            const assetType = getMaintenanceAssetType(plan);
                            return (
                              <button
                                key={plan.id}
                                type="button"
                                onClick={() =>
                                  canManageMaintenanceOrInspection &&
                                  openEditMaintenancePlanModal(plan)
                                }
                                className="inline-flex items-center gap-2 px-2.5 py-1.5 rounded-lg bg-yellow-200/90 border border-yellow-500 text-xs text-slate-950 hover:border-yellow-700"
                              >
                                <span className="font-semibold">
                                  {getScheduleAssetLabel(
                                    assetType,
                                    plan.truckId,
                                    plan.trailerId,
                                    plan.tankId
                                  )}
                                </span>
                                <span>{formatMaintenanceCalendarLabel(plan)}</span>
                                <span className="font-mono text-[11px] text-slate-700">
                                  ({plan.startDate} – {plan.endDate})
                                </span>
                              </button>
                            );
                          })}
                          {group.inspections.map((mov) => {
                            const assetType = getMovementAssetType(mov);
                            const movLabel = formatTruckMovementCalendarLabel(mov, workshops);
                            return (
                              <button
                                key={mov.id}
                                type="button"
                                onClick={() =>
                                  canManageMaintenanceOrInspection &&
                                  openEditInspectionModal(mov)
                                }
                                className={`inline-flex items-center gap-2 px-2.5 py-1.5 rounded-lg border text-xs ${getInspectionToneClasses(
                                  mov.outcome
                                )}`}
                              >
                                <span className="font-semibold">
                                  {getScheduleAssetLabel(
                                    assetType,
                                    mov.truckId,
                                    mov.trailerId,
                                    mov.tankId
                                  )}
                                </span>
                                <span>
                                  {movLabel}
                                  {isInspectionMovement(mov) && mov.time ? ` (${mov.time})` : ''}
                                </span>
                                {mov.outcome !== 'planned' && (
                                  <span className="font-semibold uppercase text-[11px]">
                                    {TRUCK_MOVEMENT_OUTCOME_LABELS[mov.outcome] ?? mov.outcome}
                                  </span>
                                )}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    )}
                    {group.orders.map((order) => {
                      const driver = order.assignedDriverId
                        ? driverMap.get(order.assignedDriverId)
                        : undefined;
                      const secondDriver =
                        order.secondaryDriverId &&
                        order.secondaryDriverId !== order.assignedDriverId
                          ? driverMap.get(order.secondaryDriverId)
                          : undefined;
                      const truck = order.assignedTruckId
                        ? truckMap.get(order.assignedTruckId)
                        : undefined;
                      const trailer = order.assignedTrailerId
                        ? trailerMap.get(order.assignedTrailerId)
                        : undefined;
                      const tank = order.assignedTankId
                        ? tankMap.get(order.assignedTankId)
                        : undefined;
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
                      const isCargo = isCargoProduct(order.cargoType);
                      const isCancelled = order.status === 'cancelled';

                      return (
                        <div
                          key={order.id}
                          className={`px-4 py-3 flex flex-col lg:flex-row lg:items-center justify-between gap-3 ${
                            isCancelled ? 'bg-white text-slate-500' : 'hover:bg-slate-50/50'
                          }`}
                        >
                          <div className="space-y-1 min-w-0">
                            <div
                              className={`flex flex-wrap items-center gap-x-2.5 gap-y-1 ${
                                isCancelled ? 'line-through' : ''
                              }`}
                            >
                              <span className="font-mono text-sm font-semibold text-slate-900">
                                {order.lteNumber}
                              </span>
                              {order.soNumber && (
                                <span className="text-xs font-mono text-slate-600">
                                  SO: {order.soNumber}
                                </span>
                              )}
                              {order.customerName && (
                                <span className="text-xs font-semibold text-slate-800">
                                  · {order.customerName}
                                </span>
                              )}
                              {isCancelled ? (
                                <span className="px-1.5 py-0.5 text-[11px] font-semibold border border-slate-300 rounded text-slate-500">
                                  {order.cargoType}
                                </span>
                              ) : (
                                <ProductBadge product={order.cargoType} products={products} size="xs" />
                              )}
                              <span className="text-xs font-mono font-medium text-slate-700 tabular-nums">
                                {isCargo
                                  ? order.cargoText || 'General CARGO'
                                  : `${order.volumeTons} T`}
                              </span>
                              <span className="text-xs text-slate-500 capitalize">
                                · {order.status.replace('_', ' ')}
                              </span>
                            </div>
                            <div className={`text-xs text-slate-600 ${isCancelled ? 'line-through' : ''}`}>
                              <span className="font-mono text-slate-500">
                                Collect: {getOrderCollectionDate(order)} ·{' '}
                              </span>
                              <span className="font-medium text-slate-700">
                                {formatOrderRouteTitle(order)}
                              </span>
                            </div>
                          </div>

                          <div className="flex items-center justify-between lg:justify-end gap-3 shrink-0">
                            {driver && truck ? (
                              <div className="text-xs lg:text-right">
                                <div className="font-medium text-slate-900">
                                  {formatOrderDriversLabel({
                                    primaryName: formatDriverShortName(driver.name),
                                    secondaryName: secondDriver
                                      ? formatDriverShortName(secondDriver.name)
                                      : '',
                                  })}
                                </div>
                                <div className="font-mono text-slate-500 tabular-nums">
                                  {truck.plateNumber}
                                  {trailer ? ` · ${trailer.trailerCode}` : ''}
                                  {tank ? ` · ${tank.tankCode}` : ' · Standalone'}
                                </div>
                              </div>
                            ) : (
                              <span className="text-xs text-slate-400">Pending allocation</span>
                            )}

                            {(order.status === 'unassigned' || order.status === 'assigned') && (
                              <button
                                type="button"
                                onClick={() => onOpenMatchModal(order)}
                                className={`inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-lg whitespace-nowrap ${
                                  order.status === 'unassigned'
                                    ? 'bg-[#132a52] text-white hover:bg-[#0e1f3d]'
                                    : 'bg-white text-slate-700 border border-slate-200 hover:bg-slate-50'
                                }`}
                              >
                                <Sparkles className="w-3.5 h-3.5" />
                                {order.status === 'unassigned' ? 'Assign Unit' : 'Reassign'}
                              </button>
                            )}
                            {order.status === 'assigned' && onUpdateOrderStatus && (
                              <button
                                type="button"
                                onClick={() => void onUpdateOrderStatus(order.id, 'completed')}
                                aria-label={`Complete ${order.lteNumber}`}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-lg hover:bg-emerald-100 whitespace-nowrap"
                              >
                                <CheckCircle2 className="w-3.5 h-3.5" />
                                Complete
                              </button>
                            )}
                            {order.status !== 'completed' && order.status !== 'cancelled' && (
                              <button
                                type="button"
                                onClick={() => onEditOrder(order)}
                                className="px-2 py-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 rounded-lg border border-slate-200 bg-white hover:bg-slate-50"
                              >
                                Edit
                              </button>
                            )}
                            {onCopyOrder && (
                              <button
                                type="button"
                                onClick={() => onCopyOrder(order)}
                                title="Copy order (same details, new LTE no.)"
                                className="inline-flex items-center gap-1 px-2 py-1.5 text-xs font-medium text-slate-700 hover:text-slate-900 rounded-lg border border-slate-200 bg-white hover:bg-slate-50"
                              >
                                <Copy className="w-3.5 h-3.5" />
                                Copy
                              </button>
                            )}
                            {order.status !== 'completed' && order.status !== 'cancelled' && onCancelOrderWithReason && (
                              <button
                                type="button"
                                onClick={() => setCancelOrderTarget(order)}
                                title="Cancel planned order (keeps record)"
                                className="inline-flex items-center gap-1 px-2 py-1.5 text-xs font-medium text-amber-800 rounded-lg border border-amber-300 bg-amber-50 hover:bg-amber-100"
                              >
                                <Ban className="w-3.5 h-3.5" />
                                Cancel
                              </button>
                            )}
                            {onDeleteOrder && (
                              <button
                                type="button"
                                onClick={() => requestDeleteOrder(order)}
                                title="Delete order permanently"
                                aria-label={`Delete ${order.lteNumber}`}
                                className="p-1.5 text-red-700 rounded-lg border border-red-200 bg-white hover:bg-red-50"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                            {isCancelled && onReactivateOrder && (
                              <button
                                type="button"
                                onClick={() => void onReactivateOrder(order.id)}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-800 bg-white border border-slate-300 rounded-lg hover:bg-slate-100 whitespace-nowrap"
                              >
                                <RotateCcw className="w-3.5 h-3.5" />
                                Reactivate
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </section>
              );
            })
          )}
        </div>
      )}

      {mode === 'weekly' && (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-7 gap-3">
          {weekDates.map((dateIso) => {
            const dayOrders = ordersByDate.get(dateIso) ?? [];
            const dayTons = roundTons(dayOrders.reduce((s, o) => s + o.volumeTons, 0));
            const dayMaint = getCalendarMaintenanceAndInspectionsForDate({
              dateIso,
              maintenancePlans,
              truckMovements,
              filterTruckId,
              trailers,
              tanks,
            });
            const isToday = dateIso === todayIso;
            const isSelected = dateIso === selectedDay;
            return (
              <div
                key={dateIso}
                onClick={() => setSelectedDay(dateIso)}
                className={`bg-white border rounded-xl flex flex-col min-h-[220px] cursor-pointer ${
                  isSelected
                    ? 'border-blue-600 ring-1 ring-inset ring-blue-600/30'
                    : isToday
                    ? 'border-blue-400'
                    : 'border-slate-200'
                }`}
              >
                <div className="px-3 py-2.5 border-b border-slate-200 bg-slate-50/70 flex items-center justify-between gap-2 rounded-t-xl">
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-slate-900 truncate">
                      {formatShortDay(dateIso)}
                    </div>
                    <div className="text-[11px] font-mono text-slate-500 tabular-nums">
                      {dayOrders.length} ord · {dayTons} T
                      {dayMaint.maintenancePlans.length + dayMaint.inspections.length > 0
                        ? ` · ${dayMaint.maintenancePlans.length + dayMaint.inspections.length} maint/insp`
                        : ''}
                    </div>
                  </div>
                  <div className="flex items-center gap-1">
                    {canManageMaintenanceOrInspection && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          openNewScheduleEntry('inspection', dateIso);
                        }}
                        aria-label={`Schedule maintenance or inspection on ${dateIso}`}
                        className="p-1 text-amber-700 hover:text-amber-950 rounded hover:bg-amber-100"
                      >
                        <Wrench className="w-3.5 h-3.5" />
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onOpenNewOrderForDate(dateIso);
                      }}
                      aria-label={`Plan order on ${dateIso}`}
                      className="p-1 text-slate-500 hover:text-slate-900 rounded hover:bg-slate-200/70"
                    >
                      <Plus className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                <div className="p-2.5 space-y-2 flex-1">
                  {dayMaint.maintenancePlans.map((plan) => (
                    <button
                      key={plan.id}
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        if (canManageMaintenanceOrInspection) {
                          openEditMaintenancePlanModal(plan);
                        }
                      }}
                      className="w-full text-left px-2 py-1.5 rounded-lg bg-yellow-200/90 border border-yellow-500 text-[11px] text-slate-950 space-y-0.5"
                    >
                      <div className="font-semibold truncate">
                        {getScheduleAssetLabel(
                          getMaintenanceAssetType(plan),
                          plan.truckId,
                          plan.trailerId,
                          plan.tankId
                        )}
                      </div>
                      <div className="truncate opacity-85">
                        {formatMaintenanceCalendarLabel(plan)}
                      </div>
                    </button>
                  ))}
                  {dayMaint.inspections.map((mov) => (
                    <button
                      key={mov.id}
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        if (canManageMaintenanceOrInspection) {
                          openEditInspectionModal(mov);
                        }
                      }}
                      className={`w-full text-left px-2 py-1.5 rounded-lg border text-[11px] space-y-0.5 ${getInspectionToneClasses(
                        mov.outcome
                      )}`}
                    >
                      <div className="flex items-center justify-between gap-1 font-semibold">
                        <span className="truncate">
                          {getScheduleAssetLabel(
                            getMovementAssetType(mov),
                            mov.truckId,
                            mov.trailerId,
                            mov.tankId
                          )}
                        </span>
                        {mov.outcome !== 'planned' && (
                          <span className="text-[10px] uppercase shrink-0">
                            {TRUCK_MOVEMENT_OUTCOME_LABELS[mov.outcome] ?? mov.outcome}
                          </span>
                        )}
                      </div>
                      <div className="truncate">
                        {formatTruckMovementCalendarLabel(mov, workshops)}
                        {isInspectionMovement(mov) && mov.time ? ` · ${mov.time}` : ''}
                      </div>
                    </button>
                  ))}

                  {dayOrders.length === 0 &&
                  dayMaint.maintenancePlans.length === 0 &&
                  dayMaint.inspections.length === 0 ? (
                    <p className="text-xs text-slate-400 text-center py-6">No orders</p>
                  ) : (
                    dayOrders.map((order) => {
                      const driver = order.assignedDriverId
                        ? driverMap.get(order.assignedDriverId)
                        : undefined;
                      const secondDriver =
                        order.secondaryDriverId &&
                        order.secondaryDriverId !== order.assignedDriverId
                          ? driverMap.get(order.secondaryDriverId)
                          : undefined;
                      const truck = order.assignedTruckId
                        ? truckMap.get(order.assignedTruckId)
                        : undefined;
                      const isCargo = isCargoProduct(order.cargoType);
                      const isCancelled = order.status === 'cancelled';
                      const tone = getOrderMatrixTone(order);
                      const toneCls = getToneClasses(tone);
                      return (
                        <div
                          key={order.id}
                          className={`p-2.5 border rounded-lg space-y-1.5 ${toneCls.card}`}
                        >
                          <div className={`flex items-center justify-between gap-1 ${toneCls.headerText}`}>
                            <span className="font-mono text-xs font-semibold truncate">
                              {order.lteNumber}
                              {order.soNumber ? ` · ${order.soNumber}` : ''}
                            </span>
                            <span className="font-mono text-[11px] tabular-nums truncate max-w-[90px]">
                              {isCargo ? order.cargoText || 'CARGO' : `${order.volumeTons} T`}
                            </span>
                          </div>
                          <div className="flex flex-wrap items-center gap-1.5">
                            {isCancelled ? (
                              <span className="text-[11px] font-semibold line-through text-slate-500">
                                {order.cargoType}
                              </span>
                            ) : (
                              <ProductBadge product={order.cargoType} products={products} size="xs" />
                            )}
                          </div>
                          <div className={`text-[11px] font-mono truncate ${toneCls.subText}`}>
                            Collect: {getOrderCollectionDate(order)}
                          </div>
                          <div className={`text-[11px] font-medium truncate ${toneCls.subText}`}>
                            {formatOrderRouteTitle(order)}
                          </div>
                          <div className="pt-0.5 flex items-center justify-between gap-1">
                            <span className={`text-[11px] truncate ${toneCls.footerText}`}>
                              {driver && truck
                                ? `${formatOrderDriversLabel({
                                    primaryName: formatDriverShortName(driver.name),
                                    secondaryName: secondDriver
                                      ? formatDriverShortName(secondDriver.name)
                                      : '',
                                  })} · ${truck.plateNumber}`
                                : 'Unassigned'}
                            </span>
                            <div className="flex items-center gap-1 shrink-0">
                              {(order.status === 'unassigned' || order.status === 'assigned') && (
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    onOpenMatchModal(order);
                                  }}
                                  title={order.status === 'unassigned' ? 'Assign unit' : 'Change unit'}
                                  aria-label={order.status === 'unassigned' ? `Assign unit for ${order.lteNumber}` : `Change unit for ${order.lteNumber}`}
                                  className="p-1 text-blue-700 hover:bg-blue-50 rounded"
                                >
                                  <TruckIcon className="w-3.5 h-3.5" />
                                </button>
                              )}
                              {order.status === 'assigned' && onUpdateOrderStatus && (
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    void onUpdateOrderStatus(order.id, 'completed');
                                  }}
                                  title="Mark order completed"
                                  aria-label={`Complete ${order.lteNumber}`}
                                  className="p-1 text-emerald-700 hover:bg-emerald-50 rounded"
                                >
                                  <CheckCircle2 className="w-3.5 h-3.5" />
                                </button>
                              )}
                              {order.status !== 'completed' && order.status !== 'cancelled' && onCancelOrderWithReason && (
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    setCancelOrderTarget(order);
                                  }}
                                  title="Cancel planned order (keeps record)"
                                  aria-label={`Cancel ${order.lteNumber}`}
                                  className="p-1 text-amber-700 hover:bg-amber-50 rounded"
                                >
                                  <Ban className="w-3.5 h-3.5" />
                                </button>
                              )}
                              {onDeleteOrder && (
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    requestDeleteOrder(order);
                                  }}
                                  title="Delete order permanently"
                                  aria-label={`Delete ${order.lteNumber}`}
                                  className="p-1 text-red-700 hover:bg-red-50 rounded"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              )}
                              {isCancelled && onReactivateOrder && (
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    void onReactivateOrder(order.id);
                                  }}
                                  className="text-[11px] font-semibold text-slate-800 hover:underline shrink-0"
                                >
                                  Reactivate
                                </button>
                              )}
                            </div>
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {mode === 'monthly' && (
        <div className="space-y-4">
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="overflow-x-auto">
              <div className="min-w-[680px]">
                <div className="grid grid-cols-7 border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                  {WEEKDAY_LABELS.map((wd) => (
                    <div key={wd} className="py-2.5 px-3 text-center">
                      {wd}
                    </div>
                  ))}
                </div>
                <div className="grid grid-cols-7 divide-x divide-y divide-slate-200">
                  {monthMeta.days.map((dateIso) => {
                    const dt = new Date(
                      Date.UTC(
                        Number(dateIso.slice(0, 4)) || 2026,
                        (Number(dateIso.slice(5, 7)) || 1) - 1,
                        Number(dateIso.slice(8, 10)) || 1
                      )
                    );
                    const inMonth = dt.getUTCMonth() === monthMeta.month;
                    const dayNum = dt.getUTCDate();
                    const dayOrders = ordersByDate.get(dateIso) ?? [];
                    const dayTons = roundTons(dayOrders.reduce((s, o) => s + o.volumeTons, 0));
                    const dayMaint = getCalendarMaintenanceAndInspectionsForDate({
                      dateIso,
                      maintenancePlans,
                      truckMovements,
                      filterTruckId,
                      trailers,
                      tanks,
                    });
                    const maintCount =
                      dayMaint.maintenancePlans.length + dayMaint.inspections.length;
                    const isSelected = dateIso === selectedDay;
                    const isToday = dateIso === todayIso;

                    return (
                      <div
                        key={dateIso}
                        onClick={() => setSelectedDay(dateIso)}
                        role="button"
                        tabIndex={0}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            setSelectedDay(dateIso);
                          }
                        }}
                        className={`min-h-[108px] p-2 text-left transition-colors cursor-pointer ${
                          isSelected
                            ? 'bg-blue-50/60 ring-1 ring-inset ring-blue-600'
                            : inMonth
                            ? 'bg-white hover:bg-slate-50/70'
                            : 'bg-slate-50/60 text-slate-400'
                        }`}
                      >
                        {(() => {
                          const holidayInfo = getPublicHolidayInfo(dateIso, customHolidays);
                          const isSunday = isSundayIso(dateIso);
                          return (
                        <div className="space-y-0.5 mb-1">
                        <div className="flex items-center justify-between gap-1">
                          <span
                            className={`text-xs font-mono tabular-nums ${
                              isToday
                                ? 'font-bold text-blue-700'
                                : holidayInfo
                                ? 'font-bold text-fuchsia-900'
                                : inMonth
                                ? 'font-semibold text-slate-800'
                                : 'text-slate-400'
                            }`}
                          >
                            {dayNum}
                            {isSunday && !holidayInfo ? ' · Rest' : ''}
                          </span>
                          {(dayOrders.length > 0 || maintCount > 0) && (
                            <span className="text-[11px] font-mono text-slate-600 tabular-nums">
                              {dayOrders.length > 0 ? `${dayOrders.length} · ${dayTons}T` : ''}
                              {dayOrders.length > 0 && maintCount > 0 ? ' · ' : ''}
                              {maintCount > 0 ? `${maintCount}M` : ''}
                            </span>
                          )}
                        </div>
                        {holidayInfo && (
                          <div
                            className="text-[9.5px] font-semibold text-fuchsia-900 bg-fuchsia-100/90 border border-fuchsia-300 rounded px-1 py-0.5 truncate"
                            title={holidayInfo.label}
                          >
                            {holidayInfo.shortLabel}
                          </div>
                        )}
                        </div>
                        );
                      })()}

                        <div className="space-y-1">
                          {dayMaint.maintenancePlans.slice(0, 1).map((plan) => (
                            <div
                              key={plan.id}
                              className="px-1.5 py-0.5 rounded text-[10px] truncate font-semibold border bg-yellow-200/90 border-yellow-500 text-slate-950"
                            >
                              {formatMaintenanceCalendarLabel(plan)} ·{' '}
                              {getScheduleAssetLabel(
                                getMaintenanceAssetType(plan),
                                plan.truckId,
                                plan.trailerId,
                                plan.tankId
                              )}
                            </div>
                          ))}
                          {dayMaint.inspections.slice(0, 1).map((mov) => (
                            <div
                              key={mov.id}
                              className={`px-1.5 py-0.5 rounded text-[10px] truncate font-semibold border ${getInspectionToneClasses(
                                mov.outcome
                              )}`}
                            >
                              {formatTruckMovementCalendarLabel(mov, workshops)}
                            </div>
                          ))}
                          {dayOrders.slice(0, 2).map((order) => {
                            const prodStyle = getProductColorStyle(order.cargoType, products);
                            const isCancelled = order.status === 'cancelled';
                            const toneCls = getToneClasses(getOrderMatrixTone(order));
                            return (
                              <div
                                key={order.id}
                                className={`px-1.5 py-0.5 rounded text-[11px] truncate font-mono border flex items-center gap-1 ${
                                  isCancelled ? 'bg-white border-slate-300 text-slate-500 line-through' : `${toneCls.card} ${toneCls.headerText}`
                                }`}
                              >
                                <span
                                  className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                                    isCancelled ? 'bg-slate-400' : prodStyle.dot
                                  }`}
                                  aria-hidden="true"
                                />
                                <span
                                  title={`${order.lteNumber}${order.soNumber?.trim() ? ` · SO: ${order.soNumber.trim()}` : ''} · ${prodStyle.label}`}
                                  className="truncate"
                                >
                                  {order.lteNumber}
                                  {order.soNumber?.trim() ? ` · ${order.soNumber.trim()}` : ''} · {prodStyle.label}
                                </span>
                              </div>
                            );
                          })}
                          {dayOrders.length > 2 && (
                            <div className="text-[11px] text-slate-500 pl-1">
                              +{dayOrders.length - 2} more
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-semibold text-slate-900 tabular-nums">
                  Selected Day Summary · {formatDayHeading(selectedDay)}
                </h3>
                <p className="text-xs text-slate-500 tabular-nums">
                  {selectedDayOrders.length} orders ·{' '}
                  {roundTons(selectedDayOrders.reduce((s, o) => s + o.volumeTons, 0))} T total
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setShareModalDate(selectedDay)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#132a52] bg-[#e8eef7] border border-[#c5d3e8] rounded-lg hover:bg-[#d6e1f2]"
                >
                  <Share2 className="w-3.5 h-3.5" />
                  Share Daily
                </button>
                {canManageMaintenanceOrInspection && (
                  <button
                    type="button"
                    onClick={() => openNewScheduleEntry('inspection', selectedDay)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-amber-950 bg-amber-100 border border-amber-300 rounded-lg hover:bg-amber-200"
                  >
                    <Wrench className="w-3.5 h-3.5" />
                    + Maint / Inspection
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => onOpenAvailabilityForDate(selectedDay)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50"
                >
                  <CalendarCheck2 className="w-3.5 h-3.5 text-emerald-700" />
                  Inspect Availability
                </button>
                <button
                  type="button"
                  onClick={() => onOpenNewOrderForDate(selectedDay)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Plan Order on {selectedDay}
                </button>
              </div>
            </div>

            {(selectedDayMaintAndInsp.maintenancePlans.length > 0 ||
              selectedDayMaintAndInsp.inspections.length > 0) && (
              <div className="p-3 bg-amber-50/50 border border-amber-200 rounded-lg space-y-2">
                <div className="text-xs font-semibold text-amber-950 flex items-center gap-1.5">
                  <ClipboardCheck className="w-3.5 h-3.5" />
                  Maintenance &amp; Inspections on {selectedDay}
                </div>
                <div className="flex flex-wrap gap-2">
                  {selectedDayMaintAndInsp.maintenancePlans.map((plan) => (
                    <button
                      key={plan.id}
                      type="button"
                      onClick={() =>
                        canManageMaintenanceOrInspection && openEditMaintenancePlanModal(plan)
                      }
                      className="inline-flex items-center gap-2 px-2.5 py-1.5 rounded-lg bg-yellow-200/90 border border-yellow-500 text-xs text-slate-950 hover:border-yellow-700"
                    >
                      <span className="font-semibold">
                        {getScheduleAssetLabel(
                          getMaintenanceAssetType(plan),
                          plan.truckId,
                          plan.trailerId,
                          plan.tankId
                        )}
                      </span>
                      <span>{formatMaintenanceCalendarLabel(plan)}</span>
                    </button>
                  ))}
                  {selectedDayMaintAndInsp.inspections.map((mov) => (
                    <button
                      key={mov.id}
                      type="button"
                      onClick={() =>
                        canManageMaintenanceOrInspection && openEditInspectionModal(mov)
                      }
                      className={`inline-flex items-center gap-2 px-2.5 py-1.5 rounded-lg border text-xs ${getInspectionToneClasses(
                        mov.outcome
                      )}`}
                    >
                      <span className="font-semibold">
                        {getScheduleAssetLabel(
                          getMovementAssetType(mov),
                          mov.truckId,
                          mov.trailerId,
                          mov.tankId
                        )}
                      </span>
                      <span>
                        {formatTruckMovementCalendarLabel(mov, workshops)}
                        {isInspectionMovement(mov) && mov.time ? ` (${mov.time})` : ''}
                      </span>
                      {mov.outcome !== 'planned' && (
                        <span className="font-semibold uppercase text-[11px]">
                          {TRUCK_MOVEMENT_OUTCOME_LABELS[mov.outcome] ?? mov.outcome}
                        </span>
                      )}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {selectedDayOrders.length === 0 ? (
              <p className="text-xs text-slate-500 py-2">
                No orders planned for {selectedDay}.
              </p>
            ) : (
              <div className="divide-y divide-slate-200 border border-slate-200 rounded-lg">
                {selectedDayOrders.map((order) => {
                  const isCancelled = order.status === 'cancelled';
                  return (
                  <div
                    key={order.id}
                    className="px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs"
                  >
                    <div className={`min-w-0 flex flex-wrap items-center gap-2 ${isCancelled ? 'line-through text-slate-500' : ''}`}>
                      <span className="font-mono font-semibold text-slate-900">
                        {order.lteNumber}
                      </span>
                      {order.soNumber && (
                        <span className="font-mono text-slate-600">SO: {order.soNumber}</span>
                      )}
                      {order.customerName && (
                        <span className="font-semibold text-slate-800">{order.customerName}</span>
                      )}
                      {isCancelled ? (
                        <span className="px-1.5 py-0.5 text-[11px] font-semibold border border-slate-300 rounded text-slate-500">
                          {order.cargoType}
                        </span>
                      ) : (
                        <ProductBadge product={order.cargoType} products={products} size="xs" />
                      )}
                      <span className="font-mono text-slate-700">
                        {isCargoProduct(order.cargoType)
                          ? order.cargoText || 'CARGO'
                          : `${order.volumeTons} T`}
                      </span>
                      <span className="font-mono text-slate-500">
                        Collect: {getOrderCollectionDate(order)}
                      </span>
                      <span className="text-slate-600">
                        {order.pickupLocation} → {order.siteName}
                      </span>
                    </div>
                    <div className="flex items-center gap-2.5">
                      <span className="text-slate-500 capitalize">
                        {order.status.replace('_', ' ')}
                      </span>
                      {(order.status === 'unassigned' || order.status === 'assigned') && (
                        <button
                          type="button"
                          onClick={() => onOpenMatchModal(order)}
                          className="font-medium text-blue-700 hover:underline"
                        >
                          {order.status === 'unassigned' ? 'Assign Unit' : 'Reassign'}
                        </button>
                      )}
                      {order.status === 'assigned' && onUpdateOrderStatus && (
                        <button
                          type="button"
                          onClick={() => void onUpdateOrderStatus(order.id, 'completed')}
                          aria-label={`Complete ${order.lteNumber}`}
                          className="font-medium text-emerald-700 hover:underline"
                        >
                          Complete
                        </button>
                      )}
                      {isCancelled && onReactivateOrder && (
                        <button
                          type="button"
                          onClick={() => void onReactivateOrder(order.id)}
                          className="font-semibold text-slate-800 hover:underline"
                        >
                          Reactivate
                        </button>
                      )}
                      {order.status !== 'completed' && !isCancelled && onCancelOrderWithReason && (
                        <button
                          type="button"
                          onClick={() => setCancelOrderTarget(order)}
                          className="font-medium text-amber-700 hover:underline"
                        >
                          Cancel
                        </button>
                      )}
                      {onDeleteOrder && (
                        <button
                          type="button"
                          onClick={() => requestDeleteOrder(order)}
                          className="font-medium text-red-700 hover:underline"
                        >
                          Delete
                        </button>
                      )}
                    </div>
                  </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {scheduleEditor && (
        <CalendarScheduleEntryModal
          editor={scheduleEditor}
          trucks={sortedTrucks}
          trailers={sortedTrailers}
          tanks={tanks}
          workshops={workshops}
          movementTypes={truckMovementTypes}
          vehicleExpiryRecords={vehicleExpiryRecords}
          onClose={() => setScheduleEditor(null)}
          onSaveMaintenancePlan={onSaveMaintenancePlan}
          onCancelMaintenancePlan={onCancelMaintenancePlan}
          onDeleteMaintenancePlan={onDeleteMaintenancePlan}
          onSaveTruckMovement={onSaveTruckMovement}
          onDeleteTruckMovement={onDeleteTruckMovement}
        />
      )}

      {movementModalState && onSaveTruckMovement && (
        <TruckMovementModal
          editing={movementModalState.editing}
          defaultAssetType={movementModalState.defaultAssetType}
          initialDate={movementModalState.initialDate}
          initialTruckId={movementModalState.initialTruckId}
          initialTrailerId={movementModalState.initialTrailerId}
          initialTankId={movementModalState.initialTankId}
          allowAssetTypeSwitch={movementModalState.allowAssetTypeSwitch}
          trucks={sortedTrucks}
          trailers={sortedTrailers}
          tanks={tanks}
          workshops={workshops}
          movementTypes={truckMovementTypes}
          onClose={() => setMovementModalState(null)}
          onSubmit={onSaveTruckMovement}
          onDelete={onDeleteTruckMovement}
        />
      )}

      <CancelOrderModal
        open={Boolean(cancelOrderTarget)}
        orders={cancelOrderTarget ? [cancelOrderTarget] : []}
        onClose={() => setCancelOrderTarget(null)}
        onConfirm={async (reason) => {
          if (cancelOrderTarget && onCancelOrderWithReason) {
            await onCancelOrderWithReason(cancelOrderTarget, reason);
          }
        }}
      />

      <DailyShareSheetModal
        open={Boolean(shareModalDate)}
        initialDateIso={shareModalDate || selectedDay}
        orders={orders}
        trucks={trucks}
        drivers={drivers}
        products={products}
        maintenancePlans={maintenancePlans}
        truckMovements={truckMovements}
        trainingBookings={trainingBookings}
        workshops={workshops}
        trailers={trailers}
        tanks={tanks}
        onClose={() => setShareModalDate(null)}
      />

      {holidayModalOpen && (
        <div
          className="fixed inset-0 z-[90] flex items-center justify-center bg-slate-900/50 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="custom-holidays-modal-title"
        >
          <div className="bg-white border border-slate-200 rounded-xl shadow-xl w-full max-w-lg max-h-[85vh] flex flex-col overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <CalendarPlus className="w-4 h-4 text-fuchsia-700" />
                <h2
                  id="custom-holidays-modal-title"
                  className="text-sm sm:text-base font-semibold text-slate-900"
                >
                  Replacement &amp; Announced Holidays
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setHolidayModalOpen(false)}
                aria-label="Close holidays dialog"
                className="p-1.5 text-slate-500 hover:text-slate-900 rounded-lg hover:bg-slate-100"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 overflow-y-auto space-y-4">
              <p className="text-xs text-slate-600">
                Statutory Sunday-to-Monday replacement holidays for MY, Johor, Selangor, and SG are built in. Add any newly announced replacement or special public holiday below to highlight it on the calendar.
              </p>

              <form onSubmit={handleAddCustomHoliday} className="space-y-3 bg-slate-50 border border-slate-200 rounded-lg p-3.5">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label htmlFor="hol-date" className="block text-xs font-medium text-slate-700 mb-1">
                      Date
                    </label>
                    <input
                      id="hol-date"
                      type="date"
                      required
                      value={newHolidayDate}
                      onChange={(e) => setNewHolidayDate(e.target.value)}
                      className="w-full px-2.5 py-1.5 text-xs font-mono bg-white border border-slate-300 rounded-lg"
                    />
                  </div>
                  <div>
                    <label htmlFor="hol-region" className="block text-xs font-medium text-slate-700 mb-1">
                      Region
                    </label>
                    <select
                      id="hol-region"
                      value={newHolidayRegion}
                      onChange={(e) => setNewHolidayRegion(e.target.value)}
                      className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-lg"
                    >
                      <option value="MY · SG">MY · SG</option>
                      <option value="MY">MY</option>
                      <option value="Johor">Johor</option>
                      <option value="Selangor">Selangor</option>
                      <option value="Johor · Selangor">Johor · Selangor</option>
                      <option value="SG">SG</option>
                    </select>
                  </div>
                </div>
                <div>
                  <label htmlFor="hol-name" className="block text-xs font-medium text-slate-700 mb-1">
                    Holiday Name
                  </label>
                  <input
                    id="hol-name"
                    type="text"
                    required
                    maxLength={80}
                    value={newHolidayName}
                    onChange={(e) => setNewHolidayName(e.target.value)}
                    className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-lg"
                  />
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label className="inline-flex items-center gap-1.5 text-xs text-slate-700 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={newHolidayIsReplacement}
                      onChange={(e) => setNewHolidayIsReplacement(e.target.checked)}
                      className="rounded border-slate-300 accent-fuchsia-700"
                    />
                    <span>Mark as Replacement Holiday</span>
                  </label>
                  <button
                    type="submit"
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-[#132a52] rounded-lg hover:bg-[#0e1f3d]"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Add Holiday
                  </button>
                </div>
              </form>

              <div className="space-y-2">
                <div className="text-xs font-semibold text-slate-700">
                  Custom / Announced Holidays ({customHolidays.length})
                </div>
                {customHolidays.length === 0 ? (
                  <p className="text-xs text-slate-500 py-2">
                    No custom holidays added yet.
                  </p>
                ) : (
                  <div className="divide-y divide-slate-200 border border-slate-200 rounded-lg">
                    {customHolidays.map((hol) => (
                      <div
                        key={hol.id}
                        className="px-3 py-2 flex items-center justify-between gap-2 text-xs bg-white"
                      >
                        <div className="min-w-0">
                          <div className="font-semibold text-slate-900 truncate">
                            {hol.name}
                            {hol.isReplacement && !/replacement|in lieu/i.test(hol.name)
                              ? ' (Replacement)'
                              : ''}
                          </div>
                          <div className="text-[11px] text-slate-500 font-mono">
                            {hol.dateIso} · {hol.region}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleDeleteCustomHoliday(hol.id)}
                          aria-label={`Remove holiday ${hol.name}`}
                          className="p-1 text-slate-400 hover:text-red-700 rounded"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

const MAINTENANCE_REASON_PRESETS = [
  'Scheduled Service',
  'PUSPAKOM Inspection',
  'Workshop Repair',
  'Tyre Replacement',
  'Tank Cleaning / Inspection',
] as const;

interface CalendarScheduleEntryModalProps {
  editor: ScheduleEditorModalState;
  trucks: readonly Truck[];
  trailers: readonly Trailer[];
  tanks: readonly Tank[];
  workshops: readonly Workshop[];
  movementTypes: readonly TruckMovementType[];
  vehicleExpiryRecords: readonly VehicleExpiryRecord[];
  onClose: () => void;
  onSaveMaintenancePlan?: (
    input: Omit<MaintenancePlan, 'id' | 'ownerId'> & { id?: string }
  ) => Promise<void>;
  onCancelMaintenancePlan?: (planId: string) => Promise<void>;
  onDeleteMaintenancePlan?: (planId: string) => Promise<void>;
  onSaveTruckMovement?: (
    input: Omit<TruckMovement, 'id' | 'ownerId'> & { id?: string }
  ) => Promise<void>;
  onDeleteTruckMovement?: (movementId: string) => Promise<void>;
}

function CalendarScheduleEntryModal({
  editor,
  trucks,
  trailers,
  tanks,
  workshops,
  movementTypes,
  vehicleExpiryRecords,
  onClose,
  onSaveMaintenancePlan,
  onCancelMaintenancePlan,
  onDeleteMaintenancePlan,
  onSaveTruckMovement,
  onDeleteTruckMovement,
}: CalendarScheduleEntryModalProps) {
  const isEditingExisting = Boolean(
    editor.kind === 'maintenance' ? editor.editingPlan : editor.editingMovement
  );
  const [entryKind, setEntryKind] = useState<'maintenance' | 'inspection'>(editor.kind);
  const [assetType, setAssetType] = useState<MovementAssetType>(editor.assetType);
  const [assetId, setAssetId] = useState<string>(editor.assetId);

  // Maintenance state
  const [startDate, setStartDate] = useState<string>(
    editor.kind === 'maintenance' && editor.editingPlan
      ? editor.editingPlan.startDate
      : editor.dateIso
  );
  const [endDate, setEndDate] = useState<string>(
    editor.kind === 'maintenance' && editor.editingPlan
      ? editor.editingPlan.endDate
      : editor.dateIso
  );
  const [reason, setReason] = useState<string>(
    editor.kind === 'maintenance' && editor.editingPlan
      ? editor.editingPlan.reason
      : 'Scheduled Service'
  );
  const [maintNotes, setMaintNotes] = useState<string>(
    editor.kind === 'maintenance' && editor.editingPlan ? editor.editingPlan.notes : ''
  );

  // Inspection / Workshop movement state
  const availableTypeLabels = useMemo(() => {
    const base =
      movementTypes.length > 0
        ? movementTypes.map((m) => m.label)
        : DEFAULT_TRUCK_MOVEMENT_TYPE_SEED.map((m) => m.label);
    return Array.from(new Set(['PUSPAKOM', 'Workshop', ...base]));
  }, [movementTypes]);

  const sortedWorkshops = useMemo(() => sortWorkshopsAlphabetically(workshops), [workshops]);
  const puspakomTgLangsatWorkshop = useMemo(
    () => findPuspakomTgLangsatWorkshop(sortedWorkshops),
    [sortedWorkshops]
  );

  const initialMovType =
    editor.kind === 'inspection' && editor.editingMovement
      ? editor.editingMovement.movementType
      : 'PUSPAKOM';
  const initialIsPuspakom = isPuspakomMovementType(initialMovType);

  const [movDate, setMovDate] = useState<string>(
    editor.kind === 'inspection' && editor.editingMovement
      ? editor.editingMovement.date
      : editor.dateIso
  );
  const [movTime, setMovTime] = useState<string>(
    editor.kind === 'inspection' && editor.editingMovement ? editor.editingMovement.time : ''
  );
  const [movType, setMovType] = useState<string>(initialMovType);
  const [workshopId, setWorkshopId] = useState<string>(() => {
    if (initialIsPuspakom) return puspakomTgLangsatWorkshop?.id ?? '';
    if (editor.kind === 'inspection' && editor.editingMovement?.workshopId) {
      const ws = sortedWorkshops.find((w) => w.id === editor.editingMovement?.workshopId);
      if (ws && !isPuspakomTgLangsatWorkshop(ws)) return ws.id;
    }
    return '';
  });
  const [movLocation, setMovLocation] = useState<string>(() => {
    if (initialIsPuspakom) {
      return puspakomTgLangsatWorkshop
        ? puspakomTgLangsatWorkshop.location || puspakomTgLangsatWorkshop.name
        : PUSPAKOM_TG_LANGSAT_LABEL;
    }
    if (
      editor.kind === 'inspection' &&
      editor.editingMovement?.location &&
      !isPuspakomTgLangsatWorkshop({
        name: editor.editingMovement.location,
        location: editor.editingMovement.location,
      })
    ) {
      return editor.editingMovement.location;
    }
    return '';
  });
  const isMovPuspakom = isPuspakomMovementType(movType);
  const availableWorkshops = useMemo(
    () => getAvailableWorkshopsForMovementType(sortedWorkshops, movType),
    [sortedWorkshops, movType]
  );
  const [movOutcome, setMovOutcome] = useState<TruckMovementOutcome>(
    editor.kind === 'inspection' && editor.editingMovement
      ? editor.editingMovement.outcome
      : 'planned'
  );
  const [movNotes, setMovNotes] = useState<string>(
    editor.kind === 'inspection' && editor.editingMovement ? editor.editingMovement.notes : ''
  );

  const [busy, setBusy] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);

  const handleAssetTypeChange = (nextType: MovementAssetType) => {
    setAssetType(nextType);
    if (nextType === 'truck') setAssetId(trucks[0]?.id ?? '');
    else if (nextType === 'trailer') setAssetId(trailers[0]?.id ?? '');
    else setAssetId(tanks[0]?.id ?? '');
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!assetId) {
      setError(`Please select a ${assetType}.`);
      return;
    }
    setBusy(true);
    try {
      if (entryKind === 'maintenance') {
        if (!onSaveMaintenancePlan) {
          throw new Error('Maintenance saving is not enabled.');
        }
        await onSaveMaintenancePlan({
          id: editor.kind === 'maintenance' ? editor.editingPlan?.id : undefined,
          assetType,
          truckId: assetType === 'truck' ? assetId : '',
          trailerId: assetType === 'trailer' ? assetId : '',
          tankId: assetType === 'tank' ? assetId : '',
          startDate,
          endDate: endDate && endDate >= startDate ? endDate : startDate,
          reason: reason.trim() || 'Scheduled Service',
          status: 'scheduled',
          notes: maintNotes.trim(),
        });
      } else {
        if (!onSaveTruckMovement) {
          throw new Error('Inspection logging is not enabled.');
        }
        await onSaveTruckMovement({
          id: editor.kind === 'inspection' ? editor.editingMovement?.id : undefined,
          assetType,
          truckId: assetType === 'truck' ? assetId : '',
          trailerId: assetType === 'trailer' ? assetId : '',
          tankId: assetType === 'tank' ? assetId : '',
          workshopId,
          date: movDate,
          time: movTime.trim(),
          movementType: movType.trim() || 'PUSPAKOM',
          location: movLocation.trim(),
          outcome: movOutcome,
          linkedOrderRef:
            editor.kind === 'inspection' && editor.editingMovement
              ? editor.editingMovement.linkedOrderRef
              : '',
          notes: movNotes.trim(),
        });
      }
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save schedule entry.');
    } finally {
      setBusy(false);
    }
  };

  const handleCancelPlan = async () => {
    if (editor.kind !== 'maintenance' || !editor.editingPlan || !onCancelMaintenancePlan) return;
    setBusy(true);
    setError(null);
    try {
      await onCancelMaintenancePlan(editor.editingPlan.id);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not cancel maintenance plan.');
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteEntry = async () => {
    setBusy(true);
    setError(null);
    try {
      if (editor.kind === 'maintenance' && editor.editingPlan && onDeleteMaintenancePlan) {
        await onDeleteMaintenancePlan(editor.editingPlan.id);
      } else if (editor.kind === 'inspection' && editor.editingMovement && onDeleteTruckMovement) {
        await onDeleteTruckMovement(editor.editingMovement.id);
      }
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not delete entry.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[90] bg-slate-900/50 flex items-center justify-center p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="cal-sched-modal-title"
        className="bg-white border border-slate-200 rounded-2xl max-w-lg w-full shadow-xl overflow-hidden"
      >
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Wrench className="w-4 h-4 text-amber-700" />
            <h2 id="cal-sched-modal-title" className="text-base font-bold text-slate-900">
              {isEditingExisting
                ? entryKind === 'maintenance'
                  ? 'Edit Maintenance Window'
                  : 'Edit Inspection / Workshop Visit'
                : 'Schedule Maintenance or Inspection'}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="p-1.5 text-slate-500 hover:text-slate-900 rounded-lg hover:bg-slate-100"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={(e) => void handleSave(e)} className="p-5 space-y-4 text-xs">
          {!isEditingExisting && (
            <div className="grid grid-cols-2 gap-1.5 p-1 bg-slate-100 border border-slate-200 rounded-lg">
              <button
                type="button"
                disabled={!onSaveMaintenancePlan}
                onClick={() => setEntryKind('maintenance')}
                className={`py-2 px-3 rounded-md font-semibold transition-colors ${
                  entryKind === 'maintenance'
                    ? 'bg-slate-900 text-white'
                    : 'text-slate-700 hover:text-slate-900'
                }`}
              >
                Planned Maintenance
              </button>
              <button
                type="button"
                disabled={!onSaveTruckMovement}
                onClick={() => setEntryKind('inspection')}
                className={`py-2 px-3 rounded-md font-semibold transition-colors ${
                  entryKind === 'inspection'
                    ? 'bg-slate-900 text-white'
                    : 'text-slate-700 hover:text-slate-900'
                }`}
              >
                Inspection / Workshop
              </button>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label
                htmlFor="cal-sched-asset-type"
                className="block font-medium text-slate-700 mb-1"
              >
                Fleet Asset Type
              </label>
              <select
                id="cal-sched-asset-type"
                value={assetType}
                onChange={(e) => handleAssetTypeChange(e.target.value as MovementAssetType)}
                className="w-full px-2.5 py-2 bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#132a52]"
              >
                <option value="truck">Prime Mover / Truck</option>
                <option value="trailer">Trailer</option>
                <option value="tank">ISO Tank</option>
              </select>
            </div>

            <div className="sm:col-span-2">
              <label htmlFor="cal-sched-asset-id" className="block font-medium text-slate-700 mb-1">
                {assetType === 'truck'
                  ? 'Select Truck'
                  : assetType === 'trailer'
                  ? 'Select Trailer'
                  : 'Select Tank'}
              </label>
              <select
                id="cal-sched-asset-id"
                value={assetId}
                onChange={(e) => setAssetId(e.target.value)}
                required
                className="w-full px-2.5 py-2 bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#132a52]"
              >
                <option value="">Choose {assetType}...</option>
                {assetType === 'truck' &&
                  trucks.map((t) => {
                    const uc = getResolvedTruckUnitCode(t, vehicleExpiryRecords);
                    return (
                      <option key={t.id} value={t.id}>
                        {uc ? `${uc} · ` : ''}
                        {t.plateNumber} ({normalizeProductName(t.mainProduct)})
                      </option>
                    );
                  })}
                {assetType === 'trailer' &&
                  trailers.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.trailerCode} · {r.homeDepot}
                    </option>
                  ))}
                {assetType === 'tank' &&
                  tanks.map((k) => (
                    <option key={k.id} value={k.id}>
                      {k.tankCode} ({normalizeProductName(k.product)})
                    </option>
                  ))}
              </select>
            </div>
          </div>

          {entryKind === 'maintenance' ? (
            <>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label
                    htmlFor="cal-maint-start"
                    className="block font-medium text-slate-700 mb-1"
                  >
                    Start Date
                  </label>
                  <input
                    id="cal-maint-start"
                    type="date"
                    required
                    value={startDate}
                    onChange={(e) => {
                      setStartDate(e.target.value);
                      if (endDate < e.target.value) setEndDate(e.target.value);
                    }}
                    className="w-full px-2.5 py-2 font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#132a52]"
                  />
                </div>
                <div>
                  <label htmlFor="cal-maint-end" className="block font-medium text-slate-700 mb-1">
                    End Date
                  </label>
                  <input
                    id="cal-maint-end"
                    type="date"
                    required
                    value={endDate}
                    min={startDate}
                    onChange={(e) => setEndDate(e.target.value)}
                    className="w-full px-2.5 py-2 font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#132a52]"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="cal-maint-reason" className="block font-medium text-slate-700 mb-1">
                  Maintenance Reason
                </label>
                <div className="flex flex-wrap gap-1.5 mb-2">
                  {MAINTENANCE_REASON_PRESETS.map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => setReason(preset)}
                      className={`px-2 py-1 rounded border text-[11px] font-medium ${
                        reason === preset
                          ? 'bg-amber-100 border-amber-400 text-amber-950'
                          : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100'
                      }`}
                    >
                      {preset}
                    </button>
                  ))}
                </div>
                <input
                  id="cal-maint-reason"
                  type="text"
                  required
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  className="w-full px-2.5 py-2 bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#132a52]"
                />
              </div>

              <div>
                <label htmlFor="cal-maint-notes" className="block font-medium text-slate-700 mb-1">
                  Notes
                </label>
                <textarea
                  id="cal-maint-notes"
                  rows={2}
                  value={maintNotes}
                  onChange={(e) => setMaintNotes(e.target.value)}
                  className="w-full px-2.5 py-2 bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#132a52]"
                />
              </div>
            </>
          ) : (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label htmlFor="cal-insp-date" className="block font-medium text-slate-700 mb-1">
                    Date
                  </label>
                  <input
                    id="cal-insp-date"
                    type="date"
                    required
                    value={movDate}
                    onChange={(e) => setMovDate(e.target.value)}
                    className="w-full px-2.5 py-2 font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#132a52]"
                  />
                </div>
                {/puspakom|insp|jpj/i.test(movType) && (
                  <div>
                    <label htmlFor="cal-insp-time" className="block font-medium text-slate-700 mb-1">
                      Time Slot
                    </label>
                    <input
                      id="cal-insp-time"
                      type="time"
                      value={movTime}
                      onChange={(e) => setMovTime(e.target.value)}
                      className="w-full px-2.5 py-2 font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#132a52]"
                    />
                  </div>
                )}
                <div>
                  <label
                    htmlFor="cal-insp-outcome"
                    className="block font-medium text-slate-700 mb-1"
                  >
                    Status / Outcome
                  </label>
                  <select
                    id="cal-insp-outcome"
                    value={movOutcome}
                    onChange={(e) => setMovOutcome(e.target.value as TruckMovementOutcome)}
                    className="w-full px-2.5 py-2 bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#132a52]"
                  >
                    {TRUCK_MOVEMENT_OUTCOMES.map((out) => (
                      <option key={out} value={out}>
                        {TRUCK_MOVEMENT_OUTCOME_LABELS[out]}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label htmlFor="cal-insp-type" className="block font-medium text-slate-700 mb-1">
                    Inspection / Movement Type
                  </label>
                  <select
                    id="cal-insp-type"
                    value={availableTypeLabels.includes(movType) ? movType : '__custom__'}
                    onChange={(e) => {
                      const nextType = e.target.value;
                      if (nextType === '__custom__') return;
                      setMovType(nextType);
                      if (isPuspakomMovementType(nextType)) {
                        setWorkshopId(puspakomTgLangsatWorkshop?.id ?? '');
                        setMovLocation(
                          puspakomTgLangsatWorkshop
                            ? puspakomTgLangsatWorkshop.location || puspakomTgLangsatWorkshop.name
                            : PUSPAKOM_TG_LANGSAT_LABEL
                        );
                      } else {
                        const matched = sortedWorkshops.find((w) => w.id === workshopId);
                        if (
                          (matched && isPuspakomTgLangsatWorkshop(matched)) ||
                          isPuspakomTgLangsatWorkshop({ name: movLocation, location: movLocation })
                        ) {
                          setWorkshopId('');
                          setMovLocation('');
                        }
                      }
                    }}
                    className="w-full px-2.5 py-2 bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#132a52]"
                  >
                    {availableTypeLabels.map((lbl) => (
                      <option key={lbl} value={lbl}>
                        {lbl}
                      </option>
                    ))}
                    {!availableTypeLabels.includes(movType) && (
                      <option value="__custom__">{movType}</option>
                    )}
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="cal-insp-workshop"
                    className="block font-medium text-slate-700 mb-1"
                  >
                    Workshop / Centre
                  </label>
                  <select
                    id="cal-insp-workshop"
                    value={
                      isMovPuspakom
                        ? puspakomTgLangsatWorkshop?.id ?? '__puspakom_tg_langsat__'
                        : workshopId
                    }
                    disabled={isMovPuspakom}
                    onChange={(e) => {
                      if (isMovPuspakom) return;
                      const nextId = e.target.value;
                      setWorkshopId(nextId);
                      const matched = availableWorkshops.find((w) => w.id === nextId);
                      if (matched) {
                        setMovLocation(matched.location || matched.name);
                      }
                    }}
                    className="w-full px-2.5 py-2 bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#132a52] disabled:bg-slate-100 disabled:text-slate-600 disabled:cursor-not-allowed"
                  >
                    {isMovPuspakom ? (
                      <option value={puspakomTgLangsatWorkshop?.id ?? '__puspakom_tg_langsat__'}>
                        {puspakomTgLangsatWorkshop
                          ? `${puspakomTgLangsatWorkshop.name} ${
                              puspakomTgLangsatWorkshop.location
                                ? `(${puspakomTgLangsatWorkshop.location})`
                                : ''
                            }`.trim()
                          : PUSPAKOM_TG_LANGSAT_LABEL}
                      </option>
                    ) : (
                      <>
                        <option value="">None / Not specified</option>
                        {availableWorkshops.map((w) => (
                          <option key={w.id} value={w.id}>
                            {w.name} {w.location ? `(${w.location})` : ''}
                          </option>
                        ))}
                      </>
                    )}
                  </select>
                </div>
              </div>

              <div>
                <label
                  htmlFor="cal-insp-location"
                  className="block font-medium text-slate-700 mb-1"
                >
                  Location / Bay Details
                </label>
                <input
                  id="cal-insp-location"
                  type="text"
                  value={movLocation}
                  onChange={(e) => setMovLocation(e.target.value)}
                  className="w-full px-2.5 py-2 bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#132a52]"
                />
              </div>

              <div>
                <label htmlFor="cal-insp-notes" className="block font-medium text-slate-700 mb-1">
                  Notes
                </label>
                <textarea
                  id="cal-insp-notes"
                  rows={2}
                  value={movNotes}
                  onChange={(e) => setMovNotes(e.target.value)}
                  className="w-full px-2.5 py-2 bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#132a52]"
                />
              </div>
            </>
          )}

          {error && (
            <p className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
              {error}
            </p>
          )}

          <div className="pt-2 border-t border-slate-200 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              {isEditingExisting &&
                editor.kind === 'maintenance' &&
                onCancelMaintenancePlan && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleCancelPlan()}
                    className="px-3 py-1.5 font-medium text-amber-800 bg-amber-50 border border-amber-200 rounded-lg hover:bg-amber-100 disabled:opacity-50"
                  >
                    Cancel Plan
                  </button>
                )}
              {isEditingExisting &&
                ((editor.kind === 'maintenance' && onDeleteMaintenancePlan) ||
                  (editor.kind === 'inspection' && onDeleteTruckMovement)) && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleDeleteEntry()}
                    className="inline-flex items-center gap-1 px-3 py-1.5 font-medium text-red-700 bg-red-50 border border-red-200 rounded-lg hover:bg-red-100 disabled:opacity-50"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    Delete
                  </button>
                )}
            </div>

            <div className="flex items-center gap-2 ml-auto">
              <button
                type="button"
                onClick={onClose}
                className="px-3.5 py-2 font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50"
              >
                Close
              </button>
              <button
                type="submit"
                disabled={busy}
                className="px-4 py-2 font-semibold text-white bg-[#132a52] rounded-lg hover:bg-[#0e1f3d] disabled:opacity-50"
              >
                {busy
                  ? 'Saving...'
                  : entryKind === 'maintenance'
                  ? 'Save Maintenance'
                  : 'Save Inspection'}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
