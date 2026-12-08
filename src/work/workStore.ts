/**
 * iMIS Work — phân hệ Quản lý công việc (thay Jira).
 * Cấu hình theo tài liệu công ty VTX-SX-HD-11 v1.0 "Hướng dẫn cấu hình & quản trị Jira":
 *  - Quy chuẩn đặt tên: [Mã KH].[Mã dự án].[Mã SX / Mã KD].[Mã BH]; Project key = các mã viết liền.
 *    ⇒ mỗi mã đã cấp ở Danh sách dự án (KD / SX / outsource / bảo hành) tự sinh 1 project (thay bước "đẩy Jira").
 *  - Issue type: Epic, Story, Task, Sub-Task, Bug, Sub-Bug.
 *  - Workflow EDS_Simple_WF (Task, Sub-Task) và EDS_BUG_4DTUP_WF (Story, Epic, Bug, Sub-Bug), người thực hiện theo chức danh
 *    (PM / Team Lead, Developer, QC, BA, DevOps), màn chuyển bước: Bug Owner + Cause Category khi Resolve, lý do Reopen (đếm số lần),
 *    lý do Reject, giao QC / BA / DevOps; Defect type quyết định bước được Close.
 *  - Bug: Defect type, Severity, mô tả theo mẫu Env – Pre-conditions – Steps – Actual – Expected – Screenshot, bắt buộc liên kết "thuộc" Story / Task.
 *  - Timesheet (thay Tempo): log work hằng ngày, chuẩn 8h/ngày, nộp theo kỳ tuần (tách theo tháng), PM / Team Lead duyệt / từ chối,
 *    không thấp hơn giờ chấm công vân tay, khoá tháng sau 17:30 ngày làm việc thứ 2 của tháng sau, System Admin mở khoá kỳ.
 * Store dùng chung (useSyncExternalStore). Dữ liệu mẫu giả lập, ngày tính theo hôm nay.
 */
import { useSyncExternalStore } from 'react';
import { PROC_PEOPLE } from '../components/process/processStore';

// ==========================================================================
// Danh mục
// ==========================================================================
export type IssueType = 'Epic' | 'Story' | 'Task' | 'Sub-task' | 'Bug' | 'Sub-Bug';
export const ISSUE_TYPES: IssueType[] = ['Epic', 'Story', 'Task', 'Sub-task', 'Bug', 'Sub-Bug'];
export const TYPE_LABEL: Record<IssueType, string> = { Epic: 'Epic', Story: 'Story', Task: 'Task', 'Sub-task': 'Sub-Task', Bug: 'Bug', 'Sub-Bug': 'Sub-Bug' };
export const isSub = (t: IssueType) => t === 'Sub-task' || t === 'Sub-Bug';
export const isBugType = (t: IssueType) => t === 'Bug' || t === 'Sub-Bug';

/** Ưu tiên: 4 mốc theo quy định công ty (Low – Medium – High – Highest). */
export type Priority = 'highest' | 'high' | 'medium' | 'low';
export const PRIORITIES: Priority[] = ['highest', 'high', 'medium', 'low'];
export const PRIORITY_LABEL: Record<Priority, string> = { highest: 'Highest', high: 'High', medium: 'Medium', low: 'Low' };

export type Severity = 'critical' | 'major' | 'medium' | 'low';
export const SEVERITIES: Severity[] = ['critical', 'major', 'medium', 'low'];
export const SEVERITY_LABEL: Record<Severity, string> = { critical: 'Critical', major: 'Major', medium: 'Medium', low: 'Low' };
export const SEVERITY_DESC: Record<Severity, string> = {
  critical: 'Ảnh hưởng chức năng / dữ liệu quan trọng, hệ thống ngừng hoàn toàn, không thể xử lý gì thêm.',
  major: 'Ảnh hưởng chức năng / dữ liệu chính, làm sập hệ thống nhưng một số phần vẫn hoạt động.',
  medium: 'Ảnh hưởng chức năng nhỏ / dữ liệu không quan trọng, có cách giải quyết dễ dàng.',
  low: 'Không ảnh hưởng chức năng / dữ liệu, chỉ là bất tiện.',
};
export type DefectType = 'testing' | 'uat' | 'production' | 'review';
export const DEFECT_TYPES: DefectType[] = ['testing', 'uat', 'production', 'review'];
export const DEFECT_LABEL: Record<DefectType, string> = { testing: 'Bug testing', uat: 'Bug UAT', production: 'Bug Production', review: 'Bug review' };
export const DEFECT_CLOSE_AT: Record<DefectType, string> = { testing: 'Close tại bước Ready for testing', uat: 'Close tại bước Ready for UAT', production: 'Close tại bước Ready for production', review: 'Close tại bước review (Ready for testing)' };
export const CAUSES = [
  'Phân tích thiết kế: không có yêu cầu hoặc có nhưng không đầy đủ, rõ ràng',
  'Code hiểu sai yêu cầu',
  'Code sai logic',
  'Code sai thiết kế',
  'Sửa code sinh ra lỗi mới',
  'Phát sinh do build',
  'Missing communication',
  'Thiếu hiểu biết về công nghệ',
  'Không cẩn thận, thiếu chú ý',
  'Thiếu kỹ năng, kinh nghiệm',
  'Khác',
];
export const BUG_TEMPLATE = 'BUG - <vấn đề>\nEnv: \nPre-conditions: \nSteps: \nActual result: \nExpected result: \nScreenshot: ';

export type StatusCat = 'todo' | 'doing' | 'done';
export const CAT_LABEL: Record<StatusCat, string> = { todo: 'Chưa làm', doing: 'Đang làm', done: 'Hoàn thành' };

/** Quyền trong project. */
export type ProjRole = 'admin' | 'member' | 'viewer';
export const ROLE_LABEL: Record<ProjRole, string> = { admin: 'Project Admin', member: 'Thành viên', viewer: 'Chỉ xem' };
/** Chức danh trong project — "người thực hiện" của từng bước workflow. */
export type FuncRole = 'pm' | 'dev' | 'qc' | 'ba' | 'devops';
export const FUNC_ROLES: FuncRole[] = ['pm', 'dev', 'qc', 'ba', 'devops'];
export const FUNC_LABEL: Record<FuncRole, string> = { pm: 'PM / Team Lead', dev: 'Developer', qc: 'QC', ba: 'Business Analyst', devops: 'DevOps / Release Manager' };
export type Actor = FuncRole | 'reporter' | 'assignee';
export const ACTORS: Actor[] = ['reporter', 'assignee', 'pm', 'dev', 'qc', 'ba', 'devops'];
export const ACTOR_LABEL: Record<Actor, string> = { reporter: 'Reporter', assignee: 'Assignee', ...FUNC_LABEL };

export const RESOLUTIONS = ['Done', "Won't fix", 'Duplicate', 'Cannot reproduce'];
export const LINK_TYPES = ['thuộc', 'chứa', 'chặn', 'bị chặn bởi', 'liên quan', 'trùng với'] as const;
export type LinkType = (typeof LINK_TYPES)[number];
export const LINK_EN: Record<LinkType, string> = { thuộc: 'is contained in', chứa: 'contains', chặn: 'blocks', 'bị chặn bởi': 'is blocked by', 'liên quan': 'relates to', 'trùng với': 'duplicates' };
const LINK_INVERSE: Record<LinkType, LinkType> = { thuộc: 'chứa', chứa: 'thuộc', chặn: 'bị chặn bởi', 'bị chặn bởi': 'chặn', 'liên quan': 'liên quan', 'trùng với': 'trùng với' };

export interface WStatus {
  id: string;
  name: string;
  cat: StatusCat;
}
/** Trường phải nhập trên màn chuyển bước. */
export type ReqField = 'assignee' | 'estimate' | 'resolution' | 'bugOwner' | 'cause' | 'reason' | 'fixNote';
export const REQ_LABEL: Record<ReqField, string> = {
  assignee: 'Assignee',
  estimate: 'Ước lượng',
  resolution: 'Resolution',
  bugOwner: 'Bug Owner (người gây ra bug)',
  cause: 'Cause Category (nguyên nhân gốc)',
  reason: 'Lý do',
  fixNote: 'Mô tả cách fix',
};
export interface Transition {
  id: string;
  from: string; // id trạng thái hoặc '*' = mọi trạng thái (All)
  to: string;
  name: string;
  /** Người thực hiện được phép (theo chức danh / Reporter / Assignee). */
  actors: Actor[];
  require: ReqField[];
  /** Giao việc cho chức danh khi chuyển (vd Resolved → Ready for testing: assign cho QC). */
  assignRole?: FuncRole;
  /** Bước Reopen: bắt buộc lý do, cộng số lần reopen. */
  reopen?: boolean;
  /** Điều kiện với Bug / Sub-Bug: chỉ Defect type trong danh sách mới được qua bước này. */
  defects?: DefectType[];
}
export interface Workflow {
  id: string;
  name: string;
  appliesTo: string;
  statuses: WStatus[];
  transitions: Transition[];
}
export interface Member {
  name: string;
  role: ProjRole;
  func?: FuncRole;
}
export interface Version {
  name: string;
  date?: string;
  released?: boolean;
}
/** Cột board gộp nhiều trạng thái (như cấu hình board Jira). */
export interface Column {
  id: string;
  name: string;
  statuses: string[];
}
export type CodeKind = 'KD' | 'SX' | 'OS' | 'BH';
export const CODE_KIND_LABEL: Record<CodeKind, string> = { KD: 'Mã kinh doanh', SX: 'Mã sản xuất', OS: 'Mã outsource', BH: 'Mã bảo hành' };
export interface WProject {
  id: string;
  key: string;
  /** Tên theo quy chuẩn: [Mã KH].[Mã dự án].[Mã SX/KD].[Mã BH]. */
  name: string;
  /** Tên dự án ở Danh sách dự án (hiển thị kèm). */
  title: string;
  description: string;
  lead: string;
  board: 'scrum' | 'kanban';
  bizCode?: string; // mã tổng dự án iMIS
  code?: string; // mã sinh project (KD / SX / outsource / bảo hành)
  codeKind?: CodeKind;
  division?: string;
  auto?: boolean;
  members: Member[];
  components: string[];
  versions: Version[];
  /** Workflow mặc định (Story, Epic, Bug, Sub-Bug). */
  workflowId: string;
  /** Workflow theo loại issue (Task, Sub-Task ⇒ EDS_Simple_WF). */
  typeWorkflows: Partial<Record<IssueType, string>>;
  columns: Column[];
  wip: Record<string, number>;
  estimate: 'points' | 'hours';
  archived?: boolean;
  seq: number;
  createdAt: string;
  createdBy: string;
}
export interface Comment {
  id: string;
  by: string;
  at: string;
  text: string;
  edited?: boolean;
}
export interface Worklog {
  id: string;
  by: string;
  date: string; // YYYY-MM-DD
  hours: number;
  note: string;
  at: string;
  /** % tiến độ (task kéo dài hơn 1 ngày). */
  progress?: number;
}
export interface Change {
  at: string;
  by: string;
  field: string;
  from: string;
  to: string;
}
export interface Attachment {
  id: string;
  name: string;
  size: number;
  by: string;
  at: string;
  url?: string;
  kind?: string;
}
export interface Issue {
  id: string;
  key: string;
  projectId: string;
  type: IssueType;
  summary: string;
  description: string;
  status: string;
  priority: Priority;
  assignee: string;
  reporter: string;
  labels: string[];
  components: string[];
  fixVersion: string;
  sprintId: string;
  epicId: string;
  parentId: string;
  points?: number;
  /** Original Estimate (giờ). */
  estimateH?: number;
  startDate: string;
  due: string;
  rank: number;
  links: { type: LinkType; issueId: string }[];
  watchers: string[];
  comments: Comment[];
  attachments: Attachment[];
  worklogs: Worklog[];
  history: Change[];
  resolution: string;
  // ---- Bug ----
  severity?: Severity;
  defectType?: DefectType;
  bugOwner: string;
  cause: string;
  fixNote: string;
  reopenCount: number;
  reopens: { at: string; by: string; reason: string }[];
  rejectReason: string;
  progress?: number;
  /** Gắn cờ (Flagged) — đang vướng, cần hỗ trợ. */
  flagged?: boolean;
  /** Kanban backlog: đã chọn đưa lên board (Selected for Development). */
  kanbanSel?: boolean;
  createdAt: string;
  updatedAt: string;
  resolvedAt: string;
  archived?: boolean;
}
export interface Sprint {
  id: string;
  projectId: string;
  name: string;
  goal: string;
  start: string;
  end: string;
  state: 'future' | 'active' | 'closed';
  committed?: number;
  completed?: number;
  closedAt?: string;
}
// ==========================================================================
// Board (như Jira Agile board: 1 project có thể có nhiều board Scrum / Kanban)
// ==========================================================================
export type BoardType = 'scrum' | 'kanban';
export interface BoardColumn extends Column {
  /** Giới hạn tối thiểu / tối đa (WIP) theo ràng buộc của board. */
  min?: number;
  max?: number;
}
export type QfKind = 'mine' | 'recent' | 'unassigned' | 'overdue' | 'due3' | 'flagged' | 'people' | 'func' | 'types' | 'statuses' | 'labels' | 'priorities' | 'epics' | 'versions';
export const QF_KIND_LABEL: Record<QfKind, string> = {
  mine: 'Việc của tôi',
  recent: 'Cập nhật 1 ngày qua',
  unassigned: 'Chưa giao người',
  overdue: 'Quá hạn',
  due3: 'Đến hạn trong 3 ngày',
  flagged: 'Đang gắn cờ',
  people: 'Theo người nhận',
  func: 'Theo nhóm chức danh',
  types: 'Theo loại issue',
  statuses: 'Theo trạng thái',
  labels: 'Theo nhãn',
  priorities: 'Theo ưu tiên',
  epics: 'Theo Epic',
  versions: 'Theo Fix Version',
};
export const QF_NEEDS_VALUES: QfKind[] = ['people', 'func', 'types', 'statuses', 'labels', 'priorities', 'epics', 'versions'];
export interface QuickFilter {
  id: string;
  name: string;
  kind: QfKind;
  values: string[];
}
export type SwimlaneBy = 'none' | 'story' | 'assignee' | 'epic' | 'priority';
export const SWIMLANE_LABEL: Record<SwimlaneBy, string> = { none: 'Không chia', story: 'Theo Story (sub-task nằm dưới issue cha)', assignee: 'Theo người nhận', epic: 'Theo Epic', priority: 'Theo ưu tiên (tuỳ chỉnh)' };
export interface PriorityLane {
  name: string;
  priorities: Priority[];
}
export type CardColorBy = 'none' | 'assignee' | 'priority' | 'type';
export const CARD_COLOR_LABEL: Record<CardColorBy, string> = { none: 'Không tô', assignee: 'Theo người nhận', priority: 'Theo ưu tiên', type: 'Theo loại issue' };
export type ConstraintBy = 'none' | 'count' | 'countNoSub';
export const CONSTRAINT_LABEL: Record<ConstraintBy, string> = { none: 'Không giới hạn', count: 'Số issue', countNoSub: 'Số issue, không tính sub-task' };
export interface WBoard {
  id: string;
  name: string;
  type: BoardType;
  /** Board lấy issue của các project này (tương đương filter "project in (...)"). */
  projects: string[];
  admins: string[];
  columns: BoardColumn[];
  constraint: ConstraintBy;
  /** Kanban: bật Kanban backlog (Backlog tách khỏi board, chọn việc đưa lên cột To Do). */
  kanbanBacklog: boolean;
  swimlane: SwimlaneBy;
  lanes: PriorityLane[];
  quickFilters: QuickFilter[];
  cardColor: CardColorBy;
  estimation: 'points' | 'hours' | 'none';
  /** Kanban: ẩn việc đã xong quá N ngày (0 = không ẩn). */
  doneCutoff: number;
  /** Kanban: chỉ hiện issue của version chưa phát hành hoặc chưa gán version. */
  unreleasedOnly: boolean;
  daysInColumn: boolean;
  createdBy: string;
  createdAt: string;
}

