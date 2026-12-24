/**
 * BizContractPage — "Quản lý hợp đồng" (module Quản trị dự án & Tài chính).
 *  Hợp đồng ĐÃ KÝ của các dự án kinh doanh, thông tin lấy từ Phương án kinh doanh (PAKD) của dự án (thiếu thì lấy khung Hợp đồng của dự án).
 *  1. Danh sách hợp đồng: số HĐ, ngày ký, dự án, khách hàng, giá trị, thời hạn (còn bao nhiêu ngày), mốc tiếp theo, mốc quá hạn,
 *     phụ lục, đã xuất hoá đơn / đã thu / còn phải thu (đối chiếu Công nợ phải thu); lọc nhanh, phễu lọc cột, xuất Excel.
 *  2. Chi tiết hợp đồng: thông tin HĐ (sửa được ⇒ ghi vào dự án và tự đồng bộ xuống PAKD), phạm vi công việc,
 *     mốc nghiệm thu / thanh toán (kế hoạch theo PAKD + theo dõi ngày gửi hồ sơ / nghiệm thu thực tế), phụ lục & file, công nợ phải thu, lịch sử.
 *  3. Hợp đồng NGOÀI DỰ ÁN (15/12/2026): nút "Thêm hợp đồng" — hợp đồng công ty tự quản lý, không gắn dự án (Bán ra / Mua vào),
 *     tự nhập mốc, phụ lục, liên danh; sửa / xoá (bắt buộc lý do) tại màn này; nhãn "Ngoài dự án"; không đối chiếu công nợ.
 *  4. Chốt 22/12/2026: sửa hợp đồng không qua duyệt; phân quyền theo thao tác (contractPerms); phụ lục tự đổi giá trị / thời hạn hiện hành;
 *     trạng thái Hoàn thành (nghiệm thu hết mốc) và Thanh lý (ngày + biên bản, huỷ được).
 */
import React, { useEffect, useMemo, useState } from 'react';
import * as XLSX from 'xlsx';
import { AlertCircle, CalendarClock, CheckCircle2, ClipboardCheck, Download, ExternalLink, FileSignature, FileText, Filter, HandCoins, History, Undo2, Paperclip, Pencil, Plus, Save, Search, Trash2, Wallet, X } from 'lucide-react';
import { BizProject, useBusinessProjects } from '../business/BusinessProjectContext';
import { Receivable, paidOf, remainingOf, revenueOf, stateOf as recStateOf, totalOf, useReceivables } from '../business/ReceivableContext';
import {
  ContractRow, EXPIRE_SOON_DAYS, MS_SOON_DAYS, MsState, MsTrack, TermState, contractOf, ctActions, isAccepted, extRowOf, realMs, daysBetween, dmy, msAmount, msDue, msKey, msPayable, msStateOf, my, seedContracts, termOf, todayIso, useContracts,
} from '../business/contractStore';
import type { PakdMilestone } from '../business/pakd';
import { msDateError } from '../business/pakd';
import { openBizProject } from '../projects/projectLinks';
import { AttachmentList, ContractModal, JvSummary, JvTag } from './ContractModal';
import { jvName } from '../business/jvPartnerStore';
import { extActions, useExtContracts } from '../business/externalContractStore';
import { ExtContractModal } from './ExtContractModal';
import { CT_PERMS, CtPerm, CtViewer, ctCan, inScope, viewerKey, viewerLabel, viewersOf } from '../business/contractPerms';
import type { BizAttachment } from '../business/BusinessProjectContext';
import { ColumnFilterBar, useColumnFilters } from './erp/ColumnFilter';
import { Btn, ErpPage, ErpTitleBar, FormRow, KpiBox, Panel, Tag, erp } from './erp/Erp';

import { PagedRows } from './erp/Paging';
const CRUMBS = ['Quản trị dự án & Tài chính', 'Quản lý hợp đồng'];
/** Lý do không sửa được (trống = sửa được) — kiểm quyền, trạng thái dự án, thanh lý. */
const editBlock = (v: CtViewer, c: ContractRow) => {
  const perm: CtPerm = c.ext ? 'editExt' : 'editProject';
  if (!ctCan(v, perm)) return `Chưa có quyền ${CT_PERMS[perm].label}`;
  if (termOf(c).state === 'Thanh lý') return 'Hợp đồng đã thanh lý — huỷ thanh lý trước khi sửa';
  if (!c.ext && c.p.status === 'Kết thúc') return 'Dự án đã Đóng — hợp đồng chỉ xem';
  if (!c.ext && c.p.status === 'Chờ duyệt mã') return 'Dự án chưa được cấp mã — hợp đồng chỉ xem';
  return '';
};
const PIN_SHADOW = 'shadow-[-4px_0_6px_-2px_rgba(15,23,42,0.12)]';
const fmt = (v: number) => Math.round(v || 0).toLocaleString('en-US');
const dt = (iso: string) => {
  const d = new Date(iso);
  const p = (x: number) => String(x).padStart(2, '0');
  return `${p(d.getDate())}/${p(d.getMonth() + 1)}/${d.getFullYear()} ${p(d.getHours())}:${p(d.getMinutes())}`;
};
type Flash = (msg: string, kind?: 'ok' | 'error') => void;

const TERM_CLS: Record<TermState, string> = {
  'Thanh lý': 'bg-slate-200 text-slate-700 border-slate-400',
  'Hoàn thành': 'bg-sky-50 text-sky-800 border-sky-300',
  'Chưa bắt đầu': 'bg-slate-100 text-slate-600 border-slate-300',
  'Đang hiệu lực': 'bg-emerald-50 text-emerald-700 border-emerald-300',
  'Sắp hết hạn': 'bg-amber-50 text-amber-800 border-amber-300',
  'Hết hạn': 'bg-rose-50 text-rose-700 border-rose-300',
};
const MS_CLS: Record<MsState, string> = {
  'Đã nghiệm thu': 'bg-emerald-50 text-emerald-700 border-emerald-300',
  'Đã gửi hồ sơ': 'bg-sky-50 text-sky-800 border-sky-300',
  'Quá hạn': 'bg-rose-50 text-rose-700 border-rose-300',
  'Sắp đến hạn': 'bg-amber-50 text-amber-800 border-amber-300',
  'Chưa đến hạn': 'bg-slate-100 text-slate-600 border-slate-300',
  'Chưa có thời điểm': 'bg-slate-100 text-slate-500 border-slate-300',
};

/** Nhãn hợp đồng ngoài dự án / mua vào. */
const ExtTag: React.FC = () => <Tag cls="bg-amber-50 text-amber-800 border-amber-300 font-sans">Ngoài dự án</Tag>;
const KindTag: React.FC<{ c: ContractRow }> = ({ c }) => (c.kind === 'Mua vào' ? <Tag cls="bg-slate-100 text-slate-700 border-slate-300 font-sans">Mua vào</Tag> : null);

// ==========================================================================
// Đối chiếu Công nợ phải thu
// ==========================================================================
const codesOf = (p: BizProject) => [p.masterCode, p.businessCode, p.productionCode, p.warranty?.code].filter(Boolean) as string[];
const recOf = (p: BizProject, items: Receivable[]) => {
  const cs = codesOf(p);
  return items.filter((r) => r.projectCode && (cs.includes(r.projectCode) || (p.masterCode && r.projectCode.startsWith(`${p.masterCode}.`))));
};
interface Collect {
  /** Đã xuất hoá đơn — doanh thu trước VAT. */
  invoiced: number;
  /** Đã thu (gồm VAT). */
  paid: number;
  /** Còn phải thu trên các hoá đơn đã xuất (gồm VAT). */
  remaining: number;
  /** Giá trị HĐ chưa xuất hoá đơn (trước VAT). */
  notInvoiced: number;
  recs: Receivable[];
}
const collectOf = (c: ContractRow, items: Receivable[]): Collect => {
  // Hợp đồng ngoài dự án: không có mã dự án ⇒ không đối chiếu Công nợ phải thu
  const recs = c.ext ? [] : recOf(c.p, items);
  const real = recs.filter((r) => !r.forecast);
  const invoiced = real.reduce((s, r) => s + revenueOf(r), 0);
  return {
    invoiced,
    paid: recs.reduce((s, r) => s + paidOf(r), 0),
    remaining: real.reduce((s, r) => s + remainingOf(r), 0),
    notInvoiced: Math.max(0, c.value - invoiced),
    recs,
  };
};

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

const TermCell: React.FC<{ c: ContractRow }> = ({ c }) => {
  const { liq } = useContracts();
  const t = termOf(c);
  return (
    <span className="inline-flex flex-col gap-0.5">
      <Tag cls={TERM_CLS[t.state]}>{t.state}</Tag>
      <span className={`text-[11px] ${t.state === 'Hết hạn' ? 'text-rose-700' : t.state === 'Sắp hết hạn' ? 'text-amber-700 font-semibold' : 'text-slate-500'}`}>
        {t.state === 'Thanh lý' ? `Ngày ${dmy(liq[c.p.id]?.date || '')}` : t.state === 'Hoàn thành' ? 'Đã nghiệm thu hết mốc' : t.state === 'Hết hạn' ? `Quá ${-t.daysLeft} ngày` : t.state === 'Chưa bắt đầu' ? `Bắt đầu ${dmy(c.from)}` : `Còn ${t.daysLeft} ngày`}
      </span>
    </span>
  );
};

