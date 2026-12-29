# Auditoría editorial de Miga · 29/12/2026

## Criterio

Miga tiene que ayudar a seguir un plan sin que la persona tenga que leer un manual. El texto debe responder **qué veo, qué puedo hacer y qué cambia si lo hago**. Si una frase no responde ninguna de esas preguntas o repite un título, botón o estado, sobra. Una instrucción necesaria se muestra cuando hace falta, no en todas las pantallas. Voseo rioplatense, términos coherentes, sin presuponer nutricionista; «paciente» sólo dentro del contexto profesional.

Se revisaron los textos estáticos de la interfaz (portada, autenticación, bienvenida, Hoy, Semana, Mi plan, Perfil, invitaciones, profesional, administración, demo y componentes comunes), los mensajes de error fijados en el frontend y los correos transaccionales. Se contrastaron las frases con los flujos y las reglas de diseño. Las notas, nombres, planes y datos que escribe una persona no son copy de Miga y no se editaron. No es una auditoría legal ni una revisión de cada mensaje dinámico devuelto por el backend.

## Hallazgos y decisiones por superficie

| Superficie | Hallazgo | Decisión |
| --- | --- | --- |
| Portada | Algunos párrafos explican lo que ya muestra la demo interactiva. | Acortar beneficios y pasos; conservar titular, propuesta para personas con o sin nutri, importación explícita, admisión profesional y autorización de compartir. Mantener la guía de instalación y su enlace. |
| Ingreso, registro, recuperación y verificación | En general breves; «Error desconocido» no ayuda a actuar. El requisito de contraseña sí es útil antes del error. | Mensajes de fallo concretos; conservar verificación, requisitos y recuperación. No modificar respuestas de seguridad. |
| Bienvenida y carga inicial | El título y las explicaciones repiten la acción. Ejemplo de porciones sí orienta. | Instrucciones breves por paso, mantener colaciones, hora opcional, equivalencias y ejemplo. No presuponer que toda persona tiene nutricionista. |
| Hoy: registro, sugerencias y preguntas | Repetir qué hace el campo no aporta; sí importa distinguir guardar directo, ajustar, respuesta flexible y descarte. | Mantener acciones explícitas, confirmación de borrado y errores accionables. Simplificar lo de siempre. |
| Hoy: Así lo entendí y correcciones | Introducción extensa y aviso al guardar repetido. «Usar siempre» cambia reglas personales, no porciones del plan: información indispensable. | Una frase para alcance y una para regla futura; usar el mismo nombre en todas las correcciones. Mostrar resultado y Deshacer juntos; eliminar el pie redundante, conservar enlace a Tus alimentos. |
| Semana | Tarjeta y planilla son claras, no añadir explicaciones generales. El exportador repetía información y afirmaba que Miga no comparte con nadie. | Mantener leyenda, estado, fecha, resumen y significado de datos faltantes. Cambiar «Exportar para tu nutri» por «Exportar semana» y explicar el alcance concreto de Excel/PDF/resumen sin promesa absoluta sobre el producto. |
| Mi plan y sus ajustes | Estados vacíos largos junto a botones; advertencias de conflicto, confirmación y archivo sí importan. | Recortar estados vacíos y copia de equivalencia. Mantener confirmación de agregar, efectos de eliminar/archivar, unidades y límites. |
| Importar plan | Se repite la advertencia sobre cantidades y se acumula texto antes de revisar. | Resumir lectura local y confirmación. Mantener advertencia de PDF parcialmente legible, no transformar gramos a porciones, días, grupos en cero y reemplazo del plan. |
| Perfil | Desplegar dos guías a la vez empuja las opciones; la aclaración sobre Instagram sirve antes de entrar pero no aquí. El formulario no se plegaba desde su tarjeta. | Hoja de instalación con un dispositivo por vez; indicación de Instagram sólo en portada. Permitir plegar feedback conservando el borrador; cancelar explícito descarta. Textos de datos y privacidad obligatorios se conservan. |
| Invitaciones y vínculo profesional | Son decisiones de datos, no ayuda incidental. Hay textos largos porque delimitan acceso, inicio del período, revocación y efectos. | Mantener permisos separados, alcance y consecuencias. Si se modifica su presentación en el futuro, conservar las condiciones completas y revisar consentimiento. |
| Profesional: pacientes, plan, resumen, anotaciones | Algunos encabezados y leyendas reiteran contenido; la diferencia entre sin registro y cero debe permanecer. | Recortar indicaciones redundantes, conservar permisos, procedencia de registros y no equiparar porciones con cumplimiento. Compartir componentes en demo. |
| Profesional: acreditación y propuesta | Información de habilitación, revisión, límites de invitaciones y efecto de aceptar una propuesta es funcional y relevante. | Conservar requisitos, confirmaciones y límites. No hacer parecer que el nutricionista puede cambiar directamente el plan. |
| Administración | Muchas etiquetas aclaratorias y tecnicismos (DAU/WAU/MAU). Cuando se mide algo, el denominador, rango y cobertura son imprescindibles. | Proponer en fase posterior definiciones plegables junto a las métricas. No activar medición, ni quitar restricciones/definiciones, ni inferir abandono nutricional. |
| Demo | Copia debe coincidir con la experiencia real; algunas aclaraciones existen para evitar confundir datos inventados con pacientes reales. | Actualizar componentes compartidos y aclaración breve de editor/interpretación. No retirar identificación del entorno interno, ni simular permisos reales ni acceso clínico. |
| Privacidad y términos | Requiere corrección de fondo, no sólo estilo: la declaración absoluta de no compartir no refleja el vínculo voluntario con profesionales; la lista de datos no enumera toda la información ya usada (nombre, fecha de nacimiento opcional, registros, vínculos); el texto sobre interpretación no distingue plan, importación revisada y anotaciones interpretadas. | Separar revisión de política y condiciones de tratamiento de la auditoría de copy. No publicar nueva política sin autorización, verificación de alcance y procedimiento de notificación que ya promete. El domicilio sigue pendiente de la decisión del titular. |
| Correo y errores del servidor | Enlaces de verificación, recuperación e invitación explican acción, vencimiento y qué hacer si no se esperaban; aportan. Hay términos técnicos en errores de API que podrían llegar a pantalla. | Mantener correos transaccionales. En una etapa de estabilidad, mapear códigos a un mensaje humano y acción; no cambiar códigos ni filtrar errores sensibles. |

