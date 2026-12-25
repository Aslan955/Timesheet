/**
 * Bảng danh sách của màn Khế ước vay có chọn cột hiển thị + phễu lọc ở tiêu đề cột (anh Nam 16/12/2026).
 *  - Khai báo cột 1 lần (GridCol): tiêu đề, nhóm (tiêu đề 2 tầng), ô dữ liệu, giá trị lọc, ô tổng.
 *  - useGrid: ẩn / hiện cột (lưu theo trình duyệt) + lọc theo cột (lọc liên hoàn như Excel). Ẩn cột ⇒ bỏ lọc của cột đó.
 *  - Cột ngày (date): phễu chọn khoảng thời gian — Tuần này, Tháng này, 3 / 6 tháng tới, Năm nay, Năm sau, theo tháng / năm, từ ngày – đến ngày.
 *  - GridTable: vẽ bảng, phân trang 10 / 20 / 50 / 100, dòng tổng tự gộp ô theo các cột đang hiện.
 */
import React, { useMemo, useState } from 'react';
import { Filter, X } from 'lucide-react';
import { PagedRows } from '../erp/Paging';
import { useColumnFilters } from '../erp/ColumnFilter';
import { DateRange, DateRangeButton, inDateRange, rangeText } from '../erp/DateRangeFilter';
import { ColumnChooser, useHiddenColumns } from '../erp/ColumnChooser';
import { erp } from '../erp/Erp';
import { COL_HINTS, ColHint, HintBody, useColNotes, type HintDef } from './FormulaNote';

type FilterVal = string | number | null | undefined | (string | number | null | undefined)[];
export interface GridCol<T> {
  key: string;
  label: string;
  /** Tiêu đề nhóm (tầng trên) — các cột liền nhau cùng nhóm gộp 1 ô. */
  group?: string;
  groupCls?: string;
  align?: 'left' | 'right' | 'center';
  thCls?: string;
  /** Thay nội dung tiêu đề (vd ô chọn tất cả). */
  head?: () => React.ReactNode;
  td?: string | ((r: T) => string);
  tdProps?: (r: T) => React.TdHTMLAttributes<HTMLTableCellElement> & { 'data-testid'?: string };
  cell: (r: T) => React.ReactNode;
  /** Giá trị cho phễu lọc cột (bỏ trống ⇒ cột không có phễu). */
  filter?: (r: T) => FilterVal;
  /** Ngày ISO yyyy-mm-dd cho phễu lọc khoảng thời gian (thay cho phễu giá trị). */
  date?: (r: T) => string | undefined;
  foot?: (rows: T[]) => React.ReactNode;
  footCls?: string;
  /** Luôn hiện, không có trong danh sách chọn cột. */
  fixed?: boolean;
  /** Bảng có nhóm dòng (groupBy): ô này gộp dọc (rowSpan) cho cả nhóm. */
  merge?: boolean;
  hiddenByDefault?: boolean;
  /** Chú thích cạnh tiêu đề cột (ⓘ). Bỏ trống ⇒ lấy theo COL_HINTS[id bảng][key cột]. */
  hint?: HintDef;
}

