/**
 * PayRoll › Báo cáo Onsite (/OnsiteReport) — ĐỀ XUẤT: HCNS chốt onsite từng dòng / nhiều dòng tại đây (Phụ lục 03).
 * Chốt = gắn closingId cho đơn — điều kiện duy nhất để vào lương; không phụ thuộc duyệt kỳ lương. Payroll đọc số đã chốt tại thời điểm tính.
 * "Chốt kỳ tháng" = chốt hết đơn đã duyệt + đặt mốc (= lần chốt kỳ gần nhất) + khoá tháng; đơn HOD duyệt sau mốc ⇒ bổ sung kỳ sau; kỳ mở lại ⇒ đơn duyệt trước khi chốt lại tính vào kỳ đó. Mở lại được đến khi tháng sau chốt kỳ.
 * Dữ liệu lấy từ kho onsite dùng chung (đơn sửa / duyệt ở Quản lý Đơn từ hiện ngay ở đây).
 * Truy thu (D-46 → D-48): phép ĐÃ DUYỆT sau khi ngày onsite đã chốt làm giảm tiền ⇒ khoản âm vào kỳ đầu tiên chưa chốt kỳ, kèm ghi chú; phép chờ duyệt chỉ cảnh báo.
 */
import React, { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle, BookOpen, CalendarX, CheckCircle2, ChevronDown, ChevronRight, CircleDashed, Download, Eye, Filter, Lock, RefreshCw, Search, Table2, Unlock } from 'lucide-react';
import {
  Clawback, ClosingDay, ClosingLine, EMPLOYEES, LeaveRec, SiteZone, allClawbacks, missingZoneDays, clawbacksFor, leaveHoursOnDate, pendingLeavesOn, PROJECTS, OLD_RATE, OnsiteClosing, OnsiteRec, RULE_FROM, USERS, ZONE_LABEL, ZONE_SHORT,
  canCloseOnsite, closingIdOf, closingName, closingStart, computeClosing, laterMonthStarted, prevMonthOpen, refreeze, reportScope, targetMonthAt, approvedTime, dow, emp, evalClosing, fmtD, fmtDT, log, money, nowIso,
  proj, rateOf, recMonth, reportStatus, RoleKey, slotOf,
} from '../onsite/onsiteData';
import type { Period } from '../onsite/onsiteData';
import { setLeaveStore } from '../onsite/onsiteData';
import { useOnsite } from '../onsite/OnsiteContext';
import * as XLSX from 'xlsx';
import { Badge, ConfirmModal } from './onsite/OnsiteUi';
import { Btn, ErpPage, ErpTitleBar, KpiBox, Panel, Tag, erp } from './erp/Erp';

