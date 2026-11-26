
"use strict";

/* =====================================
   CONFIGURACIÓN
===================================== */

const STORAGE_KEY = "sudokuPwaV1";

const LEVELS = {
    "muy-facil": { label: "Muy fácil", clues: 48 },
    "facil":     { label: "Fácil", clues: 42 },
    "medio":     { label: "Medio", clues: 36 },
    "dificil":   { label: "Difícil", clues: 31 },
    "experto":   { label: "Experto", clues: 27 }
};

let game = null;
let selected = -1;
let notesMode = false;
let elapsed = 0;
let timerId = null;
let paused = false;
let history = [];

let settings = {
    theme: "claro",
    highlight: true,
    same: true,
    mode: "normal"
};

let stats = {
    played: 0,
    won: 0,
    best: null,
    hints: 0
};

const $ = id => document.getElementById(id);


/* =================================
   SISTEMA DE SONIDO
================================= */

const SudokuAudio = {

    enabled: localStorage.getItem("sudokuSound") !== "false",

    volume: Number(localStorage.getItem("sudokuVolume") ?? 0.35),

    context: null,

    init() {
        if (!this.context) {
            const AudioContext =
                window.AudioContext || window.webkitAudioContext;

            if (AudioContext) {
                this.context = new AudioContext();
            }
        }

        if (this.context?.state === "suspended") {
            this.context.resume();
        }
    },

    play(frequency, duration = 0.09, type = "sine", volume = 1) {

        if (!this.enabled) return;

        this.init();

        if (!this.context) return;

        const oscillator = this.context.createOscillator();
        const gain = this.context.createGain();

        const now = this.context.currentTime;

        oscillator.type = type;
        oscillator.frequency.setValueAtTime(frequency, now);

        gain.gain.setValueAtTime(
            Math.max(0.0001, this.volume * volume),
            now
        );

        gain.gain.exponentialRampToValueAtTime(
            0.0001,
            now + duration
        );

        oscillator.connect(gain);
        gain.connect(this.context.destination);

        oscillator.start(now);
        oscillator.stop(now + duration);
    },

    click() {
        this.play(650, 0.045, "sine", 0.45);
    },

    number() {
        this.play(780, 0.11, "sine", 0.65);
    },

    erase() {
        this.play(330, 0.10, "triangle", 0.5);
    },

    error() {
        this.play(185, 0.22, "triangle", 0.65);
    },

    hint() {
        this.play(620, 0.12, "sine", 0.55);

        setTimeout(() => {
            this.play(880, 0.16, "sine", 0.55);
        }, 110);
    },

    pause() {
        this.play(440, 0.15, "sine", 0.4);
    },

    win() {
        const notes = [523, 659, 784, 1047];

        notes.forEach((frequency, index) => {
            setTimeout(() => {
                this.play(frequency, 0.24, "sine", 0.6);
            }, index * 150);
        });
    },

    toggle() {
        this.enabled = !this.enabled;

        localStorage.setItem("sudokuSound", this.enabled);

        if (this.enabled) {
            this.click();
        }

        return this.enabled;
    },

    setVolume(value) {
        this.volume = Math.max(0, Math.min(1, Number(value)));

        localStorage.setItem("sudokuVolume", this.volume);
    }
};


/* =====================================
   UTILIDADES
===================================== */

function shuffle(array) {

    for (let i = array.length - 1; i > 0; i--) {

        const j = Math.floor(Math.random() * (i + 1));

        [array[i], array[j]] =
        [array[j], array[i]];
    }

    return array;
}


function formatTime(seconds) {

    const minutes = Math.floor(seconds / 60);

    const remaining = seconds % 60;

    return (
        String(minutes).padStart(2, "0") +
        ":" +
        String(remaining).padStart(2, "0")
    );
}


/* =====================================
   MOTOR SUDOKU
===================================== */

function getCandidates(grid, row, col) {

    const used = new Set();

    for (let i = 0; i < 9; i++) {

        used.add(grid[row * 9 + i]);

        used.add(grid[i * 9 + col]);
    }

    const boxRow = Math.floor(row / 3) * 3;
    const boxCol = Math.floor(col / 3) * 3;

    for (let y = 0; y < 3; y++) {

        for (let x = 0; x < 3; x++) {

            used.add(
                grid[(boxRow + y) * 9 + boxCol + x]
            );
        }
    }

    const result = [];

    for (let n = 1; n <= 9; n++) {

        if (!used.has(n)) {
            result.push(n);
        }
    }

    return result;
}


