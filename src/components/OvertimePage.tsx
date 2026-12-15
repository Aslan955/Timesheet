/**
 * OvertimeRequestPanel — khối "Đơn làm thêm giờ" (OT theo giờ + OT theo gói) nhúng trong Timekeeping › Quản lý Đơn từ — TO-BE theo CR-20261207-001 (bố cục giữ như màn đang chạy).
 *
 * Màn thật: menu Overtime → /TotalRequests?group=3 (OvertimeRequestComponent + OvertimeCruComponent). Nhãn cột, nút, thông báo giữ như màn thật.
 * Khối "Minh hoạ logic" cuối trang (OT vào lương, Quy tắc tính) KHÔNG có trên màn thật — thêm để nhìn thấy logic SalaryService / OvertimeCalculationHelper.
 * Danh sách + popup nằm ở ./overtime/OvertimeRequestList.tsx.
 */
import React, { useMemo, useState } from 'react';
import { Calculator, ChevronDown, ChevronRight, Lock, Unlock, Wallet } from 'lucide-react';
import { Panel, Tag, erp } from './erp/Erp';
import { ListTab } from './overtime/OvertimeRequestList';
import { Confirm, ConfirmState, StatusTag, ViewerBar, useToast } from './overtime/OtUi';
import { useOvertime } from '../overtime/OvertimeContext';
import {
  BUCKETS,
  BUCKET_LABEL,
  HOLIDAYS,
  HourlyRequest,
  MULTIPLIER,
  PackageRequest,
  ST,
  Split,
  dmy,
  emp,
  isWeekend,
  landingPeriod,
  money,
  num2,
  parseHhmm,
  payrollOt,
  splitOvertime,
  splitTotal,
  todayIso,
} from '../overtime/overtime';


import { PagedRows } from './erp/Paging';
export const SplitText: React.FC<{ split: Split }> = ({ split }) => {
  const parts = BUCKETS.filter((b) => split[b] > 0);
  if (!parts.length) return <span className="text-slate-400">Không có giờ nào được tính OT</span>;
  return (
    <span>
      {parts.map((b, i) => (
        <span key={b}>
          {i > 0 && ' · '}
          {BUCKET_LABEL[b]}: <b>{num2(split[b])} h</b> × {MULTIPLIER[b]}
        </span>
      ))}
    </span>
  );
};

// =====================================================================================================
// @an-giao-dien CHỈ-PROTOTYPE: Tab 2 — OT vào lương (SalaryService) — không có trên màn thật, chỉ để minh hoạ logic
// Tab 2 — OT vào lương (SalaryService) — không có trên màn thật
// =====================================================================================================
const PERIODS = ['2026-09', '2026-10', '2026-11', '2026-12', '2027-01'];
const periodLabel = (p: string) => `${p.slice(5)}/${p.slice(0, 4)}`;

