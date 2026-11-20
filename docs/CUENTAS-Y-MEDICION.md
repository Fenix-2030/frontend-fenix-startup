# Cuentas externas: Google Cloud, GA4, GTM y Meta (SCRUM-14 · SCRUM-54)

Guía para el dueño. Todas las cuentas se crean **a tu nombre**, con el correo del proyecto.
Los menús de Google y Meta cambian de nombre seguido: si algo no calza exacto, busca la opción
equivalente. Ningún ID de esta guía es secreto (viajan al navegador), pero tampoco hace falta
pegarlos en Jira.

| Variable | Dónde va | Se saca de |
|---|---|---|
| `GOOGLE_CLIENT_ID` | backend (Heroku `fenix-backend`) | Google Cloud, paso 1 |
| `VITE_GOOGLE_CLIENT_ID` | frontend (Heroku `fenix-frontend`) | el mismo valor |
| `VITE_GTM_ID` | frontend | Google Tag Manager, paso 3 |
| `VITE_SITE_URL` | frontend | Origen público del sitio (SEO: canonical, og:*, sitemap). Opcional; ver `docs/STAGING.md` |

El ID de GA4 (`G-…`) y el del Pixel de Meta **no** van en la app: se cargan dentro de GTM.
Cambiar una variable `VITE_…` obliga a volver a desplegar el frontend.

---

## 1. Google Cloud: "Continuar con Google"

1. Entra a <https://console.cloud.google.com> con la cuenta del proyecto y acepta los términos.
   No hace falta activar facturación para esto.
2. Arriba, **Seleccionar proyecto → Proyecto nuevo** → nombre `fenix` → Crear.
3. Menú → **Google Auth Platform** (antes "Pantalla de consentimiento de OAuth") → Comenzar:
   - **Información de la app**: nombre `Fénix`, correo de asistencia.
   - **Público**: **Externo**.
   - **Contacto**: tu correo.
4. **Acceso a datos**: deja solo `openid`, `email` y `profile`. Son permisos básicos: Google no
   exige revisión de la app.
5. **Público → Publicar app** (estado *En producción*). Si queda en *Prueba*, solo entran los
   correos que agregues como usuarios de prueba.
6. **Clientes → Crear cliente** → tipo **Aplicación web** → nombre `Fénix web`:
   - **Orígenes de JavaScript autorizados**: `http://localhost:5173` y la URL real del frontend
     en Heroku (`https://fenix-frontend-xxxx.herokuapp.com`). Si después tienes dominio propio,
     agrégalo también.
   - **URIs de redireccionamiento**: déjalo vacío (el botón usa ventana emergente).
7. Copia el **ID de cliente** (termina en `.apps.googleusercontent.com`) y configúralo:
   ```bash
   heroku config:set -a fenix-backend GOOGLE_CLIENT_ID=EL_ID
   heroku config:set -a fenix-frontend VITE_GOOGLE_CLIENT_ID=EL_ID
   ```
   Para probar en tu WSL, ponlo en el `.env` de cada repo.

> La app une la cuenta de Google con una cuenta existente si el correo coincide. Por seguridad,
> esa cuenta deja de tener contraseña y desde ahí entra solo con Google.

## 2. Google Analytics 4

1. <https://analytics.google.com> → **Empezar a medir** → cuenta `Fénix`.
2. Propiedad `Fénix web`, zona horaria **Chile**, moneda **CLP**.
3. Plataforma **Web** → URL del frontend → nombre `Fénix web`.
4. Copia el **ID de medición** (`G-XXXXXXXXXX`). Lo usarás en GTM.
5. En el flujo web → **Medición mejorada** → engranaje → **desactiva "Cambios de página basados en
   el historial del navegador"**. La app ya envía su propio `page_view` en cada pantalla; si lo
   dejas activo, cada visita se cuenta dos veces.
6. Después de las primeras visitas: **Administrar → Eventos** → marca `sign_up` y `propose_match`
   como **eventos clave**.

## 3. Google Tag Manager

1. <https://tagmanager.google.com> → **Crear cuenta** → cuenta `Fénix`, país Chile, contenedor
   `fenix-web`, plataforma **Web**.
2. Copia el ID del contenedor (`GTM-XXXXXXX`) → `heroku config:set -a fenix-frontend VITE_GTM_ID=…`.
   Ignora el código que GTM te muestra para pegar: la app ya lo carga sola, después de fijar el
   consentimiento.
3. **Administrar → Configuración del contenedor** → activa **Habilitar la descripción general del
   consentimiento**.

