/**
 * Timesheet V3 › tab "Tổng quan nhân sự" — chỉ vai trò HCNS (22/12/2026).
 * Mỗi nhân viên toàn công ty 1 dòng trong kỳ đang chọn: số dự án, giờ log task, phép, số công, ngày thiếu giờ,
 * giờ theo trạng thái duyệt, phép cần xử lý. Ô số phía trên bấm được để lọc. Bấm 1 dòng ⇒ mở lưới chi tiết của người đó.
 * Số liệu dùng summarizePerson (tsV3Data.ts) — cùng cách tính với lưới chi tiết.
 */
import React, { useMemo, useState } from 'react';
import * as XLSX from 'xlsx';
import { ArrowDown, ArrowUp, ArrowUpDown, ChevronRight, Download, Filter, Search, Users, X } from 'lucide-react';
import { Btn, KpiBox, Panel, erp } from '../erp/Erp';
import { TablePager, usePaging } from '../erp/Paging';
import { PersonSummary, STATUS_META, STATUS_ORDER, STD_HOURS, TsLeave, TsPerson, TsWorklog, dmy, isWorkday, summarizePerson } from './tsV3Data';

const fmtH = (h: number) => (Math.round(h * 100) / 100).toLocaleString('en-US');
const dm = (iso: string) => `${iso.slice(8)}/${iso.slice(5, 7)}`;

type Issue = 'short' | 'problem' | 'leave' | 'nolog';
type SortCol = 'name' | 'division' | 'taskH' | 'congWork' | 'cong' | 'short';
interface Row { p: TsPerson; s: PersonSummary; cong: number }

const ISSUE_LABEL: Record<Issue, string> = {
  short: 'Thiếu giờ',
  problem: 'Có giờ bị từ chối / BLOCK',
  leave: 'Phép cần xử lý',
  nolog: 'Chưa log',
};

