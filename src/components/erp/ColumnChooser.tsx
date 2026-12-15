/**
 * Chọn cột hiển thị cho bảng danh sách (dùng chung) — anh Nam 16/12/2026.
 *  - Nút "Cột (đang hiện / tổng)" mở danh sách tick ẩn / hiện từng cột, "Hiện tất cả".
 *  - Cột cố định (vd chọn dòng, Thao tác) không nằm trong danh sách, luôn hiện.
 *  - Lưu theo trình duyệt (localStorage, bọc try/catch — bị chặn thì chỉ dùng trong phiên).
 */
import React, { useEffect, useRef, useState } from 'react';
import { Columns3 } from 'lucide-react';
import { Btn } from './Erp';

export type ChooserColumn = { key: string; label: string; group?: string };

const read = (key: string, all: string[], fallback: string[]): string[] => {
  try {
    const raw = localStorage.getItem(key);
    if (raw === null) return fallback;
    const v = JSON.parse(raw);
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string' && all.includes(x)) : fallback;
  } catch {
    return fallback;
  }
};

/** Danh sách khoá cột đang ẩn, lưu theo `storageKey`. */
export function useHiddenColumns(storageKey: string, all: string[], defaultHidden: string[] = []) {
  const [hidden, setState] = useState<string[]>(() => read(storageKey, all, defaultHidden));
  const setHidden = (h: string[]) => {
    setState(h);
    try {
      localStorage.setItem(storageKey, JSON.stringify(h));
    } catch {
      /* trình duyệt chặn lưu — vẫn dùng trong phiên */
    }
  };
  return { hidden, setHidden, isShown: (k: string) => !hidden.includes(k) };
}

export const ColumnChooser: React.FC<{ columns: ChooserColumn[]; hidden: string[]; onChange: (hidden: string[]) => void; note?: string; testid?: string }> = ({ columns, hidden, onChange, note, testid = 'col-chooser' }) => {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const down = (e: MouseEvent) => ref.current && !ref.current.contains(e.target as Node) && setOpen(false);
    const key = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.stopPropagation();
      setOpen(false);
    };
    document.addEventListener('mousedown', down);
    window.addEventListener('keydown', key, true);
    return () => {
      document.removeEventListener('mousedown', down);
      window.removeEventListener('keydown', key, true);
    };
  }, [open]);
  const shown = columns.filter((c) => !hidden.includes(c.key)).length;
  // Gom theo nhóm (giữ thứ tự xuất hiện); cột không nhóm đứng riêng.
  const groups: { title: string; cols: ChooserColumn[] }[] = [];
  columns.forEach((c) => {
    const t = c.group || '';
    const last = groups[groups.length - 1];
    if (last && last.title === t) last.cols.push(c);
    else groups.push({ title: t, cols: [c] });
  });
  const toggle = (k: string, on: boolean) => {
    if (!on && shown <= 1) return; // giữ ít nhất 1 cột
    onChange(on ? hidden.filter((x) => x !== k) : [...hidden, k]);
  };
  return (
    <div ref={ref} className="relative">
      <Btn icon={Columns3} className="h-7" title="Chọn cột hiển thị" onClick={() => setOpen((o) => !o)} data-testid={testid}>
        Cột{hidden.length ? ` (${shown}/${columns.length})` : ''}
      </Btn>
      {open && (
        <div className="absolute right-0 top-full mt-1 z-40 w-72 rounded-[4px] border border-slate-300 bg-white shadow-lg text-[12.5px]" data-testid={`${testid}-menu`}>
          <div className="flex items-center justify-between gap-2 px-3 py-1.5 border-b border-slate-200 bg-[#f3f6fa]">
            <b className="text-[#1e3a5f]">Cột hiển thị</b>
            <button type="button" className="text-[12px] text-[#1f5fa8] hover:underline cursor-pointer" onClick={() => onChange([])} data-testid={`${testid}-all`}>
              Hiện tất cả
            </button>
          </div>
          <div className="max-h-[60vh] overflow-auto py-1">
            <p className="px-3 py-1 text-[11px] text-slate-500">{note || 'Bỏ tick để ẩn cột. Lưu theo trình duyệt này.'}</p>
            {groups.map((g, gi) => {
              const all = g.cols.every((c) => !hidden.includes(c.key));
              return (
                <div key={`${g.title}-${gi}`} className="py-0.5">
                  {g.title && (
                    <label className="flex items-center gap-2 px-3 py-1 font-semibold text-slate-600 bg-slate-50 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={all}
                        onChange={(e) => {
                          const keys = g.cols.map((c) => c.key);
                          if (e.target.checked) onChange(hidden.filter((k) => !keys.includes(k)));
                          else if (shown - keys.filter((k) => !hidden.includes(k)).length >= 1) onChange([...new Set([...hidden, ...keys])]);
                        }}
                      />
                      {g.title}
                    </label>
                  )}
                  {g.cols.map((c) => (
                    <label key={c.key} className={`flex items-center gap-2 ${g.title ? 'pl-7' : 'pl-3'} pr-3 py-0.5 hover:bg-[#eaf2fc] cursor-pointer`}>
                      <input type="checkbox" checked={!hidden.includes(c.key)} onChange={(e) => toggle(c.key, e.target.checked)} data-testid={`${testid}-${c.key}`} />
                      {c.label}
                    </label>
                  ))}
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};
