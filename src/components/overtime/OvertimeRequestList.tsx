/**
 * OvertimeRequestList — khối danh sách "Đơn làm thêm giờ" + popup (nhúng trong Timekeeping › Quản lý Đơn từ).
 * TO-BE theo CR-20261207-001 (D-01…D-39). Bố cục, nhãn cột, nút giữ như màn đang chạy (TotalRequestsComponent / OvertimeRequestComponent / OvertimeCruComponent);
 * phần đổi: bỏ nhóm cột Accountant, thêm "Huỷ duyệt", duyệt thay, cảnh báo, nhiều dòng OT cho một người, lọc theo ngày làm OT…
 * Không dựng: phân trang, kéo nhóm cột, xuất Excel thật, tải file thật (file đính kèm là tên file giả).
 */
import React, { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, Ban, Check, Clock, Eye, Paperclip, Pencil, Plus, RotateCcw, Save, Search, Send, Trash2, X, XCircle } from 'lucide-react';
import { Btn, FolderTabs, FormRow, Panel, Tag, erp } from '../erp/Erp';

/** Constants.TimeOptions: 00:00, 00:30 … 24:00 (bước 30 phút). */
const TIME_OPTIONS = Array.from({ length: 49 }, (_, i) => `${String(Math.floor(i / 2)).padStart(2, '0')}:${i % 2 ? '30' : '00'}`);
import { ConfirmState, Modal, StatusTag } from './OtUi';
import { HourlyInput, PackageInput, Res, useOvertime } from '../../overtime/OvertimeContext';
import {
  HourlyRow,
  OtRequest,
  OtUser,
  PROJECTS,
  ST,
  canCancelApproval,
  canSeeRequest,
  capWarnings,
  dmy,
  emp,
  hasPerm,
  hhmm,
  hodInScope,
  hourlyDateText,
  isMine,
  isPendingFor,
  isRejected,
  mixWarnings,
  money,
  num2,
  parseHhmm,
  permOrAdmin,
  project,
  resignError,
  splitOvertime,
  splitTotal,
  stepFor,
  userName,
} from '../../overtime/overtime';
import { execOrgOf, hodViewOnly, orgName } from '../../overtime/overtime';

/** D-19: tiền hiện thống nhất, không số lẻ, kèm ₫. */
const vnd = (n: number) => `${money(n)} ₫`;

type Scope = 'all' | 'mine' | 'pending';
type PopupState = { mode: 'create' } | { mode: 'edit' | 'view'; id: string };
type Toast = (r: Res) => boolean;

// =====================================================================================================
// Popup (OvertimeCruComponent)
// =====================================================================================================
interface HRow {
  /** D-17: một người có thể có nhiều dòng — dòng đầu uid = mã nhân sự, dòng thêm = mã#n. */
  uid: string;
  employeeId: string;
  checked: boolean;
  date: string;
  start: string;
  end: string;
  /** Cột Overtime Hours: số giờ được tính OT sau khi chia khung (D-01); null = dòng chưa lưu. */
  hours: number | null;
}
interface PRow {
  employeeId: string;
  checked: boolean;
  amount: string;
}

