/**
 * Quản lý hợp đồng (Quản trị dự án & Tài chính) — tổng hợp hợp đồng ĐÃ KÝ của các dự án kinh doanh.
 *  - Thông tin hợp đồng lấy từ Phương án kinh doanh (PAKD) của dự án: Số HĐ · Ngày ký trên HĐ · Giá trị HĐ ·
 *    Thời gian thực hiện · Phạm vi công việc · Mốc nghiệm thu / thanh toán; thiếu thì lấy khung "Hợp đồng" của dự án.
 *  - Sửa thông tin hợp đồng (số, ngày ký, giá trị, thời hạn, phụ lục, file) ⇒ ghi vào dự án và tự đồng bộ xuống PAKD (saveContract).
 *  - Mốc của hợp đồng dự án: kế hoạch và ngày gửi hồ sơ / nghiệm thu thực tế đều nhập ở PAKD (điều chỉnh, duyệt 3 cấp); màn này chỉ xem,
 *    ngày có hiệu lực khi duyệt bước cuối (D-26, D-27). Hợp đồng ngoài dự án: nhập ngay tại màn này (D-29).
 *  - @an-giao-dien CHỈ-PROTOTYPE: dự án chưa nhập mốc trên PAKD ⇒ màn chi tiết hiện mốc mẫu (giả lập), không tính vào chỉ số nào.
 *  - Phụ lục có giá trị tăng / giảm, ngày hết hạn mới ⇒ giá trị và thời hạn hiện hành tự tính (effectiveOf), giữ số gốc (D-3, 22/12/2026).
 *  - Trạng thái: Thanh lý > Hoàn thành (nghiệm thu hết mốc) > theo thời hạn (D-5, 22/12/2026).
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
  /** Giá trị hiện hành = gốc + tổng tăng / giảm của phụ lục. */
  value: number;
  baseValue: number;
  from: string;
  /** Ngày hết hạn hiện hành = ngày hết hạn mới của phụ lục ký gần nhất, không có thì ngày gốc. */
  to: string;
  baseTo: string;
  scope: string;
  milestones: PakdMilestone[];
  /** Nguồn mốc: PAKD đã nhập / mốc mẫu giả lập. */
  msSource: 'PAKD' | 'Mẫu';
  addenda: BizAddendum[];
  files: BizAttachment[];
  /** Hợp đồng liên danh + các đơn vị liên danh (% giá trị HĐ). */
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
  updatedAt?: string;
  updatedBy?: string;
}
/** Giá trị và ngày hết hạn sau phụ lục. Nhiều phụ lục đổi hạn ⇒ lấy phụ lục có Ngày ký muộn nhất (cùng ngày ⇒ dòng sau). */
export const effectiveOf = (value: number, to: string, addenda: BizAddendum[]) => ({
  value: value + addenda.reduce((s, a) => s + (a.valueDelta || 0), 0),
  to: addenda.filter((a) => a.newTo).sort((a, b) => a.signDate.localeCompare(b.signDate)).at(-1)?.newTo || to,
});

/** Hợp đồng đã ký: PAKD ở tình trạng "Đã ký" hoặc dự án đã cập nhật ký hợp đồng. */
export const isSigned = (p: BizProject) => p.pakdForm?.contractState === 'Đã ký' || !!p.contract || p.contractSigned;

const hasMsData = (m: PakdMilestone) => !!m.name.trim() && (!!m.month || (m.percent || 0) > 0);

