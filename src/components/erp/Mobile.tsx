/**
 * Mobile — phần dùng chung để màn hình chạy được trên điện thoại (anh Nam chốt 15/12/2026).
 *
 *  - Màn hình < 768px (điểm ngắt `md` của Tailwind) coi là mobile.
 *  - Bảng danh sách nhiều cột trên mobile hiện thành THẺ, mỗi dòng 1 thẻ: tiêu đề, dòng phụ, nhãn trạng thái,
 *    4–6 trường chính, các nút thao tác nhanh. Bấm thẻ ⇒ mở chi tiết (cùng chức năng với dòng trên máy tính).
 *  - Thẻ cũng phân trang 10 / 20 / 50 / 100 như bảng (bộ phân trang chung erp/Paging).
 *  - Import Excel và form nhập nhiều cột chỉ dùng trên máy tính: bọc bằng <DesktopOnly>.
 */
import React, { useEffect, useState } from 'react';
import { ChevronDown, ChevronRight, Monitor, SlidersHorizontal } from 'lucide-react';
import { TablePager, usePaging } from './Paging';

const MQ = '(max-width: 767px)';

/** true khi màn hình nhỏ hơn 768px. Cập nhật khi xoay / đổi cỡ cửa sổ. */
export function useIsMobile(): boolean {
  const get = () => typeof window !== 'undefined' && !!window.matchMedia && window.matchMedia(MQ).matches;
  const [m, setM] = useState(get);
  useEffect(() => {
    if (!window.matchMedia) return;
    const q = window.matchMedia(MQ);
    const on = () => setM(q.matches);
    on();
    q.addEventListener?.('change', on);
    return () => q.removeEventListener?.('change', on);
  }, []);
  return m;
}

/** Chỉ hiện trên máy tính (≥ 768px). */
export const DesktopOnly: React.FC<{ children: React.ReactNode }> = ({ children }) => (useIsMobile() ? null : <>{children}</>);

/** Chỉ hiện trên mobile (< 768px). */
export const MobileOnly: React.FC<{ children: React.ReactNode }> = ({ children }) => (useIsMobile() ? <>{children}</> : null);

/** Dòng nhắc: chức năng này chỉ dùng trên máy tính. */
export const DesktopHint: React.FC<{ children?: React.ReactNode }> = ({ children = 'Import Excel và nhập liệu nhiều cột dùng trên máy tính.' }) => (
  <div className="md:hidden flex items-center gap-2 px-3 py-2 bg-slate-50 border border-slate-200 rounded-[4px] text-[11.5px] text-slate-500">
    <Monitor size={13} className="shrink-0" />
    {children}
  </div>
);

export interface CardField {
  label: React.ReactNode;
  value: React.ReactNode;
  /** Số tiền / số lượng ⇒ canh phải, chữ số đều. */
  num?: boolean;
  /** Chiếm cả hàng (mặc định 2 trường / hàng). */
  wide?: boolean;
  strong?: boolean;
}

export interface CardSpec {
  key: React.Key;
  title: React.ReactNode;
  sub?: React.ReactNode;
  /** Nhãn trạng thái ở góc phải tiêu đề. */
  tags?: React.ReactNode;
  fields?: CardField[];
  /** Nút thao tác nhanh ở chân thẻ (duyệt, thu tiền, xem…). */
  actions?: React.ReactNode;
  onClick?: () => void;
  /** Viền trái màu (vd quá hạn). */
  accent?: 'red' | 'amber' | 'green' | 'blue';
  testId?: string;
}

const ACCENT = { red: 'border-l-rose-500', amber: 'border-l-amber-500', green: 'border-l-emerald-500', blue: 'border-l-[#1f5fa8]' };

