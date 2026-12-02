# Jornada de recepción: verificación y decisiones

2026-12-02. SPEC aprobada; implementación verificada; Roy autorizó el push y la publicación («Sí autorizo»).

## Resultado

- Reportes: identidad por ID, históricos inequívocos compatibles y pagos ambiguos separados sin perder importes. CSV/XLSX preservan información previa, incluyen identificación y neutralizan fórmulas. Actividad de pago mensual no se llama retención/churn; un plan anual puede estar vigente sin otro cobro en el mes.
- Inicio: mismos estados canónicos de Clientes, ventana de siete días, desconocidos explícitos, pendientes de hoy y atrasados. Las renovaciones respetan ciclo y posposición; los homónimos se distinguen por número.
- Asistencia: búsqueda por identidad, saldo y reservas del día elegido, acciones hacia ficha/cobro/reserva/lista. La llegada se confirma en la lista y bloquea doble clic antes de consultar; actualización condicionada a sede, fecha y estado previo.

## Evidencia reproducible

`node --test tools/test-*.cjs`: 142 pruebas aprobadas. Incluye homónimos, ñ/acentos, día 31 y cambio de año, cambios de sede/sesión/rol en vuelo, consultas fallidas, CSV y sumas, posposición y llegada repetida.

`node --check` sobre módulos JS modificados y nueve bloques inline del panel; `git diff --check` sin errores.

Navegador Chromium con datos sintéticos, 390 y 1440 px: Inicio, Asistencia, Retención, error/reintento, navegación por ID, exportaciones y llegada en lista. Sin errores de página; Asistencia sin desbordamiento horizontal. Evidencia en el workspace padre: `.context/qa-inicio-jornada`, `.context/qa-recepcion-jornada`; reportes dentro del worktree: `.context/qa-reportes`. Las simulaciones de navegador comprueban interfaz e integración de llamadas, no sustituyen una compra Stripe real.

`tools/test-jornada-recepcion.sql` ejecutado en VELUM Staging (`bccfbpwiuyiivrxlmceu`), con usuario y gimnasios sintéticos, claims de admin y `rollback`: alta idempotente, dos homónimos, pago manual por ID, reserva, dos intentos de llegada con un solo descuento, renovación conservando clases, caja con dos pagos y cierre sin diferencia. SELECT de otro gimnasio con socio existente devuelve cero; RPC de caja de otra sede denegada. Resultado PASS. Consulta posterior de fixtures `qa-jornada-%`: cero gimnasios restantes. No se hizo un cobro Stripe ni se modificaron clientes reales.

Revisión independiente ESCUDO/CENTINELA y revisión del padre: se detectó y corrigió intención de reserva del socio anterior al cambiar búsqueda, pérdida de columnas exportadas, botón recortado en móvil, mes anterior incorrecto el día 31 y guarda insuficiente de rol en consultas. La skill `code-review` no está instalada en los directorios disponibles; se hizo revisión directa documentada, sin afirmar ejecución de esa skill. Informe del workspace padre: `.context/qa-jornada/REVIEW.md`.

## Decisiones y límites

- No asignar automáticamente un pago ambiguo. La revisión administrativa sigue siendo necesaria.
- Un error parcial no representa cero clientes vencidos. Se mantiene un estado por confirmar y una acción de reintento.
- La intención de reservar conserva el socio sólo tras una acción explícita; una búsqueda nueva la invalida.
- Mes anterior se calcula desde el día uno: restar un mes desde el 31 puede permanecer en el mismo mes.
- No cambian precios, reembolsos, eliminación definitiva ni reglas backend de acceso. No hay migraciones o despliegues Edge en este corte.
- La prueba de aislamiento indicada cubre las rutas de la jornada; no es una auditoría exhaustiva de todas las políticas RLS ni certificación de todo el producto.
