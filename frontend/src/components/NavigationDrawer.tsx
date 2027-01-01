import React, { useEffect, useState } from 'react';
import {
  X,
  LayoutDashboard,
  Server,
  Boxes,
  Wrench,
  Truck,
  FileText,
  ChevronDown,
  ChevronUp,
  Layers,
  ShoppingBag,
  Shield,
  UserCog,
  FolderOpen,
  Code2,
  Lock,
} from 'lucide-react';
import { PlantId, UserRole } from '../types/inventory.ts';
import { canAccessTab } from '../utils/rbac.ts';
import fcclLogo from '../Assets/FCCL logo.png';

interface NavigationDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  activeTab: string;
  onSelectTab: (tabId: string) => void;
  selectedPlant: PlantId | 'all';
  totalDevicesCount: number;
  onlineDevicesCount: number;
  offlineDevicesCount: number;
  currentRole?: UserRole;
  endpointPermissions?: Record<string, boolean>;
  onOpenAddEmployee?: () => void;
  onOpenItemCategory?: () => void;
}

interface NavItem {
  id: string;
  name: string;
  icon: React.ComponentType<{ className?: string }>;
}

export const NavigationDrawer: React.FC<NavigationDrawerProps> = ({
  isOpen,
  onClose,
  activeTab,
  onSelectTab,
  currentRole = 'Admin',
  endpointPermissions,
  onOpenAddEmployee,
  onOpenItemCategory,
}) => {
  const [isHovered, setIsHovered] = useState(false);
  const [isPinned, setIsPinned] = useState(false);
  const [isFoldersOpen, setIsFoldersOpen] = useState(true);

  const isExpanded = isHovered || isPinned;

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    if (isOpen) window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  const mainItems: NavItem[] = [
    { id: 'overview', name: 'Dashboard', icon: LayoutDashboard },
    { id: 'assets', name: 'Devices', icon: Server },
    { id: 'stock', name: 'Parts & Spares', icon: Boxes },
    { id: 'procurement', name: 'Procurement', icon: ShoppingBag },
  ];

  const folderItems: NavItem[] = [
    { id: 'racks', name: 'Server Racks', icon: Layers },
    { id: 'workorders', name: 'Work Orders', icon: Wrench },
    { id: 'suppliers', name: 'Suppliers', icon: Truck },
  ];

  const settingsItems: NavItem[] = [
    { id: 'audit', name: 'Audit Log', icon: FileText },
    { id: 'users', name: 'User Access', icon: Shield },
    { id: 'profile', name: 'Profile & PIN', icon: UserCog },
  ];

  const renderNavItem = (item: NavItem, expanded: boolean, closeOnClick = false) => {
    const Icon = item.icon;
    const isActive = activeTab === item.id;
    const allowed = canAccessTab(currentRole, item.id, endpointPermissions);

    return (
      <button
        key={item.id}
        type="button"
        onClick={() => {
          if (allowed) {
            onSelectTab(item.id);
            if (closeOnClick) onClose();
          }
        }}
        disabled={!allowed}
        title={!expanded ? `${item.name}${!allowed ? ' (Restricted)' : ''}` : undefined}
        className={`group relative w-full flex items-center rounded-xl transition-all duration-200 ${
          expanded ? 'gap-3.5 px-3 py-2.5 justify-start' : 'justify-center py-2.5 px-2'
        } ${
          !allowed
            ? 'opacity-30 cursor-not-allowed text-white/40'
            : isActive
            ? 'bg-white/[0.08] text-emerald-400 shadow-[inset_0_1px_0_rgba(255,255,255,0.06)] cursor-pointer'
            : 'text-white/65 hover:text-white hover:bg-white/[0.05] cursor-pointer'
        }`}
      >
        <Icon
          className={`w-[18px] h-[18px] shrink-0 transition-transform duration-200 ${
            isActive
              ? 'text-emerald-400 drop-shadow-[0_0_8px_rgba(52,211,153,0.55)] scale-105'
              : 'text-white/60 group-hover:text-white'
          }`}
        />

        <span
          className={`text-[13px] font-medium whitespace-nowrap overflow-hidden transition-all duration-300 flex items-center gap-2 ${
            expanded ? 'opacity-100 max-w-[170px]' : 'opacity-0 max-w-0'
          } ${isActive ? 'text-emerald-400 font-semibold' : ''}`}
        >
          <span>{item.name}</span>
          {!allowed && <Lock className="w-3 h-3 text-amber-400/70 shrink-0" />}
        </span>
      </button>
    );
  };

  return (
    <>
      {/* Desktop: Floating Glass Icon Rail -> Expands smoothly on hover */}
      <aside
        aria-label="Side Navigation"
        onMouseEnter={() => setIsHovered(true)}
        onMouseLeave={() => setIsHovered(false)}
        className={`hidden md:flex fixed top-[76px] left-3 bottom-3 z-40 flex-col rounded-2xl border border-white/10 bg-gradient-to-b from-[#072a1d]/95 via-[#071e16]/95 to-[#05140f]/95 backdrop-blur-xl text-white shadow-[0_20px_50px_rgba(0,0,0,0.45)] transition-[width] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${
          isExpanded ? 'w-[252px]' : 'w-[68px]'
        }`}
      >
        {/* Edge Pin Toggle (<> button like reference) */}
        <button
          type="button"
          onClick={() => setIsPinned((p) => !p)}
          title={isPinned ? 'Unpin sidebar' : 'Pin sidebar open'}
          aria-label={isPinned ? 'Unpin sidebar' : 'Pin sidebar open'}
          className={`absolute -right-3 top-[52px] z-50 w-6 h-6 rounded-md border flex items-center justify-center shadow-lg transition-all cursor-pointer ${
            isPinned
              ? 'bg-emerald-600 border-emerald-400/50 text-white'
              : 'bg-[#0b261b] hover:bg-[#113829] border-white/15 text-white/75 hover:text-white'
          }`}
        >
          <Code2 className="w-3.5 h-3.5" />
        </button>

        {/* Brand Header */}
        <div className="px-3.5 py-3.5 border-b border-white/10 flex items-center gap-3 shrink-0 overflow-hidden">
          <div className="w-9 h-9 rounded-xl bg-white/10 p-1.5 shrink-0 flex items-center justify-center">
            <img src={fcclLogo} alt="FCCL" className="h-full w-full object-contain" />
          </div>
          <span
            className={`text-sm font-bold tracking-tight text-white whitespace-nowrap transition-all duration-300 ${
              isExpanded ? 'opacity-100 translate-x-0' : 'opacity-0 -translate-x-2 pointer-events-none'
            }`}
          >
            FCCL<sup className="text-[9px] font-normal text-white/60 ml-0.5">®</sup>
          </span>
        </div>

        {/* Scrollable Body (scrollbars completely hidden) */}
        <div className="flex-1 overflow-y-auto overflow-x-hidden px-2.5 py-4 space-y-5 no-scrollbar">
          {/* MAIN */}
          <div>
            <div className={`px-2 mb-2 text-[10px] font-semibold uppercase tracking-[0.14em] text-white/40 whitespace-nowrap ${
              isExpanded ? 'text-left' : 'text-center'
            }`}>
              MAIN
            </div>
            <div className="space-y-1">
              {mainItems.map((item) => renderNavItem(item, isExpanded))}
            </div>

            {/* Collapsible Operations Sub-tree (like "Folders" in reference) */}
            <div className="mt-1">
              <button
                type="button"
                onClick={() => isExpanded && setIsFoldersOpen((v) => !v)}
                title={!isExpanded ? 'Operations' : undefined}
                className={`w-full flex items-center rounded-xl transition-all duration-200 text-white/65 hover:text-white hover:bg-white/[0.05] cursor-pointer ${
                  isExpanded ? 'justify-between px-3 py-2.5' : 'justify-center py-2.5 px-2'
                }`}
              >
                <div className="flex items-center gap-3.5">
                  <FolderOpen className="w-[18px] h-[18px] shrink-0 text-white/60" />
                  <span
                    className={`text-[13px] font-medium whitespace-nowrap overflow-hidden transition-all duration-300 ${
                      isExpanded ? 'opacity-100 max-w-[140px]' : 'opacity-0 max-w-0'
                    }`}
                  >
                    Operations
                  </span>
                </div>
                {isExpanded && (
                  isFoldersOpen
                    ? <ChevronUp className="w-3.5 h-3.5 text-white/50 shrink-0" />
                    : <ChevronDown className="w-3.5 h-3.5 text-white/50 shrink-0" />
                )}
              </button>

              {/* Expanded nested tree with vertical guide line */}
              {isExpanded && isFoldersOpen && (
                <div className="ml-[21px] mt-1 pl-4 border-l border-white/15 space-y-1">
                  {folderItems.map((sub) => {
                    const isActive = activeTab === sub.id;
                    const allowed = canAccessTab(currentRole, sub.id, endpointPermissions);
                    return (
                      <button
                        key={sub.id}
                        type="button"
                        disabled={!allowed}
                        onClick={() => allowed && onSelectTab(sub.id)}
                        className={`w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg text-[12.5px] transition-colors ${
                          !allowed
                            ? 'opacity-30 cursor-not-allowed text-white/40'
                            : isActive
                            ? 'text-emerald-400 font-semibold bg-white/[0.06] cursor-pointer'
                            : 'text-white/65 hover:text-white hover:bg-white/[0.04] cursor-pointer'
                        }`}
                      >
                        <span>{sub.name}</span>
                        {!allowed && <Lock className="w-3 h-3 text-amber-400/70" />}
                      </button>
                    );
                  })}
                </div>
              )}

              {/* Collapsed icons for Operations items */}
              {!isExpanded && (
                <div className="mt-1 space-y-1">
                  {folderItems.map((sub) => renderNavItem(sub, false))}
                </div>
              )}
            </div>
          </div>

          {/* SETTINGS / ADMIN */}
          <div>
            <div className={`px-2 mb-2 text-[10px] font-semibold uppercase tracking-[0.14em] text-white/40 whitespace-nowrap ${
              isExpanded ? 'text-left' : 'text-center'
            }`}>
              {isExpanded ? 'SETTINGS' : 'SET'}
            </div>
            <div className="space-y-1">
              {settingsItems.map((item) => renderNavItem(item, isExpanded))}
            </div>
          </div>

          {/* Subtle Quick Add Links when expanded */}
          {isExpanded && (onOpenItemCategory || onOpenAddEmployee) && (
            <div className="pt-2 border-t border-white/10 space-y-1">
              {onOpenItemCategory && (
                <button
                  type="button"
                  onClick={onOpenItemCategory}
                  className="w-full text-left px-3 py-1.5 rounded-lg text-[12px] text-emerald-300/80 hover:text-emerald-300 hover:bg-white/[0.05] transition cursor-pointer"
                >
                  + New Item Category
                </button>
              )}
              {onOpenAddEmployee && (
                <button
                  type="button"
                  onClick={onOpenAddEmployee}
                  className="w-full text-left px-3 py-1.5 rounded-lg text-[12px] text-emerald-300/80 hover:text-emerald-300 hover:bg-white/[0.05] transition cursor-pointer"
                >
                  + New Employee
                </button>
              )}
            </div>
          )}
        </div>
      </aside>

      {/* Mobile Slide-out Drawer */}
      {isOpen && (
        <div className="fixed inset-0 z-50 overflow-hidden md:hidden">
          <div
            className="fixed inset-0 bg-slate-950/60 backdrop-blur-sm transition-opacity"
            onClick={onClose}
            aria-hidden="true"
          />
          <aside
            className="fixed inset-y-0 left-0 max-w-full flex"
            role="dialog"
            aria-modal="true"
            aria-label="Mobile Navigation Menu"
          >
            <div className="w-72 bg-gradient-to-b from-[#072a1d] via-[#071e16] to-[#05140f] border-r border-white/10 text-white flex flex-col shadow-2xl">
              <div className="p-4 border-b border-white/10 flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <div className="h-9 w-9 rounded-xl bg-white/10 p-1.5 shrink-0">
                    <img src={fcclLogo} alt="FCCL" className="h-full w-full object-contain" />
                  </div>
                  <div>
                    <h2 className="text-sm font-bold text-white tracking-tight">FCCL Inventory</h2>
                    <p className="text-[11px] text-white/50 font-mono">{currentRole}</p>
                  </div>
                </div>
                <button
                  onClick={onClose}
                  className="p-1.5 rounded-lg text-white/60 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
                  aria-label="Close menu"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="flex-1 overflow-y-auto p-3.5 space-y-5 no-scrollbar">
                <div>
                  <div className="px-2 mb-2 text-[10px] font-semibold uppercase tracking-[0.14em] text-white/40">
                    MAIN
                  </div>
                  <div className="space-y-1">
                    {mainItems.map((item) => renderNavItem(item, true, true))}
                    {folderItems.map((item) => renderNavItem(item, true, true))}
                  </div>
                </div>
                <div>
                  <div className="px-2 mb-2 text-[10px] font-semibold uppercase tracking-[0.14em] text-white/40">
                    SETTINGS
                  </div>
                  <div className="space-y-1">
                    {settingsItems.map((item) => renderNavItem(item, true, true))}
                  </div>
                </div>
              </div>
            </div>
          </aside>
        </div>
      )}
    </>
  );
};
