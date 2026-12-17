import * as THREE from 'three';

import { OrbitControls } from
  'three/addons/controls/OrbitControls.js';

import { GLTFLoader } from
  'three/addons/loaders/GLTFLoader.js';

import { RGBELoader } from 'three/addons/loaders/RGBELoader.js';

import {
  initVowelExplorer,
  setVowelExplorerVisible,
  getChantAudio,
  openChantCharts
} from './vowel-explorer.js';

import {
  CHANT_DATA,
  loadFormantFrames,
  formantsAtTime
} from './formant-data.js';

// ========================================
// THREE.JS SETUP
// ========================================

const container = document.getElementById('canvas-container');

let modelGroup = null;
let deformMesh = null;
let originalPositions = null;
let deformationLevel = 0; 
let chantFrames = [];
const CHANTS = CHANT_DATA;
let selectedChant = CHANTS[0];
let loadToken = 0;

async function loadChantData(chant) {
  const token = ++loadToken;
  chantFrames = [];

  try {
    const frames = await loadFormantFrames(chant.data);

    if (token !== loadToken) return;

    chantFrames = frames;

    console.log(
      `${chant.label}: ${frames.length} timestamped formant frames loaded`
    );

  } catch (error) {
    if (token === loadToken) {
      console.error('Formant loading failed:', error);
    }
  }
}

function formantsAt(audioElement) {
  if (!chantFrames.length || !audioElement) return null;

  return formantsAtTime(
    chantFrames,
    audioElement.currentTime,
    'raw'
  );
}

loadChantData(selectedChant);
window.addEventListener('resonator:chartselection', event => {
  const chant = CHANTS[event.detail?.index];
  if (chant) { selectedChant = chant; loadChantData(chant); }
});

// A reversible CPU vertex deformation of the non-hair mesh.
// The soft mouth-region mask avoids deforming the entire throat.
function deformFace(openness, forwardness) {
  if (!deformMesh || !originalPositions) return;
  const pos = deformMesh.geometry.attributes.position;
  const src = originalPositions;
  const bb = deformMesh.geometry.boundingBox;
  const spanY = bb.max.y - bb.min.y;
  const centerY = bb.max.y - spanY * 0.37; // mouth region; adjustable
  const bandY = spanY * 0.15;
  const spanX = bb.max.x - bb.min.x;
  const centerX = (bb.max.x + bb.min.x) * 0.5;
  const bandX = spanX * 0.40;
  for (let i=0; i<pos.count; i++) {
    const k = i*3, x=src[k], y=src[k+1], z=src[k+2];
    const dy = (y-centerY)/bandY, dx = (x-centerX)/bandX;
    const mask = Math.exp(-2.2*dy*dy - 1.4*dx*dx);
    // Split around mouth centre: upper half rises, lower half falls.
    const split = Math.tanh((y-centerY)/(spanY*0.025));
    pos.array[k] = x + mask * (forwardness * 0.07 * spanX) * (x >= centerX ? 1 : -1);
    pos.array[k+1] = y + mask * split * openness * 0.075 * spanY;
    pos.array[k+2] = z + mask * openness * 0.045 * spanY;
  }
  pos.needsUpdate = true;
  deformMesh.geometry.computeVertexNormals();
}


const scene = new THREE.Scene();
scene.background = new THREE.Color(0xffffff);

const camera = new THREE.PerspectiveCamera(
  45,
  window.innerWidth / window.innerHeight,
  0.1,
  1000
);

new RGBELoader().load(
  'assets/the_sky_is_on_fire_4k.hdr',

  (texture) => {
    texture.mapping = THREE.EquirectangularReflectionMapping;

    scene.environment = texture;
    scene.environmentIntensity = 0.75;

    console.log('HDR environment loaded!');
  },

  undefined,

  (error) => {
    console.error('HDR loading failed:', error);
  }
);

const renderer = new THREE.WebGLRenderer({
  antialias: true
});

renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
// renderer.toneMappingExposure = 1.0;

renderer.toneMappingExposure = 0.40;
renderer.setPixelRatio(
  Math.min(window.devicePixelRatio, 2)
);

renderer.setSize(
  window.innerWidth,
  window.innerHeight
);

renderer.outputColorSpace = THREE.SRGBColorSpace;

container.appendChild(renderer.domElement);




// ========================================
// CAMERA CONTROLS
// ========================================

const controls = new OrbitControls(
  camera,
  renderer.domElement
);

controls.enableDamping = true;
controls.dampingFactor = 0.07;

controls.enablePan = false;

controls.minDistance = 1;
controls.maxDistance = 500;

// ========================================
// CAMERA VIEWPOINTS
// ========================================

const CAMERA_VIEWS = {
  vowel: {
    position: [4, 0, 5],
    target: [0, 0, 0]
  },

  about: {
    position: [3, 1, 4],
    target: [0, 0, 0]
  },

  analysis: {
    position: [0, 1, 6],
    target: [0, 0, 0]
  },

  context: {
    position: [-4, 1, 3],
    target: [0, 0, 0]
  },

  vowels: {
    position: [2, 2, 4],
    target: [0, 0, 0]
  }
};

