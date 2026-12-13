# Signing the Mac app

Release builds are ad-hoc signed today. macOS then warns that the app is from an unidentified
developer, the Homebrew cask clears the quarantine flag to get past that, and the official
Homebrew cask list won't take the app. Once the app is signed with an Apple Developer ID and
notarised by Apple, it opens like any other app.

The release workflow is ready for this. It signs and notarises as soon as five repository
secrets exist, and keeps building the ad-hoc signed app until then.

## What you need

- A membership of the Apple Developer Program (99 US dollars a year).
- A Mac with Xcode or the Xcode command line tools, to make the certificate.

## Steps

1. In the Apple Developer site, under Certificates, make a **Developer ID Application**
   certificate and install it in Keychain Access on your Mac.
2. In Keychain Access, right-click the certificate, choose Export, and save it as a .p12 file
   with a password.
3. Turn the file into text: `base64 -i certificate.p12 | pbcopy`.
4. At appleid.apple.com, under Sign-In and Security, make an **app-specific password**.
5. Find your **Team ID** under Membership details in the Apple Developer site.
6. In the GitHub repository, under Settings > Secrets and variables > Actions, add:

| Secret | Value |
| --- | --- |
| `MAC_CERT_P12_BASE64` | the text from step 3 |
| `MAC_CERT_PASSWORD` | the .p12 password from step 2 |
| `APPLE_ID` | the email of your Apple developer account |
| `APPLE_APP_SPECIFIC_PASSWORD` | the password from step 4 |
| `APPLE_TEAM_ID` | the Team ID from step 5 |

The next version tag then builds a signed, notarised app. Notarising adds a few minutes to the
build while Apple checks it.

## What changes in a signed build

`build/signed.config.cjs` takes the settings in `package.json` and turns on the hardened runtime,
the entitlements in `build/entitlements.mac.plist` (Electron's JavaScript engine and the built-in
Stockfish need to run generated code) and notarisation.

Once a signed release is out, the `postflight` block in `Casks/scid-studio.rb` that clears the
quarantine flag is no longer needed. Official Homebrew does not accept casks that clear it.
