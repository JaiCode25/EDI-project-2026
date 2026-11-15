import React, { useState, useEffect } from 'react';
import { useLocation, useNavigate, Link } from 'react-router-dom';
import {
  ShieldCheck,
  CheckCircle2,
  XCircle,
  AlertTriangle,
  HelpCircle,
  FileText,
  ScanBarcode,
  Layers,
  Tag,
  ShieldAlert,
  ArrowRight,
  Film,
  Sparkles,
  Info,
  Scale,
} from 'lucide-react';
import StatusBadge from '../components/StatusBadge';
import ConfidenceMeter from '../components/ConfidenceMeter';
import { verificationApi } from '../api/verificationApi';

export default function VerificationResults() {
  const location = useLocation();
  const navigate = useNavigate();

  const [analysis, setAnalysis] = useState(location.state?.analysis || null);
  const [loading, setLoading] = useState(!analysis);

  useEffect(() => {
    if (!analysis) {
      const loadRecent = async () => {
        setLoading(true);
        try {
          const list = await verificationApi.listVideoEvidence();
          if (list && list.length > 0) {
            setAnalysis(list[0]);
          }
        } catch (err) {
          console.error(err);
        } finally {
          setLoading(false);
        }
      };
      loadRecent();
    }
  }, [analysis]);

  if (loading) {
    return (
      <div className="py-24 text-center">
        <div className="w-10 h-10 border-4 border-blue-600 border-t-transparent rounded-full animate-spin mx-auto mb-4" />
        <h3 className="font-bold text-slate-800 text-base">Loading Verification Components...</h3>
      </div>
    );
  }

  if (!analysis) {
    return (
      <div className="bg-white rounded-xl border border-slate-200 p-12 text-center max-w-lg mx-auto space-y-4">
        <div className="w-12 h-12 rounded-full bg-blue-50 text-blue-600 flex items-center justify-center mx-auto">
          <ShieldCheck className="w-6 h-6" />
        </div>
        <h3 className="text-lg font-bold text-slate-900">No Verification Results</h3>
        <p className="text-xs text-slate-500">
          Run an unboxing video or label analysis to generate multi-channel verification results.
        </p>
        <Link
          to="/verify"
          className="inline-flex items-center gap-2 px-5 py-2.5 bg-blue-600 text-white rounded-xl text-xs font-semibold shadow-sm hover:bg-blue-700"
        >
          <span>New Verification</span>
        </Link>
      </div>
    );
  }

  const ver = analysis.verification || {};

  return (
    <div className="max-w-5xl mx-auto space-y-8 animate-in fade-in">
      {/* Top Header Card */}
      <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-sm">
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 border-b border-slate-100 pb-5">
          <div className="flex items-center gap-3">
            <div className="w-12 h-12 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center shadow-inner">
              <ShieldCheck className="w-7 h-7" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-xl font-extrabold text-slate-900 tracking-tight">
                  Verification Components
                </h1>
                <StatusBadge status={ver.overall_result || 'COMPLETED'} />
              </div>
              <p className="text-xs text-slate-500 mt-0.5">
                Multi-channel neural synthesis for Order #{analysis.order_id || 'Direct Video'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <button
              onClick={() => navigate('/evidence', { state: { analysis } })}
              className="inline-flex items-center gap-1.5 px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-semibold transition-colors"
            >
              <Film className="w-4 h-4" />
              <span>Inspect AI Evidence ({analysis.selected_frames})</span>
            </button>
          </div>
        </div>

        {/* Narrative Explanation */}
        <div className="mt-5 p-4 bg-slate-50 rounded-xl border border-slate-200/80">
          <span className="text-xs font-bold text-slate-600 uppercase tracking-wider block mb-1">
            Synthesis Decision Explanation:
          </span>
          <p className="text-sm text-slate-800 leading-relaxed font-medium">
            {analysis.explanation}
          </p>
        </div>

        {/* Warnings list */}
        {analysis.warnings && analysis.warnings.length > 0 && (
          <div className="mt-3 space-y-1.5">
            {analysis.warnings.map((w, idx) => (
              <div
                key={idx}
                className="flex items-center gap-2 text-xs text-amber-800 bg-amber-50 px-3 py-2 rounded-lg border border-amber-200"
              >
                <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
                <span>{w}</span>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* 4 Core Verification Channels Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
        {/* Channel 1: Label & Barcode */}
        <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-sm space-y-4">
          <div className="flex items-start justify-between">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-lg bg-indigo-50 text-indigo-600 flex items-center justify-center">
                <ScanBarcode className="w-5 h-5" />
              </div>
              <div>
                <h3 className="font-bold text-slate-900 text-sm">
                  1. Shipping Label & Barcode
                </h3>
                <p className="text-[11px] text-slate-500">Tracking code & label OCR consensus</p>
              </div>
            </div>
            <StatusBadge status={ver.label_verification || 'INSUFFICIENT_EVIDENCE'} />
          </div>

          <ConfidenceMeter
            value={ver.label_verification_confidence}
            label="Label Decision Score"
          />

          <div className="bg-slate-50 p-3 rounded-lg text-xs space-y-1 text-slate-700 font-mono">
            <p>
              <span className="text-slate-400">Order Record:</span>{' '}
              <span className="font-semibold text-slate-900">{analysis.order_id || 'N/A'}</span>
            </p>
            <p>
              <span className="text-slate-400">Barcode Cross-Check:</span>{' '}
              <span className="text-indigo-700 font-semibold">
                {ver.label_verification === 'MATCH' ? 'Exact Match Verified' : 'Evaluated from Video Frames'}
              </span>
            </p>
          </div>
        </div>

        {/* Channel 2: Product Identity (OpenCLIP) */}
        <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-sm space-y-4">
          <div className="flex items-start justify-between">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-lg bg-emerald-50 text-emerald-600 flex items-center justify-center">
                <Tag className="w-5 h-5" />
              </div>
              <div>
                <h3 className="font-bold text-slate-900 text-sm">
                  2. Product Identity (OpenCLIP)
                </h3>
                <p className="text-[11px] text-slate-500">Visual reference cosine similarity</p>
              </div>
            </div>
            <StatusBadge status={ver.product_match || 'UNCERTAIN'} />
          </div>

          <ConfidenceMeter
            value={ver.product_match_confidence}
            label="CLIP Cosine Decision Score"
          />

          <div className="bg-slate-50 p-3 rounded-lg text-xs space-y-1 text-slate-700">
            <p className="flex items-center gap-1 text-slate-500 text-[11px]">
              <Info className="w-3.5 h-3.5 text-blue-500 shrink-0" />
              <span>Cosine score measures normalized image embedding similarity (not calibrated probability).</span>
            </p>
          </div>
        </div>

        {/* Channel 3: Quantity Verification */}
        <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-sm space-y-4">
          <div className="flex items-start justify-between">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-lg bg-purple-50 text-purple-600 flex items-center justify-center">
                <Layers className="w-5 h-5" />
              </div>
              <div>
                <h3 className="font-bold text-slate-900 text-sm">
                  3. Quantity Verification (YOLOv8)
                </h3>
                <p className="text-[11px] text-slate-500">Simultaneous object count tracking</p>
              </div>
            </div>
            <StatusBadge status={ver.quantity || 'UNCERTAIN'} />
          </div>

          <ConfidenceMeter
            value={ver.quantity_confidence}
            label="Quantity Decision Score"
          />

          <div className="grid grid-cols-2 gap-2 text-xs font-mono">
            <div className="p-2.5 bg-slate-50 rounded-lg border border-slate-200 text-center">
              <span className="text-slate-400 block text-[10px]">Expected Quantity</span>
              <span className="text-base font-bold text-slate-800">{ver.expected_quantity || 1} unit(s)</span>
            </div>
            <div className="p-2.5 bg-slate-50 rounded-lg border border-slate-200 text-center">
              <span className="text-slate-400 block text-[10px]">Max Visible Units</span>
              <span className="text-base font-bold text-purple-700">{ver.detected_quantity || 1} unit(s)</span>
            </div>
          </div>
        </div>

        {/* Channel 4: Condition & Physical Damage */}
        <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-sm space-y-4">
          <div className="flex items-start justify-between">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-lg bg-rose-50 text-rose-600 flex items-center justify-center">
                <ShieldAlert className="w-5 h-5" />
              </div>
              <div>
                <h3 className="font-bold text-slate-900 text-sm">
                  4. Physical Condition & Damage
                </h3>
                <p className="text-[11px] text-slate-500">Zero-shot prompt defect evaluation</p>
              </div>
            </div>
            <StatusBadge status={ver.condition || 'NO_VISIBLE_DAMAGE'} />
          </div>

          <ConfidenceMeter
            value={ver.condition_confidence}
            label="Condition Integrity Score"
          />

          <div className="bg-slate-50 p-3 rounded-lg text-xs space-y-1 text-slate-700 font-mono">
            <p>
              <span className="text-slate-400">Surface Defects Detected:</span>{' '}
              <span className="font-semibold text-slate-900">
                {ver.condition === 'DAMAGED' || ver.condition === 'LIKELY_DAMAGED' ? 'Yes' : 'None detected'}
              </span>
            </p>
          </div>
        </div>
      </div>

      {/* Video Evidence Quality & Model Telemetry */}
      <div className="bg-white rounded-xl border border-slate-200 p-6 shadow-sm">
        <h3 className="text-sm font-bold text-slate-900 uppercase tracking-wider mb-4">
          Video Evidence Quality & Model Telemetry
        </h3>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 mb-6">
          <div className="p-4 bg-slate-50 rounded-xl border border-slate-200">
            <span className="text-xs text-slate-500 block mb-1">Composite Video Quality</span>
            <span className="text-2xl font-extrabold text-blue-600 font-mono">
              {Math.round((ver.video_evidence_quality_score || 0) * 100)}%
            </span>
            <p className="text-[11px] text-slate-400 mt-1">Weighted sharpness, lighting and contrast</p>
          </div>

          <div className="p-4 bg-slate-50 rounded-xl border border-slate-200">
            <span className="text-xs text-slate-500 block mb-1">Scene Transitions (PySceneDetect)</span>
            <span className="text-2xl font-extrabold text-slate-800 font-mono">
              {analysis.scenes?.length || 1}
            </span>
            <p className="text-[11px] text-slate-400 mt-1">Content-based boundary cuts detected</p>
          </div>

          <div className="p-4 bg-slate-50 rounded-xl border border-slate-200">
            <span className="text-xs text-slate-500 block mb-1">Total Frames Decoded</span>
            <span className="text-2xl font-extrabold text-slate-800 font-mono">
              {analysis.processed_frames}
            </span>
            <p className="text-[11px] text-slate-400 mt-1">{analysis.selected_frames} key candidates selected</p>
          </div>
        </div>

        {/* Model metadata chips */}
        {analysis.model_metadata && (
          <div className="p-3 bg-slate-50 rounded-lg border border-slate-200 flex flex-wrap items-center gap-4 text-xs font-mono text-slate-600">
            <span>Model: {analysis.model_metadata.clip?.model || 'ViT-B-32'}</span>
            <span>Weights: {analysis.model_metadata.clip?.checkpoint || 'laion2b_s34b_b79k'}</span>
            <span>Detector: {analysis.model_metadata.yolo?.model || 'yolov8n'}</span>
            <span>Device: {analysis.model_metadata.clip?.device || 'cpu'}</span>
          </div>
        )}
      </div>

      {/* Bottom CTA */}
      <div className="flex justify-between items-center pt-2">
        <button
          onClick={() => navigate('/evidence', { state: { analysis } })}
          className="inline-flex items-center gap-2 px-4 py-2 text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-xl text-sm font-semibold transition-colors"
        >
          <Film className="w-4 h-4" />
          <span>Back to Evidence Viewer</span>
        </button>

        <Link
          to="/verify"
          className="inline-flex items-center gap-2 px-5 py-2.5 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-sm font-semibold shadow-sm transition-all"
        >
          <span>Start Another Verification</span>
          <ArrowRight className="w-4 h-4" />
        </Link>
      </div>
    </div>
  );
}
