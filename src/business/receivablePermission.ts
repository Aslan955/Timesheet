/**
 * receivablePermission — Phân quyền Công nợ phải thu + email nhắc công nợ (yêu cầu 07/12/2026).
 *
 * Mọi thứ cấp theo QUYỀN của vai trò (màn Phân quyền), không có màn thiết lập riêng:
 *  - Xem công nợ dự án phụ trách : Giám đốc khối / AM / Sale của dự án nào thì xem công nợ dự án đó;
 *      Giám đốc khối xem thêm mọi công nợ của khối mình (chốt 07/12).
 *      (GĐK = trường "Giám đốc khối" · AM = trường "AM" · Sale = trường "Giám đốc kinh doanh" ở Danh sách dự án).
 *  - Xem toàn bộ công nợ          : Kế toán / CFO, Tài chính, BOD.
 *  - Ghi công nợ                  : Kế toán / CFO (tạo / sửa / xoá, thu tiền, import — KHÔNG gồm điều chỉnh lịch TT).
 *  - Điều chỉnh lịch thanh toán   : quyền riêng, sửa được công nợ trong phạm vi xem của mình (CR-20261216-002 D-27 a).
 *  - Nhận email thông báo — Đã điều chỉnh lịch TT / Phát sinh khoản thu: gửi ngay mỗi lần, người nhận theo quyền,
 *      phạm vi theo vai trò như email nhắc (D-27 c, d).
 *  - Nhận email nhắc — Sắp đến hạn / Đến hạn / Quá hạn: người có quyền nào thì nhận email loại đó. Bỏ tích ở cả các vai trò ⇒ loại email đó không gửi.
 *      Phạm vi email theo VAI TRÒ cấp quyền email, không xét quyền xem (CR-20261216-001 D-26, theo code):
 *      Giám đốc khối, AM ⇒ công nợ dự án mình phụ trách (+ cả khối với Giám đốc khối); vai trò khác (Tài chính, BOD, Kế toán / CFO, Sale) ⇒ toàn bộ;
 *      công nợ không gắn dự án chỉ tới người có Xem toàn bộ.
 *
 * Lịch gửi cố định theo yêu cầu (không cấu hình):
 *  - Sắp đến hạn : còn 1–5 ngày đến hạn.
 *  - Đến hạn     : đúng ngày đến hạn.
 *  - Quá hạn     : Thứ 2 và Thứ 5 hằng tuần, đến khi thu đủ.
 * Gửi 09:00, cả ngày nghỉ; công nợ Dự thu cũng được nhắc (chốt 07/12). Gộp 1 email / người nhận / loại. Email trong prototype là email mẫu, không gửi thật.
 * Khớp code BusinessProjectReceivableReminderService (16/12): mỗi công nợ chỉ vào email 1 lần / loại / hạn TT / người nhận (Quá hạn: 1 lần / ngày gửi);
 * công nợ không gắn dự án chỉ tới người có Xem toàn bộ (CR-20261210-001 D-22 c); số tiền dạng 1.234.567.
 */
import type { BizProject } from './BusinessProjectContext';
import { matchProject } from './BusinessProjectContext';
import { Receivable, daysBetween, remainingOf } from './ReceivableContext';

