/**
 * Báo cáo tổng kết khi đóng dự án (P-08) — so sánh Kế hoạch / Thực tế: doanh thu, chi phí (theo khoản),
 * lợi nhuận trước thuế, tiến độ dự án, tốc độ dòng tiền về (CR-20261130-001).
 * Kế hoạch = PAKD đã duyệt cuối (phiên bản đang áp dụng) + kế hoạch tháng của phiên bản đó (D-10);
 * không dùng file kế hoạch import / kế hoạch khối.
 */
import { BizCloseRequest, BizMonthRow, BizProject, CloseExtraCost, CloseExtraKey, PAKD_STEP_LABEL, planPakdOf, sumRows, vnToday } from './BusinessProjectContext';

export type CloseGroup = 'pl';
export interface CloseLine {
  key: string;
  group: CloseGroup;
  label: string;
  plan: number | null; // null ⇒ kế hoạch không có khoản này
  actual: number;
  /** Không tính được (tỷ suất khi doanh thu = 0) ⇒ hiện "—" */
  actualNA?: boolean;
  level: 0 | 1;
  bold?: boolean;
  pct?: boolean; // tỷ lệ % (plan / actual là số thập phân)
  // @an-giao-dien TRƯỜNG: không hiện trên giao diện — chỉ dùng trong logic (projectClose.ts).
  lowerBetter?: boolean;
  /** Không tính % TT / KH (chỉ tiêu có thể âm: lợi nhuận trước thuế). */
  noRatio?: boolean;
  /** Khoản Kế toán nhập ở bước duyệt đóng dự án */
  extra?: CloseExtraKey;
  /** Kế toán chưa nhập ⇒ tạm 0, nhãn "Chờ Kế toán nhập" (D-8) */
  pendingExtra?: boolean;
}
export interface CloseMonth {
  month: string;
  planRevenue: number;
  actualRevenue: number;
  planCost: number;
  actualCost: number; // SX + KD + Chi phí chung (gồm VHC) — không gồm 3 khoản Kế toán nhập (BR-021)
  planCash: number;
  actualCash: number;
  net: number; // dòng tiền thuần thực tế trong tháng = thu − chi
  cumNet: number; // luỹ kế
  cumPlanCash: number; // tiền thu luỹ kế kế hoạch đến hết tháng
  cumActualCash: number; // tiền thu luỹ kế thực tế đến hết tháng
  /** Thu luỹ kế TT ÷ KH (null: tháng chưa có số thực tế hoặc KH luỹ kế = 0) */
  cashRatio: number | null;
}
/** Tốc độ dòng tiền về: TB cộng các tháng của (Thu luỹ kế TT ÷ Thu luỹ kế KH); ≥ 100% ⇒ Nhanh, < 100% ⇒ Chậm (BR-020). */
export interface CashSpeed {
  avg: number | null;
  label: 'Nhanh' | 'Chậm' | 'Chưa đánh giá';
  months: number; // số tháng được tính
  fast: number; // số tháng luỹ kế về ≥ kế hoạch
  slow: number;
}
export const CASH_SPEED_RULE = 'Mỗi tháng: % = Tiền thu luỹ kế thực tế ÷ Tiền thu luỹ kế kế hoạch đến hết tháng (tháng KH luỹ kế = 0 không tính). Tốc độ = trung bình cộng % các tháng có số thực tế: ≥ 100% ⇒ Nhanh, < 100% ⇒ Chậm.';
export interface CloseTime {
  /** Có đủ ngày bắt đầu và ngày kết thúc kế hoạch (thiếu ⇒ "—" / "Chưa có kế hoạch thời gian") */
  hasPlan: boolean;
  planStart: string;
  planEnd: string; // ngày cuối tháng của tháng kết thúc kế hoạch (D-11)
  actualStart: string; // ngày cấp mã dự án; dòng cũ không có ⇒ = KH (D-13)
  actualEnd: string; // ngày đóng (đã đóng; đóng lần hai ⇒ ngày đóng mã .3 — D-12) / hôm nay (đang yêu cầu)
  /** TT = hôm nay (dự án chưa đóng) */
  toToday: boolean;
  startDiff: number; // TT − KH (ngày)
  planDays: number;
  actualDays: number;
  /** > 0 trễ, < 0 sớm (ngày) */
  lateDays: number;
}
export interface CloseSummary {
  /** Số phiên bản PAKD đã duyệt cuối làm nguồn kế hoạch */
  planVersion: number | null;
  /** PAKD đã duyệt cuối có kế hoạch theo tháng */
  hasMonthlyPlan: boolean;
  lines: CloseLine[];
  months: CloseMonth[];
  time: CloseTime;
  lastActualMonth: string;
  revenue: { plan: number; actual: number };
  /** Tổng chi phí: KH = SX + KD; TT = SX + KD + Chi phí chung + CP tài chính + CP quản lý + CP khác (D-7) */
  cost: { plan: number; actual: number };
  /** Lợi nhuận trước thuế = Doanh thu − Tổng chi phí */
  profit: { plan: number; actual: number };
  margin: { plan: number | null; actual: number | null };
  cashSpeed: CashSpeed;
  hasExtra: boolean;
  /** Đang hiện số chốt lúc BOD duyệt (D-3); changed ⇒ số hiện tại đã khác (BR-013 (b)) */
  frozen?: { at: string; changed: boolean };
}

