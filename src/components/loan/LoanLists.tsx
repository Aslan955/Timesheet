/**
 * Các tab danh sách của màn Khế ước vay: Khế ước vay · Bảo lãnh / LC · Tài sản đảm bảo · Lịch đến hạn.
 */
import React, { useMemo, useState } from 'react';
import { CalendarClock, FileSignature, Gem, HandCoins, History, Pencil, Plus, Search, ShieldCheck, Trash2, Undo2, Unlock } from 'lucide-react';
import { Btn, KpiBox, Panel, Segmented, Tag, erp } from '../erp/Erp';
import { PagedRows } from '../erp/Paging';
import {
  Asset,
  GUARANTEE_KINDS,
  Guarantee,
  GuaranteeState,
  KIND_SHORT,
  Loan,
  LoanState2,
  allocAmount,
  allocPct,
  assetCredit,
  bankCode,
  daysBetween,
  dmy,
  entityCode,
  guaranteeActive,
  guaranteeStateOf,
  kindInfo,
  lineFor,
  lineStateOf,
  isCurrentLine,
  loanActions,
  loanStateOf,
  money,
  outstanding,
  principalPaid,
  ratioOf,
  todayIso,
  ty,
  useLoans,
  usageOf,
} from '../../business/loanStore';
import { ACTOR, AssetModal, DeleteModal, Filter, GuaranteeModal, LoanModal, Modal, RepayModal, ReleaseModal, type Flash } from './LoanForms';

const LOAN_CLS: Record<LoanState2, string> = {
  'Đang vay': 'bg-sky-50 text-sky-800 border-sky-300',
  'Sắp đến hạn': 'bg-amber-50 text-amber-800 border-amber-300',
  'Quá hạn': 'bg-rose-50 text-rose-700 border-rose-300',
  'Đã tất toán': 'bg-emerald-50 text-emerald-700 border-emerald-300',
};
const BL_CLS: Record<GuaranteeState, string> = {
  'Chưa hiệu lực': 'bg-slate-100 text-slate-600 border-slate-300',
  'Hiệu lực': 'bg-sky-50 text-sky-800 border-sky-300',
  'Sắp hết hạn': 'bg-amber-50 text-amber-800 border-amber-300',
  'Hết hạn': 'bg-slate-100 text-slate-500 border-slate-300',
  'Đã giải toả': 'bg-emerald-50 text-emerald-700 border-emerald-300',
};
const BankEnt: React.FC<{ bankId: string; entityId: string }> = ({ bankId, entityId }) => (
  <span className="whitespace-nowrap">
    <span className="px-1.5 py-px rounded-[3px] bg-[#eaf2fc] border border-[#c9dcf3] font-bold text-[#1f5fa8] text-[11.5px]">{bankCode(bankId)}</span> <span className="text-slate-600">{entityCode(entityId)}</span>
  </span>
);
const SearchBox: React.FC<{ value: string; onChange: (v: string) => void; placeholder: string }> = ({ value, onChange, placeholder }) => (
  <span className="relative max-md:w-full">
    <Search size={13} className="absolute left-2 top-1/2 -translate-y-1/2 text-slate-400" />
    <input value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} className={`${erp.input} h-7 max-md:h-9 w-64 max-md:w-full pl-7`} />
  </span>
);
const useCatalogOpts = () => {
  const st = useLoans();
  return {
    banks: st.banks.map((b) => ({ value: b.id, label: `${b.code} — ${b.name}` })),
    ents: st.entities.map((b) => ({ value: b.id, label: `${b.code} — ${b.name}` })),
  };
};
const left = (to: string, today = todayIso()) => {
  const n = daysBetween(today, to);
  return n < 0 ? <span className="text-rose-700 font-semibold">Quá {-n} ngày</span> : n === 0 ? <span className="text-amber-700 font-semibold">Hôm nay</span> : <span className={n <= 7 ? 'text-amber-700 font-semibold' : 'text-slate-500'}>Còn {n} ngày</span>;
};

