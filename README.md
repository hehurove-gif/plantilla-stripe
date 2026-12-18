# Plantilla Stripe · Boletos + Fundación

Plantilla para vender **entradas a un evento** con Stripe. Incluye:

- El comprador ve el desglose **precio + seguro de accidentes + cargo por servicio** (el cargo cubre la comisión de Stripe).
- **10% del precio del boleto** va a la fundación; sobre el resto se aplica un % de comisión configurable.
- Las **donaciones** van a la fundación menos la comisión de Stripe (configurable).
- Una **alcancía** muestra en vivo: 10% de boletos + donaciones.
- Los compradores **se registran**; cada usuario tiene **un QR de entrada** (su ID firmado) que da acceso a tantas personas como boletos pagados tenga.
- La interfaz **valida el pago con el servidor** (no confía en la URL de regreso) y muestra "✓ Pago confirmado".
- **Escáner para staff** en `/staff/escanear` con control de cupo a prueba de escaneos dobles.
- **No hay transferencias automáticas.** Todo el dinero entra a la cuenta de Stripe del organizador. La plantilla funciona como libro contable: cuánto se le debe a la fundación y de dónde sale, para entregar el cheque al final.

Stack pensado para integrarse con un proyecto de **Lovable**: React + Vite + TypeScript + Supabase (Postgres + Edge Functions). El diseño es mínimo a propósito.

---

## Cómo fluye el dinero

```
Comprador ──► Stripe Checkout ──► Cuenta Stripe del organizador ──► Banco del organizador
                    │
                    └─► webhook ──► tabla orders (status = paid)
                                       │
                                       ├─ boleto:   foundation_cents = 10% × precio del boleto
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
    my-pass/                  QR firmado + boletos + historial de pagos del usuario
    check-in/                 consulta/registra accesos (solo staff)
    _shared/pass.ts           firma HMAC del QR
    _shared/orders.ts         confirmación de pago compartida (webhook + order-status)
    _shared/auth.ts           usuario y rol desde el JWT
  config.toml                 verify_jwt por función
src/
  components/PiggyBank.tsx    alcancía (cerdito SVG + barra apilada + desglose)
  components/TicketPicker.tsx selección de boletos
  components/DonationForm.tsx donación con montos sugeridos
  pages/Gracias.tsx           regreso desde Stripe: verifica el pago y muestra el QR
  pages/MiBoleto.tsx          /mi-boleto — QR de entrada y pagos
  pages/Escanear.tsx          /staff/escanear — control de acceso con cámara
  components/EntryQR.tsx      QR con logo al centro (descargable)
  components/MyPassCard.tsx   QR + boletos restantes + tabla de pagos
  components/AuthForm.tsx     registro / inicio de sesión
  lib/qrRender.ts             render portado de hehurove-gif/QR
public/qr-logo.svg            logo provisional del QR
  lib/checkout.ts             llamadas a las funciones y vistas
  lib/usePiggyBank.ts         hook con tiempo real + polling de respaldo
tests/                        pruebas de cálculos y de la firma del QR
```

## Reglas de cálculo

### Boletos: precio + seguro + cargo por servicio

Lo que ve el comprador (aquí y en la página de pago de Stripe, renglón por renglón):

| Concepto | Ejemplo | De dónde sale |
|---|---|---|
| Precio | $100.00 | `ticket_types.price_cents` × cantidad |
| Seguro de accidentes | $50.00 | `ticket_types.insurance_cents` × cantidad (0 = no se muestra) |
| Cargo por servicio | $10.17 | Calculado para que, tras la comisión de Stripe (3.6% + $3 + IVA), entren completos precio + seguro |
| **Por pagar** | **$160.17** | Lo que se cobra en Stripe |

Cómo se reparte el **precio** del boleto ($100):

| A quién | Regla | Ejemplo con comisión de 5% |
|---|---|---|
| Fundación | `FOUNDATION_TICKET_BPS` (10%) del precio | $10.00 |
| Comisión | `COMMISSION_BPS` sobre lo que queda tras la fundación | 5% de $90 = $4.50 |
| Organizador | El resto | $85.50 |

