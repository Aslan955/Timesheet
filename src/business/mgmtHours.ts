/**
 * mgmtHours — số giờ log làm nguồn tính MM cho "CP quản lý phân bổ từ tập đoàn", 2 nguồn theo loại nhân viên:
 *   – NV nội bộ  ⇒ đọc THẲNG từ DB Jira (worklog Jira / Tempo, không qua bảng Worklog của iMIS);
 *   – NV staffing ⇒ "Quản lý staffing › Bảng chấm công" của iMIS (Worklogs IsStaff = true — HR khai, tự duyệt, không qua Jira).
 *  Mỗi NV chỉ lấy 1 nguồn theo loại NV, không cộng chéo. NV đổi loại giữa tháng ⇒ tách theo NGÀY: ngày còn là staffing lấy bảng chấm công,
 *  ngày đã là nội bộ lấy Jira; cộng lại thành tổng giờ tháng của NV (vẫn 1 MM).
 *
 *  MM của dự án trong tháng = Σ theo nhân viên ( giờ NV log vào dự án ÷ tổng giờ NV log trong tháng ).
 *   – Tổng giờ của NV gồm MỌI mã đã log — không phân biệt dự án.
 *   – Dự án nội bộ (đào tạo, presale, quản lý khối…) KHÔNG được phân bổ CP — giờ vẫn vào mẫu số của NV (chốt 09/12/2026).
 *   – Giờ log vào mã con (mã sản xuất .2.x, bảo hành .3, thuê ngoài) tính về mã tổng của dự án (matchProject).
 *   – Phần MM vào dự án nội bộ và mã không khớp dự án nào (mã sai / chưa có) ⇒ không phân bổ, hiện ở bảng đối soát.
 *  Ver chốt = số giờ 2 nguồn tại thời điểm chốt: mỗi dòng có thời điểm ghi (`loggedAt` — Jira: lúc log; staffing: SubmittedDate) ⇒
 *  prototype tái hiện ver bằng cách chỉ lấy dòng ghi trước lúc chốt. Hệ thống thật: đọc 2 nguồn (user × mã × tháng) và lưu bản chụp
 *  vào bảng ver khi chốt.
 *  Dữ liệu mẫu sinh tất định, tên NV là tên giả.
 */
import { useMemo } from 'react';
import { BizProject, DIVISIONS, matchProject, useBusinessProjects } from './BusinessProjectContext';
import { MmContribution, MmIndex, MmSource, isAllocatable, isInPeriod, useMgmtAlloc } from './mgmtAllocStore';

export type HourSource = 'jira' | 'staffing';
export const SOURCE_LABEL: Record<HourSource, string> = { jira: 'Jira', staffing: 'Bảng chấm công staffing' };

export interface HourLog {
  month: string; // YYYY-MM
  source: HourSource;
  empId: string;
  empName: string;
  empDivision: string;
  code: string; // mã đã log
  hours: number;
  /** Thời điểm dòng được ghi (Jira: lúc log; staffing: lúc HR khai bảng chấm công) — ISO. */
  // @an-giao-dien TRƯỜNG: không hiện trên giao diện — chỉ dùng trong logic (mgmtHours.ts).
  loggedAt: string;
}

/** Dự án nội bộ — có giờ log nhưng KHÔNG nhận CP quản lý phân bổ (giờ vẫn tính vào tổng giờ của NV). */
export const INTERNAL_CODES: Record<string, string> = {
  'NB-DAOTAO': 'Đào tạo nội bộ',
  'NB-PRESALE': 'Presale / dự thầu',
  'NB-QUANLY': 'Quản lý khối',
};

