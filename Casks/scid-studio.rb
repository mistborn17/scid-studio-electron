cask "scid-studio" do
  arch arm: "arm64", intel: "x64"

  version "0.2.0"
  sha256 arm:   "5e83e43dcdcb958d43f6a86b92c4f5a3bdf7b6e4dd39d25dc97907459a82b84e",
         intel: "030eec44acacdec0a42cce841fd5c545069356d3b24d1dc7d610d3ed53e2127e"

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
