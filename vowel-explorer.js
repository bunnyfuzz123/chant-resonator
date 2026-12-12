import { CHANT_DATA, loadFormantFrames, formantsAtTime } from './formant-data.js';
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

const CHANT = CHANT_DATA[0].audio;

const W = 650;
const H = 430;
const B = { l: 110, r: 610, t: 45, b: 340 };

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const px = f2 => B.l + (3200 - f2) / 2800 * (B.r - B.l);
const py = f1 => B.t + (f1 - 200) / 800 * (B.b - B.t);

let panel, canvas, g, readout, vowelHome;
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
let scatterSelection = 'individual';
let movementSelection = 'all';

const COMPARE = CHANT_DATA.map(c => ({
  name: c.name,
  url: c.data,
  color: c.color,
  file: c.file,
  chinese: c.chinese,
  english: c.english,
  category: c.category
}));

let comparisons = [];
let selectedAudioIndex = 0;
let motionMode = 'raw';
let playbackRate = 1;
let activeChartCanvas = null;
let chartAnimationId = null;

async function loadComparisons() {
  comparisons = await Promise.all(COMPARE.map(async chant => {
    try {
      const frames = await loadFormantFrames(chant.url);
      return {...chant, frames, points:frames.filter(p=>p.f1!=null&&p.f2!=null)};
    } catch (error) {
      console.error('Comparison data unavailable', error);
      return {...chant, frames:[], points:[]};
    }
  }));
  if (mode === 'chant') drawStackedCharts();
}

function quantile(values, q) {
  const sorted = values.filter(Number.isFinite).sort((a,b)=>a-b);
  if (!sorted.length) return NaN;
  const at = (sorted.length-1)*q, i = Math.floor(at), fraction = at-i;
  return sorted[i] + (sorted[Math.min(i+1,sorted.length-1)]-sorted[i])*fraction;
}


function drawClassification() {
  g.fillStyle = '#ffffff';
  g.fillRect(0, 0, W, H);

  drawFormantAxes();

  // Use the existing formant coordinate system
  g.strokeStyle = '#d8dddc';
  g.strokeRect(B.l, B.t, B.r - B.l, B.b - B.t);

  comparisons.forEach((chant, i) => {
    const medF1 = quantile(chant.points.map(p => p.f1), 0.5);
    const medF2 = quantile(chant.points.map(p => p.f2), 0.5);

    if (!Number.isFinite(medF1) || !Number.isFinite(medF2)) return;

    const x = px(medF2);
    const y = py(medF1);

    if (x < B.l || x > B.r || y < B.t || y > B.b) return;

    // Recording marker
    g.fillStyle = chant.color;
    g.beginPath();
    g.arc(x, y, 6, 0, Math.PI * 2);
    g.fill();

    // Highlight currently selected recording
    if (i === selectedAudioIndex) {
      g.strokeStyle = '#000000';
      g.lineWidth = 2;
      g.beginPath();
      g.arc(x, y, 10, 0, Math.PI * 2);
      g.stroke();
    }
  });
}

function initClassificationTooltip() {
  const chart = panel.querySelector('canvas[data-view="classification"]');
  const tooltip = panel.querySelector('#classification-tooltip');

  if (!chart || !tooltip) return;

  function hideTooltip() {
    tooltip.style.display = 'none';
    chart.style.cursor = 'default';
  }

  chart.addEventListener('pointermove', e => {
    const rect = chart.getBoundingClientRect();

    const mouseX = (e.clientX - rect.left) * W / rect.width;
    const mouseY = (e.clientY - rect.top) * H / rect.height;

    let hovered = null;
    let nearestDistance = Infinity;

    comparisons.forEach(chant => {
      const f1 = quantile(chant.points.map(p => p.f1), 0.5);
      const f2 = quantile(chant.points.map(p => p.f2), 0.5);

      if (!Number.isFinite(f1) || !Number.isFinite(f2)) return;

      const distance = Math.hypot(mouseX - px(f2), mouseY - py(f1));

      if (distance < 14 && distance < nearestDistance) {
        nearestDistance = distance;
        hovered = { chant, f1, f2 };
      }
    });

    if (!hovered) {
      hideTooltip();
      return;
    }

    const { chant, f1, f2 } = hovered;

    tooltip.replaceChildren();

    const addLine = (text, bold = false) => {
      const line = document.createElement('div');
      line.textContent = text;
      if (bold) line.style.fontWeight = 'bold';
      tooltip.appendChild(line);
    };

    addLine(chant.name, true);
    addLine(chant.chinese || '');
    addLine(chant.english || '');
    addLine(`Category: ${chant.category || 'Unclassified'}`);
    addLine(`Median F1: ${Math.round(f1)} Hz`);
    addLine(`Median F2: ${Math.round(f2)} Hz`);

    tooltip.style.display = 'block';

    tooltip.style.left = `${Math.max(
      8,
      Math.min(e.clientX + 16, window.innerWidth - tooltip.offsetWidth - 12)
    )}px`;

    tooltip.style.top = `${Math.max(
      8,
      Math.min(e.clientY + 16, window.innerHeight - tooltip.offsetHeight - 12)
    )}px`;

    chart.style.cursor = 'pointer';
  });

  chart.addEventListener('pointerleave', hideTooltip);
}


