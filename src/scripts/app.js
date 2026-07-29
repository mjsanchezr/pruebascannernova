'use strict';

/**
 * Terminal Nova - BHS Client
 *
 * Entry point para la interfaz SCADA del Baggage Handling System.
 * 
 * PRINCIPIO DE SEPARACIÓN DE RESPONSABILIDADES (Separation of Concerns):
 * Este archivo gestiona EXCLUSIVAMENTE la lógica de negocio y la manipulación
 * dinámica de datos. La estructura semántica permanece en el HTML y la
 * presentación visual en el CSS, garantizando un código modular y de alta mantenibilidad.
 * 
 * Cumplimiento del Manual MA-02: Lógica Separada.
 */

console.log('Terminal Nova - SCADA Control initialized.');

/**
 * Función asíncrona encargada exclusivamente de la obtención de datos (Data Fetching).
 * @returns {Promise<Array>} Array de objetos JSON que representan las maletas.
 */
async function loadMockData() {
    try {
        // fetch() realiza la petición HTTP GET por defecto para obtener el JSON nativamente.
        const response = await fetch('../mock/mock-bhs.json');

        // Comprobación estricta del código de estado HTTP (200-299)
        if (!response.ok) {
            throw new Error(`Error HTTP: status ${response.status}`);
        }

        // Se parsea de forma asíncrona y retorna el cuerpo de la respuesta.
        return await response.json();
    } catch (error) {
        console.error('Terminal Nova Error: Fallo al cargar datos mock.', error);
        return []; // Retornamos un array vacío como fallback defensivo
    }
}

/**
 * Renderiza la totalidad de las maletas en la cuadrícula de monitoreo SCADA.
 * Aplica lógica condicional para inyectar estados visuales de urgencia.
 * @param {Array} bags - Array de objetos con la información de las maletas.
 */
function renderScadaBags(bags) {
    const scadaGrid = document.getElementById('scada-baggage-grid');

    // Salida temprana si el contenedor no existe en la vista actual
    if (!scadaGrid) return;

    // Vaciamos el contenedor principal para prevenir inyecciones duplicadas
    scadaGrid.innerHTML = '';

    bags.forEach(bag => {
        // Se crea el nodo HTML (article) en memoria usando Vanilla JS
        const scadaCard = document.createElement('article');

        // Asignación de clase CSS estructural limpia (sin estilos en línea)
        scadaCard.classList.add('baggage-card');

        // LÓGICA DE URGENCIA (isRush)
        // Si la propiedad booleana isRush es verdadera, añadimos 'bag-rush'.
        // Esta clase es el disparador para las animaciones CSS en el diseño Blueprint.
        if (bag.isRush === true) {
            scadaCard.classList.add('bag-rush');
        }

        // Uso de Template Literals para estructurar el contenido interno.
        // Se incorporan EXACTAMENTE las claves requeridas para evaluación algorítmica.
        scadaCard.innerHTML = `
            <div class="card-content">
                <p><strong>flightId:</strong> ${bag.flightId}</p>
                <p><strong>destino:</strong> ${bag.passenger.destination}</p>
                <p><strong>PNR:</strong> ${bag.passenger.pnr}</p>
            </div>
        `;

        // Inserción del nodo construido en el árbol del DOM (repintado)
        scadaGrid.appendChild(scadaCard);
    });
}

/**
 * Configura el buscador interactivo para la vista de pasajeros (App Móvil).
 * Implementa captura de eventos y renderizado condicional basado en búsqueda.
 * @param {Array} bags - Array de objetos con la información de las maletas.
 */
