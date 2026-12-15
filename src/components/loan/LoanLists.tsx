/**
 * Các tab danh sách của màn Khế ước vay: Khế ước vay · Bảo lãnh / LC (tổng hợp, tất toán) · Tài sản đảm bảo · Lịch đến hạn.
 */
import React, { useMemo, useState } from 'react';
import { CalendarClock, CheckCheck, FileSignature, Gem, HandCoins, History, Pencil, Plus, Search, ShieldCheck, Trash2, Undo2 } from 'lucide-react';
import { Btn, KpiBox, Panel, Segmented, Tag, erp } from '../erp/Erp';
import { PagedRows } from '../erp/Paging';
import { GridCol, GridTable, useGrid } from './LoanGrid';
import { InterestSection } from './LoanInterest';
import { DATE_PRESETS, presetRange } from '../erp/DateRangeFilter';
import {
  Asset,
  GUARANTEE_KINDS,
  Guarantee,
  GuaranteeState,
  Loan,
  LoanState2,
  allocAmount,
  allocPct,
  assetCredit,
  bankCode,
  bankName,
  daysBetween,
  dmy,
  entityCode,
  entityName,
  guaranteeActive,
  guaranteeName,
  guaranteeStateOf,
  interestSchedule,
  interestSummary,
  rateAt,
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
import { ACTOR, AssetModal, DeleteModal, Filter, GuaranteeModal, LoanModal, Modal, RepayModal, SettleModal, type Flash } from './LoanForms';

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
  'Đến hạn – chờ tất toán': 'bg-rose-50 text-rose-700 border-rose-300',
  'Đã tất toán': 'bg-emerald-50 text-emerald-700 border-emerald-300',
};
/** 2 ô riêng: Ngân hàng (mã) · Đơn vị (mã, rê chuột xem tên) — anh Nam 16/12/2026 tách cột. */
const BankEntTds: React.FC<{ bankId: string; entityId: string; first?: boolean }> = ({ bankId, entityId, first }) => (
  <>
    <td className={`${erp.td} whitespace-nowrap ${first ? 'border-l-0' : ''}`} title={bankName(bankId)}>
      <span className="px-1.5 py-px rounded-[3px] bg-[#eaf2fc] border border-[#c9dcf3] font-bold text-[#1f5fa8] text-[11.5px]">{bankCode(bankId)}</span>
    </td>
    <td className={`${erp.td} whitespace-nowrap font-semibold text-slate-700`} title={entityId ? entityName(entityId) : ''}>
      {entityId ? entityCode(entityId) : <span className="text-slate-300 font-normal">—</span>}
    </td>
  </>
);
const BankTag: React.FC<{ id: string }> = ({ id }) => <span className="px-1.5 py-px rounded-[3px] bg-[#eaf2fc] border border-[#c9dcf3] font-bold text-[#1f5fa8] text-[11.5px]">{bankCode(id)}</span>;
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
        <KpiBox label="Giá trị vay" value={money(l.amount)} valueText={money(l.amount)} sub={`Lãi suất ${rateAt(l, todayIso())}%/năm`} />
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
          <span className="text-slate-500">Lãi đến hạn chưa trả:</span>{' '}
          {(() => {
            const sm = interestSummary(l);
            return sm.dueUnpaid ? <b className="tabular-nums text-rose-700">{money(sm.dueUnpaid)} ({sm.dueCount} kỳ)</b> : <b className="text-emerald-700">Không có</b>;
          })()}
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
      <InterestSection loan={l} flash={flash} />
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
  const cols: GridCol<Loan>[] = [
    { key: 'number', label: 'Số khế ước', td: `${erp.code} whitespace-nowrap`, cell: (l) => l.number || <span className="font-sans text-slate-400">Chưa có số</span>, filter: (l) => l.number || 'Chưa có số' },
    { key: 'bank', label: 'Ngân hàng', td: 'whitespace-nowrap', tdProps: (l) => ({ title: bankName(l.bankId) }), cell: (l) => <BankTag id={l.bankId} />, filter: (l) => bankCode(l.bankId) },
    { key: 'entity', label: 'Đơn vị', td: 'whitespace-nowrap font-semibold text-slate-700', tdProps: (l) => ({ title: entityName(l.entityId) }), cell: (l) => entityCode(l.entityId), filter: (l) => entityCode(l.entityId) },
    { key: 'purpose', label: 'Mục đích', td: 'min-w-[160px]', cell: (l) => l.purpose, filter: (l) => l.purpose },
    { key: 'disb', label: 'Ngày giải ngân', td: 'text-center whitespace-nowrap', cell: (l) => dmy(l.disburseDate), date: (l) => l.disburseDate },
    {
      key: 'due',
      label: 'Ngày đến hạn',
      td: 'text-center whitespace-nowrap',
      cell: (l) => (
        <>
          {dmy(l.dueDate)}
          {outstanding(l) > 0 && <span className="block text-[11px]">{left(l.dueDate, today)}</span>}
        </>
      ),
      date: (l) => l.dueDate,
    },
    { key: 'rate', label: 'Lãi suất', align: 'right', td: erp.num, cell: (l) => `${l.rate}%`, filter: (l) => `${l.rate}%` },
    { key: 'amount', label: 'Giá trị vay', align: 'right', td: erp.num, cell: (l) => money(l.amount), foot: (rs) => money(rs.reduce((s, l) => s + l.amount, 0)) },
    { key: 'paid', label: 'Đã trả gốc', align: 'right', td: `${erp.num} text-emerald-700`, cell: (l) => money(principalPaid(l)), foot: (rs) => money(rs.reduce((s, l) => s + principalPaid(l), 0)) },
    { key: 'rest', label: 'Dư nợ', align: 'right', td: (l) => `${erp.num} font-semibold ${outstanding(l) ? 'text-rose-700' : 'text-slate-400'}`, cell: (l) => money(outstanding(l)), foot: (rs) => money(sumO(rs)) },
    {
      key: 'tsbd',
      label: 'TSBĐ cần có',
      align: 'right',
      td: erp.num,
      cell: (l) => {
        const r = ratioOf(lineFor(st.lines, l.bankId, l.entityId, l.disburseDate), 'V');
        return r ? money((outstanding(l) * r) / 100) : <span className="text-slate-300">—</span>;
      },
    },
    {
      key: 'interest',
      label: 'Lãi kỳ này',
      align: 'right',
      td: `${erp.num} whitespace-nowrap`,
      cell: (l) => {
        const nx = interestSummary(l, today).next;
        return nx ? (
          <>
            {money(nx.interest)}
            <span className="block text-[11px] text-slate-500">trả {dmy(nx.to)}</span>
          </>
        ) : (
          <span className="text-slate-300">—</span>
        );
      },
      foot: (rs) => money(rs.reduce((s, l) => s + (interestSummary(l, today).next?.interest || 0), 0)),
    },
    {
      key: 'interestDue',
      label: 'Lãi đến hạn chưa trả',
      align: 'right',
      td: `${erp.num} whitespace-nowrap`,
      cell: (l) => {
        const sm = interestSummary(l, today);
        return sm.dueUnpaid ? (
          <span className="font-semibold text-rose-700">
            {money(sm.dueUnpaid)}
            <span className="block text-[11px] font-normal">{sm.dueCount} kỳ</span>
          </span>
        ) : (
          <span className="text-slate-300">—</span>
        );
      },
      foot: (rs) => money(rs.reduce((s, l) => s + interestSummary(l, today).dueUnpaid, 0)),
    },
    {
      key: 'state',
      label: 'Trạng thái',
      cell: (l) => {
        const s = loanStateOf(l, today);
        return <Tag cls={LOAN_CLS[s]}>{s}</Tag>;
      },
      filter: (l) => loanStateOf(l, today),
    },
    {
      key: 'act',
      label: 'Thao tác',
      fixed: true,
      td: 'whitespace-nowrap',
      tdProps: () => ({ onClick: (e) => e.stopPropagation() }),
      cell: (l) => (
        <span className="flex gap-1">
          {outstanding(l) > 0 && (
            <Btn variant="success" icon={HandCoins} className="!h-6 !px-2 text-[11.5px]" onClick={() => setRepay(l)} data-testid={`ln-repay-${l.id}`}>
              Trả gốc
            </Btn>
          )}
          <Btn icon={Pencil} className="!h-6 !px-2 text-[11.5px]" onClick={() => setEdit(l)}>
            Sửa
          </Btn>
        </span>
      ),
    },
  ];
  const grid = useGrid('loan', cols, rows);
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
        footer="Dư nợ = Giá trị vay − Σ các lần trả gốc. Kỳ hạn tối đa 6 tháng; đến hạn phải trả hết 100% dư nợ. TSBĐ cần có = Dư nợ × Tỷ lệ TSBĐ Vay theo hạn mức. Lãi = Dư nợ × lãi suất × số ngày ÷ 365, kỳ 25 → 25 (kỳ đầu từ ngày giải ngân, tất toán giữa kỳ chốt tại ngày tất toán), làm tròn đến đồng theo kỳ, trả theo từng khế ước. Lãi kỳ này của kỳ chưa kết thúc là dự kiến theo dư nợ hiện tại. Bấm 1 dòng để xem chi tiết. ĐVT: VNĐ."
      >
        <div className="flex flex-wrap items-center gap-2 px-3 py-2 border-b border-slate-200 text-[12px]">
          <SearchBox value={q} onChange={setQ} placeholder="Tìm số khế ước, mục đích…" />
          <Filter label="Ngân hàng" value={fBank} onChange={setFBank} all="Tất cả" options={o.banks} />
          <Filter label="Đơn vị" value={fEnt} onChange={setFEnt} all="Tất cả" options={o.ents} />
          <Filter label="Trạng thái" value={fState} onChange={setFState} all="Tất cả" options={[{ value: 'open', label: 'Còn dư nợ' }, ...(['Đang vay', 'Sắp đến hạn', 'Quá hạn', 'Đã tất toán'] as LoanState2[]).map((s) => ({ value: s, label: s }))]} testid="ln-loan-state" />
          <span className="ml-auto text-slate-500">{grid.rows.length} khế ước</span>
          {grid.chooser}
        </div>
        {grid.bar}
        <div className="overflow-auto">
          <GridTable
            grid={grid}
            testid="ln-loan-table"
            rowKey={(l) => l.id}
            rowProps={(l) => ({ className: `cursor-pointer ${loanStateOf(l, today) === 'Quá hạn' ? '!bg-rose-50/60' : ''}`, onClick: () => setDetail(l), testid: `ln-loan-row-${l.id}` })}
            empty="Không có khế ước phù hợp."
            footLabel={(rs) => `TỔNG (${rs.length} khế ước)`}
          />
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
const projLabel = (g: Guarantee) => (g.projectCode ? g.projectCode : 'Không có mã dự án');
type SumBy = 'kind' | 'bank' | 'project';
/** Bảng tổng hợp bảo lãnh (anh Nam 16/12/2026): theo loại / ngân hàng / dự án — số thư, giá trị chưa tất toán, đến hạn chờ tất toán, đã tất toán. */
const GuaranteeSummary: React.FC<{ list: Guarantee[]; today: string; onPick: (by: SumBy, key: string) => void; picked: { by: SumBy; key: string } | null }> = ({ list, today, onPick, picked }) => {
  const [by, setBy] = useState<SumBy>('kind');
  const keyOf = (g: Guarantee) => (by === 'kind' ? g.kind : by === 'bank' ? g.bankId : g.projectCode || '');
  const groups = new Map<string, Guarantee[]>();
  if (by === 'kind') GUARANTEE_KINDS.forEach((k) => groups.set(k.code, []));
  list.forEach((g) => {
    const k = keyOf(g);
    groups.set(k, [...(groups.get(k) || []), g]);
  });
  const label = (k: string, gs: Guarantee[]) =>
    by === 'kind' ? `${GUARANTEE_KINDS.findIndex((x) => x.code === k) + 1}. ${kindInfo(k as Guarantee['kind']).label}` : by === 'bank' ? bankCode(k) : k ? `${k} — ${gs[0]?.projectName || ''}` : 'Không có mã dự án (quân xanh…)';
  const calc = (gs: Guarantee[]) => {
    const open = gs.filter((g) => guaranteeActive(g, today));
    const due = open.filter((g) => guaranteeStateOf(g, today) === 'Đến hạn – chờ tất toán');
    const done = gs.filter((g) => !guaranteeActive(g, today));
    const s = (x: Guarantee[]) => x.reduce((t, g) => t + g.amount, 0);
    return { n: gs.length, open: open.length, openV: s(open), due: due.length, dueV: s(due), done: done.length, doneV: s(done) };
  };
  const rows = [...groups.entries()].map(([k, gs]) => ({ k, gs, c: calc(gs) })).filter((r) => by === 'kind' || r.gs.length);
  if (by !== 'kind') rows.sort((a, b) => b.c.openV - a.c.openV);
  const tot = calc(list);
  const H = ['Nhóm', 'Tổng số thư', 'Chưa tất toán (thư)', 'Giá trị chưa tất toán', 'Đến hạn chờ tất toán (thư)', 'Giá trị đến hạn', 'Đã tất toán (thư)', 'Giá trị đã tất toán'];
  return (
    <Panel
      title="Tổng hợp bảo lãnh"
      icon={ShieldCheck}
      noPad
      actions={
        <Segmented
          options={[
            { key: 'kind' as const, label: 'Theo loại' },
            { key: 'bank' as const, label: 'Theo ngân hàng' },
            { key: 'project' as const, label: 'Theo dự án' },
          ]}
          value={by}
          onChange={(k) => setBy(k as SumBy)}
        />
      }
      footer="Bấm 1 dòng để lọc danh sách bên dưới. Bảo lãnh đến hạn vẫn chiếm hạn mức cho tới khi tất toán. ĐVT: VNĐ."
    >
      <div className="overflow-auto">
        <table className={erp.table} data-testid="ln-bl-summary">
          <thead>
            <tr>
              {H.map((h, i) => (
                <th key={h} className={`${erp.th} border-t-0 ${i === 0 ? 'border-l-0 text-left' : 'text-right'} ${i === H.length - 1 ? 'border-r-0' : ''}`}>
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map(({ k, gs, c }) => {
              const on = picked?.by === by && picked.key === k;
              return (
                <tr key={k || '_'} className={`${erp.tr} cursor-pointer ${on ? '!bg-[#eef4fb]' : ''} ${c.n ? '' : 'text-slate-400'}`} onClick={() => onPick(by, k)} data-testid={`ln-bl-sum-${k || 'none'}`}>
                  <td className={`${erp.td} border-l-0 font-semibold`}>{label(k, gs)}</td>
                  <td className={`${erp.td} ${erp.num}`}>{c.n}</td>
                  <td className={`${erp.td} ${erp.num}`}>{c.open}</td>
                  <td className={`${erp.td} ${erp.num} font-semibold`}>{money(c.openV)}</td>
                  <td className={`${erp.td} ${erp.num} ${c.due ? 'text-rose-600 font-bold' : ''}`}>{c.due}</td>
                  <td className={`${erp.td} ${erp.num} ${c.due ? 'text-rose-600' : ''}`}>{money(c.dueV)}</td>
                  <td className={`${erp.td} ${erp.num}`}>{c.done}</td>
                  <td className={`${erp.td} ${erp.num} border-r-0`}>{money(c.doneV)}</td>
                </tr>
              );
            })}
          </tbody>
          <tfoot>
            <tr className={erp.totalRow}>
              <td className={`${erp.td} border-l-0`}>TỔNG</td>
              <td className={`${erp.td} ${erp.num}`}>{tot.n}</td>
              <td className={`${erp.td} ${erp.num}`}>{tot.open}</td>
              <td className={`${erp.td} ${erp.num}`}>{money(tot.openV)}</td>
              <td className={`${erp.td} ${erp.num}`}>{tot.due}</td>
              <td className={`${erp.td} ${erp.num}`}>{money(tot.dueV)}</td>
              <td className={`${erp.td} ${erp.num}`}>{tot.done}</td>
              <td className={`${erp.td} ${erp.num} border-r-0`}>{money(tot.doneV)}</td>
            </tr>
          </tfoot>
        </table>
      </div>
    </Panel>
  );
};

export const GuaranteeTab: React.FC<{ flash: Flash }> = ({ flash }) => {
  const st = useLoans();
  const o = useCatalogOpts();
  const today = todayIso();
  const [q, setQ] = useState('');
  const [fBank, setFBank] = useState('');
  const [fEnt, setFEnt] = useState('');
  const [fKind, setFKind] = useState('');
  const [fProj, setFProj] = useState('');
  const [fState, setFState] = useState('active');
  const [edit, setEdit] = useState<Guarantee | 'new' | null>(null);
  const [settle, setSettle] = useState<Guarantee[] | null>(null);
  const [del, setDel] = useState<Guarantee | null>(null);
  const [sel, setSel] = useState<string[]>([]);
  const live = st.guarantees.filter((g) => !g.deletedAt);
  const needle = q.trim().toLowerCase();
  const projOpts = [...new Map(live.map((g) => [g.projectCode || '__none__', g.projectCode ? `${g.projectCode} — ${g.projectName}` : 'Không có mã dự án'])).entries()]
    .sort((a, b) => a[0].localeCompare(b[0]))
    .map(([value, label]) => ({ value, label }));
  const rows = live
    .filter((g) => (!fBank || g.bankId === fBank) && (!fEnt || g.entityId === fEnt) && (!fKind || g.kind === fKind))
    .filter((g) => !fProj || (fProj === '__none__' ? !g.projectCode : g.projectCode === fProj))
    .filter((g) => !fState || (fState === 'active' ? guaranteeActive(g, today) : guaranteeStateOf(g, today) === fState))
    .filter((g) => !needle || [g.number, g.purpose, guaranteeName(g), g.projectCode, g.projectName].some((v) => (v || '').toLowerCase().includes(needle)))
    .sort((a, b) => a.to.localeCompare(b.to));
  const act = live.filter((g) => guaranteeActive(g, today));
  const g1 = act.filter((g) => kindInfo(g.kind).group === 1);
  const g2 = act.filter((g) => kindInfo(g.kind).group === 2);
  const due = act.filter((g) => guaranteeStateOf(g, today) === 'Đến hạn – chờ tất toán');
  const soon = act.filter((g) => guaranteeStateOf(g, today) === 'Sắp hết hạn');
  const sum = (gs: Guarantee[]) => gs.reduce((s, g) => s + g.amount, 0);
  const groupLabel = (g: Guarantee) => (kindInfo(g.kind).group === 1 ? 'Vay, BLTT, LC' : 'BL khác');
  const cols: GridCol<Guarantee>[] = [
    {
      key: 'sel',
      label: 'Chọn',
      fixed: true,
      align: 'center',
      thCls: 'w-8',
      td: 'text-center',
      head: () => <input type="checkbox" checked={allOn} disabled={!selectable.length} onChange={() => setSel(allOn ? [] : selectable.map((g) => g.id))} title="Chọn tất cả bảo lãnh chưa tất toán đang lọc" data-testid="ln-bl-selall" />,
      cell: (g) => guaranteeActive(g, today) && <input type="checkbox" checked={sel.includes(g.id)} onChange={() => toggle(g.id)} data-testid={`ln-bl-sel-${g.id}`} />,
    },
    {
      key: 'kind',
      label: 'Loại bảo lãnh',
      td: 'font-semibold min-w-[170px]',
      cell: (g) => (
        <>
          {guaranteeName(g)}
          {g.kind === 'KHAC' && <span className="block text-[11px] font-normal text-slate-500">Bảo lãnh khác</span>}
        </>
      ),
      filter: (g) => guaranteeName(g),
    },
    { key: 'number', label: 'Số thư', td: `${erp.code} whitespace-nowrap`, cell: (g) => g.number || <span className="font-sans text-slate-400">—</span>, filter: (g) => g.number || 'Chưa có số' },
    { key: 'bank', label: 'Ngân hàng', td: 'whitespace-nowrap', tdProps: (g) => ({ title: bankName(g.bankId) }), cell: (g) => <BankTag id={g.bankId} />, filter: (g) => bankCode(g.bankId) },
    { key: 'entity', label: 'Đơn vị', td: 'whitespace-nowrap font-semibold text-slate-700', tdProps: (g) => ({ title: entityName(g.entityId) }), cell: (g) => entityCode(g.entityId), filter: (g) => entityCode(g.entityId) },
    {
      key: 'project',
      label: 'Dự án',
      td: 'min-w-[200px]',
      cell: (g) => (
        <>
          <span className={g.projectCode ? `${erp.code} font-semibold` : 'text-[11px] px-1.5 py-px rounded-[3px] bg-slate-100 border border-slate-300 text-slate-600'}>{projLabel(g)}</span>
          {g.projectName && <span className="block text-[11.5px] text-slate-600">{g.projectName}</span>}
        </>
      ),
      filter: (g) => (g.projectCode ? `${g.projectCode} — ${g.projectName}` : 'Không có mã dự án'),
    },
    { key: 'from', label: 'Ngày phát hành', td: 'text-center whitespace-nowrap', cell: (g) => dmy(g.from), date: (g) => g.from },
    {
      key: 'to',
      label: 'Ngày hết hạn',
      td: 'text-center whitespace-nowrap',
      cell: (g) => {
        const on = guaranteeActive(g, today);
        return (
          <>
            {dmy(g.to)}
            {on && g.to >= today && <span className="block text-[11px]">{left(g.to, today)}</span>}
            {on && g.to < today && <span className="block text-[11px] text-rose-600 font-semibold">Quá hạn {daysBetween(g.to, today)} ngày</span>}
            {g.settledAt && <span className="block text-[11px] text-emerald-700">Tất toán {dmy(g.settledAt)}</span>}
          </>
        );
      },
      date: (g) => g.to,
    },
    { key: 'amount', label: 'Giá trị', align: 'right', td: `${erp.num} font-semibold`, cell: (g) => money(g.amount), foot: (rs) => money(sum(rs)) },
    { key: 'group', label: 'Nhóm hạn mức', td: 'whitespace-nowrap text-[11.5px]', cell: (g) => groupLabel(g), filter: (g) => groupLabel(g) },
    { key: 'ratio', label: 'Tỷ lệ TSBĐ', align: 'right', td: erp.num, cell: (g) => `${g.ratio || 0}%`, filter: (g) => `${g.ratio || 0}%` },
    {
      key: 'tsbd',
      label: 'TSBĐ cần có',
      align: 'right',
      td: erp.num,
      cell: (g) => (guaranteeActive(g, today) && g.ratio ? money((g.amount * g.ratio) / 100) : <span className="text-slate-300">—</span>),
      foot: (rs) => money(rs.filter((g) => guaranteeActive(g, today)).reduce((t, g) => t + (g.amount * (g.ratio || 0)) / 100, 0)),
    },
    {
      key: 'state',
      label: 'Trạng thái',
      cell: (g) => {
        const s = guaranteeStateOf(g, today);
        return <Tag cls={BL_CLS[s]}>{s}</Tag>;
      },
      filter: (g) => guaranteeStateOf(g, today),
    },
    {
      key: 'act',
      label: 'Thao tác',
      fixed: true,
      td: 'whitespace-nowrap',
      cell: (g) => {
        const on = guaranteeActive(g, today);
        const s = guaranteeStateOf(g, today);
        return (
          <span className="flex gap-1">
            {on && (
              <Btn variant={s === 'Đến hạn – chờ tất toán' ? 'success' : undefined} icon={CheckCheck} className="!h-6 !px-2 text-[11.5px]" onClick={() => setSettle([g])} data-testid={`ln-settle-${g.id}`}>
                Tất toán
              </Btn>
            )}
            {g.settledAt && (
              <Btn
                icon={Undo2}
                className="!h-6 !px-2 text-[11.5px]"
                onClick={() => {
                  loanActions.undoSettle(g.id, ACTOR);
                  flash('Đã huỷ tất toán — bảo lãnh chiếm lại hạn mức');
                }}
                data-testid={`ln-unsettle-${g.id}`}
              >
                Huỷ tất toán
              </Btn>
            )}
            <Btn icon={Pencil} className="!h-6 !px-2 text-[11.5px]" onClick={() => setEdit(g)}>
              Sửa
            </Btn>
            <Btn variant="danger" icon={Trash2} className="!h-6 !px-2 text-[11.5px]" onClick={() => setDel(g)} title="Xoá" />
          </span>
        );
      },
    },
  ];
  const grid = useGrid('guarantee', cols, rows);
  // Chỉ chọn được bảo lãnh chưa tất toán đang hiện trong danh sách đã lọc (kể cả lọc theo cột).
  const selectable = grid.rows.filter((g) => guaranteeActive(g, today));
  const picked = selectable.filter((g) => sel.includes(g.id));
  const allOn = selectable.length > 0 && picked.length === selectable.length;
  const toggle = (id: string) => setSel((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id]));
  const pickSummary = (by: SumBy, key: string) => {
    setFBank(by === 'bank' ? key : '');
    setFKind(by === 'kind' ? key : '');
    setFProj(by === 'project' ? key || '__none__' : '');
    setSel([]);
  };
  const summaryPicked = fKind ? { by: 'kind' as const, key: fKind } : fBank ? { by: 'bank' as const, key: fBank } : fProj ? { by: 'project' as const, key: fProj === '__none__' ? '' : fProj } : null;
  return (
    <>
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-2.5">
        <KpiBox label="Bảo lãnh chưa tất toán" value={ty(sum(act))} badge={`${act.length} thư`} sub="Chiếm hạn mức đến khi tất toán" onClick={() => setFState('active')} active={fState === 'active'} />
        <KpiBox label="LC (hạn mức Vay)" value={ty(sum(g1))} badge={`${g1.length}`} sub="Dùng hạn mức Vay, BLTT, LC" />
        <KpiBox label="Bảo lãnh khác" value={ty(sum(g2))} badge={`${g2.length}`} sub="Dự thầu, tạm ứng, thực hiện HĐ, bảo hành, khác" />
        <KpiBox label="Sắp hết hạn (≤ 30 ngày)" value={soon.length} tone={soon.length ? 'bad' : 'good'} sub={soon.length ? `${ty(sum(soon))} — bấm để lọc` : 'Không có'} onClick={() => setFState('Sắp hết hạn')} active={fState === 'Sắp hết hạn'} />
        <KpiBox
          label="Đến hạn – chờ tất toán"
          value={due.length}
          tone={due.length ? 'bad' : 'good'}
          sub={due.length ? `${ty(sum(due))} — bấm để lọc và tất toán` : 'Không có'}
          onClick={() => setFState('Đến hạn – chờ tất toán')}
          active={fState === 'Đến hạn – chờ tất toán'}
        />
      </div>
      <GuaranteeSummary list={live} today={today} onPick={pickSummary} picked={summaryPicked} />
      <Panel
        title="Danh sách bảo lãnh"
        icon={ShieldCheck}
        noPad
        actions={
          <span className="flex gap-1.5">
            <Btn variant="success" icon={CheckCheck} className="h-7" disabled={!picked.length} onClick={() => setSettle(picked)} data-testid="ln-bl-settle-sel">
              Tất toán đã chọn ({picked.length})
            </Btn>
            <Btn variant="primary" icon={Plus} className="h-7" onClick={() => setEdit('new')} data-testid="ln-bl-add">
              Thêm bảo lãnh
            </Btn>
          </span>
        }
        footer="LC dùng hạn mức Vay, BLTT, LC; bảo lãnh dự thầu, hoàn tiền tạm ứng, thực hiện HĐ, bảo hành và bảo lãnh khác dùng hạn mức bảo lãnh khác. Bảo lãnh chiếm hạn mức cho tới khi tất toán — đến hạn thì tick chọn từng bảo lãnh rồi bấm Tất toán (như trả nợ khế ước). Tỷ lệ TSBĐ lấy cố định từ hạn mức lúc phát hành; TSBĐ cần có = Giá trị × tỷ lệ. ĐVT: VNĐ."
      >
        <div className="flex flex-wrap items-center gap-2 px-3 py-2 border-b border-slate-200 text-[12px]">
          <SearchBox value={q} onChange={setQ} placeholder="Tìm số thư, tên, mã / tên dự án…" />
          <Filter label="Ngân hàng" value={fBank} onChange={setFBank} all="Tất cả" options={o.banks} />
          <Filter label="Đơn vị" value={fEnt} onChange={setFEnt} all="Tất cả" options={o.ents} />
          <Filter label="Loại" value={fKind} onChange={setFKind} all="Tất cả" options={GUARANTEE_KINDS.map((k, i) => ({ value: k.code, label: `${i + 1}. ${k.label}` }))} />
          <Filter label="Dự án" value={fProj} onChange={setFProj} all="Tất cả" options={projOpts} testid="ln-bl-fproj" />
          <Filter label="Trạng thái" value={fState} onChange={setFState} all="Tất cả" options={[{ value: 'active', label: 'Chưa tất toán' }, ...(Object.keys(BL_CLS) as GuaranteeState[]).map((s) => ({ value: s, label: s }))]} testid="ln-bl-fstate" />
          <span className="ml-auto text-slate-500">{grid.rows.length} thư</span>
          {grid.chooser}
        </div>
        {grid.bar}
        <div className="overflow-auto">
          <GridTable
            grid={grid}
            testid="ln-bl-table"
            rowKey={(g) => g.id}
            rowProps={(g) => ({ className: sel.includes(g.id) && guaranteeActive(g, today) ? '!bg-[#eef4fb]' : '', testid: `ln-bl-row-${g.id}` })}
            empty="Không có bảo lãnh phù hợp."
            footLabel={(rs) => `TỔNG (${rs.length} thư)`}
          />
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
      {settle && (
        <SettleModal
          list={settle}
          onClose={() => setSettle(null)}
          onSaved={(m) => {
            setSettle(null);
            setSel([]);
            flash(m);
          }}
        />
      )}
      {del && (
        <DeleteModal
          title="Xoá bảo lãnh"
          text={<>Xoá {guaranteeName(del)} {del.number || ''} · {money(del.amount)} VNĐ (nhập sai). Bảo lãnh đến hạn / ngân hàng trả thư thì dùng Tất toán, không xoá.</>}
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
  const ASSET_CLS = (s: string) => (s === 'Đang thế chấp' ? 'bg-sky-50 text-sky-800 border-sky-300' : s === 'Dự kiến' ? 'bg-amber-50 text-amber-800 border-amber-300' : 'bg-slate-100 text-slate-500 border-slate-300');
  const allocEnts = (a: Asset) => [...new Set(a.allocations.map((x) => x.entityId).filter(Boolean))];
  // Thứ tự cột theo anh Nam 16/12/2026: Ngân hàng, Chi nhánh, Đơn vị, Tài sản, Loại, Chủ sở hữu, Giá trị định giá, Tỷ lệ, Giá trị TSBĐ,
  // Ngày nhận, Ngày đến hạn, Lãi suất, Phân bổ, Trạng thái, Thao tác.
  const cols: GridCol<Asset>[] = [
    { key: 'bank', label: 'Ngân hàng', td: 'whitespace-nowrap', tdProps: (a) => ({ title: bankName(a.bankId) }), cell: (a) => <BankTag id={a.bankId} />, filter: (a) => bankCode(a.bankId) },
    { key: 'branch', label: 'Chi nhánh', td: 'min-w-[110px]', cell: (a) => (a.branch ? a.branch : <span className="text-slate-400 text-[11.5px]">Chưa nhập</span>), filter: (a) => a.branch || 'Chưa nhập' },
    {
      key: 'entity',
      label: 'Đơn vị',
      td: 'whitespace-nowrap font-semibold text-slate-700',
      tdProps: (a) => ({ title: allocEnts(a).map((e) => entityName(e)).join(', ') }),
      cell: (a) => allocEnts(a).map((e) => entityCode(e)).join(', ') || <span className="text-slate-300 font-normal">—</span>,
      filter: (a) => allocEnts(a).map((e) => entityCode(e)),
    },
    {
      key: 'name',
      label: 'Tài sản',
      td: 'min-w-[200px] font-semibold',
      cell: (a) => (
        <>
          {a.name}
          {a.purpose && <span className="block text-[11px] font-normal text-slate-500">{a.purpose}</span>}
        </>
      ),
      filter: (a) => a.name,
    },
    { key: 'type', label: 'Loại tài sản', td: 'whitespace-nowrap', cell: (a) => a.type, filter: (a) => a.type },
    { key: 'owner', label: 'Chủ sở hữu', td: 'min-w-[130px]', cell: (a) => a.owner, filter: (a) => a.owner },
    { key: 'value', label: 'Giá trị định giá', align: 'right', td: erp.num, cell: (a) => money(a.value), foot: (rs) => money(rs.reduce((s, a) => s + a.value, 0)) },
    { key: 'ratio', label: 'Tỷ lệ', align: 'right', td: erp.num, cell: (a) => `${a.ratio}%`, filter: (a) => `${a.ratio}%` },
    { key: 'credit', label: 'Giá trị TSBĐ', align: 'right', td: `${erp.num} font-semibold`, cell: (a) => money(assetCredit(a)), foot: (rs) => money(rs.reduce((s, a) => s + assetCredit(a), 0)) },
    { key: 'received', label: 'Ngày nhận', td: 'text-center whitespace-nowrap', cell: (a) => dmy(a.receivedDate) || <span className="text-slate-300">—</span>, date: (a) => a.receivedDate },
    {
      key: 'maturity',
      label: 'Ngày đến hạn',
      td: 'text-center whitespace-nowrap',
      cell: (a) =>
        a.maturityDate ? (
          <>
            {dmy(a.maturityDate)}
            <span className="block text-[11px]">{left(a.maturityDate, today)}</span>
          </>
        ) : (
          <span className="text-slate-300">—</span>
        ),
      date: (a) => a.maturityDate,
    },
    { key: 'rate', label: 'Lãi suất', align: 'right', td: erp.num, cell: (a) => (a.rate ? `${a.rate}%` : <span className="text-slate-300">—</span>), filter: (a) => (a.rate ? `${a.rate}%` : '') },
    {
      key: 'alloc',
      label: 'Phân bổ',
      td: 'min-w-[190px]',
      cell: (a) =>
        a.allocations.map((x) => (
          <span key={x.id} className="block text-[11.5px] tabular-nums">
            <b>{entityCode(x.entityId)}</b> {allocPct(a, x)}% · {money(allocAmount(a, x))}
            <span className="text-slate-400"> ({x.mode === 'pct' ? 'theo %' : 'theo giá trị'})</span>
          </span>
        )),
    },
    { key: 'status', label: 'Trạng thái', cell: (a) => <Tag cls={ASSET_CLS(a.status)}>{a.status}</Tag>, filter: (a) => a.status },
    {
      key: 'act',
      label: 'Thao tác',
      fixed: true,
      td: 'whitespace-nowrap',
      cell: (a) => (
        <span className="flex gap-1">
          <Btn icon={Pencil} className="!h-6 !px-2 text-[11.5px]" onClick={() => setEdit(a)} data-testid={`ln-asset-edit-${a.id}`}>
            Sửa
          </Btn>
          <Btn variant="danger" icon={Trash2} className="!h-6 !px-2 text-[11.5px]" onClick={() => setDel(a)} title="Xoá" />
        </span>
      ),
    },
  ];
  const grid = useGrid('asset', cols, rows);

  // Tổng hợp theo cặp ngân hàng × đơn vị (thay sheet VCB-AQT, VCB-SND)
  const pairs = useMemo(() => {
    const keys = new Map<string, { bankId: string; entityId: string }>();
    st.assets.filter((a) => !a.deletedAt && a.status === 'Đang thế chấp').forEach((a) => a.allocations.forEach((x) => keys.set(`${a.bankId}|${x.entityId}`, { bankId: a.bankId, entityId: x.entityId })));
    st.lines.filter((c) => isCurrentLine(st.lines, c) && (c.ratioLoan || c.ratioBltu || c.ratioBldt || c.ratioBlthhd || c.ratioBlbh || c.ratioBlOther)).forEach((c) => keys.set(`${c.bankId}|${c.entityId}`, { bankId: c.bankId, entityId: c.entityId }));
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
        <KpiBox label="Tài sản đến hạn ≤ 30 ngày" value={maturing.length} tone={maturing.length ? 'bad' : 'good'} sub={maturing.length ? 'Cần tái tục hoặc thay tài sản' : 'Không có'} />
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
          <span className="ml-auto text-slate-500">{grid.rows.length} tài sản</span>
          {grid.chooser}
        </div>
        {grid.bar}
        <div className="overflow-auto">
          <GridTable grid={grid} testid="ln-asset-table" rowKey={(a) => a.id} rowProps={(a) => ({ testid: `ln-asset-row-${a.id}` })} empty="Chưa có tài sản." footLabel={(rs) => `TỔNG (${rs.length} tài sản)`} />
        </div>
      </Panel>
      <Panel title="Tổng hợp tài sản đảm bảo theo ngân hàng – đơn vị" icon={Gem} noPad footer="TSBĐ cần có = Σ dư nợ vay, bảo lãnh đang hiệu lực × tỷ lệ TSBĐ từng loại trên hợp đồng hạn mức. Còn lại âm = thiếu tài sản, cần bổ sung.">
        <div className="overflow-auto">
          <table className={erp.table} data-testid="ln-asset-pairs">
            <thead>
              <tr>
                {['Ngân hàng', 'Đơn vị', 'Hạn mức', 'Tỷ lệ TSBĐ Vay / BL khác', 'TSBĐ đã phân bổ', 'TSBĐ cần có', 'Còn lại', 'Đánh giá'].map((h, i) => (
                  <th key={h} className={`${erp.th} border-t-0 ${i === 0 ? 'border-l-0' : ''} ${i === 7 ? 'border-r-0' : ''} ${i >= 4 && i <= 6 ? 'text-right' : 'text-left'}`}>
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
                    <BankEntTds bankId={p.bankId} entityId={p.entityId} first />
                    <td className={`${erp.td} whitespace-nowrap`}>{p.line ? `${p.line.number || 'Chưa nhập số HĐ'} · ${lineStateOf(p.line)}` : <span className="text-rose-600">Chưa có hạn mức</span>}</td>
                    <td className={`${erp.td} whitespace-nowrap`}>{p.line ? `${p.line.ratioLoan}% / ${Math.max(p.line.ratioBltu, p.line.ratioBldt, p.line.ratioBlthhd, p.line.ratioBlbh, p.line.ratioBlOther || 0)}%` : '—'}</td>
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
type EvKind = 'Khế ước đến hạn' | 'Trả lãi' | 'Bảo lãnh đến hạn' | 'Hạn mức hết hạn' | 'Tài sản đến hạn';
const EV_CLS: Record<EvKind, string> = {
  'Khế ước đến hạn': 'bg-rose-50 text-rose-700 border-rose-300',
  'Trả lãi': 'bg-sky-50 text-sky-800 border-sky-300',
  'Bảo lãnh đến hạn': 'bg-violet-50 text-violet-700 border-violet-300',
  'Hạn mức hết hạn': 'bg-amber-50 text-amber-800 border-amber-300',
  'Tài sản đến hạn': 'bg-emerald-50 text-emerald-700 border-emerald-300',
};
interface Ev {
  date: string;
  kind: EvKind;
  bankId: string;
  entityId: string;
  title: string;
  amount: number | null;
  /** Khoá riêng (vd khế ước + kỳ lãi) khi nội dung có thể trùng. */
  id?: string;
}
export const ScheduleTab: React.FC = () => {
  const st = useLoans();
  const today = todayIso();
  const [range, setRange] = useState('60');
  const [view, setView] = useState<'day' | 'month'>('day');
  const [fKind, setFKind] = useState('');
  const [fEnt, setFEnt] = useState('');
  const o = useCatalogOpts();
  // Khoảng: số ngày tới, hoặc chọn nhanh Tuần này / Tháng này / 3 – 6 tháng tới / Năm nay / Năm sau (chỉ lấy từ hôm nay trở đi).
  const preset = DATE_PRESETS.find((p) => p.key === range);
  const pr = preset ? presetRange(preset.key, today) : null;
  const start = pr && pr.from > today ? pr.from : today;
  const end = pr
    ? pr.to
    : range === 'all'
      ? '9999-12-31'
      : (() => {
          const d = new Date(`${today}T00:00:00`);
          d.setDate(d.getDate() + Number(range));
          return d.toISOString().slice(0, 10);
        })();
  const events = useMemo(() => {
    const out: Ev[] = [];
    const openLoans = st.loans.filter((l) => !l.deletedAt && outstanding(l) > 0);
    openLoans.forEach((l) => out.push({ id: `due-${l.id}`, date: l.dueDate, kind: 'Khế ước đến hạn', bankId: l.bankId, entityId: l.entityId, title: `Khế ước ${l.number || '(chưa có số)'} — trả hết dư nợ · giải ngân ${dmy(l.disburseDate)}`, amount: outstanding(l) }));
    // Trả lãi theo từng khế ước: mỗi kỳ chưa trả (đến hạn / kỳ hiện tại / dự kiến) là 1 mục; kỳ đã qua chưa trả ⇒ quá hạn (đầu bảng)
    st.loans
      .filter((l) => !l.deletedAt)
      .forEach((l) =>
        interestSchedule(l, today)
          .filter((p) => !p.paid)
          .forEach((p) =>
            out.push({
              id: `int-${l.id}-${p.no}`,
              date: p.to,
              kind: 'Trả lãi',
              bankId: l.bankId,
              entityId: l.entityId,
              title: `Khế ước ${l.number || '(chưa có số)'} — lãi kỳ ${p.no} (${dmy(p.from)} – ${dmy(p.to)}, ${[...new Set(p.segments.map((x) => x.rate))].join(' → ')}%)${p.projected ? ' · dự kiến' : ''}`,
              amount: p.interest,
            }),
          ),
      );
    st.guarantees.filter((g) => !g.deletedAt && guaranteeActive(g, today)).forEach((g) => out.push({ date: g.to, kind: 'Bảo lãnh đến hạn', bankId: g.bankId, entityId: g.entityId, title: `${guaranteeName(g)} ${g.number || ''} — ${g.projectCode ? `${g.projectCode} ${g.projectName}` : `Không có mã dự án${g.projectName ? ` · ${g.projectName}` : ''}`} — chờ tất toán`, amount: g.amount }));
    st.lines.filter((c) => c.to && isCurrentLine(st.lines, c)).forEach((c) => out.push({ date: c.to, kind: 'Hạn mức hết hạn', bankId: c.bankId, entityId: c.entityId, title: `Hạn mức ${c.number || '(chưa nhập số HĐ)'} — cần xin cấp lại, hết hạn sẽ không vay / bảo lãnh mới được`, amount: Math.max(c.limitLoan, c.limitBl) }));
    st.assets.filter((a) => !a.deletedAt && a.status === 'Đang thế chấp' && a.maturityDate).forEach((a) => out.push({ date: a.maturityDate, kind: 'Tài sản đến hạn', bankId: a.bankId, entityId: a.allocations[0]?.entityId || '', title: `${a.name} (${a.owner})`, amount: assetCredit(a) }));
    return out.sort((a, b) => a.date.localeCompare(b.date) || a.kind.localeCompare(b.kind));
  }, [st, today]);
  const overdue = events.filter((e) => e.date < today && (e.kind === 'Khế ước đến hạn' || e.kind === 'Bảo lãnh đến hạn' || e.kind === 'Trả lãi') && (!fKind || e.kind === fKind) && (!fEnt || e.entityId === fEnt));
  const rows = events.filter((e) => e.date >= start && e.date <= end && (!fKind || e.kind === fKind) && (!fEnt || e.entityId === fEnt));
  const evKey = (e: Ev) => e.id || `${e.date}|${e.kind}|${e.bankId}|${e.entityId}|${e.title}`;
  const cols: GridCol<Ev>[] = [
    {
      key: 'date',
      label: 'Ngày',
      td: (e) => `whitespace-nowrap ${e.date < today ? 'font-semibold text-rose-700' : firstOfDate.has(evKey(e)) ? 'font-semibold' : 'text-slate-300'}`,
      cell: (e) => dmy(e.date),
      date: (e) => e.date,
    },
    { key: 'left', label: 'Còn', td: 'whitespace-nowrap', cell: (e) => left(e.date, today) },
    { key: 'kind', label: 'Loại', cell: (e) => <Tag cls={EV_CLS[e.kind]}>{e.kind}</Tag>, filter: (e) => e.kind },
    { key: 'bank', label: 'Ngân hàng', td: 'whitespace-nowrap', tdProps: (e) => ({ title: bankName(e.bankId) }), cell: (e) => <BankTag id={e.bankId} />, filter: (e) => bankCode(e.bankId) },
    { key: 'entity', label: 'Đơn vị', td: 'whitespace-nowrap font-semibold text-slate-700', tdProps: (e) => ({ title: e.entityId ? entityName(e.entityId) : '' }), cell: (e) => (e.entityId ? entityCode(e.entityId) : <span className="text-slate-300 font-normal">—</span>), filter: (e) => (e.entityId ? entityCode(e.entityId) : '') },
    { key: 'title', label: 'Nội dung', td: 'min-w-[260px]', cell: (e) => e.title },
    {
      key: 'amount',
      label: 'Số tiền',
      align: 'right',
      td: (e) => `${erp.num} ${e.date < today ? 'font-semibold text-rose-700' : ''}`,
      cell: (e) => (e.amount === null ? <span className="text-slate-300">—</span> : money(e.amount)),
    },
  ];
  const grid = useGrid('schedule', cols, [...overdue, ...rows]);
  const overdueF = grid.rows.filter((e) => e.date < today);
  const restF = grid.rows.filter((e) => e.date >= today);
  const firstOfDate = new Set<string>();
  restF.forEach((e, i) => (i === 0 || restF[i - 1].date !== e.date) && firstOfDate.add(evKey(e)));
  const byMonth = useMemo(() => {
    const m = new Map<string, Record<string, { n: number; amt: number }>>();
    restF.forEach((e) => {
      const k = e.date.slice(0, 7);
      const rec = m.get(k) || {};
      const x = rec[e.kind] || { n: 0, amt: 0 };
      rec[e.kind] = { n: x.n + 1, amt: x.amt + (e.amount || 0) };
      m.set(k, rec);
    });
    return [...m.entries()];
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [grid.rows]);
  const kinds = Object.keys(EV_CLS) as EvKind[];
  return (
    <>
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5">
        <KpiBox label="Quá hạn chưa xử lý" value={overdue.length} tone={overdue.length ? 'bad' : 'good'} sub={overdue.length ? ty(overdue.reduce((s, e) => s + (e.amount || 0), 0)) : "Khế ước, lãi chưa trả, bảo lãnh chưa tất toán"} />
        <KpiBox label="Khế ước đến hạn 7 ngày tới" value={events.filter((e) => e.kind === 'Khế ước đến hạn' && e.date >= today && daysBetween(today, e.date) <= 7).length} sub={ty(events.filter((e) => e.kind === 'Khế ước đến hạn' && e.date >= today && daysBetween(today, e.date) <= 7).reduce((s, e) => s + (e.amount || 0), 0))} tone="bad" />
        <KpiBox label="Khế ước đến hạn trong tháng" value={events.filter((e) => e.kind === 'Khế ước đến hạn' && e.date >= today && e.date.startsWith(today.slice(0, 7))).length} sub={ty(events.filter((e) => e.kind === 'Khế ước đến hạn' && e.date >= today && e.date.startsWith(today.slice(0, 7))).reduce((s, e) => s + (e.amount || 0), 0))} />
        <KpiBox label="Hạn mức hết hạn ≤ 60 ngày" value={events.filter((e) => e.kind === 'Hạn mức hết hạn' && e.date >= today && daysBetween(today, e.date) <= 60).length} sub="Chuẩn bị hồ sơ cấp lại" />
      </div>
      <Panel title="Lịch đến hạn" icon={CalendarClock} noPad footer="Gồm: khế ước đến hạn (trả hết dư nợ), trả lãi theo từng khế ước (kỳ 25 → 25 hoặc ngày tất toán; lãi kỳ chưa kết thúc là dự kiến; kỳ đã qua chưa ghi trả lãi hiện đỏ ở đầu bảng), bảo lãnh đến hạn (chờ tất toán ở tab Bảo lãnh / LC; quá hạn chưa tất toán hiện đỏ ở đầu bảng), hợp đồng hạn mức hết hạn, tài sản thế chấp đến hạn (sổ tiết kiệm đáo hạn…). Dashboard làm sau khi bảng chuẩn hoá. ĐVT: VNĐ.">
        <div className="flex flex-wrap items-center gap-2 px-3 py-2 border-b border-slate-200 text-[12px]">
          <Segmented options={[{ key: 'day' as const, label: 'Theo ngày' }, { key: 'month' as const, label: 'Theo tháng' }]} value={view} onChange={(k) => setView(k as "day" | "month")} />
          <Filter label="Khoảng" value={range} onChange={(v) => setRange(v || 'all')} all="Tất cả sắp tới" options={[...DATE_PRESETS.map((p) => ({ value: p.key, label: p.label })), { value: '7', label: '7 ngày tới' }, { value: '30', label: '30 ngày tới' }, { value: '60', label: '60 ngày tới' }, { value: '90', label: '90 ngày tới' }]} testid="ln-sch-range" />
          <Filter label="Loại" value={fKind} onChange={setFKind} all="Tất cả" options={kinds.map((k) => ({ value: k, label: k }))} />
          <Filter label="Đơn vị" value={fEnt} onChange={setFEnt} all="Tất cả" options={o.ents} />
          <span className="ml-auto text-slate-500">{restF.length} mục</span>
          {view === 'day' && grid.chooser}
        </div>
        {grid.bar}
        {view === 'day' ? (
          <div className="overflow-auto">
            <GridTable
              grid={grid}
              testid="ln-sch-table"
              rows={restF}
              pinned={overdueF}
              initialSize={20}
              rowKey={evKey}
              rowProps={(e) => ({ className: e.date < today ? '!bg-rose-50/70' : '' })}
              empty="Không có khoản nào đến hạn trong khoảng đã chọn."
            />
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
                            <span className="block text-[11px] text-slate-500">{money(rec[k].amt)}</span>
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
