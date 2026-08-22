# Arquitectura de Mímica AI

## Límites de responsabilidad

- `vision/` solo obtiene frames y convierte resultados del modelo en `VisionFrame`.
- `data/` convierte landmarks en features, graba ejemplos y persiste datasets.
- `ml/` recibe secuencias de features; no conoce cámara ni DOM.
- `core/` define contratos, configuración persistente, estado y telemetría.
- `rendering/` dibuja la representación suavizada; nunca decide la etiqueta.
- `ui/` administra paneles y acciones de usuario; no ejecuta inferencia.
- `audio/` entrega feedback no bloqueante.
- `workers/` encapsula el modelo de MediaPipe y su ciclo de recursos.

## Flujo de una secuencia

1. `CameraController` sincroniza la cámara con `requestVideoFrameCallback` cuando existe y usa RAF como fallback.
2. `InferencePipeline` limita la frecuencia, evita enviar un segundo bitmap mientras el anterior está pendiente y transfiere el bitmap al worker.
3. El worker ejecuta Pose/Hand Landmarker y devuelve landmarks serializables junto con latencia.
4. `FeatureExtractor` normaliza respecto al centro de caderas y escala de torso. Los puntos ausentes tienen confianza cero; no se rellenan con una predicción inventada.
5. `TemporalClassifier` mantiene una ventana fija, agrega la señal y aplica majority vote/histéresis.
6. `App` traduce la predicción a estado/product status. Canvas y DOM solo consumen ese resultado estabilizado.

## Persistencia

`DatasetStore` usa `mimica-ai.dataset.v1`; configuración usa `mimica-ai.config.v1`; el prototipo entrenado usa `mimica-ai.model.v1`. Todas las estructuras tienen versión o schema en los exports para facilitar migraciones.

## Decisiones

- El baseline de centroides es interpretable y no requiere un runtime de deep learning adicional en el browser.
- La clase `unknown` no es un conjunto falso de ejemplos: es una abstención explícita por confianza/distancia. Si se necesita una clase unknown aprendida, se pueden grabar ejemplos con una etiqueta `unknown` sin cambiar el contrato.
- Replay y cámara comparten el contrato `VisionFrame`, por eso el producto se puede probar sin hardware.
- Los modelos se cargan en Worker y tienen fallback GPU→CPU; el pipeline intenta assets locales antes de URLs oficiales.
