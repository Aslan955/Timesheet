/**
 * Timesheet V3 › Tổng quan nhân sự › khung "Việc duyệt của tôi" — chỉ vai trò PM (người dùng chốt 27/12/2026).
 *  - Timesheet đang chờ chính PM duyệt, gộp theo tuần: quá hạn / chưa đến hạn / không tính hạn. Tính trên mọi kỳ, không theo kỳ đang xem.
 *  - Số lần duyệt muộn và tiền phạt của PM trong tháng đang xem (cùng số với Report muộn).
 *  Chỉ xem: duyệt / từ chối làm trên Nexus.
 */
import React, { useMemo, useState } from 'react';
import { ClipboardCheck } from 'lucide-react';
import { AttModal } from '../AttendanceLateReport';
import { fmtMonth } from '../../business/attendanceClosingStore';
import { isRemoved, paidAt, useFines } from '../../business/lateFineStore';
import { Btn, Panel, Tag, erp } from '../erp/Erp';
import { FINE, PendingWeek, TsLeave, TsWorklog, daysBetween, dmy, lateItems, monthRange, nowLocal, pendingApprovals, personOf } from './tsV3Data';

const dm = (iso: string) => dmy(iso).slice(0, 5);
const week = (x: { from: string; to: string }) => (x.from === x.to ? dmy(x.from) : `${dm(x.from)} – ${dmy(x.to)}`);
const KIND: Record<PendingWeek['kind'], { label: string; cls: string }> = {
  over: { label: 'Quá hạn duyệt', cls: 'bg-rose-50 text-rose-700 border-rose-300' },
  soon: { label: 'Chưa đến hạn', cls: 'bg-sky-50 text-sky-700 border-sky-300' },
  free: { label: 'Không tính hạn', cls: 'bg-slate-50 text-slate-600 border-slate-300' },
};

