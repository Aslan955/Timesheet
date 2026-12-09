/**
 * OvertimeStaffingPage — "Quản lý Staffing › Làm thêm giờ", bám code iMIS (as-is 07/12/2026):
 *  - HourlyOverTimeStaffingComponent.razor (bộ lọc, lưới, nút thao tác, duyệt / từ chối hàng loạt)
 *  - HourlyOverTimeStaffingRegisterPopupComponent.razor + StaffingOtRowEditor.razor (popup Register OT / Edit / Review / Detail)
 *  - HourlyOverTimeStaffingService (quyền, chặn trùng ngày, khoá sau duyệt)
 * Không dựng: lịch sử thay đổi (nút History chỉ báo), phân trang. Bộ lọc Account / Contract / Department / Position chỉ có "All" vì dữ liệu mẫu không có.
 */
import React, { useMemo, useState } from 'react';
import { Check, ClipboardCheck, Eye, History, Pencil, Plus, Search, Trash2, X } from 'lucide-react';
import { Btn, ErpPage, ErpTitleBar, FormRow, Panel, Tag, erp } from './erp/Erp';
import { Confirm, ConfirmState, Modal, StatusTag, ViewerBar, useToast } from './overtime/OtUi';
import { Res, useOvertime } from '../overtime/OvertimeContext';
import {
  EMPLOYEES,
  PROJECTS,
  ST,
  STAFFING_TYPES,
  StaffingRequest,
  dmy,
  emp,
  hhmm,
  isWeekend,
  parseHhmm,
  project,
  staffingCanChooseEmployee,
  staffingCanDelete,
  staffingCanEdit,
  staffingCanSee,
  staffingTotalHours,
  staffingUiCanApprove,
  todayIso,
  userName,
  ym,
} from '../overtime/overtime';

