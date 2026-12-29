/**
 * Khế ước vay › Import số liệu ban đầu (anh Nam 22/12/2026) — đọc file Excel, chưa ghi vào hệ thống.
 *  Nhận 2 loại file, tự nhận theo TÊN cột (thứ tự cột, tên sheet tuỳ ý):
 *   - File mẫu: 4 sheet Hạn mức · Tài sản đảm bảo · Khế ước vay · Bảo lãnh LC.
 *   - File "THEO DÕI KHẾ ƯỚC VAY" kế toán đang dùng: KUV · BL · Hạn mức · các sheet tài sản đặt tên theo "NGÂN HÀNG-ĐƠN VỊ" (vd VCB-SND).
 *  Import THAY TOÀN BỘ hạn mức, tài sản, khế ước, bảo lãnh đang có; giữ Danh mục. Dòng lỗi bị bỏ qua, dòng cảnh báo vẫn import.
 */
import * as XLSX from 'xlsx';
import {
  Asset,
  AssetStatus,
  AssetType,
  Bank,
  CreditLine,
  Entity,
  Guarantee,
  GuaranteeKind,
  KIND_SHORT,
  Loan,
  dmy,
  interestSchedule,
  lineFor,
  money,
  outstanding,
  LEN,
  r2,
  r4,
  ratioOf,
  todayIso,
  usageOf,
} from './loanStore';

/** Bỏ dấu, chữ thường, chỉ giữ chữ / số — để so tên cột, mã, tên. */
const norm = (s: unknown) =>
  String(s ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/gi, 'd')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');

const isoYmd = (y: number, m: number, d: number) => {
  // Mọi cách ghi ngày đều phải năm 1990 – 2099 (Q-998)
  if (y < 1990 || y > 2099) return null;
  const x = new Date(y, m - 1, d);
  return x.getMonth() === m - 1 && x.getDate() === d ? `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}` : null;
};
/** Ngày: số serial Excel / "dd/mm/yyyy" / "dd/mm/yy" / "yyyy-mm-dd"; rỗng ⇒ ''; sai ⇒ null. */
const parseDate = (v: unknown): string | null => {
  if (v == null || String(v).trim() === '') return '';
  if (typeof v === 'number') {
    const p = XLSX.SSF.parse_date_code(v);
    return p ? isoYmd(p.y, p.m, p.d) : null;
  }
  const t = String(v).trim();
  let m = t.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2}|\d{4})$/);
  if (m) return isoYmd(m[3].length === 2 ? 2000 + +m[3] : +m[3], +m[2], +m[1]);
  m = t.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  return m ? isoYmd(+m[1], +m[2], +m[3]) : null;
};
/** Số tiền: ô số, hoặc chữ kiểu 1,234,567.5 / 1.234.567,5; rỗng ⇒ undefined; sai ⇒ NaN. */
const parseNumber = (v: unknown): number | undefined => {
  if (v == null || v === '') return undefined;
  if (typeof v === 'number') return v;
  let t = String(v).trim().replace(/\s/g, '').replace(/(VNĐ|VND|đ)$/i, '');
  if (!t || t === '-') return undefined;
  const dot = t.lastIndexOf('.');
  const comma = t.lastIndexOf(',');
  if (dot >= 0 && comma >= 0) t = comma > dot ? t.replace(/\./g, '').replace(',', '.') : t.replace(/,/g, '');
  else if (comma >= 0) t = /^-?\d{1,3}(,\d{3})+$/.test(t) ? t.replace(/,/g, '') : t.replace(',', '.');
  else if (/^-?\d{1,3}(\.\d{3})+$/.test(t)) t = t.replace(/\./g, '');
  const n = Number(t);
  return Number.isFinite(n) ? n : NaN;
};
/** Tỷ lệ / lãi suất ra %: "45%" ⇒ 45 · ô định dạng % (0.45) ⇒ 45 · 45 ⇒ 45. Số ≤ 1 hiểu là phần (0.066 ⇒ 6.6%, 1 ⇒ 100%). */
const parsePct = (v: unknown): number | undefined => {
  if (typeof v === 'string' && v.trim().endsWith('%')) return parseNumber(v.trim().slice(0, -1));
  const n = parseNumber(v);
  return n === undefined || Number.isNaN(n) ? n : Math.round((n > 0 && n <= 1 ? n * 100 : n) * 10000) / 10000;
};

// ==========================================================================
// Tên cột
// ==========================================================================
type Section = 'line' | 'asset' | 'loan' | 'bl';
const COLS: Record<Section, Record<string, string[]>> = {
  line: {
    bank: ['nganhang'],
    branch: ['chinhanh'],
    entity: ['donvi', 'congty', 'phapnhan'],
    number: ['sohopdong'],
    from: ['tungay', 'hieuluctu', 'thoigiancaphanmuctu'],
    to: ['denngay', 'hieulucden', 'thoigiancaphanmucden'],
    l1: ['hanmucvayblttlc'],
    l2: ['hanmucblkhac', 'hanmucbaolanhkhac'],
    rV: ['tyletsbdvay', 'tyletsbdvayblttlc'],
    rTT: ['tyletsbdbltt'],
    rLC: ['tyletsbdlc'],
    rDT: ['tyletsbdbldt'],
    rTU: ['tyletsbdbltu'],
    rTH: ['tyletsbdblthhd'],
    rBH: ['tyletsbdblbh'],
    rKH: ['tyletsbdblkhac'],
    note: ['ghichu'],
  },
  asset: {
    bank: ['nganhang', 'nganhangnhanthechap'],
    branch: ['chinhanh'],
    name: ['tentaisan', 'taisan'],
    type: ['loaitaisan'],
    owner: ['chusohuu'],
    value: ['giatridinhgia'],
    ratio: ['tylenhanthechap', 'tylecaptindung'],
    valuation: ['ngaydinhgia'],
    received: ['ngaynhan'],
    maturity: ['ngaydenhan', 'ngayhethan'],
    rate: ['laisuat', 'laisuatnam'],
    alloc: ['donviphanbo', 'phanbo'],
    status: ['trangthai'],
    purpose: ['mucdich'],
    note: ['ghichu'],
    // Bảng nhỏ bên phải sheet tài sản của kế toán: tỷ lệ TSBĐ theo từng loại
    kind: ['loai'],
    kindRatio: ['tyletsbd'],
  },
  loan: {
    entity: ['donvi', 'donvidivay'],
    bank: ['nganhang', 'donvichovay'],
    kind: ['kyhieu'],
    number: ['sokheuoc', 'sohopdongvay'],
    purpose: ['mucdich'],
    rate: ['laisuat', 'laisuatnam'],
    from: ['ngaygiaingan', 'ngayvay'],
    to: ['ngaydenhan'],
    amount: ['giatrivay', 'sotienvay'],
    paid: ['datragoc', 'datra'],
    paidDate: ['ngaytragoc'],
    rest: ['duno'],
    interestTo: ['datralaidenngay'],
    note: ['ghichu'],
  },
  bl: {
    entity: ['donvi', 'donvidivay'],
    bank: ['nganhang', 'donvichovay'],
    kind: ['loaibaolanh', 'kyhieu'],
    number: ['sothu', 'sothubaolanh'],
    code: ['maduan'],
    project: ['tenduan'],
    purpose: ['noidung', 'mucdich'],
    from: ['ngayphathanh', 'baolanhtu'],
    to: ['ngayhethan', 'ngayhethanbaolanh'],
    amount: ['giatribaolanh'],
    ratio: ['tyletsbd'],
    settled: ['ngaytattoan'],
    file: ['filethu'],
    note: ['ghichu'],
  },
};
/** Cột phải có để nhận ra sheet thuộc phần nào. */
const NEED: Record<Section, string[]> = { line: ['bank', 'entity', 'l1', 'l2'], asset: ['name', 'value'], loan: ['entity', 'bank', 'amount', 'from'], bl: ['entity', 'bank', 'amount', 'from'] };

