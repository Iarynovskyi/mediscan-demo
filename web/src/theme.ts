import {
  Button,
  Chip,
  createTheme,
  defaultVariantColorsResolver,
  type CSSVariablesResolver,
  type MantineColorsTuple,
  Radio,
  SegmentedControl,
  Tabs,
  type VariantColorsResolver,
} from '@mantine/core';

const dark: MantineColorsTuple = [
  '#E6EBF1',
  '#C9D1DC',
  '#A0AAB8',
  '#8C96A5',
  '#2A323D',
  '#252D38',
  '#1E2733',
  '#151A21',
  '#121821',
  '#0D1117',
];

export const STEEL = {
  filled: '#4c6d89',
  hover: '#557694',
  deep: '#3d5a73',
  link: '#9dbad3',
  selectedBg: '#22303c',
  onFilled: '#ffffff',
  selectedText: '#bcd2e4',
} as const;

export const SELECTION = {
  dark: { bg: STEEL.filled, fg: '#ffffff', border: '#3a4250' },
  light: { bg: STEEL.deep, fg: '#ffffff', border: '#8b96a5' },
} as const;

const steel: MantineColorsTuple = [
  '#eef4f9',
  '#dce7f0',
  STEEL.selectedText,
  STEEL.link,
  '#7d9db8',
  STEEL.hover,
  STEEL.filled,
  STEEL.deep,
  '#2e4558',
  STEEL.selectedBg,
];

export const MUTED: Record<'red' | 'yellow' | 'orange' | 'green', MantineColorsTuple> = {
  red: [
    '#fbf1f0',
    '#f3dedb',
    '#e7bdb8',
    '#d99a93',
    '#cc7c74',
    '#bd6a62',
    '#a85d56',
    '#924f49',
    '#7b433e',
    '#653833',
  ],
  yellow: [
    '#fbf7ea',
    '#f2ead0',
    '#e5d6a5',
    '#d7c27a',
    '#c4ae68',
    '#b39f5e',
    '#a08a45',
    '#87753b',
    '#6f6031',
    '#584c27',
  ],
  orange: [
    '#fbf3ec',
    '#f2e2d3',
    '#e4c4a7',
    '#d6a67c',
    '#c49068',
    '#b4825e',
    '#a17046',
    '#885f3c',
    '#6f4e32',
    '#573e28',
  ],
  green: [
    '#eef6f1',
    '#d9eae0',
    '#b5d4c2',
    '#8fbea2',
    '#72ac8a',
    '#5f9a77',
    '#53876a',
    '#46735a',
    '#3a604b',
    '#2e4d3c',
  ],
};

const variantColorResolver: VariantColorsResolver = (input) => {
  const base = defaultVariantColorsResolver(input);
  const primary = !input.color || input.color === 'steel' || input.color === input.theme.primaryColor;
  if (input.variant !== 'filled' || !primary) return base;
  return {
    ...base,
    background: STEEL.filled,
    hover: STEEL.hover,
    color: STEEL.onFilled,
    hoverColor: STEEL.onFilled,
  };
};

export const theme = createTheme({
  primaryColor: 'steel',
  primaryShade: { light: 6, dark: 6 },
  colors: { dark, steel, ...MUTED },
  variantColorResolver,
  fontFamily: 'Inter, system-ui, -apple-system, "Segoe UI", sans-serif',
  fontSizes: { xs: '12px', sm: '13px', md: '14px', lg: '16px', xl: '18px' },
  defaultRadius: 'md',
  radius: { xs: '4px', sm: '6px', md: '8px', lg: '10px', xl: '12px' },
  headings: { fontFamily: 'Inter, system-ui, sans-serif', fontWeight: '700' },
  cursorType: 'pointer',
  components: {
    Button: Button.extend({ classNames: { root: 'ms-btn' } }),
    SegmentedControl: SegmentedControl.extend({
      classNames: {
        root: 'ms-seg',
        indicator: 'ms-seg-indicator',
        label: 'ms-seg-label',
        input: 'ms-seg-input',
      },
    }),
    Chip: Chip.extend({ classNames: { label: 'ms-chip', input: 'ms-chip-input' } }),
    Tabs: Tabs.extend({ classNames: { tab: 'ms-tab' } }),
    Radio: Radio.extend({ classNames: { radio: 'ms-radio' } }),
  },
});

const primary = {
  '--mantine-color-steel-filled': STEEL.filled,
  '--mantine-color-steel-filled-hover': STEEL.hover,
  '--mantine-primary-color-filled': STEEL.filled,
  '--mantine-primary-color-filled-hover': STEEL.hover,
  '--mantine-primary-color-contrast': STEEL.onFilled,
};

export const cssVariablesResolver: CSSVariablesResolver = () => ({
  variables: {},
  light: {
    ...primary,
    '--mantine-color-body': '#F5F7FA',
    '--mantine-color-dimmed': '#5B6676',
    '--mantine-color-anchor': STEEL.deep,
    '--mantine-color-disabled': '#e3e7ec',
    '--mantine-color-disabled-color': '#7d8693',
    '--mantine-color-disabled-border': '#d3d9e0',
  },
  dark: {
    ...primary,
    '--mantine-color-body': '#0D1117',
    '--mantine-color-text': '#E6EBF1',
    '--mantine-color-dimmed': '#A0AAB8',
    '--mantine-color-anchor': STEEL.link,
    '--mantine-color-default': '#151A21',
    '--mantine-color-default-border': '#2A323D',
    '--mantine-color-default-hover': '#1E2733',
    '--mantine-color-disabled': '#232a33',
    '--mantine-color-disabled-color': '#7a8494',
    '--mantine-color-disabled-border': '#2a323d',
  },
});
