# Demostración en clase · Despliegue y operación de FoodSave

Tiempo sugerido: 5–8 minutos. Usar la cuenta del entorno desplegado; no proyectar contraseñas, .env ni valores privados de Railway.

1. **Aplicación accesible.** Abrir https://foodsave-web-production.up.railway.app desde otro navegador o dispositivo. Explicar que se ejecuta en Railway y no depende de localhost ni de Tunnelmole. Iniciar sesión.
2. **Configuración externa.** Abrir Estado del sistema: entorno, versión/revisión, origen, registro público y nivel de log son los valores efectivos de las variables del despliegue. Son de consulta; se cambian fuera de la aplicación y se aplican al reiniciar. Si se muestra Railway, hacerlo en Settings/Deployments, sin abrir secretos.
3. **Conexión con la base del entorno.** Mostrar “Verificada mediante consulta SQL”, SQLite, app.sqlite, volumen persistente y migraciones. Explicar: navegador → HTTPS → Node/API → archivo SQLite en /data. No hay PostgreSQL ni copia de la base privada del equipo.
4. **Disponibilidad.** Abrir /health/live y /health/ready en pestañas nuevas. Ambos deben mostrar status ok con HTTP 200. La primera verifica proceso; la segunda añade consulta de SQLite. Son públicas y no muestran datos privados.
5. **Registro básico de errores.** Volver a Estado del sistema y pulsar Registrar prueba de diagnóstico. Leer el mensaje, el ID de solicitud y la fila DIAGNOSTIC_TEST. Es un error controlado para demostrar el registro, no una caída real. Actualizar /health/ready para comprobar que continúa disponible.
6. **Persistencia.** Mostrar el evento y el alimento de demostración del despliegue. Si se dispone del panel, realizar un redeploy de FoodSave; esperar su sonda, volver a entrar y consultar los mismos datos. Se conserva el volumen. No borrar el servicio ni el volumen. Alternativamente, mostrar evidence/live-verification.json con los dos deployments que se verificaron.
7. **Control de acceso.** Explicar que solo administración ve Estado del sistema; la API también devuelve 403 a los demás perfiles. Las pruebas de navegador y GF-02 verifican esa restricción.
8. **Reproducción y entrega.** Mostrar Dockerfile, .railway/railway.ts y DESPLIEGUE.md; abrir VERIFICACION.md para los resultados ejecutados. El ZIP contiene fuente, instrucciones y evidencias, sin credenciales ni base real.

Para explicar la arquitectura en una frase: “FoodSave usa un monolito modular de Node.js con API del mismo origen; Railway sirve HTTPS y monta el volumen SQLite. La configuración está fuera del código, y comprobamos la disponibilidad con sondas y logs”.
