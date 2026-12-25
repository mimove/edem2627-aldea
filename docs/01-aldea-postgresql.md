# Práctica 1 · La aldea local y sus datos en PostgreSQL

## Objetivos

Al terminar podrás explicar qué hace cada contenedor, arrancar una aplicación en tu ordenador, conectarte manualmente a PostgreSQL y relacionar lo que ocurre en pantalla con sus tablas y eventos. Trabaja individualmente; los valores cambiarán mientras la simulación siga activa.

## 1. Preparar el entorno

Necesitas Git, Python 3 y Docker con Compose. Instala y arranca [Docker Desktop](https://docs.docker.com/desktop/) (Windows, macOS o Linux), o un Docker Engine con el complemento Compose. Comprueba en una terminal:

```bash
git --version
python3 --version
docker --version
docker compose version
docker info
```

`docker info` debe responder sin errores. La primera descarga necesita Internet. Comprueba que los puertos **8000** y **5432** están libres. En Windows, usa PowerShell o la terminal de VS Code y ejecuta los comandos desde la carpeta indicada.

Clona la aldea común y entra en el repositorio:

```bash
git clone https://github.com/mimove/edem2627-aldea.git
cd edem2627-aldea
```

Para realizar esta práctica no necesitas crear un fork ni abrir una PR. Si más adelante quieres aportar una mejora, el README explica el flujo voluntario de contribución.

Genera la configuración inicial de tu aldea con un identificador distinto al de tus compañeros:

```bash
python3 tools/create_world.py --world-id aldea-ana --name "Aldea de Ana" --seed clase-ana --output world-local.json
```

En Windows, si `python3` no está disponible, utiliza `py -3`. La semilla genera de forma determinista un **mundo procedural propio**: bioma y paleta estacional, trazado serpenteante del río con cascada y lagos, puentes, red de caminos, ubicación de distritos y bosques, además de los nombres españoles, oficios y aspecto de tus habitantes. Si repites la misma semilla obtendrás exactamente el mismo mapa y los mismos personajes; cambia la semilla para descubrir otra geografía. Todo queda guardado en `world-local.json` para que no cambie al reiniciar. El comando no sobrescribe un archivo existente.

Crea un archivo `.env` en el directorio del repositorio con esta línea:

```dotenv
WORLD_FILE=./world-local.json
```

Compose leerá este archivo y montará tu configuración en el contenedor. Tanto `.env` como `world-local.json` están ignorados por Git. En la siguiente práctica añadirás al mismo `.env` la dirección de la otra aldea y una credencial de laboratorio.

## 2. Levantar la aldea

Dentro de la carpeta que contiene `docker-compose.yml`:

```bash
docker compose up --build -d
docker compose ps
docker compose logs --tail=40 app
```

Abre [http://localhost:8000](http://localhost:8000). Espera a que aparezca **POSTGRES** en la parte superior: indica que la aplicación ha conectado con PostgreSQL. `app` ejecuta FastAPI y sirve el juego; `db` ejecuta PostgreSQL 17; el volumen conserva los datos al parar los contenedores. El navegador recibe el estado mediante SSE.

Observa a los aldeanos: cultivan, talan, pican piedra, pescan al desbloquear el embarcadero, construyen nuevos monumentos a medida que la aldea avanza de **Era**, comen y descansan. Selecciona uno y comprueba su hambre, energía, ánimo y rango; pulsa **Saludar**, **Ración** o **🎯 Seguir** (y usa el minimapa **🗺️** abajo a la izquierda) para seguir su recorrido. Las raciones necesitan comida de la reserva. Puedes cambiar la velocidad con `1×`–`8×` y pausar la simulación.

**Comprueba:** ¿qué servicio atiende el puerto 8000? ¿Qué servicio guarda las tablas? ¿Qué diferencia hay entre una imagen, un contenedor y un volumen?

## 3. Conectar manualmente con `psql` dentro del contenedor

Mantén la aplicación encendida. Desde la misma carpeta ejecuta:

```bash
docker compose exec db psql -U edem -d edem_world
```

Ya estás **dentro de `psql`**, no en la terminal normal. Ejecuta cada línea manualmente:

```sql
\conninfo
\dt
SELECT current_database(), current_user;
SELECT world_id, name, theme FROM worlds;
```

Deberías ver las tablas `worlds`, `world_state`, `npcs` y `npc_events`. Para salir escribe `\q`. Si aparece un prompt terminado en `-#`, falta el `;`: escríbelo y pulsa Enter. No ejecutes `docker compose down -v`: eliminaría el volumen y los datos de la práctica.

## 4. Alternativa gráfica: DBeaver Community

1. Descarga [DBeaver Community](https://dbeaver.io/download/) para tu sistema e instálalo. Abre la aplicación.
2. Elige **New Database Connection** y selecciona **PostgreSQL**. Si pide descargar el controlador JDBC, acepta y espera a que termine.
3. Introduce estos datos del Compose de esta práctica:

   | Campo | Valor predeterminado |
   | --- | --- |
   | Host | `localhost` |
   | Port | `5432` |
   | Database | `edem_world` |
   | Username | `edem` |
   | Password | `edem_dev_pass` |

4. Pulsa **Test Connection** y, si funciona, **Finish**. En el navegador de bases de datos abre la conexión → `Schemas` → `public` → `Tables`.
5. Haz clic derecho en la conexión y abre **SQL Editor → New SQL Script**. Escribe y ejecuta las consultas siguientes. No hace falta instalar PostgreSQL en el ordenador: el servidor está en el contenedor.

Estos valores son credenciales de **desarrollo local**. Si has configurado `POSTGRES_DB`, `POSTGRES_USER` o `POSTGRES_PASSWORD`, usa tus valores. Cambiar variables después de crear el volumen no modifica automáticamente los usuarios existentes. Desde el ordenador, `localhost` es la dirección correcta; `db` es el nombre que usa la aplicación **dentro de la red de Compose**.

## 5. Consultas: de la aldea a los datos

### Estado de los habitantes

```sql
SELECT npc_id, name, role,
       ROUND(hunger::numeric, 1) AS hambre,
       ROUND(energy::numeric, 1) AS energia,
       ROUND(mood::numeric, 1) AS animo,
       credits, current_action
FROM npcs
ORDER BY name;
```

Da una ración a un aldeano y repite la consulta. ¿Qué columnas han cambiado? El hambre mide necesidad: un valor más bajo significa que está más saciado. La aplicación guarda periódicamente el estado; espera unos segundos y vuelve a ejecutar la consulta.

### Últimas acciones

```sql
SELECT event_id, npc_id, action, location, value, created_at, payload_json
FROM npc_events
ORDER BY event_id DESC
LIMIT 20;
```

Saluda a un aldeano desde el juego y repite la consulta. Identifica el evento y su mensaje dentro de `payload_json`. El histórico registra acciones; el estado actual está en `npcs` y puede haber cambiado desde el evento.

### Resumir y relacionar datos

```sql
SELECT action, COUNT(*) AS total
FROM npc_events
GROUP BY action
ORDER BY total DESC;
```

```sql
SELECT n.name, e.action, COUNT(*) AS total
FROM npc_events AS e
JOIN npcs AS n
  ON n.world_id = e.world_id AND n.npc_id = e.npc_id
GROUP BY n.name, e.action
ORDER BY n.name, total DESC;
```

El `JOIN` usa **las dos columnas** de identidad. Los eventos del sistema pueden no tener un aldeano y no aparecen en este `JOIN` interior. ¿Qué acciones son más frecuentes? ¿Son iguales para todos?

### Recursos y edificios en JSONB

```sql
SELECT world_id, day_count,
       external_signal -> 'resources' AS recursos,
       external_signal -> 'unlocked_buildings' AS edificios,
       updated_at
FROM world_state;
```

Busca la comida y los edificios en el resultado. Explica la diferencia entre las columnas de `npcs` y la información agrupada en JSONB. El panel `🗄️ SQL` del juego sirve para contrastar, pero realiza primero las consultas manualmente con `psql` o DBeaver.

## 6. Comprueba lo aprendido

Repite las consultas después de interactuar con la aldea y reflexiona sobre cómo han cambiado los datos. Intenta explicar el recorrido navegador → aplicación → PostgreSQL y el papel del volumen.

**No hay que entregar capturas, respuestas ni ejercicios.** Más adelante puedes experimentar con IA y proponer otros usos si te apetece.

## 7. Parar y volver a arrancar

```bash
docker compose stop
docker compose start
```

También puedes usar `docker compose down` para retirar los contenedores conservando el volumen. **No añadas `-v`** si quieres conservar la partida. Un reinicio de la aplicación restaura el progreso persistido; acciones transitorias en curso pueden empezar de nuevo.

Si falla la conexión: revisa `docker compose ps`, los logs y el puerto 5432. Si ya hay otro PostgreSQL ocupándolo, libera el puerto o cambia el puerto publicado en tu copia de Compose y usa ese mismo puerto en DBeaver. Si ves `MEMORY` en la aldea, la aplicación no ha conectado a PostgreSQL: revisa los logs antes de seguir.

Referencias: [conexiones en DBeaver](https://dbeaver.com/docs/dbeaver/Create-Connection/) y [uso de `docker compose exec`](https://docs.docker.com/reference/cli/docker/compose/exec/).
