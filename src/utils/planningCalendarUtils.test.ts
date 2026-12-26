import test from 'node:test';
import assert from 'node:assert/strict';
import { createLocalSeedDataset } from '../data/seedData';
import {
  buildBoardScheduleData,
  buildFleetScheduleRows,
  groupFleetRowsByProduct,
  sortOrdersProductFirst,
} from './planningCalendarUtils';
import type { TransportOrder } from '../types/logistics';

function makeOrder(
  seedOrder: TransportOrder,
  overrides: Partial<TransportOrder>
): TransportOrder {
  return {
    ...seedOrder,
    ...overrides,
  };
}

test('sortOrdersProductFirst orders same-day orders by product order before LTE number', () => {
  const seed = createLocalSeedDataset('u_test');
  const template = seed.orders[0];
  const oHypo = makeOrder(template, {
    id: 'o_hypo',
    lteNumber: '46001',
    cargoType: 'HYPO',
    deliveryDate: '2026-12-22',
    collectionDate: '2026-12-22',
  });
  const oCsl = makeOrder(template, {
    id: 'o_csl',
    lteNumber: '46099',
    cargoType: 'CSL',
    deliveryDate: '2026-12-22',
    collectionDate: '2026-12-22',
  });
  const oHcl = makeOrder(template, {
    id: 'o_hcl',
    lteNumber: '46050',
    cargoType: 'HCL',
    deliveryDate: '2026-12-22',
    collectionDate: '2026-12-22',
  });

  const sorted = sortOrdersProductFirst([oHypo, oCsl, oHcl], seed.products);
  assert.deepEqual(
    sorted.map((o) => o.id),
    ['o_csl', 'o_hcl', 'o_hypo']
  );
});

test('buildBoardScheduleData places cross-product orders under product rows first and puts product placeholder in driver home cell', () => {
  const seed = createLocalSeedDataset('u_test');
  const sharil =
    seed.drivers.find((d) => /sharil/i.test(d.name) && d.mainTruckId) ??
    seed.drivers.find((d) => {
      const t = seed.trucks.find((tr) => tr.id === d.mainTruckId);
      return t && t.mainProduct !== 'CSL';
    })!;
  const sharilTruck = seed.trucks.find((t) => t.id === sharil.mainTruckId)!;
  assert.notEqual(sharilTruck.mainProduct, 'CSL');

  const cslTruck = seed.trucks.find((t) => t.mainProduct === 'CSL' && t.id !== sharilTruck.id)!;
  const baseRows = buildFleetScheduleRows({
    drivers: seed.drivers,
    trucks: seed.trucks,
    trailers: seed.trailers,
    tanks: seed.tanks,
    vehicleExpiryRecords: seed.vehicleExpiryRecords,
    products: seed.products,
  });

  const sharilHomeRow = baseRows.find((r) => r.driver?.id === sharil.id)!;
  assert.notEqual(sharilHomeRow.productGroup, 'CSL');

  const template = seed.orders[0];
  // Case 1: Sharil drives his own non-CSL truck to carry a CSL order on 2026-12-22
  const ownTruckCslOrder = makeOrder(template, {
    id: 'ord_sharil_csl_own',
    lteNumber: '46500',
    cargoType: 'CSL',
    collectionDate: '2026-12-22',
    deliveryDate: '2026-12-22',
    status: 'assigned',
    assignedDriverId: sharil.id,
    assignedTruckId: sharilTruck.id,
  });

  // Case 2: Sharil drives a CSL truck to carry a CSL order on 2026-12-23
  const cslTruckCslOrder = makeOrder(template, {
    id: 'ord_sharil_csl_other_truck',
    lteNumber: '46501',
    cargoType: 'CSL',
    collectionDate: '2026-12-23',
    deliveryDate: '2026-12-23',
    status: 'assigned',
    assignedDriverId: sharil.id,
    assignedTruckId: cslTruck.id,
  });

  // Case 3: Cancelled cross-product order should NOT produce a placeholder
  const cancelledOrder = makeOrder(template, {
    id: 'ord_sharil_csl_cancelled',
    lteNumber: '46502',
    cargoType: 'CSL',
    collectionDate: '2026-12-24',
    deliveryDate: '2026-12-24',
    status: 'cancelled',
    assignedDriverId: sharil.id,
    assignedTruckId: sharilTruck.id,
  });

  const boardDates = ['2026-12-22', '2026-12-23', '2026-12-24'];
  const board = buildBoardScheduleData({
    orders: [ownTruckCslOrder, cslTruckCslOrder, cancelledOrder],
    boardDates,
    baseRows,
    drivers: seed.drivers,
    trucks: seed.trucks,
    trailers: seed.trailers,
    tanks: seed.tanks,
    vehicleExpiryRecords: seed.vehicleExpiryRecords,
    products: seed.products,
  });

  // Both CSL orders are placed in rows belonging to CSL product group, never in Sharil's home row
  assert.equal(board.deliveryMap.get(`${sharilHomeRow.rowId}__2026-12-22`), undefined);
  assert.equal(board.deliveryMap.get(`${sharilHomeRow.rowId}__2026-12-23`), undefined);

  const placedRow1Id = board.orderPlacedRowMap.get(ownTruckCslOrder.id)!;
  const placedRow1 = board.allRows.find((r) => r.rowId === placedRow1Id)!;
  assert.equal(placedRow1.productGroup, 'CSL');
  assert.equal(placedRow1.isCrossProductRow, true);
  assert.equal(board.deliveryMap.get(`${placedRow1Id}__2026-12-22`)?.length, 1);

  const placedRow2Id = board.orderPlacedRowMap.get(cslTruckCslOrder.id)!;
  const placedRow2 = board.allRows.find((r) => r.rowId === placedRow2Id)!;
  assert.equal(placedRow2.productGroup, 'CSL');
  assert.equal(board.deliveryMap.get(`${placedRow2Id}__2026-12-23`)?.length, 1);

  // Sharil's home cells on Dec 22 and Dec 23 show 'CSL' placeholder; Dec 24 (cancelled) does not
  const ph22 = board.otherProductPlaceholderMap.get(`${sharilHomeRow.rowId}__2026-12-22`);
  assert.ok(ph22 && ph22.length === 1);
  assert.equal(ph22[0].product, 'CSL');
  assert.equal(ph22[0].isPreloadOnly, false);

  const ph23 = board.otherProductPlaceholderMap.get(`${sharilHomeRow.rowId}__2026-12-23`);
  assert.ok(ph23 && ph23.length === 1);
  assert.equal(ph23[0].product, 'CSL');

  assert.equal(board.otherProductPlaceholderMap.get(`${sharilHomeRow.rowId}__2026-12-24`), undefined);

  // Grouped rows put permanent CSL rows before cross-product CSL rows
  const grouped = groupFleetRowsByProduct(board.allRows, seed.products);
  const cslGroup = grouped.find((g) => g.product === 'CSL')!;
  const lastRow = cslGroup.rows[cslGroup.rows.length - 1];
  assert.equal(lastRow.rowId, placedRow1Id);
});