/* =====================================
   RESOLVEDOR DE SUDOKU
===================================== */

function solveSudoku(grid, limit = 2) {

    let bestIndex = -1;
    let bestCandidates = null;

    for (let i = 0; i < 81; i++) {

        if (grid[i] !== 0) continue;

        const candidates = getCandidates(
            grid,
            Math.floor(i / 9),
            i % 9
        );

        if (
            bestCandidates === null ||
            candidates.length < bestCandidates.length
        ) {

            bestIndex = i;
            bestCandidates = candidates;

            if (candidates.length <= 1) break;
        }
    }

    if (bestIndex === -1) return 1;

    if (bestCandidates.length === 0) return 0;

    let count = 0;

    for (const n of shuffle(bestCandidates)) {

        grid[bestIndex] = n;

        count += solveSudoku(
            grid,
            limit - count
        );

        grid[bestIndex] = 0;

        if (count >= limit) return count;
    }

    return count;
}


/* =====================================
   GENERAR SOLUCIÓN COMPLETA
===================================== */

function fillGrid(grid) {

    let bestIndex = -1;
    let bestCandidates = null;

    for (let i = 0; i < 81; i++) {

        if (grid[i] !== 0) continue;

        const candidates = getCandidates(
            grid,
            Math.floor(i / 9),
            i % 9
        );

        if (
            bestCandidates === null ||
            candidates.length < bestCandidates.length
        ) {

            bestIndex = i;
            bestCandidates = candidates;

            if (candidates.length <= 1) break;
        }
    }

    if (bestIndex === -1) return true;

    for (const n of shuffle(bestCandidates)) {

        grid[bestIndex] = n;

        if (fillGrid(grid)) return true;

        grid[bestIndex] = 0;
    }

    return false;
}


/* =====================================
   CREAR NUEVO TABLERO
===================================== */

function generatePuzzle(level) {

    const solution = Array(81).fill(0);

    fillGrid(solution);

    const puzzle = solution.slice();

    const target = LEVELS[level].clues;

    const positions = shuffle(
        Array.from({ length: 81 }, (_, i) => i)
    );

    let removed = 0;

    for (const index of positions) {

        if (81 - removed <= target) break;

        const oldValue = puzzle[index];

        puzzle[index] = 0;

        const test = puzzle.slice();

        const solutions = solveSudoku(test, 2);

        // Conservamos únicamente tableros
        // con solución única.

        if (solutions !== 1) {

            puzzle[index] = oldValue;

        } else {

            removed++;
        }
    }

    return {
        solution,
        puzzle
    };
}


/* =====================================
   GUARDAR Y RECUPERAR PARTIDA
===================================== */

function saveGame() {

    const data = {

        game,
        elapsed,
        settings,
        stats

    };

    localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify(data)
    );
}


function loadGame() {

    try {

        const data = JSON.parse(
            localStorage.getItem(STORAGE_KEY)
        );

        if (!data) return;

        settings = {
            ...settings,
            ...data.settings
        };

        stats = {
            ...stats,
            ...data.stats
        };

        if (data.game) {

            game = data.game;

            elapsed = data.elapsed || 0;
        }

    } catch (error) {

        console.warn("No se pudo recuperar la partida.");

    }
}


/* =====================================
   TEMAS VISUALES
===================================== */

function applyTheme() {

    document.body.dataset.theme =
        settings.theme;

    $("themeSelect").value =
        settings.theme;

    $("highlightToggle").checked =
        settings.highlight;

    $("sameToggle").checked =
        settings.same;

    $("modeSelect").value =
        settings.mode;
}


/* =====================================
   CAMBIO DE PANTALLA
===================================== */

function showScreen(screenId) {

    const screens = [
        "homeScreen",
        "gameScreen",
        "statsScreen",
        "settingsScreen"
    ];

    screens.forEach(id => {

        $(id).classList.toggle(
            "hidden",
            id !== screenId
        );

    });
}


/* =====================================
   CRONÓMETRO
===================================== */

function startTimer() {

    clearInterval(timerId);

    timerId = setInterval(() => {

        if (!game || paused) return;

        elapsed++;

        $("timer").textContent =
            formatTime(elapsed);

        if (elapsed % 5 === 0) {
            saveGame();
        }

    }, 1000);
}


