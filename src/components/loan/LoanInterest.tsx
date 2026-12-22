/**
 * Tab "Lãi vay" của màn Khế ước vay (anh Nam chốt 16/12/2026 — tách hẳn phần lãi ra tab riêng):
 *  - Ô tổng hợp: lãi đến hạn chưa trả, lãi kỳ này, lãi tạm tính đến hôm nay, đã trả trong năm.
 *  - Lịch trả lãi theo kỳ: mỗi dòng = 1 kỳ lãi của 1 khế ước (kỳ 25 → 25, kỳ đầu từ ngày giải ngân, tất toán giữa kỳ chốt tại ngày tất toán);
 *    bấm 1 dòng xem từng đoạn; Trả lãi / Huỷ; chọn nhiều kỳ để trả lãi cùng lúc.
 *  - Đổi lãi suất: danh sách các lần đổi của mọi khế ước + thêm / xoá (cắt đoạn từ ngày hiệu lực, tính lại lãi).
 *  - Tổng hợp theo tháng (tháng của ngày trả lãi) × ngân hàng: tổng lãi, đã trả, đến hạn chưa trả, kỳ hiện tại / dự kiến.
 * Công thức: Lãi = Dư nợ × Lãi suất × Số ngày ÷ 365 (năm nhuận vẫn chia 365), làm tròn đến đồng theo kỳ — xem interestSchedule().
 */
import React, { useEffect, useState } from 'react';
import { CalendarRange, Percent, Plus, Receipt, Search, Trash2, Undo2, X } from 'lucide-react';
import { Btn, Panel, Tag, erp } from '../erp/Erp';
import {
  InterestPeriod,
  InterestState,
  Loan,
  bankCode,
  bankName,
  dmy,
  entityCode,
  entityName,
  interestSchedule,
  loanActions,
  money,
  outstanding,
  rateAt,
  settleDateOf,
  todayIso,
  useLoans,
} from '../../business/loanStore';
import { ACTOR, Field, Filter, Modal, NumInput, type Flash } from './LoanForms';
import { GridCol, GridTable, useGrid } from './LoanGrid';
import { FormulaNote } from './FormulaNote';

export const INTEREST_CLS: Record<InterestState, string> = {
  'Đã trả': 'bg-emerald-50 text-emerald-700 border-emerald-300',
  'Đến hạn trả': 'bg-rose-50 text-rose-700 border-rose-300',
  'Kỳ hiện tại': 'bg-sky-50 text-sky-800 border-sky-300',
  'Dự kiến': 'bg-slate-100 text-slate-600 border-slate-300',
};
const INP = `${erp.inputFull} h-9`;
const rates = (p: InterestPeriod) => [...new Set(p.segments.map((s) => s.rate))].map((r) => `${r}%`).join(' → ');
const loanLabel = (l: Loan) => l.number || '(chưa có số)';

// --------------------------------------------------------------------------
// Mở tab Lãi vay từ nơi khác (vd chi tiết khế ước) và lọc sẵn theo 1 khế ước
// --------------------------------------------------------------------------
let pendingLoan = '';
export const LOAN_TAB_EVENT = 'imis:loan-tab';
export const openInterestTab = (loanId: string) => {
  pendingLoan = loanId;
  window.dispatchEvent(new CustomEvent(LOAN_TAB_EVENT, { detail: { tab: 'int' } }));
};

/** Ghi nhận trả lãi 1 kỳ: ngày trả, số tiền (mặc định = lãi kỳ). */
export const PayInterestModal: React.FC<{ loan: Loan; period: InterestPeriod; onClose: () => void; onSaved: (m: string) => void }> = ({ loan, period, onClose, onSaved }) => {
  const [date, setDate] = useState(period.to <= todayIso() ? period.to : todayIso());
  const [amount, setAmount] = useState(period.interest);
  const [note, setNote] = useState('');
  const err = !date ? 'Chọn ngày trả lãi' : date < period.from ? 'Ngày trả không trước ngày đầu kỳ' : !(amount > 0) ? 'Nhập số tiền lãi' : '';
  return (
    <Modal
      title={`Trả lãi kỳ ${period.no} — khế ước ${loanLabel(loan)}`}
      width="max-w-md"
      onClose={onClose}
      testid="ln-payint-modal"
      footer={
        <>
          <Btn onClick={onClose}>Huỷ</Btn>
          <Btn
            variant="success"
            icon={Receipt}
            disabled={!!err}
            onClick={() => {
              loanActions.payInterest(loan.id, period.to, date, amount, note.trim(), ACTOR);
              onSaved(`Đã ghi trả lãi kỳ ${dmy(period.from)} – ${dmy(period.to)}: ${money(Math.round(amount))} VNĐ`);
            }}
            data-testid="ln-payint-ok"
          >
            Ghi nhận
          </Btn>
        </>
      }
    >
      <div className="grid grid-cols-2 gap-x-3 gap-y-1 bg-slate-50 border border-slate-200 rounded-[3px] px-3 py-2 text-[12px]">
        <span className="text-slate-500">Khế ước</span>
        <b>
          {loanLabel(loan)} · {bankCode(loan.bankId)} · {entityCode(loan.entityId)}
        </b>
        <span className="text-slate-500">Kỳ lãi</span>
        <b>
          {dmy(period.from)} – {dmy(period.to)} ({period.days} ngày)
        </b>
        <span className="text-slate-500">Lãi suất</span>
        <b>{rates(period)}/năm</b>
        <span className="text-slate-500">Lãi kỳ (đã làm tròn)</span>
        <b className="tabular-nums text-rose-700">{money(period.interest)}</b>
      </div>
      <Field label="Ngày trả lãi" required error={err && err.startsWith('Ngày') ? err : undefined}>
        <input type="date" value={date} onChange={(e) => setDate(e.target.value)} className={INP} data-testid="ln-payint-date" />
      </Field>
      <Field label="Số tiền lãi" required hint={amount !== period.interest ? <span className="text-amber-700">Khác lãi tính ({money(period.interest)}) — kiểm tra lại với giấy báo ngân hàng</span> : 'Mặc định = lãi kỳ theo công thức'}>
        <NumInput value={amount} onChange={setAmount} testid="ln-payint-amount" />
      </Field>
      <Field label="Chứng từ / ghi chú">
        <input value={note} onChange={(e) => setNote(e.target.value)} placeholder="VD: Giấy báo nợ số …" className={INP} />
      </Field>
    </Modal>
  );
};

