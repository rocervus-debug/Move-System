# VELUM — Pendientes para la próxima build de la app

## Candidata México · 4 diciembre 2026 · 1.0.9 / 16

- Fuente vigente d54d92a más el header de confirmación segura. `build.js` y `cap copy` ejecutados; copias nativas iguales a www. No se editó www a mano.
- APK/AAB Android release firmados y archive iOS Apple Development generados en `.context/cierre-mexico/` de moroni. Hashes en build-manifest.json. Proyectos preparados en la rama aislada release/cierre-mexico-20261204.
- Instalada y lanzada en iPhone16ProMax. Roy confirmó login PULSE/4, Clases, QR y segundo plano: «Todo bien». Paquete final reinstalado con header de confirmación; retorno real de Stripe pendiente de publicación y prueba.
- Antes de tiendas: confirmar numeración disponible, reserva/cancelación y push físicos, Android real, firma de distribución iOS y autorización. No se publicó la candidata. Ver specs/2026-12-04_cierre-mexico.md.

## Corte 2 diciembre 2026 · Recorrido del cliente

- Fuente `atleta.html`: cupos coherentes entre agenda y detalle; ocupación desconocida visible; salida de lista de espera comprobada y protegida contra respuestas tardías.
- Retorno de checkout: la URL no confirma pago ni activa membresía; consulta explícita de compra y reintento sin generar otro cobro.
- Antes de release: regenerar con `node velum-app/scripts/build.js`, copiar con Capacitor, versionar y probar login → compra/cancelación → consulta → espera en dispositivo físico. No editar `www` a mano.
- Estado: preparación de código web; NO se ha publicado una nueva app nativa ni verificado la versión actual de tiendas en este corte. Los estados de julio inferiores son históricos.


