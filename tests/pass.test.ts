import { describe, expect, it } from "vitest";
import { signPass, verifyPass } from "../supabase/functions/_shared/pass";

const SECRET = "a".repeat(48);
const USER = "3f6c1d2e-9b8a-4c7d-8e6f-112233445566";

describe("QR de entrada firmado", () => {
  it("firma y verifica el id del usuario", async () => {
    const qr = await signPass(USER, SECRET);
    expect(qr).toMatch(/^EVT1\.3f6c1d2e-9b8a-4c7d-8e6f-112233445566\.[A-Za-z0-9_-]{22}$/);
    expect(await verifyPass(qr, SECRET)).toBe(USER);
  });
  it("es determinista: el mismo usuario siempre tiene el mismo QR", async () => {
    expect(await signPass(USER, SECRET)).toBe(await signPass(USER.toUpperCase(), SECRET));
  });
  it("rechaza un QR con el id de otra persona", async () => {
    const qr = await signPass(USER, SECRET);
    const forged = qr.replace("445566", "445567");
    expect(await verifyPass(forged, SECRET)).toBeNull();
  });
  it("rechaza QR firmados con otro secreto (secreto rotado)", async () => {
    const qr = await signPass(USER, SECRET);
    expect(await verifyPass(qr, "b".repeat(48))).toBeNull();
  });
  it("rechaza basura", async () => {
    for (const s of ["", "hola", "EVT1.x.y", `EVT2.${USER}.abc`, "https://evil.com"]) {
      expect(await verifyPass(s, SECRET)).toBeNull();
    }
  });
  it("exige un secreto largo", async () => {
    await expect(signPass(USER, "corto")).rejects.toThrow();
  });
});
