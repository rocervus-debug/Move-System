# VELUM — Tablero de seguimiento

## Cierre México · 4 diciembre 2026 · en curso

- SPEC aprobada. Rama `release/cierre-mexico-20261204`, base `origin/main` d54d92a. El checkout padre en 8131556 estaba desactualizado y se preservó. Web pública y siete funciones de cobros comparadas con producción.
- 187 pruebas aprobadas. Corrección de confirmación Connect, liquidación real, homónimos y protección del token del atleta probada en staging (order-status23); tres órdenes ficticias retiradas tras verificarlas. Producción conserva v15; pendiente autorización de publicación.
- Candidata 1.0.9/16: APK/AAB y archive iOS generados. Roy confirmó login, Clases, QR y segundo plano en su iPhone. Faltan reserva/cancelación, push, Android físico y publicación.
- Recibo autorizado a ro.cervus@gmail.com rechazado por Resend403: dominio sin verificar. No llegó y no se cobró. Pendientes Stripe sandbox, CFDI, jornada real, seguimiento trial y tiendas.
- Evidencia y límites: `specs/2026-12-04_cierre-mexico.md` en la rama de cierre; artefactos en `.context/cierre-mexico/` del workspace padre. El 100% sigue abierto.


## Corte vigente · Recorrido del cliente · 2 diciembre 2026

- [x] SPEC aprobada por Roy: `specs/2026-12-02_recorrido_cliente.md`.
- [x] Implementado: regreso del pago comprobado, cupos coherentes, salida de espera y checkout sin respuestas obsoletas.
- [x] VERIFY: 173 pruebas, sintaxis y preview móvil/escritorio; revisión independiente ESCUDO/CENTINELA sin P0/P1 nuevos. Detalle y límites: `specs/2026-12-02_recorrido_verificacion.md`.
- [~] Roy autorizó push y publicación web («sí»); integración y comprobación en curso. App nativa pendiente de build y dispositivo físico.


## Corte vigente · Cobrar y renovar con contexto · 2 diciembre 2026

- [x] SPEC aprobada por Roy: `specs/2026-12-02_cobros_contexto.md`.
- [x] Entrada de cobro diferencia registrar dinero recibido de enviar enlace, preservando socio por ID.
- [x] Registro manual compara cobertura actual y compra nueva; explica fecha de pago/vencimiento, clases y ausencia de cobro automático. Los campos se bloquean durante el guardado y los resultados tardíos conservan confirmación explícita.
- [x] Enlaces muestran cobertura, condiciones del paquete y mensualidad existente; la generación permanece pendiente de pago. Un resultado incierto dirige a revisar movimientos antes de crear otro.
- [x] 155 pruebas automatizadas, sintaxis de cinco módulos/nueve scripts inline, preview390/1440 y revisión independiente ESCUDO/CENTINELA sin hallazgos abiertos. Detalle `specs/2026-12-02_cobros_verificacion.md`.
- [x] Publicado con autorización de Roy en PR33 / `e615e3d`; nueve archivos públicos idénticos y carga sin errores. Evidencia workspace padre `.context/cobros-renovaciones/PUBLICACION.md`. Sin cambios backend, RLS ni migraciones.
- Corte anterior Jornada: PR32 integrado en `f2517c7`; publicación verificada en https://myvelum.app/app, ocho archivos idénticos y carga sin errores. Evidencia workspace padre `.context/jornada-recepcion/PUBLICACION.md`.


## Corte vigente · Jornada de recepción · 2 diciembre 2026

- [x] SPEC aprobada por Roy: `specs/2026-12-02_jornada_recepcion.md`.
- [x] Reportes y exportaciones separan socios por ID, conservan pagos pendientes de vincular y evitan confundir pagos mensuales con bajas.
- [x] Asistencia reúne búsqueda por socio, plan y reservas; llegada con protección de doble clic, contexto y actualización concurrente.
- [x] Inicio usa siete días como Clientes y presenta pendientes de hoy/atrasados con acciones directas. Estados desconocidos nunca se muestran como cero confirmado.
- [x] Verificación de este corte: 142 pruebas automatizadas, sintaxis JS/inline, preview 390/1440 y jornada SQL en staging con rollback. Detalle en `specs/2026-12-02_jornada_verificacion.md`.
- [x] Publicado con autorización de Roy en PR32 / `f2517c7`; ocho archivos verificados y carga pública sin errores. Sin migraciones ni cambios de funciones Edge.
- Reconciliación del corte anterior: PR #31 quedó integrado en `2a248ac`; su publicación se verificó en `.context/clientes-siguiente/PUBLICACION.md` del workspace padre. Las notas históricas inferiores no sustituyen este estado.

