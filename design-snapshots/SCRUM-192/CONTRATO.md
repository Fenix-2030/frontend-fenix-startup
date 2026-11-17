# CONTRATO de API — SCRUM-192 "Cerrar el MVP" (congelado por el PfM, 2026-11-16)

Frontend y backend construyen contra este contrato. Si el backend necesita desviarse, lo anota en el
HANDOFF de su tarjeta y avisa en la tarjeta de frontend correspondiente antes de mergear.

Convenciones: las mismas de la API actual (prefijo `/api`, cookies de sesión, forma de error y
paginación por cursor ya usadas en `matches` y `posts`). Fechas en ISO 8601 UTC. Los códigos de error
de abajo van en el campo de código que ya usa la API.

## 1. Invitación por enlace (SCRUM-193 BE · SCRUM-194 FE)

`InviteLink = { token, url, expiresAt, slotsLeft: number|null, createdAt }`
(`slotsLeft` es `null` si el equipo no tiene tope de plantel; el FE entonces solo muestra el vencimiento.)

| Método y ruta | Quién | Respuesta |
|---|---|---|
| `GET /api/teams/:teamId/invite-link` | capitán | `200 { link: InviteLink|null, joined: [{ userId, name, joinedAt }] }` |
| `POST /api/teams/:teamId/invite-link` | capitán | `200 InviteLink` (devuelve el activo si existe; si no, crea uno) |
| `POST /api/teams/:teamId/invite-link/rotate` | capitán | `200 InviteLink` (anula el anterior y crea otro) |
| `GET /api/invites/:token` | público | `200 { team: { id, name, sport, comuna, memberCount, maxMembers: number|null }, invitedBy: { name }, nextMatch: { rivalName, startAt, venueName }|null, expiresAt, slotsLeft }` |
| `POST /api/invites/:token/accept` | con sesión | `200 { teamId, alreadyMember: boolean }` |

Errores de las dos rutas de `/api/invites`: `404 INVITE_NOT_FOUND` (token inexistente o equipo
archivado), `410 INVITE_EXPIRED`, `410 INVITE_REVOKED`, `409 TEAM_FULL`. Sin sesión en `accept`: `401`.
Vigencia: 7 días o hasta completar cupos. Un solo enlace activo por equipo. La vista pública no expone
correos ni datos de jugadores.

Ruta de la app: `/i/:token` (pública, `noindex`).

## 2. Notificaciones (SCRUM-195 BE · SCRUM-196 FE)

```
Notification = {
  id, type, category: "partidos"|"muro"|"equipo", read: boolean, createdAt,
  actor: { name }|null, actorCount: number,          // actorCount > 1 solo en POST_CHEER agrupada
  team: { id, name }|null,
  match: { id, homeTeamName, awayTeamName, startAt, venueName }|null,
  post: { id, excerpt }|null,
  comment: { id, excerpt }|null
}
```

| `type` | `category` | Para quién | Destino en la app |
|---|---|---|---|
| `CHALLENGE_RECEIVED` | partidos | capitán rival | detalle del desafío (versus) |
| `CHALLENGE_ACCEPTED` | partidos | capitán que propuso | detalle del partido |
| `CHALLENGE_DECLINED` | partidos | capitán que propuso | detalle del partido |
| `RESULT_PENDING` | partidos | ambos capitanes | cargar resultado |
| `RESULT_CONFIRMED` | partidos | ambos capitanes | cartel de resultado |
| `RESULT_DISPUTED` | partidos | ambos capitanes | marcadores distintos |
| `POST_COMMENT` | muro | autor de la publicación | `/muro/p/:postId` con el comentario resaltado |
| `POST_CHEER` | muro | autor de la publicación (agrupada por publicación) | `/muro/p/:postId` |
| `TEAM_MEMBER_JOINED` | equipo | capitán | detalle del equipo |

| Método y ruta | Respuesta |
|---|---|
| `GET /api/notifications?cursor=&limit=&category=` | `200 { items: Notification[], nextCursor: string|null }` (más nuevas primero; `category` opcional) |
| `GET /api/notifications/unread-count` | `200 { total, byCategory: { partidos, muro, equipo } }` |
| `POST /api/notifications/read` con `{ ids?: string[] }` | `204` (sin `ids` = todas). Idempotente |
| `GET /api/posts/:postId` | `200` una publicación con la misma forma que un ítem del feed; `404` si no existe o no es visible para el usuario |

Nunca se notifica al propio actor. Aviso emergente en el FE: solo `CHALLENGE_RECEIVED`,
`CHALLENGE_ACCEPTED` y `CHALLENGE_DECLINED`. Sin websockets: el FE consulta `unread-count` al cargar,
al volver a la pestaña y cada 60 s.

Rutas de la app: `/notificaciones` y `/muro/p/:postId`.

## 3. Cierre del partido (SCRUM-197 BE · SCRUM-198 FE)

```
Report  = { home: number, away: number, notPlayed: false } | { notPlayed: true }
Closure = {
  status: "PENDING" | "WAITING_RIVAL" | "WAITING_ME" | "DISPUTED" | "PLAYED" | "NOT_PLAYED",
  myReport: Report|null, rivalReport: Report|null,
  result: { home: number, away: number }|null       // solo en PLAYED
}
```
`home`/`away` siguen el orden local/visita del partido (el equipo que propuso es `home`), enteros 0–99.
`status` es relativo a quien consulta: `PENDING` nadie reportó; `WAITING_RIVAL` reporté yo;
`WAITING_ME` reportó el rival; `DISPUTED` ambos reportaron distinto.

| Método y ruta | Respuesta |
|---|---|
| `GET /api/matches/:id` | agrega `closure: Closure|null` (`null` si el partido no está confirmado o aún no termina) |
| `PUT /api/matches/:id/result` con `Report` | `200 { closure: Closure }` |
| `GET /api/matches/head-to-head?teamA=&teamB=` | `200 { teamAWins, teamBWins, draws, played }` (solo partidos `PLAYED`) |
| `GET /api/matches?pendingResult=true` | lista habitual, solo partidos terminados sin cerrar donde el usuario es capitán |

Errores de `PUT …/result`: `403` si no es capitán de uno de los dos equipos, `409 MATCH_NOT_CONFIRMED`,
`409 MATCH_NOT_FINISHED`, `409 MATCH_ALREADY_CLOSED`, `400` de validación.
Reglas: cada capitán puede corregir su reporte mientras no esté cerrado; al coincidir los dos, se cierra
(`PLAYED` o `NOT_PLAYED`); un partido cerrado no se edita ni se cancela.

Revancha: sin endpoint nuevo; el FE abre el flujo de lanzar desafío con rival y cancha precargados.

## 4. Muro con resultado (SCRUM-199)

- `POST /api/posts` acepta `matchId` opcional (además del texto). Solo un capitán de ese partido y solo
  si está `PLAYED`; si no, `422 MATCH_NOT_PLAYED` o `403`.
- Cada ítem del feed (y `GET /api/posts/:postId`) agrega
  `match: { id, home: { teamId, name }, away: { teamId, name }, result: { home, away }, playedAt, venueName }|null`.
