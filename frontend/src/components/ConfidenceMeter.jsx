import React from 'react';

export default function ConfidenceMeter({ value = 0, label = 'Confidence Score', max = 1.0, showPercentage = false }) {
  const normalized = Math.max(0, Math.min(max, Number(value) || 0));
  const percent = Math.round((normalized / max) * 100);

  let barColor = 'bg-slate-400';
  if (percent >= 80) {
    barColor = 'bg-emerald-500';
  } else if (percent >= 60) {
    barColor = 'bg-blue-500';
  } else if (percent >= 40) {
    barColor = 'bg-amber-500';
  } else {
    barColor = 'bg-rose-500';
  }

  return (
    <div className="w-full">
      <div className="flex justify-between items-center text-xs mb-1">
        <span className="font-medium text-slate-700">{label}</span>
        <span className="font-semibold text-slate-900 font-mono">
          {normalized.toFixed(2)}
          {showPercentage && <span className="text-slate-500 font-normal ml-1">({percent}%)</span>}
        </span>
      </div>
      <div className="w-full bg-slate-100 rounded-full h-2 overflow-hidden border border-slate-200">
        <div
          className={`h-full rounded-full transition-all duration-500 ${barColor}`}
          style={{ width: `${percent}%` }}
        />
      </div>
    </div>
  );
}