test('buildBoardScheduleData packs cross-product extra orders into the 1st available extra row per day', () => {
  const seed = createLocalSeedDataset('u_test');
  const nonCslTrucks = seed.trucks.filter((t) => t.mainProduct !== 'CSL');
  assert.ok(nonCslTrucks.length >= 3);
  const [trkA, trkB, trkC] = nonCslTrucks;
  const drvFor = (truckId: string) => seed.drivers.find((d) => d.mainTruckId === truckId);
  const drvA = drvFor(trkA.id);
  const drvB = drvFor(trkB.id);
  const drvC = drvFor(trkC.id);

  const baseRows = buildFleetScheduleRows({
    drivers: seed.drivers,
    trucks: seed.trucks,
    trailers: seed.trailers,
    tanks: seed.tanks,
    vehicleExpiryRecords: seed.vehicleExpiryRecords,
    products: seed.products,
  });

  const template = seed.orders[0];
  // 22/12: 2 extra CSL orders (fills extra row 1 and extra row 2)
  const ord22A = makeOrder(template, {
    id: 'ord_22_a',
    lteNumber: '46601',
    cargoType: 'CSL',
    collectionDate: '2026-12-22',
    deliveryDate: '2026-12-22',
    status: 'assigned',
    assignedTruckId: trkA.id,
    assignedDriverId: drvA?.id ?? '',
  });
  const ord22B = makeOrder(template, {
    id: 'ord_22_b',
    lteNumber: '46602',
    cargoType: 'CSL',
    collectionDate: '2026-12-22',
    deliveryDate: '2026-12-22',
    status: 'assigned',
    assignedTruckId: trkB.id,
    assignedDriverId: drvB?.id ?? '',
  });
  // 24/12: 1 extra CSL order from a 3rd truck (JTP scenario) MUST go into extra row 1, NOT extra row 2 or 3
  const ord24C = makeOrder(template, {
    id: 'ord_24_c',
    lteNumber: '46603',
    cargoType: 'CSL',
    collectionDate: '2026-12-24',
    deliveryDate: '2026-12-24',
    status: 'assigned',
    assignedTruckId: trkC.id,
    assignedDriverId: drvC?.id ?? '',
  });

  // 25/12->26/12: preload on 25/12 + delivery on 26/12 should stay in slot 1 alongside no other order
  const ord26Preload = makeOrder(template, {
    id: 'ord_26_preload',
    lteNumber: '46604',
    cargoType: 'CSL',
    collectionDate: '2026-12-25',
    deliveryDate: '2026-12-26',
    status: 'assigned',
    assignedTruckId: trkC.id,
    assignedDriverId: drvC?.id ?? '',
  });
  // 25/12 single delivery collides with ord26Preload's preload cell -> goes into slot 2
  const ord25B = makeOrder(template, {
    id: 'ord_25_b',
    lteNumber: '46605',
    cargoType: 'CSL',
    collectionDate: '2026-12-25',
    deliveryDate: '2026-12-25',
    status: 'assigned',
    assignedTruckId: trkB.id,
    assignedDriverId: drvB?.id ?? '',
  });

  const boardDates = ['2026-12-22', '2026-12-23', '2026-12-24', '2026-12-25', '2026-12-26'];
  const board = buildBoardScheduleData({
    orders: [ord22A, ord22B, ord24C, ord26Preload, ord25B],
    boardDates,
    baseRows,
    drivers: seed.drivers,
    trucks: seed.trucks,
    trailers: seed.trailers,
    tanks: seed.tanks,
    vehicleExpiryRecords: seed.vehicleExpiryRecords,
    products: seed.products,
  });

  const extraCslRows = board.allRows.filter((r) => r.isCrossProductRow && r.productGroup === 'CSL');
  // Peak simultaneous extra orders on any day is 2, so ONLY 2 extra rows are created (not 3!)
  assert.equal(extraCslRows.length, 2);
  assert.equal(extraCslRows[0].rowId, 'xprod_CSL_slot_1');
  assert.equal(extraCslRows[1].rowId, 'xprod_CSL_slot_2');

  assert.equal(board.orderPlacedRowMap.get(ord22A.id), 'xprod_CSL_slot_1');
  assert.equal(board.orderPlacedRowMap.get(ord22B.id), 'xprod_CSL_slot_2');
  // JTP's single order on 24/12 lands in the 1st extra row!
  assert.equal(board.orderPlacedRowMap.get(ord24C.id), 'xprod_CSL_slot_1');
  // Preload on 25/12 does NOT block 26/12 from using slot 1, so both stay in slot 1 with zero empty gaps
  assert.equal(board.orderPlacedRowMap.get(ord25B.id), 'xprod_CSL_slot_1');
  assert.equal(board.orderPlacedRowMap.get(ord26Preload.id), 'xprod_CSL_slot_1');
  assert.equal(board.preloadMap.get('xprod_CSL_slot_1__2026-12-25')?.length, 1);
});

