import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { AlertTriangle, X } from 'lucide-react';

export interface ConfirmDeleteOptions {
  title?: string;
  entryType: string;
  itemName: string;
  description?: string;
  confirmLabel?: string;
}

type ConfirmDeleteFn = (options: ConfirmDeleteOptions) => Promise<boolean>;

interface PendingConfirm extends ConfirmDeleteOptions {
  resolve: (confirmed: boolean) => void;
}

const ConfirmDeleteContext = createContext<ConfirmDeleteFn | null>(null);

export function ConfirmDeleteProvider({ children }: { children: React.ReactNode }) {
  const [pending, setPending] = useState<PendingConfirm | null>(null);
  const pendingRef = useRef<PendingConfirm | null>(null);

  const closeWithResult = useCallback((confirmed: boolean) => {
    const current = pendingRef.current;
    pendingRef.current = null;
    setPending(null);
    if (current) {
      current.resolve(confirmed);
    }
  }, []);

  const confirmDelete = useCallback<ConfirmDeleteFn>((options) => {
    if (pendingRef.current) {
      pendingRef.current.resolve(false);
    }
    return new Promise<boolean>((resolve) => {
      const next: PendingConfirm = { ...options, resolve };
      pendingRef.current = next;
      setPending(next);
    });
  }, []);

  useEffect(() => {
    if (!pending) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        closeWithResult(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [pending, closeWithResult]);

  return (
    <ConfirmDeleteContext.Provider value={confirmDelete}>
      {children}

      {pending && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="confirm-delete-title"
          className="fixed inset-0 z-[110] flex items-center justify-center p-4 bg-slate-900/55"
          onClick={() => closeWithResult(false)}
        >
          <div
            className="bg-white border border-slate-200 rounded-xl w-full max-w-lg shadow-lg overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-8 h-8 rounded-lg bg-red-50 text-red-700 flex items-center justify-center shrink-0">
                  <AlertTriangle className="w-4 h-4" />
                </div>
                <h2
                  id="confirm-delete-title"
                  className="text-base font-semibold text-slate-900 truncate"
                >
                  {pending.title || `Confirm Delete ${pending.entryType}`}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => closeWithResult(false)}
                aria-label="Close delete confirmation"
                className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-2.5">
              <p className="text-sm text-slate-800 leading-relaxed">
                Are you sure you want to delete{' '}
                <span className="font-semibold text-slate-900">{pending.itemName}</span>?
              </p>
              <p className="text-xs text-slate-500 leading-relaxed">
                {pending.description ||
                  `This ${pending.entryType.toLowerCase()} entry will be permanently removed and cannot be undone.`}
              </p>
            </div>

            <div className="px-5 py-3.5 bg-slate-50 border-t border-slate-200 flex items-center justify-end gap-2.5">
              <button
                type="button"
                onClick={() => closeWithResult(false)}
                className="px-3.5 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-100 whitespace-nowrap"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => closeWithResult(true)}
                className="px-3.5 py-2 text-sm font-medium text-white bg-red-700 rounded-lg hover:bg-red-800 whitespace-nowrap"
              >
                {pending.confirmLabel || 'Confirm Delete'}
              </button>
            </div>
          </div>
        </div>
      )}
    </ConfirmDeleteContext.Provider>
  );
}

export function useConfirmDelete(): ConfirmDeleteFn {
  const ctx = useContext(ConfirmDeleteContext);
  if (!ctx) {
    return async () => true;
  }
  return ctx;
}
