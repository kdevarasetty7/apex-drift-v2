const canvas = document.getElementById('track');
const ctx = canvas.getContext('2d');
canvas.width = 960;
canvas.height = 600;

const speedEl = document.getElementById('speed-val');
const driftEl = document.getElementById('drift-val');
const lapCountEl = document.getElementById('lap-count');
const lapTimeEl = document.getElementById('lap-time');
const bestTimeEl = document.getElementById('best-time');
const nitroFillEl = document.getElementById('nitro-fill');

let cars = {};
let currentCar = {
  name: 'GT-R NISMO',
  color: '#00f3ff',
  maxSpeed: 8.5,
  accel: 0.24,
  turnSpeed: 0.055,
  driftGrip: 0.94,
  nitroPower: 1.45
};

const car = {
  x: 460,
  y: 510,
  vx: 0,
  vy: 0,
  angle: 0,
  width: 34,
  height: 18
};

let skidMarks = [];
let driftScore = 0;
let nitro = 100;
let isBoosting = false;
let keys = {};

// Lap Timer, Checkpoint & PB Ghost State
let lapNumber = 1;
let lapStartTime = null;
let passedHalfway = false;
let bestLap = parseFloat(localStorage.getItem('apex_v2_best_lap')) || null;
let bestGhostRecording = JSON.parse(localStorage.getItem('apex_v2_best_ghost') || 'null');
let currentRecording = [];
let ghostPlaybackIndex = 0;

if (bestLap) bestTimeEl.textContent = `${bestLap.toFixed(2)}s`;

// Web Audio Engine Synth
const audioCtx = new (window.AudioContext || window.webkitAudioContext)();
let engineOsc = null;
let engineGain = null;

function startAudio() {
  if (engineOsc) return;
  if (audioCtx.state === 'suspended') audioCtx.resume();
  engineOsc = audioCtx.createOscillator();
  engineGain = audioCtx.createGain();
  engineOsc.type = 'sawtooth';
  engineOsc.frequency.value = 55;
  engineGain.gain.value = 0.04;
  engineOsc.connect(engineGain);
  engineGain.connect(audioCtx.destination);
  engineOsc.start();
}

function playLapChime(isRecord) {
  if (audioCtx.state === 'suspended') audioCtx.resume();
  const osc = audioCtx.createOscillator();
  const gain = audioCtx.createGain();
  osc.type = 'triangle';
  osc.frequency.setValueAtTime(isRecord ? 880 : 587, audioCtx.currentTime);
  if (isRecord) osc.frequency.setValueAtTime(1174, audioCtx.currentTime + 0.12);
  gain.gain.setValueAtTime(0.15, audioCtx.currentTime);
  gain.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + 0.35);
  osc.connect(gain);
  gain.connect(audioCtx.destination);
  osc.start();
  osc.stop(audioCtx.currentTime + 0.35);
}

window.addEventListener('keydown', e => {
  keys[e.key.toLowerCase()] = true;
  keys[e.code] = true;
  startAudio();
  if (!lapStartTime) {
    lapStartTime = performance.now();
    currentRecording = [];
    ghostPlaybackIndex = 0;
  }
});

window.addEventListener('keyup', e => {
  keys[e.key.toLowerCase()] = false;
  keys[e.code] = false;
});

async function loadCars() {
  try {
    const res = await fetch('./data/cars.json');
    cars = await res.json();
    selectCar('jdm');
  } catch {
    console.log('Loaded fallback car specs');
  }
}

function selectCar(key) {
  if (!cars[key]) return;
  currentCar = cars[key];
  document.querySelectorAll('.car-btn').forEach(b => b.classList.remove('active'));
  const btn = document.getElementById(`btn-${key}`);
  if (btn) btn.classList.add('active');
}