/** Nhanh khi % ≥ 100% — so trên số CHƯA làm tròn (D-21); dung sai 1e-9 chỉ để khử sai số dấu phẩy động (vd 0.1 + 0.2). */
export const isFast = (ratio: number) => ratio >= 1 - 1e-9;
/** Làm tròn nửa lên (xa số 0) tới `dp` chữ số thập phân; toPrecision(12) khử sai số dấu phẩy động trước khi làm tròn (D-21). */
export const roundHalfUp = (x: number, dp = 1) => {
  const k = 10 ** dp;
  const v = Number((Math.abs(x) * k).toPrecision(12));
  return (Math.sign(x) * Math.round(v)) / k;
};
/** Tỷ lệ (0.22) ⇒ "22.0%" — 1 chữ số thập phân, dấu chấm thập phân (D-21, D-27). */
export const pctText = (x: number | null | undefined) => (x === null || x === undefined || !isFinite(x) ? '—' : `${roundHalfUp(x * 100, 1).toFixed(1)}%`);
/**
 * Đọc số tiền 3 ô Kế toán nhập (BR-019 (c), D-33) — kiểm chặt, không đoán; không hợp lệ ⇒ null (E-010).
 * (1) Hậu tố tr / triệu / tỷ ⇒ dấu chấm là thập phân: "1.234tr", "12.5tr", "1.2 tỷ".
 * (2) Không hậu tố, cả chuỗi đúng dạng nhóm nghìn (1–3 số rồi các nhóm ".xxx" hoặc ",xxx") ⇒ nghìn: "12.500", "1.234.567", "12,500,000".
 * (3) Một dấu chấm, sau nó 1–2 hoặc ≥ 4 chữ số ⇒ thập phân: "1234.6", "12.5".
 * (4) Còn lại ⇒ lỗi: "1234.567", "1234.500", "12,5", "1,23", "12.500,5", số âm.
 * Lẻ dưới 1 đồng làm tròn nửa lên. Không dùng parseAmount chung (màn Kế hoạch khối đọc rộng hơn).
 */