/** Mốc cần theo dõi: mốc thật của hợp đồng chưa thanh lý. */
const openMs = (c: ContractRow) => (termOf(c).state === 'Thanh lý' ? [] : realMs(c));
/** Mốc tiếp theo = mốc có tháng sớm nhất chưa nghiệm thu (mốc chưa có tháng xếp cuối). */
const nextMs = (c: ContractRow, track: Record<string, MsTrack>) =>
  openMs(c).filter((m) => !isAccepted(track[msKey(c.p.id, m.id)])).sort((a, b) => (a.month || '9999').localeCompare(b.month || '9999'))[0];
/** Chữ ở cột Mốc tiếp theo khi không còn mốc. */
const noMsText = (c: ContractRow) => (termOf(c).state === 'Thanh lý' ? 'Đã thanh lý' : realMs(c).length ? 'Đã nghiệm thu hết' : 'Chưa nhập mốc');
const overdueMs = (c: ContractRow, track: Record<string, MsTrack>) => openMs(c).filter((m) => msStateOf(m, track[msKey(c.p.id, m.id)]) === 'Quá hạn');

// ==========================================================================
// Màn 1 — Danh sách hợp đồng
// ==========================================================================
type Quick = '' | 'active' | 'soon' | 'expired' | 'done' | 'liq' | 'msOverdue' | 'ms30' | 'toCollect' | 'proj' | 'ext' | 'buy';
const ListScreen: React.FC<{ viewer: CtViewer; viewerPicker: React.ReactNode; rows: ContractRow[]; onOpen: (id: string) => void; onEdit: (id: string) => void; onCreate: () => void; flash: Flash }> = ({ viewer, viewerPicker, rows: all, onOpen, onEdit, onCreate, flash }) => {
  const { track, liq } = useContracts();
  const { items } = useReceivables();
  const today = todayIso();
  const [q, setQ] = useState('');
  const [quick, setQuick] = useState<Quick>('');
  const col = useMemo(() => new Map(all.map((c) => [c.p.id, collectOf(c, items)])), [all, items]);
  const isMs30 = (c: ContractRow) => openMs(c).some((m) => {
    const st = msStateOf(m, track[msKey(c.p.id, m.id)]);
    return st === 'Sắp đến hạn';
  });
  const needle = q.trim().toLowerCase();
  const base = all
    .filter((c) => !needle || [c.number, c.p.name, c.p.masterCode, c.p.customerName, c.p.division, c.p.salesDirector, ...c.p.am, c.partner, ...c.jvShares.map((r) => jvName(r.partnerId))].some((v) => (v || '').toLowerCase().includes(needle)))
    .filter((c) => {
      const t = termOf(c).state;
      return quick === 'active'
        ? t === 'Đang hiệu lực' || t === 'Sắp hết hạn'
        : quick === 'soon'
          ? t === 'Sắp hết hạn'
          : quick === 'expired'
            ? t === 'Hết hạn'
            : quick === 'done'
            ? t === 'Hoàn thành'
            : quick === 'liq'
            ? t === 'Thanh lý'
            : quick === 'msOverdue'
              ? overdueMs(c, track).length > 0
              : quick === 'ms30'
                ? isMs30(c)
                : quick === 'toCollect'
                  ? (col.get(c.p.id)?.remaining || 0) > 0
                  : quick === 'proj'
                    ? !c.ext
                    : quick === 'ext'
                      ? !!c.ext
                      : quick === 'buy'
                        ? c.kind === 'Mua vào'
                        : true;
    })
    .sort((a, b) => (b.signDate || b.from).localeCompare(a.signDate || a.from));
  const getters = useMemo(
    () => ({
      division: (c: ContractRow) => c.p.division,
      customer: (c: ContractRow) => c.partner,
      source: (c: ContractRow) => (c.ext ? 'Ngoài dự án' : 'Theo dự án'),
      kind: (c: ContractRow) => c.kind,
      sales: (c: ContractRow) => c.p.salesDirector,
      term: (c: ContractRow) => termOf(c).state,
      next: (c: ContractRow) => {
        const m = nextMs(c, track);
        return m ? msStateOf(m, track[msKey(c.p.id, m.id)]) : noMsText(c);
      },
      year: (c: ContractRow) => (c.signDate || c.from).slice(0, 4),
    }),
    [track, liq],
  );
  const LABEL: Record<string, string> = { division: 'Khối', customer: 'Khách hàng / Đối tác', source: 'Nguồn', kind: 'Loại HĐ', sales: 'GĐ kinh doanh', term: 'Trạng thái', next: 'Mốc tiếp theo', year: 'Năm ký' };
  const colF = useColumnFilters<ContractRow>(base, getters);
  const rows = colF.rows;
  const sum = (f: (c: ContractRow) => number) => rows.reduce((s, c) => s + f(c), 0);
  const msOver = all.filter((c) => overdueMs(c, track).length > 0);
  const soon = all.filter((c) => termOf(c).state === 'Sắp hết hạn');
  const active = all.filter((c) => ['Đang hiệu lực', 'Sắp hết hạn'].includes(termOf(c).state));
  const sellAll = all.filter((c) => c.kind === 'Bán ra');
  const buyAll = all.filter((c) => c.kind === 'Mua vào');
  const extCount = all.filter((c) => c.ext).length;
  const totalValue = sellAll.reduce((s, c) => s + c.value, 0);
  const totalPaid = all.reduce((s, c) => s + (col.get(c.p.id)?.paid || 0), 0);
  const totalInvoiced = all.reduce((s, c) => s + (col.get(c.p.id)?.invoiced || 0), 0);
  const th = `${erp.th} border-t-0 align-middle`;
  const thF = (label: string, key: string, cls = '') => (
    <th className={`${th} ${cls}`}>
      <span className="inline-flex items-center gap-1">
        {label}
        {colF.funnel(key, label)}
      </span>
    </th>
  );

  const exportXlsx = () => {
    const head = ['Số HĐ', 'Nguồn', 'Loại HĐ', 'Ngày ký trên HĐ', 'Ngày cập nhật hợp đồng', 'Mã dự án', 'Tên dự án / hợp đồng', 'Khách hàng / Đối tác', 'Khối', 'GĐ kinh doanh', 'AM', 'Giá trị HĐ gốc', 'Phụ lục tăng / giảm', 'Giá trị HĐ hiện hành', 'Từ ngày', 'Đến ngày gốc', 'Đến ngày hiện hành', 'Trạng thái', 'Ngày thanh lý', 'Còn (ngày)', 'Mốc tiếp theo', 'Tháng mốc', 'Giá trị mốc', 'Trạng thái mốc', 'Số mốc quá hạn', 'Số phụ lục', 'Liên danh', 'Đã xuất hoá đơn (trước VAT)', 'Đã thu', 'Còn phải thu', 'Nguồn thông tin'];
    const body = rows.map((c) => {
      const t = termOf(c);
      const m = nextMs(c, track);
      const cl = col.get(c.p.id)!;
      return [c.number, c.ext ? 'Ngoài dự án' : 'Theo dự án', c.kind, dmy(c.signDate), c.updatedAt ? dt(c.updatedAt).slice(0, 10) : '', c.p.masterCode, c.p.name, c.partner, c.p.division, c.p.salesDirector, c.p.am.join(', '), c.baseValue, c.value - c.baseValue, c.value, dmy(c.from), dmy(c.baseTo), dmy(c.to), t.state, dmy(liq[c.p.id]?.date || ''), ['Thanh lý', 'Hoàn thành'].includes(t.state) ? '' : t.daysLeft, m?.name || '', my(m?.month || ''), m ? msAmount(c, m) : '', m ? msStateOf(m, track[msKey(c.p.id, m.id)]) : noMsText(c), overdueMs(c, track).length, c.addenda.length, c.jointVenture ? c.jvShares.map((r) => `${jvName(r.partnerId)} ${r.pct}%`).join('; ') : '', c.ext ? '' : cl.invoiced, c.ext ? '' : cl.paid, c.ext ? '' : cl.remaining, c.source === 'PAKD' ? 'PAKD' : c.source === 'Ngoài dự án' ? 'Thêm tại Quản lý hợp đồng' : 'Khung hợp đồng của dự án'];
    });
    const ms = [
      ['Số HĐ', 'Mã dự án', 'Mốc', 'Tháng', '% giá trị HĐ', 'Giá trị mốc', 'Tỷ lệ được thanh toán (%)', 'Số được thanh toán', 'Tháng gửi hồ sơ', 'Điều kiện nghiệm thu', 'Thời gian chờ (ngày)', 'Ngày gửi hồ sơ', 'Ngày nghiệm thu', 'Trạng thái', 'Ghi chú', 'Nguồn mốc'],
      ...rows.flatMap((c) =>
        realMs(c).map((m) => {
          const t = track[msKey(c.p.id, m.id)];
          return [c.number, c.p.masterCode, m.name, my(m.month), m.percent, msAmount(c, m), m.payRate, msPayable(c, m), my(m.submitMonth), m.condition, m.waitDays, dmy(t?.sentDate || ''), dmy(t?.acceptedDate || ''), msStateOf(m, t), t?.note || '', c.ext ? 'Hợp đồng ngoài dự án' : 'PAKD'];
        }),
      ),
    ];
    const wb = XLSX.utils.book_new();
    const ws1 = XLSX.utils.aoa_to_sheet([head, ...body]);
    ws1['!cols'] = head.map((h) => ({ wch: Math.max(10, Math.min(32, h.length + 2)) }));
    XLSX.utils.book_append_sheet(wb, ws1, 'Hợp đồng');
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(ms), 'Mốc nghiệm thu');
    XLSX.writeFile(wb, `Quan-ly-hop-dong-${today}.xlsx`);
    flash(`Đã xuất ${rows.length} hợp đồng ra Excel (kèm sheet mốc nghiệm thu)`);
  };

  return (
    <>
      <ErpTitleBar
        crumbs={CRUMBS}
        title="Quản lý hợp đồng"
        actions={
          <>
            {viewerPicker}
            {ctCan(viewer, 'export') && (
              <Btn icon={Download} onClick={exportXlsx} data-testid="ct-export">
                Xuất Excel
              </Btn>
            )}
            {ctCan(viewer, 'editExt') && (
              <Btn variant="primary" icon={Plus} onClick={onCreate} title="Hợp đồng công ty tự quản lý, không gắn dự án ở Danh sách dự án kinh doanh" data-testid="ct-create">
                Thêm hợp đồng
              </Btn>
            )}
          </>
        }
      />
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-2.5">
        <KpiBox label="Hợp đồng đã ký" value={all.length} sub={`${active.length} đang hiệu lực · ${extCount} ngoài dự án`} onClick={() => setQuick('')} />
        <KpiBox label="Tổng giá trị HĐ bán ra (VNĐ)" value={fmt(totalValue)} valueText={fmt(totalValue)} sub={buyAll.length ? `Mua vào: ${buyAll.length} HĐ · ${fmt(buyAll.reduce((t, c) => t + c.value, 0))}` : `Đã xuất hoá đơn ${fmt(totalInvoiced)}`} />
        <KpiBox label="Đã thu (VNĐ, gồm VAT)" value={fmt(totalPaid)} valueText={fmt(totalPaid)} tone="good" sub="Theo Công nợ phải thu" />
        <KpiBox label="Hợp đồng có mốc quá hạn" value={msOver.length} tone={msOver.length ? 'bad' : 'good'} sub={msOver.length ? 'Quá tháng kế hoạch, chưa gửi hồ sơ — bấm để lọc' : 'Không có mốc quá hạn'} onClick={() => setQuick((v) => (v === 'msOverdue' ? '' : 'msOverdue'))} active={quick === 'msOverdue'} />
        <KpiBox label={`Sắp hết hạn (≤ ${EXPIRE_SOON_DAYS} ngày)`} value={soon.length} tone={soon.length ? 'bad' : 'good'} sub={soon.length ? 'Bấm để lọc' : 'Không có hợp đồng sắp hết hạn'} onClick={() => setQuick((v) => (v === 'soon' ? '' : 'soon'))} active={quick === 'soon'} />
      </div>
      <Panel title="Danh sách hợp đồng" icon={FileSignature} noPad footer="Hợp đồng theo dự án: thông tin lấy từ Phương án kinh doanh (PAKD) của dự án — thiếu thì lấy khung Hợp đồng của dự án; chỉ gồm hợp đồng đã ký. Hợp đồng ngoài dự án (nhãn Ngoài dự án): thêm bằng nút Thêm hợp đồng, không gắn dự án. Đã xuất hoá đơn / Đã thu / Còn phải thu đối chiếu Công nợ phải thu theo mã dự án (hợp đồng ngoài dự án không đối chiếu). Phụ lục có giá trị / hạn mới thì giá trị và ngày kết thúc tự đổi, số gốc ghi bên dưới. ĐVT: VNĐ.">
        <div className="flex flex-wrap items-center gap-2 px-3 py-2 border-b border-slate-200 text-[12px]">
          <span className="relative">
            <Search size={13} className="absolute left-2 top-1/2 -translate-y-1/2 text-slate-400" />
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Tìm số HĐ, dự án, mã, khách hàng, AM…" className={`${erp.input} h-7 w-72 pl-7`} data-testid="ct-search" />
          </span>
          <label className="flex items-center gap-1.5 text-slate-600">
            <Filter size={13} className={quick ? 'text-[#1f5fa8]' : 'text-slate-400'} />
            Lọc nhanh
            <select value={quick} onChange={(e) => setQuick(e.target.value as Quick)} className={`${erp.input} h-7 w-72 ${quick ? '!border-[#1f5fa8] bg-[#eef4fb] font-semibold text-[#1e3a5f]' : ''}`} data-testid="ct-quick">
              <option value="">— Tất cả hợp đồng —</option>
              <optgroup label="Trạng thái hợp đồng">
                <option value="active">Đang hiệu lực ({active.length})</option>
                <option value="soon">Sắp hết hạn trong {EXPIRE_SOON_DAYS} ngày ({soon.length})</option>
                <option value="expired">Đã hết hạn ({all.filter((c) => termOf(c).state === 'Hết hạn').length})</option>
                <option value="done">Hoàn thành ({all.filter((c) => termOf(c).state === 'Hoàn thành').length})</option>
                <option value="liq">Đã thanh lý ({all.filter((c) => termOf(c).state === 'Thanh lý').length})</option>
              </optgroup>
              <optgroup label="Mốc nghiệm thu / thanh toán">
                <option value="msOverdue">Có mốc quá hạn ({msOver.length})</option>
                <option value="ms30">Có mốc trong {MS_SOON_DAYS} ngày tới ({all.filter(isMs30).length})</option>
              </optgroup>
              <optgroup label="Thu tiền">
                <option value="toCollect">Còn phải thu ({all.filter((c) => (col.get(c.p.id)?.remaining || 0) > 0).length})</option>
              </optgroup>
              <optgroup label="Nguồn / loại hợp đồng">
                <option value="proj">Hợp đồng theo dự án ({all.length - extCount})</option>
                <option value="ext">Hợp đồng ngoài dự án ({extCount})</option>
                <option value="buy">Hợp đồng mua vào ({buyAll.length})</option>
              </optgroup>
            </select>
          </label>
          {quick && (
            <button type="button" className="text-[#1f5fa8] hover:underline" onClick={() => setQuick('')}>
              Bỏ lọc
            </button>
          )}
          <span className="ml-auto text-slate-500">{rows.length} hợp đồng</span>
        </div>
        {colF.active.length > 0 && <ColumnFilterBar active={colF.active} filters={colF.filters} labelOf={(k) => LABEL[k] || k} onRemove={(k) => colF.set(k, [])} onClear={colF.clear} className="border-b border-slate-200" />}
        <div className="overflow-auto max-h-[calc(100vh-330px)]">
          <table className={erp.table} data-testid="ct-table">
            <thead className="sticky top-0 z-10">
              <tr>
                <th className={`${th} border-l-0 text-left`}>Số hợp đồng</th>
                {thF('Ngày ký', 'year', 'text-center')}
                {thF('Dự án / Tên hợp đồng', 'source', 'text-left')}
                {thF('Khách hàng / Đối tác', 'customer', 'text-left')}
                {thF('Khối', 'division', 'text-center')}
                {thF('GĐ kinh doanh', 'sales', 'text-left')}
                <th className={`${th} text-right`}>Giá trị HĐ</th>
                <th className={`${th} text-center`}>Ngày bắt đầu</th>
                <th className={`${th} text-center`}>Ngày kết thúc</th>
                {thF('Trạng thái', 'term', 'text-left')}
                {thF('Mốc tiếp theo', 'next', 'text-left')}
                <th className={`${th} text-center`}>Mốc quá hạn</th>
                <th className={`${th} text-center`}>Phụ lục</th>
                <th className={`${th} text-right`}>Đã xuất hoá đơn</th>
                <th className={`${th} text-right`}>Đã thu</th>
                <th className={`${th} text-right`}>Còn phải thu</th>
                <th className={`${th} border-r-0 text-center sticky right-0 z-20 ${PIN_SHADOW}`}>Thao tác</th>
              </tr>
            </thead>
            <tbody>
              <PagedRows rows={rows} render={(c) => {
                const m = nextMs(c, track);
                const ms = m ? msStateOf(m, track[msKey(c.p.id, m.id)]) : undefined;
                const over = overdueMs(c, track).length;
                const cl = col.get(c.p.id)!;
                return (
                  <tr key={c.p.id} className={`${erp.tr} group cursor-pointer`} onClick={() => onOpen(c.p.id)} data-testid={`ct-row-${c.ext ? c.ext.id : c.p.masterCode}`}>
                    <td className={`${erp.td} border-l-0 ${erp.code} whitespace-nowrap`}>
                      {c.number || <span className="text-amber-700 font-sans">Chưa có số</span>}
                      {(c.jointVenture || c.kind === 'Mua vào') && (
                        <span className="flex flex-wrap gap-1 mt-0.5">
                          <KindTag c={c} />
                          <JvTag c={c} />
                        </span>
                      )}
                    </td>
                    <td className={`${erp.td} text-center whitespace-nowrap`}>{dmy(c.signDate) || '—'}</td>
                    <td className={`${erp.td} min-w-[200px]`}>
                      {c.ext ? <ExtTag /> : <span className={`${erp.code} text-[11.5px]`}>{c.p.masterCode}</span>}
                      <span className="block leading-tight">{c.p.name}</span>
                    </td>
                    <td className={`${erp.td} min-w-[150px]`}>{c.partner}</td>
                    <td className={`${erp.td} text-center font-semibold`}>{c.p.division || <span className="text-slate-300 font-normal">—</span>}</td>
                    <td className={`${erp.td} whitespace-nowrap`}>{c.p.salesDirector || <span className="text-slate-300">—</span>}</td>
                    <td className={`${erp.td} ${erp.num} font-semibold`} data-testid="ct-value">
                      {fmt(c.value)}
                      {c.value !== c.baseValue && <span className="block text-[11px] font-normal text-slate-500">Gốc {fmt(c.baseValue)}</span>}
                    </td>
                    <td className={`${erp.td} text-center whitespace-nowrap`} data-testid="ct-from">{dmy(c.from) || <span className="text-slate-300">—</span>}</td>
                    <td className={`${erp.td} text-center whitespace-nowrap`} data-testid="ct-to">
                      {dmy(c.to) || <span className="text-slate-300">—</span>}
                      {c.to !== c.baseTo && <span className="block text-[11px] text-slate-500">Gốc {dmy(c.baseTo)}</span>}
                    </td>
                    <td className={`${erp.td} whitespace-nowrap`}>
                      <TermCell c={c} />
                    </td>
                    <td className={`${erp.td} min-w-[190px]`} data-testid={`ct-next-${c.ext ? c.ext.id : c.p.masterCode}`}>
                      {m ? (
                        <span className="block leading-tight">
                          <b>{m.name}</b>
                          <span className="block text-[11px] text-slate-500">
                            {my(m.month) || 'Chưa có thời điểm'} · {fmt(msAmount(c, m))} ({m.percent}%)
                          </span>
                          <Tag cls={MS_CLS[ms!]}>{ms}</Tag>
                        </span>
                      ) : (
                        <span className={noMsText(c) === 'Đã nghiệm thu hết' ? 'text-emerald-700 font-semibold' : 'text-slate-400'}>{noMsText(c)}</span>
                      )}
                    </td>
                    <td className={`${erp.td} text-center font-bold ${over ? 'text-rose-700' : 'text-slate-300'}`}>{over || '—'}</td>
                    <td className={`${erp.td} text-center`}>{c.addenda.length || <span className="text-slate-300">—</span>}</td>
                    {c.ext ? (
                      <td colSpan={3} className={`${erp.td} text-center text-[11px] text-slate-400`} title="Hợp đồng ngoài dự án không có mã dự án nên không đối chiếu Công nợ phải thu">
                        Không đối chiếu công nợ
                      </td>
                    ) : (
                      <>
                        <td className={`${erp.td} ${erp.num}`} title={`${c.value ? Math.round((cl.invoiced / c.value) * 100) : 0}% giá trị HĐ`}>
                          {fmt(cl.invoiced)}
                        </td>
                        <td className={`${erp.td} ${erp.num} text-emerald-700`}>{fmt(cl.paid)}</td>
                        <td className={`${erp.td} ${erp.num} font-semibold ${cl.remaining ? 'text-rose-700' : 'text-slate-400'}`}>{fmt(cl.remaining)}</td>
                      </>
                    )}
                    <td className={`${erp.td} border-r-0 whitespace-nowrap sticky right-0 z-[1] ${PIN_SHADOW} bg-white group-even:bg-[#f9fafb] group-hover:bg-[#eaf2fc]`} onClick={(e) => e.stopPropagation()}>
                      <span className="flex items-center gap-1">
                        <Btn icon={FileText} className="h-6 !px-2 text-[11.5px]" onClick={() => onOpen(c.p.id)} data-testid={`ct-open-${c.ext ? c.ext.id : c.p.masterCode}`}>
                          Chi tiết
                        </Btn>
                        <Btn icon={Pencil} className="h-6 !px-2 text-[11.5px]" disabled={!!editBlock(viewer, c)} title={editBlock(viewer, c)} onClick={() => onEdit(c.p.id)} data-testid={`ct-edit-${c.ext ? c.ext.id : c.p.masterCode}`}>
                          Sửa HĐ
                        </Btn>
                      </span>
                    </td>
                  </tr>
                );
              }} />
              {!rows.length && (
                <tr>
                  <td colSpan={17} className={`${erp.td} border-x-0 py-8 text-center text-slate-400`}>
                    Không có hợp đồng nào phù hợp.
                  </td>
                </tr>
              )}
            </tbody>
            {rows.length > 0 && (
              <tfoot className="sticky bottom-0 z-[5]">
                <tr className={erp.totalRow}>
                  <td colSpan={6} className={`${erp.td} border-l-0`}>
                    TỔNG ({rows.length} hợp đồng)
                  </td>
                  <td className={`${erp.td} ${erp.num} whitespace-nowrap`} data-testid="ct-total">
                    <span className="block">Bán ra {fmt(sum((c) => (c.kind === 'Bán ra' ? c.value : 0)))}</span>
                    {rows.some((c) => c.kind === 'Mua vào') && <span className="block">Mua vào {fmt(sum((c) => (c.kind === 'Mua vào' ? c.value : 0)))}</span>}
                  </td>
                  <td colSpan={6} className={erp.td} />
                  <td className={`${erp.td} ${erp.num}`}>{fmt(sum((c) => col.get(c.p.id)!.invoiced))}</td>
                  <td className={`${erp.td} ${erp.num}`}>{fmt(sum((c) => col.get(c.p.id)!.paid))}</td>
                  <td className={`${erp.td} ${erp.num}`}>{fmt(sum((c) => col.get(c.p.id)!.remaining))}</td>
                  <td className={`${erp.td} border-r-0 sticky right-0 z-[1] bg-[#fff6d6] ${PIN_SHADOW}`} />
                </tr>
              </tfoot>
            )}
          </table>
        </div>
      </Panel>
    </>
  );
};

