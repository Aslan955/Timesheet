/**
 * Khế ước vay › tab "Biểu đồ" (anh Nam 22/12/2026, theo mẫu ảnh anh gửi).
 *  - Biểu đồ tháng luôn đủ 12 cột (12 tháng). Mặc định tháng đầu tiên = tháng hiện tại.
 *  - Cách chọn thời gian: Thời gian tùy chọn (Từ tháng → Đến tháng; đổi 1 đầu thì đầu kia tự dời để luôn đủ 12 tháng) / Theo năm (01–12).
 *    Từ tháng / Đến tháng gõ tay mm/yyyy (gõ tắt 0227 ⇒ 02/2027) hoặc bấm biểu tượng lịch, như ô ngày ở Công nợ phải thu (anh Nam 22/12/2026).
 *  - 3 ô số: Gốc vay đến hạn · Tiết kiệm đến hạn tất toán · Bảo lãnh đến hạn tất toán — bấm 1 ô để cả 3 biểu đồ đổi sang loại đó.
 *  - Biểu đồ 1: đến hạn theo 12 tháng. Biểu đồ 2: theo ngày của tháng hiện tại (bấm cột tháng ở biểu đồ 1 để đổi tháng).
 *    Biểu đồ 3: theo ngày của cùng tháng, tách màu theo từng ngân hàng.
 *  - Bộ lọc: Cách chọn thời gian, Năm / Từ tháng – Đến tháng, Ngân hàng.
 *  - Dưới biểu đồ 2: bảng "Chi tiết đến hạn · tháng / ngày · n khoản" thu gọn / mở (▼), phân trang 10 / 20 / 50 / 100; bấm 1 cột ngày để lọc.
 * Nguồn: Gốc vay = Giá trị vay − các lần trả gốc có ngày ≤ Ngày đến hạn (Q-993); khế ước quá hạn trả muộn thì trừ từ ngày trả đó — tab Khế ước vay.
 *        Tiết kiệm = tài sản loại Sổ tiết kiệm chưa giải chấp, theo Ngày đến hạn, số tiền = Giá trị định giá — tab Tài sản đảm bảo.
 *        Bảo lãnh = bảo lãnh / LC chưa tất toán, theo Ngày hết hạn, số tiền = Giá trị — tab Bảo lãnh / LC.
 * Vẽ bằng HTML/CSS (không thêm thư viện), dùng chung ô ghi chú của Công nợ phải thu.
 * Giao diện làm đúng theo ảnh mẫu anh Nam gửi 22/12/2026: ô số nền loang nhạt có chấm vuông màu, ô đang chọn viền xanh đáy đậm; khung trắng bo tròn,
 * tiêu đề + dòng phụ, chú thích nằm trong khung; cột đang chọn tô nền cả nhãn tháng, tháng / ngày trống có vạch mảnh.
 */
import React, { useEffect, useMemo, useState } from 'react';
import { softErp as erp } from '../erp/Soft';
import { MonthPickerButton } from '../erp/MonthPicker';
import { PagedRows } from '../erp/Paging';
import { TipRow, niceMax, useTip } from '../ReceivableCharts';
import { bankCode, bankName, dmy, guaranteeActive, guaranteeName, money, outstanding, todayIso, useLoans } from '../../business/loanStore';

