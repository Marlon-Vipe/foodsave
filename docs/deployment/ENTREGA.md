# FoodSave · Gestión de funcionalidades: despliegue y operación

Fecha indicada en el mandato: **3 de agosto de 2026, 20:00**. Fecha real del incremento: **3 de diciembre de 2026**, America/Santo_Domingo. Se conserva la fecha original sin asumir que el mes indicado deba corregirse.

## Alcance

La demostración solicitada se centra en el despliegue y la operación del sistema. Este incremento adapta ese alcance a FoodSave y mantiene sus módulos de usuarios/accesos, inventario, operaciones, logística, finanzas, negocios e impacto ODS y licencias.

- Contenedor Node.js 24 con aplicación y API del mismo origen.
- Configuración externa validada al arrancar; origen HTTPS y base persistente obligatorios en producción.
- Proyecto Railway independiente, servicio único y volumen SQLite en /data.
- Administrador inicial mediante variables privadas, sin contraseña predeterminada ni sobrescritura de cuentas existentes.
- Sondas de proceso activo y aplicación preparada, con comprobación SQL.
- Logs JSON, identificador de solicitud y eventos recientes persistentes; prueba de diagnóstico controlada.
- Pantalla **Estado del sistema**, accesible únicamente para administración, con configuración permitida, conexión, migraciones, disponibilidad e historial de eventos.
- Manejo de SIGTERM/SIGINT para cerrar conexiones y SQLite durante reinicios.

## Entregables

| Solicitado | Implementación y evidencia |
| --- | --- |
| Repositorio Git | [Marlon-Vipe/foodsave](https://github.com/Marlon-Vipe/foodsave), código, contenedor, infraestructura y CI |
| Versión ejecutable | Instrucciones locales abajo; [procedimiento Railway](DESPLIEGUE.md); [Aplicación HTTPS](https://foodsave-web-production.up.railway.app) y verificación del entorno en los archivos de evidencia |
| Historias terminadas | [HISTORIAS.md](HISTORIAS.md), GF-01 a GF-11 con criterios verificables |
| Pruebas | [VERIFICACION.md](VERIFICACION.md), API, Chromium, responsive, contenedor y comprobación remota |
| Evidencia | Capturas en [evidence/](evidence/), JSON de comprobaciones y [guía para demostración en vivo](DEMO.md) |
| Documentación afectada | Este directorio, README y ejemplo de variables; documentación histórica de otras épicas conservada |
| Paquete de entrega | FoodSave-Gestion-Funcionalidades.zip, con fuente ejecutable, documentación, evidencias y enlace de GitHub; sin bases, contraseñas ni .env reales |

La evidencia de esta épica se entrega como capturas y procedimiento de demostración en vivo. Los videos anteriores permanecen en sus carpetas históricas; no se presenta uno de otra épica como prueba de este despliegue.

## Ejecución local

Requiere Node.js 24 o superior; SQLite está incluido en Node.

```sh
npm run demo
npm start
```

Abrir http://localhost:3000. demo crea cuentas con contraseñas aleatorias y las guarda localmente en .demo-credentials.json; conserva las cuentas ya existentes. Este archivo no se incluye en Git ni en el ZIP. Al actualizar una base existente, deployment-v1 incorpora los permisos de sistema al administrador y revoca una vez sus sesiones; debe volver a entrar.

Para otro puerto:

```sh
PORT=3002 APP_ORIGIN=http://localhost:3002 npm start
```

El archivo .env.example enumera la configuración. Si se copia a .env, mantener sus valores de origen y puerto consistentes. Para las pruebas:

```sh
npm ci
npx playwright install chromium
npm test
npm run test:system:browser
npm run test:responsive
docker build -t foodsave:gestion-funcionalidades .
npm run test:container
```

## Configuración y límites

Producción usa SQLite en un volumen persistente y una sola réplica. Esto conserva datos entre reinicios y nuevos contenedores; no constituye un sistema multiinstancia ni una solución de alta disponibilidad. Adjuntar el volumen puede implicar una breve interrupción durante redeploys; documentar y comprobar el reinicio forma parte del incremento.

El entorno desplegado es independiente de la instalación local: no se copian sus usuarios, alimentos, datos privados ni credenciales. El administrador se crea específicamente para la nueva base. El registro público está deshabilitado en la configuración de producción. Los accesos autorizados conservan las restricciones por perfil.

Finanzas/OCR/IA mantiene su integración opcional previa: requiere OPENAI_API_KEY en las variables del proveedor para hacer llamadas reales a OpenAI. No se incluye una clave en el contenedor ni en los entregables. Las pruebas de este incremento y su disponibilidad básica no dependen de esa API externa.
