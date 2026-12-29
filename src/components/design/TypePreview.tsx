/** Màn iMIS mẫu dựng bằng đúng class .vtx-*; CSS lấy từ cùng nguồn với phần xuất cho dev. */
import React from 'react';
import type { Mode } from '../../design/color';
import { ELEVATION } from '../../design/typeData';
import { previewCss, type Custom } from '../../design/typeStyle';

const R = '.ds-preview';
/** Phần bố cục cố định, rút gọn từ vtx-base.css / vtx-components.css. */
const BASE = `
${R} .vtx-btn{display:inline-flex;align-items:center;justify-content:center;border-style:solid;border-color:transparent;white-space:nowrap;cursor:pointer}
${R} .vtx-btn--secondary:hover{background:var(--ds-color-accent-subtle)}
${R} .vtx-btn--primary:active{background:var(--ds-color-accent-active)}
${R} .vtx-btn--danger:hover,${R} .vtx-btn--success:hover{filter:brightness(1.08)}
${R} .vtx-input,${R} .vtx-select{border-style:solid;padding:0 12px;min-width:0}
${R} .vtx-input:focus,${R} .vtx-select:focus{outline:2px solid var(--ds-color-focus-ring);outline-offset:1px}
${R} .vtx-table-wrap{overflow-x:auto;border:solid var(--ds-border-default);background:var(--ds-surface-default)}
${R} .vtx-table{width:100%;border-collapse:collapse}
${R} .vtx-table th{padding:8px 12px;font-weight:600;text-align:left;white-space:nowrap;border-bottom:1px solid var(--ds-border-default)}
${R} .vtx-table td{padding:8px 12px;border-bottom:1px solid;white-space:nowrap}
${R} .vtx-table .r{text-align:right;font-variant-numeric:tabular-nums}
${R} .vtx-badge{display:inline-flex;white-space:nowrap}
${R} .vtx-kpi{border-style:solid;min-width:0;text-align:left}
${R} .vtx-kpi__label{font-size:12px;font-weight:600}
${R} .vtx-kpi__value{font-weight:700;line-height:1.25;font-variant-numeric:tabular-nums}
${R} .vtx-tab{border:0 solid transparent;padding:8px 0;font-weight:500;white-space:nowrap;cursor:pointer}
${R} .vtx-tab.is-active{font-weight:600}
${R} .vtx-tab:hover{color:var(--ds-text-primary)}
${R} .vtx-sidebar{border-right:1px solid var(--ds-border-default);position:relative;z-index:1}
${R} .vtx-nav__item{display:flex;align-items:center;width:100%;padding:0 12px;font-weight:500;white-space:nowrap;text-align:left;cursor:pointer}
${R} .vtx-nav__item:hover:not(.is-active){background:var(--ds-surface-hover);color:var(--ds-text-primary)}
${R} .vtx-nav__item.is-active{font-weight:600}
${R} .vtx-modal{border-style:solid}
${R} .vtx-modal__head h3{font-weight:600}
${R} [data-type]{cursor:pointer}
${R} [data-type].is-picked{outline:2px dashed #e0592a;outline-offset:3px}
`;
const ROWS = [
  ['HĐ-0142', 'Khách hàng A', '0', 'success', 'Đã thu'],
  ['HĐ-0157', 'Khách hàng B', '8.200', 'warning', 'Sắp đến hạn'],
  ['HĐ-0163', 'Khách hàng C', '3.975', 'danger', 'Quá hạn'],
  ['HĐ-0171', 'Khách hàng D', '5.610', 'info', 'Chờ đối chiếu'],
];
const BARS: [string, number[]][] = [['Quý 1', [42, 35, 7, 9]], ['Quý 2', [55, 38, 17, 14]], ['Quý 3', [61, 52, 9, 12]], ['Quý 4', [78, 49, 29, 8]]];
const METRICS: [string, string][] = [['revenue', 'Doanh thu'], ['cost', 'Chi phí'], ['profit', 'Lợi nhuận'], ['overdue', 'Quá hạn']];
const ds = (k: string) => `var(--ds-${k})`;

