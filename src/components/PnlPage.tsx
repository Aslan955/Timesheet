/**
 * PnlPage — "Báo cáo lãi lỗ" (Quản trị dự án & Tài chính): lãi lỗ quản trị theo từng tháng.
 *
 *  Giao diện (bộ lọc, ô số, biểu đồ) theo màn Mục tiêu kinh doanh — dùng SoftKit (anh Nam 29/12/2026).
 *  Bộ lọc 1 hàng: Toàn công ty / Chi tiết từng khối · Khối · Thời gian (popup Khoảng thời gian dùng chung: chọn nhanh, theo tháng, theo năm, từ tháng – đến tháng) · Đơn vị.
 *  Khối tổng hợp: 4 ô số · biểu đồ cột (Doanh thu, Tổng chi phí) + đường Lợi nhuận, nhóm theo khối / tháng · bảng chi tiết theo nhóm.
 *  Toàn công ty: bảng P&L theo từng khối. Chi tiết từng khối: P&L từng tháng + P&L theo dự án.
 *  Cuối màn: "Số liệu đầu vào của tháng" — 6 nguồn, đủ / thiếu, nút đi tới chỗ nhập.
 *
 * Không nhập số ở màn này: mọi số lấy từ Công nợ phải thu, sổ kế toán import và màn CP tài chính (src/business/pnl.ts).
 * Bấm vào số ⇒ LedgerDetailModal (các dòng tạo nên con số).
 */
import React, { useMemo, useState } from 'react';
import * as XLSX from 'xlsx';
import { AnimatePresence, motion } from 'motion/react';
import { AlertTriangle, Check, ClipboardList, Download, FileUp, FolderKanban, Table2 } from 'lucide-react';
import { BizProject, DIVISIONS, matchProject, useBusinessProjects } from '../business/BusinessProjectContext';
import { revenueOf, useReceivables } from '../business/ReceivableContext';
import { fmtMm, fmtMonth, monthRange, normOf } from '../business/finCostStore';
import { useFinFlows, withGroupCosts } from '../business/useFinFlows';
import { PNL_LINES, Pnl, PnlKey, PnlLine, addPnl, costOfPnl, ebtOf, hasPnl, pnlByDivision, pnlOfDivision, pnlOfProject, sumPnl, vhcUnallocated } from '../business/pnl';
import { DateRange, DateRangeButton, MONTH_PRESETS } from './erp/DateRangeFilter';
import { LedgerDetailModal, LedgerDrill, drillCls } from './LedgerDetailModal';
import { LedgerImportModal } from './LedgerImportModal';
import { Btn, ErpTitleBar, KpiBox, Panel, Segmented, SoftPage, SummaryFrame, TOOLBAR, Tag, erp } from './erp/SoftKit';
import { TablePager, usePaging } from './erp/Paging';

type Unit = 'tr' | 'd';
const go = (item: string) => window.dispatchEvent(new CustomEvent('imis:navigate', { detail: { item } }));
const dong = (n: number) => Math.round(n).toLocaleString('en-US');
const money = (n: number, u: Unit) => (u === 'd' ? dong(n) : (Math.round(n / 1e6) || 0).toLocaleString('en-US'));
const pct = (r: number | null) => (r === null ? '—' : `${(r * 100).toFixed(1)}%`);
const UNIT_LABEL: Record<Unit, string> = { tr: 'Triệu đồng', d: 'Đồng' };
/** Tên kỳ: 1 tháng ⇒ "tháng 08/2026", nhiều tháng ⇒ "04/2026 – 03/2027". */
const periodOf = (from: string, to: string) => (from === to ? `tháng ${fmtMonth(from)}` : `${fmtMonth(from)} – ${fmtMonth(to)}`);
const thMonth = (m: string) => `T${+m.slice(5, 7)}/${m.slice(2, 4)}`;

// Màu theo biểu đồ của Mục tiêu kinh doanh: cột tô chuyển sắc; Tổng chi phí màu cam, đường Lợi nhuận tím (có viền trắng để nổi trên cột), điểm lỗ đỏ. C_RATE: chữ % LNTT
const COLOR = {
  revenue: ['#3b82f6', '#1d4ed8'],
  cost: ['#fb923c', '#ea580c'],
  profit: ['#7c3aed', '#6d28d9'],
  loss: ['#c0392b', '#c0392b'],
} as const;
const C_RATE = '#7c3aed';
const grad = (k: keyof typeof COLOR) => `linear-gradient(180deg, ${COLOR[k][0]}, ${COLOR[k][1]})`;

/** Phần sổ chi tiết mở khi bấm vào số của từng dòng. */
const DRILL: Partial<Record<PnlKey, Pick<LedgerDrill, 'kind' | 'part'>>> = {
  revenue: { kind: 'revenue' },
  sx: { kind: 'cost', part: 'sx' },
  kd: { kind: 'cost', part: 'kd' },
  vhc: { kind: 'cost', part: 'alloc' },
  mgmt: { kind: 'cost', part: 'mgmt' },
  fin: { kind: 'cost', part: 'fin' },
};
type OnDrill = (key: PnlKey, projects: BizProject[], from: string, to: string, title: string) => void;
type Scope = 'company' | 'division';
type GroupBy = 'division' | 'month';
/** 1 nhóm trên biểu đồ / bảng chi tiết. */
interface Group {
  key: string;
  label: string;
  title?: string;
  pnl: Pnl;
  onClick?: () => void;
}

