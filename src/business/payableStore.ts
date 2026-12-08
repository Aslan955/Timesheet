/**
 * Công nợ phải trả — theo file mẫu "Công nợ phải trả - Gửi Nam.xlsx" (sheet "Phải trả").
 *  Mỗi dòng = 1 khoản công ty phải trả:
 *   A ID (số đề nghị trên iMIS) · B–D Ngày đề nghị · E–G Ngày hoàn thiện hồ sơ · H–J Hạn thanh toán · K Người đề nghị · L Người nhận tiền
 *   · M Khối · N Mã dự án · O Tên dự án (tự lấy theo mã) · P Nội dung · Q Số hóa đơn · R Loại tiền · S Số tiền nguyên tệ · T Tỷ giá
 *   · U Quy đổi VNĐ (= S × T) · V Số tiền đã thanh toán (nguyên tệ, = Σ các đợt CFO đã chi) · W Còn phải thanh toán (= (S − V) × T)
 *   · X Công ty · Y–AA Ngày thanh toán thực tế + AB Hình thức (CFO điền; 1 dòng có nhiều đợt, sửa ngày được nhiều lần) · AC Ghi chú (nhóm Tài chính).
 *  Người dùng: Kế toán (nhập A–X, import), CFO (điền các đợt thanh toán Y–AB — điền là chi luôn), nhóm Tài chính (ghi chú).
 *  Nguồn: nhập tay, import Excel, tự sinh từ Đề nghị thanh toán (QT-003) đã duyệt ở phân hệ Quy trình. Dữ liệu mẫu giả lập.
 */
import { useSyncExternalStore } from 'react';
import type { BizProject } from './BusinessProjectContext';
import { ProcRequest, getRequests } from '../components/process/requestStore';
import { PROC_PEOPLE } from '../components/process/processStore';

export const COMPANIES = ['AQT', 'SND', 'MT', 'A89', 'VTX', 'BDA'];
export const DIVISIONS = ['G1', 'G2', 'G3', 'G4', 'BFSI', 'GPDV', 'HC'];
export const PAY_METHODS = ['Chuyển khoản', 'Tiền mặt', 'Bù trừ công nợ', 'Thẻ tín dụng', 'Khác'];

// ---- Đối tượng nhận tiền + tài khoản nhận ----
export type PayeeType = 'employee' | 'external';
export const PAYEE_TYPE_LABEL: Record<PayeeType, string> = { employee: 'Nhân viên công ty', external: 'Cá nhân / tổ chức bên ngoài công ty' };
export const PAYEE_TYPE_SHORT: Record<PayeeType, string> = { employee: 'Nhân viên', external: 'Bên ngoài' };
export const BANKS = ['Vietcombank', 'VietinBank', 'BIDV', 'Agribank', 'Techcombank', 'MB Bank', 'ACB', 'VPBank', 'TPBank', 'Sacombank', 'HDBank', 'VIB', 'SHB', 'OCB'];
/** Nhân viên công ty (danh mục dùng chung — bản chính thức lấy từ hồ sơ nhân viên IMIS). */
export const EMPLOYEES = PROC_PEOPLE;
/** Tài khoản nhận tiền theo hồ sơ nhân viên — dữ liệu mẫu giả lập, không phải số thật. */
export const empBankOf = (name: string): { account: string; bank: string } | undefined => {
  const i = EMPLOYEES.indexOf(name.trim());
  return i < 0 ? undefined : { account: `9999${String(10_000_000 + i * 731).padStart(8, '0')}`, bank: BANKS[(i * 5) % 8] };
};
/** Tự nhận biết đối tượng nhận tiền theo tên (dùng khi import / tự sinh). */
export const payeeInfo = (name: string, account = '', bank = '') => {
  const emp = empBankOf(name);
  return { payeeType: (emp ? 'employee' : 'external') as PayeeType, bankAccount: account || emp?.account || '', bankName: bank || emp?.bank || '' };
};
export const bankText = (p: { bankAccount: string; bankName: string }) => [p.bankAccount, p.bankName].filter(Boolean).join(' · ');

