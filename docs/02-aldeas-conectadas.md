# Práctica 2 · Aldeas conectadas mediante VirtualBox

## Objetivo

Conecta la aldea del ordenador con otra aldea independiente en una VM Ubuntu. Cada una tiene su aplicación, su identificador y su PostgreSQL. Envía aldeanos desde la interfaz, consulta sus estados y observa qué ocurre si se interrumpe la red. Después se pueden añadir más aldeas configurando sus direcciones en cada participante.

```text
Ordenador: aldea-a + PostgreSQL  <-- red privada o puente -->  VM: aldea-b + PostgreSQL
                    HTTP entre aplicaciones; cada PostgreSQL es local
```

Necesitas haber completado la [práctica local](01-aldea-postgresql.md), VirtualBox y una imagen Ubuntu Server compatible con la arquitectura de tu ordenador. Para esta práctica usa una red de laboratorio de confianza: la aplicación web y los viajes usan HTTP sin cifrado. No abras estos servicios a Internet; la conexión a Compute Engine se abordará por separado.

## 1. Crear la VM y comprobar la red

### Alternativa en pruebas: red privada y NAT

Para trabajar por parejas sin depender del puente Wi-Fi, cada alumno puede conectar su portátil con su VM mediante una **red solo anfitrión** (*host-only*) y usar un segundo adaptador **NAT** para dar Internet a Ubuntu. La red privada conecta el portátil con sus propias VM; no conecta directamente las VM de alumnos distintos. Esta alternativa se ha probado en un Mac con VirtualBox 7.2 y Ubuntu ARM; antes de usarla en clase hay que comprobarla también en los demás sistemas y durante una sesión prolongada.

En VirtualBox, con la VM apagada:

1. En el gestor de redes, crea una red solo anfitrión con DHCP. En macOS reciente selecciona **Host-Only Network**, no la opción antigua *Host-Only Adapter*. Por ejemplo, máscara `255.255.255.0`, dirección inferior `192.168.56.1` y superior `192.168.56.254`; la inferior corresponde al anfitrión. Comprueba que esa subred no coincida con otra de tu equipo. En Windows y Linux los nombres de las opciones pueden variar.
2. Conecta un adaptador de la VM a esa red privada y otro adaptador a **NAT**. En la prueba se utilizó hardware virtual `virtio` para ambos. Arranca Ubuntu.
3. En Ubuntu comprueba `ip -br addr` e `ip route`: debe haber una IP de la red privada y otra de NAT; la ruta por defecto debe salir por NAT. En el portátil consulta sus interfaces de red y localiza su IP en la misma red privada. En la prueba fueron `192.168.56.1` para el Mac y `192.168.56.3` para la VM; **comprueba las tuyas**, ya que DHCP puede asignar otra dirección.
4. Verifica desde el portátil `ping -c 3 IP_PRIVADA_DE_LA_VM` y, desde Ubuntu, `ping -c 3 IP_PRIVADA_DEL_PORTATIL` y `curl -I https://example.com`. El ping puede estar bloqueado por el cortafuegos: comprueba también HTTP una vez arrancadas las aplicaciones. Si usas Docker Desktop o Colima, comprueba además que **cada contenedor de aplicación** pueda alcanzar la URL privada de la otra aldea.

Si Ubuntu ya tenía una IP fija para el puente, su configuración anterior puede impedir obtener una dirección de la nueva red. Desde la consola de la VM, revisa `sudo netplan get`, `ip -br addr` y los archivos de `/etc/netplan/` antes de cambiar nada. Conserva los archivos originales, configura DHCP para ambas interfaces y evita que la interfaz privada instale una ruta por defecto; la ruta de Internet debe ser la de NAT. Los nombres de interfaz dependen de la VM. Valida con `sudo netplan generate` y comprueba la configuración efectiva tras el arranque. No copies una configuración de Netplan de otra máquina sin adaptarla.

En el apartado 3, usa las **IP privadas** en `TRAVEL_PEERS`: en el portátil, la IP privada de la VM; en la VM, la IP privada del portátil. Si cambia alguna dirección, actualiza el destino correspondiente y recrea solo la aplicación. La red NAT no necesita redirección de puertos para los viajes por host-only. Para conectar aldeas entre alumnos u otras redes hará falta una topología adicional.

