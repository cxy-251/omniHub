/** Original closed-form models, separated from drawing and shared by all observations. */
export function wavePendulum(index: number, time: number, gravity: number) {
    const length = 1.5 + index * 0.085, frequency = Math.sqrt(gravity / length);
    const theta = 0.28 * Math.cos(frequency * time), omega = -0.28 * frequency * Math.sin(frequency * time);
    return { length, frequency, theta, omega };
}

export function coupledOscillators(time: number, coupling: number) {
    const a = 0.8, w1 = Math.sqrt(3), w2 = Math.sqrt(3 + 2 * coupling);
    const x1 = a / 2 * (Math.cos(w1 * time) + Math.cos(w2 * time));
    const x2 = a / 2 * (Math.cos(w1 * time) - Math.cos(w2 * time));
    const v1 = -a / 2 * (w1 * Math.sin(w1 * time) + w2 * Math.sin(w2 * time));
    const v2 = -a / 2 * (w1 * Math.sin(w1 * time) - w2 * Math.sin(w2 * time));
    const couplingEnergy = coupling * (x2 - x1) ** 2 / 2;
    // A stated bookkeeping convention: assign half the coupling spring's energy to each side.
    const e1 = (v1 ** 2 + 3 * x1 ** 2) / 2 + couplingEnergy / 2;
    const e2 = (v2 ** 2 + 3 * x2 ** 2) / 2 + couplingEnergy / 2;
    const transferToFirst = coupling * (x2 - x1) * (v1 + v2) / 2;
    return { x1, x2, v1, v2, w1, w2, e1, e2, energy: e1 + e2, transferToFirst,
        beatPeriod: 2 * Math.PI / (w2 - w1) };
}

export function chainMode(time: number, mode: number) {
    const frequency = 2 * Math.sqrt(12) * Math.sin(mode * Math.PI / 20);
    const basis = Array.from({ length: 11 }, (_, i) => i === 0 || i === 10 ? 0 : Math.sin(mode * Math.PI * i / 10));
    const displacements = basis.map(a => 0.8 * a * Math.cos(frequency * time));
    const velocities = basis.map(a => -0.8 * a * frequency * Math.sin(frequency * time));
    const kinetic = velocities.reduce((sum, v) => sum + v * v / 2, 0);
    const potential = displacements.slice(1).reduce((sum, y, i) => sum + 6 * (y - displacements[i]) ** 2, 0);
    return { frequency, basis, displacements, velocities, kinetic, potential, energy: kinetic + potential };
}

export const drivenNaturalFrequencies = [1.5, 1.9, 2.3, 2.7, 3.1, 3.5] as const;
export function drivenOscillator(time: number, drive: number, natural: number) {
    const forceAmplitude = 0.6, damping = 0.4;
    const amplitude = forceAmplitude / Math.hypot(natural ** 2 - drive ** 2, damping * drive);
    const lag = Math.atan2(damping * drive, natural ** 2 - drive ** 2);
    const phase = drive * time - lag, displacement = amplitude * Math.cos(phase), velocity = -amplitude * drive * Math.sin(phase);
    const force = forceAmplitude * Math.cos(drive * time);
    return { amplitude, lag, phase, displacement, velocity, force,
        inputPower: force * velocity, dissipation: damping * velocity ** 2,
        meanPower: damping * amplitude ** 2 * drive ** 2 / 2,
        energy: (velocity ** 2 + natural ** 2 * displacement ** 2) / 2 };
}
