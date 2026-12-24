/**
 * Dashboard quản lý team TA — Performance & Pipeline (theo file "Report Template" + "Lưu ý cho đội phần mềm").
 * Dữ liệu sinh tất định (giả, không phải dữ liệu thật) ở mức từng UV / từng job để mọi ô số bấm ra được danh sách.
 * Ngày dạng 'YYYY-MM-DD' ⇒ so sánh chuỗi = so sánh ngày.
 */
import { BLOCKS, RequestStatus, Stage, diffDays, todayIso } from './rcData';
import { PeriodType, iso, progressOf, resolvePeriod, weekOfMonth } from './rcReport';

// ==========================================================================
// Danh mục
// ==========================================================================
/** Thứ tự TA cố định theo sheet KPI TA (lưu ý #11) — không sắp theo số liệu. */
export const TA_ORDER = ['HienNPM', 'MenTT', 'LyTH1', 'XuanDTT', 'HangLT', 'HungNV4', 'SenNT', 'NhuPTK'];
/** Danh sách TA hiển thị: user có vai trò TA, sắp theo tên (D-24). TA_ORDER chỉ dùng để sinh dữ liệu giả lập. */
export const TA_LIST = [...TA_ORDER].sort((a, b) => a.localeCompare(b));
/** Dòng gộp: UV chưa có TA Owner, hoặc TA Owner / TA PIC không còn vai trò TA (D-33). */
export const OTHER_TA = 'Khác';
/** TA không tính KPI — dữ liệu khởi tạo; TAM đánh dấu lại trên từng TA ở popup Nhập điểm RP (D-12). */
const NON_KPI_TA = ['SenNT', 'NhuPTK'];
/** TA có tính KPI không: theo ô "Tính KPI" TAM đánh dấu (D-12). % đạt hiện "-" nếu không tính. */
export const isKpiTa = (rp: RpData, ta: string) => rp.kpi[ta] !== false;

/** Nguồn tuyển + Kênh (Nguồn 2) — bảng 10. */
export const SOURCES: { name: string; channel: 'TA Hunt' | 'Job Portal' | 'Refer' | 'Vendor' }[] = [
  { name: 'Networking', channel: 'TA Hunt' },
  { name: 'TopCV - Job Post (Free)', channel: 'Job Portal' },
  { name: 'TopCV - Job Post (Paid)', channel: 'Job Portal' },
  { name: 'Synodus Web', channel: 'Job Portal' },
  { name: 'VNW - Job Post', channel: 'Job Portal' },
  { name: 'Linkedin - Acting Sourcing', channel: 'TA Hunt' },
  { name: 'TopCV - CV Search', channel: 'TA Hunt' },
  { name: 'VNW - CV Search', channel: 'TA Hunt' },
  { name: 'Refer - Rewarded', channel: 'Refer' },
  { name: 'Refer - Non-Rewarded', channel: 'Refer' },
  { name: 'Refer - Forwarded to HCNS', channel: 'Refer' },
  { name: 'Headhunt', channel: 'Vendor' },
  { name: 'Vendor', channel: 'Vendor' },
  { name: 'Facebook', channel: 'TA Hunt' },
  { name: 'JobsGO - Job Post', channel: 'Job Portal' },
  { name: 'Other', channel: 'TA Hunt' },
];
/** Nguồn tính TA tự tìm kiếm (bảng 5, bảng 10) — gồm cả Other (D-6). */
export const TA_HUNT_SOURCES = ['Networking', 'Linkedin - Acting Sourcing', 'TopCV - CV Search', 'VNW - CV Search', 'Facebook', 'Other'];
export const isTaHunt = (source: string) => TA_HUNT_SOURCES.includes(source);

