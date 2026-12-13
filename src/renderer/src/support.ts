/**
 * Donation details for the Support tab. Fill these in; anything left empty is hidden.
 *
 * coffeeUrl: your Buy Me a Coffee or Ko-fi page, e.g. https://www.buymeacoffee.com/yourname or https://ko-fi.com/yourname
 * upiId:     your UPI ID, e.g. yourname@okbank
 * upiName:   the name UPI apps show to the payer
 */
export const SUPPORT = {
  coffeeUrl: '',
  upiId: '',
  upiName: 'Scid Studio'
}

/** The UPI payment link that phone apps open when they scan the QR code. */
export function upiLink(id: string, name: string): string {
  return `upi://pay?${new URLSearchParams({ pa: id, pn: name, cu: 'INR', tn: 'Support Scid Studio' })}`
}
