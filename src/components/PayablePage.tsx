/**
 * PayablePage — "Công nợ phải trả" (module Quản trị dự án & Tài chính), dựng theo file mẫu "Công nợ phải trả - Gửi Nam.xlsx" (sheet "Phải trả").
 *
 *  1. Tổng hợp công nợ phải trả: đúng các cột A–AC của file; cột Y–AB (Ngày thanh toán thực tế + Hình thức) là vùng chi tiền,
 *     1 dòng có nhiều đợt thanh toán; dòng Tổng; phễu lọc từng cột; tìm kiếm; Xuất Excel (đúng mẫu); Import Excel.
 *     Khoản chi chỉ nhập tay hoặc import (không tự sinh từ Đề nghị thanh toán).
 *  2. Tạo / Chi tiết công nợ phải trả: Kế toán nhập A–X (Mã dự án ⇒ tự lấy Tên dự án, Khối); người chi thêm / sửa / xoá đợt của mình,
 *     CFO sửa / xoá mọi đợt (điền là chi luôn, sửa ngày nhiều lần có lịch sử); nhóm Tài chính ghi chú (AC); BOD chỉ xem. Lịch sử mọi thao tác.
 *  Công thức: U = S × T · Đã TT (VNĐ) = Σ số tiền đợt × tỷ giá đợt · W = (S − V) × T. Dữ liệu mẫu giả lập.
 *  Tab Công nợ phải trả dài hạn (anh Nam 23/12/2026): cùng màn với tab Công nợ phải trả, chỉ khác danh sách (longTerm). Nút "Dài hạn" / "Về phải trả" ở mỗi dòng chuyển qua lại, có hỏi lại.
 *  Dashboard và báo cáo vẫn lấy cả 2 tab.
 */
import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as XLSX from 'xlsx';
import { ArrowLeft, ArrowRight, BarChart3, AlertCircle, CalendarClock, CalendarPlus, CheckCircle2, ClipboardList, Columns3, Copy, Download, FileText, Filter, HandCoins, History, MessageSquare, Pencil, Plus, Save, Search, Trash2, Upload, UserCog, Wallet, X } from 'lucide-react';
import { useBusinessProjects } from '../business/BusinessProjectContext';
import { CurrencyDef, currencyError, useReceivables } from '../business/ReceivableContext';
import {
  AP_ROLE_LABEL, AP_USERS, ApPayment, ApPlan, BANKS, PlanState, canEditPayment, canNote, canPayFree, canPlan, freePaidOf, openPlansOf, payGate, planNoOf, planPaidOf, planRemOf, planStateOf, plannedFxOf, unplannedOf, COMPANIES, EMPLOYEES, PAYEE_TYPE_LABEL, PAYEE_TYPE_SHORT, PayeeType, bankText, empBankOf, empByName, empByUser, empUserOf, DIVISION_ALIAS, DIVISIONS, PAY_METHODS, Payable, SOURCE_LABEL, addDays, apActions, canEditLine, canPay, dmy, lastPayDate, lateOf, paidFxOf, paidVndOf,
  payRateOf, payVndOf, remFxOf, remVndOf, roleOf, seedPayables, addTestPayables, hasTestPayables, removeTestPayables, setApUser, stateOf, todayIso, useApUser, usePayables, vndOf,
} from '../business/payableStore';
import { personLabel } from './process/processStore';
import { ColumnFilterBar, useColumnFilters } from './erp/ColumnFilter';
import { Btn, ErpPage, ErpTitleBar, FolderTabs, FormRow, KpiBox, Panel, Tag, erp } from './erp/Erp';
import { PayableDashboard } from './PayableCharts';

import { PagedRows } from './erp/Paging';
import { MobileCardList, MobileFilters, TotalLine, useIsMobile } from './erp/Mobile';
const CRUMBS = ['Quản trị dự án & Tài chính', 'Công nợ phải trả'];
const PIN_SHADOW = 'shadow-[-4px_0_6px_-2px_rgba(15,23,42,0.12)]';
const fmt = (v: number) => Math.round(v || 0).toLocaleString('en-US');
const fx = (v: number, c = 'USD') => (c === 'VND' || c === 'JPY' ? fmt(v) : (v || 0).toLocaleString('en-US', { maximumFractionDigits: 2 }));
const dt = (iso: string) => {
  const d = new Date(iso);
  const p = (x: number) => String(x).padStart(2, '0');
  return `${p(d.getDate())}/${p(d.getMonth() + 1)}/${d.getFullYear()} ${p(d.getHours())}:${p(d.getMinutes())}`;
};
const parseNum = (s: string): number | null => {
  const t = s.replace(/\s/g, '').replace(/,/g, '');
  if (!t) return null;
  const v = Number(t);
  return Number.isFinite(v) ? v : null;
};
const STATE_CLS: Record<string, string> = {
  'Đã thanh toán đủ': 'bg-emerald-50 text-emerald-700 border-emerald-300',
  'Thanh toán một phần': 'bg-amber-50 text-amber-800 border-amber-300',
  'Chưa thanh toán': 'bg-slate-100 text-slate-600 border-slate-300',
};
const PLAN_CLS: Record<PlanState, string> = {
  'Đã chi đủ': 'bg-emerald-50 text-emerald-700 border-emerald-300',
  'Chi một phần': 'bg-amber-50 text-amber-800 border-amber-300',
  'Chờ chi': 'bg-sky-50 text-sky-800 border-sky-300',
};
const PLAN_TXT: Record<PlanState, string> = { 'Đã chi đủ': 'text-emerald-700', 'Chi một phần': 'text-amber-700', 'Chờ chi': 'text-sky-700' };
const r2 = (x: number) => Math.round(x * 100) / 100;
const CFO_TH = 'bg-[#fdf0d5] text-[#7a4a00]';
type Flash = (msg: string, kind?: 'ok' | 'error') => void;

// ==========================================================================
// Dùng chung
// ==========================================================================
const Modal: React.FC<{ title: string; icon: React.ElementType; onClose: () => void; children: React.ReactNode; footer: React.ReactNode; width?: string }> = ({ title, icon: Icon, onClose, children, footer, width = 'max-w-lg' }) => (
  // Mobile: popup trải hết chiều ngang, nội dung cuộn trong popup
  <div className="fixed inset-0 z-[110] bg-slate-900/40 flex items-end sm:items-center justify-center p-0 sm:p-4" onMouseDown={onClose}>
    <div className={`bg-white rounded-t-[8px] sm:rounded-[4px] shadow-xl w-full ${width} border border-slate-300 max-h-[100dvh] sm:max-h-[92vh] flex flex-col`} onMouseDown={(e) => e.stopPropagation()}>
      <div className="flex items-center justify-between px-4 h-10 bg-[#1e3a5f] text-white rounded-t-[8px] sm:rounded-t-[4px] shrink-0">
        <h3 className="text-[13px] font-bold flex items-center gap-2 min-w-0 truncate">
          <Icon size={14} /> {title}
        </h3>
        <button onClick={onClose} className="text-white/80 hover:text-white">
          <X size={16} />
        </button>
      </div>
      <div className="p-3 sm:p-4 space-y-3 text-[12.5px] overflow-auto min-h-0">{children}</div>
      <div className="flex flex-wrap justify-end gap-2 px-4 py-2.5 border-t border-slate-200 bg-slate-50 rounded-b-[4px] shrink-0">{footer}</div>
    </div>
  </div>
);

/** Ô "Hạn thanh toán / quá hạn": còn nợ ⇒ đếm đến hôm nay. */
const LateCell: React.FC<{ p: Payable }> = ({ p }) => {
  const { days, settled } = lateOf(p);
  if (!p.dueDate) return <span className="text-slate-300">—</span>;
  if (settled) return <span className={`font-semibold ${days > 0 ? 'text-rose-700' : 'text-emerald-700'}`} title={days > 0 ? `Trả đủ chậm ${days} ngày` : 'Trả đủ đúng / trước hạn'}>{days > 0 ? `Chậm ${days}` : 'Đúng hạn'}</span>;
  if (days > 0)
    return (
      <span className="inline-flex items-center gap-1 font-bold text-rose-700" title="Chưa trả đủ, đã quá hạn (đếm đến hôm nay)">
        <CalendarClock size={12} /> Quá {days} ngày
      </span>
    );
  return <span className={`text-[11.5px] ${-days <= 7 ? 'text-amber-700 font-semibold' : 'text-slate-500'}`}>{days === 0 ? 'Đến hạn hôm nay' : `Còn ${-days} ngày`}</span>;
};

/** Chọn người dùng (prototype): Kế toán / CFO / nhóm Tài chính. */
const UserSelect: React.FC = () => {
  const u = useApUser();
  return (
    <span className="flex items-center gap-1.5 text-[12px] max-md:w-full">
      <UserCog size={14} className="text-slate-500 shrink-0" />
      <span className="text-slate-500 whitespace-nowrap">Đang dùng với tư cách</span>
      <select value={u} onChange={(e) => setApUser(e.target.value)} className={`${erp.input} h-7 max-md:h-9 max-md:flex-1 min-w-0 cursor-pointer font-semibold`} data-testid="ap-user">
        {AP_USERS.map((x) => (
          <option key={x.name} value={x.name}>
            {x.name === AP_ROLE_LABEL[x.role] || x.name === 'Kế toán công nợ' ? x.name : `${x.name} (${AP_ROLE_LABEL[x.role]})`}
          </option>
        ))}
      </select>
    </span>
  );
};

const InfoLine: React.FC<{ p: Payable }> = ({ p }) => (
  <div className="grid grid-cols-2 gap-x-4 gap-y-1 bg-slate-50 border border-slate-200 rounded-[3px] px-3 py-2 text-[12px]">
    <span className="text-slate-500">ID · Người nhận tiền</span>
    <span className="font-semibold">
      {p.reqCode} · {p.payee || '—'} <span className="font-normal text-slate-500">({PAYEE_TYPE_SHORT[p.payeeType]})</span>
    </span>
    <span className="text-slate-500">Số tài khoản · Ngân hàng</span>
    <span className={`font-semibold ${p.bankAccount ? 'font-mono' : 'text-amber-700'}`} data-testid="info-bank">
      {bankText(p) || 'Chưa có tài khoản nhận'}
    </span>
    <span className="text-slate-500">Nội dung</span>
    <span className="font-semibold truncate" title={p.content}>
      {p.content}
    </span>
    <span className="text-slate-500">Số tiền</span>
    <span className="font-semibold tabular-nums">
      {fx(p.amountFx, p.currency)} {p.currency}
      {p.currency !== 'VND' && <span className="font-normal text-slate-500"> × {fx(p.rate)} = {fmt(vndOf(p))} VNĐ</span>}
    </span>
    <span className="text-slate-500">Đã thanh toán / Còn phải TT</span>
    <span className="font-semibold tabular-nums">
      {fx(paidFxOf(p), p.currency)} {p.currency} / <span className="text-rose-700">{fx(remFxOf(p), p.currency)} {p.currency}</span>
    </span>
    <span className="text-slate-500">Hạn thanh toán</span>
    <span className="font-semibold">{dmy(p.dueDate) || '—'}</span>
  </div>
);

