// --- 設定 ---
const stepCount = 16;
const trackCount = 5; // Hi-Hat, Snare, Kick, Bass, Synth
let isPlaying = false;
let currentStep = 0;
let tempo = 120;
let nextNoteTime = 0.0;
let timerID = null;
const lookahead = 25.0;
const scheduleAheadTime = 0.1;

// ステート
let gridState = Array(trackCount).fill(null).map(() => Array(stepCount).fill(false));
let currentKit = 'standard'; // 音色キット設定

// Web Audio API
const AudioContext = window.AudioContext || window.webkitAudioContext;
const audioCtx = new AudioContext();

// マスターボリュームノード作成
const masterGain = audioCtx.createGain();
masterGain.gain.value = 0.5; // 初期値
masterGain.connect(audioCtx.destination);

// --- DOM要素 ---
const gridEl = document.getElementById('grid');
const playBtn = document.getElementById('play-btn');
const stopBtn = document.getElementById('stop-btn');
const tempoInput = document.getElementById('tempo-input');
const volInput = document.getElementById('master-volume');
const kitSelect = document.getElementById('kit-select');
const clearBtn = document.getElementById('clear-btn');

// --- 初期化 ---
function init() {
  createGrid();

  // イベントリスナー
  playBtn.addEventListener('click', togglePlay);
  stopBtn.addEventListener('click', stopSequence);
  clearBtn.addEventListener('click', clearGrid);
  
  tempoInput.addEventListener('change', (e) => {
    let val = parseInt(e.target.value);
    if(val < 30) val = 30;
    if(val > 300) val = 300;
    tempo = val;
  });

  // マスターボリューム変更
  volInput.addEventListener('input', (e) => {
    masterGain.gain.value = parseFloat(e.target.value);
  });

  // 音色キット変更
  kitSelect.addEventListener('change', (e) => {
    currentKit = e.target.value;
  });
}

// グリッド生成
function createGrid() {
  gridEl.innerHTML = '';
  for (let track = 0; track < trackCount; track++) {
    for (let step = 0; step < stepCount; step++) {
      const cell = document.createElement('div');
      cell.classList.add('cell');
      cell.dataset.track = track;
      cell.dataset.step = step;

      cell.addEventListener('click', () => {
        gridState[track][step] = !gridState[track][step];
        cell.classList.toggle('active');
        // クリック時に試聴
        if (gridState[track][step] && !isPlaying) {
          playSound(track, audioCtx.currentTime);
        }
      });
      gridEl.appendChild(cell);
    }
  }
}

// 再生/一時停止
function togglePlay() {
  if (audioCtx.state === 'suspended') audioCtx.resume();

  if (isPlaying) {
    isPlaying = false;
    playBtn.textContent = '▶ Play';
    playBtn.classList.remove('playing');
    window.clearTimeout(timerID);
  } else {
    isPlaying = true;
    playBtn.textContent = '⏸ Pause';
    playBtn.classList.add('playing');
    nextNoteTime = audioCtx.currentTime;
    scheduler();
  }
}

// ストップ（完全停止＆リセット）
function stopSequence() {
  isPlaying = false;
  window.clearTimeout(timerID);
  playBtn.textContent = '▶ Play';
  playBtn.classList.remove('playing');
  currentStep = 0;
  // ビジュアルリセット
  document.querySelectorAll('.cell.playing').forEach(c => c.classList.remove('playing'));
}

// スケジューリング
function scheduler() {
  while (nextNoteTime < audioCtx.currentTime + scheduleAheadTime) {
    scheduleNote(currentStep, nextNoteTime);
    nextNote();
  }
  if (isPlaying) {
    timerID = window.setTimeout(scheduler, lookahead);
  }
}

function nextNote() {
  const secondsPerBeat = 60.0 / tempo;
  const secondsPer16th = secondsPerBeat / 4;
  nextNoteTime += secondsPer16th;
  
  currentStep++;
  if (currentStep === stepCount) currentStep = 0;
}

function scheduleNote(stepNumber, time) {
  requestAnimationFrame(() => drawPlayhead(stepNumber));
  
  for (let track = 0; track < trackCount; track++) {
    if (gridState[track][stepNumber]) {
      playSound(track, time);
    }
  }
}

function drawPlayhead(stepNumber) {
  const cells = document.querySelectorAll('.cell');
  // 前のハイライトを消す
  document.querySelectorAll('.cell.playing').forEach(c => c.classList.remove('playing'));
  
  // 現在の列をハイライト
  for (let track = 0; track < trackCount; track++) {
    const index = (track * stepCount) + stepNumber;
    if (cells[index]) cells[index].classList.add('playing');
  }
}

// --- サウンドエンジン (Kit対応) ---
function playSound(track, time) {
  const osc = audioCtx.createOscillator();
  const gainNode = audioCtx.createGain();
  
  // マスタボリュームへ接続
  osc.connect(gainNode);
  gainNode.connect(masterGain);

  // キットごとのパラメータ設定
  const kit = kits[currentKit] || kits['standard'];
  const soundParams = kit[track];

  osc.type = soundParams.type;
  
  // 周波数設定
  if (soundParams.freqMove) {
    // ピッチベンドがある場合 (Kickなど)
    osc.frequency.setValueAtTime(soundParams.freqStart, time);
    osc.frequency.exponentialRampToValueAtTime(soundParams.freqEnd, time + soundParams.freqDur);
  } else if (soundParams.randomPitch) {
    // ランダムピッチ (Synthなど)
    const freqs = [261.63, 311.13, 392.00, 466.16, 523.25]; // Cm Pentatonic scale
    const rnd = freqs[Math.floor(Math.random() * freqs.length)];
    osc.frequency.setValueAtTime(rnd, time);
  } else {
    // 固定ピッチ
    osc.frequency.setValueAtTime(soundParams.freq, time);
  }

  // エンベロープ (音量変化)
  gainNode.gain.setValueAtTime(soundParams.vol, time);
  gainNode.gain.exponentialRampToValueAtTime(0.001, time + soundParams.decay);

  osc.start(time);
  osc.stop(time + soundParams.decay);
}