type Metric = 'loan' | 'saving' | 'bl';
/** Màu theo ảnh mẫu: top → bottom = gradient cột; on* = cột đang chọn; tint = nền loang của ô số. */
const M: Record<Metric, { label: string; top: string; bottom: string; onTop: string; onBottom: string; text: string; tint: string; foot: string; codeHead: string; amtHead: string }> = {
  loan: {
    label: 'Gốc vay đến hạn',
    top: '#86a5ff',
    bottom: '#4c6bdb',
    onTop: '#4c6bdb',
    onBottom: '#2f46a8',
    text: '#3049b0',
    tint: 'linear-gradient(110deg,#eef3ff 0%,#ffffff 75%)',
    foot: 'Cộng số gốc còn phải trả theo ngày đến hạn của từng kỳ vay.',
    codeHead: 'Khế ước',
    amtHead: 'Gốc còn phải trả (đồng)',
  },
  saving: {
    label: 'Tiết kiệm đến hạn tất toán',
    top: '#5cc9ad',
    bottom: '#1c8f76',
    onTop: '#1c8f76',
    onBottom: '#0d5f4d',
    text: '#0f766e',
    tint: 'linear-gradient(110deg,#e6f7f1 0%,#ffffff 75%)',
    foot: 'Cộng số tiền tiết kiệm theo ngày đến hạn của từng sổ.',
    codeHead: 'Sổ tiết kiệm',
    amtHead: 'Số tiền đến hạn (đồng)',
  },
  bl: {
    label: 'Bảo lãnh đến hạn tất toán',
    top: '#e3a661',
    bottom: '#b06a22',
    onTop: '#b06a22',
    onBottom: '#7c4312',
    text: '#96561a',
    tint: 'linear-gradient(110deg,#fff1df 0%,#ffffff 75%)',
    foot: 'Cộng giá trị bảo lãnh chưa tất toán theo ngày hết hạn của từng thư bảo lãnh.',
    codeHead: 'Bảo lãnh / LC',
    amtHead: 'Giá trị (đồng)',
  },
};
type Item = { id: string; metric: Metric; date: string; amount: number; bankId: string; title: string };
type Mode = 'range' | 'year';
const MODES: { key: Mode; label: string }[] = [
  { key: 'year', label: 'Theo năm' },
  { key: 'range', label: 'Thời gian tùy chọn' },
];
/** Màu ngân hàng ở biểu đồ 3 — cố định theo thứ tự ở Danh mục (lọc không đổi màu); bảng màu đã kiểm tra cho người mù màu. Từ ngân hàng thứ 9: xám. */
const BANK_COLORS = ['#257de0', '#f47230', '#00b894', '#f2a600', '#ee7fac', '#008a17', '#6a4ce2', '#ec4647'];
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

const SEL = `${erp.input} min-w-[160px]`;
const FilterBox: React.FC<{ label: string; children: React.ReactNode }> = ({ label, children }) => (
  <label className="flex flex-col gap-1 text-[12px] font-semibold text-slate-600">
    {label}
    {children}
  </label>
);

/** Đọc tháng gõ tay: "02/2027", "2/27", "0227" (tự chèn "/") ⇒ 2027-02; sai ⇒ null. */
const parseMonth = (raw: string, min: string, max: string): string | null => {
  const m = raw.trim().match(/^(\d{1,2})\/(\d{2}|\d{4})$/);
  if (!m) return null;
  const mm = Number(m[1]);
  const y = m[2].length === 2 ? 2000 + Number(m[2]) : Number(m[2]);
  if (mm < 1 || mm > 12) return null;
  const v = `${String(y).padStart(4, '0')}-${String(mm).padStart(2, '0')}`;
  return v >= min && v <= max ? v : null;
};
/** 12 tháng đang xem luôn nằm trong 01/2000 – 12/2099 (Q-994). */
const FROM_MIN = '2000-01';
const FROM_MAX = '2099-01';
const TO_MIN = '2000-12';
const TO_MAX = '2099-12';
/** Ô tháng gõ tay mm/yyyy + nút lịch. Áp dụng khi Enter / rời ô; bỏ trống ⇒ giữ tháng cũ; sai ⇒ viền đỏ, biểu đồ không đổi. */
const MonthText: React.FC<{ value: string; onChange: (ym: string) => void; title: string; testid: string; min: string; max: string }> = ({ value, onChange, title, testid, min, max }) => {
  const [text, setText] = useState(mLong(value));
  const [bad, setBad] = useState(false);
  const reset = () => (setText(mLong(value)), setBad(false));
  useEffect(reset, [value]);
  const commit = () => {
    if (!text.trim()) return reset();
    const v = parseMonth(text, min, max);
    if (!v) return setBad(true);
    setBad(false);
    setText(mLong(v));
    if (v !== value) onChange(v);
  };
  return (
    <span className="relative block w-[140px]">
      <input
        value={text}
        maxLength={7}
        inputMode="numeric"
        placeholder="mm/yyyy"
        title={bad ? 'Nhập đúng dạng mm/yyyy, ví dụ 02/2027' : title}
        aria-invalid={bad}
        onFocus={(e) => e.currentTarget.select()}
        onChange={(e) => {
          const t = e.target.value.replace(/[^\d/]/g, '');
          setText(!t.includes('/') && t.length > 2 ? `${t.slice(0, 2)}/${t.slice(2)}` : t);
          setBad(false);
        }}
        onBlur={commit}
        onKeyDown={(e) => (e.key === 'Enter' ? e.currentTarget.blur() : e.key === 'Escape' && reset())}
        className={`${erp.inputFull} pr-9 tabular-nums ${bad ? '!border-rose-400 !bg-rose-50' : ''}`}
        data-testid={testid}
      />
      <MonthPickerButton value={value} onChange={(v) => (reset(), v && v !== value && onChange(v))} min={min} max={max} className="absolute right-2 top-1/2 -translate-y-1/2" />
    </span>
  );
};