const hash = (s: string) => {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0;
  return Math.abs(h);
};
const FAMILY = ['Nguyễn', 'Trần', 'Lê', 'Phạm', 'Hoàng', 'Vũ', 'Đặng', 'Bùi', 'Đỗ', 'Ngô'];
const MIDDLE = ['Văn', 'Thị', 'Minh', 'Thu', 'Quốc', 'Hồng', 'Đức', 'Ngọc'];
const GIVEN = ['An', 'Bình', 'Châu', 'Dũng', 'Giang', 'Hà', 'Khoa', 'Linh', 'Nam', 'Phương', 'Quân', 'Sơn', 'Trang', 'Uyên', 'Vy', 'Yến'];
/** 8 NV mỗi khối (tên giả). */
const EMPLOYEES = DIVISIONS.flatMap((division, di) =>
  Array.from({ length: 8 }, (_, i) => {
    const n = di * 8 + i;
    return { id: `nv${String(n + 1).padStart(3, '0')}`, name: `${FAMILY[n % 10]} ${MIDDLE[(n * 3) % 8]} ${GIVEN[(n * 7 + di) % 16]}`, division };
  }),
);
/** NV staffing (tên giả) — 3 người / dự án staffing, khai giờ ở Quản lý staffing › Bảng chấm công. */
const STAFF_GIVEN = ['Hải', 'Kiên', 'Lâm', 'Mai', 'Nhung', 'Oanh', 'Phúc', 'Thảo', 'Tuấn'];
/** Dự án staffing (prototype: tên có "Staffing"; hệ thống thật: mã thuộc danh sách GetProjectStaffings). */
export const isStaffingProject = (p: BizProject) => /staffing/i.test(p.name);
const FROM = '2025-01';
const addMonth = (m: string, n: number) => new Date(Date.UTC(Number(m.slice(0, 4)), Number(m.slice(5, 7)) - 1 + n, 1)).toISOString().slice(0, 7);
const r05 = (n: number) => Math.round(n * 2) / 2;
/** Số ngày làm việc (T2–T6) của tháng, trong khoảng ngày [from, to]. */
const workDays = (m: string, from = 1, to = 31) => {
  const [y, mo] = m.split('-').map(Number);
  let n = 0;
  for (let d = from; d <= Math.min(to, new Date(Date.UTC(y, mo, 0)).getUTCDate()); d++) {
    const w = new Date(Date.UTC(y, mo - 1, d)).getUTCDay();
    if (w && w !== 6) n++;
  }
  return n;
};

