import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

let scene, camera, renderer, controls;
let wheelPID, wheelFuzzy; 
let refKnobs = { kp: null, ki: null, kd: null, sp: null };
let screenMesh;
let interactiveObjects = [];
let raycaster, pointer, tooltip, tooltipText;
let container; 

export function init3D(containerId) {
    container = document.getElementById(containerId);
    tooltip = document.getElementById('tooltip');
    tooltipText = document.getElementById('tooltip-text') || tooltip; 
    
    scene = new THREE.Scene();
    scene.background = new THREE.Color('#1e293b');
    scene.fog = new THREE.Fog('#1e293b', 30, 100);

    const width = container.clientWidth || 100;
    const height = container.clientHeight || 100;

    camera = new THREE.PerspectiveCamera(45, width / height, 0.1, 1000);
    camera.position.set(0, 35, 30); 

    renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    renderer.setSize(width, height);
    renderer.setPixelRatio(window.devicePixelRatio);
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    container.appendChild(renderer.domElement);

    controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.maxPolarAngle = Math.PI / 2.1;

    const ambientLight = new THREE.AmbientLight(0xffffff, 0.7);
    scene.add(ambientLight);
    
    const mainLight = new THREE.DirectionalLight(0xffffff, 1.2);
    mainLight.position.set(10, 40, 20);
    mainLight.castShadow = true;
    mainLight.shadow.mapSize.width = 2048;
    mainLight.shadow.mapSize.height = 2048;
    scene.add(mainLight);

    const fillLight = new THREE.PointLight(0x3b82f6, 0.5);
    fillLight.position.set(-20, 20, 20);
    scene.add(fillLight);

    createIntegratedTrainerKit();

    raycaster = new THREE.Raycaster();
    pointer = new THREE.Vector2();
    
    window.addEventListener('pointermove', (event) => {
        if (!container) return;
        const rect = container.getBoundingClientRect();
        pointer.x = ((event.clientX - rect.left) / container.clientWidth) * 2 - 1;
        pointer.y = -((event.clientY - rect.top) / container.clientHeight) * 2 + 1;
        
        if (tooltip) {
            tooltip.style.left = (event.clientX + 10) + 'px';
            tooltip.style.top = (event.clientY + 10) + 'px';
        }
    });

    const loader = document.getElementById('loader-3d');
    if (loader) setTimeout(() => { loader.style.display = 'none'; }, 1000);

    animate();
}

