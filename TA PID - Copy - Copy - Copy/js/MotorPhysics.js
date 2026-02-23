/**
 * Class MotorPlant
 * Mensimulasikan inersia dan beban motor DC
 */
export class MotorPlant {
    constructor(dt) {
        this.speed = 0;
        this.dt = dt;
    }

    update(pwmInput, loadPercent) {
        // Beban Eksternal (Load Disturbance)
        const loadFactor = loadPercent * 2.0;
        
        // Torsi Motor = Input PWM dikurangi Beban
        let torque = pwmInput - loadFactor;
        if (torque < 0) torque = 0;

        // Friction/Back-EMF Constant: 0.9 
        const friction = this.speed * 0.9; 

        // Hukum Newton: Percepatan ~ Torsi - Gesekan
        const acceleration = (torque - friction) * this.dt * 2.5;
        
        this.speed += acceleration;
        
        return Math.floor(Math.max(0, this.speed));
    }
}