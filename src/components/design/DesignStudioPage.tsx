/** Hệ thống › Bảng màu & Design system. */
import React, { useCallback, useEffect, useState } from 'react';
import { Layers, SlidersHorizontal, Palette as PaletteIcon, ShieldCheck, SwatchBook } from 'lucide-react';
import { LIBRARY, PERMS, ROLES, type Role } from '../../design/studioData';
import { can, studio, useStudio } from '../../design/studioStore';
import { Btn, erp, ErpPage, ErpTitleBar, FolderTabs, Panel } from '../erp/Erp';
import { DesignTokens } from './DesignTokens';
import { draftOf, PaletteComposer, type Draft } from './PaletteComposer';
import { PaletteLibrary } from './PaletteLibrary';
import { TypeCustomizer } from './TypeCustomizer';
import { VisionFilters } from './studioUi';

type Tab = 'library' | 'compose' | 'types' | 'tokens' | 'perm';
const TABS: { key: Tab; label: string; icon: React.ElementType }[] = [
  { key: 'library', label: 'Thư viện', icon: SwatchBook },
  { key: 'compose', label: 'Phối màu', icon: PaletteIcon },
  { key: 'types', label: 'Theo loại', icon: SlidersHorizontal },
  { key: 'tokens', label: 'Design system', icon: Layers },
  // @an-giao-dien CHỈ-PROTOTYPE: tab Phân quyền của Bảng màu & Design system — hệ thống thật cấp quyền ở Quản trị › Vai trò.
  { key: 'perm', label: 'Phân quyền', icon: ShieldCheck },
];

const PermTab: React.FC = () => {
  const s = useStudio();
  return (
    <Panel title="Ma trận quyền" noPad footer="Kiểm theo key quyền, không theo tên vai trò. Thiếu quyền Xem màn thì các quyền còn lại không có hiệu lực.">
      <div className="overflow-x-auto">
        <table className={erp.table}>
          <thead><tr><th className={erp.th}>Thao tác</th><th className={erp.th}>Key</th>{ROLES.map((r) => <th key={r} className={`${erp.th} text-center`}>{r}</th>)}</tr></thead>
          <tbody>
            {PERMS.map((p) => (
              <tr key={p.key} className={erp.tr}>
                <td className={erp.td}>{p.label}</td>
                <td className={`${erp.td} text-slate-600`}>{p.key}</td>
                {ROLES.map((r) => (
                  <td key={r} className={`${erp.td} text-center`}>
                    <input type="checkbox" checked={s.grants[r].includes(p.key)} onChange={() => studio.toggleGrant(r, p.key)} aria-label={`${p.label} — ${r}`} />
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Panel>
  );
};

export const DesignStudioPage: React.FC = () => {
  const s = useStudio();
  const [tab, setTab] = useState<Tab>('library');
  const [draft, setDraft] = useState<Draft>(() => draftOf(LIBRARY.find((p) => p.id === 'f-thuchi')!));
  const [toast, setToast] = useState('');
  const say = useCallback((m: string) => setToast(m), []);
  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(''), 3500);
    return () => clearTimeout(t);
  }, [toast]);
  const view = can(s, 'Pages.DesignStudio');
  return (
    <ErpPage>
      <VisionFilters />
      <ErpTitleBar
        crumbs={['Hệ thống', 'Bảng màu & Design system']}
        title="Bảng màu & Design system"
        actions={
          <>
            <label className="inline-flex items-center gap-1.5 text-[12px] text-slate-600">
              Xem với tư cách
              <select value={s.role} onChange={(e) => studio.setRole(e.target.value as Role)} className={erp.input}>{ROLES.map((r) => <option key={r}>{r}</option>)}</select>
            </label>
            <Btn onClick={() => window.confirm('Xoá mọi bảng màu tự tạo, token và loại đã chỉnh, lịch sử phát hành trên máy này?') && studio.reset()}>Đặt lại dữ liệu mẫu</Btn>
          </>
        }
      />
      <FolderTabs tabs={TABS} value={tab} onChange={setTab} />
      {tab === 'perm' ? (
        <PermTab />
      ) : !view ? (
        <div className="bg-white border border-slate-300 rounded-[4px] py-10 text-center text-slate-500">Vai trò {s.role} chưa có quyền xem màn này.</div>
      ) : tab === 'library' ? (
        <PaletteLibrary say={say} onOpen={(p) => (setDraft(draftOf(p)), setTab('compose'))} />
      ) : tab === 'compose' ? (
        <PaletteComposer draft={draft} onDraft={setDraft} say={say} />
      ) : tab === 'types' ? (
        <TypeCustomizer say={say} onPublish={() => setTab('tokens')} />
      ) : (
        <DesignTokens say={say} />
      )}
      <div role="status" aria-live="polite" className="fixed bottom-5 left-1/2 -translate-x-1/2 z-[60]">
        {toast && <div className="px-4 py-2 rounded-[4px] bg-slate-900 text-white text-[12.5px] shadow-lg">{toast}</div>}
      </div>
    </ErpPage>
  );
};
