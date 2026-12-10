import React, { useState, useEffect } from 'react';
import { NavLink, Outlet, useLocation } from 'react-router-dom';
import {
  LayoutDashboard,
  ShieldCheck,
  Mail,
  History,
  PlusCircle,
  Menu,
  X,
  PackageCheck,
} from 'lucide-react';
import { verificationApi } from '../api/verificationApi';

import {
  Home,
  Package,
  Settings,
  FlaskConical
} from "lucide-react";

const NAV_ITEMS = [
  { path: '/', label: 'Dashboard', icon: LayoutDashboard },
  { path: '/verify', label: 'Verification', icon: ShieldCheck },
  { path: '/emails', label: 'Email Center', icon: Mail },
  { path: '/history', label: 'Verification History', icon: History },
];

const PAGE_TITLES = {
  '/': {
    title: 'Verification Dashboard',
    subtitle: 'Real-time overview of package verifications, discrepancies, and complaint emails',
  },
  '/verify': {
    title: 'Package Verification',
    subtitle: 'Order details, QR/shipping-label scanning, and unboxing video inspection',
  },
  '/emails': {
    title: 'Email Center',
    subtitle: 'Complaint email generation, review, explicit send confirmation, and delivery history',
  },
  '/history': {
    title: 'Verification History',
    subtitle: 'Audit log of verification reports and video evidence analyses',
  },
  '/results': {
    title: 'Verification Results',
    subtitle: 'Multi-channel package condition, damage severity, and evidence confidence breakdown',
  },
  '/evidence': {
    title: 'AI Evidence Viewer',
    subtitle: 'Frame-by-frame evidence inspection and timeline review',
  },
};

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

  const baseRoute = '/' + (location.pathname.split('/')[1] || '');
  const headerInfo = PAGE_TITLES[baseRoute] || {
    title: 'Delivery Verification System',
    subtitle: 'Automated package inspection and complaint management',
  };

  return (
    <div className="min-h-screen bg-slate-100/80 flex flex-col md:flex-row">
      {/* Mobile Header */}
      <div className="md:hidden bg-[#0B162C] text-white border-b border-slate-800 px-4 py-3 flex items-center justify-between sticky top-0 z-50">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-lg bg-blue-600 text-white flex items-center justify-center shadow-md">
            <PackageCheck className="w-5 h-5" />
          </div>
          <span className="font-bold text-white tracking-tight text-sm">
            Delivery Verification System
          </span>
        </div>

        <button
          onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
          className="p-1.5 text-slate-300 hover:text-white rounded-md"
          aria-label="Toggle navigation menu"
        >
          {mobileMenuOpen ? <X className="w-6 h-6" /> : <Menu className="w-6 h-6" />}
        </button>
      </div>

      {/* Deep Navy Sidebar */}
      <aside
        className={`fixed md:sticky top-0 h-screen w-64 bg-[#0B162C] text-slate-200 border-r border-slate-800/80 flex flex-col justify-between z-40 transition-transform duration-200 ${
          mobileMenuOpen ? 'translate-x-0' : '-translate-x-full md:translate-x-0'
        }`}
      >
        <div>
          {/* Logo & Brand */}
          <div className="p-5 border-b border-slate-800/80 flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-tr from-blue-600 to-sky-400 text-white flex items-center justify-center shadow-lg shadow-blue-600/25 shrink-0">
              <PackageCheck className="w-6 h-6" />
            </div>
            <div className="min-w-0">
              <h1 className="font-bold text-white tracking-tight leading-snug text-sm">
                Delivery Verification System
              </h1>
              <p className="text-[11px] text-sky-400/90 font-medium truncate">
                Package & Evidence Suite
              </p>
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
                  end={item.path === '/'}
                  onClick={() => setMobileMenuOpen(false)}
                  className={({ isActive }) =>
                    `flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-medium transition-all ${
                      isActive
                        ? 'bg-blue-600 text-white font-semibold shadow-md shadow-blue-600/25'
                        : 'text-slate-300 hover:text-white hover:bg-slate-800/70'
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
        <div className="p-4 border-t border-slate-800/80 bg-slate-950/40">
          <div className="flex items-center justify-between text-xs mb-2">
            <span className="text-slate-400 font-medium">API Server</span>
            <div className="flex items-center gap-1.5 font-semibold">
              <span
                className={`w-2 h-2 rounded-full ${
                  backendHealthy === true
                    ? 'bg-emerald-400 animate-pulse'
                    : backendHealthy === false
                    ? 'bg-rose-500'
                    : 'bg-amber-400'
                }`}
              />
              <span
                className={
                  backendHealthy === true
                    ? 'text-emerald-400'
                    : backendHealthy === false
                    ? 'text-rose-400'
                    : 'text-amber-400'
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
          <div className="text-[11px] text-slate-500 font-mono flex justify-between">
            <span>FastAPI 1.4.0</span>
            <span>Local Engine</span>
          </div>
        </div>
      </aside>

      {/* Main Content Area */}
      <main className="flex-1 flex flex-col min-w-0 overflow-y-auto">
        <header className="bg-white border-b border-slate-200 px-6 py-4 hidden md:flex items-center justify-between sticky top-0 z-30 shadow-sm">
          <div>
            <h2 className="text-lg font-bold text-slate-900 tracking-tight">
              {headerInfo.title}
            </h2>
            <p className="text-xs text-slate-500">{headerInfo.subtitle}</p>
          </div>

          <div className="flex items-center gap-3">
            <NavLink
              to="/verify"
              className="inline-flex items-center gap-2 px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-semibold shadow-sm transition-all active:scale-95"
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
