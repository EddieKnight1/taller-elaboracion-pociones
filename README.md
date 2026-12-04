# El Taller de Elaboración de Pociones

Módulo de Foundry VTT para elaborar pociones de D&D 5e con un desafío de
habilidades de tres rondas. Lo que sale en las tablas —y lo que sale mal—
acaba en el objeto, con los efectos automatizados sobre la ficha.

Hasta la versión 1.2.1 formaba parte de
[La Taberna de las Apuestas](https://github.com/EddieKnight1/taberna-apuestas).
En la 1.3.0 de La Taberna se separó en este módulo propio. Si vienes de allí,
lee [Si vienes de La Taberna de las Apuestas](#si-vienes-de-la-taberna-de-las-apuestas).

- `game.tallerPociones.openWorkshop()` abre el Taller.
- `game.tallerPociones.diagnose()` vuelca en la consola (F12) la versión, el
  sistema y los ajustes, si algo no responde.

## Elaboración de Pociones

> Basado en el **"Potion Brewing Minigame"** de **Sanctum of Maps**
> ([enlace al original](https://www.patreon.com/sanctumofmaps/posts/potion-brewing-d-156380492)).
> Ver [Créditos](#créditos) para el detalle de qué viene de ahí y qué es
> adaptación propia.

Es un juego de **un solo jugador**: no hay rival, no hay bote y el premio no
es oro sino un objeto en la ficha.

**Cómo funciona.** El jugador elige una poción del catálogo (24 pociones en
cinco categorías). Esa elección fija la CD y el coste: la dificultad no es
aleatoria, se paga por ella. El coste se cobra al empezar y **no se devuelve
aunque la elaboración fracase** — ese riesgo es lo que justifica que elaborar
salga mucho más barato que comprar.

| Rareza | CD | Precio de referencia en tienda | Coste por defecto |
|---|---:|---:|---:|
| Común | 10 | 50 gp | 12 gp |
| Poco común | 12 | 200 gp | 50 gp |
| Rara | 14 | 1.000 gp | 250 gp |
| Muy rara | 16 | 5.000 gp | 1.250 gp |

Los cuatro costes son ajustables desde los settings del mundo.

**Las tres rondas.** En cada una, el jugador elige una habilidad de la lista de
esa ronda y tira contra la CD:

1. **Preparación** — Arcanos, Naturaleza, Medicina, Historia. Con éxito, además
   arrastra **+2 a la tirada de la ronda 2**.
2. **Elaboración** — Percepción, Juego de Manos, Investigación, Supervivencia.
   Al fallar, se tira en la tabla de **Percances**.
3. **Acabado** — Religión, Perspicacia, Interpretación. El éxito da un **Efecto
   Adicional**; el fallo, un **Inconveniente**.

Las tres listas son configurables: *Configurar ajustes → Módulos → Habilidades
por ronda* abre una pantalla con las 18 habilidades de dnd5e en
casillas, una columna por ronda.

**Los percances pasan de verdad.** La elaboración ocurre durante el juego, así
que los percances afectan al alquimista en el momento: la *Explosión* tira su
1d6 y lo resta de los puntos de golpe, y los *Humos tóxicos* tiran la salvación
de Constitución del personaje contra la CD de la poción y le dejan Envenenado si
la falla. Todo queda escrito en el chat, y se puede desactivar con *Aplicar el
daño de los percances*.

**Resultado final.** Tres éxitos dan una poción perfecta (que suma un Efecto
Adicional más), dos una estándar, uno una poción débil (que suma un
Inconveniente más) y cero una elaboración fallida: sin poción y con un percance
encima.

**Las tablas van por categoría.** Los Efectos Adicionales y los Inconvenientes
son distintos para cada tipo de poción, para que no salga nunca un resultado
incoherente con lo que se está elaborando.

**El objeto resultante.** El módulo **no distribuye pociones propias**: clona
el objeto original del sistema dnd5e y le añade lo que haya salido. Así el
objeto siempre coincide con la versión de dnd5e que tenga cada mesa.

De dónde se clona, en este orden:

1. El **compendio de pociones del mundo**, si el GM lo ha generado (ver más
   abajo).
2. Los **compendios de origen**: una lista ordenada que se consulta hasta dar
   con la poción. Por defecto, primero el de reglas de 2024 de dnd5e
   ("Equipment", `dnd5e.equipment24`) y después el SRD de 2014
   (`dnd5e.items`). El orden decide además qué versión gana si un objeto está
   en varios. Si no aparece en ninguno, el módulo avisa diciendo qué nombre
   buscó y no crea nada.

**Se bebe como acción adicional.** Es la regla general de las pociones en el
SRD 5.2.1, y ninguna del catálogo la cambia. Pero los compendios no siempre la
respetan: en el SRD de 2014 todas las pociones gastan una **acción**, y en el de
2024 algunas también (Elixir de salud, Poción de resistencia, Fuerza de
gigante). El Taller corrige siempre la activación a **acción adicional** al
crear la poción, venga de donde venga. El Aceite de resbalar no se toca: no se
bebe.

**Cuánto vale.** El precio del objeto creado **no se hereda del compendio de
origen**: se calcula desde el coste de elaboración, para que las dos puntas de
la economía estén ancladas a la misma cifra y un compendio con precios altos no
convierta la elaboración en una imprenta de dinero.

    precio = coste de elaboración × calidad × multiplicador de reventa

La calidad vale ×0,5 en una poción débil, ×1 en una estándar y ×2,5 en una
perfecta. Como lo normal es que un comerciante pague la mitad del precio
marcado, el multiplicador por defecto de 2 hace que el jugador recupere el
coste multiplicado por la calidad:

| Rareza | Débil | Estándar | Perfecta |
|---|---:|---:|---:|
| Común | 12 gp | 24 gp | 60 gp |
| Poco común | 50 gp | 100 gp | 250 gp |
| Rara | 250 gp | 500 gp | 1.250 gp |
| Muy rara | 1.250 gp | 2.500 gp | 6.250 gp |

Es decir: una poción débil se vende por la mitad de lo que costó hacerla, una
estándar por lo que costó, y solo una perfecta deja beneficio. Elaborar sigue
mereciendo mucho la pena para usar las pociones uno mismo, pero deja de ser un
negocio. El multiplicador es configurable, y puesto a 0 el objeto conserva el
precio del compendio.

**Qué hace el objeto por sí solo.** Con *Aplicar los efectos automáticamente*
activado (por defecto), la poción elaborada aplica de verdad
lo que dicen las tablas al consumirla:

- Beberla como **reacción** en vez de como acción adicional (*De reflejo*). Con
  Midi-QOL, la reacción es la de "al recibir daño", que es cuando uno se bebe
  una poción.
- Un dado más o menos de curación o de daño (*Concentrada*, *Aguada*).
- Curación o daño maximizados, sin tirar (*Certera*, dosis doble en rarezas altas).
- Duración duplicada o a la mitad (*Persistente*, *Fugaz*): la de la actividad
  y la del efecto que aplica la poción.
- Puntos de golpe temporales (*Vigorizante*): se suman a la ficha al beber, si
  superan los que ya tienes (no se acumulan), y queda un recordatorio con la
  duración.
- Efectos activos para las condiciones (*Defectuosa* deja Envenenado), la
  velocidad (*Rígida*) y la desventaja en Sigilo (*Llamativa*), en el formato
  de Foundry 14.
- Retirar condiciones al beber (*Purificante* quita Envenenado).

Estos últimos los aplica el módulo directamente sobre quien consume la poción,
no la actividad de dnd5e: así funcionan aunque no tengas ningún token
seleccionado como objetivo y sin necesidad de Midi-QOL ni ningún otro módulo de
automatización.

Las fórmulas se tiran **al elaborar**, no al beber: la poción lleva escrito
*"+4 puntos de golpe temporales"*, no *"1d6"*.

Lo que depende del criterio del DM (*Compartida*, *Errática*, *Lenta*,
*Caduca*, ventajas situacionales…) no se puede automatizar: queda escrito en la
descripción marcado como **"aplícalo a mano"**, y el módulo lo lista al
terminar la elaboración para que nadie se lo encuentre por sorpresa. Dos
resultados de largo plazo (*Amarga* y *Con resaca*) crean un efecto en la ficha
sin mecánica asociada, solo como recordatorio con cronómetro.

**Lo que el módulo no arregla.** Si una poción del SRD no automatiza su propio
efecto —la Poción de fuerza de gigante no cambia la Fuerza al beberla, la
Poción de crecimiento no aplica *agrandar*— eso es del objeto base del sistema,
no de la elaboración: comprada en una tienda se comporta igual. Este módulo
añade lo que sale en las tablas encima del objeto, pero no reescribe las
pociones del SRD.

## Editor de pociones

*Configurar ajustes → Módulos → Editar pociones* (también
`game.tallerPociones.openPotionEditor()`). Solo un usuario con rol
**Gamemaster** puede cambiar nada; el Asistente lo ve en solo lectura.

**La tabla de pociones** tiene todas las pociones agrupadas por categoría, con
su rareza, su CD y su coste:

- La casilla *Activa* decide si sale en el taller.
- CD y coste vacíos usan los de su rareza (los costes por rareza están en
  *Configurar El Taller*). Un valor propio se marca, y la flecha lo devuelve
  a la rareza.
- **Nueva poción** abre el editor vacío. También puedes **soltar un objeto de
  un compendio** en la tabla: se crea una poción leyendo del objeto el nombre,
  la rareza, si cura o hace daño, el tipo de daño, si es un aceite y cuál es la
  actividad de beber. Lo que no se puede deducir (por ejemplo, si una poción
  sin curación ni daño es de Mejora o de Utilidad) se avisa para que lo
  elijas. Si el objeto ya es una poción del Taller, se abre su editor.
- *Restablecer todo* deshace todo lo hecho en el editor, también las pociones
  creadas.

**El editor de una poción** tiene:

1. **Propiedades:** nombre, descripción breve, categoría (decide las tablas),
   rareza, CD, coste, tipo de daño del percance *Explosión*, si su efecto se
   tira con dados, si se bebe, y el objeto de origen (suelta otro objeto encima
   para cambiarlo). Las pociones nuevas necesitan un objeto de origen: el
   módulo no redistribuye pociones, las clona de tus compendios.
2. **Resultados según los aciertos:** las 8 combinaciones de aciertos y fallos
   de las tres rondas, con la calidad, cuántos efectos e inconvenientes salen,
   los percances y el precio de venta de esa poción. Son las reglas del juego,
   comunes a todas: aquí se consultan.
3. **Efectos adicionales e Inconvenientes:** cada tabla con su texto ya
   adaptado a esa poción y su automatización. Se pueden editar, quitar,
   reordenar y añadir resultados; el dado es el número de resultados (1d6 con
   seis, 1d7 con siete). Cada resultado puede tener variantes para pociones
   raras o muy raras, sin dados o que no se beben.
   Por defecto se edita **la tabla de la categoría**, que comparten todas sus
   pociones (la ventana dice cuántas). Con *Tabla propia de esta poción*, la
   poción tiene la suya y las demás no cambian.
4. **Percances:** comunes a todas las pociones; aquí solo se ven.

Las pociones legendarias o artefactos no tienen rareza en el Taller: se tratan
como muy raras y no se guardan sin una CD y un coste propios.

Lo editado se guarda en un ajuste de mundo oculto y solo se guarda lo que
difiere del módulo. Las pociones ya elaboradas no cambian.

## Compendio de pociones del mundo

*Configurar ajustes → Módulos → Compendio de pociones del mundo* crea en tu
mundo el compendio **"Taller: pociones"** (`world.taller-pociones`) con las
pociones del catálogo, clonadas de tus compendios de origen y ya corregidas
para que se beban como acción adicional. El Taller lo consulta antes que
ningún otro.

- **Se genera en tu mesa**, a partir de tu dnd5e: el módulo no redistribuye
  ninguna poción.
- **Puedes editar sus pociones** con la hoja normal de objeto (y la de Midi-QOL
  o DAE). Al actualizar el compendio, las que hayas editado **se respetan**: solo
  se rehacen las que no has tocado y cuyo origen ha cambiado. Hay un botón para
  rehacerlas todas, que pide confirmación porque pierde las ediciones.
- Es un compendio **de mundo**, no del módulo: lo que edites no se pierde al
  actualizar el módulo, y su id no depende del id del módulo.
- Solo un usuario con rol **Gamemaster** puede generarlo o actualizarlo (no el
  Asistente). Los asistentes y los jugadores lo pueden consultar.
- La Poción de aliento de fuego no está en el SRD (es del DMG): solo entra si
  tienes un compendio que la traiga entre tus compendios de origen.
- **Funciona con compendios traducidos** (Babele y similares). Cada poción se
  busca primero por el `_id` que tiene en dnd5e, después por su identificador
  de dnd5e y solo al final por el nombre, que es lo único que cambian las
  traducciones. Si una poción no aparece, el informe de generación lo dice.
- Si actualizas desde la 1.0.0 con una traducción activa y te falta alguna
  poción (por ejemplo, la de leer la mente), pulsa **Actualizar** en este
  menú: se añaden las que faltan y no se toca lo que ya tienes.

Incluye las pociones creadas en el editor y deja fuera las desactivadas. Si en
el editor cambias el objeto de origen de una poción, el Taller deja de usar la
copia antigua del compendio hasta que pulses **Actualizar**, que la rehace.

También se puede lanzar desde la consola:
`game.tallerPociones.generatePotionCompendium()`.

## Dice So Nice

Si el módulo **Dice So Nice** está instalado y activo, las tiradas de
elaboración se animan en pantalla, con el color del alquimista. Si no lo está,
el módulo funciona igual mostrando solo los números.

## Ajustes (Configurar ajustes → Módulos)

En la lista general están los cuatro de dados y chat (*Anunciar resultados en
el chat*, *Mostrar todas las tiradas en el chat*, *Usar Dice So Nice*, *Mismo
color de dados para todos*). El resto tiene su propia ventana:

- **Configurar El Taller** — elaboraciones por jugador al día (por defecto 1;
  0 = sin límite), si el GM cuenta para ese límite, coste de cada rareza,
  multiplicador de precio, buscar en el resto de compendios, aplicar los
  efectos automáticamente y aplicar el daño de los percances.
- **Habilidades por ronda** — casillas con las 18 habilidades de dnd5e, una
  columna por ronda. No deja guardar una ronda vacía.
- **Compendios de origen** — lista ordenada de compendios, con casillas y
  flechas para ordenarlos.
- **Editar pociones** — ver «Editor de pociones».
- **Compendio de pociones del mundo** — ver su sección.

Todas las ventanas tienen altura máxima y hacen scroll, así que se ven enteras
también en pantallas pequeñas.

## Requisitos

| | Versión |
|---|---|
| Foundry VTT | **14** o superior |
| Sistema dnd5e | **6.0.0** o superior |
| [Midi-QOL](https://foundryvtt.com/packages/midi-qol) | **14.7.0** o superior — **requerido** |
| [Dynamic Active Effects (DAE)](https://foundryvtt.com/packages/dae) | **14.6.4** o superior — **requerido** |
| [Dice So Nice](https://foundryvtt.com/packages/dice-so-nice) | opcional, para animar las tiradas |

Midi-QOL y DAE resuelven las salvaciones, aplican el daño a los objetivos y
ofrecen las pociones como reacción. Foundry no deja habilitar el módulo si no
están instalados, y además se comprueba al arrancar que estén **activos** y por
encima de la versión mínima. Si falla, el GM recibe un aviso y el Taller no
ofrece elaboraciones; las pociones ya elaboradas siguen funcionando.

> Midi-QOL requiere a su vez **libwrapper** y **socketlib**. Foundry te los
> ofrecerá al instalarlo.

## Instalación

En Foundry, pestaña *Add-on Modules* → *Install Module*, y pega en
"Manifest URL":

```
https://github.com/EddieKnight1/taller-elaboracion-pociones/releases/latest/download/module.json
```

Después activa **"El Taller de Elaboración de Pociones"** en *Ajustes →
Gestionar Módulos*.

## Macros

Las crea solo el GM, una copia compartida, en la carpeta **"El Taller de
Elaboración"** del directorio de Macros:

- **"Taller de Elaboración"** abre el Taller. Se coloca en tu hotbar **una sola
  vez**: si la quitas, no vuelve a aparecer.
- **"Taller: convertir pociones de La Taberna"** — solo para el GM. Ver la
  sección siguiente. Desaparecerá en la próxima versión.

`game.tallerPociones.cleanupMacros()` repite la limpieza de duplicadas y
obsoletas.

## Si vienes de La Taberna de las Apuestas

La 1.0.0 del Taller y la 1.3.0 de La Taberna son una **versión puente**: los
dos módulos saben lo que hay que saber de las pociones antiguas, para que nada
se rompa en el cambio.

1. **Ajustes.** La primera vez que el GM arranca el mundo con el Taller, se
   copian los ajustes del Taller que tuvieras configurados en La Taberna (costes,
   límite diario, compendios de origen, habilidades por ronda…). Solo una vez.
   Si tu lista de compendios de origen no incluye el de 2024, se te avisa para
   que lo añadas.
2. **Macros.** La macro "Taller de Elaboración" que creó La Taberna se **adopta**:
   pasa a abrir este módulo sin moverse de tu hotbar.
3. **Pociones que ya tienen los jugadores.** Siguen funcionando tal cual: el
   Taller las reconoce y les aplica sus efectos al beberlas. Si La Taberna
   también está activa, se aparta para no aplicarlos dos veces.
4. **Conversión.** Para dejarlas al día, ejecuta como GM la macro **"Taller:
   convertir pociones de La Taberna"** (o
   `game.tallerPociones.convertLegacyPotions()`). Recorre las fichas de la
   carpeta de actores **"Jugadores"** y sus subcarpetas (si no existe, te pide
   que elijas la carpeta), y en cada poción elaborada:
   - pasa sus datos al espacio del Taller,
   - corrige su activación de **acción** a **acción adicional**,
   - y convierte también los efectos activos que vinieran de ellas.

   Primero hace una **pasada de prueba** que te enseña lo que cambiaría sin
   tocar nada, y solo convierte si confirmas. Haz una copia de seguridad del
   mundo antes. Los NPC, los objetos del mundo y los compendios no se tocan.

   Las pociones que sacaron *De trago rápido* sobre el compendio antiguo se
   quedaron en acción adicional en vez de subir a reacción. La conversión **no**
   las sube: las lista para que decidas tú.

En la próxima versión desaparecen la macro de conversión, la copia de ajustes y
la lectura de pociones antiguas.

## Limitaciones conocidas

- Solo funciona con actores de tipo "character" del sistema dnd5e.
- El límite diario se guarda y comprueba en el cliente del jugador: alguien
  decidido a usar la consola podría saltárselo.
- *De reflejo* solo sube a reacción la actividad de **beber**. En una poción
  con varias (la Poción de aliento de fuego: beberla y exhalar), la reconoce
  porque es la que gasta la propia poción. Si no se puede saber cuál es, no se
  toca ninguna y el resultado queda como "aplícalo a mano".
- Los PG temporales de *Vigorizante* no desaparecen solos al terminar la hora:
  el recordatorio de la ficha avisa de cuándo retirarlos.

## Créditos

El minijuego de elaboración está basado en el **"Potion Brewing Minigame"** de
**Sanctum of Maps**:

https://www.patreon.com/sanctumofmaps/posts/potion-brewing-d-156380492

De ese material vienen la estructura del desafío (las tres rondas de
Preparación, Elaboración y Acabado con sus listas de habilidades), el recuento
de éxitos y fallos, la escala de calidad de la poción, la tabla de dificultad
por rareza y las tablas de Percances, Efectos Adicionales e Inconvenientes que
sirvieron de punto de partida.

Son adaptación propia de este módulo: la implementación en Foundry VTT, el
catálogo de 24 pociones, la separación de las tablas por categoría de poción
para que ningún resultado sea incoherente, el sistema de costes por rareza y la
automatización de los efectos sobre el objeto y la ficha.

Este módulo no está respaldado por Sanctum of Maps ni asociado a ellos. Si te
gusta el minijuego, apoya el original en su Patreon.

## Licencia

[MIT](LICENSE) — úsalo, modifícalo y compártelo con libertad.

La licencia MIT cubre el **código** de este módulo. Los créditos de terceros y
sus condiciones están detallados en el propio [LICENSE](LICENSE).
