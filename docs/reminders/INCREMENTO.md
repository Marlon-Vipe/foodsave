# Recordatorios locales de FoodSave

## Alcance

Centro **Recordatorios** y botón **Avisos** visibles a perfiles con `inventory.read`. Reutiliza escaneo de facturas con revisión humana, costos y logística existentes.

- Vencimientos y vencidos con cantidad disponible. Ventana configurable de 1 a 30 días (7 por defecto).
- Stock bajo para perfiles con `logistics.read`; se actualiza al reponer. No presenta importes a quien carece de `finance.read`.
- Tareas personales con fecha y hora, hasta 100 pendientes por usuario.
- Marcar leído, atendido y posponer una hora en la interfaz. API admite 15 minutos, una hora o un día.
- Preferencias y estados privados por usuario, persistidos en SQLite. Cambios auditados y protegidos con sesión, origen y CSRF.
- Avisos del navegador: requieren permiso y preferencia activados. Se consulta cada minuto mientras la pestaña y la sesión están activas. El sistema operativo/navegador puede limitar la entrega. No incluye Web Push en segundo plano.
- Exportación `.ics` con alarmas de 15 minutos antes. Importar en el calendario del dispositivo y habilitar sus alertas. Es una instantánea, no una suscripción que se actualiza sola.
- Correo y WhatsApp: abren mensajes preparados para revisar y enviar manualmente. No requieren proveedor para generar borradores. El envío automático queda pendiente de configurar un proveedor, por decisión del usuario.

Las alertas de alimentos se recalculan con existencias actuales. Su atención es diaria, según America/Santo_Domingo: si el problema continúa al día siguiente se genera un aviso nuevo. Las tareas personales permanecen hasta atenderlas. La pantalla usa la hora del dispositivo para tareas y fechas visibles. No cambia existencias al marcar atendido: las salidas/descartes siguen realizándose en Logística/Operaciones.

## Arquitectura

`public/reminders.js` consulta `reminders.mjs` a través de rutas autenticadas en `server.mjs`. `store.mjs` crea las tablas `reminder_preferences`, `personal_reminders` y `reminder_states`. Los cálculos reutilizan alimentos, costos y el panel logístico. No hay nuevo servicio externo ni credenciales en el navegador.

## Prueba en clase

1. En Inventario crea un alimento que venza hoy y, si corresponde, registra su costo.
2. Abre Avisos o Recordatorios, revisa el vencimiento y entra a Logística.
3. Crea una tarea para dentro de unos minutos y guarda preferencias.
4. Pulsa Permitir avisos en este dispositivo y activa Avisos del navegador. Mantén la app abierta.
5. Marca leído, pospón un aviso o márcalo atendido. Usa los filtros para consultar los estados.
6. Configura tu correo y un teléfono internacional para preparar borradores. No se envían automáticamente.
7. Exporta el calendario e impórtalo en tu app de calendario.

## Ejecución

Para un clon independiente: `npm run demo` y `npm start` (puerto 3000 por defecto). Las claves se generan en ese clon.

Para esta carpeta de trabajo local: `npm run start:local` sirve `http://localhost:3002`, reutiliza `../foodsave-logistica/app.sqlite` y carga opcionalmente la configuración privada de esa copia. No modifica las contraseñas existentes ni publica cambios. Esta orden es específica de la estructura de carpetas de esta máquina; para un clon usa la opción anterior.

## Verificación

- `npm test`: pruebas HTTP y de integridad, incluidos recordatorios, aislamiento entre usuarios, permisos, CSRF, posposición, fechas, preferencias con versión, reposición de stock y calendario UTF-8.
- `npm run test:reminders:browser`: flujo Chromium, cuatro tamaños (320, 390, 768 y 1440 px), cerrar sesión visible, borradores y calendario. La API de Notification se simula para comprobar solicitud de permiso y llamada de entrega sin generar notificaciones reales del sistema operativo.
- `npm run test:finance:browser`: costos, presupuesto, escaneo/revisión y registro con IA simulada, sin consumir una API real.
- `npm run test:responsive`: ocho tamaños y catorce módulos, incluido Recordatorios.

Los resultados ejecutados se registran en `VERIFICACION.json`. No equivalen a validación del envío por un proveedor externo ni de la lectura real por OpenAI.
