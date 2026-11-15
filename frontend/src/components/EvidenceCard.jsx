import React from 'react';
import { Clock, Play, AlertCircle, ScanBarcode, AlignLeft, Eye } from 'lucide-react';
import CategoryBadge from './CategoryBadge';
import BoundingBoxOverlay from './BoundingBoxOverlay';
import ConfidenceMeter from './ConfidenceMeter';
import { verificationApi } from '../api/verificationApi';

export default function EvidenceCard({
  evidence,
  onSeek,
  onViewLarge,
  className = '',
}) {
  if (!evidence) return null;

  const imageUrl = verificationApi.getMediaUrl(evidence.image_path);
  const formattedTime = `${Math.floor(evidence.timestamp_seconds / 60)}:${(evidence.timestamp_seconds % 60).toFixed(1).padStart(4, '0')}s`;

  return (
    <div className={`bg-white rounded-xl border border-slate-200 shadow-sm hover:shadow-md transition-all duration-200 overflow-hidden flex flex-col ${className}`}>
      {/* Frame Visual with Detections */}
      <div className="relative group bg-slate-900 aspect-video flex items-center justify-center">
        <BoundingBoxOverlay
          src={imageUrl}
          alt={`Frame at ${formattedTime}`}
          detections={evidence.detections || []}
          className="w-full h-full"
        />

        {/* Floating action overlay */}
        <div className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center gap-3">
          {onSeek && (
            <button
              onClick={() => onSeek(evidence.timestamp_seconds)}
              className="px-3 py-1.5 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-xs font-medium flex items-center gap-1.5 shadow-lg transition-transform transform active:scale-95"
            >
              <Play className="w-3.5 h-3.5 fill-current" />
              Seek Video
            </button>
          )}
          {onViewLarge && (
            <button
              onClick={() => onViewLarge(evidence)}
              className="px-3 py-1.5 bg-slate-800/90 hover:bg-slate-900 text-white rounded-lg text-xs font-medium flex items-center gap-1.5 shadow-lg transition-transform transform active:scale-95"
            >
              <Eye className="w-3.5 h-3.5" />
              Inspect
            </button>
          )}
        </div>

        {/* Timestamp pill */}
        <div className="absolute top-2.5 left-2.5 bg-slate-900/80 backdrop-blur-sm text-white text-xs px-2 py-0.5 rounded-md font-mono flex items-center gap-1 shadow">
          <Clock className="w-3 h-3 text-slate-300" />
          <span>{formattedTime}</span>
        </div>

        {/* Frame index pill */}
        <div className="absolute top-2.5 right-2.5 bg-slate-900/80 backdrop-blur-sm text-slate-300 text-xs px-2 py-0.5 rounded-md font-mono shadow">
          #{evidence.frame_number}
        </div>
      </div>

      {/* Card Content */}
      <div className="p-4 flex-1 flex flex-col justify-between">
        <div>
          {/* Category & Status */}
          <div className="flex items-center justify-between gap-2 mb-3">
            <CategoryBadge category={evidence.category} />
            <span className="text-xs font-mono text-slate-400">
              {evidence.frame_id}
            </span>
          </div>

          {/* Relevance & Quality Meters */}
          <div className="space-y-2 mb-3 bg-slate-50 p-2.5 rounded-lg border border-slate-100">
            <ConfidenceMeter
              value={evidence.relevance_score}
              label="Evidence Relevance"
            />
            <div className="flex justify-between items-center text-xs text-slate-500 pt-1 border-t border-slate-200/60 font-mono">
              <span>Sharpness: {evidence.sharpness?.toFixed(1) || '0.0'}</span>
              <span>Quality: {Math.round((evidence.quality_score || 0) * 100)}%</span>
            </div>
          </div>

          {/* Barcode found */}
          {evidence.barcode_detected && (
            <div className="mb-2 p-2 bg-indigo-50 border border-indigo-200 rounded-md text-xs text-indigo-900 flex items-start gap-1.5">
              <ScanBarcode className="w-3.5 h-3.5 text-indigo-600 mt-0.5 shrink-0" />
              <div>
                <span className="font-semibold">Barcode:</span>{' '}
                <span className="font-mono">{evidence.barcode_detected}</span>
              </div>
            </div>
          )}

          {/* OCR text snippet */}
          {evidence.ocr_text && evidence.ocr_text.length > 0 && (
            <div className="mb-2 p-2 bg-slate-50 border border-slate-200 rounded-md text-xs text-slate-700">
              <div className="font-semibold text-slate-600 flex items-center gap-1 mb-1">
                <AlignLeft className="w-3 h-3 text-slate-400" />
                <span>Extracted OCR:</span>
              </div>
              <p className="line-clamp-2 text-slate-800 font-mono text-[11px]">
                {evidence.ocr_text.join(' | ')}
              </p>
            </div>
          )}

          {/* Detected Objects Pills */}
          {evidence.detections && evidence.detections.length > 0 && (
            <div className="mb-2">
              <span className="text-[11px] font-medium text-slate-500 uppercase tracking-wider block mb-1">
                Detected Objects ({evidence.detections.length}):
              </span>
              <div className="flex flex-wrap gap-1">
                {evidence.detections.map((det, dIdx) => (
                  <span
                    key={dIdx}
                    className="inline-flex items-center px-2 py-0.5 rounded text-[11px] font-medium bg-blue-50 text-blue-700 border border-blue-200"
                  >
                    {det.label} {det.score ? `(${(det.score * 100).toFixed(0)}%)` : ''}
                  </span>
                ))}
              </div>
            </div>
          )}

          {/* Warnings */}
          {evidence.warnings && evidence.warnings.length > 0 && (
            <div className="space-y-1 mt-2">
              {evidence.warnings.map((warn, wIdx) => (
                <div
                  key={wIdx}
                  className="flex items-center gap-1.5 text-xs text-amber-700 bg-amber-50/80 px-2 py-1 rounded border border-amber-200/80"
                >
                  <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                  <span>{warn}</span>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Footer Seek button */}
        {onSeek && (
          <button
            onClick={() => onSeek(evidence.timestamp_seconds)}
            className="w-full mt-3 py-1.5 px-3 bg-slate-100 hover:bg-blue-50 hover:text-blue-700 text-slate-700 border border-slate-200 hover:border-blue-300 rounded-lg text-xs font-medium flex items-center justify-center gap-1.5 transition-colors"
          >
            <Play className="w-3 h-3 fill-current text-blue-600" />
            <span>Seek Video to {formattedTime}</span>
          </button>
        )}
      </div>
    </div>
  );
}
