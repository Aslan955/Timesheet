/**
 * BusinessProjectContext — dữ liệu dùng chung cho module "Dự án kinh doanh" (PAKD).
 *
 * Luồng mới:
 *   1. Người dùng tạo dự án → khai báo THÔNG TIN DỰ ÁN (màn BusinessProjectPage).
 *   2. Import KẾ HOẠCH THEO THÁNG của dự án từ file Excel (`plan`) — mỗi tháng gồm
 *      Doanh thu dự kiến · Thu dự kiến · Chi dự kiến (tách SX / KD) · Khối lượng công việc.
 *   3. Kế toán import SỐ THỰC TẾ THEO THÁNG (`actual`) — cùng cấu trúc với kế hoạch.
 *   4. Kế toán import SỔ CHI TIẾT toàn công ty (`ledger`): Dòng tiền thu (sổ tiền gửi ngân hàng) và
 *      Chi thực tế (theo mã dự án). Mỗi dòng ghép vào dự án theo mã → cộng dồn thành Thu thực tế /
 *      Chi thực tế SX, KD, Chi phí chung của dự án trong tháng; bấm vào con số để xem các dòng chi tiết.
 *      Chi phí thực tế của dự án = Sản xuất + CP bán hàng + Chi phí chung (sổ Chi thực tế)
 *                                 + Chi phí quản lý (sổ Chi phí quản lý) + Chi phí phân bổ (sổ Chi phí vận hành).
 *   → Màn "Báo cáo hiệu quả dự án" so sánh kế hoạch vs thực tế (BizReportPage).
 *
 * Mã dự án: Master = <mã KH>.<số thứ tự 3 chữ số>, Mã KD = Master.1, Mã SX = Master.2.
 * Đơn vị tiền: VNĐ (cả thông tin dự án và kế hoạch theo tháng).
 */
import React, { createContext, useContext, useEffect, useState } from 'react';
import { PakdFormData, pakdMonthlyPlan, pakdTotals, syncContractToPakd } from './pakd';
import { ctActions, effectiveOf, isLiquidated } from './contractStore';
import type { JvShare } from './jvPartnerStore';

export const DIVISIONS = ['G1', 'G2', 'G3', 'G4', 'BFSI', 'GPDV', 'Health Care']; // thêm khối Health Care — anh Nam 30/12/2026
export const PROJECT_TYPES = ['Fixed Cost', 'Time & Material', 'ODC', 'Cho thuê lao động', 'Nội bộ'];

/**
 * Vòng đời dự án:
 *   AM / SM (Giám đốc kinh doanh) / GĐK tạo dự án → Chờ duyệt mã → (GĐK duyệt → hệ thống sinh Mã dự án / KD / SX) → Chưa có PAKD
 *   (GĐK tự tạo → mã được cấp ngay, bỏ bước duyệt)
 *   → (lập & nộp PAKD trong PAKD_DAYS ngày) → PAKD chờ duyệt → (GĐ khối → Kế toán (CFO) → BOD duyệt → V1) → Đang thực hiện → Đóng (Kết thúc dự án)
 *   → (cấp mã bảo hành .3) → Bảo hành (lập PAKD bảo hành V(n+1), duyệt như bản đầu, không hạn 30 ngày) → Đang thực hiện (giai đoạn bảo hành) → Đóng.
 *   Bản ghi dự án IMIS của mã đang hoạt động theo trạng thái dự án (recordStatusOf); Đóng ⇒ Closed + Jira pending; mở lại ⇒ Jira reopen.
 * Chuỗi duyệt PAKD (mọi bản: đầu, điều chỉnh, bảo hành): Chờ GĐ khối → Chờ Kế toán → Chờ BOD → Đã duyệt.
 *   Lập = duyệt luôn bước của vai cao nhất (BOD ⇒ Đã duyệt; CFO ⇒ chờ BOD; GĐK ⇒ chờ CFO; SM / AM ⇒ chờ GĐ khối).
 *   Người duyệt sửa được bản đang ở chân mình ("Gửi" = duyệt bước đó). Từ chối (bắt buộc lý do) ⇒ cấp liền trước duyệt lại;
 *   GĐ khối từ chối ⇒ SM / AM sửa và gửi lại. BOD duyệt thẳng được bản đang chờ Kế toán.
 * Hết PAKD_DAYS ngày mà PAKD chưa qua bước Kế toán → tự động "Pending" (mở lại → hạn PAKD_DAYS ngày mới).
 * Dự án đã duyệt: bấm "Sửa" → sửa trực tiếp thông tin cơ bản trên màn chi tiết (AM / SM / GĐK); "Sửa PAKD" ngay trên khung PAKD → bản điều chỉnh đi lại chuỗi duyệt;
 *   mỗi lần BOD duyệt sinh phiên bản mới V2, V3…
 * Mã con: KD .1 · SX .2 · bảo hành [Mã tổng].3 (tối đa 1, chỉ khi Đóng, GĐK duyệt, không xoá) · outsource [Mã SX].1…5 (GĐK duyệt; số đã xoá được dùng lại).
 */
export type BizStatus = 'Chờ duyệt mã' | 'Chưa có PAKD' | 'PAKD chờ duyệt' | 'Reject' | 'Đang thực hiện' | 'Kết thúc' | 'Bảo hành' | 'Pending';
export const BIZ_STATUSES: BizStatus[] = ['Chờ duyệt mã', 'Chưa có PAKD', 'PAKD chờ duyệt', 'Reject', 'Đang thực hiện', 'Kết thúc', 'Bảo hành', 'Pending'];
/** Nhãn hiển thị — khoá 'Kết thúc' hiện là "Đóng" (giữ khoá cũ vì WorkflowDrawer / ProjectTracker so sánh literal). */
export const bizStatusLabel = (s: BizStatus) => (s === 'Kết thúc' ? 'Đóng' : s);
/** Dự án đã Đóng (không tính "Bảo hành" — đang lập / duyệt PAKD bảo hành). */
export const isProjectClosed = (p: Pick<BizProject, 'status'>) => p.status === 'Kết thúc';
/** Đã cấp mã bảo hành ⇒ dự án ở giai đoạn bảo hành (chạy trên mã .3). */
export const inWarrantyPhase = (p: Pick<BizProject, 'warranty'>) => p.warranty?.state === 'Đã cấp mã';
/** Bản ghi dự án KD / SX / outsource Closed: dự án Đóng / Bảo hành, hoặc đã sang giai đoạn bảo hành. */
export const mainCodesClosed = (p: Pick<BizProject, 'status' | 'warranty'>) => p.status === 'Kết thúc' || p.status === 'Bảo hành' || inWarrantyPhase(p);
/** Vai trò được tạo dự án / sửa thông tin cơ bản. */
export const canCreateProject = (role: BizRole) => role === 'AM' || role === 'SM' || role === 'GĐK';
/** Vai trò được lập PAKD (bản đầu, điều chỉnh, bảo hành) — trạng thái sau khi gửi theo vai cao nhất. AM mặc định chỉ xem (D-21, D-28). */
export const canLapPakd = (role: BizRole) => role === 'SM' || role === 'GĐK' || role === 'CFO' || role === 'BOD';
/** Vai trò xem được khối PAKD: người lập + người duyệt + AM. */
export const canViewPakd = (role: BizRole) => role === 'AM' || canLapPakd(role);
/** Đã chốt 04/11 + D-25 (30/11): mở lại dự án Pending / Đóng — CFO, GĐKD (SM), GĐ khối và quản trị. */
export const canReopen = (role: BizRole) => role === 'CFO' || role === 'SM' || role === 'GĐK' || role === 'QT';
/** Đã chốt 04/11: dự án Pending khoá duyệt / từ chối / sửa / gửi PAKD — phải Mở lại trước. */
export const isPakdLocked = (p: Pick<BizProject, 'status'>) => p.status === 'Pending';
export const PAKD_LOCKED_TIP = 'Dự án đang Pending — Mở lại trước';
/** Số phiên bản PAKD kế tiếp = số bản đã được duyệt + 1 (V1, V2, V3… sinh khi BOD duyệt). */
export const nextPakdVersion = (p: Pick<BizProject, 'pakd'>) => p.pakd.filter((v) => v.state === 'Đã duyệt').length + 1;
/** Số ngày (kể từ ngày cấp mã / mở lại) để PAKD qua bước Kế toán, quá hạn → Pending. */
export const PAKD_DAYS = 30;
/** Chỉ xoá được dự án khi Giám đốc khối chưa duyệt (trạng thái "Chờ duyệt mã"). Đã duyệt / đã cấp mã thì không xoá được. */
export const canDeleteProject = (p: Pick<BizProject, 'status'>) => p.status === 'Chờ duyệt mã';

/** Vai trò trong quy trình (chưa có đăng nhập — chọn trên màn để thao tác thử). */
export type BizRole = 'AM' | 'GĐK' | 'SM' | 'PM' | 'CFO' | 'BOD' | 'QT';
export const BIZ_ROLES: { key: BizRole; label: string }[] = [
  { key: 'AM', label: 'AM (tạo yêu cầu cấp mã, xem PAKD)' },
  { key: 'SM', label: 'Giám đốc kinh doanh (SM)' },
  { key: 'GĐK', label: 'GĐK (duyệt mã, duyệt PAKD bước 1)' },
  { key: 'CFO', label: 'Kế toán (CFO)' },
  { key: 'BOD', label: 'BOD (duyệt PAKD bước cuối)' },
  { key: 'QT', label: 'Quản trị (xem, mở lại dự án)' },
];

/** Bước duyệt PAKD: GĐ khối → Kế toán (CFO) → BOD. */
export type PakdStep = 'GĐK' | 'CFO' | 'BOD';
export const PAKD_STEP_LABEL: Record<PakdStep, string> = { GĐK: 'GĐ khối', CFO: 'Kế toán', BOD: 'BOD' };
/** 1 phiên bản PAKD nộp duyệt. */
export type PakdState = 'Chờ GĐK' | 'Chờ CFO' | 'Chờ BOD' | 'Đã duyệt' | 'Từ chối';
export interface PakdVersion {
  version: number;
  submittedAt: string; // YYYY-MM-DD
  submittedBy: string;
  state: PakdState;
  /** Bước đã từ chối (state = 'Từ chối'); thiếu ⇒ coi như GĐ khối từ chối. */
  rejectedStep?: PakdStep;
  decidedAt?: string; // ngày duyệt / từ chối cuối cùng
  decidedBy?: string;
  note?: string;
  /** Bản điều chỉnh PAKD sau khi dự án đã được duyệt. */
  adjust?: boolean;
  /** PAKD bảo hành — lập ở trạng thái "Bảo hành" sau khi cấp mã .3. */
  warranty?: boolean;
  /** Thông tin HĐ trên PAKD lúc nộp, ghi khi hợp đồng đổi lần đầu sau khi nộp (D-17). */
  contractBase?: PakdContractInfo;
  contractChangedAt?: string;
  contractChangedBy?: string;
}
/** Phần thông tin hợp đồng trên Mục 1, 2 của PAKD. */
export interface PakdContractInfo {
  state: string;
  number: string;
  signDate: string;
  value: number;
  startMonth: string;
  endMonth: string;
}
/** Hợp đồng đã thanh lý: bản điều chỉnh chỉ đổi được chi phí; Mục 1, 2, 3 lấy lại theo bản đang áp dụng, kể cả bản đã soạn / nộp trước khi thanh lý (D-33). */
export const lockLiquidated = (p: BizProject, f: PakdFormData): PakdFormData =>
  p.pakdForm && isLiquidated(p.id) ? { ...p.pakdForm, costs: f.costs, phases: f.phases, savedAt: f.savedAt, savedBy: f.savedBy } : f;
/** Bản đang dùng để duyệt: điều chỉnh ⇒ pakdDraft; còn lại ⇒ pakdForm; dữ liệu cũ chưa có form ⇒ lấy theo dự án. */
export const pakdContractInfo = (p: BizProject, v: PakdVersion): PakdContractInfo => {
  const f = v.adjust ? p.pakdDraft && lockLiquidated(p, p.pakdDraft) : p.pakdForm;
  const signed = f ? f.contractState === 'Đã ký' : p.contractSigned;
  return f
    ? { state: f.contractState, number: f.contractNo, signDate: f.contractDate, value: signed ? f.contractValue : f.expectedValue, startMonth: f.startMonth, endMonth: f.endMonth }
    : {
        state: signed ? 'Đã ký' : 'Chưa ký',
        number: p.contract?.number || '',
        signDate: p.contract?.signDate || '',
        value: p.contract?.value ?? p.expectedRevenue,
        startMonth: (p.contract?.from || p.startDate || '').slice(0, 7),
        endMonth: (p.contract?.to || p.endDate || '').slice(0, 7),
      };
};
/** Các mục hợp đồng đổi sau khi nộp (so với lúc nộp); đổi về như cũ ⇒ rỗng. */
export const pakdContractChanges = (p: BizProject, v?: PakdVersion): { key: keyof PakdContractInfo; from: string | number; to: string | number }[] => {
  if (!v?.contractBase) return [];
  const cur = pakdContractInfo(p, v);
  const base = v.contractBase;
  return (Object.keys(base) as (keyof PakdContractInfo)[]).filter((k) => base[k] !== cur[k]).map((key) => ({ key, from: base[key], to: cur[key] }));
};
/** Vai trò được lập bản điều chỉnh PAKD khi dự án đang thực hiện. */
export const canAdjustPakd = canLapPakd;
export const latestPakd = (p: Pick<BizProject, 'pakd'>) => p.pakd[p.pakd.length - 1] as PakdVersion | undefined;
export const isPakdPending = (v?: PakdVersion) => v?.state === 'Chờ GĐK' || v?.state === 'Chờ CFO' || v?.state === 'Chờ BOD';
/** Bước đang chờ duyệt. */
const WAIT: Record<PakdStep, PakdState> = { GĐK: 'Chờ GĐK', CFO: 'Chờ CFO', BOD: 'Chờ BOD' };
export const pendingStep = (v?: PakdVersion): PakdStep | null => (v?.state === 'Chờ GĐK' ? 'GĐK' : v?.state === 'Chờ CFO' ? 'CFO' : v?.state === 'Chờ BOD' ? 'BOD' : null);
const rejectedStepOf = (v: PakdVersion): PakdStep => v.rejectedStep || 'GĐK';
const PREV_STEP: Record<PakdStep, PakdStep | null> = { GĐK: null, CFO: 'GĐK', BOD: 'CFO' };
/** Vai trò phải quyết định bản này: chờ bước X ⇒ X; bị trả về ⇒ cấp liền trước duyệt lại; GĐ khối từ chối ⇒ không ai (SM / AM sửa). */
export const pendingRole = (v?: PakdVersion): BizRole | null =>
  !v ? null : isPakdPending(v) ? pendingStep(v) : v.state === 'Từ chối' ? PREV_STEP[rejectedStepOf(v)] : null;
/** Bản bị trả về chờ cấp liền trước duyệt lại (BOD / Kế toán từ chối). */
export const isPakdReturned = (v?: PakdVersion) => v?.state === 'Từ chối' && !!PREV_STEP[rejectedStepOf(v)];
/** Được Duyệt / Từ chối: đúng vai đang chờ, hoặc BOD duyệt thẳng bản chờ Kế toán. */
export const canDecidePakd = (v: PakdVersion | undefined, role: BizRole) => !!v && (pendingRole(v) === role || (role === 'BOD' && v.state === 'Chờ CFO'));
/** Duyệt ⇒ trạng thái kế tiếp (bị trả về ⇒ quay lại chờ bước đã từ chối). */
export const pakdApproveTo = (v: PakdVersion, role: BizRole): PakdState =>
  v.state === 'Từ chối' ? WAIT[rejectedStepOf(v)] : v.state === 'Chờ GĐK' ? 'Chờ CFO' : v.state === 'Chờ CFO' && role !== 'BOD' ? 'Chờ BOD' : 'Đã duyệt';
/** Từ chối ⇒ bước ghi nhận từ chối (BOD từ chối bản chờ Kế toán tính là bước Kế toán). */
export const pakdRejectStep = (v: PakdVersion): PakdStep => (v.state === 'Từ chối' ? PREV_STEP[rejectedStepOf(v)] || 'GĐK' : pendingStep(v) || 'GĐK');
/** Lập / gửi lại = duyệt luôn bước của vai cao nhất. */
export const pakdEntryState = (role: BizRole): PakdState => (role === 'BOD' ? 'Đã duyệt' : role === 'CFO' ? 'Chờ BOD' : role === 'GĐK' ? 'Chờ CFO' : 'Chờ GĐK');
/** Sửa bản đang làm: chưa có ⇒ người lập; chờ bước X ⇒ vai X; bị trả về ⇒ cấp liền trước; GĐ khối từ chối ⇒ SM. */
export const canEditPakdVersion = (v: PakdVersion | undefined, role: BizRole) =>
  !v ? canLapPakd(role) : v.state === 'Từ chối' && !isPakdReturned(v) ? role === 'SM' : (isPakdPending(v) || isPakdReturned(v)) && pendingRole(v) === role;
/** Người duyệt sửa ở chân mình ⇒ "Gửi" = duyệt bước đó (giữ bản, không thêm bản mới). */
export const isApproverEdit = (v: PakdVersion | undefined, role: BizRole) => !!v && (isPakdPending(v) || isPakdReturned(v)) && canEditPakdVersion(v, role);
/** Trạng thái sau khi bấm "Gửi". */
export const pakdSubmitTarget = (v: PakdVersion | undefined, role: BizRole): PakdState => (isApproverEdit(v, role) ? pakdApproveTo(v!, role) : pakdEntryState(role));
/** Nhãn trạng thái bản PAKD: "Chờ GĐ khối duyệt" / "Kế toán từ chối"… */
export const pakdStateLabel = (v?: PakdVersion) =>
  !v ? 'Chưa có PAKD' : isPakdPending(v) ? `Chờ ${PAKD_STEP_LABEL[pendingStep(v)!]} duyệt` : v.state === 'Từ chối' ? `${PAKD_STEP_LABEL[rejectedStepOf(v)]} từ chối` : v.state;
/** Nhãn đích sau khi gửi / duyệt. */
export const pakdTargetLabel = (s: PakdState) => pakdStateLabel({ state: s } as PakdVersion);
/** Bản đang chờ ai: "GĐ khối duyệt" / "Kế toán duyệt lại" / "SM / AM sửa và gửi lại". */
export const pakdWaitingText = (v?: PakdVersion) =>
  !v ? '' : isPakdPending(v) ? `${PAKD_STEP_LABEL[pendingStep(v)!]} duyệt` : isPakdReturned(v) ? `${PAKD_STEP_LABEL[pendingRole(v) as PakdStep]} duyệt lại` : v.state === 'Từ chối' ? 'SM / AM sửa và gửi lại' : '';
/** Bản PAKD đang làm của chu kỳ hiện tại (bản đầu / điều chỉnh / bảo hành chưa duyệt xong); không có ⇒ undefined. */
export const workingPakd = (p: Pick<BizProject, 'pakd' | 'status'>): PakdVersion | undefined => {
  const last = latestPakd(p);
  if (!last || last.state === 'Đã duyệt') return undefined;
  if (p.status === 'Bảo hành') return last.warranty ? last : undefined;
  if (p.status === 'Đang thực hiện') return last.adjust ? last : undefined;
  return p.status === 'Kết thúc' ? undefined : last;
};
/** Trạng thái dự án theo bản PAKD: đã duyệt ⇒ Đang thực hiện; bảo hành ⇒ Bảo hành; điều chỉnh ⇒ giữ Đang thực hiện; bản đầu ⇒ PAKD chờ duyệt / Reject. */
export const statusAfterPakd = (p: Pick<BizProject, 'status'>, v: PakdVersion): BizStatus =>
  v.state === 'Đã duyệt' || v.adjust ? 'Đang thực hiện' : v.warranty ? 'Bảo hành' : p.status === 'Pending' ? 'Pending' : v.state === 'Từ chối' ? 'Reject' : 'PAKD chờ duyệt';
/** Đã qua bước Kế toán: có bản đã duyệt, bản đang chờ BOD hoặc BOD từ chối. */
export const passedAccountant = (p: Pick<BizProject, 'pakd'>) => {
  const last = latestPakd(p);
  return p.pakd.some((v) => v.state === 'Đã duyệt') || last?.state === 'Chờ BOD' || (last?.state === 'Từ chối' && last.rejectedStep === 'BOD');
};

// ==========================================================================
// Đóng dự án — AM yêu cầu ⇒ GĐ khối ⇒ Kế toán ⇒ BOD (GĐ khối / GĐKD yêu cầu ⇒ bỏ qua bước GĐ khối)
// ==========================================================================
export type CloseState = 'Chờ GĐK' | 'Chờ CFO' | 'Chờ BOD' | 'Đã duyệt' | 'Từ chối';
export interface CloseStepLog {
  step: 'Yêu cầu' | PakdStep;
  by: string;
  at: string; // ISO
  approve: boolean;
  note?: string;
}
/** Đánh giá tổng kết dự án — người yêu cầu đóng bắt buộc nhập đủ 4 mục. */
export interface CloseReview {
  strengths: string;
  weaknesses: string;
  advantages: string;
  difficulties: string;
}
export const CLOSE_REVIEW_FIELDS: { key: keyof CloseReview; label: string; hint: string }[] = [
  { key: 'strengths', label: 'Ưu điểm', hint: 'Những điểm làm tốt của dự án…' },
  { key: 'weaknesses', label: 'Nhược điểm', hint: 'Những điểm chưa tốt, cần rút kinh nghiệm…' },
  { key: 'advantages', label: 'Thuận lợi', hint: 'Yếu tố khách quan / chủ quan hỗ trợ dự án…' },
  { key: 'difficulties', label: 'Khó khăn', hint: 'Vướng mắc, rủi ro đã gặp và cách xử lý…' },
];
export const closeReviewMissing = (r: Partial<CloseReview>) => CLOSE_REVIEW_FIELDS.filter((f) => !(r[f.key] || '').trim()).map((f) => f.key);
/** Yêu cầu đóng dự án (lần gần nhất). Từ chối ở bất kỳ bước nào ⇒ dự án vẫn Đang thực hiện, người yêu cầu gửi lại. */
export interface BizCloseRequest {
  state: CloseState;
  requestedAt: string; // ISO
  requestedBy: string;
  role: BizRole;
  note?: string;
  /** Ưu điểm / nhược điểm / thuận lợi / khó khăn — bắt buộc khi gửi. */
  review?: CloseReview;
  rejectedStep?: PakdStep;
  log: CloseStepLog[];
  /** Kế toán nhập ở bước duyệt: chi phí tài chính / quản lý / khác (VNĐ) — cộng vào Tổng chi phí thực tế (D-7). */
  extraCost?: CloseExtraCost;
  /** 3 khoản của lần yêu cầu trước (bị từ chối) — chỉ để điền sẵn ô nhập ở bước Kế toán khi gửi lại (D-9). */
  prevExtraCost?: CloseExtraCost;
  /** Số chốt lúc BOD duyệt & đóng (D-3, FR-012): đầu vào của bảng tổng kết tại thời điểm đó. */
  // @an-giao-dien TRƯỜNG: không hiện trên giao diện — chỉ dùng trong logic (projectClose.ts).
  snapshot?: CloseSnapshot;
}
/** Đầu vào bảng tổng kết được chốt lúc BOD duyệt: nguồn kế hoạch (PAKD đã duyệt cuối) + số thực tế. */
export interface CloseSnapshot {
  at: string; // YYYY-MM-DD — ngày chốt (giờ Việt Nam)
  // @an-giao-dien TRƯỜNG: không hiện trên giao diện — chỉ dùng trong logic (projectClose.ts).
  pakdVersion: number | null;
  expectedRevenue: number;
  plannedProductionCost: number;
  plannedBusinessCost: number;
  pakdPlan: BizMonthRow[];
  actual: BizMonthRow[];
}
/** PAKD đã duyệt cuối làm nguồn kế hoạch (D-10). Dự án Bảo hành ⇒ bản đã duyệt cuối trước bản bảo hành (bản áp dụng lúc đóng lần đầu). */
export const planPakdOf = (p: Pick<BizProject, 'pakd' | 'status'>): PakdVersion | undefined =>
  [...p.pakd].reverse().find((v) => v.state === 'Đã duyệt' && !(p.status === 'Bảo hành' && v.warranty));
