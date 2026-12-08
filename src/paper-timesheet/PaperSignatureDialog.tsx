import React, { useEffect, useRef, useState } from 'react';
import { Check, Eraser, X } from 'lucide-react';
import type { PenInkColor } from './types';

interface PaperSignatureDialogProps {
  open: boolean;
  initialSignature: string | null;
  inkColor: PenInkColor;
  onClose: () => void;
  onSave: (signature: string | null) => void;
}

export const PaperSignatureDialog: React.FC<PaperSignatureDialogProps> = ({
  open,
  initialSignature,
  inkColor,
  onClose,
  onSave,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const activePointerRef = useRef<number | null>(null);
  const [hasInk, setHasInk] = useState(false);

  useEffect(() => {
    if (!open) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.strokeStyle = inkColor === 'blue' ? '#173b8f' : '#18181b';
    ctx.lineWidth = 3.5;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    setHasInk(false);

    if (!initialSignature) return;
    let cancelled = false;
    const img = new Image();
    img.onload = () => {
      if (cancelled || !canvasRef.current) return;
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
      let ink = 0;
      for (let i = 3; i < pixels.length; i += 4) {
        if (pixels[i] > 40 && ++ink > 15) {
          setHasInk(true);
          break;
        }
      }
    };
    img.src = initialSignature;
    return () => {
      cancelled = true;
    };
  }, [open, initialSignature, inkColor]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  const getPoint = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current!;
    const rect = canvas.getBoundingClientRect();
    return {
      x: ((e.clientX - rect.left) * canvas.width) / rect.width,
      y: ((e.clientY - rect.top) * canvas.height) / rect.height,
    };
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (activePointerRef.current !== null) return;
    e.preventDefault();
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;
    activePointerRef.current = e.pointerId;
    canvas.setPointerCapture(e.pointerId);
    const p = getPoint(e);
    ctx.beginPath();
    ctx.moveTo(p.x, p.y);
    ctx.lineTo(p.x + 0.1, p.y + 0.1);
    ctx.stroke();
    setHasInk(true);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (activePointerRef.current !== e.pointerId) return;
    const ctx = canvasRef.current?.getContext('2d');
    if (!ctx) return;
    const p = getPoint(e);
    ctx.lineTo(p.x, p.y);
    ctx.stroke();
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (activePointerRef.current !== e.pointerId) return;
    activePointerRef.current = null;
  };

  const handleClear = () => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (canvas && ctx) {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
    }
    setHasInk(false);
    onSave(null);
  };

  const handleDone = () => {
    const canvas = canvasRef.current;
    if (!canvas || !hasInk) {
      onSave(null);
      onClose();
      return;
    }
    const pixels = canvas.getContext('2d')?.getImageData(0, 0, canvas.width, canvas.height).data;
    let ink = 0;
    if (pixels) {
      for (let i = 3; i < pixels.length; i += 4) {
        if (pixels[i] > 40 && ++ink > 15) break;
      }
    }
    if (ink <= 15) {
      onSave(null);
    } else {
      onSave(canvas.toDataURL('image/png'));
    }
    onClose();
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Foreman signature"
      className="fixed inset-0 z-[70] flex items-end sm:items-center justify-center p-0 sm:p-4 bg-slate-950/60 backdrop-blur-xs"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full sm:max-w-lg rounded-t-3xl sm:rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden pb-safe">
        <div className="px-4 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-slate-900 dark:text-slate-50">
              Foreman signature
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Sign in the box below using your finger or stylus.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close signature"
            className="min-h-[44px] min-w-[44px] rounded-xl flex items-center justify-center text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-4 space-y-3">
          <div className="rounded-xl border-2 border-dashed border-slate-300 dark:border-slate-700 bg-white overflow-hidden touch-none">
            <canvas
              ref={canvasRef}
              width={780}
              height={260}
              aria-label="Foreman signature drawing area"
              onPointerDown={handlePointerDown}
              onPointerMove={handlePointerMove}
              onPointerUp={handlePointerUp}
              onPointerCancel={handlePointerUp}
              className="w-full h-44 sm:h-52 block cursor-crosshair touch-none"
            />
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Edges are cropped cleanly when exporting the A4 PDF.
          </p>
        </div>

        <div className="px-4 py-3 border-t border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/80 flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={handleClear}
            className="min-h-[44px] px-4 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 font-semibold text-sm flex items-center gap-2 hover:bg-slate-100 dark:hover:bg-slate-700 cursor-pointer"
          >
            <Eraser className="w-4 h-4" />
            Clear
          </button>
          <button
            type="button"
            onClick={handleDone}
            className="min-h-[44px] px-6 rounded-xl bg-[#162d4b] hover:bg-[#1e3d66] text-white font-semibold text-sm flex items-center gap-2 cursor-pointer"
          >
            <Check className="w-4 h-4" />
            Save signature
          </button>
        </div>
      </div>
    </div>
  );
};
