export const VIETNAM_BANKS = [
  { bin: '970436', code: 'VCB', name: 'Vietcombank' },
  { bin: '970407', code: 'TCB', name: 'Techcombank' },
  { bin: '970422', code: 'MB', name: 'MB Bank' },
  { bin: '970418', code: 'BIDV', name: 'BIDV' },
  { bin: '970415', code: 'ICB', name: 'VietinBank' },
  { bin: '970416', code: 'ACB', name: 'ACB' },
  { bin: '970432', code: 'VPB', name: 'VPBank' },
  { bin: '970423', code: 'TPB', name: 'TPBank' },
  { bin: '970403', code: 'STB', name: 'Sacombank' },
  { bin: '970405', code: 'VBA', name: 'Agribank' },
  { bin: '970441', code: 'VIB', name: 'VIB' },
  { bin: '970437', code: 'HDB', name: 'HDBank' },
  { bin: '970443', code: 'SHB', name: 'SHB' },
  { bin: '970448', code: 'OCB', name: 'OCB' },
  { bin: '970426', code: 'MSB', name: 'MSB' },
  { bin: '970440', code: 'SEAB', name: 'SeABank' },
  { bin: '970431', code: 'EIB', name: 'Eximbank' },
  { bin: '970449', code: 'LPB', name: 'LPBank' },
  { bin: '970454', code: 'VCCB', name: 'BVBank / Timo' },
  { bin: '546034', code: 'CAKE', name: 'Cake by VPBank' },
  { bin: '970433', code: 'VIETBANK', name: 'VietBank' },
  { bin: '970428', code: 'NAB', name: 'Nam A Bank' },
  { bin: '970409', code: 'BAB', name: 'Bac A Bank' },
  { bin: '970425', code: 'ABB', name: 'ABBank (ABB)' },
  { bin: '970412', code: 'PVCB', name: 'PVcomBank' },
];

export function buildVietQrUrl({ bankBin, bankAccount, bankOwner = '', amount = 0, addInfo = '' } = {}) {
  const bin = String(bankBin || '').trim();
  const account = String(bankAccount || '').replace(/\s+/g, '').trim();
  if (!bin || !account) return '';

  const params = new URLSearchParams();
  const numericAmount = Math.round(Number(amount) || 0);
  if (numericAmount > 0) {
    params.set('amount', String(numericAmount));
  }
  const cleanInfo = String(addInfo || '').trim();
  if (cleanInfo) {
    params.set('addInfo', cleanInfo);
  }
  const cleanOwner = String(bankOwner || '').replace(/\s+/g, ' ').trim();
  if (cleanOwner) {
    params.set('accountName', cleanOwner);
  }

  const query = params.toString();
  const base = `https://img.vietqr.io/image/${encodeURIComponent(bin)}-${encodeURIComponent(account)}-compact2.png`;
  return query ? `${base}?${query}` : base;
}

export function findBankByBin(bin) {
  const target = String(bin || '').trim();
  return VIETNAM_BANKS.find((bank) => bank.bin === target) || null;
}
