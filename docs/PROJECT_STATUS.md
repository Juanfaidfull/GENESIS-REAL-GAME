# Estado Actual del Proyecto y Documentación de Progreso

Este documento resume el estado técnico exacto del proyecto, los cambios recientes realizados, la arquitectura actual y las instrucciones obligatorias para continuar el desarrollo con otra IA o en futuras sesiones.

---

## 🚀 Resumen de Cambios Recientes (Sesión Actual)

1. **Corrección de Ruedas Traseras en el Coche de Policía (`police_car`)**:
   - Se actualizó `splitRearAxleGeometry()` en `src/game/assets.ts` para preservar correctamente los grupos multi-material (`BufferGeometry.groups`) al separar los ejes izquierdo y derecho.
   - Se añadió un test unitario dedicado en `src/game/damage.test.ts` para verificar que los grupos de textura de llantas y rines se mantienen intactos.

2. **Modelos 3D de Armas de Alta Calidad (`src/game/weaponMeshes.ts`)**:
   - **Pistola (`buildUpgradedPistol`)**: Corredera biselada de acero cepillado, puerto de expulsión, estrías delanteras y traseras, martillo esqueleto y miras de fibra óptica de 3 puntos.
   - **Rifle AK-47 (`buildUpgradedRifle`)**: Receptor de acero estampado con cubierta de cajón de mecanismos nervada, cerrojo cromado, culata de madera laminada, guardamanos de madera de dos piezas, cargador curvo de baquelita de 30 proyectiles y compensador de boca inclinado.

3. **Cinemática Anatómica de Manos de 76 Huesos (`src/game/handPose76.ts`, `src/game/characterRig76.ts`, `src/game/models.ts`)**:
   - Posicionamiento preciso de las manos derecha e izquierda en la empuñadura y guardamanos para evitar colisiones o que los dedos atraviesen la geometría de las armas.
   - Sincronización exacta del agarre frontal (Weaver / C-clamp) al apuntar (ADS) o disparar.

---

## 📁 Archivos Modificados y Creados

- `src/game/weaponMeshes.ts` (Nuevo: Modelos 3D procedurales avanzados para Pistola y Rifle).
- `src/game/assets.ts` (Modificado: Carga de plantillas de armas mejoradas y división de ejes del coche patrulla con soporte multi-material).
- `src/game/characterRig76.ts` (Modificado: Posicionamiento IK de muñecas y alcance de hombros en primera persona).
- `src/game/handPose76.ts` (Modificado: Cinemática y flexión de los 30 huesos de los dedos para empuñaduras ergonómicas).
- `src/game/damage.test.ts` (Modificado: Pruebas unitarias para geometría de vehículos y manos).
- `src/game/models.ts` (Modificado: Integración de plantillas de armas y offsets de miras/boca de cañón).

---

## 🤖 Instrucciones para la Siguiente IA / Sesión

1. **Actualización Obligatoria**:
   - Cada vez que realices cambios en el código, **debes actualizar este archivo de documentación y sincronizar el repositorio de GitHub** para que no se pierda ningún avance.
   - Mantén siempre sincronizados los tests (`npx tsx --test src/game/*.test.ts`) antes de finalizar.
2. **Contexto Técnico**:
   - El juego utiliza una arquitectura de primera persona con un rig de personaje de 76 huesos (`characterRig76`), físicas personalizadas para vehículos y props, y renderizado en Three.js con Vite + React + TypeScript.
   - Las armas principales (`pistol` y `rifle`) cargan directamente desde `src/game/weaponMeshes.ts`.
