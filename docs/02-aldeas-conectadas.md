# Práctica 2 · Dos aldeas conectadas — diseño pendiente

> **Estado:** propuesta para desarrollar después de la práctica 1. La versión actual no permite que un aldeano viaje entre procesos u ordenadores. Las dos zonas Este y Sur del juego actual están en el mismo proceso y la misma base de datos: no demuestran comunicación entre máquinas. No se puede completar todavía esta práctica con el código actual.

## Objetivo

Desplegar una segunda instancia en una VM Linux de VirtualBox y conectar las dos aldeas por red. El alumno creará y configurará la VM, instalará Docker y Compose, arrancará su propia aplicación y observará qué sucede al interrumpir y recuperar la conexión. Esta práctica trata de máquinas, redes, servicios y consistencia; no hay combate.

```text
Ordenador anfitrión                              VM VirtualBox
Aldea A: FastAPI + PostgreSQL  <-- red local -->  Aldea B: FastAPI + PostgreSQL
Datos y eventos de A                            Datos y eventos de B
```

Cada instancia tiene su propio identificador (`world_id`), su base de datos y su partida. Un nombre visible no basta para identificar a un aldeano: debe acompañarse de su aldea de origen y un identificador estable. Los visitantes deben distinguirse visualmente por su origen en ambos mapas.

## Experiencia que se quiere construir

1. El alumno arranca la aldea A en su ordenador y la aldea B en la VM. Configura identificadores distintos, dirección del otro servicio y conectividad entre ambos.
2. Solicita un viaje desde A a B. El aldeano desaparece de A y aparece como visitante en B con su identidad y origen visibles. El regreso hace el recorrido inverso.
3. Se registra cada transición en las bases de datos para poder consultarla manualmente y explicar qué servicio la guardó. No se accede directamente a la base de datos de la otra máquina.
4. El alumno interrumpe la red entre ambas instancias y comprueba el estado del visitante. Si está fuera de casa, queda atrapado en su aldea anfitriona mientras no pueda regresar. Una desconexión no debe borrar inmediatamente ni duplicar al aldeano.
5. Si permanece fuera demasiado tiempo, el visitante puede desaparecer de la aldea anfitriona según una regla explícita. Debe quedar registrado qué pasó. La máquina de origen no debe crear otra copia activa hasta que el protocolo resuelva el estado. Al reconectar, se concilian los estados y se evita cualquier duplicado.

## Aspectos de diseño que hay que implementar y probar

- Identidad estable formada por origen e identificador del aldeano; no depender del nombre ni de un identificador local que pueda repetirse.
- Estados de viaje persistentes, con identificador de operación: por ejemplo, solicitado, aceptado, visitante, retorno pendiente y finalizado. Transiciones repetidas deben ser idempotentes.
- El receptor solo incorpora un visitante después de validar la operación; la salida y la aceptación necesitan confirmación y recuperación ante fallos. Un timeout de red no demuestra por sí solo si la otra máquina recibió la petición.
- El tiempo máximo fuera de casa, el estado «desaparecido» y su recuperación deben estar definidos antes de implementar. Una caída de red no permite garantizar a la vez disponibilidad inmediata y una única copia activa sin coordinación; el comportamiento ante esa incertidumbre debe ser visible para el alumno.
- Configurar URLs de los pares, autenticación apropiada para el laboratorio, límites de tiempo y reintentos. Mantener PostgreSQL privado de cada instancia; no publicar su puerto a redes externas para hacer viajar aldeanos.
- Persistir identidad, estados y eventos con migraciones compatibles con el contrato de las cuatro tablas. No guardar secretos en el repositorio.
- No confundir la IP de la VM con `localhost`: `localhost` dentro de la VM se refiere a la VM. Documentar la red elegida en VirtualBox y comprobar conectividad en ambos sentidos antes de iniciar el viaje. NAT simple, adaptador puente y red solo-anfitrión tienen comportamientos distintos.

## Comprobaciones de aceptación propuestas

- Viaje y regreso entre procesos independientes; identidad y origen permanecen iguales.
- Reinicio de cualquiera de los servicios durante un viaje; recuperación sin duplicar el aldeano.
- Cortar el enlace antes de enviar, después de aceptar y durante el regreso; mostrar estados distintos y reconciliar al reconectar.
- Repetir una misma solicitud y sus reintentos; solo se aplica una vez.
- Probar el tiempo máximo fuera de casa sin esperar demasiado mediante un reloj o configuración de pruebas. Confirmar el evento de desaparición y su resolución.
- Consultar manualmente las tablas y eventos en **cada** PostgreSQL y explicar por qué sus datos no son idénticos.

## Entrega prevista

Diagrama de las dos máquinas y sus puertos, pasos manuales reproducibles, pruebas de conectividad, capturas del viaje y del corte de red, consultas SQL de ambos lados y explicación de cómo se evita duplicar habitantes. El enunciado definitivo y los comandos de despliegue se escribirán una vez implementado y probado el protocolo.
