/**
 * BizTargetPage — "Mục tiêu kinh doanh" (module Quản trị dự án & Tài chính). Đồng bộ logic với code thật
 * (BusinessProjectTargetService / Calculator, màn /BusinessProjects/Target).
 *
 * Mỗi vai trò một tab (CR-20261221-001):
 *   1. GĐK lập mục tiêu (GĐK) — 2 chế độ:
 *      • Lập kế hoạch theo kỳ (nhiều năm): Khối + Kỳ kế hoạch (chọn kế hoạch có sẵn của khối hoặc "+ Kế hoạch kỳ mới").
 *        Kỳ TỰ TÍNH = 01/<năm Ký HĐ nhỏ nhất> – 12/<năm Ký HĐ lớn nhất> của các dòng, không có ô nhập kỳ (BR-048).
 *        Các kỳ của cùng 1 khối ĐƯỢC chồng nhau (D-12); mục tiêu năm cộng mọi kế hoạch. Kỳ mới mặc định nối tiếp kỳ cuối, 24 tháng (nhãn tạm).
 *        Nhiều kế hoạch chứa tháng hiện tại ⇒ mặc định mở kế hoạch cập nhật gần nhất (D-22). Mã kế hoạch TP-<khối>-<NN> (D-14).
 *        Dòng: Khách hàng (chọn danh mục "Mã - Tên", không gõ tự do — BR-019), Tên dự án, Ra thầu (≤ Ký HĐ), Ký HĐ (tháng bất kỳ),
 *        Giá trị (VNĐ), % LN gộp mục tiêu (số nguyên, được âm — ô nhập), LN gộp (tự tính = Giá trị × %), Cơ sở đăng ký.
 *        Khung "Mục tiêu theo năm trong kỳ": mỗi năm = Σ các dòng có Ký HĐ trong năm đó.
 *        [Lưu nháp] [Gửi duyệt] · đang chờ duyệt ⇒ khoá, GĐK chỉ [Rút hồ sơ] (lý do bắt buộc).
 *        [Xoá kế hoạch] chỉ với kế hoạch Bản nháp chưa từng gửi duyệt (D-21, D-23).
 *      • Xem theo khoảng thời gian: Khối (kể cả Tất cả) + Từ tháng – Đến tháng (lọc theo tháng Ký HĐ) + Trạng thái; chỉ xem.
 *   2. Tổng hợp mục tiêu (CFO / BOD) — MỘT màn thay cho 2 chế độ + tab Phê duyệt cũ (D-46…D-50):
 *      Khối + Thời gian ký HĐ + Trạng thái + nút nhanh "Chờ tôi duyệt (n)" ⇒ tổng hợp, bảng Hồ sơ mục tiêu, Danh sách dự án.
 *      Bấm 1 hồ sơ ⇒ chi tiết chỉ đọc (đủ mọi dòng, theo năm trong kỳ, lịch sử) + Phê duyệt / Từ chối nếu đến lượt người xem.
 *
 * Luồng: GĐK gửi ⇒ Chờ CFO ⇒ CFO duyệt ⇒ Chờ BOD ⇒ BOD duyệt ⇒ Đã duyệt (ghi mục tiêu chính thức TỪNG NĂM của khối = Σ Giá trị các dòng
 *        có Ký HĐ trong năm, trên mọi kế hoạch đã duyệt của khối, vào Sổ theo dõi dự án / Tổng quan).
 *        CFO từ chối ⇒ Từ chối (về GĐK); BOD từ chối ⇒ trả về Chờ CFO. Từ chối bắt buộc ý kiến.
 * Phiên bản: sửa nội dung sau khi Đã duyệt / Từ chối / đã có quyết định ⇒ phiên bản mới; phiên bản đã duyệt vẫn là mục tiêu chính thức.
 * Lưu lịch sử mọi lần lưu / gửi / rút / duyệt / từ chối, kèm nội dung đã điều chỉnh. ĐVT: VNĐ.
 * Vai trò (GĐK / CFO / BOD) chỉ là công tắc thử nghiệm của bản prototype — hệ thống thật phân quyền theo quyền + Organization.HODID.
 */
import React, { createContext, useContext, useMemo, useState } from 'react';
import { AlertCircle, ArrowLeft, CheckCircle2, ChevronDown, ChevronRight, ClipboardCheck, Eye, Flag, History, LogOut, Pencil, PenLine, Plus, RotateCcw, Save, Send, Target, Trash2, Upload, X, XCircle } from 'lucide-react';
import { DIVISIONS, currentFiscalYear, fiscalYearOf, useBusinessProjects } from '../business/BusinessProjectContext';
import { ErpTitleBar, KpiBox, Panel as BasePanel, Tag, erp as baseErp } from './erp/Erp';
import { MonthPickerButton } from './erp/MonthPicker';

import { DEFAULT_PAGE_SIZE, PagedRows, TablePager } from './erp/Paging';
const CURRENT_USER = 'namnv';
const CRUMBS = ['Quản trị dự án & Tài chính', 'Mục tiêu kinh doanh'];

// ==========================================================================
// Dữ liệu
// ==========================================================================
export interface TargetRow {
  id: string;
  customer: string;
  project: string;
  tenderMonth: string; // YYYY-MM — ra thầu (được chọn năm trước, ≤ ký HĐ)
  signMonth: string; // YYYY-MM — ký HĐ (thuộc năm kế hoạch)
  value: number; // HĐ ký mới (VNĐ)
  grossProfitRate: number | null; // % LN gộp mục tiêu — ô nhập, SỐ NGUYÊN, được âm / > 100, |%| ≤ 10.000
  grossProfit: number; // LN gộp mục tiêu (VNĐ) — tự tính = round(HĐ ký mới × % / 100)
  basis: string; // cơ sở đăng ký / thuyết minh
}
export type TargetStatus = 'Bản nháp' | 'Chờ CFO duyệt' | 'Chờ BOD duyệt' | 'Đã duyệt' | 'Từ chối' | 'Đã rút';
export type Role = 'GĐK' | 'CFO' | 'BOD';
export interface TargetLog {
  at: string;
  by: string;
  action: string;
  version: number;
  note?: string;
  changes?: string[];
}
export interface TargetPlan {
  id: string;
  division: string;
  /** Kỳ kế hoạch (nhiều năm): Từ tháng – Đến tháng, YYYY-MM, tự tính theo năm Ký HĐ. Các kỳ của cùng 1 khối được chồng nhau. */
  from: string;
  to: string;
  author: string;
  version: number;
  status: TargetStatus;
  rows: TargetRow[];
  /** Phiên bản đã được BOD duyệt gần nhất (mục tiêu chính thức) — khác `version` khi đang điều chỉnh. */
  effectiveVersion?: number;
  effectiveRows?: TargetRow[];
  /** Kỳ của phiên bản đã duyệt (khác kỳ hiện tại khi đang điều chỉnh kỳ). */
  effectiveFrom?: string;
  effectiveTo?: string;
  /** Ý kiến của lần quyết định gần nhất (CFO / BOD). */
  bodNote?: string;
  decisionBy?: 'CFO' | 'BOD';
  /** BOD từ chối ⇒ hồ sơ trả về CFO duyệt lại. */
  returnedByBod?: boolean;
  withdrawReason?: string;
  history: TargetLog[];
}

