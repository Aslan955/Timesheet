/**
 * LoanPage — "Khế ước vay" (module Quản trị dự án & Tài chính), anh Nam chốt 15/12/2026.
 * Tab: Hạn mức tín dụng · Khế ước vay · Bảo lãnh / LC · Tài sản đảm bảo · Lịch đến hạn · Danh mục.
 * Tách hẳn khỏi Công nợ phải trả. Nghiệp vụ & công thức: src/business/loanStore.ts.
 */
import React, { useMemo, useState } from 'react';
import { AlertCircle, CalendarClock, CheckCircle2, ChevronDown, ChevronRight, FileSignature, Landmark, ListTree, Pencil, Plus, RotateCcw, ShieldCheck, Wallet, Gem } from 'lucide-react';
import { Btn, ErpPage, ErpTitleBar, FolderTabs, Panel, Tag, erp } from '../erp/Erp';
import { PagedRows } from '../erp/Paging';
import {
  CreditLine,
  LineState,
  allowedFor,
  bankCode,
  blGroupRatio,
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
import { Filter, LineModal } from './LoanForms';
import { AssetTab, GuaranteeTab, LoanTab, ScheduleTab } from './LoanLists';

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
/** Ô số liệu 2 dòng (Vay, BLTT, LC · Bảo lãnh khác) theo mẫu. */
const TwoLineBox: React.FC<{ title: string; a: number; b: number; tone: 'green' | 'purple'; title2?: string }> = ({ title, a, b, tone, title2 }) => (
  <div className={`bg-white border border-slate-300 border-t-[3px] ${tone === 'green' ? 'border-t-emerald-600' : 'border-t-violet-600'} rounded-[6px] px-3 py-2 min-w-0`} title={title2}>
    <p className="text-[11.5px] font-semibold text-slate-600">{title}</p>
    <div className="mt-1.5 space-y-1 text-[12px]">
      <div className="flex justify-between gap-2">
        <span className="text-slate-500">Vay, BLTT, LC</span>
        <b className="tabular-nums text-[13px]">{ty(a)}</b>
      </div>
      <div className="flex justify-between gap-2">
        <span className="text-slate-500">Bảo lãnh khác</span>
        <b className="tabular-nums text-[13px]">{ty(b)}</b>
      </div>
    </div>
  </div>
);
const BigBox: React.FC<{ title: string; value: number; sub: string; tone?: string }> = ({ title, value, sub, tone = 'border-t-[#1f5fa8]' }) => (
  <div className={`bg-white border border-slate-300 border-t-[3px] ${tone} rounded-[6px] px-3 py-2 min-w-0`}>
    <p className="text-[11.5px] font-semibold text-slate-600">{title}</p>
    <p className="text-[24px] max-md:text-[19px] font-bold text-slate-900 tabular-nums leading-tight mt-1">{ty(value)}</p>
    <p className="text-[11px] text-slate-500 tabular-nums">{sub}</p>
  </div>
);

// ==========================================================================
// Tab Hạn mức tín dụng
// ==========================================================================
const LineTab: React.FC<{ flash: Flash }> = ({ flash }) => {
  const st = useLoans();
  const [fBank, setFBank] = useState('');
  const [fEnt, setFEnt] = useState('');
  const [fState, setFState] = useState('');
  const [edit, setEdit] = useState<CreditLine | null | 'new'>(null);
  const [open, setOpen] = useState<string>('');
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
      .sort((a, b) => Number(b.cur) - Number(a.cur) || order[a.state] - order[b.state] || bankCode(a.c.bankId).localeCompare(bankCode(b.c.bankId)));
  }, [st, fBank, fEnt, fState]);
  const cur = rows.filter((r) => r.cur);
  /** Hạn mức được cấp: chỉ cộng hợp đồng chưa hết hạn. */
  const live = cur.filter((r) => !r.expired);
  const sum = (f: (r: (typeof rows)[number]) => number) => cur.reduce((s, r) => s + f(r), 0);
  const th = `${erp.th} border-t-0 text-center`;
  const val = (n: number | null, cls = '') => <td className={`${erp.td} ${erp.num} ${cls}`}>{n === null ? <span className="text-slate-300">—</span> : money(n)}</td>;
  return (
    <>
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5" data-testid="ln-kpis">
        <BigBox title="Hạn mức Vay, BLTT, LC" value={live.reduce((s, r) => s + r.c.limitLoan, 0)} sub={`Đã dùng ${ty(sum((r) => r.u.u1))} · không tính HĐ đã hết hạn`} />
        <BigBox title="Hạn mức bảo lãnh khác" value={live.reduce((s, r) => s + r.c.limitBl, 0)} sub={`Đã dùng ${ty(sum((r) => r.u.u2))}`} />
        <TwoLineBox title="Hạn mức còn lại theo hạn mức tổng" a={sum((r) => r.lim.r1)} b={sum((r) => r.lim.r2)} tone="green" title2="Hai nhóm dùng thông nhau: mỗi nhóm không vượt hạn mức riêng, tổng không vượt hạn mức lớn hơn" />
        <TwoLineBox title="Hạn mức còn lại theo tài sản bảo đảm" a={sum((r) => r.eff1)} b={sum((r) => r.eff2)} tone="purple" title2="Số được dùng thực tế = nhỏ hơn của (còn theo hạn mức, còn theo TSBĐ); hợp đồng không yêu cầu TSBĐ tính theo hạn mức" />
      </div>
      <Panel
        title="Hợp đồng cấp tín dụng"
        icon={FileSignature}
        noPad
        actions={
          <Btn variant="primary" icon={Plus} className="h-7" onClick={() => setEdit('new')} data-testid="ln-line-add">
            Thêm hạn mức
          </Btn>
        }
        footer="Đã sử dụng Vay, BLTT, LC = dư nợ khế ước + BLTT + LC đang hiệu lực; BL khác = BLTU, BLDT, BLTHHĐ, BLBH chưa hết hạn / chưa giải toả. Còn theo hạn mức: 2 nhóm thông nhau — mỗi nhóm không vượt hạn mức riêng, tổng 2 nhóm không vượt hạn mức lớn hơn. Còn được vay theo TSBĐ = (TSBĐ phân bổ cho đơn vị − TSBĐ cần có) ÷ tỷ lệ TSBĐ (— = không yêu cầu TSBĐ). Hợp đồng cũ đã cấp lại không tính đã dùng; hợp đồng hết hạn chưa cấp lại: còn lại = 0. Bấm 1 dòng để xem cách tính. ĐVT: VNĐ."
      >
        <div className="flex flex-wrap items-center gap-2 px-3 py-2 border-b border-slate-200 text-[12px]">
          <Filter label="Ngân hàng" value={fBank} onChange={setFBank} all="Tất cả ngân hàng" options={st.banks.map((b) => ({ value: b.id, label: `${b.code} — ${b.name}` }))} testid="ln-f-bank" />
          <Filter label="Đơn vị" value={fEnt} onChange={setFEnt} all="Tất cả đơn vị" options={st.entities.map((b) => ({ value: b.id, label: `${b.code} — ${b.name}` }))} testid="ln-f-entity" />
          <Filter label="Tình trạng" value={fState} onChange={setFState} all="Tất cả" options={(Object.keys(LINE_CLS) as LineState[]).map((s) => ({ value: s, label: s }))} />
          <span className="ml-auto text-slate-500">{rows.length} hợp đồng</span>
        </div>
        <div className="overflow-auto">
          <table className={erp.table} data-testid="ln-line-table">
            <thead>
              <tr>
                <th rowSpan={2} className={`${th} border-l-0 text-left`}>Ngân hàng · Đơn vị</th>
                <th rowSpan={2} className={`${th} text-left`}>Hợp đồng tín dụng</th>
                <th colSpan={2} className={th}>Thời hạn</th>
                <th colSpan={2} className={th}>Hạn mức được cấp</th>
                <th colSpan={2} className={th}>Đã sử dụng</th>
                <th colSpan={2} className={`${th} !bg-[#e3f4ec]`}>Còn theo hạn mức</th>
                <th colSpan={2} className={`${th} !bg-[#efe9fb] border-r-0`}>Hạn mức còn được vay theo TSBĐ</th>
              </tr>
              <tr>
                {['Từ ngày', 'Đến ngày', 'Vay, BLTT, LC', 'BL khác', 'Vay, BLTT, LC', 'BL khác'].map((h, i) => (
                  <th key={i} className={`${erp.th} text-center font-medium`}>
                    {h}
                  </th>
                ))}
                <th className={`${erp.th} text-center font-medium !bg-[#e3f4ec]`}>Vay, BLTT, LC</th>
                <th className={`${erp.th} text-center font-medium !bg-[#e3f4ec]`}>BL khác</th>
                <th className={`${erp.th} text-center font-medium !bg-[#efe9fb]`}>Vay, BLTT, LC</th>
                <th className={`${erp.th} text-center font-medium !bg-[#efe9fb] border-r-0`}>BL khác</th>
              </tr>
            </thead>
            <tbody>
              <PagedRows
                rows={rows}
                render={(r) => {
                  const { c } = r;
                  const isOpen = open === c.id;
                  return (
                    <React.Fragment key={c.id}>
                      <tr className={`${erp.tr} cursor-pointer ${r.cur ? '' : 'opacity-60'}`} onClick={() => setOpen(isOpen ? '' : c.id)} data-testid={`ln-line-${bankCode(c.bankId)}-${entityCode(c.entityId)}${r.cur ? '' : '-old'}`}>
                        <td className={`${erp.td} border-l-0 whitespace-nowrap`}>
                          <span className="inline-flex items-center gap-1">
                            {isOpen ? <ChevronDown size={13} className="text-slate-400" /> : <ChevronRight size={13} className="text-slate-400" />}
                            <span className="px-1.5 py-px rounded-[3px] bg-[#eaf2fc] border border-[#c9dcf3] font-bold text-[#1f5fa8]">{bankCode(c.bankId)}</span>
                          </span>
                          <span className="block text-[11px] text-slate-500 mt-0.5 pl-4" title={entityName(c.entityId)}>
                            {entityCode(c.entityId)}
                          </span>
                        </td>
                        <td className={`${erp.td} min-w-[190px]`} onClick={(e) => e.stopPropagation()}>
                          <span className={c.number ? 'font-semibold text-slate-800' : 'font-semibold text-slate-400'}>{c.number || 'Chưa nhập số HĐ'}</span>
                          <span className="block text-[11px] text-slate-500">{r.cur ? 'Số tổng hợp' : 'HĐ cũ — đã cấp lại'}{c.branch ? ` · ${c.branch}` : ''}</span>
                          <span className="flex flex-wrap items-center gap-1 mt-0.5">
                            <Tag cls={LINE_CLS[r.state]}>{r.state}</Tag>
                            <button type="button" className="px-1.5 py-px rounded-[3px] border border-slate-300 text-[11px] text-slate-600 hover:bg-slate-50 cursor-pointer" onClick={() => setEdit(c)} data-testid={`ln-line-edit-${c.id}`}>
                              Sửa
                            </button>
                          </span>
                        </td>
                        <td className={`${erp.td} text-center whitespace-nowrap`}>{dmy(c.from) || <span className="text-slate-300">—</span>}</td>
                        <td className={`${erp.td} text-center whitespace-nowrap`}>{dmy(c.to) || <span className="text-slate-300">—</span>}</td>
                        {val(c.limitLoan)}
                        {val(c.limitBl)}
                        {r.cur ? (
                          <>
                            {val(r.u.u1)}
                            {val(r.u.u2)}
                            {r.expired ? (
                              <td colSpan={2} className={`${erp.td} bg-rose-50/60 text-center text-[11px] text-rose-700 font-semibold`} title="Hạn mức hết hạn mà chưa cấp lại — không vay / bảo lãnh mới được">
                                Hết hạn — 0
                              </td>
                            ) : (
                              <>
                            {val(r.lim.r1, 'bg-[#f3faf6] font-semibold text-emerald-800')}
                            {val(r.lim.r2, 'bg-[#f3faf6] font-semibold text-emerald-800')}
                              </>
                            )}
                            {val(r.c1, 'bg-[#f8f5fd] font-semibold text-violet-800')}
                            {val(r.c2, 'bg-[#f8f5fd] font-semibold text-violet-800 border-r-0')}
                          </>
                        ) : (
                          <td colSpan={6} className={`${erp.td} border-r-0 text-center text-[11px] text-slate-400`}>
                            Không tính — đã có hợp đồng hạn mức mới
                          </td>
                        )}
                      </tr>
                      {isOpen && r.cur && (
                        <tr data-testid={`ln-line-detail-${c.id}`}>
                          <td colSpan={14} className="border border-slate-200 bg-[#f7f9fc] px-4 py-2.5">
                            <div className="grid md:grid-cols-3 gap-4 text-[12px]">
                              <div>
                                <p className="font-bold text-[#1e3a5f] mb-1">Đã sử dụng</p>
                                {(() => {
                                  const ls = st.loans.filter((l) => !l.deletedAt && l.bankId === c.bankId && l.entityId === c.entityId && outstanding(l) > 0);
                                  const gs = st.guarantees.filter((g) => !g.deletedAt && g.bankId === c.bankId && g.entityId === c.entityId);
                                  const act = gs.filter((g) => !(g.releasedAt && g.releasedAt <= new Date().toISOString().slice(0, 10)) && g.to >= new Date().toISOString().slice(0, 10));
                                  const g1 = act.filter((g) => g.kind === 'BLTT' || g.kind === 'LC');
                                  const g2 = act.filter((g) => !(g.kind === 'BLTT' || g.kind === 'LC'));
                                  return (
                                    <ul className="space-y-0.5">
                                      <li>Dư nợ khế ước: <b className="tabular-nums">{money(ls.reduce((s, l) => s + outstanding(l), 0))}</b> ({ls.length} khế ước)</li>
                                      <li>BLTT + LC hiệu lực: <b className="tabular-nums">{money(g1.reduce((s, g) => s + g.amount, 0))}</b> ({g1.length})</li>
                                      <li>Bảo lãnh khác hiệu lực: <b className="tabular-nums">{money(g2.reduce((s, g) => s + g.amount, 0))}</b> ({g2.length})</li>
                                    </ul>
                                  );
                                })()}
                              </div>
                              <div>
                                <p className="font-bold text-[#1e3a5f] mb-1">Còn theo hạn mức (thông nhau)</p>
                                <ul className="space-y-0.5">
                                  <li>Trần chung = max({ty(c.limitLoan)}, {ty(c.limitBl)}) = <b>{ty(r.lim.cap)}</b></li>
                                  <li>Vay, BLTT, LC = min({ty(c.limitLoan)} − {ty(r.u.u1)}, {ty(r.lim.cap)} − {ty(r.u.u1 + r.u.u2)}) = <b>{ty(r.lim.r1)}</b></li>
                                  <li>BL khác = min({ty(c.limitBl)} − {ty(r.u.u2)}, {ty(r.lim.cap)} − {ty(r.u.u1 + r.u.u2)}) = <b>{ty(r.lim.r2)}</b></li>
                                </ul>
                              </div>
                              <div>
                                <p className="font-bold text-[#1e3a5f] mb-1">Theo tài sản đảm bảo</p>
                                {c.ratioLoan || blGroupRatio(c) ? (
                                  <ul className="space-y-0.5">
                                    <li>TSBĐ phân bổ cho {entityCode(c.entityId)} tại {bankCode(c.bankId)}: <b className="tabular-nums">{money(r.u.pledged)}</b></li>
                                    <li>TSBĐ cần có (dư nợ × tỷ lệ): <b className="tabular-nums">{money(r.u.required)}</b></li>
                                    <li>
                                      Còn lại: <b className={`tabular-nums ${r.u.pledged - r.u.required < 0 ? 'text-rose-700' : ''}`}>{money(r.u.pledged - r.u.required)}</b> · tỷ lệ Vay {c.ratioLoan}% · BL khác (cao nhất) {blGroupRatio(c)}%
                                    </li>
                                    <li>
                                      Được dùng thực tế: Vay <b>{ty(r.eff1)}</b> · BL khác <b>{ty(r.eff2)}</b>
                                    </li>
                                  </ul>
                                ) : (
                                  <p className="text-slate-500">Hợp đồng không yêu cầu tài sản đảm bảo (tỷ lệ 0%) — chỉ giới hạn theo hạn mức.</p>
                                )}
                              </div>
                            </div>
                            {c.note && <p className="mt-1.5 text-[11.5px] text-slate-500">Ghi chú: {c.note}</p>}
                          </td>
                        </tr>
                      )}
                    </React.Fragment>
                  );
                }}
              />
              {!rows.length && (
                <tr>
                  <td colSpan={14} className={`${erp.td} border-x-0 text-center text-slate-400 py-6`}>
                    Chưa có hợp đồng hạn mức.
                  </td>
                </tr>
              )}
            </tbody>
            {cur.length > 0 && (
              <tfoot>
                <tr className="bg-[#1e3a5f] text-white font-bold [&>td]:border-[#2c4d77]">
                  <td colSpan={4} className={`${erp.td} border-l-0`}>
                    Tổng theo bộ lọc ({cur.length} hợp đồng đang áp dụng; hạn mức không cộng HĐ đã hết hạn)
                  </td>
                  <td className={`${erp.td} ${erp.num}`}>{money(live.reduce((s, r) => s + r.c.limitLoan, 0))}</td>
                  <td className={`${erp.td} ${erp.num}`}>{money(live.reduce((s, r) => s + r.c.limitBl, 0))}</td>
                  <td className={`${erp.td} ${erp.num}`}>{money(sum((r) => r.u.u1))}</td>
                  <td className={`${erp.td} ${erp.num}`}>{money(sum((r) => r.u.u2))}</td>
                  <td className={`${erp.td} ${erp.num} !bg-[#0f6e4f]`}>{money(sum((r) => r.lim.r1))}</td>
                  <td className={`${erp.td} ${erp.num} !bg-[#0f6e4f]`}>{money(sum((r) => r.lim.r2))}</td>
                  <td className={`${erp.td} ${erp.num} !bg-[#5b3d9b]`}>—</td>
                  <td className={`${erp.td} ${erp.num} !bg-[#5b3d9b] border-r-0`}>—</td>
                </tr>
              </tfoot>
            )}
          </table>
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
type TabKey = 'line' | 'loan' | 'bl' | 'asset' | 'schedule' | 'catalog';
export const LoanPage: React.FC = () => {
  const [tab, setTab] = useState<TabKey>('line');
  const [toast, setToast] = useState<{ msg: string; kind: 'ok' | 'error' } | null>(null);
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
      <ErpTitleBar
        crumbs={CRUMBS}
        title="Khế ước vay"
        actions={
          // @an-giao-dien CHỈ-PROTOTYPE: nút "Nạp lại dữ liệu mẫu" chỉ để thử trên prototype — không đưa vào tài liệu nghiệp vụ.
          <Btn
            icon={RotateCcw}
            onClick={() => {
              loanActions.reset();
              flash('Đã nạp lại dữ liệu mẫu');
            }}
            title="Chỉ có ở prototype"
          >
            Nạp lại dữ liệu mẫu
          </Btn>
        }
        meta={[
          { label: 'ĐVT', value: 'VNĐ' },
          { label: 'Lãi vay', value: 'Chờ công thức (cắt kỳ ngày 25 và mỗi lần trả gốc)' },
        ]}
      />
      <FolderTabs
        tabs={[
          { key: 'line' as TabKey, label: 'Hạn mức tín dụng', icon: Wallet },
          { key: 'loan' as TabKey, label: 'Khế ước vay', icon: FileSignature },
          { key: 'bl' as TabKey, label: 'Bảo lãnh / LC', icon: ShieldCheck },
          { key: 'asset' as TabKey, label: 'Tài sản đảm bảo', icon: Gem },
          { key: 'schedule' as TabKey, label: 'Lịch đến hạn', icon: CalendarClock },
          { key: 'catalog' as TabKey, label: 'Danh mục', icon: Pencil },
        ]}
        value={tab}
        onChange={(k) => setTab(k as TabKey)}
      />
      {tab === 'line' && <LineTab flash={flash} />}
      {tab === 'loan' && <LoanTab flash={flash} />}
      {tab === 'bl' && <GuaranteeTab flash={flash} />}
      {tab === 'asset' && <AssetTab flash={flash} />}
      {tab === 'schedule' && <ScheduleTab />}
      {tab === 'catalog' && <CatalogTab flash={flash} />}
    </ErpPage>
  );
};
