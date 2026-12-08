/**
 * Công nợ phải thu › Thiết lập nhắc công nợ (email).
 *  Tab 1 · Quy tắc gửi: Sắp đến hạn (≤ N ngày) · Đến hạn (đúng ngày) · Quá hạn (các thứ trong tuần) — giờ gửi, người nhận, tiêu đề, lời dẫn.
 *  Tab 2 · Người nhận & phân quyền: nhóm Tài chính, nhóm BOD (email cố định); GĐK / AM / GĐKD theo Danh sách dự án (email theo tên);
 *          bật/tắt "GĐK, AM, GĐKD chỉ xem công nợ dự án mình phụ trách".
 *  Tab 3 · Lịch gửi: chọn ngày ⇒ danh sách email sẽ gửi (gộp 1 email / người / quy tắc), xem trước, gửi ngay; lịch 14 ngày tới.
 *  Tab 4 · Nhật ký gửi: các email đã gửi (tự động theo lịch hoặc gửi tay).
 * Email trong prototype là giả lập (không gửi thật). Địa chỉ email là email mẫu — thay bằng email thật.
 */
import React, { useMemo, useState } from 'react';
import { AlertCircle, BellRing, CalendarClock, CalendarDays, Clock, Eye, History, Mail, Plus, RotateCcw, Save, Search, Send, ShieldCheck, Trash2, Users, X } from 'lucide-react';
import { useBusinessProjects, matchProject } from '../business/BusinessProjectContext';
import { todayIso, useReceivables } from '../business/ReceivableContext';
import {
  ALL_ROLES,
  DEFAULT_SETTINGS,
  PlannedMail,
  ROLE_FIELD,
  ROLE_LABEL,
  ROLE_SHORT,
  RULE_KEYS,
  RULE_LABEL,
  RemindContact,
  RemindMail,
  RemindRole,
  RemindRule,
  RemindSettings,
  RuleKey,
  TEMPLATE_VARS,
  WEEKDAYS,
  addDaysIso,
  allProjectPeople,
  emailOf,
  emailOk,
  planDay,
  rolesIn,
  suggestEmail,
  visibleFor,
  weekdayLabel,
} from '../business/receivableReminder';
import { Btn, ErpTitleBar, FolderTabs, Panel, Tag, erp } from './erp/Erp';

