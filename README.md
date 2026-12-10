# FoodSave · Accesos, operaciones, logística, finanzas y negocios

Incremento ejecutable de autenticación, autorización y trazabilidad para **FoodSave**. El usuario confirmó que esta entrega corresponde a FoodSave, aunque el enunciado original mencionaba una plataforma inmobiliaria. La referencia visual es [el prototipo de Figma](https://www.figma.com/design/qVQHZLksgSjCqXir63rG9z/Untitled?node-id=4-25).

## Recordatorios locales

FoodSave incorpora un centro de avisos con vencimientos, stock bajo, tareas personales, estados y preferencias. Incluye avisos del navegador mientras la app está abierta, exportación al calendario y borradores de correo/WhatsApp con envío manual. Consulta [alcance y prueba](docs/reminders/INCREMENTO.md).

## Incremento actual: Gestión de funcionalidades y despliegue

FoodSave incorpora configuración externa validada, contenedor Node.js 24, SQLite en volumen persistente, sondas de disponibilidad, logs JSON con ID de solicitud y una pantalla de estado exclusiva de administración. El procedimiento y los resultados del entorno están en [docs/deployment/ENTREGA.md](docs/deployment/ENTREGA.md). Verificación: **101 pruebas de API**, navegador, responsive en ocho tamaños/trece módulos y prueba real del contenedor.

## Incremento anterior: Gestión de Negocios

Implementa **Negocios e impacto ODS** y **Software y licencias**, cubriendo tanto la descripción/rúbrica como la demostración del mandato del 26 de noviembre de 2026. Incluye proyectos, indicadores con mediciones y evidencia, capacidad/vigencias, asignaciones a usuarios/equipos/áreas, renovación, historial y tres reportes CSV.

Documentación de entrega, historias, arquitectura, guía para clase, video pausado y capturas: [docs/business/ENTREGA.md](docs/business/ENTREGA.md). Verificación actual: **90 pruebas de API aprobadas**, flujo de navegador y responsive en ocho tamaños/doce módulos. Los perfiles administrador/editor/supervisor reciben los nuevos permisos mediante migración; deben volver a iniciar sesión una vez. El lector conserva su acceso anterior.

## Ejecutar

Requisito: **Node.js 24 o posterior**, con `node:sqlite`. El servidor y las pruebas HTTP usan exclusivamente módulos nativos de Node; no necesitan instalar paquetes ni un servicio de base de datos.

```sh
git clone https://github.com/Marlon-Vipe/foodsave.git
cd foodsave
npm run demo
npm start
```

Abre **http://localhost:3000**. `npm run demo` crea cuatro cuentas y cinco alimentos de ejemplo. Imprime contraseñas aleatorias y las guarda en `.demo-credentials.json`, un archivo local excluido de Git. En ejecuciones posteriores conserva las cuentas existentes. Esta información es exclusivamente para la demostración local.

Para crear un administrador sin los datos de ejemplo, define `ADMIN_EMAIL` y `ADMIN_PASSWORD` (12–128 caracteres) en el entorno y ejecuta `npm run seed`. El registro público siempre crea lectores; nunca acepta el rol enviado por el navegador.

SQLite se crea automáticamente en `app.sqlite`; los datos persisten al reiniciar. `DATABASE_PATH`, `PORT` y `APP_ORIGIN` permiten configurar otro archivo, puerto y origen. El origen debe coincidir exactamente con la URL usada en el navegador. En desarrollo el proceso escucha en `127.0.0.1`; en producción usa `0.0.0.0` y requiere un origen HTTPS externo. El despliegue de referencia usa Railway y un volumen persistente, descritos en docs/deployment/DESPLIEGUE.md. Las cookies usan `Secure` cuando `APP_ORIGIN` empieza con `https://`.

## Perfiles iniciales

| Funcionalidad                                 | Administrador | Editor | Supervisor | Lector |
| --------------------------------------------- | ------------- | ------ | ---------- | ------ |
| Consultar inventario, búsqueda y filtros      | Sí            | Sí     | Sí         | Sí     |
| Registrar alimentos y marcar consumo/descarte | Sí            | Sí     | No         | No     |
| Consultar estadísticas e historial            | Sí            | No     | Sí         | No     |
| Listar usuarios                               | Sí            | No     | No         | No     |
| Asignar roles, activar/desactivar usuarios    | Sí            | No     | No         | No     |
| Editar permisos por perfil                    | Sí            | No     | No         | No     |
| Consultar bitácora                            | Sí            | No     | No         | No     |

El administrador puede modificar permisos de los otros perfiles. `users.manage` y `roles.manage` se reservan al administrador. Su rol conserva todos los permisos y no puede quitarse a sí mismo el acceso administrativo. Cambiar un rol o un estado revoca las sesiones del usuario; modificar permisos revoca todas las sesiones del perfil.

Esta versión modela **un único inventario compartido**. Los roles gobiernan el acceso a ese espacio común. La separación por hogares u organizaciones no forma parte de esta épica.

## Historias y aceptación

Los identificadores siguientes se asignaron a partir de la épica recibida; no se proporcionaron identificadores oficiales.

| Historia               | Criterios implementados                                                                                                                                      | Evidencia de prueba                                       |
| ---------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------- |
| HU-01 Registro         | Nombre, correo válido y contraseña de 12–128 caracteres; correo único normalizado; rol lector; contraseña almacenada con scrypt y salt individual            | Casos HU-01 y registro en navegador                       |
| HU-02 Inicio de sesión | Credenciales verificadas, rechazo genérico de credenciales inválidas y usuarios inactivos, sesión de 8 horas, límite de intentos                             | Casos HU-02, sesión expirada y cookies                    |
| HU-03 Cierre de sesión | Eliminación de la sesión del servidor y cookie expirada; reutilizar la cookie devuelve 401                                                                   | Caso HU-03 y navegador                                    |
| HU-04 Administración   | Lista y búsqueda, asignación de cuatro roles, activación/desactivación, revocación de sesiones, protección de acceso administrativo                          | Casos HU-04 y cambio de rol desde interfaz                |
| HU-05 Permisos         | Matriz editable por rol, validación de códigos, protección del rol administrador, aplicación inmediata mediante revocación                                   | Casos HU-05 y edición desde interfaz                      |
| HU-06 Autorización     | Menús y acciones según permisos; el servidor valida cada ruta; anónimos reciben 401 y usuarios sin permiso 403                                               | Matriz de API, inventario y comprobación 403 en navegador |
| HU-07 Trazabilidad     | Registro de actor, acción, objetivo, IP y fecha para registro, sesiones, cambios de acceso, accesos denegados y operaciones de alimentos; consulta protegida | Caso HU-07 y pantalla Actividades                         |

## Pruebas y evidencia

```sh
npm test
```

Resultado actual: **101 pruebas HTTP aprobadas**. Consulta [la verificación del despliegue](docs/deployment/VERIFICACION.md). El incremento de [Gestión de Negocios](docs/business/VERIFICACION.md) conserva su evidencia histórica. Los resultados anteriores se conservan como historial en [la verificación operativa](docs/operations/VERIFICACION.md), [la verificación inicial](docs/VERIFICACION.md) y test-results.txt.

Para reproducir las verificaciones de navegador, con la aplicación de demostración ejecutándose y cuentas recién creadas:

```sh
npm ci
npx playwright install chromium
npm run test:browser
```

Playwright se usa únicamente como herramienta de desarrollo. El script comprueba registro, inicio/cierre de sesión, asignación de roles, edición de permisos, creación y consumo de alimentos, reportes, controles restringidos al lector y el rechazo 403 por API. Genera capturas y un video en `docs/evidence`. La comprobación de desbordamiento del login usa anchos de 390, 768 y 1440 px. Consulta el [informe del navegador](docs/evidence/browser-results.json).

El inicio de sesión admite ocho intentos fallidos por IP y correo en 15 minutos. Los accesos correctos no consumen ese presupuesto ni borran los fallos anteriores. El registro conserva un límite independiente de ocho solicitudes por IP y correo en 15 minutos, para controlar la creación masiva de cuentas. Las demostraciones pueden iniciar y cerrar sesión repetidamente sin agotar el límite de fallos.

- [Login móvil](docs/evidence/01-login-mobile.png)
- [Administración de usuarios](docs/evidence/02-users-admin.png)
- [Roles y permisos](docs/evidence/03-roles-permissions.png)
- [Actividades](docs/evidence/04-audit.png)
- [Inventario del administrador](docs/evidence/05-inventory-admin.png)
- [Inventario restringido del lector](docs/evidence/06-reader-restricted.png)
- [Registro](docs/evidence/07-register.png)
- [Reportes del supervisor](docs/evidence/08-reports-supervisor.png)
- [Video de demostración](docs/evidence/demo-foodsave.mp4)

El flujo completo para la exposición está en [docs/DEMO.md](docs/DEMO.md).

## Diseño y alcance

El login adapta el frame `4:25` de Figma a HTML/CSS con campos reales, conserva sus colores, composición móvil e iconos originales descargados localmente. El inventario toma como referencia el frame `4:267`. Las pantallas de administración se diseñaron para este incremento, ya que no aparecen en el prototipo. No se modificó el archivo de Figma.

Los alimentos, filtros, consumo/descarte e indicadores usan SQLite; no dependen de valores simulados en el navegador. Las estadísticas cuentan registros de alimentos, no suman sus cantidades. La consulta de actividades muestra los últimos 200 eventos; el historial de la pantalla muestra los últimos 100 procesados. Los reportes descargables e imprimibles incluyen todos los alimentos y el historial completo.

La entrega incluye instrucciones reproducibles y un entorno local; no representa un despliegue público. Recuperación por correo, verificación de correo, MFA, notificaciones externas, separación por organizaciones y el resto del producto completo quedan fuera del incremento. El enlace de ayuda de contraseña informa que se debe contactar al administrador; no envía correos.

## Estructura y controles

- `server.mjs`: HTTP, autenticación, CSRF, RBAC, API y archivos públicos con lista permitida.
- `store.mjs`: esquema SQLite, roles, scrypt y selección segura de campos.
- `public/`: interfaz adaptable sin framework, recursos originales de Figma.
- `seed.mjs` / `demo.mjs`: administrador inicial y datos locales de demostración.
- `test/access.test.mjs`: pruebas de integración HTTP con bases independientes en memoria.
- `scripts/browser-check.cjs`: demostración automatizada y evidencias.
- `.github/workflows/ci.yml`: pruebas HTTP y de navegador para push y pull request.

Las consultas usan parámetros SQL. Las sesiones tienen tokens aleatorios de 256 bits almacenados como SHA-256 en el servidor. Las cookies usan `HttpOnly` y `SameSite=Strict`; las mutaciones requieren origen autorizado, JSON y token CSRF (excepto registro/login, que validan el origen). Hay límite de tamaño de solicitud, límite de intentos persistido en SQLite, CSP y escape de los valores mostrados en HTML. Las contraseñas y tokens no aparecen en respuestas ni en la bitácora.

La bitácora no tiene API de edición/borrado; un operador con acceso directo al archivo SQLite puede modificarlo. Para producción se requieren HTTPS, control del acceso al archivo de datos, copias de seguridad y una política de conservación de actividades. La validación local y el resultado de CI deben distinguirse: consulta el estado real de Actions para confirmar su ejecución remota.

## Generar y descargar un reporte

En **Reportes**, los perfiles con `reports.read` (administrador y supervisor de forma predeterminada) tienen dos opciones:

- **Descargar reporte CSV:** archivo UTF-8 compatible con Excel, con fecha de emisión, responsable, resumen de registros, porcentaje de aprovechamiento y detalle completo de alimentos: ID, nombre, categoría, cantidad, vencimiento y estado.
- **Generar reporte / guardar PDF:** abre una versión imprimible en otra pestaña. El botón Imprimir / guardar como PDF abre el diálogo del navegador; selecciona Guardar como PDF para obtener el archivo.

Cada generación registra `report.generated` en Actividades. Ambas rutas validan la sesión y el permiso en el servidor: `GET /api/reports/export.csv` y `GET /api/reports/print`. El reporte refleja todos los datos existentes al momento de generarlo. Sus indicadores cuentan registros; las cantidades aparecen por separado en el detalle.

Se neutralizan fórmulas en campos CSV y se escapa el HTML del reporte. La descarga y la impresión se verifican con datos aislados mediante `npm run test:reports` (requiere Playwright y Chromium como la prueba general del navegador). [Captura de impresión](docs/evidence/09-report-print.png).

## Nuevo incremento · Gestión Operativa

La épica del 5 de noviembre de 2026 incorpora **Operaciones**: consumo y descarte de alimentos, estados Pendiente → En proceso → Cerrada y cancelación justificada, responsables habilitados, historial antes/después y cierre atómico con inventario.

El editor crea, edita, inicia y cancela; el supervisor consulta, cierra y reporta; el administrador dispone de todo el flujo. El lector no tiene acceso operativo. Los permisos se pueden ajustar en la matriz de roles. Las operaciones cerradas o canceladas son definitivas y los cierres simultáneos no descuentan dos veces.

Los filtros de estado, rango de fecha prevista y responsable se aplican también a los reportes CSV e imprimibles. El historial de cada operación conserva todos sus cambios. El consumo vencido, cantidades excesivas y responsables inactivos se rechazan en el servidor.

- [Épica, historias GO-01 a GO-08, criterios y API](docs/operations/EPICA-GESTION-OPERATIVA.md).
- [Guion de demostración](docs/operations/DEMO.md).
- [Validación del incremento](docs/operations/VERIFICACION.md).
- [Video de operaciones](docs/operations/evidence/demo-operaciones-pausado.mp4).
- [Capturas y resultado del navegador](docs/operations/evidence/).

Ejecuta `npm run demo:operations` después de preparar las cuentas con `npm run demo` para añadir ejemplos operativos cuando no existen operaciones. Para probar solo el flujo nuevo en navegador usa `npm run test:operations:browser` con Playwright/Chromium instalados; utiliza una base aislada y no requiere que inicies el servidor.

La migración es automática e idempotente. Conserva usuarios, alimentos y permisos previos, añade permisos operativos una sola vez y revoca las sesiones de los roles actualizados para requerir un nuevo login. El cierre parcial reduce `foods.quantity`; cuando llega a cero el alimento se clasifica consumido/descartado. Las unidades procesadas constan en la operación.

Las operaciones abiertas no reservan existencias: se valida de nuevo al cerrar. La fecha de los filtros es la **fecha prevista**, no la de creación o cierre. El responsable es un dato del equipo compartido y no restringe por sí mismo la propiedad de las operaciones.

## Incremento · Gestión Logística

En **Logística**, registra lotes, repón existencias, documenta salidas y consulta el historial de movimientos. El inventario y las operaciones comparten el mismo saldo. Los perfiles autorizados descargan CSV de existencias y movimientos.

Para empezar en local, usa `npm run demo` y `PORT=3002 npm start`; la aplicación está en [localhost:3002](http://localhost:3002/). Para verificar el flujo en Chromium, ejecuta `npm ci`, `npx playwright install chromium` y `npm run test:logistics:browser`.

[Historias y criterios](docs/logistics/EPICA-GESTION-LOGISTICA.md) · [Guía de demostración](docs/logistics/DEMO.md) · [Pruebas y capturas](docs/logistics/VERIFICACION.md)


El panel de control de Logística reúne alertas de vencimiento, mínimos por alimento y prioridad de salida FEFO. Los botones de cada alerta preparan el movimiento o el descarte correspondiente. Los avisos de próximos vencimientos cubren siete días y los mínimos se configuran en **Mínimos por alimento**. Verifica este flujo con `npm run test:logistics:dashboard`.

## Finanzas y registro con OCR/IA

**Finanzas** registra costos en RD$, presupuesto mensual, gastos y ayudas recibidas. Valora inventario, lotes próximos a vencer y pérdidas por descarte. **Escanear productos** lee una factura o etiqueta con OpenAI y registra los productos después de revisarlos.

npm start carga la configuración privada de .env. Consulta [alcance y arquitectura](docs/finance/INCREMENTO.md), [demostración](docs/finance/DEMO.md) y [pruebas](docs/finance/VERIFICACION.md). La clave de IA permanece en el servidor y está excluida de Git.
