# SPEC — Fechas y consulta del directorio de Ares Gym

Roy solicita revisar el reporte de Ares y autoriza arreglar lo necesario («si hay que arreglar algo dale»). Flujo soporte → FORJA/CENTINELA. Incidencia de operación prioritaria; se prepara corrección web independiente del cierre México.

Problema confirmado: el directorio nuevo descarta la fecha para vencidos y solo muestra «Sin cobertura vigente». En producción, 314 respuestas de estado requieren aproximadamente26s; el rol authenticated tiene límite8s y la UI solicita lotes100. Hipótesis de los198 pendientes: lotes interrumpidos, pendiente de contrastar en prueba acotada.

Criterios: vencidos muestran el último vencimiento registrado de su historial identificado; no se presentan como vigentes. Vigentes conservan su fecha. Consultas se limitan a25 socios por lote tanto en directorio como en instantánea compartida; error/ausencia conserva estado por confirmar. Nombres duplicados no heredan pagos; no se modifica autorización ni datos.

Alcance: core-clientes.js y pruebas/documentación. No modificar BD, pagos, accesos, fechas, app nativa ni cerrar automáticamente registros ambiguos. Publicación requiere autorización específica posterior con el resultado revisable.

Plan: reproducir fecha omitida → corregir presentación y tamaño de lote → pruebas de regresión/roles existentes → preview con datos ficticios → mensaje de soporte y registro. Riesgo: historial ajeno/fecha equivocada; conservar resolución por ID/homónimo y elegir máximo vencimiento expirado, sin inventar fecha ante consulta fallida.

## Verificación y límites

- Fuente publicada core-clientes.js idéntica a origin/main d54d92a: omite vence para vencidos, usa lotes100.
- Ares gym30:527 pagos con vencimiento ISO;509 históricos sin cliente_id. No se cambiaron ni vincularon registros. La resolución por identidad/homónimos se conserva.
- SELECT con claims admin gym30 y rollback:314 respuestas,117 con cobertura según RPC. No equivale a las categorías visibles del frontend porque hay historial ambiguo/pases y la captura fue a otra hora.
- EXPLAIN ANALYZE para25 socios:1858.85ms. Límite de authenticated/authenticator:8s. Consulta100 sí completó en la prueba; no se afirma haber reproducido siempre el timeout. Logs postgres del7dic contienen cancelaciones por timeout, sin atribución concluyente a la sesión de Ares. Reducir lote mitiga este riesgo, no constituye prueba de que desaparecieron los198 pendientes en el navegador de la clienta.
-177 pruebas aprobadas (4 nuevas), node --check de ambos JS y git diff --check. Pruebas: fecha histórica más reciente, exclusión de pases/sin pago,314 socios en13 llamadas, fallo parcial conservado. Log workspace padre .context/ares-tests.log.
- Safari nativo: renderer real y CSS core-clientes con datos ficticios en localhost8771. Vencida muestra «Venció el01dic2026»; activa mantiene «Vigente hasta31dic2026»; filtro Vencidos conserva fecha. Captura/AX en sesión. No se usaron credenciales de la clienta ni se alteró producción.
- Revisión manual: diff acotado a fecha mostrada y tamaño de lote; no cambia reglas de acceso, RLS ni datos. Skill code-review no disponible en catálogo (limitación ya registrada en cierre); no se declara revisión independiente.
- Pendiente autorización específica de publicación y comprobación en Ares después. Mensaje preparado, no enviado.
