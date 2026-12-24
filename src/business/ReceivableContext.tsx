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
import { DEFAULT_PERMS, NotifyMail, PermMatrix, canReschedule, canWrite, notifyPlan, notifyRowOf, visibleFor } from './receivablePermission';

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
/** Kiểm tra loại tiền mới: mã 1–12 chữ cái A–Z (khớp code), không trùng; tên bắt buộc; tỷ giá (nếu nhập) > 0. Trả lỗi đầu tiên hoặc "". */
export const currencyError = (c: { code: string; name: string; refRate?: number | null }, list: CurrencyDef[]) =>
  !/^[A-Z]{1,12}$/.test(c.code)
    ? 'Mã loại tiền gồm 1–12 chữ cái A–Z (VD: AUD, KRW, CNY).'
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
  action: 'Tạo công nợ' | 'Tạo từ sổ kế toán' | 'Cập nhật theo sổ kế toán' | 'Import dữ liệu cũ' | 'Sửa thông tin' | 'Thu tiền' | 'Điều chỉnh lịch thanh toán' | 'Huỷ lần thu' | 'Chuyển sang khó đòi' | 'Chuyển về phải thu';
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
  /**
   * Công nợ khó đòi (anh Nam 23/12/2026): chỉ là nhãn để tách danh sách sang tab "Công nợ khó đòi".
   * Biểu đồ, So sánh, email nhắc, Tổng quan, Báo cáo hiệu quả dự án vẫn lấy cả 2 tab.
   */
  badDebt?: boolean;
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
/**
 * Hạn ban đầu = hạn thanh toán trước lần đổi hạn đầu tiên (chưa đổi ⇒ chính là hạn đang áp dụng) — chỉ để hiển thị; quá hạn luôn tính theo hạn mới nhất.
 * Lấy từ lịch sử, dòng sớm nhất trong 2 loại:
 *  - "Điều chỉnh lịch thanh toán": "Hạn thanh toán dd/mm/yyyy → dd/mm/yyyy";
 *  - "Sửa thông tin" có đổi hạn: "…; Hạn thanh toán: dd/mm/yyyy → dd/mm/yyyy; …".
 */
export const originalDueOf = (r: Pick<Receivable, 'dueDate' | 'history'>) => {
  // Lần đổi hạn đầu tiên — bằng nút "Điều chỉnh lịch thanh toán" hoặc sửa Hạn thanh toán trong form (lịch sử "Sửa thông tin")
  for (const h of r.history) {
    const m =
      h.action === 'Điều chỉnh lịch thanh toán'
        ? h.detail.match(/(\d{2})\/(\d{2})\/(\d{4})/)
        : h.action === 'Sửa thông tin'
          ? h.detail.match(/Hạn thanh toán: (\d{2})\/(\d{2})\/(\d{4})/)
          : null;
    if (m) return `${m[3]}-${m[2]}-${m[1]}`;
  }
  return r.dueDate;
};
/**
 * Số lần đổi "Hạn thanh toán theo quy định": mỗi lần "Điều chỉnh lịch thanh toán" + mỗi lần "Sửa thông tin" có đổi Hạn thanh toán.
 * Dùng cho biểu đồ "Khoản đổi hạn thu từ 3 lần trở lên".
 */
export const dueChangesOf = (r: Pick<Receivable, 'history'>) =>
  r.history.filter((h) => h.action === 'Điều chỉnh lịch thanh toán' || (h.action === 'Sửa thông tin' && h.detail.includes('Hạn thanh toán:'))).length;
/** Giờ chốt số liệu hàng ngày (giờ Việt Nam). */
export const SNAPSHOT_HOUR = 23;
/**
 * Ngày bắt đầu chốt số liệu: Ngày chốt (tab Biểu đồ) / So sánh ngày (tab So sánh) chỉ chọn từ ngày này.
 * Giả lập = 90 ngày trước hôm nay; hệ thống thật = ngày tác vụ chốt 23:00 bắt đầu chạy (các ngày trước đó không có số liệu).
 */
