/**
 * Timesheet V3 › tab "Báo cáo tuân thủ" (tên cũ: Report muộn) — theo quy chế 01/2027 (người dùng chốt 25/12/2026).
 *  Mỗi người 1 dòng × tháng: số lần submit muộn, số lần duyệt muộn, tiền phạt, đã nộp chưa, hạn nộp; bấm ▸ xem từng lần, cột Chi tiết mở popup số ngày muộn (anh Nam yêu cầu 28/12/2026) và popup Lịch sử bấm ô Đã nộp phạt (29/12/2026).
 *  Phạm vi: trưởng khối khối mình, HCNS toàn công ty; nhân viên, PM không có tab này (27/12/2026). Chỉ HCNS đánh dấu đã nộp phạt (từng lần, hoặc cả dòng của một người) và xoá / khôi phục lần muộn.
 *  Luật tính: lateItems (tsV3Data.ts). Tiền phạt, lịch sử xoá: business/lateFineStore.ts.
 */
import React, { useMemo, useState } from 'react';
import * as XLSX from 'xlsx';
import { ChevronDown, ChevronRight, Download, Eye, Filter, History, RotateCcw, Search, TimerOff, Trash2 } from 'lucide-react';
import { Btn, KpiBox, Panel, Tag, erp } from '../erp/Erp';
import { TablePager, usePaging } from '../erp/Paging';
import { ColumnFilterBar, useColumnFilters } from '../erp/ColumnFilter';
import { AttModal, Flash, MonthField } from '../AttendanceLateReport';
import { CURRENT_HR, fmtMonth } from '../../business/attendanceClosingStore';
import { addFineLog, isRemoved, paidAt, setPaid, useFines } from '../../business/lateFineStore';
import { FINE, LateItem, LateKind, PEOPLE, TsLeave, TsWorklog, daysBetween, dmy, fineDay, lateItems, monthRange, nowLocal, personOf } from './tsV3Data';

const money = (n: number) => `${n.toLocaleString('en-US')}đ`;
const dm = (iso: string) => dmy(iso).slice(0, 5);
const dt = (s: string) => `${s.slice(11, 16)} ${dmy(s.slice(0, 10))}`;
const KIND: Record<LateKind, { label: string; cls: string; none: string }> = {
  submit: { label: 'Submit muộn', cls: 'bg-amber-50 text-amber-800 border-amber-300', none: 'Chưa submit' },
  approve: { label: 'Duyệt muộn', cls: 'bg-violet-50 text-violet-700 border-violet-300', none: 'Chưa xử lý' },
};
/** Cột có phễu lọc. */
const COL: Record<string, string> = { who: 'Nhân sự', division: 'Khối', submit: 'Số lần submit muộn', approve: 'Số lần duyệt muộn', money: 'Tiền phạt', due: 'Hạn nộp', paid: 'Đã nộp phạt' };
/** Phạm vi xem: 1 người, 1 khối, hoặc toàn công ty (trống). */
export interface Scope { user?: string; division?: string }
interface Row { who: string; list: LateItem[]; live: LateItem[]; paidN: number; submit: number; approve: number; money: number }

