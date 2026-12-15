import React, { useEffect, useState } from 'react';
import { Sidebar } from './Sidebar';
import { Header } from './Header';
import type { LoginUser } from './LoginPage';
import { useIsMobile } from './erp/Mobile';

interface LayoutProps {
  children: React.ReactNode;
  activeItem?: string;
  onSelect?: (item: string) => void;
  user?: LoginUser;
  onLogout?: () => void;
}

export const Layout: React.FC<LayoutProps> = ({ children, activeItem, onSelect, user, onLogout }) => {
  const mobile = useIsMobile();
  const [isSidebarOpen, setIsSidebarOpen] = useState(true);
  // Mobile (< 768px): menu là ngăn kéo đè lên nội dung, mặc định đóng; chọn 1 màn ⇒ tự đóng.
  const [drawer, setDrawer] = useState(false);
  useEffect(() => setDrawer(false), [mobile, activeItem]);
  const pick = (item: string) => {
    onSelect?.(item);
    if (mobile) setDrawer(false);
  };

  return (
    <div className="flex h-[100dvh] bg-[#f4f7f9] overflow-hidden">
      {/* Sidebar */}
      {mobile ? (
        <>
          {drawer && <div className="fixed inset-0 z-40 bg-slate-900/50" onClick={() => setDrawer(false)} data-testid="m-drawer-backdrop" />}
          <div
            className={`fixed inset-y-0 left-0 z-50 w-64 max-w-[85vw] transition-transform duration-300 ease-in-out ${drawer ? 'translate-x-0' : '-translate-x-full'}`}
            data-testid="m-drawer"
          >
            <Sidebar activeItem={activeItem} onSelect={pick} />
          </div>
        </>
      ) : (
        <div className={`${isSidebarOpen ? 'w-64' : 'w-0'} transition-all duration-300 ease-in-out overflow-hidden no-scrollbar-x shrink-0`}>
          <Sidebar activeItem={activeItem} onSelect={onSelect} />
        </div>
      )}
      
      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0 overflow-hidden">
        <Header onToggleSidebar={() => (mobile ? setDrawer((d) => !d) : setIsSidebarOpen(!isSidebarOpen))} user={user} onLogout={onLogout} screen={activeItem} />
        <main className="flex-1 overflow-y-auto overflow-x-hidden no-scrollbar-x bg-[#f4f6f8] relative">
          {/* Decorative ambient glowing blobs to enhance backdrop-blur glassmorphism */}
          <div className="absolute top-10 left-10 w-96 h-96 rounded-full bg-[#3197E5]/10 blur-[100px] pointer-events-none" />
          <div className="absolute top-[30%] right-20 w-[450px] h-[450px] rounded-full bg-[#f59e0b]/10 blur-[120px] pointer-events-none" />
          <div className="absolute bottom-10 left-[20%] w-[500px] h-[500px] rounded-full bg-[#9b51e0]/10 blur-[130px] pointer-events-none" />
          <div className="absolute top-[65%] right-10 w-[350px] h-[350px] rounded-full bg-[#27ae60]/10 blur-[90px] pointer-events-none" />
          
          <div className="relative z-10">
            {children}
          </div>
        </main>
      </div>
    </div>
  );
};
