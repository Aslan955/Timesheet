/**
 * ReceivableImportModal — "Import dữ liệu cũ" của màn Công nợ phải thu.
 *  Bước 1: tải file mẫu (cột như file "Phải thu" + Thuế) hoặc dùng file theo dõi công nợ đang có.
 *  Bước 2: chọn file .xlsx / .xls / .csv — tự tìm dòng tiêu đề có "Mã dự án" và "Số hóa đơn", đọc theo TÊN cột (thứ tự cột tuỳ ý).
 *          Các cột tự tính (Tên dự án, Thành tiền VNĐ, Doanh thu, Tiền thuế, Tổng cộng, Còn phải TT, Số ngày chậm) được bỏ qua — hệ thống tính lại.
 *  Xem trước: từng dòng Hợp lệ / Cảnh báo / Lỗi. Dòng lỗi bị bỏ qua, chỉ import dòng hợp lệ (kể cả dòng có cảnh báo).
 *  Số "Đã TT" trong file ⇒ 1 lần thu (ngày = Ngày thanh toán thực tế; không có thì ngày import) để tính Còn phải TT / Số ngày chậm.
 */
import React, { useState } from 'react';
import * as XLSX from 'xlsx';
import { AlertCircle, AlertTriangle, CheckCircle2, Download, FileSpreadsheet, Upload, X } from 'lucide-react';
import { useBusinessProjects } from '../business/BusinessProjectContext';
import { Receivable, VatRate, revenueOf, taxOf, todayIso, totalOf, useReceivables, vatLabel } from '../business/ReceivableContext';
import { Btn, Tag, erp } from './erp/Erp';

import { PagedRows } from './erp/Paging';
const BY = 'Kế toán công nợ';
const fmt = (v: number) => Math.round(v || 0).toLocaleString('en-US');
const dmy = (d: string) => (d ? d.split('-').reverse().join('/') : '');
/** Bỏ dấu, chữ thường, chỉ giữ chữ / số — để so tên cột. */
const norm = (s: unknown) =>
  String(s ?? '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/đ/gi, 'd')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');

type Key = 'division' | 'code' | 'content' | 'invoiceDate' | 'invoiceNo' | 'currency' | 'amountFx' | 'rate' | 'vat' | 'paid' | 'due' | 'paidDate' | 'note';
/** Tên cột (đã norm) → trường. Cột không có trong bảng này (Tên dự án, Thành tiền VNĐ, Doanh thu, Tiền thuế, Tổng cộng, Còn phải TT, Số ngày chậm…) bị bỏ qua. */
const colKey = (h: string): Key | null => {
  if (h === 'khoi') return 'division';
  if (h === 'maduan') return 'code';
  if (h === 'noidung') return 'content';
  if (h === 'ngayhoadon') return 'invoiceDate';
  if (h === 'sohoadon') return 'invoiceNo';
  if (h === 'loaitien' || h === 'loaitiente') return 'currency';
  if (h.startsWith('sotiennguyente')) return 'amountFx';
  if (h === 'tygia') return 'rate';
  if (h === 'thue' || h.startsWith('thuesuat') || h === 'thuegtgt') return 'vat';
  if (h === 'datt' || h === 'dathanhtoan') return 'paid';
  if (h.startsWith('hanthanhtoan')) return 'due';
  if (h.startsWith('ngaythanhtoanthucte')) return 'paidDate';
  if (h === 'ghichu') return 'note';
  return null;
};