export const parseCloseAmount = (raw: string): number | null => {
  const t = raw
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/gi, 'd')
    .toLowerCase()
    .replace(/\s+/g, '')
    .replace(/(vnd|dong|d)$/, '');
  if (!t) return null;
  const unit = t.match(/^(\d+(?:\.\d+)?)(trieu|tr|ty)$/);
  let v: number;
  if (unit) v = Number(unit[1]) * (unit[2] === 'ty' ? 1e9 : 1e6);
  else if (/^\d+$/.test(t)) v = Number(t);
  else if (/^\d{1,3}(\.\d{3})+$/.test(t) || /^\d{1,3}(,\d{3})+$/.test(t)) v = Number(t.replace(/[.,]/g, ''));
  else if (/^\d+\.(\d{1,2}|\d{4,})$/.test(t)) v = Number(t);
  else return null;
  return isFinite(v) ? roundHalfUp(v, 0) : null;
};
const days = (a: string, b: string) => Math.round((Date.parse(`${b.slice(0, 10)}T00:00:00Z`) - Date.parse(`${a.slice(0, 10)}T00:00:00Z`)) / 86_400_000);
/** Ngày cuối tháng của ngày YYYY-MM-DD (D-11: kế hoạch lưu ngày 28 ⇒ P-08 dùng ngày cuối tháng). */
export const monthEnd = (d: string) => {
  if (!d) return '';
  const [y, m] = d.slice(0, 7).split('-').map(Number);
  return `${d.slice(0, 7)}-${String(new Date(Date.UTC(y, m, 0)).getUTCDate()).padStart(2, '0')}`;
};
const sumBy = (rows: BizMonthRow[], k: 'costChung' | 'costAlloc') => rows.reduce((s, r) => s + (r[k] || 0), 0);
/** Chi phí 1 tháng của P-08 = SX + KD + Chi phí chung (gồm VHC phân bổ); không gồm sổ CP quản lý (D-6) và 3 khoản Kế toán nhập (BR-021). */
const monthCost = (r: BizMonthRow) => (r.costSx || 0) + (r.costKd || 0) + (r.costChung || 0) + (r.costAlloc || 0);

/** Dự án đã đóng (kể cả đang Bảo hành) có yêu cầu đã duyệt kèm số chốt ⇒ dùng số chốt (BR-013 (a), (e)). */
const frozenOf = (p: BizProject) =>
  (p.status === 'Kết thúc' || p.status === 'Bảo hành') && p.closeRequest?.state === 'Đã duyệt' ? p.closeRequest.snapshot : undefined;

/**
 * extra: 3 khoản Kế toán nhập (chi phí tài chính / quản lý / khác) — lấy từ yêu cầu đóng, hoặc số đang nhập (xem trước ở bước Kế toán).
 * extraIn = null ⇒ bỏ qua số đã lưu (coi như chưa nhập).
 */