// ==========================================================================
// Giao diện màn Mục tiêu kinh doanh (16/12/2026, D-35): khung bo tròn nền sáng, tiêu đề dải màu, bảng viền nhạt — đồng nhất với khối Tổng hợp.
// Chỉ đổi cách vẽ: ghi đè Panel / erp dùng chung trong riêng file này, không ảnh hưởng màn khác.
// ==========================================================================
const SOFT_INPUT = 'h-9 border border-sky-200 rounded-[10px] px-3 text-[13px] text-slate-800 bg-white outline-none focus:border-[#3b82f6] focus:ring-2 focus:ring-[#3b82f6]/20 disabled:bg-slate-100 disabled:text-slate-500';
const erp = {
  ...baseErp,
  input: SOFT_INPUT,
  inputFull: `${SOFT_INPUT} w-full`,
  th: 'bg-gradient-to-b from-sky-50 to-sky-100 border border-sky-200 px-2.5 py-2 font-bold text-[#1e3a5f] text-[12px] whitespace-nowrap',
  td: 'border border-slate-100 px-2.5 py-1.5',
  tr: 'even:bg-sky-50/40 hover:bg-sky-100/60',
  totalRow: 'bg-amber-50 font-bold text-slate-800 [&>td]:border-amber-100',
};
const Panel: React.FC<React.ComponentProps<typeof BasePanel>> = ({ title, icon: Icon, actions, children, noPad, className = '', footer, defaultOpen = true }) => {
  // Ẩn / hiện nội dung khung: chỉ ẩn bằng CSS (không huỷ) để dữ liệu đang nhập trong khung không mất.
  const [open, setOpen] = useState(defaultOpen);
  return (
    <section className={`bg-white rounded-[12px] border border-sky-100 shadow-sm overflow-hidden min-w-0 ${className}`}>
      <header className={`flex flex-wrap items-center justify-between gap-2 px-4 min-h-11 py-1.5 ${open ? 'border-b border-sky-100' : ''}`} style={{ background: 'linear-gradient(90deg,#eff6ff 0%,#f5f3ff 100%)' }}>
        <h2 className="text-[13.5px] font-extrabold text-[#1e3a5f] flex items-center gap-2 cursor-pointer select-none" onClick={() => setOpen(!open)}>
          <span className="w-1 h-5 rounded-full" style={{ background: 'linear-gradient(180deg,#3b82f6,#8b5cf6)' }} />
          {Icon && (
            <span className="inline-flex items-center justify-center w-6 h-6 rounded-full bg-white shadow-sm text-[#3b82f6]">
              <Icon size={13} />
            </span>
          )}
          {title}
        </h2>
        <div className="ml-auto flex flex-wrap items-center justify-end gap-1.5 max-w-full min-w-0">
          {open && actions}
          <button
            type="button"
            onClick={() => setOpen(!open)}
            title={open ? 'Ẩn khối' : 'Hiện khối'}
            aria-expanded={open}
            data-testid="panel-toggle"
            className="inline-flex items-center gap-1 h-7 px-2.5 rounded-full border border-sky-200 bg-white text-[11.5px] font-semibold text-slate-600 hover:bg-sky-50 cursor-pointer"
          >
            {open ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
            {open ? 'Ẩn' : 'Hiện'}
          </button>
        </div>
      </header>
      <div className={open ? '' : 'hidden'}>
        <div className={`max-md:overflow-x-auto ${noPad ? '' : 'p-4'}`}>{children}</div>
        {footer && <div className="px-4 py-2 border-t border-sky-100 bg-sky-50/50 text-[11.5px] text-slate-500">{footer}</div>}
      </div>
    </section>
  );
};

/** Nút bo tròn, gradient xanh – tím cho nút chính (chỉ trong màn này). */
const BTN_CLS: Record<'primary' | 'default' | 'success' | 'danger', string> = {
  primary: 'text-white border-transparent shadow-sm hover:brightness-110 bg-gradient-to-r from-[#3b82f6] to-[#7c3aed]',
  success: 'text-white border-transparent shadow-sm hover:brightness-110 bg-gradient-to-r from-[#10b981] to-[#059669]',
  default: 'bg-white border-sky-200 text-slate-700 hover:bg-sky-50',
  danger: 'bg-white border-rose-200 text-rose-600 hover:bg-rose-50',
};
const Btn: React.FC<React.ButtonHTMLAttributes<HTMLButtonElement> & { variant?: keyof typeof BTN_CLS; icon?: React.ElementType }> = ({ variant = 'default', icon: Icon, children, className = '', ...rest }) => (
  <button
    type="button"
    {...rest}
    className={`inline-flex items-center justify-center gap-1.5 h-9 px-4 rounded-full border text-[12.5px] font-semibold whitespace-nowrap cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${BTN_CLS[variant]} ${className}`}
  >
    {Icon && <Icon size={14} />}
    {children}
  </button>
);

/** Thẻ gọn không tiêu đề — thông tin hồ sơ / phạm vi xem (21/12/2026: bỏ tiêu đề "Mục tiêu kinh doanh" lặp tên trang). */
const InfoCard: React.FC<{ children: React.ReactNode; className?: string }> = ({ children, className = '' }) => (
  <section className={`bg-white rounded-[12px] border border-sky-100 shadow-sm px-4 py-3 min-w-0 ${className}`}>{children}</section>
);
/** Thanh lọc / thao tác đầu tab: một thẻ, một hàng (hẹp thì xuống dòng). */
const TOOLBAR = 'flex flex-wrap items-center gap-x-3 gap-y-2 bg-white/90 rounded-[12px] border border-sky-100 shadow-sm px-3 py-2';

/** Nhóm nút chọn 1 dạng viên thuốc. */
function Segmented<K extends string>({ options, value, onChange }: { options: { key: K; label: React.ReactNode }[]; value: K; onChange: (k: K) => void }) {
  return (
    <div className="inline-flex max-w-full overflow-x-auto no-scrollbar-x p-0.5 gap-0.5 rounded-full border border-sky-200 bg-white shadow-sm">
      {options.map(({ key, label }) => (
        <button
          key={key}
          type="button"
          onClick={() => onChange(key)}
          className={`shrink-0 h-8 px-4 rounded-full text-[12.5px] cursor-pointer whitespace-nowrap ${value === key ? 'text-white font-semibold shadow-sm bg-gradient-to-r from-[#3b82f6] to-[#7c3aed]' : 'text-slate-600 hover:bg-sky-50'}`}
        >
          {label}
        </button>
      ))}
    </div>
  );
}

const MAX_VALUE = 9_999_999_999_999; // trần HĐ ký mới (VNĐ)
const MAX_RATE = 10_000; // trần |% LN gộp|
const YEAR_RANGE = 10; // D-31: tháng Ra thầu / Ký HĐ chỉ nhận năm hiện tại ± 10
const yearBounds = () => {
  const y = new Date().getFullYear();
  return { min: y - YEAR_RANGE, max: y + YEAR_RANGE };
};
const monthOutOfRange = (ym: string) => {
  if (!monthValid(ym)) return false;
  const { min, max } = yearBounds();
  const y = +ym.slice(0, 4);
  return y < min || y > max;
};
/** LN gộp = round(HĐ ký mới × % / 100) — server luôn tính lại, không tin số client. */
const computeGp = (value: number, rate: number | null) => (rate == null ? 0 : Math.round((value * rate) / 100));
const isPending = (s: TargetStatus) => s === 'Chờ CFO duyệt' || s === 'Chờ BOD duyệt';
/** CFO quyết định bước "Chờ CFO duyệt", BOD quyết định bước "Chờ BOD duyệt". */
const canDecide = (s: TargetStatus, role: Role) => (s === 'Chờ CFO duyệt' && role === 'CFO') || (s === 'Chờ BOD duyệt' && role === 'BOD');
const DECISION_ACTIONS = ['CFO từ chối', 'BOD phê duyệt — ghi nhận kế hoạch chính thức', 'BOD từ chối — trả về CFO'];

const uid = () => Math.random().toString(36).slice(2, 9);
const now = () => new Date().toISOString();
const fmtN = (n: number) => Math.round(n || 0).toLocaleString('en-US');
/** Seed nhập theo triệu VNĐ cho gọn, đổi sang VNĐ; % LN gộp làm tròn nguyên, LN gộp tính lại từ %. */
const r = (customer: string, project: string, tender: string, sign: string, valueTr: number, gpTr: number, basis = ''): TargetRow => {
  const value = valueTr * 1_000_000;
  const rate = valueTr ? Math.round((gpTr / valueTr) * 100) : 0;
  return { id: uid(), customer, project, tenderMonth: tender, signMonth: sign, value, grossProfitRate: rate, grossProfit: computeGp(value, rate), basis };
};

// ==========================================================================
// Dữ liệu mẫu — mỗi khối 1 kế hoạch kỳ (mã TP-<khối>-01). G1–G4: bản đã duyệt kỳ 04/2025 – 03/2027, bản điều chỉnh thêm dòng 2027
// ⇒ kỳ tự giãn 04/2025 – 03/2028. BFSI, GPDV: chỉ có dòng 2026 ⇒ kỳ 04/2025 – 03/2027.
// Phiên bản đã duyệt vẫn là mục tiêu chính thức tới khi bản điều chỉnh được BOD duyệt.
// G1 có thêm TP-G1-02 (Bản nháp chưa từng gửi, kỳ 2027 chồng TP-G1-01) — thử kỳ chồng (D-12) và nút Xoá kế hoạch (D-21).
// ==========================================================================
const log = (at: string, by: string, action: string, version: number, extra: Partial<TargetLog> = {}): TargetLog => ({ at, by, action, version, ...extra });
const APPROVE = 'BOD phê duyệt — ghi nhận kế hoạch chính thức';
const CFO_APPROVE = 'CFO phê duyệt — chuyển BOD duyệt';
const firstRound = (d: string, created: string, sent: string, ok: string, note?: string) => [
  log(`${created}T02:00:00.000Z`, `GĐK ${d}`, 'Tạo hồ sơ', 1, { changes: ['Kỳ kế hoạch 04/2025 – 03/2027'] }),
  log(`${sent}T09:00:00.000Z`, `GĐK ${d}`, 'Gửi duyệt', 1),
  log(`${sent}T15:00:00.000Z`, 'CFO', CFO_APPROVE, 1),
  ...(ok ? [log(`${ok}T08:30:00.000Z`, 'BOD', APPROVE, 1, note ? { note } : {})] : []),
];
const EXTEND = 'Kỳ kế hoạch 04/2025 – 03/2027 → 04/2025 – 03/2028';
/** Kế hoạch kỳ 04/2025 – 03/2028 của khối: `y26` = các dòng năm 2026 (phiên bản đã duyệt `effV`), `y27` = dòng năm 2027 đăng ký thêm ở bản điều chỉnh. */
const plan = (division: string, effV: number, y26: TargetRow[], y27: TargetRow[], extra: Partial<TargetPlan>, history: TargetLog[]): TargetPlan => ({
  id: `TP-${division}-01`,
  division,
  from: '2025-04',
  to: y27.length ? '2028-03' : '2027-03',
  author: `GĐK ${division}`,
  version: y27.length ? effV + 1 : effV,
  status: 'Đã duyệt',
  rows: [...y26, ...y27],
  effectiveVersion: effV,
  effectiveRows: y26.map((x) => ({ ...x })),
  effectiveFrom: '2025-04',
  effectiveTo: '2027-03',
  decisionBy: 'BOD',
  history,
  ...extra,
});

const G1_26 = [
  r('Bộ 022', 'Nền tảng chuyển đổi số quốc gia', '2025-11', '2026-01', 16_000, 6080, 'Đã trúng thầu 11/2025, chờ ký HĐ'),
  r('Tập đoàn 022', 'ERP Tập đoàn 022', '2025-12', '2026-01', 5000, 1400, 'Khách hàng hiện hữu, đã có chủ trương đầu tư'),
  r('Bộ 022', 'Hệ thống dữ liệu dân cư mở rộng', '2026-05', '2026-07', 1500, 380, 'Mở rộng từ Nền tảng chuyển đổi số quốc gia'),
  r('Tập đoàn 022', 'Mở rộng ERP phân hệ kho', '2026-06', '2026-09', 800, 200),
  r('Sở Tài chính 022', 'Cổng thanh toán điện tử tỉnh', '2026-08', '2026-10', 1200, 300, 'Đã khảo sát, khách hàng gửi đề xuất kỹ thuật'),
  r('Bộ 022', '022.NSG', '2026-09', '2026-11', 6000, 1800, 'Dự án trọng điểm, PAKD đang trình duyệt'),
];
const G1_27 = [
  r('Khách hàng A', 'Dự án A1', '2027-01', '2027-02', 5400, 1350),
  r('Khách hàng A', 'Dự án A2', '2027-02', '2027-03', 4200, 1050),
  r('Khách hàng B', 'Dự án B1', '2027-03', '2027-04', 4800, 960),
  r('Khách hàng B', 'Dự án B2', '2027-04', '2027-05', 3000, 600),
  r('Khách hàng C', 'Dự án C1', '2027-05', '2027-06', 3600, 1080),
  r('Khách hàng C', 'Dự án C2', '2027-06', '2027-07', 2400, 720),
  r('Khách hàng D', 'Dự án D1', '2027-07', '2027-08', 4200, 840),
  r('Khách hàng E', 'Dự án E1', '2027-08', '2027-09', 2400, 360),
];

const SEED: TargetPlan[] = [
  // G1: đã duyệt V2 (kỳ 2026) → đang soạn V3 mở rộng kỳ tới 12/2027 (Bản nháp)
  plan('G1', 2, G1_26, G1_27, { status: 'Bản nháp', bodNote: 'Đồng ý điều chỉnh tiến độ quý 2, giữ nguyên tổng mục tiêu.' }, [
    ...firstRound('G1', '2025-12-03', '2025-12-15', '2025-12-22'),
    log('2026-06-10T03:00:00.000Z', 'GĐK G1', 'Lưu nháp', 2, { changes: ['Sửa 022.NSG: ra thầu 06/2026 → 09/2026; ký HĐ 08/2026 → 11/2026', 'Sửa Mở rộng ERP phân hệ kho: ký HĐ 07/2026 → 09/2026'] }),
    log('2026-06-12T09:00:00.000Z', 'GĐK G1', 'Gửi duyệt', 2),
    log('2026-06-12T14:00:00.000Z', 'CFO', CFO_APPROVE, 2),
    log('2026-06-20T08:30:00.000Z', 'BOD', APPROVE, 2, { note: 'Đồng ý điều chỉnh tiến độ quý 2, giữ nguyên tổng mục tiêu.' }),
    log('2026-09-30T08:00:00.000Z', 'GĐK G1', 'Lưu nháp', 3, { changes: [EXTEND, ...G1_27.map((x) => `Thêm ${x.project} — ${x.customer}: ${fmtN(x.value)} VNĐ`)] }),
  ]),
  // G2: đã duyệt V1 (kỳ 2026) → V2 mở rộng tới 12/2027 đang chờ CFO
  plan(
    'G2',
    1,
    [
      r('Bán lẻ 045', 'Data Lake phân tích khách hàng', '2025-12', '2026-01', 950, 230, 'Đã chốt phạm vi với khách hàng'),
      r('Bán lẻ 045', 'Hệ thống bán lẻ đa kênh', '2025-12', '2026-02', 2100, 630, 'Khách hàng hiện hữu'),
      r('Kho bạc 045', 'Chuyển đổi số kho bạc', '2026-09', '2026-12', 1600, 400, 'Giai đoạn 1, khả năng mở rộng GĐ2 năm 2027'),
    ],
    [
      r('Bán lẻ 045', 'Mở rộng hệ thống bán lẻ', '2027-01', '2027-03', 2200, 480, 'Khách hàng hiện hữu, đã có chủ trương'),
      r('Kho bạc 045', 'Chuyển đổi số kho bạc GĐ2', '2027-04', '2027-06', 1800, 360, 'Nối tiếp GĐ1'),
      r('Sở Tài chính 045', 'Cổng dịch vụ tài chính', '2027-06', '2027-09', 1400, 350),
    ],
    { status: 'Chờ CFO duyệt' },
    [
      ...firstRound('G2', '2025-12-05', '2025-12-16', '2025-12-23'),
      log('2026-09-20T03:00:00.000Z', 'GĐK G2', 'Lưu nháp', 2, { changes: [EXTEND, 'Thêm 3 dự án ký HĐ năm 2027'] }),
      log('2026-09-28T09:30:00.000Z', 'GĐK G2', 'Gửi duyệt', 2),
    ],
  ),
  // G3: đã duyệt V1 (kỳ 2026) → V2 mở rộng tới 12/2027, CFO đã duyệt, chờ BOD
  plan(
    'G3',
    1,
    [
      r('Tổng công ty 038', 'Hệ thống giám sát dữ liệu tập trung', '2025-12', '2026-02', 1800, 540, 'Đã trình chủ trương, dự kiến ký Q1'),
      r('Tổng công ty 038', 'Nâng cấp hạ tầng giám sát GĐ2', '2026-07', '2026-10', 700, 180, 'Nối tiếp hệ thống giám sát GĐ1'),
    ],
    [
      r('Tổng công ty 038', 'Mở rộng hệ thống giám sát GĐ3', '2026-12', '2027-02', 1100, 280, 'Nối tiếp GĐ2'),
      r('Tổng công ty 038', 'Trung tâm điều hành an ninh', '2027-03', '2027-07', 1900, 380, 'Đã trình chủ trương'),
    ],
    { status: 'Chờ BOD duyệt', decisionBy: 'CFO', bodNote: 'Đồng ý, chuyển BOD.' },
    [
      ...firstRound('G3', '2025-12-08', '2025-12-17', '2025-12-23'),
      log('2026-10-12T02:00:00.000Z', 'GĐK G3', 'Lưu nháp', 2, { changes: [EXTEND, 'Thêm 2 dự án ký HĐ năm 2027'] }),
      log('2026-10-14T09:00:00.000Z', 'GĐK G3', 'Gửi duyệt', 2),
      log('2026-10-16T08:00:00.000Z', 'CFO', CFO_APPROVE, 2, { note: 'Đồng ý, chuyển BOD.' }),
    ],
  ),
  // G4: đã duyệt V2 (kỳ 2026) → V3 mở rộng tới 12/2027 đã gửi rồi rút
  plan(
    'G4',
    2,
    [
      r('Sản xuất 061', 'Nền tảng IoT nhà máy', '2025-11', '2026-01', 2800, 700, 'Đã trúng thầu'),
      r('Sản xuất 061', 'Triển khai ERP giai đoạn 2', '2026-04', '2026-07', 600, 150, 'Nối tiếp ERP GĐ1 (061.015) kết thúc 06/2026'),
      r('Sản xuất 061', 'Bảo trì hệ thống MES', '2026-09', '2026-11', 300, 90),
    ],
    [r('Sản xuất 061', 'Nâng cấp dây chuyền MES', '2027-01', '2027-05', 4000, 800, 'Chờ chốt ngân sách khách hàng')],
    { status: 'Đã rút', withdrawReason: 'Khách hàng chưa chốt ngân sách, cần cập nhật lại giá trị.' },
    [
      ...firstRound('G4', '2025-12-04', '2025-12-15', '2025-12-22'),
      log('2026-09-08T02:00:00.000Z', 'GĐK G4', 'Lưu nháp', 2, { changes: ['Sửa Bảo trì hệ thống MES: ký HĐ 09/2026 → 11/2026'] }),
      log('2026-09-10T09:00:00.000Z', 'GĐK G4', 'Gửi duyệt', 2),
      log('2026-09-10T14:00:00.000Z', 'CFO', CFO_APPROVE, 2),
      log('2026-09-18T08:30:00.000Z', 'BOD', APPROVE, 2),
      log('2026-10-20T02:00:00.000Z', 'GĐK G4', 'Lưu nháp', 3, { changes: [EXTEND, 'Thêm Nâng cấp dây chuyền MES — Sản xuất 061: 4,000,000,000 VNĐ'] }),
      log('2026-10-21T09:00:00.000Z', 'GĐK G4', 'Gửi duyệt', 3),
      log('2026-10-22T03:00:00.000Z', 'GĐK G4', 'Rút hồ sơ', 3, { note: 'Khách hàng chưa chốt ngân sách, cần cập nhật lại giá trị.' }),
    ],
  ),
  // BFSI: kỳ 04/2025 – 03/2027 đã duyệt V2
  plan(
    'BFSI',
    2,
    [
      r('Ngân hàng 010', 'Hệ thống chấm điểm tín dụng', '2025-11', '2026-01', 8000, 2000, 'Đã trúng thầu, đàm phán giá trị cuối'),
      r('CÔNG TY CỔ PHẦN GALAXY TECHNOLOGY SERVICES', 'HDBank Staffing', '2025-12', '2026-01', 800, 120, 'Gia hạn HĐ cho thuê nhân sự'),
      r('CÔNG TY CỔ PHẦN ATOMI DIGITAL', 'LPB Staffing', '2025-12', '2026-01', 360, 50, 'Gia hạn HĐ cho thuê nhân sự'),
      r('Ngân hàng 010', 'Cho thuê nhân sự kiểm thử', '2026-05', '2026-06', 400, -40, 'Chấp nhận lỗ để giữ khách hàng, bù bằng Core Banking Mobile Upgrade'),
      r('Ngân hàng 010', 'Core Banking Mobile Upgrade', '2026-08', '2026-10', 1500, 380, 'Khách hàng đã gửi RFP sơ bộ, tham chiếu dự án chấm điểm tín dụng'),
    ],
    [],
    {},
    [
      log('2025-12-02T02:00:00.000Z', 'GĐK BFSI', 'Tạo hồ sơ', 1, { changes: ['Kỳ kế hoạch 04/2025 – 03/2027'] }),
      log('2025-12-12T09:00:00.000Z', 'GĐK BFSI', 'Gửi duyệt', 1),
      log('2025-12-12T15:00:00.000Z', 'CFO', CFO_APPROVE, 1),
      log('2025-12-18T08:30:00.000Z', 'BOD', 'BOD từ chối — trả về CFO', 1, { note: 'Bổ sung thuyết minh cho Core Banking Mobile Upgrade; LN gộp chấm điểm tín dụng cần đạt tối thiểu 25%.' }),
      log('2025-12-19T03:00:00.000Z', 'CFO', 'CFO từ chối', 1, { note: 'Đề nghị GĐK bổ sung thuyết minh và điều chỉnh LN gộp theo ý kiến BOD.' }),
      log('2025-12-22T03:00:00.000Z', 'GĐK BFSI', 'Gửi duyệt', 2, { changes: ['Sửa Hệ thống chấm điểm tín dụng: LN gộp', 'Sửa Core Banking Mobile Upgrade: thuyết minh'] }),
      log('2025-12-23T03:00:00.000Z', 'CFO', CFO_APPROVE, 2),
      log('2025-12-26T08:30:00.000Z', 'BOD', APPROVE, 2),
    ],
  ),
  // GPDV: kỳ 04/2025 – 03/2027 đã duyệt V1
  plan(
    'GPDV',
    1,
    [
      r('CÔNG TY CỔ PHẦN CÔNG NGHỆ TÀI CHÍNH DIGILEND', 'Digilend', '2025-12', '2026-01', 300, 80, 'Gia hạn HĐ dịch vụ'),
      r('Tổng công ty 077', 'Dịch vụ vận hành hạ tầng', '2025-12', '2026-01', 250, 60, 'Gia hạn HĐ vận hành'),
      r('Tổng công ty 077', 'Giám sát an ninh mạng SOC', '2026-06', '2026-08', 450, -80, 'Năm đầu đầu tư hạ tầng SOC, lỗ; có lãi từ năm 2027'),
    ],
    [],
    {},
    [
      log('2025-12-09T02:00:00.000Z', 'GĐK GPDV', 'Tạo hồ sơ', 1, { changes: ['Kỳ kế hoạch 04/2025 – 03/2027'] }),
      log('2025-12-18T09:00:00.000Z', 'GĐK GPDV', 'Gửi duyệt', 1),
      log('2025-12-18T15:00:00.000Z', 'CFO', CFO_APPROVE, 1),
      log('2025-12-24T08:30:00.000Z', 'BOD', APPROVE, 1),
    ],
  ),
  // G1: kế hoạch thứ 2, Bản nháp chưa từng gửi — kỳ 04/2027 – 03/2028 chồng TP-G1-01 (được phép — D-12); xoá được (D-21).
  {
    id: 'TP-G1-02',
    division: 'G1',
    from: '2027-04',
    to: '2028-03',
    author: 'GĐK G1',
    version: 1,
    status: 'Bản nháp',
    rows: [
      r('Khách hàng F', 'Nền tảng dữ liệu y tế', '2027-02', '2027-05', 2600, 650, 'Cơ hội mới, đang khảo sát'),
      r('Sở Tài chính 022', 'Cổng thanh toán điện tử GĐ2', '2027-06', '2027-09', 900, 230),
    ],
    history: [log('2026-11-25T03:00:00.000Z', 'GĐK G1', 'Tạo hồ sơ', 1, { changes: ['Kỳ kế hoạch 04/2027 – 03/2028'] })],
  },
];

/** Danh mục khách hàng (bản thử) — hiển thị "Mã - Tên", sắp A-Z (BR-019). Mã sinh theo tên, không phải mã thật. */
const CUSTOMER_NAMES = [...new Set([...SEED.flatMap((p) => [...p.rows, ...(p.effectiveRows || [])].map((x) => x.customer)), 'Khách hàng F', 'Khách hàng G'])].sort((a, b) => a.localeCompare(b));
const CUSTOMER_CATALOG = CUSTOMER_NAMES.map((n, i) => `KH${String(i + 1).padStart(3, '0')} - ${n}`);
/** Tên khách hàng ⇒ "Mã - Tên" trong danh mục. */
const cust = (name: string) => CUSTOMER_CATALOG[CUSTOMER_NAMES.indexOf(name)] || name;
SEED.forEach((p) => [p.rows, p.effectiveRows || []].forEach((rows) => rows.forEach((x) => (x.customer = cust(x.customer)))));

interface Ctx {
  plans: TargetPlan[];
  /** `error` rỗng nếu thành công; `version` = phiên bản sau khi lưu / gửi. */
  savePlan: (p: TargetPlan, by: string, submit: boolean) => { error: string; version?: number };
  withdraw: (id: string, reason: string, by: string) => void;
  /** Xoá kế hoạch Bản nháp chưa từng gửi duyệt (D-21); trả "" nếu thành công, ngược lại E-042. */
  removePlan: (id: string) => string;
  decide: (id: string, approve: boolean, note: string, by: string, role: 'CFO' | 'BOD') => void;
}
const TargetCtx = createContext<Ctx | null>(null);

// --------------------------------------------------------------------------
// Kiểm tra dữ liệu (port BusinessProjectTargetCalculator)
// --------------------------------------------------------------------------
const monthValid = (ym: string) => /^\d{4}-(0[1-9]|1[0-2])$/.test(ym);
/** Kỳ kế hoạch Từ tháng – Đến tháng (YYYY-MM). */
export type Period = { from: string; to: string };
const tenderAfterSign = (x: TargetRow) => !!x.tenderMonth && !!x.signMonth && x.tenderMonth > x.signMonth;
// Kỳ kế hoạch tự theo năm Ký HĐ của các dòng (autoPeriod) ⇒ không còn kiểm "tháng phải thuộc kỳ"; chỉ kiểm tháng hợp lệ + Ra thầu ≤ Ký HĐ.
const tenderInvalid = (x: TargetRow, _p?: Period) => !!x.tenderMonth && (!monthValid(x.tenderMonth) || monthOutOfRange(x.tenderMonth) || tenderAfterSign(x));
const signInvalid = (x: TargetRow, _p?: Period) => !!x.signMonth && (!monthValid(x.signMonth) || monthOutOfRange(x.signMonth) || tenderAfterSign(x));
/** Kỳ kế hoạch tự nhảy TRÒN NĂM TÀI CHÍNH theo tháng Ký HĐ của các dòng: 04/<năm TC nhỏ nhất> – 03/<năm TC lớn nhất + 1> (D-40); chưa dòng nào có tháng Ký HĐ ⇒ giữ kỳ hiện tại. */
const autoPeriod = (rows: TargetRow[], cur: Period): Period => {
  const ys = rows.map((x) => x.signMonth).filter(monthValid).map((m) => +fiscalYearOf(m));
  return ys.length ? { from: `${Math.min(...ys)}-04`, to: `${Math.max(...ys) + 1}-03` } : { from: cur.from, to: cur.to };
};
const rateValid = (rate: number | null) => rate == null || (Number.isInteger(rate) && Math.abs(rate) <= MAX_RATE);
const monthError = (x: TargetRow, i: number, _p: Period) => {
  if (x.signMonth && !monthValid(x.signMonth)) return `Dòng ${i + 1}: tháng ký HĐ không hợp lệ (MM/YYYY).`;
  if (x.tenderMonth && !monthValid(x.tenderMonth)) return `Dòng ${i + 1}: tháng ra thầu không hợp lệ (MM/YYYY).`;
  if ((x.signMonth && monthOutOfRange(x.signMonth)) || (x.tenderMonth && monthOutOfRange(x.tenderMonth))) {
    const { min, max } = yearBounds();
    return `Dòng ${i + 1}: tháng Ra thầu / Ký HĐ phải trong khoảng 01/${min} – 12/${max}.`;
  }
  if (tenderAfterSign(x)) return `Dòng ${i + 1}: tháng ra thầu phải trước hoặc bằng tháng ký HĐ.`;
  return '';
};
const rateError = (i: number) => `Dòng ${i + 1}: % LN gộp phải là số nguyên trong khoảng từ -${fmt(MAX_RATE)}% đến ${fmt(MAX_RATE)}%.`;
/** Lưu nháp: ≥ 1 dòng (trừ khi hồ sơ đã có dòng lưu — cho xoá hết), mỗi dòng bắt buộc Khách hàng + Tên dự án; kiểm trần % / giá trị / tháng. */
const validateDraft = (rows: TargetRow[], year: Period, allowEmpty: boolean) => {
  if (!rows.length) return allowEmpty ? '' : 'Chưa có dự án đăng ký.';
  for (let i = 0; i < rows.length; i++) {
    const x = rows[i];
    if (!x.customer.trim() || !x.project.trim()) return `Dòng ${i + 1}: nhập đủ Khách hàng và Tên dự án.`;
    if (!rateValid(x.grossProfitRate)) return rateError(i);
    if (x.value > MAX_VALUE) return `Dòng ${i + 1}: HĐ ký mới tối đa ${fmt(MAX_VALUE)} VNĐ.`;
    const e = monthError(x, i, year);
    if (e) return e;
  }
  return '';
};
/** Gửi duyệt: thêm bắt buộc Ra thầu, Ký HĐ, Giá trị > 0, % LN gộp, Cơ sở đăng ký. */
const validateSubmit = (rows: TargetRow[], year: Period) => {
  if (!rows.length) return 'Chưa có dự án đăng ký.';
  for (let i = 0; i < rows.length; i++) {
    const x = rows[i];
    if (!x.customer.trim() || !x.project.trim() || !x.tenderMonth || !x.signMonth || !(x.value > 0) || x.grossProfitRate == null || !x.basis.trim())
      return `Dòng ${i + 1}: nhập đủ Khách hàng, Tên dự án, Ra thầu, Ký HĐ, Giá trị, % LN gộp mục tiêu và Cơ sở đăng ký.`;
    if (x.value > MAX_VALUE) return `Dòng ${i + 1}: HĐ ký mới tối đa ${fmt(MAX_VALUE)} VNĐ.`;
    if (!rateValid(x.grossProfitRate)) return rateError(i);
    const e = monthError(x, i, year);
    if (e) return e;
  }
  return '';
};
/** Kế hoạch đã từng gửi duyệt (có thao tác Gửi duyệt trong lịch sử) — không xoá được (D-21). */
const everSubmitted = (p: TargetPlan) => p.history.some((h) => h.action === 'Gửi duyệt');
const canRemove = (p: TargetPlan) => p.status === 'Bản nháp' && !everSubmitted(p);
const rowsChanged = (before: TargetRow[], after: TargetRow[]) => {
  if (before.length !== after.length) return true;
  const b = new Map(before.map((x) => [x.id, x]));
  return after.some((x) => {
    const o = b.get(x.id);
    return !o || o.customer !== x.customer || o.project !== x.project || o.tenderMonth !== x.tenderMonth || o.signMonth !== x.signMonth || o.value !== x.value || o.grossProfitRate !== x.grossProfitRate || o.basis !== x.basis;
  });
};

/** So sánh 2 bản đăng ký → danh sách nội dung đã điều chỉnh (để lưu lịch sử). */
const diffRows = (before: TargetRow[] = [], after: TargetRow[]): string[] => {
  const out: string[] = [];
  const b = new Map(before.map((x) => [x.id, x]));
  const gpText = (x: TargetRow) => (x.grossProfitRate == null ? '—' : fmt(x.grossProfit));
  after.forEach((x) => {
    const o = b.get(x.id);
    if (!o) return out.push(`Thêm ${x.project || '(chưa đặt tên)'} — ${x.customer || '—'}: ${fmt(x.value)} VNĐ`);
    const ch: string[] = [];
    if (o.customer !== x.customer) ch.push(`khách hàng ${o.customer || '—'} → ${x.customer || '—'}`);
    if (o.project !== x.project) ch.push(`tên ${o.project || '—'} → ${x.project || '—'}`);
    if (o.tenderMonth !== x.tenderMonth) ch.push(`ra thầu ${my(o.tenderMonth)} → ${my(x.tenderMonth)}`);
    if (o.signMonth !== x.signMonth) ch.push(`ký HĐ ${my(o.signMonth)} → ${my(x.signMonth)}`);
    if (o.value !== x.value) ch.push(`HĐ ký mới ${fmt(o.value)} → ${fmt(x.value)}`);
    if (o.grossProfit !== x.grossProfit || (o.grossProfitRate == null) !== (x.grossProfitRate == null)) ch.push(`LN gộp ${gpText(o)} → ${gpText(x)}`);
    if (o.basis !== x.basis) ch.push('cơ sở đăng ký'); // D11
    if (ch.length) out.push(`Sửa ${x.project || o.project || '(chưa đặt tên)'}: ${ch.join('; ')}`);
  });
  const ids = new Set(after.map((x) => x.id));
  before.filter((x) => !ids.has(x.id)).forEach((x) => out.push(`Xoá ${x.project || '(chưa đặt tên)'} — ${x.customer || '—'}`));
  return out;
};

export const BizTargetProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [plans, setPlans] = useState<TargetPlan[]>(SEED);
  const { targets, setYearTargets } = useBusinessProjects();

  const savePlan = (p: TargetPlan, by: string, submit: boolean): { error: string; version?: number } => {
    const fail = (error: string) => ({ error });
    const old = plans.find((x) => x.id === p.id);
    const rows = p.rows.map((x) => ({ ...x, grossProfit: computeGp(x.value, x.grossProfitRate) }));
    // BR6: đang chờ duyệt (CFO / BOD) thì không lưu / gửi lại được — chỉ rút.
    if (old && isPending(old.status)) return fail('Hồ sơ đang chờ duyệt — không sửa hoặc gửi lại được. Rút hồ sơ nếu cần điều chỉnh.');
    // Kỳ tự tính, các kỳ của cùng khối được chồng nhau (D-12) ⇒ không kiểm kỳ.
    const periodChanged = !!old && (old.from !== p.from || old.to !== p.to);
    const changed = old ? rowsChanged(old.rows, rows) || periodChanged : true;
    // Gửi lại nguyên phiên bản đã duyệt là vô nghĩa.
    if (old && !changed && submit && old.status === 'Đã duyệt') return fail('Nội dung chưa thay đổi so với phiên bản đã duyệt — không cần gửi lại.');
    // Lưu nháp không có thay đổi ⇒ không ghi nhận gì (không log, không đổi trạng thái).
    if (old && !changed && !submit) return { error: '', version: old.version };
    // BR12: phiên bản đã có quyết định (BOD duyệt / từ chối, CFO từ chối) không bị ghi đè — sửa nội dung sang phiên bản mới.
    const decided = !!old && old.history.some((h) => h.version === old.version && DECISION_ACTIONS.includes(h.action));
    const version = !old ? 1 : !changed ? old.version : decided || old.status === 'Đã duyệt' || old.status === 'Từ chối' ? old.version + 1 : old.version;
    const logs: TargetLog[] = [];
    const changes = [...(!old ? [`Kỳ kế hoạch ${periodText(p)}`] : periodChanged ? [`Kỳ kế hoạch ${periodText(old)} → ${periodText(p)}`] : []), ...diffRows(old?.rows, rows)];
    if (!old) logs.push({ at: now(), by, action: 'Tạo hồ sơ', version, changes: changes.length ? changes : undefined });
    else if (!submit || changed) logs.push({ at: now(), by, action: submit ? 'Gửi duyệt' : 'Lưu nháp', version, changes: changed && changes.length ? changes : undefined });
    if (!old && submit) logs.push({ at: new Date(Date.now() + 1).toISOString(), by, action: 'Gửi duyệt', version });
    if (old && submit && !changed) logs.splice(0, logs.length, { at: now(), by, action: 'Gửi duyệt', version });
    const next: TargetPlan = {
      ...(old || p),
      from: p.from,
      to: p.to,
      rows,
      version,
      status: submit ? 'Chờ CFO duyệt' : 'Bản nháp',
      returnedByBod: false,
      withdrawReason: submit ? undefined : old?.withdrawReason,
      history: [...(old?.history || []), ...logs],
    };
    setPlans((prev) => (old ? prev.map((x) => (x.id === p.id ? next : x)) : [next, ...prev]));
    return { error: '', version };
  };

  const removePlan = (id: string) => {
    const p = plans.find((x) => x.id === id);
    if (!p || !canRemove(p)) return 'Chỉ xoá được kế hoạch chưa từng gửi duyệt.';
    setPlans((prev) => prev.filter((x) => x.id !== id));
    return '';
  };

  /** GĐK rút hồ sơ đang chờ duyệt (CFO / BOD); giữ nguyên phiên bản, lý do bắt buộc. */
  const withdraw = (id: string, reason: string, by: string) =>
    setPlans((prev) =>
      prev.map((x) =>
        x.id === id && isPending(x.status)
          ? { ...x, status: 'Đã rút', withdrawReason: reason, history: [...x.history, { at: now(), by, action: 'Rút hồ sơ', version: x.version, note: reason }] }
          : x,
      ),
    );

  /** CFO (Chờ CFO: duyệt ⇒ Chờ BOD, từ chối ⇒ Từ chối) hoặc BOD (Chờ BOD: duyệt ⇒ Đã duyệt, từ chối ⇒ trả về Chờ CFO). */
  const decide = (id: string, approve: boolean, note: string, by: string, role: 'CFO' | 'BOD') => {
    const p = plans.find((x) => x.id === id);
    if (!p || !canDecide(p.status, role)) return;
    const cfoStep = p.status === 'Chờ CFO duyệt';
    const [status, action]: [TargetStatus, string] = cfoStep
      ? approve
        ? ['Chờ BOD duyệt', 'CFO phê duyệt — chuyển BOD duyệt']
        : ['Từ chối', 'CFO từ chối']
      : approve
        ? ['Đã duyệt', 'BOD phê duyệt — ghi nhận kế hoạch chính thức']
        : ['Chờ CFO duyệt', 'BOD từ chối — trả về CFO'];
    setPlans((prev) =>
      prev.map((x) =>
        x.id === id
          ? {
              ...x,
              status,
              bodNote: note || undefined,
              decisionBy: role,
              returnedByBod: !cfoStep && !approve,
              // BR11: BOD duyệt ⇒ phiên bản này là mục tiêu chính thức.
              ...(status === 'Đã duyệt' ? { effectiveVersion: x.version, effectiveRows: x.rows.map((y) => ({ ...y })), effectiveFrom: x.from, effectiveTo: x.to } : {}),
              history: [...x.history, { at: now(), by, action, version: x.version, note: note || undefined }],
            }
          : x,
      ),
    );
    // BR27: ghi nhận mục tiêu ký HĐ chính thức của khối theo từng năm (= Σ HĐ ký mới các dòng có Ký HĐ trong năm, mọi kế hoạch đã duyệt của khối)
    // cho Sổ theo dõi dự án / Tổng quan. Năm không còn dòng nào (đổi kỳ) ⇒ 0.
    if (status === 'Đã duyệt') {
      const nextPlans = plans.map((x) => (x.id === id ? { ...x, effectiveRows: x.rows } : x));
      const byYear = yearTargetsOf(nextPlans, p.division);
      // BR-045: năm cần ghi = năm thuộc kỳ vừa duyệt ∪ năm thuộc kỳ hiệu lực trước; năm không còn dòng ⇒ 0.
      const prevPeriod = p.effectiveFrom && p.effectiveTo ? yearsOf({ from: p.effectiveFrom, to: p.effectiveTo }) : [];
      const years = new Set<string>([...yearsOf(p), ...prevPeriod].map(String));
      years.forEach((y) => setYearTargets(y, { ...(targets[y] || {}), [p.division]: byYear[y] || 0 }));
    }
  };

  return <TargetCtx.Provider value={{ plans, savePlan, withdraw, decide, removePlan }}>{children}</TargetCtx.Provider>;
};
export const useBizTargets = () => {
  const c = useContext(TargetCtx);
  if (!c) throw new Error('BizTargetProvider missing');
  return c;
};