test('buildBoardScheduleData packs extra orders into the 1st available extra row across all products (KOH, HCL, HYPO, H2SO4, CARGO)', () => {
  const seed = createLocalSeedDataset('u_test');
  const baseRows = buildFleetScheduleRows({
    drivers: seed.drivers,
    trucks: seed.trucks,
    trailers: seed.trailers,
    tanks: seed.tanks,
    vehicleExpiryRecords: seed.vehicleExpiryRecords,
    products: seed.products,
  });
  const template = seed.orders[0];
  const boardDates = ['2026-12-22', '2026-12-23', '2026-12-24'];
  const allProducts = ['KOH', 'HCL', 'HYPO', 'H2SO4', 'CARGO'] as const;

  const orders: TransportOrder[] = [];
  for (const prod of allProducts) {
    const otherTrucks = seed.trucks.filter(
      (t) => (t.mainProduct || '').toUpperCase() !== prod
    );
    assert.ok(otherTrucks.length >= 3, `Need 3 non-${prod} trucks`);
    const [trk1, trk2, trk3] = otherTrucks;
    const drvFor = (truckId: string) => seed.drivers.find((d) => d.mainTruckId === truckId)?.id ?? '';

    orders.push(
      makeOrder(template, {
        id: `ord_${prod}_22_1`,
        lteNumber: `47${prod}1`,
        cargoType: prod,
        collectionDate: '2026-12-22',
        deliveryDate: '2026-12-22',
        status: 'assigned',
        assignedTruckId: trk1.id,
        assignedDriverId: drvFor(trk1.id),
      }),
      makeOrder(template, {
        id: `ord_${prod}_22_2`,
        lteNumber: `47${prod}2`,
        cargoType: prod,
        collectionDate: '2026-12-22',
        deliveryDate: '2026-12-22',
        status: 'assigned',
        assignedTruckId: trk2.id,
        assignedDriverId: drvFor(trk2.id),
      }),
      makeOrder(template, {
        id: `ord_${prod}_24_1`,
        lteNumber: `47${prod}3`,
        cargoType: prod,
        collectionDate: '2026-12-24',
        deliveryDate: '2026-12-24',
        status: 'assigned',
        assignedTruckId: trk3.id,
        assignedDriverId: drvFor(trk3.id),
      })
    );
  }

  const board = buildBoardScheduleData({
    orders,
    boardDates,
    baseRows,
    drivers: seed.drivers,
    trucks: seed.trucks,
    trailers: seed.trailers,
    tanks: seed.tanks,
    vehicleExpiryRecords: seed.vehicleExpiryRecords,
    products: seed.products,
  });

  for (const prod of allProducts) {
    const extraRows = board.allRows.filter(
      (r) => r.isCrossProductRow && r.productGroup.toUpperCase() === prod
    );
    assert.equal(extraRows.length, 2, `${prod} should only create 2 extra rows`);
    assert.equal(extraRows[0].rowId, `xprod_${prod}_slot_1`);
    assert.equal(extraRows[1].rowId, `xprod_${prod}_slot_2`);
    assert.equal(board.orderPlacedRowMap.get(`ord_${prod}_22_1`), `xprod_${prod}_slot_1`);
    assert.equal(board.orderPlacedRowMap.get(`ord_${prod}_22_2`), `xprod_${prod}_slot_2`);
    assert.equal(board.orderPlacedRowMap.get(`ord_${prod}_24_1`), `xprod_${prod}_slot_1`);
  }
});