const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
/** Ngày: ô ngày Excel / số serial / "dd/mm/yyyy" / "yyyy-mm-dd" ⇒ YYYY-MM-DD; rỗng ⇒ ''; sai ⇒ null. */
const parseDate = (v: unknown): string | null => {
  if (v == null || v === '') return '';
  if (v instanceof Date) return isNaN(v.getTime()) ? null : iso(v);
  if (typeof v === 'number') {
    const p = XLSX.SSF.parse_date_code(v);
    return p ? `${p.y}-${String(p.m).padStart(2, '0')}-${String(p.d).padStart(2, '0')}` : null;
  }
  const t = String(v).trim();
  let m = t.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/);
  if (m) {
    const [d, mo, y] = [+m[1], +m[2], +m[3]];
    const x = new Date(y, mo - 1, d);
    return x.getMonth() === mo - 1 && x.getDate() === d ? iso(x) : null;
  }
  m = t.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
  if (m) return `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}`;
  return null;
};
/**
 * Số: ô số Excel ⇒ giữ nguyên (kể cả số lẻ 483.75); ô chữ ⇒ nhận cả 2 kiểu viết:
 *  - kiểu Mỹ "1,234,567.50" / "3,195.65" / "483.75";
 *  - kiểu Việt Nam "1.234.567,50" / "4.333,33" / "483,75" (dấu phẩy là phần thập phân);
 *  - có cả "." và "," ⇒ dấu đứng sau cùng là dấu thập phân; chỉ có nhóm 3 chữ số ("1,234,567" / "1.234.567") ⇒ dấu phân cách hàng nghìn.
 * Bỏ khoảng trắng và đơn vị tiền ở cuối (VND, VNĐ, đ, USD…). Rỗng ⇒ undefined; sai ⇒ NaN.
 */
const parseNumber = (v: unknown): number | undefined => {
  if (v == null || v === '') return undefined;
  if (typeof v === 'number') return v;
  let t = String(v).trim().replace(/\s/g, '').replace(/(VNĐ|đ|[A-Za-z]{3})$/i, '');
  if (!t) return undefined;
  const dot = t.lastIndexOf('.');
  const comma = t.lastIndexOf(',');
  if (dot >= 0 && comma >= 0) t = comma > dot ? t.replace(/\./g, '').replace(',', '.') : t.replace(/,/g, '');
  else if (comma >= 0) t = /^-?\d{1,3}(,\d{3})+$/.test(t) ? t.replace(/,/g, '') : (t.match(/,/g) || []).length === 1 ? t.replace(',', '.') : 'x';
  else if (dot >= 0 && /^-?\d{1,3}(\.\d{3})+$/.test(t)) t = t.replace(/\./g, ''); // "1.234.567" / "300.000" kiểu Việt Nam
  const n = Number(t);
  return Number.isFinite(n) ? n : NaN;
};
/** Thuế: "Không chịu thuế" / "KCT" / "0%" / "8%" / "10%" / 0.08 / 8 ⇒ mã; rỗng ⇒ ''; sai ⇒ null. */
const parseVat = (v: unknown): VatRate | '' | null => {
  if (v == null || v === '') return '';
  const s = norm(v);
  if (s === 'kct' || s.startsWith('khongchiuthue')) return 'KCT';
  const n = typeof v === 'number' ? (v <= 1 ? Math.round(v * 100) : v) : Number(String(v).replace('%', '').replace(',', '.').trim());
  return n === 0 ? '0' : n === 8 ? '8' : n === 10 ? '10' : null;
};

export type ImportRow = { line: number; errors: string[]; warnings: string[]; rec?: Receivable; code: string; invoiceNo: string };

