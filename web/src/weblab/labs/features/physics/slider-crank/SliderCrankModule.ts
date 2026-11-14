import type {
    Pausable,
    Resettable,
    Updatable,
} from '../../../contracts/InteractiveModule';
import type { ViewportSnapshot } from '../../../services/ViewportService';
import { ResponsiveModule } from '../../../templates/ResponsiveModule';
import { MechanicalLinkagesView } from './MechanicalLinkagesView';
import {runtimePerformance} from '../../../animation/PerformanceLedger';
import type { MechanicalLinkageKind } from './SliderCrankTypes';
import {
    SLIDER_CRANK_PARAMETER_SCHEMA,
    SliderCrankViewModel,
} from './SliderCrankViewModel';

const MINIMUM_RENDER_INTERVAL_MS = 14;

export class SliderCrankModule extends ResponsiveModule implements Updatable, Pausable, Resettable {
    protected readonly rootName = 'MechanicalLinkagesModuleRoot';

    private viewModel: SliderCrankViewModel | null = null;
    private view: MechanicalLinkagesView | null = null;
    private lastRenderAt = 0;
    constructor(private readonly initialMechanism?:MechanicalLinkageKind){super();}

    protected onMount(): void {
        const context = this.requireContext();
        this.viewModel = new SliderCrankViewModel(
            context.storage,
            {
                reportError: (error) => context.reportError(error),
            },
        );
        if(this.initialMechanism)this.viewModel.selectMechanism(this.initialMechanism);
        this.view = new MechanicalLinkagesView(
            this.requireRoot(),
            SLIDER_CRANK_PARAMETER_SCHEMA,
            this.viewModel,
            {
                mechanismChanged: (mechanism) => {
                    this.selectMechanism(mechanism);
                },
                parameterChanged: (key) => {
                    if (this.requireViewModel().parameterChanged(key)) {
                        this.renderCurrentState(true);
                    }
                },
                restoreConditions:values=>{this.requireViewModel().restoreConditions(values);this.requireContext().setPaused?.(true);},
                reportError: (error) => context.reportError(error),
            },
            {controlled:this.initialMechanism!==undefined},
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
        if (runtimePerformance.measure('model:mechanical-linkages',()=>this.viewModel?.update(dt))) {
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
        if(this.initialMechanism)viewModel.selectMechanism(this.initialMechanism);
        view.refreshParameterPanel();
        this.renderCurrentState(true);
    }

    protected render(viewport: ViewportSnapshot): void {
        this.requireView().layout(viewport);
        this.renderCurrentState(true);
    }

    private selectMechanism(mechanism: MechanicalLinkageKind): void {
        if (this.requireViewModel().selectMechanism(mechanism)) {
            this.renderCurrentState(true);
        }
    }

    private renderCurrentState(force: boolean): void {
        if (!this.viewModel || !this.view) return;
        const now = Date.now();
        if (!force && now - this.lastRenderAt < MINIMUM_RENDER_INTERVAL_MS) return;
        this.lastRenderAt = now;
        this.view.render(this.viewModel.createViewState());
    }

    private requireViewModel(): SliderCrankViewModel {
        if (!this.viewModel) {
            throw new Error('Mechanical linkages ViewModel is unavailable');
        }
        return this.viewModel;
    }

    private requireView(): MechanicalLinkagesView {
        if (!this.view) {
            throw new Error('Mechanical linkages view is unavailable');
        }
        return this.view;
    }
}
