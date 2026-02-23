import { initializeApp } from "https://www.gstatic.com/firebasejs/10.8.0/firebase-app.js";
import { getDatabase, ref, onValue, set, update } from "https://www.gstatic.com/firebasejs/10.8.0/firebase-database.js";

// IMPORT MODULES
import { PIDController, runAutoTuneSimulation } from './PIDController.js';
import { MotorPlant } from './MotorPhysics.js';
import { init3D, updateVisuals } from './Visualizer3D.js';

console.log("Main module (IoT Ready + Data Logging) loaded");

// --- 0. FIREBASE CONFIGURATION ---
const firebaseConfig = {
    apiKey: "API_KEY_ANDA",
    authDomain: "PROJECT_ID.firebaseapp.com",
    databaseURL: "https://PROJECT_ID-default-rtdb.firebaseio.com",
    projectId: "PROJECT_ID",
    storageBucket: "PROJECT_ID.appspot.com",
    messagingSenderId: "SENDER_ID",
    appId: "APP_ID"
};

let db = null;
try {
    const app = initializeApp(firebaseConfig);
    db = getDatabase(app);
} catch (e) {
    console.warn("Firebase belum dikonfigurasi. Mode Hardware hanya simulasi UI.");
}

// --- 1. CONFIG & STATE ---
const dt = 0.05; // 50ms loop time

const pid = new PIDController(1.5, 0.5, 0.1, dt);
const motorPID = new MotorPlant(dt);   
const motorFuzzy = new MotorPlant(dt); 

let pidChart = null;
let dataLogBuffer = []; 

const fuzzyState = { output: 0, lastError: 0 };
const state = {
    power: false,
    setpoint: 0,
    load: 0,
    rpmPID: 0, pwmPID: 0,
    rpmFuzzy: 0, pwmFuzzy: 0,
    isSim: true
};

// --- 2. FUZZY LOGIC ---
function computeFuzzyLogic(setpoint, actual) {
    const error = setpoint - actual;
    const dError = error - fuzzyState.lastError;
    fuzzyState.lastError = error;

    let dOutput = 0; 
    if (error > 50) dOutput = 15;
    else if (error > 15) dOutput = 3; 
    else if (error > 0) {
        if (dError < -2) dOutput = 0; 
        else dOutput = 1; 
    }
    else if (error === 0) dOutput = 0;
    else if (error < -20) dOutput = -8; 
    else if (error < 0) dOutput = -2; 

    fuzzyState.output += dOutput;
    if (fuzzyState.output > 255) fuzzyState.output = 255;
    if (fuzzyState.output < 0) fuzzyState.output = 0;

    return Math.floor(fuzzyState.output);
}

// --- 3. UI FUNCTIONS ---
function switchTab(tabName) {
    ['monitor', '3dview', 'info'].forEach(t => {
        const tab = document.getElementById('tab-' + t);
        const btn = document.getElementById('btn-' + t);
        const mob = document.getElementById('mob-btn-' + t);
        
        if (tab) tab.classList.add('hidden');
        if (btn) {
            btn.classList.replace('bg-blue-700', 'text-slate-400');
            btn.classList.replace('text-white', 'hover:text-white');
            btn.classList.remove('shadow');
            btn.classList.add('hover:bg-slate-800');
        }
        if (mob) {
            mob.classList.replace('bg-slate-900', 'border-slate-800');
            mob.classList.replace('border-blue-600', 'border-slate-800');
            mob.classList.replace('text-blue-400', 'text-slate-500');
        }
    });

    const activeTab = document.getElementById('tab-' + tabName);
    const activeBtn = document.getElementById('btn-' + tabName);
    const activeMob = document.getElementById('mob-btn-' + tabName);

    if (activeTab) activeTab.classList.remove('hidden');
    if (activeBtn) {
        activeBtn.classList.remove('text-slate-400', 'hover:text-white', 'hover:bg-slate-800');
        activeBtn.classList.add('bg-blue-700', 'text-white', 'shadow');
    }
    if (activeMob) {
        activeMob.classList.replace('border-slate-800', 'bg-slate-900');
        activeMob.classList.add('border-blue-600', 'text-blue-400');
        activeMob.classList.remove('text-slate-500');
    }
    if (tabName === '3dview') {
        setTimeout(() => window.dispatchEvent(new Event('resize')), 50);
    }
}

