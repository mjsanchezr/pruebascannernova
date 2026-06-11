# Taller 3: Torre Meteorológica — Terminal Nova MT-07

**¿Por qué se usó `Promise.all`?**
Las peticiones al endpoint de clima (Open-Meteo) y al mock de vuelos (`mock-bhs.json`) son completamente independientes entre sí: ninguna depende del resultado de la otra para iniciarse. Usar `Promise.all` permite lanzar ambos `fetch` en paralelo, de modo que el tiempo de espera total equivale al de la petición más lenta (`max(t1, t2)`) en lugar de la suma de ambas (`t1 + t2`), reduciendo así la latencia percibida por el usuario en cada ciclo de polling.

**¿Dónde y por qué se implementó `AbortController`?**
Se instancia un nuevo `AbortController` al inicio de cada ejecución del ciclo disparado por `setInterval`. Antes de lanzar los nuevos `fetch`, se llama a `controladorActual.abort()` para cancelar cualquier petición anterior que aún esté en vuelo. Esto previene condiciones de carrera: sin este mecanismo, una respuesta tardía de un ciclo anterior podría resolver después de una más reciente y sobreescribir datos correctos en el DOM con datos obsoletos.
