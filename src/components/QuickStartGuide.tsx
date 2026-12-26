import React from 'react';
import {
  ArrowRight,
  Compass,
  Container,
  MapPin,
  Plus,
  Truck,
  Users,
  X,
} from 'lucide-react';
import type { ActiveTab } from './Sidebar';

interface QuickStartGuideProps {
  collectionPointCount: number;
  customerCount?: number;
  siteCount: number;
  truckCount: number;
  tankCount: number;
  driverCount: number;
  orderCount: number;
  unassignedCount: number;
  onNavigateTab: (tab: ActiveTab) => void;
  onOpenNewOrder: () => void;
  onDismiss: () => void;
}

export function QuickStartGuide({
  collectionPointCount,
  customerCount = 0,
  siteCount,
  truckCount,
  tankCount,
  driverCount,
  orderCount,
  unassignedCount,
  onNavigateTab,
  onOpenNewOrder,
  onDismiss,
}: QuickStartGuideProps) {
  const steps: Array<{
    stepNum: string;
    title: string;
    description: string;
    summary: string;
    icon: React.ComponentType<{ className?: string }>;
    actionLabel: string;
    onAction: () => void;
    secondaryLabel?: string;
    onSecondary?: () => void;
  }> = [
    {
      stepNum: '01',
      title: 'Customers & Locations',
      description: 'Verify customer accounts, loading terminals (CCM / Jurong), and delivery site areas & SIC rules.',
      summary: `${customerCount} customers · ${collectionPointCount} pickup · ${siteCount} sites`,
      icon: MapPin,
      actionLabel: 'Delivery Sites',
      onAction: () => onNavigateTab('sites'),
      secondaryLabel: 'Customers',
      onSecondary: () => onNavigateTab('customers'),
    },
    {
      stepNum: '02',
      title: 'Fleet, Tanks & Products',
      description: 'Confirm trucks, main trailer couples, tank liters, and product Specific Gravity.',
      summary: `${truckCount} trucks · ${tankCount} tanks`,
      icon: Container,
      actionLabel: 'Trucks',
      onAction: () => onNavigateTab('trucks'),
      secondaryLabel: 'Products',
      onSecondary: () => onNavigateTab('products'),
    },
    {
      stepNum: '03',
      title: 'Drivers, SIC & Leave',
      description: 'Check allowed products, customer SIC expiry dates, and annual leave / MC.',
      summary: `${driverCount} drivers in roster`,
      icon: Users,
      actionLabel: 'Roster & SIC',
      onAction: () => onNavigateTab('drivers'),
      secondaryLabel: 'HR Leave',
      onSecondary: () => onNavigateTab('hr'),
    },
    {
      stepNum: '04',
      title: 'Log & Plan on Calendar',
      description: 'Create an LTE transport order, then match, swap, or schedule maintenance on the Planning Calendar.',
      summary:
        unassignedCount > 0
          ? `${unassignedCount} unassigned · ${orderCount} total`
          : `${orderCount} orders tracked`,
      icon: Truck,
      actionLabel: 'New Order',
      onAction: onOpenNewOrder,
      secondaryLabel: 'Planning Calendar',
      onSecondary: () => onNavigateTab('calendar'),
    },
  ];

  return (
    <section
      aria-label="New dispatcher quick start workflow"
      className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5 space-y-4"
    >
      <div className="flex items-start justify-between gap-4">
        <div className="flex items-start gap-3">
          <div className="w-9 h-9 rounded-lg bg-[#e8eef7] border border-[#c5d3e8] text-[#132a52] flex items-center justify-center shrink-0">
            <Compass className="w-4 h-4" />
          </div>
          <div>
            <h2 className="text-sm font-semibold text-slate-900">
              Quick Start Dispatch Workflow
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              New to SPC Dispatch Schedule? Follow these 4 areas from setup to route-optimized assignment.
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={onDismiss}
          aria-label="Hide quick start guide"
          className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-lg transition-colors whitespace-nowrap shrink-0"
        >
          <X className="w-3.5 h-3.5" />
          <span className="hidden sm:inline">Hide Guide</span>
        </button>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-3">
        {steps.map((step) => {
          const Icon = step.icon;
          return (
            <div
              key={step.stepNum}
              className="p-3.5 bg-slate-50/80 border border-slate-200 rounded-lg flex flex-col justify-between gap-3"
            >
              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-[11px] font-semibold text-[#132a52] tabular-nums">
                    STEP {step.stepNum}
                  </span>
                  <Icon className="w-4 h-4 text-slate-400" />
                </div>
                <h3 className="text-sm font-semibold text-slate-900">{step.title}</h3>
                <p className="text-xs text-slate-600 leading-relaxed">{step.description}</p>
              </div>

              <div className="space-y-2 pt-1 border-t border-slate-200/80">
                <div className="text-[11px] font-mono text-slate-500 tabular-nums">
                  {step.summary}
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={step.onAction}
                    className={`inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap ${
                      step.stepNum === '04'
                        ? 'bg-[#132a52] text-white hover:bg-[#0e1f3d]'
                        : 'bg-white text-slate-800 border border-slate-200 hover:bg-slate-100'
                    }`}
                  >
                    {step.stepNum === '04' && <Plus className="w-3.5 h-3.5" />}
                    <span>{step.actionLabel}</span>
                    {step.stepNum !== '04' && <ArrowRight className="w-3 h-3 text-slate-400" />}
                  </button>
                  {step.secondaryLabel && step.onSecondary && (
                    <button
                      type="button"
                      onClick={step.onSecondary}
                      className="px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 hover:bg-slate-200/60 rounded-lg transition-colors whitespace-nowrap"
                    >
                      {step.secondaryLabel}
                    </button>
                  )}
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}