/* =====================================
   NUEVA PARTIDA
===================================== */

function newGame(level) {

    const generated = generatePuzzle(level);

    game = {

        level,

        initial: generated.puzzle.slice(),

        values: generated.puzzle.slice(),

        solution: generated.solution,

        notes: Array.from(
            { length: 81 },
            () => []
        ),

        errors: false
    };

    selected = -1;

    history = [];

    elapsed = 0;

    paused = false;

    notesMode = false;

    $("notesBtn").classList.remove("active");

    $("pauseBtn").textContent = "Pausar";

    $("levelSelect").value = level;

    renderBoard();

    showScreen("gameScreen");

    startTimer();

    saveGame();
}


/* =====================================
   DIBUJAR TABLERO
===================================== */

function renderBoard() {

    if (!game) return;

    const board = $("board");

    board.innerHTML = "";

    for (let i = 0; i < 81; i++) {

        const cell = document.createElement("button");

        cell.type = "button";

        cell.className = "cell";

        cell.setAttribute("role", "gridcell");

        const value = game.values[i];

        const row = Math.floor(i / 9);

        const col = i % 9;

        if (game.initial[i]) {
            cell.classList.add("fixed");
        }

        // RESALTAR FILA, COLUMNA Y BLOQUE

        if (selected >= 0) {

            const selectedRow = Math.floor(selected / 9);

            const selectedCol = selected % 9;

            const related =
                row === selectedRow ||
                col === selectedCol ||
                (
                    Math.floor(row / 3) ===
                    Math.floor(selectedRow / 3) &&
                    Math.floor(col / 3) ===
                    Math.floor(selectedCol / 3)
                );

            if (settings.highlight && related) {
                cell.classList.add("related");
            }

            if (i === selected) {
                cell.classList.add("selected");
            }

            if (
                settings.same &&
                value &&
                value === game.values[selected]
            ) {
                cell.classList.add("same");
            }
        }

        // NÚMERO DEFINITIVO

        if (value) {

            cell.textContent = value;

        } else {

            const notes = document.createElement("span");

            notes.className = "notes";

            for (let n = 1; n <= 9; n++) {

                const item = document.createElement("span");

                item.textContent =
                    game.notes[i].includes(n) ? n : "";

                notes.appendChild(item);
            }

            cell.appendChild(notes);
        }

        // DETECTAR ERRORES

        if (
            settings.mode !== "sin-errores" &&
            game.errors &&
            value &&
            !game.initial[i] &&
            hasConflict(i, value)
        ) {

            cell.classList.add("error");
        }

        cell.addEventListener("click", () => {

            if (paused) return;

            SudokuAudio.click();
            selected = i;

            renderBoard();

        });

        board.appendChild(cell);
    }

    $("timer").textContent =
        formatTime(elapsed);

    updateNumberPad();

    $("undoBtn").disabled =
        history.length === 0;
}


/* =====================================
   COMPROBAR CONFLICTOS
===================================== */

function hasConflict(index, number) {

    const row = Math.floor(index / 9);

    const col = index % 9;

    for (let i = 0; i < 9; i++) {

        if (
            i !== col &&
            game.values[row * 9 + i] === number
        ) return true;

        if (
            i !== row &&
            game.values[i * 9 + col] === number
        ) return true;
    }

    const boxRow = Math.floor(row / 3) * 3;

    const boxCol = Math.floor(col / 3) * 3;

    for (let y = 0; y < 3; y++) {

        for (let x = 0; x < 3; x++) {

            const index2 =
                (boxRow + y) * 9 + boxCol + x;

            if (
                index2 !== index &&
                game.values[index2] === number
            ) return true;
        }
    }

    return false;
}


/* =====================================
   DESHACER MOVIMIENTOS
===================================== */

function saveHistory() {

    history.push({

        values: game.values.slice(),

        notes: game.notes.map(
            notes => notes.slice()
        )

    });

    if (history.length > 100) {
        history.shift();
    }
}


function undoMove() {

    if (!history.length || !game) return;

    SudokuAudio.click();

    const previous = history.pop();

    game.values = previous.values;

    game.notes = previous.notes;

    renderBoard();

    saveGame();
}


/* =====================================
   INTRODUCIR NÚMEROS
===================================== */

