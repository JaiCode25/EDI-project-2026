import React, { useState, useEffect, useRef } from 'react';
import { useLocation, useNavigate, useParams, Link } from 'react-router-dom';
import {
  Film,
  Filter,
  Clock,
  Layers,
  ShieldCheck,
  FileText,
  AlertCircle,
  Eye,
  CheckCircle2,
  X,
  Play,
  ArrowRight,
  Maximize2,
} from 'lucide-react';
import VideoPlayerWithTimeline from '../components/VideoPlayerWithTimeline';
import EvidenceCard from '../components/EvidenceCard';
import CategoryBadge from '../components/CategoryBadge';
import BoundingBoxOverlay from '../components/BoundingBoxOverlay';
import StatusBadge from '../components/StatusBadge';
import { verificationApi } from '../api/verificationApi';

const CATEGORIES = [
  { id: 'ALL', label: 'All Evidence' },
  { id: 'SHIPPING_LABEL', label: 'Shipping Label' },
  { id: 'PACKAGE_CONDITION', label: 'Package Condition' },
  { id: 'UNBOXING_CONTINUITY', label: 'Unboxing Continuity' },
  { id: 'PRODUCT_IDENTITY', label: 'Product Identity' },
  { id: 'QUANTITY', label: 'Quantity' },
  { id: 'PRODUCT_CONDITION', label: 'Product Condition' },
];

