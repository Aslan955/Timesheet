/**
 * Công nợ phải thu › tab So sánh — số liệu đã chốt 23:00 của ngày được chọn so với số liệu hiện tại.
 *  - Bộ lọc: Khối (Toàn công ty) → Dự án → Ngày so sánh (ngày đã qua, mặc định hôm qua).
 *  - 6 chỉ số: ngày chọn | hiện tại | chênh lệch (số tiền, %, số khoản). Tăng = xấu đi (công nợ / rủi ro tăng).
 *  - Đối chiếu số dư: Số dư ngày chọn + Phát sinh mới − Đã thu ± Điều chỉnh số tiền − Xoá = Số dư hiện tại.
 *  - So sánh theo khối (đã chọn khối ⇒ theo dự án): biểu đồ cột đôi + bảng.
 *  - Chi tiết các công nợ có biến động.
 * Số liệu ngày đã chốt lấy từ snapshotAt (đóng băng, không đổi theo thao tác sau giờ chốt).
 */
import React, { useEffect, useMemo, useState } from 'react';
import { ArrowDownRight, ArrowRightLeft, ArrowUpRight, Equal, Filter, Layers, ListTree, Scale } from 'lucide-react';
import { Panel, erp } from './erp/Erp';
import { SearchSelect } from './erp/SearchSelect';
import { Receivable, creditOf, dueChangesOf, isForecastOverdue, remainingOf, snapshotCutoff, snapshotStart, todayIso, useReceivables } from '../business/ReceivableContext';
import {
  CHART_COLORS as C,
  DIV_ORDER,
  Legend,
  NO_DIV,
  NO_PROJ,
  TipRow,
  addDaysIso,
  divRank,
  fmtMoney as fmt,
  isOver,
  niceMax,
  openOf,
  pct,
  short,
  sumRem,
  useTip,
} from './ReceivableCharts';

import { PagedRows } from './erp/Paging';
const dmy = (d: string) => d.split('-').reverse().join('/');
const THEN = '#9ca3af';
const NOW = C.ok;

type Metric = { key: string; label: string; pick: (r: Receivable, day: string) => boolean; hint: string };
const METRICS: Metric[] = [
  { key: 'total', label: 'Tổng số dư phải thu', pick: () => true, hint: 'Còn phải thu, gồm thuế' },
  { key: 'over', label: 'Quá hạn theo hạn gốc', pick: (r, d) => isOver(r, d), hint: 'Hạn TT (mới nhất) đã qua so với ngày đó' },
  { key: 'week', label: 'Đến hạn trong vòng 7 ngày', pick: (r, d) => r.dueDate >= d && r.dueDate <= addDaysIso(d, 6), hint: 'Hạn TT từ ngày đó đến 6 ngày sau' },
  { key: 'today', label: 'Đến hạn hôm nay', pick: (r, d) => r.dueDate === d, hint: 'Hạn TT đúng ngày đó' },
  { key: 'resched', label: 'Khoản đổi hạn thu từ 3 lần trở lên', pick: (r) => dueChangesOf(r) >= 3, hint: 'Hạn TT đã đổi ≥ 3 lần tính đến lúc đó' },
  { key: 'forecast', label: 'Dự thu đến hạn chưa xuất hóa đơn', pick: (r, d) => isForecastOverdue(r, d), hint: 'Dự thu, chưa có số HĐ, đã qua hạn TT' },
];
const measure = (xs: Receivable[], m: Metric, day: string) => {
  const ys = openOf(xs).filter((r) => m.pick(r, day));
  return { v: sumRem(ys), n: ys.length };
};