export type RecRole = 'ketoan' | 'taichinh' | 'bod' | 'gdk' | 'am' | 'sale';
export const REC_ROLES: RecRole[] = ['ketoan', 'taichinh', 'bod', 'gdk', 'am', 'sale'];
export const PROJECT_ROLES: RecRole[] = ['gdk', 'am', 'sale'];
/** Vai trò mà quyền email chỉ cho công nợ dự án mình phụ trách (code: HOD / AM / SM). Vai trò Sale (code: `Sale`) nhận toàn bộ — D-26 b. */
export const MAIL_PROJECT_ROLES: RecRole[] = ['gdk', 'am'];
/** Quyền email của vai trò cho toàn bộ công nợ (không chỉ dự án phụ trách). */
export const mailScopeAll = (role: RecRole) => !MAIL_PROJECT_ROLES.includes(role);
export const ROLE_LABEL: Record<RecRole, string> = { ketoan: 'Kế toán / CFO', taichinh: 'Tài chính', bod: 'BOD', gdk: 'Giám đốc khối', am: 'AM', sale: 'Sale (Giám đốc kinh doanh)' };
export const ROLE_SHORT: Record<RecRole, string> = { ketoan: 'Kế toán', taichinh: 'Tài chính', bod: 'BOD', gdk: 'GĐK', am: 'AM', sale: 'Sale' };
/** Trường lấy người phụ trách ở Danh sách dự án. */
export const ROLE_FIELD: Partial<Record<RecRole, string>> = { gdk: 'Giám đốc khối', am: 'AM', sale: 'Giám đốc kinh doanh' };

export type MailKind = 'soon' | 'due' | 'overdue';
export const MAIL_KINDS: MailKind[] = ['soon', 'due', 'overdue'];
export const MAIL_LABEL: Record<MailKind, string> = { soon: 'Sắp đến hạn', due: 'Đến hạn', overdue: 'Quá hạn' };
/** Số ngày báo trước của email Sắp đến hạn. */
export const SOON_DAYS = 5;
/** Thứ gửi email Quá hạn (getUTCDay): 1 = Thứ 2, 4 = Thứ 5. */
export const OVERDUE_WEEKDAYS = [1, 4];
/** Giờ gửi hằng ngày (chốt 07/12). */
export const SEND_TIME = '09:00';
export const MAIL_WHEN: Record<MailKind, string> = {
  soon: `Còn 1–${SOON_DAYS} ngày đến hạn · gửi 1 lần cho mỗi hạn thanh toán`,
  due: 'Đúng ngày đến hạn',
  overdue: 'Thứ 2 và Thứ 5 hằng tuần, đến khi thu đủ',
};

export type RecPerm = 'view' | 'viewAll' | 'write' | 'reschedule' | 'mailSoon' | 'mailDue' | 'mailOverdue' | 'mailRescheduled' | 'mailCollected';
export const REC_PERMS: RecPerm[] = ['view', 'viewAll', 'write', 'reschedule', 'mailSoon', 'mailDue', 'mailOverdue', 'mailRescheduled', 'mailCollected'];
export const PERM_LABEL: Record<RecPerm, string> = {
  view: 'Xem công nợ dự án phụ trách',
  viewAll: 'Xem toàn bộ công nợ',
  write: 'Ghi công nợ',
  reschedule: 'Điều chỉnh lịch thanh toán',
  mailSoon: 'Sắp đến hạn',
  mailDue: 'Đến hạn',
  mailOverdue: 'Quá hạn',
  mailRescheduled: 'Đã điều chỉnh lịch TT',
  mailCollected: 'Phát sinh khoản thu',
};
/** Email thông báo gửi ngay khi có thao tác (khác email nhắc chạy 09:00). */
export type NotifyKind = 'rescheduled' | 'collected';
export const NOTIFY_KINDS: NotifyKind[] = ['rescheduled', 'collected'];
export const NOTIFY_LABEL: Record<NotifyKind, string> = { rescheduled: 'Đã điều chỉnh lịch thanh toán', collected: 'Phát sinh khoản thu' };
export const NOTIFY_PERM: Record<NotifyKind, RecPerm> = { rescheduled: 'mailRescheduled', collected: 'mailCollected' };
export const NOTIFY_WHEN: Record<NotifyKind, string> = {
  rescheduled: 'Gửi ngay khi lưu điều chỉnh lịch thanh toán',
  collected: 'Gửi ngay khi Thu tiền; Import dữ liệu cũ có Đã TT gộp 1 email / lần import',
};
export const MAIL_PERM: Record<MailKind, RecPerm> = { soon: 'mailSoon', due: 'mailDue', overdue: 'mailOverdue' };
export type PermMatrix = Record<RecRole, Record<RecPerm, boolean>>;