export const contractOf = (p: BizProject): ContractRow | null => {
  if (!isSigned(p)) return null;
  const f = p.pakdForm?.contractState === 'Đã ký' ? p.pakdForm : undefined;
  const c = p.contract;
  const from = c?.from || (f?.startMonth ? `${f.startMonth}-01` : '') || p.startDate;
  const to = c?.baseTo || c?.to || (f?.endMonth ? monthEnd(f.endMonth) : '') || p.endDate;
  const pakdMs = (f?.milestones || []).filter(hasMsData);
  const sample = pakdMs.length ? [] : sampleMilestones(p.id, from, to);
  const baseValue = c?.baseValue || c?.value || f?.contractValue || p.expectedRevenue || 0;
  const eff = effectiveOf(baseValue, to, c?.addenda || []);
  return {
    p,
    number: f?.contractNo || c?.number || '',
    signDate: f?.contractDate || c?.signDate || '',
    value: eff.value,
    baseValue,
    from,
    to: eff.to,
    baseTo: to,
    scope: p.pakdForm?.scope || '',
    milestones: pakdMs.length ? pakdMs : sample,
    msSource: pakdMs.length ? 'PAKD' : 'Mẫu',
    addenda: c?.addenda || [],
    files: c?.files || [],
    jointVenture: !!(c ? c.jointVenture : f?.jointVenture),
    jvShares: (c ? (c.jointVenture ? c.jvShares : []) : f?.jointVenture ? f.jvShares : []) || [],
    source: f ? 'PAKD' : 'Dự án',
    kind: 'Bán ra',
    partner: p.customerName,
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
    businessPm: '',
    productionPm: '',
    projectType: '',
    expectedRevenue: e.value,
    history: [],
  } as unknown as BizProject;
  const eff = effectiveOf(e.value, e.to, e.addenda);
  return {
    p,
    number: e.number,
    signDate: e.signDate,
    value: eff.value,
    baseValue: e.value,
    from: e.from,
    to: eff.to,
    baseTo: e.to,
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
    updatedAt: e.updatedAt,
    updatedBy: e.updatedBy,
  };
};

// ---- Trạng thái hợp đồng ----
export type TermState = 'Thanh lý' | 'Hoàn thành' | 'Chưa bắt đầu' | 'Đang hiệu lực' | 'Sắp hết hạn' | 'Hết hạn';
export const EXPIRE_SOON_DAYS = 30;
/** Mốc thật của hợp đồng (bỏ mốc mẫu giả lập) — dùng cho mọi chỉ số, bộ lọc, trạng thái. */
/** Hợp đồng của dự án đã thanh lý: thông tin hợp đồng và mốc chỉ xem, kể cả trong PAKD (D-33). */
export const isLiquidated = (projectId: string) => !!S.liq[projectId];
export const realMs = (c: ContractRow) => (c.msSource === 'Mẫu' ? [] : c.milestones);
export const termOf = (c: ContractRow, today = todayIso()): { state: TermState; daysLeft: number } => {
  const daysLeft = c.to ? daysBetween(today, c.to) : 0;
  if (S.liq[c.p.id]) return { state: 'Thanh lý', daysLeft };
  const ms = realMs(c);
  if (ms.length && ms.every((m) => isAccepted(S.track[msKey(c.p.id, m.id)], today))) return { state: 'Hoàn thành', daysLeft };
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
/** Đã nghiệm thu = có ngày và đã tới ngày đó; ngày tương lai thì chờ (D-32). */
export const isAccepted = (t: MsTrack | undefined, today = todayIso()) => !!t?.acceptedDate && t.acceptedDate <= today;
export type MsState = 'Đã nghiệm thu' | 'Đã gửi hồ sơ' | 'Quá hạn' | 'Sắp đến hạn' | 'Chưa đến hạn' | 'Chưa có thời điểm';
export const MS_SOON_DAYS = 30;
export const msAmount = (c: Pick<ContractRow, 'value'>, m: PakdMilestone) => Math.round((c.value * (m.percent || 0)) / 100);
/** Số được thanh toán của mốc = giá trị mốc × tỷ lệ được thanh toán. */
export const msPayable = (c: Pick<ContractRow, 'value'>, m: PakdMilestone) => Math.round((msAmount(c, m) * (m.payRate ?? 100)) / 100);
/** Hạn của mốc = cuối tháng kế hoạch. */
export const msDue = (m: PakdMilestone) => (m.month ? monthEnd(m.month) : '');
export const msStateOf = (m: PakdMilestone, t: MsTrack | undefined, today = todayIso()): MsState => {
  if (isAccepted(t, today)) return 'Đã nghiệm thu';
  if (t?.sentDate && t.sentDate <= today) return 'Đã gửi hồ sơ';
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
  action: 'Cập nhật mốc' | 'Điều chỉnh PAKD' | 'Sửa hợp đồng' | 'Thanh lý hợp đồng' | 'Huỷ thanh lý';
  detail: string;
}
/** Biên bản thanh lý hợp đồng. */
export interface Liquidation {
  date: string;
  files: BizAttachment[];
  note: string;
  by: string;
  at: string;
}
interface CtState {
  track: Record<string, MsTrack>;
  /** Thanh lý theo id hợp đồng (id dự án / id hợp đồng ngoài dự án). */
  liq: Record<string, Liquidation>;
  logs: CtLog[];
  seeded: boolean;
}
// Lưu localStorage của trình duyệt để tải lại trang không mất ngày gửi hồ sơ / nghiệm thu; tệp chỉ giữ trong phiên.
const KEY = 'proto-contract-track-v1';
const load = (): CtState => {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) || 'null');
    if (v?.track && v?.liq) {
      const liq = Object.fromEntries(Object.entries(v.liq as Record<string, Liquidation>).map(([k, l]) => [k, { ...l, files: l.files.map((f) => ({ ...f, url: undefined })) }]));
      return { track: v.track, liq, logs: v.logs || [], seeded: !!v.seeded };
    }
  } catch {
    /* trình duyệt chặn lưu trữ ⇒ dùng dữ liệu mẫu */
  }
  return { track: {}, liq: {}, logs: [], seeded: false };
};
let S: CtState = load();
const SUBS = new Set<() => void>();
const emit = () => {
  try {
    localStorage.setItem(KEY, JSON.stringify(S));
  } catch {
    /* bỏ qua */
  }
  SUBS.forEach((f) => f());
};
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

