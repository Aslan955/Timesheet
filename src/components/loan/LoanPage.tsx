/**
 * LoanPage — "Khế ước vay" (module Quản trị dự án & Tài chính), anh Nam chốt 15/12/2026.
 * Tab: Hạn mức tín dụng · Tài sản đảm bảo · Khế ước vay · Bảo lãnh / LC · Lãi vay · Biểu đồ · Danh mục (tab Lịch đến hạn đang ẩn).
 * Tách hẳn khỏi Công nợ phải trả. Nghiệp vụ & công thức: src/business/loanStore.ts.
 */
import React, { useEffect, useMemo, useState } from 'react';
import { AlertCircle, CalendarClock, CheckCircle2, FileSignature, Landmark, ListTree, Pencil, Percent, Plus, RotateCcw, ShieldCheck, Wallet, Gem, Eye, EyeOff, BarChart3, Trash2, Upload } from 'lucide-react';
import { Btn, ErpPage, ErpTitleBar, FolderTabs, Panel, Tag, erp } from '../erp/Erp';
import { GridCol, GridTable, useGrid } from './LoanGrid';
import {
  CreditLine,
  LineState,
  allowedFor,
  bankCode,
  bankName,
  dmy,
  entityCode,
  entityName,
  isCurrentLine,
  lineStateOf,
  loanActions,
  money,
  outstanding,
  remainByCollateral,
  remainByCollateralBl,
  remainByLimit,
  ty,
  useLoans,
  usageOf,
} from '../../business/loanStore';
import { LOAN_CASES, isCaseEntity } from '../../business/loanCases';
import { ACTOR, Filter, LineModal, Modal, liveFormat, parseNum } from './LoanForms';
import { FormulaNote, setColNotes, useColNotes } from './FormulaNote';
import { LoanDueCharts } from './LoanDueCharts';
import { LoanImportModal } from './LoanImportModal';
import { AssetTab, GuaranteeTab, LoanTab, ScheduleTab } from './LoanLists';
import { InterestTab, LOAN_TAB_EVENT } from './LoanInterest';

export type { Flash } from './LoanForms';
import type { Flash } from './LoanForms';
const CRUMBS = ['Quản trị dự án & Tài chính', 'Khế ước vay'];
export const LINE_CLS: Record<LineState, string> = {
  'Còn hiệu lực': 'bg-emerald-50 text-emerald-700 border-emerald-300',
  'Sắp hết hạn': 'bg-amber-50 text-amber-800 border-amber-300',
  'Đã hết hạn': 'bg-rose-50 text-rose-700 border-rose-300',
  'Chưa hiệu lực': 'bg-slate-100 text-slate-600 border-slate-300',
  'Thiếu ngày hiệu lực': 'bg-orange-50 text-orange-700 border-orange-300',
};

