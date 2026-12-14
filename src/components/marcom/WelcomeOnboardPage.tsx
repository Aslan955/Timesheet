/**
 * MarCom · Welcome Onboard (yêu cầu 2.1 + trạng thái mail 2.3).
 *  - Đợt Welcome = thứ 3 hằng tuần. Đợt thứ 3 ngày T gồm nhân sự có ngày onboard thực tế từ thứ 4 tuần trước → hết thứ 3 (T).
 *    VD: onboard thứ 3 → đợt tuần này; onboard thứ 4 → tự chuyển sang đợt thứ 3 tuần sau.
 *  - Màn chỉ ĐỌC dữ liệu từ Employee (ngày onboard, trạng thái) để xếp đợt — không sửa ở đây.
 *  - Xếp đợt theo NGÀY ONBOARD: hoãn = HCNS đổi sang ngày mới trên Employee → tự xếp lại đợt.
 *  - Cancel Onboard: trạng thái Employee chuyển 'Cancel Onboard' → không vào đợt Welcome nào, không gửi mail Welcome;
 *    vẫn liệt kê riêng ở khung "Cancel Onboard" của đợt dự kiến để MarCom biết. Mọi thay đổi ghi vào nhật ký.
 *  - Hạn chốt gửi MarCom (đề xuất): 17:00 thứ 2 trước đợt; sau hạn vẫn cập nhật, thay đổi được đánh dấu.
 *  - Mail Welcome gửi đúng NGÀY ONBOARD lúc 10:00 (độc lập với đợt Welcome). Cột trạng thái mail luôn hiện (Q&A #33, #42):
 *    chỉ "Đã gửi" khi có log Thành công; ngày đã qua mà không có log → "Không gửi"; job chưa deploy → "Chưa kích hoạt".
 *  - Khung Cancel gồm cả người nghỉ việc / rút trước ngày onboard (Q&A #34).
 * Giao diện: khung ERP (src/components/erp/Erp.tsx) như màn Báo cáo hiệu quả dự án.
 */
import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as XLSX from 'xlsx';
import { UserX, AlertTriangle, ArrowRight, CalendarDays, ChevronDown, ChevronLeft, ChevronRight, Download, FileSpreadsheet, History, RefreshCw, Table2, UserMinus } from 'lucide-react';
import { useMarcom } from '../../marcom/MarcomContext';
import { Avatar, FilterBar, FilterCell, TAG, iconBtn, useToast } from '../../marcom/MarcomUi';
import { useMarcomLang } from '../../marcom/i18n';
import { Btn, ErpPage, ErpTitleBar, KpiBox, Panel, Tag, erp } from '../erp/Erp';
import {
  BatchPhase, DIVISIONS, MarcomEmployee, addDays, batchDeadline, batchPhase, batchTuesdayOf, batchWindow, downloadPhoto,
  NOTE_NO_EMAIL, WELCOME_JOB_LIVE, fmtDate, fmtDateTime, fmtDayMonth, fmtTime, fromKey, inWelcomeBatch, isWithdrawnNewHire, isPastTimeToday, startOfDay, toKey, welcomeBatchMembers,
} from '../../marcom/marcomData';

import { PagedRows } from '../erp/Paging';
const PHASE: Record<BatchPhase, { text: string; en: string; cls: string }> = {
  upcoming: { text: 'Chưa tới kỳ', en: 'Upcoming', cls: TAG.slate },
  collecting: { text: 'Đang cập nhật', en: 'Collecting', cls: TAG.blue },
  locked: { text: 'Đã chốt gửi MarCom', en: 'Locked for MarCom', cls: TAG.amber },
  done: { text: 'Đã Welcome', en: 'Welcomed', cls: TAG.green },
};

