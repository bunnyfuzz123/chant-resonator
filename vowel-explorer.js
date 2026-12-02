// PLAYABLE VOWEL SPACE + CHANT ANALYSIS
// Screen 2: SoundGen sample crossfading
// Screen 3: Green Tara formant trajectory

const VOWELS = {
  a: [800, 1400],
  e: [550, 1850],
  i: [300, 2500],
  o: [600, 980],
  u: [300, 740]
};

const SAMPLES = Object.keys(VOWELS).map(name => ({
  name,
  url: `audio/vowels/${name}_up_bbbb.wav`
}));

const CHANT = 'audio/22050_norm/F-Bud-Green_Tara_mantra-Drukmo_Gyal.wav';
const DATA = 'data/formants_timestamped_drukmo.csv';

const W = 650;
const H = 390;
const B = { l: 65, r: 610, t: 45, b: 345 };

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const px = f2 => B.l + (3200 - f2) / 2800 * (B.r - B.l);
const py = f1 => B.t + (f1 - 200) / 800 * (B.b - B.t);

let panel, canvas, g, readout;
let mode = 'vowels';
let F1 = 550, F2 = 1850;
let audioCtx = null;
let tracks = [];
let master = null;
let started = false;
let loading = false;
let dragging = false;

let chantAudio;
let frames = [];
let animationId = null;
let chartMode = 'scatter';
let scatterSelection = 'all';
const COMPARE = [
  {name:'GREEN TARA', url:'data/formants_timestamped_drukmo.csv', color:'#be5677'},
  {name:'PRAJNAPARAMITA', url:'data/formants_prajnaparamita.csv', color:'#328a91'},
  {name:'SHAKYAMUNI', url:'data/formants_shakyamuni.csv', color:'#bb8735'}
];
let comparisons = [];

async function loadComparisons() {
  comparisons = await Promise.all(COMPARE.map(async chant => {
    try {
      const response = await fetch(chant.url);
      if (!response.ok) throw new Error(chant.url);
      const lines = (await response.text()).trim().split(/\r?\n/);
      const headers = lines.shift().split(',').map(x => x.trim());
      const f1Index = headers.indexOf('f1_hz');
      const f2Index = headers.indexOf('f2_hz');
      if (f1Index < 0 || f2Index < 0) throw new Error('Missing F1/F2 headers: ' + chant.url);
      const points = lines.map(line => {
        const columns = line.split(',');
        return {f1:Number(columns[f1Index]),f2:Number(columns[f2Index])};
      }).filter(p => Number.isFinite(p.f1) && Number.isFinite(p.f2));
      return {...chant, points};
    } catch (error) {
      console.error('Comparison data unavailable', error);
      return {...chant, points:[]};
    }
  }));
  if (mode === 'chant') draw();
}

function quantile(values, q) {
  const sorted = values.filter(Number.isFinite).sort((a,b)=>a-b);
  if (!sorted.length) return NaN;
  const at = (sorted.length-1)*q, i = Math.floor(at), fraction = at-i;
  return sorted[i] + (sorted[Math.min(i+1,sorted.length-1)]-sorted[i])*fraction;
}

