/**
 * Class PIDController
 * Menangani perhitungan Proportional, Integral, Derivative
 */
export class PIDController {
    constructor(kp, ki, kd, dt) {
        this.kp = kp; this.ki = ki; this.kd = kd; this.dt = dt;
        this.integral = 0; this.lastError = 0;
        this.pTerm = 0; this.iTerm = 0; this.dTerm = 0; this.rawOutput = 0;
    }

    compute(setpoint, actual) {
        const error = setpoint - actual;
        this.pTerm = this.kp * error;
        this.integral += error * this.dt;
        
        const safeKi = this.ki === 0 ? 0.1 : this.ki;
        const integralMax = 255 / safeKi;
        if (this.integral > integralMax) this.integral = integralMax;
        if (this.integral < -integralMax) this.integral = -integralMax;

        this.iTerm = this.ki * this.integral;
        this.dTerm = this.kd * ((error - this.lastError) / this.dt);
        this.lastError = error;

        this.rawOutput = this.pTerm + this.iTerm + this.dTerm;
        let output = this.rawOutput;
        if (output > 255) output = 255;
        if (output < 0) output = 0;

        return Math.floor(output);
    }

    reset() {
        this.integral = 0; this.lastError = 0;
        this.pTerm = 0; this.iTerm = 0; this.dTerm = 0; this.rawOutput = 0;
    }

    updateTunings(kp, ki, kd) {
        this.kp = parseFloat(kp); this.ki = parseFloat(ki); this.kd = parseFloat(kd);
    }
}

/**
 * Simulasi Auto-Tune
 */
export async function runAutoTuneSimulation() {
    return new Promise((resolve) => {
        setTimeout(() => {
            resolve({ kp: 2.4, ki: 5.0, kd: 0.05, message: "Auto-Tune Selesai! Parameter diterapkan." });
        }, 3000);
    });
}