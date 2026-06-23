/**
 * weather.js — Torre Meteorológica | Terminal Nova MT-07
 * Autor: proyecto-terminal-nova-mjsanchezr
 *
 * Módulo: Fetch API, Asincronía y Promesas (MT-07) — Defensa Express #4
 * Aeropuerto: Simón Bolívar Internacional (CCS)
 *
 * Restricciones técnicas:
 *  - 100% Vanilla JS (cero frameworks ni librerías externas)
 *  - Punto y coma obligatorio en cada sentencia
 *  - Indentación de 4 espacios
 *  - Constantes en UPPER_SNAKE_CASE en inglés
 *  - Variables y funciones en camelCase en inglés
 *  - Comentarios en español
 */

"use strict";

/* ==========================================================================
   1. CONSTANTES DE CONFIGURACIÓN
   ========================================================================== */

/** R01 — URL base del servidor propio de la defensa */
const WEATHER_TOWER_BASE = "https://scn-backend.koyeb.app/weather-tower";

/** R01 — Token de autenticación Bearer */
const WEATHER_TOWER_TOKEN = "IxFPsV6yezNOsKPFpzG4yVzQn4o6zqr8";

/** Intervalo de polling: 30 segundos */
const POLLING_INTERVAL_MS = 30000;

/** Timeout manual por fetch: 5 segundos */
const FETCH_TIMEOUT_MS = 5000;

/** Máximo de entradas en el log (S3) */
const MAX_LOG_ENTRIES = 5;

/** Umbral de viento crítico en nudos */
const CRITICAL_WIND_KN = 25;

/** Códigos WMO de tormenta eléctrica */
const STORM_CODES = new Set([95, 96, 99]);

/** Máximo de reintentos por 429 Rate Limit */
const MAX_RETRIES_429 = 2;

/** Estados de vuelo que permiten ejecutar un desvío */
const DIVERTIBLE_STATES = new Set(["ON_TIME", "DELAYED", "BOARDING"]);

/* ==========================================================================
   2. ESTADO GLOBAL
   ========================================================================== */

/** ID del setInterval activo */
let intervalId = null;

/** AbortController del ciclo en curso */
let currentController = null;

/** flightId actualmente abierto en el modal */
let currentModalFlightId = null;

/* ==========================================================================
   3. REFERENCIAS AL DOM (cacheadas en initialize())
   ========================================================================== */
const DOM = {
    // S4 — Header
    loadTime: null,
    statusDot: null,

    // S1 — Clima Actual
    weatherLoading: null,
    weatherError: null,
    weatherErrorMsg: null,
    weatherData: null,
    weatherAlert: null,
    weatherAlertMsg: null,
    valTemperature: null,
    valHumidity: null,
    valWind: null,
    valDirection: null,
    valPrecipitation: null,
    valCondition: null,
    weatherTimestamp: null,
    windRow: null,
    weatherSection: null,

    // S2 — Vuelos en Riesgo
    flightsLoading: null,
    flightsError: null,
    flightsErrorMsg: null,
    flightsData: null,
    flightsSummary: null,
    flightsList: null,
    flightsClear: null,
    flightsSection: null,

    // S3 — Log
    logList: null,

    // Countdown R04
    retryCountdown: null,

    // Modal R02/R03
    flightModal: null,
    modalLoading: null,
    modalError: null,
    modalErrorMsg: null,
    modalData: null,
    modalFlightId: null,
    modalAirline: null,
    modalDestination: null,
    modalGate: null,
    modalDeparture: null,
    modalStatus: null,
    modalRowDiverted: null,
    modalDivertedBy: null,
    modalRowAlt: null,
    modalAlt: null,
    formDivert: null,
    inputReason: null,
    selectAirport: null,
    errorReason: null,
    errorAirport: null,
    error409: null,
    btnDivert: null,

    // R06 — Panel de preguntas
    btnQuestions: null,
    questionsPanel: null,
    questionsContent: null,
};

/* ==========================================================================
   4. DICCIONARIO WMO SIMPLIFICADO
   ========================================================================== */
