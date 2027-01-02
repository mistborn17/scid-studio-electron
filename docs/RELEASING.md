# Making a release

A release is made by pushing a version tag. GitHub builds the Mac app, publishes it on the Releases page and updates the Homebrew cask, with no other steps.

## Steps

1. **Check that main is green.** The latest CI run on main should pass.
2. **Set the version.** Change `version` in `package.json`, for example from 0.3.0 to 0.4.0, and run `npm install` so `package-lock.json` matches.
3. **Write the release notes.** In the README, rename the "What's new since 0.3.0" section to "What's new in 0.4.0". Keep each line about what a person sees, not how the code changed.
4. **Commit and push** to main.
5. **Tag and push the tag:**

   ```sh
   git tag v0.4.0
   git push origin v0.4.0
   ```

6. **Watch the Release workflow** on the Actions tab. The last one took about 10 minutes.

The version in the tag and in `package.json` must match, because the file names of the built app come from `package.json`. The Release workflow checks this first and stops before building if they differ.

## What the Release workflow does

`.github/workflows/release.yml` runs on a GitHub Mac (Apple silicon) for every tag that starts with `v`:

1. Installs the dependencies, which builds Scid's C++ core for Apple silicon.
2. Builds the core again for Intel Macs (`ARCH=x86_64 ARCH_DIR=x64 npm run native`).
3. Runs the tests.
4. Builds the app with electron-builder: a `.dmg` and a `.zip` for each of Apple silicon and Intel. If the Apple signing secrets are set, the app is signed with the Developer ID and notarised; otherwise it is ad-hoc signed. [SIGNING.md](SIGNING.md) explains the secrets.
5. Publishes a GitHub release for the tag with those files, and notes made from the commits since the last release.
6. Runs `scripts/update-cask.mjs` to write the new version and the files' checksums into `Casks/scid-studio.rb`, and commits that to main as "Homebrew cask: Scid Studio 0.4.0".

Because of step 6, pull main after a release before you push anything else.

## After the release

- People with the cask get it with `brew update` and `brew upgrade --cask scid-studio`.
- Check the release page has four files (`arm64` and `x64`, `.dmg` and `.zip`).
- Start a new "What's new since 0.4.0" section in the README for the next changes.

## When something goes wrong

- **The workflow failed before publishing**: fix the problem on main, then delete the tag and push it again on the new commit:

  ```sh
  git tag -d v0.4.0 && git push origin :refs/tags/v0.4.0
  git tag v0.4.0 && git push origin v0.4.0
  ```

- **Build a tag again without changing it**: on the Actions tab, open Release, choose Run workflow, and give the tag, such as `v0.4.0`.
- **The cask commit failed**: run `node scripts/update-cask.mjs 0.4.0 <arm64 .dmg> <x64 .dmg>` with the two downloaded files, and commit `Casks/scid-studio.rb`.

## Linux and Windows

The workflow builds only the Mac app. Linux and Windows builds are made by hand on that system:

```sh
npm run dist:linux   # AppImage in dist/
npm run dist:win     # installer in dist/
```

## Download counts

The Download stats workflow (`.github/workflows/stats.yml`) saves the release download counts every day on the `stats` branch. `npm run downloads` prints them now.
