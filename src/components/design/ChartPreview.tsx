/** Xem thử bảng màu trên biểu đồ kiểu iMIS. Số liệu minh hoạ, cố định để so các bảng màu với nhau. */
import React, { useState } from 'react';
import { BLOCKS, type Demo } from '../../design/studioData';
import { inkOn, type Mode, type PaletteKind } from '../../design/color';
import { erp } from '../erp/Erp';

const QUARTERS = ['Quý 1', 'Quý 2', 'Quý 3', 'Quý 4'];
const DATA = [[42, 55, 61, 78], [35, 38, 52, 49], [58, 47, 44, 63], [21, 33, 39, 46], [28, 25, 36, 31], [49, 60, 57, 70], [16, 22, 19, 27], [31, 29, 45, 40]];
const MONTHS = Array.from({ length: 12 }, (_, i) => `T${i + 1}`);
const HEAT = BLOCKS.slice(0, 6).map((_, r) => MONTHS.map((_, c) => Math.round(50 + 48 * Math.sin(r * 1.7 + c * 0.62) * Math.cos(c * 0.31 - r))));
const VAR = [18, 7, -4, -15, 11, -9, 2, -20];
const INK = { light: { fg: '#1e1e1e', sub: '#5f6b7a', grid: '#e4e8ee', bg: '#ffffff' }, dark: { fg: '#f7f8fa', sub: '#a3adba', grid: '#343a43', bg: '#1e1e1e' } };

type Tip = { x: number; y: number; text: string } | null;
const W = 420;
const H = 190;

const Card: React.FC<{ title: string; mode: Mode; children: (tip: (text: string) => { onMouseMove: (e: React.MouseEvent) => void; onMouseLeave: () => void }) => React.ReactNode }> = ({ title, mode, children }) => {
  const [tip, setTip] = useState<Tip>(null);
  const c = INK[mode];
  const on = (text: string) => ({
    onMouseMove: (e: React.MouseEvent) => {
      const box = e.currentTarget.closest('figure')!.getBoundingClientRect();
      setTip({ x: Math.min(e.clientX - box.left + 10, box.width - 150), y: e.clientY - box.top - 30, text });
    },
    onMouseLeave: () => setTip(null),
  });
  return (
    <figure className="relative m-0 p-3 rounded-[4px] border min-w-0" style={{ background: c.bg, borderColor: c.grid, color: c.fg }}>
      <figcaption className="text-[12px] font-semibold mb-2">{title}</figcaption>
      {children(on)}
      {tip && (
        <div className="absolute z-10 pointer-events-none px-2 py-1 rounded-[3px] text-[11px] font-semibold whitespace-nowrap shadow" style={{ left: tip.x, top: tip.y, background: c.fg, color: c.bg }}>
          {tip.text}
        </div>
      )}
    </figure>
  );
};

/** Tên + số liệu cho từng màu; màu thêm ngoài ngữ cảnh thì đặt tên Khoản n. */
const seriesOf = (d: Demo, n: number) => ({
  names: Array.from({ length: n }, (_, i) => d.labels?.[i] ?? `Khoản ${i + 1}`),
  rows: Array.from({ length: n }, (_, i) => d.data?.[i] ?? DATA[i]),
});

const Legend: React.FC<{ colors: string[]; names: string[]; sub: string }> = ({ colors, names, sub }) => (
  <div className="flex flex-wrap gap-x-3 gap-y-1 mt-2 text-[11px]" style={{ color: sub }}>
    {colors.map((c, i) => (
      <span key={i} className="inline-flex items-center gap-1">
        <i className="w-2.5 h-2.5 rounded-[2px]" style={{ background: c }} />
        {names[i]}
      </span>
    ))}
  </div>
);

const Axis: React.FC<{ mode: Mode; y: (v: number) => number }> = ({ mode, y }) => (
  <g>
    {[0, 25, 50, 75].map((v) => (
      <g key={v}>
        <line x1={26} x2={W} y1={y(v)} y2={y(v)} stroke={INK[mode].grid} />
        <text x={20} y={y(v) + 3} textAnchor="end" fontSize="10" fill={INK[mode].sub}>{v}</text>
      </g>
    ))}
  </g>
);

