import { useEffect, useRef } from "react";
import { useTheme } from "@/providers/theme";

// Ordered dithering keeps each square anchored while the wave passes over it.
const thresholds = [
   0, 32,  8, 40,  2, 34, 10, 42,
  48, 16, 56, 24, 50, 18, 58, 26,
  12, 44,  4, 36, 14, 46,  6, 38,
  60, 28, 52, 20, 62, 30, 54, 22,
   3, 35, 11, 43,  1, 33,  9, 41,
  51, 19, 59, 27, 49, 17, 57, 25,
  15, 47,  7, 39, 13, 45,  5, 37,
  63, 31, 55, 23, 61, 29, 53, 21,
];

function paint(field: ImageData, columns: Float32Array, t: number) {
  const { width, height, data } = field;
  const scale = 1 / Math.min(115, width * 0.65);
  // Separate the two waves by axis. The inner loop combines their phases
  // using sin(a+b) and cos(a+b), without per-pixel trigonometry.
  for (let col = 0; col < width; col++) {
    const x = (col - width / 2) * scale - t * 0.12;
    const curve = 0.38 * Math.cos(x * 2.9 - t * 0.24) + 0.22 * Math.sin(x * 5 + t * 0.35);
    const a = x * 4.6 + curve * 2.2;
    const b = curve * 6.2 - x * 2 + t * 0.35;
    columns[col * 4] = Math.sin(a);
    columns[col * 4 + 1] = Math.cos(a);
    columns[col * 4 + 2] = Math.cos(b);
    columns[col * 4 + 3] = Math.sin(b);
  }
  let alpha = 3;
  for (let row = 0; row < height; row++) {
    const y = (row - height / 2) * scale;
    const bend = 0.36 * Math.sin(y * 2.6 + t * 0.42) + 0.16 * Math.cos(y * 4.3 - t * 0.23);
    const a = bend * 4.6 + y * 2.2;
    const cosA = Math.cos(a), sinA = Math.sin(a);
    const cosB = 0.62 * Math.cos(y * 6.2), sinB = 0.62 * Math.sin(y * 6.2);
    for (let col = 0; col < width; col++, alpha += 4) {
      const i = col * 4;
      const wave = columns[i] * cosA + columns[i + 1] * sinA + columns[i + 2] * cosB - columns[i + 3] * sinB;
      const threshold = thresholds[(row % 8) * 8 + (col % 8)];
      data[alpha] = (13 + wave * 13 - threshold) * 110;
    }
  }
}

export function HeroDots() {
  const ref = useRef<HTMLCanvasElement>(null);
  const { resolvedTheme } = useTheme();
  useEffect(() => {
    const canvas = ref.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
    const dark = resolvedTheme === "dark";
    const dot = dark ? [71, 94, 120] : [255, 255, 255];
    // Let Canvas convert the theme's OKLCH color to ImageData's sRGB channels.
    ctx.fillStyle = getComputedStyle(canvas).getPropertyValue("--primary").trim();
    ctx.fillRect(0, 0, 1, 1);
    const primary = ctx.getImageData(0, 0, 1, 1).data.subarray(0, 3);
    let field: ImageData;
    let columns: Float32Array;
    let visible = false;
    let frame = 0;
    let last = 0;
    let elapsed = 0;

    const draw = () => {
      paint(field, columns, elapsed);
      ctx.putImageData(field, 0, 0);
    };

    function tick(now: number) {
      if (now - last >= 1000 / 30 - 1) {
        if (last) elapsed += Math.min(now - last, 100) / 1000;
        last = now;
        draw();
      }
      frame = requestAnimationFrame(tick);
    }

    function sync() {
      cancelAnimationFrame(frame);
      last = 0;
      if (visible && field && !document.hidden && !reduced.matches) frame = requestAnimationFrame(tick);
    }

    const resize = new ResizeObserver(([entry]) => {
      const { width, height } = entry.contentRect;
      if (!width || !height) return;
      // Each bitmap pixel is a single square, including on high-DPI displays.
      canvas.width = Math.ceil(width / 4);
      canvas.height = Math.ceil(height / 4);
      columns = new Float32Array(canvas.width * 4);
      field = ctx.createImageData(canvas.width, canvas.height);
      for (let i = 0; i < field.data.length; i += 4) {
        const x = (i / 4) % field.width;
        const y = Math.floor(i / 4 / field.width);
        const hash = Math.imul(x + 1, 374761393) ^ Math.imul(y + 1, 668265263);
        field.data.set((hash >>> 0) % 37 === 0 ? primary : dot, i);
      }
      draw();
      sync();
    });
    const observer = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      sync();
    });
    resize.observe(canvas);
    observer.observe(canvas);
    reduced.addEventListener("change", sync);
    document.addEventListener("visibilitychange", sync);
    return () => {
      cancelAnimationFrame(frame);
      resize.disconnect();
      observer.disconnect();
      reduced.removeEventListener("change", sync);
      document.removeEventListener("visibilitychange", sync);
    };
  }, [resolvedTheme]);

  return (
    <div aria-hidden="true" className="hero-dots">
      <canvas ref={ref} />
    </div>
  );
}
