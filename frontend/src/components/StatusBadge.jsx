import React from 'react';
import { CheckCircle2, AlertTriangle, XCircle, HelpCircle, ShieldAlert } from 'lucide-react';

export default function StatusBadge({ status, className = '' }) {
  if (!status) return null;

  const s = String(status).toUpperCase();

  let bg = 'bg-slate-100 text-slate-700 border-slate-300';
  let Icon = HelpCircle;
  let text = s;

  if (s === 'MATCH' || s === 'VERIFIED' || s === 'NO_VISIBLE_DAMAGE') {
    bg = 'bg-emerald-50 text-emerald-700 border-emerald-300';
    Icon = CheckCircle2;
  } else if (s === 'LIKELY_MATCH' || s === 'LIKELY_VERIFIED') {
    bg = 'bg-blue-50 text-blue-700 border-blue-300';
    Icon = CheckCircle2;
  } else if (s === 'MISMATCH' || s === 'DAMAGED' || s === 'DETAILS_MISMATCH' || s === 'ISSUE_DETECTED') {
    bg = 'bg-rose-50 text-rose-700 border-rose-300';
    Icon = XCircle;
  } else if (s === 'UNCERTAIN' || s === 'MANUAL_REVIEW_REQUIRED' || s === 'LIKELY_DAMAGED') {
    bg = 'bg-amber-50 text-amber-700 border-amber-300';
    Icon = AlertTriangle;
  } else if (s === 'INSUFFICIENT_EVIDENCE' || s === 'UNREADABLE' || s === 'UNSUPPORTED_PRODUCT' || s === 'MODEL_UNAVAILABLE') {
    bg = 'bg-slate-100 text-slate-600 border-slate-300';
    Icon = ShieldAlert;
  }

  // Formatting text
  text = text.replace(/_/g, ' ');

  return (
    <span
      className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold border ${bg} ${className}`}
    >
      <Icon className="w-3.5 h-3.5 shrink-0" />
      <span>{text}</span>
    </span>
  );
}
