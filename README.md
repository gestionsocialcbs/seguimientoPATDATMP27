# Seguimiento PAT DATMP 2027

Página para que cada jefatura registre el avance trimestral de los indicadores del Programa Anual de Trabajo 2027 de la DATMP.

- Inicio de sesión con el usuario y la contraseña de **cat_usuarios** (columnas *Usuario* y *PASS*).
- Cada responsable ve y registra solo sus indicadores; el área **DATMP** ve los 11.
- Al guardar, el avance se escribe en **Control de indicadores PAT DATMP 2027** (columnas de Alcanzado L, P, T y X; estatus AC, observaciones AE y fecha AF). Las fórmulas de la hoja calculan cumplimiento, semáforo y avance anual.
- Botón **Cambiar contraseña** (en la pantalla de inicio y dentro del sistema). La nueva contraseña se guarda cifrada en la columna PASS.
- Botón **Exportar reporte PDF** con el formato de la hoja de control.

## Cómo funciona

```
GitHub Pages (index.html)  ──►  Apps Script (apps-script/Code.gs)  ──►  Google Sheets
                                 verifica usuarios                      · cat_usuarios
                                 guarda avances                         · Control de indicadores (+ pestaña «Registros»)
```

Las contraseñas nunca llegan a la página: la verificación se hace en Apps Script. Tras 5 intentos fallidos el usuario se bloquea 15 minutos. Las sesiones duran 12 horas y se invalidan al cambiar la contraseña.

## Puesta en marcha

### 1. Publicar la API (Apps Script)

1. Abre la hoja **Control de indicadores PAT DATMP 2027** → **Extensiones → Apps Script**.
2. Borra el contenido de `Código.gs` y pega el de [`apps-script/Code.gs`](apps-script/Code.gs). Guarda.
3. En el menú de funciones elige **probarConfiguracion** y pulsa **Ejecutar**. Autoriza el acceso cuando lo pida (lee `cat_usuarios` y escribe en la hoja de control). En el registro debe aparecer «Usuarios en cat_usuarios: 7 · …». Se crea la pestaña **Registros**.
4. **Implementar → Nueva implementación** → tipo **Aplicación web**:
   - *Ejecutar como:* **Yo**
   - *Quién tiene acceso:* **Cualquier persona**
5. Copia la **URL de la aplicación web** (termina en `/exec`).

> Cada vez que cambies `Code.gs`, usa **Implementar → Administrar implementaciones → Editar → Versión: nueva** para conservar la misma URL.

### 2. Configurar la página

Edita [`config.js`](config.js) y pega la URL:

```js
window.PAT_CONFIG = {
  API_URL: 'https://script.google.com/macros/s/AKfy.../exec'
};
```

### 3. Activar GitHub Pages

**Settings → Pages → Build and deployment**: *Source* **Deploy from a branch**, rama **main**, carpeta **/(root)**. La página queda en
`https://gestionsocialcbs.github.io/seguimientoPATDATMP27/`.

## Administración

- **Alta o baja de usuarios:** edita `cat_usuarios` (Área, Nombre, Matrícula, Usuario, PASS). No hay que volver a publicar nada.
- **Restablecer una contraseña olvidada:** escribe la contraseña inicial (por ejemplo la matrícula) en la columna PASS de esa persona. Si PASS empieza con `sha256$`, es una contraseña ya cambiada por el usuario.
- **Áreas válidas:** `DATMP` (todos los indicadores), `AO`, `AN`, `AEP` (comparten 1.4 y 1.5) y `PSPPI`.
- **Historial de capturas:** pestaña **Registros** de la hoja de control (una fila por indicador y trimestre).
- Comparte `cat_usuarios` solo con la administración.
