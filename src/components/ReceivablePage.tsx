/**
 * ReceivablePage — "Công nợ phải thu" (module Quản trị dự án & Tài chính), dựng theo file mẫu To Nam 2.xlsx (sheet "Phải thu").
 *
 * 2 màn:
 *  1. Tổng hợp công nợ (mở từ menu): bảng đúng các cột của file Excel — Khối · Mã dự án · Tên dự án · Nội dung · Ngày hóa đơn
 *     · Số hóa đơn · Loại tiền · Số tiền nguyên tệ · Tỷ giá · Doanh thu · Thuế · Tiền thuế · Tổng cộng · Đã TT · Còn phải TT · Hạn thanh toán theo quy định
 *     · Ngày thanh toán thực tế · Số ngày chậm so với quy định · Ghi chú; dòng Tổng; phễu lọc từng cột; tìm kiếm; Xuất Excel;
 *     Import dữ liệu cũ từ Excel (ReceivableImportModal).
 *     Số ngày chậm = Ngày TT thực tế − Hạn TT; chưa thu đủ ⇒ đếm đến hôm nay (bộ đếm tăng mỗi ngày, đỏ khi quá hạn; chưa đến hạn ⇒ "còn n ngày").
 *     Mỗi dòng: [Thu tiền] [Điều chỉnh lịch thanh toán]; bấm dòng ⇒ chi tiết.
 *  Phân quyền (07/12/2026): Giám đốc khối / AM / Sale (Giám đốc kinh doanh) của dự án nào thì xem công nợ dự án đó; Kế toán / CFO, Tài chính, BOD xem toàn bộ;
 *     chỉ người có quyền Ghi mới thấy nút tạo / sửa / thu tiền. Email nhắc công nợ (Sắp đến hạn / Đến hạn / Quá hạn) cấp theo quyền — màn Phân quyền (ReceivablePermissionPage).
 *  Tab Công nợ khó đòi (anh Nam 23/12/2026): cùng màn với tab Công nợ phải thu, chỉ khác danh sách (badDebt). Nút "Khó đòi" / "Về phải thu" ở mỗi dòng chuyển qua lại, có hỏi lại.
 *     Biểu đồ, So sánh và các báo cáo vẫn lấy cả 2 tab.
 *  2. Tạo công nợ / Chi tiết công nợ: nhập Mã dự án ⇒ tự lấy Tên dự án, Khối, Khách hàng, AM, Giám đốc khối (Danh sách dự án); Doanh thu = nguyên tệ × tỷ giá
 *     (VND ⇒ tỷ giá 1); Thuế: Không chịu thuế / 0% / 8% / 10%; Tổng cộng = Doanh thu + Tiền thuế (số khách phải trả, Còn phải TT tính theo số này). Chi tiết có danh sách các lần thu và lịch sử (tạo, sửa, thu tiền, điều chỉnh lịch TT kèm lý do).
 * ĐVT: VNĐ. Dữ liệu mẫu giả lập.
 */
import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as XLSX from 'xlsx';
import { AlertCircle, ArrowLeft, ArrowRight, ArrowRightLeft, BarChart3, BellRing, BookOpen, CalendarClock, CheckCircle2, Copy, Download, Eye, FileText, ShieldCheck, HandCoins, History, Pencil, Plus, Save, Search, Trash2, Upload, Wallet, X } from 'lucide-react';
import { useBusinessProjects } from '../business/BusinessProjectContext';
import {
  Currency,
  CurrencyDef,
  currencyError,
  Receivable,
  actualPayDate,
  revenueOf,
  sourceOf,
  taxOf,
  totalOf,
  VAT_OPTIONS,
  VatRate,
  vatLabel,
  lateInfo,
  originalDueOf,
  daysBetween,
  dueChangesOf,
  creditOf,
  paidOf,
  remainingOf,
  stateOf,
  todayIso,
  useReceivables,
} from '../business/ReceivableContext';
import { ColumnFilterBar, useColumnFilters } from './erp/ColumnFilter';
import { SearchSelect } from './erp/SearchSelect';
import { ReceivableImportModal } from './ReceivableImportModal';
import { MAIL_CLS, PermissionScreen, ViewerSelect } from './ReceivablePermissionPage';
import { MAIL_KINDS, MAIL_LABEL, MAIL_PERM, ROLE_SHORT, hasReschedule, remindStateOf, rolesOf, seesAll } from '../business/receivablePermission';
import { Btn, ErpPage, ErpTitleBar, FolderTabs, FormRow, KpiBox, Panel, Tag, erp } from './erp/Erp';
import { ChartPick, ReceivableCharts } from './ReceivableCharts';
import { ReceivableCompare } from './ReceivableCompare';

import { PagedRows } from './erp/Paging';
import { MobileCardList, MobileFilters, TotalLine, useIsMobile } from './erp/Mobile';
const USER = 'Kế toán công nợ';
/** Menu / đường dẫn ghi "Công nợ phải thu - dự thu"; tên màn vẫn là "Công nợ phải thu" (D-19). */
const CRUMBS = ['Quản trị dự án & Tài chính', 'Công nợ phải thu - dự thu'];
/** Cột ghim bên phải: viền + bóng bên trái để tách khỏi phần cuộn. */
const PIN_SHADOW = 'shadow-[-4px_0_6px_-2px_rgba(15,23,42,0.12)]';
const fmt = (v: number) => Math.round(v || 0).toLocaleString('en-US');
const fmtRate = (v: number) => (v || 0).toLocaleString('en-US', { maximumFractionDigits: 2 });
/** Số tiền nguyên tệ: VND số nguyên; ngoại tệ tối đa 2 chữ số thập phân, không bắt buộc (vd 483.75, 17,387.5, 1,000). */
const fmtFx = (v: number, c: Currency) => (c === 'VND' ? fmt(v) : (v || 0).toLocaleString('en-US', { maximumFractionDigits: 2 }));
/** Làm tròn số tiền nguyên tệ: VND tới đồng, ngoại tệ tới 2 chữ số thập phân. */
const roundFx = (v: number, c: Currency) => (c === 'VND' ? Math.round(v) : Math.round(v * 100) / 100);
const dmy = (d: string) => (d ? d.split('-').reverse().join('/') : '');
/** Tên gọi công nợ: "hóa đơn 0000214" · dự thu / chưa có số HĐ ⇒ theo mã dự án + ngày. */
const invName = (r: Pick<Receivable, 'invoiceNo' | 'forecast' | 'projectCode' | 'invoiceDate'>) =>
  r.invoiceNo ? `hóa đơn ${r.invoiceNo}` : `${r.forecast ? 'dự thu' : 'công nợ'} ${r.projectCode || '(không có mã dự án)'} · ${dmy(r.invoiceDate)}`;
const dt = (iso: string) => {
  const d = new Date(iso);
  const p = (x: number) => String(x).padStart(2, '0');
  return `${p(d.getDate())}/${p(d.getMonth() + 1)}/${d.getFullYear()} ${p(d.getHours())}:${p(d.getMinutes())}`;
};
/** "1,234,567.5" / "1.234.567" / "1234567" ⇒ số; rỗng / sai ⇒ null. */
const parseNum = (s: string): number | null => {
  const t = s.replace(/\s/g, '').replace(/,/g, '');
  if (!t) return null;
  const v = Number(t);
  return Number.isFinite(v) ? v : null;
};
const STATE_CLS: Record<string, string> = {
  'Đã thu đủ': 'bg-emerald-50 text-emerald-700 border-emerald-300',
  'Thu một phần': 'bg-amber-50 text-amber-800 border-amber-300',
  'Chưa thu': 'bg-slate-100 text-slate-600 border-slate-300',
};

type Flash = (msg: string, kind?: 'ok' | 'error') => void;

/** Ô "Số ngày chậm so với quy định" — bộ đếm: đã thu đủ ⇒ số cố định; chưa thu đủ ⇒ đếm đến hôm nay. */
const LateCell: React.FC<{ r: Receivable }> = ({ r }) => {
  const { days, settled } = lateInfo(r);
  if (settled)
    return (
      <span className={`font-semibold ${days > 0 ? 'text-rose-700' : 'text-emerald-700'}`} title={days > 0 ? `Thu đủ chậm ${days} ngày so với hạn` : days < 0 ? `Thu đủ sớm ${-days} ngày` : 'Thu đủ đúng hạn'}>
        {days}
      </span>
    );
  if (days > 0)
    return (
      <span className="inline-flex items-center gap-1 font-bold text-rose-700" title={`Chưa thu đủ, đã quá hạn ${days} ngày (đếm đến hôm nay)`}>
        <CalendarClock size={12} /> {days}
      </span>
    );
  return (
    <span className="text-slate-500 text-[11.5px]" title="Chưa đến hạn thanh toán">
      {days === 0 ? 'Đến hạn hôm nay' : `Còn ${-days} ngày`}
    </span>
  );
};

// ==========================================================================
// Popup dùng chung
// ==========================================================================
const Modal: React.FC<{ title: string; icon: React.ElementType; onClose: () => void; children: React.ReactNode; footer: React.ReactNode; width?: string }> = ({ title, icon: Icon, onClose, children, footer, width = 'max-w-lg' }) => (
  // Mobile: popup trải hết chiều ngang, nội dung cuộn trong popup
  <div className="fixed inset-0 z-[110] bg-slate-900/40 flex items-end sm:items-center justify-center p-0 sm:p-4" onMouseDown={onClose}>
    <div className={`bg-white rounded-t-[8px] sm:rounded-[4px] shadow-xl w-full ${width} border border-slate-300 max-h-[100dvh] sm:max-h-[calc(100dvh-2rem)] flex flex-col`} onMouseDown={(e) => e.stopPropagation()}>
      <div className="shrink-0 flex items-center justify-between px-4 h-10 bg-[#1e3a5f] text-white rounded-t-[8px] sm:rounded-t-[4px]">
        <h3 className="text-[13px] font-bold flex items-center gap-2 min-w-0 truncate">
          <Icon size={14} /> {title}
        </h3>
        <button onClick={onClose} className="text-white/80 hover:text-white">
          <X size={16} />
        </button>
      </div>
      <div className="p-3 sm:p-4 space-y-3 text-[12.5px] overflow-y-auto min-h-0">{children}</div>
      <div className="shrink-0 flex flex-wrap justify-end gap-2 px-4 py-2.5 border-t border-slate-200 bg-slate-50 rounded-b-[4px]">{footer}</div>
    </div>
  </div>
);

const InfoLine: React.FC<{ r: Receivable }> = ({ r }) => (
  <div className="grid grid-cols-[auto_1fr] sm:grid-cols-2 gap-x-3 sm:gap-x-4 gap-y-1 bg-slate-50 border border-slate-200 rounded-[3px] px-3 py-2 text-[12px]">
    <span className="text-slate-500">Hóa đơn</span>
    <span className="font-semibold">
      {r.invoiceNo || (r.forecast ? 'Dự thu' : 'Chưa có số HĐ')} · {dmy(r.invoiceDate)}
    </span>
    <span className="text-slate-500">Dự án</span>
    <span className="font-semibold truncate" title={r.projectName}>
      {r.projectCode ? `${r.projectCode} — ${r.projectName}` : 'Không có mã dự án'}
    </span>
    <span className="text-slate-500">Tổng cộng (gồm thuế)</span>
    <span className="font-semibold tabular-nums">
      {fmt(totalOf(r))} <span className="font-normal text-slate-500">= {fmt(revenueOf(r))} + thuế {vatLabel(r.vat)}</span>
    </span>
    <span className="text-slate-500">Đã TT / Còn phải TT</span>
    <span className="font-semibold tabular-nums">
      {fmt(paidOf(r))} / <span className="text-rose-700">{fmt(remainingOf(r))}</span>
    </span>
    <span className="text-slate-500">Hạn thanh toán</span>
    <span className="font-semibold">{dmy(r.dueDate)}</span>
  </div>
);

/** Ô số có đơn vị gắn bên phải (USD, VNĐ / USD…). */
const AddonInput: React.FC<{ value: string; onChange?: (v: string) => void; onBlur?: () => void; unit: string; testid?: string; placeholder?: string; readOnly?: boolean }> = ({ value, onChange, onBlur, unit, testid, placeholder, readOnly }) => (
  <span className={`flex h-8 items-stretch rounded-[3px] border border-slate-300 overflow-hidden ${readOnly ? 'bg-slate-100' : 'bg-white focus-within:border-[#1f5fa8] focus-within:ring-2 focus-within:ring-[#1f5fa8]/15'}`}>
    <input
      value={value}
      readOnly={readOnly}
      tabIndex={readOnly ? -1 : undefined}
      onChange={(e) => onChange?.(e.target.value)}
      onBlur={onBlur}
      placeholder={placeholder}
      className={`min-w-0 flex-1 bg-transparent px-2 text-right text-[13px] tabular-nums outline-none ${readOnly ? 'font-semibold text-slate-800 cursor-default' : 'text-slate-800'}`}
      data-testid={testid}
    />
    <span className="flex w-[88px] shrink-0 items-center justify-center border-l border-slate-300 bg-slate-50 px-2 text-[12px] font-semibold text-slate-500">{unit}</span>
  </span>
);

/** Popup "Thu tiền": ngày thu, loại tiền khách trả + số nguyên tệ × tỷ giá ngày thu = số VNĐ quy đổi (≤ còn phải TT), ghi chú. Thu nhiều lần.
 *  Thu đúng loại ngoại tệ của hóa đơn: trừ công nợ theo tỷ giá hóa đơn, phần lệch do tỷ giá ngày thu ghi là "Chênh lệch tỷ giá". */