export const LEVELS = ['Intern', 'Fresher', 'Junior', 'Middle', 'Senior', 'Lead', 'Manager', 'Head'];
export const SKILLS = ['Java', '.NET', 'NodeJS', 'ReactJS', 'Mobile', 'Tester', 'BA', 'DevOps', 'Data', 'UI/UX', 'PM', 'PMO', 'Accountant', 'HR'];
const SENIOR_LEVEL_WORDS = ['senior', 'lead', 'manager', 'director', 'head', 'chief', 'c-level', 'clevel'];
const SENIOR_SKILLS = ['pm', 'pmo'];
/** Senior+: Level Senior trở lên HOẶC Skill PM / PMO kể cả Junior / Middle (D-14). */
export const isSeniorPlus = (level: string, skill: string) =>
  SENIOR_LEVEL_WORDS.some((w) => level.toLowerCase().replace(/\s/g, '').includes(w.replace(/\s/g, ''))) || SENIOR_SKILLS.includes(skill.trim().toLowerCase());

// ==========================================================================
// Kiểu dữ liệu
// ==========================================================================
export interface TaJob {
  id: string;
  code: string;
  block: string;
  position: string;
  skill: string;
  level: string;
  staffing: boolean;
  status: RequestStatus;
  taPics: string[];
  /** Ngày nhận yêu cầu — mốc đầu của Time to Fill / Time to Start (D-36). */
  dateReceived: string;
  deadline: string;
  // @an-giao-dien TRƯỜNG: Dashboard team TA — ngày kết thúc yêu cầu (giả lập), không hiện ở đâu, không dùng trong công thức.
  endDate: string;
  headcount: number;
}
export type ProbationResult = '' | 'Probation' | 'OfficialEmployee' | 'LeftInProbation';
export interface TaCand {
  id: string;
  code: string;
  fullName: string;
  jobId: string;
  /** TA Owner — người gán UV vào request, cột TA Owner ở danh sách ứng viên (D-42). */
  ta: string;
  /** TA nhập UV lên IMIS — trường "TA Input" ở Quản lý ứng viên; CV Input mới tính cho người này (D-35). */
  taInput: string;
  source: string;
  stage: Stage;
  inputDate: string;
  applyDate: string;
  taScreenDate: string;
  hmScreenDate: string;
  interviewDate: string;
  offerDate: string;
  /** Thời gian tính 1 — ngày TA gửi thông tin onboard sang HCNS (Time_Offer Response). */
  acceptDate: string;
  /** Thời gian tính 2 — ngày onboard thực tế. */
  onboardDate: string;
  probation: ProbationResult;
  /** Ngày có kết quả thử việc (ký chính thức / nghỉ) — mốc tính % Pass TV (D-21). */
  probationDate: string;
}
export interface RpData {
  /** điểm[TA][yyyy-MM] */
  points: Record<string, Record<string, number>>;
  /** chỉ tiêu RP cả năm[TA][yyyy] */
  target: Record<string, Record<string, number>>;
  /** TA có tính KPI không (false = không tính) */
  kpi: Record<string, boolean>;
}

// ==========================================================================
// Sinh dữ liệu (PRNG tất định)
// ==========================================================================
const mulberry = (seed: number) => () => {
  seed |= 0;
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
export const addDays = (d: string, n: number) => {
  const x = new Date(Date.UTC(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8, 10) + n));
  return x.toISOString().slice(0, 10);
};

