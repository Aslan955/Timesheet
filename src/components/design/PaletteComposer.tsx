/** Tab Phối màu: sinh / khoá / sửa từng màu, kiểm tra tự động và xem thử trên biểu đồ. */
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { AlertTriangle, ChevronLeft, ChevronRight, ClipboardPaste, Copy, Lock, LockOpen, Minus, Plus, Save, Shuffle, Star, Undo2, Wand2, X } from 'lucide-react';
import { diverge, divergeSafe, fromLch, generate, inkOn, inspect, normHex, parsePalette, ramp, repair, SURFACE, toLch, type Mode, type PaletteKind, type Style } from '../../design/color';
import { DEFAULT_DEMO, KIND_HINT, KIND_LABEL, type Demo } from '../../design/studioData';
import { can, studio, useStudio } from '../../design/studioStore';
import { Btn, erp, FormRow, Panel, Segmented } from '../erp/Erp';
import { ChartPreview } from './ChartPreview';
import { copyText, HexInput, LEVEL, LevelTag, Modal, VISIONS, visionStyle, type Vision } from './studioUi';

export interface Draft {
  name: string;
  kind: PaletteKind;
  colors: string[];
  locked: boolean[];
  demo?: Demo;
}
export const draftOf = (p: { name: string; kind: PaletteKind; colors: string[]; demo?: Demo }): Draft => ({ demo: p.demo, name: p.name, kind: p.kind, colors: p.colors, locked: p.colors.map(() => false) });

const BRAND = '#006cff';
const hue = () => fromLch({ l: 0.58, c: 0.18, h: Math.random() * 360 });
const typing = (el: EventTarget | null) => el instanceof HTMLElement && !!el.closest('input, select, textarea, button, a, [role=dialog]');

const Swatch: React.FC<{
  hex: string;
  index: number;
  count: number;
  /** Chỉ tiêu mà màu này đại diện khi xem thử */
  label?: string;
  locked: boolean;
  bad: boolean;
  onHex: (h: string) => void;
  /** Chỉ bảng Phân loại mới khoá / đổi chỗ từng màu; hai loại kia sinh từ màu gốc */
  onLock?: () => void;
  onMove?: (d: number) => void;
  onRemove?: () => void;
  onCopy: () => void;
}> = ({ hex, index, count, label, locked, bad, onHex, onLock, onMove, onRemove, onCopy }) => {
  const [text, setText] = useState(hex);
  useEffect(() => setText(hex), [hex]);
  const commit = () => {
    const h = normHex(text);
    if (h) onHex(h);
    setText(h ?? hex);
  };
  const ink = inkOn(hex);
  const tool = 'w-8 h-8 grid place-items-center rounded-[3px] cursor-pointer hover:bg-black/15 disabled:opacity-30 disabled:cursor-default';
  const n = index + 1;
  return (
    <div className="flex-1 min-w-[84px] h-56 flex flex-col items-center justify-between py-2" style={{ background: hex, color: ink }} data-testid="swatch">
      <div className="h-6 flex items-center gap-1 text-[11.5px] font-semibold" title={bad ? 'Màu này đang có mục chưa đạt — xem khung Kiểm tra' : undefined}>
        {bad && <AlertTriangle size={14} className="shrink-0" />}<span className="line-clamp-1">{label ?? `#${n}`}</span>
      </div>
      <div className="flex flex-wrap justify-center ">
        {onLock && <button type="button" className={tool} onClick={onLock} aria-pressed={locked} aria-label={`${locked ? 'Mở khoá' : 'Khoá'} màu ${n}`} title={locked ? 'Đang khoá — giữ nguyên khi tạo mới' : 'Khoá màu này'}>{locked ? <Lock size={16} /> : <LockOpen size={16} className="opacity-70" />}</button>}
        <button type="button" className={tool} onClick={onCopy} aria-label={`Sao chép màu ${n}`} title="Sao chép mã"><Copy size={15} /></button>
        {onMove && <button type="button" className={tool} disabled={index === 0} onClick={() => onMove(-1)} aria-label={`Chuyển màu ${n} sang trái`} title="Sang trái"><ChevronLeft size={16} /></button>}
        {onMove && <button type="button" className={tool} disabled={index === count - 1} onClick={() => onMove(1)} aria-label={`Chuyển màu ${n} sang phải`} title="Sang phải"><ChevronRight size={16} /></button>}
        {onRemove && <button type="button" className={tool} onClick={onRemove} aria-label={`Bỏ màu ${n}`} title="Bỏ màu này"><X size={16} /></button>}
      </div>
      <div className="flex flex-col items-center gap-1">
        <input value={text} onChange={(e) => setText(e.target.value)} onBlur={commit} onKeyDown={(e) => e.key === 'Enter' && commit()} aria-label={`Mã màu ${n}`} className="w-[78px] h-7 text-center uppercase font-bold text-[13px] bg-transparent rounded-[3px] border border-transparent hover:border-current focus:border-current outline-none" />
        <input type="color" value={hex} onChange={(e) => onHex(e.target.value)} aria-label={`Chọn màu ${n}`} className="w-10 h-6 bg-transparent border border-current rounded-[3px] cursor-pointer" />
      </div>
    </div>
  );
};

