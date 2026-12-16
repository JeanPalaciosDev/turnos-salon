# Protocolo del conocimiento de turnos-salon

## Leer (en este orden, sin explorar el directorio)

1. `.kiro/00_Index.md`: elige el área de la tarea.
2. `.kiro/MOCs/MOC_<área>.md`: revisa la tabla de tipo y resumen.
3. La nota concreta, solo si su resumen coincide.
4. Si vas a tocar un área: `.kiro/knowledge/gotchas.md` y la sección que te toca.
5. Si necesitas un procedimiento: `.kiro/skills/README.md` y la skill que coincida.

## Escribir (al terminar una tarea con algo reutilizable)

1. Crea la nota en `.kiro/knowledge/` (`kebab-case.md`) con este frontmatter:

   ```yaml
   ---
   area: <una de las áreas del índice>
   tipo: Canónico | Bug | Feature | Diseño | Operativo | Pendiente | Observación | Decisión | Verificación | Índice
   resumen: "<una línea que diga de qué trata>"
   actualizado: AAAA-MM-DD
   ---
   ```

2. Agrega una fila en el MOC de su área, con `[[nombre]]`, tipo y resumen.
3. Si es un gotcha, escríbelo en la nota del tema y agrega una línea en `knowledge/gotchas.md`
   apuntando a su sección. No crees una nota solo para un gotcha.
4. Si cambia una regla de negocio, marca la nota anterior con `superseded: <nota nueva>` en su
   frontmatter y enlaza la nueva.
5. No dupliques: busca primero en el MOC del área.
6. Si la tarea cambia el estado del trabajo, actualiza también `specs/mvp-turnos/tasks.md`
   (y `docs/checklist-dispositivo.md` si se probó en el teléfono).
7. Una migración nueva agrega su fila en [[migrations-catalog]].

## Mantenimiento

- Una nota que pase de unos 15 KB se parte por tema.
- Las afirmaciones marcadas `[VERIFICAR]` se revisan contra el código o el destino real antes
  de confiar en ellas.
- Las notas de sesión (historia) se conservan, pero lo canónico se resume en la nota del tema.