const SURNAMES = ['Nguyễn', 'Trần', 'Lê', 'Phạm', 'Hoàng', 'Vũ', 'Đặng', 'Bùi', 'Đỗ', 'Ngô', 'Dương', 'Lý'];
const MIDDLES = ['Minh', 'Thu', 'Quốc', 'Hải', 'Ngọc', 'Gia', 'Bảo', 'Thanh', 'Đức', 'Phương', 'Hoài', 'Khánh'];
const GIVENS = ['An', 'Bình', 'Cường', 'Dũng', 'Giang', 'Hà', 'Khánh', 'Linh', 'Mai', 'Nam', 'Phúc', 'Quân', 'Sơn', 'Trang', 'Việt', 'Yến'];
const POSITION_OF: Record<string, string> = {
  Java: 'Software Developer', '.NET': 'Software Developer', NodeJS: 'Software Developer', ReactJS: 'Frontend Developer', Mobile: 'Mobile Developer',
  Tester: 'Tester', BA: 'Business Analyst', DevOps: 'DevOps Engineer', Data: 'Data Engineer', 'UI/UX': 'Product Designer', PM: 'Project Manager',
  PMO: 'PMO', Accountant: 'Accountant', HR: 'HR Executive',
};
/** Trọng số nguồn (ưu tiên Facebook, TopCV Free, Networking, Refer…). */
const SOURCE_W = [10, 20, 1, 2, 1, 5, 3, 1, 6, 8, 1, 1, 1, 30, 1, 2];
/** Khối lượng CV / job theo TA (SenNT, NhuPTK ít job). */
const TA_JOBS: Record<string, number> = { HienNPM: 10, MenTT: 11, LyTH1: 12, XuanDTT: 13, HangLT: 10, HungNV4: 14, SenNT: 4, NhuPTK: 4 };

const pick = <T,>(r: () => number, xs: T[]) => xs[Math.floor(r() * xs.length)];
const pickW = <T,>(r: () => number, xs: T[], w: number[]) => {
  const total = w.reduce((a, b) => a + b, 0);
  let x = r() * total;
  for (let i = 0; i < xs.length; i++) if ((x -= w[i]) < 0) return xs[i];
  return xs[xs.length - 1];
};

/** Vòng UV dừng ở mức sâu d (0 = mới nhập … 7 = Onboarded). */
const STAGE_AT: Stage[][] = [
  ['New', 'Not Interested'],
  ['Applied', 'TA Screen_Consider', 'TA Screen_Rejected', 'TA Screen_Rejected', 'Pending'],
  ['TA Screen_Passed', 'HM Screen_Rejected', 'HM Screen_Rejected'],
  ['HM Screen_Passed', 'Intv 1_Schedule', 'Intv 1_Failed', 'Intv 1_Failed', 'Intv 2_Failed'],
  ['Intv 1_Passed', 'Intv 2_Schedule', 'Intv 2_Passed', 'Intv Pass _ No Offer'],
  ['Offering', 'Offer Rejected', 'Offer Rejected'],
  ['Offer Accepted', 'Offer Accepted', 'Offer Accepted', 'Cancelled Onboard'],
  ['Onboarded'],
];
/** Tỷ lệ qua vòng: apply, pass TA, pass HM, pass interview, offer, accepted, onboard. */
const PASS = [0.88, 0.36, 0.6, 0.46, 0.86, 0.83, 0.97];

