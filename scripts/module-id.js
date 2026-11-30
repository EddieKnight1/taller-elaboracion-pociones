/**
 * El id del módulo, en su propio fichero.
 *
 * Vive aquí y no en settings.js porque settings.js importa las ventanas de
 * ajustes y esas ventanas necesitan el id: tenerlo allí creaba un ciclo de
 * importación entre los dos.
 */
export const MODULE_ID = "taller-elaboracion-pociones";

/**
 * El módulo del que salió el Taller. Hasta la 1.2.1 las pociones elaboradas
 * guardaban sus datos bajo este espacio de flags, y los ajustes del Taller
 * vivían bajo este id. Solo lo usa el código puente (legacy.js) y la lectura
 * de pociones antiguas; se retira en la versión siguiente a la 1.0.0.
 */
export const LEGACY_MODULE_ID = "taberna-apuestas";

/** Ruta base de las plantillas, para no repetir el id en cada ventana. */
export const TEMPLATE_PATH = `modules/${MODULE_ID}/templates`;
