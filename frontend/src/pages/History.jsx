import React, { useState, useEffect } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import {
  History as HistoryIcon,
  Search,
  Filter,
  Film,
  FileText,
  Eye,
  ArrowRight,
  ShieldCheck,
  RefreshCw,
  PlusCircle,
} from 'lucide-react';
import { verificationApi } from '../api/verificationApi';
import StatusBadge from '../components/StatusBadge';

export default function History() {
  const navigate = useNavigate();
  const [reports, setReports] = useState([]);
  const [videoAnalyses, setVideoAnalyses] = useState([]);
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');
  const [filterType, setFilterType] = useState('ALL'); // 'ALL' | 'VIDEO' | 'REPORT'

  const loadData = async () => {
    setLoading(true);
    try {
      const [reps, vids] = await Promise.all([
        verificationApi.getReports(),
        verificationApi.listVideoEvidence(),
      ]);
      setReports(reps);
      setVideoAnalyses(vids);
    } catch (err) {
      console.error('Failed to load history', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  // Combine history records
  const allRecords = [
    ...videoAnalyses.map((v) => ({
      id: v.video_id,
      kind: 'VIDEO',
      orderId: v.order_id || 'Direct Video',
      platform: v.expected_platform || 'N/A',
      productName: v.expected_product_name || 'Retail Product',
      status: v.verification?.overall_result || 'COMPLETED',
      date: new Date(v.created_at || Date.now()),
      raw: v,
    })),
    ...reports.map((r) => ({
      id: r.report_id,
      kind: 'REPORT',
      orderId: r.order_id || 'N/A',
      platform: r.platform || 'General',
      productName: r.customer_product_name || 'Retail Merchandise',
      status: r.final_decision || 'VERIFIED',
      date: new Date(r.created_at || Date.now()),
      raw: r,
    })),
  ].sort((a, b) => b.date - a.date);

  // Filter records
  const filteredRecords = allRecords.filter((rec) => {
    if (filterType !== 'ALL' && rec.kind !== filterType) return false;
    if (searchTerm.trim() !== '') {
      const term = searchTerm.toLowerCase();
      return (
        rec.id.toLowerCase().includes(term) ||
        rec.orderId.toLowerCase().includes(term) ||
        rec.platform.toLowerCase().includes(term) ||
        rec.productName.toLowerCase().includes(term) ||
        rec.status.toLowerCase().includes(term)
      );
    }
    return true;
  });

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-sm flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center">
            <HistoryIcon className="w-5 h-5" />
          </div>
          <div>
            <h1 className="text-lg font-bold text-slate-900">Verification History</h1>
            <p className="text-xs text-slate-500">
              Audit log of completed unboxing video analyses and generated verification reports
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={loadData}
            disabled={loading}
            className="p-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg text-xs font-semibold transition-colors"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          </button>
          <Link
            to="/verify"
            className="inline-flex items-center gap-1.5 px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-xs font-semibold shadow-sm transition-all"
          >
            <PlusCircle className="w-3.5 h-3.5" />
            <span>New Verification</span>
          </Link>
        </div>
      </div>

      {/* Search & Type Filter Bar */}
      <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-sm flex flex-col sm:flex-row gap-3 items-center justify-between">
        <div className="relative w-full sm:w-96">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-0 bottom-0 my-auto pointer-events-none" />
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Search by Order ID, Video ID, product, or status..."
            className="w-full pl-9 pr-4 py-2 bg-slate-50 border border-slate-200 rounded-lg text-xs text-slate-800 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
          />
        </div>

        <div className="flex items-center gap-1.5 bg-slate-100 p-1 rounded-lg text-xs font-medium self-stretch sm:self-auto">
          <button
            onClick={() => setFilterType('ALL')}
            className={`px-3 py-1.5 rounded-md transition-colors ${
              filterType === 'ALL' ? 'bg-white text-slate-900 font-semibold shadow-sm' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            All ({allRecords.length})
          </button>
          <button
            onClick={() => setFilterType('VIDEO')}
            className={`px-3 py-1.5 rounded-md transition-colors ${
              filterType === 'VIDEO' ? 'bg-white text-blue-700 font-semibold shadow-sm' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Videos ({videoAnalyses.length})
          </button>
          <button
            onClick={() => setFilterType('REPORT')}
            className={`px-3 py-1.5 rounded-md transition-colors ${
              filterType === 'REPORT' ? 'bg-white text-purple-700 font-semibold shadow-sm' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Reports ({reports.length})
          </button>
        </div>
      </div>

      {/* History Table */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
        {loading ? (
          <div className="p-12 text-center text-slate-400 text-xs">Loading records...</div>
        ) : filteredRecords.length === 0 ? (
          <div className="p-12 text-center">
            <HistoryIcon className="w-8 h-8 text-slate-300 mx-auto mb-2" />
            <h4 className="font-semibold text-slate-700 text-sm">No verification records found</h4>
            <p className="text-xs text-slate-400 mt-1 max-w-sm mx-auto">
              Run an unboxing video or label analysis to populate verification history.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 text-slate-500 font-semibold uppercase tracking-wider border-b border-slate-200">
                <tr>
                  <th className="px-5 py-3.5">Record ID</th>
                  <th className="px-5 py-3.5">Type</th>
                  <th className="px-5 py-3.5">Order / Product</th>
                  <th className="px-5 py-3.5">Platform</th>
                  <th className="px-5 py-3.5">Result Status</th>
                  <th className="px-5 py-3.5">Created Date</th>
                  <th className="px-5 py-3.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredRecords.map((rec) => (
                  <tr key={rec.id} className="hover:bg-slate-50/80 transition-colors">
                    <td className="px-5 py-3.5 font-mono font-medium text-slate-900">
                      {rec.id.substring(0, 12)}...
                    </td>
                    <td className="px-5 py-3.5">
                      {rec.kind === 'VIDEO' ? (
                        <span className="inline-flex items-center gap-1 text-blue-700 bg-blue-50 px-2.5 py-0.5 rounded-full text-[11px] font-medium border border-blue-200">
                          <Film className="w-3 h-3" />
                          <span>Video Evidence</span>
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-purple-700 bg-purple-50 px-2.5 py-0.5 rounded-full text-[11px] font-medium border border-purple-200">
                          <FileText className="w-3 h-3" />
                          <span>Report</span>
                        </span>
                      )}
                    </td>
                    <td className="px-5 py-3.5 max-w-xs">
                      <span className="font-semibold text-slate-900 block truncate">{rec.orderId}</span>
                      <span className="text-slate-400 text-[11px] block truncate">{rec.productName}</span>
                    </td>
                    <td className="px-5 py-3.5 uppercase font-medium text-slate-700">
                      {rec.platform}
                    </td>
                    <td className="px-5 py-3.5">
                      <StatusBadge status={rec.status} />
                    </td>
                    <td className="px-5 py-3.5 text-slate-500 font-mono">
                      {rec.date.toLocaleDateString()} {rec.date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                    </td>
                    <td className="px-5 py-3.5 text-right space-x-2">
                      {rec.kind === 'VIDEO' ? (
                        <>
                          <button
                            onClick={() => navigate('/evidence', { state: { analysis: rec.raw } })}
                            className="inline-flex items-center gap-1 px-3 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg font-medium transition-colors"
                          >
                            <Film className="w-3 h-3" />
                            <span>Evidence</span>
                          </button>
                          <button
                            onClick={() => navigate('/results', { state: { analysis: rec.raw } })}
                            className="inline-flex items-center gap-1 px-3 py-1.5 bg-blue-50 hover:bg-blue-100 text-blue-700 rounded-lg font-medium transition-colors"
                          >
                            <Eye className="w-3 h-3" />
                            <span>Results</span>
                          </button>
                        </>
                      ) : (
                        <button
                          onClick={() => navigate(`/reports/${rec.id}`, { state: { report: rec.raw } })}
                          className="inline-flex items-center gap-1 px-3 py-1.5 bg-purple-50 hover:bg-purple-100 text-purple-700 rounded-lg font-medium transition-colors"
                        >
                          <FileText className="w-3 h-3" />
                          <span>View Report</span>
                        </button>
                      )}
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
