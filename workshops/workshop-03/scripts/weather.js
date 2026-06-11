/**
 * weather.js — Torre Meteorológica | Terminal Nova MT-07
 * Autor: proyecto-terminal-nova-mjsanchezr
 *
 * Módulo: Fetch API, Asincronía y Promesas (MT-07)
 * Aeropuerto: Simón Bolívar Internacional (CCS)
 * Coordenadas: 10.6058 N, -66.9907 W
 *
 * Restricciones técnicas:
 *  - 100% Vanilla JS (cero frameworks ni librerías externas)
 *  - Punto y coma obligatorio en cada sentencia
 *  - Indentación de 4 espacios
 *  - Constantes en UPPER_SNAKE_CASE
 *  - Comentarios en español
 */

"use strict";

/* ==========================================================================
   1. CONSTANTES DE CONFIGURACIÓN
   ========================================================================== */

/** URL de Open-Meteo. Se agrega &wind_speed_unit=kn para recibir nudos nativamente */
const WEATHER_API_URL = "https://api.open-meteo.com/v1/forecast" +
    "?latitude=10.6058" +
    "&longitude=-66.9907" +
    "&current=temperature_2m,relative_humidity_2m,wind_speed_10m," +
    "wind_direction_10m,weather_code,precipitation" +
    "&wind_speed_unit=kn";

/** Ruta al mock de vuelos BHS (relativa a workshop-03/) */
const FLIGHTS_MOCK_URL = "../../mock/mock-bhs.json";

/** Intervalo de polling: 30 segundos */
const POLLING_INTERVAL_MS = 30000;

/** Timeout manual por fetch: 5 segundos */
const FETCH_TIMEOUT_MS = 5000;

/** Máximo de entradas en el log (S3) */
const LOG_MAX_ENTRADAS = 5;

/** Umbral de viento crítico en nudos (la API ya devuelve kn) */
const VIENTO_UMBRAL_KN = 25;

/** Códigos WMO de tormenta eléctrica */
const CODIGOS_TORMENTA = new Set([95, 96, 99]);

/* ==========================================================================
   2. ESTADO GLOBAL
   ========================================================================== */

/** ID del setInterval activo, para clearInterval en beforeunload */
let idIntervalo = null;

/** AbortController del ciclo de fetch en curso */
let controladorActual = null;

/* ==========================================================================
   3. REFERENCIAS AL DOM (cacheadas en inicializar())
   ========================================================================== */
const DOM = {
    // S4 — Header
    tiempoCarga:        null,
    puntEstado:         null,

    // S1 — Clima Actual
    climaCargando:      null,
    climaError:         null,
    climaErrorMsg:      null,
    climaDatos:         null,
    climaAlerta:        null,
    climaAlertaMsg:     null,
    valTemperatura:     null,
    valHumedad:         null,
    valViento:          null,
    valDireccion:       null,
    valPrecipitacion:   null,
    valCondicion:       null,
    climaTimestamp:     null,
    filaViento:         null,
    seccionClima:       null,

    // S2 — Vuelos en Riesgo
    vuelosCargando:     null,
    vuelosError:        null,
    vuelosErrorMsg:     null,
    vuelosDatos:        null,
    vuelosResumen:      null,
    vuelosLista:        null,
    vuelosSeguro:       null,

    // S3 — Log
    logLista:           null,
};

/* ==========================================================================
   4. DICCIONARIO WMO SIMPLIFICADO
   Solo los códigos más comunes + los de tormenta obligatorios.
   Para el resto se usa la cadena por defecto en traducirCodigoWmo().
   ========================================================================== */
const DESCRIPCIONES_WMO = {
    0:  "Cielo despejado",
    1:  "Principalmente despejado",
    2:  "Parcialmente nublado",
    3:  "Nublado",
    45: "Niebla",
    51: "Llovizna leve",
    61: "Lluvia leve",
    63: "Lluvia moderada",
    65: "Lluvia intensa",
    80: "Chubascos leves",
    81: "Chubascos moderados",
    82: "Chubascos violentos",
    95: "Tormenta eléctrica",
    96: "Tormenta c/ granizo leve",
    99: "Tormenta c/ granizo intenso",
};

