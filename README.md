# Plantilla Stripe · Boletos + Fundación

Plantilla para vender **entradas a un evento** con Stripe, donde:

- **10% de cada boleto** se aparta para la fundación, calculado sobre el **neto** (después de la comisión de Stripe).
- Las **donaciones** van **100%** a la fundación, menos la comisión de Stripe.
- El cálculo neto o bruto se cambia con una variable (`FOUNDATION_BASIS`). Ver "Reglas de cálculo".
- Una **alcancía** muestra en vivo: 10% de boletos + donaciones.
- **No hay transferencias automáticas.** Todo el dinero entra a la cuenta de Stripe del organizador. La plantilla funciona como libro contable: cuánto se le debe a la fundación y de dónde sale, para entregar el cheque al final.

Stack pensado para integrarse con un proyecto de **Lovable**: React + Vite + TypeScript + Supabase (Postgres + Edge Functions). El diseño es mínimo a propósito.

---

## Cómo fluye el dinero

```
Comprador ──► Stripe Checkout ──► Cuenta Stripe del organizador ──► Banco del organizador
                    │
                    └─► webhook ──► tabla orders (status = paid)
                                       │
                                       ├─ boleto:   foundation_cents = 10% × (total − comisión Stripe)
                                       └─ donación: foundation_cents = total − comisión Stripe
                                       │
                                       ▼
                              vista foundation_piggy_bank  ──► Alcancía (pública)
                              vista foundation_report      ──► Reporte para el cheque (admin)
```

Solo el **webhook firmado por Stripe** marca una orden como pagada. El navegador nunca escribe órdenes ni define precios.

## Estructura

```
supabase/
  migrations/20261126000000_foundation_tickets.sql  tablas, vistas, RLS, datos de ejemplo
  functions/
    _shared/foundation.ts     reglas de dinero (10%, 100%, reembolsos) — compartido con el front
    _shared/clients.ts        Stripe + Supabase admin + CORS
    create-checkout/          crea la sesión de Stripe (boletos o donación)
    stripe-webhook/           confirma pagos, OXXO, expirados y reembolsos
    order-status/             estado de la orden para la página de "Gracias"
    foundation-report/        reporte JSON/CSV para el cheque (protegido con token)
  config.toml                 verify_jwt por función
src/
  components/PiggyBank.tsx    alcancía (cerdito SVG + barra apilada + desglose)
  components/TicketPicker.tsx selección de boletos
  components/DonationForm.tsx donación con montos sugeridos
  pages/Gracias.tsx           regreso desde Stripe
  lib/checkout.ts             llamadas a las funciones y vistas
  lib/usePiggyBank.ts         hook con tiempo real + polling de respaldo
tests/foundation.test.ts      pruebas de los cálculos
```

## Reglas de cálculo

| Concepto | Regla |
|---|---|
| Montos | Siempre en **centavos** (enteros). $350.00 = `35000` |
| Comisión | La **real** que cobra Stripe (`balance_transaction.fee`, incluye IVA). Se lee en el webhook y se guarda en `stripe_fee_cents` |
| Boleto (`net`, default) | `round((total − comisión) × 10%)` |
| Donación (`net`, default) | `total − comisión` |
| Con `gross` | Igual, pero sin restar la comisión (la absorbe el organizador) |
| Reembolso | Stripe **no devuelve su comisión**, así que la base queda en `total − reembolsado − comisión` (nunca negativa) |
| Configuración | `FOUNDATION_TICKET_BPS` (1000 = 10%) y `FOUNDATION_BASIS` (`net` / `gross`). Ambas se guardan **por orden**, así que cambiarlas no altera ventas pasadas |

Ejemplo con un boleto de $350 pagado con tarjeta (comisión ≈ $18.10):

| | `net` | `gross` |
|---|---|---|
| Fundación | $33.19 | $35.00 |
| Organizador (después de comisión) | $298.71 | $296.90 |

> Si confirman que el 10% es sobre bruto: cambia `FOUNDATION_BASIS=gross` (y `VITE_FOUNDATION_BASIS=gross`) en los secrets. No hay que tocar código. Afecta solo a las ventas nuevas. Si ya hubo ventas, avísame y hago una migración para recalcularlas.
>
> Hoy la misma variable controla boletos y donaciones. Si deciden que los boletos sean brutos pero las donaciones netas, se separa en dos variables.

