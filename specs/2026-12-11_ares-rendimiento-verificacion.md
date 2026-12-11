# Ares: carga de clientes — 11 diciembre 2026

Estado: implementado y verificado sobre bd496f6 (origin/main). Rama fix/ares-rendimiento-20261211. Sin push, merge, cambios de datos ni despliegue de producción.

## Resultado
- La lista presenta identidades antes de esperar planes; mientras se consultan, muestra «Por confirmar». Nunca convierte una falla en plan vencido o sin plan.
- Directorio/Inicio/Recepción comparten una instantánea en memoria, vigente hasta 30 segundos. Buscar, filtrar y paginar no repiten las RPC. Fichas/cobros mantienen lectura fresca por ID.
- Se descartan respuestas de otra sesión/sede/fecha/revisión. Recargar clientes/pagos y congelar/descongelar/descontar una clase invalidan la instantánea. No se persiste caché de socios en storage.
- RPC estado_paquetes_lista calcula identidades e historial por conjunto; conserva firma, permisos, compatibilidad y reglas de la función individual. No cambia cobros ni datos. Las consultas iniciales siguen en lotes de 25; no se dispara concurrencia adicional.
- Los filtros de estado pendientes indican que se aplicarán al terminar; contadores incompletos no se muestran como totales confirmados.

## Evidencia y límites
Evidencia local en `.context/ares-rendimiento/` del workspace moroni (directorio padre de este checkout):
- `sql-tiempos.json`: cinco mediciones de la RPC actual, mediana 1841.037 ms por 25 socios. `sql-tiempos-final.json`: cuerpo SELECT de la migración final, mediana 14.806 ms por los mismos 25. Mejora SQL ~99.2%; no incluye red ni confirma tiempos del futuro RPC desplegado.
- `equivalencia-ares.json`: comparación en lectura de los 327 socios de Ares, 14 lotes, cero diferencias en las ocho columnas devueltas. No se extrajeron nombres ni historiales.
- `sql-verificacion.log`: fixture PostgreSQL 17 local, equivalencia 327 socios × tres fechas (31 dic, 1 ene, 31 ene). Legado/homónimos/acentos, datos explícitos por ID, paquetes futuros, sin fecha y agotados. Claims y ROLE authenticated: admin/recepción/staff propios permitidos, gym ajeno/coach/atleta/anon sin filas. Funciones originales obtenidas de producción; fixture sintético, rollback.
- `unit-resultados.log`: 63 pruebas Node aprobadas, incluyendo 14 nuevas de rendimiento/caché, sesión, fecha, fallo y aislamiento.
- `browser-antes.json`: con 327 socios ficticios y 2 s de espera en la primera RPC, versión publicada deja cero filas hasta 2072.7 ms; buscar repite 14 RPC.
- `browser-resultados.json`: Chrome real headless a 1440 y 390 px. Mismo escenario: dibujo síncrono de 50 filas 2.1/2.0 ms, consulta completa ~2019 ms, buscar/filtrar/paginar ≤3.2 ms y cero RPC adicionales. Las otras 13 RPC son simuladas sin demora. Los ms de dibujo miden DOM, no la red ni un teléfono físico.
- Capturas `clientes-cargando-1440.png`, `clientes-cargando-390.png`, `clientes-busqueda-1440.png`, `clientes-busqueda-390.png`. Preview bloquea conexiones externas y usa datos ficticios.
- Sintaxis: node --check de core-clientes.js, test nuevo y nueve scripts inline del panel; git diff --check.
- Revisión independiente mediante skill local requesting-code-review: sin hallazgos significativos; examinó diff, consumidores, invalidaciones, permisos/equivalencia y ejecutó 14 pruebas. ESCUDO: autorización idéntica a RPC original, search_path vacío, tablas calificadas, claims de roles negativos verificados.

## Decisión / aprendizaje
El parche anterior limitó las consultas a 25 para evitar timeout, pero dejó 14 esperas consecutivas antes del dibujo y repetía todo al buscar. El arreglo separa dibujo de consulta, comparte trabajo y reduce el costo SQL; aumentar el lote o paralelizar sin medir no resuelve la causa.
No usar esta caché para autorizar acceso o cobros: los consumidores de ficha continúan con lectura fresca y el servidor conserva la decisión.

## Publicación pendiente de Roy
1. Push de sólo estos archivos y PR sobre main; nunca incluir cambios pendientes del checkout padre.
2. Aplicar únicamente la migración 20261211162120_clientes_lista_por_conjunto.sql al proyecto savzjanpydyjtrgdkllx, con autorización explícita. Verificar el RPC desplegado con claims y mediciones.
3. Publicar panel/core-clientes.js desde esta rama; comprobar archivo servido y navegación en Ares. Solicitar confirmación a la clienta (no se enviaron mensajes).
4. Rollback SQL: `.context/ares-rendimiento/rollback-rpc.sql` restaura sólo la función original. Revertir commit web si hace falta. Ambas combinaciones frontend/backend conservan la firma.
La experiencia completa en el dispositivo de la clienta sigue pendiente de publicación y confirmación; no afirmar resuelto en producción todavía.

Documentación consultada: https://supabase.com/changelog.md y https://supabase.com/docs/guides/database/functions.
