/* =====================================================
   MEMORY TILES – Game Logic
   =====================================================
   HOW IT WORKS:
   1. A sequence of tile indices is generated (grows by 1 each level).
   2. The game "plays back" the sequence by flashing tiles.
   3. The player must tap the tiles in the exact same order.
   4. Correct → level up, score increases.
   5. Wrong → game over.
   ===================================================== */

// ─── DOM REFS ──────────────────────────────────────────────────────────────
const canvas = document.getElementById('bg-canvas');
const ctx = canvas.getContext('2d');

const startScreen = document.getElementById('start-screen');
const gameoverSc = document.getElementById('gameover-screen');
const gameWrapper = document.getElementById('game-wrapper');

const startBtn = document.getElementById('start-btn');
const retryBtn = document.getElementById('retry-btn');
const menuBtn = document.getElementById('menu-btn');
const quitBtn = document.getElementById('quit-btn');

const levelDisplay = document.getElementById('level-display');
const scoreDisplay = document.getElementById('score-display');
const bestDisplay = document.getElementById('best-display');

const statusPill = document.getElementById('status-pill');
const statusText = document.getElementById('status-text');
const gridEl = document.getElementById('grid');
const progressBar = document.getElementById('progress-bar');

const resultIcon = document.getElementById('result-icon');
const resultTitle = document.getElementById('result-title');
const resultDesc = document.getElementById('result-desc');
const finalScore = document.getElementById('final-score');
const finalLevels = document.getElementById('final-levels');
const finalBest = document.getElementById('final-best');
const timeoutRow = document.getElementById('timeout-row');

const timeDisplay = document.getElementById('time-display');
const timerRingWrap = document.getElementById('timer-ring-wrap');
const ringFill = document.getElementById('ring-fill');
const timerNumber = document.getElementById('timer-number');

const diffBtns = document.querySelectorAll('.diff-btn');
const speedBtns = document.querySelectorAll('.speed-btn');

// ─── STATE ─────────────────────────────────────────────────────────────────
let gridSize = 3;       // 3, 4, or 5
let tapTimeLimit = 0;       // seconds per tap (0 = no limit)
let level = 1;
let score = 0;
let bestScore = parseInt(localStorage.getItem('memoryBest') || '0');
let sequence = [];
let playerPos = 0;
let phase = 'idle';  // idle | showing | input | correct | wrong
let tiles = [];
let showTimeout = null;

// Per-tap countdown state
let tapTimerRaf = null;
let tapDeadline = 0;

// SVG ring constants
const RING_R = 26;
const RING_CIRCUM = 2 * Math.PI * RING_R; // ~163.4

// Speed config (ms per flash at each level)
const getFlashDuration = () => Math.max(300, 700 - level * 20);
const getFlashGap = () => Math.max(100, 300 - level * 8);
const getPreDelay = () => 900;

// ─── DIFFICULTY ─────────────────────────────────────────────────────────────
diffBtns.forEach(btn => {
    btn.addEventListener('click', () => {
        diffBtns.forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        gridSize = parseInt(btn.dataset.grid);
    });
});

// ─── SPEED / TIME LIMIT ──────────────────────────────────────────────────────
speedBtns.forEach(btn => {
    btn.addEventListener('click', () => {
        speedBtns.forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        tapTimeLimit = parseFloat(btn.dataset.time);
    });
});

// ─── BUTTON EVENTS ──────────────────────────────────────────────────────────
startBtn.addEventListener('click', startGame);
retryBtn.addEventListener('click', startGame);
menuBtn.addEventListener('click', showMenu);
quitBtn.addEventListener('click', showMenu);

// ─── SCREENS ────────────────────────────────────────────────────────────────
function showMenu() {
    stopTapTimer();
    startScreen.classList.remove('hidden');
    gameoverSc.classList.add('hidden');
    gameWrapper.classList.add('hidden');
    phase = 'idle';
}

function showGame() {
    startScreen.classList.add('hidden');
    gameoverSc.classList.add('hidden');
    gameWrapper.classList.remove('hidden');
}

function showGameOver(reason = 'wrong') {
    stopTapTimer();
    gameoverSc.classList.remove('hidden');
    gameWrapper.classList.add('hidden');

    const levelsCleared = level - 1;
    const isTimeout = reason === 'timeout';
    resultIcon.textContent = levelsCleared >= 5 ? '🏆' : (isTimeout ? '⏰' : '💥');
    resultTitle.textContent = levelsCleared >= 5 ? 'Impressive!' : (isTimeout ? 'Too Slow!' : 'Wrong!');
    resultDesc.textContent = `You cleared ${levelsCleared} level${levelsCleared === 1 ? '' : 's'}`;
    finalScore.textContent = score;
    finalLevels.textContent = levelsCleared;
    finalBest.textContent = bestScore;
    timeoutRow.style.display = isTimeout ? 'flex' : 'none';
}

