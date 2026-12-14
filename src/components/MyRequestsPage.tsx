/**
 * Timekeeping › Đơn OT & Onsite của tôi — màn cá nhân, CHỈ XEM (anh Nam chốt 11/12/2026).
 *  - Nhân sự có tên trong đơn vào xem các đơn của mình: 2 tab Đơn OT / Đơn Onsite.
 *  - Không gồm đơn Nháp (người tạo chưa gửi). Không sửa, không duyệt — mọi thao tác vẫn ở Quản lý Đơn từ / OT Staffing.
 *  - Hiện số tiền DỰ TÍNH của chính mình và kỳ lương sẽ vào; số chính thức theo bảng lương / Báo cáo Onsite đã chốt.
 *
 * Tab Đơn OT (kho Overtime):
 *  - OT giờ: các dòng có tên mình. Giờ = giờ được tính OT sau khi chia khung. Tiền = Σ giờ từng khung × hệ số × đơn giá giờ,
 *    đơn giá giờ = thu nhập gross / số ngày Thứ 2–6 của tháng có ngày OT / 8 (như SalaryService). Kỳ lương = PayrollLandingPeriod khi HR đã duyệt.
 *  - OT gói: số tiền được phân cho mình. Kỳ lương theo ngày bắt đầu gói + ngày HR duyệt.
 *  - OT Staffing: chỉ hiện giờ — tiền OT staffing tính theo hợp đồng staffing, không tính trong bảng lương iMIS.
 * Tab Đơn Onsite (kho Onsite):
 *  - Mỗi ngày lịch trình: giờ onsite − giờ phép đã duyệt (tối đa 8) đủ 8h = 1 ngày công × mức hỗ trợ của khoảng cách ngày đó (Phụ lục 03).
 *  - Kỳ: đã chốt ở Báo cáo Onsite / dự kiến theo mốc chốt kỳ (duyệt sau mốc ⇒ bổ sung kỳ sau).
 *
 * "Xem với tư cách nhân sự" chỉ để thử trên prototype (hệ thống thật lấy theo tài khoản đăng nhập).
 */
import React, { useMemo, useState } from 'react';
import { Clock, Eye, Home, Info, Search } from 'lucide-react';
import { Btn, ErpPage, ErpTitleBar, FieldTable, FolderTabs, KpiBox, Panel, Tag, erp } from './erp/Erp';
import { PagedRows } from './erp/Paging';
import { Modal } from './overtime/OtUi';
import { useOvertime } from '../overtime/OvertimeContext';
import {
  BUCKETS,
  BUCKET_LABEL,
  EMPLOYEES as OT_EMPLOYEES,
  HourlyRequest,
  MULTIPLIER,
  OtRequest,
  PackageRequest,
  ST,
  STAFFING_TYPES,
  StaffingRequest,
  dmy,
  emp as otEmp,
  hhmm,
  landingPeriod,
  project as otProject,
  splitTotal,
  userName,
  weekdaysInMonth,
  ym,
} from '../overtime/overtime';
import { useOnsite } from '../onsite/OnsiteContext';
import {
  EMPLOYEES as ON_EMPLOYEES,
  OnsiteClosing,
  OnsiteRec,
  ZONE_SHORT,
  approvedLeavesOn,
  approvedTime,
  dow,
  endDate,
  fmtD,
  fmtDT,
  leaveHoursOnDate,
  proj as onProj,
  rateOf,
  recAddresses,
  recMonth,
  startDate,
  targetMonthAt,
} from '../onsite/onsiteData';

const CRUMBS = ['Timekeeping', 'Đơn OT & Onsite của tôi'];
const vnd = (n: number) => Math.round(n).toLocaleString('en-US');
/** Số giờ: tối đa 2 chữ số thập phân, cùng kiểu số với tiền (en-US). */
const hrs = (n: number) => n.toLocaleString('en-US', { maximumFractionDigits: 2 });
const mmyyyy = (period: string) => `${period.slice(5, 7)}/${period.slice(0, 4)}`;
const dtText = (iso?: string | null) => (iso ? `${dmy(iso)}${iso.length > 10 ? ` ${iso.slice(11, 16)}` : ''}` : '');
const TONE = {
  wait: 'bg-amber-50 border-amber-300 text-amber-700',
  ok: 'bg-emerald-50 border-emerald-300 text-emerald-700',
  bad: 'bg-rose-50 border-rose-300 text-rose-700',
  info: 'bg-sky-50 border-sky-200 text-sky-700',
  muted: 'bg-slate-50 border-slate-200 text-slate-500',
};
type StKey = 'wait' | 'ok' | 'bad';
interface St {
  key: StKey;
  text: string;
}
const ST_FILTER: { key: '' | StKey; label: string }[] = [
  { key: '', label: 'Tất cả trạng thái' },
  { key: 'wait', label: 'Đang chờ duyệt' },
  { key: 'ok', label: 'Đã duyệt' },
  { key: 'bad', label: 'Bị từ chối' },
];
const StTag: React.FC<{ st: St }> = ({ st }) => <Tag cls={TONE[st.key]}>{st.text}</Tag>;
const SEL = `${erp.input} h-8`;

// ==========================================================================
// Tab Đơn OT
// ==========================================================================
type OtKind = 'Hourly' | 'Package' | 'Staffing';
const KIND_LABEL: Record<OtKind, string> = { Hourly: 'OT giờ', Package: 'OT gói', Staffing: 'OT Staffing' };
interface OtLine {
  date: string;
  start: number | null;
  end: number | null;
  hours: number;
  /** Giờ theo khung (OT giờ) / loại OT (staffing) */
  parts: { label: string; hours: number; mult?: number }[];
  hourRate?: number;
  pay?: number;
}
interface OtItem {
  key: string;
  kind: OtKind;
  code: string;
  projectId: string;
  description: string;
  creator: string;
  created: string;
  requested: string | null;
  from: string;
  to: string;
  hours: number | null;
  /** null = không tính trong iMIS (OT Staffing) */
  pay: number | null;
  periods: string[];
  periodNote: string;
  st: St;
  lines: OtLine[];
  raw: OtRequest | StaffingRequest;
}

