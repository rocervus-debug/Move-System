# SPEC: Jornada de recepción coherente

Estado: aprobada por Roy («Sí dale») · 2026-12-02 · prioridad P1.

**Qué / por qué:** unificar la identidad de socios en reportes, agilizar asistencia y convertir Inicio en una lista de acciones del día. Evitar que homónimos compartan cifras y que el dueño deba recorrer varias pantallas para atender a una persona.

**Criterios de aceptación**
1. Retención y exportaciones de clientes identifican cada socio por ID. Dos socios con el mismo nombre permanecen separados. Movimientos antiguos ambiguos se muestran como pendientes de vincular y no se atribuyen por suposición; sus importes no desaparecen de los totales financieros.
2. Inicio y Clientes muestran el mismo número de socios por vencer para el mismo intervalo de 7 días y la misma fecha local del gimnasio. Datos sin confirmar no se presentan como cero ni como membresías vencidas.
3. En Asistencia, buscar un socio permite distinguir homónimos, ver reserva y saldo disponible, y abrir la acción pertinente: registrar llegada, reservar o renovar. Se reutilizan las validaciones y operaciones existentes; doble clic no duplica asistencia ni descuento de clases.
4. Inicio muestra próxima clase, renovaciones y seguimientos de hoy o atrasados con acceso directo a su contexto. Tareas futuras no aparecen como vencidas. Hay estados explícitos de carga, vacío, error y reintento.
5. La jornada alta → cobro → reserva → llegada → renovación → cierre pasa con datos sintéticos. Se verifica móvil y escritorio, acentos/ñ, fin de mes y cambio de gimnasio durante una consulta.

**Alcance:** panel CORE jade, reportes de clientes/retención, Asistencia e Inicio. No cambia precios, reglas de acceso, política de reembolsos ni eliminación definitiva confirmada. No incluye migración automática de identidades ambiguas ni operaciones reales sobre clientes como prueba.

**Áreas verificadas:** `VELUM_Sistema_Interno.html` (`renderRetencion`, agrupaciones `nombresSet`, `renderAsistencia`), `core-hoy.js` (actualmente cuenta por nombre y usa 14 días); integración con `core-clientes.js`, `core-ficha.js` y `core-seguimiento.js`. Cualquier necesidad de cambiar contratos backend se documentará antes de ampliar el alcance.

**Plan:** identidad en reportes → contexto y acciones de Asistencia → Inicio coherente → jornada completa. FORJA construye; ORÁCULO revisa métricas; CENTINELA verifica; ESCUDO revisa aislamiento y exposición de datos.

**Riesgos y mitigación:** atribución errónea por nombre → ID y ambigüedad explícita; números inconsistentes → misma definición de estado y fechas; respuestas tardías → invalidación por sesión/gym; duplicados → reutilizar idempotencia existente; regresión visual → preview 390/1440 y evidencia.

**Verificación:** sintaxis, pruebas relevantes de lógica y regresión, revisión de código/seguridad, capturas y prueba integral sintética. Claims simulados si cambia RLS. Producción requiere autorización específica posterior.

**Contradicciones detectadas:** Inicio utiliza 14 días mientras Clientes usa 7; se propone unificar a 7. El código aún agrupa reportes por nombre pese a disponer de identidad por ID. No faltan decisiones funcionales adicionales. Estimación: L, dividido en tres cortes verificables.