- El **seguro** no se reparte: se registra aparte porque se le debe a la aseguradora.
- El **cargo por servicio** paga la comisión real de Stripe. Es una estimación con la tarifa de tarjeta nacional; con tarjeta internacional u OXXO la comisión real varía unos centavos. Esa diferencia la gana o absorbe el organizador, **nunca la fundación**.
- Con `PASS_FEES_TO_BUYER=false` no se cobra cargo por servicio y el organizador absorbe la comisión. La fundación sigue recibiendo el 10% del precio.

### Donaciones
| `FOUNDATION_BASIS` | La fundación recibe |
|---|---|
| `net` (default) | La donación menos la comisión real de Stripe |
| `gross` | El 100%; el organizador absorbe la comisión |

### Otras reglas
| Concepto | Regla |
|---|---|
| Montos | Siempre en **centavos** (enteros). $350.00 = `35000` |
| Comisión de Stripe | Se guarda la **real** de cada pago (`stripe_fee_cents`), leída en el webhook |
| Reembolso parcial | Fundación y comisión se recalculan en proporción a lo que quedó cobrado. Stripe no devuelve su comisión |
| Historial | Porcentajes y montos se guardan **por orden**: cambiar la configuración no altera ventas pasadas |

El reporte (`foundation_report`) cuadra cada peso: **cobrado = comisión Stripe + fundación + comisión + seguro + organizador**.

## Instalación

> Guía detallada con costos, pantallas de Supabase/Stripe, pruebas y paso a producción: **[docs/GUIA-SUPABASE-STRIPE.md](docs/GUIA-SUPABASE-STRIPE.md)**.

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
supabase functions deploy stripe-webhook
supabase functions deploy foundation-report
supabase functions deploy my-pass
supabase functions deploy check-in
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

## Desplegar en Cloudflare

El **sitio** (React) se sirve desde un Worker de Cloudflare con assets estáticos. El **backend** sigue en Supabase (BD, Auth, Edge Functions) y Stripe; Cloudflare no guarda llaves secretas.

```
Navegador ──► Cloudflare Worker (dist/: HTML, JS, logo)
    │
    ├──► Supabase Edge Functions (create-checkout, my-pass, check-in, …) ──► Stripe
    └──► Stripe Checkout ──► webhook ──► Supabase
```

### 1. Conectar el repo (Workers Builds)
Cloudflare → Workers & Pages → Create → Import a repository → este repo.

| Campo | Valor |
|---|---|
| Build command | `npm run build` |
| Deploy command | `npx wrangler deploy` |
| Root directory | `/` |

### 2. Variables de BUILD en Cloudflare
Settings → Build → Variables and secrets. Vite las incrusta en el JS al compilar: **si cambias una, vuelve a desplegar.**

| Variable | Ejemplo | Obligatoria |
|---|---|---|
| `VITE_SUPABASE_URL` | `https://xxxx.supabase.co` | Sí, el build falla sin ella |
| `VITE_SUPABASE_ANON_KEY` | `eyJ...` (es pública, va en el navegador) | Sí |
| `VITE_FOUNDATION_TICKET_BPS` | `1000` | No (default 10%) |
| `VITE_FOUNDATION_BASIS` | `net` | No (default net, solo donaciones) |
| `VITE_PASS_FEES_TO_BUYER` | `true` | No (default true) |
| `VITE_INSURANCE_LABEL` | `Seguro de accidentes` | No |
| `VITE_FOUNDATION_GOAL_CENTS` | `5000000` | No |
| `VITE_QR_LOGO_URL` | `/qr-logo.svg` | No |
| `VITE_AUTH_PROVIDERS` | `google,apple` | No (default `google`). Cada uno debe estar activado en Supabase |
| `VITE_AUTH_EMAIL` | `true` | No. `false` oculta registro con correo |
| `NODE_VERSION` | `20` | Recomendada |