function createIntegratedTrainerKit() {
    const kitGroup = new THREE.Group();
    
    const boxWidth = 25; const boxDepth = 25; const boxHeight = 10;
    const boxGeo = new THREE.BoxGeometry(boxWidth, boxHeight, boxDepth); 
    const boxMat = new THREE.MeshStandardMaterial({ color: 0x888888, roughness: 0.5, metalness: 0.2 });
    const box = new THREE.Mesh(boxGeo, boxMat);
    box.position.y = boxHeight / 2;
    box.castShadow = true; box.receiveShadow = true;
    kitGroup.add(box);

    const topGroup = new THREE.Group();
    topGroup.position.y = boxHeight;
    kitGroup.add(topGroup);

    function createTopMotor(xPos, zPos, label, color) {
        const motorGroup = new THREE.Group();
        motorGroup.position.set(xPos, 0, zPos);
        motorGroup.userData = { name: label };

        const motorLen = 4.0; const motorRadius = 1.0;
        const body = new THREE.Mesh(
            new THREE.CylinderGeometry(motorRadius, motorRadius, motorLen, 32),
            new THREE.MeshStandardMaterial({ color: 0xaaaaaa, metalness: 0.7 })
        );
        body.position.y = -motorLen / 2 + 0.1; 
        motorGroup.add(body);

        const shaft = new THREE.Mesh(
            new THREE.CylinderGeometry(0.2, 0.2, 1.0, 16),
            new THREE.MeshStandardMaterial({ color: 0xdddddd })
        );
        shaft.position.y = 0.5;
        motorGroup.add(shaft);

        const wheelGroup = new THREE.Group();
        wheelGroup.position.y = 0.6; 

        const tireWidth = 0.6;
        const tire = new THREE.Mesh(
            new THREE.CylinderGeometry(2.2, 2.2, tireWidth, 32),
            new THREE.MeshStandardMaterial({ color: 0x111111, roughness: 0.9 })
        );
        wheelGroup.add(tire);

        const rim = new THREE.Mesh(
            new THREE.CylinderGeometry(1.6, 1.6, tireWidth + 0.05, 32),
            new THREE.MeshStandardMaterial({ color: 0xfacc15 }) 
        );
        wheelGroup.add(rim);

        const marker = new THREE.Mesh(
            new THREE.BoxGeometry(3.6, tireWidth + 0.1, 0.4),
            new THREE.MeshStandardMaterial({ color: color })
        );
        wheelGroup.add(marker);

        motorGroup.add(wheelGroup);
        topGroup.add(motorGroup);
        interactiveObjects.push(motorGroup);

        return wheelGroup;
    }

    wheelFuzzy = createTopMotor(-7, -2, "Motor Fuzzy", 0xa855f7);
    wheelPID = createTopMotor(7, -2, "Motor PID", 0xeab308);

    const lcdZ = -7;
    const lcdFrame = new THREE.Mesh(new THREE.BoxGeometry(6.5, 0.2, 2.5), new THREE.MeshStandardMaterial({color: 0x111111}));
    lcdFrame.position.set(0, 0.1, lcdZ);
    topGroup.add(lcdFrame);

    screenMesh = new THREE.Mesh(new THREE.PlaneGeometry(6.0, 2.0), new THREE.MeshBasicMaterial({color: 0x0000ff}));
    screenMesh.rotation.x = -Math.PI / 2;
    screenMesh.position.set(0, 0.21, lcdZ);
    topGroup.add(screenMesh);

    function createKnob(name, x, z, color, scale = 1, refKey = null) {
        const group = new THREE.Group();
        group.position.set(x, 0, z);
        group.userData = { name: name };

        const geo = new THREE.CylinderGeometry(0.8 * scale, 0.8 * scale, 0.5, 32);
        const mat = new THREE.MeshStandardMaterial({ color: color, roughness: 0.5 });
        const knob = new THREE.Mesh(geo, mat);
        knob.position.y = 0.25;

        const marker = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.2, 0.8 * scale), new THREE.MeshStandardMaterial({color: 0xffffff}));
        marker.position.y = 0.25; 
        knob.add(marker);

        group.add(knob);
        topGroup.add(group);
        interactiveObjects.push(group);

        if (refKey) refKnobs[refKey] = knob;
    }

    createKnob("Setpoint Knob", 0, 1, 0x111111, 1.3, 'sp');
    const rowZ = 7;
    createKnob("Knob P", -5, rowZ, 0x0044aa, 1.0, 'kp');
    createKnob("Knob I", 0, rowZ, 0x00aa00, 1.0, 'ki');
    createKnob("Knob D", 5, rowZ, 0xaa0000, 1.0, 'kd');

    function addLabel(parent, text, x, z, size, color="#000000") {
        const canvas = document.createElement('canvas');
        const ctx = canvas.getContext('2d');
        canvas.width = 256; canvas.height = 64;
        ctx.fillStyle = "rgba(0,0,0,0)"; ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.font = "bold 32px Arial"; ctx.fillStyle = color; ctx.textAlign = "center";
        ctx.fillText(text, 128, 40);

        const texture = new THREE.CanvasTexture(canvas);
        const mat = new THREE.MeshBasicMaterial({ map: texture, transparent: true });
        const mesh = new THREE.Mesh(new THREE.PlaneGeometry(3 * size, 0.75 * size), mat);
        mesh.rotation.x = -Math.PI / 2; 
        mesh.position.set(x, 0.02, z);
        parent.add(mesh);
    }

    addLabel(topGroup, "SETPOINT", 0, 2.8, 0.6);
    addLabel(topGroup, "P", -5, rowZ + 1.2, 0.6, "#0044aa");
    addLabel(topGroup, "I", 0, rowZ + 1.2, 0.6, "#00aa00");
    addLabel(topGroup, "D", 5, rowZ + 1.2, 0.6, "#aa0000");
    addLabel(topGroup, "FUZZY ENGINE", -7, 0.5, 0.6, "#a855f7");
    addLabel(topGroup, "PID ENGINE", 7, 0.5, 0.6, "#eab308");

    // --- BACK FACE COMPONENTS (Power & Jack DC) ---
    const backZ = -boxDepth / 2;
    const backGroup = new THREE.Group();
    backGroup.position.z = backZ;
    backGroup.position.y = boxHeight / 2;
    backGroup.rotation.y = Math.PI; 
    kitGroup.add(backGroup);

    const switchBase = new THREE.Mesh(new THREE.BoxGeometry(3, 2, 0.5), new THREE.MeshStandardMaterial({color: 0x111111}));
    switchBase.position.set(6, 0, 0); 
    backGroup.add(switchBase);

    const rocker = new THREE.Mesh(new THREE.BoxGeometry(2, 1, 0.8), new THREE.MeshStandardMaterial({color: 0xaa0000}));
    rocker.position.set(6, 0, 0.2);
    rocker.rotation.x = 0.2; 
    backGroup.add(rocker);
    addLabelToFace(backGroup, "POWER", 6, -2, 0.1, 0.5);

    const jack = new THREE.Mesh(new THREE.CylinderGeometry(0.8, 0.8, 0.5), new THREE.MeshStandardMaterial({color: 0x222222}));
    jack.rotation.x = Math.PI / 2;
    jack.position.set(-6, 0, 0);
    backGroup.add(jack);
    
    const jackHole = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.3, 0.6), new THREE.MeshStandardMaterial({color: 0x000000}));
    jackHole.rotation.x = Math.PI / 2;
    jackHole.position.set(-6, 0, 0.1);
    backGroup.add(jackHole);
    addLabelToFace(backGroup, "12V DC", -6, -2, 0.1, 0.5);

    scene.add(kitGroup);
}

