# Guía: montar Supabase + Stripe (+ Cloudflare)

Paso a paso para dejar la plantilla funcionando, primero en **modo prueba** y luego en **producción**. Tiempo estimado: 1–2 horas la primera vez.

> Precios y pantallas consultados en noviembre de 2026. Verifícalos antes de contratar: cambian.

---

## 0. Costos

### Supabase (base de datos, usuarios, funciones)

| Plan | Precio | Lo que importa para este evento |
|---|---|---|
| Free | $0 USD | 500 MB de BD, 50,000 usuarios activos/mes, 500,000 llamadas a funciones. **El proyecto se pausa tras 1 semana sin actividad.** |
| **Pro (recomendado durante la venta)** | **desde $25 USD/mes** | Incluye $10 USD de cómputo (alcanza para la instancia Micro), 8 GB de BD, 100,000 usuarios/mes, 2 millones de llamadas a funciones, 500 conexiones de Realtime simultáneas. **No se pausa.** Trae un tope de gasto activado por defecto. |

Para un evento de cientos o pocos miles de asistentes, el plan Pro sobra y no deberían pagar extras. Recomendación: desarrollen y prueben en Free y suban a Pro desde que abra la venta hasta que termine el evento y se entregue el cheque. Después pueden regresar a Free (exporten antes el reporte CSV).

### Stripe (cobros)

Sin renta mensual. Se cobra por transacción exitosa, **más IVA**:

| Método | Comisión |
|---|---|
| Tarjeta nacional | 3.6% + $3.00 MXN |
| Tarjeta internacional | +0.5% adicional |
| Conversión de moneda | +2% (no aplica: todo se cobra en MXN) |
| Otros métodos (OXXO, transferencias) | Consúltalo en Stripe → Settings → Payment methods |
| Contracargo (disputa) | $150 MXN por disputa |
| Reembolso | Sin costo, pero **Stripe no devuelve la comisión original** |

**En los boletos, la comisión la paga el comprador** con el "cargo por servicio":

| | Por boleto |
|---|---|
| Precio | $100.00 |
| Seguro de accidentes | $50.00 |
| Cargo por servicio (cubre a Stripe) | $10.17 |
| **Paga el cliente** | **$160.17** |
| Stripe se queda con | ≈ $10.17 |
| Fundación (10% del precio) | $10.00 |
| Aseguradora | $50.00 |
| Queda (antes de comisión) | $90.00 |

En **donaciones**, con `FOUNDATION_BASIS=net`, la comisión sale de la donación: de $250 llegan ≈ $236.08 a la fundación.

La plantilla registra la comisión **real** de Stripe en cada pago, no una estimación.

### Cloudflare (sitio web)

El sitio es estático, así que el plan gratuito de Workers normalmente alcanza. Revisa los límites vigentes en la página de precios de Cloudflare Workers.

### Resumen mensual mientras dure la venta
- Supabase Pro: ~$25 USD
- Cloudflare: $0
- Stripe: ~5% de lo cobrado con tarjeta (sale de cada venta, no es una factura aparte)

---

## Parte A — Supabase

