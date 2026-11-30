# Changelog

Todas las versiones notables del módulo se documentan aquí.
El formato sigue [Keep a Changelog](https://keepachangelog.com/es-ES/1.1.0/)
y el versionado sigue [SemVer](https://semver.org/lang/es/).

## [1.0.0] — sin publicar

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