const CollectModal: React.FC<{ r: Receivable; onClose: () => void; flash: Flash }> = ({ r, onClose, flash }) => {
  const { collect, currencies } = useReceivables();
  const rem = remainingOf(r);
  const r2 = (x: number) => Math.round(x * 100) / 100;
  const fx2 = (x: number) => x.toLocaleString('en-US', { maximumFractionDigits: 2 });
  /** Số tiền nguyên tệ ngoại tệ: tối đa 2 chữ số thập phân. */
  const fxA = (x: number) => x.toLocaleString('en-US', { maximumFractionDigits: 2 });
  const isSameFx = (c: Currency) => c !== 'VND' && c === r.currency && r.rate > 0;
  const remFxOf = (c: Currency) => (isSameFx(c) ? r2(rem / r.rate) : 0);
  const init = (c: Currency) => {
    if (c === 'VND') return { fx: fmt(rem), rate: '1' };
    const ref = currencies.find((x) => x.code === c)?.refRate || (isSameFx(c) ? r.rate : 0);
    return { fx: isSameFx(c) ? fxA(remFxOf(c)) : ref ? fxA(r2(rem / ref)) : '', rate: ref ? fx2(ref) : '' };
  };
  const [date, setDate] = useState(todayIso());
  const [cur, setCur] = useState<Currency>(r.currency || 'VND');
  const [fxS, setFxS] = useState(() => init(r.currency || 'VND').fx);
  const [rateS, setRateS] = useState(() => init(r.currency || 'VND').rate);
  const [note, setNote] = useState('');
  const isVnd = cur === 'VND';
  const same = isSameFx(cur);
  const remFx = remFxOf(cur);
  const fx = parseNum(fxS);
  const rate = isVnd ? 1 : parseNum(rateS);
  const vnd = fx != null && rate != null ? Math.round(fx * rate) : null;
  // Số trừ vào công nợ: cùng ngoại tệ hóa đơn ⇒ theo tỷ giá hóa đơn (thu hết nguyên tệ còn lại ⇒ tất toán đúng số còn phải TT).
  // Khác loại tiền: lệch vài đồng do làm tròn nguyên tệ (≤ 0.01 đơn vị) ⇒ coi như thu đủ.
  const credit = vnd == null || fx == null ? null : same ? (Math.abs(fx - remFx) < 0.005 ? rem : Math.round(fx * r.rate)) : !isVnd && Math.abs(vnd - rem) <= (rate || 0) * 0.01 ? rem : vnd;
  const fxDiff = vnd != null && credit != null ? vnd - credit : 0;
  const err = !date
    ? 'Nhập ngày thu.'
    : date < r.invoiceDate
      ? 'Ngày thu không được trước ngày hóa đơn.'
      : date > todayIso()
        ? 'Ngày thu không được sau hôm nay.'
        : fx == null || fx <= 0
          ? `Nhập số tiền thu${isVnd ? '' : ' (nguyên tệ)'} lớn hơn 0.`
          : !isVnd && (rate == null || rate <= 0)
            ? 'Nhập tỷ giá ngày thu lớn hơn 0.'
            : same && fx > remFx + 0.005
              ? `Số nguyên tệ thu không được vượt số nguyên tệ còn phải TT (${fxA(remFx)} ${cur}).`
              : credit! > rem
                ? `Số tiền quy đổi không được vượt số còn phải TT (${fmt(rem)} VNĐ).`
                : '';
  const pickCur = (c: Currency) => {
    const v = init(c);
    setCur(c);
    setFxS(v.fx);
    setRateS(v.rate);
  };
  const ok = () => {
    if (err) return flash(err, 'error');
    const sent = collect(r.id, { date, amount: vnd!, currency: cur, amountFx: isVnd ? undefined : fx!, rate: isVnd ? undefined : rate!, fxDiff: fxDiff || undefined, note: note.trim() || undefined }, USER);
    const after = rem - credit!;
    flash(`${after === 0 ? `Đã thu đủ ${invName(r)}` : `Đã thu ${isVnd ? '' : `${fxA(fx!)} ${cur} = `}${fmt(vnd!)} VNĐ — còn phải TT ${fmt(after)} VNĐ`} · đã ghi 1 dòng Dòng tiền thu vào Báo cáo hiệu quả dự án${sent ? ` · đã gửi email Phát sinh khoản thu tới ${sent} người` : ''}`);
    onClose();
  };
  return (
    <Modal
      title={`Thu tiền — ${invName(r)}`}
      icon={HandCoins}
      onClose={onClose}
      footer={
        <>
          <Btn onClick={onClose}>Huỷ</Btn>
          <Btn variant="success" icon={HandCoins} onClick={ok} disabled={!!err} data-testid="collect-ok">
            Ghi nhận thu tiền
          </Btn>
        </>
      }
    >
      <InfoLine r={r} />
      <FormRow label="Ngày thu" required>
        <input type="date" value={date} min={r.invoiceDate} max={todayIso()} onChange={(e) => setDate(e.target.value)} className={erp.inputFull} />
      </FormRow>
      <FormRow label="Loại tiền thu" required hint={r.currency !== cur ? `Hóa đơn ghi ${r.currency} — công nợ được trừ theo số VNĐ quy đổi.` : undefined}>
        <select value={cur} onChange={(e) => pickCur(e.target.value)} className={erp.inputFull} data-testid="collect-currency">
          {currencies.map((c) => (
            <option key={c.code} value={c.code}>
              {c.code} — {c.name}
            </option>
          ))}
        </select>
      </FormRow>
      {isVnd ? (
        <FormRow label="Số tiền thu" required hint="Mặc định = số còn phải TT; thu một phần thì sửa lại số tiền.">
          <AddonInput value={fxS} onChange={setFxS} onBlur={() => fx != null && setFxS(fmt(fx))} unit="VNĐ" testid="collect-fx" />
        </FormRow>
      ) : (
        <>
          <FormRow label="Số tiền nguyên tệ" required hint={same ? `Còn phải TT ${fxA(remFx)} ${cur}` : undefined}>
            <AddonInput value={fxS} onChange={setFxS} onBlur={() => fx != null && setFxS(isVnd ? fmt(fx) : fxA(fx))} unit={cur} testid="collect-fx" />
          </FormRow>
          <FormRow label="Tỷ giá ngày thu" required hint={same ? `Tỷ giá trên hóa đơn: ${fx2(r.rate)}` : undefined}>
            <AddonInput value={rateS} onChange={setRateS} onBlur={() => rate != null && setRateS(fx2(rate))} unit={`VNĐ / ${cur}`} testid="collect-rate" placeholder="VD: 26,100" />
          </FormRow>
          <FormRow label="Số tiền quy đổi" hint={fx != null && rate != null ? `= ${fxA(fx)} ${cur} × ${fx2(rate)}` : 'Tự tính = Số tiền nguyên tệ × Tỷ giá ngày thu'}>
            <AddonInput value={vnd != null ? fmt(vnd) : ''} unit="VNĐ" testid="collect-amount" readOnly />
          </FormRow>
        </>
      )}
      <FormRow label="Ghi chú / chứng từ">
        <input value={note} onChange={(e) => setNote(e.target.value)} placeholder="VD: UNC số 123 ngày …" className={erp.inputFull} />
      </FormRow>
      {!err && credit != null && (
        <p className="text-[12px] text-slate-600">
          {fxDiff !== 0 && (
            <>
              {same ? 'Trừ công nợ theo tỷ giá hóa đơn' : 'Trừ công nợ (làm tròn về số còn phải TT)'}: <b>{fmt(credit)}</b> · Chênh lệch tỷ giá{' '}
              <b className={fxDiff > 0 ? 'text-emerald-700' : 'text-rose-700'}>
                {fxDiff > 0 ? '+' : ''}
                {fmt(fxDiff)}
              </b>{' '}
              ({fxDiff > 0 ? 'lãi' : 'lỗ'} tỷ giá).{' '}
            </>
          )}
          Sau khi thu: Đã TT <b>{fmt(paidOf(r) + credit)}</b> · Còn phải TT <b className={rem - credit ? 'text-rose-700' : 'text-emerald-700'}>{fmt(rem - credit)}</b>
          {rem - credit === 0 && ' — hóa đơn chuyển "Đã thu đủ", Ngày thanh toán thực tế = ngày thu này.'}
          <span className="block mt-1 text-slate-500">
            Ghi nhận ⇒ tạo 1 dòng <b>Dòng tiền thu</b> {fmt(vnd!)} VNĐ ngày {dmy(date)} ở Báo cáo hiệu quả dự án (Thu thực tế tháng {date.slice(5, 7)}/{date.slice(0, 4)}).
          </span>
        </p>
      )}
      {err && (
        <p className="flex items-center gap-1 text-rose-600 font-semibold text-[12px]">
          <AlertCircle size={13} /> {err}
        </p>
      )}
    </Modal>
  );
};

/** Popup "Điều chỉnh lịch thanh toán": hạn mới + lý do (bắt buộc), lưu lịch sử. */
const RescheduleModal: React.FC<{ r: Receivable; onClose: () => void; flash: Flash }> = ({ r, onClose, flash }) => {
  const { reschedule, viewer } = useReceivables();
  const [due, setDue] = useState(r.dueDate);
  const [reason, setReason] = useState('');
  const err = !due ? 'Nhập hạn thanh toán mới.' : due === r.dueDate ? 'Hạn mới phải khác hạn hiện tại.' : due < r.invoiceDate ? 'Hạn thanh toán không được trước ngày hóa đơn.' : !reason.trim() ? 'Nhập lý do điều chỉnh.' : '';
  const ok = () => {
    if (err) return flash(err, 'error');
    const sent = reschedule(r.id, due, reason.trim(), viewer);
    flash(`Đã điều chỉnh hạn thanh toán ${invName(r)}: ${dmy(r.dueDate)} → ${dmy(due)}${sent ? ` · đã gửi email thông báo tới ${sent} người` : ''}`);
    onClose();
  };
  const count = r.history.filter((h) => h.action === 'Điều chỉnh lịch thanh toán').length;
  return (
    <Modal
      title={`Điều chỉnh lịch thanh toán — ${invName(r)}`}
      icon={CalendarClock}
      onClose={onClose}
      footer={
        <>
          <Btn onClick={onClose}>Huỷ</Btn>
          <Btn variant="primary" icon={Save} onClick={ok} disabled={!!err} data-testid="resched-ok">
            Lưu điều chỉnh
          </Btn>
        </>
      }
    >
      <InfoLine r={r} />
      <FormRow label="Hạn hiện tại">
        <span className="inline-block pt-1.5 font-semibold">
          {dmy(r.dueDate)} {count > 0 && <span className="text-slate-400 font-normal">· đã điều chỉnh {count} lần</span>}
        </span>
      </FormRow>
      <FormRow label="Hạn thanh toán mới" required>
        <input type="date" value={due} min={r.invoiceDate} onChange={(e) => setDue(e.target.value)} className={erp.inputFull} data-testid="resched-date" />
      </FormRow>
      <FormRow label="Lý do điều chỉnh" required>
        <textarea value={reason} onChange={(e) => setReason(e.target.value)} rows={3} placeholder="VD: Khách hàng đề nghị lùi hạn do chờ ký biên bản nghiệm thu" className={`${erp.inputFull} h-auto py-1.5`} data-testid="resched-reason" />
      </FormRow>
      {err && (
        <p className="flex items-center gap-1 text-rose-600 font-semibold text-[12px]">
          <AlertCircle size={13} /> {err}
        </p>
      )}
    </Modal>
  );
};

/** Hỏi lại trước khi chuyển công nợ giữa 2 tab Công nợ phải thu ⇄ Công nợ khó đòi. */
const BadDebtModal: React.FC<{ r: Receivable; onClose: () => void; flash: Flash }> = ({ r, onClose, flash }) => {
  const { setBadDebt } = useReceivables();
  const toBad = !r.badDebt;
  /** Chưa quá hạn (hạn từ hôm nay trở đi): chỉ cảnh báo, vẫn cho chuyển. */
  const notDue = toBad && !!r.dueDate && r.dueDate >= todayIso();
  const ok = () => {
    setBadDebt(r.id, toBad, USER);
    flash(`Đã chuyển ${invName(r)} ${toBad ? 'sang Công nợ khó đòi' : 'về Công nợ phải thu'}`);
    onClose();
  };
  return (
    <Modal
      title={toBad ? 'Chuyển sang Công nợ khó đòi' : 'Chuyển về Công nợ phải thu'}
      icon={toBad ? ArrowRight : ArrowLeft}
      onClose={onClose}
      footer={
        <>
          <Btn onClick={onClose}>Huỷ</Btn>
          <Btn variant="primary" icon={toBad ? ArrowRight : ArrowLeft} onClick={ok} data-testid="bad-ok">
            Xác nhận chuyển
          </Btn>
        </>
      }
    >
      <p>
        Chuyển <b>{invName(r)}</b> {toBad ? 'sang tab Công nợ khó đòi' : 'về tab Công nợ phải thu'}?
      </p>
      <InfoLine r={r} />
      {notDue && (
        <p className="flex items-start gap-1.5 px-2.5 py-1.5 rounded-[3px] border border-amber-300 bg-amber-50 text-amber-900" data-testid="bad-warn">
          <AlertCircle size={14} className="shrink-0 mt-0.5" /> Công nợ này chưa quá hạn thanh toán (hạn {dmy(r.dueDate)}). Bạn vẫn chuyển được nếu chắc chắn.
        </p>
      )}
      <p className="text-slate-500">Chỉ đổi chỗ trong danh sách. Biểu đồ, So sánh và báo cáo vẫn tính khoản này như cũ. Có thể chuyển lại bất cứ lúc nào.</p>
    </Modal>
  );
};

// ==========================================================================
// Màn 1 — Tổng hợp công nợ
// ==========================================================================
/** Dòng thông tin người xem + email nhắc trên bảng — đã ẩn (anh Nam 23/12/2026). */
const SHOW_INFO_ROWS: boolean = false;
type Dlg = { k: 'collect' | 'resched' | 'bad'; id: string } | { k: 'import'; id?: undefined } | null;

