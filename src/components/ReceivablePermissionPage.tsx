/**
 * ReceivablePermissionPage — "Phân quyền Công nợ phải thu" (yêu cầu 07/12/2026).
 *
 * Giả lập nhóm quyền "Công nợ phải thu" của màn Phân quyền (Quản trị › Vai trò) — KHÔNG có màn thiết lập nhắc công nợ riêng:
 *  - Ma trận Vai trò × Quyền: Xem công nợ dự án phụ trách · Xem toàn bộ · Ghi · Nhận email nhắc (Sắp đến hạn / Đến hạn / Quá hạn).
 *  - Ai nhận email nào là do quyền; bỏ tích ở mọi vai trò ⇒ loại email đó không gửi. Lịch gửi cố định (5 ngày · đúng ngày hạn · Thứ 2, Thứ 5).
 *  - "Email nhắc theo phân quyền": chọn ngày ⇒ xem trước các email hệ thống sẽ gửi theo ma trận đang sửa (prototype không gửi thật).
 * ViewerSelect ("Xem với tư cách") dùng ở màn Tổng hợp để thử phạm vi xem — hệ thống thật dùng tài khoản đang đăng nhập.
 */
import React, { useMemo, useState } from 'react';
import { AlertTriangle, BellRing, Eye, Mail, RotateCcw, Save, ShieldCheck, Users, X } from 'lucide-react';
import { useBusinessProjects } from '../business/BusinessProjectContext';
import { todayIso, useReceivables } from '../business/ReceivableContext';
import {
  DEFAULT_PERMS,
  MAIL_KINDS,
  MAIL_LABEL,
  MAIL_PERM,
  MAIL_WHEN,
  MailKind,
  PERM_LABEL,
  PROJECT_ROLES,
  PermMatrix,
  PlannedMail,
  REC_PERMS,
  REC_ROLES,
  ROLE_FIELD,
  ROLE_LABEL,
  ROLE_SHORT,
  RecPerm,
  RecRole,
  SEND_TIME,
  allPeople,
  kindRunsOn,
  mailWithoutView,
  membersOf,
  permApplies,
  planDay,
  weekdayLabel,
} from '../business/receivablePermission';
import { Btn, ErpTitleBar, Panel, Tag, erp } from './erp/Erp';

import { PagedRows } from './erp/Paging';
type Flash = (msg: string, kind?: 'ok' | 'error') => void;
const fmt = (v: number) => Math.round(v || 0).toLocaleString('en-US');
const dmy = (d: string) => (d ? d.split('-').reverse().join('/') : '');
export const MAIL_CLS: Record<MailKind, string> = {
  soon: 'bg-amber-50 text-amber-800 border-amber-200',
  due: 'bg-sky-50 text-sky-800 border-sky-200',
  overdue: 'bg-rose-50 text-rose-700 border-rose-200',
};

/** Ô chọn "Xem với tư cách" — chỉ có ở prototype để thử phân quyền. */
export const ViewerSelect: React.FC = () => {
  const { viewer, setViewer } = useReceivables();
  const { projects } = useBusinessProjects();
  const people = useMemo(() => allPeople(projects), [projects]);
  return (
    <label className="inline-flex items-center gap-1.5 text-slate-600 min-w-0 max-md:flex-1" title="Chỉ có ở prototype — để thử phân quyền. Hệ thống thật dùng tài khoản đang đăng nhập.">
      <Eye size={13} className="shrink-0" /> <span className="whitespace-nowrap max-md:hidden">Xem với tư cách</span>
      <select value={viewer} onChange={(e) => setViewer(e.target.value)} className={`${erp.input} h-7 max-md:h-9 max-w-[260px] max-md:max-w-none max-md:flex-1 min-w-0`} data-testid="rec-viewer">
        {people.map((p) => (
          <option key={p.name} value={p.name}>
            {p.name} — {p.roles.map((r) => ROLE_SHORT[r]).join(', ')}
          </option>
        ))}
      </select>
    </label>
  );
};

