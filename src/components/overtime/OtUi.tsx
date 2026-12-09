/** OtUi — thành phần dùng chung của các màn Overtime (popup, xác nhận, thông báo, "Xem với tư cách"). */
import React, { useCallback, useState } from 'react';
import { Eye, X } from 'lucide-react';
import { Btn, Tag, erp } from '../erp/Erp';
import { ST_CLS, ST_NAME, USERS, orgName } from '../../overtime/overtime';
import { Res, useOvertime } from '../../overtime/OvertimeContext';

export const StatusTag: React.FC<{ id: number | null }> = ({ id }) => (id ? <Tag cls={ST_CLS[id]}>{ST_NAME[id]}</Tag> : <span className="text-slate-400">—</span>);

export const Modal: React.FC<{ title: React.ReactNode; onClose: () => void; children: React.ReactNode; footer?: React.ReactNode; width?: string; testId?: string }> = ({
  title,
  onClose,
  children,
  footer,
  width = 'max-w-6xl',
  testId,
}) => (
  <div className="fixed inset-0 z-[100] bg-slate-900/40 flex items-center justify-center p-4">
    <div className={`bg-white rounded-[4px] shadow-xl w-full ${width} border border-slate-300 flex flex-col max-h-[90vh]`} data-testid={testId}>
      <div className="flex items-center justify-between px-4 h-10 bg-[#1e3a5f] text-white rounded-t-[4px] shrink-0">
        <h3 className="text-[13px] font-bold">{title}</h3>
        <button onClick={onClose} className="text-white/80 hover:text-white" aria-label="Đóng">
          <X size={16} />
        </button>
      </div>
      <div className="p-4 overflow-auto text-[12.5px] space-y-3">{children}</div>
      {footer && <div className="flex flex-wrap justify-end gap-2 px-4 py-2.5 border-t border-slate-200 bg-slate-50 rounded-b-[4px] shrink-0">{footer}</div>}
    </div>
  </div>
);

/** Hộp xác nhận (PopupConfirm.ShowAsync / ShowConfirmWithNoteAsync). */
export interface ConfirmState {
  message: string;
  withNote?: boolean;
  /** Bắt buộc nhập ghi chú mới bấm được OK (D-18, D-20). */
  noteRequired?: boolean;
  run: (note: string) => void;
}
export const Confirm: React.FC<{ state: ConfirmState; onClose: () => void }> = ({ state, onClose }) => {
  const [note, setNote] = useState('');
  return (
    <div className="fixed inset-0 z-[120] bg-slate-900/40 flex items-center justify-center p-4">
      <div className="bg-white rounded-[4px] shadow-xl w-full max-w-md border border-slate-300" data-testid="ot-confirm">
        <div className="px-4 py-3 text-[13px] font-semibold text-slate-800">{state.message}</div>
        {state.withNote && (
          <div className="px-4 pb-2">
            <textarea className={`${erp.inputFull} h-20 py-1.5`} placeholder={state.noteRequired ? 'Lý do (bắt buộc)' : 'Note'} value={note} onChange={(e) => setNote(e.target.value)} data-testid="ot-confirm-note" />
          </div>
        )}
        <div className="flex justify-end gap-2 px-4 py-2.5 border-t border-slate-200 bg-slate-50 rounded-b-[4px]">
          <Btn onClick={onClose}>Cancel</Btn>
          <Btn
            variant="primary"
            data-testid="ot-confirm-ok"
            disabled={!!state.noteRequired && !note.trim()}
            onClick={() => {
              state.run(note);
              onClose();
            }}
          >
            OK
          </Btn>
        </div>
      </div>
    </div>
  );
};

/** Thông báo kiểu toastr. */
export const useToast = () => {
  const [toast, setToast] = useState<Res | null>(null);
  const show = useCallback((r: Res) => {
    setToast(r);
    window.setTimeout(() => setToast((t) => (t === r ? null : t)), 4500);
    return r.ok;
  }, []);
  const node = toast && (
    <div
      className={`fixed top-16 right-4 z-[130] max-w-md px-3 py-2 rounded-[3px] border text-[12.5px] font-semibold shadow whitespace-pre-line ${toast.ok ? 'bg-emerald-50 border-emerald-300 text-emerald-800' : 'bg-rose-50 border-rose-300 text-rose-800'}`}
      data-testid="ot-toast"
      data-ok={toast.ok ? '1' : '0'}
    >
      {toast.msg}
      {toast.info && <div className="mt-1 pt-1 border-t border-current/20 font-normal text-slate-600" data-testid="ot-toast-info">(Hệ thống làm ngầm, không hiện trên màn) {toast.info}</div>}
    </div>
  );
  return { show, node };
};

/** "Xem với tư cách" — chỉ có ở prototype; hệ thống thật dùng tài khoản đang đăng nhập. */
export const ViewerBar: React.FC<{ extra?: React.ReactNode }> = ({ extra }) => {
  const { viewer, setViewerId } = useOvertime();
  return (
    <div className="bg-[#fff8e1] border border-amber-300 rounded-[4px] px-3 py-2 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[12px]" data-testid="ot-viewer-bar">
      <span className="inline-flex items-center gap-1.5 font-semibold text-amber-800">
        <Eye size={13} /> Xem với tư cách (chỉ có ở prototype)
      </span>
      <select className={erp.input} value={viewer.id} onChange={(e) => setViewerId(Number(e.target.value))} data-testid="ot-viewer">
        {USERS.map((u) => (
          <option key={u.id} value={u.id}>
            {u.name} — {u.title}
          </option>
        ))}
      </select>
      <span className="text-slate-600">
        Vai trò: <b>{viewer.roles.join(', ')}</b>
        {viewer.divisionId ? (
          <>
            {' '}
            · Khối: <b>{orgName(viewer.divisionId)}</b> · Phòng ban: <b>{orgName(viewer.departmentId)}</b>
          </>
        ) : null}
      </span>
      <span className="text-slate-600">
        Quyền: <b>{viewer.perms.map((p) => p.replace('OverTime.', '')).join(', ')}</b>
      </span>
      {extra}
    </div>
  );
};