### A1. Crear el proyecto
1. Entra a [supabase.com](https://supabase.com), crea una cuenta y una organización (p. ej. "KOA").
2. **New project**:
   - Nombre: `boletos-fundacion` (o el del evento)
   - Contraseña de BD: genera una fuerte y **guárdala** en el gestor de contraseñas
   - Región: la más cercana a México que ofrezca (EE. UU.)
3. Espera 1–2 minutos a que se cree.

### A2. Copiar las llaves
**Project Settings → API Keys** (o **Data API**):

| Dato | Dónde se usa | ¿Secreto? |
|---|---|---|
| Project URL (`https://xxxx.supabase.co`) | `VITE_SUPABASE_URL` en Cloudflare | No |
| Llave pública (`sb_publishable_…`, o `anon` en proyectos legacy) | `VITE_SUPABASE_ANON_KEY` en Cloudflare | No, va en el navegador |
| Llave secreta / service role | **No la copies a ningún lado**: Supabase la inyecta sola a las Edge Functions | **Sí** |
| Project ref (el `xxxx` de la URL) | Para enlazar la CLI | No |

### A3. Instalar la CLI y subir la base de datos
Desde la carpeta del repo:

```bash
npm install
npx supabase login                         # abre el navegador
npx supabase link --project-ref xxxx       # pide la contraseña de BD
npx supabase db push                       # crea tablas, vistas, permisos y trigger
```

Verifica en **Table Editor** que existan `ticket_types`, `orders`, `profiles` y `check_ins`.

### A4. Configurar los boletos
**Table Editor → ticket_types**. Borra los de ejemplo y crea los reales:

| Columna | Ejemplo | Nota |
|---|---|---|
| name | General | Lo ve el comprador y aparece en Stripe |
| price_cents | 10000 | Precio del boleto **en centavos**: $100.00 = 10000. Mínimo 1000. El 10% para la fundación se calcula sobre este |
| insurance_cents | 5000 | Seguro de accidentes por persona, en centavos. 0 = no se cobra |
| capacity | 500 | Vacío = sin límite |
| active | true | false = deja de venderse |
| sort_order | 1 | Orden en pantalla |

### A5. Configurar el registro de usuarios (Auth)
**Authentication → Sign In / Providers**
- **Email**: activado.
- **Confirm email**: recomendado activado (evita cuentas con correos falsos).
- Contraseña mínima: 8 (el formulario ya lo exige).

**Authentication → URL Configuration**
- **Site URL**: la URL de Cloudflare (p. ej. `https://plantilla-stripe.<cuenta>.workers.dev`). Mientras pruebas en local: `http://localhost:5173`.
- **Redirect URLs**: agrega la de Cloudflare, `https://*-plantilla-stripe.<cuenta>.workers.dev/**` (previews) y `http://localhost:5173/**`.

**Authentication → Emails → SMTP Settings**
- El correo que trae Supabase por defecto tiene un límite muy bajo de envíos por hora. Para la venta real configura un SMTP propio (Resend, SendGrid, Amazon SES o el de Google Workspace de KOA). Si no, los correos de confirmación dejarán de llegar en cuanto se registren varias personas a la vez.
- Opcional: en **Templates** traduce al español el correo de confirmación.

### A5b. Iniciar sesión con Google (y otros)

Con un proveedor activado, el comprador da **un clic** en "Continuar con Google", elige su cuenta y regresa al sitio con sesión iniciada. Si no tenía cuenta, se crea en ese momento, con nombre y correo tomados de Google. Si ya había elegido boletos, los encuentra igual al regresar.

Los botones que aparecen se controlan con la variable de **build** de Cloudflare `VITE_AUTH_PROVIDERS` (default: `google`). Por ejemplo, `google,apple,facebook`. **Activa cada proveedor en Supabase antes de agregarlo a la variable**; si no, el botón regresa con el mensaje "Ese método de inicio de sesión no está activado todavía".

`VITE_AUTH_EMAIL=false` oculta el registro con correo y contraseña. Si hay proveedores, el formulario de correo queda plegado tras "Usar mi correo".

#### Google (recomendado, gratis)
1. En [Google Cloud Console](https://console.cloud.google.com/) crea o elige un proyecto (p. ej. "KOA Boletos").
2. **Google Auth Platform**:
   - **Branding**: nombre de la app (lo verá el usuario: "Continuar a *KOA Boletos*"), correo de soporte y logo.
   - **Audience**: tipo **External**. Mientras esté "En pruebas", solo entran los correos que agregues como testers. Para la venta real, **publícala** (con los permisos básicos no requiere revisión de Google).
   - **Data Access**: agrega el scope `openid` (correo y perfil ya vienen por defecto).
3. **Clients → Create client → Web application**:
   - **Authorized JavaScript origins**: `https://plantilla-stripe.<cuenta>.workers.dev` (y tu dominio propio cuando lo tengas). Para pruebas locales, `http://localhost:5173`.
   - **Authorized redirect URIs**: la URL de *callback* que muestra Supabase en Authentication → Sign In / Providers → Google. Tiene la forma `https://xxxx.supabase.co/auth/v1/callback`.
4. Copia el **Client ID** y el **Client Secret**.
5. En Supabase → **Authentication → Sign In / Providers → Google**: actívalo y pega ambos valores.
6. Confirma que la URL del sitio esté en **Redirect URLs** (A5). El usuario regresa a la misma página desde la que dio clic.

#### Otros proveedores
Todos siguen la misma idea: crear una app en el portal de desarrolladores del proveedor, poner como *redirect URI* el callback de Supabase y pegar ID y secreto en Supabase.

| Proveedor | Valor en `VITE_AUTH_PROVIDERS` | Notas |
|---|---|---|
| Apple | `apple` | Requiere cuenta de **Apple Developer** (de pago). El usuario puede ocultar su correo y no compartir su nombre; entonces el escáner muestra su correo de relay |
| Facebook | `facebook` | App en Meta for Developers con "Facebook Login". Para el público general, la app debe pasar a modo **Live** |
| Microsoft | `azure` | Registro de app en Microsoft Entra (cuentas personales y de trabajo) |
| Discord | `discord` | Útil si el público viene de la comunidad de eSports de KOA |

#### Qué pasa con las cuentas
- **Mismo correo, distinto método:** si alguien se registró con correo y luego entra con Google usando ese mismo correo (verificado), Supabase lo trata como la **misma cuenta**: conserva sus boletos y su QR.
- **Nombre en el QR y en el escáner:** se toma de Google, Facebook, Microsoft o Discord automáticamente. El usuario puede cambiarlo después.
- **Staff:** también puede entrar con Google. El rol de staff se da igual (A9), con el correo de su cuenta de Google.

### A6. Revisar Realtime (alcancía en vivo)
**Realtime → Settings**: que los canales públicos estén permitidos. La alcancía usa un canal *broadcast* llamado `piggy-bank`. Si lo desactivas, igual se actualiza cada 30 segundos.

### A7. Secretos de las funciones
Crea `supabase/.env` (ya está en `.gitignore`, **nunca lo subas**):

```bash
STRIPE_SECRET_KEY=sk_test_...          # Parte B, paso B3
STRIPE_WEBHOOK_SECRET=whsec_...        # Parte B, paso B4
FOUNDATION_TICKET_BPS=1000             # 10%
FOUNDATION_BASIS=net                   # solo donaciones: net = descuenta comisión de Stripe
COMMISSION_BPS=0                       # % de comisión sobre el precio menos la fundación (500 = 5%)
PASS_FEES_TO_BUYER=true                # el comprador paga el cargo por servicio
SITE_URL=https://plantilla-stripe.<cuenta>.workers.dev
ALLOWED_ORIGIN=https://plantilla-stripe.<cuenta>.workers.dev,https://*-plantilla-stripe.<cuenta>.workers.dev
EVENT_NAME=Nombre del evento
FOUNDATION_NAME=Nombre de la fundación
ADMIN_REPORT_TOKEN=<openssl rand -hex 32>
PASS_QR_SECRET=<openssl rand -base64 48>
```

```bash
npx supabase secrets set --env-file supabase/.env
npx supabase secrets list              # verifica (muestra solo hashes)
```

> Supabase no permite secretos que empiecen con `SUPABASE_`; los de arriba no chocan.

### A8. Desplegar las funciones
```bash
npx supabase functions deploy
```
Despliega las 6 funciones con la configuración de `supabase/config.toml`, incluida la verificación de JWT de cada una. En **Edge Functions** del dashboard deben aparecer `create-checkout`, `stripe-webhook`, `order-status`, `my-pass`, `check-in` y `foundation-report`.

Si cambias un secreto no hace falta volver a desplegar. Si cambias código, sí.

### A9. Crear las cuentas de staff
1. Las personas de la puerta se registran en el sitio como cualquier usuario.
2. **SQL Editor**:
   ```sql
   update public.profiles set role = 'staff'
   where email in ('puerta1@koa.mx', 'puerta2@koa.mx');
   ```
3. Entran a `/staff/escanear` desde su celular.

### A10. Antes de abrir la venta
- **Billing → Upgrade to Pro** (evita que se pause el proyecto).
- Deja activado el **tope de gasto** (Spend cap).
- **Database → Backups**: confirma que hay respaldos diarios (vienen en Pro).

---

## Parte B — Stripe

### B1. Crear y activar la cuenta
1. Regístrate en [stripe.com](https://stripe.com) con país **México**.
2. Arranca en **modo de prueba** (switch "Test mode"). No requiere activar nada.
3. Para cobrar de verdad, **Activate payments** pide:
   - Tipo de negocio (persona moral o física) y **RFC**
   - Datos del representante legal e identificación oficial
   - **CLABE** de la cuenta bancaria donde caerá el dinero
   - Sitio web del evento (la URL de Cloudflare sirve) y descripción
   - **Descriptor de cobro**: lo que verá el comprador en su estado de cuenta, p. ej. `KOA EVENTO`

   La revisión puede tardar unos días: actívala con tiempo.

> ⚠ **Quién es el dueño de la cuenta importa:** el dinero de boletos **y donaciones** cae a esta cuenta. La fundación recibe su parte después, con el cheque. Revísenlo con su contador: cómo se facturan los boletos y cómo se documenta el dinero que es de la fundación.

### B2. Métodos de pago
**Settings → Payment methods**
- **Tarjetas**: activado (por defecto).
- **OXXO**: actívalo si quieren cobrar en efectivo. La plantilla lo soporta sin cambiar código (Checkout lo muestra solo). Antes de activarlo, conoce sus reglas:
  - La ficha dura **5 días** (configurable de 1 a 7). Mientras no venza, el boleto queda **apartado** en el cupo.
  - El pago se confirma **al siguiente día hábil**; el QR aparece hasta entonces.
  - Límite: de **$10 a $10,000 MXN** por pago.
  - **No se puede reembolsar** desde Stripe ni tiene contracargos. Si hay que devolver un pago en OXXO, se hace por fuera (transferencia) y la orden se ajusta a mano en la BD.
  - **Recomendación:** desactiven OXXO unos 5 días antes del evento, para que no queden fichas sin pagar el día del evento.
- **Meses sin intereses**: déjalo apagado (cuesta desde 5%).

### B3. Llaves de API
**Developers → API keys** (en modo prueba):
- `sk_test_…` → `STRIPE_SECRET_KEY` en `supabase/.env`.
- La llave publicable (`pk_test_…`) **no se usa**: el pago ocurre en la página de Stripe.

**Para producción (recomendado)**, crea una **llave restringida** en lugar de la secreta completa:

| Recurso | Permiso |
|---|---|
| Checkout Sessions | Write |
| PaymentIntents | Read |
| Charges | Read |
| Balance transaction sources | Read |
| Webhook Endpoints | Ninguno (se configura a mano) |

Si se filtra, el daño es mucho menor que con la llave completa.

### B4. Webhook
**Developers → Webhooks → Add endpoint**
- **Endpoint URL**: `https://xxxx.supabase.co/functions/v1/stripe-webhook`
- **Eventos**:
  - `checkout.session.completed`
  - `checkout.session.async_payment_succeeded`
  - `checkout.session.async_payment_failed`
  - `checkout.session.expired`
  - `charge.refunded`
- Guarda y copia el **Signing secret** (`whsec_…`) → `STRIPE_WEBHOOK_SECRET`, luego:
  ```bash
  npx supabase secrets set STRIPE_WEBHOOK_SECRET=whsec_...
  ```

### B5. Imagen y correos
- **Settings → Branding**: logo, ícono y color. Así se ve la página de pago de Stripe.
- **Settings → Public details**: nombre público, correo y teléfono de soporte.
- **Settings → Customer emails**: activa **Successful payments** (la página de "Gracias" le dice al comprador que le llegará su recibo).

---

## Parte C — Cloudflare

Detallado en el README, sección **"Desplegar en Cloudflare"**. En corto:
1. Workers & Pages → importar el repo. Build: `npm run build`. Deploy: `npx wrangler deploy`.
2. Variables de build: `VITE_SUPABASE_URL` y `VITE_SUPABASE_ANON_KEY` (la llave **pública**).
3. Con la URL resultante, actualiza `SITE_URL` y `ALLOWED_ORIGIN` (A7) y las URLs de Auth (A5).

---

## Parte D — Probar todo en modo prueba

Tarjetas de prueba de Stripe (cualquier fecha futura y cualquier CVC):

| Tarjeta | Resultado |
|---|---|
| `4242 4242 4242 4242` | Pago aprobado |
| `4000 0025 0000 3155` | Pide autenticación 3D Secure |
| `4000 0000 0000 0002` | Rechazada |

| # | Prueba | Resultado esperado |
|---|---|---|
| 1 | Registrarse | Llega el correo de confirmación; aparece en `profiles` |
| 2 | Comprar 2 boletos con `4242…` | Stripe muestra precio, seguro y cargo por servicio; `/gracias` muestra "✓ ¡Pago confirmado!", el desglose y el QR |
| 3 | Revisar la alcancía | Subió 10% del precio de los boletos (sin seguro ni cargo) |
| 4 | Volver a la página principal | Aviso "✓ Ya tienes 2 boletos pagados" |
| 5 | Donar $250 | La alcancía sube $250 menos la comisión |
| 6 | Cancelar en la página de Stripe | Regresa con "El pago se canceló"; no se cobra nada |
| 7 | Tarjeta rechazada `…0002` | Stripe muestra el error; no se crea pago |
| 8 | Escanear el QR con una cuenta staff | Muestra nombre y "Quedan: 2"; dar acceso a 1 → "Quedan: 1" |
| 9 | Escanear el mismo QR otra vez y dar acceso a 2 | Lo rechaza: solo queda 1 |
| 10 | Reembolsar la compra en el Dashboard | La orden pasa a "Reembolsado" y la alcancía baja |
| 11 | Reporte del cheque | `curl -H "x-admin-token: …" https://xxxx.supabase.co/functions/v1/foundation-report` |
| 12 | Webhook | Developers → Webhooks → tu endpoint: todos los eventos en 200 |

Si un evento del webhook sale en rojo: Supabase → Edge Functions → `stripe-webhook` → **Logs**.

---

## Parte E — Pasar a producción

1. Activa la cuenta de Stripe (B1) y desactiva "Test mode".
2. Crea una **llave live** (de preferencia restringida, B3) y un **webhook nuevo en modo live** (B4). Su `whsec_` es **distinto** al de prueba.
3. Actualiza los secretos:
   ```bash
   npx supabase secrets set STRIPE_SECRET_KEY=rk_live_... STRIPE_WEBHOOK_SECRET=whsec_...
   ```
4. Borra las órdenes de prueba:
   ```sql
   delete from public.check_ins;
   delete from public.orders;
   ```
5. Confirma precios y cupos en `ticket_types`.
6. Supabase en **Pro** (A10) y SMTP propio (A5).
7. Haz una compra real de un boleto barato y reembólsala, para validar el flujo de punta a punta.

---

## Parte F — Después del evento: el cheque

1. Exporta el detalle:
   ```bash
   curl -H "x-admin-token: $ADMIN_REPORT_TOKEN" \
     "https://xxxx.supabase.co/functions/v1/foundation-report?format=csv" -o fundacion.csv
   ```
2. Cruza el total con **Stripe → Reports → Balance** usando la columna `payment_intent`.
3. `totals.total_cents` del reporte JSON ÷ 100 = monto del cheque.
4. Guarda el CSV y el reporte de Stripe como respaldo para la fundación y el contador.
