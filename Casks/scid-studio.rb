cask "scid-studio" do
  arch arm: "arm64", intel: "x64"

  version "0.1.0"
  sha256 :no_check

  url "https://github.com/mistborn17/scid-studio-electron/releases/download/v#{version}/Scid-Studio-#{version}-#{arch}.dmg"
  name "Scid Studio"
  desc "Fast, modern chess database app built on Scid vs. PC"
  homepage "https://github.com/mistborn17/scid-studio-electron"

  depends_on macos: ">= :big_sur"

  app "Scid Studio.app"

  # The app is not notarised by Apple yet, so clear the download quarantine flag.
  postflight do
    system_command "/usr/bin/xattr",
                   args: ["-dr", "com.apple.quarantine", "#{appdir}/Scid Studio.app"]
  end

  zap trash: [
    "~/Library/Application Support/Scid Studio",
    "~/Library/Preferences/app.scidstudio.desktop.plist",
    "~/Library/Saved Application State/app.scidstudio.desktop.savedState",
  ]
end