const row = (...on: RecPerm[]) => Object.fromEntries(REC_PERMS.map((p) => [p, on.includes(p)])) as Record<RecPerm, boolean>;
/** Mặc định khi triển khai (D-27): Điều chỉnh lịch TT — Kế toán / CFO, Tài chính, GĐK, AM, Sale; email Đã điều chỉnh lịch — AM, GĐKD (Sale), GĐK, Tài chính, CFO;
 *  email Phát sinh khoản thu — AM, HOD, SM, BOD, CFO (SM không có trong vai trò mẫu của prototype). */
export const DEFAULT_PERMS: PermMatrix = {
  ketoan: row('viewAll', 'write', 'reschedule', 'mailRescheduled', 'mailCollected'),
  taichinh: row('viewAll', 'reschedule', 'mailSoon', 'mailDue', 'mailOverdue', 'mailRescheduled'),
  bod: row('viewAll', 'mailSoon', 'mailDue', 'mailOverdue', 'mailCollected'),
  gdk: row('view', 'reschedule', 'mailSoon', 'mailDue', 'mailOverdue', 'mailRescheduled', 'mailCollected'),
  am: row('view', 'reschedule', 'mailSoon', 'mailDue', 'mailOverdue', 'mailRescheduled', 'mailCollected'),
  sale: row('view', 'reschedule', 'mailSoon', 'mailDue', 'mailOverdue', 'mailRescheduled'),
};
/** Vai trò phạm vi toàn công ty không có nghĩa với "dự án phụ trách"; vai trò theo dự án có thể được cấp thêm "Xem toàn bộ". */
export const permApplies = (role: RecRole, perm: RecPerm) => perm !== 'view' || PROJECT_ROLES.includes(role);

/** Thành viên vai trò toàn công ty (tài khoản mẫu — trên iMIS là người được gán vai trò ở màn Phân quyền). */
export const ROLE_MEMBERS: Record<'ketoan' | 'taichinh' | 'bod', string[]> = {
  ketoan: ['Kế toán công nợ'],
  taichinh: ['Chị (Tài chính)', 'Hương', 'Ngọc'],
  bod: ['Anh Công', 'Anh Tuân'],
};

// ---------- Người & vai trò ----------
export const projectPeople = (p: BizProject | undefined): Record<'gdk' | 'am' | 'sale', string[]> => ({
  gdk: p?.salesDirector ? [p.salesDirector] : [],
  am: (p?.am || []).filter(Boolean),
  sale: p?.businessDirector ? [p.businessDirector] : [],
});
/** Vai trò theo dự án của 1 người với 1 dự án. */
export const rolesIn = (p: BizProject | undefined, name: string): RecRole[] => {
  const pp = projectPeople(p);
  return PROJECT_ROLES.filter((r) => pp[r as 'gdk' | 'am' | 'sale'].includes(name));
};
const globalRolesOf = (name: string): RecRole[] => (['ketoan', 'taichinh', 'bod'] as const).filter((r) => ROLE_MEMBERS[r].includes(name));
/** Mọi vai trò của 1 người (toàn công ty + theo dự án đang phụ trách). */
export const rolesOf = (name: string, projects: BizProject[]): RecRole[] => {
  const pr = new Set(projects.flatMap((p) => rolesIn(p, name)));
  return REC_ROLES.filter((r) => globalRolesOf(name).includes(r) || pr.has(r));
};
/** Danh bạ: thành viên vai trò toàn công ty + mọi người phụ trách dự án. */
export const allPeople = (projects: BizProject[]) => {
  const names = new Set<string>([...ROLE_MEMBERS.ketoan, ...ROLE_MEMBERS.taichinh, ...ROLE_MEMBERS.bod]);
  projects.forEach((p) => Object.values(projectPeople(p)).flat().forEach((n) => names.add(n)));
  return [...names].map((name) => ({ name, roles: rolesOf(name, projects) })).sort((a, b) => REC_ROLES.indexOf(a.roles[0]) - REC_ROLES.indexOf(b.roles[0]) || a.name.localeCompare(b.name, 'vi'));
};
export const membersOf = (role: RecRole, projects: BizProject[]) =>
  role in ROLE_MEMBERS ? ROLE_MEMBERS[role as 'ketoan'] : [...new Set(projects.flatMap((p) => projectPeople(p)[role as 'gdk']))].sort((a, b) => a.localeCompare(b, 'vi'));