// ---- Người dùng ----
export type ApRole = 'accountant' | 'cfo' | 'finance';
export const AP_USERS: { name: string; role: ApRole }[] = [
  { name: 'Kế toán công nợ', role: 'accountant' },
  { name: 'CFO', role: 'cfo' },
  { name: 'Chị', role: 'finance' },
  { name: 'Hương', role: 'finance' },
  { name: 'Ngọc', role: 'finance' },
];
export const AP_ROLE_LABEL: Record<ApRole, string> = { accountant: 'Kế toán', cfo: 'CFO', finance: 'Nhóm Tài chính' };
export const roleOf = (u: string): ApRole => AP_USERS.find((x) => x.name === u)?.role || 'finance';
/** Kế toán: nhập / sửa / xoá / import dòng công nợ (A–X). */
export const canEditLine = (u: string) => roleOf(u) === 'accountant';
/** CFO: điền các đợt thanh toán (Y–AB). */
export const canPay = (u: string) => roleOf(u) === 'cfo';
/** Ghi chú (AC): mọi người thuộc nhóm Tài chính (gồm Kế toán, CFO). */
export const canNote = (_u: string) => true;

export interface ApPayment {
  id: string;
  /** Ngày thanh toán thực tế (Y–AA). */
  date: string;
  /** Số tiền nguyên tệ của đợt (cùng loại tiền với dòng công nợ). */
  amountFx: number;
  /** Hình thức (AB). */
  method: string;
  note?: string;
  by: string;
  at: string;
}
export interface ApLog {
  at: string;
  by: string;
  action: 'Tạo công nợ' | 'Tự sinh từ đề nghị thanh toán' | 'Import Excel' | 'Sửa thông tin' | 'Thanh toán' | 'Sửa đợt thanh toán' | 'Xoá đợt thanh toán' | 'Ghi chú';
  detail: string;
  reason?: string;
}
export type ApSource = 'manual' | 'import' | 'request' | 'seed';
export const SOURCE_LABEL: Record<ApSource, string> = { manual: 'Nhập tay', import: 'Import Excel', request: 'Đề nghị thanh toán', seed: 'Dữ liệu mẫu' };
export interface Payable {
  id: string;
  /** A — số đề nghị trên iMIS (VD DNTT-0012) để tra cứu. */
  reqCode: string;
  /** Đề nghị gốc (tự sinh): id đơn + số dòng bảng chi tiết. */
  reqRef?: string;
  source: ApSource;
  requestDate: string; // B–D
  docDate: string; // E–G Ngày hoàn thiện hồ sơ
  dueDate: string; // H–J
  requester: string; // K
  payee: string; // L
  /** Đối tượng nhận tiền: nhân viên công ty / cá nhân, tổ chức bên ngoài (thêm ngoài file mẫu). */
  payeeType: PayeeType;
  /** Số tài khoản – ngân hàng nhận tiền (thêm ngoài file mẫu). */
  bankAccount: string;
  bankName: string;
  division: string; // M
  projectCode: string; // N
  projectName: string; // O
  content: string; // P
  invoiceNo: string; // Q
  currency: string; // R
  amountFx: number; // S
  rate: number; // T
  company: string; // X
  note: string; // AC
  payments: ApPayment[];
  history: ApLog[];
}

// ---- Công thức (như file Excel) ----
const r2 = (x: number) => Math.round(x * 100) / 100;
/** U = S × T */
export const vndOf = (p: Payable) => Math.round(p.amountFx * p.rate);
/** V — số đã thanh toán (nguyên tệ) */
export const paidFxOf = (p: Payable) => r2(p.payments.reduce((s, x) => s + x.amountFx, 0));
export const paidVndOf = (p: Payable) => Math.round(paidFxOf(p) * p.rate);
/** Còn phải thanh toán theo nguyên tệ */
export const remFxOf = (p: Payable) => Math.max(0, r2(p.amountFx - paidFxOf(p)));
/** W = (S − V) × T */
export const remVndOf = (p: Payable) => Math.round(remFxOf(p) * p.rate);
export type ApState = 'Đã thanh toán đủ' | 'Thanh toán một phần' | 'Chưa thanh toán';
export const stateOf = (p: Payable): ApState => (remFxOf(p) <= 0 ? 'Đã thanh toán đủ' : p.payments.length ? 'Thanh toán một phần' : 'Chưa thanh toán');
export const lastPayDate = (p: Payable) => p.payments.map((x) => x.date).sort().pop() || '';

