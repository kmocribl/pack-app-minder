import type { MouseEvent, ReactNode } from 'react';
import { Navigate, Route, Routes, useHref, useLocation, useNavigate, type NavigateOptions } from 'react-router-dom';
import { RouterProvider, Toast, VerticalNavigation } from '@capra/core';
import { Book, Bullseye, Cog, HomeOutlined, Packs } from '@capra/icons';
import { ReportProvider } from './ReportProvider';
import { GroupProvider } from './GroupProvider';
import OverviewPage from './pages/OverviewPage';
import UpdatesPage from './pages/UpdatesPage';
import SettingsPage from './pages/SettingsPage';
import PackLocatorPage from './pages/PackLocatorPage';
import DocumentationPage from './pages/DocumentationPage';

declare module '@capra/core' {
  interface RouterConfig {
    routerOptions: NavigateOptions;
  }
}

function NavItem({ to, label, icon }: { to: string; label: string; icon: ReactNode }) {
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const href = useHref(to);
  const isActive = to === '/' ? pathname === '/' : pathname === to || pathname.startsWith(`${to}/`);
  return (
    <VerticalNavigation.Item
      label={label}
      icon={icon}
      href={href}
      isActive={isActive}
      onClick={(e: MouseEvent) => {
        if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
        e.preventDefault();
        navigate(to);
      }}
    />
  );
}

export default function App() {
  const navigate = useNavigate();

  return (
    <RouterProvider navigate={navigate} useHref={useHref}>
      <Toast.Provider />
      <ReportProvider>
        <GroupProvider>
        <div className="app-shell">
          <div className="app-nav">
            <VerticalNavigation aria-label="Pack Minder navigation">
              <VerticalNavigation.ItemList>
                <NavItem to="/" label="Overview" icon={<HomeOutlined />} />
                <NavItem to="/packs" label="Packs" icon={<Packs />} />
                <NavItem to="/locator" label="Pack Locator" icon={<Bullseye />} />
              </VerticalNavigation.ItemList>
              <VerticalNavigation.Footer>
                <NavItem to="/settings" label="Settings" icon={<Cog />} />
                <NavItem to="/documentation" label="Documentation" icon={<Book />} />
              </VerticalNavigation.Footer>
            </VerticalNavigation>
          </div>
          <main className="app-main">
            <Routes>
              <Route path="/" element={<OverviewPage />} />
              <Route path="/packs" element={<UpdatesPage />} />
              <Route path="/locator" element={<PackLocatorPage />} />
              <Route path="/settings" element={<SettingsPage tab="email" />} />
              <Route path="/settings/schedule" element={<SettingsPage tab="schedule" />} />
              <Route path="/documentation" element={<DocumentationPage />} />
              <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
          </main>
        </div>
        </GroupProvider>
      </ReportProvider>
    </RouterProvider>
  );
}
