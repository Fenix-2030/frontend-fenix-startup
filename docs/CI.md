# CI con runner self-hosted en WSL (SCRUM-20)

Los dos repos (`backend-fenix-startup` y `frontend-fenix-startup`) corren su CI en un runner
**de la organización Fenix-2030** instalado en tu WSL. Un solo runner atiende a los dos repos.
Si no está encendido, los jobs quedan "Queued" hasta que lo levantes: no fallan ni se pierden.

Los workflows piden las etiquetas `self-hosted`, `linux` y `fenix`.

## Instalar el runner (una sola vez, en WSL)

1. En GitHub, abre **Fenix-2030 → Settings → Actions → Runners → New runner → New self-hosted
   runner** y elige **Linux / x64**. GitHub muestra los comandos con un token que dura 1 hora.
2. En la terminal de WSL:

   ```bash
   mkdir -p ~/actions-runner && cd ~/actions-runner
   # Pega aquí los comandos "Download" que muestra GitHub (curl + tar).
   ./config.sh --url https://github.com/Fenix-2030 --token EL_TOKEN_DE_GITHUB \
     --name wsl-fenix-1 --labels fenix --unattended
   ```

3. Déjalo corriendo como servicio para que arranque solo:

   ```bash
   sudo ./svc.sh install
   sudo ./svc.sh start
   sudo ./svc.sh status   # debe decir "active (running)"
   ```

   Si `svc.sh` dice que no hay systemd, actívalo en WSL: agrega a `/etc/wsl.conf`

   ```ini
   [boot]
   systemd=true
   ```

   y en PowerShell corre `wsl --shutdown`; vuelve a abrir Ubuntu y repite el paso 3.
   Sin servicio también funciona con `./run.sh`, pero se apaga al cerrar la terminal.

4. En **Settings → Actions → Runners** debe aparecer `wsl-fenix-1` en verde ("Idle").

Más capacidad: repite el paso 2 en otra carpeta (`~/actions-runner-2`) con `--name wsl-fenix-2`.

## Qué revisa cada repo

- **Backend**: typecheck, lint, tests unitarios (cobertura ≥ 60 %), `npm audit` y, si existe el
  secreto `TEST_DATABASE_URL`, tests de integración contra Postgres.
- **Frontend**: lint (0 warnings), tests (cobertura ≥ 60 %), build (`tsc` + vite) y `npm audit`.
  En paralelo, el job `lighthouse` mide 8 URLs en mobile y desktop contra umbrales que solo suben
  (SCRUM-182, ver [LIGHTHOUSE.md](LIGHTHOUSE.md)); necesita Chrome en el runner o lo instala solo.

## Tests del frontend cortados por tiempo en el runner (SCRUM-210)

**Síntoma:** `npm test` falla con `Test timed out in 5000ms` en tests que en local pasan en ~1 s.

**Causa:** esos tests son trabajo de CPU en jsdom (render, eventos y consultas por rol), sin esperas
de tiempo real, y el runner les da poca CPU. `vitest run` lanza un worker por CPU lógica menos una
(en el registro se ven hasta 15 archivos de test a la vez) y la velocidad del runner cambia de una
corrida a otra. Los 8 jobs `lint · test · build · audit` del 17-11 revisados (distintas ramas,
1474–1526 tests; hora UTC):

| Inicio | Suite completa | Arranque por archivo | 1.er test de `NewVenue.test.tsx` | Tests cortados |
| ------ | -------------- | -------------------- | -------------------------------- | -------------- |
| 02:23  | 63 s           | 1,6 s                | 4,2 s                            | 0              |
| 13:30  | 58 s           | 1,4 s                | 3,6 s                            | 0              |
| 22:00  | 82 s           | 2,3 s                | más de 5 s                       | 1              |
| 22:02  | 84 s           | 2,3 s                | más de 5 s                       | 1              |
| 22:28  | 135 s          | 4,0 s                | más de 5 s                       | 34             |
| 22:32  | 136 s          | 4,3 s                | más de 5 s                       | 32             |
| 22:36  | 78 s           | 2,1 s                | más de 5 s                       | 1              |
| 23:09  | 59 s           | 1,5 s                | 3,7 s                            | 0              |

Dentro de un mismo job (22:02), los tests de `VenueForm.test.tsx` que hacen la misma preparación
tardaron 3,0–3,7 s mientras corrían 5–15 archivos a la vez y 0,7–0,9 s cuando quedaban 2: el tiempo
depende de cuánta CPU le toca al test, no del test. Aun en las corridas verdes el test más caro
quedaba a menos de 1,5 s del límite.

**En los tests:** no teclees datos de preparación letra a letra (`user.type` despacha 5 eventos y
un render por carácter): usa `fillField` (`src/test/fill-field.ts`), que pega el valor con un solo
`input`. Los archivos que recorren flujos completos con user-event usan un tope de 15 s
(`vi.setConfig({ testTimeout: 15_000 })`, como `NewMatch.test.tsx` desde SCRUM-155): un test colgado
sigue fallando. No se reintenta hasta que pase.

**Chequeo del runner** (en WSL, cuando la suite pasa de ~65 s o hay tests cortados). La línea
`Duration` y la de `startup each` al final de `npm test` son el termómetro: en las corridas sanas
fueron ≤ 63 s y ≤ 1,6 s.

```bash
nproc                                   # CPUs lógicas que ve WSL: vitest usa una menos como workers
free -h                                 # memoria y swap de WSL (cada worker es un proceso con jsdom)
uptime                                  # carga de la máquina antes de lanzar el job
pgrep -af 'chrome|lhci|vitest|serve'    # procesos que quedaron de corridas anteriores (p. ej. de lighthouse)
```

Si `nproc` es mucho mayor que los núcleos físicos, o la carga ya es alta sin ningún job, la suite
va a correr lenta. Qué causa la variación entre corridas (uso del PC, temperatura, memoria de WSL o
procesos huérfanos) no se pudo ver desde los registros: queda por revisar en la máquina. Limitar
los workers de vitest en el runner (`--maxWorkers`) debería bajar el tiempo por test (ver el dato de
arriba); es un cambio de configuración de CI y queda como decisión pendiente.

## Tests de integración (backend, opcional pero recomendado)

Usan el Postgres 17 local de WSL con una base que **debe** llamarse `fenix_test`:

```bash
sudo -u postgres psql -c "CREATE DATABASE fenix_test OWNER fenix;"
```

Luego en **backend-fenix-startup → Settings → Secrets and variables → Actions → New repository
secret**: nombre `TEST_DATABASE_URL`, valor `postgresql://fenix:fenix@localhost:5432/fenix_test`.
Sin ese secreto, el paso de integración se salta y el resto del CI corre igual.

## Seguridad

El runner ejecuta el código de cada PR en tu máquina. Está bien mientras los repos sean privados
y solo los pueda modificar gente de confianza. No lo conectes a repos públicos.
