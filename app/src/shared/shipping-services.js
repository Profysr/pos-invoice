// Shipping services offered in the receipt template.
// Add or remove entries here when the client ships with different services.
export const SHIPPING_SERVICES = ['Priority Mail', 'USPS Grnd Advtg', 'Prepaid Mail']

export const DEFAULT_SHIPPING_SERVICE = SHIPPING_SERVICES[0] // 'Priority Mail'

// Prepaid shipments are paid up front, so the receipt always shows a $0.00 price.
export const PREPAID_SERVICE = 'Prepaid Mail'