/** 1 thẻ thay cho 1 dòng bảng trên mobile. */
export const MobileCard: React.FC<CardSpec> = ({ title, sub, tags, fields = [], actions, onClick, accent, testId }) => (
  <div
    data-testid={testId || 'm-card'}
    data-mcard=""
    className={`bg-white border border-slate-300 rounded-[6px] overflow-hidden ${accent ? `border-l-[3px] ${ACCENT[accent]}` : ''}`}
  >
    <div onClick={onClick} className={`px-3 pt-2.5 pb-2 ${onClick ? 'cursor-pointer active:bg-slate-50' : ''}`}>
      <div className="flex items-start gap-2">
        <div className="min-w-0 flex-1">
          <div className="text-[13.5px] font-bold text-slate-900 leading-snug break-words">{title}</div>
          {sub && <div className="text-[11.5px] text-slate-500 mt-0.5 leading-snug break-words">{sub}</div>}
        </div>
        {tags && <div className="shrink-0 flex flex-col items-end gap-1">{tags}</div>}
        {onClick && !tags && <ChevronRight size={16} className="shrink-0 text-slate-400 mt-0.5" />}
      </div>
      {fields.length > 0 && (
        <dl className="grid grid-cols-2 gap-x-3 gap-y-1.5 mt-2 pt-2 border-t border-slate-100">
          {fields.map((f, i) => (
            <div key={i} className={`min-w-0 ${f.wide ? 'col-span-2' : ''}`}>
              <dt className="text-[10.5px] uppercase tracking-wide text-slate-400 font-semibold truncate">{f.label}</dt>
              <dd className={`text-[12.5px] text-slate-800 break-words ${f.num ? 'tabular-nums' : ''} ${f.strong ? 'font-bold text-slate-900' : ''}`}>
                {f.value === '' || f.value === null || f.value === undefined ? <span className="text-slate-400">—</span> : f.value}
              </dd>
            </div>
          ))}
        </dl>
      )}
    </div>
    {actions && <div className="flex flex-wrap items-center justify-end gap-1.5 px-3 py-2 border-t border-slate-100 bg-slate-50/70">{actions}</div>}
  </div>
);

/** Danh sách thẻ có phân trang (thay cho bảng trên mobile). */
export function MobileCardList<T>({
  rows,
  card,
  empty = 'Không có dữ liệu.',
  total,
  testId,
}: {
  rows: T[];
  card: (r: T, i: number) => CardSpec;
  empty?: React.ReactNode;
  /** Khối tổng (dòng tổng của bảng) — tính trên toàn bộ dữ liệu đã lọc. */
  total?: React.ReactNode;
  testId?: string;
}) {
  const pg = usePaging(rows);
  return (
    <div className="space-y-2" data-testid={testId || 'm-cards'}>
      {total && <div className="bg-[#fff6d6] border border-amber-200 rounded-[6px] px-3 py-2 text-[12px]">{total}</div>}
      {rows.length === 0 ? (
        <div className="bg-white border border-slate-300 rounded-[6px] px-3 py-6 text-center text-slate-400 text-[12.5px]">{empty}</div>
      ) : (
        pg.rows.map((r, i) => {
          const c = card(r, pg.start + i);
          return <MobileCard {...c} key={c.key} />;
        })
      )}
      <div className="bg-white border border-slate-300 rounded-[6px] empty:hidden overflow-hidden">
        <TablePager {...pg} />
      </div>
    </div>
  );
}

/** Dòng tổng gọn cho thẻ tổng trên mobile: nhãn — giá trị. */
export const TotalLine: React.FC<{ items: { label: React.ReactNode; value: React.ReactNode }[] }> = ({ items }) => (
  <div className="grid grid-cols-2 gap-x-3 gap-y-1">
    {items.map((it, i) => (
      <div key={i} className="min-w-0">
        <div className="text-[10.5px] uppercase tracking-wide text-amber-800/70 font-semibold">{it.label}</div>
        <div className="font-bold text-slate-900 tabular-nums">{it.value}</div>
      </div>
    ))}
  </div>
);

/** Bộ lọc: máy tính ⇒ hiện thẳng trên thanh lọc; mobile ⇒ gói vào nút "Bộ lọc (n)" bấm để mở / đóng. */
export const MobileFilters: React.FC<{ active?: number; children: React.ReactNode; label?: string }> = ({ active = 0, children, label = 'Bộ lọc' }) => {
  const mobile = useIsMobile();
  const [open, setOpen] = useState(false);
  if (!mobile) return <>{children}</>;
  return (
    <div className="w-full">
      <button
        type="button"
        onClick={() => setOpen(!open)}
        className={`w-full inline-flex items-center gap-2 h-9 px-3 rounded-[3px] border text-[12.5px] font-semibold cursor-pointer ${active ? 'border-[#1f5fa8] bg-[#eaf2fc] text-[#1f5fa8]' : 'border-slate-300 bg-white text-slate-700'}`}
        aria-expanded={open}
        data-testid="m-filter-toggle"
      >
        <SlidersHorizontal size={14} />
        {label}
        {active > 0 && <span className="min-w-5 h-5 px-1 rounded-full bg-[#1f5fa8] text-white text-[11px] leading-5 text-center">{active}</span>}
        <ChevronDown size={14} className={`ml-auto transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>
      {open && <div className="mt-2 flex flex-col items-stretch gap-2 [&>*]:w-full">{children}</div>}
    </div>
  );
};