/**
 * Devuelve la descripción legible de un código WMO.
 * Si no está mapeado, devuelve "Condición WMO [código]".
 * @param {number} codigo - Código WMO.
 * @returns {string}
 */
const traducirCodigoWmo = (codigo) => {
    return DESCRIPCIONES_WMO[codigo] || `Condición WMO ${codigo}`;
};

/* ==========================================================================
   5. UTILIDADES DE TIEMPO
   ========================================================================== */

/** Hora actual en HH:MM:SS formato local */
const obtenerHoraActual = () => {
    return new Date().toLocaleTimeString("es-VE", {
        hour:   "2-digit",
        minute: "2-digit",
        second: "2-digit",
    });
};

/** Fecha/hora actual en ISO 8601 (para atributo datetime) */
const obtenerISO = () => new Date().toISOString();

/* ==========================================================================
   6. EVALUACIÓN DE SEVERIDAD
   ========================================================================== */

/**
 * Determina si hay condición meteorológica severa.
 * Criterio: viento > VIENTO_UMBRAL_KN (25 kn) o código de tormenta.
 * @param {number} vientoKn  - Velocidad del viento en nudos.
 * @param {number} codigoWmo - Código WMO actual.
 * @returns {boolean}
 */
const esSevero = (vientoKn, codigoWmo) => {
    return vientoKn > VIENTO_UMBRAL_KN || CODIGOS_TORMENTA.has(codigoWmo);
};

/* ==========================================================================
   7. CONTROL DE ESTADOS DE UI
   ========================================================================== */

/** Muestra estado de carga en S1 y S2 */
const mostrarCargando = () => {
    // S1
    DOM.climaCargando.removeAttribute("hidden");
    DOM.climaError.setAttribute("hidden", "");
    DOM.climaDatos.setAttribute("hidden", "");
    // S2
    DOM.vuelosCargando.removeAttribute("hidden");
    DOM.vuelosError.setAttribute("hidden", "");
    DOM.vuelosDatos.setAttribute("hidden", "");
    // Indicador
    DOM.puntEstado.className = "status-dot";
};

/**
 * Muestra el error real capturado en catch en S1 y S2.
 * @param {string} mensaje - Texto del error.
 */
const mostrarError = (mensaje) => {
    // S1
    DOM.climaCargando.setAttribute("hidden", "");
    DOM.climaDatos.setAttribute("hidden", "");
    DOM.climaError.removeAttribute("hidden");
    DOM.climaErrorMsg.textContent = mensaje;
    // S2
    DOM.vuelosCargando.setAttribute("hidden", "");
    DOM.vuelosDatos.setAttribute("hidden", "");
    DOM.vuelosError.removeAttribute("hidden");
    DOM.vuelosErrorMsg.textContent = mensaje;
    // Indicador
    DOM.puntEstado.className = "status-dot error";
    // Quitar alerta visual de S1
    DOM.seccionClima.classList.remove("panel-alerta");
};

/** Muestra los datos en S1 y S2 (oculta loading y error) */
const mostrarDatos = () => {
    // S1
    DOM.climaCargando.setAttribute("hidden", "");
    DOM.climaError.setAttribute("hidden", "");
    DOM.climaDatos.removeAttribute("hidden");
    // S2
    DOM.vuelosCargando.setAttribute("hidden", "");
    DOM.vuelosError.setAttribute("hidden", "");
    DOM.vuelosDatos.removeAttribute("hidden");
    // Indicador
    DOM.puntEstado.className = "status-dot activo";
};

/* ==========================================================================
   8. RENDERIZADO S1 — CLIMA ACTUAL
   ========================================================================== */

/**
 * Renderiza los datos meteorológicos en la tabla del panel S1.
 * @param {object} datosActuales - Objeto `current` de Open-Meteo.
 */