export const HcnsOverview: React.FC<{
  people: TsPerson[];
  logs: TsWorklog[];
  leaves: TsLeave[];
  days: string[];
  today: string;
  /** Bộ chọn kỳ dùng chung với tab chi tiết */
  period: React.ReactNode;
  onOpen: (user: string) => void;
}> = ({ people, logs, leaves, days, today, period, onOpen }) => {
  const [division, setDivision] = useState('');
  const [q, setQ] = useState('');
  const [issue, setIssue] = useState<Issue | null>(null);
  const [sort, setSort] = useState<{ col: SortCol; dir: 1 | -1 }>({ col: 'division', dir: 1 });

  const byUser = useMemo(() => {
    const m = new Map<string, TsWorklog[]>();
    logs.forEach((w) => m.set(w.user, [...(m.get(w.user) || []), w]));
    return m;
  }, [logs]);
  const all: Row[] = useMemo(
    () =>
      people.map((p) => {
        const s = summarizePerson(byUser.get(p.id) || [], leaves, p.id, days, today);
        return { p, s, cong: (s.congWork + s.congLeave) / STD_HOURS };
      }),
    [people, byUser, leaves, days, today],
  );
  const divisions = [...new Set(people.map((p) => p.division))];
  const has = (r: Row, k: Issue) =>
    k === 'short' ? r.s.shortDays.length > 0 : k === 'problem' ? r.s.byStatus.rejected + r.s.byStatus.block > 0 : k === 'leave' ? r.s.clashDays.length > 0 : r.s.taskH + r.s.leaveLogH === 0;

  // Lọc Khối + tìm kiếm trước (ô số đếm trên tập này), rồi mới lọc theo ô số đang chọn
  const base = all.filter((r) => (!division || r.p.division === division) && (!q.trim() || r.p.name.toLowerCase().includes(q.trim().toLowerCase())));
  const val = (r: Row): string | number =>
    sort.col === 'name' ? r.p.name : sort.col === 'division' ? r.p.division : sort.col === 'taskH' ? r.s.taskH : sort.col === 'congWork' ? r.s.congWork : sort.col === 'cong' ? r.cong : r.s.shortDays.length;
  const rows = base
    .filter((r) => !issue || has(r, issue))
    .sort((a, b) => {
      const x = val(a), y = val(b);
      const c = typeof x === 'number' ? x - (y as number) : x.localeCompare(y as string, 'vi') || a.p.name.localeCompare(b.p.name, 'vi');
      return c * sort.dir;
    });
  const pg = usePaging(rows);

  const count = (k: Issue) => base.filter((r) => has(r, k)).length;
  const total = (f: (r: Row) => number, rs: Row[] = rows) => rs.reduce((a, r) => a + f(r), 0);
  const pastWorkdays = days.filter((d) => d < today && isWorkday(d)).length;
  const toggle = (k: Issue) => setIssue((cur) => (cur === k ? null : k));
  const sortBy = (col: SortCol) => setSort((s) => ({ col, dir: s.col === col ? ((-s.dir) as 1 | -1) : col === 'name' || col === 'division' ? 1 : -1 }));
  const sortIcon = (c: SortCol) => (sort.col !== c ? <ArrowUpDown size={11} className="text-slate-400" /> : sort.dir > 0 ? <ArrowUp size={11} /> : <ArrowDown size={11} />);
  const Th: React.FC<{ col?: SortCol; right?: boolean; children: React.ReactNode; title?: string }> = ({ col, right, children, title }) => (
    <th className={`${erp.th} ${right ? 'text-right' : 'text-left'}`} title={title}>
      {col ? (
        <button type="button" onClick={() => sortBy(col)} className={`inline-flex items-center gap-1 cursor-pointer ${right ? 'flex-row-reverse' : ''}`}>
          {children} {sortIcon(col)}
        </button>
      ) : (
        children
      )}
    </th>
  );

  const exportExcel = () => {
    const head = ['STT', 'Nhân viên', 'Chức danh', 'Khối', 'Số dự án', 'Giờ log task', 'Giờ log task tính công', 'Log phép (giờ)', 'Số công', 'Ngày thiếu giờ', ...STATUS_ORDER.map((st) => `${STATUS_META[st].label} (giờ)`), 'Phép cần xử lý (ngày)'];
    const body = rows.map((r, i) => [
      i + 1, r.p.name, r.p.title, r.p.division, r.s.projects, r.s.taskH, r.s.congWork, r.s.leaveLogH, Math.round(r.cong * 100) / 100,
      r.s.shortDays.map(dm).join(', '), ...STATUS_ORDER.map((st) => r.s.byStatus[st]), r.s.clashDays.map(dm).join(', '),
    ]);
    const ws = XLSX.utils.aoa_to_sheet([[`Tổng quan nhân sự · ${dmy(days[0])} – ${dmy(days[days.length - 1])}`], [], head, ...body]);
    ws['!cols'] = [{ wch: 5 }, { wch: 22 }, { wch: 16 }, { wch: 16 }, { wch: 8 }, { wch: 10 }, { wch: 12 }, { wch: 10 }, { wch: 8 }, { wch: 24 }, ...STATUS_ORDER.map(() => ({ wch: 12 })), { wch: 20 }];
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Tong quan nhan su');
    XLSX.writeFile(wb, `Timesheet_tong_quan_${days[0]}_${days[days.length - 1]}.xlsx`);
  };

  return (
    <>
      {/* Thanh lọc */}
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2 px-3 py-2 bg-white border border-slate-300 rounded-[4px] text-[12px]" data-testid="hcns-filter">
        <span className="flex items-center gap-1.5 font-semibold text-[#1e3a5f] pr-3 border-r border-slate-200 whitespace-nowrap">
          <Filter size={13} className="text-[#1f5fa8]" />
          Lọc
        </span>
        <label className="flex items-center gap-1.5">
          <span className="text-slate-600">Khối</span>
          <select className={`${erp.input} h-7 w-44`} value={division} onChange={(e) => setDivision(e.target.value)}>
            <option value="">Tất cả khối</option>
            {divisions.map((d) => (
              <option key={d} value={d}>
                {d}
              </option>
            ))}
          </select>
        </label>
        {period}
        <div className="relative">
          <Search size={13} className="absolute left-2 top-1/2 -translate-y-1/2 text-slate-400" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Tìm nhân viên" className={`${erp.input} h-7 w-48 pl-7`} />
        </div>
      </div>

      {/* Ô số — bấm để lọc danh sách */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-2.5">
        <KpiBox
          label="Nhân sự"
          value={<>{base.length}<span className="ml-1 text-[12px] font-semibold text-slate-500">người</span></>}
          sub={`${base.length - count('nolog')} có log · ${fmtH(total((r) => r.s.taskH, base))}h log task`}
        />
        <KpiBox
          label="Số công"
          value={<>{fmtH(total((r) => r.cong, base))}<span className="ml-1 text-[12px] font-semibold text-slate-500">công</span></>}
          sub={`Chuẩn đến hôm nay: ${base.length * pastWorkdays} công`}
        />
        <KpiBox
          label="Nhân sự thiếu giờ"
          value={<>{count('short')}<span className="ml-1 text-[12px] font-semibold text-slate-500">người</span></>}
          tone={count('short') ? 'bad' : 'good'}
          onClick={() => toggle('short')}
          active={issue === 'short'}
          badge={issue === 'short' ? 'Đang lọc' : undefined}
          sub={`${total((r) => r.s.shortDays.length, base)} ngày thiếu · bấm để lọc`}
        />
        <KpiBox
          label="Bị từ chối / BLOCK"
          value={<>{count('problem')}<span className="ml-1 text-[12px] font-semibold text-slate-500">người</span></>}
          tone={count('problem') ? 'bad' : 'good'}
          onClick={() => toggle('problem')}
          active={issue === 'problem'}
          badge={issue === 'problem' ? 'Đang lọc' : undefined}
          sub={`${fmtH(total((r) => r.s.byStatus.rejected, base))}h từ chối · ${fmtH(total((r) => r.s.byStatus.block, base))}h BLOCK · bấm để lọc`}
        />
        <KpiBox
          label="Phép cần xử lý"
          value={<>{count('leave')}<span className="ml-1 text-[12px] font-semibold text-slate-500">người</span></>}
          tone={count('leave') ? 'bad' : 'good'}
          onClick={() => toggle('leave')}
          active={issue === 'leave'}
          badge={issue === 'leave' ? 'Đang lọc' : undefined}
          sub={`${total((r) => r.s.clashDays.length, base)} ngày log phép lệch đơn · bấm để lọc`}
        />
      </div>

      <Panel
        title="Tổng quan nhân sự toàn công ty"
        icon={Users}
        noPad
        actions={
          <>
            {issue && (
              <button type="button" onClick={() => setIssue(null)} className="inline-flex items-center gap-1 h-7 px-2 rounded-[3px] border border-[#1f5fa8] bg-[#eaf2fc] text-[11.5px] font-semibold text-[#1f5fa8] cursor-pointer">
                {ISSUE_LABEL[issue]} <X size={12} />
              </button>
            )}
            <Btn icon={Download} className="!h-7 !px-2.5" onClick={exportExcel} disabled={!rows.length}>
              Xuất Excel
            </Btn>
          </>
        }
        footer="Giờ log task: mọi trạng thái. Giờ log task tính công: chỉ giờ task đã duyệt, mỗi ngày ≤ 8h − phép. Số công = (giờ log task tính công + giờ phép đã duyệt) / 8. Thiếu giờ: ngày làm việc đã qua log < 8h (gồm log phép hợp lệ). Phép cần xử lý: log phép lệch đơn phép hoặc đơn bị từ chối. Bấm một dòng để xem lưới log work của người đó."
      >
        <div className="overflow-x-auto">
          <table className={erp.table} data-testid="hcns-table">
            <thead>
              <tr>
                <th className={`${erp.th} w-10 text-center`}>STT</th>
                <Th col="name">Nhân viên</Th>
                <Th col="division">Khối</Th>
                <Th right>Số dự án</Th>
                <Th col="taskH" right title="Tổng giờ log task mọi trạng thái (chưa nộp, chờ duyệt, từ chối, BLOCK, đã duyệt), không gồm log phép">Giờ log task</Th>
                <Th col="congWork" right title="Giờ task Đã duyệt, ngày làm việc đến hôm nay, mỗi ngày tối đa 8h − giờ phép đã duyệt">Giờ log task tính công</Th>
                <Th right title="Giờ log vào issue Nghỉ phép của dự án">Log phép</Th>
                <Th col="cong" right>Số công</Th>
                <Th col="short" right>Ngày thiếu giờ</Th>
                <Th>Giờ theo trạng thái duyệt</Th>
                <Th>Phép cần xử lý</Th>
                <th className={`${erp.th} w-8`} />
              </tr>
            </thead>
            <tbody>
              {pg.rows.map((r, i) => (
                <tr key={r.p.id} onClick={() => onOpen(r.p.id)} className={`${erp.tr} cursor-pointer`} title="Bấm để xem lưới log work của người này">
                  <td className={`${erp.td} text-center text-slate-500`}>{pg.start + i + 1}</td>
                  <td className={`${erp.td} whitespace-nowrap`}>
                    <p className="font-semibold text-[#1f5fa8]">{r.p.name}</p>
                    <p className="text-[11px] text-slate-500">{r.p.title}</p>
                  </td>
                  <td className={`${erp.td} whitespace-nowrap`}>{r.p.division}</td>
                  <td className={`${erp.td} ${erp.num}`}>{r.s.projects || '—'}</td>
                  <td className={`${erp.td} ${erp.num} font-semibold`}>{r.s.taskH ? fmtH(r.s.taskH) : <span className="text-rose-600">Chưa log</span>}</td>
                  <td className={`${erp.td} ${erp.num} font-semibold text-emerald-700`}>{fmtH(r.s.congWork)}</td>
                  <td className={`${erp.td} ${erp.num}`}>{r.s.leaveLogH ? fmtH(r.s.leaveLogH) : '—'}</td>
                  <td className={`${erp.td} ${erp.num} font-semibold`}>{fmtH(r.cong)}</td>
                  <td className={`${erp.td} ${erp.num} ${r.s.shortDays.length ? 'text-rose-600 font-semibold' : 'text-slate-400'}`} title={r.s.shortDays.map(dm).join(', ') || undefined}>
                    {r.s.shortDays.length || '—'}
                  </td>
                  <td className={erp.td}>
                    <span className="flex flex-wrap gap-1">
                      {STATUS_ORDER.filter((st) => r.s.byStatus[st] > 0).map((st) => (
                        <span key={st} title={STATUS_META[st].label} className={`inline-flex items-center px-1.5 h-5 rounded-[4px] text-[11px] font-semibold tabular-nums ${STATUS_META[st].cell}`}>
                          {fmtH(r.s.byStatus[st])}h
                        </span>
                      ))}
                    </span>
                  </td>
                  <td className={`${erp.td} whitespace-nowrap ${r.s.clashDays.length ? 'text-amber-700 font-semibold' : 'text-slate-400'}`}>
                    {r.s.clashDays.length ? `${r.s.clashDays.length} ngày · ${r.s.clashDays.slice(0, 3).map(dm).join(', ')}${r.s.clashDays.length > 3 ? '…' : ''}` : '—'}
                  </td>
                  <td className={`${erp.td} text-center text-slate-400`}>
                    <ChevronRight size={14} />
                  </td>
                </tr>
              ))}
              {!rows.length && (
                <tr>
                  <td colSpan={12} className={`${erp.td} py-6 text-center text-slate-500`}>
                    Không có nhân sự phù hợp.
                  </td>
                </tr>
              )}
            </tbody>
            {rows.length > 0 && (
              <tfoot>
                <tr className={erp.totalRow}>
                  <td className={erp.td} colSpan={3}>
                    Tổng ({rows.length} người)
                  </td>
                  <td className={erp.td} />
                  <td className={`${erp.td} ${erp.num}`}>{fmtH(total((r) => r.s.taskH))}</td>
                  <td className={`${erp.td} ${erp.num}`}>{fmtH(total((r) => r.s.congWork))}</td>
                  <td className={`${erp.td} ${erp.num}`}>{fmtH(total((r) => r.s.leaveLogH))}</td>
                  <td className={`${erp.td} ${erp.num}`}>{fmtH(total((r) => r.cong))}</td>
                  <td className={`${erp.td} ${erp.num}`}>{total((r) => r.s.shortDays.length)}</td>
                  <td className={erp.td}>
                    <span className="flex flex-wrap gap-1">
                      {STATUS_ORDER.map((st) => total((r) => r.s.byStatus[st])).map((h, k) =>
                        h > 0 ? (
                          <span key={k} title={STATUS_META[STATUS_ORDER[k]].label} className={`inline-flex items-center px-1.5 h-5 rounded-[4px] text-[11px] font-semibold tabular-nums ${STATUS_META[STATUS_ORDER[k]].cell}`}>
                            {fmtH(h)}h
                          </span>
                        ) : null,
                      )}
                    </span>
                  </td>
                  <td className={erp.td}>{total((r) => r.s.clashDays.length)} ngày</td>
                  <td className={erp.td} />
                </tr>
              </tfoot>
            )}
          </table>
        </div>
        <TablePager {...pg} className="border-t border-slate-200" />
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 px-3 py-1.5 border-t border-slate-200 text-[11px] text-slate-500">
          <span>Màu giờ theo trạng thái duyệt:</span>
          {STATUS_ORDER.map((st) => (
            <span key={st} className="flex items-center gap-1">
              <span className={`w-3 h-3 rounded-[2px] ${STATUS_META[st].cell}`} /> {STATUS_META[st].label}
            </span>
          ))}
        </div>
      </Panel>
    </>
  );
};
