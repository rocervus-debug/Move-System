# SPEC: Compra y reserva claras para el cliente

Aprobada por Roy («Sí dale») · 2026-12-02 · P1 · corregir el recorrido antes de pulir más pantallas.

**Qué / por qué:** evitar confirmaciones de pago falsas, cupos contradictorios y compras vinculadas a una selección anterior. Dar al cliente acciones claras para reservar, esperar o retirarse de una lista.

**Hallazgos reproducidos:**
- `atleta.html` detalle de clase usa cupo_maximo o15, mientras la agenda usa cupo: una clase5/5 aparece con10 lugares libres en el detalle.
- La app muestra membresía activa con `payment=success` aunque la respuesta del portal tenga membresiaOk=false. El servicio activo `stripe-checkout-create` v28 usa el return_to recibido también como cancel_url; hoy la app envía payment=success en esa URL.
- Existe salirWaitlist, pero no hay acción UI que la llame.
- En storefront, cerrar checkout10 y abrir20 durante la petición permite que la respuesta10 redirija al pago anterior. La clase pendiente sobrevive al cierre y se envía sin mostrarla en el resumen.

**Criterios de aceptación:**
1. Volver de cancelar Stripe nunca anuncia pago o acceso activado. Una URL de éxito por sí sola no confirma dinero. Mostrar pago pendiente, confirmado/activación pendiente, activado o error según respuesta comprobada; reintento de consulta sin crear otro cobro.
2. Agenda y detalle coinciden en capacidad y acción disponible para clase llena, disponible y ocupación desconocida. No inventar cupo15 cuando falta el dato.
3. Quien está en espera ve su estado y puede salir con confirmación. No afirmar salida/cancelación si no se comprobó la operación. Respetar reglas actuales de acceso, cancelación y consumo.
4. Checkout muestra paquete, modalidad, precio, clases/vigencia y clase elegida (cuando exista). Cerrar/cambiar selección invalida respuestas anteriores y no hereda una clase descartada. El regreso cancelado ofrece retomar una selección explícita.
5. Modal de compra usable a390px y con teclado/pantalla corta: contenido desplazable y acción alcanzable. Mantener branding CORE jade y SVG.
6. Pruebas con datos sintéticos: cancelar pago, webhook/activación tardíos, error de consulta, dos paquetes consecutivos, clase5/5, salir de espera, doble clic, cambio de sesión/sede y respuestas tardías. Sin cobros o reservas reales como pruebas.

**Alcance:** atleta.html, storefront.html, success-storefront.html y helpers/tests necesarios. Reutilizar contrato de confirmación existente; contrastar endpoints vivos antes de modificar su integración. No cambiar precios, devoluciones, políticas de consumo ni capacidad. No ampliar automáticamente a cambios backend: si el contrato no permite comprobar un estado, documentar la necesidad antes de implementar una ampliación.

**Plan / agentes:** FORJA+CAUDAL corrigen regreso de compra → FORJA corrige cupo/espera → VITRINA corrige checkout → ESCUDO/CENTINELA revisan y prueban → RECORD/SEÑAL registra cambios para build. Estimación L, tres cortes verificables.

**Riesgos:** confundir pago con acceso → estados separados; mutar reserva equivocada → identidad/contexto y respuesta comprobada; romper retorno nativo → verificar navegación con origen Capacitor sin prometer regreso automático no soportado. El estado de la app instalada/tiendas no está confirmado por esta auditoría.

**Verificación y entrega:** sintaxis, pruebas de lógica, preview390/1440 y evidencia. Los tres HTML auditados coinciden byte por byte con la web pública actual. Reproducciones del workspace: cobros-build/.context/auditoria-cliente-app/repro.cjs y cobros-build/.context/qa-storefront-audit/repro.cjs. No se tocó código de producto.

**Decisión:** priorizar estos errores sobre cambios cosméticos. La idea está completa para este corte. Publicación web requiere OK específico; app nativa requiere regenerar desde atleta.html, pruebas en dispositivo y su propio proceso de release, sin editar www a mano.