## Ejemplos del primer incremento

- «Cada cosa que escribiste, cómo la conté y con qué regla...» → «Corregí esta comida. “Usar siempre” guarda una equivalencia para próximas anotaciones, sin cambiar las porciones de tu plan.»
- «Lo que resolviste queda en Mi plan → Tus alimentos. El plan de tu nutri no cambia.» → se elimina la repetición; la confirmación de guardado y el enlace **Tus alimentos en Mi plan** permanecen.
- «Todavía no tenés hábitos. Sirven para registrar acciones y metas de tu día o semana. Tocá Agregar hábito para crear uno.» → «Todavía no tenés hábitos. Tocá Agregar hábito.»
- «En tres pasos vamos a preparar tus comidas. Si tenés un plan de tu nutricionista, tenelo a mano.» → «Si tenés un plan, tenelo a mano.»
- «No incluyas datos personales ni información de salud. Usamos tu comentario para mejorar Miga.» → «No incluyas datos personales ni de salud.»

## Regla editorial de revisión

Antes de agregar texto: 1) ¿la estructura ya dice lo mismo? 2) ¿es imprescindible para decidir ahora? 3) ¿puede estar debajo de un detalle opcional? 4) ¿es preciso sobre qué se guarda, comparte, borra o cambia? 5) ¿se entiende sin conocer Miga ni tener nutricionista? 6) ¿el mismo concepto tiene el mismo nombre en la demo? Preservar nombres accesibles, estado y foco. No quitar una advertencia importante sólo para reducir caracteres.
