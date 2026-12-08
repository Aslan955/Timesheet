/**
 * receivableReminder — Thiết lập & lập lịch email nhắc công nợ phải thu.
 *
 * Người nhận theo dự án (lấy ở Danh sách dự án):
 *  - Giám đốc khối (GĐK)   = trường "Giám đốc khối" (salesDirector)
 *  - AM                    = trường "AM" (am[])
 *  - Giám đốc kinh doanh (GĐKD) = trường "Giám đốc kinh doanh" (businessDirector)
 *  ⇒ mỗi người chỉ nhận (và chỉ xem) công nợ của các dự án mình phụ trách.
 * Người nhận cố định (nhận toàn bộ công nợ): nhóm Tài chính, nhóm BOD.
 *
 * 3 quy tắc gửi (mặc định):
 *  1. Sắp đến hạn  — công nợ còn ≤ N ngày (mặc định 5) đến hạn; gửi 1 lần khi công nợ vào khoảng này (tuỳ chọn nhắc lại hằng ngày).
 *  2. Đến hạn      — gửi đúng ngày đến hạn.
 *  3. Quá hạn      — gửi các ngày trong tuần đã chọn (mặc định Thứ 2 và Thứ 5), liệt kê mọi công nợ đã quá hạn chưa thu đủ.
 * Mỗi lần chạy: gộp thành 1 email / người nhận / quy tắc (liệt kê các công nợ của người đó). Chỉ tính công nợ còn phải thu > 0.
 * Đổi hạn thanh toán (Điều chỉnh lịch TT) ⇒ tính lại từ đầu theo hạn mới.
 * Email trong prototype là email mẫu (giả lập), không gửi thật.
 */
import type { BizProject } from './BusinessProjectContext';
import { matchProject } from './BusinessProjectContext';
import { Receivable, daysBetween, lateInfo, remainingOf } from './ReceivableContext';

export type RemindRole = 'gdk' | 'am' | 'gdkd' | 'finance' | 'bod';
export const ROLE_LABEL: Record<RemindRole, string> = { gdk: 'Giám đốc khối', am: 'AM', gdkd: 'Giám đốc kinh doanh', finance: 'Tài chính', bod: 'BOD' };
export const ROLE_SHORT: Record<RemindRole, string> = { gdk: 'GĐK', am: 'AM', gdkd: 'GĐKD', finance: 'Tài chính', bod: 'BOD' };
export const PROJECT_ROLES: RemindRole[] = ['gdk', 'am', 'gdkd'];
export const ALL_ROLES: RemindRole[] = ['gdk', 'am', 'gdkd', 'finance', 'bod'];
/** Trường lấy người nhận ở Danh sách dự án (hiển thị). */
export const ROLE_FIELD: Record<'gdk' | 'am' | 'gdkd', string> = { gdk: 'Giám đốc khối', am: 'AM', gdkd: 'Giám đốc kinh doanh' };

export type RuleKey = 'soon' | 'due' | 'overdue';
export const RULE_KEYS: RuleKey[] = ['soon', 'due', 'overdue'];
export const RULE_LABEL: Record<RuleKey, string> = { soon: 'Sắp đến hạn', due: 'Đến hạn', overdue: 'Quá hạn' };

/** Thứ trong tuần theo getUTCDay(): 1 = Thứ 2 … 6 = Thứ 7, 0 = Chủ nhật. */
export const WEEKDAYS: { d: number; label: string; short: string }[] = [
  { d: 1, label: 'Thứ 2', short: 'T2' },
  { d: 2, label: 'Thứ 3', short: 'T3' },
  { d: 3, label: 'Thứ 4', short: 'T4' },
  { d: 4, label: 'Thứ 5', short: 'T5' },
  { d: 5, label: 'Thứ 6', short: 'T6' },
  { d: 6, label: 'Thứ 7', short: 'T7' },
  { d: 0, label: 'Chủ nhật', short: 'CN' },
];
export const weekdayOf = (iso: string) => new Date(`${iso}T00:00:00Z`).getUTCDay();
export const weekdayLabel = (iso: string) => WEEKDAYS.find((w) => w.d === weekdayOf(iso))?.label || '';

