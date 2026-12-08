/**
 * PayablePage — "Công nợ phải trả" (module Quản trị dự án & Tài chính), dựng theo file mẫu "Công nợ phải trả - Gửi Nam.xlsx" (sheet "Phải trả").
 *
 *  1. Tổng hợp công nợ phải trả: đúng các cột A–AC của file; cột Y–AB (Ngày thanh toán thực tế + Hình thức) là vùng CFO điền,
 *     1 dòng có nhiều đợt thanh toán; dòng Tổng; phễu lọc từng cột; tìm kiếm; Xuất Excel (đúng mẫu); Import Excel;
 *     tự sinh dòng từ Đề nghị thanh toán đã duyệt (phân hệ Quy trình).
 *  2. Tạo / Chi tiết công nợ phải trả: Kế toán nhập A–X (Mã dự án ⇒ tự lấy Tên dự án, Khối); CFO thêm / sửa / xoá đợt thanh toán
 *     (điền là chi luôn, sửa ngày nhiều lần có lịch sử); nhóm Tài chính ghi chú (AC). Lịch sử mọi thao tác.
 *  Công thức như file: U = S × T · V = Σ các đợt (nguyên tệ) · W = (S − V) × T. Dữ liệu mẫu giả lập.
 */
import React, { useEffect, useMemo, useState } from 'react';
import * as XLSX from 'xlsx';
import { AlertCircle, CalendarClock, CheckCircle2, Download, FileInput, FileText, HandCoins, History, MessageSquare, Pencil, Plus, Save, Search, Trash2, Upload, UserCog, Wallet, X } from 'lucide-react';
import { useBusinessProjects } from '../business/BusinessProjectContext';
import { useReceivables } from '../business/ReceivableContext';
import {
  AP_ROLE_LABEL, AP_USERS, ApPayment, BANKS, COMPANIES, EMPLOYEES, PAYEE_TYPE_LABEL, PAYEE_TYPE_SHORT, PayeeType, bankText, empBankOf, payeeInfo, DIVISIONS, PAY_METHODS, Payable, SOURCE_LABEL, addDays, apActions, canEditLine, canPay, dmy, lastPayDate, lateOf, nextCode, paidFxOf, paidVndOf,
  pendingFromRequests, remFxOf, remVndOf, roleOf, seedPayables, setApUser, stateOf, syncFromRequests, todayIso, useApUser, usePayables, vndOf,
} from '../business/payableStore';
import { useRequests } from './process/requestStore';
import { PROC_PEOPLE, personLabel } from './process/processStore';
import { ColumnFilterBar, useColumnFilters } from './erp/ColumnFilter';
import { Btn, ErpPage, ErpTitleBar, FormRow, KpiBox, Panel, Tag, erp } from './erp/Erp';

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
const CFO_TH = 'bg-[#fdf0d5] text-[#7a4a00]';
type Flash = (msg: string, kind?: 'ok' | 'error') => void;

