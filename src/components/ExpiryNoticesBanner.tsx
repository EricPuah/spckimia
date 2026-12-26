import React, { useState } from 'react';
import { AlertTriangle, ChevronDown, ChevronUp, ShieldAlert } from 'lucide-react';
import { getExpiryWarningThresholdLabel } from '../types/logistics';
import type { DriverExpiryNotice } from '../utils/dispatchEngine';

interface ExpiryNoticesBannerProps {
  notices: DriverExpiryNotice[];
  compact?: boolean;
  onActionClick?: () => void;
  actionLabel?: string;
}

export function ExpiryNoticesBanner({
  notices,
  compact = false,
  onActionClick,
  actionLabel,
}: ExpiryNoticesBannerProps) {
  const [expanded, setExpanded] = useState(false);

  if (notices.length === 0) return null;

  const expiredCount = notices.filter((n) => n.severity === 'expired').length;
  const redCount = notices.filter((n) => n.highlight === 'red').length;
  const urgentHalfDueCount = redCount - expiredCount;
  const yellowCount = notices.filter((n) => n.highlight === 'yellow').length;
  const hasRed = redCount > 0;
  const maxVisible = expanded ? notices.length : compact ? 4 : 6;
  const visibleNotices = notices.slice(0, maxVisible);

  return (
    <section
      aria-label="Driver compliance expiry notices"
      className={`rounded-xl border px-4 py-3 space-y-2.5 ${
        hasRed
          ? 'bg-red-50/90 border-red-200 text-red-950'
          : 'bg-yellow-50/90 border-yellow-300 text-yellow-950'
      }`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          {hasRed ? (
            <ShieldAlert className="w-4 h-4 text-red-700 shrink-0" />
          ) : (
            <AlertTriangle className="w-4 h-4 text-yellow-700 shrink-0" />
          )}
          <div className="text-xs sm:text-sm font-semibold">
            Expiry Notices:
            {expiredCount > 0 && (
              <span className="ml-1.5 text-red-800">{expiredCount} expired</span>
            )}
            {expiredCount > 0 && (urgentHalfDueCount > 0 || yellowCount > 0) && (
              <span className="mx-1 text-slate-400">·</span>
            )}
            {urgentHalfDueCount > 0 && (
              <span className="ml-1 text-red-700">{urgentHalfDueCount} urgent</span>
            )}
            {urgentHalfDueCount > 0 && yellowCount > 0 && (
              <span className="mx-1 text-slate-400">·</span>
            )}
            {yellowCount > 0 && (
              <span className="ml-1 text-yellow-800">{yellowCount} due soon</span>
            )}
          </div>
        </div>

        <div className="flex items-center gap-2">
          {onActionClick && actionLabel && (
            <button
              type="button"
              onClick={onActionClick}
              className="text-xs font-medium text-[#132a52] hover:underline whitespace-nowrap"
            >
              {actionLabel}
            </button>
          )}
          {notices.length > (compact ? 4 : 6) && (
            <button
              type="button"
              onClick={() => setExpanded((prev) => !prev)}
              className={`inline-flex items-center gap-1 px-2 py-1 text-xs font-medium rounded-md border bg-white/80 hover:bg-white transition-colors whitespace-nowrap ${
                hasRed
                  ? 'border-red-200 text-red-800'
                  : 'border-yellow-300 text-yellow-900'
              }`}
            >
              <span>{expanded ? 'Show fewer' : `Show all ${notices.length}`}</span>
              {expanded ? (
                <ChevronUp className="w-3.5 h-3.5" />
              ) : (
                <ChevronDown className="w-3.5 h-3.5" />
              )}
            </button>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-2">
        {visibleNotices.map((notice) => {
          const isExpired = notice.severity === 'expired';
          const isRed = notice.highlight === 'red';
          const statusText = isExpired
            ? `Expired ${Math.abs(notice.daysLeft)}d ago`
            : notice.daysLeft === 0
            ? 'Expires today'
            : `${notice.daysLeft}d left`;

          return (
            <div
              key={`${notice.driverId}-${notice.itemKey}`}
              className={`rounded-lg border px-3 py-2 text-xs flex items-start justify-between gap-2 bg-white/90 ${
                isRed ? 'border-red-300' : 'border-yellow-300'
              }`}
            >
              <div className="min-w-0">
                <div className="font-semibold text-slate-900 truncate">{notice.driverName}</div>
                <div className="text-slate-700 truncate">
                  {notice.label} · <span className="font-mono">{notice.expiryDate}</span>
                </div>
                <div className="text-[11px] text-slate-500">
                  Notice window: {getExpiryWarningThresholdLabel(notice.thresholdDays)}
                </div>
              </div>
              <span
                className={`text-[11px] font-semibold font-mono tabular-nums whitespace-nowrap shrink-0 ${
                  isRed ? 'text-red-700' : 'text-yellow-800'
                }`}
              >
                {statusText}
              </span>
            </div>
          );
        })}
      </div>
    </section>
  );
}
