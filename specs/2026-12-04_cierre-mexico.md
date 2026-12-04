# Cierre de VELUM México

SPEC aprobada por Roy el 4-dic-2026 («Sí dale»). Objetivo: cerrar la versión México mediante inventario, correcciones, validación integral, apps y publicación. La especificación original está en `.context/spec-cierre-mexico.md` del workspace moroni.

## Base reconciliada

- Rama de cierre: `release/cierre-mexico-20261204`, base `origin/main` d54d92a (PR34).
- El checkout padre de moroni está en 8131556, con cambios anteriores sin commit. Se conservó intacto; no debe desplegarse como versión actual.
- Comparación HTTP: `/app`, `/atleta`, `/registro`, `/storefront-success` y `/g/move` coinciden byte por byte con la base vigente.
- Siete funciones de pagos consultadas coinciden con la base: checkout28, webhook41, onboard15, balance17, order-status15, member-subscription15 y payment24. `velum-atleta-auth`17 no está versionada en esa base; la variante local ES256 del checkout padre NO es la función de producción y no se incorporó.
- Las columnas de conciliación en centavos y USAGE authenticated ya están en producción. No repetir las migraciones locales antiguas.

## Corrección de confirmación y acceso

La función de confirmación buscaba sesiones de cargos directos en la cuenta de plataforma, equiparaba `complete` con liquidación y resolvía algunos portales por nombre. Además, una referencia de checkout podía revelar el token permanente de acceso de una persona identificada por correo.

- Resolver cuenta Connect mediante la sesión almacenada en suscripción/enlace/pago. No confiar en un gym enviado por el visitante.
- Confirmar dinero solo con `payment_status=paid`; distinguir expiración y fallo del proveedor.
- Buscar clientes por ID y gimnasio. Dos pagos históricos sin ID en producción coinciden con nombres duplicados; es una condición de riesgo, no prueba de acceso indebido. No se modificaron esos pagos.
- Confirmación pública: enlace al login sin token. Acceso directo únicamente si el solicitante ya presenta el token de esa misma ficha en `x-portal-token`.
- El portal atleta envía su token existente; la confirmación pública explica el inicio de sesión. No se crean sesiones ni se cambian credenciales.

## Evidencia

- Base: 173 pruebas aprobadas; regresiones añadidas para cuenta Connect, pago pendiente, expiración, fallos DB/proveedor, homónimos, otra sede y protección de token. Log final: `.context/cierre-mexico/tests-cierre.log` en moroni.
- Deno check del endpoint, node --check de pruebas y scripts inline de atleta/confirmación/artefacto, git diff --check.
- Staging `bccfbpwiuyiivrxlmceu`: order-status v23. HTTP 400 sin referencia y 404 desconocida; tres órdenes ficticias pagada/pendiente/vencida devolvieron HTTP200, $125.50 y login requerido sin token. Órdenes26–28 retiradas tras comprobarlas. Esto NO equivale a un cobro real en Stripe sandbox.
- Claims SELECT con rollback en producción: admin gym1 ve150 clientes propios y cero ajenos; admin gym41 ve su sede y cero clientes/pagos/reservas ajenos; atleta cliente1 ve una ficha propia, cero otras fichas, cero pagos de panel y cero reservas ajenas. No se declara un nuevo round-trip de escritura RLS.
- Revisión manual de autorización y diff realizada. Skill `code-review` no encontrada en skills locales ni plugins: no se declara ejecutada ni sustituida por una revisión independiente.
- Preview visual nuevo pendiente: el host de navegador no está disponible; fallback nativo Chrome falló con timeout. La prueba del render JS de confirmación no se presenta como captura visual.

## Apps

- Candidata1.0.9, Android versionCode16 / iOS build16; versión reservada localmente, pendiente de contrastar con las tiendas antes de subir.
- `build.js` y `cap copy` ejecutados desde la fuente vigente; copias iOS/Android idénticas a `www/index.html`. Nunca se editó www a mano.
- APK/AAB release y archive iOS generados en `.context/cierre-mexico/`; hashes en `build-manifest.json`. Firma APK verificada; no se afirma distribución iOS aprobada.
- Instalada y lanzada en el iPhone16ProMax de Roy. Roy confirmó login PULSE/4, Clases, QR y segundo plano: «Todo bien». Se instaló después el paquete final con el header de confirmación; ese cambio todavía depende del deploy backend/web.
- Pendientes físicos: reserva/cancelación y entrega de push; Android no disponible. No se publicaron apps ni se verificó disponibilidad en tiendas.

## Bloqueos para el 100%

