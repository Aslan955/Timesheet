/**
 * BusinessProjectPage — "Dự án kinh doanh" (PAKD).
 *
 * Bước 1 của luồng kinh doanh mới: khai báo THÔNG TIN DỰ ÁN.
 *   • Danh sách dự án  → xem / tạo mới.
 *   • Form khai báo     → thông tin mã, cơ hội kinh doanh, tài chính tổng.
 *   • Chi tiết dự án    → bố cục theo màn PAKD Detail (mã, thông tin cơ hội, tài chính).
 * Các giai đoạn KH01 → KH05 hiển thị dạng stepper ngang dưới thông tin dự án.
 * Dưới cùng là SỐ LIỆU THEO THÁNG (import Excel — BizMonthlyImportModal), 2 tab: Kế hoạch / Thực tế
 * (kế toán import). Chỉ tiêu (dọc) × tháng (ngang); chỉ Chi tách SX / KD; lọc theo năm.
 *
 * Quy trình: AM tạo yêu cầu → Chờ duyệt mã (GĐK duyệt; GĐK tự tạo thì cấp mã ngay) → Chưa có PAKD
 *   → PAKD chờ duyệt (GĐ khối → Kế toán → BOD; từ chối ⇒ Reject) → Đang thực hiện → Đóng (AM yêu cầu đóng ⇒ GĐ khối ⇒ Kế toán ⇒ BOD, kèm bảng tổng kết lãi / lỗ; mã KD / SX / outsource Closed)
 *   → Bảo hành (cấp mã .3, lập PAKD bảo hành V(n+1)) → Đang thực hiện (giai đoạn bảo hành) → Đóng.
 *   Quá 30 ngày PAKD chưa qua bước Kế toán → Pending (CFO / GĐKD / GĐ khối mở lại).
 *   Danh sách hiển thị Hạn lập PAKD, Phiên bản PAKD, nút thao tác theo vai trò (chọn AM / SM / GĐK / CFO / BOD),
 *   và nhóm cột Thông tin về hợp đồng.
 * Đầu màn danh sách: Sổ theo dõi dự án (ProjectTracker) — lọc Năm / Khối, giá trị HĐ ký so với mục tiêu.
 * Hợp đồng: bấm vào trạng thái "Chưa ký" / "Đã ký" → ContractModal (Cập nhật ký hợp đồng);
 * đã ký thì hiện thêm khung Thông tin hợp đồng (phụ lục, tài liệu đính kèm).
 *
 * Giao diện: khung kiểu phần mềm kế toán (src/components/erp/Erp.tsx).
 * Dữ liệu: src/business/BusinessProjectContext.tsx. Đơn vị: VNĐ.
 */
import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as XLSX from 'xlsx';
import { motion, AnimatePresence } from 'motion/react';
import {
  ArrowLeft,
  Plus,
  Pencil,
  Save,
  Star,
  X,
  Trash2,
  FileUp,
  History,
  LayoutList,
  ListChecks,
  AlertCircle,
  AlertTriangle,
  Building2,
  Hash,
  Check,
  Flag,
  Search,
  FileSpreadsheet,
  Table2,
  UserCog,
  ClipboardCheck,
  XCircle,
  CheckCircle2,
  FileSignature,
  FileText,
  Paperclip,
  Send,
  RotateCcw,
  Info,
  Lock,
} from 'lucide-react';
import {
  lockLiquidated,
  BizPhase,
  BizProject,
  BizProjectInput,
  BizStatus,
  BIZ_STATUSES,
  bizStatusLabel,
  CLOSE_OUTSOURCE_TIP,
  mainCodesClosed,
  inWarrantyPhase,
  codeRecordStatus,
  CodeRecordStatus,
  BizRole,
  BIZ_ROLES,
  latestPakd,
  signedDate,
  pendingRole,
  PakdState,
  PakdVersion,
  workingPakd,
  canDecidePakd,
  pakdContractChanges,
  canEditPakdVersion,
  canReopen,
  isPakdLocked,
  PAKD_LOCKED_TIP,
  isPakdPending,
  isPakdReturned,
  nextPakdVersion,
  pakdApproveTo,
  pakdEntryState,
  pakdRejectStep,
  pakdStateLabel,
  pakdTargetLabel,
  pakdWaitingText,
  canAdjustPakd,
  canCreateProject,
  canLapPakd,
  canViewPakd,
  canDeleteProject,
  addDays,
  PAKD_DAYS,
  DIVISIONS,
  PROJECT_TYPES,
  useBusinessProjects,
  plannedCost,
  grossProfit,
  grossMargin,
  nextMasterCode,
  codesFrom,
  MAX_OUTSOURCE,
  BizOutsource,
  JiraState,
  jiraOf,
  liveOutsource,
  pendingOutsource,
  nextOutsourceCode,
  canManageSubCodes,
  canRequestWarranty,
  warrantyActive,
  warrantyCodeOf,
  blankPhases,
  BizMonthRow,
  BizAttachment,
  BizContract,
  FIN_METRICS,
  FinKind,
  latestActualMonth,
  sumRows,
  totalCost,
  canDecideClose,
  canRequestClose,
  closeStateLabel,
  closeTargetLabel,
  closePendingStep,
  isClosePending,
  type CloseReview,
} from '../business/BusinessProjectContext';
import { execDivisionOf, defaultDivisionOf, hodOfDivision, canSetExecDivision, PENDING_KD, PENDING_SX, fiscalYearOf, currentFiscalYear, fiscalSpan } from '../business/BusinessProjectContext';
import { ProjectCloseModal, closeModeOf } from './ProjectCloseModal';
import type { CloseExtraCost, CloseExtraKey } from '../business/BusinessProjectContext';
type CloseExtraInput = Pick<CloseExtraCost, CloseExtraKey>;
import { BizMonthlyImportModal, fmtMonth } from './BizMonthlyImportModal';
import { LedgerDetailModal, LedgerDrill, drillCls } from './LedgerDetailModal';
import { groupMgmtCostOf, groupMgmtMonths } from '../business/useFinFlows';
import { useFinCost } from '../business/finCostStore';
import { pendingMsDates } from '../business/contractStore';
import { AttachmentList, ContractModal, JvSummary, JvTag } from './ContractModal';
import { jvName, type JvShare } from '../business/jvPartnerStore';
import { ProjectTracker } from './ProjectTracker';
import { PakdForm, PakdHeaderActions } from './PakdForm';
import { pakdTotals, type PakdFormData } from '../business/pakd';
import { Btn, ErpPage, ErpTitleBar, FieldTable, FolderTabs, FormRow, Panel, Segmented, Tag, erp } from './erp/Erp';
import { ActualCostTab } from './ActualCostTab';
import { ConfigurationTab } from './ConfigurationTab';
import { ResourcesTab } from './ResourcesTab';
import { openProjectRecord, takePending } from '../projects/projectLinks';

import { PagedRows } from './erp/Paging';
const CURRENT_USER = 'namnv';
const CRUMBS = ['Quản trị dự án & Tài chính', 'Danh sách dự án'];

const money = (n: number) => Math.round(n || 0).toLocaleString('en-US');
const num = (n: number) => (n ? Math.round(n).toLocaleString('en-US') : '–');
const dmy = (iso: string) => (iso ? iso.slice(0, 10).split('-').reverse().join('/') : '—');
const dt = (iso: string) => new Date(iso).toLocaleString('vi-VN');

const STATUS_CLS: Record<BizStatus, string> = {
  'Chờ duyệt mã': 'bg-slate-100 text-slate-600 border-slate-300',
  'Chưa có PAKD': 'bg-rose-50 text-rose-700 border-rose-300',
  'PAKD chờ duyệt': 'bg-amber-50 text-amber-700 border-amber-300',
  Reject: 'bg-rose-50 text-rose-700 border-rose-300',
  'Đang thực hiện': 'bg-blue-50 text-blue-700 border-blue-300',
  'Kết thúc': 'bg-emerald-50 text-emerald-700 border-emerald-300',
  'Bảo hành': 'bg-violet-50 text-violet-700 border-violet-300',
  Pending: 'bg-orange-50 text-orange-700 border-orange-300',
};
const StatusBadge: React.FC<{ status: BizStatus }> = ({ status }) => <Tag cls={STATUS_CLS[status]}>{bizStatusLabel(status)}</Tag>;
/** Badge trạng thái + nhãn "Giai đoạn bảo hành" khi Đang thực hiện trên mã .3. */
// Đã chốt 04/11: nhãn phụ phân biệt giai đoạn bảo hành; báo cáo không tách số.
const showWarrantyPhase = (p: BizProject) => p.status === 'Đang thực hiện' && inWarrantyPhase(p);
const ProjectStatus: React.FC<{ project: BizProject }> = ({ project: p }) => (
  <span className="inline-flex flex-wrap items-center gap-1">
    <StatusBadge status={p.status} />
    {showWarrantyPhase(p) && <Tag cls="bg-violet-50 text-violet-700 border-violet-300">Giai đoạn bảo hành</Tag>}
  </span>
);
/** Nhãn trạng thái bản ghi dự án IMIS của mã — hiện mọi trạng thái. */
const RECORD_TAG_CLS: Record<CodeRecordStatus, string> = {
  Open: 'bg-sky-50 text-sky-700 border-sky-300',
  'In Progress': 'bg-blue-100 text-blue-800 border-blue-400',
  'On-hold': 'bg-amber-50 text-amber-700 border-amber-300',
  Closed: 'bg-slate-200 text-slate-700 border-slate-400',
};
/** Trạng thái bản ghi dự án IMIS của mã; có `code` ⇒ bấm mở Quản lý dự án › Dự án. */
const RecordTag: React.FC<{ status: CodeRecordStatus; code?: string }> = ({ status, code }) =>
  code ? (
    <button type="button" onClick={() => openProjectRecord(code)} title={`Mở dự án ${code} ở Quản lý dự án › Dự án`} className="cursor-pointer hover:opacity-80">
      <Tag cls={RECORD_TAG_CLS[status]}>{status}</Tag>
    </button>
  ) : (
    <Tag cls={RECORD_TAG_CLS[status]}>{status}</Tag>
  );
const CLOSED_TIP = 'Mã đã Closed';
const WAR_PM_LOCK_TIP = 'Đổi PM sau khi được cấp mã';
const KeyBadge = () => (
  <Tag cls="bg-amber-50 text-amber-700 border-amber-300" icon={Star}>
    KEY
  </Tag>
);

/** Màn rộng (≥ 1280px): ngăn quy trình đẩy nội dung sang trái; màn hẹp: ngăn nổi đè lên nội dung. */
const useWide = () => {
  const [wide, setWide] = useState(() => typeof window !== 'undefined' && window.matchMedia('(min-width: 1280px)').matches);
  useEffect(() => {
    const mq = window.matchMedia('(min-width: 1280px)');
    const on = () => setWide(mq.matches);
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, []);
  return wide;
};

type View = { mode: 'list' } | { mode: 'detail'; id: string } | { mode: 'form'; id?: string };

export const BusinessProjectPage: React.FC = () => {
  const { projects, createProject, updateProject, deleteProject, importMonthly, saveContract, setAttachments, approveCode, reopenProject, submitPakd, savePakdForm, savePakdAdjust, cancelPakdAdjust, decidePakd, requestCloseProject, decideCloseProject } =
    useBusinessProjects();
  // Đến từ Quản lý dự án › Dự án (link "Nguồn") ⇒ mở thẳng chi tiết
  const [view, setView] = useState<View>(() => {
    const id = takePending('biz');
    return id && projects.some((p) => p.id === id) ? { mode: 'detail', id } : { mode: 'list' };
  });
  const [role, setRole] = useState<BizRole>('CFO');
  const actor = `${CURRENT_USER} (${role})`;
  const [toast, setToast] = useState<string | null>(null);

  const flash = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 2500);
  };

  const decide = (p: BizProject, approve: boolean, note: string) => {
    const w = workingPakd(p);
    const next = decidePakd(p.id, approve, role, actor, note);
    if (!w || !next) return;
    const what = `${w.adjust ? 'bản điều chỉnh ' : w.warranty ? 'PAKD bảo hành ' : 'PAKD '}V${w.version}`;
    if (!approve) return flash(`${role} đã từ chối ${what} — trả về: ${pakdWaitingText({ ...w, state: 'Từ chối', rejectedStep: pakdRejectStep(w) })}`);
    flash(next === 'Đã duyệt' ? `${role} đã duyệt ${what} — ${w.adjust ? 'đã áp dụng số liệu mới' : 'dự án chuyển "Đang thực hiện"'}` : `${role} đã duyệt ${what} — ${pakdTargetLabel(next)}`);
  };
  /** Thông báo sau khi Gửi PAKD theo trạng thái đích. */
  const sentMsg = (kind: string, next?: PakdState) =>
    !next ? `Đã lưu ${kind}` : next === 'Đã duyệt' ? `Đã gửi & duyệt ${kind} — áp dụng ngay` : `Đã gửi ${kind} — ${pakdTargetLabel(next)}`;
  const signContract = (p: BizProject, c: Omit<BizContract, 'updatedAt' | 'updatedBy'>) => {
    saveContract(p.id, c, CURRENT_USER);
    flash(`${p.contract ? 'Đã cập nhật hợp đồng' : 'Đã xác nhận ký hợp đồng'} ${c.number} — ${p.masterCode}`);
  };

  /** Đóng dự án: AM ⇒ chờ GĐ khối; GĐ khối / GĐKD ⇒ chờ Kế toán; BOD duyệt ⇒ Đóng. */
  const requestClose = (p: BizProject, review: CloseReview) => {
    const next = requestCloseProject(p.id, role, actor, review);
    if (next) flash(`Đã gửi yêu cầu đóng dự án ${p.masterCode} — ${closeTargetLabel(next)}`);
  };
  const decideClose = (p: BizProject, approve: boolean, note: string, extra?: CloseExtraInput) => {
    const next = decideCloseProject(p.id, approve, role, actor, note, extra);
    if (!next) return;
    flash(!approve ? `${role} đã từ chối đóng dự án ${p.masterCode} — trả về người yêu cầu` : next === 'Đã duyệt' ? `BOD đã duyệt — dự án ${p.masterCode} Đóng, các mã đã Closed` : `${role} đã duyệt đóng dự án ${p.masterCode} — ${closeTargetLabel(next)}`);
  };

  const current = view.mode !== 'list' && 'id' in view && view.id ? projects.find((p) => p.id === view.id) : undefined;

  return (
    <ErpPage>
      <AnimatePresence>
        {toast && (
          <motion.div
            initial={{ opacity: 0, y: -12 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -12 }}
            className="fixed top-5 right-5 z-[120] bg-[#1e3a5f] text-white px-4 py-2.5 rounded-[4px] shadow-lg border border-[#16304f] flex items-center gap-2 text-[12px] font-semibold max-w-md"
          >
            <Check size={14} className="text-emerald-300 shrink-0" />
            <span>{toast}</span>
          </motion.div>
        )}
      </AnimatePresence>

      {view.mode === 'list' && (
        <ProjectList
          projects={projects}
          role={role}
          onRoleChange={setRole}
          onView={(p) => setView({ mode: 'detail', id: p.id })}
          onCreate={() => setView({ mode: 'form' })}
          onDecide={decide}
          onSaveContract={signContract}
          onRequestClose={requestClose}
          onDecideClose={decideClose}
        />
      )}

      {view.mode === 'detail' && current && (
        <ProjectDetail
          project={current}
          onBack={() => setView({ mode: 'list' })}
          onUpdateBasic={(data, files) => {
            updateProject(current.id, data, CURRENT_USER);
            const before = (current.attachments || []).map((x) => x.id).join();
            if (files.map((x) => x.id).join() !== before) setAttachments(current.id, files, CURRENT_USER, `Cập nhật tài liệu đính kèm (${files.length} tệp)`);
            flash(`Đã cập nhật thông tin cơ bản — Version ${current.version + 1}`);
          }}
          role={role}
          onRoleChange={setRole}
          onApproveCode={() => {
            const { deadline, code } = approveCode(current.id, actor);
            flash(`Đã duyệt — hệ thống cấp mã ${code} (KD ${code}.1 · SX ${code}.2), hạn lập PAKD ${dmy(deadline)}`);
          }}
          onReopen={() => {
            const fromClosed = current.status === 'Kết thúc';
            const deadline = reopenProject(current.id, actor);
            flash(fromClosed ? `Đã mở lại dự án ${current.masterCode} — Đang thực hiện, ${inWarrantyPhase(current) ? 'chỉ mã bảo hành về In Progress (KD / SX / outsource giữ Closed)' : 'mã KD / SX / outsource về In Progress'}` : `Đã mở lại dự án ${current.masterCode} — hạn lập PAKD ${dmy(deadline)}`);
          }}
          onSubmitPakd={() => {
            submitPakd(current.id, actor, role);
            flash(sentMsg('PAKD', pakdEntryState(role)));
          }}
          onAdjustPakd={(form, submit) => {
            const next = savePakdAdjust(current.id, form, actor, submit, role);
            flash(submit ? sentMsg('bản điều chỉnh PAKD', next) : 'Đã lưu bản điều chỉnh PAKD');
          }}
          onCancelAdjust={() => {
            cancelPakdAdjust(current.id, actor);
            flash('Đã huỷ bản điều chỉnh PAKD');
          }}
          onSavePakd={(form, submit) => {
            const next = savePakdForm(current.id, form, actor, submit, role);
            flash(submit ? sentMsg(current.status === 'Bảo hành' ? 'PAKD bảo hành' : 'PAKD', next) : 'Đã lưu PAKD');
          }}
          actor={actor}
          onFlash={flash}
          onDecide={(approve, note) => decide(current, approve, note)}
          onRequestClose={(review) => requestClose(current, review)}
          onDecideClose={(approve, note, extra) => decideClose(current, approve, note, extra)}
          onAttachments={(files, note) => setAttachments(current.id, files, CURRENT_USER, note)}
          onSaveContract={(c) => signContract(current, c)}
          onImport={(kind, rows, fileName, summary) => {
            importMonthly(current.id, kind, rows, fileName, CURRENT_USER);
            flash(`${summary} — Version ${current.version + 1}`);
          }}
          onDelete={() => {
            if (!window.confirm(`Xoá dự án "${current.name}"?`)) return;
            deleteProject(current.id);
            setView({ mode: 'list' });
            flash('Đã xoá dự án');
          }}
        />
      )}

      {view.mode === 'form' && (
        <ProjectForm
          key={current?.id || 'new'}
          initial={current}
          projects={projects}
          role={role}
          onRoleChange={setRole}
          actor={actor}
          onCancel={() => setView(current ? { mode: 'detail', id: current.id } : { mode: 'list' })}
          onSubmit={(data, files) => {
            if (current) {
              updateProject(current.id, data, CURRENT_USER);
              const before = (current.attachments || []).map((x) => x.id).join();
              if (files.map((x) => x.id).join() !== before) setAttachments(current.id, files, CURRENT_USER, `Cập nhật tài liệu đính kèm (${files.length} tệp)`);
              setView({ mode: 'detail', id: current.id });
              flash(`Đã cập nhật dự án — Version ${current.version + 1}`);
            } else {
              // AM tạo → chờ GĐK duyệt mã; GĐK tự tạo → mã được cấp ngay, hạn PAKD = hôm nay + PAKD_DAYS.
              const issued = role === 'GĐK';
              const d = todayIso();
              const code = issued ? nextMasterCode(projects, data.customerCode) : '';
              const p = createProject(
                issued
                  ? { ...data, ...codesFrom(code), status: 'Chưa có PAKD', codeIssuedAt: d, pakdDeadline: addDays(d, PAKD_DAYS) }
                  : { ...data, ...codesFrom(''), status: 'Chờ duyệt mã', codeIssuedAt: undefined, pakdDeadline: '' },
                actor,
              );
              if (files.length) setAttachments(p.id, files, CURRENT_USER, `Đính kèm ${files.map((x) => x.name).join(', ')}`);
              setView({ mode: 'detail', id: p.id });
              flash(issued ? `Đã cấp mã ${code} — GĐK lập PAKD trước ${dmy(addDays(d, PAKD_DAYS))}` : 'Đã gửi yêu cầu mở mã dự án — chờ GĐK duyệt');
            }
          }}
        />
      )}
    </ErpPage>
  );
};

// ==========================================================================
// Quy trình PAKD — hiển thị Hạn lập / Phiên bản / nút thao tác
// ==========================================================================
const todayIso = () => new Date().toISOString().slice(0, 10);
const daysBetween = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / 86400000);

/** Cột "Hạn lập PAKD": còn bao nhiêu ngày / ngày nộp / ngày duyệt. */
const pakdDeadlineCell = (p: BizProject): { text: string; sub?: string; cls?: string } => {
  const last = latestPakd(p);
  const w = workingPakd(p);
  const redo = (v: PakdVersion) => ({ text: isPakdReturned(v) ? 'Trả về' : `Làm lại V${v.version}`, sub: `${pakdStateLabel(v)} ${dmy(v.decidedAt || '')}`, cls: 'text-amber-700 font-semibold' });
  if (p.status === 'Chờ duyệt mã') return { text: '—', cls: 'text-slate-400' };
  // Bảo hành: không áp hạn 30 ngày.
  if (p.status === 'Bảo hành') {
    if (isPakdPending(w)) return { text: 'Nộp', sub: dmy(w!.submittedAt) };
    if (w?.state === 'Từ chối') return redo(w);
    return { text: 'Lập PAKD bảo hành', sub: 'Không áp hạn', cls: 'text-slate-600' };
  }
  if (p.status === 'Pending') return { text: 'Pending', sub: dmy(p.closedAt || p.pakdDeadline || ''), cls: 'text-slate-600 font-semibold' };
  if (p.status === 'Reject' && w) return redo(w);
  if (p.status === 'Chưa có PAKD') {
    if (!p.pakdDeadline) return { text: 'Chưa đặt hạn', cls: 'text-slate-400' };
    const d = daysBetween(todayIso(), p.pakdDeadline);
    if (d > 0) return { text: `Còn ${d} ngày`, cls: d <= 3 ? 'text-amber-700 font-semibold' : '' };
    return { text: d === 0 ? 'Hết hạn hôm nay' : `Quá hạn ${-d} ngày`, cls: 'text-rose-600 font-semibold' };
  }
  if (!last) return { text: '—', cls: 'text-slate-400' };
  if (isPakdPending(last)) return { text: last.version === 1 ? 'Nộp' : `Nộp v${last.version},`, sub: dmy(last.submittedAt) };
  return { text: 'Duyệt', sub: dmy(last.decidedAt || '') };
};

