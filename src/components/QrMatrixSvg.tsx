import React, { useMemo } from 'react';
import QRCode from 'qrcode';

export function buildQrMatrix(value: string): boolean[][] {
  const cleanValue = (value || 'https://schoolstages.org').trim() || 'https://schoolstages.org';
  const qr = QRCode.create(cleanValue, { errorCorrectionLevel: 'M' });
  const size = qr.modules.size;
  const grid: boolean[][] = [];
  for (let r = 0; r < size; r++) {
    const row: boolean[] = [];
    for (let c = 0; c < size; c++) {
      row.push(Boolean(qr.modules.get(r, c)));
    }
    grid.push(row);
  }
  return grid;
}

export async function exportQrCardPngDataUrl(
  url: string,
  heading = 'SchoolStage',
  subheading = 'Scan with your phone camera'
): Promise<string> {
  const qrCanvas = document.createElement('canvas');
  await QRCode.toCanvas(qrCanvas, url, {
    width: 420,
    margin: 2,
    errorCorrectionLevel: 'M',
    color: {
      dark: '#0E1F3D',
      light: '#FFFFFF',
    },
  });

  const width = 520;
  const height = 620;
  const card = document.createElement('canvas');
  card.width = width;
  card.height = height;
  const ctx = card.getContext('2d');
  if (!ctx) return qrCanvas.toDataURL('image/png');

  ctx.fillStyle = '#0E1F3D';
  ctx.fillRect(0, 0, width, height);

  ctx.strokeStyle = '#D4AF37';
  ctx.lineWidth = 6;
  ctx.strokeRect(14, 14, width - 28, height - 28);

  ctx.fillStyle = '#FFFFFF';
  ctx.font = 'bold 30px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(heading, width / 2, 66);

  ctx.fillStyle = '#D4AF37';
  ctx.font = 'bold 14px sans-serif';
  ctx.fillText('THE FLAG OF THE STUDENT', width / 2, 92);

  const qrBoxSize = 420;
  const qrX = (width - qrBoxSize) / 2;
  const qrY = 114;
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(qrX, qrY, qrBoxSize, qrBoxSize);
  ctx.drawImage(qrCanvas, qrX, qrY, qrBoxSize, qrBoxSize);

  ctx.fillStyle = '#FFFFFF';
  ctx.font = 'bold 17px sans-serif';
  ctx.fillText(subheading, width / 2, 566);

  ctx.fillStyle = '#D4AF37';
  ctx.font = '15px monospace';
  ctx.fillText(url.length > 42 ? `${url.slice(0, 39)}...` : url, width / 2, 592);

  return card.toDataURL('image/png');
}

interface QrMatrixSvgProps {
  seed: string;
  sizeClass?: string;
  ariaLabel?: string;
}

export const QrMatrixSvg: React.FC<QrMatrixSvgProps> = ({
  seed,
  sizeClass = 'w-48 h-48',
  ariaLabel,
}) => {
  const matrix = useMemo(() => buildQrMatrix(seed), [seed]);
  const size = matrix.length;
  const quiet = 2;
  const viewSize = size + quiet * 2;

  return (
    <div className="relative bg-white p-3 rounded-2xl border border-slate-200 inline-block shadow-sm">
      <svg
        viewBox={`0 0 ${viewSize} ${viewSize}`}
        className={sizeClass}
        shapeRendering="crispEdges"
        role="img"
        aria-label={ariaLabel || `Scannable QR Code for ${seed}`}
      >
        <rect width={viewSize} height={viewSize} fill="#FFFFFF" />
        {matrix.map((row, r) =>
          row.map((on, c) =>
            on ? (
              <rect
                key={`${r}-${c}`}
                x={c + quiet}
                y={r + quiet}
                width="1"
                height="1"
                fill="#0E1F3D"
              />
            ) : null
          )
        )}
      </svg>
    </div>
  );
};
