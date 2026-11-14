import type {
    Pausable,
    Resettable,
    Updatable,
} from '../../../contracts/InteractiveModule';
import type { ViewportSnapshot } from '../../../services/ViewportService';
import { ResponsiveModule } from '../../../templates/ResponsiveModule';
import { DoublePendulumView } from './DoublePendulumView';
import { DoublePendulumViewModel } from './DoublePendulumViewModel';
import {runtimePerformance} from '../../../animation/PerformanceLedger';

const MINIMUM_RENDER_INTERVAL_MS = 14;

export class DoublePendulumModule extends ResponsiveModule implements Updatable, Pausable, Resettable {
    protected readonly rootName = 'DoublePendulumModuleRoot';

    private viewModel: DoublePendulumViewModel | null = null;
    private view: DoublePendulumView | null = null;
    private lastRenderAt = 0;

    protected onMount(): void {
        const context = this.requireContext();
        this.viewModel = new DoublePendulumViewModel(
            context.storage,
            {
                stateChanged: () => this.renderCurrentState(true),
                reportError: (error) => context.reportError(error),
            },
        );
        this.view = new DoublePendulumView(
            this.requireRoot(),
            this.viewModel,
            {
                parameterChanged: (key) => {
                    const vm = this.requireViewModel();
                    if(!['speed','showTrail','observation','selectedBody','showForces'].includes(key))context.setPaused?.(true);
                    if (vm.parameterChanged(key)) this.renderCurrentState(true);
                },
                presetChanged: (index) => {
                    this.requireViewModel().selectPreset(index);
                },
                setPaused:paused=>{if(context.setPaused)context.setPaused(paused);else paused?this.pause():this.resume();},
                reportError: (error) => context.reportError(error),
                refresh:()=>this.renderCurrentState(true),
                restoreConditions:values=>{this.requireViewModel().restoreConditions(values);context.setPaused?.(true);this.renderCurrentState(true);},
            },
        );
    }

    protected onUnmount(): void {
        this.view?.destroy();
        this.view = null;
        this.viewModel?.dispose();
        this.viewModel = null;
        this.lastRenderAt = 0;
    }

    update(dt: number): void {
        if (runtimePerformance.measure('model:double-pendulum',()=>this.viewModel?.update(dt))) {
            this.renderCurrentState(false);
        }
    }

    pause(): void {
        this.viewModel?.pause();
        this.renderCurrentState(true);
    }

    resume(): void {
        this.viewModel?.resume();
        this.renderCurrentState(true);
    }

    reset(): void {
        this.requireViewModel().reset();
        this.renderCurrentState(true);
    }

    protected render(viewport: ViewportSnapshot): void {
        const view = this.requireView();
        view.layout(viewport);
        this.renderCurrentState(true);
    }

    private renderCurrentState(force: boolean): void {
        const viewModel = this.viewModel;
        const view = this.view;
        if (!viewModel || !view) {
            return;
        }
        const now = Date.now();
        if (!force && now - this.lastRenderAt < MINIMUM_RENDER_INTERVAL_MS) {
            return;
        }
        this.lastRenderAt = now;
        view.render(viewModel.createViewState());
    }

    private requireViewModel(): DoublePendulumViewModel {
        if (!this.viewModel) {
            throw new Error('Double pendulum ViewModel is unavailable');
        }
        return this.viewModel;
    }

    private requireView(): DoublePendulumView {
        if (!this.view) {
            throw new Error('Double pendulum View is unavailable');
        }
        return this.view;
    }
}
