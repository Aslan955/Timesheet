/**
 * iMIS Work — biểu đồ SVG tự vẽ (burndown, velocity, cột ngang, tạo mới – hoàn thành), không dùng thư viện ngoài.
 */
import React from 'react';

const C = { blue: '#2684ff', green: '#36b37e', grey: '#c1c7d0', red: '#de350b', amber: '#ff991f', ink: '#42526e', grid: '#ebecf0' };
const fmtN = (v: number) => (Math.round(v * 10) / 10).toLocaleString('en-US');
/** Bước chia trục tròn (1, 2, 5, 10…) để 4 khoảng phủ được giá trị lớn nhất. */
const niceStep = (max: number) => {
  const raw = Math.max(1, max) / 4;
  const p = 10 ** Math.floor(Math.log10(raw));
  return [1, 2, 2.5, 3, 4, 5, 6, 8, 10].map((m) => m * p).find((x) => x >= raw && Number.isInteger(x)) || Math.ceil(raw);
};

/** Biểu đồ đường: nhiều chuỗi trên cùng trục x (nhãn). */
export const LineChart: React.FC<{ labels: string[]; series: { name: string; values: (number | null)[]; color: string; dash?: boolean; step?: boolean }[]; height?: number; yLabel?: string; todayIndex?: number }> = ({ labels, series, height = 220, yLabel, todayIndex }) => {
  const W = 640;
  const H = height;
  const L = 40;
  const R = 12;
  const T = 22;
  const B = 46;
  const max = Math.max(1, ...series.flatMap((s) => s.values.filter((v): v is number => v != null)));
  const step = niceStep(max);
  const niceMax = step * 4;
  const x = (k: number) => L + (labels.length <= 1 ? 0 : (k * (W - L - R)) / (labels.length - 1));
  const y = (v: number) => T + (H - T - B) * (1 - v / niceMax);
  const ticks = [0, 1, 2, 3, 4].map((k) => k * step);
  const every = Math.ceil(labels.length / 10);
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-auto" role="img">
      {ticks.map((t) => (
        <g key={t}>
          <line x1={L} x2={W - R} y1={y(t)} y2={y(t)} stroke={C.grid} />
          <text x={L - 6} y={y(t) + 3} fontSize={10} textAnchor="end" fill={C.ink}>
            {t}
          </text>
        </g>
      ))}
      {yLabel && (
        <text x={L - 6} y={10} fontSize={10} textAnchor="end" fill={C.ink}>
          {yLabel}
        </text>
      )}
      {labels.map((l, k) =>
        k % every === 0 || k === labels.length - 1 ? (
          <text key={k} x={x(k)} y={H - B + 14} fontSize={10} textAnchor="middle" fill={C.ink}>
            {l}
          </text>
        ) : null,
      )}
      {todayIndex != null && todayIndex >= 0 && todayIndex < labels.length && (
        <g>
          <line x1={x(todayIndex)} x2={x(todayIndex)} y1={T} y2={H - B} stroke={C.amber} strokeDasharray="3 3" />
          <text x={x(todayIndex)} y={T - 6} fontSize={10} textAnchor="middle" fill={C.amber}>
            Hôm nay
          </text>
        </g>
      )}
      {series.map((s) => {
        const pts = s.values.map((v, k) => (v == null ? null : [x(k), y(v)] as const)).filter((p): p is readonly [number, number] => !!p);
        const d = pts
          .map((p, k) => {
            if (k === 0) return `M${p[0]},${p[1]}`;
            return s.step ? `H${p[0]}V${p[1]}` : `L${p[0]},${p[1]}`;
          })
          .join('');
        return (
          <g key={s.name}>
            <path d={d} fill="none" stroke={s.color} strokeWidth={2} strokeDasharray={s.dash ? '5 4' : undefined} />
            {!s.dash && pts.map((p, k) => <circle key={k} cx={p[0]} cy={p[1]} r={2.5} fill={s.color} />)}
          </g>
        );
      })}
      <g transform={`translate(${L}, ${H - 6})`}>
        {series.map((s, k) => (
          <g key={s.name} transform={`translate(${k * 150}, 0)`}>
            <line x1={0} x2={18} y1={-3} y2={-3} stroke={s.color} strokeWidth={2} strokeDasharray={s.dash ? '5 4' : undefined} />
            <text x={24} y={0} fontSize={10.5} fill={C.ink}>
              {s.name}
            </text>
          </g>
        ))}
      </g>
    </svg>
  );
};

