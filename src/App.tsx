import React, { useMemo, useState } from 'react';
import {
  Compass,
  LogOut,
  Mail,
  Menu,
  PanelLeftClose,
  PanelLeftOpen,
  RefreshCw,
  ShieldAlert,
  Truck as TruckIcon,
} from 'lucide-react';
import { ErrorBoundary } from './components/ErrorBoundary';
import { ConfirmDeleteProvider } from './components/ConfirmDeleteModal';
import { Sidebar, type ActiveTab } from './components/Sidebar';
import { OrdersWorkspace } from './components/OrdersWorkspace';
import { PlanningCalendarView } from './components/PlanningCalendarView';
import { DayAvailabilityView } from './components/DayAvailabilityView';
import { DriversView } from './components/DriversView';
import { DriverDatabaseView } from './components/DriverDatabaseView';
import { SicCatalogView } from './components/SicCatalogView';
import { DriverTrainingView } from './components/DriverTrainingView';
import { HrLeaveView } from './components/HrLeaveView';
import { TrucksView } from './components/TrucksView';
import { TruckMovementsView } from './components/TruckMovementsView';
import { ProductsView } from './components/ProductsView';
import { TrailersView } from './components/TrailersView';
import { TanksView } from './components/TanksView';
import { CustomerSitesView } from './components/CustomerSitesView';
import { CollectionPointsView } from './components/CollectionPointsView';
import { CustomersView } from './components/CustomersView';
import { WorkshopsView } from './components/WorkshopsView';
import { TeamAccessView } from './components/TeamAccessView';
import { OrderFormModal } from './components/OrderFormModal';
import { AssignmentModal } from './components/AssignmentModal';
import { QuickStartGuide } from './components/QuickStartGuide';
import { useLogisticsStore } from './hooks/useLogisticsStore';
import {
  buildMergedVehicleExpiryRecords,
  countDriverComplianceAlerts,
  countVehicleExpiryAlerts,
  findDriverLeaveOnDate,
  getTodayISO,
} from './utils/dispatchEngine';
import {
  OWNER_ADMIN_EMAIL,
  type TransportOrder,
} from './types/logistics';

const TAB_TITLES: Record<ActiveTab, { breadcrumb: string; title: string; subtitle: string }> = {
  orders: {
    breadcrumb: 'Daily Operations / Orders Database',
    title: 'Orders Database',
    subtitle: 'Searchable record of all LTE customer orders, statuses, and assigned units. Plan and match loads on the Planning Calendar.',
  },
  calendar: {
    breadcrumb: 'Daily Operations / Planning Calendar',
    title: 'Dispatch Planning Calendar',
    subtitle: 'Filter scheduled orders by date, driver, truck, or product across daily, weekly, and monthly views.',
  },
  availability: {
    breadcrumb: 'Daily Operations / Day Availability',
    title: 'Inspect Day Availability',
    subtitle: 'Check free drivers, free trucks, scheduled service, and leave/MC status for any date.',
  },
  drivers: {
    breadcrumb: 'Drivers & HR / Driver Roster & SIC',
    title: 'Driver Roster & SIC',
    subtitle: 'Review main trucks, allowed products, customer SIC expiry dates, licenses, and terminal passes.',
  },
  driver_db: {
    breadcrumb: 'Drivers & HR / Driver Database',
    title: 'Driver Database',
    subtitle: 'Create drivers with core details, then manage HR/contact, License/GDL/passes, and SIC records.',
  },
  sic_catalog: {
    breadcrumb: 'Drivers & HR / SIC Trainings',
    title: 'SIC Trainings Catalog & Date Editor',
    subtitle: 'Add custom SIC trainings (expiry or attendance based) and edit driver SIC dates directly.',
  },
  driver_training: {
    breadcrumb: 'Drivers & HR / Driver Training',
    title: 'Driver Training Bookings',
    subtitle: 'Book drivers and trucks for training or renewals without blocking quick delivery dispatch.',
  },
  hr: {
    breadcrumb: 'Drivers & HR / HR & Leave / MC',
    title: 'HR Driver Leave & Medical Certificates',
    subtitle: 'Track yearly Annual Leave & MC balances, allow extra leave days, and prevent leave-day conflicts.',
  },
  trucks: {
    breadcrumb: 'Fleet & Products / Prime Movers',
    title: 'Prime Movers & Scheduled Maintenance',
    subtitle: 'Manage prime movers, main products, Senai / Pasir Gudang depots, diesel cards, expiry dates, and advance maintenance windows.',
  },
  truck_movements: {
    breadcrumb: 'Fleet & Products / Fleet Movements',
    title: 'Fleet Movements & Inspection Log',
    subtitle: 'Track truck, trailer, and tank movements, workshop visits, PUSPAKOM inspections, and pass or fail outcomes.',
  },
  trailers: {
    breadcrumb: 'Fleet & Products / Trailers',
    title: 'Trailers & Main Truck Couples',
    subtitle: 'Assign each trailer its main truck couple and track trailer availability by depot.',
  },
  tanks: {
    breadcrumb: 'Fleet & Products / Tanks',
    title: 'Tanks & Trailer Placement',
    subtitle: 'Track tank capacity in liters, SG payload tonnage, product, inspection expiry, and trailer placement.',
  },
  products: {
    breadcrumb: 'Fleet & Products / Products',
    title: 'Products',
    subtitle: 'Add new products anytime and edit chemical names, badge colors, formulas, SG, and handling rules.',
  },
  collection_points: {
    breadcrumb: 'Locations & Permits / Pickup Locations',
    title: 'Pickup Locations & Entry Passes',
    subtitle: 'Add, edit, or delete loading terminals and enforce CCM Entry Pass or Jurong Island Pass rules.',
  },
  customers: {
    breadcrumb: 'Locations & Permits / Customers',
    title: 'Customers Directory',
    subtitle: 'Manage customer companies, contacts, and billing profiles selected on transport orders.',
  },
  sites: {
    breadcrumb: 'Locations & Permits / Delivery Sites',
    title: 'Delivery Sites',
    subtitle: 'Configure delivery sites by area (Tuas, Jurong Island, Pasir Gudang, Klang, etc.) and SIC rules.',
  },
  workshops: {
    breadcrumb: 'Locations & Permits / Workshop',
    title: 'Workshops',
    subtitle: 'Add, edit, and delete workshops (name, location, and address) selectable when logging fleet movements.',
  },
  team_access: {
    breadcrumb: 'Administration / Team Access',
    title: 'Owner Team Access Control',
    subtitle: 'Create team member logins with email, staff name, and password, and control workspace roles.',
  },
};