// ==========================================================================
// Popup cập nhật thực hiện mốc — chỉ hợp đồng ngoài dự án (D-29)
// ==========================================================================
const MsModal: React.FC<{ actor: string; c: ContractRow; m: PakdMilestone; onClose: () => void; flash: Flash }> = ({ actor, c, m, onClose, flash }) => {
  const { track } = useContracts();
  const t = track[msKey(c.p.id, m.id)];
  const [sent, setSent] = useState(t?.sentDate || '');
  const [acc, setAcc] = useState(t?.acceptedDate || '');
  const [note, setNote] = useState(t?.note || '');
  const err = msDateError(sent, acc);
  const ok = () => {
    if (err) return flash(err, 'error');
    ctActions.setTrack(actor, c, m, { sentDate: sent, acceptedDate: acc, note: note.trim() });
    flash(acc ? `Đã ghi ngày nghiệm thu "${m.name}" ngày ${dmy(acc)}` : sent ? `Đã ghi nhận gửi hồ sơ "${m.name}" ngày ${dmy(sent)}` : `Đã cập nhật mốc "${m.name}"`);
    onClose();
  };
  return (
    <Modal
      title={`Cập nhật mốc — ${m.name}`}
      icon={ClipboardCheck}
      onClose={onClose}
      footer={
        <>
          <Btn onClick={onClose}>Huỷ</Btn>
          <Btn variant="primary" icon={Save} onClick={ok} disabled={!!err} data-testid="ms-ok">
            Lưu
          </Btn>
        </>
      }
    >
      <div className="grid grid-cols-2 gap-x-4 gap-y-1 bg-slate-50 border border-slate-200 rounded-[3px] px-3 py-2 text-[12px]">
        <span className="text-slate-500">Hợp đồng</span>
        <b>
          {c.number} · {c.p.name}
        </b>
        <span className="text-slate-500">Tháng kế hoạch</span>
        <b>{my(m.month) || '—'}</b>
        <span className="text-slate-500">Giá trị mốc</span>
        <b className="tabular-nums">
          {fmt(msAmount(c, m))} VNĐ ({m.percent}%)
        </b>
        <span className="text-slate-500">Điều kiện nghiệm thu</span>
        <b>{m.condition || '—'}</b>
      </div>
      <FormRow label="Ngày gửi hồ sơ nghiệm thu">
        <input type="date" value={sent} onChange={(e) => setSent(e.target.value)} className={erp.inputFull} data-testid="ms-sent" />
      </FormRow>
      <FormRow label="Ngày nghiệm thu thực tế" hint="Ngày khách hàng ký biên bản nghiệm thu — tới ngày này thì mốc chuyển Đã nghiệm thu.">
        <input type="date" value={acc} onChange={(e) => setAcc(e.target.value)} className={erp.inputFull} data-testid="ms-acc" />
      </FormRow>
      <FormRow label="Ghi chú">
        <input value={note} onChange={(e) => setNote(e.target.value)} placeholder="VD: Khách hàng yêu cầu bổ sung báo cáo kiểm thử" className={erp.inputFull} data-testid="ms-note" />
      </FormRow>
      {err && (
        <p className="flex items-center gap-1 text-rose-600 font-semibold text-[12px]">
          <AlertCircle size={13} /> {err}
        </p>
      )}
    </Modal>
  );
};