function setNumber(number) {

    if (!game || selected < 0 || paused) return;

    const index = selected;

    if (game.initial[index]) {

        showMessage(
            "Esta casilla no se puede modificar."
        );

        return;
    }

    saveHistory();

    // MODO NOTAS

    if (notesMode) {

        const current = game.notes[index];

        if (current.includes(number)) {

            game.notes[index] =
                current.filter(n => n !== number);

        } else {

            game.notes[index] =
                [...current, number].sort();

        }

    }

    // MODO NORMAL

    else {

        game.values[index] = number;

        if (hasConflict(index, number)) {
            SudokuAudio.error();

        } else {
            SudokuAudio.number();
        }

        game.notes[index] = [];

        // Eliminar el candidato de casillas relacionadas

        for (let i = 0; i < 81; i++) {

            if (i !== index) {

                game.notes[i] =
                    game.notes[i].filter(n => n !== number);
            }
        }
    }

    game.errors = true;

    renderBoard();

    saveGame();

    checkWin();
}


/* =====================================
   BORRAR CASILLA
===================================== */

function eraseCell() {

    if (!game || selected < 0 || paused) return;

    if (game.initial[selected]) return;

    saveHistory();
    SudokuAudio.erase();

    game.values[selected] = 0;

    game.notes[selected] = [];

    game.errors = true;

    renderBoard();

    saveGame();
}


/* =====================================
   ACTUALIZAR TECLADO
===================================== */

function updateNumberPad() {

    document
        .querySelectorAll(".number-pad button")
        .forEach(button => {

            const number = Number(
                button.dataset.number
            );

            const count = game.values.filter(
                value => value === number
            ).length;

            button.disabled = count >= 9;

        });
}


/* =====================================
   MENSAJES
===================================== */

function showMessage(text, type = "") {

    const message = $("message");

    message.textContent = text;

    message.className =
        "message " + type;
}


/* =====================================
   COMPROBAR ERRORES
===================================== */

function checkErrors() {

    if (!game) return;

    const incorrect = [];

    for (let i = 0; i < 81; i++) {

        if (
            game.values[i] &&
            !game.initial[i] &&
            game.values[i] !== game.solution[i]
        ) {

            incorrect.push(i);
        }
    }

    game.errors = true;

    if (incorrect.length) {
        SudokuAudio.error();
    }

    renderBoard();

    if (incorrect.length) {

        showMessage(
            `Hay ${incorrect.length} número(s) incorrectos.`,
            "error"
        );

    } else {

        showMessage(
            "No se detectan errores.",
            "success"
        );
    }

    saveGame();
}


/* =====================================
   CANDIDATOS AUTOMÁTICOS
===================================== */

function automaticNotes() {

    if (!game || paused) return;

    saveHistory();

    for (let i = 0; i < 81; i++) {

        if (!game.values[i]) {

            game.notes[i] = getCandidates(
                game.values,
                Math.floor(i / 9),
                i % 9
            );
        }
    }

    renderBoard();

    saveGame();

    showMessage(
        "Candidatos posibles actualizados."
    );
}


/* =====================================
   PISTAS
===================================== */

function giveHint() {

    if (!game || paused) return;

    let index = selected;

    if (
        index < 0 ||
        game.values[index] ||
        game.initial[index]
    ) {

        const empty = [];

        for (let i = 0; i < 81; i++) {

            if (!game.values[i]) {
                empty.push(i);
            }
        }

        if (!empty.length) return;

        index = empty[
            Math.floor(Math.random() * empty.length)
        ];
    }

    saveHistory();

    game.values[index] =
        game.solution[index];

    game.notes[index] = [];

    selected = index;

    stats.hints++;

    SudokuAudio.hint();

    game.errors = true;

    renderBoard();

    saveGame();

    showMessage(
        "Se ha colocado un número correcto."
    );

    checkWin();
}


/* =====================================
   FINALIZAR PARTIDA
===================================== */

function checkWin() {

    if (
        !game ||
        !game.values.every(
            (value, index) =>
                value === game.solution[index]
        )
    ) return;

    clearInterval(timerId);

    SudokuAudio.win();

    stats.played++;

    stats.won++;

    if (
        stats.best === null ||
        elapsed < stats.best
    ) {

        stats.best = elapsed;
    }

    saveGame();

    showModal(
        "¡Sudoku completado!",
        `Has resuelto el tablero en ${formatTime(elapsed)}.`,
        [
            {
                text: "Volver al menú",
                kind: "secondary",
                action: () => showScreen("homeScreen")
            },
            {
                text: "Nuevo Sudoku",
                kind: "primary",
                action: openNewGame
            }
        ]
    );
}


