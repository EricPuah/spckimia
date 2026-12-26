import {
  EMPTY_VEHICLE_EXPIRY_DATES,
  WORKSPACE_ID,
  type DieselCard,
  type VehicleExpiryDates,
  type VehicleExpiryRecord,
} from '../types/logistics';

interface RawDieselCardRow {
  unitCode: string;
  provider: 'PETRON' | 'SHELL';
  vehiclePlate: string;
  cardNo: string;
  pinNo: string;
  expDate: string;
  driverName: string;
  remark: string;
}

const RAW_DIESEL_CARDS: readonly RawDieselCardRow[] = [
  // PETRON (21 rows)
  { unitCode: 'SPC 01', provider: 'PETRON', vehiclePlate: 'JQA5838', cardNo: '7825057 301456 000311', pinNo: '0648', expDate: '2029-04', driverName: 'NOH', remark: '' },
  { unitCode: 'SPC 02', provider: 'PETRON', vehiclePlate: 'JQH7838', cardNo: '7825057 301456 000394', pinNo: '6004', expDate: '2029-04', driverName: 'HAKIMI', remark: '' },
  { unitCode: 'SPC 03', provider: 'PETRON', vehiclePlate: 'JQT4838', cardNo: '7825057 301456 000428', pinNo: '1714', expDate: '2029-04', driverName: 'HISHAMUDDIN', remark: '' },
  { unitCode: 'SPC 06', provider: 'PETRON', vehiclePlate: 'JSJ6838', cardNo: '7825057 301456 000360', pinNo: '8557', expDate: '2029-04', driverName: 'SAHRIZAL', remark: '' },
  { unitCode: 'SPC 07', provider: 'PETRON', vehiclePlate: 'JSN9988', cardNo: '7825057 301456 000410', pinNo: '6827', expDate: '2029-04', driverName: 'SPARE', remark: '' },
  { unitCode: 'SPC 08', provider: 'PETRON', vehiclePlate: 'JST8838', cardNo: '7825057 301456 000501', pinNo: '8595', expDate: '2031-03', driverName: 'ISMAWI', remark: '' },
  { unitCode: 'SPC 09', provider: 'PETRON', vehiclePlate: 'JTP9838', cardNo: '7825057 301456 000436', pinNo: '5517', expDate: '2029-04', driverName: 'NASIR', remark: '' },
  { unitCode: 'SPC 010', provider: 'PETRON', vehiclePlate: 'JTS1038', cardNo: '7825057 301456 000303', pinNo: '3197', expDate: '2029-04', driverName: 'RAHIM', remark: '' },
  { unitCode: 'SPC 011', provider: 'PETRON', vehiclePlate: 'JUG9138', cardNo: '7825057 301456 000329', pinNo: '6346', expDate: '2029-04', driverName: 'SPARE', remark: 'PASS TO MAWI ON 2/4/26' },
  { unitCode: 'SPC 012', provider: 'PETRON', vehiclePlate: 'JUH1238', cardNo: '7825057 301456 000352', pinNo: '8756', expDate: '2029-04', driverName: 'FAZDLI', remark: '' },
  { unitCode: 'SPC 013', provider: 'PETRON', vehiclePlate: 'JVN5138', cardNo: '7825057 301456 000386', pinNo: '7781', expDate: '2029-04', driverName: 'SPARE', remark: '' },
  { unitCode: 'SPC 015', provider: 'PETRON', vehiclePlate: 'JWE1538', cardNo: '7825057 301456 000337', pinNo: '3938', expDate: '2029-04', driverName: 'SAWALUDDIN', remark: 'BLOCK 8/12' },
  { unitCode: 'SPC 016', provider: 'PETRON', vehiclePlate: 'JWQ7738', cardNo: '7825057 301456 000477', pinNo: '3520', expDate: '2030-10', driverName: 'FANDY', remark: '' },
  { unitCode: 'SPC 017', provider: 'PETRON', vehiclePlate: 'JWS1738', cardNo: '7825057 301456 000378', pinNo: '0716', expDate: '2029-04', driverName: 'SHARIL', remark: '' },
  { unitCode: 'SPC 018', provider: 'PETRON', vehiclePlate: 'JXG8938', cardNo: '7825057 301456 000444', pinNo: '4128', expDate: '2030-02', driverName: 'SPARE', remark: 'Apr-26' },
  { unitCode: 'SPC 019', provider: 'PETRON', vehiclePlate: 'JXQ1938', cardNo: '7825057 301456 000451', pinNo: '7779', expDate: '2030-03', driverName: 'SPARE', remark: 'chg pin on 18/12/26' },
  { unitCode: 'SPC 020', provider: 'PETRON', vehiclePlate: 'JXU2038', cardNo: '7825057 301456 000469', pinNo: '8421', expDate: '2030-05', driverName: 'ZULKIFLEE', remark: 'Apr-26' },
  { unitCode: 'SPC 021', provider: 'PETRON', vehiclePlate: 'JYH2138', cardNo: '7825057 301456 000493', pinNo: '6644', expDate: '2031-03', driverName: 'RADZI', remark: 'May-27' },
  { unitCode: 'SPC 022', provider: 'PETRON', vehiclePlate: 'JYW1838', cardNo: '7825057 301456 000519', pinNo: '4561', expDate: '2031-08', driverName: 'ISMAWI', remark: '02-Sep' },
  { unitCode: 'SPC 023', provider: 'PETRON', vehiclePlate: 'JF2338J', cardNo: '', pinNo: '', expDate: '', driverName: '', remark: '' },
  { unitCode: '', provider: 'PETRON', vehiclePlate: 'JK2538J', cardNo: '', pinNo: '', expDate: '', driverName: '', remark: '' },

  // SHELL (21 rows)
  { unitCode: 'SPC 01', provider: 'SHELL', vehiclePlate: 'JQA5838', cardNo: '7077841 115018 000182', pinNo: '1179', expDate: '2029-02', driverName: 'NOH', remark: 'ok on 17/12/25' },
  { unitCode: 'SPC 02', provider: 'SHELL', vehiclePlate: 'JQH7838', cardNo: '7077841 300792 000141', pinNo: '1392', expDate: '2030-12', driverName: 'HAKIMI', remark: '07-Dec-26' },
  { unitCode: 'SPC 03', provider: 'SHELL', vehiclePlate: 'JQT4838', cardNo: '7077841 115018 000190', pinNo: '1751', expDate: '2029-02', driverName: 'HISHAMUDDIN', remark: '' },
  { unitCode: 'SPC 06', provider: 'SHELL', vehiclePlate: 'JSJ6838', cardNo: '7077841 300792 000133', pinNo: '2995', expDate: '2030-12', driverName: 'SAHRIZAL', remark: '07-Dec-26' },
  { unitCode: 'SPC 07', provider: 'SHELL', vehiclePlate: 'JSN9988', cardNo: '7077841 300792 000083', pinNo: '3403', expDate: '2030-06', driverName: 'ZULKIFLI', remark: '19-Jun-26' },
  { unitCode: 'SPC 08', provider: 'SHELL', vehiclePlate: 'JST8838', cardNo: '7077841 300792 000125', pinNo: '3669', expDate: '2030-12', driverName: 'ISMAWI', remark: '07-Dec-26' },
  { unitCode: 'SPC 09', provider: 'SHELL', vehiclePlate: 'JTP9838', cardNo: '7077841 300792 000158', pinNo: '4393', expDate: '2030-12', driverName: 'NASIR', remark: '07-Dec-26' },
  { unitCode: 'SPC 010', provider: 'SHELL', vehiclePlate: 'JTS1038', cardNo: '7077841 300792 000117', pinNo: '4531', expDate: '2030-12', driverName: 'RAHIM', remark: '07-Dec-26' },
  { unitCode: 'SPC 011', provider: 'SHELL', vehiclePlate: 'JUG9138', cardNo: '7077841 115018 000265', pinNo: '5192', expDate: '2029-02', driverName: 'AMIRUL', remark: '' },
  { unitCode: 'SPC 012', provider: 'SHELL', vehiclePlate: 'JUH1238', cardNo: '7077841 115018 000273', pinNo: '5199', expDate: '2029-02', driverName: 'FAZDLI', remark: '01-Apr-26' },
  { unitCode: 'SPC 013', provider: 'SHELL', vehiclePlate: 'JVN5138', cardNo: '7077841 115018 000166', pinNo: '6174', expDate: '2029-02', driverName: 'TAWFEK', remark: '' },
  { unitCode: 'SPC 015', provider: 'SHELL', vehiclePlate: 'JWE1538', cardNo: '7077841 300792 000067', pinNo: '6688', expDate: '2030-03', driverName: 'SAWALUDDIN', remark: '01-Apr-26' },
  { unitCode: 'SPC 016', provider: 'SHELL', vehiclePlate: 'JWQ7738', cardNo: '7077841 300792 000075', pinNo: '7076', expDate: '2030-03', driverName: 'FANDY', remark: '' },
  { unitCode: 'SPC 017', provider: 'SHELL', vehiclePlate: 'JWS1738', cardNo: '7077841 115018 000307', pinNo: '7231', expDate: '2029-02', driverName: 'SHARIL', remark: 'ok on 17/12/25' },
  { unitCode: 'SPC 018', provider: 'SHELL', vehiclePlate: 'JXG8938', cardNo: '7077841 300792 000018', pinNo: '8939', expDate: '2029-02', driverName: 'HAKIMI', remark: '' },
  { unitCode: 'SPC 019', provider: 'SHELL', vehiclePlate: 'JXQ1938', cardNo: '7077841 300792 000026', pinNo: '7779', expDate: '2029-03', driverName: 'HILMI', remark: '' },
  { unitCode: 'SPC 020', provider: 'SHELL', vehiclePlate: 'JXU2038', cardNo: '7077841 300792 000059', pinNo: '7914', expDate: '2030-03', driverName: 'ZULKIFLEE', remark: '' },
  { unitCode: 'SPC 021', provider: 'SHELL', vehiclePlate: 'JYH2138', cardNo: '7077841 300792 000042', pinNo: '8359', expDate: '2030-03', driverName: 'AZLI', remark: '' },
  { unitCode: 'SPC 022', provider: 'SHELL', vehiclePlate: 'JYW1838', cardNo: '7077841 300792 000091', pinNo: '9133', expDate: '2030-03', driverName: 'HAZIQ', remark: '' },
  { unitCode: 'SPC 023', provider: 'SHELL', vehiclePlate: 'JF2338J', cardNo: '7077841 300792 000109', pinNo: '9549', expDate: '2030-12', driverName: '', remark: '' },
  { unitCode: '', provider: 'SHELL', vehiclePlate: 'JK2538J', cardNo: '', pinNo: '', expDate: '', driverName: '', remark: '' },
];

