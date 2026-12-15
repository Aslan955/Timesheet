/**
 * Phân trang bảng — quy tắc chung của prototype (anh Nam chốt 11/12/2026):
 *  - Mọi bảng danh sách đều phân trang, chọn 10 / 20 / 50 / 100 dòng mỗi trang, mặc định 10.
 *  - Thanh phân trang nằm cuối bảng: "Hiển thị a–b / n dòng" · « ‹ 1 2 3 › » · "Số dòng/trang".
 *  - Bảng ≤ 10 dòng thì ẩn thanh phân trang.
 *  - Số thứ tự (STT) đánh liên tục qua các trang; dòng tổng (nếu có) tính trên toàn bộ dữ liệu đã lọc, không chỉ trang đang xem.
 *  - Đổi bộ lọc / tìm kiếm (số dòng thay đổi nhiều) ⇒ về trang 1; thêm / xoá 1 dòng ⇒ giữ trang đang xem.
 *
 * Cách dùng:
 *  - Trong <tbody>: thay `rows.map((r, i) => <tr…/>)` bằng `<PagedRows rows={rows} render={(r, i) => <tr…/>} />`
 *    (i = số thứ tự trên toàn bộ danh sách; thanh phân trang tự gắn xuống cuối bảng, dưới dòng tổng).
 *  - Tự đặt thanh phân trang: `const pg = usePaging(rows)` → `pg.rows.map(…)` + `<TablePager {...pg} />`.
 */
import React, { useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ChevronLeft, ChevronRight, ChevronsLeft, ChevronsRight } from 'lucide-react';

export const PAGE_SIZES = [10, 20, 50, 100] as const;
export const DEFAULT_PAGE_SIZE = 10;

export interface Paging<T> {
  /** Các dòng của trang đang xem */
  rows: T[];
  /** Tổng số dòng (sau lọc) */
  total: number;
  /** Trang đang xem, tính từ 1 */
  page: number;
  pages: number;
  size: number;
  /** Vị trí (từ 0) của dòng đầu trang trong toàn bộ danh sách */
  start: number;
  setPage: (p: number) => void;
  setSize: (s: number) => void;
}

export function usePaging<T>(all: readonly T[], initialSize: number = DEFAULT_PAGE_SIZE): Paging<T> {
  const [size, setSizeS] = useState(initialSize);
  const [page, setPageS] = useState(1);
  const [lastLen, setLastLen] = useState(all.length);
  const total = all.length;
  let cur = page;
  if (lastLen !== total) {
    setLastLen(total);
    // Lọc / tìm kiếm ⇒ về trang 1; thêm / xoá 1 dòng ⇒ giữ trang
    if (Math.abs(total - lastLen) > 1 && page !== 1) {
      setPageS(1);
      cur = 1;
    }
  }
  const pages = Math.max(1, Math.ceil(total / size));
  cur = Math.min(Math.max(1, cur), pages);
  const start = (cur - 1) * size;
  return {
    rows: all.slice(start, start + size),
    total,
    page: cur,
    pages,
    size,
    start,
    setPage: (p) => setPageS(Math.min(Math.max(1, p), pages)),
    setSize: (s) => {
      setSizeS(s);
      setPageS(1);
    },
  };
}

/** Các số trang hiển thị: luôn có trang đầu, trang cuối và 2 trang quanh trang đang xem. */
const pageList = (page: number, pages: number): (number | '…')[] => {
  const set = new Set([1, pages, page - 1, page, page + 1].filter((n) => n >= 1 && n <= pages));
  const out: (number | '…')[] = [];
  [...set]
    .sort((a, b) => a - b)
    .forEach((n, i, arr) => {
      if (i && n - arr[i - 1] > 1) out.push('…');
      out.push(n);
    });
  return out;
};

const BTN =
  'h-6 min-w-6 max-md:h-8 max-md:min-w-8 px-1.5 inline-flex items-center justify-center border border-slate-300 rounded-[3px] bg-white text-slate-700 hover:bg-[#eaf2fc] disabled:opacity-40 disabled:hover:bg-white disabled:cursor-not-allowed cursor-pointer';