export const todayIso = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
export const addDays = (d: string, k: number) => {
  const t = new Date(`${d}T00:00:00Z`);
  t.setUTCDate(t.getUTCDate() + k);
  return t.toISOString().slice(0, 10);
};
export const daysBetween = (a: string, b: string) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86_400_000);
/** Quá hạn: còn nợ và hôm nay > hạn TT (số ngày quá hạn); đã trả đủ ⇒ ngày trả đủ − hạn. */
export const lateOf = (p: Payable, today = todayIso()) => {
  if (!p.dueDate) return { days: 0, settled: stateOf(p) === 'Đã thanh toán đủ' };
  const settled = stateOf(p) === 'Đã thanh toán đủ';
  return { days: daysBetween(p.dueDate, settled ? lastPayDate(p) : today), settled };
};
export const dmy = (d: string) => (d ? d.split('-').reverse().join('/') : '');
const fmt = (v: number) => Math.round(v || 0).toLocaleString('en-US');
const fx = (v: number) => (v || 0).toLocaleString('en-US', { maximumFractionDigits: 2 });

// ==========================================================================
// Store
// ==========================================================================
interface ApState2 {
  items: Payable[];
  seeded: boolean;
}
let S: ApState2 = { items: [], seeded: false };
const SUBS = new Set<() => void>();
const set = (f: (s: ApState2) => ApState2) => {
  S = f(S);
  SUBS.forEach((cb) => cb());
};
export const usePayables = () => useSyncExternalStore((cb) => (SUBS.add(cb), () => void SUBS.delete(cb)), () => S);

let USER = 'Kế toán công nợ';
const U_SUBS = new Set<() => void>();
export const setApUser = (u: string) => ((USER = u), U_SUBS.forEach((f) => f()));
export const useApUser = () => useSyncExternalStore((cb) => (U_SUBS.add(cb), () => void U_SUBS.delete(cb)), () => USER);

const nowIso = () => new Date().toISOString();
const log = (by: string, action: ApLog['action'], detail: string, reason?: string): ApLog => ({ at: nowIso(), by, action, detail, reason });
const payText = (p: Payable, x: ApPayment) => `${fx(x.amountFx)} ${p.currency}${p.currency !== 'VND' ? ` (= ${fmt(x.amountFx * p.rate)} VNĐ)` : ''} ngày ${dmy(x.date)} · ${x.method}`;

/** Số ID tiếp theo cho dòng nhập tay (CNPT-0001). */
export const nextCode = (items: Payable[]) => `CNPT-${String(items.filter((x) => x.reqCode.startsWith('CNPT-')).length + 1).padStart(4, '0')}`;

export const apActions = {
  save(by: string, p: Payable, isNew: boolean) {
    set((s) => {
      const old = s.items.find((x) => x.id === p.id);
      const changes = old ? diff(old, p) : '';
      const h = isNew ? [log(by, 'Tạo công nợ', `${p.reqCode} · ${p.content} · ${fx(p.amountFx)} ${p.currency}`)] : changes ? [log(by, 'Sửa thông tin', changes)] : [];
      const next = { ...p, history: [...(old?.history || p.history || []), ...h] };
      return { ...s, items: isNew ? [next, ...s.items] : s.items.map((x) => (x.id === p.id ? next : x)) };
    });
  },
  remove(id: string) {
    set((s) => ({ ...s, items: s.items.filter((x) => x.id !== id) }));
  },
  addMany(items: Payable[]) {
    set((s) => ({ ...s, items: [...items, ...s.items] }));
  },
  /** CFO điền 1 đợt thanh toán (điền là chi luôn ⇒ cộng ngay vào Số tiền đã thanh toán). */
  pay(by: string, id: string, x: Omit<ApPayment, 'id' | 'by' | 'at'>) {
    set((s) => ({
      ...s,
      items: s.items.map((p) => {
        if (p.id !== id) return p;
        const pm: ApPayment = { ...x, id: `TT-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`, by, at: nowIso() };
        return { ...p, payments: [...p.payments, pm], history: [...p.history, log(by, 'Thanh toán', `Đợt ${p.payments.length + 1}: ${payText(p, pm)}${x.note ? ` — ${x.note}` : ''}`)] };
      }),
    }));
  },
  /** Sửa đợt thanh toán (đổi ngày / số tiền / hình thức) — lưu lịch sử, có lý do. */
  editPayment(by: string, id: string, pid: string, x: Omit<ApPayment, 'id' | 'by' | 'at'>, reason: string) {
    set((s) => ({
      ...s,
      items: s.items.map((p) => {
        if (p.id !== id) return p;
        const k = p.payments.findIndex((z) => z.id === pid);
        const old = p.payments[k];
        const parts = [
          old.date !== x.date && `ngày ${dmy(old.date)} → ${dmy(x.date)}`,
          old.amountFx !== x.amountFx && `số tiền ${fx(old.amountFx)} → ${fx(x.amountFx)} ${p.currency}`,
          old.method !== x.method && `hình thức ${old.method} → ${x.method}`,
          (old.note || '') !== (x.note || '') && `ghi chú "${old.note || ''}" → "${x.note || ''}"`,
        ].filter(Boolean);
        if (!parts.length) return p;
        return { ...p, payments: p.payments.map((z) => (z.id === pid ? { ...z, ...x, by, at: nowIso() } : z)), history: [...p.history, log(by, 'Sửa đợt thanh toán', `Đợt ${k + 1}: ${parts.join('; ')}`, reason || undefined)] };
      }),
    }));
  },
  deletePayment(by: string, id: string, pid: string, reason: string) {
    set((s) => ({
      ...s,
      items: s.items.map((p) => {
        if (p.id !== id) return p;
        const k = p.payments.findIndex((z) => z.id === pid);
        return { ...p, payments: p.payments.filter((z) => z.id !== pid), history: [...p.history, log(by, 'Xoá đợt thanh toán', `Đợt ${k + 1}: ${payText(p, p.payments[k])}`, reason || undefined)] };
      }),
    }));
  },
  setNote(by: string, id: string, note: string) {
    set((s) => ({ ...s, items: s.items.map((p) => (p.id === id && p.note !== note ? { ...p, note, history: [...p.history, log(by, 'Ghi chú', note ? `"${p.note}" → "${note}"` : 'Xoá ghi chú')] } : p)) }));
  },
};

