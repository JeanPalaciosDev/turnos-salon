# Pipeline canónico impl-test-design — turnos-salon

Secuencia de fases que recorre el agente único `generalist-turnos` él mismo. No hay delegación
ni DAG de subagentes: el agente elige la variante por el tipo de tarea y ejecuta las fases
en el orden recomendado. `{task}` es un marcador mental de "la tarea en curso", no una
variable que algún motor sustituya. Donde una fase se marca "independiente", significa que
no depende de otra: puedes hacerla en cualquier momento tras su prerrequisito, no de forma
concurrente.

Reglas del repo que TODA variante respeta (de `working-rules.md`):

- Sin `git commit`/`push`; cambios en working directory para revisión manual.
- Windows/PowerShell: comandos separados por `;`, no `&&`.
- No arrancar `expo start` ni watchers de forma bloqueante.
- No marcar E2E como validado sin development build en dispositivo.
- Montos enteros en unidad mínima; soft deletes con `is_deleted`; offline-first.

---

## Variante A — Feature de UI (pantalla/componente)

```text
1. INVESTIGAR → reúne contexto: pantallas/componentes existentes, tokens de tema, patrón del design.md relevante a {task}.
2. DISEÑO     → implementa la UI en apps/mobile según design.md; corre `npx tsc --noEmit`.
3. VERIFICAR  → `npx tsc --noEmit` + tests de lógica pura si {task} tocó packages/core.
4. SEGURIDAD  → revisa que no se expongan secretos ni se rompa el scope de datos.
```

VERIFICAR y SEGURIDAD son independientes entre sí; hazlas tras DISEÑO en el orden que prefieras.

## Variante B — Feature de lógica/datos (packages/backend)

```text
1. INVESTIGAR   → contexto de dominio, validadores/permisos existentes, restricciones (enteros, soft delete, server-wins).
2. ARQUITECTURA → plan por pasos: qué módulos/capas, contratos, impacto en migraciones.
3. IMPLEMENTAR  → escribe código; `npm run build` + `npm run test` tras tocar core/models, `npx tsc --noEmit` tras tocar la app.
4. TESTEAR      → tests de la lógica nueva/modificada; corre y reporta pass/fail.
5. SEGURIDAD    → RLS/RPCs/permisos/secretos.
```

TESTEAR y SEGURIDAD son independientes entre sí; hazlas tras IMPLEMENTAR en el orden que prefieras.

## Variante C — Bug fix

```text
1. REPRODUCIR  → test que reproduce el fallo (rojo antes del fix). Si es E2E-only, describe el caso; no bloquea.
2. CORREGIR    → corrige; re-verifica build/test/tsc.
3. VERIFICAR   → el test de reproduce pasa (verde después) + no rompe otros.
```

## Variante D — Cambio de schema / seguridad

```text
1. ARQUITECTURA → diseña la migración numerada (no editar aplicadas) y el impacto en RLS/sync/GiST.
2. IMPLEMENTAR  → aplica migración + código; verifica.
3. AUDITAR      → RLS/RPCs/privacidad entre cuentas/service-role.
4. TESTEAR      → cobertura de la lógica afectada.
```

AUDITAR y TESTEAR son independientes entre sí; hazlas tras IMPLEMENTAR en el orden que prefieras.

---

## Loop de revisión

Si en las fases de TESTEAR o SEGURIDAD/AUDITAR detectas un `NEEDS_CHANGES`, vuelve a la fase
de IMPLEMENTAR/DISEÑO con el hallazgo y re-verifica (tope ~3 iteraciones). `BLOCKED` → escala
al usuario. No cierres la tarea al usuario con un `NEEDS_CHANGES` abierto.