> **Estado (2026-07-17) — PUSH: el token NO se guardaba (RLS) → build 12 / vc10:**
> - Síntoma: build 11 pedía activar notificaciones cada vez y el panel decía "enviado a 0 clientes".
> - **Causa raíz:** `registerPush` guardaba el token con **PATCH directo usando la anon key**, pero el
>   RLS de `clientes` solo permite UPDATE autenticado (admin o atleta-own). Con anon → bloqueado en
>   silencio → token nunca se guardaba. El banner nunca se apagaba porque solo se apaga si el guardado
>   tiene éxito.
> - **Fix:** nueva edge function **`velum-push-register`** (service role, gateada por el `portal_token`
>   secreto) desplegada + verificada (404 con token falso). `bridge.js` `registerPush` ahora hace POST
>   a esa función y **devuelve {granted,token,saved}**. `atleta.html`: el banner se apaga solo si
>   `saved` (o si el user negó el permiso); si quedó granted-sin-guardar, reintenta al próximo arranque.
> - **Versiones: iOS build 12 / Android vc10 (1.0.6).** Android AAB firmado listo (7.0M, vc10).
>   **FALTA (Roy): re-Archivar build 12 en Xcode + subir vc10 a Play.** Tras instalar → entrar → el
>   token SÍ se guarda y el botón Notificar del panel ya llega.
>
> **(previo) Estado (2026-07-17) — PUSH: faltaba la CAPABILITY iOS → build 11 + botón en panel:**
> - **Causa de que no llegara token iOS:** faltaba la capability **Push Notifications** (entitlement
>   `aps-environment`). Se creó `ios/App/App/App.entitlements` (aps-environment=development) y se
>   agregó `CODE_SIGN_ENTITLEMENTS` al target por xcodeproj. **iOS bumpeado a build 11.**
>   **FALTA (Roy): re-Archivar build 11 en Xcode → Upload.** Al archivar, la firma automática debe
>   habilitar Push en el App ID (si Xcode marca error en Signing & Capabilities, "Try Again").
>   Tras instalar build 11 y entrar a la app → el token FCM sí se guarda en clientes.push_token.
> - **Panel: botón "Notificar" (toolbar de Clientes)** → modal título/mensaje → llama a
>   `velum-push-send` con el JWT del panel (aislado por gym, cuenta destinatarios con dry_run).
>   Verificado: panel arranca sin errores, funciones definidas. Para probar de verdad: build 11
>   instalado + login en la app (token) + clic en Notificar desde el panel.
> - Android: el token se guarda solo cuando esté instalado el vc9 (no necesita entitlement).
>
> **(previo) Estado (2026-07-17) — BUILD 1.0.6 vc9/build10 CON PUSH NATIVO (FCM):**
> - Se integró push nativo real (no solo el fix del crash): plugin `@capacitor-firebase/messaging`
>   (quitado `@capacitor/push-notifications`), `bridge.js` usa `FirebaseMessaging.getToken()` (token
>   FCM en iOS+Android) con `PUSH_ENABLED=true`. `AppDelegate.swift` con `FirebaseApp.configure()`.
>   Firebase proyecto **velum-26952**: `google-services.json` en android/app + `GoogleService-Info.plist`
>   en ios/App/App (ambos gitignored).
> - **Android: ✅ AAB vc9 firmado y COMPILA con Firebase** → app-release.aab (7.0M, SHA1 27:D3:96…E9:51).
> - **iOS: ⚠️ FALTA 1 PASO MANUAL EN XCODE:** agregar `GoogleService-Info.plist` al target "App"
>   (arrastrarlo al navegador de Xcode, marcar target App). Sin eso iOS crashea al abrir. Luego Archive build 10.
>   OJO: abrir **App.xcworkspace** (hay pods ahora), no el .xcodeproj. `AppDelegate.swift` está en ios/
>   (gitignored) — si se regenera el proyecto nativo, re-aplicar `FirebaseApp.configure()`.
> - **Backend: `velum-push-send`** (edge function FCM HTTP v1) escrita, SIN desplegar. Necesita el
>   secret **`FIREBASE_SERVICE_ACCOUNT`** (service account JSON de Firebase, lo pone Roy) + OK de deploy.
> - **Pendiente tras subir:** deploy de velum-push-send + disparadores (recordatorio de clase, vencimiento).
>   Eso es backend puro → NO requiere otra build de la app.
>
> **(previo) Estado (2026-07-15) — BUILD 1.0.6 vc9/build10 (FIX CRÍTICO DE CRASH DE PUSH):**
> - Al auditar la app antes de avisar a los 13 testers se detectó que el **crash de push regresó**:
>   `PUSH_ENABLED=false` se había perdido de `native/bridge.js` y `registerPush` (que llama a
>   `PushNotifications.register()`) se ejecuta auto al login → crash nativo sin `google-services.json`.
> - **Arreglado:** re-envuelto en `if(PUSH_ENABLED && PushNotifications)` con `PUSH_ENABLED=false`.
>   www regenerado + `cap copy` (verificado en www/android/ios). node --check OK.
> - **Versiones: Android versionCode 9 · iOS build 10 (ambos 1.0.6).** ⚠️ El **vc8/build9 NO se debe
>   liberar** (tiene el crash) — usar vc9/build10.
> - **Android: ✅ AAB firmado** (vc9, 7.0M, SHA1 27:D3:96:5F…E9:51) en
>   `velum-app/android/app/build/outputs/bundle/release/app-release.aab`. Falta subir a Alpha.
> - **iOS: ⏳ LISTO PARA ARCHIVAR** (build 10). Xcode reabierto. Archive → Upload.
> - Para reactivar push algún día: `google-services.json` + `PUSH_ENABLED=true`.
>
> **(previo) Estado (2026-07-15) — BUILD 1.0.6 ARMADO (fix de contraste Marfil):**
> - www regenerado con el fix de contraste + `cap copy` a iOS/Android (verificado: el override
>   "Marfil · overrides puntuales" está en `ios/.../public/index.html` y `android/.../assets/public/index.html`).
> - Versiones: **iOS build 9 / 1.0.6 · Android versionCode 8 / 1.0.6.**
> - **Android: ✅ AAB FIRMADO** (`bundleRelease`) → `velum-app/android/app/build/outputs/bundle/release/app-release.aab`
>   (1.0.6, vc8, 7.0M, firmado con clave de subida activa SHA1 27:D3:96:5F…E9:51). **Falta (Roy):** subir a Play → Alpha.
> - **iOS: ⏳ LISTO PARA ARCHIVAR.** pbxproj bumpeado a 1.0.6/build 9 + www nuevo copiado. **Falta (Roy):**
>   en Xcode, si estaba abierto **recargar el proyecto** (para que muestre 1.0.6/9) → Product → Archive →
>   Distribute App → App Store Connect → Upload → adjuntar build a la ficha y enviar.
> - QA en device del contraste Marfil (studios): ya verificado en preview (Inicio/Progreso/Cuenta/Clases
>   legibles); confirmar StatusBar claro en device real.
>
> **(previo) Estado (2026-07-15) — FIX DE CONTRASTE MARFIL:**
> - El 1.0.5 (ya subido a stores) lleva Marfil pero con **texto ilegible** en varias pantallas:
>   texto blanco fijo (`color:#fff`) y tarjetas del Inicio con fondo azul-marino fijo que en
>   claro salían gris sucio. **Arreglado en `atleta.html`** con overrides scopeados a
>   `body[data-skin="marfil"]` (bloque "Marfil · overrides puntuales") + text3/text4 más oscuros.
>   Verificado por computed-style: en marfil los textos → carbón #26201A y las tarjetas → crema;
>   **gym/recovery sin cambio** (aditivo). **www YA regenerado** con el fix.
> - **Falta para que llegue a devices:** bump a **1.0.6** (iOS build 9 / Android vc8), `cap copy`,
>   AAB firmado + subir a Alpha, y Archive/Upload en Xcode. (Bundlear junto a lo que Roy quiera.)
>
> **Estado (2026-07-15) — BUILD 1.0.5 armado (incluye piel Marfil de studios):**
> - www regenerado con **la piel Marfil de studios** (atleta.html → build.js) + todo lo del 1.0.4.
> - Versiones: **iOS build 8 / Android versionCode 7, ambos 1.0.5**. (Se bumpeó desde 1.0.4/vc6
>   para no arriesgar colisión de versionCode.)
> - **Android: AAB firmado listo** → `velum-app/android/app/build/outputs/bundle/release/app-release.aab`
>   (vc7). Falta subirlo a Play Console → Alpha.
> - **iOS: listo para archivar** en Xcode (build 8 / 1.0.5) → Distribute → Upload. Ojo: si Xcode
>   estaba abierto antes del bump, confirmar que muestre 1.0.5/build 8 (recargar el proyecto).
> - QA en device del tema Marfil (studios): StatusBar claro, pantallas Progreso/QR en claro.
>
> **(previo) Estado (2026-07-15) — BUILD DEFINITIVO 1.0.4 armado:**
> - **www regenerado** desde `atleta.html` (build.js) + `cap copy ios/android` hechos. Incluye:
>   botón "Registrar marca" en Progreso, Spots/Lugares de BYCO, multi-coach fase 2.
> - **Versiones bumpeadas a 1.0.4:** iOS `build 7` (MARKETING_VERSION 1.0.4) · Android
>   `versionCode 6 / versionName 1.0.4`. (Los proyectos nativos están gitignored; el bump vive local.)
> - **Android: ✅ AAB FIRMADO GENERADO** (Google ya confirmó el reseteo de clave; keystore.properties
>   apunta a `~/velum-upload-new.jks`, alias VELUM). Archivo:
>   `velum-app/android/app/build/outputs/bundle/release/app-release.aab` (vc6). **Falta: subirlo a
>   Play Console → Prueba cerrada Alpha.**
> - **iOS: ⏳ LISTO PARA ARCHIVAR.** Xcode abierto con el workspace y el www nuevo copiado.
>   **Falta (Roy):** Product → Archive (1.0.4 / build 7) → Distribute App → App Store Connect →
>   Upload; luego adjuntar el build a la ficha 1.0.4 en App Store Connect y enviar a review.
>
> **(Histórico) Estado (2026-07-09):**
> - **iOS 1.0.3 (build 6): ✅ ENVIADO A REVIEW de Apple.** Archivado + subido desde Xcode +
>   ficha 1.0.3 completa en App Store Connect (build adjunto, novedades, cuenta demo PULSE/4/
>   VelumDemo2026, nota anti-IAP guía 3.1.3). Release automático al aprobar. Espera ≤48h.
> - **Android: ⏳ BLOQUEADO por la clave de subida.** Roy no recuerda la contraseña del
>   `velum-release.jks`. Como la app usa **Play App Signing**, se solicitó **cambio de clave de
>   subida** en Play Console (motivo: "olvidé la contraseña"). Se generó un keystore NUEVO
>   `~/velum-upload-new.jks` (alias `velum`, contraseña que Roy SÍ anotó) y se subió su cert
>   `~/velum-upload-cert.pem`. **Google confirma en 1–2 días hábiles por correo.**
>   Al confirmar: actualizar `velum-app/android/keystore.properties` (storeFile=~/velum-upload-new.jks,
>   keyAlias=velum, storePassword/keyPassword = la nueva) → `./gradlew bundleRelease` → subir el
>   `.aab` (versionCode 5) a Prueba cerrada Alpha → reclutar 12 testers (14 días).
> - Versiones: Android `versionCode 5 / 1.0.3` · iOS `build 6 / 1.0.3`.
> - `www` regenerado + `cap copy` hechos (06-jul). PrivacyInfo.xcprivacy creado (agregar al target en Xcode).