export const LoanDueCharts: React.FC = () => {
  const st = useLoans();
  const today = todayIso();
  // ---------- Dữ liệu ----------
  const all = useMemo<Item[]>(() => {
    const out: Item[] = [];
    st.loans
      .filter((l) => !l.deletedAt && l.dueDate)
      // Dư nợ tại ngày đến hạn; khế ước đã quá hạn thì trừ thêm lần trả muộn đã tới ngày
      .map((l) => ({ l, rest: outstanding(l, l.dueDate > today ? l.dueDate : today) }))
      .filter((x) => x.rest > 0)
      .forEach(({ l, rest }) => out.push({ id: `l-${l.id}`, metric: 'loan', date: l.dueDate, amount: rest, bankId: l.bankId, title: l.number || '(chưa có số)' }));
    st.assets
      .filter((a) => !a.deletedAt && a.type === 'Sổ tiết kiệm' && a.status !== 'Đã giải chấp' && a.maturityDate)
      .forEach((a) =>
        out.push({
          id: `a-${a.id}`,
          metric: 'saving',
          date: a.maturityDate,
          amount: a.value,
          bankId: a.bankId,
          title: a.name,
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
          title: `${guaranteeName(g)}${g.number ? ` ${g.number}` : ''}`,
        }),
      );
    return out;
  }, [st, today]);

  // ---------- Bộ lọc ----------
  const [mode, setMode] = useState<Mode>('range');
  /** Tháng đầu của kỳ tùy chọn — mặc định tháng hiện tại; tháng cuối luôn = tháng đầu + 11. */
  const [from, setFrom] = useState(ym(today));
  const [bank, setBank] = useState('');
  const [metric, setMetric] = useState<Metric>('loan');
  const scoped = all.filter((x) => !bank || x.bankId === bank);
  const years = useMemo(() => [...new Set(scoped.map((x) => Number(x.date.slice(0, 4))))].sort(), [scoped]);
  // Mặc định: năm của tháng tới (cuối tháng 12 thì mở sẵn năm sau)
  const nowY = Number(addMonth(ym(today), 1).slice(0, 4));
  const [yearPick, setYearPick] = useState<number | null>(null);
  const year = yearPick !== null && years.includes(yearPick) ? yearPick : years.includes(nowY) ? nowY : years.find((y) => y > nowY) ?? years[years.length - 1] ?? nowY;
  const start = mode === 'year' ? `${year}-01` : from;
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
    return { k, v: xs.reduce((t, x) => t + x.amount, 0), n: xs.length };
  });
  const [monthPick, setMonthPick] = useState<string | null>(null);
  const firstWithData = byMonth.find((m) => m.v > 0)?.k;
  const month = monthPick && months.includes(monthPick) ? monthPick : months.includes(ym(today)) ? ym(today) : firstWithData ?? months[0];
  const [dayPick, setDayPick] = useState<string | null>(null);
  const [openList, setOpenList] = useState(true);
  const day = dayPick && dayPick.startsWith(month) ? dayPick : null;

  // ---------- Theo ngày của tháng đang chọn ----------
  const [yy, mm] = month.split('-').map(Number);
  const nDays = new Date(yy, mm, 0).getDate();
  const byDay = Array.from({ length: nDays }, (_, i) => {
    const d = `${month}-${String(i + 1).padStart(2, '0')}`;
    const xs = items.filter((x) => x.date === d);
    const segs = st.banks
      .map((b, k) => ({ key: b.id, label: b.code, color: BANK_COLORS[k] || '#94a3b8', v: xs.filter((x) => x.bankId === b.id).reduce((s, x) => s + x.amount, 0) }))
      .filter((g) => g.v > 0);
    return { d, v: xs.reduce((s, x) => s + x.amount, 0), n: xs.length, segs };
  });
  const byBank = st.banks
    .map((b, k) => ({ id: b.id, code: b.code, name: b.name, color: BANK_COLORS[k] || '#94a3b8', v: byDay.reduce((s, x) => s + (x.segs.find((g) => g.key === b.id)?.v || 0), 0) }))
    .filter((b) => b.v > 0);
  const monthTotal = byDay.reduce((s, x) => s + x.v, 0);
  const daysWith = byDay.filter((x) => x.n > 0).length;
  const list = items.filter((x) => (day ? x.date === day : ym(x.date) === month)).sort((a, b) => a.date.localeCompare(b.date) || b.amount - a.amount);
  const bankText = bank ? bankName(bank) || bankCode(bank) : 'Tất cả ngân hàng';

  return (
    <div className="space-y-3 rounded-[14px] p-3 bg-[#edf3fb]" data-testid="ln-charts">
      {/* Bộ lọc */}
      <div className="bg-white border border-[#dde6f3] rounded-[12px] px-4 py-3 flex flex-wrap items-end gap-3">
        <FilterBox label="Cách chọn thời gian">
          <select className={SEL} value={mode} onChange={(e) => (setMode(e.target.value as Mode), setYearPick(null), setMonthPick(null), setDayPick(null))} data-testid="ln-ch-mode">
            {MODES.map((x) => (
              <option key={x.key} value={x.key}>
                {x.label}
              </option>
            ))}
          </select>
        </FilterBox>
        {mode === 'year' ? (
          <FilterBox label="Năm có dữ liệu">
            <select className={`${erp.input} min-w-[110px]`} value={year} onChange={(e) => (setYearPick(Number(e.target.value)), setMonthPick(null), setDayPick(null))} data-testid="ln-ch-year">
              {(years.length ? years : [year]).map((y) => (
                <option key={y} value={y}>
                  {y}
                </option>
              ))}
            </select>
          </FilterBox>
        ) : (
          <>
            <FilterBox label="Từ tháng">
              <MonthText value={months[0]} min={FROM_MIN} max={FROM_MAX} onChange={(v) => (setFrom(v), setMonthPick(null), setDayPick(null))} title="Gõ mm/yyyy hoặc bấm lịch. Đến tháng tự nhảy theo để luôn đủ 12 tháng" testid="ln-ch-from" />
            </FilterBox>
            <FilterBox label="Đến tháng">
              <MonthText value={months[11]} min={TO_MIN} max={TO_MAX} onChange={(v) => (setFrom(addMonth(v, -11)), setMonthPick(null), setDayPick(null))} title="Gõ mm/yyyy hoặc bấm lịch. Từ tháng tự lùi theo để luôn đủ 12 tháng" testid="ln-ch-to" />
            </FilterBox>
          </>
        )}
        <FilterBox label="Ngân hàng">
          <select className={SEL} value={bank} onChange={(e) => (setBank(e.target.value), setMonthPick(null), setDayPick(null))} data-testid="ln-ch-bank">
            <option value="">Tất cả ngân hàng</option>
            {st.banks.map((b) => (
              <option key={b.id} value={b.id}>
                {b.code} — {b.name}
              </option>
            ))}
          </select>
        </FilterBox>
      </div>

      {/* 3 ô số */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
        {(Object.keys(M) as Metric[]).map((k) => {
          const x = sumOf(k);
          const on = k === metric;
          return (
            <button
              key={k}
              type="button"
              onClick={() => (setMetric(k), setMonthPick(null), setDayPick(null))}
              className="text-left rounded-[12px] px-4 pt-3 pb-3 cursor-pointer select-none outline-none focus-visible:ring-1 focus-visible:ring-sky-300"
              style={{ backgroundImage: M[k].tint, border: `1px solid ${on ? M[k].top : '#dde6f3'}`, boxShadow: on ? `inset 0 -3px 0 ${M[k].text}` : undefined }}
              aria-pressed={on}
              data-testid={`ln-ch-kpi-${k}`}
            >
              <span className="flex items-center gap-2.5 text-[13px] font-bold text-[#1e2a4a]">
                <span className="w-2.5 h-2.5 rounded-[3px]" style={{ background: M[k].text }} />
                {M[k].label}
              </span>
              <span className="block mt-1 ml-5 text-[25px] leading-8 font-bold tabular-nums" style={{ color: M[k].text }}>
                {ty(x.v)} tỷ
              </span>
              <span className="block mt-0.5 ml-5 text-[12px] font-semibold text-slate-500">{x.n} khoản đến hạn</span>
            </button>
          );
        })}
      </div>

      {/* Biểu đồ 1: đến hạn theo 12 tháng */}
      <Card title={`${cur.label} theo tháng`} sub={periodText} badge={bankText} note={`${cur.foot} Chọn cột tháng để xem từng ngày.`}>
        <Bars
          testid="ln-ch-month"
          metric={metric}
          bars={byMonth.map((b) => ({ key: b.k, label: mLabel(b.k), v: b.v, n: b.n, tip: `Tháng ${mLong(b.k)}` }))}
          active={month}
          onPick={(x) => (setMonthPick(x), setDayPick(null))}
        />
      </Card>

      {/* Biểu đồ 2: theo ngày của tháng đang chọn + bảng chi tiết thu gọn / mở */}
      <Card title={`Chi tiết từng ngày · ${mLong(month)}`} sub={`${ty(monthTotal)} tỷ đồng · ${daysWith} ngày có khoản đến hạn`}>
        <Bars
          testid="ln-ch-day"
          metric={metric}
          compact
          bars={byDay.map((b) => ({ key: b.d, label: b.d.slice(8, 10), v: b.v, n: b.n, tip: `Ngày ${dmy(b.d)}` }))}
          active={day}
          onPick={(k) => setDayPick(day === k ? null : k)}
        />
        <button
          type="button"
          onClick={() => setOpenList((v) => !v)}
          className="mt-3 flex items-center gap-1.5 text-left text-[13px] font-bold text-[#1e2a4a] cursor-pointer"
          aria-expanded={openList}
          data-testid="ln-ch-list-toggle"
        >
          <span className="w-3 text-[10px]">{openList ? '▼' : '▶'}</span>
          Chi tiết đến hạn · {day ? dmy(day) : mLong(month)} · {list.length} khoản
        </button>
        {openList && (
          <div className="overflow-auto mt-2">
            <table className="w-full border-collapse text-[12.5px] tabular-nums" data-testid="ln-ch-list">
              <thead>
                <tr className="bg-[#eef3fb] text-[#33415f]">
                  {[metric === 'bl' ? 'Ngày hết hạn' : 'Ngày đến hạn', 'Ngân hàng', cur.codeHead, cur.amtHead].map((h, i) => (
                    <th key={h} className={`px-3 py-2 font-semibold whitespace-nowrap ${i === 3 ? 'text-right' : 'text-left'}`}>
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
                      <tr key={x.id} className="border-b border-[#dfe8f4]">
                        <td className="px-3 py-2 whitespace-nowrap">{dmy(x.date)}</td>
                        <td className="px-3 py-2 whitespace-nowrap">{bankName(x.bankId) || bankCode(x.bankId)}</td>
                        <td className="px-3 py-2">{x.title}</td>
                        <td className="px-3 py-2 text-right font-bold whitespace-nowrap">{money(x.amount)}</td>
                      </tr>
                    )}
                  />
                ) : (
                  <tr>
                    <td colSpan={4} className="px-3 py-5 text-center text-slate-400">
                      Không có khoản đến hạn
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {/* Biểu đồ 3: theo ngày của tháng đang chọn, tách theo từng ngân hàng */}
      <Card title={`Chi tiết từng ngày theo ngân hàng · ${mLong(month)}`} sub={`${ty(monthTotal)} tỷ đồng · ${byBank.length} ngân hàng có khoản đến hạn`}>
        {byBank.length > 0 && (
          <div className="mt-1.5 flex flex-wrap items-center gap-x-5 gap-y-1 text-[12px] text-slate-600" data-testid="ln-ch-bank-legend">
            {byBank.map((b) => (
              <span key={b.id} className="inline-flex items-center gap-1.5" title={b.name}>
                <span className="w-2.5 h-2.5 rounded-[3px]" style={{ background: b.color }} />
                {b.code} <b className="tabular-nums text-[#1e2a4a]">{ty(b.v)}</b>
              </span>
            ))}
          </div>
        )}
        <Bars
          testid="ln-ch-daybank"
          metric={metric}
          compact
          bars={byDay.map((b) => ({ key: b.d, label: b.d.slice(8, 10), v: b.v, n: b.n, tip: `Ngày ${dmy(b.d)}`, segs: b.segs }))}
          active={day}
          onPick={(k) => setDayPick(day === k ? null : k)}
        />
      </Card>
    </div>
  );
};

/** Khung trắng bo tròn: tiêu đề, dòng phụ, nhãn góc phải, chú thích cuối khung. */
const Card: React.FC<{ title: string; sub: string; badge?: string; note?: string; children: React.ReactNode }> = ({ title, sub, badge, note, children }) => (
  <section className="bg-white rounded-[12px] border border-[#dde6f3] px-4 pt-3 pb-3 min-w-0">
    <div className="flex items-start justify-between gap-3">
      <h2 className="text-[15.5px] font-bold text-[#1e2a4a]">{title}</h2>
      {badge && <span className="shrink-0 px-2.5 py-1 rounded-[7px] bg-[#eaf0fd] text-[12px] font-bold text-[#3049b0]">{badge}</span>}
    </div>
    <p className="mt-0.5 text-[12.5px] text-slate-500">{sub}</p>
    {children}
    {note && <p className="mt-2 text-[12px] text-slate-500">{note}</p>}
  </section>
);

/** Biểu đồ cột dọc (tỷ đồng): số trên đầu cột; cột đang chọn tô nền cả nhãn, màu đậm hơn; cột trống có vạch mảnh. */
const Bars: React.FC<{
  /** segs: tách cột theo ngân hàng (biểu đồ 3). */
  bars: { key: string; label: string; v: number; n: number; tip: string; segs?: { key: string; label: string; color: string; v: number }[] }[];
  active: string | null;
  onPick: (k: string) => void;
  metric: Metric;
  compact?: boolean;
  testid: string;
}> = ({ bars, active, onPick, metric, compact, testid }) => {
  const tip = useTip();
  const c = M[metric];
  const split = bars.some((b) => b.segs);
  const max = niceMax(Math.max(...bars.map((b) => b.v), 0) / B) * B;
  const ticks = [0, 0.25, 0.5, 0.75, 1].map((f) => f * max);
  const H = 160;
  return (
    <div ref={tip.ref} className={`relative flex ${split ? 'pt-9' : 'pt-6'}`} onMouseLeave={tip.hide} data-testid={testid}>
      {/* Trục tung */}
      <div className="relative w-10 shrink-0" style={{ height: H }}>
        {ticks.map((t) => (
          <span key={t} className="absolute right-2 text-[11.5px] text-slate-600 tabular-nums" style={{ bottom: `${(t / max) * 100}%`, transform: 'translateY(50%)' }}>
            {ty(t, 2)}
          </span>
        ))}
      </div>
      <div className="relative flex-1 min-w-0">
        <div className="absolute inset-x-0 top-0 pointer-events-none" style={{ height: H }}>
          {ticks.map((t) => (
            <div key={t} className={`absolute inset-x-0 border-t ${t === 0 ? 'border-[#9fb0c9]' : 'border-[#e6ecf5]'}`} style={{ bottom: `${(t / max) * 100}%` }} />
          ))}
        </div>
        <div className="relative flex">
          {bars.map((b) => {
            const on = b.key === active;
            const w = compact ? 'w-[64%] max-w-[24px]' : 'w-[40%] max-w-[46px]';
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
                      {b.segs?.map((g) => <TipRow key={g.key} color={g.color} label={g.label} value={`${money(g.v)} đ`} />)}
                      <TipRow label={b.segs ? 'Tổng' : 'Số tiền'} value={`${money(b.v)} đ`} strong={!!b.segs} />
                      <TipRow label="Số khoản" value={String(b.n)} />
                    </>,
                  )
                }
                className={`flex-1 min-w-0 cursor-pointer rounded-[5px] outline-none focus-visible:ring-1 focus-visible:ring-sky-300 ${on ? 'bg-[#dfe9fd]/60' : 'hover:bg-[#dfe9fd]/60'}`}
                aria-label={`${b.tip}: ${ty(b.v)} tỷ`}
                aria-pressed={on}
                data-testid={`${testid}-${b.key}`}
              >
                <span className="flex flex-col justify-end items-center" style={{ height: H }}>
                  {b.v > 0 ? (
                    <>
                      <span className="shrink-0 mb-1 text-[11.5px] leading-tight font-bold text-center tabular-nums" style={{ color: split ? '#1e2a4a' : c.text }}>
                        {b.segs?.length === 1 && <span className="block text-[10.5px] font-semibold text-slate-500">{b.segs[0].label}</span>}
                        {ty(b.v)}
                      </span>
                      <span
                        className={`flex flex-col-reverse gap-[2px] overflow-hidden shrink-0 rounded-t-[4px] ${w}`}
                        style={{ height: `${(b.v / max) * 100}%`, minHeight: 3, background: b.segs ? undefined : `linear-gradient(180deg, ${on ? c.onTop : c.top}, ${on ? c.onBottom : c.bottom})` }}
                        data-bar={b.v}
                      >
                        {b.segs?.map((g) => <span key={g.key} className="block min-h-[2px]" style={{ flex: `${g.v} 1 0`, background: g.color }} />)}
                      </span>
                    </>
                  ) : (
                    <span className={`shrink-0 h-[2px] bg-[#b9c6da] ${w}`} />
                  )}
                </span>
                <span className="block pt-1.5 pb-1.5 text-center">
                  <span className={`text-[12px] font-bold tabular-nums ${on ? 'border-b' : 'text-[#1e2a4a]'}`} style={on ? { color: c.text, borderColor: c.text } : undefined}>
                    {b.label}
                  </span>
                </span>
              </button>
            );
          })}
        </div>
      </div>
      {tip.node}
    </div>
  );
};