// ==========================================================================
// Định dạng & tính toán
// ==========================================================================
const fmt = (n: number) => Math.round(n || 0).toLocaleString('en-US');
const pct = (v: number) => `${(v * 100).toFixed(1)}%`;
const my = (ym: string) => (ym ? `${ym.slice(5, 7)}/${ym.slice(0, 4)}` : '—');
const dt = (iso: string) => {
  const d = new Date(iso);
  const p = (n: number) => String(n).padStart(2, '0');
  return `${p(d.getDate())}/${p(d.getMonth() + 1)}/${d.getFullYear()} ${p(d.getHours())}:${p(d.getMinutes())}`;
};
const totals = (rows: TargetRow[]) => {
  const value = rows.reduce((s, x) => s + (x.value || 0), 0);
  const grossProfit = rows.reduce((s, x) => s + (x.grossProfit || 0), 0);
  return { value, grossProfit, rate: value ? grossProfit / value : 0 };
};
// Lọc theo khoảng tháng Ký HĐ (YYYY-MM, so chuỗi); trống một đầu = mở đầu đó; trống cả hai = không lọc. Cho phép xuyên năm.
const inRange = (ym: string, from: string, to: string) => !!ym && (!from || ym >= from) && (!to || ym <= to);
const rowsInRange = (rows: TargetRow[], from: string, to: string) => (!from && !to ? rows : rows.filter((x) => inRange(x.signMonth, from, to)));
const rangeError = (from: string, to: string) => (from && to && from > to ? 'Từ tháng phải nhỏ hơn hoặc bằng Đến tháng.' : '');
const rangeText = (from: string, to: string) => (from && to ? `${my(from)} – ${my(to)}` : from ? `Từ ${my(from)}` : to ? `Đến ${my(to)}` : 'Tất cả thời gian');
export const periodText = (p: Period) => `${my(p.from)} – ${my(p.to)}`;
/** Số tháng của kỳ (tính cả 2 đầu). */
const periodMonths = (p: Period) => (+p.to.slice(0, 4) - +p.from.slice(0, 4)) * 12 + (+p.to.slice(5, 7) - +p.from.slice(5, 7)) + 1;
/** Các NĂM TÀI CHÍNH (04/N–03/N+1) mà kỳ chạm tới (D-37). */
const yearsOf = (p: Period) => Array.from({ length: +fiscalYearOf(p.to) - +fiscalYearOf(p.from) + 1 }, (_, i) => +fiscalYearOf(p.from) + i);
const addMonth = (ym: string, n: number) => {
  const t = +ym.slice(0, 4) * 12 + +ym.slice(5, 7) - 1 + n;
  return `${Math.floor(t / 12)}-${String((t % 12) + 1).padStart(2, '0')}`;
};
/** Mục tiêu chính thức theo năm tài chính của 1 khối = Σ Giá trị các dòng (phiên bản đã duyệt) có tháng Ký HĐ trong năm tài chính (04/N–03/N+1), trên mọi kế hoạch của khối. */
export const yearTargetsOf = (plans: TargetPlan[], division: string) => {
  const m: Record<string, number> = {};
  plans
    .filter((p) => p.division === division && p.effectiveRows)
    .forEach((p) => p.effectiveRows!.forEach((x) => x.signMonth && (m[fiscalYearOf(x.signMonth)] = (m[fiscalYearOf(x.signMonth)] || 0) + (x.value || 0))));
  return m;
};
const groupBy = (rows: TargetRow[], key: (x: TargetRow) => string) => {
  const m = new Map<string, { value: number; grossProfit: number }>();
  rows.forEach((x) => {
    const k = key(x) || '—';
    const o = m.get(k) || { value: 0, grossProfit: 0 };
    o.value += x.value || 0;
    o.grossProfit += x.grossProfit || 0;
    m.set(k, o);
  });
  return [...m.entries()].map(([label, v]) => ({ label, ...v }));
};

const STATUS_CLS: Record<TargetStatus, string> = {
  'Bản nháp': 'bg-slate-100 text-slate-700 border-slate-300',
  'Chờ CFO duyệt': 'bg-amber-50 text-amber-700 border-amber-300',
  'Chờ BOD duyệt': 'bg-amber-50 text-amber-700 border-amber-300',
  'Đã duyệt': 'bg-emerald-50 text-emerald-700 border-emerald-300',
  'Từ chối': 'bg-rose-50 text-rose-700 border-rose-300',
  'Đã rút': 'bg-purple-50 text-purple-700 border-purple-300',
};
const statusText = (p: TargetPlan) => `${p.status} — Phiên bản ${String(p.version).padStart(2, '0')}`;

// ==========================================================================
// Biểu đồ cột nhóm: Giá trị mục tiêu & LN gộp (cùng một trục, VNĐ)
// ==========================================================================
const C_VALUE = '#3b82f6';
const C_VALUE_DK = '#1d4ed8';
const C_GP = '#10b981';
const C_GP_DK = '#047857';
const C_RATE = '#7c3aed';

const C_LOSS = '#c0392b';

/**
 * Trục giá trị: phần dương chia 4–5 vạch "đẹp"; có số âm thì thêm vùng âm phía dưới 0
 * (tối thiểu ~12% chiều cao để cột lỗ nhỏ vẫn nhìn thấy), làm tròn theo nửa bước chia.
 */
export const niceAxis = (lo: number, hi: number) => {
  const raw = Math.max(1, hi) / 4;
  const mag = Math.pow(10, Math.floor(Math.log10(raw)));
  const step = [1, 2, 2.5, 5, 10].map((k) => k * mag).find((x) => x >= raw) || 10 * mag;
  const top = Math.max(step, Math.ceil(hi / step) * step);
  const ticks: number[] = [];
  for (let t = 0; t <= top + step / 2; t += step) ticks.push(Math.round(t));
  let bottom = 0;
  if (lo < 0) {
    const half = step / 2;
    bottom = -Math.ceil(Math.max(-lo, top * 0.12) / half) * half;
    for (let t = -step; t > bottom + half / 2; t -= step) ticks.unshift(Math.round(t));
    ticks.unshift(Math.round(bottom));
  }
  return { bottom, top, ticks };
};

