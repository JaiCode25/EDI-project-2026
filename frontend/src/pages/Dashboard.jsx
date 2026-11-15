import React, { useState, useEffect } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  CheckCircle2,
  XCircle,
  AlertTriangle,
  FileText,
  PlusCircle,
  ArrowRight,
  RefreshCw,
  Eye,
  Film,
  Sparkles,
  ShoppingBag,
} from 'lucide-react';
import { verificationApi } from '../api/verificationApi';
import StatusBadge from '../components/StatusBadge';

export default function Dashboard() {
  const [reports, setReports] = useState([]);
  const [videoAnalyses, setVideoAnalyses] = useState([]);
  const [orders, setOrders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const navigate = useNavigate();

  const loadData = async () => {
    setLoading(true);
    setError(null);
    try {
      const [reps, vids, ords] = await Promise.all([
        verificationApi.getReports(),
        verificationApi.listVideoEvidence(),
        verificationApi.getOrders(),
      ]);
      setReports(reps);
      setVideoAnalyses(vids);
      setOrders(ords);
    } catch (err) {
      setError(err.message || 'Failed to load dashboard metrics');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  // Compute metrics from actual reports & video evidence
  const totalVerifications = reports.length + videoAnalyses.length;

  const matchesCount =
    reports.filter((r) => ['match', 'verified', 'likely_match', 'likely_verified'].includes(String(r.final_decision).toLowerCase())).length +
    videoAnalyses.filter((v) => ['match', 'verified', 'likely_match'].includes(String(v.verification?.overall_result).toLowerCase())).length;

  const mismatchesCount =
    reports.filter((r) => ['mismatch', 'issue_detected', 'damaged'].includes(String(r.final_decision).toLowerCase())).length +
    videoAnalyses.filter((v) => ['mismatch', 'damaged', 'issue_detected'].includes(String(v.verification?.overall_result).toLowerCase())).length;

  const manualReviewCount =
    reports.filter((r) => ['manual_review_required', 'uncertain'].includes(String(r.final_decision).toLowerCase())).length +
    videoAnalyses.filter((v) => ['manual_review_required', 'uncertain'].includes(String(v.verification?.overall_result).toLowerCase())).length;

  return (
    <div className="space-y-8">
      {/* Welcome Banner */}
      <div className="bg-gradient-to-r from-blue-700 via-blue-600 to-indigo-700 rounded-2xl p-6 md:p-8 text-white shadow-lg relative overflow-hidden">
        <div className="relative z-10 max-w-2xl">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-blue-500/30 text-blue-100 text-xs font-semibold mb-3 backdrop-blur-sm border border-blue-400/30">
            <Sparkles className="w-3.5 h-3.5" />
            <span>AI Multimodal Delivery Inspection</span>
          </div>
          <h1 className="text-2xl md:text-3xl font-extrabold tracking-tight mb-2">
            Automated Delivery Verification
          </h1>
          <p className="text-blue-100 text-sm md:text-base leading-relaxed mb-6">
            Verify retail package authenticity, label OCR, unit counts, physical condition, and unboxing continuity using OpenCLIP, YOLOv8, and PySceneDetect.
          </p>
          <div className="flex flex-wrap gap-3">
            <Link
              to="/verify"
              className="inline-flex items-center gap-2 px-5 py-2.5 bg-white text-blue-700 hover:bg-blue-50 rounded-xl font-bold text-sm shadow-md transition-all active:scale-95"
            >
              <PlusCircle className="w-4 h-4" />
              <span>Start New Verification</span>
            </Link>
            <button
              onClick={loadData}
              disabled={loading}
              className="inline-flex items-center gap-2 px-4 py-2.5 bg-blue-800/40 hover:bg-blue-800/60 text-white rounded-xl font-medium text-sm border border-blue-400/20 transition-colors"
            >
              <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
              <span>Refresh Metrics</span>
            </button>
          </div>
        </div>
      </div>

      {/* Error alert */}
      {error && (
        <div className="p-4 bg-rose-50 border border-rose-200 rounded-xl text-rose-800 text-sm flex items-start gap-3">
          <AlertTriangle className="w-5 h-5 text-rose-600 mt-0.5 shrink-0" />
          <div>
            <p className="font-semibold">Backend Connection Note</p>
            <p>{error}</p>
          </div>
        </div>
      )}

      {/* Stats Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white p-5 rounded-xl border border-slate-200 shadow-sm flex items-center justify-between">
          <div>
            <p className="text-xs font-medium text-slate-500 uppercase tracking-wider mb-1">
              Total Verifications
            </p>
            <p className="text-2xl font-extrabold text-slate-900 font-mono">
              {loading ? '...' : totalVerifications}
            </p>
          </div>
          <div className="w-11 h-11 rounded-lg bg-blue-50 text-blue-600 flex items-center justify-center">
            <FileText className="w-5 h-5" />
          </div>
        </div>

        <div className="bg-white p-5 rounded-xl border border-slate-200 shadow-sm flex items-center justify-between">
          <div>
            <p className="text-xs font-medium text-slate-500 uppercase tracking-wider mb-1">
              Matches Verified
            </p>
            <p className="text-2xl font-extrabold text-emerald-600 font-mono">
              {loading ? '...' : matchesCount}
            </p>
          </div>
          <div className="w-11 h-11 rounded-lg bg-emerald-50 text-emerald-600 flex items-center justify-center">
            <CheckCircle2 className="w-5 h-5" />
          </div>
        </div>

        <div className="bg-white p-5 rounded-xl border border-slate-200 shadow-sm flex items-center justify-between">
          <div>
            <p className="text-xs font-medium text-slate-500 uppercase tracking-wider mb-1">
              Discrepancies / Damage
            </p>
            <p className="text-2xl font-extrabold text-rose-600 font-mono">
              {loading ? '...' : mismatchesCount}
            </p>
          </div>
          <div className="w-11 h-11 rounded-lg bg-rose-50 text-rose-600 flex items-center justify-center">
            <XCircle className="w-5 h-5" />
          </div>
        </div>

        <div className="bg-white p-5 rounded-xl border border-slate-200 shadow-sm flex items-center justify-between">
          <div>
            <p className="text-xs font-medium text-slate-500 uppercase tracking-wider mb-1">
              Manual Review Required
            </p>
            <p className="text-2xl font-extrabold text-amber-600 font-mono">
              {loading ? '...' : manualReviewCount}
            </p>
          </div>
          <div className="w-11 h-11 rounded-lg bg-amber-50 text-amber-600 flex items-center justify-center">
            <AlertTriangle className="w-5 h-5" />
          </div>
        </div>
      </div>

      {/* Demonstration Orders Showcase */}
      {orders && orders.length > 0 && (
        <div className="bg-white rounded-xl border border-slate-200 p-6 shadow-sm">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h3 className="font-bold text-slate-900 text-base">
                Seeded Demonstration Orders
              </h3>
              <p className="text-xs text-slate-500">
                Pre-configured sample retail orders available in the persistent SQLite database
              </p>
            </div>
            <span className="text-xs font-medium text-slate-400 font-mono">
              {orders.length} orders loaded
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
            {orders.slice(0, 6).map((order) => {
              const item = order.items?.[0] || {};
              return (
                <div
                  key={order.order_id}
                  onClick={() => navigate('/verify', { state: { selectedOrder: order } })}
                  className="p-3.5 rounded-lg border border-slate-200 hover:border-blue-400 hover:shadow-sm cursor-pointer transition-all bg-slate-50/50 hover:bg-blue-50/30 flex flex-col justify-between"
                >
                  <div>
                    <div className="flex items-center justify-between text-xs mb-1">
                      <span className="font-semibold text-blue-600 uppercase">
                        {order.platform}
                      </span>
                      <span className="text-slate-400 font-mono text-[11px]">
                        {order.order_id}
                      </span>
                    </div>
                    <p className="font-medium text-slate-800 text-xs line-clamp-1">
                      {item.product_name || 'Retail Product'}
                    </p>
                    <p className="text-[11px] text-slate-500">
                      Qty: {item.expected_quantity || 1} | Barcode: {order.barcode_value}
                    </p>
                  </div>
                  <div className="mt-2 text-right">
                    <span className="text-[11px] text-blue-600 font-semibold inline-flex items-center gap-1">
                      Use in Verification <ArrowRight className="w-3 h-3" />
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Recent Verifications Feed */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
        <div className="p-5 border-b border-slate-100 flex items-center justify-between">
          <div>
            <h3 className="font-bold text-slate-900 text-base">
              Recent Verifications
            </h3>
            <p className="text-xs text-slate-500">
              Verified sessions and intelligent video analyses
            </p>
          </div>
          <Link
            to="/history"
            className="text-xs font-semibold text-blue-600 hover:text-blue-700 flex items-center gap-1"
          >
            <span>View All</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </Link>
        </div>

        {totalVerifications === 0 && !loading ? (
          <div className="p-12 text-center">
            <div className="w-12 h-12 rounded-full bg-slate-100 text-slate-400 mx-auto flex items-center justify-center mb-3">
              <Film className="w-6 h-6" />
            </div>
            <h4 className="font-semibold text-slate-800 text-sm mb-1">No verifications yet</h4>
            <p className="text-xs text-slate-500 max-w-sm mx-auto mb-4">
              Upload a package image or unboxing video to trigger the AI verification pipeline.
            </p>
            <Link
              to="/verify"
              className="inline-flex items-center gap-2 px-4 py-2 bg-blue-600 text-white rounded-lg text-xs font-semibold hover:bg-blue-700 shadow-sm"
            >
              <PlusCircle className="w-4 h-4" />
              <span>Start First Verification</span>
            </Link>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 text-slate-500 font-semibold uppercase tracking-wider border-b border-slate-200">
                <tr>
                  <th className="px-5 py-3">ID / Session</th>
                  <th className="px-5 py-3">Order / Platform</th>
                  <th className="px-5 py-3">Type</th>
                  <th className="px-5 py-3">Decision</th>
                  <th className="px-5 py-3">Timestamp</th>
                  <th className="px-5 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {/* Video Evidence Analyses */}
                {videoAnalyses.slice(0, 5).map((vid) => (
                  <tr key={vid.video_id} className="hover:bg-slate-50/80 transition-colors">
                    <td className="px-5 py-3 font-mono font-medium text-slate-900">
                      video-{vid.video_id.substring(0, 8)}...
                    </td>
                    <td className="px-5 py-3">
                      <span className="font-semibold text-slate-800">
                        {vid.order_id || 'Direct Video Upload'}
                      </span>
                    </td>
                    <td className="px-5 py-3">
                      <span className="inline-flex items-center gap-1 text-blue-700 bg-blue-50 px-2 py-0.5 rounded text-[11px] font-medium border border-blue-200">
                        <Film className="w-3 h-3" />
                        Video ({vid.selected_frames} frames)
                      </span>
                    </td>
                    <td className="px-5 py-3">
                      <StatusBadge status={vid.verification?.overall_result || 'COMPLETED'} />
                    </td>
                    <td className="px-5 py-3 text-slate-500 font-mono">
                      {new Date(vid.created_at).toLocaleDateString()}
                    </td>
                    <td className="px-5 py-3 text-right space-x-2">
                      <button
                        onClick={() => navigate('/evidence', { state: { analysis: vid } })}
                        className="inline-flex items-center gap-1 px-2.5 py-1 text-slate-700 bg-slate-100 hover:bg-slate-200 rounded font-medium transition-colors"
                      >
                        <Film className="w-3 h-3" />
                        <span>Evidence</span>
                      </button>
                      <button
                        onClick={() => navigate('/results', { state: { analysis: vid } })}
                        className="inline-flex items-center gap-1 px-2.5 py-1 text-blue-700 bg-blue-50 hover:bg-blue-100 rounded font-medium transition-colors"
                      >
                        <Eye className="w-3 h-3" />
                        <span>Results</span>
                      </button>
                    </td>
                  </tr>
                ))}

                {/* Stored Reports */}
                {reports.slice(0, 5).map((rep) => (
                  <tr key={rep.report_id} className="hover:bg-slate-50/80 transition-colors">
                    <td className="px-5 py-3 font-mono font-medium text-slate-900">
                      rep-{rep.report_id.substring(0, 8)}...
                    </td>
                    <td className="px-5 py-3">
                      <span className="font-semibold text-slate-800">
                        {rep.order_id || 'N/A'}
                      </span>{' '}
                      <span className="text-slate-400 uppercase text-[10px]">
                        ({rep.platform || 'General'})
                      </span>
                    </td>
                    <td className="px-5 py-3">
                      <span className="inline-flex items-center gap-1 text-purple-700 bg-purple-50 px-2 py-0.5 rounded text-[11px] font-medium border border-purple-200">
                        <FileText className="w-3 h-3" />
                        Full Report
                      </span>
                    </td>
                    <td className="px-5 py-3">
                      <StatusBadge status={rep.final_decision} />
                    </td>
                    <td className="px-5 py-3 text-slate-500 font-mono">
                      {new Date(rep.created_at).toLocaleDateString()}
                    </td>
                    <td className="px-5 py-3 text-right">
                      <button
                        onClick={() => navigate(`/reports/${rep.report_id}`, { state: { report: rep } })}
                        className="inline-flex items-center gap-1 px-2.5 py-1 text-blue-700 bg-blue-50 hover:bg-blue-100 rounded font-medium transition-colors"
                      >
                        <Eye className="w-3 h-3" />
                        <span>View</span>
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