function togglePower() {
    state.power = !state.power;
    const btn = document.getElementById('btn-power');
    
    if (!state.isSim && db) {
        set(ref(db, 'control/power'), state.power);
    }

    if (btn) {
        if (state.power) {
            btn.innerHTML = '<i data-lucide="power" size="18"></i> STOP SYSTEM';
            btn.className = "w-full flex items-center justify-center gap-2 px-4 py-3 rounded-xl font-bold transition-all shadow-lg bg-red-600 hover:bg-red-500 text-white shadow-red-500/20 active:scale-95 border-b-4 border-red-800 active:border-b-0 active:translate-y-1";
            dataLogBuffer = [];
        } else {
            forceStopSystem();
            btn.innerHTML = '<i data-lucide="power" size="18"></i> START SYSTEM';
            btn.className = "w-full flex items-center justify-center gap-2 px-4 py-3 rounded-xl font-bold transition-all shadow-lg bg-emerald-600 hover:bg-emerald-500 text-white shadow-emerald-500/20 active:scale-95 border-b-4 border-emerald-800 active:border-b-0 active:translate-y-1";
        }
        if (window.lucide) window.lucide.createIcons();
    }
}

function forceStopSystem() {
    state.rpmPID = 0; state.rpmFuzzy = 0;
    state.pwmPID = 0; state.pwmFuzzy = 0;
    motorPID.speed = 0; motorFuzzy.speed = 0;
    pid.reset();
    fuzzyState.output = 0; fuzzyState.lastError = 0;
    
    const elErr = document.getElementById('disp-error');
    if (elErr) elErr.innerText = "0";
}

function handleModeToggle(e) {
    state.isSim = e.target.checked;
    const badge = document.getElementById('mode-badge');
    const desc = document.getElementById('mode-desc');
    
    if (state.isSim) {
        if(badge) badge.innerText = "SIMULATION MODE";
        if(desc) desc.innerText = "Menggunakan Model Matematika";
    } else {
        if(badge) badge.innerText = "ESP32 HARDWARE MODE";
        if(desc) desc.innerText = "Sinkronisasi Firebase Aktif...";
        
        if (db) {
            onValue(ref(db, 'monitoring'), (snapshot) => {
                const data = snapshot.val();
                if (data) {
                    state.rpmPID = data.rpmPID || 0;
                    state.rpmFuzzy = data.rpmFuzzy || 0;
                    state.pwmPID = data.pwmPID || 0;
                    updateVisuals(state.rpmPID, state.rpmFuzzy, state.setpoint, pid.kp, pid.ki, pid.kd, state.power);
                }
            });
        } else {
            showModal("Peringatan", "Konfigurasi Firebase belum diisi! Mode Hardware tidak akan berfungsi. Silakan ganti API_KEY_ANDA di source code terlebih dahulu.");
        }
    }
}

// --- DATA LOGGING & EXPORT ---
function logData() {
    if (!state.power) return;
    const timestamp = new Date().toLocaleTimeString();
    dataLogBuffer.push({
        time: timestamp,
        sp: state.setpoint,
        pid: state.rpmPID,
        fuzzy: state.rpmFuzzy,
        err: (state.setpoint - state.rpmPID)
    });
}

function exportToCSV() {
    if (dataLogBuffer.length === 0) {
        showModal("Info", "Belum ada data yang direkam. Jalankan sistem terlebih dahulu.");
        return;
    }

    let csvContent = "data:text/csv;charset=utf-8,";
    csvContent += "Timestamp,Setpoint (RPM),PID Response (RPM),Fuzzy Response (RPM),Error\n";

    dataLogBuffer.forEach(row => {
        csvContent += `${row.time},${row.sp},${row.pid},${row.fuzzy},${row.err}\n`;
    });

    const encodedUri = encodeURI(csvContent);
    const link = document.createElement("a");
    link.setAttribute("href", encodedUri);
    link.setAttribute("download", "motor_control_data.csv");
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
}

// --- CONTROLS SYNC ---
function updateParam(type, value) {
    if (state.isSim) {
        if (type === 'setpoint') state.setpoint = parseInt(value);
        if (type === 'kp') pid.kp = parseFloat(value);
        if (type === 'ki') pid.ki = parseFloat(value);
        if (type === 'kd') pid.kd = parseFloat(value);
    } else if (db) {
        const updates = {};
        if (type === 'setpoint') { state.setpoint = parseInt(value); updates['control/setpoint'] = state.setpoint; }
        if (type === 'kp') updates['control/kp'] = parseFloat(value);
        if (type === 'ki') updates['control/ki'] = parseFloat(value);
        if (type === 'kd') updates['control/kd'] = parseFloat(value);
        
        update(ref(db), updates);
    }
    
    const disp = document.getElementById(type === 'setpoint' ? 'val-sp-disp' : 'val-' + type);
    if(disp) disp.innerText = value;
    if(type === 'setpoint') {
        const dispMain = document.getElementById('disp-setpoint-main');
        if(dispMain) dispMain.innerText = value;
    }
}

