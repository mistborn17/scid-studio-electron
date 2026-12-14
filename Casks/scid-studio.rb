cask "scid-studio" do
  arch arm: "arm64", intel: "x64"

  version "0.3.0"
  sha256 arm:   "e03b5394b012790afa9b360d3182c2f7a6bd73673a724a6c566289bed5431fa9",
         intel: "4b887bd558760d903296f015c165c990cdd15a0ec692cb2a6f7685f2becbb9ca"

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
