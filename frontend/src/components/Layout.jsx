import React, { useState, useEffect } from 'react';
import { NavLink, Outlet, useLocation } from 'react-router-dom';
import {
  LayoutDashboard,
  ShieldCheck,
  Film,
  FileCheck2,
  History,
  Activity,
  PlusCircle,
  Menu,
  X,
  PackageCheck,
} from 'lucide-react';
import { verificationApi } from '../api/verificationApi';

const NAV_ITEMS = [
  { path: '/', label: 'Dashboard', icon: LayoutDashboard },
  { path: '/verify', label: 'New Verification', icon: PlusCircle },
  { path: '/evidence', label: 'AI Evidence Viewer', icon: Film },
  { path: '/results', label: 'Verification Results', icon: ShieldCheck },
  { path: '/history', label: 'Verification History', icon: History },
];

export default function Layout() {
  const [backendHealthy, setBackendHealthy] = useState(null);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const location = useLocation();

  useEffect(() => {
    let isMounted = true;
    const checkStatus = async () => {
      try {
        await verificationApi.checkHealth();
        if (isMounted) setBackendHealthy(true);
      } catch {
        if (isMounted) setBackendHealthy(false);
      }
    };

    checkStatus();
    const interval = setInterval(checkStatus, 25000);
    return () => {
      isMounted = false;
      clearInterval(interval);
    };
  }, []);

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col md:flex-row">
      {/* Mobile Header */}
      <div className="md:hidden bg-white border-b border-slate-200 px-4 py-3 flex items-center justify-between sticky top-0 z-50">
        <div className="flex items-center gap-2">
          <div className="w-8 h-8 rounded-lg bg-blue-600 text-white flex items-center justify-center shadow-md">
            <PackageCheck className="w-5 h-5" />
          </div>
          <span className="font-bold text-slate-900 tracking-tight text-base">EDI Verify</span>
        </div>

        <button
          onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
          className="p-1.5 text-slate-600 hover:text-slate-900 rounded-md"
        >
          {mobileMenuOpen ? <X className="w-6 h-6" /> : <Menu className="w-6 h-6" />}
        </button>
      </div>

      {/* Sidebar for Desktop */}
      <aside
        className={`fixed md:sticky top-0 h-screen w-64 bg-white border-r border-slate-200 flex flex-col justify-between z-40 transition-transform duration-200 ${
          mobileMenuOpen ? 'translate-x-0' : '-translate-x-full md:translate-x-0'
        }`}
      >
        <div>
          {/* Logo & Brand */}
          <div className="p-5 border-b border-slate-100 flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-tr from-blue-700 to-blue-500 text-white flex items-center justify-center shadow-md shadow-blue-500/20">
              <PackageCheck className="w-6 h-6" />
            </div>
            <div>
              <h1 className="font-bold text-slate-900 tracking-tight leading-tight text-base">
                EDI Verify
              </h1>
              <p className="text-[11px] text-slate-500 font-medium">Delivery AI Verification</p>
            </div>
          </div>

          {/* Navigation Links */}
          <nav className="p-3 space-y-1">
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              return (
                <NavLink
                  key={item.path}
                  to={item.path}
                  onClick={() => setMobileMenuOpen(false)}
                  className={({ isActive }) =>
                    `flex items-center gap-3 px-3.5 py-2.5 rounded-lg text-sm font-medium transition-colors ${
                      isActive
                        ? 'bg-blue-50 text-blue-700 font-semibold'
                        : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100/80'
                    }`
                  }
                >
                  <Icon className="w-4 h-4 shrink-0" />
                  <span>{item.label}</span>
                </NavLink>
              );
            })}
          </nav>
        </div>

        {/* Bottom Health & System Info */}
        <div className="p-4 border-t border-slate-100 bg-slate-50/50">
          <div className="flex items-center justify-between text-xs mb-2">
            <span className="text-slate-500 font-medium">API Server</span>
            <div className="flex items-center gap-1.5 font-semibold">
              <span
                className={`w-2 h-2 rounded-full ${
                  backendHealthy === true
                    ? 'bg-emerald-500 animate-pulse'
                    : backendHealthy === false
                    ? 'bg-rose-500'
                    : 'bg-amber-400'
                }`}
              />
              <span
                className={
                  backendHealthy === true
                    ? 'text-emerald-700'
                    : backendHealthy === false
                    ? 'text-rose-700'
                    : 'text-amber-700'
                }
              >
                {backendHealthy === true
                  ? 'Connected'
                  : backendHealthy === false
                  ? 'Disconnected'
                  : 'Checking...'}
              </span>
            </div>
          </div>
          <div className="text-[11px] text-slate-400 font-mono flex justify-between">
            <span>FastAPI 1.4.0</span>
            <span>CPU Models</span>
          </div>
        </div>
      </aside>

      {/* Main Content Area */}
      <main className="flex-1 flex flex-col min-w-0 overflow-y-auto">
        <header className="bg-white border-b border-slate-200 px-6 py-4 hidden md:flex items-center justify-between sticky top-0 z-30 shadow-sm">
          <div>
            <h2 className="text-lg font-bold text-slate-900 tracking-tight capitalize">
              {location.pathname === '/'
                ? 'Verification Dashboard'
                : location.pathname.substring(1).replace(/-/g, ' ')}
            </h2>
            <p className="text-xs text-slate-500">
              Automated delivery inspection with OpenCLIP, YOLOv8 and PySceneDetect
            </p>
          </div>

          <div className="flex items-center gap-3">
            <NavLink
              to="/verify"
              className="inline-flex items-center gap-2 px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-sm font-semibold shadow-sm transition-all transform active:scale-95"
            >
              <PlusCircle className="w-4 h-4" />
              <span>New Verification</span>
            </NavLink>
          </div>
        </header>

        <div className="p-4 md:p-8 flex-1 max-w-7xl w-full mx-auto">
          <Outlet />
        </div>
      </main>
    </div>
  );
}
