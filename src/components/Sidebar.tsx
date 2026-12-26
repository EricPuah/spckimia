import React from 'react';
import {
  Award,
  Building2,
  CalendarCheck2,
  CalendarDays,
  CalendarOff,
  ClipboardList,
  Container,
  Database,
  FlaskConical,
  GraduationCap,
  KeyRound,
  Link2,
  MapPin,
  Route,
  Truck as TruckIcon,
  Users,
  Warehouse,
  Wrench,
  X,
} from 'lucide-react';

export type ActiveTab =
  | 'orders'
  | 'calendar'
  | 'availability'
  | 'drivers'
  | 'driver_db'
  | 'sic_catalog'
  | 'driver_training'
  | 'hr'
  | 'truck_movements'
  | 'trucks'
  | 'trailers'
  | 'tanks'
  | 'products'
  | 'collection_points'
  | 'customers'
  | 'sites'
  | 'workshops'
  | 'team_access';

interface NavItem {
  id: ActiveTab;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  counter?: number;
  counterTone?: 'red' | 'yellow' | 'alert' | 'neutral';
}

interface NavGroup {
  title: string;
  items: NavItem[];
}

interface SidebarProps {
  activeTab: ActiveTab;
  onSelectTab: (tab: ActiveTab) => void;
  unassignedCount: number;
  complianceAlertCount: number;
  complianceAlertTone?: 'red' | 'yellow';
  truckExpiryAlertCount?: number;
  truckExpiryAlertTone?: 'red' | 'yellow';
  offTodayCount: number;
  isOwnerAdmin: boolean;
  authorizedUserCount: number;
  mobileOpen: boolean;
  onCloseMobile: () => void;
  collapsed?: boolean;
}

export function Sidebar({
  activeTab,
  onSelectTab,
  unassignedCount,
  complianceAlertCount,
  complianceAlertTone = 'yellow',
  truckExpiryAlertCount = 0,
  truckExpiryAlertTone = 'yellow',
  offTodayCount,
  isOwnerAdmin,
  authorizedUserCount,
  mobileOpen,
  onCloseMobile,
  collapsed = false,
}: SidebarProps) {
  const navGroups: NavGroup[] = [
    {
      title: 'Daily Operations',
      items: [
        {
          id: 'calendar',
          label: 'Planning Calendar',
          icon: CalendarDays,
          counter: unassignedCount > 0 ? unassignedCount : undefined,
          counterTone: 'neutral',
        },
        {
          id: 'availability',
          label: 'Day Availability',
          icon: CalendarCheck2,
        },
        {
          id: 'orders',
          label: 'Orders Database',
          icon: ClipboardList,
        },
      ],
    },
    {
      title: 'Drivers & HR',
      items: [
        {
          id: 'drivers',
          label: 'Driver Roster & SIC',
          icon: Users,
          counter: complianceAlertCount > 0 ? complianceAlertCount : undefined,
          counterTone: complianceAlertTone,
        },
        {
          id: 'driver_db',
          label: 'Driver Database',
          icon: Database,
        },
        {
          id: 'sic_catalog',
          label: 'SIC Trainings',
          icon: Award,
        },
        {
          id: 'driver_training',
          label: 'Driver Training',
          icon: GraduationCap,
        },
        {
          id: 'hr',
          label: 'HR & Leave / MC',
          icon: CalendarOff,
          counter: offTodayCount > 0 ? offTodayCount : undefined,
          counterTone: 'alert',
        },
      ],
    },
    {
      title: 'Fleet & Products',
      items: [
        { id: 'truck_movements', label: 'Fleet Movements', icon: Route },
        {
          id: 'trucks',
          label: 'Prime Movers',
          icon: TruckIcon,
          counter: truckExpiryAlertCount > 0 ? truckExpiryAlertCount : undefined,
          counterTone: truckExpiryAlertTone,
        },
        { id: 'trailers', label: 'Trailers', icon: Link2 },
        { id: 'tanks', label: 'Tanks', icon: Container },
        { id: 'products', label: 'Products', icon: FlaskConical },
      ],
    },
    {
      title: 'Locations & Permits',
      items: [
        { id: 'collection_points', label: 'Pickup Locations', icon: Warehouse },
        { id: 'customers', label: 'Customers', icon: Building2 },
        { id: 'sites', label: 'Delivery Sites', icon: MapPin },
        { id: 'workshops', label: 'Workshop', icon: Wrench },
      ],
    },
  ];

  if (isOwnerAdmin) {
    navGroups.push({
      title: 'Administration',
      items: [
        {
          id: 'team_access',
          label: 'Team Access',
          icon: KeyRound,
          counter: authorizedUserCount > 0 ? authorizedUserCount : undefined,
          counterTone: 'neutral',
        },
      ],
    });
  }

  const content = (
    <div className="flex flex-col h-full bg-white border-r border-slate-200 w-[min(16rem,85vw)] lg:w-64">
      <div className="h-14 sm:h-16 px-4 flex items-center justify-between border-b border-slate-200 shrink-0">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-8 h-8 rounded-lg bg-[#132a52] text-white flex items-center justify-center shrink-0">
            <TruckIcon className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <div className="text-sm font-bold tracking-tight text-slate-900 truncate">
              SPC KIMIA HAB
            </div>
          </div>
        </div>
        <button
          type="button"
          onClick={onCloseMobile}
          aria-label="Close navigation menu"
          className="lg:hidden p-2 text-slate-500 hover:text-slate-900 rounded-lg"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <nav aria-label="Primary sections" className="flex-1 px-3 py-4 space-y-5 overflow-y-auto">
        {navGroups.map((group) => (
          <div key={group.title} className="space-y-1">
            <div className="px-3 pb-1 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              {group.title}
            </div>
            {group.items.map((item) => {
              const Icon = item.icon;
              const isActive = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    onSelectTab(item.id);
                    onCloseMobile();
                  }}
                  aria-current={isActive ? 'page' : undefined}
                  className={`w-full flex items-center justify-between px-3 py-2 text-sm font-medium rounded-lg transition-colors whitespace-nowrap ${
                    isActive
                      ? 'bg-[#132a52] text-white'
                      : 'text-slate-700 hover:bg-slate-100 hover:text-slate-900'
                  }`}
                >
                  <span className="flex items-center gap-2.5 min-w-0">
                    <Icon className="w-4 h-4 shrink-0" />
                    <span className="truncate">{item.label}</span>
                  </span>
                  {item.counter !== undefined && (
                    <span
                      className={`text-xs font-mono tabular-nums ml-2 ${
                        isActive
                          ? 'text-slate-200'
                          : item.counterTone === 'red'
                          ? 'text-red-700 font-semibold'
                          : item.counterTone === 'yellow'
                          ? 'text-yellow-700 font-semibold'
                          : item.counterTone === 'alert'
                          ? 'text-amber-700 font-semibold'
                          : 'text-slate-500'
                      }`}
                    >
                      {item.counter}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        ))}
      </nav>
    </div>
  );

  return (
    <>
      {!collapsed && (
        <aside className="hidden lg:block shrink-0 lg:sticky lg:top-0 lg:h-dvh">{content}</aside>
      )}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-900/40"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <div className="relative z-10 h-full">{content}</div>
        </div>
      )}
    </>
  );
}