type IRow = { l: Loan; p: InterestPeriod };
const rowKey = (r: IRow) => `${r.l.id}|${r.p.to}`;

/** Trả lãi nhiều kỳ cùng lúc: mỗi kỳ trả đúng lãi kỳ, cùng 1 ngày trả. */
const BulkPayModal: React.FC<{ list: IRow[]; onClose: () => void; onSaved: (m: string) => void }> = ({ list, onClose, onSaved }) => {
  const [date, setDate] = useState(todayIso());
  const [note, setNote] = useState('');
  const total = list.reduce((s, r) => s + r.p.interest, 0);
  const err = !date ? 'Chọn ngày trả lãi' : list.some((r) => date < r.p.from) ? 'Ngày trả không trước ngày đầu kỳ của kỳ đã chọn' : '';
  return (
    <Modal
      title={`Trả lãi ${list.length} kỳ`}
      width="max-w-xl"
      onClose={onClose}
      testid="ln-bulkint-modal"
      footer={
        <>
          <Btn onClick={onClose}>Huỷ</Btn>
          <Btn
            variant="success"
            icon={Receipt}
            disabled={!!err}
            onClick={() => {
              list.forEach((r) => loanActions.payInterest(r.l.id, r.p.to, date, r.p.interest, note.trim(), ACTOR));
              onSaved(`Đã ghi trả lãi ${list.length} kỳ · ${money(total)} VNĐ`);
            }}
            data-testid="ln-bulkint-ok"
          >
            Ghi nhận
          </Btn>
        </>
      }
    >
      <div className="border border-slate-200 rounded-[3px] max-h-60 overflow-auto">
        <table className="w-full text-[12px]">
          <thead className="bg-slate-50 text-slate-500 sticky top-0">
            <tr>
              <th className="text-left px-2 py-1 font-semibold">Khế ước</th>
              <th className="text-left px-2 py-1 font-semibold">Kỳ lãi</th>
              <th className="text-right px-2 py-1 font-semibold">Lãi kỳ</th>
            </tr>
          </thead>
          <tbody>
            {list.map((r) => (
              <tr key={rowKey(r)} className="border-t border-slate-100">
                <td className="px-2 py-1">
                  <b>{loanLabel(r.l)}</b> · {bankCode(r.l.bankId)} · {entityCode(r.l.entityId)}
                </td>
                <td className="px-2 py-1 whitespace-nowrap">
                  {dmy(r.p.from)} – {dmy(r.p.to)}
                </td>
                <td className="px-2 py-1 text-right tabular-nums">{money(r.p.interest)}</td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr className="border-t border-slate-200 bg-slate-50 font-bold">
              <td className="px-2 py-1" colSpan={2}>
                Tổng {list.length} kỳ
              </td>
              <td className="px-2 py-1 text-right tabular-nums">{money(total)}</td>
            </tr>
          </tfoot>
        </table>
      </div>
      <Field label="Ngày trả lãi" required error={err || undefined}>
        <input type="date" value={date} onChange={(e) => setDate(e.target.value)} className={INP} data-testid="ln-bulkint-date" />
      </Field>
      <Field label="Chứng từ / ghi chú">
        <input value={note} onChange={(e) => setNote(e.target.value)} placeholder="VD: Giấy báo nợ số …" className={INP} />
      </Field>
      <p className="text-[11px] text-slate-500">Mỗi kỳ ghi trả đúng bằng lãi kỳ theo công thức. Số tiền khác giấy báo ngân hàng thì ghi từng kỳ bằng nút Trả lãi.</p>
    </Modal>
  );
};

/** Chi tiết 1 kỳ lãi: các đoạn (mỗi lần trả gốc / đổi lãi suất cắt 1 đoạn). */
const PeriodModal: React.FC<{ row: IRow; onClose: () => void }> = ({ row: { l, p }, onClose }) => (
  <Modal
    title={`Kỳ lãi ${p.no} — khế ước ${loanLabel(l)} · ${bankCode(l.bankId)} · ${entityCode(l.entityId)}`}
    width="max-w-2xl"
    onClose={onClose}
    testid="ln-period-modal"
    footer={<Btn onClick={onClose}>Đóng</Btn>}
  >
    <div className="grid grid-cols-2 sm:grid-cols-4 gap-x-3 gap-y-1 text-[12px]">
      <span className="text-slate-500">Kỳ lãi</span>
      <b>
        {dmy(p.from)} – {dmy(p.to)}
      </b>
      <span className="text-slate-500">Số ngày</span>
      <b>{p.days}</b>
      <span className="text-slate-500">Lãi suất</span>
      <b>{rates(p)}</b>
      <span className="text-slate-500">Trạng thái</span>
      <span>
        <Tag cls={INTEREST_CLS[p.state]}>{p.state}</Tag>
      </span>
    </div>
    <table className={erp.table} data-testid="ln-period-seg">
      <thead>
        <tr>
          {['Đoạn', 'Mở đoạn do', 'Số ngày', 'Dư nợ', 'Lãi suất', 'Lãi (chưa làm tròn)'].map((h, i) => (
            <th key={h} className={`${erp.th} ${i >= 2 ? 'text-right' : 'text-left'}`}>
              {h}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {p.segments.map((s, i) => (
          <tr key={i} className={erp.tr}>
            <td className={`${erp.td} whitespace-nowrap`}>
              {dmy(s.from)} – {dmy(s.to)}
            </td>
            <td className={erp.td}>{s.reason}</td>
            <td className={`${erp.td} ${erp.num}`}>{s.days}</td>
            <td className={`${erp.td} ${erp.num}`}>{money(s.balance)}</td>
            <td className={`${erp.td} ${erp.num}`}>{s.rate}%</td>
            <td className={`${erp.td} ${erp.num}`}>{s.interest.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</td>
          </tr>
        ))}
      </tbody>
      <tfoot>
        <tr className={erp.totalRow}>
          <td colSpan={5} className={erp.td}>
            Lãi kỳ = Σ đoạn, làm tròn đến đồng{p.projected ? ' (dự kiến theo dư nợ hiện tại)' : ''}
          </td>
          <td className={`${erp.td} ${erp.num}`}>{money(p.interest)}</td>
        </tr>
      </tfoot>
    </table>
    {p.state === 'Kỳ hiện tại' && <p className="text-[12px]">Lãi tạm tính đến hôm nay: <b className="tabular-nums">{money(p.accrued)}</b></p>}
    {p.paid && (
      <p className="text-[12px]">
        Đã trả <b className="tabular-nums">{money(p.paid.amount)}</b> ngày {dmy(p.paid.date)} · {p.paid.by}
        {p.paid.note ? ` · ${p.paid.note}` : ''}
      </p>
    )}
    <p className="text-[11px] text-slate-500">Lãi = Dư nợ × Lãi suất × Số ngày ÷ 365 (năm nhuận vẫn chia 365); tính ngày đầu, không tính ngày cuối.</p>
  </Modal>
);

/** Đổi lãi suất giữa kỳ cho 1 khế ước còn dư nợ. */
const RateModal: React.FC<{ loans: Loan[]; onClose: () => void; onSaved: (m: string) => void }> = ({ loans, onClose, onSaved }) => {
  const [loanId, setLoanId] = useState('');
  const [date, setDate] = useState(todayIso());
  const [rate, setRate] = useState('');
  const [note, setNote] = useState('');
  const [touched, setTouched] = useState(false);
  const l = loans.find((x) => x.id === loanId);
  const settle = l ? settleDateOf(l) : '';
  const last = l ? settle || l.dueDate : '';
  const rv = Number(rate.replace(',', '.'));
  const e: Record<string, string> = {};
  if (!l) e.loan = 'Chọn khế ước';
  if (!date) e.date = 'Chọn ngày hiệu lực';
  else if (l && date <= l.disburseDate) e.date = 'Ngày hiệu lực phải sau ngày giải ngân (đổi lãi suất ban đầu thì sửa khế ước)';
  else if (l && last && date >= last) e.date = `Ngày hiệu lực phải trước ${settle ? 'ngày tất toán' : 'ngày đến hạn'} ${dmy(last)}`;
  if (!(rv > 0 && rv < 100)) e.rate = 'Nhập lãi suất mới (%/năm)';
  return (
    <Modal
      title="Đổi lãi suất"
      width="max-w-lg"
      onClose={onClose}
      testid="ln-rate-modal"
      footer={
        <>
          <Btn onClick={onClose}>Huỷ</Btn>
          <Btn
            variant="primary"
            icon={Percent}
            onClick={() => {
              setTouched(true);
              if (Object.keys(e).length || !l) return;
              loanActions.addRateChange(l.id, date, rv, note.trim(), ACTOR);
              onSaved(`Đã đổi lãi suất khế ước ${loanLabel(l)}: ${rv}% từ ${dmy(date)} — tính lại lãi`);
            }}
            data-testid="ln-rate-save"
          >
            Lưu
          </Btn>
        </>
      }
    >
      <Field label="Khế ước" required error={touched ? e.loan : undefined}>
        <select value={loanId} onChange={(ev) => setLoanId(ev.target.value)} className={INP} data-testid="ln-rate-loan">
          <option value="">— Chọn khế ước còn dư nợ —</option>
          {loans.map((x) => (
            <option key={x.id} value={x.id}>
              {loanLabel(x)} · {bankCode(x.bankId)} · {entityCode(x.entityId)} · dư nợ {money(outstanding(x))} · đang {rateAt(x, todayIso())}%
            </option>
          ))}
        </select>
      </Field>
      {l && (
        <p className="text-[12px] text-slate-600">
          Giải ngân {dmy(l.disburseDate)} · đến hạn {dmy(l.dueDate)} · lãi suất ban đầu {l.rate}%
          {(l.rateChanges || []).map((c) => ` → ${c.rate}% từ ${dmy(c.date)}`).join('')}
        </p>
      )}
      <div className="grid grid-cols-2 gap-3">
        <Field label="Ngày hiệu lực" required error={touched ? e.date : undefined}>
          <input type="date" value={date} onChange={(ev) => setDate(ev.target.value)} className={INP} data-testid="ln-rate-date" />
        </Field>
        <Field label="Lãi suất mới (%/năm)" required error={touched ? e.rate : undefined}>
          <input inputMode="decimal" value={rate} onChange={(ev) => setRate(ev.target.value)} className={`${INP} text-right`} data-testid="ln-rate-value" />
        </Field>
      </div>
      <Field label="Văn bản / ghi chú">
        <input value={note} onChange={(ev) => setNote(ev.target.value)} placeholder="VD: Thông báo điều chỉnh lãi suất số …" className={INP} />
      </Field>
      <p className="text-[11px] text-slate-500">Áp dụng từ ngày hiệu lực: kỳ lãi chứa ngày đó được cắt thêm 1 đoạn, các kỳ sau tính theo lãi suất mới.</p>
    </Modal>
  );
};

/** Tổng hợp lãi theo tháng (tháng của ngày trả lãi) × ngân hàng. */
const MonthSummary: React.FC<{ rows: IRow[] }> = ({ rows }) => {
  const banks = [...new Set(rows.map((r) => r.l.bankId))].sort((a, b) => bankCode(a).localeCompare(bankCode(b)));
  const months = [...new Set(rows.map((r) => r.p.to.slice(0, 7)))].sort();
  const sum = (rs: IRow[]) => rs.reduce((s, r) => s + r.p.interest, 0);
  const by = (m: string) => rows.filter((r) => r.p.to.startsWith(m));
  const cols = (rs: IRow[]) => ({
    total: sum(rs),
    paid: rs.filter((r) => r.p.paid).reduce((s, r) => s + (r.p.paid?.amount || 0), 0),
    due: sum(rs.filter((r) => r.p.state === 'Đến hạn trả')),
    next: sum(rs.filter((r) => r.p.state === 'Kỳ hiện tại' || r.p.state === 'Dự kiến')),
  });
  const tot = cols(rows);
  const H = ['Tháng trả lãi', ...banks.map((b) => bankCode(b)), 'Tổng lãi', 'Đã trả', 'Đến hạn chưa trả', 'Kỳ hiện tại / dự kiến'];
  return (
    <Panel title="Tổng hợp lãi theo tháng" icon={CalendarRange} noPad footer={
        <FormulaNote
          testid="ln-int-month-formula"
          items={[
            { col: 'Tháng trả lãi', f: 'tháng của Ngày trả lãi (ngày 25, hoặc ngày tất toán / đến hạn)' },
            { col: 'Cột từng ngân hàng, Tổng lãi', f: 'Σ Lãi kỳ của các kỳ trong tháng' },
            { col: 'Đã trả', f: 'Σ Đã trả' },
            { col: 'Đến hạn chưa trả', f: 'Σ Lãi kỳ có trạng thái Đến hạn trả' },
            { col: 'Kỳ hiện tại / dự kiến', f: 'Σ Lãi kỳ có trạng thái Kỳ hiện tại + Dự kiến (theo dư nợ hiện tại)' },
          ]}
          note="Lấy theo bộ lọc Ngân hàng / Đơn vị / khế ước ở trên (mọi trạng thái)."
        />
      }>
      <div className="overflow-auto">
        <table className={erp.table} data-testid="ln-int-month">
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
            {months.map((m) => {
              const rs = by(m);
              const c = cols(rs);
              return (
                <tr key={m} className={erp.tr}>
                  <td className={`${erp.td} border-l-0 font-semibold whitespace-nowrap`}>
                    {m.slice(5, 7)}/{m.slice(0, 4)}
                  </td>
                  {banks.map((b) => {
                    const v = sum(rs.filter((r) => r.l.bankId === b));
                    return (
                      <td key={b} className={`${erp.td} ${erp.num}`}>
                        {v ? money(v) : <span className="text-slate-300">—</span>}
                      </td>
                    );
                  })}
                  <td className={`${erp.td} ${erp.num} font-semibold`}>{money(c.total)}</td>
                  <td className={`${erp.td} ${erp.num} text-emerald-700`}>{c.paid ? money(c.paid) : <span className="text-slate-300">—</span>}</td>
                  <td className={`${erp.td} ${erp.num} ${c.due ? 'text-rose-700 font-semibold' : ''}`}>{c.due ? money(c.due) : <span className="text-slate-300">—</span>}</td>
                  <td className={`${erp.td} ${erp.num} border-r-0`}>{c.next ? money(c.next) : <span className="text-slate-300">—</span>}</td>
                </tr>
              );
            })}
            {!months.length && (
              <tr>
                <td colSpan={H.length} className={`${erp.td} border-x-0 text-center text-slate-400 py-6`}>
                  Không có kỳ lãi phù hợp.
                </td>
              </tr>
            )}
          </tbody>
          {months.length > 0 && (
            <tfoot>
              <tr className={erp.totalRow}>
                <td className={`${erp.td} border-l-0`}>TỔNG</td>
                {banks.map((b) => (
                  <td key={b} className={`${erp.td} ${erp.num}`}>
                    {money(sum(rows.filter((r) => r.l.bankId === b)))}
                  </td>
                ))}
                <td className={`${erp.td} ${erp.num}`}>{money(tot.total)}</td>
                <td className={`${erp.td} ${erp.num}`}>{money(tot.paid)}</td>
                <td className={`${erp.td} ${erp.num}`}>{money(tot.due)}</td>
                <td className={`${erp.td} ${erp.num} border-r-0`}>{money(tot.next)}</td>
              </tr>
            </tfoot>
          )}
        </table>
      </div>
    </Panel>
  );
};

export const InterestTab: React.FC<{ flash: Flash }> = ({ flash }) => {
  const st = useLoans();
  const today = todayIso();
  const [q, setQ] = useState('');
  const [fBank, setFBank] = useState('');
  const [fEnt, setFEnt] = useState('');
  const [fState, setFState] = useState('unpaid');
  const [fLoan, setFLoan] = useState(() => {
    const v = pendingLoan;
    pendingLoan = '';
    return v;
  });
  const [sel, setSel] = useState<string[]>([]);
  const [pay, setPay] = useState<IRow | null>(null);
  const [bulk, setBulk] = useState<IRow[] | null>(null);
  const [view, setView] = useState<IRow | null>(null);
  const [rateNew, setRateNew] = useState(false);
  useEffect(() => {
    if (fLoan) setFState('');
  }, [fLoan]);
  const live = st.loans.filter((l) => !l.deletedAt);
  const all: IRow[] = live.flatMap((l) => interestSchedule(l, today).map((p) => ({ l, p })));
  const needle = q.trim().toLowerCase();
  const focus = fLoan ? live.find((l) => l.id === fLoan) : undefined;
  const rows = all
    .filter((r) => (!fLoan || r.l.id === fLoan) && (!fBank || r.l.bankId === fBank) && (!fEnt || r.l.entityId === fEnt))
    .filter((r) => !fState || (fState === 'unpaid' ? r.p.state === 'Đến hạn trả' || r.p.state === 'Kỳ hiện tại' : r.p.state === fState))
    .filter((r) => !needle || [r.l.number, r.l.purpose, bankCode(r.l.bankId), entityCode(r.l.entityId)].some((v) => (v || '').toLowerCase().includes(needle)))
    .sort((a, b) => a.p.to.localeCompare(b.p.to) || bankCode(a.l.bankId).localeCompare(bankCode(b.l.bankId)));
  const cols: GridCol<IRow>[] = [
    {
      key: 'sel',
      label: 'Chọn',
      fixed: true,
      align: 'center',
      thCls: 'w-8',
      td: 'text-center',
      tdProps: () => ({ onClick: (e) => e.stopPropagation() }),
      head: () => <input type="checkbox" checked={allOn} disabled={!payable.length} onChange={() => setSel(allOn ? [] : payable.map(rowKey))} title="Chọn tất cả kỳ chưa trả đang lọc" data-testid="ln-int-selall" />,
      cell: (r) => canPay(r) && <input type="checkbox" checked={sel.includes(rowKey(r))} onChange={() => toggle(rowKey(r))} data-testid={`ln-int-sel-${r.l.id}-${r.p.no}`} />,
    },
    { key: 'bank', label: 'Ngân hàng', align: 'center', td: 'text-center whitespace-nowrap font-semibold text-slate-700', tdProps: (r) => ({ title: bankName(r.l.bankId) }), cell: (r) => bankCode(r.l.bankId), filter: (r) => bankCode(r.l.bankId) },
    { key: 'entity', label: 'Đơn vị', align: 'center', td: 'text-center whitespace-nowrap font-semibold text-slate-700', tdProps: (r) => ({ title: entityName(r.l.entityId) }), cell: (r) => entityCode(r.l.entityId), filter: (r) => entityCode(r.l.entityId) },
    { key: 'number', label: 'Số khế ước', td: `${erp.code} whitespace-nowrap`, cell: (r) => r.l.number || <span className="font-sans text-slate-400">Chưa có số</span>, filter: (r) => r.l.number || 'Chưa có số' },
    { key: 'no', label: 'Kỳ', align: 'center', td: 'text-center', cell: (r) => r.p.no },
    { key: 'from', label: 'Từ ngày', td: 'text-center whitespace-nowrap', cell: (r) => dmy(r.p.from), date: (r) => r.p.from },
    {
      key: 'to',
      label: 'Ngày trả lãi',
      td: 'text-center whitespace-nowrap',
      cell: (r) => (
        <>
          {dmy(r.p.to)}
          {r.p.final && <span className="block text-[10.5px] text-slate-500">{settleDateOf(r.l) ? 'ngày tất toán' : 'ngày đến hạn'}</span>}
        </>
      ),
      date: (r) => r.p.to,
    },
    { key: 'days', label: 'Số ngày', align: 'right', td: erp.num, cell: (r) => r.p.days },
    { key: 'balance', label: 'Dư nợ đầu kỳ', align: 'right', td: erp.num, cell: (r) => money(r.p.segments[0]?.balance || 0) },
    { key: 'rate', label: 'Lãi suất', td: 'whitespace-nowrap', cell: (r) => rates(r.p), filter: (r) => rates(r.p) },
    {
      key: 'interest',
      label: 'Lãi kỳ',
      align: 'right',
      td: `${erp.num} font-semibold whitespace-nowrap`,
      cell: (r) => (
        <>
          {money(r.p.interest)}
          {r.p.projected && !r.p.paid && <span className="block text-[10.5px] font-normal text-slate-400">dự kiến</span>}
        </>
      ),
      foot: (rs) => money(rs.reduce((s, r) => s + r.p.interest, 0)),
    },
    {
      key: 'paid',
      label: 'Đã trả',
      align: 'right',
      td: `${erp.num} whitespace-nowrap`,
      cell: (r) =>
        r.p.paid ? (
          <>
            <span className={r.p.paid.amount !== r.p.interest ? 'text-amber-700' : 'text-emerald-700'}>{money(r.p.paid.amount)}</span>
            <span className="block text-[10.5px] text-slate-500">ngày {dmy(r.p.paid.date)}</span>
          </>
        ) : (
          <span className="text-slate-300">—</span>
        ),
      foot: (rs) => money(rs.reduce((s, r) => s + (r.p.paid?.amount || 0), 0)),
    },
    { key: 'state', label: 'Trạng thái', cell: (r) => <Tag cls={INTEREST_CLS[r.p.state]}>{r.p.state}</Tag>, filter: (r) => r.p.state },
    {
      key: 'act',
      label: 'Thao tác',
      fixed: true,
      td: 'whitespace-nowrap',
      tdProps: () => ({ onClick: (e) => e.stopPropagation() }),
      cell: (r) =>
        r.p.paid ? (
          <Btn
            icon={Undo2}
            className="!h-6 !px-2 text-[11.5px]"
            onClick={() => {
              loanActions.undoInterestPay(r.l.id, r.p.to, ACTOR);
              flash('Đã huỷ ghi nhận trả lãi');
            }}
            data-testid={`ln-int-undo-${r.l.id}-${r.p.no}`}
          >
            Huỷ
          </Btn>
        ) : canPay(r) ? (
          <Btn variant={r.p.state === 'Đến hạn trả' ? 'success' : undefined} icon={Receipt} className="!h-6 !px-2 text-[11.5px]" onClick={() => setPay(r)} data-testid={`ln-int-pay-${r.l.id}-${r.p.no}`}>
            Trả lãi
          </Btn>
        ) : null,
    },
  ];
  const grid = useGrid('interest', cols, rows);
  const canPay = (r: IRow) => !r.p.paid && r.p.state !== 'Dự kiến';
  const payable = grid.rows.filter(canPay);
  const picked = payable.filter((r) => sel.includes(rowKey(r)));
  const allOn = payable.length > 0 && picked.length === payable.length;
  const toggle = (k: string) => setSel((p) => (p.includes(k) ? p.filter((x) => x !== k) : [...p, k]));
  const changes = live
    .filter((l) => (!fBank || l.bankId === fBank) && (!fEnt || l.entityId === fEnt) && (!fLoan || l.id === fLoan))
    .flatMap((l) => (l.rateChanges || []).map((c, i) => ({ l, c, prev: i === 0 ? l.rate : (l.rateChanges || [])[i - 1].rate })))
    .sort((a, b) => b.c.date.localeCompare(a.c.date));
  const openLoans = live.filter((l) => outstanding(l) > 0).sort((a, b) => bankCode(a.bankId).localeCompare(bankCode(b.bankId)) || a.disburseDate.localeCompare(b.disburseDate));
  const o = {
    banks: st.banks.map((b) => ({ value: b.id, label: `${b.code} — ${b.name}` })),
    ents: st.entities.map((b) => ({ value: b.id, label: `${b.code} — ${b.name}` })),
  };
  return (
    <>
      <Panel
        title="Lịch trả lãi theo kỳ"
        icon={Receipt}
        noPad
        actions={
          <Btn variant="success" icon={Receipt} className="h-7" disabled={!picked.length} onClick={() => setBulk(picked)} data-testid="ln-int-pay-sel">
            Trả lãi đã chọn ({picked.length})
          </Btn>
        }
        footer={
          <FormulaNote
            testid="ln-int-formula"
            items={[
              { col: 'Ngân hàng, Đơn vị, Số khế ước', f: 'lấy từ khế ước', src: 'tab Khế ước vay' },
              { col: 'Kỳ', f: 'số thứ tự kỳ lãi của khế ước' },
              { col: 'Từ ngày', f: 'kỳ 1 = Ngày giải ngân; kỳ sau = Ngày trả lãi kỳ trước', src: 'tab Khế ước vay' },
              { col: 'Ngày trả lãi', f: 'ngày 25 kế tiếp; kỳ cuối = ngày trả hết gốc (ngày tất toán) hoặc Ngày đến hạn' },
              { col: 'Số ngày', f: 'Ngày trả lãi − Từ ngày (tính ngày đầu, không tính ngày cuối)' },
              { col: 'Dư nợ đầu kỳ', f: 'Giá trị vay − Σ trả gốc trước Từ ngày', src: 'tab Khế ước vay' },
              { col: 'Lãi suất', f: 'lãi suất khế ước, đổi từ ngày hiệu lực', src: 'bảng Đổi lãi suất' },
              { col: 'Lãi kỳ', f: 'Σ từng đoạn (Dư nợ × Lãi suất × Số ngày ÷ 365), mỗi lần trả gốc / đổi lãi suất cắt 1 đoạn, làm tròn đến đồng; kỳ chưa kết thúc = dự kiến theo dư nợ hiện tại' },
              { col: 'Đã trả', f: 'số tiền ghi khi bấm Trả lãi (màu vàng = lệch Lãi kỳ)' },
              { col: 'Trạng thái', f: 'Đã trả · Đến hạn trả (qua Ngày trả lãi, chưa ghi trả) · Kỳ hiện tại · Dự kiến' },
              { col: 'Đi đâu', f: 'Lãi kỳ của kỳ đang chạy ⇒ cột Lãi kỳ này ở tab Khế ước vay và tab Lịch đến hạn; lãi không ảnh hưởng hạn mức' },
            ]}
            note="Thao tác: bấm 1 dòng xem các đoạn tính lãi."
          />
        }
      >
        <div className="flex flex-wrap items-center gap-2 px-3 py-2 border-b border-slate-200 text-[12px]">
          <span className="relative max-md:w-full">
            <Search size={13} className="absolute left-2 top-1/2 -translate-y-1/2 text-slate-400" />
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Tìm số khế ước, mục đích…" className={`${erp.input} h-7 w-56 max-md:w-full pl-7`} data-testid="ln-int-search" />
          </span>
          <Filter label="Ngân hàng" value={fBank} onChange={setFBank} all="Tất cả" options={o.banks} />
          <Filter label="Đơn vị" value={fEnt} onChange={setFEnt} all="Tất cả" options={o.ents} />
          <Filter
            label="Trạng thái"
            value={fState}
            onChange={setFState}
            all="Tất cả"
            options={[{ value: 'unpaid', label: 'Chưa trả (đến hạn + kỳ hiện tại)' }, ...(Object.keys(INTEREST_CLS) as InterestState[]).map((x) => ({ value: x, label: x }))]}
            testid="ln-int-state"
          />
          {focus && (
            <span className="inline-flex items-center gap-1 rounded-[3px] border border-[#b9d0ec] bg-[#eef4fb] px-1.5 py-0.5" data-testid="ln-int-focus">
              Khế ước <b>{loanLabel(focus)}</b> · {bankCode(focus.bankId)} · {entityCode(focus.entityId)}
              <button type="button" className="text-slate-400 hover:text-rose-600 cursor-pointer" onClick={() => setFLoan('')} title="Xem tất cả khế ước">
                <X size={11} />
              </button>
            </span>
          )}
          <span className="ml-auto text-slate-500">{grid.rows.length} kỳ</span>
          {grid.chooser}
        </div>
        {grid.bar}
        <div className="overflow-auto">
          <GridTable
            grid={grid}
            testid="ln-int-table"
            rowKey={rowKey}
            rowProps={(r) => ({ className: `cursor-pointer ${r.p.state === 'Đến hạn trả' ? '!bg-rose-50/60' : sel.includes(rowKey(r)) ? '!bg-[#eef4fb]' : ''}`, onClick: () => setView(r), testid: `ln-int-row-${r.l.id}-${r.p.no}` })}
            empty="Không có kỳ lãi phù hợp."
            footLabel={(rs) => `TỔNG (${rs.length} kỳ)`}
          />
        </div>
      </Panel>
      <Panel
        title="Đổi lãi suất"
        icon={Percent}
        noPad
        actions={
          <Btn variant="primary" icon={Plus} className="h-7" onClick={() => setRateNew(true)} data-testid="ln-rate-add">
            Đổi lãi suất
          </Btn>
        }
        footer="Lãi suất đổi giữa kỳ áp dụng từ ngày hiệu lực: kỳ lãi chứa ngày đó cắt thêm 1 đoạn, các kỳ sau tính theo lãi suất mới. Xoá 1 lần đổi ⇒ tính lại lãi. Lấy theo bộ lọc Ngân hàng / Đơn vị ở trên."
      >
        <div className="overflow-auto">
          <table className={erp.table} data-testid="ln-rate-table">
            <thead>
              <tr>
                {['Ngân hàng', 'Đơn vị', 'Số khế ước', 'Ngày hiệu lực', 'Lãi suất cũ', 'Lãi suất mới', 'Văn bản / ghi chú', 'Người ghi', 'Thao tác'].map((h, i) => (
                  <th key={h} className={`${erp.th} border-t-0 ${i === 0 ? 'border-l-0' : ''} ${i === 8 ? 'border-r-0' : ''} ${i <= 1 ? 'text-center' : i === 4 || i === 5 ? 'text-right' : 'text-left'}`}>
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {changes.map(({ l, c, prev }) => (
                <tr key={c.id} className={erp.tr} data-testid={`ln-rate-row-${c.id}`}>
                  <td className={`${erp.td} border-l-0 text-center font-semibold text-slate-700`} title={bankName(l.bankId)}>
                    {bankCode(l.bankId)}
                  </td>
                  <td className={`${erp.td} text-center font-semibold text-slate-700`} title={entityName(l.entityId)}>
                    {entityCode(l.entityId)}
                  </td>
                  <td className={`${erp.td} ${erp.code}`}>{loanLabel(l)}</td>
                  <td className={`${erp.td} text-center`}>{dmy(c.date)}</td>
                  <td className={`${erp.td} ${erp.num}`}>{prev}%</td>
                  <td className={`${erp.td} ${erp.num} font-semibold`}>{c.rate}%</td>
                  <td className={erp.td}>{c.note}</td>
                  <td className={`${erp.td} whitespace-nowrap text-slate-500`}>{c.by}</td>
                  <td className={`${erp.td} border-r-0`}>
                    <Btn
                      variant="danger"
                      icon={Trash2}
                      className="!h-6 !px-2 text-[11.5px]"
                      title="Xoá lần đổi lãi suất"
                      onClick={() => {
                        loanActions.removeRateChange(l.id, c.id, ACTOR);
                        flash('Đã xoá lần đổi lãi suất — tính lại lãi');
                      }}
                    />
                  </td>
                </tr>
              ))}
              {!changes.length && (
                <tr>
                  <td colSpan={9} className={`${erp.td} border-x-0 text-center text-slate-400 py-4`}>
                    Chưa có lần đổi lãi suất nào.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </Panel>
      <MonthSummary rows={all.filter((r) => (!fLoan || r.l.id === fLoan) && (!fBank || r.l.bankId === fBank) && (!fEnt || r.l.entityId === fEnt))} />
      {pay && (
        <PayInterestModal
          loan={pay.l}
          period={pay.p}
          onClose={() => setPay(null)}
          onSaved={(m) => {
            setPay(null);
            flash(m);
          }}
        />
      )}
      {bulk && (
        <BulkPayModal
          list={bulk}
          onClose={() => setBulk(null)}
          onSaved={(m) => {
            setBulk(null);
            setSel([]);
            flash(m);
          }}
        />
      )}
      {view && <PeriodModal row={view} onClose={() => setView(null)} />}
      {rateNew && (
        <RateModal
          loans={openLoans}
          onClose={() => setRateNew(false)}
          onSaved={(m) => {
            setRateNew(false);
            flash(m);
          }}
        />
      )}
    </>
  );
};