function drawComparisons() {
  g.fillStyle = '#ffffff';
  g.fillRect(0,0,W,H);
  const plots = [
    {key:'f1', label:'F1 · OPENNESS', min:200, max:1000, y:50},
    {key:'f2', label:'F2 · FRONT / BACK', min:400, max:3200, y:207}
  ];
  g.font = '11px monospace';
  g.fillStyle = '#3b4447';
  g.fillText(chartMode === 'trajectory' ? 'FORMANT MOVEMENT · NORMALIZED FRAME POSITION' : 'FORMANT VARIABILITY · INTERQUARTILE RANGE (Hz)', 45, 22);
  const left=64, right=605, plotH=108;
  for (const plot of plots) {
    const y=plot.y;
    g.fillStyle='#3b4447';
    g.fillText(plot.label, left, y-10);
    g.strokeStyle='#d8dddc';
    g.strokeRect(left,y,right-left,plotH);
    if (chartMode === 'trajectory') {
      for (const chant of comparisons) {
        const pts=chant.points;
        if (pts.length<2) continue;
        g.beginPath();
        g.strokeStyle=chant.color;
        g.lineWidth=1.4;
        pts.forEach((p,i)=>{
          const x=left+(i/(pts.length-1))*(right-left);
          const yy=y+plotH-(clamp(p[plot.key],plot.min,plot.max)-plot.min)/(plot.max-plot.min)*plotH;
          if(i===0) g.moveTo(x,yy); else g.lineTo(x,yy);
        });
        g.stroke();
      }
      g.fillStyle='#657174';
      g.fillText(`${plot.min}–${plot.max} Hz`,right-110,y-10);
      g.fillText('0%',left,y+plotH+14);
      g.fillText('100%',right-30,y+plotH+14);
    } else {
      const maxIqr=Math.max(1,...comparisons.map(c=>quantile(c.points.map(p=>p[plot.key]),.75)-quantile(c.points.map(p=>p[plot.key]),.25)).filter(Number.isFinite));
      comparisons.forEach((chant,i)=>{
        const vals=chant.points.map(p=>p[plot.key]);
        const iqr=quantile(vals,.75)-quantile(vals,.25);
        if(!Number.isFinite(iqr))return;
        const x=left+60+i*165;
        const h=iqr/maxIqr*(plotH-12);
        g.fillStyle=chant.color;
        g.fillRect(x,y+plotH-h,72,h);
        g.fillStyle='#273035';
        g.fillText(`${Math.round(iqr)} Hz`,x+10,y+plotH-h-5);
      });
    }
  }
  comparisons.forEach((chant,i)=>{
    const x=chartMode==='trajectory' ? 65+i*178 : 86+i*165;
    g.fillStyle=chant.color;
    g.fillRect(x,375,9,9);
    g.fillStyle='#3b4447';
    g.font='10px monospace';
    g.fillText(chant.name,x+13,383);
  });
  if (readout) readout.textContent = comparisons.map(c=>`${c.name}: ${c.points.length} frames`).join(' · ');
}


export function initVowelExplorer() {
  panel = document.createElement('section');
  panel.id = 'vowel-explorer';

  panel.innerHTML = `
    <div class="vowel-top">
      <strong id="explorer-title">PLAYABLE VOWEL SPACE</strong>
      <span id="explorer-subtitle">F1 / F2 · SOUNDGEN</span>
    </div>

    <div class="formant-definition" id="formant-definition">

      <p class="formant-lead">
        A vowel is not a fixed sound, but a configuration of resonance.
      </p>

      <p>
        As sound travels through the vocal tract, its shape amplifies
        certain frequencies. These resonances are called
        <strong>formants</strong>.
      </p>

      <p>
        The first formant (F1) relates primarily to vowel openness;
        the second (F2) relates primarily to the front–back position
        of the tongue. Together, they describe an acoustic space
        through which vowels can be mapped.
      </p>

    </div>
    <p class="vowel-instruction" id="explorer-instruction">
      Press Start, then drag across the map to blend five vowel sounds.
    </p>

    <canvas width="${W}" height="${H}"></canvas>

    <div class="vowel-bottom" id="scatter-views" style="display:none">
      <button data-scatter="all">ALL THREE</button>
      <button data-scatter="0">GREEN TARA</button>
      <button data-scatter="1">PRAJNAPARAMITA</button>
      <button data-scatter="2">SHAKYAMUNI</button>
    </div>

    <div class="vowel-bottom" id="chant-chart-modes" style="display:none">
      <button data-chart="scatter">01 · RESONANCE SPACE</button>
      <button data-chart="trajectory">02 · MOVEMENT</button>
      <button data-chart="variability">03 · VARIABILITY</button>
    </div>

    <div class="vowel-bottom">
      <button id="sound-start">▶ Start sound</button>
      <button id="sound-stop">■ Stop</button>
      <span id="vowel-status">Ready</span>
    </div>

    <p class="vowel-note" id="explorer-note">
      F2 increases to the left; F1 increases downward.
      Sounds are blended recordings, not synthesized formants.
    </p>

    <div class="vowel-bottom">
      <button id="close-explorer">CLOSE</button>
    </div>
  `;

  document.body.appendChild(panel);

  canvas = panel.querySelector('canvas');
  g = canvas.getContext('2d');

  // Render the graph at the display's actual pixel density
  function sharpenCanvas() {
    const dpr = Math.min(window.devicePixelRatio || 1, 3);
  
    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);
  
    // Keep the original drawing coordinates
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
  
    draw();
  }
  
  sharpenCanvas();
  readout = panel.querySelector('#vowel-status');

  panel.querySelectorAll('[data-chart]').forEach(button => {
    button.addEventListener('click', () => {
      chartMode = button.dataset.chart;
      updateMode();
    });
  });
  panel.querySelectorAll('[data-scatter]').forEach(button => {
    button.addEventListener('click', () => {
      scatterSelection = button.dataset.scatter;
      updateMode();
    });
  });
  loadComparisons();

  chantAudio = new Audio(CHANT);
  chantAudio.preload = 'auto';

  panel.querySelector('#sound-start').addEventListener('click', () => {
    if (mode === 'vowels') startVowels();
    else playChant();
  });

  panel.querySelector('#sound-stop').addEventListener('click', stopAll);

  panel.querySelector('#close-explorer').addEventListener('click', () => {
    setVowelExplorerVisible(false);
  });

  canvas.addEventListener('pointerdown', e => {
    if (mode !== 'vowels') return;
    dragging = true;
    canvas.setPointerCapture(e.pointerId);
    movePointer(e);
  });

  canvas.addEventListener('pointermove', e => {
    if (dragging && mode === 'vowels') movePointer(e);
  });

  canvas.addEventListener('pointerup', () => dragging = false);
  canvas.addEventListener('pointercancel', () => dragging = false);

  fetch(DATA)
    .then(r => {
      if (!r.ok) throw new Error('Chant measurements unavailable');
      return r.text();
    })
    .then(text => {
      frames = text.trim().split(/\r?\n/)
        .slice(1)
        .map(row => row.split(',').map(Number))
        .filter(row => row.length === 3 && row.every(Number.isFinite));
    })
    .catch(console.error);

  updateMode();
}

