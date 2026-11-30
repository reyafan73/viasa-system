# 📜 PROTOCOLO OBLIGATORIO DE VERSIONADO Y DESPLIEGUE - VIASA SYSTEM
**Panadería y Pastelería Nueva Viasa, C.A. • RIF: J-31163165-8**

---

## 🔒 REGLA DE ORO PERMANENTE DE ARQUITECTURA
A partir de la versión **1.5**, queda estrictamente prohibido:
1. Utilizar rutas compartidas, directorios genéricos sin versionar (`v1.0`, etc.) o sobrescribir código de versiones anteriores.
2. **Prohibición de Ventanas de Consola:** Queda estrictamente prohibido dejar ventanas visibles de **CMD**, **PowerShell** o **Windows Terminal** (ni íconos de consola en la barra de tareas) al iniciar el sistema desde el escritorio.

Toda versión de **VIASA System** debe residir en su propia carpeta aislada e independiente dentro del directorio maestro:
`C:\Users\Usuario\.gemini\antigravity\scratch\VIASA_System\`

---

## 🚀 PROTOCOLO DE NUEVAS VERSIONES VIASA SYSTEM
Cada vez que el usuario solicite crear o migrar a una nueva versión (por ejemplo: `VIASA System V2.0`, `V2.5`, `V3.0`...), **Antigravity deberá obligatoriamente**:

1. **Clonación y Aislamiento Autónomo:**
   - Clonar la versión estable más reciente hacia una carpeta nueva y completamente separada dentro de:
     `C:\Users\Usuario\.gemini\antigravity\scratch\VIASA_System\VIASA_System_V[NUMERO_VERSION]`
   - No modificar ni borrar las carpetas de versiones anteriores bajo ninguna circunstancia.
   - Asegurarse de que todos los assets, fórmulas, base de datos local y dependencias funcionen de forma 100% autónoma.

2. **Asignación de Puerto Local Exclusivo:**
   - Asignar a la nueva versión un puerto local propio y exclusivo (ej. `3005` para V1.5, `3010` para V2.0, `3015` para V2.5, etc.) en su `package.json` y en su lanzador silencioso, eliminando cualquier posibilidad de colisión de puertos entre versiones.

3. **Lanzador Silencioso VBScript (`.vbs`) Obligatorio (100% Invisible):**
   - Crear obligatoriamente un lanzador silencioso **`lanzador_silencioso_v[VERSION].vbs`** dentro de la carpeta raíz de la versión que:
     1. Verifique de forma oculta (`0`) si el puerto dedicado ya está escuchando.
     2. Si no está activo, levante el servidor local utilizando `WScript.Shell.Run(..., 0, False)` —donde el parámetro **`0` garantiza ejecución 100% invisible**, sin ventana negra de CMD/PowerShell y sin ícono en la barra de tareas—.
     3. Espere `2000 ms` (`WScript.Sleep 2000`) para asegurar la disponibilidad del puerto.
     4. Abra Google Chrome o Microsoft Edge en modo aplicación nativa (`--app=http://localhost:[PUERTO]`).
   - **Prohibido** apuntar el acceso directo del escritorio a archivos `.bat` o `.ps1` que abran ventanas de terminal visibles.

4. **Acceso Directo Nativo de Escritorio (`.lnk`):**
   - Crear automáticamente en el Escritorio de Windows (`%USERPROFILE%\Desktop\`) un acceso directo nativo e independiente:
     `VIASA System V[NUMERO_VERSION].lnk`
   - Apuntar directamente a:
     `C:\Windows\System32\wscript.exe "C:\Users\Usuario\.gemini\antigravity\scratch\VIASA_System\VIASA_System_V[NUMERO_VERSION]\lanzador_silencioso_v[VERSION].vbs"`
   - Asignar el ícono oficial redondo corporativo (`favicon.ico`).

---

## 📋 REGISTRO HISTÓRICO DE VERSIONES
| Versión | Carpeta Oficial | Puerto | Lanzador Silencioso | Acceso Directo de Escritorio | Estado |
|---|---|---|---|---|---|
| **V1.5** | `VIASA_System\VIASA_System_V1.5\` | `3005` | `lanzador_silencioso_v1_5.vbs` | `VIASA System V1.5.lnk` | ✅ **Activa (Producción)** |
| **V2.0+** | `VIASA_System\VIASA_System_V[X.X]\` | Dedicado | `lanzador_silencioso_v[X_X].vbs` | `VIASA System V[X.X].lnk` | ⏳ Reservado para futuras migraciones |