/** Thanh phân trang. Ẩn khi tổng số dòng ≤ 10 (cỡ trang nhỏ nhất). */
export const TablePager: React.FC<Pick<Paging<unknown>, 'total' | 'page' | 'pages' | 'size' | 'start' | 'setPage' | 'setSize'> & { className?: string; testid?: string }> = ({
  total,
  page,
  pages,
  size,
  start,
  setPage,
  setSize,
  className = '',
  testid,
}) => {
  if (total <= PAGE_SIZES[0]) return null;
  return (
    <div className={`flex flex-wrap items-center gap-x-4 gap-y-1 px-3 py-1.5 text-[12px] text-slate-600 ${className}`} data-testid={testid || 'table-pager'}>
      <span className="whitespace-nowrap">
        Hiển thị{' '}
        <b className="text-slate-800 tabular-nums">
          {start + 1}–{Math.min(total, start + size)}
        </b>{' '}
        / <b className="text-slate-800 tabular-nums">{total.toLocaleString('en-US')}</b> dòng
      </span>
      <span className="flex items-center gap-1">
        <button type="button" className={BTN} disabled={page <= 1} onClick={() => setPage(1)} title="Trang đầu">
          <ChevronsLeft size={13} />
        </button>
        <button type="button" className={BTN} disabled={page <= 1} onClick={() => setPage(page - 1)} title="Trang trước">
          <ChevronLeft size={13} />
        </button>
        {pageList(page, pages).map((n, i) =>
          n === '…' ? (
            <span key={`e${i}`} className="px-0.5 text-slate-400">
              …
            </span>
          ) : (
            <button
              key={n}
              type="button"
              onClick={() => setPage(n)}
              className={`${BTN} tabular-nums ${n === page ? '!bg-[#1f5fa8] !border-[#1f5fa8] !text-white font-semibold' : ''}`}
            >
              {n}
            </button>
          ),
        )}
        <button type="button" className={BTN} disabled={page >= pages} onClick={() => setPage(page + 1)} title="Trang sau">
          <ChevronRight size={13} />
        </button>
        <button type="button" className={BTN} disabled={page >= pages} onClick={() => setPage(pages)} title="Trang cuối">
          <ChevronsRight size={13} />
        </button>
      </span>
      <label className="flex items-center gap-1.5 whitespace-nowrap">
        Số dòng/trang
        <select value={size} onChange={(e) => setSize(Number(e.target.value))} className="h-6 border border-slate-300 rounded-[3px] bg-white px-1 text-[12px] cursor-pointer">
          {PAGE_SIZES.map((n) => (
            <option key={n} value={n}>
              {n}
            </option>
          ))}
        </select>
      </label>
    </div>
  );
};

/**
 * Các dòng của 1 bảng có phân trang, đặt trong <tbody>. Thanh phân trang được gắn vào 1 <tfoot> riêng ở cuối bảng
 * (nằm dưới cả dòng tổng nếu có), trải hết số cột và luôn nằm trong tầm nhìn khi bảng cuộn ngang.
 * `render(row, i)`: i là số thứ tự trên toàn bộ danh sách (STT = i + 1).
 */
export function PagedRows<T>({ rows, render, initialSize }: { rows: readonly T[]; render: (row: T, index: number, all: readonly T[]) => React.ReactNode; initialSize?: number }) {
  const pg = usePaging(rows, initialSize);
  const marker = useRef<HTMLTableRowElement>(null);
  const [host, setHost] = useState<HTMLTableSectionElement | null>(null);
  const [span, setSpan] = useState(1);
  // Thanh phân trang nằm ở <tfoot>: bảng đã có <tfoot> (dòng tổng) ⇒ đặt dưới dòng tổng; chưa có ⇒ tạo <tfoot> riêng.
  // (Trình duyệt chỉ coi <tfoot> đầu tiên là chân bảng nên không tạo thêm <tfoot> thứ 2.)
  useLayoutEffect(() => {
    const table = marker.current?.closest('table');
    if (!table) return;
    const own = Array.from(table.children).find((c) => c.tagName === 'TFOOT') as HTMLTableSectionElement | undefined;
    if (own) {
      setHost(own);
      return () => setHost(null);
    }
    const foot = document.createElement('tfoot');
    foot.setAttribute('data-pager-foot', '');
    table.appendChild(foot);
    setHost(foot);
    return () => {
      foot.remove();
      setHost(null);
    };
  }, []);
  // Số cột = dòng có nhiều ô nhất của bảng
  useLayoutEffect(() => {
    const table = marker.current?.closest('table');
    if (!table) return;
    let n = 1;
    for (const tr of Array.from(table.rows)) {
      if (tr === marker.current || tr.hasAttribute('data-pager')) continue;
      n = Math.max(n, Array.from(tr.cells).reduce((s, c) => s + (c.colSpan || 1), 0));
    }
    if (n !== span) setSpan(n);
  });
  const show = pg.total > PAGE_SIZES[0];
  return (
    <>
      {pg.rows.map((r, i) => render(r, pg.start + i, rows))}
      <tr ref={marker} hidden aria-hidden />
      {show &&
        host &&
        createPortal(
          <tr data-pager>
            <td colSpan={span} className="p-0 border-t border-slate-300 bg-slate-50">
              <div className="sticky left-0 w-fit">
                <TablePager {...pg} />
              </div>
            </td>
          </tr>,
          host,
        )}
    </>
  );
}
