import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { FBXLoader } from 'three/addons/loaders/FBXLoader.js';

let camera, scene, renderer, controls;
let mixer;
let currentAction; // Track the currently playing action
const clock = new THREE.Clock();

init();
animate();

function init() {
    const container = document.createElement('div');
    document.getElementById('container').appendChild(container);

    // Camera
    camera = new THREE.PerspectiveCamera(45, window.innerWidth / window.innerHeight, 1, 2000);
    camera.position.set(100, 200, 300);

    // Scene
    scene = new THREE.Scene();
    scene.background = new THREE.Color(0xa0a0a0);
    scene.fog = new THREE.Fog(0xa0a0a0, 200, 1000);

    // Ground
    const mesh = new THREE.Mesh(
        new THREE.PlaneGeometry(2000, 2000),
        new THREE.MeshPhongMaterial({ color: 0x999999, depthWrite: false })
    );
    mesh.rotation.x = -Math.PI / 2;
    mesh.receiveShadow = true;
    scene.add(mesh);

    const grid = new THREE.GridHelper(2000, 20, 0x000000, 0x000000);
    grid.material.opacity = 0.2;
    grid.material.transparent = true;
    scene.add(grid);

    // Lights
    const hemiLight = new THREE.HemisphereLight(0xffffff, 0x444444, 1.5);
    hemiLight.position.set(0, 200, 0);
    scene.add(hemiLight);

    const dirLight = new THREE.DirectionalLight(0xffffff, 1.5);
    dirLight.position.set(0, 200, 100);
    dirLight.castShadow = true;
    dirLight.shadow.camera.top = 180;
    dirLight.shadow.camera.bottom = -100;
    dirLight.shadow.camera.left = -120;
    dirLight.shadow.camera.right = 120;
    scene.add(dirLight);

    // Renderer
    renderer = new THREE.WebGLRenderer({ antialias: true });
    renderer.setPixelRatio(window.devicePixelRatio);
    renderer.setSize(window.innerWidth, window.innerHeight);
    renderer.shadowMap.enabled = true;
    container.appendChild(renderer.domElement);

    // Controls
    controls = new OrbitControls(camera, renderer.domElement);
    controls.target.set(0, 100, 0);
    controls.update();

    // Events
    window.addEventListener('resize', onWindowResize);

    setupDragAndDrop();
    setupFileInput();
}

function onWindowResize() {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
}

function animate() {
    requestAnimationFrame(animate);
    const delta = clock.getDelta();
    if (mixer) mixer.update(delta);
    renderer.render(scene, camera);
}

function playAnimation(clip) {
    if (!mixer) return;
    
    // If the clip is just an index (not a clip object), try to find it
    if (typeof clip === 'number') {
        // We need access to the model animations here. 
        // This helper function assumes 'clip' is the actual animation clip object.
        return; 
    }

    const newAction = mixer.clipAction(clip);
    
    if (currentAction && currentAction !== newAction) {
        currentAction.fadeOut(0.5);
        newAction.reset().fadeIn(0.5).play();
    } else {
        newAction.reset().play();
    }
    
    currentAction = newAction;
}

function loadModel(url, fileName) {
    const loader = new FBXLoader();
    const loadingOverlay = document.getElementById('loading');
    const animSelect = document.getElementById('animation-select');
    const animContainer = document.getElementById('animation-container');
    
    // Reset UI
    animSelect.innerHTML = '';
    animContainer.style.display = 'none';
    loadingOverlay.style.display = 'flex';

    loader.load(url, function (object) {
        // Remove previous model if exists
        const existingModel = scene.getObjectByName('currentModel');
        if (existingModel) scene.remove(existingModel);

        object.name = 'currentModel';

        // Setup animations
        mixer = new THREE.AnimationMixer(object);
        currentAction = null;

        if (object.animations && object.animations.length > 0) {
            animContainer.style.display = 'block';
            
            object.animations.forEach((anim, index) => {
                const option = document.createElement('option');
                option.value = index;
                option.text = anim.name || `Animation ${index + 1}`;
                animSelect.appendChild(option);
            });

            // Play the first animation by default
            playAnimation(object.animations[0]);

            // Handle animation change
            animSelect.onchange = (e) => {
                const index = parseInt(e.target.value);
                playAnimation(object.animations[index]);
            };
        }

        object.traverse(function (child) {
            if (child.isMesh) {
                child.castShadow = true;
                child.receiveShadow = true;
                // Ensure material is visible
                if (child.material) {
                     // Check if it's an array of materials
                    if (Array.isArray(child.material)) {
                        child.material.forEach(mat => {
                            mat.side = THREE.DoubleSide; 
                            // mat.map is kept if it exists
                        });
                    } else {
                        child.material.side = THREE.DoubleSide;
                    }
                }
            }
        });

        // 1. Compute the bounding box of the unscaled object
        const box = new THREE.Box3().setFromObject(object);
        const size = box.getSize(new THREE.Vector3());
        const center = box.getCenter(new THREE.Vector3());

        // 2. Reset position so the center of the object aligns with (0,0,0)
        object.position.x = -center.x;
        object.position.y = -center.y;
        object.position.z = -center.z;

        // 3. Create a parent group to hold the object. 
        // This makes scaling and positioning easier without messing up internal transforms.
        const group = new THREE.Group();
        group.name = 'currentModel';
        group.add(object);

        // 4. Scale the Group to fit in a normalized view
        const maxDim = Math.max(size.x, size.y, size.z);
        const targetSize = 200; 
        const scale = targetSize / maxDim;
        group.scale.setScalar(scale);

        // 5. Reposition the group so it sits on the floor
        // We need to re-calculate the box of the *group* now that it has been scaled implicitly
        const groupBox = new THREE.Box3().setFromObject(group);
        const groupSize = groupBox.getSize(new THREE.Vector3());
        
        // Move up by half the height so it sits on y=0
        group.position.y = groupSize.y / 2;

        scene.add(group);
        
        loadingOverlay.style.display = 'none';
        document.getElementById('controls-info').style.display = 'block';
        console.log(`Loaded ${fileName}`);

    }, (xhr) => {
        // console.log((xhr.loaded / xhr.total * 100) + '% loaded');
    }, (error) => {
        console.error(error);
        loadingOverlay.style.display = 'none';
        alert('Error loading model. See console for details.');
    });
}

function setupFileInput() {
    const fileInput = document.getElementById('file-input');
    fileInput.addEventListener('change', function(e) {
        const file = e.target.files[0];
        if (file) {
            const url = URL.createObjectURL(file);
            loadModel(url, file.name);
        }
    });
}

function setupDragAndDrop() {
    const dropZone = document.getElementById('drop-zone');
    
    window.addEventListener('dragenter', (e) => {
        e.preventDefault();
        dropZone.classList.add('active');
    });

    dropZone.addEventListener('dragenter', (e) => {
        e.preventDefault();
        dropZone.classList.add('active');
    });

    dropZone.addEventListener('dragover', (e) => {
        e.preventDefault();
    });

    dropZone.addEventListener('dragleave', (e) => {
        e.preventDefault();
        if (e.target === dropZone) {
            dropZone.classList.remove('active');
        }
    });

    dropZone.addEventListener('drop', (e) => {
        e.preventDefault();
        dropZone.classList.remove('active');
        
        const files = e.dataTransfer.files;
        if (files.length > 0) {
            const file = files[0];
            if (file.name.toLowerCase().endsWith('.fbx')) {
                const url = URL.createObjectURL(file);
                loadModel(url, file.name);
            } else {
                alert('Please drop an .fbx file');
            }
        }
    });
}