// ---------- Phạm vi xem ----------
/** Khối mà người này là Giám đốc khối (prototype: có dự án của khối ghi tên mình ở trường "Giám đốc khối"; iMIS: theo cơ cấu tổ chức). */
export const divisionsOf = (name: string, projects: BizProject[]) => new Set(projects.filter((p) => p.salesDirector === name).map((p) => p.division));
/** Vai trò cho người này quyền với công nợ `r`: vai trò trên dự án + Giám đốc khối của khối chứa công nợ. */
export const scopeRoles = (name: string, r: Receivable, projects: BizProject[]): RecRole[] => {
  const roles = rolesIn(matchProject(projects, r.projectCode), name);
  if (!roles.includes('gdk') && divisionsOf(name, projects).has(r.division)) roles.unshift('gdk');
  return roles;
};
/** Người này có được xem công nợ `r` không: có vai trò "Xem toàn bộ", hoặc phụ trách dự án / khối bằng một vai trò có "Xem công nợ dự án phụ trách". */
export const canSee = (name: string, r: Receivable, projects: BizProject[], m: PermMatrix) => {
  if (rolesOf(name, projects).some((role) => m[role].viewAll)) return true;
  return scopeRoles(name, r, projects).some((role) => m[role].view);
};
export const visibleFor = (name: string, items: Receivable[], projects: BizProject[], m: PermMatrix) => items.filter((r) => canSee(name, r, projects, m));
export const seesAll = (name: string, projects: BizProject[], m: PermMatrix) => rolesOf(name, projects).some((role) => m[role].viewAll);
export const canWrite = (name: string, projects: BizProject[], m: PermMatrix) => rolesOf(name, projects).some((role) => m[role].write);
/** Có quyền Điều chỉnh lịch thanh toán (ở vai trò bất kỳ của người này). */
export const hasReschedule = (name: string, projects: BizProject[], m: PermMatrix) => rolesOf(name, projects).some((role) => m[role].reschedule);
/** Điều chỉnh được lịch TT của công nợ `r`: có quyền + công nợ trong phạm vi xem (D-27 a). */
export const canReschedule = (name: string, r: Receivable, projects: BizProject[], m: PermMatrix) => hasReschedule(name, projects, m) && canSee(name, r, projects, m);
/** Có vào được màn Công nợ phải thu không (thấy menu). */
export const canOpen = (name: string, projects: BizProject[], m: PermMatrix) => rolesOf(name, projects).some((role) => m[role].viewAll || m[role].write || (m[role].view && PROJECT_ROLES.includes(role)));

// ---------- Email nhắc ----------
export const weekdayOf = (iso: string) => new Date(`${iso}T00:00:00Z`).getUTCDay();
export const weekdayLabel = (iso: string) => ['Chủ nhật', 'Thứ 2', 'Thứ 3', 'Thứ 4', 'Thứ 5', 'Thứ 6', 'Thứ 7'][weekdayOf(iso)];
/** Loại email có chạy vào ngày này không (Quá hạn chỉ chạy Thứ 2, Thứ 5). */
export const kindRunsOn = (k: MailKind, date: string) => k !== 'overdue' || OVERDUE_WEEKDAYS.includes(weekdayOf(date));
/** Công nợ đang ở tình trạng nào so với hạn (không xét thứ gửi) — gồm cả công nợ Dự thu. */
export const remindStateOf = (r: Receivable, date: string): MailKind | '' => {
  if (remainingOf(r) <= 0 || !r.dueDate) return '';
  const left = daysBetween(date, r.dueDate);
  return left < 0 ? 'overdue' : left === 0 ? 'due' : left <= SOON_DAYS ? 'soon' : '';
};

