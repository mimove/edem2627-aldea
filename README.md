# 🌍 Reto Colaborativo EDEM · La Aldea del Valle (2026–2027)

Bienvenidos al mundo virtual autónomo del **Máster en Big Data & Cloud de EDEM**.

Este repositorio contiene una aldea **pixel-art 2D en tiempo real** (**FastAPI + Server-Sent Events + PostgreSQL 17 + Docker Compose**) donde **4 habitantes autónomos** talan bosques, cruzan puentes para picar mineral, cultivan, pescan en la laguna, investigan códices y estrellas, hornean pan, comercian, descansan de noche, levantan monumentos, dirigibles y dos aldeas satélite, evolucionan por **8 Eras de Civilización**, investigan un **Árbol de 8 Tecnologías**, desbloquean **títulos míticos y mascotas**, viajan a otras aldeas por el **Portal Astral de Mundos** y persisten cada acción en PostgreSQL.

No existe un *boilerplate* recortado aparte: **toda la clase parte de esta aldea completa** y cualquier mejora voluntaria se construye encima sin romper lo que ya funciona.

---

## Prácticas E2E

1. **[Aldea local y PostgreSQL](docs/01-aldea-postgresql.md):** genera tu propio mundo procedural por semilla, despliega los contenedores y consulta sus datos manualmente con `psql` o DBeaver.
2. **[Aldeas conectadas mediante una VM](docs/02-aldeas-conectadas.md):** despliega una segunda aldea con distinto mapa en VirtualBox y envía habitantes entre mundos a través del Portal.

