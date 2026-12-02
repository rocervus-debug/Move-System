# Clientes · identidad, seguimiento y alta rápida

## Objetivo
Completar la ficha por identidad y facilitar las tareas diarias desde Clientes. Tres entregas consecutivas, con la identidad como dependencia. Especificación aprobada por Roy. Implementación y validación en staging autorizadas.

## Criterios de aceptación
1. Pagos y notas nuevos quedan asociados a cliente_id y gym_id. Asistencia conserva su cliente_id existente. Los lectores de saldos, fichas, reservas y acceso usan esa relación. Los productores activos de pagos (recepción, checkout y webhook) propagan la identidad; se verifica idempotencia en reintentos.
2. Registros antiguos con relación inequívoca se proponen para vinculación. Nombre coincidente por sí solo no basta. Los ambiguos se muestran en una bandeja para administrador, con movimiento, candidatos y confirmación explícita. Cada asignación registra quién, cuándo y vínculo anterior, permitiendo corregirla con el mismo control.
3. Pendientes muestra motivo, persona, responsable cuando exista y acción. Renovaciones dentro de siete días se calculan con cobertura real. Prospectos permiten asignar fecha de próximo contacto; pruebas pendientes requieren un dato explícito de intención. Se puede registrar contacto realizado o posponer. Renovar o agendar resuelve el pendiente correspondiente. Las relecturas y reintentos no duplican pendientes.
4. Agregar persona permite Cliente o Prospecto. Cliente pide nombre y correo como el flujo vigente; teléfono opcional. Prospecto pide nombre y teléfono. Tras guardar, Cliente ofrece cobrar o reservar; Prospecto ofrece registrar seguimiento o agendar prueba. Una prueba utiliza las condiciones existentes del gimnasio.
5. Coincidencia de correo/teléfono propone revisar una ficha existente. Una conversión prospecto→cliente conserva seguimiento y evita crear dos clientes en un reintento. Cada paso comunica claramente si se guardó la persona aunque la siguiente acción falle.
6. Datos y acciones respetan sede y rol. Los datos pendientes de identidad permanecen visibles para revisión con acceso restringido. Se comprueban homónimos, acentos, fecha 31, cambio de sede, pérdida de respuesta, concurrencia y webhook duplicado.

## Alcance técnico verificado
Panel VELUM_Sistema_Interno.html, core-clientes.js, core-ficha.js, core-busqueda.js y consultas de saldo. Tablas verificadas en staging: pagos y cliente_notas carecen de cliente_id; asistencias ya lo tiene. clientes y leads son registros separados. Auditar productores Edge activos antes de editarlos. Migraciones aditivas y compatibilidad con registros anteriores.

## Plan y gates
FORJA y CAUDAL implementan identidad primero, seguimiento después y alta al final. ESCUDO valida roles, sede y asociaciones. CENTINELA prueba local/preview y staging con rollback. Cada entrega requiere evidencia y autorización de publicación. Tamaño L, dividido en tres cortes.

## Decisiones propuestas
La bandeja de vinculación pertenece a administradores. El seguimiento inicial abre acciones manuales; el envío automático de mensajes requiere una especificación posterior. La revisión histórica presenta candidatos antes de modificar vínculos. La fecha de próximo contacto la elige el gimnasio. El alta conserva los requisitos actuales de correo para clientes y teléfono para prospectos.

## Riesgos
Una asignación errónea puede transferir saldo o historial. Mitigar con comprobación de sede, evidencia de identidad, confirmación y auditoría. Cambiar sólo la ficha dejaría otros flujos agrupando por nombre; verificar todas las rutas consumidoras y productoras antes de retirar compatibilidad.

## Decisión de eliminación aprobada por Roy

Mantener eliminación definitiva con confirmación. La eliminación se realiza por ID y sede en una transacción, con resumen previo de los registros afectados. Los homónimos y movimientos de identidad ambigua requieren revisión antes de atribuir sus registros. Un reintento recupera el resultado y un cambio del alcance tras la confirmación exige revisar nuevamente. Verificar dependencias y cobros recurrentes para impedir estados parciales.
