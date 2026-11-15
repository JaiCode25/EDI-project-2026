import React, { useState, useEffect } from 'react';
import { useParams, useLocation, useNavigate, Link } from 'react-router-dom';
import {
  FileText,
  ShieldCheck,
  Download,
  ExternalLink,
  Printer,
  AlertTriangle,
  ArrowLeft,
  Package,
  Layers,
  CheckCircle2,
  XCircle,
  HelpCircle,
  Clock,
  Sparkles,
} from 'lucide-react';
import { verificationApi } from '../api/verificationApi';
import StatusBadge from '../components/StatusBadge';

export default function ReportView() {
  const { reportId } = useParams();
  const location = useLocation();
  const navigate = useNavigate();

  const [report, setReport] = useState(location.state?.report || null);
  const [loading, setLoading] = useState(!report);
  const [error, setError] = useState(null);
  const [activeTab, setActiveTab] = useState('summary'); // 'summary' | 'html'

  useEffect(() => {
    if (!report && reportId) {
      const loadReport = async () => {
        setLoading(true);
        setError(null);
        try {
          const res = await verificationApi.getReport(reportId);
          setReport(res);
        } catch (err) {
          setError(err.message || 'Report not found');
        } finally {
          setLoading(false);
        }
      };
      loadReport();
    }
  }, [reportId, report]);

  if (loading) {
    return (
      <div className="py-24 text-center">
        <div className="w-10 h-10 border-4 border-blue-600 border-t-transparent rounded-full animate-spin mx-auto mb-4" />
        <h3 className="font-bold text-slate-800 text-base">Loading Verification Report...</h3>
      </div>
    );
  }

  if (error || !report) {
    return (
      <div className="bg-white rounded-xl border border-slate-200 p-12 text-center max-w-lg mx-auto space-y-4">
        <div className="w-12 h-12 rounded-full bg-rose-50 text-rose-600 flex items-center justify-center mx-auto">
          <AlertTriangle className="w-6 h-6" />
        </div>
        <h3 className="text-lg font-bold text-slate-900">Verification Report Unavailable</h3>
        <p className="text-xs text-slate-500">{error || 'No report found with the specified ID.'}</p>
        <Link
          to="/"
          className="inline-flex items-center gap-2 px-4 py-2 bg-slate-100 text-slate-700 rounded-lg text-xs font-semibold hover:bg-slate-200"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>Back to Dashboard</span>
        </Link>
      </div>
    );
  }

  const htmlUrl = verificationApi.getReportHtmlUrl(report.report_id);

  return (
    <div className="max-w-5xl mx-auto space-y-6 animate-in fade-in">
      {/* Top Controls Header */}
      <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-sm flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-purple-50 text-purple-600 flex items-center justify-center">
            <FileText className="w-6 h-6" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-lg font-bold text-slate-900">
                Official Verification Report
              </h1>
              <StatusBadge status={report.final_decision} />
            </div>
            <p className="text-xs text-slate-500 font-mono">
              Report #{report.report_id} | Created {new Date(report.created_at).toLocaleString()}
            </p>
          </div>
        </div>

        {/* Action Tabs & Buttons */}
        <div className="flex items-center gap-2">
          <div className="bg-slate-100 p-1 rounded-lg flex items-center text-xs font-semibold">
            <button
              onClick={() => setActiveTab('summary')}
              className={`px-3 py-1.5 rounded-md transition-colors ${
                activeTab === 'summary' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Structured Summary
            </button>
            <button
              onClick={() => setActiveTab('html')}
              className={`px-3 py-1.5 rounded-md transition-colors ${
                activeTab === 'html' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Interactive HTML Document
            </button>
          </div>

          <a
            href={htmlUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 px-3 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg text-xs font-semibold transition-colors"
          >
            <ExternalLink className="w-3.5 h-3.5" />
            <span>Open in Tab</span>
          </a>

          <button
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 px-3 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-xs font-semibold shadow-sm transition-colors"
          >
            <Printer className="w-3.5 h-3.5" />
            <span>Print Report</span>
          </button>
        </div>
      </div>

      {activeTab === 'summary' ? (
        <div className="space-y-6">
          {/* Main Decision Banner */}
          <div className="bg-white rounded-xl border border-slate-200 p-6 shadow-sm space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 pb-4">
              <div>
                <span className="text-xs font-bold text-slate-400 uppercase tracking-wider block mb-1">
                  Overall Synthesis Decision
                </span>
                <div className="flex items-center gap-3">
                  <h2 className="text-2xl font-black text-slate-900">
                    {String(report.final_decision).replace(/_/g, ' ').toUpperCase()}
                  </h2>
                  <StatusBadge status={report.final_decision} />
                </div>
              </div>

              <div className="text-right">
                <span className="text-xs text-slate-400 block mb-1">Human Review Recommendation</span>
                <span className="inline-block px-3 py-1 bg-slate-100 rounded-full font-mono text-xs font-bold text-slate-800">
                  {report.human_review_recommendation}
                </span>
              </div>
            </div>

            <p className="text-sm text-slate-700 leading-relaxed font-medium bg-slate-50 p-4 rounded-xl border border-slate-100">
              {report.decision_explanation}
            </p>

            {report.warnings && report.warnings.length > 0 && (
              <div className="space-y-1.5">
                {report.warnings.map((w, idx) => (
                  <div key={idx} className="flex items-center gap-2 text-xs text-amber-800 bg-amber-50 p-2.5 rounded-lg border border-amber-200">
                    <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
                    <span>{w}</span>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Masked Customer & Order Metadata Grid */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-sm space-y-3">
              <h3 className="text-xs font-bold text-slate-700 uppercase tracking-wider border-b border-slate-100 pb-2">
                Order & Retailer Metadata
              </h3>
              <div className="space-y-2 text-xs">
                <div className="flex justify-between">
                  <span className="text-slate-400">Order ID:</span>
                  <span className="font-semibold text-slate-900 font-mono">{report.order_id || 'N/A'}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-400">Platform:</span>
                  <span className="font-semibold text-slate-800 uppercase">{report.platform || 'N/A'}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-400">Tracking / AWB:</span>
                  <span className="font-mono text-slate-800">{report.tracking_id || 'N/A'}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-400">Original File:</span>
                  <span className="text-slate-700">{report.original_filename || 'Evidence media'}</span>
                </div>
              </div>
            </div>

            <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-sm space-y-3">
              <h3 className="text-xs font-bold text-slate-700 uppercase tracking-wider border-b border-slate-100 pb-2">
                Masked Customer Privacy Protection
              </h3>
              <div className="space-y-2 text-xs">
                <div className="flex justify-between">
                  <span className="text-slate-400">Customer Name:</span>
                  <span className="font-mono text-slate-800">{report.masked_customer_name || 'N/A'}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-400">Email:</span>
                  <span className="font-mono text-slate-800">{report.masked_customer_email || 'N/A'}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-400">Address:</span>
                  <span className="font-mono text-slate-800 truncate max-w-[240px]">
                    {report.masked_delivery_address || 'N/A'}
                  </span>
                </div>
              </div>
            </div>
          </div>

          {/* Channel Statuses Matrix */}
          <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-sm">
            <h3 className="text-xs font-bold text-slate-700 uppercase tracking-wider mb-3">
              Subsystem Channel Status Matrix
            </h3>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              {Object.entries(report.channel_statuses || {}).map(([channel, stat]) => (
                <div key={channel} className="p-3 bg-slate-50 rounded-lg border border-slate-200 text-center">
                  <span className="text-[11px] text-slate-500 uppercase tracking-wider block mb-1">
                    {channel.replace(/_/g, ' ')}
                  </span>
                  <StatusBadge status={stat} className="mx-auto" />
                </div>
              ))}
            </div>
          </div>

          {/* Evidence Filenames & Timestamps */}
          {report.evidence_filenames && report.evidence_filenames.length > 0 && (
            <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-sm">
              <h3 className="text-xs font-bold text-slate-700 uppercase tracking-wider mb-2">
                Attached Supporting Evidence Files
              </h3>
              <div className="flex flex-wrap gap-2">
                {report.evidence_filenames.map((fname, idx) => (
                  <span
                    key={idx}
                    className="inline-flex items-center gap-1.5 px-3 py-1 bg-slate-100 border border-slate-200 rounded-md font-mono text-xs text-slate-700"
                  >
                    <FileText className="w-3.5 h-3.5 text-slate-400" />
                    <span>{fname}</span>
                  </span>
                ))}
              </div>
            </div>
          )}
        </div>
      ) : (
        /* Standalone Embedded HTML Document */
        <div className="bg-white rounded-xl border border-slate-200 overflow-hidden shadow-sm aspect-[1/1.4] w-full min-h-[750px]">
          <iframe
            src={htmlUrl}
            title="Interactive Verification HTML Report"
            className="w-full h-full border-none"
          />
        </div>
      )}
    </div>
  );
}
