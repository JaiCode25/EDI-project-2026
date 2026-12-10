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
  Mail,
  ShieldCheck,
} from 'lucide-react';
import { verificationApi } from '../api/verificationApi';
import StatusBadge from '../components/StatusBadge';

export default function Dashboard() {
  const [reports, setReports] = useState([]);
  const [videoAnalyses, setVideoAnalyses] = useState([]);
  const [emailDrafts, setEmailDrafts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const navigate = useNavigate();

  const loadData = async () => {
    setLoading(true);
    setError(null);
    try {
      const [reps, vids, drafts] = await Promise.all([
        verificationApi.getReports(),
        verificationApi.listVideoEvidence(),
        verificationApi.listComplaintDrafts().catch(() => []),
      ]);
      setReports(reps);
      setVideoAnalyses(vids);
      setEmailDrafts(drafts);
    } catch (err) {
      setError(err.message || 'Failed to load dashboard metrics');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  // Compute metrics strictly from actual backend database records
  const totalVerifications = reports.length + videoAnalyses.length;

  const matchesCount =
    reports.filter((r) =>
      ['match', 'verified', 'likely_match', 'likely_verified'].includes(String(r.final_decision).toLowerCase())
    ).length +
    videoAnalyses.filter((v) =>
      ['match', 'verified', 'likely_match'].includes(String(v.verification?.overall_result).toLowerCase())
    ).length;

  const mismatchesCount =
    reports.filter((r) =>
      ['mismatch', 'issue_detected', 'damaged'].includes(String(r.final_decision).toLowerCase())
    ).length +
    videoAnalyses.filter((v) =>
      ['mismatch', 'damaged', 'issue_detected'].includes(String(v.verification?.overall_result).toLowerCase())
    ).length;

  const manualReviewCount =
    reports.filter((r) =>
      ['manual_review_required', 'uncertain', 'insufficient_evidence'].includes(String(r.final_decision).toLowerCase())
    ).length +
    videoAnalyses.filter((v) =>
      ['manual_review_required', 'uncertain', 'insufficient_evidence'].includes(
        String(v.verification?.overall_result).toLowerCase()
      )
    ).length;

  const sentEmailsCount = emailDrafts.filter((d) => d.delivery_status === 'sent').length;

  return (
    <div className="space-y-8">
      {/* Deep Navy Hero Banner */}
      <div className="bg-gradient-to-r from-[#0B162C] via-[#132547] to-[#1D3B72] rounded-2xl p-6 md:p-8 text-white shadow-lg border border-slate-800">
        <div className="max-w-3xl">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-blue-500/20 text-sky-300 text-xs font-semibold mb-3 border border-sky-400/30">
            <ShieldCheck className="w-3.5 h-3.5" />
            <span>Delivery Verification System</span>
          </div>
          <h1 className="text-2xl md:text-3xl font-extrabold tracking-tight mb-2">
            Package & Evidence Verification Console
          </h1>
          <p className="text-slate-300 text-sm md:text-base leading-relaxed mb-6">
            Verify QR codes, shipping-label OCR, unit quantities, physical condition, and complaint workflows from one unified workspace.
          </p>
          <div className="flex flex-wrap gap-3">
            <Link
              to="/verify"
              className="inline-flex items-center gap-2 px-5 py-2.5 bg-blue-600 hover:bg-blue-500 text-white rounded-xl font-semibold text-sm shadow-md transition-all active:scale-95"
            >
              <PlusCircle className="w-4 h-4" />
              <span>Start Verification</span>
            </Link>
            <Link
              to="/emails"
              className="inline-flex items-center gap-2 px-4 py-2.5 bg-white/10 hover:bg-white/20 text-white rounded-xl font-medium text-sm border border-white/15 transition-colors"
            >
              <Mail className="w-4 h-4 text-sky-300" />
              <span>Email Center ({emailDrafts.length})</span>
            </Link>
            <button
              onClick={loadData}
              disabled={loading}
              className="inline-flex items-center gap-2 px-4 py-2.5 bg-slate-900/50 hover:bg-slate-900/80 text-slate-200 rounded-xl font-medium text-sm border border-slate-700 transition-colors"
            >
              <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
              <span>Refresh</span>
            </button>
          </div>
        </div>
      </div>

      {/* Error alert */}
      {error && (
        <div className="p-4 bg-rose-50 border border-rose-200 rounded-xl text-rose-800 text-sm flex items-start gap-3">
          <AlertTriangle className="w-5 h-5 text-rose-600 mt-0.5 shrink-0" />
          <div>
            <p className="font-semibold">Backend Connection Notice</p>
            <p>{error}</p>
          </div>
        </div>
      )}

      {/* Real Database Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
        <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm flex items-center justify-between">
          <div>
            <p className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider mb-1">
              Total Verifications
            </p>
            <p className="text-2xl font-extrabold text-slate-900 font-mono">
              {loading ? '...' : totalVerifications}
            </p>
          </div>
          <div className="w-11 h-11 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center">
            <FileText className="w-5 h-5" />
          </div>
        </div>

        <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm flex items-center justify-between">
          <div>
            <p className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider mb-1">
              Verified Matches
            </p>
            <p className="text-2xl font-extrabold text-emerald-600 font-mono">
              {loading ? '...' : matchesCount}
            </p>
          </div>
          <div className="w-11 h-11 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center">
            <CheckCircle2 className="w-5 h-5" />
          </div>
        </div>

        <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm flex items-center justify-between">
          <div>
            <p className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider mb-1">
              Discrepancies
            </p>
            <p className="text-2xl font-extrabold text-rose-600 font-mono">
              {loading ? '...' : mismatchesCount}
            </p>
          </div>
          <div className="w-11 h-11 rounded-xl bg-rose-50 text-rose-600 flex items-center justify-center">
            <XCircle className="w-5 h-5" />
          </div>
        </div>

        <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm flex items-center justify-between">
          <div>
            <p className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider mb-1">
              Manual Review
            </p>
            <p className="text-2xl font-extrabold text-amber-600 font-mono">
              {loading ? '...' : manualReviewCount}
            </p>
          </div>
          <div className="w-11 h-11 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center">
            <AlertTriangle className="w-5 h-5" />
          </div>
        </div>

        <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm flex items-center justify-between">
          <div>
            <p className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider mb-1">
              Emails Sent
            </p>
            <p className="text-2xl font-extrabold text-[#0B162C] font-mono">
              {loading ? '...' : sentEmailsCount}
            </p>
          </div>
          <div className="w-11 h-11 rounded-xl bg-slate-100 text-[#0B162C] flex items-center justify-center">
            <Mail className="w-5 h-5" />
          </div>
        </div>
      </div>

      {/* Recent Verifications Feed */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
        <div className="p-5 border-b border-slate-100 flex items-center justify-between">
          <div>
            <h3 className="font-bold text-slate-900 text-base">Recent Verifications</h3>
            <p className="text-xs text-slate-500">
              Live database records from verification reports and video analyses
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
            <h4 className="font-semibold text-slate-800 text-sm mb-1">No verifications recorded yet</h4>
            <p className="text-xs text-slate-500 max-w-sm mx-auto mb-4">
              Run a live package verification or explore the four prepared demo scenarios.
            </p>
            <div className="flex justify-center gap-3">
              <Link
                to="/verify"
                className="inline-flex items-center gap-2 px-4 py-2 bg-blue-600 text-white rounded-xl text-xs font-semibold hover:bg-blue-700"
              >
                <PlusCircle className="w-4 h-4" />
                <span>Start Verification</span>
              </Link>
              <Link
                to="/demo"
                className="inline-flex items-center gap-2 px-4 py-2 bg-slate-100 text-slate-800 rounded-xl text-xs font-semibold hover:bg-slate-200"
              >
                <FlaskConical className="w-4 h-4 text-blue-600" />
                <span>Open Demo Scenarios</span>
              </Link>
            </div>
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {videoAnalyses.slice(0, 5).map((v) => (
              <div
                key={v.video_id}
                onClick={() => navigate(`/evidence/${v.video_id}`, { state: { analysis: v } })}
                className="p-4 hover:bg-slate-50 cursor-pointer flex items-center justify-between gap-4 transition-colors"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-10 h-10 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center shrink-0">
                    <Film className="w-5 h-5" />
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="font-semibold text-slate-900 text-sm truncate">
                        {v.order_id ? `Order #${v.order_id}` : `Video Analysis ${v.video_id.slice(0, 8)}`}
                      </span>
                      <StatusBadge status={v.verification?.overall_result || 'COMPLETED'} />
                    </div>
                    <p className="text-xs text-slate-500 truncate mt-0.5">
                      {v.selected_frames} frames • {v.duration_seconds}s • Evidence Confidence:{' '}
                      {Math.round(((v.verification?.evidence_confidence ?? v.verification?.video_evidence_quality_score) || 0) * 100)}%
                    </p>
                  </div>
                </div>
                <span className="inline-flex items-center gap-1 text-xs font-semibold text-blue-600 shrink-0">
                  <Eye className="w-3.5 h-3.5" />
                  <span>Inspect</span>
                </span>
              </div>
            ))}

            {reports.slice(0, 5).map((r) => (
              <div
                key={r.report_id}
                onClick={() => navigate(`/reports/${r.report_id}`)}
                className="p-4 hover:bg-slate-50 cursor-pointer flex items-center justify-between gap-4 transition-colors"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-10 h-10 rounded-xl bg-slate-100 text-slate-700 flex items-center justify-center shrink-0">
                    <FileText className="w-5 h-5" />
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="font-semibold text-slate-900 text-sm truncate">
                        Report #{r.report_id.slice(0, 8)}
                      </span>
                      <StatusBadge status={r.final_decision || 'COMPLETED'} />
                    </div>
                    <p className="text-xs text-slate-500 truncate mt-0.5">
                      Order: {r.order_id || 'N/A'} • {new Date(r.created_at).toLocaleString()}
                    </p>
                  </div>
                </div>
                <span className="inline-flex items-center gap-1 text-xs font-semibold text-blue-600 shrink-0">
                  <Eye className="w-3.5 h-3.5" />
                  <span>View Report</span>
                </span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