export interface CloseExtraCost {
  finance: number;
  mgmt: number;
  other: number;
  by: string;
  at: string;
}
export type CloseExtraKey = 'finance' | 'mgmt' | 'other';
export const CLOSE_EXTRA_FIELDS: { key: CloseExtraKey; label: string }[] = [
  { key: 'finance', label: 'Chi phí tài chính' },
  { key: 'mgmt', label: 'Chi phí quản lý' },
  { key: 'other', label: 'Chi phí khác' },
];
/** E-004: còn mã outsource chờ duyệt ⇒ nút / link "Đóng dự án" mờ, không mở P-08 (D-22). */
export const CLOSE_OUTSOURCE_TIP = 'Còn mã outsource chờ Giám đốc khối duyệt — duyệt / từ chối trước khi đóng dự án.';
/** E-004 lúc ghi (outsource phát sinh khi P-08 đang mở). */
export const closeOutsourceError = (n: number) => `Dự án còn ${n} mã outsource chờ Giám đốc khối duyệt — duyệt / từ chối trước khi đóng dự án.`;
/** Vai trò được bấm "Đóng dự án": AM, Giám đốc kinh doanh (SM), Giám đốc khối. */
export const canRequestClose = (role: BizRole) => role === 'AM' || role === 'SM' || role === 'GĐK';
/** Trạng thái sau khi gửi: AM ⇒ chờ GĐ khối; GĐ khối / GĐKD ⇒ bỏ qua bước GĐ khối, chờ Kế toán. */
export const closeEntryState = (role: BizRole): CloseState => (role === 'AM' ? 'Chờ GĐK' : 'Chờ CFO');
export const closePendingStep = (c?: BizCloseRequest): PakdStep | null =>
  c?.state === 'Chờ GĐK' ? 'GĐK' : c?.state === 'Chờ CFO' ? 'CFO' : c?.state === 'Chờ BOD' ? 'BOD' : null;
/** Dự án đang có yêu cầu đóng chờ duyệt. */
export const isClosePending = (p: Pick<BizProject, 'status' | 'closeRequest'>) => p.status === 'Đang thực hiện' && !!closePendingStep(p.closeRequest);
export const canDecideClose = (p: Pick<BizProject, 'status' | 'closeRequest'>, role: BizRole) => isClosePending(p) && closePendingStep(p.closeRequest) === role;
export const closeApproveTo = (s: CloseState): CloseState => (s === 'Chờ GĐK' ? 'Chờ CFO' : s === 'Chờ CFO' ? 'Chờ BOD' : 'Đã duyệt');
/** "Chờ GĐ khối duyệt đóng" / "Kế toán từ chối đóng" / "Đã duyệt đóng". */
export const closeStateLabel = (c?: BizCloseRequest) =>
  !c ? '' : closePendingStep(c) ? `Chờ ${PAKD_STEP_LABEL[closePendingStep(c)!]} duyệt đóng` : c.state === 'Từ chối' ? `${PAKD_STEP_LABEL[c.rejectedStep || 'GĐK']} từ chối đóng` : 'Đã duyệt đóng';
export const closeTargetLabel = (s: CloseState) => closeStateLabel({ state: s } as BizCloseRequest);

// ==========================================================================
// Sổ theo dõi dự án — giá trị hợp đồng ký so với mục tiêu năm của từng khối
// ==========================================================================
/** Mục tiêu giá trị hợp đồng ký theo năm → khối (VNĐ). */
/** Năm tài chính N = 04/N – 03/(N+1) (D-36, D-37). Nhận 'YYYY-MM' hoặc 'YYYY-MM-DD'; trống/sai ⇒ ''. */
export const fiscalYearOf = (d: string) => {
  const y = Number((d || '').slice(0, 4));
  const m = Number((d || '').slice(5, 7));
  if (!y || !m) return '';
  return String(m >= 4 ? y : y - 1);
};
export const currentFiscalYear = (d = new Date()) => (d.getMonth() >= 3 ? d.getFullYear() : d.getFullYear() - 1);
/** Nhãn khoảng tháng của năm tài chính N: "04/2026 – 03/2027". */
export const fiscalSpan = (n: string | number) => `04/${n} – 03/${Number(n) + 1}`;
/** Mục tiêu giá trị hợp đồng ký theo NĂM TÀI CHÍNH (khoá = N của 04/N–03/N+1) → khối (VNĐ). */
export type SignTargets = Record<string, Record<string, number>>;
const SEED_TARGETS: SignTargets = {
  '2026': { G1: 30_500_000_000, G2: 4_650_000_000, G3: 2_500_000_000, G4: 3_700_000_000, BFSI: 11_060_000_000, GPDV: 1_000_000_000 },
};
/** Ngày ký HĐ: theo thông tin hợp đồng; dự án đã ký nhưng chưa nhập HĐ thì lấy ngày dự kiến ký / ngày bắt đầu. */
export const signedDate = (p: Pick<BizProject, 'contract' | 'contractSigned' | 'expectedSignDate' | 'startDate'>) =>
  p.contract?.signDate || (p.contractSigned ? p.expectedSignDate || p.startDate : '');
/** Giá trị HĐ đã ký: theo hợp đồng, chưa nhập HĐ thì lấy doanh thu dự kiến. */
export const signedValue = (p: Pick<BizProject, 'contract' | 'expectedRevenue'>) => p.contract?.value ?? p.expectedRevenue;

export interface BizHistory {
  at: string;
  by: string;
  action: string;
  note?: string;
}

/** Giai đoạn kế hoạch kinh doanh KH01 → KH05. */
export interface BizPhase {
  code: string; // KH01..KH05
  name: string;
  start: string; // YYYY-MM-DD
  end: string;
  objective: string;
  output: string;
  pic: string; // người phụ trách
}

export const DEFAULT_PHASES: Pick<BizPhase, 'code' | 'name' | 'objective' | 'output'>[] = [
  { code: 'KH01', name: 'Lập kế hoạch', objective: 'Xác định cơ hội, phạm vi sơ bộ', output: 'Kế hoạch tiếp cận khách hàng' },
  { code: 'KH02', name: 'Khảo sát & giải pháp', objective: 'Khảo sát yêu cầu, đề xuất giải pháp', output: 'Hồ sơ giải pháp kỹ thuật' },
  { code: 'KH03', name: 'Chào giá', objective: 'Lập dự toán, chào giá / dự thầu', output: 'Báo giá / hồ sơ dự thầu' },
  { code: 'KH04', name: 'Ký kết hợp đồng', objective: 'Đàm phán, ký hợp đồng', output: 'Hợp đồng đã ký' },
  { code: 'KH05', name: 'Triển khai HĐ', objective: 'Thực hiện HĐ', output: 'Nghiệm thu giai đoạn tổng thể Hợp đồng' },
];

export const blankPhases = (): BizPhase[] => DEFAULT_PHASES.map((p) => ({ ...p, start: '', end: '', pic: '' }));

/**
 * Số liệu 1 tháng của dự án (import từ Excel) — dùng chung cho KẾ HOẠCH và THỰC TẾ.
 * Tiền: VNĐ, KLCV: SP. Chỉ Chi tách theo dự án sản xuất (SX) / kinh doanh (KD);
 * Doanh thu, Thu (dòng tiền thu) và KLCV là 1 số của cả dự án.
 */
export type FinMetric = 'revenue' | 'cashIn' | 'costSx' | 'costKd' | 'workload';
export type FinKind = 'plan' | 'actual';
export const FIN_METRICS: Record<FinKind, { key: FinMetric; label: string }[]> = {
  plan: [
    { key: 'revenue', label: 'Doanh thu dự kiến' },
    { key: 'cashIn', label: 'Thu dự kiến' },
    { key: 'costSx', label: 'Chi dự kiến - SX' },
    { key: 'costKd', label: 'Chi dự kiến - KD' },
    { key: 'workload', label: 'Khối lượng công việc (SP)' },
  ],
  actual: [
    { key: 'revenue', label: 'Doanh thu thực tế' },
    { key: 'cashIn', label: 'Thu thực tế' },
    { key: 'costSx', label: 'Chi thực tế - SX' },
    { key: 'costKd', label: 'Chi thực tế - KD' },
    { key: 'workload', label: 'Khối lượng công việc thực tế (SP)' },
  ],
};
/**
 * 1 dòng số liệu tháng. Riêng số thực tế có thêm 2 khoản chi phí do Kế toán tính ngoài và import
 * theo dự án: costAlloc = chi phí vận hành (khối) phân bổ — sổ "Chi phí vận hành"; costMgmt = chi phí quản lý — sổ "Chi phí quản lý".
 * Chi phí thực tế của dự án = costSx + costKd + costChung (sổ Chi thực tế) + costAlloc + costMgmt — xem totalCost().
 */
export type BizMonthRow = {
  month: string; // YYYY-MM
  /** Chi phí chung thực tế (cột "Chi phí chung" của sổ Chi thực tế). Kế hoạch không có. */
  costChung?: number;
  costAlloc?: number;
  costMgmt?: number;
  /** CP tài chính — chỉ gắn khi Báo cáo hiệu quả dự án nạp số từ màn CP tài chính (không lưu ở dự án). */
  costFin?: number;
} & Record<FinMetric, number>;
/** Tổng chi phí 1 tháng = Chi SX + Chi KD + Chi phí chung + Chi phí quản lý + Chi phí phân bổ + CP tài chính (kế hoạch chỉ có SX + KD). */
export const totalCost = (r: Pick<BizMonthRow, 'costSx' | 'costKd' | 'costChung' | 'costAlloc' | 'costMgmt' | 'costFin'>) =>
  (r.costSx || 0) + (r.costKd || 0) + (r.costChung || 0) + (r.costMgmt || 0) + (r.costAlloc || 0) + (r.costFin || 0);

export interface BizPlanImport {
  fileName: string;
  at: string;
  by: string;
}

// ==========================================================================
// Sổ chi tiết kế toán (toàn công ty)
// ==========================================================================
/** 1 dòng "Báo cáo dòng tiền thu trong kỳ" (sổ tiền gửi ngân hàng). */
export interface CashInEntry {
  id: string;
  /** Phiên bản import: mỗi lần import 1 file = 1 phiên bản (v1, v2…), các dòng trong file mang cùng số. */
  ver: number;
  date: string; // Ngày hạch toán YYYY-MM-DD
  month: string; // YYYY-MM (lấy theo ngày hạch toán)
  description: string; // Diễn giải
  amount: number; // Số tiền
  partner: string; // Tên đối tượng
  projectCode: string; // Mã công trình
  projectName: string; // Tên công trình
  unitCode: string; // Mã đơn vị
  unitName: string; // Tên đơn vị
  /** Dòng tự sinh từ 1 lần "Thu tiền" ở Công nợ phải thu (không thuộc file import nào, ver = 0; import lại sổ không ghi đè). */
  source?: { kind: 'receivable'; recId: string; paymentId: string };
}
/** Dòng Dòng tiền thu sinh từ Công nợ phải thu. */
export const isReceivableCash = (e: LedgerEntry) => 'source' in e && !!e.source;
/** 1 dòng "Chi thực tế" theo mã dự án. */
export interface CostEntry {
  id: string;
  ver: number;
  projectCode: string; // Mã dự án (Mã tổng / Mã SX / Mã PAKD)
  month: string; // YYYY-MM
  costSx: number; // Chi sản xuất (đ)
  costKd: number; // Chi kinh doanh (đ)
  costChung: number; // Chi phí chung (đ)
  note: string; // Ghi chú
}
/** 1 dòng sổ "Chi phí vận hành" / "Chi phí quản lý" theo mã dự án (Kế toán phân bổ bên ngoài rồi import): 1 số tiền. */
export interface AllocEntry {
  id: string;
  ver: number;
  projectCode: string;
  month: string; // YYYY-MM
  value: number; // Số tiền phân bổ cho dự án trong tháng (đ)
  note: string;
  /** Chi phí vận hành chung: khối của bảng phân bổ (import theo khối + tháng) */
  division?: string;
}
/** 1 dòng chi tiết sheet "Chi phí vận hành chung" của khối (mẫu IP chi phí VHC). */
export interface VhcLine {
  description: string;
  amount: number;
  partner: string; // Tên đối tượng
  employee: string; // Tên nhân viên
}
/** Phân bổ chi phí vận hành chung cho 1 dự án của khối trong tháng (hệ thống tự tính). */
export interface VhcAlloc {
  projectCode: string;
  projectName: string;
  division: string;
  cost: number; // Chi phí mã sản xuất (.2) của dự án trong tháng (sổ Chi thực tế)
  ratio: number; // Tỉ lệ = chi phí dự án / tổng chi phí các dự án của khối trong tháng
  value: number; // Chi phí VHC phân bổ = tỉ lệ × tổng chi phí vận hành chung của khối
}
/** File chi phí vận hành chung của 1 khối trong 1 tháng (Kế toán upload) + bảng phân bổ hệ thống tự tính. */
export interface VhcSheet {
  id: string;
  ver: number;
  division: string;
  month: string; // YYYY-MM
  fileName: string;
  lines: VhcLine[];
  total: number; // dòng "Cộng" sheet chi tiết
  pool: number; // Tổng chi phí vận hành chung đem phân bổ (= dòng Cộng)
  alloc: VhcAlloc[];
  at: string;
  by: string;
}
export type LedgerEntry = CashInEntry | CostEntry | AllocEntry;

/**
 * Phân bổ chi phí vận hành chung của khối trong tháng:
 *   Tỉ lệ dự án = Chi phí của dự án trong tháng ÷ Tổng chi phí các dự án của khối trong tháng
 *   Phân bổ    = Tỉ lệ × Tổng chi phí vận hành chung của khối (file Kế toán upload)
 * Chi phí dự án = các dòng sổ Chi thực tế của MÃ SẢN XUẤT (.2) và các mã con của nó (.2.x) — không tính dòng của mã tổng / mã kinh doanh (.1), CP quản lý, CP vận hành chung.
 * Dự án không phát sinh chi phí trong tháng → không phân bổ (0 đ). Làm tròn đồng, phần lẻ dồn vào dự án chi phí lớn nhất.
 */
export const allocateVhc = (pool: number, division: string, projects: BizProject[], costOf: (p: BizProject) => number): VhcAlloc[] => {
  const list = projects
    .filter((p) => p.division === division)
    .map((p) => ({ p, cost: Math.max(0, costOf(p)) }))
    .filter((x) => x.cost > 0);
  const total = list.reduce((a, x) => a + x.cost, 0);
  if (!total) return [];
  const out = list.map(({ p, cost }) => ({ projectCode: p.productionCode || p.masterCode, projectName: p.name, division, cost, ratio: cost / total, value: Math.round((pool * cost) / total) }));
  const diff = Math.round(pool) - out.reduce((a, x) => a + x.value, 0);
  if (diff) out.reduce((m, x) => (x.cost > m.cost ? x : m)).value += diff;
  return out;
};
/** Chi phí của từng dự án trong tháng theo sổ Chi thực tế. */
/** Chi phí MÃ SẢN XUẤT (.2, gồm mã con .2.x) của từng dự án trong tháng theo sổ Chi thực tế (dùng làm tỉ lệ phân bổ chi phí vận hành chung). */
export const monthCostOf = (projects: BizProject[], cost: CostEntry[], month: string) => {
  const m = new Map<string, number>();
  cost.forEach((e) => {
    if (e.month !== month) return;
    // mã SX (.2) và các mã con của nó (.2.x — vd 022.061.2.2)
    const id = projects.find((p) => isProdCode(p, e.projectCode))?.id;
    if (id) m.set(id, (m.get(id) || 0) + e.costSx + e.costKd + (e.costChung || 0));
  });
  return (p: BizProject) => m.get(p.id) || 0;
};
/** 5 sổ chi tiết kế toán import: Doanh thu thực tế · Dòng tiền thu · Chi thực tế · Chi phí vận hành · Chi phí quản lý. */
export type LedgerKind = 'revenue' | 'cashIn' | 'cost' | 'opex' | 'mgmt';
export const LEDGER_LABEL: Record<LedgerKind, string> = { revenue: 'Doanh thu thực tế', cashIn: 'Dòng tiền thu', cost: 'Chi thực tế', opex: 'Chi phí vận hành chung', mgmt: 'Chi phí quản lý' };
/** Sổ dạng "theo mã dự án + tháng" (không có ngày hạch toán): Chi thực tế (2 cột tiền), Chi phí vận hành / quản lý (1 cột tiền). */
export const isCostLike = (k: LedgerKind) => k === 'cost' || k === 'opex' || k === 'mgmt';
/** Các cột tiền của 1 dòng sổ: [Số tiền, 0, 0] (doanh thu / thu / vận hành / quản lý) · [Chi SX, Chi KD, Chi phí chung]. */
export const entryAmounts = (e: LedgerEntry): [number, number, number] =>
  'amount' in e ? [e.amount, 0, 0] : 'value' in e ? [e.value, 0, 0] : [e.costSx, e.costKd, e.costChung || 0];
export const entryTotal = (e: LedgerEntry) => entryAmounts(e).reduce((a, b) => a + b, 0);
export interface LedgerImportLog {
  kind: LedgerKind;
  ver: number;
  fileName: string;
  months: string[];
  lines: number;
  at: string;
  by: string;
}
export interface Ledger {
  /** "Báo cáo doanh thu phát sinh trong kỳ" (sổ chi tiết tài khoản) — cùng cột với dòng tiền thu, không có Mã / Tên đơn vị. */
  revenue: CashInEntry[];
  cashIn: CashInEntry[];
  cost: CostEntry[];
  opex: AllocEntry[];
  mgmt: AllocEntry[];
  /** Chi tiết chi phí vận hành chung theo khối + tháng (nguồn của các dòng opex có division) */
  vhc: VhcSheet[];
  imports: LedgerImportLog[];
}

/** Các mã nhận diện 1 dự án trong sổ kế toán: Mã tổng, Mã PAKD (.1), Mã SX (.2), Mã bảo hành (.3, khi đã được cấp). */
// Mã ghép sổ kế toán: KD / SX / bảo hành + mã outsource đã có hiệu lực (kể cả đã xoá mềm — như code thật).
export const projectCodes = (p: Pick<BizProject, 'masterCode' | 'businessCode' | 'productionCode' | 'warranty' | 'outsourceCodes'>) =>
  [
    p.masterCode,
    p.businessCode,
    p.productionCode,
    p.warranty?.code || '',
    ...(p.outsourceCodes || []).filter((o) => o.state === 'Có hiệu lực').map((o) => o.code),
  ].map((c) => (c || '').trim().toLowerCase()).filter(Boolean);
/** Khối thực hiện của 1 mã: khai riêng ⇒ khối đó; không khai ⇒ khối của dự án. Báo cáo / chi phí / mục tiêu vẫn tính theo khối dự án. */
export const execDivisionOf = (p: Pick<BizProject, 'division' | 'codeDivisions' | 'productionCode'>, code: string): string =>
  p.codeDivisions?.[code] || defaultDivisionOf(p, code);
/** Khối mặc định khi mã chưa khai riêng: mã outsource (Mã SX.x) theo khối thực hiện của mã SX, còn lại theo khối dự án. */
export const defaultDivisionOf = (p: Pick<BizProject, 'division' | 'codeDivisions' | 'productionCode'>, code: string): string =>
  p.productionCode && code.startsWith(`${p.productionCode}.`) ? p.codeDivisions?.[p.productionCode] || p.division : p.division;
