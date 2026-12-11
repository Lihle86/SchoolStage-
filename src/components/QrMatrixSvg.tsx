import React from 'react';
import { QrCode } from 'lucide-react';

// Deterministic 21x21 QR-like SVG matrix based on a seed string
export function buildQrMatrix(seedStr: string): boolean[][] {
  const size = 21;
  const grid: boolean[][] = Array.from({ length: size }, () => Array(size).fill(false));

  const placeFinder = (r0: number, c0: number) => {
    for (let r = 0; r < 7; r++) {
      for (let c = 0; c < 7; c++) {
        const isBorder = r === 0 || r === 6 || c === 0 || c === 6;
        const isCenter = r >= 2 && r <= 4 && c >= 2 && c <= 4;
        grid[r0 + r][c0 + c] = isBorder || isCenter;
      }
    }
  };

  placeFinder(0, 0);
  placeFinder(0, size - 7);
  placeFinder(size - 7, 0);

  let hash = 2166136261;
  for (let i = 0; i < seedStr.length; i++) {
    hash ^= seedStr.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }

  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      const inTopLeft = r < 8 && c < 8;
      const inTopRight = r < 8 && c >= size - 8;
      const inBottomLeft = r >= size - 8 && c < 8;
      if (inTopLeft || inTopRight || inBottomLeft) continue;

      if (r === 6 || c === 6) {
        grid[r][c] = (r + c) % 2 === 0;
        continue;
      }

      hash ^= (r * 31 + c * 17) & 0xff;
      hash = Math.imul(hash, 16777619);
      grid[r][c] = ((hash >>> 3) & 1) === 1;
    }
  }
  return grid;
}

interface QrMatrixSvgProps {
  seed: string;
  sizeClass?: string;
  ariaLabel?: string;
}

export const QrMatrixSvg: React.FC<QrMatrixSvgProps> = ({
  seed,
  sizeClass = 'w-44 h-44',
  ariaLabel,
}) => {
  const matrix = buildQrMatrix(seed);

  return (
    <div className="relative bg-white p-3 rounded-xl border border-slate-200 inline-block">
      <svg
        viewBox="0 0 21 21"
        className={sizeClass}
        shapeRendering="crispEdges"
        role="img"
        aria-label={ariaLabel || `QR Code for ${seed}`}
      >
        <rect width="21" height="21" fill="#FFFFFF" />
        {matrix.map((row, r) =>
          row.map((on, c) =>
            on ? <rect key={`${r}-${c}`} x={c} y={r} width="1" height="1" fill="#0E1F3D" /> : null
          )
        )}
      </svg>
      <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
        <div className="w-8 h-8 rounded-lg bg-[#0E1F3D] border-2 border-[#D4AF37] flex items-center justify-center shadow">
          <QrCode className="w-4 h-4 text-[#D4AF37]" />
        </div>
      </div>
    </div>
  );
};