Última actualización: 2026-07-06 (2ª pasada) · Lo mantiene: NÚCLEO

> Reconciliado contra git log + estado de sesión (el tablero anterior estaba al 17-jun).
> Nota: el MCP de Supabase está desconectado en esta sesión — lo que requiera verificar
> producción (deploys, DB) queda marcado y se confirma al reconectar.

## [P0] Por hacer — bloquea vender/cobrar
- [ ] Cerrar el PRIMER cliente pagando: llamada a Krajo con propuesta founder ($999 congelado)
      · flujo: 4 · agente: IMPULSO + Roy · nota: todo listo en `marketing/prospeccion/propuesta-founder-krajo.md` + caso de éxito en `marketing/casos/caso-krajo.html`

## [P1/P2] Por hacer
- [ ] Prueba social en landing (testimonio Krajo — depende de su permiso en la llamada)
      · flujo: 7 · agente: VITRINA + APOYO · prioridad: P1
- [ ] Reporte semanal de activación/churn automatizado (velum-saas-metrics, lunes)
      · flujo: 1 · agente: ORÁCULO · prioridad: P2
- [ ] Dunning de pagos fallidos gym→VELUM (reintentos + aviso) · flujo: 1 · agente: CAUDAL · prioridad: P2

## [EN CURSO]
- [~] (nada activo de agentes en este momento)

## [ESPERANDO A ROY]
- [ ] OK para desplegar `velum-trial-nurture` + cron diario (código listo y commiteado; además
      requiere reconectar el MCP de Supabase) · desde 03-jul
- [ ] La llamada a Krajo (el P0 de arriba — 20 minutos, todo preparado) · desde 03-jul
- [ ] 12 testers de Google Play (los 14 días de closed testing no arrancan sin ellos)
- [ ] Submit de iOS (estado exacto en App Store Connect por confirmar; PrivacyInfo ~15 min de prep)
- [ ] Desinstalar plugin `lazo-meta` duplicado (2 clics, instrucciones en AGENTES_CHANGELOG)
- [ ] STRIPE_PLATFORM_SECRET_KEY para que Domiciliados muestre dinero real
- [ ] (Opcional) Cuenta Higgsfield + autenticar su MCP para creativos de video

## [HECHO] (reciente)
- [x] 27-nov-2026 · CORE. Por vencer usa la vigencia por socio y permite revisar destinatarios y mensaje antes de abrir WhatsApp. La tienda identifica los planes de primera visita y Mi plan consulta en Stripe la fecha de cancelación programada.

- [x] 27-nov-2026 · CORE. Inicio conecta clase y renovaciones con sus listas. Catálogo y tienda comparten condiciones. Ajustes distingue cobros del gimnasio y suscripción VELUM. Marketing y Superadministración adaptados a móvil. Verificado con datos de prueba a 390 y 1440 px y ambas vistas secundarias a 320 px.

