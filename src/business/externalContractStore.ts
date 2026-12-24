/**
 * Hợp đồng ngoài dự án (anh Nam chốt 15/12/2026) — màn Quản lý hợp đồng.
 *
 *  - Hợp đồng công ty tự quản lý, KHÔNG gắn dự án nào ở Danh sách dự án kinh doanh (thuê văn phòng, dịch vụ, mua sắm,
 *    hợp đồng bán ra không qua dự án…).
 *  - Loại hợp đồng: Bán ra (đối tác = khách hàng) / Mua vào (đối tác = nhà cung cấp).
 *  - Thông tin chung: Số HĐ, Tên / nội dung, Đối tác, Ngày ký, Giá trị, Thời hạn, Khối (không bắt buộc), File.
 *  - Theo dõi thêm: mốc nghiệm thu / thanh toán (tự nhập), phụ lục điều chỉnh, liên danh.
 *  - Xoá: bắt buộc lý do, xoá mềm (ẩn khỏi danh sách), ghi lịch sử.
 *  - Không đối chiếu Công nợ phải thu (không có mã dự án). Không vào báo cáo / mục tiêu của dự án.
 *  - Dữ liệu mẫu giả lập (tên hư cấu), lưu localStorage của trình duyệt; file đính kèm chỉ giữ trong phiên.
 */
import { useSyncExternalStore } from 'react';
import type { BizAddendum, BizAttachment } from './BusinessProjectContext';
import type { PakdMilestone } from './pakd';
import type { JvShare } from './jvPartnerStore';
import { dmy, effectiveOf } from './contractStore';

export type ExtKind = 'Bán ra' | 'Mua vào';
export const EXT_KINDS: ExtKind[] = ['Bán ra', 'Mua vào'];

export interface ExtHistory {
  at: string;
  by: string;
  action: string;
  detail: string;
}

export interface ExtContract {
  id: string;
  kind: ExtKind;
  number: string;
  /** Tên / nội dung hợp đồng. */
  title: string;
  /** Đối tác: khách hàng (Bán ra) / nhà cung cấp (Mua vào). */
  partner: string;
  signDate: string;
  value: number;
  from: string;
  to: string;
  /** Khối phụ trách (không bắt buộc). */
  division: string;
  note: string;
  files: BizAttachment[];
  addenda: BizAddendum[];
  milestones: PakdMilestone[];
  jointVenture: boolean;
  jvShares: JvShare[];
  createdAt: string;
  createdBy: string;
  updatedAt: string;
  updatedBy: string;
  deletedAt?: string;
  deletedBy?: string;
  deleteReason?: string;
  history: ExtHistory[];
}
export type ExtDraft = Omit<ExtContract, 'id' | 'createdAt' | 'createdBy' | 'updatedAt' | 'updatedBy' | 'deletedAt' | 'deletedBy' | 'deleteReason' | 'history'>;