/* =====================================
   VENTANAS MODALES
===================================== */

function showModal(title, text, actions) {

    $("modalTitle").textContent = title;

    $("modalBody").innerHTML = "";

    const paragraph = document.createElement("p");

    paragraph.textContent = text;

    $("modalBody").appendChild(paragraph);

    const container = $("modalActions");

    container.innerHTML = "";

    actions.forEach(action => {

        const button = document.createElement("button");

        button.className =
            "btn " + action.kind;

        button.textContent = action.text;

        button.onclick = () => {

            $("modal").classList.add("hidden");

            if (action.action) {
                action.action();
            }
        };

        container.appendChild(button);
    });

    $("modal").classList.remove("hidden");
}


/* =====================================
   SELECCIÓN DE DIFICULTAD
===================================== */

function openNewGame() {

    const container = document.createElement("div");

    const paragraph = document.createElement("p");

    paragraph.textContent =
        "Selecciona la dificultad del nuevo Sudoku.";

    container.appendChild(paragraph);

    const select = document.createElement("select");

    select.id = "newGameLevel";

    Object.entries(LEVELS).forEach(([key, level]) => {

        const option = document.createElement("option");

        option.value = key;

        option.textContent = level.label;

        select.appendChild(option);
    });

    select.value =
        game ? game.level : "medio";

    container.appendChild(select);

    $("modalTitle").textContent = "Nueva partida";

    $("modalBody").innerHTML = "";

    $("modalBody").appendChild(container);

    $("modalActions").innerHTML = "";

    const cancel = document.createElement("button");

    cancel.className = "btn secondary";

    cancel.textContent = "Cancelar";

    cancel.onclick = () => {
        $("modal").classList.add("hidden");
    };

    const start = document.createElement("button");

    start.className = "btn primary";

    start.textContent = "Empezar";

    start.onclick = () => {

        const level = select.value;

        $("modal").classList.add("hidden");

        newGame(level);
    };

    $("modalActions").append(cancel, start);

    $("modal").classList.remove("hidden");
}


/* =====================================
   ESTADÍSTICAS
===================================== */

function updateStats() {

    $("statPlayed").textContent = stats.played;

    $("statWon").textContent = stats.won;

    $("statBest").textContent =
        stats.best === null
            ? "—"
            : formatTime(stats.best);

    $("statHints").textContent = stats.hints;
}


/* =====================================
   PAUSAR PARTIDA
===================================== */

function pauseGame() {

    if (!game) return;

    paused = !paused;

    $("pauseBtn").textContent =
        paused ? "Reanudar" : "Pausar";

    if (paused) {
        SudokuAudio.pause();

        showModal(
            "Partida pausada",
            "El cronómetro está detenido.",
            [
                {
                    text: "Reanudar",
                    kind: "primary",
                    action: () => {
                        paused = false;
                        $("pauseBtn").textContent = "Pausar";
                    }
                }
            ]
        );
    }
}


/* =====================================
   REINICIAR PARTIDA
===================================== */

function restartGame() {

    if (!game) return;

    showModal(
        "Reiniciar partida",
        "Se eliminarán los números y las notas introducidas.",
        [
            {
                text: "Cancelar",
                kind: "secondary"
            },
            {
                text: "Reiniciar",
                kind: "primary",
                action: () => {

                    saveHistory();

                    game.values = game.initial.slice();

                    game.notes = Array.from(
                        { length: 81 },
                        () => []
                    );

                    game.errors = false;

                    selected = -1;

                    renderBoard();

                    saveGame();

                    showMessage("Tablero reiniciado.");
                }
            }
        ]
    );
}


/* =====================================
   EVENTOS DE INTERFAZ
===================================== */

$("newGameBtn").onclick = openNewGame;

$("continueBtn").onclick = () => {

    if (!game) return;

    paused = false;

    $("pauseBtn").textContent = "Pausar";

    showScreen("gameScreen");

    startTimer();

    renderBoard();
};


$("statsBtn").onclick = () => {

    updateStats();

    showScreen("statsScreen");
};

$("statsBack").onclick = () => {
    showScreen("homeScreen");
};


