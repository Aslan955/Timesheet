/**
 * Khế ước vay › Hạn mức tín dụng — bộ TRƯỜNG HỢP MẪU (anh Nam 22/12/2026).
 *  - Mỗi trường hợp = 1 đơn vị mẫu riêng (MAU01, MAU02…) nên không lẫn với số liệu người dùng nhập; xoá được riêng cả bộ.
 *  - Có đủ khế ước, bảo lãnh / LC, tài sản để cột 9–14 ra kết quả. Số tròn (tỷ đồng) để tính nhẩm được; cách tính ghi ở Ghi chú (bấm vào dòng).
 *  - Ngày tính theo hôm nay lúc thêm, nên các trường hợp "sắp hết hạn", "đã hết hạn" luôn đúng tình trạng.
 */
// @an-giao-dien CHỈ-PROTOTYPE: bộ trường hợp mẫu để đối chiếu công thức — không đưa vào tài liệu nghiệp vụ.
import type { Asset, AssetStatus, CreditLine, Entity, Guarantee, GuaranteeKind, Loan } from './loanStore';

const ID = 'e-mau-';
export const isCaseEntity = (entityId: string) => entityId.startsWith(ID);

type Ratio = { v: number; tt?: number; lc?: number; dt?: number; tu?: number; th?: number; bh?: number; kh?: number };
interface CaseSpec {
  name: string;
  /** Ngân hàng cố định; bỏ trống = lần lượt theo danh mục. */
  bank?: string;
  /** Cách tính ra kết quả (tỷ đồng). */
  how: string;
  /** Hạn mức được cấp: Vay, BLTT, LC · BL khác. */
  limit: [number, number];
  /** Tỷ lệ TSBĐ (%): 1 số = dùng chung mọi loại; bỏ trống = không yêu cầu tài sản. */
  ratio?: number | Ratio;
  /** Hiệu lực, số ngày so với hôm nay; null = không nhập. Mặc định −90 → +275. */
  term?: [number, number] | null;
  /** Hợp đồng cũ đã cấp lại. */
  old?: { limit: [number, number]; term: [number, number] };
  /** Khế ước: [giá trị vay, đã trả gốc]. */
  loans?: [number, number?][];
  /** Bảo lãnh / LC: [loại, giá trị, tình trạng]. */
  bls?: [GuaranteeKind, number, ('quá hạn' | 'đã tất toán')?][];
  /** Tài sản: [tên, định giá, % nhận thế chấp, trạng thái]. */
  assets?: [string, number, number, AssetStatus?][];
}
export const LOAN_CASES: CaseSpec[] = [
  { name: 'Hai hạn mức bằng nhau', limit: [100, 100], loans: [[30]], bls: [['BLTHHD', 20]], how: 'Mỗi nhóm trừ đã dùng của cả 2 nhóm: đã dùng 30 + 20 = 50 ⇒ Vay = 100 − 50 = 50. BL khác = 100 − 50 = 50.' },
  { name: 'Hạn mức Vay nhỏ hơn BL khác', limit: [40, 60], loans: [[10]], bls: [['BLTU', 15]], how: 'Đã dùng 10 + 15 = 25 ⇒ Vay = 40 − 25 = 15. BL khác = 60 − 25 = 35.' },
  { name: 'Hạn mức Vay lớn hơn BL khác', limit: [50, 20], loans: [[8]], bls: [['BLTHHD', 5]], how: 'Đã dùng 8 + 5 = 13 ⇒ Vay = 50 − 13 = 37. BL khác = 20 − 13 = 7.' },
  { name: 'Đã dùng hết hạn mức', limit: [100, 100], loans: [[60]], bls: [['BLTU', 40]], how: 'Đã dùng 60 + 40 = 100 ⇒ cả 2 nhóm = 100 − 100 = 0. Không tạo thêm được khoản nào; chưa vượt hạn mức.' },
  { name: 'Chỉ được cấp hạn mức Vay', limit: [30, 0], loans: [[10]], how: 'Vay = 30 − 10 = 20. BL khác không được cấp ⇒ còn 0, không phát hành được.' },
  { name: 'BLTT và LC tính vào nhóm Vay', limit: [30, 30], loans: [[5]], bls: [['LC', 6], ['BLTT', 4], ['BLDT', 5]], how: 'Đã dùng nhóm Vay = 5 + LC 6 + BLTT 4 = 15; BL khác 5; tổng 20 ⇒ cả 2 nhóm còn 30 − 20 = 10.' },
  { name: 'Trả gốc thì trả lại hạn mức', limit: [50, 50], loans: [[20, 8], [10, 10]], how: 'Khế ước 20 đã trả 8 ⇒ dư nợ 12; khế ước 10 đã trả hết ⇒ 0. Cả 2 nhóm còn 50 − 12 = 38.' },
  { name: 'Bảo lãnh quá hạn và đã tất toán', limit: [20, 20], bls: [['BLDT', 6, 'quá hạn'], ['BLBH', 4, 'đã tất toán']], how: 'Bảo lãnh 6 quá hạn chưa tất toán vẫn tính; bảo lãnh 4 đã tất toán không tính. Cả 2 nhóm còn 20 − 6 = 14.' },
  { name: 'Đủ hạn mức nhưng thiếu tài sản', limit: [100, 100], ratio: 50, loans: [[20]], assets: [['Bất động sản', 15, 100]], how: 'Theo hạn mức: cả 2 nhóm còn 100 − 20 = 80. TSBĐ cần có = 20 × 50% = 10; đang có 15 ⇒ (15 − 10) ÷ 50% = 10. Được dùng 10.' },
  { name: 'Tài sản Dự kiến tính cho cả 2 nhóm', limit: [50, 50], ratio: 50, loans: [[10]], assets: [['Bất động sản', 10, 100], ['Xe ô tô', 8, 50, 'Dự kiến']], how: 'Theo hạn mức còn 40. TSBĐ cần có 5. Cả 2 nhóm = (10 + 4 dự kiến − 5) ÷ 50% = 18.' },
  { name: 'Tỷ lệ TSBĐ mỗi loại khác nhau', limit: [60, 40], ratio: { v: 40, dt: 10, tu: 100, th: 10, bh: 10, kh: 10 }, loans: [[10]], bls: [['BLDT', 5]], assets: [['Bất động sản', 10, 100]], how: 'Theo hạn mức: Vay 45, BL khác 25. TSBĐ cần có = 10 × 40% + 5 × 10% = 4.5. Vay = 5.5 ÷ 40% = 13.75. BL khác chia tỷ lệ cao nhất 100% = 5.5.' },
  { name: 'Tài sản không đủ cho dư nợ', limit: [100, 100], ratio: 50, loans: [[20]], assets: [['Bất động sản', 8, 100]], how: 'TSBĐ cần có 10, đang có 8 ⇒ thiếu 2, còn theo TSBĐ = 0. Không vay thêm được dù theo hạn mức còn 80.' },
  { name: 'Hạn mức sắp hết hạn', limit: [40, 40], term: [-345, 20], loans: [[10]], how: 'Còn 20 ngày (≤ 30 ngày) ⇒ Sắp hết hạn, vẫn dùng được: cả 2 nhóm còn 40 − 10 = 30.' },
  { name: 'Đã hết hạn, chưa cấp lại', limit: [40, 40], term: [-380, -15], ratio: 50, loans: [[10]], assets: [['Bất động sản', 6, 100]], how: 'Hết hạn ⇒ còn 0, không tạo khoản mới. Dư nợ 10 vẫn theo dõi; TSBĐ cần có vẫn theo tỷ lệ của hợp đồng hết hạn gần nhất = 10 × 50% = 5.' },
  { name: 'Đã cấp lại hợp đồng mới', limit: [80, 80], term: [-30, 335], old: { limit: [60, 60], term: [-396, -31] }, loans: [[15]], how: 'Dư nợ 15 tính vào hợp đồng mới: cả 2 nhóm còn 80 − 15 = 65. Hợp đồng cũ hiện "—".' },
  { name: 'Chưa nhập ngày hiệu lực', limit: [20, 20], term: null, loans: [[5]], how: 'Thiếu ngày ⇒ coi như chưa hiệu lực: còn 0, không tạo khoản mới, dư nợ 5 vẫn theo dõi. Nhập đủ 2 ngày thì cả 2 nhóm còn 20 − 5 = 15.' },
  { name: 'Bảng tính Kế toán: MB', bank: 'b-mb', limit: [40, 60], ratio: { v: 70, tt: 10, lc: 10, dt: 10, tu: 10, th: 10, bh: 5, kh: 10 }, loans: [[5]], bls: [['BLDT', 2], ['BLTHHD', 1], ['BLTU', 3], ['BLBH', 5]], assets: [['Bất động sản', 20, 100]], how: 'Đã dùng 5 + 11 = 16. Theo hạn mức: Vay 40 − 16 = 24, BL khác 60 − 16 = 44. TSBĐ cần có 4.35, còn 15.65 ⇒ Vay 15.65 ÷ 70% = 22.36. Được dùng: Vay 22.36; BLTT, LC 24; BL khác 44.' },
  { name: 'Bảng tính Kế toán: VCB', bank: 'b-vcb', limit: [100, 100], ratio: 50, loans: [[30]], bls: [['BLDT', 10], ['BLTHHD', 10], ['BLBH', 20]], assets: [['Bất động sản', 50, 100]], how: 'Đã dùng 30 + 40 = 70. Theo hạn mức: cả 2 nhóm còn 100 − 70 = 30. TSBĐ cần có 35, còn 15 ⇒ 15 ÷ 50% = 30. Được dùng 30 ở mọi loại.' },
  { name: 'Hạn mức BL khác đã dùng hết', limit: [500, 100], loans: [[100]], bls: [['BLTHHD', 100]], how: 'Đã dùng 100 + 100 = 200. Vay = 500 − 200 = 300. BL khác = 100 − 200 < 0 ⇒ 0, không phát hành thêm được; không phải vượt hạn mức (100 ≤ 100, tổng 200 ≤ 500).' },
  { name: 'Đã dùng vượt hạn mức', limit: [40, 60], loans: [[35]], bls: [['BLTU', 30]], how: 'Từng nhóm chưa vượt (35 ≤ 40; 30 ≤ 60) nhưng tổng 65 > hạn mức lớn hơn 60 ⇒ vượt 5. Cả 2 nhóm còn 0, màn báo vượt hạn mức.' },
];

