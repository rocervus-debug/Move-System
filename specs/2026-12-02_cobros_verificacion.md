# Cobrar y renovar con contexto · Verificación

2026-12-02. Implementación verificada; Roy autorizó push y publicación («Sí dale»).

## Comportamiento

Las entradas genéricas de cobro desde alta/recepción/renovación permiten elegir registrar dinero recibido o enviar un enlace; la ficha conserva sus dos acciones explícitas. Ambas rutas preservan el ID del socio. El formulario manual muestra cobertura actual y vencimiento que se guardará; explica que el registro no activa una mensualidad ni extiende por sí mismo los paquetes anteriores. Los enlaces muestran clases/duración y modalidad, sin prometer una fecha antes de confirmar el pago.

Suscripciones activas, con pago pendiente, pausadas o pendientes de activación producen avisos adecuados. Se conserva la cancelación confirmada de enlaces/activaciones. Los estados desconocidos no se convierten en ausencia de plan. La fecha de caducidad del enlace se etiqueta «Enlace válido hasta», distinta de la vigencia del paquete.

## Contrato contrastado

Lectura de funciones activas de producción (`savzjanpydyjtrgdkllx`), sin modificar: `velum-stripe-charge` v28, `velum-member-subscription` v15 y `stripe-webhook` v41.

- Webhook de compra con paquete: vencimiento desde el mayor entre fecha de procesamiento y última vigencia reconocida, más duración. No cambiar ese cálculo desde UI.
- Registro manual: fecha elegida más duración como valor sugerido; puede conservar vencimiento explícito. Fecha calculada de forma estable en UTC para evitar desviación por zona horaria.
- Enlace único: la creación no tiene garantía global de idempotencia por operación. Mensualidad reutiliza una sesión pendiente existente, sin garantía de exclusión entre solicitudes simultáneas. La UI bloquea doble envío y ante resultado incierto ofrece revisar movimientos; no se afirma que impida duplicados entre pestañas o nuevos intentos independientes.
- Se conservan las reglas y pruebas previas de deduplicación de pagos por webhook. No se hicieron cargos reales ni escrituras en producción.

## Evidencia

- `node --test tools/test-*.cjs`: 155/155 aprobadas. Casos nuevos: fecha31/cambio de año, vencimiento explícito/fallback, doble clic, cambios durante alta, fallo de red, controles bloqueados y restaurados, confirmación de pago original tras edición programática, consulta de un socio con homónimos y token renovado.
- `node --check`: cinco módulos JS modificados y nueve scripts inline; `git diff --check` sin errores.
- Navegador Chromium390/1440 con datos sintéticos: entrada manual/enlace por ID, homónimos, saldo disponible y sin plan, consulta fallida/reintento, clases y duración, mensualidad existente, errores de enlace y gym sin Stripe. No hay errores de JavaScript.
- Evidencia padre: `.context/qa-cobros-contexto` (selector y permisos), `.context/qa-cobro-enlaces` (creación/estados/resultados inciertos). Dentro del worktree: `.context/qa-manual` y `.context/qa-cobros-review`.
- Revisión independiente: P1 detectado (INSERT confirmado sin aviso tras edición del formulario) corregido y revalidado. Chromium comprobó foco retrasado conservando ID, escritura real invalidándolo y cierre/reapertura durante envío restaurando controles. Veinte pruebas específicas del revisor aprobadas; sin hallazgos abiertos.

## Aprendizajes y límites

Consultar un socio utiliza un RPC limitado a su ID, pero contrasta históricos contra el directorio completo de su sede para detectar homónimos. Los cambios de datos invalidan respuestas anteriores; la cobertura se consulta con debounce al escribir.

El foco del buscador no debe borrar una selección explícita. El bloqueo de formulario tiene propietario por operación: restaurar un control tras respuesta tardía no debe dejar bloqueado un modal reabierto. El estado de una respuesta incierta se explica; no se afirma cobro fallido si podría haberse registrado.

Se realizó revisión directa ESCUDO/CENTINELA; la skill `code-review` no está instalada y no se afirma haberla ejecutado. No se modificaron RLS, funciones Edge ni tablas; este corte no implica una auditoría exhaustiva de permisos. La verificación de navegador usa servicios simulados; no se ha repetido una compra Stripe real.