const Categorical: React.FC<{ colors: string[]; mode: Mode; demo: Demo }> = ({ colors, mode, demo }) => {
  const cs = colors.slice(0, 8);
  const { names, rows } = seriesOf(demo, cs.length);
  const ink = INK[mode];
  const y = (v: number) => 160 - v * 1.85;
  const gw = (W - 30) / 4;
  const bw = Math.min(20, (gw - 14) / cs.length);
  const xl = (i: number) => 40 + (i * (W - 140)) / 3;
  // Nhãn cuối đường: giãn tối thiểu 12px để không đè nhau
  const endY: number[] = [];
  rows.map((r, i) => [y(r[3]) + 3, i]).sort((a, b) => a[0] - b[0]).reduce((prev, [v, i]) => (endY[i] = Math.max(v, prev + 12)), -99);
  const total = cs.reduce((s, _, i) => s + rows[i][3], 0);
  return (
    <>
      <Card title={`${demo.title} (tỷ đồng)`} mode={mode}>
        {(tip) => (
          <>
            <svg viewBox={`0 0 ${W} ${H - 8}`} className="w-full" role="img" aria-label={`Biểu đồ cột: ${demo.title}`}>
              <Axis mode={mode} y={y} />
              {QUARTERS.map((q, qi) => {
                const x0 = 30 + qi * gw + (gw - bw * cs.length) / 2;
                return (
                  <g key={q}>
                    {cs.map((c, i) => (
                      <path key={i} d={`M${x0 + i * bw},${y(0)}V${y(rows[i][qi]) + 3}q0,-3 3,-3H${x0 + (i + 1) * bw - 5}q3,0 3,3V${y(0)}Z`} fill={c} {...tip(`${names[i]} · ${q}: ${rows[i][qi]} tỷ`)} />
                    ))}
                    <text x={30 + qi * gw + gw / 2} y={176} textAnchor="middle" fontSize="10.5" fill={ink.sub}>{q}</text>
                  </g>
                );
              })}
            </svg>
            <Legend colors={cs} names={names} sub={ink.sub} />
          </>
        )}
      </Card>
      <Card title={`${demo.title}, xu hướng qua các quý`} mode={mode}>
        {(tip) => (
          <>
            <svg viewBox={`0 0 ${W} ${H - 8}`} className="w-full" role="img" aria-label={`Biểu đồ đường: ${demo.title}`}>
              <Axis mode={mode} y={y} />
              {cs.map((c, i) => <polyline key={i} points={rows[i].map((v, q) => `${xl(q)},${y(v)}`).join(' ')} fill="none" stroke={c} strokeWidth="2" strokeLinejoin="round" />)}
              {cs.map((c, i) => rows[i].map((v, q) => (
                <g key={`${i}-${q}`} {...tip(`${names[i]} · ${QUARTERS[q]}: ${v} tỷ`)}>
                  <circle cx={xl(q)} cy={y(v)} r="9" fill="transparent" />
                  <circle cx={xl(q)} cy={y(v)} r="4" fill={c} stroke={ink.bg} strokeWidth="2" />
                </g>
              )))}
              {cs.length <= 4 && cs.map((_, i) => <text key={i} x={xl(3) + 9} y={endY[i]} fontSize="10.5" fill={ink.fg}>{names[i]}</text>)}
              {QUARTERS.map((q, i) => <text key={q} x={xl(i)} y={176} textAnchor="middle" fontSize="10.5" fill={ink.sub}>{q}</text>)}
            </svg>
            <Legend colors={cs} names={names} sub={ink.sub} />
          </>
        )}
      </Card>
      {demo.whole && <Card title={`${demo.title}, tỷ trọng quý 4`} mode={mode}>
        {(tip) => (
          <>
            <div className="flex gap-[2px] h-9">
              {cs.map((c, i) => {
                const pct = Math.round((rows[i][3] / total) * 100);
                return (
                  <div key={i} className="grid place-items-center text-[11px] font-semibold first:rounded-l-[3px] last:rounded-r-[3px] overflow-hidden" style={{ flex: rows[i][3], background: c, color: inkOn(c) }} {...tip(`${names[i]}: ${pct}%`)}>
                    {pct >= 7 && `${pct}%`}
                  </div>
                );
              })}
            </div>
            <Legend colors={cs} names={names} sub={ink.sub} />
          </>
        )}
      </Card>}
    </>
  );
};

