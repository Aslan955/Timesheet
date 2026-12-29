/**
 * Phạt submit muộn / duyệt muộn của Timesheet V3 (quy chế 01/2027, người dùng chốt 25/12/2026).
 *  - Đã nộp phạt: đánh dấu từng lần muộn (người ta có thể nộp dần), hoặc tick cả dòng của một người.
 *  - Xoá / khôi phục từng lần muộn: bắt buộc lý do, lưu lịch sử.
 *  Dùng chung cho tab Report muộn và Tổng hợp công (cảnh báo chưa nộp phạt). Lưu localStorage (prototype).
 */
import { useSyncExternalStore } from 'react';

export interface FineLog { act: 'xoá' | 'khôi phục'; by: string; at: string; reason: string }
interface State {
  paid: Record<string, string>; // id lần muộn → lúc đánh dấu ('' = đã bỏ đánh dấu); dữ liệu mẫu dùng `${người}|${tháng}` cho cả tháng
  history: Record<string, FineLog[]>; // id lần muộn → lịch sử
}
const KEY = 'imis_ts3_late_fine_v3';
/** Mẫu: phạt tháng 10/2026 mọi người đã nộp, trừ 3 người. */
const seed = (): State => ({
  paid: Object.fromEntries(Array.from({ length: 19 }, (_, i) => `u${i + 1}`).filter((u) => !['u1', 'u7', 'u10'].includes(u)).map((u) => [`${u}|2026-10`, '2026-11-20T10:00'])),
  history: {},
});
const load = (): State => {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) return JSON.parse(raw) as State;
  } catch {
    /* trình duyệt chặn lưu ⇒ dùng dữ liệu mẫu */
  }
  return seed();
};
let S: State = load();
const SUBS = new Set<() => void>();
const set = (s: State) => {
  S = s;
  try {
    localStorage.setItem(KEY, JSON.stringify(S));
  } catch {
    /* bỏ qua */
  }
  SUBS.forEach((cb) => cb());
};
export const useFines = () => useSyncExternalStore((cb) => (SUBS.add(cb), () => void SUBS.delete(cb)), () => S);
interface PaidRef { id: string; who: string; from: string }
/** Lúc đánh dấu đã nộp phạt của 1 lần muộn; trống = chưa nộp. */
export const paidAt = (s: State, x: PaidRef): string => s.paid[x.id] ?? s.paid[`${x.who}|${x.from.slice(0, 7)}`] ?? '';
export const setPaid = (list: PaidRef[], at: string) => set({ ...S, paid: { ...S.paid, ...Object.fromEntries(list.map((x) => [x.id, at])) } });
export const addFineLog = (id: string, log: FineLog) => set({ ...S, history: { ...S.history, [id]: [...(S.history[id] || []), log] } });
/** Lần muộn đang bị xoá (thao tác gần nhất là xoá). */
export const isRemoved = (s: State, id: string) => s.history[id]?.[s.history[id].length - 1]?.act === 'xoá';