> Nunca pongas aquí `STRIPE_SECRET_KEY`, `PASS_QR_SECRET` ni la service role key: todo lo que empieza con `VITE_` termina visible en el navegador.

### 3. Apuntar Supabase al dominio de Cloudflare
Con la URL que te dé Cloudflare (p. ej. `https://plantilla-stripe.<cuenta>.workers.dev`):

```bash
supabase secrets set \
  SITE_URL=https://plantilla-stripe.<cuenta>.workers.dev \
  ALLOWED_ORIGIN="https://plantilla-stripe.<cuenta>.workers.dev,https://*-plantilla-stripe.<cuenta>.workers.dev"
```
- `SITE_URL`: a dónde regresa Stripe después de pagar (`/gracias`) o cancelar.
- `ALLOWED_ORIGIN`: dominios que pueden llamar a las funciones. Acepta lista separada por comas y `*` como comodín de subdominio (la segunda entrada cubre las URLs de preview de Cloudflare).
- Supabase → Authentication → URL Configuration: pon el dominio en **Site URL** y en **Redirect URLs** (correo de confirmación).

### 4. Dominio propio (opcional)
Cuando el dominio esté en Cloudflare, descomenta `routes` en `wrangler.jsonc` (p. ej. `boletos.ejemplo.com`), y actualiza `SITE_URL`, `ALLOWED_ORIGIN` y las URLs de Supabase Auth. Usa un subdominio, no una subruta (`ejemplo.com/boletos`): las rutas internas asumen la raíz.

### Qué ya resuelve la configuración
- **Rutas de SPA:** `/gracias`, `/mi-boleto` y `/staff/escanear` funcionan al recargar y al regresar de Stripe (`not_found_handling: single-page-application`).
- **Headers** (`public/_headers`): `Permissions-Policy` permite la cámara solo en este sitio (escáner), `X-Frame-Options`, `nosniff`, caché inmutable para `/assets/*` y `index.html` sin caché para que cada deploy se vea al momento.
- **HTTPS:** obligatorio para la cámara; `workers.dev` y los dominios de Cloudflare ya lo tienen.
- **Build seguro:** si faltan las variables de Supabase, el build falla en vez de publicar un sitio roto.

### Probar localmente como en Cloudflare
```bash
cp .env.example .env    # llena VITE_SUPABASE_URL y VITE_SUPABASE_ANON_KEY
npm run preview:cf      # build + wrangler dev en http://localhost:8787
npm run deploy          # deploy manual (requiere `npx wrangler login`)
```

## Integrar en el proyecto de Lovable

1. Copia `supabase/migrations/*` y `supabase/functions/*` al repo de Lovable.
2. Copia `src/components/*`, `src/lib/checkout.ts`, `src/lib/usePiggyBank.ts`, `src/pages/Gracias.tsx`.
3. Reemplaza `src/lib/supabase.ts` por el cliente que ya genera Lovable (`src/integrations/supabase/client.ts`) y ajusta los imports.
4. Mueve `supabase/functions/_shared/foundation.ts` a donde convenga (p. ej. `src/lib/foundation.ts`) **y deja una copia en `_shared`**, o mantén el import relativo. Deben ser idénticos.
5. Agrega la ruta `/gracias` en react-router.
6. Reestiliza con Tailwind/shadcn: los componentes tienen `className` y `data-part` para eso.

## Usuarios, QR de entrada y acceso

