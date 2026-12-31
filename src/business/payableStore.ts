/**
 * Công nợ phải trả — theo file mẫu "Công nợ phải trả - Gửi Nam.xlsx" (sheet "Phải trả").
 *  Mỗi dòng = 1 khoản công ty phải trả:
 *   A ID (số đề nghị trên iMIS) · B–D Ngày đề nghị · E–G Ngày hoàn thiện hồ sơ · H–J Hạn thanh toán · K Người đề nghị · L Người nhận tiền
 *   · M Khối · N Mã dự án · O Tên dự án (tự lấy theo mã) · P Nội dung · Q Số hóa đơn · R Loại tiền · S Số tiền nguyên tệ · T Tỷ giá
 *   · U Quy đổi VNĐ (= S × T) · V Số tiền đã thanh toán (nguyên tệ, = Σ các đợt CFO đã chi) · W Còn phải thanh toán (= (S − V) × T)
 *   · X Công ty · Y–AA Ngày thanh toán thực tế + AB Hình thức (CFO điền; 1 dòng có nhiều đợt, sửa ngày được nhiều lần) · AC Ghi chú (nhóm Tài chính).
 *  Người dùng: Kế toán (nhập A–X, import, bấm Chi tiền theo kế hoạch), CFO (lên kế hoạch chi từng dòng: toàn bộ hoặc 1 phần, lập tiếp lần 2, 3…;
 *  vẫn tự chi được), nhóm Tài chính (ghi chú), BOD (chỉ xem). Mỗi lần Chi tiền = 1 đợt thanh toán Y–AB (điền là chi luôn), có tỷ giá riêng.
 *  Nguồn: nhập tay, import Excel (không tự sinh từ Đề nghị thanh toán). Dữ liệu mẫu giả lập.
 */
import { useSyncExternalStore } from 'react';
import type { BizProject } from './BusinessProjectContext';
import { PROC_PEOPLE } from '../components/process/processStore';

export const COMPANIES = ['AQT', 'SND', 'MT', 'A89', 'VTX', 'BDA'];
export const DIVISIONS = ['G1', 'G2', 'G3', 'G4', 'BFSI', 'GPDV', 'Health Care'];
/** File Excel cũ của Kế toán ghi khối Health Care là "HC" — import vẫn nhận. */
export const DIVISION_ALIAS: Record<string, string> = { hc: 'Health Care', hcare: 'Health Care', healthcare: 'Health Care' };
export const PAY_METHODS = ['Chuyển khoản', 'Tiền mặt', 'Bù trừ công nợ', 'Thẻ tín dụng', 'Khác'];