interface LoginCardProps {
  authError: string | null;
  onSignIn: (email: string, password: string, rememberMe: boolean) => Promise<boolean>;
}

function LoginCard({ authError, onSignIn }: LoginCardProps) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [rememberMe, setRememberMe] = useState(true);
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      await onSignIn(email, password, rememberMe);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 flex items-center justify-center p-4">
      <div className="bg-white border border-slate-200 rounded-2xl p-6 sm:p-8 max-w-sm w-full space-y-6 shadow-sm">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-[#132a52] text-white flex items-center justify-center shrink-0">
            <TruckIcon className="w-5 h-5" />
          </div>
          <h1 className="text-lg font-bold text-slate-900 tracking-tight">
            SPC Dispatch Schedule
          </h1>
        </div>

        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
          <div>
            <label htmlFor="login-email" className="block text-xs font-medium text-slate-700 mb-1">
              Email
            </label>
            <input
              id="login-email"
              type="email"
              autoComplete="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#132a52]"
            />
          </div>

          <div>
            <label
              htmlFor="login-password"
              className="block text-xs font-medium text-slate-700 mb-1"
            >
              Password
            </label>
            <input
              id="login-password"
              type="password"
              autoComplete="current-password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#132a52]"
            />
          </div>

          <div className="flex items-center text-xs">
            <label className="inline-flex items-center gap-2 text-slate-600 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={rememberMe}
                onChange={(e) => setRememberMe(e.target.checked)}
                className="rounded border-slate-300 text-[#132a52] accent-[#132a52] focus:ring-[#132a52]"
              />
              <span>Remember me</span>
            </label>
          </div>

          {authError && (
            <p className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
              {authError}
            </p>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="w-full px-4 py-2.5 text-sm font-semibold text-white bg-[#132a52] rounded-lg hover:bg-[#0e1f3d] disabled:opacity-50 transition-colors"
          >
            {submitting ? 'Please wait...' : 'Sign In'}
          </button>
        </form>
      </div>
    </div>
  );
}

function DispatchShell() {
  const store = useLogisticsStore();
  const [activeTab, setActiveTab] = useState<ActiveTab>('calendar');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState<boolean>(() => {
    try {
      return localStorage.getItem('spc_sidebar_collapsed') === '1';
    } catch {
      return false;
    }
  });
  const [orderModalOpen, setOrderModalOpen] = useState(false);
  const [editingOrder, setEditingOrder] = useState<TransportOrder | null>(null);
  const [copyFromOrder, setCopyFromOrder] = useState<TransportOrder | null>(null);
  const [initialOrderDate, setInitialOrderDate] = useState<string | undefined>(undefined);
  const [initialOrderProduct, setInitialOrderProduct] = useState<string | undefined>(undefined);
  const [initialOrderDriverId, setInitialOrderDriverId] = useState<string | undefined>(undefined);
  const [initialOrderTruckId, setInitialOrderTruckId] = useState<string | undefined>(undefined);
  const [availabilityDate, setAvailabilityDate] = useState<string>(() => getTodayISO());
  const [matchingOrderId, setMatchingOrderId] = useState<string | null>(null);
  const [preferredUnitByOrderId, setPreferredUnitByOrderId] = useState<
    Record<string, { truckId?: string; driverId?: string }>
  >({});
  const [showQuickStart, setShowQuickStart] = useState<boolean>(false);
  const [verifyNotice, setVerifyNotice] = useState<string | null>(null);
  const [verifyBusy, setVerifyBusy] = useState(false);

  const toggleSidebarCollapsed = () => {
    setSidebarCollapsed((prev) => {
      const next = !prev;
      try {
        localStorage.setItem('spc_sidebar_collapsed', next ? '1' : '0');
      } catch {
        // Ignore storage errors
      }
      return next;
    });
  };

  const openNewOrderModal = (
    dateIso?: string,
    defaults?: {
      defaultProduct?: string;
      driverId?: string;
      truckId?: string;
    }
  ) => {
    setEditingOrder(null);
    setCopyFromOrder(null);
    setInitialOrderDate(dateIso);
    setInitialOrderProduct(defaults?.defaultProduct);
    setInitialOrderDriverId(defaults?.driverId);
    setInitialOrderTruckId(defaults?.truckId);
    setOrderModalOpen(true);
  };

  const openEditOrderModal = (order: TransportOrder) => {
    setEditingOrder(order);
    setCopyFromOrder(null);
    setInitialOrderDate(undefined);
    setInitialOrderProduct(undefined);
    setInitialOrderDriverId(undefined);
    setInitialOrderTruckId(undefined);
    setOrderModalOpen(true);
  };

  const openCopyOrderModal = (order: TransportOrder) => {
    setEditingOrder(null);
    setCopyFromOrder(order);
    setInitialOrderDate(undefined);
    setInitialOrderProduct(undefined);
    setInitialOrderDriverId(undefined);
    setInitialOrderTruckId(undefined);
    setOrderModalOpen(true);
  };

  const unassignedCount = useMemo(
    () => store.orders.filter((o) => o.status === 'unassigned').length,
    [store.orders]
  );

  const todayIso = useMemo(() => getTodayISO(), []);

  const complianceSummary = useMemo(() => {
    let count = 0;
    let hasRed = false;
    for (const d of store.drivers) {
      const counts = countDriverComplianceAlerts(d, todayIso, store.sicCatalog);
      if (counts.expiredCount > 0 || counts.expiringSoonCount > 0) {
        count += 1;
      }
      if (counts.redCount > 0) {
        hasRed = true;
      }
    }
    return { count, hasRed };
  }, [store.drivers, todayIso, store.sicCatalog]);

  const offTodayCount = useMemo(() => {
    const todayIso = getTodayISO();
    return store.drivers.filter((d) =>
      Boolean(findDriverLeaveOnDate(d.id, todayIso, store.driverLeaves))
    ).length;
  }, [store.drivers, store.driverLeaves]);

  const mergedExpiryRecords = useMemo(
    () =>
      buildMergedVehicleExpiryRecords(
        store.trucks,
        store.trailers,
        store.vehicleExpiryRecords
      ),
    [store.trucks, store.trailers, store.vehicleExpiryRecords]
  );

  const truckExpirySummary = useMemo(
    () => countVehicleExpiryAlerts(mergedExpiryRecords, todayIso),
    [mergedExpiryRecords, todayIso]
  );

  const matchingOrder = useMemo(
    () => (matchingOrderId ? store.orders.find((o) => o.id === matchingOrderId) ?? null : null),
    [matchingOrderId, store.orders]
  );

  const currentUserEmail = store.user?.email || '';
  const currentAuthorizedProfile = useMemo(
    () =>
      store.authorizedUsers.find(
        (u) => u.email.toLowerCase() === currentUserEmail.toLowerCase()
      ),
    [store.authorizedUsers, currentUserEmail]
  );
  const currentUsername =
    currentAuthorizedProfile?.displayName?.trim() ||
    store.user?.displayName?.trim() ||
    (currentUserEmail ? currentUserEmail.split('@')[0] : '') ||
    (store.currentUserRole ? store.currentUserRole : 'User');

  const showCloudSeedButton =
    store.isCloudMode &&
    !store.loadingData &&
    store.drivers.length === 0 &&
    store.trucks.length === 0 &&
    store.orders.length === 0;

  if (store.authorizationStatus === 'checking') {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
        <div className="bg-white border border-slate-200 rounded-2xl p-8 max-w-sm w-full text-center space-y-3 shadow-xs">
          <div className="w-10 h-10 rounded-xl bg-[#132a52] text-white flex items-center justify-center mx-auto">
            <TruckIcon className="w-5 h-5" />
          </div>
          <h1 className="text-base font-semibold text-slate-900">SPC Dispatch Schedule</h1>
          <p className="text-xs text-slate-500">Verifying access...</p>
        </div>
      </div>
    );
  }

  if (store.authorizationStatus === 'unauthenticated') {
    return (
      <LoginCard
        authError={store.authError}
        onSignIn={store.signInWithEmail}
      />
    );
  }

  if (store.authorizationStatus !== 'authorized') {
    const isUnverified = store.authorizationStatus === 'unverified_email';

    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-4">
        <div className="bg-white border border-slate-200 rounded-2xl p-6 sm:p-8 max-w-md w-full space-y-5 shadow-sm">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-[#132a52] text-white flex items-center justify-center shrink-0">
              <TruckIcon className="w-5 h-5" />
            </div>
            <h1 className="text-lg font-bold text-slate-900 tracking-tight">
              SPC Dispatch Schedule
            </h1>
          </div>

          {isUnverified ? (
            <div className="space-y-4">
              <div className="p-4 bg-amber-50 border border-amber-200 rounded-xl text-xs text-amber-900 space-y-1.5">
                <div className="font-semibold">Email Verification Required</div>
                <p className="leading-relaxed">
                  Please verify <strong className="font-mono">{store.user?.email}</strong> using the
                  link sent to your inbox, then click Refresh below.
                </p>
              </div>

              {verifyNotice && (
                <p className="text-xs text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg px-3 py-2">
                  {verifyNotice}
                </p>
              )}

              <div className="flex flex-col gap-2">
                <button
                  type="button"
                  disabled={verifyBusy}
                  onClick={() => {
                    setVerifyNotice(null);
                    setVerifyBusy(true);
                    void store
                      .refreshAuthUser()
                      .then((verified) => {
                        if (!verified) {
                          setVerifyNotice('Still not verified yet. Open the email link and try again.');
                        }
                      })
                      .finally(() => setVerifyBusy(false));
                  }}
                  className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-[#132a52] rounded-lg hover:bg-[#0e1f3d] disabled:opacity-50"
                >
                  <RefreshCw className="w-4 h-4" />
                  I&apos;ve Verified — Refresh
                </button>
                <button
                  type="button"
                  disabled={verifyBusy}
                  onClick={() => {
                    setVerifyNotice(null);
                    setVerifyBusy(true);
                    void store
                      .resendVerificationEmail()
                      .then((ok) => {
                        if (ok) setVerifyNotice('Verification email sent again.');
                      })
                      .finally(() => setVerifyBusy(false));
                  }}
                  className="w-full inline-flex items-center justify-center gap-2 px-4 py-2 text-sm font-medium text-[#132a52] bg-[#e8eef7] border border-[#c5d3e8] rounded-lg hover:bg-[#d6e1f2] disabled:opacity-50"
                >
                  <Mail className="w-4 h-4" />
                  Resend Verification Email
                </button>
                <button
                  type="button"
                  onClick={() => void store.signOutUser()}
                  className="w-full inline-flex items-center justify-center gap-2 px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50"
                >
                  <LogOut className="w-4 h-4" />
                  Sign Out
                </button>
              </div>
            </div>
          ) : (
            <div className="space-y-4">
              <div className="p-4 bg-red-50 border border-red-200 rounded-xl space-y-2">
                <div className="flex items-center gap-2 text-sm font-semibold text-red-900">
                  <ShieldAlert className="w-4 h-4 shrink-0" />
                  <span>Access Restricted</span>
                </div>
                <p className="text-xs text-red-800 leading-relaxed">
                  <strong className="font-mono">{store.user?.email || 'This account'}</strong> is
                  not authorized. Contact{' '}
                  <span className="font-mono">{OWNER_ADMIN_EMAIL}</span> to grant access.
                </p>
              </div>

              <button
                type="button"
                onClick={() => void store.signOutUser()}
                className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-medium text-slate-800 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors"
              >
                <LogOut className="w-4 h-4" />
                Sign Out
              </button>
            </div>
          )}

          {store.authError && (
            <p className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
              {store.authError}
            </p>
          )}
        </div>
      </div>
    );
  }

  const effectiveTab: ActiveTab =
    activeTab === 'team_access' && !store.isOwnerAdmin ? 'calendar' : activeTab;
  const headerMeta = TAB_TITLES[effectiveTab];

  const handleOrderSaved = async (
    data: Parameters<typeof store.createOrder>[0] & { id?: string },
    autoOpenMatch: boolean
  ) => {
    let targetId = data.id;
    if (data.id) {
      await store.updateOrder(data.id, data);
    } else {
      const created = await store.createOrder(data);
      targetId = created?.id;
      if (targetId && (initialOrderTruckId || initialOrderDriverId)) {
        const createdOrderId = targetId;
        setPreferredUnitByOrderId((prev) => ({
          ...prev,
          [createdOrderId]: {
            truckId: initialOrderTruckId,
            driverId: initialOrderDriverId,
          },
        }));
      }
    }
    if (autoOpenMatch && targetId) {
      setMatchingOrderId(targetId);
    }
  };

  const handleCancelOrderWithReason = async (order: TransportOrder, reason: string) => {
    const cleanReason = reason.trim();
    const existingNotes = (order.notes || '').trim();
    const nextNotes = cleanReason
      ? existingNotes
        ? `${existingNotes}\n[Cancelled: ${cleanReason}]`
        : `[Cancelled: ${cleanReason}]`
      : existingNotes;
    if (cleanReason) {
      await store.updateOrder(order.id, {
        lteNumber: order.lteNumber,
        soNumber: order.soNumber,
        customerId: order.customerId,
        customerName: order.customerName,
        pickupLocation: order.pickupLocation,
        stops: order.stops,
        cargoType: order.cargoType,
        cargoText: order.cargoText,
        collectionDate: order.collectionDate || order.deliveryDate,
        deliveryDate: order.deliveryDate,
        notes: nextNotes,
      });
    }
    await store.updateOrderStatus(order.id, 'cancelled');
  };


  return (
    <div className="min-h-dvh flex bg-slate-50 text-slate-900 overflow-x-clip">
      <Sidebar
        activeTab={effectiveTab}
        onSelectTab={setActiveTab}
        unassignedCount={unassignedCount}
        complianceAlertCount={complianceSummary.count}
        complianceAlertTone={complianceSummary.hasRed ? 'red' : 'yellow'}
        truckExpiryAlertCount={truckExpirySummary.totalCount}
        truckExpiryAlertTone={truckExpirySummary.redCount > 0 ? 'red' : 'yellow'}
        offTodayCount={offTodayCount}
        isOwnerAdmin={store.isOwnerAdmin}
        authorizedUserCount={store.authorizedUsers.filter((u) => u.status === 'active').length}
        mobileOpen={mobileMenuOpen}
        onCloseMobile={() => setMobileMenuOpen(false)}
        collapsed={sidebarCollapsed}
      />

      <div className="flex-1 flex flex-col min-w-0">
        <header className="sticky top-0 z-30 h-14 sm:h-16 bg-white border-b border-slate-200 px-3 sm:px-6 flex items-center justify-between gap-2 sm:gap-4 shrink-0">
          <div className="flex items-center gap-2 sm:gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open navigation menu"
              className="lg:hidden p-2 text-slate-600 hover:text-slate-900 rounded-lg border border-slate-200 shrink-0"
            >
              <Menu className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={toggleSidebarCollapsed}
              aria-label={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
              title={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
              className="hidden lg:inline-flex p-2 text-slate-600 hover:text-slate-900 rounded-lg border border-slate-200 hover:bg-slate-50 shrink-0"
            >
              {sidebarCollapsed ? (
                <PanelLeftOpen className="w-4 h-4" />
              ) : (
                <PanelLeftClose className="w-4 h-4" />
              )}
            </button>
            <span className="text-xs sm:text-sm font-medium text-slate-600 truncate">
              {headerMeta.breadcrumb}
            </span>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-3 shrink-0 min-w-0">
            <button
              type="button"
              onClick={() => setShowQuickStart((prev) => !prev)}
              aria-pressed={showQuickStart}
              aria-label="Workflow Guide"
              className={`inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 sm:py-2 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 ${
                showQuickStart
                  ? 'bg-[#e8eef7] text-[#132a52] border-[#c5d3e8]'
                  : 'text-slate-700 bg-white border-slate-200 hover:bg-slate-50'
              }`}
            >
              <Compass className="w-3.5 h-3.5 text-[#132a52]" />
              <span className="sm:hidden">Guide</span>
              <span className="hidden sm:inline">Workflow Guide</span>
            </button>

            <span
              className="hidden md:inline text-xs text-slate-600 truncate max-w-[300px] lg:max-w-[360px]"
              title={currentUserEmail ? `${currentUserEmail} (${currentUsername})` : currentUsername}
            >
              Login as:{' '}
              <span className="font-medium text-slate-900">
                {currentUserEmail || 'local'} ({currentUsername})
              </span>
            </span>

            <button
              type="button"
              onClick={() => void store.signOutUser()}
              aria-label="Sign out"
              className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 sm:py-2 text-xs sm:text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-100 hover:text-slate-900 transition-colors whitespace-nowrap shrink-0"
            >
              <LogOut className="w-4 h-4" />
              <span className="hidden sm:inline">Sign Out</span>
            </button>
          </div>
        </header>

        <main
          className={`flex-1 min-w-0 max-w-full 2xl:max-w-[1840px] w-full mx-auto ${
            effectiveTab === 'calendar'
              ? 'px-2.5 py-2.5 sm:px-4 sm:py-3 lg:px-5 lg:py-3 space-y-2.5'
              : 'px-3 py-4 sm:p-5 lg:p-6 space-y-4 sm:space-y-5'
          }`}
        >
          <div className="flex flex-wrap items-start justify-between gap-2.5">
            <div className="min-w-0">
              <h1
                className={
                  effectiveTab === 'calendar'
                    ? 'text-base sm:text-xl font-bold tracking-tight text-slate-900 leading-tight'
                    : 'text-lg sm:text-2xl font-bold tracking-tight text-slate-900'
                }
              >
                {headerMeta.title}
              </h1>
              <p
                className={
                  effectiveTab === 'calendar'
                    ? 'text-xs text-slate-500 mt-0.5'
                    : 'text-xs sm:text-sm text-slate-500 mt-1'
                }
              >
                {headerMeta.subtitle}
              </p>
            </div>
            {showCloudSeedButton && store.isOwnerAdmin && (
              <button
                type="button"
                onClick={() => void store.seedCloudSampleFleet()}
                className="inline-flex items-center gap-2 px-3 py-2 text-xs font-medium text-[#132a52] bg-[#e8eef7] border border-[#c5d3e8] rounded-lg hover:bg-[#d6e1f2] transition-colors whitespace-nowrap shrink-0"
              >
                Load Sample Fleet
              </button>
            )}
          </div>

          {showQuickStart && !store.loadingData && (
            <QuickStartGuide
              collectionPointCount={store.collectionPoints.length}
              customerCount={store.customers.length}
              siteCount={store.sites.length}
              truckCount={store.trucks.length}
              tankCount={store.tanks.length}
              driverCount={store.drivers.length}
              orderCount={store.orders.length}
              unassignedCount={unassignedCount}
              onNavigateTab={(tab) => setActiveTab(tab)}
              onOpenNewOrder={() => openNewOrderModal()}
              onDismiss={() => setShowQuickStart(false)}
            />
          )}

          {store.loadingData ? (
            <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
              <div className="h-5 w-48 bg-slate-200 rounded animate-pulse" />
              <div className="h-10 w-full bg-slate-100 rounded animate-pulse" />
              <div className="h-10 w-full bg-slate-100 rounded animate-pulse" />
              <div className="h-10 w-full bg-slate-100 rounded animate-pulse" />
            </div>
          ) : (
            <>
              {effectiveTab === 'orders' && (
                <OrdersWorkspace
                  orders={store.orders}
                  products={store.products}
                  drivers={store.drivers}
                  trucks={store.trucks}
                  trailers={store.trailers}
                  tanks={store.tanks}
                  onOpenNewOrder={() => openNewOrderModal()}
                  onEditOrder={openEditOrderModal}
                  onCopyOrder={openCopyOrderModal}
                  onUpdateStatus={store.updateOrderStatus}
                  onCancelOrderWithReason={handleCancelOrderWithReason}
                  onReactivateOrder={store.reactivateOrder}
                  onDeleteOrder={store.deleteOrder}
                />
              )}
              {effectiveTab === 'calendar' && (
                <PlanningCalendarView
                  orders={store.orders}
                  drivers={store.drivers}
                  trucks={store.trucks}
                  trailers={store.trailers}
                  tanks={store.tanks}
                  sites={store.sites}
                  collectionPoints={store.collectionPoints}
                  driverLeaves={store.driverLeaves}
                  maintenancePlans={store.maintenancePlans}
                  trainingBookings={store.driverTrainingBookings}
                  truckMovements={store.truckMovements}
                  truckMovementTypes={store.truckMovementTypes}
                  workshops={store.workshops}
                  sicCatalog={store.sicCatalog}
                  vehicleExpiryRecords={store.vehicleExpiryRecords}
                  products={store.products}
                  onOpenNewOrderForDate={(dateIso, defaults) =>
                    openNewOrderModal(dateIso, defaults)
                  }
                  onEditOrder={openEditOrderModal}
                  onCopyOrder={openCopyOrderModal}
                  onOpenMatchModal={(order: TransportOrder) => setMatchingOrderId(order.id)}
                  onOpenAvailabilityForDate={(dateIso) => {
                    setAvailabilityDate(dateIso);
                    setActiveTab('availability');
                  }}
                  onSwapOrders={store.swapOrderAssignments}
                  onMoveOrder={store.moveOrderAssignment}
                  onClearAssignment={store.clearOrderAssignment}
                  onUpdateOrderStatus={store.updateOrderStatus}
                  onCancelOrderWithReason={handleCancelOrderWithReason}
                  onDeleteOrder={store.deleteOrder}
                  onReactivateOrder={store.reactivateOrder}
                  onSaveMaintenancePlan={store.saveMaintenancePlan}
                  onCancelMaintenancePlan={store.cancelMaintenancePlan}
                  onDeleteMaintenancePlan={store.deleteMaintenancePlan}
                  onSaveTruckMovement={store.saveTruckMovement}
                  onDeleteTruckMovement={store.deleteTruckMovement}
                />
              )}
              {effectiveTab === 'availability' && (
                <DayAvailabilityView
                  selectedDate={availabilityDate}
                  onChangeDate={setAvailabilityDate}
                  orders={store.orders}
                  drivers={store.drivers}
                  driverLeaves={store.driverLeaves}
                  trainingBookings={store.driverTrainingBookings}
                  trucks={store.trucks}
                  trailers={store.trailers}
                  tanks={store.tanks}
                  maintenancePlans={store.maintenancePlans}
                  truckMovements={store.truckMovements}
                  vehicleExpiryRecords={store.vehicleExpiryRecords}
                  products={store.products}
                  onOpenNewOrderForDate={(dateIso) => openNewOrderModal(dateIso)}
                />
              )}
              {effectiveTab === 'drivers' && (
                <DriversView
                  drivers={store.drivers}
                  trucks={store.trucks}
                  driverLeaves={store.driverLeaves}
                  products={store.products}
                  sicCatalog={store.sicCatalog}
                  onSaveDriver={store.saveDriver}
                  onSaveDriverSic={store.saveDriverSicRecord}
                  onSaveDriverLicense={store.saveDriverLicenseRecord}
                  onDeleteDriver={store.deleteDriver}
                  isAdmin={store.currentUserRole === 'admin'}
                />
              )}
              {effectiveTab === 'driver_db' && (
                <DriverDatabaseView
                  drivers={store.drivers}
                  trucks={store.trucks}
                  products={store.products}
                  sicCatalog={store.sicCatalog}
                  onSaveDriver={store.saveDriver}
                  onSaveDriverSic={store.saveDriverSicRecord}
                  onSaveDriverLicense={store.saveDriverLicenseRecord}
                  onDeleteDriver={store.deleteDriver}
                  isAdmin={store.currentUserRole === 'admin'}
                />
              )}
              {effectiveTab === 'sic_catalog' && (
                <SicCatalogView
                  sicCatalog={store.sicCatalog}
                  sicTrainings={store.sicTrainings}
                  drivers={store.drivers}
                  trucks={store.trucks}
                  vehicleExpiryRecords={store.vehicleExpiryRecords}
                  onSaveSicTraining={store.saveSicTraining}
                  onDeleteSicTraining={store.deleteSicTraining}
                  onSaveDriverSicRecord={store.saveDriverSicRecord}
                />
              )}
              {effectiveTab === 'driver_training' && (
                <DriverTrainingView
                  bookings={store.driverTrainingBookings}
                  drivers={store.drivers}
                  trucks={store.trucks}
                  vehicleExpiryRecords={store.vehicleExpiryRecords}
                  sicCatalog={store.sicCatalog}
                  onSaveBooking={store.saveDriverTrainingBooking}
                  onDeleteBooking={store.deleteDriverTrainingBooking}
                />
              )}
              {effectiveTab === 'hr' && (
                <HrLeaveView
                  drivers={store.drivers}
                  trucks={store.trucks}
                  vehicleExpiryRecords={store.vehicleExpiryRecords}
                  driverLeaves={store.driverLeaves}
                  onSaveLeave={store.saveDriverLeave}
                  onDeleteLeave={store.deleteDriverLeave}
                  onSaveDriver={store.saveDriver}
                />
              )}
              {effectiveTab === 'trucks' && (
                <TrucksView
                  trucks={store.trucks}
                  trailers={store.trailers}
                  drivers={store.drivers}
                  maintenancePlans={store.maintenancePlans}
                  dieselCards={store.dieselCards}
                  vehicleExpiryRecords={store.vehicleExpiryRecords}
                  products={store.products}
                  onSaveTruck={store.saveTruck}
                  onDeleteTruck={store.deleteTruck}
                  onSaveDieselCard={store.saveDieselCard}
                  onDeleteDieselCard={store.deleteDieselCard}
                  onSeedDieselCards={store.seedDieselCards}
                  onSaveVehicleExpiryRecord={store.saveVehicleExpiryRecord}
                  onDeleteVehicleExpiryRecord={store.deleteVehicleExpiryRecord}
                  onSeedVehicleExpiryRecords={store.seedVehicleExpiryRecords}
                  isAdmin={store.currentUserRole === 'admin'}
                />
              )}
              {effectiveTab === 'truck_movements' && (
                <TruckMovementsView
                  trucks={store.trucks}
                  trailers={store.trailers}
                  tanks={store.tanks}
                  workshops={store.workshops}
                  movementTypes={store.truckMovementTypes}
                  movements={store.truckMovements}
                  onSaveMovementType={store.saveTruckMovementType}
                  onDeleteMovementType={store.deleteTruckMovementType}
                  onSaveMovement={store.saveTruckMovement}
                  onDeleteMovement={store.deleteTruckMovement}
                  isAdmin={store.currentUserRole === 'admin'}
                />
              )}
              {effectiveTab === 'products' && (
                <ProductsView
                  products={store.products}
                  tanks={store.tanks}
                  onSaveProduct={store.saveProduct}
                  onDeleteProduct={store.deleteProduct}
                  isAdmin={store.currentUserRole === 'admin'}
                />
              )}
              {effectiveTab === 'trailers' && (
                <TrailersView
                  trailers={store.trailers}
                  trucks={store.trucks}
                  products={store.products}
                  maintenancePlans={store.maintenancePlans}
                  onSaveTrailer={store.saveTrailer}
                  onDeleteTrailer={store.deleteTrailer}
                  isAdmin={store.currentUserRole === 'admin'}
                />
              )}
              {effectiveTab === 'tanks' && (
                <TanksView
                  tanks={store.tanks}
                  trailers={store.trailers}
                  products={store.products}
                  maintenancePlans={store.maintenancePlans}
                  onSaveTank={store.saveTank}
                  onDeleteTank={store.deleteTank}
                  isAdmin={store.currentUserRole === 'admin'}
                />
              )}
              {effectiveTab === 'customers' && (
                <CustomersView
                  customers={store.customers}
                  onSaveCustomer={store.saveCustomer}
                  onDeleteCustomer={store.deleteCustomer}
                  isAdmin={store.currentUserRole === 'admin'}
                />
              )}
              {effectiveTab === 'sites' && (
                <CustomerSitesView
                  sites={store.sites}
                  sicCatalog={store.sicCatalog}
                  deliveryAreas={store.deliveryAreas}
                  products={store.products}
                  onSaveSite={store.saveSite}
                  onDeleteSite={store.deleteSite}
                  onSaveArea={store.saveDeliveryArea}
                  onDeleteArea={store.deleteDeliveryArea}
                  isAdmin={store.currentUserRole === 'admin'}
                />
              )}
              {effectiveTab === 'collection_points' && (
                <CollectionPointsView
                  collectionPoints={store.collectionPoints}
                  sicCatalog={store.sicCatalog}
                  deliveryAreas={store.deliveryAreas}
                  products={store.products}
                  onSaveCollectionPoint={store.saveCollectionPoint}
                  onDeleteCollectionPoint={store.deleteCollectionPoint}
                  isAdmin={store.currentUserRole === 'admin'}
                />
              )}
              {effectiveTab === 'workshops' && (
                <WorkshopsView
                  workshops={store.workshops}
                  onSaveWorkshop={store.saveWorkshop}
                  onDeleteWorkshop={store.deleteWorkshop}
                />
              )}
              {effectiveTab === 'team_access' && store.isOwnerAdmin && (
                <TeamAccessView
                  isOwner={store.isOwnerAdmin}
                  authorizedUsers={store.authorizedUsers}
                  currentUserEmail={store.user?.email ?? ''}
                  currentUserRole={store.currentUserRole}
                  onSaveAuthorizedUser={store.saveAuthorizedUser}
                  onUpdateOwnPassword={store.updateOwnPassword}
                  onToggleStatus={store.toggleAuthorizedUserStatus}
                  onDeleteUser={store.deleteAuthorizedUser}
                />
              )}
            </>
          )}
        </main>
      </div>

      <OrderFormModal
        open={orderModalOpen}
        editingOrder={editingOrder}
        copyFromOrder={copyFromOrder}
        customers={store.customers}
        sites={store.sites}
        collectionPoints={store.collectionPoints}
        deliveryAreas={store.deliveryAreas}
        products={store.products}
        existingOrders={store.orders}
        initialDeliveryDate={initialOrderDate}
        initialProduct={initialOrderProduct}
        initialDriverId={initialOrderDriverId}
        initialTruckId={initialOrderTruckId}
        onClose={() => {
          setOrderModalOpen(false);
          setEditingOrder(null);
          setCopyFromOrder(null);
          setInitialOrderDate(undefined);
          setInitialOrderProduct(undefined);
          setInitialOrderDriverId(undefined);
          setInitialOrderTruckId(undefined);
        }}
        onSubmit={handleOrderSaved}
        onReactivateOrder={store.reactivateOrder}
      />

      <AssignmentModal
        order={matchingOrder}
        preferredTruckId={matchingOrder ? preferredUnitByOrderId[matchingOrder.id]?.truckId : undefined}
        preferredDriverId={matchingOrder ? preferredUnitByOrderId[matchingOrder.id]?.driverId : undefined}
        sites={store.sites}
        collectionPoints={store.collectionPoints}
        products={store.products}
        drivers={store.drivers}
        driverLeaves={store.driverLeaves}
        trainingBookings={store.driverTrainingBookings}
        sicCatalog={store.sicCatalog}
        trucks={store.trucks}
        vehicleExpiryRecords={store.vehicleExpiryRecords}
        maintenancePlans={store.maintenancePlans}
        truckMovements={store.truckMovements}
        workshops={store.workshops}
        trailers={store.trailers}
        tanks={store.tanks}
        allOrders={store.orders}
        onClose={() => setMatchingOrderId(null)}
        onConfirmAssignment={async (orderId, payload) => {
          await store.assignOrder(orderId, payload);
          setPreferredUnitByOrderId((prev) => {
            if (!prev[orderId]) return prev;
            const next = { ...prev };
            delete next[orderId];
            return next;
          });
        }}
        onClearAssignment={store.clearOrderAssignment}
      />
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <ConfirmDeleteProvider>
        <DispatchShell />
      </ConfirmDeleteProvider>
    </ErrorBoundary>
  );
}