export const generateTaData = (today = todayIso()): { jobs: TaJob[]; cands: TaCand[]; rp: RpData } => {
  const r = mulberry(20261215);
  const jobs: TaJob[] = [];
  const cands: TaCand[] = [];
  let jn = 0;
  let cn = 0;
  for (const ta of TA_ORDER) {
    for (let k = 0; k < TA_JOBS[ta]; k++) {
      jn++;
      const skill = pickW(r, SKILLS, [8, 7, 5, 5, 4, 7, 5, 3, 3, 2, 3, 2, 2, 1]);
      const level = pickW(r, LEVELS, [1, 3, 6, 7, 6, 2, 1, 1]);
      const block = pick(r, BLOCKS).name;
      const staffing = block === 'Khối Staffing' || r() < 0.12;
      // Ngày nhận rải 10/2025 → 12/2026
      const recv = addDays('2025-10-01', Math.floor(r() * 435));
      const deadline = r() < 0.06 ? '' : addDays(recv, 45 + Math.floor(r() * 90));
      // ~20% job có 2 TA PIC; số theo job tính cho người thứ nhất (D-32)
      const pic2 = r() < 0.2 ? pick(r, TA_ORDER) : '';
      const taPics = pic2 && pic2 !== ta ? [ta, pic2] : [ta];
      const short = BLOCKS.find((b) => b.name === block)?.shortName || 'NA';
      const job: TaJob = {
        id: `tj${jn}`, code: `R-${recv.slice(0, 4)}-${short}-${String(300 + jn)}`, block, position: POSITION_OF[skill] || 'Software Developer', skill, level, staffing,
        status: 'Đang tuyển', taPics, dateReceived: recv, deadline, endDate: '', headcount: 1,
      };
      // UV của job
      const nCv = Math.max(6, Math.round((18 + r() * 34) * (ta === 'SenNT' || ta === 'NhuPTK' ? 0.8 : 1)));
      const jc: TaCand[] = [];
      for (let i = 0; i < nCv; i++) {
        cn++;
        const input = addDays(recv, Math.floor(r() * 50));
        if (input > today) continue;
        let depth = 0;
        while (depth < 7 && r() < PASS[depth]) depth++;
        const c: TaCand = {
          id: `tc${cn}`, code: `UV${String(10000 + cn).padStart(5, '0')}`,
          fullName: `${pick(r, SURNAMES)} ${pick(r, MIDDLES)} ${pick(r, GIVENS)}`, jobId: job.id, ta: pick(r, taPics),
          taInput: r() < 0.9 ? pick(r, taPics) : pick(r, TA_ORDER), source: pickW(r, SOURCES.map((s) => s.name), SOURCE_W),
          stage: 'New', inputDate: input, applyDate: '', taScreenDate: '', hmScreenDate: '', interviewDate: '', offerDate: '', acceptDate: '', onboardDate: '', probation: '', probationDate: '',
        };
        if (cn % 89 === 0) c.ta = ''; // chưa có TA Owner ⇒ dòng Khác (D-33)
        // Mốc ngày — dừng sớm nếu mốc rơi sau hôm nay
        const steps: [keyof TaCand, number, number][] = [
          ['applyDate', 0, 3], ['taScreenDate', 1, 6], ['hmScreenDate', 2, 8], ['interviewDate', 3, 10], ['offerDate', 2, 9], ['acceptDate', 1, 5],
        ];
        let d = input;
        let reached = 0;
        for (let s = 0; s < Math.min(depth, 6); s++) {
          const [key, lo, span] = steps[s];
          const next = addDays(d, lo + Math.floor(r() * span));
          if (next > today) break;
          (c[key] as string) = next;
          d = next;
          reached = s + 1;
        }
        if (depth === 7 && reached === 6) {
          const onb = addDays(d, 14 + Math.floor(r() * 32));
          if (onb <= today) {
            c.onboardDate = onb;
            reached = 7;
          }
        }
        c.stage = reached >= 7 ? 'Onboarded' : reached === 6 ? 'Offer Accepted' : pick(r, STAGE_AT[Math.min(reached, depth)]);
        if (reached === 6 && depth === 6) c.stage = pick(r, STAGE_AT[6]);
        // Thiếu mốc ngày (dữ liệu nhập thiếu) ~4% — không tính vào Time in stage
        if (r() < 0.04 && c.hmScreenDate) c.taScreenDate = '';
        // Kết quả thử việc: onboard ≥ 60 ngày
        if (c.onboardDate) c.probation = diffDays(c.onboardDate, today) >= 60 ? (r() < 0.83 ? 'OfficialEmployee' : 'LeftInProbation') : 'Probation';
        if (c.probation === 'OfficialEmployee' || c.probation === 'LeftInProbation') c.probationDate = addDays(c.onboardDate, 60);
        jc.push(c);
      }
      // Trạng thái job theo số đã tuyển
      const hired = jc.filter((c) => c.stage === 'Offer Accepted' || c.stage === 'Onboarded').length;
      const age = diffDays(recv, today);
      const roll = r();
      const lastAccept = jc.map((c) => c.acceptDate).filter(Boolean).sort().pop();
      if (age > 120 && roll < 0.9) {
        job.status = hired > 0 ? 'Hoàn thành' : 'Hủy';
        job.headcount = Math.max(1, hired);
        job.endDate = lastAccept || addDays(recv, 60);
      } else if (age > 120 && roll < 0.95) {
        job.status = 'Tạm dừng';
        job.headcount = hired + 1;
        job.endDate = addDays(recv, 45);
      } else if (age < 7 && roll < 0.5) {
        job.status = 'Chờ phê duyệt';
        job.headcount = 1 + Math.floor(r() * 2);
      } else if (hired > 0 && roll < 0.3) {
        job.status = 'Chờ nhận việc';
        job.headcount = hired;
        job.endDate = lastAccept || '';
      } else {
        job.status = 'Đang tuyển';
        job.headcount = hired + 1 + Math.floor(r() * 3);
      }
      jobs.push(job);
      cands.push(...jc);
    }
  }
  // Điểm RP (TAM nhập) — 2026 theo file mẫu, 2025 sinh ngẫu nhiên
  const RP_2026: Record<string, (number | null)[]> = {
    HienNPM: [65, 195, 65, null, 95, 135, 140, 50, null, 55, null, null],
    MenTT: [65, null, 225, 60, 105, 50, null, 190, null, 120, 55, 45],
    LyTH1: [null, 120, null, 45, 210, 130, 70, 95, 50, null, null, null],
    XuanDTT: [null, null, 70, 65, 50, 50, 70, 60, 125, 45, 45, 60],
    HangLT: [55, null, 70, null, 65, 45, 65, 140, 200, 55, 55, null],
    HungNV4: [70, 50, 50, 60, 50, 95, null, 95, 100, 105, 55, 65],
    SenNT: [null, 60, 100, null, null, null, null, null, null, 50, null, null],
    NhuPTK: [null, 65, null, 55, null, 110, 60, null, null, null, 65, null],
  };
  const rp: RpData = { points: {}, target: {}, kpi: {} };
  for (const ta of TA_ORDER) {
    rp.points[ta] = {};
    RP_2026[ta].forEach((v, i) => v != null && (rp.points[ta][`2026-${String(i + 1).padStart(2, '0')}`] = v));
    for (let m = 1; m <= 12; m++) if (r() < 0.6) rp.points[ta][`2025-${String(m).padStart(2, '0')}`] = 5 * Math.round((40 + r() * 120) / 5);
    rp.kpi[ta] = !NON_KPI_TA.includes(ta);
    rp.target[ta] = rp.kpi[ta] ? { '2025': 800, '2026': 800 } : {};
  }
  return { jobs, cands, rp };
};

