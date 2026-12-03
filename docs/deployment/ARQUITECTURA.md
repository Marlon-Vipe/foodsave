# Arquitectura y configuración del entorno

## Conexiones reales

Navegador → HTTPS de Railway → servicio Node.js → API HTTP y archivos estáticos → node:sqlite → /data/app.sqlite sobre volumen persistente.

FoodSave conserva su monolito modular. No se añadió PostgreSQL ni una conexión de red a un gestor SQL: la conexión de base de datos abre un archivo SQLite del entorno. Railway termina TLS y reenvía al puerto interno; el navegador usa una única URL de origen. Las cookies se emiten con Secure bajo el origen HTTPS.

| Responsabilidad | Implementación |
| --- | --- |
| Configuración externa y validación | config.mjs, .env.example |
| Arranque, escucha y señales | server.mjs: startApplication/runServer y cierre de HTTP/SQLite |
| Administrador de primera instalación | bootstrap.mjs, con variables privadas del proveedor |
| Logs estructurados, métricas y privacidad | telemetry.mjs |
| Modelo de eventos, migración y API de estado | system.mjs y store.mjs |
| Presentación protegida | public/system.js y menú/permisos en public/app.js |
| Imagen y permisos del volumen | Dockerfile, container-start.mjs, .dockerignore |
| Infraestructura de Railway | .railway/railway.ts, SDK/CLI con versiones fijadas |
| Verificaciones | test/deployment.test.mjs, scripts/system-browser-check.mjs, scripts/container-check.mjs y CI |

## Variables externas

| Variable | Uso y validación |
| --- | --- |
| NODE_ENV | development/test/production; producción activa requisitos de HTTPS, ruta absoluta y administrador inicial |
| APP_ENV | Nombre visible de entorno, caracteres alfanuméricos, guion o guion bajo, 1–40 |
| HOST | Dirección de escucha; local 127.0.0.1, contenedor 0.0.0.0 |
| PORT | Entero 1–65535; servicio configurado en 3000 |
| APP_ORIGIN | Origen exacto, sin usuario/contraseña, ruta, query ni fragmento; producción HTTPS |
| RAILWAY_PUBLIC_DOMAIN | Si no se define APP_ORIGIN, se deriva https://dominio suministrado por Railway |
| DATABASE_PATH | Local app.sqlite; producción /data/app.sqlite; absoluta y dentro del volumen detectado |
| RAILWAY_VOLUME_MOUNT_PATH | Railway lo inyecta al montar /data; se valida pertenencia de DATABASE_PATH |
| REGISTRATION_ENABLED | true/false; producción false en la infraestructura entregada |
| LOG_LEVEL | info/warn/error; filtra stdout |
| SHUTDOWN_TIMEOUT_MS | 1000–30000, por defecto 10000 |
| APP_VERSION | Opcional; por defecto versión de package.json |
| BUILD_SHA | Revisión desplegada, o RAILWAY_GIT_COMMIT_SHA, o unknown |
| ADMIN_EMAIL / ADMIN_PASSWORD | Credenciales del primer administrador, solo en variables privadas; no se muestran en estado ni se vuelven a aplicar si existe administrador |
| OPENAI_API_KEY / OPENAI_MODEL | Integración opcional de la épica previa, no requerida por estas comprobaciones |

La infraestructura usa preserve() para los secretos y la revisión configurados externamente. No serializa sus valores en código. Los archivos .env y .cloud-credentials.json se excluyen de Git, del archivo de subida de Railway y del contexto de Docker.

## Disponibilidad y errores

GET/HEAD /health/live comprueba que HTTP responde. GET/HEAD /health/ready consulta la migración deployment-v1 en SQLite; devuelve 503 si no puede hacerlo. Son públicos y solo muestran status. El healthcheck de Railway apunta a /health/ready; Docker también incorpora una sonda. Es una comprobación del núcleo y la base, no de la API opcional de OpenAI ni una garantía de disponibilidad continua.

GET /api/system/status y POST /api/system/diagnostic son privados y exclusivos de administración. Comparten la autenticación, el origen y CSRF de la aplicación. Las mutaciones de permisos conservan reservados system.read y system.manage.

Cada solicitud tiene un ID generado por el servidor. Un fallo inesperado guarda REQUEST_FAILED y responde con mensaje genérico e ID. stdout incluye tiempo, nivel, código, método, ruta normalizada, estado y duración; nunca cuerpos, cookies, query strings o mensaje interno de excepción. El registro de eventos es acotado y tolera que la base no esté disponible.

runtime_events almacena id, code, level, request_id, method, route, status y created_at UTC. Mantiene 200 eventos; Estado del sistema consulta 50. deployment-v1 agrega tabla/permisos una sola vez. El histórico de eventos persiste; los contadores de solicitudes y el tiempo activo pertenecen al proceso actual y se reinician con él. La auditoría funcional previa mantiene actor, acción y fecha.

El contenedor inicia con acceso al volumen montado, ajusta únicamente el directorio y los archivos SQLite del sistema, y reduce privilegios a UID/GID 1000 antes de servir HTTP. SIGTERM/SIGINT deja de aceptar conexiones, permite terminar las activas y cierra SQLite. El máximo de espera es configurable.

## Fuentes técnicas utilizadas

- [Railway: volúmenes](https://docs.railway.com/volumes): almacenamiento disponible al iniciar el contenedor, no durante build/pre-deploy.
- [Railway: healthchecks](https://docs.railway.com/deployments/healthchecks): disponibilidad del nuevo despliegue mediante respuesta HTTP satisfactoria.
- [Railway: Infrastructure as Code](https://docs.railway.com/infrastructure-as-code): configuración del proyecto, servicio y volumen. Se usa IaC actual; no se agregó un archivo railway.json obsoleto.
