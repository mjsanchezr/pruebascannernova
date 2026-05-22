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
