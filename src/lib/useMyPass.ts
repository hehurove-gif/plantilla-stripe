import { useCallback, useEffect, useState } from "react";
import { fetchMyPass, type MyPass } from "./checkout";

/**
 * Estado de pagos + QR del usuario. Si hay órdenes pendientes (p. ej. OXXO
 * o el webhook aún no llega) vuelve a consultar cada pocos segundos.
 */
export function useMyPass(enabled: boolean) {
  const [pass, setPass] = useState<MyPass | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const refresh = useCallback(async () => {
    if (!enabled) return;
    setLoading(true);
    try {
      setPass(await fetchMyPass());
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Error");
    } finally {
      setLoading(false);
    }
  }, [enabled]);

  useEffect(() => {
    if (!enabled) { setPass(null); return; }
    refresh();
  }, [enabled, refresh]);

  const hasPending = pass?.orders.some((o) => o.status === "pending") ?? false;
  useEffect(() => {
    if (!hasPending) return;
    const id = setInterval(refresh, 5000);
    return () => clearInterval(id);
  }, [hasPending, refresh]);

  return { pass, error, loading, refresh };
}