const KEY = 'proto-ext-contracts-v1';
const SYS = 'Hệ thống (dữ liệu mẫu)';
const ms = (id: string, name: string, month: string, percent: number, condition: string): PakdMilestone => ({ id, name, month, percent, payRate: 100, submitMonth: month, condition, waitDays: 15 });
const SEED: ExtContract[] = [
  {
    id: 'ext-1',
    kind: 'Mua vào',
    number: 'HĐTVP-01/2026',
    title: 'Thuê văn phòng tầng 8 toà nhà Mẫu',
    partner: 'Công ty TNHH Bất động sản Mẫu E',
    signDate: '2026-01-05',
    value: 1_440_000_000,
    from: '2026-01-15',
    to: '2027-01-14',
    division: '',
    note: 'Thanh toán theo quý, đặt cọc 3 tháng.',
    files: [],
    addenda: [{ id: 'ext-1-pl1', number: 'PL01', signDate: '2026-06-20', content: 'Bổ sung 1 phòng họp, điều chỉnh giá thuê từ tháng 7/2026', files: [] }],
    milestones: [ms('ext-1-m1', 'Thanh toán quý I', '2026-01', 25, 'Hoá đơn quý I'), ms('ext-1-m2', 'Thanh toán quý II', '2026-04', 25, 'Hoá đơn quý II'), ms('ext-1-m3', 'Thanh toán quý III', '2026-07', 25, 'Hoá đơn quý III'), ms('ext-1-m4', 'Thanh toán quý IV', '2026-10', 25, 'Hoá đơn quý IV')],
    jointVenture: false,
    jvShares: [],
    createdAt: '2026-01-05T09:00:00.000Z',
    createdBy: SYS,
    updatedAt: '2026-06-20T09:00:00.000Z',
    updatedBy: SYS,
    history: [
      { at: '2026-01-05T09:00:00.000Z', by: SYS, action: 'Thêm hợp đồng', detail: 'Hợp đồng mua vào HĐTVP-01/2026 · 1,440,000,000 VNĐ' },
      { at: '2026-06-20T09:00:00.000Z', by: SYS, action: 'Sửa hợp đồng', detail: 'Thêm phụ lục PL01' },
    ],
  },
  {
    id: 'ext-2',
    kind: 'Bán ra',
    number: 'HĐDV-115/2026/AQT',
    title: 'Dịch vụ đào tạo chuyển đổi số cho cán bộ quản lý',
    partner: 'Tổng công ty Mẫu F',
    signDate: '2026-09-10',
    value: 650_000_000,
    from: '2026-10-01',
    to: '2027-03-31',
    division: 'G1',
    note: '',
    files: [],
    addenda: [],
    milestones: [ms('ext-2-m1', 'Tạm ứng', '2026-10', 30, 'Bảo lãnh tạm ứng'), ms('ext-2-m2', 'Hoàn thành khoá 1–3', '2026-12', 40, 'Biên bản nghiệm thu khoá 1–3'), ms('ext-2-m3', 'Quyết toán', '2027-03', 30, 'Biên bản nghiệm thu tổng thể')],
    jointVenture: true,
    jvShares: [{ id: 'ext-2-jv1', partnerId: 'jv2', pct: 35 }],
    createdAt: '2026-09-10T09:00:00.000Z',
    createdBy: SYS,
    updatedAt: '2026-09-10T09:00:00.000Z',
    updatedBy: SYS,
    history: [{ at: '2026-09-10T09:00:00.000Z', by: SYS, action: 'Thêm hợp đồng', detail: 'Hợp đồng bán ra HĐDV-115/2026/AQT · 650,000,000 VNĐ · liên danh 1 đơn vị' }],
  },
  {
    id: 'ext-3', kind: 'Bán ra', number: 'HĐDV-121/2026/AQT', title: 'Dịch vụ vận hành hệ thống báo cáo', partner: 'Công ty CP Mẫu G',
    signDate: '2026-02-10', value: 1_000_000_000, from: '2026-02-15', to: '2026-12-31', division: 'G1', note: '', files: [],
    addenda: [{ id: 'ext-3-pl1', number: 'PL01', signDate: '2026-11-20', content: 'Bổ sung phân hệ báo cáo, gia hạn 3 tháng', valueDelta: 200_000_000, newTo: '2027-03-31', files: [] }],
    milestones: [ms('ext-3-m1', 'Tạm ứng', '2026-03', 30, 'Bảo lãnh tạm ứng'), ms('ext-3-m2', 'Nghiệm thu giai đoạn 1', '2026-08', 40, 'Biên bản nghiệm thu giai đoạn 1'), ms('ext-3-m3', 'Quyết toán', '2027-03', 30, 'Biên bản nghiệm thu tổng thể')],
    jointVenture: false, jvShares: [], createdAt: '2026-02-10T09:00:00.000Z', createdBy: SYS, updatedAt: '2026-11-20T09:00:00.000Z', updatedBy: SYS,
    history: [{ at: '2026-02-10T09:00:00.000Z', by: SYS, action: 'Thêm hợp đồng', detail: 'Hợp đồng bán ra HĐDV-121/2026/AQT · 1,000,000,000 VNĐ' }, { at: '2026-11-20T09:00:00.000Z', by: SYS, action: 'Sửa hợp đồng', detail: 'Thêm phụ lục PL01: +200,000,000 VNĐ, hết hạn mới 31/03/2027' }],
  },
  {
    id: 'ext-4', kind: 'Mua vào', number: 'HĐMS-07/2026', title: 'Mua máy tính xách tay đợt 1', partner: 'Công ty TNHH Thiết bị Mẫu H',
    signDate: '2026-05-04', value: 480_000_000, from: '2026-05-05', to: '2026-09-30', division: '', note: '', files: [], addenda: [],
    milestones: [ms('ext-4-m1', 'Đặt cọc', '2026-05', 30, 'Đơn đặt hàng'), ms('ext-4-m2', 'Bàn giao thiết bị', '2026-08', 70, 'Biên bản bàn giao')],
    jointVenture: false, jvShares: [], createdAt: '2026-05-04T09:00:00.000Z', createdBy: SYS, updatedAt: '2026-05-04T09:00:00.000Z', updatedBy: SYS,
    history: [{ at: '2026-05-04T09:00:00.000Z', by: SYS, action: 'Thêm hợp đồng', detail: 'Hợp đồng mua vào HĐMS-07/2026 · 480,000,000 VNĐ' }],
  },
  {
    id: 'ext-5', kind: 'Mua vào', number: 'HĐDV-03/2026', title: 'Dịch vụ rà soát an toàn thông tin', partner: 'Công ty CP An toàn số Mẫu I',
    signDate: '2026-03-02', value: 150_000_000, from: '2026-03-05', to: '2026-07-31', division: '', note: '', files: [], addenda: [],
    milestones: [ms('ext-5-m1', 'Bàn giao báo cáo', '2026-07', 100, 'Biên bản bàn giao')],
    jointVenture: false, jvShares: [], createdAt: '2026-03-02T09:00:00.000Z', createdBy: SYS, updatedAt: '2026-03-02T09:00:00.000Z', updatedBy: SYS,
    history: [{ at: '2026-03-02T09:00:00.000Z', by: SYS, action: 'Thêm hợp đồng', detail: 'Hợp đồng mua vào HĐDV-03/2026 · 150,000,000 VNĐ' }],
  },
];