/** Cột "Phiên bản PAKD": "V1, chờ GĐ khối duyệt" / "V1, đã duyệt" / "V2 bảo hành, kế toán từ chối". */
const pakdVersionText = (p: BizProject) => {
  const w = workingPakd(p);
  const v = w || latestPakd(p);
  if (!v) return p.status === 'Bảo hành' ? `V${nextPakdVersion(p)} bảo hành, nháp` : '—';
  // Bảo hành chưa gửi: hiện bản V(n+1) đang làm, không lấy "Đã duyệt" của bản cũ.
  if (p.status === 'Bảo hành' && !w) return `V${nextPakdVersion(p)} bảo hành, nháp`;
  return `V${v.version}${v.warranty ? ' bảo hành' : ''}, ${pakdStateLabel(v)}`;
};

/** Năm tài chính của dự án (04/N–03/N+1, D-37) dùng cho bộ lọc Năm: theo ngày ký HĐ (đã ký) → ngày dự kiến ký HĐ → ngày tạo yêu cầu. */
const projectYear = (p: BizProject) => fiscalYearOf(signedDate(p) || p.expectedSignDate || p.createdAt || '');

/** Dự án đang chờ đúng vai trò này: GĐK duyệt mã + PAKD chờ GĐ khối; Kế toán / BOD theo bước — gồm bản bị trả về, không tính BOD duyệt thẳng, không tính dự án Pending. */
const approvalNeededBy = (p: BizProject, role: BizRole) =>
  (role === 'GĐK' && p.status === 'Chờ duyệt mã') ||
  canDecideClose(p, role) || (!isPakdLocked(p) && !!workingPakd(p) && pendingRole(workingPakd(p)) === role);

/** locked: nút hiện nhưng khoá, kèm tooltip lý do. */
type RowAction = { label: string; kind: 'view' | 'decide'; locked?: string } | null;
/** Nút thao tác theo trạng thái + vai trò đang xem. */
const rowAction = (p: BizProject, role: BizRole): RowAction => {
  const w = workingPakd(p);
  // Đã chốt 04/11: lưới hiện "Duyệt" cả khi BOD duyệt thẳng bản chờ Kế toán; bản bị trả về chỉ duyệt lại ở Chi tiết.
  const decide = isPakdPending(w) && canDecidePakd(w, role);
  switch (p.status) {
    case 'Chờ duyệt mã':
      return { label: role === 'GĐK' ? 'Duyệt mã' : 'Xem', kind: 'view' };
    case 'Chưa có PAKD':
    case 'PAKD chờ duyệt':
    case 'Reject':
    case 'Bảo hành': {
      if (decide) return { label: 'Duyệt', kind: 'decide' };
      if (isPakdReturned(w) && pendingRole(w) === role) return { label: 'Duyệt lại', kind: 'view' };
      const lap = p.status === 'Bảo hành' ? 'Lập PAKD BH' : 'Lập PAKD';
      return canEditPakdVersion(w, role) && !isPakdPending(w) ? { label: w ? 'Sửa PAKD' : lap, kind: 'view' } : { label: 'Xem', kind: 'view' };
    }
    case 'Đang thực hiện':
      return decide ? { label: 'Duyệt điều chỉnh', kind: 'decide' } : { label: 'Cập nhật', kind: 'view' };
    case 'Pending':
      // Đã chốt 04/11: Pending khoá duyệt PAKD — người mở lại được thấy "Mở lại", người duyệt thấy "Duyệt" bị khoá.
      return canReopen(role) ? { label: 'Mở lại', kind: 'view' } : decide ? { label: 'Duyệt', kind: 'decide', locked: PAKD_LOCKED_TIP } : { label: 'Xem', kind: 'view' };
    case 'Kết thúc':
      return p.warranty?.state === 'Chờ HOD duyệt' && role === 'GĐK' ? { label: 'Duyệt mã BH', kind: 'view' } : canReopen(role) && p.warranty?.state !== 'Chờ HOD duyệt' ? { label: 'Mở lại', kind: 'view' } : null;
    default:
      return null;
  }
};

/** Link Đóng dự án trên lưới: AM / GĐKD / GĐ khối gửi yêu cầu · bước đang chờ duyệt · xem tổng kết dự án đã Đóng. */
const closeAction = (p: BizProject, role: BizRole): { label: string; strong?: boolean; locked?: string; tip?: string } | null => {
  if (p.status === 'Đang thực hiện') {
    if (canDecideClose(p, role)) return { label: 'Duyệt đóng', strong: true, tip: 'Xem bảng tổng kết và duyệt / từ chối đóng dự án' };
    if (isClosePending(p)) return { label: 'Xem tổng kết', tip: closeStateLabel(p.closeRequest) };
    if (canRequestClose(role))
      return pendingOutsource(p).length ? { label: 'Đóng dự án', locked: CLOSE_OUTSOURCE_TIP } : { label: 'Đóng dự án', tip: 'Xem bảng tổng kết lãi / lỗ rồi gửi yêu cầu đóng' };
    return null;
  }
  if (p.status === 'Kết thúc' || p.status === 'Bảo hành') return { label: 'Tổng kết', tip: 'Báo cáo tổng kết dự án' };
  return null;
};
/** Nhãn phụ dưới trạng thái: đang chờ duyệt đóng / bị từ chối đóng. */
const CloseTag: React.FC<{ project: BizProject }> = ({ project: p }) => {
  const c = p.closeRequest;
  if (p.status !== 'Đang thực hiện' || !c || c.state === 'Đã duyệt') return null;
  return (
    <span className="block mt-0.5">
      <Tag cls={c.state === 'Từ chối' ? 'bg-rose-50 text-rose-700 border-rose-300' : 'bg-amber-50 text-amber-700 border-amber-300'}>{closeStateLabel(c)}</Tag>
    </span>
  );
};

/** Các tab bổ sung trên màn chi tiết dự án (khung trống, làm nội dung sau). */
const EXTRA_TABS = [
  { key: 'resources', label: 'Resources' },
  { key: 'actualCost', label: 'Actual Cost' },
  { key: 'configuration', label: 'Configuration' },
] as const;
type DetailTab = 'overview' | 'history' | (typeof EXTRA_TABS)[number]['key'];

const RoleSelect: React.FC<{ role: BizRole; onChange: (r: BizRole) => void }> = ({ role, onChange }) => (
  <label className="flex items-center gap-1.5 text-[12px] text-slate-600 border border-slate-300 rounded-[3px] bg-slate-50 pl-2">
    <UserCog size={13} className="text-slate-500" /> Vai trò
    <select value={role} onChange={(e) => onChange(e.target.value as BizRole)} className="h-8 px-1.5 bg-white border-l border-slate-300 text-[12px] font-semibold text-[#1e3a5f] outline-none cursor-pointer">
      {BIZ_ROLES.map((r) => (
        <option key={r.key} value={r.key}>
          {r.label}
        </option>
      ))}
    </select>
  </label>
);

/** Liên danh dạng chữ cho màn duyệt: "Công ty A 35%, Công ty B 10%" / "Không". */
const jvText = (c?: { jointVenture?: boolean; jvShares?: JvShare[] }) =>
  c?.jointVenture ? (c.jvShares || []).map((r) => `${jvName(r.partnerId) || '(đơn vị đã xoá)'} ${r.pct}%`).join(', ') || 'Có' : 'Không';

/** Hộp thoại GĐ khối / Kế toán / BOD duyệt hoặc từ chối PAKD (kể cả bản bị trả về). */
/** Quyền trên popup hợp đồng mở từ dự án (BusinessProject.Contract): AM, SM, GĐK, Kế toán, quản trị sửa được (D-18). */
const contractAccess = (role: BizRole) => ({ from: 'project' as const, denied: role === 'BOD' || role === 'PM' ? `Vai trò ${role} chỉ xem hợp đồng.` : '' });
const CT_LABEL = { state: 'Tình trạng', number: 'Số HĐ', signDate: 'Ngày ký', value: 'Giá trị HĐ (VNĐ)', startMonth: 'Bắt đầu', endMonth: 'Kết thúc' } as const;
/** Nhãn "Hợp đồng vừa đổi sau khi nộp" + các mục cũ → mới, cho người duyệt (D-17). */
const ContractChangedNote: React.FC<{ project: BizProject; version?: PakdVersion }> = ({ project: p, version: v }) => {
  const ch = pakdContractChanges(p, v);
  if (!v || !ch.length) return null;
  const show = (k: keyof typeof CT_LABEL, x: string | number) =>
    k === 'value' ? money(Number(x)) : k === 'signDate' ? dmy(String(x)) || '—' : k === 'startMonth' || k === 'endMonth' ? String(x).split('-').reverse().join('/') || '—' : x || '—';
  return (
    <div className="px-3 py-2 rounded-[3px] bg-amber-50 border border-amber-300 text-[12px] text-amber-900" data-testid="pk-contract-changed">
      <p className="flex items-center gap-1.5 font-bold">
        <AlertTriangle size={14} className="shrink-0" /> Hợp đồng vừa đổi sau khi nộp
      </p>
      <ul className="mt-1 space-y-0.5 tabular-nums">
        {ch.map((c) => (
          <li key={c.key}>
            {CT_LABEL[c.key]}: <span className="line-through text-amber-700">{show(c.key, c.from)}</span> → <b>{show(c.key, c.to)}</b>
          </li>
        ))}
      </ul>
      <p className="mt-1 text-[11px]">
        {v.contractChangedBy} cập nhật lúc {v.contractChangedAt ? new Date(v.contractChangedAt).toLocaleString('en-GB').replace(',', '') : '—'}. Chi phí không tự đổi theo.
      </p>
    </div>
  );
};

const PakdDecisionModal: React.FC<{ project: BizProject; role: BizRole; onClose: () => void; onDecide: (approve: boolean, note: string) => void }> = ({
  project: p,
  role,
  onClose,
  onDecide,
}) => {
  const [note, setNote] = useState('');
  const [needNote, setNeedNote] = useState(false);
  const last = (workingPakd(p) || latestPakd(p))!;
  const gp = grossProfit(p);
  const toOk = pakdApproveTo(last, role);
  const back = pakdWaitingText({ ...last, state: 'Từ chối', rejectedStep: pakdRejectStep(last) });
  return (
    <div className="fixed inset-0 z-[110] flex items-center justify-center p-4">
      <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={onClose} className="absolute inset-0 bg-black/40" />
      <motion.div
        initial={{ scale: 0.97, opacity: 0, y: 12 }}
        animate={{ scale: 1, opacity: 1, y: 0 }}
        exit={{ scale: 0.97, opacity: 0, y: 12 }}
        className="relative bg-white w-full max-w-xl rounded-[4px] border border-slate-400 shadow-2xl z-10"
      >
        <div className="flex items-center justify-between px-4 py-2.5 bg-[#1e3a5f] text-white rounded-t-[3px]">
          <h3 className="text-[14px] font-bold flex items-center gap-2">
            <ClipboardCheck size={16} /> {role} {isPakdReturned(last) ? 'duyệt lại' : 'duyệt'} {last.adjust ? 'bản điều chỉnh ' : last.warranty ? 'PAKD bảo hành' : 'PAKD'} — V{last.version}
          </h3>
          <button onClick={onClose} className="p-1 rounded hover:bg-white/10 cursor-pointer">
            <X size={18} />
          </button>
        </div>
        <div className="p-3 space-y-3">
          <FieldTable
            labelWidth="45%"
            rows={[
              { label: 'Dự án', value: `${p.masterCode} — ${p.name}` },
              { label: 'Người nộp / ngày nộp', value: `${last.submittedBy} · ${dmy(last.submittedAt)}` },
              { label: 'Trạng thái', value: `${pakdStateLabel(last)}${last.state === 'Từ chối' && last.note ? ` — ${last.note}` : ''}` },
              ...(last.adjust && p.pakdDraft
                ? (() => {
                    const draft = lockLiquidated(p, p.pakdDraft);
                    const t = pakdTotals(draft);
                    const msDates = pendingMsDates(p.id, draft.milestones);
                    const arrow = (a: number, b: number) => (
                      <span>
                        <span className="text-slate-400 line-through mr-1.5">{money(a)}</span>→ <b>{money(b)}</b>
                      </span>
                    );
                    return [
                      { label: 'Tình trạng hợp đồng', value: `${p.contractSigned ? 'Đã ký' : 'Chưa ký'} → ${draft.contractState}` },
                      { label: 'Doanh thu (VNĐ)', value: arrow(p.expectedRevenue, t.revenue), num: true },
                      { label: 'Chi phí kế hoạch (VNĐ)', value: arrow(plannedCost(p), t.cost), num: true },
                      { label: 'LN gộp kế hoạch (VNĐ)', value: <>{arrow(gp, t.profit)} ({(t.margin * 100).toFixed(1)}%)</>, num: true },
                      ...(draft.contractState === 'Đã ký' ? [{ label: 'Số HĐ / ngày ký', value: `${draft.contractNo || '—'} · ${dmy(draft.contractDate || '')}` }] : []),
                      ...(msDates.length ? [{ label: 'Ngày gửi hồ sơ / nghiệm thu', value: <span data-testid="pk-ms-dates">{msDates.map((x) => <span key={x.id} className="block">{x.text}</span>)}</span> }] : []),
                      // Liên danh: hiện khi bản điều chỉnh hoặc hợp đồng đang áp dụng có liên danh, để người duyệt thấy thay đổi
                      ...(draft.contractState === 'Đã ký' && (draft.jointVenture || p.contract?.jointVenture)
                        ? [{ label: 'Liên danh', value: `${jvText(p.contract)} → ${jvText(draft.jointVenture === undefined ? p.contract : draft)}` }]
                        : []),
                    ];
                  })()
                : [
                    { label: 'Doanh thu PAKD (VNĐ)', value: money(p.expectedRevenue), num: true, strong: true },
                    { label: 'Chi phí kế hoạch (VNĐ)', value: money(plannedCost(p)), num: true },
                    { label: 'LN gộp kế hoạch (VNĐ)', value: `${money(gp)} (${grossMargin(p).toFixed(1)}%)`, num: true },
                    { label: 'Kế hoạch theo tháng', value: p.plan.length ? `${p.plan.length} tháng` : <span className="text-rose-600">Chưa import</span> },
                  ]),
            ]}
          />
          <ContractChangedNote project={p} version={last} />
          <FormRow label="Ý kiến" required={needNote} error={needNote && !note.trim() ? 'Nhập lý do từ chối' : undefined}>
            <textarea value={note} onChange={(e) => setNote(e.target.value)} rows={3} placeholder="Ý kiến phê duyệt / lý do từ chối" className={`${erp.inputFull} h-auto py-1.5`} />
          </FormRow>
          <p className="text-[11px] text-slate-500">
            Duyệt → <b>{pakdTargetLabel(toOk)}</b>
            {toOk === 'Đã duyệt' ? (last.adjust ? ' (áp dụng bản điều chỉnh)' : ' (dự án chuyển "Đang thực hiện")') : ''}. Từ chối (bắt buộc lý do) → trả về: <b>{back}</b>
            {last.adjust ? ' — giữ bản đang áp dụng' : ''}.{role === 'BOD' && last.state === 'Chờ CFO' ? ' BOD duyệt thẳng bản đang chờ Kế toán.' : ''}
          </p>
        </div>
        <div className="flex justify-end gap-1.5 px-3 py-2 border-t border-slate-300 bg-slate-50 rounded-b-[3px]">
          <Btn onClick={onClose}>Huỷ</Btn>
          <Btn
            variant="danger"
            icon={XCircle}
            onClick={() => {
              if (!note.trim()) return setNeedNote(true);
              onDecide(false, note.trim());
            }}
          >
            Từ chối
          </Btn>
          <Btn variant="primary" icon={CheckCircle2} onClick={() => onDecide(true, note.trim())}>
            Duyệt
          </Btn>
        </div>
      </motion.div>
    </div>
  );
};

/** Khung popup chung (tiêu đề xanh đậm, chân nút). */
const ModalShell: React.FC<{ title: React.ReactNode; onClose: () => void; footer: React.ReactNode; children: React.ReactNode }> = ({ title, onClose, footer, children }) => (
  <div className="fixed inset-0 z-[110] flex items-center justify-center p-4">
    <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={onClose} className="absolute inset-0 bg-black/40" />
    <motion.div
      initial={{ scale: 0.97, opacity: 0, y: 12 }}
      animate={{ scale: 1, opacity: 1, y: 0 }}
      exit={{ scale: 0.97, opacity: 0, y: 12 }}
      className="relative bg-white w-full max-w-xl rounded-[4px] border border-slate-400 shadow-2xl z-10"
    >
      <div className="flex items-center justify-between px-4 py-2.5 bg-[#1e3a5f] text-white rounded-t-[3px]">
        <h3 className="text-[14px] font-bold flex items-center gap-2">{title}</h3>
        <button onClick={onClose} className="p-1 rounded hover:bg-white/10 cursor-pointer">
          <X size={18} />
        </button>
      </div>
      <div className="p-3 space-y-3">{children}</div>
      <div className="flex justify-end gap-1.5 px-3 py-2 border-t border-slate-300 bg-slate-50 rounded-b-[3px]">{footer}</div>
    </motion.div>
  </div>
);

/** Popup GĐK duyệt / từ chối mã con (bảo hành, outsource) — bước xác nhận; Ý kiến bắt buộc khi từ chối, áp cho mọi mã trong bảng. */
const CodeDecisionModal: React.FC<{
  title: string;
  rows: { code: string; detail: React.ReactNode }[];
  hint: string;
  onClose: () => void;
  onDecide: (approve: boolean, note: string) => void;
}> = ({ title, rows, hint, onClose, onDecide }) => {
  const [note, setNote] = useState('');
  const [needNote, setNeedNote] = useState(false);
  const noteErr = needNote && !note.trim();
  return (
    <ModalShell
      title={
        <>
          <ClipboardCheck size={16} /> {title}
        </>
      }
      onClose={onClose}
      footer={
        <>
          <Btn onClick={onClose}>Huỷ</Btn>
          <Btn variant="danger" icon={XCircle} onClick={() => (note.trim() ? onDecide(false, note.trim()) : setNeedNote(true))}>
            Từ chối
          </Btn>
          <Btn variant="primary" icon={CheckCircle2} onClick={() => onDecide(true, note.trim())}>
            Duyệt
          </Btn>
        </>
      }
    >
      <table className={`${erp.table} w-full`}>
        <tbody>
          <PagedRows rows={rows} render={(r) => (
            <tr key={r.code}>
              <td className={`${erp.td} ${erp.code} font-bold text-[#1f5fa8] whitespace-nowrap w-[40%]`}>{r.code}</td>
              <td className={erp.td}>{r.detail}</td>
            </tr>
          )} />
        </tbody>
      </table>
      <FormRow label="Ý kiến" required={needNote} error={noteErr ? 'Vui lòng nhập lý do từ chối' : undefined}>
        <textarea
          value={note}
          onChange={(e) => setNote(e.target.value)}
          rows={3}
          placeholder="Ý kiến phê duyệt / lý do từ chối"
          className={`${erp.inputFull} h-auto py-1.5 ${noteErr ? '!border-rose-500' : ''}`}
        />
      </FormRow>
      <p className="text-[11px] text-slate-500">{hint}</p>
    </ModalShell>
  );
};

const dtShort = (iso: string) => `${dmy(iso)} ${new Date(iso).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' })}`;

/** Popup duyệt mã bảo hành (1 dòng). */
const WarrantyDecisionModal: React.FC<{ project: BizProject; onClose: () => void; onDecide: (approve: boolean, note: string) => void }> = ({ project: p, onClose, onDecide }) => {
  const w = p.warranty;
  const code = warrantyCodeOf(p.masterCode);
  return (
    <CodeDecisionModal
      title="Duyệt mã bảo hành"
      rows={[
        {
          code,
          detail: (
            <>
              <span className="block">
                PM bảo hành: <b>{w?.pm || `Mặc định GĐ khối (${p.salesDirector || '—'})`}</b>
              </span>
              {w?.requestedBy && w.requestedAt && <span className="block text-[11.5px] text-slate-500">Yêu cầu bởi {w.requestedBy} lúc {dtShort(w.requestedAt)}</span>}
            </>
          ),
        },
      ]}
      hint={`Duyệt → cấp mã ${code} (Open), tạo dự án & Jira, dự án chuyển "Bảo hành". Từ chối → ô tích về trống, người yêu cầu tích lại được.`}
      onClose={onClose}
      onDecide={onDecide}
    />
  );
};

