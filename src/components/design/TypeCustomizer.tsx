/** Tab Theo loại: chỉnh màu, bo góc, đổ bóng, viền, kích thước cho từng loại thành phần, toàn hệ thống hoặc riêng phân hệ. */
import React, { useState } from 'react';
import { RotateCcw, Send, Wand2 } from 'lucide-react';
import type { Mode } from '../../design/color';
import { DERIVED, TOKENS } from '../../design/studioData';
import { can, cssVars, same, studio, useStudio } from '../../design/studioStore';
import { LOOKS, LOOK_KEYS, PROPS, SCOPES, SHADOWS, TYPES, type Prop } from '../../design/typeData';
import { changedCount, effective, failingTypes, ownValue, packShadow, parseShadow, rawValue, solidOf, typeFix, typeRatio, type Shadow } from '../../design/typeStyle';
import { Btn, erp, Panel, Segmented } from '../erp/Erp';
import { TypePreview } from './TypePreview';
import { HexInput, LevelTag } from './studioUi';

const DERIVED_LABEL: Record<string, string> = {
  'color-accent-subtle': 'Màu nhấn pha nhạt', 'color-accent-border': 'Viền màu nhấn', 'surface-selected': 'Nền dòng đang chọn', 'surface-hover': 'Nền khi rê chuột',
  'status-success-surface': 'Nền Thành công', 'status-warning-surface': 'Nền Cảnh báo', 'status-danger-surface': 'Nền Lỗi / từ chối', 'status-info-surface': 'Nền Thông tin',
};
const COLOR_REFS = [...TOKENS.map((t) => [t.key, t.label]), ...DERIVED.filter((d) => DERIVED_LABEL[d.key]).map((d) => [d.key, DERIVED_LABEL[d.key]])];
const WEIGHTS: [string, string][] = [['400', 'Thường'], ['500', 'Vừa'], ['600', 'Hơi đậm'], ['700', 'Đậm']];

const Slider: React.FC<{ label: string; value: number; min: number; max: number; unit?: string; pill?: boolean; disabled?: boolean; onChange: (n: number) => void }> = ({ label, value, min, max, unit = 'px', pill, disabled, onChange }) => {
  const round = pill && value > max;
  const send = (n: number) => Number.isFinite(n) && onChange(pill && n >= max ? 999 : Math.min(max, Math.max(min, Math.round(n))));
  return (
    <span className="flex items-center gap-2">
      <input type="range" min={min} max={max} value={Math.min(value, max)} disabled={disabled} onChange={(e) => send(+e.target.value)} aria-label={label} className="flex-1 min-w-0 h-8 accent-[#1f5fa8] cursor-pointer disabled:cursor-not-allowed" />
      <span className="w-[58px] text-right tabular-nums text-slate-700">{round ? 'Tròn' : `${value} ${unit}`}</span>
    </span>
  );
};

const ShadowEdit: React.FC<{ label: string; value: string; disabled?: boolean; onChange: (v: string) => void }> = ({ label, value, disabled, onChange }) => {
  const own = parseShadow(value);
  const put = (patch: Partial<Shadow>) => onChange(packShadow({ ...own!, ...patch }));
  return (
    <div className="space-y-1">
      <select value={own ? 'own' : value} disabled={disabled} aria-label={label} className={erp.inputFull} onChange={(e) => onChange(e.target.value === 'own' ? packShadow({ y: 4, blur: 12, spread: 0, alpha: 15, hex: '#000000' }) : e.target.value)}>
        {SHADOWS.map((x) => <option key={x.key} value={x.key}>{x.label}</option>)}
        <option value="own">Tự chỉnh</option>
      </select>
      {own && (
        <div className="grid grid-cols-[72px_minmax(0,1fr)] items-center gap-x-2 text-[12px] pl-2 border-l-2 border-slate-200">
          Độ lệch<Slider label={`${label}: độ lệch`} value={own.y} min={0} max={32} disabled={disabled} onChange={(y) => put({ y })} />
          Độ mờ<Slider label={`${label}: độ mờ`} value={own.blur} min={0} max={64} disabled={disabled} onChange={(blur) => put({ blur })} />
          Độ lan<Slider label={`${label}: độ lan`} value={own.spread} min={-12} max={12} disabled={disabled} onChange={(spread) => put({ spread })} />
          Độ đậm<Slider label={`${label}: độ đậm`} value={own.alpha} min={0} max={80} unit="%" disabled={disabled} onChange={(alpha) => put({ alpha })} />
          Màu bóng<HexInput value={own.hex} label={`${label}: màu bóng`} disabled={disabled} onChange={(hex) => put({ hex })} />
        </div>
      )}
    </div>
  );
};