/** Xem trước nội dung 1 email nhắc. */
const MailPreview: React.FC<{ m: PlannedMail; onClose: () => void }> = ({ m, onClose }) => (
  <div className="fixed inset-0 z-[110] bg-slate-900/40 flex items-center justify-center p-4" onMouseDown={onClose}>
    <div className="bg-white rounded-[4px] shadow-xl w-full max-w-3xl border border-slate-300" onMouseDown={(e) => e.stopPropagation()} data-testid="mail-preview">
      <div className="flex items-center justify-between px-4 h-10 bg-[#1e3a5f] text-white rounded-t-[4px]">
        <h3 className="text-[13px] font-bold flex items-center gap-2">
          <Mail size={14} /> Xem trước email nhắc công nợ — {MAIL_LABEL[m.kind]}
        </h3>
        <button onClick={onClose} className="text-white/80 hover:text-white">
          <X size={16} />
        </button>
      </div>
      <div className="p-4 space-y-3 text-[12.5px] max-h-[70vh] overflow-auto">
        <div className="grid grid-cols-[70px_1fr] gap-y-1 text-slate-700">
          <span className="text-slate-500">Từ</span>
          <span>iMIS · Công nợ phải thu</span>
          <span className="text-slate-500">Đến</span>
          <span>
            {m.toName} &lt;{m.toEmail}&gt; · {m.roles.map((r) => ROLE_SHORT[r]).join(', ')}
          </span>
          <span className="text-slate-500">Tiêu đề</span>
          <b>{m.subject}</b>
        </div>
        <div className="border border-slate-200 rounded-[3px] p-3 space-y-2.5">
          <p>Kính gửi Anh/Chị,</p>
          <p>{m.intro}</p>
          {m.rows.map((x, i) => {
            const st = x.lateDays > 0 ? `Quá hạn ${x.lateDays} ngày` : x.lateDays === 0 ? 'Đến hạn hôm nay' : `Còn ${-x.lateDays} ngày`;
            const fields: [string, string, string][] = [
              ['Mã dự án', x.projectCode, ''],
              ['Tên dự án', x.projectName, ''],
              ['Số hóa đơn', x.invoiceNo, ''],
              ['Nội dung', x.content, ''],
              ['Hạn thanh toán', dmy(x.dueDate), ''],
              ['Còn phải thu (VNĐ)', fmt(x.remaining), 'font-bold'],
              ['Tình trạng', st, `font-bold ${x.lateDays > 0 ? 'text-rose-700' : x.lateDays === 0 ? 'text-orange-600' : 'text-amber-600'}`],
            ];
            return (
              <div key={x.recId} className="border border-slate-200 border-l-4 border-l-[#1e3a5f] rounded-[3px]">
                <div className="px-3 py-1.5 bg-slate-50 font-bold">Công nợ {i + 1}</div>
                <dl className="grid grid-cols-[150px_1fr]">
                  {fields.map(([label, value, cls]) => (
                    <React.Fragment key={label}>
                      <dt className="px-3 py-1.5 text-slate-500 border-t border-slate-100">{label}</dt>
                      <dd className={`px-3 py-1.5 border-t border-slate-100 ${cls}`}>{value}</dd>
                    </React.Fragment>
                  ))}
                </dl>
              </div>
            );
          })}
          <div className="flex justify-between px-3 py-2 bg-slate-50 border border-slate-300 rounded-[3px] font-bold">
            <span>TỔNG ({m.rows.length} công nợ)</span>
            <span>{fmt(m.total)} VNĐ</span>
          </div>
          <p className="text-[#1f5fa8] underline">Xem tại iMIS › Quản trị dự án &amp; Tài chính › Công nợ phải thu</p>
          <p className="text-[11px] text-slate-500">
            Email tự động từ iMIS. Anh/chị nhận email này vì có quyền "Nhận email nhắc công nợ — {MAIL_LABEL[m.kind]}" ({m.scopeAll ? 'toàn bộ công nợ' : 'công nợ các dự án, khối mình phụ trách'}).
          </p>
        </div>
      </div>
      <div className="flex justify-end gap-2 px-4 py-2.5 border-t border-slate-200 bg-slate-50 rounded-b-[4px]">
        <Btn onClick={onClose}>Đóng</Btn>
      </div>
    </div>
  </div>
);

