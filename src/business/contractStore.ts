/**
 * Quản lý hợp đồng (Quản trị dự án & Tài chính) — tổng hợp hợp đồng ĐÃ KÝ của các dự án kinh doanh.
 *  - Thông tin hợp đồng lấy từ Phương án kinh doanh (PAKD) của dự án: Số HĐ · Ngày ký trên HĐ · Ngày ký thực tế · Giá trị HĐ ·
 *    Thời gian thực hiện · Phạm vi công việc · Mốc nghiệm thu / thanh toán; thiếu thì lấy khung "Hợp đồng" của dự án.
 *  - Sửa thông tin hợp đồng (số, ngày ký, giá trị, thời hạn, phụ lục, file) ⇒ ghi vào dự án và tự đồng bộ xuống PAKD (saveContract).
 *  - Mốc nghiệm thu / thanh toán: kế hoạch theo PAKD (đổi kế hoạch = điều chỉnh PAKD, đi lại luồng duyệt); màn này theo dõi thực hiện
 *    từng mốc: ngày gửi hồ sơ, ngày nghiệm thu thực tế, ghi chú (lưu riêng ở store này).
 *  - Dự án chưa nhập mốc trên PAKD ⇒ dùng mốc mẫu (giả lập) chia theo thời hạn hợp đồng, ghi rõ "Mốc mẫu".
 *  - Đã thu: đối chiếu Công nợ phải thu theo mã dự án.
 */
import { useSyncExternalStore } from 'react';
import type { BizAddendum, BizAttachment, BizProject } from './BusinessProjectContext';
import type { PakdMilestone } from './pakd';
import type { JvShare } from './jvPartnerStore';
import type { ExtContract, ExtKind } from './externalContractStore';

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
/** Ngày cuối tháng của YYYY-MM. */
export const monthEnd = (m: string) => addDays(`${addDays(`${m}-01`, 32).slice(0, 7)}-01`, -1);
export const dmy = (d: string) => (d ? d.slice(0, 10).split('-').reverse().join('/') : '');
export const my = (m: string) => (m ? `${m.slice(5, 7)}/${m.slice(0, 4)}` : '');

// ==========================================================================
// Hợp đồng (dẫn xuất từ dự án + PAKD)
// ==========================================================================
export interface ContractRow {
  p: BizProject;
  number: string;
  /** Ngày ký trên HĐ. */
  signDate: string;
  /** Ngày ký thực tế. */
  actualSignDate: string;
  value: number;
  from: string;
  to: string;
  scope: string;
  milestones: PakdMilestone[];
  /** Nguồn mốc: PAKD đã nhập / mốc mẫu giả lập. */
  msSource: 'PAKD' | 'Mẫu';
  addenda: BizAddendum[];
  files: BizAttachment[];
  /** Hợp đồng liên doanh + các đơn vị liên doanh (% giá trị HĐ). */
  jointVenture: boolean;
  jvShares: JvShare[];
  /** Nguồn thông tin HĐ: PAKD / khung Hợp đồng của dự án / hợp đồng ngoài dự án (thêm tại màn Quản lý hợp đồng). */
  source: 'PAKD' | 'Dự án' | 'Ngoài dự án';
  /** Hợp đồng ngoài dự án (khi source = 'Ngoài dự án'); p khi đó là bản giả lập để dùng chung bảng / mốc. */
  ext?: ExtContract;
  /** Bán ra (khách hàng) / Mua vào (nhà cung cấp). Hợp đồng dự án luôn là Bán ra. */
  kind: ExtKind;
  /** Đối tác: khách hàng / nhà cung cấp. */
  partner: string;
  /** Người phụ trách (hợp đồng dự án: AM đầu tiên). */
  owner: string;
  updatedAt?: string;
  updatedBy?: string;
}
/** Hợp đồng đã ký: PAKD ở tình trạng "Đã ký" hoặc dự án đã cập nhật ký hợp đồng. */
export const isSigned = (p: BizProject) => p.pakdForm?.contractState === 'Đã ký' || !!p.contract || p.contractSigned;

const hasMsData = (m: PakdMilestone) => !!m.name.trim() && (!!m.month || (m.percent || 0) > 0);

