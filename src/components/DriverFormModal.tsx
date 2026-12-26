import React, { useMemo, useState } from 'react';
import { AlertCircle, Plus, Trash2, X } from 'lucide-react';
import {
  calculateAgeFromDob,
  CARGO_TYPE_OPTIONS,
  computeExperienceYears,
  CUSTOMER_SIC_CATALOG,
  DEFAULT_ANNUAL_LEAVE_DAYS,
  DEFAULT_MC_DAYS,
  DRIVER_PASS_CATALOG,
  EMPTY_JURONG_ISLAND_PASS,
  EXPIRY_WARNING_DAYS,
  getDriverPrimaryPhone,
  getExpiryWarningThresholdLabel,
  getPassExpiryWarningDays,
  HOME_DEPOT_OPTIONS,
  normalizeProductName,
  sortProducts,
  type CustomerSicSpec,
  type Driver,
  type DriverAvailability,
  type DriverRecordView,
  type EmploymentStatus,
  type HomeDepot,
  type JurongIslandPass,
  type ProductConfig,
  type ProductType,
  type Truck,
} from '../types/logistics';
import {
  diffDaysISO,
  getAvailableDriverSicSpecs,
  getExpiryHighlightLevel,
  getTodayISO,
  removeDriverSicTraining,
  upsertDriverSicTraining,
} from '../utils/dispatchEngine';
import { ProductBadge } from './ProductBadge';
import { RequiredMark } from './RequiredMark';

export type DriverModalSection = 'general' | 'hr_contact' | 'license' | 'sic';

interface DriverFormModalProps {
  driver: DriverRecordView | null;
  trucks: Truck[];
  products?: ProductConfig[];
  sicCatalog?: CustomerSicSpec[];
  initialSection?: DriverModalSection;
  onClose: () => void;
  onSave: (input: Omit<Driver, 'id' | 'ownerId'> & { id?: string }) => Promise<void>;
  onSaveLicense?: (
    driverId: string,
    input: {
      cdlNo: string;
      cdlClass: string;
      cdlExpiry: string;
      gdlNo: string;
      gdlExpiry: string;
      medicalCheckupExpiry: string;
      driverPasses: Record<string, string>;
      jurongIslandPass: JurongIslandPass;
    }
  ) => Promise<void>;
  onSaveSic?: (driverId: string, trainings: Record<string, string>) => Promise<void>;
}