/** Cột đứng nhóm (vd velocity: cam kết / hoàn thành theo sprint). */
export const GroupedBars: React.FC<{ labels: string[]; series: { name: string; values: number[]; color: string }[]; height?: number }> = ({ labels, series, height = 220 }) => {
  const W = 640;
  const H = height;
  const L = 40;
  const R = 12;
  const T = 16;
  const B = 46;
  const max = Math.max(1, ...series.flatMap((s) => s.values));
  const step = niceStep(max);
  const niceMax = step * 4;
  const band = (W - L - R) / Math.max(1, labels.length);
  const bw = Math.min(28, (band * 0.7) / series.length);
  const y = (v: number) => T + (H - T - B) * (1 - v / niceMax);
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-auto" role="img">
      {[0, 1, 2, 3, 4].map((f) => (
        <g key={f}>
          <line x1={L} x2={W - R} y1={y(step * f)} y2={y(step * f)} stroke={C.grid} />
          <text x={L - 6} y={y(step * f) + 3} fontSize={10} textAnchor="end" fill={C.ink}>
            {step * f}
          </text>
        </g>
      ))}
      {labels.map((l, k) => {
        const cx = L + band * k + band / 2;
        return (
          <g key={l}>
            {series.map((s, j) => {
              const v = s.values[k] || 0;
              const bx = cx - (bw * series.length) / 2 + j * bw;
              return (
                <g key={s.name}>
                  <rect x={bx + 1} y={y(v)} width={bw - 2} height={H - B - y(v)} fill={s.color} rx={2} />
                  <text x={bx + bw / 2} y={y(v) - 3} fontSize={9.5} textAnchor="middle" fill={C.ink}>
                    {v ? fmtN(v) : ''}
                  </text>
                </g>
              );
            })}
            <text x={cx} y={H - B + 14} fontSize={10} textAnchor="middle" fill={C.ink}>
              {l}
            </text>
          </g>
        );
      })}
      <g transform={`translate(${L}, ${H - 6})`}>
        {series.map((s, k) => (
          <g key={s.name} transform={`translate(${k * 130}, 0)`}>
            <rect x={0} y={-9} width={10} height={10} fill={s.color} rx={2} />
            <text x={15} y={0} fontSize={10.5} fill={C.ink}>
              {s.name}
            </text>
          </g>
        ))}
      </g>
    </svg>
  );
};

/** Cột ngang (theo người / trạng thái). */
export const HBars: React.FC<{ rows: { label: string; value: number; sub?: string; color?: string }[]; unit?: string }> = ({ rows, unit = '' }) => {
  const max = Math.max(1, ...rows.map((r) => r.value));
  return (
    <div className="space-y-1.5">
      {rows.map((r) => (
        <div key={r.label} className="grid grid-cols-[140px_1fr_70px] items-center gap-2 text-[12px]">
          <span className="truncate text-slate-700" title={r.label}>
            {r.label}
          </span>
          <span className="h-4 bg-slate-100 rounded-sm overflow-hidden">
            <span className="block h-full rounded-sm" style={{ width: `${(100 * r.value) / max}%`, background: r.color || C.blue }} />
          </span>
          <span className="text-right tabular-nums text-slate-600">
            {fmtN(r.value)}
            {unit}
            {r.sub && <span className="text-slate-400"> · {r.sub}</span>}
          </span>
        </div>
      ))}
      {!rows.length && <p className="text-[12px] text-slate-400">Không có dữ liệu</p>}
    </div>
  );
};

export const CHART = C;