/** Tên cột ở dòng i; dòng dưới là tiêu đề con (vd "Hạn mức" › "Vay, BLTT, LC") thì ghép lại. */
const headersAt = (aoa: unknown[][], i: number): { hs: string[]; start: number } => {
  const top = (aoa[i] || []).map(norm);
  const sub = (aoa[i + 1] || []).map(norm);
  if (!sub.includes('vayblttlc') || top.includes('vayblttlc')) return { hs: top, start: i + 1 };
  let last = '';
  const n = Math.max(top.length, sub.length);
  return { hs: Array.from({ length: n }, (_, j) => ((last = top[j] || last), sub[j] ? last + sub[j] : top[j] || '')), start: i + 2 };
};

const BANK_ALIAS: Record<string, string> = { mbb: 'mb', mbbank: 'mb', vietcombank: 'vcb', vietinbank: 'vtb', ctg: 'vtb' };
const ENTITY_ALIAS: Record<string, string> = { a: 'aqt', s: 'snd', aequitas: 'aqt', synodus: 'snd' };
const kindOf = (v: unknown): { kind: GuaranteeKind; otherName: string } | null => {
  const s = norm(v);
  if (!s) return null;
  if (s === 'bldt' || s.includes('duthau')) return { kind: 'BLDT', otherName: '' };
  if (s === 'bltu' || s.includes('tamung')) return { kind: 'BLTU', otherName: '' };
  if (s === 'blthhd' || s.includes('thuchienhopdong') || s.includes('thuchienhd')) return { kind: 'BLTHHD', otherName: '' };
  if (s === 'blbh' || s.includes('baohanh')) return { kind: 'BLBH', otherName: '' };
  if (s === 'lc' || s === 'phathanhlc') return { kind: 'LC', otherName: '' };
  if (s === 'bltt' || s.includes('thanhtoan')) return { kind: 'BLTT', otherName: '' };
  if (s === 'khac' || s === 'blkhac' || s === 'baolanhkhac') return { kind: 'KHAC', otherName: 'Bảo lãnh khác' };
  return null;
};

