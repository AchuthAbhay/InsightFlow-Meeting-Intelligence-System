// Homepage: the example window, and the motion that CSS can't do alone

const motion = document.documentElement.classList.contains('motion');
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** Run a callback whenever an element enters or leaves the screen. */
function watch(element, callback, threshold = 0) {
    new IntersectionObserver((entries) => callback(entries.at(-1).isIntersecting), { threshold }).observe(element);
}

document.querySelectorAll('.stage').forEach((stage) => {
    watch(stage, (visible) => visible && stage.classList.add('seen'), 0.35);
});

// ---------- Example window ----------
const demo = document.getElementById('demo');
const demoButtons = [...demo.querySelectorAll('[data-view]')];
let demoChosen = false;
let demoVisible = false;

function showView(button) {
    demoButtons.forEach((other) => {
        other.setAttribute('aria-pressed', other === button);
        document.getElementById(`view-${other.dataset.view}`).classList.toggle('active', other === button);
    });
}

demoButtons.forEach((button) => button.addEventListener('click', () => {
    demoChosen = true;
    showView(button);
}));
watch(demo, (visible) => { demoVisible = visible; }, 0.3);

/** Go through the four views once, waiting while the visitor points at the window. */
async function playDemo() {
    for (const button of [...demoButtons.slice(1), demoButtons[0]]) {
        await wait(5200);
        while (!demoVisible || demo.matches(':hover, :focus-within')) await wait(400);
        if (demoChosen) return;
        showView(button);
    }
}

// ---------- Sound wave behind the window ----------
function startSound() {
    const canvas = document.getElementById('sound');
    const brush = canvas.getContext('2d');
    const gap = 11;
    const pointer = { x: 0, power: 0, target: 0 };
    let voice = 1; // loud while the headline is "spoken", then calm
    let bars = 0;
    let running = false;
    let visible = true;

    function resize() {
        const scale = Math.min(devicePixelRatio, 2);
        canvas.width = canvas.clientWidth * scale;
        canvas.height = canvas.clientHeight * scale;
        brush.setTransform(scale, 0, 0, scale, 0, 0);
        bars = Math.ceil(canvas.clientWidth / gap);
        draw(performance.now());
    }

    function draw(time) {
        const height = canvas.clientHeight;
        const seconds = time / 1000;
        brush.clearRect(0, 0, canvas.clientWidth, height);
        for (let i = 0; i < bars; i++) {
            const x = i * gap + gap / 2;
            const speech = Math.abs(Math.sin(i * 0.37 + seconds * 3.1) * Math.sin(i * 0.113 - seconds * 1.7) + 0.35 * Math.sin(i * 1.7 + seconds * 5));
            const near = Math.exp(-(((x - pointer.x) / 110) ** 2)) * pointer.power;
            const size = 5 + speech * (150 * voice + 130 * near) + 26 * near;
            const glow = Math.min(1, near + voice * speech * 0.8);
            brush.fillStyle = `rgba(${150 + 105 * glow}, ${146 - 21 * glow}, ${143 - 80 * glow}, ${0.22 + 0.6 * glow})`;
            brush.beginPath();
            brush.roundRect(x - 2, (height - size) / 2, 4, size, 2);
            brush.fill();
        }
    }

    function frame(time) {
        voice = time < silentAt ? 1 : voice * 0.965;
        pointer.power += (pointer.target - pointer.power) * 0.07;
        draw(time);
        // Stop working once everything is calm
        running = visible && (voice > 0.004 || pointer.target > 0 || pointer.power > 0.004);
        if (running) requestAnimationFrame(frame);
    }

    function wake() {
        if (running || !visible) return;
        running = true;
        requestAnimationFrame(frame);
    }

    const silentAt = performance.now() + 2100;
    const hero = document.querySelector('.hero');
    hero.addEventListener('pointermove', (event) => {
        if (event.pointerType !== 'mouse') return;
        const box = canvas.getBoundingClientRect();
        pointer.x = event.clientX - box.left;
        pointer.target = Math.max(0, 1 - Math.abs(event.clientY - (box.top + box.height / 2)) / 330);
        hero.style.setProperty('--x', event.clientX / innerWidth * 2 - 1);
        hero.style.setProperty('--y', event.clientY / innerHeight * 2 - 1);
        wake();
    });
    hero.addEventListener('pointerleave', () => { pointer.target = 0; });
    watch(canvas, (now) => { visible = now; wake(); });
    addEventListener('resize', resize);
    resize();
    wake();
}

// ---------- Recorder that plays while you scroll past it ----------
function startRecorder() {
    const band = document.getElementById('recorder');
    const bars = [...band.querySelectorAll('.wave i')];
    const clock = document.getElementById('recorderTime');
    const length = 158;
    let waiting = false;

    function update() {
        waiting = false;
        const box = band.querySelector('.recorder').getBoundingClientRect();
        const position = Math.min(1, Math.max(0, (innerHeight * 0.92 - box.top) / (innerHeight * 0.8)));
        const current = Math.round(position * bars.length);
        bars.forEach((bar, i) => {
            bar.classList.toggle('played', i < current);
            bar.classList.toggle('now', current < bars.length && Math.abs(i - current + 1) < 2);
        });
        const seconds = Math.round(position * length);
        clock.textContent = `${String(Math.floor(seconds / 60)).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}`;
    }

    addEventListener('scroll', () => {
        if (waiting) return;
        waiting = true;
        requestAnimationFrame(update);
    }, { passive: true });
    update();
}

if (motion) {
    startSound();
    startRecorder();
    playDemo();
}
