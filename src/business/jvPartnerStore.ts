/**
 * Danh mục Đơn vị liên doanh (anh Nam chốt 15/12/2026).
 *
 *  - Dùng cho hợp đồng liên doanh: ô "Đơn vị liên doanh" ở popup Cập nhật ký hợp đồng
 *    (màn Quản lý hợp đồng và khung Hợp đồng của Dự án kinh doanh).
 *  - Chỉ 1 trường: Tên đơn vị (bắt buộc, không trùng — so sánh bỏ dấu cách thừa, không phân biệt hoa thường).
 *  - Tạo mới ngay tại popup hợp đồng (chọn "+ Thêm đơn vị mới" trong ô chọn).
 *  - Dữ liệu mẫu giả lập (tên hư cấu), lưu localStorage của trình duyệt.
 */
import { useSyncExternalStore } from 'react';

export interface JvPartner {
  id: string;
  name: string;
  createdAt: string;
  createdBy: string;
}

/** Một dòng liên doanh của hợp đồng: đơn vị + % giá trị hợp đồng của đơn vị đó. */
export interface JvShare {
  id: string;
  partnerId: string;
  /** % giá trị hợp đồng (0 < % < 100, tối đa 2 chữ số thập phân). */
  pct: number;
}

const KEY = 'proto-jv-partners-v1';
const SEED: JvPartner[] = [
  { id: 'jv1', name: 'Công ty CP Giải pháp Số Mẫu A', createdAt: '2026-11-02T09:00', createdBy: 'Hệ thống (dữ liệu mẫu)' },
  { id: 'jv2', name: 'Công ty TNHH Kỹ thuật Mẫu B', createdAt: '2026-11-02T09:00', createdBy: 'Hệ thống (dữ liệu mẫu)' },
  { id: 'jv3', name: 'Công ty CP Hạ tầng Mẫu C', createdAt: '2026-11-02T09:00', createdBy: 'Hệ thống (dữ liệu mẫu)' },
];

const load = (): JvPartner[] => {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const v = JSON.parse(raw);
      if (Array.isArray(v)) return v;
    }
  } catch {
    /* trình duyệt chặn lưu trữ ⇒ dùng dữ liệu mẫu */
  }
  return SEED;
};
let S: JvPartner[] = load();
const SUBS = new Set<() => void>();
const save = () => {
  try {
    localStorage.setItem(KEY, JSON.stringify(S));
  } catch {
    /* bỏ qua */
  }
  SUBS.forEach((f) => f());
};

export const useJvPartners = () => useSyncExternalStore((cb) => (SUBS.add(cb), () => void SUBS.delete(cb)), () => S);

const norm = (s: string) => s.trim().replace(/\s+/g, ' ').toLowerCase();
export const jvName = (id: string) => S.find((p) => p.id === id)?.name || '';

/** Kiểm tra tên trước khi thêm: trả về lỗi hoặc ''. */
export const jvNameError = (name: string) => {
  if (!name.trim()) return 'Nhập tên đơn vị liên doanh';
  if (S.some((p) => norm(p.name) === norm(name))) return 'Đơn vị này đã có trong danh mục';
  return '';
};

/** Thêm đơn vị vào danh mục; trả về id mới ('' nếu tên không hợp lệ / trùng). */
export const addJvPartner = (name: string, by: string): string => {
  if (jvNameError(name)) return '';
  const p: JvPartner = { id: `jv${Date.now().toString(36)}`, name: name.trim().replace(/\s+/g, ' '), createdAt: new Date().toISOString().slice(0, 16), createdBy: by };
  S = [...S, p];
  save();
  return p.id;
};

/** Tổng % các đơn vị liên doanh; phần công ty mình = 100 − tổng. */
export const jvTotalPct = (rows: JvShare[] = []) => Math.round(rows.reduce((s, r) => s + (r.pct || 0), 0) * 100) / 100;