function updateLapAndGhost() {
  if (!lapStartTime) return;

  const now = performance.now();
  const currentSec = (now - lapStartTime) / 1000;
  lapTimeEl.textContent = `${currentSec.toFixed(2)}s`;

  currentRecording.push({
    x: Math.round(car.x * 10) / 10,
    y: Math.round(car.y * 10) / 10,
    angle: Math.round(car.angle * 1000) / 1000
  });

  if (bestGhostRecording && ghostPlaybackIndex < bestGhostRecording.length - 1) {
    ghostPlaybackIndex++;
  }

  if (car.y < 160 && car.x > 430 && car.x < 530) {
    passedHalfway = true;
  }

  if (passedHalfway && car.y > 440 && Math.abs(car.x - 480) < 22) {
    const isNewBest = !bestLap || currentSec < bestLap;
    if (isNewBest) {
      bestLap = currentSec;
      bestGhostRecording = [...currentRecording];
      localStorage.setItem('apex_v2_best_lap', bestLap.toFixed(2));
      try {
        localStorage.setItem('apex_v2_best_ghost', JSON.stringify(bestGhostRecording));
      } catch (e) {
        console.log('Ghost kept in memory');
      }
      bestTimeEl.textContent = `${bestLap.toFixed(2)}s`;
    }

    playLapChime(isNewBest);
    lapNumber++;
    lapCountEl.textContent = lapNumber;
    lapStartTime = now;
    passedHalfway = false;
    currentRecording = [];
    ghostPlaybackIndex = 0;
  }
}

function updatePhysics() {
  const forward = keys['w'] || keys['ArrowUp'];
  const reverse = keys['s'] || keys['ArrowDown'];
  const left = keys['a'] || keys['ArrowLeft'];
  const right = keys['d'] || keys['ArrowRight'];
  const handbrake = keys['Space'];
  const shiftPressed = keys['ShiftLeft'] || keys['ShiftRight'] || keys['shift'];

  // Nitro Boost Logic
  if (shiftPressed && forward && nitro > 1) {
    isBoosting = true;
    nitro = Math.max(0, nitro - 0.75);
  } else {
    isBoosting = false;
    nitro = Math.min(100, nitro + 0.22);
  }
  nitroFillEl.style.width = `${nitro}%`;

  const boostMult = isBoosting ? currentCar.nitroPower : 1.0;

  if (forward) {
    car.vx += Math.cos(car.angle) * currentCar.accel * boostMult;
    car.vy += Math.sin(car.angle) * currentCar.accel * boostMult;
  }
  if (reverse) {
    car.vx -= Math.cos(car.angle) * (currentCar.accel * 0.6);
    car.vy -= Math.sin(car.angle) * (currentCar.accel * 0.6);
  }

  const speed = Math.hypot(car.vx, car.vy);

  if (speed > 0.3) {
    const turnMult = handbrake ? 1.35 : 1.0;
    if (left) car.angle -= currentCar.turnSpeed * turnMult;
    if (right) car.angle += currentCar.turnSpeed * turnMult;
  }

  const headingX = Math.cos(car.angle);
  const headingY = Math.sin(car.angle);
  const forwardSpeed = car.vx * headingX + car.vy * headingY;
  const lateralX = car.vx - forwardSpeed * headingX;
  const lateralY = car.vy - forwardSpeed * headingY;

  const grip = handbrake ? 0.97 : currentCar.driftGrip;
  car.vx = forwardSpeed * headingX + lateralX * grip;
  car.vy = forwardSpeed * headingY + lateralY * grip;

  car.vx *= 0.985;
  car.vy *= 0.985;

  const activeMaxSpeed = currentCar.maxSpeed * (isBoosting ? 1.32 : 1.0);
  if (speed > activeMaxSpeed) {
    car.vx = (car.vx / speed) * activeMaxSpeed;
    car.vy = (car.vy / speed) * activeMaxSpeed;
  }

  car.x += car.vx;
  car.y += car.vy;

  if (car.x < 45) { car.x = 45; car.vx *= -0.4; }
  if (car.x > canvas.width - 45) { car.x = canvas.width - 45; car.vx *= -0.4; }
  if (car.y < 45) { car.y = 45; car.vy *= -0.4; }
  if (car.y > canvas.height - 45) { car.y = canvas.height - 45; car.vy *= -0.4; }

  const slideAmount = Math.hypot(lateralX, lateralY);
  if (slideAmount > 1.6 && speed > 2.5) {
    driftScore += Math.floor(slideAmount * 2);
    skidMarks.push({ x: car.x, y: car.y, alpha: 0.45 });
    if (skidMarks.length > 450) skidMarks.shift();
  }

  speedEl.textContent = Math.round(speed * 24);
  driftEl.textContent = driftScore;
  if (engineOsc) {
    const pitchBoost = isBoosting ? 35 : 0;
    engineOsc.frequency.setTargetAtTime(55 + speed * 18 + pitchBoost, audioCtx.currentTime, 0.05);
  }
}

