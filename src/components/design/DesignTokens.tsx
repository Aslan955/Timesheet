/** Tab Design system: sửa token --ds-*, xem ngay trên màn iMIS mẫu, kiểm chữ đọc được, phát hành và xuất. */
import React, { useState } from 'react';
import { Copy, Download, RotateCcw, Send, Undo2, Wand2 } from 'lucide-react';
import { inspect, type Mode } from '../../design/color';
import { KIND_LABEL, PAIRS, TOKENS } from '../../design/studioData';
import { failingTypes } from '../../design/typeStyle';
import { can, cssVars, exportCss, exportJson, failing, pairRatio, same, studio, suggestFix, tokenValue, useStudio, type Release } from '../../design/studioStore';
import { Btn, erp, FormRow, Panel, Segmented } from '../erp/Erp';
import { PagedRows } from '../erp/Paging';
import { copyText, HexInput, LEVEL, LevelTag, Modal } from './studioUi';

const ROWS = [
  { code: 'HĐ-0142', name: 'Khách hàng A', value: '0', st: ['success', 'Đã thu'] },
  { code: 'HĐ-0157', name: 'Khách hàng B', value: '8.200', st: ['warning', 'Sắp đến hạn'] },
  { code: 'HĐ-0163', name: 'Khách hàng C', value: '3.975', st: ['danger', 'Quá hạn'] },
  { code: 'HĐ-0171', name: 'Khách hàng D', value: '5.610', st: ['info', 'Chờ đối chiếu'] },
];
const v = (k: string) => `var(--ds-${k})`;