---

## 0. BUILD 2026-07-06 — listo para subir a testers

**Incluido en este build (además de todo lo de la §1):**
- **Fix del crash de login en Android** (`PUSH_ENABLED = false` en `bridge.js`) — el v3 que está en Alpha crashea al iniciar sesión; este build lo arregla.
- **Feature nueva "Mis Marcas"** — progresión de fuerza por ejercicio en Progreso (récord histórico + sparkline + Δkg). Deriva de `bitacora_atleta`, sin cambio de esquema. Verificada en preview (poblado + vacío).
- **Limpieza de emojis** — UI 100% sin emojis pictográficos (verificado: `body.innerText` sin un solo emoji). Chat de Aura, racha, check-in, chips de membresía → texto/SVG. Mapa `EMOJIS` muerto eliminado, `data-emoji` quitados.
- **Verificado que el bug PGRST303 de Clases NO se reproduce** — `horarios` responde 200 con cuenta con acento (Juan Pérez); el fix UTF-8 del JWT ya está aplicado. No requirió cambio.

**PARA SUBIR — pasos exactos (los binarios los generas tú por los secretos de firma):**

**Android — generar AAB firmado y subir a Alpha:**
1. Rellena las credenciales de firma (una sola vez):
   ```
   cd velum-app/android
   cp keystore.properties.template keystore.properties
   # edita keystore.properties → storePassword, keyAlias, keyPassword
   # (storeFile ya apunta a ~/velum-release.jks)
   ```