const Heat: React.FC<{ colors: string[]; mode: Mode; demo: Demo }> = ({ colors, mode, demo }) => (
  <Card title={`${demo.title} (${demo.unit ?? 'tỷ đồng'})`} mode={mode}>
    {(tip) => (
      <>
        <div className="grid gap-[2px] text-[10.5px]" style={{ gridTemplateColumns: '52px repeat(12, minmax(0, 1fr))' }}>
          <span />
          {MONTHS.map((w) => <span key={w} className="text-center" style={{ color: INK[mode].sub }}>{w}</span>)}
          {HEAT.map((row, r) => (
            <React.Fragment key={r}>
              <span className="self-center" style={{ color: INK[mode].sub }}>{BLOCKS[r]}</span>
              {row.map((v, c) => {
                const bg = colors[Math.min(colors.length - 1, Math.floor((v / 100) * colors.length))];
                return <span key={c} className="h-7 grid place-items-center rounded-[2px] tabular-nums" style={{ background: bg, color: inkOn(bg) }} {...tip(`${BLOCKS[r]} · ${MONTHS[c]}: ${v} ${demo.unit ?? 'tỷ đồng'}`)}>{v}</span>;
              })}
            </React.Fragment>
          ))}
        </div>
        <div className="flex items-center gap-2 mt-3 text-[11px]" style={{ color: INK[mode].sub }}>
          Ít
          <span className="flex">{colors.map((c, i) => <i key={i} className="w-6 h-2.5" style={{ background: c }} />)}</span>
          Nhiều
        </div>
      </>
    )}
  </Card>
);

const Variance: React.FC<{ colors: string[]; mode: Mode; demo: Demo }> = ({ colors, mode, demo }) => (
  <Card title={`${demo.title} (${demo.unit ?? '%'})`} mode={mode}>
    {(tip) => (
      <div className="space-y-1.5 text-[11px]">
        {VAR.map((v, i) => {
          // −20…+20 → ô màu từ đầu phải (hụt) sang đầu trái (vượt)
          const c = colors[Math.round(((20 - v) / 40) * (colors.length - 1))];
          return (
            <div key={i} className="grid grid-cols-[52px_1fr] items-center gap-2" {...tip(`${BLOCKS[i]}: ${v > 0 ? '+' : ''}${v} ${demo.unit ?? '%'}`)}>
              <span style={{ color: INK[mode].sub }}>{BLOCKS[i]}</span>
              <span className="relative h-5">
                <i className="absolute top-0 bottom-0 left-1/2 w-px" style={{ background: INK[mode].sub }} />
                <i className="absolute top-0.5 bottom-0.5 rounded-[2px]" style={{ background: c, width: `${Math.abs(v) * 1.8}%`, [v > 0 ? 'left' : 'right']: '50%', boxShadow: `inset 0 0 0 1px ${INK[mode].grid}` }} />
                <span className="absolute top-0.5 tabular-nums" style={{ [v > 0 ? 'left' : 'right']: `${51.5 + Math.abs(v) * 1.8}%` }}>{v > 0 ? '+' : ''}{v}</span>
              </span>
            </div>
          );
        })}
      </div>
    )}
  </Card>
);

export const ChartPreview: React.FC<{ colors: string[]; kind: PaletteKind; mode: Mode; demo: Demo; table?: boolean }> = ({ colors, kind, mode, demo, table }) => {
  if (!colors.length) return null;
  const { names, rows } = seriesOf(demo, Math.min(colors.length, 8));
  if (table && kind === 'categorical')
    return (
      <div className="overflow-x-auto">
        <table className={erp.table}>
          <thead><tr><th className={erp.th}>Chỉ tiêu</th>{QUARTERS.map((q) => <th key={q} className={erp.th}>{q}</th>)}</tr></thead>
          <tbody>
            {colors.slice(0, 8).map((c, i) => (
              <tr key={i} className={erp.tr}>
                <td className={erp.td}><i className="inline-block w-2.5 h-2.5 rounded-[2px] mr-2" style={{ background: c }} />{names[i]}</td>
                {rows[i].map((v, q) => <td key={q} className={`${erp.td} ${erp.num}`}>{v}</td>)}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  return (
    <div className={`grid gap-3 ${kind === 'categorical' ? 'xl:grid-cols-2 xl:[&>*:nth-child(3)]:col-span-2' : ''}`}>
      {kind === 'categorical' ? <Categorical colors={colors} mode={mode} demo={demo} /> : kind === 'sequential' ? <Heat colors={colors} mode={mode} demo={demo} /> : <Variance colors={colors} mode={mode} demo={demo} />}
    </div>
  );
};