const OtPopup: React.FC<{ state: PopupState; onClose: () => void; toast: Toast; ask: (c: ConfirmState) => void }> = ({ state, onClose, toast, ask }) => {
  const { viewer, requests, saveHourly, savePackage, decide, requestApprove, cancelApproval } = useOvertime();
  const current = state.mode === 'create' ? undefined : requests.find((r) => r.id === state.id);
  const view = state.mode === 'view';
  const [kind, setKind] = useState<'Hourly' | 'Package'>(current?.kind ?? 'Hourly');
  const [projectId, setProjectId] = useState(current?.projectId ?? '');
  const [description, setDescription] = useState(current?.description ?? '');
  const [files, setFiles] = useState<string[]>(current?.files ?? []);
  const [fileError, setFileError] = useState(false);
  const [startDate, setStartDate] = useState(current?.kind === 'Package' ? current.startDate : '');
  const [endDate, setEndDate] = useState(current?.kind === 'Package' ? current.endDate : '');
  const [packageAmount, setPackageAmount] = useState(current?.kind === 'Package' && current.packageAmount !== null ? String(current.packageAmount) : '');
  const [dateError, setDateError] = useState<string[]>([]);

  // OnHourlyProjectChanged / OnPackageProjectChanged: nạp thành viên dự án, điền dòng đã lưu, tích sẵn người đã có trong đơn
  const buildH = (pid: string): HRow[] =>
    (project(pid)?.members ?? []).flatMap((id) => {
      const saved = current?.kind === 'Hourly' ? current.rows.filter((r) => r.employeeId === id) : [];
      if (!saved.length) return [{ uid: id, employeeId: id, checked: false, date: '', start: '', end: '', hours: null }];
      return saved.map((r, i) => ({ uid: i ? `${id}#${i + 1}` : id, employeeId: id, checked: true, date: r.date, start: hhmm(r.start), end: hhmm(r.end), hours: r.hours }));
    });
  const buildP = (pid: string): PRow[] =>
    (project(pid)?.members ?? []).map((id) => {
      const saved = current?.kind === 'Package' ? current.assignments.find((a) => a.employeeId === id) : undefined;
      return { employeeId: id, checked: !!saved, amount: saved?.amount != null ? String(saved.amount) : '' };
    });
  const [hRows, setHRows] = useState<HRow[]>(() => buildH(current?.projectId ?? ''));
  const [pRows, setPRows] = useState<PRow[]>(() => buildP(current?.projectId ?? ''));
  // Dòng đang sửa + bản lưu để Cancel
  const [hEdit, setHEdit] = useState<{ id: string; backup: HRow } | null>(null);
  const [pEdit, setPEdit] = useState<{ id: string; backup: PRow } | null>(null);

  const changeProject = (pid: string) => {
    setProjectId(pid);
    setHRows(buildH(pid));
    setPRows(buildP(pid));
    setHEdit(null);
    setPEdit(null);
  };
  const changeKind = (k: 'Hourly' | 'Package') => {
    // OnTabChanged ⇒ ResetHourlyState + ResetPackageState
    setKind(k);
    setProjectId('');
    setDescription('');
    setFiles([]);
    setFileError(false);
    setDateError([]);
    setHRows([]);
    setPRows([]);
    setHEdit(null);
    setPEdit(null);
    setStartDate('');
    setEndDate('');
    setPackageAmount('');
  };

  // Mã đang hoạt động, không gồm mã staffing (D-24); khi sửa giữ lại mã của đơn dù đã ngừng
  const projectOptions = PROJECTS.filter((p) => (p.state === 'InProgress' && !p.staffing) || p.id === current?.projectId);
  const setH = (uid: string, patch: Partial<HRow>) => setHRows((l) => l.map((x) => (x.uid === uid ? { ...x, ...patch } : x)));
  const setP = (id: string, patch: Partial<PRow>) => setPRows((l) => l.map((x) => (x.employeeId === id ? { ...x, ...patch } : x)));

  // ---- Sửa dòng OT giờ
  const cancelHRow = () => {
    if (hEdit) setH(hEdit.id, { date: hEdit.backup.date, start: hEdit.backup.start, end: hEdit.backup.end });
    setHEdit(null);
  };
  const editHRow = (r: HRow) => {
    if (hEdit) cancelHRow();
    setHEdit({ id: r.uid, backup: { ...r } });
  };
  const toRow = (r: HRow): HourlyRow => {
    const start = parseHhmm(r.start)!;
    const end = parseHhmm(r.end)!;
    const split = splitOvertime(r.date, start, end);
    return { employeeId: r.employeeId, date: r.date, start, end, hours: splitTotal(split), split };
  };
  const saveHRow = () => {
    const r = hRows.find((x) => x.uid === hEdit?.id);
    if (!r) return;
    const s = parseHhmm(r.start);
    const e = parseHhmm(r.end);
    if (!r.date || s === null || e === null) return void toast({ ok: false, msg: 'Ngày, giờ bắt đầu và giờ kết thúc không được để trống!' });
    if (s >= e) return void toast({ ok: false, msg: 'Giờ bắt đầu phải nhỏ hơn giờ kết thúc!' });
    const resigned = resignError(r.employeeId, r.date);
    if (resigned) return void toast({ ok: false, msg: resigned });
    // D-01: hiện đúng số giờ được tính OT; không có giờ nào được tính thì chặn
    const hours = toRow(r).hours;
    if (!(hours > 0)) return void toast({ ok: false, msg: 'Khung giờ đã chọn không có giờ nào được tính OT.' });
    // D-17: các dòng của cùng một người không được chồng giờ trong cùng ngày
    const clash = hRows.some((x) => x.uid !== r.uid && x.employeeId === r.employeeId && x.hours !== null && x.date === r.date && parseHhmm(x.start)! < e && s < parseHhmm(x.end)!);
    if (clash) return void toast({ ok: false, msg: `Các dòng OT của ${emp(r.employeeId)?.name} ngày ${dmy(r.date)} bị trùng giờ.` });
    setH(r.uid, { hours, checked: true });
    setHEdit(null);
    toast({ ok: true, msg: 'Lưu dòng phân công thành công!' });
  };
  const clearHRow = (r: HRow) => {
    if (hEdit) cancelHRow();
    // Người có nhiều dòng: xoá hẳn dòng; chỉ còn một dòng: xoá trắng, bỏ tích, mở ở chế độ sửa
    if (hRows.filter((x) => x.employeeId === r.employeeId).length > 1) {
      setHEdit(null);
      return setHRows((l) => {
        const rest = l.filter((x) => x.uid !== r.uid);
        // dòng đầu của người đó luôn giữ uid = mã nhân sự
        const first = rest.findIndex((x) => x.employeeId === r.employeeId);
        return rest.map((x, i) => (i === first ? { ...x, uid: r.employeeId } : x));
      });
    }
    setHEdit({ id: r.uid, backup: { ...r } });
    setH(r.uid, { date: '', start: '', end: '', hours: null, checked: false });
  };
  /** D-17: thêm một dòng OT nữa cho cùng nhân sự (ngày khác / khung giờ khác / phần qua đêm). */
  const addHRow = (r: HRow) => {
    if (hEdit) cancelHRow();
    const n = hRows.filter((x) => x.employeeId === r.employeeId).length + 1;
    let uid = `${r.employeeId}#${n}`;
    while (hRows.some((x) => x.uid === uid)) uid += 'x';
    const added: HRow = { uid, employeeId: r.employeeId, checked: true, date: '', start: '', end: '', hours: null };
    setHRows((l) => {
      const last = l.map((x) => x.employeeId).lastIndexOf(r.employeeId);
      return [...l.slice(0, last + 1), added, ...l.slice(last + 1)];
    });
    setHEdit({ id: uid, backup: { ...added } });
  };

  // ---- Sửa dòng OT gói
  const cancelPRow = () => {
    if (pEdit) setP(pEdit.id, { amount: pEdit.backup.amount });
    setPEdit(null);
  };

  const submit = (statusId: number) => {
    const errs: string[] = [];
    if (!projectId) errs.push('Vui lòng chọn mã dự án!');
    // D-27: lưu nháp không cần file; gửi duyệt phải có ít nhất 1 file
    const needFile = statusId === ST.REQUESTED && !files.length;
    if (needFile) errs.push('Vui lòng đính kèm ít nhất một file trước khi gửi duyệt!');
    setFileError(needFile);
    if (errs.length) return toast({ ok: false, msg: errs.join('\n') });

    if (kind === 'Hourly') {
      const picked = hRows.filter((r) => r.checked);
      const names = (rs: HRow[]) => [...new Set(rs.map((r) => emp(r.employeeId)?.name ?? ''))].join(', ');
      if (hEdit && picked.some((r) => r.uid === hEdit.id)) return toast({ ok: false, msg: 'Vui lòng lưu dòng phân công trước khi gửi đơn!' });
      const unsaved = picked.filter((r) => r.hours === null);
      if (unsaved.length) return toast({ ok: false, msg: `Vui lòng lưu dòng phân công trước! (${names(unsaved)})` });
      if (!picked.length) return toast({ ok: false, msg: 'Vui lòng chọn ít nhất một nhân sự!' });
      const input: HourlyInput = { id: current?.id ?? '', projectId, description, files, rows: picked.map(toRow) };
      if (toast(saveHourly(input, statusId))) onClose();
    } else {
      // [Required] StartDate, EndDate (DataAnnotationsValidator)
      const de = [...(!startDate ? ['The StartDate field is required.'] : []), ...(!endDate ? ['The EndDate field is required.'] : [])];
      setDateError(de);
      if (de.length) return;
      const input: PackageInput = {
        id: current?.id ?? '',
        projectId,
        description,
        files,
        startDate,
        endDate,
        packageAmount: packageAmount === '' ? null : Number(packageAmount),
        assignments: pRows.filter((r) => r.checked).map((r) => ({ employeeId: r.employeeId, amount: r.amount === '' ? null : Number(r.amount) })),
      };
      if (toast(savePackage(input, statusId))) onClose();
    }
  };

  // Nút duyệt ở chân popup: đóng popup rồi mới hỏi xác nhận
  const act = (message: string, withNote: boolean, run: (note: string) => Res) => {
    onClose();
    ask({ message, withNote, noteRequired: withNote, run: (note) => void toast(run(note)) });
  };

  const title = state.mode === 'create' ? 'Tạo đơn làm thêm giờ' : state.mode === 'edit' ? 'Sửa đơn làm thêm giờ' : 'Chi tiết đơn làm thêm giờ';
  // Chân popup dùng cùng điều kiện với nút trên lưới
  const step = view && current ? stepFor(viewer, current) : null;
  const approveStep = step === 'hr' ? 'hr' : step === 'hod' || step === 'hodBehalf' ? 'hod' : null;
  const stepLabel = step === 'hr' ? 'HR ' : '';
  const behalf = step === 'hodBehalf' ? ' (duyệt thay HOD)' : '';

  const footer = (
    <>
      {current && approveStep && (
        <>
          <Btn variant="primary" icon={Check} data-testid="ot-pop-approve" onClick={() => act(`Bạn có chắc muốn duyệt bản ghi này?${behalf}`, false, () => decide(current.id, approveStep, true))}>
            {stepLabel}Approve{behalf}
          </Btn>
          <Btn variant="danger" icon={Ban} data-testid="ot-pop-reject" onClick={() => act(`Bạn có chắc muốn từ chối bản ghi này?${behalf}`, true, (n) => decide(current.id, approveStep, false, n))}>
            {stepLabel}Reject{behalf}
          </Btn>
        </>
      )}
      {view && current && canCancelApproval(viewer, current) && (
        <Btn variant="danger" icon={RotateCcw} data-testid="ot-pop-cancel-approval" onClick={() => act('Huỷ duyệt đơn này? Đơn sẽ về trạng thái bị từ chối để người tạo sửa và gửi lại.', true, (n) => cancelApproval(current.id, n))}>
          Huỷ duyệt
        </Btn>
      )}
      {view && current && step === 'owner' && (
        <Btn variant="primary" data-testid="ot-pop-request" onClick={() => act('Gửi bản ghi này đi duyệt?', false, () => requestApprove(current.id))}>Request</Btn>
      )}
      <Btn onClick={onClose}>Cancel</Btn>
      {!view && (
        <>
          <Btn variant="primary" data-testid="ot-save-request" onClick={() => submit(ST.REQUESTED)}>Save and request</Btn>
          <Btn variant="primary" data-testid="ot-save-draft" onClick={() => submit(ST.DRAFT)}>Save to draft</Btn>
        </>
      )}
    </>
  );

  const p = project(projectId);
  const iconBtn = 'p-1 rounded-[3px] text-slate-600 hover:bg-slate-100 hover:text-[#1f5fa8]';
  const shownKind = view ? current?.kind : kind;
  const rejected = !!current && isRejected(current);

  // ---- Cảnh báo (không chặn)
  const liveRows: HourlyRow[] = view ? (current?.kind === 'Hourly' ? current.rows : []) : hRows.filter((r) => r.checked && r.hours !== null).map(toRow);
  // D-15, D-37: người tạo thấy khi nhập, HOD / HR thấy khi duyệt
  const caps = shownKind === 'Hourly' ? capWarnings(current?.id ?? '', liveRows, requests) : [];
  // D-34: chỉ người duyệt (HOD của khối, HR, Admin) thấy
  const isApprover = !!current && (hodInScope(viewer, current.projectId) || permOrAdmin(viewer, 'OverTime.HRApprove'));
  const mix = view && current && isApprover ? mixWarnings(current, requests) : [];
  const warnings = [...caps, ...mix];

  const fileBlock = (
    <FormRow label="Attach Files" error={fileError ? 'Vui lòng đính kèm ít nhất một file trước khi gửi duyệt!' : undefined} hint="Bắt buộc khi gửi duyệt (lưu nháp không cần). Đính kèm xác nhận / yêu cầu OT của khách hàng hoặc quản lý. jpg, jpeg, png, gif, bmp, webp, pdf, xls, xlsx, xlsm — tối đa 5 MB / file" className="sm:col-span-2">
      <div className="flex flex-wrap items-center gap-1.5">
        <Btn icon={Paperclip} data-testid="ot-add-file" onClick={() => setFiles((f) => [...f, `tai-lieu-${f.length + 1}.pdf`])}>Upload Attachments</Btn>
        {files.map((f) => (
          <Tag key={f} cls="bg-slate-50 border-slate-300 text-slate-700">
            {f}
            <button className="ml-1 text-slate-400 hover:text-rose-600" onClick={() => setFiles((l) => l.filter((x) => x !== f))}>×</button>
          </Tag>
        ))}
      </div>
    </FormRow>
  );

  return (
    <Modal title={title} onClose={onClose} footer={footer} testId="ot-popup">
      {state.mode === 'create' && (
        <FolderTabs
          tabs={[
            { key: 'Hourly', label: 'OT theo giờ' },
            { key: 'Package', label: 'OT theo gói' },
          ]}
          value={kind}
          onChange={changeKind}
        />
      )}

      {view && current ? (
        <>
          <div className="grid grid-cols-2 gap-x-6">
            <div className="space-y-1.5">
              <div><span className="text-slate-500">Project Code: </span><b className={erp.code}>{p?.code}</b></div>
              {current.kind === 'Package' && <div><span className="text-slate-500">End Date: </span><b>{dmy(current.endDate)}</b></div>}
            </div>
            <div className="space-y-1.5">
              {current.kind === 'Package' && <div><span className="text-slate-500">Start Date: </span><b>{dmy(current.startDate)}</b></div>}
              <div><span className="text-slate-500">Project Name: </span><b>{p?.name}</b></div>
              {current.kind === 'Package' && <div><span className="text-slate-500">Package Amount: </span><b>{current.packageAmount !== null ? vnd(current.packageAmount) : ''}</b></div>}
            </div>
          </div>
          <div>
            <p className="text-slate-500 font-semibold">Description</p>
            <p>{current.description}</p>
          </div>
          {/* D-18: cả OT giờ và OT gói đều hiện lý do + người từ chối */}
          {rejected && (
            <div data-testid="ot-reject-reason" className="border border-rose-200 bg-rose-50 rounded-[3px] px-3 py-2">
              <p className="text-slate-500 font-semibold">Reject Reason</p>
              <p>{current.note}</p>
              <p className="mt-1 text-slate-600">
                Rejected By: <b>{userName(current.rejectBy)}</b>
                {current.rejectLevel && ` (${current.rejectLevel})`}
              </p>
            </div>
          )}
          <div>
            <b>Files :</b>
            {current.files.map((f) => (
              <div key={f} className="flex items-center gap-1.5 text-[#1f5fa8]"><Paperclip size={12} /> {f}</div>
            ))}
          </div>
        </>
      ) : (
        <div className="grid sm:grid-cols-2 gap-x-6 gap-y-2">
          <FormRow label="Project Code" required>
            <select className={erp.inputFull} value={projectId} onChange={(e) => changeProject(e.target.value)} data-testid="ot-project">
              <option value="" />
              {projectOptions.map((x) => (
                <option key={x.id} value={x.id}>{x.code}</option>
              ))}
            </select>
          </FormRow>
          <span />
          {kind === 'Package' && (
            <>
              <FormRow label="Start Date" required error={dateError.find((e) => e.includes('StartDate'))}>
                <input type="date" className={erp.inputFull} value={startDate} onChange={(e) => setStartDate(e.target.value)} data-testid="ot-start-date" />
              </FormRow>
              <FormRow label="End Date" required error={dateError.find((e) => e.includes('EndDate'))}>
                <input type="date" className={erp.inputFull} value={endDate} onChange={(e) => setEndDate(e.target.value)} data-testid="ot-end-date" />
              </FormRow>
              <FormRow label="Package Amount (VND)" required hint="Tổng Amount của các nhân sự được chọn không vượt Package Amount.">
                <input type="number" min={0} className={erp.inputFull} placeholder="Enter Package Amount" value={packageAmount} onChange={(e) => setPackageAmount(e.target.value)} data-testid="ot-package-amount" />
              </FormRow>
              <span />
            </>
          )}
          {fileBlock}
          <FormRow label="Description" className="sm:col-span-2">
            <textarea className={`${erp.inputFull} h-14 py-1.5`} placeholder="Enter Description" value={description} onChange={(e) => setDescription(e.target.value)} data-testid="ot-description" />
          </FormRow>
        </div>
      )}

      {warnings.length > 0 && (
        <div className="border border-amber-300 bg-amber-50 rounded-[3px] px-3 py-2 text-amber-900" data-testid="ot-warnings">
          <p className="flex items-center gap-1.5 font-semibold"><AlertTriangle size={14} /> Cảnh báo (vẫn cho lưu / duyệt)</p>
          <ul className="list-disc pl-5">
            {warnings.map((w) => (
              <li key={w}>{w}</li>
            ))}
          </ul>
        </div>
      )}

      {shownKind === 'Hourly' && (
        <ul className="list-disc pl-5 text-[12px] text-slate-600" data-testid="ot-rule-notes">
          <li>Overtime Hours là số giờ được tính OT: ngày thường không tính giờ trong 08:00–17:30; Thứ 7, Chủ nhật, ngày lễ trừ nghỉ trưa 12:00–13:30.</li>
          <li>Ngày thường chỉ tính OT khi nhân sự đã làm đủ 8 giờ trong ngày (không kể nghỉ trưa; nghỉ phép có lương tính như đã làm) — người duyệt kiểm tra.</li>
          <li>Một nhân sự có thể có nhiều dòng; OT qua đêm nhập hai dòng (đến 24:00 và từ 00:00 ngày hôm sau).</li>
        </ul>
      )}

      <Panel title="Assignments" noPad>
        <div className="overflow-auto">
          {shownKind === 'Hourly' ? (
            <table className={erp.table} data-testid="ot-assign-hourly">
              <thead>
                <tr>
                  {!view && <th className={`${erp.th} w-8`} />}
                  <th className={erp.th}>Employee Code</th>
                  <th className={erp.th}>Employee Name</th>
                  <th className={erp.th}>Role</th>
                  <th className={erp.th}>Date</th>
                  <th className={erp.th}>StartTime</th>
                  <th className={erp.th}>EndTime</th>
                  <th className={erp.th}>Overtime Hours</th>
                  {!view && <th className={erp.th}>Actions</th>}
                </tr>
              </thead>
              <tbody>
                {/* Chi tiết: chỉ các dòng đã lưu của đơn; Overtime Hours = số đã lưu (tổng giờ sau khi chia khung) */}
                {view && current?.kind === 'Hourly' &&
                  current.rows.map((r, i) => (
                    <tr key={i} className={erp.tr}>
                      <td className={erp.td}>{emp(r.employeeId)?.code}</td>
                      <td className={erp.td}>{emp(r.employeeId)?.name}</td>
                      <td className={erp.td}>{emp(r.employeeId)?.role}</td>
                      <td className={`${erp.td} text-center`}>{dmy(r.date)}</td>
                      <td className={`${erp.td} text-center`}>{hhmm(r.start)}</td>
                      <td className={`${erp.td} text-center`}>{hhmm(r.end)}</td>
                      <td className={`${erp.td} ${erp.num}`} data-testid={`ot-v-hours-${r.employeeId}${current.rows.findIndex((x) => x.employeeId === r.employeeId) === i ? '' : `-${i}`}`}>{num2(r.hours)}</td>
                    </tr>
                  ))}
                {!view &&
                  hRows.map((r) => {
                    const editing = hEdit?.id === r.uid;
                    return (
                      <tr key={r.uid} className={erp.tr}>
                        <td className={`${erp.td} text-center`}>
                          <input type="checkbox" checked={r.checked} onChange={(ev) => setH(r.uid, { checked: ev.target.checked })} data-testid={`ot-h-check-${r.uid}`} />
                        </td>
                        <td className={erp.td}>{emp(r.employeeId)?.code}</td>
                        <td className={erp.td}>{emp(r.employeeId)?.name}</td>
                        <td className={erp.td}>{emp(r.employeeId)?.role}</td>
                        <td className={`${erp.td} text-center`}>
                          {editing ? <input type="date" className={`${erp.input} w-36`} value={r.date} onChange={(ev) => setH(r.uid, { date: ev.target.value })} data-testid={`ot-h-date-${r.uid}`} /> : dmy(r.date)}
                        </td>
                        <td className={`${erp.td} text-center`}>
                          {editing ? (
                            <select className={`${erp.input} w-28`} value={r.start} onChange={(ev) => setH(r.uid, { start: ev.target.value })} data-testid={`ot-h-start-${r.uid}`}>
                              <option value="">Select time</option>
                              {TIME_OPTIONS.map((t) => (
                                <option key={t} value={t}>{t}</option>
                              ))}
                            </select>
                          ) : r.start}
                        </td>
                        <td className={`${erp.td} text-center`}>
                          {editing ? (
                            <select className={`${erp.input} w-28`} value={r.end} onChange={(ev) => setH(r.uid, { end: ev.target.value })} data-testid={`ot-h-end-${r.uid}`}>
                              <option value="">Select time</option>
                              {TIME_OPTIONS.map((t) => (
                                <option key={t} value={t}>{t}</option>
                              ))}
                            </select>
                          ) : r.end}
                        </td>
                        <td className={`${erp.td} ${erp.num}`} data-testid={`ot-h-hours-${r.uid}`}>{r.hours !== null ? num2(r.hours) : ''}</td>
                        <td className={`${erp.td} text-center whitespace-nowrap`}>
                          {editing ? (
                            <>
                              <button title="Save" className={iconBtn} onClick={saveHRow} data-testid={`ot-h-save-${r.uid}`}><Save size={14} /></button>
                              <button title="Cancel" className={iconBtn} onClick={cancelHRow}><XCircle size={14} /></button>
                            </>
                          ) : (
                            <>
                              <button title="Edit" className={iconBtn} onClick={() => editHRow(r)} data-testid={`ot-h-edit-${r.uid}`}><Pencil size={14} /></button>
                              <button title="Clear" className={iconBtn} onClick={() => clearHRow(r)} data-testid={`ot-h-clear-${r.uid}`}><Trash2 size={14} /></button>
                              <button title="Thêm dòng OT cho nhân sự này" className={iconBtn} onClick={() => addHRow(r)} data-testid={`ot-h-add-${r.employeeId}`}><Plus size={14} /></button>
                            </>
                          )}
                        </td>
                      </tr>
                    );
                  })}
              </tbody>
            </table>
          ) : (
            <table className={erp.table} data-testid="ot-assign-package">
              <thead>
                <tr>
                  {!view && <th className={`${erp.th} w-8`} />}
                  <th className={erp.th}>Employee Code</th>
                  <th className={erp.th}>Employee Name</th>
                  <th className={erp.th}>Role</th>
                  <th className={erp.th}>TechStack</th>
                  <th className={erp.th}>{view ? 'Amount' : 'Amount (VND)'}</th>
                  {!view && <th className={erp.th}>Actions</th>}
                </tr>
              </thead>
              <tbody>
                {/* Chi tiết OT gói: liệt kê MỌI thành viên dự án, người có trong đơn mới có số tiền */}
                {view && current?.kind === 'Package' &&
                  (project(current.projectId)?.members ?? []).map((id) => {
                    const a = current.assignments.find((x) => x.employeeId === id);
                    return (
                      <tr key={id} className={erp.tr}>
                        <td className={erp.td}>{emp(id)?.code}</td>
                        <td className={erp.td}>{emp(id)?.name}</td>
                        <td className={erp.td}>{emp(id)?.role}</td>
                        <td className={erp.td}>{emp(id)?.techStack}</td>
                        <td className={`${erp.td} ${erp.num}`}>{a?.amount != null ? vnd(a.amount) : ''}</td>
                      </tr>
                    );
                  })}
                {!view &&
                  pRows.map((r) => {
                    const editing = pEdit?.id === r.employeeId;
                    return (
                      <tr key={r.employeeId} className={erp.tr}>
                        <td className={`${erp.td} text-center`}>
                          <input type="checkbox" checked={r.checked} onChange={(ev) => setP(r.employeeId, { checked: ev.target.checked })} data-testid={`ot-p-check-${r.employeeId}`} />
                        </td>
                        <td className={erp.td}>{emp(r.employeeId)?.code}</td>
                        <td className={erp.td}>{emp(r.employeeId)?.name}</td>
                        <td className={erp.td}>{emp(r.employeeId)?.role}</td>
                        <td className={erp.td}>{emp(r.employeeId)?.techStack}</td>
                        <td className={`${erp.td} ${erp.num}`}>
                          {editing ? (
                            <input type="number" min={0} className={`${erp.input} w-36 text-right`} value={r.amount} onChange={(ev) => setP(r.employeeId, { amount: ev.target.value })} onKeyUp={(ev) => ev.key === 'Enter' && (setPEdit(null), toast({ ok: true, msg: 'Cập nhật số tiền trọn gói thành công!' }))} data-testid={`ot-p-amount-${r.employeeId}`} />
                          ) : r.amount !== '' ? (
                            vnd(Number(r.amount))
                          ) : (
                            ''
                          )}
                        </td>
                        <td className={`${erp.td} text-center whitespace-nowrap`}>
                          {editing ? (
                            <>
                              <button title="Save" className={iconBtn} data-testid={`ot-p-save-${r.employeeId}`} onClick={() => { setPEdit(null); toast({ ok: true, msg: 'Cập nhật số tiền trọn gói thành công!' }); }}><Save size={14} /></button>
                              <button title="Cancel" className={iconBtn} onClick={cancelPRow}><XCircle size={14} /></button>
                            </>
                          ) : (
                            <button title="Edit" className={iconBtn} data-testid={`ot-p-edit-${r.employeeId}`} onClick={() => { if (pEdit) cancelPRow(); setPEdit({ id: r.employeeId, backup: { ...r } }); }}><Pencil size={14} /></button>
                          )}
                        </td>
                      </tr>
                    );
                  })}
              </tbody>
            </table>
          )}
        </div>
      </Panel>
    </Modal>
  );
};

