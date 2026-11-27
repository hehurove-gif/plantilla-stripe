import { useEffect, useRef, useState } from "react";
import { drawQR, loadImage, type QRShape } from "../lib/qrRender";

// Cambia el logo con VITE_QR_LOGO_URL (o reemplaza public/qr-logo.svg).
// Debe servirse del mismo dominio, o con CORS, para poder descargar el PNG.
const LOGO_URL = import.meta.env.VITE_QR_LOGO_URL || "/qr-logo.svg";

type Props = {
  value: string;
  size?: number;
  shape?: QRShape;
  colors?: string[];
  downloadName?: string;
};

/** QR de entrada con el logo de la organización al centro. */
export function EntryQR({ value, size = 320, shape = "rounded", colors = ["#111827"], downloadName = "mi-entrada" }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [logo, setLogo] = useState<HTMLImageElement | null>(null);

  useEffect(() => {
    let alive = true;
    loadImage(LOGO_URL).then((img) => alive && setLogo(img)).catch(() => alive && setLogo(null));
    return () => { alive = false; };
  }, []);

  useEffect(() => {
    if (canvasRef.current) {
      // Se dibuja al doble para que se vea nítido en pantallas retina.
      drawQR(canvasRef.current, { text: value, size: size * 2, margin: 36, shape, colors, logoImage: logo });
    }
  }, [value, size, shape, colors, logo]);

  function download() {
    const url = canvasRef.current?.toDataURL("image/png");
    if (!url) return;
    const a = document.createElement("a");
    a.href = url;
    a.download = `${downloadName}.png`;
    a.click();
  }

  return (
    <figure className="entry-qr" style={{ margin: 0, textAlign: "center" }}>
      <canvas ref={canvasRef} style={{ width: size, height: size, maxWidth: "100%" }}
        role="img" aria-label="Código QR de entrada" />
      <figcaption>
        <button type="button" onClick={download}>Descargar QR</button>
      </figcaption>
    </figure>
  );
}