2. Genera el bundle firmado:
   ```
   cd velum-app/android && ./gradlew bundleRelease
   # sale en: app/build/outputs/bundle/release/app-release.aab
   ```
   (o Android Studio → Build → Generate Signed Bundle, eligiendo velum-release.jks)
3. Play Console → Prueba cerrada **Alpha** → Crear versión → sube el `.aab` (versionCode 5) → Revisar → Lanzar. Esto reemplaza la v3 (que crashea).

**iOS — archivar y subir a TestFlight:**
1. `cd velum-app && npm run open:ios` (Xcode).
2. Selecciona "Any iOS Device", Product → Archive (build 6 / 1.0.3).
3. Distribute App → App Store Connect → Upload → TestFlight.
   - **`PrivacyInfo.xcprivacy` YA CREADO** (2026-07-09) en `velum-app/ios/App/App/PrivacyInfo.xcprivacy`.
     **Falta agregarlo al target en Xcode:** File → Add Files to "App"… → selecciónalo → marca el
     target **App** → Add. Sin esto Xcode no lo empaqueta. Reduce riesgo de rechazo por privacy manifest.

**Después:** con v5 en Alpha, reclutar 12+ testers Android → arranca el reloj de 14 días → luego "Solicitar acceso a producción".

---

Este archivo junta todo lo que requiere **rebuild + resubmit** de la app nativa (Capacitor).
Los cambios solo-web del panel (`VELUM_Sistema_Interno.html`) y de edge functions NO necesitan esto:
se despliegan solos y no entran en esta lista.

---

## 1. Cambios de la app ya en código (entran en la próxima build)

