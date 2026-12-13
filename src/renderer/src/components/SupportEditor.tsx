import { studio } from '../api'
import { SUPPORT, upiLink } from '../support'
import { QrCode } from './QrCode'

/** A thank-you page with ways to support the project. */
export function SupportEditor({ support = SUPPORT }: { support?: typeof SUPPORT }) {
  const none = !support.coffeeUrl && !support.upiId
  return (
    <div className="welcome support">
      <h1>Support Scid Studio</h1>
      <p className="dim">Scid Studio is free and open source. If it helps your chess, a small donation keeps it going.</p>
      {none && <p className="dim">Donation details are coming soon.</p>}
      <div className="welcome-cols">
        {support.coffeeUrl && (
          <div>
            <h3>Card or PayPal</h3>
            <p className="dim">Buy the developer a coffee.</p>
            <button className="primary" onClick={() => studio.app.openExternal(support.coffeeUrl)}>☕ Buy me a coffee</button>
          </div>
        )}
        {support.upiId && (
          <div>
            <h3>UPI (India)</h3>
            <p className="dim">Scan with any UPI app.</p>
            <QrCode text={upiLink(support.upiId, support.upiName)} />
            <p className="mono">{support.upiId}</p>
          </div>
        )}
      </div>
      <p className="dim small">Scid Studio is built on Scid vs. PC by Steven Atkinson and the Scid authors, and on Lichess's open source libraries.</p>
    </div>
  )
}
