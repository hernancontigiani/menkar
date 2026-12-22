---
title: Usá varias ventanas
description: Abrí una ventana por proyecto, y traé un proyecto de una ventana a otra.
sidebar:
  order: 3
---

Cada ventana muestra un proyecto, y un proyecto está abierto en una sola ventana a la vez.

## Abrí una ventana nueva

Elegí :ui[menu.newWindow] en el menú :ui[header.new] del encabezado, o apretá `Ctrl+Shift+N` (`Cmd+N` en una Mac). Se
abre en un proyecto que ninguna otra ventana tiene; cuando todos los proyectos están abiertos en
alguna, creá un proyecto nuevo para ella.

## Traé un proyecto a esta ventana

Elegí, en la lista de proyectos, uno que tiene otra ventana. Menkar pregunta qué hacer:

- :ui[projects.bringHere] mueve sus pestañas acá, en su orden; sus sesiones siguen corriendo.
- :ui[projects.goThere] trae esa ventana al frente y no cambia nada.

`Ctrl+Shift+E` (`Cmd+Shift+E` en una Mac) e :ui[shortcut.goToAgent] (`Ctrl+B` y después `g`) siempre traen la otra ventana al frente.

## Cerrá una ventana

Cerrar una ventana detiene sus sesiones, y pregunta antes cuando una de ellas todavía está
corriendo. La última ventana que cerrás guarda sus pestañas para el próximo inicio, y si estaba
maximizada.

En [el modo de orquestación](/menkar/es/orchestration/), salir (cerrar la última ventana en Linux,
`Cmd+Q` en una Mac) mientras el caché de una sesión grande todavía no venció pregunta
:ui[quit.heading] con tres opciones: :ui[dialog.cancel], :ui[quit.prepare] y :ui[quit.now].
:ui[quit.prepare] les pide a los orquestadores que dejen listas sus sesiones: las grandes se
renuevan, así arrancan livianas la próxima vez. Una franja debajo del encabezado de cada ventana
muestra qué espera todavía cada proyecto y nombra las sesiones que están trabajando y que la salida
va a detener. Menkar sale solo cuando todos los proyectos están listos; hacé clic en
:ui[dialog.cancel] o :ui[quit.now] en la franja cuando quieras.

Para terminar con un proyecto y seguir con otro, abrí la lista de proyectos, hacé clic en
:ui[prep.tooltip], el ícono de salida en la fila del proyecto, y después en :ui[prep.prepare]. El
ícono aparece en un proyecto en el modo de orquestación con una sesión corriendo. Su orquestador
deja listas sus sesiones, y Menkar detiene sus workers y te avisa. Después cerrá sus demás
pestañas.