export function createInitialDieselCards(
  ownerId: string = 'local-dispatcher',
  workspaceId: string = WORKSPACE_ID
): DieselCard[] {
  let petronSeq = 0;
  let shellSeq = 0;
  return RAW_DIESEL_CARDS.map((row) => {
    const seq = row.provider === 'PETRON' ? ++petronSeq : ++shellSeq;
    const prefix = row.provider === 'PETRON' ? 'dsl_petron' : 'dsl_shell';
    return {
      id: `${prefix}_${String(seq).padStart(2, '0')}`,
      ownerId,
      workspaceId,
      unitCode: row.unitCode,
      provider: row.provider,
      vehiclePlate: row.vehiclePlate,
      cardNo: row.cardNo,
      pinNo: row.pinNo,
      expDate: row.expDate,
      driverName: row.driverName,
      remark: row.remark,
    };
  });
}

function dates(
  msiaRoadTax: string,
  sporeRoadTax: string,
  puspakom: string,
  insurance: string,
  lpkp: string
): VehicleExpiryDates {
  return { msiaRoadTax, sporeRoadTax, puspakom, insurance, lpkp };
}

interface RawVehicleExpiryRow {
  unitCode: string;
  truckPlate: string;
  trailerPlate: string;
  truckDates: VehicleExpiryDates;
  trailerDates: VehicleExpiryDates;
  notes?: string;
}