/** Ngày gửi đầu tiên được xét cho hạn TT đang áp dụng: ngày đặt hạn (tạo / đổi hạn) theo giờ VN; đặt từ 09:00 trở đi ⇒ lần gửi hôm sau. */
const dueSetSendDay = (r: Receivable) => {
  const set = [...r.history].reverse().find((h) => h.action === 'Điều chỉnh lịch thanh toán' || (h.action === 'Sửa thông tin' && h.detail.includes('Hạn thanh toán'))) || r.history[0];
  if (!set) return r.invoiceDate;
  const vn = new Date(Date.parse(set.at) + 7 * 3_600_000);
  const day = vn.toISOString().slice(0, 10);
  return vn.getUTCHours() >= 9 ? new Date(Date.parse(`${day}T00:00:00Z`) + 86_400_000).toISOString().slice(0, 10) : day;
};
/**
 * Công nợ có vào email loại `kind` ngày `date` không (code đánh dấu đã gửi theo công nợ, loại, hạn TT, người nhận):
 * Sắp đến hạn chỉ 1 lần cho mỗi hạn TT — lần gửi đầu tiên công nợ vào cửa sổ 5 ngày (hạn − 5, hoặc ngày tạo / đổi hạn nếu muộn hơn);
 * Đến hạn đúng ngày hạn; Quá hạn mỗi Thứ 2, Thứ 5.
 */
export const remindsOn = (r: Receivable, kind: MailKind, date: string) => {
  if (remindStateOf(r, date) !== kind) return false;
  if (kind !== 'soon') return true;
  const lead = Math.min(SOON_DAYS, daysBetween(dueSetSendDay(r), r.dueDate));
  return lead >= 1 && daysBetween(date, r.dueDate) === lead;
};

/** Gợi ý email theo tên (giả lập): "Lê Hoài Thanh" ⇒ thanh.lh@company.vn — trên iMIS lấy email tài khoản. */
export const emailOf = (name: string) => {
  const w = name
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase()
    .replace(/\(.*?\)/g, ' ')
    .replace(/[^a-z\s]/g, ' ')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  // "Anh Công", "Chị Hương" ⇒ bỏ từ xưng hô
  if (w.length > 1 && (w[0] === 'anh' || w[0] === 'chi')) w.shift();
  if (!w.length) return '';
  const last = w[w.length - 1];
  return `${last}${w.length > 1 ? `.${w.slice(0, -1).map((x) => x[0]).join('')}` : ''}@company.vn`;
};

