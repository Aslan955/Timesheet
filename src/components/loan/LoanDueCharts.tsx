/**
 * Khế ước vay › tab "Biểu đồ" (anh Nam 22/12/2026, theo mẫu ảnh anh gửi).
 *  - Bộ lọc: Cách chọn thời gian (Theo năm 01–12 / Theo năm tài chính 04/N – 03/N+1 / 12 tháng tới), Năm có dữ liệu, Ngân hàng, Đơn vị.
 *  - 3 ô số: Gốc vay đến hạn · Tiết kiệm đến hạn tất toán · Bảo lãnh đến hạn tất toán — bấm 1 ô để phần từng ngày đổi sang loại đó.
 *  - 3 biểu đồ cột theo tháng (tỷ đồng) hiện cùng lúc, mỗi loại 1 biểu đồ — bấm 1 cột tháng ⇒ biểu đồ từng ngày của loại và tháng đó
 *    ⇒ bấm 1 ngày ⇒ bảng chi tiết chỉ còn ngày đó.
 *  - Ngay dưới biểu đồ từng ngày: bảng "Chi tiết đến hạn · tháng / ngày · n khoản" thu gọn / mở (▼), phân trang 10 / 20 / 50 / 100.
 * Nguồn: Gốc vay = Dư nợ còn lại của khế ước tại Ngày đến hạn (khế ước đã tất toán không tính) — tab Khế ước vay.
 *        Tiết kiệm = tài sản loại Sổ tiết kiệm chưa giải chấp, theo Ngày đến hạn, số tiền = Giá trị định giá — tab Tài sản đảm bảo.
 *        Bảo lãnh = bảo lãnh / LC chưa tất toán, theo Ngày hết hạn, số tiền = Giá trị — tab Bảo lãnh / LC.
 * Vẽ bằng HTML/CSS (không thêm thư viện), dùng chung ô ghi chú của Công nợ phải thu.
 * Màu / khung theo phong cách màn Mục tiêu kinh doanh (anh Nam 22/12/2026): khung bo tròn tiêu đề dải màu (SoftPanel), cột tô gradient
 * xanh dương #3b82f6→#1d4ed8 / xanh lá #10b981→#047857 / tím #8b5cf6→#6d28d9, lưới nét đứt, ô số nền trắng viền trên màu (không đổ bóng màu).
 */
import React, { useMemo, useState } from 'react';
import { SoftPanel as Panel, softErp as erp } from '../erp/Soft';
import { PagedRows } from '../erp/Paging';
import { TipRow, niceMax, useTip } from '../ReceivableCharts';
import { bankCode, bankName, dmy, entityCode, entityName, guaranteeActive, guaranteeName, money, outstanding, todayIso, useLoans } from '../../business/loanStore';

