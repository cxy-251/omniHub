/** Ignore suspension gaps, not ordinary 5–60 Hz frames. Playback never changes the integration step. */
export function playbackDelta(delta: number): number {
    return Number.isFinite(delta) ? Math.max(0, Math.min(0.25, delta)) : 0;
}

export class FixedStepClock {
    private accumulator = 0;

    constructor(
        readonly step = 1 / 120,
        readonly maximumSubSteps = 120,
    ) {
        if (!Number.isFinite(step) || step <= 0 || !Number.isInteger(maximumSubSteps) || maximumSubSteps < 1) {
            throw new Error('FixedStepClock requires a positive step and substep count');
        }
    }

    advance(
        frameDelta: number,
        timeScale: number,
        update: (step: number) => void,
    ): number {
        const scaledDelta = playbackDelta(frameDelta)
            * (Number.isFinite(timeScale) ? Math.max(0, timeScale) : 0);
        this.accumulator += scaledDelta;

        let steps = 0;

        while (this.accumulator + this.step * 1e-9 >= this.step && steps < this.maximumSubSteps) {
            update(this.step);
            this.accumulator = Math.max(0, this.accumulator - this.step);
            steps += 1;
        }

        if (steps === this.maximumSubSteps && this.accumulator >= this.step) {
            this.accumulator %= this.step;
        }

        return steps;
    }

    reset(): void {
        this.accumulator = 0;
    }
    capture():{step:number;accumulator:number}{return{step:this.step,accumulator:this.accumulator};}
    restore(value:unknown):void{if(!value||typeof value!=='object'||Array.isArray(value))throw new Error('Invalid fixed-step clock state');
        const fields=Object.getOwnPropertyDescriptors(value),step=fields.step,acc=fields.accumulator;
        if(!step||!acc||!('value'in step)||!('value'in acc)||step.value!==this.step||typeof acc.value!=='number'||!Number.isFinite(acc.value)||acc.value<0||acc.value>=this.step*(1+1e-8))throw new Error('Invalid fixed-step clock state');this.accumulator=acc.value;}
}