const renderizarClima = (datosActuales) => {
    const {
        temperature_2m:       temperatura,
        relative_humidity_2m: humedad,
        wind_speed_10m:       viento,
        wind_direction_10m:   direccion,
        weather_code:         codigoWmo,
        precipitation:        precipitacion,
    } = datosActuales;

    // Inyectar valores
    DOM.valTemperatura.textContent   = temperatura.toFixed(1);
    DOM.valHumedad.textContent       = humedad;
    DOM.valViento.textContent        = viento.toFixed(1);
    DOM.valDireccion.textContent     = direccion;
    DOM.valPrecipitacion.textContent = precipitacion.toFixed(1);
    DOM.valCondicion.textContent     = `${codigoWmo} — ${traducirCodigoWmo(codigoWmo)}`;

    // Timestamp de actualización (ISO 8601)
    const ahora = new Date();
    DOM.climaTimestamp.setAttribute("datetime", ahora.toISOString());
    DOM.climaTimestamp.textContent = obtenerHoraActual();

    // Evaluar severidad y actualizar clases CSS
    const severo = esSevero(viento, codigoWmo);

    if (severo) {
        const razones = [];
        if (viento > VIENTO_UMBRAL_KN) {
            razones.push(`Viento: ${viento.toFixed(1)} kn (>${VIENTO_UMBRAL_KN} kn)`);
        }
        if (CODIGOS_TORMENTA.has(codigoWmo)) {
            razones.push(`${traducirCodigoWmo(codigoWmo)} (WMO ${codigoWmo})`);
        }
        DOM.climaAlertaMsg.textContent = `ALERTA: ${razones.join(" · ")}`;
        DOM.climaAlerta.removeAttribute("hidden");
        DOM.seccionClima.classList.add("panel-alerta");
        DOM.filaViento.classList.add("critico");
    } else {
        DOM.climaAlerta.setAttribute("hidden", "");
        DOM.seccionClima.classList.remove("panel-alerta");
        DOM.filaViento.classList.remove("critico");
    }
};

/* ==========================================================================
   9. RENDERIZADO S2 — VUELOS EN RIESGO
   ========================================================================== */

/**
 * Cruza el mock de vuelos con las condiciones climáticas y renderiza S2.
 * @param {Array}  datosVuelos - Array del mock mock-bhs.json.
 * @param {number} vientoKn   - Velocidad del viento en nudos.
 * @param {number} codigoWmo  - Código WMO actual.
 */
const renderizarVuelos = (datosVuelos, vientoKn, codigoWmo) => {
    const hayRiesgo = esSevero(vientoKn, codigoWmo);

    // Extraer flightIds únicos con Set
    const idsUnicos = [...new Set(datosVuelos.map((b) => b.flightId))];

    // Limpiar lista
    DOM.vuelosLista.innerHTML = "";

    if (!hayRiesgo) {
        DOM.vuelosSeguro.removeAttribute("hidden");
        DOM.vuelosLista.setAttribute("hidden", "");
        DOM.vuelosResumen.textContent = `${idsUnicos.length} vuelo(s) activo(s). Sin riesgo.`;
        return;
    }

    // Hay condición severa: todos los vuelos están en riesgo
    DOM.vuelosSeguro.setAttribute("hidden", "");
    DOM.vuelosLista.removeAttribute("hidden");

    const razones = [];
    if (vientoKn > VIENTO_UMBRAL_KN) {
        razones.push(`Viento ${vientoKn.toFixed(1)} kn`);
    }
    if (CODIGOS_TORMENTA.has(codigoWmo)) {
        razones.push(traducirCodigoWmo(codigoWmo));
    }
    const textoRazon = razones.join(" · ");

    DOM.vuelosResumen.textContent = `⚠️ ${idsUnicos.length} vuelo(s) en riesgo por: ${textoRazon}`;

    // Renderizar un <li> por cada flightId único
    idsUnicos.forEach((flightId) => {
        const bolsas = datosVuelos.filter((b) => b.flightId === flightId);
        const li = document.createElement("li");
        li.classList.add("vuelo-riesgo");
        li.innerHTML = `
            <strong>🚨 ${flightId}</strong>
            <span>Riesgo: ${textoRazon} | ${bolsas.length} ítem(s) de equipaje</span>
        `;
        DOM.vuelosLista.appendChild(li);
    });
};

/* ==========================================================================
   10. RENDERIZADO S3 — LOG DE ACTUALIZACIONES
   ========================================================================== */

