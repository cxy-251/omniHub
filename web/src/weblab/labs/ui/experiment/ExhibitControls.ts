import type { Color } from '../../core/cc';
import type { ControlHelp } from './ControlShelfLayout';

export type ExhibitControl = ControlHelp &
  (
    | {
        readonly kind: 'slider';
        readonly id: string;
        readonly label: string;
        readonly value: number;
        readonly min: number;
        readonly max: number;
        readonly digits?: number;
        readonly unit?: string;
        readonly step?: number;
        readonly accent?: Color;
        readonly format?: (value: number) => string;
        onChange(value: number): void;
      }
    | {
        readonly kind: 'toggle';
        readonly id: string;
        readonly label: string;
        readonly value: boolean;
        onChange(value: boolean): void;
      }
    | {
        readonly kind: 'choice';
        readonly id: string;
        readonly label: string;
        readonly value: string;
        readonly options: readonly { readonly value: string; readonly label: string }[];
        readonly optionHints?: Readonly<Record<string, string>>;
        onChange(value: string): void;
      }
    | {
        readonly kind: 'action';
        readonly id: string;
        readonly label: string;
        onPress(): void;
      }
    | {
        readonly kind: 'readout';
        readonly id: string;
        readonly label: string;
        readonly multiline?: boolean;
        readonly lines?: number;
      }
    | {
        readonly kind: 'text';
        readonly id: string;
        readonly label: string;
        readonly value: string;
        readonly maximum?: number;
        onChange(value: string): void;
      }
    | {
        readonly kind: 'note';
        readonly id: string;
        readonly label: string;
        readonly body: string;
      }
  );
