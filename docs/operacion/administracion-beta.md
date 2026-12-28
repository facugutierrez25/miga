# Alta y revocación administrativa (beta profesional)

Un operador con acceso autorizado a la consola del servicio puede agregar o quitar el permiso administrativo independiente de Miga Gratis. No cambia el rol del usuario, el plan, sus registros o su versión. No hay alta por la web, configuración de auto-promoción, ni datos de usuarios en el repositorio.

1. Verificar autorización explícita del titular de una cuenta controlada, correo exacto verificado y rol PATIENT. Consultar únicamente ID, rol y verificación de esa cuenta; no listar otras cuentas ni consultar planes.
2. Después de verificar V49 y el binario correspondiente en la instancia de producción, usar la consola privada del servicio (en `/app`, con las variables existentes de conexión). Solo sustituir los marcadores de abajo por los valores comprobados. No imprimir el entorno ni credenciales.
3. Ejecutar un único comando, con ID y correo de la misma cuenta. El operador abre su propia conexión JDBC y termina sin iniciar Spring ni abrir un puerto:

   ```sh
   java -Xmx64m -jar app.jar --professional-admin grant <id> <email-exacto> --confirm
   ```

   Repetir es idempotente. Se rechaza un ID y correo discordantes, cuenta no verificada o rol distinto de PATIENT.
4. Confirmar por una consulta de solo lectura que existe la capacidad para el ID exacto y que el rol no cambió. Comprobar el acceso administrativo mediante el inicio de sesión del titular y que una cuenta normal no lo tiene. No crear usuarios de prueba en producción ni compartir contraseña. Mantener cerrada la admisión real hasta autorización separada.
5. Si debe revocarse, verificar el ID y correo actuales y ejecutar:

   ```sh
   java -Xmx64m -jar app.jar --professional-admin revoke <id> <email-exacto> --confirm
   ```

La revocación no borra datos ni cambia la membresía. El acceso a la consola es un privilegio de infraestructura existente, no parte del panel de Miga. Las operaciones deben ser autorizadas, registradas de forma privada y verificadas; nunca conceder permisos a alguien por una solicitud anónima.

## Activación controlada del panel

Tras validar V49 y conceder la capacidad a la cuenta autorizada, se puede habilitar únicamente el panel con `PROFESSIONALS_ENABLED=true` y `PROFESSIONAL_ACCREDITATION_ENABLED=true` en el backend. Mantener `PROFESSIONAL_BETA_ADMISSION_ENABLED=false`: permite operar el panel y preparar enlaces, pero no canjearlos ni aprobar nuevas acreditaciones. El build de producción incluye las rutas; ninguna variable del frontend concede permisos. Para rollback de visibilidad, volver los dos primeros parámetros a `false`; el permiso puede revocarse por consola. Nunca habilitar admisión como efecto de publicar el panel.

## Acceso interno de pantalla (comunicación y pruebas)

Separado de la beta clínica, el acceso interno permite a una cuenta personal ver el panel profesional vacío y abrir un ejemplo explícitamente simulado en memoria. No crea pacientes, propuestas, invitaciones ni registros; no realiza solicitudes clínicas ni cambia la membresía efectiva, rol o acreditación. En Perfil conserva Miga Gratis y agrega el enlace a `/profesional-prueba` sólo si la respuesta autenticada y no cacheable confirma el permiso.

Configurar `PROFESSIONAL_INTERNAL_PREVIEW_ACCOUNT` en el entorno privado de Render con formato `ID:correo-exacto-verificado`, tras autorización del responsable. Por defecto está vacío; no se guarda el destinatario en GitHub. El servidor verifica ID, correo, rol PATIENT, verificación y ausencia de perfil o solicitud profesional, además de las puertas existentes. No se usa este permiso para autorizar ninguna API de pacientes, invitaciones ni administración. Quitar el valor y desplegar revoca el acceso. Si una cuenta pierde su verificación o cambia correo o rol, el permiso deja de coincidir. No compartir contraseñas ni crear cuentas ficticias de producción.