function drawTrack() {
  ctx.fillStyle = '#181a20';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  ctx.strokeStyle = '#334155';
  ctx.lineWidth = 6;
  ctx.strokeRect(40, 40, canvas.width - 80, canvas.height - 80);

  ctx.strokeStyle = '#ef4444';
  ctx.setLineDash([14, 10]);
  ctx.strokeRect(180, 160, canvas.width - 360, canvas.height - 320);
  ctx.setLineDash([]);

  ctx.strokeStyle = passedHalfway ? 'rgba(0, 255, 136, 0.35)' : 'rgba(0, 243, 255, 0.25)';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(480, 43);
  ctx.lineTo(480, 157);
  ctx.stroke();

  const sq = 10;
  for (let y = 443; y < 557; y += sq) {
    for (let col = 0; col < 2; col++) {
      ctx.fillStyle = ((Math.floor(y / sq) + col) % 2 === 0) ? '#ffffff' : '#0f172a';
      ctx.fillRect(470 + col * sq, y, sq, sq);
    }
  }

  skidMarks.forEach(s => {
    ctx.fillStyle = `rgba(0, 0, 0, ${s.alpha})`;
    ctx.fillRect(s.x - 3, s.y - 3, 6, 6);
  });
}

function drawCarModel(x, y, angle, color, isGhost = false, boosting = false) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);

  if (isGhost) {
    ctx.globalAlpha = 0.32;
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 1.5;
  } else {
    ctx.shadowColor = boosting ? '#38bdf8' : color;
    ctx.shadowBlur = boosting ? 24 : 16;
  }

  // Nitro Exhaust Flames
  if (!isGhost && boosting) {
    const flameLen = 12 + Math.random() * 14;
    ctx.fillStyle = '#00f3ff';
    ctx.beginPath();
    ctx.moveTo(-car.width / 2, -6);
    ctx.lineTo(-car.width / 2 - flameLen, -4);
    ctx.lineTo(-car.width / 2, -2);
    ctx.moveTo(-car.width / 2, 2);
    ctx.lineTo(-car.width / 2 - flameLen, 4);
    ctx.lineTo(-car.width / 2, 6);
    ctx.fill();
  }

  ctx.fillStyle = isGhost ? '#94a3b8' : color;
  ctx.fillRect(-car.width / 2, -car.height / 2, car.width, car.height);
  if (isGhost) ctx.strokeRect(-car.width / 2, -car.height / 2, car.width, car.height);

  ctx.shadowBlur = 0;
  ctx.fillStyle = '#0f172a';
  ctx.fillRect(-4, -car.height / 2 + 2, 12, car.height - 4);

  ctx.fillStyle = isGhost ? '#38bdf8' : '#ffffff';
  ctx.fillRect(car.width / 2 - 3, -car.height / 2 + 2, 3, 4);
  ctx.fillRect(car.width / 2 - 3, car.height / 2 - 6, 3, 4);

  if (isGhost) {
    ctx.rotate(-angle);
    ctx.globalAlpha = 0.7;
    ctx.fillStyle = '#facc15';
    ctx.font = 'bold 10px monospace';
    ctx.textAlign = 'center';
    ctx.fillText('PB GHOST', 0, -16);
  }

  ctx.restore();
}

function loop() {
  updatePhysics();
  updateLapAndGhost();
  drawTrack();

  if (bestGhostRecording && bestGhostRecording.length > 0 && lapStartTime) {
    const frame = bestGhostRecording[Math.min(ghostPlaybackIndex, bestGhostRecording.length - 1)];
    if (frame) {
      drawCarModel(frame.x, frame.y, frame.angle, '#ffffff', true, false);
    }
  }
drawCarModel(car.x, car.y, car.angle, currentCar.color, false, isBoosting);
requestAnimationFrame(loop);
}
document.getElementById('clear-skids').addEventListener('click', () => {
skidMarks = [];
driftScore = 0;
nitro = 100;
lapNumber = 1;
lapCountEl.textContent = '1';
lapStartTime = null;
lapTimeEl.textContent = '0.00s';
passedHalfway = false;
currentRecording = [];
ghostPlaybackIndex = 0;
car.x = 460;
car.y = 510;
car.vx = 0;
car.vy = 0;
car.angle = 0;
});
document.getElementById('reset-pb').addEventListener('click', () => {
bestLap = null;
bestGhostRecording = null;
localStorage.removeItem('apex_v2_best_lap');
localStorage.removeItem('apex_v2_best_ghost');
bestTimeEl.textContent = '--.--s';
});
loadCars();
loop();
