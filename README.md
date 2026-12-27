# Mímica AI

Laboratorio de visión computacional y aprendizaje automático para reconocer secuencias de movimiento. Permite recolectar ejemplos etiquetados, extraer características corporales y temporales, entrenar clasificadores y analizar el comportamiento del modelo desde el navegador.

## Valor técnico

- Pipeline de captura, extracción de características, entrenamiento e inferencia desacoplados.
- Clasificación temporal por prototipos y comparación experimental con MLP.
- División estratificada y reproducible de datasets; métricas y matriz de confusión.
- Procesamiento de landmarks con MediaPipe en Web Workers y control de confianza.

**Stack:** TypeScript, MediaPipe Tasks Vision, Vite, Canvas 2D y Vitest.

## Evaluación reproducible

La primera ejecución carga un dataset sintético local con cinco acciones predefinidas:

- `Saludar` (`wave`)
- `Saltar` (`jump`)
- `Manos arriba` (`hands-up`)
- `Círculo` (`circle`)
- `Aplaudir` (`clap`)

Pulsa **Iniciar replay** para probar el clasificador temporal con fixtures de landmarks. El replay permite repetir secuencias controladas para comparar el comportamiento del clasificador en demos, pruebas y desarrollo. Las métricas se calculan sobre ejemplos del fixture mediante un split reproducible.

## Instalación

Requisitos: Node.js 20+ y npm.

```bash
npm install
npm run dev
```

Comandos de verificación:

```bash
npm run lint
npm test
npm run build
```

## Cámara y permisos

Pulsa **Usar cámara** en un contexto seguro (`localhost` o HTTPS) y acepta el permiso. La cámara se procesa en el navegador: los frames pasan al Web Worker de MediaPipe y no se envían a un backend.

El repositorio incluye la integración con `@mediapipe/tasks-vision`, pero no versiona binarios `.task` ni los WASM pesados. El worker intenta primero estas rutas locales:

```text
public/models/wasm/
public/models/pose_landmarker_lite.task
public/models/hand_landmarker.task
```

Si no están presentes, intenta cargar los modelos oficiales desde las URLs documentadas en `src/core/config.ts`. Ese paso descarga modelos/WASM, no video ni landmarks. Para un despliegue completamente offline, coloca los assets en `public/models` y cambia las rutas si es necesario. Los fixtures del modo replay son independientes de los modelos de captura.

Durante el arranque se muestran estados explícitos de permiso, carga, calibración, pérdida de tracking, pausa y error. La calibración se completa después de varios frames con el torso visible; si la confianza cae, la UI entra en `degradedTracking` y no presenta la predicción como segura.

## Uso del dataset

1. Escribe una etiqueta nueva o elige una acción sugerida.
2. Pulsa **Grabar ejemplo**. Hay una cuenta regresiva de tres segundos.
3. Mantén el movimiento dentro del cuadro; puedes pausar y finalizar.
4. Revisa la cantidad y calidad de frames. Guarda o descarta.
5. El baseline se reentrena en memoria y el modelo serializado queda en `localStorage`.
6. Usa **Exportar JSON** para obtener un dataset reproducible. Importar agrega los ejemplos al dataset actual.

El split es estratificado por etiqueta y determinista (`mimica-ai-v1`): train, validation y test se calculan por ejemplo completo, evitando mezclar frames de una misma secuencia entre particiones. El duplicado está limitado a dos copias controladas por origen.

Para agregar una acción:

- En la interfaz basta con introducir una etiqueta y grabar varias capturas propias.
- Para que aparezca como fixture de demo, añade el nombre al arreglo `SUPPORTED_ACTIONS` y un patrón al `switch` de `src/data/fixtures.ts`.
- Para cambiar el extractor, conserva la dimensión fija de features y añade tests de normalización antes de modificar el clasificador.

## Arquitectura

```text
Camera / Replay
      │
      ▼
InferencePipeline ──► Worker MediaPipe ──► VisionFrame
      │                                      │
      │                                      ▼
      ├──────────────► FeatureExtractor ──► FeatureFrame
      │                                      │
      ├─ Recorder ──► DatasetStore ──► Splitter ──► Trainer
      │                                      │
      └──────────────────────────────────────▼
                               TemporalClassifier
                                      │
                   App state + CanvasOverlay + UI + Audio
```

