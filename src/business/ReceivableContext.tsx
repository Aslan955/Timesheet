/**
 * ReceivableContext — dữ liệu "Công nợ phải thu" (theo file mẫu To Nam 2.xlsx, sheet "Phải thu").
 *  Mỗi bản ghi = 1 hóa đơn phải thu của 1 dự án:
 *   Khối · Mã dự án · Tên dự án (tự lấy theo mã) · Nội dung · Ngày hóa đơn · Số hóa đơn · Loại tiền · Số tiền nguyên tệ · Tỷ giá
 *   · Doanh thu (= nguyên tệ × tỷ giá) · Thuế (Không chịu thuế / 0% / 8% / 10%) · Tiền thuế (= Doanh thu × thuế suất)
 *   · Tổng cộng (= Doanh thu + Tiền thuế, số khách phải trả) · Đã TT (Σ các lần thu) · Còn phải TT (= Tổng cộng − Đã TT)
 *   · Hạn thanh toán theo quy định · Ngày thanh toán thực tế (ngày của lần thu làm hết nợ) · Số ngày chậm (= Ngày TT thực tế − Hạn TT;
 *     chưa thu đủ ⇒ đếm đến hôm nay) · Ghi chú.
 *  Nút "Thu tiền": thu nhiều lần. Nút "Điều chỉnh lịch thanh toán": đổi hạn TT, bắt buộc lý do. Mọi thao tác ghi lịch sử.
 *  Dữ liệu mẫu là số giả lập. ĐVT: VNĐ.
 */
import React, { createContext, useContext, useEffect, useRef, useState } from 'react';
import { BizProject, CashInEntry, matchProject, useBusinessProjects } from './BusinessProjectContext';
import { ACCOUNTANT, DEFAULT_SETTINGS, PlannedMail, RemindMail, RemindSettings, Viewer, planDay, visibleFor } from './receivableReminder';

/** Mã loại tiền (ISO 4217, 3 chữ cái in hoa) — danh mục thêm được ngay trên màn Tạo công nợ (nút +). */
export type Currency = string;
export interface CurrencyDef {
  code: string;
  name: string;
  /** Tỷ giá tham khảo (VNĐ / 1 đơn vị) — điền sẵn vào ô Tỷ giá khi chọn loại tiền; sửa được trên từng hóa đơn. */
  refRate?: number;
  by?: string;
  at?: string;
}
export const SEED_CURRENCIES: CurrencyDef[] = [
  { code: 'VND', name: 'Việt Nam đồng', refRate: 1 },
  { code: 'USD', name: 'Đô la Mỹ', refRate: 26_100 },
  { code: 'EUR', name: 'Euro', refRate: 28_500 },
  { code: 'JPY', name: 'Yên Nhật', refRate: 170 },
  { code: 'SGD', name: 'Đô la Singapore', refRate: 19_500 },
];
/** Kiểm tra loại tiền mới: mã 3 chữ cái A–Z, không trùng; tên bắt buộc; tỷ giá (nếu nhập) > 0. Trả lỗi đầu tiên hoặc "". */
export const currencyError = (c: { code: string; name: string; refRate?: number | null }, list: CurrencyDef[]) =>
  !/^[A-Z]{3}$/.test(c.code)
    ? 'Mã loại tiền gồm đúng 3 chữ cái A–Z (theo ISO 4217, VD: AUD, KRW, CNY).'
    : list.some((x) => x.code === c.code)
      ? `Loại tiền ${c.code} đã có trong danh mục.`
      : !c.name.trim()
        ? 'Nhập tên loại tiền.'
        : c.refRate != null && !(c.refRate > 0)
          ? 'Tỷ giá tham khảo phải lớn hơn 0.'
          : '';

/** Thuế GTGT: Không chịu thuế (KCT) / 0% / 8% / 10%. */
export type VatRate = 'KCT' | '0' | '8' | '10';
export const VAT_OPTIONS: { key: VatRate; label: string }[] = [
  { key: 'KCT', label: 'Không chịu thuế' },
  { key: '0', label: '0%' },
  { key: '8', label: '8%' },
  { key: '10', label: '10%' },
];
export const vatLabel = (v: VatRate) => VAT_OPTIONS.find((o) => o.key === v)?.label || v;