// ==========================================================================
// Kết quả đọc file
// ==========================================================================
export interface ImpRow {
  key: string;
  sheet: string;
  line: number;
  ok: boolean;
  errors: string[];
  warnings: string[];
  /** Các ô để xem trước, theo IMPORT_HEADS. */
  cells: string[];
}
export const IMPORT_SECTIONS: { key: Section; label: string }[] = [
  { key: 'line', label: 'Hạn mức' },
  { key: 'asset', label: 'Tài sản đảm bảo' },
  { key: 'loan', label: 'Khế ước vay' },
  { key: 'bl', label: 'Bảo lãnh / LC' },
];
/** Cột xem trước; dấu # ở đầu = cột số (căn phải). */
export const IMPORT_HEADS: Record<Section, string[]> = {
  line: ['Ngân hàng', 'Đơn vị', 'Số hợp đồng', 'Từ ngày', 'Đến ngày', '#Vay, BLTT, LC', '#BL khác', '#Tỷ lệ TSBĐ Vay'],
  asset: ['Ngân hàng', 'Đơn vị', 'Tài sản', 'Loại', '#Định giá', '#Tỷ lệ', '#Giá trị TSBĐ', 'Ngày đến hạn', 'Trạng thái'],
  loan: ['Ngân hàng', 'Đơn vị', 'Số khế ước', 'Ngày giải ngân', 'Ngày đến hạn', '#Lãi suất', '#Giá trị vay', '#Đã trả gốc', '#Dư nợ'],
  bl: ['Ngân hàng', 'Đơn vị', 'Loại', 'Số thư', 'Ngày phát hành', 'Ngày hết hạn', '#Giá trị', 'Ngày tất toán'],
};
export interface ImportOpts {
  /** Các kỳ lãi có ngày trả đến ngày này coi như đã trả ('' = chưa trả kỳ nào). */
  interestTo: string;
  /** File không có cột Ngày tất toán: bảo lãnh đã qua ngày hết hạn coi như đã tất toán. */
  settleExpired: boolean;
}
export interface ImportData {
  banks: Bank[];
  entities: Entity[];
  lines: CreditLine[];
  loans: Loan[];
  guarantees: Guarantee[];
  assets: Asset[];
}
export interface ImportResult {
  rows: Record<Section, ImpRow[]>;
  data: ImportData;
  /** Tổng tiền từng phần (dòng hợp lệ) để đối chiếu với file. */
  totals: Record<Section, string>;
  /** Cách hệ thống hiểu số liệu + điểm cần kiểm tra chung. */
  notes: { text: string; warn?: boolean }[];
  /** File không có cột Ngày tất toán ⇒ hiện lựa chọn settleExpired. */
  askSettle: boolean;
}
/** Ngày 25 gần nhất đã qua — mặc định của "lãi đã trả đến ngày". */
export const lastInterestDay = (today = todayIso()) => {
  const [y, m, d] = today.split('-').map(Number);
  const x = d >= 25 ? new Date(y, m - 1, 25) : new Date(y, m - 2, 25);
  return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-25`;
};

export const readLoanFile = (wb: XLSX.WorkBook, catalog: { banks: Bank[]; entities: Entity[] }, by: string, fileName: string, opts: ImportOpts): ImportResult => {
  const today = todayIso();
  const at = new Date().toISOString();
  const stamp = Date.now().toString(36);
  const banks = [...catalog.banks];
  const entities = catalog.entities;
  const rows: ImportResult['rows'] = { line: [], asset: [], loan: [], bl: [] };
  const data: ImportData = { banks, entities, lines: [], loans: [], guarantees: [], assets: [] };
  const notes: ImportResult['notes'] = [];
  const history = (line: number, sheet: string) => [{ at, by, action: 'Import số liệu ban đầu', detail: `File ${fileName}, sheet ${sheet}, dòng ${line}` }];
  let askSettle = false;
  let settledByRule = 0;


  const bankOf = (v: unknown, w: string[]): Bank | null => {
    const n = norm(v);
    if (!n) return null;
    const k = BANK_ALIAS[n] || n;
    let b = banks.find((x) => norm(x.code) === n || norm(x.name) === n) || banks.find((x) => norm(x.code) === k);
    if (!b) {
      b = { id: `b-imp-${k}`, code: String(v).trim().toUpperCase(), name: String(v).trim() };
      banks.push(b);
      w.push(`Ngân hàng ${b.code} chưa có, sẽ thêm vào Danh mục`);
    }
    return b;
  };
  /** Đơn vị vay lấy từ danh mục Công ty (Q-1000): không khớp ⇒ dòng lỗi, không tự thêm. */
  const entityOf = (v: unknown, errors: string[], empty = 'Thiếu Đơn vị'): Entity | null => {
    const n = norm(v);
    if (!n) {
      errors.push(empty);
      return null;
    }
    const k = ENTITY_ALIAS[n] || n;
    const e = entities.find((x) => norm(x.code) === n || norm(x.name) === n) || entities.find((x) => norm(x.code) === k);
    if (!e) errors.push(`Đơn vị ${String(v).trim()} không có trong danh mục Công ty`);
    return e || null;
  };

  // ---------- Tìm các sheet ----------
  type Found = { section: Section; sheet: string; aoa: unknown[][]; start: number; map: Record<string, number> };
  const found: Found[] = [];
  wb.SheetNames.forEach((sheet) => {
    const aoa = XLSX.utils.sheet_to_json<unknown[]>(wb.Sheets[sheet], { header: 1, raw: true, defval: '', blankrows: true });
    for (let i = 0; i < Math.min(aoa.length, 15); i++) {
      const { hs, start } = headersAt(aoa, i);
      const hit = (['line', 'bl', 'loan', 'asset'] as Section[]).find((s) => NEED[s].every((k) => hs.some((h) => COLS[s][k].includes(h))));
      if (!hit) continue;
      const map: Record<string, number> = {};
      Object.entries(COLS[hit]).forEach(([k, names]) => {
        const j = hs.findIndex((h) => names.includes(h));
        if (j >= 0) map[k] = j;
      });
      found.push({ section: hit, sheet, aoa, start, map });
      return;
    }
  });
  if (!found.length) throw new Error('Không nhận ra sheet nào. Hãy dùng file mẫu, hoặc file THEO DÕI KHẾ ƯỚC VAY giữ nguyên tên cột.');

  /** Duyệt từng dòng có dữ liệu của 1 phần. Số dòng = số dòng trong Excel. */
  const each = (section: Section, f: (g: (k: string) => unknown, s: (k: string) => string, line: number, sheet: Found) => void) =>
    found
      .filter((x) => x.section === section)
      .forEach((x) => {
        const off = XLSX.utils.decode_range(wb.Sheets[x.sheet]['!ref'] || 'A1').s.r;
        for (let i = x.start; i < x.aoa.length; i++) {
          const r = x.aoa[i] || [];
          const g = (k: string) => (x.map[k] === undefined ? '' : r[x.map[k]]);
          f(g, (k) => String(g(k) ?? '').trim(), i + 1 + off, x);
        }
      });
  const push = (section: Section, x: Found, line: number, errors: string[], warnings: string[], cells: string[]) =>
    rows[section].push({ key: `${x.sheet}-${line}`, sheet: x.sheet, line, ok: !errors.length, errors, warnings, cells });
  const dateOf = (v: unknown, label: string, errors: string[], required = false): string => {
    const d = parseDate(v);
    if (d === null) errors.push(`${label} sai định dạng (${String(v).trim()})`);
    else if (!d && required) errors.push(`Thiếu ${label}`);
    return d || '';
  };
  /** Chữ dài quá giới hạn (Q-138) ⇒ lỗi dòng, không tự cắt. Ghi chú gộp từ 2 cột thì tính độ dài sau khi gộp. */
  const lenErrors = (section: Section, s: (k: string) => string): string[] => {
    const code: [string, string][] = [[s('bank'), 'Ngân hàng']];
    const name: [string, string][] = [];
    const text: [string, string][] = [];
    if (section !== 'asset') code.push([s('entity'), 'Đơn vị'], [s('number'), section === 'line' ? 'Số hợp đồng' : section === 'loan' ? 'Số khế ước' : 'Số thư']);
    if (section === 'line' || section === 'asset') name.push([s('branch'), 'Chi nhánh']);
    if (section === 'asset') name.push([s('name'), 'Tên tài sản'], [s('owner'), 'Chủ sở hữu']);
    if (section === 'bl') name.push([s('project'), 'Tên dự án'], [s('kind'), 'Loại bảo lãnh']);
    const join = (...x: string[]) => x.filter(Boolean).join(' · ');
    if (section === 'asset') text.push([join(s('purpose'), s('note')), 'Mục đích và ghi chú']);
    else if (section === 'bl') text.push([s('purpose'), 'Nội dung'], [join(s('file'), s('note')), 'Ghi chú']);
    else text.push([s('purpose'), 'Mục đích'], [s('note'), 'Ghi chú']);
    const over = (xs: [string, string][], max: number) => xs.filter(([v]) => v.length > max).map(([, label]) => `${label} dài quá ${max} ký tự`);
    return [...over(code, LEN.code), ...over(name, LEN.name), ...over(text, LEN.text)];
  };
  const amountOf = (v: unknown, label: string, errors: string[], required = true): number => {
    const n = parseNumber(v);
    if (n === undefined) {
      if (required) errors.push(`Thiếu ${label}`);
      return 0;
    }
    if (Number.isNaN(n) || n < 0 || (required && n === 0)) errors.push(`${label} phải là số lớn hơn 0`);
    return Number.isNaN(n) ? 0 : r2(n);
  };
  const pctOf = (v: unknown, label: string, errors: string[]): number | undefined => {
    const n = parsePct(v);
    if (n !== undefined && (Number.isNaN(n) || n < 0 || n > 100)) errors.push(`${label} phải từ 0 đến 100%`);
    return n !== undefined && Number.isNaN(n) ? undefined : n;
  };
  /** Cặp có hợp đồng trong file mà ngày giao dịch không nằm trong thời hạn hợp đồng nào ⇒ cảnh báo dòng (Q-997). */
  const outOfTerm = (bank: Bank | null, entity: Entity | null, date: string) => {
    if (!bank || !entity || !date) return false;
    const cs = data.lines.filter((c) => c.bankId === bank.id && c.entityId === entity.id);
    return cs.length > 0 && !cs.some((c) => c.from && c.to && c.from <= date && date <= c.to);
  };
  const m = (n: number) => money(n);
  const pct = (n: number | undefined) => (n === undefined ? '' : `${n}%`);

  // ---------- Tài sản đảm bảo (đọc trước vì sheet của kế toán có tỷ lệ TSBĐ dùng cho Hạn mức) ----------
  const sheetRatios = new Map<string, Partial<Record<GuaranteeKind | 'V', number>>>();
  each('asset', (g, s, line, x) => {
    const errors: string[] = lenErrors('asset', s);
    const warnings: string[] = [];
    // Sheet của kế toán không có cột Ngân hàng: lấy từ tên sheet "VCB-SND"
    const own = x.map.bank === undefined ? x.sheet.split(/[-–_]/).map((t) => t.trim()) : null;
    if (own && g('kindRatio') !== '') {
      const k = norm(g('kind')).startsWith('vay') ? 'V' : kindOf(g('kind'))?.kind;
      const v = parsePct(g('kindRatio'));
      const b = bankOf(own[0], []);
      const e = entityOf(own[1], []);
      if (k && v && b && e) {
        const id = `${b.id}|${e.id}`;
        const cur = sheetRatios.get(id) || {};
        cur[k] = v;
        sheetRatios.set(id, cur);
      }
    }
    const name = s('name');
    if (!name && g('value') === '') return;
    if (norm(name).startsWith('tong') && x.map.bank === undefined) return;
    const bank = bankOf(own ? own[0] : g('bank'), warnings);
    if (!bank) errors.push('Thiếu Ngân hàng');
    if (!name) errors.push('Thiếu Tên tài sản');
    const value = amountOf(g('value'), 'Giá trị định giá', errors);
    let ratio = pctOf(g('ratio'), 'Tỷ lệ nhận thế chấp', errors);
    if (ratio === undefined && !errors.length) {
      ratio = 100;
      warnings.push('Không có Tỷ lệ nhận thế chấp, lấy 100%');
    }
    const valuationDate = dateOf(g('valuation'), 'Ngày định giá', errors);
    const receivedDate = dateOf(g('received'), 'Ngày nhận', errors) || valuationDate;
    const maturityDate = dateOf(g('maturity'), 'Ngày đến hạn', errors);
    if (valuationDate && maturityDate && typeof g('valuation') === 'number') {
      const sw = isoYmd(+valuationDate.slice(0, 4), +valuationDate.slice(8), +valuationDate.slice(5, 7));
      if (sw && sw !== valuationDate && maturityDate.slice(5) === sw.slice(5)) warnings.push(`Ngày định giá ${dmy(valuationDate)} có thể bị đảo ngày và tháng (${dmy(sw)}?)`);
    }
    if (valuationDate && maturityDate && maturityDate <= valuationDate) warnings.push('Ngày đến hạn không sau ngày định giá');
    // Phân bổ: "AQT" ⇒ 100%; "AQT 80%; SND 20%"
    const NO_ALLOC = 'Thiếu Đơn vị phân bổ';
    const parts = own ? [{ e: entityOf(own[1], errors, NO_ALLOC), p: 100 }] : s('alloc').split(/[;\n]/).map((t) => t.trim()).filter(Boolean).map((t) => {
      const q = t.match(/^(.*?)[\s:]*([\d.,]+)\s*%$/);
      return { e: entityOf(q ? q[1] : t, errors, NO_ALLOC), p: q ? parseNumber(q[2]) ?? NaN : NaN };
    });
    if (!parts.length) errors.push(NO_ALLOC);
    if (parts.length === 1 && Number.isNaN(parts[0].p)) parts[0].p = 100;
    if (parts.some((p) => Number.isNaN(p.p) || p.p <= 0)) errors.push('Phân bổ nhiều đơn vị phải ghi %, vd: AQT 80%; SND 20%');
    else if (r2(parts.reduce((t, p) => t + p.p, 0)) > 100) errors.push('Tổng phân bổ vượt 100%');
    const ids = parts.flatMap((p) => (p.e ? [p.e.id] : []));
    if (new Set(ids).size < ids.length) errors.push('Một đơn vị bị ghi 2 lần ở cột phân bổ');
    const nt = norm(`${s('type')} ${name}`);
    const type: AssetType = nt.includes('tietkiem') ? 'Sổ tiết kiệm' : nt.includes('dat') || nt.includes('batdongsan') || nt.includes('nha') ? 'Bất động sản' : nt.includes('xe') || nt.includes('phuongtien') || nt.includes('oto') ? 'Phương tiện' : 'Khác';
    const st = norm(s('status'));
    const status: AssetStatus = st.includes('giaichap') ? 'Đã giải chấp' : st.includes('dukien') || (!st && norm(name).includes('dukien')) ? 'Dự kiến' : 'Đang thế chấp';
    if (norm(s('note')).includes('datrahoso')) warnings.push('Ghi chú "đã trả hồ sơ": vẫn tính Đang thế chấp, kiểm tra lại');
    const rate = r4(pctOf(g('rate'), 'Lãi suất', errors) || 0);
    const mucdich = s('purpose');
    const purpose = [norm(mucdich) === 'tsbd' ? 'Tài sản bảo đảm' : norm(mucdich) === 'bl' ? 'Bảo lãnh' : mucdich, s('note')].filter(Boolean).join(' · ');
    if (!errors.length)
      data.assets.push({
        id: `as-i${stamp}-${data.assets.length + 1}`,
        name,
        owner: s('owner'),
        type,
        valuationDate,
        receivedDate: status === 'Dự kiến' && !g('received') ? '' : receivedDate,
        maturityDate,
        rate,
        purpose,
        files: [],
        value,
        ratio: ratio!,
        bankId: bank!.id,
        branch: s('branch'),
        allocations: parts.map((p, i) => ({ id: `a${i + 1}`, entityId: p.e!.id, mode: 'pct', pct: p.p, amount: 0 })),
        status,
        history: history(line, x.sheet),
      });
    push('asset', x, line, errors, warnings, [bank?.code || '', parts.map((p) => `${p.e?.code || '?'}${parts.length > 1 ? ` ${p.p}%` : ''}`).join(', '), name, type, m(value), pct(ratio), m(r2((value * (ratio || 0)) / 100)), dmy(maturityDate), status]);
  });

  // ---------- Hạn mức ----------
  each('line', (g, s, line, x) => {
    if (!s('bank') && !s('entity')) return;
    if (norm(s('bank')).startsWith('tong')) return;
    const errors: string[] = lenErrors('line', s);
    const warnings: string[] = [];
    const bank = bankOf(g('bank'), warnings);
    if (!bank) errors.push('Thiếu Ngân hàng');
    const entity = entityOf(g('entity'), errors);
    const lim1 = amountOf(g('l1'), 'Hạn mức Vay, BLTT, LC', errors, false);
    const lim2 = amountOf(g('l2'), 'Hạn mức BL khác', errors, false);
    if (!lim1 && !lim2) errors.push('Cần ít nhất 1 hạn mức');
    // Ngày hiệu lực ghi chữ (vd "Kể từ ngày ký") ⇒ để trống, cảnh báo
    const dt = (k: string, label: string) => {
      const d = parseDate(g(k));
      if (d === null) warnings.push(`${label} ghi "${s(k)}", để trống, cần nhập lại`);
      else if (!d) warnings.push(`Không có ${label}`);
      return d || '';
    };
    const from = dt('from', 'Từ ngày');
    const to = dt('to', 'Đến ngày');
    if (from && to && to <= from) errors.push('Đến ngày phải sau Từ ngày');
    if (to && to < today) warnings.push('Hạn mức đã hết hạn: còn lại = 0 cho tới khi cấp lại');
    const sr = (bank && entity && sheetRatios.get(`${bank.id}|${entity.id}`)) || {};
    const rV = pctOf(g('rV'), 'Tỷ lệ TSBĐ Vay', errors) ?? sr.V ?? 0;
    const other = (k: string, kind: GuaranteeKind, label: string) => pctOf(g(k), label, errors) ?? sr[kind] ?? rV;
    const number = s('number');
    if (number && data.lines.some((c) => c.bankId === bank?.id && c.entityId === entity?.id && norm(c.number) === norm(number))) warnings.push(`Trùng số hợp đồng ${number}`);
    if (bank && entity && from && to && data.lines.some((c) => c.bankId === bank.id && c.entityId === entity.id && c.from && c.to && c.from <= to && from <= c.to)) warnings.push('Chồng thời hạn với hợp đồng khác cùng ngân hàng, đơn vị');
    const rec: CreditLine = {
      id: `cl-i${stamp}-${data.lines.length + 1}`,
      bankId: bank?.id || '',
      entityId: entity?.id || '',
      branch: s('branch'),
      number,
      from,
      to,
      limitLoan: lim1,
      limitBl: lim2,
      ratioLoan: rV,
      ratioBltt: other('rTT', 'BLTT', 'Tỷ lệ TSBĐ BLTT'),
      ratioLc: other('rLC', 'LC', 'Tỷ lệ TSBĐ LC'),
      ratioBldt: other('rDT', 'BLDT', 'Tỷ lệ TSBĐ BLDT'),
      ratioBltu: other('rTU', 'BLTU', 'Tỷ lệ TSBĐ BLTU'),
      ratioBlthhd: other('rTH', 'BLTHHD', 'Tỷ lệ TSBĐ BLTHHĐ'),
      ratioBlbh: other('rBH', 'BLBH', 'Tỷ lệ TSBĐ BLBH'),
      ratioBlOther: other('rKH', 'KHAC', 'Tỷ lệ TSBĐ BL khác'),
      note: s('note'),
      files: [],
      history: history(line, x.sheet),
    };
    if (!errors.length) data.lines.push(rec);
    push('line', x, line, errors, warnings, [bank?.code || s('bank'), entity?.code || s('entity'), number, dmy(from), dmy(to), m(lim1), m(lim2), rV ? pct(rV) : 'Tín chấp']);
  });

  // ---------- Khế ước vay ----------
  const seenLoan = new Map<string, number>();
  each('loan', (g, s, line, x) => {
    if (!s('bank') && !s('entity') && g('amount') === '') return;
    if (norm(s('entity')).startsWith('tong') || norm(s('bank')).startsWith('tong')) return;
    const errors: string[] = lenErrors('loan', s);
    const warnings: string[] = [];
    const bank = bankOf(g('bank'), warnings);
    if (!bank) errors.push('Thiếu Ngân hàng');
    const entity = entityOf(g('entity'), errors);
    if (s('kind') && !['v', 'vay'].includes(norm(s('kind')))) errors.push(`Ký hiệu ${s('kind')} không phải khoản vay`);
    const amount = amountOf(g('amount'), 'Giá trị vay', errors);
    const from = dateOf(g('from'), 'Ngày giải ngân', errors, true);
    const to = dateOf(g('to'), 'Ngày đến hạn', errors, true);
    if (from && to && to <= from) errors.push('Ngày đến hạn phải sau ngày giải ngân');
    const rate0 = pctOf(g('rate'), 'Lãi suất', errors);
    const rate = rate0 === undefined ? undefined : r4(rate0);
    const paid = amountOf(g('paid'), 'Đã trả gốc', errors, false);
    if (paid > amount && amount) errors.push(`Đã trả gốc ${m(paid)} lớn hơn giá trị vay`);
    const full = paid > 0 && paid === amount;
    // Đã trả gốc (một phần hoặc hết) bắt buộc có Ngày trả gốc, không tự lấy ngày khác (Q-998)
    const paidDate = dateOf(g('paidDate'), 'Ngày trả gốc', errors, paid > 0);
    if (paidDate && from && paidDate < from) errors.push('Ngày trả gốc trước ngày giải ngân');
    const interestTo = dateOf(g('interestTo'), 'Đã trả lãi đến ngày', errors) || opts.interestTo;
    const rest = parseNumber(g('rest'));
    if (rest !== undefined && !Number.isNaN(rest) && Math.abs(amount - paid - rest) > 1) warnings.push(`Dư nợ trong file ${m(rest)} khác Giá trị vay − Đã trả = ${m(r2(amount - paid))}`);
    if (rate === undefined) warnings.push('Không có Lãi suất, lấy 0%, tiền lãi sẽ bằng 0');
    else if (rate >= 30 && rate <= 100) warnings.push(`Lãi suất ${rate}%/năm cao bất thường, kiểm tra lại`);
    if (outOfTerm(bank, entity, from)) warnings.push('Ngày giải ngân ngoài thời hạn hợp đồng hạn mức');
    if (to && to < today && !full) warnings.push('Quá hạn nhưng còn dư nợ');
    const number = s('number');
    const k = `${bank?.id}|${entity?.id}|${norm(number)}`;
    if (number && seenLoan.has(k)) warnings.push(`Trùng số khế ước với dòng ${seenLoan.get(k)}`);
    if (number && !seenLoan.has(k)) seenLoan.set(k, line);
    if (!errors.length) {
      const id = `ln-i${stamp}-${data.loans.length + 1}`;
      const l: Loan = {
        id,
        bankId: bank!.id,
        entityId: entity!.id,
        purpose: s('purpose') || 'Giải ngân',
        amount,
        rate: rate || 0,
        disburseDate: from,
        dueDate: to,
        number,
        note: s('note'),
        files: [],
        repayments: paid ? [{ id: `${id}-p1`, date: paidDate, amount: paid, note: 'Số đã trả từ file import', by, at }] : [],
        history: history(line, x.sheet),
      };
      // Kỳ lãi đã qua coi như đã trả đúng số lãi; khế ước đã trả hết gốc coi như trả hết lãi
      l.interestPays = interestTo
        ? interestSchedule(l, today)
            .filter((p) => (full && paidDate <= today ? p.to <= today : p.to <= interestTo))
            .map((p) => ({ id: `ip-${id}-${p.no}`, periodTo: p.to, date: p.to, amount: p.interest, note: 'Import số liệu ban đầu', by, at, calc: p.interest }))
        : [];
      data.loans.push(l);
    }
    push('loan', x, line, errors, warnings, [bank?.code || s('bank'), entity?.code || s('entity'), number, dmy(from), dmy(to), pct(rate), m(amount), m(paid), m(r2(amount - paid))]);
  });

  // ---------- Bảo lãnh / LC ----------
  const seenBl = new Map<string, number>();
  each('bl', (g, s, line, x) => {
    if (!s('bank') && !s('entity') && g('amount') === '') return;
    if (norm(s('entity')).startsWith('tong') || norm(s('bank')).startsWith('tong')) return;
    const errors: string[] = lenErrors('bl', s);
    const warnings: string[] = [];
    const bank = bankOf(g('bank'), warnings);
    if (!bank) errors.push('Thiếu Ngân hàng');
    const entity = entityOf(g('entity'), errors);
    const kind = kindOf(g('kind'));
    if (!kind) errors.push(s('kind') ? `Loại bảo lãnh ${s('kind')} không nhận ra` : 'Thiếu Loại bảo lãnh');
    const amount = amountOf(g('amount'), 'Giá trị bảo lãnh', errors);
    const from = dateOf(g('from'), 'Ngày phát hành', errors, true);
    const to = dateOf(g('to'), 'Ngày hết hạn', errors, true);
    if (from && to && to < from) errors.push('Ngày hết hạn trước ngày phát hành');
    let settledAt = dateOf(g('settled'), 'Ngày tất toán', errors);
    if (settledAt && from && settledAt < from) errors.push('Ngày tất toán trước ngày phát hành');
    if (x.map.settled === undefined) askSettle = true;
    if (x.map.settled === undefined && opts.settleExpired && to && to < today && !errors.length) {
      settledAt = to;
      settledByRule += 1;
    } else if (!settledAt && to && to < today) warnings.push('Đã qua ngày hết hạn, chưa tất toán: vẫn chiếm hạn mức');
    const number = s('number');
    const k = `${bank?.id}|${entity?.id}|${norm(number)}`;
    if (number && seenBl.has(k)) warnings.push(`Trùng số thư với dòng ${seenBl.get(k)}`);
    if (number && !seenBl.has(k)) seenBl.set(k, line);
    if (outOfTerm(bank, entity, from)) warnings.push('Ngày phát hành ngoài thời hạn hợp đồng hạn mức');
    // Tỷ lệ TSBĐ trống ⇒ theo hợp đồng đang áp dụng tại NGÀY PHÁT HÀNH (Q-103), không có ⇒ 0
    const c = bank && entity && from ? lineFor(data.lines, bank.id, entity.id, from) : undefined;
    const ratio = pctOf(g('ratio'), 'Tỷ lệ TSBĐ', errors) ?? (kind ? ratioOf(c, kind.kind) : 0);
    if (!errors.length)
      data.guarantees.push({
        id: `bl-i${stamp}-${data.guarantees.length + 1}`,
        bankId: bank!.id,
        entityId: entity!.id,
        kind: kind!.kind,
        otherName: kind!.otherName,
        projectCode: s('code'),
        projectName: s('project'),
        purpose: s('purpose'),
        number,
        from,
        to,
        amount,
        ratio,
        note: [s('file'), s('note')].filter(Boolean).join(' · '),
        files: [],
        settledAt: settledAt || undefined,
        settleNote: settledAt ? 'Import số liệu ban đầu' : undefined,
        history: history(line, x.sheet),
      });
    push('bl', x, line, errors, warnings, [bank?.code || s('bank'), entity?.code || s('entity'), kind ? kind.otherName || KIND_SHORT[kind.kind] : s('kind'), number, dmy(from), dmy(to), m(amount), dmy(settledAt)]);
  });

  if (!Object.values(rows).some((r) => r.length)) throw new Error('File không có dòng dữ liệu nào dưới dòng tiêu đề.');

  // ---------- Ghi chú chung + kiểm tra sau khi ghép ----------

  if (rows.loan.length) notes.push({ text: opts.interestTo ? `Các kỳ lãi có ngày trả đến ${dmy(opts.interestTo)} và lãi của khế ước đã trả hết gốc coi như đã trả.` : 'Chưa ghi đã trả kỳ lãi nào: mọi kỳ đã qua sẽ hiện Đến hạn trả.' });
  if (settledByRule) notes.push({ text: `${settledByRule} bảo lãnh đã qua ngày hết hạn được coi là đã tất toán tại ngày hết hạn.` });
  if (sheetRatios.size && rows.line.length) notes.push({ text: `Tỷ lệ TSBĐ lấy từ sheet tài sản: ${[...sheetRatios].map(([id, v]) => `${banks.find((b) => b.id === id.split('|')[0])?.code} – ${entities.find((e) => e.id === id.split('|')[1])?.code} ${v.V ?? '?'}%`).join(', ')}. Cặp khác là tín chấp (0%).` });
  const st = { ...data };
  const pairs = new Set([...data.loans.filter((l) => outstanding(l, today) > 0), ...data.guarantees.filter((x) => !(x.settledAt && x.settledAt <= today))].map((x) => `${x.bankId}|${x.entityId}`));
  pairs.forEach((p) => {
    const [b, e] = p.split('|');
    const name = `${banks.find((x) => x.id === b)?.code} – ${entities.find((x) => x.id === e)?.code}`;
    if (!data.lines.some((x) => x.bankId === b && x.entityId === e)) notes.push({ warn: true, text: `${name}: có khoản vay / bảo lãnh nhưng file không có hạn mức.` });
    // Không có hợp đồng đang áp dụng hôm nay ⇒ không so vượt hạn mức; vẫn so TSBĐ theo tỷ lệ hợp đồng hết hạn gần nhất
    const c = lineFor(data.lines, b, e);
    const u = usageOf(st, b, e);
    const maxLimit = c ? Math.max(c.limitLoan, c.limitBl) : 0;
    const total = r2(u.u1 + u.u2);
    if (c && u.u1 > c.limitLoan) notes.push({ warn: true, text: `${name}: đã dùng Vay, BLTT, LC ${m(u.u1)} vượt hạn mức ${m(c.limitLoan)}.` });
    if (c && u.u2 > c.limitBl) notes.push({ warn: true, text: `${name}: đã dùng BL khác ${m(u.u2)} vượt hạn mức ${m(c.limitBl)}.` });
    if (c && u.u1 <= c.limitLoan && u.u2 <= c.limitBl && total > maxLimit) notes.push({ warn: true, text: `${name}: tổng đã dùng ${m(total)} vượt hạn mức lớn nhất ${m(maxLimit)}, cả 2 nhóm còn 0.` });
    // Tài sản Dự kiến không tính vào TSBĐ đang có (Q-954)
    if (u.required > u.pledged) notes.push({ warn: true, text: `${name}: thiếu tài sản đảm bảo, cần ${m(u.required)}, đang có ${m(u.pledged)}.` });
  });
  // Danh mục chỉ thêm mã ngân hàng thật sự được dùng ở dòng hợp lệ; đơn vị vay không thêm (Q-1000)
  const usedB = new Set([...data.lines, ...data.loans, ...data.guarantees, ...data.assets].map((x) => x.bankId));
  data.banks = banks.filter((b) => usedB.has(b.id) || catalog.banks.some((x) => x.id === b.id));
  const sum = <T,>(xs: T[], f: (x: T) => number) => m(r2(xs.reduce((t, x) => t + f(x), 0)));
  return {
    rows,
    data,
    notes,
    askSettle,
    totals: {
      line: `Vay, BLTT, LC ${sum(data.lines, (c) => c.limitLoan)} · BL khác ${sum(data.lines, (c) => c.limitBl)}`,
      asset: `Định giá ${sum(data.assets, (a) => a.value)} · Giá trị TSBĐ ${sum(data.assets, (a) => r2((a.value * a.ratio) / 100))}`,
      loan: `Giá trị vay ${sum(data.loans, (l) => l.amount)} · Dư nợ ${sum(data.loans, (l) => outstanding(l))}`,
      bl: `Giá trị ${sum(data.guarantees, (x) => x.amount)} · Chưa tất toán ${sum(data.guarantees.filter((x) => !x.settledAt), (x) => x.amount)}`,
    },
  };
};

// ==========================================================================
// File mẫu
// ==========================================================================
const TEMPLATE: { sheet: string; cols: [string, string, string][] }[] = [
  {
    sheet: 'Hạn mức',
    cols: [
      ['Ngân hàng *', 'Mã ngân hàng ở Danh mục. Mã chưa có sẽ được thêm mới.', 'VCB'],
      ['Chi nhánh', '', 'CN Ba Đình'],
      ['Đơn vị *', 'Mã công ty trong danh mục Công ty. Mã chưa có thì dòng bị lỗi: thêm công ty ở màn Công ty trước.', 'AQT'],
      ['Số hợp đồng', '', '01/2026/HMTD'],
      ['Từ ngày', 'dd/mm/yyyy. Để trống thì cảnh báo thiếu ngày hiệu lực.', '01/03/2026'],
      ['Đến ngày', 'dd/mm/yyyy', '28/02/2027'],
      ['Hạn mức Vay, BLTT, LC', 'VNĐ. Cần ít nhất 1 trong 2 hạn mức.', '50,000,000,000'],
      ['Hạn mức BL khác', 'VNĐ', '20,000,000,000'],
      ['Tỷ lệ TSBĐ Vay (%)', 'Để trống = tín chấp (0%).', '45'],
      ['Tỷ lệ TSBĐ BLTT (%)', 'Để trống = bằng tỷ lệ Vay (áp dụng cho mọi cột tỷ lệ còn lại).', '10'],
      ['Tỷ lệ TSBĐ LC (%)', '', '10'],
      ['Tỷ lệ TSBĐ BLDT (%)', '', '10'],
      ['Tỷ lệ TSBĐ BLTU (%)', '', '45'],
      ['Tỷ lệ TSBĐ BLTHHĐ (%)', '', '45'],
      ['Tỷ lệ TSBĐ BLBH (%)', '', '45'],
      ['Tỷ lệ TSBĐ BL khác (%)', '', '45'],
      ['Ghi chú', '', ''],
    ],
  },
  {
    sheet: 'Tài sản đảm bảo',
    cols: [
      ['Ngân hàng *', 'Ngân hàng nhận thế chấp.', 'VCB'],
      ['Chi nhánh', '', ''],
      ['Tên tài sản *', '', 'Sổ tiết kiệm số 01'],
      ['Loại tài sản', 'Sổ tiết kiệm / Bất động sản / Phương tiện / Khác. Để trống thì đoán theo tên.', 'Sổ tiết kiệm'],
      ['Chủ sở hữu', '', 'Công ty CP Aequitas'],
      ['Giá trị định giá *', 'VNĐ', '1,000,000,000'],
      ['Tỷ lệ nhận thế chấp (%)', 'Để trống = 100%.', '100'],
      ['Ngày định giá', 'dd/mm/yyyy', '10/03/2026'],
      ['Ngày nhận', 'Để trống = Ngày định giá.', ''],
      ['Ngày đến hạn', 'Ngày đáo hạn sổ tiết kiệm.', '10/03/2027'],
      ['Lãi suất (%)', '', '5.2'],
      ['Đơn vị phân bổ *', '1 đơn vị: ghi mã. Nhiều đơn vị: AQT 80%; SND 20%', 'AQT 80%; SND 20%'],
      ['Trạng thái', 'Đang thế chấp / Dự kiến / Đã giải chấp. Để trống = Đang thế chấp.', 'Đang thế chấp'],
      ['Mục đích', '', ''],
      ['Ghi chú', '', ''],
    ],
  },
  {
    sheet: 'Khế ước vay',
    cols: [
      ['Đơn vị *', '', 'AQT'],
      ['Ngân hàng *', '', 'VCB'],
      ['Số khế ước', '', 'KU-0001'],
      ['Mục đích', '', 'Thanh toán lương'],
      ['Lãi suất (%/năm)', 'Để trống thì cảnh báo, lãi bằng 0.', '7.5'],
      ['Ngày giải ngân *', 'dd/mm/yyyy', '10/10/2026'],
      ['Ngày đến hạn *', 'dd/mm/yyyy', '10/04/2027'],
      ['Giá trị vay *', 'VNĐ', '2,000,000,000'],
      ['Đã trả gốc', 'Tổng gốc đã trả đến nay.', '500,000,000'],
      ['Ngày trả gốc', 'dd/mm/yyyy. Bắt buộc khi cột Đã trả gốc lớn hơn 0 (trả một phần hoặc trả hết).', '10/12/2026'],
      ['Đã trả lãi đến ngày', 'Để trống thì theo ngày chọn trên popup import.', '25/11/2026'],
      ['Ghi chú', '', ''],
    ],
  },
  {
    sheet: 'Bảo lãnh LC',
    cols: [
      ['Đơn vị *', '', 'AQT'],
      ['Ngân hàng *', '', 'MB'],
      ['Loại bảo lãnh *', 'BLDT / BLTU / BLTHHĐ / BLBH / BLTT / LC / Khác', 'BLDT'],
      ['Số thư', '', 'BL-0001'],
      ['Mã dự án', 'Để trống = không có mã dự án.', ''],
      ['Tên dự án', '', 'Gói thầu mẫu'],
      ['Nội dung', '', ''],
      ['Ngày phát hành *', 'dd/mm/yyyy', '01/11/2026'],
      ['Ngày hết hạn *', 'dd/mm/yyyy', '01/03/2027'],
      ['Giá trị bảo lãnh *', 'VNĐ', '300,000,000'],
      ['Tỷ lệ TSBĐ (%)', 'Để trống = theo hợp đồng hạn mức của ngân hàng, đơn vị tại ngày phát hành.', ''],
      ['Ngày tất toán', 'Để trống = chưa tất toán, vẫn chiếm hạn mức kể cả đã hết hạn.', ''],
      ['Ghi chú', '', ''],
    ],
  },
];
export const downloadLoanTemplate = () => {
  const wb = XLSX.utils.book_new();
  TEMPLATE.forEach((t) => {
    const ws = XLSX.utils.aoa_to_sheet([t.cols.map((c) => c[0])]);
    ws['!cols'] = t.cols.map((c) => ({ wch: Math.max(14, c[0].length + 3) }));
    XLSX.utils.book_append_sheet(wb, ws, t.sheet);
  });
  const guide = XLSX.utils.aoa_to_sheet([
    ['HƯỚNG DẪN IMPORT SỐ LIỆU BAN ĐẦU, KHẾ ƯỚC VAY'],
    ['Điền vào 4 sheet, mỗi dòng 1 bản ghi. Cột có dấu * là bắt buộc. Không đổi tên cột; thứ tự cột tuỳ ý. Phần nào không có số liệu thì để trống sheet đó.'],
    ['Import sẽ thay toàn bộ hạn mức, tài sản, khế ước, bảo lãnh đang có trên màn. Danh mục ngân hàng được giữ lại; đơn vị phải có sẵn trong danh mục Công ty.'],
    ['Tỷ lệ, lãi suất: gõ 45 hoặc 45%. Số tiền: gõ số, hoặc 1,234,567.'],
    [],
    ['Sheet', 'Cột', 'Cách điền', 'Ví dụ'],
    ...TEMPLATE.flatMap((t) => t.cols.map((c) => [t.sheet, c[0], c[1], c[2]])),
  ]);
  guide['!cols'] = [{ wch: 18 }, { wch: 26 }, { wch: 78 }, { wch: 24 }];
  XLSX.utils.book_append_sheet(wb, guide, 'Hướng dẫn');
  XLSX.writeFile(wb, 'Mau_import_khe_uoc_vay.xlsx');
};
