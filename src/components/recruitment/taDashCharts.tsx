/**
 * Biểu đồ của Dashboard team TA — SVG / div thuần.
 * Màu series theo màn Báo cáo hiệu quả dự án (xanh → cam → xanh lá, cố định theo series); chữ dùng màu chữ, không dùng màu series;
 * 1 trục / biểu đồ; đầu thanh bo 4px; rê chuột hiện tooltip theo dòng / cột; bấm mở danh sách.
 */
import React, { useState } from 'react';

export const C = {
  s1: '#2a78d6', // series 1 — xanh (cùng màu Kế hoạch / Doanh thu của Báo cáo hiệu quả dự án)
  s2: '#eb6834', // series 2 — cam (Thực tế / Chi phí)
  s3: '#1baf7a', // series 3 — xanh lá (Lợi nhuận)
  soft: '#b6d5f8', // xanh nhạt (TA không tính KPI)
  ink: '#191919',
  ink2: '#666666',
  grid: '#e7e7e7',
  good: '#0aac23',
  critical: '#dc3c3d',
  navy: '#1e3a5f',
};
const fmt = (n: number, d = 0) => n.toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d });

/** Trục 4 khoảng, bước "đẹp" (số nguyên khi là số đếm). */
const axisTop = (v: number, integer = true) => {
  const raw = Math.max(v, integer ? 4 : 1) / 4;
  const p = Math.pow(10, Math.floor(Math.log10(raw)));
  const n = raw / p;
  let step = ([1, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10].find((k) => n <= k) || 10) * p;
  if (integer) step = Math.max(1, Math.ceil(step));
  return step * 4;
};
/** Chữ nhật bo 4px ở đầu dữ liệu, gốc vuông (đứng: bo trên; ngang: bo phải). */
const barPath = (x: number, y: number, w: number, h: number, dir: 'up' | 'right', r = 4) => {
  if (w <= 0 || h <= 0) return '';
  if (dir === 'up') {
    const rr = Math.min(r, w / 2, h);
    return `M${x},${y + h}V${y + rr}Q${x},${y} ${x + rr},${y}H${x + w - rr}Q${x + w},${y} ${x + w},${y + rr}V${y + h}Z`;
  }
  const rr = Math.min(r, h / 2, w);
  return `M${x},${y}H${x + w - rr}Q${x + w},${y} ${x + w},${y + rr}V${y + h - rr}Q${x + w},${y + h} ${x + w - rr},${y + h}H${x}Z`;
};

export const Legend: React.FC<{ items: { label: string; color: string; dash?: boolean }[] }> = ({ items }) => (
  <div className="flex flex-wrap gap-x-4 gap-y-1 text-[11.5px] mb-2" style={{ color: C.ink2 }}>
    {items.map((i) => (
      <span key={i.label} className="flex items-center gap-1.5">
        {i.dash ? <span className="w-4 border-t-2 border-dashed" style={{ borderColor: i.color }} /> : <span className="w-2.5 h-2.5 rounded-[3px]" style={{ background: i.color }} />}
        {i.label}
      </span>
    ))}
  </div>
);

/** Tooltip: tiêu đề + các dòng (chấm màu · nhãn · giá trị). */
export interface TipRow { color?: string; label: string; value: string }
const TipBox: React.FC<{ title: string; rows: TipRow[]; foot?: string; style: React.CSSProperties }> = ({ title, rows, foot, style }) => (
  <div className="absolute z-20 pointer-events-none bg-white border border-slate-200 rounded-lg shadow-lg text-[11.5px] min-w-[180px] max-w-[300px]" style={style}>
    <p className="font-semibold px-3 pt-2 pb-1" style={{ color: C.ink }}>{title}</p>
    <div className="px-3 pb-2 space-y-0.5">
      {rows.map((r) => (
        <div key={r.label} className="flex items-center gap-2">
          {r.color && <span className="w-2 h-2 rounded-full shrink-0" style={{ background: r.color }} />}
          <span className="flex-1" style={{ color: C.ink2 }}>{r.label}</span>
          <span className="font-semibold tabular-nums" style={{ color: C.ink }}>{r.value}</span>
        </div>
      ))}
    </div>
    {foot && <p className="px-3 py-1.5 border-t border-slate-100 text-[10.5px]" style={{ color: C.ink2 }}>{foot}</p>}
  </div>
);

