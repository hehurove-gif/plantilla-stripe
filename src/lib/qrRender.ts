/**
 * Render de QR con logo al centro.
 * Portado de github.com/hehurove-gif/QR (src/qrRender.js) a TypeScript,
 * con lo necesario para el QR de entrada. Mismo enfoque:
 * - Módulos cuadrados de tamaño entero (máxima compatibilidad con lectores).
 * - Corrección de errores "H" cuando hay logo (tolera ~30% tapado).
 * - Logo ≈20% del QR con marco blanco redondeado.
 */
import qrcode from "qrcode-generator";

export type QRShape = "square" | "rounded" | "circle";

export type DrawQROptions = {
  text: string;
  size?: number;           // px del canvas (200–1200)
  margin?: number;         // px
  shape?: QRShape;
  colors?: string[];       // 1 color o degradado
  bgColor?: string;
  logoImage?: HTMLImageElement | null;
};

const clamp = (v: number, min: number, max: number) => Math.min(Math.max(v, min), max);

const hexToRgb = (hex: string) => {
  const clean = hex.replace("#", "");
  const full = clean.length === 3 ? clean.split("").map((c) => c + c).join("") : clean;
  const n = parseInt(full, 16);
  return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 };
};

const rgbToHex = (r: number, g: number, b: number) =>
  `#${[r, g, b].map((v) => v.toString(16).padStart(2, "0")).join("")}`;

const interpolateColor = (a: string, b: string, t: number) => {
  const A = hexToRgb(a), B = hexToRgb(b);
  return rgbToHex(
    Math.round(A.r + (B.r - A.r) * t),
    Math.round(A.g + (B.g - A.g) * t),
    Math.round(A.b + (B.b - A.b) * t),
  );
};

const gradientColor = (nx: number, ny: number, colors: string[]) => {
  const valid = colors.filter(Boolean);
  if (!valid.length) return "#111827";
  if (valid.length === 1) return valid[0];
  const t = clamp((nx + ny) / 2, 0, 1);
  const segs = valid.length - 1;
  const seg = clamp(t * segs, 0, segs - 0.0001);
  const i = Math.floor(seg);
  return interpolateColor(valid[i], valid[i + 1], seg - i);
};

const roundedRectPath = (ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) => {
  const rad = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.lineTo(x + w - rad, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + rad);
  ctx.lineTo(x + w, y + h - rad);
  ctx.quadraticCurveTo(x + w, y + h, x + w - rad, y + h);
  ctx.lineTo(x + rad, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - rad);
  ctx.lineTo(x, y + rad);
  ctx.quadraticCurveTo(x, y, x + rad, y);
  ctx.closePath();
};

const drawShape = (ctx: CanvasRenderingContext2D, shape: QRShape, size: number, fill: string) => {
  ctx.fillStyle = fill;
  if (shape === "circle") {
    ctx.beginPath();
    ctx.arc(size / 2, size / 2, size / 2, 0, Math.PI * 2);
    ctx.fill();
  } else if (shape === "rounded") {
    roundedRectPath(ctx, 0, 0, size, size, size * 0.14);
    ctx.fill();
  } else {
    ctx.fillRect(0, 0, size, size);
  }
};

const innerSize = (shape: QRShape, canvasSize: number, padding: number) => {
  if (shape === "circle") return Math.floor(canvasSize / Math.SQRT2 - padding * 2);
  if (shape === "rounded") {
    const safe = Math.max(padding, Math.ceil(canvasSize * 0.14 * 0.3));
    return Math.floor(canvasSize - safe * 2);
  }
  return Math.floor(canvasSize - padding * 2);
};

const drawCenterLogo = (ctx: CanvasRenderingContext2D, img: HTMLImageElement, center: number, qrSize: number) => {
  const logo = qrSize * 0.2;
  const x = center - logo / 2;
  const y = center - logo / 2;
  const pad = qrSize * 0.015;
  ctx.save();
  ctx.fillStyle = "rgba(255,255,255,0.96)";
  roundedRectPath(ctx, x - pad, y - pad, logo + pad * 2, logo + pad * 2, logo * 0.2);
  ctx.fill();
  roundedRectPath(ctx, x, y, logo, logo, logo * 0.15);
  ctx.clip();
  ctx.drawImage(img, x, y, logo, logo);
  ctx.restore();
};

export function drawQR(canvas: HTMLCanvasElement, opts: DrawQROptions) {
  const {
    text, size = 540, margin = 18, shape = "rounded",
    colors = ["#111827"], bgColor = "#ffffff", logoImage = null,
  } = opts;
  const value = text.trim();
  if (!value) return;

  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  const canvasSize = clamp(size, 200, 1200);
  const padding = clamp(margin, 0, 100);

  const qr = qrcode(0, logoImage ? "H" : "M");
  qr.addData(value);
  qr.make();

  const count = qr.getModuleCount();
  const block = Math.max(1, Math.floor(innerSize(shape, canvasSize, padding) / count));
  const qrSize = block * count;
  const offset = Math.floor((canvasSize - qrSize) / 2);

  canvas.width = canvasSize;
  canvas.height = canvasSize;
  ctx.clearRect(0, 0, canvasSize, canvasSize);
  drawShape(ctx, shape, canvasSize, bgColor);

  for (let row = 0; row < count; row++) {
    for (let col = 0; col < count; col++) {
      if (!qr.isDark(row, col)) continue;
      ctx.fillStyle = gradientColor((col + 0.5) / count, (row + 0.5) / count, colors);
      ctx.fillRect(offset + col * block, offset + row * block, block, block);
    }
  }

  if (logoImage) drawCenterLogo(ctx, logoImage, canvasSize / 2, qrSize);
}

/** Carga una imagen para el centro del QR. Mismo origen → se puede descargar el PNG. */
export function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = src;
  });
}
