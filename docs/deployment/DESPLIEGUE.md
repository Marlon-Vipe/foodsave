# Procedimiento reproducible de despliegue en Railway

## Recursos del entorno de referencia

- Proyecto FoodSave, independiente de los otros proyectos de la cuenta.
- Servicio foodsave-web; una réplica, región us-west2.
- Volumen foodsave-data, 1024 MB, montado en /data.
- Dominio HTTPS: https://foodsave-web-production.up.railway.app
- Sondas: /health/live y /health/ready.
- Detalle de ejecuciones y revisión comprobada: evidence/live-verification.json.

La URL no depende del equipo local ni de un túnel temporal. El acceso requiere que el servicio permanezca activo en Railway. El proveedor factura los recursos de la cuenta; el incremento no introduce una suscripción ni una integración de cobro dentro de FoodSave.

## Preparar otra instalación

Requisitos: Node.js 24+, cuenta Railway autorizada, GitHub para clonar o el ZIP para extraer la fuente. Docker es necesario para la comprobación local de imagen, no para que Railway construya la imagen.

```sh
npm ci
npm exec --yes --package=@railway/cli@5.77.1 -- railway login
npm exec --yes --package=@railway/cli@5.77.1 -- railway init --name FoodSave
npm exec --yes --package=@railway/cli@5.77.1 -- railway add --service foodsave-web
```

Si se reutiliza el entorno existente, ejecutar railway link en vez de init y seleccionar **FoodSave**. Confirmar proyecto y entorno con railway status antes de cualquier cambio. No seleccionar otro proyecto de la cuenta.

Configurar en la pestaña Variables de foodsave-web, sin incorporarlas al repositorio:

- ADMIN_EMAIL: correo del administrador inicial.
- ADMIN_PASSWORD: contraseña propia de 12–128 caracteres.
- BUILD_SHA: revisión Git que se va a publicar, o unknown para una primera instalación sin Git.

La CLI actual permite enviar valores privados por stdin mediante railway variable set ADMIN_PASSWORD --stdin --skip-deploys --service foodsave-web. No introducir la contraseña en una línea de comando que pueda quedar en el historial. Los valores usados en el entorno de referencia se guardan únicamente en un archivo privado local, excluido de los entregables.

## Aplicar infraestructura

```sh
npm run infra:plan
npm run infra:apply -- --yes
```

Revisar siempre el plan: el entregado configura el servicio y crea un volumen; no requiere eliminaciones. No usar confirm-destructive para resolver una diferencia sin revisar su efecto. El archivo .railway/railway.ts aplica configuración del servicio y volumen; los secretos usan preserve().

Después generar el dominio del servicio:

```sh
npm exec --yes --package=@railway/cli@5.77.1 -- railway domain --service foodsave-web --port 3000
```

Railway proporciona RAILWAY_PUBLIC_DOMAIN y RAILWAY_VOLUME_MOUNT_PATH al proceso. La aplicación deriva el origen HTTPS si APP_ORIGIN no está definido. Para un dominio propio, configurar APP_ORIGIN con su URL exacta y el TLS correspondiente.

## Probar y publicar código

```sh
npm test
npm run test:system:browser
docker build -t foodsave:gestion-funcionalidades .
npm run test:container
npm exec --yes --package=@railway/cli@5.77.1 -- railway up --service foodsave-web --detach
```

La subida usa .railwayignore y Docker usa .dockerignore para excluir .env, credenciales, bases locales, node_modules y videos/documentación del contexto de ejecución. No ejecutar con no-gitignore. Al recibir una nueva revisión, actualizar BUILD_SHA mediante las variables externas antes de subir el código.

La infraestructura entregada no conecta una fuente GitHub para autodesplegar cada push: publica una revisión explícita, ya probada, mediante la CLI. GitHub Actions verifica el repositorio; subir cambios a main por sí solo no cambia el servicio. Esto permite reproducir y comprobar qué revisión está activa.

## Comprobar el entorno real

1. Esperar que el deployment figure SUCCESS y la sonda ready devuelva HTTP 200; un build completado no prueba disponibilidad.
2. Abrir la URL HTTPS e iniciar sesión con la cuenta específica del entorno.
3. Abrir Estado del sistema; confirmar entorno, versión/revisión, volumen y consulta SQL.
4. Registrar prueba de diagnóstico. Guardar su identificador y comprobar que aparece en eventos.
5. Confirmar /health/ready en 200. Registrar un alimento de demostración desde Inventario si se quiere comprobar otra escritura funcional.
6. Consultar los logs del proveedor; buscar DIAGNOSTIC_TEST o su ID sin mostrar la pestaña de secretos.
7. Hacer redeploy del servicio FoodSave, esperar disponibilidad y volver a entrar. Confirmar que el evento y el alimento siguen presentes. La cuenta no debe cambiar su contraseña.

```sh
npm exec --yes --package=@railway/cli@5.77.1 -- railway logs --service foodsave-web
npm exec --yes --package=@railway/cli@5.77.1 -- railway redeploy --service foodsave-web --yes
```

La evidencia de la entrega registra la comprobación efectivamente ejecutada, sin tratar el estado del build como prueba de persistencia.

## Recuperación y mantenimiento

Si falla configuración, el proceso termina con STARTUP_FAILED/CONTAINER_START_FAILED y una explicación sin valores privados. Corregir variables/volumen y desplegar de nuevo. Si ready devuelve 503, consultar logs, permisos, espacio del volumen y ubicación de DATABASE_PATH; no eliminar el volumen para resolverlo.

Antes de una migración futura, respaldar SQLite con su API de backup o una copia consistente con el servicio detenido; no copiar solo el archivo principal mientras hay escrituras WAL. Para volver al código anterior, publicar la revisión anterior conservando el volumen y comprobar compatibilidad de esquema. No borrar tablas ni revertir datos automáticamente. El despliegue con volumen puede tener una interrupción breve; no se promete cero downtime.


## Scripts de comprobación del entorno

Los scripts scripts/deployment-live-check.mjs y scripts/deployment-live-browser.mjs leen un archivo privado local mediante FOODSAVE_CREDENTIALS_FILE (por defecto .cloud-credentials.json), con email, password y build de la revisión esperada. No imprimen esos valores. FOODSAVE_LIVE_ORIGIN permite indicar el dominio HTTPS de otra instalación.

El modo before registra un lote y un evento de demostración con una cuenta autorizada; ejecutar únicamente en el entorno donde se autorice esa escritura. Tras el redeploy, el modo after recupera los mismos registros y exige un arranque nuevo. No forman parte de CI y no se ejecutan sin las credenciales privadas.

```sh
node scripts/deployment-live-check.mjs before
# Realizar redeploy y esperar SUCCESS.
node scripts/deployment-live-check.mjs after
node scripts/deployment-live-browser.mjs
```
