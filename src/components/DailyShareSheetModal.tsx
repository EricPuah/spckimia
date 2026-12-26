import React, { useMemo, useState } from 'react';
import {
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  Download,
  Printer,
  Share2,
  X,
} from 'lucide-react';
import type {
  Driver,
  DriverTrainingBooking,
  MaintenancePlan,
  ProductConfig,
  Tank,
  Trailer,
  TransportOrder,
  Truck,
  TruckMovement,
  Workshop,
} from '../types/logistics';
import {
  buildDailyShareSheetData,
  formatDailyShareSheetText,
  type DailyShareSheetData,
} from '../utils/planningCalendarUtils';

interface DailyShareSheetModalProps {
  open: boolean;
  initialDateIso: string;
  orders: TransportOrder[];
  trucks: Truck[];
  drivers: Driver[];
  products: ProductConfig[];
  maintenancePlans?: MaintenancePlan[];
  truckMovements?: TruckMovement[];
  trainingBookings?: DriverTrainingBooking[];
  workshops?: Workshop[];
  trailers?: Trailer[];
  tanks?: Tank[];
  onClose: () => void;
}

function addDaysIso(dateIso: string, delta: number): string {
  const [y, m, d] = dateIso.split('-').map(Number);
  const dt = new Date(Date.UTC(y || 2026, (m || 1) - 1, d || 1));
  dt.setUTCDate(dt.getUTCDate() + delta);
  return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}-${String(
    dt.getUTCDate()
  ).padStart(2, '0')}`;
}

function wrapCanvasText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number
): string[] {
  const words = text.split(' ');
  const lines: string[] = [];
  let current = '';
  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (ctx.measureText(candidate).width > maxWidth && current) {
      lines.push(current);
      current = word;
    } else {
      current = candidate;
    }
  }
  if (current) lines.push(current);
  return lines.length > 0 ? lines : [''];
}

function renderShareSheetToPngDataUrl(data: DailyShareSheetData): string {
  const scale = 2;
  const width = 820;
  const padX = 28;
  const padY = 26;
  const colPlateX = padX;
  const colSummaryX = padX + 124;
  const colSummaryW = 400;
  const colDriverX = padX + 540;
  const colDriverW = width - padX - colDriverX;
  const lineHeight = 26;
  const sectionGap = 20;
  const sectionHeaderH = 30;

  const measureCanvas = document.createElement('canvas');
  const mctx = measureCanvas.getContext('2d');
  if (!mctx) return '';

  mctx.font = '18px Arial, Helvetica, sans-serif';
  let totalHeight = padY + 38; // Date header

  if (data.groups.length === 0) {
    totalHeight += 52;
  } else {
    for (const group of data.groups) {
      totalHeight += sectionHeaderH;
      for (const row of group.rows) {
        const summaryLines = wrapCanvasText(mctx, row.summary, colSummaryW);
        const driverLines = wrapCanvasText(mctx, row.driver, colDriverW);
        totalHeight += Math.max(1, summaryLines.length, driverLines.length) * lineHeight + 2;
      }
      totalHeight += sectionGap;
    }
  }
  if (data.activities && data.activities.length > 0) {
    totalHeight += sectionHeaderH;
    for (const act of data.activities) {
      const summaryLines = wrapCanvasText(mctx, act.summary, colSummaryW);
      const personLines = wrapCanvasText(mctx, act.person, colDriverW);
      totalHeight += Math.max(1, summaryLines.length, personLines.length) * lineHeight + 2;
    }
    totalHeight += sectionGap;
  }
  totalHeight += padY;

  const canvas = document.createElement('canvas');
  canvas.width = width * scale;
  canvas.height = Math.max(240, totalHeight) * scale;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';

  ctx.scale(scale, scale);
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, width, totalHeight);

  let y = padY;
  ctx.font = 'bold 21px Arial, Helvetica, sans-serif';
  ctx.fillStyle = '#dc2626';
  ctx.textBaseline = 'top';
  ctx.fillText(data.dateHeader, colPlateX, y);
  y += 38;

  if (data.groups.length === 0) {
    ctx.font = '17px Arial, Helvetica, sans-serif';
    ctx.fillStyle = '#64748b';
    ctx.fillText('No orders scheduled for this day.', colPlateX, y);
    y += 52;
  } else {
    for (const group of data.groups) {
      ctx.font = 'italic bold 19px Arial, Helvetica, sans-serif';
      ctx.fillStyle = '#0f172a';
      ctx.fillText(group.product, colPlateX, y);
      y += sectionHeaderH;

      for (const row of group.rows) {
        ctx.font = '18px Arial, Helvetica, sans-serif';
        const wrapped = wrapCanvasText(ctx, row.summary, colSummaryW);
        const wrappedDriver = wrapCanvasText(ctx, row.driver, colDriverW);
        const lineCount = Math.max(1, wrapped.length, wrappedDriver.length);
        const rowH = lineCount * lineHeight;
        const midY = y + (lineCount > 1 ? (rowH - lineHeight) / 2 : 0);

        ctx.fillStyle = row.isCancelled ? '#64748b' : '#0f172a';
        ctx.fillText(row.plate, colPlateX, midY);

        wrapped.forEach((line, idx) => {
          const ly = y + idx * lineHeight;
          ctx.fillStyle = row.isCancelled ? '#64748b' : '#0f172a';
          ctx.fillText(line, colSummaryX, ly);
          if (row.isCancelled) {
            const w = ctx.measureText(line).width;
            ctx.strokeStyle = '#64748b';
            ctx.lineWidth = 1.5;
            ctx.beginPath();
            ctx.moveTo(colSummaryX, ly + 10);
            ctx.lineTo(colSummaryX + w, ly + 10);
            ctx.stroke();
          }
        });

        ctx.fillStyle = row.isRelief ? '#dc2626' : row.isCancelled ? '#64748b' : '#0f172a';
        const driverStartY = y + (rowH - wrappedDriver.length * lineHeight) / 2;
        wrappedDriver.forEach((dLine, idx) => {
          ctx.fillText(dLine, colDriverX, driverStartY + idx * lineHeight);
        });

        y += rowH + 2;
      }

      y += sectionGap;
    }
  }

  if (data.activities && data.activities.length > 0) {
    ctx.font = 'italic bold 18px Arial, Helvetica, sans-serif';
    ctx.fillStyle = '#92400e';
    ctx.fillText('INSPECTION / WORKSHOP / TRAINING', colPlateX, y);
    y += sectionHeaderH;

    for (const act of data.activities) {
      ctx.font = '17px Arial, Helvetica, sans-serif';
      const wrapped = wrapCanvasText(ctx, act.summary, colSummaryW);
      const wrappedPerson = wrapCanvasText(ctx, act.person, colDriverW);
      const lineCount = Math.max(1, wrapped.length, wrappedPerson.length);
      const rowH = lineCount * lineHeight;
      const midY = y + (lineCount > 1 ? (rowH - lineHeight) / 2 : 0);

      ctx.fillStyle = '#0f172a';
      ctx.fillText(act.unitLabel, colPlateX, midY);
      wrapped.forEach((line, idx) => {
        ctx.fillText(line, colSummaryX, y + idx * lineHeight);
      });
      ctx.fillStyle = '#334155';
      const personStartY = y + (rowH - wrappedPerson.length * lineHeight) / 2;
      wrappedPerson.forEach((pLine, idx) => {
        ctx.fillText(pLine, colDriverX, personStartY + idx * lineHeight);
      });
      y += rowH + 2;
    }
  }

  return canvas.toDataURL('image/png');
}

export function DailyShareSheetModal({
  open,
  initialDateIso,
  orders,
  trucks,
  drivers,
  products,
  maintenancePlans = [],
  truckMovements = [],
  trainingBookings = [],
  workshops = [],
  trailers = [],
  tanks = [],
  onClose,
}: DailyShareSheetModalProps) {
  const [dateIso, setDateIso] = useState(initialDateIso);
  const [includeUnassigned, setIncludeUnassigned] = useState(false);
  const [includeCancelled, setIncludeCancelled] = useState(false);
  const [includePreloadCollectionDay, setIncludePreloadCollectionDay] = useState(true);
  const [includeActivities, setIncludeActivities] = useState(true);
  const [copied, setCopied] = useState(false);
  const [downloaded, setDownloaded] = useState(false);

  React.useEffect(() => {
    if (open && initialDateIso) {
      setDateIso(initialDateIso);
      setCopied(false);
      setDownloaded(false);
    }
  }, [open, initialDateIso]);

  const sheetData = useMemo(
    () =>
      buildDailyShareSheetData({
        dateIso,
        orders,
        trucks,
        drivers,
        products,
        maintenancePlans,
        truckMovements,
        trainingBookings,
        workshops,
        trailers,
        tanks,
        includeUnassigned,
        includeCancelled,
        includePreloadCollectionDay,
        includeActivities,
      }),
    [
      dateIso,
      orders,
      trucks,
      drivers,
      products,
      maintenancePlans,
      truckMovements,
      trainingBookings,
      workshops,
      trailers,
      tanks,
      includeUnassigned,
      includeCancelled,
      includePreloadCollectionDay,
      includeActivities,
    ]
  );

  const shareText = useMemo(() => formatDailyShareSheetText(sheetData), [sheetData]);

  if (!open) return null;

  const handleCopyText = async () => {
    try {
      await navigator.clipboard.writeText(shareText);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      const textarea = document.createElement('textarea');
      textarea.value = shareText;
      document.body.appendChild(textarea);
      textarea.select();
      document.execCommand('copy');
      document.body.removeChild(textarea);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    }
  };

  const handleDownloadImage = () => {
    const dataUrl = renderShareSheetToPngDataUrl(sheetData);
    if (!dataUrl) return;
    const link = document.createElement('a');
    link.href = dataUrl;
    link.download = `SPC-Daily-Orders-${dateIso}.png`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    setDownloaded(true);
    window.setTimeout(() => setDownloaded(false), 2000);
  };

  return (
    <div
      className="fixed inset-0 z-[90] flex items-center justify-center bg-slate-900/50 p-3 sm:p-5"
      role="dialog"
      aria-modal="true"
      aria-labelledby="daily-share-modal-title"
    >
      <div className="bg-white border border-slate-200 rounded-xl shadow-xl w-full max-w-3xl max-h-[92vh] flex flex-col overflow-hidden">
        <div className="px-4 sm:px-5 py-3.5 border-b border-slate-200 flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <Share2 className="w-4 h-4 text-[#132a52] shrink-0" />
            <h2
              id="daily-share-modal-title"
              className="text-sm sm:text-base font-semibold text-slate-900 truncate"
            >
              Share Daily Orders to Drivers
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close daily share modal"
            className="p-1.5 text-slate-500 hover:text-slate-900 rounded-lg hover:bg-slate-100"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="px-4 sm:px-5 py-3 bg-slate-50 border-b border-slate-200 space-y-2.5 shrink-0">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setDateIso((d) => addDaysIso(d, -1))}
                aria-label="Previous day"
                className="p-1.5 bg-white border border-slate-200 rounded-lg text-slate-600 hover:bg-slate-100"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <input
                type="date"
                aria-label="Share sheet date"
                value={dateIso}
                onChange={(e) => {
                  if (e.target.value) setDateIso(e.target.value);
                }}
                className="px-2.5 py-1 text-xs font-mono bg-white border border-slate-300 rounded-lg text-slate-900"
              />
              <button
                type="button"
                onClick={() => setDateIso((d) => addDaysIso(d, 1))}
                aria-label="Next day"
                className="p-1.5 bg-white border border-slate-200 rounded-lg text-slate-600 hover:bg-slate-100"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => void handleCopyText()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-800 bg-white border border-slate-300 rounded-lg hover:bg-slate-100"
              >
                {copied ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-emerald-700" />
                    Copied Text
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" />
                    Copy Text
                  </>
                )}
              </button>
              <button
                type="button"
                onClick={handleDownloadImage}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-[#132a52] rounded-lg hover:bg-[#0e1f3d]"
              >
                {downloaded ? (
                  <>
                    <Check className="w-3.5 h-3.5" />
                    Saved PNG
                  </>
                ) : (
                  <>
                    <Download className="w-3.5 h-3.5" />
                    Download Image
                  </>
                )}
              </button>
              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-100"
              >
                <Printer className="w-3.5 h-3.5" />
                Print
              </button>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-slate-700">
            <label className="inline-flex items-center gap-1.5 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={includePreloadCollectionDay}
                onChange={(e) => setIncludePreloadCollectionDay(e.target.checked)}
                className="rounded border-slate-300 accent-[#132a52]"
              />
              <span>Include preload collection day</span>
            </label>
            <label className="inline-flex items-center gap-1.5 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={includeUnassigned}
                onChange={(e) => setIncludeUnassigned(e.target.checked)}
                className="rounded border-slate-300 accent-[#132a52]"
              />
              <span>Include unassigned</span>
            </label>
            <label className="inline-flex items-center gap-1.5 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={includeCancelled}
                onChange={(e) => setIncludeCancelled(e.target.checked)}
                className="rounded border-slate-300 accent-[#132a52]"
              />
              <span>Include cancelled</span>
            </label>
            <label className="inline-flex items-center gap-1.5 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={includeActivities}
                onChange={(e) => setIncludeActivities(e.target.checked)}
                className="rounded border-slate-300 accent-[#132a52]"
              />
              <span>Include inspection / workshop / training</span>
            </label>
            <span className="text-[11px] text-slate-500 ml-auto">
              LTE numbers hidden · Relief drivers shown in red
            </span>
          </div>
        </div>

        <div className="p-4 sm:p-6 overflow-y-auto bg-slate-100 flex-1">
          <div className="bg-white border border-slate-300 shadow-xs p-5 sm:p-7 mx-auto max-w-[760px] font-sans text-slate-950">
            <div className="text-base sm:text-lg font-bold text-red-600 mb-3 tracking-tight">
              {sheetData.dateHeader}
            </div>

            {sheetData.groups.length === 0 && sheetData.activities.length === 0 ? (
              <p className="text-sm text-slate-500 py-6">
                No orders or fleet activities scheduled for {sheetData.dateHeader} ({dateIso}).
              </p>
            ) : (
              <div className="space-y-5">
                {sheetData.groups.length === 0 ? (
                  <p className="text-sm text-slate-500 py-2">
                    No orders scheduled for {sheetData.dateHeader} ({dateIso}).
                  </p>
                ) : (
                  sheetData.groups.map((group) => (
                    <div key={group.product} className="space-y-1">
                      <div className="text-sm sm:text-base font-bold italic uppercase text-slate-950">
                        {group.product}
                      </div>
                      <div className="space-y-1">
                        {group.rows.map((row) => (
                          <div
                            key={`${group.product}_${row.orderId}`}
                            className="grid grid-cols-[96px_minmax(0,1fr)_140px] sm:grid-cols-[112px_minmax(0,1fr)_190px] gap-2 sm:gap-3 items-baseline text-[13px] sm:text-[15px] leading-snug"
                          >
                            <div
                              className={`font-normal tabular-nums whitespace-nowrap ${
                                row.isCancelled ? 'text-slate-400 line-through' : 'text-slate-950'
                              }`}
                            >
                              {row.plate}
                            </div>
                            <div
                              className={`break-words ${
                                row.isCancelled ? 'text-slate-400 line-through' : 'text-slate-950'
                              }`}
                            >
                              {row.summary}
                            </div>
                            <div
                              className={`break-words ${
                                row.isRelief
                                  ? 'text-red-600 font-medium'
                                  : row.isCancelled
                                  ? 'text-slate-400 line-through'
                                  : 'text-slate-950'
                              }`}
                            >
                              {row.driver}
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  ))
                )}

                {sheetData.activities.length > 0 && (
                  <div className="space-y-1 pt-2 border-t border-slate-200">
                    <div className="text-xs sm:text-sm font-bold italic uppercase text-amber-900 tracking-wide">
                      INSPECTION / WORKSHOP / TRAINING
                    </div>
                    <div className="space-y-1">
                      {sheetData.activities.map((act) => (
                        <div
                          key={act.id}
                          className="grid grid-cols-[96px_minmax(0,1fr)_120px] sm:grid-cols-[112px_minmax(0,1fr)_140px] gap-2 sm:gap-3 items-baseline text-[13px] sm:text-[15px] leading-snug"
                        >
                          <div className="font-normal tabular-nums whitespace-nowrap text-slate-950">
                            {act.unitLabel}
                          </div>
                          <div className="break-words text-slate-950">{act.summary}</div>
                          <div className="whitespace-nowrap text-slate-700">{act.person}</div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
