import type { Pausable, Resettable, Updatable } from '../../../contracts/InteractiveModule';
import type { ViewportSnapshot } from '../../../services/ViewportService';
import { ResponsiveModule } from '../../../templates/ResponsiveModule';
import { LorenzAttractorView } from './LorenzAttractorView';
import {runtimePerformance} from '../../../animation/PerformanceLedger';
import {
    LORENZ_ATTRACTOR_PARAMETER_SCHEMA,
    LorenzAttractorViewModel,
} from './LorenzAttractorViewModel';

const MINIMUM_RENDER_INTERVAL_MS = 14;

export class LorenzAttractorModule extends ResponsiveModule implements Updatable, Pausable, Resettable {
    protected readonly rootName = 'LorenzAttractorModuleRoot';
    private viewModel: LorenzAttractorViewModel | null = null;
    private view: LorenzAttractorView | null = null;
    private lastRenderAt = 0;

    protected onMount(): void {
        const context = this.requireContext();
        this.viewModel = new LorenzAttractorViewModel(context.storage, {
            stateChanged: () => this.renderCurrentState(true),
            reportError: (error) => context.reportError(error),
        });
        this.view = new LorenzAttractorView(
            this.requireRoot(),
            LORENZ_ATTRACTOR_PARAMETER_SCHEMA,
            this.viewModel,
            {
                parameterChanged: (key) => {
                    if (this.requireViewModel().parameterChanged(key)) {
                        this.renderCurrentState(true);
                    }
                },
                reportError: (error) => context.reportError(error),
                refresh:()=>this.renderCurrentState(true),
                restoreConditions:values=>{this.requireViewModel().restoreConditions(values);context.setPaused?.(true);},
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
        if (runtimePerformance.measure('model:lorenz-attractor',()=>this.viewModel?.update(dt))) {
            this.renderCurrentState(false);
        }
    }

    pause(): void {
        this.viewModel?.pause();
    }

    resume(): void {
        this.viewModel?.resume();
    }

    reset(): void {
        const viewModel = this.requireViewModel();
        const view = this.requireView();
        viewModel.reset();
        view.refreshParameterPanel();
        this.renderCurrentState(true);
    }

    protected render(viewport: ViewportSnapshot): void {
        this.requireView().layout(viewport);
        this.renderCurrentState(true);
    }

    private renderCurrentState(force: boolean): void {
        if (!this.viewModel || !this.view) {
            return;
        }
        const now = Date.now();
        if (!force && now - this.lastRenderAt < MINIMUM_RENDER_INTERVAL_MS) {
            return;
        }
        this.lastRenderAt = now;
        this.view.render(this.viewModel.createViewState());
    }

    private requireViewModel(): LorenzAttractorViewModel {
        if (!this.viewModel) {
            throw new Error('Lorenz attractor ViewModel is unavailable');
        }
        return this.viewModel;
    }

    private requireView(): LorenzAttractorView {
        if (!this.view) {
            throw new Error('Lorenz attractor View is unavailable');
        }
        return this.view;
    }
}
