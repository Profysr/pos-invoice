import { createTheme } from '@mantine/core'

export const tokens = {
  accent: '#40556e',
  accentHover: '#354860',
  text: '#2b2b29',
  textDimmed: '#7d7871',
  background: '#efeeeb',
  panel: '#ffffff',
  border: '#e6e3de',
  danger: '#c92a2a',
  success: '#2b8a3e',
  radius: 5
}

// Mantine's stock gray ramp is cold; swapping it here keeps every derived border, hover, placeholder and dimmed label warm without touching call sites.
const warmGray = [
  '#f7f6f4', // 0 — subtle hover backgrounds
  '#f1efec', // 1
  '#e6e3de', // 2 — panel and toolbar borders
  '#dcd8d2', // 3 — fieldset borders
  '#d1ccc5', // 4 — input borders
  '#aaa59d', // 5 — placeholders
  '#7d7871', // 6 — dimmed text
  '#514d47', // 7
  '#37332f', // 8
  '#211f1d' // 9
]

// Shared field label: smaller and heavier than body text so labels group visually with their inputs instead of competing with section headings.
const fieldLabelStyles = {
  fontSize: '0.78rem',
  fontWeight: 600,
  color: tokens.text
}

const theme = createTheme({
  defaultRadius: tokens.radius,
  primaryColor: 'accent',
  primaryShade: 6,
  colors: {
    gray: warmGray,
    accent: [
      '#eef1f4', // 0 — active nav background
      '#dee3e9',
      '#c6ced8',
      '#a7b3c1',
      '#8393a6',
      '#5e7189',
      tokens.accent, // 6 — primary fill
      tokens.accentHover, // 7 — hover fill
      '#2b3b4e',
      '#202c3a'
    ]
  },
  white: tokens.panel,
  black: tokens.text,
  fontFamily: "'Segoe UI', system-ui, -apple-system, 'Helvetica Neue', Arial, sans-serif",
  headings: {
    fontWeight: '600',
    sizes: {
      h1: { fontSize: '1.25rem' },
      h2: { fontSize: '1.05rem' },
      h3: { fontSize: '1.05rem' },
      h4: { fontSize: '0.85rem', fontWeight: '700' }
    }
  },
  spacing: {
    xs: '6px',
    sm: '10px',
    md: '14px',
    lg: '20px',
    xl: '28px'
  },
  components: {
    Button: { defaultProps: { size: 'sm' } },
    TextInput: { defaultProps: { size: 'sm' }, styles: { label: fieldLabelStyles } },
    NumberInput: { defaultProps: { size: 'sm' }, styles: { label: fieldLabelStyles } },
    PasswordInput: { defaultProps: { size: 'sm' }, styles: { label: fieldLabelStyles } },
    Select: { defaultProps: { size: 'sm' }, styles: { label: fieldLabelStyles } },
    Textarea: { defaultProps: { size: 'sm' }, styles: { label: fieldLabelStyles } },
    Checkbox: { defaultProps: { size: 'sm' } },
    Switch: { defaultProps: { size: 'sm' } },
    SegmentedControl: { defaultProps: { size: 'sm' } },
    ActionIcon: { defaultProps: { size: 'sm' } },
    Modal: {
      defaultProps: { size: 560, centered: true, overlayProps: { opacity: 0.45 } }
    },
    Table: { defaultProps: { highlightOnHover: false, verticalSpacing: 'xs' } },
    Paper: { defaultProps: { radius: tokens.radius } }
  }
})

export default theme