export const PaletteComposer: React.FC<{ draft: Draft; onDraft: (d: Draft) => void; say: (m: string) => void }> = ({ draft, onDraft, say }) => {
  const s = useStudio();
  const { colors, locked, kind } = draft;
  const demo = draft.demo ?? DEFAULT_DEMO[kind];
  const [past, setPast] = useState<Draft[]>([]);
  const [style, setStyle] = useState<Style>('vivid');
  const [mode, setMode] = useState<Mode>('light');
  const [vision, setVision] = useState<Vision>('normal');
  const [table, setTable] = useState(false);
  const [modal, setModal] = useState<'' | 'paste' | 'save'>('');
  const [text, setText] = useState('');
  const report = useMemo(() => inspect(colors, kind, mode), [colors, kind, mode]);
  const bad = new Set(report.checks.filter((c) => c.level === 'fail').flatMap((c) => c.at));

  const change = useCallback((d: Draft) => {
    setPast((p) => [...p.slice(-49), draft]);
    onDraft(d);
  }, [draft, onDraft]);
  const put = (cs: string[], lk = locked) => change({ ...draft, colors: cs, locked: lk });

  const roll = useCallback(() => {
    const n = colors.length;
    if (kind === 'categorical') change({ ...draft, name: '', colors: generate(colors.map((c, i) => (locked[i] ? c : null)), style, mode) });
    else if (kind === 'sequential') change({ ...draft, name: '', colors: ramp(hue(), n, mode) });
    else {
      // Vài tông (ngọc, hồng) thành xám với người mù màu ⇒ thử màu khác tới khi đạt
      let cs: string[] = [];
      for (let t = 0; t < 20 && (!cs.length || inspect(cs, 'diverging', mode).level === 'fail'); t++) {
        const a = hue();
        cs = divergeSafe(a, fromLch({ l: 0.58, c: 0.18, h: (toLch(a).h + 130 + Math.random() * 100) % 360 }), n, mode);
      }
      change({ ...draft, name: '', colors: cs });
    }
  }, [colors, locked, kind, style, mode, draft, change]);

  // Phím cách = tạo ngẫu nhiên, trừ khi đang gõ hoặc đang đứng ở nút
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.code !== 'Space' || typing(e.target) || modal) return;
      e.preventDefault();
      roll();
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [roll, modal]);

  const undo = () => {
    if (!past.length) return;
    onDraft(past[past.length - 1]);
    setPast(past.slice(0, -1));
  };
  const setKind = (k: PaletteKind) => {
    if (k === kind) return;
    const base = colors[0] ?? BRAND;
    const cs = k === 'categorical' ? generate([base, null, null, null, null], style, mode) : k === 'sequential' ? ramp(base, 7, mode) : divergeSafe(base, fromLch({ l: 0.58, c: 0.18, h: (toLch(base).h + 160) % 360 }), 7, mode);
    change({ name: '', demo: undefined, kind: k, colors: cs, locked: cs.map(() => false) });
  };
  const min = kind === 'categorical' ? 2 : 3;
  const max = kind === 'categorical' ? 8 : 9;
  const step = kind === 'diverging' ? 2 : 1;
  const mid = colors[Math.floor(colors.length / 2)];
  const resize = (d: number) => {
    const n = colors.length + d;
    if (n < min || n > max) return;
    if (kind === 'categorical') {
      if (d < 0) return put(colors.slice(0, n), locked.slice(0, n));
      return put(generate([...colors, null], style, mode), [...locked, false]);
    }
    put(kind === 'sequential' ? ramp(mid, n, mode) : diverge(colors[0], colors[colors.length - 1], n, mode), Array(n).fill(false));
  };
  const move = (i: number, d: number) => {
    const swap = <T,>(a: T[]) => a.map((x, k) => (k === i ? a[i + d] : k === i + d ? a[i] : x));
    put(swap(colors), swap(locked));
  };
  const fix = () => {
    if (kind === 'sequential') return put(ramp(mid, colors.length, mode));
    if (kind === 'diverging') {
      const cs = divergeSafe(colors[0], colors[colors.length - 1], colors.length | 1, mode);
      put(cs, cs.map(() => false));
      if (inspect(cs, kind, mode).level === 'fail') say('Màu đầu trái gần như xám với người mù màu. Hãy đổi màu đầu trái');
      return;
    }
    const r = repair(colors, locked, mode);
    if (!r) return say(colors.length > 8 ? 'Quá 8 màu — bỏ bớt trước khi sửa' : 'Không sửa được khi giữ các màu đang khoá. Mở khoá bớt rồi thử lại');
    put(r);
    say('Đã chỉnh ít nhất có thể để đạt. Bấm Hoàn tác nếu muốn quay lại');
  };

  const pasted = parsePalette(text);
  const isStd = s.standard[kind].colors.join() === colors.join();
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2 bg-white border border-slate-300 rounded-[4px] px-3 py-2">
        <Segmented value={kind} onChange={setKind} options={(Object.keys(KIND_LABEL) as PaletteKind[]).map((k) => ({ key: k, label: KIND_LABEL[k] }))} />
        {kind === 'categorical' && (
          <select value={style} onChange={(e) => setStyle(e.target.value as Style)} aria-label="Phong cách" className={erp.input}>
            <option value="vivid">Rực rỡ</option>
            <option value="soft">Dịu</option>
            <option value="deep">Trầm</option>
          </select>
        )}
        <span className="inline-flex items-center border border-slate-300 rounded-[3px] bg-white">
          <button type="button" onClick={() => resize(-step)} disabled={colors.length - step < min} aria-label="Bớt màu" className="w-8 h-7 grid place-items-center cursor-pointer disabled:opacity-30"><Minus size={13} /></button>
          <span className="px-1 text-[12px] tabular-nums">{colors.length} màu</span>
          <button type="button" onClick={() => resize(step)} disabled={colors.length + step > max} aria-label="Thêm màu" className="w-8 h-7 grid place-items-center cursor-pointer disabled:opacity-30"><Plus size={13} /></button>
        </span>
        {kind === 'sequential' && <HexInput value={mid} label="gốc" onChange={(h) => put(ramp(h, colors.length, mode))} />}
        {kind === 'diverging' && (
          <>
            <HexInput value={colors[0]} label="đầu trái" onChange={(h) => put(diverge(h, colors[colors.length - 1], colors.length, mode))} />
            <HexInput value={colors[colors.length - 1]} label="đầu phải" onChange={(h) => put(diverge(colors[0], h, colors.length, mode))} />
          </>
        )}
        <Btn variant="primary" icon={Shuffle} onClick={roll} title="Hoặc nhấn phím cách">Tạo ngẫu nhiên</Btn>
        <Btn icon={Undo2} onClick={undo} disabled={!past.length}>Hoàn tác</Btn>
        <Btn icon={ClipboardPaste} onClick={() => (setText(''), setModal('paste'))}>Dán mã / link Coolors</Btn>
        <span className="ml-auto flex flex-wrap gap-2">
          <Btn icon={Copy} onClick={() => copyText(colors.join(', ').toUpperCase(), say, 'Đã sao chép cả bảng màu')}>Sao chép tất cả</Btn>
          {can(s, 'Pages.DesignStudio.Palette') && <Btn icon={Save} onClick={() => (setText(draft.name), setModal('save'))}>Lưu</Btn>}
          {can(s, 'Pages.DesignStudio.Standard') && (
            <Btn variant="success" icon={Star} disabled={isStd || inspect(colors, kind).level === 'fail'} title={inspect(colors, kind).level === 'fail' ? 'Còn mục chưa đạt trên nền sáng nên chưa đặt làm chuẩn được' : undefined} onClick={() => (studio.setStandard(kind, draft.name || 'Chưa đặt tên', colors), say(`Đã đặt làm chuẩn ${KIND_LABEL[kind].toLowerCase()}. Vào tab Design system để phát hành`))}>
              {isStd ? 'Đang là chuẩn' : 'Đặt làm chuẩn'}
            </Btn>
          )}
        </span>
      </div>

      <div className="rounded-[4px] border border-slate-300 overflow-x-auto bg-white">
        <div className="flex" style={visionStyle(vision)}>
          {colors.map((c, i) => (
            <Swatch
              key={i}
              hex={c}
              index={i}
              count={colors.length}
              label={kind === 'categorical' ? demo.labels?.[i] : undefined}
              locked={locked[i]}
              bad={bad.has(i)}
              onHex={(h) => put(colors.map((x, k) => (k === i ? h : x)))}
              onLock={kind !== 'categorical' ? undefined : () => onDraft({ ...draft, locked: locked.map((x, k) => (k === i ? !x : x)) })}
              onMove={kind !== 'categorical' ? undefined : (d) => move(i, d)}
              onRemove={kind === 'categorical' && colors.length > min ? () => put(colors.filter((_, k) => k !== i), locked.filter((_, k) => k !== i)) : undefined}
              onCopy={() => copyText(c.toUpperCase(), say)}
            />
          ))}
        </div>
      </div>
      <p className="text-[12px] text-slate-600 px-1">
        {draft.name && <b>{draft.name}. </b>}
        {KIND_HINT[kind]}. Nhấn phím cách để tạo bảng khác{kind === 'categorical' ? ', khoá màu muốn giữ' : ''}.
      </p>

      <div className="grid gap-3 lg:grid-cols-[340px_minmax(0,1fr)] items-start">
        <Panel title="Kiểm tra" actions={<LevelTag level={report.level} />}>
          <ul className="p-0 m-0 list-none space-y-2.5">
            {report.checks.map((c) => {
              const { icon: Icon, text: cls, label } = LEVEL[c.level];
              return (
                <li key={c.key} className="flex gap-2">
                  <Icon size={15} className={`${cls} mt-0.5 shrink-0`} aria-label={label} />
                  <div className="min-w-0">
                    <p className="font-semibold text-[12.5px]">{c.label}</p>
                    <p className="text-[12px] text-slate-600">{c.detail}</p>
                  </div>
                </li>
              );
            })}
          </ul>
          {report.level === 'fail' && <Btn variant="primary" icon={Wand2} onClick={fix} className="mt-3">Tự sửa cho đạt</Btn>}
        </Panel>
        <Panel
          title="Xem thử (số liệu minh hoạ)"
          actions={
            <>
              <Segmented value={mode} onChange={setMode} options={[{ key: 'light', label: 'Nền sáng' }, { key: 'dark', label: 'Nền tối' }]} />
              <select value={vision} onChange={(e) => setVision(e.target.value as Vision)} aria-label="Mô phỏng thị lực" className={`${erp.input} !h-7`}>
                {VISIONS.map((v) => <option key={v.key} value={v.key}>{v.label}</option>)}
              </select>
              {kind === 'categorical' && <Segmented value={table ? 'table' : 'chart'} onChange={(k) => setTable(k === 'table')} options={[{ key: 'chart', label: 'Biểu đồ' }, { key: 'table', label: 'Bảng' }]} />}
            </>
          }
        >
          <div className="rounded-[4px]" style={{ ...visionStyle(vision), background: table ? undefined : SURFACE[mode] }}>
            <ChartPreview colors={colors} kind={kind} mode={mode} table={table} demo={demo} />
          </div>
        </Panel>
      </div>

      {modal === 'paste' && (
        <Modal
          title="Dán mã màu hoặc link Coolors"
          onClose={() => setModal('')}
          footer={
            <>
              <Btn onClick={() => setModal('')}>Huỷ</Btn>
              <Btn variant="primary" disabled={pasted.length < 2} onClick={() => (change(draftOf({ name: 'Bảng màu dán vào', kind, colors: pasted })), setModal(''))}>Kiểm tra {pasted.length >= 2 ? `${pasted.length} màu` : ''}</Btn>
            </>
          }
        >
          <textarea autoFocus rows={3} value={text} onChange={(e) => setText(e.target.value)} aria-label="Mã màu" placeholder="https://coolors.co/264653-2a9d8f-e9c46a-f4a261-e76f51" className="w-full border border-slate-300 rounded-[3px] p-2 outline-none focus:border-[#1f5fa8]" />
          {pasted.length > 0 ? (
            <div className="flex h-10 rounded-[3px] overflow-hidden">{pasted.map((c) => <i key={c} className="flex-1" style={{ background: c }} />)}</div>
          ) : (
            <p className="text-[12px] text-slate-500">Nhận link Coolors, danh sách mã cách nhau bằng dấu phẩy, hoặc một đoạn CSS.</p>
          )}
        </Modal>
      )}
      {modal === 'save' && (
        <Modal
          title="Lưu bảng màu"
          onClose={() => setModal('')}
          footer={
            <>
              <Btn onClick={() => setModal('')}>Huỷ</Btn>
              <Btn variant="primary" disabled={!text.trim()} onClick={() => (studio.savePalette({ name: text.trim(), kind, colors, tags: [], demo: draft.demo }), onDraft({ ...draft, name: text.trim() }), setModal(''), say('Đã lưu vào Thư viện, mục Tự tạo'))}>Lưu</Btn>
            </>
          }
        >
          <FormRow label="Tên bảng màu" required>
            <input autoFocus value={text} onChange={(e) => setText(e.target.value)} className={erp.inputFull} />
          </FormRow>
        </Modal>
      )}
    </div>
  );
};
