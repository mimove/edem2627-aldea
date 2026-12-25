## Autor / Equipo
- **Nombre(s):**
- **Usuario(s) GitHub:**

## Mecánica o mejora estrella
<!-- Describe en 2-4 líneas qué añade tu PR para hacer la aldea más espectacular -->

## Capas que mejora
- [ ] Mapa / Pixel-art / Animaciones (`frontend/`)
- [ ] Lógica de simulación / IA de aldeanos / Nuevos edificios (`backend/`)
- [ ] Nuevos eventos o analítica SQL (`init.sql` / `/api/sql`)
- [ ] Nuevos webhooks externos (`POST /api/stimulus`)
- [ ] Ficha descriptiva añadida en `propuestas/<mi-usuario>.md`

## Contrato PostgreSQL (obligatorio para combinar mundos)
- [ ] Se mantienen intactas las 4 tablas base (`worlds`, `world_state`, `npcs`, `npc_events`) para no romper Cloud SQL / BigQuery.

## Compatibilidad y pruebas
- [ ] La aldea sigue arrancando y los aldeanos, controles y datos existentes funcionan.
- [ ] He añadido o actualizado pruebas que demuestran el comportamiento nuevo o corregido.
- [ ] He revisado la CI sin eliminar ni debilitar pruebas de funcionalidades existentes.
- [ ] La ficha explica los cambios que puedan afectar a otras propuestas.

Describe qué has probado y las limitaciones conocidas:

## Cómo probar tu mejora en 30 segundos
```bash
docker compose up --build
# Si añadiste un comando curl o interacción, ponlo aquí:
```

## Captura o GIF (opcional pero muy recomendado)
<!-- Arrastra aquí una captura de pantalla de tu mundo funcionando -->