/** Số giờ Jira mẫu từ 01/2025 đến tháng hiện tại (tháng hiện tại mới log ~1/3). Log ghi trong tháng; 09/2026 có log bù ghi 14/10/2026. */
export const sampleHourLogs = (projects: BizProject[]): HourLog[] => {
  const now = new Date().toISOString().slice(0, 7);
  const out: HourLog[] = [];
  // Đội dự án cố định qua các tháng: 2–5 NV cùng khối, ~1/6 dự án có thêm 1 NV khối khác
  const teams = new Map<string, typeof EMPLOYEES>();
  projects.filter((p) => isAllocatable(p) && !isStaffingProject(p)).forEach((p) => {
    const code = p.productionCode || p.masterCode;
    const pool = EMPLOYEES.filter((e) => e.division === p.division);
    const src = pool.length ? pool : EMPLOYEES;
    const team = new Set(Array.from({ length: 2 + (hash(code) % 4) }, (_, i) => src[hash(`${code}|${i}`) % src.length]));
    if (hash(code) % 6 === 0) team.add(EMPLOYEES[hash(`${code}|x`) % EMPLOYEES.length]);
    teams.set(p.id, [...team]);
  });
  for (let m = FROM; m <= now; m = addMonth(m, 1)) {
    const loggedAt = `${m}-25T10:00:00.000Z`;
    const load = new Map<string, { code: string; w: number }[]>();
    projects.filter((p) => isAllocatable(p) && !isStaffingProject(p) && isInPeriod(p, m)).forEach((p) => {
      const code = p.productionCode || p.masterCode;
      (teams.get(p.id) || []).forEach((e) => {
        const h = hash(`${e.id}|${code}|${m}`);
        if (h % 9 === 0) return; // tháng này không làm dự án
        load.set(e.id, [...(load.get(e.id) || []), { code, w: 1 + (h % 4) }]);
      });
    });
    const part = m === now ? 0.35 : 1;
    EMPLOYEES.forEach((e) => {
      const items = load.get(e.id) || [];
      const h = hash(`${e.id}|${m}`);
      const base = 176 - 8 * (h % 4);
      // Giờ nội bộ: ~1/3 NV-tháng có; NV không có dự án ⇒ log toàn bộ vào mã nội bộ
      const intCodes = Object.keys(INTERNAL_CODES);
      const internal = items.length ? (h % 3 === 0 ? 8 * (1 + (h % 3) + (h % 2)) : 0) : base;
      if (internal) out.push({ month: m, source: 'jira', empId: e.id, empName: e.name, empDivision: e.division, code: intCodes[h % intCodes.length], hours: r05(internal * part), loggedAt });
      const rest = base - internal;
      const wSum = items.reduce((a, x) => a + x.w, 0);
      let left = rest;
      items.forEach((x, i) => {
        const hh = i === items.length - 1 ? left : Math.min(left, r05((rest * x.w) / wSum));
        left -= hh;
        if (hh > 0) out.push({ month: m, source: 'jira', empId: e.id, empName: e.name, empDivision: e.division, code: x.code, hours: r05(hh * part), loggedAt });
      });
    });
  }
  // NV staffing: cả tháng làm tại 1 dự án staffing (8h × ngày làm việc), HR khai bảng chấm công ngày 28; 06/2026 có 1 NV chuyển dự án giữa tháng
  const staffPs = projects.filter((p) => isAllocatable(p) && isStaffingProject(p));
  const staff = staffPs.flatMap((p, pi) =>
    Array.from({ length: 3 }, (_, i) => {
      const n = pi * 3 + i;
      return { id: `st${String(n + 1).padStart(3, '0')}`, name: `${FAMILY[(n * 7 + 3) % 10]} ${MIDDLE[(n + 5) % 8]} ${STAFF_GIVEN[n % 9]}`, division: p.division, p };
    }),
  );
  for (let m = FROM; m <= now; m = addMonth(m, 1)) {
    const part = m === now ? 0.35 : 1;
    const days = workDays(m);
    staff.forEach((e) => {
      if (!isInPeriod(e.p, m)) return;
      const off = hash(`${e.id}|${m}`) % 5 === 0 ? 1 : 0; // nghỉ phép 1 ngày
      const hours = r05((days - off) * 8 * part);
      const base = { month: m, source: 'staffing' as const, empId: e.id, empName: e.name, empDivision: e.division, loggedAt: `${m}-28T09:00:00.000Z` };
      const other = staffPs.find((x) => x.id !== e.p.id && isInPeriod(x, m));
      // Đổi loại giữa tháng: NV thứ 2 chuyển từ staffing sang nội bộ từ 16/03/2026 ⇒ 01–15 lấy bảng chấm công, 16–31 lấy Jira
      const inner = projects.find((x) => isAllocatable(x) && !isStaffingProject(x) && x.division === e.division && isInPeriod(x, m));
      if (m === '2026-03' && e === staff[1] && inner) {
        out.push({ ...base, code: e.p.masterCode, hours: workDays(m, 1, 15) * 8 });
        out.push({ ...base, source: 'jira', code: inner.productionCode || inner.masterCode, hours: workDays(m, 16, 31) * 8, loggedAt: `${m}-25T10:00:00.000Z` });
      } else if (m === '2026-06' && e === staff[0] && other) {
        out.push({ ...base, code: e.p.masterCode, hours: r05(hours / 2) }, { ...base, code: other.masterCode, hours: hours - r05(hours / 2) });
      } else out.push({ ...base, code: e.p.masterCode, hours });
    });
  }
  // Log bù tháng 09/2026: 4 NV đầu có dự án log thêm 16 giờ vào dự án đầu tiên, ghi lên Jira 14/10 (sau khi chốt v1 ngày 03/10)
  const late = out.filter((w) => w.month === '2026-09' && w.source === 'jira' && !w.code.startsWith('NB-'));
  [...new Set(late.map((w) => w.empId))].slice(0, 4).forEach((id) => {
    const w = late.find((x) => x.empId === id)!;
    out.push({ ...w, hours: 16, loggedAt: '2026-10-14T02:00:00.000Z' });
  });
  return out;
};