export const WelcomeOnboardPage: React.FC = () => {
  const { employees, logs, config, changes, refresh } = useMarcom();
  const { toast, toastNode } = useToast();
  const { tr, wdShort, wdLong, statusLabel, note } = useMarcomLang();
  const now = new Date();
  const today = startOfDay(now);
  const currentTue = batchTuesdayOf(today);
  const [tue, setTue] = useState(currentTue);
  const [division, setDivision] = useState('all');

  const goto = (t: Date) => {
    setTue(t);
  };

  const { from, to } = batchWindow(tue);
  const deadline = batchDeadline(tue);
  const nextTue = addDays(tue, 7);

  const newHires = useMemo(() => employees.filter((e) => e.isNewHire), [employees]);
  const batchOf = (e: MarcomEmployee) => batchTuesdayOf(e.onboardDate).getTime();

  const batchAll = useMemo(
    () => welcomeBatchMembers(newHires, tue),
    [newHires, tue],
  );
  const rows = batchAll
    .filter((e) => division === 'all' || e.division === division);
  const nextBatch = newHires.filter((e) => inWelcomeBatch(e) && batchOf(e) === nextTue.getTime());
  /** Cancel Onboard / nghỉ việc trước onboard có ngày dự kiến rơi vào kỳ của đợt đang xem — không tính vào đợt. */
  const cancelled = newHires.filter((e) => isWithdrawnNewHire(e) && batchOf(e) === tue.getTime());
  const lockedChanges = changes.filter((c) => {
    const touches = batchTuesdayOf(c.from).getTime() === tue.getTime() || batchTuesdayOf(c.to).getTime() === tue.getTime();
    return touches && new Date(c.at) >= deadline;
  });

  const countOfBatch = (t: Date) => newHires.filter((e) => inWelcomeBatch(e) && batchOf(e) === t.getTime()).length;

  const mailStatus = (e: MarcomEmployee) => {
    if (!WELCOME_JOB_LIVE) return <Tag cls={TAG.slate}>{tr('Chưa kích hoạt', 'Not activated')}</Tag>;
    const d = fromKey(e.onboardDate);
    // log mới nhất (gửi lại đứng trước), bỏ gửi thử
    const log = logs.find((l) => l.kind === 'welcome' && l.employeeId === e.id && l.status !== 'test');
    if (log?.status === 'sent') return <Tag cls={TAG.green}>{tr('Đã gửi', 'Sent')} {fmtDayMonth(new Date(log.sentAt))} {fmtTime(log.sentAt)}</Tag>;
    if (log?.status === 'failed') return <Tag cls={TAG.rose}>{log.note === NOTE_NO_EMAIL ? tr('Thiếu email', 'No email') : tr('Gửi lỗi', 'Failed')}</Tag>;
    const isToday = d.getTime() === today.getTime();
    if (d < today || (isToday && isPastTimeToday(config.welcome.sendTime))) return <Tag cls={TAG.slate}>{tr('Không gửi', 'Not sent')}</Tag>;
    if (!config.welcome.enabled) return <Tag cls={TAG.slate}>{tr('Tắt tự động', 'Auto-send off')}</Tag>;
    return <Tag cls={isToday ? TAG.amber : TAG.blue}>{isToday ? `${tr('Chờ gửi', 'Pending')} ${config.welcome.sendTime}` : `${tr('Lên lịch', 'Scheduled')} ${fmtDayMonth(d)} ${config.welcome.sendTime}`}</Tag>;
  };

  const exportExcel = () => {
    const data = batchAll.map((e, i) => ({
      [tr('STT', 'No.')]: i + 1,
      [tr('Họ và tên', 'Full name')]: e.name,
      [tr('Mã NV', 'Employee ID')]: e.code,
      [tr('Vị trí', 'Position')]: e.position,
      [tr('Division (Khối)', 'Division')]: e.division,
      [tr('Ngày onboard', 'Onboard date')]: fmtDate(e.onboardDate),
      [tr('Thứ', 'Weekday')]: wdLong[fromKey(e.onboardDate).getDay()],
      [tr('Email nội bộ', 'Internal email')]: e.email,
      [tr('Có ảnh', 'Has photo')]: e.photoUrl ? tr('Có', 'Yes') : tr('Chưa có', 'No'),
    }));
    const ws = XLSX.utils.json_to_sheet(data);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, `Welcome ${fmtDayMonth(tue).replace('/', '-')}`);
    XLSX.writeFile(wb, `WelcomeOnboard_${toKey(tue)}.xlsx`);
    toast(tr(`Đã xuất ${batchAll.length} nhân sự đợt Welcome ${fmtDate(tue)}`, `Exported ${batchAll.length} employees of Welcome batch ${fmtDate(tue)}`));
  };

  return (
    <ErpPage>
      {toastNode}
      <ErpTitleBar
        crumbs={['MarCom', 'Welcome Onboard']} /* đồng bộ code iMIS 05/11 — menu cấp 1 MarCom */
        title="Welcome Onboard"
        actions={
          <>
            {/* đồng bộ code iMIS 05/11 — không có nút VI | EN riêng */}
            <Btn icon={RefreshCw} onClick={refresh} title={tr('Dữ liệu đọc trực tiếp từ hồ sơ Employee', 'Data is read directly from Employee profiles')}>
              {tr('Làm mới', 'Refresh')}
            </Btn>
            <Btn variant="success" icon={FileSpreadsheet} onClick={exportExcel} disabled={batchAll.length === 0}>
              {tr('Xuất Excel', 'Export Excel')}
            </Btn>
          </>
        }
      />

      {/* ===== Chọn đợt Welcome ===== */}
      <Panel
        title={tr('Đợt Welcome', 'Welcome batch')}
        icon={CalendarDays}
      >
        <div className="flex flex-col gap-3">
          <FilterBar
            right={
              division !== 'all' && (
                <Btn
                  className="h-7"
                  onClick={() => {
                    setDivision('all');
                  }}
                >
                  {tr('Bỏ lọc', 'Clear filter')}
                </Btn>
              )
            }
          >
            <FilterCell label={tr('Đợt', 'Batch')}>
              <WeekPicker value={tue} current={currentTue} onChange={goto} countOf={countOfBatch} />
            </FilterCell>
            {tue.getTime() !== currentTue.getTime() && (
              <Btn className="h-7" onClick={() => goto(currentTue)}>
                {tr('Đợt tuần này', 'This week')}
              </Btn>
            )}
            <FilterCell label={tr('Division (Khối)', 'Division')}>
              <select value={division} onChange={(e) => setDivision(e.target.value)} className={`${erp.input} w-44`}>
                <option value="all">{tr('Tất cả', 'All')}</option>
                {DIVISIONS.map((d) => (
                  <option key={d}>{d}</option>
                ))}
              </select>
            </FilterCell>
          </FilterBar>

          <div className="flex flex-wrap items-center gap-x-1.5 gap-y-1 text-[12px] text-slate-600">
            {tr(
              <>
                Đợt <b className="text-[#1e3a5f]">thứ 3 {fmtDate(tue)}</b> gồm nhân sự onboard từ <b>T4 {fmtDayMonth(from)}</b> đến hết <b>T3 {fmtDayMonth(to)}</b>.
              </>,
              <>
                The <b className="text-[#1e3a5f]">Tuesday {fmtDate(tue)}</b> batch includes employees onboarding from <b>Wed {fmtDayMonth(from)}</b> through <b>Tue {fmtDayMonth(to)}</b>.
              </>,
            )}
            <span>
              {tr(
                `Onboard từ T4 ${fmtDayMonth(addDays(tue, 1))} trở đi chuyển sang đợt ${fmtDayMonth(nextTue)} (${nextBatch.length} nhân sự)`,
                `Onboarding from Wed ${fmtDayMonth(addDays(tue, 1))} onwards moves to the ${fmtDayMonth(nextTue)} batch (${nextBatch.length} employees)`,
              )}
            </span>
            <button type="button" onClick={() => goto(nextTue)} className="text-[#1f5fa8] font-semibold hover:underline cursor-pointer">
              {tr('Xem đợt sau →', 'View next batch →')}
            </button>
          </div>
        </div>
      </Panel>

      <div className="grid grid-cols-2 xl:grid-cols-4 gap-3">
        <KpiBox label={tr('Trong đợt', 'In batch')} value={batchAll.length} sub={tr(`Đợt thứ 3 ${fmtDate(tue)}`, `Tuesday batch ${fmtDate(tue)}`)} />
        <KpiBox
          label={tr('Thiếu ảnh trên Employee', 'Missing Employee photo')}
          value={batchAll.filter((e) => !e.photoUrl).length}
          tone={batchAll.some((e) => !e.photoUrl) ? 'bad' : 'good'}
          sub={tr('Cần HCNS bổ sung ảnh', 'HR needs to add photos')}
        />
        <KpiBox label={tr('Chuyển sang đợt sau', 'Moved to next batch')} value={nextBatch.length} sub={tr(`Đợt ${fmtDate(nextTue)}`, `Batch ${fmtDate(nextTue)}`)} />
        <KpiBox label="Cancel Onboard" value={cancelled.length} tone={cancelled.length ? 'bad' : 'neutral'} sub={tr('Không vào đợt Welcome nào', 'Excluded from all Welcome batches')} />
      </div>

      {lockedChanges.length > 0 && (
        <div className="flex items-start gap-2 px-3 py-2 bg-amber-50 border border-amber-300 rounded-[4px] text-[12px] text-amber-800">
          <AlertTriangle size={14} className="shrink-0 mt-px" />
          {tr(
            <>
              Có <b>{lockedChanges.length}</b> thay đổi sau hạn chốt 17:00 T2 {fmtDayMonth(deadline)} — danh sách đã tự cập nhật, MarCom kiểm tra lại nội dung Welcome.
            </>,
            <>
              <b>{lockedChanges.length}</b> change(s) after the cut-off 17:00 Mon {fmtDayMonth(deadline)} — the list has been updated automatically, MarCom please re-check the Welcome content.
            </>,
          )}
        </div>
      )}

      <Panel
        title={tr('Danh sách Welcome', 'Welcome list')}
        icon={Table2}
        noPad
        actions={<span className="text-[12px] text-slate-600">{rows.length} / {batchAll.length} {tr('nhân sự', 'employees')}</span>}
        footer={tr(
          `Ảnh lấy từ hồ sơ Employee · Mail Welcome gửi ${config.welcome.sendTime} đúng ngày onboard (độc lập với đợt) · Ngày onboard / trạng thái do HCNS cập nhật trên Employee`,
          `Photos come from Employee profiles · Welcome mail is sent at ${config.welcome.sendTime} on the onboard date (independent of the batch) · Onboard date / status are maintained by HR on Employee`,
        )}
      >
        <div className="overflow-x-auto">
          <table className={erp.table}>
            <thead>
              <tr>
                <th className={`${erp.th} text-left`}>{tr('Họ và tên', 'Full name')}</th>
                <th className={`${erp.th} text-left`}>{tr('Mã NV', 'Employee ID')}</th>
                <th className={`${erp.th} text-left`}>{tr('Division (Khối)', 'Division')}</th>
                <th className={`${erp.th} text-left`}>{tr('Vị trí', 'Position')}</th>
                <th className={`${erp.th} text-center`}>{tr('Ngày onboard', 'Onboard date')}</th>
                <th className={`${erp.th} text-left`}>{tr('Email nội bộ', 'Internal email')}</th>
                <th className={`${erp.th} text-left`}>Mail Welcome</th>
                <th className={`${erp.th} w-[60px] text-center`}>{tr('Ảnh', 'Photo')}</th>
              </tr>
            </thead>
            <tbody>
              {rows.length === 0 && (
                <tr>
                  <td colSpan={8} className={`${erp.td} py-10 text-center text-slate-400`}>
                    {tr('Không có nhân sự phù hợp.', 'No matching employees.')}
                  </td>
                </tr>
              )}
              <PagedRows rows={rows} render={(e) => {
                const d = fromKey(e.onboardDate);
                const changed = changes.find((c) => c.employeeId === e.id);
                return (
                  <tr key={e.id} className={erp.tr}>
                    <td className={erp.td}>
                      <div className="flex items-center gap-2">
                        <Avatar e={e} size={26} />
                        <span className="font-semibold text-slate-800">{e.name}</span>
                      </div>
                    </td>
                    <td className={`${erp.td} ${erp.code}`}>{e.code}</td>
                    <td className={erp.td}>{e.division}</td>
                    <td className={erp.td}>{e.position}</td>
                    <td className={`${erp.td} text-center whitespace-nowrap`}>
                      {wdShort[d.getDay()]}, {fmtDate(d)}
                      {changed && (
                        <span className="ml-1">
                          <Tag cls={TAG.amber}>{tr('đã đổi', 'changed')}</Tag>
                        </span>
                      )}
                    </td>
                    <td className={erp.td}>{e.email || <Tag cls={TAG.amber}>{tr('Chưa có email', 'No email')}</Tag>}</td>
                    <td className={erp.td}>{mailStatus(e)}</td>
                    <td className={`${erp.td} text-center whitespace-nowrap`}>
                      <button type="button" className={iconBtn} disabled={!e.photoUrl} onClick={() => downloadPhoto(e)} title={e.photoUrl ? tr('Tải ảnh (từ hồ sơ Employee)', 'Download photo (from Employee profile)') : tr('Hồ sơ Employee chưa có ảnh', 'Employee profile has no photo')}>
                        <Download size={14} />
                      </button>
                    </td>
                  </tr>
                );
              }} />
            </tbody>
          </table>
        </div>
      </Panel>

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-3 items-start">
        <div className="space-y-3 min-w-0">
        <Panel
          title={tr('Cancel Onboard / nghỉ trước onboard · không vào đợt Welcome', 'Cancel Onboard / resigned before onboard · excluded from Welcome')}
          icon={UserX}
          noPad
          footer={tr(
            'Trạng thái Employee = Cancel Onboard hoặc nghỉ việc trước ngày onboard → không xếp vào đợt Welcome nào và không gửi mail Welcome',
            'Employee status = Cancel Onboard or resigned before the onboard date → not assigned to any Welcome batch and no Welcome mail is sent',
          )}
        >
          <table className={erp.table}>
            <thead>
              <tr>
                <th className={`${erp.th} text-left`}>{tr('Họ và tên', 'Full name')}</th>
                <th className={`${erp.th} text-left`}>{tr('Division (Khối)', 'Division')}</th>
                <th className={`${erp.th} text-center`}>{tr('Ngày onboard dự kiến', 'Expected onboard date')}</th>
                <th className={`${erp.th} text-left`}>{tr('Trạng thái Employee', 'Employee status')}</th>
                <th className={`${erp.th} text-left`}>{tr('Lý do', 'Reason')}</th>
              </tr>
            </thead>
            <tbody>
              {cancelled.length === 0 && (
                <tr>
                  <td colSpan={5} className={`${erp.td} py-6 text-center text-slate-400`}>
                    {tr('Không có.', 'None.')}
                  </td>
                </tr>
              )}
              <PagedRows rows={cancelled} render={(e) => (
                <tr key={e.id} className={erp.tr}>
                  <td className={erp.td}>
                    <span className="font-semibold text-slate-500 line-through decoration-slate-300">{e.name}</span>
                    <div className={`text-[11px] ${erp.code}`}>{e.code}</div>
                  </td>
                  <td className={erp.td}>{e.division}</td>
                  <td className={`${erp.td} text-center whitespace-nowrap`}>
                    {wdShort[fromKey(e.onboardDate).getDay()]}, {fmtDayMonth(e.onboardDate)}
                  </td>
                  <td className={erp.td}>
                    <Tag cls={TAG.rose}>{statusLabel(e.status)}</Tag>
                  </td>
                  <td className={`${erp.td} text-slate-600`}>{note(e.cancelReason) ?? '—'}</td>
                </tr>
              )} />
            </tbody>
          </table>
        </Panel>

        <Panel title={tr(`Chuyển sang đợt sau · ${fmtDate(nextTue)}`, `Moved to next batch · ${fmtDate(nextTue)}`)} icon={UserMinus} noPad>
          <table className={erp.table}>
            <thead>
              <tr>
                <th className={`${erp.th} text-left`}>{tr('Họ và tên', 'Full name')}</th>
                <th className={`${erp.th} text-center`}>{tr('Ngày onboard', 'Onboard date')}</th>
                <th className={`${erp.th} text-left`}>{tr('Lý do', 'Reason')}</th>
              </tr>
            </thead>
            <tbody>
              {nextBatch.length === 0 && (
                <tr>
                  <td colSpan={3} className={`${erp.td} py-6 text-center text-slate-400`}>
                    {tr('Không có.', 'None.')}
                  </td>
                </tr>
              )}
              <PagedRows rows={nextBatch} render={(e) => (
                <tr key={e.id} className={erp.tr}>
                  <td className={`${erp.td} font-semibold`}>{e.name}</td>
                  <td className={`${erp.td} text-center`}>
                    {wdShort[fromKey(e.onboardDate).getDay()]}, {fmtDayMonth(e.onboardDate)}
                  </td>
                  <td className={erp.td}>
                    <Tag cls={TAG.violet}>{tr(`Onboard sau T3 ${fmtDayMonth(tue)}`, `Onboard after Tue ${fmtDayMonth(tue)}`)}</Tag>
                  </td>
                </tr>
              )} />
            </tbody>
          </table>
        </Panel>
        </div>

        <Panel
          title={tr('Lịch sử thay đổi onboard (từ Employee)', 'Onboard change history (from Employee)')}
          icon={History}
          noPad
          footer={tr(
            'HCNS đổi ngày onboard / chuyển Cancel Onboard trên Employee → danh sách Welcome tự xếp lại đợt',
            'HR changes the onboard date / sets Cancel Onboard on Employee → the Welcome list re-assigns batches automatically',
          )}
        >
          <table className={erp.table}>
            <thead>
              <tr>
                <th className={`${erp.th} text-left`}>{tr('Thời gian', 'Time')}</th>
                <th className={`${erp.th} text-left`}>{tr('Nhân sự', 'Employee')}</th>
                <th className={`${erp.th} text-left`}>{tr('Thay đổi', 'Change')}</th>
                <th className={`${erp.th} text-left`}>{tr('Lý do', 'Reason')}</th>
              </tr>
            </thead>
            <tbody>
              {changes.length === 0 && (
                <tr>
                  <td colSpan={4} className={`${erp.td} py-6 text-center text-slate-400`}>
                    {tr('Chưa có thay đổi từ Employee.', 'No changes from Employee yet.')}
                  </td>
                </tr>
              )}
              <PagedRows rows={changes} render={(c) => {
                const fromTue = batchTuesdayOf(c.from);
                const toTue = c.to ? batchTuesdayOf(c.to) : null;
                return (
                  <tr key={c.id} className={erp.tr}>
                    <td className={`${erp.td} whitespace-nowrap`}>{fmtDateTime(c.at)}</td>
                    <td className={`${erp.td} font-semibold`}>{c.employeeName}</td>
                    <td className={erp.td}>
                      {toTue ? (
                        <>
                          {fmtDayMonth(c.from)} → {fmtDayMonth(c.to)}
                          <div className="text-[11px] text-slate-500">{fromTue.getTime() === toTue.getTime()
                              ? tr(`Giữ đợt ${fmtDayMonth(toTue)}`, `Stays in batch ${fmtDayMonth(toTue)}`)
                              : tr(`Chuyển đợt ${fmtDayMonth(fromTue)} → ${fmtDayMonth(toTue)}`, `Moved batch ${fmtDayMonth(fromTue)} → ${fmtDayMonth(toTue)}`)}</div>
                        </>
                      ) : (
                        <>
                          {tr('Trạng thái', 'Status')} → <Tag cls={TAG.rose}>{statusLabel('Cancel Onboard')}</Tag>
                          <div className="text-[11px] text-slate-500">{tr('Loại khỏi đợt', 'Removed from batch')} {fmtDayMonth(fromTue)}</div>
                        </>
                      )}
                    </td>
                    <td className={erp.td}>
                      {note(c.reason)}
                      <div className="text-[11px] text-slate-500">{c.by}</div>
                    </td>
                  </tr>
                );
              }} />
            </tbody>
          </table>
        </Panel>
      </div>

    </ErpPage>
  );
};