// ==========================================================================
// Dùng chung
// ==========================================================================
const Modal: React.FC<{ title: string; icon: React.ElementType; onClose: () => void; children: React.ReactNode; footer: React.ReactNode; width?: string }> = ({ title, icon: Icon, onClose, children, footer, width = 'max-w-lg' }) => (
  <div className="fixed inset-0 z-[110] bg-slate-900/40 flex items-center justify-center p-4" onMouseDown={onClose}>
    <div className={`bg-white rounded-[4px] shadow-xl w-full ${width} border border-slate-300 max-h-[92vh] flex flex-col`} onMouseDown={(e) => e.stopPropagation()}>
      <div className="flex items-center justify-between px-4 h-10 bg-[#1e3a5f] text-white rounded-t-[4px] shrink-0">
        <h3 className="text-[13px] font-bold flex items-center gap-2">
          <Icon size={14} /> {title}
        </h3>
        <button onClick={onClose} className="text-white/80 hover:text-white">
          <X size={16} />
        </button>
      </div>
      <div className="p-4 space-y-3 text-[12.5px] overflow-auto">{children}</div>
      <div className="flex justify-end gap-2 px-4 py-2.5 border-t border-slate-200 bg-slate-50 rounded-b-[4px] shrink-0">{footer}</div>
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
    <span className="flex items-center gap-1.5 text-[12px]">
      <UserCog size={14} className="text-slate-500" />
      <span className="text-slate-500">Đang dùng với tư cách</span>
      <select value={u} onChange={(e) => setApUser(e.target.value)} className={`${erp.input} h-7 cursor-pointer font-semibold`} data-testid="ap-user">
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
// Popup đợt thanh toán (CFO) — thêm / sửa
// ==========================================================================
const PayModal: React.FC<{ p: Payable; pay?: ApPayment; onClose: () => void; flash: Flash }> = ({ p, pay, onClose, flash }) => {
  const user = useApUser();
  const otherPaid = paidFxOf(p) - (pay?.amountFx || 0);
  const max = Math.round((p.amountFx - otherPaid) * 100) / 100;
  const [date, setDate] = useState(pay?.date || todayIso());
  const [amt, setAmt] = useState(pay ? fx(pay.amountFx, p.currency) : fx(remFxOf(p), p.currency));
  const [method, setMethod] = useState(pay?.method || PAY_METHODS[0]);
  const [note, setNote] = useState(pay?.note || '');
  const [reason, setReason] = useState('');
  const a = parseNum(amt);
  const err = !date ? 'Nhập ngày thanh toán.' : a == null || a <= 0 ? 'Nhập số tiền lớn hơn 0.' : a > max + 0.005 ? `Số tiền không được vượt số còn phải thanh toán (${fx(max, p.currency)} ${p.currency}).` : !method ? 'Chọn hình thức thanh toán.' : '';
  const ok = () => {
    if (err) return flash(err, 'error');
    const x = { date, amountFx: a!, method, note: note.trim() || undefined };
    if (pay) apActions.editPayment(user, p.id, pay.id, x, reason.trim());
    else apActions.pay(user, p.id, x);
    const remAfter = Math.max(0, Math.round((max - a!) * 100) / 100);
    flash(pay ? `Đã sửa đợt chi tiền ${p.reqCode}` : remAfter ? `Đã chi ${fx(a!, p.currency)} ${p.currency} — còn phải chi ${fx(remAfter, p.currency)} ${p.currency}` : `Đã trả đủ ${p.reqCode}`);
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
      <FormRow label={`Số tiền chi (${p.currency})`} required hint={`Còn phải chi ${fx(max, p.currency)} ${p.currency}${p.currency !== 'VND' ? ` (= ${fmt(max * p.rate)} VNĐ theo tỷ giá ${fx(p.rate)})` : ''}. Chi một phần thì nhập số nhỏ hơn.`}>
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
      <FormRow label="Ngày chi tiền (ngày thanh toán thực tế)" required hint="Ngày CFO chi tiền (cột Y–AA). Sửa lại được nhiều lần, mỗi lần sửa đều lưu lịch sử.">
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
          <b className={max - a > 0.005 ? 'text-rose-700' : 'text-emerald-700'}>{fmt(Math.max(0, max - a) * p.rate)} VNĐ</b>
          {max - a <= 0.005 && ' — dòng chuyển "Đã thanh toán đủ".'}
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
    apActions.editPayment(user, p.id, pay.id, { date, amountFx: pay.amountFx, method: pay.method, note: pay.note }, reason.trim());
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
const PaysCell: React.FC<{ p: Payable; part: 'date' | 'method'; onEditDate?: (pid: string) => void }> = ({ p, part, onEditDate }) =>
  p.payments.length ? (
    <div className="space-y-0.5">
      {[...p.payments]
        .sort((a, b) => a.date.localeCompare(b.date))
        .map((x) => (
          <div key={x.id} className="whitespace-nowrap" title={`${fx(x.amountFx, p.currency)} ${p.currency} · ${x.method}${x.note ? ` · ${x.note}` : ''}`}>
            {part === 'date' ? (
              <>
                {dmy(x.date)} <span className="text-slate-500">· {fx(x.amountFx, p.currency)}</span>
                {onEditDate && (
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
// Màn 1 — Tổng hợp
// ==========================================================================
const SummaryScreen: React.FC<{ onCreate: () => void; onOpen: (id: string) => void; flash: Flash }> = ({ onCreate, onOpen, flash }) => {
  const { items } = usePayables();
  const user = useApUser();
  const role = roleOf(user);
  const { projects } = useBusinessProjects();
  const { currencies } = useReceivables();
  useRequests(); // cập nhật khi có đề nghị mới được duyệt
  const refRate = (c: string) => currencies.find((x) => x.code === c)?.refRate || 0;
  const pending = pendingFromRequests(items, projects, refRate);
  const [q, setQ] = useState('');
  const [quick, setQuick] = useState<'' | 'overdue' | 'week' | 'unpaid'>('');
  const [dlg, setDlg] = useState<{ k: 'pay'; id: string } | { k: 'date'; id: string; pid: string } | { k: 'import' } | null>(null);
  const today = todayIso();
  const needle = q.trim().toLowerCase();
  const isOverdue = (p: Payable) => remFxOf(p) > 0 && !!p.dueDate && p.dueDate < today;
  const isWeek = (p: Payable) => remFxOf(p) > 0 && !!p.dueDate && p.dueDate >= today && p.dueDate <= addDays(today, 7);
  const base = useMemo(
    () =>
      items
        .filter((p) => !needle || [p.reqCode, p.requester, p.payee, p.bankAccount, p.bankName, p.division, p.projectCode, p.projectName, p.content, p.invoiceNo, p.company, p.note].some((v) => (v || '').toLowerCase().includes(needle)))
        .filter((p) => (quick === 'overdue' ? isOverdue(p) : quick === 'week' ? isWeek(p) : quick === 'unpaid' ? !p.payments.length : true))
        .sort((a, b) => (a.dueDate || '9999').localeCompare(b.dueDate || '9999') || b.requestDate.localeCompare(a.requestDate)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [items, needle, quick],
  );
  const getters = useMemo(
    () => ({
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
  const LABEL: Record<string, string> = { requester: 'Người đề nghị', payee: 'Người nhận tiền', division: 'Khối', code: 'Mã dự án', currency: 'Loại tiền', company: 'Công ty', due: 'Hạn thanh toán', method: 'Hình thức', state: 'Trạng thái', source: 'Nguồn' };
  const colF = useColumnFilters<Payable>(base, getters);
  const rows = colF.rows;
  const sum = (f: (p: Payable) => number) => rows.reduce((s, p) => s + f(p), 0);
  const tot = { vnd: sum(vndOf), paid: sum(paidVndOf), rem: sum(remVndOf) };
  const overdue = items.filter(isOverdue);
  const week = items.filter(isWeek);
  const unpaid = items.filter((p) => !p.payments.length);
  const cur = dlg?.k === 'pay' ? items.find((p) => p.id === dlg.id) : undefined;
  const curD = dlg?.k === 'date' ? items.find((p) => p.id === dlg.id) : undefined;
  const curPay = dlg?.k === 'date' ? curD?.payments.find((x) => x.id === dlg.pid) : undefined;

  const exportXlsx = () => {
    const split = (d: string) => (d ? [Number(d.slice(8, 10)), Number(d.slice(5, 7)), Number(d.slice(0, 4))] : ['', '', '']);
    const h1 = ['', 'Ngày đề nghị', '', '', 'Ngày hoàn thiện hồ sơ', '', '', 'Hạn thanh toán', '', '', '', '', '', '', '', '', '', '', '', '', '', '', '', '', 'Ngày thanh toán thực tế', '', '', '', ''];
    const h2 = ['ID', 'Ngày', 'Tháng', 'Năm', 'Ngày', 'Tháng', 'Năm', 'Ngày', 'Tháng', 'Năm', 'Người đề nghị', 'Người nhận tiền', 'Khối', 'Mã dự án', 'Tên dự án', 'Nội dung', 'Số hóa đơn', 'Loại tiền', 'Số tiền nguyên tệ', 'Tỷ giá', 'Quy đổi thành tiền VNĐ', 'Số tiền đã thanh toán', 'Còn phải thanh toán', 'Công ty', 'Ngày', 'Tháng', 'Năm', 'Hình thức', 'Ghi chú'];
    const body = rows.map((p) => {
      const last = lastPayDate(p);
      return [p.reqCode, ...split(p.requestDate), ...split(p.docDate), ...split(p.dueDate), p.requester, p.payee, p.division, p.projectCode, p.projectName, p.content, p.invoiceNo, p.currency, p.amountFx, p.rate, vndOf(p), paidFxOf(p), remVndOf(p), p.company, ...split(last), [...new Set(p.payments.map((x) => x.method))].join(', '), p.note];
    });
    const ws = XLSX.utils.aoa_to_sheet([h1, h2, ...body]);
    ws['!merges'] = [
      { s: { r: 0, c: 1 }, e: { r: 0, c: 3 } },
      { s: { r: 0, c: 4 }, e: { r: 0, c: 6 } },
      { s: { r: 0, c: 7 }, e: { r: 0, c: 9 } },
      { s: { r: 0, c: 24 }, e: { r: 0, c: 27 } },
    ];
    ws['!cols'] = [12, 5, 5, 6, 5, 5, 6, 5, 5, 6, 18, 28, 7, 10, 28, 36, 12, 7, 14, 9, 16, 14, 16, 7, 5, 5, 6, 14, 30].map((w) => ({ wch: w }));
    const pays = XLSX.utils.aoa_to_sheet([
      ['ID', 'Người nhận tiền', 'Đối tượng nhận tiền', 'Số tài khoản', 'Ngân hàng', 'Nội dung', 'Đợt', 'Ngày thanh toán thực tế', 'Số tiền nguyên tệ', 'Loại tiền', 'Quy đổi VNĐ', 'Hình thức', 'Ghi chú', 'Người ghi nhận'],
      ...rows.flatMap((p) => [...p.payments].sort((a, b) => a.date.localeCompare(b.date)).map((x, i) => [p.reqCode, p.payee, PAYEE_TYPE_LABEL[p.payeeType], p.bankAccount, p.bankName, p.content, i + 1, dmy(x.date), x.amountFx, p.currency, Math.round(x.amountFx * p.rate), x.method, x.note || '', x.by])),
    ]);
    pays['!cols'] = [12, 28, 30, 16, 14, 36, 5, 14, 14, 8, 14, 14, 30, 16].map((w) => ({ wch: w }));
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Phải trả');
    XLSX.utils.book_append_sheet(wb, pays, 'Các đợt thanh toán');
    XLSX.writeFile(wb, `Cong-no-phai-tra_${today}.xlsx`);
    flash(`Đã xuất ${rows.length} dòng ra Excel (đúng mẫu "Phải trả" + sheet các đợt thanh toán)`);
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
            {canEditLine(user) && (
              <Btn icon={Upload} onClick={() => setDlg({ k: 'import' })} data-testid="ap-import">
                Import Excel
              </Btn>
            )}
            <Btn icon={Download} onClick={exportXlsx} data-testid="ap-export">
              Xuất Excel
            </Btn>
            {canEditLine(user) && (
              <Btn variant="primary" icon={Plus} onClick={onCreate} data-testid="ap-create">
                Tạo khoản chi
              </Btn>
            )}
          </>
        }
      />
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-2.5">
        <KpiBox label="Tổng khoản chi (quy đổi VNĐ)" value={fmt(tot.vnd)} valueText={fmt(tot.vnd)} sub={`${rows.length} khoản · Σ Số tiền nguyên tệ × Tỷ giá`} />
        <KpiBox label="Đã thanh toán" value={fmt(tot.paid)} valueText={fmt(tot.paid)} tone="good" badge={tot.vnd ? `${((tot.paid / tot.vnd) * 100).toFixed(1)}%` : undefined} sub="Σ các đợt CFO đã chi" />
        <KpiBox label="Còn phải thanh toán" value={fmt(tot.rem)} valueText={fmt(tot.rem)} tone={tot.rem ? 'bad' : 'good'} sub="= (Số tiền nguyên tệ − Đã TT) × Tỷ giá" />
        <KpiBox
          label="Quá hạn chưa trả đủ"
          value={<span className={overdue.length ? 'text-rose-700' : ''}>{overdue.length}</span>}
          tone={overdue.length ? 'bad' : 'good'}
          sub={overdue.length ? `Còn ${fmt(overdue.reduce((s, p) => s + remVndOf(p), 0))} VNĐ — bấm để lọc` : 'Không có khoản quá hạn'}
          onClick={() => setQuick((v) => (v === 'overdue' ? '' : 'overdue'))}
          active={quick === 'overdue'}
        />
        <KpiBox
          label="Đến hạn trong 7 ngày"
          value={<span className={week.length ? 'text-amber-700' : ''}>{week.length}</span>}
          tone={week.length ? 'bad' : 'good'}
          sub={week.length ? `Cần bố trí ${fmt(week.reduce((s, p) => s + remVndOf(p), 0))} VNĐ — bấm để lọc` : 'Không có khoản sắp đến hạn'}
          onClick={() => setQuick((v) => (v === 'week' ? '' : 'week'))}
          active={quick === 'week'}
        />
      </div>

      <Panel
        title="Tổng hợp khoản chi"
        icon={Wallet}
        noPad
        footer="Quy đổi VNĐ = Số tiền nguyên tệ × Tỷ giá · Số tiền đã thanh toán = Σ các đợt (nguyên tệ) · Còn phải thanh toán = (Số tiền nguyên tệ − Đã thanh toán) × Tỷ giá. Cột nền vàng (Ngày thanh toán thực tế, Hình thức) do CFO điền — 1 dòng có nhiều đợt. Bấm 1 dòng để xem chi tiết. ĐVT: VNĐ."
      >
        <div className="flex flex-wrap items-center gap-2 px-3 py-2 border-b border-slate-200 text-[12px]">
          <span className="relative">
            <Search size={13} className="absolute left-2 top-1/2 -translate-y-1/2 text-slate-400" />
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Tìm ID, người nhận tiền, dự án, nội dung, số HĐ…" className={`${erp.input} h-7 w-80 pl-7`} data-testid="ap-search" />
          </span>
          {(
            [
              ['overdue', 'Quá hạn chưa trả đủ'],
              ['week', 'Đến hạn trong 7 ngày'],
              ['unpaid', `Chưa thanh toán đợt nào (${unpaid.length})`],
            ] as const
          ).map(([k, l]) => (
            <label key={k} className="flex items-center gap-1.5 text-slate-600 cursor-pointer select-none">
              <input type="checkbox" checked={quick === k} onChange={(e) => setQuick(e.target.checked ? k : '')} />
              {l}
            </label>
          ))}
          <span className="ml-auto text-slate-500">{rows.length} khoản</span>
        </div>
        <div className="flex flex-wrap items-center gap-2 px-3 py-1.5 border-b border-slate-200 bg-indigo-50/80 text-[11.5px] text-indigo-900" data-testid="ap-role-info">
          <UserCog size={13} className="shrink-0" />
          {role === 'accountant' ? (
            <span>
              <b>Kế toán</b>: tạo, sửa, xoá, import dòng công nợ (cột A–X) và ghi chú. Nút <b>Chi tiền</b> chỉ CFO bấm được.
            </span>
          ) : role === 'cfo' ? (
            <span>
              <b>CFO</b>: bấm <b>Chi tiền</b> để nhập số tiền chi, ngày, hình thức của từng đợt (điền là chi luôn, cộng ngay vào Số tiền đã thanh toán); bấm biểu tượng bút cạnh ngày ở cột Ngày thanh toán thực tế (hoặc "Sửa ngày" trong chi tiết) để sửa ngày, sửa được nhiều lần, có lưu lịch sử. Thông tin A–X chỉ xem.
            </span>
          ) : (
            <span>
              <b>{user}</b> (nhóm Tài chính): xem toàn bộ và nhập <b>Ghi chú</b> trong chi tiết từng dòng. Nút <b>Chi tiền</b> chỉ CFO bấm được.
            </span>
          )}
          {role !== 'cfo' && (
            <button type="button" className="ml-auto h-6 px-2 rounded-[3px] border border-indigo-300 bg-white text-indigo-800 font-semibold hover:bg-indigo-100" onClick={() => setApUser('CFO')} data-testid="ap-as-cfo">
              Thử với tư cách CFO để chi tiền
            </button>
          )}
        </div>
        {(pending.length > 0 || items.some((p) => p.source === 'request')) && (
          <div className="flex flex-wrap items-center gap-2 px-3 py-1.5 border-b border-slate-200 bg-sky-50/70 text-[11.5px] text-sky-900" data-testid="ap-req-info">
            <FileInput size={13} className="shrink-0" />
            <span>
              Đề nghị thanh toán (QT-003) đã duyệt ở phân hệ Quy trình tự sinh khoản chi (mỗi dòng bảng chi tiết = 1 dòng): đang có <b>{items.filter((p) => p.source === 'request').length}</b> dòng
              {pending.length > 0 && (
                <>
                  , <b className="text-sky-800">{pending.length}</b> dòng mới chờ lấy về
                </>
              )}
              .
            </span>
            {pending.length > 0 && canEditLine(user) && (
              <button type="button" className="text-[#1f5fa8] font-semibold hover:underline" onClick={() => flash(`Đã lấy ${syncFromRequests(projects, refRate)} dòng từ đề nghị thanh toán đã duyệt`)} data-testid="ap-sync">
                Lấy về ngay
              </button>
            )}
          </div>
        )}
        {colF.active.length > 0 && <ColumnFilterBar active={colF.active} filters={colF.filters} labelOf={(k) => LABEL[k] || k} onRemove={(k) => colF.set(k, [])} onClear={colF.clear} className="border-b border-slate-200" />}
        <div className="overflow-auto max-h-[calc(100vh-330px)]">
          <table className={erp.table} data-testid="ap-table">
            <thead className="sticky top-0 z-10">
              <tr>
                <th className={`${th} border-l-0 text-left`}>ID</th>
                <th className={`${th} text-center`}>Ngày đề nghị</th>
                <th className={`${th} text-center`}>Ngày hoàn thiện hồ sơ</th>
                {thF('Hạn thanh toán', 'due', 'text-center')}
                {thF('Người đề nghị', 'requester', 'text-left')}
                {thF('Người nhận tiền', 'payee', 'text-left')}
                {thF('Khối', 'division', 'text-center')}
                {thF('Mã dự án', 'code', 'text-left')}
                <th className={`${th} text-left`}>Tên dự án</th>
                <th className={`${th} text-left`}>Nội dung</th>
                <th className={`${th} text-center`}>Số hóa đơn</th>
                {thF('Loại tiền', 'currency', 'text-center')}
                <th className={`${th} text-right`}>Số tiền nguyên tệ</th>
                <th className={`${th} text-right`}>Tỷ giá</th>
                <th className={`${th} text-right`}>Quy đổi thành tiền VNĐ</th>
                <th className={`${th} text-right`}>Số tiền đã thanh toán</th>
                <th className={`${th} text-right`}>Còn phải thanh toán</th>
                {thF('Công ty', 'company', 'text-center')}
                <th className={`${th} text-left ${CFO_TH}`} title="CFO điền khi có nguồn thanh toán — nhiều đợt / dòng">
                  Ngày thanh toán thực tế
                </th>
                <th className={`${th} text-left ${CFO_TH}`}>
                  <span className="inline-flex items-center gap-1">
                    Hình thức
                    {colF.funnel('method', 'Hình thức')}
                  </span>
                </th>
                <th className={`${th} text-center`}>Quá hạn</th>
                <th className={`${th} text-left`}>Ghi chú</th>
                {thF('Nguồn', 'source', 'text-left')}
                {thF('Trạng thái', 'state', 'text-left')}
                <th className={`${th} border-r-0 text-center sticky right-0 z-20 ${PIN_SHADOW}`}>Thao tác</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((p) => {
                const rem = remFxOf(p);
                const od = isOverdue(p);
                return (
                  <tr key={p.id} className={`${erp.tr} group cursor-pointer ${od ? '!bg-rose-50/60 hover:!bg-rose-50' : ''}`} onClick={() => onOpen(p.id)} data-testid={`ap-row-${p.reqCode}`}>
                    <td className={`${erp.td} border-l-0 ${erp.code} whitespace-nowrap`}>{p.reqCode}</td>
                    <td className={`${erp.td} text-center whitespace-nowrap`}>{dmy(p.requestDate)}</td>
                    <td className={`${erp.td} text-center whitespace-nowrap`}>{dmy(p.docDate)}</td>
                    <td className={`${erp.td} text-center whitespace-nowrap font-semibold`}>{dmy(p.dueDate)}</td>
                    <td className={`${erp.td} whitespace-nowrap`}>{p.requester}</td>
                    <td className={`${erp.td} min-w-[170px]`}>
                      {p.payee}
                      <span className="block text-[11px] text-slate-500 leading-tight mt-0.5">
                        {PAYEE_TYPE_SHORT[p.payeeType]}
                        {p.bankAccount ? <> · <span className="font-mono">{p.bankAccount}</span> · {p.bankName}</> : ' · chưa có tài khoản'}
                      </span>
                    </td>
                    <td className={`${erp.td} text-center font-semibold`}>{p.division}</td>
                    <td className={`${erp.td} ${erp.code} whitespace-nowrap`}>{p.projectCode}</td>
                    <td className={`${erp.td} min-w-[160px]`}>{p.projectName}</td>
                    <td className={`${erp.td} min-w-[200px]`}>{p.content}</td>
                    <td className={`${erp.td} text-center font-mono whitespace-nowrap`}>{p.invoiceNo || <span className="text-slate-300">—</span>}</td>
                    <td className={`${erp.td} text-center`}>{p.currency}</td>
                    <td className={`${erp.td} ${erp.num}`}>{fx(p.amountFx, p.currency)}</td>
                    <td className={`${erp.td} ${erp.num}`}>{fx(p.rate)}</td>
                    <td className={`${erp.td} ${erp.num} font-semibold`}>{fmt(vndOf(p))}</td>
                    <td className={`${erp.td} ${erp.num} text-emerald-700`}>{fx(paidFxOf(p), p.currency)}</td>
                    <td className={`${erp.td} ${erp.num} font-semibold ${rem ? 'text-rose-700' : 'text-slate-400'}`}>{fmt(remVndOf(p))}</td>
                    <td className={`${erp.td} text-center font-semibold`}>{p.company}</td>
                    <td className={`${erp.td} bg-[#fffaf0]`} data-testid={`ap-pays-${p.reqCode}`}>
                      <PaysCell p={p} part="date" onEditDate={canPay(user) ? (pid) => setDlg({ k: 'date', id: p.id, pid }) : undefined} />
                    </td>
                    <td className={`${erp.td} bg-[#fffaf0]`}>
                      <PaysCell p={p} part="method" />
                    </td>
                    <td className={`${erp.td} text-center whitespace-nowrap`}>
                      <LateCell p={p} />
                    </td>
                    <td className={`${erp.td} min-w-[150px] text-slate-600`}>{p.note}</td>
                    <td className={`${erp.td} whitespace-nowrap text-slate-500`}>{SOURCE_LABEL[p.source]}</td>
                    <td className={erp.td}>
                      <Tag cls={STATE_CLS[stateOf(p)]}>{stateOf(p)}</Tag>
                    </td>
                    <td className={`${erp.td} border-r-0 whitespace-nowrap sticky right-0 z-[1] ${PIN_SHADOW} ${od ? 'bg-[#fef5f6]' : 'bg-white group-even:bg-[#f9fafb]'} group-hover:bg-[#eaf2fc]`} onClick={(e) => e.stopPropagation()}>
                      <span className="flex items-center gap-1">
                        <Btn
                          variant="success"
                          icon={HandCoins}
                          className="h-6 !px-2 text-[11.5px]"
                          disabled={!rem || !canPay(user)}
                          title={!rem ? 'Đã trả đủ' : canPay(user) ? `Chi tiền — còn phải chi ${fx(rem, p.currency)} ${p.currency}` : 'Chỉ CFO được chi tiền — chọn CFO ở ô "Đang dùng với tư cách"'}
                          onClick={() => setDlg({ k: 'pay', id: p.id })}
                          data-testid={`pay-${p.reqCode}`}
                        >
                          Chi tiền
                        </Btn>
                        {!canPay(user) && (
                          <Btn icon={canEditLine(user) ? Pencil : FileText} className="h-6 !px-2 text-[11.5px]" onClick={() => onOpen(p.id)}>
                            {canEditLine(user) ? 'Chi tiết / Sửa' : 'Chi tiết'}
                          </Btn>
                        )}
                      </span>
                    </td>
                  </tr>
                );
              })}
              {!rows.length && (
                <tr>
                  <td colSpan={25} className={`${erp.td} border-x-0 py-8 text-center text-slate-400`}>
                    Không có khoản chi nào phù hợp.
                  </td>
                </tr>
              )}
            </tbody>
            {rows.length > 0 && (
              <tfoot className="sticky bottom-0">
                <tr className={erp.totalRow}>
                  <td colSpan={14} className={`${erp.td} border-l-0`}>
                    TỔNG ({rows.length} khoản)
                  </td>
                  <td className={`${erp.td} ${erp.num}`}>{fmt(tot.vnd)}</td>
                  <td className={`${erp.td} ${erp.num}`} title="Quy đổi VNĐ">
                    {fmt(tot.paid)}
                  </td>
                  <td className={`${erp.td} ${erp.num}`}>{fmt(tot.rem)}</td>
                  <td colSpan={7} className={erp.td} />
                  <td className={`${erp.td} border-r-0 sticky right-0 z-[1] bg-[#fff6d6] ${PIN_SHADOW}`} />
                </tr>
              </tfoot>
            )}
          </table>
        </div>
      </Panel>
      {cur && <PayModal p={cur} onClose={() => setDlg(null)} flash={flash} />}
      {curD && curPay && <DateModal p={curD} pay={curPay} onClose={() => setDlg(null)} flash={flash} />}
      {dlg?.k === 'import' && <ImportModal onClose={() => setDlg(null)} flash={flash} />}
    </>
  );
};

// ==========================================================================
// Màn 2 — Tạo / Chi tiết
// ==========================================================================
type Draft = { reqCode: string; requestDate: string; docDate: string; dueDate: string; requester: string; payee: string; payeeType: PayeeType; bankAccount: string; bankName: string; division: string; projectCode: string; content: string; invoiceNo: string; currency: string; amountFx: string; rate: string; company: string; note: string };
const toDraft = (p: Payable | undefined, code: string): Draft =>
  p
    ? { reqCode: p.reqCode, requestDate: p.requestDate, docDate: p.docDate, dueDate: p.dueDate, requester: p.requester, payee: p.payee, payeeType: p.payeeType, bankAccount: p.bankAccount, bankName: p.bankName, division: p.division, projectCode: p.projectCode, content: p.content, invoiceNo: p.invoiceNo, currency: p.currency, amountFx: fx(p.amountFx, p.currency), rate: fx(p.rate), company: p.company, note: p.note }
    : { reqCode: code, requestDate: todayIso(), docDate: todayIso(), dueDate: addDays(todayIso(), 30), requester: '', payee: '', payeeType: 'external', bankAccount: '', bankName: '', division: '', projectCode: '', content: '', invoiceNo: '', currency: 'VND', amountFx: '', rate: '1', company: 'AQT', note: '' };

const FormScreen: React.FC<{ id?: string; onBack: () => void; onSaved: (id: string) => void; flash: Flash }> = ({ id, onBack, onSaved, flash }) => {
  const { items } = usePayables();
  const user = useApUser();
  const { projects } = useBusinessProjects();
  const { currencies } = useReceivables();
  const p = id ? items.find((x) => x.id === id) : undefined;
  const editor = canEditLine(user);
  const [editing, setEditing] = useState(!p);
  const [f, setF] = useState<Draft>(() => toDraft(p, nextCode(items)));
  const [touched, setTouched] = useState(false);
  const [dlg, setDlg] = useState<{ k: 'pay'; pay?: ApPayment } | { k: 'date'; pay: ApPayment } | { k: 'delpay'; pay: ApPayment } | { k: 'delete' } | null>(null);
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
    reqCode: !f.reqCode.trim() ? 'Nhập ID.' : items.some((x) => x.id !== id && x.reqCode.trim().toLowerCase() === f.reqCode.trim().toLowerCase()) ? 'ID đã có trong danh sách.' : '',
    requestDate: !f.requestDate ? 'Nhập ngày đề nghị.' : '',
    docDate: f.docDate && f.requestDate && f.docDate < f.requestDate ? 'Ngày hoàn thiện hồ sơ không được trước ngày đề nghị.' : '',
    dueDate: !f.dueDate ? 'Nhập hạn thanh toán.' : '',
    payee: f.payeeType === 'employee' ? (!f.payee ? 'Chọn nhân viên nhận tiền.' : !EMPLOYEES.includes(f.payee) ? 'Chọn nhân viên trong danh sách.' : '') : !f.payee.trim() ? 'Nhập tên cá nhân / tổ chức nhận tiền.' : '',
    bankAccount: f.bankAccount.trim() && !/^\d{6,20}$/.test(f.bankAccount.replace(/\s/g, '')) ? 'Số tài khoản chỉ gồm chữ số (6–20 số).' : f.bankAccount.trim() && !f.bankName.trim() ? 'Nhập ngân hàng của tài khoản.' : '',
    projectCode: f.projectCode.trim() && !proj ? 'Không tìm thấy mã dự án trong Danh sách dự án.' : '',
    division: !(proj?.division || f.division) ? 'Chọn khối.' : '',
    content: !f.content.trim() ? 'Nhập nội dung.' : '',
    amountFx: amount == null || amount <= 0 ? 'Nhập số tiền nguyên tệ lớn hơn 0.' : amount < paid - 0.005 ? `Số tiền không được nhỏ hơn số đã thanh toán (${fx(paid, f.currency)}).` : '',
    rate: f.currency !== 'VND' && (rate == null || rate <= 0) ? 'Nhập tỷ giá lớn hơn 0.' : '',
    company: !f.company ? 'Chọn công ty.' : '',
  };
  const firstErr = Object.values(errs).find(Boolean) || '';
  const show = (k: keyof Draft) => (touched ? errs[k] : '');
  const inp = (k: keyof Draft, extra = '') => `${erp.inputFull} ${show(k) ? '!border-rose-400 bg-rose-50/40' : ''} ${extra}`;
  const doSave = (again: boolean) => {
    setTouched(true);
    if (firstErr) return flash(firstErr, 'error');
    if (p && f.currency !== p.currency && p.payments.length) return flash('Dòng đã có đợt thanh toán — không đổi loại tiền.', 'error');
    const rec: Payable = {
      ...(p || { id: `AP-${Date.now()}`, source: 'manual' as const, payments: [], history: [] }),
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
    };
    apActions.save(user, rec, !p);
    flash(p ? `Đã lưu thay đổi ${rec.reqCode}` : `Đã tạo ${rec.reqCode} — ${fmt(vnd)} VNĐ`);
    if (again) {
      setF({ ...toDraft(undefined, nextCode([rec, ...items])), requester: f.requester, company: f.company });
      setTouched(false);
    } else if (p) setEditing(false);
    else onSaved(rec.id);
  };
  const ro = !editing;
  const pickCurrency = (c: string) => set({ currency: c, rate: c === 'VND' ? '1' : fx(currencies.find((x) => x.code === c)?.refRate || 0) });
  return (
    <>
      <ErpTitleBar
        crumbs={[...CRUMBS, p ? p.reqCode : 'Tạo khoản chi']}
        title={p ? `Chi tiết khoản chi — ${p.reqCode}` : 'Tạo khoản chi'}
        onBack={onBack}
        backLabel="Tổng hợp khoản chi"
        backVariant="primary"
        actions={<UserSelect />}
      />
      {p && (
        <div className="grid grid-cols-2 lg:grid-cols-5 gap-2.5">
          <KpiBox label="Quy đổi thành tiền VNĐ" value={fmt(vndOf(p))} valueText={fmt(vndOf(p))} sub={p.currency !== 'VND' ? `${fx(p.amountFx, p.currency)} ${p.currency} × ${fx(p.rate)}` : 'VND'} />
          <KpiBox label="Số tiền đã thanh toán" value={`${fx(paidFxOf(p), p.currency)}`} tone="good" sub={`${p.currency} · ${p.payments.length} đợt`} />
          <KpiBox label="Còn phải thanh toán (VNĐ)" value={fmt(remVndOf(p))} valueText={fmt(remVndOf(p))} tone={remVndOf(p) ? 'bad' : 'good'} sub={stateOf(p)} />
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
              <Btn variant="success" icon={HandCoins} className="h-7" disabled={!remFxOf(p) || !canPay(user)} title={!remFxOf(p) ? 'Đã trả đủ' : canPay(user) ? 'Nhập số tiền chi' : 'Chỉ CFO được chi tiền — chọn CFO ở ô "Đang dùng với tư cách"'} onClick={() => setDlg({ k: 'pay' })} data-testid="detail-pay">
                Chi tiền
              </Btn>
              {editor && !editing && (
                <Btn icon={Pencil} className="h-7" onClick={() => (setF(toDraft(p, p.reqCode)), setTouched(false), setEditing(true))} data-testid="ap-edit">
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
                  <Btn className="h-8" onClick={() => (setF(toDraft(p, p.reqCode)), setEditing(false), setTouched(false))}>
                    Huỷ sửa
                  </Btn>
                ) : (
                  <Btn icon={Save} className="h-8" onClick={() => doSave(true)} data-testid="ap-save-next">
                    Lưu & tạo tiếp
                  </Btn>
                )}
                <Btn variant="primary" icon={Save} className="h-8" onClick={() => doSave(false)} data-testid="ap-save">
                  {p ? 'Lưu thay đổi' : 'Lưu công nợ'}
                </Btn>
              </span>
            </div>
          )
        }
      >
        <div className="grid md:grid-cols-2 gap-x-8 gap-y-2.5 max-w-[1100px]">
          <FormRow label="ID (số đề nghị trên iMIS)" required error={show('reqCode')}>
            <input value={f.reqCode} disabled={ro || p?.source === 'request'} onChange={(e) => set({ reqCode: e.target.value })} className={inp('reqCode', 'font-mono')} data-testid="f-id" />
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
          <FormRow label="Người đề nghị">
            <input list="ap-people" value={f.requester} disabled={ro} onChange={(e) => set({ requester: e.target.value })} className={inp('requester')} data-testid="f-requester" />
            <datalist id="ap-people">
              {PROC_PEOPLE.map((x) => (
                <option key={x} value={x} />
              ))}
            </datalist>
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
            <input value={f.invoiceNo} disabled={ro} onChange={(e) => set({ invoiceNo: e.target.value })} className={inp('invoiceNo', 'font-mono')} />
          </FormRow>
          <FormRow label="Loại tiền" required>
            <select value={f.currency} disabled={ro} onChange={(e) => pickCurrency(e.target.value)} className={erp.inputFull} data-testid="f-currency">
              {currencies.map((c) => (
                <option key={c.code} value={c.code}>
                  {c.code} — {c.name}
                </option>
              ))}
            </select>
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
        <div className="grid 2xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)] gap-3">
          <Panel
            title={`Các đợt thanh toán (cột Y–AB — CFO điền) · ${p.payments.length} đợt`}
            icon={HandCoins}
            noPad
            actions={
              <Btn variant="success" icon={HandCoins} className="h-7" disabled={!remFxOf(p) || !canPay(user)} title={!remFxOf(p) ? 'Đã trả đủ' : canPay(user) ? 'Nhập số tiền chi' : 'Chỉ CFO được chi tiền — chọn CFO ở ô "Đang dùng với tư cách"'} onClick={() => setDlg({ k: 'pay' })} data-testid="add-pay">
                Chi tiền
              </Btn>
            }
          >
            <div className="overflow-auto">
            <table className={erp.table} data-testid="pay-table">
              <thead>
                <tr>
                  {['Đợt', 'Ngày thanh toán thực tế', `Số tiền (${p.currency})`, 'Quy đổi VNĐ', 'Hình thức', 'Luỹ kế đã TT', 'Còn phải TT (VNĐ)', 'Ghi chú', 'Người ghi nhận', ''].map((h, i) => (
                    <th key={i} className={`${erp.th} border-t-0 ${i === 0 ? 'border-l-0' : ''} ${i === 9 ? 'border-r-0' : ''}`}>
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {p.payments.map((x, i, arr) => {
                    const cum = arr.slice(0, i + 1).reduce((s, z) => s + z.amountFx, 0);
                    const edits = p.history.filter((h) => h.action === 'Sửa đợt thanh toán' && h.detail.startsWith(`Đợt ${i + 1}:`)).length;
                    return (
                      <tr key={x.id} className={erp.tr} data-testid={`pay-row-${i + 1}`}>
                        <td className={`${erp.td} border-l-0 text-center`}>{i + 1}</td>
                        <td className={`${erp.td} text-center whitespace-nowrap font-semibold`}>
                          {dmy(x.date)}
                          {edits > 0 && <span className="ml-1 text-[10.5px] font-normal text-amber-700">(sửa {edits} lần)</span>}
                        </td>
                        <td className={`${erp.td} ${erp.num} text-emerald-700 font-semibold`}>{fx(x.amountFx, p.currency)}</td>
                        <td className={`${erp.td} ${erp.num}`}>{fmt(x.amountFx * p.rate)}</td>
                        <td className={erp.td}>{x.method}</td>
                        <td className={`${erp.td} ${erp.num}`}>{fx(cum, p.currency)}</td>
                        <td className={`${erp.td} ${erp.num}`}>{fmt(Math.max(0, p.amountFx - cum) * p.rate)}</td>
                        <td className={erp.td}>{x.note || ''}</td>
                        <td className={`${erp.td} whitespace-nowrap`}>{x.by}</td>
                        <td className={`${erp.td} border-r-0 whitespace-nowrap`}>
                          {canPay(user) && (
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
                  })}
                {!p.payments.length && (
                  <tr>
                    <td colSpan={10} className={`${erp.td} border-x-0 py-6 text-center text-slate-400`}>
                      Chưa trả đợt nào. {canPay(user) ? 'Bấm "Chi tiền" và nhập số tiền chi khi có nguồn.' : 'CFO bấm "Chi tiền" khi có nguồn thanh toán.'}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
            </div>
          </Panel>
          <Panel title="Ghi chú (nhóm Tài chính)" icon={MessageSquare}>
            <textarea value={note} onChange={(e) => setNote(e.target.value)} rows={4} placeholder="Ghi chú cho khoản chi — mọi người trong nhóm Tài chính nhập được" className={`${erp.inputFull} h-auto py-1.5`} data-testid="ap-note" />
            <div className="flex justify-between items-center mt-2 text-[11.5px] text-slate-500">
              <span>Đang nhập với tư cách {user}</span>
              <Btn variant="primary" icon={Save} className="h-7" disabled={note.trim() === p.note} onClick={() => (apActions.setNote(user, p.id, note.trim()), flash('Đã lưu ghi chú'))} data-testid="ap-note-save">
                Lưu ghi chú
              </Btn>
            </div>
          </Panel>
          <Panel title="Lịch sử thay đổi" icon={History} noPad className="2xl:col-span-2">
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
                  {[...p.history].reverse().map((h, i) => (
                    <tr key={i} className={erp.tr}>
                      <td className={`${erp.td} border-l-0 whitespace-nowrap`}>{dt(h.at)}</td>
                      <td className={`${erp.td} whitespace-nowrap`}>{h.by}</td>
                      <td className={`${erp.td} whitespace-nowrap font-semibold ${h.action.includes('đợt') ? 'text-amber-700' : h.action === 'Thanh toán' ? 'text-emerald-700' : 'text-[#1e3a5f]'}`}>{h.action}</td>
                      <td className={erp.td}>{h.detail}</td>
                      <td className={`${erp.td} border-r-0 italic text-slate-600`}>{h.reason || ''}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Panel>
        </div>
      )}

      {p && dlg?.k === 'pay' && <PayModal p={p} pay={dlg.pay} onClose={() => setDlg(null)} flash={flash} />}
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
            {p.source === 'request' && ' Dòng này sinh từ đề nghị thanh toán: xoá xong sẽ được lấy lại ở lần đồng bộ sau nếu đề nghị vẫn ở trạng thái đã duyệt.'}
          </p>
        </Modal>
      )}
    </>
  );
};

// ==========================================================================
// Import Excel (đúng mẫu "Phải trả": 2 dòng tiêu đề, ngày tách Ngày / Tháng / Năm)
// ==========================================================================
type ImpRow = { line: number; errors: string[]; warnings: string[]; rec?: Payable };
const ImportModal: React.FC<{ onClose: () => void; flash: Flash }> = ({ onClose, flash }) => {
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
  const analyse = async (file: File) => {
    setErr('');
    setRows(null);
    setName(file.name);
    try {
      const wb = XLSX.read(await file.arrayBuffer(), { type: 'array' });
      const sh = wb.Sheets[wb.SheetNames.find((n) => n.toLowerCase().includes('phải trả')) || wb.SheetNames[0]];
      const aoa = XLSX.utils.sheet_to_json<unknown[]>(sh, { header: 1, raw: true, defval: '' });
      const hr = aoa.findIndex((r) => String(r[0]).trim() === 'ID' && aoa[aoa.indexOf(r)].some((c) => String(c).includes('Người nhận tiền')));
      if (hr < 0) throw new Error('Không thấy dòng tiêu đề của mẫu "Phải trả" (ô A = "ID", có cột "Người nhận tiền").');
      const out: ImpRow[] = [];
      const seen = new Set(items.map((x) => x.reqCode.toLowerCase()));
      aoa.slice(hr + 1).forEach((r, k) => {
        const line = hr + 2 + k;
        const cell = (i: number) => (typeof r[i] === 'string' ? (r[i] as string).trim() : r[i]);
        const s = (i: number) => String(cell(i) ?? '').trim();
        if (!r.some((c) => String(c).trim())) return;
        const e: string[] = [];
        const w: string[] = [];
        const id = s(0);
        const code = s(13);
        const bp = projects.find((x) => x.masterCode === code);
        const cur = (s(17) || 'VND').toUpperCase();
        const amount = num(cell(18));
        let rate = cur === 'VND' ? 1 : num(cell(19));
        const paid = num(cell(21));
        const reqDate = dateOf(cell(1), cell(2), cell(3));
        const docDate = dateOf(cell(4), cell(5), cell(6));
        const due = dateOf(cell(7), cell(8), cell(9));
        const payDate = dateOf(cell(24), cell(25), cell(26));
        if (!id) e.push('Thiếu ID');
        else if (id.length > 30 || id.split(/\s+/).length > 3) e.push('ID không hợp lệ (dòng ghi chú / hướng dẫn?)');
        else if (seen.has(id.toLowerCase())) e.push(`ID ${id} đã có trong danh sách`);
        if (!s(15)) e.push('Thiếu Nội dung');
        if (!s(11)) e.push('Thiếu Người nhận tiền');
        if (!Number.isFinite(amount) || amount <= 0) e.push('Số tiền nguyên tệ phải > 0');
        if (!currencies.some((c) => c.code === cur)) e.push(`Loại tiền ${cur} chưa có trong danh mục`);
        if (cur !== 'VND' && !(rate > 0)) {
          rate = currencies.find((c) => c.code === cur)?.refRate || NaN;
          if (rate > 0) w.push(`Thiếu tỷ giá — lấy tỷ giá tham khảo ${fx(rate)}`);
          else e.push('Thiếu tỷ giá');
        }
        if (reqDate === 'x' || docDate === 'x' || due === 'x' || payDate === 'x') e.push('Ngày / tháng không hợp lệ');
        if (!reqDate) e.push('Thiếu Ngày đề nghị');
        if (!due) e.push('Thiếu Hạn thanh toán');
        if (code && !bp) w.push(`Mã dự án ${code} không có trong Danh sách dự án — giữ tên dự án theo file`);
        const div = bp?.division || s(12);
        if (!div) e.push('Thiếu Khối');
        else if (!bp && !DIVISIONS.includes(div)) w.push(`Khối ${div} ngoài danh mục ${DIVISIONS.join(', ')}`);
        const company = s(23).toUpperCase();
        if (!company) e.push('Thiếu Công ty');
        else if (!COMPANIES.includes(company)) e.push(`Công ty ${company} ngoài danh mục ${COMPANIES.join(', ')}`);
        if (Number.isFinite(paid) && paid > amount + 0.005) e.push('Số tiền đã thanh toán lớn hơn số tiền nguyên tệ');
        if (Number.isFinite(paid) && paid > 0 && !payDate) w.push('Có số đã thanh toán nhưng thiếu ngày thanh toán thực tế — ghi nhận ngày import');
        if (!e.length) {
          seen.add(id.toLowerCase());
          const rec: Payable = {
            id: `AP-imp-${Date.now()}-${k}`,
            reqCode: id,
            source: 'import',
            requestDate: reqDate,
            docDate: docDate && docDate !== 'x' ? docDate : '',
            dueDate: due,
            requester: s(10),
            payee: s(11),
            ...payeeInfo(s(11)),
            division: div,
            projectCode: code,
            projectName: bp?.name || s(14),
            content: s(15),
            invoiceNo: s(16),
            currency: cur,
            amountFx: amount,
            rate,
            company,
            note: s(28),
            payments: [],
            history: [{ at: new Date().toISOString(), by: user, action: 'Import Excel', detail: `File ${file.name}, dòng ${line}` }],
          };
          if (Number.isFinite(paid) && paid > 0) {
            const pd = payDate && payDate !== 'x' ? payDate : todayIso();
            rec.payments.push({ id: `TT-imp-${k}`, date: pd, amountFx: paid, method: s(27) || 'Khác', note: 'Số đã thanh toán theo file import', by: user, at: new Date().toISOString() });
            rec.history.push({ at: new Date().toISOString(), by: user, action: 'Thanh toán', detail: `Đợt 1 (import): ${fx(paid, cur)} ${cur} ngày ${dmy(pd)} · ${s(27) || 'Khác'}` });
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
      title="Import khoản chi từ Excel"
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
        "Số tiền đã thanh toán" &gt; 0 ⇒ ghi nhận 1 đợt thanh toán theo Ngày thanh toán thực tế và Hình thức (Y–AB).
      </p>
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
            <b className="text-emerald-700">{good.length}</b> dòng hợp lệ · <b className="text-rose-700">{rows.length - good.length}</b> dòng lỗi (bỏ qua)
          </p>
          <div className="max-h-[50vh] overflow-auto border border-slate-200 rounded-[3px]">
            <table className={erp.table} data-testid="imp-table">
              <thead className="sticky top-0">
                <tr>
                  {['Dòng', 'ID', 'Người nhận tiền', 'Nội dung', 'Số tiền', 'Đã TT', 'Kết quả'].map((h) => (
                    <th key={h} className={erp.th}>
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.line} className={r.rec ? erp.tr : 'bg-rose-50/60'}>
                    <td className={`${erp.td} text-center`}>{r.line}</td>
                    <td className={`${erp.td} font-mono`}>{r.rec?.reqCode || ''}</td>
                    <td className={erp.td}>{r.rec?.payee || ''}</td>
                    <td className={erp.td}>{r.rec?.content || ''}</td>
                    <td className={`${erp.td} ${erp.num}`}>{r.rec ? `${fx(r.rec.amountFx, r.rec.currency)} ${r.rec.currency}` : ''}</td>
                    <td className={`${erp.td} ${erp.num}`}>{r.rec ? fx(paidFxOf(r.rec), r.rec.currency) : ''}</td>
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
                ))}
              </tbody>
            </table>
          </div>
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
  const [screen, setScreen] = useState<{ k: 'list' } | { k: 'form'; id?: string }>({ k: 'list' });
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
        <SummaryScreen onCreate={() => setScreen({ k: 'form' })} onOpen={(id) => setScreen({ k: 'form', id })} flash={flash} />
      ) : (
        <FormScreen key={screen.id || 'new'} id={screen.id} onBack={() => setScreen({ k: 'list' })} onSaved={(id) => setScreen({ k: 'form', id })} flash={flash} />
      )}
    </ErpPage>
  );
};