// --- MODAL SYSTEM ---
function showModal(title, content) {
    const overlay = document.getElementById('modal-overlay');
    const contentEl = document.getElementById('modal-content');
    const titleEl = document.getElementById('modal-title');
    const bodyEl = document.getElementById('modal-body');

    if (titleEl) titleEl.innerText = title;
    if (bodyEl) bodyEl.innerHTML = content;
    if (overlay) overlay.classList.remove('hidden', 'opacity-0');
    if (contentEl) contentEl.classList.remove('scale-95');
    if (window.lucide) window.lucide.createIcons();
}
function closeModal() {
    const overlay = document.getElementById('modal-overlay');
    if (overlay) overlay.classList.add('hidden');
}

// --- 4. INIT & LOOPS ---
document.addEventListener('DOMContentLoaded', () => {
    if (window.lucide) window.lucide.createIcons();
    initMatlabChart(); 
    try { init3D('canvas-container'); } catch (e) { console.error("3D Error:", e); }

    document.querySelectorAll('[data-tab]').forEach(btn => btn.addEventListener('click', () => switchTab(btn.dataset.tab)));
    
    const bindClick = (id, fn) => { const el = document.getElementById(id); if(el) el.addEventListener('click', fn); };
    bindClick('btn-power', togglePower);
    bindClick('btn-pdf', exportToCSV); 
    bindClick('btn-close-modal', closeModal);
    bindClick('btn-close-modal-x', closeModal);
    
    document.getElementById('input-setpoint').addEventListener('input', (e) => updateParam('setpoint', e.target.value));
    document.getElementById('input-kp').addEventListener('input', (e) => updateParam('kp', e.target.value));
    document.getElementById('input-ki').addEventListener('input', (e) => updateParam('ki', e.target.value));
    document.getElementById('input-kd').addEventListener('input', (e) => updateParam('kd', e.target.value));
    
    document.getElementById('mode-toggle').addEventListener('change', handleModeToggle);

    setInterval(controlLoop, dt * 1000); 
    setInterval(logData, 100);           
    requestAnimationFrame(uiLoop);       
});

function controlLoop() {
    if (state.power && state.isSim) {
        pid.updateTunings(document.getElementById('input-kp').value, document.getElementById('input-ki').value, document.getElementById('input-kd').value);
        state.pwmPID = pid.compute(state.setpoint, motorPID.speed);
        state.rpmPID = motorPID.update(state.pwmPID, state.load);

        state.pwmFuzzy = computeFuzzyLogic(state.setpoint, motorFuzzy.speed);
        state.rpmFuzzy = motorFuzzy.update(state.pwmFuzzy, state.load);
    } 
}

function uiLoop() {
    requestAnimationFrame(uiLoop);
    const elErr = document.getElementById('disp-error');
    if (elErr) elErr.innerText = (state.setpoint - state.rpmPID).toFixed(0);
    const elRpm = document.getElementById('disp-rpm');
    if (elRpm) elRpm.innerText = state.rpmPID; 
    const elRpmFuzzy = document.getElementById('disp-rpm-fuzzy-monitor');
    if (elRpmFuzzy) elRpmFuzzy.innerText = state.rpmFuzzy;
    
    updateChartData();
    if(state.isSim) updateVisuals(state.rpmPID, state.rpmFuzzy, state.setpoint, pid.kp, pid.ki, pid.kd, state.power);
}

function initMatlabChart() {
    const canvas = document.getElementById('pidChart');
    if (!canvas) return;
    pidChart = new Chart(canvas.getContext('2d'), {
        type: 'line',
        data: {
            labels: Array(300).fill(''),
            datasets: [
                { label: 'SP', data: Array(300).fill(0), borderColor: '#3b82f6', borderWidth: 1.5, borderDash: [5, 5], pointRadius: 0, tension: 0 },
                { label: 'PID', data: Array(300).fill(0), borderColor: '#fbbf24', borderWidth: 2, pointRadius: 0, tension: 0.2, fill: false },
                { label: 'FZY', data: Array(300).fill(0), borderColor: '#a855f7', borderWidth: 2, pointRadius: 0, borderDash: [2, 2], tension: 0.2 },
                { label: 'Ghost', data: Array(300).fill(null), borderColor: '#475569', borderWidth: 1, pointRadius: 0, hidden: true }
            ]
        },
        options: {
            responsive: true, maintainAspectRatio: false, animation: false,
            scales: { x: { display: false }, y: { min: 0, max: 260, grid: { color: '#334155' } } },
            plugins: { legend: { display: false } }
        }
    });
}

function updateChartData() {
    if (!pidChart) return;
    const ds = pidChart.data.datasets;
    ds.forEach(d => d.data.shift());
    const currentSp = state.power ? state.setpoint : 0;
    const currentPid = state.power ? state.rpmPID : 0;
    const currentFuzzy = state.power ? state.rpmFuzzy : 0;
    ds[0].data.push(currentSp);
    ds[1].data.push(currentPid);
    ds[2].data.push(currentFuzzy);
    ds[3].data.push(null); 
    pidChart.update('none');
}