// ==========================================================================
// Sửa trực tiếp trên bảng (anh Nam chốt 18/12/2026): bấm ô ⇒ ô nhập; Enter / bấm ra ngoài ⇒ lưu; Esc ⇒ huỷ
// ==========================================================================
type InlineKind = 'text' | 'money' | 'date';
const InlineEdit: React.FC<{ kind: InlineKind; value: string | number; display: React.ReactNode; onSave: (v: string | number) => boolean; testid?: string; align?: 'left' | 'right' | 'center'; title?: string }> = ({
  kind,
  value,
  display,
  onSave,
  testid,
  align = 'left',
  title = 'Bấm để sửa',
}) => {
  const [on, setOn] = useState(false);
  const [text, setText] = useState('');
  const start = () => (setText(kind === 'money' ? (value ? money(Number(value)) : '') : String(value || '')), setOn(true));
  const done = (save: boolean) => {
    setOn(false);
    if (!save) return;
    const v = kind === 'money' ? parseNum(text) : text.trim();
    if (v !== value) onSave(v);
  };
  if (!on)
    return (
      <button
        type="button"
        title={title}
        onClick={(e) => (e.stopPropagation(), start())}
        className={`w-full min-h-[22px] px-1 -mx-1 rounded-[3px] border border-transparent hover:border-dashed hover:border-[#1f5fa8] hover:bg-[#eef4fb] cursor-text ${align === 'right' ? 'text-right' : align === 'center' ? 'text-center' : 'text-left'}`}
        data-testid={testid}
      >
        {display}
      </button>
    );
  // Nút Lưu / Huỷ cạnh ô nhập: onMouseDown chặn mất focus để bấm Huỷ không bị tính là "bấm ra ngoài ⇒ lưu"
  const keep = (e: React.MouseEvent) => (e.preventDefault(), e.stopPropagation());
  return (
    <span className="flex items-center gap-1" onClick={(e) => e.stopPropagation()}>
    <input
      autoFocus
      type={kind === 'date' ? 'date' : 'text'}
      inputMode={kind === 'money' ? 'decimal' : undefined}
      value={text}
      onClick={(e) => e.stopPropagation()}
      onChange={(e) => setText(kind === 'money' ? liveFormat(e.target.value) : e.target.value)}
      onBlur={() => done(true)}
      onKeyDown={(e) => {
        if (e.key === 'Enter') (e.preventDefault(), done(true));
        if (e.key === 'Escape') (e.preventDefault(), done(false));
      }}
      className={`${erp.input} h-7 w-full ${kind === 'money' ? 'min-w-[150px]' : kind === 'date' ? 'min-w-[130px]' : 'min-w-[120px]'} text-[12px] !border-[#1f5fa8] ${align === 'right' ? 'text-right tabular-nums' : ''}`}
      data-testid={testid ? `${testid}-input` : undefined}
    />
      <button type="button" title="Lưu (Enter)" onMouseDown={keep} onClick={() => done(true)} className="shrink-0 h-7 px-2 rounded-[3px] bg-emerald-600 hover:bg-emerald-700 text-white text-[11.5px] font-semibold cursor-pointer" data-testid={testid ? `${testid}-save` : undefined}>
        Lưu
      </button>
      <button type="button" title="Huỷ (Esc)" onMouseDown={keep} onClick={() => done(false)} className="shrink-0 h-7 px-2 rounded-[3px] border border-slate-300 bg-white hover:bg-slate-50 text-slate-600 text-[11.5px] cursor-pointer" data-testid={testid ? `${testid}-cancel` : undefined}>
        Huỷ
      </button>
    </span>
  );
};