/** Màn iMIS thu nhỏ, chỉ đọc biến --ds-* đang sửa. */
const MiniScreen: React.FC<{ vars: Record<string, string>; chart: string[] }> = ({ vars, chart }) => (
  <div style={{ ...(vars as React.CSSProperties), background: v('surface-page'), color: v('text-primary') }} className="rounded-[4px] overflow-hidden text-[12.5px]" data-testid="mini-screen">
    <div className="flex items-center justify-between px-4 h-10 font-semibold" style={{ background: v('color-brand'), color: '#fff' }}>
      iMIS <span className="text-[11.5px] font-normal">Công nợ phải thu</span>
    </div>
    <div className="p-3">
      <div className="rounded-[8px] p-3 space-y-3" style={{ background: v('surface-default'), border: `1px solid ${v('border-subtle')}` }}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <p className="text-[16px] font-semibold">Công nợ phải thu</p>
            <p style={{ color: v('text-muted') }}>Cập nhật hôm nay, <span style={{ color: v('text-link') }} className="underline">xem lịch sử</span></p>
          </div>
          <div className="flex flex-wrap gap-2">
            {[['color-accent', 'Ghi nhận thu tiền'], ['color-accent-hover', 'Rê chuột'], ['color-accent-active', 'Đang bấm']].map(([k, label]) => (
              <span key={k} className="h-8 px-3 rounded-[4px] inline-flex items-center font-medium" style={{ background: v(k), color: v('color-on-accent') }}>{label}</span>
            ))}
            <span className="h-8 px-3 rounded-[4px] inline-flex items-center font-medium" style={{ border: `1px solid ${v('border-default')}`, color: v('text-secondary') }}>Xuất Excel</span>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <span className="h-8 px-2 w-44 rounded-[4px] inline-flex items-center" style={{ border: `1px solid ${v('border-strong')}`, color: v('text-muted') }}>Tìm hợp đồng, khách hàng</span>
          <span className="h-8 px-2 w-32 rounded-[4px] inline-flex items-center" style={{ border: `1px solid ${v('color-accent')}`, boxShadow: `0 0 0 2px ${v('color-focus-ring')}` }}>Khối A</span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full border-collapse">
            <thead>
              <tr style={{ background: v('surface-sunken'), color: v('text-secondary') }}>
                {['Hợp đồng', 'Khách hàng', 'Còn phải thu (triệu)', 'Trạng thái'].map((h, i) => <th key={h} className={`px-2 py-2 font-semibold whitespace-nowrap ${i === 2 ? 'text-right' : 'text-left'}`}>{h}</th>)}
              </tr>
            </thead>
            <tbody>
              {ROWS.map((r, i) => (
                <tr key={r.code} style={{ borderBottom: `1px solid ${v('border-default')}`, background: i === 1 ? v('surface-selected') : undefined }}>
                  <td className="px-2 py-2 whitespace-nowrap" style={{ color: v('text-link') }}>{r.code}</td>
                  <td className="px-2 py-2">{r.name}</td>
                  <td className="px-2 py-2 text-right tabular-nums">{r.value}</td>
                  <td className="px-2 py-2"><span className="px-2 py-0.5 rounded-full text-[11.5px] font-semibold whitespace-nowrap" style={{ color: v(`status-${r.st[0]}`), background: v(`status-${r.st[0]}-surface`) }}>{r.st[1]}</span></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="flex items-center gap-[2px] h-3" title="Bảng màu biểu đồ chuẩn">{chart.map((c, i) => <i key={i} className="flex-1 h-full first:rounded-l-[3px] last:rounded-r-[3px]" style={{ background: c }} />)}</div>
      </div>
    </div>
  </div>
);

const saveFile = (name: string, text: string) => {
  const url = URL.createObjectURL(new Blob([text], { type: 'text/plain' }));
  Object.assign(document.createElement('a'), { href: url, download: name }).click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
};

export const DesignTokens: React.FC<{ say: (m: string) => void }> = ({ say }) => {
  const s = useStudio();
  const [mode, setMode] = useState<Mode>('light');
  const [fmt, setFmt] = useState<'diff' | 'all' | 'json'>('diff');
  const [publish, setPublish] = useState(false);
  const [note, setNote] = useState('');
  const editable = can(s, 'Pages.DesignStudio.Tokens');
  const canPublish = can(s, 'Pages.DesignStudio.Publish');
  const bad = failing(s.tokens).length + failingTypes(s.tokens, s.custom).length;
  const dirty = !same(s, s.releases[0]);
  const text = fmt === 'json' ? exportJson(s.tokens, s.standard, s.custom) : exportCss(s.tokens, s.standard, fmt === 'all', s.custom);
  const fixAll = () => {
    const left = studio.fixAll();
    say(left ? `Còn ${left} cặp phải chỉnh tay` : 'Đã chỉnh, mọi cặp chữ và nền đều đọc được');
  };
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-3 bg-white border border-slate-300 rounded-[4px] px-3 py-2">
        <Segmented value={mode} onChange={setMode} options={[{ key: 'light', label: 'Giao diện sáng' }, { key: 'dark', label: 'Giao diện tối' }]} />
        <span className="text-[12px] text-slate-600">
          Bản đang phát hành: <b>v{s.releases[0].v}</b>
          {dirty && <span className="text-amber-800">, có thay đổi chưa phát hành</span>}
        </span>
        <span className="ml-auto flex flex-wrap gap-2">
          {editable && bad > 0 && <Btn icon={Wand2} onClick={fixAll}>Tự sửa {bad} cặp chưa đạt</Btn>}
          {dirty && editable && <Btn icon={Undo2} onClick={() => window.confirm('Bỏ mọi thay đổi chưa phát hành?') && studio.restore(s.releases[0])}>Bỏ thay đổi</Btn>}
          {canPublish && <Btn variant="success" icon={Send} disabled={!dirty || bad > 0} title={bad ? 'Còn cặp chữ / nền chưa đạt (ở tab này hoặc tab Theo loại) nên chưa phát hành được' : undefined} onClick={() => (setNote(''), setPublish(true))}>Phát hành v{s.releases[0].v + 1}</Btn>}
        </span>
      </div>

      <div className="grid gap-3 xl:grid-cols-[430px_minmax(0,1fr)] items-start">
        <Panel title="Token màu">
          <div className="space-y-4">
            {[...new Set(TOKENS.map((t) => t.group))].map((g) => (
              <div key={g}>
                <h3 className="font-semibold text-[12.5px] text-[#1e3a5f] mb-1.5">{g}</h3>
                <div className="space-y-1.5">
                  {TOKENS.filter((t) => t.group === g).map((t) => {
                    const val = tokenValue(s.tokens, mode, t.key);
                    return (
                      <div key={t.key} className="flex items-center gap-2">
                        <div className="flex-1 min-w-0">
                          <p className="truncate">{t.label}</p>
                          <p className="text-[11px] text-slate-500 truncate">--ds-{t.key}</p>
                        </div>
                        {editable && val !== t[mode] && (
                          <button type="button" onClick={() => studio.setToken(mode, t.key, t[mode])} title={`Về giá trị gốc ${t[mode].toUpperCase()}`} aria-label={`Về giá trị gốc ${t.label}`} className="w-7 h-7 grid place-items-center text-slate-500 hover:text-slate-800 cursor-pointer"><RotateCcw size={13} /></button>
                        )}
                        <HexInput value={val} disabled={!editable} label={t.label} onChange={(h) => studio.setToken(mode, t.key, h)} />
                      </div>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        </Panel>

        <div className="space-y-3 min-w-0">
          <Panel title="Xem ngay trên màn iMIS mẫu"><MiniScreen vars={cssVars(s.tokens, mode)} chart={s.standard.categorical.colors} /></Panel>
          <Panel title="Chữ có đọc được không" noPad>
            <div className="overflow-x-auto">
              <table className={erp.table}>
                <thead><tr>{['Cặp chữ / nền', 'Mẫu', 'Tương phản', 'Kết quả', ''].map((h) => <th key={h} className={erp.th}>{h}</th>)}</tr></thead>
                <tbody>
                  {PAIRS.map((p) => {
                    const r = pairRatio(s.tokens, mode, p);
                    const ok = r >= p.need;
                    const hex = ok || !editable ? null : suggestFix(s.tokens, mode, p);
                    return (
                      <tr key={p.label} className={erp.tr}>
                        <td className={erp.td}>{p.label}</td>
                        <td className={erp.td} style={cssVars(s.tokens, mode) as React.CSSProperties}>
                          <span className="inline-block rounded-[3px]" style={{ background: v('surface-default') }}><span className="inline-block px-2 py-0.5 rounded-[3px] font-semibold" style={{ color: v(p.fg), background: v(p.bg) }}>Aa 123</span></span>
                        </td>
                        <td className={`${erp.td} ${erp.num}`}>{(Math.floor(r * 100) / 100).toFixed(2).replace('.', ',')} / {String(p.need).replace('.', ',')}</td>
                        <td className={erp.td}><LevelTag level={ok ? 'pass' : 'fail'} /></td>
                        <td className={erp.td}>
                          {hex && <button type="button" onClick={() => studio.setToken(mode, p.fix, hex)} className="inline-flex items-center gap-1.5 text-[#1f5fa8] font-semibold hover:underline cursor-pointer whitespace-nowrap"><i className="w-3.5 h-3.5 rounded-[2px]" style={{ background: hex }} />Đổi thành {hex.toUpperCase()}</button>}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </Panel>
        </div>
      </div>

      <div className="grid gap-3 xl:grid-cols-2 items-start">
        <Panel title="Bảng màu biểu đồ chuẩn">
          <div className="space-y-3">
            {(Object.keys(KIND_LABEL) as (keyof typeof KIND_LABEL)[]).map((k) => (
              <div key={k}>
                <p className="mb-1 flex flex-wrap items-center gap-x-2 gap-y-1">
                  <span><b>{KIND_LABEL[k]}</b>: {s.standard[k].name}</span>
                  <span className="ml-auto inline-flex items-center gap-1.5 text-[11.5px] text-slate-600">Nền sáng <LevelTag level={inspect(s.standard[k].colors, k, 'light').level} /> Nền tối <LevelTag level={inspect(s.standard[k].colors, k, 'dark').level} /></span>
                </p>
                <div className="flex h-7 rounded-[3px] overflow-hidden border border-slate-200">{s.standard[k].colors.map((c, i) => <i key={i} className="flex-1" style={{ background: c }} title={c.toUpperCase()} />)}</div>
              </div>
            ))}
            <p className="text-[12px] text-slate-500">Muốn đổi: mở một bảng màu ở tab Phối màu rồi bấm Đặt làm chuẩn.</p>
          </div>
        </Panel>
        {can(s, 'Pages.DesignStudio.Export') && (
          <Panel
            title="Xuất cho dev"
            actions={
              <>
                <Segmented value={fmt} onChange={setFmt} options={[{ key: 'diff', label: 'CSS phần thay đổi' }, { key: 'all', label: 'CSS đầy đủ' }, { key: 'json', label: 'JSON' }]} />
                <Btn icon={Copy} onClick={() => copyText(text, say, 'Đã sao chép')}>Sao chép</Btn>
                <Btn icon={Download} onClick={() => saveFile(fmt === 'json' ? 'imis-tokens.json' : 'imis-tokens.css', text)}>Tải file</Btn>
              </>
            }
          >
            <pre className="m-0 max-h-72 overflow-auto text-[12px] leading-5 bg-slate-50 border border-slate-200 rounded-[3px] p-2" data-testid="export">{text}</pre>
          </Panel>
        )}
      </div>

      <Panel title="Lịch sử phát hành" noPad>
        <div className="overflow-x-auto">
          <table className={erp.table}>
            <thead><tr>{['Bản', 'Thời điểm', 'Người phát hành', 'Nội dung', ''].map((h) => <th key={h} className={erp.th}>{h}</th>)}</tr></thead>
            <tbody>
              <PagedRows
                rows={s.releases}
                render={(r: Release) => (
                  <tr key={r.v} className={erp.tr}>
                    <td className={erp.td}>v{r.v}</td>
                    <td className={`${erp.td} whitespace-nowrap`}>{new Date(r.at).toLocaleString('vi-VN')}</td>
                    <td className={erp.td}>{r.by}</td>
                    <td className={erp.td}>{r.note}</td>
                    <td className={erp.td}>
                      {canPublish && !same(r, s) && <Btn onClick={() => (!dirty || window.confirm('Thay đổi chưa phát hành sẽ mất. Tiếp tục?')) && (studio.restore(r), say(`Đã nạp lại v${r.v}. Kiểm tra rồi bấm Phát hành`))}>Nạp lại bản này</Btn>}
                    </td>
                  </tr>
                )}
              />
            </tbody>
          </table>
        </div>
      </Panel>

      {publish && (
        <Modal
          title={`Phát hành bản v${s.releases[0].v + 1}`}
          onClose={() => setPublish(false)}
          footer={
            <>
              <Btn onClick={() => setPublish(false)}>Huỷ</Btn>
              <Btn variant="success" disabled={!note.trim()} onClick={() => (studio.publish(note.trim()), setPublish(false), say('Đã phát hành'))}>Phát hành</Btn>
            </>
          }
        >
          <p className="flex gap-2 text-[12.5px]"><LEVEL.pass.icon size={15} className={`${LEVEL.pass.text} shrink-0 mt-0.5`} />Cả hai giao diện sáng và tối đều đạt tương phản chữ.</p>
          <FormRow label="Nội dung thay đổi" required><input autoFocus value={note} onChange={(e) => setNote(e.target.value)} className={erp.inputFull} /></FormRow>
        </Modal>
      )}
    </div>
  );
};