/** Dữ liệu mẫu theo dõi mốc, chỉ nạp 1 lần và chỉ cho hợp đồng mẫu có mốc thật — không gán cho hợp đồng người dùng tự thêm. */
export const seedContracts = (rows: ContractRow[]) => {
  if (S.seeded || !rows.length) return;
  const today = todayIso();
  const track: Record<string, MsTrack> = { ...S.track };
  const liq = { ...S.liq };
  const seedRows = rows.filter((c) => c.msSource !== 'Mẫu' && (!c.ext || c.ext.createdBy.startsWith('Hệ thống')));
  seedRows.forEach((c, i) => {
    const done = c.p.id === 'ext-4' || c.p.id === 'ext-5';
    if (c.p.id === 'ext-5') liq[c.p.id] = { date: '2026-08-20', files: [], note: 'Hai bên không còn nghĩa vụ', by: 'Hệ thống (dữ liệu mẫu)', at: '2026-08-20T09:00:00.000Z' };
    const past = c.milestones.filter((m) => m.month && msDue(m) < today);
    past.forEach((m, j) => {
      if (track[msKey(c.p.id, m.id)]) return; // đã nhập từ PAKD
      const last = j === past.length - 1;
      if (!done && last && i % 3 === 0) return; // quá hạn chưa nghiệm thu
      const due = msDue(m);
      const sent = addDays(due, -12);
      track[msKey(c.p.id, m.id)] =
        !done && last && i % 3 === 1
          ? { sentDate: sent < today ? sent : today, acceptedDate: '', note: 'Khách hàng đang xem xét hồ sơ', updatedBy: 'Kế toán công nợ', updatedAt: `${sent}T09:00:00.000Z` }
          : { sentDate: sent, acceptedDate: addDays(due, -3), note: '', updatedBy: c.p.am[0] || c.p.businessPm, updatedAt: `${addDays(due, -3)}T09:00:00.000Z` };
    });
  });
  S = { ...S, track, liq, seeded: true };
  emit();
};

/** Ngày thực hiện mốc trong bản điều chỉnh khác ngày đang áp dụng — cho người duyệt xem (D-27). */
export const pendingMsDates = (projectId: string, ms: PakdMilestone[]) =>
  ms.flatMap((m) => {
    const t = S.track[msKey(projectId, m.id)];
    const one = (k: string, a: string, b?: string) => (b !== undefined && a !== b ? [`${k} ${dmy(a) || '—'} → ${dmy(b) || '—'}`] : []);
    const ch = [...one('gửi hồ sơ', t?.sentDate || '', m.sentDate), ...one('nghiệm thu', t?.acceptedDate || '', m.acceptedDate)];
    return ch.length ? [{ id: m.id, text: `${m.name || 'Mốc'}: ${ch.join('; ')}` }] : [];
  });

