import { useCallback, useEffect, useState } from "react";
import { supabase } from "./supabase";
import { fetchPiggyBank, type PiggyBankTotals } from "./checkout";

const POLL_MS = 30_000; // respaldo por si Realtime no está disponible

/** Totales de la alcancía, actualizados en vivo cuando entra un pago. */
export function usePiggyBank() {
  const [totals, setTotals] = useState<PiggyBankTotals | null>(null);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    try {
      setTotals(await fetchPiggyBank());
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Error al cargar la alcancía");
    }
  }, []);

  useEffect(() => {
    refresh();
    const channel = supabase
      .channel("piggy-bank")
      .on("broadcast", { event: "updated" }, () => refresh())
      .subscribe();
    const id = setInterval(refresh, POLL_MS);
    return () => {
      clearInterval(id);
      supabase.removeChannel(channel);
    };
  }, [refresh]);

  return { totals, error, refresh };
}