export interface RecPayment {
  id: string;
  date: string; // YYYY-MM-DD — ngày thu
  amount: number; // VNĐ quy đổi = nguyên tệ × tỷ giá ngày thu
  /** Loại tiền khách trả (mặc định = VNĐ). */
  currency?: Currency;
  amountFx?: number; // số tiền nguyên tệ khách trả
  rate?: number; // tỷ giá ngày thu
  /** Chênh lệch tỷ giá (VNĐ) = quy đổi theo tỷ giá ngày thu − quy đổi theo tỷ giá hóa đơn; chỉ khi thu đúng loại ngoại tệ của hóa đơn. Dương = lãi, âm = lỗ. */
  fxDiff?: number;
  note?: string;
  by: string;
  at: string; // ISO — thời điểm ghi nhận
}
export interface RecLog {
  at: string; // ISO
  by: string;
  action: 'Tạo công nợ' | 'Tạo từ sổ kế toán' | 'Cập nhật theo sổ kế toán' | 'Import dữ liệu cũ' | 'Sửa thông tin' | 'Thu tiền' | 'Điều chỉnh lịch thanh toán' | 'Huỷ lần thu';
  detail: string;
  reason?: string;
}
export interface Receivable {
  id: string;
  /** Công nợ dữ liệu mẫu (giả lập, nạp sẵn khi mở prototype). */
  seed?: boolean;
  /** Công nợ nhập từ file dữ liệu cũ. */
  imported?: boolean;
  /** Dự thu: chưa xuất hóa đơn (không có Số hóa đơn) ⇒ KHÔNG sinh dòng Doanh thu thực tế ở Báo cáo hiệu quả dự án. */
  forecast?: boolean;
  division: string;
  projectCode: string;
  projectName: string;
  content: string;
  invoiceDate: string; // YYYY-MM-DD
  invoiceNo: string;
  currency: Currency;
  amountFx: number; // số tiền nguyên tệ
  rate: number; // tỷ giá (VND ⇒ 1)
  vat: VatRate; // thuế GTGT
  dueDate: string; // hạn thanh toán theo quy định (đang áp dụng)
  note?: string;
  payments: RecPayment[];
  history: RecLog[];
}

// ---------- Tính toán ----------
type Money = { amountFx: number; rate: number; vat?: VatRate };
/** Doanh thu (VNĐ): công nợ từ sổ kế toán ⇒ Số tiền của dòng sổ Doanh thu thực tế (đã quy đổi VNĐ); nhập tay ⇒ Số tiền nguyên tệ × Tỷ giá. */
export const revenueOf = (r: Money) => Math.round((r.amountFx || 0) * (r.rate || 0));
/** Tiền thuế = Doanh thu × thuế suất (Không chịu thuế / 0% ⇒ 0). */
export const taxOf = (r: Money) => (!r.vat || r.vat === 'KCT' ? 0 : Math.round((revenueOf(r) * Number(r.vat)) / 100));
/** Tổng cộng = Doanh thu + Tiền thuế — số tiền khách hàng phải thanh toán. */
export const totalOf = (r: Money) => revenueOf(r) + taxOf(r);
/** Nguồn của công nợ (hiển thị). */
export const sourceOf = (r: Receivable) => (r.imported ? 'Import dữ liệu cũ' : r.seed ? 'Dữ liệu mẫu' : 'Nhập tay');
/** Công nợ (không phải dự thu) còn thiếu Số hóa đơn. */
export const needsInfo = (r: Receivable) => !r.forecast && !r.invoiceNo.trim();
/** Số VNĐ trừ vào công nợ của 1 lần thu (bỏ phần chênh lệch tỷ giá). */
export const creditOf = (p: RecPayment) => p.amount - (p.fxDiff || 0);
export const paidOf = (r: Receivable) => r.payments.reduce((s, p) => s + creditOf(p), 0);
export const remainingOf = (r: Receivable) => Math.max(0, totalOf(r) - paidOf(r));
/** Ngày thanh toán thực tế = ngày của lần thu làm hết nợ (chưa thu đủ ⇒ trống). */
export const actualPayDate = (r: Receivable) => {
  if (!r.payments.length || remainingOf(r) > 0) return '';
  return [...r.payments].sort((a, b) => a.date.localeCompare(b.date))[r.payments.length - 1].date;
};
export const todayIso = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
export const daysBetween = (from: string, to: string) => Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);
/**
 * Số ngày chậm so với quy định:
 *  - đã thu đủ ⇒ Ngày TT thực tế − Hạn TT (âm = thu sớm), cố định;
 *  - chưa thu đủ ⇒ Hôm nay − Hạn TT (dương = đang quá hạn, tăng mỗi ngày; âm = còn bao nhiêu ngày đến hạn).
 */
