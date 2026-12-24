/**
 * Khế ước vay › popup "Import số liệu ban đầu" (anh Nam 22/12/2026).
 *  Bước 1 tải file mẫu (hoặc dùng file THEO DÕI KHẾ ƯỚC VAY của kế toán) → Bước 2 chọn file → xem trước từng phần, dòng lỗi lên đầu
 *  → hỏi lại → THAY TOÀN BỘ số liệu đang có, giữ Danh mục. Cách đọc file: src/business/loanImport.ts.
 */
import React, { useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import * as XLSX from 'xlsx';
import { AlertCircle, AlertTriangle, Download, FileSpreadsheet, Info, Upload } from 'lucide-react';
import { Btn, Tag, erp } from '../erp/Erp';
import { PagedRows } from '../erp/Paging';
import { loanActions, useLoans } from '../../business/loanStore';
import { IMPORT_HEADS, IMPORT_SECTIONS, ImpRow, ImportResult, downloadLoanTemplate, lastInterestDay, readLoanFile } from '../../business/loanImport';
import { ACTOR, Modal, SectionBar } from './LoanForms';
import type { Flash } from './LoanForms';

const LIMIT_MB = 10;
export const LoanImportModal: React.FC<{ onClose: () => void; flash: Flash }> = ({ onClose, flash }) => {
  const st = useLoans();
  const [file, setFile] = useState<{ name: string; wb: XLSX.WorkBook } | null>(null);
  const [fileErr, setFileErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [interestTo, setInterestTo] = useState(lastInterestDay());
  const [settleExpired, setSettleExpired] = useState(true);
  const [sec, setSec] = useState<(typeof IMPORT_SECTIONS)[number]['key'] | null>(null);
  const [confirm, setConfirm] = useState(false);

  const pick = async (f: File) => {
    setBusy(true);
    setFileErr('');
    setFile(null);
    setSec(null);
    try {
      if (!/\.(xlsx|xls)$/i.test(f.name)) throw new Error('Chỉ nhận file Excel (.xlsx, .xls).');
      if (f.size > LIMIT_MB * 1024 * 1024) throw new Error(`File lớn hơn ${LIMIT_MB} MB.`);
      setFile({ name: f.name, wb: XLSX.read(await f.arrayBuffer(), { type: 'array' }) });
    } catch (e) {
      setFileErr((e as Error).message || 'Không đọc được file.');
    } finally {
      setBusy(false);
    }
  };
  const read = useMemo<{ res?: ImportResult; err?: string }>(() => {
    if (!file) return {};
    try {
      return { res: readLoanFile(file.wb, { banks: st.banks, entities: st.entities }, ACTOR, file.name, { interestTo, settleExpired }) };
    } catch (e) {
      return { err: (e as Error).message || 'Không đọc được file.' };
    }
  }, [file, st.banks, st.entities, interestTo, settleExpired]);
  const res = read.res;
  const err = fileErr || read.err;
  const okOf = (xs: ImpRow[]) => xs.filter((r) => r.ok).length;
  const total = res ? IMPORT_SECTIONS.reduce((s, x) => s + okOf(res.rows[x.key]), 0) : 0;
  const bad = res ? IMPORT_SECTIONS.reduce((s, x) => s + res.rows[x.key].length - okOf(res.rows[x.key]), 0) : 0;
  const cur = sec || (res && IMPORT_SECTIONS.find((x) => res.rows[x.key].length)?.key) || 'line';
  const rank = (r: ImpRow) => (!r.ok ? 0 : r.warnings.length ? 1 : 2);
  const rows = res ? [...res.rows[cur]].sort((a, b) => rank(a) - rank(b)) : [];
  const heads = IMPORT_HEADS[cur];
  const now = [
    [st.lines.length, 'hạn mức'],
    [st.assets.filter((x) => !x.deletedAt).length, 'tài sản'],
    [st.loans.filter((x) => !x.deletedAt).length, 'khế ước'],
    [st.guarantees.filter((x) => !x.deletedAt).length, 'bảo lãnh / LC'],
  ] as const;

  const doImport = () => {
    if (!res) return;
    loanActions.importAll(res.data);
    flash(`Đã import ${total} dòng${bad ? `, bỏ qua ${bad} dòng lỗi` : ''}`);
    onClose();
  };
  const th = `${erp.th} border-t-0`;
  // Vẽ ra ngoài khung trang để popup cao không bị thanh tiêu đề che
  return createPortal(
    <>
      <Modal
        title="Import số liệu ban đầu"
        width="max-w-6xl"
        testid="ln-imp-modal"
        onClose={onClose}
        footer={
          <>
            <Btn onClick={onClose}>Huỷ</Btn>
            <Btn variant="primary" icon={Upload} disabled={!total} onClick={() => setConfirm(true)} data-testid="ln-imp-ok">
              {total ? `Import ${total} dòng hợp lệ` : 'Import'}
            </Btn>
          </>
        }
      >
        <div className="grid md:grid-cols-2 gap-3">
          <div className="border border-slate-200 rounded-[3px] p-3 space-y-2">
            <p className="font-bold text-[#1e3a5f]">Bước 1. Chuẩn bị file</p>
            <p className="text-slate-600">Dùng file mẫu 4 sheet, hoặc file THEO DÕI KHẾ ƯỚC VAY kế toán đang dùng (giữ nguyên tên cột).</p>
            <Btn icon={Download} className="h-7" onClick={downloadLoanTemplate} data-testid="ln-imp-template">
              Tải file mẫu
            </Btn>
          </div>
          <div className="border border-slate-200 rounded-[3px] p-3 space-y-2">
            <p className="font-bold text-[#1e3a5f]">Bước 2. Chọn file (.xlsx, .xls)</p>
            <label className="flex items-center gap-2 border border-dashed border-slate-300 rounded-[3px] px-3 py-2.5 cursor-pointer hover:bg-slate-50">
              <FileSpreadsheet size={18} className="text-emerald-700 shrink-0" />
              <span className="truncate">{file ? file.name : 'Bấm để chọn file…'}</span>
              <input
                type="file"
                accept=".xlsx,.xls"
                className="hidden"
                data-testid="ln-imp-file"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) pick(f);
                  e.target.value = '';
                }}
              />
            </label>
            {busy && <p className="text-slate-500">Đang đọc file…</p>}
            {err && (
              <p className="flex items-center gap-1 text-rose-600 font-semibold" data-testid="ln-imp-err">
                <AlertCircle size={13} className="shrink-0" /> {err}
              </p>
            )}
          </div>
        </div>

        {res && (
          <>
            {(res.rows.loan.length > 0 || res.askSettle) && (
              <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
                {res.rows.loan.length > 0 && (
                  <label className="flex items-center gap-2">
                    Lãi coi như đã trả đến ngày
                    <input type="date" value={interestTo} onChange={(e) => setInterestTo(e.target.value)} className={`${erp.input} h-7`} title="Để trống nếu chưa trả kỳ lãi nào" data-testid="ln-imp-interest" />
                  </label>
                )}
                {res.askSettle && (
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input type="checkbox" checked={settleExpired} onChange={(e) => setSettleExpired(e.target.checked)} data-testid="ln-imp-settle" />
                    Bảo lãnh đã qua ngày hết hạn coi như đã tất toán
                  </label>
                )}
              </div>
            )}
            {res.notes.length > 0 && (
              <ul className="border border-slate-200 rounded-[3px] bg-slate-50 px-3 py-2 space-y-1" data-testid="ln-imp-notes">
                {[...res.notes].sort((a, b) => Number(!!b.warn) - Number(!!a.warn)).map((n) => (
                  <li key={n.text} className={`flex gap-1.5 ${n.warn ? 'text-amber-800 font-semibold' : 'text-slate-600'}`}>
                    {n.warn ? <AlertTriangle size={13} className="shrink-0 mt-0.5" /> : <Info size={13} className="shrink-0 mt-0.5 text-slate-400" />}
                    {n.text}
                  </li>
                ))}
              </ul>
            )}
            <SectionBar>Xem trước (bấm 1 dòng để xem chi tiết phần đó)</SectionBar>
            <table className={erp.table} data-testid="ln-imp-sum">
              <thead>
                <tr>
                  {['Phần', 'Đọc được', 'Hợp lệ', 'Có cảnh báo (vẫn import)', 'Lỗi (bỏ qua)', 'Tổng các dòng hợp lệ'].map((h) => (
                    <th key={h} className={erp.th}>
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {IMPORT_SECTIONS.map((x) => {
                  const xs = res.rows[x.key];
                  const w = xs.filter((r) => r.ok && r.warnings.length).length;
                  const e = xs.length - okOf(xs);
                  return (
                    <tr key={x.key} onClick={() => setSec(x.key)} className={`${erp.tr} cursor-pointer ${cur === x.key ? '!bg-[#eaf2fc] font-semibold' : ''}`} data-testid={`ln-imp-sec-${x.key}`}>
                      <td className={erp.td}>{x.label}</td>
                      <td className={`${erp.td} text-center`}>{xs.length}</td>
                      <td className={`${erp.td} text-center text-emerald-700`}>{okOf(xs)}</td>
                      <td className={`${erp.td} text-center ${w ? 'text-amber-700' : 'text-slate-400'}`}>{w}</td>
                      <td className={`${erp.td} text-center ${e ? 'text-rose-700' : 'text-slate-400'}`}>{e}</td>
                      <td className={`${erp.td} tabular-nums`}>{xs.length ? res.totals[x.key] : 'File không có phần này'}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            {rows.length > 0 && (
              <div className="border border-slate-300 rounded-[3px] overflow-auto max-h-[42vh]">
                <table className={erp.table} data-testid="ln-imp-rows" key={cur}>
                  <thead className="sticky top-0 z-[1]">
                    <tr>
                      {['Sheet', 'Dòng', 'Kết quả', 'Cần kiểm tra', ...heads].map((h) => (
                        <th key={h} className={th}>
                          {h.replace('#', '')}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    <PagedRows
                      rows={rows}
                      render={(r) => (
                        <tr key={r.key} className={`${erp.tr} ${!r.ok ? '!bg-rose-50/70' : r.warnings.length ? '!bg-amber-50/50' : ''}`}>
                          <td className={`${erp.td} whitespace-nowrap`}>{r.sheet}</td>
                          <td className={`${erp.td} text-center`}>{r.line}</td>
                          <td className={`${erp.td} whitespace-nowrap`}>
                            {!r.ok ? (
                              <Tag cls="bg-rose-50 text-rose-700 border-rose-300">Lỗi</Tag>
                            ) : r.warnings.length ? (
                              <Tag cls="bg-amber-50 text-amber-800 border-amber-300">Cảnh báo</Tag>
                            ) : (
                              <Tag cls="bg-emerald-50 text-emerald-700 border-emerald-300">Hợp lệ</Tag>
                            )}
                          </td>
                          <td className={`${erp.td} min-w-[260px]`}>
                            {r.errors.map((m) => (
                              <div key={m} className="text-rose-700">
                                {m}
                              </div>
                            ))}
                            {r.warnings.map((m) => (
                              <div key={m} className="text-amber-700">
                                {m}
                              </div>
                            ))}
                          </td>
                          {r.cells.map((c, i) => (
                            <td key={heads[i]} className={`${erp.td} ${heads[i].startsWith('#') ? erp.num : heads[i] === 'Tài sản' ? 'min-w-[200px]' : 'whitespace-nowrap'}`}>
                              {c}
                            </td>
                          ))}
                        </tr>
                      )}
                    />
                  </tbody>
                </table>
              </div>
            )}
          </>
        )}
      </Modal>
      {confirm && res && (
        <Modal
          title="Thay toàn bộ số liệu?"
          width="max-w-md"
          testid="ln-imp-confirm"
          onClose={() => setConfirm(false)}
          footer={
            <>
              <Btn onClick={() => setConfirm(false)}>Quay lại</Btn>
              <Btn variant="danger" onClick={doImport} data-testid="ln-imp-confirm-ok">
                Thay và import
              </Btn>
            </>
          }
        >
          <p className="text-slate-700">
            Số liệu đang có trên màn sẽ bị xoá: <b>{now.map(([n, l]) => `${n} ${l}`).join(', ')}</b>. Danh mục ngân hàng, đơn vị được giữ lại. Không khôi phục được.
          </p>
          <p className="text-slate-700">
            Thay bằng {total} dòng từ file {file?.name}
            {bad ? `, bỏ qua ${bad} dòng lỗi` : ''}.
          </p>
        </Modal>
      )}
    </>,
    document.body,
  );
};
