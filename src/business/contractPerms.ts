/**
 * Quản lý hợp đồng — phân quyền theo thao tác (22/12/2026, D-2).
 *  Vai trò dưới đây chỉ là ma trận cấp MẶC ĐỊNH; nút / dữ liệu luôn kiểm theo quyền, không kiểm theo tên vai trò.
 */
import type { BizProject } from './BusinessProjectContext';
import type { ContractRow } from './contractStore';

export type CtPerm = 'view' | 'viewAll' | 'editProject' | 'editExt' | 'deleteExt' | 'milestone' | 'liquidate' | 'export';
export const CT_PERMS: Record<CtPerm, { code: string; label: string }> = {
  view: { code: 'ContractManagement.View', label: 'Xem hợp đồng trong phạm vi' },
  viewAll: { code: 'ContractManagement.ViewAll', label: 'Xem mọi hợp đồng' },
  /** Riêng màn này; sửa từ Danh sách dự án dùng BusinessProject.Contract, cấp cả AM (D-18). */
  editProject: { code: 'ContractManagement.ProjectEdit', label: 'Sửa hợp đồng dự án' },
  editExt: { code: 'ContractManagement.ExternalEdit', label: 'Thêm / sửa hợp đồng ngoài dự án' },
  deleteExt: { code: 'ContractManagement.ExternalDelete', label: 'Xoá hợp đồng ngoài dự án' },
  /** Chỉ hợp đồng ngoài dự án; hợp đồng dự án nhập ở PAKD (D-26, D-29). */
  milestone: { code: 'ContractManagement.Milestone', label: 'Cập nhật mốc hợp đồng ngoài dự án' },
  liquidate: { code: 'ContractManagement.Liquidate', label: 'Thanh lý / huỷ thanh lý' },
  export: { code: 'ContractManagement.Export', label: 'Xuất Excel' },
};
export type CtRole = 'Kế toán' | 'Admin' | 'CFO' | 'BOD' | 'GĐK' | 'SM' | 'AM';
const ALL = Object.keys(CT_PERMS) as CtPerm[];
export const DEFAULT_CT_PERMS: Record<CtRole, CtPerm[]> = {
  'Kế toán': ALL,
  Admin: ALL,
  CFO: ['view', 'viewAll', 'export'],
  BOD: ['view', 'viewAll', 'export'],
  GĐK: ['view', 'editProject', 'export'],
  SM: ['view', 'editProject', 'export'],
  AM: ['view', 'export'],
};
/** Người dùng đang xem (prototype chọn trên màn): scope = khối (GĐK) hoặc tên người (SM / AM). */
export interface CtViewer {
  role: CtRole;
  scope: string;
}
export const viewerKey = (v: CtViewer) => `${v.role}|${v.scope}`;
export const viewerLabel = (v: CtViewer) => (v.scope ? `${v.role} · ${v.scope}` : v.role);
export const ctCan = (v: CtViewer, p: CtPerm) => DEFAULT_CT_PERMS[v.role].includes(p);
/** Phạm vi xem: ViewAll ⇒ tất cả; GĐK ⇒ khối mình (gồm HĐ ngoài dự án của khối); SM / AM ⇒ dự án mình phụ trách. */
export const inScope = (v: CtViewer, c: ContractRow) => {
  if (!ctCan(v, 'view')) return false;
  if (ctCan(v, 'viewAll')) return true;
  if (v.role === 'GĐK') return c.p.division === v.scope;
  if (c.ext) return false;
  return v.role === 'SM' ? c.p.salesDirector === v.scope : c.p.am.includes(v.scope);
};
/** Danh sách "Xem với tư cách" dựng từ dữ liệu dự án. */
export const viewersOf = (projects: BizProject[]): CtViewer[] => {
  const uniq = (xs: string[]) => [...new Set(xs.filter(Boolean))].sort();
  return [
    ...(['Kế toán', 'Admin', 'CFO', 'BOD'] as CtRole[]).map((role) => ({ role, scope: '' })),
    ...uniq(projects.map((p) => p.division)).map((scope) => ({ role: 'GĐK' as CtRole, scope })),
    ...uniq(projects.map((p) => p.salesDirector)).slice(0, 3).map((scope) => ({ role: 'SM' as CtRole, scope })),
    ...uniq(projects.flatMap((p) => p.am)).slice(0, 3).map((scope) => ({ role: 'AM' as CtRole, scope })),
  ];
};