// ==========================================================================
// Tab Khế ước vay
// ==========================================================================
const LoanDetail: React.FC<{ loan: Loan; onClose: () => void; flash: Flash; onEdit: () => void; onRepay: () => void }> = ({ loan, onClose, flash, onEdit, onRepay }) => {
  const st = useLoans();
  const l = st.loans.find((x) => x.id === loan.id) || loan;
  const [del, setDel] = useState(false);
  const line = lineFor(st.lines, l.bankId, l.entityId, l.disburseDate);
  const rest = outstanding(l);
  let cum = 0;
  return (
    <Modal
      title={`Khế ước ${l.number || '(chưa có số)'} — ${bankCode(l.bankId)} · ${entityCode(l.entityId)}`}
      width="max-w-3xl"
      onClose={onClose}
      testid="ln-loan-detail"
      footer={
        <>
          <Btn variant="danger" icon={Trash2} onClick={() => setDel(true)} className="mr-auto">
            Xoá khế ước
          </Btn>
          <Btn icon={Pencil} onClick={onEdit}>
            Sửa
          </Btn>
          {rest > 0 && (
            <Btn variant="success" icon={HandCoins} onClick={onRepay} data-testid="ln-detail-repay">
              Trả gốc
            </Btn>
          )}
        </>
      }
    >
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
        <KpiBox label="Giá trị vay" value={money(l.amount)} valueText={money(l.amount)} sub={`Lãi suất ${l.rate}%/năm`} />
        <KpiBox label="Đã trả gốc" value={money(principalPaid(l))} valueText={money(principalPaid(l))} tone="good" sub={`${l.repayments.length} lần trả`} />
        <KpiBox label="Dư nợ" value={money(rest)} valueText={money(rest)} tone={rest ? 'bad' : 'good'} sub={loanStateOf(l)} />
        <KpiBox label="Đến hạn" value={dmy(l.dueDate)} sub={`Giải ngân ${dmy(l.disburseDate)} · ${daysBetween(l.disburseDate, l.dueDate)} ngày`} />
      </div>
      <div className="grid sm:grid-cols-2 gap-x-6 gap-y-1 text-[12px]">
        <p>
          <span className="text-slate-500">Mục đích:</span> <b>{l.purpose}</b>
        </p>
        <p>
          <span className="text-slate-500">Hạn mức:</span> <b>{line?.number || '(chưa nhập số HĐ)'}</b> · tỷ lệ TSBĐ {ratioOf(line, 'V')}%
        </p>
        <p>
          <span className="text-slate-500">TSBĐ cần có (theo dư nợ):</span> <b className="tabular-nums">{money((rest * ratioOf(line, 'V')) / 100)}</b>
        </p>
        <p>
          <span className="text-slate-500">Lãi:</span> <Tag cls="bg-slate-100 text-slate-600 border-slate-300">Chờ công thức</Tag>
        </p>
        {l.note && (
          <p className="sm:col-span-2">
            <span className="text-slate-500">Ghi chú:</span> {l.note}
          </p>
        )}
      </div>
      <div>
        <p className="font-bold text-[#1e3a5f] text-[12px] mb-1 flex items-center gap-1">
          <HandCoins size={13} /> Các lần trả gốc
        </p>
        <table className={erp.table} data-testid="ln-repay-table">
          <thead>
            <tr>
              {['Lần', 'Ngày trả', 'Số tiền', 'Luỹ kế', 'Dư nợ sau trả', 'Ghi chú', ''].map((h) => (
                <th key={h} className={erp.th}>
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {l.repayments.map((p, i) => {
              cum += p.amount;
              return (
                <tr key={p.id} className={erp.tr}>
                  <td className={`${erp.td} text-center`}>{i + 1}</td>
                  <td className={`${erp.td} text-center`}>{dmy(p.date)}</td>
                  <td className={`${erp.td} ${erp.num} text-emerald-700 font-semibold`}>{money(p.amount)}</td>
                  <td className={`${erp.td} ${erp.num}`}>{money(cum)}</td>
                  <td className={`${erp.td} ${erp.num}`}>{money(Math.max(0, l.amount - cum))}</td>
                  <td className={erp.td}>{p.note}</td>
                  <td className={`${erp.td} text-center`}>
                    <button
                      type="button"
                      className="p-1 text-slate-400 hover:text-rose-600 cursor-pointer"
                      title="Xoá lần trả"
                      onClick={() => {
                        loanActions.removeRepayment(l.id, p.id, ACTOR);
                        flash('Đã xoá lần trả gốc');
                      }}
                    >
                      <Trash2 size={13} />
                    </button>
                  </td>
                </tr>
              );
            })}
            {!l.repayments.length && (
              <tr>
                <td colSpan={7} className={`${erp.td} text-center text-slate-400 py-3`}>
                  Chưa trả gốc lần nào. Đến hạn {dmy(l.dueDate)} phải trả hết dư nợ.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      <div>
        <p className="font-bold text-[#1e3a5f] text-[12px] mb-1 flex items-center gap-1">
          <History size={13} /> Lịch sử
        </p>
        <ul className="text-[11.5px] space-y-0.5 max-h-36 overflow-y-auto">
          {[...l.history].reverse().map((h, i) => (
            <li key={i}>
              <span className="text-slate-500">{new Date(h.at).toLocaleString('vi-VN')} · {h.by}</span> — <b>{h.action}</b> {h.detail}
            </li>
          ))}
        </ul>
      </div>
      {del && (
        <DeleteModal
          title="Xoá khế ước"
          text={<>Xoá khế ước {l.number || '(chưa có số)'} · {money(l.amount)} VNĐ. Khế ước bị ẩn, không còn tính vào hạn mức; lịch sử vẫn lưu.</>}
          onClose={() => setDel(false)}
          onOk={(reason) => {
            loanActions.removeLoan(l.id, reason, ACTOR);
            setDel(false);
            onClose();
            flash('Đã xoá khế ước');
          }}
        />
      )}
    </Modal>
  );
};

export const LoanTab: React.FC<{ flash: Flash }> = ({ flash }) => {
  const st = useLoans();
  const o = useCatalogOpts();
  const today = todayIso();
  const [q, setQ] = useState('');
  const [fBank, setFBank] = useState('');
  const [fEnt, setFEnt] = useState('');
  const [fState, setFState] = useState('open');
  const [edit, setEdit] = useState<Loan | 'new' | null>(null);
  const [repay, setRepay] = useState<Loan | null>(null);
  const [detail, setDetail] = useState<Loan | null>(null);
  const live = st.loans.filter((l) => !l.deletedAt);
  const needle = q.trim().toLowerCase();
  const rows = live
    .filter((l) => (!fBank || l.bankId === fBank) && (!fEnt || l.entityId === fEnt))
    .filter((l) => {
      const s = loanStateOf(l, today);
      return !fState || (fState === 'open' ? s !== 'Đã tất toán' : s === fState);
    })
    .filter((l) => !needle || [l.number, l.purpose, bankCode(l.bankId), entityCode(l.entityId)].some((v) => v.toLowerCase().includes(needle)))
    .sort((a, b) => a.dueDate.localeCompare(b.dueDate));
  const open = live.filter((l) => outstanding(l) > 0);
  const soon = open.filter((l) => loanStateOf(l) === 'Sắp đến hạn');
  const over = open.filter((l) => loanStateOf(l) === 'Quá hạn');
  const settledYear = live.filter((l) => outstanding(l) <= 0 && (l.repayments[l.repayments.length - 1]?.date || '').startsWith(today.slice(0, 4)));
  const sumO = (ls: Loan[]) => ls.reduce((s, l) => s + outstanding(l), 0);
  return (
    <>
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5">
        <KpiBox label="Dư nợ vay hiện tại" value={ty(sumO(open))} badge={`${open.length} khế ước`} sub={`Giá trị giải ngân ${ty(open.reduce((s, l) => s + l.amount, 0))}`} onClick={() => setFState('open')} active={fState === 'open'} />
        <KpiBox label={`Đến hạn trong 7 ngày`} value={ty(sumO(soon))} badge={`${soon.length} khế ước`} tone={soon.length ? 'bad' : 'good'} sub="Phải trả hết dư nợ khi đến hạn" onClick={() => setFState('Sắp đến hạn')} active={fState === 'Sắp đến hạn'} />
        <KpiBox label="Quá hạn chưa trả hết" value={ty(sumO(over))} badge={`${over.length} khế ước`} tone={over.length ? 'bad' : 'good'} sub={over.length ? 'Cần tất toán ngay' : 'Không có khế ước quá hạn'} onClick={() => setFState('Quá hạn')} active={fState === 'Quá hạn'} />
        <KpiBox label={`Đã tất toán năm ${today.slice(0, 4)}`} value={settledYear.length} tone="good" sub={`Tổng giải ngân ${ty(settledYear.reduce((s, l) => s + l.amount, 0))}`} onClick={() => setFState('Đã tất toán')} active={fState === 'Đã tất toán'} />
      </div>
      <Panel
        title="Khế ước nhận nợ"
        icon={FileSignature}
        noPad
        actions={
          <Btn variant="primary" icon={Plus} className="h-7" onClick={() => setEdit('new')} data-testid="ln-loan-add">
            Thêm khế ước
          </Btn>
        }
        footer="Dư nợ = Giá trị vay − Σ các lần trả gốc. Kỳ hạn tối đa 6 tháng; đến hạn phải trả hết 100% dư nợ. TSBĐ cần có = Dư nợ × Tỷ lệ TSBĐ Vay theo hạn mức. Lãi tính trên dư nợ, trả ngày 25 hàng tháng hoặc ngày tất toán — chờ công thức. Bấm 1 dòng để xem chi tiết. ĐVT: VNĐ."
      >
        <div className="flex flex-wrap items-center gap-2 px-3 py-2 border-b border-slate-200 text-[12px]">
          <SearchBox value={q} onChange={setQ} placeholder="Tìm số khế ước, mục đích…" />
          <Filter label="Ngân hàng" value={fBank} onChange={setFBank} all="Tất cả" options={o.banks} />
          <Filter label="Đơn vị" value={fEnt} onChange={setFEnt} all="Tất cả" options={o.ents} />
          <Filter label="Trạng thái" value={fState} onChange={setFState} all="Tất cả" options={[{ value: 'open', label: 'Còn dư nợ' }, ...(['Đang vay', 'Sắp đến hạn', 'Quá hạn', 'Đã tất toán'] as LoanState2[]).map((s) => ({ value: s, label: s }))]} testid="ln-loan-state" />
          <span className="ml-auto text-slate-500">{rows.length} khế ước</span>
        </div>
        <div className="overflow-auto">
          <table className={erp.table} data-testid="ln-loan-table">
            <thead>
              <tr>
                {['Số khế ước', 'Ngân hàng · Đơn vị', 'Mục đích', 'Ngày giải ngân', 'Ngày đến hạn', 'Lãi suất', 'Giá trị vay', 'Đã trả gốc', 'Dư nợ', 'TSBĐ cần có', 'Lãi', 'Trạng thái', 'Thao tác'].map((h, i) => (
                  <th key={h} className={`${erp.th} border-t-0 ${i === 0 ? 'border-l-0' : ''} ${i === 12 ? 'border-r-0' : ''} ${i >= 5 && i <= 9 ? 'text-right' : 'text-left'}`}>
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              <PagedRows
                rows={rows}
                render={(l) => {
                  const s = loanStateOf(l, today);
                  const rest = outstanding(l);
                  const line = lineFor(st.lines, l.bankId, l.entityId, l.disburseDate);
                  return (
                    <tr key={l.id} className={`${erp.tr} cursor-pointer ${s === 'Quá hạn' ? '!bg-rose-50/60' : ''}`} onClick={() => setDetail(l)} data-testid={`ln-loan-row-${l.id}`}>
                      <td className={`${erp.td} border-l-0 ${erp.code} whitespace-nowrap`}>{l.number || <span className="font-sans text-slate-400">Chưa có số</span>}</td>
                      <td className={erp.td}>
                        <BankEnt bankId={l.bankId} entityId={l.entityId} />
                      </td>
                      <td className={`${erp.td} min-w-[160px]`}>{l.purpose}</td>
                      <td className={`${erp.td} text-center whitespace-nowrap`}>{dmy(l.disburseDate)}</td>
                      <td className={`${erp.td} text-center whitespace-nowrap`}>
                        {dmy(l.dueDate)}
                        {rest > 0 && <span className="block text-[11px]">{left(l.dueDate, today)}</span>}
                      </td>
                      <td className={`${erp.td} ${erp.num}`}>{l.rate}%</td>
                      <td className={`${erp.td} ${erp.num}`}>{money(l.amount)}</td>
                      <td className={`${erp.td} ${erp.num} text-emerald-700`}>{money(principalPaid(l))}</td>
                      <td className={`${erp.td} ${erp.num} font-semibold ${rest ? 'text-rose-700' : 'text-slate-400'}`}>{money(rest)}</td>
                      <td className={`${erp.td} ${erp.num}`}>{ratioOf(line, 'V') ? money((rest * ratioOf(line, 'V')) / 100) : <span className="text-slate-300">—</span>}</td>
                      <td className={erp.td}>
                        <span className="text-[11px] text-slate-400 whitespace-nowrap">Chờ công thức</span>
                      </td>
                      <td className={erp.td}>
                        <Tag cls={LOAN_CLS[s]}>{s}</Tag>
                      </td>
                      <td className={`${erp.td} border-r-0 whitespace-nowrap`} onClick={(e) => e.stopPropagation()}>
                        <span className="flex gap-1">
                          {rest > 0 && (
                            <Btn variant="success" icon={HandCoins} className="!h-6 !px-2 text-[11.5px]" onClick={() => setRepay(l)} data-testid={`ln-repay-${l.id}`}>
                              Trả gốc
                            </Btn>
                          )}
                          <Btn icon={Pencil} className="!h-6 !px-2 text-[11.5px]" onClick={() => setEdit(l)}>
                            Sửa
                          </Btn>
                        </span>
                      </td>
                    </tr>
                  );
                }}
              />
              {!rows.length && (
                <tr>
                  <td colSpan={13} className={`${erp.td} border-x-0 text-center text-slate-400 py-6`}>
                    Không có khế ước phù hợp.
                  </td>
                </tr>
              )}
            </tbody>
            {rows.length > 0 && (
              <tfoot>
                <tr className={erp.totalRow}>
                  <td colSpan={6} className={`${erp.td} border-l-0`}>
                    TỔNG ({rows.length} khế ước)
                  </td>
                  <td className={`${erp.td} ${erp.num}`}>{money(rows.reduce((s, l) => s + l.amount, 0))}</td>
                  <td className={`${erp.td} ${erp.num}`}>{money(rows.reduce((s, l) => s + principalPaid(l), 0))}</td>
                  <td className={`${erp.td} ${erp.num}`}>{money(sumO(rows))}</td>
                  <td colSpan={4} className={`${erp.td} border-r-0`} />
                </tr>
              </tfoot>
            )}
          </table>
        </div>
      </Panel>
      {edit && (
        <LoanModal
          loan={edit === 'new' ? undefined : edit}
          onClose={() => setEdit(null)}
          onSaved={(m) => {
            setEdit(null);
            flash(m);
          }}
        />
      )}
      {repay && (
        <RepayModal
          loan={repay}
          onClose={() => setRepay(null)}
          onSaved={(m) => {
            setRepay(null);
            flash(m);
          }}
        />
      )}
      {detail && !edit && !repay && (
        <LoanDetail
          loan={detail}
          onClose={() => setDetail(null)}
          flash={flash}
          onEdit={() => setEdit(st.loans.find((x) => x.id === detail.id) || detail)}
          onRepay={() => setRepay(st.loans.find((x) => x.id === detail.id) || detail)}
        />
      )}
    </>
  );
};

// ==========================================================================
// Tab Bảo lãnh / LC
// ==========================================================================
export const GuaranteeTab: React.FC<{ flash: Flash }> = ({ flash }) => {
  const st = useLoans();
  const o = useCatalogOpts();
  const today = todayIso();
  const [q, setQ] = useState('');
  const [fBank, setFBank] = useState('');
  const [fEnt, setFEnt] = useState('');
  const [fKind, setFKind] = useState('');
  const [fState, setFState] = useState('active');
  const [edit, setEdit] = useState<Guarantee | 'new' | null>(null);
  const [rel, setRel] = useState<Guarantee | null>(null);
  const [del, setDel] = useState<Guarantee | null>(null);
  const live = st.guarantees.filter((g) => !g.deletedAt);
  const needle = q.trim().toLowerCase();
  const rows = live
    .filter((g) => (!fBank || g.bankId === fBank) && (!fEnt || g.entityId === fEnt) && (!fKind || g.kind === fKind))
    .filter((g) => !fState || (fState === 'active' ? guaranteeActive(g, today) : guaranteeStateOf(g, today) === fState))
    .filter((g) => !needle || [g.number, g.purpose, KIND_SHORT[g.kind]].some((v) => v.toLowerCase().includes(needle)))
    .sort((a, b) => a.to.localeCompare(b.to));
  const act = live.filter((g) => guaranteeActive(g, today));
  const g1 = act.filter((g) => kindInfo(g.kind).group === 1);
  const g2 = act.filter((g) => kindInfo(g.kind).group === 2);
  const soon = act.filter((g) => guaranteeStateOf(g, today) === 'Sắp hết hạn');
  const sum = (gs: Guarantee[]) => gs.reduce((s, g) => s + g.amount, 0);
  return (
    <>
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5">
        <KpiBox label="Bảo lãnh đang hiệu lực" value={ty(sum(act))} badge={`${act.length} thư`} sub="Chiếm hạn mức đến ngày hết hạn / giải toả" onClick={() => setFState('active')} active={fState === 'active'} />
        <KpiBox label="BLTT, LC (hạn mức Vay)" value={ty(sum(g1))} badge={`${g1.length}`} sub="Dùng hạn mức Vay, BLTT, LC" />
        <KpiBox label="Bảo lãnh khác" value={ty(sum(g2))} badge={`${g2.length}`} sub="BLTU, BLDT, BLTHHĐ, BLBH" />
        <KpiBox label="Sắp hết hạn (≤ 30 ngày)" value={soon.length} tone={soon.length ? 'bad' : 'good'} sub={soon.length ? `${ty(sum(soon))} — bấm để lọc` : 'Không có'} onClick={() => setFState('Sắp hết hạn')} active={fState === 'Sắp hết hạn'} />
      </div>
      <Panel
        title="Bảo lãnh / LC"
        icon={ShieldCheck}
        noPad
        actions={
          <Btn variant="primary" icon={Plus} className="h-7" onClick={() => setEdit('new')} data-testid="ln-bl-add">
            Thêm bảo lãnh / LC
          </Btn>
        }
        footer="BLTT, LC dùng hạn mức Vay, BLTT, LC; BLTU, BLDT, BLTHHĐ, BLBH dùng hạn mức bảo lãnh khác. Bảo lãnh chiếm hạn mức đến ngày hết hạn (tự trả lại hạn mức); ngân hàng trả thư sớm ⇒ bấm Giải toả. TSBĐ cần có = Giá trị × tỷ lệ TSBĐ của loại. ĐVT: VNĐ."
      >
        <div className="flex flex-wrap items-center gap-2 px-3 py-2 border-b border-slate-200 text-[12px]">
          <SearchBox value={q} onChange={setQ} placeholder="Tìm số thư, mục đích…" />
          <Filter label="Ngân hàng" value={fBank} onChange={setFBank} all="Tất cả" options={o.banks} />
          <Filter label="Đơn vị" value={fEnt} onChange={setFEnt} all="Tất cả" options={o.ents} />
          <Filter label="Loại" value={fKind} onChange={setFKind} all="Tất cả" options={GUARANTEE_KINDS.map((k) => ({ value: k.code, label: `${KIND_SHORT[k.code]} — ${k.label}` }))} />
          <Filter label="Trạng thái" value={fState} onChange={setFState} all="Tất cả" options={[{ value: 'active', label: 'Đang chiếm hạn mức' }, ...(Object.keys(BL_CLS) as GuaranteeState[]).map((s) => ({ value: s, label: s }))]} />
          <span className="ml-auto text-slate-500">{rows.length} thư</span>
        </div>
        <div className="overflow-auto">
          <table className={erp.table} data-testid="ln-bl-table">
            <thead>
              <tr>
                {['Loại', 'Số thư', 'Ngân hàng · Đơn vị', 'Mục đích', 'Bảo lãnh từ', 'Ngày hết hạn', 'Giá trị', 'Nhóm hạn mức', 'TSBĐ cần có', 'Trạng thái', 'Thao tác'].map((h, i) => (
                  <th key={h} className={`${erp.th} border-t-0 ${i === 0 ? 'border-l-0' : ''} ${i === 10 ? 'border-r-0' : ''} ${i === 6 || i === 8 ? 'text-right' : 'text-left'}`}>
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              <PagedRows
                rows={rows}
                render={(g) => {
                  const s = guaranteeStateOf(g, today);
                  const line = lineFor(st.lines, g.bankId, g.entityId, g.from);
                  const r = ratioOf(line, g.kind);
                  const on = guaranteeActive(g, today);
                  return (
                    <tr key={g.id} className={erp.tr} data-testid={`ln-bl-row-${g.id}`}>
                      <td className={`${erp.td} border-l-0 font-bold whitespace-nowrap`} title={kindInfo(g.kind).label}>
                        {KIND_SHORT[g.kind]}
                      </td>
                      <td className={`${erp.td} ${erp.code} whitespace-nowrap`}>{g.number || <span className="font-sans text-slate-400">—</span>}</td>
                      <td className={erp.td}>
                        <BankEnt bankId={g.bankId} entityId={g.entityId} />
                      </td>
                      <td className={`${erp.td} min-w-[220px]`}>{g.purpose}</td>
                      <td className={`${erp.td} text-center whitespace-nowrap`}>{dmy(g.from)}</td>
                      <td className={`${erp.td} text-center whitespace-nowrap`}>
                        {dmy(g.to)}
                        {on && <span className="block text-[11px]">{left(g.to, today)}</span>}
                        {g.releasedAt && <span className="block text-[11px] text-emerald-700">Giải toả {dmy(g.releasedAt)}</span>}
                      </td>
                      <td className={`${erp.td} ${erp.num} font-semibold`}>{money(g.amount)}</td>
                      <td className={`${erp.td} whitespace-nowrap text-[11.5px]`}>{kindInfo(g.kind).group === 1 ? 'Vay, BLTT, LC' : 'BL khác'}</td>
                      <td className={`${erp.td} ${erp.num}`}>{on && r ? money((g.amount * r) / 100) : <span className="text-slate-300">—</span>}</td>
                      <td className={erp.td}>
                        <Tag cls={BL_CLS[s]}>{s}</Tag>
                      </td>
                      <td className={`${erp.td} border-r-0 whitespace-nowrap`}>
                        <span className="flex gap-1">
                          {on && (
                            <Btn icon={Unlock} className="!h-6 !px-2 text-[11.5px]" onClick={() => setRel(g)} data-testid={`ln-release-${g.id}`}>
                              Giải toả
                            </Btn>
                          )}
                          {g.releasedAt && (
                            <Btn
                              icon={Undo2}
                              className="!h-6 !px-2 text-[11.5px]"
                              onClick={() => {
                                loanActions.undoRelease(g.id, ACTOR);
                                flash('Đã huỷ giải toả');
                              }}
                            >
                              Huỷ giải toả
                            </Btn>
                          )}
                          <Btn icon={Pencil} className="!h-6 !px-2 text-[11.5px]" onClick={() => setEdit(g)}>
                            Sửa
                          </Btn>
                          <Btn variant="danger" icon={Trash2} className="!h-6 !px-2 text-[11.5px]" onClick={() => setDel(g)} title="Xoá" />
                        </span>
                      </td>
                    </tr>
                  );
                }}
              />
              {!rows.length && (
                <tr>
                  <td colSpan={11} className={`${erp.td} border-x-0 text-center text-slate-400 py-6`}>
                    Không có bảo lãnh phù hợp.
                  </td>
                </tr>
              )}
            </tbody>
            {rows.length > 0 && (
              <tfoot>
                <tr className={erp.totalRow}>
                  <td colSpan={6} className={`${erp.td} border-l-0`}>
                    TỔNG ({rows.length} thư)
                  </td>
                  <td className={`${erp.td} ${erp.num}`}>{money(sum(rows))}</td>
                  <td colSpan={4} className={`${erp.td} border-r-0`} />
                </tr>
              </tfoot>
            )}
          </table>
        </div>
      </Panel>
      {edit && (
        <GuaranteeModal
          guarantee={edit === 'new' ? undefined : edit}
          onClose={() => setEdit(null)}
          onSaved={(m) => {
            setEdit(null);
            flash(m);
          }}
        />
      )}
      {rel && (
        <ReleaseModal
          g={rel}
          onClose={() => setRel(null)}
          onSaved={(m) => {
            setRel(null);
            flash(m);
          }}
        />
      )}
      {del && (
        <DeleteModal
          title="Xoá bảo lãnh"
          text={<>Xoá {KIND_SHORT[del.kind]} {del.number || ''} · {money(del.amount)} VNĐ (nhập sai). Muốn trả lại hạn mức vì ngân hàng trả thư thì dùng Giải toả.</>}
          onClose={() => setDel(null)}
          onOk={(reason) => {
            loanActions.removeGuarantee(del.id, reason, ACTOR);
            setDel(null);
            flash('Đã xoá bảo lãnh');
          }}
        />
      )}
    </>
  );
};

// ==========================================================================
// Tab Tài sản đảm bảo
// ==========================================================================
export const AssetTab: React.FC<{ flash: Flash }> = ({ flash }) => {
  const st = useLoans();
  const o = useCatalogOpts();
  const today = todayIso();
  const [fBank, setFBank] = useState('');
  const [fType, setFType] = useState('');
  const [fState, setFState] = useState('');
  const [edit, setEdit] = useState<Asset | 'new' | null>(null);
  const [del, setDel] = useState<Asset | null>(null);
  const live = st.assets.filter((a) => !a.deletedAt);
  const rows = live.filter((a) => (!fBank || a.bankId === fBank) && (!fType || a.type === fType) && (!fState || a.status === fState));
  const pledged = live.filter((a) => a.status === 'Đang thế chấp');
  const maturing = pledged.filter((a) => a.maturityDate && daysBetween(today, a.maturityDate) <= 30);
  // Tổng hợp theo cặp ngân hàng × đơn vị (thay sheet VCB-AQT, VCB-SND)
  const pairs = useMemo(() => {
    const keys = new Map<string, { bankId: string; entityId: string }>();
    st.assets.filter((a) => !a.deletedAt && a.status === 'Đang thế chấp').forEach((a) => a.allocations.forEach((x) => keys.set(`${a.bankId}|${x.entityId}`, { bankId: a.bankId, entityId: x.entityId })));
    st.lines.filter((c) => isCurrentLine(st.lines, c) && (c.ratioLoan || c.ratioBltu || c.ratioBldt || c.ratioBlthhd || c.ratioBlbh)).forEach((c) => keys.set(`${c.bankId}|${c.entityId}`, { bankId: c.bankId, entityId: c.entityId }));
    return [...keys.values()].map((k) => {
      const line = lineFor(st.lines, k.bankId, k.entityId);
      return { ...k, line, u: usageOf(st, k.bankId, k.entityId) };
    });
  }, [st]);
  return (
    <>
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5">
        <KpiBox label="Tổng giá trị định giá" value={ty(pledged.reduce((s, a) => s + a.value, 0))} badge={`${pledged.length} tài sản`} sub="Tài sản đang thế chấp" />
        <KpiBox label="Tổng giá trị TSBĐ" value={ty(pledged.reduce((s, a) => s + assetCredit(a), 0))} sub="= định giá × tỷ lệ nhận thế chấp" />
        <KpiBox label="Sổ tiết kiệm đáo hạn ≤ 30 ngày" value={maturing.length} tone={maturing.length ? 'bad' : 'good'} sub={maturing.length ? 'Cần tái tục hoặc thay tài sản' : 'Không có'} />
        <KpiBox label="Tài sản dự kiến đưa vào" value={live.filter((a) => a.status === 'Dự kiến').length} sub="Chưa tính vào hạn mức" onClick={() => setFState(fState === 'Dự kiến' ? '' : 'Dự kiến')} active={fState === 'Dự kiến'} />
      </div>
      <Panel
        title="Tài sản đảm bảo"
        icon={Gem}
        noPad
        actions={
          <Btn variant="primary" icon={Plus} className="h-7" onClick={() => setEdit('new')} data-testid="ln-asset-add">
            Thêm tài sản
          </Btn>
        }
        footer="Giá trị TSBĐ = Giá trị định giá × Tỷ lệ nhận thế chấp. 1 tài sản có thể bảo đảm cho nhiều đơn vị vay tại ngân hàng nhận thế chấp (phân bổ theo % hoặc theo giá trị). Chỉ tài sản Đang thế chấp được tính vào hạn mức. ĐVT: VNĐ."
      >
        <div className="flex flex-wrap items-center gap-2 px-3 py-2 border-b border-slate-200 text-[12px]">
          <Filter label="Ngân hàng" value={fBank} onChange={setFBank} all="Tất cả" options={o.banks} />
          <Filter label="Loại" value={fType} onChange={setFType} all="Tất cả" options={['Sổ tiết kiệm', 'Bất động sản', 'Phương tiện', 'Khác'].map((s) => ({ value: s, label: s }))} />
          <Filter label="Trạng thái" value={fState} onChange={setFState} all="Tất cả" options={['Đang thế chấp', 'Dự kiến', 'Đã giải chấp'].map((s) => ({ value: s, label: s }))} />
          <span className="ml-auto text-slate-500">{rows.length} tài sản</span>
        </div>
        <div className="overflow-auto">
          <table className={erp.table} data-testid="ln-asset-table">
            <thead>
              <tr>
                {['Tài sản', 'Chủ sở hữu', 'Loại', 'Ngân hàng', 'Giá trị định giá', 'Tỷ lệ', 'Giá trị TSBĐ', 'Phân bổ cho đơn vị', 'Đáo hạn', 'Trạng thái', 'Thao tác'].map((h, i) => (
                  <th key={h} className={`${erp.th} border-t-0 ${i === 0 ? 'border-l-0' : ''} ${i === 10 ? 'border-r-0' : ''} ${i >= 4 && i <= 6 ? 'text-right' : 'text-left'}`}>
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              <PagedRows
                rows={rows}
                render={(a) => (
                  <tr key={a.id} className={erp.tr} data-testid={`ln-asset-row-${a.id}`}>
                    <td className={`${erp.td} border-l-0 min-w-[200px] font-semibold`}>
                      {a.name}
                      {a.purpose && <span className="block text-[11px] font-normal text-slate-500">{a.purpose}</span>}
                    </td>
                    <td className={`${erp.td} min-w-[130px]`}>{a.owner}</td>
                    <td className={`${erp.td} whitespace-nowrap`}>{a.type}</td>
                    <td className={`${erp.td} font-bold text-[#1f5fa8]`}>{bankCode(a.bankId)}</td>
                    <td className={`${erp.td} ${erp.num}`}>{money(a.value)}</td>
                    <td className={`${erp.td} ${erp.num}`}>{a.ratio}%</td>
                    <td className={`${erp.td} ${erp.num} font-semibold`}>{money(assetCredit(a))}</td>
                    <td className={`${erp.td} min-w-[190px]`}>
                      {a.allocations.map((x) => (
                        <span key={x.id} className="block text-[11.5px] tabular-nums">
                          <b>{entityCode(x.entityId)}</b> {allocPct(a, x)}% · {money(allocAmount(a, x))}
                          <span className="text-slate-400"> ({x.mode === 'pct' ? 'theo %' : 'theo giá trị'})</span>
                        </span>
                      ))}
                    </td>
                    <td className={`${erp.td} text-center whitespace-nowrap`}>
                      {a.maturityDate ? (
                        <>
                          {dmy(a.maturityDate)}
                          <span className="block text-[11px]">{left(a.maturityDate, today)}</span>
                        </>
                      ) : (
                        <span className="text-slate-300">—</span>
                      )}
                    </td>
                    <td className={erp.td}>
                      <Tag cls={a.status === 'Đang thế chấp' ? 'bg-sky-50 text-sky-800 border-sky-300' : a.status === 'Dự kiến' ? 'bg-amber-50 text-amber-800 border-amber-300' : 'bg-slate-100 text-slate-500 border-slate-300'}>{a.status}</Tag>
                    </td>
                    <td className={`${erp.td} border-r-0 whitespace-nowrap`}>
                      <span className="flex gap-1">
                        <Btn icon={Pencil} className="!h-6 !px-2 text-[11.5px]" onClick={() => setEdit(a)} data-testid={`ln-asset-edit-${a.id}`}>
                          Sửa
                        </Btn>
                        <Btn variant="danger" icon={Trash2} className="!h-6 !px-2 text-[11.5px]" onClick={() => setDel(a)} title="Xoá" />
                      </span>
                    </td>
                  </tr>
                )}
              />
              {!rows.length && (
                <tr>
                  <td colSpan={11} className={`${erp.td} border-x-0 text-center text-slate-400 py-6`}>
                    Chưa có tài sản.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </Panel>
      <Panel title="Tổng hợp tài sản đảm bảo theo ngân hàng – đơn vị" icon={Gem} noPad footer="TSBĐ cần có = Σ dư nợ vay, bảo lãnh đang hiệu lực × tỷ lệ TSBĐ từng loại trên hợp đồng hạn mức. Còn lại âm = thiếu tài sản, cần bổ sung.">
        <div className="overflow-auto">
          <table className={erp.table} data-testid="ln-asset-pairs">
            <thead>
              <tr>
                {['Ngân hàng · Đơn vị', 'Hạn mức', 'Tỷ lệ TSBĐ Vay / BL khác', 'TSBĐ đã phân bổ', 'TSBĐ cần có', 'Còn lại', 'Đánh giá'].map((h, i) => (
                  <th key={h} className={`${erp.th} border-t-0 ${i === 0 ? 'border-l-0' : ''} ${i === 6 ? 'border-r-0' : ''} ${i >= 3 && i <= 5 ? 'text-right' : 'text-left'}`}>
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {pairs.map((p) => {
                const rest = p.u.pledged - p.u.required;
                return (
                  <tr key={`${p.bankId}|${p.entityId}`} className={erp.tr}>
                    <td className={`${erp.td} border-l-0`}>
                      <BankEnt bankId={p.bankId} entityId={p.entityId} />
                    </td>
                    <td className={`${erp.td} whitespace-nowrap`}>{p.line ? `${p.line.number || 'Chưa nhập số HĐ'} · ${lineStateOf(p.line)}` : <span className="text-rose-600">Chưa có hạn mức</span>}</td>
                    <td className={`${erp.td} whitespace-nowrap`}>{p.line ? `${p.line.ratioLoan}% / ${Math.max(p.line.ratioBltu, p.line.ratioBldt, p.line.ratioBlthhd, p.line.ratioBlbh)}%` : '—'}</td>
                    <td className={`${erp.td} ${erp.num}`}>{money(p.u.pledged)}</td>
                    <td className={`${erp.td} ${erp.num}`}>{money(p.u.required)}</td>
                    <td className={`${erp.td} ${erp.num} font-semibold ${rest < 0 ? 'text-rose-700' : 'text-emerald-700'}`}>{money(rest)}</td>
                    <td className={`${erp.td} border-r-0`}>{rest < 0 ? <Tag cls="bg-rose-50 text-rose-700 border-rose-300">Thiếu tài sản</Tag> : <Tag cls="bg-emerald-50 text-emerald-700 border-emerald-300">Đủ</Tag>}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Panel>
      {edit && (
        <AssetModal
          asset={edit === 'new' ? undefined : edit}
          onClose={() => setEdit(null)}
          onSaved={(m) => {
            setEdit(null);
            flash(m);
          }}
        />
      )}
      {del && (
        <DeleteModal
          title="Xoá tài sản"
          text={<>Xoá tài sản "{del.name}". Tài sản không còn tính vào hạn mức theo TSBĐ. Tài sản đã trả lại thì nên đổi trạng thái thành Đã giải chấp.</>}
          onClose={() => setDel(null)}
          onOk={() => {
            loanActions.removeAsset(del.id, ACTOR);
            setDel(null);
            flash('Đã xoá tài sản');
          }}
        />
      )}
    </>
  );
};

// ==========================================================================
// Tab Lịch đến hạn
// ==========================================================================
type EvKind = 'Khế ước đến hạn' | 'Trả lãi ngày 25' | 'Bảo lãnh hết hạn' | 'Hạn mức hết hạn' | 'Sổ tiết kiệm đáo hạn';
const EV_CLS: Record<EvKind, string> = {
  'Khế ước đến hạn': 'bg-rose-50 text-rose-700 border-rose-300',
  'Trả lãi ngày 25': 'bg-sky-50 text-sky-800 border-sky-300',
  'Bảo lãnh hết hạn': 'bg-violet-50 text-violet-700 border-violet-300',
  'Hạn mức hết hạn': 'bg-amber-50 text-amber-800 border-amber-300',
  'Sổ tiết kiệm đáo hạn': 'bg-emerald-50 text-emerald-700 border-emerald-300',
};
interface Ev {
  date: string;
  kind: EvKind;
  bankId: string;
  entityId: string;
  title: string;
  amount: number | null;
}
export const ScheduleTab: React.FC = () => {
  const st = useLoans();
  const today = todayIso();
  const [range, setRange] = useState('60');
  const [view, setView] = useState<'day' | 'month'>('day');
  const [fKind, setFKind] = useState('');
  const [fEnt, setFEnt] = useState('');
  const o = useCatalogOpts();
  const end = range === 'all' ? '9999-12-31' : (() => {
    const d = new Date(`${today}T00:00:00`);
    d.setDate(d.getDate() + Number(range));
    return d.toISOString().slice(0, 10);
  })();
  const events = useMemo(() => {
    const out: Ev[] = [];
    const openLoans = st.loans.filter((l) => !l.deletedAt && outstanding(l) > 0);
    openLoans.forEach((l) => out.push({ date: l.dueDate, kind: 'Khế ước đến hạn', bankId: l.bankId, entityId: l.entityId, title: `Khế ước ${l.number || '(chưa có số)'} — trả hết dư nợ · giải ngân ${dmy(l.disburseDate)}`, amount: outstanding(l) }));
    // Trả lãi ngày 25 hàng tháng: gom theo ngân hàng × đơn vị, số lãi chờ công thức
    const months = new Set<string>();
    for (let i = 0; i < 13; i++) {
      const d = new Date(`${today.slice(0, 7)}-25T00:00:00`);
      d.setMonth(d.getMonth() + i);
      months.add(d.toISOString().slice(0, 10).slice(0, 8) + '25');
    }
    [...months].forEach((day) => {
      const by = new Map<string, Loan[]>();
      openLoans.filter((l) => l.disburseDate < day && l.dueDate > day).forEach((l) => by.set(`${l.bankId}|${l.entityId}`, [...(by.get(`${l.bankId}|${l.entityId}`) || []), l]));
      by.forEach((ls, k) => {
        const [bankId, entityId] = k.split('|');
        out.push({ date: day, kind: 'Trả lãi ngày 25', bankId, entityId, title: `Trả lãi kỳ ${dmy(day)} — ${ls.length} khế ước còn dư nợ (số lãi chờ công thức)`, amount: null });
      });
    });
    st.guarantees.filter((g) => !g.deletedAt && guaranteeActive(g, today)).forEach((g) => out.push({ date: g.to, kind: 'Bảo lãnh hết hạn', bankId: g.bankId, entityId: g.entityId, title: `${KIND_SHORT[g.kind]} ${g.number || ''} — ${g.purpose}`, amount: g.amount }));
    st.lines.filter((c) => c.to && isCurrentLine(st.lines, c)).forEach((c) => out.push({ date: c.to, kind: 'Hạn mức hết hạn', bankId: c.bankId, entityId: c.entityId, title: `Hạn mức ${c.number || '(chưa nhập số HĐ)'} — cần xin cấp lại, hết hạn sẽ không vay / bảo lãnh mới được`, amount: Math.max(c.limitLoan, c.limitBl) }));
    st.assets.filter((a) => !a.deletedAt && a.status === 'Đang thế chấp' && a.maturityDate).forEach((a) => out.push({ date: a.maturityDate, kind: 'Sổ tiết kiệm đáo hạn', bankId: a.bankId, entityId: a.allocations[0]?.entityId || '', title: `${a.name} (${a.owner})`, amount: assetCredit(a) }));
    return out.sort((a, b) => a.date.localeCompare(b.date) || a.kind.localeCompare(b.kind));
  }, [st, today]);
  const overdue = events.filter((e) => e.date < today && (e.kind === 'Khế ước đến hạn') && (!fKind || e.kind === fKind) && (!fEnt || e.entityId === fEnt));
  const rows = events.filter((e) => e.date >= today && e.date <= end && (!fKind || e.kind === fKind) && (!fEnt || e.entityId === fEnt));
  const byMonth = useMemo(() => {
    const m = new Map<string, Record<string, { n: number; amt: number }>>();
    rows.forEach((e) => {
      const k = e.date.slice(0, 7);
      const rec = m.get(k) || {};
      const x = rec[e.kind] || { n: 0, amt: 0 };
      rec[e.kind] = { n: x.n + 1, amt: x.amt + (e.amount || 0) };
      m.set(k, rec);
    });
    return [...m.entries()];
  }, [rows]);
  const kinds = Object.keys(EV_CLS) as EvKind[];
  let lastDate = '';
  return (
    <>
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5">
        <KpiBox label="Khế ước quá hạn" value={overdue.length} tone={overdue.length ? 'bad' : 'good'} sub={overdue.length ? ty(overdue.reduce((s, e) => s + (e.amount || 0), 0)) : 'Không có'} />
        <KpiBox label="Khế ước đến hạn 7 ngày tới" value={events.filter((e) => e.kind === 'Khế ước đến hạn' && e.date >= today && daysBetween(today, e.date) <= 7).length} sub={ty(events.filter((e) => e.kind === 'Khế ước đến hạn' && e.date >= today && daysBetween(today, e.date) <= 7).reduce((s, e) => s + (e.amount || 0), 0))} tone="bad" />
        <KpiBox label="Khế ước đến hạn trong tháng" value={events.filter((e) => e.kind === 'Khế ước đến hạn' && e.date >= today && e.date.startsWith(today.slice(0, 7))).length} sub={ty(events.filter((e) => e.kind === 'Khế ước đến hạn' && e.date >= today && e.date.startsWith(today.slice(0, 7))).reduce((s, e) => s + (e.amount || 0), 0))} />
        <KpiBox label="Hạn mức hết hạn ≤ 60 ngày" value={events.filter((e) => e.kind === 'Hạn mức hết hạn' && e.date >= today && daysBetween(today, e.date) <= 60).length} sub="Chuẩn bị hồ sơ cấp lại" />
      </div>
      <Panel title="Lịch đến hạn" icon={CalendarClock} noPad footer="Gồm: khế ước đến hạn (trả hết dư nợ), ngày trả lãi 25 hàng tháng (số lãi chờ công thức), bảo lãnh hết hạn, hợp đồng hạn mức hết hạn, sổ tiết kiệm thế chấp đáo hạn. Dashboard làm sau khi bảng chuẩn hoá. ĐVT: VNĐ.">
        <div className="flex flex-wrap items-center gap-2 px-3 py-2 border-b border-slate-200 text-[12px]">
          <Segmented options={[{ key: 'day' as const, label: 'Theo ngày' }, { key: 'month' as const, label: 'Theo tháng' }]} value={view} onChange={(k) => setView(k as "day" | "month")} />
          <Filter label="Khoảng" value={range} onChange={(v) => setRange(v || 'all')} all="Tất cả sắp tới" options={[{ value: '7', label: '7 ngày tới' }, { value: '30', label: '30 ngày tới' }, { value: '60', label: '60 ngày tới' }, { value: '90', label: '90 ngày tới' }, { value: '180', label: '6 tháng tới' }]} testid="ln-sch-range" />
          <Filter label="Loại" value={fKind} onChange={setFKind} all="Tất cả" options={kinds.map((k) => ({ value: k, label: k }))} />
          <Filter label="Đơn vị" value={fEnt} onChange={setFEnt} all="Tất cả" options={o.ents} />
          <span className="ml-auto text-slate-500">{rows.length} mục</span>
        </div>
        {view === 'day' ? (
          <div className="overflow-auto">
            <table className={erp.table} data-testid="ln-sch-table">
              <thead>
                <tr>
                  {['Ngày', 'Còn', 'Loại', 'Ngân hàng · Đơn vị', 'Nội dung', 'Số tiền'].map((h, i) => (
                    <th key={h} className={`${erp.th} border-t-0 ${i === 0 ? 'border-l-0' : ''} ${i === 5 ? 'border-r-0 text-right' : 'text-left'}`}>
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {overdue.map((e, i) => (
                  <tr key={`o${i}`} className="bg-rose-50/70">
                    <td className={`${erp.td} border-l-0 whitespace-nowrap font-semibold text-rose-700`}>{dmy(e.date)}</td>
                    <td className={`${erp.td} whitespace-nowrap`}>{left(e.date, today)}</td>
                    <td className={erp.td}>
                      <Tag cls={EV_CLS[e.kind]}>{e.kind}</Tag>
                    </td>
                    <td className={erp.td}>
                      <BankEnt bankId={e.bankId} entityId={e.entityId} />
                    </td>
                    <td className={erp.td}>{e.title}</td>
                    <td className={`${erp.td} ${erp.num} border-r-0 font-semibold text-rose-700`}>{e.amount === null ? '—' : money(e.amount)}</td>
                  </tr>
                ))}
                <PagedRows
                  rows={rows}
                  initialSize={20}
                  render={(e, i) => {
                    const first = e.date !== lastDate || i === 0;
                    lastDate = e.date;
                    return (
                      <tr key={`${e.date}-${e.kind}-${i}`} className={erp.tr}>
                        <td className={`${erp.td} border-l-0 whitespace-nowrap ${first ? 'font-semibold' : 'text-slate-300'}`}>{dmy(e.date)}</td>
                        <td className={`${erp.td} whitespace-nowrap`}>{left(e.date, today)}</td>
                        <td className={erp.td}>
                          <Tag cls={EV_CLS[e.kind]}>{e.kind}</Tag>
                        </td>
                        <td className={erp.td}>{e.entityId ? <BankEnt bankId={e.bankId} entityId={e.entityId} /> : bankCode(e.bankId)}</td>
                        <td className={`${erp.td} min-w-[260px]`}>{e.title}</td>
                        <td className={`${erp.td} ${erp.num} border-r-0`}>{e.amount === null ? <span className="text-slate-400 text-[11px]">Chờ công thức</span> : money(e.amount)}</td>
                      </tr>
                    );
                  }}
                />
                {!rows.length && !overdue.length && (
                  <tr>
                    <td colSpan={6} className={`${erp.td} border-x-0 text-center text-slate-400 py-6`}>
                      Không có khoản nào đến hạn trong khoảng đã chọn.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="overflow-auto">
            <table className={erp.table} data-testid="ln-sch-month">
              <thead>
                <tr>
                  <th className={`${erp.th} border-t-0 border-l-0 text-left`}>Tháng</th>
                  {kinds.map((k) => (
                    <th key={k} className={`${erp.th} border-t-0 text-right last:border-r-0`}>
                      {k}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {byMonth.map(([m, rec]) => (
                  <tr key={m} className={erp.tr}>
                    <td className={`${erp.td} border-l-0 font-semibold whitespace-nowrap`}>
                      {m.slice(5, 7)}/{m.slice(0, 4)}
                    </td>
                    {kinds.map((k) => (
                      <td key={k} className={`${erp.td} ${erp.num} last:border-r-0`}>
                        {rec[k] ? (
                          <>
                            <b>{rec[k].n}</b>
                            <span className="block text-[11px] text-slate-500">{k === 'Trả lãi ngày 25' ? 'chờ công thức' : money(rec[k].amt)}</span>
                          </>
                        ) : (
                          <span className="text-slate-300">—</span>
                        )}
                      </td>
                    ))}
                  </tr>
                ))}
                {!byMonth.length && (
                  <tr>
                    <td colSpan={6} className={`${erp.td} border-x-0 text-center text-slate-400 py-6`}>
                      Không có khoản nào đến hạn trong khoảng đã chọn.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        )}
      </Panel>
    </>
  );
};