export interface RemindRow {
  recId: string;
  projectCode: string;
  projectName: string;
  invoiceNo: string;
  content: string;
  dueDate: string;
  remaining: number;
  /** Dương = số ngày quá hạn; âm = còn bao nhiêu ngày đến hạn; 0 = đến hạn hôm nay. */
  lateDays: number;
  /** Email Quá hạn: hiện nút "Điều chỉnh lịch thanh toán" — người nhận điều chỉnh được công nợ này (D-27 b). */
  canReschedule?: boolean;
}
export interface PlannedMail {
  date: string;
  kind: MailKind;
  toName: string;
  toEmail: string;
  roles: RecRole[];
  /** Nhận toàn bộ công nợ (quyền email từ vai trò ngoài Giám đốc khối / AM) hay chỉ dự án phụ trách. */
  scopeAll: boolean;
  subject: string;
  intro: string;
  rows: RemindRow[];
  total: number;
}
const dmy = (d: string) => (d ? d.split('-').reverse().join('/') : '');
/** Số tiền trong email dạng 1.234.567 (như code, không theo culture máy chủ). */
export const fmtMailVnd = (v: number) => Math.round(v || 0).toLocaleString('en-US').replace(/,/g, '.');
const SUBJECT: Record<MailKind, (n: number, total: string, date: string) => string> = {
  soon: (n, t) => `[Nhắc công nợ] ${n} công nợ sắp đến hạn trong ${SOON_DAYS} ngày — còn phải thu ${t} VNĐ`,
  due: (n, t, d) => `[Nhắc công nợ] ${n} công nợ đến hạn hôm nay ${d} — còn phải thu ${t} VNĐ`,
  overdue: (n, t) => `[Công nợ quá hạn] ${n} công nợ quá hạn chưa thu đủ — còn phải thu ${t} VNĐ`,
};
const INTRO: Record<MailKind, (date: string) => string> = {
  soon: () => `Các công nợ dưới đây sẽ đến hạn thanh toán trong vòng ${SOON_DAYS} ngày tới. Đề nghị anh/chị chủ động liên hệ khách hàng để thu đúng hạn.`,
  due: (d) => `Các công nợ dưới đây đến hạn thanh toán hôm nay (${d}). Đề nghị anh/chị liên hệ khách hàng để thu tiền.`,
  overdue: () => 'Các công nợ dưới đây đã quá hạn thanh toán và chưa thu đủ. Đề nghị anh/chị đôn đốc khách hàng thanh toán.',
};

/**
 * Email nhắc của ngày `date` theo phân quyền `m`: 1 email / người nhận / loại, chỉ gồm công nợ chưa nhắc loại đó (remindsOn).
 * Người nhận = người giữ vai trò có quyền nhận email loại đó. Phạm vi theo vai trò cấp quyền email (D-26, không xét quyền xem):
 * có 1 vai trò ngoài Giám đốc khối / AM ⇒ toàn bộ công nợ gắn dự án; chỉ Giám đốc khối / AM ⇒ công nợ dự án / khối mình phụ trách
 * (bất kể phụ trách ở trường nào); công nợ không gắn dự án chỉ tới người có Xem toàn bộ.
 */
export const planDay = (date: string, items: Receivable[], projects: BizProject[], m: PermMatrix): PlannedMail[] => {
  const people = allPeople(projects);
  const out: PlannedMail[] = [];
  MAIL_KINDS.forEach((kind) => {
    if (!kindRunsOn(kind, date)) return;
    const perm = MAIL_PERM[kind];
    const recs = items.filter((r) => remindsOn(r, kind, date));
    if (!recs.length) return;
    people.forEach(({ name, roles }) => {
      const mailRoles = roles.filter((role) => m[role][perm]);
      if (!mailRoles.length) return;
      const scopeAll = mailRoles.some(mailScopeAll);
      const viewAll = roles.some((role) => m[role].viewAll);
      const mine = recs.filter((r) => (r.projectCode ? scopeAll || scopeRoles(name, r, projects).length > 0 : viewAll));
      if (!mine.length) return;
      const rows = mine
        .map((r) => ({
          recId: r.id,
          projectCode: r.projectCode || 'Không có mã dự án',
          projectName: r.projectName || '—',
          sortCode: r.projectCode,
          sortInv: r.invoiceNo,
          invoiceNo: r.invoiceNo || (r.forecast ? 'Dự thu' : 'Chưa có số HĐ'),
          content: r.content,
          dueDate: r.dueDate,
          remaining: remainingOf(r),
          lateDays: daysBetween(r.dueDate, date),
          canReschedule: kind === 'overdue' && canReschedule(name, r, projects, m),
        }))
        .sort((a, b) => a.dueDate.localeCompare(b.dueDate) || a.sortCode.localeCompare(b.sortCode) || a.sortInv.localeCompare(b.sortInv))
        .map(({ sortCode: _c, sortInv: _i, ...x }) => x);
      const total = rows.reduce((t, x) => t + x.remaining, 0);
      out.push({ date, kind, toName: name, toEmail: emailOf(name), roles: mailRoles, scopeAll, subject: SUBJECT[kind](rows.length, fmtMailVnd(total), dmy(date)), intro: INTRO[kind](dmy(date)), rows, total });
    });
  });
  return out;
};