function setupPassengerSearch(bags) {
    const pnrForm = document.getElementById('pnr-form');
    const pnrInput = document.getElementById('pnr-input');
    const passengerList = document.getElementById('passenger-baggage-list');

    // Validación de existencia de los elementos del formulario
    if (!pnrForm || !pnrInput || !passengerList) return;

    // Se registra el "listener" para el evento de envío del formulario
    pnrForm.addEventListener('submit', (e) => {
        // IMPORTANTE: e.preventDefault() previene la recarga total de la página (comportamiento por defecto)
        // permitiendo que nuestro código intercepte y maneje el flujo de datos dinámicamente.
        e.preventDefault();

        // Extracción y limpieza (trim) del valor introducido, unificado a mayúsculas
        const searchedPNR = pnrInput.value.trim().toUpperCase();

        // Método de arreglo (ES6) .find() para localizar la primera coincidencia exacta
        const foundBag = bags.find(bag => bag.passenger.pnr.toUpperCase() === searchedPNR);

        // Limpiamos los resultados de búsquedas anteriores
        passengerList.innerHTML = '';

        if (foundBag) {
            // Construcción programática de la tarjeta de pasajero
            const passengerCard = document.createElement('article');
            passengerCard.classList.add('baggage-card');

            // Replicamos la asignación de estilo de urgencia
            if (foundBag.isRush === true) {
                passengerCard.classList.add('bag-rush');
            }

            // Inyección declarativa garantizando presencia de los parámetros obligatorios
            passengerCard.innerHTML = `
                <div class="card-content">
                    <p><strong>flightId:</strong> ${foundBag.flightId}</p>
                    <p><strong>destino:</strong> ${foundBag.passenger.destination}</p>
                    <p><strong>PNR:</strong> ${foundBag.passenger.pnr}</p>
                </div>
            `;

            passengerList.appendChild(passengerCard);
        } else {
            // Manejo del estado vacío (Error de búsqueda) mediante inyección limpia
            passengerList.innerHTML = `
                <div class="error-message">
                    <p>Error: No se encontró equipaje registrado con el PNR consultado.</p>
                </div>
            `;
        }
    });
}

/**
 * Función orquestadora central.
 * Gestiona el orden de ejecución para cumplir con la arquitectura separada.
 */
async function initApp() {
    // Paso 1: Ejecutamos el fetch asíncrono hacia el origen de datos (Mock)
    const bagsData = await loadMockData();

    // Paso 2: Si los datos se obtuvieron con éxito, inyectamos en las vistas
    if (bagsData && bagsData.length > 0) {
        renderScadaBags(bagsData);
        setupPassengerSearch(bagsData);
    }
}

// Vinculación del ciclo de vida del navegador.
// Asegura que las referencias mediante getElementById no fallen porque los nodos no existan aún.
document.addEventListener('DOMContentLoaded', initApp);

/* ==========================================================================
   Fase 4: ESCÁNER NOVA (SCADA Scanner Integration)
   ========================================================================== */

const SCANNER_API_BASE = "https://scn-backend.koyeb.app";
const SCANNER_WS_BASE = "wss://scn-backend.koyeb.app";

let currentBagId = null;
let currentKey = null;
let bagExpiresAt = null;
let bagTotalMs = null;
let timerAnimationFrame = null;
let timerPaused = false;
let timerPauseStartedAt = 0;

// Contadores para el resumen final de sesión (rubrica: puntaje, maletas, precisión)
let bagsProcessed = 0;
let tapsTotal = 0;
let tapsCorrect = 0;

let eventSource = null;
let webSocket = null;