// ==========================================================================
// Popup thanh lý / huỷ thanh lý
// ==========================================================================
const LiqModal: React.FC<{ actor: string; c: ContractRow; onClose: () => void; flash: Flash }> = ({ actor, c, onClose, flash }) => {
  const { track, liq } = useContracts();
  const cur = liq[c.p.id];
  const [date, setDate] = useState(todayIso());
  const [files, setFiles] = useState<BizAttachment[]>([]);
  const [note, setNote] = useState('');
  const [touched, setTouched] = useState(false);
  const left = realMs(c).filter((m) => !isAccepted(track[msKey(c.p.id, m.id)])).length;
  const err = cur
    ? note.trim() ? '' : 'Nhập lý do huỷ thanh lý'
    : !date ? 'Chọn ngày thanh lý' : date > todayIso() ? 'Ngày thanh lý không được sau hôm nay' : c.signDate && date < c.signDate ? 'Ngày thanh lý không được trước ngày ký hợp đồng' : !files.length ? 'Tải lên biên bản thanh lý' : '';
  const ok = () => {
    setTouched(true);
    if (err) return;
    if (cur) ctActions.unliquidate(actor, c, note.trim());
    else ctActions.liquidate(actor, c, { date, files, note: note.trim() });
    flash(cur ? `Đã huỷ thanh lý hợp đồng ${c.number}` : `Đã thanh lý hợp đồng ${c.number}`);
    onClose();
  };
  return (
    <Modal
      title={`${cur ? 'Huỷ thanh lý' : 'Thanh lý hợp đồng'} ${c.number}`}
      icon={cur ? Undo2 : HandCoins}
      onClose={onClose}
      footer={
        <>
          <Btn onClick={onClose}>Đóng</Btn>
          <Btn variant="primary" icon={Save} onClick={ok} data-testid="liq-ok">
            {cur ? 'Huỷ thanh lý' : 'Xác nhận thanh lý'}
          </Btn>
        </>
      }
    >
      {cur ? (
        <p>
          Hợp đồng đã thanh lý ngày <b>{dmy(cur.date)}</b> bởi {cur.by}. Huỷ thanh lý ⇒ trạng thái tính lại theo mốc và thời hạn, hợp đồng sửa được trở lại.
        </p>
      ) : (
        <>
          <p className="text-slate-600">Sau khi thanh lý, hợp đồng và mốc nghiệm thu chỉ xem; không còn báo hết hạn hay quá hạn mốc.</p>
          {left > 0 && (
            <p className="flex items-center gap-1.5 px-2 py-1.5 bg-amber-50 border border-amber-200 rounded-[3px] text-amber-800" data-testid="liq-warn">
              <AlertCircle size={13} /> Còn {left} mốc chưa nghiệm thu — vẫn thanh lý được.
            </p>
          )}
          <FormRow label="Ngày thanh lý" required>
            <input type="date" value={date} max={todayIso()} onChange={(e) => setDate(e.target.value)} className={erp.inputFull} data-testid="liq-date" />
          </FormRow>
          <div>
            <p className="text-[12px] text-slate-600 mb-1">
              Biên bản thanh lý <span className="text-rose-600">*</span>
            </p>
            <AttachmentList files={files} onAdd={(f) => setFiles([...files, ...f])} onRemove={(id) => setFiles(files.filter((x) => x.id !== id))} label="Tải lên biên bản" />
          </div>
        </>
      )}
      <FormRow label={cur ? 'Lý do huỷ thanh lý' : 'Ghi chú'} required={!!cur}>
        <textarea value={note} onChange={(e) => setNote(e.target.value)} rows={2} className={`${erp.inputFull} h-auto py-1.5`} data-testid="liq-note" />
      </FormRow>
      {touched && err && (
        <p className="flex items-center gap-1 text-rose-600 font-semibold text-[12px]" data-testid="liq-err">
          <AlertCircle size={13} /> {err}
        </p>
      )}
    </Modal>
  );
};

