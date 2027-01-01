# Autorrelleno de bookmarks con IA (web y extensión)

Estado: aprobado el 2027-01-01

## Intención

Guardar una página sin copiar la URL, clasificarla ni buscarle icono a mano.
A partir de una URL se obtienen título, descripción, categoría e icono, con la
misma función de servidor para la ficha web y para la extensión.

## Objetivos

- Ficha web: al poner la URL de un bookmark nuevo, se rellenan los campos.
- Extensión: «Añadir esta página» muestra los mismos datos, editables, antes de guardar.
- Si la IA o la red fallan, se puede guardar igualmente con lo que haya.

## Fuera de alcance

- Crear categorías nuevas, proponer etiquetas o rellenar en lote los bookmarks existentes.
- Que la IA dibuje iconos.

## Qué no debe pasar

- Pisar algo que el usuario ya haya escrito.
- Guardar sin que el usuario lo confirme.
- Que un usuario gaste la clave de otro, o que la API devuelva una clave ya guardada.

## Enfoques

- **A. Función única; la extensión aporta lo que ve (elegido).** Funciona en páginas
  con login o antibots. Cuesta el permiso `scripting` y algo más de código.
- **B. Función única solo con la URL.** Más simple, pero falla en esas páginas.
- **C. Guardar y completar después.** Más rápido, pero sin revisión previa.

## Servidor

`POST /api/bookmarks/enrich`, con sesión obligatoria. No guarda nada.

- Entrada: `{ url, page?: { title, description, siteName, icons[] } }`.
- Salida: `{ name, subtitle, categoryId, icon: { dataUrl, mime, source } | null, warnings[] }`.

Pasos:

1. **Datos de la página.** Usa `page` si llega; si no, descarga la URL y lee
   `<title>`, Open Graph, `meta description` e iconos declarados.
2. **IA (OpenRouter, Chat Completions).** Recibe la URL sin parámetros ni fragmento, el
   título, la descripción y las categorías del usuario con su jerarquía. Devuelve JSON con
   esquema estricto: nombre limpio, descripción de una línea en español, `categoryId` y
   nombre del producto para buscar el icono. Un `categoryId` que no exista se descarta.
3. **Icono**, por orden:
   1. SVG de dashboardicons, solo si coincide el nombre o un alias exacto. El catálogo se
      descarga entero y se guarda en memoria 24 h.
   2. SVG declarado por la web.
   3. El PNG más grande (`apple-touch-icon` o icono declarado).

Si falla un paso, los demás siguen y el motivo va en `warnings`. Una clave rechazada o sin
saldo se indica con un aviso propio.

### Clave de OpenRouter por usuario

El autorrelleno es opcional: cada usuario lo activa añadiendo su propia clave. No hay clave
global de OpenRouter.

- Nuevo tipo `openrouter` en las credenciales que ya existen (`/settings/credentials`), con
  clave y modelo. El modelo trae un valor inicial editable y debe admitir salida estructurada.
- Una sola credencial `openrouter` por usuario. El servidor usa la del usuario de la sesión.
- La API nunca devuelve la clave guardada, solo si existe y sus 4 últimos caracteres. Al
  editar, dejar la clave vacía conserva la actual.
- Sin clave, `enrich` responde con un error identificable y no descarga nada.

### Cifrado de la clave

- La clave se cifra antes de guardarla con AES-256-GCM (`node:crypto`, sin dependencias
  nuevas) y un IV aleatorio por cifrado. Solo se descifra para llamar a OpenRouter.
- La clave maestra es `CREDENTIALS_SECRET`: 32 bytes aleatorios en base64
  (`openssl rand -base64 32`). Vive solo en el entorno del servidor, nunca en la base ni en git.
  Se añade a `.env.example`, `.env.production` (sin valor) y `docker-compose.yml`.
- Si falta o no es válida, la app arranca igual, pero no deja guardar claves de OpenRouter e
  indica el motivo. Nunca se guarda sin cifrar como alternativa.
- Si cambia o se pierde, la clave guardada no se puede descifrar: se avisa y el usuario la
  vuelve a introducir. Pasa también al restaurar producción en local con otra clave maestra.
- Protege la base y sus copias; no protege frente a quien acceda al servidor en marcha.
- Las credenciales existentes (Unraid, Home Assistant, Synology) siguen sin cifrar en este cambio.

### Seguridad

- Las descargas solo admiten http/https, con límite de tiempo y de tamaño, y rechazan
  direcciones privadas o locales, también tras una redirección.
- Los SVG se limpian de scripts, eventos y referencias externas en el servidor: el
  formulario los inserta con `v-html`.
- El texto de la página se trata como datos en el prompt, nunca como instrucciones.

## Ficha web

- **Al crear:** se lanza al salir del campo URL si es válida y ha cambiado. Solo rellena
  campos vacíos o que aún tengan lo puesto por el autorrelleno (al corregir la URL). No se lanza en mega cards ni al duplicar.
- **Al editar:** solo con el botón ✨. También rellena únicamente los campos vacíos.
- El icono entra como una imagen subida, así que escala, fondo y edición de SVG siguen igual.
- Si llega una respuesta de una URL anterior, se ignora.
- Sin clave no se lanza nada solo; el botón ✨ lleva a credenciales para añadirla.

## Extensión

- Botón «Añadir esta página» en el popup. Solo en páginas http/https.
- Permisos nuevos: `activeTab` y `scripting`. Lee título, descripción e iconos de la pestaña.
- Si la URL ya existe en la caché (sin contar fragmento ni barra final), avisa y ofrece
  abrir su ficha en la web en lugar de crear otra.
- Muestra nombre, subtítulo, categoría e icono. Nombre y URL aparecen al instante, sin
  esperar a la IA.
- Guarda con `POST /api/bookmarks` y `POST /api/bookmarks/:id/image`, y luego sincroniza.
  Si falla solo la imagen, el bookmark se conserva y se avisa.
- Sin clave, se puede guardar igualmente con el título y la descripción de la pestaña,
  eligiendo la categoría a mano y sin icono. Un enlace lleva a credenciales.
- `visibleAtStart` se guarda desactivado. En la ficha web el valor inicial no cambia.

## Comprobación

- Automática en servidor: lectura de metadatos, elección de icono, limpieza de SVG,
  bloqueo de direcciones privadas, cifrado (incluida clave maestra
  ausente o distinta) y fallos de la IA, con respuestas simuladas.
- Manual en web y Chrome: página pública, página con login, página ya guardada, sin clave y
  con clave no válida. Con dos usuarios, cada uno usa solo la suya.

## Decisiones del autor del diseño

Propuestas sin confirmar expresamente: descripción siempre en español, sin etiquetas
automáticas, `visibleAtStart` desactivado en la extensión y guardado básico sin clave.

Limitación: las páginas de la red doméstica se rellenan desde la extensión con los datos de
la pestaña, pero no desde la ficha web. Su icono propio tampoco se descarga.
