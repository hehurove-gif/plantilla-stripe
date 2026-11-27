import { useCallback, useEffect, useRef, useState } from "react";
import jsQR from "jsqr";
import { AuthForm } from "../components/AuthForm";
import { checkIn, type CheckInResult } from "../lib/checkout";
import { signOut, useSession } from "../lib/useSession";

/**
 * /staff/escanear — control de acceso en la puerta.
 * Requiere un usuario con role = 'staff' o 'admin' en public.profiles.
 * Usa la cámara trasera (requiere HTTPS) o captura manual del código.
 *
 * Flujo: escanear → ver nombre y boletos restantes → elegir cuántos entran → confirmar.
 */
export function Escanear() {
  const session = useSession();
  const [qr, setQr] = useState<string | null>(null);
  const [result, setResult] = useState<CheckInResult | null>(null);
  const [people, setPeople] = useState(1);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const [manual, setManual] = useState("");

  const lookup = useCallback(async (code: string) => {
    setQr(code); setBusy(true); setError(null); setDone(null); setResult(null);
    try {
      const r = await checkIn(code, 0);
      setResult(r);
      if (r.valid) setPeople(Math.min(1, r.remaining) || 1);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Error");
    } finally {
      setBusy(false);
    }
  }, []);

  async function admit(n: number) {
    if (!qr) return;
    setBusy(true); setError(null);
    try {
      const r = await checkIn(qr, n);
      setResult(r);
      if (r.valid && r.admitted > 0) {
        setDone(`✓ Acceso registrado: ${r.admitted} ${r.admitted === 1 ? "persona" : "personas"}`);
      } else if (r.valid && r.rejected) {
        setError("Ya no quedan suficientes entradas en este QR (¿otro escáner lo usó?)");
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "Error");
    } finally {
      setBusy(false);
    }
  }

  function next() {
    setQr(null); setResult(null); setDone(null); setError(null); setManual("");
  }

  if (session === undefined) return <p aria-busy="true">Cargando…</p>;
  if (!session) {
    return (
      <main style={{ maxWidth: 520, margin: "0 auto", padding: 16, fontFamily: "system-ui" }}>
        <h1>Acceso · Staff</h1>
        <AuthForm intro="Inicia sesión con una cuenta de staff." />
      </main>
    );
  }

  return (
    <main style={{ maxWidth: 520, margin: "0 auto", padding: 16, fontFamily: "system-ui" }}>
      <h1>Acceso · Staff</h1>

      {!qr && (
        <>
          <Camera onCode={lookup} />
          <form onSubmit={(e) => { e.preventDefault(); if (manual.trim()) lookup(manual.trim()); }}>
            <label>
              Código manual{" "}
              <input value={manual} onChange={(e) => setManual(e.target.value)} placeholder="EVT1.…" />
            </label>{" "}
            <button type="submit">Buscar</button>
          </form>
        </>
      )}

      {busy && <p aria-busy="true">Consultando…</p>}
      {error && <p role="alert" style={{ color: "#c92a2a", fontWeight: 600 }}>{error}</p>}

      {result && !result.valid && (
        <section data-result="invalid" style={{ borderLeft: "6px solid #c92a2a", paddingLeft: 12 }}>
          <h2 style={{ color: "#c92a2a" }}>✕ No pasa</h2>
          <p>{result.reason}</p>
          {result.attendee?.full_name && <p>{result.attendee.full_name}</p>}
        </section>
      )}

      {result?.valid && (
        <section data-result={result.remaining > 0 ? "ok" : "used"}
          style={{ borderLeft: `6px solid ${result.remaining > 0 ? "#2b8a3e" : "#e67700"}`, paddingLeft: 12 }}>
          <h2>{result.attendee.full_name ?? result.attendee.email ?? "Asistente"}</h2>
          <p>
            Boletos: <strong>{result.allowed}</strong> · Ya entraron: <strong>{result.used}</strong> ·
            {" "}Quedan: <strong>{result.remaining}</strong>
          </p>

          {done && <p role="status" style={{ color: "#2b8a3e", fontWeight: 700, fontSize: 20 }}>{done}</p>}

          {!done && result.remaining > 0 && (
            <div>
              <label>
                ¿Cuántos entran?{" "}
                <select value={people} onChange={(e) => setPeople(Number(e.target.value))}>
                  {Array.from({ length: result.remaining }, (_, i) => i + 1).map((n) => (
                    <option key={n} value={n}>{n}</option>
                  ))}
                </select>
              </label>{" "}
              <button type="button" disabled={busy} onClick={() => admit(people)}>Dar acceso</button>
            </div>
          )}

          {!done && result.remaining === 0 && (
            <p style={{ color: "#e67700", fontWeight: 700 }}>⚠ Este QR ya se usó por completo.</p>
          )}

          {result.history.length > 0 && (
            <details>
              <summary>Historial de accesos</summary>
              <ul>
                {result.history.map((h, i) => (
                  <li key={i}>{h.people} · {new Date(h.created_at).toLocaleTimeString("es-MX")}</li>
                ))}
              </ul>
            </details>
          )}
        </section>
      )}

      {qr && <p><button type="button" onClick={next}>Escanear siguiente</button></p>}
      <p><button type="button" onClick={() => signOut()}>Cerrar sesión</button></p>
    </main>
  );
}

/** Lee QR con la cámara trasera usando jsQR. */
function Camera({ onCode }: { onCode: (code: string) => void }) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [camError, setCamError] = useState<string | null>(null);

  useEffect(() => {
    let stream: MediaStream | null = null;
    let raf = 0;
    let stopped = false;

    (async () => {
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: "environment" }, audio: false,
        });
        const video = videoRef.current!;
        video.srcObject = stream;
        await video.play();

        const tick = () => {
          if (stopped) return;
          const canvas = canvasRef.current!;
          if (video.readyState === video.HAVE_ENOUGH_DATA) {
            canvas.width = video.videoWidth;
            canvas.height = video.videoHeight;
            const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
            ctx.drawImage(video, 0, 0);
            const img = ctx.getImageData(0, 0, canvas.width, canvas.height);
            const code = jsQR(img.data, img.width, img.height, { inversionAttempts: "dontInvert" });
            if (code?.data) {
              stopped = true;
              navigator.vibrate?.(80);
              onCode(code.data);
              return;
            }
          }
          raf = requestAnimationFrame(tick);
        };
        raf = requestAnimationFrame(tick);
      } catch {
        setCamError("No se pudo abrir la cámara. Revisa permisos (requiere HTTPS) o usa el código manual.");
      }
    })();

    return () => {
      stopped = true;
      cancelAnimationFrame(raf);
      stream?.getTracks().forEach((t) => t.stop());
    };
  }, [onCode]);

  return (
    <div className="scanner">
      {camError
        ? <p role="alert">{camError}</p>
        : <video ref={videoRef} muted playsInline style={{ width: "100%", borderRadius: 12, background: "#000" }} />}
      <canvas ref={canvasRef} hidden />
    </div>
  );
}
