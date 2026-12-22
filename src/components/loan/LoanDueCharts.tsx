/**
 * Khế ước vay › tab "Biểu đồ" (anh Nam 22/12/2026, theo mẫu ảnh anh gửi).
 *  - Bộ lọc: Cách chọn thời gian (Theo năm 01–12 / Theo năm tài chính 04/N – 03/N+1 / 12 tháng tới), Năm có dữ liệu, Ngân hàng, Đơn vị.
 *  - 3 ô số: Gốc vay đến hạn · Tiết kiệm đến hạn tất toán · Bảo lãnh đến hạn tất toán — bấm 1 ô để đổi số liệu của các biểu đồ bên dưới.
 *  - Biểu đồ cột theo tháng (tỷ đồng) — bấm 1 cột tháng ⇒ biểu đồ từng ngày của tháng đó ⇒ bấm 1 ngày ⇒ danh sách chỉ còn ngày đó.
 *  - Ngay dưới biểu đồ từng ngày: bảng "Chi tiết đến hạn · tháng / ngày · n khoản" thu gọn / mở (▼), phân trang 10 / 20 / 50 / 100.
 * Nguồn: Gốc vay = Dư nợ còn lại của khế ước tại Ngày đến hạn (khế ước đã tất toán không tính) — tab Khế ước vay.
 *        Tiết kiệm = tài sản loại Sổ tiết kiệm chưa giải chấp, theo Ngày đến hạn, số tiền = Giá trị định giá — tab Tài sản đảm bảo.
 *        Bảo lãnh = bảo lãnh / LC chưa tất toán, theo Ngày hết hạn, số tiền = Giá trị — tab Bảo lãnh / LC.
 * Vẽ bằng HTML/CSS (không thêm thư viện), dùng chung ô ghi chú của Công nợ phải thu.
 */
import React, { useMemo, useState } from 'react';
import { Panel, erp } from '../erp/Erp';
import { PagedRows } from '../erp/Paging';
import { TipRow, niceMax, useTip } from '../ReceivableCharts';
import { bankCode, bankName, dmy, entityCode, entityName, guaranteeActive, guaranteeName, money, outstanding, todayIso, useLoans } from '../../business/loanStore';