/**
 * Agrega una entrada al log. Máximo LOG_MAX_ENTRADAS (FIFO: elimina la más vieja).
 * @param {boolean} exito   - true si el ciclo fue exitoso.
 * @param {string}  mensaje - Descripción del ciclo.
 */
const agregarEntradaLog = (exito, mensaje) => {
    const lista = DOM.logLista;

    // Eliminar la entrada más vieja si se alcanzó el límite
    if (lista.children.length >= LOG_MAX_ENTRADAS) {
        lista.removeChild(lista.lastElementChild);
    }

    const ahora = new Date();
    const li = document.createElement("li");
    li.classList.add("log-entrada", exito ? "log-exito" : "log-error");
    li.innerHTML = `
        <time datetime="${ahora.toISOString()}">${obtenerHoraActual()}</time>
        <span class="log-msg">${exito ? "✅" : "❌"} ${mensaje}</span>
    `;

    // Insertar al inicio (entrada más reciente arriba)
    lista.insertBefore(li, lista.firstChild);
};

/* ==========================================================================
   11. FETCH CON TIMEOUT MANUAL
   ========================================================================== */

/**
 * Wrappea fetch con un timeout manual de FETCH_TIMEOUT_MS.
 * Si el servidor no responde a tiempo, rechaza la promesa con un Error claro.
 * @param {string}      url    - URL a solicitar.
 * @param {AbortSignal} signal - Señal del AbortController compartido.
 * @returns {Promise<Response>}
 */
const fetchConTimeout = (url, signal) => {
    return new Promise((resolve, reject) => {
        const idTimeout = setTimeout(() => {
            reject(new Error(`Timeout (${FETCH_TIMEOUT_MS / 1000}s) al contactar: ${url}`));
        }, FETCH_TIMEOUT_MS);

        fetch(url, { signal })
            .then((respuesta) => {
                clearTimeout(idTimeout);
                resolve(respuesta);
            })
            .catch((error) => {
                clearTimeout(idTimeout);
                reject(error);
            });
    });
};

/* ==========================================================================
   12. CICLO PRINCIPAL DE ACTUALIZACIÓN
   ========================================================================== */

/**
 * Ejecuta un ciclo completo:
 *  1. Aborta el fetch anterior (AbortController).
 *  2. Instancia un nuevo AbortController.
 *  3. Lanza ambos fetch EN PARALELO con Promise.all.
 *  4. Verifica response.ok antes de .json().
 *  5. Renderiza S1 y S2.
 *  6. Registra éxito o error en el log S3.
 */
const ejecutarCiclo = async () => {
    // Paso 1: Cancelar fetch anterior si existe
    if (controladorActual !== null) {
        controladorActual.abort();
    }

    // Paso 2: Nuevo AbortController para este ciclo
    controladorActual = new AbortController();
    const { signal } = controladorActual;

    // Mostrar estado de carga solo si aún no hay datos en pantalla
    const hayDatos = !DOM.climaDatos.hasAttribute("hidden");
    if (!hayDatos) {
        mostrarCargando();
    }

    try {
        // Paso 3: PARALELISMO — Promise.all lanza ambos fetch simultáneamente
        const [respClima, respVuelos] = await Promise.all([
            fetchConTimeout(WEATHER_API_URL, signal),
            fetchConTimeout(FLIGHTS_MOCK_URL, signal),
        ]);

        // Paso 4: Verificar response.ok antes de parsear JSON
        if (!respClima.ok) {
            throw new Error(`API Clima — HTTP ${respClima.status} ${respClima.statusText}`);
        }
        if (!respVuelos.ok) {
            throw new Error(`Mock Vuelos — HTTP ${respVuelos.status} ${respVuelos.statusText}`);
        }

        // Parsear ambas respuestas en paralelo también
        const [datosClima, datosVuelos] = await Promise.all([
            respClima.json(),
            respVuelos.json(),
        ]);

        const climaActual = datosClima.current;
        const viento      = climaActual.wind_speed_10m;
        const codigoWmo   = climaActual.weather_code;

        // Paso 5: Renderizar paneles
        mostrarDatos();
        renderizarClima(climaActual);
        renderizarVuelos(datosVuelos, viento, codigoWmo);

        // Paso 6: Log de éxito
        const severo = esSevero(viento, codigoWmo);
        const msgLog = severo
            ? `OK — ⚠️ ${traducirCodigoWmo(codigoWmo)}, viento: ${viento.toFixed(1)} kn`
            : `OK — ${traducirCodigoWmo(codigoWmo)}, viento: ${viento.toFixed(1)} kn`;
        agregarEntradaLog(true, msgLog);

    } catch (error) {
        // Ignorar el AbortError que nosotros mismos provocamos al reiniciar
        if (error.name === "AbortError") {
            return;
        }

        // Mostrar el error real capturado en la UI
        mostrarError(error.message || "Error de red desconocido.");
        agregarEntradaLog(false, error.message || "Error de red.");
    }
};

