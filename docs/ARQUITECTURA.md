# Arquitectura de Brote

Brote sigue una **arquitectura en capas** con la separación que pide la asignatura:

- **Backend:** capa **API** (presentación del servidor) → capa de **lógica de negocio** → capa de **acceso a datos**, cada una en su propio módulo.
- **Frontend:** capa de **presentación** (interfaz) y **cliente de la API** (comunicación con el servidor), también separadas.
- El **servidor entrega el cliente** (`public/`) desde el mismo origen, así que no hay problemas de CORS.

La regla de oro: **cada capa solo conoce a la de debajo, y la lógica de negocio no sabe nada de HTTP ni de MongoDB.**

## 1. Visión general

```mermaid
flowchart TB
  subgraph Navegador["Navegador (public/)"]
    UI["Presentación<br/>js/ui/*  (DOM, eventos, gráficos)"]
    CL["Cliente de la API<br/>js/api/*  (fetch)"]
    UI --> CL
  end

  subgraph Servidor["Servidor Node.js (src/)"]
    API["Capa API<br/>src/api  (Express: rutas, sesión, errores HTTP)"]
    LOG["Capa lógica<br/>src/logic  (servicios: reglas de negocio)"]
    DAT["Capa de acceso a datos<br/>src/data  (repositorios)"]
    DOM["Dominio compartido<br/>src/domain  (constantes, escenarios, fechas, errores)"]
    EXT["Integraciones<br/>src/integrations  (correo, Google)"]
    API --> LOG
    LOG --> DAT
    LOG -.-> EXT
    API -.-> DOM
    LOG -.-> DOM
    DAT -.-> DOM
  end

  CL -- "HTTP / JSON  /api/*" --> API
  DAT --> M[("MongoDB Atlas")]
  DAT -. "alternativa" .-> MEM[("Memoria<br/>(pruebas / demo)")]
  EXT --> G(["Google · SMTP"])
```

`src/composition.js` (la **raíz de composición**) es el único sitio que conoce las tres capas a la vez: crea los repositorios, se los inyecta a los servicios y entrega los servicios a la capa API.

```mermaid
flowchart LR
  R["crearRepositorios('mongo' | 'memory')"] --> S["crearServicios({ repos, google, mailer, logger, config })"] --> A["crearApp({ services })"]
```

## 2. Responsabilidades de cada capa

| Capa | Carpeta | Hace | **No** hace |
|---|---|---|---|
| **API** | `src/api` | Recibe la petición HTTP, llama a **un** servicio y escribe la respuesta. Gestiona cookie/JWT, cabeceras de seguridad, límites de peticiones, zona horaria y la traducción de errores a códigos HTTP. | Reglas de negocio. Acceso a la base de datos. |
| **Lógica** | `src/logic` | Todas las reglas: validaciones, quién puede hacer qué, el motor del mundo (crecer/destruir/deshacer), estadísticas, logros, administración. Lanza `DomainError` con un código (`BAD_REQUEST`, `FORBIDDEN`…). | Usar Express, cookies, JWT ni Mongoose. Importar la capa de datos (le llega **inyectada**). |
| **Datos** | `src/data` | Guardar y leer. Un repositorio por entidad (`users`, `tasks`, `worlds`, `moods`, `phrases`, `activity`, `audit`) con **dos implementaciones**: `mongo/` y `memory/`. Traduce errores de Mongoose a errores de dominio. | Decidir reglas de negocio. Conocer Express. |
| **Dominio** | `src/domain` | Núcleo compartido sin dependencias: constantes, catálogo de escenarios, fechas, constructores de entidades y `DomainError`. | Depender de nada externo. |
| **Integraciones** | `src/integrations` | Servicios externos: envío de correo (nodemailer) y verificación del token de Google. | — |

### Dependencias permitidas (y vigiladas por un test)

```
api ───────────► domain            (la lógica llega inyectada, no se importa)
logic ─────────► domain            (los repositorios y servicios externos llegan inyectados)
data ──────────► domain
integrations ──► (npm)
composition.js ► api, logic, data, integrations   ← única excepción: conecta las capas
```

`spec/architecture/capasSpec.js` **lee el código fuente** y falla si alguien rompe estas fronteras (por ejemplo, si `src/logic` importa `mongoose` o `express`, si Mongoose aparece fuera de `src/data/mongo`, o si el frontend usa `fetch` fuera de `public/js/api/http.js`).

## 3. Estructura de carpetas