// ---- Đối tượng nhận tiền + tài khoản nhận ----
export type PayeeType = 'employee' | 'external';
export const PAYEE_TYPE_LABEL: Record<PayeeType, string> = { employee: 'Nhân viên công ty', external: 'Cá nhân / tổ chức bên ngoài công ty' };
export const PAYEE_TYPE_SHORT: Record<PayeeType, string> = { employee: 'Nhân viên', external: 'Bên ngoài' };
export const BANKS = ['Vietcombank', 'VietinBank', 'BIDV', 'Agribank', 'Techcombank', 'MB Bank', 'ACB', 'VPBank', 'TPBank', 'Sacombank', 'HDBank', 'VIB', 'SHB', 'OCB'];
/** Nhân viên công ty (danh mục dùng chung — bản chính thức lấy từ hồ sơ nhân viên IMIS). */
export const EMPLOYEES = PROC_PEOPLE;
/** Tài khoản iMIS (UserName) giả lập nv1001… — import nhận nhân viên theo tài khoản (D-11). */
export const empUserOf = (name: string) => {
  const i = EMPLOYEES.indexOf(name.trim());
  return i < 0 ? '' : `nv${1001 + i}`;
};
export const empByUser = (user: string) => EMPLOYEES.find((n) => empUserOf(n) === user.trim().toLowerCase());
const norm = (v: string) => v.trim().replace(/\s+/g, ' ').toLowerCase();
/** Khớp họ tên (gộp khoảng trắng, không phân biệt hoa thường). */
export const empByName = (name: string) => EMPLOYEES.find((n) => norm(n) === norm(name));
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
export type ApRole = 'accountant' | 'cfo' | 'finance' | 'bod';
/** Nhóm Tài chính, BOD là vai trò cấp ở màn Phân quyền — không gắn tên người. */
export const AP_USERS: { name: string; role: ApRole }[] = [
  { name: 'Kế toán công nợ', role: 'accountant' },
  { name: 'CFO', role: 'cfo' },
  { name: 'Nhóm Tài chính', role: 'finance' },
  { name: 'BOD', role: 'bod' },
];
export const AP_ROLE_LABEL: Record<ApRole, string> = { accountant: 'Kế toán', cfo: 'CFO', finance: 'Nhóm Tài chính', bod: 'BOD' };
export const roleOf = (u: string): ApRole => AP_USERS.find((x) => x.name === u)?.role || 'bod';
/** Kế toán: nhập / sửa / xoá / import dòng công nợ (A–X). */
export const canEditLine = (u: string) => roleOf(u) === 'accountant';
/** Chi tiền (ghi đợt thanh toán Y–AB): Kế toán công nợ (theo kế hoạch CFO đã lập) và CFO. */
export const canPay = (u: string) => roleOf(u) === 'accountant' || roleOf(u) === 'cfo';
/** Lên kế hoạch chi: chỉ CFO. */
export const canPlan = (u: string) => roleOf(u) === 'cfo';
/** Chi tiền không theo kế hoạch: chỉ CFO (cho phần chưa lên kế hoạch). */
export const canPayFree = (u: string) => roleOf(u) === 'cfo';
/** Ghi chú (AC): nhóm Tài chính, Kế toán, CFO — BOD chỉ xem. */
export const canNote = (u: string) => roleOf(u) !== 'bod';
/** Sửa ngày / sửa / xoá đợt chi: người ghi đợt đó, hoặc CFO (mọi đợt). */
export const canEditPayment = (u: string, x: { by: string }) => canPayFree(u) || (canPay(u) && x.by === u);

export interface ApPayment {
  id: string;
  /** Ngày thanh toán thực tế (Y–AA). */
  date: string;
  /** Số tiền nguyên tệ của đợt (cùng loại tiền với dòng công nợ). */
  amountFx: number;
  /** Tỷ giá ngày chi do người chi nhập (VND = 1; thiếu ⇒ tỷ giá của khoản chi). Không tính chênh lệch tỷ giá. */
  rate?: number;
  /** Hình thức (AB). */
  method: string;
  note?: string;
  /** Chi theo lần kế hoạch nào (không có = CFO chi ngoài kế hoạch / số liệu import). */
  planId?: string;
  by: string;
  at: string;
}
/** Kế hoạch chi do CFO lập — 1 dòng công nợ có nhiều lần (chi toàn bộ hoặc 1 phần, lần 2, 3…). */
export interface ApPlan {
  id: string;
  /** Ngày dự kiến chi. */
  date: string;
  /** Số tiền kế hoạch (nguyên tệ). */
  amountFx: number;
  /** Hình thức dự kiến. */
  method: string;
  note?: string;
  by: string;
  at: string;
}
export interface ApLog {
  at: string;
  by: string;
  action: 'Tạo công nợ' | 'Import Excel' | 'Sửa thông tin' | 'Thanh toán' | 'Sửa đợt thanh toán' | 'Xoá đợt thanh toán' | 'Ghi chú' | 'Lập kế hoạch chi' | 'Sửa kế hoạch chi' | 'Xoá kế hoạch chi' | 'Chuyển sang dài hạn' | 'Chuyển về phải trả';
  detail: string;
  reason?: string;
}
export type ApSource = 'manual' | 'import' | 'seed';
export const SOURCE_LABEL: Record<ApSource, string> = { manual: 'Nhập tay', import: 'Import Excel', seed: 'Dữ liệu mẫu' };
export interface Payable {
  id: string;
  /** A — số đề nghị trên iMIS (VD DNTT-0012) để tra cứu. */
  reqCode: string;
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
  /** Công nợ phải trả dài hạn: nằm ở tab riêng, số liệu Dashboard và báo cáo vẫn tính chung. */
  longTerm?: boolean;
  payments: ApPayment[];
  /** Kế hoạch chi (CFO) — sắp theo ngày dự kiến: lần 1, 2, 3… */
  plans: ApPlan[];
  history: ApLog[];
}