type Metric = 'loan' | 'saving' | 'bl';
const M: Record<Metric, { label: string; color: string; soft: string; text: string; unit: string; foot: string; listTitle: string; codeHead: string; amtHead: string }> = {
  loan: {
    label: 'Gốc vay đến hạn',
    color: '#2f5fd0',
    soft: '#eef3fd',
    text: '#1e40af',
    unit: 'khoản đến hạn',
    foot: 'Cộng số gốc còn phải trả (Dư nợ) theo Ngày đến hạn của từng khế ước vay; khế ước đã tất toán không tính.',
    listTitle: 'Khế ước vay đến hạn',
    codeHead: 'Khế ước',
    amtHead: 'Gốc còn phải trả (đồng)',
  },
  saving: {
    label: 'Tiết kiệm đến hạn tất toán',
    color: '#0f8a6a',
    soft: '#ecf8f3',
    text: '#0f6e56',
    unit: 'khoản đến hạn',
    foot: 'Cộng Giá trị định giá của tài sản loại Sổ tiết kiệm chưa giải chấp, theo Ngày đến hạn của sổ.',
    listTitle: 'Sổ tiết kiệm đến hạn',
    codeHead: 'Sổ tiết kiệm',
    amtHead: 'Số tiền đến hạn (đồng)',
  },
  bl: {
    label: 'Bảo lãnh đến hạn tất toán',
    color: '#b5650d',
    soft: '#fdf4ea',
    text: '#8a4b08',
    unit: 'khoản đến hạn',
    foot: 'Cộng Giá trị bảo lãnh / LC chưa tất toán, theo Ngày hết hạn.',
    listTitle: 'Bảo lãnh / LC đến hạn',
    codeHead: 'Bảo lãnh / LC',
    amtHead: 'Giá trị (đồng)',
  },
};
type Item = { id: string; metric: Metric; date: string; amount: number; bankId: string; entityIds: string[]; title: string; sub: string };
type Mode = 'year' | 'fy' | 'next12';
const MODES: { key: Mode; label: string }[] = [
  { key: 'year', label: 'Theo năm' },
  { key: 'fy', label: 'Theo năm tài chính' },
  { key: 'next12', label: '12 tháng tới' },
];
const B = 1e9;
/** Tỷ đồng, dấu phẩy thập phân như mẫu: 10,95 · 133,35. */
const ty = (v: number, d = 2) => (v / B).toLocaleString('vi-VN', { maximumFractionDigits: d });
const ym = (iso: string) => iso.slice(0, 7);
const addMonth = (key: string, n: number) => {
  const [y, m] = key.split('-').map(Number);
  const d = new Date(y, m - 1 + n, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
};
const mLabel = (key: string) => `${key.slice(5, 7)}/${key.slice(2, 4)}`;
const mLong = (key: string) => `${key.slice(5, 7)}/${key.slice(0, 4)}`;
/** Năm tài chính của 1 ngày: 04/N – 03/N+1 ⇒ N. */
const fyOf = (iso: string) => (Number(iso.slice(5, 7)) >= 4 ? Number(iso.slice(0, 4)) : Number(iso.slice(0, 4)) - 1);

const SEL = `${erp.input} h-8 min-w-[150px]`;
const FilterBox: React.FC<{ label: string; children: React.ReactNode }> = ({ label, children }) => (
  <label className="flex flex-col gap-1 text-[11.5px] text-slate-500">
    {label}
    {children}
  </label>
);

export const LoanDueCharts: React.FC = () => {
  const st = useLoans();
  const today = todayIso();
  // ---------- Dữ liệu ----------
  const all = useMemo<Item[]>(() => {
    const out: Item[] = [];
    st.loans
      .filter((l) => !l.deletedAt && l.dueDate && outstanding(l) > 0)
      .forEach((l) =>
        out.push({ id: `l-${l.id}`, metric: 'loan', date: l.dueDate, amount: outstanding(l), bankId: l.bankId, entityIds: [l.entityId], title: l.number || '(chưa có số)', sub: l.purpose }),
      );
    st.assets
      .filter((a) => !a.deletedAt && a.type === 'Sổ tiết kiệm' && a.status !== 'Đã giải chấp' && a.maturityDate)
      .forEach((a) =>
        out.push({
          id: `a-${a.id}`,
          metric: 'saving',
          date: a.maturityDate,
          amount: a.value,
          bankId: a.bankId,
          entityIds: a.allocations.map((x) => x.entityId).filter(Boolean),
          title: a.name,
          sub: `${a.owner}${a.status === 'Dự kiến' ? ' · Dự kiến' : ''}`,
        }),
      );
    st.guarantees
      .filter((g) => !g.deletedAt && guaranteeActive(g, today) && g.to)
      .forEach((g) =>
        out.push({
          id: `g-${g.id}`,
          metric: 'bl',
          date: g.to,
          amount: g.amount,
          bankId: g.bankId,
          entityIds: [g.entityId],
          title: `${guaranteeName(g)}${g.number ? ` ${g.number}` : ''}`,
          sub: g.projectCode ? `${g.projectCode} ${g.projectName}` : `Không có mã dự án${g.projectName ? ` · ${g.projectName}` : ''}`,
        }),
      );
    return out;
  }, [st, today]);

  // ---------- Bộ lọc ----------
  const [mode, setMode] = useState<Mode>('year');
  const [bank, setBank] = useState('');
  const [ent, setEnt] = useState('');
  const [metric, setMetric] = useState<Metric>('loan');
  const scoped = all.filter((x) => (!bank || x.bankId === bank) && (!ent || x.entityIds.includes(ent)));
  const years = useMemo(() => [...new Set(scoped.map((x) => (mode === 'fy' ? fyOf(x.date) : Number(x.date.slice(0, 4)))))].sort(), [scoped, mode]);
  // Mặc định: năm của tháng tới (cuối tháng 12 thì mở sẵn năm sau)
  const nowY = mode === 'fy' ? fyOf(today) : Number(addMonth(ym(today), 1).slice(0, 4));
  const [yearPick, setYearPick] = useState<number | null>(null);
  const year = yearPick !== null && years.includes(yearPick) ? yearPick : years.includes(nowY) ? nowY : years.find((y) => y > nowY) ?? years[years.length - 1] ?? nowY;
  const start = mode === 'year' ? `${year}-01` : mode === 'fy' ? `${year}-04` : ym(today);
  const months = Array.from({ length: 12 }, (_, i) => addMonth(start, i));
  const inPeriod = scoped.filter((x) => ym(x.date) >= months[0] && ym(x.date) <= months[11]);
  const periodText = `${mLong(months[0])} – ${mLong(months[11])} · 12 tháng · Tỷ đồng`;

  // ---------- 3 ô số ----------
  const sumOf = (m: Metric) => {
    const xs = inPeriod.filter((x) => x.metric === m);
    return { v: xs.reduce((s, x) => s + x.amount, 0), n: xs.length };
  };
  const cur = M[metric];
  const items = inPeriod.filter((x) => x.metric === metric);

  // ---------- Theo tháng ----------
  const byMonth = months.map((k) => {
    const xs = items.filter((x) => ym(x.date) === k);
    return { k, v: xs.reduce((s, x) => s + x.amount, 0), n: xs.length };
  });
  const [monthPick, setMonthPick] = useState<string | null>(null);
  const firstWithData = byMonth.find((m) => m.v > 0)?.k;
  const month = monthPick && months.includes(monthPick) ? monthPick : months.includes(ym(today)) && byMonth.find((m) => m.k === ym(today))!.v > 0 ? ym(today) : firstWithData ?? months[0];
  const [dayPick, setDayPick] = useState<string | null>(null);
  const [openList, setOpenList] = useState(true);
  const day = dayPick && dayPick.startsWith(month) ? dayPick : null;

  // ---------- Theo ngày của tháng đang chọn ----------
  const [yy, mm] = month.split('-').map(Number);
  const nDays = new Date(yy, mm, 0).getDate();
  const byDay = Array.from({ length: nDays }, (_, i) => {
    const d = `${month}-${String(i + 1).padStart(2, '0')}`;
    const xs = items.filter((x) => x.date === d);
    return { d, v: xs.reduce((s, x) => s + x.amount, 0), n: xs.length };
  });
  const monthTotal = byDay.reduce((s, x) => s + x.v, 0);
  const daysWith = byDay.filter((x) => x.n > 0).length;
  const list = items.filter((x) => (day ? x.date === day : ym(x.date) === month)).sort((a, b) => a.date.localeCompare(b.date) || b.amount - a.amount);
  const listTotal = list.reduce((s, x) => s + x.amount, 0);
  const bankText = bank ? bankName(bank) || bankCode(bank) : 'Tất cả ngân hàng';

  return (
    <div className="space-y-3" data-testid="ln-charts">
      {/* Bộ lọc */}
      <div className="bg-white border border-slate-300 rounded-[3px] px-3 py-2.5 flex flex-wrap items-end gap-3">
        <FilterBox label="Cách chọn thời gian">
          <select className={SEL} value={mode} onChange={(e) => (setMode(e.target.value as Mode), setYearPick(null), setMonthPick(null))} data-testid="ln-ch-mode">
            {MODES.map((x) => (
              <option key={x.key} value={x.key}>
                {x.label}
              </option>
            ))}
          </select>
        </FilterBox>
        {mode !== 'next12' && (
          <FilterBox label={mode === 'fy' ? 'Năm tài chính có dữ liệu' : 'Năm có dữ liệu'}>
            <select className={`${erp.input} h-8 min-w-[100px]`} value={year} onChange={(e) => (setYearPick(Number(e.target.value)), setMonthPick(null))} data-testid="ln-ch-year">
              {(years.length ? years : [year]).map((y) => (
                <option key={y} value={y}>
                  {mode === 'fy' ? `${y} (04/${y} – 03/${y + 1})` : y}
                </option>
              ))}
            </select>
          </FilterBox>
        )}
        <FilterBox label="Ngân hàng">
          <select className={SEL} value={bank} onChange={(e) => (setBank(e.target.value), setMonthPick(null))} data-testid="ln-ch-bank">
            <option value="">Tất cả ngân hàng</option>
            {st.banks.map((b) => (
              <option key={b.id} value={b.id}>
                {b.code} — {b.name}
              </option>
            ))}
          </select>
        </FilterBox>
        <FilterBox label="Đơn vị">
          <select className={SEL} value={ent} onChange={(e) => (setEnt(e.target.value), setMonthPick(null))} data-testid="ln-ch-entity">
            <option value="">Tất cả đơn vị</option>
            {st.entities.map((x) => (
              <option key={x.id} value={x.id}>
                {x.code} — {x.name}
              </option>
            ))}
          </select>
        </FilterBox>
      </div>

      {/* 3 ô số */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
        {(Object.keys(M) as Metric[]).map((k) => {
          const s = sumOf(k);
          const on = k === metric;
          return (
            <button
              key={k}
              type="button"
              onClick={() => (setMetric(k), setMonthPick(null), setDayPick(null))}
              className={`text-left rounded-[4px] border px-4 py-3 cursor-pointer transition-colors ${on ? '' : 'bg-white border-slate-300 hover:border-slate-400'}`}
              style={on ? { borderColor: M[k].color, outline: `1px solid ${M[k].color}`, outlineOffset: -2, background: M[k].soft } : undefined}
              aria-pressed={on}
              data-testid={`ln-ch-kpi-${k}`}
            >
              <span className="flex items-center gap-2 text-[12px] font-semibold text-slate-700">
                <span className="w-2 h-2 rounded-full" style={{ background: M[k].color }} />
                {M[k].label}
              </span>
              <span className="block mt-1 text-[26px] leading-8 font-bold tabular-nums" style={{ color: M[k].text }}>
                {ty(s.v)} tỷ
              </span>
              <span className="block text-[11.5px] text-slate-500">
                {s.n} {M[k].unit}
              </span>
            </button>
          );
        })}
      </div>

      {/* Theo tháng */}
      <Panel
        title={`${cur.label} theo tháng`}
        noPad
        actions={<span className="px-2 py-0.5 rounded-[3px] border border-slate-300 bg-slate-50 text-[11px] font-semibold text-slate-600">{bankText}</span>}
        footer={`${cur.foot} Bấm 1 cột tháng để xem từng ngày.`}
      >
        <p className="px-3 pt-2 text-[11.5px] text-slate-500">{periodText}</p>
        <Bars
          testid="ln-ch-month"
          color={cur.color}
          bars={byMonth.map((b) => ({ key: b.k, label: mLabel(b.k), v: b.v, n: b.n, tip: `Tháng ${mLong(b.k)}` }))}
          active={month}
          onPick={(k) => (setMonthPick(k), setDayPick(null))}
          unit={cur.unit}
        />
      </Panel>

      {/* Theo ngày + bảng chi tiết đến hạn (thu gọn / mở) — theo mẫu "báo cáo số 2" anh Nam gửi 22/12/2026 */}
      <Panel title={`Chi tiết từng ngày · ${mLong(month)}`} noPad footer={day ? 'Đang xem 1 ngày — bấm lại cột ngày đó để xem cả tháng. ĐVT bảng: đồng.' : 'Bấm 1 cột ngày để bảng chi tiết chỉ còn ngày đó. ĐVT bảng: đồng.'}>
        <p className="px-3 pt-2 text-[11.5px] text-slate-500">
          {ty(monthTotal)} tỷ đồng · {daysWith} ngày có khoản đến hạn
        </p>
        <Bars
          testid="ln-ch-day"
          color={cur.color}
          compact
          bars={byDay.map((b) => ({ key: b.d, label: b.d.slice(8, 10), v: b.v, n: b.n, tip: `Ngày ${dmy(b.d)}` }))}
          active={day}
          onPick={(k) => setDayPick(day === k ? null : k)}
          unit={cur.unit}
        />
        <div className="border-t border-slate-200">
          <button
            type="button"
            onClick={() => setOpenList((v) => !v)}
            className="w-full flex items-center gap-1.5 px-3 py-2 text-left text-[12.5px] font-semibold text-slate-800 hover:bg-slate-50 cursor-pointer"
            aria-expanded={openList}
            data-testid="ln-ch-list-toggle"
          >
            <span className="w-3 text-[10px] text-slate-500">{openList ? '▼' : '▶'}</span>
            Chi tiết đến hạn · {day ? dmy(day) : mLong(month)} · {list.length} khoản
          </button>
          {openList && (
            <div className="overflow-auto px-3 pb-3">
              <table className={erp.table} data-testid="ln-ch-list">
                <thead>
                  <tr>
                    {[metric === 'bl' ? 'Ngày hết hạn' : 'Ngày đến hạn', 'Ngân hàng', cur.codeHead, cur.amtHead].map((h, i) => (
                      <th key={h} className={`${erp.th} ${i === 3 ? 'text-right' : 'text-left'}`}>
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {list.length ? (
                    <PagedRows
                      rows={list}
                      render={(x) => (
                        <tr key={x.id} className={erp.tr}>
                          <td className={`${erp.td} whitespace-nowrap`}>
                            {dmy(x.date)}
                            {x.date < today && <span className="ml-1.5 text-[11px] text-rose-600 font-semibold">Quá hạn</span>}
                          </td>
                          <td className={`${erp.td} whitespace-nowrap`} title={bankCode(x.bankId)}>
                            {bankName(x.bankId) || bankCode(x.bankId)}
                          </td>
                          <td className={`${erp.td} min-w-[200px]`} title={[x.sub, x.entityIds.map(entityName).join(', ')].filter(Boolean).join(' · ')}>
                            {x.title}
                            {x.entityIds.length > 0 && <span className="ml-1.5 text-[11px] text-slate-400">{x.entityIds.map(entityCode).join(', ')}</span>}
                          </td>
                          <td className={`${erp.td} ${erp.num} font-semibold`}>{money(x.amount)}</td>
                        </tr>
                      )}
                    />
                  ) : (
                    <tr>
                      <td colSpan={4} className={`${erp.td} text-center text-slate-400 py-6`}>
                        Không có khoản đến hạn trong {day ? 'ngày' : 'tháng'} này.
                      </td>
                    </tr>
                  )}
                </tbody>
                {list.length > 1 && (
                  <tfoot>
                    <tr className={erp.totalRow}>
                      <td colSpan={3} className={`${erp.td} font-bold`}>
                        TỔNG ({list.length} khoản)
                      </td>
                      <td className={`${erp.td} ${erp.num} font-bold`}>{money(listTotal)}</td>
                    </tr>
                  </tfoot>
                )}
              </table>
            </div>
          )}
        </div>
      </Panel>
    </div>
  );
};

/** Biểu đồ cột dọc (tỷ đồng): nhãn số trên đầu cột, cột đang chọn tô nền nhạt + đậm màu. */
const Bars: React.FC<{
  bars: { key: string; label: string; v: number; n: number; tip: string }[];
  active: string | null;
  onPick: (k: string) => void;
  color: string;
  unit: string;
  compact?: boolean;
  testid?: string;
}> = ({ bars, active, onPick, color, unit, compact, testid }) => {
  const tip = useTip();
  const max = niceMax(Math.max(...bars.map((b) => b.v), 0) / B) * B;
  const ticks = [0, 0.25, 0.5, 0.75, 1].map((f) => f * max);
  const H = compact ? 150 : 190;
  return (
    <div ref={tip.ref} className="relative px-3 pt-2 pb-3" onMouseLeave={tip.hide} data-testid={testid}>
      <div className="flex">
        {/* Trục tung */}
        <div className="relative w-8 shrink-0" style={{ height: H }}>
          {ticks.map((t) => (
            <span key={t} className="absolute right-1.5 text-[10.5px] text-slate-400 tabular-nums" style={{ bottom: `${(t / max) * 100}%`, transform: 'translateY(50%)' }}>
              {ty(t, 2)}
            </span>
          ))}
        </div>
        <div className="relative flex-1 min-w-0">
          <div className="relative" style={{ height: H }}>
            {ticks.map((t) => (
              <div key={t} className={`absolute inset-x-0 border-t ${t === 0 ? 'border-slate-400' : 'border-slate-200'}`} style={{ bottom: `${(t / max) * 100}%` }} />
            ))}
            <div className="absolute inset-0 flex">
              {bars.map((b) => {
                const on = b.key === active;
                const h = max > 0 ? (b.v / max) * 100 : 0;
                return (
                  <button
                    key={b.key}
                    type="button"
                    onClick={() => onPick(b.key)}
                    onMouseMove={(e) =>
                      tip.show(
                        e,
                        <>
                          <div className="font-semibold text-slate-800 mb-1">{b.tip}</div>
                          <TipRow color={color} label="Số tiền" value={`${money(b.v)} đ`} />
                          <TipRow label="Quy đổi" value={`${ty(b.v, 3)} tỷ`} />
                          <TipRow label="Số khoản" value={`${b.n} ${unit}`} />
                        </>,
                      )
                    }
                    className={`relative flex-1 h-full flex flex-col justify-end items-center cursor-pointer ${on ? 'bg-[#e8f0fd]' : 'hover:bg-slate-50'}`}
                    aria-label={`${b.tip}: ${ty(b.v)} tỷ`}
                    aria-pressed={on}
                    data-testid={testid ? `${testid}-${b.key}` : undefined}
                  >
                    {b.v > 0 && <span className={`mb-0.5 tabular-nums font-semibold text-slate-700 ${compact ? 'text-[10px]' : 'text-[11px]'}`}>{ty(b.v)}</span>}
                    <span className={`block rounded-t-[3px] ${compact ? 'w-[60%] max-w-[22px]' : 'w-[52%] max-w-[46px]'}`} style={{ height: `${h}%`, minHeight: b.v > 0 ? 2 : 0, background: color, opacity: active && !on ? 0.72 : 1 }} />
                  </button>
                );
              })}
            </div>
          </div>
          <div className="flex">
            {bars.map((b) => (
              <span key={b.key} className={`flex-1 text-center pt-1 tabular-nums ${compact ? 'text-[10.5px]' : 'text-[11.5px]'} ${b.key === active ? 'font-bold text-[#1f5fa8] underline' : 'text-slate-600'}`}>
                {b.label}
              </span>
            ))}
          </div>
        </div>
      </div>
      {tip.node}
    </div>
  );
};