export const contractOf = (p: BizProject): ContractRow | null => {
  if (!isSigned(p)) return null;
  const f = p.pakdForm?.contractState === 'Đã ký' ? p.pakdForm : undefined;
  const c = p.contract;
  const from = c?.from || (f?.startMonth ? `${f.startMonth}-01` : '') || p.startDate;
  const to = c?.to || (f?.endMonth ? monthEnd(f.endMonth) : '') || p.endDate;
  const pakdMs = (f?.milestones || []).filter(hasMsData);
  const sample = pakdMs.length ? [] : sampleMilestones(p.id, from, to);
  return {
    p,
    number: f?.contractNo || c?.number || '',
    signDate: f?.contractDate || c?.signDate || '',
    actualSignDate: f?.actualSignDate || c?.signDate || '',
    value: f?.contractValue || c?.value || p.expectedRevenue || 0,
    from,
    to,
    scope: p.pakdForm?.scope || '',
    milestones: pakdMs.length ? pakdMs : sample,
    msSource: pakdMs.length ? 'PAKD' : 'Mẫu',
    addenda: c?.addenda || [],
    files: c?.files || [],
    jointVenture: !!c?.jointVenture,
    jvShares: c?.jointVenture ? c.jvShares || [] : [],
    source: f ? 'PAKD' : 'Dự án',
    kind: 'Bán ra',
    partner: p.customerName,
    owner: p.am[0] || p.businessPm || '',
    updatedAt: c?.updatedAt,
    updatedBy: c?.updatedBy,
  };
};

/** Hợp đồng ngoài dự án ⇒ dòng của danh sách hợp đồng. `p` là bản giả lập (không phải dự án thật): id = id hợp đồng, không có mã dự án. */
export const extRowOf = (e: ExtContract): ContractRow => {
  const p = {
    id: e.id,
    masterCode: '',
    name: e.title,
    customerName: e.partner,
    customerCode: '',
    division: e.division,
    salesDirector: '',
    am: [] as string[],
    businessPm: e.owner,
    productionPm: '',
    projectType: '',
    expectedRevenue: e.value,
    history: [],
  } as unknown as BizProject;
  return {
    p,
    number: e.number,
    signDate: e.signDate,
    actualSignDate: e.signDate,
    value: e.value,
    from: e.from,
    to: e.to,
    scope: e.note,
    milestones: e.milestones,
    msSource: 'PAKD',
    addenda: e.addenda,
    files: e.files,
    jointVenture: e.jointVenture,
    jvShares: e.jointVenture ? e.jvShares : [],
    source: 'Ngoài dự án',
    ext: e,
    kind: e.kind,
    partner: e.partner,
    owner: e.owner,
    updatedAt: e.updatedAt,
    updatedBy: e.updatedBy,
  };
};

// ---- Thời hạn hợp đồng ----
export type TermState = 'Chưa bắt đầu' | 'Đang hiệu lực' | 'Sắp hết hạn' | 'Hết hạn';
export const EXPIRE_SOON_DAYS = 30;
export const termOf = (c: Pick<ContractRow, 'from' | 'to'>, today = todayIso()): { state: TermState; daysLeft: number } => {
  const daysLeft = c.to ? daysBetween(today, c.to) : 0;
  if (c.from && today < c.from) return { state: 'Chưa bắt đầu', daysLeft };
  if (c.to && daysLeft < 0) return { state: 'Hết hạn', daysLeft };
  if (c.to && daysLeft <= EXPIRE_SOON_DAYS) return { state: 'Sắp hết hạn', daysLeft };
  return { state: 'Đang hiệu lực', daysLeft };
};

// ---- Mốc nghiệm thu / thanh toán ----
export interface MsTrack {
  /** Ngày gửi hồ sơ nghiệm thu thực tế. */
  sentDate: string;
  /** Ngày nghiệm thu thực tế (khách hàng ký biên bản). */
  acceptedDate: string;
  note: string;
  updatedBy: string;
  updatedAt: string;
}
export type MsState = 'Đã nghiệm thu' | 'Đã gửi hồ sơ' | 'Quá hạn' | 'Sắp đến hạn' | 'Chưa đến hạn' | 'Chưa có thời điểm';
export const MS_SOON_DAYS = 30;
export const msAmount = (c: Pick<ContractRow, 'value'>, m: PakdMilestone) => Math.round((c.value * (m.percent || 0)) / 100);
/** Số được thanh toán của mốc = giá trị mốc × tỷ lệ được thanh toán. */
export const msPayable = (c: Pick<ContractRow, 'value'>, m: PakdMilestone) => Math.round((msAmount(c, m) * (m.payRate ?? 100)) / 100);
/** Hạn của mốc = cuối tháng kế hoạch. */
export const msDue = (m: PakdMilestone) => (m.month ? monthEnd(m.month) : '');
export const msStateOf = (m: PakdMilestone, t: MsTrack | undefined, today = todayIso()): MsState => {
  if (t?.acceptedDate) return 'Đã nghiệm thu';
  if (t?.sentDate) return 'Đã gửi hồ sơ';
  if (!m.month) return 'Chưa có thời điểm';
  if (msDue(m) < today) return 'Quá hạn';
  if (daysBetween(today, `${m.month}-01`) <= MS_SOON_DAYS) return 'Sắp đến hạn';
  return 'Chưa đến hạn';
};
export const msKey = (projectId: string, msId: string) => `${projectId}:${msId}`;