function addLabelToFace(parent, text, x, y, z, size, color="#000000") {
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d');
    canvas.width = 256; canvas.height = 64;
    ctx.fillStyle = "rgba(0,0,0,0)"; ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.font = "bold 32px Arial"; ctx.fillStyle = color; ctx.textAlign = "center";
    ctx.fillText(text, 128, 40);
    const texture = new THREE.CanvasTexture(canvas);
    const mat = new THREE.MeshBasicMaterial({ map: texture, transparent: true });
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(3 * size, 0.75 * size), mat);
    mesh.position.set(x, y, z);
    parent.add(mesh);
}

export function updateVisuals(rpmPID, rpmFuzzy, setpoint, kp, ki, kd, power) {
    if(wheelPID) wheelPID.rotation.y -= (rpmPID * 0.005); 
    if(wheelFuzzy) wheelFuzzy.rotation.y -= (rpmFuzzy * 0.005); 

    if(refKnobs.kp) refKnobs.kp.rotation.y = (kp/10 * 5) - 2.5;
    if(refKnobs.ki) refKnobs.ki.rotation.y = (ki/20 * 5) - 2.5;
    if(refKnobs.kd) refKnobs.kd.rotation.y = (kd/5 * 5) - 2.5;
    if(refKnobs.sp) refKnobs.sp.rotation.y = (setpoint/250 * 5) - 2.5;

    if(screenMesh) screenMesh.material.color.setHex(power ? 0x00aaff : 0x000033);

    const dispPid = document.getElementById('3d-rpm-pid');
    const dispFuzzy = document.getElementById('3d-rpm-fuzzy');
    if(dispPid) dispPid.innerText = rpmPID;
    if(dispFuzzy) dispFuzzy.innerText = rpmFuzzy;
}

function animate() {
    requestAnimationFrame(animate);
    const tab = document.getElementById('tab-3dview');
    if (tab && tab.classList.contains('hidden')) return;

    if (renderer && scene && camera) {
        controls.update();
        raycaster.setFromCamera(pointer, camera);
        const intersects = raycaster.intersectObjects(interactiveObjects, true);
        if (intersects.length > 0) {
            let target = intersects[0].object;
            while (target.parent && !target.userData.name) target = target.parent;
            if (target.userData.name) {
                if(tooltipText) tooltipText.innerText = target.userData.name;
                if (tooltip) tooltip.style.opacity = 1;
                document.body.style.cursor = 'pointer';
            }
        } else {
            if (tooltip) tooltip.style.opacity = 0;
            document.body.style.cursor = 'default';
        }
        renderer.render(scene, camera);
    }
}

window.addEventListener('resize', () => {
    if(container && camera && renderer) {
        const width = container.clientWidth || 100;
        const height = container.clientHeight || 100;
        camera.aspect = width / height;
        camera.updateProjectionMatrix();
        renderer.setSize(width, height);
    }
});