// ---------- Email thông báo: Đã điều chỉnh lịch thanh toán / Phát sinh khoản thu (CR-20261216-002) ----------
/** 1 dòng trong email thông báo. */
export interface NotifyRow {
  recId: string;
  projectCode: string;
  projectName: string;
  invoiceNo: string;
  content: string;
  /** Hạn TT trước / sau điều chỉnh (email Đã điều chỉnh lịch). */
  oldDue?: string;
  newDue?: string;
  dueChanges?: number;
  reason?: string;
  /** Lần thu (email Phát sinh khoản thu). */
  payDate?: string;
  payAmount?: number;
  payNote?: string;
  paid?: number;
  remaining: number;
}
export interface NotifyMail {
  id: string;
  at: string;
  kind: NotifyKind;
  by: string;
  toName: string;
  toEmail: string;
  roles: RecRole[];
  scopeAll: boolean;
  subject: string;
  rows: NotifyRow[];
}
/**
 * Người nhận email thông báo về các công nợ `recs`: người có quyền nhận loại đó; phạm vi theo vai trò như email nhắc (D-26):
 * quyền từ vai trò ngoài GĐK / AM ⇒ mọi công nợ gắn dự án; GĐK / AM ⇒ dự án / khối mình phụ trách; công nợ không gắn dự án ⇒ chỉ người có Xem toàn bộ.
 * Người thao tác cũng nhận nếu có quyền.
 */
export const notifyPlan = (kind: NotifyKind, recs: { r: Receivable; row: NotifyRow }[], projects: BizProject[], m: PermMatrix, by: string, at: string): NotifyMail[] => {
  const perm = NOTIFY_PERM[kind];
  const out: NotifyMail[] = [];
  allPeople(projects).forEach(({ name, roles }) => {
    const mailRoles = roles.filter((role) => m[role][perm]);
    if (!mailRoles.length) return;
    const scopeAll = mailRoles.some(mailScopeAll);
    const viewAll = roles.some((role) => m[role].viewAll);
    const rows = recs.filter(({ r }) => (r.projectCode ? scopeAll || scopeRoles(name, r, projects).length > 0 : viewAll)).map((x) => x.row);
    if (!rows.length) return;
    const first = rows[0];
    const code = first.projectCode || 'Không có mã dự án';
    const subject =
      kind === 'rescheduled'
        ? `[Công nợ phải thu] Đã điều chỉnh lịch thanh toán — ${code} · ${first.invoiceNo}: ${dmy(first.oldDue || '')} → ${dmy(first.newDue || '')}`
        : rows.length === 1
          ? `[Công nợ phải thu] Đã thu ${fmtMailVnd(first.payAmount || 0)} VNĐ — ${code} · ${first.invoiceNo}`
          : `[Công nợ phải thu] Import ${rows.length} khoản thu — tổng ${fmtMailVnd(rows.reduce((t, x) => t + (x.payAmount || 0), 0))} VNĐ`;
    out.push({ id: `${kind}-${at}-${name}`, at, kind, by, toName: name, toEmail: emailOf(name), roles: mailRoles, scopeAll, subject, rows });
  });
  return out;
};
/** Dòng email của 1 công nợ (số hóa đơn trống ⇒ "Dự thu" / "Chưa có số HĐ"). */
export const notifyRowOf = (r: Receivable, extra: Partial<NotifyRow>): NotifyRow => ({
  recId: r.id,
  projectCode: r.projectCode,
  projectName: r.projectName || '—',
  invoiceNo: r.invoiceNo || (r.forecast ? 'Dự thu' : 'Chưa có số HĐ'),
  content: r.content,
  remaining: remainingOf(r),
  ...extra,
});