export const TypePreview: React.FC<{ vars: Record<string, string>; custom: Custom; scope: string; mode: Mode; picked: string; onPick: (type: string) => void }> = ({ vars, custom, scope, mode, picked, onPick }) => {
  const at = (type: string) => ({ 'data-type': type, title: 'Bấm để chỉnh loại này' });
  const cls = (type: string, c: string) => `${c}${picked === type ? ' is-picked' : ''}`;
  const btn = (type: string, label: string) => <button type="button" {...at(type)} className={cls(type, `vtx-btn vtx-${type}`)}>{label}</button>;
  return (
    <div
      className="ds-preview rounded-[4px] border border-slate-300 overflow-hidden text-[13px]"
      style={{ ...(vars as React.CSSProperties), ...(ELEVATION[mode] as React.CSSProperties), background: ds('surface-page'), color: ds('text-primary') }}
      onClick={(e) => {
        const t = (e.target as Element).closest<HTMLElement>('[data-type]')?.dataset.type;
        if (t) onPick(t);
      }}
      data-testid="type-preview"
    >
      <style>{BASE + previewCss(R, custom, scope, mode)}</style>
      <div className="flex">
        <nav {...at('menu')} className={cls('menu', 'vtx-sidebar w-[148px] shrink-0 p-2 space-y-0.5 max-sm:hidden')} aria-label="Menu mẫu">
          {['Tổng quan', 'Công nợ phải thu', 'Công nợ phải trả', 'Hợp đồng'].map((m, i) => <button key={m} type="button" className={`vtx-nav__item${i === 1 ? ' is-active' : ''}`}>{m}</button>)}
        </nav>
        <div className="flex-1 min-w-0 p-4 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-[16px] font-semibold">Công nợ phải thu</p>
            <div className="flex flex-wrap gap-2.5">{btn('btn--secondary', 'Xuất Excel')}{btn('btn--primary', 'Ghi nhận thu tiền')}</div>
          </div>
          <div {...at('tab')} className={cls('tab', 'flex overflow-x-auto')} style={{ borderBottom: `1px solid ${ds('border-default')}` }}>
            {['Phải thu', 'Khó đòi', 'Dự thu'].map((x, i) => <button key={x} type="button" className={`vtx-tab${i === 0 ? ' is-active' : ''}`}>{x}</button>)}
          </div>
          <div {...at('kpi')} className={cls('kpi', 'grid grid-cols-3 gap-3')}>
            {[['Còn phải thu', '17.785'], ['Quá hạn', '3.975'], ['Thu trong tháng', '6.420']].map(([l, n]) => <div key={l} className="vtx-kpi"><div className="vtx-kpi__label">{l}</div><div className="vtx-kpi__value">{n}</div></div>)}
          </div>
          <div {...at('input')} className={cls('input', 'flex flex-wrap gap-2.5')}>
            <input className="vtx-input w-48" defaultValue="Khách hàng B" aria-label="Ô tìm kiếm mẫu" />
            <select className="vtx-select w-36" aria-label="Ô chọn mẫu"><option>Quý 4/2026</option><option>Quý 3/2026</option></select>
          </div>
          <div {...at('table')} className={cls('table', 'vtx-table-wrap')}>
            <table className="vtx-table">
              <thead><tr><th>Hợp đồng</th><th>Khách hàng</th><th style={{ textAlign: 'right' }}>Còn phải thu (triệu)</th><th>Trạng thái</th></tr></thead>
              <tbody>
                {ROWS.map(([code, name, value, st, label]) => (
                  <tr key={code}><td>{code}</td><td>{name}</td><td className="r">{value}</td><td><span {...at('badge')} className={cls('badge', `vtx-badge vtx-badge--${st}`)}>{label}</span></td></tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="grid gap-4 md:grid-cols-2 items-start [&>*]:min-w-0">
            <div {...at('metric')} className={cls('metric', 'p-3')} style={{ background: ds('surface-default'), border: `1px solid ${ds('border-default')}` }}>
              <p className="font-semibold">Kết quả theo quý (tỷ đồng)</p>
              <div className="flex flex-wrap gap-x-3 text-[12px] mb-2" style={{ color: ds('text-secondary') }}>{METRICS.map(([k, l]) => <span key={k} className="inline-flex items-center gap-1"><i className="w-2.5 h-2.5 rounded-[2px]" style={{ background: ds(`metric-${k}`) }} />{l}</span>)}</div>
              <div className="flex justify-around gap-2">
                {BARS.map(([q, vals]) => (
                  <div key={q} className="flex-1 min-w-0 text-center text-[12px]" style={{ color: ds('text-secondary') }}>
                    <div className="flex items-end justify-center gap-[2px] h-[110px]" style={{ borderBottom: `1px solid ${ds('border-strong')}` }}>
                      {vals.map((n, i) => <i key={i} title={`${METRICS[i][1]} ${q}: ${n} tỷ đồng`} style={{ height: `${(n / 80) * 100}%`, width: ds('metric-bar-width'), flexShrink: 1, minWidth: 0, background: ds(`metric-${METRICS[i][0]}`), borderRadius: `${ds('metric-bar-radius')} ${ds('metric-bar-radius')} 0 0` }} />)}
                    </div>
                    {q}
                  </div>
                ))}
              </div>
            </div>
            <div {...at('modal')} className={cls('modal', 'vtx-modal')}>
              <div className="vtx-modal__head px-4 py-3" style={{ borderBottom: `1px solid ${ds('border-default')}` }}><h3>Duyệt khoản thu</h3></div>
              <p className="px-4 py-3" style={{ color: ds('text-secondary') }}>Khách hàng B, 8.200 triệu đồng.</p>
              <div className="flex flex-wrap justify-end gap-2.5 px-4 py-3" style={{ borderTop: `1px solid ${ds('border-default')}` }}>{btn('btn--danger', 'Từ chối')}{btn('btn--success', 'Duyệt')}</div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