// ==========================================================================
// Bộ lọc
// ==========================================================================
export type TimeBasis = 1 | 2;
export const TIME_BASIS_LABEL: Record<TimeBasis, string> = {
  1: '1. Ngày TA gửi thông tin onboard sang HCNS',
  2: '2. Ngày onboard thực tế của UV',
};
export interface TaFilter {
  periodType: PeriodType;
  year: number;
  month: number;
  quarter: number;
  half: number;
  week: number;
  from: string;
  to: string;
  skill: string;
  level: string;
  staffing: '' | 'Nội bộ' | 'Staffing';
  block: string;
  ta: string;
  // @an-giao-dien LOGIC: Dashboard team TA — trạng thái yêu cầu cố định 'Đang tuyển' (D-1, D-2), không có ô lọc; chỉ hiện ở dòng meta "Trạng thái request".
  statuses: RequestStatus[];
  request: string;
  source: string;
  basis: TimeBasis;
}
export const defaultTaFilter = (today = todayIso()): TaFilter => {
  const y = +today.slice(0, 4), m = +today.slice(5, 7);
  return {
    periodType: 'Năm', year: y, month: m, quarter: Math.floor((m - 1) / 3) + 1, half: m <= 6 ? 1 : 2, week: weekOfMonth(today),
    from: iso(y, 1, 1), to: today, skill: '', level: '', staffing: '', block: '', ta: '',
    statuses: ['Đang tuyển'], request: '', source: '', basis: 1,
  };
};
/** Kỳ đang xem: Loại kỳ Năm của năm hiện tại tính đến hôm nay (như file mẫu 01/01 → 14/12). */
export const periodOf = (f: TaFilter, today = todayIso()) => {
  const p = resolvePeriod({ ...f, scope: 'Tất cả (bỏ qua kỳ)', statusGroups: [], code: '', staffing: '' } as never);
  const to = p.to > today && p.from <= today ? today : p.to;
  return { from: p.from, to, days: diffDays(p.from, to) + 1 };
};