/** Tính MM từ số giờ 2 nguồn: mỗi NV-tháng = 1 MM, chia cho các mã theo tỷ trọng giờ. */
export const buildMmIndex = (projects: BizProject[], logs: HourLog[]): MmIndex => {
  const total = new Map<string, number>(); // empId|month → tổng giờ
  logs.forEach((w) => total.set(`${w.empId}|${w.month}`, (total.get(`${w.empId}|${w.month}`) || 0) + w.hours));
  const mm = new Map<string, number>();
  const detail = new Map<string, MmContribution[]>();
  const unalloc = new Map<string, Map<string, { code: string; name: string; internal: boolean; hours: number; mm: number }>>();
  const emps = new Map<string, Map<string, Set<HourSource>>>(); // tháng → NV → các nguồn có giờ
  const byCode = new Map<string, BizProject | undefined>();
  const projectOf = (code: string) => {
    if (!byCode.has(code)) byCode.set(code, matchProject(projects.filter(isAllocatable), code));
    return byCode.get(code);
  };
  // gộp theo NV × mã × tháng trước (1 NV có thể log nhiều dòng cùng mã)
  const agg = new Map<string, HourLog>();
  logs.forEach((w) => {
    const k = `${w.empId}|${w.code}|${w.month}`;
    const cur = agg.get(k);
    agg.set(k, cur ? { ...cur, hours: cur.hours + w.hours } : { ...w });
  });
  agg.forEach((w) => {
    const t = total.get(`${w.empId}|${w.month}`) || 0;
    if (!t) return;
    const em = emps.get(w.month) || new Map<string, Set<HourSource>>();
    em.set(w.empId, (em.get(w.empId) || new Set<HourSource>()).add(w.source));
    emps.set(w.month, em);
    const ratio = w.hours / t;
    const p = projectOf(w.code);
    if (!p) {
      const u = unalloc.get(w.month) || new Map();
      const cur = u.get(w.code) || { code: w.code, name: INTERNAL_CODES[w.code] || 'Mã không khớp dự án nào', internal: w.code in INTERNAL_CODES, hours: 0, mm: 0 };
      u.set(w.code, { ...cur, hours: cur.hours + w.hours, mm: cur.mm + ratio });
      unalloc.set(w.month, u);
      return;
    }
    const k = `${p.id}|${w.month}`;
    mm.set(k, (mm.get(k) || 0) + ratio);
    detail.set(k, [...(detail.get(k) || []), { empId: w.empId, empName: w.empName, empDivision: w.empDivision, source: w.source, code: w.code, hours: w.hours, total: t, ratio }]);
  });
  return {
    mm: (pid, m) => mm.get(`${pid}|${m}`) || 0,
    detail: (pid, m) => [...(detail.get(`${pid}|${m}`) || [])].sort((a, b) => b.ratio - a.ratio),
    unalloc: (m) => [...(unalloc.get(m)?.values() || [])].sort((a, b) => b.mm - a.mm),
    employees: (m, source) => [...(emps.get(m)?.values() || [])].filter((x) => !source || x.has(source)).length,
  };
};

/** Store CP quản lý + nguồn số giờ (Jira + bảng chấm công staffing; hiện tại + tái hiện theo thời điểm chốt). */
export const useMgmtMm = (projects?: BizProject[]) => {
  const ctx = useBusinessProjects();
  const ps = projects ?? ctx.projects;
  const st = useMgmtAlloc();
  const src: MmSource = useMemo(() => {
    const logs = sampleHourLogs(ps);
    const live = buildMmIndex(ps, logs);
    const cache = new Map<string, MmIndex>();
    return {
      live,
      asOf: (month, at) => {
        const k = `${month}|${at}`;
        if (!cache.has(k)) cache.set(k, buildMmIndex(ps, logs.filter((w) => w.month === month && w.loggedAt <= at)));
        return cache.get(k)!;
      },
    };
  }, [ps]);
  return { st, src, projects: ps };
};
