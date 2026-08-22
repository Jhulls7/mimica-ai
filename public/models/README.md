# Modelos locales opcionales

El repositorio no incluye binarios `.task` ni WASM para mantenerlo ligero. Para habilitar cámara offline, coloca aquí:

```text
public/models/pose_landmarker_lite.task
public/models/hand_landmarker.task
public/models/wasm/vision_wasm_internal.wasm
public/models/wasm/vision_wasm_nosimd_internal.wasm
public/models/wasm/vision_wasm_simd_internal.wasm
```

Las rutas remotas oficiales de fallback están en `src/core/config.ts`. Los frames de cámara no se envían a esas URLs; solo se solicitan los artefactos del modelo/WASM.