export const closeSummary = (p: BizProject, asOf = vnToday(), extraIn?: Partial<Pick<CloseExtraCost, CloseExtraKey>> | null, opts: { live?: boolean } = {}): CloseSummary => {
  const extra = extraIn === null ? undefined : extraIn || p.closeRequest?.extraCost;
  const snap = opts.live ? undefined : frozenOf(p);
  // Nguồn kế hoạch: PAKD đã duyệt cuối (D-10) — tổng của PAKD + kế hoạch tháng của chính phiên bản đó
  const planRows = snap ? snap.pakdPlan : p.pakdPlan || [];
  const monthly = planRows.length > 0;
  const pr = snap ? snap.expectedRevenue : p.expectedRevenue || 0;
  const pSx = snap ? snap.plannedProductionCost : p.plannedProductionCost || 0;
  const pKd = snap ? snap.plannedBusinessCost : p.plannedBusinessCost || 0;
  const pc = pSx + pKd;
  const a = snap ? snap.actual : p.actual;
  const ar = sumRows(a, 'revenue');
  const aSx = sumRows(a, 'costSx');
  const aKd = sumRows(a, 'costKd');
  const aChung = sumBy(a, 'costChung') + sumBy(a, 'costAlloc'); // Chi phí chung = chi phí chung theo sổ + VHC phân bổ
  const ex = extra ? { finance: extra.finance || 0, mgmt: extra.mgmt || 0, other: extra.other || 0 } : null;
  // Chưa có số Kế toán nhập ⇒ tạm cả 3 khoản = 0 (D-8)
  const exV = ex || { finance: 0, mgmt: 0, other: 0 };
  const ac = aSx + aKd + aChung + exV.finance + exV.mgmt + exV.other; // Tổng chi phí TT (D-7)
  const pbt = ar - ac; // Lợi nhuận trước thuế
  const m = (x: number, rev: number) => (rev ? x / rev : null);
  const pending = !ex;
  const mPlan = m(pr - pc, pr);
  const mActual = m(pbt, ar);

  const lines: CloseLine[] = [
    { key: 'rev', group: 'pl', label: 'Doanh thu', plan: pr, actual: ar, level: 0, bold: true },
    { key: 'cost', group: 'pl', label: 'Tổng chi phí', plan: pc, actual: ac, level: 0, bold: true, lowerBetter: true },
    { key: 'sx', group: 'pl', label: 'Chi phí sản xuất (mã SX .2)', plan: pSx, actual: aSx, level: 1, lowerBetter: true },
    { key: 'kd', group: 'pl', label: 'Chi phí kinh doanh (mã KD .1)', plan: pKd, actual: aKd, level: 1, lowerBetter: true },
    { key: 'chung', group: 'pl', label: 'Chi phí chung (phân bổ từ sheet Chi phí chung)', plan: null, actual: aChung, level: 1, lowerBetter: true },
    { key: 'finance', group: 'pl', label: 'Chi phí tài chính', plan: null, actual: exV.finance, level: 1, lowerBetter: true, extra: 'finance', pendingExtra: pending },
    { key: 'mgmt', group: 'pl', label: 'Chi phí quản lý', plan: null, actual: exV.mgmt, level: 1, lowerBetter: true, extra: 'mgmt', pendingExtra: pending },
    { key: 'other', group: 'pl', label: 'Chi phí khác', plan: null, actual: exV.other, level: 1, lowerBetter: true, extra: 'other', pendingExtra: pending },
    { key: 'pbt', group: 'pl', label: 'Lợi nhuận trước thuế', plan: pr - pc, actual: pbt, level: 0, bold: true, noRatio: true },
    { key: 'pbtMargin', group: 'pl', label: 'Tỷ suất lợi nhuận trước thuế', plan: mPlan, actual: mActual ?? 0, actualNA: mActual === null, level: 0, pct: true },
  ];

  const keys = [...new Set([...planRows.map((r) => r.month), ...a.map((r) => r.month)])].sort();
  let cum = 0;
  let cumP = 0;
  let cumA = 0;
  const lastA = a.reduce((mm, r) => (r.month > mm ? r.month : mm), '');
  const months: CloseMonth[] = keys.map((month) => {
    const pl = planRows.find((r) => r.month === month);
    const ac0 = a.find((r) => r.month === month);
    const net = ac0 ? ac0.cashIn - monthCost(ac0) : 0;
    cum += net;
    cumP += pl?.cashIn || 0;
    cumA += ac0?.cashIn || 0;
    const cashRatio = month <= lastA && cumP > 0 ? cumA / cumP : null;
    return {
      month,
      planRevenue: pl?.revenue || 0,
      actualRevenue: ac0?.revenue || 0,
      planCost: pl ? (pl.costSx || 0) + (pl.costKd || 0) : 0,
      actualCost: ac0 ? monthCost(ac0) : 0,
      planCash: pl?.cashIn || 0,
      actualCash: ac0?.cashIn || 0,
      net,
      cumNet: cum,
      cumPlanCash: cumP,
      cumActualCash: cumA,
      cashRatio,
    };
  });
  // PAKD không có kế hoạch tháng ⇒ không có tháng nào được tính ⇒ "Chưa đánh giá" (D-10)
  const rated = months.filter((x) => x.cashRatio !== null);
  const avg = rated.length ? rated.reduce((t, x) => t + x.cashRatio!, 0) / rated.length : null;
  const cashSpeed: CashSpeed = {
    avg,
    label: avg === null ? 'Chưa đánh giá' : isFast(avg) ? 'Nhanh' : 'Chậm',
    months: rated.length,
    fast: rated.filter((x) => isFast(x.cashRatio!)).length,
    slow: rated.filter((x) => !isFast(x.cashRatio!)).length,
  };

  // Tiến độ dự án (BR-012)
  const planStart = p.startDate || p.contract?.from || '';
  const planEnd = monthEnd(p.endDate || p.contract?.to || '');
  const hasPlan = !!planStart && !!planEnd;
  const actualStart = p.codeIssuedAt || planStart; // 🔶 dòng cũ không có ngày cấp mã ⇒ = KH
  // Đã Đóng ⇒ ngày đóng (đóng lần hai sau bảo hành: closedAt = ngày đóng mã .3); Bảo hành ⇒ ngày đóng lần đầu; chưa đóng ⇒ hôm nay
  const closedEnd = p.status === 'Kết thúc' ? p.closedAt : p.status === 'Bảo hành' ? p.warranty?.mainClosedAt || p.closedAt : undefined;
  const actualEnd = closedEnd || asOf;
  const time: CloseTime = {
    hasPlan,
    planStart,
    planEnd,
    actualStart,
    actualEnd,
    toToday: !closedEnd,
    startDiff: planStart && actualStart ? days(planStart, actualStart) : 0,
    planDays: hasPlan ? days(planStart, planEnd) + 1 : 0,
    actualDays: actualStart ? days(actualStart, actualEnd) + 1 : 0,
    lateDays: planEnd ? days(planEnd, actualEnd) : 0,
  };

  const res: CloseSummary = {
    planVersion: snap ? snap.pakdVersion : planPakdOf(p)?.version ?? null,
    hasMonthlyPlan: monthly,
    lines,
    months,
    time,
    lastActualMonth: lastA,
    revenue: { plan: pr, actual: ar },
    cost: { plan: pc, actual: ac },
    profit: { plan: pr - pc, actual: pbt },
    margin: { plan: mPlan, actual: mActual },
    hasExtra: !!ex,
    cashSpeed,
  };
  if (snap) {
    const now = closeSummary(p, asOf, extraIn, { live: true });
    const changed = now.revenue.actual !== ar || now.cost.actual !== ac || now.lastActualMonth !== lastA || now.months.reduce((t, x) => t + x.actualCash, 0) !== months.reduce((t, x) => t + x.actualCash, 0);
    res.frozen = { at: snap.at, changed };
  }
  return res;
};

