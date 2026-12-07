import XLSX from 'xlsx';

export function readWorkbook(buffer, fileName = '') {
  // dense mode keeps memory low on 8 GB laptops; raw values (dates stay as Excel serials).
  // CSV: raw text (no US-style date guessing — "08/09/2026" stays text and is read as DD/MM/YYYY).
  const isCsv = /\.csv$/i.test(fileName);
  return XLSX.read(buffer, { type: 'buffer', dense: true, cellDates: false, cellNF: false, cellText: false, raw: isCsv });
}

export function listSheets(wb) {
  return wb.SheetNames.map((name) => {
    const ws = wb.Sheets[name];
    const ref = ws['!ref'];
    let rows = 0, cols = 0;
    if (ref) { const r = XLSX.utils.decode_range(ref); rows = r.e.r - r.s.r + 1; cols = r.e.c - r.s.c + 1; }
    return { name, rows, cols };
  });
}

const colLetter = (i) => XLSX.utils.encode_col(i);

export function readSheet(wb, sheetName) {
  const ws = wb.Sheets[sheetName];
  if (!ws) throw new Error(`Worksheet "${sheetName}" not found`);
  const aoa = XLSX.utils.sheet_to_json(ws, { header: 1, raw: true, defval: null, blankrows: false });
  // header row = first row with >= 3 non-empty cells
  let h = 0;
  while (h < aoa.length && aoa[h].filter((v) => v !== null && v !== '').length < 3) h++;
  if (h >= aoa.length) throw new Error('No header row found');
  const rawHeaders = aoa[h];
  const width = Math.max(rawHeaders.length, ...aoa.slice(h + 1, h + 50).map((r) => r.length));
  const headers = [];
  for (let i = 0; i < width; i++) {
    const v = rawHeaders[i];
    headers.push(v === null || v === undefined || String(v).trim() === '' ? `__col_${colLetter(i)}` : String(v).trim());
  }
  const rows = aoa.slice(h + 1);
  return { headers, rows, headerRowIndex: h, firstDataExcelRow: h + 2, columnLetters: headers.map((_, i) => colLetter(i)) };
}

// ---------- value conversion ----------
const MS_DAY = 86400000;
export function excelSerialToISO(n) {
  if (typeof n !== 'number' || !isFinite(n) || n < 1 || n > 2958465) return null;
  const ms = Math.round((n - 25569) * MS_DAY);
  return new Date(ms).toISOString().slice(0, 10);
}
const MONTHS = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, mei: 5, jun: 6, jul: 7, aug: 8, agu: 8, ags: 8, sep: 9, oct: 10, okt: 10, nov: 11, dec: 12, des: 12 };
export function toISODate(v) {
  if (v === null || v === undefined || v === '') return null;
  if (typeof v === 'number') return excelSerialToISO(v);
  if (v instanceof Date) return isNaN(v) ? null : v.toISOString().slice(0, 10);
  const s = String(v).trim();
  let m;
  if ((m = /^(\d{4})-(\d{1,2})-(\d{1,2})/.exec(s))) return `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}`;
  if ((m = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/.exec(s))) return `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`; // DD/MM/YYYY (Indonesian convention)
  if ((m = /^(\d{1,2})[ -]([A-Za-z]{3})[a-z]*[ -](\d{2,4})$/.exec(s))) {
    const mo = MONTHS[m[2].toLowerCase()]; if (!mo) return null;
    const y = m[3].length === 2 ? `20${m[3]}` : m[3];
    return `${y}-${String(mo).padStart(2, '0')}-${m[1].padStart(2, '0')}`;
  }
  if (/^\d+(\.\d+)?$/.test(s)) return excelSerialToISO(Number(s));
  return null;
}
export function toNumber(v) {
  if (v === null || v === undefined || v === '') return { value: null, ok: true };
  if (typeof v === 'number') return { value: isFinite(v) ? v : null, ok: isFinite(v) };
  const s = String(v).trim().replace(/\s/g, '');
  if (s === '' || s === '-') return { value: null, ok: true };
  const cleaned = /^-?[\d,]+(\.\d+)?$/.test(s) ? s.replace(/,/g, '') : s;
  const n = Number(cleaned);
  return isFinite(n) ? { value: n, ok: true } : { value: null, ok: false };
}
export function toText(v) {
  if (v === null || v === undefined) return null;
  const s = String(v).trim();
  return s === '' ? null : s;
}
