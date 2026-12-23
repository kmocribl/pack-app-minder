import type { MouseEvent, ReactNode } from 'react';
import { Navigate, Route, Routes, useHref, useLocation, useNavigate, type NavigateOptions } from 'react-router-dom';
import { RouterProvider, Toast, VerticalNavigation } from '@capra/core';
import { Book, Bullseye, CircleInfo, Cog, HomeOutlined, Packs } from '@capra/icons';
import { ReportProvider } from './ReportProvider';
import { GroupProvider } from './GroupProvider';
import OverviewPage from './pages/OverviewPage';
import UpdatesPage from './pages/UpdatesPage';
import SettingsPage from './pages/SettingsPage';
import PackLocatorPage from './pages/PackLocatorPage';
import PackAnalyzerPage from './pages/PackAnalyzerPage';
import DocumentationPage from './pages/DocumentationPage';
import WelcomePage from './pages/WelcomePage';

function Microscope() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M6 18h8" />
      <path d="M3 22h18" />
      <path d="M14 22a7 7 0 1 0 0-14h-1" />
      <path d="M9 14h2" />
      <path d="M9 12a2 2 0 0 1-2-2V6h6v4a2 2 0 0 1-2 2Z" />
      <path d="M12 6V3a1 1 0 0 0-1-1H9a1 1 0 0 0-1 1v3" />
    </svg>
  );
}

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
                <NavItem to="/analyzer" label="Pack Analyzer" icon={<Microscope />} />
              </VerticalNavigation.ItemList>
              <VerticalNavigation.Footer>
                <NavItem to="/welcome" label="Welcome" icon={<CircleInfo />} />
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
              <Route path="/analyzer" element={<PackAnalyzerPage />} />
              <Route path="/welcome" element={<WelcomePage />} />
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
