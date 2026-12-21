---
name: notas-agentes
description: >-
  Diario de agentes en el vault de notas de Herdr (~/herdr-notas/agentes/<día>/). Cada agente
  tiene una nota diaria propia; con "diario" escribe el resumen de lo que hizo hoy y la enlaza
  con las notas de los otros agentes que tengan relación (enlaces [[...]] de Obsidian); sin
  argumentos, o con un tema, consulta sus notas y las de los otros agentes para retomar contexto.
  Se lanza sola a las 18:30 en cada agente con actividad ese día. Úsala también cuando el usuario
  diga "consulta tus notas", "mira las notas de los otros agentes", "documenta lo de hoy",
  "apunta el progreso", "qué hicieron los otros agentes", "conecta las notas" o "usa la skill
  notas-agentes en modo diario" (así se lo pide el temporizador a los agentes Codex).
argument-hint: "[diario [YYYY-MM-DD] | <tema a buscar>]"
---

# Notas de agentes

El vault es `~/herdr-notas` (Obsidian). Cada sesión de agente (Claude Code o Codex) tiene **una nota por día**:
`agentes/<YYYY-MM-DD>/<YYYY-MM-DD> <repo> <sesión8>.md`. El panel Notes de Herdr abre esa nota
cuando el usuario enfoca al agente, así que es lo que él lee para saber qué hiciste.

Todo sale de `herdr-agent-work` (en el PATH), que identifica tu sesión solo:

| Comando | Qué da |
|---|---|
| `herdr-agent-work note --create` | ruta de tu nota de hoy (la crea con plantilla si falta) |
| `herdr-agent-work summary` | JSON con tus worktrees (repo, rama, ruta), PRs (URL, repo, número), título y nota |
| `herdr-agent-work files` | JSON con los ficheros que cambiaste, por repo y rama |
| `herdr-agent-work notes [--date YYYY-MM-DD]` | notas de todos los agentes de ese día |

## Modo `diario [YYYY-MM-DD]` (lo dispara el temporizador de las 18:30, o el usuario)

Sin fecha es hoy. Con fecha (el temporizador la pone cuando recupera un día en que el portátil
estaba suspendido a las 18:30) la nota es la de **ese día** y en "Hecho" va solo lo que hiciste
ese día: en los pasos de abajo añade `--date YYYY-MM-DD` a `note` y a `notes`, y usa las marcas
de tiempo de tu conversación para separar ese día de los siguientes.

1. `herdr-agent-work note --create` y `herdr-agent-work summary`. Lee tu nota: puede tener
   texto del usuario o de una ejecución anterior de hoy. **Actualiza, no dupliques ni borres**
   lo que escribió el usuario.
2. Rellena `## Hecho hoy` con viñetas cortas y factuales, solo del día de la nota (mira tu conversación;
   lo de días anteriores ya está en otras notas):
   - qué se hizo y para qué, con el ticket (`ENG-xxxx`) si lo hay;
   - repo y rama de cada cambio; PRs con su URL; worktrees creados (ruta);
   - resultados medidos (filas, particiones, tests) en vez de "funciona".
3. `## Pendiente`: lo que quedó a medias o bloqueado y qué falta para seguir. Vacío si nada.
4. Conexiones: `herdr-agent-work notes` y lee las notas de **los otros** agentes de hoy (y, si
   tu trabajo viene de días anteriores, tu nota anterior: `ls ~/herdr-notas/agentes/*/*<sesión8>.md`).
   Hay relación si comparten ticket, repo/rama, cliente o planta, o si una depende de la otra
   (un PR que otra necesita, un dato que otra corrigió). Por cada relación real:
   - en tu `## Relacionado`: `- [[<nombre del fichero sin .md>]]: <por qué, una línea>`;
   - en la nota del otro agente, **solo** en su sección `## Relacionado`, el enlace de vuelta
     a la tuya con el motivo. No toques nada más de su nota.
   Sin relación clara, no enlaces: un enlace forzado ensucia el grafo de Obsidian.
5. Responde en una línea con la ruta de la nota y cuántos enlaces añadiste. Nada más: el usuario
   no está mirando y no hay que abrir conversación.

## Modo consulta (sin argumentos, o con un tema)

1. Tus notas: `ls ~/herdr-notas/agentes/*/*<sesión8>.md` (ese identificador de 8 caracteres
   sale en la ruta de `note`). Léelas de la más reciente hacia atrás.
2. Las de los otros agentes: `herdr-agent-work notes` de hoy y de los últimos días hábiles
   (`--date`); si hay tema, `grep -ril "<tema>" ~/herdr-notas/agentes` primero.
3. Resume al usuario lo relevante para la tarea actual: qué hay hecho, por quién (nota con
   enlace) y qué sigue pendiente. Luego sigue con la tarea.
   En PowerShell (Windows) usa `Get-ChildItem` y `Select-String -Path ... -Pattern` en lugar de `ls` y `grep -ril`.

## Reglas

- Escribe solo dentro de `~/herdr-notas/agentes/`. Nada de secretos, tokens ni contraseñas en
  las notas (si alguno apareció en la conversación, no lo copies).
- Fechas absolutas (`2026-12-14`), nunca "ayer" u "hoy" dentro de la nota.
- Frontmatter y encabezados de la plantilla se mantienen: Notes y Obsidian dependen de ellos.