export const PnlPage: React.FC = () => {
  const { projects: raw, ledger } = useBusinessProjects();
  const { items: recs } = useReceivables();
  const { st, flows, to: cutoff } = useFinFlows(raw);
  const projects = useMemo(() => withGroupCosts(raw, flows, cutoff), [raw, flows, cutoff]);
  const [tab, setTab] = useState<Scope>('company');
  // Thời gian: undefined = mặc định (tháng mới nhất đã có chi phí thực tế) · null = tất cả
  const [picked, setRange] = useState<DateRange | null | undefined>(undefined);
  const latest = cutoff || new Date().toISOString().slice(0, 7);
  const monthOf = (m: string): DateRange => ({ from: `${m}-01`, to: `${m}-${String(new Date(+m.slice(0, 4), +m.slice(5, 7), 0).getDate()).padStart(2, '0')}`, label: `Tháng ${fmtMonth(m)}` });
  const range = picked === undefined ? monthOf(latest) : picked;
  const firstMonth = useMemo(() => raw.flatMap((p) => p.actual.map((r) => r.month)).reduce((m, x) => (!m || x < m ? x : m), '') || latest, [raw, latest]);
  // Bỏ trống 1 đầu ⇒ lấy từ tháng đầu / đến tháng cuối có số liệu
  const from = range?.from ? range.from.slice(0, 7) : [firstMonth, range?.to.slice(0, 7) || firstMonth].sort()[0];
  const to = range?.to ? range.to.slice(0, 7) : [latest, from].sort()[1];
  const period = periodOf(from, to);
  const [division, setDivision] = useState<string>(DIVISIONS[0]);
  const [unit, setUnit] = useState<Unit>('tr');
  const [drill, setDrill] = useState<LedgerDrill | null>(null);
  const [importing, setImporting] = useState<'cost' | 'opex' | null>(null);
  const [toast, setToast] = useState('');
  const flash = (m: string) => {
    setToast(m);
    setTimeout(() => setToast(''), 3500);
  };

  const byDiv = useMemo(() => pnlByDivision(projects, ledger.vhc, from, to), [projects, ledger.vhc, from, to]);
  const company = useMemo(() => sumPnl(byDiv.map((x) => x.pnl)), [byDiv]);
  // Cột tháng: chọn 1 tháng ⇒ cả năm chứa tháng đó; chọn khoảng ⇒ đúng các tháng trong khoảng
  const months = useMemo(() => (from === to ? monthRange(`${from.slice(0, 4)}-01`, `${from.slice(0, 4)}-12`) : monthRange(from, to)), [from, to]);
  const inScope = useMemo(() => (tab === 'company' ? projects : projects.filter((p) => p.division === division)), [projects, tab, division]);
  const divPnl = (d: string, a: string, b: string) => pnlOfDivision(projects, ledger.vhc, d, a, b);
  const year = months.map((m) => ({ month: m, pnl: tab === 'company' ? sumPnl(pnlByDivision(projects, ledger.vhc, m).map((x) => x.pnl)) : divPnl(division, m, m) }));
  const byProject = useMemo(
    () => inScope.map((p) => ({ p, pnl: pnlOfProject(p, from, to) })).filter((x) => hasPnl(x.pnl)).sort((a, b) => b.pnl.revenue - a.pnl.revenue || a.p.masterCode.localeCompare(b.p.masterCode)),
    [inScope, from, to],
  );
  const total = tab === 'company' ? company : divPnl(division, from, to);
  const openDivision = (d: string) => {
    setDivision(d);
    setTab('division');
  };
  const openMonth = (m: string) => setRange(monthOf(m));
  const [pickBy, setBy] = useState<GroupBy | null>(null);
  const by: GroupBy = pickBy && !(pickBy === 'division' && tab === 'division') ? pickBy : tab === 'company' ? 'division' : 'month';
  const groups: Group[] = (
    by === 'division'
      ? byDiv.map((x): Group => ({ key: x.division, label: x.division, title: `Khối ${x.division}`, pnl: x.pnl, onClick: () => openDivision(x.division) }))
      : year.map((x): Group => ({ key: x.month, label: thMonth(x.month), title: `Tháng ${fmtMonth(x.month)}`, pnl: x.pnl, onClick: () => openMonth(x.month) }))
  ).filter((g) => hasPnl(g.pnl));

  const onDrill: OnDrill = (key, ps, a, b, title) => {
    const d = DRILL[key];
    if (!d) return;
    const line = PNL_LINES.find((l) => l.key === key)!;
    // Sổ chi tiết chỉ có phần đã gắn dự án ⇒ đối chiếu với tổng các dự án
    const expected =
      d.part === 'alloc'
        ? ps.reduce((n, p) => n + p.actual.filter((r) => r.month >= a && r.month <= b).reduce((x, r) => x + (r.costAlloc || 0), 0), 0)
        : (line.get(sumPnl(ps.map((p) => pnlOfProject(p, a, b)))) as number);
    setDrill({ ...d, projects: ps, from: a, to: b, title: `${title} — ${line.label}`, expected });
  };

  const exportXlsx = () => {
    const rowsOf = (cols: Pnl[]) => PNL_LINES.map((l) => [l.label, ...cols.map((c) => l.get(c) ?? '')]);
    const fmtSheet = (ws: XLSX.WorkSheet, first: number, cols: number, pctRow: (r: number) => boolean) => {
      for (let r = 0; r < PNL_LINES.length; r++)
        for (let c = 1; c <= cols; c++) {
          const cell = ws[XLSX.utils.encode_cell({ r: r + first, c })];
          if (cell && cell.t === 'n') cell.z = pctRow(r) ? '0.0%' : '#,##0;[Red]-#,##0';
        }
      ws['!cols'] = [{ wch: 32 }, ...Array.from({ length: cols }, () => ({ wch: 17 }))];
    };
    const isPct = (r: number) => PNL_LINES[r].kind === 'pct';
    const wb = XLSX.utils.book_new();
    const a = XLSX.utils.aoa_to_sheet([['BÁO CÁO LÃI LỖ TOÀN CÔNG TY THEO TỪNG KHỐI'], [`Kỳ: ${period} · ĐVT: đồng`], [], ['Chỉ tiêu', 'Toàn công ty', ...DIVISIONS], ...rowsOf([company, ...byDiv.map((x) => x.pnl)])]);
    fmtSheet(a, 4, DIVISIONS.length + 1, isPct);
    XLSX.utils.book_append_sheet(wb, a, 'Theo khoi');
    DIVISIONS.forEach((d) => {
      const ys = months.map((m) => divPnl(d, m, m));
      const s = XLSX.utils.aoa_to_sheet([[`LÃI LỖ KHỐI ${d} THEO THÁNG`], [`${periodOf(months[0], months[months.length - 1])} · ĐVT: đồng`], [], ['Chỉ tiêu', ...months.map(fmtMonth), 'Luỹ kế'], ...rowsOf([...ys, sumPnl(ys)])]);
      fmtSheet(s, 4, months.length + 1, isPct);
      XLSX.utils.book_append_sheet(wb, s, d);
    });
    XLSX.writeFile(wb, `Bao-cao-lai-lo_${from === to ? from : `${from}_${to}`}.xlsx`);
    flash(`Đã xuất báo cáo lãi lỗ ${period} ra Excel`);
  };

  return (
    <SoftPage>
      <ErpTitleBar
        crumbs={['Quản trị dự án & Tài chính', 'Báo cáo lãi lỗ']}
        title="Báo cáo lãi lỗ"
        actions={
          <>
            <Btn icon={FileUp} variant="success" onClick={() => setImporting('cost')} data-testid="pnl-import">
              Import chi phí
            </Btn>
            <Btn icon={Download} onClick={exportXlsx} data-testid="pnl-export">
              Xuất Excel
            </Btn>
          </>
        }
      />
      <AnimatePresence>
        {toast && (
          <motion.div key="toast" initial={{ opacity: 0, y: -12 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -12 }} className="fixed top-16 right-5 z-[130] bg-[#1e3a5f] text-white px-4 py-2.5 rounded-[4px] shadow-lg flex items-center gap-2 text-[12px] font-semibold max-w-md">
            <Check size={14} className="text-emerald-300 shrink-0" /> {toast}
          </motion.div>
        )}
        {importing && (
          <LedgerImportModal
            key="import"
            by="ketoan"
            initialKind={importing}
            onClose={() => setImporting(null)}
            onDone={(m) => {
              setImporting(null);
              flash(m);
            }}
          />
        )}
        {drill && <LedgerDetailModal key="drill" {...drill} mgmtFromGroup onClose={() => setDrill(null)} />}
      </AnimatePresence>

      <div className={TOOLBAR} data-testid="pnl-toolbar">
        <Segmented<Scope>
          options={[
            { key: 'company', label: 'Toàn công ty' },
            { key: 'division', label: 'Chi tiết từng khối' },
          ]}
          value={tab}
          onChange={setTab}
        />
        <label className="flex items-center gap-1.5 text-[12px] text-slate-600">
          Khối
          <select value={tab === 'company' ? '' : division} onChange={(e) => (e.target.value ? openDivision(e.target.value) : setTab('company'))} className={`${erp.input} w-44`} data-testid="pnl-division">
            <option value="">Tất cả (cả công ty)</option>
            {DIVISIONS.map((d) => (
              <option key={d}>{d}</option>
            ))}
          </select>
        </label>
        <span className="flex items-center gap-1.5 text-[12px] text-slate-600 min-w-0">
          <span className="whitespace-nowrap">Thời gian</span>
          <DateRangeButton byMonth presets={MONTH_PRESETS} value={range} onApply={setRange} trigger={{ className: `${erp.input} w-[270px] max-w-full`, empty: `Tất cả (${fmtMonth(firstMonth)} – ${fmtMonth(latest)})` }} clearText="Xem tất cả" testid="pnl-time" />
        </span>
        <label className="flex items-center gap-1.5 text-[12px] text-slate-600 md:ml-auto">
          Đơn vị
          <select value={unit} onChange={(e) => setUnit(e.target.value as Unit)} className={`${erp.input} w-[130px]`} data-testid="pnl-unit">
            <option value="tr">{UNIT_LABEL.tr}</option>
            <option value="d">{UNIT_LABEL.d}</option>
          </select>
        </label>
      </div>

      {from > cutoff && (
        <p className="flex items-center gap-2 px-4 py-2.5 rounded-[12px] border border-amber-300 bg-amber-50 text-[12.5px] text-amber-800" data-testid="pnl-nocost">
          <AlertTriangle size={14} className="shrink-0" />
          <span>
            {from === to ? `Tháng ${fmtMonth(from)}` : `Kỳ ${period}`} chưa có chi phí thực tế nên chưa ra lãi lỗ đúng. Tháng mới nhất đủ chi phí là <b>{fmtMonth(cutoff)}</b>.
          </span>
        </p>
      )}

      <Summary
        pnl={total}
        groups={groups}
        by={by}
        setBy={setBy}
        canDivision={tab === 'company'}
        unit={unit}
        title={`Lãi lỗ ${tab === 'company' ? 'công ty' : `khối ${division}`}`}
        note={by === 'month' ? periodOf(months[0], months[months.length - 1]) : period}
        lead={tab === 'company' ? byDiv.map((x) => ({ label: x.division, pnl: x.pnl })) : byProject.map((x) => ({ label: x.p.masterCode, pnl: x.pnl }))}
      />

      {tab === 'company' ? (
        <Panel title="Bảng P&L toàn công ty theo từng khối" icon={Table2} noPad actions={<span className="text-[12px] text-slate-500">{from === to ? `Tháng ${fmtMonth(from)}` : period} · {UNIT_LABEL[unit]}</span>} footer="Bấm vào số để xem các dòng tạo nên số đó · Khối tính theo khối của dự án">
          <PnlTable
            testId="pnl-table"
            unit={unit}
            cols={[
              { key: 'all', label: 'Toàn công ty', pnl: company, strong: true, onDrill: (k) => onDrill(k, projects, from, to, 'Toàn công ty') },
              ...byDiv.map((x) => ({
                key: x.division,
                label: x.division,
                pnl: x.pnl,
                onHead: () => openDivision(x.division),
                onDrill: (k: PnlKey) => onDrill(k, projects.filter((p) => p.division === x.division), from, to, `Khối ${x.division}`),
              })),
            ]}
          />
        </Panel>
      ) : (
        <>
          <Panel title={`P&L khối ${division} theo từng tháng`} icon={Table2} noPad actions={<span className="text-[12px] text-slate-500">{periodOf(months[0], months[months.length - 1])} · {UNIT_LABEL[unit]}</span>} footer="Bấm vào tên tháng để xem riêng tháng đó · Bấm vào số để xem các dòng tạo nên số đó">
            <PnlTable
              testId="pnl-year"
              unit={unit}
              cols={[
                { key: 'sum', label: 'Luỹ kế', pnl: sumPnl(year.map((x) => x.pnl)), strong: true },
                ...year.map((x) => ({
                  key: x.month,
                  label: thMonth(x.month),
                  pnl: x.pnl,
                  active: from === to && x.month === from,
                  muted: x.month > cutoff,
                  onHead: () => openMonth(x.month),
                  onDrill: (k: PnlKey) => onDrill(k, inScope, x.month, x.month, `Khối ${division}`),
                })),
              ]}
            />
          </Panel>
          <ProjectTable rows={byProject} loose={vhcUnallocated(ledger.vhc, division, from, to)} unit={unit} title={`P&L theo dự án — khối ${division}, ${period}`} onDrill={(k, p) => onDrill(k, [p], from, to, `${p.masterCode} — ${p.name}`)} />
        </>
      )}

      <Inputs
        months={monthRange(from, to)}
        cutoff={cutoff}
        projects={projects}
        recs={recs}
        st={st}
        unit={unit}
        onImport={setImporting}
      />
    </SoftPage>
  );
};

