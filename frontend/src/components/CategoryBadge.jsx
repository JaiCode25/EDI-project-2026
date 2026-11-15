import React from 'react';
import { FileText, Package, Video, Tag, Layers, ShieldAlert } from 'lucide-react';

const CATEGORY_CONFIG = {
  SHIPPING_LABEL: {
    label: 'Shipping Label',
    icon: FileText,
    color: 'bg-indigo-50 text-indigo-700 border-indigo-200',
  },
  PACKAGE_CONDITION: {
    label: 'Package Condition',
    icon: Package,
    color: 'bg-amber-50 text-amber-700 border-amber-200',
  },
  UNBOXING_CONTINUITY: {
    label: 'Unboxing Continuity',
    icon: Video,
    color: 'bg-sky-50 text-sky-700 border-sky-200',
  },
  PRODUCT_IDENTITY: {
    label: 'Product Identity',
    icon: Tag,
    color: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  },
  QUANTITY: {
    label: 'Quantity Evidence',
    icon: Layers,
    color: 'bg-purple-50 text-purple-700 border-purple-200',
  },
  PRODUCT_CONDITION: {
    label: 'Product Condition',
    icon: ShieldAlert,
    color: 'bg-rose-50 text-rose-700 border-rose-200',
  },
};

export default function CategoryBadge({ category, className = '' }) {
  if (!category) return null;

  const key = String(category).toUpperCase();
  const config = CATEGORY_CONFIG[key] || {
    label: key.replace(/_/g, ' '),
    icon: Tag,
    color: 'bg-slate-50 text-slate-700 border-slate-200',
  };

  const Icon = config.icon;

  return (
    <span
      className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-medium border ${config.color} ${className}`}
    >
      <Icon className="w-3.5 h-3.5 shrink-0" />
      <span>{config.label}</span>
    </span>
  );
}