- [x] COBROS CERTIFICADO (condicional a Resend): P1-P5 en verde con dinero real + P6 dunning verificado en código. Link con paquete (extiende membresía) + monto libre, cancelar/reactivar domiciliación, domiciliar socio existente/nuevo, fix success page, Cobros VELUM con NETO real (comisión Stripe descontada) · CAUDAL+FORJA+CENTINELA · 08 jul
- [x] Panel VELUM DESPLEGADO con OK de Roy: sección "Cobros VELUM" (cobrado del mes por canal + saldo + depósitos) + payouts automáticos los VIERNES (decisión Roy: fijo, sin botón; balance v2 self-healing + onboard v9) · CAUDAL+FORJA · 08 jul
- [x] COBROS Fase A DESPLEGADA con OK de Roy: 6 funciones blindadas (charge v16 con auth+fee 0%/2%+registro vía webhook, member-sub v5 idempotente, saas-setup con candado, exp en 4 verifyJWT) + smoke tests 401/403 verdes + limpieza (2 huérfanas fuera, pago $10 conciliado) · CAUDAL+FORJA · 07 jul
- [x] DESPLEGADO con OK de Roy: velum-payment v17 + stripe-webhook v15 — el link de referido atribuye solo (smoke tests 400/401 correctos) · CAUDAL · 06 jul
- [x] HQ v2: vista Hoy + palette ⌘K + Referidos Pro (agregar/quitar/link con código) + funnel + feed + badges + WhatsApp 1-clic · FORJA+TRAZO · 06 jul
- [x] Ciclo de referidos end-to-end en código (registro ?ref → metadata → webhook atribuye) — deploy pendiente de OK · CAUDAL · 06 jul
- [x] VELUM HQ COMPLETO: Cockpit + Cuentas + Salud + Tareas auto + Referidos (bono 1a mensualidad + 20% recurrente, ledger idempotente) · FORJA · 06 jul
- [x] VELUM HQ F1 vivo: CRM superadmin + migración con RLS verificada (3 roles) + 36 leads Bajío sembrados + puente landing→pipeline · FORJA+ESCUDO · 06 jul
- [x] Panel: migración de emojis 100% (77 tratados, motor de tokens intacto, gates verdes) · FORJA+TRAZO · 06 jul
- [x] Briefs de pauta Meta por vertical (2x2 ABO, umbrales día 7, checklist bloqueante) · VOZ+META · 06 jul
- [x] Kit de demos Bajío: guion + 10 objeciones + 14 mensajes Tier A personalizados · IMPULSO · 06 jul
- [x] noindex a las 5 páginas *_MOCKUP expuestas · VITRINA · 06 jul
- [x] Landing v3 verificada: SEO/GA4/demo IA/lead-capture portados, 0 errores, 0 enlaces rotos · CENTINELA · 06 jul
- [x] Landing v3 "Sala de Máquinas" aplicada (index + verticales por plantilla) · LIENZO/VITRINA · 05-06 jul
- [x] Upgrade de los 31 agentes (auditoría 8 dimensiones + reescritura + CHANGELOG + mapa) · 05 jul
- [x] VELUM_FLUJOS.md: 8 pipelines operativos + índice en CLAUDE.md + NÚCLEO los lee · 05 jul
- [x] Paquete primer cliente: caso Krajo + propuesta founder + secuencia trial-nurture (código) · 03 jul
- [x] Candado `update_gym_fiscal_data` (solo admin/superadmin; advisor resuelto) · 03 jul
- [x] Comisión 0% oficial (decisión Roy) — FAQ/JSON-LD/tarjetas dicen la verdad del código · 03 jul
- [x] Pricing plan único Max $999 — Pro desactivado en DB + toda la superficie pública · 03 jul
- [x] Organigrama y plan de equipo por disparadores + auditoría de lanzamiento con datos reales · 03 jul
- [x] Landing v2 (3 olas: SEO invisible, visibles, páginas por vertical) + login.html · 03 jul
- [x] Panel v2 (sidebar por intención, dashboards por vertical, check-in de reservas studios, saldo recovery) · 02 jul
- [x] VELUM Studio nivel 2 (sala IA real) + oficina isométrica + puente orden de trabajo · 01 jul

- 2026-11-27 · Asistencia CORE. Se corrigió el fondo nativo que ocultaba las clases en escritorio y el contraste de hora, cupo y asistentes en modo claro. Verificado con clases disponibles, casi llenas y llenas, detalle y día sin clases, a ambos lados del corte de 768 px.

- 2026-11-27 · Recepción CORE. Agenda diaria móvil y enlace al horario publicado de la sede, reserva de mostrador con origen de plataforma, hitos de primera y centésima clase y análisis de ocupación por franja. La tienda permite revisar la modalidad al guardar o publicar un paquete. Se simplificaron los ajustes públicos y los controles de teclado y móvil. Las dos migraciones se comprobaron en staging y producción. La concurrencia por el último lugar se probó en PostgreSQL con dos conexiones.

## En verificación · 2 diciembre 2026

