# Miga Profesional — privacidad y consentimiento de la beta cerrada

**Borrador para revisión del responsable y asesoramiento especializado. No es la política vigente, no publicar, no activar la beta ni recopilar nuevos datos reales a partir de este documento.** Fecha de preparación: 27/12/2026. Referencia técnica: ADR 0008 y 0009, PR #451 en borrador. La política pública actual compromete comunicar cambios relevantes por correo con al menos 14 días de anticipación. El responsable indicó el 27/12/2026 que aún no hay usuarios ni nutricionistas externos. Si se confirma que no hay destinatarios existentes, publicar la versión aprobada antes de abrir nuevos registros; si existe alguna cuenta externa alcanzada, respetar el aviso previo de 14 días. No asumir que las cuentas de prueba son usuarios finales. La propuesta anterior de privacidad (#441) queda como antecedente, no debe fusionarse tal cual porque precede a recuperación, PDF local y el módulo profesional.

## 1. Qué queremos habilitar

Miga es una herramienta para que una persona siga un plan indicado por su nutricionista. La beta profesional es voluntaria, cerrada, gratuita sin vencimiento inicial y limitada a personas habilitadas para ejercer en Uruguay, verificadas caso a caso. No se cobra ni solicita información de pago. No es un servicio de atención clínica, diagnóstico o prescripción de Miga. No habilitar automáticamente un rol profesional al registrarse. El futuro cambio de política de prueba no afecta los períodos ya otorgados.

## 2. Mapa de datos y destinatarios (inventario inicial)

| Categoría | Finalidad y destinatario | Límite |
| --- | --- | --- |
| Cuenta, perfil, sesión y recuperación | Identificación/autenticación y funcionamiento | No enviar credenciales, bearer ni contenido sanitario por correo. Hash de contraseña. Verificar backups, logs y retención reales antes de describir garantías. |
| Planes, alimentos, notas, hábitos, registros e interpretaciones del paciente | Seguimiento personal, datos potencialmente sensibles | No entregar al profesional por defecto. PDF textual extraído en el dispositivo; solo al confirmar se guarda el plan. Las notas pueden incluir información personal sensible; no pedir historias clínicas ni documentación personal innecesaria. |
| Solicitud de acreditación | Nombre profesional, registro MSP, cuenta verificada, estado y evidencia administrativa mínima | Revisar título y habilitación en el buscador oficial, verificar titularidad de la cuenta aparte. No guardar fotos de cédula, diplomas, capturas de búsquedas ni datos de pacientes. La versión final debe describir el plazo de solicitudes rechazadas/suspendidas y efecto de la eliminación de cuenta. |
| Invitación | Email destinatario para entregar el enlace; hash, nonce, digest, vigencia y estado en sistema | Link sin datos clínicos, vence 48 horas. Outbox elimina destinatario al finalizar/cancelar; vencimiento elimina nonce/hash/digests. Invitaciones sin aceptación: purga a los 7 días del vencimiento; vínculo revocado: purga propuesta a los 30 días, pendiente validar con responsable. |
| Consentimiento profesional | Identificador de vínculo, identidad mínima, fecha, versión y permisos explícitos | Solo dentro de la relación aceptada. El profesional no ve apellidos/edad/peso ni contenido no autorizado. El paciente conserva control. No ampliar por actualización de aplicación. |
| Propuesta de plan | Plan propuesto por un profesional habilitado para paciente vinculado con permiso explícito | Se muestra para revisar y aceptar/rechazar; no modificar automáticamente. Aplicar mediante el guardado versionado existente. Confirmar plazo de caducidad, retención y eliminación final tras implementación V48. |
| Beta profesional | Inicio, estado y eventual vencimiento | Sin medios de pago, historial de facturas ni cobro automático. |
| Exportación | Archivo que la persona descarga y elige compartir fuera de Miga | Revocar acceso o eliminar cuenta no retira copias externas ni lo que otras personas ya consultaron. |

## 3. Texto de política propuesto (para redactar la versión pública final)

### Quién gestiona los datos

Miga es administrada por **[nombre legal del responsable y domicilio a confirmar; no publicar este marcador]**. Contacto propuesto: hola@miga.uy (confirmar que recibe y gestiona solicitudes). Este texto debe incluir responsable, contacto, finalidad, destinatarios, carácter voluntario de los datos y consecuencias de no suministrarlos, derechos y transferencias. Para personas menores de edad, definir expresamente elegibilidad y mecanismo de autorización antes de admitirlas en beta; recomendación inicial: restringir beta a mayores de edad hasta revisión. No asumir la edad ni afirmar que existe un control técnico que todavía no se implementó.

### Información que usamos