export function openChantCharts() {
  if (!panel) return;
  stopAll();
  mode = 'chant';
  chartMode = 'scatter';
  scatterSelection = 'all';
  panel.classList.add('visible');
  updateMode();
}

export function setVowelExplorerVisible(visible) {
  if (!panel) return;
  panel.classList.toggle('visible', visible);
  if (visible) { mode = 'vowels'; updateMode(); }

  if (!visible) {
    stopAll();
    mode = 'vowels';
    updateMode();
  }
}

function updateMode() {
  const isChant = mode === 'chant';
  panel.querySelector('#chant-chart-modes').style.display = isChant ? '' : 'none';
  panel.querySelector('#scatter-views').style.display = isChant && chartMode === 'scatter' ? '' : 'none';
  panel.querySelectorAll('[data-chart]').forEach(b => b.style.opacity = b.dataset.chart === chartMode ? '1' : '.55');
  panel.querySelectorAll('[data-scatter]').forEach(b => b.style.opacity = b.dataset.scatter === scatterSelection ? '1' : '.55');

  const definition = panel.querySelector('#formant-definition');

if (isChant) {
      definition.innerHTML = `
        <p class="formant-lead">
          A chant is a movement through acoustic space.
        </p>

        <p>
          Compare estimated F1 and F2 formants from Green Tara,
          Prajnaparamita, and Shakyamuni recordings.
        </p>

        <p>
          Each point represents a moment of vocal resonance.
          As the recording plays, the highlighted point follows
          the changing relationship between F1 and F2.
        </p>
      `;
    } else {
      definition.innerHTML = `
        <p class="formant-lead">
          A vowel is not a fixed sound, but a configuration of resonance.
        </p>

        <p>
          As sound travels through the vocal tract, its shape amplifies
          certain frequencies. These resonances are called
          <strong>formants</strong>.
        </p>

        <p>
          F1 relates primarily to vowel openness, while F2 relates
          primarily to tongue position. Move through this acoustic
          space to blend five recorded vowel sounds.
        </p>
      `;
    }
  panel.querySelector('#explorer-title').textContent =
    isChant ? 'CHANT RESONANCE' : 'PLAYABLE VOWEL SPACE';

  panel.querySelector('#explorer-subtitle').textContent =
    isChant ? 'THREE VOCAL PERFORMANCES · F1 / F2' : 'F1 / F2 · SOUNDGEN';

  panel.querySelector('#explorer-instruction').textContent =
    isChant
      ? 'Compare resonance space, movement, and variability across three chants.'
      : 'Press Start, then drag across the map to blend five vowel sounds.';

  panel.querySelector('#sound-start').style.display = isChant ? 'none' : '';
  panel.querySelector('#sound-stop').style.display = isChant ? 'none' : '';

  panel.querySelector('#explorer-note').textContent =
    isChant
      ? '**Frame order is assumed chronological; normalized frame position is not verified audio time. Measurements are estimates.'
      : 'F2 increases left; F1 increases downward. SoundGen recordings are crossfaded.';

  readout.textContent = isChant
    ? `${frames.length} measured frames`
    : 'Move to explore';

  draw();
}