export default function EvidenceViewer() {
  const location = useLocation();
  const navigate = useNavigate();
  const { videoId } = useParams();
  const playerRef = useRef(null);

  const [analysis, setAnalysis] = useState(location.state?.analysis || null);
  const [videoUrl, setVideoUrl] = useState(location.state?.videoLocalUrl || null);
  const [recentVideos, setRecentVideos] = useState([]);
  const [loading, setLoading] = useState(!analysis);
  const [selectedCategory, setSelectedCategory] = useState('ALL');
  const [inspectModalFrame, setInspectModalFrame] = useState(null);

  // Load video evidence if not passed in state
  useEffect(() => {
    const loadAnalysis = async () => {
      if (videoId) {
        setLoading(true);
        try {
          const res = await verificationApi.getVideoEvidence(videoId);
          setAnalysis(res);
        } catch (err) {
          console.error(err);
        } finally {
          setLoading(false);
        }
      } else if (!analysis) {
        // Load recent video evidence records
        setLoading(true);
        try {
          const list = await verificationApi.listVideoEvidence();
          setRecentVideos(list);
          if (list.length > 0) {
            setAnalysis(list[0]);
          }
        } catch (err) {
          console.error(err);
        } finally {
          setLoading(false);
        }
      }
    };
    loadAnalysis();
  }, [videoId]);

  const handleSeek = (timestamp) => {
    if (playerRef.current) {
      playerRef.current.seekTo(timestamp);
      // Scroll smoothly to player if on mobile
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  const evidenceList = analysis?.evidence || [];

  // Filter evidence
  const filteredEvidence =
    selectedCategory === 'ALL'
      ? evidenceList
      : evidenceList.filter((e) => e.category === selectedCategory);

  // Category counts
  const getCategoryCount = (catId) => {
    if (catId === 'ALL') return evidenceList.length;
    return evidenceList.filter((e) => e.category === catId).length;
  };

  if (loading) {
    return (
      <div className="py-24 text-center">
        <div className="w-10 h-10 border-4 border-blue-600 border-t-transparent rounded-full animate-spin mx-auto mb-4" />
        <h3 className="font-bold text-slate-800 text-base">Loading AI Evidence...</h3>
        <p className="text-xs text-slate-500">Retrieving frames and neural detections from backend</p>
      </div>
    );
  }

  if (!analysis) {
    return (
      <div className="bg-white rounded-xl border border-slate-200 p-12 text-center max-w-lg mx-auto space-y-4">
        <div className="w-12 h-12 rounded-full bg-blue-50 text-blue-600 flex items-center justify-center mx-auto">
          <Film className="w-6 h-6" />
        </div>
        <h3 className="text-lg font-bold text-slate-900">No Video Evidence Selected</h3>
        <p className="text-xs text-slate-500">
          Upload an unboxing video in the New Verification workflow to generate categorized visual evidence.
        </p>
        <Link
          to="/verify"
          className="inline-flex items-center gap-2 px-5 py-2.5 bg-blue-600 text-white rounded-xl text-xs font-semibold shadow-sm hover:bg-blue-700"
        >
          <span>Start Verification</span>
        </Link>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Top Breadcrumb & Actions Bar */}
      <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-sm flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-lg bg-blue-50 text-blue-600 flex items-center justify-center font-bold">
            <Film className="w-5 h-5" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-base font-bold text-slate-900">
                AI Evidence Viewer
              </h2>
              <span className="font-mono text-xs text-slate-500 bg-slate-100 px-2 py-0.5 rounded">
                video-{analysis.video_id.substring(0, 8)}
              </span>
            </div>
            <p className="text-xs text-slate-500">
              {analysis.selected_frames} key frames extracted across {analysis.duration_seconds}s video recording
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={() => navigate('/results', { state: { analysis } })}
            className="inline-flex items-center gap-1.5 px-4 py-2 bg-blue-50 hover:bg-blue-100 text-blue-700 rounded-lg text-xs font-semibold transition-colors border border-blue-200"
          >
            <ShieldCheck className="w-4 h-4" />
            <span>View Verification Results</span>
            <ArrowRight className="w-3.5 h-3.5 ml-0.5" />
          </button>
        </div>
      </div>

      {/* Main Video Player & Metadata Section */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Video Player */}
        <div className="lg:col-span-2 space-y-3">
          <VideoPlayerWithTimeline
            ref={playerRef}
            videoSrc={videoUrl || verificationApi.getMediaUrl(`uploads/${analysis.video_id}.mp4`)}
            evidenceList={evidenceList}
          />
        </div>

        {/* Video Summary & Verification Overview */}
        <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-sm flex flex-col justify-between space-y-4">
          <div>
            <div className="flex items-center justify-between border-b border-slate-100 pb-3 mb-3">
              <span className="text-xs font-bold text-slate-700 uppercase tracking-wider">
                Overall Result
              </span>
              <StatusBadge status={analysis.verification?.overall_result || 'COMPLETED'} />
            </div>

            <div className="space-y-2.5 text-xs">
              <div className="flex justify-between py-1 border-b border-slate-50">
                <span className="text-slate-500">Duration:</span>
                <span className="font-semibold text-slate-800 font-mono">{analysis.duration_seconds}s</span>
              </div>
              <div className="flex justify-between py-1 border-b border-slate-50">
                <span className="text-slate-500">Total Frames:</span>
                <span className="font-semibold text-slate-800 font-mono">{analysis.processed_frames}</span>
              </div>
              <div className="flex justify-between py-1 border-b border-slate-50">
                <span className="text-slate-500">Selected Evidence:</span>
                <span className="font-semibold text-blue-600 font-mono">{analysis.selected_frames} frames</span>
              </div>
              <div className="flex justify-between py-1 border-b border-slate-50">
                <span className="text-slate-500">FPS / Resolution:</span>
                <span className="font-semibold text-slate-800 font-mono">{analysis.fps} fps | {analysis.resolution}</span>
              </div>
              <div className="flex justify-between py-1 border-b border-slate-50">
                <span className="text-slate-500">Detected Scenes:</span>
                <span className="font-semibold text-slate-800 font-mono">{analysis.scenes?.length || 1} scenes</span>
              </div>
              <div className="flex justify-between py-1 border-b border-slate-50">
                <span className="text-slate-500">Evidence Quality:</span>
                <span className="font-semibold text-emerald-600 font-mono">
                  {Math.round((analysis.verification?.video_evidence_quality_score || 0) * 100)}%
                </span>
              </div>
            </div>

            {/* Explanation card */}
            <div className="mt-4 p-3 bg-slate-50 border border-slate-200 rounded-lg">
              <span className="text-[11px] font-bold text-slate-600 uppercase tracking-wider block mb-1">
                AI Synthesis Summary
              </span>
              <p className="text-xs text-slate-800 leading-relaxed">
                {analysis.explanation}
              </p>
            </div>
          </div>

          <div className="text-[11px] text-slate-400 font-mono flex items-center justify-between pt-2 border-t border-slate-100">
            <span>YOLOv8 & OpenCLIP</span>
            <span>PySceneDetect 0.7.2</span>
          </div>
        </div>
      </div>

      {/* Category Filter Tabs */}
      <div className="bg-white rounded-xl border border-slate-200 p-3 shadow-sm">
        <div className="flex items-center gap-2 overflow-x-auto pb-1">
          <div className="flex items-center gap-1.5 text-xs font-bold text-slate-500 uppercase px-2 shrink-0">
            <Filter className="w-3.5 h-3.5" />
            <span>Filter:</span>
          </div>

          {CATEGORIES.map((cat) => {
            const count = getCategoryCount(cat.id);
            const isSelected = selectedCategory === cat.id;

            return (
              <button
                key={cat.id}
                onClick={() => setSelectedCategory(cat.id)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap transition-all flex items-center gap-1.5 shrink-0 ${
                  isSelected
                    ? 'bg-blue-600 text-white shadow-sm'
                    : 'bg-slate-100 hover:bg-slate-200 text-slate-700'
                }`}
              >
                <span>{cat.label}</span>
                <span
                  className={`text-[10px] px-1.5 py-0.2 rounded-full font-mono ${
                    isSelected ? 'bg-blue-800 text-white' : 'bg-slate-200 text-slate-600'
                  }`}
                >
                  {count}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Extracted Evidence Cards Grid */}
      <div className="space-y-4">
        <div className="flex items-center justify-between">
          <h3 className="font-bold text-slate-900 text-base">
            Showing {filteredEvidence.length} Evidence Frame(s)
          </h3>
          <span className="text-xs text-slate-400">
            Click any frame to jump the video player to its timestamp
          </span>
        </div>

        {filteredEvidence.length === 0 ? (
          <div className="p-12 text-center bg-white rounded-xl border border-slate-200">
            <Layers className="w-8 h-8 text-slate-300 mx-auto mb-2" />
            <p className="text-xs text-slate-500">
              No evidence frames found in category '{selectedCategory}'.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
            {filteredEvidence.map((ev) => (
              <EvidenceCard
                key={ev.frame_id}
                evidence={ev}
                onSeek={handleSeek}
                onViewLarge={(frame) => setInspectModalFrame(frame)}
              />
            ))}
          </div>
        )}
      </div>

      {/* Frame Inspection Modal / Lightbox */}
      {inspectModalFrame && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-slate-900 rounded-2xl border border-slate-800 max-w-4xl w-full overflow-hidden shadow-2xl animate-in zoom-in-95">
            <div className="p-4 border-b border-slate-800 flex items-center justify-between text-white">
              <div className="flex items-center gap-3">
                <CategoryBadge category={inspectModalFrame.category} />
                <span className="font-mono text-sm">
                  {inspectModalFrame.frame_id} @ {inspectModalFrame.timestamp_seconds}s
                </span>
              </div>
              <button
                onClick={() => setInspectModalFrame(null)}
                className="p-1 text-slate-400 hover:text-white rounded-lg"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-4 bg-black flex items-center justify-center">
              <BoundingBoxOverlay
                src={verificationApi.getMediaUrl(inspectModalFrame.image_path)}
                alt="Frame inspection"
                detections={inspectModalFrame.detections || []}
                className="w-full max-h-[70vh]"
              />
            </div>

            <div className="p-4 bg-slate-950 text-xs text-slate-300 flex flex-wrap justify-between items-center gap-3">
              <div className="flex items-center gap-4 font-mono">
                <span>Sharpness: {inspectModalFrame.sharpness?.toFixed(1)}</span>
                <span>Brightness: {inspectModalFrame.brightness?.toFixed(1)}</span>
                <span>Relevance: {Math.round((inspectModalFrame.relevance_score || 0) * 100)}%</span>
              </div>
              <button
                onClick={() => {
                  handleSeek(inspectModalFrame.timestamp_seconds);
                  setInspectModalFrame(null);
                }}
                className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg font-semibold flex items-center gap-2"
              >
                <Play className="w-3.5 h-3.5 fill-current" />
                <span>Seek Video Here</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