function drawVariability() {
  g.fillStyle = '#ffffff';
  g.fillRect(0, 0, W, H);

  g.font = '11px Arial, sans-serif';
  g.fillStyle = '#3b4447';
  g.fillText('FORMANT VARIABILITY · INTERQUARTILE RANGE (Hz)', 45, 22);

  const metrics = [
    { key: 'f1', label: 'F1 · OPENNESS', y: 45 },
    { key: 'f2', label: 'F2 · FRONT / BACK', y: 240 }
  ];

  const left = 145;
  const right = 600;
  const barHeight = 9;
  const rowGap = 13;

  for (const metric of metrics) {
    const values = comparisons.map(chant => {
      const frequencies = chant.points.map(p => p[metric.key]);

      return quantile(frequencies, 0.75) -
             quantile(frequencies, 0.25);
    });

    const valid = values.filter(Number.isFinite);
    const maxValue = Math.max(1, ...valid);

    g.font = '11px Arial, sans-serif';
    g.fillStyle = '#3b4447';
    g.fillText(metric.label, 45, metric.y);

    comparisons.forEach((chant, i) => {
      const value = values[i];
      if (!Number.isFinite(value)) return;

      const y = metric.y + 16 + i * rowGap;
      const width = (value / maxValue) * (right - left);

      // Recording label
      g.font = '9px Arial, sans-serif';
      g.fillStyle = '#3b4447';
      g.fillText(chant.name, 12, y + 8);

      // Colored bar
      g.fillStyle = chant.color;
      g.fillRect(left, y, width, barHeight);

      // Highlight selected recording
      if (i === selectedAudioIndex) {
        g.strokeStyle = '#000000';
        g.lineWidth = 1.5;
        g.strokeRect(left - 2, y - 2, width + 4, barHeight + 4);
      }
    });
  }

  if (readout) {
    readout.textContent =
      `Comparing variability across ${comparisons.length} recordings`;
  }
}

