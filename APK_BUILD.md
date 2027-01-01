# MonthlyCo as an Android app (APK)

Yes — MonthlyCo can be installed on Android as a regular app. It is the **same**
`index.html` / `app.js` / `styles.css` wrapped in a native Android shell with
[Capacitor](https://capacitorjs.com/), so there is no separate mobile codebase
to maintain. The app works offline (the web files are bundled inside the APK);
an internet connection is only needed for GitHub Sync.

## Easiest way: download the prebuilt APK

A GitHub Actions workflow (`.github/workflows/build-android-apk.yml`) builds the
APK automatically whenever the web app changes on `main`:

1. On the GitHub repo, open the **Actions** tab.
2. Open the latest **Build Android APK** run with a green ✓ (or press
   **Run workflow** to build one on demand).
3. Under **Artifacts**, download **MonthlyCo-APK** — a zip containing
   `app-debug.apk`.
4. Unzip it and copy `app-debug.apk` to your phone (USB, WhatsApp, Drive…).
5. Tap the APK to install. Android may ask you to allow installs from that
   source (Files/Chrome) — allow it, then tap **Install**.

MonthlyCo (gold **M** icon) now sits on your home screen like any other app.

### First launch and your existing data

The app starts with its own fresh database (starting January 2027) — it does
not share the browser's storage. To bring your existing data over:

- Open **GitHub Sync** in the app header, paste the same GitHub token you use
  in the browser, press **Connect**, then **Load from GitHub** — or
- Use **Import Data** with a JSON export from the browser version.

After that, press the top **Save** button as usual to sync back to your Gist.
Data typed in the app is saved on the phone automatically, just like the
browser version.

### Updating

Download a newer APK from a newer Actions run and install it over the old one.
Your app data stays in place — no uninstall needed. (The workflow keeps one
stable signing key in its cache so updates are accepted; if that cache is ever
evicted — GitHub clears unused caches after 7 days — Android will ask you to
uninstall first, so Save/Load from GitHub once beforehand.)

## Building it yourself

Prerequisites: Node 20+, JDK 17, and the Android SDK (Android Studio easiest).

```bash
npm ci
npm run stage:www                    # copies the web files into www/
npx cap add android                  # generates the android/ project (once)
npx cap sync android                 # copies www/ into the Android project
python3 -m pip install pillow
python3 scripts/generate-android-icons.py
```

Then either open `android/` in Android Studio → **Build → Build APK(s)**, or
from the command line:

```bash
cd android && ./gradlew assembleDebug
# APK: android/app/build/outputs/apk/debug/app-debug.apk
```

`www/`, `android/` and `node_modules/` are generated output and are
git-ignored; the website itself stays at the repo root for GitHub Pages.
`scripts/prepare-www.mjs` stages the three web files into `www/` because
Capacitor's `webDir` must be its own folder (`capacitor.config.json`).

## Notes

- **Personal installs vs Play Store.** The Actions APK is debug-signed, which
  is fine for installing on your own phone from the file. Publishing to the
  Play Store additionally needs a signed **release AAB** built with your own
  upload keystore — keep that keystore and its passwords secret and backed up
  (losing them means you can never update that Play Store listing). No
  signing key is committed to this repository.
- The app icon (`resources/icon.png`, gold M on the theme's dark background)
  is regenerated at every density by `scripts/generate-android-icons.py`.
