import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AlertCircle, Plus, RotateCcw, ShieldAlert, Trash2, X } from 'lucide-react';
import {
  CARGO_TYPE_OPTIONS,
  FIELD_LIMITS,
  getDefaultTonsForProduct,
  getKohOrderDefaults,
  getNextLteNumber,
  getOrderCollectionDate,
  getProductSpecificGravity,
  getStopLteLabel,
  groupCollectionPointsByArea,
  isCargoProduct,
  matchesSiteProduct,
  MAX_ORDER_TONS,
  normalizeProductName,
  pickDefaultCustomerId,
  pickDefaultPickupLocation,
  PICKUP_PRESETS,
  sortProducts,
  suggestTripLteNumber,
  tonsToLiters,
  type CollectionPoint,
  type Customer,
  type CustomerSite,
  type DeliveryArea,
  type OrderStop,
  type ProductConfig,
  type ProductType,
  type TransportOrder,
} from '../types/logistics';
import {
  getTodayISO,
  isMonsantoSite,
  resolveCollectionPointForPickup,
} from '../utils/dispatchEngine';
import {
  collectionPointRequiresCcmEntry,
  locationRequiresJurongIslandPass,
  pickupRequiresCcmEntry,
  siteRequiresJurongIslandPass,
} from '../utils/routeOptimizer';
import { extractFirestoreUserMessage } from '../lib/firebase';
import { DeliverySitePicker } from './DeliverySitePicker';
import { RequiredMark } from './RequiredMark';

interface DraftStop {
  key: string;
  siteId: string;
  volumeTons: string;
  cargoText: string;
}

interface OrderFormModalProps {
  open: boolean;
  editingOrder?: TransportOrder | null;
  copyFromOrder?: TransportOrder | null;
  customers: Customer[];
  sites: CustomerSite[];
  collectionPoints?: CollectionPoint[];
  deliveryAreas?: DeliveryArea[];
  products?: ProductConfig[];
  existingOrders: TransportOrder[];
  initialDeliveryDate?: string;
  initialProduct?: string;
  initialDriverId?: string;
  initialTruckId?: string;
  onClose: () => void;
  onSubmit: (
    data: {
      id?: string;
      lteNumber: string;
      soNumber?: string;
      customerId?: string;
      customerName: string;
      pickupLocation: string;
      stops: OrderStop[];
      cargoType: ProductType;
      cargoText?: string;
      collectionDate: string;
      deliveryDate: string;
      notes: string;
    },
    autoOpenMatch: boolean
  ) => Promise<void>;
  onReactivateOrder?: (orderId: string) => Promise<void>;
}

const LEGACY_CUSTOMER_OPTION = '__legacy_customer__';