/** storeId: khoá lưu cột ẩn / hiện — đổi khoá khi đổi bộ cột mặc định để người đã chọn cột trước đó cũng nhận mặc định mới. */
export function useGrid<T>(id: string, cols: GridCol<T>[], base: T[], storeId = id) {
  const hideable = cols.filter((c) => !c.fixed);
  const { hidden, setHidden } = useHiddenColumns(
    `imis.loan.cols.${storeId}`,
    hideable.map((c) => c.key),
    cols.filter((c) => c.hiddenByDefault).map((c) => c.key),
  );
  const getters = useMemo(
    () => Object.fromEntries(cols.filter((c) => c.filter && !hidden.includes(c.key)).map((c) => [c.key, c.filter!])) as Record<string, (r: T) => FilterVal>,
    // Hàm lấy giá trị chỉ đọc dữ liệu dòng ⇒ chỉ tính lại khi đổi cột đang hiện.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [id, hidden.join('|')],
  );
  const [ranges, setRanges] = useState<Record<string, DateRange>>({});
  const setRange = (k: string, r: DateRange | null) =>
    setRanges((p) => {
      const n = { ...p };
      if (r) n[k] = r;
      else delete n[k];
      return n;
    });
  const dateCols = cols.filter((c) => c.date && !hidden.includes(c.key) && ranges[c.key]);
  const dated = dateCols.length ? base.filter((r) => dateCols.every((c) => inDateRange(c.date!(r), ranges[c.key]))) : base;
  const colF = useColumnFilters<T>(dated, getters);
  const visible = cols.filter((c) => c.fixed || !hidden.includes(c.key));
  const labelOf = (k: string) => {
    const c = cols.find((x) => x.key === k);
    return c ? (c.group ? `${c.group} · ${c.label}` : c.label) : k;
  };
  const change = (h: string[]) => {
    h.filter((k) => !hidden.includes(k)).forEach((k) => (colF.set(k, []), setRange(k, null)));
    setHidden(h);
  };
  const activeRanges = dateCols.map((c) => c.key);
  const chooser = <ColumnChooser columns={hideable.map((c) => ({ key: c.key, label: c.label, group: c.group }))} hidden={hidden} onChange={change} testid={`ln-cols-${id}`} />;
  const chips = [
    ...activeRanges.map((k) => ({ k, text: rangeText(ranges[k]), title: rangeText(ranges[k]), clear: () => setRange(k, null) })),
    ...colF.active.map((k) => {
      const sel = colF.filters[k] || [];
      return { k, text: sel.length === 1 ? sel[0] || '(Trống)' : `${sel.length} giá trị`, title: sel.map((v) => v || '(Trống)').join(', '), clear: () => colF.set(k, []) };
    }),
  ];
  const bar = chips.length ? (
    <div className="flex flex-wrap items-center gap-1.5 px-3 py-1.5 bg-[#f3f7fc] border-b border-slate-200 text-[12px]" data-testid="colfilter-bar">
      <Filter size={12} className="text-[#1f5fa8]" />
      <span className="text-slate-500">Lọc theo cột:</span>
      {chips.map((x) => (
        <span key={x.k} className="inline-flex items-center gap-1 rounded-[3px] border border-[#b9d0ec] bg-white px-1.5 py-0.5 text-slate-700" title={x.title}>
          <b className="font-semibold">{labelOf(x.k)}</b>: {x.text}
          <button type="button" onClick={x.clear} className="text-slate-400 hover:text-rose-600 cursor-pointer" title="Bỏ lọc cột này">
            <X size={11} />
          </button>
        </span>
      ))}
      <button
        type="button"
        onClick={() => {
          colF.clear();
          setRanges({});
        }}
        className="ml-1 text-[#1f5fa8] hover:underline cursor-pointer font-semibold"
      >
        Xoá lọc cột
      </button>
    </div>
  ) : null;
  return { id, rows: colF.rows, visible, chooser, bar, colF, ranges, setRange };
}
export type Grid<T> = ReturnType<typeof useGrid<T>>;

/** Gom các dòng liền nhau có cùng khoá. */
const groupsOf = <T,>(rows: T[], key: (r: T) => string): T[][] => {
  const out: T[][] = [];
  rows.forEach((r) => {
    const last = out[out.length - 1];
    if (last && key(last[0]) === key(r)) last.push(r);
    else out.push([r]);
  });
  return out;
};
type RowProps = { className?: string; onClick?: () => void; testid?: string };
const alignCls = (a?: string) => (a === 'right' ? 'text-right' : a === 'center' ? 'text-center' : 'text-left');

