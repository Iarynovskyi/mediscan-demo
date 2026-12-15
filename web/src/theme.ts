import {
  createTheme,
  defaultVariantColorsResolver,
  type CSSVariablesResolver,
  type MantineColorsTuple,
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
  filled: '#3d5a73',
  hover: '#4c6d89',
  link: '#9dbad3',
  selectedBg: '#22303c',
  onFilled: '#eef4f9',
  selectedText: '#bcd2e4',
} as const;

const steel: MantineColorsTuple = [
  STEEL.onFilled,
  '#dce7f0',
  STEEL.selectedText,
  STEEL.link,
  '#7d9db8',
  '#5f819e',
  STEEL.hover,
  STEEL.filled,
  '#2e4558',
  STEEL.selectedBg,
];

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
  primaryShade: { light: 7, dark: 7 },
  colors: { dark, steel },
  variantColorResolver,
  fontFamily: 'Inter, system-ui, -apple-system, "Segoe UI", sans-serif',
  fontSizes: { xs: '12px', sm: '13px', md: '14px', lg: '16px', xl: '18px' },
  defaultRadius: 'md',
  radius: { xs: '4px', sm: '6px', md: '8px', lg: '10px', xl: '12px' },
  headings: { fontFamily: 'Inter, system-ui, sans-serif', fontWeight: '700' },
  cursorType: 'pointer',
});

const primary = {
  '--mantine-color-steel-filled-hover': STEEL.hover,
  '--mantine-primary-color-contrast': STEEL.onFilled,
};

export const cssVariablesResolver: CSSVariablesResolver = () => ({
  variables: {},
  light: {
    ...primary,
    '--mantine-color-body': '#F5F7FA',
    '--mantine-color-dimmed': '#5B6676',
    '--mantine-color-anchor': STEEL.filled,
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
  },
});