### Cómo funciona
1. El usuario **crea su cuenta** con un clic en "Continuar con Google" (o Apple, Facebook, Microsoft, Discord), o con correo y contraseña. Un trigger crea su fila en `public.profiles` con el nombre que mande el proveedor. Configuración de proveedores: [guía, A5b](docs/GUIA-SUPABASE-STRIPE.md).
2. Para comprar boletos **debe tener sesión**: la orden queda ligada a su `user_id`. Las donaciones pueden ser anónimas.
3. Al regresar de Stripe, `/gracias` **no asume que pagó**: consulta `order-status`, que pregunta a Stripe y confirma la orden aunque el webhook no haya llegado. Estados: verificando → ✓ pagado / en proceso (OXXO) / no se completó / reembolsado.
4. Con al menos un boleto pagado, `my-pass` devuelve su QR. El QR es **uno por usuario**: si compra 3 boletos (en una o varias compras), el mismo QR deja pasar a 3 personas.
5. En la puerta, el staff escanea, ve nombre + boletos restantes, elige cuántos entran y confirma.

### Contenido del QR
```
EVT1.<user_id>.<firma HMAC-SHA256 de 128 bits>
```
El ID del usuario no es secreto, por eso va firmado con `PASS_QR_SECRET`: nadie puede generar un QR válido con el ID de otra persona. Si el secreto se filtra, cámbialo y todos los QR se regeneran (los viejos dejan de servir). Es determinista: el usuario ve siempre el mismo QR.

### Seguridad del acceso
- `perform_check_in()` bloquea la fila del usuario: probado con 10 escaneos simultáneos sobre un QR de 1 entrada → entra exactamente 1.
- Los usuarios solo pueden leer su perfil y cambiar su nombre; **no** su rol. No pueden leer `orders` ni `check_ins` directamente.
- Un reembolso **parcial** no reduce los accesos automáticamente (Stripe no indica qué boletos). Uno total sí.

### Dar rol de staff
El staff se registra normal y luego, en el SQL editor de Supabase:
```sql
update public.profiles set role = 'staff' where email = 'puerta1@ejemplo.com';
```

### Cambiar el logo del QR
Reemplaza `public/qr-logo.svg` o define `VITE_QR_LOGO_URL` (imagen cuadrada, mismo dominio o con CORS para que funcione "Descargar QR"). El QR usa corrección de errores H, así que el logo (~20%) no afecta la lectura. Colores y forma (`square` / `rounded` / `circle`) son props de `<EntryQR>`.

### Configuración de Supabase Auth
- Authentication → URL Configuration: agrega el dominio del sitio a *Redirect URLs* (para el correo de confirmación).
- Si "Confirm email" está activo, el usuario debe confirmar antes de iniciar sesión (el formulario ya lo indica).
- Secret nuevo: `PASS_QR_SECRET` (`openssl rand -base64 48`).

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
- [ ] `ALLOWED_ORIGIN` y `SITE_URL` con el dominio real de Cloudflare (sin `*`).
- [ ] Activar OXXO / tarjetas en Stripe → Settings → Payment methods (Checkout los muestra solo).
- [ ] Definir política de reembolsos y mostrarla en la página.
- [ ] Validar con contador cómo se facturan los boletos y si la fundación emite recibos deducibles por las donaciones (eso define si hay que pedir RFC al donar).
- [ ] Cambiar `ADMIN_REPORT_TOKEN` por uno largo y aleatorio.
- [ ] Definir `PASS_QR_SECRET` y guardarlo en un gestor de secretos.
- [ ] Probar el escáner en los celulares del staff (requiere HTTPS) y con poca luz.
- [ ] Dar rol `staff` a las cuentas de la puerta.

## Decisiones pendientes

1. **% de comisión sobre el 90%** (`COMMISSION_BPS`) y quién la recibe: por confirmar. Hoy está en 0.
2. **Comisión en donaciones.** Se descuenta de la donación. Una mejora posible es una casilla "Agregar $X para cubrir comisiones" para que la fundación reciba el monto completo.
3. **QR por usuario vs. por boleto.** Hoy es uno por usuario con N accesos. Si quieren boletos nominales (un QR por persona, transferibles), se agrega una tabla `tickets` y se firma el id del boleto en lugar del usuario.
4. **Sobreventa.** El cupo se revisa al abrir el checkout contando pagados + sesiones abiertas de los últimos 35 minutos. Sirve para eventos medianos; con preventas masivas conviene una reserva atómica en la BD.
