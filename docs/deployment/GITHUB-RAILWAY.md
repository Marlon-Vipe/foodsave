# FoodSave: GitHub conectado a Railway

El servicio existente `foodsave-web`, entorno `production`, está conectado al repositorio `Marlon-Vipe/foodsave`, rama `main`.

- URL: https://foodsave-web-production.up.railway.app
- Construcción: Dockerfile del repositorio.
- Arranque: `node container-start.mjs`.
- Salud: `/health/ready`.
- Persistencia: volumen existente en `/data`, SQLite `/data/app.sqlite`, una réplica.
- Cada cambio integrado en `main` puede generar un despliegue desde GitHub.
- `.railway/railway.ts` declara el mismo repositorio y rama para reproducir la configuración.
- `BUILD_SHA` ya no se fija manualmente. `config.mjs` utiliza `RAILWAY_GIT_COMMIT_SHA` para que Estado del sistema muestre la revisión de cada despliegue.

La clave de OpenAI se guardó, con autorización del propietario, exclusivamente en las variables privadas de Railway. No se publica en el repositorio, imágenes, evidencias ni documentación. Las credenciales de producción siguen siendo independientes de las locales.

## Verificaciones

Se comprobó el login existente, la disponibilidad, la conexión SQLite y la migración `reminders-v1`. Los archivos públicos de recordatorios coinciden con el código fuente desplegado. La lectura real de una factura ficticia se verifica sin confirmar sus productos: el inventario público permanece intacto.

Para revisar un despliegue:

```sh
npm exec --yes --package=@railway/cli@5.77.1 -- railway service status --json
curl --fail https://foodsave-web-production.up.railway.app/health/ready
```

El estado debe ser SUCCESS y la pantalla administrativa Estado del sistema debe mostrar el commit de GitHub esperado. No ejecutar `railway variables --json` en una salida compartida: puede imprimir valores privados.