/** Popup duyệt tất cả mã outsource đang chờ của dự án. */
const OutsourceDecisionModal: React.FC<{ project: BizProject; onClose: () => void; onDecide: (approve: boolean, note: string) => void }> = ({ project: p, onClose, onDecide }) => (
  <CodeDecisionModal
    title="Duyệt mã outsource"
    rows={pendingOutsource(p).map((o) => ({
      code: o.code,
      detail: (
        <>
          <span className="block">{o.content}</span>
          <span className="block text-[11.5px] text-slate-500">
            PM: <b className="text-slate-700">{o.pm || '—'}</b> · Yêu cầu bởi {o.createdBy} lúc {dtShort(o.createdAt)}
          </span>
        </>
      ),
    }))}
    hint="Duyệt / Từ chối áp cho tất cả mã trong bảng. Duyệt → mã có hiệu lực, tạo dự án & Jira. Mã bị từ chối vẫn giữ số."
    onClose={onClose}
    onDecide={onDecide}
  />
);

/** Popup tạo mã outsource: Nội dung thuê ngoài (bắt buộc) + PM phụ trách (trống ⇒ GĐ khối). */
const OutsourceCreateModal: React.FC<{ code: string; pms: string[]; defaultPm?: string; onClose: () => void; onSave: (content: string, pm: string) => void }> = ({
  code,
  pms,
  defaultPm,
  onClose,
  onSave,
}) => {
  const [content, setContent] = useState('');
  const [pm, setPm] = useState(defaultPm || '');
  const [touched, setTouched] = useState(false);
  const err = touched && !content.trim();
  return (
    <ModalShell
      title={
        <>
          <Plus size={16} /> Tạo mã outsource
        </>
      }
      onClose={onClose}
      footer={
        <>
          <Btn onClick={onClose}>Huỷ</Btn>
          <Btn variant="primary" icon={Save} onClick={() => (content.trim() ? onSave(content.trim(), pm) : setTouched(true))}>
            Lưu
          </Btn>
        </>
      }
    >
      <p className="text-[12px] text-slate-500 italic">
        Mã tự sinh theo mã sản xuất: <span className="font-mono font-bold not-italic text-[#1f5fa8]">{code}</span>
      </p>
      <FormRow label="Nội dung thuê ngoài" required error={err ? 'Vui lòng nhập nội dung thuê ngoài' : undefined}>
        <textarea
          autoFocus
          value={content}
          onChange={(e) => setContent(e.target.value)}
          rows={3}
          placeholder="Nội dung công việc thuê ngoài"
          className={`${erp.inputFull} h-auto py-1.5 ${err ? '!border-rose-500' : ''}`}
        />
      </FormRow>
      <FormRow label="PM phụ trách">
        <select value={pm} onChange={(e) => setPm(e.target.value)} className={`${erp.inputFull} h-8`}>
          <option value="">Mặc định: Giám đốc khối</option>
          {pms.map((n) => (
            <option key={n}>{n}</option>
          ))}
        </select>
      </FormRow>
    </ModalShell>
  );
};

/** Popup xác nhận tích "Tạo mã bảo hành" + chọn PM bảo hành (trống ⇒ GĐ khối); tích rồi không bỏ được. */
const WarrantyRequestModal: React.FC<{ code: string; issueNow: boolean; pms: string[]; defaultPm?: string; salesDirector?: string; onClose: () => void; onConfirm: (pm: string) => void }> = ({
  code,
  issueNow,
  pms,
  defaultPm,
  salesDirector,
  onClose,
  onConfirm,
}) => {
  const [pm, setPm] = useState(defaultPm || '');
  return (
    <ModalShell
      title={
        <>
          <Plus size={16} /> {issueNow ? 'Cấp mã bảo hành' : 'Yêu cầu mã bảo hành'}
        </>
      }
      onClose={onClose}
      footer={
        <>
          <Btn onClick={onClose}>Huỷ</Btn>
          <Btn variant="primary" icon={Check} onClick={() => onConfirm(pm)}>
            {issueNow ? 'Cấp mã' : 'Gửi yêu cầu'}
          </Btn>
        </>
      }
    >
      <p className="text-[12.5px] text-slate-700">
        {issueNow ? 'Cấp mã bảo hành' : 'Gửi yêu cầu mã bảo hành'} <span className="font-mono font-bold text-[#1f5fa8]">{code}</span>
        {issueNow ? ' ngay — dự án chuyển "Bảo hành".' : ' — chờ HOD duyệt.'}
      </p>
      <FormRow label="PM bảo hành">
        <select value={pm} onChange={(e) => setPm(e.target.value)} className={`${erp.inputFull} h-8`}>
          <option value="">— Mặc định: GĐ khối —{salesDirector ? ` (${salesDirector})` : ''}</option>
          {[...new Set([...pms, pm].filter(Boolean))].map((n) => (
            <option key={n}>{n}</option>
          ))}
        </select>
      </FormRow>
      <p className="text-[11.5px] italic text-amber-700">
        {issueNow ? 'Mã đã cấp không xoá được. Đổi PM sau ở chế độ Sửa.' : 'Đã tích thì không bỏ tích được; không đổi PM khi đang chờ duyệt — đổi sau khi được cấp mã.'}
      </p>
    </ModalShell>
  );
};

// ==========================================================================
// Danh sách
// ==========================================================================
/** Trạng thái dự án (duyệt mã): chờ duyệt mã dự án, còn mã outsource chờ duyệt hoặc mã bảo hành chờ GĐK duyệt. */
const codeApprovalPending = (p: BizProject) => p.status === 'Chờ duyệt mã' || pendingOutsource(p).length > 0 || p.warranty?.state === 'Chờ HOD duyệt';
const LIST_HEAD = ['TT', 'Mã dự án', 'Tên dự án', 'Tên khách hàng', 'Khối', 'Loại dự án', 'Thời điểm dự kiến ký HĐ', 'Giá trị hợp đồng dự kiến', 'PM Kinh doanh', 'PM sản xuất', 'Trạng thái', 'Trạng thái dự án', 'Hạn lập PAKD', 'Phiên bản PAKD', 'Thao tác'];

const ProjectList: React.FC<{
  projects: BizProject[];
  role: BizRole;
  onRoleChange: (r: BizRole) => void;
  onView: (p: BizProject) => void;
  onCreate: () => void;
  onDecide: (p: BizProject, approve: boolean, note: string) => void;
  onSaveContract: (p: BizProject, c: Omit<BizContract, 'updatedAt' | 'updatedBy'>) => void;
  onRequestClose: (p: BizProject, review: CloseReview) => void;
  onDecideClose: (p: BizProject, approve: boolean, note: string, extra?: CloseExtraInput) => void;
}> = ({ projects, role, onRoleChange, onView, onCreate, onDecide, onSaveContract, onRequestClose, onDecideClose }) => {
  const [q, setQ] = useState('');
  const [division, setDivision] = useState('');
  const [status, setStatus] = useState('');
  /** Lọc "đang chờ tôi duyệt" (link của banner) — chỉ theo phạm vi xem, bỏ các bộ lọc khác. */
  const [pendingMine, setPendingMine] = useState(false);
  useEffect(() => setPendingMine(false), [role]);
  const { targets } = useBusinessProjects();
  const years = useMemo(() => {
    const ys = new Set([String(currentFiscalYear())]);
    projects.forEach((p) => ys.add(projectYear(p)));
    Object.keys(targets).forEach((y) => ys.add(y)); // năm đã có mục tiêu kinh doanh (kể cả chưa có dự án)
    return [...ys].filter(Boolean).sort();
  }, [projects, targets]);
  const [year, setYear] = useState(() => String(currentFiscalYear()));
  const [deciding, setDeciding] = useState<BizProject | null>(null);
  const [contractOf, setContractOf] = useState<BizProject | null>(null);
  const [closingId, setClosingId] = useState<string | null>(null);
  const closing = closingId ? projects.find((p) => p.id === closingId) : undefined;

  // Lọc theo Năm · Khối · Tìm kiếm (dùng chung cho danh sách và số đếm trong các ô lọc).
  const base = useMemo(() => {
    const n = q.trim().toLowerCase();
    return projects.filter(
      (p) =>
        (!year || projectYear(p) === year) &&
        (!division || p.division === division) &&
        (!n || [p.masterCode, p.name, p.customerCode, p.customerName, p.businessPm, p.productionPm].some((v) => (v || '').toLowerCase().includes(n))),
    );
  }, [projects, q, year, division]);
  const byStatus = (p: BizProject) => !status || p.status === status;
  const rows = useMemo(() => (pendingMine ? projects.filter((p) => approvalNeededBy(p, role)) : base.filter(byStatus)), [base, status, pendingMine, projects, role]);

  const rev = rows.reduce((s, p) => s + p.expectedRevenue, 0);
  const contractRev = rows.reduce((s, p) => s + (p.contract?.value ?? (p.contractSigned ? p.expectedRevenue : 0)), 0);
  // Số đếm trong ô lọc: theo các bộ lọc còn lại (để chọn vào là ra đúng số đó).
  const count = (st: BizStatus) => base.filter((p) => p.status === st).length;

  const exportXlsx = () => {
    const data = [
      [...LIST_HEAD.slice(0, -1), 'Giá trị hợp đồng ký', 'Số hợp đồng', 'Ngày ký', 'Ngày hết hạn', 'Tệp', 'Trạng thái'],
      ...rows.map((p, i) => {
        const dl = pakdDeadlineCell(p);
        return [
          i + 1,
          p.masterCode,
          p.name,
          p.customerName,
          p.division,
          p.projectType,
          dmy(p.expectedSignDate || ''),
          p.expectedRevenue,
          p.businessPm,
          p.productionPm,
          bizStatusLabel(p.status) + (showWarrantyPhase(p) ? ' (giai đoạn bảo hành)' : ''),
          codeApprovalPending(p) ? 'Chờ duyệt mã' : 'Đã duyệt',
          [dl.text, dl.sub].filter(Boolean).join(' '),
          pakdVersionText(p),
          p.contractSigned ? (p.contract?.value ?? p.expectedRevenue) : '',
          p.contract?.number || '',
          p.contract?.signDate ? dmy(p.contract.signDate) : p.contractSigned && p.expectedSignDate ? dmy(p.expectedSignDate) : '',
          p.contract?.to ? dmy(p.contract.to) : p.contractSigned && p.endDate ? dmy(p.endDate) : '',
          p.contract?.files?.length ? `${p.contract.files.length} tệp` : '',
          p.contractSigned ? 'Đã ký' : 'Chưa ký',
        ];
      }),
    ];
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(data), 'DuAn');
    XLSX.writeFile(wb, 'du-an-kinh-doanh.xlsx');
  };

  const th = `${erp.th} text-center whitespace-normal leading-tight align-middle`;

  // Dự án đang chờ chính vai trò này phê duyệt (tính trên toàn bộ danh sách, không theo bộ lọc).
  const needApproval = useMemo(() => projects.filter((p) => approvalNeededBy(p, role)), [projects, role]);
  const approvalWhat: Partial<Record<BizRole, string>> = { GĐK: ' (duyệt mã dự án / PAKD / đóng dự án chờ GĐ khối)', CFO: ' (PAKD / đóng dự án chờ Kế toán)', BOD: ' (PAKD / đóng dự án chờ BOD)' };

  return (
    <>
      <ErpTitleBar
        crumbs={CRUMBS}
        title="Sổ theo dõi dự án"
        actions={
          <>
            <RoleSelect role={role} onChange={onRoleChange} />
            {canCreateProject(role) && (
              <Btn variant="primary" icon={Plus} onClick={onCreate} title={role === 'GĐK' ? 'GĐK tạo → mã được cấp ngay' : 'AM / SM tạo → chờ GĐK duyệt mã'}>
                Cấp mã dự án
              </Btn>
            )}
          </>
        }
      />

      {/* AM không xem Sổ theo dõi (D-23) */}
      {role !== 'AM' && <ProjectTracker projects={projects} year={year} division={division} />}

      <Panel
        title="Danh sách dự án"
        icon={Table2}
        noPad
        actions={
          <>
            <label className="flex items-center gap-1.5 text-[12px] text-slate-600">
              Năm
              <select value={year} onChange={(e) => setYear(e.target.value)} className={`${erp.input} h-7 w-52`} title="Năm N = từ tháng 4/N đến hết tháng 3/N+1" data-testid="bp-year">
                <option value="">Tất cả</option>
                {years.map((y) => (
                  <option key={y} value={y}>{y} ({fiscalSpan(y)})</option>
                ))}
              </select>
            </label>
            <label className="flex items-center gap-1.5 text-[12px] text-slate-600">
              Khối
              <select value={division} onChange={(e) => setDivision(e.target.value)} className={`${erp.input} h-7 w-28`}>
                <option value="">Tất cả</option>
                {DIVISIONS.map((d) => (
                  <option key={d}>{d}</option>
                ))}
              </select>
            </label>
            <div className="relative w-60">
              <Search size={13} className="absolute left-2 top-1/2 -translate-y-1/2 text-slate-400" />
              <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Tìm mã, tên dự án, khách hàng, PM..." className={`${erp.inputFull} h-7 pl-7`} />
            </div>
            <select value={status} onChange={(e) => setStatus(e.target.value)} className={`${erp.input} h-7 w-40`}>
              <option value="">Tất cả trạng thái</option>
              {BIZ_STATUSES.map((s) => (
                <option key={s} value={s}>
                  {bizStatusLabel(s)} ({count(s)})
                </option>
              ))}
            </select>
            <Btn icon={FileSpreadsheet} onClick={exportXlsx} className="h-7">
              Xuất Excel
            </Btn>
          </>
        }
        footer={`${rows.length} / ${projects.length} dự án · Đang xem với vai trò ${role} · Bấm vào dòng để xem chi tiết, bấm "Đã ký / Chưa ký" để cập nhật hợp đồng`}
      >
        {(needApproval.length > 0 || pendingMine) && (
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 px-3 py-1.5 bg-rose-50 border-b border-rose-200 text-[12px] text-rose-700">
            <AlertCircle size={14} className="shrink-0" />
            <span>
              Bạn có <b>{needApproval.length}</b> dự án cần phê duyệt
              {approvalWhat[role] || ''}:
            </span>
            {needApproval.map((p) => (
              <button key={p.id} type="button" onClick={() => onView(p)} className="font-semibold underline decoration-dotted underline-offset-2 hover:text-rose-900" title={p.name}>
                {p.masterCode || p.name}
              </button>
            ))}
            <button
              type="button"
              onClick={() => setPendingMine((x) => !x)}
              className="ml-auto h-6 px-2 rounded border border-rose-300 bg-white font-semibold hover:bg-rose-100"
            >
              {pendingMine ? 'Bỏ lọc chờ tôi duyệt' : 'Lọc danh sách'}
            </button>
          </div>
        )}
        <div className="overflow-x-auto">
          <table className={`${erp.table} min-w-[1920px]`}>
            <thead>
              <tr>
                {LIST_HEAD.map((h) => (
                  <th key={h} rowSpan={2} className={`${th} border-t-0 first:border-l-0 ${h === 'Tên dự án' ? 'min-w-[200px]' : h === 'Tên khách hàng' ? 'min-w-[170px]' : ''}`}>
                    {h}
                  </th>
                ))}
                <th colSpan={6} className={`${th} border-t-0 border-r-0 bg-[#f4f7fb]`}>
                  Thông tin hợp đồng đã ký
                </th>
              </tr>
              <tr>
                {['Giá trị hợp đồng ký', 'Số hợp đồng', 'Ngày ký', 'Ngày hết hạn', 'Tệp', 'Trạng thái'].map((h) => (
                  <th key={h} className={`${th} last:border-r-0 whitespace-nowrap px-3 bg-[#f8fafc]`}>
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              <PagedRows rows={rows} render={(p, i) => {
                const dl = pakdDeadlineCell(p);
                const act = rowAction(p, role);
                return (
                  <tr key={p.id} onClick={() => onView(p)} className={`${erp.tr} cursor-pointer`}>
                    <td className={`${erp.td} text-center text-slate-500 border-l-0`}>{i + 1}</td>
                    <td className={`${erp.td} ${erp.code} font-semibold whitespace-nowrap`}>{p.masterCode || <span className="text-slate-400 font-normal font-sans text-[12px]">Chờ cấp mã</span>}</td>
                    <td className={erp.td}>
                      <span className="font-semibold text-slate-800">{p.name}</span> {p.isKey && <KeyBadge />}
                    </td>
                    <td className={erp.td}>{p.customerName}</td>
                    <td className={`${erp.td} text-center`}>{p.division}</td>
                    <td className={`${erp.td} whitespace-nowrap`}>{p.projectType}</td>
                    <td className={`${erp.td} text-center whitespace-nowrap`}>{dmy(p.expectedSignDate || '')}</td>
                    <td className={`${erp.td} ${erp.num}`}>{money(p.expectedRevenue)}</td>
                    <td className={`${erp.td} whitespace-nowrap`}>{p.businessPm || '—'}</td>
                    <td className={`${erp.td} whitespace-nowrap`}>{p.productionPm || '—'}</td>
                    <td className={`${erp.td} whitespace-nowrap`}>
                      <ProjectStatus project={p} />
                      <CloseTag project={p} />
                    </td>
                    <td className={`${erp.td} whitespace-nowrap`}>
                      {codeApprovalPending(p) ? <Tag cls="bg-amber-50 text-amber-700 border-amber-300">Chờ duyệt mã</Tag> : <span className="text-slate-700">Đã duyệt</span>}
                    </td>
                    <td className={`${erp.td} whitespace-nowrap leading-tight ${dl.cls || ''}`}>
                      {dl.text}
                      {dl.sub && <span className="block text-[11px] text-slate-500 font-normal">{dl.sub}</span>}
                    </td>
                    <td className={`${erp.td} whitespace-nowrap ${latestPakd(p)?.state === 'Từ chối' ? 'text-rose-600' : ''}`}>{pakdVersionText(p)}</td>
                    <td className={`${erp.td} text-center whitespace-nowrap`}>
                      {act && (
                        <button
                          type="button"
                          disabled={!!act.locked}
                          title={act.locked}
                          onClick={(e) => {
                            e.stopPropagation();
                            act.kind === 'decide' ? setDeciding(p) : onView(p);
                          }}
                          className={`text-[12px] underline underline-offset-2 ${act.locked ? 'text-slate-400 cursor-not-allowed' : act.kind === 'decide' ? 'text-rose-600 font-bold cursor-pointer' : 'text-[#1f5fa8] hover:text-[#184c88] cursor-pointer'}`}
                        >
                          {act.label}
                        </button>
                      )}
                      {(() => {
                        const ca = closeAction(p, role);
                        return (
                          ca && (
                            <button
                              type="button"
                              disabled={!!ca.locked}
                              title={ca.locked || ca.tip}
                              onClick={(e) => {
                                e.stopPropagation();
                                setClosingId(p.id);
                              }}
                              data-testid={`close-${p.masterCode}`}
                              className={`block mx-auto mt-0.5 text-[12px] underline underline-offset-2 ${ca.locked ? 'text-slate-400 cursor-not-allowed' : ca.strong ? 'text-rose-600 font-bold cursor-pointer' : 'text-[#1f5fa8] hover:text-[#184c88] cursor-pointer'}`}
                            >
                              {ca.label}
                            </button>
                          )
                        );
                      })()}
                    </td>
                    <td className={`${erp.td} ${erp.num} whitespace-nowrap font-medium ${p.contractSigned ? 'text-slate-800' : 'text-slate-400'}`}>
                      {p.contractSigned ? money(p.contract?.value ?? p.expectedRevenue) : '—'}
                    </td>
                    <td className={`${erp.td} whitespace-nowrap font-mono text-[12px] text-slate-700`}>
                      {p.contract?.number || (p.contractSigned ? '—' : '')}
                      {p.contract?.jointVenture && (
                        <span className="block mt-0.5">
                          <JvTag c={p.contract} />
                        </span>
                      )}
                    </td>
                    <td className={`${erp.td} text-center whitespace-nowrap text-slate-600`}>
                      {p.contract?.signDate ? dmy(p.contract.signDate) : p.contractSigned && p.expectedSignDate ? dmy(p.expectedSignDate) : (p.contractSigned ? '—' : '')}
                    </td>
                    <td className={`${erp.td} text-center whitespace-nowrap text-slate-600`}>
                      {p.contract?.to ? dmy(p.contract.to) : p.contractSigned && p.endDate ? dmy(p.endDate) : (p.contractSigned ? '—' : '')}
                    </td>
                    <td className={`${erp.td} text-center whitespace-nowrap`}>
                      {p.contract?.files && p.contract.files.length > 0 ? (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setContractOf(p);
                          }}
                          className="inline-flex items-center gap-1 text-[11px] text-[#1f5fa8] hover:text-[#184c88] hover:underline"
                          title={p.contract.files.map((f) => f.name).join(', ')}
                        >
                          <Paperclip size={12} className="shrink-0 text-slate-500" />
                          <span>{p.contract.files.length} tệp</span>
                        </button>
                      ) : (
                        <span className="text-slate-300">—</span>
                      )}
                    </td>
                    <td className={`${erp.td} text-center whitespace-nowrap border-r-0`}>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setContractOf(p);
                        }}
                        className={`text-[12px] underline underline-offset-2 cursor-pointer font-medium ${
                          p.contractSigned ? 'text-emerald-700 hover:text-emerald-800' : 'text-[#1f5fa8] hover:text-[#184c88]'
                        }`}
                      >
                        {p.contractSigned ? 'Đã ký' : 'Chưa ký'}
                      </button>
                    </td>
                  </tr>
                );
              }} />
              {!rows.length && (
                <tr>
                  <td colSpan={20} className={`${erp.td} text-center text-slate-400 py-6`}>
                    Không có dự án phù hợp.
                  </td>
                </tr>
              )}
            </tbody>
            {rows.length > 0 && (
              <tfoot>
                <tr className={erp.totalRow}>
                  <td className={`${erp.td} border-l-0`} colSpan={7}>
                    Tổng cộng ({rows.length} dự án)
                  </td>
                  <td className={`${erp.td} ${erp.num}`}>{money(rev)}</td>
                  <td className={`${erp.td}`} colSpan={6} />
                  <td className={`${erp.td} ${erp.num}`}>{money(contractRev)}</td>
                  <td className={`${erp.td} border-r-0`} colSpan={5} />
                </tr>
              </tfoot>
            )}
          </table>
        </div>
      </Panel>

      <AnimatePresence>
        {deciding && (
          <PakdDecisionModal
            key="decide"
            project={deciding}
            role={role}
            onClose={() => setDeciding(null)}
            onDecide={(approve, note) => {
              onDecide(deciding, approve, note);
              setDeciding(null);
            }}
          />
        )}
        {closing && closeModeOf(closing, role) && (
          <ProjectCloseModal
            key="close"
            project={closing}
            role={role}
            mode={closeModeOf(closing, role)!}
            onClose={() => setClosingId(null)}
            onRequest={(review) => {
              onRequestClose(closing, review);
              setClosingId(null);
            }}
            onDecide={(approve, note, extra) => {
              onDecideClose(closing, approve, note, extra);
              setClosingId(null);
            }}
          />
        )}
        {contractOf && (
          <ContractModal
            key={`contract-${contractOf.id}`}
            project={contractOf}
            {...contractAccess(role)}
            onClose={() => setContractOf(null)}
            onSave={(c) => {
              onSaveContract(contractOf, c);
              setContractOf(null);
            }}
          />
        )}
      </AnimatePresence>
    </>
  );
};