const LABEL: Partial<Record<keyof Payable, string>> = {
  reqCode: 'ID',
  requestDate: 'Ngày đề nghị',
  docDate: 'Ngày hoàn thiện hồ sơ',
  dueDate: 'Hạn thanh toán',
  requester: 'Người đề nghị',
  payee: 'Người nhận tiền',
  payeeType: 'Đối tượng nhận tiền',
  bankAccount: 'Số tài khoản',
  bankName: 'Ngân hàng',
  division: 'Khối',
  projectCode: 'Mã dự án',
  content: 'Nội dung',
  invoiceNo: 'Số hóa đơn',
  currency: 'Loại tiền',
  amountFx: 'Số tiền nguyên tệ',
  rate: 'Tỷ giá',
  company: 'Công ty',
};
const diff = (a: Payable, b: Payable) =>
  (Object.keys(LABEL) as (keyof Payable)[])
    .filter((k) => a[k] !== b[k])
    .map((k) => {
      const v = (x: Payable) => (k === 'payeeType' ? PAYEE_TYPE_LABEL[x.payeeType] : String(x[k] ?? '')) || '—';
      return `${LABEL[k]}: ${v(a)} → ${v(b)}`;
    })
    .join('; ');

// ==========================================================================
// Tự sinh từ Đề nghị thanh toán (QT-003) đã duyệt — mỗi dòng bảng chi tiết = 1 dòng công nợ
// ==========================================================================
const fieldOf = (r: ProcRequest, label: string) => {
  const fd = r.runs[0]?.def.fields.find((x) => x.label === label);
  return fd ? r.runs[0].data[fd.id] : undefined;
};
const tableOf = (r: ProcRequest, label: string): Record<string, string | number>[] => {
  const fd = r.runs[0]?.def.fields.find((x) => x.label === label);
  const v = fd ? r.runs[0].data[fd.id] : undefined;
  if (!fd || !v || typeof v !== 'object' || Array.isArray(v) || !('rows' in v)) return [];
  const cols = fd.cfg?.columns || [];
  return v.rows.map((row) => Object.fromEntries(Object.entries(row).map(([k, x]) => [cols.find((c) => c.id === k)?.name || k, x])));
};
export const PAYMENT_PROCESS = 'QT-003';
/** Dòng công nợ chờ tạo từ đề nghị đã duyệt (chưa có trong danh sách). */
export const pendingFromRequests = (items: Payable[], projects: BizProject[], refRate: (c: string) => number): Payable[] => {
  const have = new Set(items.map((x) => x.reqRef).filter(Boolean));
  const out: Payable[] = [];
  getRequests()
    .filter((r) => r.processCode === PAYMENT_PROCESS && r.status === 'approved')
    .forEach((r) => {
      const rows = tableOf(r, 'Bảng chi tiết đề nghị thanh toán');
      const done = [...r.history].reverse().find((h) => h.action.startsWith('Hoàn tất'))?.at || r.submittedAt || r.createdAt;
      const who = fieldOf(r, 'Người đề nghị');
      const purpose = String(fieldOf(r, 'Mục đích thanh toán') || '');
      rows.forEach((row, k) => {
        const ref = `${r.id}#${k + 1}`;
        if (have.has(ref)) return;
        const raw = String(row['Mã dự án'] || '');
        const code = raw.split('·')[0].trim();
        const bp = projects.find((p) => p.masterCode === code);
        const cur = String(row['Loại tiền'] || 'VND');
        out.push({
          id: `AP-${r.id}-${k + 1}`,
          reqCode: rows.length > 1 ? `${r.code}/${k + 1}` : r.code,
          reqRef: ref,
          source: 'request',
          requestDate: (r.submittedAt || r.createdAt).slice(0, 10),
          docDate: done.slice(0, 10),
          dueDate: String(fieldOf(r, 'Hạn thanh toán') || ''),
          requester: Array.isArray(who) ? who.join(', ') : String(who || r.creator),
          payee: String(fieldOf(r, 'Tổ chức/Cá nhân nhận tiền') || ''),
          ...payeeInfo(String(fieldOf(r, 'Tổ chức/Cá nhân nhận tiền') || ''), String(fieldOf(r, 'Số tài khoản') || ''), String(fieldOf(r, 'Ngân hàng') || '')),
          division: bp?.division || '',
          // Khoản không thuộc dự án trong Danh sách dự án (VD "NỘI BỘ · Chi phí chung") ⇒ để trống mã, giữ tên theo đề nghị
          projectCode: bp ? code : '',
          projectName: bp?.name || raw.split('·')[1]?.trim() || raw,
          content: [purpose, String(row['Khoản chi'] || '')].filter(Boolean).join(' — '),
          invoiceNo: '',
          currency: cur,
          amountFx: Number(row['Số tiền thanh toán'] || 0),
          rate: cur === 'VND' ? 1 : refRate(cur) || 0,
          company: 'AQT',
          note: '',
          payments: [],
          history: [{ at: done, by: 'Hệ thống', action: 'Tự sinh từ đề nghị thanh toán', detail: `Đề nghị ${r.code} "${r.title}" đã duyệt — dòng ${k + 1}/${rows.length}` }],
        });
      });
    });
  return out;
};
export const syncFromRequests = (projects: BizProject[], refRate: (c: string) => number) => {
  const add = pendingFromRequests(S.items, projects, refRate);
  if (add.length) apActions.addMany(add);
  return add.length;
};