type Toast = (r: Res) => boolean;
type PopupState = { mode: 'create' } | { mode: 'edit' | 'view' | 'review'; id: string };
interface Row {
  key: number;
  date: string;
  start: string;
  end: string;
  hours: string;
  typeId: number;
}
const n1 = (n: number) => n.toLocaleString('en-US', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
/** Gợi ý OT Type theo ngày: Thứ 7 / CN ⇒ Weekend, còn lại ⇒ sau 18:00 ngày thường. */
const suggestType = (date: string) => (date && isWeekend(date) ? 2 : 1);
/** Hours = round(end − start, 1) nếu end > start; = 0 nếu đủ 2 giờ mà end ≤ start; thiếu giờ thì giữ nguyên. */
const calcHours = (r: Row): string => {
  const s = parseHhmm(r.start);
  const e = parseHhmm(r.end);
  if (s === null || e === null) return r.hours;
  return e > s ? String(Math.round((e - s) * 10) / 10) : '0';
};
let rowKey = 1;
const newRow = (): Row => ({ key: rowKey++, date: todayIso(), start: '18:00', end: '21:00', hours: '3', typeId: 1 });

// =====================================================================================================
const StaffingPopup: React.FC<{ state: PopupState; onClose: () => void; toast: Toast }> = ({ state, onClose, toast }) => {
  const { viewer, staffing, saveStaffing, decideStaffing } = useOvertime();
  const current = state.mode === 'create' ? undefined : staffing.find((s) => s.id === state.id);
  const canApprove = staffingUiCanApprove(viewer);
  const canChoose = staffingCanChooseEmployee(viewer);
  const isView = state.mode === 'view';
  const isAmPreview = state.mode === 'review';
  const status = current?.statusId ?? null;
  const openStatus = status === null || status === ST.DRAFT || status === ST.REJECTED || status === ST.REQUESTED;
  const canEditHeader = !isView && !isAmPreview && openStatus;
  const canEditEmployee = canEditHeader && canChoose;
  const isPreview = isView || isAmPreview;
  const canApproverSave = canApprove && isPreview;
  const canEditRows = isPreview ? canApprove && status === ST.REQUESTED : !isView && openStatus;

  const [projectId, setProjectId] = useState(current?.projectId ?? '');
  const [employeeId, setEmployeeId] = useState(current?.employeeId ?? (canChoose ? '' : viewer.employeeId ?? ''));
  const [rows, setRows] = useState<Row[]>(() =>
    current ? current.rows.map((r) => ({ key: rowKey++, date: r.date, start: hhmm(r.start), end: hhmm(r.end), hours: String(r.hours), typeId: r.typeId })) : [newRow()],
  );
  const patch = (key: number, p: Partial<Row>, recalc = false) =>
    setRows((l) =>
      l.map((r) => {
        if (r.key !== key) return r;
        const next = { ...r, ...p };
        return recalc ? { ...next, hours: calcHours(next) } : next;
      }),
    );

  // Dự án staffing còn chọn được (+ giữ mã của đơn). Nhân sự: Admin / IT chọn mọi nhân sự staffing; người khác chỉ thấy chính mình.
  const projectOptions = PROJECTS.filter((p) => p.staffing && (p.state === 'InProgress' || p.id === current?.projectId));
  const firstOfPrevMonth = (() => {
    const d = new Date();
    return new Date(d.getFullYear(), d.getMonth() - 1, 1).toLocaleDateString('sv-SE');
  })();
  const employeeOptions = EMPLOYEES.filter((e) => e.staffing).filter((e) =>
    canChoose ? !e.resignDate || e.resignDate >= firstOfPrevMonth || e.id === current?.employeeId : e.id === (current?.employeeId ?? viewer.employeeId),
  );

  const buildInput = (): { input?: Parameters<typeof saveStaffing>[0]; error?: string } => {
    if (!projectId) return { error: 'Please select a project.' };
    if (!employeeId) return { error: 'Please select an employee.' };
    if (!rows.length || rows.some((r) => !r.date || !r.typeId || !(Number(r.hours) > 0))) return { error: 'Please complete all OT rows.' };
    const parsed = rows.map((r) => ({ date: r.date, start: parseHhmm(r.start), end: parseHhmm(r.end), hours: Number(r.hours), typeId: r.typeId }));
    for (const r of parsed) {
      if (r.start === null || r.end === null) continue;
      if (r.start < 0 || r.start > 24 || r.end < 0 || r.end > 24) return { error: 'Start time and end time must be between 0 and 24.' };
      if (r.start >= r.end) return { error: `Start time must be less than end time (${dmy(r.date)}).` };
    }
    const dates = parsed.map((r) => r.date);
    const dup = [...new Set<string>(dates.filter((d, i) => dates.indexOf(d) !== i))];
    if (dup.length) return { error: `Duplicate OT date: ${dup.map(dmy).join(', ')}` };
    return { input: { id: current?.id ?? '', projectId, employeeId, description: current?.description ?? '', rows: parsed } };
  };
  const save = (mode: 'draft' | 'submit' | 'keep' | 'approver') => {
    const { input, error } = buildInput();
    if (!input) return void toast({ ok: false, msg: error! });
    const ok = toast(saveStaffing(input, mode));
    // Save Changes (người duyệt sửa dòng) giữ popup mở
    if (ok && mode !== 'approver') onClose();
  };
  // Trong popup: Approve không hỏi xác nhận; Reject không hỏi lý do, ghi chú cố định "Rejected by AM"
  const decide = (approve: boolean) => {
    if (current && toast(decideStaffing([current.id], approve, approve ? '' : 'Rejected by AM'))) onClose();
  };

  const header = state.mode === 'create' ? 'Register OT' : isAmPreview ? 'Review OT Request' : isView ? 'OT Request Detail' : 'Edit OT Request';
  const total = rows.reduce((a, r) => a + (Number(r.hours) || 0), 0);
  const canRemove = canEditRows && !isPreview && rows.length > 1;

  const footer = (
    <>
      <Btn onClick={onClose}>Cancel</Btn>
      {canApproverSave && status === ST.REQUESTED && (
        <Btn data-testid="st-save-changes" onClick={() => save('approver')}>Save Changes</Btn>
      )}
      {isAmPreview && status === ST.REQUESTED ? (
        <>
          <Btn variant="danger" data-testid="st-pop-reject" onClick={() => decide(false)}>Reject</Btn>
          <Btn variant="primary" data-testid="st-pop-approve" onClick={() => decide(true)}>Approve</Btn>
        </>
      ) : (
        !isPreview &&
        canEditRows &&
        (status === ST.REQUESTED ? (
          <Btn variant="primary" data-testid="st-save" onClick={() => save('keep')}>Save</Btn>
        ) : (
          <>
            <Btn data-testid="st-save-draft" onClick={() => save('draft')}>Save Draft</Btn>
            <Btn variant="primary" data-testid="st-submit" onClick={() => save('submit')}>{status === ST.REJECTED ? 'Resubmit OT' : 'Submit OT'}</Btn>
          </>
        ))
      )}
    </>
  );

  return (
    <Modal
      title={<span className="flex items-center gap-2">{header} <Tag cls="bg-white/15 border-white/40 text-white">Overtime</Tag></span>}
      onClose={onClose}
      footer={footer}
      width="max-w-4xl"
      testId="st-popup"
    >
      <p className="text-slate-500 text-[12px]">Fields marked with (*) are required</p>
      <div className="grid sm:grid-cols-2 gap-x-6 gap-y-2">
        <FormRow label="Project" required>
          <select className={erp.inputFull} disabled={!canEditHeader} value={projectId} onChange={(e) => setProjectId(e.target.value)} data-testid="st-project">
            <option value="" />
            {projectOptions.map((p) => (
              <option key={p.id} value={p.id}>{p.code}</option>
            ))}
          </select>
        </FormRow>
        <FormRow label="Employee" required>
          <select className={erp.inputFull} disabled={!canEditEmployee} value={employeeId} onChange={(e) => setEmployeeId(e.target.value)} data-testid="st-employee">
            <option value="" />
            {employeeOptions.map((e) => (
              <option key={e.id} value={e.id}>{e.name} ({e.code})</option>
            ))}
          </select>
        </FormRow>
      </div>

      <p className="text-[11px] font-bold tracking-wide text-slate-500">OT INFORMATION</p>
      <div className="overflow-auto border border-slate-300 rounded-[3px]">
        <table className={erp.table} data-testid="st-rows">
          <thead>
            <tr>
              <th className={`${erp.th} w-8`} />
              <th className={erp.th}>OT Date *</th>
              <th className={erp.th}>Start time</th>
              <th className={erp.th}>End time</th>
              <th className={erp.th}>Hours</th>
              <th className={erp.th}>OT Type</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r, i) => (
              <tr key={r.key} className={erp.tr}>
                <td className={`${erp.td} text-center`}>
                  {canRemove && (
                    <button title="Remove" className="text-slate-400 hover:text-rose-600" onClick={() => setRows((l) => l.filter((x) => x.key !== r.key))} data-testid={`st-remove-${i}`}><X size={14} /></button>
                  )}
                </td>
                <td className={erp.td}>
                  {/* Đổi ngày ⇒ gợi ý lại OT Type + tính lại Hours */}
                  <input type="date" className={`${erp.input} w-36`} disabled={!canEditRows} value={r.date} onChange={(e) => patch(r.key, { date: e.target.value, typeId: suggestType(e.target.value) }, true)} data-testid={`st-date-${i}`} />
                </td>
                <td className={erp.td}>
                  <input className={`${erp.input} w-20 text-center`} placeholder="HH:mm" disabled={!canEditRows} value={r.start} onChange={(e) => patch(r.key, { start: e.target.value }, true)} data-testid={`st-start-${i}`} />
                </td>
                <td className={erp.td}>
                  <input className={`${erp.input} w-20 text-center`} placeholder="HH:mm" disabled={!canEditRows} value={r.end} onChange={(e) => patch(r.key, { end: e.target.value }, true)} data-testid={`st-end-${i}`} />
                </td>
                <td className={erp.td}>
                  <input type="number" min={0.5} max={24} step={0.5} className={`${erp.input} w-20 text-right`} disabled={!canEditRows} value={r.hours} onChange={(e) => patch(r.key, { hours: e.target.value })} data-testid={`st-hours-${i}`} />
                </td>
                <td className={erp.td}>
                  <select className={`${erp.input} w-full min-w-[260px]`} disabled={!canEditRows} value={r.typeId} onChange={(e) => patch(r.key, { typeId: Number(e.target.value) })} data-testid={`st-type-${i}`}>
                    {Object.entries(STAFFING_TYPES).map(([id, name]) => (
                      <option key={id} value={id}>{name}</option>
                    ))}
                  </select>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="flex items-center justify-between">
        {canEditRows && !isPreview ? (
          <button className="text-[#1f5fa8] font-semibold hover:underline inline-flex items-center gap-1" onClick={() => setRows((l) => [...l, newRow()])} data-testid="st-add-date"><Plus size={13} /> Add date</button>
        ) : (
          <span />
        )}
        <b data-testid="st-total">Total OT: {n1(total)} hours</b>
      </div>
    </Modal>
  );
};

// =====================================================================================================
export const OvertimeStaffingPage: React.FC = () => {
  const { viewer, staffing, decideStaffing, removeStaffing } = useOvertime();
  const { show, node } = useToast();
  const [confirm, setConfirm] = useState<ConfirmState | null>(null);
  const [popup, setPopup] = useState<PopupState | null>(null);
  const canApprove = staffingUiCanApprove(viewer);
  const blank = { month: ym(todayIso()), projectId: '', employeeId: '' };
  // Bộ lọc chỉ áp khi bấm Search
  const [draft, setDraft] = useState(blank);
  const [applied, setApplied] = useState(blank);
  const [search, setSearch] = useState('');
  const [selected, setSelected] = useState<string[]>([]);

  const rows = useMemo(
    () =>
      staffing
        .filter((r) => staffingCanSee(viewer, r))
        // Người không có quyền duyệt không có bộ lọc ⇒ thấy mọi đơn của mình
        .filter((r) => !canApprove || !applied.month || ym(r.requestDate ?? r.creationTime) === applied.month)
        .filter((r) => !canApprove || !applied.projectId || r.projectId === applied.projectId)
        .filter((r) => !canApprove || !applied.employeeId || r.employeeId === applied.employeeId)
        .filter((r) => !search || [r.code, project(r.projectId)?.code, emp(r.employeeId)?.name, emp(r.employeeId)?.code].join(' ').toLowerCase().includes(search.toLowerCase())),
    [staffing, viewer, canApprove, applied, search],
  );
  const picked = rows.filter((r) => selected.includes(r.id) && r.statusId === ST.REQUESTED);
  const bulk = (approve: boolean) => {
    if (!picked.length) return void show({ ok: false, msg: `Please select requested OT records to ${approve ? 'approve' : 'reject'}.` });
    setConfirm({
      message: `${approve ? 'Approve' : 'Reject'} ${picked.length} selected OT request(s)?`,
      withNote: !approve,
      run: (note) => {
        show(decideStaffing(picked.map((r) => r.id), approve, note, true));
        setSelected([]);
      },
    });
  };
  const icon = 'p-1 rounded-[3px] text-slate-600 hover:bg-slate-100 hover:text-[#1f5fa8]';
  const allChecked = rows.length > 0 && rows.every((r) => selected.includes(r.id));
  const sel = `${erp.input} w-full`;
  const onlyAll = (label: string, text = 'All') => (
    <FormRow label={label}>
      <select className={sel} disabled><option>{text}</option></select>
    </FormRow>
  );

  return (
    <ErpPage>
      <ErpTitleBar crumbs={['Quản lý Staffing', 'Làm thêm giờ']} title="Làm thêm giờ" />
      <ViewerBar />

      {canApprove && (
        <Panel title="Filters" icon={Search}>
          <div className="grid sm:grid-cols-4 gap-x-4 gap-y-2" data-testid="st-filters">
            <FormRow label="Month / Year">
              <input type="month" className={sel} value={draft.month} onChange={(e) => setDraft({ ...draft, month: e.target.value })} data-testid="st-f-month" />
            </FormRow>
            <FormRow label="Project">
              <select className={sel} value={draft.projectId} onChange={(e) => setDraft({ ...draft, projectId: e.target.value })} data-testid="st-f-project">
                <option value="">All projects</option>
                {PROJECTS.filter((p) => p.staffing).map((p) => (
                  <option key={p.id} value={p.id}>{p.code}</option>
                ))}
              </select>
            </FormRow>
            {onlyAll('Account', 'All accounts')}
            {onlyAll('Contract')}
            {onlyAll('Department')}
            {onlyAll('Position')}
            <FormRow label="User">
              <select className={sel} value={draft.employeeId} onChange={(e) => setDraft({ ...draft, employeeId: e.target.value })} data-testid="st-f-user">
                <option value="">All</option>
                {EMPLOYEES.filter((e) => e.staffing).map((e) => (
                  <option key={e.id} value={e.id}>{e.name} ({e.code})</option>
                ))}
              </select>
            </FormRow>
          </div>
        </Panel>
      )}

      <Panel title="Làm thêm giờ" noPad>
        <div className="flex flex-wrap items-center gap-2 px-3 py-2 border-b border-slate-200 bg-slate-50">
          <Btn variant="primary" icon={Plus} data-testid="st-register" onClick={() => setPopup({ mode: 'create' })}>Register OT</Btn>
          {canApprove && (
            <>
              <Btn icon={Check} data-testid="st-approve-selection" onClick={() => bulk(true)}>Approve Selection</Btn>
              <Btn variant="danger" icon={X} data-testid="st-reject-selection" onClick={() => bulk(false)}>Reject Selection</Btn>
            </>
          )}
          <span className="ml-auto" />
          {canApprove && <Btn variant="primary" icon={Search} data-testid="st-search" onClick={() => setApplied(draft)}>Search</Btn>}
          <input className={`${erp.input} w-64`} placeholder="Search..." value={search} onChange={(e) => setSearch(e.target.value)} />
        </div>
        <div className="overflow-auto">
          <table className={erp.table} data-testid="st-grid">
            <thead>
              <tr>
                <th className={`${erp.th} w-8`}>
                  <input type="checkbox" checked={allChecked} onChange={(e) => setSelected(e.target.checked ? rows.map((r) => r.id) : [])} />
                </th>
                {['#', 'Code', 'Project', 'Employee', 'Employee ID', 'Total Hours', 'OT Days', 'Request Date', 'Status', 'Approved By', 'Actions'].map((h) => (
                  <th key={h} className={erp.th}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((r: StaffingRequest, i) => (
                <tr key={r.id} className={erp.tr} data-testid={`st-row-${r.id}`}>
                  <td className={`${erp.td} text-center`}>
                    <input type="checkbox" checked={selected.includes(r.id)} onChange={(e) => setSelected((l) => (e.target.checked ? [...l, r.id] : l.filter((x) => x !== r.id)))} data-testid={`st-check-${r.id}`} />
                  </td>
                  <td className={`${erp.td} text-center`}>{i + 1}</td>
                  <td className={`${erp.td} ${erp.code} whitespace-nowrap`}>{r.code}</td>
                  <td className={`${erp.td} whitespace-nowrap`}>{project(r.projectId)?.code}</td>
                  <td className={erp.td}>{emp(r.employeeId)?.name}</td>
                  <td className={erp.td}>{emp(r.employeeId)?.code}</td>
                  <td className={`${erp.td} ${erp.num}`}>{n1(staffingTotalHours(r))}</td>
                  <td className={`${erp.td} text-center`}>{r.rows.length}</td>
                  <td className={erp.td}>{dmy(r.requestDate)}</td>
                  <td className={erp.td} data-testid={`st-st-${r.id}`}><StatusTag id={r.statusId} /></td>
                  <td className={`${erp.td} whitespace-nowrap`}>{userName(r.approveBy)}</td>
                  <td className={`${erp.td} whitespace-nowrap`}>
                    <div className="flex items-center gap-0.5">
                      <button title="View" className={icon} data-testid={`st-view-${r.id}`} onClick={() => setPopup({ mode: 'view', id: r.id })}><Eye size={14} /></button>
                      {canApprove && r.statusId === ST.REQUESTED && (
                        <button title="Review & Approve" className={icon} data-testid={`st-review-${r.id}`} onClick={() => setPopup({ mode: 'review', id: r.id })}><ClipboardCheck size={14} /></button>
                      )}
                      {staffingCanEdit(viewer, r) && (
                        <button title="Edit" className={icon} data-testid={`st-edit-${r.id}`} onClick={() => setPopup({ mode: 'edit', id: r.id })}><Pencil size={14} /></button>
                      )}
                      {staffingCanDelete(viewer, r) && (
                        <button title="Delete" className={icon} data-testid={`st-delete-${r.id}`} onClick={() => setConfirm({ message: 'Delete this OT request?', run: () => void show(removeStaffing(r.id)) })}><Trash2 size={14} /></button>
                      )}
                      <button title="History" className={icon} onClick={() => show({ ok: true, msg: 'Màn thật mở popup lịch sử thay đổi của đơn (prototype không dựng).' })}><History size={14} /></button>
                    </div>
                  </td>
                </tr>
              ))}
              {!rows.length && (
                <tr><td colSpan={12} className={`${erp.td} text-center text-slate-400 py-6`}>No data to display</td></tr>
              )}
            </tbody>
          </table>
        </div>
        <div className="flex items-center justify-between px-3 py-2 border-t border-slate-200 text-[12px] text-slate-500">
          <span>Page 1 of 1 ({rows.length} items)</span>
          <span className="flex items-center gap-1.5">Page size:<select className={erp.input} defaultValue="10">{[10, 20, 50].map((n) => <option key={n}>{n}</option>)}</select></span>
        </div>
      </Panel>

      {popup && <StaffingPopup key={popup.mode === 'create' ? 'new' : popup.id + popup.mode} state={popup} onClose={() => setPopup(null)} toast={show} />}
      {confirm && <Confirm state={confirm} onClose={() => setConfirm(null)} />}
      {node}
    </ErpPage>
  );
};
