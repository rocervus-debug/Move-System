# SPEC: Clientes de Ares sin esperas acumuladas

Estado: aprobada por Roy el 11-dic-2026 («Si dale va»); implementada y verificada, publicación pendiente. Tamaño: M.

**Qué / por qué:** mostrar el directorio sin esperar el cálculo de planes de todos los socios y evitar recalcularlo al buscar/paginar. Ares reporta bloqueo; 327 clientes generan 14 RPC secuenciales y un lote de 25 midió 1.88 s en SQL.

**Criterios de aceptación:**
1. Con directorio descargado y RPC simulada a 2 s, primeras 50 identidades visibles en ≤200 ms; planes pendientes explícitos, nunca falsos vencidos o sin plan.
2. Buscar, filtrar y paginar con instantánea vigente: cero RPC nuevas de estados y respuesta ≤100 ms en preview con 327 socios; no vaciar la lista durante una actualización.
3. Una sola actualización en curso por contexto; invalidación por gimnasio, usuario, token, fecha y cambios de datos que alteran planes; respuestas viejas nunca se publican.
4. Estados finales equivalentes a reglas actuales para membresías, paquetes, homónimos, acentos/ñ, vencimientos, saldo agotado e historial legado. Filtros y contadores no presentan parciales como completos.
5. Optimizar la lectura masiva SQL si es necesaria para resolver el costo medido: objetivo lote de 25 ≤300 ms en mediana de cinco ejecuciones comparables, sin multiplicar carga concurrente. Medir tiempo total y solicitudes antes/después.
6. Claims admin propio, gym ajeno y atleta verifican aislamiento; sintaxis, revisión de lógica y preview con evidencia aprobados.

**Alcance sí:** core-clientes.js; integración/invalidation en VELUM_Sistema_Interno.html y consumidores comprobados; pruebas; migración de lectura masiva si la medición lo requiere. FORJA construye, CENTINELA verifica, ESCUDO revisa consultas/permisos.
**Alcance no:** cambiar importes, cobros o datos de socios; rediseñar app nativa; publicar sin autorización separada. El arranque general se perfila si persiste demora tras este arreglo.

**Plan:** base actual aislada → separar dibujo y actualización/reutilización de estados → reducir costo SQL preservando identidad → verificar equivalencia, rendimiento y aislamiento → registrar evidencia → pedir publicación.
**Riesgos:** caché vieja o cruzada → invalidación/contextos; historial ambiguo → conservar por-confirmar; estados parciales → señal explícita y filtros coherentes; SQL de permisos → ESCUDO y claims con rollback.
**Preguntas / límites:** se asume que el reporte corresponde al panel Clientes de Ares; navegador/dispositivo y latencia completa de la clienta aún no confirmados. No impiden corregir el cuello demostrado. No se promete un tiempo de red universal.