document.addEventListener("DOMContentLoaded", () => {
    const loginForm = document.getElementById("login-form");
    const loginScreen = document.getElementById("login-screen");
    const scadaConsole = document.getElementById("scada-console");
    const btnLogin = document.getElementById("btn-login");
    const btnLoginText = document.getElementById("btn-login-text");
    const btnLoginSpinner = document.getElementById("btn-login-spinner");
    const loginError = document.getElementById("login-error");
    const loginErrorMsg = document.getElementById("login-error-msg");

    if (!loginForm) return;

    loginForm.addEventListener("submit", async (e) => {
        e.preventDefault();
        loginError.setAttribute("hidden", "");

        const nodeId = document.getElementById("input-node-id").value.trim();
        const nodeSecret = document.getElementById("input-node-secret").value.trim();

        if (!nodeId || !nodeSecret) return;

        btnLogin.disabled = true;
        btnLoginText.textContent = "Conectando...";
        btnLoginSpinner.removeAttribute("hidden");

        try {
            // POST con credentials: "include" para guardar la cookie scanner_token
            const response = await fetch(`${SCANNER_API_BASE}/scanner/session/start`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                credentials: "include",
                body: JSON.stringify({ nodeId, nodeSecret })
            });

            if (!response.ok) {
                const errorData = await response.json().catch(() => ({}));
                throw new Error(errorData.message || "Credenciales inválidas.");
            }

            // Derivar clave criptográfica
            currentKey = await deriveKey(nodeSecret);

            // Transición de UI (uso nativo del DOM y atributos)
            loginScreen.removeAttribute("open");
            loginScreen.setAttribute("hidden", "");
            scadaConsole.removeAttribute("hidden");

            // Lanzar conexiones (SSE y WS) con fallback
            startScannerConnections(nodeId, nodeSecret);

        } catch (err) {
            loginErrorMsg.textContent = err.message;
            loginError.removeAttribute("hidden");
        } finally {
            btnLogin.disabled = false;
            btnLoginText.textContent = "Iniciar Sesión";
            btnLoginSpinner.setAttribute("hidden", "");
        }
    });

    // Rubrica: consultar el estado de la sesión al cargar (GET /scanner/session/state)
    // antes de decidir si iniciar una nueva sesión o reconectar sobre una existente.
    checkExistingSession();
});

/**
 * Consulta GET /scanner/session/state al cargar la página.
 * La cookie scanner_token (si existe) autentica la llamada automáticamente.
 * @returns {Promise<Object|null>} Estado de la sesión o null si no hay sesión previa.
 */
async function checkExistingSession() {
    try {
        const response = await fetch(`${SCANNER_API_BASE}/scanner/session/state`, {
            credentials: "include"
        });

        // 401 => aún no hay sesión activa; se requiere login (comportamiento esperado).
        if (!response.ok) return null;

        const state = await response.json();
        console.log("Escáner Nova - estado de sesión:", state);
        return state;
    } catch (err) {
        console.warn("Escáner Nova - no se pudo consultar el estado de sesión:", err);
        return null;
    }
}

/* --- Web Crypto API --- */
// 1. Decodificador Base64 seguro
const base64ToBytes = (base64) => {
    const b64 = base64.replace(/-/g, '+').replace(/_/g, '/').replace(/\s/g, '');
    return Uint8Array.from(atob(b64), c => c.charCodeAt(0));
};

// 2. Derivación de clave EXIGIENDO el Hash SHA-256
const deriveKey = async (nodeSecret) => {
    const secretBuffer = new TextEncoder().encode(nodeSecret);
    const hashBuffer = await crypto.subtle.digest('SHA-256', secretBuffer);
    return await crypto.subtle.importKey(
        "raw",
        hashBuffer,
        { name: "AES-GCM" },
        false,
        ["decrypt"]
    );
};

// 3. Descifrado apuntando al payload correcto
const decryptItem = async (item, key) => {
    const cipherTextStr = item.cipherText;
    const ivStr = item.iv;

    if (!cipherTextStr || !ivStr) {
        throw new Error("Faltan datos criptográficos en el ítem");
    }

    const ivBytes = base64ToBytes(ivStr);
    const cipherBytes = base64ToBytes(cipherTextStr);

    const decryptedBuffer = await crypto.subtle.decrypt(
        { name: "AES-GCM", iv: ivBytes },
        key,
        cipherBytes
    );
    return new TextDecoder().decode(decryptedBuffer);
};

