import * as THREE from 'three';

import { OrbitControls } from
  'three/addons/controls/OrbitControls.js';

import { GLTFLoader } from
  'three/addons/loaders/GLTFLoader.js';

import {
  initVowelExplorer,
  setVowelExplorerVisible,
  getChantAudio
} from './vowel-explorer.js';


// ========================================
// THREE.JS SETUP
// ========================================

const container = document.getElementById('canvas-container');

let modelGroup = null;
let deformMesh = null;
let originalPositions = null;
let deformationLevel = 0;
let chantFrames = [];
let preview = false;
const CHANT_FILE = 'F-Bud-Green_Tara_mantra-Drukmo_Gyal.wav';

// Artistic mapping, not an anatomical reconstruction.
fetch('data/formants_timestamped_drukmo.csv')
  .then(r => { if (!r.ok) throw new Error('Formant CSV not found'); return r.text(); })
  .then(text => {
    const rows = text.trim().split(/\r?\n/);
    const header = rows.shift().split(',').map(s => s.trim());
    const ti = header.indexOf('time_s');
    const fi = header.indexOf('f1_hz');
    const si = header.indexOf('f2_hz');
    if ([ti, fi, si].includes(-1)) throw new Error('Expected time_s, f1_hz, f2_hz');
    chantFrames = rows.map(line => {
      const cells = line.split(',');
      return { t: +cells[ti], f1: +cells[fi], f2: +cells[si] };
    }).filter(p => Number.isFinite(p.t) && Number.isFinite(p.f1) && Number.isFinite(p.f2))
      .sort((a,b) => a.t - b.t);
    console.log(`Deformation: loaded ${chantFrames.length} timed formant estimates`);
  })
  .catch(err => console.warn('Deformation data unavailable:', err));

function formantsAt(t) {
  if (!chantFrames.length || t < chantFrames[0].t || t > chantFrames[chantFrames.length - 1].t) return null;
  let lo = 0, hi = chantFrames.length - 1;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (chantFrames[mid].t < t) lo = mid + 1; else hi = mid;
  }
  const b = chantFrames[lo], a = chantFrames[Math.max(0, lo - 1)];
  const mix = a === b ? 0 : THREE.MathUtils.clamp((t-a.t)/(b.t-a.t),0,1);
  return { f1: THREE.MathUtils.lerp(a.f1,b.f1,mix), f2: THREE.MathUtils.lerp(a.f2,b.f2,mix) };
}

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

const renderer = new THREE.WebGLRenderer({
  antialias: true
});

renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
// renderer.toneMappingExposure = 1.0;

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
// LIGHTING
// ========================================

const ambient = new THREE.AmbientLight(
  0xffffff,
  1.8
);

scene.add(ambient);

const keyLight = new THREE.DirectionalLight(
  0xffffff,
  2
);

keyLight.position.set(100, 150, 200);
scene.add(keyLight);

const fillLight = new THREE.DirectionalLight(
  0xb8d6e0,
  2
);

fillLight.position.set(-100, 50, -100);
scene.add(fillLight);


// ========================================
// LOAD VOCAL TRACT
// ========================================

const loader = new GLTFLoader();

loader.load(

  'models/hairAndLarynx.glb',

  (gltf) => {

    const model = gltf.scene;
    const materials = {};

    const ivoryMaterial = new THREE.MeshStandardMaterial({
      color: 0xd8cbb7,
      roughness: 0.82,
      metalness: 0.0,
      side: THREE.DoubleSide
    });

    scene.add(model);
    
    const savedMaterials = new Map();
let useIvory = true;

function applyMaterial() {
  savedMaterials.forEach((originalMaterial, mesh) => {
    mesh.material = useIvory
      ? ivoryMaterial
      : originalMaterial;
  });
}

    // Display vocal tract as wireframe
    model.traverse((child) => {
      if (
        child.isMesh &&
        child.material?.name === 'Material.001'
      ) {
        savedMaterials.set(child, child.material);
      }
    });

    applyMaterial();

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
    camera.position.set(4, 0, 5);

    camera.lookAt(0, 0, 0);

    controls.target.set(0, 0, 0);
    controls.update();

    // The GLB contains two meshes: Material.001 (face/throat), blondie (hair).
    // Clone geometry so deformation is reversible and doesn't alter the source.
    model.traverse(child => {
      if (child.isMesh && child.material?.name === 'Material.001') {
        deformMesh = child;
        deformMesh.geometry = child.geometry.clone();
        deformMesh.geometry.computeBoundingBox();
        originalPositions = deformMesh.geometry.attributes.position.array.slice();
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

document.querySelectorAll('.chant-btn').forEach(
  button => {

    button.addEventListener('click', () => {

      const src = button.dataset.src;

      if (!src) {
        console.log('Recording not connected yet');
        return;
      }

      audio.pause();

      audio.src = src;

      audio.play().catch(console.error);

    });

  }
);

document.getElementById('stop-audio')
  .addEventListener('click', () => {

    audio.pause();
    audio.currentTime = 0;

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
// QUICK PROTOTYPE CONTROL
// ========================================
const testButton = document.createElement('button');
testButton.textContent = 'TEST DEFORMATION: OFF';
testButton.title = 'Preview movement without playing audio';
Object.assign(testButton.style, {
  position:'fixed', right:'18px', bottom:'18px', zIndex:'9999',
  padding:'10px 14px', background:'#222', color:'#fff',
  border:'1px solid #777', cursor:'pointer', font:'12px monospace'
});
testButton.addEventListener('click', () => {
  preview = !preview;
  testButton.textContent = `TEST DEFORMATION: ${preview ? 'ON' : 'OFF'}`;
});
document.body.appendChild(testButton);

// ========================================
// RENDER LOOP
// ========================================

const clock = new THREE.Clock();

function animate() {

  requestAnimationFrame(animate);

  const delta = clock.getDelta();

  // Slow, continuous rotation
  if (modelGroup) {
    modelGroup.rotation.y += delta * 0.035;
  }

  // Prefer the explorer's audio when its chant view is playing.
  // Otherwise use the landing-page audio if it is the Green Tara recording.
  const explorerAudio = getChantAudio();
  const landingIsChant = audio.currentSrc.includes(CHANT_FILE);
  const activeAudio = explorerAudio && !explorerAudio.paused && !explorerAudio.ended
    ? explorerAudio
    : (landingIsChant && !audio.paused && !audio.ended ? audio : null);
  const point = activeAudio ? formantsAt(activeAudio.currentTime) : null;
  let targetOpen = 0, targetForward = 0;
  if (preview) {
    targetOpen = 0.55 + 0.45 * Math.sin(clock.elapsedTime * 4);
    targetForward = Math.sin(clock.elapsedTime * 2.3);
  } else if (point) {
    targetOpen = THREE.MathUtils.clamp((point.f1 - 250) / 650, 0, 1);
    targetForward = THREE.MathUtils.clamp((point.f2 - 1500) / 1100, -1, 1);
  }
  deformationLevel = THREE.MathUtils.damp(deformationLevel, targetOpen, 12, delta);
  window.__resonatorForward = THREE.MathUtils.damp(window.__resonatorForward || 0, targetForward, 12, delta);
  deformFace(deformationLevel, window.__resonatorForward);

  controls.update();

  renderer.render(scene, camera);

}

animate();