// ==========================================================================
// Popup Chi tiền — Kế toán công nợ chi theo kế hoạch CFO đã lập (≤ số còn lại của lần kế hoạch); CFO chi được cả ngoài kế hoạch
// ==========================================================================
const planOptLabel = (p: Payable, pl: ApPlan) => `Lần ${planNoOf(p, pl.id)} · dự kiến ${dmy(pl.date)} · còn ${fx(planRemOf(p, pl), p.currency)} / ${fx(pl.amountFx, p.currency)} ${p.currency}`;
const PayModal: React.FC<{ p: Payable; pay?: ApPayment; planId?: string; onClose: () => void; flash: Flash }> = ({ p, pay, planId, onClose, flash }) => {
  const user = useApUser();
  const free = canPayFree(user);
  const otherPaid = paidFxOf(p) - (pay?.amountFx || 0);
  const maxAll = r2(p.amountFx - otherPaid);
  const opts = p.plans.filter((pl) => planRemOf(p, pl) > 0 || pl.id === pay?.planId);
  const roomOf = (id: string) => {
    const pl = p.plans.find((x) => x.id === id);
    const back = pay && (pay.planId || '') === id ? pay.amountFx : 0;
    return Math.max(0, Math.min(maxAll, r2((pl ? planRemOf(p, pl) : unplannedOf(p)) + back)));
  };
  const first = pay ? pay.planId || '' : planId || opts[0]?.id || '';
  const [sel, setSel] = useState<string>(first);
  const plan = p.plans.find((x) => x.id === sel);
  const no = plan ? planNoOf(p, plan.id) : 0;
  const max = roomOf(sel);
  const [date, setDate] = useState(pay?.date || todayIso());
  const [amt, setAmt] = useState(pay ? fx(pay.amountFx, p.currency) : fx(roomOf(first), p.currency));
  const [method, setMethod] = useState(pay?.method || p.plans.find((x) => x.id === first)?.method || PAY_METHODS[0]);
  const [note, setNote] = useState(pay?.note || '');
  const [reason, setReason] = useState('');
  const isFx = p.currency !== 'VND';
  const [rateTxt, setRateTxt] = useState(fx(pay ? payRateOf(p, pay) : p.rate));
  const payRate = isFx ? parseNum(rateTxt) : 1;
  const pick = (id: string) => {
    setSel(id);
    if (pay) return;
    setAmt(fx(roomOf(id), p.currency));
    const pl = p.plans.find((x) => x.id === id);
    if (pl) setMethod(pl.method);
  };
  const a = parseNum(amt);
  const err = !sel && !free
    ? 'Chọn lần kế hoạch chi — Kế toán công nợ chi theo kế hoạch CFO đã lập.'
    : !sel && max <= 0
      ? 'Đã lên kế hoạch hết số tiền — chọn 1 lần kế hoạch để chi.'
      : !date
        ? 'Nhập ngày chi tiền.'
        : a == null || a <= 0
          ? 'Nhập số tiền lớn hơn 0.'
          : a > max + 0.005
            ? plan
              ? `Số tiền không được vượt số còn lại của kế hoạch lần ${no} (${fx(max, p.currency)} ${p.currency}).`
              : `Số tiền không được vượt phần chưa lên kế hoạch (${fx(max, p.currency)} ${p.currency}).`
            : payRate == null || payRate <= 0
              ? 'Nhập tỷ giá ngày chi lớn hơn 0.'
              : !method
                ? 'Chọn hình thức thanh toán.'
                : '';
  const ok = () => {
    if (err) return flash(err, 'error');
    const x = { date, amountFx: a!, rate: payRate!, method, note: note.trim() || undefined, planId: sel || undefined };
    if (pay) apActions.editPayment(user, p.id, pay.id, x, reason.trim());
    else apActions.pay(user, p.id, x);
    const remAll = Math.max(0, r2(maxAll - a!));
    const remPlan = Math.max(0, r2(max - a!));
    flash(
      pay
        ? `Đã sửa đợt chi tiền ${p.reqCode}`
        : !remAll
          ? `Đã trả đủ ${p.reqCode}`
          : plan
            ? `Đã chi ${fx(a!, p.currency)} ${p.currency} theo kế hoạch lần ${no}${remPlan ? ` — lần ${no} còn ${fx(remPlan, p.currency)} ${p.currency}` : ' — đã chi đủ lần này'}`
            : `Đã chi ${fx(a!, p.currency)} ${p.currency} — còn phải chi ${fx(remAll, p.currency)} ${p.currency}`,
    );
    onClose();
  };
  return (
    <Modal
      title={`${pay ? 'Sửa đợt chi tiền' : 'Chi tiền'} — ${p.reqCode}`}
      icon={HandCoins}
      onClose={onClose}
      footer={
        <>
          <Btn onClick={onClose}>Huỷ</Btn>
          <Btn variant="success" icon={pay ? Save : HandCoins} onClick={ok} disabled={!!err} data-testid="pay-ok">
            {pay ? 'Lưu đợt chi tiền' : 'Xác nhận chi tiền'}
          </Btn>
        </>
      }
    >
      <InfoLine p={p} />
      <FormRow
        label="Theo kế hoạch chi"
        required={!free}
        hint={free ? 'CFO chọn "Không theo kế hoạch" để chi phần chưa lên kế hoạch.' : 'Kế toán công nợ chỉ chi theo kế hoạch CFO đã lập.'}
      >
        {opts.length || free ? (
          <select value={sel} onChange={(e) => pick(e.target.value)} className={erp.inputFull} data-testid="pay-plan">
            {!free && !sel && <option value="">— Chọn lần kế hoạch —</option>}
            {opts.map((pl) => (
              <option key={pl.id} value={pl.id}>
                {planOptLabel(p, pl)}
              </option>
            ))}
            {free && <option value="">Không theo kế hoạch — phần chưa lên kế hoạch còn {fx(roomOf(''), p.currency)} {p.currency}</option>}
          </select>
        ) : (
          <p className="flex items-center gap-1 text-[12px] text-amber-700 font-semibold">
            <AlertCircle size={13} /> Chưa có kế hoạch chi — chờ CFO lên kế hoạch.
          </p>
        )}
        {plan?.note && <span className="block text-[11px] text-slate-500 mt-0.5">Ghi chú kế hoạch: {plan.note}</span>}
      </FormRow>
      <FormRow
        label={`Số tiền chi (${p.currency})`}
        required
        hint={plan ? `Kế hoạch lần ${no} còn ${fx(max, p.currency)} ${p.currency}. Chi ít hơn thì phần thiếu vẫn chờ chi ở lần này.` : `Còn được chi ${fx(max, p.currency)} ${p.currency}. Chi một phần thì nhập số nhỏ hơn.`}
      >
        <span className="flex h-8 items-stretch rounded-[3px] border border-slate-300 overflow-hidden bg-white focus-within:border-[#1f5fa8]">
          <input value={amt} onChange={(e) => setAmt(e.target.value)} onBlur={() => a != null && setAmt(fx(a, p.currency))} className="min-w-0 flex-1 px-2 text-right text-[13px] tabular-nums outline-none" data-testid="pay-amount" />
          <span className="flex w-[70px] items-center justify-center border-l border-slate-300 bg-slate-50 text-[12px] font-semibold text-slate-500">{p.currency}</span>
        </span>
        <span className="flex flex-wrap gap-1 mt-1">
          {[
            ['Chi hết', max],
            ['50%', Math.round(max * 50) / 100],
            ['30%', Math.round(max * 30) / 100],
          ].map(([l, v]) => (
            <button key={l as string} type="button" onClick={() => setAmt(fx(v as number, p.currency))} className="h-6 px-2 rounded-[3px] border border-slate-300 bg-white text-[11.5px] text-slate-600 hover:bg-slate-50" data-testid={`pay-quick-${l}`}>
              {l as string}
            </button>
          ))}
        </span>
      </FormRow>
      {isFx && (
        <FormRow label="Tỷ giá ngày chi" required hint={`VNĐ / 1 ${p.currency} — tỷ giá trên khoản chi: ${fx(p.rate)}${a != null && payRate ? `. Quy đổi đợt này: ${fmt(a * payRate)} VNĐ` : ''}`}>
          <input value={rateTxt} onChange={(e) => setRateTxt(e.target.value)} onBlur={() => payRate != null && setRateTxt(fx(payRate))} className={`${erp.inputFull} text-right tabular-nums`} data-testid="pay-rate" />
        </FormRow>
      )}
      <FormRow label="Ngày chi tiền (ngày thanh toán thực tế)" required hint="Cột Y–AA. Sửa lại được nhiều lần, mỗi lần sửa đều lưu lịch sử.">
        <input type="date" value={date} onChange={(e) => setDate(e.target.value)} className={erp.inputFull} data-testid="pay-date" />
      </FormRow>
      <FormRow label="Hình thức" required>
        <select value={method} onChange={(e) => setMethod(e.target.value)} className={erp.inputFull} data-testid="pay-method">
          {PAY_METHODS.map((m) => (
            <option key={m}>{m}</option>
          ))}
        </select>
      </FormRow>
      <FormRow label="Ghi chú / chứng từ">
        <input value={note} onChange={(e) => setNote(e.target.value)} placeholder="VD: UNC số 125 — Vietcombank" className={erp.inputFull} />
      </FormRow>
      {pay && (
        <FormRow label="Lý do sửa" hint="Không bắt buộc — ghi vào lịch sử">
          <input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="VD: Nguồn tiền về chậm, dời ngày chi" className={erp.inputFull} data-testid="pay-reason" />
        </FormRow>
      )}
      {!err && a != null && (
        <p className="text-[12px] text-slate-600">
          Sau đợt này: Đã thanh toán <b>{fx(otherPaid + a, p.currency)} {p.currency}</b> · Còn phải thanh toán{' '}
          <b className={maxAll - a > 0.005 ? 'text-rose-700' : 'text-emerald-700'}>{fmt(Math.max(0, maxAll - a) * p.rate)} VNĐ</b>
          {maxAll - a <= 0.005 && ' — dòng chuyển "Đã thanh toán đủ".'}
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

// ==========================================================================
// Popup Lên kế hoạch chi (CFO) — chi toàn bộ phần còn lại hoặc 1 phần; phần còn lại lập tiếp lần 2, 3…
// ==========================================================================
const PlanModal: React.FC<{ p: Payable; plan?: ApPlan; onClose: () => void; flash: Flash }> = ({ p, plan, onClose, flash }) => {
  const user = useApUser();
  const cur = p.currency;
  const room = r2(unplannedOf(p) + (plan?.amountFx || 0));
  const minAmt = plan ? planPaidOf(p, plan.id) : 0;
  const no = plan ? planNoOf(p, plan.id) : p.plans.length + 1;
  const today = todayIso();
  const [mode, setMode] = useState<'all' | 'part'>(plan && plan.amountFx < room - 0.005 ? 'part' : 'all');
  const [amt, setAmt] = useState(plan ? fx(plan.amountFx, cur) : '');
  const [date, setDate] = useState(() => {
    if (plan) return plan.date;
    const last = p.plans.map((x) => x.date).sort().pop();
    const base = last ? addDays(last, 7) : p.dueDate && p.dueDate > today ? p.dueDate : today;
    return base < today ? today : base;
  });
  const [method, setMethod] = useState(plan?.method || PAY_METHODS[0]);
  const [note, setNote] = useState(plan?.note || '');
  const [reason, setReason] = useState('');
  const a = mode === 'all' ? room : parseNum(amt);
  const err =
    room <= 0
      ? 'Đã lên kế hoạch hết số tiền của dòng này.'
      : !date
        ? 'Nhập ngày dự kiến chi.'
        : a == null || a <= 0
          ? 'Nhập số tiền kế hoạch lớn hơn 0.'
          : a > room + 0.005
            ? `Số tiền không được vượt phần chưa lên kế hoạch (${fx(room, cur)} ${cur}).`
            : a < minAmt - 0.005
              ? `Không được nhỏ hơn số đã chi theo lần này (${fx(minAmt, cur)} ${cur}).`
              : '';
  const left = a != null && !err ? Math.max(0, r2(room - a)) : 0;
  const ok = () => {
    if (err) return flash(err, 'error');
    const x = { date, amountFx: a!, method, note: note.trim() || undefined };
    if (plan) apActions.editPlan(user, p.id, plan.id, x, reason.trim());
    else apActions.addPlan(user, p.id, x);
    flash(plan ? `Đã sửa kế hoạch chi lần ${no} của ${p.reqCode}` : `Đã lên kế hoạch chi ${fx(a!, cur)} ${cur} ngày ${dmy(date)} cho ${p.reqCode}${left ? ` — còn ${fx(left, cur)} ${cur} chưa lên kế hoạch` : ''}`);
    onClose();
  };
  return (
    <Modal
      title={plan ? `Sửa kế hoạch chi lần ${no} — ${p.reqCode}` : `Lên kế hoạch chi lần ${no} — ${p.reqCode}`}
      icon={CalendarPlus}
      onClose={onClose}
      footer={
        <>
          <Btn onClick={onClose}>Huỷ</Btn>
          <Btn variant="primary" icon={Save} onClick={ok} disabled={!!err} data-testid="plan-ok">
            {plan ? 'Lưu kế hoạch' : 'Lưu kế hoạch chi'}
          </Btn>
        </>
      }
    >
      <InfoLine p={p} />
      <div className="grid grid-cols-3 gap-2 text-[12px]" data-testid="plan-summary">
        {[
          ['Đã lên kế hoạch', `${fx(r2(plannedFxOf(p) - (plan?.amountFx || 0)), cur)}`, 'text-[#1e3a5f]'],
          ['Đã chi ngoài kế hoạch', `${fx(freePaidOf(p), cur)}`, 'text-slate-700'],
          ['Chưa lên kế hoạch', `${fx(room, cur)}`, 'text-amber-700'],
        ].map(([l, v, c]) => (
          <div key={l} className="rounded-[3px] border border-slate-200 bg-white px-2 py-1.5">
            <span className="block text-[11px] text-slate-500">{l}</span>
            <b className={`tabular-nums ${c}`}>
              {v} {cur}
            </b>
          </div>
        ))}
      </div>
      <FormRow label="Chi" required>
        <div className="flex flex-col gap-1.5 pt-1" role="radiogroup" data-testid="plan-mode">
          <label className="flex items-center gap-2 cursor-pointer">
            <input type="radio" checked={mode === 'all'} onChange={() => setMode('all')} data-testid="plan-mode-all" />
            <span>
              Chi toàn bộ phần còn lại{' '}
              <b className="tabular-nums">
                ({fx(room, cur)} {cur})
              </b>
            </span>
          </label>
          <label className="flex items-center gap-2 cursor-pointer">
            <input type="radio" checked={mode === 'part'} onChange={() => (setMode('part'), !amt && setAmt(fx(Math.round(room * 50) / 100, cur)))} data-testid="plan-mode-part" />
            <span>Chi một phần — phần còn lại lên kế hoạch lần sau</span>
          </label>
        </div>
      </FormRow>
      {mode === 'part' && (
        <FormRow label={`Số tiền kế hoạch (${cur})`} required hint={minAmt > 0 ? `Đã chi theo lần này ${fx(minAmt, cur)} ${cur} — không giảm thấp hơn số này.` : undefined}>
          <span className="flex h-8 items-stretch rounded-[3px] border border-slate-300 overflow-hidden bg-white focus-within:border-[#1f5fa8]">
            <input value={amt} onChange={(e) => setAmt(e.target.value)} onBlur={() => a != null && setAmt(fx(a, cur))} className="min-w-0 flex-1 px-2 text-right text-[13px] tabular-nums outline-none" data-testid="plan-amount" />
            <span className="flex w-[70px] items-center justify-center border-l border-slate-300 bg-slate-50 text-[12px] font-semibold text-slate-500">{cur}</span>
          </span>
          <span className="flex flex-wrap gap-1 mt-1">
            {[50, 30, 20].map((k) => (
              <button key={k} type="button" onClick={() => setAmt(fx(Math.round(room * k) / 100, cur))} className="h-6 px-2 rounded-[3px] border border-slate-300 bg-white text-[11.5px] text-slate-600 hover:bg-slate-50" data-testid={`plan-quick-${k}`}>
                {k}%
              </button>
            ))}
          </span>
        </FormRow>
      )}
      <FormRow label="Ngày dự kiến chi" required>
        <input type="date" value={date} onChange={(e) => setDate(e.target.value)} className={erp.inputFull} data-testid="plan-date" />
      </FormRow>
      <FormRow label="Hình thức dự kiến" required>
        <select value={method} onChange={(e) => setMethod(e.target.value)} className={erp.inputFull} data-testid="plan-method">
          {PAY_METHODS.map((m) => (
            <option key={m}>{m}</option>
          ))}
        </select>
      </FormRow>
      <FormRow label="Ghi chú cho Kế toán">
        <input value={note} onChange={(e) => setNote(e.target.value)} placeholder="VD: Chi sau khi nhận đủ hoá đơn" className={erp.inputFull} data-testid="plan-note" />
      </FormRow>
      {plan && (
        <FormRow label="Lý do sửa" hint="Không bắt buộc — ghi vào lịch sử">
          <input value={reason} onChange={(e) => setReason(e.target.value)} className={erp.inputFull} data-testid="plan-reason" />
        </FormRow>
      )}
      {!err && a != null && (
        <p className="text-[12px] text-slate-600" data-testid="plan-after">
          {left > 0 ? (
            <>
              Sau khi lưu còn <b className="text-amber-700">{fx(left, cur)} {cur}</b> chưa lên kế hoạch — CFO lên kế hoạch lần {no + 1} sau.
            </>
          ) : (
            <>Toàn bộ số tiền của dòng đã có kế hoạch chi. Kế toán công nợ bấm "Chi tiền" theo từng lần.</>
          )}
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

// ==========================================================================
// Popup "Kế hoạch" (CFO) — chi toàn bộ (1 lần) hoặc chi một phần: chia thành lần 1, 2, 3… (mỗi lần số tiền + ngày dự kiến)
// ==========================================================================
type PlanRow = { amt: string; date: string; note: string };
const PlanAddModal: React.FC<{ p: Payable; onClose: () => void; flash: Flash }> = ({ p, onClose, flash }) => {
  const user = useApUser();
  const cur = p.currency;
  const room = unplannedOf(p);
  const start = p.plans.length; // các lần mới đánh số tiếp theo
  const today = todayIso();
  const lastDate = p.plans.map((x) => x.date).sort().pop();
  const firstDate = (() => {
    const d = lastDate ? addDays(lastDate, 7) : p.dueDate && p.dueDate > today ? p.dueDate : today;
    return d < today ? today : d;
  })();
  const split = (k: number): PlanRow[] => {
    const unit = cur === 'VND' ? 1 : 100; // VND chia tròn đồng, ngoại tệ 2 số lẻ
    const each = Math.floor((room / k) * unit) / unit;
    return Array.from({ length: k }, (_, i) => ({ amt: fx(i === k - 1 ? r2(room - each * (k - 1)) : each, cur), date: addDays(firstDate, i * 30), note: '' }));
  };
  const [mode, setMode] = useState<'all' | 'part'>('all');
  const [rows, setRows] = useState<PlanRow[]>(() => split(2));
  const [allDate, setAllDate] = useState(firstDate);
  const [allNote, setAllNote] = useState('');
  const [method, setMethod] = useState(PAY_METHODS[0]);
  const setRow = (i: number, patch: Partial<PlanRow>) => setRows((rs) => rs.map((r, j) => (j === i ? { ...r, ...patch } : r)));
  const amts = rows.map((r) => parseNum(r.amt));
  const sum = r2(amts.reduce<number>((t, v) => t + (v || 0), 0));
  const left = mode === 'all' ? 0 : Math.max(0, r2(room - sum));
  const rowErr = (i: number) => (!rows[i].date ? 'Nhập ngày dự kiến.' : amts[i] == null || amts[i]! <= 0 ? 'Nhập số tiền > 0.' : '');
  const err =
    room <= 0
      ? 'Đã lên kế hoạch hết số tiền của dòng này — sửa từng lần trong chi tiết.'
      : mode === 'all'
        ? !allDate
          ? 'Nhập ngày dự kiến chi.'
          : ''
        : rows.some((_, i) => rowErr(i))
          ? `Lần ${start + rows.findIndex((_, i) => rowErr(i)) + 1}: ${rowErr(rows.findIndex((_, i) => rowErr(i)))}`
          : sum > room + 0.005
            ? `Tổng các lần (${fx(sum, cur)}) vượt phần chưa lên kế hoạch (${fx(room, cur)} ${cur}).`
            : '';
  const ok = () => {
    if (err) return flash(err, 'error');
    if (mode === 'all') apActions.addPlan(user, p.id, { date: allDate, amountFx: room, method, note: allNote.trim() || undefined });
    else rows.forEach((r, i) => apActions.addPlan(user, p.id, { date: r.date, amountFx: amts[i]!, method, note: r.note.trim() || undefined }));
    flash(
      mode === 'all'
        ? `Đã lên kế hoạch chi toàn bộ ${fx(room, cur)} ${cur} ngày ${dmy(allDate)} cho ${p.reqCode}`
        : `Đã lên kế hoạch ${rows.length} lần (${fx(sum, cur)} ${cur}) cho ${p.reqCode}${left ? ` — còn ${fx(left, cur)} ${cur} chưa lên kế hoạch` : ''}`,
    );
    onClose();
  };
  return (
    <Modal
      title={`Kế hoạch chi — ${p.reqCode}`}
      icon={CalendarPlus}
      width="max-w-2xl"
      onClose={onClose}
      footer={
        <>
          <Btn onClick={onClose}>Huỷ</Btn>
          <Btn variant="primary" icon={Save} onClick={ok} disabled={!!err} data-testid="plan-ok">
            Lưu kế hoạch chi
          </Btn>
        </>
      }
    >
      <InfoLine p={p} />
      {p.plans.length > 0 && (
        <div className="rounded-[3px] border border-slate-200 bg-white px-3 py-2 text-[12px]" data-testid="plan-existing">
          <b className="text-slate-600">Đã lên kế hoạch:</b>
          {p.plans.map((pl, i) => (
            <span key={pl.id} className="ml-2 whitespace-nowrap">
              Lần {i + 1}: {dmy(pl.date)} · {fx(pl.amountFx, cur)} <span className={PLAN_TXT[planStateOf(p, pl)]}>({planStateOf(p, pl)})</span>
              {i < p.plans.length - 1 ? ';' : ''}
            </span>
          ))}
        </div>
      )}
      <p className="text-[12.5px]">
        Chưa lên kế hoạch:{' '}
        <b className="text-amber-700 tabular-nums" data-testid="plan-room">
          {fx(room, cur)} {cur}
        </b>
      </p>
      <FormRow label="Chi" required>
        <div className="flex flex-wrap gap-x-5 gap-y-1.5 pt-1" role="radiogroup" data-testid="plan-mode">
          <label className="flex items-center gap-2 cursor-pointer">
            <input type="radio" checked={mode === 'all'} onChange={() => setMode('all')} data-testid="plan-mode-all" />
            <span>Chi toàn bộ (1 lần)</span>
          </label>
          <label className="flex items-center gap-2 cursor-pointer">
            <input type="radio" checked={mode === 'part'} onChange={() => setMode('part')} data-testid="plan-mode-part" />
            <span>Chi một phần — chia nhiều lần</span>
          </label>
        </div>
      </FormRow>
      {mode === 'all' ? (
        <>
          <FormRow label={`Lần ${start + 1} — ngày dự kiến chi`} required>
            <input type="date" value={allDate} onChange={(e) => setAllDate(e.target.value)} className={erp.inputFull} data-testid="plan-date" />
          </FormRow>
          <FormRow label="Ghi chú cho Kế toán">
            <input value={allNote} onChange={(e) => setAllNote(e.target.value)} placeholder="VD: Chi sau khi nhận đủ hoá đơn" className={erp.inputFull} data-testid="plan-note" />
          </FormRow>
        </>
      ) : (
        <div className="space-y-1.5" data-testid="plan-rows">
          <div className="flex flex-wrap items-center gap-1 text-[11.5px] text-slate-500">
            Chia đều:
            {[2, 3, 4].map((k) => (
              <button key={k} type="button" onClick={() => setRows(split(k))} className="h-6 px-2 rounded-[3px] border border-slate-300 bg-white text-slate-600 hover:bg-slate-50" data-testid={`plan-split-${k}`}>
                {k} lần
              </button>
            ))}
          </div>
          <div className="overflow-x-auto">
          <table className={`${erp.table} max-md:min-w-[520px]`}>
            <thead>
              <tr>
                {['Lần', `Số tiền (${cur})`, 'Ngày dự kiến chi', 'Ghi chú cho Kế toán', ''].map((h, i) => (
                  <th key={i} className={`${erp.th} ${i === 0 ? 'border-l-0' : ''} ${i === 4 ? 'border-r-0' : ''}`}>
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              <PagedRows rows={rows} render={(r, i) => (
                <tr key={i} data-testid={`plan-row-new-${i + 1}`}>
                  <td className={`${erp.td} border-l-0 text-center font-bold text-[#1e3a5f]`}>{start + i + 1}</td>
                  <td className={erp.td}>
                    <input value={r.amt} onChange={(e) => setRow(i, { amt: e.target.value })} onBlur={() => amts[i] != null && setRow(i, { amt: fx(amts[i]!, cur) })} className={`${erp.inputFull} text-right tabular-nums ${rowErr(i) && amts[i] == null ? '!border-rose-400' : ''}`} data-testid={`plan-amt-${i + 1}`} />
                  </td>
                  <td className={erp.td}>
                    <input type="date" value={r.date} onChange={(e) => setRow(i, { date: e.target.value })} className={erp.inputFull} data-testid={`plan-date-${i + 1}`} />
                  </td>
                  <td className={erp.td}>
                    <input value={r.note} onChange={(e) => setRow(i, { note: e.target.value })} className={erp.inputFull} />
                  </td>
                  <td className={`${erp.td} border-r-0 text-center`}>
                    {rows.length > 1 && (
                      <button type="button" onClick={() => setRows((rs) => rs.filter((_, j) => j !== i))} className="p-1 text-slate-400 hover:text-rose-600" title="Bỏ lần này">
                        <X size={13} />
                      </button>
                    )}
                  </td>
                </tr>
              )} />
            </tbody>
          </table>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2 text-[12px]">
            <button
              type="button"
              onClick={() => setRows((rs) => [...rs, { amt: left > 0 ? fx(left, cur) : '', date: addDays(rs[rs.length - 1]?.date || firstDate, 30), note: '' }])}
              className="inline-flex items-center gap-1 text-[#1f5fa8] font-semibold hover:underline"
              data-testid="plan-add-row"
            >
              <Plus size={13} /> Thêm lần {start + rows.length + 1}
            </button>
            <span data-testid="plan-sum">
              Tổng {rows.length} lần: <b className="tabular-nums">{fx(sum, cur)}</b> / {fx(room, cur)} {cur}
              {left > 0 && <span className="text-amber-700"> · còn {fx(left, cur)} chưa lên kế hoạch (lập sau)</span>}
            </span>
          </div>
        </div>
      )}
      <FormRow label="Hình thức dự kiến" required>
        <select value={method} onChange={(e) => setMethod(e.target.value)} className={erp.inputFull} data-testid="plan-method">
          {PAY_METHODS.map((m) => (
            <option key={m}>{m}</option>
          ))}
        </select>
      </FormRow>
      {err && (
        <p className="flex items-center gap-1 text-rose-600 font-semibold text-[12px]">
          <AlertCircle size={13} /> {err}
        </p>
      )}
    </Modal>
  );
};

/** Lần kế hoạch tiếp theo cần chi = lần sớm nhất còn chờ chi. */
const nextPlanOf = (p: Payable) => openPlansOf(p)[0];
/** Nhãn lọc cột "Kế hoạch chi lần tới". */
const nextPlanKey = (p: Payable) => {
  const pl = nextPlanOf(p);
  if (pl) return dmy(pl.date);
  if (remFxOf(p) <= 0) return 'Đã trả đủ';
  return p.plans.length ? 'Chờ CFO lên kế hoạch lần tiếp theo' : 'Chưa có kế hoạch';
};
/** Ô "Kế hoạch chi lần tới": chỉ hiện lần kế hoạch tiếp theo (Kế toán chi theo lần này). */
const NextPlanCell: React.FC<{ p: Payable }> = ({ p }) => {
  const pl = nextPlanOf(p);
  if (!pl) {
    if (remFxOf(p) <= 0) return <span className="text-slate-300">—</span>;
    return <span className="text-amber-700 font-semibold whitespace-nowrap">{p.plans.length ? 'Chờ CFO lên kế hoạch lần tiếp theo' : 'Chưa có kế hoạch'}</span>;
  }
  const no = planNoOf(p, pl.id);
  const rest = planRemOf(p, pl);
  const paid = planPaidOf(p, pl.id);
  const late = pl.date < todayIso();
  return (
    <div className="min-w-[150px] leading-tight" title={`${pl.method}${pl.note ? ` · ${pl.note}` : ''}`}>
      <div className="flex items-center gap-1.5 whitespace-nowrap">
        <span className="inline-flex h-4 items-center rounded-[3px] bg-[#1e3a5f] px-1 text-[10px] font-bold text-white">
          Lần {no}/{p.plans.length}
        </span>
        <b className={late ? 'text-rose-700' : 'text-[#1e3a5f]'}>{dmy(pl.date)}</b>
        {late && <span className="text-[10.5px] text-rose-700">quá ngày</span>}
      </div>
      <div className="tabular-nums font-semibold whitespace-nowrap mt-0.5">
        {fx(rest, p.currency)}
        {paid > 0 && <span className="font-normal text-[11px] text-amber-700"> (đã chi {fx(paid, p.currency)} / {fx(pl.amountFx, p.currency)})</span>}
      </div>
      {pl.note && <div className="text-[10.5px] text-slate-500 truncate max-w-[200px]">{pl.note}</div>}
    </div>
  );
};
/** Popup "Sửa ngày thanh toán thực tế" (CFO): chỉ đổi ngày của 1 đợt, sửa được nhiều lần, mỗi lần lưu lịch sử + lý do. */
const DateModal: React.FC<{ p: Payable; pay: ApPayment; onClose: () => void; flash: Flash }> = ({ p, pay, onClose, flash }) => {
  const user = useApUser();
  const k = p.payments.findIndex((x) => x.id === pay.id);
  const [date, setDate] = useState(pay.date);
  const [reason, setReason] = useState('');
  const past = p.history.filter((h) => h.action === 'Sửa đợt thanh toán' && h.detail.startsWith(`Đợt ${k + 1}:`) && h.detail.includes('ngày '));
  const err = !date ? 'Nhập ngày thanh toán thực tế.' : date === pay.date ? 'Ngày mới phải khác ngày hiện tại.' : '';
  const ok = () => {
    if (err) return flash(err, 'error');
    apActions.editPayment(user, p.id, pay.id, { date, amountFx: pay.amountFx, rate: pay.rate, method: pay.method, note: pay.note }, reason.trim());
    flash(`Đã sửa ngày thanh toán đợt ${k + 1} của ${p.reqCode}: ${dmy(pay.date)} → ${dmy(date)}`);
    onClose();
  };
  return (
    <Modal
      title={`Sửa ngày thanh toán thực tế — ${p.reqCode} · đợt ${k + 1}`}
      icon={CalendarClock}
      onClose={onClose}
      footer={
        <>
          <Btn onClick={onClose}>Huỷ</Btn>
          <Btn variant="primary" icon={Save} onClick={ok} disabled={!!err} data-testid="date-ok">
            Lưu ngày mới
          </Btn>
        </>
      }
    >
      <div className="grid grid-cols-2 gap-x-4 gap-y-1 bg-slate-50 border border-slate-200 rounded-[3px] px-3 py-2 text-[12px]">
        <span className="text-slate-500">Đợt</span>
        <span className="font-semibold">
          {k + 1} · {fx(pay.amountFx, p.currency)} {p.currency} · {pay.method}
        </span>
        <span className="text-slate-500">Ngày hiện tại</span>
        <span className="font-semibold">
          {dmy(pay.date)} {past.length > 0 && <span className="font-normal text-amber-700">· đã sửa {past.length} lần</span>}
        </span>
      </div>
      <FormRow label="Ngày thanh toán thực tế mới" required>
        <input type="date" value={date} onChange={(e) => setDate(e.target.value)} className={erp.inputFull} data-testid="date-new" />
      </FormRow>
      <FormRow label="Lý do" hint="Không bắt buộc — ghi vào lịch sử">
        <input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="VD: Nguồn tiền về chậm, dời ngày chi" className={erp.inputFull} data-testid="date-reason" />
      </FormRow>
      {past.length > 0 && (
        <div className="text-[11.5px] text-slate-600">
          <b>Các lần sửa ngày trước:</b>
          {past.map((h, i) => (
            <div key={i}>
              {dt(h.at)} · {h.by}: {h.detail.replace(`Đợt ${k + 1}: `, '')}
              {h.reason ? ` — ${h.reason}` : ''}
            </div>
          ))}
        </div>
      )}
      {err && date !== pay.date && (
        <p className="flex items-center gap-1 text-rose-600 font-semibold text-[12px]">
          <AlertCircle size={13} /> {err}
        </p>
      )}
    </Modal>
  );
};

/** Danh sách đợt thanh toán gọn trong 1 ô (cột Y–AB). */
const PaysCell: React.FC<{ p: Payable; part: 'date' | 'method'; onEditDate?: (pid: string) => void; canEdit?: (x: ApPayment) => boolean }> = ({ p, part, onEditDate, canEdit }) =>
  p.payments.length ? (
    <div className="space-y-0.5">
      {[...p.payments]
        .sort((a, b) => a.date.localeCompare(b.date))
        .map((x) => (
          <div key={x.id} className="whitespace-nowrap" title={`${fx(x.amountFx, p.currency)} ${p.currency} · ${x.method}${x.note ? ` · ${x.note}` : ''}`}>
            {part === 'date' ? (
              <>
                {dmy(x.date)} <span className="text-slate-500">· {fx(x.amountFx, p.currency)}</span>
                {onEditDate && (!canEdit || canEdit(x)) && (
                  <button type="button" className="ml-1 align-middle text-slate-400 hover:text-[#1f5fa8]" title="Sửa ngày thanh toán thực tế" onClick={(e) => (e.stopPropagation(), onEditDate(x.id))} data-testid={`date-${p.reqCode}-${p.payments.indexOf(x) + 1}`}>
                    <Pencil size={11} />
                  </button>
                )}
              </>
            ) : (
              x.method
            )}
          </div>
        ))}
    </div>
  ) : (
    <span className="text-slate-300">—</span>
  );


// ==========================================================================
// Tuỳ chỉnh cột hiển thị của bảng Tổng hợp (ID, Thao tác luôn hiện) — lưu theo trình duyệt
// ==========================================================================
type ColKey =
  | 'reqDate' | 'docDate' | 'due' | 'requester' | 'payee' | 'division' | 'code' | 'pname' | 'content' | 'invoice' | 'currency' | 'amount' | 'rate'
  | 'vnd' | 'paid' | 'rem' | 'company' | 'nextPlan' | 'payDate' | 'method' | 'late' | 'note' | 'source' | 'state';
const COL_GROUPS: { title: string; cols: [ColKey, string][] }[] = [
  {
    title: 'Thông tin khoản chi (cột A–X)',
    cols: [
      ['reqDate', 'Ngày đề nghị'], ['docDate', 'Ngày hoàn thiện hồ sơ'], ['due', 'Hạn thanh toán'], ['requester', 'Người đề nghị'], ['payee', 'Người nhận tiền'],
      ['division', 'Khối'], ['code', 'Mã dự án'], ['pname', 'Tên dự án'], ['content', 'Nội dung'], ['invoice', 'Số hóa đơn'], ['currency', 'Loại tiền'],
      ['amount', 'Số tiền nguyên tệ'], ['rate', 'Tỷ giá'], ['vnd', 'Quy đổi thành tiền VNĐ'], ['paid', 'Số tiền đã thanh toán'], ['rem', 'Còn phải thanh toán'], ['company', 'Công ty'],
    ],
  },
  { title: 'Kế hoạch chi (CFO)', cols: [['nextPlan', 'Kế hoạch chi']] },
  { title: 'Đã chi (cột Y–AB) và khác', cols: [['payDate', 'Ngày thanh toán thực tế'], ['method', 'Hình thức'], ['late', 'Quá hạn'], ['note', 'Ghi chú'], ['source', 'Nguồn'], ['state', 'Trạng thái']] },
];
const ALL_COLS = COL_GROUPS.flatMap((g) => g.cols.map(([k]) => k));
/** Phễu lọc gắn với cột — ẩn cột thì bỏ luôn lọc của cột đó. */
const COL_FILTER: Partial<Record<ColKey, string>> = { due: 'due', requester: 'requester', payee: 'payee', division: 'division', code: 'code', currency: 'currency', company: 'company', nextPlan: 'nextPlan', method: 'method', source: 'source', state: 'state' };
const COLS_KEY = 'imis.payable.hiddenCols';
// Chưa có lựa chọn đã lưu ⇒ mặc định "Gọn" (D-17); "Hiện tất cả" lưu [] nên vẫn hiện đủ
const COMPACT_COLS: ColKey[] = ['docDate', 'pname', 'rate', 'source'];
const loadHidden = (): ColKey[] => {
  try {
    const raw = localStorage.getItem(COLS_KEY);
    if (raw === null) return COMPACT_COLS;
    const v = JSON.parse(raw);
    return Array.isArray(v) ? v.filter((x): x is ColKey => ALL_COLS.includes(x)) : COMPACT_COLS;
  } catch {
    return COMPACT_COLS;
  }
};
const saveHidden = (h: ColKey[]) => {
  try {
    localStorage.setItem(COLS_KEY, JSON.stringify(h));
  } catch {
    /* trình duyệt chặn lưu — vẫn dùng trong phiên */
  }
};
const ColumnMenu: React.FC<{ hidden: ColKey[]; onChange: (h: ColKey[]) => void }> = ({ hidden, onChange }) => {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const h = (e: MouseEvent) => ref.current && !ref.current.contains(e.target as Node) && setOpen(false);
    document.addEventListener('mousedown', h);
    return () => document.removeEventListener('mousedown', h);
  }, [open]);
  const shown = ALL_COLS.length - hidden.length;
  return (
    <div ref={ref} className="relative">
      <Btn icon={Columns3} className="h-7" title="Ẩn / hiện cột của bảng" onClick={() => setOpen((o) => !o)} data-testid="ap-cols">
        Cột{hidden.length ? ` (${shown}/${ALL_COLS.length})` : ''}
      </Btn>
      {open && (
        <div className="absolute right-0 top-full mt-1 z-40 w-72 rounded-[4px] border border-slate-300 bg-white shadow-lg text-[12.5px]" data-testid="ap-cols-menu">
          <div className="flex items-center justify-between gap-2 px-3 py-1.5 border-b border-slate-200 bg-[#f3f6fa]">
            <b className="text-[#1e3a5f]">Cột hiển thị</b>
            <span className="flex gap-2 text-[12px]">
              <button type="button" className="text-[#1f5fa8] hover:underline" onClick={() => onChange([])} data-testid="ap-cols-all">
                Hiện tất cả
              </button>
              <button type="button" className="text-[#1f5fa8] hover:underline" onClick={() => onChange(COMPACT_COLS)} title="Ẩn bớt các cột ít dùng: Ngày hoàn thiện hồ sơ, Tên dự án, Tỷ giá, Nguồn" data-testid="ap-cols-compact">
                Gọn
              </button>
            </span>
          </div>
          <div className="max-h-[60vh] overflow-auto py-1">
            <p className="px-3 py-1 text-[11px] text-slate-500">ID và Thao tác luôn hiện. Lưu theo trình duyệt này.</p>
            {COL_GROUPS.map((g) => {
              const all = g.cols.every(([k]) => !hidden.includes(k));
              return (
                <div key={g.title} className="py-0.5">
                  <label className="flex items-center gap-2 px-3 py-1 font-semibold text-slate-600 bg-slate-50 cursor-pointer">
                    <input type="checkbox" checked={all} onChange={(e) => onChange(e.target.checked ? hidden.filter((k) => !g.cols.some(([c]) => c === k)) : [...new Set([...hidden, ...g.cols.map(([c]) => c)])])} />
                    {g.title}
                  </label>
                  {g.cols.map(([k, l]) => (
                    <label key={k} className="flex items-center gap-2 pl-7 pr-3 py-0.5 hover:bg-[#eaf2fc] cursor-pointer">
                      <input type="checkbox" checked={!hidden.includes(k)} onChange={(e) => onChange(e.target.checked ? hidden.filter((x) => x !== k) : [...hidden, k])} data-testid={`ap-col-${k}`} />
                      {l}
                    </label>
                  ))}
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};

/** Hỏi lại trước khi chuyển khoản chi giữa 2 tab Công nợ phải trả ⇄ Công nợ phải trả dài hạn. */
const LongTermModal: React.FC<{ p: Payable; onClose: () => void; flash: Flash }> = ({ p, onClose, flash }) => {
  const user = useApUser();
  const toLong = !p.longTerm;
  const ok = () => {
    apActions.setLongTerm(user, p.id, toLong);
    flash(`Đã chuyển ${p.reqCode} ${toLong ? 'sang Công nợ phải trả dài hạn' : 'về Công nợ phải trả'}`);
    onClose();
  };
  return (
    <Modal
      title={toLong ? 'Chuyển sang Công nợ phải trả dài hạn' : 'Chuyển về Công nợ phải trả'}
      icon={toLong ? ArrowRight : ArrowLeft}
      onClose={onClose}
      footer={
        <>
          <Btn onClick={onClose}>Huỷ</Btn>
          <Btn variant="primary" icon={toLong ? ArrowRight : ArrowLeft} onClick={ok} data-testid="long-ok">
            Xác nhận chuyển
          </Btn>
        </>
      }
    >
      <p>
        Chuyển <b>{p.reqCode}</b> {toLong ? 'sang tab Công nợ phải trả dài hạn' : 'về tab Công nợ phải trả'}?
      </p>
      <InfoLine p={p} />
      <p className="text-slate-500">Chỉ đổi chỗ trong danh sách. Kế hoạch chi, các đợt đã chi giữ nguyên; Dashboard và báo cáo vẫn tính khoản này như cũ. Có thể chuyển lại bất cứ lúc nào.</p>
    </Modal>
  );
};

// ==========================================================================
// Màn 1 — Tổng hợp
// ==========================================================================
type PayTab = 'main' | 'long' | 'dash';
const SummaryScreen: React.FC<{ onCreate: (long: boolean) => void; onOpen: (id: string) => void; onCopy: (id: string) => void; flash: Flash }> = ({ onCreate, onOpen, onCopy, flash }) => {
  const { items: everything } = usePayables();
  const { projects } = useBusinessProjects(); // chỉ để sinh dữ liệu test (prototype)
  const { currencies } = useReceivables();
  // Lọc Khối áp cho mọi thứ trên màn: KPI, số kèm lọc nhanh, lưới, dòng TỔNG, Xuất Excel
  const [block, setBlock] = useState('');
  // 3 tab: Công nợ phải trả / Công nợ phải trả dài hạn / Dashboard — nhớ tab đã chọn trên trình duyệt này
  const [tab, setTabState] = useState<PayTab>(() => {
    try {
      const t = localStorage.getItem('imis.payable.tab');
      return t === 'long' || t === 'dash' ? t : 'main';
    } catch {
      return 'main';
    }
  });
  const setTab = (t: PayTab) => {
    setTabState(t);
    try {
      localStorage.setItem('imis.payable.tab', t);
    } catch {
      /* trình duyệt chặn lưu ⇒ bỏ qua */
    }
  };
  // 2 tab danh sách dùng chung màn: chỉ khác tập khoản chi. Dashboard dùng `everything` (gồm cả 2 tab)
  const long = tab === 'long';
  const allItems = useMemo(() => everything.filter((p) => !!p.longTerm === long), [everything, long]);
  /** Lọc chuyển từ tab Dashboard (kích đúp vào thanh): chỉ hiện đúng các khoản của thanh đã chọn. */
  const [chartPick, setChartPick] = useState<{ label: string; ids: Set<string> } | null>(null);
  const blocks = useMemo(() => [...new Set([...DIVISIONS, ...allItems.map((p) => p.division)].filter(Boolean))], [allItems]);
  const items = useMemo(() => (block ? allItems.filter((p) => p.division === block) : allItems), [allItems, block]);
  const user = useApUser();
  const role = roleOf(user);
  const mobile = useIsMobile();
  const [q, setQ] = useState('');
  const [hidden, setHiddenState] = useState<ColKey[]>(loadHidden);
  const v = (k: ColKey) => !hidden.includes(k);
  const [quick, setQuick] = useState<'' | 'owing' | 'overdue' | 'today' | 'week' | 'unpaid' | 'noplan' | 'planToday' | 'plan3' | 'planned' | 'planThisWeek' | 'planThisMonth'>('');
  const [dlg, setDlg] = useState<{ k: 'pay'; id: string; planId?: string } | { k: 'plan'; id: string } | { k: 'date'; id: string; pid: string } | { k: 'long'; id: string } | { k: 'import' } | null>(null);
  const today = todayIso();
  const needle = q.trim().toLowerCase();
  const isOverdue = (p: Payable) => remFxOf(p) > 0 && !!p.dueDate && p.dueDate < today;
  /** Còn nợ, chưa có lần kế hoạch nào chờ chi ⇒ chờ CFO lên kế hoạch. */
  const isNoPlan = (p: Payable) => remFxOf(p) > 0 && !openPlansOf(p).length && unplannedOf(p) > 0;
  /** Đến hạn hôm nay: còn nợ, Hạn thanh toán = hôm nay. */
  const isToday = (p: Payable) => remFxOf(p) > 0 && p.dueDate === today;
  /** Có lần kế hoạch chi còn chờ chi, ngày dự kiến trong 7 ngày tới (từ hôm nay đến hôm nay + 7). */
  /** Có lần kế hoạch còn chờ chi, ngày dự kiến trong khoảng [from, to]. */
  const planIn = (from: string, to: string) => (p: Payable) => openPlansOf(p).some((pl) => pl.date >= from && pl.date <= to);
  const isPlanWeek = planIn(today, addDays(today, 7));
  const isPlanToday = planIn(today, today);
  const isPlan3 = planIn(today, addDays(today, 3));
  // Tuần này: Thứ 2 → Chủ nhật của tuần chứa hôm nay; Tháng này: ngày 1 → ngày cuối tháng
  const dow = (new Date(`${today}T00:00:00Z`).getUTCDay() + 6) % 7;
  const weekFrom = addDays(today, -dow);
  const weekTo = addDays(weekFrom, 6);
  const monthFrom = `${today.slice(0, 7)}-01`;
  const monthTo = addDays(`${addDays(monthFrom, 31).slice(0, 7)}-01`, -1);
  const isPlanThisWeek = planIn(weekFrom, weekTo);
  const isPlanThisMonth = planIn(monthFrom, monthTo);
  const isWeek = (p: Payable) => remFxOf(p) > 0 && !!p.dueDate && p.dueDate >= today && p.dueDate <= addDays(today, 7);
  const base = useMemo(
    () =>
      items
        .filter((p) => !chartPick || chartPick.ids.has(p.id))
        .filter((p) => !needle || [p.reqCode, p.requester, p.payee, p.bankAccount, p.bankName, p.division, p.projectCode, p.projectName, p.content, p.invoiceNo, p.company, p.note].some((v) => (v || '').toLowerCase().includes(needle)))
        .filter((p) => (quick === 'owing' ? remFxOf(p) > 0 : quick === 'overdue' ? isOverdue(p) : quick === 'today' ? isToday(p) : quick === 'week' ? isWeek(p) : quick === 'unpaid' ? !p.payments.length : quick === 'noplan' ? isNoPlan(p) : quick === 'planToday' ? isPlanToday(p) : quick === 'plan3' ? isPlan3(p) : quick === 'planThisWeek' ? isPlanThisWeek(p) : quick === 'planThisMonth' ? isPlanThisMonth(p) : quick === 'planned' ? isPlanWeek(p) : true))
        .sort((a, b) => (a.dueDate || '9999').localeCompare(b.dueDate || '9999') || b.requestDate.localeCompare(a.requestDate)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [items, needle, quick, chartPick],
  );
  const getters = useMemo(
    () => ({
      nextPlan: (p: Payable) => nextPlanKey(p),
      requester: (p: Payable) => p.requester,
      payee: (p: Payable) => p.payee,
      division: (p: Payable) => p.division,
      code: (p: Payable) => p.projectCode,
      currency: (p: Payable) => p.currency,
      company: (p: Payable) => p.company,
      due: (p: Payable) => dmy(p.dueDate),
      method: (p: Payable) => [...new Set(p.payments.map((x) => x.method))],
      state: (p: Payable) => stateOf(p),
      source: (p: Payable) => SOURCE_LABEL[p.source],
    }),
    [],
  );
  const LABEL: Record<string, string> = { nextPlan: 'Kế hoạch chi', requester: 'Người đề nghị', payee: 'Người nhận tiền', division: 'Khối', code: 'Mã dự án', currency: 'Loại tiền', company: 'Công ty', due: 'Hạn thanh toán', method: 'Hình thức', state: 'Trạng thái', source: 'Nguồn' };
  const colF = useColumnFilters<Payable>(base, getters);
  /** Tab danh sách đang / vừa xem — sang tab danh sách kia thì bỏ bộ lọc cũ (trừ khi đang lọc từ Dashboard: giữ để xem đủ khoản ở cả 2 tab). */
  const lastList = useRef<'main' | 'long'>(long ? 'long' : 'main');
  const pickTab = (t: PayTab) => {
    if (t !== 'dash' && t !== lastList.current) {
      lastList.current = t;
      if (!chartPick) (setBlock(''), setQ(''), setQuick(''), colF.clear());
    }
    setTab(t);
  };
  const setHidden = (h: ColKey[]) => {
    // ẩn cột thì bỏ luôn lọc của cột đó
    h.forEach((k) => {
      if (COL_FILTER[k]) colF.set(COL_FILTER[k]!, []);
    });
    setHiddenState(h);
    saveHidden(h);
  };
  /** Cột trước "Quy đổi VNĐ" (gộp ô TỔNG) và cột sau "Kế hoạch chi" (ô trống dòng TỔNG). */
  const LEAD: ColKey[] = ['reqDate', 'docDate', 'due', 'requester', 'payee', 'division', 'code', 'pname', 'content', 'invoice', 'currency', 'amount', 'rate'];
  const TAIL: ColKey[] = ['payDate', 'method', 'late', 'note', 'source', 'state'];
  const rows = colF.rows;
  const sum = (f: (p: Payable) => number) => rows.reduce((s, p) => s + f(p), 0);
  const tot = { vnd: sum(vndOf), paid: sum(paidVndOf), rem: sum(remVndOf) };
  const owing = items.filter((p) => remFxOf(p) > 0);
  const overdue = items.filter(isOverdue);
  const week = items.filter(isWeek);
  const dueToday = items.filter(isToday);
  // KPI hôm nay (theo toàn bộ khoản): đến hạn = Σ còn phải TT của khoản có Hạn TT hôm nay; kế hoạch = Σ còn phải chi (VNĐ) của lần chờ chi có ngày dự kiến hôm nay
  const dueTodayVnd = dueToday.reduce((s, p) => s + remVndOf(p), 0);
  const planToday = items.filter(isPlanToday);
  const planTodayVnd = planToday.reduce((s, p) => s + openPlansOf(p).filter((pl) => pl.date === today).reduce((a, pl) => a + Math.round(planRemOf(p, pl) * p.rate), 0), 0);
  const unpaid = items.filter((p) => !p.payments.length);
  const cur = dlg?.k === 'pay' ? items.find((p) => p.id === dlg.id) : undefined;
  const curPl = dlg?.k === 'plan' ? items.find((p) => p.id === dlg.id) : undefined;
  const noPlan = items.filter(isNoPlan);
  const planned = items.filter(isPlanWeek);
  const cnt = (f: (p: Payable) => boolean) => items.filter(f).length;
  const curD = dlg?.k === 'date' ? items.find((p) => p.id === dlg.id) : undefined;
  const curL = dlg?.k === 'long' ? items.find((p) => p.id === dlg.id) : undefined;
  /** Khoản còn nợ ở tab dài hạn (cùng Khối đang chọn) — nhắc trên ô số khi chưa lọc gì thêm. */
  const otherOwing = everything.filter((p) => !!p.longTerm !== long && remFxOf(p) > 0 && (!block || p.division === block));
  const noFilter = !quick && !needle && !chartPick && !colF.active.length;
  const emptyText = long && !allItems.length ? 'Chưa có công nợ phải trả dài hạn. Bấm "Dài hạn" ở một dòng của tab Công nợ phải trả để chuyển sang đây.' : 'Không có khoản chi nào phù hợp.';
  const curPay = dlg?.k === 'date' ? curD?.payments.find((x) => x.id === dlg.pid) : undefined;

  const exportXlsx = () => {
    const split = (d: string) => (d ? [Number(d.slice(8, 10)), Number(d.slice(5, 7)), Number(d.slice(0, 4))] : ['', '', '']);
    const h1 = ['', 'Ngày đề nghị', '', '', 'Ngày hoàn thiện hồ sơ', '', '', 'Hạn thanh toán', '', '', '', '', '', '', '', '', '', '', '', '', '', '', '', '', 'Ngày thanh toán thực tế', '', '', '', ''];
    const h2 = ['ID', 'Ngày', 'Tháng', 'Năm', 'Ngày', 'Tháng', 'Năm', 'Ngày', 'Tháng', 'Năm', 'Người đề nghị', 'Người nhận tiền', 'Khối', 'Mã dự án', 'Tên dự án', 'Nội dung', 'Số hóa đơn', 'Loại tiền', 'Số tiền nguyên tệ', 'Tỷ giá', 'Quy đổi thành tiền VNĐ', 'Số tiền đã thanh toán', 'Còn phải thanh toán', 'Công ty', 'Ngày', 'Tháng', 'Năm', 'Hình thức', 'Ghi chú'];
    const body = rows.map((p) => {
      const last = lastPayDate(p);
      return [p.reqCode, ...split(p.requestDate), ...split(p.docDate), ...split(p.dueDate), p.requester, p.payee, p.division, p.projectCode, p.projectName, p.content, p.invoiceNo, p.currency, p.amountFx, p.rate, vndOf(p), paidFxOf(p), remVndOf(p), p.company, ...split(last), [...new Set(p.payments.map((x) => x.method))].join(', '), p.note];
    });
    const oneCur = new Set(rows.map((p) => p.currency)).size === 1;
    const totalRow: (string | number)[] = Array(29).fill('');
    totalRow[0] = 'TỔNG';
    totalRow[20] = rows.reduce((a, p) => a + vndOf(p), 0);
    if (oneCur) totalRow[21] = rows.reduce((a, p) => a + paidFxOf(p), 0);
    totalRow[22] = rows.reduce((a, p) => a + remVndOf(p), 0);
    const ws = XLSX.utils.aoa_to_sheet([h1, h2, ...body, ...(rows.length ? [totalRow] : [])]);
    ws['!merges'] = [
      { s: { r: 0, c: 1 }, e: { r: 0, c: 3 } },
      { s: { r: 0, c: 4 }, e: { r: 0, c: 6 } },
      { s: { r: 0, c: 7 }, e: { r: 0, c: 9 } },
      { s: { r: 0, c: 24 }, e: { r: 0, c: 27 } },
    ];
    ws['!cols'] = [12, 5, 5, 6, 5, 5, 6, 5, 5, 6, 18, 28, 7, 10, 28, 36, 12, 7, 14, 9, 16, 14, 16, 7, 5, 5, 6, 14, 30].map((w) => ({ wch: w }));
    const pays = XLSX.utils.aoa_to_sheet([
      ['ID', 'Người nhận tiền', 'Đối tượng nhận tiền', 'Số tài khoản', 'Ngân hàng', 'Nội dung', 'Đợt', 'Theo kế hoạch lần', 'Ngày thanh toán thực tế', 'Số tiền nguyên tệ', 'Loại tiền', 'Tỷ giá', 'Quy đổi VNĐ', 'Hình thức', 'Ghi chú', 'Người ghi nhận'],
      ...rows.flatMap((p) => [...p.payments].sort((a, b) => a.date.localeCompare(b.date)).map((x, i) => [p.reqCode, p.payee, PAYEE_TYPE_LABEL[p.payeeType], p.bankAccount, p.bankName, p.content, i + 1, planNoOf(p, x.planId) || 'Ngoài kế hoạch', dmy(x.date), x.amountFx, p.currency, payRateOf(p, x), payVndOf(p, x), x.method, x.note || '', x.by])),
    ]);
    pays['!cols'] = [12, 28, 30, 16, 14, 36, 5, 10, 14, 14, 8, 10, 14, 14, 30, 16].map((w) => ({ wch: w }));
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, long ? 'Phải trả dài hạn' : 'Phải trả');
    XLSX.utils.book_append_sheet(wb, pays, 'Các đợt thanh toán');
    const plans = XLSX.utils.aoa_to_sheet([
      ['ID', 'Người nhận tiền', 'Nội dung', 'Lần', 'Ngày dự kiến chi', 'Số tiền kế hoạch', 'Loại tiền', 'Quy đổi VNĐ', 'Đã chi', 'Còn phải chi', 'Trạng thái', 'Hình thức dự kiến', 'Ghi chú', 'Người lập'],
      ...rows.flatMap((p) => p.plans.map((pl, i) => [p.reqCode, p.payee, p.content, i + 1, dmy(pl.date), pl.amountFx, p.currency, Math.round(pl.amountFx * p.rate), planPaidOf(p, pl.id), planRemOf(p, pl), planStateOf(p, pl), pl.method, pl.note || '', pl.by])),
    ]);
    plans['!cols'] = [12, 28, 36, 5, 14, 14, 8, 14, 14, 14, 12, 14, 30, 12].map((w) => ({ wch: w }));
    XLSX.utils.book_append_sheet(wb, plans, 'Kế hoạch chi');
    XLSX.writeFile(wb, `${long ? 'Cong-no-phai-tra-dai-han' : 'Cong-no-phai-tra'}_${today}.xlsx`);
    flash(`Đã xuất ${rows.length} dòng ra Excel (đúng mẫu "Phải trả" + sheet các đợt thanh toán, kế hoạch chi)`);
  };

  const th = `${erp.th} border-t-0 align-middle`;
  const thF = (label: string, key: string, cls = '') => (
    <th className={`${th} ${cls}`}>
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
        title="Công nợ phải trả"
        actions={
          <>
            <UserSelect />
            {/* Mobile: Import / Xuất Excel chỉ dùng trên máy tính */}
            {canEditLine(user) && !mobile && (
              <Btn icon={Upload} onClick={() => setDlg({ k: 'import' })} data-testid="ap-import">
                Import Excel
              </Btn>
            )}
            {!mobile && (
            <Btn icon={Download} onClick={exportXlsx} data-testid="ap-export">
              Xuất Excel
            </Btn>
            )}
            {canEditLine(user) && (
              <Btn variant="primary" icon={Plus} onClick={() => onCreate(long)} data-testid="ap-create">
                Tạo khoản chi
              </Btn>
            )}
          </>
        }
      />
      <FolderTabs
        tabs={[
          { key: 'main' as PayTab, label: 'Công nợ phải trả', icon: Wallet },
          { key: 'long' as PayTab, label: `Công nợ phải trả dài hạn (${everything.filter((p) => p.longTerm).length})`, icon: CalendarClock },
          { key: 'dash' as PayTab, label: 'Dashboard', icon: BarChart3 },
        ]}
        value={tab}
        onChange={pickTab}
      />
      {tab === 'dash' && (
        <PayableDashboard
          items={everything}
          tools={
            // @an-giao-dien CHỈ-PROTOTYPE: thêm / bỏ dữ liệu test nhiều khoản để xem Dashboard khi dữ liệu lớn.
            hasTestPayables(everything) ? (
              <button type="button" className="px-2 py-0.5 rounded-[4px] border border-amber-300 bg-amber-50 text-amber-800 hover:bg-amber-100" onClick={removeTestPayables} data-testid="ap-test-remove">
                Bỏ dữ liệu test
              </button>
            ) : (
              <button type="button" className="px-2 py-0.5 rounded-[4px] border border-slate-300 bg-white text-[#1f5fa8] hover:bg-sky-50" onClick={() => addTestPayables(projects, (c) => currencies.find((x) => x.code === c)?.refRate || 0)} data-testid="ap-test-add">
                + Dữ liệu test (150 khoản)
              </button>
            )
          }
          onPick={(label, ids, div) => {
            // Đưa các khoản của cột / miếng đã chọn sang tab danh sách, đặt Khối theo biểu đồ, bỏ các lọc khác
            setBlock(div || '');
            setQuick('');
            setQ('');
            setChartPick({ label, ids: new Set(ids) });
            // Toàn khoản dài hạn ⇒ mở tab dài hạn; có cả 2 loại ⇒ mở tab phải trả, nhãn lọc có đường dẫn sang tab kia
            const t = ids.length > 0 && ids.every((id) => everything.find((p) => p.id === id)?.longTerm) ? 'long' : 'main';
            lastList.current = t;
            setTab(t);
          }}
        />
      )}
      <div className={`space-y-2 sm:space-y-3 ${tab === 'dash' ? 'hidden' : ''}`}>
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5">
        <KpiBox label={long ? 'Tổng các khoản chi dài hạn (VNĐ)' : 'Tổng các khoản chi (VNĐ)'} value={fmt(tot.vnd)} valueText={fmt(tot.vnd)} sub={`${rows.length} khoản · Σ Số tiền nguyên tệ × Tỷ giá`} />
        <KpiBox
          label={long ? 'Công nợ dài hạn còn phải trả' : 'Công nợ còn phải trả'}
          value={fmt(tot.rem)}
          valueText={fmt(tot.rem)}
          tone={tot.rem ? 'bad' : 'good'}
          sub={!long && noFilter && otherOwing.length ? `Chưa gồm ${otherOwing.length} khoản dài hạn (${fmt(otherOwing.reduce((s, p) => s + remVndOf(p), 0))}) — bấm để lọc` : 'Σ Còn phải thanh toán = (Số tiền nguyên tệ − Đã TT) × Tỷ giá — bấm để lọc'}
          onClick={() => setQuick((v) => (v === 'owing' ? '' : 'owing'))}
          active={quick === 'owing'}
        />
        <KpiBox
          label="Công nợ phải trả đến hạn hôm nay"
          value={fmt(dueTodayVnd)}
          valueText={fmt(dueTodayVnd)}
          tone={dueToday.length ? 'bad' : 'good'}
          sub={dueToday.length ? `${dueToday.length} khoản có Hạn thanh toán hôm nay — bấm để lọc` : 'Không có khoản đến hạn hôm nay'}
          onClick={() => setQuick((v) => (v === 'today' ? '' : 'today'))}
          active={quick === 'today'}
        />
        <KpiBox
          label="Công nợ phải trả có kế hoạch thanh toán hôm nay"
          value={fmt(planTodayVnd)}
          valueText={fmt(planTodayVnd)}
          tone={planToday.length ? 'bad' : 'good'}
          sub={planToday.length ? `${planToday.length} khoản có kế hoạch chi hôm nay — bấm để lọc` : 'Không có kế hoạch chi hôm nay'}
          onClick={() => setQuick((v) => (v === 'planToday' ? '' : 'planToday'))}
          active={quick === 'planToday'}
        />
      </div>

      <Panel
        title={long ? 'Tổng hợp khoản chi dài hạn' : 'Tổng hợp khoản chi'}
        icon={Wallet}
        noPad
        footer="Quy đổi VNĐ = Số tiền nguyên tệ × Tỷ giá · Số tiền đã thanh toán = Σ các đợt quy đổi VNĐ (số tiền đợt × tỷ giá ngày chi) · Còn phải thanh toán = (Số tiền nguyên tệ − Đã thanh toán) × Tỷ giá. Cột nền vàng: Kế hoạch chi = lần kế hoạch tiếp theo (sớm nhất còn chờ chi) do CFO lập bằng nút Kế hoạch (Lần 2/3 = lần 2 trên tổng 3 lần; số tiền = còn phải chi của lần đó; dòng TỔNG quy đổi VNĐ); xem đủ các lần trong chi tiết; Ngày thanh toán thực tế, Hình thức = các đợt đã chi — 1 dòng có nhiều đợt. Bấm 1 dòng để xem chi tiết. ĐVT: VNĐ."
      >
        <div className="flex flex-wrap items-center gap-2 px-3 py-2 border-b border-slate-200 text-[12px]">
          <span className="relative max-md:w-full">
            <Search size={13} className="absolute left-2 top-1/2 -translate-y-1/2 text-slate-400" />
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Tìm ID, người nhận tiền, dự án, nội dung, số HĐ…" className={`${erp.input} h-7 max-md:h-9 w-80 max-md:w-full pl-7`} data-testid="ap-search" />
          </span>
          <label className="flex items-center gap-1.5 text-slate-600 max-md:w-full">
            <Filter size={13} className={quick ? 'text-[#1f5fa8]' : 'text-slate-400'} />
            Lọc nhanh
            <select
              value={quick}
              onChange={(e) => setQuick(e.target.value as typeof quick)}
              className={`${erp.input} h-7 max-md:h-9 w-72 max-md:w-auto max-md:flex-1 min-w-0 ${quick ? '!border-[#1f5fa8] bg-[#eef4fb] font-semibold text-[#1e3a5f]' : ''}`}
              data-testid="ap-quick"
            >
              <option value="">— Tất cả khoản chi —</option>
              {(
                [
                  [
                    'Theo hạn thanh toán',
                    [
                      ['owing', `Còn phải thanh toán (${owing.length})`],
                      ['overdue', `Quá hạn chưa trả đủ (${overdue.length})`],
                      ['today', `Đến hạn hôm nay (${dueToday.length})`],
                      ['week', `Đến hạn trong 7 ngày (${week.length})`],
                      ['unpaid', `Chưa thanh toán đợt nào (${unpaid.length})`],
                    ],
                  ],
                  [
                    'Theo kế hoạch chi (CFO)',
                    [
                      ['planToday', `Kế hoạch chi hôm nay (${cnt(isPlanToday)})`],
                      ['plan3', `Kế hoạch chi trong 3 ngày tới (${cnt(isPlan3)})`],
                      ['planned', `Kế hoạch chi trong 7 ngày tới (${planned.length})`],
                      ['planThisWeek', `Kế hoạch chi trong tuần này (${cnt(isPlanThisWeek)}) — ${dmy(weekFrom).slice(0, 5)}–${dmy(weekTo).slice(0, 5)}`],
                      ['planThisMonth', `Kế hoạch chi trong tháng này (${cnt(isPlanThisMonth)}) — tháng ${today.slice(5, 7)}/${today.slice(0, 4)}`],
                      ['noplan', `Chờ CFO lên kế hoạch (${noPlan.length})`],
                    ],
                  ],
                ] as const
              ).map(([g, opts]) => (
                <optgroup key={g} label={g}>
                  {opts.map(([k, l]) => (
                    <option key={k} value={k}>
                      {l}
                    </option>
                  ))}
                </optgroup>
              ))}
            </select>
          </label>
          {quick && (
            <button type="button" className="text-[12px] text-[#1f5fa8] hover:underline" onClick={() => setQuick('')} data-testid="ap-quick-clear">
              Bỏ lọc
            </button>
          )}
          <label className="flex items-center gap-1.5 text-slate-600 max-md:w-full">
            Khối
            <select
              value={block}
              onChange={(e) => setBlock(e.target.value)}
              className={`${erp.input} h-7 max-md:h-9 w-40 max-md:flex-1 min-w-0 ${block ? '!border-[#1f5fa8] bg-[#eef4fb] font-semibold text-[#1e3a5f]' : ''}`}
              data-testid="ap-block"
            >
              <option value="">— Tất cả khối —</option>
              {blocks.map((b) => (
                <option key={b} value={b}>
                  {b} ({allItems.filter((p) => p.division === b).length})
                </option>
              ))}
            </select>
          </label>
          {chartPick && (
            <span className="inline-flex items-center gap-1 rounded-[3px] border border-amber-300 bg-amber-50 px-2 h-7 text-[12px] text-amber-800 max-w-full" data-testid="ap-chart-pick">
              <BarChart3 size={13} className="shrink-0" />
              <span className="truncate">Lọc từ Dashboard: {chartPick.label}</span>
              {everything.some((p) => !!p.longTerm !== long && chartPick.ids.has(p.id)) && (
                <button type="button" className="shrink-0 underline" onClick={() => pickTab(long ? 'main' : 'long')} data-testid="ap-chart-pick-other">
                  {everything.filter((p) => !!p.longTerm !== long && chartPick.ids.has(p.id)).length} khoản ở tab {long ? 'phải trả' : 'dài hạn'}
                </button>
              )}
              <button type="button" className="px-1 text-amber-700 hover:text-rose-600" onClick={() => setChartPick(null)} title="Bỏ lọc từ Dashboard" data-testid="ap-chart-pick-clear">
                ✕
              </button>
            </span>
          )}
          <span className="ml-auto text-slate-500">{rows.length} khoản</span>
          {!mobile && <ColumnMenu hidden={hidden} onChange={setHidden} />}
        </div>
        <div className="flex flex-wrap items-center gap-2 px-3 py-1.5 border-b border-slate-200 bg-indigo-50/80 text-[11.5px] text-indigo-900" data-testid="ap-role-info">
          <UserCog size={13} className="shrink-0" />
          {mobile ? (
            <span>
              Đang dùng với tư cách <b>{user}</b>
              {role === 'bod' ? ' — chỉ xem.' : role === 'cfo' ? ' — lên kế hoạch chi, chi tiền.' : role === 'accountant' ? ' — chi tiền theo kế hoạch.' : ' — xem, ghi chú.'}
            </span>
          ) : role === 'accountant' ? (
            <span>
              <b>Kế toán</b>: tạo, sửa, xoá, import dòng công nợ (cột A–X), ghi chú; bấm <b>Chi tiền</b> theo <b>kế hoạch chi</b> CFO đã lập — chọn lần kế hoạch, chi tối đa số còn lại của lần đó (chi thiếu thì phần còn lại vẫn chờ ở lần đó). Dòng chưa có kế hoạch thì chưa chi được. Sửa / xoá được đợt chi do mình ghi.
            </span>
          ) : role === 'cfo' ? (
            <span>
              <b>CFO</b>: bấm <b>Kế hoạch</b> để lên kế hoạch cho từng dòng — <b>chi toàn bộ</b> (1 lần) hoặc <b>chi một phần</b> chia thành lần 1, 2, 3… (mỗi lần số tiền + ngày dự kiến); bảng hiện lần kế hoạch tiếp theo cần chi; Kế toán công nợ chi theo kế hoạch. CFO vẫn tự bấm <b>Chi tiền</b> được (theo kế hoạch hoặc ngoài kế hoạch cho phần chưa lên kế hoạch), sửa / xoá mọi đợt chi, sửa ngày chi bằng biểu tượng bút. Thông tin A–X chỉ xem.
            </span>
          ) : role === 'bod' ? (
            <span>
              <b>BOD</b>: xem toàn bộ khoản chi, kế hoạch chi, các đợt đã chi và xuất Excel — chỉ xem, không ghi.
            </span>
          ) : (
            <span>
              <b>Nhóm Tài chính</b>: xem toàn bộ và nhập <b>Ghi chú</b> trong chi tiết từng dòng. CFO lên kế hoạch chi, Kế toán công nợ chi tiền theo kế hoạch.
            </span>
          )}
          <button
            type="button"
            className="ml-auto h-6 px-2 rounded-[3px] border border-indigo-300 bg-white text-indigo-800 font-semibold hover:bg-indigo-100"
            onClick={() => setApUser(role === 'cfo' ? 'Kế toán công nợ' : 'CFO')}
            data-testid="ap-as-cfo"
          >
            {role === 'cfo' ? 'Thử với tư cách Kế toán công nợ để chi tiền' : 'Thử với tư cách CFO để lên kế hoạch'}
          </button>
        </div>
        {colF.active.length > 0 && <ColumnFilterBar active={colF.active} filters={colF.filters} labelOf={(k) => LABEL[k] || k} onRemove={(k) => colF.set(k, [])} onClear={colF.clear} className="border-b border-slate-200" />}
        {mobile ? (
          // Mobile: mỗi khoản chi 1 thẻ — bấm thẻ mở chi tiết; Chi tiền / Kế hoạch ở chân thẻ
          <div className="p-2 bg-[#eef1f5]">
            <MobileCardList
              rows={rows}
              testId="ap-cards"
              empty={emptyText}
              total={
                rows.length > 0 && (
                  <>
                    <div className="font-bold mb-1">TỔNG ({rows.length} khoản)</div>
                    <TotalLine items={[{ label: 'Quy đổi VNĐ', value: fmt(tot.vnd) }, { label: 'Còn phải TT', value: <span className="text-rose-700">{fmt(tot.rem)}</span> }, { label: 'Đã TT', value: fmt(tot.paid) }]} />
                  </>
                )
              }
              card={(p) => {
                const rem = remFxOf(p);
                const od = isOverdue(p);
                const gate = payGate(p, user);
                const planBtn = canPlan(user) && (unplannedOf(p) > 0 || p.plans.length > 0);
                return {
                  key: p.id,
                  testId: `ap-card-${p.reqCode}`,
                  accent: od ? 'red' : undefined,
                  onClick: () => onOpen(p.id),
                  title: p.payee,
                  sub: (
                    <>
                      <span className={erp.code}>{p.reqCode}</span> · {p.division} · {p.projectCode || '—'} · {p.company}
                    </>
                  ),
                  tags: <Tag cls={STATE_CLS[stateOf(p)]}>{stateOf(p)}</Tag>,
                  fields: [
                    { label: 'Quy đổi VNĐ', value: fmt(vndOf(p)), num: true, strong: true },
                    { label: 'Còn phải TT', value: <span className={rem ? 'text-rose-700' : 'text-slate-400'}>{fmt(remVndOf(p))}</span>, num: true, strong: true },
                    { label: 'Hạn thanh toán', value: dmy(p.dueDate) },
                    { label: 'Quá hạn', value: <LateCell p={p} /> },
                    ...(p.currency !== 'VND' ? [{ label: `Nguyên tệ (${p.currency})`, value: fx(p.amountFx, p.currency), num: true }, { label: 'Tỷ giá', value: fx(p.rate), num: true }] : []),
                    { label: 'Kế hoạch chi', value: <NextPlanCell p={p} />, wide: true },
                    { label: 'Nội dung', value: p.content, wide: true },
                  ],
                  actions: (planBtn || gate.ok || canEditLine(user)) && (
                    <>
                      {canEditLine(user) && (
                        <Btn icon={Copy} onClick={() => onCopy(p.id)} data-testid={`m-copy-${p.reqCode}`}>
                          Nhân bản
                        </Btn>
                      )}
                      {canEditLine(user) && (long || rem > 0) && (
                        <Btn icon={long ? ArrowLeft : ArrowRight} onClick={() => setDlg({ k: 'long', id: p.id })} data-testid={`m-long-${p.reqCode}`}>
                          {long ? 'Về phải trả' : 'Dài hạn'}
                        </Btn>
                      )}
                      {planBtn && (
                        <Btn icon={CalendarPlus} onClick={() => (unplannedOf(p) ? setDlg({ k: 'plan', id: p.id }) : onOpen(p.id))} data-testid={`m-plan-${p.reqCode}`}>
                          Kế hoạch{p.plans.length ? ` (${p.plans.length})` : ''}
                        </Btn>
                      )}
                      {gate.ok && (
                        <Btn variant="success" icon={HandCoins} onClick={() => setDlg({ k: 'pay', id: p.id })} data-testid={`m-pay-${p.reqCode}`}>
                          Chi tiền
                        </Btn>
                      )}
                    </>
                  ),
                };
              }}
            />
          </div>
        ) : (
        <div className="overflow-auto max-h-[calc(100vh-330px)]">
          <table className={erp.table} data-testid="ap-table">
            <thead className="sticky top-0 z-10">
              <tr>
                <th className={`${th} border-l-0 text-left`}>ID</th>
                {v('reqDate') && <th className={`${th} text-center`}>Ngày đề nghị</th>}
                {v('docDate') && <th className={`${th} text-center`}>Ngày hoàn thiện hồ sơ</th>}
                {v('due') && thF('Hạn thanh toán', 'due', 'text-center')}
                {v('requester') && thF('Người đề nghị', 'requester', 'text-left')}
                {v('payee') && thF('Người nhận tiền', 'payee', 'text-left')}
                {v('division') && thF('Khối', 'division', 'text-center')}
                {v('code') && thF('Mã dự án', 'code', 'text-left')}
                {v('pname') && <th className={`${th} text-left`}>Tên dự án</th>}
                {v('content') && <th className={`${th} text-left`}>Nội dung</th>}
                {v('invoice') && <th className={`${th} text-center`}>Số hóa đơn</th>}
                {v('currency') && thF('Loại tiền', 'currency', 'text-center')}
                {v('amount') && <th className={`${th} text-right`}>Số tiền nguyên tệ</th>}
                {v('rate') && <th className={`${th} text-right`}>Tỷ giá</th>}
                {v('vnd') && <th className={`${th} text-right`}>Quy đổi thành tiền VNĐ</th>}
                {v('paid') && <th className={`${th} text-right`}>Số tiền đã thanh toán</th>}
                {v('rem') && <th className={`${th} text-right`}>Còn phải thanh toán</th>}
                {v('company') && thF('Công ty', 'company', 'text-center')}
                {v('nextPlan') && thF('Kế hoạch chi', 'nextPlan', `text-left ${CFO_TH}`)}
                {v('payDate') && (
                  <th className={`${th} text-left ${CFO_TH}`} title="Ngày chi thực tế từng đợt — nhiều đợt / dòng">
                    Ngày thanh toán thực tế
                  </th>
                )}
                {v('method') && (
                  <th className={`${th} text-left ${CFO_TH}`}>
                    <span className="inline-flex items-center gap-1">
                      Hình thức
                      {colF.funnel('method', 'Hình thức')}
                    </span>
                  </th>
                )}
                {v('late') && <th className={`${th} text-center`}>Quá hạn</th>}
                {v('note') && <th className={`${th} text-left`}>Ghi chú</th>}
                {v('source') && thF('Nguồn', 'source', 'text-left')}
                {v('state') && thF('Trạng thái', 'state', 'text-left')}
                <th className={`${th} border-r-0 text-center sticky right-0 z-20 ${PIN_SHADOW}`}>Thao tác</th>
              </tr>
            </thead>
            <tbody>
              <PagedRows rows={rows} render={(p) => {
                const rem = remFxOf(p);
                const od = isOverdue(p);
                const gate = payGate(p, user);
                return (
                  <tr key={p.id} className={`${erp.tr} group cursor-pointer ${od ? '!bg-rose-50/60 hover:!bg-rose-50' : ''}`} onClick={() => onOpen(p.id)} data-testid={`ap-row-${p.reqCode}`}>
                    <td className={`${erp.td} border-l-0 ${erp.code} whitespace-nowrap`}>{p.reqCode}</td>
                    {v('reqDate') && <td className={`${erp.td} text-center whitespace-nowrap`}>{dmy(p.requestDate)}</td>}
                    {v('docDate') && <td className={`${erp.td} text-center whitespace-nowrap`}>{dmy(p.docDate)}</td>}
                    {v('due') && <td className={`${erp.td} text-center whitespace-nowrap font-semibold`}>{dmy(p.dueDate)}</td>}
                    {v('requester') && <td className={`${erp.td} whitespace-nowrap`}>{p.requester}</td>}
                    {v('payee') && (
                      <td className={`${erp.td} min-w-[170px]`}>
                        {p.payee}
                        <span className="block text-[11px] text-slate-500 leading-tight mt-0.5">
                          {PAYEE_TYPE_SHORT[p.payeeType]}
                          {p.bankAccount ? <> · <span className="font-mono">{p.bankAccount}</span> · {p.bankName}</> : ' · chưa có tài khoản'}
                        </span>
                      </td>
                    )}
                    {v('division') && <td className={`${erp.td} text-center font-semibold`}>{p.division}</td>}
                    {v('code') && <td className={`${erp.td} ${erp.code} whitespace-nowrap`}>{p.projectCode}</td>}
                    {v('pname') && <td className={`${erp.td} min-w-[160px]`}>{p.projectName}</td>}
                    {v('content') && <td className={`${erp.td} min-w-[200px]`}>{p.content}</td>}
                    {v('invoice') && <td className={`${erp.td} text-center font-mono whitespace-nowrap`}>{p.invoiceNo || <span className="text-slate-300">—</span>}</td>}
                    {v('currency') && <td className={`${erp.td} text-center`}>{p.currency}</td>}
                    {v('amount') && <td className={`${erp.td} ${erp.num}`}>{fx(p.amountFx, p.currency)}</td>}
                    {v('rate') && <td className={`${erp.td} ${erp.num}`}>{fx(p.rate)}</td>}
                    {v('vnd') && <td className={`${erp.td} ${erp.num} font-semibold`}>{fmt(vndOf(p))}</td>}
                    {v('paid') && <td className={`${erp.td} ${erp.num} text-emerald-700`} title={`${fx(paidFxOf(p), p.currency)} ${p.currency}`}>{fmt(paidVndOf(p))}</td>}
                    {v('rem') && <td className={`${erp.td} ${erp.num} font-semibold ${rem ? 'text-rose-700' : 'text-slate-400'}`}>{fmt(remVndOf(p))}</td>}
                    {v('company') && <td className={`${erp.td} text-center font-semibold`}>{p.company}</td>}
                    {v('nextPlan') && (
                      <td className={`${erp.td} bg-[#fffaf0]`} data-testid={`ap-next-${p.reqCode}`}>
                        <NextPlanCell p={p} />
                      </td>
                    )}
                    {v('payDate') && (
                      <td className={`${erp.td} bg-[#fffaf0]`} data-testid={`ap-pays-${p.reqCode}`}>
                        <PaysCell p={p} part="date" onEditDate={canPay(user) ? (pid) => setDlg({ k: 'date', id: p.id, pid }) : undefined} canEdit={(x) => canEditPayment(user, x)} />
                      </td>
                    )}
                    {v('method') && (
                      <td className={`${erp.td} bg-[#fffaf0]`}>
                        <PaysCell p={p} part="method" />
                      </td>
                    )}
                    {v('late') && (
                      <td className={`${erp.td} text-center whitespace-nowrap`}>
                        <LateCell p={p} />
                      </td>
                    )}
                    {v('note') && <td className={`${erp.td} min-w-[150px] text-slate-600`}>{p.note}</td>}
                    {v('source') && <td className={`${erp.td} whitespace-nowrap text-slate-500`}>{SOURCE_LABEL[p.source]}</td>}
                    {v('state') && (
                      <td className={erp.td}>
                        <Tag cls={STATE_CLS[stateOf(p)]}>{stateOf(p)}</Tag>
                      </td>
                    )}
                    <td className={`${erp.td} border-r-0 whitespace-nowrap sticky right-0 z-[1] ${PIN_SHADOW} ${od ? 'bg-[#fef5f6]' : 'bg-white group-even:bg-[#f9fafb]'} group-hover:bg-[#eaf2fc]`} onClick={(e) => e.stopPropagation()}>
                      <span className="flex items-center gap-1">
                        <Btn
                          variant="success"
                          icon={HandCoins}
                          className="h-6 !px-2 text-[11.5px]"
                          disabled={!gate.ok}
                          title={gate.ok ? (openPlansOf(p).length ? `Chi tiền theo kế hoạch — ${openPlansOf(p).length} lần chờ chi` : `Chi tiền — còn phải chi ${fx(rem, p.currency)} ${p.currency}`) : gate.why}
                          onClick={() => setDlg({ k: 'pay', id: p.id })}
                          data-testid={`pay-${p.reqCode}`}
                        >
                          Chi tiền
                        </Btn>
                        {canPlan(user) ? (
                          <span className="relative inline-flex">
                            <Btn
                              icon={CalendarPlus}
                              className="h-6 !px-2 text-[11.5px]"
                              disabled={!unplannedOf(p) && !p.plans.length}
                              title={
                                unplannedOf(p)
                                  ? `Lên kế hoạch chi — ${p.plans.length ? `đã có ${p.plans.length} lần, ` : ''}chưa lên kế hoạch ${fx(unplannedOf(p), p.currency)} ${p.currency}`
                                  : p.plans.length
                                    ? `Đã lên kế hoạch hết (${p.plans.length} lần) — mở chi tiết để xem / sửa từng lần`
                                    : 'Đã trả đủ'
                              }
                              onClick={() => (unplannedOf(p) ? setDlg({ k: 'plan', id: p.id }) : onOpen(p.id))}
                              data-testid={`plan-${p.reqCode}`}
                            >
                              Kế hoạch
                            </Btn>
                            {p.plans.length > 0 && (
                              <span
                                className="pointer-events-none absolute -top-1.5 -right-1.5 min-w-[16px] h-4 px-1 rounded-full bg-rose-600 text-white text-[10px] font-bold leading-4 text-center ring-2 ring-white"
                                title={`${p.plans.length} lần kế hoạch`}
                                data-testid={`plan-badge-${p.reqCode}`}
                              >
                                {p.plans.length}
                              </span>
                            )}
                          </span>
                        ) : (
                          <Btn icon={canEditLine(user) ? Pencil : FileText} className="h-6 !px-2 text-[11.5px]" onClick={() => onOpen(p.id)}>
                            {canEditLine(user) ? 'Chi tiết / Sửa' : 'Chi tiết'}
                          </Btn>
                        )}
                        {canEditLine(user) && (
                          <Btn icon={Copy} className="h-6 !px-2 text-[11.5px]" title="Nhân bản — mở màn Tạo khoản chi điền sẵn dữ liệu của dòng này để sửa" onClick={() => onCopy(p.id)} aria-label="Nhân bản" data-testid={`copy-${p.reqCode}`} />
                        )}
                        {canEditLine(user) && (
                          <Btn
                            icon={long ? ArrowLeft : ArrowRight}
                            className="h-6 !px-2 text-[11.5px]"
                            disabled={!long && !rem}
                            title={long ? 'Chuyển về Công nợ phải trả' : rem ? 'Chuyển sang Công nợ phải trả dài hạn' : 'Đã trả đủ'}
                            aria-label={long ? 'Chuyển về Công nợ phải trả' : 'Chuyển sang Công nợ phải trả dài hạn'}
                            onClick={() => setDlg({ k: 'long', id: p.id })}
                            data-testid={`long-${p.reqCode}`}
                          >
                            {long ? 'Về phải trả' : 'Dài hạn'}
                          </Btn>
                        )}
                      </span>
                    </td>
                  </tr>
                );
              }} />
              {!rows.length && (
                <tr>
                  <td colSpan={2 + ALL_COLS.length - hidden.length} className={`${erp.td} border-x-0 py-8 text-center text-slate-400`}>
                    {emptyText}
                  </td>
                </tr>
              )}
            </tbody>
            {rows.length > 0 && (
              <tfoot className="sticky bottom-0">
                <tr className={erp.totalRow}>
                  <td colSpan={1 + LEAD.filter(v).length} className={`${erp.td} border-l-0 whitespace-nowrap`}>
                    TỔNG ({rows.length} khoản)
                  </td>
                  {v('vnd') && <td className={`${erp.td} ${erp.num}`}>{fmt(tot.vnd)}</td>}
                  {v('paid') && (
                    <td className={`${erp.td} ${erp.num}`} title="Quy đổi VNĐ">
                      {fmt(tot.paid)}
                    </td>
                  )}
                  {v('rem') && <td className={`${erp.td} ${erp.num}`}>{fmt(tot.rem)}</td>}
                  {v('company') && <td className={erp.td} />}
                  {v('nextPlan') && (
                    <td className={`${erp.td} ${erp.num}`} title="Còn phải chi theo kế hoạch lần tới (quy đổi VNĐ)">
                      {fmt(rows.reduce((t, p) => t + (nextPlanOf(p) ? planRemOf(p, nextPlanOf(p)!) * p.rate : 0), 0))}
                    </td>
                  )}
                  {TAIL.filter(v).length > 0 && <td colSpan={TAIL.filter(v).length} className={erp.td} />}
                  <td className={`${erp.td} border-r-0 sticky right-0 z-[1] bg-[#fff6d6] ${PIN_SHADOW}`} />
                </tr>
              </tfoot>
            )}
          </table>
        </div>
        )}
      </Panel>
      </div>
      {cur && <PayModal p={cur} planId={dlg?.k === 'pay' ? dlg.planId : undefined} onClose={() => setDlg(null)} flash={flash} />}
      {curPl && <PlanAddModal p={curPl} onClose={() => setDlg(null)} flash={flash} />}
      {curD && curPay && <DateModal p={curD} pay={curPay} onClose={() => setDlg(null)} flash={flash} />}
      {curL && <LongTermModal p={curL} onClose={() => setDlg(null)} flash={flash} />}
      {dlg?.k === 'import' && <ImportModal longTerm={long} onClose={() => setDlg(null)} flash={flash} />}
    </>
  );
};

// ==========================================================================
// Popup "Thêm loại tiền tệ" (nút + cạnh ô Loại tiền) — dùng chung danh mục loại tiền với Công nợ phải thu
// ==========================================================================
const CurrencyModal: React.FC<{ user: string; onClose: () => void; onAdded: (c: CurrencyDef) => void; flash: Flash }> = ({ user, onClose, onAdded, flash }) => {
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
    addCurrency(def, user);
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
      <FormRow label="Tỷ giá tham khảo" hint={`VNĐ / 1 ${c.code || 'đơn vị'} — điền sẵn khi chọn loại tiền, sửa được trên từng khoản chi`}>
        <input value={rate} onChange={(e) => setRate(e.target.value)} onBlur={() => refRate != null && setRate(fmt(refRate))} placeholder="Không bắt buộc" className={`${erp.inputFull} text-right tabular-nums`} data-testid="cur-rate" />
      </FormRow>
      {touched && err && (
        <p className="flex items-center gap-1 text-rose-600 font-semibold text-[12px]">
          <AlertCircle size={13} /> {err}
        </p>
      )}
      <div>
        <p className="text-[11.5px] text-slate-500 mb-1">Danh mục hiện có ({currencies.length}) — dùng chung với Công nợ phải thu</p>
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
// Màn 2 — Tạo / Chi tiết
// ==========================================================================
type Draft = { reqCode: string; requestDate: string; docDate: string; dueDate: string; requester: string; payee: string; payeeType: PayeeType; bankAccount: string; bankName: string; division: string; projectCode: string; content: string; invoiceNo: string; currency: string; amountFx: string; rate: string; company: string; note: string };
const toDraft = (p: Payable | undefined): Draft =>
  p
    ? { reqCode: p.reqCode, requestDate: p.requestDate, docDate: p.docDate, dueDate: p.dueDate, requester: p.requester, payee: p.payee, payeeType: p.payeeType, bankAccount: p.bankAccount, bankName: p.bankName, division: p.division, projectCode: p.projectCode, content: p.content, invoiceNo: p.invoiceNo, currency: p.currency, amountFx: fx(p.amountFx, p.currency), rate: fx(p.rate), company: p.company, note: p.note }
    : { reqCode: '', requestDate: todayIso(), docDate: todayIso(), dueDate: addDays(todayIso(), 30), requester: '', payee: '', payeeType: 'external', bankAccount: '', bankName: '', division: '', projectCode: '', content: '', invoiceNo: '', currency: 'VND', amountFx: '', rate: '1', company: 'AQT', note: '' };

/** copyId: Nhân bản — màn Tạo khoản chi điền sẵn dữ liệu của khoản copyId (ID mới, bỏ số hóa đơn; không chép đợt chi, kế hoạch chi, lịch sử). */
const FormScreen: React.FC<{ id?: string; copyId?: string; longTerm?: boolean; onBack: () => void; flash: Flash }> = ({ id, copyId, longTerm, onBack, flash }) => {
  const { items } = usePayables();
  const user = useApUser();
  const { projects } = useBusinessProjects();
  const { currencies } = useReceivables();
  const mobile = useIsMobile();
  const p = id ? items.find((x) => x.id === id) : undefined;
  const editor = canEditLine(user);
  const [editing, setEditing] = useState(!p);
  const src = !id && copyId ? items.find((x) => x.id === copyId) : undefined;
  // Nhân bản: chép dữ liệu dòng nguồn; ID (số đề nghị trên iMIS) và Số hóa đơn để trống để nhập mới
  const [f, setF] = useState<Draft>(() => (src ? { ...toDraft(src), reqCode: '', invoiceNo: '' } : toDraft(p)));
  const [touched, setTouched] = useState(false);
  const [dlg, setDlg] = useState<
    { k: 'pay'; pay?: ApPayment; planId?: string } | { k: 'plan'; plan?: ApPlan } | { k: 'delplan'; plan: ApPlan } | { k: 'date'; pay: ApPayment } | { k: 'delpay'; pay: ApPayment } | { k: 'delete' } | { k: 'currency' } | null
  >(null);
  const [note, setNote] = useState(p?.note || '');
  const [delReason, setDelReason] = useState('');
  useEffect(() => setNote(p?.note || ''), [p?.note]);
  const codes = useMemo(() => projects.filter((x) => x.masterCode).map((x) => ({ code: x.masterCode, name: x.name, division: x.division })).sort((a, b) => a.code.localeCompare(b.code)), [projects]);
  const proj = codes.find((c) => c.code === f.projectCode.trim());
  const set = (patch: Partial<Draft>) => setF((d) => ({ ...d, ...patch }));
  const amount = parseNum(f.amountFx);
  const rate = f.currency === 'VND' ? 1 : parseNum(f.rate);
  const vnd = Math.round((amount || 0) * (rate || 0));
  const paid = p ? paidFxOf(p) : 0;
  const errs: Partial<Record<keyof Draft, string>> = {
    reqCode: !f.reqCode.trim() ? 'Nhập ID.' : f.reqCode.trim().length > 50 ? 'ID tối đa 50 ký tự.' : items.some((x) => x.id !== id && x.reqCode.trim().toLowerCase() === f.reqCode.trim().toLowerCase()) ? 'ID đã có trong danh sách.' : '',
    requestDate: !f.requestDate ? 'Nhập ngày đề nghị.' : '',
    docDate: f.docDate && f.requestDate && f.docDate < f.requestDate ? 'Ngày hoàn thiện hồ sơ không được trước ngày đề nghị.' : '',
    // D-19: chặn khi tạo mới hoặc khi đổi Ngày đề nghị / Hạn TT; khoản cũ (import) sửa cột khác vẫn lưu được
    dueDate: !f.dueDate ? 'Nhập hạn thanh toán.' : f.requestDate && f.dueDate < f.requestDate && (!p || f.requestDate !== p.requestDate || f.dueDate !== p.dueDate) ? 'Hạn thanh toán không được trước Ngày đề nghị.' : '',
    // D-12: chọn nhân viên; khoản import có tên không khớp giữ nguyên tên cũ thì vẫn lưu được
    requester: !f.requester.trim() || (!EMPLOYEES.includes(f.requester) && f.requester !== p?.requester) ? 'Chọn người đề nghị.' : '',
    payee: f.payeeType === 'employee' ? (!f.payee ? 'Chọn nhân viên nhận tiền.' : !EMPLOYEES.includes(f.payee) ? 'Chọn nhân viên trong danh sách.' : '') : !f.payee.trim() ? 'Nhập tên cá nhân / tổ chức nhận tiền.' : '',
    bankAccount: f.bankAccount.trim() && !/^\d{6,20}$/.test(f.bankAccount.replace(/\s/g, '')) ? 'Số tài khoản chỉ gồm chữ số (6–20 số).' : f.bankAccount.trim() && !f.bankName.trim() ? 'Nhập ngân hàng của tài khoản.' : '',
    projectCode: f.projectCode.trim() && !proj ? 'Không tìm thấy mã dự án trong Danh sách dự án.' : '',
    division: !(proj?.division || f.division) ? 'Chọn khối.' : '',
    content: !f.content.trim() ? 'Nhập nội dung.' : '',
    amountFx: amount == null || amount <= 0 ? 'Nhập số tiền nguyên tệ lớn hơn 0.' : amount < paid - 0.005 ? `Số tiền không được nhỏ hơn số đã thanh toán (${fx(paid, f.currency)}).` : p && amount < plannedFxOf(p) + freePaidOf(p) - 0.005 ? `Số tiền không được nhỏ hơn tổng kế hoạch chi CFO đã lập (${fx(plannedFxOf(p) + freePaidOf(p), f.currency)}) — CFO sửa kế hoạch trước.` : '',
    rate: f.currency !== 'VND' && (rate == null || rate <= 0) ? 'Nhập tỷ giá lớn hơn 0.' : '',
    company: !f.company ? 'Chọn công ty.' : '',
  };
  const currencyLocked = !!p && (p.plans.length > 0 || p.payments.length > 0);
  const firstErr = Object.values(errs).find(Boolean) || '';
  const show = (k: keyof Draft) => (touched ? errs[k] : '');
  const inp = (k: keyof Draft, extra = '') => `${erp.inputFull} ${show(k) ? '!border-rose-400 bg-rose-50/40' : ''} ${extra}`;
  const doSave = (again: boolean) => {
    setTouched(true);
    if (firstErr) return flash(firstErr, 'error');
    if (p && f.currency !== p.currency && (p.plans.length || p.payments.length)) return flash('Dòng đã có kế hoạch chi / đợt thanh toán — không đổi loại tiền.', 'error');
    const rec: Payable = {
      ...(p || { id: `AP-${Date.now()}`, source: 'manual' as const, payments: [], plans: [], history: [] }),
      reqCode: f.reqCode.trim(),
      requestDate: f.requestDate,
      docDate: f.docDate,
      dueDate: f.dueDate,
      requester: f.requester.trim(),
      payee: f.payee.trim(),
      payeeType: f.payeeType,
      bankAccount: f.bankAccount.replace(/\s/g, ''),
      bankName: f.bankName.trim(),
      division: proj?.division || f.division,
      projectCode: proj?.code || '',
      projectName: proj?.name || '',
      content: f.content.trim(),
      invoiceNo: f.invoiceNo.trim(),
      currency: f.currency,
      amountFx: amount!,
      rate: rate!,
      company: f.company,
      note: p ? p.note : f.note.trim(),
      // Khoản tạo mới / nhân bản nằm ở tab đang mở; khoản cũ giữ nguyên tab
      longTerm: (p ? p.longTerm : src ? src.longTerm : longTerm) || undefined,
    };
    apActions.save(user, rec, !p);
    flash(p ? `Đã lưu thay đổi ${rec.reqCode}` : `Đã tạo ${rec.reqCode} — ${fmt(vnd)} VNĐ`);
    if (again) {
      setF({ ...toDraft(undefined), requester: f.requester, company: f.company });
      setTouched(false);
    } else if (p) setEditing(false);
    // Tạo mới: Lưu ⇒ lưu xong đóng màn tạo, về danh sách; Lưu và thêm mới ⇒ giữ màn, xoá trắng để nhập tiếp (anh Nam chốt 18/12/2026)
    else onBack();
  };
  const ro = !editing;
  const pickCurrency = (c: string) => set({ currency: c, rate: c === 'VND' ? '1' : fx(currencies.find((x) => x.code === c)?.refRate || 0) });
  return (
    <>
      <ErpTitleBar
        crumbs={[...CRUMBS, p ? p.reqCode : src ? 'Nhân bản khoản chi' : longTerm ? 'Tạo khoản chi dài hạn' : 'Tạo khoản chi']}
        title={p ? `Chi tiết khoản chi — ${p.reqCode}` : src ? `Nhân bản khoản chi — từ ${src.reqCode}` : longTerm ? 'Tạo khoản chi dài hạn' : 'Tạo khoản chi'}
        onBack={onBack}
        backLabel="Tổng hợp khoản chi"
        backVariant="primary"
        actions={<UserSelect />}
      />
      {p && (
        <div className="grid grid-cols-2 lg:grid-cols-5 gap-2.5">
          <KpiBox label="Quy đổi thành tiền VNĐ" value={fmt(vndOf(p))} valueText={fmt(vndOf(p))} sub={p.currency !== 'VND' ? `${fx(p.amountFx, p.currency)} ${p.currency} × ${fx(p.rate)}` : 'VND'} />
          <KpiBox label="Số tiền đã thanh toán (VNĐ)" value={fmt(paidVndOf(p))} valueText={fmt(paidVndOf(p))} tone="good" sub={`${fx(paidFxOf(p), p.currency)} ${p.currency} · ${p.payments.length} đợt`} />
          <KpiBox label="Còn phải thanh toán (VNĐ)" value={fmt(remVndOf(p))} valueText={fmt(remVndOf(p))} tone={remVndOf(p) ? 'bad' : 'good'} sub={`${stateOf(p)}${p.longTerm ? ' · Công nợ phải trả dài hạn' : ''}`} />
          <KpiBox label="Hạn thanh toán" value={dmy(p.dueDate) || '—'} sub={lastPayDate(p) ? `Đợt gần nhất ${dmy(lastPayDate(p))}` : 'Chưa thanh toán'} />
          <KpiBox label="Tình trạng hạn" value={<LateCell p={p} />} tone={lateOf(p).days > 0 && !lateOf(p).settled ? 'bad' : 'good'} sub={SOURCE_LABEL[p.source]} />
        </div>
      )}
      <Panel
        title={p ? 'Thông tin khoản chi (cột A–X — Kế toán nhập)' : 'Thông tin khoản chi'}
        icon={FileText}
        actions={
          p && (
            <>
              <Btn variant="success" icon={HandCoins} className="h-7" disabled={!payGate(p, user).ok} title={payGate(p, user).why || 'Chi tiền theo kế hoạch'} onClick={() => setDlg({ k: 'pay' })} data-testid="detail-pay">
                Chi tiền
              </Btn>
              {editor && !editing && (
                <Btn icon={Pencil} className="h-7" onClick={() => (setF(toDraft(p)), setTouched(false), setEditing(true))} data-testid="ap-edit">
                  Sửa
                </Btn>
              )}
              {editor && !editing && !p.payments.length && (
                <Btn variant="danger" icon={Trash2} className="h-7" onClick={() => setDlg({ k: 'delete' })}>
                  Xoá
                </Btn>
              )}
            </>
          )
        }
        footer={
          editing && (
            <div className="flex flex-wrap items-center justify-between gap-2 py-0.5">
              <span>Tên dự án và Khối tự lấy theo Mã dự án (Danh sách dự án); khoản không thuộc dự án thì bỏ trống mã và chọn Khối. Quy đổi VNĐ = Số tiền nguyên tệ × Tỷ giá.</span>
              <span className="flex items-center gap-2">
                {touched && firstErr && (
                  <span className="flex items-center gap-1 text-rose-600 font-semibold text-[12px]">
                    <AlertCircle size={13} /> {firstErr}
                  </span>
                )}
                {p ? (
                  <Btn className="h-8" onClick={() => (setF(toDraft(p)), setEditing(false), setTouched(false))}>
                    Huỷ sửa
                  </Btn>
                ) : (
                  <Btn icon={Save} className="h-8" onClick={() => doSave(true)} data-testid="ap-save-next" title="Lưu khoản này và giữ màn để nhập khoản tiếp theo">
                    Lưu và thêm mới
                  </Btn>
                )}
                <Btn variant="primary" icon={Save} className="h-8" onClick={() => doSave(false)} data-testid="ap-save">
                  {p ? 'Lưu thay đổi' : 'Lưu'}
                </Btn>
              </span>
            </div>
          )
        }
      >
        <div className="grid md:grid-cols-2 gap-x-8 gap-y-2.5 max-w-[1100px]">
          <FormRow label="ID (số đề nghị trên iMIS)" required error={show('reqCode')}>
            <input value={f.reqCode} disabled={ro} onChange={(e) => set({ reqCode: e.target.value })} className={inp('reqCode', 'font-mono')} data-testid="f-id" />
          </FormRow>
          <FormRow label="Ngày đề nghị" required error={show('requestDate')}>
            <input type="date" value={f.requestDate} disabled={ro} onChange={(e) => set({ requestDate: e.target.value })} className={inp('requestDate')} />
          </FormRow>
          <FormRow label="Ngày hoàn thiện hồ sơ" error={show('docDate')}>
            <input type="date" value={f.docDate} disabled={ro} onChange={(e) => set({ docDate: e.target.value })} className={inp('docDate')} />
          </FormRow>
          <FormRow label="Hạn thanh toán" required error={show('dueDate')}>
            <input type="date" value={f.dueDate} disabled={ro} onChange={(e) => set({ dueDate: e.target.value })} className={inp('dueDate')} data-testid="f-due" />
          </FormRow>
          <FormRow
            label="Người đề nghị"
            required
            error={show('requester')}
            hint={f.requester && !EMPLOYEES.includes(f.requester) ? `Đang lưu tên: ${f.requester} (không khớp nhân viên) — chọn nhân viên để thay` : undefined}
          >
            <select value={f.requester} disabled={ro} onChange={(e) => set({ requester: e.target.value })} className={inp('requester')} data-testid="f-requester">
              <option value="">— Chọn nhân viên —</option>
              {[...new Set([...EMPLOYEES, f.requester].filter(Boolean))].map((x) => (
                <option key={x} value={x}>
                  {empUserOf(x) ? `${personLabel(x)} · ${empUserOf(x)}` : x}
                </option>
              ))}
            </select>
          </FormRow>
          <FormRow label="Đối tượng nhận tiền" required>
            <select
              value={f.payeeType}
              disabled={ro}
              onChange={(e) => set({ payeeType: e.target.value as PayeeType, payee: '', bankAccount: '', bankName: '' })}
              className={inp('payeeType')}
              data-testid="f-payee-type"
            >
              {(['employee', 'external'] as PayeeType[]).map((t) => (
                <option key={t} value={t}>
                  {PAYEE_TYPE_LABEL[t]}
                </option>
              ))}
            </select>
          </FormRow>
          <FormRow label="Người nhận tiền" required error={show('payee')} hint={f.payeeType === 'employee' && !ro ? 'Chọn nhân viên ⇒ tự lấy số tài khoản, ngân hàng theo hồ sơ nhân viên' : undefined}>
            {f.payeeType === 'employee' ? (
              <select
                value={f.payee}
                disabled={ro}
                onChange={(e) => {
                  const b = empBankOf(e.target.value);
                  set({ payee: e.target.value, bankAccount: b?.account || '', bankName: b?.bank || '' });
                }}
                className={inp('payee')}
                data-testid="f-payee"
              >
                <option value="">— Chọn nhân viên —</option>
                {[...new Set([...EMPLOYEES, f.payee].filter(Boolean))].map((x) => (
                  <option key={x} value={x}>
                    {personLabel(x)}
                    {empUserOf(x) ? ` · ${empUserOf(x)}` : ''}
                  </option>
                ))}
              </select>
            ) : (
              <input value={f.payee} disabled={ro} onChange={(e) => set({ payee: e.target.value })} placeholder="Tên cá nhân / tổ chức bên ngoài công ty" className={inp('payee')} data-testid="f-payee" />
            )}
          </FormRow>
          <FormRow label="Số tài khoản – Ngân hàng" error={show('bankAccount')} hint={f.payeeType === 'employee' && f.payee && !ro ? 'Theo hồ sơ nhân viên — sửa được nếu nhận vào tài khoản khác' : !ro ? 'Tài khoản nhận tiền để CFO chuyển khoản' : undefined}>
            <div className="flex gap-2">
              <input value={f.bankAccount} disabled={ro} onChange={(e) => set({ bankAccount: e.target.value })} inputMode="numeric" placeholder="Số tài khoản" className={inp('bankAccount', 'font-mono flex-[3] min-w-0')} data-testid="f-bank-account" />
              <input list="ap-banks" value={f.bankName} disabled={ro} onChange={(e) => set({ bankName: e.target.value })} placeholder="Ngân hàng" className={`${erp.inputFull} flex-[2] min-w-0`} data-testid="f-bank-name" />
              <datalist id="ap-banks">
                {BANKS.map((b) => (
                  <option key={b} value={b} />
                ))}
              </datalist>
            </div>
          </FormRow>
          <FormRow label="Mã dự án" error={show('projectCode')} hint="Bỏ trống nếu không thuộc dự án">
            <input list="ap-codes" value={f.projectCode} disabled={ro} onChange={(e) => set({ projectCode: e.target.value })} placeholder="VD 022.688" className={inp('projectCode', 'font-mono')} data-testid="f-code" />
            <datalist id="ap-codes">
              {codes.map((c) => (
                <option key={c.code} value={c.code}>
                  {c.name} · {c.division}
                </option>
              ))}
            </datalist>
          </FormRow>
          <FormRow label="Tên dự án" hint="Tự sinh sau khi điền mã dự án">
            <input value={proj?.name || (ro ? p?.projectName || '' : '')} disabled className={`${erp.inputFull} bg-slate-50`} data-testid="f-name" />
          </FormRow>
          <FormRow label="Khối" required error={show('division')} hint={proj ? 'Theo mã dự án' : undefined}>
            <select value={proj?.division || f.division} disabled={ro || !!proj} onChange={(e) => set({ division: e.target.value })} className={inp('division')} data-testid="f-division">
              <option value="">— Chọn khối —</option>
              {[...new Set([...DIVISIONS, proj?.division || f.division].filter(Boolean))].map((d) => (
                <option key={d}>{d}</option>
              ))}
            </select>
          </FormRow>
          <FormRow label="Công ty" required error={show('company')}>
            <select value={f.company} disabled={ro} onChange={(e) => set({ company: e.target.value })} className={inp('company')} data-testid="f-company">
              {COMPANIES.map((c) => (
                <option key={c}>{c}</option>
              ))}
            </select>
          </FormRow>
          <FormRow label="Nội dung" required error={show('content')} className="md:col-span-2">
            <input value={f.content} disabled={ro} onChange={(e) => set({ content: e.target.value })} placeholder="VD: Thanh toán chi phí thuê máy chủ tháng 12" className={inp('content')} data-testid="f-content" />
          </FormRow>
          <FormRow label="Số hóa đơn">
            <input value={f.invoiceNo} maxLength={50} disabled={ro} onChange={(e) => set({ invoiceNo: e.target.value })} className={inp('invoiceNo', 'font-mono')} />
          </FormRow>
          <FormRow label="Loại tiền" required>
            <span className="flex items-center gap-1.5">
              <select value={f.currency} disabled={ro || currencyLocked} onChange={(e) => pickCurrency(e.target.value)} className={erp.inputFull} data-testid="f-currency">
                {currencies.map((c) => (
                  <option key={c.code} value={c.code}>
                    {c.code} — {c.name}
                  </option>
                ))}
              </select>
              {!ro && !currencyLocked && (
                <button
                  type="button"
                  onClick={() => setDlg({ k: 'currency' })}
                  title="Thêm loại tiền tệ vào danh mục"
                  className="shrink-0 w-8 h-8 inline-flex items-center justify-center rounded-[3px] border border-[#184c88] bg-[#1f5fa8] text-white hover:bg-[#184c88]"
                  data-testid="f-currency-add"
                >
                  <Plus size={15} />
                </button>
              )}
            </span>
            {currencyLocked && <p className="mt-1 text-[11.5px] text-slate-500">Dòng đã có kế hoạch chi / đợt thanh toán — không đổi loại tiền.</p>}
          </FormRow>
          <FormRow label="Số tiền nguyên tệ" required error={show('amountFx')}>
            <input value={f.amountFx} disabled={ro} onChange={(e) => set({ amountFx: e.target.value })} onBlur={() => amount != null && set({ amountFx: fx(amount, f.currency) })} className={inp('amountFx', 'text-right tabular-nums')} data-testid="f-amount" />
          </FormRow>
          <FormRow label="Tỷ giá" required error={show('rate')} hint={f.currency === 'VND' ? 'VND = 1' : `VNĐ / 1 ${f.currency}`}>
            <input value={f.currency === 'VND' ? '1' : f.rate} disabled={ro || f.currency === 'VND'} onChange={(e) => set({ rate: e.target.value })} className={inp('rate', 'text-right tabular-nums')} data-testid="f-rate" />
          </FormRow>
          <FormRow label="Quy đổi thành tiền VNĐ" hint="= Số tiền nguyên tệ × Tỷ giá">
            <input value={fmt(vnd)} disabled className={`${erp.inputFull} bg-[#eef4fb] text-right tabular-nums font-bold text-[#1e3a5f]`} data-testid="f-vnd" />
          </FormRow>
          {!p && (
            <FormRow label="Ghi chú" className="md:col-span-2">
              <input value={f.note} onChange={(e) => set({ note: e.target.value })} className={erp.inputFull} />
            </FormRow>
          )}
        </div>
      </Panel>

      {p && (
        <Panel
          title={`Kế hoạch chi (CFO lập) · ${p.plans.length} lần`}
          icon={ClipboardList}
          noPad
          actions={
            canPlan(user) && (
              <Btn variant="primary" icon={CalendarPlus} className="h-7" disabled={!unplannedOf(p)} title={unplannedOf(p) ? '' : 'Đã lên kế hoạch hết số tiền — sửa từng lần bên dưới'} onClick={() => setDlg({ k: 'plan' })} data-testid="add-plan">
                Lên kế hoạch chi
              </Btn>
            )
          }
          footer={
            <span data-testid="plan-foot">
              Số tiền {fx(p.amountFx, p.currency)} {p.currency} · Đã lên kế hoạch <b>{fx(plannedFxOf(p), p.currency)}</b>
              {freePaidOf(p) > 0 && <> · Đã chi ngoài kế hoạch {fx(freePaidOf(p), p.currency)}</>} · Chưa lên kế hoạch{' '}
              <b className={unplannedOf(p) ? 'text-amber-700' : 'text-emerald-700'}>{fx(unplannedOf(p), p.currency)}</b> {p.currency}. Kế toán công nợ chi theo từng lần, tối đa số còn lại của lần đó.
            </span>
          }
        >
          {mobile ? (
            <div className="p-2 bg-[#eef1f5]">
              <MobileCardList
                rows={p.plans}
                testId="m-plan-cards"
                empty={remFxOf(p) > 0 ? (canPlan(user) ? 'Chưa có kế hoạch chi. Bấm "Lên kế hoạch chi".' : 'Chưa có kế hoạch chi — chờ CFO lên kế hoạch.') : 'Dòng đã thanh toán đủ.'}
                card={(pl, i) => {
                  const st = planStateOf(p, pl);
                  const rest = planRemOf(p, pl);
                  const paidPl = planPaidOf(p, pl.id);
                  const late = rest > 0 && pl.date < todayIso();
                  const acts = (rest > 0 && canPay(user)) || canPlan(user);
                  return {
                    key: pl.id,
                    testId: `m-plan-row-${i + 1}`,
                    accent: late ? 'red' : undefined,
                    title: (
                      <>
                        Lần {i + 1} · <span className={late ? 'text-rose-700' : ''}>{dmy(pl.date)}</span>
                      </>
                    ),
                    sub: `${pl.method}${pl.note ? ` · ${pl.note}` : ''}`,
                    tags: <Tag cls={PLAN_CLS[st]}>{st}</Tag>,
                    fields: [
                      { label: `Kế hoạch (${p.currency})`, value: fx(pl.amountFx, p.currency), num: true, strong: true },
                      { label: 'Còn phải chi', value: <span className={rest ? 'text-rose-700' : 'text-slate-400'}>{fx(rest, p.currency)}</span>, num: true, strong: true },
                      { label: 'Đã chi', value: <span className="text-emerald-700">{fx(paidPl, p.currency)}</span>, num: true },
                      { label: 'Quy đổi VNĐ', value: fmt(pl.amountFx * p.rate), num: true },
                    ],
                    actions: acts && (
                      <>
                        {canPlan(user) && (
                          <>
                            {!paidPl && (
                              <Btn variant="danger" icon={Trash2} onClick={() => (setDelReason(''), setDlg({ k: 'delplan', plan: pl }))}>
                                Xoá
                              </Btn>
                            )}
                            <Btn icon={Pencil} onClick={() => setDlg({ k: 'plan', plan: pl })}>
                              Sửa
                            </Btn>
                          </>
                        )}
                        {rest > 0 && canPay(user) && (
                          <Btn variant="success" icon={HandCoins} onClick={() => setDlg({ k: 'pay', planId: pl.id })} data-testid={`m-plan-pay-${i + 1}`}>
                            Chi tiền
                          </Btn>
                        )}
                      </>
                    ),
                  };
                }}
              />
            </div>
          ) : (
          <div className="overflow-auto">
            <table className={erp.table} data-testid="plan-table">
              <thead>
                <tr>
                  {['Lần', 'Ngày dự kiến chi', `Số tiền kế hoạch (${p.currency})`, 'Quy đổi VNĐ', 'Đã chi', 'Còn phải chi', 'Trạng thái', 'Hình thức dự kiến', 'Ghi chú', 'Ngày lập', ''].map((h, i) => (
                    <th key={i} className={`${erp.th} border-t-0 ${i === 0 ? 'border-l-0' : ''} ${i === 10 ? 'border-r-0' : ''}`}>
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                <PagedRows rows={p.plans} render={(pl, i) => {
                  const st = planStateOf(p, pl);
                  const rest = planRemOf(p, pl);
                  const paidPl = planPaidOf(p, pl.id);
                  const late = rest > 0 && pl.date < todayIso();
                  return (
                    <tr key={pl.id} className={erp.tr} data-testid={`plan-row-${i + 1}`}>
                      <td className={`${erp.td} border-l-0 text-center font-bold text-[#1e3a5f]`}>{i + 1}</td>
                      <td className={`${erp.td} text-center whitespace-nowrap font-semibold ${late ? 'text-rose-700' : ''}`} title={late ? 'Đã qua ngày dự kiến mà chưa chi đủ' : ''}>
                        {dmy(pl.date)}
                      </td>
                      <td className={`${erp.td} ${erp.num} font-semibold`}>{fx(pl.amountFx, p.currency)}</td>
                      <td className={`${erp.td} ${erp.num}`}>{fmt(pl.amountFx * p.rate)}</td>
                      <td className={`${erp.td} ${erp.num} text-emerald-700`}>{fx(paidPl, p.currency)}</td>
                      <td className={`${erp.td} ${erp.num} font-semibold ${rest ? 'text-rose-700' : 'text-slate-400'}`}>{fx(rest, p.currency)}</td>
                      <td className={erp.td}>
                        <Tag cls={PLAN_CLS[st]}>{st}</Tag>
                      </td>
                      <td className={erp.td}>{pl.method}</td>
                      <td className={erp.td}>{pl.note || ''}</td>
                      <td className={`${erp.td} whitespace-nowrap text-slate-500`} title={dt(pl.at)}>
                        {dmy(pl.at.slice(0, 10))}
                      </td>
                      <td className={`${erp.td} border-r-0 whitespace-nowrap`}>
                        <span className="flex gap-1">
                          {rest > 0 && canPay(user) && (
                            <Btn variant="success" icon={HandCoins} className="h-6 !px-1.5 text-[11px]" onClick={() => setDlg({ k: 'pay', planId: pl.id })} data-testid={`plan-pay-${i + 1}`}>
                              Chi tiền
                            </Btn>
                          )}
                          {canPlan(user) && (
                            <>
                              <Btn icon={Pencil} className="h-6 !px-1.5 text-[11px]" onClick={() => setDlg({ k: 'plan', plan: pl })} data-testid={`plan-edit-${i + 1}`}>
                                Sửa
                              </Btn>
                              {!paidPl && (
                                <Btn variant="danger" icon={Trash2} className="h-6 !px-1.5 text-[11px]" onClick={() => (setDelReason(''), setDlg({ k: 'delplan', plan: pl }))} data-testid={`plan-del-${i + 1}`}>
                                  Xoá
                                </Btn>
                              )}
                            </>
                          )}
                        </span>
                      </td>
                    </tr>
                  );
                }} />
                {!p.plans.length && (
                  <tr>
                    <td colSpan={11} className={`${erp.td} border-x-0 py-6 text-center text-slate-400`}>
                      {remFxOf(p) > 0 ? (canPlan(user) ? 'Chưa có kế hoạch chi. Bấm "Lên kế hoạch chi" — chi toàn bộ hoặc chi một phần, phần còn lại lập tiếp lần 2, 3…' : 'Chưa có kế hoạch chi — chờ CFO lên kế hoạch thì Kế toán công nợ mới chi tiền được.') : 'Dòng đã thanh toán đủ.'}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
          )}
        </Panel>
      )}

      {p && (
        <div className="grid 2xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)] gap-3">
          <Panel
            title={`Các đợt đã chi (cột Y–AB) · ${p.payments.length} đợt`}
            icon={HandCoins}
            noPad
            actions={
              <Btn variant="success" icon={HandCoins} className="h-7" disabled={!payGate(p, user).ok} title={payGate(p, user).why || 'Chi tiền theo kế hoạch'} onClick={() => setDlg({ k: 'pay' })} data-testid="add-pay">
                Chi tiền
              </Btn>
            }
          >
            {mobile ? (
              <div className="p-2 bg-[#eef1f5]">
                <MobileCardList
                  rows={p.payments}
                  testId="m-pay-cards"
                  empty="Chưa chi đợt nào."
                  card={(x, i) => {
                    const cum = p.payments.slice(0, i + 1).reduce((s, z) => s + z.amountFx, 0);
                    return {
                      key: x.id,
                      title: <>Đợt {i + 1} · {dmy(x.date)}</>,
                      sub: `${planNoOf(p, x.planId) ? `Lần ${planNoOf(p, x.planId)}` : 'Ngoài kế hoạch'} · ${x.method} · ${x.by}`,
                      tags: <span className="font-bold text-emerald-700 tabular-nums">{fx(x.amountFx, p.currency)} {p.currency}</span>,
                      fields: [
                        { label: 'Quy đổi VNĐ', value: fmt(payVndOf(p, x)), num: true },
                        { label: 'Tỷ giá', value: fx(payRateOf(p, x)), num: true },
                        { label: 'Luỹ kế đã TT', value: fx(cum, p.currency), num: true },
                        { label: 'Còn phải TT (VNĐ)', value: fmt(Math.max(0, p.amountFx - cum) * p.rate), num: true },
                        ...(x.note ? [{ label: 'Ghi chú', value: x.note, wide: true }] : []),
                      ],
                      actions: canEditPayment(user, x) && (
                        <>
                          <Btn variant="danger" icon={Trash2} onClick={() => (setDelReason(''), setDlg({ k: 'delpay', pay: x }))}>
                            Xoá
                          </Btn>
                          <Btn icon={Pencil} onClick={() => setDlg({ k: 'pay', pay: x })}>
                            Sửa
                          </Btn>
                          <Btn icon={CalendarClock} onClick={() => setDlg({ k: 'date', pay: x })}>
                            Sửa ngày
                          </Btn>
                        </>
                      ),
                    };
                  }}
                />
              </div>
            ) : (
            <div className="overflow-auto">
            <table className={erp.table} data-testid="pay-table">
              <thead>
                <tr>
                  {['Đợt', 'Theo kế hoạch', 'Ngày thanh toán thực tế', `Số tiền (${p.currency})`, 'Tỷ giá', 'Quy đổi VNĐ', 'Hình thức', 'Luỹ kế đã TT', 'Còn phải TT (VNĐ)', 'Ghi chú', 'Người chi', ''].map((h, i) => (
                    <th key={i} className={`${erp.th} border-t-0 ${i === 0 ? 'border-l-0' : ''} ${i === 11 ? 'border-r-0' : ''}`}>
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                <PagedRows rows={p.payments} render={(x, i, arr) => {
                    const cum = arr.slice(0, i + 1).reduce((s, z) => s + z.amountFx, 0);
                    const edits = p.history.filter((h) => h.action === 'Sửa đợt thanh toán' && h.detail.startsWith(`Đợt ${i + 1}:`)).length;
                    return (
                      <tr key={x.id} className={erp.tr} data-testid={`pay-row-${i + 1}`}>
                        <td className={`${erp.td} border-l-0 text-center`}>{i + 1}</td>
                        <td className={`${erp.td} text-center whitespace-nowrap`}>{planNoOf(p, x.planId) ? <b className="text-[#1e3a5f]">Lần {planNoOf(p, x.planId)}</b> : <span className="text-slate-400 text-[11.5px]">Ngoài kế hoạch</span>}</td>
                        <td className={`${erp.td} text-center whitespace-nowrap font-semibold`}>
                          {dmy(x.date)}
                          {edits > 0 && <span className="ml-1 text-[10.5px] font-normal text-amber-700">(sửa {edits} lần)</span>}
                        </td>
                        <td className={`${erp.td} ${erp.num} text-emerald-700 font-semibold`}>{fx(x.amountFx, p.currency)}</td>
                        <td className={`${erp.td} ${erp.num}`}>{fx(payRateOf(p, x))}</td>
                        <td className={`${erp.td} ${erp.num}`}>{fmt(payVndOf(p, x))}</td>
                        <td className={erp.td}>{x.method}</td>
                        <td className={`${erp.td} ${erp.num}`}>{fx(cum, p.currency)}</td>
                        <td className={`${erp.td} ${erp.num}`}>{fmt(Math.max(0, p.amountFx - cum) * p.rate)}</td>
                        <td className={erp.td}>{x.note || ''}</td>
                        <td className={`${erp.td} whitespace-nowrap`}>{x.by}</td>
                        <td className={`${erp.td} border-r-0 whitespace-nowrap`}>
                          {canEditPayment(user, x) && (
                            <span className="flex gap-1">
                              <Btn icon={CalendarClock} className="h-6 !px-1.5 text-[11px]" onClick={() => setDlg({ k: 'date', pay: x })} data-testid={`date-pay-${i + 1}`}>
                                Sửa ngày
                              </Btn>
                              <Btn icon={Pencil} className="h-6 !px-1.5 text-[11px]" onClick={() => setDlg({ k: 'pay', pay: x })} data-testid={`edit-pay-${i + 1}`}>
                                Sửa
                              </Btn>
                              <Btn variant="danger" icon={Trash2} className="h-6 !px-1.5 text-[11px]" onClick={() => (setDelReason(''), setDlg({ k: 'delpay', pay: x }))}>
                                Xoá
                              </Btn>
                            </span>
                          )}
                        </td>
                      </tr>
                    );
                  }} />
                {!p.payments.length && (
                  <tr>
                    <td colSpan={12} className={`${erp.td} border-x-0 py-6 text-center text-slate-400`}>
                      Chưa chi đợt nào. {canPay(user) ? 'Bấm "Chi tiền" (theo kế hoạch chi) khi có nguồn.' : 'Kế toán công nợ / CFO bấm "Chi tiền" theo kế hoạch chi khi có nguồn.'}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
            </div>
            )}
          </Panel>
          <Panel title="Ghi chú (nhóm Tài chính)" icon={MessageSquare}>
            <textarea value={note} disabled={!canNote(user)} onChange={(e) => setNote(e.target.value)} rows={4} placeholder="Ghi chú cho khoản chi — mọi người trong nhóm Tài chính nhập được" className={`${erp.inputFull} h-auto py-1.5`} data-testid="ap-note" />
            <div className="flex justify-between items-center mt-2 text-[11.5px] text-slate-500">
              <span>{canNote(user) ? `Đang nhập với tư cách ${user}` : `${user} chỉ xem ghi chú`}</span>
              <Btn variant="primary" icon={Save} className="h-7" disabled={!canNote(user) || note.trim() === p.note} onClick={() => (apActions.setNote(user, p.id, note.trim()), flash('Đã lưu ghi chú'))} data-testid="ap-note-save">
                Lưu ghi chú
              </Btn>
            </div>
          </Panel>
          <Panel title="Lịch sử thay đổi" icon={History} noPad className="2xl:col-span-2">
            {mobile ? (
              <div className="p-2 bg-[#eef1f5]">
                <MobileCardList
                  rows={[...p.history].reverse()}
                  card={(h, i) => ({
                    key: i,
                    title: <span className={h.action.includes('kế hoạch') ? 'text-sky-700' : h.action.includes('đợt') ? 'text-amber-700' : h.action === 'Thanh toán' ? 'text-emerald-700' : 'text-[#1e3a5f]'}>{h.action}</span>,
                    sub: `${dt(h.at)} · ${h.by}`,
                    fields: [{ label: 'Nội dung', value: h.detail, wide: true }, ...(h.reason ? [{ label: 'Lý do', value: <i>{h.reason}</i>, wide: true }] : [])],
                  })}
                />
              </div>
            ) : (
            <div className="max-h-[320px] overflow-auto">
              <table className={erp.table} data-testid="ap-history">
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
                  <PagedRows rows={[...p.history].reverse()} render={(h, i) => (
                    <tr key={i} className={erp.tr}>
                      <td className={`${erp.td} border-l-0 whitespace-nowrap`}>{dt(h.at)}</td>
                      <td className={`${erp.td} whitespace-nowrap`}>{h.by}</td>
                      <td className={`${erp.td} whitespace-nowrap font-semibold ${h.action.includes('kế hoạch') ? 'text-sky-700' : h.action.includes('đợt') ? 'text-amber-700' : h.action === 'Thanh toán' ? 'text-emerald-700' : 'text-[#1e3a5f]'}`}>{h.action}</td>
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

      {dlg?.k === 'currency' && <CurrencyModal user={user} onClose={() => setDlg(null)} onAdded={(c) => (set({ currency: c.code, rate: c.refRate ? fx(c.refRate) : '' }), setDlg(null))} flash={flash} />}
      {p && dlg?.k === 'pay' && <PayModal p={p} pay={dlg.pay} planId={dlg.planId} onClose={() => setDlg(null)} flash={flash} />}
      {p && dlg?.k === 'plan' && (dlg.plan ? <PlanModal p={p} plan={dlg.plan} onClose={() => setDlg(null)} flash={flash} /> : <PlanAddModal p={p} onClose={() => setDlg(null)} flash={flash} />)}
      {p && dlg?.k === 'delplan' && (
        <Modal
          title={`Xoá kế hoạch chi lần ${planNoOf(p, dlg.plan.id)}`}
          icon={Trash2}
          onClose={() => setDlg(null)}
          footer={
            <>
              <Btn onClick={() => setDlg(null)}>Huỷ</Btn>
              <Btn variant="danger" icon={Trash2} onClick={() => (apActions.deletePlan(user, p.id, dlg.plan.id, delReason.trim()), flash('Đã xoá kế hoạch chi'), setDlg(null))} data-testid="delplan-ok">
                Xoá kế hoạch
              </Btn>
            </>
          }
        >
          <p>
            Xoá kế hoạch chi <b>{fx(dlg.plan.amountFx, p.currency)} {p.currency}</b> dự kiến <b>{dmy(dlg.plan.date)}</b>? Số tiền này quay về "Chưa lên kế hoạch".
          </p>
          <FormRow label="Lý do" hint="Không bắt buộc — ghi vào lịch sử">
            <input value={delReason} onChange={(e) => setDelReason(e.target.value)} className={erp.inputFull} data-testid="delplan-reason" />
          </FormRow>
        </Modal>
      )}
      {p && dlg?.k === 'date' && <DateModal p={p} pay={dlg.pay} onClose={() => setDlg(null)} flash={flash} />}
      {p && dlg?.k === 'delpay' && (
        <Modal
          title="Xoá đợt thanh toán"
          icon={Trash2}
          onClose={() => setDlg(null)}
          footer={
            <>
              <Btn onClick={() => setDlg(null)}>Huỷ</Btn>
              <Btn variant="danger" icon={Trash2} disabled={!delReason.trim()} onClick={() => (apActions.deletePayment(user, p.id, dlg.pay.id, delReason.trim()), flash('Đã xoá đợt thanh toán'), setDlg(null))} data-testid="delpay-ok">
                Xoá đợt
              </Btn>
            </>
          }
        >
          <p>
            Xoá đợt thanh toán <b>{fx(dlg.pay.amountFx, p.currency)} {p.currency}</b> ngày <b>{dmy(dlg.pay.date)}</b> ({dlg.pay.method})? Số đã thanh toán sẽ giảm tương ứng.
          </p>
          <FormRow label="Lý do xoá" required>
            <input value={delReason} onChange={(e) => setDelReason(e.target.value)} placeholder="VD: Ghi nhầm dòng" className={erp.inputFull} data-testid="delpay-reason" />
          </FormRow>
        </Modal>
      )}
      {p && dlg?.k === 'delete' && (
        <Modal
          title="Xoá khoản chi"
          icon={Trash2}
          onClose={() => setDlg(null)}
          footer={
            <>
              <Btn onClick={() => setDlg(null)}>Huỷ</Btn>
              <Btn variant="danger" icon={Trash2} onClick={() => (apActions.remove(p.id), flash(`Đã xoá ${p.reqCode}`), onBack())}>
                Xoá
              </Btn>
            </>
          }
        >
          <p>
            Xoá <b>{p.reqCode}</b> — {p.content} ({fmt(vndOf(p))} VNĐ)? Chỉ xoá được khi chưa thanh toán đợt nào.
          </p>
        </Modal>
      )}
    </>
  );
};

// ==========================================================================
// File mẫu import (đúng mẫu "Phải trả": 2 dòng tiêu đề A–AC, ngày tách Ngày / Tháng / Năm)
// ==========================================================================
const AP_H1 = ['', 'Ngày đề nghị', '', '', 'Ngày hoàn thiện hồ sơ', '', '', 'Hạn thanh toán', '', '', '', '', '', '', '', '', '', '', '', '', '', '', '', '', 'Ngày thanh toán thực tế', '', '', '', ''];
const AP_H2 = ['ID', 'Ngày', 'Tháng', 'Năm', 'Ngày', 'Tháng', 'Năm', 'Ngày', 'Tháng', 'Năm', 'Người đề nghị', 'Người nhận tiền', 'Khối', 'Mã dự án', 'Tên dự án', 'Nội dung', 'Số hóa đơn', 'Loại tiền', 'Số tiền nguyên tệ', 'Tỷ giá', 'Quy đổi thành tiền VNĐ', 'Số tiền đã thanh toán', 'Còn phải thanh toán', 'Công ty', 'Ngày', 'Tháng', 'Năm', 'Hình thức', 'Ghi chú'];
const AP_MERGES = [
  { s: { r: 0, c: 1 }, e: { r: 0, c: 3 } },
  { s: { r: 0, c: 4 }, e: { r: 0, c: 6 } },
  { s: { r: 0, c: 7 }, e: { r: 0, c: 9 } },
  { s: { r: 0, c: 24 }, e: { r: 0, c: 27 } },
];
const AP_COLS = [12, 5, 5, 6, 5, 5, 6, 5, 5, 6, 18, 28, 7, 10, 28, 36, 12, 7, 14, 9, 16, 14, 16, 7, 5, 5, 6, 14, 30].map((w) => ({ wch: w }));
/** Tải file mẫu import: sheet "Phải trả" (tiêu đề + 3 dòng ví dụ giả lập) · "Hướng dẫn" · "Danh mục". */
const downloadApTemplate = (projects: { masterCode: string; name: string; division: string }[], currencies: { code: string; name: string; refRate?: number }[]) => {
  const t = todayIso();
  const split = (d: string) => [Number(d.slice(8, 10)), Number(d.slice(5, 7)), Number(d.slice(0, 4))];
  const p = projects.find((x) => x.masterCode) || { masterCode: '', name: '', division: 'G1' };
  const usd = currencies.find((c) => c.code === 'USD')?.refRate || 25000;
  const emp = EMPLOYEES[4] || EMPLOYEES[0];
  const ex = [
    // Bên ngoài, VND, chưa thanh toán
    ['MAU-0001', ...split(addDays(t, -10)), ...split(addDays(t, -7)), ...split(addDays(t, 20)), EMPLOYEES[1], 'Công ty TNHH Dịch vụ Mẫu X', p.division, p.masterCode, p.name, 'Thuê máy chủ đám mây tháng 12', '0001234', 'VND', 45_000_000, 1, '', 0, '', 'AQT', '', '', '', '', 'Dòng ví dụ — xoá trước khi import'],
    // Bên ngoài, ngoại tệ, đã thanh toán 1 phần
    ['MAU-0002', ...split(addDays(t, -30)), ...split(addDays(t, -25)), ...split(addDays(t, -2)), EMPLOYEES[2], 'Đối tác tư vấn Mẫu Y (Singapore)', p.division, p.masterCode, p.name, 'Phí tư vấn triển khai giai đoạn 1', '', 'USD', 4_000, usd, '', 1_500, '', 'VTX', ...split(addDays(t, -5)), 'Chuyển khoản', 'Đã chi đợt 1 — dòng ví dụ'],
    // Nhân viên công ty (ghi tài khoản iMIS), không thuộc dự án
    ['MAU-0003', ...split(addDays(t, -3)), '', '', '', ...split(addDays(t, 7)), EMPLOYEES[0], empUserOf(emp), 'Health Care', '', '', 'Hoàn ứng công tác phí', '', 'VND', 3_250_000, 1, '', 0, '', 'AQT', '', '', '', '', `Tài khoản ${empUserOf(emp)} = ${emp} — dòng ví dụ`],
  ];
  const ws = XLSX.utils.aoa_to_sheet([AP_H1, AP_H2, ...ex]);
  ws['!merges'] = AP_MERGES;
  ws['!cols'] = AP_COLS;
  const guide = XLSX.utils.aoa_to_sheet([
    ['Cột', 'Tên cột', 'Bắt buộc', 'Cách nhập'],
    ['A', 'ID', 'Có', 'Số đề nghị trên iMIS (VD DNTT-0012). Tối đa 50 ký tự. Không trùng ID đã có trong danh sách và không trùng dòng khác trong file.'],
    ['B–D', 'Ngày đề nghị (Ngày / Tháng / Năm)', 'Có', 'Nhập số vào 3 cột. Thiếu Năm ⇒ lấy năm hiện tại.'],
    ['E–G', 'Ngày hoàn thiện hồ sơ', 'Không', 'Như trên.'],
    ['H–J', 'Hạn thanh toán', 'Có', 'Như trên. Trước Ngày đề nghị ⇒ cảnh báo, vẫn import.'],
    ['K', 'Người đề nghị', 'Có', 'Tài khoản iMIS, hoặc họ tên của đúng 1 nhân viên (xem sheet "Danh mục"). Không khớp nhân viên ⇒ lỗi, bỏ dòng.'],
    ['L', 'Người nhận tiền', 'Có', 'Nhân viên công ty: ghi TÀI KHOẢN iMIS (VD nv1005) ⇒ tự lấy tên, số tài khoản, ngân hàng theo hồ sơ. Ghi tên khác ⇒ cá nhân / tổ chức bên ngoài. Ghi đúng họ tên nhân viên ⇒ vẫn là bên ngoài + cảnh báo.'],
    ['M', 'Khối', 'Có (nếu không có mã dự án)', `Có Mã dự án ⇒ tự lấy theo dự án (khác cột M ⇒ lỗi). Danh mục: ${DIVISIONS.join(', ')}. Khối không có trong danh mục ⇒ lỗi.`],
    ['N', 'Mã dự án', 'Không', 'Mã tổng trong Danh sách dự án (VD 022.688). Bỏ trống nếu không thuộc dự án. Mã không có trong danh sách ⇒ lỗi, bỏ dòng.'],
    ['O', 'Tên dự án', 'Không', 'Bỏ qua — tên dự án tự lấy theo Mã dự án.'],
    ['P', 'Nội dung', 'Có', 'Nội dung khoản chi.'],
    ['Q', 'Số hóa đơn', 'Không', ''],
    ['R', 'Loại tiền', 'Không', `Mã loại tiền trong danh mục (${currencies.map((c) => c.code).join(', ')}). Trống ⇒ VND.`],
    ['S', 'Số tiền nguyên tệ', 'Có', 'Số > 0.'],
    ['T', 'Tỷ giá', 'Có với ngoại tệ', 'VND = 1. Ngoại tệ bỏ trống ⇒ lấy tỷ giá tham khảo (có cảnh báo).'],
    ['U', 'Quy đổi thành tiền VNĐ', 'Không', 'Hệ thống tự tính = S × T (bỏ qua giá trị / công thức trong file).'],
    ['V', 'Số tiền đã thanh toán', 'Không', 'Nguyên tệ. > 0 ⇒ ghi nhận 1 đợt đã chi theo cột Y–AB. Không lớn hơn cột S.'],
    ['W', 'Còn phải thanh toán', 'Không', 'Hệ thống tự tính = (S − V) × T.'],
    ['X', 'Công ty', 'Có', `Danh mục: ${COMPANIES.join(', ')}.`],
    ['Y–AA', 'Ngày thanh toán thực tế', 'Khi có cột V', 'Ngày đã chi (được phép ở tương lai). Thiếu ⇒ lấy ngày import (có cảnh báo). Có ngày mà không có cột V ⇒ bỏ qua (cảnh báo).'],
    ['AB', 'Hình thức', 'Không', `Danh mục: ${PAY_METHODS.join(', ')}. Trống ⇒ Khác. Chữ lạ ⇒ lỗi, bỏ dòng.`],
    ['AC', 'Ghi chú', 'Không', 'Ghi chú của nhóm Tài chính.'],
    [],
    ['Lưu ý', '', '', 'Giữ nguyên 2 dòng tiêu đề (dòng 2 có ô A = "ID"). Sheet tên "Phải trả". 3 dòng MAU-000x là ví dụ — xoá trước khi import. Dữ liệu ví dụ là giả lập.'],
  ]);
  guide['!cols'] = [{ wch: 8 }, { wch: 30 }, { wch: 22 }, { wch: 110 }];
  const cat = XLSX.utils.aoa_to_sheet([
    ['Khối', 'Công ty', 'Loại tiền', 'Tỷ giá tham khảo', 'Hình thức', 'Tài khoản nhân viên', 'Họ tên nhân viên'],
    ...Array.from({ length: Math.max(DIVISIONS.length, COMPANIES.length, currencies.length, PAY_METHODS.length, EMPLOYEES.length) }, (_, i) => [
      DIVISIONS[i] || '',
      COMPANIES[i] || '',
      currencies[i] ? `${currencies[i].code} — ${currencies[i].name}` : '',
      currencies[i] ? currencies[i].refRate || '' : '',
      PAY_METHODS[i] || '',
      EMPLOYEES[i] ? empUserOf(EMPLOYEES[i]) : '',
      EMPLOYEES[i] || '',
    ]),
  ]);
  cat['!cols'] = [{ wch: 8 }, { wch: 9 }, { wch: 26 }, { wch: 16 }, { wch: 16 }, { wch: 20 }, { wch: 24 }];
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Phải trả');
  XLSX.utils.book_append_sheet(wb, guide, 'Hướng dẫn');
  XLSX.utils.book_append_sheet(wb, cat, 'Danh mục');
  XLSX.writeFile(wb, 'Mau-import-cong-no-phai-tra.xlsx');
};

// ==========================================================================
// Import Excel (đúng mẫu "Phải trả": 2 dòng tiêu đề, ngày tách Ngày / Tháng / Năm)
// ==========================================================================
type ImpRow = { line: number; errors: string[]; warnings: string[]; rec?: Payable };
/** longTerm: import từ tab dài hạn ⇒ các dòng vào tab dài hạn. */
const ImportModal: React.FC<{ longTerm?: boolean; onClose: () => void; flash: Flash }> = ({ longTerm, onClose, flash }) => {
  const { items } = usePayables();
  const user = useApUser();
  const { projects } = useBusinessProjects();
  const { currencies } = useReceivables();
  const [rows, setRows] = useState<ImpRow[] | null>(null);
  const [err, setErr] = useState('');
  const [name, setName] = useState('');
  const num = (v: unknown) => (typeof v === 'number' ? v : typeof v === 'string' && v.trim() ? Number(v.replace(/,/g, '')) : NaN);
  const dateOf = (d: unknown, m: unknown, y: unknown) => {
    const dd = num(d);
    const mm = num(m);
    const yy = num(y);
    if (Number.isFinite(dd) && dd > 31 && !Number.isFinite(mm)) {
      // ô ngày Excel nguyên (serial) đặt ở cột Ngày
      const p = XLSX.SSF.parse_date_code(dd);
      return p ? `${p.y}-${String(p.m).padStart(2, '0')}-${String(p.d).padStart(2, '0')}` : '';
    }
    if (!Number.isFinite(dd) || !Number.isFinite(mm)) return '';
    const year = Number.isFinite(yy) && yy > 1900 ? yy : new Date().getFullYear();
    if (dd < 1 || dd > 31 || mm < 1 || mm > 12) return 'x';
    return `${year}-${String(mm).padStart(2, '0')}-${String(dd).padStart(2, '0')}`;
  };
  const asciiKey = (v: string) => v.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/g, 'd').toLowerCase().trim();
  const METHOD_ALIAS: Record<string, string> = { ck: 'Chuyển khoản', tm: 'Tiền mặt', cash: 'Tiền mặt', 'bu tru': 'Bù trừ công nợ', the: 'Thẻ tín dụng' };
  /** Hình thức: trống ⇒ Khác; ngoài danh mục ⇒ '' (lỗi dòng — D-22). */
  const methodOf = (v: string) => (!v ? 'Khác' : METHOD_ALIAS[asciiKey(v)] || PAY_METHODS.find((m) => asciiKey(m) === asciiKey(v)) || '');
  const divisionOf = (v: string) => DIVISION_ALIAS[asciiKey(v)] || DIVISIONS.find((d) => asciiKey(d) === asciiKey(v)) || '';
  const analyse = async (file: File) => {
    setErr('');
    setRows(null);
    setName(file.name);
    try {
      const wb = XLSX.read(await file.arrayBuffer(), { type: 'array' });
      const sh = wb.Sheets[wb.SheetNames.find((n) => n.toLowerCase().includes('phải trả')) || wb.SheetNames[0]];
      const aoa = XLSX.utils.sheet_to_json<unknown[]>(sh, { header: 1, raw: true, defval: '' });
      const hr = aoa.slice(0, 20).findIndex((r) => String(r[0]).trim() === 'ID' && r.some((c) => String(c).includes('Người nhận tiền')));
      if (hr < 0) throw new Error('Không thấy dòng tiêu đề của mẫu "Phải trả" (ô A = "ID", cột L = "Người nhận tiền").');
      const out: ImpRow[] = [];
      const existing = new Set(items.map((x) => x.reqCode.trim().toLowerCase()));
      const seenInFile = new Map<string, number>();
      aoa.slice(hr + 1).forEach((r, k) => {
        const line = hr + 2 + k;
        const cell = (i: number) => (typeof r[i] === 'string' ? (r[i] as string).trim() : r[i]);
        const s = (i: number) => String(cell(i) ?? '').trim();
        if (!r.some((c) => String(c).trim())) return;
        if (/^(tổng|tổng cộng|total)$/i.test(s(0))) return; // dòng TỔNG của file export
        const e: string[] = [];
        const w: string[] = [];
        // A — ID
        const id = s(0);
        const idKey = id.toLowerCase();
        if (!id) e.push('Thiếu ID');
        else if (id.length > 50 || id.split(/\s+/).length > 3) e.push('ID không hợp lệ (dòng ghi chú / hướng dẫn?)');
        else if (existing.has(idKey)) e.push(`ID ${id} đã có trong danh sách`);
        else if (seenInFile.has(idKey)) e.push(`ID ${id} trùng dòng ${seenInFile.get(idKey)} trong file`);
        else seenInFile.set(idKey, line);
        // B–J — ngày
        const reqDate = dateOf(cell(1), cell(2), cell(3));
        const docDate = dateOf(cell(4), cell(5), cell(6));
        const due = dateOf(cell(7), cell(8), cell(9));
        const payDate = dateOf(cell(24), cell(25), cell(26));
        const badDate = (label: string) => e.push(`${label}: ngày / tháng / năm không hợp lệ`);
        if (reqDate === 'x') badDate('Ngày đề nghị');
        else if (!reqDate) e.push('Thiếu Ngày đề nghị');
        if (docDate === 'x') badDate('Ngày hoàn thiện hồ sơ');
        if (due === 'x') badDate('Hạn thanh toán');
        else if (!due) e.push('Thiếu Hạn thanh toán');
        if (payDate === 'x') badDate('Ngày thanh toán thực tế');
        const okDate = (d: string) => !!d && d !== 'x';
        if (okDate(docDate) && okDate(reqDate) && docDate < reqDate) e.push('Ngày hoàn thiện hồ sơ không được trước ngày đề nghị.');
        if (okDate(due) && okDate(reqDate) && due < reqDate) w.push('Hạn thanh toán trước Ngày đề nghị.'); // D-19: import chỉ cảnh báo
        // K — Người đề nghị: khớp tài khoản iMIS hoặc họ tên duy nhất; không khớp ⇒ lỗi (D-22)
        const reqText = s(10);
        const reqEmp = reqText ? empByUser(reqText) || empByName(reqText) : undefined;
        if (!reqText) e.push('Thiếu Người đề nghị');
        else if (!reqEmp) e.push(`Người đề nghị ${reqText} không có trong danh sách nhân viên (ghi tài khoản iMIS hoặc họ tên không trùng)`);
        // L — Người nhận: khớp tài khoản iMIS ⇒ nhân viên (tên + STK theo hồ sơ); còn lại ⇒ bên ngoài (D-11)
        const payText = s(11);
        const emp = payText ? empByUser(payText) : undefined;
        if (!payText) e.push('Thiếu Người nhận tiền');
        else if (!emp && empByName(payText)) w.push(`Người nhận ${payText} trùng họ tên nhân viên — ghi nhận là bên ngoài; nếu là nhân viên hãy ghi tài khoản iMIS`);
        const empBank = emp ? empBankOf(emp) : undefined;
        // M, N — Khối, Mã dự án: giá trị ngoài danh mục ⇒ lỗi (D-22)
        const code = s(13);
        const bp = code ? projects.find((x) => x.masterCode.toLowerCase() === code.toLowerCase()) : undefined;
        const divText = s(12);
        let div = '';
        if (code.length > 100) e.push('Mã dự án vượt quá 100 ký tự');
        else if (code && !bp) e.push(`Mã dự án ${code} không có trong Danh sách dự án`);
        if (bp) {
          div = bp.division;
          if (divText && divisionOf(divText) !== bp.division) e.push(`Khối ${divText} khác khối của dự án (${bp.division})`);
        } else if (!code) {
          if (!divText) e.push('Thiếu Khối');
          else if (!divisionOf(divText)) e.push(`Khối ${divText} không có trong danh mục`);
          else div = divisionOf(divText);
        }
        // P, Q
        if (!s(15)) e.push('Thiếu Nội dung');
        if (s(16).length > 50) e.push('Số hóa đơn vượt quá 50 ký tự');
        // R, S, T — loại tiền, số tiền, tỷ giá
        const cur = (s(17) || 'VND').toUpperCase();
        const amount = num(cell(18));
        const hasRate = s(19) !== '';
        let rate = cur === 'VND' ? 1 : num(cell(19));
        if (!currencies.some((c) => c.code === cur)) e.push(`Loại tiền ${cur} chưa có trong danh mục`);
        if (!Number.isFinite(amount) || amount <= 0) e.push('Số tiền nguyên tệ phải > 0');
        if (cur === 'VND') {
          if (hasRate && num(cell(19)) !== 1) w.push('Loại tiền VND — tỷ giá lấy = 1');
        } else if (hasRate) {
          if (!(rate > 0)) e.push('Tỷ giá không hợp lệ');
        } else {
          rate = currencies.find((c) => c.code === cur)?.refRate || NaN;
          if (rate > 0) w.push(`Thiếu tỷ giá — lấy tỷ giá tham khảo ${fx(rate)}`);
          else e.push('Thiếu tỷ giá');
        }
        // X — Công ty
        const company = s(23).toUpperCase();
        if (!company) e.push('Thiếu Công ty');
        else if (!COMPANIES.includes(company)) e.push(`Công ty ${company} không có trong danh mục`);
        // V, Y–AB — đã thanh toán: ngày được phép ở tương lai (D-18); hình thức ngoài danh mục ⇒ lỗi (D-22)
        const paid = num(cell(21));
        if (s(21) !== '' && (!Number.isFinite(paid) || paid < 0)) e.push('Số tiền đã thanh toán không hợp lệ');
        else if (Number.isFinite(paid) && paid > amount + 0.005) e.push('Số tiền đã thanh toán lớn hơn số tiền nguyên tệ');
        const hasPaid = Number.isFinite(paid) && paid > 0;
        if (hasPaid && !payDate) w.push('Có số đã thanh toán nhưng thiếu ngày thanh toán thực tế — ghi nhận ngày import');
        if (!hasPaid && okDate(payDate)) w.push('Có ngày thanh toán thực tế nhưng không có số đã thanh toán — bỏ qua');
        const methodText = s(27);
        const method = methodOf(methodText);
        if (methodText && !method) e.push(`Hình thức ${methodText} không có trong danh mục (${PAY_METHODS.join(', ')})`);
        if (!e.length) {
          const rec: Payable = {
            id: `AP-imp-${Date.now()}-${k}`,
            reqCode: id,
            source: 'import',
            requestDate: reqDate,
            docDate: okDate(docDate) ? docDate : '',
            dueDate: due,
            requester: reqEmp!,
            payee: emp || payText,
            payeeType: emp ? 'employee' : 'external',
            bankAccount: empBank?.account || '',
            bankName: empBank?.bank || '',
            division: div,
            projectCode: bp?.masterCode || '',
            projectName: bp?.name || '',
            content: s(15),
            invoiceNo: s(16),
            currency: cur,
            amountFx: amount,
            rate,
            company,
            note: s(28),
            longTerm: longTerm || undefined,
            payments: [],
            plans: [],
            history: [{ at: new Date().toISOString(), by: user, action: 'Import Excel', detail: `File ${file.name}, dòng ${line}` }],
          };
          if (hasPaid) {
            const pd = okDate(payDate) ? payDate : todayIso();
            rec.payments.push({ id: `TT-imp-${k}`, date: pd, amountFx: paid, rate, method, note: 'Số đã thanh toán theo file import', by: user, at: new Date().toISOString() });
            rec.history.push({ at: new Date().toISOString(), by: user, action: 'Thanh toán', detail: `Đợt 1 (import): ${fx(paid, cur)} ${cur} ngày ${dmy(pd)} · ${method}` });
          }
          out.push({ line, errors: e, warnings: w, rec });
        } else out.push({ line, errors: e, warnings: w });
      });
      if (!out.length) throw new Error('File không có dòng dữ liệu nào dưới dòng tiêu đề.');
      setRows(out);
    } catch (x) {
      setErr(x instanceof Error ? x.message : String(x));
    }
  };
  const good = rows?.filter((r) => r.rec) || [];
  return (
    <Modal
      title={longTerm ? 'Import khoản chi dài hạn từ Excel' : 'Import khoản chi từ Excel'}
      icon={Upload}
      width="max-w-4xl"
      onClose={onClose}
      footer={
        <>
          <Btn onClick={onClose}>Huỷ</Btn>
          <Btn variant="primary" icon={Upload} disabled={!good.length} onClick={() => (apActions.addMany(good.map((r) => r.rec!)), flash(`Đã import ${good.length} khoản chi`), onClose())} data-testid="imp-ok">
            Import {good.length} dòng hợp lệ
          </Btn>
        </>
      }
    >
      <p className="text-slate-600">
        Dùng đúng mẫu <b>"Phải trả"</b> đang dùng: 2 dòng tiêu đề (dòng 2 có ô A = "ID"), ngày tách 3 cột Ngày / Tháng / Năm. Hệ thống tự tính lại Quy đổi VNĐ và Còn phải thanh toán (= (Số tiền nguyên tệ − Đã TT) × Tỷ giá), bỏ qua công thức trong file. Cột
        "Số tiền đã thanh toán" &gt; 0 ⇒ ghi nhận 1 đợt thanh toán ngoài kế hoạch theo Ngày thanh toán thực tế và Hình thức (Y–AB). Người nhận là nhân viên công ty thì ghi{' '}
        <b>tài khoản iMIS</b> (VD nv1005) ở cột "Người nhận tiền" — hệ thống tự lấy tên, số tài khoản, ngân hàng theo hồ sơ; ghi tên thì coi là cá nhân / tổ chức bên ngoài. Cột Người đề nghị, Khối, Mã dự án, Hình thức phải đúng danh mục, sai ⇒ dòng bị bỏ qua.
      </p>
      <div className="flex flex-wrap items-center gap-2 rounded-[3px] border border-dashed border-[#9fc0e6] bg-[#f3f8fe] px-3 py-2">
        <FileText size={14} className="text-[#1f5fa8]" />
        <span className="text-slate-600">Chưa có file? Tải file mẫu (sheet "Phải trả" kèm 3 dòng ví dụ, sheet "Hướng dẫn" từng cột, sheet "Danh mục").</span>
        <Btn icon={Download} className="h-7 ml-auto" onClick={() => (downloadApTemplate(projects, currencies), flash('Đã tải file mẫu Mau-import-cong-no-phai-tra.xlsx'))} data-testid="imp-template">
          Tải file mẫu
        </Btn>
      </div>
      <label className="flex items-center gap-2">
        <input type="file" accept=".xlsx,.xls" onChange={(e) => e.target.files?.[0] && analyse(e.target.files[0])} data-testid="imp-file" />
        {name && <span className="text-slate-500">{name}</span>}
      </label>
      {err && (
        <p className="flex items-center gap-1 text-rose-600 font-semibold">
          <AlertCircle size={13} /> {err}
        </p>
      )}
      {rows && (
        <>
          <p>
            <b className="text-emerald-700">{good.filter((r) => !r.warnings.length).length}</b> hợp lệ · <b className="text-amber-700">{good.filter((r) => r.warnings.length).length}</b> cảnh báo · <b className="text-rose-700">{rows.length - good.length}</b> lỗi (bỏ qua)
          </p>
          <div className="max-h-[50vh] overflow-auto border border-slate-200 rounded-[3px]">
            <table className={erp.table} data-testid="imp-table">
              <thead className="sticky top-0">
                <tr>
                  {['Dòng', 'ID', 'Ngày đề nghị', 'Hạn TT', 'Người nhận', 'Khối', 'Mã dự án', 'Nội dung', 'Loại tiền', 'Nguyên tệ', 'Tỷ giá', 'Quy đổi VNĐ', 'Đã TT', 'Công ty', 'Kết quả'].map((h) => (
                    <th key={h} className={erp.th}>
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                <PagedRows rows={rows} render={(r) => (
                  <tr key={r.line} className={r.rec ? erp.tr : 'bg-rose-50/60'}>
                    <td className={`${erp.td} text-center`}>{r.line}</td>
                    <td className={`${erp.td} font-mono`}>{r.rec?.reqCode || ''}</td>
                    <td className={`${erp.td} whitespace-nowrap`}>{r.rec ? dmy(r.rec.requestDate) : ''}</td>
                    <td className={`${erp.td} whitespace-nowrap`}>{r.rec ? dmy(r.rec.dueDate) : ''}</td>
                    <td className={erp.td}>{r.rec?.payee || ''}</td>
                    <td className={erp.td}>{r.rec?.division || ''}</td>
                    <td className={`${erp.td} font-mono`}>{r.rec?.projectCode || ''}</td>
                    <td className={erp.td}>{r.rec?.content || ''}</td>
                    <td className={erp.td}>{r.rec?.currency || ''}</td>
                    <td className={`${erp.td} ${erp.num}`}>{r.rec ? fx(r.rec.amountFx, r.rec.currency) : ''}</td>
                    <td className={`${erp.td} ${erp.num}`}>{r.rec ? fx(r.rec.rate) : ''}</td>
                    <td className={`${erp.td} ${erp.num}`}>{r.rec ? fmt(vndOf(r.rec)) : ''}</td>
                    <td className={`${erp.td} ${erp.num}`}>{r.rec ? fx(paidFxOf(r.rec), r.rec.currency) : ''}</td>
                    <td className={erp.td}>{r.rec?.company || ''}</td>
                    <td className={erp.td}>
                      {r.errors.map((x) => (
                        <div key={x} className="text-rose-700">
                          ✕ {x}
                        </div>
                      ))}
                      {r.warnings.map((x) => (
                        <div key={x} className="text-amber-700">
                          ! {x}
                        </div>
                      ))}
                      {r.rec && !r.warnings.length && <span className="text-emerald-700">✓ Hợp lệ</span>}
                    </td>
                  </tr>
                )} />
              </tbody>
            </table>
          </div>
          <p className="text-slate-600">
            Các dòng sẽ import: Σ Quy đổi VNĐ <b className="tabular-nums">{fmt(good.reduce((a, r) => a + vndOf(r.rec!), 0))}</b> · Σ Đã TT VNĐ <b className="tabular-nums">{fmt(good.reduce((a, r) => a + paidVndOf(r.rec!), 0))}</b>
          </p>
          <p className="text-[11.5px] text-slate-500">Dòng lỗi bị bỏ qua — sửa file rồi chọn lại để import tiếp. ID đã có trong hệ thống không import lại.</p>
        </>
      )}
    </Modal>
  );
};

// ==========================================================================
// Trang
// ==========================================================================
export const PayablePage: React.FC = () => {
  const { projects } = useBusinessProjects();
  const { currencies } = useReceivables();
  const [screen, setScreen] = useState<{ k: 'list' } | { k: 'form'; id?: string; copy?: string; long?: boolean }>({ k: 'list' });
  const [toast, setToast] = useState<{ msg: string; kind: 'ok' | 'error' } | null>(null);
  useEffect(() => {
    if (projects.length) seedPayables(projects, (c) => currencies.find((x) => x.code === c)?.refRate || 0);
  }, [projects, currencies]);
  const flash: Flash = (msg, kind = 'ok') => {
    setToast({ msg, kind });
    setTimeout(() => setToast(null), 2600);
  };
  return (
    <ErpPage>
      {toast && (
        <div className={`fixed top-5 right-5 z-[130] text-white px-4 py-2.5 rounded-[4px] shadow-lg flex items-center gap-2 text-[12px] font-semibold max-w-md ${toast.kind === 'error' ? 'bg-rose-700' : 'bg-[#1e3a5f]'}`} data-testid="ap-toast">
          {toast.kind === 'error' ? <AlertCircle size={14} className="shrink-0" /> : <CheckCircle2 size={14} className="text-emerald-300 shrink-0" />} {toast.msg}
        </div>
      )}
      {screen.k === 'list' ? (
        <SummaryScreen onCreate={(long) => setScreen({ k: 'form', long })} onOpen={(id) => setScreen({ k: 'form', id })} onCopy={(id) => setScreen({ k: 'form', copy: id })} flash={flash} />
      ) : (
        <FormScreen key={screen.id || (screen.copy ? `copy-${screen.copy}` : 'new')} id={screen.id} copyId={screen.copy} longTerm={screen.long} onBack={() => setScreen({ k: 'list' })} flash={flash} />
      )}
    </ErpPage>
  );
};