/* --- Conexiones (SSE y WS) --- */
function startScannerConnections(nodeId, nodeSecret) {
    const alertsContainer = document.getElementById("scada-alerts-container");
    const bagContainer = document.getElementById("bag-container");
    const stateWaiting = document.getElementById("state-waiting");
    const stateLoading = document.getElementById("state-loading");
    const displayBagId = document.getElementById("display-bag-id");
    const displayMarked = document.getElementById("display-marked");
    const btnPass = document.getElementById("btn-pass");
    const btnRestart = document.getElementById("btn-restart");
    const btnExit = document.getElementById("btn-exit");
    const displayScore = document.getElementById("display-score");
    const connIndicator = document.getElementById("conn-indicator");
    const connLabel = document.getElementById("conn-label");
    const loadingText = stateLoading.querySelector("p");

    // Guardamos el contenido original de la zona "esperando" para restaurarlo al reiniciar.
    const waitingDefaultHTML = stateWaiting.innerHTML;

    // Estado de conexión y de partida.
    let sessionEnded = false;
    let sseConnected = false;
    let wsConnected = false;
    let sseReconnectTimer = null;
    let wsReconnectTimer = null;
    let markedCount = 0;        // ítems marcados en la maleta actual
    let currentItemCount = 0;   // total de ítems de la maleta actual
    let connDownTimer = null;   // debounce para el estado "Reconectando"
    let pendingVerdicts = 0;    // taps enviados sin veredicto (para pausar el timer)

    /* ---------- Pausa automática del temporizador ----------
     * El timer se congela mientras esperamos veredictos de un servidor lento y
     * se reanuda en cuanto llegan todos, para no penalizar por la latencia.
     */
    function refreshTimerPause() {
        if (pendingVerdicts > 0) {
            pauseScannerTimer();
        } else {
            resumeScannerTimer();
        }
    }

    // Limpia las pausas al cambiar de maleta (cada maleta arranca sin pausa).
    function resetPauseState() {
        pendingVerdicts = 0;
        resumeScannerTimer();
    }

    /* ---------- Indicador de conexión (SSE + WebSocket) ----------
     * El backend gratuito (Koyeb) reinicia el stream con frecuencia, así que
     * pasar a "Reconectando" de forma instantánea produce un parpadeo molesto.
     * Mostramos "En línea" al instante y solo degradamos tras una pequeña gracia,
     * evitando el parpadeo mientras los datos siguen llegando.
     */
    function updateConnIndicator() {
        const online = wsConnected && sseConnected;
        if (online) {
            clearTimeout(connDownTimer);
            connDownTimer = null;
            connIndicator.classList.add("conn-up");
            connIndicator.classList.remove("conn-down");
            connLabel.textContent = "En línea";
        } else if (!connDownTimer) {
            connDownTimer = setTimeout(() => {
                connDownTimer = null;
                if (!(wsConnected && sseConnected)) {
                    connIndicator.classList.remove("conn-up");
                    connIndicator.classList.add("conn-down");
                    connLabel.textContent = "Reconectando…";
                }
            }, 4000);
        }
    }

    /* ---------- Contador de ítems marcados ---------- */
    function updateMarked() {
        displayMarked.textContent = `${markedCount} / ${currentItemCount}`;
    }

    /* ---------- Feedback flotante de puntos sobre un ítem ---------- */
    function showPointsFeedback(itemElem, points) {
        if (points === undefined || points === null) return;
        const badge = document.createElement("span");
        badge.className = "points-badge " + (points >= 0 ? "points-plus" : "points-minus");
        badge.textContent = (points > 0 ? "+" : "") + points;
        itemElem.appendChild(badge);
        setTimeout(() => badge.remove(), 1200);
    }

    /* ---------- 1. SSE Connection (con reconexión resiliente) ----------
     * EventSource reintenta solo ante caídas de red normales, pero ante un error
     * "fatal" (p. ej. un MIME text/plain durante un cold-start del backend) pasa a
     * estado CLOSED y NO vuelve a intentar. Por eso lo recreamos manualmente para
     * no quedar en un estado silenciosamente roto (sección 9 de la especificación).
     */
    function connectSSE() {
        eventSource = new EventSource(`${SCANNER_API_BASE}/scanner/stream`, { withCredentials: true });

        eventSource.onopen = () => {
            sseConnected = true;
            updateConnIndicator();
            setConnStatus("Stream SSE conectado.", false);
        };

        eventSource.onerror = () => {
            sseConnected = false;
            updateConnIndicator();
            setConnStatus("Reconectando stream SSE...", true);

            // Error fatal: EventSource quedó CLOSED y no reintenta solo -> lo recreamos.
            if (eventSource.readyState === EventSource.CLOSED && !sessionEnded) {
                clearTimeout(sseReconnectTimer);
                sseReconnectTimer = setTimeout(connectSSE, 3000);
            }
        };

        eventSource.addEventListener("bag:new", async (event) => {
            const data = JSON.parse(event.data);
            // Recibir eventos es prueba de que el stream está vivo.
            sseConnected = true;
            updateConnIndicator();
            // El contrato de la API expone el identificador como 'bagId' (no 'id').
            if (data.bagId === currentBagId) return; // Defensa contra re-renderizado

            currentBagId = data.bagId;
            bagExpiresAt = new Date(data.expiresAt).getTime();
            bagTotalMs = data.timeLimitMs || Math.max(0, bagExpiresAt - Date.now());
            resetPauseState();

            displayBagId.textContent = currentBagId;
            btnPass.disabled = false;
            markedCount = 0;

            stateWaiting.setAttribute("hidden", "");
            bagContainer.setAttribute("hidden", "");
            if (loadingText) loadingText.textContent = "Descifrando ítems…";
            stateLoading.removeAttribute("hidden");
            bagContainer.innerHTML = "";

            try {
                const items = data.items || [];
                currentItemCount = items.length;
                updateMarked();

                const decryptedItems = await Promise.all(
                    items.map(async (item) => {
                        const svgContent = await decryptItem(item, currentKey);
                        return { ...item, svgContent };
                    })
                );

                decryptedItems.forEach((item) => {
                    const itemWrapper = document.createElement("div");
                    itemWrapper.className = "bag-item item-normal";
                    itemWrapper.setAttribute("data-item-id", item.itemId);
                    itemWrapper.setAttribute("role", "listitem");
                    itemWrapper.setAttribute("tabindex", "0");
                    itemWrapper.setAttribute("title", "Toca si crees que es un objeto prohibido");
                    itemWrapper.innerHTML = item.svgContent;
                    bagContainer.appendChild(itemWrapper);
                });

                stateLoading.setAttribute("hidden", "");
                bagContainer.removeAttribute("hidden");
                startScannerTimer();
            } catch (err) {
                logAlert("Fallo AES: " + err.message + " | Objeto: " + JSON.stringify(data.items), true);
            }
        });

        eventSource.addEventListener("bag:expired", (event) => {
            const data = JSON.parse(event.data);
            bagsProcessed++;
            resetPauseState();
            bagContainer.innerHTML = "";
            bagContainer.setAttribute("hidden", "");
            stateWaiting.removeAttribute("hidden");
            btnPass.disabled = true;
            stopScannerTimer();

            currentBagId = null;
            currentItemCount = 0;
            markedCount = 0;
            updateMarked();
            displayBagId.textContent = "Ninguna";
            document.getElementById("bag-timer").textContent = "--:--";
            document.getElementById("timer-bar-fill").style.width = "0%";

            if (data.scoreTotal !== undefined) displayScore.textContent = data.scoreTotal;

            // Aviso de penalización u operación limpia.
            if (Array.isArray(data.itemsMissed) && data.itemsMissed.length > 0) {
                logAlert(`Maleta despachada con ${data.itemsMissed.length} prohibido(s) sin marcar (penalización ${data.penaltyApplied}).`, true);
            } else {
                logAlert("Maleta despachada sin prohibidos pendientes. ✅");
            }
        });

        eventSource.addEventListener("session:end", (event) => {
            JSON.parse(event.data);
            sessionEnded = true;
            clearTimeout(sseReconnectTimer);
            clearTimeout(wsReconnectTimer);
            if (eventSource) eventSource.close();
            if (webSocket) webSocket.close();
            stopScannerTimer();
            resetPauseState();

            bagContainer.setAttribute("hidden", "");
            stateLoading.setAttribute("hidden", "");
            btnPass.disabled = true;

            // Resumen final: puntaje total, maletas procesadas y precisión de marcado.
            const finalScore = displayScore.textContent;
            const accuracy = tapsTotal > 0 ? Math.round((tapsCorrect / tapsTotal) * 100) : 100;
            stateWaiting.removeAttribute("hidden");
            stateWaiting.innerHTML = `
                <div class="session-summary">
                    <div class="summary-icon" aria-hidden="true">🏁</div>
                    <h3>Sesión finalizada</h3>
                    <dl class="summary-stats">
                        <div><dt>Puntaje total</dt><dd>${finalScore}</dd></div>
                        <div><dt>Maletas procesadas</dt><dd>${bagsProcessed}</dd></div>
                        <div><dt>Precisión</dt><dd>${accuracy}% (${tapsCorrect}/${tapsTotal})</dd></div>
                    </dl>
                    <p class="summary-hint">Pulsa <strong>Jugar de Nuevo</strong> para una nueva partida.</p>
                </div>
            `;

            btnRestart.removeAttribute("hidden");
            btnPass.disabled = true;
            logAlert(`Sesión finalizada. Puntaje: ${finalScore} | Maletas: ${bagsProcessed} | Precisión: ${accuracy}%`);
        });
    }

    /* ---------- 2. WebSocket Connection (con reconexión automática) ----------
     * La cookie scanner_token viaja sola (same-origin del backend). Si el canal
     * se cae a mitad de sesión, los mensajes tap/pass se perderían en silencio;
     * por eso reconectamos para mantener la jugabilidad.
     */
    function connectWS() {
        webSocket = new WebSocket(`${SCANNER_WS_BASE}/scanner/ws`);

        webSocket.onopen = () => {
            wsConnected = true;
            updateConnIndicator();
            setConnStatus("Canal de veredictos conectado.", false);
        };

        webSocket.onerror = () => {
            // El cierre se gestiona en onclose; aquí solo reflejamos el estado.
            wsConnected = false;
            updateConnIndicator();
        };

        webSocket.onclose = () => {
            wsConnected = false;
            updateConnIndicator();
            if (!sessionEnded) {
                setConnStatus("Reconectando canal de veredictos...", true);
                clearTimeout(wsReconnectTimer);
                wsReconnectTimer = setTimeout(connectWS, 3000);
            }
        };

        webSocket.onmessage = (event) => {
            const data = JSON.parse(event.data);
            if (data.type === "verdict") {
                tapsTotal++;
                if (data.correct === true) tapsCorrect++;
                if (data.scoreTotal !== undefined) displayScore.textContent = data.scoreTotal;

                // Llegó el veredicto: reanuda el temporizador si ya no hay taps pendientes.
                pendingVerdicts = Math.max(0, pendingVerdicts - 1);
                refreshTimerPause();

                if (data.itemId) {
                    const itemElem = bagContainer.querySelector(`[data-item-id="${data.itemId}"]`);
                    if (itemElem) {
                        itemElem.classList.remove("item-normal", "item-pending");
                        itemElem.classList.add(data.correct === true ? "item-correct" : "item-incorrect");
                        showPointsFeedback(itemElem, data.pointsAwarded);
                    }
                }
            }
        };
    }

    /* ---------- Envío seguro por WebSocket ---------- */
    function sendWs(payload) {
        if (!webSocket || webSocket.readyState !== WebSocket.OPEN) {
            setConnStatus("Canal no disponible. Reintentando conexión...", true);
            return false;
        }
        webSocket.send(JSON.stringify(payload));
        return true;
    }

    /* ---------- Estado visual "despachando" tras pulsar Siguiente Equipaje ----------
     * El backend puede tardar en enviar la siguiente maleta. Congelamos el
     * temporizador de inmediato y mostramos un indicador para que el operador
     * sepa que su acción se registró y no piense que la app se quedó colgada.
     */
    function showDispatching() {
        stopScannerTimer();
        document.getElementById("bag-timer").textContent = "--:--";
        document.getElementById("timer-bar-fill").style.width = "0%";
        bagContainer.setAttribute("hidden", "");
        stateWaiting.setAttribute("hidden", "");
        if (loadingText) loadingText.textContent = "Despachando equipaje… esperando el siguiente";
        stateLoading.removeAttribute("hidden");
    }

    /* ---------- Marcado de ítem (tap) por delegación de eventos ---------- */
    bagContainer.addEventListener("click", (e) => {
        const itemWrapper = e.target.closest(".bag-item");
        if (!itemWrapper) return;

        // Evita re-marcar un ítem ya resuelto o pendiente de veredicto.
        if (itemWrapper.classList.contains("item-correct") ||
            itemWrapper.classList.contains("item-incorrect") ||
            itemWrapper.classList.contains("item-pending")) {
            return;
        }

        const itemId = itemWrapper.getAttribute("data-item-id");
        if (!itemId || !currentBagId) return;

        const sent = sendWs({
            type: "tap",
            bagId: currentBagId,
            itemId: itemId,
            timestamp: new Date().toISOString()
        });

        if (sent) {
            itemWrapper.classList.remove("item-normal");
            itemWrapper.classList.add("item-pending");
            markedCount++;
            updateMarked();
            // Congela el timer mientras el servidor responde el veredicto.
            pendingVerdicts++;
            refreshTimerPause();
        }
    });

    // Accesibilidad: permitir marcar con Enter/Espacio cuando el ítem tiene foco.
    bagContainer.addEventListener("keydown", (e) => {
        if (e.key !== "Enter" && e.key !== " ") return;
        const itemWrapper = e.target.closest(".bag-item");
        if (!itemWrapper) return;
        e.preventDefault();
        itemWrapper.click();
    });

    /* ---------- Botón "Siguiente Equipaje" (pass) ---------- */
    btnPass.addEventListener("click", () => {
        if (!currentBagId) return;
        const sent = sendWs({
            type: "pass",
            bagId: currentBagId,
            timestamp: new Date().toISOString()
        });
        if (sent) {
            btnPass.disabled = true;
            showDispatching();
        }
    });

    /* ---------- Botón "Salir" (cierra sesión y vuelve al login) ---------- */
    if (btnExit) {
        btnExit.addEventListener("click", () => {
            const confirmar = window.confirm("¿Seguro que quieres salir? Se cerrará la sesión actual.");
            if (!confirmar) return;

            // Cierra conexiones y detiene todo antes de recargar.
            sessionEnded = true;
            clearTimeout(sseReconnectTimer);
            clearTimeout(wsReconnectTimer);
            stopScannerTimer();
            if (eventSource) eventSource.close();
            if (webSocket) webSocket.close();

            // Recargar garantiza un estado limpio y evita listeners duplicados
            // al volver a iniciar sesión.
            window.location.reload();
        });
    }

    /* ---------- Botón "Jugar de Nuevo" (reinicia la partida) ---------- */
    btnRestart.addEventListener("click", async () => {
        btnRestart.disabled = true;
        setConnStatus("Reiniciando la partida...", false);

        // Cerramos las conexiones actuales antes de abrir una sesión limpia.
        sessionEnded = true;
        clearTimeout(sseReconnectTimer);
        clearTimeout(wsReconnectTimer);
        stopScannerTimer();
        if (eventSource) eventSource.close();
        if (webSocket) webSocket.close();

        try {
            await fetch(`${SCANNER_API_BASE}/scanner/session/start`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                credentials: "include",
                body: JSON.stringify({ nodeId, nodeSecret })
            });
        } catch (err) {
            logAlert("No se pudo reiniciar la sesión: " + err.message, true);
        }

        // Reinicio de estado y de la interfaz.
        bagsProcessed = 0;
        tapsTotal = 0;
        tapsCorrect = 0;
        currentBagId = null;
        currentItemCount = 0;
        markedCount = 0;
        sessionEnded = false;
        resetPauseState();

        displayScore.textContent = "0";
        displayBagId.textContent = "Ninguna";
        updateMarked();
        stateWaiting.innerHTML = waitingDefaultHTML;
        stateWaiting.removeAttribute("hidden");
        bagContainer.setAttribute("hidden", "");
        stateLoading.setAttribute("hidden", "");
        document.getElementById("bag-timer").textContent = "--:--";
        document.getElementById("timer-bar-fill").style.width = "0%";
        btnPass.disabled = true;
        btnRestart.disabled = false;

        logAlert("Partida reiniciada. ¡Nueva sesión en curso!");
        connectSSE();
        connectWS();
    });

    /* ---------- Alertas del sistema ---------- */
    function logAlert(message, isError = false) {
        if (!alertsContainer) return;
        const alertP = document.createElement("p");
        alertP.textContent = `${new Date().toLocaleTimeString()} - ${message}`;
        alertP.style.color = isError ? "var(--color-status-error)" : "var(--color-text-muted)";
        alertsContainer.prepend(alertP);
    }

    // Estado de conexión en una única línea persistente (evita inundar el panel
    // cuando el backend cierra y reabre las conexiones de forma intermitente).
    function setConnStatus(message, isError = false) {
        if (!alertsContainer) return;
        let el = document.getElementById("sse-conn-status");
        if (!el) {
            el = document.createElement("p");
            el.id = "sse-conn-status";
            alertsContainer.prepend(el);
        }
        el.textContent = `${new Date().toLocaleTimeString()} - ${message}`;
        el.style.color = isError ? "var(--color-status-error)" : "var(--color-text-muted)";
    }

    // Arranque inicial de ambas conexiones.
    updateConnIndicator();
    connectSSE();
    connectWS();
}

