import assert from 'node:assert/strict'
import test from 'node:test'
import { enhanceInputProps } from '../src/renderer/src/invoice/formEnhancers.js'

// Mantine hands the same props object to enhanceGetInputProps and then merges
// the result back into it. This helper reproduces that, so the test fails with
// a stack overflow when the wrapper calls itself.
function mergeLikeMantine({ field, form, value }) {
  const calls = []
  const payload = {
    value: '',
    onChange: (next) => calls.push(next)
  }
  const enhanced = enhanceInputProps({ inputProps: payload, field, form })
  Object.assign(payload, enhanced)
  payload.onChange(value)
  return calls
}

test('the enhanced change handler does not call itself', () => {
  const form = { errors: {}, validateField: () => {} }
  const calls = mergeLikeMantine({ field: 'senderName', form, value: 'DE MOSS' })

  assert.deepEqual(calls, ['DE MOSS'])
})

test('the price field is sanitized before it reaches the form', () => {
  const form = { errors: {}, validateField: () => {} }
  const calls = mergeLikeMantine({ field: 'price', form, value: '$1,234.567' })

  assert.deepEqual(calls, ['1234.56'])
})

test('card labels are uppercased before they reach the form', () => {
  const form = { errors: {}, validateField: () => {} }
  const calls = mergeLikeMantine({ field: 'cardType', form, value: 'visa' })

  assert.deepEqual(calls, ['VISA'])
})

test('the account number is not touched while it is typed', () => {
  const form = { errors: {}, validateField: () => {} }
  const calls = mergeLikeMantine({ field: 'accountMasked', form, value: '1234567890122786' })

  assert.deepEqual(calls, ['1234567890122786'])
})

test('a field that shows an error is re-validated on every keystroke', () => {
  const validated = []
  const form = {
    errors: { senderZip: 'Sender ZIP must be 5 digits' },
    validateField: (field) => validated.push(field)
  }
  mergeLikeMantine({ field: 'senderZip', form, value: '77036' })

  assert.deepEqual(validated, ['senderZip'])
})