// =====================================================================================================
// Thẻ nhóm + danh sách (TotalRequestsComponent + OvertimeRequestComponent)
// =====================================================================================================
/** Số trên thẻ "Đơn làm thêm giờ": Y/c của tôi (đơn mình tạo + đơn có tên mình), Cần phê duyệt; canCreate = có quyền OverTime.Create (D-09). */
export const overtimeRequestCounts = (viewer: OtUser, requests: OtRequest[]) => {
  const base = requests.filter((r) => canSeeRequest(viewer, r));
  return { my: base.filter((r) => isMine(viewer, r)).length, pending: base.filter((r) => isPendingFor(viewer, r)).length, canCreate: hasPerm(viewer, 'OverTime.Create') };
};

export const ListTab: React.FC<{ toast: Toast; ask: (c: ConfirmState) => void; initialScope?: Scope; createTick?: number; onClose?: () => void }> = ({ toast, ask, initialScope = 'all', createTick = 0, onClose }) => {
  const { viewer, requests, decide, requestApprove, removeRequest, cancelApproval } = useOvertime();
  const [scope, setScope] = useState<Scope>(initialScope);
  // Bấm badge trên thẻ ⇒ đổi phạm vi, xoá lọc ngày (OpenGroup)
  useEffect(() => {
    setScope(initialScope);
    setFrom('');
    setTo('');
  }, [initialScope]);
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [search, setSearch] = useState('');
  const [popup, setPopup] = useState<PopupState | null>(null);
  // Nút + trên thẻ ⇒ mở form tạo (ShowCreate)
  useEffect(() => {
    if (createTick > 0) setPopup({ mode: 'create' });
  }, [createTick]);

  const base = useMemo(() => requests.filter((r) => canSeeRequest(viewer, r)), [requests, viewer]);
  const mine = base.filter((r) => isMine(viewer, r));
  const pending = base.filter((r) => isPendingFor(viewer, r));
  const rows = (scope === 'mine' ? mine : scope === 'pending' ? pending : base)
    // D-19: Từ ngày / Đến ngày lọc theo ngày làm OT cho cả hai loại (OT giờ: có dòng nằm trong khoảng; OT gói: Start – End Date giao với khoảng)
    .filter((r) => {
      if (!from && !to) return true;
      const inRange = (a: string, b: string) => (!from || b >= from) && (!to || a <= to);
      return r.kind === 'Hourly' ? r.rows.some((x) => inRange(x.date, x.date)) : inRange(r.startDate, r.endDate);
    })
    .filter((r) => !search || [r.code, project(r.projectId)?.code, userName(r.creatorId), r.description].join(' ').toLowerCase().includes(search.toLowerCase()))
    // Sắp theo Request Date giảm dần (nháp chưa có Request Date thì theo ngày tạo)
    .slice()
    .sort((a, b) => (b.requestDate ?? b.creationTime).localeCompare(a.requestDate ?? a.creationTime));
  const canCreate = hasPerm(viewer, 'OverTime.Create');

  const icon = 'p-1 rounded-[3px] text-slate-600 hover:bg-slate-100 hover:text-[#1f5fa8]';
  const approveBtns = (r: OtRequest, step: 'hod' | 'hr', label: string, behalf = '') => (
    <>
      <button title={`${label} Approve${behalf}`} className={icon} data-testid={`ot-approve-${r.id}`} onClick={() => ask({ message: `Bạn có chắc muốn duyệt bản ghi này?${behalf}`, run: () => void toast(decide(r.id, step, true)) })}>
        <Check size={14} />
      </button>
      <button title={`${label} Reject${behalf}`} className={icon} data-testid={`ot-reject-${r.id}`} onClick={() => ask({ message: `Bạn có chắc muốn từ chối bản ghi này?${behalf}`, withNote: true, noteRequired: true, run: (n) => void toast(decide(r.id, step, false, n)) })}>
        <Ban size={14} />
      </button>
    </>
  );
  const scopeBtn = (k: Scope, label: string) => (
    <button
      key={k}
      onClick={() => setScope(k)}
      data-testid={`ot-scope-${k}`}
      className={`h-8 px-3 border text-[12px] font-semibold first:rounded-l-[3px] last:rounded-r-[3px] -ml-px first:ml-0 ${scope === k ? 'bg-[#1f5fa8] border-[#184c88] text-white' : 'bg-white border-slate-300 text-slate-600 hover:bg-slate-50'}`}
    >
      {label}
    </button>
  );

  return (
    <>
      <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-sm" data-testid="rq-detail">
        <div className="flex items-start justify-between gap-3 px-6 py-4 border-b border-gray-100 bg-[#fafbfc]">
          <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
            <h3 className="flex items-center gap-2 text-[16px] font-bold text-gray-800"><Clock size={17} color="#e8830c" /> Đơn làm thêm giờ</h3>
            <div className="flex">
              {scopeBtn('all', 'Tất cả')}
              {scopeBtn('mine', `${mine.length} Y/c của tôi`)}
              {scopeBtn('pending', `${pending.length} Cần phê duyệt`)}
            </div>
            <label className="flex items-center gap-1 text-[12px] text-slate-600">Từ ngày<input type="date" className={erp.input} value={from} onChange={(e) => setFrom(e.target.value)} data-testid="ot-from" /></label>
            <label className="flex items-center gap-1 text-[12px] text-slate-600">Đến ngày<input type="date" className={erp.input} value={to} onChange={(e) => setTo(e.target.value)} data-testid="ot-to" /></label>
            {(from || to) && (
              <button title="Xóa bộ lọc" className="text-slate-400 hover:text-rose-600" onClick={() => { setFrom(''); setTo(''); }}><XCircle size={16} /></button>
            )}
          </div>
          <button title="Đóng" className="text-slate-400 hover:text-slate-700" onClick={onClose} data-testid="rq-close"><X size={18} /></button>
        </div>
        <div className="flex flex-wrap items-center gap-2 px-3 py-2 border-b border-slate-200">
          {canCreate && (
            <Btn variant="primary" icon={Plus} data-testid="ot-add" onClick={() => setPopup({ mode: 'create' })}>Add New</Btn>
          )}
          <Btn onClick={() => toast({ ok: true, msg: 'Màn thật xuất lưới ra file ExportResult.xlsx (prototype không tạo file).' })}>Export to XLSX</Btn>
          <span className="ml-auto relative">
            <Search size={13} className="absolute left-2 top-2.5 text-slate-400" />
            <input className={`${erp.input} pl-7 w-56`} placeholder="Text to search..." value={search} onChange={(e) => setSearch(e.target.value)} />
          </span>
        </div>
        <div className="px-3 py-2 text-[12px] text-slate-400 border-b border-slate-200 bg-slate-50">Drag a column header here to group by that column</div>
        <div className="overflow-auto">
          <table className={erp.table} data-testid="ot-grid">
            <thead>
              <tr>
                <th className={erp.th} rowSpan={2}>#</th>
                <th className={erp.th} rowSpan={2}>OT Code</th>
                <th className={erp.th} rowSpan={2}>OT Type</th>
                <th className={erp.th} rowSpan={2}>Project Code</th>
                <th className={erp.th} rowSpan={2}>CreationBy</th>
                <th className={erp.th} rowSpan={2}>CreationTime</th>
                <th className={erp.th} rowSpan={2}>Description</th>
                <th className={erp.th} rowSpan={2}>OT Date / Duration</th>
                <th className={erp.th} rowSpan={2}>Package Amount</th>
                <th className={erp.th} rowSpan={2}>Request Date</th>
                <th className={erp.th} colSpan={3}>HOD</th>
                <th className={erp.th} colSpan={3}>HR</th>
                <th className={erp.th} rowSpan={2}>Actions</th>
              </tr>
              <tr>
                {['HOD', 'HR'].map((g) => (
                  <React.Fragment key={g}>
                    <th className={erp.th}>Approve By</th>
                    <th className={erp.th}>Approve Date</th>
                    <th className={erp.th}>Status</th>
                  </React.Fragment>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((r, i) => {
                const step = stepFor(viewer, r);
                return (
                  <tr key={r.id} className={erp.tr} data-testid={`ot-row-${r.id}`}>
                    <td className={`${erp.td} text-center`}>{i + 1}</td>
                    <td className={`${erp.td} ${erp.code} whitespace-nowrap`}>{r.code}</td>
                    <td className={`${erp.td} text-center`}>
                      <Tag cls={r.kind === 'Hourly' ? 'bg-sky-50 border-sky-300 text-sky-700' : 'bg-indigo-50 border-indigo-300 text-indigo-700'}>{r.kind === 'Hourly' ? 'Hourly OT' : 'Package OT'}</Tag>
                    </td>
                    <td className={`${erp.td} whitespace-nowrap`}>
                      {project(r.projectId)?.code}
                      {execOrgOf(project(r.projectId)) !== project(r.projectId)?.orgId && (
                        <span className="block text-[10.5px] text-violet-700" title={`Đơn vị sở hữu: ${orgName(project(r.projectId)?.orgId)} · Đơn vị thực hiện: ${orgName(execOrgOf(project(r.projectId)))} — HOD đơn vị thực hiện duyệt`}>
                          Thực hiện: {orgName(execOrgOf(project(r.projectId)))}
                        </span>
                      )}
                      {hodViewOnly(viewer, r.projectId) && <Tag cls="bg-slate-50 border-slate-300 text-slate-600">Chỉ xem · khối gốc</Tag>}
                    </td>
                    <td className={`${erp.td} whitespace-nowrap`}>{userName(r.creatorId)}</td>
                    <td className={erp.td}>{dmy(r.creationTime)}</td>
                    <td className={`${erp.td} min-w-[200px]`}>{r.description}</td>
                    {/* D-19: OT giờ hiện ngày / giờ làm OT */}
                    <td className={`${erp.td} whitespace-nowrap`} data-testid={`ot-date-${r.id}`}>
                      {r.kind === 'Package' ? `${dmy(r.startDate)} - ${dmy(r.endDate)}` : hourlyDateText(r)}
                    </td>
                    <td className={`${erp.td} ${erp.num}`}>{r.kind === 'Package' && r.packageAmount !== null ? vnd(r.packageAmount) : '-'}</td>
                    <td className={erp.td}>{dmy(r.requestDate)}</td>
                    <td className={`${erp.td} whitespace-nowrap`} data-testid={`ot-hod-by-${r.id}`}>{userName(r.approveBy)}{r.approveBy && r.approveOnBehalf ? ' (duyệt thay)' : ''}</td>
                    <td className={erp.td}>{dmy(r.approveDate)}</td>
                    <td className={erp.td} data-testid={`ot-st-${r.id}`}><StatusTag id={r.statusId} /></td>
                    <td className={`${erp.td} whitespace-nowrap`}>{userName(r.hrApproveBy)}</td>
                    <td className={erp.td}>{dmy(r.hrApproveDate)}</td>
                    <td className={erp.td} data-testid={`ot-hr-${r.id}`}><StatusTag id={r.hrStatusId} /></td>
                    <td className={`${erp.td} whitespace-nowrap`}>
                      <div className="flex items-center gap-0.5">
                        <button title="View" className={icon} data-testid={`ot-view-${r.id}`} onClick={() => setPopup({ mode: 'view', id: r.id })}><Eye size={14} /></button>
                        {step === 'owner' && (
                          <>
                            <button title="Edit" className={icon} data-testid={`ot-edit-${r.id}`} onClick={() => setPopup({ mode: 'edit', id: r.id })}><Pencil size={14} /></button>
                            <button title="Delete" className={icon} data-testid={`ot-delete-${r.id}`} onClick={() => ask({ message: 'Bạn có chắc muốn xóa bản ghi này?', run: () => void toast(removeRequest(r.id)) })}><Trash2 size={14} /></button>
                            <button title="Request" className={icon} data-testid={`ot-request-${r.id}`} onClick={() => ask({ message: 'Gửi bản ghi này đi duyệt?', run: () => void toast(requestApprove(r.id)) })}><Send size={14} /></button>
                          </>
                        )}
                        {step === 'hod' && approveBtns(r, 'hod', 'HOD')}
                        {step === 'hodBehalf' && approveBtns(r, 'hod', 'HOD', ' (duyệt thay HOD)')}
                        {step === 'hr' && approveBtns(r, 'hr', 'HR')}
                        {canCancelApproval(viewer, r) && (
                          <button title="Huỷ duyệt" className={icon} data-testid={`ot-cancel-approval-${r.id}`} onClick={() => ask({ message: 'Huỷ duyệt đơn này? Đơn sẽ về trạng thái bị từ chối để người tạo sửa và gửi lại.', withNote: true, noteRequired: true, run: (n) => void toast(cancelApproval(r.id, n)) })}>
                            <RotateCcw size={14} />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
              {!rows.length && (
                <tr><td colSpan={17} className={`${erp.td} text-center text-slate-400 py-6`}>No data to display</td></tr>
              )}
            </tbody>
          </table>
        </div>
        <div className="flex items-center justify-between px-3 py-2 border-t border-slate-200 text-[12px] text-slate-500">
          <span>Page 1 of 1 ({rows.length} items)</span>
          <span className="flex items-center gap-1.5">Page size:<select className={erp.input} defaultValue="10">{[10, 20, 50, 100].map((n) => <option key={n}>{n}</option>)}</select></span>
        </div>
      </div>
      {popup && <OtPopup key={popup.mode === 'create' ? 'new' : popup.id + popup.mode} state={popup} onClose={() => setPopup(null)} toast={toast} ask={ask} />}
    </>
  );
};
