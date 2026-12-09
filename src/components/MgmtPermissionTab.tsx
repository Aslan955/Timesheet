/**
 * MgmtPermissionTab — tab "Phân quyền" của màn CP quản lý phân bổ từ tập đoàn.
 *
 * Giả lập nhóm quyền "CP quản lý phân bổ" ở màn Phân quyền (Quản trị › Vai trò): ma trận Vai trò × Quyền, tick là có hiệu lực ngay
 * trên các tab khác. Cột "Permission" là key đề xuất cho dev (PermissionNames.cs → imisAuthorizationProvider → imis.xml / imis-vi.xml
 * → imisNavigationProvider → [AbpAuthorize] ở service).
 */
import React from 'react';
import { Info, RotateCcw, ShieldCheck } from 'lucide-react';
import { DEFAULT_MGMT_PERMS, GDK_DIVISION, MGMT_PERMS, MGMT_ROLES, MgmtPerm, MgmtRole, resetPerms, setPerm, useMgmtAlloc } from '../business/mgmtAllocStore';
import { Btn, Panel, erp } from './erp/Erp';

/** Nhóm quyền để đọc ma trận dễ hơn. */
const GROUPS: { title: string; keys: MgmtPerm[] }[] = [
  { title: 'Xem', keys: ['view', 'viewAll', 'viewWorklog'] },
  { title: 'Định mức (CFO)', keys: ['editRate'] },
  { title: 'Chốt số', keys: ['lockMonth'] },
];

export const MgmtPermissionTab: React.FC<{ role: MgmtRole; flash: (msg: string, kind?: 'ok' | 'error') => void }> = ({ role, flash }) => {
  const st = useMgmtAlloc();
  const th = `${erp.th} whitespace-nowrap`;
  const td = erp.td;
  const changed = MGMT_ROLES.some((r) => [...st.perms[r]].sort().join() !== [...DEFAULT_MGMT_PERMS[r]].sort().join());

  return (
    <div className="space-y-3">
      <Panel
        title="Phân quyền — CP quản lý phân bổ từ tập đoàn"
        icon={ShieldCheck}
        noPad
        actions={
          <Btn
            icon={RotateCcw}
            disabled={!changed}
            onClick={() => (resetPerms(), flash('Đã khôi phục phân quyền mặc định.'))}
            data-testid="perm-reset"
          >
            Khôi phục mặc định
          </Btn>
        }
        footer={
          <>
            Tick / bỏ tick có hiệu lực ngay trên các tab (prototype không lưu khi tải lại trang). Vai trò đang thử: <b>{role}</b>. Hệ thống thật cấp ở
            Quản trị › Vai trò, nhóm quyền "CP quản lý phân bổ".
          </>
        }
      >
        <table className={erp.table} data-testid="perm-matrix">
          <thead>
            <tr>
              <th className={`${th} text-left border-t-0 border-l-0 w-[130px]`}>Nhóm</th>
              <th className={`${th} text-left border-t-0`}>Quyền</th>
              <th className={`${th} text-left border-t-0`}>Permission (đề xuất)</th>
              {MGMT_ROLES.map((r) => (
                <th key={r} className={`${th} text-center border-t-0 w-[96px] ${r === role ? 'bg-[#dbe8f7]' : ''}`}>
                  {r === 'GĐK' ? `GĐK (${GDK_DIVISION})` : r}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {GROUPS.map((g) =>
              g.keys.map((k, i) => {
                const perm = MGMT_PERMS.find((x) => x.key === k)!;
                return (
                  <tr key={k} className="hover:bg-[#f5f9fd]">
                    {i === 0 && (
                      <td rowSpan={g.keys.length} className={`${td} border-l-0 align-top font-semibold text-[#1e3a5f]`}>
                        {g.title}
                      </td>
                    )}
                    <td className={td}>
                      <div className="font-semibold text-slate-700">{perm.label}</div>
                      <div className="text-[11px] text-slate-500">{perm.desc}</div>
                    </td>
                    <td className={`${td} font-mono text-[11px] text-slate-600 whitespace-nowrap`}>{perm.code}</td>
                    {MGMT_ROLES.map((r) => (
                      <td key={r} className={`${td} text-center ${r === role ? 'bg-[#f0f6fd]' : ''}`}>
                        <input
                          type="checkbox"
                          checked={st.perms[r].includes(k)}
                          onChange={(e) => setPerm(r, k, e.target.checked)}
                          className="w-4 h-4 accent-[#1f5fa8] cursor-pointer"
                          data-testid={`perm-${r}-${k}`}
                        />
                      </td>
                    ))}
                  </tr>
                );
              }),
            )}
          </tbody>
        </table>
      </Panel>

      <Panel title="Quy tắc áp quyền" icon={Info}>
        <ul className="list-disc pl-5 space-y-1 text-[12px] text-slate-600">
          <li>
            Không có <b>Xem (khối phụ trách)</b> lẫn <b>Xem toàn công ty</b> ⇒ không thấy menu, vào thẳng link bị chặn.
          </li>
          <li>
            Chỉ có <b>Xem (khối phụ trách)</b> ⇒ bộ lọc Khối khoá về khối mình (Giám đốc khối = HOD của khối; prototype giả lập GĐK khối {GDK_DIVISION}); tổng MM / CP
            ở tab Định mức cũng chỉ tính khối đó; bảng đối soát MM toàn công ty bị ẩn.
          </li>
          <li>
            Số MM không nhập tay (chỉ phân bổ cho dự án kinh doanh; dự án nội bộ không phân bổ) — tính từ số giờ log — NV nội bộ đọc thẳng DB Jira, NV staffing lấy Quản lý staffing › Bảng chấm công. <b>Xem chi tiết giờ log</b> cho phép bấm ô MM xem giờ log từng nhân viên (kể cả NV khối khác log vào dự án của khối
            mình); thiếu quyền này vẫn xem được số MM / CP.
          </li>
          <li>Quyền thao tác (xem chi tiết giờ log, định mức, chốt số) không tự kèm quyền Xem — phải cấp Xem thì mới vào được màn.</li>
          <li>
            Thao tác vẫn chịu luật nghiệp vụ dù có quyền: chỉ chốt tháng đã kết thúc và đã có định mức. Mỗi lần chốt tạo 1 ver mới (v1, v2…) lưu số giờ (Jira + bảng chấm công staffing) +
            MM + định mức tại lúc chốt; chốt lại tháng đã có ver phải nhập lý do; ver cũ giữ nguyên để đối chiếu. Số áp dụng (CP tài chính, Báo cáo hiệu quả dự án) = ver
            mới nhất.
          </li>
          <li>
            CFO sửa định mức tháng đã chốt được, nhưng định mức mới chỉ áp dụng khi Kế toán chốt ver mới. Không còn thao tác mở chốt.
          </li>
          <li>Mọi thao tác ghi nhật ký (tab Định mức) kèm người thực hiện.</li>
        </ul>
      </Panel>
    </div>
  );
};