const otStatus = (r: OtRequest): St => {
  if (r.statusId === ST.REJECTED || r.hrStatusId === ST.REJECTED)
    return { key: 'bad', text: r.rejectLevel === 'Huỷ duyệt' ? 'Bị huỷ duyệt' : `Bị từ chối${r.rejectLevel ? ` (${r.rejectLevel})` : ''}` };
  if (r.hrStatusId === ST.APPROVED) return { key: 'ok', text: 'Đã duyệt' };
  if (r.statusId === ST.APPROVED) return { key: 'wait', text: 'Chờ HR duyệt' };
  return { key: 'wait', text: 'Chờ HOD duyệt' };
};
const staffingStatus = (r: StaffingRequest): St =>
  r.statusId === ST.APPROVED ? { key: 'ok', text: 'Đã duyệt' } : r.statusId === ST.REJECTED ? { key: 'bad', text: 'Bị từ chối' } : { key: 'wait', text: 'Chờ duyệt' };

/** Các đơn OT có tên nhân sự (không gồm Nháp) + phần giờ / tiền của riêng nhân sự đó. */
const otItemsOf = (empId: string, requests: OtRequest[], staffing: StaffingRequest[]): OtItem[] => {
  const e = otEmp(empId);
  const out: OtItem[] = [];
  requests.forEach((r) => {
    if (r.statusId === ST.DRAFT) return;
    const st = otStatus(r);
    const base = {
      key: r.id,
      code: r.code,
      projectId: r.projectId,
      description: r.description,
      creator: userName(r.creatorId),
      created: r.creationTime,
      requested: r.requestDate,
      st,
      raw: r,
    };
    const hrOk = r.hrStatusId === ST.APPROVED && !!r.hrApproveDate;
    if (r.kind === 'Hourly') {
      const rows = r.rows.filter((x) => x.employeeId === empId).sort((a, b) => a.date.localeCompare(b.date) || a.start - b.start);
      if (!rows.length) return;
      const lines: OtLine[] = rows.map((x) => {
        const hourRate = (e?.gross || 0) / weekdaysInMonth(ym(x.date)) / 8;
        const pay = BUCKETS.reduce((a, b) => a + x.split[b] * hourRate * MULTIPLIER[b], 0);
        return {
          date: x.date,
          start: x.start,
          end: x.end,
          hours: splitTotal(x.split),
          parts: BUCKETS.filter((b) => x.split[b] > 0).map((b) => ({ label: BUCKET_LABEL[b], hours: x.split[b], mult: MULTIPLIER[b] })),
          hourRate,
          pay,
        };
      });
      out.push({
        ...base,
        kind: 'Hourly',
        from: rows[0].date,
        to: rows[rows.length - 1].date,
        hours: lines.reduce((a, l) => a + l.hours, 0),
        pay: st.key === 'bad' ? 0 : Math.round(lines.reduce((a, l) => a + (l.pay || 0), 0)),
        periods: hrOk ? [...new Set(rows.map((x) => landingPeriod(x.date, r.hrApproveDate!)))].sort() : [],
        periodNote: st.key === 'bad' ? 'Không tính' : hrOk ? '' : 'Xác định khi HR duyệt',
        lines,
      });
    } else {
      const a = (r as PackageRequest).assignments.find((x) => x.employeeId === empId);
      if (!a) return;
      const p = r as PackageRequest;
      out.push({
        ...base,
        kind: 'Package',
        from: p.startDate,
        to: p.endDate,
        hours: null,
        pay: st.key === 'bad' ? 0 : (a.amount ?? 0),
        periods: hrOk ? [landingPeriod(p.startDate, r.hrApproveDate!)] : [],
        periodNote: st.key === 'bad' ? 'Không tính' : hrOk ? '' : 'Xác định khi HR duyệt',
        lines: [],
      });
    }
  });
  staffing.forEach((r) => {
    if (r.employeeId !== empId || r.statusId === ST.DRAFT) return;
    const rows = [...r.rows].sort((a, b) => a.date.localeCompare(b.date));
    out.push({
      key: r.id,
      kind: 'Staffing',
      code: r.code,
      projectId: r.projectId,
      description: r.description,
      creator: userName(r.creatorId),
      created: r.creationTime,
      requested: r.requestDate,
      st: staffingStatus(r),
      raw: r,
      from: rows[0]?.date || '',
      to: rows[rows.length - 1]?.date || '',
      hours: rows.reduce((a, x) => a + x.hours, 0),
      pay: null,
      periods: [],
      periodNote: 'Theo hợp đồng staffing',
      lines: rows.map((x) => ({ date: x.date, start: x.start, end: x.end, hours: x.hours, parts: [{ label: STAFFING_TYPES[x.typeId] || '', hours: x.hours }] })),
    });
  });
  return out.sort((a, b) => b.from.localeCompare(a.from) || b.code.localeCompare(a.code));
};

const rangeText = (from: string, to: string) => (!from ? '' : from === to ? dmy(from) : `${dmy(from)} – ${dmy(to)}`);
const periodCell = (x: { periods: string[]; periodNote: string }) =>
  x.periods.length ? <Tag cls={TONE.info}>{x.periods.map(mmyyyy).join(', ')}</Tag> : <span className="text-[11.5px] text-slate-500">{x.periodNote || '—'}</span>;