// ==========================================================================
// Tính toán
// ==========================================================================
export const FUNNEL = ['CV Input mới', 'CV Apply', 'Pass TA Screen', 'Pass HM Screen', 'Pass Interview', 'Offer', 'Accepted', 'Onboard'] as const;
export type FunnelStep = (typeof FUNNEL)[number];
/** Trạng thái UV được đếm ở từng vòng — đúng danh sách file mẫu người dùng gửi 23/12/2026 (D-31), CV Apply bỏ Applied (D-46): không gồm UV đang đi tiếp. */
export const FUNNEL_STAGES: Record<Exclude<FunnelStep, 'CV Input mới'>, Stage[]> = {
  'CV Apply': ['TA Screen_Rejected', 'HM Screen_Rejected', 'Intv 1_Failed', 'Intv 2_Failed', 'Intv Pass _ No Offer', 'Offer Rejected', 'Cancelled Onboard', 'Onboarded', 'Pending'],
  'Pass TA Screen': ['HM Screen_Rejected', 'Intv 1_Failed', 'Intv 2_Failed', 'Intv Pass _ No Offer', 'Offer Rejected', 'Cancelled Onboard', 'Onboarded'],
  'Pass HM Screen': ['Intv 1_Failed', 'Intv 2_Failed', 'Intv Pass _ No Offer', 'Offer Rejected', 'Cancelled Onboard', 'Onboarded'],
  'Pass Interview': ['Intv Pass _ No Offer', 'Offer Rejected', 'Cancelled Onboard', 'Onboarded'],
  Offer: ['Offer Rejected', 'Cancelled Onboard', 'Onboarded'],
  Accepted: ['Cancelled Onboard', 'Onboarded'],
  Onboard: ['Onboarded'],
};
/** Bảng 7 cột Tổng CV đã xử lý (D-43): cùng danh sách với CV Apply (D-46). */
export const PROCESSED_STAGES: Stage[] = FUNNEL_STAGES['CV Apply'];
export const STAGE_STEPS = [
  { key: 'apply', label: 'Apply → TA Screen', from: 'applyDate', to: 'taScreenDate' },
  { key: 'ta', label: 'TA Screen → HM Screen', from: 'taScreenDate', to: 'hmScreenDate' },
  { key: 'hm', label: 'HM Screen → Interview', from: 'hmScreenDate', to: 'interviewDate' },
  { key: 'intv', label: 'Interview → Offer', from: 'interviewDate', to: 'offerDate' },
  { key: 'offer', label: 'Offer → Accept', from: 'offerDate', to: 'acceptDate' },
  { key: 'accept', label: 'Accept → Onboard', from: 'acceptDate', to: 'onboardDate' },
] as const;

export interface Avg {
  value: number | null;
  n: number;
  sum: number;
  ids: string[];
}
const avg = (pairs: { id: string; v: number }[]): Avg => {
  const sum = pairs.reduce((a, p) => a + p.v, 0);
  return { value: pairs.length ? sum / pairs.length : null, n: pairs.length, sum, ids: pairs.map((p) => p.id) };
};
export const ratio = (n: number, d: number) => (d > 0 ? n / d : null);

export interface JobShare {
  job: TaJob;
  remaining: number;
  progress: string;
  senior: boolean;
}
export interface TaWork {
  jobs: JobShare[];
  jobCount: number;
  need: number;
  remain: number;
  remainSenior: number;
  overdueJobs: number;
  overdueRemain: number;
  nearJobs: number;
  nearRemain: number;
}