// ==========================================================================
// Dữ liệu mẫu (giả lập) — gắn với dự án có trong Danh sách dự án
// ==========================================================================
const PAYEES = ['Công ty TNHH Phần mềm Mẫu A', 'Công ty CP Hạ tầng Số Mẫu B', 'Công ty TNHH Dịch vụ Đám mây Mẫu C', 'Đối tác tư vấn Mẫu D (Singapore)', 'Công ty TNHH Thiết bị Mẫu E', 'Văn phòng luật Mẫu F', 'Công ty CP Truyền thông Mẫu G'];
const PEOPLE = ['Trần Thị Bình', 'Lê Hoàng Cường', 'Phạm Thu Dung', 'Hoàng Minh Đức', 'Đặng Quốc Huy', 'Ngô Thị Lan'];
export const seedPayables = (projects: BizProject[], refRate: (c: string) => number) => {
  if (S.seeded) return;
  const ps = projects.filter((p) => p.masterCode).slice(0, 8);
  const today = todayIso();
  const items: Payable[] = [];
  const mk = (k: number, x: Partial<Payable> & { pays?: [number, number, string][] }) => {
    const p = ps[k % Math.max(1, ps.length)];
    const req = x.requestDate || (x.dueDate ? addDays(x.dueDate, -30) : addDays(today, -40 + k * 3));
    const cur = x.currency || 'VND';
    const rec: Payable = {
      id: `AP-seed-${k}`,
      reqCode: `DNTT-${String(120 + k).padStart(4, '0')}`,
      source: 'seed',
      requestDate: req,
      docDate: x.docDate || addDays(req, 3),
      dueDate: x.dueDate || addDays(req, 30),
      requester: PEOPLE[k % PEOPLE.length],
      payee: x.payee || PAYEES[k % PAYEES.length],
      ...(x.payee ? payeeInfo(x.payee) : { payeeType: 'external' as const, bankAccount: `8888${String(20_000_000 + (k % PAYEES.length) * 977).padStart(8, '0')}`, bankName: BANKS[((k % PAYEES.length) * 3 + 1) % BANKS.length] }),
      division: p?.division || DIVISIONS[k % DIVISIONS.length],
      projectCode: p?.masterCode || '',
      projectName: p?.name || '',
      content: x.content || 'Thanh toán chi phí dự án',
      invoiceNo: x.invoiceNo ?? `00${(4210 + k * 7).toString()}`,
      currency: cur,
      amountFx: x.amountFx || 0,
      rate: x.rate || (cur === 'VND' ? 1 : refRate(cur)),
      company: x.company || COMPANIES[k % 3 === 0 ? 0 : k % 3 === 1 ? 4 : 1],
      note: x.note || '',
      payments: [],
      history: [{ at: `${req}T09:00:00.000Z`, by: 'Kế toán công nợ', action: 'Tạo công nợ', detail: 'Dữ liệu mẫu' }],
    };
    (x.pays || []).forEach(([dd, amt, method], j) => {
      const pm: ApPayment = { id: `TT-seed-${k}-${j}`, date: addDays(today, dd), amountFx: amt, method, by: 'CFO', at: `${addDays(today, dd)}T10:00:00.000Z` };
      rec.payments.push(pm);
      rec.history.push({ at: pm.at, by: 'CFO', action: 'Thanh toán', detail: `Đợt ${j + 1}: ${payText(rec, pm)}` });
    });
    items.push(rec);
  };
  mk(0, { content: 'Thuê máy chủ đám mây tháng 11', amountFx: 48_500_000, dueDate: addDays(today, -12), pays: [[-10, 48_500_000, 'Chuyển khoản']] });
  mk(1, { content: 'Mua bản quyền phần mềm cơ sở dữ liệu', currency: 'USD', amountFx: 12_000, dueDate: addDays(today, -5), pays: [[-8, 5_000, 'Chuyển khoản'], [-2, 3_000, 'Chuyển khoản']], note: 'Đợt cuối chờ nghiệm thu' });
  mk(2, { content: 'Thuê chuyên gia tư vấn triển khai giai đoạn 2', currency: 'SGD', amountFx: 8_400, dueDate: addDays(today, 4), pays: [[-3, 4_200, 'Chuyển khoản']] });
  mk(3, { content: 'Thiết bị mạng lắp đặt tại khách hàng', amountFx: 126_000_000, dueDate: addDays(today, -20), note: 'Chờ bố trí nguồn' });
  mk(4, { content: 'Chi phí thuê ngoài kiểm thử (outsource)', amountFx: 75_000_000, dueDate: addDays(today, 2) });
  mk(5, { content: 'Phí tư vấn pháp lý hợp đồng', amountFx: 22_000_000, dueDate: addDays(today, 10), invoiceNo: '' });
  mk(6, { content: 'In ấn, truyền thông hội thảo', amountFx: 15_400_000, dueDate: addDays(today, -1), pays: [[-1, 10_000_000, 'Chuyển khoản'], [0, 5_400_000, 'Tiền mặt']] });
  mk(7, { content: 'Gia hạn chứng thư số và tên miền', currency: 'USD', amountFx: 1_850, dueDate: addDays(today, 15) });
  mk(8, { content: 'Mua máy trạm cho đội dự án', amountFx: 96_000_000, dueDate: addDays(today, -35), pays: [[-30, 40_000_000, 'Chuyển khoản']], note: 'Nhà cung cấp đồng ý giãn đợt 2' });
  mk(9, { content: 'Hoàn ứng chi phí đi lại triển khai tại Đà Nẵng', payee: 'Đặng Quốc Huy', amountFx: 18_600_000, dueDate: addDays(today, 6), invoiceNo: '' });
  set((s) => ({ ...s, seeded: true, items: [...items, ...s.items] }));
  syncFromRequests(projects, refRate);
};
