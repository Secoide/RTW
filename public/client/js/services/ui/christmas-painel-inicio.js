/* =========================================================
   🔊 CONTROLE DE ÁUDIO (AUTOPLAY SAFE)
========================================================= */
const SANTA_TEST_MODE = false; //modo TESTE


const BASE_CHANCE = SANTA_TEST_MODE ? 0.4 : 0.010;
const MAX_CHANCE = SANTA_TEST_MODE ? 1.0 : 0.1;
const CHECK_INTERVAL = SANTA_TEST_MODE ? 5000 : 300000; // 5s ou 5min
const ACTIVE_STEP_TIME = SANTA_TEST_MODE ? 5000 : 300000; // 5s ou 5min
const AUDIO_LEAD_TIME = 1000;
const HOP_TIME = 260;
const WALK_SPEED = 52;
const CORTE_INFERIOR_NOEL = 4; // Remove o traço horizontal desenhado junto aos pés.
const PONTOS_POUSO = "#hall-experiencia, .painel_tabelaFunc .tb_padraoGeral, .painel_semanal";

const ACTIVE_TIME_KEY = "santa-active-time";


let santaAudioUnlocked = false;
let santaAudio = null;
let santaActive = false;
let santaTimer = null;
let santaDelay = null;
let santaAnimation = null;

let santaChance = BASE_CHANCE;
let activeTime = Number(localStorage.getItem(ACTIVE_TIME_KEY)) || 0;
let lastActiveTick = Date.now();

window.aparecerPapaiNoel = () => {
    // 🛑 evita duplicar
    if (santaActive) {
        return "🎅 Papai Noel já está ativo!";
    }

    // 🔓 ignora regras de dia / mês / localStorage
    if (!spawnSanta()) return "Nenhum painel disponível para o Papai Noel.";

    // 🎧 áudio
    if (santaAudioUnlocked && santaAudio) {
        santaAudio.currentTime = 0;
        santaAudio.play().catch(() => {});
    }

    // ⏱️ DEBUG de tempo e chance (informativo)
    const steps = Math.floor(activeTime / ACTIVE_STEP_TIME);
    const chanceAtual = Math.min(
        BASE_CHANCE + steps * BASE_CHANCE,
        MAX_CHANCE
    );

    console.log(
        '\n🎅 oh oh oh!\n' +
        `⏱️ Tempo acumulado: ${formatTime(activeTime)}\n` +
        `🔥 Chance teórica: ${(chanceAtual * 100).toFixed(2)}%`
    );

    return (santaAlreadyAppearedToday() ? 'Sim' : 'Não');
};

window.resetarPapaiNoel = () => {
    const key = todayKey();

    localStorage.setItem(key, "false");

    stopSanta();

    // ⏱️ reset progressão
    activeTime = 0;
    santaChance = BASE_CHANCE;
    localStorage.removeItem(ACTIVE_TIME_KEY);

    return "🎄 Papai Noel resetado completamente!";
};

function formatTime(ms) {
    const totalSeconds = Math.floor(ms / 1000);
    const hours = Math.floor(totalSeconds / 3600);
    const minutes = Math.floor((totalSeconds % 3600) / 60);
    const seconds = totalSeconds % 60;

    return `${String(hours).padStart(2, '0')}:` +
        `${String(minutes).padStart(2, '0')}:` +
        `${String(seconds).padStart(2, '0')}`;
}

function stopSanta() {
    clearTimeout(santaDelay);
    santaDelay = null;
    if (santaAnimation) {
        cancelAnimationFrame(santaAnimation.frame);
        santaAnimation.layer.remove();
        santaAnimation = null;
    }
    if (santaAudio) {
        santaAudio.pause();
        santaAudio.currentTime = 0;
    }
    santaActive = false;
}

document.addEventListener("visibilitychange", () => {
    if (document.visibilityState !== "visible") stopSanta();
});


function unlockSantaAudio() {
    if (santaAudioUnlocked) return;

    santaAudio = new Audio("/sounds/merry_christmas.mp3");
    santaAudio.volume = 0.03;
    santaAudio.preload = "auto";

    santaAudioUnlocked = true;

    document.removeEventListener("click", unlockSantaAudio);
    document.removeEventListener("keydown", unlockSantaAudio);
    document.removeEventListener("touchstart", unlockSantaAudio);
}

// precisa ouvir MAIS eventos (mobile também)
document.addEventListener("click", unlockSantaAudio, { once: true });
document.addEventListener("keydown", unlockSantaAudio, { once: true });
document.addEventListener("touchstart", unlockSantaAudio, { once: true });