// Quy trình & phê duyệt PAKD (màn chi tiết): thanh thao tác StepActionBar ngay dưới thẻ Mã dự án.

// ==========================================================================
// Giai đoạn KH01 → KH05 — stepper ngang
// ==========================================================================
const PhaseStepper: React.FC<{ phases: BizPhase[]; current: string }> = ({ phases, current }) => {
  const curIdx = Math.max(0, phases.findIndex((p) => p.code === current));
  const [sel, setSel] = useState(curIdx);
  const ph = phases[sel] || phases[curIdx];

  return (
    <Panel
      title="Thông tin các giai đoạn (KH01 → KH05)"
      icon={Flag}
      actions={
        <span className="text-[12px] text-slate-600">
          Giai đoạn hiện tại:{' '}
          <strong className="text-[#1f5fa8]">
            {phases[curIdx]?.code} — {phases[curIdx]?.name}
          </strong>
        </span>
      }
    >
      <div className="overflow-x-auto pb-1">
        <ol className="grid min-w-[760px]" style={{ gridTemplateColumns: `repeat(${phases.length}, minmax(0, 1fr))` }}>
          {phases.map((p, i) => {
            const state = i < curIdx ? 'done' : i === curIdx ? 'current' : 'todo';
            return (
              <li key={p.code} className="flex flex-col items-center">
                <div className="relative w-full h-7 flex items-center justify-center">
                  {i > 0 && <span className={`absolute left-0 right-1/2 top-1/2 -translate-y-1/2 h-[2px] ${i <= curIdx ? 'bg-emerald-600' : 'bg-slate-300'}`} />}
                  {i < phases.length - 1 && <span className={`absolute left-1/2 right-0 top-1/2 -translate-y-1/2 h-[2px] ${i < curIdx ? 'bg-emerald-600' : 'bg-slate-300'}`} />}
                  <span
                    className={`relative z-10 w-6 h-6 rounded-full flex items-center justify-center ${
                      state === 'done' ? 'bg-emerald-600 text-white' : state === 'current' ? 'bg-white border-[3px] border-[#1f5fa8] ring-4 ring-[#1f5fa8]/15' : 'bg-white border-2 border-slate-300'
                    }`}
                  >
                    {state === 'done' && <Check size={13} strokeWidth={3} />}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setSel(i)}
                  className={`mt-2 mx-1 w-[calc(100%-8px)] text-left rounded-[3px] border px-3 py-2 cursor-pointer ${
                    state === 'current' ? 'border-[#1f5fa8] bg-[#eaf2fc]' : 'border-slate-300 bg-white hover:bg-slate-50'
                  } ${sel === i ? 'outline outline-2 outline-offset-1 outline-[#1f5fa8]/40' : ''}`}
                >
                  <p className={`text-[11px] font-bold ${state === 'todo' ? 'text-slate-400' : state === 'current' ? 'text-[#1f5fa8]' : 'text-emerald-700'}`}>{p.code}</p>
                  <p className="text-[13px] font-semibold text-slate-800 truncate" title={p.name}>
                    {p.name}
                  </p>
                </button>
              </li>
            );
          })}
        </ol>
      </div>

      {ph && (
        <table className={`${erp.table} mt-3`}>
          <thead>
            <tr>
              {['Giai đoạn', 'Bắt đầu', 'Kết thúc', 'Mục tiêu', 'Đầu ra'].map((h) => (
                <th key={h} className={`${erp.th} text-left`}>
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            <tr>
              <td className={`${erp.td} font-semibold whitespace-nowrap`}>
                {ph.code} — {ph.name}
              </td>
              <td className={`${erp.td} whitespace-nowrap`}>{dmy(ph.start)}</td>
              <td className={`${erp.td} whitespace-nowrap`}>{dmy(ph.end)}</td>
              <td className={erp.td}>{ph.objective || '—'}</td>
              <td className={erp.td}>{ph.output || '—'}</td>
            </tr>
          </tbody>
        </table>
      )}
    </Panel>
  );
};

// ==========================================================================
// Số liệu dự án theo tháng — Kế hoạch / Thực tế (import Excel) — ĐVT VNĐ
// ==========================================================================
// Dòng hiển thị: "Chi" = SX + KD (+ Chi phí chung ở tab Thực tế), kèm các dòng con. `drill`: ở tab Thực tế, bấm con số → xem dòng sổ kế toán.
type FinRow = {
  label: Record<FinKind, string>;
  get: (r: BizMonthRow) => number;
  labelCls: string;
  sub?: boolean;
  drill?: Pick<LedgerDrill, 'kind' | 'part'>;
  /** Chỉ hiện ở 1 tab (vd Chi phí chung chỉ có ở Thực tế). */
  only?: FinKind;
};
const FIN_ROWS: FinRow[] = [
  { label: { plan: 'Doanh thu dự kiến', actual: 'Doanh thu thực tế' }, get: (r) => r.revenue, labelCls: 'text-emerald-800', drill: { kind: 'revenue' } },
  { label: { plan: 'Thu dự kiến', actual: 'Thu thực tế' }, get: (r) => r.cashIn, labelCls: 'text-emerald-800', drill: { kind: 'cashIn' } },
  { label: { plan: 'Chi dự kiến', actual: 'Chi thực tế' }, get: (r) => totalCost(r), labelCls: 'text-rose-800', drill: { kind: 'cost' } },
  { label: { plan: 'Chi cho dự án sản xuất (SX)', actual: 'Chi cho dự án sản xuất (SX)' }, get: (r) => r.costSx, labelCls: 'text-rose-700', sub: true, drill: { kind: 'cost', part: 'sx' } },
  { label: { plan: 'Chi cho dự án kinh doanh (KD)', actual: 'Chi cho dự án kinh doanh (KD)' }, get: (r) => r.costKd, labelCls: 'text-rose-700', sub: true, drill: { kind: 'cost', part: 'kd' } },
  { label: { plan: 'CP quản lý phân bổ từ tập đoàn', actual: 'CP quản lý phân bổ từ tập đoàn' }, get: (r) => r.costMgmt || 0, labelCls: 'text-rose-700', sub: true, drill: { kind: 'cost', part: 'mgmt' }, only: 'actual' },
  { label: { plan: 'Chi phí chung', actual: 'Chi phí chung' }, get: (r) => r.costAlloc || 0, labelCls: 'text-rose-700', sub: true, drill: { kind: 'cost', part: 'alloc' }, only: 'actual' },
  { label: { plan: 'Khối lượng công việc (SP)', actual: 'Khối lượng công việc (SP)' }, get: (r) => r.workload, labelCls: 'text-indigo-800' },
];

/** Con số trong bảng; có onClick thì bấm được để xem chi tiết sổ kế toán. */
const DrillNum: React.FC<{ value: number; onClick?: (v: number) => void }> = ({ value, onClick }) =>
  onClick && value ? (
    <button type="button" onClick={() => onClick(value)} className={`font-[inherit] ${drillCls}`} title="Xem chi tiết sổ kế toán">
      {num(value)}
    </button>
  ) : (
    <>{num(value)}</>
  );

const KIND_TEXT: Record<FinKind, { tab: string; importBtn: string; empty: string }> = {
  plan: { tab: 'Kế hoạch', importBtn: 'Import kế hoạch', empty: 'Dự án chưa có kế hoạch theo tháng' },
  actual: { tab: 'Thực tế (kế toán)', importBtn: 'Import thực tế', empty: 'Kế toán chưa import số thực tế' },
};

const FinanceSection: React.FC<{
  project: BizProject;
  onImport: (kind: FinKind, rows: BizMonthRow[], fileName: string, summary: string) => void;
  /** Tăng lên mỗi lần bấm "Lập PAKD" ở ngăn quy trình → mở import kế hoạch. */
  importRequest?: number;
}> = ({ project: p, onImport, importRequest }) => {
  const [kind, setKind] = useState<FinKind>('plan');
  const [showImport, setShowImport] = useState(false);
  useEffect(() => {
    if (!importRequest) return;
    setKind('plan');
    setShowImport(true);
  }, [importRequest]);
  const [drill, setDrill] = useState<LedgerDrill | null>(null);
  // Thực tế: CP quản lý = CP quản lý phân bổ từ tập đoàn (số MM import × định mức tháng, đến tháng chốt số) — thay sổ Chi phí quản lý, khớp Báo cáo hiệu quả dự án
  const { projects: all } = useBusinessProjects();
  const fin = useFinCost();
  const groupCut = useMemo(() => latestActualMonth(all), [all]);
  const actualG = useMemo(() => {
    const byMonth = new Map<string, BizMonthRow>(p.actual.map((r) => [r.month, { ...r, costMgmt: 0 }]));
    groupMgmtMonths(fin)
      .filter((m) => m <= groupCut)
      .forEach((m) => {
        const v = groupMgmtCostOf(fin, p, m) ?? 0;
        if (!v) return;
        const r: BizMonthRow = byMonth.get(m) || { month: m, revenue: 0, cashIn: 0, costSx: 0, costKd: 0, workload: 0 };
        byMonth.set(m, { ...r, costMgmt: v });
      });
    return [...byMonth.values()].sort((a, b) => a.month.localeCompare(b.month));
  }, [p, fin, groupCut]);
  const pg = useMemo(() => ({ ...p, actual: actualG }), [p, actualG]);
  const data = kind === 'actual' ? actualG : p.plan;
  const info = kind === 'plan' ? p.planImport : p.actualImport;
  const text = KIND_TEXT[kind];
  const years = useMemo(() => Array.from(new Set(data.map((r) => r.month.slice(0, 4)))).sort(), [data]);
  const [year, setYear] = useState<string>('all');
  const allYears = year === 'all' || !years.includes(year);
  const rows = allYears ? data : data.filter((r) => r.month.startsWith(year));
  const totalLabel = allYears ? (kind === 'plan' ? 'Cả dự án' : 'Luỹ kế') : `Năm ${year}`;
  const cutoff = latestActualMonth([p]);

  const canDrill = (fr: FinRow) => kind === 'actual' && !!fr.drill;
  const openDrill = (fr: FinRow, from: string, to: string, expected: number) =>
    setDrill({ ...fr.drill!, projects: [pg], from, to, title: `${p.masterCode} — ${p.name}`, expected });

  const reconcile = [
    { label: 'Doanh thu dự kiến', plan: sumRows(p.plan, 'revenue'), info: p.expectedRevenue, infoLabel: 'Doanh thu dự kiến' },
    { label: 'Chi dự kiến - SX', plan: sumRows(p.plan, 'costSx'), info: p.plannedProductionCost, infoLabel: 'Chi phí sản xuất KH' },
    { label: 'Chi dự kiến - KD', plan: sumRows(p.plan, 'costKd'), info: p.plannedBusinessCost, infoLabel: 'Chi phí kinh doanh KH' },
  ];

  return (
    <Panel
      title="Số liệu dự án theo tháng"
      icon={Table2}
      noPad
      actions={
        data.length > 0 && (
          <Btn variant="primary" icon={FileUp} onClick={() => setShowImport(true)} className="h-7">
            {text.importBtn}
          </Btn>
        )
      }
      footer={
        <>
          ĐVT: VNĐ · KLCV: SP
          {kind === 'actual' && cutoff && <> · Chốt số đến {fmtMonth(cutoff)}</>}
          {info && (
            <>
              {' '}
              · Import từ <strong className="text-slate-600">{info.fileName}</strong> bởi {info.by} lúc {dt(info.at)}
            </>
          )}
          {kind === 'actual' && data.length > 0 && <> · Bấm vào con số Doanh thu / Thu / Chi thực tế để xem chi tiết sổ kế toán</>}
        </>
      }
    >
      <div className="pt-2 bg-[#f3f6fa]">
        <FolderTabs
          tabs={(['plan', 'actual'] as const).map((k) => ({ key: k, label: `${KIND_TEXT[k].tab} (${p[k].length} tháng)` }))}
          value={kind}
          onChange={setKind}
        />
      </div>

      {data.length === 0 ? (
        <div className="m-3 flex flex-col items-center justify-center text-center py-10 border border-dashed border-slate-300 rounded-[4px] bg-slate-50">
          <FileUp size={26} className="text-slate-400 mb-2" />
          <p className="text-[13px] font-semibold text-slate-700">{text.empty}</p>
          <p className="text-[12px] text-slate-500 mt-1 max-w-md">
            Import file Excel, tháng nằm ngang từ {fmtMonth(p.startDate.slice(0, 7))} → {fmtMonth(p.endDate.slice(0, 7))}; chỉ tiêu nằm dọc:{' '}
            {FIN_METRICS[kind].map((m) => m.label).join(', ')}.
          </p>
          <Btn variant="primary" icon={FileUp} onClick={() => setShowImport(true)} className="mt-3">
            {text.importBtn}
          </Btn>
        </div>
      ) : (
        <div className="p-3 space-y-3">
          {kind === 'plan' && (
            <table className={erp.table}>
              <thead>
                <tr>
                  <th className={`${erp.th} text-left`}>Đối chiếu với thông tin dự án</th>
                  <th className={`${erp.th} text-right`}>Tổng kế hoạch tháng</th>
                  <th className={`${erp.th} text-right`}>Thông tin dự án</th>
                  <th className={`${erp.th} text-right`}>Chênh lệch</th>
                  <th className={`${erp.th} text-center`}>Kết quả</th>
                </tr>
              </thead>
              <tbody>
                <PagedRows rows={reconcile} render={(r) => {
                  const diff = Math.round(r.plan - r.info);
                  return (
                    <tr key={r.label} className={erp.tr}>
                      <td className={erp.td}>
                        {r.label} <span className="text-slate-400">↔ {r.infoLabel}</span>
                      </td>
                      <td className={`${erp.td} ${erp.num}`}>{money(r.plan)}</td>
                      <td className={`${erp.td} ${erp.num}`}>{money(r.info)}</td>
                      <td className={`${erp.td} ${erp.num} ${diff ? 'text-amber-700 font-semibold' : 'text-slate-400'}`}>
                        {diff ? `${diff > 0 ? '+' : ''}${money(diff)}` : '0'}
                      </td>
                      <td className={`${erp.td} text-center`}>
                        {diff ? <Tag cls="bg-amber-50 text-amber-700 border-amber-300">Lệch</Tag> : <Tag cls="bg-emerald-50 text-emerald-700 border-emerald-300">Khớp</Tag>}
                      </td>
                    </tr>
                  );
                }} />
              </tbody>
            </table>
          )}

          {years.length > 1 && (
            <div className="flex items-center gap-2 text-[12px] text-slate-600">
              <span>Năm:</span>
              <Segmented
                options={[{ key: 'all', label: `Tất cả (${data.length} tháng)` }, ...years.map((y) => ({ key: y, label: y }))]}
                value={allYears ? 'all' : year}
                onChange={setYear}
              />
            </div>
          )}

          <div className="overflow-x-auto border border-slate-300">
            <table className={`${erp.table} [&_td]:border-slate-200`}>
              <thead>
                <tr>
                  <th className={`${erp.th} sticky left-0 z-20 text-left min-w-[240px] border-t-0 border-l-0`}>Chỉ tiêu</th>
                  <th className={`${erp.th} sticky left-[240px] z-20 text-right min-w-[160px] bg-[#dfe6f0] border-t-0`}>{totalLabel}</th>
                  {rows.map((r) => (
                    <th key={r.month} className={`${erp.th} text-right min-w-[130px] border-t-0 last:border-r-0`}>
                      T{+r.month.slice(5, 7)}/{r.month.slice(0, 4)}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {FIN_ROWS.filter((fr) => !fr.only || fr.only === kind).map((fr) => (
                  <tr key={fr.label.plan} className={erp.tr}>
                    <td className={`${erp.td} sticky left-0 z-10 bg-white border-l-0 ${fr.sub ? 'pl-7 text-[12px]' : 'font-semibold'} ${fr.labelCls}`}>
                      {fr.sub && <span className="text-slate-300 mr-1.5">└</span>}
                      {fr.label[kind]}
                    </td>
                    <td className={`${erp.td} ${erp.num} sticky left-[240px] z-10 bg-[#f6f8fb] ${fr.sub ? 'text-[12px]' : 'font-bold'}`}>
                      <DrillNum
                        value={rows.reduce((s, r) => s + fr.get(r), 0)}
                        onClick={canDrill(fr) ? (v) => openDrill(fr, rows[0].month, rows[rows.length - 1].month, v) : undefined}
                      />
                    </td>
                    {rows.map((r) => (
                      <td key={r.month} className={`${erp.td} ${erp.num} last:border-r-0 ${fr.sub ? 'text-[12px] text-slate-500' : ''}`}>
                        <DrillNum value={fr.get(r)} onClick={canDrill(fr) ? (v) => openDrill(fr, r.month, r.month, v) : undefined} />
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <AnimatePresence>
        {showImport && (
          <BizMonthlyImportModal
            key="monthly-import"
            kind={kind}
            project={p}
            onClose={() => setShowImport(false)}
            onApply={(rows, fileName, summary) => {
              onImport(kind, rows, fileName, summary);
              setShowImport(false);
              setYear('all');
            }}
          />
        )}
        {drill && <LedgerDetailModal key="ledger-detail" {...drill} mgmtFromGroup onClose={() => setDrill(null)} />}
      </AnimatePresence>
    </Panel>
  );
};

/**
 * Thẻ "Mã dự án" gọn: bên trái Mã dự án (mã tổng, không gắn PM) · bên phải từng dòng
 * MÃ KINH DOANH · MÃ SẢN XUẤT · MÃ BẢO HÀNH · MÃ OUTSOURCE (tối đa MAX_OUTSOURCE) kèm PM phụ trách.
 */
type CodeLine = { label: string; code: React.ReactNode; pm: React.ReactNode; extra?: React.ReactNode };
const CodeCard: React.FC<{ master: React.ReactNode; lines: CodeLine[]; actions?: React.ReactNode; note?: React.ReactNode; header?: React.ReactNode }> = ({ master, lines, actions, note, header }) => (
  <section className="bg-white border border-[#bcd3f0] rounded-[6px] px-4 py-3 flex flex-wrap items-stretch gap-x-5 gap-y-3">
    <div className="flex flex-col justify-center min-w-[170px] pr-5 border-r border-slate-200">
      <p className="text-[11.5px] font-bold uppercase tracking-wide text-slate-500">Mã dự án</p>
      <div className="text-[24px] font-bold font-mono text-[#1f5fa8] leading-tight">{master}</div>
    </div>
    <div className="flex-1 min-w-[320px] flex flex-col justify-center gap-1.5">
      {header}
      {lines.map((l) => (
        <div key={l.label} className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[13px] min-h-[30px]">
          <span className="w-[132px] shrink-0 text-[11.5px] font-bold uppercase tracking-wide text-slate-600">{l.label}</span>
          <span className="min-w-[110px] font-mono font-bold text-[#1f5fa8]">{l.code}</span>
          <span className="flex items-center gap-1.5 text-slate-600 min-w-0">{l.pm}</span>
          {l.extra}
        </div>
      ))}
      {actions && <div className="pt-0.5">{actions}</div>}
      {note && <p className="text-[12px] text-slate-400 italic">{note}</p>}
    </div>
  </section>
);
const PmText: React.FC<{ name?: string }> = ({ name }) => (
  <span>
    (PM: <b className="font-semibold text-slate-800">{name || '—'}</b>)
  </span>
);
const AutoCode = () => <span className="font-sans font-normal italic text-slate-400 text-[12.5px]">Tự sinh sau khi GĐK duyệt</span>;

/**
 * Ô "Mã bảo hành" ở khung Mã dự án — chỉ tạo khi dự án Đóng. Tích (SM / Kế toán ⇒ chờ HOD duyệt; GĐK ⇒ cấp ngay);
 * đã tích thì khoá, không bỏ tích; mã đã cấp không xoá. GĐK duyệt bằng nút trên thanh tiêu đề.
 */
const WarrantyCell: React.FC<{ project: BizProject; role: BizRole; actor: string; onFlash?: (msg: string) => void }> = ({ project: p, role, actor, onFlash }) => {
  const { projects, requestWarranty } = useBusinessProjects();
  const [asking, setAsking] = useState(false);
  // Danh sách người có vai PM (PM KD / SX / bảo hành / outsource).
  const pms = useMemo(() => peopleOf(projects, (x) => [x.businessPm, x.productionPm, x.warranty?.pm, ...(x.outsourceCodes || []).map((o) => o.pm)]), [projects]);
  const w = p.warranty;
  const issued = w?.state === 'Đã cấp mã';
  const pending = w?.state === 'Chờ HOD duyệt';
  const code = warrantyCodeOf(p.masterCode);
  const hint = (t: string) => <span className="text-slate-400 italic text-[12.5px]">{t}</span>;
  if (!p.masterCode) return hint('Tạo sau khi được cấp mã');
  if (!issued && !pending && !canRequestWarranty(p)) return hint('Chỉ tạo sau khi dự án Đóng');
  const canTick = canManageSubCodes(role) && !issued && !pending;
  const gdk = role === 'GĐK';
  const confirm = (pm: string) => {
    const done = requestWarranty(p.id, actor, gdk, pm);
    setAsking(false);
    onFlash?.(done ? `Đã cấp mã bảo hành ${done} — dự án chuyển "Bảo hành"` : `Đã gửi yêu cầu mã bảo hành ${code} — Chờ HOD duyệt`);
  };
  const tip = issued ? 'Mã bảo hành đã cấp — không xoá được' : pending ? 'Đã gửi yêu cầu — không bỏ tích được' : canTick ? undefined : 'Chỉ SM / GĐK / Kế toán được tạo mã bảo hành';
  return (
    <span className="flex flex-col gap-1 py-0.5">
      <span className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
        <label className={`inline-flex items-center gap-1.5 text-[12.5px] font-semibold text-slate-700 ${canTick ? 'cursor-pointer' : 'cursor-not-allowed'} ${!canTick && !issued && !pending ? 'opacity-60' : ''}`} title={tip}>
          <input type="checkbox" checked={issued || pending} disabled={!canTick} onChange={() => !issued && !pending && setAsking(true)} className="h-3.5 w-3.5 accent-[#1f5fa8]" />
          Tạo mã bảo hành
        </label>
        {/* Trạng thái mã + Jira hiện ở cột trạng thái (CodeGrid). */}
        {issued && <span className="font-mono font-bold text-[#1f5fa8]">{w!.code}</span>}
        {pending && <Tag cls="bg-amber-50 text-amber-700 border-amber-300">Chờ HOD duyệt</Tag>}
      </span>
      {w?.state === 'Từ chối' && <span className="text-[11.5px] text-rose-600">Yêu cầu trước bị từ chối{w.rejectReason ? `: ${w.rejectReason}` : ''} — tích lại để gửi yêu cầu mới.</span>}
      {!issued && <span className="text-[11.5px] italic text-slate-400">Cấp mã ⇒ tạo dự án & Jira (Open), dự án chuyển "Bảo hành"</span>}
      <AnimatePresence>
        {asking && (
          <WarrantyRequestModal
            key="warranty-request"
            code={code}
            issueNow={gdk}
            pms={pms}
            defaultPm={w?.state === 'Từ chối' ? w.pm : ''}
            salesDirector={p.salesDirector}
            onClose={() => setAsking(false)}
            onConfirm={confirm}
          />
        )}
      </AnimatePresence>
    </span>
  );
};

/** Nhãn trạng thái Jira của mã có hiệu lực. */
const JiraTag: React.FC<{ state: JiraState }> = ({ state }) => (
  <Tag cls={state === 'Đã tạo' ? 'bg-emerald-50 text-emerald-700 border-emerald-300' : 'bg-slate-100 text-slate-500 border-slate-300'}>Jira: {state}</Tag>
);

/** 1 dòng của khung "Mã dự án": Mã | Khối | trạng thái | thông tin bên phải (Tên dự án, PM). */
type CodeCells = { code: React.ReactNode; div?: React.ReactNode; tags?: React.ReactNode };
type CodeRow = CodeCells & { label: string; right?: InfoItem };
/** Bảng khung "Mã dự án" — cùng kiểu InfoGrid, thêm cột Khối riêng cho từng mã. Màn hẹp: Khối thành 1 dòng ngay dưới mã. */
const CodeGrid: React.FC<{ rows: CodeRow[]; divWidth: string }> = ({ rows, divWidth }) => {
  const lab = 'bg-[#f3f6fa] border-b border-r border-slate-200 px-3 py-2 flex items-center text-[13px] font-medium text-slate-600 whitespace-nowrap';
  const val = 'border-b border-slate-200 px-3 py-1.5 flex flex-col justify-center min-h-[44px] text-[13px] text-slate-800 min-w-0';
  const show = (v: React.ReactNode) => (v === '' || v === null || v === undefined ? <span className="text-slate-400">—</span> : v);
  const hasTags = rows.some((x) => x.tags);
  return (
    <div
      className={`grid grid-cols-[136px_minmax(0,1fr)] ${hasTags ? 'xl:grid-cols-[136px_minmax(150px,1fr)_var(--dw)_auto_136px_minmax(0,1.2fr)]' : 'xl:grid-cols-[136px_minmax(150px,1fr)_var(--dw)_136px_minmax(0,1.2fr)]'} -mb-px`}
      style={{ '--dw': divWidth } as React.CSSProperties}
      data-testid="code-grid"
    >
      {rows.map((x, i) => (
        <React.Fragment key={i}>
          <div className={lab}>{x.label}</div>
          <div className={val}>
            <span className="flex flex-wrap items-center gap-x-3 gap-y-1 w-full">
              <span className="min-w-0">{x.code}</span>
              {x.tags && <span className="xl:hidden flex flex-wrap items-center gap-1.5">{x.tags}</span>}
            </span>
          </div>
          {/* Màn rộng: không có ô chữ "Khối"; màn hẹp các ô xếp dọc nên giữ nhãn. */}
          <div className={`${lab} xl:hidden`}>Khối</div>
          <div className={`${val} xl:border-x`} data-testid="code-div" title="Khối">
            {show(x.div)}
          </div>
          {hasTags && (
            <div className={`${val} hidden xl:flex`}>
              <span className="flex items-center justify-end gap-1.5 whitespace-nowrap">{x.tags}</span>
            </div>
          )}
          <div className={`${lab} ${hasTags ? 'xl:border-l' : ''} ${x.right ? '' : 'hidden xl:flex'}`}>{x.right && <span>{x.right.label}</span>}</div>
          <div className={`${val} ${x.right ? '' : 'hidden xl:flex'}`}>{x.right && show(x.right.value)}</div>
        </React.Fragment>
      ))}
    </div>
  );
};

const CodeTable: React.FC<{ project: BizProject; actor: string; role: BizRole; onFlash?: (msg: string) => void }> = ({ project: p, actor, role, onFlash }) => {
  const { projects, addOutsourceCode, removeOutsourceCode, setCodeDivision } = useBusinessProjects();
  const [creating, setCreating] = useState(false);
  const canSetDiv = canSetExecDivision(role);
  /**
   * Cột Khối (xem): khối thực hiện của mã, khác khối dự án thì tô tím. `key` = mã, hoặc ".1" / ".2" khi chưa cấp mã.
   * AM / Quản trị chọn khối ngay tại đây, lưu luôn (mã Closed hoặc chưa cấp mã ⇒ chỉ xem).
   */
  const divText = (key: string) => {
    const d = execDivisionOf(p, key);
    const cross = d !== p.division;
    const locked = !key.startsWith('.') && codeRecordStatus(p, key) === 'Closed';
    const tip = `Khối thực hiện ${d} — HOD ${hodOfDivision(d)} duyệt onsite / OT / timesheet của mã này${cross ? `; HOD ${hodOfDivision(p.division)} (khối dự án ${p.division}) chỉ xem` : ''}${locked ? '. Mã đã Closed — không đổi khối' : canSetDiv ? '' : '. Người lập PAKD (AM) hoặc Quản trị được đổi'}`;
    if (canSetDiv && !locked && !key.startsWith('.'))
      return (
        <select
          value={d}
          title={tip}
          aria-label="Khối"
          onChange={(e) => {
            const to = e.target.value;
            setCodeDivision(p.id, key, to, actor);
            onFlash?.(`Đã đổi khối thực hiện mã ${key} sang ${to} — đơn chờ duyệt chuyển sang HOD ${hodOfDivision(to)}`);
          }}
          className={`${erp.inputFull} h-7 ${cross ? '!text-violet-700 font-semibold' : ''}`}
          data-testid={`exec-div-${key}`}
        >
          {DIVISIONS.map((x) => (
            <option key={x} value={x}>
              {x}
              {x === p.division ? ' (khối dự án)' : ''}
            </option>
          ))}
        </select>
      );
    return (
      <span className="cursor-help" title={tip}>
        {cross ? <Tag cls="bg-violet-50 text-violet-700 border-violet-300">{d}</Tag> : <span className="font-semibold text-slate-700">{d || '—'}</span>}
      </span>
    );
  };
  const outs = liveOutsource(p);
  const pms = useMemo(
    () => peopleOf(projects, (x) => [x.businessPm, x.productionPm, x.salesDirector, x.warranty?.pm, ...(x.outsourceCodes || []).map((o) => o.pm)]),
    [projects],
  );
  const canManage = canManageSubCodes(role);
  const nextCode = nextOutsourceCode(p);
  const canAdd = !!nextCode && canManage;
  const w = p.warranty;
  const issued = p.status !== 'Chờ duyệt mã';
  const closed = mainCodesClosed(p);
  const auto = <span className="text-slate-400 italic text-[12.5px]">Tự sinh sau khi GĐK duyệt</span>;
  const mono = (c: string, title?: string) => (
    <span className={`font-mono font-bold text-[#1f5fa8] ${title ? 'cursor-help' : ''}`} title={title}>
      {c}
    </span>
  );
  const code = (c: string, pendingKey: string): CodeCells => ({
    code: c ? mono(c) : auto,
    div: divText(c || pendingKey),
    tags:
        c && issued ? (
          <>
            <RecordTag status={codeRecordStatus(p, c)} code={c} />
            <JiraTag state={jiraOf(p, c)} />
          </>
        ) : undefined,
  });
  const outCode = (o: BizOutsource): CodeCells => ({
    code: mono(o.code, o.content),
    div: o.state === 'Từ chối' ? undefined : divText(o.code),
    tags: (
        <>
          {o.state === 'Chờ HOD duyệt' && <Tag cls="bg-amber-50 text-amber-700 border-amber-300">Chờ HOD duyệt</Tag>}
          {o.state === 'Từ chối' && (
            <span title={`Lý do: ${o.rejectReason || '—'} · ${o.decidedBy || ''} · ${dmy(o.decidedAt || '')}`} className="cursor-help">
              <Tag cls="bg-rose-50 text-rose-700 border-rose-300">Từ chối</Tag>
            </span>
          )}
          {o.state === 'Có hiệu lực' && <RecordTag status={codeRecordStatus(p, o.code)} code={o.code} />}
          {o.state === 'Có hiệu lực' && <JiraTag state={jiraOf(p, o.code)} />}
        </>
    ),
  });
  const remove = (o: BizOutsource) => {
    if (!window.confirm(`Xoá mã outsource ${o.code}?`)) return;
    removeOutsourceCode(p.id, o.code, actor);
    onFlash?.(`Đã xoá mã outsource ${o.code}`);
  };
  return (
    <Panel
      title="Mã dự án"
      icon={Hash}
      noPad
      actions={
        p.masterCode ? (
          <Btn
            icon={Plus}
            className="h-7 !text-[12px]"
            disabled={!canAdd}
            onClick={() => setCreating(true)}
            title={closed ? `${CLOSED_TIP} — không tạo mã outsource mới` : !canManage ? 'Chỉ SM / GĐK / Kế toán được tạo mã outsource' : !issued ? 'Tạo sau khi được cấp mã' : canAdd ? 'Tạo mã outsource' : `Tối đa ${MAX_OUTSOURCE} mã outsource`}
          >
            Tạo mã outsource ({outs.length}/{MAX_OUTSOURCE})
          </Btn>
        ) : undefined
      }
    >
      <CodeGrid
        divWidth={canSetDiv ? '172px' : '84px'}
        rows={[
          {
            label: 'Mã dự án',
            code: p.masterCode ? <span className="font-mono font-bold text-[#1f5fa8] text-[15px]">{p.masterCode}</span> : <span className="text-slate-400 font-semibold">Chờ GĐK duyệt</span>,
            div: (
              <span className="font-semibold text-slate-700" title="Khối dự án">
                {p.division || '—'}
              </span>
            ),
            right: {
              label: 'Tên dự án',
              value: (
                <span className="flex items-center gap-2 font-semibold">
                  {p.name} {p.isKey && <KeyBadge />}
                </span>
              ),
            },
          },
          { label: 'Mã kinh doanh', ...code(p.businessCode, PENDING_KD), right: { label: 'PM kinh doanh', value: p.businessPm } },
          { label: 'Mã sản xuất', ...code(p.productionCode, PENDING_SX), right: { label: 'PM sản xuất', value: p.productionPm } },
          {
            label: 'Mã bảo hành',
            ...(w?.code && w.state === 'Đã cấp mã' ? code(w.code, w.code) : {}),
            code: <WarrantyCell project={p} role={role} actor={actor} onFlash={onFlash} />,
            right: {
              label: 'PM bảo hành',
              // Đổi PM bảo hành ở chế độ Sửa (Update PM) — chỉ sau khi được cấp mã.
              value: warrantyActive(w) ? (
                <span className={w!.state === 'Chờ HOD duyệt' ? 'cursor-help' : undefined} title={w!.state === 'Chờ HOD duyệt' ? WAR_PM_LOCK_TIP : undefined}>
                  {w!.pm || <span className="text-slate-500">Mặc định GĐ khối ({p.salesDirector || '—'})</span>}
                </span>
              ) : (
                ''
              ),
            },
          },
          ...outs.map((o, i) => ({
            label: `Mã outsource${outs.length > 1 ? ` ${i + 1}` : ''}`,
            ...outCode(o),
            right: {
              label: 'PM outsource',
              value: (
                <span className="flex items-center gap-1.5 w-full">
                  {/* Đổi PM outsource ở chế độ Sửa (Update PM). */}
                  <span className={`flex-1 min-w-0 ${o.pm ? 'text-slate-800' : 'text-slate-400'}`}>{o.pm || '—'}</span>
                  {/* Như code thật: mã Từ chối không có nút xoá ⇒ giữ số vĩnh viễn (srs:OQ-9 — đã chốt). */}
                  {role === 'GĐK' && o.state !== 'Từ chối' && !closed && (
                    <button type="button" onClick={() => remove(o)} className="p-1 text-slate-400 hover:text-rose-600 cursor-pointer" title="Xoá mã outsource">
                      <Trash2 size={14} />
                    </button>
                  )}
                </span>
              ),
            },
          })),
          ...(!outs.length
            ? [
                {
                  label: 'Mã outsource',
                  code: <span className="text-slate-400 italic text-[12.5px]">{closed ? 'Chưa có — dự án đã kết thúc' : issued && p.masterCode ? `Chưa có (tối đa ${MAX_OUTSOURCE} mã)` : 'Tạo sau khi được cấp mã'}</span>,
                  right: { label: 'PM outsource', value: p.outsourcePm },
                },
              ]
            : []),
        ]}
      />
      <AnimatePresence>
        {creating && nextCode && (
          <OutsourceCreateModal
            key="out-create"
            code={nextCode}
            pms={pms}
            defaultPm={p.outsourcePm}
            onClose={() => setCreating(false)}
            onSave={(content, pm) => {
              const c = addOutsourceCode(p.id, content, pm, actor, role === 'GĐK');
              setCreating(false);
              onFlash?.(role === 'GĐK' ? `Đã tạo mã outsource ${c} — có hiệu lực` : `Đã tạo mã outsource ${c} — Chờ HOD duyệt`);
            }}
          />
        )}
      </AnimatePresence>
    </Panel>
  );
};

/**
 * Thanh thao tác của bước hiện tại — luôn hiện dưới thanh tiêu đề (kể cả khi đã ẩn bảng quy trình bên phải):
 * GĐK duyệt mã · người lập lập / sửa PAKD · GĐ khối / Kế toán / BOD duyệt PAKD (kể cả bản bị trả về) · Kết thúc dự án · mở lại dự án Pending / Đóng.
 * Vai trò không có quyền thao tác chỉ thấy thông báo đang chờ ai.
 */
const StepActionBar: React.FC<{
  project: BizProject;
  role: BizRole;
  onApproveCode: () => void;
  onLapPakd: () => void;
  onDecide: () => void;
  onReopen: () => void;
  onCloseReport: () => void;
  onAdjust: () => void;
}> = ({ project: p, role, onApproveCode, onLapPakd, onDecide, onReopen, onCloseReport, onAdjust }) => {
  const w = workingPakd(p);
  const left = p.pakdDeadline ? Math.ceil((new Date(`${p.pakdDeadline}T00:00:00`).getTime() - new Date(new Date().toDateString()).getTime()) / 86_400_000) : null;
  let text: React.ReactNode = null;
  let action: React.ReactNode = null;
  let waitingFor = '';
  // Đã chốt 04/11: còn mã outsource chờ duyệt ⇒ chưa kết thúc được.
  const finishBlock = pendingOutsource(p).length ? CLOSE_OUTSOURCE_TIP : undefined; // E-004 — nút mờ, không mở P-08 (D-22)
  // Đóng dự án: AM / GĐKD / GĐ khối mở bảng tổng kết rồi gửi yêu cầu (GĐ khối → Kế toán → BOD).
  const finishBtn = canRequestClose(role) ? (
    <Btn icon={Flag} onClick={onCloseReport} disabled={!!finishBlock} title={finishBlock || 'Xem bảng tổng kết lãi / lỗ và gửi yêu cầu đóng dự án'} data-testid="close-request-btn">
      Đóng dự án
    </Btn>
  ) : (
    <Btn icon={FileSpreadsheet} onClick={onCloseReport} title="Bảng tổng kết Kế hoạch – Thực tế">
      Xem tổng kết
    </Btn>
  );
  const decideBtn = (label = 'Duyệt / Từ chối PAKD') => (
    <Btn variant="primary" icon={ClipboardCheck} onClick={onDecide}>
      {label}
    </Btn>
  );
  /** Bản đang trong chuỗi duyệt: người quyết định thấy Duyệt / Từ chối; người sửa được thấy hướng dẫn; còn lại thấy đang chờ ai. */
  const chainStep = (v: PakdVersion) => {
    const desc = (
      <>
        {v.adjust ? 'Bản điều chỉnh ' : v.warranty ? 'PAKD bảo hành ' : 'PAKD '}
        <b>V{v.version}</b> — {pakdStateLabel(v)}
        {v.state === 'Từ chối' && v.note ? ` (${v.note})` : ''}
      </>
    );
    if (canDecidePakd(v, role)) {
      const how = isPakdReturned(v) ? 'bị trả về, bạn duyệt lại' : role === 'BOD' && v.state === 'Chờ CFO' ? 'BOD có thể duyệt thẳng' : 'đang chờ bạn duyệt';
      text = (
        <>
          {desc} — {how}. Duyệt ⇒ <b>{pakdTargetLabel(pakdApproveTo(v, role))}</b>
          {canEditPakdVersion(v, role) ? '; hoặc sửa PAKD bên dưới rồi bấm Gửi (= duyệt bước này)' : ''}.
        </>
      );
      action = decideBtn(v.adjust ? 'Duyệt / Từ chối điều chỉnh' : undefined);
    } else if (canEditPakdVersion(v, role))
      text = (
        <>
          {desc} — sửa PAKD bên dưới rồi bấm <b>Gửi</b> ({pakdTargetLabel(pakdEntryState(role))}).
        </>
      );
    else waitingFor = `${pakdWaitingText(v)} ${v.adjust ? 'bản điều chỉnh' : 'PAKD'} V${v.version}`;
  };
  const inLapPhase = p.status === 'Chưa có PAKD' || p.status === 'PAKD chờ duyệt' || p.status === 'Reject' || p.status === 'Bảo hành';
  if (p.status === 'Chờ duyệt mã') {
    if (role === 'GĐK') {
      // Nút "Duyệt mã dự án" nằm trên thanh tiêu đề (cạnh nút Sửa).
      text = <>Yêu cầu mở mã dự án đang chờ <b>Giám đốc khối</b> duyệt — bấm <b>Duyệt mã dự án</b> ở góc phải. Duyệt xong hệ thống sinh Mã dự án / Mã KD / Mã SX và bắt đầu đếm {PAKD_DAYS} ngày lập PAKD.</>;
    } else waitingFor = 'Giám đốc khối duyệt mã dự án';
  } else if (inLapPhase) {
    // Bảo hành: luồng như bản đầu nhưng không áp hạn; không Kết thúc / Mở lại ở trạng thái này.
    const wb = p.status === 'Bảo hành';
    const head = wb ? <>Dự án <b>Bảo hành</b> — </> : null;
    const codeNote = wb ? <> Mã <b>{p.warranty?.code}</b> Open; KD / SX / outsource Closed.</> : null;
    if (w) {
      chainStep(w);
      if (text) text = <>{head}{text}{codeNote}</>;
    } else if (canLapPakd(role)) {
      text = (
        <>
          {head}
          {wb ? (
            <>lập <b>PAKD bảo hành V{nextPakdVersion(p)}</b> (bản nháp chép từ bản áp dụng). </>
          ) : (
            <>
              Dự án cần lập phương án kinh doanh (PAKD). Hạn lập: <b>{dmy(p.pakdDeadline || '')}</b>
              {left !== null && <> ({left >= 0 ? `còn ${left} ngày` : `quá hạn ${-left} ngày`})</>}.{' '}
            </>
          )}
          Nhập PAKD bên dưới rồi bấm <b>Gửi</b> — {pakdTargetLabel(pakdEntryState(role))}.{codeNote}
        </>
      );
    } else waitingFor = wb ? 'người lập PAKD bảo hành' : `người lập PAKD (hạn ${dmy(p.pakdDeadline || '')})`;
    // Bảo hành: nút "Tổng kết dự án" mở P-08 chế độ xem — số chốt lần đóng gần nhất (D-17, FR-004 (f))
    if (wb) {
      const reportBtn = (
        <Btn icon={FileSpreadsheet} onClick={onCloseReport} title="Báo cáo tổng kết Kế hoạch – Thực tế" data-testid="warranty-report-btn">
          Tổng kết dự án
        </Btn>
      );
      action = action ? <span className="flex gap-2">{action}{reportBtn}</span> : reportBtn;
      if (!text) {
        text = <>{head}đang chờ <b>{waitingFor}</b>.{codeNote}</>;
        waitingFor = '';
      }
    }
  } else if (p.status === 'Đang thực hiện' && isClosePending(p)) {
    const c = p.closeRequest!;
    const who = `${c.requestedBy} · ${dmy(c.requestedAt)}`;
    if (canDecideClose(p, role)) {
      text = (
        <>
          Yêu cầu <b>đóng dự án</b> ({who}) đang chờ bạn duyệt — xem bảng tổng kết lãi / lỗ rồi Duyệt / Từ chối. Duyệt ⇒ <b>{closePendingStep(c) === 'BOD' ? 'Dự án Đóng' : closeTargetLabel(closePendingStep(c) === 'GĐK' ? 'Chờ CFO' : 'Chờ BOD')}</b>.
        </>
      );
      action = (
        <Btn variant="primary" icon={ClipboardCheck} onClick={onCloseReport} data-testid="close-decide-btn">
          Tổng kết & duyệt đóng
        </Btn>
      );
    } else {
      text = (
        <>
          Đã gửi yêu cầu <b>đóng dự án</b> ({who}) — <b>{closeStateLabel(c)}</b>. Luồng: GĐ khối → Kế toán → BOD.
        </>
      );
      action = (
        <Btn icon={FileSpreadsheet} onClick={onCloseReport}>
          Xem tổng kết
        </Btn>
      );
    }
  } else if (p.status === 'Đang thực hiện') {
    // Bản điều chỉnh đang trong chuỗi duyệt ⇒ thao tác duyệt; GĐ khối từ chối ⇒ SM / AM sửa tiếp.
    if (w && (isPakdPending(w) || isPakdReturned(w) || !canEditPakdVersion(w, role))) chainStep(w);
    else if (canAdjustPakd(role)) {
      text = p.pakdDraft ? (
        <>Có bản điều chỉnh PAKD {w?.state === 'Từ chối' ? <b>bị {pakdStateLabel(w)}</b> : 'đang soạn'} — sửa tiếp và gửi duyệt lại ({pakdTargetLabel(pakdEntryState(role))}).</>
      ) : (
        <>
          Dự án đang thực hiện{inWarrantyPhase(p) ? ' (giai đoạn bảo hành)' : ''}. Có thể <b>sửa PAKD</b> (bản điều chỉnh) — gửi ⇒ {pakdTargetLabel(pakdEntryState(role))}, duyệt bước cuối mới áp dụng.
        </>
      );
      action = (
        <span className="flex gap-2">
          <Btn variant="primary" icon={Pencil} onClick={onAdjust} title="Sửa PAKD ngay trên khung Phương án kinh doanh">
            {p.pakdDraft ? 'Tiếp tục sửa PAKD' : 'Sửa PAKD'}
          </Btn>
          {finishBtn}
        </span>
      );
    } else
      return (
        <div className="flex flex-wrap items-center justify-end gap-2 px-4 py-2 bg-slate-50">
          {finishBtn}
        </div>
      );
  } else if (p.status === 'Pending') {
    // Đã chốt 04/11: Pending khoá duyệt / từ chối / sửa / gửi PAKD — mở lại trước.
    const dec = canDecidePakd(w, role);
    const reopenOk = canReopen(role);
    if (dec || reopenOk) {
      text = (
        <>
          Dự án <b>Pending</b>: quá {PAKD_DAYS} ngày (hạn {dmy(p.pakdDeadline || '')}) {w ? `PAKD V${w.version} chưa qua bước Kế toán (${pakdStateLabel(w)})` : 'chưa có PAKD qua bước Kế toán'}.
          {reopenOk ? ` Mở lại để có thêm ${PAKD_DAYS} ngày và tiếp tục duyệt / sửa PAKD.` : ' PAKD bị khoá cho đến khi CFO / GĐKD / GĐ khối mở lại dự án.'}
        </>
      );
      action = (
        <span className="flex gap-2">
          {dec && (
            <Btn variant="primary" icon={ClipboardCheck} disabled title={PAKD_LOCKED_TIP}>
              Duyệt / Từ chối PAKD
            </Btn>
          )}
          {reopenOk && (
            <Btn icon={RotateCcw} onClick={onReopen}>
              Mở lại dự án
            </Btn>
          )}
        </span>
      );
    } else waitingFor = `CFO / GĐKD / GĐ khối mở lại dự án Pending (quá hạn PAKD ${dmy(p.pakdDeadline || '')})`;
  } else if (p.status === 'Kết thúc') {
    // Đã chốt 04/11: CFO / GĐKD (SM) / GĐ khối mở lại; đang chờ duyệt mã bảo hành ⇒ khoá.
    const wWait = p.warranty?.state === 'Chờ HOD duyệt';
    text = (
      <>
        Dự án đã <b>Đóng</b> — {inWarrantyPhase(p) ? <>mã bảo hành <b>{p.warranty!.code}</b> và </> : null}mã KD / SX / outsource đã <b>Closed</b> (không đổi PM, không tạo / duyệt / xoá mã outsource).
        {canManageSubCodes(role) && !wWait && !inWarrantyPhase(p) && <> Cần bảo hành: tích <b>Tạo mã bảo hành</b> ở khung Mã dự án.</>}
      </>
    );
    const reportBtn = (
      <Btn icon={FileSpreadsheet} onClick={onCloseReport} title="Báo cáo tổng kết Kế hoạch – Thực tế">
        Tổng kết dự án
      </Btn>
    );
    action = reportBtn;
    if (canReopen(role))
      action = (
        <span className="flex gap-2">
        {reportBtn}
        <Btn icon={RotateCcw} onClick={onReopen} disabled={wWait} title={wWait ? 'Đang có yêu cầu mã bảo hành chờ HOD duyệt — không mở lại được' : inWarrantyPhase(p) ? 'Đang thực hiện; chỉ mã bảo hành về In Progress + gửi Jira reopen (KD / SX / outsource vẫn Closed)' : 'Đang thực hiện; mã KD / SX / outsource về In Progress + gửi Jira reopen'}>
          Mở lại dự án
        </Btn>
        </span>
      );
  }
  // Yêu cầu đóng bị từ chối ⇒ nhắc người yêu cầu (gửi lại bằng nút Đóng dự án).
  const cr = p.closeRequest;
  if (p.status === 'Đang thực hiện' && cr?.state === 'Từ chối') {
    const n = cr.log[cr.log.length - 1]?.note;
    const rej = (
      <>
        Yêu cầu đóng dự án bị <b className="text-rose-700">{closeStateLabel(cr)}</b>
        {n ? ` (“${n}”)` : ''}. {canRequestClose(role) ? 'Xử lý xong bấm Đóng dự án để gửi lại.' : ''}{' '}
      </>
    );
    text = text ? <>{rej}{text}</> : rej;
  }
  const wPending = p.warranty?.state === 'Chờ HOD duyệt';
  const nOut = mainCodesClosed(p) ? 0 : pendingOutsource(p).length;
  if (role === 'GĐK' && (wPending || nOut > 0)) {
    const wNote = (
      <>
        Có {wPending && <b>mã bảo hành {warrantyCodeOf(p.masterCode)}</b>}
        {wPending && nOut > 0 && ' và '}
        {nOut > 0 && <b>{nOut} mã outsource</b>} đang chờ bạn duyệt — bấm{' '}
        {wPending && <b>Duyệt mã bảo hành</b>}
        {wPending && nOut > 0 && ' / '}
        {nOut > 0 && <b>Duyệt mã outsource</b>} ở góc phải.
      </>
    );
    text = text ? <>{text} {wNote}</> : <>{wNote}{waitingFor && <> Bước chính đang chờ {waitingFor}.</>}</>;
  }
  if (!text && !waitingFor) return null;
  if (!text)
    return (
      <div className="flex flex-wrap items-center gap-2 px-4 py-2 bg-slate-50 text-[12.5px] text-slate-600">
        <Info size={14} className="text-slate-400 shrink-0" />
        <span>
          Đang chờ <b className="text-slate-800">{waitingFor}</b>.
        </span>
        <span className="text-slate-400">Đổi “Vai trò” ở góc trên nếu bạn là người thực hiện bước này.</span>
      </div>
    );
  return (
    <div className="flex flex-wrap items-center gap-3 px-4 py-2 bg-[#eef4fb] text-[12.5px] text-[#1e3a5f]">
      <AlertCircle size={15} className="text-[#1f5fa8] shrink-0" />
      <span className="flex-1 min-w-[240px]">{text}</span>
      {action}
    </div>
  );
};

/**
 * Lưới thông tin 2 cột dạng bảng (nhãn | giá trị | nhãn | giá trị) — các hàng hai bên thẳng hàng nhau,
 * nhãn một dòng, căn giữa theo chiều dọc. Dùng cho "Thông tin chi tiết dự án" (xem & nhập).
 */
type InfoItem = { label: React.ReactNode; value: React.ReactNode };
const InfoGrid: React.FC<{ left: InfoItem[]; right: InfoItem[] }> = ({ left, right }) => {
  const n = Math.max(left.length, right.length);
  const lab = 'bg-[#f3f6fa] border-b border-r border-slate-200 px-3 py-2 flex items-center text-[13px] font-medium text-slate-600 whitespace-nowrap';
  const val = 'border-b border-slate-200 px-3 py-1.5 flex flex-col justify-center min-h-[44px] text-[13px] text-slate-800 min-w-0';
  const show = (v: React.ReactNode) => (v === '' || v === null || v === undefined ? <span className="text-slate-400">—</span> : v);
  return (
    <div className="grid grid-cols-[136px_minmax(0,1fr)] lg:grid-cols-[136px_minmax(0,1fr)_168px_minmax(0,1fr)] -mb-px">
      {Array.from({ length: n }, (_, i) => (
        <React.Fragment key={i}>
          {[left[i], right[i]].map((it, j) =>
            it ? (
              <React.Fragment key={j}>
                <div className={`${lab} ${j === 1 ? 'lg:border-l' : ''}`}>
                  <span>{it.label}</span>
                </div>
                <div className={`${val} ${j === 0 ? 'lg:border-r lg:border-slate-200' : ''}`}>{show(it.value)}</div>
              </React.Fragment>
            ) : (
              <React.Fragment key={j}>
                <div className={`${lab} hidden lg:flex ${j === 1 ? 'lg:border-l' : ''}`} />
                <div className={`${val} hidden lg:flex`} />
              </React.Fragment>
            ),
          )}
        </React.Fragment>
      ))}
    </div>
  );
};

// ==========================================================================
// Chi tiết
// ==========================================================================
/** Nút vàng (warning) trên thanh tiêu đề — GĐK duyệt mã con đang chờ. */
const WarnBtn: React.FC<{ onClick: () => void; children: React.ReactNode }> = ({ onClick, children }) => (
  <button
    type="button"
    onClick={onClick}
    className="inline-flex items-center gap-1.5 h-8 px-3 rounded-[3px] border text-[12px] font-semibold whitespace-nowrap cursor-pointer bg-amber-500 border-amber-600 text-white hover:bg-amber-600"
  >
    <ClipboardCheck size={14} /> {children}
  </button>
);

const ProjectDetail: React.FC<{
  project: BizProject;
  onBack: () => void;
  onUpdateBasic: (data: BizProjectInput, files: BizAttachment[]) => void;
  onDelete: () => void;
  onImport: (kind: FinKind, rows: BizMonthRow[], fileName: string, summary: string) => void;
  onSaveContract: (c: Omit<BizContract, 'updatedAt' | 'updatedBy'>) => void;
  onAttachments: (files: BizAttachment[], note: string) => void;
  role: BizRole;
  onRoleChange: (r: BizRole) => void;
  onApproveCode: () => void;
  onReopen: () => void;
  onSubmitPakd: () => void;
  onSavePakd: (form: PakdFormData, submit: boolean) => void;
  onAdjustPakd: (form: PakdFormData, submit: boolean) => void;
  onCancelAdjust: () => void;
  actor: string;
  onDecide: (approve: boolean, note: string) => void;
  onRequestClose: (review: CloseReview) => void;
  onDecideClose: (approve: boolean, note: string, extra?: CloseExtraInput) => void;
  onFlash?: (msg: string) => void;
}> = ({ project: p, onBack, onUpdateBasic, onDelete, onImport, onSaveContract, onAttachments, role, onRoleChange, onApproveCode, onReopen, onSubmitPakd, onSavePakd, onAdjustPakd, onCancelAdjust, actor, onDecide, onRequestClose, onDecideClose, onFlash }) => {
  const files = p.attachments || [];
  const { projects, decideWarranty, decideOutsource } = useBusinessProjects();
  const [deciding, setDeciding] = useState(false);
  const [closing, setClosing] = useState(false);
  const [decidingWarranty, setDecidingWarranty] = useState(false);
  const [decidingOutsource, setDecidingOutsource] = useState(false);
  const [tab, setTab] = useState<DetailTab>('overview');
  const [showContract, setShowContract] = useState(false);
  /** "Sửa": sửa trực tiếp thông tin cơ bản trên màn chi tiết (AM / SM / GĐK). */
  const [editingRaw, setEditing] = useState(false);
  const editing = editingRaw && canCreateProject(role);
  const submitRef = useRef<(() => void) | null>(null);
  /** "Sửa PAKD": mở chế độ sửa ngay trên khung PAKD (SM / GĐK). */
  const [adjustSignal, setAdjustSignal] = useState(0);
  /** Nút Lưu nháp / Gửi duyệt của khung PAKD — hiện trên đầu trang khi đang lập / sửa PAKD. */
  const [pakdActions, setPakdActions] = useState<PakdHeaderActions | null>(null);
  const showPakd = canViewPakd(role);
  const startAdjust = () => {
    setEditing(false);
    setTab('overview');
    setAdjustSignal((n) => n + 1);
    setTimeout(() => document.getElementById('pakd-form')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 80);
  };
  /** "Lập PAKD": về tab thông tin và cuộn tới form "Lập phương án kinh doanh". */
  const lapPakd = () => {
    setTab('overview');
    setTimeout(() => document.getElementById('pakd-form')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 50);
  };

  return (
    <div>
      <ErpTitleBar
        title={editing ? 'Sửa dự án' : undefined}
        onBack={editing ? undefined : onBack}
        actions={
          <>
            <RoleSelect role={role} onChange={onRoleChange} />
            {editing ? (
              <>
                <Btn icon={X} onClick={() => setEditing(false)}>
                  Huỷ sửa
                </Btn>
                <Btn variant="primary" icon={Save} onClick={() => submitRef.current?.()}>
                  Lưu thay đổi
                </Btn>
              </>
            ) : (
            <>
            {p.status === 'Chờ duyệt mã' && role === 'GĐK' && (
              <Btn variant="primary" icon={CheckCircle2} onClick={onApproveCode}>
                Duyệt mã dự án
              </Btn>
            )}
            {p.warranty?.state === 'Chờ HOD duyệt' && role === 'GĐK' && <WarnBtn onClick={() => setDecidingWarranty(true)}>Duyệt mã bảo hành</WarnBtn>}
            {pendingOutsource(p).length > 0 && role === 'GĐK' && !mainCodesClosed(p) && <WarnBtn onClick={() => setDecidingOutsource(true)}>Duyệt mã outsource ({pendingOutsource(p).length})</WarnBtn>}
            {pakdActions && (
              <>
                {pakdActions.mode === 'adjust' && (
                  <Btn icon={X} onClick={pakdActions.cancel}>
                    {pakdActions.cancelLabel}
                  </Btn>
                )}
                <Btn icon={Save} onClick={() => pakdActions.save(false)}>
                  {pakdActions.saveLabel}
                </Btn>
                <Btn variant="primary" icon={Send} onClick={() => pakdActions.save(true)}>
                  {pakdActions.submitLabel}
                </Btn>
              </>
            )}
            {canCreateProject(role) && (
              <Btn variant="primary" icon={Pencil} onClick={() => (setEditing(true), setTab('overview'))}>
                Sửa
              </Btn>
            )}
            <Btn
              variant="danger"
              icon={Trash2}
              onClick={onDelete}
              disabled={!canDeleteProject(p)}
              title={canDeleteProject(p) ? 'Xoá yêu cầu mở mã (chưa được Giám đốc khối duyệt)' : 'Dự án đã được Giám đốc khối duyệt — không xoá được'}
            >
              Xoá
            </Btn>
            </>
            )}
          </>
        }
        meta={[
          { label: 'Version', value: `v${p.version}` },
          { label: 'Trạng thái', value: <ProjectStatus project={p} /> },
          ...(showPakd ? [{ label: 'PAKD', value: pakdContractChanges(p, workingPakd(p)).length ? <>{pakdVersionText(p)} <span className="ml-1 px-1.5 py-0.5 rounded-[3px] border border-amber-300 bg-amber-50 text-amber-800 text-[11px] font-semibold" data-testid="pk-contract-changed-tag">Hợp đồng vừa đổi sau khi nộp</span></> : pakdVersionText(p) }] : []),
          { label: 'Cập nhật', value: dt(p.updatedAt) },
        ]}
        notice={
          !editing && (
            <StepActionBar
              project={p}
              role={role}
              onApproveCode={onApproveCode}
              onLapPakd={lapPakd}
              onDecide={() => setDeciding(true)}
              onReopen={onReopen}
              onCloseReport={() => setClosing(true)}
              onAdjust={startAdjust}
            />
          )
        }
      />

      {editing ? (
        <>
          {/* Sửa trực tiếp trên màn chi tiết: các khối Mã dự án / Thông tin chi tiết / Hợp đồng & tài liệu chuyển sang ô nhập */}
          <div className="flex flex-wrap items-center gap-3 px-3 py-2 rounded-[4px] border border-[#bcd3f0] bg-[#eef4fb] text-[12.5px] text-[#1e3a5f]">
            <Pencil size={14} className="text-[#1f5fa8] shrink-0" />
            <span className="flex-1 min-w-[240px]">
              <b>Đang sửa thông tin dự án.</b> Sửa trực tiếp các ô bên dưới (đổi PM bằng nút <b>Update PM</b>), xong bấm <b>Lưu thay đổi</b> — tạo Version v{p.version + 1}.
            </span>
          </div>
          <ProjectForm
            embedded
            initial={p}
            projects={projects}
            role={role}
            onRoleChange={() => undefined}
            actor={actor}
            submitRef={submitRef}
            onCancel={() => setEditing(false)}
            onSubmit={(data, f) => {
              onUpdateBasic(data, f);
              setEditing(false);
            }}
          />
        </>
      ) : (
        <>
          <CodeTable project={p} actor={actor} role={role} onFlash={onFlash} />

          <FolderTabs
            tabs={[
              { key: 'overview', label: 'Thông tin dự án', icon: LayoutList },
              ...EXTRA_TABS.map((t) => ({ key: t.key, label: t.label })),
              { key: 'history', label: `Lịch sử (${p.history.length})`, icon: History },
            ]}
            value={tab}
            onChange={setTab}
          />
        </>
      )}

      {(editing || tab === 'overview') && (
        <>
          {!editing && (
          <div className="space-y-3">
            <Panel title="Thông tin chi tiết dự án" icon={Building2} noPad>
              <InfoGrid
                left={[
                    { label: 'Khối', value: p.division },
                    { label: 'Loại dự án', value: p.projectType },
                    { label: 'Tên khách hàng', value: p.customerName },
                    { label: 'Mã khách hàng', value: <span className="font-mono">{p.customerCode}</span> },
                    { label: 'Thời gian', value: p.startDate || p.endDate ? <span className="tabular-nums">{dmy(p.startDate)} → {dmy(p.endDate)}</span> : '' },
                  ]}
                right={[
                    { label: 'Giám đốc kinh doanh', value: p.businessDirector },
                    { label: 'Giám đốc khối', value: p.salesDirector },
                    { label: 'AM', value: p.am.join(', ') },
                    { label: 'Người tạo', value: p.creator },
                    { label: 'Ghi chú', value: p.note },
                  ]}
              />
            </Panel>

            <Panel title="Hợp đồng & tài liệu" icon={FileSignature} noPad>
              <div className="grid grid-cols-1 md:grid-cols-2 divide-y md:divide-y-0 md:divide-x divide-slate-200">
                {/* Hợp đồng */}
                <div className="px-3 py-2.5">
                  <p className="text-[11px] font-bold uppercase tracking-wide text-slate-500 mb-1.5">Hợp đồng</p>
                  <div className="flex items-start gap-2.5">
                    <span
                      className={`mt-0.5 w-8 h-8 shrink-0 rounded-full flex items-center justify-center ${
                        p.contractSigned ? 'bg-emerald-50 text-emerald-700' : 'bg-slate-100 text-slate-500'
                      }`}
                    >
                      <FileSignature size={15} />
                    </span>
                    <div className="min-w-0 flex-1">
                      {p.contractSigned ? (
                        <Tag cls="bg-emerald-50 text-emerald-700 border-emerald-300">Đã ký</Tag>
                      ) : (
                        <Tag cls="bg-slate-100 text-slate-600 border-slate-300">Chưa ký</Tag>
                      )}
                      <p className="text-[12.5px] text-slate-700 mt-1 truncate">
                        {p.contract ? (
                          <>
                            Số <span className="font-semibold">{p.contract.number}</span> · ký {dmy(p.contract.signDate)}
                          </>
                        ) : p.contractSigned ? (
                          'Chưa có thông tin chi tiết hợp đồng'
                        ) : (
                          'Chưa có thông tin ký hợp đồng'
                        )}
                      </p>
                      {p.contract && (
                        <p className="text-[12px] text-slate-500">
                          Thời hạn {dmy(p.contract.from)} → {dmy(p.contract.to)}
                        </p>
                      )}
                      {p.contract?.jointVenture && (
                        <div className="mt-1.5 space-y-1" data-testid="bp-jv">
                          <JvTag c={p.contract} />
                          <JvSummary value={p.contract.value} shares={p.contract.jvShares} />
                        </div>
                      )}
                    </div>
                  </div>
                  <Btn icon={p.contract ? Pencil : FileSignature} className="h-7 mt-2" onClick={() => setShowContract(true)}>
                    {p.contract ? 'Xem / cập nhật hợp đồng' : p.contractSigned ? 'Bổ sung thông tin HĐ' : 'Cập nhật ký hợp đồng'}
                  </Btn>
                </div>
                {/* Tài liệu đính kèm */}
                <div className="px-3 py-2.5">
                  <p className="text-[11px] font-bold uppercase tracking-wide text-slate-500 mb-1.5">Tài liệu đính kèm ({files.length})</p>
                  <AttachmentList
                    compact
                    files={files}
                    label="Đính kèm tài liệu"
                    onAdd={(added) => onAttachments([...files, ...added], `Thêm ${added.map((f) => f.name).join(', ')}`)}
                    onRemove={(id) =>
                      onAttachments(
                        files.filter((f) => f.id !== id),
                        `Xoá ${files.find((f) => f.id === id)?.name}`,
                      )
                    }
                  />
                </div>
              </div>
            </Panel>
          </div>
          )}

          {/* PAKD: hiện sau khi GĐK duyệt mã — người lập (SM / GĐK), người duyệt (GĐK / Kế toán / BOD), AM chỉ xem. */}
          {p.status !== 'Chờ duyệt mã' &&
            (showPakd ? (
              <PakdForm
                key={p.id}
                project={p}
                role={role}
                actor={actor}
                allowAdjust
                adjustSignal={adjustSignal}
                onHeaderActions={setPakdActions}
                onSave={onSavePakd}
                onAdjust={onAdjustPakd}
                onCancelAdjust={onCancelAdjust}
              />
            ) : (
              <Panel title="Phương án kinh doanh (PAKD)" icon={ClipboardCheck}>
                <div className="flex items-center justify-center gap-2.5 py-3 text-[12.5px] text-slate-500 text-center">
                  <Lock size={15} className="text-slate-400 shrink-0" />
                  <span>
                    PAKD của dự án chỉ hiển thị với người lập (<b>SM</b>, <b>Giám đốc khối</b>), người duyệt (Kế toán, BOD) và <b>AM</b> (chỉ xem).
                  </span>
                </div>
              </Panel>
            ))}

        </>
      )}


      <AnimatePresence>
        {decidingOutsource && (
          <OutsourceDecisionModal
            key="outsource"
            project={p}
            onClose={() => setDecidingOutsource(false)}
            onDecide={(approve, note) => {
              const n = pendingOutsource(p).length;
              decideOutsource(p.id, approve, actor, note);
              setDecidingOutsource(false);
              onFlash?.(`Đã ${approve ? 'duyệt' : 'từ chối'} ${n} mã outsource`);
            }}
          />
        )}
        {decidingWarranty && (
          <WarrantyDecisionModal
            key="warranty"
            project={p}
            onClose={() => setDecidingWarranty(false)}
            onDecide={(approve, note) => {
              const code = decideWarranty(p.id, approve, actor, note);
              setDecidingWarranty(false);
              onFlash?.(approve ? `Đã cấp mã bảo hành ${code}` : `Đã từ chối yêu cầu mã bảo hành ${warrantyCodeOf(p.masterCode)}`);
            }}
          />
        )}
        {deciding && (
          <PakdDecisionModal
            key="decide"
            project={p}
            role={role}
            onClose={() => setDeciding(false)}
            onDecide={(approve, note) => {
              onDecide(approve, note);
              setDeciding(false);
            }}
          />
        )}
        {closing && closeModeOf(p, role) && (
          <ProjectCloseModal
            key="close"
            project={p}
            role={role}
            mode={closeModeOf(p, role)!}
            onClose={() => setClosing(false)}
            onRequest={(review) => {
              onRequestClose(review);
              setClosing(false);
            }}
            onDecide={(approve, note, extra) => {
              onDecideClose(approve, note, extra);
              setClosing(false);
            }}
          />
        )}
        {showContract && (
          <ContractModal
            key="contract"
            project={p}
            {...contractAccess(role)}
            onClose={() => setShowContract(false)}
            onSave={(c) => {
              onSaveContract(c);
              setShowContract(false);
            }}
          />
        )}
      </AnimatePresence>

      {!editing && tab === 'actualCost' && <ActualCostTab project={p} />}
      {!editing && tab === 'configuration' && <ConfigurationTab key={p.id} project={p} />}
      {!editing && tab === 'resources' && <ResourcesTab key={p.id} project={p} />}

      {!editing && !['actualCost', 'configuration', 'resources'].includes(tab) && EXTRA_TABS.some((t) => t.key === tab) && (
        <Panel title={EXTRA_TABS.find((t) => t.key === tab)!.label} icon={LayoutList}>
          <div className="py-10 text-center text-[12.5px] text-slate-500 border border-dashed border-slate-300 rounded-[4px] bg-slate-50">
            Màn <b>{EXTRA_TABS.find((t) => t.key === tab)!.label}</b> của dự án {p.masterCode} — nội dung sẽ được xây dựng sau.
          </div>
        </Panel>
      )}

      {!editing && tab === 'history' && (
        <Panel title="Lịch sử thay đổi" icon={History} noPad>
          <table className={erp.table}>
            <thead>
              <tr>
                {['STT', 'Thời gian', 'Người thực hiện', 'Thao tác', 'Ghi chú'].map((h) => (
                  <th key={h} className={`${erp.th} text-left border-t-0 first:border-l-0 last:border-r-0`}>
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              <PagedRows rows={[...p.history].reverse()} render={(h, i) => (
                <tr key={i} className={erp.tr}>
                  <td className={`${erp.td} text-center text-slate-500 border-l-0 w-12`}>{i + 1}</td>
                  <td className={`${erp.td} whitespace-nowrap`}>{dt(h.at)}</td>
                  <td className={erp.td}>{h.by}</td>
                  <td className={`${erp.td} font-semibold`}>{h.action}</td>
                  <td className={`${erp.td} text-slate-600 border-r-0`}>{h.note || '—'}</td>
                </tr>
              )} />
            </tbody>
          </table>
        </Panel>
      )}
    </div>
  );
};

// ==========================================================================
// Form tạo / sửa
// ==========================================================================
const inputCls = erp.inputFull;
/** Tóm tắt mã bảo hành (chỉ xem) trong form sửa. */
const warrantyText = (p: BizProject) =>
  p.warranty?.state === 'Đã cấp mã' ? `${p.warranty.code}${p.warranty.pm ? ` · PM ${p.warranty.pm}` : ''}` : p.warranty?.state === 'Chờ HOD duyệt' ? 'Chờ HOD duyệt' : 'Chưa có';
/** Ô nhập trong bảng (kiểu bảng tính): không viền, nền đổi khi focus. */



const emptyInput = (): BizProjectInput => ({
  name: '',
  isKey: false,
  status: 'Chờ duyệt mã',
  expectedSignDate: '',
  pakdDeadline: '',
  masterCode: '',
  businessCode: '',
  productionCode: '',
  businessPm: '',
  productionPm: '',
  division: '',
  projectType: '',
  customerName: '',
  customerCode: '',
  businessDirector: '',
  salesDirector: '',
  creator: CURRENT_USER,
  am: [],
  startDate: '',
  endDate: '',
  expectedRevenue: 0,
  plannedBusinessCost: 0,
  plannedProductionCost: 0,
  contractSigned: false,
  note: '',
  phases: blankPhases(),
  currentPhase: 'KH01',
});

const toInput = (p: BizProject): BizProjectInput => {
  const { id, version, plan, planImport, actual, actualImport, contract, attachments, createdAt, updatedAt, history, ...rest } = p;
  return rest;
};

/** Danh sách khách hàng = các khách hàng đã có trong dự án (mã → tên). */
const customerList = (projects: BizProject[]) => {
  const m = new Map<string, string>();
  projects.forEach((p) => p.customerCode && !m.has(p.customerCode) && m.set(p.customerCode, p.customerName));
  return [...m.entries()].map(([code, name]) => ({ code, name })).sort((a, b) => a.code.localeCompare(b.code));
};

/** Danh sách người theo vai trò, lấy từ các dự án đã có (chưa có danh mục nhân sự riêng). */
const peopleOf = (projects: BizProject[], pick: (p: BizProject) => (string | undefined)[]) =>
  [...new Set(projects.flatMap((p) => pick(p)).map((x) => (x || '').trim()).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'vi'));

/** Ô nhập kiểu nhãn phía trên. */
const FormField: React.FC<{ label: string; required?: boolean; hint?: string; className?: string; children: React.ReactNode }> = ({ label, required, hint, className = '', children }) => (
  <div className={`min-w-0 ${className}`}>
    <div className="flex items-baseline justify-between gap-2 mb-1">
      <span className="text-[12.5px] font-semibold text-slate-700">
        {label}
        {required && <span className="text-rose-500"> *</span>}
      </span>
      {hint && <span className="text-[11.5px] text-slate-400 truncate">{hint}</span>}
    </div>
    {children}
  </div>
);
const FormSection: React.FC<{ n: number; title: string; sub?: string; children: React.ReactNode }> = ({ n, title, sub, children }) => (
  <section className="px-5 py-4 border-b border-slate-200 last:border-b-0">
    <div className="flex items-center gap-2.5 mb-3">
      <span className="w-6 h-6 rounded-full bg-[#1f5fa8] text-white text-[12px] font-bold flex items-center justify-center shrink-0">{n}</span>
      <div>
        <h3 className="text-[14px] font-bold text-[#1e3a5f] leading-tight">{title}</h3>
        {sub && <p className="text-[12px] text-slate-500">{sub}</p>}
      </div>
    </div>
    <div className="grid grid-cols-1 md:grid-cols-2 gap-x-5 gap-y-3.5">{children}</div>
  </section>
);


/**
 * Màn tạo dự án (Yêu cầu mở mã) / Sửa dự án — dựng giống màn chi tiết dự án, các ô nhập ngay tại chỗ:
 *   Thanh tiêu đề (Tên dự án · Dự án trọng điểm) · Mã dự án (mã tự sinh sau khi GĐK duyệt, chọn PM KD / PM SX)
 *   · Thông tin chi tiết dự án · Hợp đồng & tài liệu · Lập PAKD (mở sau khi GĐK duyệt mã).
 * AM tạo → Gửi GĐK duyệt; GĐK tạo → hệ thống cấp mã ngay, bắt đầu đếm PAKD_DAYS ngày lập PAKD.
 */
const ProjectForm: React.FC<{
  initial?: BizProject;
  projects: BizProject[];
  role: BizRole;
  onRoleChange: (r: BizRole) => void;
  actor: string;
  onCancel: () => void;
  onSubmit: (data: BizProjectInput, files: BizAttachment[]) => void;
  /** Sửa trực tiếp trên màn chi tiết (ẩn thanh tiêu đề, hướng dẫn, khung PAKD). */
  embedded?: boolean;
  /** Cho màn chi tiết gọi "Lưu thay đổi" từ thanh tiêu đề. */
  submitRef?: React.MutableRefObject<(() => void) | null>;
}> = ({ initial, projects, role, onRoleChange, actor, onCancel, onSubmit, embedded = false, submitRef }) => {
  const [f, setF] = useState<BizProjectInput>(() => (initial ? toInput(initial) : emptyInput()));
  const [files, setFiles] = useState<BizAttachment[]>(() => initial?.attachments || []);
  const [touched, setTouched] = useState(false);
  const directors = useMemo(() => peopleOf(projects, (p) => [p.businessDirector, p.salesDirector]), [projects]);
  const amPeople = useMemo(() => peopleOf(projects, (p) => [...(p.am || []), p.businessPm]), [projects]);
  const bizPms = useMemo(() => peopleOf(projects, (p) => [p.businessPm]), [projects]);
  const prodPms = useMemo(() => peopleOf(projects, (p) => [p.productionPm]), [projects]);
  const [extraCustomers, setExtraCustomers] = useState<{ code: string; name: string; internal?: boolean; address?: string; email?: string; phone?: string; description?: string }[]>([]);
  const [adding, setAdding] = useState(false);
  const EMPTY_NC = { code: '', name: '', internal: false, address: '', email: '', phone: '', description: '' };
  const [nc, setNc] = useState(EMPTY_NC);
  const [ncTouched, setNcTouched] = useState(false);
  const set = <K extends keyof BizProjectInput>(k: K, v: BizProjectInput[K]) => setF((prev) => ({ ...prev, [k]: v }));
  const isEdit = !!initial;
  const willIssue = !isEdit && role === 'GĐK';

  const customers = useMemo(() => {
    const base = customerList(projects);
    extraCustomers.forEach((c) => !base.some((b) => b.code === c.code) && base.push(c));
    if (f.customerCode && !base.some((b) => b.code === f.customerCode)) base.push({ code: f.customerCode, name: f.customerName });
    return base.sort((a, b) => a.code.localeCompare(b.code));
  }, [projects, extraCustomers, f.customerCode, f.customerName]);
  const pickCustomer = (code: string) => {
    const c = customers.find((x) => x.code === code);
    setF((prev) => ({ ...prev, customerCode: c?.code || '', customerName: c?.name || '' }));
  };
  const ncNameErr = !nc.name.trim() ? 'Nhập tên khách hàng' : '';
  const ncCodeErr = !nc.code.trim()
    ? 'Nhập mã khách hàng'
    : !/^[A-Z0-9]{3}$/.test(nc.code.trim())
      ? 'Mã KH gồm đúng 3 ký tự chữ / số, viết liền, không dấu'
      : customers.some((c) => c.code === nc.code.trim())
        ? 'Mã khách hàng đã tồn tại'
        : '';
  const ncEmailErr = nc.email.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(nc.email.trim()) ? 'Email không hợp lệ' : '';
  const ncErr = ncNameErr || ncCodeErr || ncEmailErr;
  const addCustomer = () => {
    setNcTouched(true);
    if (ncErr) return;
    const c = { code: nc.code.trim(), name: nc.name.trim() };
    setExtraCustomers((prev) => [...prev, { ...c, internal: nc.internal, address: nc.address.trim(), email: nc.email.trim(), phone: nc.phone.trim(), description: nc.description.trim() }]);
    setF((prev) => ({ ...prev, customerCode: c.code, customerName: c.name }));
    setNc(EMPTY_NC);
    setAdding(false);
  };

  const errors = useMemo(() => {
    const e: Partial<Record<keyof BizProjectInput, string>> = {};
    if (!f.name.trim()) e.name = 'Nhập tên dự án';
    if (!f.division) e.division = 'Chọn khối';
    if (!f.projectType) e.projectType = 'Chọn loại dự án';
    if (!f.customerCode.trim()) e.customerCode = 'Chọn khách hàng';
    if (f.startDate && f.endDate && f.endDate < f.startDate) e.endDate = 'Ngày kết thúc phải sau ngày bắt đầu';
    return e;
  }, [f]);
  const errList = Object.values(errors);
  const err = (k: keyof BizProjectInput) => (touched ? errors[k] : undefined);
  const submit = () => {
    setTouched(true);
    if (errList.length) return;
    onSubmit({ ...f, name: f.name.trim() }, files);
  };
  if (submitRef) submitRef.current = submit;

  // ---- ô nhập dùng trong bảng ----
  const cell = (k: keyof BizProjectInput) =>
    `${erp.inputFull} h-8 ${err(k) ? '!border-rose-400 bg-rose-50/40' : ''}`;
  const req = (label: string) => (
    <>
      {label} <span className="text-rose-500">*</span>
    </>
  );
  const errText = (k: keyof BizProjectInput) => err(k) && <p className="text-[11.5px] text-rose-600 mt-0.5">{err(k)}</p>;
  const personSelect = (k: 'businessDirector' | 'salesDirector' | 'businessPm' | 'productionPm', list: string[], ph: string) => (
    <select value={f[k]} onChange={(e) => set(k, e.target.value)} className={cell(k)}>
      <option value="">{ph}</option>
      {[...new Set([...list, f[k]].filter(Boolean))].map((n) => (
        <option key={n} value={n}>
          {n}
        </option>
      ))}
    </select>
  );
  /** Sửa dự án: PM hiện tại + nút "Update PM" (bấm mới hiện ô chọn PM khác); tạo mới thì chọn trực tiếp. `locked` ⇒ nút khoá (mã Closed). */
  const [pmEditing, setPmEditing] = useState<Record<string, boolean>>({});
  const codesClosed = isEdit && mainCodesClosed(initial!);
  const pmBox = (key: string, value: string, reset: () => void, select: React.ReactNode, locked = false, lockTip = CLOSED_TIP) => {
    if (!isEdit || (pmEditing[key] && !locked))
      return isEdit ? (
        <span className="flex items-center gap-1.5 w-full">
          <span className="flex-1 min-w-0">{select}</span>
          <button
            type="button"
            onClick={() => {
              reset();
              setPmEditing((x) => ({ ...x, [key]: false }));
            }}
            className="shrink-0 p-1 rounded text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
            title="Huỷ đổi PM"
          >
            <X size={14} />
          </button>
        </span>
      ) : (
        select
      );
    return (
      <span className="flex items-center justify-between gap-2 w-full">
        <span className={value ? 'text-slate-800' : 'text-slate-400'}>{value || '—'}</span>
        <Btn icon={UserCog} className="h-7 !text-[12px] shrink-0" disabled={locked} title={locked ? lockTip : undefined} onClick={() => setPmEditing((x) => ({ ...x, [key]: true }))}>
          Update PM
        </Btn>
      </span>
    );
  };
  const pmField = (k: 'businessPm' | 'productionPm' | 'outsourcePm', select: React.ReactNode) => pmBox(k, (f[k] as string) || '', () => set(k, (initial![k] as string) || ''), select, codesClosed);
  /** Sửa dự án: PM của mã con — mã outsource chưa xoá & chưa bị từ chối, mã bảo hành đã cấp (chờ duyệt ⇒ khoá). */
  const subPms = useMemo(() => peopleOf(projects, (p) => [p.businessPm, p.productionPm, p.salesDirector, p.warranty?.pm, ...(p.outsourceCodes || []).map((o) => o.pm)]), [projects]);
  const pmSelect = (value: string, onChange: (v: string) => void, ph: string) => (
    <select value={value} onChange={(e) => onChange(e.target.value)} className={`${erp.inputFull} h-8`}>
      <option value="">{ph}</option>
      {[...new Set([...subPms, value].filter(Boolean))].map((n) => (
        <option key={n} value={n}>
          {n}
        </option>
      ))}
    </select>
  );
  const setOutPm = (code: string, pm: string) =>
    setF((prev) => ({ ...prev, outsourceCodes: (prev.outsourceCodes || []).map((o) => (!o.deletedAt && o.code === code ? { ...o, pm } : o)) }));
  const setWarPm = (pm: string) => setF((prev) => (prev.warranty ? { ...prev, warranty: { ...prev.warranty, pm } } : prev));
  const warPmRow: InfoItem = {
    label: 'PM bảo hành',
    value: isEdit && warrantyActive(f.warranty)
      ? pmBox(
                  'warranty',
                  f.warranty!.pm || `Mặc định GĐ khối (${f.salesDirector || '—'})`,
                  () => setWarPm(initial!.warranty?.pm || ''),
                  pmSelect(f.warranty!.pm, setWarPm, '— Mặc định GĐ khối —'),
                  // Chờ HOD duyệt ⇒ khoá đổi PM.
                  f.warranty!.state === 'Chờ HOD duyệt' || (!!f.warranty!.code && codeRecordStatus(initial!, f.warranty!.code) === 'Closed'),
                  f.warranty!.state === 'Chờ HOD duyệt' ? WAR_PM_LOCK_TIP : CLOSED_TIP,
                )
      : '',
  };
  const outPmRow = (o: BizOutsource): InfoItem => ({
    label: `PM ${o.code}`,
    value:
      o.state === 'Từ chối' ? (
              <span className="text-slate-500" title="Mã đã bị từ chối — chỉ xem">
                {o.pm || '—'} <span className="text-[11.5px] text-rose-600">(Từ chối)</span>
              </span>
            ) : (
              pmBox(
                `out:${o.code}`,
                o.pm,
                () => setOutPm(o.code, liveOutsource(initial!).find((x) => x.code === o.code)?.pm || ''),
                pmSelect(o.pm, (v) => setOutPm(o.code, v), '— Chọn PM outsource —'),
                codesClosed,
              )
            ),
  });
  const td = `${erp.td} bg-[#f3f6fa] text-slate-600 w-[30%] border-l-0`;
  const auto = <span className="text-slate-400 italic font-sans font-normal text-[12.5px]">Tự sinh sau khi GĐK duyệt</span>;
  // ---- cột Khối của từng mã ----
  /** Đã cấp mã ⇒ chỉ AM / Quản trị đổi khối thực hiện; chưa cấp mã ⇒ người đang nhập được chọn. */
  const canPickDiv = canSetExecDivision(role) || !isEdit || initial!.status === 'Chờ duyệt mã';
  const setDiv = (key: string, d: string) =>
    setF((prev) => {
      const next = { ...(prev.codeDivisions || {}) };
      if (d === defaultDivisionOf({ ...prev, codeDivisions: next }, key)) delete next[key];
      else next[key] = d;
      return { ...prev, codeDivisions: next };
    });
  const divPick = (key: string) => {
    const d = execDivisionOf(f, key);
    const closed = isEdit && !key.startsWith('.') && codeRecordStatus(initial!, key) === 'Closed';
    const tip = closed ? 'Mã đã Closed — không đổi khối' : !canPickDiv ? 'Người lập PAKD (AM) hoặc Quản trị được đổi' : d ? `HOD ${hodOfDivision(d)} duyệt onsite / OT / timesheet của mã này` : 'Chưa chọn thì theo khối dự án';
    return (
      <select value={d} disabled={closed || !canPickDiv} title={`Khối — ${tip}`} aria-label="Khối" onChange={(e) => setDiv(key, e.target.value)} className={`${erp.inputFull} h-7 disabled:bg-slate-100 disabled:text-slate-500 ${d && d !== f.division ? '!text-violet-700 font-semibold' : ''}`} data-testid={`form-div-${key}`}>
        {!d && <option value="">Theo khối dự án</option>}
        {DIVISIONS.map((x) => (
          <option key={x} value={x}>
            {x}
            {x === f.division ? ' (khối dự án)' : ''}
          </option>
        ))}
      </select>
    );
  };
  const formCode = (c: string, pendingKey: string): CodeCells => ({
    code: c ? <span className="font-mono font-bold text-[#1f5fa8]">{c}</span> : auto,
    div: divPick(c || pendingKey),
    tags: c && isEdit ? <RecordTag status={codeRecordStatus(initial!, c)} /> : undefined,
  });
  const formOuts = isEdit ? liveOutsource(initial!) : [];
  const warCode = isEdit && initial!.warranty?.state === 'Đã cấp mã' ? initial!.warranty.code || '' : '';

  return (
    <>
      {!embedded && (
      <ErpTitleBar
        onBack={onCancel}
        actions={
          <>
            {!isEdit && <RoleSelect role={role} onChange={onRoleChange} />}
            <Btn icon={X} onClick={onCancel}>
              Huỷ
            </Btn>
            <Btn variant="primary" icon={isEdit ? Save : Send} onClick={submit}>
              {isEdit ? 'Lưu thay đổi' : willIssue ? 'Tạo & cấp mã' : 'Gửi GĐK duyệt'}
            </Btn>
          </>
        }
        meta={[
          { label: 'Version', value: isEdit ? `v${initial!.version} → v${initial!.version + 1}` : 'Mới' },
          { label: 'Trạng thái', value: isEdit ? <ProjectStatus project={initial!} /> : <Tag cls="bg-slate-100 text-slate-600 border-slate-300">Đang soạn</Tag> },
          { label: 'Người tạo', value: f.creator || actor },
        ]}
      />
      )}

      {!isEdit && !embedded && (
        <div className="flex flex-wrap items-center gap-3 px-3 py-2 rounded-[4px] border border-[#bcd3f0] bg-[#eef4fb] text-[12.5px] text-slate-700">
          <Info size={15} className="text-[#1f5fa8] shrink-0" />
          <span className="flex-1 min-w-[240px]">
            <b className="text-[#1e3a5f]">Hướng dẫn quy trình: </b>
            {willIssue
              ? 'Giám đốc khối tạo → hệ thống cấp mã ngay (bỏ bước duyệt mã)'
              : 'AM / SM gửi yêu cầu → Giám đốc khối duyệt → hệ thống cấp Mã dự án / Mã KD / Mã SX'}
            {` → lập PAKD trong ${PAKD_DAYS} ngày → GĐ khối → Kế toán → BOD duyệt; quá hạn chưa qua bước Kế toán → dự án Pending.`}
          </span>
        </div>
      )}

      {touched && errList.length > 0 && (
        <div className="flex items-start gap-2 px-3 py-2 rounded-[4px] bg-rose-50 border border-rose-300 text-[12px] text-rose-700">
          <AlertCircle size={14} className="mt-0.5 shrink-0" />
          <span>
            <b>Còn {errList.length} thông tin cần bổ sung:</b> {errList.join(' · ')}
          </span>
        </div>
      )}

      {/* Mã dự án — cùng kiểu bảng với "Thông tin chi tiết dự án" */}
      <Panel title="Mã dự án" icon={Hash} noPad>
        <CodeGrid
          divWidth="172px"
          rows={[
            {
              label: 'Mã dự án',
              code: f.masterCode ? <span className="font-mono font-bold text-[#1f5fa8] text-[15px]">{f.masterCode}</span> : auto,
              div: (
                <span className="px-1 font-semibold text-slate-700" title="Khối dự án — chọn ở Thông tin chi tiết dự án">
                  {f.division || <span className="text-slate-400 font-normal">Chưa chọn</span>}
                </span>
              ),
              right: {
              label: req('Tên dự án'),
              value: (
                <>
                  <span className="flex items-center gap-1.5">
                    <input
                      value={f.name}
                      onChange={(e) => set('name', e.target.value)}
                      placeholder="Nhập tên dự án"
                      autoFocus={!isEdit}
                      className={`${cell('name')} flex-1 min-w-0 font-semibold`}
                    />
                    <button
                      type="button"
                      onClick={() => set('isKey', !f.isKey)}
                      title="Đánh dấu dự án trọng điểm"
                      className={`shrink-0 inline-flex items-center gap-1 h-8 px-2 rounded-[3px] border text-[12px] font-semibold cursor-pointer whitespace-nowrap ${
                        f.isKey ? 'bg-amber-50 border-amber-400 text-amber-700' : 'bg-white border-slate-300 text-slate-500 hover:border-amber-400'
                      }`}
                    >
                      <Star size={13} className={f.isKey ? 'fill-amber-400 text-amber-500' : ''} /> KEY
                    </button>
                  </span>
                  {errText('name')}
                </>
              ),
              },
            },
            { label: 'Mã kinh doanh', ...formCode(f.businessCode, PENDING_KD), right: { label: 'PM kinh doanh', value: pmField('businessPm', personSelect('businessPm', bizPms, '— Chọn PM kinh doanh —')) } },
            { label: 'Mã sản xuất', ...formCode(f.productionCode, PENDING_SX), right: { label: 'PM sản xuất', value: pmField('productionPm', personSelect('productionPm', prodPms, '— Chọn PM sản xuất —')) } },
            {
              label: 'Mã bảo hành',
              ...(warCode
                ? formCode(warCode, warCode)
                : {
                    code: (
                      <span className="text-slate-400 italic text-[12.5px]">
                        {isEdit ? `${warrantyText(initial!)} — tạo ở khối Mã dự án (chỉ khi dự án Đóng)` : 'Tạo sau khi dự án Đóng'}
                      </span>
                    ),
                  }),
              right: warPmRow,
            },
            ...formOuts.map((o, i) => ({
              label: `Mã outsource${formOuts.length > 1 ? ` ${i + 1}` : ''}`,
              ...(o.state === 'Từ chối' ? { code: <span className="font-mono text-slate-500">{o.code}</span>, tags: <span className="text-[11.5px] text-rose-600">Từ chối</span> } : { ...formCode(o.code, o.code), ...(o.state === 'Chờ HOD duyệt' ? { tags: <Tag cls="bg-amber-50 text-amber-700 border-amber-300">Chờ HOD duyệt</Tag> } : {}) }),
              right: outPmRow((f.outsourceCodes || []).find((x) => !x.deletedAt && x.code === o.code) || o),
            })),
            {
              label: formOuts.length ? 'Mã outsource mới' : 'Mã outsource',
              code: (
                <span className="text-slate-400 italic text-[12.5px]">
                  {isEdit ? formOuts.length >= MAX_OUTSOURCE ? `Đã đủ ${MAX_OUTSOURCE} mã outsource` : `${formOuts.length ? 'Tạo' : 'Chưa có — tạo'} / sửa ở khối Mã dự án sau khi lưu` : `Tạo sau khi được cấp mã (tối đa ${MAX_OUTSOURCE} mã)`}
                </span>
              ),
              right: {
              label: 'PM outsource',
              value: pmField(
                'outsourcePm',
                <select value={f.outsourcePm || ''} onChange={(e) => set('outsourcePm', e.target.value)} className={`${erp.inputFull} h-8`} title="Gán mặc định cho mã outsource khi được tạo">
                  <option value="">— Chọn PM outsource —</option>
                  {[...new Set([...bizPms, ...prodPms, f.outsourcePm || ''].filter(Boolean))].sort((a, b) => a.localeCompare(b, 'vi')).map((n) => (
                    <option key={n} value={n}>
                      {n}
                    </option>
                  ))}
                </select>,
              ),
            },
            },
          ]}
        />
      </Panel>

      <div className="space-y-3">
        <Panel title="Thông tin chi tiết dự án" icon={Building2} noPad>
          <InfoGrid
            left={[
                {
                  label: req('Khối'),
                  value: (
                    <>
                      <select value={f.division} onChange={(e) => set('division', e.target.value)} className={cell('division')}>
                        <option value="">— Chọn khối —</option>
                        {DIVISIONS.map((d) => (
                          <option key={d}>{d}</option>
                        ))}
                      </select>
                      {errText('division')}
                    </>
                  ),
                },
                {
                  label: req('Loại dự án'),
                  value: (
                    <>
                      <select value={f.projectType} onChange={(e) => set('projectType', e.target.value)} className={cell('projectType')}>
                        <option value="">— Chọn loại dự án —</option>
                        {PROJECT_TYPES.map((t) => (
                          <option key={t}>{t}</option>
                        ))}
                      </select>
                      {errText('projectType')}
                    </>
                  ),
                },
                {
                  label: req('Tên khách hàng'),
                  value: (
                    <>
                      <div className="flex items-center gap-1.5">
                        <select value={f.customerCode} onChange={(e) => pickCustomer(e.target.value)} className={`${cell('customerCode')} flex-1 min-w-0`}>
                          <option value="">— Chọn khách hàng —</option>
                          {customers.map((c) => (
                            <option key={c.code} value={c.code}>
                              {c.name}
                            </option>
                          ))}
                        </select>
                        <button
                          type="button"
                          onClick={() => {
                            setNc(EMPTY_NC);
                            setNcTouched(false);
                            setAdding(true);
                          }}
                          className="shrink-0 inline-flex items-center gap-0.5 text-[12px] font-semibold text-[#1f7ae0] hover:underline cursor-pointer"
                          title="Thêm khách hàng mới"
                        >
                          <Plus size={13} /> Mới
                        </button>
                      </div>
                      {errText('customerCode')}
                    </>
                  ),
                },
                { label: 'Mã khách hàng', value: f.customerCode ? <span className="font-mono">{f.customerCode}</span> : <span className="text-slate-400 text-[12.5px]">Theo khách hàng</span> },
                {
                  label: 'Thời gian',
                  value: (
                    <>
                      <div className="flex items-center gap-1.5">
                        <input type="date" value={f.startDate} onChange={(e) => set('startDate', e.target.value)} className={`${cell('startDate')} min-w-0 flex-1 !px-1.5 text-[12.5px]`} />
                        <span className="text-slate-400">→</span>
                        <input type="date" value={f.endDate} onChange={(e) => set('endDate', e.target.value)} className={`${cell('endDate')} min-w-0 flex-1 !px-1.5 text-[12.5px]`} />
                      </div>
                      {errText('endDate')}
                    </>
                  ),
                },
              ]}
            right={[
                { label: 'Giám đốc kinh doanh', value: personSelect('businessDirector', directors, '— Chọn GĐKD —') },
                { label: 'Giám đốc khối', value: personSelect('salesDirector', directors, '— Chọn GĐ khối —') },
                {
                  label: 'AM',
                  value: (
                    <>
                      <select value="" onChange={(e) => e.target.value && set('am', [...f.am, e.target.value])} className={`${erp.inputFull} h-8`}>
                        <option value="">{f.am.length ? '— Thêm AM —' : '— Chọn AM —'}</option>
                        {amPeople
                          .filter((n) => !f.am.includes(n))
                          .map((n) => (
                            <option key={n} value={n}>
                              {n}
                            </option>
                          ))}
                      </select>
                      {f.am.length > 0 && (
                        <div className="flex flex-wrap gap-1 mt-1">
                          {f.am.map((n) => (
                            <span key={n} className="inline-flex items-center gap-1 pl-2 pr-1 py-[1px] rounded-[3px] bg-[#eaf2fc] border border-[#bcd3f0] text-[12px] text-[#1e3a5f]">
                              {n}
                              <button type="button" title={`Bỏ ${n}`} onClick={() => set('am', f.am.filter((x) => x !== n))} className="p-0.5 rounded hover:bg-[#d3e3f7] text-slate-500 cursor-pointer">
                                <X size={11} />
                              </button>
                            </span>
                          ))}
                        </div>
                      )}
                    </>
                  ),
                },
                { label: 'Người tạo', value: f.creator || actor },
                {
                  label: 'Ghi chú',
                  value: <input value={f.note || ''} onChange={(e) => set('note', e.target.value)} placeholder="Ghi chú (nếu có)" className={`${erp.inputFull} h-8`} />,
                },
              ]}
          />
        </Panel>

        <Panel title="Hợp đồng & tài liệu" icon={FileSignature} noPad>
          <div className="grid grid-cols-1 md:grid-cols-2 divide-y md:divide-y-0 md:divide-x divide-slate-200">
            <div className="px-3 py-2.5">
              <p className="text-[11px] font-bold uppercase tracking-wide text-slate-500 mb-1.5">Hợp đồng</p>
              <div className="flex items-start gap-2.5">
                <span className={`mt-0.5 w-8 h-8 shrink-0 rounded-full flex items-center justify-center ${f.contractSigned ? 'bg-emerald-50 text-emerald-700' : 'bg-slate-100 text-slate-500'}`}>
                  <FileSignature size={15} />
                </span>
                <div className="min-w-0 flex-1">
                  {f.contractSigned ? <Tag cls="bg-emerald-50 text-emerald-700 border-emerald-300">Đã ký</Tag> : <Tag cls="bg-slate-100 text-slate-600 border-slate-300">Chưa ký</Tag>}
                  <p className="text-[12.5px] text-slate-600 mt-1">
                    {initial?.contract ? `Số ${initial.contract.number} · ký ${dmy(initial.contract.signDate)}` : 'Cập nhật ký hợp đồng trên màn chi tiết sau khi dự án được cấp mã.'}
                  </p>
                </div>
              </div>
            </div>
            <div className="px-3 py-2.5">
              <p className="text-[11px] font-bold uppercase tracking-wide text-slate-500 mb-1.5">Tài liệu đính kèm ({files.length})</p>
              <AttachmentList compact files={files} label="Đính kèm tài liệu" onAdd={(added) => setFiles((x) => [...x, ...added])} onRemove={(id) => setFiles((x) => x.filter((y) => y.id !== id))} />
            </div>
          </div>
        </Panel>
      </div>

      {!isEdit && !embedded && (
        <Panel title="Lập phương án kinh doanh (PAKD)" icon={ClipboardCheck}>
          <div className="flex items-center gap-2.5 text-[12.5px] text-slate-500 py-3 justify-center text-center">
            <Info size={15} className="text-slate-400 shrink-0" />
            <span>
              {willIssue
                ? `Phần nhập PAKD mở ngay sau khi tạo — SM / Giám đốc khối có ${PAKD_DAYS} ngày kể từ ngày cấp mã để có PAKD được Kế toán duyệt.`
                : `Phần nhập PAKD mở sau khi Giám đốc khối duyệt — SM / Giám đốc khối có ${PAKD_DAYS} ngày kể từ ngày duyệt để có PAKD được Kế toán duyệt.`}
            </span>
          </div>
        </Panel>
      )}

      {/* Popup thêm khách hàng mới */}
      <AnimatePresence>
        {adding && (
          <div className="fixed inset-0 z-[110] flex items-center justify-center p-4">
            <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={() => setAdding(false)} className="absolute inset-0 bg-black/40" />
            <motion.div
              initial={{ scale: 0.97, opacity: 0, y: 12 }}
              animate={{ scale: 1, opacity: 1, y: 0 }}
              exit={{ scale: 0.97, opacity: 0, y: 12 }}
              className="relative bg-white w-full max-w-2xl rounded-[6px] border border-slate-300 shadow-2xl z-10"
              onKeyDown={(e) => {
                if (e.key === 'Enter' && (e.target as HTMLElement).tagName !== 'TEXTAREA') addCustomer();
                if (e.key === 'Escape') setAdding(false);
              }}
            >
              <div className="flex items-center justify-between px-5 py-3 border-b border-slate-200">
                <h3 className="text-[16px] font-bold text-slate-800">Thêm khách hàng</h3>
                <button type="button" onClick={() => setAdding(false)} className="p-1 rounded text-slate-500 hover:bg-slate-100 cursor-pointer" title="Đóng">
                  <X size={18} />
                </button>
              </div>
              <div className="px-5 py-4 grid grid-cols-1 sm:grid-cols-2 gap-x-5 gap-y-3 text-[13px]">
                {(() => {
                  const lab = (t: string, req?: boolean) => (
                    <span className="block font-semibold text-slate-700 mb-1">
                      {t}
                      {req && <span className="text-rose-500"> *</span>}
                    </span>
                  );
                  const inp = (bad?: string) => `${erp.inputFull} h-9 ${ncTouched && bad ? '!border-rose-400 bg-rose-50/40' : ''}`;
                  const msg = (m?: string) => ncTouched && m && <span className="block text-[11.5px] text-rose-600 mt-0.5">{m}</span>;
                  return (
                    <>
                      <div className="sm:col-span-2 flex items-start gap-5">
                        <label className="flex-1 min-w-0">
                          {lab('Tên khách hàng', true)}
                          <input autoFocus value={nc.name} onChange={(e) => setNc((v) => ({ ...v, name: e.target.value }))} placeholder="Nhập tên khách hàng" className={inp(ncNameErr)} />
                          {msg(ncNameErr)}
                        </label>
                        <label className="shrink-0 flex flex-col items-start cursor-pointer">
                          {lab('Nội bộ')}
                          <input type="checkbox" checked={nc.internal} onChange={(e) => setNc((v) => ({ ...v, internal: e.target.checked }))} className="w-5 h-5 mt-1.5 accent-[#1f5fa8] cursor-pointer" />
                        </label>
                      </div>
                      <label>
                        {lab('Mã KH', true)}
                        <input
                          value={nc.code}
                          maxLength={3}
                          onChange={(e) => setNc((v) => ({ ...v, code: e.target.value.toUpperCase().replace(/\s/g, '') }))}
                          placeholder="VD: VCB, 022 (đúng 3 ký tự, viết liền, không dấu)"
                          className={`${inp(ncCodeErr)} font-mono uppercase placeholder:font-sans placeholder:normal-case`}
                        />
                        {msg(ncCodeErr)}
                      </label>
                      <label>
                        {lab('Địa chỉ')}
                        <input value={nc.address} onChange={(e) => setNc((v) => ({ ...v, address: e.target.value }))} placeholder="Nhập địa chỉ" className={inp()} />
                      </label>
                      <label>
                        {lab('Email')}
                        <input type="email" value={nc.email} onChange={(e) => setNc((v) => ({ ...v, email: e.target.value }))} placeholder="Nhập email" className={inp(ncEmailErr)} />
                        {msg(ncEmailErr)}
                      </label>
                      <label>
                        {lab('Số điện thoại')}
                        <input value={nc.phone} onChange={(e) => setNc((v) => ({ ...v, phone: e.target.value }))} placeholder="Nhập số điện thoại" className={inp()} />
                      </label>
                      <label className="sm:col-span-2">
                        {lab('Mô tả')}
                        <textarea value={nc.description} onChange={(e) => setNc((v) => ({ ...v, description: e.target.value }))} rows={3} placeholder="Nhập mô tả" className={`${erp.inputFull} h-auto py-1.5`} />
                      </label>
                    </>
                  );
                })()}
              </div>
              <div className="flex justify-end gap-2 px-5 pb-4">
                <Btn onClick={() => setAdding(false)}>Huỷ</Btn>
                <Btn variant="primary" icon={Save} onClick={addCustomer}>
                  Lưu
                </Btn>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      <div className="flex justify-end gap-2">
        <Btn icon={X} onClick={onCancel}>
          Huỷ
        </Btn>
        <Btn variant="primary" icon={isEdit ? Save : Send} onClick={submit}>
          {isEdit ? 'Lưu thay đổi' : willIssue ? 'Tạo & cấp mã' : 'Gửi GĐK duyệt'}
        </Btn>
      </div>
    </>
  );
};