/** HOD (Giám đốc khối) của từng khối — dữ liệu mẫu; hệ thống thật lấy theo người mang vai trò HOD của khối. */
export const DIVISION_HOD: Record<string, string> = {
  G1: 'Nguyễn Đằng Giang',
  G2: 'Hoàng Văn Nam',
  G3: 'Trần Minh Khôi',
  G4: 'Phan Anh Tuấn',
  BFSI: 'Lê Hoài Thanh',
  GPDV: 'Đỗ Quang Huy',
  'Health Care': 'Ngô Đình Phong',
};
export const hodOfDivision = (d: string) => DIVISION_HOD[d] || '—';
/** Được chọn / đổi khối thực hiện của mã: người lập PAKD (AM) khi cấp mã, Quản trị (PMO / Admin) sau khi đã cấp. */
export const canSetExecDivision = (role: BizRole) => role === 'AM' || role === 'QT';
/** Khoá tạm của Mã KD / Mã SX trong `codeDivisions` khi dự án chưa được cấp mã (đuôi mã). */
export const PENDING_KD = '.1';
export const PENDING_SX = '.2';
/** Cấp mã ⇒ đổi khoá tạm ".1" / ".2" thành mã thật; bỏ mã trùng khối mặc định. */
export const cleanCodeDivisions = (p: Pick<BizProject, 'division' | 'codeDivisions' | 'productionCode'>, master = ''): Record<string, string> | undefined => {
  const next: Record<string, string> = {};
  Object.entries(p.codeDivisions || {}).forEach(([k, v]) => v && (next[master && k.startsWith('.') ? `${master}${k}` : k] = v));
  // Mã SX xét trước: mã outsource mặc định theo khối của mã SX.
  Object.keys(next)
    .sort((a, b) => a.length - b.length)
    .forEach((k) => {
      if (next[k] === defaultDivisionOf({ ...p, codeDivisions: next }, k)) delete next[k];
    });
  return Object.keys(next).length ? next : undefined;
};
/** Mã có khối thực hiện khác khối dự án. */
export const isCrossDivision = (p: Pick<BizProject, 'division' | 'codeDivisions' | 'productionCode'>, code: string) => !!code && execDivisionOf(p, code) !== p.division;
/** Mã thuộc nhánh sản xuất của dự án: Mã SX (.2) hoặc mã con của nó (<Mã SX>.x, vd 022.061.2.2 — kể cả mã outsource). */
export const isProdCode = (p: Pick<BizProject, 'productionCode'>, code: string) => {
  const prod = (p.productionCode || '').trim().toLowerCase();
  const c = code.trim().toLowerCase();
  return !!prod && (c === prod || c.startsWith(`${prod}.`));
};
/** Mã con của Mã SX (.2.x), không tính chính Mã SX. */
export const isProdChildCode = (p: Pick<BizProject, 'productionCode'>, code: string) => isProdCode(p, code) && code.trim().toLowerCase() !== (p.productionCode || '').trim().toLowerCase();
/** Dòng sổ có mã thuộc dự án: Mã tổng / .1 / .2 / .3 / outsource, hoặc mã con bất kỳ của Mã SX (.2.x). */
export const ownsCode = (p: BizProject, code: string) => projectCodes(p).includes(code.trim().toLowerCase()) || isProdCode(p, code);
/** Khoá 1 dòng sổ Doanh thu: Ngày hạch toán | Mã công trình | Diễn giải — giữ nguyên khi import lại (dòng mới có id mới). */
export const ledgerKey = (e: Pick<CashInEntry, 'date' | 'projectCode' | 'description'>) => `${e.date}|${e.projectCode.trim().toLowerCase()}|${e.description.trim()}`;

export const matchProject = (projects: BizProject[], code: string) => {
  const c = code.trim().toLowerCase();
  if (!c) return undefined;
  return projects.find((p) => projectCodes(p).includes(c)) || projects.find((p) => isProdCode(p, c));
};

/** Danh sách tháng YYYY-MM từ ngày bắt đầu → ngày kết thúc (tính cả 2 đầu). */
export const monthsBetween = (start: string, end: string): string[] => {
  if (!start || !end || end < start) return [];
  const out: string[] = [];
  let y = +start.slice(0, 4);
  let m = +start.slice(5, 7);
  const ey = +end.slice(0, 4);
  const em = +end.slice(5, 7);
  while (y < ey || (y === ey && m <= em)) {
    out.push(`${y}-${String(m).padStart(2, '0')}`);
    if (++m > 12) {
      m = 1;
      y++;
    }
  }
  return out;
};

export const sumRows = (rows: BizMonthRow[], k: FinMetric) => rows.reduce((s, r) => s + (r[k] || 0), 0);

/** Tháng "chốt số" = tháng mới nhất có số thực tế (rỗng nếu chưa có). */
export const latestActualMonth = (projects: Pick<BizProject, 'actual'>[]) =>
  projects.reduce((m, p) => p.actual.reduce((mm, r) => (r.month > mm ? r.month : mm), m), '');

export interface BizProject {
  id: string;
  name: string;
  isKey: boolean;
  version: number;
  status: BizStatus;

  masterCode: string;
  businessCode: string;
  productionCode: string;
  businessPm: string;
  productionPm: string;
  /** Mã outsource (tối đa MAX_OUTSOURCE mã chưa xoá): Mã SX.1…5 — mỗi mã có nội dung thuê ngoài + PM phụ trách. */
  outsourceCodes?: BizOutsource[];
  /** Trạng thái đẩy Jira theo mã (mã có hiệu lực ⇒ sinh dự án + Jira); thiếu ⇒ "Đã tạo". */
  jira?: Record<string, JiraState>;
  /** PM outsource (chọn khi tạo dự án) — gán mặc định cho mã outsource khi được tạo. */
  outsourcePm?: string;
  /** Mã bảo hành (tối đa 1, Mã tổng.3) — yêu cầu → GĐK duyệt cấp mã. */
  warranty?: BizWarranty;
  /** Khối thực hiện riêng của từng mã (KD / SX / bảo hành / outsource) — HOD khối này duyệt onsite, OT, timesheet của mã; thiếu ⇒ theo khối dự án. */
  codeDivisions?: Record<string, string>;

  division: string;
  projectType: string;
  customerName: string;
  customerCode: string;
  businessDirector: string;
  salesDirector: string;
  creator: string;
  am: string[];
  startDate: string; // YYYY-MM-DD
  endDate: string;

  expectedRevenue: number;
  plannedBusinessCost: number;
  plannedProductionCost: number;
  contractSigned: boolean;
  expectedSignDate?: string; // Thời điểm dự kiến ký HĐ
  codeIssuedAt?: string; // YYYY-MM-DD — ngày cấp mã (GĐK duyệt / GĐK tự tạo)
  pakdDeadline?: string; // Hạn lập PAKD = ngày cấp mã (hoặc mở lại) + PAKD_DAYS
  closedAt?: string; // YYYY-MM-DD — ngày dự án chuyển Pending / Đóng
  /** Yêu cầu đóng dự án (luồng duyệt GĐ khối → Kế toán → BOD). */
  closeRequest?: BizCloseRequest;
  /** Yêu cầu đóng đã duyệt gần nhất, hết hiệu lực khi mở lại dự án — dùng điền sẵn 3 khoản ở yêu cầu mới (D-23) và 4 ô đánh giá (FR-022 🔶). */
  reopenedClose?: BizCloseRequest & { reopenedAt: string };
  pakdForm?: PakdFormData; // Nội dung PAKD lập trên hệ thống (SM / GĐK nhập trong hạn PAKD_DAYS ngày)
  pakdDraft?: PakdFormData; // Bản điều chỉnh PAKD (GĐK / SM sửa khi dự án đang thực hiện) — nháp / chờ Kế toán duyệt
  pakd: PakdVersion[]; // các phiên bản PAKD đã nộp
  contract?: BizContract; // thông tin ký hợp đồng (cập nhật trên màn chi tiết)
  attachments?: BizAttachment[]; // tài liệu đính kèm của dự án (PAKD, báo giá, biên bản…)
  note?: string;

  phases: BizPhase[];
  currentPhase: string; // code của giai đoạn hiện tại

  plan: BizMonthRow[];
  planImport?: BizPlanImport;
  /** Kế hoạch tháng của PAKD đang áp dụng (D-10) — tách khỏi `plan` (file import / kế hoạch khối). Rỗng / thiếu ⇒ PAKD không có kế hoạch tháng. */
  pakdPlan?: BizMonthRow[];
  actual: BizMonthRow[]; // kế toán import
  actualImport?: BizPlanImport;
  createdAt: string;
  updatedAt: string;
  history: BizHistory[];
}

export type BizProjectInput = Omit<
  BizProject,
  'id' | 'version' | 'plan' | 'planImport' | 'actual' | 'actualImport' | 'contract' | 'attachments' | 'pakd' | 'createdAt' | 'updatedAt' | 'history' | 'closeRequest'
>;

// ==========================================================================
// Hợp đồng (Cập nhật ký hợp đồng)
// ==========================================================================
/** Tệp đính kèm — lưu tạm trong phiên làm việc (url = object URL của trình duyệt). */
export interface BizAttachment {
  id: string;
  name: string;
  size: number;
  url?: string;
}
/** Phụ lục điều chỉnh hợp đồng. */
export interface BizAddendum {
  id: string;
  number: string; // Số phụ lục
  signDate: string; // Ngày ký
  content: string; // Nội dung điều chỉnh
  /** Giá trị tăng (+) / giảm (−) theo phụ lục, VNĐ. Trống = không đổi giá trị. */
  valueDelta?: number;
  /** Ngày hết hạn mới theo phụ lục (YYYY-MM-DD). Trống = không đổi thời hạn. */
  newTo?: string;
  files: BizAttachment[]; // File phụ lục
}
export interface BizContract {
  number: string; // Số hợp đồng
  signDate: string; // Ngày ký trên hợp đồng
  /** Giá trị HIỆN HÀNH (VNĐ), đã gồm phụ lục — mọi màn dùng số này (D-8, 23/12/2026). */
  value: number;
  /** Giá trị gốc trên hợp đồng; trống ⇒ bằng value. */
  baseValue?: number;
  /** Ngày hết hạn gốc; trống ⇒ bằng to. */
  baseTo?: string;
  from: string; // Thời hạn thực hiện — từ
  to: string; // — đến (hiện hành, đã gồm phụ lục)
  deviationReason: string; // Lý do lệch so với giá trị đã khai báo (Doanh thu dự kiến)
  files: BizAttachment[]; // Hợp đồng và các tài liệu đính kèm
  addenda: BizAddendum[];
  /** Hợp đồng liên danh (nhiều đơn vị cùng làm). Chỉ ghi nhận — giá trị HĐ dùng ở báo cáo / mục tiêu / công nợ không đổi. */
  jointVenture?: boolean;
  /** Các đơn vị liên danh và % giá trị HĐ của từng đơn vị; phần công ty mình = 100% − tổng. */
  jvShares?: JvShare[];
  updatedAt: string;
  updatedBy: string;
}

/** Tổng tăng / giảm của phụ lục đã lưu trên hợp đồng. */
export const addendaDelta = (c?: Pick<BizContract, 'addenda'>) => effectiveOf(0, '', c?.addenda || []).value;

export const plannedCost = (p: Pick<BizProject, 'plannedBusinessCost' | 'plannedProductionCost'>) =>
  (p.plannedBusinessCost || 0) + (p.plannedProductionCost || 0);
export const grossProfit = (p: Pick<BizProject, 'expectedRevenue' | 'plannedBusinessCost' | 'plannedProductionCost'>) =>
  (p.expectedRevenue || 0) - plannedCost(p);
export const grossMargin = (p: Pick<BizProject, 'expectedRevenue' | 'plannedBusinessCost' | 'plannedProductionCost'>) =>
  p.expectedRevenue ? (grossProfit(p) / p.expectedRevenue) * 100 : 0;

/** Gợi ý mã Master tiếp theo cho mã khách hàng (số thứ tự lớn nhất + 1). */
/** Mã KD = Master.1, Mã SX = Master.2, Mã bảo hành = Master.3, Mã outsource = Mã SX.1…5. */
export type JiraState = 'Đã tạo' | 'Đang gửi';
export const jiraOf = (p: Pick<BizProject, 'jira'>, code: string): JiraState => p.jira?.[code] || 'Đã tạo';
/** Trạng thái mã outsource: GĐK tạo ⇒ có hiệu lực ngay; vai khác tạo ⇒ chờ GĐK duyệt. */
export type OutsourceState = 'Chờ HOD duyệt' | 'Có hiệu lực' | 'Từ chối';
export interface BizOutsource {
  code: string;
  /** Nội dung thuê ngoài (bắt buộc). */
  content: string;
  pm: string;
  state: OutsourceState;
  createdAt: string;
  createdBy: string;
  decidedAt?: string;
  decidedBy?: string;
  rejectReason?: string;
  /** Xoá mềm — số được trả lại cho mã mới. */
  deletedAt?: string;
  deletedBy?: string;
}
/** Số mã outsource tối đa (chưa xoá, kể cả chờ duyệt / từ chối) của một dự án. */
export const MAX_OUTSOURCE = 5;
/** Mã outsource chưa xoá (gồm Chờ duyệt / Từ chối). */
export const liveOutsource = (p: Pick<BizProject, 'outsourceCodes'>) => (p.outsourceCodes || []).filter((o) => !o.deletedAt);
export const pendingOutsource = (p: Pick<BizProject, 'outsourceCodes'>) => liveOutsource(p).filter((o) => o.state === 'Chờ HOD duyệt');
/** Điều kiện tạo mã outsource: dự án đã có mã, mã KD / SX chưa Closed. */
export const canRequestOutsource = (p: Pick<BizProject, 'productionCode' | 'status' | 'warranty'>) => !!p.productionCode && p.status !== 'Chờ duyệt mã' && !mainCodesClosed(p);
/** Mã outsource kế tiếp = Mã SX.N, N nhỏ nhất còn trống trong 1..MAX_OUTSOURCE (mã từ chối vẫn chiếm số, mã đã xoá trả số). */
export const nextOutsourceCode = (p: Pick<BizProject, 'productionCode' | 'status' | 'warranty' | 'outsourceCodes'>) => {
  if (!canRequestOutsource(p)) return '';
  const used = new Set(liveOutsource(p).map((o) => o.code));
  for (let i = 1; i <= MAX_OUTSOURCE; i++) if (!used.has(`${p.productionCode}.${i}`)) return `${p.productionCode}.${i}`;
  return '';
};

/** Trạng thái mã bảo hành: chờ GĐK duyệt → đã cấp mã (không xoá được); bị từ chối thì ô tích về trống. */
export type WarrantyState = 'Chờ HOD duyệt' | 'Đã cấp mã' | 'Từ chối';
export interface BizWarranty {
  state: WarrantyState;
  /** Mã đã cấp (Mã tổng.3); rỗng khi chưa cấp. */
  code: string;
  /** PM bảo hành — trống ⇒ mặc định Giám đốc khối của dự án. */
  pm: string;
  requestedAt: string;
  requestedBy: string;
  decidedAt?: string;
  decidedBy?: string;
  rejectReason?: string;
  /** Ngày KD / SX / outsource Closed (lần Kết thúc trước khi cấp .3) — Projects.ClosedDate của các mã đó, giữ khi .3 đóng / mở lại. */
  mainClosedAt?: string;
}
/** Mã bảo hành cố định = Mã tổng.3. */
export const warrantyCodeOf = (master: string) => (master ? `${master}.3` : '');
/** Ô "Tạo mã bảo hành" đang tích (khoá, không bỏ tích): có yêu cầu chờ duyệt hoặc đã cấp mã. */
export const warrantyActive = (w?: BizWarranty) => w?.state === 'Chờ HOD duyệt' || w?.state === 'Đã cấp mã';
/** Điều kiện tạo mã bảo hành: dự án đã có mã và đang Đóng (KD / SX / outsource đã Closed). */
export const canRequestWarranty = (p: Pick<BizProject, 'masterCode' | 'status'>) => !!p.masterCode && p.status === 'Kết thúc';

/** Trạng thái bản ghi dự án (IMIS project) của 1 mã. */
export type CodeRecordStatus = 'Open' | 'In Progress' | 'On-hold' | 'Closed';
/** Đã chốt 04/11: ánh xạ trạng thái dự án kinh doanh ⇒ trạng thái bản ghi dự án IMIS của mã đang hoạt động. */
export const recordStatusOf = (s: BizStatus): CodeRecordStatus => (s === 'Đang thực hiện' ? 'In Progress' : s === 'Kết thúc' ? 'Closed' : s === 'Pending' ? 'On-hold' : 'Open');
/** Mã đang hoạt động (xem lifecycleCodes) theo recordStatusOf; giai đoạn bảo hành ⇒ KD / SX / outsource giữ Closed. */
export const codeRecordStatus = (p: Pick<BizProject, 'status' | 'warranty'>, code: string): CodeRecordStatus =>
  inWarrantyPhase(p) && code !== p.warranty!.code ? 'Closed' : recordStatusOf(p.status);
/** Projects.ClosedDate của 1 mã (D39): mã Closed ⇒ ngày đóng; KD / SX / outsource giai đoạn bảo hành ⇒ ngày Kết thúc trước khi cấp .3. */
export const codeClosedDate = (p: Pick<BizProject, 'status' | 'warranty' | 'closedAt'>, code: string) =>
  codeRecordStatus(p, code) !== 'Closed' ? undefined : inWarrantyPhase(p) && code !== p.warranty!.code ? p.warranty!.mainClosedAt ?? p.closedAt : p.closedAt;
/** Ghi chú lịch sử "Mã IMIS: {mã} ⇒ {trạng thái}" khi đổi trạng thái dự án làm đổi bản ghi mã; không đổi ⇒ ''. */
export const recordChangeNote = (before: BizProject, after: BizProject) => {
  const codes = lifecycleCodes(after);
  if (!codes.length || before.status === after.status) return '';
  const st = recordStatusOf(after.status);
  return lifecycleCodes(before).join() === codes.join() && recordStatusOf(before.status) === st ? '' : `Mã IMIS: ${codes.join(', ')} ⇒ ${st}`;
};
/** Mã đóng / mở lại cùng dự án: giai đoạn bảo hành ⇒ chỉ mã .3; còn lại KD, SX, outsource có hiệu lực. */
export const lifecycleCodes = (p: Pick<BizProject, 'businessCode' | 'productionCode' | 'outsourceCodes' | 'warranty'>) =>
  inWarrantyPhase(p) ? [p.warranty!.code] : [p.businessCode, p.productionCode, ...liveOutsource(p).filter((o) => o.state === 'Có hiệu lực').map((o) => o.code)].filter(Boolean);
/** Vai trò được tạo / xoá mã con (outsource, bảo hành): SM / GĐK / Kế toán; AM chỉ xem. */
export const canManageSubCodes = (role: BizRole) => role === 'SM' || role === 'GĐK' || role === 'CFO';

export const codesFrom = (master: string) => ({ masterCode: master, businessCode: master ? `${master}.1` : '', productionCode: master ? `${master}.2` : '' });

export const nextMasterCode = (projects: BizProject[], customerCode: string) => {
  const cc = customerCode.trim();
  if (!cc) return '';
  const max = projects
    .filter((p) => p.masterCode.startsWith(cc + '.'))
    .map((p) => parseInt(p.masterCode.slice(cc.length + 1), 10))
    .filter((n) => !isNaN(n))
    .reduce((m, n) => Math.max(m, n), 0);
  return `${cc}.${String(max + 1).padStart(3, '0')}`;
};

const now = () => new Date().toISOString();
/** Ngày hôm nay theo giờ Việt Nam (UTC+7), YYYY-MM-DD. */
export const vnToday = () => new Date(Date.now() + 7 * 3_600_000).toISOString().slice(0, 10);

const seedPhases = (rows: [string, string, string][]): BizPhase[] =>
  DEFAULT_PHASES.map((p, i) => ({ ...p, start: rows[i][0], end: rows[i][1], pic: rows[i][2] }));

// Rải đều tổng cho n tháng (tiền làm tròn tới triệu VNĐ), phần dư dồn vào tháng cuối để tổng khớp tuyệt đối.
const spread = (total: number, n: number, unit = total >= 100_000_000 ? 1_000_000 : 1) => {
  const each = Math.floor(total / n / unit) * unit;
  return Array.from({ length: n }, (_, i) => (i === n - 1 ? total - each * (n - 1) : each));
};
// Kế hoạch mẫu: rải đều theo tháng; thu tiền về trễ 1 tháng so với doanh thu.
const seedPlan = (start: string, end: string, rev: number, costSx: number, costKd: number, sp: number): BizMonthRow[] => {
  const months = monthsBetween(start, end);
  const n = months.length;
  const r = spread(rev, n);
  const cSx = spread(costSx, n);
  const cKd = spread(costKd, n);
  const w = spread(sp, n, 10_000); // KLCV làm tròn tới 10.000
  return months.map((month, i) => ({
    month,
    revenue: r[i],
    cashIn: i === 0 ? 0 : r[i - 1] + (i === n - 1 ? r[i] : 0),
    costSx: cSx[i],
    costKd: cKd[i],
    workload: w[i],
  }));
};

// Số thực tế mẫu đến tháng chốt: = kế hoạch × tỷ lệ thực hiện, dao động nhẹ theo tháng.
const SEED_CUTOFF = '2026-08';
type Ratios = { revenue: number; cashIn: number; cost: number; workload: number };
const seedActual = (plan: BizMonthRow[], k: Ratios): BizMonthRow[] =>
  plan
    .filter((r) => r.month <= SEED_CUTOFF)
    .map((r, i) => {
      const wave = (x: number) => Math.round((x * (1 + 0.06 * Math.sin(i * 1.7 + 1))) / 1000) * 1000;
      return {
        month: r.month,
        revenue: wave(r.revenue * k.revenue),
        cashIn: wave(r.cashIn * k.cashIn),
        costSx: wave(r.costSx * k.cost),
        costKd: wave(r.costKd * k.cost),
        costChung: 0, // chi phí chung đã tách sang sheet Chi phí vận hành chung — sổ Chi thực tế không còn cột này
        // Kế toán tính ngoài và import theo dự án: CP vận hành khối phân bổ ≈ 3%, CP quản lý ≈ 2% chi trực tiếp
        costAlloc: Math.round((wave(r.costSx * k.cost) + wave(r.costKd * k.cost)) * 0.03 / 1000) * 1000,
        costMgmt: Math.round((wave(r.costSx * k.cost) + wave(r.costKd * k.cost)) * 0.02 / 1000) * 1000,
        workload: Math.round((r.workload * k.workload) / 10_000) * 10_000,
      };
    });

