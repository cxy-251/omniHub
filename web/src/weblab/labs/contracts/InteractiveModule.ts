import type { Node } from '../core/cc';
import type { AppState } from '../core/AppState';
import type { InputService } from '../services/InputService';
import type { StorageService } from '../services/StorageService';
import type { ViewportSource } from '../services/ViewportService';

export type LabId = 'mathematics' | 'physics' | 'games';
export type CatalogCoverId = string;

export interface CatalogMetadata {
  readonly subtitle: string;
  readonly cover?: CatalogCoverId;
}

export interface LabDefinition {
  readonly id: LabId;
  readonly title: string;
  readonly description: string;
  readonly order: number;
  readonly cover: CatalogCoverId;
}

export type ModuleCategory =
  | 'game'
  | 'simulation'
  | 'physics'
  | 'mathematics'
  | 'generative'
  | 'shader'
  | 'music'
  | 'tool'
  | 'system';

export type ModuleCapability =
  | 'pause'
  | 'reset'
  | 'settings'
  | 'fullscreen'
  | 'save-state';

export type ModuleStatus = 'ready' | 'prototype';

export interface ModuleGuide {
  readonly title: string;
  readonly genre: string;
  readonly goal: string;
  readonly controls: string;
  readonly strategy: string;
}

export interface ModuleContext {
  readonly host: Node;
  readonly moduleId: string;
  readonly guide?: ModuleGuide;
  readonly viewport: ViewportSource;
  readonly storage: StorageService;
  readonly input: InputService;
  readonly appState: AppState;
  open(moduleId: string): Promise<void>;
  openLab(labId: LabId, collectionId?: string): Promise<void>;
  back(): Promise<void>;
  home(): Promise<void>;
  setPaused?(paused: boolean): void;
  reportError(error: unknown): void;
}

export interface InteractiveModule {
  mount(context: ModuleContext): void | Promise<void>;
  unmount(): void | Promise<void>;
}

export interface Updatable {
  update(dt: number): void;
}

export interface Pausable {
  pause(): void;
  resume(): void;
}

export interface Resettable {
  reset(): void;
}

export interface ModuleDefinition {
  readonly id: string;
  readonly title: string;
  readonly description: string;
  readonly category: ModuleCategory;
  readonly labId?: LabId;
  readonly catalog?: CatalogMetadata;
  readonly order?: number;
  readonly status?: ModuleStatus;
  readonly capabilities?: readonly ModuleCapability[];
  readonly tags?: readonly string[];
  readonly guide?: ModuleGuide;
  create(): InteractiveModule;
}

export interface VisibleModuleDefinition extends ModuleDefinition {
  readonly labId: LabId;
  readonly catalog: CatalogMetadata;
}

export interface LabManifest {
  readonly definition: LabDefinition;
  readonly modules: readonly VisibleModuleDefinition[];
}

export function isUpdatable(module: unknown): module is Updatable {
  return typeof module === 'object' && module !== null && typeof (module as Updatable).update === 'function';
}

export function isPausable(module: unknown): module is Pausable {
  return (
    typeof module === 'object' &&
    module !== null &&
    typeof (module as Pausable).pause === 'function' &&
    typeof (module as Pausable).resume === 'function'
  );
}

export function isResettable(module: unknown): module is Resettable {
  return typeof module === 'object' && module !== null && typeof (module as Resettable).reset === 'function';
}