/** badDebt: mở từ tab Công nợ khó đòi ⇒ các dòng import nằm ở tab đó. */
export const ReceivableImportModal: React.FC<{ onClose: () => void; flash: (m: string, k?: 'ok' | 'error') => void; badDebt?: boolean }> = ({ onClose, flash, badDebt }) => {
  const { items, currencies, importMany, viewer } = useReceivables();
  const { projects } = useBusinessProjects();
  const [file, setFile] = useState<File | null>(null);
  const [fileErr, setFileErr] = useState('');
  const [rows, setRows] = useState<ImportRow[] | null>(null);
  const [busy, setBusy] = useState(false);

  const downloadTemplate = () => {
    const head = ['Khối', 'Mã dự án', 'Tên dự án', 'Nội dung', 'Ngày hóa đơn', 'Số hóa đơn', 'Loại tiền', 'Số tiền nguyên tệ', 'Tỷ giá', 'Thuế', 'Đã TT', 'Hạn thanh toán theo quy định', 'Ngày thanh toán thực tế', 'Ghi chú'];
    const ex = [
      ['G2', '045.112', 'Hệ thống bán lẻ đa kênh', 'Phí vận hành tháng 06/2026', '05/07/2026', 'CU-000101', 'VND', 300_000_000, 1, '8%', 324_000_000, '04/08/2026', '20/08/2026', 'Dữ liệu cũ — đã thu đủ'],
      ['G4', '061.020', 'Nền tảng IoT nhà máy', 'Phí bảo trì quý 2/2026', '30/06/2026', 'CU-000102', 'USD', 12_000, 25_400, '0%', 150_000_000, '30/07/2026', '', 'Dữ liệu cũ — thu một phần'],
    ];
    const ws = XLSX.utils.aoa_to_sheet([head, ...ex]);
    ws['!cols'] = [6, 10, 28, 34, 13, 12, 9, 16, 10, 16, 16, 16, 16, 30].map((w) => ({ wch: w }));
    const guide = XLSX.utils.aoa_to_sheet([
      ['HƯỚNG DẪN IMPORT DỮ LIỆU CŨ — CÔNG NỢ PHẢI THU'],
      [''],
      ['1. Mỗi dòng là 1 hóa đơn phải thu. Thứ tự cột tuỳ ý — hệ thống đọc theo TÊN cột ở dòng tiêu đề (dòng có "Mã dự án" và "Số hóa đơn").'],
      ['2. Bắt buộc: Nội dung, Ngày hóa đơn, Số hóa đơn (không trùng), Số tiền nguyên tệ (> 0), Hạn thanh toán theo quy định (không trước ngày hóa đơn). Mã dự án không bắt buộc — có nhập thì phải có trong Danh sách dự án; để trống ⇒ công nợ không gắn dự án, không đồng bộ sang Báo cáo hiệu quả dự án.'],
      ['3. Loại tiền: mã trong danh mục (VND, USD, EUR, JPY, SGD… hoặc loại đã thêm bằng nút +); trống ⇒ VND. Tỷ giá: VND = 1; ngoại tệ trống ⇒ lấy tỷ giá tham khảo của danh mục.'],
      ['4. Thuế: Không chịu thuế / 0% / 8% / 10%; trống ⇒ coi như Không chịu thuế (Tổng cộng = Doanh thu).'],
      ['5. Đã TT (VNĐ, gồm thuế): số đã thu đến nay, không vượt Tổng cộng. Thu đủ ⇒ bắt buộc Ngày thanh toán thực tế (để tính số ngày chậm). Thu một phần không có ngày ⇒ ghi nhận ngày import.'],
      ['6. Tên dự án, Khối lấy theo Mã dự án; Doanh thu, Tiền thuế, Tổng cộng, Còn phải TT, Số ngày chậm do hệ thống tính lại (cột trong file được bỏ qua).'],
      ['7. Ngày dạng dd/mm/yyyy hoặc ô ngày Excel. Số tiền dạng số hoặc 1,234,567.'],
      ['8. Dòng lỗi bị bỏ qua; chỉ import các dòng hợp lệ. File cũ theo mẫu "Phải thu" (có cột Thành tiền VNĐ, Còn phải TT…) cũng import được.'],
    ]);
    guide['!cols'] = [{ wch: 150 }];
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Phải thu');
    XLSX.utils.book_append_sheet(wb, guide, 'Hướng dẫn');
    XLSX.writeFile(wb, 'Mau_import_cong_no_phai_thu.xlsx');
  };

  const analyse = async (f: File) => {
    setBusy(true);
    setFileErr('');
    setRows(null);
    try {
      if (!/\.(xlsx|xls|csv)$/i.test(f.name)) throw new Error('Chỉ nhận file Excel (.xlsx, .xls) hoặc .csv.');
      // Ngày đọc dạng số serial rồi đổi bằng SSF.parse_date_code (không dùng cellDates để tránh lệch 1 ngày do múi giờ).
      const wb = XLSX.read(await f.arrayBuffer(), { type: 'array' });
      // Sheet "Phải thu" nếu có, không thì sheet đầu tiên có dòng tiêu đề hợp lệ.
      const sheets = [...wb.SheetNames].sort((a, b) => (norm(b) === 'phaithu' ? 1 : 0) - (norm(a) === 'phaithu' ? 1 : 0));
      let found: { aoa: unknown[][]; hr: number; map: Partial<Record<Key, number>> } | null = null;
      for (const name of sheets) {
        const aoa = XLSX.utils.sheet_to_json<unknown[]>(wb.Sheets[name], { header: 1, raw: true, defval: '' });
        for (let i = 0; i < Math.min(aoa.length, 15); i++) {
          const hs = (aoa[i] || []).map(norm);
          if (hs.includes('maduan') && hs.includes('sohoadon')) {
            const map: Partial<Record<Key, number>> = {};
            hs.forEach((h, j) => {
              const k = colKey(h);
              if (k && map[k] === undefined) map[k] = j;
            });
            found = { aoa, hr: i, map };
            break;
          }
        }
        if (found) break;
      }
      if (!found) throw new Error('Không thấy dòng tiêu đề có "Mã dự án" và "Số hóa đơn". Hãy dùng file mẫu.');
      const { aoa, hr, map } = found;
      const missing = (['content', 'invoiceDate', 'invoiceNo', 'amountFx', 'due'] as Key[]).filter((k) => map[k] === undefined);
      if (missing.length) {
        const label: Record<string, string> = { code: 'Mã dự án', content: 'Nội dung', invoiceDate: 'Ngày hóa đơn', invoiceNo: 'Số hóa đơn', amountFx: 'Số tiền nguyên tệ', due: 'Hạn thanh toán theo quy định' };
        throw new Error(`File thiếu cột bắt buộc: ${missing.map((k) => label[k]).join(', ')}.`);
      }
      const get = (r: unknown[], k: Key) => (map[k] === undefined ? '' : r[map[k]!]);
      const str = (r: unknown[], k: Key) => String(get(r, k) ?? '').trim();
      const seen = new Map<string, number>();
      const today = todayIso();
      const out: ImportRow[] = [];
      for (let i = hr + 1; i < aoa.length; i++) {
        const r = aoa[i] || [];
        const code = str(r, 'code');
        const invoiceNo = str(r, 'invoiceNo');
        // Dòng trống / dòng ghi chú (không có Mã dự án, Số HĐ, Ngày HĐ) ⇒ bỏ qua, không báo.
        if (!code && !invoiceNo && !str(r, 'invoiceDate')) continue;
        const errors: string[] = [];
        const warnings: string[] = [];
        const p = projects.find((x) => x.masterCode === code);
        // Mã dự án không bắt buộc (D-22 g): trống ⇒ công nợ không gắn dự án, không đồng bộ sang Báo cáo hiệu quả dự án
        if (!code) warnings.push('Không có Mã dự án — công nợ không gắn dự án, không đồng bộ sang Báo cáo hiệu quả dự án');
        else if (!p) errors.push(`Mã dự án ${code} không có trong Danh sách dự án`);
        const div = str(r, 'division');
        if (p && div && norm(div) !== norm(p.division)) warnings.push(`Khối trong file (${div}) khác khối của dự án — lấy ${p.division}`);
        const content = str(r, 'content');
        if (!content) errors.push('Thiếu Nội dung');
        const invoiceDate = parseDate(get(r, 'invoiceDate'));
        if (!invoiceDate) errors.push(invoiceDate === '' ? 'Thiếu Ngày hóa đơn' : 'Ngày hóa đơn sai định dạng');
        if (!invoiceNo) errors.push('Thiếu Số hóa đơn');
        else if (items.some((x) => x.invoiceNo.trim().toLowerCase() === invoiceNo.toLowerCase())) errors.push(`Số hóa đơn ${invoiceNo} đã có trong hệ thống`);
        else if (seen.has(invoiceNo.toLowerCase())) errors.push(`Số hóa đơn ${invoiceNo} trùng dòng ${seen.get(invoiceNo.toLowerCase())}`);
        if (invoiceNo) seen.set(invoiceNo.toLowerCase(), i + 1);
        let currency = str(r, 'currency').toUpperCase();
        if (!currency) {
          currency = 'VND';
          warnings.push('Không có Loại tiền — coi như VND');
        }
        const cur = currencies.find((c) => c.code === currency);
        if (!cur) errors.push(`Loại tiền ${currency} chưa có trong danh mục (thêm bằng nút + ở màn Tạo công nợ)`);
        const amountFxRaw = parseNumber(get(r, 'amountFx'));
        // Số tiền nguyên tệ: ngoại tệ lấy 2 chữ số thập phân, VND lấy tới đồng
        const amountFx = amountFxRaw === undefined || Number.isNaN(amountFxRaw) ? amountFxRaw : currency === 'VND' ? Math.round(amountFxRaw) : Math.round(amountFxRaw * 100) / 100;
        if (amountFx !== undefined && !Number.isNaN(amountFx) && amountFx !== amountFxRaw) warnings.push(`Số tiền nguyên tệ ${amountFxRaw} được làm tròn thành ${amountFx} (${currency === 'VND' ? 'VND tới đồng' : '2 chữ số thập phân'})`);
        if (amountFx === undefined || Number.isNaN(amountFx) || amountFx <= 0) errors.push('Số tiền nguyên tệ phải là số lớn hơn 0');
        let rate = parseNumber(get(r, 'rate'));
        if (currency === 'VND') {
          if (rate !== undefined && rate !== 1) warnings.push('VND: tỷ giá luôn = 1');
          rate = 1;
        } else if (rate === undefined) {
          if (cur?.refRate) {
            rate = cur.refRate;
            warnings.push(`Không có Tỷ giá — lấy tỷ giá tham khảo ${fmt(cur.refRate)}`);
          } else errors.push('Thiếu Tỷ giá');
        } else if (Number.isNaN(rate) || rate <= 0) errors.push('Tỷ giá phải là số lớn hơn 0');
        let vat = parseVat(get(r, 'vat'));
        if (vat === null) errors.push('Thuế chỉ nhận: Không chịu thuế, 0%, 8%, 10%');
        if (vat === '') {
          vat = 'KCT';
          warnings.push('Không có Thuế — coi như Không chịu thuế (Tổng cộng = Doanh thu)');
        }
        const due = parseDate(get(r, 'due'));
        if (!due) errors.push(due === '' ? 'Thiếu Hạn thanh toán' : 'Hạn thanh toán sai định dạng');
        else if (invoiceDate && due < invoiceDate) errors.push('Hạn thanh toán trước ngày hóa đơn');
        const base = { amountFx: amountFx || 0, rate: rate || 0, vat: (vat || 'KCT') as VatRate };
        const total = totalOf(base);
        // Đã TT là tiền VNĐ ⇒ làm tròn tới đồng; lệch Tổng cộng ±1 đồng do làm tròn (số nguyên tệ / tỷ giá có lẻ) ⇒ coi như thu đủ
        const paidRaw = parseNumber(get(r, 'paid'));
        const paid = paidRaw === undefined || Number.isNaN(paidRaw) ? paidRaw : Math.abs(Math.round(paidRaw) - total) <= 1 && total ? total : Math.round(paidRaw);
        const paidDate = parseDate(get(r, 'paidDate'));
        if (paid !== undefined && (Number.isNaN(paid) || paid < 0)) errors.push('Đã TT phải là số ≥ 0');
        else if (paid && total && paid > total) errors.push(`Đã TT (${fmt(paid)}) lớn hơn Tổng cộng (${fmt(total)})`);
        if (paidDate === null) errors.push('Ngày thanh toán thực tế sai định dạng');
        else if (paidDate && invoiceDate && paidDate < invoiceDate) errors.push('Ngày thanh toán thực tế trước ngày hóa đơn');
        else if (paidDate && paidDate > today) errors.push('Ngày thanh toán thực tế sau hôm nay');
        const full = !!paid && paid === total;
        if (full && !paidDate) errors.push('Đã thu đủ nhưng thiếu Ngày thanh toán thực tế (cần để tính số ngày chậm)');
        if (paid && !full && !paidDate) warnings.push('Thu một phần, không có ngày thu — ghi nhận ngày import');
        if (paid && !full && paidDate) warnings.push('Chưa thu đủ — Ngày thanh toán thực tế dùng làm ngày của số Đã TT');
        if (!paid && paidDate) warnings.push('Có Ngày thanh toán thực tế nhưng Đã TT = 0 — bỏ qua ngày này');
        const row: ImportRow = { line: i + 1, errors, warnings, code, invoiceNo };
        if (!errors.length) {
          const at = new Date().toISOString();
          const payDate = paidDate || today;
          row.rec = {
            id: `CN-I${Date.now()}-${i}`,
            imported: true,
            division: p?.division || '',
            projectCode: p?.masterCode || '',
            projectName: p?.name || '',
            content,
            invoiceDate: invoiceDate!,
            invoiceNo,
            currency,
            amountFx: amountFx!,
            rate: rate!,
            vat: base.vat,
            dueDate: due!,
            note: str(r, 'note') || undefined,
            payments: paid ? [{ id: `P-I${Date.now()}-${i}`, date: payDate, amount: Math.round(paid), note: 'Số Đã TT từ dữ liệu cũ', by: BY, at }] : [],
            history: [
              { at, by: BY, action: 'Import dữ liệu cũ', detail: `Import từ file ${f.name} (dòng ${i + 1}) — doanh thu ${fmt(revenueOf(base))}, thuế ${vatLabel(base.vat)}, tổng cộng ${fmt(total)} VNĐ` },
              ...(paid ? [{ at, by: BY, action: 'Thu tiền' as const, detail: `Thu ${fmt(paid)} VNĐ ngày ${dmy(payDate)} — số Đã TT từ dữ liệu cũ` }] : []),
            ],
          };
        }
        out.push(row);
      }
      if (!out.length) throw new Error('File không có dòng dữ liệu nào dưới dòng tiêu đề.');
      setRows(out);
    } catch (e) {
      setFileErr((e as Error).message || 'Không đọc được file.');
    } finally {
      setBusy(false);
    }
  };

  const ok = rows?.filter((r) => r.rec) || [];
  const bad = rows?.filter((r) => !r.rec) || [];
  const warn = ok.filter((r) => r.warnings.length);
  const doImport = () => {
    if (!ok.length) return;
    const sent = importMany(ok.map((r) => (badDebt ? { ...r.rec!, badDebt: true } : r.rec!)), viewer);
    flash(`Đã import ${ok.length} hóa đơn công nợ${bad.length ? `, bỏ qua ${bad.length} dòng lỗi` : ''}${sent ? ` · đã gửi email Phát sinh khoản thu (gộp 1 email / người) tới ${sent} người` : ''}`);
    onClose();
  };
  const th = `${erp.th} border-t-0`;
  return (
    <div className="fixed inset-0 z-[110] bg-slate-900/40 flex items-center justify-center p-4" onMouseDown={onClose}>
      <div className="bg-white rounded-[4px] shadow-xl w-full max-w-6xl border border-slate-300 flex flex-col max-h-[92vh]" onMouseDown={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between px-4 h-10 bg-[#1e3a5f] text-white rounded-t-[4px] shrink-0">
          <h3 className="text-[13px] font-bold flex items-center gap-2">
            <Upload size={14} /> Import dữ liệu công nợ cũ{badDebt ? ' vào Công nợ khó đòi' : ''}
          </h3>
          <button onClick={onClose} className="text-white/80 hover:text-white">
            <X size={16} />
          </button>
        </div>
        <div className="p-4 space-y-3 text-[12.5px] overflow-auto">
          <div className="grid md:grid-cols-2 gap-3">
            <div className="border border-slate-200 rounded-[3px] p-3 space-y-2">
              <p className="font-bold text-[#1e3a5f]">Bước 1 — Chuẩn bị file</p>
              <p className="text-slate-600">
                Dùng file mẫu, hoặc file theo dõi công nợ đang có theo mẫu "Phải thu". Hệ thống đọc theo tên cột; các cột tự tính (Thành tiền VNĐ, Doanh thu, Tiền thuế, Tổng cộng, Còn phải TT, Số ngày chậm) được bỏ qua.
              </p>
              <Btn icon={Download} className="h-7" onClick={downloadTemplate} data-testid="imp-template">
                Tải file mẫu
              </Btn>
            </div>
            <div className="border border-slate-200 rounded-[3px] p-3 space-y-2">
              <p className="font-bold text-[#1e3a5f]">Bước 2 — Chọn file (.xlsx, .xls, .csv)</p>
              <label className="flex items-center gap-2 border border-dashed border-slate-300 rounded-[3px] px-3 py-2.5 cursor-pointer hover:bg-slate-50">
                <FileSpreadsheet size={18} className="text-emerald-700" />
                <span className="truncate">{file ? file.name : 'Bấm để chọn file…'}</span>
                <input
                  type="file"
                  accept=".xlsx,.xls,.csv"
                  className="hidden"
                  data-testid="imp-file"
                  onChange={(e) => {
                    const fl = e.target.files?.[0] || null;
                    setFile(fl);
                    if (fl) analyse(fl);
                    e.target.value = '';
                  }}
                />
              </label>
              {busy && <p className="text-slate-500">Đang đọc file…</p>}
              {fileErr && (
                <p className="flex items-center gap-1 text-rose-600 font-semibold">
                  <AlertCircle size={13} /> {fileErr}
                </p>
              )}
            </div>
          </div>

          {rows && (
            <>
              <div className="flex flex-wrap items-center gap-2" data-testid="imp-summary">
                <span className="font-bold text-[#1e3a5f]">Xem trước {rows.length} dòng:</span>
                <Tag cls="bg-emerald-50 text-emerald-700 border-emerald-300" icon={CheckCircle2}>
                  {`${ok.length} hợp lệ`}
                </Tag>
                {warn.length > 0 && (
                  <Tag cls="bg-amber-50 text-amber-800 border-amber-300" icon={AlertTriangle}>
                    {`${warn.length} có cảnh báo (vẫn import)`}
                  </Tag>
                )}
                {bad.length > 0 && (
                  <Tag cls="bg-rose-50 text-rose-700 border-rose-300" icon={AlertCircle}>
                    {`${bad.length} lỗi (bỏ qua)`}
                  </Tag>
                )}
                <span className="ml-auto text-slate-500">
                  Tổng cộng các dòng hợp lệ: <b className="text-slate-800">{fmt(ok.reduce((s, r) => s + totalOf(r.rec!), 0))}</b> · Đã TT:{' '}
                  <b className="text-slate-800">{fmt(ok.reduce((s, r) => s + r.rec!.payments.reduce((a, p) => a + p.amount - (p.fxDiff || 0), 0), 0))}</b>
                </span>
              </div>
              <div className="border border-slate-300 rounded-[3px] overflow-auto max-h-[46vh]">
                <table className={erp.table} data-testid="imp-table">
                  <thead className="sticky top-0">
                    <tr>
                      {['Dòng', 'Kết quả', 'Ghi chú kiểm tra', 'Mã dự án', 'Số HĐ', 'Ngày HĐ', 'Loại tiền', 'Nguyên tệ', 'Tỷ giá', 'Doanh thu', 'Thuế', 'Tổng cộng', 'Đã TT', 'Hạn TT'].map((h, i) => (
                        <th key={h} className={`${th} ${i === 0 ? 'border-l-0' : ''} ${i === 2 ? 'text-left' : ''} ${i === 13 ? 'border-r-0' : ''}`}>
                          {h}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    <PagedRows rows={rows} render={(r) => {
                      const x = r.rec;
                      return (
                        <tr key={r.line} className={`${erp.tr} ${!x ? '!bg-rose-50/70' : r.warnings.length ? '!bg-amber-50/50' : ''}`}>
                          <td className={`${erp.td} border-l-0 text-center`}>{r.line}</td>
                          <td className={`${erp.td} whitespace-nowrap`}>
                            {!x ? <Tag cls="bg-rose-50 text-rose-700 border-rose-300">Lỗi</Tag> : r.warnings.length ? <Tag cls="bg-amber-50 text-amber-800 border-amber-300">Cảnh báo</Tag> : <Tag cls="bg-emerald-50 text-emerald-700 border-emerald-300">Hợp lệ</Tag>}
                          </td>
                          <td className={`${erp.td} min-w-[300px] text-[12px]`}>
                            {r.errors.map((m) => (
                              <div key={m} className="text-rose-700">
                                • {m}
                              </div>
                            ))}
                            {r.warnings.map((m) => (
                              <div key={m} className="text-amber-700">
                                • {m}
                              </div>
                            ))}
                          </td>
                          <td className={`${erp.td} ${erp.code}`}>{r.code}</td>
                          <td className={`${erp.td} font-mono whitespace-nowrap`}>{r.invoiceNo}</td>
                          <td className={`${erp.td} text-center`}>{x ? dmy(x.invoiceDate) : ''}</td>
                          <td className={`${erp.td} text-center`}>{x?.currency || ''}</td>
                          <td className={`${erp.td} ${erp.num}`}>{x ? (x.currency === 'VND' ? Math.round(x.amountFx).toLocaleString('en-US') : x.amountFx.toLocaleString('en-US', { maximumFractionDigits: 2 })) : ''}</td>
                          <td className={`${erp.td} ${erp.num}`}>{x ? x.rate.toLocaleString('en-US', { maximumFractionDigits: 2 }) : ''}</td>
                          <td className={`${erp.td} ${erp.num}`}>{x ? fmt(revenueOf(x)) : ''}</td>
                          <td className={`${erp.td} text-center whitespace-nowrap`}>{x ? `${vatLabel(x.vat)}${taxOf(x) ? ` · ${fmt(taxOf(x))}` : ''}` : ''}</td>
                          <td className={`${erp.td} ${erp.num} font-semibold`}>{x ? fmt(totalOf(x)) : ''}</td>
                          <td className={`${erp.td} ${erp.num}`}>{x ? fmt(x.payments.reduce((a, p) => a + p.amount - (p.fxDiff || 0), 0)) : ''}</td>
                          <td className={`${erp.td} border-r-0 text-center whitespace-nowrap`}>{x ? dmy(x.dueDate) : ''}</td>
                        </tr>
                      );
                    }} />
                  </tbody>
                </table>
              </div>
            </>
          )}
        </div>
        <div className="flex items-center justify-between gap-2 px-4 py-2.5 border-t border-slate-200 bg-slate-50 rounded-b-[4px] shrink-0">
          <span className="text-[11.5px] text-slate-500">Dòng lỗi bị bỏ qua — sửa file rồi chọn lại để import tiếp. Số hóa đơn đã có trong hệ thống không import lại.</span>
          <span className="flex gap-2">
            <Btn onClick={onClose}>Huỷ</Btn>
            <Btn variant="primary" icon={Upload} disabled={!ok.length} onClick={doImport} data-testid="imp-ok">
              {ok.length ? `Import ${ok.length} dòng hợp lệ` : 'Import'}
            </Btn>
          </span>
        </div>
      </div>
    </div>
  );
};
