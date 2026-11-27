import { createClient } from "@supabase/supabase-js";

// En Lovable este archivo normalmente ya existe (src/integrations/supabase/client.ts).
// Si es así, borra este y usa el suyo.
export const supabase = createClient(
  import.meta.env.VITE_SUPABASE_URL,
  import.meta.env.VITE_SUPABASE_ANON_KEY,
);