export const PermissionScreen: React.FC<{ onBack: () => void; flash: Flash }> = ({ onBack, flash }) => {
  const { perms, savePerms, items } = useReceivables();
  const { projects } = useBusinessProjects();
  const [draft, setDraft] = useState<PermMatrix>(perms);
  const [date, setDate] = useState(todayIso());
  const [open, setOpen] = useState<PlannedMail | null>(null);
  const dirty = JSON.stringify(draft) !== JSON.stringify(perms);
  const toggle = (role: RecRole, perm: RecPerm) => setDraft((d) => ({ ...d, [role]: { ...d[role], [perm]: !d[role][perm] } }));
  const plan = useMemo(() => planDay(date, items, projects, draft), [date, items, projects, draft]);
  const back = () => (!dirty || window.confirm('Phân quyền đang sửa chưa lưu. Bỏ thay đổi?')) && onBack();
  const th = `${erp.th} text-center`;
  return (
    <>
      <ErpTitleBar
        crumbs={['Quản trị dự án & Tài chính', 'Công nợ phải thu', 'Phân quyền']}
        title="Phân quyền Công nợ phải thu"
        onBack={back}
        backLabel="Tổng hợp công nợ"
        actions={
          <>
            {dirty && <Tag cls="bg-amber-50 text-amber-800 border-amber-200">Chưa lưu</Tag>}
            <Btn icon={RotateCcw} onClick={() => setDraft(DEFAULT_PERMS)} data-testid="perm-default">
              Mặc định
            </Btn>
            <Btn variant="primary" icon={Save} disabled={!dirty} onClick={() => (savePerms(draft), flash('Đã lưu phân quyền Công nợ phải thu — áp dụng cho phạm vi xem và email nhắc từ lần gửi tiếp theo'))} data-testid="perm-save">
              Lưu phân quyền
            </Btn>
          </>
        }
      />
      <div className="flex items-start gap-2 px-3 py-2 border border-sky-200 bg-sky-50/70 rounded-[4px] text-[12px] text-sky-900">
        <ShieldCheck size={14} className="shrink-0 mt-0.5" />
        <span>
          Đây là nhóm quyền <b>Công nợ phải thu</b> của màn <b>Phân quyền</b> (Quản trị › Vai trò). Ai xem công nợ nào và ai nhận email nhắc đều cấp theo quyền của vai trò — <b>không có màn thiết lập nhắc công nợ riêng</b>. Giám đốc khối, AM, Sale của
          dự án nào thì xem (và nhận email nhắc) công nợ của dự án đó; Giám đốc khối xem thêm mọi công nợ của khối mình.
        </span>
      </div>

      <Panel
        title="Quyền theo vai trò"
        icon={ShieldCheck}
        noPad
        footer={`Lịch gửi email cố định: Sắp đến hạn — ${MAIL_WHEN.soon.toLowerCase()}; Đến hạn — ${MAIL_WHEN.due.toLowerCase()}; Quá hạn — ${MAIL_WHEN.overdue.toLowerCase()}. Giờ gửi ${SEND_TIME}. Bỏ tích một loại email ở mọi vai trò ⇒ loại email đó không gửi. Trong email mỗi người chỉ có công nợ thuộc phạm vi xem của mình.`}
      >
        <div className="overflow-auto">
          <table className={erp.table} data-testid="perm-table">
            <thead>
              <tr>
                <th className={`${erp.th} border-l-0 text-left`} rowSpan={2}>
                  Vai trò
                </th>
                <th className={`${erp.th} text-left`} rowSpan={2}>
                  Thành viên
                </th>
                <th className={th} colSpan={2}>
                  Xem công nợ
                </th>
                <th className={th} rowSpan={2}>
                  {PERM_LABEL.write}
                </th>
                <th className={th} colSpan={3}>
                  <span className="inline-flex items-center gap-1">
                    <BellRing size={12} /> Nhận email nhắc công nợ
                  </span>
                </th>
              </tr>
              <tr>
                <th className={th}>Dự án phụ trách</th>
                <th className={th}>Toàn bộ</th>
                {MAIL_KINDS.map((k) => (
                  <th key={k} className={th} title={MAIL_WHEN[k]}>
                    {MAIL_LABEL[k]}
                    <div className="font-normal text-[10.5px] text-slate-500 whitespace-normal max-w-[150px] mx-auto">{MAIL_WHEN[k]}</div>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {REC_ROLES.map((role) => {
                const mem = membersOf(role, projects);
                const byProject = PROJECT_ROLES.includes(role);
                return (
                  <tr key={role} className="hover:bg-slate-50">
                    <td className={`${erp.td} border-l-0 font-semibold whitespace-nowrap`}>
                      {ROLE_LABEL[role]}
                      {mailWithoutView(draft, role) && (
                        <div className="flex items-center gap-1 font-normal text-[11px] text-amber-700" data-testid={`perm-warn-${role}`}>
                          <AlertTriangle size={11} /> Chưa có quyền xem ⇒ không nhận được email
                        </div>
                      )}
                    </td>
                    <td className={`${erp.td} text-slate-600 max-w-[340px]`}>
                      {byProject ? (
                        <span title={mem.join(', ')}>
                          <Users size={12} className="inline -mt-0.5 mr-1 text-slate-400" />
                          Tự lấy theo trường "{ROLE_FIELD[role]}" ở Danh sách dự án · {mem.length} người{role === 'gdk' && ' · xem cả khối mình'}
                        </span>
                      ) : (
                        mem.join(', ')
                      )}
                    </td>
                    {REC_PERMS.map((perm) => (
                      <td key={perm} className={`${erp.td} text-center`}>
                        {permApplies(role, perm) ? (
                          <input type="checkbox" checked={draft[role][perm]} onChange={() => toggle(role, perm)} title={`${ROLE_LABEL[role]} — ${PERM_LABEL[perm]}`} data-testid={`perm-${role}-${perm}`} />
                        ) : (
                          <span className="text-slate-300" title="Vai trò không gắn với dự án">
                            —
                          </span>
                        )}
                      </td>
                    ))}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Panel>

      <Panel
        title={`Email nhắc theo phân quyền — ${weekdayLabel(date)} ${dmy(date)} (${plan.length} email)`}
        icon={Mail}
        noPad
        actions={
          <label className="inline-flex items-center gap-1.5 text-[12px] text-slate-600">
            Ngày
            <input type="date" value={date} onChange={(e) => e.target.value && setDate(e.target.value)} className={`${erp.input} h-7`} data-testid="perm-date" />
          </label>
        }
        footer="Xem trước theo phân quyền đang sửa trên màn này — prototype không gửi email thật. 1 email / người nhận / loại. Gửi cả Thứ 7, Chủ nhật, ngày lễ; công nợ Dự thu cũng được nhắc. Email của người nhận lấy từ tài khoản iMIS (ở đây là email mẫu)."
      >
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 px-3 py-1.5 border-b border-slate-200 text-[11.5px] text-slate-600">
          {MAIL_KINDS.map((k) => (
            <span key={k} className="inline-flex items-center gap-1">
              <Tag cls={MAIL_CLS[k]}>{MAIL_LABEL[k]}</Tag>
              {!kindRunsOn(k, date) ? (
                <span className="text-slate-400">không gửi ngày này (chỉ Thứ 2, Thứ 5)</span>
              ) : !REC_ROLES.some((r) => draft[r][MAIL_PERM[k]]) ? (
                <span className="text-slate-400">chưa vai trò nào được cấp ⇒ không gửi</span>
              ) : (
                <b>{plan.filter((m) => m.kind === k).length} email</b>
              )}
            </span>
          ))}
        </div>
        <div className="overflow-auto max-h-[46vh]">
          <table className={erp.table} data-testid="perm-plan">
            <thead className="sticky top-0">
              <tr>
                {['#', 'Loại email', 'Người nhận', 'Email', 'Vai trò', 'Phạm vi', 'Số công nợ', 'Còn phải thu (VNĐ)', ''].map((h, i) => (
                  <th key={i} className={`${erp.th} ${i === 0 ? 'border-l-0' : ''} ${i >= 6 && i <= 7 ? 'text-right' : 'text-left'}`}>
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              <PagedRows rows={plan} render={(m, i) => (
                <tr key={`${m.kind}-${m.toName}`} className="hover:bg-slate-50">
                  <td className={`${erp.td} border-l-0 text-center`}>{i + 1}</td>
                  <td className={erp.td}>
                    <Tag cls={MAIL_CLS[m.kind]}>{MAIL_LABEL[m.kind]}</Tag>
                  </td>
                  <td className={`${erp.td} whitespace-nowrap`}>{m.toName}</td>
                  <td className={`${erp.td} text-slate-600`}>{m.toEmail}</td>
                  <td className={erp.td}>{m.roles.map((r) => ROLE_SHORT[r]).join(', ')}</td>
                  <td className={`${erp.td} whitespace-nowrap`}>{m.scopeAll ? 'Toàn bộ' : `${new Set(m.rows.map((x) => x.projectCode)).size} dự án phụ trách / thuộc khối`}</td>
                  <td className={`${erp.td} text-right`}>{m.rows.length}</td>
                  <td className={`${erp.td} text-right font-semibold`}>{fmt(m.total)}</td>
                  <td className={`${erp.td} text-center`}>
                    <button type="button" className="text-[#1f5fa8] hover:underline" onClick={() => setOpen(m)} data-testid={`perm-plan-view-${i}`}>
                      Xem
                    </button>
                  </td>
                </tr>
              )} />
              {!plan.length && (
                <tr>
                  <td colSpan={9} className={`${erp.td} border-x-0 py-8 text-center text-slate-400`}>
                    Không có email nhắc nào cho ngày {dmy(date)}.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </Panel>
      {open && <MailPreview m={open} onClose={() => setOpen(null)} />}
    </>
  );
};
