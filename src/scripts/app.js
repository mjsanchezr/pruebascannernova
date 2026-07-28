'use strict';

/**
 * Terminal Nova — BHS Client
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

console.log('Terminal Nova — SCADA Control initialized.');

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
let timerAnimationFrame = null;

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
});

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
    const btnPass = document.getElementById("btn-pass");
    const displayScore = document.getElementById("display-score");

    // 1. SSE Connection (Limpio y con credenciales)
    eventSource = new EventSource(`${SCANNER_API_BASE}/scanner/stream`, { withCredentials: true });

    eventSource.onopen = () => logAlert("SSE conectado exitosamente.");
    
    eventSource.onerror = () => logAlert("Error en conexión SSE. Reconectando...", true);

    eventSource.addEventListener("bag:new", async (event) => {
        const data = JSON.parse(event.data);
        currentBagId = data.id;
        bagExpiresAt = new Date(data.expiresAt).getTime();
        
        displayBagId.textContent = currentBagId;
        btnPass.disabled = false;
        
        stateWaiting.setAttribute("hidden", "");
        bagContainer.setAttribute("hidden", "");
        stateLoading.removeAttribute("hidden");
        bagContainer.innerHTML = "";
        
        try {
            const items = data.items || [];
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
                
                if (item.x !== undefined && item.y !== undefined) {
                    itemWrapper.style.left = `${item.x}%`;
                    itemWrapper.style.top = `${item.y}%`;
                } else {
                    itemWrapper.style.left = `${Math.random() * 80 + 10}%`;
                    itemWrapper.style.top = `${Math.random() * 80 + 10}%`;
                }
                
                if (item.width) itemWrapper.style.width = `${item.width}px`;
                if (item.height) itemWrapper.style.height = `${item.height}px`;
                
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
        bagContainer.innerHTML = "";
        bagContainer.setAttribute("hidden", "");
        stateWaiting.removeAttribute("hidden");
        btnPass.disabled = true;
        stopScannerTimer();
        
        displayBagId.textContent = "—";
        document.getElementById("bag-timer").textContent = "--:--";
        document.getElementById("timer-bar-fill").style.width = "0%";
        
        if (data.scoreTotal !== undefined) displayScore.textContent = data.scoreTotal;
    });

    eventSource.addEventListener("session:end", (event) => {
        const data = JSON.parse(event.data);
        if (eventSource) eventSource.close();
        if (webSocket) webSocket.close();
        stopScannerTimer();
        
        bagContainer.setAttribute("hidden", "");
        stateWaiting.setAttribute("hidden", "");
        stateLoading.setAttribute("hidden");
        btnPass.disabled = true;
        
        const finalScore = data.finalScore !== undefined ? data.finalScore : displayScore.textContent;
        logAlert(`Sesión finalizada. Puntaje final: ${finalScore}`);
    });

    // 2. WebSocket Connection (Limpio, la cookie viaja sola)
    webSocket = new WebSocket(`${SCANNER_WS_BASE}/scanner/ws`);

    webSocket.onopen = () => logAlert("WebSocket conectado exitosamente.");
    webSocket.onerror = () => logAlert("Error en conexión WS.", true);
    webSocket.onclose = () => logAlert("Conexión WS cerrada.", true);

    webSocket.onmessage = (event) => {
        const data = JSON.parse(event.data);
        if (data.type === "verdict") {
            if (data.scoreTotal !== undefined) displayScore.textContent = data.scoreTotal;
            
            if (data.itemId) {
                const itemElem = bagContainer.querySelector(`[data-item-id="${data.itemId}"]`);
                if (itemElem) {
                    itemElem.classList.remove("item-normal");
                    const isCorrect = data.isHit || data.correct === true;
                    if (isCorrect) itemElem.classList.add("item-correct");
                    else itemElem.classList.add("item-incorrect");
                }
            }
        }
    };

    // Delegación de Eventos en el contenedor
    bagContainer.addEventListener("click", (e) => {
        const itemWrapper = e.target.closest(".bag-item");
        if (!itemWrapper) return;
        
        const itemId = itemWrapper.getAttribute("data-item-id");
        if (!itemId || !webSocket || webSocket.readyState !== WebSocket.OPEN) return;
        
        webSocket.send(JSON.stringify({
            type: "tap",
            bagId: currentBagId,
            itemId: itemId,
            timestamp: new Date().toISOString()
        }));
    });

    // Evento botón Pass
    btnPass.addEventListener("click", () => {
        if (!currentBagId || !webSocket || webSocket.readyState !== WebSocket.OPEN) return;
        webSocket.send(JSON.stringify({
            type: "pass",
            bagId: currentBagId,
            timestamp: new Date().toISOString()
        }));
    });

    // Función auxiliar de logging visual
    function logAlert(message, isError = false) {
        if (!alertsContainer) return;
        const alertP = document.createElement("p");
        alertP.textContent = `${new Date().toLocaleTimeString()} - ${message}`;
        alertP.style.color = isError ? "var(--color-status-error)" : "var(--color-text-muted)";
        alertsContainer.prepend(alertP);
    }
}

/* --- Visual Timer --- */
function startScannerTimer() {
    stopScannerTimer();
    const bagTimer = document.getElementById("bag-timer");
    const timerBarFill = document.getElementById("timer-bar-fill");
    
    const initialTime = Math.max(0, bagExpiresAt - Date.now());

    function tick() {
        const now = Date.now();
        const remaining = Math.max(0, bagExpiresAt - now);
        
        const seconds = Math.floor(remaining / 1000);
        const ms = Math.floor((remaining % 1000) / 10);
        bagTimer.textContent = `${seconds.toString().padStart(2, '0')}:${ms.toString().padStart(2, '0')}`;
        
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

        const percentage = initialTime > 0 ? Math.max(0, (remaining / initialTime) * 100) : 0;
        timerBarFill.style.width = `${percentage}%`;

        if (remaining > 0) {
            timerAnimationFrame = requestAnimationFrame(tick);
        }
    }
    timerAnimationFrame = requestAnimationFrame(tick);
}

function stopScannerTimer() {
    if (timerAnimationFrame) {
        cancelAnimationFrame(timerAnimationFrame);
        timerAnimationFrame = null;
    }
    const bagTimer = document.getElementById("bag-timer");
    const timerBarFill = document.getElementById("timer-bar-fill");
    if (bagTimer) bagTimer.classList.remove("time-critical");
    if (timerBarFill) timerBarFill.classList.remove("warning", "danger");
}