/** Điểm RP theo TA: cột = điểm, vạch đứt = chỉ tiêu kỳ, nhãn trên cột = "điểm · % đạt" (1 trục — không dùng trục kép). */
export const RpChart: React.FC<{
  data: { label: string; value: number; target: number | null; pct: number | null; tip: TipRow[] }[];
  onPick?: (i: number) => void;
}> = ({ data, onPick }) => {
  const [hover, setHover] = useState<number | null>(null);
  const W = 760, H = 270, L = 44, R = 8, T = 26, B = 26;
  const iw = W - L - R, ih = H - T - B;
  const top = axisTop(Math.max(1, ...data.map((d) => Math.max(d.value, d.target || 0))) * 1.12);
  const y = (v: number) => T + ih - (v / top) * ih;
  const bw = iw / Math.max(1, data.length);
  return (
    <div className="relative">
      <Legend items={[{ label: 'Điểm RP kỳ', color: C.s1 }, { label: 'TA không tính KPI', color: C.soft }, { label: 'Chỉ tiêu RP kỳ', color: C.ink, dash: true }]} />
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-auto" onMouseLeave={() => setHover(null)}>
        {[0, 0.25, 0.5, 0.75, 1].map((t) => (
          <g key={t}>
            <line x1={L} x2={W - R} y1={y(top * t)} y2={y(top * t)} stroke={t ? C.grid : '#bdbdbd'} />
            <text x={L - 8} y={y(top * t) + 3.5} fontSize="10.5" textAnchor="end" fill={C.ink2}>{fmt(top * t)}</text>
          </g>
        ))}
        {data.map((d, i) => {
          const cx = L + bw * (i + 0.5), w = Math.min(46, bw * 0.5);
          return (
            <g key={d.label} onMouseEnter={() => setHover(i)} onClick={() => onPick?.(i)} className={onPick ? 'cursor-pointer' : ''}>
              <rect x={L + bw * i} y={T - 20} width={bw} height={ih + 20} fill={hover === i ? '#f1f6fd' : 'transparent'} />
              <path d={barPath(cx - w / 2, y(d.value), w, T + ih - y(d.value), 'up')} fill={d.target ? C.s1 : C.soft} />
              {d.target != null && d.target > 0 && (
                <line x1={cx - w / 2 - 7} x2={cx + w / 2 + 7} y1={y(d.target)} y2={y(d.target)} stroke={C.ink} strokeWidth="2" strokeDasharray="4 3" />
              )}
              <text x={cx} y={Math.min(y(d.value), d.target ? y(d.target) : 1e9) - 7} fontSize="11" textAnchor="middle" fill={C.ink} fontWeight="600">
                {fmt(d.value)}{d.pct != null && <tspan fill={d.pct >= 1 ? '#006c10' : d.pct >= 0.85 ? '#92400e' : '#be123c'} fontWeight="700">{` · ${Math.round(d.pct * 100)}%`}</tspan>}
              </text>
              <text x={cx} y={H - 8} fontSize="11" textAnchor="middle" fill={C.ink2}>{d.label}</text>
            </g>
          );
        })}
      </svg>
      {hover !== null && (
        <TipBox title={data[hover].label} rows={data[hover].tip} foot={onPick ? 'Bấm để xem chi tiết' : undefined}
          style={{ top: 30, left: `${((hover + 0.5) / data.length) * 100}%`, transform: `translateX(${hover >= data.length / 2 ? '-108%' : '8%'})` }} />
      )}
    </div>
  );
};

