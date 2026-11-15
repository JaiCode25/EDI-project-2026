import React, { useRef, useState, useImperativeHandle, forwardRef, useEffect } from 'react';
import { Play, Pause, Volume2, VolumeX, Maximize, Clock, Film } from 'lucide-react';
import { verificationApi } from '../api/verificationApi';

const CATEGORY_COLORS = {
  SHIPPING_LABEL: 'bg-indigo-500 hover:bg-indigo-600',
  PACKAGE_CONDITION: 'bg-amber-500 hover:bg-amber-600',
  UNBOXING_CONTINUITY: 'bg-sky-500 hover:bg-sky-600',
  PRODUCT_IDENTITY: 'bg-emerald-500 hover:bg-emerald-600',
  QUANTITY: 'bg-purple-500 hover:bg-purple-600',
  PRODUCT_CONDITION: 'bg-rose-500 hover:bg-rose-600',
};

const VideoPlayerWithTimeline = forwardRef(function VideoPlayerWithTimeline(
  { videoSrc, evidenceList = [], activeTimestamp = null, className = '' },
  ref
) {
  const videoRef = useRef(null);
  const containerRef = useRef(null);

  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [isMuted, setIsMuted] = useState(false);
  const [hoveredEvidence, setHoveredEvidence] = useState(null);

  // Expose imperative seek method
  useImperativeHandle(ref, () => ({
    seekTo(seconds) {
      if (videoRef.current) {
        videoRef.current.currentTime = Math.max(0, Math.min(seconds, duration || 9999));
        videoRef.current.play().catch(() => {});
        setIsPlaying(true);
      }
    },
    getCurrentTime() {
      return videoRef.current ? videoRef.current.currentTime : 0;
    },
  }));

  // Handle external active timestamp change
  useEffect(() => {
    if (activeTimestamp !== null && activeTimestamp !== undefined && videoRef.current) {
      videoRef.current.currentTime = activeTimestamp;
    }
  }, [activeTimestamp]);

  const togglePlay = () => {
    if (!videoRef.current) return;
    if (isPlaying) {
      videoRef.current.pause();
    } else {
      videoRef.current.play().catch(() => {});
    }
    setIsPlaying(!isPlaying);
  };

  const handleTimeUpdate = () => {
    if (videoRef.current) {
      setCurrentTime(videoRef.current.currentTime);
    }
  };

  const handleLoadedMetadata = () => {
    if (videoRef.current) {
      setDuration(videoRef.current.duration);
    }
  };

  const toggleMute = () => {
    if (videoRef.current) {
      videoRef.current.muted = !isMuted;
      setIsMuted(!isMuted);
    }
  };

  const toggleFullscreen = () => {
    if (!containerRef.current) return;
    if (document.fullscreenElement) {
      document.exitFullscreen();
    } else {
      containerRef.current.requestFullscreen();
    }
  };

  const handleTimelineClick = (e) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const clickRatio = (e.clientX - rect.left) / rect.width;
    const newTime = clickRatio * (duration || 1);
    if (videoRef.current) {
      videoRef.current.currentTime = newTime;
    }
  };

  const formatTime = (seconds) => {
    const m = Math.floor(seconds / 60);
    const s = Math.floor(seconds % 60);
    const ms = Math.floor((seconds % 1) * 10);
    return `${m}:${s.toString().padStart(2, '0')}.${ms}s`;
  };

  return (
    <div
      ref={containerRef}
      className={`bg-slate-900 rounded-xl overflow-hidden border border-slate-800 shadow-xl flex flex-col ${className}`}
    >
      {/* Video Viewport */}
      <div className="relative aspect-video bg-black flex items-center justify-center group">
        <video
          ref={videoRef}
          src={videoSrc}
          onTimeUpdate={handleTimeUpdate}
          onLoadedMetadata={handleLoadedMetadata}
          onPlay={() => setIsPlaying(true)}
          onPause={() => setIsPlaying(false)}
          className="w-full h-full object-contain cursor-pointer"
          onClick={togglePlay}
          playsInline
        />

        {/* Center play icon on pause */}
        {!isPlaying && (
          <button
            onClick={togglePlay}
            className="absolute inset-0 m-auto w-16 h-16 rounded-full bg-blue-600/90 text-white flex items-center justify-center shadow-2xl hover:scale-105 transition-transform"
          >
            <Play className="w-8 h-8 fill-current ml-1" />
          </button>
        )}
      </div>

      {/* Interactive Evidence Timeline Bar */}
      <div className="bg-slate-950 px-4 py-3 border-t border-slate-800/80">
        <div className="flex items-center justify-between text-xs text-slate-400 mb-2 font-mono">
          <div className="flex items-center gap-1.5 text-slate-300">
            <Clock className="w-3.5 h-3.5 text-blue-400" />
            <span>{formatTime(currentTime)}</span>
            <span>/</span>
            <span className="text-slate-500">{formatTime(duration)}</span>
          </div>

          <div className="flex items-center gap-1.5 text-slate-400">
            <Film className="w-3.5 h-3.5 text-slate-400" />
            <span>{evidenceList.length} Extracted Frames</span>
          </div>
        </div>

        {/* Progress Bar & Clickable Markers */}
        <div
          onClick={handleTimelineClick}
          className="relative w-full h-4 bg-slate-800 rounded-full cursor-pointer group flex items-center"
        >
          {/* Progress fill */}
          <div
            className="h-2 bg-blue-500 rounded-full pointer-events-none"
            style={{ width: `${duration > 0 ? (currentTime / duration) * 100 : 0}%` }}
          />

          {/* Interactive Evidence Markers */}
          {duration > 0 &&
            evidenceList.map((ev, idx) => {
              const posPercent = (ev.timestamp_seconds / duration) * 100;
              const colorClass = CATEGORY_COLORS[ev.category] || 'bg-blue-400';
              const isCurrent = Math.abs(currentTime - ev.timestamp_seconds) < 0.6;

              return (
                <div
                  key={idx}
                  onClick={(e) => {
                    e.stopPropagation();
                    if (videoRef.current) {
                      videoRef.current.currentTime = ev.timestamp_seconds;
                    }
                  }}
                  onMouseEnter={() => setHoveredEvidence(ev)}
                  onMouseLeave={() => setHoveredEvidence(null)}
                  className={`absolute top-0 bottom-0 my-auto h-4 w-2 rounded-sm cursor-pointer transition-all transform hover:scale-125 z-10 ${colorClass} ${
                    isCurrent ? 'ring-2 ring-white scale-125 z-20' : 'opacity-85'
                  }`}
                  style={{ left: `calc(${posPercent}% - 4px)` }}
                />
              );
            })}
        </div>

        {/* Hover Tooltip Preview */}
        {hoveredEvidence && (
          <div className="mt-2 p-2 bg-slate-900 border border-slate-700 rounded-lg flex items-center gap-3 text-xs text-white shadow-lg animate-in fade-in">
            <img
              src={verificationApi.getMediaUrl(hoveredEvidence.image_path)}
              alt="Frame"
              className="w-14 h-9 object-cover rounded bg-black shrink-0"
            />
            <div className="flex-1 min-w-0">
              <div className="flex items-center gap-2">
                <span className="font-semibold text-blue-400">
                  {hoveredEvidence.category}
                </span>
                <span className="font-mono text-slate-400">
                  {formatTime(hoveredEvidence.timestamp_seconds)}
                </span>
              </div>
              <p className="text-slate-300 truncate">
                Frame #{hoveredEvidence.frame_number} | Relevance: {Math.round((hoveredEvidence.relevance_score || 0) * 100)}%
              </p>
            </div>
          </div>
        )}

        {/* Bottom Media Controls */}
        <div className="flex items-center justify-between mt-3 text-slate-300">
          <div className="flex items-center gap-3">
            <button
              onClick={togglePlay}
              className="p-1.5 hover:bg-slate-800 rounded-md transition-colors text-white"
            >
              {isPlaying ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4 fill-current" />}
            </button>
            <button
              onClick={toggleMute}
              className="p-1.5 hover:bg-slate-800 rounded-md transition-colors"
            >
              {isMuted ? <VolumeX className="w-4 h-4 text-rose-400" /> : <Volume2 className="w-4 h-4" />}
            </button>
          </div>

          {/* Category legend */}
          <div className="hidden md:flex items-center gap-3 text-[11px] text-slate-400 font-medium">
            <div className="flex items-center gap-1">
              <span className="w-2 h-2 rounded-full bg-indigo-500" />
              <span>Label</span>
            </div>
            <div className="flex items-center gap-1">
              <span className="w-2 h-2 rounded-full bg-amber-500" />
              <span>Package</span>
            </div>
            <div className="flex items-center gap-1">
              <span className="w-2 h-2 rounded-full bg-sky-500" />
              <span>Unboxing</span>
            </div>
            <div className="flex items-center gap-1">
              <span className="w-2 h-2 rounded-full bg-emerald-500" />
              <span>Product</span>
            </div>
            <div className="flex items-center gap-1">
              <span className="w-2 h-2 rounded-full bg-purple-500" />
              <span>Quantity</span>
            </div>
            <div className="flex items-center gap-1">
              <span className="w-2 h-2 rounded-full bg-rose-500" />
              <span>Damage</span>
            </div>
          </div>

          <button
            onClick={toggleFullscreen}
            className="p-1.5 hover:bg-slate-800 rounded-md transition-colors"
          >
            <Maximize className="w-4 h-4" />
          </button>
        </div>
      </div>
    </div>
  );
});

export default VideoPlayerWithTimeline;