1. OK específico para publicar la corrección backend/web, después de cerrar evidencia visual. El backend en staging está listo para revisión; producción conserva v15.
2. Resend rechazó el recibo de prueba autorizado a `ro.cervus@gmail.com`: HTTP502, proveedor403, cuenta restringida a `appvelum@gmail.com` hasta verificar dominio remitente. No llegó correo y no hubo cobro. Solicitud515 de pg_net. Roy fue informado; no se enviaron otros correos.
3. Ciclo Stripe sandbox (Connect, pago, renovación/reintento y alta SaaS), entrega externa y CFDI real pendientes. CLI no permite consultar ni nombres de secretos en staging (403); no se extrajeron ni solicitaron claves en texto.
4. Seguimiento trial automático aún no desplegado. El código antiguo considera exitoso cualquier HTTP200 incluso `ok:false`, y puede retener un envío reclamado tras excepción. Requiere corrección/reintentos antes de activarse; no habilitar sobre trials actuales. Alternativa manual requiere aceptación de Roy.
5. Completar dispositivos, cotejo de jornada real, revisión de tiendas, firma de distribución y publicación con autorización. No se define fecha garantizada de aprobación de Apple/Google.

## Memoria

No usar el git log del checkout padre como estado global. Consultar origin/main, deploy y worktrees recientes. Una referencia de compra acredita la consulta de esa compra, no la identidad de una persona cuyo correo se escribió en checkout. Preservar ese límite en cualquier nuevo recibo o retorno.

## Seguimiento del cierre — 4 dic

- Preview dedicado: https://move-system-g1zj3iiro-rocervus-3604s-projects.vercel.app (dpl_9ULCK3uvpLFS35UXMQy8cqzTFkGd, READY, target preview). Paquete público acotado a atleta, storefront y confirmación, con clave anon de staging validada por role/ref, aviso de pruebas y noindex. No modifica variables ni dominios de producción.
- Verificación HTTP autenticada: las tres rutas responden 200 y contienen bccfbpwiuyiivrxlmceu; ninguna contiene el ref de producción. No se afirma navegación visual ni ciclo de cobro completo. Los retornos de compra/portal todavía pueden contener myvelum.app desde el backend/configuración: NO ejecutar checkout ni tratar este preview como entorno completo de pagos hasta configurar y verificar los retornos y Stripe test.
- Seguimiento trial corregido localmente: HTTP200 con ok:false ya no cuenta como envío; requiere ok:true e ID del proveedor. Sin configuración libera exclusivamente el paso de ese gym. Respuestas inciertas, errores y timeouts conservan el reclamo, reportan revisión y permiten seguir con otros gyms, evitando reintentos que podrían duplicar correos. Esto requiere conciliación manual; no implementa una cola automática con estados durables ni garantiza entrega a bandeja.
- Mensaje de fin de trial ya no promete activación automática de $999 ni dos días restantes sin comprobar el contrato real.
- 195 pruebas aprobadas (8 nuevas), Deno check, node --check y git diff --check. Evidencia: tests-cierre-seguimiento.log en .context/cierre-mexico. No se desplegó ni activó nurture; Resend y revisión independiente siguen pendientes.

## Retornos y verificación visual — continuación

- Detectado en la función desplegada de staging `velum-member-subscription` v3: APP_URL fijo a producción. Corregida la fuente para usar el origen de SITE_URL del servidor, con fallback de producción. No acepta destinos enviados por el visitante. Pendiente desplegar y configurar SITE_URL en staging; el preview todavía NO habilita un ciclo de pagos aislado.
- 198 pruebas aprobadas. Tres regresiones verifican fallback, origen de staging, normalización de ruta/query, rechazo implícito de parámetros de retorno del visitante y conservación de cuenta Connect/monto12550 MXN en centavos. Deno check, sintaxis de los dos archivos de pruebas y diff check aprobados. Log: `.context/cierre-mexico/tests-retornos.log`.
- Revisión manual ESCUDO: el destino viene solo de configuración del servidor; no cambia claims, consultas, RLS ni autorización de gym. Pruebas existentes de cliente ajeno y rol atleta siguen rechazando acceso. No sustituye la revisión independiente pendiente.
- Recuperado acceso visual mediante Safari nativo (el host de navegador continúa indisponible). Capturas y árbol de accesibilidad observados en esta sesión: confirmación pagada con login sin token; referencia ausente; sesión vencida con regreso al gym; pendiente con botón Refrescar y aviso de consultar antes de repetir el pago. Fuente real de success-storefront.html servida en localhost8768/8769 con respuestas simuladas. No se declara prueba visual de Stripe ni del backend de staging. Se cerró únicamente la pestaña creada para QA.
- No se hicieron cargos, envíos de correo, despliegues de funciones ni cambios a producción en esta continuación. Falta acceso/configuración de Resend y Stripe test; pregunta enviada a Roy sin solicitar secretos.