/** Cộng n ngày vào ngày YYYY-MM-DD. */
export const addDays = (iso: string, n: number) => {
  const d = new Date(`${iso.slice(0, 10)}T00:00:00`);
  d.setDate(d.getDate() + n);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

// Dự án mẫu phục vụ báo cáo — các khối khác nhau, tỷ lệ thực hiện khác nhau.
const seedProject = (
  id: string,
  name: string,
  masterCode: string,
  division: string,
  customer: string,
  start: string,
  end: string,
  money: [revenue: number, costSx: number, costKd: number, workload: number],
  k: Ratios,
  pm: [business: string, production: string],
): BizProject => {
  const [rev, costSx, costKd, sp] = money;
  const plan = seedPlan(start, end, rev, costSx, costKd, sp);
  const at = `${start}T08:00:00.000Z`;
  const importedAt = '2026-09-05T09:00:00.000Z';
  return {
    id,
    name,
    isKey: false,
    version: 3,
    status: 'Đang thực hiện',
    expectedSignDate: start,
    pakd: [{ version: 1, submittedAt: addDays(start, -20), submittedBy: pm[0], state: 'Đã duyệt', decidedAt: addDays(start, -12), decidedBy: 'BOD' }],
    masterCode,
    businessCode: `${masterCode}.1`,
    productionCode: `${masterCode}.2`,
    businessPm: pm[0],
    productionPm: pm[1],
    division,
    projectType: 'Fixed Cost',
    customerName: customer,
    customerCode: masterCode.split('.')[0],
    businessDirector: pm[0],
    salesDirector: pm[0],
    creator: 'namnv',
    am: [pm[0]],
    startDate: start,
    endDate: end,
    expectedRevenue: rev,
    plannedBusinessCost: costKd,
    plannedProductionCost: costSx,
    contractSigned: true,
    contract: {
      number: `HĐ-${masterCode.replace('.', '/')}/2026`,
      signDate: start,
      value: rev,
      from: start,
      to: end,
      deviationReason: '',
      files: [
        {
          id: `file-${masterCode}`,
          name: `HopDong_${masterCode}.pdf`,
          size: 2150000,
        },
      ],
      addenda: [],
      updatedAt: at,
      updatedBy: 'namnv',
    },
    phases: blankPhases(),
    currentPhase: 'KH05',
    plan,
    pakdPlan: plan, // mẫu: kế hoạch tháng của PAKD đã duyệt = file kế hoạch
    planImport: { fileName: `KeHoach_${masterCode}.xlsx`, at, by: 'namnv' },
    actual: seedActual(plan, k),
    actualImport: { fileName: `ThucTe_${masterCode}_T08-2026.xlsx`, at: importedAt, by: 'ketoan' },
    createdAt: at,
    updatedAt: importedAt,
    history: [
      { at, by: 'namnv', action: 'Tạo dự án', note: 'Version 1' },
      { at, by: 'namnv', action: 'Import kế hoạch', note: `KeHoach_${masterCode}.xlsx · Version 2` },
      { at: importedAt, by: 'ketoan', action: 'Import thực tế', note: `ThucTe_${masterCode}_T08-2026.xlsx · Version 3` },
    ],
  };
};

// Dự án seed + ghi đè trường + lịch sử bổ sung.
const seedWith = (p: BizProject, extra: Partial<BizProject>, more: BizHistory[] = []): BizProject => ({ ...p, ...extra, history: [...p.history, ...more] });

// Lịch sử Kết thúc dự án: Đóng + Closed các mã + Jira pending.
const closeHistory = (at: string, by: string, codes: string[]): BizHistory[] => [
  { at, by, action: 'Đóng dự án', note: `Dự án ⇒ Đóng · Mã IMIS: ${codes.join(', ')} ⇒ Closed` },
  { at, by: 'Hệ thống', action: 'Đồng bộ Jira', note: `Đã gửi Jira pending: mã ${codes.join(', ')}` },
];
// Lịch sử cấp mã bảo hành: .3 Open + Jira create + dự án chuyển Bảo hành + nháp PAKD bảo hành V(n+1).
const issueHistory = (at: string, by: string, code: string, pm: string, v: number): BizHistory[] => [
  { at, by, action: 'Duyệt mã bảo hành', note: `${code} · PM ${pm || '—'} · Dự án ⇒ Bảo hành · Mã IMIS: ${code} ⇒ Open` },
  { at, by: 'Hệ thống', action: 'Đồng bộ Jira', note: `Đã gửi Jira create: mã ${code}` },
  { at, by: 'Hệ thống', action: 'Tạo PAKD bảo hành', note: `V${v} Nháp — chép từ bản áp dụng V${v - 1} · không áp hạn ${PAKD_DAYS} ngày` },
];

const SEED: BizProject[] = [
  {
    id: 'BP-1',
    name: '022.NSG',
    isKey: true,
    version: 2,
    status: 'PAKD chờ duyệt',
    expectedSignDate: '2026-11-15',
    pakdDeadline: '2026-09-30',
    pakd: [{ version: 1, submittedAt: '2026-09-29', submittedBy: 'Nguyễn Đằng Giang', state: 'Chờ CFO' }],
    masterCode: '022.688',
    businessCode: '022.688.1',
    productionCode: '022.688.2',
    businessPm: 'Nguyễn Đằng Giang',
    productionPm: 'Phạm Hữu Trường',
    division: 'G1',
    projectType: 'Fixed Cost',
    customerName: '022',
    customerCode: '022',
    businessDirector: 'Lê Hoài Thanh',
    salesDirector: 'Lê Hoài Thanh',
    creator: '',
    am: ['Nguyễn Đằng Giang', 'Nguyễn Thị Huyền'],
    startDate: '2026-12-01',
    endDate: '2028-12-12',
    expectedRevenue: 6_000_000_000,
    plannedBusinessCost: 780_000_000,
    plannedProductionCost: 2_000_000_000,
    contractSigned: false,
    phases: seedPhases([
      ['2026-01-12', '2026-03-31', 'Phạm Hữu Trường'],
      ['2026-04-01', '2026-06-30', 'Nguyễn Đằng Giang'],
      ['2026-07-01', '2026-08-31', 'Lê Hoài Thanh'],
      ['2026-09-01', '2026-11-30', 'Nguyễn Thị Huyền'],
      ['2026-12-01', '2027-12-01', 'Phạm Hữu Trường'],
    ]),
    currentPhase: 'KH05',
    plan: seedPlan('2026-12-01', '2028-12-12', 6_000_000_000, 2_000_000_000, 780_000_000, 5_000_000),
    planImport: { fileName: 'KeHoach_022.688.xlsx', at: '2026-09-15T10:30:00.000Z', by: 'namnv' },
    actual: [],
    createdAt: '2026-09-01T09:00:00.000Z',
    updatedAt: '2026-09-15T10:30:00.000Z',
    history: [
      { at: '2026-09-01T09:00:00.000Z', by: 'namnv', action: 'Tạo dự án', note: 'Version 1' },
      { at: '2026-09-15T10:30:00.000Z', by: 'namnv', action: 'Cập nhật', note: 'Version 2' },
    ],
  },
  {
    id: 'BP-2',
    name: 'Hệ thống giám sát dữ liệu tập trung',
    isKey: false,
    version: 1,
    status: 'Đang thực hiện',
    expectedSignDate: '2026-02-25',
    pakd: [{ version: 1, submittedAt: '2026-02-10', submittedBy: 'Trần Minh Đức', state: 'Đã duyệt', decidedAt: '2026-02-18', decidedBy: 'BOD' }],
    masterCode: '038.360',
    businessCode: '038.360.1',
    productionCode: '038.360.2',
    businessPm: 'Trần Minh Đức',
    productionPm: 'Vũ Thị Lan',
    division: 'G3',
    projectType: 'Time & Material',
    customerName: 'Tổng công ty 038',
    customerCode: '038',
    businessDirector: 'Đỗ Quang Huy',
    salesDirector: 'Hoàng Văn Nam',
    creator: 'namnv',
    am: ['Trần Minh Đức'],
    startDate: '2026-03-01',
    endDate: '2027-02-28',
    expectedRevenue: 1_800_000_000,
    plannedBusinessCost: 170_000_000,
    plannedProductionCost: 1_100_000_000,
    contractSigned: true,
    contract: {
      number: 'HĐ-038/2026/TM',
      signDate: '2026-02-25',
      value: 1_800_000_000,
      from: '2026-03-01',
      to: '2027-02-28',
      deviationReason: '',
      files: [
        {
          id: 'file-038',
          name: 'HopDong_038.360.pdf',
          size: 1850000,
        },
      ],
      addenda: [],
      updatedAt: '2026-02-25T09:00:00.000Z',
      updatedBy: 'namnv',
    },
    phases: seedPhases([
      ['2025-10-01', '2025-11-15', 'Trần Minh Đức'],
      ['2025-11-16', '2025-12-31', 'Vũ Thị Lan'],
      ['2026-01-02', '2026-01-31', 'Hoàng Văn Nam'],
      ['2026-02-01', '2026-02-28', 'Đỗ Quang Huy'],
      ['2026-03-01', '2027-02-28', 'Vũ Thị Lan'],
    ]),
    currentPhase: 'KH05',
    plan: seedPlan('2026-03-01', '2027-02-28', 1_800_000_000, 1_100_000_000, 170_000_000, 4_200_000),
    pakdPlan: seedPlan('2026-03-01', '2027-02-28', 1_800_000_000, 1_100_000_000, 170_000_000, 4_200_000),
    planImport: { fileName: 'KeHoach_038.360.xlsx', at: '2026-02-20T08:00:00.000Z', by: 'namnv' },
    actual: seedActual(seedPlan('2026-03-01', '2027-02-28', 1_800_000_000, 1_100_000_000, 170_000_000, 4_200_000), {
      revenue: 0.96,
      cashIn: 0.9,
      cost: 1.04,
      workload: 0.95,
    }),
    actualImport: { fileName: 'ThucTe_038.360_T08-2026.xlsx', at: '2026-09-05T09:00:00.000Z', by: 'ketoan' },
    createdAt: '2026-02-20T08:00:00.000Z',
    updatedAt: '2026-02-20T08:00:00.000Z',
    history: [{ at: '2026-02-20T08:00:00.000Z', by: 'namnv', action: 'Tạo dự án', note: 'Version 1' }],
  },
  {
    id: 'BP-3',
    name: 'Core Banking Mobile Upgrade',
    isKey: true,
    version: 1,
    status: 'Chưa có PAKD',
    expectedSignDate: '2026-10-20',
    pakdDeadline: '2026-10-03',
    pakd: [],
    masterCode: '010.541',
    businessCode: '010.541.1',
    productionCode: '010.541.2',
    businessPm: 'Lý Thu Hà',
    productionPm: 'Ngô Bá Khá',
    division: 'BFSI',
    projectType: 'Fixed Cost',
    customerName: 'Ngân hàng 010',
    customerCode: '010',
    businessDirector: 'Phan Anh Tuấn',
    salesDirector: 'Phan Anh Tuấn',
    creator: 'namnv',
    am: ['Lý Thu Hà', 'Mai Văn Tùng'],
    startDate: '2026-10-01',
    endDate: '2027-09-30',
    expectedRevenue: 2_500_000_000,
    plannedBusinessCost: 270_000_000,
    plannedProductionCost: 1_420_000_000,
    contractSigned: false,
    phases: seedPhases([
      ['2026-06-01', '2026-07-15', 'Lý Thu Hà'],
      ['2026-07-16', '2026-08-31', 'Ngô Bá Khá'],
      ['2026-09-01', '2026-10-15', 'Phan Anh Tuấn'],
      ['2026-10-16', '2026-10-31', 'Mai Văn Tùng'],
      ['2026-11-01', '2027-09-30', 'Ngô Bá Khá'],
    ]),
    currentPhase: 'KH03',
    plan: [],
    actual: [],
    createdAt: '2026-09-25T14:00:00.000Z',
    updatedAt: '2026-09-25T14:00:00.000Z',
    history: [{ at: '2026-09-25T14:00:00.000Z', by: 'namnv', action: 'Tạo dự án', note: 'Version 1' }],
  },
  // prettier-ignore
  ...[
    seedWith(
      seedProject('BP-4', 'Nền tảng chuyển đổi số quốc gia', '022.061', 'G1', 'Bộ 022', '2026-01-01', '2027-12-31', [16_000_000_000, 9_000_000_000, 1_500_000_000, 42_000_000], { revenue: 1.02, cashIn: 1.06, cost: 0.92, workload: 1 }, ['Nguyễn Đằng Giang', 'Phạm Hữu Trường']),
      {
        // Demo: đủ 5 mã outsource — mỗi mã 1 khối / PM khác nhau
        outsourceCodes: [
          { code: '022.061.2.1', content: 'Thuê ngoài kiểm thử hiệu năng', pm: 'Phạm Hữu Trường', state: 'Có hiệu lực', createdAt: '2026-03-10T08:00:00.000Z', createdBy: 'Nguyễn Đằng Giang (GĐK)', decidedAt: '2026-03-10T08:00:00.000Z', decidedBy: 'Nguyễn Đằng Giang (GĐK)' },
          { code: '022.061.2.2', content: 'Thuê ngoài thiết kế giao diện UI/UX', pm: 'Vũ Thị Lan', state: 'Có hiệu lực', createdAt: '2026-03-24T09:00:00.000Z', createdBy: 'Nguyễn Đằng Giang (GĐK)', decidedAt: '2026-03-24T09:00:00.000Z', decidedBy: 'Nguyễn Đằng Giang (GĐK)' },
          { code: '022.061.2.3', content: 'Thuê ngoài phát triển ứng dụng di động', pm: 'Đặng Thu Trang', state: 'Có hiệu lực', createdAt: '2026-04-15T08:30:00.000Z', createdBy: 'Nguyễn Đằng Giang (GĐK)', decidedAt: '2026-04-15T08:30:00.000Z', decidedBy: 'Nguyễn Đằng Giang (GĐK)' },
          { code: '022.061.2.4', content: 'Thuê ngoài đánh giá an toàn thông tin', pm: 'Ngô Bá Khá', state: 'Có hiệu lực', createdAt: '2026-06-08T14:00:00.000Z', createdBy: 'Nguyễn Đằng Giang (GĐK)', decidedAt: '2026-06-08T14:00:00.000Z', decidedBy: 'Nguyễn Đằng Giang (GĐK)' },
          { code: '022.061.2.5', content: 'Thuê ngoài đào tạo, chuyển giao', pm: 'Nguyễn Đằng Giang', state: 'Có hiệu lực', createdAt: '2026-08-20T09:00:00.000Z', createdBy: 'Nguyễn Đằng Giang (GĐK)', decidedAt: '2026-08-20T09:00:00.000Z', decidedBy: 'Nguyễn Đằng Giang (GĐK)' },
        ],
        jira: { '022.061.2.1': 'Đang gửi' },
        // .2.2 không khai ⇒ theo khối của mã SX (G3)
        codeDivisions: { '022.061.2': 'G3', '022.061.2.1': 'GPDV', '022.061.2.3': 'G2', '022.061.2.4': 'BFSI', '022.061.2.5': 'G1' },
      },
      [
        { at: '2026-03-10T08:00:00.000Z', by: 'Nguyễn Đằng Giang (GĐK)', action: 'Tạo mã outsource', note: '022.061.2.1 · PM Phạm Hữu Trường · Nội dung: Thuê ngoài kiểm thử hiệu năng · Có hiệu lực' },
        { at: '2026-03-10T08:05:00.000Z', by: 'Nguyễn Đằng Giang (GĐK)', action: 'Đổi khối thực hiện', note: '022.061.2: G1 ⇒ G3 · 022.061.2.1: G1 ⇒ GPDV' },
        { at: '2026-03-24T09:00:00.000Z', by: 'Nguyễn Đằng Giang (GĐK)', action: 'Tạo mã outsource', note: '022.061.2.2 · PM Vũ Thị Lan · Nội dung: Thuê ngoài thiết kế giao diện UI/UX · Có hiệu lực' },
        { at: '2026-04-15T08:30:00.000Z', by: 'Nguyễn Đằng Giang (GĐK)', action: 'Tạo mã outsource', note: '022.061.2.3 · PM Đặng Thu Trang · Nội dung: Thuê ngoài phát triển ứng dụng di động · Có hiệu lực' },
        { at: '2026-06-08T14:00:00.000Z', by: 'Nguyễn Đằng Giang (GĐK)', action: 'Tạo mã outsource', note: '022.061.2.4 · PM Ngô Bá Khá · Nội dung: Thuê ngoài đánh giá an toàn thông tin · Có hiệu lực' },
        { at: '2026-06-08T14:05:00.000Z', by: 'Nguyễn Đằng Giang (GĐK)', action: 'Đổi khối thực hiện', note: '022.061.2.3: G3 ⇒ G2 · 022.061.2.4: G3 ⇒ BFSI' },
        { at: '2026-08-20T09:00:00.000Z', by: 'Nguyễn Đằng Giang (GĐK)', action: 'Tạo mã outsource', note: '022.061.2.5 · PM Nguyễn Đằng Giang · Nội dung: Thuê ngoài đào tạo, chuyển giao · Có hiệu lực' },
        { at: '2026-08-20T09:05:00.000Z', by: 'Nguyễn Đằng Giang (GĐK)', action: 'Đổi khối thực hiện', note: '022.061.2.5: G3 ⇒ G1' },
      ],
    ),
    seedProject('BP-5', 'ERP Tập đoàn 022', '022.070', 'G1', 'Tập đoàn 022', '2026-01-01', '2027-06-30', [5_000_000_000, 3_000_000_000, 500_000_000, 12_000_000], { revenue: 0.78, cashIn: 0.6, cost: 1.12, workload: 0.85 }, ['Lê Hoài Thanh', 'Nguyễn Thị Huyền']),
    // Demo: AM gửi yêu cầu đóng dự án ⇒ chờ GĐ khối duyệt
    seedWith(
      seedProject('BP-6', 'Hệ thống bán lẻ đa kênh', '045.112', 'G2', 'Bán lẻ 045', '2026-02-01', '2026-12-31', [2_100_000_000, 1_200_000_000, 220_000_000, 4_800_000], { revenue: 0.9, cashIn: 0.8, cost: 1.05, workload: 0.92 }, ['Bùi Quang Minh', 'Đặng Thu Trang']),
      { closeRequest: { state: 'Chờ GĐK', requestedAt: '2026-11-10T09:00:00.000Z', requestedBy: 'Bùi Quang Minh (AM)', role: 'AM', review: { strengths: 'Bám sát tiến độ triển khai 3 kênh bán hàng; đội SX ổn định nhân sự', weaknesses: 'Chi phí SX vượt kế hoạch ~5% do phát sinh tích hợp cổng thanh toán', advantages: 'Khách hàng phối hợp tốt, nghiệm thu từng giai đoạn nhanh', difficulties: 'Thu tiền chậm so với kế hoạch; yêu cầu thay đổi nhiều ở giai đoạn cuối' }, log: [{ step: 'Yêu cầu', by: 'Bùi Quang Minh (AM)', at: '2026-11-10T09:00:00.000Z', approve: true }] } },
      [{ at: '2026-11-10T09:00:00.000Z', by: 'Bùi Quang Minh (AM)', action: 'Yêu cầu đóng dự án', note: 'Chờ GĐ khối duyệt đóng · Đã nghiệm thu tổng thể, bàn giao vận hành' }],
    ),
    // Demo: dự án Đóng, yêu cầu mã bảo hành đang chờ GĐK duyệt
    seedWith(
      seedProject('BP-7', 'Data Lake phân tích khách hàng', '045.118', 'G2', 'Bán lẻ 045', '2026-01-01', '2026-10-31', [950_000_000, 500_000_000, 95_000_000, 2_200_000], { revenue: 0.98, cashIn: 0.96, cost: 0.95, workload: 1 }, ['Bùi Quang Minh', 'Hoàng Gia Bảo']),
      { status: 'Kết thúc', closedAt: '2026-10-27', warranty: { state: 'Chờ HOD duyệt', code: '', pm: 'Hoàng Gia Bảo', requestedAt: '2026-10-28T09:00:00.000Z', requestedBy: 'namnv (SM)' } },
      [
        ...closeHistory('2026-10-27T16:00:00.000Z', 'namnv (SM)', ['045.118.1', '045.118.2']),
        { at: '2026-10-28T09:00:00.000Z', by: 'namnv (SM)', action: 'Yêu cầu mã bảo hành', note: '045.118.3 · Chờ HOD duyệt' },
      ],
    ),
    seedProject('BP-8', 'Nền tảng IoT nhà máy', '061.020', 'G4', 'Sản xuất 061', '2026-01-01', '2027-03-31', [2_800_000_000, 1_600_000_000, 240_000_000, 6_600_000], { revenue: 0.92, cashIn: 0.9, cost: 1.35, workload: 1.1 }, ['Trịnh Văn Long', 'Phí Thị Mai']),
    // Demo: 1 mã outsource chờ GĐK duyệt + 1 mã bị từ chối
    seedWith(
      seedProject('BP-9', 'Hệ thống chấm điểm tín dụng', '010.530', 'BFSI', 'Ngân hàng 010', '2026-01-01', '2026-12-31', [8_000_000_000, 4_500_000_000, 750_000_000, 17_700_000], { revenue: 1, cashIn: 0.99, cost: 0.9, workload: 0.98 }, ['Lý Thu Hà', 'Ngô Bá Khá']),
      {
        outsourceCodes: [
          { code: '010.530.2.1', content: 'Thuê ngoài phát triển module eKYC', pm: 'Ngô Bá Khá', state: 'Từ chối', createdAt: '2026-09-02T08:00:00.000Z', createdBy: 'namnv (SM)', decidedAt: '2026-09-03T09:00:00.000Z', decidedBy: 'Lý Thu Hà (GĐK)', rejectReason: 'Nhân sự nội bộ đáp ứng được' },
          { code: '010.530.2.2', content: 'Thuê ngoài tích hợp CIC', pm: 'Lý Thu Hà', state: 'Chờ HOD duyệt', createdAt: '2026-10-30T10:00:00.000Z', createdBy: 'namnv (CFO)' },
        ],
      },
      [
        { at: '2026-09-02T08:00:00.000Z', by: 'namnv (SM)', action: 'Tạo mã outsource', note: '010.530.2.1 · PM Ngô Bá Khá · Nội dung: Thuê ngoài phát triển module eKYC · Chờ HOD duyệt' },
        { at: '2026-09-03T09:00:00.000Z', by: 'Lý Thu Hà (GĐK)', action: 'Từ chối mã outsource', note: '010.530.2.1 · Nhân sự nội bộ đáp ứng được' },
        { at: '2026-10-30T10:00:00.000Z', by: 'namnv (CFO)', action: 'Tạo mã outsource', note: '010.530.2.2 · PM Lý Thu Hà · Nội dung: Thuê ngoài tích hợp CIC · Chờ HOD duyệt' },
      ],
    ),
    // Mã khớp với file mẫu của kế toán (Mẫu dòng tiền thu / Chi thực tế 02.2026)
    seedProject('BP-11', 'HDBank Staffing', '818.111', 'BFSI', 'CÔNG TY CỔ PHẦN GALAXY TECHNOLOGY SERVICES', '2026-01-01', '2026-12-31', [800_000_000, 600_000_000, 40_000_000, 4_000_000], { revenue: 0.97, cashIn: 0.93, cost: 0.98, workload: 1 }, ['Lý Thu Hà', 'Ngô Bá Khá']),
    seedProject('BP-12', 'LPB Staffing', '868.222', 'BFSI', 'CÔNG TY CỔ PHẦN ATOMI DIGITAL', '2026-01-01', '2026-12-31', [360_000_000, 250_000_000, 18_000_000, 2_800_000], { revenue: 1, cashIn: 0.96, cost: 0.95, workload: 1 }, ['Lý Thu Hà', 'Mai Văn Tùng']),
    seedProject('BP-13', 'Digilend', '993.993', 'GPDV', 'CÔNG TY CỔ PHẦN CÔNG NGHỆ TÀI CHÍNH DIGILEND', '2026-01-01', '2026-12-31', [300_000_000, 200_000_000, 15_000_000, 2_300_000], { revenue: 0.95, cashIn: 0.9, cost: 1.02, workload: 1 }, ['Vương Đình Khôi', 'Tạ Minh Châu']),
    {
      ...seedProject('BP-14', 'Cổng thanh toán điện tử tỉnh', '022.072', 'G1', 'Sở Tài chính 022', '2026-11-01', '2027-10-31', [1_200_000_000, 640_000_000, 120_000_000, 2_900_000], { revenue: 1, cashIn: 1, cost: 1, workload: 1 }, ['Nguyễn Đằng Giang', 'Phạm Hữu Trường']),
      status: 'Chờ duyệt mã' as BizStatus,
      expectedSignDate: '2026-10-25',
      pakd: [],
      plan: [],
      planImport: undefined,
      actual: [],
      actualImport: undefined,
      contractSigned: false,
      version: 1,
      history: [{ at: '2026-09-28T08:00:00.000Z', by: 'Nguyễn Đằng Giang', action: 'Tạo dự án', note: 'Version 1 · chờ GĐK duyệt mã' }],
    },
    {
      ...seedProject('BP-15', 'Chuyển đổi số kho bạc', '045.120', 'G2', 'Kho bạc 045', '2026-12-01', '2027-11-30', [1_600_000_000, 880_000_000, 160_000_000, 3_200_000], { revenue: 1, cashIn: 1, cost: 1, workload: 1 }, ['Bùi Quang Minh', 'Đặng Thu Trang']),
      status: 'PAKD chờ duyệt' as BizStatus,
      expectedSignDate: '2026-11-20',
      pakdDeadline: '2026-09-18',
      pakd: [
        { version: 1, submittedAt: '2026-09-15', submittedBy: 'Bùi Quang Minh', state: 'Từ chối', rejectedStep: 'CFO', decidedAt: '2026-09-20', decidedBy: 'CFO', note: 'Biên LN gộp thấp, rà soát lại chi phí thuê ngoài' },
        { version: 2, submittedAt: '2026-09-26', submittedBy: 'Bùi Quang Minh', state: 'Chờ CFO' },
      ] as PakdVersion[],
      actual: [],
      actualImport: undefined,
      contractSigned: false,
    },
    // Demo: dự án Bảo hành — mã .3 Open, KD / SX Closed; PAKD bảo hành V2 (SM lập, GĐK đã duyệt) chờ Kế toán duyệt
    seedWith(
      seedProject('BP-16', 'Triển khai ERP giai đoạn 1', '061.015', 'G4', 'Sản xuất 061', '2025-10-01', '2026-06-30', [700_000_000, 400_000_000, 60_000_000, 1_800_000], { revenue: 1, cashIn: 1.04, cost: 0.97, workload: 1 }, ['Trịnh Văn Long', 'Phí Thị Mai']),
      {
        status: 'Bảo hành',
        closedAt: '2026-10-05',
        warranty: { state: 'Đã cấp mã', code: '061.015.3', pm: 'Phí Thị Mai', requestedAt: '2026-10-06T08:00:00.000Z', requestedBy: 'namnv (SM)', decidedAt: '2026-10-07T10:00:00.000Z', decidedBy: 'Trịnh Văn Long (GĐK)', mainClosedAt: '2026-10-05' },
        pakd: [
          { version: 1, submittedAt: '2025-09-11', submittedBy: 'Trịnh Văn Long', state: 'Đã duyệt', decidedAt: '2025-09-19', decidedBy: 'BOD' },
          { version: 2, submittedAt: '2026-10-20', submittedBy: 'namnv (SM)', state: 'Chờ CFO', decidedAt: '2026-10-22', decidedBy: 'GĐK', warranty: true },
        ],
      },
      [
        ...closeHistory('2026-10-05T16:00:00.000Z', 'namnv (SM)', ['061.015.1', '061.015.2']),
        { at: '2026-10-06T08:00:00.000Z', by: 'namnv (SM)', action: 'Yêu cầu mã bảo hành', note: '061.015.3 · Chờ HOD duyệt' },
        ...issueHistory('2026-10-07T10:00:00.000Z', 'Trịnh Văn Long (GĐK)', '061.015.3', 'Phí Thị Mai', 2),
        { at: '2026-10-20T09:00:00.000Z', by: 'namnv (SM)', action: 'Nộp PAKD bảo hành', note: 'V2 · Chờ GĐ khối duyệt' },
        { at: '2026-10-22T09:00:00.000Z', by: 'Trịnh Văn Long (GĐK)', action: 'GĐK duyệt bảo hành PAKD', note: 'V2 · Chờ Kế toán duyệt' },
      ],
    ),
    // Demo: Đang thực hiện — giai đoạn bảo hành (PAKD bảo hành V2 đã duyệt; .3 Open, KD / SX Closed)
    seedWith(
      seedProject('BP-18', 'Hệ thống quản lý văn bản điện tử', '077.010', 'GPDV', 'Tổng công ty 077', '2025-06-01', '2026-03-31', [430_000_000, 250_000_000, 40_000_000, 1_200_000], { revenue: 1, cashIn: 0.95, cost: 0.98, workload: 1 }, ['Vương Đình Khôi', 'Tạ Minh Châu']),
      {
        warranty: { state: 'Đã cấp mã', code: '077.010.3', pm: 'Tạ Minh Châu', requestedAt: '2026-04-02T08:00:00.000Z', requestedBy: 'Vương Đình Khôi (GĐK)', decidedAt: '2026-04-02T08:00:00.000Z', decidedBy: 'Vương Đình Khôi (GĐK)', mainClosedAt: '2026-04-01' },
        pakd: [
          { version: 1, submittedAt: '2025-05-12', submittedBy: 'Vương Đình Khôi', state: 'Đã duyệt', decidedAt: '2025-05-20', decidedBy: 'BOD' },
          { version: 2, submittedAt: '2026-04-10', submittedBy: 'Vương Đình Khôi (GĐK)', state: 'Đã duyệt', decidedAt: '2026-04-15', decidedBy: 'BOD', warranty: true },
        ],
      },
      [
        ...closeHistory('2026-04-01T16:00:00.000Z', 'Vương Đình Khôi (GĐK)', ['077.010.1', '077.010.2']),
        ...issueHistory('2026-04-02T08:00:00.000Z', 'Vương Đình Khôi (GĐK)', '077.010.3', 'Tạ Minh Châu', 2),
        { at: '2026-04-10T09:00:00.000Z', by: 'Vương Đình Khôi (GĐK)', action: 'Nộp PAKD bảo hành', note: 'V2 · Chờ Kế toán duyệt' },
        { at: '2026-04-13T10:00:00.000Z', by: 'ketoan (CFO)', action: 'CFO duyệt bảo hành PAKD', note: 'V2 · Chờ BOD duyệt' },
        { at: '2026-04-15T10:00:00.000Z', by: 'bod (BOD)', action: 'BOD duyệt bảo hành PAKD', note: 'V2 · Đã duyệt · Dự án ⇒ Đang thực hiện (giai đoạn bảo hành)' },
      ],
    ),
    // Demo: dự án Đóng chưa có yêu cầu bảo hành (KD / SX / outsource Closed) — tích để thử
    seedWith(
      seedProject('BP-17', 'Cổng dịch vụ công trực tuyến', '038.355', 'G3', 'Tổng công ty 038', '2025-10-01', '2026-09-30', [500_000_000, 300_000_000, 50_000_000, 1_300_000], { revenue: 1, cashIn: 0.97, cost: 0.96, workload: 1 }, ['Trần Minh Đức', 'Vũ Thị Lan']),
      {
        status: 'Kết thúc',
        closedAt: '2026-10-15',
        closeRequest: {
          state: 'Đã duyệt',
          requestedAt: '2026-10-08T09:00:00.000Z',
          requestedBy: 'Trần Minh Đức (AM)',
          role: 'AM',
          review: { strengths: 'Hoàn thành đúng hạn hợp đồng, chất lượng nghiệm thu tốt', weaknesses: 'Tài liệu hướng dẫn vận hành bàn giao muộn', advantages: 'Tái sử dụng được nền tảng từ dự án 038.360', difficulties: 'Yêu cầu bảo mật thay đổi giữa kỳ, phải thuê ngoài kiểm thử' },
          log: [
            { step: 'Yêu cầu', by: 'Trần Minh Đức (AM)', at: '2026-10-08T09:00:00.000Z', approve: true },
            { step: 'GĐK', by: 'Đỗ Quang Huy (GĐK)', at: '2026-10-09T10:00:00.000Z', approve: true },
            { step: 'CFO', by: 'ketoan (CFO)', at: '2026-10-13T14:00:00.000Z', approve: true, note: 'Đã đối chiếu công nợ' },
            { step: 'BOD', by: 'bod (BOD)', at: '2026-10-15T16:00:00.000Z', approve: true },
          ],
          extraCost: { finance: 3_200_000, mgmt: 9_800_000, other: 1_500_000, by: 'ketoan (CFO)', at: '2026-10-13T14:00:00.000Z' },
        },
        outsourceCodes: [{ code: '038.355.2.1', content: 'Thuê ngoài kiểm thử bảo mật', pm: 'Vũ Thị Lan', state: 'Có hiệu lực', createdAt: '2026-03-02T08:00:00.000Z', createdBy: 'Đỗ Quang Huy (GĐK)', decidedAt: '2026-03-02T08:00:00.000Z', decidedBy: 'Đỗ Quang Huy (GĐK)' }],
      },
      [
        { at: '2026-03-02T08:00:00.000Z', by: 'Đỗ Quang Huy (GĐK)', action: 'Tạo mã outsource', note: '038.355.2.1 · PM Vũ Thị Lan · Nội dung: Thuê ngoài kiểm thử bảo mật · Có hiệu lực' },
        ...closeHistory('2026-10-15T16:00:00.000Z', 'bod (BOD)', ['038.355.1', '038.355.2', '038.355.2.1']),
      ],
    ),
    // Demo chuỗi duyệt PAKD: SM lập ⇒ chờ GĐ khối duyệt
    {
      ...seedProject('BP-19', 'Cổng chăm sóc khách hàng đa kênh', '045.125', 'G2', 'Bán lẻ 045', '2027-01-01', '2027-12-31', [1_200_000_000, 650_000_000, 110_000_000, 2_700_000], { revenue: 1, cashIn: 1, cost: 1, workload: 1 }, ['Bùi Quang Minh', 'Đặng Thu Trang']),
      status: 'PAKD chờ duyệt' as BizStatus,
      expectedSignDate: '2026-12-10',
      codeIssuedAt: '2026-10-20',
      pakdDeadline: '2026-11-19',
      pakd: [{ version: 1, submittedAt: '2026-10-30', submittedBy: 'namnv (SM)', state: 'Chờ GĐK' }] as PakdVersion[],
      actual: [],
      actualImport: undefined,
      contractSigned: false,
      history: [
        { at: '2026-10-20T08:00:00.000Z', by: 'namnv (SM)', action: 'Tạo dự án', note: 'Version 1' },
        { at: '2026-10-20T10:00:00.000Z', by: 'Bùi Quang Minh (GĐK)', action: 'Duyệt mã dự án', note: 'Cấp mã 045.125 · Hạn lập PAKD: 19/11/2026' },
        { at: '2026-10-30T09:00:00.000Z', by: 'namnv (SM)', action: 'Nộp PAKD', note: 'V1 · Chờ GĐ khối duyệt' },
      ],
    },
    // Demo chuỗi duyệt PAKD: GĐK lập (⇒ chờ Kế toán), Kế toán duyệt ⇒ chờ BOD
    {
      ...seedProject('BP-20', 'Hệ thống quản trị rủi ro tín dụng', '010.545', 'BFSI', 'Ngân hàng 010', '2027-01-01', '2027-12-31', [3_000_000_000, 1_600_000_000, 270_000_000, 7_300_000], { revenue: 1, cashIn: 1, cost: 1, workload: 1 }, ['Lý Thu Hà', 'Ngô Bá Khá']),
      status: 'PAKD chờ duyệt' as BizStatus,
      expectedSignDate: '2026-12-20',
      codeIssuedAt: '2026-10-12',
      pakdDeadline: '2026-11-11',
      pakd: [{ version: 1, submittedAt: '2026-10-25', submittedBy: 'Lý Thu Hà (GĐK)', state: 'Chờ BOD', decidedAt: '2026-10-28', decidedBy: 'CFO' }] as PakdVersion[],
      actual: [],
      actualImport: undefined,
      contractSigned: false,
      history: [
        { at: '2026-10-12T08:00:00.000Z', by: 'Lý Thu Hà (GĐK)', action: 'Tạo dự án', note: 'Version 1 · GĐK tạo ⇒ cấp mã 010.545' },
        { at: '2026-10-25T09:00:00.000Z', by: 'Lý Thu Hà (GĐK)', action: 'Nộp PAKD', note: 'V1 · GĐK lập ⇒ Chờ Kế toán duyệt' },
        { at: '2026-10-28T15:00:00.000Z', by: 'ketoan (CFO)', action: 'CFO duyệt PAKD', note: 'V1 · Chờ BOD duyệt' },
      ],
    },
    // Demo chuỗi duyệt PAKD: Kế toán từ chối ⇒ trả về GĐ khối duyệt lại (Duyệt ⇒ chờ Kế toán / Từ chối ⇒ SM sửa)
    {
      ...seedProject('BP-21', 'Số hoá hồ sơ bệnh án', '022.075', 'G1', 'Sở Y tế 022', '2027-02-01', '2027-11-30', [900_000_000, 530_000_000, 85_000_000, 2_100_000], { revenue: 1, cashIn: 1, cost: 1, workload: 1 }, ['Nguyễn Đằng Giang', 'Phạm Hữu Trường']),
      status: 'Reject' as BizStatus,
      expectedSignDate: '2026-12-15',
      codeIssuedAt: '2026-10-15',
      pakdDeadline: '2026-11-14',
      pakd: [
        { version: 1, submittedAt: '2026-10-22', submittedBy: 'namnv (SM)', state: 'Từ chối', rejectedStep: 'CFO', decidedAt: '2026-10-29', decidedBy: 'CFO', note: 'Chi phí thuê ngoài chưa có báo giá, bổ sung trước khi trình BOD' },
      ] as PakdVersion[],
      actual: [],
      actualImport: undefined,
      contractSigned: false,
      history: [
        { at: '2026-10-15T08:00:00.000Z', by: 'namnv (SM)', action: 'Tạo dự án', note: 'Version 1' },
        { at: '2026-10-15T11:00:00.000Z', by: 'Nguyễn Đằng Giang (GĐK)', action: 'Duyệt mã dự án', note: 'Cấp mã 022.075 · Hạn lập PAKD: 14/11/2026' },
        { at: '2026-10-22T09:00:00.000Z', by: 'namnv (SM)', action: 'Nộp PAKD', note: 'V1 · Chờ GĐ khối duyệt' },
        { at: '2026-10-24T10:00:00.000Z', by: 'Nguyễn Đằng Giang (GĐK)', action: 'GĐK duyệt PAKD', note: 'V1 · Chờ Kế toán duyệt' },
        { at: '2026-10-29T16:00:00.000Z', by: 'ketoan (CFO)', action: 'CFO từ chối PAKD', note: 'V1 · trả về: GĐ khối duyệt lại · Chi phí thuê ngoài chưa có báo giá, bổ sung trước khi trình BOD' },
      ],
    },
    seedProject('BP-10', 'Dịch vụ vận hành hạ tầng', '077.004', 'GPDV', 'Tổng công ty 077', '2026-01-01', '2026-12-31', [250_000_000, 150_000_000, 25_000_000, 600_000], { revenue: 0.88, cashIn: 0.75, cost: 1, workload: 0.9 }, ['Vương Đình Khôi', 'Tạ Minh Châu']),
    // Khối Health Care (dữ liệu mẫu, khách hàng hư cấu)
    seedProject('BP-24', 'Hệ thống quản lý bệnh viện (HIS)', '055.010', 'Health Care', 'Bệnh viện Đa khoa Mẫu 055', '2026-01-01', '2026-12-31', [1_800_000_000, 1_050_000_000, 130_000_000, 3_000_000], { revenue: 0.97, cashIn: 0.92, cost: 0.99, workload: 0.98 }, ['Ngô Đình Phong', 'Lương Thị Hoà']),
  ],
];

// Sổ chi tiết mẫu = tách Thu / Chi thực tế mẫu của từng tháng thành nhiều dòng (tổng khớp tuyệt đối).
const splitAmount = (total: number, weights: number[]) => {
  const parts = weights.map((w) => Math.round((total * w) / 1000) * 1000);
  parts[0] += total - parts.reduce((a, b) => a + b, 0);
  return parts.filter((x) => x !== 0);
};
const COST_SX_NOTES = ['Lương nhân sự sản xuất', 'BHXH, BHYT, KPCĐ', 'Thuê ngoài gia công phần mềm', 'Mua bản quyền / thiết bị', 'Công tác phí triển khai'];
const COST_KD_NOTES = ['Chi phí tiếp khách, hội nghị', 'Hoa hồng / chi phí bán hàng'];
const COST_CHUNG_NOTES = ['Chi phí thuê văn phòng, điện nước', 'Văn phòng phẩm, dịch vụ chung'];
const m0 = (ym: string) => ym.slice(5, 7);
/** Dòng chi tiết mẫu của chi phí vận hành chung (đối tượng / nhân viên là dữ liệu giả lập). */
const VHC_SAMPLE: [string, number, string, string][] = [
  ['Thuê văn phòng tầng 15 tháng {m}', 0.38, 'CÔNG TY TNHH TOÀ NHÀ MẪU', ''],
  ['Phí dịch vụ toà nhà, gửi xe tháng {m}', 0.08, 'CÔNG TY TNHH TOÀ NHÀ MẪU', ''],
  ['Tiền điện, nước văn phòng tháng {m}', 0.07, 'CÔNG TY ĐIỆN LỰC MẪU', ''],
  ['Cước internet, đường truyền tháng {m}', 0.05, 'CÔNG TY VIỄN THÔNG MẪU', ''],
  ['Lương bộ phận hỗ trợ chung của khối tháng {m}', 0.24, '', 'Nguyễn Văn Mẫu'],
  ['Văn phòng phẩm, nước uống', 0.04, 'CÔNG TY TNHH VĂN PHÒNG PHẨM MẪU', 'Trần Thị Mẫu'],
  ['Tiếp khách, hội họp khối', 0.06, 'CÔNG TY CP DỊCH VỤ ẨM THỰC MẪU', 'Lê Văn Mẫu'],
  ['Phí chuyển tiền, quản lý tài khoản ngân hàng', 0.02, 'NGÂN HÀNG TMCP MẪU', ''],
  ['Công tác phí, đi lại chung của khối', 0.06, '', 'Phạm Thị Mẫu'],
];
/** Mẫu: mỗi khối + tháng 1 file VHC (tổng = chi phí vận hành chung mẫu của khối), phân bổ theo tỉ lệ chi phí dự án trong tháng.
 *  Ghi lại costAlloc của dữ liệu mẫu theo đúng công thức phân bổ. */
/** Chi phí vận hành chung mẫu của khối / tháng: ≈ 6–16 triệu đồng (toàn công ty ≈ 500 triệu / 8 tháng) (dao động nhẹ theo tháng, làm tròn nghìn đồng). */
const VHC_BASE: Record<string, number> = { BFSI: 13_000_000, G1: 16_000_000, G2: 10_000_000, G3: 6_500_000, G4: 11_000_000, GPDV: 6_000_000, 'Health Care': 8_000_000 };
const vhcPoolOf = (division: string, month: string) => {
  const i = +month.slice(5, 7) + division.length;
  return Math.round(((VHC_BASE[division] || 10_000_000) * (1 + 0.07 * Math.sin(i * 1.3))) / 1000) * 1000;
};
const seedVhc = (projects: BizProject[]): VhcSheet[] => {
  // Khối + tháng có số thực tế ⇒ 1 file VHC mẫu
  const keys = new Set<string>();
  projects.forEach((p) => p.actual.forEach((r) => keys.add(`${p.division}|${r.month}`)));
  return [...keys].map((key) => {
    const [division0, month0] = key.split('|');
    const pool = vhcPoolOf(division0, month0);
    const [division, month] = key.split('|');
    const mm = `${+month.slice(5, 7)}.${month.slice(0, 4)}`;
    const amounts = splitAmount(pool, VHC_SAMPLE.map((x) => x[1]));
    const lines = VHC_SAMPLE.slice(0, amounts.length).map(([d, , partner, employee], i) => ({ description: d.replace('{m}', mm), amount: amounts[i], partner, employee }));
    const row = (p: BizProject) => p.actual.find((r) => r.month === month);
    const alloc = allocateVhc(pool, division, projects, (p) => {
      const r = row(p);
      // Mẫu: chi KD hạch toán vào mã kinh doanh (.1) → không tính; chỉ chi phí mã sản xuất (.2)
      return r ? r.costSx + (r.costChung || 0) + (p.businessCode ? 0 : r.costKd) : 0;
    });
    projects.filter((p) => p.division === division).forEach((p) => {
      const r = row(p);
      if (r) r.costAlloc = alloc.find((a) => a.projectCode === (p.productionCode || p.masterCode))?.value || 0;
    });
    return {
      id: `VHC-${division}-${month}`,
      ver: 4,
      division,
      month,
      fileName: 'Chi_phi_VHC_T01-T08.2026.xlsx',
      lines,
      total: pool,
      pool,
      alloc,
      at: '2026-09-05T09:00:00.000Z',
      by: 'ketoan',
    };
  });
};
/** Chạy 1 lần khi nạp module: phân bổ lại costAlloc mẫu theo công thức (trước khi tạo state dự án / sổ). */
const SEED_VHC = seedVhc(SEED);

// Demo CR-20261130-001 §8 — dự án DA-X (dữ liệu giả): kiểm số AC-05 / AC-07 / AC-09.
// Thêm sau khi phân bổ VHC mẫu để giữ đúng Chi phí chung 40.000.000 (không bị phân bổ lại).
const M = 1_000_000;
const DAX_PLAN: BizMonthRow[] = [
  { month: '2026-03', revenue: 0, cashIn: 0, costSx: 100 * M, costKd: 20 * M, workload: 0 },
  { month: '2026-04', revenue: 200 * M, cashIn: 200 * M, costSx: 100 * M, costKd: 16 * M, workload: 0 },
  { month: '2026-05', revenue: 0, cashIn: 0, costSx: 100 * M, costKd: 16 * M, workload: 0 },
  { month: '2026-06', revenue: 300 * M, cashIn: 300 * M, costSx: 100 * M, costKd: 16 * M, workload: 0 },
  { month: '2026-07', revenue: 0, cashIn: 0, costSx: 100 * M, costKd: 16 * M, workload: 0 },
  { month: '2026-08', revenue: 500 * M, cashIn: 500 * M, costSx: 100 * M, costKd: 16 * M, workload: 0 },
];
// TT đến 08/2026: Doanh thu 1.000tr; SX 620tr; KD 90tr; Chi phí chung (VHC phân bổ) 40tr; tiền thu 04 = 100tr, 06 = 500tr, 08 = 400tr.
const DAX_ACTUAL: BizMonthRow[] = [
  { month: '2026-03', revenue: 0, cashIn: 0, costSx: 100 * M, costKd: 15 * M, costChung: 0, costAlloc: 5 * M, workload: 0 },
  { month: '2026-04', revenue: 200 * M, cashIn: 100 * M, costSx: 105 * M, costKd: 15 * M, costChung: 0, costAlloc: 5 * M, workload: 0 },
  { month: '2026-05', revenue: 0, cashIn: 0, costSx: 100 * M, costKd: 15 * M, costChung: 0, costAlloc: 5 * M, workload: 0 },
  { month: '2026-06', revenue: 300 * M, cashIn: 500 * M, costSx: 105 * M, costKd: 15 * M, costChung: 0, costAlloc: 5 * M, workload: 0 },
  { month: '2026-07', revenue: 0, cashIn: 0, costSx: 100 * M, costKd: 15 * M, costChung: 0, costAlloc: 10 * M, workload: 0 },
  { month: '2026-08', revenue: 500 * M, cashIn: 400 * M, costSx: 110 * M, costKd: 15 * M, costChung: 0, costAlloc: 10 * M, workload: 0 },
];
const DAX_REVIEW: CloseReview = {
  strengths: 'Bàn giao đủ hạng mục theo hợp đồng',
  weaknesses: 'Chi phí SX vượt kế hoạch 20 triệu',
  advantages: 'Khách hàng nghiệm thu nhanh',
  difficulties: 'Thu tiền đợt 1 chậm so với kế hoạch',
};
const daxBase = (id: string, name: string, masterCode: string): BizProject => {
  const p = seedProject(id, name, masterCode, 'G3', 'Khách hàng mẫu 099', '2026-03-01', '2026-08-28', [1_000 * M, 600 * M, 100 * M, 0], { revenue: 1, cashIn: 1, cost: 1, workload: 1 }, ['Trần Minh Đức', 'Vũ Thị Lan']);
  return {
    ...p,
    codeIssuedAt: '2026-03-05', // ngày cấp mã ⇒ Ngày bắt đầu TT (D-13)
    pakd: [
      { version: 1, submittedAt: '2026-02-10', submittedBy: 'Trần Minh Đức', state: 'Đã duyệt', decidedAt: '2026-02-20', decidedBy: 'BOD' },
      { version: 2, submittedAt: '2026-05-04', submittedBy: 'Trần Minh Đức', state: 'Đã duyệt', decidedAt: '2026-05-12', decidedBy: 'BOD', adjust: true },
    ],
    plan: DAX_PLAN,
    pakdPlan: DAX_PLAN,
    actual: DAX_ACTUAL.map((r) => ({ ...r })),
    contract: p.contract && { ...p.contract, from: '2026-03-01', to: '2026-08-28' },
  };
};
const closeLog = (steps: [CloseStepLog['step'], string, string][]): CloseStepLog[] => steps.map(([step, by, at]) => ({ step, by, at, approve: true }));
SEED.push(
  // DA-X: AM gửi, GĐ khối đã duyệt ⇒ chờ Kế toán nhập 3 khoản (AC-01 → AC-05, AC-07, AC-09)
  seedWith(
    daxBase('BP-22', 'DA-X Tổng kết đóng dự án (mẫu CR)', '099.901'),
    {
      closeRequest: {
        state: 'Chờ CFO',
        requestedAt: '2026-09-10T09:00:00.000Z',
        requestedBy: 'Trần Minh Đức (AM)',
        role: 'AM',
        review: DAX_REVIEW,
        log: closeLog([
          ['Yêu cầu', 'Trần Minh Đức (AM)', '2026-09-10T09:00:00.000Z'],
          ['GĐK', 'Đỗ Quang Huy (GĐK)', '2026-09-11T10:00:00.000Z'],
        ]),
      },
    },
    [
      { at: '2026-09-10T09:00:00.000Z', by: 'Trần Minh Đức (AM)', action: 'Yêu cầu đóng dự án', note: 'Chờ GĐ khối duyệt đóng · kèm đánh giá ưu / nhược điểm, thuận lợi / khó khăn' },
      { at: '2026-09-11T10:00:00.000Z', by: 'Đỗ Quang Huy (GĐK)', action: 'GĐ khối duyệt đóng dự án', note: 'Chờ Kế toán duyệt đóng' },
    ],
  ),
  // DA-Y: như DA-X nhưng PAKD đã duyệt cuối không có kế hoạch tháng (file kế hoạch import không dùng — D-10); Kế toán đã nhập ⇒ chờ BOD (AC-08; BOD từ chối rồi gửi lại ⇒ AC-13)
  seedWith(
    { ...daxBase('BP-23', 'DA-Y Tổng kết — PAKD không có kế hoạch tháng (mẫu CR)', '099.902'), pakdPlan: [] },
    {
      closeRequest: {
        state: 'Chờ BOD',
        requestedAt: '2026-09-10T09:00:00.000Z',
        requestedBy: 'Trần Minh Đức (AM)',
        role: 'AM',
        review: DAX_REVIEW,
        log: closeLog([
          ['Yêu cầu', 'Trần Minh Đức (AM)', '2026-09-10T09:00:00.000Z'],
          ['GĐK', 'Đỗ Quang Huy (GĐK)', '2026-09-11T10:00:00.000Z'],
          ['CFO', 'ketoan (CFO)', '2026-09-12T14:00:00.000Z'],
        ]),
        extraCost: { finance: 10 * M, mgmt: 20 * M, other: 0, by: 'ketoan (CFO)', at: '2026-09-12T14:00:00.000Z' },
      },
    },
    [
      { at: '2026-09-10T09:00:00.000Z', by: 'Trần Minh Đức (AM)', action: 'Yêu cầu đóng dự án', note: 'Chờ GĐ khối duyệt đóng · kèm đánh giá ưu / nhược điểm, thuận lợi / khó khăn' },
      { at: '2026-09-11T10:00:00.000Z', by: 'Đỗ Quang Huy (GĐK)', action: 'GĐ khối duyệt đóng dự án', note: 'Chờ Kế toán duyệt đóng' },
      { at: '2026-09-12T14:00:00.000Z', by: 'ketoan (CFO)', action: 'Kế toán duyệt đóng dự án', note: 'Chờ BOD duyệt đóng · CP tài chính 10,000,000 · CP quản lý 20,000,000 · CP khác 0' },
    ],
  ),
);
/** Dự án mẫu có dòng chi phí hạch toán vào mã con .2.2 */
const SEED_CHILD_SX = new Set(['BP-4', 'BP-5', 'BP-8', 'BP-9']);
const seedLedger = (projects: BizProject[]): Ledger => {
  const revenue: CashInEntry[] = [];
  const cashIn: CashInEntry[] = [];
  const cost: CostEntry[] = [];
  const opex: AllocEntry[] = [];
  const mgmt: AllocEntry[] = [];
  projects.forEach((p) =>
    p.actual.forEach((r, i) => {
      const mm = `${+m0(r.month)}/${r.month.slice(0, 4)}`;
      if (r.costAlloc) opex.push({ id: `OP-${p.id}-${r.month}`, ver: 4, projectCode: p.productionCode, month: r.month, value: r.costAlloc, note: `Phân bổ chi phí chung khối ${p.division} tháng ${mm}`, division: p.division });
      if (r.costMgmt) mgmt.push({ id: `MG-${p.id}-${r.month}`, ver: 5, projectCode: p.productionCode, month: r.month, value: r.costMgmt, note: `Phân bổ chi phí quản lý tháng ${mm}` });
      const [y, m] = r.month.split('-');
      const prevM = +m === 1 ? `12.${+y - 1}` : `${+m - 1}.${y}`;
      if (r.revenue)
        revenue.push({
          id: `RV-${p.id}-${r.month}`,
          ver: 1,
          date: `${r.month}-${String(3 + (i % 9)).padStart(2, '0')}`,
          month: r.month,
          description: `Doanh thu ${p.name} tháng ${prevM}`,
          amount: r.revenue,
          partner: p.customerName.toUpperCase(),
          projectCode: p.productionCode,
          projectName: p.name,
          unitCode: '',
          unitName: '',
        });
      splitAmount(r.cashIn, [0.7, 0.3]).forEach((amount, j) =>
        cashIn.push({
          id: `CI-${p.id}-${r.month}-${j}`,
          ver: 2,
          date: `${r.month}-${String(8 + j * 9 + (i % 5)).padStart(2, '0')}`,
          month: r.month,
          description: j === 0 ? `Thu tiền doanh thu ${p.name} tháng ${prevM}` : `Thu tiền nghiệm thu đợt ${i + 1} - Hợp đồng ${p.masterCode}/2026/HĐ`,
          amount,
          partner: p.customerName.toUpperCase(),
          projectCode: p.productionCode,
          projectName: p.name,
          unitCode: p.division,
          unitName: p.division,
        }),
      );
      splitAmount(r.costSx, [0.55, 0.2, 0.12, 0.08, 0.05]).forEach((v, j) =>
        cost.push({
          id: `CO-${p.id}-${r.month}-sx${j}`,
          ver: 3,
          // Mẫu: dự án lớn hạch toán khoản thuê ngoài vào mã con của mã SX (.2.2)
          projectCode: j === 2 && SEED_CHILD_SX.has(p.id) ? `${p.productionCode}.2` : p.productionCode,
          month: r.month,
          costSx: v,
          costKd: 0,
          costChung: 0,
          note: COST_SX_NOTES[j],
        }),
      );
      splitAmount(r.costKd, [0.65, 0.35]).forEach((v, j) =>
        cost.push({ id: `CO-${p.id}-${r.month}-kd${j}`, ver: 3, projectCode: p.businessCode || p.productionCode, month: r.month, costSx: 0, costKd: v, costChung: 0, note: COST_KD_NOTES[j] }), // chi phí bán hàng hạch toán vào mã kinh doanh (.1)
      );
      splitAmount(r.costChung || 0, [0.7, 0.3]).forEach((v, j) =>
        cost.push({ id: `CO-${p.id}-${r.month}-cc${j}`, ver: 3, projectCode: p.productionCode, month: r.month, costSx: 0, costKd: 0, costChung: v, note: COST_CHUNG_NOTES[j] }),
      );
    }),
  );
  const at = '2026-09-05T09:00:00.000Z';
  const months = [...new Set(cashIn.map((e) => e.month))].sort();
  return {
    revenue,
    cashIn,
    cost,
    opex,
    mgmt,
    vhc: projects === SEED ? SEED_VHC : seedVhc(projects),
    imports: [
      { kind: 'mgmt', ver: 5, fileName: 'Chi_phi_quan_ly_T01-T08.2026.xlsx', months, lines: mgmt.length, at, by: 'ketoan' },
      { kind: 'opex', ver: 4, fileName: 'Chi_phi_VHC_T01-T08.2026.xlsx', months, lines: opex.length, at, by: 'ketoan' },
      { kind: 'cost', ver: 3, fileName: 'Chi_thuc_te_T01-T08.2026.xlsx', months, lines: cost.length, at, by: 'ketoan' },
      { kind: 'cashIn', ver: 2, fileName: 'Mau_dong_tien_thu_T01-T08.2026.xlsx', months, lines: cashIn.length, at, by: 'ketoan' },
      { kind: 'revenue', ver: 1, fileName: 'Doanh_thu_T01-T08.2026.xlsx', months, lines: revenue.length, at, by: 'ketoan' },
    ],
  };
};

interface Ctx {
  projects: BizProject[];
  ledger: Ledger;
  /**
   * Import sổ chi tiết kế toán (toàn công ty). Dữ liệu các tháng có trong file thay thế dữ liệu cũ
   * của loại sổ đó; Thu / Chi thực tế của dự án liên quan được tính lại = tổng các dòng.
   */
  importLedger: (kind: LedgerKind, entries: LedgerEntry[], months: string[], fileName: string, by: string) => void;
  /** Import file chi phí vận hành chung của 1 khối / 1 tháng: thay bảng phân bổ cũ cùng khối + tháng, tính lại chi phí dự án. */
  importVhc: (sheet: Omit<VhcSheet, 'id' | 'ver' | 'at' | 'by' | 'alloc'>, by: string) => number;
  /** Xoá 1 dòng sổ kế toán đã import; số thực tế của dự án liên quan được tính lại. */
  removeLedgerEntry: (kind: LedgerKind, id: string, by: string) => void;
  /**
   * Công nợ phải thu ⇒ sổ của Báo cáo hiệu quả dự án (một chiều):
   *  - 'revenue' Doanh thu thực tế: mỗi công nợ (trừ Dự thu) = 1 dòng;
   *  - 'cashIn'  Dòng tiền thu: mỗi lần Thu tiền = 1 dòng.
   * Thay các dòng "từ Công nợ" của sổ bằng `lines`, GIỮ dòng kế toán import; tính lại số thực tế của dự án / tháng có tổng thay đổi.
   * dropImported = true (chỉ lần nạp đầu): bỏ dòng sổ mẫu vì đã chuyển thành công nợ / lần thu mẫu.
   */
  syncReceivableLines: (kind: 'revenue' | 'cashIn', lines: CashInEntry[], by: string, dropImported?: boolean) => void;
  /** Xoá cả một lần import (phiên bản); `projectId` → chỉ xoá các dòng của dự án đó trong phiên bản. */
  removeLedgerVersion: (kind: LedgerKind, ver: number, by: string, projectId?: string) => void;
  /** Số phiên bản của lần import kế tiếp (chung cho cả 5 sổ). */
  nextLedgerVer: () => number;
  createProject: (data: BizProjectInput, by: string) => BizProject;
  updateProject: (id: string, data: BizProjectInput, by: string, note?: string) => void;
  deleteProject: (id: string) => void;
  /** Ghi số liệu theo tháng (kế hoạch hoặc thực tế) bằng dữ liệu import; tăng version. */
  importMonthly: (id: string, kind: FinKind, rows: BizMonthRow[], fileName: string, by: string) => void;
  /** Ghi đè các tháng kế hoạch có trong `rows` (tháng khác giữ nguyên) — dùng khi Kế toán duyệt "Kế hoạch khối". */
  savePlanMonths: (id: string, rows: BizMonthRow[], by: string, note: string) => void;
  /** Cập nhật ký hợp đồng → dự án chuyển "Đã ký"; tăng version. */
  saveContract: (id: string, contract: Omit<BizContract, 'updatedAt' | 'updatedBy'>, by: string) => void;
  /** Quy trình: duyệt mã / nộp PAKD / duyệt – từ chối PAKD / kết thúc dự án. */
  /** GĐK duyệt mã → hệ thống sinh Mã dự án / KD / SX, hạn PAKD = hôm nay + PAKD_DAYS. */
  approveCode: (id: string, by: string) => { deadline: string; code: string };
  /** Mở lại dự án Pending → hạn PAKD mới (trả về hạn); Đóng → Đang thực hiện + Jira reopen (chưa có .3: KD / SX / outsource; có .3: chỉ .3) (trả về ''). Mã IMIS đặt theo recordStatusOf. */
  reopenProject: (id: string, by: string) => string;
  submitPakd: (id: string, by: string, role: BizRole) => void;
  /** Lưu / gửi PAKD (bản đầu, bảo hành). Gửi: người lập ⇒ bản mới theo vai; người duyệt ở chân mình ⇒ duyệt bước đó. Trả về trạng thái sau khi gửi. */
  savePakdForm: (id: string, form: PakdFormData, by: string, submit: boolean, role: BizRole) => PakdState | undefined;
  /** Duyệt / từ chối theo chuỗi GĐ khối → Kế toán → BOD. Trả về trạng thái mới. */
  decidePakd: (id: string, approve: boolean, role: BizRole, by: string, note: string) => PakdState | undefined;
  /** Bản điều chỉnh khi dự án đang thực hiện — cùng luật với savePakdForm. */
  savePakdAdjust: (id: string, form: PakdFormData, by: string, submit: boolean, role: BizRole) => PakdState | undefined;
  /** Huỷ bản điều chỉnh đang soạn (chưa gửi). */
  cancelPakdAdjust: (id: string, by: string) => void;
  /** Kết thúc dự án Đang thực hiện ⇒ Đóng; KD / SX / outsource có hiệu lực Closed + Jira pending. */
  finishProject: (id: string, by: string) => void;
  /** AM / GĐKD / GĐ khối gửi yêu cầu đóng dự án (Đang thực hiện). Trả về trạng thái sau khi gửi. */
  requestCloseProject: (id: string, role: BizRole, by: string, review: CloseReview) => CloseState | undefined;
  /** GĐ khối / Kế toán / BOD duyệt hoặc từ chối yêu cầu đóng; BOD duyệt ⇒ dự án Đóng + mã Closed + Jira pending. */
  decideCloseProject: (id: string, approve: boolean, role: BizRole, by: string, note: string, extra?: Pick<CloseExtraCost, CloseExtraKey>) => CloseState | undefined;
  /** Thêm / xoá tài liệu đính kèm của dự án (ghi lịch sử, không tăng version). */
  setAttachments: (id: string, files: BizAttachment[], by: string, note: string) => void;
  /** Tạo mã outsource (tối đa MAX_OUTSOURCE): `issueNow` (GĐK tạo) ⇒ có hiệu lực ngay, còn lại chờ GĐK duyệt. Trả về mã mới hoặc ''. */
  addOutsourceCode: (id: string, content: string, pm: string, by: string, issueNow: boolean) => string;
  /** GĐK duyệt / từ chối (bắt buộc lý do) TẤT CẢ mã outsource đang chờ. */
  decideOutsource: (id: string, approve: boolean, by: string, note?: string) => void;
  /** Xoá mềm mã outsource (GĐK) — số được dùng lại. */
  removeOutsourceCode: (id: string, code: string, by: string) => void;
  /** Tích "Tạo mã bảo hành" (chỉ khi Đóng, không bỏ tích được) kèm PM bảo hành (trống ⇒ GĐ khối): chờ GĐK duyệt; `issueNow` (GĐK tự tích) ⇒ cấp mã ngay. Trả về mã nếu đã cấp. */
  requestWarranty: (id: string, by: string, issueNow: boolean, pm: string) => string;
  /** GĐK duyệt (sinh Mã tổng.3 Open + Jira create, dự án ⇒ Bảo hành) / từ chối (bắt buộc lý do, tích lại được). */
  decideWarranty: (id: string, approve: boolean, by: string, note?: string) => string;
  /** Đổi PM 1 mã từ /projects (D49, D53): ghi PM về dự án kinh doanh + lịch sử + Jira update_pm; mã Closed ⇒ bỏ qua. */
  setCodePm: (id: string, code: string, pm: string, by: string) => void;
  /** Đổi khối thực hiện của 1 mã (người lập PAKD khi cấp mã / PMO, Admin ở /projects): ghi lịch sử; đơn onsite / OT chờ duyệt của mã chuyển sang HOD khối mới. */
  setCodeDivision: (id: string, code: string, division: string, by: string) => void;
  /** Mục tiêu giá trị hợp đồng ký theo năm / khối. */
  targets: SignTargets;
  setYearTargets: (year: string, byDivision: Record<string, number>) => void;
}

const BusinessProjectContext = createContext<Ctx | null>(null);

export const BusinessProjectProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [projects, setProjects] = useState<BizProject[]>(SEED);
  const [ledger, setLedger] = useState<Ledger>(() => seedLedger(SEED));
  const ledgerRef = React.useRef(ledger);
  ledgerRef.current = ledger;
  const [targets, setTargets] = useState<SignTargets>(SEED_TARGETS);
  const setYearTargets = (year: string, byDivision: Record<string, number>) => setTargets((prev) => ({ ...prev, [year]: byDivision }));

  const createProject = (data: BizProjectInput, by: string) => {
    const at = now();
    const p: BizProject = {
      ...data,
      codeDivisions: cleanCodeDivisions(data, data.masterCode),
      id: `BP-${Date.now()}`,
      version: 1,
      pakd: [],
      plan: [],
      actual: [],
      createdAt: at,
      updatedAt: at,
      history: [{ at, by, action: 'Tạo dự án', note: 'Version 1' }],
    };
    setProjects((prev) => [p, ...prev]);
    return p;
  };

  const updateProject = (id: string, data: BizProjectInput, by: string, note?: string) => {
    const at = now();
    setProjects((prev) =>
      prev.map((p) => {
        if (p.id !== id) return p;
        // Form sửa chỉ đổi PM của mã con (outsource chưa bị từ chối, bảo hành đã cấp mã); trạng thái mã giữ theo bản hiện tại.
        const extra: BizHistory[] = [];
        const pmOf = (code: string) => (data.outsourceCodes || []).find((o) => !o.deletedAt && o.code === code)?.pm;
        const closed = mainCodesClosed(p);
        const outsourceCodes = p.outsourceCodes?.map((o) => {
          const pm = pmOf(o.code);
          if (closed || o.deletedAt || o.state === 'Từ chối' || pm === undefined || pm === o.pm) return o;
          extra.push({ at, by, action: 'Cập nhật PM outsource', note: `${o.code} · ${pm || 'bỏ PM'}` });
          return { ...o, pm };
        });
        let warranty = p.warranty;
        const wPm = data.warranty?.pm;
        const warClosed = !!warranty?.code && codeRecordStatus(p, warranty.code) === 'Closed';
        // Chờ HOD duyệt ⇒ không đổi PM bảo hành (đổi sau khi được cấp mã).
        if (warranty?.state === 'Đã cấp mã' && !warClosed && wPm !== undefined && wPm !== warranty.pm) {
          extra.push({ at, by, action: 'Cập nhật PM bảo hành', note: `${warranty.code || warrantyCodeOf(p.masterCode)} · ${wPm || 'bỏ PM'}` });
          warranty = { ...warranty, pm: wPm };
        }
        // Khối thực hiện theo mã: mã Closed giữ khối cũ; mỗi mã đổi khối ghi 1 dòng lịch sử + chuyển người duyệt.
        const wanted = { ...(data.codeDivisions || {}) };
        const allCodes = [p.businessCode || PENDING_KD, p.productionCode || PENDING_SX, p.warranty?.code || '', ...liveOutsource(p).map((o) => o.code)].filter(Boolean);
        allCodes.forEach((c) => {
          if (c.startsWith('.') || codeRecordStatus(p, c) !== 'Closed') return;
          wanted[c] = execDivisionOf(p, c);
        });
        const after = { division: data.division, productionCode: p.productionCode, codeDivisions: wanted };
        const codeDivisions = cleanCodeDivisions(after);
        allCodes.forEach((c) => {
          const from = execDivisionOf(p, c);
          const to = execDivisionOf({ ...after, codeDivisions }, c);
          if (from === to || c.startsWith('.')) return;
          extra.push(
            { at, by, action: 'Đổi khối thực hiện', note: `${c}: ${from} ⇒ ${to}${to === data.division ? ' (theo khối dự án)' : ''}` },
            { at, by: 'Hệ thống', action: 'Chuyển người duyệt', note: `Đơn onsite / OT / timesheet chờ duyệt của mã ${c} chuyển sang HOD khối ${to}; đơn đã duyệt giữ nguyên` },
          );
        });
        return {
          ...p,
          ...data,
          codeDivisions,
          // Mã Closed: giữ nguyên PM KD / SX / outsource.
          ...(closed ? { businessPm: p.businessPm, productionPm: p.productionPm, outsourcePm: p.outsourcePm } : {}),
          outsourceCodes,
          warranty,
          version: p.version + 1,
          updatedAt: at,
          history: [...p.history, { at, by, action: 'Cập nhật', note: note || `Version ${p.version + 1}` }, ...extra],
        };
      }),
    );
  };

  const deleteProject = (id: string) => setProjects((prev) => prev.filter((p) => p.id !== id || !canDeleteProject(p)));

  const today = () => now().slice(0, 10);
  /** Cập nhật 1 dự án + ghi lịch sử. */
  const patch = (id: string, fn: (p: BizProject) => Partial<BizProject>, by: string, action: string, note?: string) => patchLog(id, fn, [{ by, action, note }]);
  /** Cập nhật 1 dự án + ghi nhiều dòng lịch sử. */
  const patchLog = (id: string, fn: (p: BizProject) => Partial<BizProject>, logs: Omit<BizHistory, 'at'>[]) => {
    const at = now();
    setProjects((prev) =>
      prev.map((p) => {
        if (p.id !== id) return p;
        const next = { ...p, ...fn(p), updatedAt: at };
        // Đổi trạng thái dự án ⇒ ghi kèm "Mã IMIS: … ⇒ …" vào dòng lịch sử đầu.
        const rec = recordChangeNote(p, next);
        const rows = logs.map((l, i) => ({ at, ...l, ...(i === 0 && rec ? { note: l.note ? `${l.note} · ${rec}` : rec } : {}) }));
        return { ...next, history: [...p.history, ...rows] };
      }),
    );
  };

  const dmyOf = (d: string) => d.split('-').reverse().join('/');
  const approveCode = (id: string, by: string) => {
    const pakdDeadline = addDays(today(), PAKD_DAYS);
    const p0 = projects.find((p) => p.id === id);
    const code = p0?.masterCode || nextMasterCode(projects, p0?.customerCode || '');
    patch(
      id,
      (p) => ({ status: 'Chưa có PAKD', codeIssuedAt: today(), pakdDeadline, ...codesFrom(code), codeDivisions: cleanCodeDivisions({ ...p, ...codesFrom(code) }, code) }),
      by,
      'Duyệt mã dự án',
      `Cấp mã ${code} · Hạn lập PAKD: ${dmyOf(pakdDeadline)}`,
    );
    return { deadline: pakdDeadline, code };
  };

  const reopenProject = (id: string, by: string) => {
    const p0 = projects.find((p) => p.id === id);
    if (p0?.status === 'Kết thúc') {
      // Đã chốt 04/11: đang có yêu cầu bảo hành chờ duyệt ⇒ không mở lại.
      if (p0.warranty?.state === 'Chờ HOD duyệt') return '';
      // Đã chốt 04/11: có .3 ⇒ chỉ mở lại .3 (KD / SX / outsource giữ Closed); chưa có ⇒ mở lại KD / SX / outsource.
      const codes = lifecycleCodes(p0);
      const reopenedClose = p0.closeRequest?.state === 'Đã duyệt' ? { ...p0.closeRequest, reopenedAt: vnToday() } : p0.reopenedClose;
      patchLog(id, () => ({ status: 'Đang thực hiện', closedAt: undefined, closeRequest: undefined, reopenedClose }), [
        { by, action: 'Mở lại dự án', note: `Đóng ⇒ Đang thực hiện${inWarrantyPhase(p0) ? ' (KD / SX / outsource vẫn Closed)' : ''}` },
        { by: 'Hệ thống', action: 'Đồng bộ Jira', note: `Đã gửi Jira reopen: mã ${codes.join(', ')}` },
      ]);
      return '';
    }
    if (p0?.status !== 'Pending') return '';
    const pakdDeadline = addDays(today(), PAKD_DAYS);
    patch(
      id,
      (p) => {
        const w = workingPakd(p);
        return { status: w ? statusAfterPakd({ status: 'Chưa có PAKD' }, w) : 'Chưa có PAKD', pakdDeadline, closedAt: undefined };
      },
      by,
      'Mở lại dự án',
      `Hạn PAKD mới: ${dmyOf(pakdDeadline)}`,
    );
    return pakdDeadline;
  };

  /** Hết hạn PAKD_DAYS ngày mà PAKD chưa qua bước Kế toán → tự động chuyển Pending. */
  useEffect(() => {
    const t = today();
    const waiting = (p: BizProject) => p.status === 'Chưa có PAKD' || p.status === 'PAKD chờ duyệt' || p.status === 'Reject';
    const overdue = projects.filter((p) => waiting(p) && !passedAccountant(p) && p.pakdDeadline && p.pakdDeadline < t);
    if (!overdue.length) return;
    const at = now();
    const ids = new Set(overdue.map((p) => p.id));
    setProjects((prev) =>
      prev.map((p) =>
        ids.has(p.id) && waiting(p)
          ? {
              ...p,
              status: 'Pending',
              closedAt: t,
              updatedAt: at,
              history: [
                ...p.history,
                {
                  at,
                  by: 'Hệ thống',
                  action: 'Tự động chuyển Pending',
                  note: `Quá ${PAKD_DAYS} ngày (hạn ${dmyOf(p.pakdDeadline!)}) ${p.pakd.length ? 'PAKD chưa qua bước Kế toán' : 'chưa có PAKD'}${lifecycleCodes(p).length ? ` · Mã IMIS: ${lifecycleCodes(p).join(', ')} ⇒ On-hold` : ''}`,
                },
              ],
            }
          : p,
      ),
    );
  }, [projects]);

  /** Bản mới do người lập gửi: trạng thái theo vai cao nhất; BOD lập ⇒ Đã duyệt ngay. */
  const newVersion = (p: BizProject, by: string, role: BizRole, extra: Partial<PakdVersion>): PakdVersion => {
    const state = pakdEntryState(role);
    return { version: nextPakdVersion(p), submittedAt: today(), submittedBy: by, state, ...(state === 'Đã duyệt' ? { decidedAt: today(), decidedBy: role } : {}), ...extra };
  };
  const kindOf = (p: BizProject): Partial<PakdVersion> => (p.status === 'Bảo hành' ? { warranty: true } : {});

  const submitPakd = (id: string, by: string, role: BizRole) => {
    const p0 = projects.find((x) => x.id === id);
    if (!p0 || isPakdLocked(p0)) return;
    patch(
      id,
      (p) => {
        const v = newVersion(p, by, role, kindOf(p));
        return { status: statusAfterPakd(p, v), pakd: [...p.pakd, v] };
      },
      by,
      'Nộp PAKD',
      pakdTargetLabel(pakdEntryState(role)),
    );
  };

  /** Áp số liệu PAKD vào dự án: doanh thu, chi phí, hợp đồng, thời gian, kế hoạch theo tháng. */
  const applyPakd = (p: BizProject, f: PakdFormData, by: string): Partial<BizProject> => {
    const t = pakdTotals(f);
    const signed = f.contractState === 'Đã ký';
    const plan = pakdMonthlyPlan(f);
    // Giá trị trên PAKD đã gồm phụ lục ⇒ số gốc = giá trị PAKD − phụ lục (không cộng phụ lục 2 lần)
    const add = effectiveOf(0, '', p.contract?.addenda || []);
    const keepDay = (old: string | undefined, month: string, day: string) => (month ? (old?.startsWith(month) ? old : `${month}-${day}`) : old || '');
    const to = add.to || keepDay(p.contract?.to, f.endMonth, '28');
    return {
      expectedRevenue: t.revenue,
      plannedProductionCost: t.sx,
      plannedBusinessCost: t.kd,
      contractSigned: signed,
      expectedSignDate: signed ? f.contractDate || p.expectedSignDate : f.expectedSignMonth ? `${f.expectedSignMonth}-01` : p.expectedSignDate,
      ...(signed && f.startMonth ? { startDate: `${f.startMonth}-01` } : {}),
      ...(signed && f.endMonth ? { endDate: `${f.endMonth}-28` } : {}),
      pakdPlan: plan,
      ...(plan.length ? { plan, planImport: { fileName: 'PAKD lập trên hệ thống', at: now(), by } } : {}),
      ...(signed && !(p.contract && isLiquidated(p.id))
        ? {
            contract: {
              ...(p.contract || { deviationReason: '', files: [], addenda: [] }),
              number: f.contractNo || p.contract?.number || '',
              signDate: f.contractDate || p.contract?.signDate || '',
              value: f.contractValue,
              // PAKD lập trước khi có trường Liên danh (undefined) ⇒ giữ liên danh đang có của hợp đồng
              ...(f.jointVenture === undefined ? {} : { jointVenture: f.jointVenture, jvShares: f.jointVenture ? f.jvShares || [] : [] }),
              baseValue: f.contractValue - add.value,
              from: keepDay(p.contract?.from, f.startMonth, '01'),
              to,
              baseTo: add.to ? p.contract?.baseTo || p.contract?.to : to,
              updatedAt: now(),
              updatedBy: by,
            },
          }
        : {}),
    };
  };
  const pakdSummary = (f: PakdFormData) => {
    const t = pakdTotals(f);
    return `${f.contractState} · Doanh thu ${Math.round(t.revenue).toLocaleString('en-US')} · Chi phí ${Math.round(t.cost).toLocaleString('en-US')}${f.contractState === 'Đã ký' && f.jointVenture ? ` · liên danh ${f.jvShares?.length || 0} đơn vị` : ''}`;
  };

  /** Duyệt / từ chối 1 bản: duyệt ⇒ bước kế tiếp; từ chối ⇒ ghi bước từ chối (cấp liền trước duyệt lại). */
  const decideVersion = (v: PakdVersion, approve: boolean, role: BizRole, note: string): PakdVersion =>
    approve
      ? { ...v, state: pakdApproveTo(v, role), rejectedStep: undefined, decidedAt: today(), decidedBy: role, note: note || (v.state === 'Từ chối' ? undefined : v.note) }
      : { ...v, state: 'Từ chối', rejectedStep: pakdRejectStep(v), decidedAt: today(), decidedBy: role, note };
  const kindText = (v: Pick<PakdVersion, 'adjust' | 'warranty'>) => (v.adjust ? 'điều chỉnh ' : v.warranty ? 'bảo hành ' : '');

  const savePakdForm = (id: string, form: PakdFormData, by: string, submit: boolean, role: BizRole) => {
    const p0 = projects.find((x) => x.id === id);
    if (!p0 || isPakdLocked(p0)) return undefined;
    const f: PakdFormData = { ...form, savedAt: now(), savedBy: by };
    const w = workingPakd(p0);
    const kind = kindText(kindOf(p0));
    // "Lưu" giữ nguyên bước duyệt.
    if (!submit) {
      patch(id, () => ({ pakdForm: f }), by, `Lưu PAKD ${kind}`.trim(), w ? `V${w.version} · giữ bước: ${pakdStateLabel(w)}` : 'Nháp');
      return w?.state;
    }
    // Người duyệt sửa ở chân mình ⇒ "Gửi" = duyệt bước đó, giữ bản và người nộp gốc.
    const edit = isApproverEdit(w, role);
    const v = edit ? decideVersion(w!, true, role, '') : newVersion(p0, by, role, kindOf(p0));
    patch(
      id,
      (p) => ({ ...applyPakd(p, f, by), pakdForm: f, status: statusAfterPakd(p, v), pakd: edit ? [...p.pakd.slice(0, -1), v] : [...p.pakd, v] }),
      by,
      edit ? `${role} sửa & duyệt PAKD ${kind}`.trim() : `Nộp PAKD ${kind}`.trim(),
      `V${v.version} · ${pakdSummary(f)} · ${pakdTargetLabel(v.state)}`,
    );
    return v.state;
  };

  const savePakdAdjust = (id: string, form: PakdFormData, by: string, submit: boolean, role: BizRole) => {
    const p0 = projects.find((x) => x.id === id);
    if (!p0) return undefined;
    const f = lockLiquidated(p0, { ...form, savedAt: now(), savedBy: by });
    const w = workingPakd(p0);
    if (!submit) {
      patch(id, () => ({ pakdDraft: f }), by, 'Lưu điều chỉnh PAKD', w ? `V${w.version} · giữ bước: ${pakdStateLabel(w)}` : 'Nháp');
      return w?.state;
    }
    const edit = isApproverEdit(w, role);
    const v = edit ? decideVersion(w!, true, role, '') : newVersion(p0, by, role, { adjust: true });
    // BOD lập / duyệt bước cuối ⇒ áp dụng bản điều chỉnh ngay.
    const done = v.state === 'Đã duyệt';
    patch(
      id,
      (p) => ({
        ...(done ? { ...applyPakd(p, f, by), pakdForm: f, pakdDraft: undefined } : { pakdDraft: f }),
        pakd: edit ? [...p.pakd.slice(0, -1), v] : [...p.pakd, v],
      }),
      by,
      edit ? `${role} sửa & duyệt điều chỉnh PAKD` : 'Gửi điều chỉnh PAKD',
      `V${v.version} · ${pakdSummary(f)} · ${pakdTargetLabel(v.state)}`,
    );
    if (done) ctActions.syncMilestones(by, id, p0.pakdForm?.milestones || [], f.milestones);
    return v.state;
  };
  const cancelPakdAdjust = (id: string, by: string) => patch(id, () => ({ pakdDraft: undefined }), by, 'Huỷ bản điều chỉnh PAKD');

  const decidePakd = (id: string, approve: boolean, role: BizRole, by: string, note: string) => {
    const p0 = projects.find((x) => x.id === id);
    const w = p0 && !isPakdLocked(p0) ? workingPakd(p0) : undefined;
    note = note.trim();
    if (!w || !canDecidePakd(w, role) || (!approve && !note)) return undefined;
    const v = decideVersion(w, approve, role, note);
    const draft = p0?.pakdDraft && lockLiquidated(p0, p0.pakdDraft);
    patch(
      id,
      (p) => ({
        // Bản điều chỉnh: duyệt bước cuối ⇒ áp số liệu mới; còn lại giữ bản đang áp dụng.
        ...(v.state === 'Đã duyệt' && v.adjust && draft ? { ...applyPakd(p, draft, by), pakdForm: draft, pakdDraft: undefined } : {}),
        pakd: [...p.pakd.slice(0, -1), v],
        status: statusAfterPakd(p, v),
      }),
      by,
      `${role} ${approve ? 'duyệt' : 'từ chối'} ${kindText(w)}PAKD`,
      `V${v.version} · ${approve ? pakdTargetLabel(v.state) : `trả về: ${pakdWaitingText(v)}`}${note ? ` · ${note}` : ''}`,
    );
    if (v.state === 'Đã duyệt' && v.adjust && p0 && draft) ctActions.syncMilestones(by, id, p0.pakdForm?.milestones || [], draft.milestones);
    return v.state;
  };

  const finishProject = (id: string, by: string) => {
    const p0 = projects.find((p) => p.id === id);
    // Đã chốt 04/11: còn mã outsource chờ duyệt ⇒ chưa cho kết thúc.
    if (p0?.status !== 'Đang thực hiện' || pendingOutsource(p0).length) return;
    const codes = lifecycleCodes(p0);
    patchLog(id, () => ({ status: 'Kết thúc', closedAt: today() }), [
      { by, action: 'Đóng dự án', note: 'Dự án ⇒ Đóng' },
      { by: 'Hệ thống', action: 'Đồng bộ Jira', note: `Đã gửi Jira pending: mã ${codes.join(', ')}` },
    ]);
  };


  const requestCloseProject = (id: string, role: BizRole, by: string, review: CloseReview): CloseState | undefined => {
    const p0 = projects.find((p) => p.id === id);
    if (!p0 || p0.status !== 'Đang thực hiện' || !canRequestClose(role) || isClosePending(p0) || pendingOutsource(p0).length || closeReviewMissing(review).length) return;
    const state = closeEntryState(role);
    const at = now();
    const rv: CloseReview = { strengths: review.strengths.trim(), weaknesses: review.weaknesses.trim(), advantages: review.advantages.trim(), difficulties: review.difficulties.trim() };
    // Gửi lại sau khi bị từ chối ⇒ 3 khoản của lần trước (D-9); yêu cầu đầu tiên sau khi mở lại ⇒ 3 khoản của lần đã duyệt gần nhất (D-23)
    const prev = p0.closeRequest?.state === 'Từ chối' ? p0.closeRequest.extraCost || p0.closeRequest.prevExtraCost : !p0.closeRequest ? p0.reopenedClose?.extraCost : undefined;
    const req: BizCloseRequest = { state, requestedAt: at, requestedBy: by, role, review: rv, log: [{ step: 'Yêu cầu', by, at, approve: true }], ...(prev ? { prevExtraCost: prev } : {}) };
    patch(id, () => ({ closeRequest: req }), by, 'Yêu cầu đóng dự án', `${closeTargetLabel(state)}${role !== 'AM' ? ' (bỏ qua bước GĐ khối)' : ''} · kèm đánh giá ưu / nhược điểm, thuận lợi / khó khăn`);
    return state;
  };

  const decideCloseProject = (id: string, approve: boolean, role: BizRole, by: string, note: string, extra?: Pick<CloseExtraCost, CloseExtraKey>): CloseState | undefined => {
    const p0 = projects.find((p) => p.id === id);
    if (!p0 || !canDecideClose(p0, role)) return;
    const c = p0.closeRequest!;
    const step = closePendingStep(c)!;
    const at = now();
    const log = [...c.log, { step, by, at, approve, note: note || undefined }];
    // Kế toán duyệt: bắt buộc nhập 3 khoản chi phí tài chính / quản lý / khác
    if (approve && step === 'CFO' && !extra) return;
    const extraCost = approve && step === 'CFO' && extra ? { ...extra, by, at } : c.extraCost;
    const money = (n: number) => Math.round(n).toLocaleString('en-US');
    const extraNote = approve && step === 'CFO' && extra ? `CP tài chính ${money(extra.finance)} · CP quản lý ${money(extra.mgmt)} · CP khác ${money(extra.other)}` : '';
    if (!approve) {
      patch(id, () => ({ closeRequest: { ...c, state: 'Từ chối', rejectedStep: step, log } }), by, `${PAKD_STEP_LABEL[step]} từ chối đóng dự án`, `Trả về ${c.requestedBy}${note ? ` · ${note}` : ''}`);
      return 'Từ chối';
    }
    const next = closeApproveTo(c.state);
    if (next !== 'Đã duyệt') {
      patch(id, () => ({ closeRequest: { ...c, state: next, log, extraCost } }), by, `${PAKD_STEP_LABEL[step]} duyệt đóng dự án`, `${closeTargetLabel(next)}${extraNote ? ` · ${extraNote}` : ''}${note ? ` · ${note}` : ''}`);
      return next;
    }
    if (pendingOutsource(p0).length) return;
    const codes = lifecycleCodes(p0);
    // Ngày đóng / ngày chốt theo giờ Việt Nam (NFR-004); chốt đầu vào bảng tổng kết (D-3, FR-012)
    const closedAt = vnToday();
    const snapshot: CloseSnapshot = {
      at: closedAt,
      pakdVersion: planPakdOf(p0)?.version ?? null,
      expectedRevenue: p0.expectedRevenue,
      plannedProductionCost: p0.plannedProductionCost,
      plannedBusinessCost: p0.plannedBusinessCost,
      pakdPlan: p0.pakdPlan || [],
      actual: p0.actual,
    };
    patchLog(id, () => ({ status: 'Kết thúc', closedAt, closeRequest: { ...c, state: 'Đã duyệt', log, extraCost, snapshot } }), [
      { by, action: 'BOD duyệt đóng dự án', note: `Dự án ⇒ Đóng${note ? ` · ${note}` : ''}` },
      { by: 'Hệ thống', action: 'Đồng bộ Jira', note: `Đã gửi Jira pending: mã ${codes.join(', ')}` },
    ]);
    return 'Đã duyệt';
  };

  const live = (o: BizOutsource) => !o.deletedAt;
  const addOutsourceCode = (id: string, content: string, pm: string, by: string, issueNow: boolean) => {
    const p0 = projects.find((p) => p.id === id);
    const code = p0 ? nextOutsourceCode(p0) : '';
    content = content.trim();
    if (!p0 || !code || !content) return '';
    pm = pm || p0.salesDirector || '';
    const state: OutsourceState = issueNow ? 'Có hiệu lực' : 'Chờ HOD duyệt';
    const item: BizOutsource = { code, content, pm, state, createdAt: now(), createdBy: by, ...(issueNow ? { decidedAt: now(), decidedBy: by } : {}) };
    patch(
      id,
      (p) => ({ outsourceCodes: [...(p.outsourceCodes || []), item] }),
      by,
      'Tạo mã outsource',
      `${code} · PM ${pm || '—'} · Nội dung: ${content} · ${issueNow ? 'Có hiệu lực' : 'Chờ HOD duyệt'}`,
    );
    return code;
  };
  const decideOutsource = (id: string, approve: boolean, by: string, note = '') => {
    note = note.trim();
    const p0 = projects.find((p) => p.id === id);
    if (!p0 || mainCodesClosed(p0) || (!approve && !note)) return;
    const at = now();
    setProjects((prev) =>
      prev.map((p) => {
        if (p.id !== id) return p;
        const codes = (p.outsourceCodes || []).filter((o) => live(o) && o.state === 'Chờ HOD duyệt').map((o) => o.code);
        if (!codes.length) return p;
        return {
          ...p,
          outsourceCodes: (p.outsourceCodes || []).map((o) =>
            live(o) && o.state === 'Chờ HOD duyệt' ? { ...o, state: approve ? 'Có hiệu lực' : 'Từ chối', decidedAt: at, decidedBy: by, rejectReason: approve ? undefined : note } : o,
          ),
          updatedAt: at,
          history: [...p.history, ...codes.map((c) => ({ at, by, action: approve ? 'Duyệt mã outsource' : 'Từ chối mã outsource', note: note ? `${c} · ${note}` : c }))],
        };
      }),
    );
  };
  const removeOutsourceCode = (id: string, code: string, by: string) => {
    const p0 = projects.find((p) => p.id === id);
    if (!p0 || mainCodesClosed(p0)) return;
    patch(id, (p) => ({ outsourceCodes: (p.outsourceCodes || []).map((o) => (live(o) && o.code === code ? { ...o, deletedAt: now(), deletedBy: by } : o)) }), by, 'Xoá mã outsource', code);
  };

  // Mã bảo hành — ghi lịch sử, không tăng version; đã tích / đã cấp thì không huỷ / xoá.
  const issueWarranty = (p0: BizProject, w: BizWarranty, by: string, note = '') => {
    const code = warrantyCodeOf(p0.masterCode);
    const pm = w.pm || p0.salesDirector;
    const v = nextPakdVersion(p0);
    // Đã chốt 04/11: tạo sẵn PAKD bảo hành V(n+1) Nháp chép từ bản áp dụng.
    const draft = p0.pakdForm ? { ...p0.pakdForm, savedAt: now(), savedBy: 'Hệ thống' } : undefined;
    patchLog(p0.id, () => ({ status: 'Bảo hành', pakdForm: draft, pakdDraft: undefined, pakdDeadline: undefined, warranty: { ...w, state: 'Đã cấp mã', code, pm, decidedAt: now(), decidedBy: by, rejectReason: undefined, mainClosedAt: p0.closedAt } }), [
      { by, action: 'Duyệt mã bảo hành', note: `${code} · PM ${pm || '—'} · Dự án ⇒ Bảo hành${note ? ` · ${note}` : ''}` },
      { by: 'Hệ thống', action: 'Đồng bộ Jira', note: `Đã gửi Jira create: mã ${code}` },
      { by: 'Hệ thống', action: 'Tạo PAKD bảo hành', note: `V${v} Nháp — chép từ bản áp dụng V${v - 1} · không áp hạn ${PAKD_DAYS} ngày` },
    ]);
    return code;
  };
  const requestWarranty = (id: string, by: string, issueNow: boolean, pm: string) => {
    const p0 = projects.find((p) => p.id === id);
    if (!p0 || !canRequestWarranty(p0) || warrantyActive(p0.warranty)) return '';
    const base: BizWarranty = { state: 'Chờ HOD duyệt', code: '', pm: pm.trim(), requestedAt: now(), requestedBy: by };
    if (issueNow) return issueWarranty(p0, base, by);
    patch(id, () => ({ warranty: base }), by, 'Yêu cầu mã bảo hành', `${warrantyCodeOf(p0.masterCode)} · PM ${base.pm || `mặc định GĐ khối (${p0.salesDirector || '—'})`} · Chờ HOD duyệt`);
    return '';
  };
  const decideWarranty = (id: string, approve: boolean, by: string, note = '') => {
    const p0 = projects.find((p) => p.id === id);
    const w = p0?.warranty;
    note = note.trim();
    if (!p0 || w?.state !== 'Chờ HOD duyệt' || (!approve && !note)) return '';
    if (approve) return issueWarranty(p0, w, by, note);
    patch(id, () => ({ warranty: { ...w, state: 'Từ chối', decidedAt: now(), decidedBy: by, rejectReason: note } }), by, 'Từ chối mã bảo hành', note);
    return '';
  };

  const setCodePm = (id: string, code: string, pm: string, by: string) => {
    const p0 = projects.find((p) => p.id === id);
    if (!p0 || codeRecordStatus(p0, code) === 'Closed') return;
    const kind = code === p0.businessCode || code === p0.productionCode ? 'main' : p0.warranty?.code === code ? 'warranty' : 'outsource';
    const action = kind === 'main' ? 'Cập nhật PM' : kind === 'warranty' ? 'Cập nhật PM bảo hành' : 'Cập nhật PM outsource';
    patchLog(
      id,
      (p) =>
        code === p.businessCode
          ? { businessPm: pm }
          : code === p.productionCode
            ? { productionPm: pm }
            : kind === 'warranty'
              ? { warranty: { ...p.warranty!, pm } }
              : { outsourceCodes: p.outsourceCodes?.map((o) => (o.code === code ? { ...o, pm } : o)) },
      [
        { by, action, note: `${code} · ${pm} (từ /projects)` },
        ...(jiraOf(p0, code) === 'Đã tạo' ? [{ by: 'Hệ thống', action: 'Đồng bộ Jira', note: `Đã gửi Jira update_pm: mã ${code}` }] : []),
      ],
    );
  };

  const setCodeDivision = (id: string, code: string, division: string, by: string) => {
    const p0 = projects.find((p) => p.id === id);
    if (!p0 || !code || execDivisionOf(p0, code) === division) return;
    const before = execDivisionOf(p0, code);
    patchLog(
      id,
      (p) => {
        const next = { ...(p.codeDivisions || {}) };
        if (division === defaultDivisionOf({ ...p, codeDivisions: next }, code)) delete next[code];
        else next[code] = division;
        return { codeDivisions: next };
      },
      [
        { by, action: 'Đổi khối thực hiện', note: `${code}: ${before} ⇒ ${division}${division === p0.division ? ' (về khối dự án)' : ''}` },
        { by: 'Hệ thống', action: 'Chuyển người duyệt', note: `Đơn onsite / OT / timesheet chờ duyệt của mã ${code} chuyển sang HOD khối ${division}; đơn đã duyệt giữ nguyên` },
      ],
    );
  };

  const setAttachments = (id: string, files: BizAttachment[], by: string, note: string) => {
    const at = now();
    setProjects((prev) =>
      prev.map((p) =>
        p.id === id ? { ...p, attachments: files, updatedAt: at, history: [...p.history, { at, by, action: 'Cập nhật tài liệu đính kèm', note }] } : p,
      ),
    );
  };

  /**
   * Lưu hợp đồng, không qua duyệt (D-1, D-9). `input.value` / `input.to` là số GỐC nhập ở popup; giá trị / hạn hiện hành = gốc + phụ lục.
   * PAKD, Doanh thu dự kiến và kế hoạch theo tháng sinh từ PAKD tự đổi theo giá trị hiện hành (D-8); hạn mới đổi cả tháng kết thúc PAKD và ngày kết thúc dự án (D-16).
   */
  const saveContract = (id: string, input: Omit<BizContract, 'updatedAt' | 'updatedBy'>, by: string) => {
    const at = now();
    const eff = effectiveOf(input.value, input.to, input.addenda);
    const contract = { ...input, baseValue: input.value, baseTo: input.to, value: eff.value, to: eff.to };
    const derived = (p: BizProject): Partial<BizProject> => {
      const form = syncContractToPakd(p.pakdForm, contract);
      const plan = form && p.planImport?.fileName === 'PAKD lập trên hệ thống' ? pakdMonthlyPlan(form) : [];
      const delta = eff.value - input.value - addendaDelta(p.contract);
      return { pakdForm: form, expectedRevenue: p.expectedRevenue + delta, ...(eff.to && eff.to !== p.contract?.to ? { endDate: eff.to } : {}), ...(plan.length ? { plan, pakdPlan: plan } : {}) };
    };
    /** Bản PAKD đang trong luồng duyệt: nhớ số lúc nộp để màn duyệt báo hợp đồng đổi sau khi nộp (D-17). */
    const markChanged = (p: BizProject): Partial<BizProject> => {
      const w = workingPakd(p);
      if (!w) return {};
      return { pakd: [...p.pakd.slice(0, -1), { ...w, contractBase: w.contractBase || pakdContractInfo(p, w), contractChangedAt: at, contractChangedBy: by }] };
    };
    setProjects((prev) =>
      prev.map((p) =>
        p.id === id
          ? {
              ...p,
              contractSigned: true,
              contract: { ...contract, updatedAt: at, updatedBy: by },
              // Thông tin HĐ tự cập nhật xuống PAKD (bản đang áp dụng và bản điều chỉnh nếu có)
              ...derived(p),
              ...markChanged(p),
              pakdDraft: syncContractToPakd(p.pakdDraft, contract),
              version: p.version + 1,
              updatedAt: at,
              history: [
                ...p.history,
                {
                  at,
                  by,
                  action: p.contract ? 'Cập nhật hợp đồng' : 'Ký hợp đồng',
                  note: `HĐ ${contract.number} · ${contract.addenda.length} phụ lục · giá trị ${Math.round(contract.value).toLocaleString('en-US')}${contract.value !== contract.baseValue ? ` (gốc ${Math.round(contract.baseValue).toLocaleString('en-US')})` : ''}${contract.jointVenture ? ` · liên danh ${contract.jvShares?.length || 0} đơn vị` : ''} · Version ${p.version + 1}`,
                },
              ],
            }
          : p,
      ),
    );
  };

  const importMonthly = (id: string, kind: FinKind, rows: BizMonthRow[], fileName: string, by: string) => {
    const at = now();
    const sorted = [...rows].sort((a, b) => a.month.localeCompare(b.month));
    const action = kind === 'plan' ? 'Import kế hoạch' : 'Import thực tế';
    setProjects((prev) =>
      prev.map((p) =>
        p.id === id
          ? {
              ...p,
              ...(kind === 'plan' ? { plan: sorted, planImport: { fileName, at, by } } : { actual: sorted, actualImport: { fileName, at, by } }),
              version: p.version + 1,
              updatedAt: at,
              history: [...p.history, { at, by, action, note: `${fileName} · ${rows.length} tháng · Version ${p.version + 1}` }],
            }
          : p,
      ),
    );
  };

  // @an-giao-dien LOGIC: savePlanMonths (ghi kế hoạch tháng vào project.plan) không còn được gọi — màn Lập kế hoạch khối đã bỏ 14/12/2026. Số kế hoạch có sẵn vẫn được đọc.
  const savePlanMonths = (id: string, rows: BizMonthRow[], by: string, note: string) => {
    const at = now();
    setProjects((prev) =>
      prev.map((p) => {
        if (p.id !== id) return p;
        const map = new Map<string, BizMonthRow>(p.plan.map((r) => [r.month, r]));
        rows.forEach((r) => map.set(r.month, { ...r }));
        return {
          ...p,
          plan: [...map.values()].sort((a, b) => a.month.localeCompare(b.month)),
          planImport: { fileName: 'Kế hoạch khối', at, by },
          version: p.version + 1,
          updatedAt: at,
          history: [...p.history, { at, by, action: 'Duyệt kế hoạch khối', note: `${note} · Version ${p.version + 1}` }],
        };
      }),
    );
  };

  /** Tính lại Doanh thu / Thu / Chi thực tế của các dự án liên quan trong `months` từ bộ dòng sổ `next`. */
  const recomputeProjects = (kind: LedgerKind, next: LedgerEntry[], months: string[], touched: Set<string>, by: string, note: string) => {
    const at = now();
    const inMonths = (e: { month: string }) => months.includes(e.month);
    const total = (lines: LedgerEntry[], which: 0 | 1 | 2) => lines.reduce((a, e) => a + entryAmounts(e)[which], 0);
    setProjects((prev) =>
      prev.map((p) => {
        if (!touched.has(p.id)) return p;
        const mine = next.filter((e) => inMonths(e) && ownsCode(p, e.projectCode));
        const rows = new Map<string, BizMonthRow>(p.actual.map((r) => [r.month, { ...r }]));
        months.forEach((m) => {
          const lines = mine.filter((e) => e.month === m);
          const row = rows.get(m) || { month: m, revenue: 0, cashIn: 0, costSx: 0, costKd: 0, workload: 0 };
          if (kind === 'revenue') row.revenue = total(lines, 0);
          else if (kind === 'cashIn') row.cashIn = total(lines, 0);
          else if (kind === 'opex') row.costAlloc = total(lines, 0);
          else if (kind === 'mgmt') row.costMgmt = total(lines, 0);
          else {
            row.costSx = total(lines, 0);
            row.costKd = total(lines, 1);
            row.costChung = total(lines, 2);
          }
          if (lines.length || rows.has(m)) rows.set(m, row);
        });
        return {
          ...p,
          actual: [...rows.values()].sort((a, b) => a.month.localeCompare(b.month)),
          updatedAt: at,
          history: [...p.history, { at, by, action: `Cập nhật ${LEDGER_LABEL[kind]} từ sổ kế toán`, note: `${note} · ${mine.length} dòng` }],
        };
      }),
    );
  };
  const ledgerOf = (kind: LedgerKind): LedgerEntry[] => ledger[kind];

  const syncReceivableLines = (kind: 'revenue' | 'cashIn', recLines: CashInEntry[], by: string, dropImported = false) => {
    const old = ledgerRef.current[kind];
    const lines = [...(dropImported ? [] : old.filter((e) => !isReceivableCash(e))), ...recLines];
    // Tổng theo (dự án, tháng) trước / sau ⇒ chỉ tính lại chỗ thay đổi (lần nạp đầu số giống sổ mẫu ⇒ không ghi lịch sử)
    const sums = (arr: CashInEntry[]) => {
      const m = new Map<string, number>();
      arr.forEach((e) => {
        const pid = matchProject(projects, e.projectCode)?.id;
        if (pid) m.set(`${pid}|${e.month}`, (m.get(`${pid}|${e.month}`) || 0) + e.amount);
      });
      return m;
    };
    const a0 = sums(old);
    const a1 = sums(lines);
    const diff = [...new Set<string>([...a0.keys(), ...a1.keys()])].filter((k) => (a0.get(k) || 0) !== (a1.get(k) || 0));
    // Lần nạp đầu: dòng sổ mẫu đã chuyển thành công nợ / lần thu ⇒ bỏ luôn nhật ký import mẫu của sổ đó (không còn dòng nào)
    const imports = dropImported ? ledgerRef.current.imports.filter((i) => i.kind !== kind) : ledgerRef.current.imports;
    ledgerRef.current = { ...ledgerRef.current, [kind]: lines, imports };
    setLedger((prev) => ({ ...prev, [kind]: lines, imports: dropImported ? prev.imports.filter((i) => i.kind !== kind) : prev.imports }));
    if (!diff.length) return;
    const touched = new Set<string>(diff.map((k) => k.split('|')[0]));
    const months = [...new Set<string>(diff.map((k) => k.split('|')[1]))];
    recomputeProjects(kind, lines, months, touched, by, `Đồng bộ ${LEDGER_LABEL[kind]} từ Công nợ phải thu`);
  };
  const nextLedgerVer = () => ledger.imports.reduce((m, i) => Math.max(m, i.ver), 0) + 1;

  const importLedger = (kind: LedgerKind, entries: LedgerEntry[], months: string[], fileName: string, by: string) => {
    const at = now();
    const ver = nextLedgerVer();
    const inMonths = (e: { month: string }) => months.includes(e.month);
    const old = ledgerOf(kind);
    const stamped = entries.map((e) => ({ ...e, ver })) as LedgerEntry[];
    // Dòng thu sinh từ Công nợ phải thu được giữ lại khi import lại sổ cùng tháng
    const next = [...old.filter((e) => !inMonths(e) || isReceivableCash(e)), ...stamped];
    setLedger((prev) => ({
      ...prev,
      [kind]: next,
      imports: [{ kind, ver, fileName, months, lines: entries.length, at, by }, ...prev.imports],
    }));
    // Dự án bị ảnh hưởng: có dòng trong file mới, hoặc từng có dòng ở các tháng này (import lại để sửa)
    const touched = new Set(
      [...old.filter(inMonths), ...stamped].map((e) => matchProject(projects, e.projectCode)?.id).filter((id): id is string => !!id),
    );
    recomputeProjects(kind, next, months, touched, by, `${fileName} (v${ver})`);
    if (kind === 'cost') reallocVhc(months, next as CostEntry[], by);
  };

  /** Dòng sổ "Chi phí vận hành chung" của các dự án từ bảng phân bổ. */
  const vhcEntries = (sheet: Pick<VhcSheet, 'division' | 'month' | 'alloc'>, ver: number): AllocEntry[] => {
    const mm = `${+sheet.month.slice(5, 7)}/${sheet.month.slice(0, 4)}`;
    return sheet.alloc.map((a, i) => ({
      id: `OP-${sheet.division}-${sheet.month}-${ver}-${i}`,
      ver,
      projectCode: a.projectCode,
      month: sheet.month,
      value: a.value,
      note: `Phân bổ chi phí chung khối ${sheet.division} tháng ${mm} (${(a.ratio * 100).toFixed(2)}% chi phí khối)`,
      division: sheet.division,
    }));
  };
  /** Sổ Chi thực tế đổi → tính lại phân bổ chi phí vận hành chung của các khối trong các tháng đó. */
  const reallocVhc = (months: string[], cost: CostEntry[], by: string) => {
    const sheets = ledger.vhc.filter((v) => months.includes(v.month));
    if (!sheets.length) return;
    const redone = sheets.map((v) => ({ ...v, alloc: allocateVhc(v.pool, v.division, projects, monthCostOf(projects, cost, v.month)) }));
    const hit = (e: AllocEntry) => sheets.some((v) => v.month === e.month && e.division === v.division);
    const old = ledger.opex;
    const next = [...old.filter((e) => !hit(e)), ...redone.flatMap((v) => vhcEntries(v, v.ver))];
    setLedger((prev) => ({ ...prev, opex: next, vhc: prev.vhc.map((v) => redone.find((x) => x.id === v.id) || v) }));
    const touched = new Set(
      [...old.filter(hit), ...next.filter(hit)].map((e) => matchProject(projects, e.projectCode)?.id).filter((id): id is string => !!id),
    );
    recomputeProjects('opex', next, [...new Set<string>(sheets.map((v) => v.month))], touched, by, 'Tính lại phân bổ chi phí vận hành chung theo chi phí dự án');
  };

  const importVhc = (raw: Omit<VhcSheet, 'id' | 'ver' | 'at' | 'by' | 'alloc'>, by: string) => {
    const at = now();
    const ver = nextLedgerVer();
    const sheet = { ...raw, alloc: allocateVhc(raw.pool, raw.division, projects, monthCostOf(projects, ledger.cost, raw.month)) };
    const codes = new Set(sheet.alloc.map((a) => a.projectCode.trim().toLowerCase()));
    const entries = vhcEntries(sheet, ver);
    const old = ledger.opex;
    // Thay dòng cũ cùng khối + tháng (file cũ không ghi khối: thay theo mã công trình có trong file)
    const replaced = (e: AllocEntry) => e.month === sheet.month && (e.division ? e.division === sheet.division : codes.has(e.projectCode.trim().toLowerCase()));
    const next = [...old.filter((e) => !replaced(e)), ...entries];
    setLedger((prev) => ({
      ...prev,
      opex: next,
      vhc: [...prev.vhc.filter((v) => !(v.division === sheet.division && v.month === sheet.month)), { ...sheet, id: `VHC-${sheet.division}-${sheet.month}-${ver}`, ver, at, by }],
      imports: [{ kind: 'opex', ver, fileName: sheet.fileName, months: [sheet.month], lines: entries.length, at, by }, ...prev.imports],
    }));
    const touched = new Set(
      [...old.filter(replaced), ...entries].map((e) => matchProject(projects, e.projectCode)?.id).filter((id): id is string => !!id),
    );
    recomputeProjects('opex', next, [sheet.month], touched, by, `${sheet.fileName} — khối ${sheet.division} (v${ver})`);
    return ver;
  };

  const removeLedgerEntry = (kind: LedgerKind, id: string, by: string) => {
    const old = ledgerOf(kind);
    const gone = old.find((e) => e.id === id);
    if (!gone) return;
    const next = old.filter((e) => e.id !== id);
    setLedger((prev) => ({ ...prev, [kind]: next }));
    const pid = matchProject(projects, gone.projectCode)?.id;
    if (pid) recomputeProjects(kind, next, [gone.month], new Set([pid]), by, `Xoá dòng sổ v${gone.ver}`);
    if (kind === 'cost') reallocVhc([gone.month], next as CostEntry[], by);
  };

  const removeLedgerVersion = (kind: LedgerKind, ver: number, by: string, projectId?: string) => {
    const old = ledgerOf(kind);
    const owner = projectId ? projects.find((p) => p.id === projectId) : undefined;
    const hit = (e: LedgerEntry) => e.ver === ver && (!projectId || (!!owner && ownsCode(owner, e.projectCode)));
    const gone = old.filter(hit);
    if (!gone.length) return;
    const next = old.filter((e) => !hit(e));
    const whole = !next.some((e) => e.ver === ver);
    setLedger((prev) => ({
      ...prev,
      [kind]: next,
      vhc: kind === 'opex' && whole ? prev.vhc.filter((v) => v.ver !== ver) : prev.vhc,
      imports: whole ? prev.imports.filter((i) => !(i.kind === kind && i.ver === ver)) : prev.imports,
    }));
    const months = [...new Set(gone.map((e) => e.month))];
    const touched = new Set(gone.map((e) => matchProject(projects, e.projectCode)?.id).filter((id): id is string => !!id));
    recomputeProjects(kind, next, months, touched, by, projectId ? `Xoá dòng của dự án trong lần import v${ver}` : `Xoá lần import v${ver}`);
    if (kind === 'cost') reallocVhc(months, next as CostEntry[], by);
  };

  return (
    <BusinessProjectContext.Provider value={{ projects, ledger, importLedger, importVhc, removeLedgerEntry, syncReceivableLines, removeLedgerVersion, nextLedgerVer, createProject, updateProject, deleteProject, importMonthly, savePlanMonths, saveContract, setAttachments, addOutsourceCode, decideOutsource, removeOutsourceCode, requestWarranty, decideWarranty, setCodePm, setCodeDivision, approveCode, reopenProject, submitPakd, savePakdForm, savePakdAdjust, cancelPakdAdjust, decidePakd, finishProject, requestCloseProject, decideCloseProject, targets, setYearTargets }}>
      {children}
    </BusinessProjectContext.Provider>
  );
};

export const useBusinessProjects = () => {
  const ctx = useContext(BusinessProjectContext);
  if (!ctx) throw new Error('useBusinessProjects must be used within BusinessProjectProvider');
  return ctx;
};