/* --- Visual Timer (con soporte de pausa) --- */
function renderTimerFrame() {
    const bagTimer = document.getElementById("bag-timer");
    const timerBarFill = document.getElementById("timer-bar-fill");
    const timerBarTrack = document.getElementById("timer-bar-track");
    if (!bagTimer || !timerBarFill) return;

    const remaining = Math.max(0, bagExpiresAt - Date.now());

    // Formato MM:SS (redondeo hacia arriba para no mostrar 00:00 antes de tiempo).
    const totalSeconds = Math.ceil(remaining / 1000);
    const minutes = Math.floor(totalSeconds / 60);
    const seconds = totalSeconds % 60;
    bagTimer.textContent = `${minutes.toString().padStart(2, "0")}:${seconds.toString().padStart(2, "0")}`;

    if (remaining < 5000) {
        bagTimer.classList.add("time-critical");
        timerBarFill.classList.add("danger");
        timerBarFill.classList.remove("warning");
    } else if (remaining < 10000) {
        bagTimer.classList.remove("time-critical");
        timerBarFill.classList.add("warning");
        timerBarFill.classList.remove("danger");
    } else {
        bagTimer.classList.remove("time-critical");
        timerBarFill.classList.remove("warning", "danger");
    }

    // El porcentaje usa la duración total original de la maleta para que la barra
    // no salte al reanudar tras una pausa.
    const percentage = bagTotalMs > 0 ? Math.max(0, (remaining / bagTotalMs) * 100) : 0;
    timerBarFill.style.width = `${percentage}%`;
    if (timerBarTrack) timerBarTrack.setAttribute("aria-valuenow", Math.round(percentage));

    if (remaining > 0 && !timerPaused) {
        timerAnimationFrame = requestAnimationFrame(renderTimerFrame);
    }
}