const RAW_VEHICLE_EXPIRY_ROWS: readonly RawVehicleExpiryRow[] = [
  {
    unitCode: 'SPC 01',
    truckPlate: 'JQA 5838',
    trailerPlate: 'T/JA 1178',
    truckDates: dates('2027-03-04', '2027-01-31', '2027-03-04', '2027-05-22', '2029-09-02'),
    trailerDates: dates('2027-03-09', '2027-01-31', '2027-03-09', '2027-05-22', '2029-09-02'),
  },
  {
    unitCode: 'SPC 02',
    truckPlate: 'JQH 7838',
    trailerPlate: 'T/JA 1391',
    truckDates: dates('2027-04-17', '2026-12-31', '2027-04-17', '2027-09-09', '2029-09-02'),
    trailerDates: dates('2027-04-05', '2026-12-31', '2027-04-05', '2027-09-09', '2029-09-02'),
  },
  {
    unitCode: 'SPC 03',
    truckPlate: 'JQT 4838',
    trailerPlate: 'T/JA 1750',
    truckDates: dates('2027-03-05', '2026-12-31', '2027-03-05', '2027-04-21', '2029-09-02'),
    trailerDates: dates('2027-03-05', '2026-12-31', '2027-03-05', '2027-04-21', '2029-09-02'),
  },
  {
    unitCode: '',
    truckPlate: '',
    trailerPlate: 'T/JA 2995',
    truckDates: { ...EMPTY_VEHICLE_EXPIRY_DATES },
    trailerDates: dates('2027-05-18', '2026-12-31', '2027-05-18', '2027-11-07', '2029-09-02'),
    notes: 'Standalone trailer',
  },
  {
    unitCode: 'SPC 06',
    truckPlate: 'JSJ 6838',
    trailerPlate: 'T/JA 2994',
    truckDates: dates('2027-02-04', '2027-01-31', '2027-02-04', '2027-11-07', '2029-09-02'),
    trailerDates: dates('2027-02-06', '2027-01-31', '2027-02-06', '2027-11-07', '2029-09-02'),
  },
  {
    unitCode: 'SPC 07',
    truckPlate: 'JSN 9988',
    trailerPlate: 'T/JA 3402',
    truckDates: dates('2027-02-15', '2026-12-31', '2027-02-15', '2027-06-25', '2029-09-02'),
    trailerDates: dates('2027-02-07', '2026-12-31', '2027-02-07', '2027-06-26', '2029-09-02'),
  },
  {
    unitCode: 'SPC 08',
    truckPlate: 'JST 8838',
    trailerPlate: 'T/JA 3668',
    truckDates: dates('2027-06-04', '2027-02-28', '2027-06-04', '2027-10-29', '2029-09-02'),
    trailerDates: dates('2027-06-04', '2027-02-28', '2027-06-04', '2027-10-28', '2029-09-02'),
  },
  {
    unitCode: 'SPC 09',
    truckPlate: 'JTP 9838',
    trailerPlate: 'T/JA 4392',
    truckDates: dates('2027-06-04', '2027-02-28', '2027-06-04', '2027-08-26', '2029-09-02'),
    trailerDates: dates('2027-06-07', '2027-02-28', '2027-06-07', '2027-08-26', '2029-09-02'),
  },
  {
    unitCode: 'SPC 010',
    truckPlate: 'JTS 1038',
    trailerPlate: 'T/JA 4530',
    truckDates: dates('2027-03-04', '2027-02-28', '2027-03-04', '2027-11-12', '2029-09-02'),
    trailerDates: dates('2027-03-04', '2027-02-28', '2027-03-04', '2027-11-12', '2029-09-02'),
  },
  {
    unitCode: 'SPC 011',
    truckPlate: 'JUG 9138',
    trailerPlate: 'T/JA 5191',
    truckDates: dates('2027-04-05', '2027-01-31', '2027-04-05', '2027-12-09', '2029-09-02'),
    trailerDates: dates('2027-04-05', '2027-01-31', '2027-04-05', '2027-12-09', '2029-09-02'),
  },
  {
    unitCode: 'SPC 012',
    truckPlate: 'JUH 1238',
    trailerPlate: 'T/JA5198',
    truckDates: dates('2027-05-07', '2027-01-31', '2027-05-07', '2027-12-09', '2029-09-02'),
    trailerDates: dates('2027-05-09', '2027-01-31', '2027-05-09', '2027-12-09', '2029-09-02'),
  },
  {
    unitCode: 'SPC 013',
    truckPlate: 'JVN 5138',
    trailerPlate: 'T/JA6173',
    truckDates: dates('2027-02-02', '2026-12-31', '2027-02-02', '2027-09-05', '2029-09-02'),
    trailerDates: dates('2027-02-02', '2026-12-31', '2027-02-02', '2027-09-05', '2029-09-02'),
  },
  {
    unitCode: 'SPC 015',
    truckPlate: 'JWE 1538',
    trailerPlate: 'T/JA 6687',
    truckDates: dates('2027-04-09', '2027-01-31', '2027-04-09', '2027-07-04', '2029-09-02'),
    trailerDates: dates('2027-04-06', '2027-01-31', '2027-04-06', '2027-07-04', '2029-09-02'),
  },
  {
    unitCode: 'SPC 016',
    truckPlate: 'JWQ 7738',
    trailerPlate: 'T/JA 7075',
    truckDates: dates('2027-04-07', '2026-12-31', '2027-04-07', '2028-01-07', '2029-09-02'),
    trailerDates: dates('2027-04-12', '2026-12-31', '2027-04-12', '2028-01-07', '2029-09-02'),
  },
  {
    unitCode: 'SPC 017',
    truckPlate: 'JWS 1738',
    trailerPlate: 'T/JA 7230',
    truckDates: dates('2027-01-14', '2026-12-31', '2027-01-14', '2027-04-14', '2029-09-02'),
    trailerDates: dates('2027-01-14', '2026-12-31', '2027-07-14', '2027-04-14', '2029-09-02'),
  },
  {
    unitCode: 'SPC 018',
    truckPlate: 'JXG 8938',
    trailerPlate: '',
    truckDates: dates('2027-02-10', '2026-12-31', '2027-02-10', '2027-02-20', '2029-09-02'),
    trailerDates: { ...EMPTY_VEHICLE_EXPIRY_DATES },
  },
  {
    unitCode: 'SPC 019',
    truckPlate: 'JXQ 1938',
    trailerPlate: 'T/JA 7778',
    truckDates: dates('2027-01-07', '2026-12-31', '2027-07-07', '2027-03-03', '2029-09-02'),
    trailerDates: dates('2027-01-07', '2026-12-31', '2028-01-07', '2027-03-03', '2029-09-02'),
  },
  {
    unitCode: 'SPC 020',
    truckPlate: 'JXU 2038',
    trailerPlate: 'T/JA 7913',
    truckDates: dates('2027-05-05', '2027-01-31', '2027-05-05', '2027-05-22', '2029-09-02'),
    trailerDates: dates('2027-05-05', '2027-01-31', '2027-05-05', '2027-05-22', '2029-09-02'),
  },
  {
    unitCode: 'SPC 021',
    truckPlate: 'JYH 2138',
    trailerPlate: 'T/JA 8358',
    truckDates: dates('2027-03-05', '2027-02-28', '2027-06-11', '2027-03-05', '2029-09-02'),
    trailerDates: dates('2027-03-05', '2027-02-28', '2027-12-11', '2027-03-05', '2029-09-02'),
  },
  {
    unitCode: 'SPC 022',
    truckPlate: 'JYW 1838',
    trailerPlate: 'T/JA 9132',
    truckDates: dates('2027-06-09', '2026-12-31', '2027-06-09', '2027-08-03', '2029-09-02'),
    trailerDates: dates('2027-07-22', '2026-12-31', '2027-07-22', '2027-08-03', '2029-09-02'),
  },
  {
    unitCode: 'SPC 023',
    truckPlate: 'JF 2338 J',
    trailerPlate: 'T/JA 9548',
    truckDates: dates('2027-02-27', '2027-02-28', '2027-05-18', '2027-11-29', '2029-09-02'),
    trailerDates: dates('2027-11-18', '2027-02-28', '2027-11-18', '2027-11-29', '2029-09-02'),
  },
];

export function createInitialVehicleExpiryRecords(
  ownerId: string = 'local-dispatcher',
  workspaceId: string = WORKSPACE_ID
): VehicleExpiryRecord[] {
  return RAW_VEHICLE_EXPIRY_ROWS.map((row, idx) => ({
    id: `vex_${String(idx + 1).padStart(2, '0')}`,
    ownerId,
    workspaceId,
    unitCode: row.unitCode,
    truckPlate: row.truckPlate,
    trailerPlate: row.trailerPlate,
    truckDates: { ...row.truckDates },
    trailerDates: { ...row.trailerDates },
    notes: row.notes ?? '',
  }));
}
