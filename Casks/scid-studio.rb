cask "scid-studio" do
  arch arm: "arm64", intel: "x64"

  version "0.1.0"
  sha256 arm:   "50b94f937f6e932f93083ea26dfa153b6c221718b83c521c887102ab12e5091a",
         intel: "2b0a74b3783313d82161428a2371cd3f46c5889db00054645ede274fb66773d8"

  url "https://github.com/mistborn17/scid-studio-electron/releases/download/v#{version}/Scid-Studio-#{version}-#{arch}.dmg"
  name "Scid Studio"
  desc "Fast, modern chess database app built on Scid vs. PC"
  homepage "https://github.com/mistborn17/scid-studio-electron"

  # Electron 44 and later need macOS 13 Ventura or newer.
  depends_on macos: :ventura

  app "Scid Studio.app"

  # The app is not notarised by Apple yet, so clear the download quarantine flag.
  postflight_steps do
    run "/usr/bin/xattr", args: ["-dr", "com.apple.quarantine", "{{appdir}}/Scid Studio.app"], must_succeed: false
  end

  zap trash: [
    "~/Library/Application Support/Scid Studio",
    "~/Library/Preferences/app.scidstudio.desktop.plist",
    "~/Library/Saved Application State/app.scidstudio.desktop.savedState",
  ]
end