const WMO_DESCRIPTIONS = {
    0: "Cielo despejado",
    1: "Principalmente despejado",
    2: "Parcialmente nublado",
    3: "Nublado",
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
 * @param {number} code - Código WMO.
 * @returns {string}
 */
const translateWmoCode = (code) => {
    return WMO_DESCRIPTIONS[code] || `Condición WMO ${code}`;
};

/* ==========================================================================
   5. UTILIDADES DE TIEMPO
   ========================================================================== */

/** Hora actual en HH:MM:SS formato local */
const getCurrentTime = () => {
    return new Date().toLocaleTimeString("es-VE", {
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
    });
};

/** Fecha/hora actual en ISO 8601 (para atributo datetime) */
const getISO = () => new Date().toISOString();

/* ==========================================================================
   6. EVALUACIÓN DE SEVERIDAD
   ========================================================================== */

/**
 * Determina si hay condición meteorológica severa.
 * @param {number} windKn  - Velocidad del viento en nudos.
 * @param {number} wmoCode - Código WMO actual.
 * @returns {boolean}
 */
const isSevere = (windKn, wmoCode) => {
    return windKn > CRITICAL_WIND_KN || STORM_CODES.has(wmoCode);
};

/* ==========================================================================
   7. R01 — HEADERS CENTRALIZADOS
   ========================================================================== */

/**
 * Genera el objeto headers con Authorization Bearer centralizado.
 * Se llama una sola vez por petición; no se copia en cada fetch.
 * @returns {Headers}
 */
const buildHeaders = () => {
    return new Headers({
        "Content-Type": "application/json",
        "Authorization": `Bearer ${WEATHER_TOWER_TOKEN}`,
    });
};

/* ==========================================================================
   8. R04 — FETCH CON TIMEOUT, RATE-LIMIT Y REINTENTOS 429
   ========================================================================== */

/**
 * Muestra la cuenta regresiva de rate-limit en la UI.
 * @param {number} seconds - Segundos del Retry-After.
 * @returns {Promise<void>}
 */
const showCountdown = (seconds) => {
    return new Promise((resolve) => {
        let remaining = seconds;
        DOM.retryCountdown.textContent = `⏳ Rate limit — Reintentando en ${remaining}s…`;
        DOM.retryCountdown.classList.add("visible");

        const tick = setInterval(() => {
            remaining -= 1;
            DOM.retryCountdown.textContent = `⏳ Rate limit — Reintentando en ${remaining}s…`;
            if (remaining <= 0) {
                clearInterval(tick);
                DOM.retryCountdown.classList.remove("visible");
                resolve();
            }
        }, 1000);
    });
};

/**
 * Wrappea fetch con timeout manual de FETCH_TIMEOUT_MS.
 * Maneja 429 con Retry-After y hasta MAX_RETRIES_429 reintentos.
 * Errores 401/403 son definitivos: no se reintentan.
 * @param {string} url      - URL a solicitar.
 * @param {object} options  - Opciones para fetch.
 * @param {number} attempt  - Número de intento actual (empieza en 0).
 * @returns {Promise<Response>}
 */
const fetchWithTimeout = async (url, options = {}, attempt = 0) => {
    const response = await new Promise((resolve, reject) => {
        const timeoutId = setTimeout(() => {
            reject(new Error(`Timeout (${FETCH_TIMEOUT_MS / 1000}s): ${url}`));
        }, FETCH_TIMEOUT_MS);

        fetch(url, options)
            .then((resp) => { clearTimeout(timeoutId); resolve(resp); })
            .catch((err) => { clearTimeout(timeoutId); reject(err); });
    });

    // R04 — Manejar 429 con Retry-After dinámico
    if (response.status === 429 && attempt < MAX_RETRIES_429) {
        const retryAfter = parseInt(response.headers.get("Retry-After") || "5", 10);
        await showCountdown(retryAfter);
        return fetchWithTimeout(url, options, attempt + 1);
    }

    return response;
};

/* ==========================================================================
   9. R01 — ERRORES DEFINITIVOS (401 / 403)
   ========================================================================== */

/**
 * Lanza un error con el texto del servidor si el status es 401 o 403.
 * @param {Response} resp    - La respuesta de fetch.
 * @param {string}   context - Nombre del endpoint para el mensaje.
 */
const checkFatalError = async (resp, context) => {
    if (resp.status === 401 || resp.status === 403) {
        let body = {};
        try { body = await resp.json(); } catch (_) { /* sin cuerpo JSON */ }
        const msg = body.message || `${context} — HTTP ${resp.status} ${resp.statusText}`;
        const err = new Error(msg);
        err.definitivo = true;
        throw err;
    }
};

/* ==========================================================================
   10. CONTROL DE ESTADOS DE UI
   ========================================================================== */

/** Muestra estado de carga en S1 y S2 */
const showLoading = () => {
    DOM.weatherLoading.removeAttribute("hidden");
    DOM.weatherError.setAttribute("hidden", "");
    DOM.weatherData.setAttribute("hidden", "");
    DOM.flightsLoading.removeAttribute("hidden");
    DOM.flightsError.setAttribute("hidden", "");
    DOM.flightsData.setAttribute("hidden", "");
    DOM.statusDot.className = "status-dot";
    DOM.weatherSection.removeAttribute("data-state");
    DOM.flightsSection.removeAttribute("data-state");
};

/**
 * R05 — Muestra error parcial en una sola sección.
 * @param {"clima"|"vuelos"} which   - Qué sección mostrar en error parcial.
 * @param {string}           message - Texto del error.
 */
const showPartialError = (which, message) => {
    if (which === "clima") {
        DOM.weatherLoading.setAttribute("hidden", "");
        DOM.weatherData.setAttribute("hidden", "");
        DOM.weatherError.removeAttribute("hidden");
        DOM.weatherErrorMsg.textContent = message;
        DOM.weatherSection.setAttribute("data-state", "partial");
    } else {
        DOM.flightsLoading.setAttribute("hidden", "");
        DOM.flightsData.setAttribute("hidden", "");
        DOM.flightsError.removeAttribute("hidden");
        DOM.flightsErrorMsg.textContent = message;
        DOM.flightsSection.setAttribute("data-state", "partial");
    }
    DOM.statusDot.className = "status-dot error";
};

/** Muestra error total en S1 y S2 */
const showTotalError = (message) => {
    DOM.weatherLoading.setAttribute("hidden", "");
    DOM.weatherData.setAttribute("hidden", "");
    DOM.weatherError.removeAttribute("hidden");
    DOM.weatherErrorMsg.textContent = message;
    DOM.flightsLoading.setAttribute("hidden", "");
    DOM.flightsData.setAttribute("hidden", "");
    DOM.flightsError.removeAttribute("hidden");
    DOM.flightsErrorMsg.textContent = message;
    DOM.statusDot.className = "status-dot error";
    DOM.weatherSection.setAttribute("data-state", "error");
    DOM.flightsSection.setAttribute("data-state", "error");
    DOM.weatherSection.classList.remove("panel-alert");
};

/** Muestra los datos de clima (S1) */
const showWeatherData = () => {
    DOM.weatherLoading.setAttribute("hidden", "");
    DOM.weatherError.setAttribute("hidden", "");
    DOM.weatherData.removeAttribute("hidden");
    DOM.weatherSection.removeAttribute("data-state");
};

/** Muestra los datos de vuelos (S2) */
const showFlightsData = () => {
    DOM.flightsLoading.setAttribute("hidden", "");
    DOM.flightsError.setAttribute("hidden", "");
    DOM.flightsData.removeAttribute("hidden");
    DOM.flightsSection.removeAttribute("data-state");
    DOM.statusDot.className = "status-dot active";
};

/* ==========================================================================
   11. RENDERIZADO S1 — CLIMA ACTUAL
   ========================================================================== */

/**
 * Renderiza los datos de /conditions en la tabla S1.
 * Normaliza la respuesta (campo directo o sub-objeto `current`).
 * @param {object} payload - Cuerpo JSON de la respuesta de /conditions.
 * @returns {{ wind: number, wmoCode: number }}
 */
const renderWeather = (payload) => {
    const d = payload.current || payload;

    const temperature = d.temperature_2m ?? d.temperature ?? 0;
    const humidity = d.relative_humidity_2m ?? d.humidity ?? 0;
    const wind = d.wind_speed_10m ?? d.windSpeed ?? 0;
    const direction = d.wind_direction_10m ?? d.windDirection ?? 0;
    const wmoCode = d.weather_code ?? d.weatherCode ?? 0;
    const precipitation = d.precipitation ?? 0;

    DOM.valTemperature.textContent = Number(temperature).toFixed(1);
    DOM.valHumidity.textContent = humidity;
    DOM.valWind.textContent = Number(wind).toFixed(1);
    DOM.valDirection.textContent = direction;
    DOM.valPrecipitation.textContent = Number(precipitation).toFixed(1);
    DOM.valCondition.textContent = `${wmoCode} — ${translateWmoCode(wmoCode)}`;

    const now = new Date();
    DOM.weatherTimestamp.setAttribute("datetime", now.toISOString());
    DOM.weatherTimestamp.textContent = getCurrentTime();

    const severe = isSevere(wind, wmoCode);

    if (severe) {
        const reasons = [];
        if (wind > CRITICAL_WIND_KN) {
            reasons.push(`Viento: ${Number(wind).toFixed(1)} kn (>${CRITICAL_WIND_KN} kn)`);
        }
        if (STORM_CODES.has(wmoCode)) {
            reasons.push(`${translateWmoCode(wmoCode)} (WMO ${wmoCode})`);
        }
        DOM.weatherAlertMsg.textContent = `ALERTA: ${reasons.join(" · ")}`;
        DOM.weatherAlert.removeAttribute("hidden");
        DOM.weatherSection.classList.add("panel-alert");
        DOM.windRow.classList.add("critical");
    } else {
        DOM.weatherAlert.setAttribute("hidden", "");
        DOM.weatherSection.classList.remove("panel-alert");
        DOM.windRow.classList.remove("critical");
    }

    return { wind, wmoCode };
};

/* ==========================================================================
   12. RENDERIZADO S2 — VUELOS (con lista interactiva R02)
   ========================================================================== */

/**
 * Renderiza la lista de vuelos. Cada <li> es clickeable para R02.
 * @param {Array}  flightsData - Array de vuelos del servidor.
 * @param {number} windKn      - Velocidad del viento en nudos.
 * @param {number} wmoCode     - Código WMO actual.
 */
const renderFlights = (flightsData, windKn, wmoCode) => {
    const hasRisk = isSevere(windKn, wmoCode);
    const uniqueIds = [...new Set(flightsData.map((b) => b.flightId))];

    DOM.flightsList.innerHTML = "";

    if (!hasRisk) {
        DOM.flightsClear.removeAttribute("hidden");
        DOM.flightsList.setAttribute("hidden", "");
        DOM.flightsSummary.textContent = `${uniqueIds.length} vuelo(s) activo(s). Sin riesgo.`;
        return;
    }

    DOM.flightsClear.setAttribute("hidden", "");
    DOM.flightsList.removeAttribute("hidden");

    const reasons = [];
    if (windKn > CRITICAL_WIND_KN) { reasons.push(`Viento ${Number(windKn).toFixed(1)} kn`); }
    if (STORM_CODES.has(wmoCode)) { reasons.push(translateWmoCode(wmoCode)); }
    const riskText = reasons.join(" · ");

    DOM.flightsSummary.textContent = `⚠️ ${uniqueIds.length} vuelo(s) en riesgo por: ${riskText}`;

    uniqueIds.forEach((flightId) => {
        const bags = flightsData.filter((b) => b.flightId === flightId);
        const flightStatus = bags[0]?.status || "";
        const li = document.createElement("li");

        // R02 — clases en inglés
        li.classList.add("flight-risk", "flight-clickable");
        if (flightStatus === "DIVERTED") { li.classList.add("diverted"); }
        if (flightStatus === "DEPARTED") { li.classList.add("departed"); }

        li.dataset.flightId = flightId;
        li.setAttribute("role", "button");
        li.setAttribute("tabindex", "0");
        li.setAttribute("aria-label", `Ver detalles del vuelo ${flightId}`);

        li.innerHTML = `
            <strong>${flightStatus === "DIVERTED" ? "🔀" : flightStatus === "DEPARTED" ? "🛫" : "🚨"} ${flightId}</strong>
            <span>Riesgo: ${riskText} | ${bags.length} ítem(s) | ${flightStatus || "—"}</span>
        `;

        li.addEventListener("click", () => openFlightModal(flightId));
        li.addEventListener("keydown", (e) => {
            if (e.key === "Enter" || e.key === " ") { openFlightModal(flightId); }
        });

        DOM.flightsList.appendChild(li);
    });
};

/* ==========================================================================
   13. RENDERIZADO S3 — LOG DE ACTUALIZACIONES
   ========================================================================== */

/**
 * Agrega una entrada al log. Máximo MAX_LOG_ENTRIES (FIFO).
 * @param {boolean} success - true si el ciclo fue exitoso.
 * @param {string}  message - Descripción del ciclo.
 */
const addLogEntry = (success, message) => {
    const list = DOM.logList;

    if (list.children.length >= MAX_LOG_ENTRIES) {
        list.removeChild(list.lastElementChild);
    }

    const now = new Date();
    const li = document.createElement("li");
    li.classList.add("log-entry", success ? "log-success" : "log-error");
    li.innerHTML = `
        <time datetime="${now.toISOString()}">${getCurrentTime()}</time>
        <span class="log-msg">${success ? "✅" : "❌"} ${message}</span>
    `;
    list.insertBefore(li, list.firstChild);
};

/* ==========================================================================
   14. R02 / R03 — MODAL DE DETALLE DE VUELO
   ========================================================================== */

/** Abre el modal y hace GET /weather-tower/flights/${flightId} */
const openFlightModal = async (flightId) => {
    currentModalFlightId = flightId;

    DOM.flightModal.removeAttribute("hidden");
    DOM.modalLoading.removeAttribute("hidden");
    DOM.modalError.setAttribute("hidden", "");
    DOM.modalData.setAttribute("hidden", "");
    DOM.formDivert.setAttribute("hidden", "");
    clearFormErrors();

    try {
        const resp = await fetchWithTimeout(
            `${WEATHER_TOWER_BASE}/flights/${flightId}`,
            { headers: buildHeaders() }
        );

        await checkFatalError(resp, `Vuelo ${flightId}`);

        // R02 — 404: mostrar error.message del servidor
        if (resp.status === 404) {
            const body = await resp.json();
            throw new Error(body.message || `Vuelo ${flightId} no encontrado.`);
        }

        if (!resp.ok) {
            throw new Error(`HTTP ${resp.status} ${resp.statusText}`);
        }

        const flight = await resp.json();

        DOM.modalFlightId.textContent = flight.flightId || flightId;
        DOM.modalAirline.textContent = flight.airline || "—";
        DOM.modalDestination.textContent = flight.destination || "—";
        DOM.modalGate.textContent = flight.gate || "—";
        DOM.modalDeparture.textContent = flight.scheduledDeparture || "—";
        DOM.modalStatus.textContent = flight.status || "—";

        if (flight.divertedBy) {
            DOM.modalRowDiverted.removeAttribute("hidden");
            DOM.modalDivertedBy.textContent = flight.divertedBy;
        } else {
            DOM.modalRowDiverted.setAttribute("hidden", "");
        }
        if (flight.alternateAirport) {
            DOM.modalRowAlt.removeAttribute("hidden");
            DOM.modalAlt.textContent = flight.alternateAirport;
        } else {
            DOM.modalRowAlt.setAttribute("hidden", "");
        }

        // R03 — Formulario solo si el estado lo permite
        if (DIVERTIBLE_STATES.has(flight.status)) {
            DOM.formDivert.removeAttribute("hidden");
        } else {
            DOM.formDivert.setAttribute("hidden", "");
        }

        DOM.modalLoading.setAttribute("hidden", "");
        DOM.modalData.removeAttribute("hidden");

    } catch (error) {
        DOM.modalLoading.setAttribute("hidden", "");
        DOM.modalError.removeAttribute("hidden");
        DOM.modalErrorMsg.textContent = error.message || "Error al consultar el vuelo.";
    }
};

/** Cierra el modal de vuelo */
const closeFlightModal = () => {
    DOM.flightModal.setAttribute("hidden", "");
    currentModalFlightId = null;
};

/** Limpia los mensajes de error del formulario de desvío */
const clearFormErrors = () => {
    DOM.errorReason.setAttribute("hidden", "");
    DOM.errorReason.textContent = "";
    DOM.errorAirport.setAttribute("hidden", "");
    DOM.errorAirport.textContent = "";
    DOM.error409.setAttribute("hidden", "");
    DOM.error409.textContent = "";
    DOM.inputReason.classList.remove("field-invalid");
    DOM.selectAirport.classList.remove("field-invalid");
};

/**
 * R03 — Maneja el submit del formulario de desvío.
 * POST /weather-tower/flights/{flightId}/divert
 * Maneja 200, 422 (por campo) y 409 (conflicto).
 * @param {SubmitEvent} event
 */
const handleDivert = async (event) => {
    event.preventDefault();
    clearFormErrors();

    const reason = DOM.inputReason.value.trim();
    const alternateAirport = DOM.selectAirport.value;

    // Validación local antes de enviar
    let hasLocalError = false;
    if (reason.length < 10) {
        DOM.errorReason.textContent = "El motivo debe tener al menos 10 caracteres.";
        DOM.errorReason.removeAttribute("hidden");
        DOM.inputReason.classList.add("field-invalid");
        hasLocalError = true;
    }
    if (!alternateAirport) {
        DOM.errorAirport.textContent = "Selecciona un aeropuerto alterno.";
        DOM.errorAirport.removeAttribute("hidden");
        DOM.selectAirport.classList.add("field-invalid");
        hasLocalError = true;
    }
    if (hasLocalError) { return; }

    DOM.btnDivert.disabled = true;
    DOM.btnDivert.textContent = "Enviando…";

    try {
        const resp = await fetchWithTimeout(
            `${WEATHER_TOWER_BASE}/flights/${currentModalFlightId}/divert`,
            {
                method: "POST",
                headers: buildHeaders(),
                body: JSON.stringify({ reason, alternateAirport }),
            }
        );

        await checkFatalError(resp, "POST /divert");

        // R03 — 422: errores por campo en details
        if (resp.status === 422) {
            const body = await resp.json();
            const details = body.details || {};
            if (details.reason) {
                DOM.errorReason.textContent = details.reason;
                DOM.errorReason.removeAttribute("hidden");
                DOM.inputReason.classList.add("field-invalid");
            }
            if (details.alternateAirport) {
                DOM.errorAirport.textContent = details.alternateAirport;
                DOM.errorAirport.removeAttribute("hidden");
                DOM.selectAirport.classList.add("field-invalid");
            }
            return;
        }

        // R03 — 409: conflicto (ya desviado o no desviable)
        if (resp.status === 409) {
            const body = await resp.json();
            const conflictText = body.divertedBy
                ? `Ya desviado por: ${body.divertedBy} → ${body.alternateAirport}`
                : `No se puede desviar. Estado actual: ${body.currentStatus || "desconocido"}`;
            DOM.error409.textContent = `⚠️ ${conflictText}`;
            DOM.error409.removeAttribute("hidden");
            if (body.currentStatus && !DIVERTIBLE_STATES.has(body.currentStatus)) {
                DOM.formDivert.setAttribute("hidden", "");
            }
            return;
        }

        if (!resp.ok) {
            throw new Error(`HTTP ${resp.status} ${resp.statusText}`);
        }

        // R03 — 200: actualizar estado a DIVERTED localmente sin nuevo fetch general
        DOM.modalStatus.textContent = "DIVERTED";
        DOM.formDivert.setAttribute("hidden", "");

        // Actualizar también el <li> correspondiente en la lista S2
        const listItem = DOM.flightsList.querySelector(`[data-flight-id="${currentModalFlightId}"]`);
        if (listItem) {
            listItem.classList.add("diverted");
            listItem.classList.remove("departed");
            const strong = listItem.querySelector("strong");
            if (strong) { strong.textContent = `🔀 ${currentModalFlightId}`; }
        }

    } catch (error) {
        if (!error.definitivo) {
            DOM.error409.textContent = `Error: ${error.message}`;
            DOM.error409.removeAttribute("hidden");
        }
    } finally {
        DOM.btnDivert.disabled = false;
        DOM.btnDivert.textContent = "Ejecutar Desvío";
    }
};

/* ==========================================================================
   15. R05 — CICLO PRINCIPAL CON Promise.allSettled
   ========================================================================== */

/**
 * Ejecuta un ciclo completo usando Promise.allSettled.
 * Si /conditions falla pero /flights tiene éxito → S1 = partial, S2 = normal.
 * Si /flights falla pero /conditions tiene éxito → S2 = partial, S1 = normal.
 * Si ambos fallan → ambas secciones = error.
 * Si ambos tienen éxito → comportamiento normal.
 */
const runCycle = async () => {
    // Cancelar fetch anterior si existe (AbortController)
    if (currentController !== null) {
        currentController.abort();
    }
    currentController = new AbortController();
    const { signal } = currentController;

    // Mostrar carga solo si aún no hay datos en pantalla
    const hasData = !DOM.weatherData.hasAttribute("hidden");
    if (!hasData) {
        showLoading();
    }

    // R05 — Promise.allSettled: ambas peticiones en paralelo, fallo independiente
    const [resultWeather, resultFlights] = await Promise.allSettled([
        fetchWithTimeout(
            `${WEATHER_TOWER_BASE}/conditions`,
            { headers: buildHeaders(), signal }
        ).then(async (resp) => {
            await checkFatalError(resp, "/conditions");
            if (!resp.ok) {
                throw new Error(`/conditions — HTTP ${resp.status} ${resp.statusText}`);
            }
            return resp.json();
        }),
        fetchWithTimeout(
            `${WEATHER_TOWER_BASE}/flights`,
            { headers: buildHeaders(), signal }
        ).then(async (resp) => {
            await checkFatalError(resp, "/flights");
            if (!resp.ok) {
                throw new Error(`/flights — HTTP ${resp.status} ${resp.statusText}`);
            }
            return resp.json();
        }),
    ]);

    // Detectar aborts y fallos reales
    const weatherFailed = resultWeather.status === "rejected" && resultWeather.reason?.name !== "AbortError";
    const flightsFailed = resultFlights.status === "rejected" && resultFlights.reason?.name !== "AbortError";
    const weatherAborted = resultWeather.status === "rejected" && resultWeather.reason?.name === "AbortError";
    const flightsAborted = resultFlights.status === "rejected" && resultFlights.reason?.name === "AbortError";

    // Ignorar el AbortError que nosotros mismos provocamos al reiniciar
    if (weatherAborted || flightsAborted) { return; }

    // Ambos fallan → error total
    if (weatherFailed && flightsFailed) {
        showTotalError("Ambas fuentes de datos fallaron. Verifique la red y el token.");
        addLogEntry(false, "Fallo doble: /conditions y /flights");
        return;
    }

    // Solo clima falla → partial en S1, normal en S2
    if (weatherFailed) {
        showPartialError("clima", resultWeather.reason?.message || "Error en /conditions");
        showFlightsData();
        const flightsPayload = resultFlights.value;
        renderFlights(Array.isArray(flightsPayload) ? flightsPayload : flightsPayload.flights || [], 0, 0);
        addLogEntry(false, `Parcial — /conditions falló: ${resultWeather.reason?.message}`);
        return;
    }

    // Solo vuelos falla → normal en S1, partial en S2
    if (flightsFailed) {
        showWeatherData();
        const { wind, wmoCode } = renderWeather(resultWeather.value);
        showPartialError("vuelos", resultFlights.reason?.message || "Error en /flights");
        const severe = isSevere(wind, wmoCode);
        const logMsg = severe
            ? `Clima OK — ⚠️ ${translateWmoCode(wmoCode)}, viento: ${Number(wind).toFixed(1)} kn`
            : `Clima OK — ${translateWmoCode(wmoCode)}, viento: ${Number(wind).toFixed(1)} kn`;
        addLogEntry(true, logMsg);
        addLogEntry(false, `Parcial — /flights falló: ${resultFlights.reason?.message}`);
        return;
    }

    // Ambos éxito → comportamiento normal (igual que Taller 03)
    const weatherPayload = resultWeather.value;
    const flightsPayload = resultFlights.value;

    showWeatherData();
    showFlightsData();

    const { wind, wmoCode } = renderWeather(weatherPayload);
    renderFlights(
        Array.isArray(flightsPayload) ? flightsPayload : flightsPayload.flights || [],
        wind,
        wmoCode
    );

    const severe = isSevere(wind, wmoCode);
    const logMsg = severe
        ? `OK — ⚠️ ${translateWmoCode(wmoCode)}, viento: ${Number(wind).toFixed(1)} kn`
        : `OK — ${translateWmoCode(wmoCode)}, viento: ${Number(wind).toFixed(1)} kn`;
    addLogEntry(true, logMsg);
};

/* ==========================================================================
   16. POLLING — Inicio y limpieza
   ========================================================================== */

/** Arranca el polling: primer ciclo inmediato + setInterval cada 30 s */
const startPolling = () => {
    runCycle();
    intervalId = setInterval(runCycle, POLLING_INTERVAL_MS);
};

/**
 * Detiene el polling limpiando el intervalo y abortando el fetch activo.
 * Se registra en beforeunload para no dejar timers huérfanos.
 */
const stopPolling = () => {
    if (intervalId !== null) {
        clearInterval(intervalId);
        intervalId = null;
    }
    if (currentController !== null) {
        currentController.abort();
    }
};

/* ==========================================================================
   17. R06 — DESCIFRADO AES-GCM (Web Crypto API)
   ========================================================================== */

/**
 * Convierte una cadena hexadecimal a Uint8Array.
 * Utilidad necesaria para el IV del descifrado AES-GCM.
 * @param {string} hex - Cadena hexadecimal.
 * @returns {Uint8Array}
 */
const hexToBytes = (hex) => {
    const bytes = new Uint8Array(hex.length / 2);
    for (let i = 0; i < bytes.length; i++) {
        bytes[i] = parseInt(hex.substring(i * 2, i * 2 + 2), 16);
    }
    return bytes;
};

/**
 * R06 — Obtiene y descifra las preguntas de verificación con AES-GCM 256 bits.
 * Flujo:
 *  1. GET /weather-tower/verify/questions con Bearer Token.
 *  2. Respuesta: { encryptedQuestions, iv, questionCount }.
 *  3. Derivar clave: primeros 32 bytes de TextEncoder(WEATHER_TOWER_TOKEN).
 *  4. crypto.subtle.importKey con AES-GCM 256 bits.
 *  5. hexToBytes(iv) + crypto.subtle.decrypt.
 *  6. Parsear JSON e inyectar en #questions-content.
 */
const fetchAndDisplayQuestions = async () => {
    DOM.questionsPanel.removeAttribute("hidden");
    DOM.questionsContent.innerHTML = `
        <span class="spinner" aria-hidden="true"></span>
        <p>Descifrado AES-GCM en progreso…</p>
    `;
    DOM.questionsContent.classList.add("state-loading");

    try {
        const resp = await fetchWithTimeout(
            `${WEATHER_TOWER_BASE}/verify/questions`,
            { headers: buildHeaders() }
        );

        await checkFatalError(resp, "/verify/questions");

        if (!resp.ok) {
            throw new Error(`/verify/questions — HTTP ${resp.status} ${resp.statusText}`);
        }

        const { encryptedQuestions, iv } = await resp.json();

        // Paso 2 — Primeros 32 bytes del token como clave AES-256
        const tokenBytes = new TextEncoder().encode(WEATHER_TOWER_TOKEN);
        const keyBytes = tokenBytes.slice(0, 32);

        // Paso 3 — Importar la clave AES-GCM
        const cryptoKey = await crypto.subtle.importKey(
            "raw",
            keyBytes,
            { name: "AES-GCM", length: 256 },
            false,
            ["decrypt"]
        );

        // Paso 4 — Descifrar el payload
        const ivBytes = hexToBytes(iv);
        const cipherBytes = hexToBytes(encryptedQuestions);
        const decryptedBuffer = await crypto.subtle.decrypt(
            { name: "AES-GCM", iv: ivBytes },
            cryptoKey,
            cipherBytes
        );

        // Paso 5 — Decodificar y parsear JSON
        const plainText = new TextDecoder().decode(decryptedBuffer);
        const questions = JSON.parse(plainText);

        // Paso 6 — Renderizar en el panel
        DOM.questionsContent.classList.remove("state-loading");
        const list = document.createElement("ol");
        list.classList.add("questions-list");

        (Array.isArray(questions) ? questions : questions.questions || []).forEach((question) => {
            const li = document.createElement("li");
            li.textContent = typeof question === "string" ? question : question.question || JSON.stringify(question);
            list.appendChild(li);
        });

        DOM.questionsContent.innerHTML = "";
        DOM.questionsContent.appendChild(list);

    } catch (error) {
        DOM.questionsContent.classList.remove("state-loading");
        DOM.questionsContent.innerHTML = `
            <p class="state-error">⚠️ Error al descifrar: ${error.message}</p>
        `;
    }
};

/* ==========================================================================
   18. INICIALIZACIÓN
   ========================================================================== */

/** Cachea referencias DOM, estampa la hora de carga (S4) y arranca el polling */
const initialize = () => {
    // S4 — Header
    DOM.loadTime = document.getElementById("page-load-time");
    DOM.statusDot = document.getElementById("status-dot");

    // S1 — Clima Actual
    DOM.weatherLoading = document.getElementById("weather-loading");
    DOM.weatherError = document.getElementById("weather-error");
    DOM.weatherErrorMsg = document.getElementById("weather-error-msg");
    DOM.weatherData = document.getElementById("weather-data");
    DOM.weatherAlert = document.getElementById("weather-alert");
    DOM.weatherAlertMsg = document.getElementById("weather-alert-msg");
    DOM.valTemperature = document.getElementById("val-temperature");
    DOM.valHumidity = document.getElementById("val-humidity");
    DOM.valWind = document.getElementById("val-wind");
    DOM.valDirection = document.getElementById("val-direction");
    DOM.valPrecipitation = document.getElementById("val-precipitation");
    DOM.valCondition = document.getElementById("val-condition");
    DOM.weatherTimestamp = document.getElementById("weather-updated-time");
    DOM.windRow = document.getElementById("row-wind");
    DOM.weatherSection = document.getElementById("section-weather");

    // S2 — Vuelos en Riesgo
    DOM.flightsLoading = document.getElementById("flights-loading");
    DOM.flightsError = document.getElementById("flights-error");
    DOM.flightsErrorMsg = document.getElementById("flights-error-msg");
    DOM.flightsData = document.getElementById("flights-data");
    DOM.flightsSummary = document.getElementById("flights-summary");
    DOM.flightsList = document.getElementById("flights-list");
    DOM.flightsClear = document.getElementById("flights-clear");
    DOM.flightsSection = document.getElementById("section-flights");

    // S3 — Log
    DOM.logList = document.getElementById("update-log");

    // R04 — Countdown de rate limit
    DOM.retryCountdown = document.getElementById("retry-countdown");

    // R02/R03 — Modal de detalle de vuelo
    DOM.flightModal = document.getElementById("modal-flight");
    DOM.modalLoading = document.getElementById("modal-loading");
    DOM.modalError = document.getElementById("modal-error");
    DOM.modalErrorMsg = document.getElementById("modal-error-msg");
    DOM.modalData = document.getElementById("modal-data");
    DOM.modalFlightId = document.getElementById("modal-flight-id");
    DOM.modalAirline = document.getElementById("modal-airline");
    DOM.modalDestination = document.getElementById("modal-destination");
    DOM.modalGate = document.getElementById("modal-gate");
    DOM.modalDeparture = document.getElementById("modal-departure");
    DOM.modalStatus = document.getElementById("modal-status");
    DOM.modalRowDiverted = document.getElementById("modal-row-diverted");
    DOM.modalDivertedBy = document.getElementById("modal-diverted-by");
    DOM.modalRowAlt = document.getElementById("modal-row-alt");
    DOM.modalAlt = document.getElementById("modal-alt");
    DOM.formDivert = document.getElementById("form-divert");
    DOM.inputReason = document.getElementById("input-reason");
    DOM.selectAirport = document.getElementById("select-airport");
    DOM.errorReason = document.getElementById("error-reason");
    DOM.errorAirport = document.getElementById("error-airport");
    DOM.error409 = document.getElementById("error-409");
    DOM.btnDivert = document.getElementById("btn-divert");

    // R06 — Panel de preguntas
    DOM.btnQuestions = document.getElementById("btn-questions");
    DOM.questionsPanel = document.getElementById("questions-panel");
    DOM.questionsContent = document.getElementById("questions-content");

    // S4 — Estampar hora de carga de la página con datetime ISO 8601
    const now = new Date();
    DOM.loadTime.setAttribute("datetime", now.toISOString());
    DOM.loadTime.textContent = now.toLocaleString("es-VE", {
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
    });

    // R04 — Crear el banner de countdown si no existe en el HTML
    if (!DOM.retryCountdown) {
        const banner = document.createElement("div");
        banner.id = "retry-countdown";
        document.body.insertBefore(banner, document.getElementById("main-content"));
        DOM.retryCountdown = banner;
    }

    // Eventos del modal R02/R03
    document.getElementById("modal-close").addEventListener("click", closeFlightModal);
    DOM.flightModal.addEventListener("click", (e) => {
        if (e.target === DOM.flightModal) { closeFlightModal(); }
    });
    document.addEventListener("keydown", (e) => {
        if (e.key === "Escape" && !DOM.flightModal.hasAttribute("hidden")) {
            closeFlightModal();
        }
    });
    DOM.formDivert.addEventListener("submit", handleDivert);

    // Evento R06 — botón de preguntas
    DOM.btnQuestions.addEventListener("click", fetchAndDisplayQuestions);
    document.getElementById("questions-close").addEventListener("click", () => {
        DOM.questionsPanel.setAttribute("hidden", "");
    });

    // Limpieza garantizada al cerrar o recargar la pestaña
    window.addEventListener("beforeunload", stopPolling);

    // Arrancar polling
    startPolling();
};

/* ==========================================================================
   19. PUNTO DE ARRANQUE
   ========================================================================== */
document.addEventListener("DOMContentLoaded", initialize);
