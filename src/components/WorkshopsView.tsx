import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  MapPin,
  Pencil,
  Plus,
  Search,
  Trash2,
  Wrench,
  X,
} from 'lucide-react';
import { FIELD_LIMITS, type Workshop } from '../types/logistics';
import { BulkActionBar, useBulkSelection } from './BulkActionBar';
import { useConfirmDelete } from './ConfirmDeleteModal';
import { RequiredMark } from './RequiredMark';
import { SortControl, compareValues, type SortDirection, type SortOption } from './SortControl';

type WorkshopSortKey = 'name' | 'shortName' | 'location' | 'address';

const WORKSHOP_SORT_OPTIONS: SortOption<WorkshopSortKey>[] = [
  { value: 'name', label: 'Name' },
  { value: 'shortName', label: 'Short Form' },
  { value: 'location', label: 'Location' },
  { value: 'address', label: 'Address' },
];

interface WorkshopsViewProps {
  workshops: Workshop[];
  onSaveWorkshop: (input: Omit<Workshop, 'id' | 'ownerId'> & { id?: string }) => Promise<void>;
  onDeleteWorkshop: (id: string) => Promise<void>;
}

export function WorkshopsView({
  workshops,
  onSaveWorkshop,
  onDeleteWorkshop,
}: WorkshopsViewProps) {
  const [search, setSearch] = useState('');
  const [sortBy, setSortBy] = useState<WorkshopSortKey>('name');
  const [sortDir, setSortDir] = useState<SortDirection>('asc');
  const [editing, setEditing] = useState<Workshop | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const confirmDelete = useConfirmDelete();
  const bulk = useBulkSelection<string>();
  const { pruneMissing } = bulk;

  useEffect(() => {
    pruneMissing(new Set(workshops.map((w) => w.id)));
  }, [workshops, pruneMissing]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const mult = sortDir === 'asc' ? 1 : -1;
    return workshops
      .filter(
        (w) =>
          !q ||
          w.name.toLowerCase().includes(q) ||
          (w.shortName ?? '').toLowerCase().includes(q) ||
          (w.location ?? '').toLowerCase().includes(q) ||
          (w.address ?? '').toLowerCase().includes(q)
      )
      .sort((a, b) => {
        const cmp = compareValues(a[sortBy], b[sortBy]);
        if (cmp !== 0) return cmp * mult;
        return compareValues(a.name, b.name);
      });
  }, [workshops, search, sortBy, sortDir]);

  const visibleIds = useMemo(() => filtered.map((w) => w.id), [filtered]);
  const handleBulkDelete = () => {
    const targets = filtered.filter((w) => bulk.selectedIds.has(w.id));
    if (targets.length === 0) return;
    void confirmDelete({
      entryType: targets.length === 1 ? 'Workshop' : 'Workshops',
      itemName:
        targets.length === 1 ? targets[0].name : `${targets.length} selected workshops`,
    }).then(async (confirmed) => {
      if (!confirmed) return;
      for (const item of targets) {
        await onDeleteWorkshop(item.id);
      }
      bulk.clear();
    });
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3 flex-1">
          <div className="relative flex-1 sm:max-w-xs">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              aria-label="Search workshops"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full pl-9 pr-3 py-2 text-sm bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#132a52]"
            />
          </div>
          <SortControl
            label="Sort workshops"
            options={WORKSHOP_SORT_OPTIONS}
            sortBy={sortBy}
            sortDir={sortDir}
            onChangeSortBy={setSortBy}
            onToggleDir={() => setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'))}
          />
        </div>

        <button
          type="button"
          onClick={() => {
            setEditing(null);
            setModalOpen(true);
          }}
          className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-[#132a52] rounded-lg hover:bg-[#0e1f3d] whitespace-nowrap shrink-0"
        >
          <Plus className="w-4 h-4" />
          Add Workshop
        </button>
      </div>

      <BulkActionBar
        selectedCount={bulk.selectedCount}
        itemLabel="workshop"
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
          <Wrench className="w-8 h-8 text-slate-400 mx-auto" />
          <h3 className="text-base font-semibold text-slate-900">No workshops found</h3>
          <p className="text-sm text-slate-500">
            Add workshops with their name, location, and address so they can be selected when logging fleet movements.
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
                      aria-label="Select all visible workshops"
                      checked={bulk.allVisibleSelected(visibleIds)}
                      ref={(el) => {
                        if (el) el.indeterminate = bulk.someVisibleSelected(visibleIds);
                      }}
                      onChange={() => bulk.toggleAll(visibleIds)}
                      className="w-4 h-4 rounded border-slate-300 text-[#132a52] focus:ring-[#132a52]"
                    />
                  </th>
                  <th className="py-3 px-4">Workshop Name</th>
                  <th className="py-3 px-4">Short Form (Calendar)</th>
                  <th className="py-3 px-4">Location</th>
                  <th className="py-3 px-4">Address</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 text-sm">
                {filtered.map((workshop) => (
                  <tr
                    key={workshop.id}
                    className={`transition-colors align-top ${
                      bulk.isSelected(workshop.id) ? 'bg-blue-50/60' : 'hover:bg-slate-50/60'
                    }`}
                  >
                    <td className="py-3.5 pl-4 pr-2 w-10">
                      <input
                        type="checkbox"
                        aria-label={`Select workshop ${workshop.name}`}
                        checked={bulk.isSelected(workshop.id)}
                        onChange={() => bulk.toggleOne(workshop.id)}
                        className="w-4 h-4 rounded border-slate-300 text-[#132a52] focus:ring-[#132a52]"
                      />
                    </td>
                    <td className="py-3.5 px-4 min-w-[200px]">
                      <div className="font-semibold text-slate-900">{workshop.name}</div>
                    </td>

                    <td className="py-3.5 px-4 whitespace-nowrap text-xs">
                      {workshop.shortName ? (
                        <span className="font-semibold text-[#132a52]">{workshop.shortName}</span>
                      ) : (
                        <span className="text-slate-400">—</span>
                      )}
                    </td>

                    <td className="py-3.5 px-4 whitespace-nowrap text-xs text-slate-700">
                      {workshop.location ? (
                        <div className="inline-flex items-center gap-1.5">
                          <MapPin className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                          <span>{workshop.location}</span>
                        </div>
                      ) : (
                        <span className="text-slate-400">—</span>
                      )}
                    </td>

                    <td className="py-3.5 px-4 max-w-[380px] text-xs text-slate-600">
                      {workshop.address ? (
                        <div className="leading-snug">{workshop.address}</div>
                      ) : (
                        <span className="text-slate-400">—</span>
                      )}
                    </td>

                    <td className="py-3.5 px-4 whitespace-nowrap text-right">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            setEditing(workshop);
                            setModalOpen(true);
                          }}
                          aria-label={`Edit ${workshop.name}`}
                          className="p-1.5 text-slate-500 hover:text-slate-900 rounded-lg"
                        >
                          <Pencil className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            void confirmDelete({
                              entryType: 'Workshop',
                              itemName: workshop.name,
                            }).then((confirmed) => {
                              if (confirmed) void onDeleteWorkshop(workshop.id);
                            });
                          }}
                          aria-label={`Delete ${workshop.name}`}
                          className="p-1.5 text-slate-400 hover:text-red-700 rounded-lg"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {modalOpen && (
        <WorkshopFormModal
          workshop={editing}
          onClose={() => setModalOpen(false)}
          onSave={onSaveWorkshop}
        />
      )}
    </div>
  );
}