| # | Cambio | Archivo(s) | Necesita |
|---|--------|-----------|----------|
| 1 | **Domiciliación visible (solo lectura)** — tarjeta "Mensualidad domiciliada" en Planes con estados activa / cobro pendiente / cancela-al-fin | `atleta.html` → `velum-app/www/index.html` | iOS + Android |
| 2 | **Splash Android 12+ fondo oscuro** — `windowSplashScreenBackground #030A07` (evita flash blanco) | `velum-app/android/.../styles.xml` | Android |
| 3 | **Splash más rápido** — `launchShowDuration 2500→500` | `velum-app/capacitor.config.ts` | iOS + Android |
| 4 | **Fix: meta semanal no se guardaba** — `saveMeta` usaba `SUPABASE_KEY` (indefinido) → `ANON_KEY` | `atleta.html` | iOS + Android |
| 5 | **Fix: pull-to-refresh / refresh al volver del background rotos** — faltaba definir `loadPortalData()` | `atleta.html` | iOS + Android |
| 6 | **Fix: mensaje "¡Todo listo!" tras pago no aparecía** — `updateQRStatus()` indefinido → `renderQR()` | `atleta.html` | iOS + Android |
| 7 | **Perf: arranque/refresh más rápido** — `loadPortalData`/`tryToken` paralelizan auth+paquetes; `loadClasesData` paraleliza 4 fetches | `atleta.html` | iOS + Android |
| 8 | **Fix: refresh al recuperar conexión** — el banner offline llamaba `loadPortalData()` sin token (no-op) | `atleta.html` | iOS + Android |
| 9 | **Mobile: doble inset del notch** — `.topbar` duplicaba `env(safe-area-inset-top)` → gap vacío bajo el notch | `atleta.html` | iOS |
| 10 | **Mobile: zoom de iOS al enfocar** — inputs de bitácora/medidas 14→16px | `atleta.html` | iOS |
| 11 | **UX: touch targets + toast + borrado de bitácora** — `.bit-del`/`.chat-send-btn` más grandes; toast no corta texto; `deleteBitacoraEntry` con confirm+chequeo; chats con guard anti doble-envío; bitácora con estado de carga/error | `atleta.html` | iOS + Android |

> El backend de la domiciliación (`velum-atleta-portal` v30) **ya está desplegado** — solo falta la parte visual de la app.

---

## 2. Por confirmar / pendiente de definir (puede sumar a la build)

**De la auditoría iOS (2026-07-02):**

- [ ] **PrivacyInfo.xcprivacy** — crear el privacy manifest a nivel app (`velum-app/ios/App/App/PrivacyInfo.xcprivacy`). Requisito de Apple desde 2024; Capacitor 6 trae manifests en sus pods pero el de la app reduce riesgo de rechazo. ~15 min. **Hacer antes del próximo submit iOS.**
- [ ] **Sincronizar versión iOS** — 1.0.1(5) → 1.0.2 para paridad con Android (ya contemplado en checklist §3).
- [ ] **PUSH_ENABLED sigue en false** — para encender push se necesita: Firebase/`google-services.json` (Android) + APNs AuthKey .p8 (iOS). Sprint aparte; mientras, la app no crashea (fix v4).
- [ ] **QR lib desde CDN** (`qrcodejs` de cdnjs, sin SRI) — empaquetarla local en el build: quita dependencia de red para el QR de check-in (beneficio offline real) y elimina el riesgo de CDN. ~30 min en `build.js`.
- [ ] **`/cookie-banner.js` 404 dentro de la app** — el tag apunta a raíz del servidor; en la app nativa no existe. Strip del tag en `build.js`. ~10 min.
- [ ] **Barrido XSS con `esc()`** — auditar los `innerHTML` de `atleta.html` que interpolan datos del backend sin escapar (ej. nombre del gym). Riesgo bajo (datos del propio gym) pero es higiene. CENTINELA+ESCUDO.
- [ ] **(v1.1, no urgente)** subir deployment target iOS 13 → 14; hash-at-rest del `portal_password` (hoy texto plano en `gym_config`, es código compartido por gym, no credencial individual); pre-commit hook que regenere `www` si cambió `atleta.html`.

**Verificado que NO son problema (contra reporte del agente):**
- El AppIcon usa el formato single-size moderno de Xcode 14+ (universal 1024×1024) — **válido para App Store**, no es bloqueador.
- El `ANON_KEY` en el HTML es público **por diseño** (arquitectura estándar de Supabase); la seguridad vive en RLS (ya endurecida). No hay que "rotarla". Acción real: audit periódico de ESCUDO sobre lo accesible con rol `anon`.
- `www/` está sincronizado con `atleta.html` (build del 29-jun posterior a la última edición).

---

## 3. Checklist al momento de compilar (cuando se decida)

1. `cd velum-app && node scripts/build.js` (regenera `www` desde `atleta.html`).
2. `npx cap copy ios && npx cap copy android` (propaga `www`).
3. **iOS:** subir versión (`MARKETING_VERSION`) en Xcode antes de archivar — la 1.0.1 ya está cerrada, la próxima sería 1.0.2 o 1.1.0.
4. **Android:** "Generate Signed App Bundle" (release, NO debug). `versionCode` debe subir de 1.
5. Probar en TestFlight / Internal testing antes de promover.
6. Verificar específicamente: la tarjeta de domiciliación aparece para un atleta con `member_subscriptions` activa.

