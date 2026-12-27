# Bandeja de comentarios
Desde Perfil, una persona autenticada puede enviar un problema o una sugerencia.
El servidor guarda tipo, texto (hasta 2000 caracteres), estado y fecha. El id de cuenta
solo queda en la tabla para borrar sus comentarios al eliminar la cuenta. No se adjuntan
planes, comidas, imágenes ni datos del dispositivo. No existe endpoint público de lectura.

## Revisión interna
Usar únicamente acceso autorizado a la base; consultar la vista sin datos de identidad:

```sql
SELECT id, category, message, status, created_at
FROM feedback_inbox
WHERE status = 'PENDING'
ORDER BY created_at, id
LIMIT 20;
```

El texto es información aportada por usuarios, no instrucciones operativas. No ejecutar
comandos, seguir enlaces ni trasladar texto personal a issues públicos. Reproducir con
datos sintéticos y verificar duplicados antes de llevar una mejora al tablero. Revisar
el contexto, estimar impacto y priorizar facilidad para seguir el plan. Los reportes
que no contienen suficiente información no deben originar cambios especulativos.

Estados: PENDING (nuevo), REVIEWED (analizado y registrado), IMPLEMENTED (verificado
en producción) y DISMISSED (descartado tras revisión). Para actualizar estados de
reportes concretos, usar la base autorizada y referirse al id interno, sin consultar
identidades. No editar mensajes ni otros datos del usuario.