export interface Notif {
  id: string;
  to: string;
  at: string;
  text: string;
  issueId: string;
  kind: 'assigned' | 'mention' | 'watching' | 'status' | 'timesheet';
  read: boolean;
  emailed: boolean;
}
export interface Criteria {
  text: string;
  projects: string[];
  types: IssueType[];
  cats: StatusCat[];
  assignees: string[];
  priorities: Priority[];
  labels: string[];
  sprint: '' | 'active' | 'none';
  updatedDays: number;
  onlyOpen: boolean;
}
export const EMPTY_CRITERIA: Criteria = { text: '', projects: [], types: [], cats: [], assignees: [], priorities: [], labels: [], sprint: '', updatedDays: 0, onlyOpen: false };
export interface SavedFilter {
  id: string;
  name: string;
  owner: string;
  shared: boolean;
  criteria: Criteria;
}
export interface Audit {
  at: string;
  by: string;
  projectId: string;
  action: string;
  detail: string;
}
export interface NotifPrefs {
  assigned: boolean;
  mention: boolean;
  watching: boolean;
  status: boolean;
  email: boolean;
  digest: boolean;
}
const DEFAULT_PREFS: NotifPrefs = { assigned: true, mention: true, watching: true, status: false, email: true, digest: true };

// ---- Timesheet (thay Tempo) ----
export type SheetStatus = 'open' | 'submitted' | 'approved' | 'rejected';
export const SHEET_LABEL: Record<SheetStatus, string> = { open: 'Đang mở', submitted: 'Chờ duyệt', approved: 'Đã duyệt', rejected: 'Bị từ chối' };
export interface Sheet {
  id: string; // `${user}|${periodStart}`
  user: string;
  start: string; // ngày đầu kỳ
  end: string;
  status: SheetStatus;
  reviewer: string;
  submittedAt?: string;
  decidedAt?: string;
  decidedBy?: string;
  reason?: string;
  log: { at: string; by: string; action: string; note?: string }[];
}
export interface Team {
  id: string;
  name: string;
  lead: string;
  members: string[];
  projects: string[];
  system?: boolean; // nhóm Tracking mặc định
}
export interface PeriodUnlock {
  month: string; // YYYY-MM
  by: string;
  at: string;
  reason: string;
  until: string; // YYYY-MM-DD
}

export interface WorkState {
  projects: WProject[];
  workflows: Workflow[];
  issues: Issue[];
  sprints: Sprint[];
  boards: WBoard[];
  notifs: Notif[];
  filters: SavedFilter[];
  audit: Audit[];
  prefs: Record<string, NotifPrefs>;
  labels: string[];
  sheets: Sheet[];
  teams: Team[];
  unlocks: PeriodUnlock[];
  fieldPrefs: Record<string, boolean>; // "Configure Fields": hiện trường tuỳ chọn
}

