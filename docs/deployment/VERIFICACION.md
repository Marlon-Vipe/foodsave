# Verificación · Gestión de funcionalidades

Fecha real del incremento: **3 de diciembre de 2026**, America/Santo_Domingo. Los registros técnicos llevan su timestamp UTC.

## API y regresiones

npm test: **101/101 aprobadas**, cero fallidas y omitidas. Son las 90 pruebas anteriores más GF-01 a GF-11 de test/deployment.test.mjs. Se verifican disponibilidad con DB cerrada, permisos, error real mediante trigger SQL, redacción de logs, diagnóstico controlado, configuración inválida, primer administrador, persistencia entre arranques, métodos GET/HEAD, retención y rutas HTTP malformadas.

No se provoca una caída en producción para simular un error. La prueba de indisponibilidad se ejecuta en una base aislada; el diagnóstico del entorno real es un evento identificado como controlado.

## Navegador y adaptación de pantalla

npm run test:system:browser: configuración efectiva, consulta SQL, migraciones, prueba de diagnóstico, historial, bloqueo de otros perfiles y vista móvil sin desborde. Capturas de base sintética:

- evidence/01-configuracion-estado.png
- evidence/02-evento-diagnostico.png
- evidence/03-estado-movil.png

npm run test:responsive: **ocho tamaños y trece módulos**, cierre de sesión visible/pulsable al inicio y final, menú móvil, Escape y ausencia de desborde horizontal.

## Contenedor real

Docker construye la imagen Node.js 24 y scripts/container-check.mjs la ejecuta con un volumen temporal independiente. Comprueba proceso UID 1000, cookie Secure, registro público deshabilitado, configuración externa, escritura de diagnóstico y reinicio conservando usuario/evento y dos arranques. Consulta evidence/container-verification.json para el resultado ejecutado.

Los puertos efímeros de Docker pueden cambiar en un reinicio; la prueba vuelve a consultar la asignación para comprobar el proceso correcto. El contenedor y volumen de prueba se eliminan al terminar; no se toca una base de uso real.

## Entorno desplegado

El resultado verificable está en evidence/live-verification.json: URL HTTPS, revisión de aplicación, estado del servicio, consulta SQL, escritura, disponibilidad y comprobación de persistencia mediante redeploy. Las capturas live-* corresponden al sitio desplegado, a diferencia de las capturas sintéticas anteriores.

La URL o un build por sí solos no se consideran verificación. Se exige respuesta del entorno, acceso autorizado y recuperación del registro escrito después del nuevo arranque. La revisión desplegada se indica por separado de los commits posteriores que agregan documentación y evidencia.

## Integración continua y paquete

El workflow ejecuta API, construcción/prueba del contenedor y todos los recorridos de navegador. Publica las capturas y los resultados como artifact. El enlace y el resultado exacto de la ejecución de entrega se incluyen en GITHUB.txt dentro del ZIP, junto al commit integrado y la URL del entorno.

El paquete se revisa para excluir .env, contraseñas, .cloud-credentials.json, bases SQLite reales y node_modules. Las credenciales del entorno de referencia se entregan únicamente al propietario mediante el archivo privado local, fuera del paquete.

## Resultado del entorno real

Comprobación aprobada en https://foodsave-web-production.up.railway.app. La revisión de aplicación es 1b7871ee48838b702ad06db41068af9998fdf52f, versión 1.1.0. Primer deployment ebedd6fe-9b72-411a-8618-188559daa340 y redeploy 1771ebdd-7b31-4923-9b18-c55f0c1201a6 verificados con SUCCESS. Se recuperaron el mismo alimento de demostración (ID 1, tres unidades) y el mismo ID de diagnóstico tras el nuevo arranque. Se conservan dos eventos APPLICATION_STARTED.

El navegador HTTPS real pasó login, configuración, consulta SQL, recuperación del dato, vista móvil, logout y sonda ready sin errores JavaScript. Las seis capturas live-* y live-browser-verification.json documentan este recorrido. live-runtime-logs.json contiene eventos JSON saneados de ambos deployments, incluido DIAGNOSTIC_TEST.

La configuración efectiva confirma volumen persistente, registro público deshabilitado y logs info. No se configuró la clave opcional de OpenAI en este nuevo entorno; la comprobación de esta épica no depende de ella. El archivo privado local .cloud-credentials.json contiene exclusivamente el acceso del propietario y está excluido del repositorio, imagen y paquete.
