# Entorno de pruebas gratis: frontend en Netlify (SCRUM-55)

El backend va en Render y la base en Neon: guía completa en `docs/STAGING.md` del repo del
backend. Hazlo primero, porque aquí necesitas la URL del backend. Producción sigue en
Heroku (`docs/DEPLOY.md`).

## Pasos

1. <https://app.netlify.com> → **Add new project → Import an existing project → GitHub** →
   repo del frontend.
2. **Branch to deploy**: `develop`. Netlify lee `netlify.toml`: no cambies el comando de
   build ni la carpeta.
3. **Environment variables** (antes de desplegar):

   | Variable | Valor |
   |---|---|
   | `VITE_API_URL` | URL de Render, p. ej. `https://fenix-backend-pruebas.onrender.com` (sin `/` final, sin `/api`) |
   | `VITE_GOOGLE_CLIENT_ID` | El client ID web de Google (el mismo del backend) |
   | `VITE_GTM_ID` | Opcional. Déjala vacía hasta tener GTM; sin ella no aparece el banner de cookies. |
   | `VITE_SITE_URL` | Opcional (SCRUM-186). Origen público del sitio, `https://…` sin slash final: activa `canonical`, `og:url`, `og:image`, la línea `Sitemap:` de `robots.txt` y `sitemap.xml`. Vacía = se omiten. |

   Si `VITE_API_URL` falta o está mal, el build falla a propósito y el sitio anterior sigue en línea.
4. **Deploy**. Después, en **Site configuration → Change site name**, ponle un nombre fijo
   (p. ej. `fenix-pruebas` → `https://fenix-pruebas.netlify.app`).
5. Esa URL va en dos lugares:
   - Render → `CORS_ORIGINS` (exacta, sin `/` final) → **Save, rebuild and deploy**.
   - Google Cloud → cliente **Fénix web** → **Orígenes de JavaScript autorizados**.
6. **Site configuration → Build & deploy → Branches and deploy contexts**: **Deploy Previews:
   Don't deploy**. Cada preview tiene otra URL, que el backend y Google rechazarían.

Cambiar una variable `VITE_…` exige **Deploys → Trigger deploy**: se incrustan al compilar.

## Prueba rápida

Abre la URL de Netlify. La primera vez puede tardar ~1 min si el backend estaba dormido.
Crea una cuenta, entra con Google, recarga una ruta interna (p. ej. `/teams`): debe cargar,
no dar 404.

En Safari/iPhone la sesión se pierde al recargar (cookie entre dominios distintos). Es
esperado en este entorno; se arregla con dominio propio.