// ==========================================================================
/** Khối tổng hợp như Mục tiêu kinh doanh: ô số lớn · biểu đồ (nhóm theo …) · bảng chi tiết theo nhóm đang chọn. */
const BY_LABEL: Record<GroupBy, string> = { division: 'Theo khối', month: 'Theo tháng' };
const Summary: React.FC<{
  pnl: Pnl;
  groups: Group[];
  by: GroupBy;
  setBy: (b: GroupBy) => void;
  canDivision: boolean;
  unit: Unit;
  title: string;
  note: string;
  lead: { label: string; pnl: Pnl }[];
}> = ({ pnl, groups, by, setBy, canDivision, unit, title, note, lead }) => {
  const e = ebtOf(pnl);
  const rate = pnl.revenue ? e / pnl.revenue : null;
  const u = UNIT_LABEL[unit];
  const top = (get: (p: Pnl) => number) => (lead.length > 1 ? [...lead].sort((a, b) => get(b.pnl) - get(a.pnl))[0] : undefined);
  const tRev = top((p) => p.revenue);
  const tCost = top(costOfPnl);
  const tEbt = top(ebtOf);
  const withRev = lead.filter((x) => x.pnl.revenue > 0);
  const tRate = withRev.length > 1 ? [...withRev].sort((a, b) => ebtOf(b.pnl) / b.pnl.revenue - ebtOf(a.pnl) / a.pnl.revenue)[0] : undefined;
  const share = (t: { label: string; pnl: Pnl } | undefined, get: (p: Pnl) => number, all: number) => (t && all > 0 && get(t.pnl) > 0 ? <>{u} · Cao nhất: <b>{t.label}</b> {pct(get(t.pnl) / all)}</> : <>{u}</>);
  const sum = sumPnl(groups.map((g) => g.pnl));
  const sumE = ebtOf(sum);
  const tone = e < 0 ? 'bad' : 'good';
  return (
    <SummaryFrame>
      <div className="grid grid-cols-2 xl:grid-cols-4 gap-3" data-testid="pnl-kpis">
        <KpiBox label="Doanh thu" value={money(pnl.revenue, unit)} valueText={money(pnl.revenue, unit)} sub={share(tRev, (p) => p.revenue, pnl.revenue)} />
        <KpiBox label="Tổng chi phí" value={money(costOfPnl(pnl), unit)} valueText={money(costOfPnl(pnl), unit)} sub={share(tCost, costOfPnl, costOfPnl(pnl))} />
        <KpiBox label="LNTT quản trị" value={money(e, unit)} valueText={money(e, unit)} tone={tone} sub={tEbt && ebtOf(tEbt.pnl) > 0 ? <>{u} · Cao nhất: <b>{tEbt.label}</b></> : <>{u}</>} />
        <KpiBox label="Biên LNTT" value={pct(rate)} tone={tone} sub={tRate ? <>LNTT / Doanh thu · Cao nhất: <b>{tRate.label}</b> {pct(ebtOf(tRate.pnl) / tRate.pnl.revenue)}</> : <>LNTT / Doanh thu</>} />
      </div>
      <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,1fr)_480px] gap-3 items-start">
        <div className="rounded-[10px] bg-white shadow-sm border border-slate-100 p-4 min-w-0">
          <div className="flex flex-wrap items-start justify-between gap-2 mb-1">
            <div>
              <p className="text-[16px] font-extrabold text-[#1e3a5f]">{title}</p>
              <p className="text-[11.5px] text-slate-500">
                {note.replace(/^t/, 'T')} · {groups.length} nhóm có số liệu
              </p>
            </div>
            {/* Xem 1 khối chỉ còn nhóm theo tháng ⇒ không cần nút chọn */}
            {canDivision && (
              <span className="flex items-center gap-2 text-[12px] text-slate-600 max-w-full" data-testid="pnl-by">
                Nhóm theo
                <Segmented<GroupBy> options={(['division', 'month'] as GroupBy[]).map((k) => ({ key: k, label: BY_LABEL[k] }))} value={by} onChange={setBy} />
              </span>
            )}
          </div>
          <PnlChart data={groups} unit={unit} />
        </div>
        <div className="rounded-[10px] bg-white shadow-sm border border-slate-100 p-4 min-w-0">
          <p className="text-[16px] font-extrabold text-[#1e3a5f]">Chi tiết {BY_LABEL[by].toLowerCase()}</p>
          <p className="text-[11.5px] text-slate-500 mb-2">Tỷ trọng theo tổng · {u}</p>
          <div className="overflow-auto max-h-[372px]">
            <table className="w-full text-[12.5px] border-separate border-spacing-0" data-testid="pnl-detail">
              <thead className="sticky top-0 z-[1]">
                <tr className="text-slate-600">
                  {[BY_LABEL[by].replace('Theo ', '').replace(/^./, (c) => c.toUpperCase()), 'Doanh thu', 'Tổng chi phí', 'LNTT', '% LNTT'].map((h, i) => (
                    <th key={h} className={`px-2 py-2 font-bold border-b border-slate-200 bg-slate-50 whitespace-nowrap ${i ? 'text-right' : 'text-left'}`}>
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {groups.map((g) => {
                  const ge = ebtOf(g.pnl);
                  const c = costOfPnl(g.pnl);
                  return (
                    <tr key={g.key} className="hover:bg-sky-50/50 [&>td]:border-b [&>td]:border-slate-100">
                      <td className="px-2 py-2 font-bold text-[#1e3a5f] align-top whitespace-nowrap" title={g.title}>
                        {g.onClick ? (
                          <button type="button" onClick={g.onClick} className="font-[inherit] cursor-pointer hover:underline">
                            {g.label}
                          </button>
                        ) : (
                          g.label
                        )}
                      </td>
                      <td className="px-2 py-2 text-right tabular-nums align-top">
                        <b>{money(g.pnl.revenue, unit)}</b>
                        <span className="block text-[10.5px] text-slate-400">{sum.revenue ? pct(g.pnl.revenue / sum.revenue) : '—'}</span>
                      </td>
                      <td className="px-2 py-2 text-right tabular-nums align-top">
                        <b>{money(c, unit)}</b>
                        <span className="block text-[10.5px] text-slate-400">{costOfPnl(sum) ? pct(c / costOfPnl(sum)) : '—'}</span>
                      </td>
                      <td className={`px-2 py-2 text-right tabular-nums align-top font-bold ${ge < 0 ? 'text-rose-700' : ''}`}>{money(ge, unit)}</td>
                      <td className="px-2 py-2 text-right tabular-nums align-top font-extrabold" style={{ color: ge < 0 ? '#be123c' : C_RATE }}>
                        {pct(g.pnl.revenue ? ge / g.pnl.revenue : null)}
                      </td>
                    </tr>
                  );
                })}
                {!groups.length && (
                  <tr>
                    <td colSpan={5} className="py-8 text-center text-slate-400">Chưa có số liệu.</td>
                  </tr>
                )}
              </tbody>
              {groups.length > 0 && (
                <tfoot className="sticky bottom-0">
                  <tr className="font-bold text-slate-800 [&>td]:bg-amber-50">
                    <td className="px-2 py-2">TỔNG</td>
                    <td className="px-2 py-2 text-right tabular-nums">{money(sum.revenue, unit)}</td>
                    <td className="px-2 py-2 text-right tabular-nums">{money(costOfPnl(sum), unit)}</td>
                    <td className={`px-2 py-2 text-right tabular-nums ${sumE < 0 ? 'text-rose-700' : ''}`}>{money(sumE, unit)}</td>
                    <td className="px-2 py-2 text-right tabular-nums" style={{ color: sumE < 0 ? '#be123c' : C_RATE }}>
                      {pct(sum.revenue ? sumE / sum.revenue : null)}
                    </td>
                  </tr>
                </tfoot>
              )}
            </table>
          </div>
        </div>
      </div>
    </SummaryFrame>
  );
};

/**
 * Trục có cả số dương và âm: bước chia "đẹp" tính trên TOÀN khoảng (lỗ lớn hơn lãi vẫn chỉ 5–8 vạch);
 * vùng âm tối thiểu ~12% chiều cao để cột lỗ nhỏ vẫn thấy, làm tròn theo nửa bước.
 */
const axisOf = (lo: number, hi: number) => {
  const raw = (Math.max(hi, 0) - Math.min(lo, 0) || 1) / 5;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((k) => k * mag).find((x) => x >= raw * 0.999) || 10 * mag;
  const top = Math.max(step, Math.ceil(hi / step - 1e-9) * step);
  const half = step / 2;
  const bottom = lo < 0 ? -Math.ceil(Math.max(-lo, top * 0.12) / half - 1e-9) * half : 0;
  const ticks: number[] = [];
  for (let i = Math.ceil(bottom / step - 1e-9); i * step <= top + half / 2; i++) ticks.push(i * step || 0);
  if (ticks[0] > bottom + half / 2) ticks.unshift(bottom);
  return { bottom, top, ticks };
};

/** Cột Doanh thu / Tổng chi phí + đường Lợi nhuận, chung 1 trục tiền; lỗ ⇒ điểm và số màu đỏ dưới vạch 0 (anh Nam 29/12/2026: bỏ đường % LNTT). */
const PnlChart: React.FC<{ data: Group[]; unit: Unit }> = ({ data, unit }) => {
  const [hover, setHover] = useState<number | null>(null);
  const n = data.length;
  if (!n) return <p className="py-16 text-center text-[12.5px] text-slate-400">Kỳ này chưa có số liệu.</p>;
  const rows = data.map((g) => ({ revenue: g.pnl.revenue, cost: costOfPnl(g.pnl), ebt: ebtOf(g.pnl) }));
  const { bottom, top, ticks } = axisOf(Math.min(0, ...rows.map((r) => r.ebt)), Math.max(1, ...rows.flatMap((r) => [r.revenue, r.cost])));
  const y = (v: number) => ((v - bottom) / (top - bottom)) * 100;
  const zero = y(0);
  const cx = (i: number) => ((i + 0.5) / n) * 100;
  const hasLoss = rows.some((r) => r.ebt < 0);
  const axis = (v: number) => (unit === 'd' ? dong(v) : (v / 1e6).toLocaleString('en-US', { maximumFractionDigits: 1 }));
  const h = hover === null ? null : rows[hover];
  return (
    <div data-testid="pnl-chart">
      <div className="flex flex-wrap items-center gap-x-5 gap-y-1 text-[11.5px] text-slate-600 mb-1">
        {(
          [
            ['Doanh thu', 'revenue'],
            ['Tổng chi phí', 'cost'],
          ] as [string, keyof typeof COLOR][]
        ).map(([l, k]) => (
          <span key={k} className="flex items-center gap-1.5">
            <span className="w-3 h-3 rounded-[3px]" style={{ background: grad(k) }} /> {l}
          </span>
        ))}
        <span className="flex items-center gap-1.5">
          <span className="w-4 h-0 border-t-2" style={{ borderColor: COLOR.profit[0] }} />
          <span className="w-2 h-2 rounded-full -ml-3.5 border-2 bg-white" style={{ borderColor: COLOR.profit[0] }} /> <span className="ml-1">Lợi nhuận</span>
        </span>
        {hasLoss && (
          <span className="flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full border-2 bg-white" style={{ borderColor: COLOR.loss[0] }} /> Lỗ
          </span>
        )}
        <span className="text-slate-400">ĐVT: {UNIT_LABEL[unit]}</span>
      </div>
      <div className="overflow-x-auto">
        <div className="flex gap-1 pt-7" style={{ minWidth: Math.max(440, n * 58 + 80) }}>
          <div className={`relative ${unit === 'd' ? 'w-24' : 'w-14'} shrink-0 h-[320px] text-[10.5px] text-slate-500 tabular-nums`}>
            {ticks.map((t) => (
              <span key={t} className={`absolute right-1 ${t < 0 ? 'text-rose-500' : ''}`} style={{ bottom: `${y(t)}%`, transform: 'translateY(50%)' }}>
                {axis(t)}
              </span>
            ))}
          </div>
          <div className="flex-1 min-w-0">
            <div className="relative h-[320px] border-b border-slate-300">
              {ticks.map((t) => (
                <div key={t} className={`absolute inset-x-0 border-t ${t === 0 ? 'border-slate-300' : 'border-dashed border-slate-200'}`} style={{ bottom: `${y(t)}%` }} />
              ))}
              {bottom < 0 && <div className="absolute inset-x-0 bottom-0 bg-rose-50/60" style={{ height: `${zero}%` }} />}
              <div className="absolute inset-0 flex">
                {data.map((g, i) => (
                  <div
                    key={g.key}
                    className={`relative flex-1 h-full flex justify-center gap-[3px] ${g.onClick ? 'cursor-pointer' : 'cursor-default'}`}
                    onMouseEnter={() => setHover(i)}
                    onMouseLeave={() => setHover(null)}
                    onClick={g.onClick}
                    data-testid={`pnl-bar-${g.key}`}
                  >
                    {hover === i && <div className="absolute inset-y-0 inset-x-1 bg-sky-100/50 rounded-[6px]" />}
                    {(
                      [
                        [rows[i].revenue, 'revenue'],
                        [rows[i].cost, 'cost'],
                      ] as [number, keyof typeof COLOR][]
                    ).map(([v, k], j) => (
                      <div key={j} className="relative w-[min(30px,30%)] h-full">
                        {v !== 0 && (
                          <div
                            className={`absolute inset-x-0 shadow-sm ${v > 0 ? 'rounded-t-[6px]' : 'rounded-b-[6px]'}`}
                            style={v > 0 ? { bottom: `${zero}%`, height: `${y(v) - zero}%`, minHeight: 3, background: grad(k) } : { top: `${100 - zero}%`, height: `${zero - y(v)}%`, minHeight: 3, background: grad(k) }}
                          />
                        )}
                      </div>
                    ))}
                  </div>
                ))}
              </div>
              <svg className="absolute inset-0 w-full h-full pointer-events-none" viewBox="0 0 100 100" preserveAspectRatio="none">
                <polyline fill="none" stroke="#fff" strokeOpacity="0.9" strokeWidth="6" strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" points={rows.map((r, i) => `${cx(i)},${100 - y(r.ebt)}`).join(' ')} />
                <polyline fill="none" stroke={COLOR.profit[0]} strokeWidth="2.8" strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" points={rows.map((r, i) => `${cx(i)},${100 - y(r.ebt)}`).join(' ')} />
              </svg>
              {rows.map(({ ebt }, i) => (
                <React.Fragment key={data[i].key}>
                  <span className="absolute w-3 h-3 rounded-full bg-white border-[2.5px] shadow-sm pointer-events-none" style={{ left: `${cx(i)}%`, bottom: `${y(ebt)}%`, borderColor: COLOR[ebt < 0 ? 'loss' : 'profit'][0], transform: 'translate(-50%, 50%)' }} />
                  <span
                    className="absolute text-[10.5px] font-bold tabular-nums whitespace-nowrap pointer-events-none bg-white/90 rounded px-1"
                    style={{ left: `${cx(i)}%`, bottom: `${y(ebt)}%`, color: ebt < 0 ? '#be123c' : COLOR.profit[1], transform: ebt < 0 && y(ebt) > 6 ? 'translate(-50%, 140%)' : 'translate(-50%, -60%)' }}
                  >
                    {money(ebt, unit)}
                  </span>
                </React.Fragment>
              ))}
              {h && hover !== null && (
                <div
                  className="absolute z-10 top-1 whitespace-nowrap bg-white border border-slate-200 shadow-lg rounded-[8px] px-3 py-2 text-[11.5px] text-slate-700 pointer-events-none"
                  style={cx(hover) < 55 ? { left: `${cx(hover) + 50 / n}%` } : { right: `${100 - cx(hover) + 50 / n}%` }}
                  data-testid="pnl-tip"
                >
                  <p className="font-bold text-slate-800 mb-1">{data[hover].title || data[hover].label}</p>
                  {(
                    [
                      ['Doanh thu', h.revenue, 'revenue'],
                      ['Tổng chi phí', h.cost, 'cost'],
                      [h.ebt < 0 ? 'Lỗ' : 'Lợi nhuận', h.ebt, h.ebt < 0 ? 'loss' : 'profit'],
                    ] as [string, number, keyof typeof COLOR][]
                  ).map(([l, v, k]) => (
                    <p key={k} className="flex items-center gap-1.5 tabular-nums">
                      <span className="w-2 h-2 rounded-[2px]" style={{ background: COLOR[k][0] }} /> {l}: <b className={v < 0 ? 'text-rose-700' : ''}>{money(v, unit)}</b>
                    </p>
                  ))}
                  <p className="flex items-center gap-1.5 tabular-nums">
                    <span className="w-2 h-2 rounded-full" style={{ background: C_RATE }} /> % LNTT: <b>{pct(h.revenue ? h.ebt / h.revenue : null)}</b>
                  </p>
                </div>
              )}
            </div>
            <div className="flex">
              {data.map((g) => (
                <p key={g.key} className="flex-1 text-center text-[11.5px] font-semibold text-slate-700 pt-1.5 truncate px-0.5" title={g.title}>
                  {g.label}
                </p>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

// ==========================================================================
interface Col {
  key: string;
  label: string;
  pnl: Pnl;
  strong?: boolean;
  active?: boolean;
  muted?: boolean;
  onHead?: () => void;
  onDrill?: (k: PnlKey) => void;
}
const ROW_CLS: Record<PnlLine['kind'], string> = {
  item: '',
  sum: 'bg-[#f3f6fa] font-bold',
  pct: 'italic text-slate-500',
  result: 'bg-[#e4effb] font-bold',
};
/** Số của 1 ô: âm ⇒ đỏ; dòng LNTT dương ⇒ xanh; bấm được khi có sổ chi tiết. */
const Cell: React.FC<{ line: PnlLine; pnl: Pnl; unit: Unit; onDrill?: (k: PnlKey) => void }> = ({ line, pnl, unit, onDrill }) => {
  const v = line.get(pnl);
  if (v === null || (v === 0 && line.kind === 'item') || !hasPnl(pnl)) return <span className="text-slate-300 not-italic">—</span>;
  const text = line.kind === 'pct' ? pct(v) : money(v, unit);
  const cls = v < 0 ? 'text-rose-700' : line.key === 'ebt' || line.key === 'ebtPct' ? 'text-emerald-700' : '';
  const tip = line.kind === 'pct' ? line.tip : `${dong(v)} đồng`;
  return onDrill && DRILL[line.key] ? (
    <button type="button" className={`font-[inherit] ${drillCls} ${cls}`} title={`${tip} — bấm để xem chi tiết`} onClick={() => onDrill(line.key)}>
      {text}
    </button>
  ) : (
    <span className={cls} title={tip}>
      {text}
    </span>
  );
};

const PnlTable: React.FC<{ cols: Col[]; unit: Unit; testId: string }> = ({ cols, unit, testId }) => (
  <div className="overflow-x-auto">
    <table className={erp.table} data-testid={testId}>
      <thead>
        <tr>
          <th className={`${erp.th} border-t-0 border-l-0 text-left sticky left-0 z-10 min-w-[190px]`}>Chỉ tiêu</th>
          {cols.map((c) => (
            <th key={c.key} className={`${erp.th} border-t-0 text-right ${c.active ? '!bg-none !bg-[#3b82f6] !text-white' : c.strong ? '!bg-none !bg-sky-200/70' : ''}`}>
              {c.onHead ? (
                <button type="button" onClick={c.onHead} className="font-[inherit] cursor-pointer hover:underline">
                  {c.label}
                </button>
              ) : (
                c.label
              )}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {PNL_LINES.map((l) => (
          <tr key={l.key} className={`${ROW_CLS[l.kind]} hover:bg-[#eaf2fc]`} data-testid={`${testId}-${l.key}`}>
            <td className={`${erp.td} border-l-0 sticky left-0 z-10 whitespace-nowrap cursor-help ${l.kind === 'sum' ? 'bg-[#f3f6fa]' : l.kind === 'result' ? 'bg-[#e4effb]' : 'bg-white'}`} title={l.tip}>
              {l.label}
            </td>
            {cols.map((c) => (
              <td key={c.key} className={`${erp.td} ${erp.num} whitespace-nowrap ${c.strong ? `${l.kind === 'item' ? 'font-semibold' : ''} bg-[#eef5fd]` : ''} ${c.active ? 'bg-[#f4f9ff]' : ''} ${c.muted ? 'opacity-50' : ''}`}>
                <Cell line={l} pnl={c.pnl} unit={unit} onDrill={c.onDrill} />
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  </div>
);

// ==========================================================================
/** Lãi lỗ từng dự án của khối trong tháng (mỗi dự án 1 dòng). */
const ProjectTable: React.FC<{ rows: { p: BizProject; pnl: Pnl }[]; loose: number; unit: Unit; title: string; onDrill: (k: PnlKey, p: BizProject) => void }> = ({ rows, loose, unit, title, onDrill }) => {
  const pg = usePaging(rows);
  const total = addPnl(sumPnl(rows.map((r) => r.pnl)), { revenue: 0, sx: 0, vhc: loose, kd: 0, mgmt: 0, fin: 0 });
  const span = PNL_LINES.length + 2;
  return (
    <Panel title={title} icon={FolderKanban} noPad actions={<span className="text-[12px] text-slate-500">{rows.length} dự án · {UNIT_LABEL[unit]}</span>}>
      <div className="overflow-x-auto">
        <table className={erp.table} data-testid="pnl-projects">
          <thead>
            <tr>
              <th className={`${erp.th} border-t-0 border-l-0 text-center w-10`}>STT</th>
              <th className={`${erp.th} border-t-0 text-left`}>Dự án</th>
              {PNL_LINES.map((l) => (
                <th key={l.key} className={`${erp.th} border-t-0 text-right !whitespace-normal min-w-[84px]`} title={l.tip}>
                  {l.label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {pg.rows.map((r, i) => (
              <tr key={r.p.id} className={erp.tr}>
                <td className={`${erp.td} border-l-0 text-center text-slate-500`}>{pg.start + i + 1}</td>
                <td className={`${erp.td} min-w-[200px]`}>
                  <span className={`${erp.code} font-semibold`}>{r.p.masterCode}</span>
                  <span className="block text-[11.5px] text-slate-600">{r.p.name}</span>
                </td>
                {PNL_LINES.map((l) => (
                  <td key={l.key} className={`${erp.td} ${erp.num} whitespace-nowrap ${ROW_CLS[l.kind]}`}>
                    <Cell line={l} pnl={r.pnl} unit={unit} onDrill={(k) => onDrill(k, r.p)} />
                  </td>
                ))}
              </tr>
            ))}
            {!!loose && (
              <tr className={erp.tr}>
                <td className={`${erp.td} border-l-0`} />
                <td className={`${erp.td} text-amber-800`}>CP vận hành chung chưa phân bổ được cho dự án</td>
                {PNL_LINES.map((l) => (
                  <td key={l.key} className={`${erp.td} ${erp.num}`}>{l.key === 'vhc' ? money(loose, unit) : ''}</td>
                ))}
              </tr>
            )}
            {!rows.length && !loose && (
              <tr>
                <td colSpan={span} className={`${erp.td} border-x-0 py-8 text-center text-slate-400`}>
                  Khối chưa có số liệu trong tháng này.
                </td>
              </tr>
            )}
          </tbody>
          {(rows.length > 0 || !!loose) && (
            <tfoot>
              <tr className={erp.totalRow}>
                <td colSpan={2} className={`${erp.td} border-l-0`}>TỔNG KHỐI</td>
                {PNL_LINES.map((l) => (
                  <td key={l.key} className={`${erp.td} ${erp.num} whitespace-nowrap`}>
                    <Cell line={l} pnl={total} unit={unit} />
                  </td>
                ))}
              </tr>
            </tfoot>
          )}
        </table>
      </div>
      <TablePager {...pg} />
    </Panel>
  );
};

// ==========================================================================
/** 6 nguồn số liệu của tháng: lấy ở đâu, ai nhập, đã đủ chưa. */
const Inputs: React.FC<{
  /** Các tháng trong kỳ đang lọc; nhiều tháng ⇒ chọn 1 tháng để kiểm. */
  months: string[];
  cutoff: string;
  projects: BizProject[];
  recs: ReturnType<typeof useReceivables>['items'];
  st: ReturnType<typeof useFinFlows>['st'];
  unit: Unit;
  onImport: (k: 'cost' | 'opex') => void;
}> = ({ months, cutoff, projects, recs, st, unit, onImport }) => {
  const { ledger } = useBusinessProjects();
  const [pick, setPick] = useState('');
  const month = months.includes(pick) ? pick : [...months].reverse().find((m) => m <= cutoff) || months[months.length - 1];
  const byDiv = pnlByDivision(projects, ledger.vhc, month);
  const company = sumPnl(byDiv.map((x) => x.pnl));
  const inv = recs.filter((r) => !r.forecast && r.invoiceDate?.slice(0, 7) === month && revenueOf(r) !== 0);
  const orphan = inv.filter((r) => !matchProject(projects, r.projectCode));
  const orphanSum = orphan.reduce((a, r) => a + revenueOf(r), 0);
  const costRows = ledger.cost.filter((e) => e.month === month);
  const lost = costRows.filter((e) => !matchProject(projects, e.projectCode));
  const lostSx = lost.reduce((a, e) => a + e.costSx, 0);
  const lostKd = lost.reduce((a, e) => a + e.costKd, 0);
  const nOf = (k: 'sx' | 'kd' | 'fin') => projects.filter((p) => pnlOfProject(p, month)[k]).length;
  // Khối có phát sinh trong tháng thì cần có CP vận hành chung
  const working = byDiv.filter((x) => x.pnl.sx || x.pnl.revenue);
  const noVhc = working.filter((x) => !x.pnl.vhc).map((x) => x.division);
  const mm = st.mgmtImports.filter((x) => x.month === month);
  const noNorm = mm.some((x) => normOf(st, month, x.kind) === null);
  // Dự án có chi phí trong tháng nhưng chưa có số MM ⇒ chưa bị phân bổ BO
  const noMm = projects.filter((p) => pnlOfProject(p, month).sx && !mm.some((x) => x.code === p.masterCode));
  const amt = (v: number) => `${money(v, unit)}${unit === 'tr' ? ' triệu' : ' đồng'}`;
  type Row = { n: number; label: string; value: number; source: string; who: string; ok: boolean; status: string; warn?: string; act: string; onAct: () => void };
  const rows: Row[] = [
    { n: 1, label: 'Doanh thu', value: company.revenue, source: 'Công nợ phải thu: hóa đơn có Ngày hóa đơn trong tháng, số chưa thuế', who: 'Hệ thống lấy', ok: inv.length > 0, status: inv.length ? `${inv.length - orphan.length} hóa đơn` : 'Chưa có hóa đơn', warn: orphan.length ? `${orphan.length} hóa đơn (${amt(orphanSum)}) không có mã dự án nên chưa tính vào khối nào` : undefined, act: 'Công nợ phải thu', onAct: () => go('Công nợ phải thu') },
    { n: 2, label: 'Chi phí sản xuất', value: company.sx, source: 'Import sổ Chi thực tế, cột Sản xuất', who: 'Kế toán nhập', ok: !!company.sx, status: company.sx ? `${nOf('sx')} dự án` : 'Chưa import', warn: lostSx ? `${amt(lostSx)} chưa khớp mã dự án nên chưa tính` : undefined, act: 'Import', onAct: () => onImport('cost') },
    { n: 3, label: 'Chi phí kinh doanh', value: company.kd, source: 'Import sổ Chi thực tế, cột CP bán hàng (cùng file với chi phí sản xuất)', who: 'Kế toán nhập', ok: !!company.kd, status: company.kd ? `${nOf('kd')} dự án` : 'Chưa import', warn: lostKd ? `${amt(lostKd)} chưa khớp mã dự án nên chưa tính` : undefined, act: 'Import', onAct: () => onImport('cost') },
    { n: 4, label: 'Chi phí vận hành chung', value: company.vhc, source: 'Import mỗi khối 1 file cho 1 tháng', who: 'Kế toán nhập', ok: !!company.vhc && !noVhc.length, status: !company.vhc ? 'Chưa import' : noVhc.length ? `Thiếu ${noVhc.join(', ')}` : `Đủ ${working.length} khối`, act: 'Import', onAct: () => onImport('opex') },
    { n: 5, label: 'Chi phí tài chính', value: company.fin, source: 'Luỹ kế dòng tiền âm của dự án × lãi suất tháng', who: 'Hệ thống tính', ok: !!company.sx, status: company.sx ? (company.fin ? `${nOf('fin')} dự án bị tính lãi` : 'Không phát sinh') : 'Chờ chi phí của tháng', act: 'CP tài chính', onAct: () => go('CP tài chính') },
    { n: 6, label: 'Chi phí quản lý (phân bổ BO)', value: company.mgmt, source: 'Số MM của từng dự án × định mức của tháng', who: 'Kế toán nhập, hệ thống tính', ok: mm.length > 0 && !noNorm, status: !mm.length ? 'Chưa nhập số MM' : noNorm ? 'Chưa có định mức tháng' : `${mm.length} dự án · ${fmtMm(mm.reduce((a, x) => a + x.mm, 0))} MM`, warn: mm.length && noMm.length ? `${noMm.length} dự án có chi phí nhưng chưa có số MM: ${noMm.slice(0, 3).map((p) => p.masterCode).join(', ')}${noMm.length > 3 ? '…' : ''}` : undefined, act: 'Nhập ở CP tài chính', onAct: () => go('CP tài chính') },
  ];
  const miss = rows.filter((r) => !r.ok).length;
  return (
    <Panel
      collapsible
      title={`Số liệu đầu vào của tháng ${fmtMonth(month)}`}
      icon={ClipboardList}
      noPad
      actions={
        <>
          {months.length > 1 && (
            <select value={month} onChange={(e) => setPick(e.target.value)} className={`${erp.input} !h-7 w-28`} aria-label="Tháng" data-testid="pnl-in-month">
              {months.map((m) => (
                <option key={m} value={m}>
                  {fmtMonth(m)}
                </option>
              ))}
            </select>
          )}
          <Tag cls={miss ? 'bg-amber-50 text-amber-800 border-amber-300' : 'bg-emerald-50 text-emerald-700 border-emerald-300'}>{miss ? `Còn thiếu ${miss} / 6` : 'Đủ 6 / 6'}</Tag>
        </>
      }
      footer="Lợi nhuận trước thuế quản trị = Doanh thu (1) − Chi phí (2) − (3) − (4) − (5) − (6)"
    >
      <table className={erp.table} data-testid="pnl-inputs">
        <thead>
          <tr>
            <th className={`${erp.th} border-t-0 border-l-0 text-center w-10`}>STT</th>
            <th className={`${erp.th} border-t-0 text-left`}>Khoản</th>
            <th className={`${erp.th} border-t-0 text-right`}>Số tháng này ({unit === 'tr' ? 'triệu' : 'đồng'})</th>
            <th className={`${erp.th} border-t-0 text-left`}>Nguồn</th>
            <th className={`${erp.th} border-t-0 text-left`}>Ai nhập</th>
            <th className={`${erp.th} border-t-0 text-left`}>Tình trạng</th>
            <th className={`${erp.th} border-t-0 text-center`}>Thao tác</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.n} className={erp.tr} data-testid={`pnl-in-${r.n}`}>
              <td className={`${erp.td} border-l-0 text-center text-slate-500`}>{r.n}</td>
              <td className={`${erp.td} font-semibold whitespace-nowrap`}>{r.label}</td>
              <td className={`${erp.td} ${erp.num}`}>{r.value ? money(r.value, unit) : '—'}</td>
              <td className={`${erp.td} text-slate-600`}>{r.source}</td>
              <td className={`${erp.td} whitespace-nowrap`}>{r.who}</td>
              <td className={`${erp.td} min-w-[190px]`}>
                <Tag cls={r.ok ? 'bg-emerald-50 text-emerald-700 border-emerald-300' : 'bg-amber-50 text-amber-800 border-amber-300'}>{r.status}</Tag>
                {r.warn && <span className="block mt-1 text-[11.5px] text-amber-800">{r.warn}</span>}
              </td>
              <td className={`${erp.td} text-center whitespace-nowrap`}>
                <button type="button" onClick={r.onAct} className="text-[12px] text-[#1f5fa8] font-semibold hover:underline cursor-pointer">
                  {r.act}
                </button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </Panel>
  );
};