export const PmApprovals: React.FC<{ pm: string; logs: TsWorklog[]; leaves: TsLeave[]; month: string; today: string; onPick: (x: PendingWeek, label: string) => void }> = ({ pm, logs, leaves, month, today, onPick }) => {
  const st = useFines();
  const [open, setOpen] = useState(false);
  const list = useMemo(() => pendingApprovals(logs, leaves, pm, nowLocal()), [logs, leaves, pm]);
  const late = useMemo(() => {
    const { start, end } = monthRange(`${month}-01`);
    return lateItems(logs, leaves, daysBetween(start, end), nowLocal()).filter((x) => x.kind === 'approve' && x.who === pm).sort((a, b) => a.from.localeCompare(b.from));
  }, [logs, leaves, month, pm]);
  const over = new Set(list.filter((x) => x.kind === 'over').flatMap((x) => x.users)).size;
  const live = late.filter((x) => !isRemoved(st, x.id));
  const left = (d: string) => (d < today ? `Trễ ${daysBetween(d, today).length - 1} ngày` : d === today ? 'Hết hạn hôm nay' : `Còn ${daysBetween(today, d).length - 1} ngày`);
  return (
    <Panel
      collapsible
      title={
        <>
          Việc duyệt của tôi
          {/* Ẩn khung vẫn thấy còn việc quá hạn */}
          {over > 0 && <span className="ml-2 px-1.5 rounded-[3px] bg-rose-600 text-white text-[10.5px] font-bold leading-4 normal-case">{over} người quá hạn duyệt</span>}
        </>
      }
      icon={ClipboardCheck}
      noPad
      actions={
        <span className="flex items-center gap-2 text-[12px]" data-testid="pm-late">
          <span className="text-slate-600">Duyệt muộn công tháng {fmtMonth(month)}: <b className={live.length ? 'text-rose-600' : 'text-slate-800'}>{live.length} lần · {(live.length * FINE).toLocaleString('en-US')}đ</b></span>
          {late.length > 0 && <Btn className="!h-7 !px-2.5" onClick={() => setOpen(true)}>Xem chi tiết</Btn>}
        </span>
      }
      footer="Gồm mọi timesheet đang chờ bạn duyệt, không theo kỳ đang xem. Duyệt hoặc từ chối trên Nexus. Không tính hạn: nhân viên submit muộn hoặc submit lại sau khi bị từ chối, bạn duyệt lúc nào cũng không bị tính muộn."
    >
      <div className="overflow-x-auto">
        <table className={erp.table} data-testid="pm-approvals">
          <thead>
            <tr>{['Tình trạng', 'Tuần', 'Nhân sự chờ duyệt', 'Hạn duyệt', ''].map((h, i) => <th key={i} className={`${erp.th} text-left`}>{h}</th>)}</tr>
          </thead>
          <tbody>
            {list.map((x) => {
              const names = x.users.map((u) => personOf(u).name);
              return (
                <tr key={x.id} className={erp.tr}>
                  <td className={`${erp.td} whitespace-nowrap`}><Tag cls={KIND[x.kind].cls}>{KIND[x.kind].label}</Tag></td>
                  <td className={`${erp.td} whitespace-nowrap font-semibold`}>{week(x)}</td>
                  <td className={erp.td} title={names.join(', ')}><b>{names.length} người</b> <span className="text-slate-500">· {names.slice(0, 3).join(', ')}{names.length > 3 ? '…' : ''}</span></td>
                  <td className={`${erp.td} whitespace-nowrap`}>
                    {x.deadline ? <>24h {dmy(x.deadline)} <span className={x.kind === 'over' ? 'font-semibold text-rose-600' : 'text-slate-500'}>· {left(x.deadline)}</span></> : '—'}
                  </td>
                  <td className={`${erp.td} text-right whitespace-nowrap`}>
                    <button type="button" onClick={() => onPick(x, `${KIND[x.kind].label} · tuần ${week(x)}`)} className="font-semibold text-[#1f5fa8] hover:underline cursor-pointer">Lọc danh sách</button>
                  </td>
                </tr>
              );
            })}
            {!list.length && <tr><td colSpan={5} className={`${erp.td} py-3 text-center text-slate-500`}>Không có timesheet nào chờ bạn duyệt.</td></tr>}
          </tbody>
        </table>
      </div>
      {open && (
        <AttModal title={`Duyệt muộn của tôi · công tháng ${fmtMonth(month)}`} icon={ClipboardCheck} width="max-w-4xl" onClose={() => setOpen(false)} footer={<Btn onClick={() => setOpen(false)}>Đóng</Btn>}>
          <div className="max-h-[60vh] overflow-auto">
            <table className={erp.table} data-testid="pm-late-detail">
              <thead>
                <tr>{['Tuần', 'Nhân viên', 'Dự án', 'Hạn duyệt', 'Lúc xử lý', 'Tiền phạt'].map((h) => <th key={h} className={`${erp.th} text-left`}>{h}</th>)}</tr>
              </thead>
              <tbody>
                {late.map((x) => (
                  <tr key={x.id}>
                    <td className={`${erp.td} whitespace-nowrap`}>{week(x)}</td>
                    <td className={`${erp.td} whitespace-nowrap`}>{personOf(x.user).name}</td>
                    <td className={`${erp.td} ${erp.code}`}>{x.projects.join(', ')}</td>
                    <td className={`${erp.td} whitespace-nowrap`}>24h {dmy(x.deadline)}{x.why && <span className="block text-[11px] text-slate-500">{x.why}</span>}</td>
                    <td className={`${erp.td} whitespace-nowrap ${x.doneAt ? '' : 'text-rose-600'}`}>{x.doneAt ? `${x.doneAt.slice(11, 16)} ${dmy(x.doneAt.slice(0, 10))}` : 'Chưa xử lý'}</td>
                    <td className={`${erp.td} whitespace-nowrap`}>{isRemoved(st, x.id) ? <span className="text-slate-500">HCNS đã xoá</span> : `${FINE.toLocaleString('en-US')}đ · ${paidAt(st, x) ? 'Đã nộp' : 'Chưa nộp'}`}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </AttModal>
      )}
    </Panel>
  );
};
