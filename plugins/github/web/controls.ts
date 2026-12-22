/// <reference lib="dom" />
import type { ComponentType, ReactNode, createElement } from 'react';
import type { ButtonProps, SelectProps, UiKit } from '@riffet/plugin-web';

type Root = { render(node: ReactNode): void; unmount(): void };
type Icon = ComponentType<{ className?: string; 'aria-hidden'?: boolean }>;

type Controls = Required<
  Pick<
    UiKit,
    'Badge' | 'Button' | 'EmptyState' | 'Field' | 'Input' | 'Segmented' | 'SettingsGroup' | 'SettingsRow' | 'Spinner' | 'Switch' | 'Tip'
  >
> & {
  Select: ComponentType<SelectProps & { appearance?: 'heading' | 'field' }>;
  Progress: ComponentType<{ value: number; label: string }>;
  StatusDot: ComponentType<{ tone: 'success' | 'danger' | 'warning' | 'accent' | 'idle'; shape?: 'ring' | 'dot' }>;
  Textarea: ComponentType<{
    id?: string;
    rows?: number;
    value?: string;
    placeholder?: string;
    className?: string;
    onChange?(event: { target: { value: string } }): void;
  }>;
  Checkbox: ComponentType<{ checked: boolean | 'indeterminate'; disabled?: boolean; 'aria-label'?: string; onCheckedChange(value: boolean): void }>;
  UnderlineTabs: ComponentType<{
    options: { label: string; value: string; panelId: string }[];
    value: string;
    onChange(value: string): void;
    ariaLabel: string;
    scrollable?: boolean;
  }>;
  TooltipProvider: ComponentType<{ children: ReactNode }>;
  buttonVariants(props: Pick<ButtonProps, 'size' | 'variant'>): string;
  createElement: typeof createElement;
  createRoot(container: Element): Root;
  IconArrowLeft: Icon;
  IconChevronRight: Icon;
  IconPlus: Icon;
  IconTrash2: Icon;
  IconX: Icon;
};

export const React = (window as Window & { riffetUI?: Controls }).riffetUI!;