function weights() {
  const values = Object.entries(VOWELS).map(([name, [f1, f2]]) => {
    const dx = (F2 - f2) / 1800;
    const dy = (F1 - f1) / 650;
    const d2 = dx * dx + dy * dy;

    return {
      name,
      weight: 1 / Math.pow(d2 + 0.0008, 1.5)
    };
  });

  const total = values.reduce((sum, v) => sum + v.weight, 0);

  return values.map(v => ({
    ...v,
    weight: v.weight / total
  }));
}

function updateSound() {
  const w = weights();

  if (started) {
    for (const track of tracks) {
      const value = w.find(v => v.name === track.name).weight;

      track.gain.gain.setTargetAtTime(
        Math.sqrt(value) * 0.40,
        audioCtx.currentTime,
        0.055
      );
    }
  }

  const nearest = [...w].sort((a, b) => b.weight - a.weight);

  readout.textContent =
    `F1 ${Math.round(F1)} Hz · F2 ${Math.round(F2)} Hz · ` +
    nearest.slice(0, 2).map(v =>
      `${v.name.toUpperCase()} ${Math.round(v.weight * 100)}%`
    ).join(' / ');

  draw();
}

function movePointer(e) {
  const rect = canvas.getBoundingClientRect();

  const x = clamp(
    (e.clientX - rect.left) * W / rect.width,
    B.l, B.r
  );

  const y = clamp(
    (e.clientY - rect.top) * H / rect.height,
    B.t, B.b
  );

  F2 = 3200 - (x - B.l) / (B.r - B.l) * 2800;
  F1 = 200 + (y - B.t) / (B.b - B.t) * 800;

  updateSound();
}

async function startVowels() {
  if (started || loading) return;

  loading = true;
  readout.textContent = 'Loading vowel recordings…';

  try {
    audioCtx = new AudioContext();
    await audioCtx.resume();

    master = audioCtx.createGain();
    master.gain.value = 0.85;
    master.connect(audioCtx.destination);

    for (const sample of SAMPLES) {
      const response = await fetch(sample.url);

      if (!response.ok) {
        throw new Error(`Missing ${sample.url}`);
      }

      const bytes = await response.arrayBuffer();
      const buffer = await audioCtx.decodeAudioData(bytes);

      const source = audioCtx.createBufferSource();
      const gain = audioCtx.createGain();

      source.buffer = buffer;
      source.loop = true;
      gain.gain.value = 0;

      source.connect(gain);
      gain.connect(master);

      tracks.push({
        name: sample.name,
        source,
        gain
      });
    }

    const startTime = audioCtx.currentTime + 0.08;

    for (const track of tracks) {
      track.source.start(startTime);
    }

    started = true;
    updateSound();

  } catch (error) {
    console.error(error);
    readout.textContent = `Audio error: ${error.message}`;
    stopVowels();
  } finally {
    loading = false;
  }
}

function stopVowels() {
  started = false;

  for (const track of tracks) {
    try { track.source.stop(); } catch {}
    track.source.disconnect();
    track.gain.disconnect();
  }

  tracks = [];

  if (audioCtx) {
    audioCtx.close().catch(() => {});
    audioCtx = null;
  }
}

function playChant() {
  stopVowels();

  chantAudio.currentTime = 0;

  chantAudio.play()
    .then(() => {
      animateChant();
    })
    .catch(error => {
      readout.textContent = error.message;
    });
}

function animateChant() {
  cancelAnimationFrame(animationId);

  function tick() {
    draw();

    if (!chantAudio.paused && !chantAudio.ended) {
      animationId = requestAnimationFrame(tick);
    }
  }

  tick();
}

function stopAll() {
  stopVowels();

  chantAudio.pause();
  chantAudio.currentTime = 0;

  if (animationId !== null) {
    cancelAnimationFrame(animationId);
    animationId = null;
  }

  if (panel) {
    readout.textContent = 'Stopped';
    draw();
  }
}