export interface RemindRule {
  key: RuleKey;
  enabled: boolean;
  /** Sắp đến hạn: số ngày báo trước (1–30). */
  days: number;
  /** Sắp đến hạn: nhắc lại mỗi ngày cho đến hạn (mặc định chỉ gửi 1 lần). */
  repeatDaily: boolean;
  /** Quá hạn: các ngày gửi trong tuần. */
  weekdays: number[];
  /** Giờ gửi HH:mm. */
  time: string;
  to: RemindRole[];
  subject: string;
  /** Lời dẫn đầu email (trước bảng công nợ). */
  intro: string;
}
export interface RemindContact {
  id: string;
  name: string;
  email: string;
  group: 'finance' | 'bod';
}
export interface RemindSettings {
  rules: Record<RuleKey, RemindRule>;
  contacts: RemindContact[];
  /** Email của người phụ trách dự án (GĐK / AM / GĐKD) — theo tên; trống ⇒ email gợi ý theo tên. */
  emails: Record<string, string>;
  /** Tính cả công nợ Dự thu (chưa xuất hóa đơn). */
  includeForecast: boolean;
  /** Tự động gửi theo lịch (giả lập: khi mở prototype và mỗi phút kiểm tra giờ gửi). */
  autoSend: boolean;
  /** Phân quyền xem: GĐK / AM / GĐKD chỉ xem công nợ dự án mình phụ trách. */
  restrictView: boolean;
}
export interface RemindRow {
  recId: string;
  division: string;
  projectCode: string;
  projectName: string;
  invoiceNo: string;
  content: string;
  dueDate: string;
  remaining: number;
  /** Dương = số ngày quá hạn; âm = còn bao nhiêu ngày đến hạn; 0 = đến hạn hôm nay. */
  lateDays: number;
}
export interface RemindMail {
  id: string;
  at: string; // ISO — thời điểm gửi
  runDate: string; // YYYY-MM-DD — ngày lịch gửi
  rule: RuleKey;
  toName: string;
  toEmail: string;
  roles: RemindRole[];
  subject: string;
  intro: string;
  rows: RemindRow[];
  total: number;
  by: string;
  /** Khoá chống gửi trùng của từng công nợ trong email. */
  keys: string[];
}

// ---------- Mặc định ----------
const DEFAULT_INTRO: Record<RuleKey, string> = {
  soon: 'Kính gửi {NguoiNhan},\n\nCác công nợ dưới đây sẽ đến hạn thanh toán trong vòng {SoNgay} ngày tới. Đề nghị anh/chị chủ động liên hệ khách hàng để thu đúng hạn.',
  due: 'Kính gửi {NguoiNhan},\n\nCác công nợ dưới đây đến hạn thanh toán hôm nay ({NgayGui}). Đề nghị anh/chị liên hệ khách hàng để thu tiền.',
  overdue: 'Kính gửi {NguoiNhan},\n\nCác công nợ dưới đây đã quá hạn thanh toán và chưa thu đủ. Đề nghị anh/chị đôn đốc khách hàng và cập nhật kế hoạch thu cho phòng Tài chính.',
};
export const DEFAULT_RULES: Record<RuleKey, RemindRule> = {
  soon: { key: 'soon', enabled: true, days: 5, repeatDaily: false, weekdays: [], time: '08:00', to: [...ALL_ROLES], subject: '[Nhắc công nợ] {SoCongNo} công nợ sắp đến hạn trong {SoNgay} ngày — còn phải thu {TongConPhaiThu} VNĐ', intro: DEFAULT_INTRO.soon },
  due: { key: 'due', enabled: true, days: 0, repeatDaily: false, weekdays: [], time: '08:00', to: [...ALL_ROLES], subject: '[Nhắc công nợ] {SoCongNo} công nợ đến hạn hôm nay {NgayGui} — {TongConPhaiThu} VNĐ', intro: DEFAULT_INTRO.due },
  overdue: { key: 'overdue', enabled: true, days: 0, repeatDaily: false, weekdays: [1, 4], time: '08:30', to: [...ALL_ROLES], subject: '[Công nợ quá hạn] {SoCongNo} công nợ quá hạn chưa thu — {TongConPhaiThu} VNĐ', intro: DEFAULT_INTRO.overdue },
};
/** Email mẫu (giả lập) — thay bằng email thật ở màn Thiết lập nhắc công nợ. */
export const DEFAULT_CONTACTS: RemindContact[] = [
  { id: 'fin-1', name: 'Chị', email: 'chi.taichinh@company.vn', group: 'finance' },
  { id: 'fin-2', name: 'Hương', email: 'huong.taichinh@company.vn', group: 'finance' },
  { id: 'fin-3', name: 'Ngọc', email: 'ngoc.taichinh@company.vn', group: 'finance' },
  { id: 'bod-1', name: 'Anh Công', email: 'cong.bod@company.vn', group: 'bod' },
  { id: 'bod-2', name: 'Anh Tuân', email: 'tuan.bod@company.vn', group: 'bod' },
];
export const DEFAULT_SETTINGS: RemindSettings = { rules: DEFAULT_RULES, contacts: DEFAULT_CONTACTS, emails: {}, includeForecast: false, autoSend: true, restrictView: true };

// ---------- Email theo tên ----------
const ascii = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase()
    .replace(/[^a-z\s]/g, ' ')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
