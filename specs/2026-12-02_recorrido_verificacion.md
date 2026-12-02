# Recorrido del cliente · Verificación y decisiones

2 diciembre 2026. SPEC aprobada por Roy («Sí dale»). Rama `feature/recorrido-cliente`, base `e615e3d` (PR33 publicado).

## Resultado

- App: cancelar checkout ya no anuncia pago ni activación. Las consultas usan sesión de Stripe, verifican gym y token del portal devuelto, separan pago de acceso y permiten actualizar sin cobrar. Un fallo de refresco no oculta un pago ya confirmado.
- Agenda/detalle comparten capacidad y ocupación; una clase5/5 muestra cero libres. Sin ocupación comprobada se ofrece actualizar. No se inventa capacidad15 ni ocupación0 tras error.
- Lista de espera permite salir aun con plan vencido. Alta/salida tienen bloqueo de doble clic, contexto capturado y comprobación de fila devuelta; salida filtra gym, token, ID y estado. Error de render posterior no contradice una operación confirmada.
- Tienda: paquete y clase explícitos, quitar/cerrar descarta selección; respuestas de intentos anteriores o de otro gym no redirigen. Regreso cancelado informa sin afirmar ausencia de cargo. Modal desplazable con CTA alcanzable en pantalla corta.

## Evidencia

- `node --test tools/test-*.cjs`: **173/173**, cero fallos. Log local `.context/qa-recorrido/tests.log`.
- Sintaxis: cuatro scripts inline de atleta/storefront y tres nuevos archivos de pruebas; `git diff --check` limpio.
- Preview Chrome aislado, sin llamadas remotas: clases a390/1440, llenas/espera/desconocidas, acentos y fecha31, sin errores JS. Capturas y log `.context/qa-recorrido/`.
- Pago con `init()` real a390/1440: cancelación antigua sin consulta de estado, pendiente → confirmado → vigencia refrescada mediante GET; cero errores JS. Capturas y log `.context/qa-recorrido-pago/`.
- Checkout a390×650,390×360 y1440×900; CTA alcanzable mediante desplazamiento. Evidencia `.context/qa-recorrido-storefront/`.
- Revisión independiente CENTINELA/ESCUDO: sin P0/P1 nuevos en el diff final. Dos hallazgos corregidos y cubiertos: error de render tras operación confirmada y cambio de gym antes de enviar un modal antiguo.
- Skill `code-review` no instalada en la sesión; se hizo revisión independiente real del diff y reproducciones, sin afirmar ejecución de esa skill.
- Contrato vivo contrastado por lectura: `stripe-checkout-create` v28, `storefront-order-status` v15 y portal v42. Políticas SELECT de waitlist consultadas: no ocultan filas canceladas, compatibles con representación posterior al PATCH. No se modificaron RLS ni esquema; no se declara certificación nueva de aislamiento backend.

## Límites y seguimiento

El contrato actual no acredita que una compra específica haya activado una cobertura concreta. Para recurrencia, `storefront-order-status` también considera `session.status=complete`; eso no basta para afirmar liquidación de métodos diferidos. El frontend muestra solicitud recibida y permite consultar la vigencia actual, sin prometer activación de esa compra. Extender la confirmación backend requiere un corte separado conforme al límite de la SPEC; no se cambió dinero, webhook ni políticas de consumo.

La revisión detectó riesgo preexistente de respuestas tardías en la carga general `loadClasesData` al cambiar sesión. Las operaciones nuevas capturan contexto; el cargador completo queda como siguiente endurecimiento, sin evidencia de fuga RLS. No se mezcló esa refactorización con este corte.

Sin cobros, reservas o clientes reales usados como pruebas. No se desplegó web ni funciones. App instalada/tiendas no verificadas: cambios registrados en `PENDIENTES_PROXIMA_BUILD.md`; requiere build desde atleta, Capacitor y prueba física antes de su release.

## Memoria técnica

- `return_to` es también cancel_url en checkout28: nunca poner ahí un marcador que afirme éxito. Solo una respuesta comprobada puede confirmar dinero.
- No equiparar membresía preexistente con activación de una compra nueva.
- Un modal nuevo invalida respuestas anteriores; verificar contexto antes de enviar y al resolver.
- Una escritura comprobada y un fallo de render son resultados distintos: conservar la confirmación de la escritura.

## Autorización de publicación

Roy autorizó explícitamente push y publicación web («sí») después de revisar el corte y sus173 pruebas. Se integra únicamente este cambio; la app nativa conserva su gate de build y dispositivo físico. El comprobante final de despliegue se guarda en `.context/auditoria-recorrido-cliente/PUBLICACION.md` del workspace padre.