export function OrderFormModal({
  open,
  editingOrder,
  copyFromOrder,
  customers,
  sites,
  collectionPoints = [],
  deliveryAreas = [],
  products = [],
  existingOrders,
  initialDeliveryDate,
  initialProduct,
  initialDriverId,
  initialTruckId,
  onClose,
  onSubmit,
  onReactivateOrder,
}: OrderFormModalProps) {
  const [lteNumber, setLteNumber] = useState('');
  const [soNumber, setSoNumber] = useState('');
  const [customerId, setCustomerId] = useState('');
  const [pickupLocation, setPickupLocation] = useState('Pasir Gudang');
  const [cargoType, setCargoType] = useState<ProductType>(CARGO_TYPE_OPTIONS[0]);
  const [collectionDate, setCollectionDate] = useState(getTodayISO());
  const [deliveryDate, setDeliveryDate] = useState(getTodayISO());
  const [collectionTouched, setCollectionTouched] = useState(false);
  const [pickupTouched, setPickupTouched] = useState(false);
  const [customerTouched, setCustomerTouched] = useState(false);
  const [lteTouched, setLteTouched] = useState(false);
  const [stops, setStops] = useState<DraftStop[]>([]);
  const [notes, setNotes] = useState('');
  const [notesTouched, setNotesTouched] = useState(false);
  const [showAllPickups, setShowAllPickups] = useState(false);
  const [showAllSites, setShowAllSites] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const existingOrdersRef = useRef(existingOrders);
  existingOrdersRef.current = existingOrders;
  const errorBannerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (error && errorBannerRef.current) {
      errorBannerRef.current.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
  }, [error]);

  const siteMap = useMemo(() => new Map(sites.map((s) => [s.id, s])), [sites]);
  const sortedCustomers = useMemo(
    () => [...customers].sort((a, b) => a.name.localeCompare(b.name)),
    [customers]
  );
  const productOptions = useMemo(() => {
    const codes =
      products.length > 0
        ? products.map((p) => p.code || p.id)
        : [...CARGO_TYPE_OPTIONS];
    if (editingOrder?.cargoType) {
      codes.push(editingOrder.cargoType);
    } else if (copyFromOrder?.cargoType) {
      codes.push(copyFromOrder.cargoType);
    }
    return sortProducts(codes, products);
  }, [products, editingOrder, copyFromOrder]);

  const allPickupSource = useMemo<CollectionPoint[]>(
    () =>
      collectionPoints.length > 0
        ? collectionPoints
        : PICKUP_PRESETS.map((preset, idx) => ({
            id: `preset_cp_${idx}`,
            ownerId: '',
            workspaceId: '',
            name: preset,
            zone: preset,
            sicNeeded: false,
            sicTrainingKey: '',
            requiresHazmat: false,
            notes: '',
          })),
    [collectionPoints]
  );

  const productFilteredPickupSource = useMemo(
    () => allPickupSource.filter((cp) => matchesSiteProduct(cp, cargoType)),
    [allPickupSource, cargoType]
  );

  const effectivePickupSource = useMemo(
    () =>
      showAllPickups || productFilteredPickupSource.length === 0
        ? allPickupSource
        : productFilteredPickupSource,
    [allPickupSource, productFilteredPickupSource, showAllPickups]
  );

  const hiddenPickupCount = allPickupSource.length - productFilteredPickupSource.length;

  const groupedPickupPoints = useMemo(
    () => groupCollectionPointsByArea(effectivePickupSource, deliveryAreas),
    [effectivePickupSource, deliveryAreas]
  );

  const pickupOptionsFlat = useMemo(
    () => groupedPickupPoints.flatMap((group) => group.collectionPoints),
    [groupedPickupPoints]
  );

  const productFilteredSites = useMemo(
    () => sites.filter((s) => matchesSiteProduct(s, cargoType)),
    [sites, cargoType]
  );

  const effectiveSites = useMemo(
    () =>
      showAllSites || productFilteredSites.length === 0 ? sites : productFilteredSites,
    [sites, productFilteredSites, showAllSites]
  );

  const hiddenSiteCount = sites.length - productFilteredSites.length;

  useEffect(() => {
    if (!open) return;
    setShowAllPickups(false);
    setShowAllSites(false);
    if (editingOrder) {
      setLteNumber(editingOrder.lteNumber);
      setSoNumber(editingOrder.soNumber ?? '');
      const matchedCustomer =
        customers.find((c) => c.id === editingOrder.customerId) ??
        customers.find(
          (c) =>
            c.name.trim().toLowerCase() ===
            (editingOrder.customerName || '').trim().toLowerCase()
        );
      setCustomerId(
        matchedCustomer?.id ??
          (editingOrder.customerName ? LEGACY_CUSTOMER_OPTION : customers[0]?.id ?? '')
      );
      const editPickupNorm = (editingOrder.pickupLocation || '').trim().toLowerCase();
      const matchedPickupOption = allPickupSource.find(
        (cp) => cp.name.trim().toLowerCase() === editPickupNorm
      );
      setPickupLocation(matchedPickupOption?.name ?? editingOrder.pickupLocation);
      setCargoType(normalizeProductName(editingOrder.cargoType));
      setCollectionDate(getOrderCollectionDate(editingOrder));
      setDeliveryDate(editingOrder.deliveryDate);
      setCollectionTouched(true);
      setPickupTouched(true);
      setCustomerTouched(true);
      const editProdDefault = getDefaultTonsForProduct(editingOrder.cargoType) || 18;
      const existingStops =
        editingOrder.stops && editingOrder.stops.length > 0
          ? editingOrder.stops.map((st, idx) => ({
              key: `edit_stop_${idx}_${st.siteId}`,
              siteId: st.siteId,
              volumeTons: String(st.volumeTons > 0 ? st.volumeTons : editProdDefault),
              cargoText: st.cargoText || (idx === 0 ? editingOrder.cargoText ?? '' : ''),
            }))
          : [
              {
                key: 'edit_stop_0',
                siteId: editingOrder.siteId || (sites[0]?.id ?? ''),
                volumeTons: String(editingOrder.volumeTons > 0 ? editingOrder.volumeTons : editProdDefault),
                cargoText: editingOrder.cargoText ?? '',
              },
            ];
      setStops(existingStops);
      setLteTouched(true);
      setNotes(editingOrder.notes ?? '');
      setNotesTouched(true);
      setError(null);
      return;
    }

    if (copyFromOrder) {
      const freshLte = getNextLteNumber(existingOrdersRef.current);
      setLteNumber(freshLte);
      setLteTouched(false);
      setSoNumber(copyFromOrder.soNumber ?? '');
      const matchedCustomer =
        customers.find((c) => c.id === copyFromOrder.customerId) ??
        customers.find(
          (c) =>
            c.name.trim().toLowerCase() ===
            (copyFromOrder.customerName || '').trim().toLowerCase()
        );
      setCustomerId(
        matchedCustomer?.id ??
          (copyFromOrder.customerName ? LEGACY_CUSTOMER_OPTION : customers[0]?.id ?? '')
      );
      const copyPickupNorm = (copyFromOrder.pickupLocation || '').trim().toLowerCase();
      const matchedPickupOption = allPickupSource.find(
        (cp) => cp.name.trim().toLowerCase() === copyPickupNorm
      );
      setPickupLocation(matchedPickupOption?.name ?? copyFromOrder.pickupLocation);
      setCargoType(normalizeProductName(copyFromOrder.cargoType));
      setCollectionDate(getOrderCollectionDate(copyFromOrder));
      setDeliveryDate(copyFromOrder.deliveryDate);
      setCollectionTouched(true);
      setPickupTouched(true);
      setCustomerTouched(true);
      const copyProdDefault = getDefaultTonsForProduct(copyFromOrder.cargoType) || 18;
      const copiedStops =
        copyFromOrder.stops && copyFromOrder.stops.length > 0
          ? copyFromOrder.stops.map((st, idx) => ({
              key: `copy_stop_${Date.now()}_${idx}_${st.siteId}`,
              siteId: st.siteId,
              volumeTons: String(st.volumeTons > 0 ? st.volumeTons : copyProdDefault),
              cargoText: st.cargoText || (idx === 0 ? copyFromOrder.cargoText ?? '' : ''),
            }))
          : [
              {
                key: `copy_stop_${Date.now()}_0`,
                siteId: copyFromOrder.siteId || (sites[0]?.id ?? ''),
                volumeTons: String(
                  copyFromOrder.volumeTons > 0 ? copyFromOrder.volumeTons : copyProdDefault
                ),
                cargoText: copyFromOrder.cargoText ?? '',
              },
            ];
      setStops(copiedStops);
      setNotes(copyFromOrder.notes ?? '');
      setNotesTouched(true);
      setError(null);
      return;
    }

    const defaultDate = initialDeliveryDate || getTodayISO();
    const resolvedDefaultProduct = initialProduct
      ? normalizeProductName(initialProduct)
      : productOptions[0] ?? CARGO_TYPE_OPTIONS[0];
    const defaultProduct = productOptions.includes(resolvedDefaultProduct)
      ? resolvedDefaultProduct
      : resolvedDefaultProduct || productOptions[0] || CARGO_TYPE_OPTIONS[0];
    const defaultTons = getDefaultTonsForProduct(defaultProduct);
    const suggestedLte =
      initialDriverId || initialTruckId
        ? suggestTripLteNumber(existingOrdersRef.current, {
            deliveryDate: defaultDate,
            driverId: initialDriverId,
            truckId: initialTruckId,
          })
        : getNextLteNumber(existingOrdersRef.current);

    setLteNumber(suggestedLte);
    setLteTouched(false);
    setSoNumber('');
    const defaultCustomerId = pickDefaultCustomerId(sortedCustomers, defaultProduct);
    const defaultCustomerName =
      sortedCustomers.find((c) => c.id === defaultCustomerId)?.name ?? '';
    const matchingSitesForDefault = sites.filter((s) => matchesSiteProduct(s, defaultProduct));
    const defaultSite = matchingSitesForDefault[0] ?? sites[0];
    const matchingPickupsForDefault = allPickupSource.filter((cp) =>
      matchesSiteProduct(cp, defaultProduct)
    );
    const kohDefaults = getKohOrderDefaults({
      cargoType: defaultProduct,
      customerName: defaultCustomerName,
      siteNames: [defaultSite?.name],
    });
    setCustomerId(defaultCustomerId);
    setPickupLocation(
      pickDefaultPickupLocation(
        matchingPickupsForDefault.length > 0 ? matchingPickupsForDefault : allPickupSource,
        defaultProduct
      )
    );
    setCargoType(defaultProduct);
    setCollectionDate(defaultDate);
    setDeliveryDate(defaultDate);
    setCollectionTouched(false);
    setPickupTouched(false);
    setCustomerTouched(false);
    setStops([
      {
        key: 'stop_1',
        siteId: defaultSite?.id ?? '',
        volumeTons: String(
          kohDefaults ? kohDefaults.volumeTons : defaultTons > 0 ? defaultTons : 24
        ),
        cargoText: '',
      },
    ]);
    setNotes(kohDefaults ? kohDefaults.notes : '');
    setNotesTouched(false);
    setError(null);
  }, [
    open,
    editingOrder,
    copyFromOrder,
    customers,
    sortedCustomers,
    sites,
    allPickupSource,
    productOptions,
    initialDeliveryDate,
    initialProduct,
    initialDriverId,
    initialTruckId,
  ]);

  if (!open) return null;

  const isCargo = isCargoProduct(cargoType);
  const totalTons = isCargo
    ? 0
    : Math.round(
        stops.reduce((sum, s) => {
          const val = Number(s.volumeTons);
          return sum + (Number.isFinite(val) && val > 0 ? val : 0);
        }, 0) * 100
      ) / 100;
  const specificGravity = getProductSpecificGravity(products, cargoType);
  const estimatedLiters = isCargo ? 0 : tonsToLiters(totalTons, specificGravity);

  const selectedCustomer = customers.find((c) => c.id === customerId) ?? null;
  const resolvedCustomerName =
    selectedCustomer?.name ??
    (customerId === LEGACY_CUSTOMER_OPTION ? editingOrder?.customerName ?? '' : '');

  const selectedSites = stops
    .map((s) => siteMap.get(s.siteId))
    .filter((s): s is CustomerSite => Boolean(s));
  const matchedCp = resolveCollectionPointForPickup(pickupLocation, collectionPoints);
  const anySicNeeded = selectedSites.some((s) => s.sicNeeded) || Boolean(matchedCp?.sicNeeded);
  const anyHazmatNeeded =
    selectedSites.some((s) => s.requiresHazmat) || Boolean(matchedCp?.requiresHazmat);
  const needsCcmEntry =
    pickupRequiresCcmEntry(pickupLocation) ||
    collectionPointRequiresCcmEntry(matchedCp, pickupLocation);
  const needsJurongIsland =
    selectedSites.some((s) => siteRequiresJurongIslandPass(s)) ||
    (matchedCp
      ? locationRequiresJurongIslandPass(`${matchedCp.zone} ${matchedCp.name}`)
      : locationRequiresJurongIslandPass(pickupLocation));

  const handleAddStop = () => {
    if (stops.length >= FIELD_LIMITS.maxStops) return;
    const lastStopSite =
      stops.length > 0 ? siteMap.get(stops[stops.length - 1].siteId) : undefined;
    const preferredRepeatableSite = isMonsantoSite(lastStopSite)
      ? lastStopSite
      : stops.map((st) => siteMap.get(st.siteId)).find((s) => isMonsantoSite(s)) ??
        effectiveSites.find((s) => isMonsantoSite(s)) ??
        sites.find((s) => isMonsantoSite(s));
    const unusedSite =
      effectiveSites.find((s) => !stops.some((st) => st.siteId === s.id)) ??
      sites.find((s) => !stops.some((st) => st.siteId === s.id));
    const nextSite = unusedSite ?? preferredRepeatableSite;
    if (!nextSite) return;
    const defaultTons = getDefaultTonsForProduct(cargoType);
    const kohNewStopDefaults = getKohOrderDefaults({
      cargoType,
      customerName: resolvedCustomerName,
      siteNames: [nextSite.name],
    });
    const repeatLastTons =
      isMonsantoSite(lastStopSite) && nextSite.id === lastStopSite?.id
        ? stops[stops.length - 1].volumeTons
        : '';
    setStops((prev) => [
      ...prev,
      {
        key: `stop_${Date.now()}_${prev.length + 1}`,
        siteId: nextSite.id,
        volumeTons:
          repeatLastTons ||
          String(
            kohNewStopDefaults ? kohNewStopDefaults.volumeTons : defaultTons > 0 ? defaultTons : 18
          ),
        cargoText: '',
      },
    ]);
  };

  const handleRemoveStop = (key: string) => {
    if (stops.length <= 1) return;
    setStops((prev) => prev.filter((s) => s.key !== key));
  };

  const handleUpdateStop = (key: string, patch: Partial<DraftStop>) => {
    const nextStops = stops.map((s) => (s.key === key ? { ...s, ...patch } : s));
    if (!editingOrder && !copyFromOrder && patch.siteId !== undefined) {
      const pickedSite = siteMap.get(patch.siteId);
      const stopKohDefaults = getKohOrderDefaults({
        cargoType,
        customerName: resolvedCustomerName,
        siteNames: [pickedSite?.name],
      });
      const anyKohDefaults =
        stopKohDefaults ??
        getKohOrderDefaults({
          cargoType,
          customerName: resolvedCustomerName,
          siteNames: nextStops.map((st) => siteMap.get(st.siteId)?.name),
        });
      setStops(
        nextStops.map((s) =>
          s.key === key && stopKohDefaults
            ? { ...s, volumeTons: String(stopKohDefaults.volumeTons) }
            : s
        )
      );
      if (!notesTouched) {
        if (anyKohDefaults) {
          setNotes(anyKohDefaults.notes);
        } else if (notes === 'k1' || notes === 'k8') {
          setNotes('');
        }
      }
      return;
    }
    setStops(nextStops);
  };

  const handleFormSubmit = async (autoOpenMatch: boolean) => {
    setError(null);
    const trimmedLte = lteNumber.trim();
    if (!trimmedLte) {
      setError('LTE No. is required.');
      return;
    }
    if (soNumber.trim().length > FIELD_LIMITS.soNumberMax) {
      setError(`SO No. cannot exceed ${FIELD_LIMITS.soNumberMax} characters.`);
      return;
    }
    if (!resolvedCustomerName.trim()) {
      setError('Select a Customer from the Customers list.');
      return;
    }
    if (!pickupLocation.trim()) {
      setError('Pickup location is required.');
      return;
    }
    if (!collectionDate) {
      setError('Collection date is required.');
      return;
    }
    if (!deliveryDate) {
      setError('Delivery date is required.');
      return;
    }
    if (deliveryDate < collectionDate) {
      setError('Delivery date cannot be earlier than collection date.');
      return;
    }
    if (stops.length === 0) {
      setError('Add at least one delivery site.');
      return;
    }

    const builtStops: OrderStop[] = [];
    const seenSiteIds = new Set<string>();
    for (let i = 0; i < stops.length; i += 1) {
      const draft = stops[i];
      const matchedSite = siteMap.get(draft.siteId);
      if (!matchedSite) {
        setError(`Select a valid delivery site for place #${i + 1}.`);
        return;
      }
      if (!isMonsantoSite(matchedSite) && seenSiteIds.has(matchedSite.id)) {
        setError('Each non-Monsanto delivery stop must use a different delivery location.');
        return;
      }
      seenSiteIds.add(matchedSite.id);
      if (isCargo) {
        const cargoDesc = draft.cargoText.trim();
        if (!cargoDesc) {
          setError(`Enter the cargo load description for place #${i + 1} (e.g. 12 Pallets / 8 IBC Totes).`);
          return;
        }
        builtStops.push({
          siteId: matchedSite.id,
          siteName: matchedSite.name,
          volumeTons: 0,
          cargoText: cargoDesc,
        });
      } else {
        const tons = Number(draft.volumeTons);
        if (!Number.isFinite(tons) || tons < 0.1 || tons > 100) {
          setError(`Drop-off #${i + 1} volume must be between 0.1 and 100 tons.`);
          return;
        }
        builtStops.push({
          siteId: matchedSite.id,
          siteName: matchedSite.name,
          volumeTons: Math.round(tons * 100) / 100,
        });
      }
    }

    if (!isCargo) {
      const sumTons =
        Math.round(builtStops.reduce((sum, s) => sum + s.volumeTons, 0) * 100) / 100;
      if (sumTons > MAX_ORDER_TONS) {
        setError(`Total order tonnage cannot exceed ${MAX_ORDER_TONS} tons.`);
        return;
      }
    }

    const combinedCargoText = isCargo
      ? builtStops
          .map((st) => st.cargoText?.trim())
          .filter(Boolean)
          .join(' + ')
      : '';

    setSubmitting(true);
    try {
      await onSubmit(
        {
          id: editingOrder?.id,
          lteNumber: trimmedLte,
          soNumber: soNumber.trim(),
          customerId: selectedCustomer?.id ?? '',
          customerName: resolvedCustomerName.trim(),
          pickupLocation: pickupLocation.trim(),
          stops: builtStops,
          cargoType,
          cargoText: combinedCargoText,
          collectionDate,
          deliveryDate,
          notes: notes.trim(),
        },
        autoOpenMatch
      );
      onClose();
    } catch (err) {
      setError(extractFirestoreUserMessage(err, 'Could not save order.'));
    } finally {
      setSubmitting(false);
    }
  };

  const missingPrereqs =
    sites.length === 0 || (customers.length === 0 && !resolvedCustomerName);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="order-modal-title"
      className="fixed inset-0 z-[100] flex items-center justify-center p-2 sm:p-4 bg-slate-900/50"
    >
      <div className="bg-white border border-slate-200 rounded-xl w-full max-w-4xl max-h-[92dvh] flex flex-col">
        <div className="px-4 sm:px-6 py-3.5 sm:py-4 border-b border-slate-200 flex items-center justify-between shrink-0">
          <h2 id="order-modal-title" className="text-lg font-semibold text-slate-900">
            {editingOrder
              ? `Edit Transport Order · ${editingOrder.lteNumber}`
              : copyFromOrder
              ? `Copy Order (from ${copyFromOrder.lteNumber})`
              : 'Log Customer Transport Order'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close order form"
            className="p-2 text-slate-400 hover:text-slate-700 rounded-lg"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            void handleFormSubmit(true);
          }}
          className="p-6 space-y-4 overflow-y-auto"
        >
          {error && (
            <div
              ref={errorBannerRef}
              role="alert"
              className="flex items-start gap-2.5 p-3 bg-red-50 border border-red-200 rounded-lg text-sm text-red-800"
            >
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          {editingOrder?.status === 'cancelled' && onReactivateOrder && (
            <div className="flex flex-wrap items-center justify-between gap-3 p-3 bg-slate-50 border border-slate-300 rounded-lg text-xs text-slate-800">
              <span>
                This order is currently <strong>cancelled</strong>. Reactivate it to return it to the Unassigned dispatch queue.
              </span>
              <button
                type="button"
                disabled={submitting}
                onClick={() => {
                  setSubmitting(true);
                  void onReactivateOrder(editingOrder.id)
                    .then(() => onClose())
                    .catch((err) =>
                      setError(extractFirestoreUserMessage(err, 'Could not reactivate order.'))
                    )
                    .finally(() => setSubmitting(false));
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-[#132a52] rounded-lg hover:bg-[#0e1f3d] disabled:opacity-50"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Reactivate Order
              </button>
            </div>
          )}

          {customers.length === 0 && !resolvedCustomerName && (
            <div className="flex items-start gap-2.5 p-3 bg-amber-50 border border-amber-200 rounded-lg text-sm text-amber-800">
              <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
              <span>Add at least one Customer under the Customers tab before logging orders.</span>
            </div>
          )}

          {sites.length === 0 && (
            <div className="flex items-start gap-2.5 p-3 bg-amber-50 border border-amber-200 rounded-lg text-sm text-amber-800">
              <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
              <span>Add at least one Delivery Site before logging transport orders.</span>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label htmlFor="order-lte" className="block text-xs font-medium text-slate-700 mb-1.5">
                LTE No.
                <RequiredMark />
              </label>
              <input
                id="order-lte"
                type="text"
                value={lteNumber}
                onChange={(e) => {
                  setLteTouched(true);
                  setLteNumber(e.target.value);
                }}
                className="w-full px-3 py-2 text-sm font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#132a52]"
              />
            </div>

            <div>
              <label htmlFor="order-so" className="block text-xs font-medium text-slate-700 mb-1.5">
                SO No. (Optional)
              </label>
              <input
                id="order-so"
                type="text"
                maxLength={FIELD_LIMITS.soNumberMax}
                value={soNumber}
                onChange={(e) => setSoNumber(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#132a52]"
              />
            </div>

            <div>
              <label htmlFor="order-cargo" className="block text-xs font-medium text-slate-700 mb-1.5">
                Product
                <RequiredMark />
              </label>
              <select
                id="order-cargo"
                value={cargoType}
                onChange={(e) => {
                  const nextProduct = e.target.value as ProductType;
                  const prevDefault = getDefaultTonsForProduct(cargoType);
                  const nextDefault = getDefaultTonsForProduct(nextProduct);
                  setCargoType(nextProduct);
                  const nextMatchingPickups = allPickupSource.filter((cp) =>
                    matchesSiteProduct(cp, nextProduct)
                  );
                  const nextMatchingSites = sites.filter((s) =>
                    matchesSiteProduct(s, nextProduct)
                  );
                  if (!editingOrder && !copyFromOrder && !pickupTouched) {
                    setPickupLocation(
                      pickDefaultPickupLocation(
                        nextMatchingPickups.length > 0 ? nextMatchingPickups : allPickupSource,
                        nextProduct
                      )
                    );
                  }
                  const nextCustomerId =
                    !editingOrder && !copyFromOrder && !customerTouched
                      ? pickDefaultCustomerId(sortedCustomers, nextProduct)
                      : customerId;
                  const nextCustomerName =
                    sortedCustomers.find((c) => c.id === nextCustomerId)?.name ??
                    resolvedCustomerName;
                  if (!editingOrder && !copyFromOrder && !customerTouched) {
                    setCustomerId(nextCustomerId);
                  }
                  // Compute updated stops so invalid sites for the new product switch automatically on new orders
                  const usedSiteIds = new Set<string>();
                  const mappedStops = stops.map((st) => {
                    if (!editingOrder && !copyFromOrder && nextMatchingSites.length > 0) {
                      const currentSite = siteMap.get(st.siteId);
                      const stillAllowed =
                        currentSite && matchesSiteProduct(currentSite, nextProduct);
                      if (stillAllowed) {
                        usedSiteIds.add(currentSite.id);
                        return st;
                      }
                      const replacement =
                        nextMatchingSites.find(
                          (s) => !usedSiteIds.has(s.id) || isMonsantoSite(s)
                        ) ?? nextMatchingSites[0];
                      usedSiteIds.add(replacement.id);
                      return { ...st, siteId: replacement.id };
                    }
                    return st;
                  });
                  const nextKohDefaults =
                    !editingOrder && !copyFromOrder
                      ? getKohOrderDefaults({
                          cargoType: nextProduct,
                          customerName: nextCustomerName,
                          siteNames: mappedStops.map((st) => siteMap.get(st.siteId)?.name),
                        })
                      : null;
                  if (!editingOrder && !copyFromOrder && !notesTouched) {
                    if (nextKohDefaults) {
                      setNotes(nextKohDefaults.notes);
                    } else if (notes === 'k1' || notes === 'k8') {
                      setNotes('');
                    }
                  }
                  if (!editingOrder && nextDefault > 0) {
                    const effectiveTons = nextKohDefaults
                      ? nextKohDefaults.volumeTons
                      : nextDefault;
                    setStops(
                      mappedStops.map((st) => {
                        const cur = Number(st.volumeTons);
                        if (
                          !st.volumeTons.trim() ||
                          cur === prevDefault ||
                          cur === 18 ||
                          cur === 20 ||
                          cur === 24 ||
                          cur === 25
                        ) {
                          return { ...st, volumeTons: String(effectiveTons) };
                        }
                        return st;
                      })
                    );
                  } else if (!editingOrder && !copyFromOrder) {
                    setStops(mappedStops);
                  }
                }}
                className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
              >
                {productOptions.map((cargo) => (
                  <option key={cargo} value={cargo}>
                    {cargo}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label htmlFor="order-customer" className="block text-xs font-medium text-slate-700 mb-1.5">
              Customer
              <RequiredMark />
            </label>
            <select
              id="order-customer"
              value={customerId}
              onChange={(e) => {
                const nextCustId = e.target.value;
                setCustomerId(nextCustId);
                setCustomerTouched(true);
                if (!editingOrder && !copyFromOrder) {
                  const nextCustName =
                    sortedCustomers.find((c) => c.id === nextCustId)?.name ?? '';
                  const nextKohDefaults = getKohOrderDefaults({
                    cargoType,
                    customerName: nextCustName,
                    siteNames: stops.map((st) => siteMap.get(st.siteId)?.name),
                  });
                  if (nextKohDefaults) {
                    setStops((prev) =>
                      prev.map((st) => {
                        const cur = Number(st.volumeTons);
                        if (
                          !st.volumeTons.trim() ||
                          cur === 18 ||
                          cur === 20 ||
                          cur === 24 ||
                          cur === 25
                        ) {
                          return { ...st, volumeTons: String(nextKohDefaults.volumeTons) };
                        }
                        return st;
                      })
                    );
                    if (!notesTouched) setNotes(nextKohDefaults.notes);
                  } else if (!notesTouched && (notes === 'k1' || notes === 'k8')) {
                    setNotes('');
                  }
                }
              }}
              className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
            >
              {sortedCustomers.length === 0 && !editingOrder?.customerName && (
                <option value="">No customers added yet</option>
              )}
              {editingOrder?.customerName && customerId === LEGACY_CUSTOMER_OPTION && (
                <option value={LEGACY_CUSTOMER_OPTION}>
                  {editingOrder.customerName} (Legacy entry)
                </option>
              )}
              {sortedCustomers.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label
                htmlFor="order-collection-date"
                className="block text-xs font-medium text-slate-700 mb-1.5"
              >
                Collection Date
                <RequiredMark />
              </label>
              <input
                id="order-collection-date"
                type="date"
                value={collectionDate}
                onChange={(e) => {
                  setCollectionTouched(true);
                  setCollectionDate(e.target.value);
                }}
                className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#132a52]"
              />
            </div>

            <div>
              <label
                htmlFor="order-delivery-date"
                className="block text-xs font-medium text-slate-700 mb-1.5"
              >
                Delivery Date
                <RequiredMark />
              </label>
              <input
                id="order-delivery-date"
                type="date"
                min={collectionDate || undefined}
                value={deliveryDate}
                onChange={(e) => {
                  const nextDate = e.target.value;
                  setDeliveryDate(nextDate);
                  if (!editingOrder && !lteTouched && (initialDriverId || initialTruckId) && nextDate) {
                    setLteNumber(
                      suggestTripLteNumber(existingOrdersRef.current, {
                        deliveryDate: nextDate,
                        driverId: initialDriverId,
                        truckId: initialTruckId,
                      })
                    );
                  }
                }}
                className={`w-full px-3 py-2 text-sm font-mono tabular-nums bg-white border rounded-lg focus:outline-none focus:ring-2 focus:ring-[#132a52] ${
                  deliveryDate && collectionDate && deliveryDate < collectionDate
                    ? 'border-red-500 bg-red-50/40'
                    : 'border-slate-300'
                }`}
              />
              {deliveryDate && collectionDate && deliveryDate < collectionDate && (
                <p className="text-[11px] font-medium text-red-700 mt-1">
                  Delivery date cannot be earlier than collection date.
                </p>
              )}
            </div>
          </div>

          <div>
            <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
              <label htmlFor="order-pickup" className="block text-xs font-medium text-slate-700">
                Pickup Location
                <RequiredMark />
              </label>
              {hiddenPickupCount > 0 &&
                (productFilteredPickupSource.length === 0 ? (
                  <span className="text-[11px] font-medium text-slate-500">
                    No pickups tagged for {cargoType} · Showing all {allPickupSource.length}
                  </span>
                ) : (
                  <button
                    type="button"
                    onClick={() => setShowAllPickups((prev) => !prev)}
                    className="text-[11px] font-medium text-[#132a52] hover:underline"
                  >
                    {showAllPickups
                      ? `Filter to ${cargoType} (${productFilteredPickupSource.length})`
                      : `Showing ${productFilteredPickupSource.length} of ${allPickupSource.length} for ${cargoType} · Show all`}
                  </button>
                ))}
            </div>
            <select
              id="order-pickup"
              value={pickupLocation}
              onChange={(e) => {
                setPickupLocation(e.target.value);
                setPickupTouched(true);
              }}
              className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#132a52]"
            >
              {pickupOptionsFlat.length === 0 && !pickupLocation.trim() && (
                <option value="">No pickup locations configured</option>
              )}
              {pickupLocation.trim() &&
                !pickupOptionsFlat.some(
                  (cp) => cp.name.trim().toLowerCase() === pickupLocation.trim().toLowerCase()
                ) && (
                  <optgroup label="Current / Other Location">
                    <option value={pickupLocation}>{pickupLocation}</option>
                  </optgroup>
                )}
              {groupedPickupPoints.map((group) => (
                <optgroup key={group.key} label={group.label}>
                  {group.collectionPoints.map((cp) => (
                    <option key={cp.id} value={cp.name}>
                      {cp.name}
                    </option>
                  ))}
                </optgroup>
              ))}
            </select>
            {(needsCcmEntry || needsJurongIsland || matchedCp?.sicNeeded) && (
              <p className="text-[11px] font-medium text-blue-700 mt-1">
                {matchedCp
                  ? `Matched Pickup Location (${matchedCp.name})`
                  : 'Pickup compliance'}
                {needsCcmEntry ? ' · CCM Entry Pass required' : ''}
                {needsJurongIsland ? ' · Jurong Island Pass required' : ''}
                {matchedCp?.sicNeeded && matchedCp.sicTrainingKey
                  ? ` · SIC: ${matchedCp.sicTrainingKey}`
                  : ''}
              </p>
            )}
          </div>

          <div className="space-y-2.5 border border-slate-200 rounded-xl p-4 bg-slate-50/60">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-xs font-semibold text-slate-900">
                  Delivery Sites (Shared Load Supported)
                </h3>
                <p className="text-xs text-slate-500">
                  {isCargo
                    ? 'CARGO loads are described freely (pallets, IBC totes, drums) across 1 or more delivery sites.'
                    : 'Add 2 or more delivery sites if this order shares tonnage across multiple stops.'}
                </p>
                {hiddenSiteCount > 0 &&
                  (productFilteredSites.length === 0 ? (
                    <span className="mt-1 inline-block text-[11px] font-medium text-slate-500">
                      No sites tagged for {cargoType} · Showing all {sites.length}
                    </span>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setShowAllSites((prev) => !prev)}
                      className="mt-1 text-[11px] font-medium text-[#132a52] hover:underline"
                    >
                      {showAllSites
                        ? `Filter to ${cargoType} (${productFilteredSites.length})`
                        : `Showing ${productFilteredSites.length} of ${sites.length} for ${cargoType} · Show all`}
                    </button>
                  ))}
              </div>
              <button
                type="button"
                disabled={
                  sites.length === 0 ||
                  stops.length >= FIELD_LIMITS.maxStops ||
                  (stops.length >= sites.length && !sites.some((s) => isMonsantoSite(s)))
                }
                onClick={handleAddStop}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-blue-700 bg-white border border-blue-200 rounded-lg hover:bg-blue-50 disabled:opacity-50 whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" />
                Add Shared Site
              </button>
            </div>

            <div className="space-y-2">
              {stops.map((stop, idx) => {
                const otherPickedIds = new Set(
                  stops
                    .filter((other) => other.key !== stop.key && other.siteId)
                    .map((other) => other.siteId)
                );
                const availableSitesForStop = sites.filter(
                  (site) =>
                    site.id === stop.siteId ||
                    (effectiveSites.includes(site) &&
                      (!otherPickedIds.has(site.id) || isMonsantoSite(site)))
                );
                return (
                <div
                  key={stop.key}
                  className={`grid grid-cols-1 ${
                    isCargo ? 'sm:grid-cols-[1fr_200px_auto]' : 'sm:grid-cols-[1fr_120px_auto]'
                  } gap-2 items-end bg-white p-2.5 border border-slate-200 rounded-lg`}
                >
                  <div>
                    <label
                      htmlFor={`stop-site-${stop.key}`}
                      className="flex items-center gap-2 text-[11px] font-medium text-slate-600 mb-1"
                    >
                      <span>
                        Place #{idx + 1} · Delivery Site
                        <RequiredMark />
                      </span>
                      {stops.length > 1 && lteNumber.trim() && (
                        <span className="font-mono text-[10px] font-semibold text-[#132a52] bg-[#e8eef7] border border-[#c5d3e8] px-1.5 py-0.5 rounded">
                          {getStopLteLabel(lteNumber, idx, stops.length)}
                        </span>
                      )}
                    </label>
                    <DeliverySitePicker
                      id={`stop-site-${stop.key}`}
                      value={stop.siteId}
                      sites={availableSitesForStop}
                      deliveryAreas={deliveryAreas}
                      products={products}
                      onChange={(nextSiteId) =>
                        handleUpdateStop(stop.key, { siteId: nextSiteId })
                      }
                    />
                  </div>

                  {isCargo ? (
                    <div>
                      <label
                        htmlFor={`stop-cargo-text-${stop.key}`}
                        className="block text-[11px] font-medium text-slate-600 mb-1"
                      >
                        CARGO Load
                        <RequiredMark />
                      </label>
                      <input
                        id={`stop-cargo-text-${stop.key}`}
                        type="text"
                        value={stop.cargoText}
                        onChange={(e) => handleUpdateStop(stop.key, { cargoText: e.target.value })}
                        className="w-full px-2.5 py-1.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#132a52]"
                      />
                    </div>
                  ) : (
                    <div>
                      <label
                        htmlFor={`stop-tons-${stop.key}`}
                        className="block text-[11px] font-medium text-slate-600 mb-1"
                      >
                        Tons
                        <RequiredMark />
                      </label>
                      <input
                        id={`stop-tons-${stop.key}`}
                        type="number"
                        min={0.1}
                        max={100}
                        step={0.1}
                        value={stop.volumeTons}
                        onChange={(e) => handleUpdateStop(stop.key, { volumeTons: e.target.value })}
                        className="w-full px-2.5 py-1.5 text-sm font-mono tabular-nums bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                      />
                    </div>
                  )}

                  <button
                    type="button"
                    disabled={stops.length <= 1}
                    onClick={() => handleRemoveStop(stop.key)}
                    aria-label={`Remove place #${idx + 1}`}
                    className="p-2 text-slate-400 hover:text-red-700 disabled:opacity-30 rounded-lg"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
                );
              })}
            </div>

            <div className="pt-1 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
              <span>
                Permits:{' '}
                <strong className="text-slate-800">
                  {anySicNeeded ? 'SIC Needed' : 'No SIC'}
                </strong>
                {needsCcmEntry ? ' · CCM Entry Pass' : ''}
                {needsJurongIsland ? ' · Jurong Island Pass' : ''}
                {' · '}
                {anyHazmatNeeded ? 'Hazmat' : 'Standard'}
              </span>
              {isCargo ? (
                <span className="font-semibold text-slate-900 tabular-nums">
                  CARGO Description ({stops.length} {stops.length === 1 ? 'place' : 'places'})
                </span>
              ) : (
                <span className="font-mono font-semibold text-slate-900 tabular-nums">
                  {totalTons} Tons · Est. {estimatedLiters.toLocaleString()} L (SG{' '}
                  {specificGravity.toFixed(2)})
                </span>
              )}
            </div>
          </div>

          <div>
            <label htmlFor="order-notes" className="block text-xs font-medium text-slate-700 mb-1.5">
              Order Notes (Optional)
            </label>
            <textarea
              id="order-notes"
              rows={2}
              value={notes}
              onChange={(e) => {
                setNotes(e.target.value);
                setNotesTouched(true);
              }}
              className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#132a52]"
            />
          </div>

          <div className="pt-2 flex flex-wrap items-center justify-end gap-3 border-t border-slate-200">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 whitespace-nowrap shrink-0"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={submitting || missingPrereqs}
              onClick={() => void handleFormSubmit(false)}
              className="px-4 py-2 text-sm font-medium text-slate-800 bg-slate-100 rounded-lg hover:bg-slate-200 disabled:opacity-50 whitespace-nowrap shrink-0"
            >
              {editingOrder ? 'Save Changes' : 'Save Unassigned'}
            </button>
            <button
              type="submit"
              disabled={submitting || missingPrereqs}
              className="px-4 py-2 text-sm font-medium text-white bg-[#132a52] rounded-lg hover:bg-[#0e1f3d] disabled:opacity-50 whitespace-nowrap shrink-0"
            >
              {submitting
                ? 'Saving...'
                : editingOrder
                ? 'Save & Assign Unit'
                : 'Save & Assign Unit'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