export const TypeCustomizer: React.FC<{ say: (m: string) => void; onPublish: () => void }> = ({ say, onPublish }) => {
  const s = useStudio();
  const [scope, setScope] = useState('all');
  const [mode, setMode] = useState<Mode>('light');
  const [type, setType] = useState('common');
  const editable = can(s, 'Pages.DesignStudio.Types');
  const def = TYPES.find((t) => t.key === type)!;
  const scopeLabel = SCOPES.find((x) => x.key === scope)!.label;
  const bad = failingTypes(s.tokens, s.custom);
  const dirty = !same(s, s.releases[0]);
  const look = LOOKS.find((l) => LOOK_KEYS.every((id) => rawValue(s.custom, scope, 'light', PROPS.get(id)!) === (l.set[id] ?? PROPS.get(id)!.base.light)));
  const put = (id: string, v: string | null) => studio.setCustom(scope, mode, id, v);

  const editor = (p: Prop) => {
    const v = effective(s.custom, scope, mode, p.id);
    if (p.kind === 'color') {
      const hex = solidOf(s.tokens, mode, v, solidOf(s.tokens, mode, '@surface-default', '#ffffff'));
      return (
        <span className="flex items-center gap-2">
          <select value={v.startsWith('@') ? v.slice(1) : ''} disabled={!editable} aria-label={`${p.label}: lấy theo`} className={`${erp.input} flex-1 min-w-0`} onChange={(e) => put(p.id, e.target.value ? `@${e.target.value}` : hex)}>
            <option value="">Màu riêng</option>
            {COLOR_REFS.map(([k, label]) => <option key={k} value={k}>{label}</option>)}
          </select>
          <HexInput value={hex} label={p.label} disabled={!editable} onChange={(h) => put(p.id, h)} />
        </span>
      );
    }
    if (p.kind === 'px') return <Slider label={p.label} value={+v} min={p.min} max={p.max} pill={p.pill} disabled={!editable} onChange={(n) => put(p.id, String(n))} />;
    if (p.kind === 'shadow') return <ShadowEdit label={p.label} value={v} disabled={!editable} onChange={(x) => put(p.id, x)} />;
    return <select value={v} disabled={!editable} aria-label={p.label} className={erp.inputFull} onChange={(e) => put(p.id, e.target.value)}>{WEIGHTS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>;
  };
  const row = (p: Prop) => {
    const own = ownValue(s.custom, scope, mode, p) !== undefined;
    return (
      <div key={p.id} data-prop={p.id}>
        <div className="flex items-center justify-between min-h-6">
          <span className={own ? 'font-semibold' : ''}>{p.label}</span>
          {own && editable && <button type="button" onClick={() => put(p.id, null)} aria-label={`Bỏ chỉnh riêng ${p.label}`} className="inline-flex items-center gap-1 text-[11.5px] text-[#1f5fa8] hover:underline cursor-pointer"><RotateCcw size={11} />Bỏ chỉnh riêng</button>}
        </div>
        {editor(p)}
      </div>
    );
  };
  const colors = def.props.filter((p) => p.kind === 'color');
  const shapes = def.props.filter((p) => p.kind !== 'color');

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-3 bg-white border border-slate-300 rounded-[4px] px-3 py-2">
        <label className="inline-flex items-center gap-1.5 whitespace-nowrap max-w-full">
          Áp dụng cho
          <select value={scope} onChange={(e) => setScope(e.target.value)} className={`${erp.input} min-w-0`}>
            {SCOPES.map((x) => { const n = changedCount(s.custom, x.key); return <option key={x.key} value={x.key}>{x.label}{n ? ` (${n} chỗ đã chỉnh)` : ''}</option>; })}
          </select>
        </label>
        <Segmented value={mode} onChange={setMode} options={[{ key: 'light', label: 'Giao diện sáng' }, { key: 'dark', label: 'Giao diện tối' }]} />
        <span className="ml-auto flex flex-wrap items-center gap-2">
          {dirty && <span className="text-[12px] text-amber-800">Có thay đổi chưa phát hành</span>}
          {editable && bad.length > 0 && <Btn icon={Wand2} onClick={() => { const left = studio.fixAll(); say(left ? `Còn ${left} cặp phải chỉnh tay` : 'Đã chỉnh, mọi cặp chữ và nền đều đọc được'); }}>Tự sửa màu chữ khó đọc</Btn>}
          {dirty && <Btn icon={Send} onClick={onPublish}>Sang phát hành</Btn>}
        </span>
      </div>

          <Panel title="Kiểu dáng dựng sẵn">
            <div className="grid grid-cols-2 md:grid-cols-5 gap-1.5">
              {LOOKS.map((l) => (
                <button key={l.label} type="button" disabled={!editable} aria-pressed={look === l} onClick={() => studio.applyLook(scope, Object.keys(l.set).length ? l.set : scope === 'all' ? {} : Object.fromEntries(LOOK_KEYS.map((id) => [id, PROPS.get(id)!.base.light])))} className={`text-left px-2 py-1.5 rounded-[3px] border cursor-pointer disabled:cursor-not-allowed ${look === l ? 'border-[#1f5fa8] bg-[#eaf2fc]' : 'border-slate-300 hover:bg-slate-50'}`}>
                  <span className="block font-semibold">{l.label}</span>
                  <span className="block text-[11.5px] text-slate-600">{l.hint}</span>
                </button>
              ))}
            </div>
          </Panel>
          <Panel title="Loại thành phần">
            <div className="flex flex-wrap gap-1">
              {TYPES.map((t) => {
                const n = changedCount(s.custom, scope, t.key);
                const fail = bad.some((b) => b.type === t.key && b.mode === mode && (b.scope === scope || b.scope === 'all'));
                return (
                  <button key={t.key} type="button" aria-pressed={type === t.key} onClick={() => setType(t.key)} className={`flex items-center gap-1.5 h-8 px-2 rounded-[3px] text-left cursor-pointer ${type === t.key ? 'bg-[#1f5fa8] text-white font-semibold' : 'border border-slate-300 hover:bg-slate-100'}`}>
                    <span>{t.label}</span>
                    {fail && <span title="Có chữ khó đọc" aria-label="Có chữ khó đọc" className="w-2 h-2 rounded-full bg-rose-500 shrink-0" />}
                    {n > 0 && <span title={`${n} chỗ đã chỉnh`} className={`text-[11px] tabular-nums px-1.5 rounded-full ${type === t.key ? 'bg-white/25' : 'bg-slate-200 text-slate-700'}`}>{n}</span>}
                  </button>
                );
              })}
            </div>
          </Panel>
      <div className="grid gap-3 xl:grid-cols-[372px_minmax(0,1fr)] items-start">
        <div className="space-y-3 min-w-0">
          <Panel
            title={def.label}
            actions={editable && changedCount(s.custom, scope, type) > 0 && <Btn icon={RotateCcw} onClick={() => (studio.resetType(scope, type), say(`Đã bỏ chỉnh riêng ${def.label} ở ${scopeLabel}`))}>Đặt lại loại này</Btn>}
          >
            <div className="space-y-4" data-testid="type-props">
              <p className="text-[12px] text-slate-600">{def.hint}</p>
              {def.pairs.length > 0 && (
                <ul className="space-y-1">
                  {def.pairs.map((p) => {
                    const r = typeRatio(s.tokens, s.custom, scope, mode, p);
                    const ok = r >= p.need;
                    const hex = ok || !editable ? null : typeFix(s.tokens, s.custom, scope, mode, p);
                    return (
                      <li key={p.label} className="flex flex-wrap items-center gap-2 text-[12px]">
                        <span className="flex-1">{p.label} <span className="tabular-nums text-slate-500">{(Math.floor(r * 100) / 100).toFixed(2).replace('.', ',')}</span></span>
                        {hex && <button type="button" onClick={() => put(p.fix, hex)} className="inline-flex items-center gap-1 text-[#1f5fa8] font-semibold hover:underline cursor-pointer"><i className="w-3 h-3 rounded-[2px]" style={{ background: hex }} />Đổi thành {hex.toUpperCase()}</button>}
                        <LevelTag level={ok ? 'pass' : 'fail'} />
                      </li>
                    );
                  })}
                </ul>
              )}
              {colors.length > 0 && <section className="space-y-2"><h3 className="font-semibold text-[#1e3a5f]">Màu ({mode === 'light' ? 'giao diện sáng' : 'giao diện tối'})</h3>{colors.map(row)}</section>}
              {shapes.length > 0 && <section className="space-y-2"><h3 className="font-semibold text-[#1e3a5f]">Hình khối (cả sáng và tối)</h3>{shapes.map(row)}</section>}
            </div>
          </Panel>
        </div>
        <div className="xl:sticky xl:top-2 min-w-0">
          <Panel title={`Xem thử: ${scopeLabel}`} footer="Bấm vào một thành phần trên màn mẫu để chỉnh loại đó. Số liệu là minh hoạ.">
            <TypePreview vars={cssVars(s.tokens, mode)} custom={s.custom} scope={scope} mode={mode} picked={type} onPick={setType} />
          </Panel>
        </div>
      </div>
    </div>
  );
};