export const HcnsLateReport: React.FC<{ logs: TsWorklog[]; leaves: TsLeave[]; month: string; onMonthChange: (m: string) => void; scope: Scope; canEdit: boolean; flash: Flash }> = ({ logs, leaves, month, onMonthChange, scope, canEdit, flash }) => {
  const st = useFines();
  const [division, setDivision] = useState('');
  const [q, setQ] = useState('');
  const [kind, setKind] = useState<'' | LateKind>('');
  const [payF, setPayF] = useState<'' | 'yes' | 'no'>('');
  const [open, setOpen] = useState<string[]>([]);
  const [ask, setAsk] = useState<LateItem | null>(null);
  const [reason, setReason] = useState('');
  /** Người đang xem popup Chi tiết. */
  const [viewWho, setViewWho] = useState<string | null>(null);
  /** Người đang xem popup Lịch sử nộp phạt. */
  const [histWho, setHistWho] = useState<string | null>(null);

  const now = nowLocal();
  const { start, end } = monthRange(`${month}-01`);
  const pay = fineDay(month);
  const canRemove = canEdit && now.slice(0, 10) <= pay;
  const items = useMemo(() => lateItems(logs, leaves, daysBetween(start, end), nowLocal()), [logs, leaves, start, end]);
  const divisions = [...new Set<string>(PEOPLE.map((p) => p.division))].sort((a, b) => a.localeCompare(b, 'vi'));
  const all: Row[] = useMemo(() => {
    const m = new Map<string, LateItem[]>();
    items.filter((x) => (!scope.user || x.who === scope.user) && (!scope.division || personOf(x.who).division === scope.division)).forEach((x) => m.set(x.who, [...(m.get(x.who) || []), x]));
    return [...m.entries()].map(([who, list]) => {
      const live = list.filter((x) => !isRemoved(st, x.id));
      const submit = live.filter((x) => x.kind === 'submit').length;
      return { who, list: list.sort((a, b) => a.kind.localeCompare(b.kind) * -1 || a.from.localeCompare(b.from)), live, paidN: live.filter((x) => paidAt(st, x)).length, submit, approve: live.length - submit, money: live.length * FINE };
    });
  }, [items, st, scope.user, scope.division]);
  const isPaid = (r: Row) => r.live.length > 0 && r.paidN === r.live.length;
  const owed = (r: Row) => (r.live.length - r.paidN) * FINE;
  const paidText = (r: Row) => (isPaid(r) ? 'Đã nộp' : r.paidN ? `Đã nộp ${r.paidN}/${r.live.length} lần` : 'Chưa nộp');
  const needle = q.trim().toLowerCase();
  const base = all.filter((r) => (!division || personOf(r.who).division === division) && (!needle || personOf(r.who).name.toLowerCase().includes(needle)));
  const shown = base
    .filter((r) => (!kind || r[kind] > 0) && (!payF || (r.money > 0 && isPaid(r) === (payF === 'yes'))))
    .sort((a, b) => b.money - a.money || personOf(a.who).name.localeCompare(personOf(b.who).name, 'vi'));
  const getters = useMemo(
    () => ({
      who: (r: Row) => personOf(r.who).name,
      division: (r: Row) => personOf(r.who).division,
      submit: (r: Row) => r.submit,
      approve: (r: Row) => r.approve,
      money: (r: Row) => r.money.toLocaleString('en-US'),
      due: () => `24h ${dmy(pay)}`,
      paid: (r: Row) => (!r.money ? '' : r.paidN === r.live.length ? 'Đã nộp' : r.paidN ? 'Nộp một phần' : 'Chưa nộp'),
    }),
    [pay],
  );
  const colF = useColumnFilters<Row>(shown, getters);
  const rows = colF.rows;
  const pg = usePaging(rows);
  const sum = (f: (r: Row) => number, rs = base) => rs.reduce((a, r) => a + f(r), 0);
  const unpaid = base.filter((r) => r.money > 0 && !isPaid(r));

  /** Đánh dấu / bỏ đánh dấu nộp phạt + ghi lịch sử. */
  const markPaid = (who: string, list: LateItem[], done: boolean) =>
    setPaid(list, done ? nowLocal() : '', `${who}|${month}`, { act: done ? 'nộp' : 'bỏ', by: CURRENT_HR, at: nowLocal(), items: list.map(({ id, kind: k, user, from, to }) => ({ id, kind: k, user, from, to })) });
  const togglePaid = (r: Row) => {
    const done = !isPaid(r);
    markPaid(r.who, done ? r.live.filter((x) => !paidAt(st, x)) : r.live, done);
    flash(`${personOf(r.who).name}: ${done ? 'đã nộp hết phạt' : 'bỏ đánh dấu nộp phạt'} tháng ${fmtMonth(month)}`);
  };
  const toggleOne = (x: LateItem) => {
    const done = !paidAt(st, x);
    markPaid(x.who, [x], done);
    flash(`${personOf(x.who).name}: ${done ? 'đã nộp phạt' : 'bỏ đánh dấu nộp phạt'} ${period(x)}`);
  };
  const removed = ask ? isRemoved(st, ask.id) : false;
  const submitAsk = () => {
    if (!ask) return;
    if (!reason.trim()) return flash('Vui lòng nhập lý do.', 'error');
    addFineLog(ask.id, { act: removed ? 'khôi phục' : 'xoá', by: CURRENT_HR, at: nowLocal(), reason: reason.trim() });
    flash(`Đã ${removed ? 'khôi phục' : 'xoá'} 1 lần muộn của ${personOf(ask.who).name}`);
    setAsk(null);
  };
  const doneText = (x: LateItem) => (x.doneAt ? dt(x.doneAt) : x.again ? 'Bị từ chối, chưa submit lại' : KIND[x.kind].none);
  /** Số ngày muộn = ngày làm xong − ngày hạn (ngày lịch); chưa làm thì tính đến hôm nay. */
  const daysLate = (x: LateItem) => Math.max(0, daysBetween(x.deadline, (x.doneAt || now).slice(0, 10)).length - 1);
  const viewRow = viewWho ? all.find((x) => x.who === viewWho) : undefined;
  const histRow = histWho ? all.find((x) => x.who === histWho) : undefined;
  const payLogs = histRow ? [...(st.payLog?.[`${histRow.who}|${month}`] || [])].reverse() : [];
  const period = (x: Pick<LateItem, 'from' | 'to'>) => (x.from === x.to ? dmy(x.from) : `${dm(x.from)} – ${dmy(x.to)}`);

  const exportXlsx = () => {
    const wb = XLSX.utils.book_new();
    const add = (name: string, aoa: (string | number)[][], w: number[]) => {
      const ws = XLSX.utils.aoa_to_sheet(aoa);
      ws['!cols'] = w.map((wch) => ({ wch }));
      XLSX.utils.book_append_sheet(wb, ws, name);
    };
    add('Theo nguoi', [
      ['STT', 'Nhân sự', 'Khối', 'Số lần submit muộn', 'Số lần duyệt muộn', 'Tiền phạt (đ)', 'Đã nộp (đ)', 'Còn phải nộp (đ)', 'Hạn nộp'],
      ...rows.map((r, i) => [i + 1, personOf(r.who).name, personOf(r.who).division, r.submit, r.approve, r.money, r.paidN * FINE, owed(r), `24h ${dmy(pay)}`]),
    ], [5, 24, 20, 18, 18, 14, 14, 16, 16]);
    add('Chi tiet', [
      ['STT', 'Người muộn', 'Loại', 'Ngày / tuần', 'Nhân viên', 'Dự án', 'Hạn', 'Lý do dời hạn', 'Lúc submit / xử lý', 'Số ngày muộn', 'Nộp phạt', 'Đã xoá', 'Lý do xoá'],
      ...rows.flatMap((r) => r.list).map((x, i) => [i + 1, personOf(x.who).name, KIND[x.kind].label, period(x), personOf(x.user).name, x.projects.join(', '), `24h ${dmy(x.deadline)}`, x.why ?? '', doneText(x), daysLate(x), isRemoved(st, x.id) ? '' : paidAt(st, x) ? 'Đã nộp' : 'Chưa nộp', isRemoved(st, x.id) ? 'Đã xoá' : '', isRemoved(st, x.id) ? st.history[x.id].slice(-1)[0].reason : '']),
    ], [5, 24, 14, 22, 24, 24, 16, 20, 26, 13, 12, 10, 30]);
    XLSX.writeFile(wb, `Bao_cao_tuan_thu_${month}.xlsx`);
    flash(`Đã xuất ${rows.length} nhân sự ra Excel`);
  };

  const th = `${erp.th} border-t-0`;
  const many = !scope.user;
  const thF = (key: string, align: 'left' | 'right' | 'center') => (
    <th className={`${th} ${align === 'left' ? 'text-left' : align === 'right' ? 'text-right' : 'text-center'}`}>
      <span className="inline-flex items-center gap-1 whitespace-nowrap">
        {COL[key]}
        {colF.funnel(key, COL[key])}
      </span>
    </th>
  );
  return (
    <>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2 px-3 py-2 bg-white border border-slate-300 rounded-[4px] text-[12px]" data-testid="od-filter">
        <span className="flex items-center gap-1.5 font-semibold text-[#1e3a5f] pr-3 border-r border-slate-200 whitespace-nowrap">
          <Filter size={13} className="text-[#1f5fa8]" />
          Lọc
        </span>
        <span className="flex items-center gap-1.5">
          <span className="text-slate-600">Tháng</span>
          <MonthField value={month} onChange={onMonthChange} testId="od-month" />
        </span>
        {many && !scope.division && (
          <label className="flex items-center gap-1.5">
            <span className="text-slate-600">Khối</span>
            <select className={`${erp.input} h-7 w-44`} value={division} onChange={(e) => setDivision(e.target.value)} data-testid="od-div">
              <option value="">Tất cả khối</option>
              {divisions.map((d) => (
                <option key={d} value={d}>{d}</option>
              ))}
            </select>
          </label>
        )}
        {many && (
          <>
            <span className="relative">
              <Search size={13} className="absolute left-2 top-1/2 -translate-y-1/2 text-slate-400" />
              <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Tìm nhân sự" className={`${erp.input} h-7 w-48 pl-7`} data-testid="od-q" />
            </span>
            <label className="flex items-center gap-1.5">
              <span className="text-slate-600">Nộp phạt</span>
              <select className={`${erp.input} h-7 w-28`} value={payF} onChange={(e) => setPayF(e.target.value as '' | 'yes' | 'no')} data-testid="od-pay">
                <option value="">Tất cả</option>
                <option value="no">Chưa nộp</option>
                <option value="yes">Đã nộp</option>
              </select>
            </label>
          </>
        )}
        {(kind || payF || division || q) && (
          <button type="button" className="text-[#1f5fa8] font-semibold hover:underline cursor-pointer" onClick={() => (setKind(''), setPayF(''), setDivision(''), setQ(''))} data-testid="od-clear">
            Bỏ lọc
          </button>
        )}
        <span className="ml-auto text-slate-500" data-testid="od-state">
          Tính theo ngày, đến hôm nay · Hạn nộp phạt: 24h {dmy(pay)}
        </span>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5" data-testid="od-kpis">
        <KpiBox label="Submit muộn" value={<>{sum((r) => r.submit)}<span className="ml-1 text-[12px] font-semibold text-slate-500">lần</span></>} tone={sum((r) => r.submit) ? 'bad' : 'good'} sub={`${base.filter((r) => r.submit).length} người${many ? ' · bấm để lọc' : ''}`} onClick={many ? () => setKind(kind === 'submit' ? '' : 'submit') : undefined} active={kind === 'submit'} />
        <KpiBox label="Duyệt muộn" value={<>{sum((r) => r.approve)}<span className="ml-1 text-[12px] font-semibold text-slate-500">lần</span></>} tone={sum((r) => r.approve) ? 'bad' : 'good'} sub={`${base.filter((r) => r.approve).length} PM${many ? ' · bấm để lọc' : ''}`} onClick={many ? () => setKind(kind === 'approve' ? '' : 'approve') : undefined} active={kind === 'approve'} />
        <KpiBox label="Tổng tiền phạt" value={money(sum((r) => r.money))} sub={`${money(FINE)} / lần muộn`} />
        <KpiBox label="Chưa nộp phạt" value={money(sum(owed))} tone={unpaid.length ? 'bad' : 'good'} sub={`${unpaid.length} người${many ? ' · bấm để lọc' : ''}`} onClick={many ? () => setPayF(payF === 'no' ? '' : 'no') : undefined} active={payF === 'no'} />
      </div>

      <Panel
        title={`Báo cáo tuân thủ tháng ${fmtMonth(month)}`}
        icon={TimerOff}
        noPad
        actions={<Btn icon={Download} className="!h-7 !px-2.5" onClick={exportXlsx} disabled={!rows.length} data-testid="od-export">Xuất Excel</Btn>}
        footer="Hạn submit: 24h ngày làm việc kế tiếp. Hạn PM duyệt: 24h thứ 3 tuần sau. Tuần cuối tháng: cả hai hạn là 24h ngày làm việc thứ 2 của tháng sau. Nghỉ phép cả ngày thì hạn dời về ngày đầu tiên đi làm lại; tạo đơn phép bù thì ngày đó không tính muộn nữa. Nhân viên: 1 ngày muộn = 1 lần. PM: 1 nhân viên × 1 tuần = 1 lần; giờ nhân viên submit muộn không tính cho PM. Bấm ▸ để xem từng lần."
      >
        <ColumnFilterBar active={colF.active} filters={colF.filters} labelOf={(k) => COL[k] || k} onRemove={(k) => colF.set(k, [])} onClear={colF.clear} />
        <div className="overflow-x-auto">
          <table className={erp.table} data-testid="od-table">
            <thead>
              <tr>
                <th className={`${th} w-7`} />
                <th className={`${th} text-center`}>STT</th>
                {thF('who', 'left')}
                {thF('division', 'left')}
                {thF('submit', 'right')}
                {thF('approve', 'right')}
                {thF('money', 'right')}
                {thF('due', 'left')}
                {thF('paid', 'center')}
                <th className={`${th} text-center`}>Chi tiết</th>
              </tr>
            </thead>
            <tbody>
              {pg.rows.map((r, i) => {
                const isOpen = open.includes(r.who), p = personOf(r.who), paid = isPaid(r);
                return (
                  <React.Fragment key={r.who}>
                    <tr className={erp.tr} data-testid={`od-row-${r.who}`}>
                      <td className={`${erp.td} text-center`}>
                        <button type="button" onClick={() => setOpen(isOpen ? open.filter((x) => x !== r.who) : [...open, r.who])} className="text-[#1f5fa8] cursor-pointer" title="Xem từng lần muộn" data-testid={`od-expand-${r.who}`}>
                          {isOpen ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
                        </button>
                      </td>
                      <td className={`${erp.td} text-center text-slate-500`}>{pg.start + i + 1}</td>
                      <td className={`${erp.td} font-semibold whitespace-nowrap`}>{p.name}</td>
                      <td className={`${erp.td} whitespace-nowrap`}>{p.division}</td>
                      <td className={`${erp.td} ${erp.num}`}>{r.submit || '—'}</td>
                      <td className={`${erp.td} ${erp.num}`}>{r.approve || '—'}</td>
                      <td className={`${erp.td} ${erp.num} font-semibold`}>{money(r.money)}</td>
                      <td className={`${erp.td} whitespace-nowrap`}>24h {dmy(pay)}</td>
                      <td className={`${erp.td} text-center`}>
                        {!r.money ? '—' : canEdit ? (
                          <input
                            type="checkbox"
                            className="h-4 w-4 cursor-pointer align-middle accent-emerald-600 disabled:cursor-not-allowed"
                            checked={paid}
                            ref={(el) => { if (el) el.indeterminate = !paid && r.paidN > 0; }}
                            onChange={() => togglePaid(r)}
                            title={paid ? 'Bỏ đánh dấu tất cả các lần' : 'Đánh dấu đã nộp hết các lần còn lại'}
                            aria-label={`Đã nộp phạt: ${p.name}`}
                          />
                        ) : (
                          <Tag cls={paid ? 'bg-emerald-50 text-emerald-700 border-emerald-300' : 'bg-rose-50 text-rose-700 border-rose-300'}>{paidText(r)}</Tag>
                        )}
                        {canEdit && !paid && r.paidN > 0 && <span className="block text-[10.5px] text-slate-500">{r.paidN}/{r.live.length} lần</span>}
                      </td>
                      <td className={`${erp.td} text-center whitespace-nowrap`}>
                        <Btn icon={Eye} className="!h-6 !px-2 text-[11.5px]" onClick={() => setViewWho(r.who)} data-testid={`od-view-${r.who}`}>Xem chi tiết</Btn>
                        <Btn icon={History} className="!h-6 !px-2 ml-1.5 text-[11.5px]" onClick={() => setHistWho(r.who)} title="Lịch sử đánh dấu Đã nộp phạt" data-testid={`od-hist-${r.who}`}>Lịch sử</Btn>
                      </td>
                    </tr>
                    {isOpen && (
                      <tr>
                        <td colSpan={10} className="border border-slate-200 border-x-0 bg-[#f4f7fb] px-4 py-2.5">
                          <table className={`${erp.table} bg-white`} data-testid={`od-detail-${r.who}`}>
                            <thead>
                              <tr>
                                {['Loại', 'Ngày / tuần', 'Nhân viên', 'Dự án', 'Hạn', 'Lúc submit / PM xử lý', '', 'Đã nộp phạt'].map((h) => (
                                  <th key={h} className={`${erp.th} !bg-[#f3f6fa] !text-slate-600 ${h === 'Đã nộp phạt' ? 'text-center' : 'text-left'}`}>{h}</th>
                                ))}
                              </tr>
                            </thead>
                            <tbody>
                              {r.list.map((x) => {
                                const gone = isRemoved(st, x.id), hist = st.history[x.id] || [], last = hist[hist.length - 1];
                                const cut = gone ? 'line-through text-slate-400' : '';
                                return (
                                  <tr key={x.id}>
                                    <td className={erp.td}><Tag cls={KIND[x.kind].cls}>{KIND[x.kind].label}</Tag></td>
                                    <td className={`${erp.td} whitespace-nowrap ${cut}`}>{period(x)}</td>
                                    <td className={`${erp.td} whitespace-nowrap ${cut}`}>{personOf(x.user).name}</td>
                                    <td className={`${erp.td} ${erp.code} ${cut}`}>{x.projects.join(', ') || <span className="font-sans text-slate-500">Không log giờ</span>}</td>
                                    <td className={`${erp.td} whitespace-nowrap ${cut}`}>24h {dmy(x.deadline)}{x.why && <span className="block text-[10.5px] text-slate-500">{x.why}</span>}</td>
                                    <td className={`${erp.td} whitespace-nowrap ${cut || (x.doneAt ? '' : 'text-rose-600')}`}>{doneText(x)}</td>
                                    <td className={erp.td}>
                                      {canRemove && (
                                        <button type="button" className="inline-flex items-center gap-1 font-semibold text-[#1f5fa8] hover:underline cursor-pointer" onClick={() => (setReason(''), setAsk(x))}>
                                          {gone ? <RotateCcw size={12} /> : <Trash2 size={12} />}{gone ? 'Khôi phục' : 'Xoá'}
                                        </button>
                                      )}
                                      {last && (
                                        <span className="block text-[10.5px] text-slate-500" title={hist.map((h) => `${dt(h.at)} ${h.by} ${h.act}: ${h.reason}`).join('\n')}>
                                          {`Đã ${last.act}: ${last.reason} (${last.by}, ${dt(last.at)})`}
                                        </span>
                                      )}
                                    </td>
                                    <td className={`${erp.td} text-center`}>
                                      {gone ? '—' : canEdit ? (
                                        <input
                                          type="checkbox"
                                          className="h-4 w-4 cursor-pointer align-middle accent-emerald-600"
                                          checked={!!paidAt(st, x)}
                                          onChange={() => toggleOne(x)}
                                          title={paidAt(st, x) ? `Đánh dấu lúc ${dt(paidAt(st, x))}` : 'Tick khi đã nhận tiền phạt của lần này'}
                                          aria-label={`Đã nộp phạt: ${p.name}, ${period(x)}`}
                                        />
                                      ) : paidAt(st, x) ? 'Đã nộp' : 'Chưa nộp'}
                                    </td>
                                  </tr>
                                );
                              })}
                            </tbody>
                          </table>
                        </td>
                      </tr>
                    )}
                  </React.Fragment>
                );
              })}
              {!rows.length && (
                <tr>
                  <td colSpan={10} className={`${erp.td} py-8 text-center text-slate-500`}>{all.length ? 'Không có dòng phù hợp.' : `Không có lần muộn nào trong tháng ${fmtMonth(month)}.`}</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
        <TablePager {...pg} className="border-t border-slate-200" />
      </Panel>

      {viewRow && (
        <AttModal title={`Chi tiết báo cáo tuân thủ · ${personOf(viewRow.who).name} · ${fmtMonth(month)}`} icon={TimerOff} width="max-w-4xl" onClose={() => setViewWho(null)} footer={<Btn onClick={() => setViewWho(null)}>Đóng</Btn>}>
          <div className="max-h-[65vh] overflow-y-auto space-y-4" data-testid="od-view">
            {(['submit', 'approve'] as LateKind[]).map((k) => {
              const xs = viewRow.list.filter((x) => x.kind === k);
              if (!xs.length) return null;
              const live = xs.filter((x) => !isRemoved(st, x.id));
              return (
                <div key={k} data-testid={`od-view-${k}`}>
                  <p className="mb-1.5 flex flex-wrap items-center gap-2">
                    <Tag cls={KIND[k].cls}>{KIND[k].label}</Tag>
                    <b className="text-slate-800">{live.length} {k === 'submit' ? 'ngày' : 'lần'}</b>
                  </p>
                  <div className="overflow-x-auto">
                    <table className={erp.table}>
                      <thead>
                        <tr>
                          {(k === 'submit' ? ['Ngày công', 'Dự án', 'Hạn submit', 'Lúc submit'] : ['Tuần', 'Nhân viên', 'Dự án', 'Hạn duyệt', 'Lúc PM xử lý']).map((h) => (
                            <th key={h} className={`${erp.th} text-left`}>{h}</th>
                          ))}
                          <th className={`${erp.th} text-right`}>Số ngày muộn</th>
                        </tr>
                      </thead>
                      <tbody>
                        {xs.map((x) => {
                          const gone = isRemoved(st, x.id), cut = gone ? 'line-through text-slate-400' : '';
                          return (
                            <tr key={x.id}>
                              <td className={`${erp.td} whitespace-nowrap ${cut}`}>{period(x)}</td>
                              {k === 'approve' && <td className={`${erp.td} whitespace-nowrap ${cut}`}>{personOf(x.user).name}</td>}
                              <td className={`${erp.td} ${erp.code} ${cut}`}>{x.projects.join(', ') || <span className="font-sans text-slate-500">Không log giờ</span>}</td>
                              <td className={`${erp.td} whitespace-nowrap ${cut}`}>24h {dmy(x.deadline)}{x.why && <span className="block text-[10.5px] text-slate-500">{x.why}</span>}</td>
                              <td className={`${erp.td} whitespace-nowrap ${cut || (x.doneAt ? '' : 'text-rose-600')}`}>{doneText(x)}</td>
                              <td className={`${erp.td} ${erp.num} whitespace-nowrap ${cut || 'font-semibold'}`}>
                                {daysLate(x)} ngày
                                {gone ? <span className="block text-[10.5px] font-normal">đã xoá, không tính</span> : !x.doneAt && <span className="block text-[10.5px] font-normal text-rose-600">tính đến hôm nay</span>}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>
              );
            })}
            <p className="text-[11px] text-slate-500">Số ngày muộn tính từ sau hạn đến ngày submit / PM xử lý, gồm cả T7, CN. Tiền phạt tính theo số lần, không theo số ngày muộn.</p>
          </div>
        </AttModal>
      )}

      {histRow && (
        <AttModal title={`Lịch sử nộp phạt · ${personOf(histRow.who).name} · ${fmtMonth(month)}`} icon={History} width="max-w-3xl" onClose={() => setHistWho(null)} footer={<Btn onClick={() => setHistWho(null)}>Đóng</Btn>}>
          <div className="max-h-[65vh] overflow-y-auto space-y-2.5" data-testid="od-hist">
            <p className="flex flex-wrap items-center gap-2">
              <span className="text-slate-600">Hiện tại:</span>
              {histRow.live.length ? (
                <>
                  <Tag cls={isPaid(histRow) ? 'bg-emerald-50 text-emerald-700 border-emerald-300' : 'bg-rose-50 text-rose-700 border-rose-300'}>{paidText(histRow)}</Tag>
                  <span className="text-slate-600">{money(histRow.paidN * FINE)} / {money(histRow.money)}</span>
                </>
              ) : (
                <span className="text-slate-600">không còn lần muộn nào phải nộp</span>
              )}
            </p>
            <div className="overflow-x-auto">
              <table className={erp.table}>
                <thead>
                  <tr>
                    {['Thời điểm', 'Người thao tác', 'Thao tác', 'Áp dụng cho'].map((h) => (
                      <th key={h} className={`${erp.th} text-left`}>{h}</th>
                    ))}
                    <th className={`${erp.th} text-right`}>Số tiền</th>
                  </tr>
                </thead>
                <tbody>
                  {payLogs.map((h, i) => (
                    <tr key={payLogs.length - i}>
                      <td className={`${erp.td} whitespace-nowrap`}>{dt(h.at)}</td>
                      <td className={`${erp.td} whitespace-nowrap`}>{h.by}</td>
                      <td className={`${erp.td} whitespace-nowrap`}>
                        <Tag cls={h.act === 'nộp' ? 'bg-emerald-50 text-emerald-700 border-emerald-300' : 'bg-rose-50 text-rose-700 border-rose-300'}>{h.act === 'nộp' ? 'Đánh dấu đã nộp' : 'Bỏ đánh dấu'}</Tag>
                      </td>
                      <td className={erp.td}>
                        <b>{h.items.length} lần</b>
                        {h.items.map((x) => (
                          <span key={x.id} className="block text-[11.5px] text-slate-600">{KIND[x.kind].label} {period(x)}{x.kind === 'approve' && ` · ${personOf(x.user).name}`}</span>
                        ))}
                      </td>
                      <td className={`${erp.td} ${erp.num} whitespace-nowrap`}>{money(h.items.length * FINE)}</td>
                    </tr>
                  ))}
                  {!payLogs.length && (
                    <tr>
                      <td colSpan={5} className={`${erp.td} py-6 text-center text-slate-500`}>
                        {histRow.paidN ? `Đã đánh dấu nộp lúc ${dt(histRow.live.map((x) => paidAt(st, x)).filter(Boolean).sort().pop()!)}, trước khi có lịch sử nên không rõ người thao tác.` : 'Chưa có lần bấm Đã nộp phạt nào.'}
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </AttModal>
      )}

      {ask && (
        <AttModal
          title={removed ? 'Khôi phục lần muộn' : 'Xoá lần muộn'}
          icon={removed ? RotateCcw : Trash2}
          onClose={() => setAsk(null)}
          footer={
            <>
              <Btn onClick={() => setAsk(null)}>Huỷ</Btn>
              <Btn variant="primary" onClick={submitAsk} data-testid="od-ask-ok">{removed ? 'Khôi phục' : 'Xoá'}</Btn>
            </>
          }
        >
          <p><b>{personOf(ask.who).name}</b> · {KIND[ask.kind].label} · {period(ask)}</p>
          <label className="block">
            <span className="block mb-1 text-slate-600">Lý do <span className="text-rose-600">*</span></span>
            <input value={reason} onChange={(e) => setReason(e.target.value)} className={erp.inputFull} autoFocus data-testid="od-reason" />
          </label>
        </AttModal>
      )}
    </>
  );
};
