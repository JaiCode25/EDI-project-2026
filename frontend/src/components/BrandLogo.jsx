import React from 'react';

export default function BrandLogo({ brand, className = 'h-7' }) {
  const key = (brand || '').toLowerCase();

  if (key === 'realme') {
    return (
      <div
        className={`inline-flex items-center px-2.5 py-1 rounded-md bg-[#FFC915] text-slate-950 font-black tracking-tight text-xs shadow-sm ${className}`}
        aria-label="realme logo"
      >
        realme
      </div>
    );
  }

  if (key === 'boat') {
    return (
      <div
        className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-[#ED1C24] text-white font-extrabold tracking-tight text-xs shadow-sm ${className}`}
        aria-label="boAt logo"
      >
        <span>boAt</span>
      </div>
    );
  }

  if (key === 'vgr') {
    return (
      <div
        className={`inline-flex items-center px-2.5 py-1 rounded-md bg-slate-900 text-sky-400 font-black tracking-widest text-xs border border-slate-700 shadow-sm ${className}`}
        aria-label="VGR logo"
      >
        VGR
      </div>
    );
  }

  return (
    <div
      className={`inline-flex items-center px-2.5 py-1 rounded-md bg-slate-200 text-slate-800 font-bold text-xs ${className}`}
    >
      {brand || 'Brand'}
    </div>
  );
}