// ==========================================================================
// Tab Hạn mức tín dụng
// ==========================================================================
const LineTab: React.FC<{ flash: Flash }> = ({ flash }) => {
  const st = useLoans();
  const [fBank, setFBank] = useState('');
  const [fEnt, setFEnt] = useState('');
  const [fState, setFState] = useState('');
  const [edit, setEdit] = useState<CreditLine | null | 'new'>(null);
  const hasCases = st.entities.some((e) => isCaseEntity(e.id));
  /** Lưu 1 ô sửa trực tiếp: kiểm tra như popup Sửa hạn mức (ngày đến sau ngày từ, có ít nhất 1 hạn mức). */
  const LABELS: Record<string, string> = { branch: 'Chi nhánh', number: 'Số hợp đồng', from: 'Từ ngày', to: 'Đến ngày', limitLoan: 'Hạn mức Vay, BLTT, LC', limitBl: 'Hạn mức BL khác' };
  const saveField = (c: CreditLine, k: 'branch' | 'number' | 'from' | 'to' | 'limitLoan' | 'limitBl', v: string | number) => {
    const { id, history, ...rest } = c;
    void history;
    const d = { ...rest, [k]: v };
    const err = d.from && d.to && d.to <= d.from ? 'Đến ngày phải sau Từ ngày' : !d.limitLoan && !d.limitBl ? 'Nhập ít nhất 1 hạn mức' : '';
    if (err) {
      flash(`${err} — chưa lưu`, 'error');
      return false;
    }
    loanActions.saveLine(id, d, ACTOR);
    flash(`Đã sửa ${LABELS[k]}${c.number ? ` · HĐ ${c.number}` : ''} (${bankCode(c.bankId)} × ${entityCode(c.entityId)})`);
    return true;
  };
  const rows = useMemo(() => {
    const order: Record<LineState, number> = { 'Còn hiệu lực': 0, 'Sắp hết hạn': 1, 'Thiếu ngày hiệu lực': 2, 'Chưa hiệu lực': 3, 'Đã hết hạn': 4 };
    return st.lines
      .filter((c) => (!fBank || c.bankId === fBank) && (!fEnt || c.entityId === fEnt) && (!fState || lineStateOf(c) === fState))
      .map((c) => {
        const cur = isCurrentLine(st.lines, c);
        const state = lineStateOf(c);
        // Hạn mức hết hạn mà chưa cấp lại ⇒ không vay / bảo lãnh mới được: còn lại = 0
        const expired = state === 'Đã hết hạn';
        const u = usageOf(st, c.bankId, c.entityId);
        const lim0 = remainByLimit(c, u);
        const lim = expired ? { ...lim0, r1: 0, r2: 0 } : lim0;
        const c1 = remainByCollateral(c, u, 'V');
        const c2 = remainByCollateralBl(c, u);
        const eff1 = expired ? 0 : allowedFor(st, c.bankId, c.entityId, 'V').allowed;
        const eff2 = expired ? 0 : c2 === null ? lim.r2 : Math.min(lim.r2, c2);
        return { c, cur, u, lim, c1, c2, eff1, eff2, state, expired };
      })
      // Số liệu người dùng nhập trước; trường hợp mẫu xếp sau, theo số thứ tự (hợp đồng cũ ngay dưới hợp đồng mới)
      .sort((a, b) => Number(isCaseEntity(a.c.entityId)) - Number(isCaseEntity(b.c.entityId)) || (isCaseEntity(a.c.entityId) ? a.c.entityId.localeCompare(b.c.entityId) : 0) || Number(b.cur) - Number(a.cur) || order[a.state] - order[b.state] || bankCode(a.c.bankId).localeCompare(bankCode(b.c.bankId)));
  }, [st, fBank, fEnt, fState]);
  type LineRow = (typeof rows)[number];
  const num = (n: number | null) => (n === null ? <span className="text-slate-300">—</span> : money(n));
  const oldCell = <span className="text-[11px] text-slate-400" title="Không tính — đã có hợp đồng hạn mức mới">—</span>;
  const G1 = 'Thời hạn';
  const G2 = 'Hạn mức được cấp';
  const G3 = 'Đã sử dụng';
  const G4 = 'Còn theo hạn mức';
  const G5 = 'Hạn mức còn được vay theo TSBĐ';
  const liveOf = (rs: LineRow[]) => rs.filter((r) => r.cur && !r.expired);
  const curOf = (rs: LineRow[]) => rs.filter((r) => r.cur);
  const cols: GridCol<LineRow>[] = [
    {
      key: 'bank',
      label: 'Ngân hàng',
      align: 'center',
      td: 'text-center whitespace-nowrap',
      tdProps: (r) => ({ title: bankName(r.c.bankId) }),
      cell: (r) => (
        <span className="font-semibold text-slate-700">{bankCode(r.c.bankId)}</span>
      ),
      filter: (r) => bankCode(r.c.bankId),
    },
    {
      key: 'branch',
      label: 'Chi nhánh',
      td: 'min-w-[110px]',
      tdProps: (r) => ({ 'data-testid': `ln-line-branch-${r.c.id}` }),
      cell: (r) => (
        <InlineEdit
          kind="text"
          value={r.c.branch}
          display={r.c.branch ? <span className="text-slate-700">{r.c.branch}</span> : <span className="text-slate-400 text-[11.5px]">Chưa nhập</span>}
          onSave={(v) => saveField(r.c, 'branch', v)}
          testid={`ln-inl-branch-${r.c.id}`}
        />
      ),
      filter: (r) => r.c.branch || 'Chưa nhập',
    },
    {
      key: 'entity',
      label: 'Đơn vị',
      align: 'center',
      td: 'text-center whitespace-nowrap',
      tdProps: (r) => ({ 'data-testid': `ln-line-ent-${r.c.id}`, title: entityName(r.c.entityId) }),
      cell: (r) => <span className="font-semibold text-slate-700">{entityCode(r.c.entityId)}</span>,
      filter: (r) => entityCode(r.c.entityId),
    },
    {
      key: 'contract',
      label: 'Hợp đồng tín dụng',
      td: 'min-w-[190px]',
      tdProps: () => ({ onClick: (e) => e.stopPropagation() }),
      cell: ({ c, cur, state }) => (
        <>
          <InlineEdit
            kind="text"
            value={c.number}
            display={<span className={c.number ? 'font-semibold text-slate-800' : 'font-semibold text-slate-400'}>{c.number || 'Chưa nhập số HĐ'}</span>}
            onSave={(v) => saveField(c, 'number', v)}
            testid={`ln-inl-number-${c.id}`}
          />
          {!cur && <span className="block text-[11px] text-slate-500">HĐ cũ — đã cấp lại</span>}
          <span className="flex flex-wrap items-center gap-1 mt-0.5">
            <Tag cls={LINE_CLS[state]}>{state}</Tag>
            <button type="button" className="px-1.5 py-px rounded-[3px] border border-slate-300 text-[11px] text-slate-600 hover:bg-slate-50 cursor-pointer" onClick={() => setEdit(c)} data-testid={`ln-line-edit-${c.id}`}>
              Sửa
            </button>
          </span>
        </>
      ),
      filter: (r) => r.c.number || 'Chưa nhập số HĐ',
    },
    ...(['from', 'to'] as const).map(
      (k): GridCol<LineRow> => ({
        key: k,
        label: k === 'from' ? 'Từ ngày' : 'Đến ngày',
        group: G1,
        td: 'text-center whitespace-nowrap',
        cell: (r) => <InlineEdit kind="date" align="center" value={r.c[k]} display={dmy(r.c[k]) || <span className="text-slate-300">—</span>} onSave={(v) => saveField(r.c, k, v)} testid={`ln-inl-${k}-${r.c.id}`} />,
        date: (r) => r.c[k],
      }),
    ),
    ...(['limitLoan', 'limitBl'] as const).map(
      (k): GridCol<LineRow> => ({
        key: k,
        label: k === 'limitLoan' ? 'Vay, BLTT, LC' : 'BL khác',
        group: G2,
        align: 'right',
        td: erp.num,
        cell: (r) => <InlineEdit kind="money" align="right" value={r.c[k]} display={money(r.c[k])} onSave={(v) => saveField(r.c, k, Number(v))} testid={`ln-inl-${k}-${r.c.id}`} />,
        foot: (rs) => money(liveOf(rs).reduce((s, r) => s + r.c[k], 0)),
      }),
    ),
    { key: 'u1', label: 'Vay, BLTT, LC', group: G3, align: 'right', td: erp.num, cell: (r) => (r.cur ? num(r.u.u1) : oldCell), foot: (rs) => money(curOf(rs).reduce((s, r) => s + r.u.u1, 0)) },
    { key: 'u2', label: 'BL khác', group: G3, align: 'right', td: erp.num, cell: (r) => (r.cur ? num(r.u.u2) : oldCell), foot: (rs) => money(curOf(rs).reduce((s, r) => s + r.u.u2, 0)) },
    ...(['r1', 'r2'] as const).map(
      (k): GridCol<LineRow> => ({
        key: k,
        label: k === 'r1' ? 'Vay, BLTT, LC' : 'BL khác',
        group: G4,
        groupCls: '!bg-[#e3f4ec]',
        thCls: '!bg-[#e3f4ec]',
        align: 'right',
        td: (r) => `${erp.num} ${r.cur && r.expired ? 'bg-rose-50/60' : 'bg-[#f3faf6] font-semibold text-emerald-800'}`,
        cell: (r) =>
          !r.cur ? (
            oldCell
          ) : r.expired ? (
            <span className="text-[11px] text-rose-700 font-semibold" title="Hạn mức hết hạn mà chưa cấp lại — không vay / bảo lãnh mới được">
              Hết hạn — 0
            </span>
          ) : (
            num(r.lim[k])
          ),
        foot: (rs) => money(curOf(rs).reduce((s, r) => s + r.lim[k], 0)),
        footCls: '!bg-[#0f6e4f]',
      }),
    ),
    ...(['c1', 'c2'] as const).map(
      (k): GridCol<LineRow> => ({
        key: k,
        label: k === 'c1' ? 'Vay, BLTT, LC' : 'BL khác',
        group: G5,
        groupCls: '!bg-[#efe9fb]',
        thCls: '!bg-[#efe9fb]',
        align: 'right',
        td: `${erp.num} bg-[#f8f5fd] font-semibold text-violet-800`,
        cell: (r) => (r.cur ? num(r[k]) : oldCell),
        foot: () => '—',
        footCls: '!bg-[#5b3d9b]',
      }),
    ),
  ];
  const grid = useGrid('line', cols, rows);
  const cur = curOf(grid.rows);
  /** Hạn mức được cấp: chỉ cộng hợp đồng chưa hết hạn. */
  const live = liveOf(grid.rows);
  const sum = (f: (r: LineRow) => number) => cur.reduce((s, r) => s + f(r), 0);
  return (
    <>
      <Panel
        title="Hợp đồng cấp tín dụng"
        icon={FileSignature}
        noPad
        actions={
          <div className="flex items-center gap-2">
            {/* @an-giao-dien CHỈ-PROTOTYPE: thêm / xoá bộ trường hợp mẫu (đơn vị MAUxx) để đối chiếu công thức — không đưa vào tài liệu nghiệp vụ. */}
            <Btn
              className="h-7"
              onClick={() => {
                if (hasCases) loanActions.removeCases();
                else loanActions.addCases();
                flash(hasCases ? 'Đã xoá trường hợp mẫu, giữ số liệu khác' : `Đã thêm ${LOAN_CASES.length} trường hợp mẫu`);
              }}
              title="Chỉ có ở prototype — các đơn vị MAU01, MAU02…, không đụng số liệu khác"
              data-testid="ln-cases"
            >
              {hasCases ? 'Xoá trường hợp mẫu' : 'Thêm trường hợp mẫu'}
            </Btn>
            <Btn variant="primary" icon={Plus} className="h-7" onClick={() => setEdit('new')} data-testid="ln-line-add">
              Thêm hạn mức
            </Btn>
          </div>
        }
        footer={
          <FormulaNote
            testid="ln-line-formula"
            items={[
              { col: 'Ngân hàng, Đơn vị', f: 'chọn trong popup Thêm hạn mức', src: 'tab Danh mục' },
              { col: 'Chi nhánh, Hợp đồng tín dụng, Từ ngày, Đến ngày, Hạn mức được cấp', f: 'theo hợp đồng tín dụng đã khai báo; sửa tại ô khi cần', src: 'popup Thêm hạn mức' },
              { col: 'Tình trạng hợp đồng', f: 'so Từ ngày / Đến ngày với hôm nay (Sắp hết hạn: còn ≤ 30 ngày)' },
              { col: 'Đã sử dụng › Vay, BLTT, LC', f: 'Σ Dư nợ khế ước + Σ Giá trị BLTT, LC chưa tất toán', src: 'tab Khế ước vay, tab Bảo lãnh / LC' },
              { col: 'Đã sử dụng › BL khác', f: 'Σ Giá trị bảo lãnh dự thầu, hoàn tiền tạm ứng, thực hiện HĐ, bảo hành, khác chưa tất toán', src: 'tab Bảo lãnh / LC' },
              { col: 'Còn theo hạn mức', f: 'Hạn mức được cấp của nhóm − Đã sử dụng của cả 2 nhóm (âm ⇒ 0); hợp đồng hết hạn chưa cấp lại = 0' },
              { col: 'Còn được vay theo TSBĐ › Vay, BLTT, LC', f: '(TSBĐ phân bổ Đang thế chấp + Dự kiến − TSBĐ cần có) ÷ Tỷ lệ TSBĐ Vay', src: 'tab Tài sản đảm bảo' },
              { col: 'Còn được vay theo TSBĐ › BL khác', f: '(TSBĐ phân bổ Đang thế chấp − TSBĐ cần có) ÷ Tỷ lệ TSBĐ bảo lãnh cao nhất', src: 'tab Tài sản đảm bảo' },
              { col: 'TSBĐ cần có', f: 'Σ Dư nợ × Tỷ lệ TSBĐ Vay + Σ Giá trị bảo lãnh / LC chưa tất toán × Tỷ lệ TSBĐ chốt lúc phát hành; tỷ lệ = 0 ⇒ "—" (không yêu cầu TSBĐ)' },
              { col: 'Dòng tổng', f: 'Hạn mức được cấp chỉ cộng hợp đồng chưa hết hạn; Đã sử dụng, Còn chỉ cộng hợp đồng đang áp dụng (hợp đồng cũ đã cấp lại hiện "—")' },
            ]}
            note="Thao tác: bấm ô Chi nhánh, Số hợp đồng, Từ ngày, Đến ngày, Hạn mức được cấp ⇒ nhập ⇒ Lưu (Enter) / Huỷ (Esc); nút Sửa mở popup đủ thông tin (tỷ lệ TSBĐ, ghi chú, file)."
          />
        }
      >
        <div className="flex flex-wrap items-center gap-2 px-3 py-2 border-b border-slate-200 text-[12px]">
          <Filter label="Ngân hàng" value={fBank} onChange={setFBank} all="Tất cả ngân hàng" options={st.banks.map((b) => ({ value: b.id, label: `${b.code} — ${b.name}` }))} testid="ln-f-bank" />
          <Filter label="Đơn vị" value={fEnt} onChange={setFEnt} all="Tất cả đơn vị" options={st.entities.map((b) => ({ value: b.id, label: `${b.code} — ${b.name}` }))} testid="ln-f-entity" />
          <Filter label="Tình trạng" value={fState} onChange={setFState} all="Tất cả" options={(Object.keys(LINE_CLS) as LineState[]).map((s) => ({ value: s, label: s }))} />
          <span className="ml-auto text-slate-500">{grid.rows.length} hợp đồng</span>
          {grid.chooser}
        </div>
        {grid.bar}
        <div className="overflow-auto">
          <GridTable
            grid={grid}
            testid="ln-line-table"
            rowKey={(r) => r.c.id}
            rowProps={(r) => ({
              className: r.cur ? '' : 'opacity-60',
              testid: `ln-line-${bankCode(r.c.bankId)}-${entityCode(r.c.entityId)}${r.cur ? '' : '-old'}`,
            })}
            empty="Chưa có hợp đồng hạn mức."
            footLabel={() => `Tổng theo bộ lọc (${cur.length} hợp đồng đang áp dụng; hạn mức không cộng HĐ đã hết hạn)`}
            footRowCls="bg-[#1e3a5f] text-white font-bold [&>td]:border-[#2c4d77]"
          />
        </div>
      </Panel>
      {edit && (
        <LineModal
          line={edit === 'new' ? undefined : edit}
          onClose={() => setEdit(null)}
          onSaved={(m) => {
            setEdit(null);
            flash(m);
          }}
        />
      )}
    </>
  );
};