/** Chênh lệch tốt / xấu theo chiều của chỉ tiêu. */
export const lineTone = (l: CloseLine): 'good' | 'bad' | 'neutral' => {
  if (l.plan === null || l.actualNA) return 'neutral';
  const d = l.actual - l.plan;
  if (Math.abs(d) < 1e-9) return 'neutral';
  return (l.lowerBetter ? d < 0 : d > 0) ? 'good' : 'bad';
};

export const timeText = (t: CloseTime) => (!t.hasPlan ? 'Chưa có kế hoạch thời gian' : t.lateDays > 0 ? `Trễ ${t.lateDays} ngày` : t.lateDays < 0 ? `Sớm ${-t.lateDays} ngày` : 'Đúng hạn');


/** Các bước duyệt hiển thị (Yêu cầu → GĐ khối → Kế toán → BOD) kèm người / thời điểm. */
export const closeTrack = (c?: BizCloseRequest) => {
  const steps = ['Yêu cầu', 'GĐK', 'CFO', 'BOD'] as const;
  return steps.map((s) => {
    const label = s === 'Yêu cầu' ? 'Yêu cầu đóng' : PAKD_STEP_LABEL[s];
    if (!c) return { step: s, label, state: 'todo' as const };
    // Lấy lần ghi gần nhất của bước (tính từ lần gửi cuối)
    const hit = [...c.log].reverse().find((x) => x.step === s);
    if (hit) return { step: s, label, state: hit.approve ? ('done' as const) : ('reject' as const), by: hit.by, at: hit.at, note: hit.note };
    if (s === 'GĐK' && c.role !== 'AM') return { step: s, label, state: 'skip' as const };
    const cur = c.state === `Chờ ${s}`;
    return { step: s, label, state: cur ? ('current' as const) : ('todo' as const) };
  });
};