export const lateInfo = (r: Receivable, today = todayIso()) => {
  const paidDate = actualPayDate(r);
  if (paidDate) return { days: daysBetween(r.dueDate, paidDate), settled: true };
  return { days: daysBetween(r.dueDate, today), settled: false };
};
export type RecState = 'Đã thu đủ' | 'Thu một phần' | 'Chưa thu';
export const stateOf = (r: Receivable): RecState => (remainingOf(r) <= 0 ? 'Đã thu đủ' : paidOf(r) > 0 ? 'Thu một phần' : 'Chưa thu');

// ---------- Dữ liệu mẫu ----------
const paidLog = (p: RecPayment): RecLog => ({ at: p.at, by: p.by, action: 'Thu tiền', detail: `Thu ${p.currency && p.currency !== 'VND' ? `${(p.amountFx || 0).toLocaleString('en-US', { maximumFractionDigits: 2 })} ${p.currency} × ${(p.rate || 0).toLocaleString('en-US', { maximumFractionDigits: 2 })} = ` : ''}${p.amount.toLocaleString('en-US')} VNĐ${p.fxDiff ? ` (chênh lệch tỷ giá ${p.fxDiff > 0 ? '+' : ''}${p.fxDiff.toLocaleString('en-US')})` : ''} ngày ${p.date.split('-').reverse().join('/')}${p.note ? ` — ${p.note}` : ''}` });

// Công nợ được TỰ TẠO từ sổ "Doanh thu thực tế" (mỗi dòng sổ = 1 công nợ) — xem syncLedger bên dưới.

// ---------- Tự tạo công nợ từ sổ Doanh thu thực tế ----------
const SYS = 'Hệ thống (dữ liệu mẫu)';
const addDays = (d: string, k: number) => {
  const t = new Date(`${d}T00:00:00Z`);
  t.setUTCDate(t.getUTCDate() + k);
  return t.toISOString().slice(0, 10);
};
const hashOf = (s0: string) => [...s0].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7);
/**
 * Dữ liệu mẫu: mỗi dòng doanh thu mẫu (sổ mẫu nạp sẵn của Báo cáo hiệu quả dự án) ⇒ 1 công nợ mẫu, để số Doanh thu thực tế
 * của báo cáo giữ nguyên khi chuyển sang lấy từ Công nợ. Các tháng cũ có số HĐ và đã thu (giả lập) để màn tổng hợp đủ trạng thái;
 * một số công nợ tháng gần chưa có số HĐ.
 */
const seedFrom = (revenue: CashInEntry[], projects: BizProject[]): Receivable[] =>
  [...revenue]
    .sort((a, b) => a.date.localeCompare(b.date) || a.projectCode.localeCompare(b.projectCode))
    .map((e, seq) => {
      const p = matchProject(projects, e.projectCode);
      const base: Receivable = {
        id: `CN-M-${e.id}`,
        seed: true,
        division: p?.division || '',
        projectCode: p?.masterCode || e.projectCode,
        projectName: p?.name || e.projectName,
        content: e.description,
        invoiceDate: e.date,
        invoiceNo: '',
        currency: 'VND',
        amountFx: e.amount,
        rate: 1,
        vat: '10',
        dueDate: addDays(e.date, 30),
        payments: [],
        history: [{ at: `${e.date}T10:00:00.000Z`, by: SYS, action: 'Tạo công nợ', detail: `Dữ liệu mẫu — doanh thu ${n(e.amount)} VNĐ, thuế 10%` }],
      };
      const h = hashOf(e.id);
      const month = e.date.slice(0, 7);
      const no = `0000${String(100 + seq).padStart(3, '0')}`;
      const r: Receivable = { ...base, invoiceNo: month <= '2026-07' || h % 2 ? no : '' };
      const hist: RecLog[] = [...r.history];
      if (r.invoiceNo) hist.push({ at: `${e.date}T15:00:00.000Z`, by: 'Kế toán công nợ', action: 'Sửa thông tin', detail: `Số hóa đơn: — → ${r.invoiceNo}` });
      return { ...r, history: hist };
    });