// ==========================================================================
// Store: theo dõi mốc + mốc mẫu + nhật ký
// ==========================================================================
export interface CtLog {
  at: string;
  by: string;
  projectId: string;
  action: 'Cập nhật mốc' | 'Sửa hợp đồng';
  detail: string;
}
interface CtState {
  track: Record<string, MsTrack>;
  logs: CtLog[];
  seeded: boolean;
}
let S: CtState = { track: {}, logs: [], seeded: false };
const SUBS = new Set<() => void>();
const emit = () => SUBS.forEach((f) => f());
const set = (f: (s: CtState) => CtState) => {
  S = f(S);
  emit();
};
export const useContracts = () => useSyncExternalStore((cb) => (SUBS.add(cb), () => void SUBS.delete(cb)), () => S);
const nowIso = () => new Date().toISOString();

/** Mốc mẫu (giả lập) khi PAKD chưa nhập mốc: Tạm ứng 20% · Nghiệm thu GĐ1 30% · Nghiệm thu GĐ2 30% · Quyết toán 20%, rải theo thời hạn HĐ. */
function sampleMilestones(projectId: string, from: string, to: string): PakdMilestone[] {
  const a = from || todayIso();
  const b = to && to > a ? to : addDays(a, 180);
  const span = daysBetween(a, b);
  const at = (k: number) => addDays(a, Math.round(span * k)).slice(0, 7);
  const mk = (i: number, name: string, k: number, percent: number, condition: string): PakdMilestone => ({
    id: `ms-sample-${projectId}-${i}`,
    name,
    month: at(k),
    percent,
    payRate: 100,
    submitMonth: at(k),
    condition,
    waitDays: 30,
  });
  return [
    mk(1, 'Tạm ứng khi có hợp đồng', 0, 20, 'Bảo lãnh tạm ứng'),
    mk(2, 'Nghiệm thu giai đoạn 1', 0.4, 30, 'Biên bản nghiệm thu giai đoạn 1'),
    mk(3, 'Nghiệm thu giai đoạn 2', 0.8, 30, 'Biên bản nghiệm thu giai đoạn 2'),
    mk(4, 'Quyết toán, bảo hành', 1, 20, 'Biên bản nghiệm thu tổng thể, bảo lãnh bảo hành'),
  ];
}

/** Dữ liệu mẫu theo dõi mốc: mốc đã qua hạn phần lớn đã nghiệm thu; mỗi dự án thứ 3 để 1 mốc quá hạn chưa nghiệm thu, vài mốc đã gửi hồ sơ. */
export const seedContracts = (rows: ContractRow[]) => {
  if (S.seeded || !rows.length) return;
  const today = todayIso();
  const track: Record<string, MsTrack> = { ...S.track };
  rows.forEach((c, i) => {
    const past = c.milestones.filter((m) => m.month && msDue(m) < today);
    past.forEach((m, j) => {
      const last = j === past.length - 1;
      if (last && i % 3 === 0) return; // quá hạn chưa nghiệm thu
      const due = msDue(m);
      const sent = addDays(due, -12);
      track[msKey(c.p.id, m.id)] =
        last && i % 3 === 1
          ? { sentDate: sent < today ? sent : today, acceptedDate: '', note: 'Khách hàng đang xem xét hồ sơ', updatedBy: 'Kế toán công nợ', updatedAt: `${sent}T09:00:00.000Z` }
          : { sentDate: sent, acceptedDate: addDays(due, -3), note: '', updatedBy: c.p.am[0] || c.p.businessPm, updatedAt: `${addDays(due, -3)}T09:00:00.000Z` };
    });
  });
  S = { ...S, track, seeded: true };
  emit();
};

export const ctActions = {
  setTrack(by: string, c: ContractRow, m: PakdMilestone, t: Omit<MsTrack, 'updatedBy' | 'updatedAt'>) {
    const k = msKey(c.p.id, m.id);
    const old = S.track[k];
    const parts = [
      (old?.sentDate || '') !== t.sentDate && `ngày gửi hồ sơ ${dmy(old?.sentDate || '') || '—'} → ${dmy(t.sentDate) || '—'}`,
      (old?.acceptedDate || '') !== t.acceptedDate && `ngày nghiệm thu ${dmy(old?.acceptedDate || '') || '—'} → ${dmy(t.acceptedDate) || '—'}`,
      (old?.note || '') !== t.note && `ghi chú "${old?.note || ''}" → "${t.note}"`,
    ].filter(Boolean);
    if (!parts.length) return;
    set((s) => ({
      ...s,
      track: { ...s.track, [k]: { ...t, updatedBy: by, updatedAt: nowIso() } },
      logs: [...s.logs, { at: nowIso(), by, projectId: c.p.id, action: 'Cập nhật mốc', detail: `${m.name}: ${parts.join('; ')}` }],
    }));
  },
  log(by: string, projectId: string, action: CtLog['action'], detail: string) {
    set((s) => ({ ...s, logs: [...s.logs, { at: nowIso(), by, projectId, action, detail }] }));
  },
};