/** Email gợi ý theo tên (giả lập): "Lê Hoài Thanh" ⇒ thanh.lh@company.vn */
export const suggestEmail = (name: string) => {
  const w = ascii(name);
  if (!w.length) return '';
  const last = w[w.length - 1];
  return `${last}${w.length > 1 ? `.${w.slice(0, -1).map((x) => x[0]).join('')}` : ''}@company.vn`;
};
export const emailOf = (s: RemindSettings, name: string) => (name in s.emails ? s.emails[name] : suggestEmail(name));
export const emailOk = (e: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e.trim());

// ---------- Người phụ trách dự án ----------
export const projectPeople = (p: BizProject | undefined): Record<'gdk' | 'am' | 'gdkd', string[]> => ({
  gdk: p?.salesDirector ? [p.salesDirector] : [],
  am: (p?.am || []).filter(Boolean),
  gdkd: p?.businessDirector ? [p.businessDirector] : [],
});
/** Tất cả người phụ trách (GĐK / AM / GĐKD) có trong Danh sách dự án ⇒ danh bạ email theo tên. */
export const allProjectPeople = (projects: BizProject[]) => {
  const m = new Map<string, Set<RemindRole>>();
  projects.forEach((p) => {
    const pp = projectPeople(p);
    (['gdk', 'am', 'gdkd'] as const).forEach((role) => pp[role].forEach((n) => m.set(n, (m.get(n) || new Set()).add(role))));
  });
  return [...m.entries()].map(([name, roles]) => ({ name, roles: PROJECT_ROLES.filter((r) => roles.has(r)) })).sort((a, b) => a.name.localeCompare(b.name, 'vi'));
};

// ---------- Phân quyền xem ----------
export type Viewer = { kind: 'all'; name: string } | { kind: 'person'; name: string };
export const ACCOUNTANT: Viewer = { kind: 'all', name: 'Kế toán công nợ' };
/** Vai trò của 1 người với 1 dự án. */
export const rolesIn = (p: BizProject | undefined, name: string): RemindRole[] => {
  const pp = projectPeople(p);
  return PROJECT_ROLES.filter((r) => pp[r as 'gdk' | 'am' | 'gdkd'].includes(name));
};
/** Người thuộc nhóm Tài chính / BOD ⇒ xem toàn bộ công nợ. */
export const groupOf = (s: RemindSettings, name: string) => s.contacts.find((c) => c.name === name)?.group;
/** Lọc công nợ theo người xem: Kế toán / Tài chính / BOD ⇒ tất cả; GĐK / AM / GĐKD ⇒ chỉ dự án mình phụ trách. */
export const visibleFor = (viewer: Viewer, items: Receivable[], projects: BizProject[], s: RemindSettings) => {
  if (viewer.kind === 'all' || !s.restrictView || groupOf(s, viewer.name)) return items;
  return items.filter((r) => rolesIn(matchProject(projects, r.projectCode), viewer.name).length > 0);
};

// ---------- Lập lịch ----------
const dmy = (d: string) => (d ? d.split('-').reverse().join('/') : '');
const fmt = (v: number) => Math.round(v || 0).toLocaleString('en-US');
export const sendKey = (rule: RuleKey, r: Receivable, runDate: string, rr: RemindRule) =>
  rule === 'soon' && !rr.repeatDaily ? `soon|${r.id}|${r.dueDate}` : `${rule}|${r.id}|${r.dueDate}|${runDate}`;

/** Công nợ khớp quy tắc vào ngày `date` (chưa xét đã gửi hay chưa). */
export const matchRule = (rule: RemindRule, r: Receivable, date: string, s: RemindSettings) => {
  if (!rule.enabled || remainingOf(r) <= 0 || !r.dueDate) return false;
  if (r.forecast && !s.includeForecast) return false;
  const left = daysBetween(date, r.dueDate); // số ngày còn lại đến hạn
  if (rule.key === 'soon') return left >= 1 && left <= rule.days;
  if (rule.key === 'due') return left === 0;
  return left < 0 && rule.weekdays.includes(weekdayOf(date));
};
/** Quy tắc có chạy vào ngày này không (Quá hạn chỉ chạy các thứ đã chọn). */
export const ruleRunsOn = (rule: RemindRule, date: string) => rule.enabled && (rule.key !== 'overdue' || rule.weekdays.includes(weekdayOf(date)));

const rowOf = (r: Receivable, date: string): RemindRow => ({
  recId: r.id,
  division: r.division,
  projectCode: r.projectCode,
  projectName: r.projectName,
  invoiceNo: r.invoiceNo || (r.forecast ? 'Dự thu' : 'Chưa có số HĐ'),
  content: r.content,
  dueDate: r.dueDate,
  remaining: remainingOf(r),
  lateDays: daysBetween(r.dueDate, date),
});

