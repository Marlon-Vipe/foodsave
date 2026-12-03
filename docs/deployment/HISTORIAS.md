# Historias y aceptación · Gestión de funcionalidades

IDs definidos para esta entrega. La descripción genérica de autenticación se mantiene mediante los permisos existentes; los criterios siguientes implementan los cinco puntos de la demostración de despliegue.

| ID | Historia | Criterios de aceptación verificables |
| --- | --- | --- |
| GF-01 | Como administrador, quiero comprobar la disponibilidad del proceso y su base. | GET /health/live devuelve 200 si el proceso atiende; GET /health/ready verifica SQLite y la migración del incremento, devolviendo 200 o 503. El resultado público es mínimo, sin rutas, versiones, usuarios ni secretos. La prueba de DB cerrada comprueba 503 sin detener el proceso. |
| GF-02 | Como administrador, quiero consultar el estado y configuración efectiva del entorno. | Estado del sistema presenta entorno, versión/revisión, tiempo activo, contadores del proceso, configuración permitida, motor, archivo y migraciones. API exige system.read y rol administrador; anónimos 401, otros perfiles 403. No permite otorgar los permisos de sistema a otros roles. No muestra contraseñas ni variables arbitrarias. |
| GF-03 | Como operador, quiero identificar fallos reales sin filtrar datos privados. | Cada respuesta lleva X-Request-ID. Un error de persistencia devuelve 500 genérico e ID, y registra REQUEST_FAILED con el mismo ID. Los logs excluyen cuerpo, cookie, tokens, query y mensaje SQL original. La siguiente consulta de disponibilidad continúa funcionando. |
| GF-04 | Como administrador, quiero demostrar el registro de errores sin provocar una caída. | POST /api/system/diagnostic requiere sesión, origen, CSRF, system.manage y cuerpo vacío. Genera DIAGNOSTIC_TEST, registra auditoría y retorna 200. Aparece en el historial con su ID; /health/ready continúa en 200. Se identifica expresamente como evento controlado. |
| GF-05 | Como operador, quiero configurar el sistema externamente y rechazar entornos incompletos. | PORT, HOST, APP_ORIGIN, DATABASE_PATH, entorno, nivel de log y flags se validan al inicio. Producción requiere HTTPS y ruta absoluta; en Railway se exige volumen y la base dentro de él. Una configuración inválida termina con código no cero y error que identifica la variable, sin publicar su valor. |
| GF-06 | Como operador, quiero inicializar un entorno sin contraseñas predeterminadas. | Primera base de producción sin administrador requiere ADMIN_EMAIL válido y ADMIN_PASSWORD de 12–128 caracteres. Guarda hash scrypt, normaliza correo y crea administrador. Reinicios no sobrescriben usuario, rol ni contraseña existentes. |
| GF-07 | Como administrador, quiero que los datos sobrevivan al reinicio del servicio. | SQLite usa el archivo configurado en volumen; las migraciones son idempotentes. La prueba reinicia aplicación/contenedor y conserva cuentas y evento de diagnóstico, con dos eventos de arranque e integridad referencial válida. El entorno remoto se verifica separadamente mediante redeploy. |
| GF-08 | Como plataforma de despliegue, quiero usar sondas sin credenciales. | GET y HEAD funcionan sin sesión; HEAD no envía cuerpo. POST sobre sondas devuelve 405. Las sondas no permiten escrituras ni exponen configuración privada. |
| GF-09 | Como operador, quiero logs manejables y resilientes. | stdout JSON respeta LOG_LEVEL. SQLite conserva los últimos 200 eventos, y la interfaz muestra hasta 50. Contadores no se confunden con histórico persistente. Un fallo al guardar el log genera un código genérico y no lanza otra excepción al cliente. Las rutas desconocidas se agrupan sin copiar texto arbitrario. |
| GF-10 | Como administrador, quiero controlar el registro público mediante configuración externa. | REGISTRATION_ENABLED=false bloquea el registro con 403, conservando login y acceso autorizado. Se aplica en servidor y se muestra su estado efectivo. |
| GF-11 | Como operador, quiero que solicitudes malformadas no derriben el proceso. | Un destino HTTP que no puede convertirse a URL recibe 400 genérico, con ID y evento INVALID_REQUEST_TARGET. Una consulta posterior a /health/ready devuelve 200. |

## Reglas de despliegue

- Una réplica y un volumen por base SQLite; no compartir el archivo entre instancias.
- Las migraciones y el administrador se inicializan al arrancar, después de montar el volumen; no en la etapa de build.
- Datos persistentes fuera de la imagen: /data/app.sqlite, incluyendo los archivos WAL/SHM cuando existen.
- El contenedor ajusta permisos de /data y su base antes de ejecutar la aplicación como UID/GID 1000.
- El origen externo se obtiene de APP_ORIGIN o del dominio HTTPS de Railway. No se acepta cualquier origen enviado por el navegador.
- La prueba de diagnóstico no simula una caída ni se contabiliza como un error HTTP 500; evidencia que se puede registrar y consultar un error controlado manteniendo disponibilidad.
