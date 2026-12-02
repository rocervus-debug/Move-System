# SPEC: Cobrar y renovar con contexto

Aprobada por Roy («Sí dale») · 2026-12-02 · P1 · alcance de interfaz del panel CORE.

**Qué / por qué:** desde la ficha, permitir entender a quién se cobra, qué tiene hoy, qué se registra o solicita y qué recibirá. Evitar confundir un pago registrado con un enlace aún no pagado o una mensualidad automática.

**Hallazgos verificados en el panel publicado (base PR32):** la acción de ficha ya selecciona cliente_id; CoreCobros ya distingue frecuencia y cancela enlaces/activaciones pendientes. No se reconstruyen esas funciones. El resumen manual muestra precio, método, fecha y vencimiento, pero no compara cobertura actual con compra nueva. Al elegir paquete, onPackageSelectInModal calcula vencimiento desde fecha de pago más duration_days; no puede presentarse como extensión automática de la vigencia anterior. CoreCobros.create consulta precio/modalidad, pero no duración o clases para explicar lo que recibe el socio.

**Criterios de aceptación:**
1. Cobrar/renovar desde ficha conserva ID y sede, distingue homónimos y muestra plan/saldo/vigencia confirmados. Si la consulta falla, indica por confirmar y ofrece reintentar.
2. Antes de confirmar, separar «Registrar pago recibido» y «Enviar enlace para pagar». Mostrar importe, método/modalidad y siguiente paso. Generar un enlace nunca se presenta como dinero cobrado ni acceso activado.
3. Resumen previo compara cobertura actual con paquete nuevo: clases incluidas, vencimiento propuesto y tratamiento de las clases anteriores conforme a las reglas existentes. No inventar fecha de inicio ni acumulación; distinguir fecha de pago de vigencia. En enlaces, usar condiciones/duración y explicar cuándo se confirmará la fecha si depende del pago.
4. Pago único, recurrente, pendiente de activación, pendiente de pago, confirmado y problema de cobro tienen textos coherentes y acción pertinente. Reutilizar cancelación confirmada de enlaces; historial insuficiente sigue «Por confirmar».
5. Cambio de socio, paquete, fecha, gym o sesión invalida resumen y acciones anteriores. Doble clic/reintento no crea un segundo cobro confirmado. Pruebas: homónimos/ñ, día31, paquete agotado, saldo restante, mensualidad activa, consulta fallida, gym sin Stripe y evento repetido donde aplique.

**Sí:** ficha, formulario manual, creación/detalle de enlaces y resumen de renovación; integración con operaciones existentes. **No:** cambiar precios, reglas de acumulación/consumo, reembolsos, facturación, app/storefront, nuevos cargos automáticos o migrar históricos. Una discrepancia backend se documenta antes de ampliar alcance.

**Áreas verificadas:** VELUM_Sistema_Interno.html (_renderPagoConfirm, onPackageSelectInModal, savePago), core-personas-integracion.js, core-ficha.js, core-cobros.js, estilos del panel. Los endpoints vivos se contrastarán con producción antes de evaluar su comportamiento; este diagnóstico no afirma equivalencia de sus archivos locales.

**Plan / agentes:** CAUDAL valida significado de estados y vigencias → FORJA implementa interfaz → ESCUDO revisa identidad/sede y dinero → CENTINELA prueba preview390/1440 y recorridos sintéticos → RECORD. Estimación M.

**Riesgos:** prometer vigencia incorrecta → resumen derivado del contrato real; cobrar dos veces → conservar idempotencia, distinguir resultado desconocido; mezclar personas → ID y guardas de contexto. Sin cargos reales como prueba.

**Decisión propuesta:** conservar las reglas de renovación actuales y hacerlas visibles; no introducir extensión automática como mejora visual. Sin otras preguntas funcionales. Publicación requiere autorización específica posterior.