/**
 * Dữ liệu mẫu: các dòng Dòng tiền thu mẫu (sổ mẫu nạp sẵn) ⇒ lần thu của công nợ mẫu cùng dự án, trừ dần vào công nợ cũ nhất còn nợ
 * (ngày hóa đơn ≤ ngày thu; hết thì công nợ cũ nhất còn nợ; vẫn dư thì ghi vào công nợ mới nhất). 1 dòng có thể tách nhiều lần thu
 * nhưng tổng theo dự án / tháng giữ nguyên ⇒ số Thu thực tế của báo cáo không đổi khi chuyển sang lấy từ Công nợ.
 */
const seedPayments = (recs: Receivable[], cash: CashInEntry[], projects: BizProject[]): Receivable[] => {
  const byProj = new Map<string, Receivable[]>();
  recs.forEach((r) => {
    const k = r.projectCode;
    byProj.set(k, [...(byProj.get(k) || []), r]);
  });
  byProj.forEach((xs) => xs.sort((a, b) => a.invoiceDate.localeCompare(b.invoiceDate)));
  const paid = new Map<string, RecPayment[]>();
  const left = (r: Receivable) => totalOf(r) - (paid.get(r.id) || []).reduce((s0, p) => s0 + p.amount, 0);
  [...cash]
    .sort((a, b) => a.date.localeCompare(b.date))
    .forEach((e) => {
      const xs = byProj.get(matchProject(projects, e.projectCode)?.masterCode || e.projectCode) || [];
      if (!xs.length) return;
      let rest = e.amount;
      let part = 0;
      const pay = (r: Receivable, amount: number) => {
        const pm: RecPayment = { id: `P-M-${e.id}-${part++}`, date: e.date, amount, note: e.description, by: 'Kế toán công nợ', at: `${e.date}T10:00:00.000Z` };
        paid.set(r.id, [...(paid.get(r.id) || []), pm]);
      };
      for (const r of [...xs.filter((x) => x.invoiceDate <= e.date), ...xs.filter((x) => x.invoiceDate > e.date)]) {
        if (rest <= 0) break;
        const room = left(r);
        if (room <= 0) continue;
        const a = Math.min(room, rest);
        pay(r, a);
        rest -= a;
      }
      if (rest > 0) pay(xs[xs.length - 1], rest);
    });
  return recs.map((r) => {
    const ps = paid.get(r.id);
    return ps ? { ...r, payments: ps, history: [...r.history, ...ps.map(paidLog)] } : r;
  });
};

/**
 * Dữ liệu mẫu cho chức năng Nhắc công nợ: 3 công nợ mẫu còn nợ mới nhất được đặt lại hạn TT theo hôm nay
 * — 1 công nợ đến hạn hôm nay, 2 công nợ còn 2 và 4 ngày đến hạn — để thấy đủ 3 loại email nhắc (Đến hạn / Sắp đến hạn / Quá hạn).
 */
const seedRemindDemo = (recs: Receivable[]): Receivable[] => {
  const today = todayIso();
  const picks = recs
    .filter((r) => r.seed && remainingOf(r) > 0 && r.invoiceDate <= today)
    .sort((a, b) => b.dueDate.localeCompare(a.dueDate)) // công nợ mới nhất còn nợ
    .slice(0, 3);
  const shift = [0, 2, 4];
  return recs.map((r) => {
    const i = picks.indexOf(r);
    return i < 0 ? r : { ...r, dueDate: addDays(today, shift[i]) };
  });
};