```
Brote/
├── server.js                 # Arranque: compone las capas, abre el puerto y conecta la base de datos
├── src/
│   ├── composition.js        # Raíz de composición (datos → lógica → API)
│   ├── config.js · logger.js
│   ├── domain/               # constants · scenarios · dates · entities · errors
│   ├── data/                 # CAPA DE ACCESO A DATOS
│   │   ├── index.js          #   crearRepositorios('mongo' | 'memory')
│   │   ├── mongo/            #   schemas (Mongoose) + un repositorio por entidad
│   │   └── memory/           #   misma interfaz, en memoria
│   ├── logic/                # CAPA LÓGICA DE NEGOCIO
│   │   ├── index.js          #   crearServicios({ repos, google, mailer, logger, config })
│   │   └── authService · userService · taskService · worldService · moodService
│   │       phraseService · statsService · adminService · policies · validators · lock · hasher
│   ├── api/                  # CAPA API
│   │   ├── createApp.js      #   Express: helmet, CSP, límites, rutas
│   │   ├── routes/           #   auth · user · tasks · city · scenarios · moods · phrases · admin
│   │   └── middleware/       #   session (cookie+JWT) · errors · tz · limits · requestLogger
│   └── integrations/         # email.js · google.js
├── public/                   # FRONTEND (lo sirve el propio servidor)
│   ├── index.html · css/ · img/ · manifest.webmanifest
│   └── js/
│       ├── main.js           #   punto de entrada
│       ├── api/              #   CLIENTE DE LA API  (http.js es el único que usa fetch)
│       └── ui/               #   PRESENTACIÓN  (una vista por archivo)
├── spec/                     # Pruebas (ver §7)
└── docs/ARQUITECTURA.md
```

## 4. Qué pasa cuando completas una tarea

```mermaid
sequenceDiagram
  participant UI as Presentación (ui/tasks.js)
  participant CL as Cliente API (api/tasks.js)
  participant R as Ruta (api/routes/tasks.js)
  participant S as TaskService (logic)
  participant W as WorldService (logic)
  participant D as Repositorios (data)
  UI->>CL: api.tasks.update(id, { status: 'done' })
  CL->>R: PUT /api/tasks/:id   (cookie de sesión + X-Timezone)
  Note over R: verificarSesion → req.userId, req.today
  R->>S: tasks.update(userId, id, body, today)
  S->>S: valida el estado y los campos
  S->>D: tasks.claimStatus(…)  (reserva atómica)
  S->>W: transition(task, 'done', today)
  W->>D: worlds.compareAndSwap(…)  (control de concurrencia)
  W->>D: activity.create(…)
  S-->>R: { task, city, effect }
  R-->>CL: 200 JSON
  CL-->>UI: datos
  UI->>UI: repinta lista, tablero y nivel
```

Si algo falla, la lógica lanza un `DomainError('CONFLICT', …)` (u otro). La capa API lo convierte en `409` en **un único sitio** (`api/middleware/errors.js`); la lógica nunca maneja números HTTP.

## 5. Capa de acceso a datos: intercambiable

La capa lógica solo conoce la **interfaz de los repositorios**, por ejemplo:

```js
repos.tasks.findOwned(userId, id)                 // → tarea | null
repos.tasks.claimStatus(userId, id, from, to)     // → boolean (compare-and-set atómico)
repos.worlds.compareAndSwap(worldId, rev, datos)  // → mundo | null (si otro escribió antes)
```

Hay dos implementaciones con **exactamente la misma interfaz**:

| Implementación | Para qué |
|---|---|
| `data/mongo` | Producción (MongoDB Atlas) |
| `data/memory` | Pruebas unitarias de la lógica y modo demo (`STORAGE=memory`) |

Cambiar de base de datos (p. ej. a PostgreSQL) = escribir una carpeta `data/postgres` con las mismas funciones y cambiar **una línea** en la composición. **La lógica no se modifica.**

Esto no es solo teoría, está probado:

- `spec/data/repositoryContractSpec.js` ejecuta **las mismas 14 pruebas contra memoria y contra MongoDB**. Si pasan en las dos, la lógica no puede notar la diferencia.
- `spec/appEnMemoriaSpec.js` levanta **la aplicación entera** (API + lógica + datos) sobre memoria, sin MongoDB.
- Puedes arrancar la app sin base de datos: `STORAGE=memory JWT_SECRET=algo node server.js`.

## 6. Decisiones de diseño