const TY = 1e9;
export interface CaseData {
  entities: Entity[];
  lines: CreditLine[];
  loans: Loan[];
  guarantees: Guarantee[];
  assets: Asset[];
}
export const buildLoanCases = (today: string): CaseData => {
  const day = (n: number) => {
    const [y, m, d] = today.split('-').map(Number);
    return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
  };
  const history = (action: string) => [{ at: `${today}T02:00:00.000Z`, by: 'Hệ thống (trường hợp mẫu)', action, detail: '' }];
  const BANK_IDS = ['b-vcb', 'b-vtb', 'b-mb', 'b-msb', 'b-bidv'];
  const out: CaseData = { entities: [], lines: [], loans: [], guarantees: [], assets: [] };
  LOAN_CASES.forEach((c, i) => {
    const no = String(i + 1).padStart(2, '0');
    const entityId = `${ID}${no}`;
    const bankId = c.bank || BANK_IDS[i % BANK_IDS.length];
    const r: Ratio = typeof c.ratio === 'object' ? c.ratio : { v: c.ratio || 0 };
    const ratioOf = { BLDT: r.dt ?? r.v, BLTU: r.tu ?? r.v, BLTHHD: r.th ?? r.v, BLBH: r.bh ?? r.v, KHAC: r.kh ?? r.v, BLTT: r.tt ?? r.v, LC: r.lc ?? r.v };
    const line = (id: string, number: string, limit: [number, number], term: [number, number] | null, note: string): CreditLine => ({
      id,
      bankId,
      entityId,
      branch: 'CN mẫu',
      number,
      from: term ? day(term[0]) : '',
      to: term ? day(term[1]) : '',
      limitLoan: limit[0] * TY,
      limitBl: limit[1] * TY,
      ratioLoan: r.v,
      ratioBltt: ratioOf.BLTT,
      ratioLc: ratioOf.LC,
      ratioBltu: ratioOf.BLTU,
      ratioBldt: ratioOf.BLDT,
      ratioBlthhd: ratioOf.BLTHHD,
      ratioBlbh: ratioOf.BLBH,
      ratioBlOther: ratioOf.KHAC,
      note,
      files: [],
      history: history('Thêm hạn mức'),
    });
    out.entities.push({ id: entityId, code: `MAU${no}`, name: `Trường hợp mẫu ${no}` });
    out.lines.push(line(`cl-mau-${no}`, `TH${no} · ${c.name}`, c.limit, c.term === undefined ? [-90, 275] : c.term, c.how));
    if (c.old) out.lines.push(line(`cl-mau-${no}-cu`, `TH${no} · Hợp đồng cũ`, c.old.limit, c.old.term, 'Hợp đồng cũ, đã cấp lại.'));
    (c.loans || []).forEach(([amount, paid], k) =>
      out.loans.push({
        id: `ln-mau-${no}-${k + 1}`,
        bankId,
        entityId,
        purpose: `Trường hợp mẫu ${no}`,
        amount: amount * TY,
        rate: 8,
        disburseDate: day(-60),
        dueDate: day(115),
        number: `TH${no}-KU${k + 1}`,
        note: '',
        files: [],
        repayments: paid ? [{ id: `ln-mau-${no}-${k + 1}-p1`, date: day(-10), amount: paid * TY, note: '', by: 'Hệ thống (trường hợp mẫu)', at: `${day(-10)}T02:00:00.000Z` }] : [],
        history: history('Thêm khế ước'),
      }),
    );
    (c.bls || []).forEach(([kind, amount, state], k) =>
      out.guarantees.push({
        id: `bl-mau-${no}-${k + 1}`,
        bankId,
        entityId,
        kind,
        otherName: '',
        projectCode: '',
        projectName: `Trường hợp mẫu ${no}`,
        purpose: `Trường hợp mẫu ${no}`,
        number: `TH${no}-BL${k + 1}`,
        from: day(-60),
        to: state === 'quá hạn' ? day(-5) : day(120),
        amount: amount * TY,
        ratio: ratioOf[kind],
        note: '',
        files: [],
        settledAt: state === 'đã tất toán' ? day(-5) : undefined,
        settleNote: state === 'đã tất toán' ? 'Ngân hàng trả thư bảo lãnh' : undefined,
        history: history('Phát hành bảo lãnh'),
      }),
    );
    (c.assets || []).forEach(([name, value, ratio, status = 'Đang thế chấp'], k) =>
      out.assets.push({
        id: `as-mau-${no}-${k + 1}`,
        name: `TH${no} · ${name}`,
        owner: `MAU${no}`,
        type: name === 'Xe ô tô' ? 'Phương tiện' : 'Bất động sản',
        valuationDate: day(-90),
        receivedDate: status === 'Dự kiến' ? '' : day(-90),
        maturityDate: '',
        rate: 0,
        purpose: 'Tài sản bảo đảm',
        files: [],
        value: value * TY,
        ratio,
        bankId,
        branch: 'CN mẫu',
        allocations: [{ id: `as-mau-${no}-${k + 1}-a1`, entityId, mode: 'pct', pct: 100, amount: 0 }],
        status,
        history: history('Thêm tài sản'),
      }),
    );
  });
  return out;
};