export interface DashResult {
  period: { from: string; to: string; days: number };
  months: string[]; // yyyy-MM của năm đang chọn
  jobOf: (id: string) => TaJob | undefined;
  /** UV / job sau bộ lọc thuộc tính */
  cands: TaCand[];
  jobs: TaJob[];
  hiredDate: (c: TaCand) => string;
  isHired: (c: TaCand) => boolean;
  inPeriod: (d: string) => boolean;
  // bảng 2
  work: Record<string, TaWork>;
  workTotal: TaWork;
  // bảng 3–6 (UV), theo TA và tháng
  hiredList: TaCand[]; // HC Hired trong kỳ
  hiredYear: TaCand[]; // HC Hired trong năm đang chọn
  probList: TaCand[]; // UV đã có kết quả TV, ngày tính trong kỳ
  probYear: TaCand[];
  // bảng 7–9: UV có InputDate trong kỳ
  inputList: TaCand[];
  /** CV Input mới: UV nhập trong kỳ, ô lọc TA so với TA Input thay vì TA Owner (D-35). */
  cvInputList: TaCand[];
  funnelOf: (list: TaCand[], step: FunnelStep) => TaCand[];
  stageAvg: (list: TaCand[], step: (typeof STAGE_STEPS)[number]) => Avg;
  timeToHire: (list: TaCand[]) => Avg;
  // bảng 10
  sourceYear: TaCand[];
  sourceList: TaCand[];
}