function drawComparisons() {
  g.fillStyle = '#ffffff';
  g.fillRect(0,0,W,H);
  const plots = [
    {key:'f1', label:'F1 · OPENNESS', min:200, max:1000, y:50},
    {key:'f2', label:'F2 · FRONT / BACK', min:400, max:3200, y:207}
  ];
  g.font = '11px';
  g.fillStyle = '#2fff00';
  g.fillText(chartMode === 'trajectory' ? 'FORMANT MOVEMENT · ELAPSED AUDIO TIME' : 'FORMANT VARIABILITY · INTERQUARTILE RANGE (Hz)', 45, 22);
  const left=64, right=605, plotH=108;
  for (const plot of plots) {
    const y=plot.y;
    g.fillStyle='#3b4447';
    g.fillText(plot.label, left, y-10);
    g.strokeStyle='#d8dddc';
    g.strokeRect(left,y,right-left,plotH);
    if (chartMode === 'trajectory') {

    const selected = comparisons[selectedAudioIndex];
    const drawTrajectory = (chant, color, alpha, width) => {
      const pts = chant.frames;
      if (pts.length < 2) return;
    
      g.beginPath();
      let drawing = false;
    
      g.strokeStyle = color;
      g.globalAlpha = alpha;
      g.lineWidth = width;
    
      pts.forEach(p => {
        const x = left +
          (p.time / pts[pts.length - 1].time) * (right - left);
      
        if (p[plot.key] == null) {
          drawing = false;
          return;
        }
      
        const yy = y + plotH -
          (clamp(p[plot.key], plot.min, plot.max) - plot.min) /
          (plot.max - plot.min) * plotH;
      
        if (!drawing) {
          g.moveTo(x, yy);
          drawing = true;
        } else {
          g.lineTo(x, yy);
        }
      });
    
      g.stroke();
      g.globalAlpha = 1;
    };

    // Draw the archive in the background
    // Draw the archive in the background
    if (movementSelection === 'all') {
      comparisons.forEach(chant => {
        if (chant !== selected) {
          drawTrajectory(chant, chant.color, 0.25, 1);
        }
      });
    }

    // Highlight the selected recording
    if (selected) {
      drawTrajectory(selected, selected.color, 1, 2.5);
    }

      g.fillStyle='#657174';
      g.fillText(`${plot.min}–${plot.max} Hz`,right-110,y-10);
      g.fillText('0%',left,y+plotH+14);
      g.fillText('100%',right-30,y+plotH+14);
    } else {
      const selected = comparisons[selectedAudioIndex];

      const iqrs = comparisons.map(chant => {
        const values = chant.points.map(p => p[plot.key]);
      
        return quantile(values, 0.75) -
               quantile(values, 0.25);
      });

      const validIqrs = iqrs.filter(Number.isFinite);
      const maxIqr = Math.max(1, ...validIqrs);

      const selectedIqr = iqrs[selectedAudioIndex];

      if (scatterSelection === 'all') {
      
        // Archive variability range
        const archiveMin = Math.min(...validIqrs);
        const archiveMax = Math.max(...validIqrs);
      
        const xMin = left +
          (archiveMin / maxIqr) * (right - left);
      
        const xMax = left +
          (archiveMax / maxIqr) * (right - left);
      
        g.strokeStyle = '#aab4b8';
        g.lineWidth = 8;
      
        g.beginPath();
        g.moveTo(xMin, y + plotH / 2);
        g.lineTo(xMax, y + plotH / 2);
        g.stroke();
      }

      // Selected recording
      if (Number.isFinite(selectedIqr)) {
      
        const barWidth =
          (selectedIqr / maxIqr) * (right - left);
      
        g.fillStyle = '#0d00ff';
      
        g.fillRect(
          left,
          y + plotH / 2 - 12,
          barWidth,
          24
        );
      
        g.fillStyle = '#273035';
        g.font = '12px Arial';
      
        g.fillText(
          `${Math.round(selectedIqr)} Hz`,
          left + barWidth + 8,
          y + plotH / 2 + 4
        );
      }
    }
  }
  // comparisons.forEach((chant,i)=>{
  //   const x=chartMode==='trajectory' ? 65+i*178 : 86+i*165;
  //   g.fillStyle=chant.color;
  //   g.fillRect(x,375+35,9,9);
  //   g.fillStyle='#3b4447';
  //   g.font='10px';
  //   g.fillText(chant.name,x+13,383+35);
  // });
  if (readout) readout.textContent = comparisons.map(c=>`${c.name}: ${c.points.length} frames`).join(' · ');
}