function draw() {
  if (!g) return;

  g.clearRect(0, 0, W, H);
  if (mode === 'chant' && chartMode !== 'scatter') { drawComparisons(); return; }
  g.fillStyle = '#ffffff';
  g.fillRect(0, 0, W, H);
  g.strokeStyle = '#556266';
  g.strokeRect(B.l, B.t, B.r - B.l, B.b - B.t);

  g.font = '14px monospace';
  g.fillStyle = '#d74683';

  g.fillText('F2 HIGH / FRONT ←', B.l, 25);
  g.fillText('→ F2 LOW / BACK', 430, 25);
  g.fillText('F1 (Hz) ↓ OPENNESS', B.l, H - 12);
  
  for (let f2 = 400; f2 <= 3200; f2 += 400) {
    const x = px(f2);

    g.strokeStyle = '#39474a';
    g.beginPath();
    g.moveTo(x, B.t);
    g.lineTo(x, B.b);
    g.stroke();
  }

  for (let f1 = 200; f1 <= 1000; f1 += 200) {
    const y = py(f1);

    g.strokeStyle = '#39474a';
    g.beginPath();
    g.moveTo(B.l, y);
    g.lineTo(B.r, y);
    g.stroke();

    g.fillStyle = '#aebabc';
    g.font = '12px monospace';
    g.fillText(f1, 20, y + 4);
  }

  if (mode === 'vowels') {
    for (const [name, [f1, f2]] of Object.entries(VOWELS)) {
      const x = px(f2);
      const y = py(f1);

      g.fillStyle = '#d2d6c9';
      g.beginPath();
      g.arc(x, y, 6, 0, Math.PI * 2);
      g.fill();

      g.font = 'bold 16px monospace';
      g.fillText(name.toUpperCase(), x + 11, y - 9);
    }

    g.strokeStyle = '#f3c078';
    g.lineWidth = 2;
    g.beginPath();
    g.arc(px(F2), py(F1), 12, 0, Math.PI * 2);
    g.stroke();
    g.lineWidth = 1;

  } else {
    // Shared F1/F2 coordinate system: three selectable distributions.
    const selected = scatterSelection === 'all'
      ? comparisons
      : comparisons.filter((_, i) => String(i) === scatterSelection);

    for (const chant of selected) {
      g.fillStyle = chant.color;
      g.globalAlpha = scatterSelection === 'all' ? 0.30 : 0.65;
      for (const p of chant.points) {
        const x = px(p.f2), y = py(p.f1);
        if (x >= B.l && x <= B.r && y >= B.t && y <= B.b) {
          g.fillRect(x - 1.75, y - 1.75, 3.5, 3.5);        
        }
      }
      g.globalAlpha = 1;
    }

    // Reference vowels remain visible over the distributions.
    // for (const [name, [f1, f2]] of Object.entries(VOWELS)) {
    //   const x = px(f2), y = py(f1);
    //   g.fillStyle = '#242a2b';
    //   g.beginPath(); g.arc(x, y, 10, 0, Math.PI * 2); g.fill();
    //   g.fillStyle = '#fff';
    //   g.font = 'bold 13px sans-serif';
    //   g.fillText(name.toUpperCase(), x + 12, y - 8);
    // }

    // Median markers use a distinct diamond shape, not another cloud.
    for (const chant of selected) {
      const medF1 = quantile(chant.points.map(p => p.f1), .5);
      const medF2 = quantile(chant.points.map(p => p.f2), .5);
      if (!Number.isFinite(medF1) || !Number.isFinite(medF2)) continue;
      const x = px(medF2), y = py(medF1);
      if (x < B.l || x > B.r || y < B.t || y > B.b) continue;
      g.fillStyle = '#fff';
      g.beginPath(); g.moveTo(x, y - 8); g.lineTo(x + 8, y);
      g.lineTo(x, y + 8); g.lineTo(x - 8, y); g.closePath(); g.fill();
      g.strokeStyle = chant.color; g.lineWidth = 2;
      g.stroke(); g.lineWidth = 1;
    }
    comparisons.forEach((chant, i) => {
      const x = 70 + i * 177;
      g.fillStyle = chant.color; g.fillRect(x, H - 25, 9, 9);
      g.fillStyle = '#303638'; g.font = '10px monospace';
      g.fillText(chant.name, x + 12, H - 17);
    });
    readout.textContent = selected.map(c => `${c.name}: ${c.points.length} frames`).join(' · ');

  }
}
// Allow the main 3D scene to follow the same chant playback clock.
export function getChantAudio() { return chantAudio || null; }