/** Chênh lệch: tăng = xấu đi (đỏ, ▲), giảm = tốt lên (xanh, ▼). */
const Delta: React.FC<{ d: number; base: number; dn?: number; compact?: boolean }> = ({ d, base, dn, compact }) => {
  if (!d && !dn)
    return (
      <span className="inline-flex items-center gap-1 text-slate-500">
        <Equal size={12} /> Không đổi
      </span>
    );
  const up = d > 0 || (!d && (dn || 0) > 0);
  const p = base ? `${(Math.round((d / base) * 1000) / 10).toLocaleString('en-US')}%` : '';
  return (
    <span className={`inline-flex items-center gap-1 font-semibold tabular-nums ${up ? 'text-rose-700' : 'text-emerald-700'}`}>
      {up ? <ArrowUpRight size={13} /> : <ArrowDownRight size={13} />}
      {d > 0 ? '+' : ''}
      {compact ? short(d) : fmt(d)}
      {p && !compact && (
        <span className="font-normal">
          ({d > 0 ? '+' : ''}
          {p})
        </span>
      )}
      {dn ? (
        <span className="font-normal text-slate-500">
          · {dn > 0 ? '+' : ''}
          {dn} khoản
        </span>
      ) : null}
    </span>
  );
};

export const ReceivableCompare: React.FC<{ items: Receivable[] }> = ({ items: all }) => {
  const today = todayIso();
  const yesterday = addDaysIso(today, -1);
  const { snapshotAt } = useReceivables();
  const [div, setDivS] = useState('');
  const [proj, setProj] = useState('');
  const [day, setDayS] = useState(yesterday);
  // Chỉ chọn từ ngày bắt đầu chốt số liệu đến hôm qua
  const start = snapshotStart();
  const setDay = (v: string) => setDayS(!v || v >= today ? yesterday : v < start ? start : v);
  const setDiv = (v: string) => (setDivS(v), setProj(''));

  const thenAll = useMemo(() => snapshotAt(day), [snapshotAt, day]);
  const divOpts = useMemo(
    () => [...new Set([...all, ...thenAll].map((r) => r.division).filter(Boolean))].sort((a, b) => divRank(a) - divRank(b) || a.localeCompare(b, 'vi', { numeric: true })),
    [all, thenAll],
  );
  const projOpts = useMemo(() => {
    const m = new Map<string, string>();
    [...all, ...thenAll].filter((r) => !div || r.division === div).forEach((r) => r.projectCode && !m.has(r.projectCode) && m.set(r.projectCode, r.projectName));
    return [...m].map(([code, name]) => ({ code, name })).sort((a, b) => a.code.localeCompare(b.code, 'vi', { numeric: true }));
  }, [all, thenAll, div]);
  useEffect(() => {
    if (div && !divOpts.includes(div)) (setDivS(''), setProj(''));
    else if (proj && !projOpts.some((p) => p.code === proj)) setProj('');
  }, [div, proj, divOpts, projOpts]);
  const inScope = (r: Receivable) => (!div || r.division === div) && (!proj || r.projectCode === proj);
  const now = useMemo(() => all.filter(inScope), [all, div, proj]); // eslint-disable-line react-hooks/exhaustive-deps
  const then = useMemo(() => thenAll.filter(inScope), [thenAll, div, proj]); // eslint-disable-line react-hooks/exhaustive-deps
  const scopeText = [div ? `Khối ${div}` : 'Toàn công ty', proj && `Dự án ${proj}`].filter(Boolean).join(' · ');
  const thenLabel = `Chốt 23:00 ${dmy(day)}`;
  const nowLabel = `Hiện tại (${dmy(today)})`;

  // 1. Chỉ số
  const rows = METRICS.map((m) => ({ m, a: measure(then, m, day), b: measure(now, m, today) }));

  // 2. Đối chiếu số dư + chi tiết biến động
  const recon = useMemo(() => {
    const cut = snapshotCutoff(day);
    const A = new Map(then.map((r) => [r.id, r]));
    const B = new Map(now.map((r) => [r.id, r]));
    let fresh = 0;
    let paid = 0;
    let adjust = 0;
    let removed = 0;
    const detail: { r: Receivable; a: number; b: number; notes: string[] }[] = [];
    new Set([...A.keys(), ...B.keys()]).forEach((id) => {
      const ra = A.get(id);
      const rb = B.get(id);
      const a = ra ? remainingOf(ra) : 0;
      const b = rb ? remainingOf(rb) : 0;
      const notes: string[] = [];
      if (!ra && rb) {
        fresh += b;
        notes.push('Phát sinh sau ngày chốt');
      } else if (ra && !rb) {
        removed -= a;
        notes.push('Đã xoá');
      } else if (ra && rb) {
        const p = rb.payments.filter((x) => (x.at ? Date.parse(x.at) > cut : x.date > day)).reduce((s0, x) => s0 + creditOf(x), 0);
        const dp = Math.min(p, a); // phần đã thu làm giảm số dư (không âm)
        paid -= dp;
        adjust += b - a + dp;
        if (p) notes.push(`Đã thu ${fmt(p)}`);
        if (Math.round(b - a + dp)) notes.push(`Điều chỉnh số tiền ${b - a + dp > 0 ? '+' : ''}${fmt(b - a + dp)}`);
        if (ra.dueDate !== rb.dueDate) notes.push(`Đổi hạn ${dmy(ra.dueDate)} → ${dmy(rb.dueDate)}`);
        if (!!ra.forecast !== !!rb.forecast || ra.invoiceNo !== rb.invoiceNo) notes.push(rb.invoiceNo && !ra.invoiceNo ? `Đã xuất HĐ ${rb.invoiceNo}` : 'Đổi số HĐ / dự thu');
      }
      if (notes.length && (a || b)) detail.push({ r: (rb || ra)!, a, b, notes });
    });
    detail.sort((x, y) => Math.abs(y.b - y.a) - Math.abs(x.b - x.a));
    const open = sumRem(then);
    const close = sumRem(now);
    return { open, fresh, paid, adjust, removed, close, detail };
  }, [then, now, day]);

  // 3. Theo khối / dự án
  const byGroup = useMemo(() => {
    const keyOf = (r: Receivable) => (div ? r.projectCode || NO_PROJ : r.division || NO_DIV);
    const keys = div
      ? [...new Set([...then, ...now].map(keyOf))].sort((a, b) => a.localeCompare(b, 'vi', { numeric: true }))
      : [...DIV_ORDER, ...[...new Set([...then, ...now].map(keyOf))].filter((k) => !DIV_ORDER.includes(k) && k !== NO_DIV).sort(), NO_DIV];
    const name = new Map([...then, ...now].map((r) => [r.projectCode, r.projectName]));
    return keys.map((k) => {
      const ta = openOf(then).filter((r) => keyOf(r) === k);
      const tb = openOf(now).filter((r) => keyOf(r) === k);
      const oa = ta.filter((r) => isOver(r, day));
      const ob = tb.filter((r) => isOver(r, today));
      return { key: k, label: k, sub: div ? name.get(k) || '' : '', a: sumRem(ta), b: sumRem(tb), oa: sumRem(oa), ob: sumRem(ob) };
    });
  }, [then, now, div, day, today]);
  const gMax = niceMax(Math.max(0, ...byGroup.flatMap((g) => [g.a, g.b])));
  const ticks = [0, 1, 2, 3, 4].map((i) => (gMax * i) / 4);
  const tip = useTip();

  return (
    <div className="space-y-3" data-testid="rec-compare">
      <div
        className="flex flex-wrap items-center gap-x-3 gap-y-1.5 px-3 py-2 bg-white border border-slate-300 rounded-[4px] text-[12px] text-slate-600"
        data-testid="rec-cmp-filter"
      >
        <Filter size={12} className="text-[#1f5fa8]" />
        <span className="flex items-center gap-1.5">
          Khối
          <SearchSelect
            value={div}
            onChange={setDiv}
            options={divOpts.map((d) => ({ value: d, label: d }))}
            allLabel="Toàn công ty"
            placeholder="Tìm khối…"
            className="w-32"
            menuWidth={200}
            testId="rec-cmp-div"
          />
        </span>
        <span className="flex items-center gap-1.5">
          Dự án
          <SearchSelect
            value={proj}
            onChange={setProj}
            options={projOpts.map((c) => ({ value: c.code, label: c.code, sub: c.name }))}
            allLabel={`Tất cả dự án (${projOpts.length})`}
            placeholder="Tìm mã / tên dự án…"
            className="w-48"
            menuWidth={340}
            testId="rec-cmp-proj"
          />
        </span>
        <span className="flex items-center gap-1.5" title={`Ngày đã qua — số liệu chốt lúc 23:00 ngày đó, không thay đổi. Số liệu chốt có từ ${dmy(start)}`}>
          So sánh ngày
          <input
            type="date"
            value={day}
            min={start}
            max={yesterday}
            onChange={(e) => setDay(e.target.value)}
            className={`${erp.input} h-7 w-[136px] border-amber-400 bg-amber-50 text-amber-900`}
            data-testid="rec-cmp-day"
          />
          <ArrowRightLeft size={13} className="text-slate-400" />
          <b className="text-slate-700">hiện tại</b>
        </span>
        {(div || proj || day !== yesterday) && (
          <button type="button" className="text-[#1f5fa8] hover:underline" onClick={() => (setDiv(''), setDayS(yesterday))}>
            Bỏ lọc
          </button>
        )}
        <span className="ml-auto text-slate-500">{scopeText}</span>
      </div>

      {/* 1. Chỉ số */}
      <Panel
        title="So sánh các chỉ số"
        icon={Scale}
        noPad
        footer="Chênh lệch = Hiện tại − Ngày chọn. ▲ đỏ: tăng (công nợ / rủi ro tăng) · ▼ xanh: giảm. Các mốc quá hạn / đến hạn của mỗi cột tính theo chính ngày đó."
      >
        <table className={erp.table} data-testid="rec-cmp-metrics">
          <thead>
            <tr>
              <th className={`${erp.th} text-left border-t-0`}>Chỉ số</th>
              <th className={`${erp.th} text-right border-t-0`}>{thenLabel}</th>
              <th className={`${erp.th} text-right border-t-0`}>{nowLabel}</th>
              <th className={`${erp.th} text-right border-t-0`}>Chênh lệch</th>
            </tr>
          </thead>
          <tbody>
            <PagedRows rows={rows} render={({ m, a, b }) => (
              <tr key={m.key} className={erp.tr}>
                <td className={erp.td}>
                  <div className="font-semibold text-slate-700">{m.label}</div>
                  <div className="text-[11px] text-slate-400">{m.hint}</div>
                </td>
                <td className={`${erp.td} ${erp.num}`}>
                  {fmt(a.v)}
                  <div className="text-[11px] text-slate-400">{a.n} khoản</div>
                </td>
                <td className={`${erp.td} ${erp.num} font-semibold`}>
                  {fmt(b.v)}
                  <div className="text-[11px] text-slate-400 font-normal">{b.n} khoản</div>
                </td>
                <td className={`${erp.td} text-right`}>
                  <Delta d={b.v - a.v} base={a.v} dn={b.n - a.n} />
                </td>
              </tr>
            )} />
          </tbody>
        </table>
      </Panel>

      <div className="grid gap-3 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
        {/* 2. Đối chiếu số dư */}
        <Panel title="Đối chiếu số dư" icon={Scale} noPad>
          <table className={erp.table} data-testid="rec-cmp-recon">
            <tbody>
              {(
                [
                  [`Số dư ${thenLabel.toLowerCase()}`, recon.open, 'base'],
                  ['Công nợ phát sinh sau ngày chốt', recon.fresh, ''],
                  ['Đã thu', recon.paid, ''],
                  ['Điều chỉnh số tiền (sửa công nợ)', recon.adjust, ''],
                  ['Công nợ đã xoá', recon.removed, ''],
                  ['= Số dư hiện tại', recon.close, 'total'],
                ] as [string, number, string][]
              ).map(([k, v, kind]) => (
                <tr key={k} className={kind === 'total' ? erp.totalRow : erp.tr}>
                  <td className={`${erp.td} ${kind ? 'font-semibold' : 'pl-5'}`}>{k}</td>
                  <td className={`${erp.td} ${erp.num} ${kind ? 'font-semibold' : v > 0 ? 'text-rose-700' : v < 0 ? 'text-emerald-700' : 'text-slate-400'}`}>
                    {!kind && v > 0 ? '+' : !kind && v < 0 ? '−' : ''}
                    {fmt(kind ? v : Math.abs(v))}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <div className="px-3 py-2 text-[11px] text-slate-500 border-t border-slate-200">
            Kiểm tra: {fmt(recon.open)} {recon.fresh >= 0 ? '+' : '−'} {fmt(Math.abs(recon.fresh))} − {fmt(Math.abs(recon.paid))} {recon.adjust >= 0 ? '+' : '−'}{' '}
            {fmt(Math.abs(recon.adjust))} − {fmt(Math.abs(recon.removed))} ={' '}
            <b className={Math.round(recon.open + recon.fresh + recon.paid + recon.adjust + recon.removed - recon.close) ? 'text-rose-700' : 'text-emerald-700'}>
              {fmt(recon.open + recon.fresh + recon.paid + recon.adjust + recon.removed)}
            </b>
          </div>
        </Panel>

        {/* 3. Theo khối / dự án */}
        <Panel title={`Số dư phải thu theo ${div ? 'dự án' : 'khối'}`} icon={Layers}>
          <div className="flex flex-wrap items-center justify-between gap-2 mb-1">
            <Legend
              items={[
                { color: THEN, label: thenLabel },
                { color: NOW, label: nowLabel },
              ]}
            />
            <span className="text-[11.5px] text-slate-500">tỷ đồng</span>
          </div>
          <div ref={tip.ref} className="relative" onMouseLeave={tip.hide}>
            <div className="grid grid-cols-[48px_minmax(0,1fr)] pt-3">
              <div className="relative h-[200px]">
                {ticks.map((t) => (
                  <span key={t} className="absolute right-2 translate-y-1/2 text-[10.5px] text-slate-500 tabular-nums" style={{ bottom: pct(t, gMax) }}>
                    {(t / 1e9).toLocaleString('en-US', { maximumFractionDigits: 2 })}
                  </span>
                ))}
              </div>
              <div className="relative h-[200px] border-b border-l border-slate-400">
                {ticks.slice(1).map((t) => (
                  <span key={t} className="absolute inset-x-0 border-t border-dashed border-slate-200" style={{ bottom: pct(t, gMax) }} />
                ))}
                <div className="absolute inset-0 grid" style={{ gridTemplateColumns: `repeat(${Math.max(1, byGroup.length)}, minmax(0, 1fr))` }}>
                  {byGroup.map((g) => (
                    <div
                      key={g.key}
                      className="flex items-end justify-center gap-[2px] h-full hover:bg-slate-50"
                      onMouseMove={(e) =>
                        tip.show(
                          e,
                          <>
                            <div className="font-semibold text-slate-800 mb-1">{div ? `${g.key} — ${g.sub}` : g.key === NO_DIV ? g.key : `Khối ${g.key}`}</div>
                            <TipRow color={THEN} label={thenLabel} value={fmt(g.a)} />
                            <TipRow color={NOW} label="Hiện tại" value={fmt(g.b)} />
                            <TipRow label="Chênh lệch" value={`${g.b - g.a > 0 ? '+' : ''}${fmt(g.b - g.a)}`} strong />
                          </>,
                        )
                      }
                      data-testid="rec-cmp-bar"
                    >
                      <span className="w-[26%] max-w-[22px] rounded-t-[4px]" style={{ height: pct(g.a, gMax), background: THEN }} />
                      <span className="w-[26%] max-w-[22px] rounded-t-[4px]" style={{ height: pct(g.b, gMax), background: NOW }} />
                    </div>
                  ))}
                </div>
              </div>
              <span />
              <div className="grid pt-1" style={{ gridTemplateColumns: `repeat(${Math.max(1, byGroup.length)}, minmax(0, 1fr))` }}>
                {byGroup.map((g) => (
                  <span key={g.key} className="text-center text-[11px] leading-tight text-slate-600 line-clamp-2 px-0.5" title={g.sub || g.key}>
                    {g.label}
                  </span>
                ))}
              </div>
            </div>
            {tip.node}
          </div>
          <table className={`${erp.table} mt-3`} data-testid="rec-cmp-groups">
            <thead>
              <tr>
                <th className={`${erp.th} text-left`}>{div ? 'Dự án' : 'Khối'}</th>
                <th className={`${erp.th} text-right`}>Số dư ngày chọn</th>
                <th className={`${erp.th} text-right`}>Số dư hiện tại</th>
                <th className={`${erp.th} text-right`}>Chênh lệch</th>
                <th className={`${erp.th} text-right`}>Quá hạn ngày chọn</th>
                <th className={`${erp.th} text-right`}>Quá hạn hiện tại</th>
              </tr>
            </thead>
            <tbody>
              {byGroup
                .filter((g) => g.a || g.b)
                .map((g) => (
                  <tr key={g.key} className={erp.tr}>
                    <td className={erp.td} title={g.sub}>
                      {g.label}
                    </td>
                    <td className={`${erp.td} ${erp.num}`}>{fmt(g.a)}</td>
                    <td className={`${erp.td} ${erp.num} font-semibold`}>{fmt(g.b)}</td>
                    <td className={`${erp.td} text-right`}>
                      <Delta d={g.b - g.a} base={g.a} compact />
                    </td>
                    <td className={`${erp.td} ${erp.num}`}>{fmt(g.oa)}</td>
                    <td className={`${erp.td} ${erp.num}`}>{fmt(g.ob)}</td>
                  </tr>
                ))}
            </tbody>
          </table>
        </Panel>
      </div>

      {/* 4. Chi tiết biến động */}
      <Panel title={`Công nợ có biến động (${recon.detail.length})`} icon={ListTree} noPad>
        {!recon.detail.length ? (
          <div className="py-8 text-center text-[12px] text-slate-500">Không có công nợ nào thay đổi số dư hoặc hạn thanh toán từ {thenLabel.toLowerCase()} đến nay.</div>
        ) : (
          <div className="max-h-[420px] overflow-auto">
            <table className={erp.table} data-testid="rec-cmp-detail">
              <thead className="sticky top-0 z-[1]">
                <tr>
                  <th className={`${erp.th} text-left border-t-0`}>Khối</th>
                  <th className={`${erp.th} text-left border-t-0`}>Mã dự án</th>
                  <th className={`${erp.th} text-left border-t-0`}>Công nợ</th>
                  <th className={`${erp.th} text-right border-t-0`}>Số dư ngày chọn</th>
                  <th className={`${erp.th} text-right border-t-0`}>Số dư hiện tại</th>
                  <th className={`${erp.th} text-right border-t-0`}>Chênh lệch</th>
                  <th className={`${erp.th} text-left border-t-0`}>Biến động</th>
                </tr>
              </thead>
              <tbody>
                <PagedRows rows={recon.detail} render={({ r, a, b, notes }) => (
                  <tr key={r.id} className={erp.tr}>
                    <td className={erp.td}>{r.division || NO_DIV}</td>
                    <td className={`${erp.td} ${erp.code}`}>{r.projectCode || <span className="text-slate-300">—</span>}</td>
                    <td className={`${erp.td} max-w-[280px]`}>
                      <div className="truncate" title={r.content}>
                        {r.invoiceNo ? `HĐ ${r.invoiceNo}` : r.forecast ? 'Dự thu' : 'Chưa có số HĐ'} · {r.content}
                      </div>
                    </td>
                    <td className={`${erp.td} ${erp.num}`}>{fmt(a)}</td>
                    <td className={`${erp.td} ${erp.num} font-semibold`}>{fmt(b)}</td>
                    <td className={`${erp.td} text-right whitespace-nowrap`}>
                      <Delta d={b - a} base={a} compact />
                    </td>
                    <td className={`${erp.td} text-[11.5px] text-slate-600`}>{notes.join(' · ')}</td>
                  </tr>
                )} />
              </tbody>
            </table>
          </div>
        )}
      </Panel>
    </div>
  );
};