let cameraTransition = null;

function goToCameraView(viewName) {
  const view = CAMERA_VIEWS[viewName];
  if (!view) return;

  cameraTransition = {
    startPosition: camera.position.clone(),
    endPosition: new THREE.Vector3(...view.position),

    startTarget: controls.target.clone(),
    endTarget: new THREE.Vector3(...view.target),

    startTime: performance.now(),
    duration: 1400
  };
}

// ========================================
// LIGHTING
// ========================================

// Very subtle ambient fill
const ambient = new THREE.AmbientLight(
  0xffffff,
  0.55
);
scene.add(ambient);

// Warm key light — defines the sculpture's form
const keyLight = new THREE.DirectionalLight(
  0xffdfb8,
  3.5
);
keyLight.position.set(5, 8, 10);
scene.add(keyLight);

// Cool, subdued fill light
const fillLight = new THREE.DirectionalLight(
  0xb8d6e0,
  0.65
);
fillLight.position.set(-5, 2, -8);
scene.add(fillLight);

// Frontal light to illuminate the photographic texture
const frontLight = new THREE.DirectionalLight(
  0xE97451,
  5
);

frontLight.position.set(4, 2, 5);
frontLight.target.position.set(0, 0, 0);

scene.add(frontLight);
scene.add(frontLight.target);

// Keep the initial specimen neutral; preserve the original GLB texture for later work.
// ========================================
// LOAD VOCAL TRACT
// ========================================

const loader = new GLTFLoader();

loader.load(

  'models/deranged_newTest.glb',

  (gltf) => {

    const model = gltf.scene;
    const materials = {};

    const ivoryMaterial = new THREE.MeshStandardMaterial({
  color: 0xd8cbb7,
  roughness: 0.82,
  metalness: 0,
  side: THREE.DoubleSide
});

    scene.add(model);
    
    // Calculate model dimensions
    const box = new THREE.Box3().setFromObject(model);

    const center = box.getCenter(
      new THREE.Vector3()
    );

    const size = box.getSize(
      new THREE.Vector3()
    );

    // Center model
    // Center the geometry inside a parent group
    modelGroup = new THREE.Group();
    scene.add(modelGroup);
      
    // Remove model from scene and put it inside the group
    scene.remove(model);
    modelGroup.add(model);
      
    // Scale the model first
    const maxDimension = Math.max(size.x, size.y, size.z);
    const scale = 3 / maxDimension;
      
    model.scale.setScalar(scale);
      
    // Center using the scaled coordinates
    model.position.set(
      -center.x * scale,
      -center.y * scale,
      -center.z * scale
    );

    // Set camera
    camera.position.set(2, 0, 3);

    camera.lookAt(0, 0, 0);

    controls.target.set(0, 0, 0);
    controls.update();

    // The GLB contains two meshes: Material.001 (face/throat), blondie (hair).
    // Clone geometry so deformation is reversible and doesn't alter the source.
    model.traverse(child => {
      console.log('Child:', child.name, child.type);
      if (child.isMesh && child.name === 'Curves002_1') {
        deformMesh = child;
        deformMesh.geometry = child.geometry.clone();
        deformMesh.geometry.computeBoundingBox();
        originalPositions = deformMesh.geometry.attributes.position.array.slice();
        // deformMesh.material = ivoryMaterial;
      }
    });
    console.log('Vocal tract loaded successfully', deformMesh ? '(deformable mesh ready)' : '(no deformable mesh found)');

  },

  undefined,

  (error) => {
    console.error(
      'Error loading vocal tract:',
      error
    );
  }

);


// ========================================
// CHANT PLAYBACK
// ========================================

const audio = document.getElementById('chant-audio');

// Generate chant buttons from the shared dataset
const chantContainer = document.querySelector('.chant-btn').parentElement;

// Remove the three original buttons
chantContainer.querySelectorAll('.chant-btn').forEach(btn => btn.remove());

// Create one button for each recording
CHANTS.forEach(chant => {
  const btn = document.createElement('button');

  btn.className = 'chant-btn';

  // Display archival ID only
  btn.textContent = chant.label;

  // Show Chinese and English titles on hover
  btn.title = `${chant.chinese} · ${chant.english}`;

  btn.dataset.src = chant.audio;

  chantContainer.appendChild(btn);
});


window.addEventListener('resonator:chartplay', () => audio.pause());

document.querySelectorAll('.chant-btn').forEach(btn => {

  btn.addEventListener('click', () => {

    const src = btn.dataset.src;

    if (!src) return;

    // Find the corresponding chant configuration
    const chant = CHANTS.find(c => src.endsWith(c.file));

    if (!chant) {
      console.warn('No matching chant data:', src);
      return;
    }

    // Stop existing playback
    audio.pause();
    audio.currentTime = 0;

    const explorerAudio = getChantAudio();

    if (explorerAudio && explorerAudio !== audio) {
      explorerAudio.pause();
    }

    // Switch acoustic dataset
    selectedChant = chant;
    loadChantData(chant);

    // Play selected recording
    audio.src = src;
    audio.play().catch(console.error);

    // Update active button appearance
    document.querySelectorAll('.chant-btn').forEach(button => {
      button.classList.toggle('active', button === btn);
    });

  });

});

