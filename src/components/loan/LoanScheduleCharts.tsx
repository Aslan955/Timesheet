/**
 * Lịch đến hạn › dạng Biểu đồ (anh Nam 16/12/2026). Lấy đúng các mục đang lọc ở Lịch đến hạn (khoảng, loại, đơn vị, phễu cột).
 *  1. Tiền phải trả đến hạn: gốc (khế ước đến hạn) + lãi (từng kỳ) — theo tháng / tuần, cột "Quá hạn" đứng đầu.
 *  2. Bảo lãnh, tài sản đảm bảo đến hạn (giá trị) — không phải dòng tiền chi, tách riêng biểu đồ.
 *  3. Tiền phải trả theo ngân hàng (gốc + lãi).
 *  4. Số mục đến hạn theo loại (gồm cả hạn mức hết hạn).
 * Màu theo loại cố định ở mọi biểu đồ (bảng màu phân loại đã kiểm tra cho người mù màu); mỗi biểu đồ có chế độ xem Bảng.
 * Vẽ bằng HTML/CSS (không thêm thư viện), dùng chung Legend / DataTable / ô ghi chú của Công nợ phải thu.
 */
import React, { useState } from 'react';
import { BarChart3, CalendarClock, Landmark, ListChecks, ShieldCheck } from 'lucide-react';
import { Panel, Segmented } from '../erp/Erp';
import { DataTable, Legend, TipRow, short, useTip } from '../ReceivableCharts';
import { bankCode, bankName, dmy } from '../../business/loanStore';