type Flash = (msg: string, kind?: 'ok' | 'error') => void;
const USER = 'Kế toán công nợ';
const fmt = (v: number) => Math.round(v || 0).toLocaleString('en-US');
const dmy = (d: string) => (d ? d.split('-').reverse().join('/') : '');
const dt = (iso: string) => {
  const d = new Date(iso);
  return `${dmy(iso.slice(0, 10))} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
};
export const RULE_CLS: Record<RuleKey, string> = {
  soon: 'bg-amber-50 text-amber-800 border-amber-300',
  due: 'bg-sky-50 text-sky-800 border-sky-300',
  overdue: 'bg-rose-50 text-rose-700 border-rose-300',
};
const ROLE_CLS: Record<RemindRole, string> = {
  gdk: 'bg-indigo-50 text-indigo-700 border-indigo-200',
  am: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  gdkd: 'bg-teal-50 text-teal-700 border-teal-200',
  finance: 'bg-amber-50 text-amber-800 border-amber-200',
  bod: 'bg-slate-100 text-slate-700 border-slate-300',
};
export const RoleTags: React.FC<{ roles: RemindRole[] }> = ({ roles }) => (
  <span className="inline-flex gap-1 whitespace-nowrap">
    {roles.map((r) => (
      <Tag key={r} cls={ROLE_CLS[r]}>
        {ROLE_SHORT[r]}
      </Tag>
    ))}
  </span>
);

/** Khi nào quy tắc chạy (mô tả ngắn). */
export const ruleTiming = (r: RemindRule) =>
  !r.enabled
    ? 'Đang tắt'
    : r.key === 'soon'
      ? `Còn ≤ ${r.days} ngày đến hạn · ${r.repeatDaily ? 'nhắc lại mỗi ngày' : 'gửi 1 lần'} · ${r.time}`
      : r.key === 'due'
        ? `Đúng ngày đến hạn · ${r.time}`
        : `${r.weekdays.length ? WEEKDAYS.filter((w) => r.weekdays.includes(w.d)).map((w) => w.label).join(', ') : 'Chưa chọn ngày'} hằng tuần · ${r.time}`;

// ==========================================================================
// Xem trước email
// ==========================================================================
export const MailPreview: React.FC<{ m: Pick<RemindMail, 'rule' | 'toName' | 'toEmail' | 'roles' | 'subject' | 'intro' | 'rows' | 'total' | 'runDate'> & { at?: string; by?: string; missingEmail?: boolean }; onClose: () => void }> = ({ m, onClose }) => (
  <div className="fixed inset-0 z-[120] bg-slate-900/40 flex items-center justify-center p-4" onMouseDown={onClose}>
    <div className="bg-white rounded-[4px] shadow-xl w-full max-w-4xl border border-slate-300 max-h-[90vh] flex flex-col" onMouseDown={(e) => e.stopPropagation()} data-testid="mail-preview">
      <div className="flex items-center justify-between px-4 h-10 bg-[#1e3a5f] text-white rounded-t-[4px] shrink-0">
        <h3 className="text-[13px] font-bold flex items-center gap-2">
          <Mail size={14} /> {m.at ? 'Email đã gửi' : 'Xem trước email'} — {RULE_LABEL[m.rule]}
        </h3>
        <button onClick={onClose} className="text-white/80 hover:text-white">
          <X size={16} />
        </button>
      </div>
      <div className="overflow-auto">
        <div className="grid grid-cols-[90px_1fr] gap-x-3 gap-y-1 px-4 py-3 border-b border-slate-200 bg-slate-50 text-[12.5px]">
          <span className="text-slate-500">Từ</span>
          <span>iMIS · Công nợ phải thu &lt;congno@company.vn&gt;</span>
          <span className="text-slate-500">Đến</span>
          <span className="flex flex-wrap items-center gap-1.5">
            <b>{m.toName}</b> {m.missingEmail ? <span className="text-rose-700">&lt;chưa có email&gt;</span> : <span className="text-slate-600">&lt;{m.toEmail}&gt;</span>} <RoleTags roles={m.roles} />
          </span>
          <span className="text-slate-500">Tiêu đề</span>
          <b className="text-slate-900">{m.subject}</b>
          {m.at && (
            <>
              <span className="text-slate-500">Gửi lúc</span>
              <span>
                {dt(m.at)} · {m.by}
              </span>
            </>
          )}
        </div>
        <div className="px-4 py-3 space-y-3 text-[13px]">
          <p className="whitespace-pre-wrap leading-relaxed">{m.intro}</p>
          <div className="overflow-auto">
          <table className={erp.table}>
            <thead>
              <tr>
                {['#', 'Mã dự án', 'Tên dự án', 'Số hóa đơn', 'Nội dung', 'Hạn TT', 'Còn phải thu (VNĐ)', 'Tình trạng'].map((h) => (
                  <th key={h} className={erp.th}>
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {m.rows.map((x, i) => (
                <tr key={x.recId} className={erp.tr}>
                  <td className={`${erp.td} text-center text-slate-500`}>{i + 1}</td>
                  <td className={`${erp.td} ${erp.code}`}>{x.projectCode}</td>
                  <td className={`${erp.td} min-w-[180px]`}>{x.projectName}</td>
                  <td className={`${erp.td} whitespace-nowrap`}>{x.invoiceNo}</td>
                  <td className={`${erp.td} min-w-[180px]`}>{x.content}</td>
                  <td className={`${erp.td} whitespace-nowrap`}>{dmy(x.dueDate)}</td>
                  <td className={`${erp.td} ${erp.num} font-semibold`}>{fmt(x.remaining)}</td>
                  <td className={`${erp.td} whitespace-nowrap ${x.lateDays > 0 ? 'text-rose-700 font-semibold' : x.lateDays === 0 ? 'text-sky-800 font-semibold' : 'text-amber-800'}`}>
                    {x.lateDays > 0 ? `Quá hạn ${x.lateDays} ngày` : x.lateDays === 0 ? 'Đến hạn hôm nay' : `Còn ${-x.lateDays} ngày`}
                  </td>
                </tr>
              ))}
              <tr className={erp.totalRow}>
                <td className={erp.td} colSpan={6}>
                  Tổng cộng {m.rows.length} công nợ
                </td>
                <td className={`${erp.td} ${erp.num}`}>{fmt(m.total)}</td>
                <td className={erp.td} />
              </tr>
            </tbody>
          </table>
          </div>
          <p className="text-[12px] text-slate-500">
            Chi tiết xem tại iMIS › Quản trị dự án &amp; Tài chính › Công nợ phải thu.
            <br />
            Email gửi tự động từ hệ thống iMIS, vui lòng không trả lời email này.
          </p>
        </div>
      </div>
      <div className="flex justify-end gap-2 px-4 py-2.5 border-t border-slate-200 bg-slate-50 rounded-b-[4px] shrink-0">
        <Btn onClick={onClose}>Đóng</Btn>
      </div>
    </div>
  </div>
);

// ==========================================================================
// Chọn người xem (giả lập phân quyền xem)
// ==========================================================================
export const ViewerSelect: React.FC = () => {
  const { viewer, setViewer, remind } = useReceivables();
  const { projects } = useBusinessProjects();
  const people = useMemo(() => allProjectPeople(projects), [projects]);
  const val = viewer.kind === 'all' ? '' : viewer.name;
  return (
    <label className="inline-flex items-center gap-1.5 text-[12px] text-slate-600">
      <Eye size={13} className="text-slate-400" /> Xem với tư cách
      <select
        value={val}
        onChange={(e) => setViewer(e.target.value ? { kind: 'person', name: e.target.value } : { kind: 'all', name: USER })}
        className={`${erp.input} h-7 cursor-pointer max-w-[260px]`}
        data-testid="rec-viewer"
      >
        <option value="">Kế toán công nợ (xem tất cả)</option>
        <optgroup label="Tài chính · BOD (xem tất cả)">
          {remind.contacts.map((c) => (
            <option key={c.id} value={c.name}>
              {c.name} — {ROLE_LABEL[c.group]}
            </option>
          ))}
        </optgroup>
        <optgroup label="GĐK · AM · GĐKD (chỉ dự án mình phụ trách)">
          {people.map((p) => (
            <option key={p.name} value={p.name}>
              {p.name} — {p.roles.map((r) => ROLE_SHORT[r]).join(', ')}
            </option>
          ))}
        </optgroup>
      </select>
    </label>
  );
};

// ==========================================================================
// Màn thiết lập
// ==========================================================================
type TabKey = 'rules' | 'people' | 'schedule' | 'log';
const chk = 'w-3.5 h-3.5 accent-[#1f5fa8] cursor-pointer';

export const ReminderScreen: React.FC<{ onBack: () => void; flash: Flash; initialTab?: TabKey }> = ({ onBack, flash, initialTab = 'rules' }) => {
  const { items, remind, saveRemind, mails, sentKeys, sendMails } = useReceivables();
  const { projects } = useBusinessProjects();
  const [tab, setTab] = useState<TabKey>(initialTab);
  const [d, setD] = useState<RemindSettings>(remind);
  const [tried, setTried] = useState(false);
  const [preview, setPreview] = useState<(PlannedMail & { at?: string; by?: string }) | null>(null);
  const dirty = JSON.stringify(d) !== JSON.stringify(remind);
  const people = useMemo(() => allProjectPeople(projects), [projects]);

  // ---------- Kiểm tra ----------
  const ruleErr = (r: RemindRule) =>
    !r.enabled
      ? {}
      : {
          days: r.key === 'soon' && !(r.days >= 1 && r.days <= 30) ? 'Từ 1 đến 30 ngày' : '',
          weekdays: r.key === 'overdue' && !r.weekdays.length ? 'Chọn ít nhất 1 ngày trong tuần' : '',
          time: !/^\d{2}:\d{2}$/.test(r.time) ? 'Chọn giờ gửi' : '',
          to: !r.to.length ? 'Chọn ít nhất 1 nhóm người nhận' : '',
          subject: !r.subject.trim() ? 'Nhập tiêu đề' : '',
        };
  const contactErr = (c: RemindContact) => (!c.name.trim() ? 'Nhập tên' : !emailOk(c.email) ? 'Email không hợp lệ' : '');
  const personErr = (name: string) => {
    const e = emailOf(d, name);
    return e && !emailOk(e) ? 'Email không hợp lệ' : '';
  };
  const errCount =
    RULE_KEYS.reduce((n, k) => n + Object.values(ruleErr(d.rules[k])).filter(Boolean).length, 0) +
    d.contacts.filter((c) => contactErr(c)).length +
    people.filter((p) => personErr(p.name)).length;
  const save = () => {
    if (errCount) {
      setTried(true);
      flash(`Còn ${errCount} lỗi cần sửa trước khi lưu`, 'error');
      return;
    }
    saveRemind({ ...d, contacts: d.contacts.map((c) => ({ ...c, name: c.name.trim(), email: c.email.trim() })) });
    setTried(false);
    flash('Đã lưu thiết lập nhắc công nợ — áp dụng từ lần gửi tiếp theo');
  };
  const setRule = (k: RuleKey, patch: Partial<RemindRule>) => setD((x) => ({ ...x, rules: { ...x.rules, [k]: { ...x.rules[k], ...patch } } }));

  // ---------- Lịch gửi ----------
  const [day, setDay] = useState(todayIso());
  const plan = useMemo(() => planDay(day, items, projects, d, sentKeys), [day, items, projects, d, sentKeys]);
  /** 14 ngày tới: mô phỏng gửi lần lượt từng ngày (công nợ đã nhắc "Sắp đến hạn" không nhắc lại). */
  const upcoming = useMemo(() => {
    const sent = new Set<string>(sentKeys);
    return Array.from({ length: 14 }, (_, i) => {
      const date = addDaysIso(todayIso(), i);
      const ps = planDay(date, items, projects, d, sent);
      ps.forEach((m) => m.keys.forEach((k) => sent.add(k)));
      const count = (k: RuleKey) => new Set(ps.filter((m) => m.rule === k).flatMap((m) => m.rows.map((r) => r.recId))).size;
      return { date, soon: count('soon'), due: count('due'), overdue: count('overdue'), mails: ps.length, missing: ps.filter((m) => m.missingEmail).length };
    });
  }, [items, projects, d, sentKeys]);
  const sendNow = () => {
    if (dirty) return flash('Lưu thiết lập trước khi gửi', 'error');
    const n = sendMails(plan, USER);
    flash(n ? `Đã gửi ${n} email nhắc công nợ${plan.some((m) => m.missingEmail) ? ` — bỏ qua ${plan.filter((m) => m.missingEmail).length} người chưa có email` : ''}` : 'Không có email nào để gửi', n ? 'ok' : 'error');
  };

  // ---------- Nhật ký ----------
  const [lq, setLq] = useState('');
  const [lRule, setLRule] = useState<RuleKey | ''>('');
  const logRows = mails.filter((m) => (!lRule || m.rule === lRule) && (!lq.trim() || [m.toName, m.toEmail, m.subject, ...m.rows.map((r) => `${r.projectCode} ${r.invoiceNo}`)].join(' ').toLowerCase().includes(lq.trim().toLowerCase())));

  const ruleCard = (k: RuleKey) => {
    const r = d.rules[k];
    const e = tried ? ruleErr(r) : {};
    const icon = k === 'soon' ? CalendarClock : k === 'due' ? BellRing : AlertCircle;
    return (
      <Panel
        key={k}
        title={
          <span className="flex items-center gap-2">
            {RULE_LABEL[k]} <Tag cls={RULE_CLS[k]}>{ruleTiming(r)}</Tag>
          </span>
        }
        icon={icon}
        actions={
          <label className="inline-flex items-center gap-1.5 text-[12px] font-semibold cursor-pointer">
            <input type="checkbox" className={chk} checked={r.enabled} onChange={(ev) => setRule(k, { enabled: ev.target.checked })} data-testid={`rule-on-${k}`} /> Bật
          </label>
        }
      >
        <div className={`grid lg:grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)] gap-4 ${r.enabled ? '' : 'opacity-50'}`}>
          <div className="space-y-2.5">
            <div className="grid grid-cols-[130px_1fr] items-start gap-2">
              <span className="text-[12px] text-slate-600 pt-1.5">Thời điểm gửi</span>
              <div className="space-y-1.5">
                {k === 'soon' && (
                  <>
                    <div className="flex items-center gap-1.5 text-[12.5px]">
                      Công nợ còn ≤
                      <input type="number" min={1} max={30} value={r.days} disabled={!r.enabled} onChange={(ev) => setRule(k, { days: Number(ev.target.value) })} className={`${erp.input} w-16 text-right`} data-testid="rule-soon-days" />
                      ngày đến hạn
                    </div>
                    {e.days && <span className="block text-[11px] text-rose-600">{e.days}</span>}
                    <label className="flex items-center gap-1.5 text-[12px] cursor-pointer">
                      <input type="checkbox" className={chk} disabled={!r.enabled} checked={r.repeatDaily} onChange={(ev) => setRule(k, { repeatDaily: ev.target.checked })} /> Nhắc lại mỗi ngày đến khi đến hạn
                    </label>
                    <span className="block text-[11px] text-slate-400">
                      {r.repeatDaily ? `Gửi mỗi ngày khi công nợ còn 1–${r.days} ngày đến hạn.` : `Gửi 1 lần khi công nợ vào khoảng ${r.days} ngày trước hạn (công nợ tạo sát hạn vẫn được nhắc).`}
                    </span>
                  </>
                )}
                {k === 'due' && <div className="text-[12.5px] pt-1.5">Đúng ngày đến hạn thanh toán (công nợ chưa thu đủ)</div>}
                {k === 'overdue' && (
                  <>
                    <div className="flex flex-wrap gap-1" data-testid="rule-overdue-days">
                      {WEEKDAYS.map((w) => {
                        const on = r.weekdays.includes(w.d);
                        return (
                          <button
                            key={w.d}
                            type="button"
                            disabled={!r.enabled}
                            onClick={() => setRule(k, { weekdays: on ? r.weekdays.filter((x) => x !== w.d) : [...r.weekdays, w.d] })}
                            className={`h-7 min-w-[38px] px-2 rounded-[3px] border text-[12px] font-semibold ${on ? 'bg-[#1f5fa8] border-[#184c88] text-white' : 'bg-white border-slate-300 text-slate-600 hover:bg-slate-50'}`}
                            title={w.label}
                          >
                            {w.short}
                          </button>
                        );
                      })}
                    </div>
                    {e.weekdays && <span className="block text-[11px] text-rose-600">{e.weekdays}</span>}
                    <span className="block text-[11px] text-slate-400">Mỗi lần gửi liệt kê toàn bộ công nợ đã quá hạn chưa thu đủ.</span>
                  </>
                )}
              </div>
              <span className="text-[12px] text-slate-600 pt-1.5">Giờ gửi</span>
              <div>
                <input type="time" value={r.time} disabled={!r.enabled} onChange={(ev) => setRule(k, { time: ev.target.value })} className={`${erp.input} w-28`} />
                {e.time && <span className="block text-[11px] text-rose-600">{e.time}</span>}
              </div>
              <span className="text-[12px] text-slate-600 pt-1">Người nhận</span>
              <div>
                <div className="flex flex-wrap gap-x-3 gap-y-1" data-testid={`rule-to-${k}`}>
                  {ALL_ROLES.map((role) => (
                    <label key={role} className="inline-flex items-center gap-1.5 text-[12px] cursor-pointer">
                      <input
                        type="checkbox"
                        className={chk}
                        disabled={!r.enabled}
                        checked={r.to.includes(role)}
                        onChange={(ev) => setRule(k, { to: ev.target.checked ? ALL_ROLES.filter((x) => x === role || r.to.includes(x)) : r.to.filter((x) => x !== role) })}
                      />
                      {ROLE_LABEL[role]}
                      {role === 'finance' || role === 'bod' ? <span className="text-slate-400">({d.contacts.filter((c) => c.group === role).length})</span> : <span className="text-slate-400">(của dự án)</span>}
                    </label>
                  ))}
                </div>
                {e.to && <span className="block text-[11px] text-rose-600">{e.to}</span>}
              </div>
            </div>
          </div>
          <div className="space-y-2">
            <label className="block">
              <span className="text-[12px] text-slate-600">Tiêu đề email</span>
              <input value={r.subject} disabled={!r.enabled} onChange={(ev) => setRule(k, { subject: ev.target.value })} className={`${erp.inputFull} mt-0.5`} />
              {e.subject && <span className="block text-[11px] text-rose-600">{e.subject}</span>}
            </label>
            <label className="block">
              <span className="text-[12px] text-slate-600">Lời dẫn (bảng công nợ tự chèn phía sau)</span>
              <textarea value={r.intro} disabled={!r.enabled} onChange={(ev) => setRule(k, { intro: ev.target.value })} rows={4} className={`${erp.inputFull} h-auto py-1.5 mt-0.5 leading-snug`} />
            </label>
          </div>
        </div>
      </Panel>
    );
  };

  const contactTable = (group: 'finance' | 'bod') => {
    const list = d.contacts.filter((c) => c.group === group);
    const upd = (id: string, patch: Partial<RemindContact>) => setD((x) => ({ ...x, contacts: x.contacts.map((c) => (c.id === id ? { ...c, ...patch } : c)) }));
    return (
      <Panel
        title={`Nhóm ${ROLE_LABEL[group]} — nhận toàn bộ công nợ`}
        icon={Users}
        noPad
        actions={
          <Btn icon={Plus} className="h-7" onClick={() => setD((x) => ({ ...x, contacts: [...x.contacts, { id: `${group}-${Date.now()}`, name: '', email: '', group }] }))} data-testid={`add-${group}`}>
            Thêm người
          </Btn>
        }
      >
        <table className={erp.table}>
          <thead>
            <tr>
              <th className={`${erp.th} w-10`}>#</th>
              <th className={erp.th}>Tên hiển thị</th>
              <th className={erp.th}>Email</th>
              <th className={`${erp.th} w-12`} />
            </tr>
          </thead>
          <tbody>
            {list.map((c, i) => {
              const err = tried ? contactErr(c) : '';
              return (
                <tr key={c.id} className={erp.tr}>
                  <td className={`${erp.td} text-center text-slate-500`}>{i + 1}</td>
                  <td className={erp.td}>
                    <input value={c.name} onChange={(ev) => upd(c.id, { name: ev.target.value })} className={`${erp.inputFull} h-7`} placeholder="Tên người nhận" data-testid={`ct-name-${c.id}`} />
                  </td>
                  <td className={erp.td}>
                    <input value={c.email} onChange={(ev) => upd(c.id, { email: ev.target.value })} className={`${erp.inputFull} h-7 ${err ? 'border-rose-400' : ''}`} placeholder="ten@congty.vn" data-testid={`ct-email-${c.id}`} />
                    {err && <span className="block text-[11px] text-rose-600">{err}</span>}
                  </td>
                  <td className={`${erp.td} text-center`}>
                    <button type="button" className="text-slate-400 hover:text-rose-600" title="Bỏ người này" onClick={() => setD((x) => ({ ...x, contacts: x.contacts.filter((y) => y.id !== c.id) }))}>
                      <Trash2 size={14} />
                    </button>
                  </td>
                </tr>
              );
            })}
            {!list.length && (
              <tr>
                <td colSpan={4} className={`${erp.td} text-center text-slate-400 py-3`}>
                  Chưa có người nhận
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </Panel>
    );
  };

  const projCount = (name: string) => new Set(projects.filter((p) => rolesIn(p, name).length).map((p) => p.masterCode)).size;

  return (
    <>
      <ErpTitleBar
        onBack={() => {
          if (dirty && !window.confirm('Thiết lập đang sửa chưa lưu. Bỏ thay đổi?')) return;
          onBack();
        }}
        backLabel="Tổng hợp công nợ"
        crumbs={['Quản trị dự án & Tài chính', 'Công nợ phải thu', 'Thiết lập nhắc công nợ']}
        title={
          <>
            <BellRing size={17} className="text-[#1f5fa8]" /> Thiết lập nhắc công nợ qua email
            {dirty && <Tag cls="bg-amber-50 text-amber-800 border-amber-300">Chưa lưu</Tag>}
          </>
        }
        actions={
          <>
            <Btn icon={RotateCcw} onClick={() => (setD(DEFAULT_SETTINGS), setTried(false))} title="Đưa về thiết lập mặc định (chưa lưu)">
              Mặc định
            </Btn>
            <Btn variant="primary" icon={Save} onClick={save} disabled={!dirty} data-testid="remind-save">
              Lưu thiết lập
            </Btn>
          </>
        }
        meta={[
          ...RULE_KEYS.map((k) => ({ label: RULE_LABEL[k], value: ruleTiming(remind.rules[k]) })),
          { label: 'Tự động gửi', value: remind.autoSend ? 'Bật' : 'Tắt' },
          { label: 'Đã gửi', value: `${mails.length} email` },
        ]}
      />

      <div className="bg-white border border-slate-300 rounded-[4px] overflow-hidden">
        <FolderTabs<TabKey>
          tabs={[
            { key: 'rules', label: 'Quy tắc gửi', icon: CalendarClock },
            { key: 'people', label: 'Người nhận & phân quyền xem', icon: ShieldCheck },
            { key: 'schedule', label: 'Lịch gửi & xem trước', icon: CalendarDays },
            { key: 'log', label: `Nhật ký gửi (${mails.length})`, icon: History },
          ]}
          value={tab}
          onChange={setTab}
        />
        <div className="p-3 space-y-3 bg-[#f6f8fb]">
          {tab === 'rules' && (
            <>
              <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5 bg-white border border-slate-300 rounded-[4px] px-3 py-2 text-[12px]">
                <label className="inline-flex items-center gap-1.5 cursor-pointer font-semibold">
                  <input type="checkbox" className={chk} checked={d.autoSend} onChange={(ev) => setD((x) => ({ ...x, autoSend: ev.target.checked }))} data-testid="remind-auto" /> Tự động gửi theo lịch
                </label>
                <label className="inline-flex items-center gap-1.5 cursor-pointer">
                  <input type="checkbox" className={chk} checked={d.includeForecast} onChange={(ev) => setD((x) => ({ ...x, includeForecast: ev.target.checked }))} /> Nhắc cả công nợ Dự thu (chưa xuất hóa đơn)
                </label>
                <span className="text-slate-500">
                  Chỉ nhắc công nợ còn phải thu &gt; 0. Mỗi lần gửi gộp 1 email / người nhận / quy tắc. Điều chỉnh hạn thanh toán ⇒ nhắc lại theo hạn mới.
                </span>
              </div>
              {RULE_KEYS.map(ruleCard)}
              <div className="bg-white border border-slate-300 rounded-[4px] px-3 py-2 text-[11.5px] text-slate-600">
                <b>Biến dùng trong tiêu đề / lời dẫn:</b>{' '}
                {TEMPLATE_VARS.map((v) => (
                  <span key={v.key} className="inline-block mr-3">
                    <code className="text-[#1f5fa8]">{`{${v.key}}`}</code> {v.desc}
                  </span>
                ))}
              </div>
            </>
          )}

          {tab === 'people' && (
            <>
              <Panel title="Phân quyền xem công nợ" icon={ShieldCheck}>
                <label className="flex items-start gap-2 cursor-pointer text-[12.5px]">
                  <input type="checkbox" className={`${chk} mt-0.5`} checked={d.restrictView} onChange={(ev) => setD((x) => ({ ...x, restrictView: ev.target.checked }))} data-testid="remind-restrict" />
                  <span>
                    <b>Giám đốc khối, AM, Giám đốc kinh doanh chỉ xem công nợ của dự án mình phụ trách</b>
                    <span className="block text-slate-500 text-[12px] mt-0.5">
                      Lấy theo Danh sách dự án: GĐK = trường "{ROLE_FIELD.gdk}", AM = trường "{ROLE_FIELD.am}", GĐKD = trường "{ROLE_FIELD.gdkd}". Kế toán công nợ, nhóm Tài chính và BOD xem toàn bộ. Email nhắc gửi
                      GĐK / AM / GĐKD cũng chỉ liệt kê công nợ dự án của người đó. Thử trên màn Tổng hợp công nợ bằng ô "Xem với tư cách".
                    </span>
                  </span>
                </label>
              </Panel>
              <div className="grid lg:grid-cols-2 gap-3">
                {contactTable('finance')}
                {contactTable('bod')}
              </div>
              <Panel
                title="Người phụ trách dự án — Giám đốc khối · AM · Giám đốc kinh doanh"
                icon={Users}
                noPad
                footer="Danh sách tự lấy từ Danh sách dự án (đổi người phụ trách ở màn dự án). Email để trống ⇒ dùng email gợi ý theo tên (email mẫu) — sửa thành email thật. Xoá trắng ô email ⇒ người này không nhận email."
              >
                <div className="overflow-auto">
<table className={erp.table} data-testid="people-table">
                  <thead>
                    <tr>
                      {['#', 'Họ tên', 'Vai trò', 'Số dự án', 'Công nợ được xem', 'Email nhận nhắc'].map((h) => (
                        <th key={h} className={erp.th}>
                          {h}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {people.map((p, i) => {
                      const e = emailOf(d, p.name);
                      const err = personErr(p.name);
                      const seen = visibleFor({ kind: 'person', name: p.name }, items, projects, { ...d, restrictView: true }).length;
                      return (
                        <tr key={p.name} className={erp.tr}>
                          <td className={`${erp.td} text-center text-slate-500`}>{i + 1}</td>
                          <td className={`${erp.td} font-semibold whitespace-nowrap`}>{p.name}</td>
                          <td className={erp.td}>
                            <RoleTags roles={p.roles} />
                          </td>
                          <td className={`${erp.td} ${erp.num}`}>{projCount(p.name)}</td>
                          <td className={`${erp.td} ${erp.num}`}>{d.restrictView ? seen : <span className="text-slate-500">Tất cả ({items.length})</span>}</td>
                          <td className={`${erp.td} min-w-[260px]`}>
                            <div className="flex items-center gap-1">
                              <input
                                value={e}
                                onChange={(ev) => setD((x) => ({ ...x, emails: { ...x.emails, [p.name]: ev.target.value } }))}
                                className={`${erp.inputFull} h-7 ${err ? 'border-rose-400' : ''} ${!e ? 'bg-rose-50' : ''}`}
                                placeholder="Không nhận email"
                                data-testid={`pe-email-${i}`}
                              />
                              {p.name in d.emails && d.emails[p.name] !== suggestEmail(p.name) && (
                                <button type="button" className="text-slate-400 hover:text-[#1f5fa8] shrink-0" title={`Dùng email gợi ý ${suggestEmail(p.name)}`} onClick={() => setD((x) => { const { [p.name]: _, ...rest } = x.emails; return { ...x, emails: rest }; })}>
                                  <RotateCcw size={13} />
                                </button>
                              )}
                            </div>
                            {err && <span className="block text-[11px] text-rose-600">{err}</span>}
                            {!e && <span className="block text-[11px] text-rose-600">Chưa có email ⇒ không nhận được nhắc</span>}
                          </td>
                        </tr>
                      );
                    })}
                    {!people.length && (
                      <tr>
                        <td colSpan={6} className={`${erp.td} text-center text-slate-400 py-3`}>
                          Danh sách dự án chưa có GĐK / AM / Giám đốc kinh doanh
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
</div>
              </Panel>
            </>
          )}

          {tab === 'schedule' && (
            <>
              {dirty && (
                <div className="flex items-center gap-2 bg-amber-50 border border-amber-300 text-amber-900 rounded-[4px] px-3 py-1.5 text-[12px]">
                  <AlertCircle size={14} /> Đang xem trước theo thiết lập <b>chưa lưu</b>. Lưu thiết lập trước khi gửi.
                </div>
              )}
              <Panel
                title="Email sẽ gửi trong ngày"
                icon={Send}
                noPad
                actions={
                  <>
                    <label className="inline-flex items-center gap-1.5 text-[12px] text-slate-600">
                      Ngày
                      <input type="date" value={day} onChange={(ev) => ev.target.value && setDay(ev.target.value)} className={`${erp.input} h-7`} data-testid="plan-day" />
                      <span className="text-slate-500">{weekdayLabel(day)}</span>
                    </label>
                    <Btn variant="success" icon={Send} className="h-7" disabled={!plan.some((m) => !m.missingEmail) || day !== todayIso() || dirty} onClick={sendNow} title={day !== todayIso() ? 'Chỉ gửi ngay được lịch của hôm nay' : 'Gửi ngay các email chưa gửi của hôm nay'} data-testid="plan-send">
                      Gửi ngay ({plan.filter((m) => !m.missingEmail).length})
                    </Btn>
                  </>
                }
                footer={`Quy tắc chạy ngày ${dmy(day)}: ${RULE_KEYS.filter((k) => d.rules[k].enabled && (k !== 'overdue' || d.rules.overdue.weekdays.includes(new Date(`${day}T00:00:00Z`).getUTCDay()))).map((k) => `${RULE_LABEL[k]} (${d.rules[k].time})`).join(', ') || 'không có'}. Công nợ đã nhắc trước đó không gửi lại (Sắp đến hạn gửi 1 lần / hạn TT; Đến hạn, Quá hạn tối đa 1 lần / ngày).`}
              >
                <div className="overflow-auto">
<table className={erp.table} data-testid="plan-table">
                  <thead>
                    <tr>
                      {['#', 'Quy tắc', 'Giờ', 'Người nhận', 'Email', 'Vai trò', 'Số công nợ', 'Còn phải thu (VNĐ)', ''].map((h, i) => (
                        <th key={i} className={erp.th}>
                          {h}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {plan.map((m, i) => (
                      <tr key={i} className={`${erp.tr} ${m.missingEmail ? 'bg-rose-50/60' : ''}`}>
                        <td className={`${erp.td} text-center text-slate-500`}>{i + 1}</td>
                        <td className={erp.td}>
                          <Tag cls={RULE_CLS[m.rule]}>{RULE_LABEL[m.rule]}</Tag>
                        </td>
                        <td className={`${erp.td} text-center`}>{d.rules[m.rule].time}</td>
                        <td className={`${erp.td} font-semibold whitespace-nowrap`}>{m.toName}</td>
                        <td className={erp.td}>{m.missingEmail ? <span className="text-rose-700">Chưa có email — không gửi</span> : m.toEmail}</td>
                        <td className={erp.td}>
                          <RoleTags roles={m.roles} />
                        </td>
                        <td className={`${erp.td} ${erp.num}`}>{m.rows.length}</td>
                        <td className={`${erp.td} ${erp.num} font-semibold`}>{fmt(m.total)}</td>
                        <td className={`${erp.td} text-center`}>
                          <button type="button" className="inline-flex items-center gap-1 text-[#1f5fa8] hover:underline text-[12px]" onClick={() => setPreview(m)} data-testid={`plan-view-${i}`}>
                            <Eye size={13} /> Xem
                          </button>
                        </td>
                      </tr>
                    ))}
                    {!plan.length && (
                      <tr>
                        <td colSpan={9} className={`${erp.td} text-center text-slate-400 py-4`}>
                          Không có email nhắc nào cho ngày {dmy(day)}
                          {day === todayIso() && mails.some((m) => m.runDate === day) ? ' (các email của hôm nay đã gửi — xem Nhật ký gửi)' : ''}
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
</div>
              </Panel>
              <Panel title="Lịch nhắc 14 ngày tới" icon={CalendarDays} noPad footer="Số công nợ được nhắc theo từng quy tắc và số email dự kiến gửi mỗi ngày (theo dữ liệu công nợ hiện tại, giả định chưa thu thêm). Bấm 1 dòng để xem email của ngày đó.">
                <div className="overflow-auto">
<table className={erp.table} data-testid="upcoming-table">
                  <thead>
                    <tr>
                      {['Ngày', 'Thứ', 'Sắp đến hạn', 'Đến hạn', 'Quá hạn', 'Số email', 'Thiếu email'].map((h) => (
                        <th key={h} className={erp.th}>
                          {h}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {upcoming.map((u) => (
                      <tr key={u.date} className={`${erp.tr} cursor-pointer ${u.date === day ? '!bg-[#eaf2fc] font-semibold' : ''}`} onClick={() => setDay(u.date)}>
                        <td className={`${erp.td} whitespace-nowrap`}>
                          {dmy(u.date)} {u.date === todayIso() && <Tag cls="bg-[#1f5fa8] text-white border-[#1f5fa8]">Hôm nay</Tag>}
                        </td>
                        <td className={erp.td}>{weekdayLabel(u.date)}</td>
                        <td className={`${erp.td} ${erp.num} ${u.soon ? 'text-amber-800 font-semibold' : 'text-slate-300'}`}>{u.soon || '—'}</td>
                        <td className={`${erp.td} ${erp.num} ${u.due ? 'text-sky-800 font-semibold' : 'text-slate-300'}`}>{u.due || '—'}</td>
                        <td className={`${erp.td} ${erp.num} ${u.overdue ? 'text-rose-700 font-semibold' : 'text-slate-300'}`}>{u.overdue || '—'}</td>
                        <td className={`${erp.td} ${erp.num}`}>{u.mails || <span className="text-slate-300">—</span>}</td>
                        <td className={`${erp.td} ${erp.num} ${u.missing ? 'text-rose-700' : 'text-slate-300'}`}>{u.missing || '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
</div>
              </Panel>
            </>
          )}

          {tab === 'log' && (
            <Panel
              title="Nhật ký email nhắc công nợ đã gửi"
              icon={History}
              noPad
              actions={
                <>
                  <span className="relative">
                    <Search size={13} className="absolute left-2 top-1/2 -translate-y-1/2 text-slate-400" />
                    <input value={lq} onChange={(ev) => setLq(ev.target.value)} placeholder="Tìm người nhận, mã dự án, số HĐ…" className={`${erp.input} h-7 w-64 pl-7`} />
                  </span>
                  <select value={lRule} onChange={(ev) => setLRule(ev.target.value as RuleKey | '')} className={`${erp.input} h-7 cursor-pointer`}>
                    <option value="">Tất cả quy tắc</option>
                    {RULE_KEYS.map((k) => (
                      <option key={k} value={k}>
                        {RULE_LABEL[k]}
                      </option>
                    ))}
                  </select>
                </>
              }
              footer="Email trong prototype là giả lập (không gửi ra ngoài)."
            >
              <div className="overflow-auto">
<table className={erp.table} data-testid="log-table">
                <thead>
                  <tr>
                    {['Gửi lúc', 'Quy tắc', 'Người nhận', 'Email', 'Vai trò', 'Tiêu đề', 'Số công nợ', 'Còn phải thu (VNĐ)', 'Người gửi', ''].map((h, i) => (
                      <th key={i} className={erp.th}>
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {logRows.map((m) => (
                    <tr key={m.id} className={erp.tr}>
                      <td className={`${erp.td} whitespace-nowrap`}>{dt(m.at)}</td>
                      <td className={erp.td}>
                        <Tag cls={RULE_CLS[m.rule]}>{RULE_LABEL[m.rule]}</Tag>
                      </td>
                      <td className={`${erp.td} font-semibold whitespace-nowrap`}>{m.toName}</td>
                      <td className={erp.td}>{m.toEmail}</td>
                      <td className={erp.td}>
                        <RoleTags roles={m.roles} />
                      </td>
                      <td className={`${erp.td} min-w-[260px]`}>{m.subject}</td>
                      <td className={`${erp.td} ${erp.num}`}>{m.rows.length}</td>
                      <td className={`${erp.td} ${erp.num} font-semibold`}>{fmt(m.total)}</td>
                      <td className={`${erp.td} whitespace-nowrap text-slate-600`}>
                        <span className="inline-flex items-center gap-1">
                          {m.by.startsWith('Hệ thống') && <Clock size={12} />} {m.by}
                        </span>
                      </td>
                      <td className={`${erp.td} text-center`}>
                        <button type="button" className="inline-flex items-center gap-1 text-[#1f5fa8] hover:underline text-[12px]" onClick={() => setPreview({ ...m, missingEmail: false })}>
                          <Eye size={13} /> Xem
                        </button>
                      </td>
                    </tr>
                  ))}
                  {!logRows.length && (
                    <tr>
                      <td colSpan={10} className={`${erp.td} text-center text-slate-400 py-4`}>
                        Chưa có email nào
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
</div>
            </Panel>
          )}
        </div>
      </div>
      {preview && <MailPreview m={preview} onClose={() => setPreview(null)} />}
    </>
  );
};

/** Danh sách email nhắc đã gửi có nhắc tới 1 công nợ (dùng ở màn Chi tiết công nợ). */
export const RecMailHistory: React.FC<{ recId: string; projectCode: string }> = ({ recId, projectCode }) => {
  const { mails } = useReceivables();
  const { projects } = useBusinessProjects();
  const [preview, setPreview] = useState<RemindMail | null>(null);
  const list = mails.filter((m) => m.rows.some((r) => r.recId === recId));
  const p = matchProject(projects, projectCode);
  return (
    <Panel title={`Email nhắc công nợ đã gửi (${list.length})`} icon={BellRing} noPad footer={`Người nhận theo dự án: GĐK ${p?.salesDirector || '—'} · AM ${(p?.am || []).join(', ') || '—'} · GĐKD ${p?.businessDirector || '—'} — cùng nhóm Tài chính, BOD theo thiết lập.`}>
      <div className="overflow-auto">
<table className={erp.table} data-testid="rec-mail-history">
        <thead>
          <tr>
            {['Gửi lúc', 'Quy tắc', 'Người nhận', 'Vai trò', ''].map((h, i) => (
              <th key={i} className={erp.th}>
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {list.map((m) => (
            <tr key={m.id} className={erp.tr}>
              <td className={`${erp.td} whitespace-nowrap`}>{dt(m.at)}</td>
              <td className={erp.td}>
                <Tag cls={RULE_CLS[m.rule]}>{RULE_LABEL[m.rule]}</Tag>
              </td>
              <td className={erp.td}>
                <b>{m.toName}</b> <span className="text-slate-500">&lt;{m.toEmail}&gt;</span>
              </td>
              <td className={erp.td}>
                <RoleTags roles={m.roles} />
              </td>
              <td className={`${erp.td} text-center`}>
                <button type="button" className="inline-flex items-center gap-1 text-[#1f5fa8] hover:underline text-[12px]" onClick={() => setPreview(m)}>
                  <Eye size={13} /> Xem
                </button>
              </td>
            </tr>
          ))}
          {!list.length && (
            <tr>
              <td colSpan={5} className={`${erp.td} text-center text-slate-400 py-3`}>
                Chưa gửi email nhắc nào cho công nợ này
              </td>
            </tr>
          )}
        </tbody>
      </table>
</div>
      {preview && <MailPreview m={preview} onClose={() => setPreview(null)} />}
    </Panel>
  );
};