// ---------------------------------------------------------------------------
// Chọn đợt: ‹ [Thứ 3, dd/MM/yyyy ▾] › — bảng xổ xuống liệt kê các đợt quanh tuần hiện tại kèm số nhân sự.
// ---------------------------------------------------------------------------
const WeekPicker: React.FC<{ value: Date; current: Date; onChange: (t: Date) => void; countOf: (t: Date) => number }> = ({ value, current, onChange, countOf }) => {
  const [open, setOpen] = useState(false);
  const { tr, wdShort, wdLong } = useMarcomLang();
  const ref = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && setOpen(false);
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, [open]);

  const options = Array.from({ length: 11 }, (_, i) => addDays(current, (i - 6) * 7)); // 6 đợt trước → 4 đợt sau
  const w = batchWindow(value);

  return (
    <span ref={ref} className="relative inline-flex items-center border border-slate-300 rounded-[3px] bg-white h-7">
      <button type="button" onClick={() => onChange(addDays(value, -7))} className="w-7 h-full flex items-center justify-center text-slate-500 hover:bg-slate-100 border-r border-slate-300 cursor-pointer" title={tr('Đợt trước', 'Previous batch')}>
        <ChevronLeft size={14} />
      </button>
      <button type="button" onClick={() => setOpen((v) => !v)} className="h-full px-2.5 flex items-center gap-2 text-[12px] hover:bg-slate-50 cursor-pointer">
        <span className="font-bold text-[#1e3a5f]">{wdLong[2]}, {fmtDate(value)}</span>
        <span className="text-slate-400">
          ({fmtDayMonth(w.from)} – {fmtDayMonth(w.to)})
        </span>
        <ChevronDown size={13} className="text-slate-400" />
      </button>
      <button type="button" onClick={() => onChange(addDays(value, 7))} className="w-7 h-full flex items-center justify-center text-slate-500 hover:bg-slate-100 border-l border-slate-300 cursor-pointer" title={tr('Đợt sau', 'Next batch')}>
        <ChevronRight size={14} />
      </button>

      {open && (
        <div className="absolute z-30 top-[calc(100%+4px)] left-0 w-[340px] bg-white border border-slate-300 rounded-[4px] shadow-lg overflow-hidden">
          <div className="px-3 py-1.5 bg-[#e8edf4] border-b border-slate-300 text-[11px] font-semibold text-[#1e3a5f]">{tr('Chọn đợt Welcome', 'Select Welcome batch')}</div>
          <div className="max-h-[300px] overflow-y-auto">
            {options.map((t) => {
              const win = batchWindow(t);
              const n = countOf(t);
              const isCur = t.getTime() === current.getTime();
              const isSel = t.getTime() === value.getTime();
              const ph = batchPhase(t);
              return (
                <button
                  key={t.toISOString()}
                  type="button"
                  onClick={() => {
                    onChange(t);
                    setOpen(false);
                  }}
                  className={`w-full grid grid-cols-[1fr_auto_auto] items-center gap-2 px-3 py-1.5 text-left text-[12px] border-b border-slate-100 last:border-b-0 cursor-pointer ${
                    isSel ? 'bg-[#eaf2fc]' : 'hover:bg-slate-50'
                  }`}
                >
                  <span>
                    <span className={`font-semibold ${isSel ? 'text-[#1f5fa8]' : 'text-slate-800'}`}>{wdShort[2]} {fmtDate(t)}</span>
                    <span className="text-slate-400">
                      {' '}
                      · {fmtDayMonth(win.from)} – {fmtDayMonth(win.to)}
                    </span>
                    {isCur && (
                      <span className="ml-1.5">
                        <Tag cls={TAG.blue}>{tr('Tuần này', 'This week')}</Tag>
                      </span>
                    )}
                  </span>
                  <span className="tabular-nums font-semibold text-slate-700">{n} {tr('NS', 'emp.')}</span>
                  <Tag cls={PHASE[ph].cls}>{tr(PHASE[ph].text, PHASE[ph].en)}</Tag>
                </button>
              );
            })}
          </div>
        </div>
      )}
    </span>
  );
};