test('buildBoardScheduleData prevents preload cascades from creating unnecessary extra rows or empty slot_1 cells and puts active orders before cancelled ones', () => {
  const seed = createLocalSeedDataset('u_test');
  const baseRows = buildFleetScheduleRows({
    drivers: seed.drivers,
    trucks: seed.trucks,
    trailers: seed.trailers,
    tanks: seed.tanks,
    vehicleExpiryRecords: seed.vehicleExpiryRecords,
    products: seed.products,
  });
  const template = seed.orders[0];
  const nonKohTrucks = seed.trucks.filter((t) => (t.mainProduct || '').toUpperCase() !== 'KOH');
  assert.ok(nonKohTrucks.length >= 2);
  const [trkA, trkB] = nonKohTrucks;
  const drvFor = (truckId: string) => seed.drivers.find((d) => d.mainTruckId === truckId)?.id ?? '';

  // 15/12: 2 extra deliveries (fills slot_1 and slot_2)
  // 16/12: 1 cancelled extra (earlier LTE!) + 1 active preload order (15/12 -> 16/12 evonik)
  // 20/12: 2 extra deliveries
  // 21/12: 1 active preload order (20/12 -> 21/12)
  // 25/12: 2 extra deliveries
  // 26/12: 1 active preload order (25/12 -> 26/12 evonik)
  // 27/12: 1 preload-only order (27/12 -> 28/12)
  const orders: TransportOrder[] = [
    makeOrder(template, {
      id: 'k_15_1',
      lteNumber: '48001',
      cargoType: 'KOH',
      collectionDate: '2026-12-15',
      deliveryDate: '2026-12-15',
      status: 'assigned',
      assignedTruckId: trkA.id,
      assignedDriverId: drvFor(trkA.id),
    }),
    makeOrder(template, {
      id: 'k_15_2',
      lteNumber: '48002',
      cargoType: 'KOH',
      collectionDate: '2026-12-15',
      deliveryDate: '2026-12-15',
      status: 'assigned',
      assignedTruckId: trkB.id,
      assignedDriverId: drvFor(trkB.id),
    }),
    makeOrder(template, {
      id: 'k_16_cancelled',
      lteNumber: '48003',
      cargoType: 'KOH',
      collectionDate: '2026-12-16',
      deliveryDate: '2026-12-16',
      status: 'cancelled',
      assignedTruckId: trkA.id,
      assignedDriverId: drvFor(trkA.id),
    }),
    makeOrder(template, {
      id: 'k_16_evonik',
      lteNumber: '48004',
      cargoType: 'KOH',
      customerName: 'Evonik',
      collectionDate: '2026-12-15',
      deliveryDate: '2026-12-16',
      status: 'assigned',
      assignedTruckId: trkB.id,
      assignedDriverId: drvFor(trkB.id),
    }),
    makeOrder(template, {
      id: 'k_20_1',
      lteNumber: '48005',
      cargoType: 'KOH',
      collectionDate: '2026-12-20',
      deliveryDate: '2026-12-20',
      status: 'assigned',
      assignedTruckId: trkA.id,
      assignedDriverId: drvFor(trkA.id),
    }),
    makeOrder(template, {
      id: 'k_20_2',
      lteNumber: '48006',
      cargoType: 'KOH',
      collectionDate: '2026-12-20',
      deliveryDate: '2026-12-20',
      status: 'assigned',
      assignedTruckId: trkB.id,
      assignedDriverId: drvFor(trkB.id),
    }),
    makeOrder(template, {
      id: 'k_21_preload',
      lteNumber: '48007',
      cargoType: 'KOH',
      collectionDate: '2026-12-20',
      deliveryDate: '2026-12-21',
      status: 'assigned',
      assignedTruckId: trkA.id,
      assignedDriverId: drvFor(trkA.id),
    }),
    makeOrder(template, {
      id: 'k_25_1',
      lteNumber: '48008',
      cargoType: 'KOH',
      collectionDate: '2026-12-25',
      deliveryDate: '2026-12-25',
      status: 'assigned',
      assignedTruckId: trkA.id,
      assignedDriverId: drvFor(trkA.id),
    }),
    makeOrder(template, {
      id: 'k_25_2',
      lteNumber: '48009',
      cargoType: 'KOH',
      collectionDate: '2026-12-25',
      deliveryDate: '2026-12-25',
      status: 'assigned',
      assignedTruckId: trkB.id,
      assignedDriverId: drvFor(trkB.id),
    }),
    makeOrder(template, {
      id: 'k_26_evonik',
      lteNumber: '48010',
      cargoType: 'KOH',
      customerName: 'Evonik',
      collectionDate: '2026-12-25',
      deliveryDate: '2026-12-26',
      status: 'assigned',
      assignedTruckId: trkB.id,
      assignedDriverId: drvFor(trkB.id),
    }),
    makeOrder(template, {
      id: 'k_28_preload_edge',
      lteNumber: '48011',
      cargoType: 'KOH',
      collectionDate: '2026-12-27',
      deliveryDate: '2026-12-28',
      status: 'assigned',
      assignedTruckId: trkA.id,
      assignedDriverId: drvFor(trkA.id),
    }),
  ];

  const boardDates = Array.from({ length: 14 }, (_, i) => `2026-12-${String(14 + i).padStart(2, '0')}`);
  const board = buildBoardScheduleData({
    orders,
    boardDates,
    baseRows,
    drivers: seed.drivers,
    trucks: seed.trucks,
    trailers: seed.trailers,
    tanks: seed.tanks,
    vehicleExpiryRecords: seed.vehicleExpiryRecords,
    products: seed.products,
  });

  const extraKohRows = board.allRows.filter(
    (r) => r.isCrossProductRow && r.productGroup.toUpperCase() === 'KOH'
  );
  // Peak deliveries on any single day is 2, so ONLY 2 extra rows may be created!
  assert.equal(extraKohRows.length, 2);
  // Active orders always fill slot_1 first, even with prior-day preloads and earlier-LTE cancelled orders!
  assert.equal(board.orderPlacedRowMap.get('k_16_evonik'), 'xprod_KOH_slot_1');
  assert.equal(board.orderPlacedRowMap.get('k_16_cancelled'), 'xprod_KOH_slot_2');
  assert.equal(board.orderPlacedRowMap.get('k_21_preload'), 'xprod_KOH_slot_1');
  assert.equal(board.orderPlacedRowMap.get('k_26_evonik'), 'xprod_KOH_slot_1');
  assert.equal(board.orderPlacedRowMap.get('k_28_preload_edge'), 'xprod_KOH_slot_1');
});