**Variables** (Variables → Variables definidas por el usuario → Nueva → *Variable de capa de datos*):
`method`, `sport`, `sports`, `page_path`, `page_location`, `page_title` (cada una con el mismo nombre).

**Activadores** (Activadores → Nuevo → *Evento personalizado*):
- `CE - page_view`: nombre del evento `page_view`.
- `CE - sign_up`: nombre del evento `sign_up`.
- `CE - eventos Fénix`: nombre del evento
  `^(sign_up|login|create_team|create_venue|propose_match|accept_match|reject_match)$`
  con **Usar coincidencia de expresiones regulares** marcado.

**Etiquetas**:
1. **Etiqueta de Google** → ID `G-XXXXXXXXXX` → Configuración → parámetro `send_page_view` = `false`
   → activador **Initialization - All Pages**.
2. **GA4 – page_view**: tipo *Evento de Google Analytics*, ID `G-…`, nombre `page_view`,
   parámetros `page_location` = `{{page_location}}`, `page_path` = `{{page_path}}`,
   `page_title` = `{{page_title}}` → activador `CE - page_view`.
3. **GA4 – eventos Fénix**: mismo tipo, nombre del evento `{{Event}}`, parámetros
   `method`, `sport`, `sports` con sus variables → activador `CE - eventos Fénix`.
4. **Pixel de Meta** (después del paso 4): Plantillas → **Buscar en la galería** → "Facebook Pixel"
   (de *facebookarchive*) → agregar.
   - Etiqueta `Meta – PageView`: Pixel ID, evento `PageView` → activador `CE - page_view`.
   - Etiqueta `Meta – Registro`: Pixel ID, evento `CompleteRegistration` → activador `CE - sign_up`.
   - En ambas: **Configuración avanzada → Configuración de consentimiento → Requerir consentimiento
     adicional** → `ad_storage`. Así el Pixel solo corre si la persona aceptó cookies.

**Eventos de la landing (contrato SCRUM-87, decisión del founder 2026-11-04):**
- `hero_scroll`: un solo evento; la profundidad llega en el parámetro `percent` (25, 50, 75 o 100),
  una vez por umbral y visita. El evento llega siempre al `dataLayer` (con o sin consentimiento); el
  consentimiento lo aplican las etiquetas de GTM por Consent Mode, así que la etiqueta GA4/Pixel debe
  seguir requiriéndolo. No existen `hero_scroll_25/50/75/100`. En GTM:
  variable de capa de datos `percent`, activador de evento personalizado `hero_scroll` y, en GA4,
  parámetro `percent` = `{{percent}}`.
- `cta_crear_cuenta` y `cta_login`: parámetros `location` y `placement`. `location = landing` solo con
  `placement = cierre`; el resto (`inicio`, `final`, `barra`, `cabecera`) lleva `location = hero`.
  Revisa que ningún activador filtre `location = hero` si debe contar también los CTA del cierre.

Las etiquetas de Google respetan el Consent Mode solas. Prueba con **Vista previa** (Tag
Assistant): antes de aceptar el banner no debe aparecer ninguna cookie `_ga` ni `_fbp`; al
aceptar, sí. Cuando todo cuadre → **Enviar → Publicar**.

## 4. Meta: portfolio comercial y Pixel

1. <https://business.facebook.com> → **Crear un portfolio comercial** → nombre `Fénix`, tu nombre
   y un correo de trabajo (llega un correo para confirmar).
2. **Configuración → Cuentas**: agrega la **página de Facebook**, la **cuenta de Instagram** y crea
   (o agrega) la **cuenta publicitaria** con moneda **CLP** y zona horaria Chile.
3. **Administrador de eventos → Conectar orígenes de datos → Web** → nombre `Fénix web` → elige
   configurarlo **manualmente / con Google Tag Manager** → copia el **ID del dataset (Pixel)**
   y úsalo en el paso 3.4.
4. **Seguridad de la marca → Dominios**: verifica tu dominio cuando tengas uno propio (un
   `herokuapp.com` no se puede verificar porque no es tuyo).
5. **Usuarios → Personas**: agrega a quien maneje los anuncios con el rol justo, no como
   administrador total.

## 5. Pendientes que no son técnicos

- **Política de privacidad**: Google (pantalla de consentimiento) y Meta la piden para anunciar,
  y el banner de cookies debería enlazarla. Necesita tu razón social y un correo de contacto.
- **Dominio propio**: además del tema de sesión en Safari, lo necesitas para verificar el dominio
  en Meta.
