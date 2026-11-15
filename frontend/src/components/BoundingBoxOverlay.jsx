import React, { useState, useRef } from 'react';

export default function BoundingBoxOverlay({ src, alt = 'Frame', detections = [], className = '' }) {
  const [imgDims, setImgDims] = useState({ width: 0, height: 0 });
  const imgRef = useRef(null);

  const handleImageLoad = (e) => {
    const { naturalWidth, naturalHeight } = e.target;
    if (naturalWidth && naturalHeight) {
      setImgDims({ width: naturalWidth, height: naturalHeight });
    }
  };

  return (
    <div className={`relative inline-block w-full overflow-hidden rounded-lg bg-slate-900 ${className}`}>
      <img
        ref={imgRef}
        src={src}
        alt={alt}
        onLoad={handleImageLoad}
        className="w-full h-auto block object-contain max-h-[460px] mx-auto"
        loading="lazy"
      />

      {imgDims.width > 0 && detections && detections.length > 0 && (
        <svg
          className="absolute inset-0 w-full h-full pointer-events-none"
          viewBox={`0 0 ${imgDims.width} ${imgDims.height}`}
          preserveAspectRatio="xMidYMid meet"
        >
          {detections.map((det, idx) => {
            if (!det.bounding_box || det.bounding_box.length < 4) return null;
            const [x1, y1, x2, y2] = det.bounding_box;
            const width = Math.max(0, x2 - x1);
            const height = Math.max(0, y2 - y1);
            const label = det.label || 'Object';
            const score = det.score ? Math.round(det.score * 100) : null;
            const refSim = det.reference_similarity ? ` | Sim: ${det.reference_similarity.toFixed(2)}` : '';

            return (
              <g key={idx} className="transition-opacity duration-300">
                <rect
                  x={x1}
                  y={y1}
                  width={width}
                  height={height}
                  fill="rgba(59, 130, 246, 0.15)"
                  stroke="#3b82f6"
                  strokeWidth="3"
                  rx="4"
                />
                <rect
                  x={x1}
                  y={Math.max(0, y1 - 22)}
                  width={Math.max(80, label.length * 10 + 35)}
                  height="22"
                  fill="#1d4ed8"
                  rx="3"
                />
                <text
                  x={x1 + 6}
                  y={Math.max(14, y1 - 6)}
                  fill="#ffffff"
                  fontSize="12"
                  fontWeight="bold"
                  fontFamily="sans-serif"
                >
                  {label} {score ? `${score}%` : ''}{refSim}
                </text>
              </g>
            );
          })}
        </svg>
      )}
    </div>
  );
}