Usamos email, datos de perfil que ingresás y los datos necesarios para gestionar tu acceso. Guardamos el plan, sus versiones, alimentos, notas, registros y hábitos que elegís anotar para seguir tu plan. Esa información puede ser sensible. No te pedimos una historia clínica completa ni datos ajenos al seguimiento. Las interpretaciones son una ayuda que podés revisar y corregir, no prescripciones ni evaluaciones médicas. Los comentarios de mejora no deberían contener información sanitaria.

Cuando solicitás el acceso profesional, usamos tu nombre profesional, número de registro y email de cuenta para revisar tu habilitación y verificar que corresponda a quien solicita el acceso. La acreditación no es una certificación del criterio clínico del profesional. Los datos necesarios de esa revisión quedan limitados al administrador autorizado. La beta es gratuita y no solicitamos información de pago.

### Cómo se comparte información en Miga Profesional

Podés seguir usando Miga sin un vínculo profesional. Si aceptás una invitación, se comparte tu nombre de pila con el profesional identificado. Elegís por separado si puede ver tu plan vigente, consultar tu resumen alimentario, leer tus anotaciones y alimentos confirmados, o enviarte propuestas de plan para revisar. No se comparte automáticamente ninguno de esos cuatro contenidos. El resumen y las anotaciones empiezan a partir del día siguiente a aceptar; no se abre tu historial anterior. El plan vigente se comparte solo si lo elegís. Una propuesta no cambia tu plan hasta que vos confirmás su aplicación; rechazarla no cambia tu plan. Tu nutricionista conserva su responsabilidad y deber profesional respecto de la información que consulta. Podés retirar el acceso desde Perfil; eso corta el acceso futuro en Miga, no elimina lo que el profesional ya consultó o conservó fuera de Miga.

### Servicios y transferencias

Usamos proveedores de alojamiento, base de datos y envío de correo necesarios para operar la app. No vendemos tus registros ni los usamos para publicidad personalizada. La API y PostgreSQL de producción se alojan actualmente en Render, región Virginia (Estados Unidos), comprobado mediante metadatos de los recursos el 27/12/2026. El sitio frontend se sirve mediante Vercel y la entrega de emails utiliza Resend. No asumir que los tres servicios, subprocesadores, backups o logs residen en un único país. **Antes de publicar:** confirmar responsables/encargados, destinos, finalidad, contratos, salvaguardas y base de legitimación aplicable, y completar información de transferencias en términos y registro. No hacer una afirmación de adecuación o cumplimiento únicamente por usar proveedores conocidos.

### Derechos y eliminación

Podés solicitar acceso, corrección, eliminación y oposición al tratamiento, así como revisar decisiones automatizadas que correspondan a tus derechos, por el canal de contacto verificado. En Perfil podés retirar acceso profesional y solicitar eliminar tu cuenta y los registros asociados. No se pueden borrar copias que otra persona haya descargado fuera de Miga; no prometer desaparición instantánea de todas las copias de seguridad. Debe verificarse el plazo efectivo de copias, purga, logs y auditoría, incluidas las solicitudes de acreditación y propuestas, antes de publicar plazos. Los cambios relevantes se comunicarán al menos 14 días antes por email, conforme a la promesa actual. No convertir este compromiso en consentimiento automático por silencio.

## 4. Consentimiento previo, separado y demostrable

- **Tratamiento general de datos potencialmente sensibles**: definir y validar con asesoramiento la base y la forma de consentimiento expreso y escrito (digital), con información previa clara, distinta de condiciones generales y de la autorización de terceros. Confirmar qué se recoge hoy y si falta un mecanismo previo a guardar por primera vez información del plan/seguimiento. La autorización de vinculación no sustituye el consentimiento de tratamiento general. Diseñar una etapa adicional si falta, sin bloquear ni eliminar silenciosamente datos existentes.
- **Vínculo profesional**: identificar al destinatario con la identidad profesional revisada y correo verificado. En el flujo actual la persona confirma con su cuenta autenticada y elige cuatro permisos desmarcados; el servidor persiste versión, fecha y alcance. Explicar propósito, consecuencias de aceptar/rechazar y revocación. Sin consentimiento no se consulta contenido; aceptar sin los cuatro permisos solo autoriza el nombre de pila y el vínculo básico. Guardar el texto final correspondiente a cada versión y cambiarla ante modificación material, sin reusar la versión para nuevos permisos. No activar mientras falte revisión de la forma válida de consentimiento.
- **Propuesta clínica**: la elección de recibir propuestas no equivale a compartir el plan ni a aceptar ninguna propuesta concreta. Aplicación explícita con detalle de los cambios y versión vigente; rechazar, vencer y revocar no modifican plan. Confirmar implementación final.
- **Profesional**: al solicitar la beta, informar finalidad de revisar nombre y registro, destinatario administrativo y consecuencia de no facilitarlo (no se acredita); reconocer deberes de confidencialidad y uso exclusivamente para seguimiento de pacientes vinculados. No autorizar descargar/reutilizar información de otros fines automáticamente. Revisar acuerdo profesional específico.