// ─── GAME FLOW ───────────────────────────────────────────────────────────────
function startGame() {
    level = 1;
    score = 0;
    sequence = [];
    playerPos = 0;
    updateHUD();
    buildGrid();
    showGame();

    // small delay before first round
    setStatus('Get Ready…', '');
    setTimeout(nextRound, 800);
}

function nextRound() {
    playerPos = 0;

    // Extend sequence by one random tile
    sequence.push(Math.floor(Math.random() * tiles.length));

    updateHUD();
    updateProgress(0);
    setStatus(`Level ${level} — Watch!`, 'watching');

    // Disable tile interaction during playback
    disableTiles();

    // Play sequence after brief pause
    setTimeout(() => playSequence(0), getPreDelay());
}

function playSequence(idx) {
    if (idx >= sequence.length) {
        // Finished showing — player's turn
        setTimeout(() => {
            const label = tapTimeLimit > 0
                ? `Your turn! ${tapTimeLimit}s per tap`
                : 'Your turn! Repeat the sequence';
            setStatus(label, 'your-turn');
            enableTiles();
            startTapTimer();
        }, getFlashGap() + 100);
        return;
    }

    const tileEl = tiles[sequence[idx]];
    flashTile(tileEl, getFlashDuration(), () => {
        setTimeout(() => playSequence(idx + 1), getFlashGap());
    });
}

function onTileTap(index) {
    if (phase !== 'input') return;

    const tileEl = tiles[index];
    const expected = sequence[playerPos];

    if (index === expected) {
        // ✅ Correct tap — reset the tap timer for next tile
        stopTapTimer();
        tapEffect(tileEl, true);
        playerPos++;
        updateProgress(playerPos / sequence.length * 100);

        if (playerPos === sequence.length) {
            // Completed sequence!
            disableTiles();
            score += level * 10;
            if (score > bestScore) {
                bestScore = score;
                localStorage.setItem('memoryBest', bestScore);
            }
            updateHUD(true);
            setStatus('✓ Correct!', 'correct');
            level++;
            setTimeout(nextRound, 1100);
        } else {
            // More tiles to tap — restart timer for next tap
            startTapTimer();
        }
    } else {
        // ❌ Wrong tap
        stopTapTimer();
        tapEffect(tileEl, false);
        disableTiles();
        phase = 'wrong';
        setStatus('✗ Wrong!', 'wrong');

        // Flash the correct tile briefly
        setTimeout(() => {
            if (tiles[expected]) flashTile(tiles[expected], 600, () => { });
        }, 300);

        setTimeout(() => showGameOver('wrong'), 1600);
    }
}

// ─── TILE INTERACTIONS ───────────────────────────────────────────────────────
function flashTile(tileEl, duration, cb) {
    tileEl.classList.add('flash', 'disabled');
    setTimeout(() => {
        tileEl.classList.remove('flash');
        cb && cb();
    }, duration);
}

function tapEffect(tileEl, correct) {
    const cls = correct ? 'tap-correct' : 'tap-wrong';
    tileEl.classList.add(cls);
    setTimeout(() => tileEl.classList.remove(cls), 350);
}

function disableTiles() {
    phase = 'showing';
    tiles.forEach(t => t.classList.add('disabled'));
}

function enableTiles() {
    phase = 'input';
    tiles.forEach(t => t.classList.remove('disabled'));
}

// ─── TAP TIMER ───────────────────────────────────────────────────────────────
function startTapTimer() {
    if (tapTimeLimit <= 0) {
        // No limit — hide ring, show dash in HUD
        timerRingWrap.classList.add('hidden');
        timeDisplay.textContent = '∞';
        return;
    }

    timerRingWrap.classList.remove('hidden');
    tapDeadline = performance.now() + tapTimeLimit * 1000;

    function tick(now) {
        if (phase !== 'input') return;
        const remaining = Math.max(0, tapDeadline - now);
        const fraction = remaining / (tapTimeLimit * 1000);  // 1→0

        // Animate SVG ring (stroke-dashoffset: full = hidden, 0 = full circle)
        const dash = RING_CIRCUM * (1 - fraction);
        ringFill.style.strokeDashoffset = dash;

        // Number display
        timerNumber.textContent = Math.ceil(remaining / 1000);
        timeDisplay.textContent = (remaining / 1000).toFixed(1) + 's';

        // Color shift: green → yellow → red
        const hue = Math.round(fraction * 120);  // 120=green, 0=red
        ringFill.style.stroke = `hsl(${hue}, 90%, 55%)`;
        timerNumber.style.color = `hsl(${hue}, 90%, 60%)`;

        // Urgent pulse when under 30%
        timerRingWrap.classList.toggle('urgent', fraction < 0.3);

        if (remaining <= 0) {
            // ⏰ Timed out!
            disableTiles();
            phase = 'wrong';
            setStatus('⏰ Time\'s up!', 'wrong');
            setTimeout(() => showGameOver('timeout'), 1200);
            return;
        }

        tapTimerRaf = requestAnimationFrame(tick);
    }

    tapTimerRaf = requestAnimationFrame(tick);
}

