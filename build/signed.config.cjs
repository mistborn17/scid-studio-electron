// electron-builder settings for a Mac build signed with an Apple Developer ID and notarised by
// Apple. The release workflow uses this file only when the signing secrets are set (see
// docs/SIGNING.md); otherwise it builds the ad-hoc signed app from package.json.
const base = require('../package.json').build
// Without an identity, electron-builder takes the Developer ID certificate from CSC_LINK.
const { identity, ...mac } = base.mac

module.exports = {
  ...base,
  mac: {
    ...mac,
    hardenedRuntime: true,
    gatekeeperAssess: false,
    entitlements: 'build/entitlements.mac.plist',
    entitlementsInherit: 'build/entitlements.mac.plist',
    // Credentials come from APPLE_ID, APPLE_APP_SPECIFIC_PASSWORD and APPLE_TEAM_ID.
    notarize: true,
  },
}
