/**
 * Phạt submit muộn / duyệt muộn của Timesheet V3 (quy chế 01/2027, người dùng chốt 25/12/2026).
 *  - Đã nộp phạt: đánh dấu từng lần muộn (người ta có thể nộp dần), hoặc tick cả dòng của một người.
 *  - Xoá / khôi phục từng lần muộn: bắt buộc lý do, lưu lịch sử.
 *  - Mỗi lần đánh dấu / bỏ đánh dấu nộp phạt đều ghi lịch sử: ai, lúc nào, những lần muộn nào (anh Nam yêu cầu 29/12/2026).
 *  Dùng chung cho tab Báo cáo tuân thủ và Tổng hợp công (cảnh báo chưa nộp phạt). Lưu localStorage (prototype).
 */
import { useSyncExternalStore } from 'react';

export interface FineLog { act: 'xoá' | 'khôi phục'; by: string; at: string; reason: string }
/** 1 lần bấm ô "Đã nộp phạt" của một người trong tháng. */
export interface PayLog { act: 'nộp' | 'bỏ'; by: string; at: string; items: { id: string; kind: 'submit' | 'approve'; user: string; from: string; to: string }[] }
interface State {
  paid: Record<string, string>; // id lần muộn → lúc đánh dấu ('' = đã bỏ đánh dấu); dữ liệu mẫu dùng `${người}|${tháng}` cho cả tháng
  history: Record<string, FineLog[]>; // id lần muộn → lịch sử
  payLog?: Record<string, PayLog[]>; // `${người}|${tháng}` → lịch sử bấm Đã nộp phạt, cũ trước mới sau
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
/** Đánh dấu (`at` có giá trị) hoặc bỏ đánh dấu (`at` trống) các lần muộn, ghi luôn vào lịch sử của `key` = `${người}|${tháng}`. */
export const setPaid = (list: PaidRef[], at: string, key: string, log: PayLog) =>
  set({ ...S, paid: { ...S.paid, ...Object.fromEntries(list.map((x) => [x.id, at])) }, payLog: { ...S.payLog, [key]: [...(S.payLog?.[key] || []), log] } });
export const addFineLog = (id: string, log: FineLog) => set({ ...S, history: { ...S.history, [id]: [...(S.history[id] || []), log] } });
/** Lần muộn đang bị xoá (thao tác gần nhất là xoá). */
export const isRemoved = (s: State, id: string) => s.history[id]?.[s.history[id].length - 1]?.act === 'xoá';