export const snapshotStart = () => {
  const d = new Date();
  d.setDate(d.getDate() - 90);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
/** Thời điểm chốt số liệu của ngày (YYYY-MM-DD) — 23:00 giờ Việt Nam. */
export const snapshotCutoff = (day: string) => Date.parse(`${day}T${String(SNAPSHOT_HOUR).padStart(2, '0')}:00:00+07:00`);
const isoOfDmy = (v: string) => {
  const m = v.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
  return m ? `${m[3]}-${m[2]}-${m[1]}` : '';
};
const numOf = (v: string) => Number(v.replace(/,/g, '')) || 0;
/**
 * Công nợ như lúc chốt 23:00 ngày `day` (dựng lại từ lịch sử thay đổi):
 *  - công nợ tạo sau giờ chốt ⇒ null (chưa có);
 *  - chỉ giữ các lần thu đã ghi nhận trước giờ chốt;
 *  - các thay đổi sau giờ chốt được hoàn lại về giá trị cũ: Điều chỉnh lịch thanh toán, và trong "Sửa thông tin":
 *    Hạn thanh toán, Số hóa đơn, Dự thu, Ngày hóa đơn, Mã dự án, Nội dung, Loại tiền, Số tiền nguyên tệ, Tỷ giá, Thuế;
 *  - lịch sử chỉ còn các dòng trước giờ chốt (nên số lần đổi hạn cũng tính đến thời điểm đó).
 * Công nợ đã xoá được giữ lại kèm giờ xoá (ReceivableProvider) nên vẫn có trong số liệu chốt của các ngày trước khi xoá.
 * Hệ thống thật: tác vụ chạy 23:00 mỗi ngày lưu bảng chốt số liệu; ngày đã chốt chỉ đọc, không tính lại.
 */
export const snapshotOf = (r: Receivable, day: string): Receivable | null => {
  const cut = snapshotCutoff(day);
  const t = (s: string) => Date.parse(s);
  const created = r.history[0]?.at;
  if (created ? t(created) > cut : r.invoiceDate > day) return null;
  const x: Receivable = {
    ...r,
    payments: r.payments.filter((p) => (p.at ? t(p.at) <= cut : p.date <= day)),
    history: r.history.filter((h) => t(h.at) <= cut),
  };
  [...r.history]
    .filter((h) => t(h.at) > cut)
    .reverse()
    .forEach((h) => {
      if (h.action === 'Điều chỉnh lịch thanh toán') {
        const m = h.detail.match(/(\d{2}\/\d{2}\/\d{4})/);
        if (m) x.dueDate = isoOfDmy(m[1]) || x.dueDate;
        return;
      }
      if (h.action !== 'Sửa thông tin') return;
      h.detail.split('; ').forEach((part) => {
        const m = part.match(/^(.+?): (.*) → (.*)$/);
        if (!m) return;
        const old = m[2] === '—' ? '' : m[2];
        switch (m[1]) {
          case 'Hạn thanh toán':
            x.dueDate = isoOfDmy(old);
            break;
          case 'Ngày hóa đơn':
            x.invoiceDate = isoOfDmy(old) || x.invoiceDate;
            break;
          case 'Số hóa đơn':
            x.invoiceNo = old;
            break;
          case 'Dự thu':
            x.forecast = old === 'Có';
            break;
          case 'Mã dự án':
            x.projectCode = old || x.projectCode;
            break;
          case 'Nội dung':
            x.content = old;
            break;
          case 'Loại tiền':
            x.currency = (old || x.currency) as Currency;
            break;
          case 'Số tiền nguyên tệ':
            x.amountFx = numOf(old);
            break;
          case 'Tỷ giá':
            x.rate = numOf(old);
            break;
          case 'Thuế':
            x.vat = VAT_OPTIONS.find((o) => o.label === old)?.key || x.vat;
            break;
        }
      });
    });
  return x;
};
/** Dự thu (chưa xuất hóa đơn) đã qua hạn thanh toán đang áp dụng mà còn phải thu. */
export const isForecastOverdue = (r: Receivable, today = todayIso()) => !!r.forecast && !r.invoiceNo.trim() && !!r.dueDate && r.dueDate < today && remainingOf(r) > 0;
/** Đã điều chỉnh lịch thanh toán (hạn đang áp dụng khác hạn gốc). */
export const isRescheduled = (r: Pick<Receivable, 'dueDate' | 'history'>) => originalDueOf(r) !== r.dueDate;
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
 * Dữ liệu mẫu cho email nhắc công nợ: 3 công nợ mẫu còn nợ mới nhất được đặt lại hạn TT theo hôm nay
 * — đến hạn hôm nay, còn 5 ngày, còn 3 ngày (đổi hạn 08:00 hôm nay) — để email hôm nay có đủ Đến hạn / Sắp đến hạn
 * (Sắp đến hạn chỉ gửi 1 lần / hạn TT: ngày còn 5 ngày, hoặc lần gửi đầu sau khi đổi hạn; các công nợ cũ là Quá hạn).
 */
const seedRemindDemo = (recs: Receivable[]): Receivable[] => {
  const today = todayIso();
  const picks = recs
    .filter((r) => r.seed && remainingOf(r) > 0 && r.invoiceDate <= today)
    .sort((a, b) => b.dueDate.localeCompare(a.dueDate))
    .slice(0, 3);
  const shift = [0, 5, 3];
  return recs.map((r) => {
    const i = picks.indexOf(r);
    if (i < 0) return r;
    const due = addDays(today, shift[i]);
    // Công nợ "còn 3 ngày": đổi hạn 08:00 hôm nay (minh hoạ "Đã đổi hạn n lần" ở cột Hạn TT và email Sắp đến hạn gửi lại cho hạn mới)
    if (i === 2) {
      const orig = r.dueDate < today ? r.dueDate : addDays(today, -9);
      const d = (x: string) => x.split('-').reverse().join('/');
      return { ...r, dueDate: due, history: [...r.history, { at: `${today}T01:00:00.000Z`, by: 'Kế toán công nợ', action: 'Điều chỉnh lịch thanh toán' as const, detail: `Hạn thanh toán ${d(orig)} → ${d(due)}`, reason: 'Khách hàng xin lùi hạn (dữ liệu mẫu)' }] };
    }
    return { ...r, dueDate: due };
  });
};

/**
 * Dữ liệu mẫu cho tab Biểu đồ:
 *  - 5 công nợ đã quá hạn được ghi lịch sử đổi hạn thanh toán 3–4 lần (G1 ×2, G2, GPDV, BFSI) ⇒ biểu đồ "Khoản đổi hạn thu từ 3 lần trở lên";
 *  - 3 công nợ Dự thu chưa xuất hóa đơn đã qua hạn (G1, G2, G4) ⇒ biểu đồ "Dự thu đến hạn chưa xuất hóa đơn".
 *    Công nợ Dự thu không sinh dòng Doanh thu thực tế và chưa có lần thu ⇒ số của Báo cáo hiệu quả dự án không đổi.
 */
const seedChartDemo = (recs: Receivable[]): Receivable[] => {
  const today = todayIso();
  const d = (x: string) => x.split('-').reverse().join('/');
  const REASONS = ['Khách hàng xin lùi hạn', 'Chờ khách hàng ký biên bản nghiệm thu', 'Khách hàng chờ giải ngân vốn', 'Bổ sung hồ sơ thanh toán theo yêu cầu khách hàng'];
  const used = new Set<string>();
  const pick = (div: string) => {
    const r = recs.find((x) => x.seed && !used.has(x.id) && x.division === div && remainingOf(x) > 0 && x.dueDate < today && !x.history.some((h) => h.action === 'Điều chỉnh lịch thanh toán'));
    if (r) used.add(r.id);
    return r;
  };
  const plan: [string, number][] = [
    ['G1', 4],
    ['G1', 3],
    ['G2', 3],
    ['GPDV', 3],
    ['BFSI', 4],
  ];
  const times = new Map<string, number>();
  plan.forEach(([div, k]) => {
    const r = pick(div);
    if (r) times.set(r.id, k);
  });
  const out = recs.map((r) => {
    const k = times.get(r.id);
    if (!k) return r;
    // Chuỗi hạn: hạn ban đầu = ngày hóa đơn + 7, lùi dần k lần (mỗi lần ghi trước hạn cũ 1 ngày), lần cuối = hạn hiện tại
    const orig = addDays(r.invoiceDate, 7);
    const step = Math.max(1, Math.floor(daysBetween(orig, r.dueDate) / k));
    const dueAt = (i: number) => (i >= k ? r.dueDate : addDays(orig, step * i));
    const logs: RecLog[] = Array.from({ length: k }, (_, i) => {
      const from = dueAt(i);
      const to = dueAt(i + 1);
      return { at: `${addDays(from, -1)}T09:00:00.000Z`, by: 'Kế toán công nợ', action: 'Điều chỉnh lịch thanh toán' as const, detail: `Hạn thanh toán ${d(from)} → ${d(to)}`, reason: `${REASONS[i % REASONS.length]} (dữ liệu mẫu)` };
    });
    return { ...r, history: [...r.history, ...logs] };
  });
  // Dự thu đã qua hạn, chưa xuất hóa đơn
  const fc: [string, number, number][] = [
    ['G1', 110_000_000, -15],
    ['G2', 36_000_000, -6],
    ['G4', 82_000_000, -21],
  ];
  const extra = fc.flatMap(([div, amount, late], i) => {
    const base = recs.find((x) => x.seed && x.division === div);
    if (!base) return [];
    const inv = addDays(today, late - 30);
    const r: Receivable = {
      id: `CN-M-DT-${i + 1}`,
      seed: true,
      forecast: true,
      division: div,
      projectCode: base.projectCode,
      projectName: base.projectName,
      content: `Dự thu nghiệm thu giai đoạn ${i + 2} — ${base.projectName}`,
      invoiceDate: inv,
      invoiceNo: '',
      currency: 'VND',
      amountFx: amount,
      rate: 1,
      vat: '10',
      dueDate: addDays(today, late),
      payments: [],
      history: [{ at: `${inv}T10:00:00.000Z`, by: SYS, action: 'Tạo công nợ', detail: `Dữ liệu mẫu — dự thu ${n(amount)} VNĐ, thuế 10%, chưa xuất hóa đơn` }],
    };
    return [r];
  });
  return [...extra, ...out];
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
  /** Ghi nhận 1 lần thu; trả số người nhận email Phát sinh khoản thu. */
  collect: (id: string, p: Omit<RecPayment, 'id' | 'at' | 'by'>, by: string) => number;
  /** Điều chỉnh hạn TT; trả số người nhận email Đã điều chỉnh lịch thanh toán. */
  reschedule: (id: string, newDue: string, reason: string, by: string) => number;
  remove: (id: string) => void;
  /** Chuyển công nợ sang tab Công nợ khó đòi (true) / về lại Công nợ phải thu (false); ghi lịch sử, không đổi số liệu. */
  setBadDebt: (id: string, bad: boolean, by: string) => void;
  /** Import dữ liệu cũ: thêm các công nợ đã kiểm tra (kèm lần thu = số Đã TT trong file). */
  importMany: (recs: Receivable[], by: string) => number;
  /** Ma trận quyền theo vai trò (xem theo dự án / xem toàn bộ / ghi / nhận email nhắc). */
  perms: PermMatrix;
  savePerms: (m: PermMatrix) => void;
  /** Người đang xem (giả lập tài khoản đăng nhập để thử phân quyền). */
  viewer: string;
  setViewer: (name: string) => void;
  /** Công nợ người đang xem được phép thấy. */
  visible: Receivable[];
  /** Người đang xem có quyền Ghi công nợ (không gồm điều chỉnh lịch TT). */
  writable: boolean;
  /** Người đang xem điều chỉnh được lịch TT của công nợ này (quyền Điều chỉnh lịch thanh toán + trong phạm vi xem). */
  reschedulable: (r: Receivable) => boolean;
  /**
   * Email thông báo đã "gửi" trong phiên (Đã điều chỉnh lịch TT, Phát sinh khoản thu), mới nhất trước.
   * @an-giao-dien CHỈ-PROTOTYPE: hộp thư giả lập để xem email gửi ngay — hệ thống thật gửi email, không có danh sách trên màn (D-17 g).
   */
  outbox: NotifyMail[];
  /**
   * Số liệu chốt lúc 23:00 ngày `day` (đã qua) — công nợ người đang xem được thấy.
   * Mỗi ngày chỉ dựng một lần rồi giữ nguyên (không thay đổi theo các thao tác sau đó, kể cả xoá công nợ).
   */
  snapshotAt: (day: string) => Receivable[];
};
const C = createContext<Ctx | null>(null);
/** Tài khoản mặc định khi mở prototype. */
export const DEFAULT_VIEWER = 'Kế toán công nợ';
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
    seedChartDemo(seedRemindDemo(seedPayments(seedFrom(ledger.revenue.filter((e) => !e.source), projects), ledger.cashIn.filter((e) => !e.source), projects))),
  );
  const firstSync = useRef(true);
  // Mỗi lần công nợ thay đổi (tạo / sửa / xoá / import / Dự thu) ⇒ đồng bộ dòng Doanh thu thực tế sang Báo cáo hiệu quả dự án.
  useEffect(() => {
    const proj = (r: Receivable) => matchProject(projects, r.projectCode);
    // Lần nạp đầu: dòng sổ mẫu đã chuyển thành công nợ / lần thu mẫu ⇒ bỏ dòng mẫu để không cộng trùng; sau đó giữ dòng kế toán import.
    const first = firstSync.current;
    firstSync.current = false;
    // Công nợ không có mã dự án ⇒ không đồng bộ (không sinh Doanh thu thực tế / Dòng tiền thu)
    syncReceivableLines('revenue', items.filter((r) => r.projectCode && !r.forecast && revenueOf(r) !== 0 && r.invoiceDate).map((r) => revenueLineOf(r, proj(r))), 'Kế toán công nợ', first);
    // Mỗi lần Thu tiền ⇒ 1 dòng Dòng tiền thu (kể cả công nợ Dự thu — tiền đã về thật)
    syncReceivableLines('cashIn', items.filter((r) => r.projectCode).flatMap((r) => r.payments.filter((p) => p.amount && p.date).map((p) => cashLineOf(r, p, proj(r)))), 'Kế toán công nợ', first);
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
      return xs.map((x) => (x.id === r.id ? { ...r, badDebt: old.badDebt, payments: old.payments, history: [...old.history, { at: now(), by, action: 'Sửa thông tin', detail: changes.join('; ') }] } : x));
    });
  };
  const collect: Ctx['collect'] = (id, p, by) => {
    const r = items.find((x) => x.id === id);
    if (!r) return 0;
    const pm: RecPayment = { ...p, id: `P-${Date.now()}`, by, at: now() };
    // Lần thu mới ⇒ effect đồng bộ thêm 1 dòng Dòng tiền thu ở Báo cáo hiệu quả dự án
    setItems((xs) => xs.map((x) => (x.id === id ? { ...x, payments: [...x.payments, pm], history: [...x.history, paidLog(pm)] } : x)));
    const after = { ...r, payments: [...r.payments, pm] };
    return notify('collected', [{ r: after, row: notifyRowOf(after, { payDate: pm.date, payAmount: creditOf(pm), payNote: pm.note, paid: paidOf(after) }) }], by);
  };
  const reschedule: Ctx['reschedule'] = (id, newDue, reason, by) => {
    const r = items.find((x) => x.id === id);
    if (!r) return 0;
    const log: RecLog = { at: now(), by, action: 'Điều chỉnh lịch thanh toán', detail: `Hạn thanh toán ${dmy(r.dueDate)} → ${dmy(newDue)}`, reason };
    setItems((xs) => xs.map((x) => (x.id === id ? { ...x, dueDate: newDue, history: [...x.history, log] } : x)));
    const after = { ...r, dueDate: newDue, history: [...r.history, log] };
    return notify('rescheduled', [{ r: after, row: notifyRowOf(after, { oldDue: r.dueDate, newDue, reason, dueChanges: dueChangesOf(after) }) }], by);
  };
  // Công nợ bị xoá vẫn được giữ lại (kèm giờ xoá) để số liệu đã chốt của các ngày trước không đổi
  const [removed, setRemoved] = useState<{ r: Receivable; at: string }[]>([]);
  const remove: Ctx['remove'] = (id) => {
    const r = items.find((x) => x.id === id);
    if (r) setRemoved((rs) => [...rs, { r, at: now() }]);
    setItems((xs) => xs.filter((x) => x.id !== id));
  };
  const setBadDebt: Ctx['setBadDebt'] = (id, bad, by) =>
    setItems((xs) =>
      xs.map((x) =>
        x.id === id && !!x.badDebt !== bad
          ? {
              ...x,
              badDebt: bad || undefined,
              history: [...x.history, { at: now(), by, action: bad ? 'Chuyển sang khó đòi' : 'Chuyển về phải thu', detail: `${bad ? 'Công nợ phải thu → Công nợ khó đòi' : 'Công nợ khó đòi → Công nợ phải thu'} · còn phải thu ${n(remainingOf(x))} VNĐ` }],
            }
          : x,
      ),
    );
  const importMany: Ctx['importMany'] = (recs, by) => {
    setItems((xs) => [...recs, ...xs]);
    // Mỗi dòng có Đã TT ⇒ 1 khoản thu; gộp 1 email / người nhận / lần import (🔶 D-27 d)
    const paidRows = recs.filter((r) => r.payments.length).map((r) => ({ r, row: notifyRowOf(r, { payDate: r.payments[0].date, payAmount: paidOf(r), paid: paidOf(r) }) }));
    return paidRows.length ? notify('collected', paidRows, by) : 0;
  };

  // ---------- Phân quyền (xem theo dự án, ghi, điều chỉnh lịch, nhận email) ----------
  const [perms, savePerms] = useState<PermMatrix>(DEFAULT_PERMS);
  const [viewer, setViewer] = useState(DEFAULT_VIEWER);
  const visible = React.useMemo(() => visibleFor(viewer, items, projects, perms), [viewer, items, projects, perms]);
  const writable = canWrite(viewer, projects, perms);
  const reschedulable = (r: Receivable) => canReschedule(viewer, r, projects, perms);

  // ---------- Email thông báo gửi ngay (giả lập) ----------
  const [outbox, setOutbox] = useState<NotifyMail[]>([]);
  /** Lập email thông báo theo phân quyền hiện tại, đưa vào hộp thư giả lập; trả số người nhận. */
  function notify(kind: 'rescheduled' | 'collected', recs: Parameters<typeof notifyPlan>[1], by: string) {
    const mails = notifyPlan(kind, recs, projects, perms, by, now());
    setOutbox((xs) => [...mails, ...xs]);
    return mails.length;
  }

  // ---------- Số liệu chốt 23:00 hàng ngày ----------
  // Giả lập bảng chốt số liệu: ngày đã qua giờ chốt được dựng 1 lần từ lịch sử (snapshotOf) rồi đóng băng trong phiên làm việc.
  const frozen = useRef(new Map<string, Receivable[]>());
  const snapshotAt: Ctx['snapshotAt'] = React.useCallback(
    (day: string) => {
      let snap = frozen.current.get(day);
      if (!snap) {
        const cut = snapshotCutoff(day);
        const alive = [...items, ...removed.filter((x) => Date.parse(x.at) > cut).map((x) => x.r)];
        snap = alive.map((r) => snapshotOf(r, day)).filter((r): r is Receivable => !!r);
        if (cut <= Date.now()) frozen.current.set(day, snap);
      }
      return visibleFor(viewer, snap, projects, perms);
    },
    [items, removed, viewer, projects, perms],
  );

  return <C.Provider value={{ items, currencies, addCurrency, save, collect, reschedule, remove, setBadDebt, importMany, perms, savePerms, viewer, setViewer, visible, writable, reschedulable, outbox, snapshotAt }}>{children}</C.Provider>;
};

export const useReceivables = () => {
  const c = useContext(C);
  if (!c) throw new Error('useReceivables must be used inside ReceivableProvider');
  return c;
};