export const ctActions = {
  /** Chỉ dùng cho hợp đồng ngoài dự án (D-29). */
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
  /** Bản điều chỉnh PAKD được duyệt bước cuối: ghi ngày thực hiện mốc (D-26, D-27); mốc đã ghi ngày vẫn sửa / xoá được (D-11), xoá thì chỉ còn trong lịch sử. */
  syncMilestones(by: string, projectId: string, before: PakdMilestone[], after: PakdMilestone[]) {
    const track = { ...S.track };
    const lines: string[] = [];
    const at = nowIso();
    before.forEach((m) => {
      const k = msKey(projectId, m.id);
      const t = track[k];
      if (after.some((x) => x.id === m.id) || (!t?.sentDate && !t?.acceptedDate)) return;
      delete track[k];
      lines.push(`Xoá mốc "${m.name}" (${m.percent}%) — đã ghi gửi hồ sơ ${dmy(t.sentDate) || '—'}, nghiệm thu ${dmy(t.acceptedDate) || '—'}`);
    });
    after.forEach((n) => {
      const k = msKey(projectId, n.id);
      const t = track[k];
      const m = before.find((x) => x.id === n.id);
      const next = { sentDate: n.sentDate ?? t?.sentDate ?? '', acceptedDate: n.acceptedDate ?? t?.acceptedDate ?? '', note: n.actualNote ?? t?.note ?? '' };
      const dates = [
        (t?.sentDate || '') !== next.sentDate && `ngày gửi hồ sơ ${dmy(t?.sentDate || '') || '—'} → ${dmy(next.sentDate) || '—'}`,
        (t?.acceptedDate || '') !== next.acceptedDate && `ngày nghiệm thu ${dmy(t?.acceptedDate || '') || '—'} → ${dmy(next.acceptedDate) || '—'}`,
        (t?.note || '') !== next.note && `ghi chú "${t?.note || ''}" → "${next.note}"`,
      ].filter(Boolean);
      const plan =
        m && (t?.sentDate || t?.acceptedDate)
          ? [n.name !== m.name && `tên → "${n.name}"`, n.month !== m.month && `thời điểm ${m.month || '—'} → ${n.month || '—'}`, n.percent !== m.percent && `${m.percent}% → ${n.percent}%`, n.payRate !== m.payRate && `được thanh toán ${m.payRate}% → ${n.payRate}%`].filter(Boolean)
          : [];
      if (dates.length) track[k] = { ...next, updatedBy: by, updatedAt: at };
      if (dates.length || plan.length) lines.push(`Mốc "${m?.name || n.name}": ${[...dates, ...plan].join('; ')}`);
    });
    if (!lines.length) return;
    set((s) => ({ ...s, track, logs: [...s.logs, ...lines.map((detail) => ({ at, by, projectId, action: 'Điều chỉnh PAKD' as const, detail }))] }));
  },
  /** Thanh lý (D-5): bắt buộc ngày + biên bản. */
  liquidate(by: string, c: ContractRow, l: Pick<Liquidation, 'date' | 'files' | 'note'>) {
    set((s) => ({
      ...s,
      liq: { ...s.liq, [c.p.id]: { ...l, by, at: nowIso() } },
      logs: [...s.logs, { at: nowIso(), by, projectId: c.p.id, action: 'Thanh lý hợp đồng', detail: `Ngày thanh lý ${dmy(l.date)} · ${l.files.map((f) => f.name).join(', ')}${l.note ? ` · ${l.note}` : ''}` }],
    }));
  },
  /** Huỷ thanh lý: bắt buộc lý do; trạng thái tính lại theo mốc / thời hạn. */
  unliquidate(by: string, c: ContractRow, reason: string) {
    set((s) => {
      const liq = { ...s.liq };
      delete liq[c.p.id];
      return { ...s, liq, logs: [...s.logs, { at: nowIso(), by, projectId: c.p.id, action: 'Huỷ thanh lý', detail: `Lý do: ${reason}` }] };
    });
  },
  log(by: string, projectId: string, action: CtLog['action'], detail: string) {
    set((s) => ({ ...s, logs: [...s.logs, { at: nowIso(), by, projectId, action, detail }] }));
  },
};
