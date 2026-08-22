# Mímica AI · Estado del proyecto

Fecha de esta actualización: 2026-08-22

## Fases

| Fase | Estado | Resultado |
|---|---|---|
| Inspección y arquitectura | completada | Workspace inspeccionado; `mimica-ai` no existía; se creó arquitectura Vite + TypeScript estricto. |
| MVP ejecutable | completada | Shell responsive, máquina de estados, replay/mock, Canvas overlay y configuración persistente. |
| Dataset y ML baseline | completada | Recorder con revisión, DatasetStore, export/import, split reproducible, prototipos temporales, abstención y métricas. |
| Cámara y visión | implementada, validación manual pendiente | CameraController, MediaPipe Tasks Vision en Worker, fallback GPU→CPU y rutas local/remota de modelos. |
| Interacción, diseño y audio | completada | UI de laboratorio, smoothing, easing, timeline, estados de tracking, audio opcional y reduced motion. |
| Rendimiento | implementada, validación manual pendiente | Frame skipping, límite de inferencia, bitmap pendiente único, RAF visual y panel de telemetría. |
| Pruebas y documentación | completada en automatizado | 14 tests Vitest, lint y README/arquitectura/troubleshooting. Smoke test visual/replay completado; cámara quedó limitada por permiso pendiente. |

## Archivos y módulos principales

- `src/app/App.ts`: composición, eventos y máquina de flujo de producto.
- `src/core/`: tipos, estados, config, persistencia y telemetría.
- `src/data/`: recorder, dataset store, extractor, splitter y fixtures.
- `src/ml/`: baseline, MLP opcional, temporal smoothing, trainer y métricas.
- `src/vision/`: cámara, replay, pipeline y protocolo Worker.
- `src/workers/vision.worker.ts`: Pose/Hand Landmarker de MediaPipe Tasks Vision.
- `src/rendering/CanvasOverlay.ts`: capa visual a RAF con landmarks suavizados y ventana temporal.
- `src/ui/`: dataset, métricas y diagnóstico.
- `tests/`: matemáticas, smoothing, extractor, split, clasificador, recorder y estados.

## Comandos ejecutados

```text
npm install
npm run lint
npm test
npm run build
```

Resultados automatizados hasta ahora:

- `npm run lint`: correcto.
- `npm test`: 6 archivos, 14 tests correctos.
- `npm run build`: correcto; Vite generó bundle principal y worker MediaPipe.
- `npm install`: correcto; npm reportó 5 vulnerabilidades transitivas (3 moderate, 1 high, 1 critical). No se ejecutó `npm audit fix --force` porque puede introducir cambios incompatibles; revisar antes de publicar.

## Métricas y límites observados

El baseline usa features de dimensión fija 102 por frame y ventana de 24 frames. El fixture local contiene 20 ejemplos (4 por acción); el trainer calcula train/validation/test por ejemplo y añade `unknown` a la matriz. Los tests verifican que las métricas se calculan, que una secuencia `wave` llega a `Saludar` tras la ventana/histéresis y que el MLP opcional puede entrenar sobre el mismo contrato.

No se declara FPS real de cámara hasta ejecutar el smoke test en navegador con modelo cargado. El replay está limitado a 30 FPS y la telemetría queda visible bajo el botón Diagnóstico.

## Pendiente de validación manual

1. Ejecutar `npm run dev` y abrir el localhost.
2. Probar replay, cambio de acción, pausa, detener y modo reduced motion.
3. Grabar una muestra, revisar, guardar, duplicar, exportar e importar.
4. Probar cámara en contexto seguro con permiso y verificar que el worker carga modelos locales o remotos.
5. Revisar consola del navegador y observar FPS/latencia/tracking durante una sesión de cinco minutos.

Smoke test realizado: replay de `Saludar` y `Saltar`, pausa/continuación/detención, grabación de 28 frames, revisión/guardado hasta 21 muestras, restauración del fixture a 20, apertura de diagnóstico y revisión de consola sin warnings/errors. El intento de cámara quedó en `cameraPermission` porque el navegador no resolvió la solicitud de permiso dentro de la sesión; se añadió timeout de 12 s y botón de detención para evitar bloqueo permanente.

Validación final posterior a los ajustes: el timeout mostró `La solicitud de permiso de cámara expiró.`, dejó disponible la recuperación a replay (`Saludar`) y no registró errores ni warnings de consola. También se corrigió la prioridad CSS de `[hidden]` para que los banners de permiso/error no aparezcan fuera de su estado.

## Limitaciones conocidas

- Los binarios MediaPipe no se incluyen; sin ellos, la cámara depende del fallback remoto.
- La calidad del fixture es sintética y no sustituye una evaluación con usuarios.
- El entrenamiento actual es baseline de centroides; el MLP/1D CNN queda como siguiente fase.
- La app asume una persona y no resuelve identidades entre sesiones.