function WorkshopFormModal({
  workshop,
  onClose,
  onSave,
}: {
  workshop: Workshop | null;
  onClose: () => void;
  onSave: (input: Omit<Workshop, 'id' | 'ownerId'> & { id?: string }) => Promise<void>;
}) {
  const [name, setName] = useState(workshop?.name ?? '');
  const [shortName, setShortName] = useState(workshop?.shortName ?? '');
  const [location, setLocation] = useState(workshop?.location ?? '');
  const [address, setAddress] = useState(workshop?.address ?? '');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!name.trim()) {
      setError('Workshop name is required.');
      return;
    }

    setSaving(true);
    try {
      await onSave({
        id: workshop?.id,
        name: name.trim(),
        shortName: shortName.trim(),
        location: location.trim(),
        address: address.trim(),
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save workshop.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="workshop-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50"
    >
      <div className="bg-white border border-slate-200 rounded-xl w-full max-w-2xl max-h-[90vh] flex flex-col">
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-3">
          <h2 id="workshop-modal-title" className="text-lg font-semibold text-slate-900 truncate">
            {workshop ? `Edit Workshop · ${workshop.name}` : 'Add Workshop'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close workshop dialog"
            className="p-2 text-slate-400 hover:text-slate-700 rounded-lg shrink-0"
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

          <div>
            <label htmlFor="wrk-name" className="block text-xs font-medium text-slate-700 mb-1.5">
              Name
              <RequiredMark />
            </label>
            <input
              id="wrk-name"
              type="text"
              maxLength={FIELD_LIMITS.nameMax}
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#132a52]"
            />
          </div>

          <div>
            <label htmlFor="wrk-short-name" className="block text-xs font-medium text-slate-700 mb-1.5">
              Short Form (shown on Calendar)
            </label>
            <input
              id="wrk-short-name"
              type="text"
              maxLength={FIELD_LIMITS.workshopShortNameMax}
              value={shortName}
              onChange={(e) => setShortName(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#132a52]"
            />
            <p className="text-[11px] text-slate-500 mt-1">
              Optional short label shown only on the Planning Calendar and Share Daily sheet (for example: Fleet, Tyre, Ah Seng).
            </p>
          </div>

          <div>
            <label htmlFor="wrk-location" className="block text-xs font-medium text-slate-700 mb-1.5">
              Location
            </label>
            <input
              id="wrk-location"
              type="text"
              maxLength={FIELD_LIMITS.locationMax}
              value={location}
              onChange={(e) => setLocation(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#132a52]"
            />
          </div>

          <div>
            <label htmlFor="wrk-address" className="block text-xs font-medium text-slate-700 mb-1.5">
              Address
            </label>
            <textarea
              id="wrk-address"
              rows={3}
              maxLength={FIELD_LIMITS.addressMax}
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#132a52]"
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
              className="px-4 py-2 text-sm font-medium text-white bg-[#132a52] rounded-lg hover:bg-[#0e1f3d] disabled:opacity-50"
            >
              {saving ? 'Saving...' : 'Save Workshop'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