const SummaryScreen: React.FC<{ onCreate: (bad: boolean) => void; onOpen: (id: string) => void; onCopy: (id: string) => void; onPerm: () => void; flash: Flash }> = ({ onCreate, onOpen, onCopy, onPerm, flash }) => {
  // Phân quyền xem: GĐK / AM / Sale chỉ thấy công nợ dự án mình phụ trách; Kế toán / CFO, Tài chính, BOD thấy tất cả
  const { visible, items: everything, viewer, perms, writable, reschedulable } = useReceivables();
  /** Các tab: Công nợ phải thu (bảng tổng hợp) / Công nợ khó đòi / Biểu đồ / So sánh — nhớ tab đã chọn trên trình duyệt này. */
  type Tab = 'main' | 'bad' | 'chart' | 'compare';
  const [tab, setTabState] = useState<Tab>(() => {
    try {
      const t = localStorage.getItem('imis.receivable.tab');
      return t === 'bad' || t === 'chart' || t === 'compare' ? t : 'main';
    } catch {
      return 'main';
    }
  });
  const setTab = (t: Tab) => {
    setTabState(t);
    try {
      localStorage.setItem('imis.receivable.tab', t);
    } catch {
      /* trình duyệt chặn lưu ⇒ bỏ qua */
    }
  };
  // 2 tab danh sách dùng chung màn: chỉ khác tập công nợ. Biểu đồ / So sánh dùng `visible` (gồm cả 2 tab)
  const bad = tab === 'bad';
  const isList = tab === 'main' || bad;
  const items = useMemo(() => visible.filter((r) => !!r.badDebt === bad), [visible, bad]);
  const allItems = useMemo(() => everything.filter((r) => !!r.badDebt === bad), [everything, bad]);
  const { projects } = useBusinessProjects();
  const mobile = useIsMobile();
  /** Sale của dự án — trường "Giám đốc kinh doanh" ở Danh sách dự án. */
  const saleOf = useMemo(() => {
    const m = new Map(projects.filter((p) => p.masterCode).map((p) => [p.masterCode, p.businessDirector || '']));
    return (r: Receivable) => m.get(r.projectCode) || '';
  }, [projects]);
  /** AM của dự án — lấy theo mã dự án ở Danh sách dự án (luôn theo dữ liệu dự án hiện tại). */
  const amOf = useMemo(() => {
    const m = new Map(projects.filter((p) => p.masterCode).map((p) => [p.masterCode, (p.am || []).join(', ')]));
    return (r: Receivable) => m.get(r.projectCode) || '';
  }, [projects]);
  /** Giám đốc khối của dự án (trường "Giám đốc khối" ở Danh sách dự án). */
  const gdkOf = useMemo(() => {
    const m = new Map(projects.filter((p) => p.masterCode).map((p) => [p.masterCode, p.salesDirector || '']));
    return (r: Receivable) => m.get(r.projectCode) || '';
  }, [projects]);
  const [q, setQ] = useState('');
  // Bộ lọc phạm vi: Khối (Toàn công ty = tất cả) → Mã khách hàng → Mã dự án (lọc liên hoàn); 4 ô thông số nhanh tính theo phạm vi này
  const [fDiv, setFDiv] = useState('');
  const [fCust, setFCust] = useState('');
  const [fProj, setFProj] = useState('');
  /** Mã / tên khách hàng của công nợ: theo dự án ở Danh sách dự án; không khớp dự án ⇒ phần đầu của mã dự án. */
  const custOf = useMemo(() => {
    const m = new Map(projects.filter((p) => p.masterCode).map((p) => [p.masterCode, { code: p.customerCode || p.masterCode.split('.')[0], name: p.customerName || '' }]));
    return (r: Receivable) => m.get(r.projectCode) || { code: r.projectCode.split('.')[0] || '', name: '' };
  }, [projects]);
  const inDiv = (r: Receivable) => !fDiv || r.division === fDiv;
  const inCust = (r: Receivable) => !fCust || custOf(r).code === fCust;
  const divOpts = useMemo(() => [...new Set(items.map((r) => r.division).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'vi', { numeric: true })), [items]);
  const custOpts = useMemo(() => {
    const m = new Map<string, string>();
    items.filter(inDiv).forEach((r) => {
      const c = custOf(r);
      if (c.code && !m.get(c.code)) m.set(c.code, c.name);
    });
    return [...m].map(([code, name]) => ({ code, name })).sort((a, b) => a.code.localeCompare(b.code, 'vi', { numeric: true }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [items, fDiv, custOf]);
  const projOpts = useMemo(() => {
    const m = new Map<string, string>();
    items.filter((r) => inDiv(r) && inCust(r)).forEach((r) => r.projectCode && m.set(r.projectCode, r.projectName));
    return [...m].map(([code, name]) => ({ code, name })).sort((a, b) => a.code.localeCompare(b.code, 'vi', { numeric: true }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [items, fDiv, fCust, custOf]);
  const pickDiv = (v: string) => (setFDiv(v), setFCust(''), setFProj(''));
  // Đổi người xem ⇒ phạm vi cũ có thể không còn trong danh sách được xem: bỏ lọc
  useEffect(() => {
    if ((fDiv && !divOpts.includes(fDiv)) || (fCust && !custOpts.some((c) => c.code === fCust)) || (fProj && !projOpts.some((c) => c.code === fProj))) pickDiv('');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [divOpts, custOpts, projOpts]);
  const pickCust = (v: string) => (setFCust(v), setFProj(''));
  /** Tab danh sách đang / vừa xem — sang tab danh sách kia thì bỏ bộ lọc cũ (trừ khi đang lọc từ biểu đồ: giữ để xem đủ khoản ở cả 2 tab). */
  const lastList = useRef<'main' | 'bad'>(bad ? 'bad' : 'main');
  const pickTab = (t: Tab) => {
    if ((t === 'main' || t === 'bad') && t !== lastList.current) {
      lastList.current = t;
      if (!chartPick) (pickDiv(''), setQ(''), setKpi(''), colF.clear());
    }
    setTab(t);
  };
  /** Công nợ trong phạm vi đang chọn (Khối / KH / Dự án). */
  const scoped = useMemo(
    () => items.filter((r) => inDiv(r) && inCust(r) && (!fProj || r.projectCode === fProj)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [items, fDiv, fCust, fProj, custOf],
  );
  const scopeText = [fDiv ? `Khối ${fDiv}` : 'Toàn công ty', fCust && `KH ${fCust}`, fProj && `Dự án ${fProj}`].filter(Boolean).join(' · ');
  /** Lọc theo ô thông số nhanh: quá hạn / đến hạn trong 7 ngày / đến hạn hôm nay — đều theo Hạn TT theo quy định đang áp dụng. */
  const [kpi, setKpi] = useState<'' | 'orig' | 'week' | 'today'>('');
  const today = todayIso();
  const open = (r: Receivable) => remainingOf(r) > 0;
  /** Quá hạn theo hạn gốc: còn phải thu và "Hạn TT theo quy định" đã qua — đã đổi hạn thì lấy hạn mới nhất. */
  const isOrigOverdue = (r: Receivable) => open(r) && !!r.dueDate && r.dueDate < today;
  /** Đến hạn trong vòng 7 ngày: còn phải thu, hạn đang áp dụng từ hôm nay đến hôm nay + 6 (đủ 7 ngày, gồm hôm nay). */
  const isDueWeek = (r: Receivable) => open(r) && r.dueDate >= today && r.dueDate <= addDays(today, 6);
  const isDueToday = (r: Receivable) => open(r) && r.dueDate === today;
  const [dlg, setDlg] = useState<Dlg>(null);
  /** Lọc chuyển từ tab Biểu đồ (kích đúp vào biểu đồ): chỉ hiện đúng các công nợ của cột / miếng đã chọn. */
  const [chartPick, setChartPick] = useState<{ label: string; ids: Set<string> } | null>(null);
  const needle = q.trim().toLowerCase();
  const base = useMemo(
    () =>
      scoped
        .filter((r) => !needle || [r.division, r.projectCode, r.projectName, amOf(r), gdkOf(r), saleOf(r), r.content, r.invoiceNo, r.note || ''].some((v) => v.toLowerCase().includes(needle)))
        .filter((r) => (kpi === 'orig' ? isOrigOverdue(r) : kpi === 'week' ? isDueWeek(r) : kpi === 'today' ? isDueToday(r) : true))
        .filter((r) => !chartPick || chartPick.ids.has(r.id))
        .sort((a, b) => b.invoiceDate.localeCompare(a.invoiceDate) || b.invoiceNo.localeCompare(a.invoiceNo)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [scoped, needle, kpi, chartPick, amOf, gdkOf, saleOf],
  );
  const getters = useMemo(
    () => ({
      division: (r: Receivable) => r.division,
      code: (r: Receivable) => r.projectCode,
      name: (r: Receivable) => r.projectName,
      am: (r: Receivable) => (projects.find((p) => p.masterCode === r.projectCode)?.am || []),
      gdk: (r: Receivable) => projects.find((p) => p.masterCode === r.projectCode)?.salesDirector || '',
      sale: (r: Receivable) => projects.find((p) => p.masterCode === r.projectCode)?.businessDirector || '',
      invoiceDate: (r: Receivable) => dmy(r.invoiceDate),
      // Lọc được cả theo nhóm (Có số HĐ / Dự thu / Chưa có số HĐ) lẫn từng số hóa đơn
      invType: (r: Receivable) => (r.invoiceNo ? ['Có số HĐ', r.invoiceNo] : r.forecast ? 'Dự thu' : 'Chưa có số HĐ'),
      currency: (r: Receivable) => r.currency,
      vat: (r: Receivable) => vatLabel(r.vat),
      due: (r: Receivable) => dmy(r.dueDate),
      state: (r: Receivable) => stateOf(r),
      source: (r: Receivable) => sourceOf(r),
      // Mọi cột đều có phễu lọc (anh Nam 23/12/2026) — giá trị đúng như hiển thị trên bảng
      content: (r: Receivable) => r.content,
      fx: (r: Receivable) => fmtFx(r.amountFx, r.currency),
      rate: (r: Receivable) => fmtRate(r.rate),
      rev: (r: Receivable) => fmt(revenueOf(r)),
      tax: (r: Receivable) => fmt(taxOf(r)),
      total: (r: Receivable) => fmt(totalOf(r)),
      paid: (r: Receivable) => fmt(paidOf(r)),
      rem: (r: Receivable) => fmt(remainingOf(r)),
      payDate: (r: Receivable) => dmy(actualPayDate(r)),
      late: (r: Receivable) => {
        const { days, settled } = lateInfo(r);
        return settled || days > 0 ? String(days) : days === 0 ? 'Đến hạn hôm nay' : `Còn ${-days} ngày`;
      },
      note: (r: Receivable) => r.note || '',
    }),
    [projects],
  );
  const LABEL: Record<string, string> = { division: 'Khối', code: 'Mã dự án', name: 'Tên dự án', am: 'AM', gdk: 'Giám đốc khối', sale: 'Sale (GĐ kinh doanh)', invoiceDate: 'Ngày hóa đơn', invType: 'Số hóa đơn', currency: 'Loại tiền', vat: 'Thuế', due: 'Hạn TT', state: 'Trạng thái', source: 'Nguồn', content: 'Nội dung', fx: 'Số tiền nguyên tệ', rate: 'Tỷ giá', rev: 'Doanh thu', tax: 'Tiền thuế', total: 'Tổng cộng', paid: 'Đã TT', rem: 'Còn phải TT', payDate: 'Ngày TT thực tế', late: 'Số ngày chậm', note: 'Ghi chú' };
  const colF = useColumnFilters<Receivable>(base, getters);
  const rows = colF.rows;
  const sum = (f: (r: Receivable) => number) => rows.reduce((s, r) => s + f(r), 0);
  const tot = { rev: sum(revenueOf), tax: sum(taxOf), vnd: sum(totalOf), paid: sum(paidOf), rem: sum(remainingOf) };
  // 4 thông số nhanh — tính theo phạm vi Khối / KH / Dự án đang chọn (không đổi theo ô tìm / phễu lọc cột)
  const remSum = (xs: Receivable[]) => xs.reduce((s, r) => s + remainingOf(r), 0);
  const openAll = scoped.filter(open);
  const origOver = scoped.filter(isOrigOverdue);
  const dueWeek = scoped.filter(isDueWeek);
  const dueToday = scoped.filter(isDueToday);
  const origMaxLate = origOver.reduce((m, r) => Math.max(m, daysBetween(r.dueDate, today)), 0);
  const origResched = origOver.filter((r) => dueChangesOf(r) > 0).length;
  const cur = dlg && visible.find((r) => r.id === dlg.id);
  /** Số khoản còn nợ của tab kia trong cùng phạm vi lọc — ghi ở ô Tổng số dư để đối chiếu với Biểu đồ / báo cáo (gồm cả 2 tab). */
  const otherOpen = visible.filter((r) => !!r.badDebt !== bad && open(r) && inDiv(r) && inCust(r) && (!fProj || r.projectCode === fProj));

  const exportXlsx = () => {
    const head = ['Khối', 'Mã dự án', 'Tên dự án', 'AM', 'Giám đốc khối', 'Sale (GĐ kinh doanh)', 'Nội dung', 'Ngày hóa đơn', 'Số hóa đơn', 'Dự thu', 'Loại tiền', 'Số tiền nguyên tệ', 'Tỷ giá', 'Doanh thu', 'Thuế', 'Tiền thuế', 'Tổng cộng', 'Đã TT', 'Còn phải TT', 'Hạn thanh toán theo quy định', 'Ngày thanh toán thực tế', 'Số ngày chậm so với quy định', 'Ghi chú', 'Nguồn'];
    const body = rows.map((r) => {
      const l = lateInfo(r);
      return [r.division, r.projectCode, r.projectName, amOf(r), gdkOf(r), saleOf(r), r.content, dmy(r.invoiceDate), r.invoiceNo, r.forecast ? 'Có' : '', r.currency, r.amountFx, r.rate, revenueOf(r), vatLabel(r.vat), taxOf(r), totalOf(r), paidOf(r), remainingOf(r), dmy(r.dueDate), dmy(actualPayDate(r)), l.settled || l.days > 0 ? l.days : '', r.note || '', sourceOf(r)];
    });
    const ws = XLSX.utils.aoa_to_sheet([head, ...body, ['TỔNG', '', '', '', '', '', '', '', '', '', '', '', '', tot.rev, '', tot.tax, tot.vnd, tot.paid, tot.rem, '', '', '', '', '']]);
    ws['!cols'] = [6, 10, 30, 24, 20, 20, 34, 12, 12, 8, 16, 10, 16, 14, 14, 16, 16, 16, 14, 14, 12, 30, 18, 14, 40].map((w) => ({ wch: w }));
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, bad ? 'Khó đòi' : 'Phải thu');
    XLSX.writeFile(wb, `${bad ? 'Cong-no-kho-doi' : 'Cong-no-phai-thu'}_${todayIso()}.xlsx`);
    flash(`Đã xuất ${rows.length} dòng ra Excel`);
  };

  const scopeFilters = (
    <>
      <span className="flex items-center gap-1.5 text-slate-600 max-md:w-full">
        <span className="max-md:w-16 shrink-0">Khối</span>
        <SearchSelect value={fDiv} onChange={pickDiv} options={divOpts.map((d) => ({ value: d, label: d }))} allLabel="Toàn công ty" placeholder="Tìm khối…" className="w-36 max-md:flex-1" menuWidth={200} testId="rec-f-div" />
      </span>
      <span className="flex items-center gap-1.5 text-slate-600 max-md:w-full">
        <span className="max-md:w-16 shrink-0">Mã KH</span>
        <SearchSelect value={fCust} onChange={pickCust} options={custOpts.map((c) => ({ value: c.code, label: c.code, sub: c.name }))} allLabel={`Tất cả khách hàng (${custOpts.length})`} placeholder="Tìm mã / tên khách hàng…" className="w-52 max-md:flex-1" menuWidth={300} testId="rec-f-cust" />
      </span>
      <span className="flex items-center gap-1.5 text-slate-600 max-md:w-full">
        <span className="max-md:w-16 shrink-0">Mã dự án</span>
        <SearchSelect value={fProj} onChange={setFProj} options={projOpts.map((c) => ({ value: c.code, label: c.code, sub: c.name }))} allLabel={`Tất cả dự án (${projOpts.length})`} placeholder="Tìm mã / tên dự án…" className="w-60 max-md:flex-1" menuWidth={380} testId="rec-f-proj" />
      </span>
      {(fDiv || fCust || fProj || chartPick) && (
        <button type="button" className="text-[#1f5fa8] hover:underline" onClick={() => (pickDiv(''), setChartPick(null))} data-testid="rec-f-clear">
          Bỏ lọc
        </button>
      )}
    </>
  );
  const emptyText = bad && !items.length ? 'Chưa có công nợ khó đòi. Bấm "Khó đòi" ở một dòng của tab Công nợ phải thu để chuyển sang đây.' : 'Không có hóa đơn công nợ nào phù hợp.';
  const th = `${erp.th} border-t-0 align-middle`;
  const thF = (label: string, key: string, cls = '', title?: string) => (
    <th className={`${th} ${cls}`} title={title}>
      <span className="inline-flex items-center gap-1">
        {label}
        {colF.funnel(key, label)}
      </span>
    </th>
  );
  return (
    <>
      <ErpTitleBar
        crumbs={CRUMBS}
        title="Công nợ phải thu"
        actions={
          // Tab Biểu đồ / So sánh chỉ để xem số liệu ⇒ ẩn cụm nút Phân quyền, Import dữ liệu cũ, Xuất Excel, Tạo công nợ
          !isList ? undefined : (
          <>
            {/* Mobile: Phân quyền (ma trận quyền), Import, Xuất Excel chỉ dùng trên máy tính */}
            {!mobile && (
            <Btn icon={ShieldCheck} onClick={onPerm} title="Nhóm quyền Công nợ phải thu của màn Phân quyền: ai xem công nợ nào, ai nhận email nhắc" data-testid="rec-perm">
              Phân quyền
            </Btn>
            )}
            {writable && !mobile && (
              <Btn icon={Upload} onClick={() => setDlg({ k: 'import' })} data-testid="rec-import">
                Import dữ liệu cũ
              </Btn>
            )}
            {!mobile && (
            <Btn icon={Download} onClick={exportXlsx}>
              Xuất Excel
            </Btn>
            )}
            {writable && (
              <Btn variant="primary" icon={Plus} onClick={() => onCreate(bad)} data-testid="rec-create">
                Tạo công nợ
              </Btn>
            )}
          </>
          )
        }
      />
      <FolderTabs
        tabs={[
          { key: 'main', label: 'Công nợ phải thu', icon: Wallet },
          { key: 'bad', label: `Công nợ khó đòi (${visible.filter((r) => r.badDebt).length})`, icon: AlertCircle },
          { key: 'chart', label: 'Biểu đồ', icon: BarChart3 },
          { key: 'compare', label: 'So sánh', icon: ArrowRightLeft },
        ]}
        value={tab}
        onChange={pickTab}
      />
      {tab === 'compare' ? (
        <>
          <div className="flex flex-wrap items-center gap-2 px-3 py-2 bg-white border border-slate-300 rounded-[4px] text-[12px]">
            <span className="text-slate-500">So sánh số liệu đã chốt 23:00 của một ngày đã qua (không thay đổi) với số liệu hiện tại.</span>
            <span className="ml-auto flex items-center gap-3">
              <ViewerSelect />
              <span className="text-slate-500">{visible.length} công nợ được xem (gồm khó đòi)</span>
            </span>
          </div>
          <ReceivableCompare items={visible} />
        </>
      ) : tab === 'chart' ? (
        <>
          <div className="flex flex-wrap items-center gap-2 px-3 py-2 bg-white border border-slate-300 rounded-[4px] text-[12px]" data-testid="rec-chart-filters">
            <span className="text-slate-500">Mỗi biểu đồ có bộ lọc Khối / Dự án / Ngày chốt riêng ngay trên biểu đồ.</span>
            <span className="ml-auto flex items-center gap-3">
              <ViewerSelect />
              <span className="text-slate-500">{visible.length} công nợ được xem (gồm khó đòi)</span>
            </span>
          </div>
          <ReceivableCharts
            items={visible}
            custOf={custOf}
            onPick={(p: ChartPick) => {
              // Đưa phạm vi Khối / Dự án của biểu đồ sang bộ lọc, bỏ các lọc khác để thấy đủ các khoản đã chọn
              setFDiv(p.div);
              setFCust('');
              setFProj(p.proj);
              setKpi('');
              setQ('');
              setChartPick({ label: p.label, ids: new Set(p.ids) });
              // Toàn khoản khó đòi ⇒ mở tab khó đòi; có cả 2 loại ⇒ mở tab phải thu, nhãn lọc có đường dẫn sang tab kia
              const t = p.ids.length > 0 && p.ids.every((id) => visible.find((r) => r.id === id)?.badDebt) ? 'bad' : 'main';
              lastList.current = t;
              setTab(t);
            }}
          />
        </>
      ) : (
        <>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5" data-testid="rec-kpis">
            <KpiBox
              label={bad ? 'Tổng số dư khó đòi' : 'Tổng số dư phải thu'}
              value={fmt(remSum(openAll))}
              valueText={fmt(remSum(openAll))}
              tone={openAll.length ? 'neutral' : 'good'}
              badge={`${openAll.length} khoản`}
              sub={`${scopeText} · gồm thuế${!bad && otherOpen.length ? ` · chưa gồm ${otherOpen.length} khoản khó đòi (${fmt(remSum(otherOpen))})` : ''}`}
              onClick={kpi ? () => setKpi('') : undefined}
            />
            <KpiBox
              label="Quá hạn theo hạn gốc"
              value={<span className={origOver.length ? 'text-rose-700' : ''}>{fmt(remSum(origOver))}</span>}
              valueText={fmt(remSum(origOver))}
              tone={origOver.length ? 'bad' : 'good'}
              badge={`${origOver.length} khoản`}
              sub={origOver.length ? `Lâu nhất ${origMaxLate} ngày${origResched ? ` · ${origResched} khoản đã đổi hạn` : ''}` : 'Không có công nợ quá hạn gốc'}
              onClick={() => setKpi((v) => (v === 'orig' ? '' : 'orig'))}
              active={kpi === 'orig'}
            />
            <KpiBox
              label="Đến hạn trong vòng 7 ngày"
              value={<span className={dueWeek.length ? 'text-amber-700' : ''}>{fmt(remSum(dueWeek))}</span>}
              valueText={fmt(remSum(dueWeek))}
              tone={dueWeek.length ? 'bad' : 'good'}
              badge={`${dueWeek.length} khoản`}
              sub={dueWeek.length ? `Hạn TT từ ${dmy(today).slice(0, 5)} đến ${dmy(addDays(today, 6)).slice(0, 5)}` : 'Không có công nợ đến hạn trong 7 ngày'}
              onClick={() => setKpi((v) => (v === 'week' ? '' : 'week'))}
              active={kpi === 'week'}
            />
            <KpiBox
              label="Đến hạn hôm nay"
              value={<span className={dueToday.length ? 'text-amber-700' : ''}>{fmt(remSum(dueToday))}</span>}
              valueText={fmt(remSum(dueToday))}
              tone={dueToday.length ? 'bad' : 'good'}
              badge={`${dueToday.length} khoản`}
              sub={dueToday.length ? `Hạn TT ${dmy(today)}` : 'Không có công nợ đến hạn hôm nay'}
              onClick={() => setKpi((v) => (v === 'today' ? '' : 'today'))}
              active={kpi === 'today'}
            />
          </div>

          <Panel
            title={bad ? 'Tổng hợp công nợ khó đòi' : 'Tổng hợp công nợ phải thu'}
            icon={Wallet}
            noPad
            footer="Doanh thu = Số tiền nguyên tệ × Tỷ giá · Tiền thuế = Doanh thu × thuế suất · Tổng cộng = Doanh thu + Tiền thuế · Còn phải TT = Tổng cộng − Đã TT · Số ngày chậm = Ngày thanh toán thực tế − Hạn thanh toán theo quy định; chưa thu đủ ⇒ đếm đến hôm nay (đỏ = đang quá hạn, tăng mỗi ngày). Bấm 1 dòng để xem chi tiết. ĐVT: VNĐ."
          >
            <div className="flex flex-wrap items-center gap-2 px-3 py-2 border-b border-slate-200 text-[12px]">
              <span className="relative max-md:w-full">
                <Search size={13} className="absolute left-2 top-1/2 -translate-y-1/2 text-slate-400" />
                <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Tìm mã / tên dự án, nội dung, số hóa đơn…" className={`${erp.input} h-7 max-md:h-9 w-72 max-md:w-full pl-7`} />
              </span>
              <MobileFilters active={[fDiv, fCust, fProj].filter(Boolean).length}>{scopeFilters}</MobileFilters>
              {chartPick && (
                <span
                  className="inline-flex items-center gap-1.5 h-7 pl-2 pr-1 rounded-[3px] border border-amber-300 bg-amber-50 text-amber-900 max-w-[520px]"
                  title={chartPick.label}
                  data-testid="rec-chart-pick"
                >
                  <BarChart3 size={13} className="shrink-0" />
                  <span className="truncate">
                    Từ biểu đồ: <b>{chartPick.label}</b> ({chartPick.ids.size} khoản)
                  </span>
                  {visible.some((r) => !!r.badDebt !== bad && chartPick.ids.has(r.id)) && (
                    <button type="button" className="shrink-0 underline" onClick={() => pickTab(bad ? 'main' : 'bad')} data-testid="rec-chart-pick-other">
                      {visible.filter((r) => !!r.badDebt !== bad && chartPick.ids.has(r.id)).length} khoản ở tab {bad ? 'phải thu' : 'khó đòi'}
                    </button>
                  )}
                  <button type="button" className="px-1 text-amber-700 hover:text-rose-600" onClick={() => setChartPick(null)} title="Bỏ lọc từ biểu đồ" data-testid="rec-chart-pick-clear">
                    <X size={13} />
                  </button>
                </span>
              )}
              <span className="ml-auto flex items-center gap-3 max-md:w-full max-md:justify-between">
                <ViewerSelect />
                <span className="text-slate-500 whitespace-nowrap">{rows.length} hóa đơn</span>
              </span>
            </div>
            {/* @an-giao-dien KHỐI: 2 dòng "Đang xem với tư cách…" và "Email nhắc công nợ" trên bảng đã ẩn ở cả tab Công nợ phải thu và Công nợ khó đòi (anh Nam 23/12/2026). Hiện lại: SHOW_INFO_ROWS = true. */}
            {SHOW_INFO_ROWS && (
              <>
                <div className="flex items-center gap-2 px-3 py-1.5 border-b border-slate-200 bg-indigo-50/80 text-[11.5px] text-indigo-900" data-testid="rec-viewer-info">
                  <Eye size={13} className="shrink-0" />
                  <span>
                    Đang xem với tư cách <b>{viewer}</b> ({rolesOf(viewer, projects).map((r) => ROLE_SHORT[r]).join(', ') || 'chưa có vai trò'}) —{' '}
                    {seesAll(viewer, projects, perms) ? (
                      <>
                        xem toàn bộ <b>{items.length}</b> công nợ
                      </>
                    ) : (
                      <>
                        chỉ thấy <b>{items.length}</b>/{allItems.length} công nợ của <b>{new Set(items.map((r) => r.projectCode)).size}</b> dự án mình là Giám đốc khối, AM hoặc Sale (Giám đốc khối: cả khối mình)
                      </>
                    )}
                    {writable ? ' · có quyền ghi công nợ' : ' · chỉ xem'}
                    {hasReschedule(viewer, projects, perms) ? ' · được điều chỉnh lịch thanh toán công nợ mình thấy' : ''}.
                  </span>
                </div>
                {(() => {
                  const today = todayIso();
                  const mine = rolesOf(viewer, projects);
                  return (
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 px-3 py-1.5 border-b border-slate-200 bg-amber-50/60 text-[11.5px] text-slate-700" data-testid="rec-remind-info">
                      <BellRing size={13} className="shrink-0 text-amber-700" />
                      <span className="font-semibold">Email nhắc công nợ:</span>
                      {MAIL_KINDS.map((k) => (
                        <span key={k} className="inline-flex items-center gap-1">
                          <Tag cls={MAIL_CLS[k]}>{MAIL_LABEL[k]}</Tag> <b>{items.filter((r) => remindStateOf(r, today) === k).length}</b>
                          {!mine.some((r) => perms[r][MAIL_PERM[k]]) && <span className="text-slate-400">(không nhận email)</span>}
                        </span>
                      ))}
                      <span className="text-slate-500 max-md:hidden">· Sắp đến hạn = còn ≤ 5 ngày · Quá hạn nhắc Thứ 2, Thứ 5 · gửi 09:00 · người nhận theo</span>
                      <button type="button" className="text-[#1f5fa8] hover:underline max-md:hidden" onClick={onPerm} data-testid="rec-remind-open">
                        Phân quyền
                      </button>
                    </div>
                  );
                })()}
              </>
            )}
            {colF.active.length > 0 && (
              <ColumnFilterBar active={colF.active} filters={colF.filters} labelOf={(k) => LABEL[k] || k} onRemove={(k) => colF.set(k, [])} onClear={colF.clear} className="border-b border-slate-200" />
            )}
            {mobile ? (
              // Mobile: mỗi hóa đơn 1 thẻ — bấm thẻ mở chi tiết; Thu tiền / Điều chỉnh lịch TT ở chân thẻ
              <div className="p-2 bg-[#eef1f5]">
                <MobileCardList
                  rows={rows}
                  testId="rec-cards"
                  empty={emptyText}
                  total={
                    rows.length > 0 && (
                      <>
                        <div className="font-bold mb-1">TỔNG ({rows.length} hóa đơn)</div>
                        <TotalLine items={[{ label: 'Tổng cộng', value: fmt(tot.vnd) }, { label: 'Còn phải TT', value: <span className="text-rose-700">{fmt(tot.rem)}</span> }, { label: 'Đã TT', value: fmt(tot.paid) }, { label: 'Doanh thu', value: fmt(tot.rev) }]} />
                      </>
                    )
                  }
                  card={(r) => {
                    const rem = remainingOf(r);
                    const l = lateInfo(r);
                    const id = r.invoiceNo || r.id;
                    return {
                      key: r.id,
                      testId: `rec-card-${id}`,
                      accent: !l.settled && l.days > 0 ? 'red' : undefined,
                      onClick: () => onOpen(r.id),
                      title: r.projectName || r.content,
                      sub: (
                        <>
                          <span className={erp.code}>{r.projectCode || 'Không mã dự án'}</span> · {r.division} · HĐ {r.invoiceNo || (r.forecast ? 'Dự thu' : 'chưa có số')} · {dmy(r.invoiceDate)}
                        </>
                      ),
                      tags: <Tag cls={STATE_CLS[stateOf(r)]}>{stateOf(r)}</Tag>,
                      fields: [
                        { label: 'Tổng cộng', value: fmt(totalOf(r)), num: true, strong: true },
                        { label: 'Còn phải TT', value: <span className={rem ? 'text-rose-700' : 'text-slate-400'}>{fmt(rem)}</span>, num: true, strong: true },
                        { label: 'Đã TT', value: <span className="text-emerald-700">{fmt(paidOf(r))}</span>, num: true },
                        { label: 'Hạn TT', value: <>{dmy(r.dueDate)}{dueChangesOf(r) > 0 && <span className="text-[10.5px] text-slate-500"> · đổi hạn {dueChangesOf(r)} lần</span>}</> },
                        { label: l.settled ? 'Ngày chậm (đã thu đủ)' : 'Số ngày chậm', value: l.settled || l.days <= 0 ? <LateCell r={r} /> : <span className="font-bold text-rose-700">Quá hạn {l.days} ngày</span> },
                        ...(r.currency !== 'VND' ? [{ label: `Nguyên tệ (${r.currency})`, value: fmtFx(r.amountFx, r.currency), num: true }, { label: 'Tỷ giá', value: fmtRate(r.rate), num: true }] : []),
                        { label: 'Nội dung', value: r.content, wide: true },
                      ],
                      actions: writable || (reschedulable(r) && rem) ? (
                        <>
                          {writable && (
                            <Btn icon={Copy} onClick={() => onCopy(r.id)} data-testid={`m-copy-${id}`}>
                              Nhân bản
                            </Btn>
                          )}
                          {writable && (bad || rem > 0) && (
                            <Btn icon={bad ? ArrowLeft : ArrowRight} onClick={() => setDlg({ k: 'bad', id: r.id })} data-testid={`m-bad-${id}`}>
                              {bad ? 'Về phải thu' : 'Khó đòi'}
                            </Btn>
                          )}
                          {rem > 0 && (
                            <>
                              {reschedulable(r) && (
                                <Btn icon={CalendarClock} onClick={() => setDlg({ k: 'resched', id: r.id })} data-testid={`m-resched-${id}`}>
                                  Điều chỉnh lịch TT
                                </Btn>
                              )}
                              {writable && (
                                <Btn variant="success" icon={HandCoins} onClick={() => setDlg({ k: 'collect', id: r.id })} data-testid={`m-collect-${id}`}>
                                  Thu tiền
                                </Btn>
                              )}
                            </>
                          )}
                        </>
                      ) : undefined,
                    };
                  }}
                />
              </div>
            ) : (
            <div className="overflow-auto max-h-[calc(100vh-330px)]">
              <table className={erp.table} data-testid="rec-table">
                <thead className="sticky top-0 z-10">
                  <tr>
                    {thF('Khối', 'division', 'border-l-0 text-left')}
                    {thF('Mã dự án', 'code', 'text-left')}
                    {thF('Tên dự án', 'name', 'text-left')}
                    {thF('AM', 'am', 'text-left')}
                    {thF('Giám đốc khối', 'gdk', 'text-left')}
                    {thF('Sale (GĐ kinh doanh)', 'sale', 'text-left')}
                    {thF('Nội dung', 'content', 'text-left')}
                    {thF('Ngày hóa đơn', 'invoiceDate', 'text-center')}
                    {thF('Số hóa đơn', 'invType', 'text-center')}
                    {thF('Loại tiền', 'currency', 'text-center')}
                    {thF('Số tiền nguyên tệ', 'fx', 'text-right')}
                    {thF('Tỷ giá', 'rate', 'text-right')}
                    {thF('Doanh thu', 'rev', 'text-right')}
                    {thF('Thuế', 'vat', 'text-center')}
                    {thF('Tiền thuế', 'tax', 'text-right')}
                    {thF('Tổng cộng', 'total', 'text-right')}
                    {thF('Đã TT', 'paid', 'text-right')}
                    {thF('Còn phải TT', 'rem', 'text-right')}
                    {thF('Hạn TT theo quy định', 'due', 'text-center')}
                    {thF('Ngày TT thực tế', 'payDate', 'text-center')}
                    {thF('Số ngày chậm so với quy định', 'late', 'text-center', '= Ngày thanh toán thực tế − Hạn thanh toán; chưa thu đủ ⇒ đếm đến hôm nay')}
                    {thF('Ghi chú', 'note', 'text-left')}
                    {thF('Nguồn', 'source', 'text-left')}
                    {thF('Trạng thái', 'state', 'text-left')}
                    <th className={`${th} border-r-0 text-center sticky right-0 z-20 ${PIN_SHADOW}`}>Thao tác</th>
                  </tr>
                </thead>
                <tbody>
                  <PagedRows rows={rows} render={(r) => {
                    const rem = remainingOf(r);
                    const l = lateInfo(r);
                    return (
                      <tr key={r.id} className={`${erp.tr} group cursor-pointer ${!l.settled && l.days > 0 ? '!bg-rose-50/60 hover:!bg-rose-50' : ''}`} onClick={() => onOpen(r.id)} data-testid={`rec-row-${r.invoiceNo || r.id}`}>
                        <td className={`${erp.td} border-l-0 font-semibold`}>{r.division}</td>
                        <td className={`${erp.td} ${erp.code} whitespace-nowrap`}>{r.projectCode || <span className="text-slate-300">—</span>}</td>
                        <td className={`${erp.td} min-w-[180px]`}>{r.projectName}</td>
                        <td className={`${erp.td} min-w-[140px]`} data-testid={`am-${r.invoiceNo || r.id}`}>{amOf(r) || <span className="text-slate-300">—</span>}</td>
                        <td className={`${erp.td} min-w-[140px] whitespace-nowrap`} data-testid={`gdk-${r.invoiceNo || r.id}`}>{gdkOf(r) || <span className="text-slate-300">—</span>}</td>
                        <td className={`${erp.td} min-w-[140px] whitespace-nowrap`} data-testid={`sale-${r.invoiceNo || r.id}`}>{saleOf(r) || <span className="text-slate-300">—</span>}</td>
                        <td className={`${erp.td} min-w-[200px]`}>{r.content}</td>
                        <td className={`${erp.td} text-center whitespace-nowrap`}>{dmy(r.invoiceDate)}</td>
                        <td className={`${erp.td} text-center font-mono whitespace-nowrap`}>{r.invoiceNo || (r.forecast ? <Tag cls="bg-sky-50 text-sky-800 border-sky-300">Dự thu</Tag> : <Tag cls="bg-amber-50 text-amber-800 border-amber-300">Chưa có số HĐ</Tag>)}</td>
                        <td className={`${erp.td} text-center`}>{r.currency}</td>
                        <td className={`${erp.td} ${erp.num}`}>{fmtFx(r.amountFx, r.currency)}</td>
                        <td className={`${erp.td} ${erp.num}`}>{fmtRate(r.rate)}</td>
                        <td className={`${erp.td} ${erp.num}`}>{fmt(revenueOf(r))}</td>
                        <td className={`${erp.td} text-center whitespace-nowrap`}>{vatLabel(r.vat)}</td>
                        <td className={`${erp.td} ${erp.num}`}>{fmt(taxOf(r))}</td>
                        <td className={`${erp.td} ${erp.num} font-semibold`}>{fmt(totalOf(r))}</td>
                        <td className={`${erp.td} ${erp.num} text-emerald-700`}>{fmt(paidOf(r))}</td>
                        <td className={`${erp.td} ${erp.num} font-semibold ${rem ? 'text-rose-700' : 'text-slate-400'}`}>{fmt(rem)}</td>
                        <td className={`${erp.td} text-center whitespace-nowrap`}>
                          {dmy(r.dueDate)}
                          {dueChangesOf(r) > 0 && (
                            <span className="block text-[10.5px] text-slate-500" title={`Hạn ban đầu ${dmy(originalDueOf(r))} — quá hạn tính theo hạn mới nhất`}>
                              Đã đổi hạn {dueChangesOf(r)} lần
                            </span>
                          )}
                        </td>
                        <td className={`${erp.td} text-center whitespace-nowrap`}>{dmy(actualPayDate(r)) || <span className="text-slate-300">—</span>}</td>
                        <td className={`${erp.td} text-center whitespace-nowrap`} data-testid={`late-${r.invoiceNo || r.id}`}>
                          <LateCell r={r} />
                        </td>
                        <td className={`${erp.td} min-w-[160px] text-slate-600`}>{r.note || ''}</td>
                        <td className={`${erp.td} whitespace-nowrap text-slate-500`}>{sourceOf(r)}</td>
                        <td className={erp.td}>
                          <Tag cls={STATE_CLS[stateOf(r)]}>{stateOf(r)}</Tag>
                        </td>
                        <td
                          className={`${erp.td} border-r-0 whitespace-nowrap sticky right-0 z-[1] ${PIN_SHADOW} ${!l.settled && l.days > 0 ? 'bg-[#fef5f6]' : 'bg-white group-even:bg-[#f9fafb]'} group-hover:bg-[#eaf2fc]`}
                          onClick={(e) => e.stopPropagation()}
                        >
                          {!writable && !reschedulable(r) && <span className="text-slate-400 text-[11.5px]">Chỉ xem</span>}
                          <span className={writable || reschedulable(r) ? 'flex items-center gap-1' : 'hidden'}>
                            {writable && (
                              <Btn variant="success" icon={HandCoins} className="h-6 !px-2 text-[11.5px]" disabled={!rem} title={rem ? 'Ghi nhận tiền thu được' : 'Đã thu đủ'} onClick={() => setDlg({ k: 'collect', id: r.id })} data-testid={`collect-${r.invoiceNo || r.id}`}>
                                Thu tiền
                              </Btn>
                            )}
                            {reschedulable(r) && (
                              <Btn icon={CalendarClock} className="h-6 !px-2 text-[11.5px]" disabled={!rem} title={rem ? 'Điều chỉnh hạn thanh toán (bắt buộc lý do) — quyền Điều chỉnh lịch thanh toán' : 'Đã thu đủ'} onClick={() => setDlg({ k: 'resched', id: r.id })} data-testid={`resched-${r.invoiceNo || r.id}`}>
                                Điều chỉnh lịch TT
                              </Btn>
                            )}
                            {writable && (
                              <Btn icon={Copy} className="h-6 !px-2 text-[11.5px]" title="Nhân bản — mở màn Tạo công nợ điền sẵn dữ liệu của dòng này để sửa" onClick={() => onCopy(r.id)} aria-label="Nhân bản" data-testid={`copy-${r.invoiceNo || r.id}`} />
                            )}
                            {writable && (
                              <Btn
                                icon={bad ? ArrowLeft : ArrowRight}
                                className="h-6 !px-2 text-[11.5px]"
                                disabled={!bad && !rem}
                                title={bad ? 'Chuyển về Công nợ phải thu' : rem ? 'Chuyển sang Công nợ khó đòi' : 'Đã thu đủ'}
                                aria-label={bad ? 'Chuyển về Công nợ phải thu' : 'Chuyển sang Công nợ khó đòi'}
                                onClick={() => setDlg({ k: 'bad', id: r.id })}
                                data-testid={`bad-${r.invoiceNo || r.id}`}
                              >
                                {bad ? 'Về phải thu' : 'Khó đòi'}
                              </Btn>
                            )}
                          </span>
                        </td>
                      </tr>
                    );
                  }} />
                  {!rows.length && (
                    <tr>
                      <td colSpan={25} className={`${erp.td} border-x-0 py-8 text-center text-slate-400`}>
                        {emptyText}
                      </td>
                    </tr>
                  )}
                </tbody>
                {rows.length > 0 && (
                  <tfoot className="sticky bottom-0">
                    <tr className={erp.totalRow}>
                      <td colSpan={12} className={`${erp.td} border-l-0`}>
                        TỔNG ({rows.length} hóa đơn)
                      </td>
                      <td className={`${erp.td} ${erp.num}`}>{fmt(tot.rev)}</td>
                      <td className={erp.td} />
                      <td className={`${erp.td} ${erp.num}`}>{fmt(tot.tax)}</td>
                      <td className={`${erp.td} ${erp.num}`}>{fmt(tot.vnd)}</td>
                      <td className={`${erp.td} ${erp.num}`}>{fmt(tot.paid)}</td>
                      <td className={`${erp.td} ${erp.num}`}>{fmt(tot.rem)}</td>
                      <td colSpan={6} className={erp.td} />
                      <td className={`${erp.td} border-r-0 sticky right-0 z-[1] bg-[#fff6d6] ${PIN_SHADOW}`} />
                    </tr>
                  </tfoot>
                )}
              </table>
            </div>
            )}
          </Panel>
        </>
      )}
      {cur && dlg?.k === 'collect' && <CollectModal r={cur} onClose={() => setDlg(null)} flash={flash} />}
      {cur && dlg?.k === 'resched' && <RescheduleModal r={cur} onClose={() => setDlg(null)} flash={flash} />}
      {cur && dlg?.k === 'bad' && <BadDebtModal r={cur} onClose={() => setDlg(null)} flash={flash} />}
      {dlg?.k === 'import' && <ReceivableImportModal badDebt={bad} onClose={() => setDlg(null)} flash={flash} />}
    </>
  );
};

/** Popup "Thêm loại tiền tệ" (nút + cạnh ô Loại tiền): Mã (1–12 chữ cái, không trùng), Tên, Tỷ giá tham khảo (tuỳ chọn). */
const CurrencyModal: React.FC<{ onClose: () => void; onAdded: (c: CurrencyDef) => void; flash: Flash }> = ({ onClose, onAdded, flash }) => {
  const { currencies, addCurrency } = useReceivables();
  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  const [rate, setRate] = useState('');
  const [touched, setTouched] = useState(false);
  const refRate = rate.trim() ? parseNum(rate) : undefined;
  const c = { code: code.trim().toUpperCase(), name, refRate: refRate === null ? NaN : refRate };
  const err = currencyError(c, currencies);
  const ok = () => {
    setTouched(true);
    if (err) return flash(err, 'error');
    const def: CurrencyDef = { code: c.code, name: name.trim(), refRate: refRate ?? undefined };
    addCurrency(def, USER);
    flash(`Đã thêm loại tiền ${def.code} — ${def.name}`);
    onAdded(def);
  };
  return (
    <Modal
      title="Thêm loại tiền tệ"
      icon={Plus}
      onClose={onClose}
      footer={
        <>
          <Btn onClick={onClose}>Huỷ</Btn>
          <Btn variant="primary" icon={Save} onClick={ok} data-testid="cur-ok">
            Thêm vào danh mục
          </Btn>
        </>
      }
    >
      <FormRow label="Mã loại tiền" required hint="1–12 chữ cái A–Z, VD: AUD, KRW, CNY">
        <input value={code} maxLength={12} onChange={(e) => setCode(e.target.value.toUpperCase().replace(/[^A-Z]/g, ''))} placeholder="VD: AUD" className={`${erp.inputFull} font-mono uppercase`} data-testid="cur-code" autoFocus />
      </FormRow>
      <FormRow label="Tên loại tiền" required>
        <input value={name} onChange={(e) => setName(e.target.value)} placeholder="VD: Đô la Úc" className={erp.inputFull} data-testid="cur-name" />
      </FormRow>
      <FormRow label="Tỷ giá tham khảo" hint={`VNĐ / 1 ${c.code || 'đơn vị'} — điền sẵn khi chọn loại tiền, sửa được trên từng hóa đơn`}>
        <input value={rate} onChange={(e) => setRate(e.target.value)} onBlur={() => refRate != null && setRate(fmt(refRate))} placeholder="Không bắt buộc" className={`${erp.inputFull} text-right tabular-nums`} data-testid="cur-rate" />
      </FormRow>
      {touched && err && (
        <p className="flex items-center gap-1 text-rose-600 font-semibold text-[12px]">
          <AlertCircle size={13} /> {err}
        </p>
      )}
      <div>
        <p className="text-[11.5px] text-slate-500 mb-1">Danh mục hiện có ({currencies.length})</p>
        <div className="max-h-[150px] overflow-auto border border-slate-200 rounded-[3px]">
          <table className={erp.table}>
            <tbody>
              <PagedRows rows={currencies} render={(x) => (
                <tr key={x.code} className={erp.tr}>
                  <td className={`${erp.td} border-l-0 border-t-0 font-mono font-semibold w-16`}>{x.code}</td>
                  <td className={`${erp.td} border-t-0`}>{x.name}</td>
                  <td className={`${erp.td} border-t-0 border-r-0 ${erp.num} text-slate-500`}>{x.refRate ? fmt(x.refRate) : '—'}</td>
                </tr>
              )} />
            </tbody>
          </table>
        </div>
      </div>
    </Modal>
  );
};

// ==========================================================================
// Màn 2 — Tạo công nợ / Chi tiết công nợ
// ==========================================================================
type FormDraft = { projectCode: string; content: string; invoiceDate: string; invoiceNo: string; forecast: boolean; currency: Currency; amountFx: string; rate: string; vat: VatRate; dueDate: string; note: string };
const addDays = (d: string, n: number) => {
  const t = new Date(`${d}T00:00:00Z`);
  t.setUTCDate(t.getUTCDate() + n);
  return t.toISOString().slice(0, 10);
};
const toDraft = (r?: Receivable): FormDraft =>
  r
    ? { projectCode: r.projectCode, content: r.content, invoiceDate: r.invoiceDate, invoiceNo: r.invoiceNo, forecast: !!r.forecast, currency: r.currency, amountFx: fmtFx(r.amountFx, r.currency), rate: fmtRate(r.rate), vat: r.vat, dueDate: r.dueDate, note: r.note || '' }
    : { projectCode: '', content: '', invoiceDate: todayIso(), invoiceNo: '', forecast: false, currency: 'VND', amountFx: '', rate: '1', vat: '10', dueDate: addDays(todayIso(), 30), note: '' };

/** copyId: Nhân bản — màn Tạo công nợ điền sẵn dữ liệu của công nợ copyId (bỏ số hóa đơn vì không được trùng; không chép các lần thu, lịch sử). */
const FormScreen: React.FC<{ id?: string; copyId?: string; badDebt?: boolean; openReschedule?: boolean; onBack: () => void; flash: Flash }> = ({ id, copyId, badDebt, openReschedule, onBack, flash }) => {
  const { items, currencies, save, remove, writable, reschedulable } = useReceivables();
  const { projects } = useBusinessProjects();
  const mobile = useIsMobile();
  const r = id ? items.find((x) => x.id === id) : undefined;
  const [editing, setEditing] = useState(!r);
  const src = !id && copyId ? items.find((x) => x.id === copyId) : undefined;
  const [f, setF] = useState<FormDraft>(() => (src ? { ...toDraft(src), invoiceNo: '' } : toDraft(r)));
  const [touched, setTouched] = useState(false);
  // Mở từ nút "Điều chỉnh lịch thanh toán" trong email Quá hạn ⇒ mở sẵn popup (còn nợ + có quyền); không đủ điều kiện ⇒ báo lỗi, vẫn ở Chi tiết
  const [dlg, setDlg] = useState<'collect' | 'resched' | 'delete' | 'currency' | null>(() => (openReschedule && r && remainingOf(r) > 0 && reschedulable(r) ? 'resched' : null));
  useEffect(() => {
    if (!openReschedule) return;
    if (!r) flash('Công nợ không còn tồn tại hoặc anh/chị không có quyền xem.', 'error');
    else if (!reschedulable(r)) flash('Anh/chị không có quyền điều chỉnh lịch thanh toán công nợ này.', 'error');
    else if (!remainingOf(r)) flash('Công nợ đã thu đủ — không cần điều chỉnh lịch thanh toán.', 'error');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const codes = useMemo(
    () =>
      projects
        .filter((p) => p.masterCode)
        .map((p) => ({ code: p.masterCode, name: p.name, division: p.division, customer: p.customerName, am: (p.am || []).join(', '), gdk: p.salesDirector || '', sale: p.businessDirector || '' }))
        .sort((a, b) => a.code.localeCompare(b.code)),
    [projects],
  );
  const proj = codes.find((c) => c.code === f.projectCode.trim());
  const set = (patch: Partial<FormDraft>) => setF((d) => ({ ...d, ...patch }));
  /** Chọn loại tiền: VND ⇒ tỷ giá 1; loại khác ⇒ điền sẵn tỷ giá tham khảo của danh mục (sửa được). */
  const pickCurrency = (code: string) => {
    const def = currencies.find((c) => c.code === code);
    set({ currency: code, rate: code === 'VND' ? '1' : def?.refRate ? fmtRate(def.refRate) : '' });
  };
  const amountFx = parseNum(f.amountFx);
  const rate = f.currency === 'VND' ? 1 : parseNum(f.rate);
  // Doanh thu = nguyên tệ × tỷ giá; Tiền thuế = Doanh thu × thuế suất; Tổng cộng = Doanh thu + Tiền thuế.
  const calc = { amountFx: amountFx == null ? 0 : roundFx(amountFx, f.currency), rate: rate ?? 0, vat: f.vat };
  const revenue = revenueOf(calc);
  const tax = taxOf(calc);
  const vnd = totalOf(calc);
  const paid = r ? paidOf(r) : 0;
  const errs: Partial<Record<keyof FormDraft, string>> = {
    // Mã dự án không bắt buộc: để trống ⇒ công nợ không gắn dự án, không đồng bộ sang Báo cáo hiệu quả dự án
    // Công nợ đã có lần thu thì không được bỏ Mã dự án (Thu thực tế của dự án ở báo cáo sẽ giảm)
    projectCode: f.projectCode.trim()
      ? !proj
        ? 'Không tìm thấy mã dự án trong Danh sách dự án (để trống nếu công nợ không thuộc dự án nào).'
        : ''
      : r && r.projectCode && r.payments.length
        ? 'Công nợ đã có lần thu — không bỏ được Mã dự án. Muốn bỏ thì huỷ các lần thu trước.'
        : '',
    content: !f.content.trim() ? 'Nhập nội dung.' : '',
    invoiceDate: !f.invoiceDate ? 'Nhập ngày hóa đơn.' : '',
    invoiceNo: f.forecast ? '' : !f.invoiceNo.trim() ? 'Nhập số hóa đơn (hoặc tích Dự thu nếu chưa xuất hóa đơn).' : items.some((x) => x.id !== id && x.invoiceNo.trim().toLowerCase() === f.invoiceNo.trim().toLowerCase()) ? 'Số hóa đơn đã có trong danh sách công nợ.' : '',
    amountFx: amountFx == null || amountFx <= 0 ? 'Nhập số tiền nguyên tệ lớn hơn 0.' : vnd < paid ? `Tổng cộng không được nhỏ hơn số đã thu (${fmt(paid)}).` : '',
    rate: f.currency !== 'VND' && (rate == null || rate <= 0) ? 'Nhập tỷ giá lớn hơn 0.' : '',
    dueDate: !f.dueDate ? 'Nhập hạn thanh toán.' : f.invoiceDate && f.dueDate < f.invoiceDate ? 'Hạn thanh toán không được trước ngày hóa đơn.' : '',
  };
  const firstErr = Object.values(errs).find(Boolean) || '';
  const show = (k: keyof FormDraft) => (touched ? errs[k] : '');

  const doSave = (again: boolean) => {
    setTouched(true);
    if (firstErr) return flash(firstErr, 'error');
    const rec: Receivable = {
      id: r?.id || `CN-${Date.now()}`,
      imported: r?.imported,
      seed: r?.seed,
      // Tạo từ tab Công nợ khó đòi / nhân bản từ khoản khó đòi ⇒ khoản mới nằm ở tab khó đòi
      badDebt: (r ? r.badDebt : src ? src.badDebt : badDebt) || undefined,
      division: proj?.division || '',
      projectCode: proj?.code || '',
      projectName: proj?.name || '',
      content: f.content.trim(),
      invoiceDate: f.invoiceDate,
      invoiceNo: f.forecast ? '' : f.invoiceNo.trim(),
      forecast: f.forecast || undefined,
      currency: f.currency,
      amountFx: roundFx(amountFx!, f.currency),
      rate: rate!,
      vat: f.vat,
      // Hạn thanh toán của công nợ đã có chỉ đổi qua "Điều chỉnh lịch thanh toán" (có lý do).
      dueDate: r ? r.dueDate : f.dueDate,
      note: f.note.trim() || undefined,
      payments: r?.payments || [],
      history: r?.history || [],
    };
    save(rec, USER);
    flash(
      `${r ? `Đã lưu thay đổi ${invName(rec)}` : `Đã tạo ${invName(rec)} — tổng cộng ${fmt(vnd)} VNĐ`}${
        !rec.projectCode
          ? ' · không có mã dự án nên không đồng bộ sang Báo cáo hiệu quả dự án'
          : rec.forecast
            ? r && !r.forecast
              ? ' · đã bỏ dòng doanh thu khỏi Báo cáo hiệu quả dự án (Dự thu)'
              : ''
            : ' · đã đồng bộ Doanh thu thực tế sang Báo cáo hiệu quả dự án'
      }`,
    );
    if (again) {
      setF({ ...toDraft(), projectCode: f.projectCode, currency: f.currency, rate: f.rate, vat: f.vat });
      setTouched(false);
    } else if (r) setEditing(false);
    // Tạo mới: Lưu ⇒ lưu xong đóng màn tạo, về danh sách; Lưu và thêm mới ⇒ giữ màn, xoá trắng để nhập tiếp (anh Nam chốt 18/12/2026)
    else onBack();
  };

  const ro = !editing;
  const inp = (k: keyof FormDraft, extra = '') => `${erp.inputFull} ${show(k) ? '!border-rose-400 bg-rose-50/40' : ''} ${extra}`;
  const l = r ? lateInfo(r) : null;
  return (
    <>
      <ErpTitleBar
        crumbs={[...CRUMBS, r ? (r.invoiceNo ? `Hóa đơn ${r.invoiceNo}` : r.forecast ? 'Dự thu' : 'Hóa đơn (chưa có số)') : src ? 'Nhân bản công nợ' : badDebt ? 'Tạo công nợ khó đòi' : 'Tạo công nợ']}
        title={r ? `Chi tiết công nợ — ${r.invoiceNo ? `hóa đơn ${r.invoiceNo}` : `${r.projectCode || 'Không có mã dự án'} · ${dmy(r.invoiceDate)} (${r.forecast ? 'dự thu' : 'chưa có số HĐ'})`}` : src ? `Nhân bản công nợ — từ ${invName(src)}` : badDebt ? 'Tạo công nợ khó đòi' : 'Tạo công nợ'}
        onBack={onBack}
        backLabel="Tổng hợp công nợ"
        backVariant="primary"
      />
      {r && l && (
        <div className="grid grid-cols-2 lg:grid-cols-5 gap-2.5">
          <KpiBox label="Tổng cộng (gồm thuế)" value={fmt(totalOf(r))} valueText={fmt(totalOf(r))} sub={`Doanh thu ${fmt(revenueOf(r))} + thuế ${vatLabel(r.vat)}${r.currency !== 'VND' ? ` · ${fmtFx(r.amountFx, r.currency)} ${r.currency} × ${fmt(r.rate)}` : ''}`} />
          <KpiBox label="Đã thanh toán" value={fmt(paidOf(r))} valueText={fmt(paidOf(r))} tone="good" sub={`${r.payments.length} lần thu`} />
          <KpiBox label="Còn phải thanh toán" value={fmt(remainingOf(r))} valueText={fmt(remainingOf(r))} tone={remainingOf(r) ? 'bad' : 'good'} sub={`${stateOf(r)}${r.badDebt ? ' · Công nợ khó đòi' : ''}`} />
          <KpiBox label="Hạn thanh toán" value={dmy(r.dueDate)} sub={actualPayDate(r) ? `Thu đủ ngày ${dmy(actualPayDate(r))}` : 'Chưa thu đủ'} />
          <KpiBox
            label="Số ngày chậm so với quy định"
            value={<LateCell r={r} />}
            tone={l.days > 0 ? 'bad' : 'good'}
            sub={l.settled ? 'Ngày TT thực tế − Hạn TT' : l.days > 0 ? 'Đang quá hạn — đếm đến hôm nay' : 'Chưa đến hạn'}
          />
        </div>
      )}

      <Panel
        title={r ? 'Thông tin công nợ' : 'Thông tin hóa đơn phải thu'}
        icon={FileText}
        actions={
          r && (writable || reschedulable(r)) && (
            <>
              {writable && (
                <Btn variant="success" icon={HandCoins} className="h-7" disabled={!remainingOf(r) || editing} onClick={() => setDlg('collect')} data-testid="detail-collect">
                  Thu tiền
                </Btn>
              )}
              {reschedulable(r) && (
                <Btn icon={CalendarClock} className="h-7" disabled={!remainingOf(r) || editing} onClick={() => setDlg('resched')} data-testid="detail-resched">
                  Điều chỉnh lịch thanh toán
                </Btn>
              )}
              {writable && !editing && (
                <Btn icon={Pencil} className="h-7" onClick={() => (setF(toDraft(r)), setTouched(false), setEditing(true))}>
                  Sửa
                </Btn>
              )}
              {writable && !editing && !r.payments.length && (
                <Btn variant="danger" icon={Trash2} className="h-7" onClick={() => setDlg('delete')}>
                  Xoá
                </Btn>
              )}
            </>
          )
        }
        footer={
          editing && (
            <div className="flex flex-wrap items-center justify-between gap-2 py-0.5">
              <span>
                Tên dự án và Khối tự lấy theo Mã dự án (Danh sách dự án). Doanh thu = Số tiền nguyên tệ × Tỷ giá; Tổng cộng = Doanh thu + Tiền thuế. Lưu ⇒ Doanh thu tự đồng bộ sang Báo cáo hiệu quả dự án (tháng theo Ngày hóa đơn), trừ Dự thu.
                {r && ' Hạn thanh toán của công nợ đã tạo chỉ đổi qua "Điều chỉnh lịch thanh toán" (bắt buộc lý do).'}
              </span>
              <span className="flex items-center gap-2">
                {touched && firstErr && (
                  <span className="flex items-center gap-1 text-rose-600 font-semibold text-[12px]">
                    <AlertCircle size={13} /> {firstErr}
                  </span>
                )}
                {r ? (
                  <Btn className="h-8" onClick={() => (setF(toDraft(r)), setEditing(false), setTouched(false))}>
                    Huỷ sửa
                  </Btn>
                ) : (
                  <Btn icon={Save} className="h-8" onClick={() => doSave(true)} data-testid="rec-save-next" title="Lưu khoản này và giữ màn để nhập khoản tiếp theo">
                    Lưu và thêm mới
                  </Btn>
                )}
                <Btn variant="primary" icon={Save} className="h-8" onClick={() => doSave(false)} data-testid="rec-save">
                  {r ? 'Lưu thay đổi' : 'Lưu'}
                </Btn>
              </span>
            </div>
          )
        }
      >
        <div className="grid md:grid-cols-2 gap-x-8 gap-y-2.5 max-w-[1100px]">
          <div className="md:col-span-2 rounded-[3px] border border-sky-200 bg-sky-50/70 px-3 py-2 text-[12px] text-sky-900 flex items-start gap-1.5" data-testid="f-sync">
            <BookOpen size={13} className="mt-0.5 shrink-0" />
            <span>
              {!f.projectCode.trim() ? (
                <>
                  Không có mã dự án — công nợ <b>không</b> đồng bộ sang Báo cáo hiệu quả dự án (không sinh dòng Doanh thu thực tế, các lần Thu tiền không sinh dòng Dòng tiền thu).
                </>
              ) : f.forecast ? (
                <>Dự thu — <b>không</b> đồng bộ sang Báo cáo hiệu quả dự án (chưa xuất hóa đơn).</>
              ) : (
                <>
                  Đồng bộ sang <b>Báo cáo hiệu quả dự án › Doanh thu thực tế</b>: 1 dòng {fmt(revenue)} VNĐ (doanh thu chưa thuế), tháng{' '}
                  {f.invoiceDate ? `${f.invoiceDate.slice(5, 7)}/${f.invoiceDate.slice(0, 4)}` : '—'} của dự án {f.projectCode || '—'}. Mỗi lần Thu tiền ⇒ 1 dòng Dòng tiền thu.
                </>
              )}
            </span>
          </div>
          <FormRow label="Mã dự án" error={show('projectCode')} hint="Không bắt buộc — để trống nếu công nợ không thuộc dự án nào (khi đó không đồng bộ sang Báo cáo hiệu quả dự án)">
            <input list="rec-project-codes" value={f.projectCode} disabled={ro} onChange={(e) => set({ projectCode: e.target.value })} placeholder="Nhập hoặc chọn mã dự án, VD 022.061" className={inp('projectCode', 'font-mono')} data-testid="f-code" />
            <datalist id="rec-project-codes">
              {codes.map((c) => (
                <option key={c.code} value={c.code}>
                  {c.name} · {c.division}
                </option>
              ))}
            </datalist>
          </FormRow>
          <FormRow label="Tên dự án" hint="Tự lấy theo mã dự án">
            <input value={proj?.name || ''} disabled className={`${erp.inputFull} bg-slate-50`} data-testid="f-name" />
          </FormRow>
          <FormRow label="Khối" hint="Tự lấy theo mã dự án">
            <input value={proj?.division || ''} disabled className={`${erp.inputFull} bg-slate-50`} />
          </FormRow>
          <FormRow label="Khách hàng" hint="Tự lấy theo mã dự án">
            <input value={proj?.customer || ''} disabled className={`${erp.inputFull} bg-slate-50`} />
          </FormRow>
          <FormRow label="AM" hint="Nhân sự AM của dự án — tự lấy theo mã dự án">
            <input value={proj ? proj.am || 'Dự án chưa có AM' : ''} disabled className={`${erp.inputFull} bg-slate-50`} data-testid="f-am" />
          </FormRow>
          <FormRow label="Giám đốc khối" hint="GĐ khối của dự án — tự lấy theo mã dự án">
            <input value={proj ? proj.gdk || 'Dự án chưa có GĐ khối' : ''} disabled className={`${erp.inputFull} bg-slate-50`} data-testid="f-gdk" />
          </FormRow>
          <FormRow label="Sale (Giám đốc kinh doanh)" hint="Sale của dự án — trường Giám đốc kinh doanh ở Danh sách dự án; cùng GĐ khối, AM được xem công nợ của dự án này (email nhắc: vai trò Sale nhận toàn bộ công nợ)">
            <input value={proj ? proj.sale || 'Dự án chưa có Giám đốc kinh doanh' : ''} disabled className={`${erp.inputFull} bg-slate-50`} data-testid="f-sale" />
          </FormRow>
          <FormRow label="Nội dung" required error={show('content')} className="md:col-span-2">
            <input value={f.content} disabled={ro} onChange={(e) => set({ content: e.target.value })} placeholder="VD: Thanh toán đợt 2 — nghiệm thu giai đoạn 1" className={inp('content')} data-testid="f-content" />
          </FormRow>
          <FormRow label="Ngày hóa đơn" required error={show('invoiceDate')}>
            <input type="date" value={f.invoiceDate} disabled={ro} onChange={(e) => set({ invoiceDate: e.target.value, ...(r ? {} : { dueDate: e.target.value ? addDays(e.target.value, 30) : f.dueDate }) })} className={inp('invoiceDate')} data-testid="f-invdate" />
          </FormRow>
          <FormRow
            label="Số hóa đơn"
            required={!f.forecast}
            error={show('invoiceNo')}
            hint={f.forecast ? 'Dự thu — chưa xuất hóa đơn, không nhập số HĐ; doanh thu không đồng bộ sang Báo cáo hiệu quả dự án.' : undefined}
          >
            <span className="flex items-center gap-1.5">
              <span
                className={`flex h-8 shrink-0 items-center gap-1.5 rounded-[3px] border px-2.5 text-[12.5px] font-semibold select-none ${f.forecast ? 'border-amber-400 bg-amber-50 text-amber-800' : 'border-slate-300 bg-white text-slate-600'} ${ro ? 'opacity-70 cursor-not-allowed' : 'cursor-pointer'}`}
                title="Dự thu: khoản dự kiến thu, chưa xuất hóa đơn — không lấy sang Báo cáo hiệu quả dự án"
                onClick={(e) => {
                  e.preventDefault();
                  if (!ro) set({ forecast: !f.forecast, invoiceNo: f.forecast ? f.invoiceNo : '' });
                }}
                data-testid="f-forecast"
              >
                <input type="checkbox" checked={f.forecast} disabled={ro} readOnly className="pointer-events-none accent-amber-600" />
                Dự thu
              </span>
              <input
                value={f.forecast ? '' : f.invoiceNo}
                disabled={ro || f.forecast}
                onChange={(e) => set({ invoiceNo: e.target.value })}
                placeholder={f.forecast ? 'Không nhập — dự thu' : 'VD: 0000512'}
                className={inp('invoiceNo', 'font-mono flex-1 min-w-0')}
                data-testid="f-invno"
              />
            </span>
          </FormRow>
          <FormRow label="Loại tiền" required>
            <span className="flex items-center gap-1.5">
              <select value={f.currency} disabled={ro} onChange={(e) => pickCurrency(e.target.value)} className={erp.inputFull} data-testid="f-currency">
                {currencies.map((c) => (
                  <option key={c.code} value={c.code}>
                    {c.code} — {c.name}
                  </option>
                ))}
              </select>
              {!ro && (
                <button
                  type="button"
                  onClick={() => setDlg('currency')}
                  title="Thêm loại tiền tệ vào danh mục"
                  className="shrink-0 w-8 h-8 inline-flex items-center justify-center rounded-[3px] border border-[#184c88] bg-[#1f5fa8] text-white hover:bg-[#184c88]"
                  data-testid="f-currency-add"
                >
                  <Plus size={15} />
                </button>
              )}
            </span>
          </FormRow>
          <FormRow label="Số tiền nguyên tệ" required error={show('amountFx')}>
            <input
              value={f.amountFx}
              disabled={ro}
              onChange={(e) => set({ amountFx: e.target.value })}
              onBlur={() => amountFx != null && set({ amountFx: fmtFx(amountFx, f.currency) })}
              placeholder="0"
              className={inp('amountFx', 'text-right tabular-nums')}
              data-testid="f-amount"
            />
          </FormRow>
          <FormRow label="Tỷ giá" required error={show('rate')} hint={f.currency === 'VND' ? 'VND: tỷ giá = 1' : `VNĐ / 1 ${f.currency}`}>
            <input
              value={f.currency === 'VND' ? '1' : f.rate}
              disabled={ro || f.currency === 'VND'}
              onChange={(e) => set({ rate: e.target.value })}
              onBlur={() => rate != null && f.currency !== 'VND' && set({ rate: fmtRate(rate) })}
              className={inp('rate', 'text-right tabular-nums')}
              data-testid="f-rate"
            />
          </FormRow>
          <FormRow label="Doanh thu" hint="= Số tiền nguyên tệ × Tỷ giá (VNĐ) — đồng bộ sang Doanh thu thực tế của báo cáo">
            <input value={fmt(revenue)} disabled className={`${erp.inputFull} bg-slate-50 text-right tabular-nums font-semibold`} data-testid="f-revenue" />
          </FormRow>
          <FormRow label="Thuế" required>
            <select value={f.vat} disabled={ro} onChange={(e) => set({ vat: e.target.value as VatRate })} className={erp.inputFull} data-testid="f-vat">
              {VAT_OPTIONS.map((o) => (
                <option key={o.key} value={o.key}>
                  {o.label}
                </option>
              ))}
            </select>
          </FormRow>
          <FormRow label="Tiền thuế" hint={f.vat === 'KCT' ? 'Không chịu thuế ⇒ 0' : `= Doanh thu × ${vatLabel(f.vat)}`}>
            <input value={fmt(tax)} disabled className={`${erp.inputFull} bg-slate-50 text-right tabular-nums`} data-testid="f-tax" />
          </FormRow>
          <FormRow label="Hạn thanh toán theo quy định" required error={show('dueDate')} hint={r ? 'Đổi qua nút "Điều chỉnh lịch thanh toán"' : 'Mặc định = ngày hóa đơn + 30 ngày'}>
            <input type="date" value={r ? r.dueDate : f.dueDate} disabled={ro || !!r} min={f.invoiceDate} onChange={(e) => set({ dueDate: e.target.value })} className={inp('dueDate')} data-testid="f-due" />
          </FormRow>
          <FormRow label="Tổng cộng" hint="= Doanh thu + Tiền thuế — số khách hàng phải thanh toán">
            <input value={fmt(vnd)} disabled className={`${erp.inputFull} bg-[#eef4fb] text-right tabular-nums font-bold text-[#1e3a5f]`} data-testid="f-total" />
          </FormRow>
          <FormRow label="Ghi chú" className="md:col-span-2">
            <textarea value={f.note} disabled={ro} onChange={(e) => set({ note: e.target.value })} rows={2} className={`${erp.inputFull} h-auto py-1.5`} />
          </FormRow>
        </div>
      </Panel>

      {r && (
        <div className="grid gap-3">
          <Panel title={`Các lần thu tiền (${r.payments.length})`} icon={HandCoins} noPad>
            {mobile ? (
              <div className="p-2 bg-[#eef1f5]">
                <MobileCardList
                  rows={[...r.payments].sort((a, b) => a.date.localeCompare(b.date) || a.at.localeCompare(b.at))}
                  empty='Chưa thu lần nào. Bấm "Thu tiền" khi thu được tiền.'
                  card={(p, i) => {
                    const sorted = [...r.payments].sort((a, b) => a.date.localeCompare(b.date) || a.at.localeCompare(b.at));
                    const cum = sorted.slice(0, i + 1).reduce((s, x) => s + creditOf(x), 0);
                    const pc = p.currency || 'VND';
                    return {
                      key: p.id,
                      title: <>Lần {i + 1} · {dmy(p.date)}</>,
                      sub: p.by,
                      tags: <span className="font-bold text-emerald-700 tabular-nums">{fmt(p.amount)}</span>,
                      fields: [
                        ...(pc !== 'VND' ? [{ label: `Nguyên tệ (${pc})`, value: fmtFx(p.amountFx || 0, pc), num: true }, { label: 'Tỷ giá', value: fmtFx(p.rate || 0, 'USD'), num: true }] : []),
                        ...(p.fxDiff ? [{ label: 'Chênh lệch tỷ giá', value: `${p.fxDiff > 0 ? '+' : ''}${fmt(p.fxDiff)}`, num: true }] : []),
                        { label: 'Luỹ kế đã TT', value: fmt(cum), num: true },
                        { label: 'Còn phải TT', value: fmt(totalOf(r) - cum), num: true },
                        ...(p.note ? [{ label: 'Ghi chú / chứng từ', value: p.note, wide: true }] : []),
                      ],
                    };
                  }}
                />
              </div>
            ) : (
            <table className={erp.table}>
              <thead>
                <tr>
                  {['STT', 'Ngày thu', 'Loại tiền', 'Nguyên tệ', 'Tỷ giá', 'Quy đổi (VNĐ)', 'Chênh lệch tỷ giá', 'Luỹ kế đã TT', 'Còn phải TT', 'Ghi chú / chứng từ', 'Người ghi nhận'].map((h, i) => (
                    <th key={h} className={`${erp.th} border-t-0 ${i === 0 ? 'border-l-0' : ''} ${i === 10 ? 'border-r-0' : ''}`}>
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                <PagedRows rows={[...r.payments]
                  .sort((a, b) => a.date.localeCompare(b.date) || a.at.localeCompare(b.at))
                  } render={(p, i, arr) => {
                    const cum = arr.slice(0, i + 1).reduce((s, x) => s + creditOf(x), 0);
                    const pc = p.currency || 'VND';
                    return (
                      <tr key={p.id} className={erp.tr}>
                        <td className={`${erp.td} border-l-0 text-center`}>{i + 1}</td>
                        <td className={`${erp.td} text-center`}>{dmy(p.date)}</td>
                        <td className={`${erp.td} text-center`}>{pc}</td>
                        <td className={`${erp.td} ${erp.num}`}>{fmtFx(pc === 'VND' ? p.amount : p.amountFx || 0, pc)}</td>
                        <td className={`${erp.td} ${erp.num}`}>{pc === 'VND' ? '1' : fmtFx(p.rate || 0, 'USD')}</td>
                        <td className={`${erp.td} ${erp.num} font-semibold text-emerald-700`}>{fmt(p.amount)}</td>
                        <td className={`${erp.td} ${erp.num} ${(p.fxDiff || 0) > 0 ? 'text-emerald-700' : (p.fxDiff || 0) < 0 ? 'text-rose-700' : 'text-slate-400'}`}>{p.fxDiff ? `${p.fxDiff > 0 ? '+' : ''}${fmt(p.fxDiff)}` : '—'}</td>
                        <td className={`${erp.td} ${erp.num}`}>{fmt(cum)}</td>
                        <td className={`${erp.td} ${erp.num}`}>{fmt(totalOf(r) - cum)}</td>
                        <td className={erp.td}>{p.note || ''}</td>
                        <td className={`${erp.td} border-r-0 whitespace-nowrap`}>{p.by}</td>
                      </tr>
                    );
                  }} />
                {!r.payments.length && (
                  <tr>
                    <td colSpan={11} className={`${erp.td} border-x-0 py-6 text-center text-slate-400`}>
                      Chưa thu lần nào. Bấm "Thu tiền" khi thu được tiền.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
            )}
          </Panel>
          <Panel title="Lịch sử thay đổi" icon={History} noPad>
            {mobile ? (
              <div className="p-2 bg-[#eef1f5]">
                <MobileCardList
                  rows={[...r.history].reverse()}
                  card={(h, i) => ({
                    key: i,
                    title: <span className={h.action === 'Điều chỉnh lịch thanh toán' ? 'text-amber-700' : h.action === 'Thu tiền' ? 'text-emerald-700' : 'text-[#1e3a5f]'}>{h.action}</span>,
                    sub: `${dt(h.at)} · ${h.by}`,
                    fields: [{ label: 'Nội dung', value: h.detail, wide: true }, ...(h.reason ? [{ label: 'Lý do', value: <i>{h.reason}</i>, wide: true }] : [])],
                  })}
                />
              </div>
            ) : (
            <div className="max-h-[360px] overflow-auto">
              <table className={erp.table} data-testid="rec-history">
                <thead className="sticky top-0">
                  <tr>
                    {['Thời gian', 'Người thực hiện', 'Thao tác', 'Nội dung', 'Lý do'].map((h, i) => (
                      <th key={h} className={`${erp.th} border-t-0 ${i === 0 ? 'border-l-0' : ''} ${i === 4 ? 'border-r-0' : ''}`}>
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  <PagedRows rows={[...r.history].reverse()} render={(h, i) => (
                    <tr key={i} className={erp.tr}>
                      <td className={`${erp.td} border-l-0 whitespace-nowrap`}>{dt(h.at)}</td>
                      <td className={`${erp.td} whitespace-nowrap`}>{h.by}</td>
                      <td className={`${erp.td} whitespace-nowrap font-semibold ${h.action === 'Điều chỉnh lịch thanh toán' ? 'text-amber-700' : h.action === 'Thu tiền' ? 'text-emerald-700' : 'text-[#1e3a5f]'}`}>{h.action}</td>
                      <td className={erp.td}>{h.detail}</td>
                      <td className={`${erp.td} border-r-0 italic text-slate-600`}>{h.reason || ''}</td>
                    </tr>
                  )} />
                </tbody>
              </table>
            </div>
            )}
          </Panel>
        </div>
      )}

      {dlg === 'currency' && <CurrencyModal onClose={() => setDlg(null)} onAdded={(c) => (set({ currency: c.code, rate: c.refRate ? fmt(c.refRate) : '' }), setDlg(null))} flash={flash} />}
      {r && dlg === 'collect' && <CollectModal r={r} onClose={() => setDlg(null)} flash={flash} />}
      {r && dlg === 'resched' && <RescheduleModal r={r} onClose={() => setDlg(null)} flash={flash} />}
      {r && dlg === 'delete' && (
        <Modal
          title="Xoá công nợ"
          icon={Trash2}
          onClose={() => setDlg(null)}
          footer={
            <>
              <Btn onClick={() => setDlg(null)}>Huỷ</Btn>
              <Btn
                variant="danger"
                icon={Trash2}
                onClick={() => {
                  remove(r.id);
                  flash(`Đã xoá ${invName(r)}`);
                  onBack();
                }}
              >
                Xoá
              </Btn>
            </>
          }
        >
          <p>
            Xoá <b>{invName(r)}</b> ({fmt(totalOf(r))} VNĐ)? Chỉ xoá được khi chưa thu lần nào.
          </p>
        </Modal>
      )}
    </>
  );
};

// ==========================================================================
// Trang
// ==========================================================================
export const ReceivablePage: React.FC = () => {
  const [screen, setScreen] = useState<{ k: 'list' } | { k: 'form'; id?: string; copy?: string; bad?: boolean; resched?: boolean } | { k: 'perm' }>({ k: 'list' });
  const [toast, setToast] = useState<{ msg: string; kind: 'ok' | 'error' } | null>(null);
  const flash: Flash = (msg, kind = 'ok') => {
    setToast({ msg, kind });
    setTimeout(() => setToast(null), 2600);
  };
  return (
    <ErpPage>
      {toast && (
        <div className={`fixed top-5 right-5 z-[130] text-white px-4 py-2.5 rounded-[4px] shadow-lg flex items-center gap-2 text-[12px] font-semibold max-w-md ${toast.kind === 'error' ? 'bg-rose-700' : 'bg-[#1e3a5f]'}`}>
          {toast.kind === 'error' ? <AlertCircle size={14} className="shrink-0" /> : <CheckCircle2 size={14} className="text-emerald-300 shrink-0" />} {toast.msg}
        </div>
      )}
      {screen.k === 'list' ? (
        <SummaryScreen onCreate={(bad) => setScreen({ k: 'form', bad })} onOpen={(id) => setScreen({ k: 'form', id })} onCopy={(id) => setScreen({ k: 'form', copy: id })} onPerm={() => setScreen({ k: 'perm' })} flash={flash} />
      ) : screen.k === 'perm' ? (
        <PermissionScreen onBack={() => setScreen({ k: 'list' })} onOpenReceivable={(id, resched) => setScreen({ k: 'form', id, resched })} flash={flash} />
      ) : (
        <FormScreen key={`${screen.id || (screen.copy ? `copy-${screen.copy}` : 'new')}-${screen.resched ? 'r' : ''}`} id={screen.id} copyId={screen.copy} badDebt={screen.bad} openReschedule={screen.resched} onBack={() => setScreen({ k: 'list' })} flash={flash} />
      )}
    </ErpPage>
  );
};

