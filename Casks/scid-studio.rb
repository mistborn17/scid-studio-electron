cask "scid-studio" do
  arch arm: "arm64", intel: "x64"

  version "1.0.3"
  sha256 arm:   "cba47fa257de16cddb2529ae2bc5cda60e295b3b96cd6cb54907ebeaa1b1c976",
         intel: "e59b5a7201851c3a6eeff9dd8050c2b8c17140f89d7fce285373343f628c5c25"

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