const PayrollTab: React.FC = () => {
  const { requests, locked, toggleLock } = useOvertime();
  const [period, setPeriod] = useState(todayIso().slice(0, 7));
  const [open, setOpen] = useState<string | null>(null);
  const data = useMemo(() => payrollOt(period, requests), [period, requests]);
  const waiting = requests.filter((r) => r.hrStatusId !== ST.APPROVED && r.statusId !== ST.DRAFT && r.statusId !== ST.REJECTED && r.hrStatusId !== ST.REJECTED);

  return (
    <>
      <Panel title="Kỳ lương" icon={Wallet}>
        <div className="flex flex-wrap items-center gap-3">
          <span className="text-slate-600">Kỳ lương:</span>
          <select className={erp.input} value={period} onChange={(e) => setPeriod(e.target.value)} data-testid="ot-pay-period">
            {PERIODS.map((p) => (
              <option key={p} value={p}>{periodLabel(p)}</option>
            ))}
          </select>
          <span className="text-slate-400">|</span>
          <span className="text-slate-600">Khoá kỳ lương (giả lập, chỉ có ở prototype):</span>
          {PERIODS.map((p) => (
            <button
              key={p}
              onClick={() => toggleLock(p)}
              data-testid={`ot-lock-${p}`}
              className={`inline-flex items-center gap-1 h-7 px-2 rounded-[3px] border text-[12px] font-semibold ${locked.includes(p) ? 'bg-rose-50 border-rose-300 text-rose-700' : 'bg-white border-slate-300 text-slate-600'}`}
            >
              {locked.includes(p) ? <Lock size={12} /> : <Unlock size={12} />} {periodLabel(p)}
            </button>
          ))}
        </div>
        <ul className="mt-3 list-disc pl-5 text-[12px] text-slate-600 space-y-0.5">
          <li>Chỉ lấy đơn <b>HR đã duyệt</b>. HR duyệt trong tháng T, ngày OT không muộn hơn tháng T ⇒ tính vào kỳ T (OT tháng trước duyệt muộn vẫn trả ở kỳ duyệt). HR duyệt trước, ngày OT ở tháng sau ⇒ tính vào tháng của ngày OT. OT gói dùng Start Date thay cho ngày OT.</li>
          <li>Tiền OT giờ = số giờ từng loại × đơn giá giờ × hệ số; đơn giá giờ = Gross ÷ số ngày Thứ 2–6 của tháng có ngày OT ÷ 8 (không trừ ngày lễ). Làm tròn ở bước cuối.</li>
          <li>Tiền OT gói = cộng số tiền gói của nhân sự, ở cột riêng, trả một lần theo Start Date. OT Staffing không vào lương (không có bước HR duyệt).</li>
          <li>HR / Admin bấm <b>Huỷ duyệt</b> được khi kỳ mà đơn rơi vào chưa khoá; đơn bị huỷ duyệt không còn tính vào lương.</li>
          <li>Kỳ đã khoá: không tạo / sửa / xoá đơn có ngày phát sinh trong kỳ; không duyệt / từ chối đơn sẽ rơi vào kỳ đó.</li>
        </ul>
      </Panel>

      <Panel title={`OT tính vào kỳ lương ${periodLabel(period)}`} icon={Calculator} noPad>
        <div className="overflow-auto">
          <table className={erp.table} data-testid="ot-pay-table">
            <thead>
              <tr>
                <th className={`${erp.th} w-8`} />
                <th className={erp.th}>Mã NV</th>
                <th className={erp.th}>Nhân sự</th>
                <th className={erp.th}>Gross (VNĐ)</th>
                <th className={erp.th}>Tổng giờ OT</th>
                <th className={erp.th}>Tiền OT giờ (OvertimePay)</th>
                <th className={erp.th}>Tiền OT gói (OvertimePayPackage)</th>
              </tr>
            </thead>
            <tbody>
              <PagedRows rows={data} render={(p) => (
                <React.Fragment key={p.employeeId}>
                  <tr className={`${erp.tr} cursor-pointer`} onClick={() => setOpen(open === p.employeeId ? null : p.employeeId)} data-testid={`ot-pay-${p.employeeId}`}>
                    <td className={`${erp.td} text-center`}>{open === p.employeeId ? <ChevronDown size={14} /> : <ChevronRight size={14} />}</td>
                    <td className={erp.td}>{emp(p.employeeId)?.code}</td>
                    <td className={erp.td}>{emp(p.employeeId)?.name}</td>
                    <td className={`${erp.td} ${erp.num}`}>{money(emp(p.employeeId)?.gross ?? 0)}</td>
                    <td className={`${erp.td} ${erp.num}`}>{num2(p.hours)}</td>
                    <td className={`${erp.td} ${erp.num} font-bold`}>{money(p.overtimePay)}</td>
                    <td className={`${erp.td} ${erp.num} font-bold`}>{money(p.overtimePayPackage)}</td>
                  </tr>
                  {open === p.employeeId && (
                    <tr>
                      <td />
                      <td colSpan={6} className={`${erp.td} bg-slate-50`}>
                        <table className={erp.table}>
                          <thead>
                            <tr>
                              <th className={erp.th}>Đơn</th>
                              <th className={erp.th}>Ngày OT</th>
                              <th className={erp.th}>Giờ theo loại × hệ số</th>
                              <th className={erp.th}>Ngày công chuẩn của tháng OT</th>
                              <th className={erp.th}>Đơn giá giờ</th>
                              <th className={erp.th}>Thành tiền</th>
                            </tr>
                          </thead>
                          <tbody>
                            <PagedRows rows={p.lines} render={(l, i) => (
                              <tr key={i}>
                                <td className={`${erp.td} ${erp.code}`}>{l.requestCode}</td>
                                <td className={erp.td}>{dmy(l.date)}</td>
                                <td className={erp.td}><SplitText split={l.split} /></td>
                                <td className={`${erp.td} ${erp.num}`}>{l.workDays}</td>
                                <td className={`${erp.td} ${erp.num}`}>{num2(l.hourRate)}</td>
                                <td className={`${erp.td} ${erp.num}`}>{num2(l.pay)}</td>
                              </tr>
                            )} />
                            {p.packages.map((k, i) => (
                              <tr key={`k${i}`}>
                                <td className={`${erp.td} ${erp.code}`}>{k.requestCode}</td>
                                <td className={erp.td} colSpan={4}>OT gói — số tiền của nhân sự</td>
                                <td className={`${erp.td} ${erp.num}`}>{money(k.amount)}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </td>
                    </tr>
                  )}
                </React.Fragment>
              )} />
              {!data.length && (
                <tr><td colSpan={7} className={`${erp.td} text-center text-slate-400 py-6`}>Không có OT nào tính vào kỳ này.</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </Panel>

      <Panel title="Đơn chưa vào lương — nếu HR duyệt hôm nay sẽ rơi vào kỳ nào" noPad>
        <div className="overflow-auto">
          <table className={erp.table}>
            <thead>
              <tr>
                <th className={erp.th}>OT Code</th>
                <th className={erp.th}>Ngày phát sinh</th>
                <th className={erp.th}>HOD</th>
                <th className={erp.th}>Kỳ lương nếu HR duyệt hôm nay ({dmy(todayIso())})</th>
              </tr>
            </thead>
            <tbody>
              <PagedRows rows={waiting} render={(r) => {
                const dates = r.kind === 'Hourly' ? r.rows.map((x) => x.date) : [r.startDate];
                const periods = [...new Set<string>(dates.map((d) => landingPeriod(d, todayIso())))];
                return (
                  <tr key={r.id} className={erp.tr}>
                    <td className={`${erp.td} ${erp.code}`}>{r.code}</td>
                    <td className={erp.td}>{dates.map(dmy).join(', ')}</td>
                    <td className={erp.td}><StatusTag id={r.statusId} /></td>
                    <td className={erp.td}>
                      {periods.map((p) => (
                        <span key={p} className="mr-2">
                          {periodLabel(p)} {locked.includes(p) && <Tag cls="bg-rose-50 border-rose-300 text-rose-700" icon={Lock}>đã khoá — không duyệt được</Tag>}
                        </span>
                      ))}
                    </td>
                  </tr>
                );
              }} />
              {!waiting.length && (
                <tr><td colSpan={4} className={`${erp.td} text-center text-slate-400 py-4`}>Không còn đơn nào đang chờ.</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </Panel>
    </>
  );
};

// =====================================================================================================
// @an-giao-dien CHỈ-PROTOTYPE: Tab 3 — Quy tắc tính (OvertimeCalculationHelper) — không có trên màn thật, chỉ để minh hoạ logic
// Tab 3 — Quy tắc tính (OvertimeCalculationHelper) — không có trên màn thật
// =====================================================================================================
const RULES: { day: string; range: string; bucket: (typeof BUCKETS)[number] }[] = [
  { day: 'Ngày thường', range: '06:00–08:00 và 17:30–22:00', bucket: 'NormalDay' },
  { day: 'Ngày thường', range: '22:00–24:00', bucket: 'NormalNight1' },
  { day: 'Ngày thường', range: '00:00–06:00', bucket: 'NormalNight2' },
  { day: 'Thứ 7, Chủ nhật', range: '06:00–22:00, trừ nghỉ trưa 12:00–13:30', bucket: 'WeekendDay' },
  { day: 'Thứ 7, Chủ nhật', range: '00:00–06:00 và 22:00–24:00', bucket: 'WeekendNight' },
  { day: 'Ngày lễ', range: '06:00–22:00, trừ nghỉ trưa 12:00–13:30', bucket: 'HolidayDay' },
  { day: 'Ngày lễ', range: '00:00–06:00 và 22:00–24:00', bucket: 'HolidayNight' },
];

const RulesTab: React.FC = () => {
  const [date, setDate] = useState(todayIso());
  const [start, setStart] = useState('17:30');
  const [end, setEnd] = useState('23:00');
  const s = parseHhmm(start);
  const e = parseHhmm(end);
  const valid = !!date && s !== null && e !== null && s < e && e <= 24;
  const split = valid ? splitOvertime(date, s!, e!) : null;
  const dayType = HOLIDAYS.includes(date) ? 'Ngày lễ' : isWeekend(date) ? 'Cuối tuần' : 'Ngày thường';

  return (
    <>
      <Panel title="Khung giờ và hệ số (giữ như code đang chạy)" noPad footer="Ngày thường: giờ trong khoảng 08:00–17:30 không tính OT. Ngày lễ ưu tiên hơn cuối tuần. Mỗi dòng OT nằm trong 1 ngày (0–24h); OT qua đêm nhập hai dòng. Câu hỏi mở OQ-01: đêm ngày thường 22:00–06:00 sẽ dùng chung một hệ số, con số chờ C&B / Kế toán xác nhận.">
        <table className={erp.table}>
          <thead>
            <tr>
              <th className={erp.th}>Loại ngày</th>
              <th className={erp.th}>Khung giờ</th>
              <th className={erp.th}>Loại OT</th>
              <th className={erp.th}>Hệ số lương</th>
            </tr>
          </thead>
          <tbody>
            {RULES.map((r) => (
              <tr key={r.bucket} className={erp.tr}>
                <td className={erp.td}>{r.day}</td>
                <td className={erp.td}>{r.range}</td>
                <td className={erp.td}>{BUCKET_LABEL[r.bucket]}</td>
                <td className={`${erp.td} ${erp.num}`}>{MULTIPLIER[r.bucket]}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </Panel>
      <Panel title="Thử chia giờ" icon={Calculator}>
        <div className="flex flex-wrap items-end gap-3">
          <label className="grid gap-0.5 text-[12px] text-slate-600">Ngày<input type="date" className={erp.input} value={date} onChange={(ev) => setDate(ev.target.value)} data-testid="ot-rule-date" /></label>
          <label className="grid gap-0.5 text-[12px] text-slate-600">Giờ bắt đầu<input className={`${erp.input} w-24`} value={start} onChange={(ev) => setStart(ev.target.value)} data-testid="ot-rule-start" /></label>
          <label className="grid gap-0.5 text-[12px] text-slate-600">Giờ kết thúc<input className={`${erp.input} w-24`} value={end} onChange={(ev) => setEnd(ev.target.value)} data-testid="ot-rule-end" /></label>
          <Tag cls="bg-slate-100 border-slate-300 text-slate-700">{dayType}</Tag>
        </div>
        <div className="mt-3" data-testid="ot-rule-result">
          {split ? (
            <>
              <p>Khoảng giờ đã nhập: <b>{num2(e! - s!)} h</b></p>
              <p>Số giờ được tính OT (hiện trên form và lưu xuống): <b>{num2(splitTotal(split))} h</b> — <SplitText split={split} /></p>
            </>
          ) : (
            <p className="text-rose-600">Nhập ngày và giờ dạng HH:mm, giờ bắt đầu nhỏ hơn giờ kết thúc, tối đa 24:00.</p>
          )}
        </div>
        <p className="mt-2 text-[11.5px] text-slate-500">Ngày lễ mẫu: {HOLIDAYS.map(dmy).join(', ')}.</p>
      </Panel>
    </>
  );
};

// =====================================================================================================
/** Khối "Đơn làm thêm giờ" nhúng trong Quản lý Đơn từ (thẻ DLTG). */
export const OvertimeRequestPanel: React.FC<{ initialScope?: 'all' | 'mine' | 'pending'; createTick?: number; onClose?: () => void }> = ({ initialScope, createTick, onClose }) => {
  const [extra, setExtra] = useState<'payroll' | 'rules' | null>(null);
  const [confirm, setConfirm] = useState<ConfirmState | null>(null);
  const { show, node } = useToast();

  return (
    <div className="space-y-3" data-testid="ot-panel">
      <ViewerBar />
      <ListTab toast={show} ask={setConfirm} initialScope={initialScope} createTick={createTick} onClose={onClose} />

      {/* Không có trên màn thật — để dưới cùng, mặc định đóng */}
      <div className="border border-dashed border-amber-300 rounded-[4px] bg-[#fffdf5] px-3 py-2" data-testid="ot-extra">
        <div className="flex flex-wrap items-center gap-2 text-[12px]">
          <span className="font-semibold text-amber-800">Minh hoạ logic (chỉ có ở prototype, không có trên màn thật):</span>
          <button className={`px-2 h-7 rounded-[3px] border inline-flex items-center gap-1 ${extra === 'payroll' ? 'bg-amber-100 border-amber-400' : 'bg-white border-slate-300'}`} onClick={() => setExtra(extra === 'payroll' ? null : 'payroll')} data-testid="ot-extra-payroll"><Wallet size={13} /> OT vào lương</button>
          <button className={`px-2 h-7 rounded-[3px] border inline-flex items-center gap-1 ${extra === 'rules' ? 'bg-amber-100 border-amber-400' : 'bg-white border-slate-300'}`} onClick={() => setExtra(extra === 'rules' ? null : 'rules')} data-testid="ot-extra-rules"><Calculator size={13} /> Quy tắc tính</button>
        </div>
        {extra && <div className="mt-2 space-y-3">{extra === 'payroll' ? <PayrollTab /> : <RulesTab />}</div>}
      </div>
      {confirm && <Confirm state={confirm} onClose={() => setConfirm(null)} />}
      {node}
    </div>
  );
};

export type { HourlyRequest, PackageRequest };