export function GridTable<T>({
  grid,
  rows: rowsOverride,
  pinned,
  rowKey,
  rowProps,
  after,
  empty,
  footLabel,
  footRowCls,
  testid,
  initialSize,
  groupBy,
}: {
  grid: Grid<T>;
  /** Thay danh sách dòng đã lọc (vd tách phần ghim lên đầu). */
  rows?: T[];
  /** Dòng ghim trên cùng, không phân trang (vd quá hạn). */
  pinned?: T[];
  rowKey: (r: T) => string;
  rowProps?: (r: T) => RowProps;
  /** Dòng phụ dưới 1 dòng (vd chi tiết mở rộng) — nhận số cột đang hiện. */
  after?: (r: T, span: number) => React.ReactNode;
  empty: string;
  footLabel?: (rows: T[]) => React.ReactNode;
  footRowCls?: string;
  testid?: string;
  initialSize?: number;
  /** Gom các dòng liền nhau cùng khoá thành 1 nhóm: cột merge gộp dọc, phân trang theo nhóm. */
  groupBy?: (r: T) => string;
}) {
  const { visible, colF, ranges, setRange } = grid;
  const rows = rowsOverride ?? grid.rows;
  const n = visible.length;
  const edge = (i: number) => `${i === 0 ? 'border-l-0' : ''} ${i === n - 1 ? 'border-r-0' : ''}`;
  const notesOn = useColNotes();
  const hintOf = (c: GridCol<T>) => c.hint ?? COL_HINTS[grid.id]?.[c.key];
  // @an-giao-dien CHỈ-PROTOTYPE: dòng chú thích dưới tiêu đề cột + biểu tượng ⓘ chỉ để chốt công thức với người dùng — không đưa vào tài liệu nghiệp vụ.
  const noteRow =
    notesOn && visible.some((c) => hintOf(c)) ? (
      <tr data-testid={`ln-notes-${grid.id}`}>
        {visible.map((c, i) => {
          const h = hintOf(c);
          return (
            <th key={c.key} className={`bg-[#fbfcfe] border border-slate-300 ${edge(i)} px-2 py-1.5 align-top text-left font-normal text-[11px] leading-[1.5] text-slate-600 whitespace-normal ${h ? 'min-w-[170px] max-w-[280px]' : ''}`}>
              {h && <HintBody hint={h} grid={grid.id} colKey={c.key} />}
            </th>
          );
        })}
      </tr>
    ) : null;
  const labelOf = (c: GridCol<T>) => {
    const hint = hintOf(c);
    return hint ? (
      <>
        {c.label}
        <ColHint hint={hint} title={c.group ? `${c.group} › ${c.label}` : c.label} grid={grid.id} colKey={c.key} testid={`ln-hint-${grid.id}-${c.key}`} />
      </>
    ) : (
      c.label
    );
  };
  const headOf = (c: GridCol<T>) =>
    c.head ? c.head() : c.date ? (
      <span className="inline-flex items-center gap-1">
        {labelOf(c)}
        <DateRangeButton label={c.group ? `${c.group} · ${c.label}` : c.label} value={ranges[c.key] || null} onApply={(r) => setRange(c.key, r)} testid={`daterange-btn-${c.key}`} />
      </span>
    ) : c.filter ? (
      <span className="inline-flex items-center gap-1">
        {labelOf(c)}
        {colF.funnel(c.key, c.group ? `${c.group} · ${c.label}` : c.label)}
      </span>
    ) : (
      <span className="inline-flex items-center gap-1">{labelOf(c)}</span>
    );
  const hasGroup = visible.some((c) => c.group);
  const top: React.ReactNode[] = [];
  if (hasGroup) {
    for (let i = 0; i < n; ) {
      const c = visible[i];
      if (!c.group) {
        top.push(
          <th key={c.key} rowSpan={2} className={`${erp.th} border-t-0 align-middle ${edge(i)} ${alignCls(c.align)} ${c.thCls || ''}`}>
            {headOf(c)}
          </th>,
        );
        i++;
        continue;
      }
      let j = i;
      while (j < n && visible[j].group === c.group) j++;
      top.push(
        <th key={`g-${c.key}`} colSpan={j - i} className={`${erp.th} border-t-0 text-center ${i === 0 ? 'border-l-0' : ''} ${j === n ? 'border-r-0' : ''} ${c.groupCls || ''}`}>
          {c.group}
        </th>,
      );
      i = j;
    }
  }
  const renderRow = (r: T, g?: { first: boolean; size: number }) => {
    const p = rowProps?.(r) || {};
    const tr = (
      <tr key={rowKey(r)} className={`${erp.tr} ${p.className || ''}`} onClick={p.onClick} data-testid={p.testid}>
        {visible.map((c, i) => {
          if (g && c.merge && !g.first) return null;
          const extra = c.tdProps?.(r) || {};
          const span = g && c.merge && g.size > 1 ? { rowSpan: g.size } : {};
          return (
            <td key={c.key} {...extra} {...span} className={`${erp.td} ${edge(i)} ${span.rowSpan ? 'align-middle bg-white' : ''} ${typeof c.td === 'function' ? c.td(r) : c.td || ''}`}>
              {c.cell(r)}
            </td>
          );
        })}
      </tr>
    );
    const more = after?.(r, n);
    return more ? (
      <React.Fragment key={rowKey(r)}>
        {tr}
        {more}
      </React.Fragment>
    ) : (
      tr
    );
  };
  const all = [...(pinned || []), ...rows];
  const lead = visible.findIndex((c) => c.foot);
  return (
    <table className={erp.table} data-testid={testid}>
      <thead>
        {hasGroup ? (
          <>
            <tr>{top}</tr>
            <tr>
              {visible.map((c, i) =>
                c.group ? (
                  <th key={c.key} className={`${erp.th} font-medium ${edge(i)} ${alignCls(c.align === 'left' ? 'left' : 'center')} ${c.thCls || ''}`}>
                    {headOf(c)}
                  </th>
                ) : null,
              )}
            </tr>
          </>
        ) : (
          <tr>
            {visible.map((c, i) => (
              <th key={c.key} className={`${erp.th} border-t-0 ${edge(i)} ${alignCls(c.align)} ${c.thCls || ''}`}>
                {headOf(c)}
              </th>
            ))}
          </tr>
        )}
        {noteRow}
      </thead>
      <tbody>
        {(pinned || []).map((r) => renderRow(r))}
        {groupBy ? (
          <PagedRows
            rows={groupsOf(rows, groupBy)}
            initialSize={initialSize}
            render={(gr) => (
              <React.Fragment key={`g-${rowKey(gr[0])}`}>{gr.map((r, k) => renderRow(r, { first: k === 0, size: gr.length }))}</React.Fragment>
            )}
          />
        ) : (
          <PagedRows rows={rows} initialSize={initialSize} render={(r) => renderRow(r)} />
        )}
        {!all.length && (
          <tr>
            <td colSpan={n} className={`${erp.td} border-x-0 text-center text-slate-400 py-6`}>
              {empty}
            </td>
          </tr>
        )}
      </tbody>
      {footLabel && all.length > 0 && (
        <tfoot>
          <tr className={footRowCls || erp.totalRow}>
            {lead < 0 ? (
              <td colSpan={n} className={`${erp.td} border-x-0`}>
                {footLabel(all)}
              </td>
            ) : (
              <>
                {lead > 0 && (
                  <td colSpan={lead} className={`${erp.td} border-l-0`}>
                    {footLabel(all)}
                  </td>
                )}
                {visible.slice(lead).map((c, k) => {
                  const i = lead + k;
                  return (
                    <td key={c.key} className={`${erp.td} ${c.align === 'right' ? erp.num : ''} ${edge(i)} ${c.footCls || ''}`}>
                      {c.foot ? c.foot(all) : null}
                    </td>
                  );
                })}
              </>
            )}
          </tr>
        </tfoot>
      )}
    </table>
  );
}