// ==========================================================================
// Tab Danh mục
// ==========================================================================
const CatalogTab: React.FC<{ flash: Flash }> = ({ flash }) => {
  const st = useLoans();
  const [bc, setBc] = useState('');
  const [bn, setBn] = useState('');
  const [ec, setEc] = useState('');
  const [en, setEn] = useState('');
  const block = (kind: 'bank' | 'entity') => {
    const list = kind === 'bank' ? st.banks : st.entities;
    const [c, setC, n, setN] = kind === 'bank' ? [bc, setBc, bn, setBn] : [ec, setEc, en, setEn];
    const count = (id: string) => ({
      lines: st.lines.filter((x) => (kind === 'bank' ? x.bankId : x.entityId) === id).length,
      loans: st.loans.filter((x) => !x.deletedAt && (kind === 'bank' ? x.bankId : x.entityId) === id && outstanding(x) > 0).length,
    });
    return (
      <Panel title={kind === 'bank' ? 'Ngân hàng' : 'Đơn vị vay (pháp nhân)'} icon={kind === 'bank' ? Landmark : ListTree} noPad footer={kind === 'bank' ? '1 ngân hàng cấp hạn mức cho nhiều đơn vị.' : '1 đơn vị vay được nhiều ngân hàng. Thêm công ty thành viên mới tại đây (vd Meta, BDA).'}>
        <div className="flex flex-wrap items-center gap-1.5 px-3 py-2 border-b border-slate-200">
          <input value={c} onChange={(e) => setC(e.target.value)} placeholder="Mã" className={`${erp.input} h-7 w-24`} data-testid={`ln-cat-${kind}-code`} />
          <input value={n} onChange={(e) => setN(e.target.value)} placeholder={kind === 'bank' ? 'Tên ngân hàng' : 'Tên đơn vị'} className={`${erp.input} h-7 flex-1 min-w-[160px]`} data-testid={`ln-cat-${kind}-name`} />
          <Btn
            variant="primary"
            icon={Plus}
            className="h-7"
            onClick={() => {
              const r = kind === 'bank' ? loanActions.addBank(c, n) : loanActions.addEntity(c, n);
              if (typeof r !== 'string') return flash(r.error, 'error');
              setC('');
              setN('');
              flash(`Đã thêm ${kind === 'bank' ? 'ngân hàng' : 'đơn vị'} ${c.toUpperCase()}`);
            }}
            data-testid={`ln-cat-${kind}-add`}
          >
            Thêm
          </Btn>
        </div>
        <table className={erp.table}>
          <thead>
            <tr>
              {['Mã', 'Tên', 'Hợp đồng hạn mức', 'Khế ước còn dư nợ'].map((h, i) => (
                <th key={h} className={`${erp.th} border-t-0 ${i === 0 ? 'border-l-0' : ''} ${i === 3 ? 'border-r-0' : ''} ${i >= 2 ? 'text-right' : 'text-left'}`}>
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {list.map((x) => {
              const k = count(x.id);
              return (
                <tr key={x.id} className={erp.tr}>
                  <td className={`${erp.td} border-l-0 font-bold text-[#1f5fa8] w-20`}>{x.code}</td>
                  <td className={`${erp.td} p-1`}>
                    <input defaultValue={x.name} onBlur={(e) => e.target.value.trim() !== x.name && (kind === 'bank' ? loanActions.renameBank(x.id, e.target.value) : loanActions.renameEntity(x.id, e.target.value), flash('Đã đổi tên'))} className={`${erp.inputFull} h-7 border-transparent hover:border-slate-300`} title="Sửa tên rồi bấm ra ngoài để lưu" />
                  </td>
                  <td className={`${erp.td} ${erp.num}`}>{k.lines}</td>
                  <td className={`${erp.td} ${erp.num} border-r-0`}>{k.loans}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </Panel>
    );
  };
  return <div className="grid lg:grid-cols-2 gap-3">{[block('bank'), block('entity')].map((b, i) => <React.Fragment key={i}>{b}</React.Fragment>)}</div>;
};

// ==========================================================================
// Trang
// ==========================================================================
/** Tab "Lịch đến hạn": đang ẩn khỏi giao diện, code giữ nguyên. */
const SHOW_SCHEDULE_TAB: boolean = false;
type TabKey = 'line' | 'loan' | 'int' | 'bl' | 'asset' | 'schedule' | 'chart' | 'catalog';
export const LoanPage: React.FC = () => {
  const [tab, setTab] = useState<TabKey>('line');
  // Mở tab từ nơi khác (vd nút "Xem lãi" trong chi tiết khế ước)
  useEffect(() => {
    const h = (e: Event) => setTab(((e as CustomEvent).detail?.tab as TabKey) || 'line');
    window.addEventListener(LOAN_TAB_EVENT, h);
    return () => window.removeEventListener(LOAN_TAB_EVENT, h);
  }, []);
  const [toast, setToast] = useState<{ msg: string; kind: 'ok' | 'error' } | null>(null);
  const notesOn = useColNotes();
  const [importing, setImporting] = useState(false);
  /** Hỏi lại trước khi thay / xoá dữ liệu đang nhập. */
  const [ask, setAsk] = useState<'clear' | 'seed' | null>(null);
  const flash: Flash = (msg, kind = 'ok') => {
    setToast({ msg, kind });
    setTimeout(() => setToast(null), 2600);
  };
  return (
    <ErpPage>
      {toast && (
        <div className={`fixed top-5 right-5 z-[130] text-white px-4 py-2.5 rounded-[4px] shadow-lg flex items-center gap-2 text-[12px] font-semibold max-w-md ${toast.kind === 'error' ? 'bg-rose-700' : 'bg-[#1e3a5f]'}`} data-testid="ln-toast">
          {toast.kind === 'error' ? <AlertCircle size={14} className="shrink-0" /> : <CheckCircle2 size={14} className="text-emerald-300 shrink-0" />} {toast.msg}
        </div>
      )}
      {importing && <LoanImportModal onClose={() => setImporting(false)} flash={flash} />}
      {ask && (
        <Modal
          title={ask === 'clear' ? 'Xoá dữ liệu' : 'Nạp lại dữ liệu mẫu'}
          width="max-w-md"
          testid="ln-data-modal"
          onClose={() => setAsk(null)}
          footer={
            <>
              <Btn onClick={() => setAsk(null)}>Huỷ</Btn>
              <Btn
                variant="danger"
                onClick={() => {
                  if (ask === 'clear') loanActions.clearData();
                  else loanActions.reset();
                  flash(ask === 'clear' ? 'Đã xoá dữ liệu, giữ lại Danh mục' : 'Đã nạp lại dữ liệu mẫu');
                  setAsk(null);
                }}
                data-testid="ln-data-ok"
              >
                {ask === 'clear' ? 'Xoá dữ liệu' : 'Nạp dữ liệu mẫu'}
              </Btn>
            </>
          }
        >
          <p className="text-[12.5px] text-slate-700">
            {ask === 'clear' ? 'Xoá toàn bộ' : 'Dữ liệu mẫu sẽ thay thế toàn bộ'} hạn mức, tài sản đảm bảo, khế ước, bảo lãnh / LC đang có trên trình duyệt này. Danh mục ngân hàng, đơn vị được giữ lại. Không khôi phục được.
          </p>
        </Modal>
      )}
      <ErpTitleBar
        crumbs={CRUMBS}
        title="Khế ước vay"
        actions={
          <div className="flex items-center gap-2">
            <Btn icon={Upload} variant="primary" className="max-md:hidden" onClick={() => setImporting(true)} data-testid="ln-import">
              Import số liệu ban đầu
            </Btn>
            {/* @an-giao-dien CHỈ-PROTOTYPE: nút bật / tắt chú thích công thức dưới tiêu đề cột — để chốt với người dùng, không đưa vào tài liệu nghiệp vụ. */}
            <Btn icon={notesOn ? EyeOff : Eye} onClick={() => setColNotes(!notesOn)} title="Chú thích công thức ngay dưới tiêu đề cột — để chốt với người dùng" data-testid="ln-notes-toggle">
              {notesOn ? 'Ẩn chú thích cột' : 'Hiện chú thích cột'}
            </Btn>
            {/* @an-giao-dien CHỈ-PROTOTYPE: nút "Xoá dữ liệu" và "Nạp lại dữ liệu mẫu" chỉ để thử trên prototype — không đưa vào tài liệu nghiệp vụ. */}
            <Btn icon={Trash2} onClick={() => setAsk('clear')} title="Chỉ có ở prototype — giữ lại Danh mục" data-testid="ln-data-clear">
              Xoá dữ liệu
            </Btn>
            <Btn icon={RotateCcw} onClick={() => setAsk('seed')} title="Chỉ có ở prototype" data-testid="ln-data-seed">
              Nạp lại dữ liệu mẫu
            </Btn>
          </div>
        }
        meta={[
          { label: 'ĐVT', value: 'VNĐ' },
          { label: 'Lãi vay', value: 'Dư nợ × lãi suất × số ngày ÷ 365 · kỳ 25 → 25 · trả theo khế ước' },
        ]}
      />
      <FolderTabs
        tabs={[
          // Thứ tự tab theo anh Nam 16/12/2026
          { key: 'line' as TabKey, label: 'Hạn mức tín dụng', icon: Wallet },
          { key: 'asset' as TabKey, label: 'Tài sản đảm bảo', icon: Gem },
          { key: 'loan' as TabKey, label: 'Khế ước vay', icon: FileSignature },
          { key: 'bl' as TabKey, label: 'Bảo lãnh / LC', icon: ShieldCheck },
          { key: 'int' as TabKey, label: 'Lãi vay', icon: Percent },
          // @an-giao-dien KHỐI: tab "Lịch đến hạn" đã ẩn (anh Nam 22/12/2026) — dùng tab Biểu đồ. Hiện lại: đổi SHOW_SCHEDULE_TAB = true.
          ...(SHOW_SCHEDULE_TAB ? [{ key: 'schedule' as TabKey, label: 'Lịch đến hạn', icon: CalendarClock }] : []),
          { key: 'chart' as TabKey, label: 'Biểu đồ', icon: BarChart3 },
          { key: 'catalog' as TabKey, label: 'Danh mục', icon: Pencil },
        ]}
        value={tab}
        onChange={(k) => setTab(k as TabKey)}
      />
      {tab === 'line' && <LineTab flash={flash} />}
      {tab === 'loan' && <LoanTab flash={flash} />}
      {tab === 'int' && <InterestTab flash={flash} />}
      {tab === 'bl' && <GuaranteeTab flash={flash} />}
      {tab === 'asset' && <AssetTab flash={flash} />}
      {SHOW_SCHEDULE_TAB && tab === 'schedule' && <ScheduleTab />}
      {tab === 'chart' && <LoanDueCharts />}
      {tab === 'catalog' && <CatalogTab flash={flash} />}
    </ErpPage>
  );
};
