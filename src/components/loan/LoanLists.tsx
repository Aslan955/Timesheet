/**
 * Các tab danh sách của màn Khế ước vay: Khế ước vay · Bảo lãnh / LC (tất toán) · Tài sản đảm bảo · Lịch đến hạn.
 */
import React, { useMemo, useState } from 'react';
import { CalendarClock, CheckCheck, FileSignature, Gem, HandCoins, History, Pencil, Plus, Search, ShieldCheck, Trash2, Undo2 } from 'lucide-react';
import { Btn, KpiBox, Panel, Segmented, Tag, erp } from '../erp/Erp';
import { PagedRows } from '../erp/Paging';
import { GridCol, GridTable, useGrid } from './LoanGrid';
import { openInterestTab } from './LoanInterest';
import { ScheduleCharts } from './LoanScheduleCharts';
import { DATE_PRESETS, presetRange } from '../erp/DateRangeFilter';
import {
  Allocation,
  Asset,
  CreditLine,
  GUARANTEE_KINDS,
  Guarantee,
  GuaranteeState,
  Loan,
  LoanState2,
  Repayment,
  allocAmount,
  allocPct,
  assetCredit,
  bankCode,
  bankName,
  daysBetween,
  dmy,
  entityCode,
  entityName,
  carrierLine,
  guaranteeActive,
  guaranteeName,
  guaranteeStateOf,
  interestSchedule,
  interestSummary,
  rateAt,
  lineFor,
  lineStateOf,
  isCurrentLine,
  loanActions,
  loanStateOf,
  money,
  outstanding,
  outstandingAll,
  principalPaid,
  ratioLineFor,
  ratioOf,
  r2,
  todayIso,
  ty,
  useLoans,
  usageOf,
} from '../../business/loanStore';
import { ACTOR, AssetModal, DeleteModal, Filter, GuaranteeModal, LoanModal, Modal, RepayModal, SettleModal, type Flash } from './LoanForms';
import { FormulaNote } from './FormulaNote';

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
    <td className={`${erp.td} text-center whitespace-nowrap ${first ? 'border-l-0' : ''}`} title={bankName(bankId)}>
      <BankTag id={bankId} />
    </td>
    <td className={`${erp.td} text-center whitespace-nowrap font-semibold text-slate-700`} title={entityId ? entityName(entityId) : ''}>
      {entityId ? entityCode(entityId) : <span className="text-slate-300 font-normal">—</span>}
    </td>
  </>
);
/** Mã ngân hàng — cùng màu, kiểu chữ với mã đơn vị (anh Nam 16/12/2026). */
const BankTag: React.FC<{ id: string }> = ({ id }) => <span className="font-semibold text-slate-700">{bankCode(id)}</span>;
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
  const [delRep, setDelRep] = useState<Repayment | null>(null);
  // Hợp đồng đang áp dụng HÔM NAY (Q-121, ASM-114); không có ⇒ hợp đồng hết hạn gần nhất, chưa từng có ⇒ tỷ lệ 0
  const line = carrierLine(st.lines, l.bankId, l.entityId);
  const lineState = line ? lineStateOf(line) : undefined;
  const ratio = ratioOf(ratioLineFor(st.lines, l.bankId, l.entityId), 'V');
  const today = todayIso();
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
          {outstandingAll(l) > 0 && (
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
          <span className="text-slate-500">Hạn mức:</span>{' '}
          {line ? (
            <>
              <b>{line.number || '(chưa nhập số HĐ)'}</b>
              {lineState !== 'Còn hiệu lực' && <span className={lineState === 'Sắp hết hạn' ? 'text-amber-700' : 'text-rose-700'}> · {lineState}</span>}
            </>
          ) : (
            <b className="text-rose-700">Chưa có hợp đồng hạn mức</b>
          )}{' '}
          · tỷ lệ TSBĐ {ratio}%
        </p>
        <p>
          <span className="text-slate-500">TSBĐ cần có (theo dư nợ):</span> <b className="tabular-nums">{money((rest * ratio) / 100)}</b>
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
                  <td className={`${erp.td} text-center`}>
                    {dmy(p.date)}
                    {p.date > today && (
                      <span className="block text-[11px] text-amber-700" title="Chưa trừ vào dư nợ cho tới ngày trả">
                        chưa tới ngày
                      </span>
                    )}
                  </td>
                  <td className={`${erp.td} ${erp.num} text-emerald-700 font-semibold`}>{money(p.amount)}</td>
                  <td className={`${erp.td} ${erp.num}`}>{money(cum)}</td>
                  <td className={`${erp.td} ${erp.num}`}>{money(Math.max(0, l.amount - cum))}</td>
                  <td className={erp.td}>{p.note}</td>
                  <td className={`${erp.td} text-center`}>
                    <button
                      type="button"
                      className="p-1 text-slate-400 hover:text-rose-600 cursor-pointer"
                      title="Xoá lần trả"
                      onClick={() => setDelRep(p)}
                      data-testid={`ln-repay-del-${p.id}`}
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
      {(() => {
        // Lãi vay quản lý ở tab riêng "Lãi vay" (anh Nam 16/12/2026) — ở đây chỉ tóm tắt
        const sm = interestSummary(l);
        return (
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 bg-[#f7f9fc] border border-slate-200 rounded-[3px] px-3 py-2 text-[12px]" data-testid="ln-detail-interest">
            <span className="font-bold text-[#1e3a5f]">Lãi vay</span>
            <span>
              Tổng lãi <b className="tabular-nums">{money(sm.total)}</b>
            </span>
            <span>
              Đã trả <b className="tabular-nums text-emerald-700">{money(sm.paid)}</b>
            </span>
            <span>
              Đến hạn chưa trả <b className={`tabular-nums ${sm.dueUnpaid ? 'text-rose-700' : ''}`}>{money(sm.dueUnpaid)}</b>
            </span>
            {sm.next && (
              <span>
                Kỳ tới <b className="tabular-nums">{money(sm.next.interest)}</b> trả {dmy(sm.next.to)}
              </span>
            )}
            <Btn
              className="!h-6 !px-2 text-[11.5px] ml-auto"
              onClick={() => {
                onClose();
                openInterestTab(l.id);
              }}
              data-testid="ln-detail-open-int"
            >
              Xem ở tab Lãi vay
            </Btn>
          </div>
        );
      })()}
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
      {delRep && (
        <DeleteModal
          title="Xoá lần trả gốc"
          text={
            <>
              Xoá lần trả gốc <b>{money(delRep.amount)}</b> VNĐ ngày {dmy(delRep.date)} của khế ước {l.number || '(chưa có số)'}. Dư nợ tăng lại, lãi các kỳ từ ngày này được tính lại.
            </>
          }
          onClose={() => setDelRep(null)}
          onOk={(reason) => {
            if (loanActions.removeRepayment(l.id, delRep.id, reason, ACTOR)) flash('Đã xoá lần trả gốc');
            setDelRep(null);
          }}
        />
      )}
      {del && (
        <DeleteModal
          title="Xoá khế ước"
          text={<>Xoá khế ước {l.number || '(chưa có số)'} · {money(l.amount)} VNĐ. Khế ước bị ẩn, không còn tính vào hạn mức; lịch sử vẫn lưu.</>}
          onClose={() => setDel(false)}
          onOk={(reason) => {
            const ok = loanActions.removeLoan(l.id, reason, ACTOR);
            setDel(false);
            onClose();
            if (ok) flash('Đã xoá khế ước');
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

  const sumO = (ls: Loan[]) => ls.reduce((s, l) => s + outstanding(l), 0);
  const cols: GridCol<Loan>[] = [
    { key: 'number', label: 'Số khế ước', td: `${erp.code} whitespace-nowrap`, cell: (l) => l.number || <span className="font-sans text-slate-400">Chưa có số</span>, filter: (l) => l.number || 'Chưa có số' },
    { key: 'bank', label: 'Ngân hàng', align: 'center', td: 'text-center whitespace-nowrap', tdProps: (l) => ({ title: bankName(l.bankId) }), cell: (l) => <BankTag id={l.bankId} />, filter: (l) => bankCode(l.bankId) },
    { key: 'entity', label: 'Đơn vị', align: 'center', td: 'text-center whitespace-nowrap font-semibold text-slate-700', tdProps: (l) => ({ title: entityName(l.entityId) }), cell: (l) => entityCode(l.entityId), filter: (l) => entityCode(l.entityId) },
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
    { key: 'rate', label: 'Lãi suất', align: 'right', td: erp.num, cell: (l) => `${rateAt(l, today)}%`, filter: (l) => `${rateAt(l, today)}%` },
    { key: 'amount', label: 'Giá trị vay', align: 'right', td: erp.num, cell: (l) => money(l.amount), foot: (rs) => money(rs.reduce((s, l) => s + l.amount, 0)) },
    { key: 'paid', label: 'Đã trả gốc', align: 'right', td: `${erp.num} text-emerald-700`, cell: (l) => money(principalPaid(l)), foot: (rs) => money(rs.reduce((s, l) => s + principalPaid(l), 0)) },
    { key: 'rest', label: 'Dư nợ', align: 'right', td: (l) => `${erp.num} font-semibold ${outstanding(l) ? 'text-rose-700' : 'text-slate-400'}`, cell: (l) => money(outstanding(l)), foot: (rs) => money(sumO(rs)) },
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
      key: 'act',
      label: 'Thao tác',
      fixed: true,
      td: 'whitespace-nowrap',
      tdProps: () => ({ onClick: (e) => e.stopPropagation() }),
      cell: (l) => (
        <span className="flex gap-1">
          {outstandingAll(l) > 0 && (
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
      <Panel
        title="Khế ước nhận nợ"
        icon={FileSignature}
        noPad
        actions={
          <Btn variant="primary" icon={Plus} className="h-7" onClick={() => setEdit('new')} data-testid="ln-loan-add">
            Thêm khế ước
          </Btn>
        }
        footer={
          <FormulaNote
            testid="ln-loan-formula"
            items={[
              { col: 'Số khế ước, Ngân hàng, Đơn vị, Mục đích, Ngày giải ngân, Lãi suất, Giá trị vay', f: 'nhập trong popup Thêm khế ước' },
              { col: 'Ngày đến hạn', f: 'nhập, mặc định Ngày giải ngân + 6 tháng (tối đa 6 tháng); dòng dưới = số ngày còn lại' },
              { col: 'Giá trị vay', f: 'không vượt Được dùng tối đa = min(Còn theo hạn mức; Còn được vay theo TSBĐ) phần Vay, BLTT, LC, tính tại Ngày giải ngân', src: 'tab Hạn mức tín dụng' },
              { col: 'Lãi suất', f: 'lãi suất đang áp dụng hôm nay (chưa đổi thì là lãi suất ban đầu)', src: 'tab Lãi vay › bảng Đổi lãi suất' },
              { col: 'Đã trả gốc', f: 'Σ các lần Trả gốc của khế ước có ngày trả tới hôm nay' },
              { col: 'Dư nợ', f: 'Giá trị vay − Đã trả gốc; cộng vào Đã sử dụng › Vay, BLTT, LC ở tab Hạn mức tín dụng' },
              { col: 'Lãi kỳ này', f: 'Lãi kỳ của kỳ đang chạy (hoặc kỳ kế tiếp) · "trả dd/mm" = Ngày trả lãi', src: 'tab Lãi vay' },
              { col: 'Trạng thái', f: 'Đã tất toán (Dư nợ = 0) · Quá hạn (qua Ngày đến hạn) · Sắp đến hạn (còn ≤ 7 ngày) · Đang vay' },
            ]}
            note="Thao tác: bấm 1 dòng xem chi tiết, Trả gốc, lịch sử. Kỳ hạn tối đa 6 tháng; đến hạn phải trả hết 100% dư nợ."
          />
        }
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
  const [unsettle, setUnsettle] = useState<Guarantee | null>(null);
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

  const sum = (gs: Guarantee[]) => gs.reduce((s, g) => s + g.amount, 0);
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
    { key: 'bank', label: 'Ngân hàng', align: 'center', td: 'text-center whitespace-nowrap', tdProps: (g) => ({ title: bankName(g.bankId) }), cell: (g) => <BankTag id={g.bankId} />, filter: (g) => bankCode(g.bankId) },
    { key: 'entity', label: 'Đơn vị', align: 'center', td: 'text-center whitespace-nowrap font-semibold text-slate-700', tdProps: (g) => ({ title: entityName(g.entityId) }), cell: (g) => entityCode(g.entityId), filter: (g) => entityCode(g.entityId) },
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
                onClick={() => setUnsettle(g)}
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
  return (
    <>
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
        footer={
          <FormulaNote
            testid="ln-bl-formula"
            items={[
              { col: 'Loại bảo lãnh, Số thư, Ngân hàng, Đơn vị, Ngày phát hành, Ngày hết hạn, Giá trị', f: 'nhập trong popup Thêm bảo lãnh' },
              { col: 'Dự án', f: 'chọn mã dự án (hoặc "Không có mã dự án", vd làm quân xanh)', src: 'Danh sách dự án' },
              { col: 'Giá trị', f: 'không vượt Được dùng tối đa của nhóm (BLTT, LC: Vay, BLTT, LC · loại khác: BL khác), tính tại Ngày phát hành, phần TSBĐ chia cho tỷ lệ của chính loại đó', src: 'tab Hạn mức tín dụng' },
              { col: 'Tỷ lệ TSBĐ (lưu cùng bảo lãnh)', f: 'Tỷ lệ của loại đó trên hợp đồng hạn mức lúc phát hành — cố định, đổi hạn mức sau không ảnh hưởng', src: 'tab Hạn mức tín dụng' },
              { col: 'Ngày hết hạn (dòng dưới)', f: 'còn n ngày · Quá hạn n ngày (chưa tất toán) · Tất toán dd/mm' },
              { col: 'Đi đâu', f: 'Giá trị chưa tất toán cộng vào Đã sử dụng (BLTT, LC ⇒ Vay, BLTT, LC; loại khác ⇒ BL khác) và Giá trị × Tỷ lệ TSBĐ cộng vào TSBĐ cần có', src: 'tab Hạn mức tín dụng' },
            ]}
            note="Thao tác: bảo lãnh chiếm hạn mức đến khi tất toán (quá ngày hết hạn vẫn tính) — tick chọn từng bảo lãnh rồi bấm Tất toán."
          />
        }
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
            if (loanActions.removeGuarantee(del.id, reason, ACTOR)) flash('Đã xoá bảo lãnh');
            setDel(null);
          }}
        />
      )}
      {unsettle && (
        <DeleteModal
          title="Huỷ tất toán"
          ok="Huỷ tất toán"
          close="Đóng"
          reasonLabel="Lý do huỷ tất toán"
          text={
            <>
              {guaranteeName(unsettle)} {unsettle.number || '(chưa có số)'} · <b>{money(unsettle.amount)}</b> VNĐ, đã ghi tất toán ngày {dmy(unsettle.settledAt)}. Huỷ ⇒ bảo lãnh chiếm lại hạn mức và tính lại TSBĐ cần có.
            </>
          }
          onClose={() => setUnsettle(null)}
          onOk={(reason) => {
            if (loanActions.undoSettle(unsettle.id, reason, ACTOR)) flash('Đã huỷ tất toán — bảo lãnh chiếm lại hạn mức');
            setUnsettle(null);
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

  const ASSET_CLS = (s: string) => (s === 'Đang thế chấp' ? 'bg-sky-50 text-sky-800 border-sky-300' : s === 'Dự kiến' ? 'bg-amber-50 text-amber-800 border-amber-300' : 'bg-slate-100 text-slate-500 border-slate-300');
  // 1 tài sản thế chấp cho nhiều đơn vị ⇒ mỗi đơn vị 1 dòng; Ngân hàng, Chi nhánh, Tài sản, Thao tác gộp dọc (anh Nam 16/12/2026).
  // Giá trị định giá, Giá trị TSBĐ ở từng dòng = phần phân bổ cho đơn vị đó (dòng TỔNG không đếm trùng).
  type ARow = { a: Asset; x: Allocation | null; k: number };
  const arows: ARow[] = rows.flatMap((a) => (a.allocations.length ? a.allocations.map((x, k) => ({ a, x, k })) : [{ a, x: null, k: 0 }]));
  const pctOf = (r: ARow) => (r.x ? allocPct(r.a, r.x) : 0);
  const valueOf = (r: ARow) => (r.x ? (r.a.value * pctOf(r)) / 100 : r.a.value);
  const creditOf = (r: ARow) => (r.x ? allocAmount(r.a, r.x) : assetCredit(r.a));
  // Thứ tự cột theo anh Nam 16/12/2026: Ngân hàng, Chi nhánh, Đơn vị, Tài sản, Loại, Chủ sở hữu, Giá trị định giá, Tỷ lệ, Giá trị TSBĐ,
  // Ngày nhận, Ngày đến hạn, Lãi suất, Phân bổ, Trạng thái, Thao tác.
  const cols: GridCol<ARow>[] = [
    { key: 'bank', label: 'Ngân hàng', merge: true, align: 'center', td: 'text-center whitespace-nowrap', tdProps: (r) => ({ title: bankName(r.a.bankId) }), cell: (r) => <BankTag id={r.a.bankId} />, filter: (r) => bankCode(r.a.bankId) },
    { key: 'branch', label: 'Chi nhánh', merge: true, td: 'min-w-[110px]', cell: (r) => (r.a.branch ? r.a.branch : <span className="text-slate-400 text-[11.5px]">Chưa nhập</span>), filter: (r) => r.a.branch || 'Chưa nhập' },
    {
      key: 'entity',
      label: 'Đơn vị',
      align: 'center',
      td: 'text-center whitespace-nowrap font-semibold text-slate-700',
      tdProps: (r) => ({ title: r.x ? entityName(r.x.entityId) : '' }),
      cell: (r) => (r.x?.entityId ? entityCode(r.x.entityId) : <span className="text-slate-300 font-normal">—</span>),
      filter: (r) => (r.x?.entityId ? entityCode(r.x.entityId) : ''),
    },
    {
      key: 'name',
      label: 'Tài sản',
      merge: true,
      td: 'min-w-[200px] font-semibold',
      cell: (r) => (
        <>
          {r.a.name}
          {r.a.purpose && <span className="block text-[11px] font-normal text-slate-500">{r.a.purpose}</span>}
        </>
      ),
      filter: (r) => r.a.name,
    },
    { key: 'type', label: 'Loại tài sản', td: 'whitespace-nowrap', cell: (r) => r.a.type, filter: (r) => r.a.type },
    { key: 'owner', label: 'Chủ sở hữu', td: 'min-w-[130px]', cell: (r) => r.a.owner, filter: (r) => r.a.owner },
    { key: 'value', label: 'Giá trị định giá', align: 'right', td: erp.num, cell: (r) => money(valueOf(r)), foot: (rs) => money(rs.reduce((s, r) => s + valueOf(r), 0)) },
    { key: 'ratio', label: 'Tỷ lệ', align: 'right', td: erp.num, cell: (r) => `${r.a.ratio}%`, filter: (r) => `${r.a.ratio}%` },
    { key: 'credit', label: 'Giá trị TSBĐ', align: 'right', td: `${erp.num} font-semibold`, cell: (r) => money(creditOf(r)), foot: (rs) => money(rs.reduce((s, r) => s + creditOf(r), 0)) },
    { key: 'received', label: 'Ngày nhận', td: 'text-center whitespace-nowrap', cell: (r) => dmy(r.a.receivedDate) || <span className="text-slate-300">—</span>, date: (r) => r.a.receivedDate },
    {
      key: 'maturity',
      label: 'Ngày đến hạn',
      td: 'text-center whitespace-nowrap',
      cell: (r) =>
        r.a.maturityDate ? (
          <>
            {dmy(r.a.maturityDate)}
            <span className="block text-[11px]">{left(r.a.maturityDate, today)}</span>
          </>
        ) : (
          <span className="text-slate-300">—</span>
        ),
      date: (r) => r.a.maturityDate,
    },
    { key: 'rate', label: 'Lãi suất', align: 'right', td: erp.num, cell: (r) => (r.a.rate ? `${r.a.rate}%` : <span className="text-slate-300">—</span>), filter: (r) => (r.a.rate ? `${r.a.rate}%` : '') },
    {
      key: 'alloc',
      label: 'Phân bổ',
      td: 'whitespace-nowrap text-[11.5px] tabular-nums',
      cell: (r) =>
        r.x ? (
          <>
            {pctOf(r)}% · {money(creditOf(r))}
            <span className="text-slate-400"> ({r.x.mode === 'pct' ? 'theo %' : 'theo giá trị'})</span>
          </>
        ) : (
          <span className="text-slate-300">Chưa phân bổ</span>
        ),
    },
    { key: 'status', label: 'Trạng thái', cell: (r) => <Tag cls={ASSET_CLS(r.a.status)}>{r.a.status}</Tag>, filter: (r) => r.a.status },
    {
      key: 'act',
      label: 'Thao tác',
      fixed: true,
      merge: true,
      td: 'whitespace-nowrap',
      cell: (r) => (
        <span className="flex gap-1">
          <Btn icon={Pencil} className="!h-6 !px-2 text-[11.5px]" onClick={() => setEdit(r.a)} data-testid={`ln-asset-edit-${r.a.id}`}>
            Sửa
          </Btn>
          <Btn variant="danger" icon={Trash2} className="!h-6 !px-2 text-[11.5px]" onClick={() => setDel(r.a)} title="Xoá" />
        </span>
      ),
    },
  ];
  const grid = useGrid('asset', cols, arows);
  const assetCount = new Set(grid.rows.map((r) => r.a.id)).size;

  // Tổng hợp theo cặp ngân hàng × đơn vị (thay sheet VCB-AQT, VCB-SND)
  const pairs = useMemo(() => {
    const keys = new Map<string, { bankId: string; entityId: string }>();
    st.assets.filter((a) => !a.deletedAt && a.status === 'Đang thế chấp').forEach((a) => a.allocations.forEach((x) => keys.set(`${a.bankId}|${x.entityId}`, { bankId: a.bankId, entityId: x.entityId })));
    st.lines.filter((c) => isCurrentLine(st.lines, c) && (c.ratioLoan || c.ratioBltt || c.ratioLc || c.ratioBltu || c.ratioBldt || c.ratioBlthhd || c.ratioBlbh || c.ratioBlOther)).forEach((c) => keys.set(`${c.bankId}|${c.entityId}`, { bankId: c.bankId, entityId: c.entityId }));
    // Cặp còn dư nợ / bảo lãnh chưa tất toán mà không có hợp đồng đang áp dụng (hết hạn, chưa hiệu lực, thiếu ngày, chưa có) vẫn giữ dòng (Q-974, Q-979)
    [...st.loans.filter((l) => !l.deletedAt && outstanding(l) > 0), ...st.guarantees.filter((g) => !g.deletedAt && guaranteeActive(g))]
      .filter((x) => !lineFor(st.lines, x.bankId, x.entityId))
      .forEach((x) => keys.set(`${x.bankId}|${x.entityId}`, { bankId: x.bankId, entityId: x.entityId }));
    return [...keys.values()].map((k) => ({ ...k, line: carrierLine(st.lines, k.bankId, k.entityId), u: usageOf(st, k.bankId, k.entityId) }));
  }, [st]);
  return (
    <>
      <Panel
        title="Tài sản đảm bảo"
        icon={Gem}
        noPad
        actions={
          <Btn variant="primary" icon={Plus} className="h-7" onClick={() => setEdit('new')} data-testid="ln-asset-add">
            Thêm tài sản
          </Btn>
        }
        footer={
          <FormulaNote
            testid="ln-asset-formula"
            items={[
              { col: 'Ngân hàng, Chi nhánh, Tài sản, Loại tài sản, Chủ sở hữu, Ngày đến hạn, Lãi suất, Trạng thái', f: 'nhập trong popup Thêm tài sản' },
              { col: 'Ngày nhận', f: 'tự lấy theo Ngày định giá, sửa được' },
              { col: 'Đơn vị', f: 'đơn vị được phân bổ — 1 tài sản chia cho nhiều đơn vị thì mỗi đơn vị 1 dòng' },
              { col: 'Giá trị định giá (từng dòng)', f: 'Giá trị định giá tài sản × % phân bổ của đơn vị' },
              { col: 'Tỷ lệ', f: 'Tỷ lệ ngân hàng nhận thế chấp (nhập)' },
              { col: 'Giá trị TSBĐ', f: 'Giá trị định giá × Tỷ lệ (phần của đơn vị)' },
              { col: 'Phân bổ', f: '% phân bổ · số tiền; theo % ⇒ số tiền = Giá trị TSBĐ tài sản × %; theo giá trị ⇒ % = số tiền ÷ Giá trị TSBĐ tài sản; tổng phân bổ ≤ Giá trị TSBĐ' },
              { col: 'Đi đâu', f: 'Đang thế chấp, Dự kiến ⇒ cả 2 cột Còn được vay theo TSBĐ · Đã giải chấp ⇒ không tính', src: 'tab Hạn mức tín dụng' },
            ]}
            note="Ngày đến hạn (sổ tiết kiệm) chưa giải chấp hiện ở tab Biểu đồ."
          />
        }
      >
        <div className="flex flex-wrap items-center gap-2 px-3 py-2 border-b border-slate-200 text-[12px]">
          <Filter label="Ngân hàng" value={fBank} onChange={setFBank} all="Tất cả" options={o.banks} />
          <Filter label="Loại" value={fType} onChange={setFType} all="Tất cả" options={['Sổ tiết kiệm', 'Bất động sản', 'Phương tiện', 'Khác'].map((s) => ({ value: s, label: s }))} />
          <Filter label="Trạng thái" value={fState} onChange={setFState} all="Tất cả" options={['Đang thế chấp', 'Dự kiến', 'Đã giải chấp'].map((s) => ({ value: s, label: s }))} />
          <span className="ml-auto text-slate-500">{assetCount} tài sản</span>
          {grid.chooser}
        </div>
        {grid.bar}
        <div className="overflow-auto">
          <GridTable
            grid={grid}
            testid="ln-asset-table"
            groupBy={(r) => r.a.id}
            rowKey={(r) => `${r.a.id}-${r.x?.id || 0}`}
            rowProps={(r) => ({ testid: r.k === 0 ? `ln-asset-row-${r.a.id}` : `ln-asset-row-${r.a.id}-${r.k}` })}
            empty="Chưa có tài sản."
            footLabel={(rs) => `TỔNG (${new Set(rs.map((r) => r.a.id)).size} tài sản)`}
          />
        </div>
      </Panel>
      <Panel title="Tổng hợp tài sản đảm bảo theo ngân hàng – đơn vị" icon={Gem} noPad footer={
          <FormulaNote
            testid="ln-asset-pairs-formula"
            items={[
              { col: 'Hạn mức', f: 'hợp đồng hạn mức đang áp dụng của cặp Ngân hàng × Đơn vị; không có thì hợp đồng hết hạn gần nhất. Cặp còn dư nợ / bảo lãnh vẫn giữ dòng dù chưa có hạn mức', src: 'tab Hạn mức tín dụng' },
              { col: 'Tỷ lệ TSBĐ Vay / BL khác', f: 'Tỷ lệ Vay / tỷ lệ cao nhất trong các loại bảo lãnh', src: 'tab Hạn mức tín dụng' },
              { col: 'TSBĐ đã phân bổ', f: 'Σ Giá trị TSBĐ của tài sản Đang thế chấp phân bổ cho đơn vị tại ngân hàng' },
              { col: 'TSBĐ dự kiến', f: 'Σ Giá trị TSBĐ của tài sản Dự kiến phân bổ cho đơn vị tại ngân hàng — chỉ để xem, không cộng vào Còn lại' },
              { col: 'TSBĐ cần có', f: 'Σ Dư nợ × Tỷ lệ TSBĐ Vay + Σ Giá trị bảo lãnh / LC chưa tất toán × Tỷ lệ TSBĐ chốt lúc phát hành', src: 'tab Khế ước vay, tab Bảo lãnh / LC' },
              { col: 'Còn lại', f: 'TSBĐ đã phân bổ − TSBĐ cần có' },
              { col: 'Đánh giá', f: 'Còn lại < 0 ⇒ Thiếu tài sản (cần bổ sung), ngược lại Đủ' },
            ]}
          />
        }>
        <div className="overflow-auto">
          <table className={erp.table} data-testid="ln-asset-pairs">
            <thead>
              <tr>
                {['Ngân hàng', 'Đơn vị', 'Hạn mức', 'Tỷ lệ TSBĐ Vay / BL khác', 'TSBĐ đã phân bổ', 'TSBĐ dự kiến', 'TSBĐ cần có', 'Còn lại', 'Đánh giá'].map((h, i) => (
                  <th key={h} className={`${erp.th} border-t-0 ${i === 0 ? 'border-l-0' : ''} ${i === 8 ? 'border-r-0' : ''} ${i <= 1 ? 'text-center' : i >= 4 && i <= 7 ? 'text-right' : 'text-left'}`}>
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {pairs.map((p) => {
                const rest = r2(p.u.pledged - p.u.required);
                return (
                  <tr key={`${p.bankId}|${p.entityId}`} className={erp.tr}>
                    <BankEntTds bankId={p.bankId} entityId={p.entityId} first />
                    <td className={`${erp.td} whitespace-nowrap`}>{p.line ? `${p.line.number || 'Chưa nhập số HĐ'} · ${lineStateOf(p.line)}` : <span className="text-rose-600">Chưa có hạn mức</span>}</td>
                    <td className={`${erp.td} whitespace-nowrap`}>{p.line && !['Chưa hiệu lực', 'Thiếu ngày hiệu lực'].includes(lineStateOf(p.line)) ? `${p.line.ratioLoan}% / ${Math.max(p.line.ratioBltu, p.line.ratioBldt, p.line.ratioBlthhd, p.line.ratioBlbh, p.line.ratioBlOther || 0)}%` : '—'}</td>
                    <td className={`${erp.td} ${erp.num}`}>{money(p.u.pledged)}</td>
                    <td className={`${erp.td} ${erp.num} text-slate-500`}>{p.u.planned ? money(p.u.planned) : <span className="text-slate-300">—</span>}</td>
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
          onOk={(reason) => {
            if (loanActions.removeAsset(del.id, reason, ACTOR)) flash('Đã xoá tài sản');
            setDel(null);
          }}
        />
      )}
    </>
  );
};

// ==========================================================================
// @an-giao-dien KHỐI: Tab Lịch đến hạn — đã ẩn khỏi màn Khế ước vay (22/12/2026), xem SHOW_SCHEDULE_TAB ở LoanPage.tsx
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
  const [view, setView] = useState<'day' | 'month' | 'chart'>('day');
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
          // Cộng ngày theo UTC cả 2 đầu, không lệch ngày do múi giờ
          const d = new Date(`${today}T00:00:00Z`);
          d.setUTCDate(d.getUTCDate() + Number(range));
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
          .filter((p) => !p.pays.length)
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
    // Hợp đồng đang áp dụng, và hợp đồng hết hạn gần nhất của cặp còn dư nợ / bảo lãnh mà chưa cấp lại (Q-974)
    const due = (c: CreditLine) => {
      if (isCurrentLine(st.lines, c)) return true;
      if (lineStateOf(c) !== 'Đã hết hạn' || carrierLine(st.lines, c.bankId, c.entityId)?.id !== c.id) return false;
      const u = usageOf(st, c.bankId, c.entityId);
      return u.u1 + u.u2 > 0;
    };
    st.lines.filter((c) => c.to && due(c)).forEach((c) => out.push({ date: c.to, kind: 'Hạn mức hết hạn', bankId: c.bankId, entityId: c.entityId, title: `Hạn mức ${c.number || '(chưa nhập số HĐ)'} — cần xin cấp lại, hết hạn sẽ không vay / bảo lãnh mới được`, amount: Math.max(c.limitLoan, c.limitBl) }));
    st.assets.filter((a) => !a.deletedAt && a.status === 'Đang thế chấp' && a.maturityDate).forEach((a) => out.push({ date: a.maturityDate, kind: 'Tài sản đến hạn', bankId: a.bankId, entityId: a.allocations[0]?.entityId || '', title: `${a.name} (${a.owner})`, amount: assetCredit(a) }));
    return out.sort((a, b) => a.date.localeCompare(b.date) || a.kind.localeCompare(b.kind));
  }, [st, today]);
  const overdue = events.filter((e) => e.date < today && e.kind !== 'Tài sản đến hạn' && (!fKind || e.kind === fKind) && (!fEnt || e.entityId === fEnt));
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
    { key: 'bank', label: 'Ngân hàng', align: 'center', td: 'text-center whitespace-nowrap', tdProps: (e) => ({ title: bankName(e.bankId) }), cell: (e) => <BankTag id={e.bankId} />, filter: (e) => bankCode(e.bankId) },
    { key: 'entity', label: 'Đơn vị', align: 'center', td: 'text-center whitespace-nowrap font-semibold text-slate-700', tdProps: (e) => ({ title: e.entityId ? entityName(e.entityId) : '' }), cell: (e) => (e.entityId ? entityCode(e.entityId) : <span className="text-slate-300 font-normal">—</span>), filter: (e) => (e.entityId ? entityCode(e.entityId) : '') },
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
      <Panel title="Lịch đến hạn" icon={CalendarClock} noPad footer="Gồm: khế ước đến hạn (trả hết dư nợ), trả lãi theo từng khế ước (kỳ 25 → 25 hoặc ngày tất toán; lãi kỳ chưa kết thúc là dự kiến; kỳ đã qua chưa ghi trả lãi hiện đỏ ở đầu bảng), bảo lãnh đến hạn (chờ tất toán ở tab Bảo lãnh / LC; quá hạn chưa tất toán hiện đỏ ở đầu bảng), hợp đồng hạn mức hết hạn (cặp còn dư nợ / bảo lãnh mà chưa cấp lại hiện đỏ ở đầu bảng), tài sản thế chấp đến hạn (sổ tiết kiệm đáo hạn…). Dashboard làm sau khi bảng chuẩn hoá. ĐVT: VNĐ.">
        <div className="flex flex-wrap items-center gap-2 px-3 py-2 border-b border-slate-200 text-[12px]">
          <Segmented
            options={[
              { key: 'day' as const, label: 'Theo ngày' },
              { key: 'month' as const, label: 'Theo tháng' },
              { key: 'chart' as const, label: 'Biểu đồ' },
            ]}
            value={view}
            onChange={(k) => setView(k as 'day' | 'month' | 'chart')}
          />
          <Filter label="Khoảng" value={range} onChange={(v) => setRange(v || 'all')} all="Tất cả sắp tới" options={[...DATE_PRESETS.map((p) => ({ value: p.key, label: p.label })), { value: '7', label: '7 ngày tới' }, { value: '30', label: '30 ngày tới' }, { value: '60', label: '60 ngày tới' }, { value: '90', label: '90 ngày tới' }]} testid="ln-sch-range" />
          <Filter label="Loại" value={fKind} onChange={setFKind} all="Tất cả" options={kinds.map((k) => ({ value: k, label: k }))} />
          <Filter label="Đơn vị" value={fEnt} onChange={setFEnt} all="Tất cả" options={o.ents} />
          <span className="ml-auto text-slate-500">{restF.length} mục</span>
          {view === 'day' && grid.chooser}
        </div>
        {grid.bar}
        {view === 'chart' ? (
          <ScheduleCharts events={[...overdueF, ...restF]} today={today} />
        ) : view === 'day' ? (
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