export function DriverFormModal({
  driver,
  trucks,
  products = [],
  sicCatalog,
  initialSection = 'general',
  onClose,
  onSave,
  onSaveLicense,
  onSaveSic,
}: DriverFormModalProps) {
  const effectiveSicCatalog = useMemo(
    () => (sicCatalog && sicCatalog.length > 0 ? sicCatalog : CUSTOMER_SIC_CATALOG),
    [sicCatalog]
  );
  const isEditing = Boolean(driver);
  const [section, setSection] = useState<DriverModalSection>(
    isEditing ? initialSection : 'general'
  );

  // Core fields (used in Create + Edit)
  const [name, setName] = useState(driver?.name ?? '');
  const [staffNo, setStaffNo] = useState(driver?.staffNo ?? '');
  const [homeDepot, setHomeDepot] = useState<HomeDepot>(
    driver?.homeDepot ?? HOME_DEPOT_OPTIONS[0]
  );
  const [mainTruckId, setMainTruckId] = useState(driver?.mainTruckId ?? '');
  const [allowedProducts, setAllowedProducts] = useState<ProductType[]>(
    driver?.allowedProducts && driver.allowedProducts.length > 0
      ? sortProducts(
          driver.allowedProducts.map((p) => normalizeProductName(p)),
          products
        )
      : [CARGO_TYPE_OPTIONS[0]]
  );
  const [hazmatCertified, setHazmatCertified] = useState(driver?.hazmatCertified ?? false);
  const [availability, setAvailability] = useState<DriverAvailability>(
    driver?.availability ?? 'available'
  );

  // HR & Contact fields (post-creation Edit mode)
  const [dateJoined, setDateJoined] = useState(driver?.dateJoined ?? '');
  const [dateResigned, setDateResigned] = useState(driver?.dateResigned ?? '');
  const [employmentStatus, setEmploymentStatus] = useState<EmploymentStatus>(
    driver?.employmentStatus ?? 'ACTIVE'
  );
  const [newNric, setNewNric] = useState(driver?.newNric ?? '');
  const [dateOfBirth, setDateOfBirth] = useState(driver?.dateOfBirth ?? '');
  const [bloodGroup, setBloodGroup] = useState(driver?.bloodGroup ?? '');
  const [nationality, setNationality] = useState(driver?.nationality ?? 'Malaysian');
  const [passportNo, setPassportNo] = useState(driver?.passportNo ?? '');
  const [passportExpiry, setPassportExpiry] = useState(driver?.passportExpiry ?? '');
  const [email, setEmail] = useState(driver?.email ?? '');
  const [workPhone, setWorkPhone] = useState(driver?.workPhone ?? '');
  const [personalPhone, setPersonalPhone] = useState(driver?.personalPhone ?? driver?.phone ?? '');
  const [emergencyPhone, setEmergencyPhone] = useState(driver?.emergencyPhone ?? '');

  // License, GDL, Medical & Terminal Passes fields (post-creation Edit mode)
  const [cdlNo, setCdlNo] = useState(driver?.cdlNo ?? '');
  const [cdlClass, setCdlClass] = useState(driver?.cdlClass ?? '');
  const [cdlExpiry, setCdlExpiry] = useState(driver?.cdlExpiry ?? '');
  const [gdlNo, setGdlNo] = useState(driver?.gdlNo ?? '');
  const [gdlExpiry, setGdlExpiry] = useState(driver?.gdlExpiry ?? '');
  const [medicalCheckupExpiry, setMedicalCheckupExpiry] = useState(
    driver?.medicalCheckupExpiry ?? ''
  );
  const [driverPasses, setDriverPasses] = useState<Record<string, string>>(() => ({
    ...(driver?.driverPasses ?? {}),
  }));
  const [jurongIslandPass, setJurongIslandPass] = useState<JurongIslandPass>(() => ({
    ...EMPTY_JURONG_ISLAND_PASS,
    ...(driver?.jurongIslandPass ?? {}),
  }));

  // Customer SIC fields (post-creation Edit mode)
  const [customerTrainings, setCustomerTrainings] = useState<Record<string, string>>(() => ({
    ...(driver?.customerTrainings ?? {}),
  }));
  const [newSicKey, setNewSicKey] = useState('');
  const [newSicDate, setNewSicDate] = useState('');
  const [sicNotice, setSicNotice] = useState<string | null>(null);
  const todayIso = useMemo(() => getTodayISO(), []);

  const initialLicenseSnapshot = useMemo(
    () =>
      JSON.stringify({
        cdlNo: driver?.cdlNo ?? '',
        cdlClass: driver?.cdlClass ?? '',
        cdlExpiry: driver?.cdlExpiry ?? '',
        gdlNo: driver?.gdlNo ?? '',
        gdlExpiry: driver?.gdlExpiry ?? '',
        medicalCheckupExpiry: driver?.medicalCheckupExpiry ?? '',
        driverPasses: driver?.driverPasses ?? {},
        jurongIslandPass: {
          ...EMPTY_JURONG_ISLAND_PASS,
          ...(driver?.jurongIslandPass ?? {}),
        },
      }),
    [driver]
  );

  const initialSicSnapshot = useMemo(
    () => JSON.stringify(driver?.customerTrainings ?? {}),
    [driver]
  );

  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const sicCatalogByKey = useMemo(
    () => new Map(effectiveSicCatalog.map((s) => [s.key, s])),
    [effectiveSicCatalog]
  );

  const assignedSicRows = useMemo(() => {
    return Object.entries(customerTrainings)
      .map(([key, dateVal]) => {
        const spec = sicCatalogByKey.get(key);
        const label = spec?.label ?? key;
        const dateType = spec?.dateType ?? 'exp';
        const trimmedDate = dateVal.trim();
        let status: 'expired' | 'red' | 'yellow' | 'valid' | 'attended' | 'pending' = 'pending';
        let statusText = 'Select date';
        if (trimmedDate) {
          if (dateType === 'attd') {
            status = 'attended';
            statusText = 'Attended';
          } else {
            const days = diffDaysISO(todayIso, trimmedDate);
            const level = getExpiryHighlightLevel(days, EXPIRY_WARNING_DAYS.default);
            status =
              days !== null && days < 0
                ? 'expired'
                : level === 'red'
                ? 'red'
                : level === 'yellow'
                ? 'yellow'
                : 'valid';
            statusText =
              days === null
                ? 'Recorded'
                : days < 0
                ? `Expired (${Math.abs(days)}d ago)`
                : days === 0
                ? 'Expires today'
                : level === 'red'
                ? `Urgent (${days}d left)`
                : level === 'yellow'
                ? `Due soon (${days}d left)`
                : `Valid (${days}d left)`;
          }
        }
        return { key, label, dateType, dateVal, status, statusText };
      })
      .sort((a, b) => a.label.localeCompare(b.label));
  }, [customerTrainings, sicCatalogByKey, todayIso]);

  const availableSicSpecs = useMemo(
    () => getAvailableDriverSicSpecs(customerTrainings, effectiveSicCatalog),
    [customerTrainings, effectiveSicCatalog]
  );

  const selectedAddSicSpec = useMemo(
    () => availableSicSpecs.find((s) => s.key === newSicKey) ?? null,
    [availableSicSpecs, newSicKey]
  );

  const productChecklistOptions = useMemo(
    () =>
      sortProducts(
        [
          ...(products.length > 0 ? products.map((p) => p.code || p.id) : CARGO_TYPE_OPTIONS),
          ...allowedProducts,
        ],
        products
      ),
    [products, allowedProducts]
  );

  const computedAge = useMemo(() => calculateAgeFromDob(dateOfBirth), [dateOfBirth]);
  const computedExperience = useMemo(
    () => computeExperienceYears(dateJoined, dateResigned),
    [dateJoined, dateResigned]
  );

  const handleMainTruckChange = (nextTruckId: string) => {
    setMainTruckId(nextTruckId);
    const selectedTruck = trucks.find((t) => t.id === nextTruckId);
    if (selectedTruck) {
      const normalizedTruckProd = normalizeProductName(selectedTruck.mainProduct);
      setHomeDepot(selectedTruck.homeDepot);
      setAllowedProducts((prev) =>
        prev.includes(normalizedTruckProd)
          ? sortProducts(prev, products)
          : sortProducts([...prev, normalizedTruckProd], products)
      );
    }
  };

  const handleToggleProduct = (product: ProductType) => {
    setAllowedProducts((prev) => {
      if (prev.includes(product)) {
        return sortProducts(prev.filter((p) => p !== product), products);
      }
      return sortProducts([...prev, product], products);
    });
  };

  const handlePassChange = (key: string, value: string) => {
    setDriverPasses((prev) => {
      const next = { ...prev };
      if (!value.trim()) {
        delete next[key];
      } else {
        next[key] = value.trim();
      }
      return next;
    });
  };

  const handleTrainingChange = (key: string, value: string) => {
    setCustomerTrainings((prev) => ({
      ...prev,
      [key]: value,
    }));
  };

  const handleAddSic = () => {
    if (!newSicKey) {
      setSicNotice('Select an SIC training from the database first.');
      return;
    }
    if (!newSicDate.trim()) {
      setSicNotice('Select the expiry or attendance date before adding.');
      return;
    }
    setCustomerTrainings((prev) => upsertDriverSicTraining(prev, newSicKey, newSicDate));
    setNewSicKey('');
    setNewSicDate('');
    setSicNotice(null);
  };

  const handleDeleteSic = (key: string) => {
    setCustomerTrainings((prev) => removeDriverSicTraining(prev, key));
    setSicNotice(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!name.trim()) {
      setError('Full Name is required.');
      setSection('general');
      return;
    }
    if (allowedProducts.length === 0) {
      setError('Select at least one product this driver can carry.');
      setSection('general');
      return;
    }

    const resolvedPrimaryPhone = isEditing
      ? getDriverPrimaryPhone({ workPhone, personalPhone, phone: '' }).number
      : '';

    const cleanedPasses: Record<string, string> = {};
    for (const pass of DRIVER_PASS_CATALOG) {
      const val = driverPasses[pass.key]?.trim();
      if (val) cleanedPasses[pass.key] = val;
    }

    const mergedTrainings =
      newSicKey && newSicDate.trim()
        ? upsertDriverSicTraining(customerTrainings, newSicKey, newSicDate)
        : customerTrainings;
    const cleanedTrainings: Record<string, string> = {};
    for (const [key, rawVal] of Object.entries(mergedTrainings)) {
      const val = rawVal?.trim();
      if (val) cleanedTrainings[key] = val;
    }

    const nextLicensePayload = {
      cdlNo: cdlNo.trim(),
      cdlClass: cdlClass.trim(),
      cdlExpiry: cdlExpiry.trim(),
      gdlNo: gdlNo.trim(),
      gdlExpiry: gdlExpiry.trim(),
      medicalCheckupExpiry: medicalCheckupExpiry.trim(),
      driverPasses: cleanedPasses,
      jurongIslandPass: {
        passNo: jurongIslandPass.passNo.trim(),
        sponsoredBy: jurongIslandPass.sponsoredBy.trim(),
        issuedOn: jurongIslandPass.issuedOn.trim(),
        expiryDate: jurongIslandPass.expiryDate.trim(),
      },
    };

    setSaving(true);
    try {
      await onSave({
        id: driver?.id,
        staffNo: staffNo.trim(),
        name: name.trim(),
        dateJoined: isEditing ? dateJoined.trim() : '',
        dateResigned: isEditing ? dateResigned.trim() : '',
        employmentStatus: isEditing ? employmentStatus : 'ACTIVE',
        newNric: isEditing ? newNric.trim() : '',
        dateOfBirth: isEditing ? dateOfBirth.trim() : '',
        bloodGroup: isEditing ? bloodGroup.trim() : '',
        nationality: isEditing ? nationality.trim() || 'Malaysian' : 'Malaysian',
        passportNo: isEditing ? passportNo.trim() : '',
        passportExpiry: isEditing ? passportExpiry.trim() : '',
        email: isEditing ? email.trim() : '',
        workPhone: isEditing ? workPhone.trim() : '',
        personalPhone: isEditing ? personalPhone.trim() : '',
        emergencyPhone: isEditing ? emergencyPhone.trim() : '',
        phone: resolvedPrimaryPhone,
        homeDepot,
        mainTruckId,
        allowedProducts: sortProducts(allowedProducts, products),
        annualLeaveEntitlement: driver?.annualLeaveEntitlement ?? DEFAULT_ANNUAL_LEAVE_DAYS,
        extraAnnualLeave: driver?.extraAnnualLeave ?? 0,
        mcEntitlement: driver?.mcEntitlement ?? DEFAULT_MC_DAYS,
        extraMcLeave: driver?.extraMcLeave ?? 0,
        hazmatCertified,
        availability,
        experienceYears: isEditing ? computedExperience : 0,
      });

      if (isEditing && driver?.id) {
        if (onSaveLicense && JSON.stringify(nextLicensePayload) !== initialLicenseSnapshot) {
          await onSaveLicense(driver.id, nextLicensePayload);
        }
        if (onSaveSic && JSON.stringify(cleanedTrainings) !== initialSicSnapshot) {
          await onSaveSic(driver.id, cleanedTrainings);
        }
      }

      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save driver.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="driver-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50"
    >
      <div
        className={`bg-white border border-slate-200 rounded-xl w-full max-h-[90vh] flex flex-col shadow-xl ${
          isEditing ? 'max-w-5xl' : 'max-w-3xl'
        }`}
      >
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-3 shrink-0">
          <h2 id="driver-modal-title" className="text-lg font-semibold text-slate-900 truncate">
            {isEditing ? `Edit Driver · ${driver?.name}` : 'Add Fleet Driver'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close driver dialog"
            className="p-2 text-slate-400 hover:text-slate-700 rounded-lg shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {isEditing ? (
          <div className="px-6 py-2.5 bg-slate-50 border-b border-slate-200 shrink-0 overflow-x-auto">
            <div className="inline-flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg">
              {(
                [
                  { id: 'general', label: 'Profile & Products' },
                  { id: 'hr_contact', label: 'HR & Contact' },
                  ...(onSaveLicense ? [{ id: 'license', label: 'License, GDL & Passes' }] : []),
                  ...(onSaveSic
                    ? [{ id: 'sic', label: `Customer SIC (${assignedSicRows.length})` }]
                    : []),
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setSection(tab.id as DriverModalSection)}
                  className={`px-3 py-1 text-xs font-medium rounded-md whitespace-nowrap transition-colors ${
                    section === tab.id
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>
        ) : (
          <div className="px-6 py-2 bg-[#e8eef7] border-b border-[#c5d3e8] text-xs text-[#132a52] shrink-0">
            Add core profile first. HR &amp; Contact, License / GDL / Medical / Passes, and Customer SIC can be filled in after creation via Edit Driver.
          </div>
        )}

        <form onSubmit={(e) => void handleSubmit(e)} className="p-6 space-y-4 overflow-y-auto">
          {error && (
            <div className="flex items-start gap-2 p-3 bg-red-50 border border-red-200 rounded-lg text-sm text-red-800">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          {section === 'general' && (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label htmlFor="drv-name" className="block text-xs font-medium text-slate-700 mb-1.5">
                    Full Name
                    <RequiredMark />
                  </label>
                  <input
                    id="drv-name"
                    type="text"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    className={`w-full px-3 py-2 text-sm border rounded-lg focus:outline-none focus:ring-2 focus:ring-[#132a52] ${
                      !name.trim() && error ? 'border-red-500 ring-2 ring-red-200' : 'border-slate-300'
                    }`}
                  />
                </div>
                <div>
                  <label htmlFor="drv-staff-no" className="block text-xs font-medium text-slate-700 mb-1.5">
                    Staff No. (Optional)
                  </label>
                  <input
                    id="drv-staff-no"
                    type="text"
                    value={staffNo}
                    onChange={(e) => setStaffNo(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#132a52]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label htmlFor="drv-depot" className="block text-xs font-medium text-slate-700 mb-1.5">
                    Home Depot
                    <RequiredMark />
                  </label>
                  <select
                    id="drv-depot"
                    value={homeDepot}
                    onChange={(e) => setHomeDepot(e.target.value as HomeDepot)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#132a52]"
                  >
                    {HOME_DEPOT_OPTIONS.map((depot) => (
                      <option key={depot} value={depot}>
                        {depot}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label htmlFor="drv-main-truck" className="block text-xs font-medium text-slate-700 mb-1.5">
                    Main Assigned Truck
                  </label>
                  <select
                    id="drv-main-truck"
                    value={mainTruckId}
                    onChange={(e) => handleMainTruckChange(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#132a52]"
                  >
                    <option value="">None (Pool / Relief Driver)</option>
                    {trucks.map((truck) => (
                      <option key={truck.id} value={truck.id}>
                        {truck.plateNumber} · {truck.model} ({normalizeProductName(truck.mainProduct)})
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div
                className={`p-3.5 bg-slate-50 border rounded-lg space-y-2 ${
                  allowedProducts.length === 0 && error ? 'border-red-500 ring-2 ring-red-200' : 'border-slate-200'
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-slate-800">
                    Allowed Products
                    <RequiredMark />
                  </span>
                  <span className="text-[11px] text-slate-500">
                    Tick all products this driver can carry
                  </span>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                  {productChecklistOptions.map((prod) => {
                    const checked = allowedProducts.includes(prod);
                    return (
                      <label
                        key={prod}
                        className={`flex items-center gap-2 text-sm cursor-pointer select-none px-2.5 py-2 border rounded-md transition-colors ${
                          checked
                            ? 'bg-white border-[#132a52]/40 shadow-xs'
                            : 'bg-white/60 border-slate-200 opacity-75'
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => handleToggleProduct(prod)}
                          className="w-4 h-4 rounded border-slate-300 text-[#132a52]"
                        />
                        <ProductBadge product={prod} products={products} size="xs" />
                      </label>
                    );
                  })}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-end">
                <div>
                  <label htmlFor="drv-avail" className="block text-xs font-medium text-slate-700 mb-1.5">
                    Availability
                  </label>
                  <select
                    id="drv-avail"
                    value={availability}
                    onChange={(e) => setAvailability(e.target.value as DriverAvailability)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#132a52]"
                  >
                    <option value="available">Available</option>
                    <option value="on_route">On Route</option>
                    <option value="off_duty">Off Duty</option>
                  </select>
                </div>

                <label className="flex items-center gap-2.5 text-sm text-slate-700 cursor-pointer pb-2">
                  <input
                    type="checkbox"
                    checked={hazmatCertified}
                    onChange={(e) => setHazmatCertified(e.target.checked)}
                    className="w-4 h-4 rounded border-slate-300 text-[#132a52]"
                  />
                  <span>Hazmat / Dangerous Goods Certified</span>
                </label>
              </div>
            </>
          )}

          {section === 'hr_contact' && (
            <div className="space-y-4">
              <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-xl space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-xs font-semibold text-slate-900 uppercase tracking-wide">
                    HR &amp; Identity Record
                  </h3>
                  <span className="text-[11px] font-mono text-slate-600">
                    {computedAge !== null ? `Age: ${computedAge} yrs` : ''}
                    {computedAge !== null && dateJoined ? ' · ' : ''}
                    {dateJoined ? `Exp: ${computedExperience} yrs` : ''}
                  </span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label htmlFor="drv-emp-status" className="block text-xs font-medium text-slate-700 mb-1">
                      Employment Status
                    </label>
                    <select
                      id="drv-emp-status"
                      value={employmentStatus}
                      onChange={(e) => setEmploymentStatus(e.target.value as EmploymentStatus)}
                      className="w-full px-2.5 py-1.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#132a52]"
                    >
                      <option value="ACTIVE">ACTIVE</option>
                      <option value="NON ACTIVE">NON ACTIVE</option>
                    </select>
                  </div>
                  <div>
                    <label htmlFor="drv-date-joined" className="block text-xs font-medium text-slate-700 mb-1">
                      Date Joined
                    </label>
                    <input
                      id="drv-date-joined"
                      type="date"
                      value={dateJoined}
                      onChange={(e) => setDateJoined(e.target.value)}
                      className="w-full px-2.5 py-1.5 text-sm font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#132a52]"
                    />
                  </div>
                  <div>
                    <label htmlFor="drv-date-resigned" className="block text-xs font-medium text-slate-700 mb-1">
                      Date Resigned
                    </label>
                    <input
                      id="drv-date-resigned"
                      type="date"
                      value={dateResigned}
                      onChange={(e) => setDateResigned(e.target.value)}
                      className="w-full px-2.5 py-1.5 text-sm font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#132a52]"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label htmlFor="drv-new-nric" className="block text-xs font-medium text-slate-700 mb-1">
                      New NRIC No.
                    </label>
                    <input
                      id="drv-new-nric"
                      type="text"
                      value={newNric}
                      onChange={(e) => setNewNric(e.target.value)}
                      className="w-full px-2.5 py-1.5 text-sm font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#132a52]"
                    />
                  </div>
                  <div>
                    <label htmlFor="drv-dob" className="block text-xs font-medium text-slate-700 mb-1">
                      Date of Birth
                    </label>
                    <input
                      id="drv-dob"
                      type="date"
                      value={dateOfBirth}
                      onChange={(e) => setDateOfBirth(e.target.value)}
                      className="w-full px-2.5 py-1.5 text-sm font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#132a52]"
                    />
                  </div>
                  <div>
                    <label htmlFor="drv-blood-group" className="block text-xs font-medium text-slate-700 mb-1">
                      Blood Group
                    </label>
                    <input
                      id="drv-blood-group"
                      type="text"
                      value={bloodGroup}
                      onChange={(e) => setBloodGroup(e.target.value)}
                      className="w-full px-2.5 py-1.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#132a52]"
                    />
                  </div>
                </div>
              </div>

              <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-xl space-y-3">
                <h3 className="text-xs font-semibold text-slate-900 uppercase tracking-wide">
                  Passport &amp; Contact
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label htmlFor="drv-nationality" className="block text-xs font-medium text-slate-700 mb-1">
                      Nationality
                    </label>
                    <input
                      id="drv-nationality"
                      type="text"
                      value={nationality}
                      onChange={(e) => setNationality(e.target.value)}
                      className="w-full px-2.5 py-1.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#132a52]"
                    />
                  </div>
                  <div>
                    <label htmlFor="drv-passport-no" className="block text-xs font-medium text-slate-700 mb-1">
                      Passport No.
                    </label>
                    <input
                      id="drv-passport-no"
                      type="text"
                      value={passportNo}
                      onChange={(e) => setPassportNo(e.target.value)}
                      className="w-full px-2.5 py-1.5 text-sm font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#132a52]"
                    />
                  </div>
                  <div>
                    <label htmlFor="drv-passport-expiry" className="block text-xs font-medium text-slate-700 mb-1">
                      Passport Expiry
                    </label>
                    <input
                      id="drv-passport-expiry"
                      type="date"
                      value={passportExpiry}
                      onChange={(e) => setPassportExpiry(e.target.value)}
                      className="w-full px-2.5 py-1.5 text-sm font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#132a52]"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label htmlFor="drv-email" className="block text-xs font-medium text-slate-700 mb-1">
                      Email
                    </label>
                    <input
                      id="drv-email"
                      type="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      className="w-full px-2.5 py-1.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#132a52]"
                    />
                  </div>
                  <div>
                    <label htmlFor="drv-work-phone" className="block text-xs font-medium text-slate-700 mb-1">
                      Work Phone
                    </label>
                    <input
                      id="drv-work-phone"
                      type="text"
                      value={workPhone}
                      onChange={(e) => setWorkPhone(e.target.value)}
                      className="w-full px-2.5 py-1.5 text-sm font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#132a52]"
                    />
                  </div>
                  <div>
                    <label htmlFor="drv-personal-phone" className="block text-xs font-medium text-slate-700 mb-1">
                      Personal Phone
                    </label>
                    <input
                      id="drv-personal-phone"
                      type="text"
                      value={personalPhone}
                      onChange={(e) => setPersonalPhone(e.target.value)}
                      className="w-full px-2.5 py-1.5 text-sm font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#132a52]"
                    />
                  </div>
                  <div>
                    <label htmlFor="drv-emergency-phone" className="block text-xs font-medium text-slate-700 mb-1">
                      Emergency Contact
                    </label>
                    <input
                      id="drv-emergency-phone"
                      type="text"
                      value={emergencyPhone}
                      onChange={(e) => setEmergencyPhone(e.target.value)}
                      className="w-full px-2.5 py-1.5 text-sm font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#132a52]"
                    />
                  </div>
                </div>
              </div>
            </div>
          )}

          {section === 'license' && (
            <div className="space-y-4">
              <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-xl space-y-3">
                <h3 className="text-xs font-semibold text-slate-900 uppercase tracking-wide">
                  Driving License (CDL), GDL &amp; Medical Check-up
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label htmlFor="drv-lic-cdl-no" className="block text-xs font-medium text-slate-700 mb-1">
                      CDL No.
                    </label>
                    <input
                      id="drv-lic-cdl-no"
                      type="text"
                      value={cdlNo}
                      onChange={(e) => setCdlNo(e.target.value)}
                      className="w-full px-2.5 py-1.5 text-sm font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#132a52]"
                    />
                  </div>
                  <div>
                    <label htmlFor="drv-lic-cdl-class" className="block text-xs font-medium text-slate-700 mb-1">
                      CDL Class
                    </label>
                    <input
                      id="drv-lic-cdl-class"
                      type="text"
                      value={cdlClass}
                      onChange={(e) => setCdlClass(e.target.value)}
                      className="w-full px-2.5 py-1.5 text-sm font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#132a52]"
                    />
                  </div>
                  <div>
                    <label htmlFor="drv-lic-cdl-exp" className="block text-xs font-medium text-slate-700 mb-1">
                      CDL Expiry (Notice: 1 mo)
                    </label>
                    <input
                      id="drv-lic-cdl-exp"
                      type="date"
                      value={cdlExpiry}
                      onChange={(e) => setCdlExpiry(e.target.value)}
                      className="w-full px-2.5 py-1.5 text-sm font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#132a52]"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label htmlFor="drv-lic-gdl-no" className="block text-xs font-medium text-slate-700 mb-1">
                      GDL No.
                    </label>
                    <input
                      id="drv-lic-gdl-no"
                      type="text"
                      value={gdlNo}
                      onChange={(e) => setGdlNo(e.target.value)}
                      className="w-full px-2.5 py-1.5 text-sm font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#132a52]"
                    />
                  </div>
                  <div>
                    <label htmlFor="drv-lic-gdl-exp" className="block text-xs font-medium text-slate-700 mb-1">
                      GDL Expiry (Notice: 1 mo)
                    </label>
                    <input
                      id="drv-lic-gdl-exp"
                      type="date"
                      value={gdlExpiry}
                      onChange={(e) => setGdlExpiry(e.target.value)}
                      className="w-full px-2.5 py-1.5 text-sm font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#132a52]"
                    />
                  </div>
                  <div>
                    <label htmlFor="drv-lic-medical" className="block text-xs font-medium text-slate-700 mb-1">
                      Medical Check-up (Notice: {EXPIRY_WARNING_DAYS.medical}d)
                    </label>
                    <input
                      id="drv-lic-medical"
                      type="date"
                      value={medicalCheckupExpiry}
                      onChange={(e) => setMedicalCheckupExpiry(e.target.value)}
                      className="w-full px-2.5 py-1.5 text-sm font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#132a52]"
                    />
                  </div>
                </div>
              </div>

              <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-xl space-y-3">
                <h3 className="text-xs font-semibold text-slate-900 uppercase tracking-wide">
                  Terminal, Port &amp; Safety Passes
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                  {DRIVER_PASS_CATALOG.map((pass) => {
                    const warnDays = getPassExpiryWarningDays(pass.key);
                    return (
                      <div key={pass.key}>
                        <label
                          htmlFor={`drv-pass-${pass.key}`}
                          className="block text-xs font-medium text-slate-700 mb-1"
                        >
                          {pass.label}{' '}
                          <span className="text-[10px] font-normal text-slate-500">
                            ({getExpiryWarningThresholdLabel(warnDays)})
                          </span>
                        </label>
                        <input
                          id={`drv-pass-${pass.key}`}
                          type="date"
                          value={driverPasses[pass.key] ?? ''}
                          onChange={(e) => handlePassChange(pass.key, e.target.value)}
                          className="w-full px-2.5 py-1.5 text-xs font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#132a52]"
                        />
                      </div>
                    );
                  })}
                </div>
              </div>

              <div className="p-3.5 bg-indigo-50/50 border border-indigo-200 rounded-xl space-y-3">
                <h3 className="text-xs font-semibold text-slate-900 uppercase tracking-wide">
                  Jurong Island Pass
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                  <div>
                    <label htmlFor="drv-jip-no" className="block text-xs font-medium text-slate-700 mb-1">
                      Pass No.
                    </label>
                    <input
                      id="drv-jip-no"
                      type="text"
                      value={jurongIslandPass.passNo}
                      onChange={(e) =>
                        setJurongIslandPass((prev) => ({ ...prev, passNo: e.target.value }))
                      }
                      className="w-full px-2.5 py-1.5 text-sm font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#132a52]"
                    />
                  </div>
                  <div>
                    <label htmlFor="drv-jip-sponsor" className="block text-xs font-medium text-slate-700 mb-1">
                      Sponsored By
                    </label>
                    <input
                      id="drv-jip-sponsor"
                      type="text"
                      value={jurongIslandPass.sponsoredBy}
                      onChange={(e) =>
                        setJurongIslandPass((prev) => ({ ...prev, sponsoredBy: e.target.value }))
                      }
                      className="w-full px-2.5 py-1.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#132a52]"
                    />
                  </div>
                  <div>
                    <label htmlFor="drv-jip-issued" className="block text-xs font-medium text-slate-700 mb-1">
                      Issued On
                    </label>
                    <input
                      id="drv-jip-issued"
                      type="date"
                      value={jurongIslandPass.issuedOn}
                      onChange={(e) =>
                        setJurongIslandPass((prev) => ({ ...prev, issuedOn: e.target.value }))
                      }
                      className="w-full px-2.5 py-1.5 text-sm font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#132a52]"
                    />
                  </div>
                  <div>
                    <label htmlFor="drv-jip-expiry" className="block text-xs font-medium text-slate-700 mb-1">
                      Expiry Date
                    </label>
                    <input
                      id="drv-jip-expiry"
                      type="date"
                      value={jurongIslandPass.expiryDate}
                      onChange={(e) =>
                        setJurongIslandPass((prev) => ({ ...prev, expiryDate: e.target.value }))
                      }
                      className="w-full px-2.5 py-1.5 text-sm font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#132a52]"
                    />
                  </div>
                </div>
              </div>
            </div>
          )}

          {section === 'sic' && (
            <div className="space-y-4">
              {/* Add SIC from SIC Trainings database */}
              <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-xl space-y-3">
                <div>
                  <h3 className="text-xs font-semibold text-slate-900 uppercase tracking-wide">
                    Add SIC from Database
                  </h3>
                  <p className="text-[11px] text-slate-500 mt-0.5">
                    Pick an SIC from your SIC Trainings database, choose its date, and add it to this driver.
                  </p>
                </div>

                {availableSicSpecs.length === 0 ? (
                  <div className="text-xs text-slate-600 bg-white border border-slate-200 rounded-lg px-3 py-2">
                    All SIC trainings from your database are already added for this driver.
                  </div>
                ) : (
                  <div className="flex flex-col sm:flex-row sm:items-end gap-2.5">
                    <div className="flex-1 min-w-0">
                      <label
                        htmlFor="drv-add-sic-select"
                        className="block text-xs font-medium text-slate-700 mb-1"
                      >
                        SIC Training
                      </label>
                      <select
                        id="drv-add-sic-select"
                        value={newSicKey}
                        onChange={(e) => {
                          setNewSicKey(e.target.value);
                          setSicNotice(null);
                        }}
                        className="w-full px-2.5 py-1.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#132a52]"
                      >
                        <option value="">Select SIC Training...</option>
                        {availableSicSpecs.map((spec) => (
                          <option key={spec.key} value={spec.key}>
                            {spec.label} ({spec.dateType === 'exp' ? 'Exp Date' : 'Attd Date'})
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="sm:w-44">
                      <label
                        htmlFor="drv-add-sic-date"
                        className="block text-xs font-medium text-slate-700 mb-1"
                      >
                        {selectedAddSicSpec
                          ? selectedAddSicSpec.dateType === 'exp'
                            ? 'Expiry Date'
                            : 'Attendance Date'
                          : 'SIC Date'}
                      </label>
                      <input
                        id="drv-add-sic-date"
                        type="date"
                        value={newSicDate}
                        onChange={(e) => {
                          setNewSicDate(e.target.value);
                          setSicNotice(null);
                        }}
                        className="w-full px-2.5 py-1.5 text-sm font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#132a52]"
                      />
                    </div>

                    <button
                      type="button"
                      onClick={handleAddSic}
                      className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-[#132a52] rounded-lg hover:bg-[#0e1f3d] whitespace-nowrap shrink-0"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      Add SIC
                    </button>
                  </div>
                )}

                {sicNotice && (
                  <p className="text-xs font-medium text-red-700">{sicNotice}</p>
                )}
              </div>

              {/* Assigned Driver SIC List (only SICs held by this driver) */}
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-xs font-semibold text-slate-900 uppercase tracking-wide">
                    Driver&apos;s SIC Trainings ({assignedSicRows.length})
                  </h3>
                  <span className="text-[11px] text-slate-500">
                    Edit dates anytime or delete an SIC from this driver
                  </span>
                </div>

                {assignedSicRows.length === 0 ? (
                  <div className="p-6 text-center text-sm text-slate-500 bg-slate-50 border border-dashed border-slate-300 rounded-xl">
                    No SIC trainings added for this driver yet.
                  </div>
                ) : (
                  <div className="border border-slate-200 rounded-xl overflow-hidden divide-y divide-slate-200">
                    {assignedSicRows.map((entry) => (
                      <div
                        key={entry.key}
                        className={`px-3.5 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 ${
                          entry.status === 'expired' || entry.status === 'red'
                            ? 'bg-red-50/60'
                            : entry.status === 'yellow'
                            ? 'bg-yellow-50/60'
                            : 'bg-white'
                        }`}
                      >
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-sm font-semibold text-slate-900">
                              {entry.label}
                            </span>
                            <span
                              className={`text-[10px] font-semibold px-1.5 py-0.5 rounded border ${
                                entry.dateType === 'exp'
                                  ? 'bg-red-50 text-red-700 border-red-200'
                                  : 'bg-slate-100 text-slate-700 border-slate-200'
                              }`}
                            >
                              {entry.dateType === 'exp' ? 'Exp Date' : 'Attd Date'}
                            </span>
                            <span
                              className={`text-[11px] font-semibold ${
                                entry.status === 'expired' || entry.status === 'red'
                                  ? 'text-red-700'
                                  : entry.status === 'yellow'
                                  ? 'text-yellow-800'
                                  : entry.status === 'valid'
                                  ? 'text-emerald-700'
                                  : 'text-slate-600'
                              }`}
                            >
                              {entry.statusText}
                            </span>
                          </div>
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          <input
                            id={`drv-sic-${entry.key}`}
                            type="date"
                            aria-label={`${entry.label} date`}
                            value={entry.dateVal}
                            onChange={(e) => handleTrainingChange(entry.key, e.target.value)}
                            className="px-2.5 py-1.5 text-xs font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#132a52]"
                          />
                          <button
                            type="button"
                            onClick={() => handleDeleteSic(entry.key)}
                            aria-label={`Delete ${entry.label} SIC`}
                            title="Delete SIC from driver"
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-red-700 bg-white border border-red-200 rounded-lg hover:bg-red-50"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            <span>Delete</span>
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-slate-200">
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
              className="px-4 py-2 text-sm font-medium text-white bg-[#132a52] rounded-lg hover:bg-[#0e1f3d] disabled:opacity-60"
            >
              {saving ? 'Saving...' : isEditing ? 'Save Changes' : 'Create Driver'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