export const fill = (tpl: string, v: Record<string, string>) => tpl.replace(/\{(\w+)\}/g, (m, k) => (k in v ? v[k] : m));
export const TEMPLATE_VARS: { key: string; desc: string }[] = [
  { key: 'NguoiNhan', desc: 'Tên người nhận' },
  { key: 'VaiTro', desc: 'Vai trò của người nhận (GĐK, AM, GĐKD, Tài chính, BOD)' },
  { key: 'SoCongNo', desc: 'Số công nợ trong email' },
  { key: 'TongConPhaiThu', desc: 'Tổng còn phải thu (VNĐ)' },
  { key: 'SoNgay', desc: 'Số ngày báo trước (quy tắc Sắp đến hạn)' },
  { key: 'NgayGui', desc: 'Ngày gửi (dd/mm/yyyy)' },
];

export interface PlannedMail extends Omit<RemindMail, 'id' | 'at' | 'by'> {
  /** Người nhận chưa có email hợp lệ ⇒ không gửi được. */
  missingEmail: boolean;
}
/**
 * Danh sách email sẽ gửi vào ngày `date` (bỏ các công nợ đã nhắc theo khoá chống trùng).
 * Gộp: 1 email / người nhận (theo địa chỉ email) / quy tắc.
 */
export const planDay = (date: string, items: Receivable[], projects: BizProject[], s: RemindSettings, sent: Set<string>, onlyRule?: RuleKey): PlannedMail[] => {
  const out: PlannedMail[] = [];
  RULE_KEYS.filter((k) => !onlyRule || k === onlyRule).forEach((key) => {
    const rule = s.rules[key];
    if (!ruleRunsOn(rule, date)) return;
    const recs = items.filter((r) => matchRule(rule, r, date, s) && !sent.has(sendKey(key, r, date, rule)));
    if (!recs.length) return;
    // người nhận ⇒ { roles, recs }
    const box = new Map<string, { name: string; email: string; roles: Set<RemindRole>; recs: Receivable[] }>();
    const add = (name: string, email: string, role: RemindRole, r: Receivable) => {
      const id = (email.trim().toLowerCase() || `?${name}`);
      const b = box.get(id) || { name, email: email.trim(), roles: new Set<RemindRole>(), recs: [] };
      b.roles.add(role);
      if (!b.recs.includes(r)) b.recs.push(r);
      box.set(id, b);
    };
    recs.forEach((r) => {
      const pp = projectPeople(matchProject(projects, r.projectCode));
      (['gdk', 'am', 'gdkd'] as const).forEach((role) => rule.to.includes(role) && pp[role].forEach((n) => add(n, emailOf(s, n), role, r)));
      s.contacts.forEach((c) => rule.to.includes(c.group) && add(c.name, c.email, c.group, r));
    });
    const order = (b: { roles: Set<RemindRole> }) => Math.min(...[...b.roles].map((r) => ALL_ROLES.indexOf(r)));
    [...box.values()]
      .sort((a, b) => order(a) - order(b) || a.name.localeCompare(b.name, 'vi'))
      .forEach((b) => {
        const rows = b.recs.map((r) => rowOf(r, date)).sort((x, y) => x.dueDate.localeCompare(y.dueDate) || x.projectCode.localeCompare(y.projectCode));
        const total = rows.reduce((t, x) => t + x.remaining, 0);
        const roles = ALL_ROLES.filter((r) => b.roles.has(r));
        const v = { NguoiNhan: b.name, VaiTro: roles.map((r) => ROLE_SHORT[r]).join(', '), SoCongNo: String(rows.length), TongConPhaiThu: fmt(total), SoNgay: String(rule.days), NgayGui: dmy(date) };
        out.push({
          runDate: date,
          rule: key,
          toName: b.name,
          toEmail: b.email,
          roles,
          subject: fill(rule.subject, v),
          intro: fill(rule.intro, v),
          rows,
          total,
          keys: b.recs.map((r) => sendKey(key, r, date, rule)),
          missingEmail: !emailOk(b.email),
        });
      });
  });
  return out;
};

/** Công nợ đang ở trạng thái nào so với quy tắc nhắc (hiển thị trên màn tổng hợp). */
export const remindStateOf = (r: Receivable, s: RemindSettings, today: string) => {
  if (remainingOf(r) <= 0) return '';
  const l = lateInfo(r, today);
  if (l.days > 0) return 'Quá hạn';
  if (l.days === 0) return 'Đến hạn';
  if (-l.days <= s.rules.soon.days) return 'Sắp đến hạn';
  return '';
};
export const addDaysIso = (d: string, k: number) => {
  const t = new Date(`${d}T00:00:00Z`);
  t.setUTCDate(t.getUTCDate() + k);
  return t.toISOString().slice(0, 10);
};