document.getElementById('stop-audio')
  .addEventListener('click', () => {

    audio.pause();
    audio.currentTime = 0;

  });

  // ========================================
// change camera view when switching navigation
// ========================================

document.getElementById('nav-vowel')
  .addEventListener('click', () => {
    goToCameraView('vowel');
  });

  document.getElementById('nav-about')
  .addEventListener('click', () => {
    goToCameraView('about');
  });

  document.getElementById('nav-context')
  .addEventListener('click', () => {
    goToCameraView('context');
  });

  document.getElementById('nav-analysis')
  .addEventListener('click', () => {
    goToCameraView('analysis');
  });
// ========================================
// VOWEL EXPLORER
// ========================================

// Preserve the existing vowel explorer.

initVowelExplorer();

setVowelExplorerVisible(false);

document.getElementById('enter-vowels')
  .addEventListener('click', () => {

    audio.pause();

    setVowelExplorerVisible(true);

  });

  // document.getElementById('enter-resonance')
  // .addEventListener('click', () => {
  //   audio.pause();
  //   openChantCharts();
  // });

// ========================================
// RESIZE
// ========================================

window.addEventListener('resize', () => {

  camera.aspect =
    window.innerWidth / window.innerHeight;

  camera.updateProjectionMatrix();

  renderer.setSize(
    window.innerWidth,
    window.innerHeight
  );

});


// ========================================
// RENDER LOOP
// ========================================

const clock = new THREE.Clock();

function animate() {

  requestAnimationFrame(animate);

  const delta = clock.getDelta();

  // Slow, continuous rotationlis
  if (modelGroup) {
    modelGroup.rotation.y += delta * 0.0055;
  }

  const explorerAudio = getChantAudio();
  const explorerPlaying = explorerAudio && !explorerAudio.paused && !explorerAudio.ended;
  const activeAudio = explorerPlaying ? explorerAudio :
    (!audio.paused && !audio.ended ? audio : null);
  const point = activeAudio ? formantsAt(activeAudio) : null;
  let targetOpen = 0, targetForward = 0;
  if (point) {
    targetOpen = THREE.MathUtils.clamp((point.f1 - 250) / 650, 0, 1);
    targetForward = THREE.MathUtils.clamp((point.f2 - 1500) / 1100, -1, 1);
  }
  deformationLevel = THREE.MathUtils.damp(deformationLevel, targetOpen, 12, delta);
  window.__resonatorForward = THREE.MathUtils.damp(window.__resonatorForward || 0, targetForward, 12, delta);
  deformFace(deformationLevel, window.__resonatorForward);

  if (cameraTransition) {
  const elapsed =
    performance.now() - cameraTransition.startTime;

  const t = Math.min(
    elapsed / cameraTransition.duration,
    1
  );

  // Smooth acceleration and deceleration
  const eased = t * t * (3 - 2 * t);

  camera.position.lerpVectors(
    cameraTransition.startPosition,
    cameraTransition.endPosition,
    eased
  );

  controls.target.lerpVectors(
    cameraTransition.startTarget,
    cameraTransition.endTarget,
    eased
  );

  if (t >= 1) {
    cameraTransition = null;
  }
}

controls.update();

renderer.render(scene, camera);


}

animate();

//testing camera controls 

window.addEventListener('keydown', (event) => {
  if (event.key.toLowerCase() === 'p') {
    console.log('CAMERA POSITION:',
      camera.position.toArray()
    );

    console.log('CAMERA TARGET:',
      controls.target.toArray()
    );
  }
});
// Landing navigation: only one information panel at a time.
const navButtons = [...document.querySelectorAll('[data-section]')];
const sectionPanels = [...document.querySelectorAll('[data-panel]')];
function showSection(name) {
  sectionPanels.forEach(panel => {
    const visible = panel.dataset.panel === name;
    panel.hidden = !visible;
    panel.classList.toggle('is-open', visible);
  });
  navButtons.forEach(btn => {
    const active = btn.dataset.section === name;
    btn.classList.toggle('is-active', active);
    btn.setAttribute('aria-expanded', String(active));
  });
}
navButtons.forEach(btn => btn.addEventListener('click', () => {
  const name = btn.dataset.section;

  showSection(name);

  if (name === 'analysis') {
    // audio.pause();
    openChantCharts();
  } 

  if (name === 'vowel') {
    setVowelExplorerVisible(true);
  }
}));

document.querySelectorAll('[data-close-panel]').forEach(btn =>
  btn.addEventListener('click', () => showSection(null))
);
showSection(null);
