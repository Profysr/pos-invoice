// Input handling for the invoice form.
//
// Mantine merges the props returned by `enhanceGetInputProps` back into the
// very object it hands over, so the original change handler has to be captured
// before the merge — calling `inputProps.onChange` from inside the wrapper
// would call the wrapper itself (infinite recursion).
import { sanitizeMoneyInput, toUpperCardText } from '../../../shared/invoice.js'

// Fields whose value is normalized while it is typed.
export const FIELD_TRANSFORMS = {
  price: sanitizeMoneyInput,
  applicationLabel: toUpperCardText,
  cardType: toUpperCardText
}

// Text inputs hand over an event, selects hand over the value itself.
function rawFieldValue(value) {
  return value && typeof value === 'object' && 'currentTarget' in value
    ? value.currentTarget.value
    : value
}

export function enhanceInputProps({ inputProps, field, form }) {
  const originalOnChange = inputProps.onChange
  const transform = FIELD_TRANSFORMS[field]

  return {
    onChange: (value) => {
      originalOnChange(transform ? transform(rawFieldValue(value)) : value)
      // A field that already shows an error is re-checked on every keystroke
      // so the message clears as soon as the value is fixed.
      if (form.errors[field]) form.validateField(field)
    }
  }
}