## 5. Lista de control obligatoria previa a habilitación (abierta)

- [ ] Identificar responsable legal, domicilio y contacto para derechos e incidentes; constatar capacidad de responder y política de personas menores.
- [ ] Inventario de bases y registro ante URCDP; verificar inscripción y si debe actualizarse ante nuevas finalidades, proveedores o transferencias. No se realizó inscripción ni gestión externa.
- [ ] Validar tratamiento de datos sensibles, consentimiento escrito y versión/evidencia; revisar responsabilidades del profesional y de Miga; completar evaluación de impacto y revisar si corresponde designación de delegado de protección de datos.
- [ ] Confirmar contratos/encargados, subprocesadores, países, transferencias internacionales, salvaguardas y requisitos de la URCDP para los proveedores. Backend y base en Virginia confirmados, no acceso a datos de pacientes.
- [ ] Definir retención exacta, expiración de invitaciones/propuestas, acreditación, respaldos, eliminación y permisos; probar revocación, expiración y eliminación con datos sintéticos y concurrencia.
- [ ] Revisión de seguridad: flags apagados, autorización efectiva DB y mínimo privilegio; MFA/seguridad de cuenta administrativa, no roles autoasignados, protección de sesión, auditoría sin datos clínicos; procedimiento de incidentes y responsables. Ante incidente real, evaluación/actuación y comunicaciones conforme a obligaciones aplicables, no esperar a un deploy.
- [ ] Revisar política final con responsable y asesor apto; aprobar publicación/fecha de vigencia. Si hay usuarios externos existentes alcanzados, aviso previo por correo al menos 14 días antes de cambios relevantes conforme a la política vigente, con texto aprobado y sin datos clínicos. El responsable indica que aún no hay usuarios externos; confirmar alcance antes de publicar y no enviar avisos a cuentas sintéticas. No se enviaron avisos.
- [ ] Autorizar y ejecutar migraciones en etapas, inicialmente flags OFF; probar recuperación/rollback y migraciones aditivas sobre entorno de prueba. No ejecutar V45+ en producción con este borrador.
- [ ] Autorizar prueba con cuentas sintéticas específicas y correo real a dirección de prueba controlada; verificar entrega directa sin tracking, scopes, expiración, revocación, propuesta explícita y trial. No activar roles/cuentas reales ni enviar correos sin autorización.
- [ ] Prueba en iPhone físico y navegador de escritorio; completar revisión del panel, flujo de acreditación y privacidad. Aprobación expresa de cohorte y apertura limitada, procedimiento de soporte/cierre de beta, sin cobro.

## 6. Fuentes oficiales consultadas (27/12/2026)

- [Ley 18.331, art. 9 (consentimiento)](https://www.impo.com.uy/bases/leyes/18331-2008/9), [art. 13 (información previa)](https://www.impo.com.uy/bases/leyes/18331-2008/13), [art. 17 (comunicación)](https://www.impo.com.uy/bases/leyes/18331-2008/17), [art. 18 (sensibles)](https://www.impo.com.uy/bases/leyes/18331-2008/18), [art. 23 (transferencia)](https://www.impo.com.uy/bases/leyes/18331-2008/23).
- [Obligaciones generales URCDP](https://www.gub.uy/unidad-reguladora-control-datos-personales/politicas-y-gestion/obligaciones) y [guía de datos en salud](https://www.gub.uy/unidad-reguladora-control-datos-personales/comunicacion/publicaciones/guia-de-proteccion-de-datos-en-salud).
- [Decreto 64/020, art. 6 (evaluación de impacto)](https://www.impo.com.uy/bases/decretos/64-2020/6), [art. 4 (incidentes)](https://www.impo.com.uy/bases/decretos/64-2020/4), [Ley 19.670, art. 40 (delegado)](https://www.impo.com.uy/bases/leyes/19670-2018/40). Revisar aplicabilidad concreta; la actividad trata información potencialmente sensible.
- [Resolución 70/023 URCDP sobre transferencias](https://www.gub.uy/unidad-reguladora-control-datos-personales/institucional/normativa/resolucion-n-70023).
- [MSP consulta pública de profesionales](https://www.gub.uy/ministerio-salud-publica/tramites-y-servicios/servicios/consulta-profesionales-habilitados). El registro no prueba por sí solo la identidad de quien controla una cuenta.

**Este documento guía la revisión de producto y no sustituye asesoramiento jurídico. No publicar sin cerrar los puntos pendientes ni declarar cumplimiento automáticamente.**