// ---- Công thức (như file Excel) ----
const r2 = (x: number) => Math.round(x * 100) / 100;
/** U = S × T */
export const vndOf = (p: Payable) => Math.round(p.amountFx * p.rate);
/** V — số đã thanh toán (nguyên tệ) */
export const paidFxOf = (p: Payable) => r2(p.payments.reduce((s, x) => s + x.amountFx, 0));
/** Tỷ giá của 1 đợt chi (VND = 1; đợt cũ chưa có tỷ giá ⇒ tỷ giá khoản chi). */
export const payRateOf = (p: Payable, x: ApPayment) => (p.currency === 'VND' ? 1 : x.rate || p.rate);
/** Quy đổi VNĐ của 1 đợt = số tiền × tỷ giá đợt. */
export const payVndOf = (p: Payable, x: ApPayment) => Math.round(x.amountFx * payRateOf(p, x));
/** Đã thanh toán (VNĐ) = Σ quy đổi các đợt theo tỷ giá từng đợt. */
export const paidVndOf = (p: Payable) => p.payments.reduce((s, x) => s + payVndOf(p, x), 0);
/** Còn phải thanh toán theo nguyên tệ */
export const remFxOf = (p: Payable) => Math.max(0, r2(p.amountFx - paidFxOf(p)));
/** W = (S − V) × T */
export const remVndOf = (p: Payable) => Math.round(remFxOf(p) * p.rate);
export type ApState = 'Đã thanh toán đủ' | 'Thanh toán một phần' | 'Chưa thanh toán';
export const stateOf = (p: Payable): ApState => (remFxOf(p) <= 0 ? 'Đã thanh toán đủ' : p.payments.length ? 'Thanh toán một phần' : 'Chưa thanh toán');
export const lastPayDate = (p: Payable) => p.payments.map((x) => x.date).sort().pop() || '';