type Metric = 'loan' | 'saving' | 'bl';
const M: Record<Metric, { label: string; color: string; dark: string; text: string; unit: string; foot: string; listTitle: string; codeHead: string; amtHead: string }> = {
  loan: {
    label: 'Gốc vay đến hạn',
    color: '#3b82f6',
    dark: '#1d4ed8',
    text: '#1d4ed8',
    unit: 'khoản đến hạn',
    foot: 'Cộng số gốc còn phải trả (Dư nợ) theo Ngày đến hạn của từng khế ước vay; khế ước đã tất toán không tính.',
    listTitle: 'Khế ước vay đến hạn',
    codeHead: 'Khế ước',
    amtHead: 'Gốc còn phải trả (đồng)',
  },
  saving: {
    label: 'Tiết kiệm đến hạn tất toán',
    color: '#10b981',
    dark: '#047857',
    text: '#047857',
    unit: 'khoản đến hạn',
    foot: 'Cộng Giá trị định giá của tài sản loại Sổ tiết kiệm chưa giải chấp, theo Ngày đến hạn của sổ.',
    listTitle: 'Sổ tiết kiệm đến hạn',
    codeHead: 'Sổ tiết kiệm',
    amtHead: 'Số tiền đến hạn (đồng)',
  },
  bl: {
    label: 'Bảo lãnh đến hạn tất toán',
    color: '#8b5cf6',
    dark: '#6d28d9',
    text: '#6d28d9',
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

const SEL = `${erp.input} min-w-[160px]`;
const FilterBox: React.FC<{ label: string; children: React.ReactNode }> = ({ label, children }) => (
  <label className="flex flex-col gap-1 text-[12px] font-semibold text-slate-600">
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
  const monthsOf = (m: Metric) =>
    months.map((k) => {
      const xs = inPeriod.filter((x) => x.metric === m && ym(x.date) === k);
      return { k, v: xs.reduce((t, x) => t + x.amount, 0), n: xs.length };
    });
  const byMonth = monthsOf(metric);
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
    <div className="space-y-3 rounded-[14px] p-3 border border-sky-100" style={{ background: 'linear-gradient(135deg,#eaf3ff 0%,#f6f3ff 55%,#ecfdf5 100%)' }} data-testid="ln-charts">
      {/* Bộ lọc */}
      <div className="bg-white border border-sky-100 rounded-[12px] px-4 py-3 flex flex-wrap items-end gap-3">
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
            <select className={`${erp.input} min-w-[110px]`} value={year} onChange={(e) => (setYearPick(Number(e.target.value)), setMonthPick(null))} data-testid="ln-ch-year">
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
              className={`text-left rounded-[10px] bg-white border border-slate-100 px-4 py-3 cursor-pointer select-none ${on ? 'ring-2 ring-offset-1' : 'hover:border-sky-200'}`}
              style={{ borderTop: `3px solid ${M[k].color}`, ...(on ? ({ '--tw-ring-color': M[k].color } as React.CSSProperties) : {}) }}
              aria-pressed={on}
              data-testid={`ln-ch-kpi-${k}`}
            >
              <span className="flex items-center justify-between gap-2 text-[12.5px] font-semibold text-slate-600">
                {M[k].label}
                {on && <span className="shrink-0 px-2 py-px rounded-full text-[10.5px] font-bold text-white" style={{ background: M[k].color }}>Đang xem từng ngày</span>}
              </span>
              <span className="block mt-1 text-[30px] leading-9 font-extrabold tabular-nums" style={{ color: M[k].text }}>
                {ty(s.v)} tỷ
              </span>
              <span className="block text-[11.5px] text-slate-500">
                {s.n} {M[k].unit}
              </span>
            </button>
          );
        })}
      </div>

      {/* Theo tháng — hiện cùng lúc 3 biểu đồ (anh Nam 22/12/2026); bấm cột tháng ở biểu đồ nào thì phần từng ngày bên dưới theo loại đó */}
      {(Object.keys(M) as Metric[]).map((k) => {
        const rows = monthsOf(k);
        return (
          <Panel
            key={k}
            title={`${M[k].label} theo tháng`}
            noPad
            actions={<span className="px-2.5 py-0.5 rounded-full border border-sky-200 bg-white text-[11px] font-bold text-[#1d4ed8]">{bankText}</span>}
            footer={`${M[k].foot} Bấm 1 cột tháng để xem từng ngày.`}
          >
            <p className="px-4 pt-2.5 text-[11.5px] text-slate-500">{periodText}</p>
            {rows.some((b) => b.n > 0) ? (
              <Bars
                testid={`ln-ch-month-${k}`}
                color={M[k].color}
                dark={M[k].dark}
                bars={rows.map((b) => ({ key: b.k, label: mLabel(b.k), v: b.v, n: b.n, tip: `Tháng ${mLong(b.k)}` }))}
                active={k === metric ? month : null}
                onPick={(x) => (setMetric(k), setMonthPick(x), setDayPick(null))}
                unit={M[k].unit}
              />
            ) : (
              <p className="py-8 text-center text-[12px] text-slate-400">Không có khoản đến hạn trong kỳ này.</p>
            )}
          </Panel>
        );
      })}

      {/* Theo ngày + bảng chi tiết đến hạn (thu gọn / mở) — theo mẫu "báo cáo số 2" anh Nam gửi 22/12/2026 */}
      <Panel title={`Chi tiết từng ngày · ${cur.label} · ${mLong(month)}`} noPad footer={day ? 'Đang xem 1 ngày — bấm lại cột ngày đó để xem cả tháng. ĐVT bảng: đồng.' : 'Bấm 1 cột ngày để bảng chi tiết chỉ còn ngày đó. ĐVT bảng: đồng.'}>
        <p className="px-4 pt-2.5 text-[11.5px] text-slate-500">
          {ty(monthTotal)} tỷ đồng · {daysWith} ngày có khoản đến hạn
        </p>
        <Bars
          testid="ln-ch-day"
          color={cur.color}
          dark={cur.dark}
          compact
          bars={byDay.map((b) => ({ key: b.d, label: b.d.slice(8, 10), v: b.v, n: b.n, tip: `Ngày ${dmy(b.d)}` }))}
          active={day}
          onPick={(k) => setDayPick(day === k ? null : k)}
          unit={cur.unit}
        />
        <div className="border-t border-sky-100">
          <button
            type="button"
            onClick={() => setOpenList((v) => !v)}
            className="w-full flex items-center gap-1.5 px-4 py-2 text-left text-[12.5px] font-bold text-[#1e3a5f] hover:bg-sky-50 cursor-pointer"
            aria-expanded={openList}
            data-testid="ln-ch-list-toggle"
          >
            <span className="w-3 text-[10px] text-slate-500">{openList ? '▼' : '▶'}</span>
            Chi tiết đến hạn · {day ? dmy(day) : mLong(month)} · {list.length} khoản
          </button>
          {openList && (
            <div className="overflow-auto px-4 pb-3">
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
  dark: string;
  unit: string;
  compact?: boolean;
  testid?: string;
}> = ({ bars, active, onPick, color, dark, unit, compact, testid }) => {
  const tip = useTip();
  const max = niceMax(Math.max(...bars.map((b) => b.v), 0) / B) * B;
  const ticks = [0, 0.25, 0.5, 0.75, 1].map((f) => f * max);
  const H = compact ? 150 : 160;
  return (
    <div ref={tip.ref} className="relative px-4 pt-6 pb-3" onMouseLeave={tip.hide} data-testid={testid}>
      <div className="flex">
        {/* Trục tung */}
        <div className="relative w-8 shrink-0" style={{ height: H }}>
          {ticks.map((t) => (
            <span key={t} className="absolute right-1.5 text-[10.5px] text-slate-500 tabular-nums" style={{ bottom: `${(t / max) * 100}%`, transform: 'translateY(50%)' }}>
              {ty(t, 2)}
            </span>
          ))}
        </div>
        <div className="relative flex-1 min-w-0">
          <div className="relative" style={{ height: H }}>
            {ticks.map((t) => (
              <div key={t} className={`absolute inset-x-0 border-t ${t === 0 ? 'border-slate-300' : 'border-dashed border-slate-200'}`} style={{ bottom: `${(t / max) * 100}%` }} />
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
                    className={`relative flex-1 h-full flex flex-col justify-end items-center cursor-pointer rounded-[6px] ${on ? 'bg-sky-100/70' : 'hover:bg-sky-100/50'}`}
                    aria-label={`${b.tip}: ${ty(b.v)} tỷ`}
                    aria-pressed={on}
                    data-testid={testid ? `${testid}-${b.key}` : undefined}
                  >
                    {b.v > 0 && <span className={`shrink-0 mb-0.5 tabular-nums font-bold ${compact ? 'text-[10px]' : 'text-[11px]'}`} style={{ color: dark }}>{ty(b.v)}</span>}
                    <span className={`block shrink-0 ${compact ? 'w-[60%] max-w-[22px] rounded-t-[4px]' : 'w-[52%] max-w-[46px] rounded-t-[6px]'}`} style={{ height: `${h}%`, minHeight: b.v > 0 ? 3 : 0, background: `linear-gradient(180deg, ${color}, ${dark})`, opacity: active && !on ? 0.8 : 1 }} />
                  </button>
                );
              })}
            </div>
          </div>
          <div className="flex">
            {bars.map((b) => (
              <span key={b.key} className={`flex-1 text-center pt-1 tabular-nums ${compact ? 'text-[10.5px]' : 'text-[11.5px]'} ${b.key === active ? 'font-bold text-[#1d4ed8]' : 'text-slate-600'}`}>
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