import { PagedRows } from './erp/Paging';
/** Màu nhãn theo bộ khung ERP (giống màn Báo cáo hiệu quả dự án). */
const TAG = {
  done: 'bg-emerald-50 text-emerald-700 border-emerald-300',
  part: 'bg-[#eaf2fc] text-[#1f5fa8] border-[#bcd3ee]',
  wait: 'bg-amber-50 text-amber-700 border-amber-300',
  none: 'bg-slate-100 text-slate-500 border-slate-300',
};
/** Ô lọc: nhãn bên trái ô nhập. */
const FilterCell: React.FC<{ label: string; children: React.ReactNode }> = ({ label, children }) => (
  <label className="flex items-center gap-1.5 min-w-0">
    <span className="text-[12px] text-slate-600 whitespace-nowrap">{label}</span>
    {children}
  </label>
);
/** Dải lọc một hàng, nền xám nhạt (giống màn Báo cáo hiệu quả dự án). */
const FilterBar: React.FC<{ children: React.ReactNode; right?: React.ReactNode }> = ({ children, right }) => (
  <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 px-3 py-1.5 bg-[#f3f6fa] border border-slate-200 rounded-[4px] [&_input]:h-7 [&_select]:h-7 [&_input]:text-[12px] [&_select]:text-[12px]">
    <span className="flex items-center gap-1.5 text-[12px] font-bold text-[#1e3a5f] pr-3 border-r border-slate-300 whitespace-nowrap">
      <Filter size={13} className="text-[#1f5fa8]" /> Lọc
    </span>
    {children}
    {right && <span className="ml-auto flex items-center gap-2">{right}</span>}
  </div>
);

const NOW = { m: 11, y: 2026 };
const n2 = (v: number) => String(Math.round(v * 100) / 100);
const ymKey = (y: number, m: number) => `${y}-${String(m).padStart(2, '0')}`;
const ord = (c: { year: number; month: number }) => c.year * 12 + c.month;
const PENDING_HOD = ['REQUESTED', 'APPROVED_PM'];

// ───────────────────────── Logic chốt (hàm thuần — test được ngoài React) ─────────────────────────
const upsertClosing = (closings: OnsiteClosing[], c: OnsiteClosing) =>
  (closings.some((x) => x.id === c.id) ? closings.map((x) => (x.id === c.id ? c : x)) : [...closings, c]).sort((a, b) => ord(a) - ord(b));

/** Đơn của một dòng được xét ở kỳ (y, m): HOD đã duyệt và vào kỳ theo evalClosing (gồm cả đơn đã chốt vào kỳ này). */
export function rowEligible(row: { recIds: Set<string> }, records: OnsiteRec[], closings: OnsiteClosing[], y: number, m: number) {
  return [...row.recIds].map((id) => records.find((r) => r.id === id)).filter((r): r is OnsiteRec => !!r && evalClosing(r, closings, y, m).ok);
}
const isLockedMonth = (closings: OnsiteClosing[], y: number, m: number) => !!closings.find((c) => c.id === closingIdOf(y, m))?.locked;
/** Gắn closingId kỳ (y, m) cho các đơn còn chốt được trong ids (dùng chung cho chốt dòng và chốt kỳ). */
function stampRecords(records: OnsiteRec[], closings: OnsiteClosing[], ids: string[] | null, y: number, m: number, by: string, at: string, how: string) {
  const id = closingIdOf(y, m);
  return records.map((r) => {
    if ((ids && !ids.includes(r.id)) || r.closingId) return r;
    const e = evalClosing(r, closings, y, m);
    if (!e.ok) return r;
    const detail = `${how} tháng ${closingName({ year: y, month: m })}${r.heldClosingId ? ' — chốt lại sau khi sửa (giữ kỳ gốc)' : r.legacy?.decision === 'PAY' ? ' — trả bù đơn cũ (rà soát chuyển dữ liệu)' : e.carry ? ' — bổ sung đơn tháng trước (duyệt sau mốc chốt kỳ)' : ''}`;
    return { ...r, closingId: id, heldClosingId: undefined, history: [...r.history, log(at, by, 'Chốt onsite', detail)] };
  });
}
const changed = (a: OnsiteRec[], b: OnsiteRec[]) => a.filter((r, i) => r !== b[i]).length;
/** Chốt các dòng đã chọn: gắn closingId cho đơn đã duyệt — KHÔNG đặt mốc. Kỳ đã chốt ⇒ không làm gì. */
export function applyCloseRecords(records: OnsiteRec[], closings: OnsiteClosing[], ids: string[], y: number, m: number, by: string, at: string, how = 'Chốt dòng ở Báo cáo Onsite') {
  if (isLockedMonth(closings, y, m)) return { records, closings, count: 0 };
  const id = closingIdOf(y, m);
  const nextRecords = stampRecords(records, closings, ids, y, m, by, at, how);
  const nextClosings = closings.some((c) => c.id === id) ? closings : upsertClosing(closings, { id, year: y, month: m });
  return { records: nextRecords, closings: refreeze(nextClosings, records, nextRecords, y, m), count: changed(nextRecords, records) };
}
/** Khoá công ở Timesheet V3 › Tổng hợp công ⇒ chốt luôn onsite đã duyệt của những người đó (người dùng chốt 24/12/2026). Kỳ onsite đã chốt ⇒ giữ nguyên. */
export function closeOnsiteOfEmployees(records: OnsiteRec[], closings: OnsiteClosing[], codes: string[], y: number, m: number, by: string, at: string) {
  const emps = EMPLOYEES.filter((e) => codes.includes(e.code)).map((e) => e.id);
  const ids = records.filter((r) => emps.includes(r.employeeId) && !r.closingId && evalClosing(r, closings, y, m).ok).map((r) => r.id);
  return ids.length ? applyCloseRecords(records, closings, ids, y, m, by, at, 'Chốt khi khoá công ở Timesheet V3') : { records, closings, count: 0 };
}
/** Bỏ chốt các dòng đã chọn: gỡ closingId, đơn giữ kỳ gốc (heldClosingId) để sửa rồi chốt lại đúng kỳ. Kỳ đã chốt hoặc tháng sau đã chốt kỳ ⇒ không bỏ được. */
export function applyUncloseRecords(records: OnsiteRec[], closings: OnsiteClosing[], ids: string[], y: number, m: number, by: string, at: string) {
  if (isLockedMonth(closings, y, m) || laterMonthStarted(closings, y, m)) return { records, closings, count: 0 };
  const id = closingIdOf(y, m);
  const nextRecords = records.map((r) => (!ids.includes(r.id) || r.closingId !== id ? r : {
    ...r, closingId: undefined, heldClosingId: id, history: [...r.history, log(at, by, 'Bỏ chốt onsite', `Bỏ chốt khỏi kỳ ${closingName({ year: y, month: m })} — giữ kỳ gốc, sửa xong chốt lại vào kỳ này`)],
  }));
  return { records: nextRecords, closings: refreeze(closings, records, nextRecords, y, m), count: changed(nextRecords, records) };
}
/** Chốt kỳ tháng: chốt TẤT CẢ đơn đã duyệt còn chốt được + đặt mốc = lúc bấm (lần chốt kỳ gần nhất) + khoá tháng. Tháng không có đơn vẫn chốt được (chỉ đặt mốc). */
export function applyCloseMonth(records: OnsiteRec[], closings: OnsiteClosing[], y: number, m: number, by: string, at: string) {
  // Chốt kỳ phải theo thứ tự tháng
  if (isLockedMonth(closings, y, m) || prevMonthOpen(closings, y, m)) return { records, closings, count: 0 };
  const id = closingIdOf(y, m);
  // Đơn đang sửa (giữ kỳ này) mà chưa được duyệt lại ⇒ bỏ giữ, tính như đơn duyệt sau mốc
  const nextRecords = stampRecords(records, closings, null, y, m, by, at, 'Chốt kỳ').map((r) => (r.heldClosingId !== id ? r : {
    ...r, heldClosingId: undefined, history: [...r.history, log(at, by, 'Bỏ giữ kỳ', `Chốt kỳ ${closingName({ year: y, month: m })} khi đơn chưa duyệt lại — tính như đơn duyệt sau mốc (sang kỳ sau)`)],
  }));
  const cur = closings.find((c) => c.id === id) ?? { id, year: y, month: m };
  const count = nextRecords.filter((r, i) => r.closingId === id && records[i].closingId !== id).length;
  const entry = log(at, by, 'Chốt kỳ', `Chốt kỳ ${closingName({ year: y, month: m })} — chốt thêm ${count} đơn, mốc ${fmtDT(at)}${cur.startedAt ? ' (chốt lại sau mở kỳ)' : ''}`);
  // Đóng băng khoản truy thu đang tính vào kỳ này (phép duyệt sau đó ⇒ kỳ sau)
  const clawFrozen = clawbacksFor(closings, y, m);
  const nextClosings = upsertClosing(closings, { ...cur, startedAt: cur.startedAt ?? at, locked: true, lockedAt: at, lockedBy: by, clawFrozen, history: [...(cur.history || []), entry] });
  return { records: nextRecords, closings: refreeze(nextClosings, records, nextRecords, y, m), count };
}
/** Mở lại kỳ (HCNS / Admin): được đến khi tháng sau chốt kỳ; trong lúc mở, đơn duyệt trước khi chốt lại tính vào kỳ này; ghi lịch sử. */
export function applyReopenMonth(closings: OnsiteClosing[], y: number, m: number, by: string, at: string) {
  if (!isLockedMonth(closings, y, m) || laterMonthStarted(closings, y, m)) return { closings, ok: false };
  const entry = log(at, by, 'Mở lại kỳ', `Mở lại kỳ ${closingName({ year: y, month: m })}`);
  return { closings: closings.map((c) => (c.id === closingIdOf(y, m) ? { ...c, locked: false, lockedAt: undefined, lockedBy: undefined, clawFrozen: undefined, history: [...(c.history || []), entry] } : c)), ok: true };
}
/** Rà soát đơn cũ (migrate): Trả bù ⇒ vào bổ sung kỳ đầu tiên chưa chốt kỳ tính từ lúc quyết định; Bỏ qua ⇒ không tính. */
export function applyLegacyDecision(records: OnsiteRec[], ids: string[], decision: 'PAY' | 'SKIP', by: string, at: string) {
  const next = records.map((r) => (!ids.includes(r.id) || !r.legacy || r.closingId || r.legacy.decision ? r : {
    ...r, legacy: { ...r.legacy, decision, decidedAt: at, decidedBy: by },
    history: [...r.history, log(at, by, 'Rà soát đơn cũ', decision === 'PAY' ? 'Trả bù — tính bổ sung vào kỳ đầu tiên chưa chốt kỳ' : 'Bỏ qua — không tính')],
  }));
  return { records: next, count: changed(next, records) };
}
/** Hoàn tác quyết định rà soát khi đơn chưa được chốt vào kỳ nào. */
export function applyLegacyUndo(records: OnsiteRec[], ids: string[], by: string, at: string) {
  const next = records.map((r) => (!ids.includes(r.id) || !r.legacy?.decision || r.closingId ? r : {
    ...r, legacy: { group: r.legacy.group, note: r.legacy.note },
    history: [...r.history, log(at, by, 'Rà soát đơn cũ', 'Hoàn tác — quay về chờ rà soát')],
  }));
  return { records: next, count: changed(next, records) };
}
/** Các ngày của đơn phép (từ ngày bắt đầu đến ngày kết thúc). */
export function leaveDates(l: LeaveRec) {
  const out: string[] = [];
  for (let d = new Date(l.start.slice(0, 10) + 'T00:00'); ; d.setDate(d.getDate() + 1)) {
    const k = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    if (k > l.end.slice(0, 10)) break;
    out.push(k);
  }
  return out;
}
/** Luật CODE hiện tại (LeavePayrollLock): tháng nghỉ thuộc kỳ lương đã duyệt (PAY_APPROVED) hoặc đã khoá ⇒ không duyệt / từ chối / thu hồi đơn phép. */
export function leavePayrollBlock(l: LeaveRec, periods: Period[]) {
  const months = [...new Set(leaveDates(l).map((d) => d.slice(0, 7)))];
  const p = periods.find((x) => months.includes(`${x.year}-${String(x.month).padStart(2, '0')}`) && (x.status === 'APPROVED' || x.locked));
  return p ? `Tháng nghỉ ${String(p.month).padStart(2, '0')}/${p.year} thuộc kỳ lương đã ${p.locked ? 'khoá' : 'duyệt'} — code hiện tại chặn duyệt / từ chối đơn phép (LR_Err_PayrollPeriodLocked); đơn chờ duyệt bị tự từ chối khi khoá kỳ lương.` : null;
}
/** Quy tắc nghiệp vụ hiển thị cuối màn — gom theo chủ đề, mỗi ý một dòng ngắn. */
const RULE_GROUPS: { t: string; items: React.ReactNode[] }[] = [
  { t: 'Tính tiền (Phụ lục 03)', items: [
    <>HĐ <b>thử việc / chính thức</b>; ngoài Hà Nội, HĐ thực tập / CTV ⇒ 0 đ.</>,
    <>Mức <b>&lt; 30km 100.000 đ</b>, <b>≥ 30km 180.000 đ</b> / ngày công; ngày trước {RULE_FROM.slice(5)}/{RULE_FROM.slice(0, 4)} mức cũ {money(OLD_RATE)} đ.</>,
    <>Gộp giờ các đơn trong ngày, trừ giờ phép: <b>đủ 8h = 1 ngày công</b>, <b>dưới 8h không tính / không bù</b>; nhiều mức ⇒ lấy mức cao.</>,
  ] },
  { t: 'Chốt dòng · Chốt kỳ · Mốc', items: [
    <>Chỉ đơn <b>HOD đã duyệt</b> (một lần duyệt). <b>Chốt</b> là điều kiện duy nhất để vào lương — không phụ thuộc duyệt kỳ lương.</>,
    <><b>Chốt dòng</b>: chỉ đơn đúng dự án của dòng, không đặt mốc, số <b>đóng băng</b>.</>,
    <><b>Chốt kỳ tháng</b>: chốt hết phần còn lại (không lấy đơn tháng sau), <b>mốc = lần chốt kỳ gần nhất</b>, khoá tháng; phải theo thứ tự tháng.</>,
  ] },
  { t: 'Đơn bổ sung · đơn cũ', items: [
    <>Đơn HOD duyệt <b>sau mốc</b> (log bù / duyệt bù) ⇒ <b>Bổ sung tháng trước</b> của kỳ đầu tiên chưa chốt kỳ. Mỗi đơn đúng 1 kỳ.</>,
    <>Log bù = đơn mới; cùng ngày với đơn đã chốt <b>không gộp giờ</b>.</>,
    <><b>Rà soát đơn cũ</b>: đơn chưa trả khi chuyển dữ liệu chỉ vào kỳ khi HCNS chọn <b>Trả bù</b>; <b>Bỏ qua</b> ⇒ không tính.</>,
  ] },
  { t: 'Phép duyệt sau khi chốt · truy thu', items: [
    <>Chỉ phép <b>đã duyệt</b> trừ giờ onsite. Phép <b>chờ duyệt</b>: cảnh báo, chưa trừ. Phép <b>bị từ chối</b>: không trừ.</>,
    <>Ngày đã chốt (đóng băng) mà phép được duyệt sau đó làm giảm tiền ⇒ <b>Truy thu tháng trước</b> (số âm, có ghi chú) vào <b>kỳ đầu tiên chưa chốt kỳ</b>. Kỳ gốc giữ nguyên số đã trả.</>,
    <>Kỳ gốc mới chốt dòng (chưa chốt kỳ) ⇒ truy thu ngay trong kỳ đó. Chốt kỳ ⇒ khoản truy thu đóng băng cùng kỳ.</>,
    <>Tiền onsite của kỳ <b>được âm</b> (trừ vào tổng thu nhập, giảm thu nhập chịu thuế). NV đã nghỉ việc ⇒ HCNS thu ngoài. Không gửi mail riêng — phiếu lương có dòng truy thu.</>,
    <>1 giờ phép duyệt muộn cũng làm ngày dưới 8h ⇒ truy thu <b>cả ngày</b>. Phép đã duyệt bị thu hồi sau khi truy thu đã chốt kỳ ⇒ <b>không hoàn</b>.</>,
    <>Phép thuộc tháng đã <b>duyệt / khoá lương</b> không duyệt được (giữ luật code) ⇒ không truy thu.</>,
  ] },
  { t: 'Đơn cũ chưa khai khoảng cách', items: [
    <>Đơn tạo trước bản mới, ngày từ 01/11/2026 chưa có khoảng cách ⇒ <b>tạm tính &lt; 30km</b>, lưới và chi tiết dòng cảnh báo.</>,
    <>HCNS bổ sung ở <b>chi tiết dòng</b> (ô Khoảng cách › Bổ sung…) khi đơn chưa chốt: không đổi trạng thái, không cần HOD duyệt lại, có lịch sử.</>,
    <>Chốt khi còn ngày chưa khai: <b>vẫn chốt</b>, hộp xác nhận cảnh báo; đã chốt muốn sửa ⇒ Mở lại kỳ → Bỏ chốt → bổ sung → Chốt lại.</>,
  ] },
  { t: 'Mở lại kỳ · sửa đơn đã chốt', items: [
    <><b>Mở lại kỳ</b> (HCNS, Admin) đến khi tháng sau chốt kỳ và kỳ lương chưa khoá; trong lúc mở, đơn duyệt trước khi chốt lại <b>tính vào kỳ đó</b>.</>,
    <>Mở lại không bỏ chốt dòng nào — chỉ bỏ chốt dòng cần sửa.</>,
    <>Sửa đơn: Mở lại kỳ → Bỏ chốt → HOD / HR Từ chối → sửa, gửi lại → duyệt lại → Chốt: đơn <b>giữ kỳ gốc</b>.</>,
  ] },
  { t: 'Payroll · kỳ lương', items: [
    <>Payroll <b>đọc số đã chốt tại thời điểm tính</b>; duyệt khi onsite chưa chốt kỳ ⇒ cảnh báo; <b>Khoá kỳ lương bị chặn</b> khi onsite chưa chốt kỳ.</>,
    <>Kỳ lương đã khoá ⇒ không chốt / bỏ chốt / chốt kỳ / mở lại kỳ tháng đó.</>,
    <>NV đã nghỉ việc ⇒ không có dòng lương kỳ, HCNS trả ngoài (truy thu ⇒ HCNS thu ngoài).</>,
  ] },
  { t: 'Phân quyền xem', items: [
    <><b>HCNS, Admin</b>: toàn bộ + thao tác. <b>PMO</b>: toàn bộ, chỉ xem.</>,
    <><b>HOD</b>: dự án thuộc khối + dự án mình làm PM. <b>PM</b>: dự án mình làm PM. <b>Member</b>: dòng của mình. Đều chỉ xem.</>,
  ] },
];
const DECISIONS: [string, string][] = [
  ['17/11', 'Phụ lục 03 từ 01/11/2026; mức theo khoảng cách từng ngày; chỉ cần HOD duyệt; dưới 1 ngày công không tính; ngoài HN không hưởng.'],
  ['25/11', 'Payroll 2 cột Số ngày Onsite + Tiền onsite; Xuất Excel theo bộ lọc, có sheet chi tiết.'],
  ['27/11', 'Chốt ở Báo cáo Onsite, không dựa duyệt kỳ lương; nút Chốt kỳ / Mở lại kỳ; chốt kỳ theo thứ tự; đơn duyệt sau mốc ⇒ bổ sung kỳ đầu tiên chưa chốt.'],
  ['28/11', 'Đóng băng số; chốt dòng đúng dự án; bỏ bước PMO; kỳ lương khoá chặn thao tác onsite; Payroll chặn khoá khi onsite chưa chốt kỳ; sửa đơn giữ kỳ gốc; Rà soát đơn cũ; mốc = lần chốt kỳ gần nhất; phân quyền xem theo vai trò.'],
  ['01/12', 'Phép duyệt sau khi chốt ⇒ truy thu vào kỳ đầu tiên chưa chốt kỳ (có ghi chú); chỉ phép đã duyệt bị trừ, phép chờ duyệt chỉ cảnh báo, phép từ chối không trừ; Tiền onsite được âm (D-46 → D-61, thay phần "không truy thu" của D-27). Đơn cũ chưa khai khoảng cách: HCNS bổ sung ở chi tiết dòng, chốt khi còn thiếu ⇒ tính < 30km (D-63, D-64); "số ngày" ở chi tiết đơn = ngày lịch trình (D-62).'],
];

// ───────────────────────── Màn hình ─────────────────────────
export const OnsiteReportPage: React.FC = () => {
  const { records, setRecords, closings, setClosings, periods, salaryDb, role, setRole, leaves, setLeaves } = useOnsite();
  // Giá trị trên thanh lọc — chỉ áp khi bấm Tìm kiếm / Enter (ExecuteSearch)
  const [fSearch, setFSearch] = useState('');
  const [fMonth, setFMonth] = useState(NOW.m);
  const [fYear, setFYear] = useState(NOW.y);
  const [fDept, setFDept] = useState('');
  const [fProject, setFProject] = useState('');
  const [applied, setApplied] = useState({ search: '', m: NOW.m, y: NOW.y, dept: '', project: '' });
  const [openKey, setOpenKey] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<{ text: string; onOk: () => void } | null>(null);
  const [selected, setSelected] = useState<string[]>([]);
  // Mục Rà soát đơn cũ: mặc định mở khi còn đơn chờ rà soát
  const [legacyOpen, setLegacyOpen] = useState(() => records.some((r) => r.legacy && !r.legacy.decision));
  // Cột ghim trái: đo độ rộng thật của tiêu đề để tính vị trí left (tránh lệch / đè cột kế bên)
  const pinRefs = useRef<(HTMLTableCellElement | null)[]>([]);
  const [pinLefts, setPinLefts] = useState<number[]>([]);
  useLayoutEffect(() => {
    const ws = Array.from({ length: 5 }, (_, i) => pinRefs.current[i]?.getBoundingClientRect().width || 0);
    const ls = ws.map((_, i) => ws.slice(0, i).reduce((t, w) => t + w, 0));
    if (ls.join() !== pinLefts.join()) setPinLefts(ls);
  });
  const [, setResizeTick] = useState(0);
  useLayoutEffect(() => {
    const onResize = () => setResizeTick((t) => t + 1);
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);
  const [toast, setToast] = useState<{ text: string; err?: boolean } | null>(null);
  const showToast = (text: string, err = false) => { setToast({ text, err }); setTimeout(() => setToast(null), 4000); };
  const execute = () => { setApplied({ search: fSearch, m: fMonth, y: fYear, dept: fDept, project: fProject }); setOpenKey(null); setSelected([]); };
  const resetAll = () => {
    setFSearch(''); setFDept(''); setFProject(''); setFMonth(NOW.m); setFYear(NOW.y);
    setApplied({ search: '', m: NOW.m, y: NOW.y, dept: '', project: '' }); setOpenKey(null);
  };

  const { y, m } = applied;
  const ym = ymKey(y, m);
  const cid = closingIdOf(y, m);
  const name = closingName({ year: y, month: m });
  // Kỳ lương cùng tháng chỉ để nhắc (Payroll đã tính lúc duyệt) — không khoá chốt onsite
  const payApproved = periods.find((p) => p.year === y && p.month === m && p.status === 'APPROVED');
  const payLocked = periods.find((p) => p.year === y && p.month === m && p.locked);
  const canClose = canCloseOnsite(role);
  const me = USERS[role].name;

  // Gồm đơn đã chốt + đơn còn chốt được (tính thử)
  const allLines: ClosingLine[] = useMemo(() => computeClosing(records, closings, y, m), [records, closings, y, m]);
  const closing = closings.find((c) => c.id === cid);
  const start = closingStart(closing);
  const q = applied.search.trim().toLowerCase();
  const empMatch = (eid: string) => {
    const e = emp(eid);
    return (!q || e.name.toLowerCase().includes(q) || e.code.toLowerCase().includes(q)) && (!applied.dept || e.dept === applied.dept);
  };
  const lines = allLines.filter((l) => empMatch(l.employeeId));
  const sum = (f: (l: ClosingLine) => number) => lines.reduce((s, l) => s + f(l), 0);
  const tot = {
    lt30: sum((l) => l.unitsLT30), ge30: sum((l) => l.unitsGE30), carryU: sum((l) => l.carryUnits), carryA: sum((l) => l.carryAmount),
    noPay: sum((l) => l.noPayDays), units: sum((l) => l.units), amount: sum((l) => l.amount),
  };

  // Danh sách: nhân viên × dự án × trạng thái đơn
  const allRows = useMemo(() => buildRows(records, closings, y, m), [records, closings, y, m]);
  // Phạm vi xem theo vai trò (Member: dòng của mình · PM / HOD: dự án / khối · HR / Admin / PMO: toàn bộ)
  const scope = reportScope(role);
  const rows = allRows.filter((x) => scope.canSee(x.employeeId, x.projectId)
    && (empMatch(x.employeeId) || (!!q && proj(x.projectId).code.toLowerCase().includes(q)))
    && (!applied.project || x.projectId === applied.project));
  const rsum = (f: (x: ReportRow) => number) => rows.reduce((s, x) => s + f(x), 0);
  const rt = {
    lt30: rsum((x) => x.lt30), ge30: rsum((x) => x.ge30), paid: rsum((x) => x.paid), noPay: rsum((x) => x.noPay),
    carryUnits: rsum((x) => x.carryUnits), carryAmount: rsum((x) => x.carryAmount), clawUnits: rsum((x) => x.clawUnits), clawAmount: rsum((x) => x.clawAmount), pending: rsum((x) => x.pending), pendingRecs: rsum((x) => x.pendingRecs), rejectedRecs: rsum((x) => x.rejectedRecs), rejectedDays: rsum((x) => x.rejectedDays), amount: rsum((x) => x.amount),
  };

  /** Đơn được xét / đã chốt / còn chốt được / chờ HOD của từng dòng. */
  const eligOf = (x: ReportRow) => rowEligible(x, records, closings, y, m);
  // Chốt / bỏ chốt dòng chỉ tác động đơn của đúng dự án của dòng (ngày gộp với dự án khác vẫn hiện trong dòng)
  const stampedOf = (x: ReportRow) => eligOf(x).filter((r) => r.closingId === cid && r.projectId === x.projectId);
  const openOf = (x: ReportRow) => eligOf(x).filter((r) => r.closingId !== cid && r.projectId === x.projectId);
  const pendingOf = (x: ReportRow) => [...x.recIds].map((id) => records.find((r) => r.id === id))
    .filter((r): r is OnsiteRec => !!r && recMonth(r) === ym && PENDING_HOD.includes(r.hodStatus));
  const rowClosed = (x: ReportRow) => stampedOf(x).length > 0;
  const locked = !!closing?.locked;
  // Tháng sau đã chốt kỳ ⇒ tháng này không mở lại / bỏ chốt được nữa
  const lockUnclose = laterMonthStarted(closings, y, m);
  /** Chốt dòng được: kỳ chưa chốt, kỳ lương chưa khoá và còn đơn đã duyệt chưa chốt. */
  const canChot = (x: ReportRow) => !locked && !payLocked && openOf(x).length > 0;
  /** Chốt / bỏ chốt từng dòng chỉ khi kỳ chưa chốt. */
  const canAct = canClose && !locked;

  /** Trạng thái chốt của HR cho một dòng (NV × dự án). */
  const hrStateOf = (x: ReportRow): { t: string; c: string; icon: React.ElementType; sub?: string } => {
    const none = { t: 'Không xét', c: TAG.none, icon: CircleDashed, sub: 'chưa có đơn được duyệt' };
    const open = openOf(x).length, pend = pendingOf(x).length;
    const held = records.filter((r) => x.recIds.has(r.id) && r.heldClosingId === cid && !r.closingId && !openOf(x).includes(r)).length;
    if (held && !open) return { t: 'Đang sửa', c: TAG.wait, icon: Eye, sub: `${held} đơn chờ HOD duyệt lại — giữ kỳ ${name}` };
    if (rowClosed(x)) {
      if (open) return { t: 'Chốt một phần', c: TAG.part, icon: Lock, sub: `còn ${open} đơn chưa chốt` };
      return { t: 'Đã chốt', c: TAG.done, icon: CheckCircle2, sub: pend ? `${pend} đơn chờ HOD — duyệt sau ⇒ tháng sau` : x.lateApproved ? 'có đơn bù → tháng sau' : undefined };
    }
    if (open) return { t: 'Chưa chốt', c: TAG.wait, icon: Eye };
    if (pend) return { t: 'Chờ HOD', c: TAG.none, icon: CircleDashed, sub: start ? 'duyệt sau mốc ⇒ tháng sau' : 'chưa ghi nhận' };
    if (x.claws.length && !x.recIds.size) return { t: 'Truy thu', c: TAG.wait, icon: AlertTriangle, sub: `${x.claws.length} ngày kỳ trước — phép duyệt sau khi chốt` };
    return x.lateApproved ? { t: 'Chuyển tháng sau', c: TAG.part, icon: Eye, sub: 'đơn duyệt sau mốc chốt' } : none;
  };
  /** NV đã nghỉ việc trước kỳ (theo hồ sơ payroll, khớp mã NV) ⇒ không có dòng lương kỳ này, tiền onsite HCNS trả ngoài. */
  const resignedOf = (eid: string) => {
    const code = emp(eid).code.trim().toLowerCase();
    const d = salaryDb.users.find((u) => !u.IsDeleted && u.StaffId?.trim().toLowerCase() === code)?.ResignationDate?.slice(0, 10);
    return d && d < `${ym}-01` ? d : null;
  };
  const hrState = (x: ReportRow) => {
    const h = hrStateOf(x), rs = resignedOf(x.employeeId);
    return (
      <span className="inline-flex flex-col gap-0.5">
        <Tag cls={h.c} icon={h.icon}>{h.t}</Tag>
        {h.sub && <span className="text-[10.5px] text-slate-500">{h.sub}</span>}
        {(() => { const n = missingZoneDays(records.filter((r) => x.recIds.has(r.id) && r.projectId === x.projectId && !r.closingId)).length; return n ? <span className="text-[10.5px] font-semibold text-amber-700">⚠ {n} ngày chưa khai khoảng cách — tạm tính &lt; 30km</span> : null; })()}
        {rs && <span className="text-[10.5px] font-semibold text-rose-700">Nghỉ việc {fmtD(rs)} — không có lương kỳ này, HCNS {x.amount + x.carryAmount + x.clawAmount < 0 ? 'thu' : 'trả'} ngoài</span>}
      </span>
    );
  };

  // Đơn trong tháng chưa qua HOD / nháp — không vào kỳ chốt này
  const inMonth = records.filter((r) => recMonth(r) === ym && scope.canSee(r.employeeId, r.projectId));
  const pendingHod = inMonth.filter((r) => PENDING_HOD.includes(r.hodStatus));
  const drafts = inMonth.filter((r) => r.hodStatus === 'DRAFT');

  const deptList = [...new Set(EMPLOYEES.map((e) => e.dept))].sort();

  // ── Hành động chốt: chọn từng dòng / nhiều dòng để chốt — chốt là vào Payroll ngay ──
  const selectable = rows.filter((x) => canChot(x) || (rowClosed(x) && !locked && !lockUnclose));
  const selRows = rows.filter((x) => selected.includes(x.key));
  const toggle = (k: string) => setSelected((cur) => (cur.includes(k) ? cur.filter((v) => v !== k) : [...cur, k]));
  const allSel = selectable.length > 0 && selectable.every((x) => selected.includes(x.key));
  const sumRows = (xs: ReportRow[]) => ({ units: xs.reduce((t, x) => t + x.paid + x.carryUnits, 0), amount: xs.reduce((t, x) => t + x.amount + x.carryAmount, 0) });

  const payNote = payLocked ? `\n⚠ Kỳ lương ${name} đã KHOÁ — thay đổi này KHÔNG vào lương ${name} (không Thu thập lại được). Quy trình: chốt onsite trước khi khoá bảng lương.`
    : payApproved ? `\nLưu ý: kỳ lương ${name} đã duyệt lúc ${fmtDT(payApproved.approvedAt)} — Payroll đã lấy số onsite lúc đó; thay đổi này chỉ vào lương ${name} khi Thu thập lại kỳ lương.` : '';
  /** Cảnh báo khi chốt đơn còn ngày chưa khai khoảng cách: vẫn chốt, tạm tính < 30km (D-64). */
  const zoneWarn = (ids: string[]) => {
    const miss = missingZoneDays(records.filter((r) => ids.includes(r.id)));
    return miss.length ? `\n⚠ ${miss.length} ngày chưa khai khoảng cách (${miss.map((x) => `${x.rec.code} ${fmtD(x.date).slice(0, 5)}`).join(', ')}) — tính < 30km theo mặc định; sai thì bổ sung ở chi tiết dòng trước khi chốt.` : '';
  };
  /** HCNS bổ sung khoảng cách cho ngày chưa khai (đơn chưa chốt): không đổi trạng thái đơn, không cần HOD duyệt lại, ghi lịch sử (D-08, D-63). */
  const setZone = (recId: string, date: string, zone: SiteZone) => {
    const r = records.find((x) => x.id === recId);
    if (!r || r.closingId) { showToast('Đơn đã chốt — mở lại kỳ, bỏ chốt rồi mới bổ sung khoảng cách.', true); return; }
    setRecords(records.map((x) => (x.id !== recId ? x : {
      ...x, slots: x.slots.map((sl) => (sl.date === date ? { ...sl, zone, zoneMissing: false } : sl)),
      history: [...x.history, log(nowIso(), me, 'Bổ sung khoảng cách', `HCNS bổ sung khoảng cách ngày ${fmtD(date)}: ${ZONE_SHORT[zone]} — không cần HOD duyệt lại`)],
    })));
    showToast(`Đã bổ sung khoảng cách ${r.code} ngày ${fmtD(date)}: ${ZONE_SHORT[zone]}.`);
  };
  const closeRows = (xs: ReportRow[]) => {
    if (payLocked) { showToast(`Kỳ lương ${name} đã khoá — mở khoá kỳ lương trước khi chốt.`, true); return; }
    const pick = xs.filter(canChot);
    if (!pick.length) { showToast('Các dòng đã chọn không còn gì để chốt (đã chốt hết hoặc không có đơn).', true); return; }
    const ids = pick.flatMap((x) => openOf(x).map((r) => r.id));
    const t = sumRows(pick);
    setConfirm({
      text: `Chốt ${pick.length} dòng (${ids.length} đơn đã duyệt): ${n2(t.units)} ngày công, ${money(t.amount)} đ.`
        + `\nPayroll ${name} lấy số đã chốt khi tính lương; đơn đã chốt bị khoá ở màn Đơn từ. Chốt dòng không đặt mốc — xong thì bấm Chốt kỳ tháng ${name}.`
        + zoneWarn(ids)
        + (pick.some((x) => resignedOf(x.employeeId)) ? `\n⚠ ${pick.filter((x) => resignedOf(x.employeeId)).map((x) => emp(x.employeeId).name).join(', ')} đã nghỉ việc — không có lương kỳ ${name}, HCNS trả ngoài.` : '')
        + payNote,
      onOk: () => {
        const res = applyCloseRecords(records, closings, ids, y, m, me, nowIso());
        setRecords(res.records); setClosings(res.closings); setSelected([]);
        showToast(`Đã chốt ${pick.length} dòng (${res.count} đơn) vào kỳ ${name}.`);
      },
    });
  };
  const uncloseRows = (xs: ReportRow[]) => {
    if (locked || lockUnclose) { showToast(locked ? `Kỳ ${name} đã chốt — mở lại kỳ trước khi bỏ chốt.` : `Tháng sau đã chốt kỳ — không bỏ chốt tháng ${name} được nữa.`, true); return; }
    // Lương đã khoá ⇒ không gỡ được số cũ khỏi bảng lương ⇒ chặn để không trả hai lần
    if (payLocked) { showToast(`Kỳ lương ${name} đã khoá — mở khoá kỳ lương trước khi bỏ chốt (tránh trả hai lần).`, true); return; }
    const pick = xs.filter(rowClosed);
    if (!pick.length) { showToast('Các dòng đã chọn chưa được chốt.', true); return; }
    const ids = pick.flatMap((x) => stampedOf(x).map((r) => r.id));
    setConfirm({
      text: `Bỏ chốt ${pick.length} dòng (${ids.length} đơn) khỏi kỳ ${name}? Số bị gỡ khỏi Payroll ${name} ở lần tính sau; đơn được mở khoá ở màn Đơn từ.`
        + `\nĐơn GIỮ KỲ GỐC ${name}: sửa xong, HOD duyệt lại lúc nào cũng chốt lại vào kỳ ${name} (thay số cũ). Chốt kỳ lại khi đơn chưa duyệt lại ⇒ đơn tính như duyệt sau mốc (sang kỳ sau).${payNote}`,
      onOk: () => {
        const res = applyUncloseRecords(records, closings, ids, y, m, me, nowIso());
        setRecords(res.records); setClosings(res.closings); setSelected([]);
        showToast(`Đã bỏ chốt ${pick.length} dòng (${res.count} đơn) khỏi kỳ ${name}.`);
      },
    });
  };
  // ── Chốt kỳ tháng / Mở lại kỳ (mọi dòng, không theo bộ lọc) ──
  const openAll = records.filter((r) => !r.closingId && evalClosing(r, closings, y, m).ok);
  const pendAll = records.filter((r) => recMonth(r) === ym && PENDING_HOD.includes(r.hodStatus)).length;
  /** Đơn bỏ chốt để sửa (giữ kỳ này) mà chưa được HOD duyệt lại. */
  const heldPending = records.filter((r) => r.heldClosingId === cid && !r.closingId && !(r.hodStatus === 'APPROVED' && r.status === 'APPROVED'));
  /** Đơn cũ (migrate) chưa trả — HCNS rà soát. */
  const legacyAll = records.filter((r) => r.legacy);
  const legacyPending = legacyAll.filter((r) => !r.legacy!.decision);
  const prevOpen = prevMonthOpen(closings, y, m);
  const closeMonth = () => {
    if (prevOpen) { showToast(`Chưa chốt kỳ tháng ${prevOpen} — chốt kỳ phải theo thứ tự tháng.`, true); return; }
    // Lương đã khoá ⇒ chặn chốt kỳ (Payroll đã chặn khoá lương khi onsite chưa chốt kỳ nên chỉ gặp với dữ liệu cũ)
    if (payLocked) { showToast(`Kỳ lương ${name} đã khoá — mở khoá kỳ lương trước khi chốt kỳ.`, true); return; }
    const add = computeClosing(openAll, closings, y, m, false, false).reduce((t, l) => t + l.amount, 0);
    const clawNow = clawbacksFor(closings, y, m);
    setConfirm({
      text: `Chốt kỳ tháng ${name}: chốt tất cả ${openAll.length} đơn đã duyệt còn lại (${money(add)} đ) — tổng kỳ ${money(closedAmount + add)} đ.`
        + `\nMốc chốt tháng = bây giờ${closing?.startedAt ? ' (chốt lại sau khi mở kỳ — mốc mới thay mốc cũ)' : ''}: đơn tháng ${name} HOD duyệt sau mốc (log bù / duyệt bù${pendAll ? `, gồm ${pendAll} đơn đang chờ HOD` : ''}) tính bổ sung vào tháng sau.`
        + (heldPending.length ? `\n⚠ ${heldPending.length} đơn đang sửa (${heldPending.map((r) => `${emp(r.employeeId).name} ${r.code}`).join(', ')}) chưa được HOD duyệt lại — chốt kỳ bây giờ thì các đơn này tính như đơn duyệt sau mốc (sang kỳ sau).` : '')
        + zoneWarn(openAll.map((r) => r.id))
        + (clawNow.length ? `\nGồm truy thu tháng trước: ${clawNow.length} ngày, ${money(clawNow.reduce((t, c) => t + c.amount, 0))} đ (phép duyệt sau khi chốt) — đóng băng cùng kỳ; phép duyệt sau mốc này ⇒ truy thu kỳ sau.` : '')
        + (legacyPending.length ? `\n⚠ Còn ${legacyPending.length} đơn cũ chưa rà soát — chưa vào kỳ nào cho đến khi HCNS chọn Trả bù / Bỏ qua.` : '')
        + `\nTháng ${name} khoá chốt / bỏ chốt; mở lại được đến khi tháng sau chốt kỳ.`
        + (openAll.some((r) => resignedOf(r.employeeId)) ? `\n⚠ Có người đã nghỉ việc — không có lương kỳ ${name}, HCNS trả ngoài.` : '')
        + payNote,
      onOk: () => {
        const res = applyCloseMonth(records, closings, y, m, me, nowIso());
        setRecords(res.records); setClosings(res.closings); setSelected([]);
        showToast(`Đã chốt kỳ ${name}: chốt thêm ${res.count} đơn, mốc ${fmtDT(closingStart(res.closings.find((c) => c.id === cid)))}.`);
      },
    });
  };
  const decideLegacy = (r: OnsiteRec, d: 'PAY' | 'SKIP') => {
    const at = nowIso();
    const tg = targetMonthAt(recMonth(r), closings, at);
    setConfirm({
      text: d === 'PAY' ? `Trả bù đơn cũ ${r.code} (${emp(r.employeeId).name})? Đơn tính bổ sung vào kỳ ${tg.name} (kỳ đầu tiên chưa chốt kỳ) — HCNS chốt ở kỳ đó.` : `Bỏ qua đơn cũ ${r.code} (${emp(r.employeeId).name})? Đơn không được tính vào kỳ nào.`,
      onOk: () => { setRecords(applyLegacyDecision(records, [r.id], d, me, at).records); showToast(d === 'PAY' ? `Đã chọn Trả bù ${r.code} — dự kiến kỳ ${tg.name}.` : `Đã bỏ qua ${r.code}.`); },
    });
  };
  // ── Đơn nghỉ phép trùng ngày onsite (mô phỏng màn Đơn từ › Nghỉ phép): xem tác động lên tiền onsite ──
  const claws = useMemo(() => allClawbacks(closings), [closings, leaves]);
  const approvedOnsite = (eid: string, d: string) => records.some((r) => r.employeeId === eid && r.hodStatus === 'APPROVED' && r.status === 'APPROVED' && !!slotOf(r, d));
  const frozenPaid = (eid: string, d: string) => closings.some((c) => (c.frozen?.[`${eid}|${d}`]?.amount || 0) > 0);
  const leaveRows = leaves.filter((l) => records.some((r) => r.employeeId === l.employeeId && scope.canSee(r.employeeId, r.projectId)) && leaveDates(l).some((d) => approvedOnsite(l.employeeId, d)));
  const leaveImpact = (l: LeaveRec): { t: string; cls: string } => {
    const days = leaveDates(l).filter((d) => approvedOnsite(l.employeeId, d));
    if (l.status === 'REJECTED') return { t: 'Không trừ — đơn phép bị từ chối', cls: 'text-slate-500' };
    if (l.status === 'REQUESTED') return days.some((d) => frozenPaid(l.employeeId, d))
      ? { t: 'Chờ duyệt — chưa trừ. Trùng ngày onsite đã chốt: duyệt ⇒ truy thu kỳ đầu tiên chưa chốt kỳ', cls: 'text-amber-700' }
      : { t: 'Chờ duyệt — chưa trừ giờ onsite', cls: 'text-amber-700' };
    const cs = claws.filter((c) => c.leaveCodes.includes(l.code));
    if (cs.length) {
      const by = [...new Set<string>(cs.map((c) => c.targetId))].map((t) => `kỳ ${t.slice(3).split('-').reverse().join('/')}${closings.find((c) => c.id === t)?.locked ? ' (đã chốt kỳ)' : ''}`).join(', ');
      return { t: `Truy thu ${money(cs.reduce((t, c) => t + c.amount, 0))} đ (${cs.map((c) => fmtD(c.date).slice(0, 5)).join(', ')}) → ${by}`, cls: 'text-rose-700 font-semibold' };
    }
    return { t: 'Đã trừ giờ phép khi tính ngày công (duyệt trước khi chốt ngày đó)', cls: 'text-slate-600' };
  };
  /** Thử áp đơn phép mới để báo trước khoản truy thu trong hộp xác nhận. */
  const previewClaws = (next: LeaveRec[], code: string) => {
    setLeaveStore(next);
    try { return allClawbacks(closings).filter((c) => c.leaveCodes.includes(code)); } finally { setLeaveStore(leaves); }
  };
  const decideLeave = (l: LeaveRec, approve: boolean) => {
    const block = leavePayrollBlock(l, periods);
    if (block) { showToast(block, true); return; }
    const at = nowIso();
    const next = leaves.map((x) => (x.id !== l.id ? x : { ...x, status: (approve ? 'APPROVED' : 'REJECTED') as LeaveRec['status'], approvedAt: at, approvedBy: me }));
    const cs = approve ? previewClaws(next, l.code) : [];
    setConfirm({
      text: approve
        ? `Duyệt đơn phép ${l.code} (${emp(l.employeeId).name}, ${fmtD(l.start)}${l.start.slice(0, 10) !== l.end.slice(0, 10) ? ` → ${fmtD(l.end)}` : ''}, ${l.totalHours}h)?`
          + (cs.length ? `\n⚠ Trùng ngày onsite ĐÃ CHỐT ⇒ truy thu ${money(cs.reduce((t, c) => t + c.amount, 0))} đ vào ${[...new Set(cs.map((c) => `kỳ ${c.targetId.slice(3).split('-').reverse().join('/')}`))].join(', ')} (kỳ gốc giữ nguyên số đã trả):\n${cs.map((c) => `• ${c.note}`).join('\n')}`
            : '\nNgày onsite trùng chưa chốt ⇒ trừ giờ phép ngay khi tính.')
        : `Từ chối đơn phép ${l.code} (${emp(l.employeeId).name})? Phép bị từ chối không trừ giờ onsite.`,
      onOk: () => { setLeaves(next); showToast(approve ? (cs.length ? `Đã duyệt ${l.code} — truy thu ${money(cs.reduce((t, c) => t + c.amount, 0))} đ.` : `Đã duyệt ${l.code}.`) : `Đã từ chối ${l.code}.`); },
    });
  };
  const undoLegacy = (r: OnsiteRec) => { setRecords(applyLegacyUndo(records, [r.id], me, nowIso()).records); showToast(`Đã hoàn tác rà soát ${r.code}.`); };
  const reopenMonth = () => {
    // Lương đã khoá ⇒ mở lại thì không chốt kỳ lại được (chặn chốt khi lương khoá) ⇒ chặn mở lại
    if (payLocked) { showToast(`Kỳ lương ${name} đã khoá — mở khoá kỳ lương trước khi mở lại kỳ onsite.`, true); return; }
    setConfirm({
      text: `Mở lại kỳ ${name}? Được chốt / bỏ chốt dòng lại. Trong lúc mở, đơn tháng ${name} đã duyệt (kể cả đơn duyệt sau mốc cũ ${fmtDT(start)} mà chưa chốt vào kỳ sau) tính luôn vào kỳ ${name}; khi Chốt kỳ lại, mốc mới = lúc chốt lại.${payNote}`,
      onOk: () => {
        const res = applyReopenMonth(closings, y, m, me, nowIso());
        if (!res.ok) { showToast('Không mở lại được — tháng sau đã chốt kỳ.', true); return; }
        setClosings(res.closings);
        showToast(`Đã mở lại kỳ ${name}.`);
      },
    });
  };
  const closedAmount = useMemo(() => computeClosing(records.filter((r) => r.closingId === cid), closings, y, m).reduce((t, l) => t + l.amount, 0), [records, closings, cid, y, m]);

  const th = `${erp.th} text-center`;
  const thL = `${erp.th} text-left`;
  const td = `${erp.td} whitespace-nowrap`;
  const num = `${erp.td} ${erp.num}`;
  const dash = <span className="text-slate-300">–</span>;
  const z = (v: number, cls = '') => (v ? <span className={cls}>{n2(v)}</span> : dash);
  const unit = (u: string) => <span className="block font-normal text-[10.5px] text-slate-500">({u})</span>;
  const COLS = canAct ? 20 : 18;
  // Ghim cột trái (đến Mã dự án) và cột Thao tác bên phải
  const pin = (i: number, bg?: string): React.CSSProperties => ({ position: 'sticky', left: pinLefts[i] ?? 0, zIndex: 2, ...(bg ? { background: bg } : {}) });
  const pinRef = (i: number) => (el: HTMLTableCellElement | null) => { pinRefs.current[i] = el; };
  const PIN_EDGE = 'shadow-[inset_-1px_0_0_#94a3b8]';
  const pinRight = (bg?: string): React.CSSProperties => ({ position: 'sticky', right: 0, zIndex: 2, ...(bg ? { background: bg } : {}) });
  const PIN_EDGE_R = 'shadow-[inset_1px_0_0_#94a3b8]';
  const HEAD_BG = '#e8edf4';
  const doneRows = rows.filter(rowClosed).length;
  // Số đã chốt trong phạm vi đang xem (ngày mà mọi đơn của ngày đã chốt vào kỳ này)
  const closedInView = rows.reduce((t, x) => t + x.days.filter((d) => d.recIds.every((id) => records.find((r) => r.id === id)?.closingId === cid)).reduce((a, d) => a + d.amount, 0), 0);
  const peopleInView = new Set(rows.map((x) => x.employeeId));
  const paidPeople = new Set(rows.filter((x) => x.amount + x.carryAmount > 0).map((x) => x.employeeId));
  // Xuất Excel theo bộ lọc đang áp: sheet Tổng hợp (như lưới) + sheet Chi tiết từng khung giờ onsite
  const exportXlsx = () => {
    if (!rows.length) { showToast('Không có dữ liệu để xuất.', true); return; }
    const fileName = `BaoCaoOnsite_${y}_${String(m).padStart(2, '0')}.xlsx`;
    const head = [
      [`BÁO CÁO ONSITE THÁNG ${name}`],
      [`Kỳ chốt: ${cid} · Gồm dòng đã chốt và dòng chưa chốt (tính thử) — xem cột Trạng thái chốt`],
      [`Xuất lúc ${fmtDT(nowIso())} bởi ${me}${applied.search || applied.dept || applied.project ? ` · Lọc: ${[applied.search && `"${applied.search}"`, applied.dept && `BP ${applied.dept}`, applied.project && `dự án ${proj(applied.project).code}`].filter(Boolean).join(', ')}` : ''}`],
      [],
    ];
    const sum = [
      ...head,
      ['#', 'Mã NV', 'Họ và tên', 'Bộ phận', 'Mã dự án', 'Tên dự án', 'Trạng thái chốt (HR)', 'Ngày công < 30km', 'Ngày công ≥ 30km', 'Được hưởng (ngày công)', 'Không hưởng (ngày)',
        'Bổ sung tháng trước — ngày công', 'Bổ sung tháng trước — tiền (VNĐ)', 'Truy thu tháng trước — ngày công', 'Truy thu tháng trước — tiền (VNĐ)', 'Tổng onsite (ngày công)', 'Thành tiền (VNĐ)', 'Đơn chưa duyệt', 'Đơn bị từ chối', 'Ngày chưa ghi nhận'],
      ...rows.map((x, i) => {
        const e = emp(x.employeeId), p = proj(x.projectId), h = hrStateOf(x);
        return [i + 1, e.code, e.name, e.dept, p.code, p.name, h.sub ? `${h.t} (${h.sub})` : h.t, x.lt30, x.ge30, x.paid, x.noPay,
          x.carryUnits, x.carryAmount, x.clawUnits, x.clawAmount, x.paid + x.carryUnits + x.clawUnits, x.amount + x.carryAmount + x.clawAmount, x.pendingRecs, x.rejectedRecs, x.pending];
      }),
      ['', '', `Tổng (${rows.length} dòng)`, '', '', '', '', rt.lt30, rt.ge30, rt.paid, rt.noPay, rt.carryUnits, rt.carryAmount, rt.clawUnits, rt.clawAmount, rt.paid + rt.carryUnits + rt.clawUnits, rt.amount + rt.carryAmount + rt.clawAmount, rt.pendingRecs, rt.rejectedRecs, rt.pending],
    ];
    // Mỗi khung giờ (đơn × ngày) một dòng; số ngày công / tiền tính theo cả ngày nên chỉ ghi ở dòng đầu của ngày
    const det: (string | number)[][] = [
      ...head,
      ['#', 'Mã NV', 'Họ và tên', 'Bộ phận', 'Mã dự án (dòng báo cáo)', 'Ngày', 'Thứ', 'Mã đơn', 'Dự án của đơn', 'Từ giờ', 'Đến giờ', 'Giờ onsite', 'Địa điểm làm việc', 'Khoảng cách',
        'Trạng thái đơn', 'Giờ phép (ngày)', 'Giờ hợp lệ (ngày)', 'Ngày công', 'Mức (đ)', 'Thành tiền (đ)', 'Ghi chú'],
    ];
    let k = 0, tUnit = 0, tAmount = 0;
    rows.forEach((x) => {
      const e = emp(x.employeeId);
      detailItems(x, records, closings, y, m, cid).forEach((it) => {
        if (it.amount) { tUnit += it.unit || 0; tAmount += it.amount; } // dòng truy thu: số âm
        it.recs.forEach((r, j) => {
          const sl = slotOf(r, it.date);
          const day = j === 0;
          det.push([++k, e.code, e.name, e.dept, proj(x.projectId).code, fmtD(it.date), dow(it.date), r.code, proj(r.projectId).code,
            sl?.start || '', sl?.end || '', sl ? sl.hours : '', sl?.address || '', sl ? `${ZONE_SHORT[sl.zone]}${sl.zoneMissing ? ' (mặc định — chưa khai)' : ''}` : '', it.tone === 'claw' ? 'Truy thu' : reportStatus(r.status, r.hodStatus),
            day && it.leave !== undefined ? it.leave : '', day && it.valid !== undefined ? it.valid : '', day && it.unit !== undefined ? it.unit : '',
            day && it.rate !== undefined ? it.rate : '', day && it.amount !== undefined ? it.amount : '', day ? it.note : 'Tính chung ngày với dòng trên']);
        });
      });
    });
    det.push(['', '', 'Tổng', '', '', '', '', '', '', '', '', '', '', '', '', '', '', tUnit, '', tAmount, 'Ngày công tính tiền / thành tiền của các ngày được hưởng, trừ truy thu']);
    const sheet = (aoa: (string | number)[][], widths: number[]) => {
      const ws = XLSX.utils.aoa_to_sheet(aoa);
      ws['!cols'] = widths.map((wch) => ({ wch }));
      ws['!autofilter'] = { ref: XLSX.utils.encode_range({ s: { r: head.length, c: 0 }, e: { r: aoa.length - 2, c: widths.length - 1 } }) };
      return ws;
    };
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, sheet(sum, [5, 10, 22, 14, 12, 28, 26, 10, 10, 12, 12, 14, 16, 14, 16, 14, 16, 10, 10, 12]), 'Tổng hợp');
    XLSX.utils.book_append_sheet(wb, sheet(det, [5, 10, 22, 14, 14, 11, 5, 14, 12, 8, 8, 9, 36, 10, 11, 10, 10, 9, 10, 12, 60]), 'Chi tiết thời gian onsite');
    XLSX.writeFile(wb, fileName);
    showToast(`Đã xuất ${fileName} — ${rows.length} dòng, ${k} khung giờ onsite (gồm cả dòng chưa chốt, tính thử)`);
  };

  return (
    <ErpPage>
      <ErpTitleBar
        crumbs={['PayRoll', 'Báo cáo Onsite']}
        title={<>Báo cáo Onsite <Tag cls={locked ? TAG.done : TAG.wait} icon={locked ? Lock : Eye}>{locked ? 'Đã chốt kỳ' : 'Đang chốt'}</Tag></>}
        actions={
          <>
            <label className="flex items-center gap-1.5 text-[12px] text-slate-600">
              Xem với vai trò
              <select className={`${erp.input} h-8`} value={role} onChange={(e) => setRole(e.target.value as RoleKey)}>
                {(Object.keys(USERS) as RoleKey[]).map((k) => <option key={k} value={k}>{USERS[k].label} — {USERS[k].name}</option>)}
              </select>
            </label>
            <Btn icon={Download} onClick={exportXlsx}>Xuất Excel</Btn>
            {canClose && !locked && <span title={prevOpen ? `Chưa chốt kỳ tháng ${prevOpen} — chốt kỳ phải theo thứ tự tháng` : payLocked ? `Kỳ lương ${name} đã khoá — mở khoá kỳ lương trước` : undefined}><Btn variant="success" icon={Lock} disabled={!!prevOpen || !!payLocked} onClick={closeMonth}>Chốt kỳ tháng {name}</Btn></span>}
            {canClose && locked && !lockUnclose && <Btn icon={Unlock} onClick={reopenMonth}>Mở lại kỳ</Btn>}
          </>
        }
        meta={[
          { label: 'Tháng công', value: name },
          { label: 'Kỳ chốt', value: <span className="font-mono">{cid}</span> },
          { label: 'Đã chốt', value: `${doneRows}/${selectable.length} dòng · ${money(closedInView)} đ` },
          { label: 'Kỳ onsite', value: <span title={(closing?.history || []).map((h) => `${fmtDT(h.at)} · ${h.by} · ${h.action}`).join('\n') || undefined}>{locked ? `Đã chốt kỳ ${fmtDT(closing?.lockedAt)} · ${closing?.lockedBy}` : start ? `Đã mở lại${closing?.history?.length ? ` ${fmtDT(closing.history[closing.history.length - 1].at)} · ${closing.history[closing.history.length - 1].by}` : ''}` : 'Chưa chốt kỳ'}</span> },
          { label: 'Mốc chốt tháng', value: start ? fmtDT(start) : 'Chưa có' },
          { label: 'Kỳ lương', value: payApproved ? `Đã duyệt ${fmtDT(payApproved.approvedAt)}` : 'Chưa duyệt' },
          { label: 'Phạm vi xem', value: scope.label },
        ]}
        notice={
          !canClose ? (
            <div className="px-4 py-1.5 bg-slate-50 text-slate-600 text-[12px] flex items-center gap-2">
              <Eye size={13} className="text-slate-400 shrink-0" />
              <span><b>Chỉ xem</b> — chốt / bỏ chốt / chốt kỳ do HCNS, Admin thực hiện.</span>
            </div>
          ) : (
            <>
              <div className={`px-4 py-1.5 text-[12px] flex flex-wrap items-center gap-x-3 gap-y-1 ${locked ? 'bg-emerald-50 text-emerald-800' : 'bg-[#eaf2fc] text-[#1e3a5f]'}`}>
                {locked ? <CheckCircle2 size={13} className="shrink-0" /> : <BookOpen size={13} className="shrink-0" />}
                {locked
                  ? <span>Đã <b>chốt kỳ {name}</b> · mốc <b>{fmtDT(start)}</b> — đơn duyệt sau mốc tính bổ sung tháng sau. {lockUnclose ? 'Tháng sau đã chốt kỳ, không mở lại được.' : 'Mở lại được đến khi tháng sau chốt kỳ.'}</span>
                  : <span><b>Bước 1</b> chốt / bỏ chốt từng dòng (vào lương ngay) → <b>Bước 2</b> bấm <b>Chốt kỳ tháng {name}</b>: chốt hết phần còn lại, {closing?.startedAt ? 'mốc mới = lúc chốt lại' : 'đặt mốc = lúc bấm'}.</span>}
              </div>
              {prevOpen && <div className="px-4 py-1.5 bg-amber-50 text-amber-800 text-[12px] flex items-center gap-2"><AlertTriangle size={13} className="shrink-0" />Chưa chốt kỳ tháng <b>{prevOpen}</b> — chốt kỳ phải theo thứ tự tháng.</div>}
              {lockUnclose && !locked && <div className="px-4 py-1.5 bg-slate-50 text-slate-600 text-[12px]">Tháng sau đã chốt kỳ — không bỏ chốt được dòng của tháng này.</div>}
              {payLocked && <div className="px-4 py-1.5 bg-rose-50 text-rose-800 text-[12px] font-semibold flex items-center gap-2"><Lock size={13} className="shrink-0" />Kỳ lương {name} đã khoá — không chốt / bỏ chốt / chốt kỳ / mở lại kỳ được. Mở khoá kỳ lương trước.</div>}
              {payApproved && !payLocked && <div className="px-4 py-1.5 bg-amber-50 text-amber-800 text-[12px] flex items-center gap-2"><AlertTriangle size={13} className="shrink-0" />Kỳ lương {name} đã duyệt {fmtDT(payApproved.approvedAt)} — chốt / bỏ chốt thêm chỉ vào lương khi Thu thập lại.</div>}
            </>
          )
        }
      />

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <KpiBox label="Nhân sự có phụ cấp" value={`${paidPeople.size} người`} sub={`${peopleInView.size} nhân sự có ngày onsite được xét`} />
        <KpiBox label="Tổng ngày công ghi nhận" value={n2(rt.paid + rt.carryUnits + rt.clawUnits)} tone="good" sub={`Gồm ${n2(rt.carryUnits)} ngày công bổ sung${rt.clawUnits ? `, ${n2(rt.clawUnits)} truy thu` : ''} tháng trước`} />
        <KpiBox label="Tổng thành tiền (VNĐ)" value={money(rt.amount + rt.carryAmount + rt.clawAmount)} valueText={money(rt.amount + rt.carryAmount + rt.clawAmount)} sub={`Đã chốt ${money(closedInView)} · còn lại tính thử${rt.clawAmount ? ` · truy thu ${money(rt.clawAmount)}` : ''}`} />
        <KpiBox label="Đơn chờ HOD duyệt" value={`${pendingHod.length} đơn`} tone={pendingHod.length ? 'bad' : 'neutral'} sub={`Trong tháng ${name} — duyệt sau mốc chốt ⇒ bổ sung tháng sau`} />
      </div>

      {canClose && legacyAll.length > 0 && (
        <Panel
          title={<>Rà soát đơn cũ (chuyển dữ liệu) <Tag cls={legacyPending.length ? TAG.wait : TAG.done} icon={legacyPending.length ? AlertTriangle : CheckCircle2}>{legacyPending.length ? `${legacyPending.length} chờ rà soát` : 'Đã rà soát hết'}</Tag></>}
          icon={AlertTriangle}
          noPad
          actions={<Btn className="h-7" icon={legacyOpen ? ChevronDown : ChevronRight} onClick={() => setLegacyOpen((v) => !v)}>{legacyOpen ? 'Thu gọn' : `Xem ${legacyAll.length} đơn`}</Btn>}
        >
          {legacyOpen && <>
          <div className="px-4 py-1.5 bg-amber-50 text-amber-800 text-[12px]">Đơn cũ đã duyệt nhưng <b>chưa được trả</b> theo đối soát chuyển dữ liệu (② gắn kỳ lương nhưng không có trong Tiền onsite · ③ chưa gắn kỳ lương). HCNS chọn <b>Trả bù</b> ⇒ đơn vào cột "Bổ sung tháng trước" của kỳ đầu tiên chưa chốt kỳ; <b>Bỏ qua</b> ⇒ không tính. Hoàn tác được khi đơn chưa chốt.</div>
          <div className="overflow-x-auto">
            <table className={`${erp.table} text-[12px]`}>
              <thead><tr>{['Mã đơn', 'Nhân viên', 'Dự án', 'Tháng onsite', 'Ngày onsite', 'Nhóm', 'Lý do (đối soát)', 'Kết quả', ...(canClose ? ['Thao tác'] : [])].map((h) => <th key={h} className={`${erp.th} text-left`}>{h}</th>)}</tr></thead>
              <tbody>
                <PagedRows rows={legacyAll} render={(r) => {
                  const lg = r.legacy!, rm = recMonth(r);
                  const res = r.closingId ? <Tag cls={TAG.done} icon={CheckCircle2}>{`Đã chốt bổ sung kỳ ${r.closingId.slice(3).split('-').reverse().join('/')}`}</Tag>
                    : lg.decision === 'PAY' ? <Tag cls={TAG.part} icon={Eye}>{`Trả bù · dự kiến kỳ ${targetMonthAt(rm, closings, approvedTime(r)).name}`}</Tag>
                      : lg.decision === 'SKIP' ? <Tag cls={TAG.none} icon={CircleDashed}>Bỏ qua</Tag>
                        : <Tag cls={TAG.wait} icon={AlertTriangle}>Chờ rà soát</Tag>;
                  return (
                    <tr key={r.id}>
                      <td className={`${erp.td} ${erp.code} whitespace-nowrap`}>{r.code}</td>
                      <td className={`${erp.td} whitespace-nowrap`}>{emp(r.employeeId).name}</td>
                      <td className={`${erp.td} ${erp.code}`}>{proj(r.projectId).code}</td>
                      <td className={erp.td}>{`${rm.slice(5)}/${rm.slice(0, 4)}`}</td>
                      <td className={`${erp.td} whitespace-nowrap`}>{r.slots.map((x) => fmtD(x.date).slice(0, 5)).join(', ')}</td>
                      <td className={erp.td}>{lg.group === 2 ? '② Lệch' : '③ Chưa gắn'}</td>
                      <td className={`${erp.td} text-slate-600`}>{lg.note}</td>
                      <td className={erp.td}><span className="inline-flex flex-col gap-0.5">{res}{lg.decidedBy && <span className="text-[10.5px] text-slate-500">{`${lg.decidedBy} · ${fmtDT(lg.decidedAt)}`}</span>}</span></td>
                      {canClose && (
                        <td className={`${erp.td} whitespace-nowrap`}>
                          {!lg.decision && <div className="flex gap-1"><Btn variant="success" className="h-6 px-2 text-[11px]" onClick={() => decideLegacy(r, 'PAY')}>Trả bù</Btn><Btn className="h-6 px-2 text-[11px]" onClick={() => decideLegacy(r, 'SKIP')}>Bỏ qua</Btn></div>}
                          {lg.decision && !r.closingId && <Btn icon={RefreshCw} className="h-6 px-2 text-[11px]" onClick={() => undoLegacy(r)}>Hoàn tác</Btn>}
                        </td>
                      )}
                    </tr>
                  );
                }} />
              </tbody>
            </table>
          </div>
          </>}
        </Panel>
      )}

      {leaveRows.length > 0 && (
        <Panel title={<>Đơn nghỉ phép trùng ngày onsite <Tag cls={TAG.part} icon={Eye}>mô phỏng</Tag></>} icon={CalendarX} noPad>
          <div className="px-4 py-1.5 bg-[#eaf2fc] text-[#1e3a5f] text-[12px]">Chỉ phép <b>đã duyệt</b> trừ giờ onsite; phép <b>chờ duyệt</b> chỉ cảnh báo; phép <b>bị từ chối</b> không trừ. Ngày onsite đã chốt mà phép được duyệt sau đó ⇒ <b>Truy thu tháng trước</b> (số âm, có ghi chú) vào kỳ đầu tiên chưa chốt kỳ. Nút Duyệt / Từ chối ở đây mô phỏng màn Đơn từ › Nghỉ phép để xem tác động.</div>
          <div className="overflow-x-auto">
            <table className={`${erp.table} text-[12px]`}>
              <thead><tr>{['Mã đơn phép', 'Nhân viên', 'Ngày nghỉ', 'Giờ', 'Trạng thái', 'Log lúc', 'Duyệt / từ chối', 'Tác động lên tiền onsite', ...(canClose ? ['Thao tác'] : [])].map((h) => <th key={h} className={`${erp.th} text-left`}>{h}</th>)}</tr></thead>
              <tbody>
                <PagedRows rows={leaveRows} render={(l) => {
                  const im = leaveImpact(l), block = leavePayrollBlock(l, periods);
                  return (
                    <tr key={l.id}>
                      <td className={`${erp.td} ${erp.code} whitespace-nowrap`} title={l.note}>{l.code}</td>
                      <td className={`${erp.td} whitespace-nowrap`}>{emp(l.employeeId).name}</td>
                      <td className={`${erp.td} whitespace-nowrap`}>{fmtD(l.start)}{l.start.slice(0, 10) !== l.end.slice(0, 10) ? ` → ${fmtD(l.end)}` : ''} <span className="text-slate-500">{l.start.slice(11, 16)}–{l.end.slice(11, 16)}</span></td>
                      <td className={`${erp.td} text-right`}>{leaveDates(l).reduce((t, d) => t + leaveHoursOnDate(l.start, l.end, l.totalHours, d), 0)}</td>
                      <td className={erp.td}><Tag cls={l.status === 'APPROVED' ? TAG.done : l.status === 'REQUESTED' ? TAG.wait : TAG.none} icon={l.status === 'APPROVED' ? CheckCircle2 : l.status === 'REQUESTED' ? Eye : CircleDashed}>{l.status === 'APPROVED' ? 'Approved' : l.status === 'REQUESTED' ? 'Requested' : 'Rejected'}</Tag></td>
                      <td className={`${erp.td} whitespace-nowrap`}>{fmtDT(l.createdAt)}</td>
                      <td className={`${erp.td} whitespace-nowrap`}>{l.approvedAt ? `${fmtDT(l.approvedAt)} · ${l.approvedBy}` : '—'}</td>
                      <td className={`${erp.td} ${im.cls}`}>{im.t}{l.note && <div className="text-[10.5px] font-normal text-slate-500">{l.note}</div>}</td>
                      {canClose && (
                        <td className={`${erp.td} whitespace-nowrap`}>
                          {l.status === 'REQUESTED' && (
                            <span className="flex gap-1" title={block || undefined}>
                              <Btn variant="success" className="h-6 px-2 text-[11px]" disabled={!!block} onClick={() => decideLeave(l, true)}>Duyệt</Btn>
                              <Btn className="h-6 px-2 text-[11px]" disabled={!!block} onClick={() => decideLeave(l, false)}>Từ chối</Btn>
                            </span>
                          )}
                          {l.status === 'REQUESTED' && block && <div className="text-[10.5px] text-rose-700 max-w-[220px] whitespace-normal">Kỳ lương tháng nghỉ đã chốt — code chặn duyệt</div>}
                        </td>
                      )}
                    </tr>
                  );
                }} />
              </tbody>
            </table>
          </div>
        </Panel>
      )}

      <Panel
        title={`Danh sách onsite tháng ${name}`}
        icon={Table2}
        noPad
        actions={canAct && (
          <>
            <span className="text-[12px] text-slate-600">{selRows.length ? <>Đã chọn <b className="text-[#1e3a5f]">{selRows.length}</b> dòng</> : 'Tích chọn dòng để chốt nhiều'}</span>
            <Btn variant="success" icon={Lock} className="h-7" disabled={!selRows.length} onClick={() => closeRows(selRows)}>Chốt</Btn>
            <Btn icon={Unlock} className="h-7" disabled={!selRows.length || lockUnclose} onClick={() => uncloseRows(selRows)}>Bỏ chốt</Btn>
            {selRows.length > 0 && <Btn className="h-7" onClick={() => setSelected([])}>Bỏ chọn</Btn>}
          </>
        )}
        footer={
          <details>
            <summary className="cursor-pointer select-none font-semibold text-[#1e3a5f]">Giải thích các cột</summary>
            <ul className="mt-1.5 grid grid-cols-2 gap-x-6 gap-y-0.5 list-disc ml-4 leading-relaxed text-slate-600">
              <li><b>Onsite trong tháng</b>: ngày của đơn đã duyệt. <b>Ngày công &lt; 30km / ≥ 30km</b> = ngày công được hưởng, phân theo khoảng cách của từng ngày (khớp Payroll); tổng hai cột = Được hưởng (trừ ngày ngoài Hà Nội trước {RULE_FROM.slice(5)}/{RULE_FROM.slice(0, 4)} vẫn hưởng mức cũ).</li>
              <li><b>Được hưởng</b>: ngày công được tính tiền. <b>Không hưởng</b>: chưa đủ 1 ngày công, ngoài Hà Nội, HĐ không áp dụng.</li>
              <li><b>Bổ sung tháng trước</b>: đơn tháng trước duyệt muộn, tính vào kỳ chốt đầu tiên sau khi HOD duyệt.</li>
              <li><b>Truy thu tháng trước</b> (số âm): ngày onsite đã chốt / đã trả, sau đó có phép <b>được duyệt</b> trùng ngày làm giảm tiền ⇒ trừ lại ở kỳ đầu tiên chưa chốt kỳ. Rê chuột / mở chi tiết để xem ghi chú. Phép chờ duyệt chỉ cảnh báo.</li>
              <li><b>Ghi nhận trong kỳ này</b>: Tổng onsite = Được hưởng + Bổ sung − Truy thu tháng trước; Thành tiền trả cùng lương tháng này (có thể âm).</li>
              <li><b>Đơn chưa duyệt</b>: đơn chờ HOD duyệt. <b>Đơn bị từ chối</b>: không tính onsite, không tính tiền.</li>
              <li><b>Ngày chưa ghi nhận</b>: ngày của đơn chờ duyệt hoặc duyệt sau khi đã chốt — tính ở kỳ sau. Đơn nháp không lên báo cáo.</li>
            </ul>
          </details>
        }
      >
        <div className="p-3 border-b border-slate-200">
          <FilterBar right={<><Btn variant="primary" icon={Search} className="h-7" onClick={execute}>Tìm kiếm</Btn><Btn icon={RefreshCw} className="h-7" onClick={resetAll}>Mặc định</Btn></>}>
            <FilterCell label="Tìm"><input className={`${erp.input} w-60`} placeholder="Mã NV, họ tên, mã dự án…" value={fSearch} onChange={(e) => setFSearch(e.target.value)} onKeyUp={(e) => e.key === 'Enter' && execute()} /></FilterCell>
            <FilterCell label="Tháng công">
              <select className={`${erp.input} w-16`} value={fMonth} onChange={(e) => setFMonth(Number(e.target.value))}>{Array.from({ length: 12 }, (_, i) => i + 1).map((x) => <option key={x} value={x}>{x}</option>)}</select>
              <select className={`${erp.input} w-20`} value={fYear} onChange={(e) => setFYear(Number(e.target.value))}>{Array.from({ length: 10 }, (_, i) => NOW.y - 5 + i).map((x) => <option key={x} value={x}>{x}</option>)}</select>
            </FilterCell>
            <FilterCell label="Bộ phận"><select className={`${erp.input} w-36`} value={fDept} onChange={(e) => setFDept(e.target.value)}><option value="">Tất cả</option>{deptList.map((d) => <option key={d}>{d}</option>)}</select></FilterCell>
            <FilterCell label="Mã dự án"><select className={`${erp.input} w-36`} value={fProject} onChange={(e) => setFProject(e.target.value)}><option value="">Tất cả</option>{PROJECTS.map((p) => <option key={p.id} value={p.id}>{p.code}</option>)}</select></FilterCell>
          </FilterBar>
        </div>
        <div className="overflow-x-auto">
          <table className={erp.table}>
            <thead>
              <tr>
                {canAct && <th rowSpan={2} ref={pinRef(0)} style={pin(0, HEAD_BG)} className={`${th} border-t-0 border-l-0`}><input type="checkbox" title="Chọn tất cả dòng có thể chốt" checked={allSel} onChange={() => setSelected(allSel ? [] : selectable.map((x) => x.key))} /></th>}
                <th rowSpan={2} ref={pinRef(1)} style={pin(1, HEAD_BG)} className={`${th} border-t-0 ${canAct ? '' : 'border-l-0'}`}></th>
                <th rowSpan={2} ref={pinRef(2)} style={pin(2, HEAD_BG)} className={`${th} border-t-0`}>#</th>
                <th rowSpan={2} ref={pinRef(3)} style={pin(3, HEAD_BG)} className={`${thL} border-t-0`}>Nhân viên</th>
                <th rowSpan={2} ref={pinRef(4)} style={pin(4, HEAD_BG)} className={`${thL} border-t-0 ${PIN_EDGE}`}>Mã dự án</th>
                <th rowSpan={2} className={`${thL} border-t-0`} title="HR đã chốt số onsite của dòng này vào kỳ chưa">Trạng thái chốt (HR)</th>
                <th colSpan={4} className={`${th} border-t-0`}>Onsite trong tháng</th>
                <th colSpan={2} className={`${th} border-t-0`} title="Đơn tháng trước duyệt muộn, chốt bổ sung vào kỳ này">Bổ sung tháng trước</th>
                <th colSpan={2} className={`${th} border-t-0`} title="Phép duyệt sau khi ngày onsite đã chốt ⇒ trừ lại tiền đã trả (số âm)">Truy thu tháng trước</th>
                <th colSpan={2} className={`${th} border-t-0 bg-[#dbe7f5]`}>Ghi nhận trong kỳ này</th>
                <th colSpan={3} className={`${th} border-t-0 ${canAct ? '' : 'border-r-0'}`}>Chưa vào kỳ này</th>
                {canAct && <th rowSpan={2} style={pinRight(HEAD_BG)} className={`${th} border-t-0 border-r-0 ${PIN_EDGE_R}`}>Thao tác</th>}
              </tr>
              <tr>
                <th className={`${th} font-medium`} title="Ngày công được hưởng tại Hà Nội, cách trụ sở dưới 30km">&lt; 30km{unit('ngày công')}</th>
                <th className={`${th} font-medium`} title="Ngày công được hưởng tại Hà Nội, cách trụ sở từ 30km">≥ 30km{unit('ngày công')}</th>
                <th className={`${th} font-medium`} title="Ngày công được tính tiền trong tháng">Được hưởng{unit('ngày công')}</th>
                <th className={`${th} font-medium`} title="Chưa đủ 1 ngày công, ngoài Hà Nội, HĐ không áp dụng">Không hưởng{unit('ngày')}</th>
                <th className={`${th} font-medium`}>Ngày công{unit('ngày công')}</th>
                <th className={`${th} font-medium`}>Tiền{unit('VNĐ')}</th>
                <th className={`${th} font-medium`}>Ngày công{unit('ngày công')}</th>
                <th className={`${th} font-medium`}>Tiền{unit('VNĐ')}</th>
                <th className={`${th} font-medium bg-[#dbe7f5]`} title="Được hưởng + bổ sung − truy thu tháng trước">Tổng onsite{unit('ngày công')}</th>
                <th className={`${th} font-medium bg-[#dbe7f5]`}>Thành tiền{unit('VNĐ')}</th>
                <th className={`${th} font-medium`} title="Đơn trong tháng còn chờ HOD duyệt">Đơn chưa duyệt{unit('đơn')}</th>
                <th className={`${th} font-medium`} title="Đơn trong tháng bị HOD từ chối">Đơn bị từ chối{unit('đơn')}</th>
                <th className={`${th} font-medium ${canAct ? '' : 'border-r-0'}`} title="Ngày của đơn chờ duyệt hoặc duyệt sau khi đã chốt — tính kỳ sau">Ngày chưa ghi nhận{unit('ngày')}</th>
              </tr>
            </thead>
            <tbody>
              {rows.length === 0 && <tr><td colSpan={COLS} className={`${erp.td} border-x-0 text-center text-slate-400 py-8`}>Không có dữ liệu</td></tr>}
              <PagedRows rows={rows} render={(x, i) => {
                const e = emp(x.employeeId);
                const isOpen = openKey === x.key;
                const sel = selected.includes(x.key);
                const bg = sel ? '#eaf2fc' : isOpen ? '#f3f6fa' : i % 2 ? '#f8fafc' : '#ffffff';
                return (
                  <React.Fragment key={x.key}>
                    <tr className="cursor-pointer [&:hover>td]:!bg-[#eaf2fc]" style={{ background: bg }} onClick={() => setOpenKey(isOpen ? null : x.key)}>
                      {canAct && <td style={pin(0, bg)} className={`${td} text-center border-l-0`} onClick={(ev) => ev.stopPropagation()}><input type="checkbox" disabled={!canChot(x) && (!rowClosed(x) || lockUnclose)} checked={sel} onChange={() => toggle(x.key)} /></td>}
                      <td style={pin(1, bg)} className={`${td} px-1 text-slate-400 ${canAct ? '' : 'border-l-0'}`}>{isOpen ? <ChevronDown size={13} /> : <ChevronRight size={13} />}</td>
                      <td style={pin(2, bg)} className={`${td} text-center text-slate-500`}>{i + 1}</td>
                      <td style={pin(3, bg)} className={td}>
                        <div className="font-semibold text-slate-900 leading-tight">{e.name}</div>
                        <div className="text-[10.5px] text-slate-500 leading-tight"><span className="font-mono">{e.code}</span> · {e.dept}</div>
                      </td>
                      <td style={pin(4, bg)} className={`${td} ${erp.code} ${PIN_EDGE}`} title={proj(x.projectId).name}>{proj(x.projectId).code}</td>
                      <td className={td}>{hrState(x)}</td>
                      <td className={num}>{z(x.lt30)}</td>
                      <td className={num}>{z(x.ge30)}</td>
                      <td className={num}>{z(x.paid, 'font-semibold text-emerald-700')}</td>
                      <td className={num}>{z(x.noPay, 'font-semibold text-rose-600')}</td>
                      <td className={num}>{z(x.carryUnits)}</td>
                      <td className={num}>{x.carryAmount ? money(x.carryAmount) : dash}</td>
                      <td className={num}>{z(x.clawUnits, 'font-semibold text-rose-700')}</td>
                      <td className={num} title={x.claws.map((c) => c.note).join('\n') || undefined}>{x.clawAmount ? <span className="font-semibold text-rose-700">{money(x.clawAmount)}</span> : dash}</td>
                      <td className={`${num} bg-[#f3f7fc] font-bold text-slate-900`}>{z(x.paid + x.carryUnits + x.clawUnits)}</td>
                      <td className={`${num} bg-[#f3f7fc] font-bold ${x.amount + x.carryAmount + x.clawAmount < 0 ? 'text-rose-700' : 'text-slate-900'}`}>{x.amount + x.carryAmount + x.clawAmount ? money(x.amount + x.carryAmount + x.clawAmount) : dash}</td>
                      <td className={num}>{z(x.pendingRecs, 'font-semibold text-amber-700')}</td>
                      <td className={num} title={x.rejectedRecs ? `${x.rejectedRecs} đơn, ${n2(x.rejectedDays)} ngày` : undefined}>{z(x.rejectedRecs, 'font-semibold text-rose-600')}</td>
                      <td className={`${num} ${canAct ? '' : 'border-r-0'}`}>{z(x.pending, 'font-semibold text-amber-700')}</td>
                      {canAct && (
                        <td style={pinRight(bg)} className={`${td} border-r-0 ${PIN_EDGE_R}`} onClick={(ev) => ev.stopPropagation()}>
                          <div className="flex items-center justify-center gap-1">
                            {canChot(x) && <Btn variant="success" icon={Lock} className="h-6 px-2 text-[11px]" onClick={() => closeRows([x])}>Chốt</Btn>}
                            {rowClosed(x) && !lockUnclose && <Btn icon={Unlock} className="h-6 px-2 text-[11px]" onClick={() => uncloseRows([x])}>Bỏ chốt</Btn>}
                            {!canChot(x) && (!rowClosed(x) || lockUnclose) && dash}
                          </div>
                        </td>
                      )}
                    </tr>
                    {isOpen && (
                      <tr>
                        <td colSpan={COLS} className="border border-slate-200 border-x-0 bg-[#f3f6fa] px-6 py-3">
                          <RowDetail row={x} records={records} closings={closings} y={y} m={m} cid={cid} onSetZone={canClose ? setZone : undefined} />
                        </td>
                      </tr>
                    )}
                  </React.Fragment>
                );
              }} />
            </tbody>
            {rows.length > 0 && (
              <tfoot>
                <tr className={erp.totalRow}>
                  <td colSpan={canAct ? 5 : 4} style={{ position: 'sticky', left: 0, zIndex: 2, background: '#fff6d6' }} className={`${erp.td} text-right border-l-0 ${PIN_EDGE}`}>Tổng ({rows.length} dòng)</td>
                  <td className={erp.td} />
                  <td className={num}>{n2(rt.lt30)}</td>
                  <td className={num}>{n2(rt.ge30)}</td>
                  <td className={num}>{n2(rt.paid)}</td>
                  <td className={num}>{n2(rt.noPay)}</td>
                  <td className={num}>{n2(rt.carryUnits)}</td>
                  <td className={num}>{money(rt.carryAmount)}</td>
                  <td className={num}>{n2(rt.clawUnits)}</td>
                  <td className={num}>{money(rt.clawAmount)}</td>
                  <td className={num}>{n2(rt.paid + rt.carryUnits + rt.clawUnits)}</td>
                  <td className={num}>{money(rt.amount + rt.carryAmount + rt.clawAmount)}</td>
                  <td className={num}>{rt.pendingRecs}</td>
                  <td className={num}>{rt.rejectedRecs}</td>
                  <td className={`${num} ${canAct ? '' : 'border-r-0'}`}>{n2(rt.pending)}</td>
                  {canAct && <td style={pinRight('#fff6d6')} className={`${erp.td} border-r-0 ${PIN_EDGE_R}`} />}
                </tr>
              </tfoot>
            )}
          </table>
        </div>
      </Panel>

      <Panel title="Quy tắc nghiệp vụ onsite" icon={BookOpen}>
        <div className="grid grid-cols-1 xl:grid-cols-2 gap-2 text-[12px] leading-relaxed">
          {RULE_GROUPS.map((g, i) => (
            <details key={g.t} open={i < 2} className="group border border-slate-200 rounded-[4px] bg-white">
              <summary className="cursor-pointer select-none px-3 py-1.5 font-semibold text-[#1e3a5f] bg-slate-50 rounded-[4px] group-open:rounded-b-none group-open:border-b group-open:border-slate-200 flex items-center gap-1.5">
                <ChevronRight size={12} className="transition-transform group-open:rotate-90" />{g.t}
              </summary>
              <ul className="list-disc ml-7 mr-3 my-2 text-slate-700 space-y-1">{g.items.map((x, k) => <li key={k}>{x}</li>)}</ul>
            </details>
          ))}
          <details className="group border border-slate-200 rounded-[4px] bg-white xl:col-span-2">
            <summary className="cursor-pointer select-none px-3 py-1.5 font-semibold text-[#1e3a5f] bg-slate-50 rounded-[4px] group-open:rounded-b-none group-open:border-b group-open:border-slate-200 flex items-center gap-1.5">
              <ChevronRight size={12} className="transition-transform group-open:rotate-90" />Lịch sử quyết định (17/11 → 01/12/2026)
            </summary>
            <table className="w-full text-[12px]"><tbody>
              {DECISIONS.map(([d, t]) => <tr key={d + t} className="border-b border-slate-100 last:border-0"><td className="px-3 py-1 w-16 font-mono text-slate-500 align-top">{d}</td><td className="px-3 py-1 text-slate-700">{t}</td></tr>)}
            </tbody></table>
          </details>
        </div>
      </Panel>

      {confirm && <ConfirmModal text={confirm.text} onOk={() => { confirm.onOk(); setConfirm(null); }} onCancel={() => setConfirm(null)} />}
      {toast && (
        <div className={`fixed top-5 right-5 z-[130] px-4 py-2.5 rounded-[4px] shadow-lg flex items-start gap-2 text-[12px] font-semibold max-w-md whitespace-pre-line text-white ${toast.err ? 'bg-rose-700' : 'bg-[#1e3a5f]'}`}>
          {toast.err ? <AlertTriangle size={14} className="shrink-0 mt-px" /> : <CheckCircle2 size={14} className="text-emerald-300 shrink-0 mt-px" />}{toast.text}
        </div>
      )}
    </ErpPage>
  );
};

/** Gom dòng báo cáo theo nhân viên × dự án: ngày đã vào kỳ chốt quy về dự án của đơn mức cao nhất trong ngày;
 *  đơn chờ HOD duyệt / duyệt sau chốt ⇒ "Chưa ghi nhận", đơn bị từ chối ⇒ cột "Đơn bị từ chối" (không tính vào ngày nào). */
export interface ReportRow {
  key: string; employeeId: string; projectId: string; lateApproved: boolean;
  lt30: number; ge30: number; paid: number; amount: number; noPay: number; carryUnits: number; carryAmount: number; pending: number;
  /** Truy thu tháng trước (số âm) — phép duyệt sau khi ngày onsite đã chốt (D-46) */
  clawUnits: number; clawAmount: number; claws: Clawback[];
  /** Số đơn trong tháng còn chờ HOD duyệt */
  pendingRecs: number;
  /** Đơn trong tháng bị HOD từ chối: số đơn / số ngày */
  rejectedRecs: number; rejectedDays: number;
  days: ClosingDay[]; recIds: Set<string>;
}
export function buildRows(records: OnsiteRec[], closings: OnsiteClosing[], y: number, m: number): ReportRow[] {
  const ym = ymKey(y, m);
  const recById = (id: string) => records.find((r) => r.id === id);
  // Đơn đã chốt vào kỳ + đơn còn chốt được (tính thử)
  const lines = computeClosing(records, closings, y, m);
  const map = new Map<string, ReportRow>();
  const get = (employeeId: string, projectId: string) => {
    const key = `${employeeId}|${projectId}`;
    if (!map.has(key)) map.set(key, { key, employeeId, projectId, lateApproved: false, lt30: 0, ge30: 0, paid: 0, amount: 0, noPay: 0, carryUnits: 0, carryAmount: 0, clawUnits: 0, clawAmount: 0, claws: [], pending: 0, pendingRecs: 0, rejectedRecs: 0, rejectedDays: 0, days: [], recIds: new Set() });
    return map.get(key)!;
  };
  const included = new Set<string>();
  lines.forEach((l) => l.detail.forEach((d) => {
    const recs = d.recIds.map(recById).filter((r): r is OnsiteRec => !!r);
    if (!recs.length) return;
    recs.forEach((r) => included.add(r.id));
    const main = [...recs].sort((a, b) => rateOf(b, d.date).rate - rateOf(a, d.date).rate)[0];
    const row = get(l.employeeId, main.projectId);
    recs.forEach((r) => row.recIds.add(r.id));
    row.days.push(d);
    if (d.carry) { if (d.amount > 0) { row.carryUnits += d.unit; row.carryAmount += d.amount; } return; }
    // Cùng cách tính với kỳ chốt / Payroll: ngày công được hưởng, phân theo khoảng cách của ngày
    if (d.zone === 'HN_LT30') row.lt30 += d.unit;
    else if (d.zone === 'HN_GE30') row.ge30 += d.unit;
    if (d.amount > 0) { row.paid += d.unit; row.amount += d.amount; } else row.noPay += 1;
  }));
  // Truy thu: gắn vào dòng dự án của ngày đã chốt (dự án mức cao nhất trong ngày)
  lines.forEach((l) => (l.claws || []).forEach((cb) => {
    const recs = cb.recIds.map(recById).filter((r): r is OnsiteRec => !!r);
    const main = [...recs].sort((a, b) => rateOf(b, cb.date).rate - rateOf(a, cb.date).rate)[0];
    const row = get(l.employeeId, main?.projectId || 'P1');
    row.clawUnits += cb.unit; row.clawAmount += cb.amount; row.claws.push(cb);
  }));
  records.filter((r) => recMonth(r) === ym && r.hodStatus !== 'DRAFT' && !included.has(r.id)).forEach((r) => {
    const st = reportStatus(r.status, r.hodStatus);
    if (st === 'Draft') return;
    const row = get(r.employeeId, r.projectId);
    row.recIds.add(r.id);
    const n = new Set(r.slots.map((s) => s.date)).size;
    if (st === 'Approved') { row.pending += n; row.lateApproved = true; return; } // duyệt sau mốc chốt tháng (log bù / duyệt bù) hoặc đã chốt kỳ khác
    if (st === 'Rejected') { row.rejectedRecs += 1; row.rejectedDays += n; } else { row.pending += n; row.pendingRecs += 1; }
  });
  return [...map.values()].sort((a, b) => emp(a.employeeId).code.localeCompare(emp(b.employeeId).code)
    || proj(a.projectId).code.localeCompare(proj(b.projectId).code));
}

/** Chi tiết một dòng: mỗi ngày onsite một dòng — thông tin đơn + cách tính ngày công / tiền + kết quả chốt. */
export type DetailItem = { date: string; recs: OnsiteRec[]; hours: number; leave?: number; valid?: number; unit?: number; rate?: number; amount?: number; note: string; tone: 'ok' | 'nopay' | 'carry' | 'wait' | 'rej' | 'claw' };
/** Các ngày onsite của một dòng (dùng cho bảng chi tiết và xuất Excel). */
export function detailItems(row: ReportRow, records: OnsiteRec[], closings: OnsiteClosing[], y: number, m: number, cid: string): DetailItem[] {
  type Item = DetailItem;
  const recOf = (id: string) => records.find((r) => r.id === id);
  const covered = new Set(row.days.flatMap((d) => d.recIds));
  const items: Item[] = [
    ...row.days.map((d): Item => {
      const recs = d.recIds.map(recOf).filter((r): r is OnsiteRec => !!r);
      const main = [...recs].sort((a, b) => rateOf(b, d.date).rate - rateOf(a, d.date).rate)[0];
      const why = d.rate === 0 ? recs.map((r) => rateOf(r, d.date).why).find(Boolean) || 'Không được hỗ trợ'
        : d.unit === 0 ? `Chưa đủ 1 ngày công (${n2(d.valid)}h hợp lệ) — không tính tiền` : rateOf(main, d.date).why || '';
      const state = main?.closingId === cid ? 'Đã chốt' : 'Sẽ chốt';
      // Phép chờ duyệt trùng ngày: chưa trừ; duyệt sau khi chốt ⇒ truy thu kỳ sau (D-47)
      const pend = pendingLeavesOn(row.employeeId, d.date);
      const warn = pend.length ? `⚠ Phép ${pend.map((l) => l.code).join(', ')} chờ duyệt — chưa trừ; duyệt sau khi chốt ⇒ truy thu` : '';
      const zoneMiss = recs.some((r) => slotOf(r, d.date)?.zoneMissing) ? '⚠ Chưa khai khoảng cách — tạm tính < 30km' : '';
      const note = [d.carry ? 'Bổ sung tháng trước' : '', why, state, zoneMiss, warn].filter(Boolean).join(' · ');
      return { date: d.date, recs, hours: d.hours, leave: d.leave, valid: d.valid, unit: d.unit, rate: d.rate, amount: d.amount, note, tone: d.amount === 0 ? 'nopay' : d.carry ? 'carry' : 'ok' };
    }),
    ...[...row.recIds].filter((id) => !covered.has(id)).map(recOf).filter((r): r is OnsiteRec => !!r).flatMap((r) => r.slots.map((sl): Item => {
      const st = reportStatus(r.status, r.hodStatus);
      const e = evalClosing(r, closings, y, m);
      const note = st === 'Rejected' ? 'Đơn bị từ chối — không tính onsite, không tính tiền'
        : st === 'Approved' ? e.why
          : 'Chờ HOD duyệt — chưa ghi nhận; duyệt sau mốc chốt tháng ⇒ bổ sung tháng sau';
      return { date: sl.date, recs: [r], hours: sl.hours, note, tone: st === 'Rejected' ? 'rej' : 'wait' };
    })),
    ...row.claws.map((cb): Item => ({
      date: cb.date, recs: cb.recIds.map(recOf).filter((r): r is OnsiteRec => !!r), hours: cb.hours, leave: cb.leaveNow, valid: cb.valid,
      unit: cb.unit, rate: cb.rate, amount: cb.amount, note: cb.note, tone: 'claw',
    })),
  ].sort((a, b) => a.date.localeCompare(b.date));
  return items;
}
export const RowDetail: React.FC<{ row: ReportRow; records: OnsiteRec[]; closings: OnsiteClosing[]; y: number; m: number; cid: string; onSetZone?: (recId: string, date: string, zone: SiteZone) => void }> = ({ row, records, closings, y, m, cid, onSetZone }) => {
  type Item = DetailItem;
  const items = detailItems(row, records, closings, y, m, cid);
  const toneCls: Record<Item['tone'], string> = { ok: 'bg-white', carry: 'bg-[#eaf2fc]', nopay: 'bg-rose-50/70', wait: 'bg-amber-50/70', rej: 'bg-slate-100 text-slate-500', claw: 'bg-rose-50' };
  const noteCls: Record<Item['tone'], string> = { ok: 'text-slate-500', carry: 'text-[#1f5fa8]', nopay: 'text-rose-700', wait: 'text-amber-700', rej: 'text-slate-500', claw: 'text-rose-700 font-semibold' };
  const c = erp.td;
  const num = (v?: number) => (v === undefined ? <span className="text-slate-300">—</span> : n2(v));
  return (
    <table className={`${erp.table} text-[12px] bg-white`}>
      <thead>
        <tr>
          {['Ngày', 'Thứ', 'Mã đơn', 'Địa điểm làm việc', 'Khoảng cách', 'Trạng thái', 'Giờ onsite', 'Giờ phép', 'Giờ hợp lệ', 'Ngày công', 'Mức (đ)', 'Thành tiền (đ)', 'Ghi chú'].map((h) => <th key={h} className={`${erp.th} text-left`}>{h}</th>)}
        </tr>
      </thead>
      <tbody>
        <PagedRows rows={items} render={(it, i) => {
          const main = it.recs[0];
          return (
            <tr key={`${it.date}-${i}`} className={toneCls[it.tone]}>
              <td className={`${c} py-1 whitespace-nowrap`}>{fmtD(it.date)}</td>
              <td className={`${c} ${['T7', 'CN'].includes(dow(it.date)) ? 'text-amber-700 font-semibold' : ''}`}>{dow(it.date)}</td>
              <td className={`${c} ${erp.code} whitespace-nowrap`}>{it.recs.map((r) => r.code).join(', ')}</td>
              <td className={c}>{[...new Set(it.recs.map((r) => slotOf(r, it.date)?.address || ''))].join('; ')}</td>
              <td className={`${c} whitespace-nowrap`} title={[...new Set(it.recs.map((r) => slotOf(r, it.date)?.zone).filter(Boolean).map((z) => ZONE_LABEL[z!]))].join('; ')}>
                {[...new Set(it.recs.map((r) => slotOf(r, it.date)?.zone).filter(Boolean).map((z) => ZONE_SHORT[z!]))].join(', ')}
                {it.tone !== 'claw' && it.recs.filter((r) => slotOf(r, it.date)?.zoneMissing).map((r) => (
                  <div key={r.id} className="text-[10.5px] font-semibold text-amber-700" onClick={(e) => e.stopPropagation()}>
                    mặc định — chưa khai
                    {onSetZone && !r.closingId && (
                      <select className="ml-1 h-6 border border-amber-300 rounded-[3px] text-[11px] bg-white" value="" title={`Bổ sung khoảng cách ${r.code}`} onChange={(e) => e.target.value && onSetZone(r.id, it.date, e.target.value as SiteZone)}>
                        <option value="">Bổ sung…</option>
                        {(Object.keys(ZONE_SHORT) as SiteZone[]).map((z) => <option key={z} value={z}>{ZONE_SHORT[z]}</option>)}
                      </select>
                    )}
                  </div>
                ))}
              </td>
              <td className={c}>{it.tone === 'claw' ? <span className="text-[11px] font-semibold text-rose-700">Truy thu</span> : main && <Badge v={reportStatus(main.status, main.hodStatus)} />}</td>
              <td className={`${c} text-right`}>{n2(it.hours)}</td>
              <td className={`${c} text-right ${it.leave ? 'text-amber-700 font-semibold' : 'text-slate-300'}`}>{num(it.leave)}</td>
              <td className={`${c} text-right`}>{num(it.valid)}</td>
              <td className={`${c} text-right font-bold`}>{num(it.unit)}</td>
              <td className={`${c} text-right`}>{it.rate === undefined ? <span className="text-slate-300">—</span> : it.rate ? money(it.rate) : <span className="text-rose-600">0</span>}</td>
              <td className={`${c} text-right font-semibold`}>{it.amount === undefined ? <span className="text-slate-300">—</span> : money(it.amount)}</td>
              <td className={`${c} ${noteCls[it.tone]}`}>{it.note}</td>
            </tr>
          );
        }} />
      </tbody>
      <tfoot>
        <tr className={erp.totalRow}>
          <td colSpan={9} className={`${c} text-right`}>Tổng</td>
          <td className={`${c} text-right`}>{n2(items.reduce((t, x) => t + (x.amount ? x.unit || 0 : 0), 0))}</td>
          <td className={c} />
          <td className={`${c} text-right`}>{money(items.reduce((t, x) => t + (x.amount || 0), 0))}</td>
          <td className={`${c} font-normal text-slate-500`}>Giờ hợp lệ = giờ onsite − giờ phép đã duyệt (tối đa 8) · đủ 8h = 1 ngày công × mức · dòng Truy thu: số âm</td>
        </tr>
      </tfoot>
    </table>
  );
};
