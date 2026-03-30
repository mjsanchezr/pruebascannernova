[![Review Assignment Due Date](https://classroom.github.com/assets/deadline-readme-button-22041afd0340ce965d47ae6ef1cefeee28c7c493a6346c4f15d667ab976d596c.svg)](https://classroom.github.com/a/lcLcP2Ab)
[![Open in Codespaces](https://classroom.github.com/assets/launch-codespace-2972f46106e565e64193e422d61a12cf1da4916b45550586e14ef0a7c637dd04.svg)](https://classroom.github.com/open-in-codespaces?assignment_repo_id=23352006)
# 🛫 Proyecto Terminal Nova — Programación Orientada a la Web

## CREDENCIAL DE OPERADOR

| Campo | Datos |
| --- | --- |
| **Nombre** | Mario José Sánchez Rodríguez
| **Cédula** | V-30496689
| **Correo** | mjsanchez.24@est.ucab.edu.ve
| **Login M7** | mjsanchez.24
| **GitHub** | mjsanchezr
| **Rango** | 🎓 Pasante de Operaciones

**Semestre:** Marzo–Julio 2026 (TERM 202625)
**Escuela:** Ingeniería Informática — UCAB

---

Bienvenido al equipo de Terminal Nova, Operador. Este repositorio es tu espacio de trabajo para todo el semestre: el proyecto del simulador BHS, los talleres técnicos y las defensas express.

## Estructura del repositorio

```
├── .github/workflows/    # Workflows de auto-corrección (NO modificar)
│
├── mock/
│   └── mock-bhs.json     # Equipaje de ejemplo para la Fase 1 (v1)
│
├── src/                  # Tu proyecto del simulador BHS
│   ├── index.html        # Punto de entrada de la interfaz SCADA
│   ├── styles/
│   │   └── main.css
│   └── scripts/
│       └── app.js
│
├── workshops/
│   ├── workshop-01/      # Manual del Nuevo Operador (HTML Semántico)
│   │   ├── index.html
│   │   ├── airline-codes.html
│   │   └── registration.html
│   ├── workshop-02/      # Panel de Vuelos FIDS (CSS Avanzado)
│   └── workshop-03/      # Torre de Control Meteorológica (Fetch API)
│
├── lib/                  # Wrappers provistos por el profesor (Fase 3)
└── docs/                 # Documentación de la API (se entrega en Fase 2)
```

## ¿Cómo trabajar?

### Proyecto (carpeta `src/`)

Tu interfaz SCADA del simulador BHS vive aquí. Durante la **Fase 1** trabajarás con datos *mock* del archivo `mock/mock-bhs.json`. A partir de la **Fase 2**, te conectarás al servidor real.

### Talleres (carpeta `workshops/`)

Cada taller se entrega en un **branch** separado:

```bash
# Ejemplo: entregar el Taller 1
git checkout -b feature/workshop-01-operator-manual
# ... trabajar en workshops/workshop-01/ ...
git add .
git commit -m 'feat: complete workshop 01 - operator manual'
git push origin feature/workshop-01-operator-manual
```

El *workflow* de auto-corrección se dispara automáticamente al hacer `push`.

### Defensas Express

```bash
git checkout -b defense/workshop-01
# ... implementar la modificación indicada por el profesor ...
git push origin defense/workshop-01
```

## Mock BHS Data

El archivo `mock/mock-bhs.json` contiene 20 maletas con la estructura que el servidor real enviará vía SSE en la Fase 2:

```json
{
    "id": "bag-...",
    "flightId": "NV-...",
    "isRush": false,
    "ttl": 120000,
    "passenger": { "name": "...", "pnr": "...", "destination": "..." },
    "payload": "...(base64)...",
    "rfidEpc": "...(hex 24 chars)..."
}
```

## Convenciones de código

- **Idioma del código:** Inglés (variables, funciones, clases, archivos, directorios).
- **Idioma de documentación:** Español (README, comentarios descriptivos, contenido visible al usuario).
- **Archivos y carpetas:** `kebab-case`.
- **Clases:** `PascalCase`.
- **Funciones y variables:** `camelCase`.
- **Constantes:** `UPPER_SNAKE_CASE`.
- **Atributos y valores:** `kebab-casee`.
- **Comillas:** Simples o *template literals* en JavaScript. Comillas dobles en HTML / CSS.
- **Punto y coma:** Obligatorio.
- **Indentación:** 4 espacios para JavaScript / JSON | 2 espacios para HTML y CSS.
- **Codificación:** UTF-8, fin de línea LF.
- **HTML:** Todos los *tags* deben cerrarse explícitamente (`<img />`, `<br />`, `<input />`).

Si usas VS Code con la extensión [EditorConfig](https://marketplace.visualstudio.com/items?itemName=EditorConfig.EditorConfig), tu editor aplica automáticamente la indentación y codificación correctas. Si usas algún editor de Jetbrains, ya debería reconocer el `.editorconfig` de manera predeterminada.

## ⚠️ Importante

- **No modifiques** la carpeta `.github/` — contiene los *workflows* de auto-corrección. Si la ejecución de un Action falla, califica la entrega con cero (0) puntos.
- La carpeta `lib/` recibirá *wrappers* del profesor en la Fase 3.