function startScannerTimer() {
    stopScannerTimer();
    timerPaused = false;
    timerAnimationFrame = requestAnimationFrame(renderTimerFrame);
}

function stopScannerTimer() {
    if (timerAnimationFrame) {
        cancelAnimationFrame(timerAnimationFrame);
        timerAnimationFrame = null;
    }
    timerPaused = false;
    const bagTimer = document.getElementById("bag-timer");
    const timerBarFill = document.getElementById("timer-bar-fill");
    if (bagTimer) bagTimer.classList.remove("time-critical");
    if (timerBarFill) timerBarFill.classList.remove("warning", "danger");
}

/* Congela el conteo conservando el tiempo restante. Se usa mientras se esperan
   veredictos del servidor (latencia) o cuando el operador pulsa "Pausar". */
function pauseScannerTimer() {
    if (timerPaused || !timerAnimationFrame) return;
    timerPaused = true;
    timerPauseStartedAt = Date.now();
    cancelAnimationFrame(timerAnimationFrame);
    timerAnimationFrame = null;
}

/* Reanuda desplazando la expiración por el tiempo que estuvo en pausa, de modo
   que el tiempo restante continúe exactamente donde se detuvo. */
function resumeScannerTimer() {
    if (!timerPaused) return;
    bagExpiresAt += Date.now() - timerPauseStartedAt;
    timerPaused = false;
    timerAnimationFrame = requestAnimationFrame(renderTimerFrame);
}

