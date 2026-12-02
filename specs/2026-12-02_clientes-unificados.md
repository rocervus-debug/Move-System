# Clientes unificados

Consolidar Clientes y CRM en una entrada para encontrar personas y resolver cobros, reservas y seguimiento. Especificación y vista previa aprobadas por Roy el 2 de diciembre de 2026. Integración autorizada.

## Criterios de aceptación

1. Una entrada Clientes. Filtros Todos, Activos, Por vencer, Vencidos, Sin plan y Prospectos. Búsqueda por nombre, número y teléfono.
2. Activos se calcula con acceso vigente o clases utilizables. Por vencer es un subconjunto con cobertura terminando dentro de siete días, usando fecha de México y datos existentes de paquetes. Vencidos requiere cobertura anterior vencida sin otra vigente. Sin plan incluye nuevos clientes y paquetes agotados sin cobertura. Si falla la consulta se muestra estado por confirmar.
3. Prospectos conserva fuente, contacto, estado comercial, notas, historial y acciones actuales. Ganado no equivale a membresía activa. Los registros cerrados permanecen consultables.
4. Ficha de cliente reúne acciones existentes de cobrar, renovar, reservar, reagendar y consultar asistencia. Respeta permisos de cada rol.
5. Identificación por ID y sede. Homónimos se distinguen por número. Vínculos ambiguos entre prospecto y cliente requieren revisión explícita.
6. Se retira la pestaña En riesgo. Enlaces antiguos al CRM llevan a Prospectos. Conteos y filtros se calculan sobre el directorio completo.
7. Preview y pruebas a 390/1440 px, teclado, acentos, día 31, errores de carga y cambio de sede. Gates de revisión de código y ESCUDO antes de publicar.

## Alcance y ejecución

Panel VELUM_Sistema_Interno.html, core-busqueda.js, core-ficha.js y estilos compartidos. Reutilizar tablas clientes, leads y pagos y consulta de estado de paquetes. La entrega integra navegación y presentación conservando los registros existentes. Automatizaciones de seguimiento y conciliación histórica requieren especificaciones posteriores.

FORJA integra navegación y fichas. CENTINELA valida flujos. ESCUDO verifica permisos y aislamiento. Publicación con autorización de Roy.

## Decisiones propuestas para revisión

Ventana Por vencer de siete días. Todos muestra clientes, mientras Prospectos mantiene su lista comercial. No inferir identidad por coincidencia de nombre. La vista previa usa fichas ficticias y simula acciones con avisos.