const OtDetail: React.FC<{ x: OtItem; empId: string; onClose: () => void }> = ({ x, empId, onClose }) => {
  const p = otProject(x.projectId);
  const r = x.raw as OtRequest & StaffingRequest;
  const approval =
    x.kind === 'Staffing'
      ? [{ label: 'Người duyệt', value: r.approveBy ? `${userName(r.approveBy)} · ${dtText(r.approveDate)}` : '' }]
      : [
          {
            label: 'HOD duyệt',
            value: r.approveBy && r.statusId !== ST.REQUESTED ? `${userName(r.approveBy)} · ${dtText(r.approveDate)}${r.approveOnBehalf ? ' (duyệt thay)' : ''}` : '',
          },
          { label: 'HR duyệt', value: r.hrApproveBy ? `${userName(r.hrApproveBy)} · ${dtText(r.hrApproveDate)}` : '' },
        ];
  return (
    <Modal title={`Đơn ${KIND_LABEL[x.kind]} ${x.code}`} onClose={onClose} width="max-w-5xl" testId="my-ot-detail" footer={<Btn onClick={onClose}>Đóng</Btn>}>
      <div className="grid gap-3 md:grid-cols-2">
        <FieldTable
          labelWidth="38%"
          rows={[
            { label: 'Mã đơn', value: <span className={erp.code}>{x.code}</span> },
            { label: 'Loại đơn', value: KIND_LABEL[x.kind] },
            { label: 'Dự án', value: p ? `${p.code} — ${p.name}` : x.projectId },
            { label: 'Mô tả', value: x.description },
            { label: 'Nhân sự', value: `${otEmp(empId)?.code} — ${otEmp(empId)?.name}` },
          ]}
        />
        <FieldTable
          labelWidth="38%"
          rows={[
            { label: 'Trạng thái', value: <StTag st={x.st} /> },
            { label: 'Người tạo', value: `${x.creator} · ${dtText(x.created)}` },
            { label: 'Ngày gửi duyệt', value: dtText(x.requested) },
            ...approval,
            ...(x.st.key === 'bad' && (r.note || '').trim() ? [{ label: 'Lý do', value: r.note }] : []),
            ...(x.kind !== 'Staffing' && r.files?.length ? [{ label: 'File đính kèm', value: r.files.join(', ') }] : []),
          ]}
        />
      </div>

      {x.kind === 'Package' ? (
        <FieldTable
          labelWidth="30%"
          rows={[
            { label: 'Thời gian gói', value: rangeText(x.from, x.to) },
            { label: 'Số tiền được phân cho bạn', value: x.pay != null ? `${vnd(x.pay)} đ` : '', strong: true },
            { label: 'Kỳ lương', value: periodCell(x) },
          ]}
        />
      ) : (
        <div className="overflow-x-auto">
          <table className={erp.table}>
            <thead>
              <tr>
                {[
                  'Ngày OT',
                  'Thứ',
                  'Giờ',
                  x.kind === 'Staffing' ? 'Loại OT' : 'Giờ theo khung × hệ số',
                  'Số giờ',
                  ...(x.kind === 'Hourly' ? ['Đơn giá giờ', 'Thành tiền'] : []),
                ].map((h) => (
                  <th key={h} className={`${erp.th} ${['Số giờ', 'Đơn giá giờ', 'Thành tiền'].includes(h) ? 'text-right' : 'text-left'}`}>
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              <PagedRows
                rows={x.lines}
                render={(l, i) => (
                  <tr key={i} className={erp.tr}>
                    <td className={`${erp.td} whitespace-nowrap`}>{dmy(l.date)}</td>
                    <td className={erp.td}>{['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7'][new Date(`${l.date}T00:00:00`).getDay()]}</td>
                    <td className={`${erp.td} whitespace-nowrap`}>{l.start != null && l.end != null ? `${hhmm(l.start)} – ${hhmm(l.end)}` : '—'}</td>
                    <td className={erp.td}>
                      {l.parts.map((pt, j) => (
                        <div key={j} className="text-[12px]">
                          {pt.label}: <b className="tabular-nums">{hrs(pt.hours)} giờ</b>
                          {pt.mult ? <span className="text-slate-500"> × {pt.mult}</span> : null}
                        </div>
                      ))}
                    </td>
                    <td className={`${erp.td} ${erp.num}`}>{hrs(l.hours)}</td>
                    {x.kind === 'Hourly' && (
                      <>
                        <td className={`${erp.td} ${erp.num}`}>{vnd(l.hourRate || 0)}</td>
                        <td className={`${erp.td} ${erp.num} font-semibold`}>
                          {x.st.key === 'bad' ? <span className="text-slate-400 line-through">{vnd(l.pay || 0)}</span> : vnd(l.pay || 0)}
                        </td>
                      </>
                    )}
                  </tr>
                )}
              />
            </tbody>
            <tfoot>
              <tr className={erp.totalRow}>
                <td className={erp.td} colSpan={4}>
                  Tổng
                </td>
                <td className={`${erp.td} ${erp.num}`}>{hrs(x.hours || 0)}</td>
                {x.kind === 'Hourly' && (
                  <>
                    <td className={erp.td} />
                    <td className={`${erp.td} ${erp.num}`}>{vnd(x.pay || 0)}</td>
                  </>
                )}
              </tr>
            </tfoot>
          </table>
        </div>
      )}
      <div className="flex gap-2 text-[11.5px] text-slate-600 bg-slate-50 border border-slate-200 rounded-[3px] px-3 py-2">
        <Info size={14} className="shrink-0 mt-0.5 text-slate-400" />
        <div>
          {x.kind === 'Hourly' && (
            <>
              Đơn giá giờ = thu nhập gross / số ngày Thứ 2–6 của tháng có ngày OT / 8. Thành tiền = Σ giờ từng khung × hệ số × đơn giá giờ. Kỳ lương:{' '}
              {x.periods.length ? x.periods.map(mmyyyy).join(', ') : x.periodNote}.{' '}
            </>
          )}
          {x.kind === 'Package' && <>Tiền OT gói = số tiền PM phân cho bạn trong gói, vào kỳ lương khi HR duyệt. </>}
          {x.kind === 'Staffing' && <>OT Staffing tính tiền theo hợp đồng staffing với khách hàng, không tính trong bảng lương iMIS. </>}
          Số tiền trên màn này là dự tính; số chính thức theo bảng lương của kỳ.
        </div>
      </div>
    </Modal>
  );
};

const OtTab: React.FC = () => {
  const { requests, staffing } = useOvertime();
  // Nhân sự có tên trong ít nhất 1 đơn (không tính nháp) đứng đầu danh sách chọn
  const people = useMemo(() => {
    const has = (id: string) => otItemsOf(id, requests, staffing).length;
    return [...OT_EMPLOYEES].sort((a, b) => Number(!has(a.id)) - Number(!has(b.id)) || a.code.localeCompare(b.code));
  }, [requests, staffing]);
  const [empId, setEmpId] = useState('E02');
  const [kind, setKind] = useState<'' | OtKind>('');
  const [stF, setStF] = useState<'' | StKey>('');
  const [month, setMonth] = useState('');
  const [q, setQ] = useState('');
  const [open, setOpen] = useState<OtItem | null>(null);
  const all = useMemo(() => otItemsOf(empId, requests, staffing), [empId, requests, staffing]);
  const months = [...new Set(all.map((x) => ym(x.from)))].sort().reverse();
  const norm = q.trim().toLowerCase();
  const rows = all.filter(
    (x) =>
      (!kind || x.kind === kind) &&
      (!stF || x.st.key === stF) &&
      (!month || ym(x.from) === month || ym(x.to) === month) &&
      (!norm || `${x.code} ${otProject(x.projectId)?.code} ${otProject(x.projectId)?.name} ${x.description}`.toLowerCase().includes(norm)),
  );
  const live = all.filter((x) => x.st.key !== 'bad');
  const sumPay = (a: OtItem[]) => a.reduce((s, x) => s + (x.pay || 0), 0);
  const sumHours = (a: OtItem[]) => a.reduce((s, x) => s + (x.hours || 0), 0);
  return (
    <div className="space-y-3" data-testid="my-ot">
      <div className="grid gap-3 grid-cols-2 lg:grid-cols-4">
        <KpiBox label="Số đơn OT" value={all.length} sub={`${all.filter((x) => x.st.key === 'bad').length} bị từ chối`} />
        <KpiBox
          label="Đang chờ duyệt"
          value={all.filter((x) => x.st.key === 'wait').length}
          tone={all.some((x) => x.st.key === 'wait') ? 'bad' : 'neutral'}
          sub="Chờ HOD / HR duyệt"
        />
        <KpiBox label="Tổng giờ OT" value={hrs(sumHours(live))} sub={`Đã duyệt ${hrs(sumHours(live.filter((x) => x.st.key === 'ok')))} giờ · không gồm đơn bị từ chối`} />
        <KpiBox
          label="Tiền OT dự tính"
          value={vnd(sumPay(live))}
          valueText={vnd(sumPay(live))}
          tone="good"
          sub={`Đã duyệt ${vnd(sumPay(live.filter((x) => x.st.key === 'ok')))} đ · không gồm OT Staffing`}
        />
      </div>
      <Panel title="Danh sách đơn OT của tôi" icon={Clock} noPad>
        <div className="flex flex-wrap items-center gap-2 px-3 py-2 border-b border-slate-200 bg-[#f7f9fc]">
          <span className="relative">
            <Search size={14} className="absolute left-2 top-1/2 -translate-y-1/2 text-slate-400" />
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Tìm mã đơn, dự án, mô tả" className={`${SEL} w-[240px] pl-7`} data-testid="my-ot-q" />
          </span>
          <select value={kind} onChange={(e) => setKind(e.target.value as '' | OtKind)} className={SEL} data-testid="my-ot-kind">
            <option value="">Tất cả loại đơn</option>
            {(Object.keys(KIND_LABEL) as OtKind[]).map((k) => (
              <option key={k} value={k}>
                {KIND_LABEL[k]}
              </option>
            ))}
          </select>
          <select value={stF} onChange={(e) => setStF(e.target.value as '' | StKey)} className={SEL} data-testid="my-ot-st">
            {ST_FILTER.map((s) => (
              <option key={s.key} value={s.key}>
                {s.label}
              </option>
            ))}
          </select>
          <select value={month} onChange={(e) => setMonth(e.target.value)} className={SEL} data-testid="my-ot-month">
            <option value="">Tất cả tháng OT</option>
            {months.map((m) => (
              <option key={m} value={m}>
                Tháng {mmyyyy(m)}
              </option>
            ))}
          </select>
          <span className="ml-auto flex items-center gap-1.5 text-[12px] text-slate-600" title="Chỉ để thử trên prototype — hệ thống thật lấy theo tài khoản đăng nhập">
            <Eye size={14} className="text-slate-400" />
            Xem với tư cách nhân sự
            <select value={empId} onChange={(e) => (setEmpId(e.target.value), setOpen(null))} className={SEL} data-testid="my-ot-emp">
              {people.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.code} — {p.name}
                </option>
              ))}
            </select>
          </span>
        </div>
        <div className="overflow-x-auto">
          <table className={erp.table} data-testid="my-ot-table">
            <thead>
              <tr>
                {['STT', 'Mã đơn', 'Loại', 'Dự án', 'Ngày OT', 'Số giờ', 'Tiền dự tính (đ)', 'Kỳ lương', 'Trạng thái', 'Người tạo', 'Ngày gửi duyệt', ''].map((h, i) => (
                  <th key={i} className={`${erp.th} ${['Số giờ', 'Tiền dự tính (đ)'].includes(h) ? 'text-right' : 'text-left'} ${i === 0 ? 'w-12 text-center' : ''}`}>
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              <PagedRows
                rows={rows}
                render={(x, i) => {
                  const p = otProject(x.projectId);
                  return (
                    <tr key={x.key} className={`${erp.tr} cursor-pointer`} onClick={() => setOpen(x)} data-testid={`my-ot-row-${x.code}`}>
                      <td className={`${erp.td} text-center text-slate-500`}>{i + 1}</td>
                      <td className={`${erp.td} ${erp.code} whitespace-nowrap`}>{x.code}</td>
                      <td className={`${erp.td} whitespace-nowrap`}>{KIND_LABEL[x.kind]}</td>
                      <td className={erp.td}>
                        <div className={erp.code}>{p?.code}</div>
                        <div className="text-[11.5px] text-slate-500">{p?.name}</div>
                      </td>
                      <td className={`${erp.td} whitespace-nowrap`}>
                        {rangeText(x.from, x.to)}
                        {x.lines.length > 1 && <div className="text-[11px] text-slate-500">{x.lines.length} ngày</div>}
                      </td>
                      <td className={`${erp.td} ${erp.num}`}>{x.hours == null ? '—' : hrs(x.hours)}</td>
                      <td className={`${erp.td} ${erp.num} font-semibold`}>
                        {x.pay == null ? (
                          <span className="font-normal text-slate-400" title="OT Staffing tính theo hợp đồng staffing, không tính trong bảng lương iMIS">
                            —
                          </span>
                        ) : x.st.key === 'bad' ? (
                          <span className="font-normal text-slate-400">0</span>
                        ) : (
                          vnd(x.pay)
                        )}
                      </td>
                      <td className={`${erp.td} whitespace-nowrap`}>{periodCell(x)}</td>
                      <td className={`${erp.td} whitespace-nowrap`}>
                        <StTag st={x.st} />
                      </td>
                      <td className={`${erp.td} whitespace-nowrap`}>{x.creator}</td>
                      <td className={`${erp.td} whitespace-nowrap`}>{dtText(x.requested)}</td>
                      <td className={`${erp.td} text-center`}>
                        <button type="button" className="text-[#1f5fa8] hover:underline text-[12px]" onClick={(e) => (e.stopPropagation(), setOpen(x))}>
                          Xem
                        </button>
                      </td>
                    </tr>
                  );
                }}
              />
              {!rows.length && (
                <tr>
                  <td colSpan={12} className={`${erp.td} py-8 text-center text-slate-400`}>
                    {all.length ? 'Không có đơn nào khớp bộ lọc.' : 'Bạn chưa có đơn OT nào (không tính đơn Nháp người tạo chưa gửi).'}
                  </td>
                </tr>
              )}
            </tbody>
            {rows.length > 0 && (
              <tfoot>
                <tr className={erp.totalRow}>
                  <td className={erp.td} colSpan={5}>
                    Tổng ({rows.length} đơn{rows.some((x) => x.st.key === 'bad') ? ', không tính đơn bị từ chối' : ''})
                  </td>
                  <td className={`${erp.td} ${erp.num}`}>{hrs(sumHours(rows.filter((x) => x.st.key !== 'bad')))}</td>
                  <td className={`${erp.td} ${erp.num}`}>{vnd(sumPay(rows.filter((x) => x.st.key !== 'bad')))}</td>
                  <td className={erp.td} colSpan={5} />
                </tr>
              </tfoot>
            )}
          </table>
        </div>
        <div className="px-3 py-2 border-t border-slate-200 text-[11.5px] text-slate-500">
          Chỉ hiện đơn có tên bạn, không gồm đơn Nháp. Bấm 1 dòng để xem chi tiết. Tiền là số dự tính; tạo / sửa / duyệt đơn ở Quản lý Đơn từ › Overtime và OT Staffing.
        </div>
      </Panel>
      {open && <OtDetail x={open} empId={empId} onClose={() => setOpen(null)} />}
    </div>
  );
};

// ==========================================================================
// Tab Đơn Onsite
// ==========================================================================
interface OnDay {
  date: string;
  start: string;
  end: string;
  hours: number;
  address: string;
  zone: string;
  zoneMissing?: boolean;
  leave: number;
  unit: number;
  rate: number;
  amount: number;
  why: string;
}
interface OnItem {
  rec: OnsiteRec;
  from: string;
  to: string;
  hours: number;
  units: number;
  pay: number;
  st: St;
  ky: { t: string; cls: string; tip: string } | null;
  days: OnDay[];
}
const closingLabel = (id: string) => `${id.slice(8, 10)}/${id.slice(3, 7)}`;
const onStatus = (r: OnsiteRec): St =>
  r.hodStatus === 'APPROVED'
    ? { key: 'ok', text: 'Đã duyệt' }
    : r.hodStatus === 'REJECTED' || r.hodStatus === 'REJECTED_PM'
      ? { key: 'bad', text: 'Bị từ chối' }
      : { key: 'wait', text: 'Chờ HOD duyệt' };
/** Kỳ của đơn: đã chốt ở Báo cáo Onsite / đang sửa giữ kỳ gốc / dự kiến theo mốc chốt kỳ (giống cột "Tính vào kỳ" ở màn Onsite). */
const onKy = (r: OnsiteRec, closings: OnsiteClosing[]): OnItem['ky'] => {
  if (r.closingId) return { t: `Đã chốt ${closingLabel(r.closingId)}`, cls: TONE.ok, tip: 'HCNS đã chốt ở Báo cáo Onsite' };
  if (r.heldClosingId) return { t: `Giữ kỳ ${closingLabel(r.heldClosingId)}`, cls: TONE.wait, tip: 'Đơn đang sửa sau khi bỏ chốt — duyệt lại xong chốt lại vào kỳ gốc' };
  if (r.legacy && !r.legacy.decision) return { t: 'Đơn cũ · chờ HCNS rà soát', cls: TONE.wait, tip: 'Đơn cũ chưa được trả — HCNS rà soát ở Báo cáo Onsite' };
  if (r.legacy?.decision === 'SKIP') return { t: 'Đơn cũ · không trả', cls: TONE.muted, tip: 'HCNS bỏ qua khi rà soát' };
  if (r.hodStatus === 'APPROVED' && r.status === 'APPROVED') {
    const tg = targetMonthAt(recMonth(r), closings, approvedTime(r));
    const own = `${recMonth(r).slice(5)}/${recMonth(r).slice(0, 4)}`;
    return {
      t: `Dự kiến ${tg.name}${tg.name !== own ? ' (bổ sung)' : ''}`,
      cls: TONE.info,
      tip: tg.name !== own ? `Duyệt sau mốc chốt kỳ ${own} ⇒ tính bổ sung vào kỳ ${tg.name}` : 'Chờ HCNS chốt ở Báo cáo Onsite',
    };
  }
  return null;
};
const onItemsOf = (empId: string, records: OnsiteRec[], closings: OnsiteClosing[]): OnItem[] =>
  records
    .filter((r) => r.employeeId === empId && r.hodStatus !== 'DRAFT')
    .map((r) => {
      const st = onStatus(r);
      const days: OnDay[] = [...r.slots]
        .sort((a, b) => (a.date + a.start).localeCompare(b.date + b.start))
        .map((s) => {
          const { rate, why } = rateOf(r, s.date);
          const leave = approvedLeavesOn(empId, s.date).reduce((t, l) => t + leaveHoursOnDate(l.start, l.end, l.totalHours, s.date), 0);
          const valid = Math.min(s.hours, Math.max(0, 8 - leave));
          const unit = st.key !== 'bad' && rate > 0 && valid >= 8 ? 1 : 0;
          const reason = st.key === 'bad' ? 'Đơn bị từ chối' : why || (valid < 8 ? `Chưa đủ 8 giờ (${hrs(valid)} giờ${leave ? `, trừ ${hrs(leave)} giờ phép` : ''})` : '');
          return {
            date: s.date,
            start: s.start,
            end: s.end,
            hours: s.hours,
            address: s.address,
            zone: ZONE_SHORT[s.zone],
            zoneMissing: s.zoneMissing,
            leave,
            unit,
            rate,
            amount: unit * rate,
            why: reason,
          };
        });
      return {
        rec: r,
        from: startDate(r),
        to: endDate(r),
        hours: days.reduce((t, d) => t + d.hours, 0),
        units: days.reduce((t, d) => t + d.unit, 0),
        pay: days.reduce((t, d) => t + d.amount, 0),
        st,
        ky: st.key === 'bad' ? { t: 'Không tính', cls: TONE.muted, tip: 'Đơn bị từ chối' } : onKy(r, closings),
        days,
      };
    })
    .sort((a, b) => b.from.localeCompare(a.from) || b.rec.code.localeCompare(a.rec.code));

const OnDetail: React.FC<{ x: OnItem; onClose: () => void }> = ({ x, onClose }) => {
  const r = x.rec;
  const p = onProj(r.projectId);
  return (
    <Modal title={`Đơn Onsite ${r.code}`} onClose={onClose} width="max-w-6xl" testId="my-on-detail" footer={<Btn onClick={onClose}>Đóng</Btn>}>
      <div className="grid gap-3 md:grid-cols-2">
        <FieldTable
          labelWidth="38%"
          rows={[
            { label: 'Mã đơn', value: <span className={erp.code}>{r.code}</span> },
            { label: 'Dự án', value: `${p.code} — ${p.name}` },
            { label: 'PM dự án', value: p.pmName },
            { label: 'Hình thức đăng ký', value: ['Theo ngày', 'Theo tuần', 'Theo tháng'][r.regType] },
            { label: 'Mô tả', value: r.description },
          ]}
        />
        <FieldTable
          labelWidth="38%"
          rows={[
            { label: 'Trạng thái', value: <StTag st={x.st} /> },
            { label: 'Người tạo', value: `${r.createdBy} · ${fmtDT(r.createdAt)}` },
            { label: 'HOD duyệt', value: r.hodApprovedBy ? `${r.hodApprovedBy} · ${fmtDT(r.hodApprovedAt)}` : '' },
            { label: 'Kỳ hỗ trợ onsite', value: x.ky ? <Tag cls={x.ky.cls}>{x.ky.t}</Tag> : '' },
            ...(r.note ? [{ label: 'Ghi chú / lý do', value: r.note }] : []),
            ...(r.attachment ? [{ label: 'File đính kèm', value: r.attachment }] : []),
          ]}
        />
      </div>
      <div className="overflow-x-auto">
        <table className={erp.table}>
          <thead>
            <tr>
              {['Ngày', 'Thứ', 'Giờ', 'Số giờ', 'Địa điểm', 'Khoảng cách', 'Giờ phép đã duyệt', 'Ngày công', 'Mức / ngày công', 'Tiền dự tính', 'Ghi chú'].map((h) => (
                <th key={h} className={`${erp.th} ${['Số giờ', 'Giờ phép đã duyệt', 'Ngày công', 'Mức / ngày công', 'Tiền dự tính'].includes(h) ? 'text-right' : 'text-left'}`}>
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            <PagedRows
              rows={x.days}
              render={(d, i) => (
                <tr key={i} className={erp.tr}>
                  <td className={`${erp.td} whitespace-nowrap`}>{fmtD(d.date)}</td>
                  <td className={erp.td}>{dow(d.date)}</td>
                  <td className={`${erp.td} whitespace-nowrap`}>
                    {d.start} – {d.end}
                  </td>
                  <td className={`${erp.td} ${erp.num}`}>{hrs(d.hours)}</td>
                  <td className={erp.td}>{d.address}</td>
                  <td className={`${erp.td} whitespace-nowrap`}>
                    {d.zone}
                    {d.zoneMissing && <div className="text-[11px] text-amber-700">Chưa khai — tạm tính &lt; 30km</div>}
                  </td>
                  <td className={`${erp.td} ${erp.num}`}>{d.leave ? hrs(d.leave) : ''}</td>
                  <td className={`${erp.td} ${erp.num}`}>{d.unit}</td>
                  <td className={`${erp.td} ${erp.num}`}>{d.rate ? vnd(d.rate) : '0'}</td>
                  <td className={`${erp.td} ${erp.num} font-semibold`}>{vnd(d.amount)}</td>
                  <td className={`${erp.td} text-[11.5px] text-slate-500`}>{d.why}</td>
                </tr>
              )}
            />
          </tbody>
          <tfoot>
            <tr className={erp.totalRow}>
              <td className={erp.td} colSpan={3}>
                Tổng ({x.days.length} ngày)
              </td>
              <td className={`${erp.td} ${erp.num}`}>{hrs(x.hours)}</td>
              <td className={erp.td} colSpan={3} />
              <td className={`${erp.td} ${erp.num}`}>{x.units}</td>
              <td className={erp.td} />
              <td className={`${erp.td} ${erp.num}`}>{vnd(x.pay)}</td>
              <td className={erp.td} />
            </tr>
          </tfoot>
        </table>
      </div>
      <Panel title="Lịch sử đơn" noPad>
        <table className={erp.table}>
          <thead>
            <tr>
              {['Thời điểm', 'Người thực hiện', 'Thao tác', 'Nội dung'].map((h) => (
                <th key={h} className={`${erp.th} text-left`}>
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            <PagedRows
              rows={[...r.history].reverse()}
              render={(h, i) => (
                <tr key={i} className={erp.tr}>
                  <td className={`${erp.td} whitespace-nowrap`}>{fmtDT(h.at)}</td>
                  <td className={erp.td}>{h.by}</td>
                  <td className={`${erp.td} font-semibold`}>{h.action}</td>
                  <td className={`${erp.td} text-slate-600`}>{h.detail}</td>
                </tr>
              )}
            />
          </tbody>
        </table>
      </Panel>
      <div className="flex gap-2 text-[11.5px] text-slate-600 bg-slate-50 border border-slate-200 rounded-[3px] px-3 py-2">
        <Info size={14} className="shrink-0 mt-0.5 text-slate-400" />
        <div>
          Mỗi ngày: giờ onsite trừ giờ phép đã duyệt (tối đa 8 giờ) — đủ 8 giờ = 1 ngày công × mức hỗ trợ theo khoảng cách của ngày đó (Hà Nội &lt; 30km 100.000 đ, ≥ 30km 180.000
          đ; ngoài Hà Nội và HĐ thực tập / cộng tác viên không được hỗ trợ). Số tiền là dự tính; số chính thức là số HCNS chốt ở Báo cáo Onsite.
        </div>
      </div>
    </Modal>
  );
};

const OnsiteTab: React.FC = () => {
  const { records, closings, leaves } = useOnsite();
  const people = useMemo(() => {
    const has = (id: string) => records.some((r) => r.employeeId === id && r.hodStatus !== 'DRAFT');
    return [...ON_EMPLOYEES].sort((a, b) => Number(!has(a.id)) - Number(!has(b.id)) || a.code.localeCompare(b.code));
  }, [records]);
  const [empId, setEmpId] = useState('E1');
  const [stF, setStF] = useState<'' | StKey>('');
  const [month, setMonth] = useState('');
  const [q, setQ] = useState('');
  const [open, setOpen] = useState<OnItem | null>(null);
  // leaves: giờ phép đã duyệt trừ vào ngày công
  const all = useMemo(() => onItemsOf(empId, records, closings), [empId, records, closings, leaves]);
  const months = [...new Set(all.map((x) => x.from.slice(0, 7)))].sort().reverse();
  const norm = q.trim().toLowerCase();
  const rows = all.filter(
    (x) =>
      (!stF || x.st.key === stF) &&
      (!month || x.from.slice(0, 7) === month || x.to.slice(0, 7) === month) &&
      (!norm || `${x.rec.code} ${onProj(x.rec.projectId).code} ${onProj(x.rec.projectId).name} ${recAddresses(x.rec).join(' ')}`.toLowerCase().includes(norm)),
  );
  const live = all.filter((x) => x.st.key !== 'bad');
  const sum = (a: OnItem[], f: (x: OnItem) => number) => a.reduce((s, x) => s + f(x), 0);
  return (
    <div className="space-y-3" data-testid="my-onsite">
      <div className="grid gap-3 grid-cols-2 lg:grid-cols-4">
        <KpiBox label="Số đơn Onsite" value={all.length} sub={`${all.filter((x) => x.st.key === 'bad').length} bị từ chối`} />
        <KpiBox
          label="Đang chờ duyệt"
          value={all.filter((x) => x.st.key === 'wait').length}
          tone={all.some((x) => x.st.key === 'wait') ? 'bad' : 'neutral'}
          sub="Chờ PM / HOD duyệt"
        />
        <KpiBox label="Ngày onsite" value={sum(live, (x) => x.days.length)} sub={`${sum(live, (x) => x.units)} ngày công được hỗ trợ · không gồm đơn bị từ chối`} />
        <KpiBox
          label="Tiền hỗ trợ onsite dự tính"
          value={vnd(sum(live, (x) => x.pay))}
          valueText={vnd(sum(live, (x) => x.pay))}
          tone="good"
          sub={`Đã chốt ${vnd(
            sum(
              live.filter((x) => !!x.rec.closingId),
              (x) => x.pay,
            ),
          )} đ`}
        />
      </div>
      <Panel title="Danh sách đơn Onsite của tôi" icon={Home} noPad>
        <div className="flex flex-wrap items-center gap-2 px-3 py-2 border-b border-slate-200 bg-[#f7f9fc]">
          <span className="relative">
            <Search size={14} className="absolute left-2 top-1/2 -translate-y-1/2 text-slate-400" />
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Tìm mã đơn, dự án, địa điểm" className={`${SEL} w-[240px] pl-7`} data-testid="my-on-q" />
          </span>
          <select value={stF} onChange={(e) => setStF(e.target.value as '' | StKey)} className={SEL} data-testid="my-on-st">
            {ST_FILTER.map((s) => (
              <option key={s.key} value={s.key}>
                {s.label}
              </option>
            ))}
          </select>
          <select value={month} onChange={(e) => setMonth(e.target.value)} className={SEL} data-testid="my-on-month">
            <option value="">Tất cả tháng onsite</option>
            {months.map((m) => (
              <option key={m} value={m}>
                Tháng {mmyyyy(m)}
              </option>
            ))}
          </select>
          <span className="ml-auto flex items-center gap-1.5 text-[12px] text-slate-600" title="Chỉ để thử trên prototype — hệ thống thật lấy theo tài khoản đăng nhập">
            <Eye size={14} className="text-slate-400" />
            Xem với tư cách nhân sự
            <select value={empId} onChange={(e) => (setEmpId(e.target.value), setOpen(null))} className={SEL} data-testid="my-on-emp">
              {people.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.code} — {p.name}
                </option>
              ))}
            </select>
          </span>
        </div>
        <div className="overflow-x-auto">
          <table className={erp.table} data-testid="my-on-table">
            <thead>
              <tr>
                {['STT', 'Mã đơn', 'Dự án', 'Thời gian onsite', 'Địa điểm', 'Số ngày', 'Số giờ', 'Ngày công', 'Tiền dự tính (đ)', 'Kỳ', 'Trạng thái', 'Người tạo', ''].map(
                  (h, i) => (
                    <th
                      key={i}
                      className={`${erp.th} ${['Số ngày', 'Số giờ', 'Ngày công', 'Tiền dự tính (đ)'].includes(h) ? 'text-right' : 'text-left'} ${i === 0 ? 'w-12 text-center' : ''}`}
                    >
                      {h}
                    </th>
                  ),
                )}
              </tr>
            </thead>
            <tbody>
              <PagedRows
                rows={rows}
                render={(x, i) => {
                  const p = onProj(x.rec.projectId);
                  const zones = [...new Set(x.days.map((d) => d.zone))].join(', ');
                  return (
                    <tr key={x.rec.id} className={`${erp.tr} cursor-pointer`} onClick={() => setOpen(x)} data-testid={`my-on-row-${x.rec.code}`}>
                      <td className={`${erp.td} text-center text-slate-500`}>{i + 1}</td>
                      <td className={`${erp.td} ${erp.code} whitespace-nowrap`}>{x.rec.code}</td>
                      <td className={erp.td}>
                        <div className={erp.code}>{p.code}</div>
                        <div className="text-[11.5px] text-slate-500">{p.name}</div>
                      </td>
                      <td className={`${erp.td} whitespace-nowrap`}>{x.from === x.to ? fmtD(x.from) : `${fmtD(x.from)} – ${fmtD(x.to)}`}</td>
                      <td className={erp.td}>
                        {recAddresses(x.rec).join('; ')}
                        <div className="text-[11px] text-slate-500">{zones}</div>
                      </td>
                      <td className={`${erp.td} ${erp.num}`}>{x.days.length}</td>
                      <td className={`${erp.td} ${erp.num}`}>{hrs(x.hours)}</td>
                      <td className={`${erp.td} ${erp.num}`}>{x.units}</td>
                      <td className={`${erp.td} ${erp.num} font-semibold`}>{x.st.key === 'bad' ? <span className="font-normal text-slate-400">0</span> : vnd(x.pay)}</td>
                      <td className={`${erp.td} whitespace-nowrap`}>
                        {x.ky ? (
                          <span title={x.ky.tip}>
                            <Tag cls={x.ky.cls}>{x.ky.t}</Tag>
                          </span>
                        ) : (
                          <span className="text-[11.5px] text-slate-500">Xác định khi HOD duyệt</span>
                        )}
                      </td>
                      <td className={`${erp.td} whitespace-nowrap`}>
                        <StTag st={x.st} />
                      </td>
                      <td className={`${erp.td} whitespace-nowrap`}>
                        {x.rec.createdBy}
                        <div className="text-[11px] text-slate-500">{fmtDT(x.rec.createdAt)}</div>
                      </td>
                      <td className={`${erp.td} text-center`}>
                        <button type="button" className="text-[#1f5fa8] hover:underline text-[12px]" onClick={(e) => (e.stopPropagation(), setOpen(x))}>
                          Xem
                        </button>
                      </td>
                    </tr>
                  );
                }}
              />
              {!rows.length && (
                <tr>
                  <td colSpan={13} className={`${erp.td} py-8 text-center text-slate-400`}>
                    {all.length ? 'Không có đơn nào khớp bộ lọc.' : 'Bạn chưa có đơn Onsite nào (không tính đơn Nháp người tạo chưa gửi).'}
                  </td>
                </tr>
              )}
            </tbody>
            {rows.length > 0 && (
              <tfoot>
                <tr className={erp.totalRow}>
                  <td className={erp.td} colSpan={5}>
                    Tổng ({rows.length} đơn{rows.some((x) => x.st.key === 'bad') ? ', không tính đơn bị từ chối' : ''})
                  </td>
                  <td className={`${erp.td} ${erp.num}`}>
                    {sum(
                      rows.filter((x) => x.st.key !== 'bad'),
                      (x) => x.days.length,
                    )}
                  </td>
                  <td className={`${erp.td} ${erp.num}`}>
                    {hrs(
                      sum(
                        rows.filter((x) => x.st.key !== 'bad'),
                        (x) => x.hours,
                      ),
                    )}
                  </td>
                  <td className={`${erp.td} ${erp.num}`}>{sum(rows, (x) => x.units)}</td>
                  <td className={`${erp.td} ${erp.num}`}>{vnd(sum(rows, (x) => x.pay))}</td>
                  <td className={erp.td} colSpan={4} />
                </tr>
              </tfoot>
            )}
          </table>
        </div>
        <div className="px-3 py-2 border-t border-slate-200 text-[11.5px] text-slate-500">
          Chỉ hiện đơn có tên bạn, không gồm đơn Nháp. Bấm 1 dòng để xem lịch trình từng ngày và lịch sử đơn. Tiền là số dự tính; tạo / sửa / duyệt đơn ở Quản lý Đơn từ › Onsite.
        </div>
      </Panel>
      {open && <OnDetail x={open} onClose={() => setOpen(null)} />}
    </div>
  );
};

// ==========================================================================
// Màn
// ==========================================================================
type TabKey = 'ot' | 'onsite';
const TAB_KEY = 'imis.myRequests.tab';
export const MyRequestsPage: React.FC = () => {
  const [tab, setTabS] = useState<TabKey>(() => {
    try {
      return localStorage.getItem(TAB_KEY) === 'onsite' ? 'onsite' : 'ot';
    } catch {
      return 'ot';
    }
  });
  const setTab = (k: TabKey) => {
    setTabS(k);
    try {
      localStorage.setItem(TAB_KEY, k);
    } catch {
      /* bỏ qua */
    }
  };
  return (
    <ErpPage>
      <ErpTitleBar
        crumbs={CRUMBS}
        title="Đơn OT & Onsite của tôi"
        notice={
          <div className="px-4 py-1.5 bg-[#f7f9fc] text-[12px] text-slate-600">
            Xem các đơn làm thêm giờ và đơn công tác onsite có tên bạn — chỉ xem, kèm số tiền dự tính và kỳ lương sẽ vào.
          </div>
        }
      />
      <FolderTabs<TabKey>
        tabs={[
          { key: 'ot', label: 'Đơn OT', icon: Clock },
          { key: 'onsite', label: 'Đơn Onsite', icon: Home },
        ]}
        value={tab}
        onChange={setTab}
      />
      {tab === 'ot' ? <OtTab /> : <OnsiteTab />}
    </ErpPage>
  );
};

export default MyRequestsPage;