export type SchedKind = 'Khế ước đến hạn' | 'Trả lãi' | 'Bảo lãnh đến hạn' | 'Hạn mức hết hạn' | 'Tài sản đến hạn';
export interface SchedEvent {
  date: string;
  kind: SchedKind;
  bankId: string;
  entityId: string;
  title: string;
  amount: number | null;
}
type Series = { key: SchedKind; label: string; color: string };
/** Màu theo loại — giữ cố định ở mọi biểu đồ (không đổi theo thứ hạng). */
const S: Record<SchedKind, Series> = {
  'Khế ước đến hạn': { key: 'Khế ước đến hạn', label: 'Gốc khế ước', color: '#257de0' },
  'Trả lãi': { key: 'Trả lãi', label: 'Lãi vay', color: '#f47230' },
  'Bảo lãnh đến hạn': { key: 'Bảo lãnh đến hạn', label: 'Bảo lãnh', color: '#00b894' },
  'Tài sản đến hạn': { key: 'Tài sản đến hạn', label: 'Tài sản đảm bảo', color: '#f2a600' },
  'Hạn mức hết hạn': { key: 'Hạn mức hết hạn', label: 'Hạn mức hết hạn', color: '#ee7fac' },
};
const fmt = (v: number) => Math.round(v || 0).toLocaleString('en-US');
const niceStep = (max: number, n = 6) => {
  const raw = max / n;
  const e = 10 ** Math.floor(Math.log10(raw));
  const m = raw / e;
  return (m <= 1 ? 1 : m <= 2 ? 2 : m <= 5 ? 5 : 10) * e;
};
type Bucket = { key: string; label: string; title: string; strong?: boolean; v: Partial<Record<SchedKind, number>>; n: Partial<Record<SchedKind, number>> };
type Gran = 'month' | 'week';
const mondayOf = (iso: string) => {
  const d = new Date(`${iso}T00:00:00`);
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
/** Gom mục theo tháng / tuần; mục trước hôm nay vào cột "Quá hạn" đầu tiên. */
const bucketize = (evs: SchedEvent[], kinds: SchedKind[], gran: Gran, today: string, count = false): Bucket[] => {
  const m = new Map<string, Bucket>();
  const add = (key: string, label: string, title: string, e: SchedEvent, strong = false) => {
    const b = m.get(key) || { key, label, title, strong, v: {}, n: {} };
    b.v[e.kind] = (b.v[e.kind] || 0) + (count ? 1 : e.amount || 0);
    b.n[e.kind] = (b.n[e.kind] || 0) + 1;
    m.set(key, b);
  };
  evs
    .filter((e) => kinds.includes(e.kind))
    .forEach((e) => {
      if (e.date < today) return add('0000', 'Quá hạn', 'Quá hạn chưa xử lý', e, true);
      if (gran === 'month') return add(e.date.slice(0, 7), `${e.date.slice(5, 7)}/${e.date.slice(2, 4)}`, `Tháng ${e.date.slice(5, 7)}/${e.date.slice(0, 4)}`, e);
      const mo = mondayOf(e.date);
      const su = new Date(`${mo}T00:00:00`);
      su.setDate(su.getDate() + 6);
      const sun = `${su.getFullYear()}-${String(su.getMonth() + 1).padStart(2, '0')}-${String(su.getDate()).padStart(2, '0')}`;
      return add(mo, dmy(mo).slice(0, 5), `Tuần ${dmy(mo)} – ${dmy(sun)}`, e);
    });
  return [...m.values()].sort((a, b) => a.key.localeCompare(b.key));
};
const sumOf = (b: Pick<Bucket, 'v'>, kinds: SchedKind[]) => kinds.reduce((s, k) => s + (b.v[k] || 0), 0);

/** Cột chồng theo thời gian. unit = 'money' (trục tỷ đồng) hoặc 'count' (số mục). */
const StackedColumns: React.FC<{ buckets: Bucket[]; kinds: SchedKind[]; unit: 'money' | 'count'; testid: string }> = ({ buckets, kinds, unit, testid }) => {
  const tip = useTip();
  const D = unit === 'money' ? 1e9 : 1;
  const max = Math.max(0, ...buckets.map((b) => sumOf(b, kinds))) / D;
  const step = max > 0 ? Math.max(niceStep(max), unit === 'count' ? 1 : 0) : 1;
  const top = (Math.floor(max / step + 1e-9) + 1) * step;
  const dec = unit === 'count' ? 0 : Math.max(0, -Math.floor(Math.log10(step) + 1e-9));
  const ticks = Array.from({ length: Math.round(top / step) + 1 }, (_, i) => i * step);
  const h = (v: number) => `${top > 0 ? (v / D / top) * 100 : 0}%`;
  const cols = `repeat(${Math.max(1, buckets.length)}, minmax(0, 1fr))`;
  return (
    <div ref={tip.ref} className="relative select-none" onMouseLeave={tip.hide} data-testid={testid}>
      <div className="grid grid-cols-[44px_minmax(0,1fr)] pt-3">
        <div className="relative h-[220px]">
          {ticks.map((t) => (
            <span key={t} className="absolute right-2 translate-y-1/2 text-[10.5px] text-slate-500 tabular-nums" style={{ bottom: `${(t / top) * 100}%` }}>
              {t.toFixed(dec)}
            </span>
          ))}
        </div>
        <div className="relative h-[220px] border-b border-l border-slate-400">
          {ticks.slice(1).map((t) => (
            <span key={t} className="absolute inset-x-0 border-t border-dashed border-slate-200" style={{ bottom: `${(t / top) * 100}%` }} />
          ))}
          <div className="absolute inset-0 grid" style={{ gridTemplateColumns: cols }}>
            {buckets.map((b) => {
              const tot = sumOf(b, kinds);
              const present = kinds.filter((k) => (b.v[k] || 0) > 0);
              return (
                <div
                  key={b.key}
                  className={`relative flex items-end justify-center h-full ${b.strong ? 'bg-rose-50/50' : ''} hover:bg-slate-50`}
                  onMouseMove={(e) =>
                    tip.show(
                      e,
                      <>
                        <div className="font-semibold text-slate-800 mb-1">{b.title}</div>
                        {kinds.map((k) =>
                          b.n[k] ? <TipRow key={k} color={S[k].color} label={`${S[k].label} (${b.n[k]} mục)`} value={unit === 'money' ? fmt(b.v[k] || 0) : String(b.v[k] || 0)} /> : null,
                        )}
                        <TipRow label="Tổng" value={unit === 'money' ? fmt(tot) : String(tot)} strong />
                      </>,
                    )
                  }
                  data-testid={`${testid}-col`}
                >
                  {/* Cột chồng: đoạn dưới cùng là loại đầu tiên; khe trắng 2px giữa các đoạn, bo 4px ở đầu cột */}
                  <span className="w-[56%] max-w-[44px] flex flex-col-reverse" style={{ height: h(tot) }}>
                    {present.map((k, i) => (
                      <span
                        key={k}
                        className={i === present.length - 1 ? 'rounded-t-[4px]' : ''}
                        style={{ height: `${((b.v[k] || 0) / tot) * 100}%`, background: S[k].color, borderTop: i ? '2px solid #fff' : undefined, minHeight: 2 }}
                      />
                    ))}
                  </span>
                  {tot > 0 && (
                    <span className="absolute left-0 right-0 text-center text-[10px] text-slate-600 tabular-nums -translate-y-full" style={{ bottom: h(tot) }}>
                      {unit === 'money' ? short(tot) : tot}
                    </span>
                  )}
                </div>
              );
            })}
          </div>
        </div>
        <span />
        <div className="grid pt-1" style={{ gridTemplateColumns: cols }}>
          {buckets.map((b) => (
            <span key={b.key} className={`text-center text-[11px] leading-tight px-0.5 ${b.strong ? 'font-bold text-slate-800' : 'text-slate-600'}`} title={b.title}>
              {b.label}
            </span>
          ))}
        </div>
      </div>
      {tip.node}
    </div>
  );
};

/** Thanh ngang chồng theo ngân hàng (gốc + lãi). */
const BankBars: React.FC<{ evs: SchedEvent[]; kinds: SchedKind[]; testid: string }> = ({ evs, kinds, testid }) => {
  const tip = useTip();
  const banks = [...new Set(evs.filter((e) => kinds.includes(e.kind)).map((e) => e.bankId))];
  const rows = banks
    .map((b) => {
      const v: Partial<Record<SchedKind, number>> = {};
      const n: Partial<Record<SchedKind, number>> = {};
      evs
        .filter((e) => e.bankId === b && kinds.includes(e.kind))
        .forEach((e) => ((v[e.kind] = (v[e.kind] || 0) + (e.amount || 0)), (n[e.kind] = (n[e.kind] || 0) + 1)));
      return { b, v, n, tot: sumOf({ v }, kinds) };
    })
    .sort((a, z) => z.tot - a.tot);
  const max = Math.max(1, ...rows.map((r) => r.tot));
  return (
    <div ref={tip.ref} className="relative space-y-2 pt-2" onMouseLeave={tip.hide} data-testid={testid}>
      {rows.map((r) => (
        <div
          key={r.b}
          className="grid grid-cols-[52px_minmax(0,1fr)] items-center gap-2 hover:bg-slate-50 rounded-[3px] py-0.5"
          onMouseMove={(e) =>
            tip.show(
              e,
              <>
                <div className="font-semibold text-slate-800 mb-1">
                  {bankCode(r.b)} — {bankName(r.b)}
                </div>
                {kinds.map((k) => (r.n[k] ? <TipRow key={k} color={S[k].color} label={`${S[k].label} (${r.n[k]} mục)`} value={fmt(r.v[k] || 0)} /> : null))}
                <TipRow label="Tổng" value={fmt(r.tot)} strong />
              </>,
            )
          }
        >
          <span className="text-[12px] font-semibold text-slate-700 text-center">{bankCode(r.b)}</span>
          <span className="flex items-center gap-2 min-w-0">
            <span className="flex h-5" style={{ width: `calc((100% - 70px) * ${r.tot / max})` }}>
              {kinds
                .filter((k) => (r.v[k] || 0) > 0)
                .map((k, i, arr) => (
                  <span key={k} className={i === arr.length - 1 ? 'rounded-r-[4px]' : ''} style={{ width: `${((r.v[k] || 0) / r.tot) * 100}%`, background: S[k].color, borderLeft: i ? '2px solid #fff' : undefined, minWidth: 2 }} />
                ))}
            </span>
            <span className="text-[11px] text-slate-600 tabular-nums whitespace-nowrap">{short(r.tot)}</span>
          </span>
        </div>
      ))}
      {tip.node}
    </div>
  );
};

const ChartPanel: React.FC<{ title: string; icon: React.ElementType; note: string; kinds: SchedKind[]; empty: boolean; chart: React.ReactNode; table: React.ReactNode; testid: string }> = ({
  title,
  icon,
  note,
  kinds,
  empty,
  chart,
  table,
  testid,
}) => {
  const [v, setV] = useState<'chart' | 'table'>('chart');
  return (
    <Panel
      title={title}
      icon={icon}
      actions={
        <Segmented
          options={[
            { key: 'chart', label: 'Biểu đồ' },
            { key: 'table', label: 'Bảng' },
          ]}
          value={v}
          onChange={(k) => setV(k as 'chart' | 'table')}
        />
      }
    >
      <div className="flex flex-wrap items-center justify-between gap-2 mb-1">
        <Legend items={kinds.map((k) => ({ color: S[k].color, label: S[k].label }))} />
        <span className="text-[11px] text-slate-500">{note}</span>
      </div>
      <div data-testid={testid}>{empty ? <div className="py-10 text-center text-[12px] text-slate-400">Không có mục nào trong phạm vi đang lọc.</div> : v === 'chart' ? chart : table}</div>
    </Panel>
  );
};

export const ScheduleCharts: React.FC<{ events: SchedEvent[]; today: string }> = ({ events, today }) => {
  const [gran, setGran] = useState<Gran>('month');
  const CASH: SchedKind[] = ['Khế ước đến hạn', 'Trả lãi'];
  const BL: SchedKind[] = ['Bảo lãnh đến hạn', 'Tài sản đến hạn'];
  const ALL: SchedKind[] = ['Khế ước đến hạn', 'Trả lãi', 'Bảo lãnh đến hạn', 'Tài sản đến hạn', 'Hạn mức hết hạn'];
  const cash = bucketize(events, CASH, gran, today);
  const bl = bucketize(events, BL, gran, today);
  const cnt = bucketize(events, ALL, gran, today, true);
  const has = (ks: SchedKind[]) => events.some((e) => ks.includes(e.kind));
  const tbl = (bs: Bucket[], ks: SchedKind[], unit: 'money' | 'count') => (
    <DataTable
      head={[gran === 'month' ? 'Tháng' : 'Tuần', ...ks.map((k) => S[k].label), 'Tổng']}
      rows={bs.map((b) => [b.title, ...ks.map((k) => (unit === 'money' ? b.v[k] || 0 : String(b.v[k] || 0))), unit === 'money' ? sumOf(b, ks) : String(sumOf(b, ks))])}
      total={['TỔNG', ...ks.map((k) => (unit === 'money' ? bs.reduce((s, b) => s + (b.v[k] || 0), 0) : String(bs.reduce((s, b) => s + (b.v[k] || 0), 0)))), unit === 'money' ? bs.reduce((s, b) => s + sumOf(b, ks), 0) : String(bs.reduce((s, b) => s + sumOf(b, ks), 0))]}
    />
  );
  const banks = [...new Set(events.filter((e) => CASH.includes(e.kind)).map((e) => e.bankId))];
  return (
    <div className="space-y-3 p-3" data-testid="ln-sch-charts">
      <div className="flex flex-wrap items-center gap-2 text-[12px] text-slate-600">
        <span>Gom theo</span>
        <Segmented
          options={[
            { key: 'month', label: 'Tháng' },
            { key: 'week', label: 'Tuần' },
          ]}
          value={gran}
          onChange={(k) => setGran(k as Gran)}
        />
        <span className="text-slate-500">Lấy theo bộ lọc Khoảng / Loại / Đơn vị và phễu lọc cột đang chọn. Cột "Quá hạn" = mục đã qua ngày mà chưa xử lý. ĐVT: VNĐ (trục cột tiền: tỷ đồng).</span>
      </div>
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-3">
        <ChartPanel
          title="Tiền phải trả đến hạn (gốc + lãi)"
          icon={CalendarClock}
          kinds={CASH}
          note={`Tổng ${short(cash.reduce((s, b) => s + sumOf(b, CASH), 0))}`}
          empty={!has(CASH)}
          chart={<StackedColumns buckets={cash} kinds={CASH} unit="money" testid="ln-chart-cash" />}
          table={tbl(cash, CASH, 'money')}
          testid="ln-chart-cash-panel"
        />
        <ChartPanel
          title="Tiền phải trả theo ngân hàng"
          icon={Landmark}
          kinds={CASH}
          note={`${banks.length} ngân hàng`}
          empty={!has(CASH)}
          chart={<BankBars evs={events} kinds={CASH} testid="ln-chart-bank" />}
          table={
            <DataTable
              head={['Ngân hàng', ...CASH.map((k) => S[k].label), 'Tổng']}
              rows={banks.map((b) => {
                const v = CASH.map((k) => events.filter((e) => e.bankId === b && e.kind === k).reduce((s, e) => s + (e.amount || 0), 0));
                return [`${bankCode(b)} — ${bankName(b)}`, ...v, v.reduce((s, x) => s + x, 0)];
              })}
            />
          }
          testid="ln-chart-bank-panel"
        />
        <ChartPanel
          title="Bảo lãnh, tài sản đảm bảo đến hạn (giá trị)"
          icon={ShieldCheck}
          kinds={BL}
          note="Giá trị thư / tài sản — không phải tiền chi"
          empty={!has(BL)}
          chart={<StackedColumns buckets={bl} kinds={BL} unit="money" testid="ln-chart-bl" />}
          table={tbl(bl, BL, 'money')}
          testid="ln-chart-bl-panel"
        />
        <ChartPanel
          title="Số mục đến hạn theo loại"
          icon={ListChecks}
          kinds={ALL}
          note={`${events.length} mục`}
          empty={!events.length}
          chart={<StackedColumns buckets={cnt} kinds={ALL} unit="count" testid="ln-chart-count" />}
          table={tbl(cnt, ALL, 'count')}
          testid="ln-chart-count-panel"
        />
      </div>
      <p className="flex items-center gap-1 text-[11px] text-slate-500">
        <BarChart3 size={12} /> Rê chuột vào cột / thanh để xem chi tiết; chuyển "Bảng" để xem số liệu.
      </p>
    </div>
  );
};