---

## 4. Notas

- Android sigue bloqueado en la verificación de dispositivo de Google Play (requiere un teléfono Android físico que el usuario debe conseguir prestado) + el requisito de 12 testers / 14 días de prueba cerrada para cuentas personales.
- iOS está al día (1.0.1 en App Store).

## BUILD SIGUIENTE (post-v5) — feedback de Krajo 2026-07-10
- **App: botón "Registrar marca" en Progreso** (`atleta.html:2802`) — abre `openBitacoraSheet()`
  (default fuerza: ejercicio/series/reps/peso) que alimenta "Mis Marcas". Antes solo existía el
  botón de medición corporal; el registro de PR/score vivía escondido en otra pestaña. iOS+Android.
  (Los bugs de panel de Krajo — pase-de-día y teléfono con prefijo — NO requieren build: ya en git.)
- **App: gate de membresía al reservar** (auditoría 2026-07-14, `crearReserva` en atleta.html) —
  un atleta vencido podía reservar clases sin límite (el banner avisaba pero no bloqueaba).
  Guard 0 agregado: vencido → toast "Renueva para reservar". Ya vive en atleta.html (la web
  lo tiene desde el push); la app nativa lo toma en esta build vía build.js. iOS+Android.
- **Smart App Banner iOS** (`apple-itunes-app` id6780286384 en el head) — solo afecta Safari
  web; Capacitor lo ignora. Ya en atleta.html; entra solo con el build.
- **Equipo multi-coach en Clases** (fase 2 multi-coach, 2026-07-14) — la lista de clases y el
  sheet de detalle muestran el equipo completo ("Ana & Luis" / "Ana, Luis +1") leyendo
  horarios.coaches_extra. Ya en atleta.html (web desplegada); la app lo toma con build.js.
  Caso real: BYCO (indoor cycling, studios) quiere ver su "DUO RIDE" con ambos coaches.
- **Selector de Lugar al reservar (studios)** (spec BYCO, 2026-07-14) — al reservar en vertical
  studios la atleta elige su lugar/bici en un grid (ocupados y bloqueados tachados), puede
  cambiarlo hasta 1h antes desde el detalle, y su tarjeta muestra "LUGAR N". Colisiones
  protegidas por índice único (toast "ese lugar ya se ocupó"). Ya en atleta.html (web
  desplegada); la app nativa lo toma con build.js. iOS+Android.

## Reservas por día configurables por paquete (18-ago-2026)

`atleta.html` — Guard 2 (5→7 reservas activas) y Guard 3 (el límite diario ahora
lo dicta `packages.max_reservas_dia`, que llega en `cliente.maxReservasDia`).

El backend YA está desplegado (`velum-atleta-portal` v40) y el panel ya deja
configurarlo, pero **los atletas no lo verán hasta que salga build nueva de iOS
y Android**: hoy sus apps siguen con el 1-por-día en duro. Ares Gym ya está configurado esperando esa build: PLUS y GENERAL en 2 al día,
y Estudiante y Sec. Salud / VISITA GYM / ARES en 0 (no reservan clases).

### Estado del build (18-ago-2026)

- `node scripts/build.js` corrido → `www/index.html` regenerado desde `atleta.html`
- `npx cap copy` hecho → assets copiados a iOS y Android
- Versión subida: **Android versionCode 11 / 1.0.7** · **iOS build 13 / 1.0.7**
  (los proyectos nativos están en .gitignore: ese bump vive solo en la Mac de Roy)

Entran en esta build las tres cosas acumuladas: piel Marfil de studios, lugares
(bicis) de BYCO y reservas por día por paquete.

Falta: abrir Xcode y archivar, y generar el AAB firmado de Android.

### Fix P0: la app mostraba toda clase como vacía (18-ago-2026)

Tras el blindaje de RLS, `reservas_select` solo dejaba al atleta ver SUS filas →
el conteo de cupos salía 0 y toda clase parecía disponible aunque estuviera llena.
Además "Quién viene" mostraba **iniciales inventadas** (`fakeNames` en duro).