// ---- Kế hoạch chi ----
/** Đã chi theo 1 lần kế hoạch (nguyên tệ). */
export const planPaidOf = (p: Payable, planId: string) => r2(p.payments.filter((x) => x.planId === planId).reduce((s, x) => s + x.amountFx, 0));
/** Còn phải chi của 1 lần kế hoạch. */
export const planRemOf = (p: Payable, pl: ApPlan) => Math.max(0, r2(pl.amountFx - planPaidOf(p, pl.id)));
export type PlanState = 'Chờ chi' | 'Chi một phần' | 'Đã chi đủ';
export const planStateOf = (p: Payable, pl: ApPlan): PlanState => (planRemOf(p, pl) <= 0 ? 'Đã chi đủ' : planPaidOf(p, pl.id) > 0 ? 'Chi một phần' : 'Chờ chi');
/** Lần thứ mấy (theo ngày dự kiến). */
export const planNoOf = (p: Payable, planId?: string) => (planId ? p.plans.findIndex((x) => x.id === planId) + 1 : 0);
/** Tổng số tiền đã lên kế hoạch. */
export const plannedFxOf = (p: Payable) => r2(p.plans.reduce((s, x) => s + x.amountFx, 0));
/** Số đã chi ngoài kế hoạch (CFO tự chi / số liệu import). */
export const freePaidOf = (p: Payable) => r2(p.payments.filter((x) => !x.planId || !p.plans.some((pl) => pl.id === x.planId)).reduce((s, x) => s + x.amountFx, 0));
/** Phần chưa lên kế hoạch = Số tiền − Σ kế hoạch − Σ đã chi ngoài kế hoạch (CFO lập thêm được tối đa số này). */
export const unplannedOf = (p: Payable) => Math.max(0, r2(p.amountFx - plannedFxOf(p) - freePaidOf(p)));
/** Các lần kế hoạch còn chờ chi. */
export const openPlansOf = (p: Payable) => p.plans.filter((pl) => planRemOf(p, pl) > 0);
/** Nút Chi tiền: được bấm không, vì sao. */
export const payGate = (p: Payable, u: string): { ok: boolean; why: string } => {
  if (remFxOf(p) <= 0) return { ok: false, why: 'Đã trả đủ' };
  if (!canPay(u)) return { ok: false, why: 'Chỉ Kế toán công nợ hoặc CFO được chi tiền — chọn ở ô "Đang dùng với tư cách"' };
  if (!canPayFree(u) && !openPlansOf(p).length) return { ok: false, why: 'Chưa có kế hoạch chi — chờ CFO lên kế hoạch' };
  return { ok: true, why: '' };
};
const sortPlans = (xs: ApPlan[]) => [...xs].sort((a, b) => a.date.localeCompare(b.date) || a.at.localeCompare(b.at));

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
const payText = (p: Payable, x: ApPayment) => `${fx(x.amountFx)} ${p.currency}${p.currency !== 'VND' ? ` (= ${fmt(payVndOf(p, x))} VNĐ, tỷ giá ${fx(payRateOf(p, x))})` : ''} ngày ${dmy(x.date)} · ${x.method}${x.planId && planNoOf(p, x.planId) ? ` · theo kế hoạch lần ${planNoOf(p, x.planId)}` : ''}`;
const planText = (p: Payable, x: ApPlan) => `${fx(x.amountFx)} ${p.currency}${p.currency !== 'VND' ? ` (= ${fmt(x.amountFx * p.rate)} VNĐ)` : ''} dự kiến ${dmy(x.date)} · ${x.method}${x.note ? ` · ${x.note}` : ''}`;
type PlanInput = Omit<ApPlan, 'id' | 'by' | 'at'>;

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
          p.currency !== 'VND' && x.rate != null && payRateOf(p, old) !== x.rate && `tỷ giá ${fx(payRateOf(p, old))} → ${fx(x.rate)}`,
          old.method !== x.method && `hình thức ${old.method} → ${x.method}`,
          (old.note || '') !== (x.note || '') && `ghi chú "${old.note || ''}" → "${x.note || ''}"`,
          'planId' in x && (old.planId || '') !== (x.planId || '') && `theo kế hoạch ${old.planId ? `lần ${planNoOf(p, old.planId)}` : 'ngoài kế hoạch'} → ${x.planId ? `lần ${planNoOf(p, x.planId)}` : 'ngoài kế hoạch'}`,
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
  /** CFO lên kế hoạch chi 1 lần (chi toàn bộ phần còn lại hoặc 1 phần). */
  addPlan(by: string, id: string, x: PlanInput) {
    set((s) => ({
      ...s,
      items: s.items.map((p) => {
        if (p.id !== id) return p;
        const pl: ApPlan = { ...x, id: `KH-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`, by, at: nowIso() };
        const plans = sortPlans([...p.plans, pl]);
        const full = x.amountFx >= unplannedOf(p) - 0.005;
        return { ...p, plans, history: [...p.history, log(by, 'Lập kế hoạch chi', `Lần ${plans.indexOf(pl) + 1} (${full ? 'chi toàn bộ phần còn lại' : 'chi 1 phần'}): ${planText(p, pl)}`)] };
      }),
    }));
  },
  editPlan(by: string, id: string, planId: string, x: PlanInput, reason: string) {
    set((s) => ({
      ...s,
      items: s.items.map((p) => {
        if (p.id !== id) return p;
        const old = p.plans.find((z) => z.id === planId);
        if (!old) return p;
        const parts = [
          old.date !== x.date && `ngày dự kiến ${dmy(old.date)} → ${dmy(x.date)}`,
          old.amountFx !== x.amountFx && `số tiền ${fx(old.amountFx)} → ${fx(x.amountFx)} ${p.currency}`,
          old.method !== x.method && `hình thức ${old.method} → ${x.method}`,
          (old.note || '') !== (x.note || '') && `ghi chú "${old.note || ''}" → "${x.note || ''}"`,
        ].filter(Boolean);
        if (!parts.length) return p;
        const plans = sortPlans(p.plans.map((z) => (z.id === planId ? { ...z, ...x } : z)));
        return { ...p, plans, history: [...p.history, log(by, 'Sửa kế hoạch chi', `Lần ${planNoOf(p, planId)}: ${parts.join('; ')}`, reason || undefined)] };
      }),
    }));
  },
  /** Xoá 1 lần kế hoạch — chỉ khi chưa chi theo lần đó. */
  deletePlan(by: string, id: string, planId: string, reason: string) {
    set((s) => ({
      ...s,
      items: s.items.map((p) => {
        const pl = p.plans.find((z) => z.id === planId);
        if (p.id !== id || !pl || planPaidOf(p, planId) > 0) return p;
        return { ...p, plans: p.plans.filter((z) => z.id !== planId), history: [...p.history, log(by, 'Xoá kế hoạch chi', `Lần ${planNoOf(p, planId)}: ${planText(p, pl)}`, reason || undefined)] };
      }),
    }));
  },
  /** Chuyển khoản chi giữa tab Công nợ phải trả ⇄ Công nợ phải trả dài hạn (chỉ đổi chỗ, không đổi số liệu). */
  setLongTerm(by: string, id: string, long: boolean) {
    set((s) => ({
      ...s,
      items: s.items.map((p) =>
        p.id === id && !!p.longTerm !== long
          ? {
              ...p,
              longTerm: long || undefined,
              history: [...p.history, log(by, long ? 'Chuyển sang dài hạn' : 'Chuyển về phải trả', `${long ? 'Công nợ phải trả → Công nợ phải trả dài hạn' : 'Công nợ phải trả dài hạn → Công nợ phải trả'} · còn phải trả ${fmt(remVndOf(p))} VNĐ`)],
            }
          : p,
      ),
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
// Dữ liệu mẫu (giả lập) — gắn với dự án có trong Danh sách dự án
// ==========================================================================
const PAYEES = ['Công ty TNHH Phần mềm Mẫu A', 'Công ty CP Hạ tầng Số Mẫu B', 'Công ty TNHH Dịch vụ Đám mây Mẫu C', 'Đối tác tư vấn Mẫu D (Singapore)', 'Công ty TNHH Thiết bị Mẫu E', 'Văn phòng luật Mẫu F', 'Công ty CP Truyền thông Mẫu G'];
const PEOPLE = ['Trần Thị Bình', 'Lê Hoàng Cường', 'Phạm Thu Dung', 'Hoàng Minh Đức', 'Đặng Quốc Huy', 'Ngô Thị Lan'];
export const seedPayables = (projects: BizProject[], refRate: (c: string) => number) => {
  if (S.seeded) return;
  const ps = projects.filter((p) => p.masterCode).slice(0, 8);
  const today = todayIso();
  const items: Payable[] = [];
  /** pays: [ngày lệch so với hôm nay, số tiền, hình thức, lần kế hoạch (1, 2…; bỏ trống = ngoài kế hoạch), tỷ giá đợt (bỏ trống = tỷ giá khoản chi)] · plans: [ngày lệch, số tiền, ghi chú] */
  const mk = (k: number, x: Partial<Payable> & { pays?: [number, number, string, number?, number?][]; plan?: [number, number, string?][] }) => {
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
      plans: [],
      history: [{ at: `${req}T09:00:00.000Z`, by: 'Kế toán công nợ', action: 'Tạo công nợ', detail: 'Dữ liệu mẫu' }],
    };
    (x.plan || []).forEach(([dd, amt, note], j) => {
      const at = `${addDays(today, Math.min(dd, 0) - 3 + j)}T08:00:00.000Z`;
      const pl: ApPlan = { id: `KH-seed-${k}-${j}`, date: addDays(today, dd), amountFx: amt, method: 'Chuyển khoản', note, by: 'CFO', at };
      rec.plans.push(pl);
      rec.history.push({ at, by: 'CFO', action: 'Lập kế hoạch chi', detail: `Lần ${j + 1}: ${planText(rec, pl)}` });
    });
    (x.pays || []).forEach(([dd, amt, method, no, payRate], j) => {
      const pm: ApPayment = { id: `TT-seed-${k}-${j}`, date: addDays(today, dd), amountFx: amt, rate: payRate || rec.rate, method, planId: no ? rec.plans[no - 1]?.id : undefined, by: no ? 'Kế toán công nợ' : 'CFO', at: `${addDays(today, dd)}T10:00:00.000Z` };
      rec.payments.push(pm);
      rec.history.push({ at: pm.at, by: pm.by, action: 'Thanh toán', detail: `Đợt ${j + 1}: ${payText(rec, pm)}` });
    });
    items.push(rec);
  };
  mk(0, { content: 'Thuê máy chủ đám mây tháng 11', amountFx: 48_500_000, dueDate: addDays(today, -12), plan: [[-10, 48_500_000]], pays: [[-10, 48_500_000, 'Chuyển khoản', 1]] });
  mk(1, { content: 'Mua bản quyền phần mềm cơ sở dữ liệu', currency: 'USD', amountFx: 12_000, dueDate: addDays(today, -5), plan: [[-8, 5_000], [-2, 3_000], [6, 4_000, 'Sau nghiệm thu']], pays: [[-8, 5_000, 'Chuyển khoản', 1], [-2, 3_000, 'Chuyển khoản', 2, Math.round(refRate('USD') * 1.006)]], note: 'Đợt cuối chờ nghiệm thu' });
  mk(2, { content: 'Thuê chuyên gia tư vấn triển khai giai đoạn 2', currency: 'SGD', amountFx: 8_400, dueDate: addDays(today, 4), plan: [[-3, 4_200], [4, 4_200]], pays: [[-3, 4_200, 'Chuyển khoản', 1]] });
  mk(3, { content: 'Thiết bị mạng lắp đặt tại khách hàng', amountFx: 126_000_000, dueDate: addDays(today, -20), plan: [[1, 60_000_000, 'Ưu tiên chi trước'], [20, 66_000_000]], note: 'Chờ bố trí nguồn' });
  mk(4, { content: 'Chi phí thuê ngoài kiểm thử (outsource)', amountFx: 75_000_000, dueDate: addDays(today, 2), plan: [[2, 75_000_000]] });
  mk(5, { content: 'Phí tư vấn pháp lý hợp đồng', amountFx: 22_000_000, dueDate: today, invoiceNo: '' });
  mk(6, { content: 'In ấn, truyền thông hội thảo', amountFx: 15_400_000, dueDate: addDays(today, -1), pays: [[-1, 10_000_000, 'Chuyển khoản'], [0, 5_400_000, 'Tiền mặt']] });
  mk(7, { content: 'Gia hạn chứng thư số và tên miền', currency: 'USD', amountFx: 1_850, dueDate: addDays(today, 15) });
  mk(8, { content: 'Mua máy trạm cho đội dự án', amountFx: 96_000_000, dueDate: addDays(today, -35), plan: [[-30, 40_000_000], [0, 56_000_000, 'Nhà cung cấp đồng ý giãn']], pays: [[-30, 40_000_000, 'Chuyển khoản', 1], [-1, 20_000_000, 'Chuyển khoản', 2]], note: 'Nhà cung cấp đồng ý giãn đợt 2' });
  mk(9, { content: 'Hoàn ứng chi phí đi lại triển khai tại Đà Nẵng', payee: 'Đặng Quốc Huy', amountFx: 18_600_000, dueDate: addDays(today, 6), invoiceNo: '' });
  set((s) => ({ ...s, seeded: true, items: [...items, ...s.items] }));
};

// @an-giao-dien CHỈ-PROTOTYPE: sinh nhiều khoản chi để xem Dashboard / lưới khi dữ liệu lớn (nút ở tab Dashboard).
const TEST_PREFIX = 'AP-test-';
const TEST_CONTENT = ['Thuê máy chủ đám mây', 'Bản quyền phần mềm', 'Thuê ngoài phát triển', 'Thiết bị mạng', 'Chi phí kiểm thử', 'Tư vấn triển khai', 'Công tác phí', 'In ấn tài liệu', 'Đào tạo khách hàng', 'Thuê văn phòng dự án', 'Phí bảo trì hệ thống', 'Mua linh kiện'];
export const hasTestPayables = (items: Payable[]) => items.some((p) => p.id.startsWith(TEST_PREFIX));
export const removeTestPayables = () => set((s) => ({ ...s, items: s.items.filter((p) => !p.id.startsWith(TEST_PREFIX)) }));
export const addTestPayables = (projects: BizProject[], refRate: (c: string) => number, n = 150) => {
  if (hasTestPayables(S.items)) return;
  let seed = 20261221;
  const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0), seed / 2 ** 32);
  const pick = <T,>(a: T[]) => a[Math.floor(rnd() * a.length)];
  const between = (a: number, b: number) => a + Math.floor(rnd() * (b - a + 1));
  const ps = projects.filter((p) => p.masterCode);
  const today = todayIso();
  const items: Payable[] = [];
  for (let i = 0; i < n; i++) {
    const r = rnd();
    const p = r < 0.82 && ps.length ? pick(ps) : undefined;
    const division = p ? p.division : r < 0.9 ? pick(DIVISIONS) : ''; // ~10% chưa gán khối, ~8% không có mã dự án
    const usd = rnd() < 0.12;
    const amountFx = usd ? r2(between(2, 150) * 100) : Math.round((3e6 + rnd() ** 2.2 * 420e6) / 1e5) * 1e5;
    const rate = usd ? refRate('USD') || 25_400 : 1;
    const due = addDays(today, between(-45, 25));
    const req = addDays(due, -between(15, 45));
    const id = `${TEST_PREFIX}${i}`;
    const rec: Payable = {
      id,
      reqCode: `DNTT-T${String(i + 1).padStart(3, '0')}`,
      source: 'seed',
      requestDate: req,
      docDate: addDays(req, 3),
      dueDate: due,
      requester: pick(EMPLOYEES),
      payee: pick(PAYEES),
      payeeType: 'external',
      bankAccount: `8888${String(30_000_000 + i * 131).padStart(8, '0')}`,
      bankName: pick(BANKS),
      division,
      projectCode: p?.masterCode || '',
      projectName: p?.name || '',
      content: `${pick(TEST_CONTENT)} (dữ liệu test)`,
      invoiceNo: `T${10_000 + i}`,
      currency: usd ? 'USD' : 'VND',
      amountFx,
      rate,
      company: pick(COMPANIES),
      note: '',
      payments: [],
      plans: [],
      history: [{ at: `${req}T09:00:00.000Z`, by: 'Kế toán công nợ', action: 'Tạo công nợ', detail: 'Dữ liệu test (prototype)' }],
    };
    const fxRound = (v: number) => (usd ? r2(v) : Math.round(v / 1e5) * 1e5);
    const k = rnd();
    if (k < 0.1) rec.payments.push({ id: `${id}-pay`, date: addDays(today, -between(1, 20)), amountFx, method: 'Chuyển khoản', by: 'CFO', at: `${today}T10:00:00.000Z` }); // đã trả đủ
    else if (k < 0.35) rec.payments.push({ id: `${id}-pay`, date: addDays(today, -between(1, 20)), amountFx: fxRound(amountFx * (0.3 + rnd() * 0.4)), method: 'Chuyển khoản', by: 'CFO', at: `${today}T10:00:00.000Z` });
    const rest = r2(amountFx - rec.payments.reduce((a, x) => a + x.amountFx, 0));
    if (rest > 0 && rnd() < 0.5) {
      const parts = rnd() < 0.4 ? 2 : 1;
      const first = parts === 2 ? fxRound(rest / 2) : rest;
      [first, r2(rest - first)].slice(0, parts).forEach((amt, j) =>
        rec.plans.push({ id: `${id}-pl${j}`, date: addDays(today, between(0, 4) + j * between(3, 8) - (rnd() < 0.15 ? 2 : 0)), amountFx: amt, method: 'Chuyển khoản', by: 'CFO', at: `${today}T08:00:00.000Z` }),
      );
      rec.plans.sort((a, b) => a.date.localeCompare(b.date));
    }
    items.push(rec);
  }
  set((s) => ({ ...s, items: [...s.items, ...items] }));
};