Si la VM deja de responder, consulta el [diagnóstico de red y recuperación del adaptador](docs/02-aldeas-conectadas.md#la-vm-deja-de-responder-adaptador-de-red-bloqueado).

Después podrás proponer mejoras y otros usos con ayuda de IA siguiendo el flujo colaborativo de este repositorio.

---

## ✨ Qué incluye la aldea de serie

- **Mundos procedurales únicos por semilla (`tools/create_world.py`):** cada semilla genera de forma determinista un bioma distinto (*Valle Esmeralda*, *Cerezos en Flor*, *Otoño Dorado*, *Pradera Soleada*, *Manantial Alpino*), cauce de río serpenteante con cascada y lagos, puentes, red orgánica de caminos, distritos desplazados o especulares, bosques y habitantes con nombres, oficios y paletas propios.
- **Portal de Mundos y viajes inter-aldea tolerantes a fallos:** los aldeanos cruzan a otras máquinas mediante un arco rúnico con vórtice y rayo de teletransporte, conservan su identidad de origen (`origin_world_id`, `origin_npc_id`), lucen insignia de visitante, entregan un regalo cultural al llegar (`+5🪵 +5🪨 +5🌾`), ganan `+45% XP` trabajando en otro mundo y traen `+25🪙` de recuerdo al volver a casa (`🏠 Casa`). El protocolo usa recibos idempotentes en PostgreSQL (`travel_presence`, `travel_receipts`) y retorno diferido ante cortes de red.
- **Crecimiento por 8 Eras, Ciencia + Árbol Tecnológico, Dirigibles y Rangos Míticos:** la civilización avanza desde *Era 1 · Asentamiento* hasta *Era 8 · Utopía Solar Eterna*, construyendo la *Gran Academia Real*, *Gran Maravilla Solar*, *Observatorio Astral*, *Puerto de Dirigibles* (con **Naves Aéreas Reales** surcando el cielo), *Ciudadela Imperial* y *Obelisco Cósmico*, además de mejoras infinitas. Con **`🔮 Ciencia`** se desbloquean **8 Tecnologías** (*Riego de Precisión*, *Metalurgia Rúnica*, *Rutas de Seda*, *Vínculo con la Fauna*, *Red IoT Cuántica*, *Aeronáutica Imperial*, *Resonancia Interdimensional* y *Ascensión Solar*), mientras los aldeanos suben 7 habilidades hasta *⚡ Campeón Mítico* (`Nv.70+`) y *🌌 Arconte Astral* (`Nv.100+`).
- **Mundo abierto vivo y Misiones cooperativas de NPCs (`⚔️ Misiones`):** el valle incluye **4 enclaves salvajes en la frontera** (*🗿 Ruinas Ancestrales*, *💎 Gruta de Cristales*, *⛺ Campamento Fronterizo* y *🐸 Altar del Espíritu*), flores silvestres, bandadas de aves, neblina matinal en la cascada, barca navegando por la laguna y **Caravana Mercante** recorriendo los caminos. En el mundo aparecen **8 tipos de misiones dinámicas** (`POST /api/quests/spawn` y `/api/quests/{id}/assign`) que los aldeanos —y visitantes de otros mundos— resuelven caminando fuera de los caminos sin cruzar ríos a nado, además de **exploración libre** con clic derecho en cualquier pradera salvaje.
- **Minimapa en vivo, cámara de seguimiento e inspector SQL:** minimapa clicable (`🗺️`) con radar de misiones activas, cámara suave `🎯 Seguir` sobre cualquier habitante, webhook abierto `POST /api/stimulus` y panel `🗄️ SQL` conectado en directo a PostgreSQL.

---

## 🎯 El reto: desarrollar la aldea compartida

1. **Clona y arranca** la aldea completa en tu portátil. Es el punto de partida común.
2. Explora cómo funciona y consulta sus datos en PostgreSQL. **Las prácticas no requieren entregas.**
3. Si quieres, experimenta y desarrolla mejoras con o sin ayuda de IA. Mantén funcionando lo que ya hay.
4. Si quieres compartir una mejora, crea un fork y abre una PR contra `main`. El profesor revisará e integrará las propuestas compatibles para combinar lo mejor de cada mundo. Una CI verde es necesaria, pero no sustituye la revisión ni garantiza que no existan errores.

---

## 🚀 Arranque rápido

Para generar tu propio mapa procedural con semilla e identificador único, sigue la [práctica 1](docs/01-aldea-postgresql.md). Para probar directamente la aldea clásica incluida en el repositorio:

```bash
docker compose up --build
```

Abre en tu navegador: **`http://localhost:8000`**

- Usa **`1× / 2× / 4× / 8×`** arriba a la derecha para acelerar la construcción y el ciclo día/noche, o activa **`🔊`** para escuchar la melodía pentatónica ambiental y efectos retro.
- **Juega directamente sobre el mapa:** haz clic izquierdo en los **hallazgos brillantes (`🎁 Cofre`, `🍯 Panal`, `🐟 Banco Dorado`, `☄️ Meteorito Estelar`)** para recoger botín y Ciencia extra, **clic derecho** sobre cualquier zona (bosque, cantera, huerto, puerto, mercado, academia, plaza) para enviar allí al aldeano seleccionado al estilo RTS, o pasa el ratón sobre los edificios para inspeccionarlos sin saturar la pantalla (botón **`🏷️`** para ver todos los carteles).
- **Desarrolla tu civilización:** invierte **`🔮 Ciencia`** en **`🧬 Tecnologías`** (8 avances permanentes), usa **`⚡ Obra`** (`120🪙`) para impulsar la construcción actual, o **`🎉 Banquete`** (`200🪙`) para celebrar un **Gran Banquete Real** con fuegos artificiales.
- Haz clic en el **minimapa (`🗺️`)** o pulsa **`🎯 Seguir`** para acompañar con la cámara a cualquier habitante.
- Pulsa **`☀ / 🌧 / 🌸 / 🌌 / 📦`** para disparar tormentas con relámpagos, festivales con fuegos artificiales, **Auroras Boreales con lluvia de estrellas** o drops de suministros, y **`🗄️ SQL`** para abrir el **inspector PostgreSQL en vivo**.

---

## 💡 Ideas para dejar a la clase con la boca abierta en tu PR

Puedes ampliar `frontend/`, `backend/` o añadir scripts externos (¡hay más de 75 sprites y tiles CC0 listos en `frontend/assets/`!):

- **Nuevos oficios, interiores y comercio:** panadería o taberna visitable, caravanas o barcos mercantes que intercambien recursos automáticamente entre aldeas conectadas (`TRAVEL_PEERS`), o especialización económica según el bioma de cada mundo.
- **Eventos dinámicos y estaciones:** nevadas de invierno, tormentas eléctricas con rayos en el mapa, cosechas doradas, monstruos amistosos del bosque o misiones cooperativas cuando haya visitantes de otra aldea trabajando en el valle.
- **Vida social de los aldeanos:** amistades y conversaciones cruzadas entre residentes y visitantes de otras máquinas, turnos de guardia nocturna con antorchas, inventarios personales o crónicas del viaje al volver a su aldea natal.
- **Integración Data, Cloud & IoT (`/api/stimulus` + `/api/sql`):** conectar la meteorología real de Valencia o métricas de sistema vía script externo a `POST /api/stimulus`, o añadir nuevas pestañas analíticas SQL (`WINDOW FUNCTIONS`, ranking entre mundos visitantes, producción por hora) en el panel **`🗄️ SQL`**.
- **Audio y experiencia visual:** banda sonora ambiental chiptune en Web Audio API que cambie entre día, noche, lluvia y festival, o modo foto / timelapse de crecimiento de la aldea.

---

## 🛡️ Reglas para contribuir sin romper la aldea

El workflow automático de GitHub Actions ([`.github/workflows/validate-pr.yml`](./.github/workflows/validate-pr.yml)) validará cada PR al subirla:

1. **Respeta el contrato común de 4 tablas en [`init.sql`](./init.sql):**
   - `worlds`, `world_state`, `npcs` y `npc_events` deben seguir existiendo con sus columnas base (este contrato nos servirá después en **Cloud SQL**, **BigQuery** y **Pub/Sub**).
   - Puedes guardar cualquier estado nuevo en `world_state.external_signal` (`JSONB`), en `npc_events.payload_json` (`JSONB`) o añadiendo tablas auxiliares `CREATE TABLE IF NOT EXISTS ...` (como hacen `travel_presence` y `travel_receipts`).
2. **Describe tu propuesta y cómo probarla en la PR.** Si te resulta útil, puedes usar la ficha opcional [`propuestas/_plantilla.md`](./propuestas/_plantilla.md).
3. **Sin secretos ni claves privadas** y usando solo assets libres/CC0 o código propio.

La CI ejecuta pruebas de generación procedural, simulación, protocolo de viajes, persistencia real en PostgreSQL, sintaxis Python/JS y una prueba real de navegador con Chromium, SSE y panel SQL. Añade pruebas que cubran tu cambio y ejecuta localmente, tras instalar las dependencias:

```bash
python -m unittest discover -s tests -p 'test_*.py' -v
```

La prueba de PostgreSQL necesita `DATABASE_URL`; sin esa variable se omite localmente. La CI proporciona una base aislada y ejecuta también `tests/browser_smoke.py`. Cambios en pruebas, contratos o flujos de CI requieren especial atención del profesor: una PR no debe debilitar las comprobaciones para ponerse en verde.

---

## 🔧 Cómo aportar una mejora mediante PR (opcional)

```bash
# 1. Haz Fork del repo en GitHub y clona tu fork
git clone https://github.com/TU_USUARIO/edem2627-aldea.git
cd edem2627-aldea

# 2. Crea una rama con el nombre de tu mejora
git checkout -b feat/mi-mejora-epica

# 3. Levanta y prueba tus cambios en local
docker compose up --build

# 4. Describe los cambios en la PR, haz commit y sube tu rama
git add .
git commit -m "feat: añade <resumen de tu mejora>"
git push -u origin feat/mi-mejora-epica
```

Sustituye `TU_USUARIO` por tu usuario de GitHub. Después entra en GitHub y pulsa **"Compare & pull request"** hacia `mimove/edem2627-aldea` (`main`).

---

## 📡 Probar el webhook abierto desde terminal

```bash
curl -X POST http://localhost:8000/api/stimulus \
  -H "Content-Type: application/json" \
  -d '{"source":"sensor-valencia","kind":"rain","value":88.4,"message":"🌧 Lluvia detectada en el valle"}'
```

Valores de `kind` incluidos de serie: `"rain"`, `"festival"`, `"supply"`, `"sun"`, `"iot"`.

---

## 📜 Créditos de arte

Gráficos pixel-art incluidos en [`frontend/assets/`](./frontend/assets/CREDITS.md) procedentes de **Ninja Adventure Asset Pack** (*Pixel-Boy & AAA*), licencia **CC0 1.0 Public Domain**.