export const computeDash = (data: { jobs: TaJob[]; cands: TaCand[] }, f: TaFilter, today = todayIso()): DashResult => {
  const period = periodOf(f, today);
  const inPeriod = (d: string) => !!d && d >= period.from && d <= period.to;
  const year = String(f.year);
  const months = Array.from({ length: 12 }, (_, i) => `${year}-${String(i + 1).padStart(2, '0')}`);
  const jobMap = new Map(data.jobs.map((j) => [j.id, j]));
  const jobOf = (id: string) => jobMap.get(id);
  const req = f.request.trim().toLowerCase();
  const jobOk = (j: TaJob) =>
    (!f.skill || j.skill === f.skill) &&
    (!f.level || j.level === f.level) &&
    (!f.staffing || (f.staffing === 'Staffing') === j.staffing) &&
    (!f.block || j.block === f.block) &&
    (!req || j.code.toLowerCase().includes(req));
  // Trạng thái request chỉ áp cho phần tính theo job (bảng 2, thẻ HC còn thiếu / % Overdue) — không áp cho bảng UV 3–10
  const statusOk = (j: TaJob) => f.statuses.length === 0 || f.statuses.includes(j.status);
  const jobs = data.jobs.filter((j) => jobOk(j) && statusOk(j) && (!f.ta || j.taPics[0] === f.ta));
  const okJob = new Set(data.jobs.filter(jobOk).map((j) => j.id));
  /** Chưa lọc TA — dùng cho bảng 10 (D-44). */
  const candsTeam = data.cands.filter((c) => okJob.has(c.jobId) && (!f.source || c.source === f.source));
  const cands = candsTeam.filter((c) => !f.ta || c.ta === f.ta);

  // HC Hired: TG tính 1 = Offer Accepted + Onboarded theo ngày gửi thông tin onboard; TG tính 2 = Onboarded theo ngày onboard
  const isHired = (c: TaCand) => (f.basis === 1 ? c.stage === 'Offer Accepted' || c.stage === 'Onboarded' : c.stage === 'Onboarded');
  const hiredDate = (c: TaCand) => (f.basis === 1 ? c.acceptDate : c.onboardDate);
  const hiredTeam = candsTeam.filter((c) => isHired(c) && hiredDate(c));
  const hiredAll = hiredTeam.filter((c) => !f.ta || c.ta === f.ta);
  const hiredList = hiredAll.filter((c) => inPeriod(hiredDate(c)));
  const hiredYear = hiredAll.filter((c) => hiredDate(c).startsWith(year));
  // Pass TV theo ngày có kết quả thử việc (D-21) — không phụ thuộc Thời gian tính
  const probAll = cands.filter((c) => c.probationDate);

  // Bảng 2 — job Đang tuyển (D-1) tại thời điểm hiện tại; job có 2 TA PIC thì tính cho người thứ nhất (D-32)
  const hiredOfJob = (j: TaJob) => data.cands.filter((c) => c.jobId === j.id && (c.stage === 'Offer Accepted' || c.stage === 'Onboarded')).length;
  const open = jobs;
  const emptyWork = (): TaWork => ({ jobs: [], jobCount: 0, need: 0, remain: 0, remainSenior: 0, overdueJobs: 0, overdueRemain: 0, nearJobs: 0, nearRemain: 0 });
  const work: Record<string, TaWork> = Object.fromEntries([...TA_ORDER, OTHER_TA].map((t) => [t, emptyWork()]));
  const workTotal = emptyWork();
  const addShare = (w: TaWork, s: JobShare) => {
    w.jobs.push(s);
    w.jobCount += 1;
    w.need += s.job.headcount;
    w.remain += s.remaining;
    if (s.senior) w.remainSenior += s.remaining;
    if (s.progress === 'Overdue') (w.overdueJobs += 1), (w.overdueRemain += s.remaining);
    if (s.progress === 'Near Deadline') (w.nearJobs += 1), (w.nearRemain += s.remaining);
  };
  open.forEach((j) => {
    const base = { job: j, remaining: Math.max(0, j.headcount - hiredOfJob(j)), progress: progressOf(j as never, today), senior: isSeniorPlus(j.level, j.skill) };
    addShare(work[TA_LIST.includes(j.taPics[0]) ? j.taPics[0] : OTHER_TA], base);
    addShare(workTotal, base);
  });

  const inputList = cands.filter((c) => inPeriod(c.inputDate));
  const cvInputList = data.cands.filter((c) => okJob.has(c.jobId) && (!f.ta || c.taInput === f.ta) && (!f.source || c.source === f.source) && inPeriod(c.inputDate));
  const funnelOf = (list: TaCand[], step: FunnelStep) => (step === 'CV Input mới' ? list : list.filter((c) => FUNNEL_STAGES[step].includes(c.stage)));
  const stageAvg = (list: TaCand[], st: (typeof STAGE_STEPS)[number]) =>
    avg(list.filter((c) => c[st.from] && c[st.to]).map((c) => ({ id: c.id, v: diffDays(c[st.from] as string, c[st.to] as string) })));
  const timeToHire = (list: TaCand[]) =>
    avg(list.filter((c) => c.acceptDate && jobOf(c.jobId)?.dateReceived).map((c) => ({ id: c.id, v: diffDays(jobOf(c.jobId)!.dateReceived, c.acceptDate) })));

  return {
    period, months, jobOf, cands, jobs, hiredDate, isHired, inPeriod,
    work, workTotal, hiredList, hiredYear,
    probList: probAll.filter((c) => inPeriod(c.probationDate)), probYear: probAll.filter((c) => c.probationDate.startsWith(year)),
    inputList, cvInputList, funnelOf, stageAvg, timeToHire,
    sourceYear: hiredTeam.filter((c) => hiredDate(c).startsWith(year)), sourceList: hiredTeam.filter((c) => inPeriod(hiredDate(c))),
  };
};

/** CV Input mới ghi nhận cho TA Input (D-35). */
export const byTaInput = (list: TaCand[], ta: string) => list.filter((c) => (ta === OTHER_TA ? !TA_LIST.includes(c.taInput) : c.taInput === ta));
/** Các số theo UV còn lại ghi nhận cho TA Owner (D-26); chỉ biểu đồ SL còn phải tuyển và bảng 2 theo TA PIC của job. */
export const byTa = (list: TaCand[], ta: string) => list.filter((c) => (ta === OTHER_TA ? !TA_LIST.includes(c.ta) : c.ta === ta));