$("settingsBtn").onclick = () => {

    applyTheme();

    showScreen("settingsScreen");
};

$("settingsBack").onclick = () => {

    showScreen(
        game ? "gameScreen" : "homeScreen"
    );
};


$("settingsDone").onclick = () => {

    settings.theme = $("themeSelect").value;

    settings.highlight =
        $("highlightToggle").checked;

    settings.same =
        $("sameToggle").checked;

    settings.mode =
        $("modeSelect").value;

    applyTheme();

    renderBoard();

    saveGame();

    showScreen(
        game ? "gameScreen" : "homeScreen"
    );
};


$("notesBtn").onclick = () => {

    notesMode = !notesMode;

    SudokuAudio.click();

    $("notesBtn").classList.toggle(
        "active",
        notesMode
    );

    showMessage(
        notesMode
            ? "Modo notas activado."
            : "Modo normal activado."
    );
};


$("eraseBtn").onclick = eraseCell;

$("undoBtn").onclick = undoMove;

$("hintBtn").onclick = giveHint;

$("checkBtn").onclick = checkErrors;

$("autoNotesBtn").onclick = automaticNotes;

$("restartBtn").onclick = restartGame;

$("pauseBtn").onclick = pauseGame;


$("homeBtn").onclick = () => {

    saveGame();

    showScreen("homeScreen");
};


$("numberPad").addEventListener("click", event => {

    const button = event.target.closest(
        "button[data-number]"
    );

    if (button) {
        setNumber(Number(button.dataset.number));
    }
});


$("levelSelect").onchange = () => {

    if (!game) return;

    const level = $("levelSelect").value;

    if (level !== game.level) {

        showModal(
            "Cambiar dificultad",
            "Se iniciará una partida nueva.",
            [
                {
                    text: "Cancelar",
                    kind: "secondary",
                    action: () => {
                        $("levelSelect").value = game.level;
                    }
                },
                {
                    text: "Continuar",
                    kind: "primary",
                    action: () => newGame(level)
                }
            ]
        );
    }
};


/* =====================================
   TECLADO FÍSICO
===================================== */

document.addEventListener("keydown", event => {

    if (
        !game ||
        paused ||
        $("gameScreen").classList.contains("hidden")
    ) return;

    if (event.key >= "1" && event.key <= "9") {
        setNumber(Number(event.key));
    }

    if (
        event.key === "Backspace" ||
        event.key === "Delete"
    ) {
        eraseCell();
    }

    if (selected >= 0 && event.key.startsWith("Arrow")) {

        if (event.key === "ArrowLeft") {
            selected = Math.max(0, selected - 1);
        }

        if (event.key === "ArrowRight") {
            selected = Math.min(80, selected + 1);
        }

        if (event.key === "ArrowUp") {
            selected = Math.max(0, selected - 9);
        }

        if (event.key === "ArrowDown") {
            selected = Math.min(80, selected + 9);
        }

        renderBoard();
    }
});


/* =====================================
   INICIALIZACIÓN
===================================== */

window.addEventListener("beforeunload", saveGame);

loadGame();

applyTheme();

if (game) {

    $("continueBtn").classList.remove("hidden");

    $("levelSelect").value = game.level;

    renderBoard();

} else {

    showScreen("homeScreen");
}


/* =====================================
   SERVICE WORKER
===================================== */

if (
    "serviceWorker" in navigator &&
    location.protocol !== "file:"
) {

    window.addEventListener("load", () => {

        navigator.serviceWorker
            .register("./service-worker.js")
            .catch(error => {
                console.warn("PWA no disponible:", error);
            });

    });
}


/* CONTROLES DE SONIDO */

const soundToggle = document.getElementById("soundToggle");
const soundVolume = document.getElementById("soundVolume");

if (soundToggle) {

    soundToggle.checked = SudokuAudio.enabled;

    soundToggle.addEventListener("change", () => {
        const enabled = soundToggle.checked;

        if (enabled && SudokuAudio.context) {
            SudokuAudio.enabled = false;
            SudokuAudio.toggle();
        } else {
            SudokuAudio.enabled = enabled;
            localStorage.setItem("sudokuSound", enabled);
        }
    });
}

if (soundVolume) {

    soundVolume.value = SudokuAudio.volume;

    soundVolume.addEventListener("input", () => {
        SudokuAudio.setVolume(soundVolume.value);
    });
}