Estructura principal:

```text
src/
  app/                  composición y ciclo de vida
  audio/                feedback Web Audio opcional
  core/                 tipos, estado, configuración, storage y telemetría
  data/                 Recorder, DatasetStore, FeatureExtractor, Splitter, fixtures
  ml/                   BaselineClassifier, Trainer, TemporalClassifier, métricas
  rendering/            Canvas 2D, smoothing visual y timeline
  ui/                   DatasetPanel, MetricsPanel, DiagnosticsPanel
  vision/               cámara, replay, pipeline y protocolo del worker
  workers/              inferencia MediaPipe fuera del hilo principal
  utils/                matemáticas, smoothing y helpers
tests/                  pruebas de matemáticas, reglas, ML y serialización de flujo
public/models/           instrucciones para assets locales de MediaPipe
```

El baseline actual es un clasificador interpretable de prototipos temporales: agrega media, variación, delta y último estado de una ventana de 24 frames; calcula distancia a centroides por etiqueta; aplica umbral de confianza y una compuerta de distancia para abstenerse como `unknown`; finalmente usa majority vote e histéresis para evitar parpadeo. También existe `src/ml/MLPClassifier.ts`, un MLP pequeño sin dependencia externa que entrena sobre el mismo contrato de features para comparar una segunda estrategia; el baseline sigue siendo la ruta predeterminada de la demo.

## Rendimiento

- La capa visual se dibuja con `requestAnimationFrame` y Canvas 2D.
- La inferencia de cámara se limita a 30 FPS, descarta frames si hay una inferencia pendiente y ejecuta MediaPipe en Worker.
- El modo replay usa una cadencia fija de 30 FPS para reproducibilidad.
- El panel de diagnóstico reporta FPS, latencia de inferencia, confianza media, frames procesados, frames descartados y calidad del tracking.
- El loop visual usa smoothing y no refleja directamente valores ruidosos de landmarks.

El rendimiento real depende de navegador, GPU, cámara, iluminación y modelo cargado. El objetivo de 30 FPS es operativo; no se declara como garantía para todos los dispositivos.

## Accesibilidad y privacidad

La interfaz es responsive, tiene contraste elevado, `prefers-reduced-motion`, controles de pausa, mensajes de calibración y feedback sonoro desactivable. El contexto de audio se desbloquea solo tras una interacción del usuario.

Los datos se guardan en `localStorage` del navegador. Borrar los datos del sitio elimina el dataset y modelo locales. No hay backend, analytics ni subida de video en este proyecto.

## Troubleshooting

- **No aparece la cámara:** usa `localhost`/HTTPS, revisa el permiso del sitio y que otra aplicación no tenga la cámara ocupada.
- **MediaPipe no carga:** comprueba red o descarga los assets locales descritos arriba. El replay no necesita modelos.
- **Tracking degradado:** mejora la luz, aléjate para que torso y manos entren en cuadro y evita oclusiones prolongadas.
- **Predicción `unknown`:** añade más ejemplos variados por acción y separa visualmente acciones parecidas. El abstention threshold está en la configuración del baseline.
- **Métricas bajas:** observa la matriz de confusión, regraba ejemplos con la misma duración aproximada y conserva validation/test fuera de train.

## Limitaciones y roadmap

Limitaciones actuales: una persona, pose frontal aproximada, manos visibles para gestos de manos, sensibilidad a iluminación/oclusiones y dependencia de que los modelos MediaPipe estén disponibles en cámara. Los fixtures no representan la variabilidad real de usuarios.

Siguientes mejoras:

1. Mover el entrenamiento MLP al Worker y exponer curvas de loss en la interfaz.
2. Guardar clips de landmarks crudos opcionales para auditoría y revisar ejemplos problemáticos frame a frame.
3. Calibrar thresholds por usuario y comparar k-NN, prototipos y MLP con el mismo split.
4. Añadir exportación/importación de modelos y soporte para varias personas con selección explícita.

## Estado del proyecto

Consulta [PROJECT_STATUS.md](./PROJECT_STATUS.md) para fases, comandos ejecutados, métricas observadas y pendientes de la validación manual.