const TargetChart: React.FC<{
  data: { label: string; value: number; grossProfit: number }[];
}> = ({ data }) => {
  const [hover, setHover] = useState<number | null>(null);
  const hi = Math.max(1, ...data.map((d) => Math.max(d.value, d.grossProfit)));
  const lo = Math.min(0, ...data.map((d) => Math.min(d.value, d.grossProfit)));
  const { bottom, top, ticks } = niceAxis(lo, hi);
  const span = top - bottom;
  /** Vị trí (% từ đáy khung) của một giá trị. */
  const y = (v: number) => ((v - bottom) / span) * 100;
  const zero = y(0);
  const hasLoss = data.some((d) => d.grossProfit < 0);
  // Trục phải: % LN gộp (đường tím)
  const rates = data.map((d) => (d.value ? (d.grossProfit / d.value) * 100 : 0));
  const rAx = niceAxis(Math.min(0, ...rates), Math.max(1, ...rates));
  const rSpan = rAx.top - rAx.bottom;
  const yr = (v: number) => ((v - rAx.bottom) / rSpan) * 100;
  const n = data.length;
  const cx = (i: number) => ((i + 0.5) / n) * 100;
  if (!n) return <p className="py-10 text-center text-[12px] text-slate-400">Chưa có dữ liệu đăng ký.</p>;
  return (
    <div>
      <div className="flex flex-wrap items-center gap-x-5 gap-y-1 text-[11.5px] text-slate-600 mb-1">
        <span className="flex items-center gap-1.5">
          <span
            className="w-3 h-3 rounded-[3px]"
            style={{
              background: `linear-gradient(180deg, ${C_VALUE}, ${C_VALUE_DK})`,
            }}
          />{' '}
          Giá trị mục tiêu
        </span>
        <span className="flex items-center gap-1.5">
          <span
            className="w-3 h-3 rounded-[3px]"
            style={{
              background: `linear-gradient(180deg, ${C_GP}, ${C_GP_DK})`,
            }}
          />{' '}
          LN gộp
        </span>
        <span className="flex items-center gap-1.5">
          <span className="w-4 h-0 border-t-2" style={{ borderColor: C_RATE }} />
          <span className="w-2 h-2 rounded-full -ml-3.5 border-2 bg-white" style={{ borderColor: C_RATE }} /> % LN gộp
        </span>
        {hasLoss && (
          <span className="flex items-center gap-1.5">
            <span className="w-3 h-3 rounded-[3px]" style={{ background: C_LOSS }} /> LN gộp âm (lỗ)
          </span>
        )}
        <span className="text-slate-400">ĐVT: VNĐ</span>
      </div>
      <div className="flex gap-1 mt-8">
        {/* trục trái: giá trị */}
        <div className="relative w-24 h-[320px] text-[10.5px] text-slate-500 tabular-nums">
          {ticks.map((t) => (
            <span key={t} className={`absolute right-1 ${t < 0 ? 'text-rose-500' : ''}`} style={{ bottom: `${y(t)}%`, transform: 'translateY(50%)' }}>
              {fmt(t)}
            </span>
          ))}
        </div>
        <div className="flex-1 min-w-0">
          <div className="relative h-[320px] border-b border-slate-300">
            {ticks.map((t) => (
              <div key={t} className={`absolute inset-x-0 border-t ${t === 0 ? 'border-slate-300' : 'border-dashed border-slate-200'}`} style={{ bottom: `${y(t)}%` }} />
            ))}
            {bottom < 0 && <div className="absolute inset-x-0 bottom-0 bg-rose-50/60" style={{ height: `${zero}%` }} />}
            <div className="absolute inset-0 flex">
              {data.map((d, i) => (
                <div key={d.label} className="relative flex-1 h-full flex justify-center gap-[3px] cursor-default" onMouseEnter={() => setHover(i)} onMouseLeave={() => setHover(null)}>
                  {hover === i && <div className="absolute inset-y-0 inset-x-1 bg-sky-100/50 rounded-[6px]" />}
                  {(
                    [
                      [d.value, `linear-gradient(180deg, ${C_VALUE}, ${C_VALUE_DK})`],
                      [d.grossProfit, d.grossProfit < 0 ? C_LOSS : `linear-gradient(180deg, ${C_GP}, ${C_GP_DK})`],
                    ] as [number, string][]
                  ).map(([v, c], j) => (
                    <div key={j} className="relative w-[min(30px,30%)] h-full">
                      {v !== 0 && (
                        <div
                          className={`absolute inset-x-0 shadow-sm ${v > 0 ? 'rounded-t-[6px]' : 'rounded-b-[6px]'}`}
                          style={
                            v > 0
                              ? {
                                  bottom: `${zero}%`,
                                  height: `${y(v) - zero}%`,
                                  minHeight: 3,
                                  background: c,
                                }
                              : {
                                  top: `${100 - zero}%`,
                                  height: `${zero - y(v)}%`,
                                  minHeight: 3,
                                  background: c,
                                }
                          }
                        >
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              ))}
            </div>
            {/* đường % LN gộp */}
            <svg className="absolute inset-0 w-full h-full pointer-events-none" viewBox="0 0 100 100" preserveAspectRatio="none">
              <polyline fill="none" stroke={C_RATE} strokeWidth="2.2" strokeLinejoin="round" vectorEffect="non-scaling-stroke" points={rates.map((r, i) => `${cx(i)},${100 - yr(r)}`).join(' ')} />
            </svg>
            {rates.map((r, i) => (
              <React.Fragment key={i}>
                <span
                  className="absolute w-2.5 h-2.5 rounded-full bg-white border-2 pointer-events-none"
                  style={{
                    left: `${cx(i)}%`,
                    bottom: `${yr(r)}%`,
                    borderColor: C_RATE,
                    transform: 'translate(-50%, 50%)',
                  }}
                />
                <span
                  className="absolute text-[10.5px] font-bold tabular-nums pointer-events-none bg-white/85 rounded px-1"
                  style={{
                    left: `${cx(i)}%`,
                    bottom: `${yr(r)}%`,
                    color: r < 0 ? '#be123c' : C_RATE,
                    transform: r < 0 ? 'translate(-50%, 130%)' : 'translate(-50%, -140%)',
                  }}
                >
                  {Math.round(r)}%
                </span>
              </React.Fragment>
            ))}
            {hover != null && (
              <div
                className="absolute z-10 top-0 -translate-y-full whitespace-nowrap bg-white border border-slate-200 shadow-lg rounded-[8px] px-3 py-2 text-[11.5px] text-slate-700"
                style={{
                  left: `${cx(hover)}%`,
                  transform: `translate(${cx(hover) > 70 ? '-100%' : cx(hover) < 30 ? '0' : '-50%'}, -100%)`,
                }}
              >
                <p className="font-bold text-slate-800 mb-1">{data[hover].label}</p>
                <p className="flex items-center gap-1.5 tabular-nums">
                  <span className="w-2 h-2 rounded-[2px]" style={{ background: C_VALUE }} /> Giá trị mục tiêu: <b>{fmt(data[hover].value)}</b>
                </p>
                <p className="flex items-center gap-1.5 tabular-nums">
                  <span
                    className="w-2 h-2 rounded-[2px]"
                    style={{
                      background: data[hover].grossProfit < 0 ? C_LOSS : C_GP,
                    }}
                  />{' '}
                  LN gộp: <b className={data[hover].grossProfit < 0 ? 'text-rose-700' : ''}>{fmt(data[hover].grossProfit)}</b>
                </p>
                <p className="flex items-center gap-1.5 tabular-nums">
                  <span className="w-2 h-2 rounded-full" style={{ background: C_RATE }} /> % LN gộp: <b>{data[hover].value ? pct(data[hover].grossProfit / data[hover].value) : '—'}</b>
                </p>
              </div>
            )}
          </div>
          <div className="flex">
            {data.map((d) => (
              <p key={d.label} className="flex-1 text-center text-[11.5px] font-semibold text-slate-700 pt-1.5 truncate px-0.5" title={d.label}>
                {d.label}
              </p>
            ))}
          </div>
        </div>
        {/* trục phải: % LN gộp */}
        <div className="relative w-10 h-[320px] text-[10.5px] tabular-nums" style={{ color: C_RATE }}>
          {rAx.ticks.map((t) => (
            <span key={t} className="absolute left-1" style={{ bottom: `${yr(t)}%`, transform: 'translateY(50%)' }}>
              {t}%
            </span>
          ))}
        </div>
      </div>
    </div>
  );
};

// ==========================================================================
// Khung tổng hợp (dùng chung cho GĐK và BOD)
// ==========================================================================
type Flash = (m: string, kind?: 'ok' | 'error') => void;

/** Hộp thoại dùng chung (xác nhận, rút hồ sơ, import, ý kiến duyệt). */
const Dialog: React.FC<{ title: string; onClose: () => void; footer: React.ReactNode; children: React.ReactNode; width?: number }> = ({ title, onClose, footer, children, width = 480 }) => (
  <div className="fixed inset-0 z-[110] bg-black/40 flex items-center justify-center p-4" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
    <div className="bg-white rounded-[4px] shadow-xl w-full border border-slate-300" style={{ maxWidth: width }}>
      <header className="flex items-center justify-between px-4 h-10 border-b border-slate-200 bg-gradient-to-b from-[#f7f9fc] to-[#edf1f6]">
        <h3 className="text-[13px] font-bold text-[#1e3a5f]">{title}</h3>
        <button type="button" onClick={onClose} className="p-1 text-slate-500 hover:text-slate-800">
          <X size={15} />
        </button>
      </header>
      <div className="p-4 text-[12.5px] text-slate-700">{children}</div>
      <footer className="flex justify-end gap-2 px-4 py-3 border-t border-slate-200 bg-slate-50">{footer}</footer>
    </div>
  </div>
);

/** Khung thông tin hồ sơ + ghi chú theo trạng thái (chỉ hiển thị). */
const PlanHeader: React.FC<{ p: TargetPlan; autoPeriod?: boolean; reviewer?: boolean }> = ({ p, autoPeriod: auto, reviewer }) => {
  const [reason, setReason] = useState(false);
  const byCfo = p.decisionBy === 'CFO';
  const eff = p.effectiveVersion != null && p.effectiveVersion !== p.version && p.effectiveRows;
  return (
    <>
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {[
          ['Khối đăng ký', p.division],
          ['Người lập', p.author],
          [
            'Kỳ kế hoạch',
            auto ? (
              <span className="block" data-testid="plan-period-edit">
                <span>{p.rows.some((x) => monthValid(x.signMonth)) ? periodText(p) : '—'}</span>{' '}
                <span className="font-normal text-slate-500">{p.rows.some((x) => monthValid(x.signMonth)) ? `· ${periodMonths(p)} tháng` : ''}</span>
                <span className="block text-[11px] font-normal text-slate-400">Tự theo năm Ký HĐ của các dòng bên dưới</span>
              </span>
            ) : (
              <span data-testid="plan-period">
                {periodText(p)} <span className="font-normal text-slate-500">· {periodMonths(p)} tháng</span>
              </span>
            ),
          ],
          [
            'Trạng thái hồ sơ',
            <span className="flex items-center gap-1.5">
              <Tag cls={STATUS_CLS[p.status]}>{statusText(p)}</Tag>
              {p.status === 'Từ chối' && p.bodNote && (
                <button type="button" title={byCfo ? 'Xem lý do CFO từ chối' : 'Xem lý do BOD từ chối'} onClick={() => setReason(true)} className="text-[#1f5fa8] hover:text-[#184c88]">
                  <Eye size={14} />
                </button>
              )}
            </span>,
          ],
        ].map(([k, v]) => (
          <div key={k as string}>
            <p className="text-[11.5px] text-slate-500 mb-0.5">{k}</p>
            <div className="min-h-6 flex items-center text-[13px] font-semibold text-slate-800">{v}</div>
          </div>
        ))}
      </div>
      {p.status === 'Chờ CFO duyệt' && (
        <>
          {!reviewer && <p className="mt-3 text-[12px] text-amber-700">Hồ sơ đang chờ CFO duyệt — Để chỉnh sửa vui lòng thực hiện rút hồ sơ hoặc chờ tới khi CFO phê duyệt hoặc từ chối.</p>}
          {p.returnedByBod && p.bodNote && (
            <p className="mt-2 flex items-start gap-1.5 px-3 py-2 rounded-[3px] bg-rose-50 border border-rose-200 text-[12px] text-rose-700 whitespace-pre-wrap">
              <XCircle size={14} className="mt-px shrink-0" /> BOD đã từ chối, trả về CFO xem xét lại — ý kiến BOD: “{p.bodNote}”
            </p>
          )}
        </>
      )}
      {p.status === 'Chờ BOD duyệt' && !reviewer && (
        <p className="mt-3 text-[12px] text-amber-700">Hồ sơ đang chờ BOD duyệt — Để chỉnh sửa vui lòng thực hiện rút hồ sơ hoặc chờ tới khi BOD phê duyệt hoặc từ chối.</p>
      )}
      {p.status === 'Đã rút' && p.withdrawReason && (
        <p className="mt-3 flex items-start gap-1.5 px-3 py-2 rounded-[3px] bg-purple-50 border border-purple-200 text-[12px] text-purple-700">
          <RotateCcw size={14} className="mt-px shrink-0" /> Đã rút: “{p.withdrawReason}”
        </p>
      )}
      {eff && (
        <p className="mt-3 flex items-start gap-1.5 px-3 py-2 rounded-[3px] bg-sky-50 border border-sky-200 text-[12px] text-sky-800">
          <Flag size={14} className="mt-px shrink-0" /> Mục tiêu chính thức — Phiên bản {String(p.effectiveVersion).padStart(2, '0')}
          {p.effectiveFrom && p.effectiveTo ? ` (kỳ ${periodText({ from: p.effectiveFrom, to: p.effectiveTo })})` : ''}: {fmt(totals(p.effectiveRows!).value)} VNĐ · LN gộp{' '}
          {fmt(totals(p.effectiveRows!).grossProfit)} VNĐ
        </p>
      )}
      {reason && (
        <Dialog title={byCfo ? 'Lý do từ chối của CFO' : 'Lý do từ chối của BOD'} onClose={() => setReason(false)} footer={<Btn onClick={() => setReason(false)}>Đóng</Btn>}>
          <p className="whitespace-pre-wrap">{p.bodNote}</p>
        </Dialog>
      )}
    </>
  );
};

const PlanSummary: React.FC<{
  rows: TargetRow[];
  title?: string;
  totalLabel?: string;
  divisionOf?: (row: TargetRow) => string;
  defaultBy?: 'customer' | 'division';
  /** Dòng thuộc hồ sơ đang chờ duyệt ⇒ ô chỉ số tách Đã duyệt / Chờ duyệt (D-54). */
  pendingOf?: (row: TargetRow) => boolean;
  /** Liệt kê đủ các khối này trong bảng chi tiết, kể cả khối không có số (D-55). */
  allDivisions?: string[];
  divisionNote?: (division: string) => React.ReactNode;
}> = ({ rows, title = 'Tổng mục tiêu khối', totalLabel = 'TỔNG KHỐI', divisionOf, defaultBy, pendingOf, allDivisions, divisionNote }) => {
  // "Theo khối": xem cả công ty ⇒ nhiều cột, mặc định theo khối; màn lập hồ sơ 1 khối ⇒ 1 cột (khối của hồ sơ), mặc định vẫn theo khách hàng.
  const [pick, setBy] = useState<'customer' | 'time' | 'division'>(defaultBy ?? (divisionOf ? 'division' : 'customer'));
  const by = pick === 'division' && !divisionOf ? 'customer' : pick;
  const t = totals(rows);
  const byCustomer = groupBy(rows, (x) => x.customer);
  const grouped = divisionOf ? groupBy(rows, divisionOf) : [];
  const byDivision = [...grouped, ...(allDivisions || []).filter((d) => !grouped.some((g) => g.label === d)).map((d) => ({ label: d, value: 0, grossProfit: 0 }))].sort((a, b) => a.label.localeCompare(b.label));
  const detail = by === 'division' ? byDivision : byCustomer;
  const byTime = groupBy([...rows].sort((a, b) => a.signMonth.localeCompare(b.signMonth)), (x) => my(x.signMonth));
  const chartData = by === 'customer' ? byCustomer : by === 'division' ? byDivision.filter((c) => c.value || c.grossProfit) : byTime;
  const lead = (key: (c: { value: number; grossProfit: number }) => number) => [...detail].sort((x, y) => key(y) - key(x))[0];
  const leadValue = lead((c) => c.value);
  const leadRate = lead((c) => (c.value ? c.grossProfit / c.value : -Infinity));
  const appr = pendingOf ? totals(rows.filter((x) => !pendingOf(x))) : null;
  const pend = pendingOf ? totals(rows.filter(pendingOf)) : null;
  const KPI: { label: string; value: string; unit?: string; sub: React.ReactNode; border: string; text: string }[] = [
    { label: 'Tổng giá trị mục tiêu', value: fmt(t.value), unit: 'VNĐ · HĐ ký mới', border: '#3b82f6', text: '#1d4ed8', sub: appr && pend ? <>Đã duyệt <b>{fmt(appr.value)}</b> · Chờ duyệt <b className="text-amber-700">{fmt(pend.value)}</b></> : leadValue && detail.length > 1 ? <>Dẫn đầu: <b>{leadValue.label}</b> · {t.value ? pct(leadValue.value / t.value) : '—'}</> : <>{detail.length} nhóm · {rows.length} dự án</> },
    { label: 'Lợi nhuận gộp mục tiêu', value: fmt(t.grossProfit), unit: 'VNĐ', border: '#10b981', text: t.grossProfit < 0 ? '#be123c' : '#047857', sub: appr && pend ? <>Đã duyệt <b>{fmt(appr.grossProfit)}</b> · Chờ duyệt <b className="text-amber-700">{fmt(pend.grossProfit)}</b></> : <>LN gộp / Giá trị mục tiêu</> },
    { label: '% Lợi nhuận gộp', value: t.value ? pct(t.rate) : '—', border: '#8b5cf6', text: '#6d28d9', sub: leadRate && detail.length > 1 && leadRate.value ? <>Dẫn đầu: <b>{leadRate.label}</b> · {pct(leadRate.grossProfit / leadRate.value)}</> : <>Σ LN gộp / Σ Giá trị</> },
  ];
  const kpi = (
      <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
        {KPI.map((k) => (
          <div key={k.label} className="rounded-[10px] bg-white px-4 py-3 border border-slate-100" style={{ borderTop: `3px solid ${k.border}` }}>
            <p className="text-[12.5px] font-semibold text-slate-600">{k.label}</p>
            <p className="mt-1 flex items-baseline gap-1.5">
              <span className="text-[30px] leading-9 font-extrabold tabular-nums" style={{ color: k.text }}>
                {k.value}
              </span>
              {k.unit && <span className="text-[12px] text-slate-500">{k.unit}</span>}
            </p>
            <p className="mt-0.5 text-[11.5px] text-slate-500">{k.sub}</p>
          </div>
        ))}
      </div>
  );
  const chart = (
      <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,1fr)_530px] gap-3 items-start">
        <div className="rounded-[10px] bg-white shadow-sm border border-slate-100 p-4 min-w-0">
          <div className="flex flex-wrap items-start justify-between gap-2 mb-1">
            <div>
              <p className="text-[16px] font-extrabold text-[#1e3a5f]">{title}</p>
              <p className="text-[11.5px] text-slate-500">{chartData.length} nhóm có số liệu · so sánh giá trị, LN gộp và % LN gộp</p>
            </div>
            <span className="flex items-center gap-2 text-[12px] text-slate-600">
              Nhóm theo
              <Segmented
                options={[
                  ...(divisionOf ? [{ key: 'division' as const, label: 'Theo khối' }] : []),
                  { key: 'customer' as const, label: 'Theo khách hàng' },
                  { key: 'time' as const, label: 'Theo thời gian ký HĐ' },
                ]}
                value={by}
                onChange={setBy}
              />
            </span>
          </div>
          <TargetChart data={chartData} />
        </div>
        <div className="rounded-[10px] bg-white shadow-sm border border-slate-100 p-4 min-w-0">
          <p className="text-[16px] font-extrabold text-[#1e3a5f]">{by === 'division' ? 'Chi tiết theo khối' : 'Chi tiết theo khách hàng'}</p>
          <p className="text-[11.5px] text-slate-500 mb-2">Tỷ trọng theo tổng số trong khoảng lọc</p>
          <div className="overflow-auto max-h-[372px]">
            <table className="w-full text-[12.5px] border-separate border-spacing-0">
              <thead className="sticky top-0 z-[1]">
                <tr className="bg-slate-50 text-slate-600">
                  {[by === 'division' ? 'Khối' : 'Khách hàng', 'Giá trị', 'LN gộp', '% LN gộp'].map((h, i) => (
                    <th key={h} className={`px-2.5 py-2 font-bold border-b border-slate-200 bg-slate-50 whitespace-nowrap ${i ? 'text-right' : 'text-left'}`}>
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {detail.map((c) => {
                  const r = c.value ? c.grossProfit / c.value : 0;
                  return (
                    <tr key={c.label} className="hover:bg-sky-50/50 [&>td]:border-b [&>td]:border-slate-100">
                      <td className="px-2.5 py-2 font-bold text-[#1e3a5f] align-top whitespace-nowrap max-w-[160px] truncate" title={c.label}>
                        {c.label}
                        {by === 'division' && divisionNote && <span className="block text-[10.5px] font-semibold">{divisionNote(c.label)}</span>}
                      </td>
                      <td className="px-2.5 py-2 text-right tabular-nums align-top">
                        <b>{fmt(c.value)}</b>
                        <span className="block text-[10.5px] text-slate-400">{t.value ? pct(c.value / t.value) : '—'}</span>
                      </td>
                      <td className={`px-2.5 py-2 text-right tabular-nums align-top ${c.grossProfit < 0 ? 'text-rose-700' : ''}`}>
                        <b>{fmt(c.grossProfit)}</b>
                        <span className="block text-[10.5px] text-slate-400">{t.grossProfit ? pct(c.grossProfit / t.grossProfit) : '—'}</span>
                      </td>
                      <td className="px-2.5 py-2 text-right tabular-nums align-top font-extrabold" style={{ color: r < 0 ? '#be123c' : '#7c3aed' }}>
                        {c.value ? `${Math.round(r * 100)}%` : '—'}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
              <tfoot className="sticky bottom-0">
                <tr className="bg-amber-50 font-bold text-slate-800">
                  <td className="px-2.5 py-2">{totalLabel}</td>
                  <td className="px-2.5 py-2 text-right tabular-nums">{fmt(t.value)}</td>
                  <td className="px-2.5 py-2 text-right tabular-nums">{fmt(t.grossProfit)}</td>
                  <td className="px-2.5 py-2 text-right tabular-nums" style={{ color: '#7c3aed' }}>
                    {t.value ? `${Math.round(t.rate * 100)}%` : '—'}
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>
        </div>
      </div>
  );
  return (
    <div className="space-y-3 rounded-[14px] p-3 border border-sky-100" style={{ background: 'linear-gradient(135deg,#eaf3ff 0%,#f6f3ff 55%,#ecfdf5 100%)' }} data-testid="target-summary">
      {kpi}
      {chart}
    </div>
  );
};

/** Màu từng năm tài chính — chấm ở cột Năm và số Tỉ trọng. */
const YEAR_COLORS = ['#3b82f6', '#8b5cf6', '#06b6d4', '#10b981', '#f59e0b', '#ec4899'];
/**
 * Khung "Mục tiêu theo năm trong kỳ" (FR-041, FR-045): kỳ kế hoạch có thể dài nhiều năm tài chính (04/N – 03/N+1);
 * khung chia Giá trị / LN gộp của kế hoạch ra từng năm theo tháng Ký HĐ — BOD duyệt ⇒ đó là mục tiêu năm của khối.
 */
const YearSplit: React.FC<{
  rows: TargetRow[];
  period: Period;
  note?: string;
}> = ({ rows, period, note }) => {
  const ok = monthValid(period.from) && monthValid(period.to) && period.from <= period.to;
  const { data, all, outside } = useMemo(() => {
    const years = ok ? yearsOf(period) : [];
    const all = totals(rows);
    // Gom 1 lượt theo năm tài chính của tháng Ký HĐ
    const byYear = new Map<string, TargetRow[]>();
    rows.forEach((x) => {
      const y = monthValid(x.signMonth) ? fiscalYearOf(x.signMonth) : '';
      byYear.set(y, [...(byYear.get(y) || []), x]);
    });
    const data = years.map((y, i) => {
      const yr = byYear.get(String(y)) || [];
      const t = totals(yr);
      return {
        y,
        color: YEAR_COLORS[i % YEAR_COLORS.length],
        from: `${y}-04` < period.from ? period.from : `${y}-04`,
        to: `${y + 1}-03` > period.to ? period.to : `${y + 1}-03`,
        n: yr.length,
        ...t,
        share: all.value ? t.value / all.value : 0,
      };
    });
    const inYears = new Set(years.map(String));
    const outside = rows.filter((x) => !inYears.has(monthValid(x.signMonth) ? fiscalYearOf(x.signMonth) : ''));
    return { data, all, outside: { n: outside.length, value: totals(outside).value } };
  }, [rows, period.from, period.to, ok]);
  const red = (n: number) => (n < 0 ? 'text-rose-600' : '');
  const footer = note || 'Mục tiêu năm = tổng Giá trị các dòng có tháng Ký HĐ trong năm tài chính đó. Khi kế hoạch được BOD duyệt, mục tiêu từng năm được ghi cho Tổng quan, Lập kế hoạch khối và Sổ theo dõi dự án.';
  const chip = ok && (
    <span className="inline-flex items-center h-7 px-2.5 rounded-full border border-sky-200 bg-white text-[11.5px] text-slate-600 whitespace-nowrap">
      Kỳ <b className="mx-1 text-[#1e3a5f]">{my(period.from)} – {my(period.to)}</b> · {data.length} năm tài chính
    </span>
  );
  if (!data.length)
    return (
      <Panel title="Mục tiêu theo năm trong kỳ" icon={Target} footer={footer}>
        <p className="py-3 text-center text-[12px] text-slate-400" data-testid="year-split">
          Chưa có dòng nào có tháng Ký HĐ hợp lệ.
        </p>
      </Panel>
    );

  return (
    <Panel title="Mục tiêu theo năm trong kỳ" icon={Target} noPad actions={chip} footer={footer}>
      <div className="px-4 pt-3 pb-3 space-y-2.5" data-testid="year-split-head">
        <p className="text-[12px] text-slate-600">
          Mỗi dòng kế hoạch được tính vào <b>năm tài chính</b> (tháng 04 → tháng 03 năm sau) chứa <b>tháng Ký HĐ</b> của dòng đó.
        </p>
        {outside.n > 0 && (
          <p className="flex items-center gap-1.5 text-[11.5px] text-amber-800" data-testid="year-split-outside">
            <AlertCircle size={13} /> {outside.n} dòng chưa có tháng Ký HĐ hợp lệ ({fmt(outside.value)} VNĐ) — chưa thuộc năm nào; dòng CẢ KỲ vẫn cộng.
          </p>
        )}
      </div>
      <table className={erp.table} data-testid="year-split">
        <thead>
          <tr>
            {['Năm', 'Tháng trong kỳ', 'Số dự án', 'Giá trị mục tiêu (VNĐ)', '% LN gộp', 'LN gộp (VNĐ)', 'Tỉ trọng'].map((h, i) => (
              <th key={h} className={`${erp.th} ${i === 0 ? 'border-l-0 text-left' : i === 6 ? 'border-r-0' : ''} ${i >= 3 ? 'text-right' : i > 0 && i < 6 ? 'text-center' : ''}`}>
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {data.map((d) => {
            const empty = !d.n;
            return (
              <tr key={d.y} className={`${erp.tr} ${empty ? 'text-slate-400' : ''}`}>
                <td className={`${erp.td} border-l-0 whitespace-nowrap`}>
                  <span className="inline-flex items-center gap-2 font-bold text-[#1e3a5f]">
                    <span className="w-2.5 h-2.5 rounded-full" style={{ background: d.color }} />
                    Năm {d.y}
                  </span>
                </td>
                <td className={`${erp.td} text-center whitespace-nowrap text-slate-500`}>
                  {my(d.from)} – {my(d.to)}
                </td>
                <td className={`${erp.td} text-center tabular-nums`}>{d.n}</td>
                <td className={`${erp.td} ${erp.num} ${empty ? '' : 'font-bold text-[#1d4ed8]'}`}>{fmt(d.value)}</td>
                <td className={`${erp.td} ${erp.num} ${empty ? '' : 'font-semibold text-[#6d28d9]'}`}>{d.value ? pct(d.rate) : '—'}</td>
                <td className={`${erp.td} ${erp.num} ${red(d.grossProfit)}`}>{fmt(d.grossProfit)}</td>
                <td className={`${erp.td} ${erp.num} border-r-0 font-semibold`} style={{ color: d.value ? d.color : undefined }}>
                  {d.value ? pct(d.share) : '—'}
                </td>
              </tr>
            );
          })}
        </tbody>
        <tfoot>
          <tr className={erp.totalRow}>
            <td className={`${erp.td} border-l-0 whitespace-nowrap`}>CẢ KỲ</td>
            <td className={`${erp.td} text-center whitespace-nowrap`}>
              {my(period.from)} – {my(period.to)}
            </td>
            <td className={`${erp.td} text-center tabular-nums`}>{rows.length}</td>
            <td className={`${erp.td} ${erp.num}`}>{fmt(all.value)}</td>
            <td className={`${erp.td} ${erp.num}`}>{all.value ? pct(all.rate) : '—'}</td>
            <td className={`${erp.td} ${erp.num} ${red(all.grossProfit)}`}>{fmt(all.grossProfit)}</td>
            <td className={`${erp.td} border-r-0 text-right pr-2.5 tabular-nums`}>{all.value ? '100.0%' : '—'}</td>
          </tr>
        </tfoot>
      </table>
    </Panel>
  );
};

/** Ô nhập % LN gộp: SỐ NGUYÊN, '-' chỉ đứng đầu (được âm / > 100), để trống = chưa nhập. */
const RateInput: React.FC<{ value: number | null; onChange: (n: number | null) => void; className?: string }> = ({ value, onChange, className = '' }) => {
  const [text, setText] = useState<string | null>(null);
  const shown = text ?? (value == null ? '' : String(value));
  return (
    <span className="relative block w-full">
      <input
        value={shown}
        onFocus={() => setText(value == null ? '' : String(value))}
        onBlur={() => setText(null)}
        onChange={(e) => {
          const raw = e.target.value.replace(/[^\d-]/g, '');
          const neg = raw.startsWith('-');
          const digits = raw.replace(/-/g, '').slice(0, 5);
          setText((neg ? '-' : '') + digits);
          onChange(digits ? (neg ? -1 : 1) * Number(digits) : null);
        }}
        inputMode="text"
        placeholder="0"
        title="Số nguyên, được âm (dự án lỗ) hoặc lớn hơn 100; tối đa ±10.000"
        className={`${className} text-right tabular-nums pr-6 ${value != null && value < 0 ? 'text-rose-700 font-semibold' : ''}`}
      />
      <span className="absolute right-2 top-1/2 -translate-y-1/2 text-[12px] text-slate-400 pointer-events-none">%</span>
    </span>
  );
};

/** Ô nhập tháng dạng MM/YYYY (lưu YYYY-MM). Gõ "2/2027", "02/2027" hoặc "022027". */
const MonthInput: React.FC<{ value: string; onChange: (ym: string) => void; className: string; invalid?: boolean }> = ({ value, onChange, className, invalid }) => {
  const [text, setText] = useState(value ? my(value) : '');
  const [bad, setBad] = useState(false);
  const [last, setLast] = useState(value);
  if (last !== value) {
    setLast(value);
    setText(value ? my(value) : '');
  }
  const commit = () => {
    const t = text.trim();
    if (!t) return onChange(''), setBad(false);
    const m = t.match(/^(\d{1,2})\s*[\/\-.]?\s*(\d{4})$/);
    const mm = m ? Number(m[1]) : 0;
    if (!m || mm < 1 || mm > 12) return setBad(true);
    setBad(false);
    const ym = `${m[2]}-${String(mm).padStart(2, '0')}`;
    setText(my(ym));
    onChange(ym);
  };
  return (
    <span className="relative block w-full">
    <input
      value={text}
      onChange={(e) => setText(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => e.key === 'Enter' && (e.currentTarget as HTMLInputElement).blur()}
      placeholder="MM/YYYY"
      inputMode="numeric"
      title={bad ? 'Nhập đúng dạng MM/YYYY, ví dụ 02/2027' : 'MM/YYYY — gõ hoặc bấm biểu tượng lịch để chọn'}
      className={`${className} text-center tabular-nums pr-7 ${bad || invalid ? 'bg-rose-50 text-rose-700' : ''}`}
    />
    <MonthPickerButton
      value={value}
      onChange={(ym) => {
        setBad(false);
        setText(ym ? my(ym) : '');
        onChange(ym);
      }}
      className="absolute right-1 top-1/2 -translate-y-1/2"
      minYear={yearBounds().min}
      maxYear={yearBounds().max}
    />
    </span>
  );
};

/** Ô Khách hàng: chọn từ danh mục "Mã - Tên", có tìm kiếm, không gõ tự do (BR-019). Danh sách mở dạng fixed để không bị bảng cuộn ngang cắt. */
const CustomerSelect: React.FC<{ value: string; onChange: (v: string) => void; options: string[]; className: string }> = ({ value, onChange, options, className }) => {
  const [pos, setPos] = useState<{ left: number; top: number; width: number } | null>(null);
  const [q, setQ] = useState('');
  const hits = options.filter((o) => o.toLowerCase().includes(q.trim().toLowerCase()));
  const close = () => (setPos(null), setQ(''));
  return (
    <>
      <button
        type="button"
        onClick={(e) => {
          const b = e.currentTarget.getBoundingClientRect();
          setPos({ left: b.left, top: b.bottom, width: Math.max(b.width, 280) });
        }}
        className={`${className} text-left truncate ${value ? '' : 'text-slate-400'}`}
        title={value || 'Chọn khách hàng từ danh mục'}
      >
        {value || 'Chọn khách hàng…'}
      </button>
      {pos && (
        <div className="fixed inset-0 z-[115]" onMouseDown={(e) => e.target === e.currentTarget && close()}>
          <div className="absolute bg-white border border-slate-300 rounded-[4px] shadow-lg" style={{ left: pos.left, top: pos.top, width: pos.width }}>
            <input autoFocus value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => e.key === 'Escape' && close()} placeholder="Tìm mã hoặc tên khách hàng…" className={`${erp.inputFull} !rounded-none !border-x-0 !border-t-0`} />
            <ul className="max-h-56 overflow-y-auto text-[12.5px]">
              {hits.map((o) => (
                <li key={o}>
                  <button type="button" onClick={() => (onChange(o), close())} className={`w-full text-left px-2.5 py-1.5 hover:bg-[#eaf2fc] ${o === value ? 'font-semibold text-[#1f5fa8]' : ''}`}>
                    {o}
                  </button>
                </li>
              ))}
              {!hits.length && <li className="px-2.5 py-2 text-slate-400">Không tìm thấy khách hàng.</li>}
            </ul>
          </div>
        </div>
      )}
    </>
  );
};

/** Phân trang theo quy tắc chung: 10 / 20 / 50 / 100 dòng mỗi trang, mặc định 10 (FR-011, FR-017). `jumpEndOnGrow`: số dòng tăng (thêm dòng / import) ⇒ nhảy trang cuối. */
const usePager = (len: number, jumpEndOnGrow = false) => {
  const [size, setSizeS] = useState(DEFAULT_PAGE_SIZE);
  const pages = Math.max(1, Math.ceil(len / size));
  const [page, setPage] = useState(0);
  const [lastLen, setLastLen] = useState(len);
  if (lastLen !== len) {
    setLastLen(len);
    if (jumpEndOnGrow && len > lastLen) setPage(pages - 1);
  }
  const cur = Math.min(page, pages - 1);
  return { pages, cur, size, start: cur * size, setPage, setSize: (n: number) => (setSizeS(n), setPage(0)) };
};
const Pager: React.FC<{ len: number; pages: number; cur: number; size: number; setPage: (n: number) => void; setSize: (n: number) => void; testid?: string }> = ({ len, pages, cur, size, setPage, setSize, testid }) => (
  <TablePager total={len} page={cur + 1} pages={pages} size={size} start={cur * size} setPage={(p) => setPage(p - 1)} setSize={setSize} testid={testid} className="border-t border-slate-200" />
);

/**
 * `editable`: cho sửa nội dung các ô. `actions`: hiện cột Xoá (mờ kèm lý do `lockReason` khi không sửa được).
 * Nút Import / Thêm dòng nằm ở thanh tiêu đề của khung chứa bảng; nút Edit ở thanh lọc phía trên (bên phải).
 */
const RowsTable: React.FC<{
  rows: TargetRow[];
  editable?: boolean;
  actions?: boolean;
  lockReason?: string;
  onChange?: (rows: TargetRow[]) => void;
  customers?: string[];
  /** Kỳ kế hoạch: tô đỏ ô Ra thầu / Ký HĐ sai luật tháng. */
  period?: Period;
  /** Xem tổng hợp nhiều hồ sơ: thêm cột "Khối · Kỳ kế hoạch" (hồ sơ nguồn của dòng). */
  sourceOf?: (row: TargetRow) => string;
  totalLabel?: string;
  emptyText?: string;
}> = ({ rows, editable, actions = editable, lockReason, onChange, customers = [], period, sourceOf, totalLabel = 'TỔNG MỤC TIÊU KHỐI', emptyText }) => {
  const extra = sourceOf ? 1 : 0;
  const t = totals(rows);
  const pg = usePager(rows.length, editable);
  const shown = rows.slice(pg.start, pg.start + pg.size);
  const set = (id: string, patch: Partial<TargetRow>) =>
    onChange?.(
      rows.map((x) => {
        if (x.id !== id) return x;
        const n = { ...x, ...patch };
        if (!n.value) n.grossProfitRate = null; // D10: Giá trị trống / 0 ⇒ xoá % và khoá ô %
        return { ...n, grossProfit: computeGp(n.value, n.grossProfitRate) };
      }),
    );
  const cell = 'w-full h-8 px-2 bg-transparent text-[12.5px] outline-none focus:bg-[#eaf2fc] focus:ring-1 focus:ring-inset focus:ring-[#1f5fa8]';
  const req = editable ? <span className="text-rose-600"> *</span> : null;
  const gpCls = (x: TargetRow) => (x.grossProfit < 0 ? 'text-rose-700 font-semibold' : '');
  const rateText = (x: TargetRow) => (x.grossProfitRate == null ? '—' : `${x.grossProfitRate}%`);
  return (
    <div className="overflow-x-auto">
      <table className={`${erp.table} min-w-[1200px]`}>
        <thead>
          <tr>
            {['STT', ...(sourceOf ? ['Khối · Kỳ kế hoạch'] : []), 'Khách hàng', 'Tên dự án'].map((h) => (
              <th key={h} rowSpan={2} className={`${erp.th} text-center border-t-0 first:border-l-0`}>
                {h}
                {(h === 'Khách hàng' || h === 'Tên dự án') && req}
              </th>
            ))}
            <th colSpan={2} className={`${erp.th} text-center border-t-0`}>
              Thời điểm dự kiến
            </th>
            <th colSpan={3} className={`${erp.th} text-center border-t-0`}>
              Chỉ tiêu đăng ký (VNĐ)
            </th>
            <th rowSpan={2} className={`${erp.th} text-center border-t-0 ${actions ? '' : 'border-r-0'}`}>
              Cơ sở đăng ký / Thuyết minh kế hoạch{req}
            </th>
            {actions && (
              <th rowSpan={2} className={`${erp.th} text-center border-t-0 border-r-0 w-12`}>
                Xoá
              </th>
            )}
          </tr>
          <tr>
            <th className={`${erp.th} text-center font-medium`}>Ra thầu{req}</th>
            <th className={`${erp.th} text-center font-medium`}>Ký HĐ{req}</th>
            <th className={`${erp.th} text-center font-medium`}>Giá trị{req}</th>
            <th className={`${erp.th} text-center font-medium`}>% LN gộp mục tiêu{req}</th>
            <th className={`${erp.th} text-center font-medium`}>LN gộp mục tiêu</th>
          </tr>
        </thead>
        <tbody>
          {shown.map((x, i) => (
            <tr key={x.id} className={erp.tr}>
              <td className={`${erp.td} text-center text-slate-500 border-l-0 w-12`}>{pg.start + i + 1}</td>
              {sourceOf && (
                <td className={`${erp.td} whitespace-nowrap`}>
                  {/* "Khối · Kỳ" ⇒ 2 dòng: khối đậm, kỳ nhỏ — bớt bề ngang bảng tổng hợp */}
                  <b className="text-[#1e3a5f]">{sourceOf(x).split(' · ')[0]}</b>
                  <span className="block text-[11px] text-slate-500">{sourceOf(x).split(' · ').slice(1).join(' · ')}</span>
                </td>
              )}
              {editable ? (
                <>
                  <td className="border border-slate-200 p-0 w-44">
                    <CustomerSelect value={x.customer} onChange={(v) => set(x.id, { customer: v })} options={customers} className={cell} />
                  </td>
                  <td className="border border-slate-200 p-0 w-52">
                    <input value={x.project} onChange={(e) => set(x.id, { project: e.target.value })} placeholder="Tên dự án" className={cell} />
                  </td>
                  <td className="border border-slate-200 p-0 w-32">
                    <MonthInput value={x.tenderMonth} onChange={(ym) => set(x.id, { tenderMonth: ym })} className={cell} invalid={!!period && tenderInvalid(x, period)} />
                  </td>
                  <td className="border border-slate-200 p-0 w-32">
                    <MonthInput value={x.signMonth} onChange={(ym) => set(x.id, { signMonth: ym })} className={cell} invalid={!!period && signInvalid(x, period)} />
                  </td>
                  <td className="border border-slate-200 p-0 w-44">
                    <input
                      value={x.value ? fmt(x.value) : ''}
                      onChange={(e) => set(x.id, { value: Math.min(Number(e.target.value.replace(/[^\d]/g, '').slice(0, 13)) || 0, MAX_VALUE) })}
                      inputMode="numeric"
                      placeholder="0"
                      className={`${cell} text-right tabular-nums`}
                    />
                  </td>
                  <td className="border border-slate-200 p-0 w-32" title={x.value ? undefined : 'Nhập Giá trị trước khi nhập % LN gộp'}>
                    {x.value ? (
                      <RateInput value={x.grossProfitRate} onChange={(n) => set(x.id, { grossProfitRate: n })} className={cell} />
                    ) : (
                      <span className={`${cell} flex items-center justify-end bg-slate-50 text-slate-400 cursor-not-allowed`}>—</span>
                    )}
                  </td>
                  <td className={`${erp.td} ${erp.num} w-44 bg-slate-50 ${x.grossProfit < 0 ? 'text-rose-700' : 'text-slate-600'}`} title="Tự tính = HĐ ký mới × % LN gộp mục tiêu (làm tròn đến đồng)">
                    {fmt(x.grossProfit)}
                  </td>
                  <td className="border border-slate-200 p-0">
                    <input value={x.basis} onChange={(e) => set(x.id, { basis: e.target.value })} placeholder="Cơ sở đăng ký…" className={cell} />
                  </td>
                  <td className={`${erp.td} text-center border-r-0`}>
                    <button type="button" title="Xoá cả dòng" onClick={() => onChange?.(rows.filter((y) => y.id !== x.id))} className="p-1 rounded text-slate-400 hover:text-rose-600 hover:bg-rose-50">
                      <X size={14} />
                    </button>
                  </td>
                </>
              ) : (
                <>
                  <td className={`${erp.td} ${sourceOf ? 'min-w-[185px]' : 'whitespace-nowrap'}`}>{x.customer}</td>
                  <td className={`${erp.td} min-w-[200px]`}>{x.project}</td>
                  <td className={`${erp.td} text-center`}>{my(x.tenderMonth)}</td>
                  <td className={`${erp.td} text-center`}>{my(x.signMonth)}</td>
                  <td className={`${erp.td} ${erp.num}`}>{fmt(x.value)}</td>
                  <td className={`${erp.td} ${erp.num} ${x.grossProfit < 0 ? 'text-rose-700' : ''}`}>{rateText(x)}</td>
                  <td className={`${erp.td} ${erp.num} ${gpCls(x)}`}>{fmt(x.grossProfit)}</td>
                  <td className={`${erp.td} text-slate-600 ${actions ? '' : 'border-r-0'}`}>{x.basis || '—'}</td>
                  {actions && (
                    <td className={`${erp.td} text-center border-r-0`}>
                      <button type="button" disabled title={lockReason || 'Không xoá được'} className="p-1 rounded text-slate-300 cursor-not-allowed">
                        <X size={14} />
                      </button>
                    </td>
                  )}
                </>
              )}
            </tr>
          ))}
          {!rows.length && (
            <tr>
              <td colSpan={(actions ? 10 : 9) + extra} className={`${erp.td} text-center text-slate-400 py-6 border-x-0`}>
                {emptyText || 'Chưa có dự án đăng ký.'} {editable && 'Bấm "+ Thêm dòng".'}
              </td>
            </tr>
          )}
        </tbody>
        <tfoot>
          <tr className={erp.totalRow}>
            <td colSpan={5 + extra} className={`${erp.td} border-l-0`}>
              {totalLabel}
            </td>
            <td className={`${erp.td} ${erp.num}`}>{fmt(t.value)}</td>
            <td className={`${erp.td} ${erp.num}`}>{t.value ? pct(t.rate) : '—'}</td>
            <td className={`${erp.td} ${erp.num}`}>{fmt(t.grossProfit)}</td>
            <td colSpan={actions ? 2 : 1} className={`${erp.td} border-r-0`} />
          </tr>
        </tfoot>
      </table>
      <Pager len={rows.length} {...pg} />
    </div>
  );
};

const HistoryPanel: React.FC<{ p: TargetPlan }> = ({ p }) => {
  const pg = usePager(p.history.length);
  return (
  <Panel title={`Lịch sử điều chỉnh (${p.history.length})`} icon={History} noPad>
    <table className={erp.table}>
      <thead>
        <tr>
          {['Thời gian', 'Người thực hiện', 'Thao tác', 'Phiên bản', 'Nội dung điều chỉnh / Ý kiến'].map((h) => (
            <th key={h} className={`${erp.th} text-center border-t-0 first:border-l-0 last:border-r-0`}>
              {h}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {[...p.history].reverse().slice(pg.start, pg.start + pg.size).map((h, i) => (
          <tr key={i} className={`${erp.tr} [&>td]:align-top`}>
            <td className={`${erp.td} whitespace-nowrap border-l-0`}>{dt(h.at)}</td>
            <td className={erp.td}>{h.by}</td>
            <td className={`${erp.td} font-semibold`}>{h.action}</td>
            <td className={`${erp.td} text-center`}>{String(h.version).padStart(2, '0')}</td>
            <td className={`${erp.td} text-slate-600 border-r-0`}>
              {h.changes?.map((c, j) => (
                <p key={j}>• {c}</p>
              ))}
              {h.note && <p className="italic">“{h.note}”</p>}
              {!h.changes && !h.note && '—'}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
    <Pager len={p.history.length} {...pg} />
  </Panel>
  );
};

const FlowNote = () => <span className="text-[12px] text-slate-600">GĐK lập hồ sơ → CFO duyệt → BOD phê duyệt → Ghi nhận kế hoạch chính thức</span>;

/** Năm tài chính N = 04/N – 03/(N+1) (D-36). Năm tài chính chứa tháng hiện tại: tháng 1–3 ⇒ năm trước. */
const fiscalRange = (n: number) => ({ from: `${n}-04`, to: `${n + 1}-03` });
const fiscalOf = (f: string, t: string) => {
  const n = Number(f.slice(0, 4));
  return f === `${n}-04` && t === `${n + 1}-03` ? n : null;
};

/**
 * Bộ lọc thời gian theo tháng Ký HĐ của dòng — MỘT ô chọn: Tất cả / Năm tài chính N / Tuỳ chọn khoảng tháng.
 * Chọn năm tài chính ⇒ chỉ hiện khoảng tháng dạng chữ; chỉ "Tuỳ chọn" mới hiện 2 ô Từ – Đến. Dùng cho chế độ xem và tab BOD.
 */
const RangeFilter: React.FC<{ from: string; to: string; onChange: (from: string, to: string) => void }> = ({ from, to, onChange }) => {
  const err = rangeError(from, to);
  const fy = from && to ? fiscalOf(from, to) : null;
  const [custom, setCustom] = useState(false);
  const mode = !from && !to && !custom ? 'ALL' : custom || fy == null ? 'CUSTOM' : String(fy);
  const cur = currentFiscalYear();
  const pick = (v: string) => {
    if (v === 'ALL') return setCustom(false), onChange('', '');
    if (v === 'CUSTOM') return setCustom(true);
    setCustom(false);
    onChange(fiscalRange(Number(v)).from, fiscalRange(Number(v)).to);
  };
  return (
    <>
      <label className="flex items-center gap-1.5 text-[12px] text-slate-600 whitespace-nowrap" title="Lọc theo tháng Ký HĐ của dòng mục tiêu. Năm tài chính N: từ tháng 4/N đến hết tháng 3/N+1">
        Thời gian ký HĐ
        <select value={mode} onChange={(e) => pick(e.target.value)} className={`${erp.input} w-[190px]`} data-testid="fiscal-year">
          <option value="ALL">Tất cả</option>
          {Array.from({ length: 11 }, (_, i) => cur - 5 + i).map((n) => (
            <option key={n} value={n}>{`Năm ${n}`}</option>
          ))}
          <option value="CUSTOM">Tuỳ chọn…</option>
        </select>
      </label>
      {mode !== 'ALL' && mode !== 'CUSTOM' && (
        <span className="text-[12px] text-slate-500 whitespace-nowrap">
          {my(from)} – {my(to)}
        </span>
      )}
      {mode === 'CUSTOM' && (
        <>
          <span className="w-[120px] shrink-0">
            <MonthInput value={from} onChange={(v) => onChange(v, to)} className={`${erp.input} !w-full`} invalid={!!err} />
          </span>
          <span className="text-[12px] text-slate-500">–</span>
          <span className="w-[120px] shrink-0">
            <MonthInput value={to} onChange={(v) => onChange(from, v)} className={`${erp.input} !w-full`} invalid={!!err} />
          </span>
        </>
      )}
      {err && (
        <span className="flex items-center gap-1 text-[12px] text-rose-600 font-semibold whitespace-nowrap">
          <AlertCircle size={13} /> {err}
        </span>
      )}
    </>
  );
};

// ==========================================================================
// Nút quyết định (CFO ở bước Chờ CFO, BOD ở bước Chờ BOD) — dùng cho tab Phê duyệt và tab GĐK
// ==========================================================================
const DecisionButtons: React.FC<{ plan: TargetPlan; role: Role; flash: Flash; onDone?: () => void }> = ({ plan, role, flash, onDone }) => {
  const { decide } = useBizTargets();
  const [open, setOpen] = useState<boolean | null>(null); // true = phê duyệt, false = từ chối, null = đóng
  const [note, setNote] = useState('');
  const [err, setErr] = useState('');
  if (role === 'GĐK' || !canDecide(plan.status, role)) return null;
  const cfo = plan.status === 'Chờ CFO duyệt';
  const where = `${plan.division} kỳ ${periodText(plan)}`;
  const run = () => {
    if (open === false && !note.trim()) return setErr('Từ chối bắt buộc nhập ý kiến (không chấp nhận nội dung trống hoặc chỉ có khoảng trắng).');
    decide(plan.id, !!open, note.trim(), `${CURRENT_USER} (${role})`, role);
    flash(
      cfo
        ? open
          ? `CFO đã phê duyệt mục tiêu ${where} — chuyển BOD duyệt`
          : `CFO đã từ chối mục tiêu ${where}`
        : open
          ? `BOD đã phê duyệt mục tiêu ${where} — ghi nhận kế hoạch chính thức`
          : `BOD đã từ chối mục tiêu ${where} — trả về CFO xem xét lại`,
    );
    setOpen(null);
    onDone?.();
  };
  const begin = (approve: boolean) => (setOpen(approve), setNote(''), setErr(''));
  return (
    <>
      <Btn variant="danger" icon={XCircle} onClick={() => begin(false)}>
        Từ chối
      </Btn>
      <Btn variant="success" icon={CheckCircle2} onClick={() => begin(true)}>
        Phê duyệt
      </Btn>
      {open !== null && (
        <Dialog
          title={open ? 'Phê duyệt' : 'Từ chối'}
          width={560}
          onClose={() => setOpen(null)}
          footer={
            <>
              <Btn onClick={() => setOpen(null)}>Huỷ</Btn>
              <Btn variant={open ? 'success' : 'danger'} icon={open ? CheckCircle2 : XCircle} onClick={run}>
                {open ? 'Phê duyệt' : 'Từ chối'}
              </Btn>
            </>
          }
        >
          <p className="mb-3">{open ? `Phê duyệt mục tiêu ${where} — phiên bản ${String(plan.version).padStart(2, '0')}?` : `Từ chối mục tiêu ${where}?`}</p>
          <label className="block text-[12px] font-semibold mb-1">
            Ý kiến {!open && <span className="text-rose-600">*</span>}
          </label>
          <textarea value={note} onChange={(e) => (setNote(e.target.value), setErr(''))} rows={4} placeholder={cfo ? 'Nhập ý kiến của CFO…' : 'Nhập ý kiến của BOD…'} className={`${erp.inputFull} h-auto py-1.5 ${err ? 'border-rose-400 bg-rose-50' : ''}`} />
          {err && <p className="mt-1 text-[11.5px] text-rose-600 font-semibold">{err}</p>}
        </Dialog>
      )}
    </>
  );
};

// ==========================================================================
// Tab 1: GĐK lập mục tiêu
// ==========================================================================
const ALL_DIV = '__ALL__';
/** Khối của GĐK/HOD đang đăng nhập (bản thử; hệ thống thật theo Organization.HODID). */
const OWN_DIVISION = 'G1';

// @an-giao-dien LOGIC: các nhánh !canEdit / companyEdit (CFO, BOD) trong GdkTab không còn tới được — CFO / BOD dùng ReviewerTab (CR-20261221-001)
const GdkTab: React.FC<{ flash: Flash; role: Role }> = ({ flash, role }) => {
  const { plans, savePlan, withdraw, removePlan } = useBizTargets();
  const today = new Date();
  const thisMonth = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}`;
  const [mode, setMode] = useState<'edit' | 'view'>('edit');
  const [division, setDivision] = useState(role === 'GĐK' ? OWN_DIVISION : ALL_DIV); // CFO / BOD mặc định "Tất cả (cả công ty)" như code thật
  const canEdit = role === 'GĐK';
  // Kế hoạch theo kỳ (nhiều năm): chọn 1 kế hoạch của khối hoặc "+ Kế hoạch kỳ mới".
  const NEW = '__new__';
  /** D-17: người chỉ xem không thấy kế hoạch Bản nháp chưa có bản hiệu lực; Bản nháp có bản hiệu lực ⇒ kỳ của bản hiệu lực. */
  const visibleOf = (d: string, list = plans) => list.filter((p) => p.division === d && (canEdit || p.status !== 'Bản nháp' || !!p.effectiveRows)).sort((a, b) => a.from.localeCompare(b.from));
  const shownPeriod = (p: TargetPlan): Period => (!canEdit && p.status === 'Bản nháp' ? { from: p.effectiveFrom || p.from, to: p.effectiveTo || p.to } : p);
  const divPlans = useMemo(() => visibleOf(division), [plans, division, canEdit]); // eslint-disable-line react-hooks/exhaustive-deps
  /** BR-050: kế hoạch chứa tháng hiện tại (nhiều cái ⇒ cập nhật gần nhất — D-22) → kế hoạch có Từ tháng lớn nhất → kỳ mới. */
  const defPlanId = (d: string, list = plans) => {
    const ps = visibleOf(d, list);
    const hit = ps.filter((p) => shownPeriod(p).from <= thisMonth && thisMonth <= shownPeriod(p).to).sort((a, b) => lastUpdate(b).localeCompare(lastUpdate(a)))[0];
    return (hit || ps[ps.length - 1])?.id || NEW;
  };
  const [planId, setPlanId] = useState(() => defPlanId(role === 'GĐK' ? OWN_DIVISION : ALL_DIV));
  // Chế độ xem: lọc theo khoảng tháng Ký HĐ (xuyên năm), không dùng Năm kế hoạch.
  const [viewDivision, setViewDivision] = useState(ALL_DIV);
  const [from, setFrom] = useState(fiscalRange(currentFiscalYear(today)).from);
  const [to, setTo] = useState(fiscalRange(currentFiscalYear(today)).to);
  const [statusFilter, setStatusFilter] = useState<'ALL' | TargetStatus>('ALL');

  const found = planId === NEW ? undefined : plans.find((p) => p.id === planId);
  // D2 (chốt 04/11): người không sửa được khối không thấy nội dung Nháp — Nháp có bản hiệu lực ⇒ hiện bản hiệu lực (Đã duyệt); chưa gửi lần nào ⇒ khung trống.
  const saved: TargetPlan | undefined =
    !canEdit && found?.status === 'Bản nháp'
      ? found.effectiveRows
        ? { ...found, ...shownPeriod(found), status: 'Đã duyệt', version: found.effectiveVersion || found.version, rows: found.effectiveRows, history: found.history.filter((h) => h.version <= (found.effectiveVersion || found.version)) }
        : undefined
      : found;
  /** Kỳ mới (nhãn tạm): nối tiếp kỳ cuối của khối (Đến tháng lớn nhất + 1, hoặc từ 01 năm nay), 24 tháng. Mã TP-<khối>-<NN> theo thứ tự tạo (D-14). */
  const blank = (): TargetPlan => {
    const own = plans.filter((p) => p.division === division);
    const lastTo = own.map((p) => p.to).sort().pop();
    const from = lastTo ? addMonth(lastTo, 1) : `${currentFiscalYear(today)}-04`;
    const nn = Math.max(0, ...own.map((p) => +(p.id.match(/-(\d+)$/)?.[1] || 0))) + 1;
    return { id: `TP-${division}-${String(nn).padStart(2, '0')}`, division, from, to: addMonth(from, 23), author: `GĐK ${division}`, version: 1, status: 'Bản nháp', rows: [], history: [] };
  };
  const [draft, setDraft] = useState<TargetPlan>(() => saved || blank());
  const [editing, setEditing] = useState(false); // nút "Edit": hồ sơ đã có dòng chỉ xem cho tới khi bấm Edit
  const [err, setErr] = useState('');
  const [dlg, setDlg] = useState<null | 'submit' | 'withdraw' | 'discard' | 'import' | 'delete'>(null);
  const [onDiscard, setOnDiscard] = useState<(() => void) | null>(null);
  const [reason, setReason] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [fileErr, setFileErr] = useState('');
  // Đổi khối / năm → nạp hồ sơ tương ứng.
  const key = `${division}-${planId}`;
  const [loadedKey, setLoadedKey] = useState(key);
  if (loadedKey !== key) {
    setLoadedKey(key);
    setDraft(saved || blank());
    setErr('');
    setEditing(false);
  }

  const noSaved = !saved || saved.rows.length === 0; // hồ sơ chưa có dòng nào: sửa luôn, không có nút Edit
  const waiting = !!saved && isPending(saved.status);
  const editable = canEdit && !waiting && (editing || noSaved);
  const lockReason = waiting ? (saved!.status === 'Chờ CFO duyệt' ? 'Hồ sơ đang chờ CFO duyệt — rút hồ sơ hoặc chờ CFO quyết định để sửa' : 'Hồ sơ đang chờ BOD duyệt — rút hồ sơ hoặc chờ BOD quyết định để sửa') : undefined;
  const dirty = JSON.stringify(saved?.rows || []) !== JSON.stringify(draft.rows) || (!!saved && (saved.from !== draft.from || saved.to !== draft.to));
  const by = `${CURRENT_USER} (GĐK ${division})`;
  const customers = CUSTOMER_CATALOG;
  const removable = canEdit && !!found && canRemove(found);
  const addRow = () => editable && setDraft((d) => ({ ...d, rows: [...d.rows, { id: uid(), customer: '', project: '', tenderMonth: '', signMonth: '', value: 0, grossProfitRate: null, grossProfit: 0, basis: '' }] }));
  // Có thay đổi chưa lưu ⇒ hỏi trước khi bỏ.
  const guard = (go: () => void) => (dirty ? (setOnDiscard(() => go), setDlg('discard')) : go());

  const doSave = (submit: boolean) => {
    const res = savePlan({ ...draft }, by, submit);
    if (res.error) return setErr(res.error), flash(res.error, 'error');
    setErr('');
    setEditing(false);
    if (planId === NEW) (setLoadedKey(`${division}-${draft.id}`), setPlanId(draft.id));
    flash(submit ? `Đã gửi duyệt mục tiêu ${division} kỳ ${periodText(draft)} — phiên bản ${String(res.version).padStart(2, '0')}` : 'Đã lưu nháp');
  };
  const doRemove = () => {
    if (!found) return;
    setDlg(null);
    const e = removePlan(found.id);
    if (e) return flash(e, 'error');
    setPlanId(defPlanId(division, plans.filter((p) => p.id !== found.id)));
    flash(`Đã xoá kế hoạch ${division} kỳ ${periodText(found)}`);
  };
  const save = (submit: boolean) => {
    const e = submit ? validateSubmit(draft.rows, draft) : validateDraft(draft.rows, draft, !noSaved);
    setErr(e);
    if (e) return flash(e, 'error');
    if (submit) setDlg('submit');
    else doSave(false);
  };
  const toggleEdit = () => {
    if (!editing) return setEditing(true);
    guard(() => (setDraft(saved || blank()), setEditing(false), setErr('')));
  };
  const runImport = () => {
    if (!file) return;
    if (!/\.(xlsx|xls)$/i.test(file.name)) return setFileErr('Chỉ nhận file Excel (.xlsx, .xls).');
    // Bản thử: không đọc file thật — thêm 2 dòng mẫu hợp lệ vào bảng (chỉ lưu khi Lưu nháp / Gửi duyệt).
    const demo: TargetRow[] = [
      { ...r(cust('Khách hàng A'), 'Dự án import 1', addMonth(draft.from, -1), addMonth(draft.from, 2), 1_200, 300, 'Từ file import'), id: uid() },
      { ...r(cust('Khách hàng B'), 'Dự án import 2', addMonth(draft.from, 13), addMonth(draft.from, 17), 800, 160, 'Từ file import'), id: uid() },
    ];
    setDraft((d) => ({ ...d, rows: [...d.rows, ...demo], ...autoPeriod([...d.rows, ...demo], d) }));
    setDlg(null);
    setFile(null);
    setFileErr('');
    flash(`Đã thêm ${demo.length} dòng từ file. Bấm Lưu nháp hoặc Gửi duyệt để lưu.`);
  };

  const current = canEdit ? plans.find((p) => p.id === draft.id) : saved; // D2: người chỉ xem dùng bản đã che Nháp
  const view: TargetPlan = current ? { ...current, rows: draft.rows } : draft;
  const isView = mode === 'view';
  // CFO / BOD chọn Khối = Tất cả ở màn "Lập hồ sơ theo năm" ⇒ xem tổng hợp cả công ty của Năm kế hoạch đó (chỉ xem), như khối "Tất cả" của code thật.
  const companyEdit = !isView && !canEdit && division === ALL_DIV;

  return (
    <>
      <div className={TOOLBAR}>
        <Segmented
          options={[
            { key: 'edit', label: 'Lập kế hoạch theo kỳ' },
            { key: 'view', label: 'Xem theo khoảng thời gian' },
          ]}
          value={mode}
          onChange={(m) => (m === 'view' ? guard(() => setMode('view')) : setMode('edit'))}
        />
        {isView ? (
          <>
            <label className="flex items-center gap-1.5 text-[12px] text-slate-600">
              Khối
              {/* HOD/GĐK chỉ xem khối của mình; "Tất cả (cả công ty)" và các khối khác chỉ dành cho CFO / BOD. */}
              <select value={canEdit ? OWN_DIVISION : viewDivision} onChange={(e) => setViewDivision(e.target.value)} disabled={canEdit} className={`${erp.input} w-36`}>
                {!canEdit && <option value={ALL_DIV}>Tất cả (cả công ty)</option>}
                {(canEdit ? [OWN_DIVISION] : DIVISIONS).map((d) => (
                  <option key={d}>{d}</option>
                ))}
              </select>
            </label>
            <label className="flex items-center gap-1.5 text-[12px] text-slate-600">
              Trạng thái
              <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value as 'ALL' | TargetStatus)} className={`${erp.input} w-36`}>
                <option value="ALL">Tất cả</option>
                {((canEdit ? ['Bản nháp', 'Chờ CFO duyệt', 'Chờ BOD duyệt', 'Đã duyệt', 'Từ chối', 'Đã rút'] : ['Chờ CFO duyệt', 'Chờ BOD duyệt', 'Đã duyệt', 'Từ chối', 'Đã rút']) as TargetStatus[]).map((st) => (
                  <option key={st}>{st}</option>
                ))}
              </select>
            </label>
            <RangeFilter from={from} to={to} onChange={(f, t) => (setFrom(f), setTo(t))} />
          </>
        ) : (
          <>
            <label className="flex items-center gap-1.5 text-[12px] text-slate-600">
              Khối
              <select value={division} onChange={(e) => guard(() => (setDivision(e.target.value), setPlanId(defPlanId(e.target.value))))} disabled={canEdit} title={canEdit ? 'Khối cố định theo tài khoản GĐK' : undefined} className={`${erp.input} w-40`}>
                {!canEdit && <option value={ALL_DIV}>Tất cả (cả công ty)</option>}
                {DIVISIONS.map((d) => (
                  <option key={d}>{d}</option>
                ))}
              </select>
            </label>
            {division !== ALL_DIV && (
              <label className="flex items-center gap-1.5 text-[12px] text-slate-600">
                Kỳ kế hoạch
                <select value={planId} onChange={(e) => guard(() => setPlanId(e.target.value))} className={`${erp.input} w-[330px]`} data-testid="plan-select">
                  {/* Nhãn kỳ đi theo khoảng thời gian lập kế hoạch bên dưới: kế hoạch đang mở lấy kỳ của bản đang sửa (đổi Từ – Đến là đổi ngay);
                      người chỉ xem gặp Bản nháp ⇒ kỳ của bản đã duyệt. */}
                  {divPlans.map((p) => {
                    const cur = canEdit && p.id === planId;
                    const pr = cur ? draft : shownPeriod(p);
                    const changed = cur && (draft.from !== p.from || draft.to !== p.to);
                    return (
                      <option key={p.id} value={p.id}>
                        {periodText(pr)} · {canEdit || p.status !== 'Bản nháp' ? p.status : 'Đã duyệt'}
                        {changed ? ' (kỳ chưa lưu)' : ''}
                      </option>
                    );
                  })}
                  {canEdit && <option value={NEW}>{planId === NEW ? `Kế hoạch kỳ mới: ${periodText(draft)} (chưa lưu)` : '+ Kế hoạch kỳ mới…'}</option>}
                  {!canEdit && !divPlans.length && <option value={NEW}>Chưa có kế hoạch</option>}
                </select>
              </label>
            )}
            {division !== ALL_DIV && removable && (
              <Btn icon={Trash2} className="h-8 !text-rose-700 !border-rose-300 hover:!bg-rose-50" title="Xoá kế hoạch chưa từng gửi duyệt" onClick={() => setDlg('delete')} data-testid="plan-delete">
                Xoá kế hoạch
              </Btn>
            )}
            {companyEdit && <RangeFilter from={from} to={to} onChange={(f, t) => (setFrom(f), setTo(t))} />}
            {companyEdit && (
              <label className="flex items-center gap-1.5 text-[12px] text-slate-600">
                Trạng thái
                <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value as 'ALL' | TargetStatus)} className={`${erp.input} w-36`}>
                  <option value="ALL">Tất cả</option>
                  {(['Chờ CFO duyệt', 'Chờ BOD duyệt', 'Đã duyệt', 'Từ chối', 'Đã rút'] as TargetStatus[]).map((st) => (
                    <option key={st}>{st}</option>
                  ))}
                </select>
              </label>
            )}
            {!canEdit && (
              <span className="flex items-center gap-1.5 px-2.5 h-8 rounded-[3px] border border-sky-200 bg-sky-50 text-[12px] font-semibold text-sky-800">
                <Eye size={13} /> Vai trò {role}: chỉ xem hồ sơ; chỉ GĐK lập / sửa / gửi / rút
              </span>
            )}
          </>
        )}
        {/* Thanh lọc, bên phải: chưa sửa ⇒ [Edit]; đang Edit chưa đổi gì ⇒ [Thoát Edit]; đã có thay đổi ⇒ [Huỷ thay đổi] [Lưu nháp] [Gửi duyệt]
            (sửa bản Đã duyệt / Từ chối ⇒ lưu thành phiên bản mới, bản đã duyệt vẫn là mục tiêu chính thức tới khi BOD duyệt bản mới). */}
        {!isView && !companyEdit && canEdit && !noSaved && (
          <span className="ml-auto flex items-center gap-2" data-testid="target-edit">
            {editing && dirty ? (
              <>
                {(saved?.status === 'Đã duyệt' || saved?.status === 'Từ chối') && (
                  <span className="text-[11.5px] text-slate-500" title="Bản đã duyệt vẫn là mục tiêu chính thức cho tới khi BOD duyệt bản mới">
                    Sửa bản {saved.status.toLowerCase()} ⇒ lưu thành phiên bản {String(saved.version + 1).padStart(2, '0')}
                  </span>
                )}
                <Btn className="h-8" title="Bỏ các thay đổi chưa lưu, quay về chế độ xem" onClick={toggleEdit}>
                  Huỷ thay đổi
                </Btn>
                <Btn icon={Save} className="h-8" onClick={() => save(false)} data-testid="target-save">
                  Lưu nháp
                </Btn>
                <Btn variant="success" icon={Send} className="h-8" onClick={() => save(true)} data-testid="target-submit">
                  Gửi duyệt
                </Btn>
              </>
            ) : (
              <span title={waiting ? lockReason : editing ? 'Thoát chế độ chỉnh sửa, quay về chế độ xem' : 'Bật chế độ chỉnh sửa kế hoạch'}>
                <Btn icon={editing ? LogOut : Pencil} variant={editing ? 'default' : 'primary'} className="h-8" disabled={waiting} onClick={toggleEdit}>
                  {editing ? 'Thoát Edit' : 'Edit'}
                </Btn>
              </span>
            )}
          </span>
        )}
      </div>

      {isView || companyEdit ? (
        <AggregateView
          plans={plans}
          role={role}
          division={isView ? (canEdit ? OWN_DIVISION : viewDivision) : ALL_DIV}
          from={from}
          to={to}
          statusFilter={statusFilter}
        />
      ) : (
        <>
          <InfoCard>
            <PlanHeader p={{ ...view, from: draft.from, to: draft.to }} autoPeriod={editable} />
          </InfoCard>

          <PlanSummary rows={draft.rows} divisionOf={() => division} defaultBy="customer" />

          <YearSplit rows={draft.rows} period={draft} />

          <Panel
            title="Đăng ký mục tiêu theo khách hàng / dự án"
            icon={PenLine}
            noPad
            actions={
              <>
                {editable && (
                  <Btn icon={Upload} className="h-7" title="Import dòng đăng ký từ file Excel" onClick={() => (setFile(null), setFileErr(''), setDlg('import'))}>
                    Import
                  </Btn>
                )}
                {editable && (
                  <Btn variant="primary" icon={Plus} className="h-7" title="Thêm một dòng đăng ký mới" onClick={addRow}>
                    Thêm dòng
                  </Btn>
                )}
              </>
            }
            footer={
              <div className="flex flex-wrap items-center justify-between gap-3">
                <FlowNote />
                {err && (
                  <span className="flex items-center gap-1 text-rose-600 font-semibold">
                    <AlertCircle size={13} /> {err}
                  </span>
                )}
                {editable && (
                  <span className="flex items-center gap-2">
                    <Btn icon={Save} className="h-8" onClick={() => save(false)} disabled={!dirty && !!saved}>
                      Lưu nháp
                    </Btn>
                    <Btn variant="success" icon={Send} className="h-8" onClick={() => save(true)}>
                      Gửi duyệt
                    </Btn>
                  </span>
                )}
                {!editable && waiting && canEdit && (
                  <Btn icon={RotateCcw} className="h-8 !border-amber-400 !text-amber-700 hover:!bg-amber-50" onClick={() => (setReason(''), setDlg('withdraw'))}>
                    Rút hồ sơ
                  </Btn>
                )}
              </div>
            }
          >
            <RowsTable rows={draft.rows} editable={editable} actions lockReason={lockReason} customers={customers} period={draft} onChange={(rows) => setDraft((d) => ({ ...d, rows, ...autoPeriod(rows, d) }))} />
          </Panel>

          {/* Người duyệt xem hồ sơ chờ đúng bước của mình ở khối / năm đang chọn ⇒ quyết định ngay tại tab này. */}
          {saved && canDecide(saved.status, role) && (
            <Panel title="Phê duyệt hồ sơ" icon={ClipboardCheck} actions={<DecisionButtons plan={saved} role={role} flash={flash} />}>
              <p className="text-[12.5px] text-slate-600">
                Hồ sơ đang <b>{saved.status}</b>. Bấm Phê duyệt hoặc Từ chối (Từ chối bắt buộc ý kiến).
              </p>
            </Panel>
          )}

          {current && <HistoryPanel p={current} />}
        </>
      )}

      {dlg === 'discard' && (
        <Dialog
          title="Thay đổi chưa lưu"
          onClose={() => setDlg(null)}
          footer={
            <>
              <Btn onClick={() => setDlg(null)}>Huỷ</Btn>
              <Btn variant="primary" onClick={() => (setDlg(null), onDiscard?.())}>
                Đồng ý
              </Btn>
            </>
          }
        >
          Có thay đổi chưa lưu. Bỏ các thay đổi này?
        </Dialog>
      )}
      {dlg === 'submit' && (
        <Dialog
          title="Gửi duyệt"
          onClose={() => setDlg(null)}
          footer={
            <>
              <Btn onClick={() => setDlg(null)}>Huỷ</Btn>
              <Btn variant="success" icon={Send} onClick={() => (setDlg(null), doSave(true))}>
                Gửi duyệt
              </Btn>
            </>
          }
        >
          Gửi duyệt mục tiêu {division} kỳ {periodText(draft)}? Sau khi gửi, hồ sơ bị khoá cho tới khi CFO / BOD quyết định hoặc bạn rút hồ sơ.
        </Dialog>
      )}
      {dlg === 'withdraw' && saved && (
        <Dialog
          title="Rút hồ sơ mục tiêu"
          onClose={() => setDlg(null)}
          footer={
            <>
              <Btn onClick={() => setDlg(null)}>Huỷ</Btn>
              <Btn
                icon={RotateCcw}
                disabled={!reason.trim()}
                className="!border-amber-500 !bg-amber-500 !text-white hover:!bg-amber-600"
                onClick={() => (withdraw(saved.id, reason.trim(), by), setDlg(null), flash(`Đã rút hồ sơ mục tiêu ${division} kỳ ${periodText(saved)}`))}
              >
                Xác nhận rút
              </Btn>
            </>
          }
        >
          <p className="mb-3">Rút hồ sơ mục tiêu {division} kỳ {periodText(saved)} khỏi hàng chờ duyệt? Sau khi rút, hồ sơ giữ nguyên phiên bản và sửa tiếp được.</p>
          <label className="block text-[12px] font-semibold mb-1">
            Lý do rút <span className="text-rose-600">*</span>
          </label>
          <textarea value={reason} onChange={(e) => setReason(e.target.value)} rows={3} placeholder="Nhập lý do rút hồ sơ…" className={`${erp.inputFull} h-auto py-1.5`} />
        </Dialog>
      )}
      {dlg === 'delete' && found && (
        <Dialog
          title="Xoá kế hoạch"
          onClose={() => setDlg(null)}
          footer={
            <>
              <Btn onClick={() => setDlg(null)}>Huỷ</Btn>
              <Btn variant="danger" icon={Trash2} onClick={doRemove}>
                Xoá
              </Btn>
            </>
          }
        >
          Xoá kế hoạch {division} kỳ {periodText(found)}? Kế hoạch chưa từng gửi duyệt sẽ bị xoá hẳn, không khôi phục được.
        </Dialog>
      )}
      {dlg === 'import' && (
        <Dialog
          title="Import dữ liệu đăng ký mục tiêu"
          width={560}
          onClose={() => setDlg(null)}
          footer={
            <>
              <Btn onClick={() => setDlg(null)}>Đóng</Btn>
              <Btn variant="primary" icon={Upload} disabled={!file} onClick={runImport}>
                Import
              </Btn>
            </>
          }
        >
          <p className="font-semibold text-[#1e3a5f] mb-1">1. Tải file mẫu</p>
          <p className="text-[12px] text-slate-600 mb-2">
            Bắt buộc: Khách hàng, Tên dự án, Ra thầu, Ký HĐ, Giá trị, % LN gộp và Cơ sở đăng ký. Khách hàng: nhập Mã khách hàng hoặc "Mã - Tên" như danh sách trên màn. Ký HĐ: tháng MM/YYYY — kỳ kế hoạch tự giãn theo năm Ký HĐ. Ra thầu: tháng MM/YYYY, không sau tháng Ký HĐ. % LN gộp: số nguyên (có thể bằng 0, âm hoặc lớn hơn 100).
          </p>
          <Btn icon={Upload}>Tải file mẫu</Btn>
          <p className="font-semibold text-[#1e3a5f] mt-4 mb-1">2. Tải file lên</p>
          <input type="file" accept=".xlsx,.xls" onChange={(e) => (setFile(e.target.files?.[0] || null), setFileErr(''))} className="text-[12px]" />
          {fileErr && <p className="mt-1 text-[11.5px] text-rose-600 font-semibold">{fileErr}</p>}
          <p className="mt-3 text-[11.5px] text-slate-500">
            Dữ liệu import chỉ được thêm vào bảng (như "Thêm dòng"), chỉ lưu khi bấm Lưu nháp hoặc Gửi duyệt. Có 1 dòng lỗi thì không import dòng nào. (Bản thử: không đọc file thật, thêm 2 dòng mẫu.)
          </p>
        </Dialog>
      )}
    </>
  );
};

// ==========================================================================
// Xem theo khoảng thời gian (khối "Tất cả" của code thật + lọc Từ tháng – Đến tháng theo Ký HĐ) — chỉ xem, không sửa
// ==========================================================================
/** Hồ sơ hiện ở chế độ xem tổng hợp: mọi trạng thái trừ Bản nháp; bản đã duyệt đang điều chỉnh (Nháp) tính theo phiên bản đã duyệt như "Đã duyệt". */
type ViewOf = { status: TargetStatus; version: number; rows: TargetRow[]; period: Period };
const asCompanyView = (p: TargetPlan): ViewOf | null =>
  p.status === 'Bản nháp'
    ? p.effectiveRows
      ? { status: 'Đã duyệt', version: p.effectiveVersion || p.version, rows: p.effectiveRows, period: { from: p.effectiveFrom || p.from, to: p.effectiveTo || p.to } }
      : null
    : { status: p.status, version: p.version, rows: p.rows, period: p };

/** Hồ sơ như người chỉ xem thấy (D-17, D2): Bản nháp có bản hiệu lực ⇒ phiên bản đã duyệt; Nháp chưa gửi lần nào ⇒ không có. */
const viewerPlan = (p: TargetPlan): TargetPlan | null => {
  if (p.status !== 'Bản nháp') return p;
  if (!p.effectiveRows) return null;
  const v = p.effectiveVersion || p.version;
  return { ...p, from: p.effectiveFrom || p.from, to: p.effectiveTo || p.to, status: 'Đã duyệt', version: v, rows: p.effectiveRows, history: p.history.filter((h) => h.version <= v) };
};

/** Ngưỡng cảnh báo của khối "Cần chú ý" (D-56, BA chọn). */
const DIV_SHARE_MAX = 0.4;
const CUS_SHARE_MAX = 0.25;
const MARGIN_MIN = 0.15;

/** Khối "Cần chú ý" của màn tổng hợp CFO / BOD (D-56): khối thiếu mục tiêu, tập trung, biên LN gộp thấp. */
const Attention: React.FC<{
  rows: TargetRow[];
  divOf: (row: TargetRow) => string;
  allDiv: boolean;
  missing: string[];
  noteOf: (division: string) => React.ReactNode;
  onlyLow: boolean;
  setOnlyLow: (v: boolean) => void;
}> = ({ rows, divOf, allDiv, missing, noteOf, onlyLow, setOnlyLow }) => {
  const t = totals(rows);
  const share = (v: number) => (t.value ? v / t.value : 0);
  const byDiv = groupBy(rows, divOf);
  const items: { red: boolean; text: React.ReactNode; key: string }[] = [];
  if (missing.length)
    items.push({
      key: 'missing',
      red: true,
      text: (
        <>
          <b>{missing.length} khối</b> chưa có mục tiêu tính vào tổng:{' '}
          {missing.map((d, i) => (
            <span key={d}>
              {i ? ', ' : ''}
              <b>{d}</b> ({noteOf(d)})
            </span>
          ))}
        </>
      ),
    });
  if (allDiv)
    byDiv
      .filter((c) => share(c.value) > DIV_SHARE_MAX)
      .forEach((c) => items.push({ key: `d-${c.label}`, red: false, text: <>Khối <b>{c.label}</b> chiếm <b>{pct(share(c.value))}</b> tổng giá trị — phụ thuộc lớn vào một khối (ngưỡng {DIV_SHARE_MAX * 100}%).</> }));
  groupBy(rows, (x) => x.customer)
    .filter((c) => share(c.value) > CUS_SHARE_MAX)
    .forEach((c) => items.push({ key: `c-${c.label}`, red: false, text: <>Khách hàng <b>{c.label}</b> chiếm <b>{pct(share(c.value))}</b> tổng giá trị (ngưỡng {CUS_SHARE_MAX * 100}%).</> }));
  if (allDiv)
    byDiv
      .filter((c) => c.value && c.grossProfit / c.value < MARGIN_MIN)
      .forEach((c) =>
        items.push({
          key: `m-${c.label}`,
          red: c.grossProfit < 0,
          text: c.grossProfit < 0 ? <>Khối <b>{c.label}</b> lỗ gộp: LN gộp <b className="text-rose-700">{fmt(c.grossProfit)}</b> ({pct(c.grossProfit / c.value)}).</> : <>Khối <b>{c.label}</b> có % LN gộp <b>{pct(c.grossProfit / c.value)}</b>, dưới ngưỡng {MARGIN_MIN * 100}%.</>,
        }),
      );
  const low = rows.filter((x) => x.value && x.grossProfit / x.value < MARGIN_MIN);
  const loss = low.filter((x) => x.grossProfit < 0).length;
  if (low.length)
    items.push({
      key: 'low',
      red: loss > 0,
      text: (
        <>
          <b>{low.length} dự án</b> có % LN gộp dưới {MARGIN_MIN * 100}%{loss ? <> (<b className="text-rose-700">{loss} dự án lỗ</b>)</> : ''}.{' '}
          <button type="button" onClick={() => setOnlyLow(!onlyLow)} className="font-semibold text-[#1d4ed8] underline cursor-pointer" data-testid="low-filter">
            {onlyLow ? 'Bỏ lọc danh sách dự án' : 'Lọc danh sách dự án'}
          </button>
        </>
      ),
    });
  return (
    <Panel title={`Cần chú ý (${items.length})`} icon={AlertCircle} footer={`Ngưỡng: một khối > ${DIV_SHARE_MAX * 100}% hoặc một khách hàng > ${CUS_SHARE_MAX * 100}% tổng giá trị; % LN gộp < ${MARGIN_MIN * 100}%. Tính trên các dòng đang cộng vào tổng.`}>
      {items.length ? (
        <ul className="space-y-1.5 text-[12.5px] text-slate-700" data-testid="attention">
          {items.map((x) => (
            <li key={x.key} className="flex items-start gap-2">
              <span className={`mt-[7px] w-1.5 h-1.5 rounded-full shrink-0 ${x.red ? 'bg-rose-500' : 'bg-amber-500'}`} />
              <span>{x.text}</span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-[12.5px] text-slate-500" data-testid="attention">
          Không có điểm nào vượt ngưỡng.
        </p>
      )}
    </Panel>
  );
};

/** Tổng hợp theo khoảng tháng Ký HĐ: chế độ xem của GĐK và màn Tổng hợp mục tiêu của CFO / BOD (không có bảng hồ sơ — D-53). */
const AggregateView: React.FC<{ plans: TargetPlan[]; role: Role; division: string; from: string; to: string; statusFilter: 'ALL' | TargetStatus }> = ({ plans, role, division, from, to, statusFilter }) => {
  const [note, setNote] = useState(false);
  const allDiv = division === ALL_DIV;
  const divs = allDiv ? DIVISIONS : [division];
  const invalid = rangeError(from, to);
  const filtered = !!(from || to);
  const items = invalid
    ? []
    : plans
        .filter((p) => divs.includes(p.division))
        // HOD/GĐK: khối của mình, mọi trạng thái kể cả Bản nháp (nội dung đang lưu). CFO/BOD: dữ liệu mới nhất của từng hồ sơ, không có Nháp.
        .map((p) => ({ p, v: role === 'GĐK' ? ({ status: p.status, version: p.version, rows: p.rows, period: p } as ViewOf) : asCompanyView(p) }))
        .filter((x): x is { p: TargetPlan; v: ViewOf } => !!x.v)
        .filter((x) => statusFilter === 'ALL' || x.v.status === statusFilter)
        .map((x) => ({ ...x, inRange: rowsInRange(x.v.rows, from, to) }))
        .filter((x) => !filtered || x.inRange.length > 0);
  // D-54, D-58: Trạng thái "Tất cả" (mọi vai trò) ⇒ tổng chỉ cộng Đã duyệt + đang chờ duyệt; Bản nháp, Từ chối, Đã rút không tính.
  // Hồ sơ đang Nháp có bản đã duyệt ⇒ tính bản đã duyệt (BR-027).
  const reviewer = role !== 'GĐK';
  const countAll = statusFilter === 'ALL';
  const counted = countAll
    ? invalid
      ? []
      : plans
          .filter((p) => divs.includes(p.division))
          .map((p) => ({ p, v: asCompanyView(p) }))
          .filter((x): x is { p: TargetPlan; v: ViewOf } => !!x.v && (x.v.status === 'Đã duyệt' || isPending(x.v.status)))
          .map((x) => ({ ...x, inRange: rowsInRange(x.v.rows, from, to) }))
          .filter((x) => !filtered || x.inRange.length > 0)
    : items;
  const pendingIds = new Set(counted.filter((x) => isPending(x.v.status)).flatMap((x) => x.inRange.map((r) => r.id)));
  const srcOf = new Map<string, string>([...items, ...counted].flatMap((x) => x.inRange.map((row) => [row.id, `${x.p.division} · ${periodText(x.v.period)}`] as [string, string])));
  const divOf = new Map<string, string>([...items, ...counted].flatMap((x) => x.inRange.map((row) => [row.id, x.p.division] as [string, string])));
  const rows = counted.flatMap((x) => x.inRange).sort((a, b) => (srcOf.get(a.id) || '').localeCompare(srcOf.get(b.id) || '') || a.signMonth.localeCompare(b.signMonth));
  const notCounted = items.filter((x) => !counted.some((c) => c.p.id === x.p.id));
  // Thẻ trạng thái: hồ sơ được tính đếm theo trạng thái được tính (Nháp có bản đã duyệt ⇒ Đã duyệt).
  const statusPool = countAll ? [...counted, ...notCounted].map((x) => x.v.status) : items.map((x) => x.v.status);
  const scopeText = allDiv ? `Cả công ty (${DIVISIONS.length} khối)` : `Khối ${division}`;
  const byStatus = ((role === 'GĐK' ? ['Bản nháp', 'Chờ CFO duyệt', 'Chờ BOD duyệt', 'Đã duyệt', 'Từ chối', 'Đã rút'] : ['Chờ CFO duyệt', 'Chờ BOD duyệt', 'Đã duyệt', 'Từ chối', 'Đã rút']) as TargetStatus[]).map((st) => [st, statusPool.filter((x) => x === st).length] as const).filter(([, n]) => n);
  const label = allDiv ? 'công ty' : 'khối';
  const excluded = notCounted.length;
  // D-55: khối không có hồ sơ tính vào tổng vẫn hiện, ghi rõ lý do.
  const divisionNote = (d: string) => {
    const st = [...new Set(counted.filter((x) => x.p.division === d).map((x) => x.v.status))];
    if (st.length) return st.map((x, i) => <span key={x} className={x === 'Đã duyệt' ? 'text-emerald-700' : 'text-amber-700'}>{i ? ' · ' : ''}{x}</span>);
    const out = [...new Set(items.filter((x) => x.p.division === d).map((x) => x.v.status))];
    return <span className="text-rose-600">{out.length ? `${out.join(' · ')} — không tính` : 'Chưa có mục tiêu'}</span>;
  };
  const [onlyLow, setOnlyLow] = useState(false);
  const isLow = (r: TargetRow) => !!r.value && r.grossProfit / r.value < MARGIN_MIN;
  const listRows = onlyLow ? rows.filter(isLow) : rows;

  return (
    <>
      {/* Thẻ phạm vi gọn một hàng; ghi chú cách tính mở bằng nút "Cách tính" (D-52). */}
      <InfoCard className="!py-2.5">
        <div className="flex flex-wrap items-center gap-x-6 gap-y-2 text-[12.5px]">
          {[
            ['Phạm vi', scopeText],
            ['Ký HĐ', rangeText(from, to)],
            ['Hồ sơ', `${counted.length} hồ sơ · ${rows.length} dự án${excluded ? ` (${excluded} hồ sơ không tính)` : ''}`],
          ].map(([k, v]) => (
            <span key={k} className="whitespace-nowrap">
              <span className="text-slate-500">{k}: </span>
              <b className="text-slate-800">{v}</b>
            </span>
          ))}
          <span className="flex flex-wrap items-center gap-1">
            {byStatus.length ? (
              byStatus.map(([st, n]) => (
                <Tag key={st} cls={STATUS_CLS[st]}>
                  {st}: {n}
                  {countAll && (st === 'Từ chối' || st === 'Đã rút' || st === 'Bản nháp') ? ' · không tính' : ''}
                </Tag>
              ))
            ) : (
              <span className="text-slate-400">—</span>
            )}
          </span>
          <button type="button" onClick={() => setNote(!note)} className="ml-auto inline-flex items-center gap-1 text-[12px] font-semibold text-sky-700 hover:text-sky-900 cursor-pointer" aria-expanded={note}>
            <Flag size={13} /> {note ? 'Ẩn cách tính' : 'Cách tính'}
          </button>
        </div>
        {note && (
          <p className="mt-2 px-3 py-2 rounded-[8px] bg-sky-50 border border-sky-200 text-[12px] text-sky-800">
            {role === 'GĐK' ? 'Bạn xem được các khối của mình. ' : 'Chỉ CFO và BOD xem được cả công ty. Mỗi hồ sơ (Khối · Kỳ) chỉ hiện dữ liệu mới nhất của nó, không có Bản nháp: hồ sơ chưa gửi duyệt lần nào không hiện; hồ sơ đã duyệt đang sửa dở hiện phiên bản đã duyệt. '}{countAll ? 'Tổng chỉ cộng hồ sơ Đã duyệt và đang chờ duyệt (ô chỉ số tách hai phần); Bản nháp, Từ chối, Đã rút không tính — hồ sơ đang sửa dở có bản đã duyệt thì tính bản đã duyệt; chọn đúng trạng thái ở ô Trạng thái để xem riêng. ' : ''}Mỗi kế hoạch (Khối · Kỳ) giữ trạng thái và phiên bản riêng; các kỳ của cùng 1 khối có thể chồng nhau. Tổng chỉ gồm các dòng có tháng Ký HĐ trong khoảng đã chọn (có thể xuyên nhiều năm) — không phải mục tiêu chính thức của năm; tháng Ra thầu không dùng để lọc.
          </p>
        )}
        {invalid && <p className="mt-2 text-[12px] text-rose-600 font-semibold">{invalid}</p>}
      </InfoCard>

      {reviewer && !invalid && <Attention rows={rows} divOf={(x) => divOf.get(x.id) || '—'} allDiv={allDiv} missing={countAll && allDiv ? DIVISIONS.filter((d) => !counted.some((x) => x.p.division === d)) : []} noteOf={divisionNote} onlyLow={onlyLow} setOnlyLow={setOnlyLow} />}

      <PlanSummary
        rows={rows}
        divisionOf={allDiv ? (x) => divOf.get(x.id) || '—' : undefined}
        title={`Tổng mục tiêu ${label} trong kỳ`}
        totalLabel="TỔNG TRONG KỲ"
        pendingOf={countAll ? (x) => pendingIds.has(x.id) : undefined}
        allDivisions={countAll && allDiv ? DIVISIONS : undefined}
        divisionNote={countAll && allDiv ? divisionNote : undefined}
      />

      <Panel
        title={onlyLow ? `Danh sách dự án đăng ký trong kỳ — chỉ dự án % LN gộp < ${MARGIN_MIN * 100}% (${listRows.length})` : 'Danh sách dự án đăng ký trong kỳ'}
        icon={PenLine}
        noPad
        actions={
          onlyLow ? (
            <Btn className="h-7" onClick={() => setOnlyLow(false)}>
              Bỏ lọc
            </Btn>
          ) : undefined
        }
        footer={role === 'GĐK' ? 'Chế độ xem — chỉ xem. Chuyển sang “Lập kế hoạch theo kỳ” để lập / sửa.' : 'Chỉ xem. Bấm “Chờ tôi duyệt” để mở danh sách hồ sơ, xem chi tiết và phê duyệt.'}
      >
        <RowsTable rows={listRows} sourceOf={(x) => srcOf.get(x.id) || ''} totalLabel="TỔNG TRONG KỲ" emptyText={invalid ? 'Khoảng thời gian không hợp lệ.' : 'Không có mục tiêu nào trong khoảng đã chọn.'} />
      </Panel>
    </>
  );
};

// ==========================================================================
// Tab Tổng hợp mục tiêu (CFO / BOD) — CR-20261221-001 (D-46…D-53)
//   Màn tổng hợp ─[Chờ tôi duyệt (n)]→ Màn Hồ sơ mục tiêu ─[bấm dòng]→ Chi tiết hồ sơ (Phê duyệt / Từ chối)
// ==========================================================================
const lastUpdate = (p: TargetPlan) => (p.history.length ? p.history[p.history.length - 1].at : '');

/** Bộ lọc của màn Hồ sơ mục tiêu — giữ ở ReviewerTab để quay lại từ chi tiết không mất. */
type ListFilter = { scope: 'mine' | 'all'; division: string; from: string; to: string };

/** Màn riêng "Hồ sơ mục tiêu" (D-53): mở từ nút Chờ tôi duyệt; mặc định chỉ hồ sơ đến lượt người xem, chuyển được sang mọi hồ sơ. */
const PlanListView: React.FC<{ plans: TargetPlan[]; role: Role; filter: ListFilter; setFilter: (f: ListFilter) => void; onOpen: (planId: string) => void; onBack: () => void }> = ({
  plans,
  role,
  filter,
  setFilter,
  onOpen,
  onBack,
}) => {
  const { scope, division, from, to } = filter;
  const divs = division === ALL_DIV ? DIVISIONS : [division];
  const invalid = rangeError(from, to);
  const filtered = !!(from || to);
  // Hồ sơ người xem thấy (BR-027): không Bản nháp; Nháp có bản hiệu lực ⇒ bản hiệu lực.
  const visible = plans.map((p) => ({ p, v: asCompanyView(p) })).filter((x): x is { p: TargetPlan; v: ViewOf } => !!x.v);
  const mineAll = visible.filter((x) => canDecide(x.v.status, role));
  const list = (invalid ? [] : scope === 'mine' ? mineAll : visible)
    .filter((x) => divs.includes(x.p.division))
    .map((x) => ({ ...x, inRange: rowsInRange(x.v.rows, from, to) }))
    .filter((x) => !filtered || x.inRange.length > 0)
    // BR-057: đến lượt người xem trước, rồi cập nhật gần nhất trước.
    .sort((a, b) => +canDecide(b.v.status, role) - +canDecide(a.v.status, role) || lastUpdate(b.p).localeCompare(lastUpdate(a.p)));
  const hiddenWaiting = mineAll.length - list.filter((x) => canDecide(x.v.status, role)).length;

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3 sticky top-0 z-20 bg-white border border-sky-100 rounded-[12px] shadow-sm px-3 py-2">
        <span className="flex items-center gap-3">
          <Btn icon={ArrowLeft} className="h-8" onClick={onBack} data-testid="list-back">
            Quay lại tổng hợp
          </Btn>
          <h2 className="text-[14px] font-bold text-[#1e3a5f]">Hồ sơ mục tiêu</h2>
        </span>
        <Segmented
          options={[
            { key: 'mine' as const, label: `Chờ tôi duyệt (${mineAll.length})` },
            { key: 'all' as const, label: `Tất cả hồ sơ (${visible.length})` },
          ]}
          value={scope}
          onChange={(k) => setFilter({ ...filter, scope: k })}
        />
      </div>
      <div className={TOOLBAR}>
        <label className="flex items-center gap-1.5 text-[12px] text-slate-600">
          Khối
          <select value={division} onChange={(e) => setFilter({ ...filter, division: e.target.value })} className={`${erp.input} w-40`}>
            <option value={ALL_DIV}>Tất cả (cả công ty)</option>
            {DIVISIONS.map((d) => (
              <option key={d}>{d}</option>
            ))}
          </select>
        </label>
        <RangeFilter from={from} to={to} onChange={(f, t) => setFilter({ ...filter, from: f, to: t })} />
      </div>
      <Panel
        title={`${scope === 'mine' ? 'Hồ sơ chờ tôi duyệt' : 'Tất cả hồ sơ'} (${list.length})`}
        icon={ClipboardCheck}
        noPad
        footer={
          <span>
            Bấm vào một hồ sơ để xem đầy đủ và phê duyệt nếu đến lượt bạn. ĐVT: VNĐ.
            {filtered && ` Số dự án và giá trị chỉ tính các dòng có Ký HĐ trong ${rangeText(from, to)}; mở hồ sơ để xem đầy đủ.`}
            {hiddenWaiting > 0 && <b className="text-rose-600"> Có {hiddenWaiting} hồ sơ chờ bạn duyệt nằm ngoài bộ lọc — chọn Khối “Tất cả” và Thời gian ký HĐ “Tất cả” để xem.</b>}
          </span>
        }
      >
        <table className={erp.table}>
          <thead>
            <tr>
              {['Khối', 'Kỳ kế hoạch', 'Người lập', 'Trạng thái hồ sơ', filtered ? 'Số dự án trong kỳ' : 'Số dự án', filtered ? 'Giá trị mục tiêu trong kỳ' : 'Tổng giá trị mục tiêu', '% LN gộp', 'LN gộp', 'Cập nhật', ''].map((h, i) => (
                <th key={i} className={`${erp.th} text-center border-t-0 first:border-l-0 last:border-r-0`}>
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {list.length === 0 && (
              <tr>
                <td colSpan={10} className={`${erp.td} text-center text-slate-500 border-l-0 border-r-0 py-6`}>
                  {invalid ? 'Khoảng thời gian không hợp lệ.' : scope === 'mine' ? 'Không có hồ sơ nào chờ bạn duyệt.' : 'Không có hồ sơ nào khớp bộ lọc.'}
                </td>
              </tr>
            )}
            <PagedRows
              rows={list}
              render={(x: (typeof list)[number]) => {
                const t = totals(x.inRange);
                const at = lastUpdate(x.p);
                const mine = canDecide(x.v.status, role);
                return (
                  <tr key={x.p.id} className={`${erp.tr} cursor-pointer ${mine && scope === 'all' ? 'bg-amber-50/60' : ''}`} onClick={() => onOpen(x.p.id)} data-testid="plan-row">
                    <td className={`${erp.td} font-semibold border-l-0`}>{x.p.division}</td>
                    <td className={`${erp.td} text-center whitespace-nowrap`}>{periodText(x.v.period)}</td>
                    <td className={erp.td}>{x.p.author}</td>
                    <td className={erp.td}>
                      <Tag cls={STATUS_CLS[x.v.status]}>{`${x.v.status} — Phiên bản ${String(x.v.version).padStart(2, '0')}`}</Tag>
                    </td>
                    <td className={`${erp.td} text-center`}>{x.inRange.length}</td>
                    <td className={`${erp.td} ${erp.num}`}>{fmt(t.value)}</td>
                    <td className={`${erp.td} ${erp.num}`}>{t.value ? pct(t.rate) : '—'}</td>
                    <td className={`${erp.td} ${erp.num}`}>{fmt(t.grossProfit)}</td>
                    <td className={`${erp.td} whitespace-nowrap`}>{at ? dt(at) : '—'}</td>
                    <td className={`${erp.td} text-center border-r-0`}>
                      <span className={`underline font-bold ${mine ? 'text-rose-600' : 'text-[#1d4ed8]'}`}>{mine ? 'Duyệt' : 'Xem'}</span>
                    </td>
                  </tr>
                );
              }}
            />
          </tbody>
        </table>
      </Panel>
    </>
  );
};

const ReviewerTab: React.FC<{ flash: Flash; role: Role }> = ({ flash, role }) => {
  const { plans } = useBizTargets();
  const fy = fiscalRange(currentFiscalYear(new Date()));
  // Màn tổng hợp
  const [division, setDivision] = useState(ALL_DIV);
  const [from, setFrom] = useState(fy.from);
  const [to, setTo] = useState(fy.to);
  const [statusFilter, setStatusFilter] = useState<'ALL' | TargetStatus>('ALL');
  // Màn Hồ sơ mục tiêu + chi tiết (D-53). Mặc định không lọc thời gian (D4).
  const [view, setView] = useState<'sum' | 'list'>('sum');
  const [listFilter, setListFilter] = useState<ListFilter>({ scope: 'mine', division: ALL_DIV, from: '', to: '' });
  const [openId, setOpenId] = useState<string | null>(null);
  const waiting = plans.filter((p) => canDecide(p.status, role)).length;

  const found = plans.find((x) => x.id === openId);
  const opened = found && viewerPlan(found);
  if (opened) return <PlanDetail p={opened} role={role} flash={flash} onBack={() => setOpenId(null)} />;
  if (view === 'list') return <PlanListView plans={plans} role={role} filter={listFilter} setFilter={setListFilter} onOpen={setOpenId} onBack={() => setView('sum')} />;

  return (
    <>
      <div className={TOOLBAR}>
        <button
          type="button"
          onClick={() => (setListFilter({ scope: 'mine', division: ALL_DIV, from: '', to: '' }), setView('list'))}
          title="Mở danh sách hồ sơ đến lượt bạn duyệt"
          className={`shrink-0 flex items-center gap-1.5 h-8 px-3.5 rounded-full border text-[12.5px] font-semibold cursor-pointer ${
            waiting ? 'border-amber-400 bg-amber-50 text-amber-800 hover:bg-amber-100' : 'border-sky-200 bg-white text-slate-600 hover:bg-sky-50'
          }`}
          data-testid="mine-filter"
        >
          <ClipboardCheck size={14} /> Chờ tôi duyệt ({waiting})
          <ChevronRight size={14} className="-mr-1" />
        </button>
        <label className="flex items-center gap-1.5 text-[12px] text-slate-600">
          Khối
          <select value={division} onChange={(e) => setDivision(e.target.value)} className={`${erp.input} w-40`}>
            <option value={ALL_DIV}>Tất cả (cả công ty)</option>
            {DIVISIONS.map((d) => (
              <option key={d}>{d}</option>
            ))}
          </select>
        </label>
        <RangeFilter from={from} to={to} onChange={(f, t) => (setFrom(f), setTo(t))} />
        <label className="flex items-center gap-1.5 text-[12px] text-slate-600">
          Trạng thái
          <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value as 'ALL' | TargetStatus)} className={`${erp.input} w-36`}>
            <option value="ALL">Tất cả</option>
            {(['Chờ CFO duyệt', 'Chờ BOD duyệt', 'Đã duyệt', 'Từ chối', 'Đã rút'] as TargetStatus[]).map((st) => (
              <option key={st}>{st}</option>
            ))}
          </select>
        </label>
      </div>
      <AggregateView plans={plans} role={role} division={division} from={from} to={to} statusFilter={statusFilter} />
    </>
  );
};

/** Chi tiết 1 hồ sơ (chỉ đọc, đủ mọi dòng — không cắt theo bộ lọc) + Phê duyệt / Từ chối khi đến lượt người xem (D-49). */
const PlanDetail: React.FC<{ p: TargetPlan; role: Role; flash: Flash; onBack: () => void }> = ({ p, role, flash, onBack }) => {
  const decidable = canDecide(p.status, role);
  const stateNote = () => {
    if (p.status === 'Đã rút') return p.withdrawReason ? ` — lý do rút: “${p.withdrawReason}”` : '';
    if (!p.bodNote) return '';
    // Đang chờ duyệt: ý kiến cũ còn lưu — chỉ hiện khi BOD vừa trả về CFO.
    if (isPending(p.status) && !(p.status === 'Chờ CFO duyệt' && p.returnedByBod)) return '';
    return ` — ý kiến ${p.decisionBy === 'CFO' ? 'CFO' : 'BOD'}: “${p.bodNote}”`;
  };

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3 sticky top-0 z-20 bg-white border border-slate-300 rounded-[4px] px-3 py-2">
        <span className="flex items-center gap-3">
          <Btn icon={ArrowLeft} className="h-8" onClick={onBack}>
            Quay lại danh sách
          </Btn>
          <h2 className="text-[14px] font-bold text-[#1e3a5f]">
            {p.division} · {periodText(p)}
          </h2>
        </span>
        {decidable && (
          <span className="flex items-center gap-2">
            <DecisionButtons plan={p} role={role} flash={flash} />
          </span>
        )}
      </div>
      <InfoCard>
        <PlanHeader p={p} reviewer />
      </InfoCard>
      <PlanSummary rows={p.rows} divisionOf={() => p.division} defaultBy="customer" />
      <YearSplit rows={p.rows} period={p} />
      <Panel title="Đăng ký mục tiêu theo khách hàng / dự án" icon={PenLine} noPad>
        <RowsTable rows={p.rows} period={p} />
      </Panel>
      {!decidable && (
        <Panel title="Trạng thái phê duyệt" icon={ClipboardCheck}>
          <p className="text-[12.5px] text-slate-600">
            Hồ sơ đang ở trạng thái <b>{p.status}</b>
            {stateNote()}.
          </p>
        </Panel>
      )}
      <HistoryPanel p={p} />
    </>
  );
};

// ==========================================================================
// Trang
// ==========================================================================
export const BizTargetPage: React.FC = () => {
  // Bản thử nghiệm (chưa có đăng nhập / phân quyền thật): chọn vai trò để thử luồng GĐK → CFO → BOD.
  const [role, setRole] = useState<Role>('GĐK');
  const [toast, setToast] = useState<{ msg: string; kind: 'ok' | 'error' } | null>(null);
  const flash: Flash = (msg, kind = 'ok') => {
    setToast({ msg, kind });
    setTimeout(() => setToast(null), 2600);
  };
  // D-46: GĐK ⇒ tab lập; CFO / BOD ⇒ một tab Tổng hợp mục tiêu (bỏ tab Phê duyệt riêng).
  const reviewer = role !== 'GĐK';
  return (
    <div className="min-h-[calc(100vh-48px)] p-2 sm:p-4 space-y-2 sm:space-y-3 text-[13px] text-slate-800 font-sans" style={{ background: 'linear-gradient(135deg,#eaf3ff 0%,#f6f3ff 50%,#ecfdf5 100%)' }}>
      {toast && (
        <div className={`fixed top-5 right-5 z-[120] text-white px-4 py-2.5 rounded-[4px] shadow-lg flex items-center gap-2 text-[12px] font-semibold max-w-md ${toast.kind === 'error' ? 'bg-rose-700' : 'bg-[#1e3a5f]'}`}>
          {toast.kind === 'error' ? <AlertCircle size={14} className="shrink-0" /> : <CheckCircle2 size={14} className="text-emerald-300 shrink-0" />} {toast.msg}
        </div>
      )}
      {/* Công tắc vai trò (chỉ prototype) nằm trên thanh tiêu đề; mỗi vai trò 1 tab ⇒ không vẽ thanh tab (hệ thống thật: chỉ hiện khi có ≥ 2 tab — BR-056). */}
      <ErpTitleBar
        crumbs={CRUMBS}
        title={
          <span className="flex items-baseline gap-2">
            Mục tiêu kinh doanh
            <span className="text-[12px] font-semibold text-slate-500">· {reviewer ? 'Tổng hợp mục tiêu' : 'GĐK lập mục tiêu'}</span>
          </span>
        }
        actions={
          <span className="flex items-center gap-2 text-[12px] text-slate-500">
            Vai trò thử nghiệm
            <Segmented
              options={[
                { key: 'GĐK', label: 'GĐK (lập)' },
                { key: 'CFO', label: 'CFO (duyệt bước 1)' },
                { key: 'BOD', label: 'BOD (duyệt bước 2)' },
              ]}
              value={role}
              onChange={setRole}
            />
          </span>
        }
      />
      {reviewer ? <ReviewerTab key={role} flash={flash} role={role} /> : <GdkTab flash={flash} role={role} />}
    </div>
  );
};
