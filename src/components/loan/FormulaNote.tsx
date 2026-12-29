/**
 * Dòng chú thích công thức cuối bảng (anh Nam chốt 22/12/2026): mỗi cột ghi rõ cách tính hoặc lấy dữ liệu từ cột / màn nào,
 * để đem đi chốt với người dùng. Dạng: "ĐVT: VNĐ · Cột = công thức ← nguồn · …", dòng sau là ghi chú thao tác (nếu có).
 */
import React, { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { createPortal } from 'react-dom';
import { Info } from 'lucide-react';

export interface FormulaItem {
  /** Tên cột (đúng như tiêu đề trên bảng). */
  col: string;
  /** Công thức / cách lấy dữ liệu. */
  f: React.ReactNode;
  /** Lấy từ màn / tab nào (nếu khác bảng đang xem). */
  src?: string;
}

export const FormulaNote: React.FC<{ items: FormulaItem[]; unit?: string | false; note?: React.ReactNode; testid?: string }> = ({ items, unit = 'VNĐ', note, testid }) =>
  // @an-giao-dien CHỈ-PROTOTYPE: ẩn cùng chú thích cột (anh Nam 23/12/2026), xem SHOW_NOTES_TOGGLE.
  !useColNotes() ? null : (
  <div className="leading-[1.6]" data-testid={testid}>
    <p>
      {unit && (
        <>
          ĐVT: {unit}
          {items.length > 0 && ' · '}
        </>
      )}
      {items.map((x, i) => (
        <React.Fragment key={x.col}>
          {i > 0 && ' · '}
          <b className="font-semibold text-slate-700">{x.col}</b> = {x.f}
          {x.src && <span className="text-[#1f5fa8]"> ← {x.src}</span>}
        </React.Fragment>
      ))}
    </p>
    {note && <p className="mt-0.5 text-slate-400">{note}</p>}
  </div>
);

// ==========================================================================
// Chú thích ngay cạnh tiêu đề cột (anh Nam chốt 22/12/2026): biểu tượng ⓘ — rê chuột / bấm để xem cột tính thế nào,
// lấy dữ liệu từ đâu (←) và đổ sang đâu (→).
// ==========================================================================
export type HintDef = string | { f: string; src?: string; to?: string };

/** Nội dung chú thích 1 cột: số cột, tên, công thức, lấy từ (←), đổ sang (→). */
export const HintBody: React.FC<{ hint: HintDef; title?: string; grid?: string; colKey?: string }> = ({ hint, title, grid, colKey }) => {
  const h = typeof hint === 'string' ? { f: hint } : hint;
  const no = grid && colKey ? colNo(grid, colKey) : 0;
  const r = (t: string) => resolveRefs(t, grid);
  return (
    <>
      {(no > 0 || title) && (
        <p className="font-semibold text-slate-800 mb-0.5">
          {no > 0 && <span className="inline-block mr-1.5 px-1.5 rounded-[3px] bg-[#1f5fa8] text-white text-[11px] font-semibold">Cột {no}</span>}
          {title}
        </p>
      )}
      <p>{r(h.f)}</p>
      {h.src && <p className="mt-1 text-[#1f5fa8]">← Lấy từ: {r(h.src)}</p>}
      {h.to && <p className="mt-0.5 text-emerald-700">→ Đổ sang: {r(h.to)}</p>}
    </>
  );
};

// --------------------------------------------------------------------------
// Dòng chú thích hiện sẵn ngay dưới tiêu đề cột (anh Nam 22/12/2026): bật để chốt với người dùng.
// @an-giao-dien KHỐI: dòng chú thích dưới tiêu đề cột, khối công thức cuối bảng và nút "Hiện / Ẩn chú thích cột" đã ẩn hẳn
// (anh Nam 25/12/2026); biểu tượng ⓘ cạnh tiêu đề vẫn xem được. Hiện lại: đổi SHOW_NOTES_TOGGLE = true.
// --------------------------------------------------------------------------
export const SHOW_NOTES_TOGGLE: boolean = false;
const NOTE_KEY = 'imis.loan.colNotes.v2';
let notesOn = (() => {
  try {
    return SHOW_NOTES_TOGGLE && localStorage.getItem(NOTE_KEY) === '1';
  } catch {
    return false;
  }
})();
const NSUBS = new Set<() => void>();
export const useColNotes = () => useSyncExternalStore((cb) => (NSUBS.add(cb), () => void NSUBS.delete(cb)), () => notesOn);
export const setColNotes = (v: boolean) => {
  notesOn = v;
  try {
    localStorage.setItem(NOTE_KEY, v ? '1' : '0');
  } catch {
    /* trình duyệt chặn lưu ⇒ chỉ giữ trong phiên */
  }
  NSUBS.forEach((f) => f());
};

export const ColHint: React.FC<{ hint: HintDef; title: string; grid?: string; colKey?: string; testid?: string }> = ({ hint, title, grid, colKey, testid }) => {
  const ref = useRef<HTMLButtonElement>(null);
  const [pos, setPos] = useState<{ x: number; y: number } | null>(null);
  const [pinned, setPinned] = useState(false);
  const W = 300;
  const place = () => {
    const r = ref.current?.getBoundingClientRect();
    if (r) setPos({ x: Math.max(8, Math.min(r.left + r.width / 2 - W / 2, window.innerWidth - W - 8)), y: r.bottom + 6 });
  };
  useEffect(() => {
    if (!pinned) return;
    const close = () => (setPinned(false), setPos(null));
    const down = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && close();
    const key = (e: KeyboardEvent) => e.key === 'Escape' && close();
    // Cuộn trang / bảng ⇒ khung chú thích chạy theo biểu tượng (không đóng)
    const follow = () => place();
    document.addEventListener('mousedown', down);
    document.addEventListener('keydown', key);
    window.addEventListener('scroll', follow, true);
    return () => {
      document.removeEventListener('mousedown', down);
      document.removeEventListener('keydown', key);
      window.removeEventListener('scroll', follow, true);
    };
    // place chỉ đọc vị trí biểu tượng
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pinned]);
  return (
    <>
      <button
        ref={ref}
        type="button"
        aria-label={`Cách tính cột ${title}`}
        onMouseEnter={place}
        onMouseLeave={() => !pinned && setPos(null)}
        onFocus={place}
        onBlur={() => !pinned && setPos(null)}
        onClick={(e) => {
          e.stopPropagation();
          if (pinned) {
            setPinned(false);
            setPos(null);
          } else {
            place();
            setPinned(true);
          }
        }}
        className={`inline-flex shrink-0 cursor-pointer ${pos ? 'text-[#1f5fa8]' : 'text-slate-400'} hover:text-[#1f5fa8]`}
        data-testid={testid}
      >
        <Info size={12} />
      </button>
      {pos &&
        createPortal(
          <div
            role="tooltip"
            className="fixed z-[300] bg-white border border-slate-300 rounded-[3px] shadow-lg px-3 py-2 text-[11.5px] leading-[1.55] text-slate-600 font-normal normal-case tracking-normal text-left whitespace-normal"
            style={{ left: pos.x, top: pos.y, width: W }}
            data-testid={testid ? `${testid}-tip` : undefined}
          >
            <HintBody hint={hint} title={title} grid={grid} colKey={colKey} />
          </div>,
          document.body,
        )}
    </>
  );
};

// --------------------------------------------------------------------------
// Số thứ tự cột (anh Nam 22/12/2026): đánh theo thứ tự cột đầy đủ của bảng (không đếm cột Chọn / Thao tác),
// cố định kể cả khi ẩn bớt cột — để khi chốt với người dùng gọi "cột 10 = cột 8 − cột 9".
// Trong chú thích viết {bảng.cột} ⇒ hiện "Tên cột (cột n)"; cùng bảng thì chỉ "Tên cột (cột n)", khác bảng thêm tên tab.
// --------------------------------------------------------------------------
export const COL_TAB: Record<string, string> = {
  line: 'tab Hạn mức tín dụng',
  asset: 'tab Tài sản đảm bảo',
  loan: 'tab Khế ước vay',
  guarantee: 'tab Bảo lãnh / LC',
  interest: 'tab Lãi vay',
};
export const COL_LABELS: Record<string, [string, string][]> = {
  line: [
    ['bank', 'Ngân hàng'],
    ['branch', 'Chi nhánh'],
    ['entity', 'Đơn vị'],
    ['contract', 'Hợp đồng tín dụng'],
    ['from', 'Thời hạn › Từ ngày'],
    ['to', 'Thời hạn › Đến ngày'],
    ['limitLoan', 'Hạn mức được cấp › Vay, BLTT, LC'],
    ['limitBl', 'Hạn mức được cấp › BL khác'],
    ['u1', 'Đã sử dụng › Vay, BLTT, LC'],
    ['u2', 'Đã sử dụng › BL khác'],
    ['r1', 'Còn theo hạn mức › Vay, BLTT, LC'],
    ['r2', 'Còn theo hạn mức › BL khác'],
    ['c1', 'Hạn mức còn được vay theo TSBĐ › Vay, BLTT, LC'],
    ['c2', 'Hạn mức còn được vay theo TSBĐ › BL khác'],
    ['eff1', 'Còn được sử dụng › Vay, BLTT, LC'],
    ['eff2', 'Còn được sử dụng › BL khác'],
  ],
  asset: [
    ['bank', 'Ngân hàng'],
    ['branch', 'Chi nhánh'],
    ['entity', 'Đơn vị'],
    ['name', 'Tài sản'],
    ['type', 'Loại tài sản'],
    ['owner', 'Chủ sở hữu'],
    ['value', 'Giá trị định giá'],
    ['ratio', 'Tỷ lệ'],
    ['credit', 'Giá trị TSBĐ'],
    ['received', 'Ngày nhận'],
    ['maturity', 'Ngày đến hạn'],
    ['rate', 'Lãi suất'],
    ['alloc', 'Phân bổ'],
    ['status', 'Trạng thái'],
  ],
  loan: [
    ['number', 'Số khế ước'],
    ['bank', 'Ngân hàng'],
    ['entity', 'Đơn vị'],
    ['purpose', 'Mục đích'],
    ['disb', 'Ngày giải ngân'],
    ['due', 'Ngày đến hạn'],
    ['rate', 'Lãi suất'],
    ['amount', 'Giá trị vay'],
    ['paid', 'Đã trả gốc'],
    ['rest', 'Dư nợ'],
    ['interest', 'Lãi kỳ này'],
  ],
  guarantee: [
    ['kind', 'Loại bảo lãnh'],
    ['number', 'Số thư'],
    ['bank', 'Ngân hàng'],
    ['entity', 'Đơn vị'],
    ['project', 'Dự án'],
    ['from', 'Ngày phát hành'],
    ['to', 'Ngày hết hạn'],
    ['amount', 'Giá trị'],
  ],
  interest: [
    ['bank', 'Ngân hàng'],
    ['entity', 'Đơn vị'],
    ['number', 'Số khế ước'],
    ['no', 'Kỳ'],
    ['from', 'Từ ngày'],
    ['to', 'Ngày trả lãi'],
    ['days', 'Số ngày'],
    ['balance', 'Dư nợ đầu kỳ'],
    ['rate', 'Lãi suất'],
    ['interest', 'Lãi kỳ'],
    ['paid', 'Đã trả'],
    ['state', 'Trạng thái'],
  ],
};
/** Số thứ tự cột (1, 2, …) theo COL_LABELS; 0 = không đánh số. */
export const colNo = (grid: string, key: string) => (COL_LABELS[grid]?.findIndex((x) => x[0] === key) ?? -1) + 1;
/** Thay {bảng.cột} trong chú thích ⇒ "Tên cột (cột n)", khác bảng đang xem thì thêm tên tab. */
export const resolveRefs = (text: string, here?: string) =>
  text.replace(/\{(\w+)\.(\w+)\}/g, (_, g: string, k: string) => {
    const n = colNo(g, k);
    const label = COL_LABELS[g]?.[n - 1]?.[1] ?? k;
    return `${g === here ? '' : `${COL_TAB[g]} › `}${label} (cột ${n})`;
  });

const DM = 'tab Danh mục';
/** Đơn vị vay lấy từ danh mục Công ty của Finance (Q-1000). */
const CTY = 'danh mục Công ty';
const HM = 'tab Hạn mức tín dụng';
/** Hợp đồng hạn mức khai báo 1 lần ở popup này; bảng chỉ hiện lại, sửa trong popup khi bấm vào dòng (anh Nam 25/12/2026). */
const ADD_LINE = 'popup Thêm hạn mức';
const TSBD_NEED = 'TSBĐ cần có = Σ {loan.rest} × Tỷ lệ TSBĐ Vay + Σ {guarantee.amount} chưa tất toán × Tỷ lệ TSBĐ chốt lúc phát hành';
const LIMIT_RULE = 'Mỗi nhóm trừ số đã sử dụng của cả 2 nhóm; âm thì hiện 0. Hợp đồng hết hạn chưa cấp lại, chưa hiệu lực, thiếu ngày hiệu lực = 0.';
/** Chú thích từng cột theo bảng (id của useGrid) — khoá = key cột. */
export const COL_HINTS: Record<string, Record<string, HintDef>> = {
  line: {
    bank: { f: 'Ngân hàng cấp hạn mức — chọn khi thêm hạn mức.', src: DM },
    branch: { f: 'Chi nhánh ngân hàng cấp hạn mức. Bấm vào dòng để sửa trong popup.', src: `${ADD_LINE} › Chi nhánh ngân hàng` },
    entity: { f: 'Đơn vị (pháp nhân) được cấp hạn mức — chọn khi thêm hạn mức.', src: CTY },
    contract: {
      f: 'Số hợp đồng cấp tín dụng. Bấm vào dòng để sửa trong popup. Tình trạng: so {line.from} / {line.to} với hôm nay — Sắp hết hạn khi còn ≤ 30 ngày. Hợp đồng đang áp dụng: đủ 2 ngày, hôm nay nằm trong thời hạn, nhiều hợp đồng thì lấy {line.from} muộn nhất. "HĐ cũ — đã cấp lại": cặp ngân hàng – đơn vị đang áp dụng hợp đồng khác, hợp đồng này không còn tính đã dùng / còn lại.',
      src: `${ADD_LINE} › Số hợp đồng`,
    },
    from: { f: 'Ngày bắt đầu hiệu lực hợp đồng hạn mức. Bấm vào dòng để sửa trong popup.', src: `${ADD_LINE} › Hiệu lực từ` },
    to: { f: 'Ngày hết hiệu lực, tự điền = Từ ngày + 12 tháng khi thêm hạn mức. Bấm vào dòng để sửa trong popup. Qua ngày này mà chưa cấp lại ⇒ cột 11, 12, 15, 16 = 0, không vay / bảo lãnh mới được.', src: `${ADD_LINE} › Hiệu lực đến` },
    limitLoan: { f: 'Hạn mức ngân hàng cấp cho Vay, bảo lãnh thanh toán (BLTT) và LC theo hợp đồng tín dụng. Bấm vào dòng để sửa trong popup.', src: `${ADD_LINE} › Hạn mức Vay, BLTT, LC`, to: '{line.r1}' },
    limitBl: { f: 'Hạn mức ngân hàng cấp cho bảo lãnh dự thầu, hoàn tiền tạm ứng, thực hiện HĐ, bảo hành, bảo lãnh khác theo hợp đồng tín dụng. Bấm vào dòng để sửa trong popup.', src: `${ADD_LINE} › Hạn mức bảo lãnh khác`, to: '{line.r2}' },
    u1: { f: '= Σ {loan.rest} + Σ {guarantee.amount} của BLTT, LC chưa tất toán (cùng ngân hàng – đơn vị).', src: '{loan.rest}; {guarantee.amount}' },
    u2: { f: '= Σ {guarantee.amount} của bảo lãnh dự thầu, hoàn tiền tạm ứng, thực hiện HĐ, bảo hành, khác chưa tất toán (quá hạn chưa tất toán vẫn tính).', src: '{guarantee.amount}' },
    r1: `Cột 11 = cột 7 − cột 9 − cột 10. ${LIMIT_RULE}`,
    r2: `Cột 12 = cột 8 − cột 9 − cột 10. ${LIMIT_RULE}`,
    c1: { f: `= (TSBĐ phân bổ Đang thế chấp + Dự kiến − TSBĐ cần có) ÷ Tỷ lệ TSBĐ Vay (BLTT, LC chia tỷ lệ riêng, xem ở popup Thêm bảo lãnh). ${TSBD_NEED}. "—" = không yêu cầu TSBĐ.`, src: '{asset.credit}' },
    c2: { f: `= (TSBĐ phân bổ Đang thế chấp + Dự kiến − TSBĐ cần có) ÷ Tỷ lệ TSBĐ bảo lãnh cao nhất (từng loại chia tỷ lệ riêng, xem ở popup Thêm bảo lãnh). ${TSBD_NEED}.`, src: '{asset.credit}' },
    eff1: {
      f: 'Số còn vay được ngay = số nhỏ hơn giữa {line.r1} và {line.c1}. Dòng nhỏ bên dưới ghi lấy theo số nào: "theo hạn mức" thì muốn thêm phải xin tăng hạn mức, "theo TSBĐ" thì phải thêm tài sản. Hợp đồng không yêu cầu TSBĐ ⇒ lấy theo hạn mức. BLTT, LC có tỷ lệ TSBĐ riêng, xem ở popup Thêm bảo lãnh.',
      src: '{line.r1}; {line.c1}',
      to: '{loan.amount}',
    },
    eff2: {
      f: 'Số bảo lãnh còn phát hành được ngay = số nhỏ hơn giữa {line.r2} và {line.c2}. Vay và BL khác dùng chung tài sản nên không cộng 2 cột này với nhau.',
      src: '{line.r2}; {line.c2}',
      to: '{guarantee.amount}',
    },
  },
  asset: {
    bank: { f: 'Ngân hàng nhận thế chấp — chọn khi thêm tài sản.', src: DM },
    branch: 'Chi nhánh ngân hàng nhận thế chấp, nhập tay.',
    entity: 'Đơn vị được phân bổ tài sản. 1 tài sản chia cho nhiều đơn vị ⇒ mỗi đơn vị 1 dòng.',
    name: 'Tên tài sản (dòng dưới là mục đích), nhập tay.',
    type: 'Chọn: Sổ tiết kiệm / Bất động sản / Phương tiện / Khác.',
    owner: 'Chủ sở hữu tài sản, nhập tay.',
    value: '= Giá trị định giá tài sản (nhập) × % phân bổ của đơn vị ở dòng này ({asset.alloc}). Dòng tổng không đếm trùng.',
    ratio: 'Tỷ lệ ngân hàng nhận thế chấp (%), nhập tay.',
    credit: {
      f: '= {asset.value} × {asset.ratio}. Đang thế chấp, Dự kiến ⇒ tính cho cả 2 nhóm; Đã giải chấp ⇒ không tính ({asset.status}).',
      to: '{line.c1}; {line.c2}',
    },
    received: 'Tự lấy theo Ngày định giá khi thêm tài sản, sửa được.',
    maturity: { f: 'Ngày đáo hạn (sổ tiết kiệm), nhập tay. Dòng dưới = số ngày còn lại.', to: 'tab Biểu đồ › Tiết kiệm đến hạn tất toán (Sổ tiết kiệm chưa giải chấp)' },
    rate: 'Lãi suất sổ tiết kiệm, nhập tay.',
    alloc: '% phân bổ · số tiền. Theo %: số tiền = Giá trị TSBĐ tài sản × %. Theo giá trị: % = số tiền ÷ Giá trị TSBĐ tài sản. Tổng phân bổ ≤ Giá trị TSBĐ.',
    status: { f: 'Chọn: Đang thế chấp / Dự kiến / Đã giải chấp — quyết định {asset.credit} có được tính vào hạn mức không.', to: '{line.c1}; {line.c2}' },
  },
  loan: {
    number: 'Số khế ước nhận nợ, nhập tay.',
    bank: { f: 'Chọn khi thêm khế ước.', src: DM },
    entity: { f: 'Đơn vị vay — chọn khi thêm khế ước.', src: CTY },
    purpose: 'Mục đích vay, nhập tay.',
    disb: { f: 'Ngày nhận tiền vay, nhập tay. Kỳ lãi đầu tính từ ngày này.', to: '{interest.from}' },
    due: { f: 'Mặc định = {loan.disb} + 6 tháng (tối đa 6 tháng). Dòng dưới = số ngày còn lại. Qua ngày này còn dư nợ ⇒ Quá hạn; còn ≤ 7 ngày ⇒ Sắp đến hạn.', to: 'tab Biểu đồ › Gốc vay đến hạn' },
    rate: { f: 'Lãi suất %/năm đang áp dụng hôm nay = lần đổi gần nhất có ngày hiệu lực không sau hôm nay; chưa đổi thì là lãi suất ban đầu trên khế ước.', src: 'popup Thêm khế ước; tab Lãi vay › bảng Đổi lãi suất', to: '{interest.rate}' },
    amount: { f: 'Nhập tay, không vượt Được dùng tối đa = min({line.r1}; {line.c1}), tính tại {loan.disb}.', src: '{line.r1}; {line.c1}' },
    paid: 'Σ các lần Trả gốc của khế ước có ngày trả tới hôm nay (nút Trả gốc). Lần trả ghi ngày tương lai chưa trừ cho tới ngày trả.',
    rest: { f: 'Cột 10 = cột 8 − cột 9 ({loan.amount} − {loan.paid}). Dư nợ = 0 ⇒ Đã tất toán.', to: '{line.u1}; {interest.balance}' },
    interest: { f: 'Lãi kỳ của kỳ đang chạy (hoặc kỳ kế tiếp); "trả dd/mm" = {interest.to}.', src: '{interest.interest}' },
  },
  guarantee: {
    kind: 'Chọn: dự thầu, hoàn tiền tạm ứng, thực hiện HĐ, bảo hành, thanh toán (BLTT), Phát hành LC, khác (nhập tên). BLTT, LC dùng hạn mức Vay, BLTT, LC; loại khác dùng hạn mức BL khác.',
    number: 'Số thư bảo lãnh, nhập tay.',
    bank: { f: 'Chọn khi thêm bảo lãnh.', src: DM },
    entity: { f: 'Chọn khi thêm bảo lãnh.', src: CTY },
    project: { f: 'Chọn mã dự án, hoặc "Không có mã dự án" (vd làm quân xanh).', src: 'Danh sách dự án' },
    from: 'Ngày phát hành, nhập tay.',
    to: { f: 'Nhập tay. Dòng dưới: còn n ngày / Quá hạn n ngày (chưa tất toán, vẫn chiếm hạn mức) / Tất toán dd/mm.', to: 'tab Biểu đồ › Bảo lãnh đến hạn tất toán' },
    amount: {
      f: 'Nhập tay, không vượt Được dùng tối đa của nhóm tại {guarantee.from} (BLTT, LC: min({line.r1}; còn theo TSBĐ của loại) · loại khác: min({line.r2}; còn theo TSBĐ của loại)). Giá trị × Tỷ lệ TSBĐ (chốt lúc phát hành) cộng vào TSBĐ cần có.',
      src: `${HM} (Được dùng tối đa, Tỷ lệ TSBĐ)`,
      to: 'BLTT, LC ⇒ {line.u1}; loại khác ⇒ {line.u2}; TSBĐ cần có ⇒ {line.c1}, {line.c2}',
    },
  },
  interest: {
    bank: { f: 'Lấy từ khế ước.', src: '{loan.bank}' },
    entity: { f: 'Lấy từ khế ước.', src: '{loan.entity}' },
    number: { f: 'Lấy từ khế ước.', src: '{loan.number}' },
    no: 'Số thứ tự kỳ lãi của khế ước.',
    from: { f: 'Kỳ 1 = Ngày giải ngân; kỳ sau = {interest.to} của kỳ trước.', src: '{loan.disb}' },
    to: 'Ngày 25 kế tiếp; kỳ cuối = ngày trả hết gốc (tất toán) hoặc Ngày đến hạn. Khế ước quá hạn: lịch kéo tiếp tới ngày 25 kế tiếp sau hôm nay.',
    days: 'Cột 7 = cột 6 − cột 5 ({interest.to} − {interest.from}; tính ngày đầu, không tính ngày cuối).',
    balance: { f: '= Giá trị vay − Σ trả gốc có ngày trả ≤ {interest.from}.', src: '{loan.amount}; {loan.paid}' },
    rate: { f: 'Lãi suất khế ước; đổi giữa kỳ thì áp dụng từ ngày hiệu lực.', src: '{loan.rate}; bảng Đổi lãi suất' },
    interest: {
      f: 'Cột 10 = Σ từng đoạn (cột 8 × cột 9 × số ngày của đoạn ÷ 365) — Dư nợ × Lãi suất × Số ngày ÷ 365. Mỗi lần trả gốc / đổi lãi suất cắt 1 đoạn, làm tròn đến đồng. Kỳ chưa kết thúc = dự kiến theo dư nợ hiện tại.',
      to: '{loan.interest}',
    },
    paid: 'Tổng các lần Trả lãi của kỳ, nhiều lần thì ghi "n lần". Màu vàng = khác {interest.interest}. "Còn thiếu" = Lãi kỳ − Đã trả, bấm Trả lãi để ghi bổ sung. "Lệch kỳ" = lãi kỳ đã đổi sau khi ghi trả, hoặc lần trả chuyển từ kỳ khác sang.',
    state: 'Đã trả (có ít nhất 1 lần trả lãi) · Đến hạn trả (tới {interest.to}, chưa ghi trả) · Kỳ hiện tại · Dự kiến.',
  },
};