- CORE recepción. Último crédito, reagendado y cierre de turno implementados en la rama feature/core-cierre-reagenda. Crédito aprobado en PostgreSQL local concurrente y staging con rollback. Reagenda y cierre aprobados en staging con fixtures y rollback. Endpoint QR de staging coincide con fuente y pasó smoke HTTP. Publicación autorizada por Roy el 2 de diciembre. Tres migraciones aplicadas a producción y move-checkin v32 activo. Panel publicado y archivos verificados en myvelum.app mediante PR #29.
- Auditoría. 14 pruebas locales aprobadas y recorrido de 37 vistas a 320, 390 y 1440 px sin errores JavaScript. Corregidos homónimos en búsqueda, recibos de clases, acceso al coach y teclado en CRM. Evidencia en .context/qa-cierre-reagenda del workspace padre.
- Siguiente especificación. CRM En riesgo comparte filtro con Clientes activos. Definir criterios reales de seguimiento. Revisar informes por nombre y admisión QR de reservas externas validadas.

## Clientes unificados · 2 diciembre 2026

- Implementación aprobada por Roy después de preview y SPEC. Clientes reúne directorio y Prospectos; conserva historial comercial, rutas antiguas, acciones de ficha y estados por identidad. Por vencer usa siete días. Homónimos con historial ambiguo muestran revisión de identidad y bloquean formularios heredados por nombre.
- Verificación local con 104 pruebas, sintaxis JS/inline, navegador móvil/escritorio, directorio de 125 personas, búsqueda/paginación y descarte de respuestas al cambiar sede. Evidencia del workspace padre en .context/clientes-unificados.
- Publicación autorizada por Roy. Entrega en PR #30, con verificación de archivos públicos después de integrar. No requiere migraciones ni cambios de datos.
- Aprendizaje. estado_paquetes_lista informa vence del paquete, no de la membresía, y aún vincula parte del historial por nombre. El estado de homónimos exige resolver identidad; reintentar consultas no corrige ese caso.

## Clientes · identidad, seguimiento y alta · en desarrollo

- SPEC aprobada. Rama feature/clientes-operacion integra relaciones por ID, bandeja administrativa de vinculación auditada, alta/conversión idempotente y pendientes manuales.
- Alta y seguimiento verificados en PostgreSQL local, concurrencia, staging con rollback y navegador390/1440. Evidencia del workspace padre en .context/qa-alta-seguimiento/VERIFICACION.md.
- Suite completa pasó119 pruebas antes del cierre de revisión. Cobros manuales conservan cliente_id y operacion_id, reintentos comparan el pago registrado antes de confirmar.
- Roy eligió mantener eliminación definitiva con confirmación. Implementada transacción por ID/sede, resumen versionado, doble confirmación, control de suscripciones/enlaces pendientes y registro privado para impedir recreación por eventos Stripe repetidos. Staging con rollback y navegador390/1440 aprobados;124 pruebas automatizadas. Publicación autorizada por Roy. Tres migraciones y cuatro funciones Edge aplicadas en producción. Panel en publicación.
- Aprendizaje. La ficha leía qr_checkins por nombre; ahora asistencia usa cliente_id. Se preservan relaciones históricas únicas durante la transición. Informes agregados antiguos por nombre quedan para siguiente especificación.

### Cierre México — seguimiento 4 dic 2026
- Preview dedicado READY con frontend apuntando a staging; HTTP200 en atleta/tienda/confirmación. Retornos de pago y visual pendientes; no ejecutar cobros.
- Trial nurture: corregidos falsos positivos HTTP200, aislamiento de excepciones y mensaje de cargo no verificado. Entregas inciertas quedan para conciliación, sin reenvío automático.
- 195 pruebas pasan. Cambios locales para revisión; nurture no desplegado ni activado. Resend continúa bloqueando destinatarios externos hasta verificar dominio.

### Cierre México — retornos y Safari
- Retorno de mensualidades configurable por SITE_URL del servidor, sin aceptar destino del visitante. 198 pruebas pasan; pendiente deploy/configuración de staging.
- Confirmación visual comprobada en Safari con fixtures locales: pagado/login, sin referencia, vencido y pendiente. No equivale a checkout real ni al ciclo completo de staging.
- Resend, Stripe test, revisión independiente y pruebas físicas/publicación siguen pendientes.
