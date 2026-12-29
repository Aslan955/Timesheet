/** Tab Thư viện: duyệt bảng màu dạng thẻ, bấm từng ô để chép mã. */
import React, { useMemo, useState } from 'react';
import { Heart, Pencil, Search, Star, Trash2 } from 'lucide-react';
import { inkOn, inspect, type PaletteKind } from '../../design/color';
import { KIND_HINT, KIND_LABEL, LIBRARY, SOURCE_LABEL, type Palette } from '../../design/studioData';
import { can, studio, useStudio } from '../../design/studioStore';
import { Btn, erp, Segmented } from '../erp/Erp';
import { TablePager, usePaging } from '../erp/Paging';
import { copyText, LevelTag } from './studioUi';

type Scope = 'all' | 'finance' | 'suggest' | 'imis' | 'mine' | 'fav';

const PaletteCard: React.FC<{ p: Palette; onOpen: (p: Palette) => void; say: (m: string) => void }> = ({ p, onOpen, say }) => {
  const s = useStudio();
  const fav = s.favs.includes(p.id);
  const labels = p.demo?.labels;
  const isStd = s.standard[p.kind].colors.join() === p.colors.join();
  const level = useMemo(() => inspect(p.colors, p.kind).level, [p]);
  return (
    <article className="bg-white border border-slate-300 rounded-[4px] overflow-hidden flex flex-col" data-testid="palette-card">
      <div className="flex h-24">
        {p.colors.map((c, i) => (
          <button
            key={i}
            type="button"
            onClick={() => copyText(c.toUpperCase(), say)}
            aria-label={`Sao chép ${c.toUpperCase()}`}
            title={labels?.[i]}
            className="group flex-1 hover:flex-[2.6] focus-visible:flex-[2.6] min-w-0 grid place-items-center cursor-pointer transition-[flex] duration-150 motion-reduce:transition-none"
            style={{ background: c, color: inkOn(c) }}
          >
            <span className="opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100 text-[11px] font-semibold uppercase">{c.slice(1)}</span>
          </button>
        ))}
      </div>
      <div className="p-3 flex flex-col gap-2 flex-1">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <h3 className="font-semibold text-[13px] truncate">{p.name}</h3>
            <p className="text-[11.5px] text-slate-500">{[SOURCE_LABEL[p.source], KIND_LABEL[p.kind], `${p.colors.length} màu`, ...p.tags].join(', ')}</p>
          </div>
          <LevelTag level={level} />
        </div>
        <div className="mt-auto flex items-center gap-1.5">
          <Btn icon={Pencil} onClick={() => onOpen(p)}>Mở để phối</Btn>
          {isStd && <span className="inline-flex items-center gap-1 text-[11.5px] font-semibold text-[#1f5fa8]"><Star size={12} fill="currentColor" />Đang là chuẩn</span>}
          <span className="ml-auto flex">
            {p.source === 'mine' && can(s, 'Pages.DesignStudio.Palette') && (
              <button type="button" aria-label={`Xoá ${p.name}`} title="Xoá" onClick={() => window.confirm(`Xoá bảng màu "${p.name}"?`) && studio.removePalette(p.id)} className="w-8 h-8 grid place-items-center text-slate-500 hover:text-rose-600 cursor-pointer">
                <Trash2 size={15} />
              </button>
            )}
            <button type="button" aria-pressed={fav} aria-label={`Yêu thích ${p.name}`} title="Yêu thích" onClick={() => studio.toggleFav(p.id)} className={`w-8 h-8 grid place-items-center cursor-pointer ${fav ? 'text-rose-600' : 'text-slate-500 hover:text-rose-600'}`}>
              <Heart size={15} fill={fav ? 'currentColor' : 'none'} />
            </button>
          </span>
        </div>
      </div>
    </article>
  );
};

export const PaletteLibrary: React.FC<{ onOpen: (p: Palette) => void; say: (m: string) => void }> = ({ onOpen, say }) => {
  const s = useStudio();
  const [scope, setScope] = useState<Scope>('all');
  const [kind, setKind] = useState<PaletteKind | ''>('');
  const [okOnly, setOkOnly] = useState(false);
  const [q, setQ] = useState('');
  const rows = useMemo(() => {
    const key = q.trim().toLowerCase();
    return [...s.mine, ...LIBRARY].filter(
      (p) =>
        (scope === 'all' || (scope === 'finance' ? p.tags.includes('tài chính') : scope === 'fav' ? s.favs.includes(p.id) : p.source === scope)) &&
        (!kind || p.kind === kind) &&
        (!okOnly || inspect(p.colors, p.kind).level !== 'fail') &&
        (!key || [p.name, ...p.tags, ...(p.demo?.labels ?? []), ...p.colors].join(' ').toLowerCase().includes(key)),
    );
  }, [s.mine, s.favs, scope, kind, okOnly, q]);
  const pg = usePaging(rows, 20);
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2 sm:gap-3 bg-white border border-slate-300 rounded-[4px] px-3 py-2">
        <label className="relative">
          <Search size={14} className="absolute left-2 top-2 text-slate-400" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Tên, nhãn hoặc mã màu" aria-label="Tìm bảng màu" className={`${erp.input} pl-7 w-52`} />
        </label>
        <Segmented
          value={scope}
          onChange={setScope}
          options={[{ key: 'all', label: 'Tất cả' }, { key: 'finance', label: 'Tài chính' }, { key: 'suggest', label: 'Gợi ý' }, { key: 'imis', label: 'iMIS đang dùng' }, { key: 'mine', label: 'Tự tạo' }, { key: 'fav', label: 'Yêu thích' }]}
        />
        <select value={kind} onChange={(e) => setKind(e.target.value as PaletteKind | '')} aria-label="Loại bảng màu" className={erp.input}>
          <option value="">Mọi loại</option>
          {(Object.keys(KIND_LABEL) as PaletteKind[]).map((k) => <option key={k} value={k}>{KIND_LABEL[k]}</option>)}
        </select>
        <label className="inline-flex items-center gap-1.5 text-[12px] cursor-pointer">
          <input type="checkbox" checked={okOnly} onChange={(e) => setOkOnly(e.target.checked)} />
          Ẩn bảng màu chưa đạt
        </label>
        <span className="ml-auto text-[12px] text-slate-500">{rows.length} bảng màu</span>
      </div>
      {kind && <p className="text-[12px] text-slate-600 px-1">{KIND_LABEL[kind]}: {KIND_HINT[kind].charAt(0).toLowerCase() + KIND_HINT[kind].slice(1)}.</p>}
      {rows.length ? (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4">{pg.rows.map((p: Palette) => <PaletteCard key={p.id} p={p} onOpen={onOpen} say={say} />)}</div>
      ) : (
        <div className="bg-white border border-slate-300 rounded-[4px] py-10 text-center text-slate-500">
          {scope === 'mine' ? 'Chưa có bảng màu tự tạo. Sang tab Phối màu, tạo rồi bấm Lưu.' : scope === 'fav' ? 'Chưa đánh dấu bảng màu nào. Bấm hình trái tim trên thẻ để lưu vào đây.' : 'Không có bảng màu khớp bộ lọc.'}
        </div>
      )}
      <TablePager {...pg} />
    </div>
  );
};
