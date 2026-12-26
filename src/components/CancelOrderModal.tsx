import React, { useEffect, useState } from 'react';
import { Ban, Info, X } from 'lucide-react';
import type { TransportOrder } from '../types/logistics';

const CANCEL_REASON_PRESETS = [
  'Customer last-minute cancel',
  'Customer postponed order',
  'Plant / stock issue',
  'Permit / site issue',
  'Truck / driver unavailable',
];

interface CancelOrderModalProps {
  open: boolean;
  orders: TransportOrder[];
  onClose: () => void;
  onConfirm: (reason: string) => Promise<void> | void;
}

export function CancelOrderModal({
  open,
  orders,
  onClose,
  onConfirm,
}: CancelOrderModalProps) {
  const [reason, setReason] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (open) {
      setReason('');
      setSubmitting(false);
    }
  }, [open]);

  if (!open || orders.length === 0) return null;

  const isBulk = orders.length > 1;
  const first = orders[0];

  const handleConfirm = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      await onConfirm(reason.trim());
      onClose();
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[90] flex items-center justify-center bg-slate-900/50 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="cancel-order-modal-title"
    >
      <div className="bg-white border border-slate-200 rounded-xl shadow-xl w-full max-w-md overflow-hidden">
        <div className="px-5 py-3.5 bg-amber-50 border-b border-amber-200 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <Ban className="w-4 h-4 text-amber-700 shrink-0" />
            <h2
              id="cancel-order-modal-title"
              className="text-sm font-semibold text-amber-950 truncate"
            >
              {isBulk
                ? `Cancel ${orders.length} Planned Orders`
                : `Cancel Planned Order (${first.lteNumber})`}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close cancel modal"
            className="p-1 text-amber-800 hover:bg-amber-100 rounded-lg"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={(e) => void handleConfirm(e)} className="p-5 space-y-4">
          <div className="flex items-start gap-2.5 p-3 bg-slate-50 border border-slate-200 rounded-lg text-xs text-slate-700">
            <Info className="w-4 h-4 text-[#132a52] shrink-0 mt-0.5" />
            <div className="space-y-1">
              <p className="font-semibold text-slate-900">Cancel vs. Delete</p>
              <p className="leading-relaxed">
                <strong>Cancel</strong> keeps the order on record (strikethrough) to track
                last-minute cancellations and predict customer requirements. It can be reactivated
                later. Use <strong>Delete</strong> only if the order should never have existed.
              </p>
            </div>
          </div>

          {!isBulk ? (
            <div className="text-xs text-slate-700 bg-white border border-slate-200 rounded-lg px-3 py-2 space-y-0.5">
              <div className="font-semibold text-slate-900">
                {first.customerName} — {first.siteName}
              </div>
              <div className="text-slate-500 font-mono">
                {first.deliveryDate} ·{' '}
                {first.cargoType.toUpperCase() === 'CARGO'
                  ? first.cargoText || 'CARGO'
                  : `${first.volumeTons} T`}{' '}
                {first.cargoType}
              </div>
            </div>
          ) : (
            <div className="max-h-28 overflow-y-auto border border-slate-200 rounded-lg divide-y divide-slate-100 text-xs">
              {orders.map((o) => (
                <div key={o.id} className="px-3 py-1.5 flex items-center justify-between gap-2">
                  <span className="font-mono font-semibold text-slate-800">{o.lteNumber}</span>
                  <span className="text-slate-600 truncate">
                    {o.customerName} · {o.siteName}
                  </span>
                  <span className="font-mono text-slate-500 shrink-0">{o.deliveryDate}</span>
                </div>
              ))}
            </div>
          )}

          <div className="space-y-2">
            <label
              htmlFor="cancel-order-reason"
              className="block text-xs font-medium text-slate-700"
            >
              Cancellation reason (optional — recorded in order notes)
            </label>
            <div className="flex flex-wrap gap-1.5">
              {CANCEL_REASON_PRESETS.map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => setReason(preset)}
                  className={`px-2 py-1 text-[11px] font-medium rounded-md border transition-colors ${
                    reason === preset
                      ? 'bg-[#132a52] text-white border-[#132a52]'
                      : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  {preset}
                </button>
              ))}
            </div>
            <textarea
              id="cancel-order-reason"
              rows={2}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#132a52]"
            />
          </div>

          <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
            <button
              type="button"
              onClick={onClose}
              disabled={submitting}
              className="px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50"
            >
              Keep Order
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-amber-700 rounded-lg hover:bg-amber-800 disabled:opacity-50"
            >
              <Ban className="w-3.5 h-3.5" />
              {submitting
                ? 'Cancelling...'
                : isBulk
                ? `Cancel ${orders.length} Orders`
                : 'Confirm Cancel'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