function createExplorerHTML() {
  return `
    <div id="classification-tooltip" style="
    display:none;
    position:fixed;
    z-index:9999;
    pointer-events:none;
    background:#ffffff;
    border:1px solid #333;
    padding:12px 15px;
    font:12px/1.6 Arial,sans-serif;
    color:#333;
    max-width:260px;
    box-shadow:3px 3px 0 #2fff00;">
    </div>
    <canvas width="${W}" height="${H}"></canvas>

    <div id="stacked-charts" style="display:none">

      <div id="chant-selection-menu">
        <label>Recording 
              <select id="chant-recording">
            ${CHANT_DATA.map((chant, index) =>
            `<option value="${index}">${chant.label}</option>`
            ).join('')}
          </select></label>
          
        <label>Motion <select id="chant-motion"><option value="raw">Raw</option><option value="smooth">Smooth (120 ms)</option></select></label>
        <label>Speed <select id="chant-speed"><option value="1">1×</option><option value="0.5">0.5×</option><option value="0.25">0.25×</option></select></label>
      </div>

      <canvas data-view="scatter" width="${W}" height="${H}"></canvas>
      

      <div class="vowel-bottom" id="scatter-views" style="display:none;gap:8px">

        <button data-scatter="individual" class="active">
          INDIVIDUAL
        </button>

        <button data-scatter="all">
          OVERLAY ALL
        </button>

      </div>

     
       <div class="vowel-bottom" id="chant-motion-controls" style="display:flex;flex-wrap:wrap;gap:8px;align-items:center">
         

       </div>
       <div class="vowel-bottom" id="chant-timeline-controls" style="display:flex;gap:10px;align-items:center">
         <label for="chant-seek">Time</label><input id="chant-seek" type="range" min="0" max="30" step="0.01" value="0" style="flex:1;min-width:100px">
         <span id="chant-clock" style="font-variant-numeric:tabular-nums">0.00 / --</span>
       </div>

      <canvas data-view="trajectory" width="${W}" height="${H}"></canvas>

        <div class="vowel-bottom" id="movement-views" style="display:flex;gap:8px;align-items:center">

        <button data-movement="individual">
          INDIVIDUAL
        </button>

        <button data-movement="all" class="active">
          OVERLAY ALL
        </button>

        </div>
      
   

      <canvas data-view="variability" width="${W}" height="${H}"></canvas>
      <canvas data-view="classification" width="${W}" height="${H}"></canvas>

    </div>


     <div class="vowel-bottom" id="sound-controls">
      <button id="sound-start">▶ Start sound</button>
      <button id="sound-stop">■ Stop</button>
      <span id="vowel-status">Ready</span>
    </div>

    <div class="vowel-bottom" id="chant-chart-modes" style="display:none">
      <button data-chart="scatter">01 · RESONANCE SPACE</button>
      <button data-chart="trajectory">02 · MOVEMENT</button>
      <button data-chart="variability">03 · VARIABILITY</button>
    </div>

    <br>
    <br>
    <p class="vowel-note" id="explorer-note">
      Vowels are generated from SoundGen. Sounds are blended recordings, not synthesized formants.
    </p>

  `;  
  
}


export function initVowelExplorer() {
  panel = document.getElementById('vowel-visualization');

  

  if (!panel) {
    console.error('Vowel visualization container not found');
    return;
  }

  vowelHome = panel.parentElement;

  if (!panel) {
    console.error('Vowel visualization container not found');
    return;
  }

  panel.innerHTML = createExplorerHTML();
  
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
    
      panel.querySelectorAll('[data-scatter]').forEach(btn => {
        const active = btn === button;
      
        btn.classList.toggle('active', active);
        btn.style.outline = active ? '2px solid #2fff00' : 'none';
      });
    
      updateMode();
    });
  });


  panel.querySelectorAll('[data-movement]').forEach(button => {
    button.addEventListener('click', () => {
      movementSelection = button.dataset.movement;

      panel.querySelectorAll('[data-movement]').forEach(btn => {
        btn.classList.toggle('active', btn === button);
      });

      drawStackedCharts();
      drawActiveScatter();
    });
  });

  initClassificationTooltip();
  loadComparisons();

  chantAudio = new Audio(CHANT);
  chantAudio.preload = 'auto';

  panel.querySelector('#sound-start').addEventListener('click', () => {
    if (mode === 'vowels') startVowels();
    else playChant();
  });

  panel.querySelector('#sound-stop').addEventListener('click', stopAll);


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

  const rec = panel.querySelector('#chant-recording');
  const seek = panel.querySelector('#chant-seek');
  rec.addEventListener('change', () => {
    selectRecording(Number(rec.value));
  });
  panel.querySelector('#chant-motion').addEventListener('change', e => {
    motionMode = e.target.value;
    drawActiveScatter();
  });
  panel.querySelector('#chant-speed').addEventListener('change', e => {
    playbackRate = Number(e.target.value);
    chantAudio.playbackRate = playbackRate;
  });
  seek.addEventListener('input', () => {
    chantAudio.currentTime = Number(seek.value);
    drawActiveScatter();
  });
  chantAudio.addEventListener('loadedmetadata', updateTimeline);
  chantAudio.addEventListener('ended', () => { cancelAnimationFrame(chartAnimationId); drawActiveScatter(); });
  selectRecording(0);

  updateMode();
}

export function openChantCharts() {
  console.log('openChantCharts called', panel);

  if (!panel) return;

  // stopAll();

  document.getElementById('resonance-visualization').appendChild(panel);

  mode = 'chant';
  chartMode = 'scatter';
  scatterSelection = 'individual';

  panel.querySelectorAll('[data-scatter]').forEach(btn => {
  const active = btn.dataset.scatter === 'individual';
  btn.classList.toggle('active', active);
  btn.style.outline = active ? '2px solid #2fff00' : 'none';
});

  updateMode();
}

export function setVowelExplorerVisible(visible) {
  if (!panel) return;

  stopAll();

  if (visible) {
    vowelHome.appendChild(panel);
    mode = 'vowels';
    updateMode();
  }
}

