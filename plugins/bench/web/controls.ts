/// <reference lib="dom" />
import type { ComponentType, ReactNode, createElement } from 'react';
import type { ModelInfo } from '@riffet/contracts';
import type { Target } from '../types.js';
import type { UiKit, ButtonProps, SelectProps } from '@riffet/plugin-web';

// The published v1 SDK types the shared controls. ui.controls supplies them inside this frame.
type Root = { render(node: ReactNode): void; unmount(): void };
type Icon = ComponentType<{ 'aria-hidden'?: boolean }>;
type Controls = Required<
  Pick<UiKit, 'SettingsGroup' | 'SettingsRow' | 'Field' | 'Segmented' | 'Button' | 'Input' | 'Tip' | 'Spinner' | 'Badge'>
> & {
  Select: ComponentType<SelectProps & { appearance?: 'heading' | 'field' }>;
  parseSelection(value: string): { model: string; params: Record<string, string> };
  Progress: ComponentType<{ value: number; label: string }>;
  StatusDot: ComponentType<{ tone: 'success' | 'danger' | 'warning' | 'accent' | 'idle'; shape?: 'ring' | 'dot' }>;
  IconChevronRight: Icon;
  ModelPicker: ComponentType<
    { label: string; value: string; placeholder?: string } & (
      | { targets: Target[]; defaultLabel: string; effort?: string; onChange(id: string, effort?: string): void }
      | { models: ModelInfo[]; onChange(selection: string): void }
    )
  >;
  createElement: typeof createElement;
  createRoot(container: Element): Root;
  buttonVariants(props: Pick<ButtonProps, 'size' | 'variant'>): string;
  TooltipProvider: ComponentType<{ children: ReactNode }>;
  SettingsLinkRow: ComponentType<{ title: string; value?: string; meta?: ReactNode; onClick(): void }>;
  Checkbox: ComponentType<{ checked: boolean | 'indeterminate'; disabled?: boolean; onCheckedChange(value: boolean): void }>;
  UnderlineTabs: ComponentType<{
    options: { label: string; value: string; panelId: string }[];
    value: string;
    onChange(value: string): void;
    ariaLabel: string;
    scrollable?: boolean;
  }>;
  IconPlus: Icon;
  IconArrowLeft: Icon;
  IconTrash2: Icon;
};
export const React = (window as Window & { riffetUI?: Controls }).riffetUI!;
