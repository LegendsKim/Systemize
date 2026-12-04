"use client";
// Required: the signature surface uses canvas, pointer events, resize observation, and local state.

import { useCallback, useEffect, useRef, useState } from "react";

interface SignaturePadProps {
  readonly onChange: (dataUrl: string) => void;
}

interface Point { x: number; y: number }

export function SignaturePad({ onChange }: SignaturePadProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const drawingRef = useRef(false);
  const spaceHeldRef = useRef(false);
  const lastPointRef = useRef<Point | null>(null);
  const keyboardPointRef = useRef<Point>({ x: 32, y: 72 });
  const [hasSignature, setHasSignature] = useState(false);

  const exportSignature = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    setHasSignature(true);
    onChange(canvas.toDataURL("image/png"));
  }, [onChange]);

  const resize = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const ratio = Math.min(window.devicePixelRatio || 1, 2);
    const previous = hasSignature ? canvas.toDataURL("image/png") : null;
    canvas.width = Math.max(1, Math.round(rect.width * ratio));
    canvas.height = Math.max(1, Math.round(rect.height * ratio));
    const context = canvas.getContext("2d");
    if (!context) return;
    context.scale(ratio, ratio);
    context.lineCap = "round";
    context.lineJoin = "round";
    context.lineWidth = 2.5;
    context.strokeStyle = "#172023";
    if (previous) {
      const image = new Image();
      image.onload = () => {
        context.drawImage(image, 0, 0, rect.width, rect.height);
        exportSignature();
      };
      image.src = previous;
    }
  }, [exportSignature, hasSignature]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const observer = new ResizeObserver(resize);
    observer.observe(canvas);
    resize();
    return () => observer.disconnect();
  }, [resize]);

  const pointFromPointer = (event: React.PointerEvent<HTMLCanvasElement>): Point => {
    const rect = event.currentTarget.getBoundingClientRect();
    return { x: event.clientX - rect.left, y: event.clientY - rect.top };
  };

  const drawLine = (from: Point, to: Point) => {
    const context = canvasRef.current?.getContext("2d");
    if (!context) return;
    context.beginPath();
    context.moveTo(from.x, from.y);
    context.lineTo(to.x, to.y);
    context.stroke();
  };

  const clear = () => {
    const canvas = canvasRef.current;
    const context = canvas?.getContext("2d");
    if (!canvas || !context) return;
    context.clearRect(0, 0, canvas.width, canvas.height);
    setHasSignature(false);
    onChange("");
    keyboardPointRef.current = { x: 32, y: 72 };
    canvas.focus();
  };

  return (
    <div className="document-signature-pad">
      <div className="document-signature-pad-heading">
        <span>חתימה</span>
        <button type="button" onClick={clear} disabled={!hasSignature}>ניקוי</button>
      </div>
      <canvas
        ref={canvasRef}
        className="document-signature-canvas"
        aria-label="משטח חתימה. אפשר לחתום במגע או בעכבר. במקלדת, החזיקו רווח והשתמשו בחצים."
        tabIndex={0}
        onPointerDown={(event) => {
          event.currentTarget.setPointerCapture(event.pointerId);
          drawingRef.current = true;
          lastPointRef.current = pointFromPointer(event);
        }}
        onPointerMove={(event) => {
          if (!drawingRef.current || !lastPointRef.current) return;
          const point = pointFromPointer(event);
          drawLine(lastPointRef.current, point);
          lastPointRef.current = point;
        }}
        onPointerUp={(event) => {
          if (!drawingRef.current) return;
          drawingRef.current = false;
          lastPointRef.current = null;
          event.currentTarget.releasePointerCapture(event.pointerId);
          exportSignature();
        }}
        onKeyDown={(event) => {
          if (event.code === "Space") {
            event.preventDefault();
            spaceHeldRef.current = true;
            return;
          }
          const delta = event.shiftKey ? 8 : 3;
          const current = keyboardPointRef.current;
          const next = { ...current };
          if (event.key === "ArrowUp") next.y -= delta;
          else if (event.key === "ArrowDown") next.y += delta;
          else if (event.key === "ArrowLeft") next.x -= delta;
          else if (event.key === "ArrowRight") next.x += delta;
          else return;
          event.preventDefault();
          const canvas = event.currentTarget;
          next.x = Math.max(2, Math.min(canvas.clientWidth - 2, next.x));
          next.y = Math.max(2, Math.min(canvas.clientHeight - 2, next.y));
          if (spaceHeldRef.current) drawLine(current, next);
          keyboardPointRef.current = next;
        }}
        onKeyUp={(event) => {
          if (event.code === "Space") {
            spaceHeldRef.current = false;
            exportSignature();
          }
        }}
      />
      <p>חתמו בתוך המסגרת במגע או בעכבר. במקלדת: החזיקו רווח והזיזו בעזרת החצים.</p>
    </div>
  );
}