// ==========================================================================
// Ngày giờ
// ==========================================================================
export const todayIso = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
export const addDays = (d: string, k: number) => {
  const t = new Date(`${d}T00:00:00Z`);
  t.setUTCDate(t.getUTCDate() + k);
  return t.toISOString().slice(0, 10);
};
export const daysBetween = (a: string, b: string) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86_400_000);
export const weekdayOf = (d: string) => new Date(`${d}T00:00:00Z`).getUTCDay();
export const mondayOf = (d: string) => addDays(d, -((weekdayOf(d) + 6) % 7));
export const dmy = (d: string) => (d ? d.slice(0, 10).split('-').reverse().join('/') : '');
export const nowIso = () => new Date().toISOString();
export const dt = (iso: string) => {
  if (!iso) return '';
  const d = new Date(iso);
  return `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}/${d.getFullYear()} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
};
/** ISO của 1 giờ cụ thể trong ngày (giờ máy). */
export const at = (day: string, h = 9, m = 0) => {
  const d = new Date(`${day}T00:00:00`);
  d.setHours(h, m, 0, 0);
  return d.toISOString();
};
export const isWorkday = (d: string) => weekdayOf(d) >= 1 && weekdayOf(d) <= 5;
export const nextWorkday = (d: string, n = 1) => {
  let x = d;
  let k = 0;
  while (k < n) {
    x = addDays(x, 1);
    if (isWorkday(x)) k++;
  }
  return x;
};
export const monthEnd = (m: string) => addDays(`${addDays(`${m}-28`, 4).slice(0, 7)}-01`, -1);

// ==========================================================================
// Nhân sự (lấy từ iMIS)
// ==========================================================================
export const WORK_PEOPLE = [...PROC_PEOPLE];
/** System Admin của iMIS Work (cấu hình chung, mở khoá kỳ chốt công). */
export const SYS_ADMINS = ['Nguyễn Văn An'];
export const initials = (n: string) => {
  const w = n.trim().split(/\s+/);
  return ((w.length > 1 ? w[w.length - 2][0] : '') + (w[w.length - 1]?.[0] || '')).toUpperCase();
};

// ==========================================================================
// Workflow theo tài liệu công ty
// ==========================================================================
const S_ = (id: string, name: string, cat: StatusCat): WStatus => ({ id, name, cat });
export const ST = {
  open: S_('open', 'Open', 'todo'),
  reopened: S_('reopened', 'Reopened', 'todo'),
  inprogress: S_('inprogress', 'In Progress', 'doing'),
  resolved: S_('resolved', 'Resolved', 'doing'),
  rft: S_('rft', 'Ready for testing', 'doing'),
  passtest: S_('passtest', 'Pass testing', 'doing'),
  rfuat: S_('rfuat', 'Ready for UAT', 'doing'),
  passuat: S_('passuat', 'Passed UAT', 'doing'),
  rfprod: S_('rfprod', 'Ready for production', 'doing'),
  rejected: S_('rejected', 'Rejected', 'done'),
  closed: S_('closed', 'Closed', 'done'),
};
const T = (id: string, from: string, to: string, name: string, actors: Actor[], require: ReqField[] = [], x: Partial<Transition> = {}): Transition => ({ id, from, to, name, actors, require, ...x });
/** EDS_Simple_WF — Task, Sub-Task. */
export const WF_SIMPLE: Workflow = {
  id: 'EDS_Simple_WF',
  name: 'EDS_Simple_WF',
  appliesTo: 'Task, Sub-Task',
  statuses: [ST.open, ST.inprogress, ST.resolved, ST.closed, ST.rejected, ST.reopened],
  transitions: [
    T('s1', 'open', 'inprogress', 'Start Progress', ['reporter', 'assignee', 'pm'], ['assignee']),
    T('s2', 'inprogress', 'resolved', 'Resolve', ['assignee']),
    T('s3', 'inprogress', 'open', 'Stop Progress', ['assignee', 'pm']),
    T('s4', 'inprogress', 'closed', 'Close', ['reporter', 'pm'], ['resolution']),
    T('s5', 'resolved', 'closed', 'Close', ['reporter', 'pm'], ['resolution']),
    T('s6', 'rejected', 'inprogress', 'Start Progress', ['assignee', 'pm']),
    T('s7', 'reopened', 'inprogress', 'Start Progress', ['reporter', 'assignee', 'pm'], ['assignee']),
    T('s8', '*', 'rejected', 'Reject', ['reporter', 'assignee', 'pm'], ['reason']),
    T('s9', '*', 'reopened', 'Reopen', ['reporter', 'pm'], ['reason'], { reopen: true }),
  ],
};
/** EDS_BUG_4DTUP_WF — Story, Epic, Bug, Sub-Bug. */
export const WF_BUG4: Workflow = {
  id: 'EDS_BUG_4DTUP_WF',
  name: 'EDS_BUG_4DTUP_WF',
  appliesTo: 'Story, Epic, Bug, Sub-Bug',
  statuses: [ST.open, ST.inprogress, ST.resolved, ST.rft, ST.passtest, ST.rfuat, ST.passuat, ST.rfprod, ST.closed, ST.rejected, ST.reopened],
  transitions: [
    T('b1', 'open', 'inprogress', 'Start Progress', ['pm'], ['assignee'], { assignRole: 'dev' }),
    T('b2', 'inprogress', 'open', 'Stop Progress', ['dev', 'pm']),
    T('b3', 'inprogress', 'resolved', 'Resolve', ['dev', 'assignee'], ['bugOwner', 'cause', 'fixNote']),
    T('b4', 'resolved', 'rft', 'Ready for testing', ['dev', 'assignee'], ['assignee'], { assignRole: 'qc' }),
    T('b5', 'rft', 'passtest', 'Pass testing', ['qc']),
    T('b6', 'rft', 'rfuat', 'Ready for UAT', ['qc'], ['assignee'], { assignRole: 'ba' }),
    T('b7', 'rft', 'closed', 'Close', ['qc'], ['bugOwner', 'resolution'], { defects: ['testing', 'review'] }),
    T('b8', 'passtest', 'rfuat', 'Ready for UAT', ['qc'], ['assignee'], { assignRole: 'ba' }),
    T('b9', 'passtest', 'closed', 'Close', ['qc'], ['bugOwner', 'resolution'], { defects: ['testing', 'review'] }),
    T('b10', 'rfuat', 'passuat', 'Passed UAT', ['ba']),
    T('b11', 'rfuat', 'closed', 'Close', ['ba'], ['bugOwner', 'resolution'], { defects: ['testing', 'review', 'uat'] }),
    T('b12', 'passuat', 'rfprod', 'Ready for production', ['ba'], ['assignee'], { assignRole: 'devops' }),
    T('b13', 'passuat', 'closed', 'Close', ['ba'], ['bugOwner', 'resolution'], { defects: ['testing', 'review', 'uat'] }),
    T('b14', 'rfprod', 'closed', 'Close', ['devops', 'pm'], ['bugOwner', 'resolution']),
    T('b15', 'rejected', 'inprogress', 'Start Progress', ['pm'], ['assignee'], { assignRole: 'dev' }),
    T('b16', 'reopened', 'inprogress', 'Start Progress', ['qc', 'pm'], ['assignee'], { assignRole: 'dev' }),
    T('b17', '*', 'rejected', 'Reject', ['dev', 'pm'], ['reason']),
    T('b18', '*', 'reopened', 'Reopen', ['qc', 'pm'], ['reason'], { reopen: true }),
  ],
};
export const DEFAULT_COLUMNS: Column[] = [
  { id: 'c-open', name: 'Open', statuses: ['open', 'reopened'] },
  { id: 'c-prog', name: 'In Progress', statuses: ['inprogress'] },
  { id: 'c-res', name: 'Resolved', statuses: ['resolved'] },
  { id: 'c-test', name: 'Testing', statuses: ['rft', 'passtest'] },
  { id: 'c-uat', name: 'UAT', statuses: ['rfuat', 'passuat'] },
  { id: 'c-prod', name: 'Ready for production', statuses: ['rfprod'] },
  { id: 'c-done', name: 'Done', statuses: ['closed', 'rejected'] },
];
export const DEFAULT_TYPE_WF: Partial<Record<IssueType, string>> = { Task: WF_SIMPLE.id, 'Sub-task': WF_SIMPLE.id };

// ==========================================================================
// Quy chuẩn đặt tên project
// ==========================================================================
/** Tên project = mã theo quy chuẩn [Mã KH].[Mã dự án].[Mã SX/KD].[Mã BH]; key = các mã viết liền. */
export const projectNameOf = (code: string) => code;
export const projectKeyOf = (code: string) => code.replace(/[^0-9A-Za-z]/g, '').toUpperCase();
/** Mã project cho project nội bộ (không gắn mã dự án): chữ cái đầu các từ. */
export const keyFrom = (name: string, used: string[]) => {
  const w = name
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toUpperCase()
    .replace(/[^A-Z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((x) => /^[A-Z]/.test(x));
  let base = w.map((x) => x[0]).join('').slice(0, 4) || 'PRJ';
  if (base.length < 2) base = (w[0] || 'PRJ').slice(0, 3);
  let k = base;
  let i = 2;
  while (used.includes(k)) k = `${base}${i++}`;
  return k;
};

// ==========================================================================
// Dữ liệu mẫu
// ==========================================================================
const hash = (s: string) => [...s].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7);
const pick = <X,>(xs: X[], seed: string) => xs[hash(seed) % xs.length];

interface SeedDef {
  description: string;
  team: { name: string; role: ProjRole; func: FuncRole }[];
  epics: string[];
  stories: string[];
  bugs: string[];
  tasks: string[];
  components: string[];
  board: 'scrum' | 'kanban';
}
const SEEDS: SeedDef[] = [
  {
    description: 'Dự án nội bộ: xây phân hệ Quản lý công việc trong iMIS thay cho Jira — giai đoạn 1 (MVP).',
    team: [
      { name: 'Nguyễn Văn An', role: 'admin', func: 'pm' },
      { name: 'Trần Thị Bình', role: 'member', func: 'ba' },
      { name: 'Lê Hoàng Cường', role: 'member', func: 'dev' },
      { name: 'Hoàng Minh Đức', role: 'member', func: 'dev' },
      { name: 'Phạm Thu Dung', role: 'member', func: 'qc' },
      { name: 'Vũ Thị Giang', role: 'member', func: 'devops' },
      { name: 'Đặng Quốc Huy', role: 'viewer', func: 'dev' },
    ],
    epics: ['Nền tảng & phân quyền', 'Issue & workflow', 'Board, backlog & sprint', 'Báo cáo & thông báo', 'Timesheet thay Tempo'],
    stories: [
      'Đăng nhập bằng tài khoản iMIS, không tạo người dùng riêng',
      'Phân quyền Project Admin / Thành viên / Chỉ xem theo project',
      'Tạo issue nhanh ngay trên board',
      'Form issue theo trường bắt buộc của từng loại',
      'Workflow EDS_BUG_4DTUP_WF với màn chuyển bước',
      'Kéo thả thẻ trên board để chuyển trạng thái',
      'Backlog: kéo issue vào sprint, sắp thứ tự ưu tiên',
      'Bắt đầu / hoàn thành sprint, chuyển việc dở sang sprint sau',
      'Biểu đồ burndown của sprint đang chạy',
      'Trang Việc của tôi: việc được giao, sắp đến hạn',
      'Thông báo khi được giao việc hoặc bị nhắc tên',
      'Submit timesheet tuần và PM duyệt',
      'Tự tạo project khi dự án được cấp mã',
      'Bộ lọc nâng cao, lưu và chia sẻ bộ lọc',
      'Báo cáo chất lượng bug theo nguyên nhân',
    ],
    bugs: ['Kéo thẻ sang cột Done không hỏi Resolution', 'Burndown lệch 1 ngày khi sprint bắt đầu thứ 7', 'Tìm theo mã issue chữ thường không ra kết quả', 'Log work 0,5 giờ bị làm tròn thành 1 giờ', 'Thông báo gửi trùng 2 lần khi sửa người nhận'],
    tasks: ['Thiết kế CSDL bảng issue, sprint, workflow', 'Viết API phân trang danh sách issue', 'Dựng màn hình mẫu (prototype) cho BA duyệt', 'Viết kịch bản kiểm thử sprint 3', 'Chuẩn bị dữ liệu chuyển đổi thử từ Jira'],
    components: ['Backend', 'Frontend', 'Tích hợp', 'Báo cáo'],
    board: 'scrum',
  },
  {
    description: '',
    team: [
      { name: 'Trần Thị Bình', role: 'admin', func: 'pm' },
      { name: 'Nguyễn Văn An', role: 'admin', func: 'pm' },
      { name: 'Ngô Thị Lan', role: 'member', func: 'ba' },
      { name: 'Đặng Quốc Huy', role: 'member', func: 'dev' },
      { name: 'Đỗ Văn Khánh', role: 'member', func: 'dev' },
      { name: 'Bùi Thanh Hương', role: 'member', func: 'qc' },
      { name: 'Dương Minh Long', role: 'member', func: 'devops' },
    ],
    epics: ['Thu thập & chuẩn hoá dữ liệu', 'Kho dữ liệu', 'Báo cáo phân tích'],
    stories: [
      'Kết nối nguồn dữ liệu bán hàng hằng ngày',
      'Chuẩn hoá danh mục khách hàng trùng lặp',
      'Thiết kế mô hình dữ liệu kho (star schema)',
      'Lịch chạy ETL hằng đêm và cảnh báo lỗi',
      'Dashboard doanh thu theo kênh',
      'Báo cáo phân nhóm khách hàng (RFM)',
      'Phân quyền xem báo cáo theo chi nhánh',
      'Tài liệu hướng dẫn sử dụng cho khách hàng',
    ],
    bugs: ['ETL dừng khi file nguồn có dòng trống', 'Dashboard hiển thị sai múi giờ', 'Số khách hàng mới tháng 11 bị đếm trùng', 'Xuất Excel báo cáo RFM thiếu cột'],
    tasks: ['Họp chốt phạm vi với khách hàng', 'Cài đặt môi trường kiểm thử', 'Nghiệm thu giai đoạn 1'],
    components: ['ETL', 'Kho dữ liệu', 'Dashboard'],
    board: 'scrum',
  },
  {
    description: 'Đội vận hành dùng bảng Kanban.',
    team: [
      { name: 'Dương Minh Long', role: 'admin', func: 'pm' },
      { name: 'Nguyễn Văn An', role: 'member', func: 'dev' },
      { name: 'Lý Thu Mai', role: 'member', func: 'dev' },
      { name: 'Phan Văn Nam', role: 'member', func: 'qc' },
      { name: 'Trịnh Thị Oanh', role: 'member', func: 'ba' },
      { name: 'Phạm Thu Dung', role: 'member', func: 'devops' },
    ],
    epics: ['Vận hành hệ thống', 'Yêu cầu thay đổi'],
    stories: ['Bổ sung báo cáo tồn kho theo kho con', 'Thêm trường mã số thuế cho khách hàng doanh nghiệp', 'Tự động gửi email hoá đơn cho khách hàng'],
    bugs: ['Không in được phiếu xuất kho khổ A5', 'Đăng nhập chậm vào giờ cao điểm', 'Sai thuế suất mặt hàng nông sản'],
    tasks: ['Sao lưu dữ liệu định kỳ tháng 12', 'Gia hạn chứng chỉ SSL', 'Cập nhật bản vá bảo mật máy chủ'],
    components: ['Ứng dụng', 'Hạ tầng'],
    board: 'kanban',
  },
];

export const mkIssue = (p: WProject, n: number, x: Partial<Issue> & Pick<Issue, 'type' | 'summary' | 'status' | 'createdAt'>): Issue => ({
  id: `${p.key}-${n}`,
  key: `${p.key}-${n}`,
  projectId: p.id,
  description: '',
  priority: 'medium',
  assignee: '',
  reporter: p.lead,
  labels: [],
  components: [],
  fixVersion: '',
  sprintId: '',
  epicId: '',
  parentId: '',
  startDate: '',
  due: '',
  rank: n * 10,
  links: [],
  watchers: [],
  comments: [],
  attachments: [],
  worklogs: [],
  history: [],
  resolution: '',
  bugOwner: '',
  cause: '',
  fixNote: '',
  reopenCount: 0,
  reopens: [],
  rejectReason: '',
  updatedAt: x.createdAt,
  resolvedAt: '',
  ...x,
});

const baseProject = (id: string, key: string, name: string, title: string, lead: string, board: 'scrum' | 'kanban', extra: Partial<WProject>): WProject => ({
  id,
  key,
  name,
  title,
  description: '',
  lead,
  board,
  members: [{ name: lead, role: 'admin', func: 'pm' }],
  components: [],
  versions: [],
  workflowId: WF_BUG4.id,
  typeWorkflows: { ...DEFAULT_TYPE_WF },
  columns: DEFAULT_COLUMNS,
  wip: board === 'kanban' ? { 'c-prog': 3 } : { 'c-prog': 4, 'c-test': 4 },
  estimate: board === 'kanban' ? 'hours' : 'points',
  seq: 0,
  createdAt: nowIso(),
  createdBy: lead,
  ...extra,
});

const BUG_PATH = ['open', 'inprogress', 'resolved', 'rft', 'passtest', 'rfuat', 'passuat', 'rfprod'];
const SIMPLE_PATH = ['open', 'inprogress', 'resolved'];

/** Sinh project mẫu + issue + sprint (ngày tính theo hôm nay). */
const seedProject = (def: SeedDef, p0: WProject): { p: WProject; issues: Issue[]; sprints: Sprint[] } => {
  const today = todayIso();
  const mon = mondayOf(today);
  const p: WProject = {
    ...p0,
    description: def.description || p0.description,
    members: def.team.map((m) => ({ name: m.name, role: m.role, func: m.func })),
    lead: def.team[0].name,
    components: def.components,
    versions: def.board === 'kanban' ? [] : [{ name: 'v1.0', date: addDays(mon, -14), released: true }, { name: 'v1.1', date: addDays(mon, 11) }, { name: 'v2.0', date: addDays(mon, 60) }],
    board: def.board,
    estimate: def.board === 'kanban' ? 'hours' : 'points',
    wip: def.board === 'kanban' ? { 'c-prog': 3 } : { 'c-prog': 4, 'c-test': 4 },
    createdAt: at(addDays(mon, -56)),
  };
  const key = p.key;
  const id = p.id;
  const sprints: Sprint[] = [];
  if (def.board === 'scrum') {
    for (let s = 0; s < 5; s++) {
      const start = addDays(mon, -7 - (3 - s) * 14);
      const end = addDays(start, 11);
      sprints.push({
        id: `${id}-s${s + 1}`,
        projectId: id,
        name: `${key} Sprint ${s + 1}`,
        goal: s === 3 ? 'Hoàn thành board kéo thả, backlog và burndown' : s === 4 ? 'Báo cáo, thông báo, timesheet thay Tempo' : `Mục tiêu sprint ${s + 1}`,
        start: s <= 3 ? start : '',
        end: s <= 3 ? end : '',
        state: s < 3 ? 'closed' : s === 3 ? 'active' : 'future',
        closedAt: s < 3 ? at(end, 17) : undefined,
      });
    }
  }
  const byFunc = (f: FuncRole) => def.team.filter((m) => m.func === f && m.role !== 'viewer').map((m) => m.name);
  const devs = byFunc('dev').length ? byFunc('dev') : [def.team[0].name];
  const qcs = byFunc('qc').length ? byFunc('qc') : devs;
  const bas = byFunc('ba').length ? byFunc('ba') : devs;
  const pm = def.team[0].name;
  const issues: Issue[] = [];
  let n = 0;
  const next = () => ++n;
  /** Người giữ issue theo trạng thái (đúng người thực hiện của workflow). */
  const holder = (st: string, seed: string) => (['rft', 'passtest'].includes(st) ? pick(qcs, seed) : ['rfuat', 'passuat'].includes(st) ? pick(bas, seed) : st === 'rfprod' ? byFunc('devops')[0] || pm : pick(devs, seed));
  const epicIds = def.epics.map((e, i) => {
    const k = next();
    const done = i === 0 && def.board === 'scrum';
    const iss = mkIssue(p, k, { type: 'Epic', summary: e, status: done ? 'closed' : 'inprogress', createdAt: at(addDays(mon, -55 + i)), priority: 'high', resolution: done ? 'Done' : '', resolvedAt: done ? at(addDays(mon, -10), 16) : '', assignee: pm, reporter: pm, startDate: addDays(mon, -55 + i * 7), due: addDays(mon, 7 + i * 10) });
    issues.push(iss);
    return iss.id;
  });
  const work: { type: IssueType; summary: string }[] = [
    ...def.stories.map((s) => ({ type: 'Story' as IssueType, summary: s })),
    ...def.tasks.map((s) => ({ type: 'Task' as IssueType, summary: s })),
    ...def.bugs.map((s) => ({ type: 'Bug' as IssueType, summary: s })),
  ].sort((a, b) => hash(a.summary) - hash(b.summary));
  const labelsPool = ['ui', 'api', 'hieu-nang', 'khach-hang', 'bao-mat', 'du-lieu'];
  work.forEach((w, i) => {
    const k = next();
    const seed = `${key}-${w.summary}`;
    const created = addDays(mon, -50 + Math.floor((i * 48) / work.length));
    const path = w.type === 'Task' ? SIMPLE_PATH : BUG_PATH;
    let sprintId = '';
    let status = 'open';
    let resolvedAt = '';
    let resolution = '';
    const r = i / work.length;
    const h = hash(seed) % 10;
    const inFlight = () => path[1 + (hash(seed + 'p') % (path.length - 1))];
    if (def.board === 'scrum') {
      if (r < 0.4) {
        const s = Math.min(2, Math.floor((r / 0.4) * 3));
        sprintId = sprints[s].id;
        status = 'closed';
        resolvedAt = at(addDays(sprints[s].start, 3 + (hash(seed) % 8)), 15);
        resolution = 'Done';
      } else if (r < 0.75) {
        sprintId = sprints[3].id;
        if (h < 4) {
          status = 'closed';
          resolvedAt = at(addDays(sprints[3].start, 1 + (hash(seed + 'r') % Math.max(1, daysBetween(sprints[3].start, today)))), 16);
          resolution = 'Done';
        } else if (h < 9) status = inFlight();
      } else if (r < 0.85) sprintId = sprints[4].id;
    } else {
      if (h < 4) {
        status = 'closed';
        resolvedAt = at(addDays(created, 2 + (hash(seed) % 6)), 15);
        resolution = 'Done';
      } else if (h < 7) status = inFlight();
    }
    if (resolvedAt && resolvedAt.slice(0, 10) > today) resolvedAt = at(today, 8);
    const assignee = status === 'open' && hash(seed + 'a') % 3 === 0 ? '' : status === 'closed' ? pick(devs, seed + 'as') : holder(status, seed + 'as');
    const pts = w.type === 'Bug' ? pick([1, 2, 3], seed) : w.type === 'Task' ? pick([1, 2, 3, 5], seed) : pick([2, 3, 5, 8], seed);
    const bug = w.type === 'Bug';
    const resolvedStep = BUG_PATH.indexOf(status) >= 2 || status === 'closed';
    const startDate = addDays(created, 1 + (hash(seed + 's') % 4));
    issues.push(
      mkIssue(p, k, {
        type: w.type,
        summary: w.summary,
        status,
        createdAt: at(created, 10),
        updatedAt: resolvedAt || at(addDays(today, -(hash(seed) % 6)), 14),
        priority: bug ? pick(['highest', 'high', 'medium'] as Priority[], seed) : pick(['high', 'medium', 'medium', 'low'] as Priority[], seed),
        assignee,
        reporter: bug ? pick(qcs, seed + 'rq') : pick([pm, bas[0] || pm], seed + 'rp'),
        labels: hash(seed) % 3 === 0 ? [pick(labelsPool, seed + 'l')] : [],
        components: [pick(def.components, seed + 'c')],
        fixVersion: def.board === 'scrum' && sprintId ? (sprints.findIndex((s) => s.id === sprintId) < 3 ? 'v1.0' : 'v1.1') : '',
        sprintId,
        epicId: epicIds[hash(seed + 'e') % epicIds.length],
        points: def.board === 'scrum' ? pts : undefined,
        estimateH: pts * 4,
        startDate,
        due: status !== 'closed' && hash(seed + 'd') % 2 === 0 ? addDays(today, (hash(seed + 'd') % 12) - 3) : addDays(startDate, pts + 2),
        resolution,
        resolvedAt,
        watchers: [assignee, pm].filter(Boolean),
        severity: bug ? pick(['critical', 'major', 'medium', 'medium', 'low'] as Severity[], seed + 'sv') : undefined,
        defectType: bug ? pick(['testing', 'testing', 'uat', 'production', 'review'] as DefectType[], seed + 'dt') : undefined,
        bugOwner: bug && resolvedStep ? pick(devs, seed + 'bo') : '',
        cause: bug && resolvedStep ? pick(CAUSES, seed + 'ca') : '',
        fixNote: bug && resolvedStep ? 'Đã sửa điều kiện kiểm tra, bổ sung unit test.' : '',
        reopenCount: bug && hash(seed + 'ro') % 4 === 0 ? 1 + (hash(seed + 'r2') % 2) : 0,
        description: bug
          ? `BUG - ${w.summary}\nEnv: UAT\nPre-conditions: Đăng nhập tài khoản thử nghiệm\nSteps: 1. Mở màn hình liên quan 2. Thao tác như mô tả\nActual result: ${w.summary.toLowerCase()}\nExpected result: Hệ thống xử lý đúng\nScreenshot: (đính kèm)`
          : `Là người dùng, tôi muốn: ${w.summary.toLowerCase()}.\n\nTiêu chí nghiệm thu:\n- Làm được trên dữ liệu thật\n- Có kiểm thử`,
      }),
    );
  });
  // Bug bắt buộc liên kết "thuộc" Story / Task; số lần reopen ⇒ lịch sử reopen
  const parents = issues.filter((x) => x.type === 'Story' || x.type === 'Task');
  issues
    .filter((x) => x.type === 'Bug')
    .forEach((b, j) => {
      const par = parents[(hash(b.id) + j) % parents.length];
      b.links.push({ type: 'thuộc', issueId: par.id });
      par.links.push({ type: 'chứa', issueId: b.id });
      b.reopens = Array.from({ length: b.reopenCount }, (_, q) => ({ at: at(addDays(b.createdAt.slice(0, 10), 3 + q * 2), 10), by: b.reporter, reason: q === 0 ? 'Kiểm thử lại vẫn lỗi với dữ liệu có ký tự đặc biệt' : 'Lỗi tái phát sau khi build bản mới' }));
    });
  // Sub-task / Sub-Bug cho vài story trong sprint đang chạy
  issues
    .filter((x) => x.type === 'Story' && sprints[3] && x.sprintId === sprints[3].id)
    .slice(0, 3)
    .forEach((parent, j) => {
      const pDone = parent.status === 'closed';
      ['Thiết kế giao diện', 'Làm API', 'Viết kiểm thử'].forEach((s, q) => {
        const k = next();
        const done = pDone || (q < j + 1 && parent.status !== 'open');
        issues.push(
          mkIssue(p, k, {
            type: 'Sub-task',
            summary: s,
            status: done ? 'closed' : q === j + 1 && parent.status !== 'open' ? 'inprogress' : 'open',
            createdAt: parent.createdAt,
            updatedAt: parent.updatedAt,
            parentId: parent.id,
            sprintId: parent.sprintId,
            assignee: parent.assignee || devs[0],
            resolution: done ? 'Done' : '',
            resolvedAt: done ? parent.updatedAt : '',
            components: parent.components,
            estimateH: 4 + q * 2,
            startDate: parent.startDate,
            due: parent.due,
          }),
        );
      });
      if (j === 0) {
        const k = next();
        issues.push(
          mkIssue(p, k, {
            type: 'Sub-Bug',
            summary: 'Sai định dạng ngày trên màn hình',
            status: 'inprogress',
            createdAt: parent.createdAt,
            parentId: parent.id,
            sprintId: parent.sprintId,
            assignee: devs[0],
            reporter: qcs[0],
            severity: 'low',
            defectType: 'testing',
            priority: 'medium',
            description: `BUG - Sai định dạng ngày\nEnv: Test\nPre-conditions: \nSteps: Mở màn hình\nActual result: hiển thị MM/DD\nExpected result: DD/MM/YYYY\nScreenshot: `,
          }),
        );
      }
    });
  issues
    .filter((x) => x.type !== 'Epic')
    .forEach((x, i) => {
      if (x.assignee && i % 3 === 0) x.comments.push({ id: `c-${x.id}-1`, by: x.reporter, at: at(addDays(x.createdAt.slice(0, 10), 1), 9, 15), text: `@${x.assignee} nhờ em xem giúp, cần xong trước demo cuối sprint.` });
      if (x.assignee && i % 4 === 1) x.comments.push({ id: `c-${x.id}-2`, by: x.assignee, at: at(addDays(x.createdAt.slice(0, 10), 2), 16, 40), text: 'Đã nhận, em đang làm, dự kiến xong trong 2 ngày.' });
      x.history.push({ at: x.createdAt, by: x.reporter, field: 'Tạo issue', from: '', to: x.summary });
      if (x.assignee) x.history.push({ at: at(addDays(x.createdAt.slice(0, 10), 1), 8, 30), by: x.reporter, field: 'Assignee', from: '', to: x.assignee });
      x.reopens.forEach((r) => x.history.push({ at: r.at, by: r.by, field: 'Trạng thái', from: 'Ready for testing', to: `Reopened — ${r.reason}` }));
      if (x.resolvedAt) x.history.push({ at: x.resolvedAt, by: x.assignee || x.reporter, field: 'Trạng thái', from: 'In Progress', to: 'Closed' });
    });
  p.seq = n;
  sprints.forEach((s) => {
    if (s.state === 'closed' || s.state === 'active') {
      const pts = issues.filter((x) => x.sprintId === s.id && !isSub(x.type)).reduce((t, x) => t + (x.points || 0), 0);
      s.committed = pts + (s.state === 'closed' ? (hash(s.id) % 3) * 2 : 0);
      if (s.state === 'closed') s.completed = pts;
    }
  });
  return { p, issues, sprints };
};

// ==========================================================================
// Chấm công vân tay (giả lập) & log work mẫu
// ==========================================================================
/** Giờ chấm công vân tay của 1 người / 1 ngày (giả lập, không gồm nghỉ trưa). */
export const attendanceOf = (user: string, d: string) => (isWorkday(d) && d < todayIso() ? pick([8, 8, 8, 8, 7.5, 8.5], `${user}${d}`) : 0);

/** Sinh log work mẫu: mỗi người, mỗi ngày làm việc từ 2 tuần trước đến hôm qua ⇒ đủ giờ chấm công, chia vào các issue đang giữ. */
const seedWorklogs = (st: WorkState): WorkState => {
  const today = todayIso();
  const from = addDays(mondayOf(today), -14);
  const issues = st.issues.map((i) => ({ ...i, worklogs: i.worklogs.filter((w) => !w.id.startsWith('w-seed')) }));
  const byId = new Map(issues.map((i) => [i.id, i]));
  WORK_PEOPLE.forEach((u) => {
    let mine = issues.filter((i) => i.type !== 'Epic' && (i.assignee === u || i.worklogs.some((w) => w.by === u)) && i.status !== 'open');
    // Không giữ issue nào đang làm ⇒ log vào issue của project mình tham gia (họp, hỗ trợ, kiểm thử…)
    if (!mine.length) {
      const pids = st.projects.filter((p) => p.members.some((m) => m.name === u && m.role !== 'viewer')).map((p) => p.id);
      mine = issues.filter((i) => pids.includes(i.projectId) && i.type !== 'Epic' && !isSub(i.type)).slice(0, 4);
    }
    if (!mine.length) return;
    for (let d = from; d < today; d = addDays(d, 1)) {
      if (!isWorkday(d)) continue;
      let target = attendanceOf(u, d);
      // Hoàng Minh Đức log thiếu 1 ngày tuần trước (để thấy cảnh báo khi nộp)
      if (u === 'Hoàng Minh Đức' && d === addDays(mondayOf(today), -4)) target -= 2;
      const pool = mine.filter((i) => i.createdAt.slice(0, 10) <= d);
      if (!pool.length || target <= 0) continue;
      const parts = Math.min(pool.length, 1 + (hash(u + d) % 3));
      let left = target;
      for (let q = 0; q < parts; q++) {
        const iss = pool[(hash(u + d + q) + q) % pool.length];
        const hrs = q === parts - 1 ? left : Math.max(1, Math.round((left / (parts - q)) * 2) / 2);
        left -= hrs;
        const x = byId.get(iss.id)!;
        x.worklogs.push({ id: `w-seed-${x.id}-${u}-${d}-${q}`, by: u, date: d, hours: hrs, note: pick(['Làm chức năng', 'Sửa theo góp ý review', 'Viết kiểm thử', 'Họp làm rõ yêu cầu', 'Kiểm thử lại bản fix'], `${u}${d}${q}`), at: at(d, 17, 30), progress: Math.min(100, 20 + (hash(x.id + d) % 8) * 10) });
      }
    }
  });
  return { ...st, issues };
};

// ==========================================================================
// Kỳ chốt công: tuần, tách theo tháng
// ==========================================================================
export interface Period {
  start: string;
  end: string;
  month: string;
}
export const periodOf = (d: string): Period => {
  const mon = mondayOf(d);
  const sun = addDays(mon, 6);
  const m = d.slice(0, 7);
  const start = mon.slice(0, 7) === m ? mon : `${m}-01`;
  const end = sun.slice(0, 7) === m ? sun : monthEnd(m);
  return { start, end, month: m };
};
export const periodDays = (p: Period) => Array.from({ length: daysBetween(p.start, p.end) + 1 }, (_, k) => addDays(p.start, k));
const lastWorkdayOf = (m: string) => {
  let d = monthEnd(m);
  while (!isWorkday(d)) d = addDays(d, -1);
  return d;
};
/** Hạn nộp: 17:30 ngày làm việc đầu tiên của tuần W+1; kỳ cuối tháng mà ngày làm việc cuối tháng (N) không phải thứ Sáu ⇒ 17:30 ngày làm việc N+1. */
export const submitDeadline = (p: Period) => {
  const lw = lastWorkdayOf(p.month);
  if (p.end === monthEnd(p.month) && weekdayOf(lw) !== 5) return at(nextWorkday(lw), 17, 30);
  return at(nextWorkday(addDays(mondayOf(p.start), 6)), 17, 30);
};
/** Hạn duyệt: 17:30 ngày làm việc thứ hai của tuần W+1; kỳ cuối tháng ⇒ hạn khoá tháng. */
export const approveDeadline = (p: Period) => (p.end === monthEnd(p.month) ? monthLockAt(p.month) : at(nextWorkday(addDays(mondayOf(p.start), 6), 2), 17, 30));
/** Tháng T khoá sau 17:30 ngày làm việc thứ hai của tháng T+1. */
export const monthLockAt = (m: string) => at(nextWorkday(monthEnd(m), 2), 17, 30);
export const monthLocked = (st: WorkState, m: string, now = new Date().toISOString()) => {
  if (now < monthLockAt(m)) return false;
  const u = st.unlocks.find((x) => x.month === m);
  return !(u && u.until >= now.slice(0, 10));
};
export const sheetOf = (st: WorkState, user: string, p: Period): Sheet =>
  st.sheets.find((s) => s.user === user && s.start === p.start) || { id: `${user}|${p.start}`, user, start: p.start, end: p.end, status: 'open', reviewer: reviewerOf(st, user), log: [] };
/** Người duyệt: Team Lead của team (không tính Tracking) mà người đó thuộc; không có ⇒ trưởng nhóm Tracking. */
export const reviewerOf = (st: WorkState, user: string) => {
  const t = st.teams.find((x) => !x.system && x.members.includes(user) && x.lead !== user) || st.teams.find((x) => x.system);
  return t?.lead || SYS_ADMINS[0];
};
/** Lý do không sửa được log work ngày d (rỗng = sửa được). */
export const lockReason = (st: WorkState, user: string, d: string) => {
  if (d > todayIso()) return 'Không log work cho ngày tương lai';
  const p = periodOf(d);
  if (monthLocked(st, p.month)) return `Tháng ${p.month.split('-').reverse().join('/')} đã khoá công (sau 17:30 ${dt(monthLockAt(p.month))}) — cần System Admin mở khoá kỳ`;
  const sh = sheetOf(st, user, p);
  if (sh.status === 'submitted') return `Bảng công kỳ ${dmy(p.start)}–${dmy(p.end)} đã nộp, đang chờ duyệt`;
  if (sh.status === 'approved') return `Bảng công kỳ ${dmy(p.start)}–${dmy(p.end)} đã duyệt — bị khoá`;
  return '';
};
export const loggedOn = (st: WorkState, user: string, d: string) => st.issues.reduce((t, i) => t + i.worklogs.filter((w) => w.by === user && w.date === d).reduce((a, w) => a + w.hours, 0), 0);

const seedSheets = (st: WorkState): WorkState => {
  const today = todayIso();
  const lastWeek = addDays(mondayOf(today), -7);
  const days = Array.from({ length: 14 }, (_, k) => addDays(addDays(mondayOf(today), -14), k));
  const periods = [...new Map(days.map((d) => periodOf(d)).map((p) => [p.start, p])).values()].filter((p) => p.end < mondayOf(today));
  const sheets: Sheet[] = [...st.sheets];
  WORK_PEOPLE.forEach((u) => {
    const has = st.issues.some((i) => i.worklogs.some((w) => w.by === u));
    if (!has) return;
    periods.forEach((p) => {
      if (sheets.some((x) => x.user === u && x.start === p.start)) return;
      const lw = p.start >= lastWeek;
      const rev = reviewerOf(st, u);
      let status: SheetStatus = 'approved';
      let reason: string | undefined;
      if (lw && !monthLocked(st, p.month)) {
        status = u === 'Nguyễn Văn An' || u === 'Vũ Thị Giang' ? 'approved' : u === 'Phạm Thu Dung' ? 'rejected' : u === 'Hoàng Minh Đức' || u === 'Đỗ Văn Khánh' ? 'open' : 'submitted';
        if (status === 'rejected') reason = `Log thiếu task ngày ${dmy(addDays(p.start, 1))}, log nhầm vào task đã đóng — cập nhật lại rồi nộp lại`;
      }
      const s: Sheet = { id: `${u}|${p.start}`, user: u, start: p.start, end: p.end, status, reviewer: rev, reason, log: [] };
      if (status !== 'open') {
        s.submittedAt = at(addDays(mondayOf(p.start), 4) <= p.end ? addDays(mondayOf(p.start), 4) : p.end, 17, 10);
        s.log.push({ at: s.submittedAt, by: u, action: 'Submit timesheet' });
      }
      if (status === 'approved' || status === 'rejected') {
        s.decidedAt = at(nextWorkday(addDays(mondayOf(p.start), 6)), 10, 15);
        s.decidedBy = rev;
        s.log.push({ at: s.decidedAt, by: rev, action: status === 'approved' ? 'Approve' : 'Reject', note: reason });
      }
      sheets.push(s);
    });
  });
  return { ...st, sheets };
};

// ==========================================================================
// Board mặc định (theo cấu hình board Jira công ty)
// ==========================================================================
const qf = (id: string, name: string, kind: QfKind, values: string[] = []): QuickFilter => ({ id, name, kind, values });
/** Quick filter mặc định của Jira ("Only My Issues", "Recently Updated") + các bộ lọc công ty hay dùng. */
export const defaultQuickFilters = (type: BoardType): QuickFilter[] =>
  type === 'scrum'
    ? [
        qf('qf-mine', 'Chỉ việc của tôi', 'mine'),
        qf('qf-recent', 'Cập nhật gần đây', 'recent'),
        qf('qf-overdue', 'Quá hạn', 'overdue'),
        qf('qf-unassigned', 'Chưa giao người', 'unassigned'),
        qf('qf-qc', 'Chờ QC (Ready for testing)', 'statuses', ['rft']),
        qf('qf-dev', 'Nhóm DEV', 'func', ['dev']),
        qf('qf-qcteam', 'Nhóm QC', 'func', ['qc']),
        qf('qf-ba', 'Nhóm BA', 'func', ['ba']),
        qf('qf-bug', 'Loại · Bug', 'types', ['Bug', 'Sub-Bug']),
        qf('qf-story', 'Loại · Story', 'types', ['Story']),
        qf('qf-p0', 'P0 (Highest)', 'priorities', ['highest']),
      ]
    : [
        qf('qf-mine', 'Chỉ việc của tôi', 'mine'),
        qf('qf-recent', 'Cập nhật gần đây', 'recent'),
        qf('qf-unassigned', 'Chưa giao người', 'unassigned'),
        qf('qf-due3', 'Đến hạn trong 3 ngày', 'due3'),
        qf('qf-overdue', 'Quá hạn', 'overdue'),
      ];
export const KANBAN_COLUMNS: BoardColumn[] = [
  { id: 'k-todo', name: 'To Do', statuses: ['open', 'reopened'] },
  { id: 'k-prog', name: 'In Progress', statuses: ['inprogress'], max: 5 },
  { id: 'k-res', name: 'Resolved', statuses: ['resolved'] },
  { id: 'k-test', name: 'Testing / UAT', statuses: ['rft', 'passtest', 'rfuat', 'passuat', 'rfprod'] },
  { id: 'k-done', name: 'Closed', statuses: ['closed', 'rejected'] },
];
export const newBoard = (p: WProject, type: BoardType, by: string, name?: string): WBoard => ({
  id: `b-${p.id}-${type}-${Math.random().toString(36).slice(2, 7)}`,
  name: name || `${p.key} — ${type === 'scrum' ? 'Scrum' : 'Kanban'}`,
  type,
  projects: [p.id],
  admins: [p.lead],
  columns: type === 'scrum' ? (p.columns?.length ? p.columns : DEFAULT_COLUMNS).map((c) => ({ ...c, max: p.wip?.[c.id] || undefined })) : KANBAN_COLUMNS.map((c) => ({ ...c })),
  constraint: 'countNoSub',
  kanbanBacklog: type === 'kanban',
  swimlane: type === 'scrum' ? 'story' : 'priority',
  lanes: type === 'kanban' ? [{ name: 'Expedite', priorities: ['highest'] }, { name: 'Ưu tiên cao', priorities: ['high'] }] : [],
  quickFilters: defaultQuickFilters(type),
  cardColor: type === 'kanban' ? 'assignee' : 'none',
  estimation: type === 'scrum' ? (p.estimate === 'hours' ? 'hours' : 'points') : 'none',
  doneCutoff: type === 'kanban' ? 14 : 0,
  unreleasedOnly: type === 'kanban',
  daysInColumn: type === 'scrum',
  createdBy: by,
  createdAt: p.createdAt,
});
/** Mỗi project có ít nhất 1 board theo loại bảng của project; IMW có thêm board Kanban (như project Imis trên Jira có cả 2 board). */
const ensureBoards = (st: WorkState): WorkState => {
  const boards = st.boards || [];
  const missing = st.projects.filter((p) => !boards.some((b) => b.projects.includes(p.id)));
  if (!missing.length && st.boards) return st;
  const add: WBoard[] = [];
  let issues = st.issues;
  missing.forEach((p) => {
    add.push({ ...newBoard(p, p.board, 'Hệ thống'), id: `b-${p.id}` });
    if (p.id === 'p-imw') {
      add.push({ ...newBoard(p, 'kanban', 'Hệ thống', 'IMW — Kanban hỗ trợ'), id: 'b-p-imw-k' });
      const doing = issues.filter((i) => i.projectId === p.id && i.status === 'inprogress' && !i.parentId).slice(0, 2).map((i) => i.id);
      issues = issues.map((i) => (doing.includes(i.id) ? { ...i, flagged: true } : i));
    }
    if (p.board === 'kanban' || p.id === 'p-imw') {
      // Kanban backlog: chọn sẵn ~40% việc chưa làm (theo thứ tự ưu tiên) lên board
      const todo = issues.filter((i) => i.projectId === p.id && ['open', 'reopened'].includes(i.status) && !i.parentId && i.type !== 'Epic').sort((a, b) => a.rank - b.rank);
      const pick = new Set(todo.slice(0, Math.ceil(todo.length * 0.4)).map((i) => i.id));
      issues = issues.map((i) => (pick.has(i.id) ? { ...i, kanbanSel: true } : i));
    }
  });
  return { ...st, issues, boards: [...boards, ...add] };
};

const initialState = (): WorkState => {
  const p0 = baseProject('p-imw', 'IMW', 'IMW', 'Phát triển iMIS Work (thay Jira)', 'Nguyễn Văn An', 'scrum', { createdBy: 'Nguyễn Văn An' });
  const a = seedProject(SEEDS[0], p0);
  let st: WorkState = {
    projects: [a.p],
    workflows: [WF_BUG4, WF_SIMPLE],
    issues: a.issues,
    sprints: a.sprints,
    boards: [],
    notifs: [
      { id: 'n1', to: 'Nguyễn Văn An', at: at(addDays(todayIso(), -1), 10, 5), text: 'Trần Thị Bình giao cho bạn IMW-12', issueId: 'IMW-12', kind: 'assigned', read: false, emailed: true },
      { id: 'n2', to: 'Nguyễn Văn An', at: at(todayIso(), 8, 40), text: 'Lê Hoàng Cường nhắc tên bạn trong IMW-7', issueId: 'IMW-7', kind: 'mention', read: false, emailed: true },
    ],
    filters: [
      { id: 'f1', name: 'Bug đang mở của IMW', owner: 'Nguyễn Văn An', shared: true, criteria: { ...EMPTY_CRITERIA, projects: ['p-imw'], types: ['Bug', 'Sub-Bug'], onlyOpen: true } },
      { id: 'f2', name: 'Việc ưu tiên cao chưa xong', owner: 'Trần Thị Bình', shared: true, criteria: { ...EMPTY_CRITERIA, priorities: ['highest', 'high'], onlyOpen: true } },
    ],
    audit: [{ at: a.p.createdAt, by: a.p.lead, projectId: a.p.id, action: 'Tạo project', detail: `${a.p.key} — ${a.p.title}` }],
    prefs: {},
    labels: ['ui', 'api', 'hieu-nang', 'khach-hang', 'bao-mat', 'du-lieu'],
    sheets: [],
    teams: [
      { id: 'tracking', name: 'Tracking', lead: 'Nguyễn Văn An', members: [...WORK_PEOPLE], projects: [], system: true },
      { id: 't-imw', name: 'Team iMIS Work', lead: 'Nguyễn Văn An', members: ['Trần Thị Bình', 'Lê Hoàng Cường', 'Hoàng Minh Đức', 'Phạm Thu Dung', 'Vũ Thị Giang', 'Đặng Quốc Huy'], projects: ['p-imw'] },
      { id: 't-data', name: 'Team Dữ liệu', lead: 'Trần Thị Bình', members: ['Ngô Thị Lan', 'Đỗ Văn Khánh', 'Bùi Thanh Hương'], projects: [] },
      { id: 't-ops', name: 'Team Vận hành', lead: 'Dương Minh Long', members: ['Lý Thu Mai', 'Phan Văn Nam', 'Trịnh Thị Oanh'], projects: [] },
    ],
    unlocks: [],
    fieldPrefs: {},
  };
  st = seedWorklogs(st);
  st = seedSheets(st);
  return ensureBoards(st);
};

// ==========================================================================
// Store
// ==========================================================================
let S: WorkState = initialState();
const SUBS = new Set<() => void>();
const set = (f: (s: WorkState) => WorkState) => {
  S = ensureBoards(f(S));
  SUBS.forEach((cb) => cb());
};
export const useWork = () => useSyncExternalStore((cb) => (SUBS.add(cb), () => void SUBS.delete(cb)), () => S);
export const getWork = () => S;

let USER = 'Nguyễn Văn An';
const USER_SUBS = new Set<() => void>();
export const setWorkUser = (u: string) => {
  USER = u;
  USER_SUBS.forEach((f) => f());
};
export const useWorkUser = () => useSyncExternalStore((cb) => (USER_SUBS.add(cb), () => void USER_SUBS.delete(cb)), () => USER);

let OPEN = '';
const OPEN_SUBS = new Set<() => void>();
export const openIssue = (id: string) => {
  OPEN = id;
  OPEN_SUBS.forEach((f) => f());
};
export const useOpenIssue = () => useSyncExternalStore((cb) => (OPEN_SUBS.add(cb), () => void OPEN_SUBS.delete(cb)), () => OPEN);

let CUR = '';
const CUR_SUBS = new Set<() => void>();
export const setCurProject = (id: string) => {
  CUR = id;
  CUR_SUBS.forEach((f) => f());
};
export const useCurProject = () => useSyncExternalStore((cb) => (CUR_SUBS.add(cb), () => void CUR_SUBS.delete(cb)), () => CUR);

// ==========================================================================
// Tra cứu
// ==========================================================================
export const projectOf = (s: WorkState, id: string) => s.projects.find((p) => p.id === id);
export const projectLabel = (p: WProject | undefined) => (p ? (p.title && p.title !== p.name ? `${p.name} · ${p.title}` : p.name) : '');
export const workflowOf = (s: WorkState, p: WProject | undefined, type?: IssueType) => s.workflows.find((w) => w.id === ((type && p?.typeWorkflows[type]) || p?.workflowId)) || WF_BUG4;
const ALL_ST = Object.values(ST);
export const statusOf = (s: WorkState, i: Issue) => {
  const p = projectOf(s, i.projectId);
  return workflowOf(s, p, i.type).statuses.find((x) => x.id === i.status) || s.workflows.flatMap((w) => w.statuses).find((x) => x.id === i.status) || ALL_ST.find((x) => x.id === i.status) || { id: i.status, name: i.status, cat: 'todo' as StatusCat };
};
export const catOf = (s: WorkState, i: Issue) => statusOf(s, i).cat;
export const isDone = (s: WorkState, i: Issue) => catOf(s, i) === 'done';
export const memberOf = (p: WProject | undefined, user: string) => p?.members.find((m) => m.name === user);
export const roleIn = (p: WProject | undefined, user: string): ProjRole | '' => memberOf(p, user)?.role || '';
export const canEdit = (p: WProject | undefined, user: string) => ['admin', 'member'].includes(roleIn(p, user));
export const canAdmin = (p: WProject | undefined, user: string) => roleIn(p, user) === 'admin' || SYS_ADMINS.includes(user);
export const peopleWithFunc = (p: WProject | undefined, f: FuncRole) => (p?.members || []).filter((m) => m.func === f && m.role !== 'viewer').map((m) => m.name);
export const issueOf = (s: WorkState, id: string) => s.issues.find((i) => i.id === id);
export const loggedOf = (i: Issue) => i.worklogs.reduce((t, w) => t + w.hours, 0);
export const subtasksOf = (s: WorkState, i: Issue) => s.issues.filter((x) => x.parentId === i.id && !x.archived);
export const childrenOfEpic = (s: WorkState, i: Issue) => s.issues.filter((x) => x.epicId === i.id && !x.archived && !x.parentId);
export const activeSprint = (s: WorkState, pid: string) => s.sprints.find((x) => x.projectId === pid && x.state === 'active');
// ---- Board ----
export const boardOf = (s: WorkState, id: string) => s.boards.find((b) => b.id === id);
export const boardsOfProject = (s: WorkState, pid: string) => s.boards.filter((b) => b.projects.includes(pid));
/** Board người dùng thấy: board của project mình tham gia (System Admin thấy tất cả). */
export const boardsFor = (s: WorkState, user: string) =>
  s.boards.filter((b) => SYS_ADMINS.includes(user) || b.admins.includes(user) || b.projects.some((pid) => s.projects.find((p) => p.id === pid)?.members.some((m) => m.name === user)));
export const canAdminBoard = (s: WorkState, b: WBoard, user: string) => b.admins.includes(user) || SYS_ADMINS.includes(user) || b.projects.some((pid) => canAdmin(projectOf(s, pid), user));
export const boardSprints = (s: WorkState, b: WBoard) => s.sprints.filter((x) => b.projects.includes(x.projectId));
export const boardActiveSprint = (s: WorkState, b: WBoard) => boardSprints(s, b).find((x) => x.state === 'active');
export const boardEstimate = (s: WorkState, b: WBoard, i: Issue) => (b.estimation === 'none' ? 0 : b.estimation === 'hours' ? i.estimateH || 0 : i.points || 0);
export const BOARD_EST_UNIT: Record<WBoard['estimation'], string> = { points: 'điểm', hours: 'giờ', none: '' };
/** Issue thuộc phạm vi board (chưa áp quick filter). Scrum: issue trong sprint đang chạy; Kanban: mọi issue, ẩn việc xong quá hạn cắt. */
export const boardIssues = (s: WorkState, b: WBoard, scope: 'board' | 'all' = 'board') => {
  const sp = boardActiveSprint(s, b);
  return s.issues.filter((i) => {
    if (!b.projects.includes(i.projectId) || i.archived || i.type === 'Epic') return false;
    if (scope === 'all') return true;
    if (b.type === 'scrum') return !!sp && i.sprintId === sp.id;
    const p = projectOf(s, i.projectId);
    if (b.unreleasedOnly && i.fixVersion && p?.versions.find((v) => v.name === i.fixVersion)?.released) return false;
    if (b.doneCutoff && isDone(s, i) && i.resolvedAt && daysBetween(i.resolvedAt.slice(0, 10), todayIso()) > b.doneCutoff) return false;
    // Kanban backlog bật: việc chưa làm chưa được chọn thì nằm ở Backlog, không lên board
    if (b.kanbanBacklog && catOf(s, i) === 'todo' && !i.kanbanSel && !(i.parentId && issueOf(s, i.parentId)?.kanbanSel)) return false;
    return true;
  });
};
/** Quick filter → điều kiện (mô phỏng JQL của Jira). */
export const qfMatch = (s: WorkState, f: QuickFilter, i: Issue, user: string) => {
  const today = todayIso();
  switch (f.kind) {
    case 'mine':
      return i.assignee === user;
    case 'recent':
      return daysBetween(i.updatedAt.slice(0, 10), today) <= 1;
    case 'unassigned':
      return !i.assignee;
    case 'overdue':
      return !!i.due && i.due < today && !isDone(s, i);
    case 'due3':
      return !!i.due && i.due >= today && i.due <= addDays(today, 3) && !isDone(s, i);
    case 'flagged':
      return !!i.flagged;
    case 'people':
      return f.values.includes(i.assignee);
    case 'func': {
      const p = projectOf(s, i.projectId);
      return !!i.assignee && f.values.includes(p?.members.find((m) => m.name === i.assignee)?.func || '');
    }
    case 'types':
      return f.values.includes(i.type);
    case 'statuses':
      return f.values.includes(i.status);
    case 'labels':
      return i.labels.some((l) => f.values.includes(l));
    case 'priorities':
      return f.values.includes(i.priority);
    case 'epics':
      return f.values.includes(i.epicId || (i.parentId && issueOf(s, i.parentId)?.epicId) || '');
    case 'versions':
      return f.values.includes(i.fixVersion);
  }
};
/** Câu JQL tương đương (hiển thị ở Cấu hình board cho người quen Jira). */
export const qfJql = (s: WorkState, f: QuickFilter) => {
  const list = (xs: string[]) => xs.map((x) => (/^[\w.-]+$/.test(x) ? x : `"${x}"`)).join(', ');
  switch (f.kind) {
    case 'mine':
      return 'assignee = currentUser()';
    case 'recent':
      return 'updatedDate >= -1d';
    case 'unassigned':
      return 'assignee is EMPTY';
    case 'overdue':
      return 'duedate < startOfDay() AND statusCategory != Done';
    case 'due3':
      return 'duedate >= startOfDay() AND duedate <= 3d AND statusCategory != Done';
    case 'flagged':
      return 'Flagged is not EMPTY';
    case 'people':
      return `assignee in (${list(f.values)})`;
    case 'func':
      return `assignee in membersOf(${list(f.values.map((v) => FUNC_LABEL[v as FuncRole] || v))})`;
    case 'types':
      return `issuetype in (${list(f.values)})`;
    case 'statuses':
      return `status in (${list(f.values.map((v) => ST[v as keyof typeof ST]?.name || v))})`;
    case 'labels':
      return `labels in (${list(f.values)})`;
    case 'priorities':
      return `priority in (${list(f.values.map((v) => PRIORITY_LABEL[v as Priority] || v))})`;
    case 'epics':
      return `"Epic Link" in (${list(f.values.map((v) => issueOf(s, v)?.key || v))})`;
    case 'versions':
      return `fixVersion in (${list(f.values)})`;
  }
};
/** Số ngày issue nằm ở trạng thái hiện tại (Days in column). */
export const daysInStatus = (i: Issue) => {
  const last = [...i.history].reverse().find((h) => h.field === 'Trạng thái');
  return Math.max(0, daysBetween((last?.at || i.createdAt).slice(0, 10), todayIso()));
};
export const estimateOf = (p: WProject | undefined, i: Issue) => (p?.estimate === 'hours' ? i.estimateH || 0 : i.points || 0);
/** Người dùng có là "người thực hiện" của bước chuyển không. */
export const actorOk = (p: WProject | undefined, i: Issue, user: string, actors: Actor[]) => {
  const m = memberOf(p, user);
  if (!m || m.role === 'viewer') return false;
  return actors.some((a) => (a === 'reporter' ? i.reporter === user : a === 'assignee' ? i.assignee === user : m.func === a));
};
/** Bước chuyển từ trạng thái hiện tại + được phép không (người thực hiện, điều kiện Defect type). */
export const transitionsFor = (s: WorkState, i: Issue, user: string) => {
  const p = projectOf(s, i.projectId);
  const wf = workflowOf(s, p, i.type);
  return wf.transitions
    .filter((t) => (t.from === '*' || t.from === i.status) && t.to !== i.status)
    .map((t) => {
      const defectBlock = !!t.defects && isBugType(i.type) && !!i.defectType && !t.defects.includes(i.defectType);
      const who = actorOk(p, i, user, t.actors);
      return { ...t, allowed: who && !defectBlock, why: defectBlock ? `${DEFECT_LABEL[i.defectType!]}: ${DEFECT_CLOSE_AT[i.defectType!]}` : !who ? `Chỉ ${t.actors.map((a) => ACTOR_LABEL[a]).join(' / ')}` : '' };
    });
};

export const matchCriteria = (s: WorkState, c: Criteria, i: Issue) => {
  if (i.archived) return false;
  const t = c.text.trim().toLowerCase();
  if (t && !`${i.key} ${i.summary} ${projectLabel(projectOf(s, i.projectId))}`.toLowerCase().includes(t)) return false;
  if (c.projects.length && !c.projects.includes(i.projectId)) return false;
  if (c.types.length && !c.types.includes(i.type)) return false;
  if (c.cats.length && !c.cats.includes(catOf(s, i))) return false;
  if (c.assignees.length && !c.assignees.includes(i.assignee || '(Chưa giao)')) return false;
  if (c.priorities.length && !c.priorities.includes(i.priority)) return false;
  if (c.labels.length && !c.labels.some((l) => i.labels.includes(l))) return false;
  if (c.sprint === 'active' && !(i.sprintId && s.sprints.find((x) => x.id === i.sprintId)?.state === 'active')) return false;
  if (c.sprint === 'none' && i.sprintId) return false;
  if (c.updatedDays && daysBetween(i.updatedAt.slice(0, 10), todayIso()) > c.updatedDays) return false;
  if (c.onlyOpen && isDone(s, i)) return false;
  return true;
};

// ==========================================================================
// Thao tác
// ==========================================================================
const audit = (st: WorkState, by: string, projectId: string, action: string, detail: string): Audit[] => [{ at: nowIso(), by, projectId, action, detail }, ...st.audit];
const prefsOf = (st: WorkState, u: string) => st.prefs[u] || DEFAULT_PREFS;
const notify = (st: WorkState, to: string[], by: string, kind: Notif['kind'], text: string, issueId: string): Notif[] => {
  const uniq = [...new Set(to.filter((x) => x && x !== by))].filter((u) => kind === 'timesheet' || prefsOf(st, u)[kind as keyof NotifPrefs]);
  return [...uniq.map((u, k) => ({ id: `n-${Date.now()}-${k}-${Math.random().toString(36).slice(2, 6)}`, to: u, at: nowIso(), text, issueId, kind, read: false, emailed: prefsOf(st, u).email })), ...st.notifs];
};
const mentionsIn = (text: string) => WORK_PEOPLE.filter((n) => text.includes(`@${n}`));

const fieldText = (st: WorkState, k: keyof Issue, v: unknown): string => {
  if (v == null || v === '') return '';
  if (k === 'priority') return PRIORITY_LABEL[v as Priority];
  if (k === 'severity') return SEVERITY_LABEL[v as Severity];
  if (k === 'defectType') return DEFECT_LABEL[v as DefectType];
  if (k === 'sprintId') return st.sprints.find((x) => x.id === v)?.name || '';
  if (k === 'epicId' || k === 'parentId') {
    const e = issueOf(st, v as string);
    return e ? `${e.key} ${e.summary}` : '';
  }
  if (Array.isArray(v)) return v.join(', ');
  return String(v);
};
const FIELD_NAME: Partial<Record<keyof Issue, string>> = {
  summary: 'Summary',
  description: 'Description',
  priority: 'Priority',
  assignee: 'Assignee',
  reporter: 'Reporter',
  labels: 'Labels',
  components: 'Component',
  fixVersion: 'Fix Version',
  sprintId: 'Sprint',
  epicId: 'Epic Link',
  points: 'Story point',
  estimateH: 'Original Estimate',
  startDate: 'Start Date',
  due: 'Due Date',
  type: 'Issue Type',
  resolution: 'Resolution',
  severity: 'Severity',
  defectType: 'Defect type',
  bugOwner: 'Bug Owner',
  cause: 'Cause Category',
  fixNote: 'Mô tả cách fix',
};

export const workActions = {
  create(by: string, x: Partial<Issue> & Pick<Issue, 'projectId' | 'type' | 'summary'>): Issue {
    let created: Issue | null = null;
    set((st) => {
      const p = projectOf(st, x.projectId)!;
      const wf = workflowOf(st, p, x.type);
      const n = p.seq + 1;
      const first = wf.statuses.find((z) => z.id === 'open') || wf.statuses[0];
      const rank = Math.max(0, ...st.issues.filter((i) => i.projectId === p.id).map((i) => i.rank)) + 10;
      const i = mkIssue(p, n, { createdAt: nowIso(), status: first.id, reporter: by, rank, ...x, watchers: [...new Set([by, x.assignee || ''].filter(Boolean))] });
      i.history = [{ at: i.createdAt, by, field: 'Tạo issue', from: '', to: i.summary }];
      created = i;
      // liên kết hai chiều
      const issues = st.issues.map((o) => {
        const l = i.links.find((z) => z.issueId === o.id);
        return l ? { ...o, links: [...o.links.filter((z) => z.issueId !== i.id), { type: LINK_INVERSE[l.type], issueId: i.id }] } : o;
      });
      return {
        ...st,
        projects: st.projects.map((q) => (q.id === p.id ? { ...q, seq: n } : q)),
        issues: [...issues, i],
        notifs: i.assignee ? notify(st, [i.assignee], by, 'assigned', `${by} giao cho bạn ${i.key}: ${i.summary}`, i.id) : st.notifs,
      };
    });
    return created!;
  },
  update(by: string, id: string, patch: Partial<Issue>) {
    set((st) => {
      const old = issueOf(st, id);
      if (!old) return st;
      const changes: Change[] = [];
      (Object.keys(patch) as (keyof Issue)[]).forEach((k) => {
        const a = fieldText(st, k, old[k]);
        const b = fieldText(st, k, patch[k]);
        if (a !== b && FIELD_NAME[k]) changes.push({ at: nowIso(), by, field: FIELD_NAME[k]!, from: a, to: b });
      });
      if (!changes.length) return st;
      const nu: Issue = { ...old, ...patch, updatedAt: nowIso(), history: [...old.history, ...changes] };
      if (patch.assignee && !nu.watchers.includes(patch.assignee)) nu.watchers = [...nu.watchers, patch.assignee];
      let notifs = st.notifs;
      if (patch.assignee && patch.assignee !== old.assignee) notifs = notify({ ...st, notifs }, [patch.assignee], by, 'assigned', `${by} giao cho bạn ${old.key}: ${old.summary}`, id);
      notifs = notify({ ...st, notifs }, old.watchers.filter((w) => w !== patch.assignee), by, 'watching', `${by} sửa ${old.key}: ${changes.map((c) => c.field).join(', ')}`, id);
      return { ...st, issues: st.issues.map((i) => (i.id === id ? nu : i)), notifs };
    });
  },
  /** Chuyển trạng thái (đã kiểm tra người thực hiện + trường bắt buộc ở giao diện). extra: assignee, resolution, bugOwner, cause, fixNote, reason. */
  transition(by: string, id: string, tid: string, extra: Partial<Issue> & { reason?: string } = {}) {
    set((st) => {
      const old = issueOf(st, id);
      if (!old) return st;
      const p = projectOf(st, old.projectId);
      const wf = workflowOf(st, p, old.type);
      const t = wf.transitions.find((z) => z.id === tid)!;
      const from = wf.statuses.find((z) => z.id === old.status);
      const dest = wf.statuses.find((z) => z.id === t.to)!;
      const done = dest.cat === 'done';
      const { reason, ...fields } = extra;
      const changes: Change[] = [{ at: nowIso(), by, field: 'Trạng thái', from: from?.name || old.status, to: `${dest.name}${reason ? ` — ${reason}` : ''}` }];
      (Object.keys(fields) as (keyof Issue)[]).forEach((k) => {
        const a = fieldText(st, k, old[k]);
        const b = fieldText(st, k, fields[k]);
        if (a !== b && FIELD_NAME[k]) changes.push({ at: nowIso(), by, field: FIELD_NAME[k]!, from: a, to: b });
      });
      const nu: Issue = {
        ...old,
        ...fields,
        status: t.to,
        resolution: done ? fields.resolution || old.resolution || (t.to === 'rejected' ? "Won't fix" : 'Done') : '',
        resolvedAt: done ? nowIso() : '',
        updatedAt: nowIso(),
        history: [...old.history, ...changes],
        ...(t.reopen ? { reopenCount: old.reopenCount + 1, reopens: [...old.reopens, { at: nowIso(), by, reason: reason || '' }] } : {}),
        ...(t.to === 'rejected' ? { rejectReason: reason || '' } : {}),
        comments: reason ? [...old.comments, { id: `c-${Date.now()}`, by, at: nowIso(), text: `[${t.name}] ${reason}` }] : old.comments,
      };
      if (fields.assignee && !nu.watchers.includes(fields.assignee)) nu.watchers = [...nu.watchers, fields.assignee];
      let notifs = notify(st, [...old.watchers, old.reporter], by, 'status', `${by} chuyển ${old.key} sang "${dest.name}"`, id);
      if (fields.assignee && fields.assignee !== old.assignee) notifs = notify({ ...st, notifs }, [fields.assignee], by, 'assigned', `${by} giao cho bạn ${old.key} (${dest.name})`, id);
      return { ...st, issues: st.issues.map((i) => (i.id === id ? nu : i)), notifs };
    });
  },
  comment(by: string, id: string, text: string) {
    set((st) => {
      const i = issueOf(st, id)!;
      const c: Comment = { id: `c-${Date.now()}`, by, at: nowIso(), text };
      const men = mentionsIn(text);
      let notifs = notify(st, men, by, 'mention', `${by} nhắc tên bạn trong ${i.key}`, id);
      notifs = notify({ ...st, notifs }, i.watchers.filter((w) => !men.includes(w)), by, 'watching', `${by} bình luận ${i.key}`, id);
      return { ...st, issues: st.issues.map((x) => (x.id === id ? { ...x, comments: [...x.comments, c], updatedAt: nowIso(), watchers: [...new Set([...x.watchers, by])] } : x)), notifs };
    });
  },
  editComment(by: string, id: string, cid: string, text: string) {
    set((st) => ({ ...st, issues: st.issues.map((x) => (x.id === id ? { ...x, comments: x.comments.map((c) => (c.id === cid && c.by === by ? { ...c, text, edited: true } : c)) } : x)) }));
  },
  deleteComment(by: string, id: string, cid: string) {
    set((st) => ({ ...st, issues: st.issues.map((x) => (x.id === id ? { ...x, comments: x.comments.filter((c) => !(c.id === cid && c.by === by)) } : x)) }));
  },
  /** Log work; trả lỗi (kỳ đã nộp / đã duyệt / tháng đã khoá) hoặc "". */
  logWork(by: string, id: string, w: Omit<Worklog, 'id' | 'by' | 'at'>): string {
    const err = lockReason(S, by, w.date);
    if (err) return err;
    set((st) => ({
      ...st,
      issues: st.issues.map((x) =>
        x.id === id
          ? {
              ...x,
              worklogs: [...x.worklogs, { ...w, id: `w-${Date.now()}`, by, at: nowIso() }],
              progress: w.progress ?? x.progress,
              updatedAt: nowIso(),
              history: [...x.history, { at: nowIso(), by, field: 'Log work', from: '', to: `${w.hours} giờ ngày ${dmy(w.date)}${w.progress != null ? ` · tiến độ ${w.progress}%` : ''}` }],
            }
          : x,
      ),
    }));
    return '';
  },
  deleteWorklog(by: string, id: string, wid: string): string {
    const w = issueOf(S, id)?.worklogs.find((z) => z.id === wid);
    const err = w ? lockReason(S, by, w.date) : '';
    if (err) return err;
    set((st) => ({ ...st, issues: st.issues.map((x) => (x.id === id ? { ...x, worklogs: x.worklogs.filter((z) => !(z.id === wid && z.by === by)) } : x)) }));
    return '';
  },
  attach(by: string, id: string, files: { name: string; size: number; url?: string; kind?: string }[]) {
    set((st) => ({
      ...st,
      issues: st.issues.map((x) =>
        x.id === id ? { ...x, attachments: [...x.attachments, ...files.map((f, k) => ({ ...f, id: `a-${Date.now()}-${k}`, by, at: nowIso() }))], updatedAt: nowIso(), history: [...x.history, { at: nowIso(), by, field: 'File đính kèm', from: '', to: files.map((f) => f.name).join(', ') }] } : x,
      ),
    }));
  },
  removeAttachment(by: string, id: string, aid: string) {
    set((st) => ({ ...st, issues: st.issues.map((x) => (x.id === id ? { ...x, attachments: x.attachments.filter((a) => a.id !== aid), history: [...x.history, { at: nowIso(), by, field: 'Xoá file', from: x.attachments.find((a) => a.id === aid)?.name || '', to: '' }] } : x)) }));
  },
  link(by: string, id: string, type: LinkType, other: string) {
    set((st) => ({
      ...st,
      issues: st.issues.map((x) =>
        x.id === id
          ? { ...x, links: [...x.links.filter((l) => l.issueId !== other), { type, issueId: other }], history: [...x.history, { at: nowIso(), by, field: 'Linked Issues', from: '', to: `${type} ${issueOf(st, other)?.key}` }] }
          : x.id === other
            ? { ...x, links: [...x.links.filter((l) => l.issueId !== id), { type: LINK_INVERSE[type], issueId: id }] }
            : x,
      ),
    }));
  },
  unlink(id: string, other: string) {
    set((st) => ({ ...st, issues: st.issues.map((x) => (x.id === id ? { ...x, links: x.links.filter((l) => l.issueId !== other) } : x.id === other ? { ...x, links: x.links.filter((l) => l.issueId !== id) } : x)) }));
  },
  watch(user: string, id: string, on: boolean) {
    set((st) => ({ ...st, issues: st.issues.map((x) => (x.id === id ? { ...x, watchers: on ? [...new Set([...x.watchers, user])] : x.watchers.filter((w) => w !== user) } : x)) }));
  },
  archive(by: string, id: string) {
    set((st) => {
      const i = issueOf(st, id)!;
      return { ...st, issues: st.issues.map((x) => (x.id === id || x.parentId === id ? { ...x, archived: true } : x)), audit: audit(st, by, i.projectId, 'Lưu trữ issue', `${i.key} ${i.summary}`) };
    });
  },
  move(by: string, id: string, sprintId: string, beforeId?: string) {
    set((st) => {
      const i = issueOf(st, id)!;
      const peers = st.issues.filter((x) => x.projectId === i.projectId && x.id !== id && x.sprintId === sprintId && !x.parentId).sort((a, b) => a.rank - b.rank);
      let rank: number;
      if (beforeId) {
        const k = peers.findIndex((x) => x.id === beforeId);
        const prev = peers[k - 1]?.rank ?? (peers[k]?.rank ?? 10) - 10;
        rank = (prev + (peers[k]?.rank ?? prev + 20)) / 2;
      } else rank = (peers[peers.length - 1]?.rank ?? 0) + 10;
      const changes: Change[] = i.sprintId !== sprintId ? [{ at: nowIso(), by, field: 'Sprint', from: fieldText(st, 'sprintId', i.sprintId), to: fieldText(st, 'sprintId', sprintId) || 'Backlog' }] : [];
      return {
        ...st,
        issues: st.issues.map((x) => (x.id === id ? { ...x, sprintId, rank, updatedAt: changes.length ? nowIso() : x.updatedAt, history: [...x.history, ...changes] } : x.parentId === id ? { ...x, sprintId } : x)),
      };
    });
  },
  createSprint(by: string, pid: string) {
    set((st) => {
      const p = projectOf(st, pid)!;
      const n = st.sprints.filter((x) => x.projectId === pid).length + 1;
      return { ...st, sprints: [...st.sprints, { id: `${pid}-s${Date.now()}`, projectId: pid, name: `${p.key} Sprint ${n}`, goal: '', start: '', end: '', state: 'future' }], audit: audit(st, by, pid, 'Tạo sprint', `${p.key} Sprint ${n}`) };
    });
  },
  startSprint(by: string, sid: string, x: { name: string; goal: string; start: string; end: string }) {
    set((st) => {
      const sp = st.sprints.find((z) => z.id === sid)!;
      const p = projectOf(st, sp.projectId);
      const committed = st.issues.filter((i) => i.sprintId === sid && !i.parentId && !i.archived).reduce((t, i) => t + estimateOf(p, i), 0);
      return { ...st, sprints: st.sprints.map((z) => (z.id === sid ? { ...z, ...x, state: 'active', committed } : z)), audit: audit(st, by, sp.projectId, 'Bắt đầu sprint', `${x.name} (${dmy(x.start)} – ${dmy(x.end)}) · cam kết ${committed}`) };
    });
  },
  completeSprint(by: string, sid: string, moveTo: string) {
    set((st) => {
      const sp = st.sprints.find((z) => z.id === sid)!;
      const p = projectOf(st, sp.projectId);
      const inSp = st.issues.filter((i) => i.sprintId === sid && !i.archived);
      const completed = inSp.filter((i) => !i.parentId && isDone(st, i)).reduce((t, i) => t + estimateOf(p, i), 0);
      const open = new Set(inSp.filter((i) => !isDone(st, i)).map((i) => i.id));
      return {
        ...st,
        sprints: st.sprints.map((z) => (z.id === sid ? { ...z, state: 'closed', completed, closedAt: nowIso() } : z)),
        issues: st.issues.map((i) => (open.has(i.id) ? { ...i, sprintId: moveTo, history: [...i.history, { at: nowIso(), by, field: 'Sprint', from: sp.name, to: st.sprints.find((z) => z.id === moveTo)?.name || 'Backlog' }] } : i)),
        audit: audit(st, by, sp.projectId, 'Hoàn thành sprint', `${sp.name}: xong ${completed}/${sp.committed ?? 0}, ${open.size} việc chưa xong chuyển sang ${st.sprints.find((z) => z.id === moveTo)?.name || 'Backlog'}`),
      };
    });
  },
  /** Lên lịch trước nhiều sprint liên tiếp (vd sprint 1 tuần, Thứ 2 → Thứ 6), tên kèm ngày như board công ty. */
  planSprints(by: string, pid: string, x: { count: number; weeks: number; start: string; prefix: string }) {
    set((st) => {
      const n0 = st.sprints.filter((z) => z.projectId === pid).length;
      const ddmm = (d: string) => dmy(d).slice(0, 5);
      const add: Sprint[] = Array.from({ length: x.count }, (_, k) => {
        const start = addDays(x.start, k * 7 * x.weeks);
        const end = addDays(start, 7 * x.weeks - 3);
        return { id: `${pid}-s${Date.now()}-${k}`, projectId: pid, name: `${x.prefix} - S${n0 + k + 1} ${ddmm(start)}–${ddmm(end)}`, goal: '', start, end, state: 'future' };
      });
      return { ...st, sprints: [...st.sprints, ...add], audit: audit(st, by, pid, 'Lên lịch sprint', `${x.count} sprint × ${x.weeks} tuần từ ${dmy(x.start)}`) };
    });
  },
  editSprint(by: string, sid: string, x: { name: string; goal: string; start: string; end: string }) {
    set((st) => {
      const sp = st.sprints.find((z) => z.id === sid)!;
      return { ...st, sprints: st.sprints.map((z) => (z.id === sid ? { ...z, ...x } : z)), audit: audit(st, by, sp.projectId, 'Sửa sprint', `${sp.name} → ${x.name} (${dmy(x.start)} – ${dmy(x.end)})`) };
    });
  },
  /** Xoá sprint chưa bắt đầu; issue trong sprint quay về Backlog. */
  deleteSprint(by: string, sid: string) {
    set((st) => {
      const sp = st.sprints.find((z) => z.id === sid)!;
      return {
        ...st,
        sprints: st.sprints.filter((z) => z.id !== sid),
        issues: st.issues.map((i) => (i.sprintId === sid ? { ...i, sprintId: '', history: [...i.history, { at: nowIso(), by, field: 'Sprint', from: sp.name, to: 'Backlog' }] } : i)),
        audit: audit(st, by, sp.projectId, 'Xoá sprint', sp.name),
      };
    });
  },
  /** Chuyển nhiều issue cùng lúc vào sprint / Backlog (giữ thứ tự). */
  moveMany(by: string, ids: string[], sprintId: string) {
    const ordered = ids.map((id) => issueOf(S, id)!).filter(Boolean).sort((a, b) => a.rank - b.rank);
    ordered.forEach((i) => workActions.move(by, i.id, sprintId));
  },
  /** Đưa issue lên đầu / xuống cuối danh sách đang đứng (Rank). */
  rankEdge(by: string, id: string, edge: 'top' | 'bottom') {
    const i = issueOf(S, id);
    if (!i) return;
    const peers = S.issues.filter((x) => x.projectId === i.projectId && x.id !== id && x.sprintId === i.sprintId && !x.parentId).sort((a, b) => a.rank - b.rank);
    if (edge === 'top' && peers[0]) workActions.move(by, id, i.sprintId, peers[0].id);
    else workActions.move(by, id, i.sprintId);
  },
  toggleFlag(by: string, id: string) {
    set((st) => ({
      ...st,
      issues: st.issues.map((x) => (x.id === id ? { ...x, flagged: !x.flagged, updatedAt: nowIso(), history: [...x.history, { at: nowIso(), by, field: 'Flagged', from: x.flagged ? 'Impediment' : '', to: x.flagged ? '' : 'Impediment' }] } : x)),
    }));
  },
  /** Kanban backlog: chọn / bỏ chọn issue đưa lên board (Selected for Development), có thể chèn trước 1 issue. */
  setKanbanSel(by: string, id: string, on: boolean, beforeId?: string) {
    set((st) => ({ ...st, issues: st.issues.map((x) => (x.id === id ? { ...x, kanbanSel: on, history: x.kanbanSel === on ? x.history : [...x.history, { at: nowIso(), by, field: 'Kanban', from: on ? 'Backlog' : 'Đã chọn', to: on ? 'Đã chọn lên board' : 'Backlog' }] } : x)) }));
    if (beforeId !== undefined) workActions.move(by, id, '', beforeId || undefined);
  },
  saveBoard(by: string, b: WBoard, isNew: boolean) {
    set((st) => ({
      ...st,
      boards: isNew ? [...st.boards, b] : st.boards.map((x) => (x.id === b.id ? b : x)),
      audit: audit(st, by, b.projects[0] || '', isNew ? 'Tạo board' : 'Sửa cấu hình board', `${b.name} (${b.type === 'scrum' ? 'Scrum' : 'Kanban'})`),
    }));
  },
  deleteBoard(by: string, id: string) {
    set((st) => {
      const b = st.boards.find((x) => x.id === id)!;
      return { ...st, boards: st.boards.filter((x) => x.id !== id), audit: audit(st, by, b.projects[0] || '', 'Xoá board', b.name) };
    });
  },
  saveProject(by: string, p: WProject, isNew: boolean) {
    set((st) => ({
      ...st,
      projects: isNew ? [...st.projects, p] : st.projects.map((q) => (q.id === p.id ? p : q)),
      audit: audit(st, by, p.id, isNew ? 'Tạo project' : 'Sửa project', `${p.key} — ${projectLabel(p)}`),
    }));
  },
  archiveProject(by: string, pid: string, on: boolean) {
    set((st) => ({ ...st, projects: st.projects.map((q) => (q.id === pid ? { ...q, archived: on } : q)), audit: audit(st, by, pid, on ? 'Lưu trữ project' : 'Khôi phục project', projectOf(st, pid)?.key || '') }));
  },
  saveWorkflow(by: string, pid: string, wf: Workflow) {
    set((st) => ({ ...st, workflows: st.workflows.some((w) => w.id === wf.id) ? st.workflows.map((w) => (w.id === wf.id ? wf : w)) : [...st.workflows, wf], audit: audit(st, by, pid, 'Sửa workflow', wf.name) }));
  },
  logAudit(by: string, pid: string, action: string, detail: string) {
    set((st) => ({ ...st, audit: audit(st, by, pid, action, detail) }));
  },
  readNotif(id: string | 'all', user: string) {
    set((st) => ({ ...st, notifs: st.notifs.map((n) => (n.to === user && (id === 'all' || n.id === id) ? { ...n, read: true } : n)) }));
  },
  savePrefs(user: string, p: NotifPrefs) {
    set((st) => ({ ...st, prefs: { ...st.prefs, [user]: p } }));
  },
  saveFilter(f: SavedFilter) {
    set((st) => ({ ...st, filters: st.filters.some((x) => x.id === f.id) ? st.filters.map((x) => (x.id === f.id ? f : x)) : [...st.filters, f] }));
  },
  deleteFilter(id: string) {
    set((st) => ({ ...st, filters: st.filters.filter((x) => x.id !== id) }));
  },
  addLabel(l: string) {
    set((st) => (st.labels.includes(l) ? st : { ...st, labels: [...st.labels, l] }));
  },
  setFieldPref(user: string, on: boolean) {
    set((st) => ({ ...st, fieldPrefs: { ...st.fieldPrefs, [user]: on } }));
  },
  // ---- Timesheet ----
  /** Nhập giờ trực tiếp trên bảng công (1 ô = 1 issue × 1 ngày); 0 ⇒ xoá. Trả lỗi khoá kỳ hoặc "". */
  setDayHours(user: string, issueId: string, date: string, hours: number): string {
    const err = lockReason(S, user, date);
    if (err) return err;
    set((st) => ({
      ...st,
      issues: st.issues.map((x) => {
        if (x.id !== issueId) return x;
        const old = x.worklogs.filter((w) => w.by === user && w.date === date).reduce((t, w) => t + w.hours, 0);
        if (old === hours) return x;
        const keep = x.worklogs.filter((w) => !(w.by === user && w.date === date));
        return {
          ...x,
          worklogs: hours > 0 ? [...keep, { id: `w-${Date.now()}`, by: user, date, hours, note: 'Nhập trên bảng công', at: nowIso() }] : keep,
          updatedAt: nowIso(),
          history: [...x.history, { at: nowIso(), by: user, field: 'Log work', from: old ? `${old} giờ` : '', to: `${hours} giờ ngày ${dmy(date)} (bảng công)` }],
        };
      }),
    }));
    return '';
  },
  submitSheet(user: string, p: Period) {
    set((st) => {
      const sh = sheetOf(st, user, p);
      const nu: Sheet = { ...sh, status: 'submitted', reviewer: reviewerOf(st, user), submittedAt: nowIso(), reason: undefined, log: [...sh.log, { at: nowIso(), by: user, action: sh.status === 'rejected' ? 'Submit lại' : 'Submit timesheet' }] };
      return {
        ...st,
        sheets: [...st.sheets.filter((x) => x.id !== sh.id), nu],
        notifs: notify(st, [nu.reviewer], user, 'timesheet', `${user} nộp bảng công kỳ ${dmy(p.start)}–${dmy(p.end)}, chờ bạn duyệt`, ''),
      };
    });
  },
  recallSheet(user: string, p: Period) {
    set((st) => {
      const sh = sheetOf(st, user, p);
      return { ...st, sheets: st.sheets.map((x) => (x.id === sh.id ? { ...x, status: 'open', log: [...x.log, { at: nowIso(), by: user, action: 'Rút lại để sửa' }] } : x)) };
    });
  },
  decideSheet(by: string, id: string, ok: boolean, reason = '') {
    set((st) => {
      const sh = st.sheets.find((x) => x.id === id)!;
      return {
        ...st,
        sheets: st.sheets.map((x) => (x.id === id ? { ...x, status: ok ? 'approved' : 'rejected', decidedAt: nowIso(), decidedBy: by, reason: ok ? undefined : reason, log: [...x.log, { at: nowIso(), by, action: ok ? 'Approve' : 'Reject', note: reason || undefined }] } : x)),
        notifs: notify(st, [sh.user], by, 'timesheet', ok ? `${by} đã duyệt bảng công kỳ ${dmy(sh.start)}–${dmy(sh.end)} của bạn` : `${by} từ chối bảng công kỳ ${dmy(sh.start)}–${dmy(sh.end)}: ${reason}`, ''),
      };
    });
  },
  saveTeam(by: string, t: Team) {
    set((st) => ({ ...st, teams: st.teams.some((x) => x.id === t.id) ? st.teams.map((x) => (x.id === t.id ? t : x)) : [...st.teams, t], audit: audit(st, by, '', 'Cập nhật team', t.name) }));
  },
  deleteTeam(by: string, id: string) {
    set((st) => ({ ...st, teams: st.teams.filter((x) => x.id !== id || x.system), audit: audit(st, by, '', 'Xoá team', st.teams.find((x) => x.id === id)?.name || '') }));
  },
  unlockMonth(by: string, month: string, reason: string, until: string) {
    set((st) => ({ ...st, unlocks: [...st.unlocks.filter((u) => u.month !== month), { month, by, at: nowIso(), reason, until }], audit: audit(st, by, '', 'Mở khoá kỳ chốt công', `Tháng ${month} đến ${dmy(until)}: ${reason}`) }));
  },
  relockMonth(by: string, month: string) {
    set((st) => ({ ...st, unlocks: st.unlocks.filter((u) => u.month !== month), audit: audit(st, by, '', 'Khoá lại kỳ chốt công', `Tháng ${month}`) }));
  },
};
export const getPrefs = (st: WorkState, u: string) => prefsOf(st, u);

// ==========================================================================
// Tự sinh project theo mã dự án (quy chuẩn đặt tên)
// ==========================================================================
export interface BizRef {
  masterCode: string;
  name: string;
  division: string;
  codes: { code: string; kind: CodeKind; lead: string }[];
  team: string[];
}
export const syncBizProjects = (biz: BizRef[]) => {
  const all = biz.flatMap((b) => b.codes.filter((c) => c.code).map((c) => ({ b, c })));
  const missing = all.filter(({ c }) => !S.projects.some((p) => p.code === c.code));
  if (!missing.length) return;
  set((st) => {
    const projects = [...st.projects];
    let issues = [...st.issues];
    let sprints = [...st.sprints];
    let aud = st.audit;
    let seeded = st.projects.filter((p) => p.auto && p.seq > 0).length;
    missing.forEach(({ b, c }) => {
      const id = `p-${c.code.replace(/\W/g, '')}`;
      const lead = c.lead || 'Nguyễn Văn An';
      const p0 = baseProject(id, projectKeyOf(c.code), projectNameOf(c.code), `${b.name} — ${CODE_KIND_LABEL[c.kind]}`, lead, 'scrum', {
        bizCode: b.masterCode,
        code: c.code,
        codeKind: c.kind,
        division: b.division,
        auto: true,
        description: `Tự sinh khi cấp ${CODE_KIND_LABEL[c.kind].toLowerCase()} ${c.code} cho dự án ${b.masterCode} — ${b.name}.`,
        createdBy: 'Hệ thống (tự sinh từ dự án)',
        members: [...new Set([lead, ...b.team])].map((n, i) => ({ name: n, role: i === 0 ? 'admin' : 'member', func: i === 0 ? 'pm' : 'dev' })),
      });
      if (c.kind === 'SX' && seeded < 2) {
        const r = seedProject({ ...SEEDS[1 + seeded] }, p0);
        projects.push(r.p);
        issues = [...issues, ...r.issues];
        sprints = [...sprints, ...r.sprints];
        seeded++;
      } else {
        projects.push(p0);
        sprints.push({ id: `${id}-s1`, projectId: id, name: `${p0.key} Sprint 1`, goal: '', start: '', end: '', state: 'future' });
      }
      aud = [{ at: nowIso(), by: 'Hệ thống (tự sinh từ dự án)', projectId: id, action: 'Tạo project', detail: `${p0.key} — ${p0.name} (${CODE_KIND_LABEL[c.kind]} của ${b.name})` }, ...aud];
    });
    let next: WorkState = { ...st, projects, issues, sprints, audit: aud };
    next = seedWorklogs(next);
    next = seedSheets(next);
    return next;
  });
};

// ==========================================================================
// Timesheet theo người · kỳ · issue
// ==========================================================================
export interface TsRow {
  user: string;
  week: string;
  projectId: string;
  projectKey: string;
  projectName: string;
  bizCode: string;
  byDay: number[];
  total: number;
  issues: string[];
}
export const timesheetRows = (s: WorkState, user: string, week: string): TsRow[] => {
  const m = new Map<string, TsRow>();
  s.issues.forEach((i) =>
    i.worklogs
      .filter((w) => w.by === user && mondayOf(w.date) === week)
      .forEach((w) => {
        const p = projectOf(s, i.projectId);
        const r = m.get(i.projectId) || { user, week, projectId: i.projectId, projectKey: p?.key || '', projectName: projectLabel(p), bizCode: p?.code || p?.bizCode || '', byDay: [0, 0, 0, 0, 0, 0, 0], total: 0, issues: [] };
        r.byDay[daysBetween(week, w.date)] += w.hours;
        r.total += w.hours;
        if (!r.issues.includes(i.key)) r.issues.push(i.key);
        m.set(i.projectId, r);
      }),
  );
  return [...m.values()].sort((a, b) => b.total - a.total);
};