/**
 * Lần thu ⇒ dòng "Dòng tiền thu" của Báo cáo hiệu quả dự án (chiều đồng bộ: Công nợ → Báo cáo, giống Doanh thu).
 * Mỗi lần thu = 1 dòng: Ngày hạch toán = Ngày thu, Số tiền = số VNĐ thực nhận, Mã công trình = Mã dự án.
 */
export const cashLineOf = (r: Receivable, pm: RecPayment, p: BizProject | undefined): CashInEntry => {
  const fx = pm.currency && pm.currency !== 'VND' ? ` (${(pm.amountFx || 0).toLocaleString('en-US', { maximumFractionDigits: 2 })} ${pm.currency} × ${(pm.rate || 0).toLocaleString('en-US', { maximumFractionDigits: 2 })})` : '';
  return {
    id: `CI-REC-${pm.id}`,
    ver: 0,
    date: pm.date,
    month: pm.date.slice(0, 7),
    description: `Thu tiền ${r.invoiceNo ? `hóa đơn ${r.invoiceNo}` : r.forecast ? 'dự thu' : 'công nợ'} — ${r.content}${fx}${pm.note ? ` · ${pm.note}` : ''}`,
    amount: pm.amount,
    partner: p?.customerName || '',
    projectCode: r.projectCode,
    projectName: r.projectName,
    unitCode: p?.division || '',
    unitName: 'Công nợ phải thu',
    source: { kind: 'receivable', recId: r.id, paymentId: pm.id },
  };
};

/**
 * Công nợ ⇒ dòng "Doanh thu thực tế" của Báo cáo hiệu quả dự án (chiều đồng bộ: Công nợ → Báo cáo).
 * Mỗi công nợ (trừ Dự thu) = 1 dòng: Ngày hạch toán = Ngày hóa đơn, Số tiền = Doanh thu (chưa thuế, VNĐ), Mã công trình = Mã dự án.
 */
export const revenueLineOf = (r: Receivable, p: BizProject | undefined): CashInEntry => ({
  id: `RV-REC-${r.id}`,
  ver: 0,
  date: r.invoiceDate,
  month: r.invoiceDate.slice(0, 7),
  description: `${r.content}${r.invoiceNo ? ` — HĐ ${r.invoiceNo}` : ''}`,
  amount: revenueOf(r),
  partner: p?.customerName || '',
  projectCode: r.projectCode,
  projectName: r.projectName,
  unitCode: '',
  unitName: 'Công nợ phải thu',
  source: { kind: 'receivable', recId: r.id, paymentId: '' },
});

// ---------- Context ----------
type Ctx = {
  items: Receivable[];
  currencies: CurrencyDef[];
  /** Thêm loại tiền vào danh mục; trả lỗi (nếu có) hoặc "". */
  addCurrency: (c: CurrencyDef, by: string) => string;
  /** Tạo mới hoặc sửa thông tin (ghi lịch sử nội dung đã sửa). */
  save: (r: Receivable, by: string) => void;
  collect: (id: string, p: Omit<RecPayment, 'id' | 'at' | 'by'>, by: string) => void;
  reschedule: (id: string, newDue: string, reason: string, by: string) => void;
  remove: (id: string) => void;
  /** Import dữ liệu cũ: thêm các công nợ đã kiểm tra (kèm lần thu = số Đã TT trong file). */
  importMany: (recs: Receivable[]) => void;
  // ---- Nhắc công nợ qua email ----
  remind: RemindSettings;
  saveRemind: (s: RemindSettings) => void;
  /** Nhật ký email nhắc đã gửi (mới nhất trước). */
  mails: RemindMail[];
  /** Khoá chống gửi trùng (công nợ + quy tắc + hạn TT [+ ngày gửi]). */
  sentKeys: Set<string>;
  /** Ghi nhận gửi các email đã lập lịch (bỏ email thiếu địa chỉ); trả số email đã gửi. */
  sendMails: (plan: PlannedMail[], by: string) => number;
  /** Người đang xem (giả lập phân quyền xem: Kế toán / Tài chính / BOD xem tất cả; GĐK / AM / GĐKD chỉ dự án mình). */
  viewer: Viewer;
  setViewer: (v: Viewer) => void;
  /** Công nợ người đang xem được phép thấy. */
  visible: Receivable[];
};
const C = createContext<Ctx | null>(null);
const dmy = (d: string) => (d ? d.split('-').reverse().join('/') : '—');
const n = (v: number) => v.toLocaleString('en-US');

