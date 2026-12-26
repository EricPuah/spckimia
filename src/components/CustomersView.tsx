import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  Building2,
  Mail,
  Pencil,
  Phone,
  Plus,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { FIELD_LIMITS, type Customer } from '../types/logistics';
import { BulkActionBar, useBulkSelection } from './BulkActionBar';
import { useConfirmDelete } from './ConfirmDeleteModal';
import { RequiredMark } from './RequiredMark';
import { SortControl, compareValues, type SortDirection, type SortOption } from './SortControl';

type CustomerSortKey = 'name' | 'contactPerson' | 'email';

const CUSTOMER_SORT_OPTIONS: SortOption<CustomerSortKey>[] = [
  { value: 'name', label: 'Customer Name' },
  { value: 'contactPerson', label: 'Contact Person' },
  { value: 'email', label: 'Email' },
];

interface CustomersViewProps {
  customers: Customer[];
  onSaveCustomer: (input: Omit<Customer, 'id' | 'ownerId'> & { id?: string }) => Promise<void>;
  onDeleteCustomer: (id: string) => Promise<void>;
  isAdmin?: boolean;
}

export function CustomersView({
  customers,
  onSaveCustomer,
  onDeleteCustomer,
  isAdmin = true,
}: CustomersViewProps) {
  const [search, setSearch] = useState('');
  const [sortBy, setSortBy] = useState<CustomerSortKey>('name');
  const [sortDir, setSortDir] = useState<SortDirection>('asc');
  const [editing, setEditing] = useState<Customer | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const confirmDelete = useConfirmDelete();
  const bulk = useBulkSelection<string>();
  const { pruneMissing } = bulk;

  useEffect(() => {
    pruneMissing(new Set(customers.map((c) => c.id)));
  }, [customers, pruneMissing]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const mult = sortDir === 'asc' ? 1 : -1;
    return customers
      .filter(
        (c) =>
          !q ||
          c.name.toLowerCase().includes(q) ||
          (c.contactPerson ?? '').toLowerCase().includes(q) ||
          (c.phone ?? '').toLowerCase().includes(q) ||
          (c.email ?? '').toLowerCase().includes(q) ||
          (c.address ?? '').toLowerCase().includes(q)
      )
      .sort((a, b) => {
        const cmp = compareValues(a[sortBy], b[sortBy]);
        if (cmp !== 0) return cmp * mult;
        return compareValues(a.name, b.name);
      });
  }, [customers, search, sortBy, sortDir]);

  const visibleIds = useMemo(() => filtered.map((c) => c.id), [filtered]);
  const handleBulkDelete = () => {
    const targets = filtered.filter((c) => bulk.selectedIds.has(c.id));
    if (targets.length === 0) return;
    void confirmDelete({
      entryType: targets.length === 1 ? 'Customer' : 'Customers',
      itemName:
        targets.length === 1 ? targets[0].name : `${targets.length} selected customers`,
    }).then(async (confirmed) => {
      if (!confirmed) return;
      for (const item of targets) {
        await onDeleteCustomer(item.id);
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
              aria-label="Search customers"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full pl-9 pr-3 py-2 text-sm bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#132a52]"
            />
          </div>
          <SortControl
            label="Sort customers"
            options={CUSTOMER_SORT_OPTIONS}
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
          className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 whitespace-nowrap shrink-0"
        >
          <Plus className="w-4 h-4" />
          Add Customer
        </button>
      </div>

      {isAdmin && (
        <BulkActionBar
          selectedCount={bulk.selectedCount}
          itemLabel="customer"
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
      )}

      {filtered.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl p-10 text-center space-y-2">
          <Building2 className="w-8 h-8 text-slate-400 mx-auto" />
          <h3 className="text-base font-semibold text-slate-900">No customers found</h3>
          <p className="text-sm text-slate-500">
            Add customer profiles so dispatchers can select a customer directly when logging transport orders.
          </p>
        </div>
      ) : (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-semibold text-slate-600">
                  {isAdmin && (
                    <th className="py-3 pl-4 pr-2 w-10">
                      <input
                        type="checkbox"
                        aria-label="Select all visible customers"
                        checked={bulk.allVisibleSelected(visibleIds)}
                        ref={(el) => {
                          if (el) el.indeterminate = bulk.someVisibleSelected(visibleIds);
                        }}
                        onChange={() => bulk.toggleAll(visibleIds)}
                        className="w-4 h-4 rounded border-slate-300 text-[#132a52] focus:ring-[#132a52]"
                      />
                    </th>
                  )}
                  <th className="py-3 px-4">Customer Name</th>
                  <th className="py-3 px-4">Contact Person</th>
                  <th className="py-3 px-4">Phone &amp; Email</th>
                  <th className="py-3 px-4">Address &amp; Notes</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 text-sm">
                {filtered.map((customer) => (
                  <tr
                    key={customer.id}
                    className={`transition-colors align-top ${
                      bulk.isSelected(customer.id) ? 'bg-blue-50/60' : 'hover:bg-slate-50/60'
                    }`}
                  >
                    {isAdmin && (
                      <td className="py-3.5 pl-4 pr-2 w-10">
                        <input
                          type="checkbox"
                          aria-label={`Select customer ${customer.name}`}
                          checked={bulk.isSelected(customer.id)}
                          onChange={() => bulk.toggleOne(customer.id)}
                          className="w-4 h-4 rounded border-slate-300 text-[#132a52] focus:ring-[#132a52]"
                        />
                      </td>
                    )}
                    <td className="py-3.5 px-4 min-w-[200px]">
                      <div className="font-semibold text-slate-900">{customer.name}</div>
                    </td>

                    <td className="py-3.5 px-4 whitespace-nowrap text-slate-700">
                      {customer.contactPerson || <span className="text-slate-400">—</span>}
                    </td>

                    <td className="py-3.5 px-4 whitespace-nowrap text-xs text-slate-700 space-y-1">
                      {customer.phone ? (
                        <div className="inline-flex items-center gap-1.5 font-mono">
                          <Phone className="w-3.5 h-3.5 text-slate-400" />
                          <span>{customer.phone}</span>
                        </div>
                      ) : null}
                      {customer.email ? (
                        <div className="flex items-center gap-1.5 text-blue-700">
                          <Mail className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                          <span>{customer.email}</span>
                        </div>
                      ) : null}
                      {!customer.phone && !customer.email && (
                        <span className="text-slate-400">—</span>
                      )}
                    </td>

                    <td className="py-3.5 px-4 max-w-[320px] text-xs text-slate-600 space-y-1">
                      {customer.address && <div className="leading-snug">{customer.address}</div>}
                      {customer.notes && (
                        <div className="text-slate-500 leading-snug">{customer.notes}</div>
                      )}
                      {!customer.address && !customer.notes && (
                        <span className="text-slate-400">—</span>
                      )}
                    </td>

                    <td className="py-3.5 px-4 whitespace-nowrap text-right">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            setEditing(customer);
                            setModalOpen(true);
                          }}
                          aria-label={`Edit ${customer.name}`}
                          className="p-1.5 text-slate-500 hover:text-slate-900 rounded-lg"
                        >
                          <Pencil className="w-4 h-4" />
                        </button>
                        {isAdmin && (
                          <button
                            type="button"
                            onClick={() => {
                              void confirmDelete({
                                entryType: 'Customer',
                                itemName: customer.name,
                              }).then((confirmed) => {
                                if (confirmed) void onDeleteCustomer(customer.id);
                              });
                            }}
                            aria-label={`Delete ${customer.name}`}
                            className="p-1.5 text-slate-400 hover:text-red-700 rounded-lg"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        )}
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
        <CustomerFormModal
          customer={editing}
          onClose={() => setModalOpen(false)}
          onSave={onSaveCustomer}
        />
      )}
    </div>
  );
}

function CustomerFormModal({
  customer,
  onClose,
  onSave,
}: {
  customer: Customer | null;
  onClose: () => void;
  onSave: (input: Omit<Customer, 'id' | 'ownerId'> & { id?: string }) => Promise<void>;
}) {
  const [name, setName] = useState(customer?.name ?? '');
  const [contactPerson, setContactPerson] = useState(customer?.contactPerson ?? '');
  const [phone, setPhone] = useState(customer?.phone ?? '');
  const [email, setEmail] = useState(customer?.email ?? '');
  const [address, setAddress] = useState(customer?.address ?? '');
  const [notes, setNotes] = useState(customer?.notes ?? '');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!name.trim()) {
      setError('Customer name is required.');
      return;
    }

    setSaving(true);
    try {
      await onSave({
        id: customer?.id,
        name: name.trim(),
        contactPerson: contactPerson.trim(),
        phone: phone.trim(),
        email: email.trim(),
        address: address.trim(),
        notes: notes.trim(),
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save customer.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="customer-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50"
    >
      <div className="bg-white border border-slate-200 rounded-xl w-full max-w-2xl max-h-[90vh] flex flex-col">
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-3">
          <h2 id="customer-modal-title" className="text-lg font-semibold text-slate-900 truncate">
            {customer ? `Edit Customer · ${customer.name}` : 'Add Customer'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close customer dialog"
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
            <label htmlFor="cust-name" className="block text-xs font-medium text-slate-700 mb-1.5">
              Customer Name
              <RequiredMark />
            </label>
            <input
              id="cust-name"
              type="text"
              maxLength={FIELD_LIMITS.customerNameMax}
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="cust-contact" className="block text-xs font-medium text-slate-700 mb-1.5">
                Contact Person (Optional)
              </label>
              <input
                id="cust-contact"
                type="text"
                maxLength={FIELD_LIMITS.nameMax}
                value={contactPerson}
                onChange={(e) => setContactPerson(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>

            <div>
              <label htmlFor="cust-phone" className="block text-xs font-medium text-slate-700 mb-1.5">
                Phone (Optional)
              </label>
              <input
                id="cust-phone"
                type="text"
                maxLength={FIELD_LIMITS.phoneMax}
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>
          </div>

          <div>
            <label htmlFor="cust-email" className="block text-xs font-medium text-slate-700 mb-1.5">
              Billing / Ops Email (Optional)
            </label>
            <input
              id="cust-email"
              type="email"
              maxLength={FIELD_LIMITS.emailMax}
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>

          <div>
            <label htmlFor="cust-address" className="block text-xs font-medium text-slate-700 mb-1.5">
              Address (Optional)
            </label>
            <textarea
              id="cust-address"
              rows={2}
              maxLength={FIELD_LIMITS.addressMax}
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>

          <div>
            <label htmlFor="cust-notes" className="block text-xs font-medium text-slate-700 mb-1.5">
              Notes (Optional)
            </label>
            <textarea
              id="cust-notes"
              rows={2}
              maxLength={FIELD_LIMITS.notesMax}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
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
              className="px-4 py-2 text-sm font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 disabled:opacity-50"
            >
              {saving ? 'Saving...' : 'Save Customer'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
