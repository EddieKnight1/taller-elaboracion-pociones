# Changelog

Todas las versiones notables del módulo se documentan aquí.
El formato sigue [Keep a Changelog](https://keepachangelog.com/es-ES/1.1.0/)
y el versionado sigue [SemVer](https://semver.org/lang/es/).

## [1.0.2] — sin publicar

Editor de pociones. **Nada probado todavía dentro de Foundry**: solo en
simulación (stubs de Foundry 14, las ventanas en un navegador real y los datos
de dnd5e 6.1.2).

### Añadido

- **Editor de pociones** (*Configurar ajustes → Módulos → Editar pociones*,
  solo el rol Gamemaster; el Asistente lo ve en solo lectura).
  - **Tabla de pociones:** todas, agrupadas por categoría, con su rareza, su
    CD y su coste. Se pueden activar o desactivar (las desactivadas no salen
    en el taller) y fijar una CD o un coste propios; vacío, usan los de su
    rareza, como hasta ahora.
  - **Editor de cada poción:** nombre, descripción breve, categoría, rareza,
    CD, coste, tipo de daño del percance, si tira dados, si se bebe y objeto
    de origen. Enseña lo que da cada una de las 8 combinaciones de aciertos y
    fallos (calidad, efectos, inconvenientes, percances y precio de venta de
    esa poción) y las tablas de efectos adicionales e inconvenientes tal como
    le salen a esa poción.
  - **Tablas editables:** añadir, quitar, reordenar y editar resultados, con
    su automatización (los tipos de siempre: dados de curación o daño,
    duración, PG temporales, condiciones, velocidad, desventaja, agotamiento,
    cantidad, beber como reacción…) y sus variantes para pociones raras, sin
    dados o que no se beben. Por defecto se edita la tabla de la categoría,
    compartida por todas sus pociones; una poción puede tener su tabla propia.
  - **Pociones nuevas:** botón *Nueva poción*, o soltar un objeto de un
    compendio en la tabla. Se lee del objeto el nombre, la rareza, el
    identificador, si cura o hace daño (para proponer la categoría), el tipo
    de daño, si es un aceite y la actividad de beber. Lo que no se puede
    deducir se avisa. Si el objeto ya es una poción del Taller, se abre su
    editor en vez de duplicarla. Las legendarias y artefactos se tratan como
    muy raras y exigen CD y coste propios.
  - Soltar un objeto en el editor cambia el origen de esa poción sin tocar lo
    demás.
- `game.tallerPociones.openPotionEditor()`.

### Cambiado

- **El dado de cada tabla es su número de resultados.** Con las tablas del
  módulo sigue siendo 1d6; si añades uno, 1d7.
- La CD y el coste de una elaboración salen de la poción (con lo editado) y
  el precio de venta se calcula sobre lo que se cobró de verdad.
- El compendio del mundo genera también las pociones creadas en el editor y
  deja fuera las desactivadas. Si cambias el origen de una poción, la copia
  antigua del compendio deja de usarse y *Actualizar* la rehace.
- Las fórmulas de PG temporales admiten `2d4+2` o un número fijo, además de
  `1d6`.

### Notas

- Lo editado se guarda en un ajuste de mundo oculto (`potionConfig`). Las
  pociones ya elaboradas no cambian. *Restablecer todo* lo deshace entero.
- Solo se guarda lo que difiere del módulo: lo que no toques seguirá
  recibiendo los cambios de versiones futuras.

## [1.0.1] — 2026-12-04

Versión de correcciones. **Nada probado todavía dentro de Foundry**: solo en
simulación, con los datos reales de dnd5e 6.1.2.

### Corregido

- **Pociones que no llegaban a la ficha con compendios traducidos.** Las
  pociones se buscaban solo por nombre, y con una traducción de compendios
  activa (Babele o similar) el nombre cambia: la Poción de leer la mente sale
  como "Poción de lectura de mentes" y no se encontraba. Se cobraba la
  elaboración y no se creaba nada. Ahora se busca, dentro de cada compendio,
  primero por el `_id` de dnd5e, después por su identificador y solo al final
  por el nombre. Lo mismo al generar el compendio del mundo, que también se
  quedaba sin esa poción: si te falta, pulsa **Actualizar** en el menú del
  compendio.
- **El chat no decía si la poción había llegado a la ficha.** El mensaje del
  resultado añade ahora una línea con lo que se ha creado o, si no se ha
  podido, el motivo.
- **Efectos aplicados dos veces.** Con el jugador y el GM conectados, al beber
  una poción los dos clientes podían aplicar los efectos. Ahora solo los
  aplica el cliente de quien la usa.
- **Efectos en el formato de Foundry 14.** Los efectos de las tablas y de los
  percances se escribían al estilo de Foundry 13 (`changes` con `mode` y
  `duration.seconds`) y podían quedarse sin efecto mecánico. Ahora usan
  `system.changes` con `type` y `phase` y la duración `{value, units}`, como
  los de dnd5e 6. Las pociones elaboradas con la 1.0.0 o con La Taberna se
  convierten al beberlas.
- ***Llamativa* no daba desventaja en Sigilo.** Usaba una bandera que dnd5e no
  reconoce; ahora usa el modo de tirada de la habilidad.
- ***Vigorizante*: los PG temporales no bajaban al recibir daño**, porque un
  efecto los fijaba. Ahora se suman a la ficha al beber, solo si superan los
  que ya tienes, y queda un recordatorio con la duración.
- ***Rígida*** usa la clave de velocidad de dnd5e 6
  (`movement.speeds.walk`).
- ***Persistente* y *Fugaz* no cambiaban nada** en las pociones de 2024, que
  traen su propia duración en el efecto (p. ej. invisibilidad, vuelo). Ahora
  se escala también esa duración.
- ***De reflejo* subía a reacción todas las actividades**, también la de
  exhalar de la Poción de aliento de fuego. Ahora solo la de beber; si no se
  puede saber cuál es, queda como "aplícalo a mano".
- **Dados de más o de menos y resultados maximizados sobre fórmulas
  personalizadas** se daban por aplicados sin cambiar nada. Ahora quedan como
  "aplícalo a mano".
- **Compendio del mundo: ediciones del GM en los efectos.** La huella que
  detecta si el GM ha editado una poción no miraba los cambios ni la duración
  de sus efectos (en Foundry 14 están en `system.changes`), así que
  "Actualizar" podía pisar esas ediciones. Ahora los mira. Las huellas de la
  1.0.0 se reconocen y se pasan a la fórmula nueva al actualizar.
- **Poción de invisibilidad:** rareza rara (SRD 5.2.1) en vez de muy rara, lo
  que baja su CD a 14 y su coste al de las raras.
- **Poción de veneno:** la descripción del catálogo dice 4d6 y la salvación
  para no quedar Envenenado, como en el SRD 5.2.1.

## [1.0.0] — 2026-11-30

Primera versión como módulo propio. Hasta ahora el Taller formaba parte de La
Taberna de las Apuestas (hasta su 1.2.1); en la 1.3.0 de La Taberna se separó
aquí. El historial anterior está en el
[CHANGELOG de La Taberna](https://github.com/EddieKnight1/taberna-apuestas/blob/main/CHANGELOG.md).

### Corregido

- **Las pociones elaboradas gastaban una acción en vez de una acción
  adicional.** El Taller clonaba la poción del compendio y heredaba su
  activación, y en el SRD de 2014 (`dnd5e.items`, el compendio por defecto)
  todas las pociones son de acción. Ahora la activación se corrige siempre a
  **acción adicional** al crear la poción, que es la regla general del SRD
  5.2.1, venga del compendio que venga. El Aceite de resbalar no se toca.
- **"De trago rápido" no mejoraba nada** con el compendio por defecto: bajaba
  la poción de acción a acción adicional, que ya es la regla. Ahora, como la
  poción siempre parte de acción adicional, el resultado (renombrado **"De
  reflejo"**) la sube a **reacción**.
- **Cinco pociones no se encontraban en el compendio de 2024** porque allí se
  llaman distinto: Poción de curación mayor, superior y suprema, y Fuerza de
  gigante de las colinas y de piedra. Se añaden sus nombres de 2024.
- **Elección estable entre homónimos.** `dnd5e.equipment24` trae dos "Potion
  of Healing". Ahora se prefiere la poción mágica con rareza y, a igualdad, la
  de `_id` menor, en vez de la primera que llegue en el índice.
- **Ventanas sin scroll.** Las ventanas de ajustes crecían con el contenido y
  en pantallas pequeñas no se veía el final ni el botón de Guardar. Ahora
  tienen altura máxima, se pueden redimensionar, la lista hace scroll y la
  barra de Guardar se queda fija abajo.

### Añadido

- **Compendio de pociones del mundo** (`world.taller-pociones`). El GM lo
  genera desde los ajustes con las pociones del catálogo ya corregidas, y el
  Taller lo consulta antes que ningún otro. Sus pociones se pueden editar y
  las ediciones se respetan al actualizarlo. Solo el rol Gamemaster puede
  generarlo; asistentes y jugadores solo lo consultan.
- **Código puente con La Taberna de las Apuestas** (se retira en la próxima
  versión):
  - Copia, una sola vez, los ajustes del Taller que el GM tenía en La Taberna.
  - Adopta la macro "Taller de Elaboración" que creó La Taberna, sin moverla
    del hotbar.
  - Lee las pociones elaboradas con La Taberna y aplica sus efectos al
    beberlas.
  - Macro **"Taller: convertir pociones de La Taberna"** (solo GM): recorre la
    carpeta de actores "Jugadores", pasa las pociones al espacio del Taller,
    les corrige la activación y convierte los efectos activos. Hace primero
    una pasada de prueba y pide confirmación.

### Cambiado

- **Compendios de origen por defecto:** `dnd5e.equipment24` (reglas de 2024)
  primero y `dnd5e.items` (SRD 2014) después.
- Id del módulo `taller-elaboracion-pociones`; las pociones nuevas guardan sus
  datos en `flags.taller-elaboracion-pociones`. API en `game.tallerPociones`.
- **Workflow de publicación:** además de comprobar el tag y la sintaxis,
  valida `module.json` y que existan los ficheros que declara, usa Node 22 y
  fija en el `module.json` publicado la URL de descarga de esa versión
  concreta (el `manifest` sigue apuntando a la última).
- Clases CSS con prefijo `taller-` para no chocar con La Taberna cuando están
  las dos activas.
