/**
 * Khế ước vay nợ (anh Nam chốt 15/12/2026) — module Quản trị dự án & Tài chính › Khế ước vay.
 * TÁCH HẲN khỏi Công nợ phải trả (vay ngân hàng có lãi; công nợ phải trả là mua hàng, không lãi).
 *
 *  - Danh mục: Ngân hàng; Đơn vị vay lấy từ danh mục Công ty của Finance, màn này không thêm / đổi tên (Q-1000). Quan hệ nhiều – nhiều: 1 ngân hàng cấp cho nhiều đơn vị, 1 đơn vị vay nhiều ngân hàng.
 *  - Hợp đồng hạn mức (Ngân hàng × Đơn vị, chu kỳ 12 tháng): L1 = Vay, BLTT, LC · L2 = Bảo lãnh khác (BLTU, BLDT, BLTHHĐ, BLBH).
 *    Tỷ lệ TSBĐ riêng cho từng loại: Vay, BLTT, LC và từng loại bảo lãnh khác.
 *  - Hạn mức: còn của nhóm = hạn mức của nhóm − đã dùng của CẢ 2 nhóm (chốt lại tối 25/12/2026, Q-120) — xem remainByLimit().
 *  - Khế ước nhận nợ (khoản vay): kỳ hạn tối đa 6 tháng, trả gốc nhiều lần, đến hạn phải trả hết 100%.
 *  - Bảo lãnh / LC (16/12/2026): Bảo lãnh dự thầu, hoàn tiền tạm ứng, thực hiện hợp đồng, bảo hành, thanh toán (BLTT), Phát hành LC, Bảo lãnh khác (nhập tên).
 *    Gắn mã dự án (hoặc không có mã — vd làm quân xanh). Tỷ lệ TSBĐ lấy từ hạn mức và CỐ ĐỊNH tại lúc phát hành.
 *    Chiếm hạn mức đến khi người dùng TẤT TOÁN (chọn từng bảo lãnh, như trả nợ); qua ngày hết hạn chưa tất toán ⇒ "Đến hạn – chờ tất toán".
 *  - Tài sản đảm bảo: Giá trị TSBĐ = Giá trị định giá × Tỷ lệ nhận thế chấp; 1 tài sản phân bổ cho nhiều đơn vị
 *    (theo % hoặc theo giá trị) tại 1 ngân hàng nhận thế chấp.
 *  - Được dùng khi tạo khoản vay / bảo lãnh = nhỏ hơn của (còn theo hạn mức, còn theo tài sản đảm bảo).
 *  - Lãi (16/12/2026): Dư nợ × lãi suất × số ngày ÷ 365, kỳ 25 → 25 (kỳ đầu từ ngày giải ngân, tất toán giữa kỳ chốt tại ngày tất toán),
 *    cắt đoạn khi trả gốc / đổi lãi suất, làm tròn đến đồng theo kỳ, trả lãi theo từng khế ước — xem interestSchedule().
 *  - Mặc định chỉ có Danh mục; dữ liệu mẫu giả lập theo file "THEO DÕI KHẾ ƯỚC VAY" chỉ nạp khi bấm nút. Lưu localStorage của trình duyệt; file đính kèm chỉ giữ trong phiên.
 */
import { useSyncExternalStore } from 'react';
import type { BizAttachment } from './BusinessProjectContext';
import { buildLoanCases, isCaseEntity } from './loanCases';

// ==========================================================================
// Kiểu dữ liệu
// ==========================================================================
export type GuaranteeKind = 'BLDT' | 'BLTU' | 'BLTHHD' | 'BLBH' | 'BLTT' | 'LC' | 'KHAC';
/** Nhóm hạn mức: 1 = Vay, BLTT, LC · 2 = Bảo lãnh khác. */
export type LimitGroup = 1 | 2;
export const GUARANTEE_KINDS: { code: GuaranteeKind; label: string; group: LimitGroup }[] = [
  { code: 'BLDT', label: 'Bảo lãnh dự thầu', group: 2 },
  { code: 'BLTU', label: 'Bảo lãnh hoàn tiền tạm ứng', group: 2 },
  { code: 'BLTHHD', label: 'Bảo lãnh thực hiện hợp đồng', group: 2 },
  { code: 'BLBH', label: 'Bảo lãnh bảo hành', group: 2 },
  { code: 'BLTT', label: 'Bảo lãnh thanh toán', group: 1 },
  { code: 'LC', label: 'Phát hành LC', group: 1 },
  { code: 'KHAC', label: 'Bảo lãnh khác', group: 2 },
];
export const kindInfo = (k: GuaranteeKind) => GUARANTEE_KINDS.find((x) => x.code === k) || GUARANTEE_KINDS[GUARANTEE_KINDS.length - 1];
export const KIND_SHORT: Record<GuaranteeKind, string> = { BLTT: 'BLTT', LC: 'LC', BLTU: 'BLTU', BLDT: 'BLDT', BLTHHD: 'BLTHHĐ', BLBH: 'BLBH', KHAC: 'BL khác' };
/** Tên loại hiển thị: Bảo lãnh khác ⇒ tên người dùng nhập. */
export const guaranteeName = (g: Pick<Guarantee, 'kind' | 'otherName'>) => (g.kind === 'KHAC' ? g.otherName || 'Bảo lãnh khác' : kindInfo(g.kind).label);

export interface LoanHistory {
  at: string;
  by: string;
  action: string;
  detail: string;
}
export interface Bank {
  id: string;
  code: string;
  name: string;
}
export interface Entity {
  id: string;
  code: string;
  name: string;
}
export interface CreditLine {
  id: string;
  bankId: string;
  entityId: string;
  branch: string;
  number: string;
  from: string;
  to: string;
  /** Hạn mức Vay, BLTT, LC (VNĐ). */
  limitLoan: number;
  /** Hạn mức bảo lãnh khác — dùng chung cho BLTU, BLDT, BLTHHĐ, BLBH. */
  limitBl: number;
  /** Tỷ lệ TSBĐ (%) — 0 = không yêu cầu tài sản đảm bảo. */
  ratioLoan: number;
  /** Tỷ lệ TSBĐ riêng của bảo lãnh thanh toán và LC (cùng nhóm hạn mức với Vay). */
  ratioBltt: number;
  ratioLc: number;
  ratioBltu: number;
  ratioBldt: number;
  ratioBlthhd: number;
  ratioBlbh: number;
  /** Tỷ lệ TSBĐ bảo lãnh khác (loại "Bảo lãnh khác" — nhập tên khi phát sinh). */
  ratioBlOther: number;
  note: string;
  files: BizAttachment[];
  history: LoanHistory[];
}
export interface Repayment {
  id: string;
  date: string;
  amount: number;
  note: string;
  by: string;
  at: string;
}
export interface Loan {
  id: string;
  bankId: string;
  entityId: string;
  purpose: string;
  amount: number;
  /** Lãi suất %/năm. */
  rate: number;
  disburseDate: string;
  dueDate: string;
  number: string;
  note: string;
  files: BizAttachment[];
  repayments: Repayment[];
  /** Đổi lãi suất giữa kỳ — áp dụng từ ngày hiệu lực. */
  rateChanges?: RateChange[];
  /** Các lần trả lãi (theo kỳ). */
  interestPays?: InterestPay[];
  history: LoanHistory[];
  deletedAt?: string;
  deleteReason?: string;
}
export interface RateChange {
  id: string;
  date: string;
  rate: number;
  note: string;
  by: string;
  at: string;
}
export interface InterestPay {
  id: string;
  /** Ngày cuối kỳ lãi được trả (khoá theo kỳ). */
  periodTo: string;
  date: string;
  amount: number;
  note: string;
  by: string;
  at: string;
  /** Lãi kỳ tính được lúc ghi trả — khác lãi kỳ đang tính ⇒ kỳ báo lệch (ASM-108). */
  calc?: number;
}
export interface Guarantee {
  id: string;
  bankId: string;
  entityId: string;
  kind: GuaranteeKind;
  /** Tên bảo lãnh khi chọn "Bảo lãnh khác". */
  otherName: string;
  /** Mã dự án (trống = không có mã dự án, vd làm quân xanh). */
  projectCode: string;
  projectName: string;
  /** Nội dung / ghi chú bảo lãnh. */
  purpose: string;
  number: string;
  /** Ngày phát hành. */
  from: string;
  /** Ngày hết hạn bảo lãnh. */
  to: string;
  amount: number;
  /** Tỷ lệ TSBĐ (%) lấy từ hạn mức lúc phát hành — cố định. */
  ratio: number;
  note: string;
  files: BizAttachment[];
  /** Tất toán (người dùng chọn khi đến hạn / ngân hàng trả thư). */
  settledAt?: string;
  settleNote?: string;
  history: LoanHistory[];
  deletedAt?: string;
  deleteReason?: string;
}
export type AssetType = 'Sổ tiết kiệm' | 'Bất động sản' | 'Phương tiện' | 'Khác';
export const ASSET_TYPES: AssetType[] = ['Sổ tiết kiệm', 'Bất động sản', 'Phương tiện', 'Khác'];
export type AssetStatus = 'Đang thế chấp' | 'Dự kiến' | 'Đã giải chấp';
export const ASSET_STATUSES: AssetStatus[] = ['Đang thế chấp', 'Dự kiến', 'Đã giải chấp'];
export interface Allocation {
  id: string;
  entityId: string;
  mode: 'pct' | 'value';
  pct: number;
  amount: number;
}
export interface Asset {
  id: string;
  name: string;
  owner: string;
  type: AssetType;
  valuationDate: string;
  receivedDate: string;
  /** Ngày đáo hạn (sổ tiết kiệm). */
  maturityDate: string;
  rate: number;
  purpose: string;
  files: BizAttachment[];
  value: number;
  /** Tỷ lệ nhận thế chấp (%). */
  ratio: number;
  bankId: string;
  /** Chi nhánh ngân hàng nhận thế chấp. */
  branch?: string;
  allocations: Allocation[];
  status: AssetStatus;
  history: LoanHistory[];
  deletedAt?: string;
}

export interface LoanState {
  banks: Bank[];
  entities: Entity[];
  lines: CreditLine[];
  loans: Loan[];
  guarantees: Guarantee[];
  assets: Asset[];
  /** Bộ trường hợp mẫu đã tự thêm 1 lần (người dùng xoá rồi thì không thêm lại). */
  casesAdded?: boolean;
  /** Phiên bản công thức đã lưu — khác RULE_VER thì chuyển dữ liệu cũ, xem upgrade(). */
  ver?: number;
}

