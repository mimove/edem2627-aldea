# 🌍 Reto Colaborativo EDEM · La Aldea del Valle (2026–2027)

Bienvenidos al mundo virtual autónomo del **Máster en Big Data & Cloud de EDEM**.

Este repositorio contiene una aldea **pixel-art 2D en tiempo real** (**FastAPI + Server-Sent Events + PostgreSQL 17 + Docker Compose**) donde **4 habitantes autónomos** talan árboles, cruzan el puente para picar mineral, cultivan, hornean pan, descansan de noche, comercian, levantan edificios y dos aldeas adicionales, mejoran el huerto, el mercado y la forja y persisten cada acción en PostgreSQL.

---

## Prácticas E2E

1. **[Aldea local y PostgreSQL](docs/01-aldea-postgresql.md):** despliega la aplicación y consulta sus datos manualmente con `psql` o DBeaver.
2. **[Aldeas conectadas mediante una VM](docs/02-aldeas-conectadas.md):** diseño del siguiente ejercicio; el viaje entre máquinas todavía no está implementado.

Después podrás proponer mejoras y otros usos con ayuda de IA siguiendo el flujo colaborativo de este repositorio.

---

## 🎯 El reto: desarrollar la aldea compartida

1. **Haz fork y clona** este repositorio en tu portátil. La aldea completa es el punto de partida común.
2. **Arráncalo en 1 comando** con Docker Compose y explora cómo funciona.
3. **Diseña e implementa una mejora** sobre la aldea existente; puedes ayudarte de IA. Mantén funcionando lo que ya hay.
4. **Sube tu Pull Request (PR)** contra `main` (solo el profesor puede aprobar y mergear).
5. El profesor revisará las PRs, seleccionará e integrará las propuestas compatibles y resolverá posibles conflictos para construir un mundo común. Una CI verde es necesaria, pero no sustituye la revisión ni garantiza que no existan errores.

---

## 🚀 Arranque rápido (1 comando)

```bash
docker compose up --build
```

Abre en tu navegador: **`http://localhost:8000`**

- Usa **`1× / 2× / 4× / 8×`** arriba a la derecha para acelerar la construcción y el ciclo día/noche.
- Haz clic en cualquier aldeano para ver su **retrato RPG, habilidades y darle órdenes o comida**.
- Pulsa **`☀ / 🌧 / 🌸 / 📦`** para disparar estímulos climáticos o drops de suministros.
- Pulsa **`🗄️ SQL`** para abrir el **inspector PostgreSQL en vivo** y ver las tablas mientras ocurre la partida.

---

## 💡 Ideas para dejar a la clase con la boca abierta en tu PR

Puedes tocar tanto `frontend/` como `backend/` o `world.json` (¡hay más de 75 sprites y tiles CC0 ya incluidos en `frontend/assets/`!):

- **Nuevas profesiones y edificios:** pesca con barca en el lago (`assets/tiles/water.png` + `food_fish.png`), panadería, taberna, herrería mejorada o puerto fluvial.
- **Eventos del mundo y clima:** nevadas de invierno, tormentas eléctricas (`assets/fx/thunder.png`), mercader ambulante que visita la plaza cada 3 días, cosechas doradas o festivales nocturnos con fuegos artificiales.
- **Vida e inteligencia de los aldeanos:** amistades entre personajes, mascotas que siguen a un aldeano (`dog.png`, `cat.png`), inventario propio, turnos de guardia nocturna o diálogos con personalidad según su rol.
- **Integración Data & IoT (`/api/stimulus` + `/api/sql`):** conectar clima real de Valencia vía script externo a `POST /api/stimulus`, añadir nuevas pestañas analíticas SQL (`WINDOW FUNCTIONS`, producción por hora, eficiencia por aldeano) en el panel **`🗄️ SQL`**.
- **Sonido y cámara:** melodía ambiental chiptune en Web Audio API, modo seguimiento de cámara a un aldeano seleccionado o minimapa.

---

## 🛡️ Reglas para contribuir sin romper la aldea

El workflow automático de GitHub Actions (`.github/workflows/validate-pr.yml`) validará tu PR al subirla:

1. **Respeta el contrato común de 4 tablas en [`init.sql`](./init.sql):**
   - `worlds`, `world_state`, `npcs` y `npc_events` deben seguir existiendo con sus columnas base (este contrato nos servirá después en **Cloud SQL**, **BigQuery** y **Pub/Sub**).
   - Puedes guardar cualquier estado nuevo en `world_state.external_signal` (`JSONB`), en `npc_events.payload_json` (`JSONB`) o añadiendo tablas auxiliares `CREATE TABLE IF NOT EXISTS ...`.
2. **Añade una breve ficha de tu mejora** copiando [`propuestas/_plantilla.md`](./propuestas/_plantilla.md) a `propuestas/<tu-usuario-github>.md` (así evitamos conflictos de Git en este `README.md`).

3. **Sin secretos ni claves privadas** y usando solo assets libres/CC0 o código propio.

La CI ejecuta pruebas de simulación, persistencia real en PostgreSQL, sintaxis y una prueba de navegador con interacción, SSE y panel SQL. Añade pruebas que cubran tu cambio y ejecuta localmente, tras instalar las dependencias:

```bash
python -m unittest discover -s tests -p 'test_*.py' -v
```

La prueba de PostgreSQL necesita `DATABASE_URL`; sin esa variable se omite localmente. La CI proporciona una base aislada y ejecuta también la prueba de navegador. Cambios en pruebas, contratos o flujos de CI requieren especial atención del profesor: una PR no debe debilitar las comprobaciones para ponerse en verde. Ninguna batería puede detectar todos los fallos; prueba también tu propuesta manualmente.


---

## 🔧 Cómo enviar tu Pull Request paso a paso

```bash
# 1. Haz Fork del repo en GitHub y clona tu fork
git clone https://github.com/TU_USUARIO/edem2627-aldea.git
cd edem2627-aldea

# 2. Crea una rama con el nombre de tu mejora
git checkout -b feat/mi-mejora-epica

# 3. Levanta y prueba tus cambios en local
docker compose up --build

# 4. Añade tu ficha en propuestas/<tu-usuario>.md, haz commit y sube tu rama
cp propuestas/_plantilla.md propuestas/<tu-usuario>.md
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