/** Thanh ngang nhóm theo dòng; nhãn giá trị ngay sau thanh (chữ màu chữ); rê chuột cả dòng hiện tooltip. */
export const HBarChart: React.FC<{
  rows: { label: string; values: { v: number; text: string }[]; tipTitle?: string }[];
  series: { name: string; color: string }[];
  onPick?: (row: number, series: number) => void;
  labelWidth?: number;
  barH?: number;
}> = ({ rows, series, onPick, labelWidth = 84, barH = 10 }) => {
  const [hv, setHv] = useState<{ i: number; top: number } | null>(null);
  const hover = hv?.i ?? null;
  const max = Math.max(1, ...rows.flatMap((r) => r.values.map((v) => v.v))) * 1.18;
  return (
    <div className="relative">
      {series.length > 1 && <Legend items={series.map((s) => ({ label: s.name, color: s.color }))} />}
      <div onMouseLeave={() => setHv(null)}>
        {rows.map((r, ri) => (
          <div key={r.label} className={`flex items-center gap-2 py-[5px] px-1 rounded-md ${hover === ri ? 'bg-[#f1f6fd]' : ''}`} onMouseEnter={(e) => setHv({ i: ri, top: (e.currentTarget as HTMLElement).offsetTop })}>
            <span className="text-[11.5px] text-right shrink-0 truncate" style={{ width: labelWidth, color: C.ink }} title={r.label}>{r.label}</span>
            <div className="flex-1 min-w-0 flex flex-col gap-[2px] border-l" style={{ borderColor: '#bdbdbd' }}>
              {r.values.map((v, si) => (
                <div key={si} className="flex items-center gap-1.5" style={{ height: barH }}>
                  <div onClick={() => v.v && onPick?.(ri, si)} className={`h-full rounded-r-[4px] ${onPick && v.v ? 'cursor-pointer' : ''}`}
                    style={{ width: `${(v.v / max) * 100}%`, minWidth: v.v ? 3 : 0, background: series[si].color }} />
                  <span className="text-[10.5px] tabular-nums whitespace-nowrap" style={{ color: v.v ? C.ink : '#b0b0b0' }}>{v.v ? v.text : ''}</span>
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>
      {hover !== null && (
        <TipBox
          title={rows[hover].tipTitle || rows[hover].label}
          rows={rows[hover].values.map((v, si) => ({ color: series[si].color, label: series[si].name, value: v.text || '0' }))}
          foot={onPick ? 'Bấm vào thanh để xem danh sách' : undefined}
          style={{ right: 8, top: (hv?.top || 0) + 4 }}
        />
      )}
    </div>
  );
};

/** Phễu: thanh căn giữa theo vòng, nhãn số + % so với vòng trước giữa các thanh. */
export const Funnel: React.FC<{ steps: { label: string; n: number; conv: number | null }[]; onPick?: (i: number) => void }> = ({ steps, onPick }) => {
  const max = Math.max(1, ...steps.map((s) => s.n));
  // Thang căn bậc hai để vòng cuối (vài chục UV) vẫn nhìn thấy — số in rõ cạnh thanh
  const w = (n: number) => Math.max(6, Math.sqrt(n / max) * 100);
  return (
    <div className="space-y-[3px]">
      {steps.map((s, i) => (
        <div key={s.label} className="grid grid-cols-[104px_1fr_92px] items-center gap-2 group" title={`${s.label}: ${fmt(s.n)} UV${s.conv != null ? ` · ${(s.conv * 100).toFixed(1)}% so với ${steps[i - 1].label}` : ''}`}>
          <span className="text-[11.5px] text-right" style={{ color: C.ink }}>{s.label}</span>
          <div className="flex justify-center">
            <div onClick={() => onPick?.(i)} className={`h-[22px] rounded-[4px] flex items-center justify-center ${onPick ? 'cursor-pointer group-hover:brightness-110' : ''}`}
              style={{ width: `${w(s.n)}%`, background: ['#0e3d7e', '#0f4a96', '#1757ac', '#1b64be', '#2370cd', '#257de0', '#338ced', '#519ced'][i] || C.s1 }}>
              <span className="text-[11px] font-semibold text-white tabular-nums">{fmt(s.n)}</span>
            </div>
          </div>
          <span className="text-[11px] tabular-nums" style={{ color: C.ink2 }}>{s.conv != null ? <>↓ <b style={{ color: C.ink }}>{Math.round(s.conv * 100)}%</b></> : ''}</span>
        </div>
      ))}
    </div>
  );
};

/** Cột đứng theo tháng, 2 series cạnh nhau (khe 2px), nhãn trên cột. */
export const MonthBars: React.FC<{
  data: { label: string; a: number; b: number; bText: string; tip: TipRow[]; title: string }[];
  names: [string, string];
  onPick?: (i: number, s: 0 | 1) => void;
}> = ({ data, names, onPick }) => {
  const [hover, setHover] = useState<number | null>(null);
  const W = 760, H = 250, L = 34, R = 8, T = 22, B = 24;
  const iw = W - L - R, ih = H - T - B;
  const max = axisTop(Math.max(1, ...data.map((d) => Math.max(d.a, d.b))) * 1.12);
  const y = (v: number) => T + ih - (v / max) * ih;
  const bw = iw / data.length;
  const w = Math.min(20, bw * 0.3);
  return (
    <div className="relative">
      <Legend items={[{ label: names[0], color: C.s1 }, { label: names[1], color: C.s2 }]} />
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-auto" onMouseLeave={() => setHover(null)}>
        {[0, 0.25, 0.5, 0.75, 1].map((t) => (
          <g key={t}>
            <line x1={L} x2={W - R} y1={y(max * t)} y2={y(max * t)} stroke={t ? C.grid : '#bdbdbd'} />
            <text x={L - 6} y={y(max * t) + 3.5} fontSize="10.5" textAnchor="end" fill={C.ink2}>{fmt(max * t)}</text>
          </g>
        ))}
        {data.map((d, i) => {
          const cx = L + bw * (i + 0.5);
          const xa = cx - w - 1, xb = cx + 1;
          return (
            <g key={d.label} onMouseEnter={() => setHover(i)}>
              <rect x={L + bw * i} y={T - 16} width={bw} height={ih + 16} fill={hover === i ? '#f1f6fd' : 'transparent'} />
              <path d={barPath(xa, y(d.a), w, T + ih - y(d.a), 'up')} fill={C.s1} className={onPick ? 'cursor-pointer' : ''} onClick={() => d.a && onPick?.(i, 0)} />
              <path d={barPath(xb, y(d.b), w, T + ih - y(d.b), 'up')} fill={C.s2} className={onPick ? 'cursor-pointer' : ''} onClick={() => d.b && onPick?.(i, 1)} />
              {d.a > 0 && <text x={xa + w / 2} y={y(d.a) - 5} fontSize="10.5" textAnchor="middle" fill={C.ink} fontWeight="600">{d.a}</text>}
              <text x={cx} y={H - 7} fontSize="11" textAnchor="middle" fill={C.ink2}>{d.label}</text>
            </g>
          );
        })}
      </svg>
      {hover !== null && (
        <TipBox title={data[hover].title} rows={data[hover].tip} foot={onPick ? 'Bấm vào cột để xem danh sách' : undefined}
          style={{ top: 28, left: `${((hover + 0.5) / data.length) * 100}%`, transform: `translateX(${hover >= data.length / 2 ? '-108%' : '8%'})` }} />
      )}
    </div>
  );
};