// サウンド定義データ
const kits = {
  // --- Standard Kit ---
  'standard': [
    { type: 'triangle', freq: 6000, vol: 0.1, decay: 0.05 }, // Hi-Hat
    { type: 'square', freq: 250, vol: 0.2, decay: 0.1 },     // Snare
    { type: 'sine', freqMove: true, freqStart: 150, freqEnd: 0.01, freqDur: 0.5, vol: 0.8, decay: 0.5 }, // Kick
    { type: 'sawtooth', freq: 65.41, vol: 0.4, decay: 0.3 }, // Bass (C2)
    { type: 'sine', randomPitch: true, vol: 0.3, decay: 0.3 } // Synth
  ],
  // --- 8-Bit Kit ---
  '8bit': [
    { type: 'square', freq: 1200, vol: 0.1, decay: 0.05 },   // Hi-Hat (Noiseっぽい矩形波)
    { type: 'sawtooth', freqMove: true, freqStart: 400, freqEnd: 100, freqDur: 0.1, vol: 0.2, decay: 0.1 }, // Snare
    { type: 'square', freqMove: true, freqStart: 100, freqEnd: 10, freqDur: 0.2, vol: 0.5, decay: 0.2 }, // Kick
    { type: 'square', freq: 55, vol: 0.4, decay: 0.4 },      // Bass (Deep Square)
    { type: 'square', randomPitch: true, vol: 0.2, decay: 0.4 } // Synth (Arp)
  ],
  // --- Soft Kit ---
  'soft': [
    { type: 'sine', freq: 4000, vol: 0.05, decay: 0.05 },    // Hi-Hat (Click)
    { type: 'triangle', freq: 200, vol: 0.1, decay: 0.1 },   // Snare
    { type: 'sine', freqMove: true, freqStart: 100, freqEnd: 30, freqDur: 0.3, vol: 0.6, decay: 0.3 }, // Kick
    { type: 'sine', freq: 65.41, vol: 0.5, decay: 0.6 },     // Bass (Sub Sine)
    { type: 'triangle', randomPitch: true, vol: 0.2, decay: 0.5 } // Synth
  ]
};

function clearGrid() {
  for(let t=0; t<trackCount; t++){
    for(let s=0; s<stepCount; s++){
      gridState[t][s] = false;
    }
  }
  document.querySelectorAll('.cell.active').forEach(c => c.classList.remove('active'));
}

init();

// === BPM スライダーをJSだけで追加（HTMLは変更しない） ===
(() => {
  const tempoInput = document.getElementById('tempo-input');
  if (!tempoInput) return;

  // 既存の min/max を尊重（なければ 60〜240）
  const MIN = Number(tempoInput.min || 60);
  const MAX = Number(tempoInput.max || 240);
  const STEP = 1;

  // 既存の上下ボタンは使わないので隠す（DOMは残す）
  const oldBtns = tempoInput.parentElement?.querySelector('.tempo-btns');
  if (oldBtns) oldBtns.style.display = 'none';

  // ラッパを作る（入力と横並びにしたい場合のみ使う）
  const row = document.createElement('div');
  row.className = 'tempo-row'; // CSSで横並び指定

  // 既存 input をラッパに移す
  tempoInput.parentElement.insertBefore(row, tempoInput);
  row.appendChild(tempoInput);

  // スライダー生成
  const slider = document.createElement('input');
  slider.type = 'range';
  slider.id = 'tempo-slider';
  slider.min = String(MIN);
  slider.max = String(MAX);
  slider.step = String(STEP);
  slider.value = String(tempo); // ← あなたの既存のグローバル tempo を使用

  // 見やすい現在値ラベル（任意）
  const label = document.createElement('span');
  label.id = 'tempo-readout';
  label.className = 'bpm-readout';
  label.textContent = `${tempo} BPM`;

  // 並べる
  row.appendChild(slider);
  // row.appendChild(label); // 重複するからコメントアウト

  // 同期関数（既存スケジューラは tempo を参照するのでこれでOK）
  function setTempoSafe(v, {syncInput = true, syncSlider = true, syncLabel = true} = {}) {
    const nv = Math.max(MIN, Math.min(MAX, Math.round(Number(v))));
    if (!Number.isFinite(nv)) return;
    tempo = nv;                              // 既存の tempo を更新
    if (syncInput)  tempoInput.value = String(nv);
    if (syncSlider) slider.value = String(nv);
    if (syncLabel)  label.textContent = `${nv} BPM`;
  }

  // 双方向同期
  slider.addEventListener('input',   e => setTempoSafe(e.target.value));
  tempoInput.addEventListener('change', e => setTempoSafe(e.target.value));

  // キー操作（矢印/PageUp/Down）・ホイールも活かす
  tempoInput.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowUp')   { e.preventDefault(); setTempoSafe(tempo + 1); }
    if (e.key === 'ArrowDown') { e.preventDefault(); setTempoSafe(tempo - 1); }
    if (e.key === 'PageUp')    { e.preventDefault(); setTempoSafe(tempo + 5); }
    if (e.key === 'PageDown')  { e.preventDefault(); setTempoSafe(tempo - 5); }
  });
  tempoInput.addEventListener('wheel', (e) => {
    e.preventDefault();
    setTempoSafe(tempo + (e.deltaY > 0 ? -1 : +1));
  }, { passive: false });

  // 初期同期
  setTempoSafe(tempo);
})();