/* ==========================================================================
   13. POLLING — Inicio y limpieza
   ========================================================================== */

/** Arranca el polling: primer ciclo inmediato + setInterval cada 30 s */
const iniciarPolling = () => {
    ejecutarCiclo();
    idIntervalo = setInterval(ejecutarCiclo, POLLING_INTERVAL_MS);
};

/**
 * Detiene el polling limpiando el intervalo y abortando el fetch activo.
 * Se registra en beforeunload para no dejar timers huérfanos al cerrar la página.
 */
const detenerPolling = () => {
    if (idIntervalo !== null) {
        clearInterval(idIntervalo);
        idIntervalo = null;
    }
    if (controladorActual !== null) {
        controladorActual.abort();
    }
};

/* ==========================================================================
   14. INICIALIZACIÓN
   ========================================================================== */

/** Cachea referencias DOM, estampa la hora de carga (S4) y arranca el polling */
const inicializar = () => {
    // S4 — Header
    DOM.tiempoCarga  = document.getElementById("page-load-time");
    DOM.puntEstado   = document.getElementById("status-dot");

    // S1 — Clima Actual
    DOM.climaCargando    = document.getElementById("weather-loading");
    DOM.climaError       = document.getElementById("weather-error");
    DOM.climaErrorMsg    = document.getElementById("weather-error-msg");
    DOM.climaDatos       = document.getElementById("weather-data");
    DOM.climaAlerta      = document.getElementById("weather-alerta");
    DOM.climaAlertaMsg   = document.getElementById("weather-alerta-msg");
    DOM.valTemperatura   = document.getElementById("val-temperatura");
    DOM.valHumedad       = document.getElementById("val-humedad");
    DOM.valViento        = document.getElementById("val-viento");
    DOM.valDireccion     = document.getElementById("val-direccion");
    DOM.valPrecipitacion = document.getElementById("val-precipitacion");
    DOM.valCondicion     = document.getElementById("val-condicion");
    DOM.climaTimestamp   = document.getElementById("weather-updated-time");
    DOM.filaViento       = document.getElementById("fila-viento");
    DOM.seccionClima     = document.getElementById("section-weather");

    // S2 — Vuelos en Riesgo
    DOM.vuelosCargando = document.getElementById("flights-loading");
    DOM.vuelosError    = document.getElementById("flights-error");
    DOM.vuelosErrorMsg = document.getElementById("flights-error-msg");
    DOM.vuelosDatos    = document.getElementById("flights-data");
    DOM.vuelosResumen  = document.getElementById("flights-resumen");
    DOM.vuelosLista    = document.getElementById("flights-lista");
    DOM.vuelosSeguro   = document.getElementById("flights-seguro");

    // S3 — Log
    DOM.logLista = document.getElementById("update-log");

    // S4 — Estampar hora de carga de la página con datetime ISO 8601
    const ahora = new Date();
    DOM.tiempoCarga.setAttribute("datetime", ahora.toISOString());
    DOM.tiempoCarga.textContent = ahora.toLocaleString("es-VE", {
        year:   "numeric",
        month:  "2-digit",
        day:    "2-digit",
        hour:   "2-digit",
        minute: "2-digit",
        second: "2-digit",
    });

    // Limpieza garantizada al cerrar o recargar la pestaña
    window.addEventListener("beforeunload", detenerPolling);

    // Arrancar polling
    iniciarPolling();
};

/* ==========================================================================
   15. PUNTO DE ARRANQUE
   ========================================================================== */
document.addEventListener("DOMContentLoaded", inicializar);