### Opción en puente Wi-Fi

1. Crea una VM Ubuntu Server en VirtualBox e instala el sistema siguiendo el asistente. Anota el usuario y la contraseña que elijas.
2. Conecta el portátil al **router Wi-Fi del laboratorio/clase**. En la configuración de red de la VM en VirtualBox, elige **Adaptador puente** (`Bridged Adapter`) y selecciona la interfaz Wi-Fi activa del ordenador. En esta primera fase cada alumno conectará su portátil con su propia VM. Consulta la [documentación de red de VirtualBox](https://docs.oracle.com/en/virtualization/virtualbox/7.2/user/networkingdetails.html).
3. Inicia Ubuntu y entra en su consola. Comprueba el nombre de la interfaz (`enp0s3`, `enp0s8`, `enp0s1`…), su dirección IPv4 y la puerta de enlace del router:

   ```bash
   ip -br addr
   ip route
   ```

4. Comprueba la IP del ordenador anfitrión en su configuración de red (`ipconfig getifaddr en0` en macOS, `ipconfig` en Windows, `ip -br addr` en Linux). Debe ser **distinta** de la IP de la VM.

### Direcciones y diagnóstico del puente Wi-Fi

El portátil y la VM necesitan direcciones distintas. El profesor coordinará las direcciones con el rango DHCP del router; una IP estática debe quedar fuera del rango que el router asigna automáticamente, salvo que su configuración garantice que está reservada. Una IP que no responde al ping no se puede considerar libre solo por eso.

VirtualBox trata el puente inalámbrico de forma diferente al cableado, y pueden aparecer conflictos o cortes según el adaptador y la red. Una dirección fija evita que cambie, pero **no garantiza** que el puente permanezca conectado. No existe un intervalo de renovación DHCP universal.

Si ambas direcciones coinciden, o el puente falla, avisa al profesor antes de modificar la red. Revisa primero la configuración existente con `ip -br addr`, `ip route` y `sudo netplan get`. No ejecutes una receta que sobrescriba Netplan sin conocer la interfaz, el rango, la puerta de enlace y los archivos existentes. Si se cambia Netplan, hazlo desde la consola de la VM y comprueba la configuración efectiva; [`netplan try`](https://netplan.readthedocs.io/en/stable-0.106/netplan-try/) permite probar y revertir, pero hay que verificar también los archivos antes de reiniciar.

Para entrar por SSH desde el portátil usa `ssh TU_USUARIO@IP_DE_LA_VM`. Si aparece una advertencia de cambio de clave, verifica la huella de la VM antes de actualizar `known_hosts`.

Desde la VM prueba `ping -c 3 IP_DEL_ORDENADOR`; desde el ordenador prueba `ping -c 3 IP_DE_LA_VM`. Un cortafuegos puede bloquear ping aunque la aplicación funcione: comprueba también HTTP en el puerto 8000 en ambos sentidos. `localhost` en la VM apunta siempre a la propia VM, no al ordenador.

#### La VM deja de responder: adaptador de red bloqueado

Si se pierde la conexión, abre la **consola de la VM en VirtualBox**. Comprueba la interfaz y busca errores recientes del controlador:

```bash
ip -br addr
sudo dmesg | grep -E 'Detected Tx Unit Hang|Reset adapter'
```

En una prueba, la interfaz `enp0s8` con el controlador `e1000` mostró repetidamente `Detected Tx Unit Hang` y `Reset adapter`. Para intentar recuperarla, ejecuta desde la consola, sustituyendo `enp0s8` por el nombre que muestra `ip -br addr`:

```bash
sudo ip link set enp0s8 down
sudo ip link set enp0s8 up
ip -br addr
ip route
```

Esto interrumpe momentáneamente la red de la VM; no lo hagas desde una sesión SSH. Comprueba de nuevo las IP de la VM y del ordenador, el ping y el acceso HTTP en ambos sentidos. Si alguna IP ha cambiado, actualiza el destino correspondiente en `TRAVEL_PEERS` y recrea la aplicación afectada como se explica más adelante. Revisa también que ambas aplicaciones tengan configurados sus destinos y la misma credencial de viaje.

Reiniciar la interfaz puede recuperar la conexión, pero no demuestra que la causa esté resuelta. Si el error se repite, conserva los mensajes y avisa al profesor para investigar el adaptador y el controlador, manteniendo el modo puente.

Para una clase de 25 alumnos con un portátil y una VM por alumno, planifica hasta **50 direcciones IPv4 distintas**, además de la del router y otros dispositivos. Eso no implica necesariamente 50 asociaciones Wi-Fi: depende de cómo cada equipo y VirtualBox presenten las VM a la red. Comprueba la capacidad real del router, el tamaño de la subred y el rango DHCP. Prueba primero varias parejas durante un periodo prolongado; una prueba breve no garantiza estabilidad para toda la clase.

## 2. Preparar Ubuntu

En la VM instala Git, Python 3 y Docker Engine con el complemento Compose. Sigue las instrucciones oficiales de [Docker Engine para Ubuntu](https://docs.docker.com/engine/install/ubuntu/). Comprueba:

```bash
git --version
python3 --version
docker --version
docker compose version
sudo docker info
```

Si el usuario no tiene acceso al daemon de Docker, utiliza `sudo docker compose` en los comandos de la VM. El grupo `docker` concede acceso equivalente a administrador; no lo habilites sin entender esa consecuencia.

Clona el repositorio en la VM y genera una aldea diferente a la del ordenador:

```bash
git clone https://github.com/mimove/edem2627-aldea.git
cd edem2627-aldea
python3 tools/create_world.py --world-id aldea-b --name "Aldea de la VM" --seed clase-vm --output world-local.json
```

El identificador debe ser único entre las aldeas conectadas. Al usar otra semilla (`--seed`), la aldea de la VM tendrá un **mapa procedural, bioma, trazado de ríos y habitantes distintos** a los de tu ordenador. `world-local.json` conserva el mapa generado, los nombres y la semilla. No lo sustituyas para una base de datos ya existente: identidad y configuración deben permanecer coherentes.

## 3. Configurar los destinos

Los ejemplos suponen `aldea-a` en el ordenador y `aldea-b` en la VM. Sustituye las IP por las comprobadas en tu red. Genera una credencial de laboratorio en el ordenador:

```bash
python3 -c 'import secrets; print(secrets.token_hex(32))'
```

Copia el valor generado en el `.env` **de las dos máquinas**. En el ordenador, edita el `.env` de la primera práctica:

```dotenv
WORLD_FILE=./world-local.json
TRAVEL_TOKEN=PEGA_AQUI_LA_CREDENCIAL_GENERADA
TRAVEL_PEERS={"aldea-b":"http://IP_DE_LA_VM:8000"}
```

En la VM, crea el archivo `.env` dentro de `edem2627-aldea`:

```dotenv
WORLD_FILE=./world-local.json
TRAVEL_TOKEN=PEGA_AQUI_LA_MISMA_CREDENCIAL
TRAVEL_PEERS={"aldea-a":"http://IP_DEL_ORDENADOR:8000"}
```

No incluyas espacios en las IP ni subas `.env` al repositorio. Cada pareja puede usar su propia credencial. La credencial autentica las peticiones entre aplicaciones, pero HTTP no cifra el tráfico y la interfaz web no requiere iniciar sesión: otros equipos que puedan llegar al puerto 8000 también pueden acceder a ella. Usa solo datos de prueba en una red de laboratorio protegida. El puerto PostgreSQL 5432 se publica solo en `127.0.0.1` de cada máquina; no hace falta conectar a la base de la otra aldea.

Para añadir una tercera aldea, añade su identificador y URL al objeto `TRAVEL_PEERS` **de cada participante**, y configura en la nueva aldea las otras dos. Todos usan la misma credencial del laboratorio y cada `world_id` es distinto. Ejemplo de dos destinos:

```dotenv
TRAVEL_PEERS={"aldea-b":"http://IP_B:8000","aldea-c":"http://IP_C:8000"}
```

Esta configuración es para la red de confianza de clase. Una aldea en una red externa necesitará conectividad y protección del transporte antes de usarla.

## 4. Iniciar y viajar

En **cada máquina**, dentro de su copia del repositorio:

```bash
docker compose up -d --build
docker compose ps
docker compose logs --tail=40 app
```

Si ya tenías la aldea local en marcha, `up` recrea la aplicación con la nueva configuración y conserva el volumen de PostgreSQL. Abre `http://localhost:8000` desde el ordenador y `http://IP_DE_LA_VM:8000` para ver la VM. Espera a que ambas muestren **POSTGRES**.

Desde la VM comprueba la API del ordenador, sustituyendo su IP:

```bash
curl http://IP_DEL_ORDENADOR:8000/api/state
```

Desde el ordenador comprueba `curl http://IP_DE_LA_VM:8000/api/state`. Los campos `world.world_id` y el mapa procedural de cada ventana deben ser distintos. Selecciona un aldeano en la primera aldea, elige el destino junto al **Portal de Mundos** y pulsa **🌀 Viajar**. Verás su rayo de salida en el arco rúnico y su aparición junto al portal de la segunda aldea conservando su `origin_world_id`, su identificador original y una chapa de visitante, además de entregar un regalo de bienvenida a la aldea anfitriona. Mientras trabaja en otro mundo gana experiencia extra; selecciónalo allí para enviarlo a una tercera aldea configurada o pulsar **🏠 Casa** (o el botón rápido de la tarjeta superior) para devolverlo a su hogar.

## 5. Consultar cada PostgreSQL

Ejecuta estos comandos por separado en la terminal de **cada máquina**, dentro de su repositorio:

```bash
docker compose exec db psql -U edem -d edem_world
```

En `psql`:

```sql
SELECT origin_world_id, origin_npc_id, status, destination, operation_id, unreachable_since
FROM travel_presence ORDER BY origin_world_id, origin_npc_id;

SELECT operation_id, operation ->> 'source' AS origen,
       operation ->> 'destination' AS destino, accepted_at
FROM travel_receipts ORDER BY accepted_at DESC;

SELECT action, payload_json, created_at FROM npc_events
WHERE action IN ('travel_depart', 'travel_arrive') ORDER BY created_at DESC LIMIT 20;
```

`active` significa presente; `outgoing` significa que la salida está guardada y espera confirmación; `away` significa que esa instancia confirmó su salida. Una fila `away` refleja el último destino conocido por esa instancia, no necesariamente la ubicación actual tras viajes posteriores. El receptor guarda un recibo por operación; repetirla no añade otra copia. `npcs` conserva registros históricos, por lo que la presencia actual se consulta en `travel_presence` o en la interfaz. Sal de `psql` con `\q`.

## 6. Interrumpir y recuperar la conexión

Con un visitante fuera de casa, interrumpe temporalmente la conectividad entre las dos aplicaciones. Al pedir un viaje hacia un destino inaccesible, el emisor guarda la operación como `outgoing`, retira el aldeano de la simulación y la reintenta. No supone que una petición haya fallado solo porque no recibió respuesta.

Si la aldea de origen de un visitante permanece inaccesible, el visitante se muestra sin conexión. Tras 300 segundos de desconexión continua, deja de simularse en el anfitrión y su regreso queda pendiente. Al recuperar la red se reintenta y vuelve al origen. Para una prueba corta, configura `TRAVEL_STRANDED_SECONDS=15` en el `.env` del anfitrión y recrea su aplicación con `docker compose up -d --no-deps app`. El reloj de desconexión se guarda en PostgreSQL. Durante una partición no se crea una copia nueva en origen: la disponibilidad inmediata y una única copia activa no pueden garantizarse simultáneamente sin coordinación.

Al terminar, explica qué registró cada base y por qué las filas no son idénticas. **No hay que entregar capturas ni documentos.** No ejecutes `docker compose down -v` salvo que quieras eliminar deliberadamente la partida de esa máquina.