/* =========================================================
   🎅 Papai Noel caindo, pulando e andando
   - Direção baseada no canto mais próximo
   - Queda suave
   - Leve pulinho ao tocar a borda
========================================================= */
function todayKey() {
    const d = new Date();
    return `santa-${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
}

function santaAlreadyAppearedToday() {
    return localStorage.getItem(todayKey()) === "true";
}

function markSantaAsAppearedToday() {
    localStorage.setItem(todayKey(), "true");
}

setInterval(() => {
    const now = Date.now();

    if (document.visibilityState === "visible") {
        const delta = now - lastActiveTick;
        activeTime += delta;

        // 💾 salva no localStorage
        localStorage.setItem(ACTIVE_TIME_KEY, activeTime.toString());
    }

    lastActiveTick = now;
}, 1000);


export function initSantaDropWalkWrapper() {
    if (santaTimer !== null) return;

    santaTimer = setInterval(() => {
        if (new Date().getMonth() !== 11) return;
        if (document.visibilityState !== "visible") return;
        if (santaActive) return;
        if (santaAlreadyAppearedToday()) return;
        if (document.body.classList.contains("pref-sem-animacao") || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

        // 📈 chance progressiva baseada em tempo ativo real
        const steps = Math.floor(activeTime / ACTIVE_STEP_TIME);
        santaChance = Math.min(
            BASE_CHANCE + steps * BASE_CHANCE,
            MAX_CHANCE
        );

        if (Math.random() < santaChance) {
            santaActive = true;
            if (santaAudioUnlocked && santaAudio) {
                santaAudio.currentTime = 0;
                santaAudio.play().catch(() => { });
            }

            santaDelay = setTimeout(() => {
                santaDelay = null;
                if (!spawnSanta()) {
                    stopSanta();
                    return;
                }
                activeTime = 0;
                santaChance = BASE_CHANCE;
                markSantaAsAppearedToday();
            }, AUDIO_LEAD_TIME);
        }

    }, CHECK_INTERVAL);
}




function escolherPouso(conteudo, largura, altura, larguraNoel, alturaNoel) {
    for (const seletor of [PONTOS_POUSO, "table", "section, article"]) {
        for (const painel of conteudo.querySelectorAll(seletor)) {
            if (painel.closest("[hidden], dialog, [role='dialog']") || getComputedStyle(painel).visibility !== "visible") continue;
            const { top, left, right, height } = painel.getBoundingClientRect();
            const inicio = Math.max(0, left);
            const fim = Math.min(largura, right);
            if (height > 0 && top >= alturaNoel + 6 && top < altura - 12 && fim - inicio >= larguraNoel) {
                const elementoVisivel = document.elementFromPoint((inicio + fim) / 2, top + Math.min(8, height / 2));
                if (painel.contains(elementoVisivel)) return { painel, top, inicio, fim };
            }
        }
    }
    return { painel: null, top: altura * 0.72, inicio: 0, fim: largura };
}

function spawnSanta() {
    const conteudo = document.getElementById("conteudo");
    const pagina = conteudo?.firstElementChild;
    if (!pagina || document.visibilityState !== "visible") return false;

    const layer = document.createElement("div");
    layer.className = "santa-walk-wrapper";
    layer.setAttribute("aria-hidden", "true");

    const santa = document.createElement("img");
    santa.src = "/img/santa_walk.gif";
    santa.className = "santa-walk";
    santa.alt = "";
    santa.style.clipPath = `inset(0 0 ${CORTE_INFERIOR_NOEL}px 0)`;
    layer.append(santa);
    document.body.append(layer);

    const { width, height } = santa.getBoundingClientRect();
    const pouso = escolherPouso(conteudo, layer.clientWidth, layer.clientHeight, width, height);
    const faixa = pouso.fim - pouso.inicio - width;
    const margem = Math.min(120, faixa / 4);
    const inicioX = pouso.inicio + margem + Math.random() * (faixa - 2 * margem);
    const direcao = inicioX + width / 2 < layer.clientWidth / 2 ? -1 : 1;
    santa.classList.toggle("santa-walk-left", direcao < 0);

    const duracaoQueda = Math.min(1100, 500 + pouso.top * 0.7);
    const inicio = performance.now();
    const animacao = { layer, frame: null };
    santaAnimation = animacao;
    santaActive = true;

    function mover(agora) {
        if (!pagina.isConnected || (pouso.painel && !pouso.painel.isConnected)) {
            stopSanta();
            return;
        }
        const borda = pouso.painel ? pouso.painel.getBoundingClientRect().top : layer.clientHeight * 0.72;
        if (borda < height || borda >= layer.clientHeight) {
            stopSanta();
            return;
        }

        const tempo = agora - inicio;
        const queda = Math.min(1, tempo / duracaoQueda);
        const pulo = Math.min(1, Math.max(0, (tempo - duracaoQueda) / HOP_TIME));
        const caminhada = Math.max(0, tempo - duracaoQueda - HOP_TIME);
        const x = inicioX + direcao * WALK_SPEED * caminhada / 1000;
        const y = -height + (borda + CORTE_INFERIOR_NOEL) * queda ** 2 - 8 * Math.sin(Math.PI * pulo);

        if (x >= layer.clientWidth || x + width <= 0) {
            stopSanta();
            return;
        }
        santa.style.setProperty("--santa-x", `${x}px`);
        santa.style.setProperty("--santa-y", `${y}px`);
        animacao.frame = requestAnimationFrame(mover);
    }

    animacao.frame = requestAnimationFrame(mover);
    return true;
}