// ==========================================================================
// Ngày, số
// ==========================================================================
const DAY = 86_400_000;
const toD = (iso: string) => new Date(`${iso.slice(0, 10)}T00:00:00`);
const isoOf = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
export const todayIso = () => isoOf(new Date());
export const daysBetween = (a: string, b: string) => Math.round((toD(b).getTime() - toD(a).getTime()) / DAY);
/** Cộng tháng: ngày 29–31 không có ở tháng đích ⇒ lấy ngày cuối tháng đích (Q-139) — 31/08/2026 + 6 = 28/02/2027. */
export const addMonths = (iso: string, n: number) => {
  const d = toD(iso);
  const last = new Date(d.getFullYear(), d.getMonth() + n + 1, 0);
  return isoOf(new Date(last.getFullYear(), last.getMonth(), Math.min(d.getDate(), last.getDate())));
};
export const dmy = (iso?: string) => (iso ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}` : '');
/** Độ dài tối đa ô chữ (Q-138): mã, số chứng từ / tên / ghi chú, mục đích, lý do. */
export const LEN = { code: 50, name: 200, text: 2000 };
/** Lãi suất giữ tối đa 4 chữ số thập phân (Q-964). */
export const r4 = (n: number) => Math.round((n || 0) * 10000) / 10000;
export const r2 = (n: number) => Math.round((n || 0) * 100) / 100;
/** Số tiền: giữ tối đa 2 chữ số thập phân (theo số liệu thực tế). */
export const money = (n: number) => (n || 0).toLocaleString('en-US', { maximumFractionDigits: 2 });
export const ty = (n: number) => `${((n || 0) / 1e9).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} tỷ`;
const nowIso = () => new Date().toISOString();

// ==========================================================================
// Tính toán
// ==========================================================================
/** Đã trả gốc / dư nợ tại 1 ngày (mặc định hôm nay): lần trả gốc ghi ngày tương lai chưa trừ (Q-956). */
export const principalPaid = (l: Loan, asOf = todayIso()) => r2(l.repayments.filter((p) => p.date <= asOf).reduce((s, p) => s + p.amount, 0));
export const outstanding = (l: Loan, asOf = todayIso()) => Math.max(0, r2(l.amount - principalPaid(l, asOf)));
/** Tính cả lần trả gốc ngày tương lai — chỉ dùng để kiểm số được trả thêm, kiểm sửa giá trị vay. */
const EVER = '9999-12-31';
export const principalPaidAll = (l: Loan) => principalPaid(l, EVER);
export const outstandingAll = (l: Loan) => outstanding(l, EVER);
// ==========================================================================
// Lãi vay (anh Nam chốt 16/12/2026 theo file "Bảng tính lãi mô phỏng")
//  - Lãi = Dư nợ × Lãi suất năm × Số ngày ÷ 365 (năm nhuận vẫn chia 365); tính ngày đầu, không tính ngày cuối.
//  - Kỳ lãi chốt ngày 25 → 25; kỳ đầu tính từ ngày giải ngân. Trả hết gốc giữa kỳ ⇒ kỳ cuối chốt tại ngày tất toán
//    (không cộng lãi tới ngày 25).
//  - Trong kỳ: mỗi lần trả gốc / đổi lãi suất cắt thành 1 đoạn; lãi kỳ = Σ lãi các đoạn, làm tròn đến đồng theo kỳ.
//  - Lãi suất đổi giữa kỳ: áp dụng từ ngày hiệu lực. Trả lãi theo từng khế ước.
// ==========================================================================
export const INTEREST_DAY = 25;
export const rateAt = (l: Loan, date: string) =>
  [...(l.rateChanges || [])].filter((c) => c.date <= date).sort((a, b) => a.date.localeCompare(b.date)).pop()?.rate ?? l.rate;
/** Ngày tất toán = ngày trả gốc làm dư nợ về 0 (chưa hết nợ ⇒ ''). */
export const settleDateOf = (l: Loan) => {
  let paid = 0;
  for (const p of [...l.repayments].sort((a, b) => a.date.localeCompare(b.date))) {
    paid = r2(paid + p.amount);
    if (paid >= l.amount - 0.001) return p.date;
  }
  return '';
};
const next25 = (d: string) => {
  const [y, m, dd] = d.split('-').map(Number);
  const t = dd < INTEREST_DAY ? new Date(y, m - 1, INTEREST_DAY) : new Date(y, m, INTEREST_DAY);
  return isoOf(t);
};
export interface InterestSegment {
  from: string;
  to: string;
  days: number;
  balance: number;
  rate: number;
  interest: number;
  /** Lý do mở đoạn: Giải ngân / Đầu kỳ / Trả gốc / Đổi lãi suất. */
  reason: string;
}
export type InterestState = 'Đã trả' | 'Đến hạn trả' | 'Kỳ hiện tại' | 'Dự kiến';
export interface InterestPeriod {
  no: number;
  from: string;
  /** Ngày trả lãi của kỳ (ngày 25, hoặc ngày tất toán / ngày đến hạn). */
  to: string;
  days: number;
  segments: InterestSegment[];
  /** Lãi kỳ đã làm tròn đến đồng. */
  interest: number;
  /** Lãi tạm tính đến hôm nay (kỳ hiện tại). */
  accrued: number;
  final: boolean;
  /** Kỳ chưa tới: tính theo dư nợ hiện tại, giả định không trả thêm gốc. */
  projected: boolean;
  /** Các lần trả lãi của kỳ (kể cả lần chuyển sang khi ngày cuối kỳ đổi), xếp theo ngày trả. */
  pays: InterestPay[];
  /** Tổng đã trả của kỳ. */
  paidTotal: number;
  /** Kỳ Đã trả còn thiếu lãi = lãi kỳ − tổng đã trả (chỉ khi > 0 và kỳ đã bắt đầu) ⇒ cho ghi trả bổ sung (ASM-123). */
  missing: number;
  /** Có lần trả lãi ghi cho kỳ có ngày cuối khác, được chuyển sang kỳ này (Q-124, Q-150). */
  shifted: boolean;
  /** Kỳ báo lệch: có lần trả chuyển sang, hoặc lãi kỳ đã đổi sau khi ghi trả (ASM-108). */
  off: boolean;
  state: InterestState;
}
/** Kỳ nhận 1 lần trả lãi: kỳ chứa ngày cuối kỳ đã ghi; nằm ngoài lịch ⇒ kỳ đầu / kỳ cuối gần nhất. */
const periodIndexOf = (ps: { from: string; to: string }[], periodTo: string) => {
  if (!ps.length) return -1;
  if (periodTo <= ps[0].from) return 0;
  const i = ps.findIndex((p) => p.from < periodTo && periodTo <= p.to);
  return i >= 0 ? i : ps.length - 1;
};
/** Lịch tính lãi theo kỳ của 1 khế ước. */
export const interestSchedule = (l: Loan, today = todayIso()): InterestPeriod[] => {
  const settle = settleDateOf(l);
  const end = settle || (l.dueDate >= today ? l.dueDate : next25(today));
  if (!l.disburseDate || !end || end <= l.disburseDate) return [];
  const reps = [...l.repayments].sort((a, b) => a.date.localeCompare(b.date));
  const balAt = (d: string) => Math.max(0, r2(l.amount - reps.filter((p) => p.date <= d).reduce((s, p) => s + p.amount, 0)));
  const cuts = new Map<string, string>();
  reps.forEach((p) => cuts.set(p.date, 'Trả gốc'));
  (l.rateChanges || []).forEach((c) => cuts.set(c.date, cuts.has(c.date) ? `${cuts.get(c.date)}, đổi lãi suất` : 'Đổi lãi suất'));
  type Raw = Omit<InterestPeriod, 'pays' | 'paidTotal' | 'missing' | 'shifted' | 'off' | 'state'>;
  const out: Raw[] = [];
  let from = l.disburseDate;
  let no = 0;
  while (from < end) {
    no += 1;
    const to = next25(from) < end ? next25(from) : end;
    const marks = [from, ...[...cuts.keys()].filter((d) => d > from && d < to).sort(), to];
    const segments: InterestSegment[] = [];
    for (let i = 0; i < marks.length - 1; i++) {
      const a = marks[i];
      const b = marks[i + 1];
      const balance = balAt(a);
      const rate = rateAt(l, a);
      const days = daysBetween(a, b);
      segments.push({ from: a, to: b, days, balance, rate, interest: (balance * rate * days) / 100 / 365, reason: i === 0 ? (no === 1 ? 'Giải ngân' : cuts.get(a) || 'Đầu kỳ') : cuts.get(a) || '' });
    }
    const interest = Math.round(segments.reduce((s, x) => s + x.interest, 0));
    const accrued = Math.round(
      segments.reduce((s, x) => {
        if (x.from >= today) return s;
        const d = Math.min(x.days, daysBetween(x.from, today));
        return s + (x.balance * x.rate * d) / 100 / 365;
      }, 0),
    );
    const projected = !settle && to > today;
    out.push({ no, from, to, days: daysBetween(from, to), segments, interest, accrued, final: to === end, projected });
    from = to;
  }
  const byPeriod = out.map((): InterestPay[] => []);
  (l.interestPays || []).forEach((p) => byPeriod[periodIndexOf(out, p.periodTo)]?.push(p));
  return out.map((p, i) => {
    const pays = byPeriod[i].sort((a, b) => a.date.localeCompare(b.date) || a.at.localeCompare(b.at));
    const paidTotal = pays.reduce((s, x) => s + x.amount, 0);
    const shifted = pays.some((x) => x.periodTo !== p.to);
    // Lần ghi gần nhất có lưu lãi kỳ lúc ghi ⇒ so với lãi kỳ đang tính
    const calc = [...pays].sort((a, b) => a.at.localeCompare(b.at)).pop()?.calc;
    const state: InterestState = pays.length ? 'Đã trả' : p.to <= today ? 'Đến hạn trả' : p.from <= today ? 'Kỳ hiện tại' : 'Dự kiến';
    return {
      ...p,
      pays,
      paidTotal,
      missing: pays.length && p.from <= today ? Math.max(0, p.interest - paidTotal) : 0,
      shifted,
      off: shifted || (calc !== undefined && calc !== p.interest),
      state,
    };
  });
};
/** Tổng hợp lãi của 1 khế ước: kỳ đang chạy / kỳ trả tới, lãi đến hạn chưa trả, đã trả. */
export const interestSummary = (l: Loan, today = todayIso()) => {
  const ps = interestSchedule(l, today);
  const due = ps.filter((p) => p.state === 'Đến hạn trả');
  const next = ps.find((p) => p.state === 'Kỳ hiện tại' || p.state === 'Dự kiến');
  return {
    periods: ps,
    next,
    dueUnpaid: due.reduce((s, p) => s + p.interest, 0),
    dueCount: due.length,
    paid: ps.reduce((s, p) => s + p.paidTotal, 0),
    total: ps.reduce((s, p) => s + p.interest, 0),
  };
};
export type LoanState2 = 'Đang vay' | 'Sắp đến hạn' | 'Quá hạn' | 'Đã tất toán';
export const LOAN_SOON_DAYS = 7;
export const loanStateOf = (l: Loan, today = todayIso()): LoanState2 => {
  if (outstanding(l, today) <= 0) return 'Đã tất toán';
  if (l.dueDate < today) return 'Quá hạn';
  if (daysBetween(today, l.dueDate) <= LOAN_SOON_DAYS) return 'Sắp đến hạn';
  return 'Đang vay';
};
export type GuaranteeState = 'Chưa hiệu lực' | 'Hiệu lực' | 'Sắp hết hạn' | 'Đến hạn – chờ tất toán' | 'Đã tất toán';
export const BL_SOON_DAYS = 30;
export const guaranteeStateOf = (g: Guarantee, today = todayIso()): GuaranteeState => {
  if (g.settledAt && g.settledAt <= today) return 'Đã tất toán';
  if (g.to < today) return 'Đến hạn – chờ tất toán';
  if (g.from > today) return 'Chưa hiệu lực';
  if (daysBetween(today, g.to) <= BL_SOON_DAYS) return 'Sắp hết hạn';
  return 'Hiệu lực';
};
/** Bảo lãnh đang chiếm hạn mức: chưa tất toán (kể cả đã qua ngày hết hạn mà chưa tất toán). */
export const guaranteeActive = (g: Guarantee, today = todayIso()) => !(g.settledAt && g.settledAt <= today);

export type LineState = 'Còn hiệu lực' | 'Sắp hết hạn' | 'Đã hết hạn' | 'Chưa hiệu lực' | 'Thiếu ngày hiệu lực';
export const LINE_SOON_DAYS = 30;
export const lineStateOf = (c: CreditLine, today = todayIso()): LineState => {
  if (!c.from || !c.to) return 'Thiếu ngày hiệu lực';
  if (c.to < today) return 'Đã hết hạn';
  if (c.from > today) return 'Chưa hiệu lực';
  if (daysBetween(today, c.to) <= LINE_SOON_DAYS) return 'Sắp hết hạn';
  return 'Còn hiệu lực';
};
/** Tỷ lệ TSBĐ (%) của 1 loại trên hợp đồng hạn mức. */
export const ratioOf = (c: CreditLine | undefined, kind: GuaranteeKind | 'V'): number => {
  if (!c) return 0;
  if (kind === 'V') return c.ratioLoan || 0;
  return { BLTT: c.ratioBltt, LC: c.ratioLc, BLTU: c.ratioBltu, BLDT: c.ratioBldt, BLTHHD: c.ratioBlthhd, BLBH: c.ratioBlbh, KHAC: c.ratioBlOther }[kind] || 0;
};
const pairLines = (lines: CreditLine[], bankId: string, entityId: string) => lines.filter((c) => c.bankId === bankId && c.entityId === entityId);
/**
 * Hợp đồng hạn mức đang áp dụng của cặp Ngân hàng × Đơn vị tại 1 ngày (Q-115, Q-129): đủ 2 ngày và Hiệu lực từ ≤ ngày ≤ Hiệu lực đến;
 * nhiều hợp đồng ⇒ Hiệu lực từ muộn nhất. Không có ⇒ undefined, hạn mức = 0 (không lấy hợp đồng khác thay).
 */
export const lineFor = (lines: CreditLine[], bankId: string, entityId: string, date = todayIso()): CreditLine | undefined =>
  pairLines(lines, bankId, entityId)
    .filter((c) => c.from && c.to && c.from <= date && date <= c.to)
    .sort((a, b) => b.from.localeCompare(a.from) || b.to.localeCompare(a.to))[0];
/** Hợp đồng hết hạn gần nhất trước ngày xét (Hiệu lực đến muộn nhất). */
export const lastExpiredLine = (lines: CreditLine[], bankId: string, entityId: string, date = todayIso()): CreditLine | undefined =>
  pairLines(lines, bankId, entityId)
    .filter((c) => c.from && c.to && c.to < date)
    .sort((a, b) => b.to.localeCompare(a.to) || b.from.localeCompare(a.from))[0];
/** Hợp đồng lấy tỷ lệ TSBĐ của khế ước: đang áp dụng, không có thì hợp đồng hết hạn gần nhất (Q-973); chưa từng có ⇒ tỷ lệ 0 (Q-959). */
export const ratioLineFor = (lines: CreditLine[], bankId: string, entityId: string, date = todayIso()) =>
  lineFor(lines, bankId, entityId, date) || lastExpiredLine(lines, bankId, entityId, date);
/**
 * Dòng mang số của cặp trên bảng hạn mức: hợp đồng đang áp dụng; không có ⇒ hợp đồng hết hạn gần nhất;
 * chưa từng có ⇒ hợp đồng chưa hiệu lực / thiếu ngày có Hiệu lực từ sớm nhất (không có Hiệu lực từ xếp sau, rồi Hiệu lực đến muộn nhất) — ASM-119.
 */
export const carrierLine = (lines: CreditLine[], bankId: string, entityId: string, today = todayIso()): CreditLine | undefined =>
  ratioLineFor(lines, bankId, entityId, today) ||
  pairLines(lines, bankId, entityId).sort((a, b) => (a.from || '9999').localeCompare(b.from || '9999') || (b.to || '').localeCompare(a.to || ''))[0];
/** Hợp đồng hạn mức này có phải hợp đồng đang áp dụng hôm nay của cặp không. */
export const isCurrentLine = (lines: CreditLine[], c: CreditLine) => lineFor(lines, c.bankId, c.entityId)?.id === c.id;
/** "HĐ cũ — đã cấp lại": đủ ngày, đã bắt đầu hiệu lực, cặp đang có hợp đồng khác áp dụng (không gắn cho hợp đồng chưa hiệu lực / thiếu ngày). */
export const isReplacedLine = (lines: CreditLine[], c: CreditLine, today = todayIso()) => {
  const cur = lineFor(lines, c.bankId, c.entityId, today);
  return !!cur && cur.id !== c.id && !!c.from && !!c.to && c.from <= today;
};

export interface Usage {
  /** Đã dùng nhóm 1 = dư nợ vay + bảo lãnh thanh toán (BLTT), LC chưa tất toán. */
  u1: number;
  u2: number;
  /** Giá trị TSBĐ cần có = Σ dư nợ × tỷ lệ TSBĐ từng loại. */
  required: number;
  /** Giá trị TSBĐ được phân bổ cho đơn vị tại ngân hàng (tài sản Đang thế chấp). */
  pledged: number;
  /** Giá trị TSBĐ của tài sản Dự kiến phân bổ cho đơn vị — cộng vào "còn được vay theo TSBĐ" của cả 2 nhóm (anh Nam chốt 28/12/2026); không tính khi báo thiếu tài sản. */
  planned: number;
}
/** Số đã dùng, TSBĐ của cặp tại 1 ngày (mặc định hôm nay; giải ngân / phát hành thì truyền ngày giao dịch — Q-127). */
export const usageOf = (st: LoanState, bankId: string, entityId: string, opts: { exceptLoan?: string; exceptGuarantee?: string } = {}, today = todayIso()): Usage => {
  const c = ratioLineFor(st.lines, bankId, entityId, today);
  let u1 = 0;
  let u2 = 0;
  let required = 0;
  st.loans
    .filter((l) => !l.deletedAt && l.bankId === bankId && l.entityId === entityId && l.id !== opts.exceptLoan)
    .forEach((l) => {
      const o = outstanding(l, today);
      u1 += o;
      required += (o * ratioOf(c, 'V')) / 100;
    });
  st.guarantees
    .filter((g) => !g.deletedAt && g.bankId === bankId && g.entityId === entityId && g.id !== opts.exceptGuarantee && guaranteeActive(g, today))
    .forEach((g) => {
      if (kindInfo(g.kind).group === 1) u1 += g.amount;
      else u2 += g.amount;
      // Tỷ lệ TSBĐ cố định tại lúc phát hành
      required += (g.amount * (g.ratio ?? ratioOf(c, g.kind))) / 100;
    });
  const allocOf = (status: AssetStatus) =>
    st.assets
      .filter((a) => !a.deletedAt && a.status === status && a.bankId === bankId)
      .reduce((s, a) => s + a.allocations.filter((x) => x.entityId === entityId).reduce((t, x) => t + allocAmount(a, x), 0), 0);
  return { u1: r2(u1), u2: r2(u2), required: r2(required), pledged: r2(allocOf('Đang thế chấp')), planned: r2(allocOf('Dự kiến')) };
};

/**
 * Còn được dùng theo hạn mức (Q-120, chốt lại tối 25/12/2026, áp dụng mọi ngân hàng — đúng bảng tính Kế toán "To Nam. KUV.xlsx"):
 *   còn của nhóm = hạn mức của nhóm − đã dùng của CẢ 2 NHÓM (âm ⇒ 0).
 *   Vd 40 / 60, đã dùng 5 / 11 ⇒ Vay, BLTT, LC còn 24 · BL khác còn 44.
 */
export const remainByLimit = (c: CreditLine | undefined, u: Pick<Usage, 'u1' | 'u2'>) =>
  c ? { r1: Math.max(0, r2(c.limitLoan - u.u1 - u.u2)), r2: Math.max(0, r2(c.limitBl - u.u1 - u.u2)) } : { r1: 0, r2: 0 };
/**
 * Mức vượt hạn mức của cặp (Q-120): đã dùng nhóm 1 > hạn mức 1, hoặc nhóm 2 > hạn mức 2, hoặc tổng > hạn mức lớn hơn.
 * Nhóm còn 0 chỉ vì nhóm kia đã dùng thì KHÔNG phải vượt. Không có hợp đồng đang áp dụng ⇒ hạn mức 0.
 */
export const overOf = (c: CreditLine | undefined, u: Pick<Usage, 'u1' | 'u2'>) => {
  const l1 = c?.limitLoan || 0;
  const l2 = c?.limitBl || 0;
  return Math.max(0, r2(Math.max(u.u1 - l1, u.u2 - l2, u.u1 + u.u2 - Math.max(l1, l2))));
};
/** Số thiếu tài sản đảm bảo: chỉ tính tài sản Đang thế chấp. */
export const shortOf = (u: Pick<Usage, 'required' | 'pledged'>) => Math.max(0, r2(u.required - u.pledged));
/** Còn được dùng theo tài sản đảm bảo cho 1 loại: (TSBĐ đã phân bổ − TSBĐ cần có) ÷ tỷ lệ. Tỷ lệ 0 ⇒ không giới hạn (null). */
export const remainByCollateral = (c: CreditLine | undefined, u: Usage, kind: GuaranteeKind | 'V', fixedRatio?: number): number | null => {
  // Sửa bảo lãnh giữ tỷ lệ đã cố định ⇒ chia tỷ lệ của chính bảo lãnh đó (Q-967)
  const ratio = fixedRatio ?? ratioOf(c, kind);
  if (!ratio) return null;
  // Mọi loại (Vay, BLTT, LC, BL khác) đều tính tài sản Đang thế chấp + Dự kiến (anh Nam chốt 28/12/2026)
  return Math.max(0, r2(((u.pledged + u.planned - u.required) * 100) / ratio));
};
/** Tỷ lệ TSBĐ đại diện của nhóm bảo lãnh khác (cao nhất ⇒ số còn được dùng thận trọng nhất). */
export const blGroupRatio = (c: CreditLine | undefined) => (c ? Math.max(c.ratioBltu || 0, c.ratioBldt || 0, c.ratioBlthhd || 0, c.ratioBlbh || 0, c.ratioBlOther || 0) : 0);
export const remainByCollateralBl = (c: CreditLine | undefined, u: Usage): number | null => {
  const ratio = blGroupRatio(c);
  if (!ratio) return null;
  return Math.max(0, r2(((u.pledged + u.planned - u.required) * 100) / ratio));
};
/** Được dùng tối đa của 1 khoản tại ngày giao dịch = nhỏ hơn của (còn theo hạn mức của nhóm, còn theo TSBĐ của loại). */
export const allowedFor = (
  st: LoanState,
  bankId: string,
  entityId: string,
  kind: GuaranteeKind | 'V',
  opts: { exceptLoan?: string; exceptGuarantee?: string; date?: string; ratio?: number } = {},
) => {
  const date = opts.date || todayIso();
  const c = lineFor(st.lines, bankId, entityId, date);
  const u = usageOf(st, bankId, entityId, opts, date);
  const lim = remainByLimit(c, u);
  const byLimit = kind === 'V' || kindInfo(kind as GuaranteeKind).group === 1 ? lim.r1 : lim.r2;
  const byColl = remainByCollateral(c, u, kind, opts.ratio);
  return { line: c, usage: u, byLimit, byColl, allowed: byColl === null ? byLimit : Math.min(byLimit, byColl) };
};
/** Giá trị TSBĐ của tài sản = định giá × tỷ lệ nhận thế chấp. */
export const assetCredit = (a: Pick<Asset, 'value' | 'ratio'>) => r2(((a.value || 0) * (a.ratio || 0)) / 100);
export const allocAmount = (a: Pick<Asset, 'value' | 'ratio'>, x: Allocation) => (x.mode === 'pct' ? r2((assetCredit(a) * (x.pct || 0)) / 100) : r2(x.amount || 0));
export const allocPct = (a: Pick<Asset, 'value' | 'ratio'>, x: Allocation) => {
  const cr = assetCredit(a);
  return x.mode === 'pct' ? r2(x.pct || 0) : cr ? r2(((x.amount || 0) / cr) * 100) : 0;
};

// ==========================================================================
// Dữ liệu mẫu
// ==========================================================================
const SYS = 'Hệ thống (dữ liệu mẫu)';
const h0 = (action: string, detail: string, at = '2026-12-01T09:00:00.000Z'): LoanHistory => ({ at, by: SYS, action, detail });
const BANKS: Bank[] = [
  { id: 'b-vcb', code: 'VCB', name: 'Vietcombank' },
  { id: 'b-vtb', code: 'VTB', name: 'VietinBank' },
  { id: 'b-mb', code: 'MB', name: 'MB Bank' },
  { id: 'b-msb', code: 'MSB', name: 'MSB' },
  { id: 'b-bidv', code: 'BIDV', name: 'BIDV' },
];
/** Đơn vị vay = công ty trong danh mục Công ty của Finance (Q-1000). Prototype giả lập danh mục đó bằng danh sách cố định này. */
const ENTITIES: Entity[] = [
  { id: 'e-aqt', code: 'AQT', name: 'Công ty CP Aequitas' },
  { id: 'e-snd', code: 'SND', name: 'Công ty Synodus' },
];
const line = (id: string, bankId: string, entityId: string, number: string, from: string, to: string, limitLoan: number, limitBl: number, ratio: number, note = '', branch = ''): CreditLine => ({
  id,
  bankId,
  entityId,
  branch,
  number,
  from,
  to,
  limitLoan,
  limitBl,
  ratioLoan: ratio,
  ratioBltt: ratio,
  ratioLc: ratio,
  ratioBltu: ratio,
  ratioBldt: ratio,
  ratioBlthhd: ratio,
  ratioBlbh: ratio,
  ratioBlOther: ratio,
  note,
  files: [],
  history: [h0('Thêm hạn mức', `Vay/BLTT/LC ${ty(limitLoan)} · BL khác ${ty(limitBl)}`)],
});
const LINES: CreditLine[] = [
  line('cl-vcb-aqt-25', 'b-vcb', 'e-aqt', '45/2025/CTD/15575244', '2025-11-03', '2026-11-02', 80e9, 80e9, 45, 'Hợp đồng hạn mức cũ — đã cấp lại bằng HĐ 46/2026', 'CN Thành Công'),
  line('cl-vcb-aqt-26', 'b-vcb', 'e-aqt', '46/2026/CTD/15575244', '2026-11-03', '2027-11-03', 100e9, 100e9, 45, '', 'CN Thành Công'),
  line('cl-vcb-snd', 'b-vcb', 'e-snd', '', '2025-10-10', '2026-10-10', 20e9, 20e9, 70, 'Hết hạn, chưa cấp lại', 'CN Ba Đình'),
  line('cl-mb-aqt', 'b-mb', 'e-aqt', '', '', '2027-02-12', 40e9, 60e9, 0, 'Hiệu lực kể từ ngày ký (chưa nhập ngày)', 'CN Hoàng Quốc Việt'),
  line('cl-msb-aqt', 'b-msb', 'e-aqt', '', '', '', 3e9, 10e9, 0, '', 'CN Hà Nội'),
  line('cl-vtb-aqt', 'b-vtb', 'e-aqt', '', '', '', 16e9, 20e9, 0),
  // Mẫu hạn mức Vay, BLTT, LC (60 tỷ) cao hơn BL khác (50 tỷ)
  line('cl-bidv-aqt', 'b-bidv', 'e-aqt', '128/2026/HĐTD-BIDV', '2026-05-15', '2027-05-14', 60e9, 50e9, 0, 'Mẫu: hạn mức Vay, BLTT, LC cao hơn BL khác', 'CN Hà Thành'),
];
let seq = 0;
const loan = (bankId: string, entityId: string, rate: number, disb: string, due: string, amount: number, pays: [string, number][] = [], number = ''): Loan => {
  seq += 1;
  return {
    id: `ln-${seq}`,
    bankId,
    entityId,
    purpose: 'Giải ngân thanh toán',
    amount,
    rate,
    disburseDate: disb,
    dueDate: due,
    number,
    note: '',
    files: [],
    repayments: pays.map(([date, amt], i) => ({ id: `ln-${seq}-p${i + 1}`, date, amount: amt, note: '', by: SYS, at: `${date}T09:00:00.000Z` })),
    history: [h0('Thêm khế ước', `Giải ngân ${money(amount)} VNĐ`, `${disb}T09:00:00.000Z`)],
  };
};
const LOANS: Loan[] = [
  // VCB × AQT (TSBĐ 45%)
  loan('b-vcb', 'e-aqt', 6.8, '2026-06-10', '2026-12-07', 1_850_000_000, [['2026-09-30', 600_000_000], ['2026-12-07', 1_250_000_000]], ''),
  loan('b-vcb', 'e-aqt', 6.8, '2026-07-15', '2027-01-11', 2_400_000_000.5, [['2026-10-30', 900_000_000]]),
  loan('b-vcb', 'e-aqt', 6.8, '2026-08-20', '2027-02-16', 3_150_000_000),
  loan('b-vcb', 'e-aqt', 7.1, '2026-09-25', '2027-03-24', 2_200_000_000),
  loan('b-vcb', 'e-aqt', 8.3, '2026-11-25', '2027-05-24', 1_600_000_000),
  loan('b-vcb', 'e-aqt', 8.3, '2026-12-04', '2027-05-31', 950_000_000),
  loan('b-vcb', 'e-aqt', 8.3, '2026-12-11', '2027-06-07', 1_180_000_000),
  // VCB × SND (TSBĐ 70%, hạn mức đã hết hạn — khoản cũ vẫn trả tiếp)
  loan('b-vcb', 'e-snd', 6.9, '2026-06-24', '2026-12-21', 1_520_000_000, [['2026-10-15', 500_000_000]]),
  loan('b-vcb', 'e-snd', 7.1, '2026-09-08', '2027-03-08', 1_300_000_000),
  // MB × AQT (tín chấp)
  loan('b-mb', 'e-aqt', 8.71, '2026-07-10', '2027-01-08', 4_800_000_000, [['2026-11-20', 1_000_000_000]], 'LD2619100001'),
  loan('b-mb', 'e-aqt', 8.8, '2026-08-05', '2027-02-05', 5_250_000_000, [], 'LD2621700002'),
  loan('b-mb', 'e-aqt', 9.0, '2026-09-18', '2027-03-18', 4_100_000_000, [], 'LD2626100003'),
  loan('b-mb', 'e-aqt', 9.04, '2026-10-22', '2027-04-22', 3_650_000_000, [], 'LD2629500004'),
  loan('b-mb', 'e-aqt', 8.71, '2026-11-25', '2027-05-25', 2_800_000_000, [], 'LD2632900005'),
  loan('b-mb', 'e-aqt', 8.71, '2026-12-09', '2027-06-09', 3_000_000_000, [], 'LD2634300006'),
  // MSB × AQT
  loan('b-msb', 'e-aqt', 10.2, '2026-10-01', '2027-03-31', 845_682_441.25),
  // BIDV × AQT (tín chấp) — mẫu hạn mức Vay 50 tỷ > BL khác 20 tỷ
  { ...loan('b-bidv', 'e-aqt', 7.6, '2026-07-20', '2027-01-20', 12_000_000_000, [['2026-10-20', 2_000_000_000]], 'BIDV-KU-2607-01'), id: 'ln-bidv-1' },
  { ...loan('b-bidv', 'e-aqt', 7.9, '2026-09-10', '2027-03-10', 9_500_000_000, [], 'BIDV-KU-2609-02'), id: 'ln-bidv-2' },
  { ...loan('b-bidv', 'e-aqt', 8.2, '2026-11-05', '2027-05-05', 8_500_000_000, [], 'BIDV-KU-2611-03'), id: 'ln-bidv-3' },
  // Đã tất toán
  loan('b-vtb', 'e-aqt', 6.3, '2025-07-25', '2026-01-26', 2_100_000_000, [['2025-10-24', 700_000_000], ['2026-01-26', 1_400_000_000]]),
  loan('b-vtb', 'e-snd', 6.6, '2025-08-05', '2026-02-02', 1_250_000_000, [['2026-02-02', 1_250_000_000]]),
  loan('b-mb', 'e-aqt', 6.26, '2025-07-16', '2026-01-16', 3_300_000_000, [['2026-01-16', 3_300_000_000]], 'LD2519700007'),
  loan('b-vcb', 'e-aqt', 5.5, '2025-12-02', '2026-05-29', 2_750_000_000, [['2026-03-30', 1_000_000_000], ['2026-05-29', 1_750_000_000]]),
];
// Mô phỏng đúng 2 sheet trong file "Bảng tính lãi mô phỏng gửi Nam" để đối chiếu số lãi.
const SIM_LOANS: Loan[] = [
  {
    ...loan('b-vcb', 'e-aqt', 15, '2026-06-25', '2026-12-22', 1_000_000_000, [['2026-07-06', 200_000_000], ['2026-07-13', 300_000_000], ['2026-07-17', 500_000_000]], 'MP-01'),
    id: 'ln-sim-1',
    purpose: 'Mô phỏng file tính lãi — TH tất toán hết trong 1 kỳ',
    note: 'Lãi kỳ 25/06–17/07 = 7,643,836 (file: 7,643,835.62 — chưa làm tròn)',
  },
  {
    ...loan('b-vcb', 'e-aqt', 9, '2026-06-25', '2026-12-22', 5_000_000_000, [['2026-07-06', 200_000_000], ['2026-07-13', 300_000_000], ['2026-07-17', 500_000_000], ['2026-08-15', 1_000_000_000], ['2026-09-13', 500_000_000], ['2026-09-20', 2_500_000_000]], 'MP-02'),
    id: 'ln-sim-2',
    purpose: 'Mô phỏng file tính lãi — TH vay nhiều kỳ',
    note: 'Lãi đúng: 34,175,342 · 28,109,589 · 18,369,863 (file tính kỳ 2, 3 sai: nhân dư nợ sau khi trả)',
  },
];
LOANS.push(...SIM_LOANS);
// Mẫu đổi lãi suất giữa kỳ
const LD1 = LOANS.find((l) => l.number === 'LD2619100001');
if (LD1) LD1.rateChanges = [{ id: 'rc-1', date: '2026-10-01', rate: 9.2, note: 'Ngân hàng điều chỉnh lãi suất (mẫu)', by: SYS, at: '2026-10-01T09:00:00.000Z' }];
/** Dữ liệu mẫu: các kỳ lãi chốt đến 25/11/2026 coi như đã trả (đúng ngày cuối kỳ, đúng số lãi). */
const SEED_PAID_TO = '2026-11-25';
const seedPays = (l: Loan): InterestPay[] =>
  interestSchedule(l, '2026-11-30')
    .filter((p) => p.to <= SEED_PAID_TO)
    .map((p) => ({ id: `ip-${l.id}-${p.no}`, periodTo: p.to, date: p.to, amount: p.interest, note: '', by: SYS, at: `${p.to}T09:00:00.000Z` }));
LOANS.forEach((l) => (l.interestPays = seedPays(l)));
let gseq = 0;
/** Tỷ lệ TSBĐ mẫu theo hợp đồng hạn mức của ngân hàng × đơn vị. */
const SEED_RATIO: Record<string, number> = { 'b-vcb|e-aqt': 45, 'b-vcb|e-snd': 70 };
const bl = (bankId: string, entityId: string, kind: GuaranteeKind, purpose: string, from: string, to: string, amount: number, number = '', settledAt?: string, project: [string, string] = ['', ''], otherName = ''): Guarantee => {
  gseq += 1;
  return {
    id: `bl-${gseq}`,
    bankId,
    entityId,
    kind,
    otherName,
    projectCode: project[0],
    projectName: project[1],
    purpose,
    number,
    from,
    to,
    amount,
    ratio: SEED_RATIO[`${bankId}|${entityId}`] || 0,
    note: '',
    files: [],
    settledAt,
    settleNote: settledAt ? 'Ngân hàng trả thư bảo lãnh' : undefined,
    history: [h0('Phát hành bảo lãnh', `${KIND_SHORT[kind]} ${money(amount)} VNĐ`, `${from}T09:00:00.000Z`)],
  };
};
const P1: [string, string] = ['045.118', 'Data Lake phân tích khách hàng'];
const P2: [string, string] = ['022.070', 'ERP Tập đoàn 022'];
const P3: [string, string] = ['061.020', 'Nền tảng IoT nhà máy'];
const P4: [string, string] = ['022.061', 'Nền tảng chuyển đổi số quốc gia'];
const GUARANTEES: Guarantee[] = [
  bl('b-vcb', 'e-aqt', 'BLTU', 'Hoàn tiền tạm ứng gói thầu thuê ngoài', '2026-12-04', '2027-06-10', 450_000_000, '', undefined, P1),
  bl('b-vcb', 'e-aqt', 'BLTHHD', 'Thực hiện hợp đồng gói thầu thuê ngoài', '2026-12-04', '2027-05-26', 45_000_000, '', undefined, P1),
  bl('b-vcb', 'e-aqt', 'BLBH', 'Bảo hành hệ thống bệnh viện (mẫu)', '2025-06-20', '2027-07-20', 36_430_000),
  bl('b-vcb', 'e-aqt', 'BLDT', 'Dự thầu gói thầu OCR — làm quân xanh, chưa có mã dự án', '2026-10-21', '2026-12-10', 79_890_000),
  bl('b-vcb', 'e-aqt', 'LC', 'LC nhập khẩu thiết bị máy chủ', '2026-11-12', '2027-02-10', 1_250_000_000, '', undefined, P2),
  bl('b-mb', 'e-aqt', 'BLTU', 'Hoàn tiền tạm ứng gói thầu nâng cấp hệ thống', '2026-10-29', '2027-01-31', 4_340_000_000, 'MD2630200101', undefined, P2),
  bl('b-mb', 'e-aqt', 'BLTHHD', 'Thực hiện hợp đồng gói thầu nâng cấp hệ thống', '2026-10-28', '2027-01-31', 434_000_000, 'MD2630100102', undefined, P2),
  bl('b-mb', 'e-aqt', 'BLDT', 'Dự thầu hộ đối tác', '2026-11-18', '2027-06-15', 538_345_500, 'MD2632000103'),
  bl('b-mb', 'e-aqt', 'BLBH', 'Bảo hành hợp đồng phần mềm', '2026-11-27', '2029-11-09', 159_000_000, 'MD2633100104', undefined, P3),
  bl('b-mb', 'e-aqt', 'BLBH', 'Bảo hành dự án tích hợp', '2026-11-30', '2027-11-29', 24_750_000, 'MD2633400105', undefined, P3),
  bl('b-mb', 'e-aqt', 'BLTU', 'Hoàn tiền tạm ứng dự án chuyển đổi số tỉnh', '2026-08-15', '2027-08-15', 12_600_000_000, 'MD2622700106', undefined, P4),
  bl('b-mb', 'e-aqt', 'BLTHHD', 'Thực hiện hợp đồng dự án chuyển đổi số tỉnh', '2026-08-15', '2027-09-30', 6_300_000_000, 'MD2622700107', undefined, P4),
  bl('b-mb', 'e-aqt', 'BLDT', 'Dự thầu gói thầu viễn thông', '2026-12-10', '2026-12-28', 980_000_000, 'MD2634400108'),
  bl('b-mb', 'e-aqt', 'KHAC', 'Bảo lãnh đối ứng theo yêu cầu chủ đầu tư', '2026-11-05', '2027-05-05', 120_000_000, 'MD2630900109', undefined, P3, 'Bảo lãnh đối ứng'),
  { ...bl('b-bidv', 'e-aqt', 'LC', 'LC nhập khẩu thiết bị mạng', '2026-11-20', '2027-02-18', 4_000_000_000, 'BIDV-LC-2611-01', undefined, P3), id: 'bl-bidv-1' },
  { ...bl('b-bidv', 'e-aqt', 'BLTU', 'Hoàn tiền tạm ứng gói thầu hạ tầng dữ liệu', '2026-09-01', '2027-06-30', 7_000_000_000, 'BIDV-BL-2609-02', undefined, P1), id: 'bl-bidv-2' },
  { ...bl('b-bidv', 'e-aqt', 'BLTHHD', 'Thực hiện hợp đồng gói thầu hạ tầng dữ liệu', '2026-09-01', '2027-09-30', 3_500_000_000, 'BIDV-BL-2609-03', undefined, P1), id: 'bl-bidv-3' },
  { ...bl('b-bidv', 'e-aqt', 'BLDT', 'Dự thầu gói thầu trung tâm dữ liệu', '2026-12-01', '2027-02-28', 2_000_000_000, 'BIDV-BL-2612-04'), id: 'bl-bidv-4' },
  bl('b-vtb', 'e-aqt', 'BLBH', 'Bảo hành dự án bệnh viện (mẫu)', '2025-06-20', '2026-07-20', 36_430_000, '', '2026-07-22'),
  bl('b-vtb', 'e-aqt', 'BLDT', 'Dự thầu gói thầu thuê ngoài', '2026-09-01', '2027-03-30', 50_000_000, '', '2026-11-15'),
];
const asset = (id: string, name: string, owner: string, type: AssetType, value: number, ratio: number, bankId: string, allocations: Omit<Allocation, 'id'>[], extra: Partial<Asset> = {}): Asset => ({
  id,
  name,
  owner,
  type,
  valuationDate: '',
  receivedDate: '',
  maturityDate: '',
  rate: 0,
  purpose: 'Tài sản bảo đảm',
  files: [],
  value,
  ratio,
  bankId,
  branch: '',
  allocations: allocations.map((a, i) => ({ ...a, id: `${id}-a${i + 1}` })),
  status: 'Đang thế chấp',
  history: [h0('Thêm tài sản', `${type} · định giá ${money(value)} VNĐ`)],
  ...extra,
});
const ASSETS: Asset[] = [
  asset('as-1', 'Quyền sử dụng đất (mẫu) — tổng định giá 8.368.550.000', 'Công ty CP Aequitas', 'Bất động sản', 8_368_550_000, 78.36, 'b-vcb', [
    { entityId: 'e-aqt', mode: 'value', pct: 0, amount: 5_335_180_780 },
    { entityId: 'e-snd', mode: 'value', pct: 0, amount: 1_222_416_000 },
  ]),
  asset('as-2', 'Sổ tiết kiệm cá nhân — Giám đốc', 'Lê Hoài Thanh', 'Sổ tiết kiệm', 100_000_000, 100, 'b-vcb', [
    { entityId: 'e-aqt', mode: 'pct', pct: 80, amount: 0 },
    { entityId: 'e-snd', mode: 'pct', pct: 20, amount: 0 },
  ], { valuationDate: '2025-09-26', maturityDate: '2026-12-26', rate: 4.6 }),
  asset('as-3', 'Sổ tiết kiệm công ty Aequitas', 'Công ty CP Aequitas', 'Sổ tiết kiệm', 1_000_000_000, 100, 'b-vcb', [{ entityId: 'e-aqt', mode: 'pct', pct: 100, amount: 0 }], { valuationDate: '2025-10-20', maturityDate: '2027-10-20', rate: 4.09 }),
  asset('as-4', 'Sổ tiết kiệm công ty Aequitas (2)', 'Công ty CP Aequitas', 'Sổ tiết kiệm', 1_200_000_000, 100, 'b-vcb', [{ entityId: 'e-aqt', mode: 'pct', pct: 100, amount: 0 }], { valuationDate: '2026-06-10', maturityDate: '2027-06-10', rate: 8.0 }),
  asset('as-5', 'Sổ tiết kiệm công ty Synodus', 'Công ty Synodus', 'Sổ tiết kiệm', 2_000_000_000, 100, 'b-vcb', [{ entityId: 'e-snd', mode: 'pct', pct: 100, amount: 0 }], { valuationDate: '2025-12-04', maturityDate: '2026-12-04', rate: 5.6 }),
  asset('as-6', 'Quyền sử dụng đất Hoà Bình (mẫu)', 'Cá nhân (bên thứ ba)', 'Bất động sản', 7_136_216_000, 60, 'b-vcb', [{ entityId: 'e-snd', mode: 'pct', pct: 100, amount: 0 }]),
  asset('as-7', 'Xe ô tô (dự kiến đưa vào thế chấp)', 'Công ty CP Aequitas', 'Phương tiện', 1_780_000_000, 50, 'b-vcb', [{ entityId: 'e-aqt', mode: 'pct', pct: 100, amount: 0 }], { status: 'Dự kiến' }),
];
// Mẫu: chi nhánh nhận thế chấp + ngày nhận tài sản
const SEED_ASSET_EXTRA: Record<string, Partial<Asset>> = {
  'as-1': { branch: 'CN Thành Công', receivedDate: '2025-11-03' },
  'as-2': { branch: 'CN Thành Công', receivedDate: '2025-09-29' },
  'as-3': { branch: 'CN Thành Công', receivedDate: '2025-10-22' },
  'as-4': { branch: 'CN Thành Công', receivedDate: '2026-06-12' },
  'as-5': { branch: 'CN Ba Đình', receivedDate: '2025-12-05' },
  'as-6': { branch: 'CN Ba Đình', receivedDate: '2025-10-15' },
  'as-7': { branch: 'CN Thành Công' },
};
ASSETS.forEach((a) => Object.assign(a, SEED_ASSET_EXTRA[a.id] || {}));

/**
 * Mặc định KHÔNG có dữ liệu mẫu (anh Nam 22/12/2026): chỉ có Danh mục ngân hàng, đơn vị — để nhập thử bằng số liệu thật.
 * Dữ liệu mẫu ở trên chỉ nạp khi bấm "Nạp lại dữ liệu mẫu". Bản cũ (v2, có dữ liệu mẫu) chỉ lấy lại Danh mục.
 */
const KEY = 'proto-loan-v3';
const OLD_KEY = 'proto-loan-v2';
const emptyState = (banks: Bank[], entities: Entity[]): LoanState => ({ banks, entities, lines: [], loans: [], guarantees: [], assets: [] });
/** Danh mục có sẵn + ngân hàng người dùng đã thêm (giữ tên đã sửa). */
const mergeCatalog = <T extends { id: string }>(cur: T[] | undefined, base: T[]): T[] => [...(cur || []), ...base.filter((b) => !(cur || []).some((x) => x.id === b.id))];
const stripUrls = <T extends { files: BizAttachment[] }>(x: T): T => ({ ...x, files: x.files.map((f) => ({ ...f, url: undefined })) });
/** Bỏ toàn bộ dữ liệu của các đơn vị mẫu MAUxx; số liệu của đơn vị khác giữ nguyên. */
const withoutCases = (s: LoanState): LoanState => ({
  ...s,
  entities: s.entities.filter((e) => !isCaseEntity(e.id)),
  lines: s.lines.filter((c) => !isCaseEntity(c.entityId)),
  loans: s.loans.filter((l) => !isCaseEntity(l.entityId)),
  guarantees: s.guarantees.filter((g) => !isCaseEntity(g.entityId)),
  assets: s.assets
    .map((a) => (a.allocations.some((x) => isCaseEntity(x.entityId)) ? { ...a, allocations: a.allocations.filter((x) => !isCaseEntity(x.entityId)) } : a))
    .filter((a) => a.allocations.length > 0 || !a.id.startsWith('as-mau-')),
  casesAdded: true,
});
/** Thêm bộ trường hợp mẫu vào sau số liệu đang có (kỳ lãi đã qua coi như đã trả). */
const withCases = (s0: LoanState): LoanState => {
  const s = withoutCases(s0);
  const today = todayIso();
  const d = buildLoanCases(today);
  const loans = d.loans.map((l) => ({
    ...l,
    interestPays: interestSchedule(l, today)
      .filter((p) => p.to <= today)
      .map((p) => ({ id: `ip-${l.id}-${p.no}`, periodTo: p.to, date: p.to, amount: p.interest, note: '', by: 'Hệ thống (trường hợp mẫu)', at: `${p.to}T02:00:00.000Z` })),
  }));
  return {
    ...s,
    banks: mergeCatalog(s.banks, BANKS),
    entities: [...s.entities, ...d.entities],
    lines: [...s.lines, ...d.lines],
    loans: [...s.loans, ...loans],
    guarantees: [...s.guarantees, ...d.guarantees],
    assets: [...s.assets, ...d.assets],
  };
};
const loadRaw = (): LoanState => {
  try {
    const raw = localStorage.getItem(KEY);
    const v = raw ? (JSON.parse(raw) as LoanState) : null;
    if (v && Array.isArray(v.lines)) return { ...v, lines: v.lines.map(stripUrls), loans: v.loans.map(stripUrls), guarantees: v.guarantees.map(stripUrls), assets: v.assets.map(stripUrls) };
    const old = JSON.parse(localStorage.getItem(OLD_KEY) || 'null') as LoanState | null;
    return emptyState(mergeCatalog(old?.banks, BANKS), mergeCatalog(old?.entities, ENTITIES));
  } catch {
    /* trình duyệt chặn lưu trữ ⇒ chỉ có danh mục */
  }
  return emptyState(BANKS, ENTITIES);
};
/**
 * Dữ liệu lưu trước 24/12/2026 (theo bảng tính Kế toán):
 *  - Hạn mức chưa có tỷ lệ riêng của BLTT, LC ⇒ lấy bằng tỷ lệ Vay (đúng số đang tính).
 *  - "Bảo lãnh khác" tên "Bảo lãnh thanh toán" ⇒ đổi sang loại BLTT, chiếm nhóm Vay, BLTT, LC.
 *  - Bộ trường hợp mẫu còn trên màn ⇒ dựng lại theo công thức mới.
 */
const RULE_VER = 6; // 5: còn theo hạn mức trừ đã dùng của cả 2 nhóm (Q-120, tối 25/12/2026); 6: BL khác tính cả tài sản Dự kiến (28/12/2026) ⇒ dựng lại trường hợp mẫu
const upgrade = (s: LoanState): LoanState => {
  if (s.ver === RULE_VER) return s;
  const n: LoanState = {
    ...s,
    ver: RULE_VER,
    lines: s.lines.map((c) => ({ ...c, ratioBltt: c.ratioBltt ?? c.ratioLoan, ratioLc: c.ratioLc ?? c.ratioLoan })),
    guarantees: s.guarantees.map((g) => (g.kind === 'KHAC' && /thanh toán/i.test(g.otherName || '') ? { ...g, kind: 'BLTT' as const, otherName: '' } : g)),
  };
  return n.casesAdded && n.entities.some((e) => isCaseEntity(e.id)) ? withCases(n) : n;
};
const load = (): LoanState => {
  const s = upgrade(loadRaw());
  return s.casesAdded ? s : withCases(s);
};
let S: LoanState = load();
const SUBS = new Set<() => void>();
const commit = (f: (s: LoanState) => LoanState) => {
  S = { ...f(S), ver: RULE_VER };
  try {
    localStorage.setItem(KEY, JSON.stringify(S));
  } catch {
    /* bỏ qua */
  }
  SUBS.forEach((x) => x());
};
export const useLoans = () => useSyncExternalStore((cb) => (SUBS.add(cb), () => void SUBS.delete(cb)), () => S);
export const getLoans = () => S;
// Người dùng khác (tab khác) vừa ghi ⇒ lấy số liệu mới nhất, để lúc bấm Lưu kiểm lại trên dữ liệu mới (ASM-104)
if (typeof window !== 'undefined')
  window.addEventListener('storage', (e) => {
    if (e.key !== KEY) return;
    S = upgrade(loadRaw());
    SUBS.forEach((x) => x());
  });
const uid = (p: string) => `${p}-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`;
const hist = (by: string, action: string, detail: string): LoanHistory => ({ at: nowIso(), by, action, detail });

export const bankCode = (id: string) => S.banks.find((b) => b.id === id)?.code || '?';
export const bankName = (id: string) => S.banks.find((b) => b.id === id)?.name || '';
export const entityCode = (id: string) => S.entities.find((e) => e.id === id)?.code || '?';
export const entityName = (id: string) => S.entities.find((e) => e.id === id)?.name || '';

// ==========================================================================
// Thông báo sau khi ghi: cảnh báo (vẫn lưu) / từ chối (không ghi) — hiện ở popup LoanNoticeBox, đóng bằng tay
// ==========================================================================
export interface LoanNotice {
  kind: 'warn' | 'error';
  title: string;
  items: string[];
}
let N: LoanNotice | null = null;
const setNotice = (n: LoanNotice | null) => {
  N = n;
  SUBS.forEach((x) => x());
};
export const useLoanNotice = () => useSyncExternalStore((cb) => (SUBS.add(cb), () => void SUBS.delete(cb)), () => N);
export const closeLoanNotice = () => setNotice(null);
/** Từ chối: bản ghi đã xoá / đổi trạng thái từ lúc mở popup (ASM-104, ASM-111) — không ghi gì. */
const reject = (...items: string[]) => {
  setNotice({ kind: 'error', title: 'Không ghi được', items: [...items, 'Bảng đã lấy số liệu mới nhất — kiểm tra rồi thao tác lại.'] });
  return false as const;
};
/** Tên khế ước trong thông báo: số khế ước, chưa có số thì ngân hàng · đơn vị · ngày giải ngân. */
export const loanLabel = (l: Loan) => l.number || `${bankCode(l.bankId)} · ${entityCode(l.entityId)} giải ngân ${dmy(l.disburseDate)}`;

const pairsOf = (s: LoanState) => {
  const m = new Map<string, { b: string; e: string }>();
  const add = (b: string, e: string) => m.set(`${b}|${e}`, { b, e });
  s.lines.forEach((c) => add(c.bankId, c.entityId));
  s.loans.forEach((l) => !l.deletedAt && add(l.bankId, l.entityId));
  s.guarantees.forEach((g) => !g.deletedAt && add(g.bankId, g.entityId));
  return m;
};
/**
 * Cảnh báo theo cặp Ngân hàng × Đơn vị sau 1 lần ghi (Q-130, Q-953, Q-971, Q-975): tính tại HÔM NAY,
 * chỉ báo khi mức vượt hạn mức / số thiếu tài sản TĂNG so với trước, hoặc cặp còn nợ vừa mất hợp đồng đang áp dụng.
 */
export const pairWarnings = (before: LoanState, after: LoanState, today = todayIso()): string[] => {
  const out: string[] = [];
  const at = (s: LoanState, b: string, e: string) => {
    const c = lineFor(s.lines, b, e, today);
    const u = usageOf(s, b, e, {}, today);
    return { c, u, over: overOf(c, u), short: shortOf(u), any: s.lines.some((x) => x.bankId === b && x.entityId === e) };
  };
  new Map([...pairsOf(before), ...pairsOf(after)]).forEach(({ b, e }) => {
    const x = at(before, b, e);
    const y = at(after, b, e);
    const pair = `${after.banks.find((k) => k.id === b)?.code || '?'} – ${after.entities.find((k) => k.id === e)?.code || '?'}`;
    const used = r2(y.u.u1 + y.u.u2);
    const lost = used > 0 && !y.c && (!!x.c || (x.any && !y.any));
    const exp = y.c ? undefined : lastExpiredLine(after.lines, b, e, today);
    if (lost) out.push(`${pair}: còn dư nợ, bảo lãnh ${money(used)} VNĐ nhưng ${y.any ? 'không còn hợp đồng hạn mức đang áp dụng' : 'không còn hợp đồng hạn mức nào'} — cần cấp lại hạn mức.`);
    else if (y.over > x.over + 0.01)
      out.push(
        y.c
          ? `${pair}: đã dùng vượt hạn mức ${money(y.over)} VNĐ.`
          : `${pair}: đã dùng ${money(used)} VNĐ nhưng ${exp ? `hạn mức đã hết hạn ngày ${dmy(exp.to)}` : 'chưa có hợp đồng hạn mức đang áp dụng'} — cần cấp lại hạn mức.`,
      );
    if (y.short > x.short + 0.01) out.push(`${pair}: thiếu tài sản đảm bảo ${money(y.short)} VNĐ (cần có ${money(y.u.required)}, đang thế chấp ${money(y.u.pledged)}).`);
  });
  return out;
};
/** Kỳ lãi đã ghi trả bị lệch sau 1 lần ghi (Q-111, Q-124, Q-125, ASM-108): lãi kỳ đổi, hoặc lần trả chuyển sang kỳ khác. */
export const periodWarnings = (before: LoanState, after: LoanState, loanId: string, today = todayIso()): string[] => {
  const a = before.loans.find((l) => l.id === loanId);
  const b = after.loans.find((l) => l.id === loanId);
  if (!a || !b || b.deletedAt) return [];
  const old = interestSchedule(a, today);
  return interestSchedule(b, today)
    .filter((p) => p.pays.length)
    .flatMap((p) => {
      const was = old.filter((q) => q.pays.some((x) => p.pays.some((y) => y.id === x.id)));
      const wasInterest = was.reduce((s, q) => s + q.interest, 0);
      const moved = was.some((q) => q.to !== p.to && p.pays.some((x) => q.pays.some((y) => y.id === x.id) && x.periodTo !== p.to));
      if (!was.length || (wasInterest === p.interest && !moved)) return [];
      return [`Khế ước ${loanLabel(b)}, kỳ ${dmy(p.from)} – ${dmy(p.to)}: đã ghi trả ${money(p.paidTotal)} VNĐ, lãi kỳ trước ${money(wasInterest)} → sau ${money(p.interest)}${moved ? ' (lần trả lãi chuyển sang kỳ này)' : ''}. Đối chiếu lại giấy báo ngân hàng.`];
    });
};
/** Ghi rồi so trước / sau để cảnh báo. `extra`: cảnh báo riêng của thao tác. */
const commitWatch = (f: (s: LoanState) => LoanState, loanId?: string, extra: string[] = []) => {
  const before = S;
  commit(f);
  const items = [...extra, ...(loanId ? periodWarnings(before, S, loanId) : []), ...pairWarnings(before, S)];
  if (items.length) setNotice({ kind: 'warn', title: 'Đã lưu — cần kiểm tra', items });
};
const liveLoan = (id: string) => S.loans.find((l) => l.id === id && !l.deletedAt);
const liveBl = (id: string) => S.guarantees.find((g) => g.id === id && !g.deletedAt);
const GONE_LOAN = 'Khế ước đã bị xoá.';
const blLabel = (g: Guarantee) => `${guaranteeName(g)} ${g.number || '(chưa có số)'}`;
/** 1 lần ghi trả lãi; `seen`: các lần trả của kỳ lúc mở popup — khác lúc ghi thì từ chối. */
export interface PayDraft {
  loanId: string;
  periodTo: string;
  date: string;
  amount: number;
  note: string;
  seen: string[];
}

export type LineDraft = Omit<CreditLine, 'id' | 'history'>;
export type LoanDraft = Omit<Loan, 'id' | 'history' | 'repayments' | 'rateChanges' | 'interestPays' | 'deletedAt' | 'deleteReason'>;
export type GuaranteeDraft = Omit<Guarantee, 'id' | 'history' | 'settledAt' | 'settleNote' | 'deletedAt' | 'deleteReason'>;
export type AssetDraft = Omit<Asset, 'id' | 'history' | 'deletedAt'>;

const norm = (s: string) => s.trim().replace(/\s+/g, ' ').toLowerCase();
/** Cảnh báo trùng số trong cùng ngân hàng VÀ cùng đơn vị, báo ở mỗi lần lưu, vẫn lưu (Q-137, ASM-125 — anh Nam 28/12/2026). */
const dupNumber = (what: string, list: { id: string; bankId: string; entityId: string; number: string; deletedAt?: string }[], id: string | null, d: { bankId: string; entityId: string; number: string }): string[] => {
  if (!d.number.trim()) return [];
  return list.some((x) => x.id !== id && !x.deletedAt && x.bankId === d.bankId && x.entityId === d.entityId && norm(x.number) === norm(d.number)) ? [`Trùng ${what} ${d.number.trim()} với bản ghi khác của ${bankCode(d.bankId)} – ${entityCode(d.entityId)} — kiểm tra lại.`] : [];
};
/** Cảnh báo trùng tên ngân hàng (Q-137): vẫn lưu. */
const warnDupName = (what: string, list: { id: string; code: string; name: string }[], id: string, name: string) => {
  const same = list.filter((x) => x.id !== id && norm(x.name) === norm(name));
  if (same.length) setNotice({ kind: 'warn', title: 'Đã lưu — cần kiểm tra', items: [`Tên ${what} "${name.trim()}" trùng với mã ${same.map((x) => x.code).join(', ')} — kiểm tra lại.`] });
};
export const loanActions = {
  // ---- Danh mục ----
  addBank(code: string, name: string): string | { error: string } {
    if (!code.trim() || !name.trim()) return { error: 'Nhập mã và tên ngân hàng' };
    if (S.banks.some((b) => norm(b.code) === norm(code))) return { error: 'Mã ngân hàng đã có' };
    const id = uid('b');
    commit((s) => ({ ...s, banks: [...s.banks, { id, code: code.trim().toUpperCase(), name: name.trim() }] }));
    warnDupName('ngân hàng', S.banks, id, name);
    return id;
  },
  /** Trả false khi tên để trống hoặc không đổi ⇒ không báo "Đã đổi tên" (PH-106). */
  renameBank(id: string, name: string): boolean {
    if (!name.trim() || S.banks.find((b) => b.id === id)?.name === name.trim()) return false;
    commit((s) => ({ ...s, banks: s.banks.map((b) => (b.id === id ? { ...b, name: name.trim() } : b)) }));
    warnDupName('ngân hàng', S.banks, id, name);
    return true;
  },
  // ---- Hạn mức ----
  saveLine(id: string | null, d: LineDraft, by: string): string {
    const dup = dupNumber('số hợp đồng hạn mức', S.lines, id, d);
    if (id) {
      commitWatch((s) => ({ ...s, lines: s.lines.map((c) => (c.id === id ? { ...c, ...d, history: [...c.history, hist(by, 'Sửa hạn mức', `Vay/BLTT/LC ${ty(d.limitLoan)} · BL khác ${ty(d.limitBl)} · ${dmy(d.from) || '—'} – ${dmy(d.to) || '—'}`)] } : c)) }), undefined, dup);
      return id;
    }
    const nid = uid('cl');
    commitWatch((s) => ({ ...s, lines: [...s.lines, { ...d, id: nid, history: [hist(by, 'Thêm hạn mức', `Vay/BLTT/LC ${ty(d.limitLoan)} · BL khác ${ty(d.limitBl)}`)] }] }), undefined, dup);
    return nid;
  },
  // ---- Khế ước ----
  /** Trả '' khi từ chối (khế ước đã bị xoá). `more`: cảnh báo còn vượt số được dùng tối đa (Q-968). */
  saveLoan(id: string | null, d: LoanDraft, by: string, more: string[] = []): string {
    const extra = [...dupNumber('số khế ước', S.loans, id, d), ...more];
    if (id) {
      if (!liveLoan(id)) return reject(GONE_LOAN) || '';
      commitWatch((s) => ({ ...s, loans: s.loans.map((l) => (l.id === id ? { ...l, ...d, repayments: l.repayments, rateChanges: l.rateChanges, interestPays: l.interestPays, history: [...l.history, hist(by, 'Sửa khế ước', `Giá trị ${money(d.amount)} · lãi suất ${d.rate}% · đến hạn ${dmy(d.dueDate)}`)] } : l)) }), id, extra);
      return id;
    }
    const nid = uid('ln');
    commitWatch((s) => ({ ...s, loans: [...s.loans, { ...d, id: nid, repayments: [], history: [hist(by, 'Thêm khế ước', `Giải ngân ${money(d.amount)} VNĐ ngày ${dmy(d.disburseDate)}`)] }] }), undefined, extra);
    return nid;
  },
  addRepayment(loanId: string, date: string, amount: number, note: string, by: string): boolean {
    const cur = liveLoan(loanId);
    if (!cur) return reject(GONE_LOAN);
    if (outstandingAll(cur) <= 0) return reject('Khế ước đã trả hết gốc.');
    const rest = r2(outstandingAll(cur) - amount);
    // Trả một phần khi đã tới hạn: vẫn lưu, nhắc phải trả hết (Q-122)
    const extra = rest > 0 && date >= cur.dueDate ? [`Khế ước ${loanLabel(cur)} đã tới ngày đến hạn ${dmy(cur.dueDate)} mà còn dư nợ ${money(rest)} VNĐ — phải trả hết dư nợ còn lại.`] : [];
    commitWatch((s) => ({
      ...s,
      loans: s.loans.map((l) =>
        l.id === loanId
          ? {
              ...l,
              repayments: [...l.repayments, { id: uid('rp'), date, amount: r2(amount), note, by, at: nowIso() }].sort((a, b) => a.date.localeCompare(b.date)),
              history: [...l.history, hist(by, 'Trả gốc', `${money(amount)} VNĐ ngày ${dmy(date)}${note ? ` · ${note}` : ''}`)],
            }
          : l,
      ),
    }), loanId, extra);
    return true;
  },
  removeRepayment(loanId: string, repId: string, reason: string, by: string): boolean {
    const cur = liveLoan(loanId);
    if (!cur) return reject(GONE_LOAN);
    if (!cur.repayments.some((x) => x.id === repId)) return reject('Lần trả gốc này đã bị xoá.');
    commitWatch((s) => ({
      ...s,
      loans: s.loans.map((l) => {
        if (l.id !== loanId) return l;
        const r = l.repayments.find((x) => x.id === repId);
        return { ...l, repayments: l.repayments.filter((x) => x.id !== repId), history: [...l.history, hist(by, 'Xoá lần trả gốc', `${r ? `${money(r.amount)} VNĐ ngày ${dmy(r.date)} · ` : ''}Lý do: ${reason}`)] };
      }),
    }), loanId);
    return true;
  },
  /** Trùng ngày hiệu lực với lần đổi đang có ⇒ màn đã hỏi và truyền lý do thay (`replaceReason`). */
  addRateChange(loanId: string, date: string, rate: number, note: string, by: string, replaceReason = ''): boolean {
    const cur = liveLoan(loanId);
    if (!cur) return reject(GONE_LOAN);
    if (outstandingAll(cur) <= 0) return reject('Khế ước đã tất toán nên không đổi lãi suất được.');
    const old = (cur.rateChanges || []).find((c) => c.date === date);
    commitWatch((s) => ({
      ...s,
      loans: s.loans.map((l) =>
        l.id === loanId
          ? {
              ...l,
              rateChanges: [...(l.rateChanges || []).filter((c) => c.date !== date), { id: uid('rc'), date, rate, note, by, at: nowIso() }].sort((a, b) => a.date.localeCompare(b.date)),
              history: [
                ...l.history,
                ...(old ? [hist(by, 'Xoá đổi lãi suất', `${old.rate}% từ ${dmy(old.date)} (thay bằng ${rate}%) · Lý do: ${replaceReason}`)] : []),
                hist(by, 'Đổi lãi suất', `${rate}%/năm từ ${dmy(date)}${note ? ` · ${note}` : ''}`),
              ],
            }
          : l,
      ),
    }), loanId);
    return true;
  },
  removeRateChange(loanId: string, id: string, reason: string, by: string): boolean {
    const cur = liveLoan(loanId);
    if (!cur) return reject(GONE_LOAN);
    if (outstandingAll(cur) <= 0) return reject('Khế ước đã tất toán nên không xoá được lần đổi lãi suất.');
    if (!(cur.rateChanges || []).some((x) => x.id === id)) return reject('Lần đổi lãi suất này đã bị xoá.');
    commitWatch((s) => ({
      ...s,
      loans: s.loans.map((l) => {
        if (l.id !== loanId) return l;
        const c = (l.rateChanges || []).find((x) => x.id === id);
        return { ...l, rateChanges: (l.rateChanges || []).filter((x) => x.id !== id), history: [...l.history, hist(by, 'Xoá đổi lãi suất', `${c ? `${c.rate}% từ ${dmy(c.date)} · ` : ''}Lý do: ${reason}`)] };
      }),
    }), loanId);
    return true;
  },
  /** Ghi 1 hoặc nhiều lần trả lãi trong 1 lần ghi — không ghi đè lần cũ (ASM-123). Có 1 kỳ đã đổi ⇒ từ chối cả lượt. */
  payInterest(items: PayDraft[], by: string): boolean {
    const bad = items.flatMap((x) => {
      const l = liveLoan(x.loanId);
      if (!l) return [GONE_LOAN];
      const p = interestSchedule(l).find((q) => q.to === x.periodTo);
      if (!p) return [`Khế ước ${loanLabel(l)}: kỳ đến ${dmy(x.periodTo)} không còn trong lịch lãi.`];
      const same = p.pays.length === x.seen.length && p.pays.every((q) => x.seen.includes(q.id));
      return same ? [] : [`Khế ước ${loanLabel(l)}: kỳ ${dmy(p.from)} – ${dmy(p.to)} vừa có người ghi hoặc huỷ trả lãi.`];
    });
    if (bad.length) return reject(...bad);
    commit((s) => ({
      ...s,
      loans: s.loans.map((l) => {
        const mine = items.filter((x) => x.loanId === l.id);
        if (!mine.length) return l;
        const ps = interestSchedule(l);
        return {
          ...l,
          interestPays: [
            ...(l.interestPays || []),
            ...mine.map((x) => ({ id: uid('ip'), periodTo: x.periodTo, date: x.date, amount: Math.round(x.amount), note: x.note, by, at: nowIso(), calc: ps.find((p) => p.to === x.periodTo)?.interest })),
          ],
          history: [...l.history, ...mine.map((x) => hist(by, 'Trả lãi', `Kỳ đến ${dmy(x.periodTo)} · ${money(Math.round(x.amount))} VNĐ ngày ${dmy(x.date)}${x.note ? ` · ${x.note}` : ''}`))],
        };
      }),
    }));
    return true;
  },
  /** Huỷ đúng 1 lần trả lãi, bắt buộc lý do (Q-966). */
  undoInterestPay(loanId: string, payId: string, reason: string, by: string): boolean {
    const p = liveLoan(loanId)?.interestPays?.find((x) => x.id === payId);
    if (!liveLoan(loanId)) return reject(GONE_LOAN);
    if (!p) return reject('Lần trả lãi này đã được huỷ.');
    commit((s) => ({
      ...s,
      loans: s.loans.map((l) =>
        l.id === loanId
          ? { ...l, interestPays: (l.interestPays || []).filter((x) => x.id !== payId), history: [...l.history, hist(by, 'Huỷ trả lãi', `Kỳ đến ${dmy(p.periodTo)} · ${money(p.amount)} VNĐ ngày ${dmy(p.date)} · Lý do: ${reason}`)] }
          : l,
      ),
    }));
    return true;
  },
  removeLoan(id: string, reason: string, by: string): boolean {
    if (!liveLoan(id)) return reject(GONE_LOAN);
    commit((s) => ({ ...s, loans: s.loans.map((l) => (l.id === id ? { ...l, deletedAt: nowIso(), deleteReason: reason, history: [...l.history, hist(by, 'Xoá khế ước', `Lý do: ${reason}`)] } : l)) }));
    return true;
  },
  // ---- Bảo lãnh ----
  /** `wasSettled`: tình trạng tất toán lúc mở popup sửa — đổi trong lúc sửa thì từ chối. */
  saveGuarantee(id: string | null, d: GuaranteeDraft, by: string, more: string[] = [], wasSettled = false): string {
    const extra = [...dupNumber('số thư bảo lãnh', S.guarantees, id, d), ...more];
    if (id) {
      const cur = liveBl(id);
      if (!cur) return reject('Bảo lãnh đã bị xoá.') || '';
      if (!guaranteeActive(cur) !== wasSettled) return reject('Bảo lãnh vừa đổi tình trạng tất toán.') || '';
      commitWatch((s) => ({ ...s, guarantees: s.guarantees.map((g) => (g.id === id ? { ...g, ...d, settledAt: g.settledAt, settleNote: g.settleNote, history: [...g.history, hist(by, 'Sửa bảo lãnh', `${KIND_SHORT[d.kind]} ${money(d.amount)} · ${dmy(d.from)} – ${dmy(d.to)}`)] } : g)) }), undefined, extra);
      return id;
    }
    const nid = uid('bl');
    commitWatch((s) => ({ ...s, guarantees: [...s.guarantees, { ...d, id: nid, history: [hist(by, 'Phát hành bảo lãnh', `${KIND_SHORT[d.kind]} ${money(d.amount)} VNĐ`)] }] }), undefined, extra);
    return nid;
  },
  /** Tất toán 1 hoặc nhiều bảo lãnh (chọn từng bảo lãnh khi đến hạn). */
  settleGuarantees(ids: string[], date: string, note: string, by: string): boolean {
    // 1 bảo lãnh không còn tất toán được ⇒ từ chối cả lượt; ngày tất toán tương lai đã ghi thì cho ghi đè
    const bad = S.guarantees.filter((g) => ids.includes(g.id) && (g.deletedAt || !guaranteeActive(g)));
    if (bad.length) return reject(...bad.map((g) => `${blLabel(g)}: ${g.deletedAt ? 'đã bị xoá' : 'đã tất toán'}, không tất toán được.`));
    commit((s) => ({ ...s, guarantees: s.guarantees.map((g) => (ids.includes(g.id) ? { ...g, settledAt: date, settleNote: note, history: [...g.history, hist(by, 'Tất toán bảo lãnh', `Ngày ${dmy(date)}${note ? ` · ${note}` : ''}`)] } : g)) }));
    return true;
  },
  /** Huỷ tất toán, bắt buộc lý do (Q-126); cặp vượt hạn mức / thiếu tài sản / hết hợp đồng thì cảnh báo (Q-963). */
  undoSettle(id: string, reason: string, by: string): boolean {
    const g0 = liveBl(id);
    if (!g0) return reject('Bảo lãnh đã bị xoá.');
    if (!g0.settledAt) return reject('Bảo lãnh đã được huỷ tất toán.');
    commitWatch((s) => ({ ...s, guarantees: s.guarantees.map((g) => (g.id === id ? { ...g, settledAt: undefined, settleNote: undefined, history: [...g.history, hist(by, 'Huỷ tất toán', `Ngày tất toán đã ghi ${dmy(g0.settledAt)} · Lý do: ${reason}`)] } : g)) }));
    return true;
  },
  removeGuarantee(id: string, reason: string, by: string): boolean {
    if (!liveBl(id)) return reject('Bảo lãnh đã bị xoá.');
    commit((s) => ({ ...s, guarantees: s.guarantees.map((g) => (g.id === id ? { ...g, deletedAt: nowIso(), deleteReason: reason, history: [...g.history, hist(by, 'Xoá bảo lãnh', `Lý do: ${reason}`)] } : g)) }));
    return true;
  },
  // ---- Tài sản ----
  saveAsset(id: string | null, d: AssetDraft, by: string): string {
    if (id) {
      if (!S.assets.some((a) => a.id === id && !a.deletedAt)) return reject('Tài sản đã bị xoá.') || '';
      commitWatch((s) => ({ ...s, assets: s.assets.map((a) => (a.id === id ? { ...a, ...d, history: [...a.history, hist(by, 'Sửa tài sản', `Định giá ${money(d.value)} · tỷ lệ ${d.ratio}% · ${d.status}`)] } : a)) }));
      return id;
    }
    const nid = uid('as');
    commitWatch((s) => ({ ...s, assets: [...s.assets, { ...d, id: nid, history: [hist(by, 'Thêm tài sản', `${d.type} · định giá ${money(d.value)} VNĐ`)] }] }));
    return nid;
  },
  removeAsset(id: string, reason: string, by: string): boolean {
    if (!S.assets.some((a) => a.id === id && !a.deletedAt)) return reject('Tài sản đã bị xoá.');
    commitWatch((s) => ({ ...s, assets: s.assets.map((a) => (a.id === id ? { ...a, deletedAt: nowIso(), history: [...a.history, hist(by, 'Xoá tài sản', `Lý do: ${reason}`)] } : a)) }));
    return true;
  },
  /** Nạp lại dữ liệu mẫu (chỉ prototype) — thay toàn bộ hạn mức, tài sản, khế ước, bảo lãnh; giữ Danh mục. */
  reset() {
    commit((s) => ({ banks: mergeCatalog(s.banks, BANKS), entities: mergeCatalog(withoutCases(s).entities, ENTITIES), lines: LINES, loans: LOANS, guarantees: GUARANTEES, assets: ASSETS, casesAdded: true }));
  },
  /** Xoá hết hạn mức, tài sản, khế ước, bảo lãnh; giữ Danh mục (chỉ prototype). */
  clearData() {
    commit((s) => ({ ...emptyState(s.banks, withoutCases(s).entities), casesAdded: true }));
  },
  /** Import số liệu ban đầu: thay toàn bộ hạn mức, tài sản, khế ước, bảo lãnh; Danh mục giữ nguyên + mã mới trong file (xem loanImport.ts). */
  importAll(d: Pick<LoanState, 'banks' | 'entities' | 'lines' | 'loans' | 'guarantees' | 'assets'>) {
    commit(() => ({ ...withoutCases({ ...d }), casesAdded: true }));
  },
  /** Thêm / xoá riêng bộ trường hợp mẫu (đơn vị MAUxx), không đụng số liệu khác (chỉ prototype). */
  addCases() {
    commit(withCases);
  },
  removeCases() {
    commit(withoutCases);
  },
};