// ==========================================================================
// Màn 2 — Chi tiết hợp đồng
// ==========================================================================
const Info: React.FC<{ label: string; children: React.ReactNode; wide?: boolean }> = ({ label, children, wide }) => (
  <div className={`flex gap-2 py-1 border-b border-dashed border-slate-200 ${wide ? 'md:col-span-2' : ''}`}>
    <span className="w-44 shrink-0 text-slate-500">{label}</span>
    <span className="font-semibold min-w-0">{children}</span>
  </div>
);

const DetailScreen: React.FC<{ viewer: CtViewer; c: ContractRow; onBack: () => void; onEdit: () => void; onDelete: () => void; flash: Flash }> = ({ viewer, c, onBack, onEdit, onDelete, flash }) => {
  const { track, logs, liq } = useContracts();
  const [liqOpen, setLiqOpen] = useState(false);
  const block = editBlock(viewer, c);
  const l = liq[c.p.id];
  const msBlock = !ctCan(viewer, 'milestone') || !ctCan(viewer, 'editExt') ? 'Chưa có quyền cập nhật mốc' : l ? 'Hợp đồng đã thanh lý' : '';
  const { items } = useReceivables();
  const [ms, setMs] = useState<PakdMilestone | null>(null);
  const cl = collectOf(c, items);
  const t = termOf(c);
  const p = c.p;
  const accepted = realMs(c).filter((m) => isAccepted(track[msKey(p.id, m.id)]));
  const acceptedValue = accepted.reduce((s, m) => s + msAmount(c, m), 0);
  const pctSum = c.milestones.reduce((s, m) => s + (m.percent || 0), 0);
  const ext = c.ext;
  const history = [
    ...(ext ? ext.history : p.history.filter((h) => /hợp đồng|PAKD/i.test(h.action)).map((h) => ({ at: h.at, by: h.by, action: h.action, detail: h.note || '' }))),
    ...logs.filter((l) => l.projectId === p.id),
  ].sort((a, b) => b.at.localeCompare(a.at));
  const files = [...(l?.files || []).map((f) => ({ ...f, from: 'Biên bản thanh lý' })), ...c.files.map((f) => ({ ...f, from: 'Hợp đồng' })), ...c.addenda.flatMap((a) => a.files.map((f) => ({ ...f, from: `Phụ lục ${a.number}` })))];
  return (
    <>
      <ErpTitleBar
        crumbs={[...CRUMBS, c.number || p.masterCode]}
        title={`Hợp đồng ${c.number || '(chưa có số)'} — ${p.name}`}
        onBack={onBack}
        backLabel="Danh sách hợp đồng"
        backVariant="primary"
        actions={
          <>
            {ctCan(viewer, 'liquidate') && (
              <Btn icon={l ? Undo2 : HandCoins} onClick={() => setLiqOpen(true)} data-testid="ct-liq">
                {l ? 'Huỷ thanh lý' : 'Thanh lý'}
              </Btn>
            )}
            {ext ? ctCan(viewer, 'deleteExt') && (
              <Btn variant="danger" icon={Trash2} onClick={onDelete} data-testid="ct-detail-delete">
                Xoá hợp đồng
              </Btn>
            ) : (
              <Btn icon={ExternalLink} onClick={() => openBizProject(p.id)} title="Mở dự án kinh doanh (PAKD)" data-testid="ct-open-project">
                Mở dự án / PAKD
              </Btn>
            )}
            <Btn variant="primary" icon={Pencil} onClick={onEdit} disabled={!!block} title={block} data-testid="ct-detail-edit">
              Sửa hợp đồng
            </Btn>
          </>
        }
      />
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-2.5">
        <KpiBox label="Giá trị hợp đồng (VNĐ)" value={fmt(c.value)} valueText={fmt(c.value)} sub={c.value !== c.baseValue ? `Gốc ${fmt(c.baseValue)} · ${c.addenda.length} phụ lục` : `${c.addenda.length} phụ lục`} />
        <KpiBox label="Trạng thái / thời hạn" value={t.state === 'Thanh lý' || t.state === 'Hoàn thành' ? t.state : t.state === 'Hết hạn' ? `Quá ${-t.daysLeft} ngày` : t.state === 'Chưa bắt đầu' ? 'Chưa bắt đầu' : `Còn ${t.daysLeft} ngày`} tone={t.state === 'Hết hạn' || t.state === 'Sắp hết hạn' ? 'bad' : 'good'} sub={`${dmy(c.from)} – ${dmy(c.to)} · ${t.state}`} />
        <KpiBox label="Đã nghiệm thu" value={`${accepted.length}/${realMs(c).length} mốc`} tone="good" sub={`${fmt(acceptedValue)} VNĐ · ${c.value ? Math.round((acceptedValue / c.value) * 100) : 0}% giá trị HĐ`} />
        {ext ? (
          <KpiBox label="Loại hợp đồng" value={c.kind} sub={`${c.kind === 'Bán ra' ? 'Khách hàng' : 'Nhà cung cấp'}: ${c.partner}`} />
        ) : (
          <>
            <KpiBox label="Đã thu (gồm VAT)" value={fmt(cl.paid)} valueText={fmt(cl.paid)} tone="good" sub={`Đã xuất hoá đơn ${fmt(cl.invoiced)}`} />
            <KpiBox label="Còn phải thu (VNĐ)" value={fmt(cl.remaining)} valueText={fmt(cl.remaining)} tone={cl.remaining ? 'bad' : 'good'} sub={`Chưa xuất hoá đơn ${fmt(cl.notInvoiced)}`} />
          </>
        )}
      </div>

      <Panel
        title="Thông tin hợp đồng"
        icon={FileSignature}
        actions={
          <Btn icon={Pencil} className="h-7" onClick={onEdit} disabled={!!block} title={block}>
            Sửa
          </Btn>
        }
        footer={ext ? `Hợp đồng ngoài dự án — thêm tại màn Quản lý hợp đồng ${dt(ext.createdAt)} · ${ext.createdBy}. Không gắn dự án, không đối chiếu Công nợ phải thu.${c.updatedAt ? ` Cập nhật gần nhất ${dt(c.updatedAt)} · ${c.updatedBy}.` : ''}` : `Nguồn: ${c.source === 'PAKD' ? 'Phương án kinh doanh của dự án' : 'khung Hợp đồng của dự án (PAKD chưa lập trên hệ thống)'}. Sửa ở đây ⇒ ghi vào dự án và tự cập nhật xuống PAKD (số HĐ, ngày ký, giá trị sau phụ lục, kỳ thực hiện), không qua duyệt.${c.updatedAt ? ` Cập nhật gần nhất ${dt(c.updatedAt)} · ${c.updatedBy}.` : ''}`}
      >
        {ext ? (
        <div className="grid md:grid-cols-2 gap-x-8 text-[12.5px] max-w-[1100px]" data-testid="ct-info">
          <Info label="Số hợp đồng">{c.number}</Info>
          <Info label="Giá trị hợp đồng">
            {fmt(c.value)} VNĐ {c.value !== c.baseValue && <span className="font-normal text-slate-500">(gốc {fmt(c.baseValue)})</span>}
          </Info>
          <Info label="Nguồn · Loại hợp đồng">
            <span className="inline-flex flex-wrap items-center gap-1">
              <ExtTag /> <Tag cls="bg-slate-100 text-slate-700 border-slate-300">{c.kind}</Tag>
            </span>
          </Info>
          <Info label={c.kind === 'Bán ra' ? 'Khách hàng' : 'Nhà cung cấp'}>{c.partner}</Info>
          <Info label="Tên / nội dung hợp đồng" wide>
            {ext.title}
          </Info>
          <Info label="Ngày ký">{dmy(c.signDate) || '—'}</Info>
          <Info label="Thời hạn hợp đồng">
            {dmy(c.from)} – {dmy(c.to)} <span className="font-normal text-slate-500">({Math.max(0, daysBetween(c.from, c.to))} ngày{c.to !== c.baseTo ? ` · hạn gốc ${dmy(c.baseTo)}` : ''})</span>
          </Info>
          <Info label="Tình trạng">
            <TermCell c={c} />
          </Info>
          <Info label="Khối phụ trách">{ext.division || <span className="font-normal text-slate-500">Không chọn</span>}</Info>
          <Info label="Liên danh">{c.jointVenture ? <JvTag c={c} /> : <span className="font-normal text-slate-500">Không</span>}</Info>
          {ext.note && (
            <Info label="Ghi chú" wide>
              <span className="font-normal whitespace-pre-wrap">{ext.note}</span>
            </Info>
          )}
          {c.jointVenture && (
            <div className="md:col-span-2 py-2" data-testid="ct-jv">
              <JvSummary value={c.value} shares={c.jvShares} />
            </div>
          )}
        </div>
        ) : (
        <div className="grid md:grid-cols-2 gap-x-8 text-[12.5px] max-w-[1100px]" data-testid="ct-info">
          <Info label="Số hợp đồng">{c.number || <span className="text-amber-700">Chưa có số</span>}</Info>
          <Info label="Giá trị hợp đồng">
            {fmt(c.value)} VNĐ {c.value !== c.baseValue && <span className="font-normal text-slate-500">(gốc {fmt(c.baseValue)})</span>}
          </Info>
          <Info label="Ngày ký trên hợp đồng">{dmy(c.signDate) || '—'}</Info>
          <Info label="Ngày cập nhật hợp đồng">{c.updatedAt ? dt(c.updatedAt) : '—'}</Info>
          <Info label="Thời hạn thực hiện">
            {dmy(c.from)} – {dmy(c.to)} <span className="font-normal text-slate-500">({Math.max(0, daysBetween(c.from, c.to))} ngày{c.to !== c.baseTo ? ` · hạn gốc ${dmy(c.baseTo)}` : ''})</span>
          </Info>
          <Info label="Tình trạng">
            <TermCell c={c} />
          </Info>
          <Info label="Khách hàng">
            {p.customerName} <span className="font-normal text-slate-500">({p.customerCode})</span>
          </Info>
          <Info label="Dự án">
            <button type="button" className="text-[#1f5fa8] hover:underline text-left" onClick={() => openBizProject(p.id)}>
              {p.masterCode} · {p.name}
            </button>
          </Info>
          <Info label="Khối · Loại dự án">
            {p.division} · {p.projectType}
          </Info>
          <Info label="GĐ kinh doanh · AM">
            {p.salesDirector} · {p.am.join(', ')}
          </Info>
          <Info label="PM kinh doanh · sản xuất">
            {p.businessPm} · {p.productionPm}
          </Info>
          <Info label="Lệch so với doanh thu dự kiến">{p.contract?.deviationReason || (c.value === p.expectedRevenue ? 'Không lệch' : '—')}</Info>
          <Info label="Liên danh">{c.jointVenture ? <JvTag c={c} /> : <span className="font-normal text-slate-500">Không</span>}</Info>
          {c.jointVenture && (
            <div className="md:col-span-2 py-2" data-testid="ct-jv">
              <JvSummary value={c.value} shares={c.jvShares} />
            </div>
          )}
        </div>
        )}
      </Panel>

      {!ext && (
      <Panel title="Phạm vi công việc (theo PAKD)" icon={FileText}>
        {c.scope ? <p className="whitespace-pre-wrap text-[12.5px]">{c.scope}</p> : <p className="text-slate-400 text-[12px]">PAKD chưa nhập phạm vi công việc — nhập ở khung PAKD của dự án.</p>}
      </Panel>
      )}

      <Panel
        title={`Mốc nghiệm thu / thanh toán · ${c.milestones.length} mốc`}
        icon={ClipboardCheck}
        noPad
        actions={
          ext ? (
            <Btn icon={Pencil} className="h-7" onClick={onEdit} disabled={!!block} title={block} data-testid="ct-ext-ms-edit">
              Thêm / sửa mốc
            </Btn>
          ) : (
          <Btn icon={ExternalLink} className="h-7" onClick={() => openBizProject(p.id)} title="Kế hoạch mốc, ngày gửi hồ sơ, ngày nghiệm thu đều nhập ở PAKD: Sửa PAKD → Gửi duyệt" data-testid="ct-ms-pakd">
            Mở PAKD để cập nhật mốc
          </Btn>
          )
        }
        footer={
          ext
            ? `Mốc nhập trực tiếp ở hợp đồng (tổng ${pctSum}% giá trị HĐ). Bấm "Cập nhật" để ghi ngày gửi hồ sơ / nghiệm thu thực tế. Quá hạn = qua tháng kế hoạch mà chưa gửi hồ sơ; Sắp đến hạn = trong ${MS_SOON_DAYS} ngày tới.`
            : c.msSource === 'PAKD'
            ? `Mốc theo PAKD (tổng ${pctSum}% giá trị HĐ), màn này chỉ xem. Ngày gửi hồ sơ / nghiệm thu nhập ở PAKD của dự án, hiện ở đây khi bản điều chỉnh được duyệt bước cuối. Quá hạn = qua tháng kế hoạch mà chưa gửi hồ sơ; Sắp đến hạn = trong ${MS_SOON_DAYS} ngày tới.`
            : `Mốc mẫu (giả lập) — PAKD của dự án chưa nhập mốc nghiệm thu, hệ thống chia theo thời hạn hợp đồng. Nhập mốc thật ở khung PAKD của dự án.`
        }
      >
        {c.msSource === 'Mẫu' && (
          <p className="flex items-center gap-1.5 px-3 py-1.5 bg-amber-50 border-b border-amber-200 text-[11.5px] text-amber-800" data-testid="ct-ms-sample">
            <AlertCircle size={13} /> Mốc mẫu — PAKD chưa nhập mốc nghiệm thu / thanh toán.
          </p>
        )}
        <div className="overflow-auto">
          <table className={erp.table} data-testid="ct-ms-table">
            <thead>
              <tr>
                {['#', 'Mốc', 'Tháng KH', '% HĐ', 'Giá trị mốc', 'Tỷ lệ TT', 'Số được TT', 'Gửi hồ sơ (KH)', 'Điều kiện nghiệm thu', 'Chờ (ngày)', 'Ngày gửi hồ sơ', 'Ngày nghiệm thu', 'Trạng thái', 'Ghi chú', ...(ext ? [''] : [])].map((h, i, a) => (
                  <th key={i} className={`${erp.th} border-t-0 ${i === 0 ? 'border-l-0' : ''} ${i === a.length - 1 ? 'border-r-0' : ''}`}>
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              <PagedRows rows={c.milestones} render={(m, i) => {
                const tr = track[msKey(p.id, m.id)];
                const st = msStateOf(m, tr);
                return (
                  <tr key={m.id} className={erp.tr} data-testid={`ct-ms-${i + 1}`}>
                    <td className={`${erp.td} border-l-0 text-center`}>{i + 1}</td>
                    <td className={`${erp.td} font-semibold min-w-[170px]`}>{m.name}</td>
                    <td className={`${erp.td} text-center whitespace-nowrap ${st === 'Quá hạn' && c.msSource === 'PAKD' && !l ? 'text-rose-700 font-bold' : ''}`}>{my(m.month) || '—'}</td>
                    <td className={`${erp.td} ${erp.num}`}>{m.percent}%</td>
                    <td className={`${erp.td} ${erp.num} font-semibold`}>{fmt(msAmount(c, m))}</td>
                    <td className={`${erp.td} ${erp.num}`}>{m.payRate ?? 100}%</td>
                    <td className={`${erp.td} ${erp.num}`}>{fmt(msPayable(c, m))}</td>
                    <td className={`${erp.td} text-center whitespace-nowrap`}>{my(m.submitMonth) || '—'}</td>
                    <td className={`${erp.td} min-w-[180px]`}>{m.condition || <span className="text-slate-300">—</span>}</td>
                    <td className={`${erp.td} ${erp.num}`}>{m.waitDays || 0}</td>
                    <td className={`${erp.td} text-center whitespace-nowrap`}>{dmy(tr?.sentDate || '') || <span className="text-slate-300">—</span>}</td>
                    <td className={`${erp.td} text-center whitespace-nowrap font-semibold text-emerald-700`}>{dmy(tr?.acceptedDate || '') || <span className="text-slate-300 font-normal">—</span>}</td>
                    <td className={`${erp.td} whitespace-nowrap`} title={st === 'Quá hạn' ? `Hạn ${dmy(msDue(m))}` : ''}>
                      {c.msSource === 'Mẫu' ? <span className="text-slate-400">Mẫu</span> : <Tag cls={MS_CLS[st]}>{st}</Tag>}
                    </td>
                    <td className={`${erp.td} min-w-[140px] text-slate-600 ${ext ? '' : 'border-r-0'}`}>{tr?.note || ''}</td>
                    {ext && <td className={`${erp.td} border-r-0 whitespace-nowrap`}>
                      <Btn icon={CalendarClock} className="h-6 !px-1.5 text-[11px]" disabled={!!msBlock} title={msBlock} onClick={() => setMs(m)} data-testid={`ct-ms-update-${i + 1}`}>
                        Cập nhật
                      </Btn>
                    </td>}
                  </tr>
                );
              }} />
            </tbody>
            {c.milestones.length > 0 && (
              <tfoot>
                <tr className={erp.totalRow}>
                  <td colSpan={3} className={`${erp.td} border-l-0`}>
                    TỔNG
                  </td>
                  <td className={`${erp.td} ${erp.num} ${pctSum !== 100 ? 'text-rose-700' : ''}`} title={pctSum !== 100 ? 'Tổng % các mốc khác 100%' : ''}>
                    {pctSum}%
                  </td>
                  <td className={`${erp.td} ${erp.num}`}>{fmt(c.milestones.reduce((s, m) => s + msAmount(c, m), 0))}</td>
                  <td className={erp.td} />
                  <td className={`${erp.td} ${erp.num}`}>{fmt(c.milestones.reduce((s, m) => s + msPayable(c, m), 0))}</td>
                  <td colSpan={ext ? 8 : 7} className={`${erp.td} border-r-0`} />
                </tr>
              </tfoot>
            )}
          </table>
        </div>
      </Panel>

      <div className="grid 2xl:grid-cols-2 gap-3">
        <Panel
          title={`Phụ lục & file hợp đồng · ${c.addenda.length} phụ lục · ${files.length} file`}
          icon={Paperclip}
          noPad
          actions={
            <Btn icon={Pencil} className="h-7" onClick={onEdit} disabled={!!block} title={block} data-testid="ct-add-addendum">
              Thêm / sửa phụ lục, file
            </Btn>
          }
        >
          <table className={erp.table} data-testid="ct-addenda">
            <thead>
              <tr>
                {['Số phụ lục', 'Ngày ký', 'Nội dung điều chỉnh', 'Giá trị tăng / giảm', 'Hết hạn mới', 'File'].map((h, i) => (
                  <th key={h} className={`${erp.th} border-t-0 ${i === 0 ? 'border-l-0' : ''} ${i === 5 ? 'border-r-0' : ''}`}>
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              <PagedRows rows={c.addenda} render={(a) => (
                <tr key={a.id} className={erp.tr}>
                  <td className={`${erp.td} border-l-0 ${erp.code}`}>{a.number}</td>
                  <td className={`${erp.td} text-center whitespace-nowrap`}>{dmy(a.signDate)}</td>
                  <td className={erp.td}>{a.content}</td>
                  <td className={`${erp.td} ${erp.num} whitespace-nowrap`}>{a.valueDelta ? `${a.valueDelta > 0 ? '+' : ''}${fmt(a.valueDelta)}` : '—'}</td>
                  <td className={`${erp.td} text-center whitespace-nowrap`}>{dmy(a.newTo || '') || '—'}</td>
                  <td className={`${erp.td} border-r-0`}>{a.files.length ? a.files.map((f) => f.name).join(', ') : <span className="text-slate-300">—</span>}</td>
                </tr>
              )} />
              {!c.addenda.length && (
                <tr>
                  <td colSpan={6} className={`${erp.td} border-x-0 py-4 text-center text-slate-400`}>
                    Chưa có phụ lục.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
          <div className="px-3 py-2 border-t border-slate-200 text-[12px]">
            <b className="text-slate-600">File hợp đồng:</b>{' '}
            {files.length ? (
              files.map((f) => (
                <span key={f.id} className="inline-flex items-center gap-1 mr-3">
                  <Paperclip size={11} className="text-slate-400" />
                  {f.url ? (
                    <a href={f.url} download={f.name} className="text-[#1f5fa8] hover:underline">
                      {f.name}
                    </a>
                  ) : (
                    f.name
                  )}
                  <span className="text-slate-400">({f.from})</span>
                </span>
              ))
            ) : (
              <span className="text-slate-400">Chưa có file — bấm "Thêm / sửa phụ lục, file" để đính kèm.</span>
            )}
          </div>
        </Panel>

        {!ext && (
        <Panel title={`Công nợ phải thu của hợp đồng · ${cl.recs.length} dòng`} icon={Wallet} noPad footer="Đối chiếu theo mã dự án (Mã tổng / KD / SX / bảo hành) ở màn Công nợ phải thu. Dòng dự thu = chưa xuất hoá đơn.">
          <div className="overflow-auto max-h-[320px]">
            <table className={erp.table} data-testid="ct-recs">
              <thead className="sticky top-0">
                <tr>
                  {['Số hoá đơn', 'Ngày HĐ', 'Nội dung', 'Doanh thu', 'Tổng gồm VAT', 'Đã thu', 'Còn lại', 'Trạng thái'].map((h, i) => (
                    <th key={h} className={`${erp.th} border-t-0 ${i === 0 ? 'border-l-0' : ''} ${i === 7 ? 'border-r-0' : ''}`}>
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                <PagedRows rows={cl.recs} render={(r) => (
                  <tr key={r.id} className={erp.tr}>
                    <td className={`${erp.td} border-l-0 font-mono whitespace-nowrap`}>{r.forecast ? <span className="font-sans text-slate-400">Dự thu</span> : r.invoiceNo || '—'}</td>
                    <td className={`${erp.td} text-center whitespace-nowrap`}>{dmy(r.invoiceDate)}</td>
                    <td className={`${erp.td} min-w-[160px]`}>{r.content}</td>
                    <td className={`${erp.td} ${erp.num}`}>{fmt(revenueOf(r))}</td>
                    <td className={`${erp.td} ${erp.num}`}>{fmt(totalOf(r))}</td>
                    <td className={`${erp.td} ${erp.num} text-emerald-700`}>{fmt(paidOf(r))}</td>
                    <td className={`${erp.td} ${erp.num} ${remainingOf(r) ? 'text-rose-700 font-semibold' : 'text-slate-400'}`}>{fmt(remainingOf(r))}</td>
                    <td className={`${erp.td} border-r-0 whitespace-nowrap`}>{recStateOf(r)}</td>
                  </tr>
                )} />
                {!cl.recs.length && (
                  <tr>
                    <td colSpan={8} className={`${erp.td} border-x-0 py-4 text-center text-slate-400`}>
                      Chưa có công nợ phải thu nào của dự án này.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </Panel>
        )}
      </div>

      <Panel title="Lịch sử hợp đồng" icon={History} noPad>
        <div className="max-h-[280px] overflow-auto">
          <table className={erp.table}>
            <thead className="sticky top-0">
              <tr>
                {['Thời gian', 'Người thực hiện', 'Thao tác', 'Nội dung'].map((h, i) => (
                  <th key={h} className={`${erp.th} border-t-0 ${i === 0 ? 'border-l-0' : ''} ${i === 3 ? 'border-r-0' : ''}`}>
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              <PagedRows rows={history} render={(h, i) => (
                <tr key={i} className={erp.tr}>
                  <td className={`${erp.td} border-l-0 whitespace-nowrap`}>{dt(h.at)}</td>
                  <td className={`${erp.td} whitespace-nowrap`}>{h.by}</td>
                  <td className={`${erp.td} whitespace-nowrap font-semibold text-[#1e3a5f]`}>{h.action}</td>
                  <td className={`${erp.td} border-r-0`}>{h.detail}</td>
                </tr>
              )} />
              {!history.length && (
                <tr>
                  <td colSpan={4} className={`${erp.td} border-x-0 py-4 text-center text-slate-400`}>
                    Chưa có lịch sử.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </Panel>
      {liqOpen && <LiqModal actor={viewerLabel(viewer)} c={c} onClose={() => setLiqOpen(false)} flash={flash} />}
      {ms && <MsModal actor={viewerLabel(viewer)} c={c} m={ms} onClose={() => setMs(null)} flash={flash} />}
    </>
  );
};

// ==========================================================================
// Trang
// ==========================================================================
export const BizContractPage: React.FC = () => {
  const { projects, saveContract } = useBusinessProjects();
  const exts = useExtContracts();
  const viewers = useMemo(() => viewersOf(projects), [projects]);
  const [vk, setVk] = useState('Kế toán|');
  const viewer = viewers.find((v) => viewerKey(v) === vk) || viewers[0];
  const actor = viewerLabel(viewer);
  const allRows = useMemo(
    () => [...projects.map(contractOf).filter((c): c is ContractRow => !!c), ...exts.filter((e) => !e.deletedAt).map(extRowOf)],
    [projects, exts],
  );
  const rows = useMemo(() => allRows.filter((c) => inScope(viewer, c)), [allRows, viewer]);
  const viewerPicker = (
    <label className="flex items-center gap-1.5 text-[12px] text-slate-600">
      Xem với tư cách
      <select value={viewerKey(viewer)} onChange={(e) => (setVk(e.target.value), setScreen({ k: 'list' }))} className={`${erp.input} h-7 w-48`} data-testid="ct-viewer">
        {viewers.map((v) => (
          <option key={viewerKey(v)} value={viewerKey(v)}>
            {viewerLabel(v)}
          </option>
        ))}
      </select>
    </label>
  );
  /** Popup hợp đồng ngoài dự án: id = '' ⇒ thêm mới. */
  const [extEdit, setExtEdit] = useState<string | null>(null);
  const [delId, setDelId] = useState<string | null>(null);
  const [delReason, setDelReason] = useState('');
  const [screen, setScreen] = useState<{ k: 'list' } | { k: 'detail'; id: string }>({ k: 'list' });
  const [editId, setEditId] = useState<string | null>(null);
  const [toast, setToast] = useState<{ msg: string; kind: 'ok' | 'error' } | null>(null);
  useEffect(() => seedContracts(allRows), [allRows]);
  const flash: Flash = (msg, kind = 'ok') => {
    setToast({ msg, kind });
    setTimeout(() => setToast(null), 2600);
  };
  const cur = screen.k === 'detail' ? rows.find((c) => c.p.id === screen.id) : undefined;
  const editing = editId ? projects.find((p) => p.id === editId) : undefined;
  const extEditing = extEdit ? exts.find((e) => e.id === extEdit) : undefined;
  const delC = delId ? exts.find((e) => e.id === delId) : undefined;
  /** Sửa: hợp đồng ngoài dự án ⇒ popup riêng; hợp đồng dự án ⇒ popup Cập nhật ký hợp đồng. */
  const edit = (id: string) => (exts.some((e) => e.id === id) ? setExtEdit(id) : setEditId(id));
  return (
    <ErpPage>
      {toast && (
        <div className={`fixed top-5 right-5 z-[130] text-white px-4 py-2.5 rounded-[4px] shadow-lg flex items-center gap-2 text-[12px] font-semibold max-w-md ${toast.kind === 'error' ? 'bg-rose-700' : 'bg-[#1e3a5f]'}`} data-testid="ct-toast">
          {toast.kind === 'error' ? <AlertCircle size={14} className="shrink-0" /> : <CheckCircle2 size={14} className="text-emerald-300 shrink-0" />} {toast.msg}
        </div>
      )}
      {cur ? (
        <DetailScreen viewer={viewer} c={cur} onBack={() => setScreen({ k: 'list' })} onEdit={() => edit(cur.p.id)} onDelete={() => (setDelReason(''), setDelId(cur.p.id))} flash={flash} />
      ) : (
        <ListScreen viewer={viewer} viewerPicker={viewerPicker} rows={rows} onOpen={(id) => setScreen({ k: 'detail', id })} onEdit={edit} onCreate={() => setExtEdit('')} flash={flash} />
      )}
      {extEdit !== null && (
        <ExtContractModal
          contract={extEditing}
          onClose={() => setExtEdit(null)}
          onSave={(d) => {
            if (extEditing) {
              extActions.update(extEditing.id, d, actor);
              flash(`Đã lưu hợp đồng ${d.number}`);
            } else {
              const id = extActions.add(d, actor);
              setScreen({ k: 'detail', id });
              flash(`Đã thêm hợp đồng ngoài dự án ${d.number}`);
            }
            setExtEdit(null);
          }}
        />
      )}
      {delC && (
        <Modal
          title={`Xoá hợp đồng ${delC.number}`}
          icon={Trash2}
          onClose={() => setDelId(null)}
          footer={
            <>
              <Btn onClick={() => setDelId(null)}>Huỷ</Btn>
              <Btn
                variant="danger"
                icon={Trash2}
                disabled={!delReason.trim()}
                onClick={() => {
                  extActions.remove(delC.id, delReason.trim(), actor);
                  setDelId(null);
                  setScreen({ k: 'list' });
                  flash(`Đã xoá hợp đồng ${delC.number}`);
                }}
                data-testid="ct-del-ok"
              >
                Xoá
              </Btn>
            </>
          }
        >
          <p>
            Xoá hợp đồng ngoài dự án <b>{delC.number}</b> — {delC.title} ({delC.partner}). Hợp đồng bị ẩn khỏi danh sách, lịch sử vẫn được lưu.
          </p>
          <FormRow label="Lý do xoá" required>
            <textarea value={delReason} onChange={(e) => setDelReason(e.target.value)} rows={2} placeholder="VD: Nhập trùng, hợp đồng bị huỷ…" className={`${erp.inputFull} h-auto py-1.5`} data-testid="ct-del-reason" />
          </FormRow>
        </Modal>
      )}
      {editing && (
        <ContractModal
          key={editing.id}
          from="contract"
          project={editing}
          onClose={() => setEditId(null)}
          onSave={(c) => {
            saveContract(editing.id, c, actor);
            setEditId(null);
            flash(`Đã lưu hợp đồng ${c.number} — đã cập nhật vào dự án và PAKD`);
          }}
        />
      )}
    </ErpPage>
  );
};