function drawStackedCharts() {
  const originalCanvas = canvas;
  const originalContext = g;
  const originalMode = chartMode;

  const dpr = Math.min(window.devicePixelRatio || 1, 3);

  panel.querySelectorAll('#stacked-charts canvas').forEach(c => {
    chartMode = c.dataset.view;

    canvas = c;
    g = c.getContext('2d');

    c.width = Math.round(W * dpr);
    c.height = Math.round(H * dpr);

    g.setTransform(dpr, 0, 0, dpr, 0, 0);

    draw();
  });

  canvas = originalCanvas;
  g = originalContext;
  chartMode = originalMode;
}

function updateMode() {
  const isChant = mode === 'chant';

  // Show the three stacked charts in Analysis
  panel.querySelector('#stacked-charts').style.display =
    isChant ? 'block' : 'none';

  // Show the original canvas only in Vowel Space
  panel.querySelector('canvas').style.display =
    isChant ? 'none' : 'block';

  // Hide the chart-switching buttons
  panel.querySelector('#chant-chart-modes').style.display = 'none';

  // Keep the chant-selection buttons
  panel.querySelector('#scatter-views').style.display =
    isChant ? '' : 'none';

  if (isChant) {
    drawStackedCharts();
    drawActiveScatter();
  } else {
    draw();
  }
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

function selectRecording(index) {
  if (!Number.isInteger(index) || index<0 || index>=CHANT_DATA.length) return;
  const wasPlaying = chantAudio && !chantAudio.paused;
  chantAudio.pause();
  if (animationId!==null) cancelAnimationFrame(animationId);
  selectedAudioIndex=index;
  window.dispatchEvent(new CustomEvent('resonator:chartselection',{detail:{index}}));
  if (panel) panel.querySelector('#chant-recording').value=String(index);

  chantAudio.src = CHANT_DATA[index].audio;
  chantAudio.load();
  updateTimeline();
  drawActiveScatter();
  drawStackedCharts();

  if (wasPlaying) chantAudio.play().then(animateChant).catch(console.error);
}
function updateTimeline() {
  if (!panel || !chantAudio) return;
  const seek=panel.querySelector('#chant-seek');
  const duration=Number.isFinite(chantAudio.duration)?chantAudio.duration:0;
  seek.max=String(duration || 0);
  seek.value=String(Math.min(chantAudio.currentTime||0,duration));
  panel.querySelector('#chant-clock').textContent=`${(chantAudio.currentTime||0).toFixed(2)} / ${duration?duration.toFixed(2):'--'} s`;
}

function drawActiveScatter() {
  if (!panel || mode !== 'chant') return;

  const c = panel.querySelector(
    '#stacked-charts canvas[data-view="scatter"]'
  );

  if (!c) return;

  const ctx = c.getContext('2d');
  const oldCanvas = canvas;
  const oldG = g;
  const oldMode = chartMode;

  canvas = c;
  g = ctx;
  chartMode = 'scatter';

  // Draw the existing scatter plot
  draw();

  const frames = comparisons[selectedAudioIndex]?.frames || [];
  const t = chantAudio.currentTime || 0;
  const point = formantsAtTime(frames, t, motionMode);

  if (point) {
    const x = px(point.f2);
    const y = py(point.f1);

    const color = '#0c0331';

    ctx.save();

    // Keep the dot within the graph boundaries
    ctx.beginPath();
    ctx.rect(B.l, B.t, B.r - B.l, B.b - B.t);
    ctx.clip();

    // Soft illuminated halo
    ctx.shadowColor = color;
    ctx.shadowBlur = 14;

    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(x, y, 8, 0, Math.PI * 2);
    ctx.fill();

    // Tiny bright center
    ctx.shadowBlur = 0;
    ctx.fillStyle = '#ffffff';

    ctx.beginPath();
    ctx.arc(x, y, 6, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
  }

  canvas = oldCanvas;
  g = oldG;
  chartMode = oldMode;

  updateTimeline();
}

function playChant() {
  stopVowels();

  window.dispatchEvent(new Event('resonator:chartplay'));
  chantAudio.playbackRate = playbackRate;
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
    drawActiveScatter();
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
    if(mode==='chant')drawActiveScatter();else draw();
  }
}

function draw() {
  if (!g) return;

  g.clearRect(0, 0, W, H);

  if (mode === 'chant' && chartMode === 'variability') {
  drawVariability();
  return;
  }

  if (mode === 'chant' && chartMode === 'trajectory') {
    drawComparisons();
    return;
  }

  if (mode === 'chant' && chartMode === 'classification') {
    drawClassification();
    return;
  }

  g.fillStyle = '#ffffff';
  g.fillRect(0, 0, W, H);
  g.strokeStyle = '#000000';
  g.strokeRect(B.l, B.t, B.r - B.l, B.b - B.t);

  drawFormantAxes();

    if (mode === 'vowels') {
      for (const [name, [f1, f2]] of Object.entries(VOWELS)) {
        const x = px(f2);
        const y = py(f1);

        g.fillStyle = '#0d00ff';
        g.beginPath();
        g.arc(x, y, 6, 0, Math.PI * 2);
        g.fill();

        g.font = '500 15px Arial, sans-serif';
        g.fillText(name.toUpperCase(), x + 11, y - 9);
      }

      g.strokeStyle = '#000000';
      g.lineWidth = 2;
      g.beginPath();
      g.arc(px(F2), py(F1), 12, 0, Math.PI * 2);
      g.stroke();
      g.lineWidth = 1;

    } else {
      // Shared F1/F2 coordinate system: three selectable distributions.
      const selected = scatterSelection === 'all'
        ? comparisons
        : comparisons.filter((_, i) => i === selectedAudioIndex);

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

      // Median markers use a distinct diamond shape, not another cloud.
      // for (const chant of selected) {
      //   const medF1 = quantile(chant.points.map(p => p.f1), .5);
      //   const medF2 = quantile(chant.points.map(p => p.f2), .5);
      //   if (!Number.isFinite(medF1) || !Number.isFinite(medF2)) continue;
      //   const x = px(medF2), y = py(medF1);
      //   if (x < B.l || x > B.r || y < B.t || y > B.b) continue;
      //   g.fillStyle = '#fff';
      //   g.beginPath(); g.moveTo(x, y - 8); g.lineTo(x + 8, y);
      //   g.lineTo(x, y + 8); g.lineTo(x - 8, y); g.closePath(); g.fill();
      //   g.strokeStyle = chant.color; g.lineWidth = 2;
      //   g.stroke(); g.lineWidth = 1;
      // }
    
      readout.textContent = selected.map(c => `${c.name}: ${c.points.length} frames`).join(' · ');

    }
  }
// Allow the main 3D scene to follow the same chant playback clock.
export function getChantAudio() { return chantAudio || null; }


function drawFormantAxes() {
   // Axis headings
  // AXES — restrained typography and generous spacing

  g.font = '12px Arial, sans-serif';
  g.fillStyle = '#2fff00';
  g.textAlign = 'center';
  g.textBaseline = 'middle';

  // F2 — horizontal axis title, below the graph
  g.fillText(
    'F2 (Hz)  ·  FRONT ← → BACK',
    (B.l + B.r) / 2,
    B.b + 65  
  );

  // F1 — vertical axis title, left of the graph
  g.save();
  g.translate(27, (B.t + B.b) / 2);
  g.rotate(-Math.PI / 2);

  g.fillText(
    'F1 (Hz)  ·  OPEN ↓ → CLOSED ↑',
    0,
    0
  );

  g.restore();

  // F2 gridlines and frequency ticks
  for (let f2 = 400; f2 <= 3200; f2 += 400) {
    const x = px(f2);

    g.strokeStyle = '#e6e9e8';
    g.lineWidth = 1;
    g.beginPath();
    g.moveTo(x, B.t);
    g.lineTo(x, B.b);
    g.stroke();

    g.font = '11px Arial, sans-serif';
    g.fillStyle = '#8b9698';
    g.textAlign = 'center';
    g.fillText(f2, x, B.b + 22);
  }

  // F1 gridlines and frequency ticks
  for (let f1 = 200; f1 <= 1000; f1 += 200) {
    const y = py(f1);

    g.strokeStyle = '#e6e9e8';
    g.lineWidth = 1;
    g.beginPath();
    g.moveTo(B.l, y);
    g.lineTo(B.r, y);
    g.stroke();

    g.font = '11px Arial, sans-serif';
    g.fillStyle = '#8b9698';
    g.textAlign = 'right';
    g.fillText(f1, B.l - 16, y);
  }

  // Reset drawing alignment for the rest of the graph
  g.textAlign = 'left';
  g.textBaseline = 'alphabetic';
}