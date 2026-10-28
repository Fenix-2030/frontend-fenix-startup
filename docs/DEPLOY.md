# Deploy a Heroku (SCRUM-21)

Runbook del frontend. El backend tiene el suyo en `backend-fenix-startup/docs/DEPLOY.md`
(incluye el smoke test, que revisa los dos).

## Cómo funciona

- Heroku instala dependencias y, como existe `heroku-postbuild`, corre ese script en vez de
  `build`:
  1. `scripts/check-build-env.mjs` exige `VITE_API_URL` con `https`, sin `/` final y sin `/api`.
     Si falla, el build se corta y Heroku sigue sirviendo la versión anterior.
  2. `npm run build` (`tsc && vite build`). `VITE_API_URL` queda incrustada en el bundle:
     **cambiarla obliga a volver a desplegar**.
- `Procfile`: `web: npm start` → `serve` sirve `dist/` en `$PORT` según `serve.json`:
  - cualquier ruta desconocida devuelve `index.html` (React Router resuelve `/partidos/…`);
  - `assets/*` (con hash en el nombre) se guarda en caché un año; `index.html` nunca;
  - cabeceras de seguridad básicas (`nosniff`, `DENY` en iframes, HSTS, Referrer-Policy).

## Precondiciones (una sola vez)

```bash
heroku create fenix-frontend --region us
heroku config:set -a fenix-frontend VITE_API_URL=https://fenix-backend.herokuapp.com
```

En el backend, `CORS_ORIGINS` debe ser exactamente `https://fenix-frontend.herokuapp.com`.

### Sesión en Safari con dominios herokuapp.com

`herokuapp.com` es un sufijo público: para el navegador, `fenix-frontend.herokuapp.com` y
`fenix-backend.herokuapp.com` son sitios distintos, así que la cookie de sesión del backend
cuenta como cookie de terceros. **Safari (y Chrome en incógnito o con cookies de terceros
bloqueadas) la descarta**: se puede iniciar sesión, pero al recargar la página se pierde.

La solución es un dominio propio con los dos en el mismo sitio, por ejemplo `fenix.cl` (o
`app.fenix.cl`) para el frontend y `api.fenix.cl` para el backend:

```bash
heroku domains:add app.fenix.cl -a fenix-frontend
heroku domains:add api.fenix.cl -a fenix-backend
# Crea en tu DNS los CNAME que muestran esos comandos. Luego:
heroku config:set -a fenix-backend CORS_ORIGINS=https://app.fenix.cl
heroku config:set -a fenix-frontend VITE_API_URL=https://api.fenix.cl   # y vuelve a desplegar
```

## Deploy

Solo con autorización explícita del dueño ("Pasa a producción"). Primero el backend (las
migraciones corren ahí), después el frontend.

```bash
git fetch origin && git checkout main && git pull
heroku git:remote -a fenix-frontend -r heroku-frontend
git push heroku-frontend main
```

Luego corre el smoke test del backend con las dos URLs.

## Si algo falla

- **Build falló por `VITE_API_URL`**: corrige la variable y repite el `git push`.
- **Pantalla en blanco o "no se pudo conectar"**: revisa `VITE_API_URL` y `CORS_ORIGINS`; abre
  la consola del navegador para ver si es CORS.
- **Rollback**: `heroku releases:rollback vNN -a fenix-frontend`.