const load = (): ExtContract[] => {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const v = JSON.parse(raw);
      // File đính kèm chỉ giữ trong phiên: bỏ đường dẫn tạm khi nạp lại
      if (Array.isArray(v)) return [...v, ...SEED.filter((x) => !v.some((c: ExtContract) => c.id === x.id))].map((c: ExtContract) => ({ ...c, files: c.files.map((f) => ({ ...f, url: undefined })), addenda: c.addenda.map((a) => ({ ...a, files: a.files.map((f) => ({ ...f, url: undefined })) })) }));
    }
  } catch {
    /* trình duyệt chặn lưu trữ ⇒ dùng dữ liệu mẫu */
  }
  return SEED;
};
let S: ExtContract[] = load();
const SUBS = new Set<() => void>();
const commit = (next: ExtContract[]) => {
  S = next;
  try {
    localStorage.setItem(KEY, JSON.stringify(S));
  } catch {
    /* bỏ qua */
  }
  SUBS.forEach((f) => f());
};
export const useExtContracts = () => useSyncExternalStore((cb) => (SUBS.add(cb), () => void SUBS.delete(cb)), () => S);

const now = () => new Date().toISOString();
const money = (n: number) => Math.round(n || 0).toLocaleString('en-US');

/** Số HĐ đã dùng ở hợp đồng ngoài dự án khác (chưa xoá). */
export const extNumberTaken = (number: string, exceptId?: string) => S.some((c) => !c.deletedAt && c.id !== exceptId && c.number.trim().toLowerCase() === number.trim().toLowerCase());

export const extActions = {
  /** Thêm mới ⇒ trả về id. */
  add(d: ExtDraft, by: string): string {
    const at = now();
    const id = `ext-${Date.now().toString(36)}`;
    const c: ExtContract = {
      ...d,
      id,
      createdAt: at,
      createdBy: by,
      updatedAt: at,
      updatedBy: by,
      history: [{ at, by, action: 'Thêm hợp đồng', detail: `Hợp đồng ${d.kind.toLowerCase()} ${d.number} · ${money(d.value)} VNĐ${d.jointVenture ? ` · liên danh ${d.jvShares.length} đơn vị` : ''}` }],
    };
    commit([...S, c]);
    return id;
  },
  update(id: string, d: ExtDraft, by: string) {
    const at = now();
    commit(
      S.map((c) => {
        if (c.id !== id) return c;
        const parts = [
          c.number !== d.number && `số HĐ ${c.number} → ${d.number}`,
          c.kind !== d.kind && `loại ${c.kind} → ${d.kind}`,
          c.partner !== d.partner && `đối tác ${c.partner} → ${d.partner}`,
          c.value !== d.value && `giá trị ${money(c.value)} → ${money(d.value)}`,
          (c.from !== d.from || c.to !== d.to) && 'thời hạn',
          c.signDate !== d.signDate && 'ngày ký',
          c.addenda.length !== d.addenda.length ? `phụ lục ${c.addenda.length} → ${d.addenda.length}` : JSON.stringify(c.addenda) !== JSON.stringify(d.addenda) && 'nội dung phụ lục',
          (() => {
            const a = effectiveOf(c.value, c.to, c.addenda);
            const b = effectiveOf(d.value, d.to, d.addenda);
            return c.addenda.length + d.addenda.length > 0 && (a.value !== b.value || a.to !== b.to) && `sau phụ lục: ${money(a.value)} → ${money(b.value)} VNĐ, hết hạn ${dmy(a.to)} → ${dmy(b.to)}`;
          })(),
          JSON.stringify(c.milestones) !== JSON.stringify(d.milestones) && 'mốc nghiệm thu / thanh toán',
          (c.jointVenture !== d.jointVenture || JSON.stringify(c.jvShares) !== JSON.stringify(d.jvShares)) && 'liên danh',
          c.title !== d.title && 'tên / nội dung',
        ].filter(Boolean);
        return { ...c, ...d, updatedAt: at, updatedBy: by, history: [...c.history, { at, by, action: 'Sửa hợp đồng', detail: parts.length ? parts.join('; ') : 'Lưu, không đổi thông tin chính' }] };
      }),
    );
  },
  /** Xoá mềm, bắt buộc lý do. */
  remove(id: string, reason: string, by: string) {
    const at = now();
    commit(S.map((c) => (c.id === id ? { ...c, deletedAt: at, deletedBy: by, deleteReason: reason, history: [...c.history, { at, by, action: 'Xoá hợp đồng', detail: `Lý do: ${reason}` }] } : c)));
  },
};