Arreglado con las funciones `reservas_ocupacion` / `waitlist_ocupacion`
(security definer, filtran por `auth_gym_id()`, nunca devuelven `portal_token`).
`atleta.html` ahora las consume y pinta nombre + inicial reales.

Entra en la misma build 1.0.7 (www regenerado y `cap copy` corrido de nuevo).

### La app ya respeta los overrides por fecha (18-ago-2026)

`atleta.html` tiraba toda fila con fecha (`filter(h => !h.fecha)`), así que los
cambios hechos desde el calendario del panel —clase extra, cambio de coach/hora
por un día, y sobre todo **CERRADO**— nunca llegaban al atleta.

Ahora `_clasesEfectivas(dia, fecha)` aplica la MISMA regla del panel: la
plantilla del día, menos los huecos que un override pisa, más los overrides de
esa fecha; CERRADO desaparece la clase. Las búsquedas por id usan `_claseById`,
que mira plantilla y overrides.

Entra en la build 1.0.7.

## BUILD 1.0.7 — CERRADA EN AMBAS TIENDAS (27-ago-2026)

**Definitivos: Android vc12 (Alpha, en revisión de Google) · iOS 1.0.7/build 14
ENVIADA A REVISIÓN DE APP STORE (27-ago, ~48h, lanzamiento automático).**
Producción de Android sigue tras la regla de Google: 12 testers activos ×
14 días en prueba cerrada antes de poder solicitarla.** Los vc11/b13 quedaron supersedidos sin llegar a testers: traían
el bug del Marfil pegado. Los definitivos llevan además la arquitectura de
flags (verticales = presets + switches, velum_flags como fuente única).

Al quedar "Ready to Test" en TestFlight: asignar build 14 al grupo y probar el
cruce BYCO → logout → MOVE (debe verse oscuro, no Marfil).

### (histórico de la primera subida del día)

- **Android vc11**: AAB firmado (huella verificada contra velum-upload-new.jks,
  alias `velum`), subido a Prueba cerrada Alpha, en comprobaciones automáticas.
  `keystore.properties` ya existe en android/ (fuera de git) — el bloqueo murió.
- **iOS build 13**: archivado por terminal (xcodebuild + firma automática) y
  subido a App Store Connect. Procesa ~10-30 min y aparece en TestFlight.
- Contenido: reservas por día por paquete, cupos/nombres reales, overrides
  respetados, piel Marfil, lugares BYCO, bitácora/Mis Marcas verificada E2E.

### Para la PRÓXIMA build (aviso de Apple)
- Subir IPHONEOS_DEPLOYMENT_TARGET de 13.0 → 15.0 (obligatorio primavera 2027;
  iOS 15 cubre los mismos equipos, pérdida de usuarios ~nula). Cambiar también
  el platform del Podfile y correr pod install.

### Target API 36 CUMPLIDO (28-ago, deadline de Google era el 31)

- `variables.gradle`: compile/target 35 → **36** · Capacitor 6.2.1 · versionCode **13**
- Edge-to-edge obligatorio de target 36 resuelto en `MainActivity.java`: el
  content root absorbe los insets como padding, franja superior pintada de
  #04120f y con iconos claros. **Verificado en emulador Android 17 (API 37)**
  con capturas: layout correcto, barra legible.
- El proyecto `android/` vive fuera de git: copia de referencia del fix en
  `velum-app/native/MainActivity-android-target36.java.ref`.
- AAB firmado listo: `~/Desktop/VELUM-1.0.7-vc13-api36.aab` (misma huella).
  Subirlo a Alpha cuando la vc12 salga de revisión (o reemplazándola). Con esto
  el deadline queda desactivado: cualquier subida futura ya apunta a 36.
- Matiz conocido: en piel Marfil (studios) sobre Android 15+, la franja de la
  barra queda oscura sobre página clara — legible y deliberado por ahora; el
  arreglo fino llega con la migración a Capacitor 8 (insets vía CSS).

### Aviso de cancelación tardía (2-oct)

- `atleta.html`: al cancelar con menos de `flags.cancelacion_horas` (default 2 h)
  la app avisa "cuenta como falta y se descuenta de tu paquete" antes de mandar
  nada. La consulta de reservas ahora trae `clase_hora` (sin ella no hay aviso).
- La REGLA ya vive en la base (trigger), así que la app instalada ya cobra la
  cancelación tardía; lo que falta en la nativa es solo el aviso previo.