- **Inyección de dependencias** (`crearServicios({ repos, google, mailer, … })`): los servicios reciben lo que necesitan en vez de importarlo. Así se prueban con dobles (correo y Google simulados) y sin base de datos.
- **Errores de dominio con código, no con número HTTP.** La lógica dice *qué* pasó (`FORBIDDEN`); la API decide *cómo* se cuenta (403).
- **Autorización en la lógica.** Las rutas de administración están protegidas en la API (`soloAdmin`), **y además** cada método de `AdminService` vuelve a comprobar que quien actúa es administrador. Si mañana otra ruta o un script usara el servicio, la regla seguiría aplicándose. Un test comprueba que un usuario normal no puede ejecutar *ninguna* operación de administración.
- **Reglas de cuenta centralizadas** (`logic/policies.js`): borrar un usuario con todos sus datos, no dejar la app sin administradores y auditar las acciones están en un único sitio usado por el perfil y por el panel de administración.
- **Concurrencia en el repositorio, no en la lógica de negocio:** la lógica pide `compareAndSwap` y `claimStatus`; cómo se hace atómico (Mongo `findOneAndUpdate` o memoria) es cosa de cada implementación.
- **Sesión en la capa API.** La cookie `httpOnly` y el JWT son un detalle de HTTP; la decisión de si la sesión sigue valiendo (usuario suspendido, contraseña cambiada) la toma `AuthService.validateSession`.
- **Frontend sin framework ni *bundler*:** módulos ES nativos (`<script type="module">`). Las vistas no se importan entre sí en círculo: las acciones globales (`show`, `renderAll`…) se registran en `ui/state.js → hooks`.

## 7. Registro de actividad y manejo de errores

- **Logs** (`src/logger.js`): una línea por evento con fecha, nivel, nombre y datos (`INFO auth.login {"email":"…"}`). Se registran el arranque, cada petición (`http`), los registros, accesos (también los fallidos), cambios de contraseña, bajas de cuenta y **todas las acciones de administración** (además se guardan en la colección `Audit`, visible en el panel). Cloud Run recoge la salida estándar como logs.
- **Errores:** la lógica lanza `DomainError`; la API los traduce a `400/401/403/404/409/502/503`; los errores no previstos devuelven `500 {"error":"Error del servidor"}` y se registran con su traza (sin enseñarla al usuario).

## 8. Pruebas

| Grupo | Dónde | Necesita BD | Qué demuestra |
|---|---|---|---|
| Lógica de negocio | `spec/logic` (86) | **No** | Reglas de cuenta, autorización, mundo, tareas, ánimo, estadísticas, administración |
| Arquitectura | `spec/architecture` (10) | **No** | Que las capas no se saltan las fronteras (backend y frontend) |
| App completa en memoria | `spec/appEnMemoriaSpec.js` (7) | **No** | Que toda la app funciona sin MongoDB |
| Contrato de repositorios | `spec/data` (14 × 2) | Solo la variante Mongo | Memoria y MongoDB se comportan igual |
| API + MongoDB (extremo a extremo) | `spec/*Spec.js` (57) | Sí | Rutas, cookies, correo, Google, concurrencia, zonas horarias… |

`npm run test:unit` ejecuta los 103 tests sin base de datos en poco más de un segundo; `npm test` ejecuta los 188.

## 9. Paleta del mundo y bonificaciones secretas

Dos funciones de juego construidas sobre las capas ya existentes (sin romper ninguna frontera):

- **Paleta («qué crece»).** Cada usuario puede elegir, por escenario y tipo de tarea, qué elemento crece al completar una tarea (o dejarlo al azar). Se guarda en `User.growChoice` (`{ escenario: { tipo: emoji } }`), `UserService.setGrowChoice` valida que el emoji exista para ese tipo y escenario, y `WorldService.transition` lo aplica al completar (si la elección ya no existe, cae al azar). API: `PUT /api/user/grow`.
- **Bonificaciones secretas.** Reglas ocultas, definidas como datos en `logic/bonusRules.js` (identificador, XP, momento de evaluación, condición pura). `BonusService` las evalúa **tras** completar una tarea o terminar una sesión Pomodoro y las guarda en el historial de actividad (`kind: 'bonus'`). Como el XP se calcula siempre desde el historial, **deshacer una tarea retira sus bonificaciones** automáticamente. Un fallo al evaluarlas nunca impide completar la tarea (está cubierto por un test). Ninguna pantalla las anuncia: el cliente solo recibe una bonificación cuando salta (`bonuses` en la respuesta) y la lista de las ya descubiertas (`bonificaciones` en `/user/stats`), sin revelar nombres ni cuántas faltan. Para añadir o quitar una regla basta con editar la lista de `bonusRules.js`.

## 10. Cómo añadir una funcionalidad (ejemplo: «etiquetas» en las tareas)

1. **Dominio:** constantes o constructores nuevos en `src/domain` (si hace falta).
2. **Datos:** campos en el esquema de `data/mongo/schemas.js` y métodos en `taskRepository` — en **las dos** implementaciones (`mongo/` y `memory/`); el test de contrato te avisa si difieren.
3. **Lógica:** la regla en `logic/taskService.js` (validación, límites…) y su test en `spec/logic`.
4. **API:** una ruta fina en `api/routes/tasks.js` que llame al servicio.
5. **Frontend:** una función en `public/js/api/` y su pintado en `public/js/ui/`.