## Instalación

### 1. Base de datos
```bash
supabase link --project-ref <ref>
supabase db push
```
Edita o borra los boletos de ejemplo (General $350 / VIP $900) en la tabla `ticket_types`.

### 2. Secrets
Copia `.env.example`, llena la sección de Edge Functions en `supabase/.env` y:
```bash
supabase secrets set --env-file supabase/.env
```

### 3. Funciones
```bash
supabase functions deploy create-checkout
supabase functions deploy order-status
supabase functions deploy stripe-webhook --no-verify-jwt
supabase functions deploy foundation-report --no-verify-jwt
```

### 4. Webhook en Stripe
Dashboard → Developers → Webhooks → Add endpoint
- URL: `https://<ref>.supabase.co/functions/v1/stripe-webhook`
- Eventos: `checkout.session.completed`, `checkout.session.async_payment_succeeded`, `checkout.session.async_payment_failed`, `checkout.session.expired`, `charge.refunded`
- Copia el *signing secret* a `STRIPE_WEBHOOK_SECRET`.

### 5. Probar en local
```bash
npm install
npm test                       # cálculos
npm run dev                    # front en :5173
stripe listen --forward-to https://<ref>.supabase.co/functions/v1/stripe-webhook
```
Tarjeta de prueba: `4242 4242 4242 4242`, cualquier fecha futura y CVC.

## Integrar en el proyecto de Lovable

1. Copia `supabase/migrations/*` y `supabase/functions/*` al repo de Lovable.
2. Copia `src/components/*`, `src/lib/checkout.ts`, `src/lib/usePiggyBank.ts`, `src/pages/Gracias.tsx`.
3. Reemplaza `src/lib/supabase.ts` por el cliente que ya genera Lovable (`src/integrations/supabase/client.ts`) y ajusta los imports.
4. Mueve `supabase/functions/_shared/foundation.ts` a donde convenga (p. ej. `src/lib/foundation.ts`) **y deja una copia en `_shared`**, o mantén el import relativo. Deben ser idénticos.
5. Agrega la ruta `/gracias` en react-router.
6. Reestiliza con Tailwind/shadcn: los componentes tienen `className` y `data-part` para eso.

## Pagar a la fundación (cheque)

```bash
# Totales + desglose diario
curl -H "x-admin-token: $ADMIN_REPORT_TOKEN" https://<ref>.supabase.co/functions/v1/foundation-report
# Detalle de cada orden en CSV
curl -H "x-admin-token: $ADMIN_REPORT_TOKEN" "https://<ref>.supabase.co/functions/v1/foundation-report?format=csv" -o fundacion.csv
```
El campo `totals.total_cents` es el monto del cheque (ya neto de comisiones si `FOUNDATION_BASIS=net`). El desglose diario incluye `organizer_cents` para cuadrar: `cobrado = comisiones + fundación + organizador`. Antes de emitirlo, cruza el CSV con el reporte de pagos de Stripe (Dashboard → Reports → Balance) usando `payment_intent`.

## Antes de producción

- [ ] Cambiar a llaves `sk_live_` y crear el webhook en modo live.
- [ ] `ALLOWED_ORIGIN` y `SITE_URL` con el dominio real.
- [ ] Activar OXXO / tarjetas en Stripe → Settings → Payment methods (Checkout los muestra solo).
- [ ] Definir política de reembolsos y mostrarla en la página.
- [ ] Validar con contador cómo se facturan los boletos y si la fundación emite recibos deducibles por las donaciones (eso define si hay que pedir RFC al donar).
- [ ] Cambiar `ADMIN_REPORT_TOKEN` por uno largo y aleatorio.

## Decisiones pendientes

1. **10% neto o bruto (por confirmar).** Implementado como neto. Se cambia con `FOUNDATION_BASIS`.
2. **Comisión en donaciones.** Se descuenta de la donación. Una mejora posible es una casilla "Agregar $X para cubrir comisiones" para que la fundación reciba el monto completo.
3. **Boletos con QR / nominales.** La plantilla vende y registra; no genera ni valida boletos en la entrada.
4. **Sobreventa.** El cupo se revisa al abrir el checkout contando pagados + sesiones abiertas de los últimos 35 minutos. Sirve para eventos medianos; con preventas masivas conviene una reserva atómica en la BD.