function stopTapTimer() {
    if (tapTimerRaf) {
        cancelAnimationFrame(tapTimerRaf);
        tapTimerRaf = null;
    }
    timerRingWrap.classList.add('hidden');
    if (tapTimeLimit <= 0) timeDisplay.textContent = '∞';
}

// ─── GRID BUILDER ────────────────────────────────────────────────────────────
function buildGrid() {
    gridEl.style.gridTemplateColumns = `repeat(${gridSize}, 1fr)`;
    gridEl.innerHTML = '';
    tiles = [];

    const count = gridSize * gridSize;
    for (let i = 0; i < count; i++) {
        const tile = document.createElement('div');
        tile.className = 'tile disabled';
        tile.dataset.index = i;
        tile.addEventListener('click', () => onTileTap(i));
        // Touch support
        tile.addEventListener('touchstart', (e) => {
            e.preventDefault();
            onTileTap(i);
        }, { passive: false });
        gridEl.appendChild(tile);
        tiles.push(tile);
    }
}

// ─── HUD ──────────────────────────────────────────────────────────────────────
function updateHUD(pop = false) {
    levelDisplay.textContent = level;
    scoreDisplay.textContent = score;
    bestDisplay.textContent = bestScore;
    timeDisplay.textContent = tapTimeLimit > 0 ? tapTimeLimit + 's' : '∞';

    if (pop) {
        scoreDisplay.classList.add('pop');
        setTimeout(() => scoreDisplay.classList.remove('pop'), 600);
    }
}

function setStatus(text, type = '') {
    statusText.textContent = text;
    statusPill.className = 'status-pill';
    if (type) statusPill.classList.add(type);
}

function updateProgress(pct) {
    progressBar.style.width = pct + '%';
}

// ─── ANIMATED PARTICLED BACKGROUND ───────────────────────────────────────────
const PARTICLE_COUNT = 55;
const particles = [];

function resizeCanvas() {
    canvas.width = window.innerWidth;
    canvas.height = window.innerHeight;
}
resizeCanvas();
window.addEventListener('resize', resizeCanvas);

class Particle {
    constructor() { this.reset(true); }
    reset(init = false) {
        this.x = Math.random() * canvas.width;
        this.y = init ? Math.random() * canvas.height : canvas.height + 10;
        this.vy = -(0.2 + Math.random() * 0.5);
        this.vx = (Math.random() - 0.5) * 0.3;
        this.r = 1 + Math.random() * 2.5;
        this.a = 0.1 + Math.random() * 0.4;
        this.da = 0.001 + Math.random() * 0.002;
        this.hue = Math.random() < 0.5 ? 270 : 250; // purple tones
    }
    update() {
        this.x += this.vx;
        this.y += this.vy;
        this.a -= this.da;
        if (this.a <= 0 || this.y < -10) this.reset();
    }
    draw() {
        ctx.save();
        ctx.globalAlpha = Math.max(0, this.a);
        ctx.fillStyle = `hsl(${this.hue}, 80%, 65%)`;
        ctx.shadowBlur = 12;
        ctx.shadowColor = `hsl(${this.hue}, 100%, 70%)`;
        ctx.beginPath();
        ctx.arc(this.x, this.y, this.r, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
    }
}

for (let i = 0; i < PARTICLE_COUNT; i++) particles.push(new Particle());

function animateBg() {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    particles.forEach(p => { p.update(); p.draw(); });
    requestAnimationFrame(animateBg);
}
animateBg();

// ─── INIT ────────────────────────────────────────────────────────────────────
bestDisplay.textContent = bestScore;
timeDisplay.textContent = '∞';
ringFill.style.strokeDasharray = RING_CIRCUM;
ringFill.style.strokeDashoffset = RING_CIRCUM;