/** Nội dung đã sửa (để lưu lịch sử). */
const diffOf = (a: Receivable, b: Receivable) => {
  const f: [string, (r: Receivable) => string][] = [
    ['Mã dự án', (r) => r.projectCode],
    ['Nội dung', (r) => r.content],
    ['Ngày hóa đơn', (r) => dmy(r.invoiceDate)],
    ['Dự thu', (r) => (r.forecast ? 'Có' : 'Không')],
    ['Số hóa đơn', (r) => r.invoiceNo],
    ['Loại tiền', (r) => r.currency],
    ['Số tiền nguyên tệ', (r) => n(r.amountFx)],
    ['Tỷ giá', (r) => n(r.rate)],
    ['Thuế', (r) => vatLabel(r.vat)],
    ['Hạn thanh toán', (r) => dmy(r.dueDate)],
    ['Ghi chú', (r) => r.note || ''],
  ];
  return f.filter(([, g]) => g(a) !== g(b)).map(([k, g]) => `${k}: ${g(a) || '—'} → ${g(b) || '—'}`);
};

export const ReceivableProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { ledger, projects, syncReceivableLines } = useBusinessProjects();
  // Dữ liệu mẫu: lấy từ sổ Doanh thu + Dòng tiền thu mẫu nạp sẵn (chỉ lần đầu); từ đó Công nợ là nguồn của cả 2 sổ.
  const [items, setItems] = useState<Receivable[]>(() =>
    seedRemindDemo(seedPayments(seedFrom(ledger.revenue.filter((e) => !e.source), projects), ledger.cashIn.filter((e) => !e.source), projects)),
  );
  const firstSync = useRef(true);
  // Mỗi lần công nợ thay đổi (tạo / sửa / xoá / import / Dự thu) ⇒ đồng bộ dòng Doanh thu thực tế sang Báo cáo hiệu quả dự án.
  useEffect(() => {
    const proj = (r: Receivable) => matchProject(projects, r.projectCode);
    // Lần nạp đầu: dòng sổ mẫu đã chuyển thành công nợ / lần thu mẫu ⇒ bỏ dòng mẫu để không cộng trùng; sau đó giữ dòng kế toán import.
    const first = firstSync.current;
    firstSync.current = false;
    syncReceivableLines('revenue', items.filter((r) => !r.forecast && revenueOf(r) !== 0 && r.invoiceDate).map((r) => revenueLineOf(r, proj(r))), 'Kế toán công nợ', first);
    // Mỗi lần Thu tiền ⇒ 1 dòng Dòng tiền thu (kể cả công nợ Dự thu — tiền đã về thật)
    syncReceivableLines('cashIn', items.flatMap((r) => r.payments.filter((p) => p.amount && p.date).map((p) => cashLineOf(r, p, proj(r)))), 'Kế toán công nợ', first);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [items]);
  const [currencies, setCurrencies] = useState<CurrencyDef[]>(SEED_CURRENCIES);
  const addCurrency: Ctx['addCurrency'] = (c, by) => {
    const e = currencyError(c, currencies);
    if (e) return e;
    setCurrencies((xs) => [...xs, { ...c, name: c.name.trim(), by, at: new Date().toISOString() }]);
    return '';
  };
  const now = () => new Date().toISOString();
  const save: Ctx['save'] = (r, by) => {
    setItems((xs) => {
      const old = xs.find((x) => x.id === r.id);
      if (!old) return [{ ...r, payments: [], history: [{ at: now(), by, action: 'Tạo công nợ', detail: `Tạo công nợ ${r.forecast ? 'dự thu' : `hóa đơn ${r.invoiceNo}`} — doanh thu ${n(revenueOf(r))}, thuế ${vatLabel(r.vat)}, tổng cộng ${n(totalOf(r))} VNĐ` }] }, ...xs];
      const changes = diffOf(old, r);
      if (!changes.length) return xs;
      return xs.map((x) => (x.id === r.id ? { ...r, payments: old.payments, history: [...old.history, { at: now(), by, action: 'Sửa thông tin', detail: changes.join('; ') }] } : x));
    });
  };
  const collect: Ctx['collect'] = (id, p, by) => {
    const r = items.find((x) => x.id === id);
    if (!r) return;
    const pm: RecPayment = { ...p, id: `P-${Date.now()}`, by, at: now() };
    // Lần thu mới ⇒ effect đồng bộ thêm 1 dòng Dòng tiền thu ở Báo cáo hiệu quả dự án
    setItems((xs) => xs.map((x) => (x.id === id ? { ...x, payments: [...x.payments, pm], history: [...x.history, paidLog(pm)] } : x)));
  };
  const reschedule: Ctx['reschedule'] = (id, newDue, reason, by) =>
    setItems((xs) =>
      xs.map((x) =>
        x.id === id
          ? { ...x, dueDate: newDue, history: [...x.history, { at: now(), by, action: 'Điều chỉnh lịch thanh toán', detail: `Hạn thanh toán ${dmy(x.dueDate)} → ${dmy(newDue)}`, reason }] }
          : x,
      ),
    );
  const remove: Ctx['remove'] = (id) => setItems((xs) => xs.filter((x) => x.id !== id));
  const importMany: Ctx['importMany'] = (recs) => setItems((xs) => [...recs, ...xs]);

  // ---------- Nhắc công nợ ----------
  const [remind, saveRemind] = useState<RemindSettings>(DEFAULT_SETTINGS);
  const [mails, setMails] = useState<RemindMail[]>([]);
  const [viewer, setViewer] = useState<Viewer>(ACCOUNTANT);
  const sentKeys = React.useMemo(() => new Set(mails.flatMap((m) => m.keys)), [mails]);
  const sendMails: Ctx['sendMails'] = (plan, by) => {
    const ok = plan.filter((m) => !m.missingEmail && m.rows.length);
    if (!ok.length) return 0;
    const at = now();
    setMails((xs) => [...ok.map(({ missingEmail, ...m }, i) => ({ ...m, id: `RM-${Date.now()}-${i}`, at, by })), ...xs]);
    return ok.length;
  };
  // Tự động gửi theo lịch (giả lập job chạy hằng ngày): kiểm tra mỗi phút, quy tắc nào đã tới giờ gửi hôm nay thì gửi phần chưa gửi.
  const auto = useRef({ items, projects, remind, sentKeys });
  auto.current = { items, projects, remind, sentKeys };
  useEffect(() => {
    const tick = () => {
      const { items: xs, projects: ps, remind: s, sentKeys: sent } = auto.current;
      if (!s.autoSend) return;
      const d = new Date();
      const hm = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
      const today = todayIso();
      const plan = (['soon', 'due', 'overdue'] as const).filter((k) => s.rules[k].time <= hm).flatMap((k) => planDay(today, xs, ps, s, sent, k));
      const ok = plan.filter((m) => !m.missingEmail);
      if (!ok.length) return;
      const at = new Date().toISOString();
      setMails((ms) => {
        const have = new Set(ms.flatMap((m) => m.keys));
        const fresh = ok.filter((m) => m.keys.some((k) => !have.has(k)));
        return fresh.length ? [...fresh.map(({ missingEmail, ...m }, i) => ({ ...m, id: `RM-A-${Date.now()}-${i}`, at, by: 'Hệ thống (tự động theo lịch)' })), ...ms] : ms;
      });
    };
    const t0 = setTimeout(tick, 1500);
    const t = setInterval(tick, 60_000);
    return () => (clearTimeout(t0), clearInterval(t));
  }, []);
  const visible = React.useMemo(() => visibleFor(viewer, items, projects, remind), [viewer, items, projects, remind]);

  return (
    <C.Provider value={{ items, currencies, addCurrency, save, collect, reschedule, remove, importMany, remind, saveRemind, mails, sentKeys, sendMails, viewer, setViewer, visible }}>
      {children}
    </C.Provider>
  );
};

export const useReceivables = () => {
  const c = useContext(C);
  if (!c) throw new Error('useReceivables must be used inside ReceivableProvider');
  return c;
};
