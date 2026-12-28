# Killion's Record Shelf

A large-print record collection program for Windows 8, 8.1, 10 and 11.

Version 2 is designed for an 80-year-old collector: large Atkinson Hyperlegible text in three remembered sizes (Standard, Large, Extra large), big buttons with words on them, a tick as well as a colour on every choice, keyboard support with clear focus rings, and screens that rearrange themselves rather than scroll sideways at any text size.

- **My Collection** is the home page: summary cards (records owned, total estimated value, missing picture sleeves, wish list), one big search, a *Show* filter, sorting, grid or list layout, and an optional preview panel. The layout, sort and preview choices are remembered.
- **Add a Record** in three steps (Find, Confirm, Save): search by name, catalog number or barcode (a USB barcode reader works too), check *Is this your record?* with the details side by side, then save with only the details you know. *Enter it myself* takes your own photos of the sleeve and label. Photos can't look a record up by themselves. Adding a record you already have asks first.
- **Record page**: large front and back pictures (click to enlarge), your own photo gallery kept apart from pictures found online, picture sleeve and sleeve condition, record condition in plain words with the standard grade, value, all the details, songs, **My memories** (where I got it, who from, memories) and notes. Nothing changes until *Save changes*, and leaving with unsaved changes asks first.
- **Values**: the online estimate (Discogs) and his own values are kept in separate places. The online part says whether a record price was found and whether the picture sleeve is priced too: when the Discogs listing is for the record with its picture sleeve, the price includes it; otherwise it says plainly that no online price was found for the sleeve (there is no reliable free source that prices sleeves alone). His own values are his listed value, a separate picture sleeve value (his old program's sleeve values are shown), and what he paid; updates never change them. Without a listed value, the total counts the online record price plus his sleeve value. A record with no price says *Not yet valued*, never $0. Totals only count valued records and say how many are not valued yet. Updating never touches your own value, and a failed or empty update keeps the last known value.
- **Collection Value**: totals, coverage, most valuable records, value the unvalued records or update all of them (resumable), print, PDF or spreadsheet.
- **Missing Sleeves** and **Wish List** pages, each printable as a checklist.
- **Safety**: removing a record can be undone for 30 days; a copy of the record list is kept inside the program each day (two weeks); and an **automatic daily backup file (.zip)** with all pictures goes to a folder you choose on the computer. Restoring always keeps a safety copy first. Problems stay on screen until closed.
- **Only his kind of record**: in Settings choose 7-inch singles (45s), 12-inch LPs, 12-inch singles, 10-inch, 78s, any vinyl, or anything.
- **Listen**: each record page finds the full song on the Internet Archive (archive.org: free, no account or key; many 78s and 1950s–60s singles are there, digitized from the original discs) and plays it with a big Play button. When several recordings match, he picks the right one once and it is remembered. Buttons also open the song on YouTube, Spotify, Apple Music or the Internet Archive in the web browser.
- **Import Records** from a CSV (Excel, Google Sheets, Discogs export). Imported records are looked up online in the background, one at a time; it waits while he looks something up himself, retries after a pause if a site is busy, and carries on next time the program opens (Settings → *Looking records up online* turns it off).
- **Pictures**: his own photos always come first; pictures found online go behind them and never replace them. Records that have no sleeve picture yet get one found online in the background too (Settings → *Add sleeve pictures found online*).
- **From the old program**: Billboard peak and chart history (shown on cards and the record page, with filters for chart hits, Top 10 and number ones), his old Excellent/Good/Fair grades, picture sleeve condition, type of music and old values are read out of the imported notes into their own fields. **Read it to me** reads a record aloud.
- Everything is saved on the computer, so it works offline. The internet is only used for look-ups.

---

## Download the installer (easiest)

GitHub builds the installer automatically:

- **Releases** (right-hand side of the repo page): download `Killions-Record-Shelf-Setup-x.x.x.exe` from the latest release. No sign-in needed.
- **Actions** tab: every push to `main` builds a fresh installer. Open the newest run and download **Killions-Record-Shelf-Setup** under *Artifacts* (it comes as a .zip; you must be signed in).

To publish a release: on GitHub open **Releases → Draft a new release**, type a tag such as `v1.0.0` (choose *Create new tag*), and press **Publish release**. About 10 minutes later the installer appears on the release page. For later versions, update `"version"` in `package.json` first.

## 1. Or build the installer yourself (on any Windows 10/11 PC)

1. Install **Node.js LTS** from <https://nodejs.org> (accept the defaults).
2. Unzip this folder somewhere, for example `Documents\record-shelf`.
3. Double-click **`Build-Installer.bat`**.
   The first run downloads the building blocks (a few minutes), runs the self-tests, then builds the installer.
4. When it finishes, the `dist` folder opens with **`Killions-Record-Shelf-Setup-2.3.0.exe`**.

That one installer works on Windows 8, 8.1, 10 and 11, in both 32-bit and 64-bit versions.

To try the program without installing it, double-click **`Try-Without-Installing.bat`**.

## 2. Install it on the record collector's computer

Copy `Killions-Record-Shelf-Setup-2.3.0.exe` over (on a USB stick, for example) and double-click it.
It installs without asking any questions, puts **Killion's Record Shelf** on the desktop and in the Start menu, and opens it.

**"Windows protected your PC"**: Windows shows this for any program that isn't code-signed. Click **More info** and then **Run anyway**.
To avoid the warning, sign the installer with a code-signing certificate. Set `CSC_LINK` (path to the .pfx) and `CSC_KEY_PASSWORD` before running the build, or add `certificateFile` to the `win` section of `package.json`.

## 3. Turn on values (free, about 2 minutes)

1. Make a free account at <https://www.discogs.com>.
2. Go to **Settings → Developers** (<https://www.discogs.com/settings/developers>) and press **Generate new token**.
3. In Killion's Record Shelf, open **Settings**, paste the token under *Record values*, and press **Save**.
4. Press **Test my Discogs key**. It says whether the key works and whether values by condition are turned on.
5. The Discogs key is encrypted with Windows' own data protection (DPAPI), stays on that computer, and is never copied into backups.
6. For values by condition (Like new, Very good, Good, Worn), fill in **Seller Settings** on the Discogs account once (<https://www.discogs.com/settings/seller>). You never have to sell anything.

The app looks for a value in this order, and labels which one it is showing:

1. **Your own valuation**: typed on the record's page. This is the one counted in totals, and updates never change it.
2. **Estimated market value**: Discogs' suggested price for the condition you chose (needs Seller Settings), otherwise the cheapest copy of that pressing for sale, otherwise the cheapest copy of any version. The page says which one it is.

If none exist, the record says *Not yet valued* and why. To check many records, use **Collection Value → Value the records with no value** or **Update every record**.
Each look-up is written to `lookup.log` in the data folder (Settings → *Open the look-up log*), which shows exactly what Discogs answered.

## Importing a list he already has

1. In Excel use **File › Save As › CSV**, or in Google Sheets use **File › Download › CSV**. Put one record on each row.
2. In the app, open **Import Records** and choose the file, or drag it in.
3. Check the column guesses. Any column names work, such as *Artist / Band*, *Album / Title*, *Year*, *Label*, *Cat #*, *Barcode*, *Condition*, *Picture sleeve*, *Notes* and *Price paid*. A Discogs collection export is recognised as it is.
4. Press **Import**. Every row is saved immediately, then looked up one by one for songs, details, sleeve pictures and, if a Discogs key is set, its value.
   - The look-up takes about 4 seconds a record, or about 9 with values. You can keep using the app, or press **Stop for now** and **Continue** another day.
   - Barcodes and catalog numbers give the surest matches. A record that can't be matched for sure keeps what was in the list and is marked **Check this one**. Open it, then press **Find this record online**.
   - Records already on the shelf are skipped.

## Where things are saved

`%APPDATA%\Killion's Record Shelf\`
- `lookup.log`: what each value look-up found, for troubleshooting.
- `records.json`: the collection. A spare copy, `records.json.bak`, is kept automatically.
- `covers\`: the sleeve pictures.

- `Automatic backups\`: a copy of the record list for each of the last 14 days the program was opened.
- `trash` inside `records.json`: removed records, kept 30 days for Undo.

**Automatic backup file:** in **Settings → Automatic backup**, press *Use my Documents folder* (or choose another folder). Once a day, a file called `Killion's Record Shelf backup YYYY-MM-DD.zip` with every record and picture is saved there, and only the newest few are kept. With the portable version on a USB stick, choose a folder on the computer, so the backup survives if the stick is lost; Settings warns if the folder is on the same drive. **Restore from a backup file** brings it all back on any computer.

## Keyboard

- **Tab** / **Shift+Tab**: move between buttons; **Enter** presses one; **Escape** closes a message box
- **Ctrl+F**: jump to the search box; **Ctrl+S**: save the record you are on
- **Ctrl +** / **Ctrl −** / **Ctrl 0**: zoom in, zoom out, reset zoom
- **F5**: refresh the screen
- **F12**: developer tools, for troubleshooting

## For developers

```
npm install        # Electron 22 + electron-builder
npm start          # run it
npm test           # offline tests for look-ups and storage (no internet needed)
npm run dist       # build the NSIS installer (x64 + ia32) into dist\
```

- `main.js`: window, security settings, and the bridge to look-ups and files
- `preload.js`: the small, safe set of functions the screen is allowed to call
- `src/lookup.js`: MusicBrainz search and details, Cover Art Archive, Discogs prices
- `src/store.js`: JSON storage, cover files, encrypted keys, backup and restore
- `src/zip.js`: the small .zip writer and reader for backup files
- `renderer/`: the interface (plain HTML, CSS and JavaScript). `styles.css` holds the design tokens, `components.js` the shared building blocks, `app.js` the screens. The font is Atkinson Hyperlegible (SIL Open Font License, `renderer/fonts/OFL.txt`).
- `test/`: offline tests; `ui.test.js` / `ui-mock.js` click through every workflow in a browser with sample data at 1366×768 and 1920×1080 and with Extra large text; `perf.test.js` times the screens with a real-sized collection

**Why Electron 22:** it is the last Electron version that runs on Windows 7, 8 and 8.1. It no longer gets security updates. That is a small risk for an app that only contacts MusicBrainz, the Cover Art Archive and Discogs, and never shows outside web pages.
If every computer is on Windows 10 or 11, change `"electron"` in `package.json` to a current version and rebuild.

Record details come from MusicBrainz (CC0) and pictures from the Cover Art Archive; values come from the Discogs API. MusicBrainz asks apps to make no more than one request per second, and the app keeps to that.

## Giving it to someone, or moving it to another computer

**The portable version is the easiest.** `Killions-Record-Shelf-Portable.exe` needs no installing, and keeps everything (records, sleeve pictures, settings and the Discogs key) in a folder called *Killion's Record Shelf Data*, right next to the program.

1. Make a folder, for example on a USB stick, and put the portable exe in it.
2. Run it on your own computer and set it up: in **Settings** choose the kind of records (e.g. 7-inch singles), the text size and the Discogs key, then use **Import Records**. Also turn on the **Automatic backup** to a folder on his computer once it is there.
3. Close it and copy the **whole folder** (the exe and the *Data* folder) to the other computer, for example into Documents.
4. On that computer, right-click the exe and choose **Send to › Desktop (create shortcut)**.

**Upgrading the portable version to a new release:**

1. Close Killion's Record Shelf.
2. Download `Killions-Record-Shelf-Portable.exe` from the newest release.
3. Put it in the same folder as the old one, replacing it (choose *Replace the file*). Leave the *Killion's Record Shelf Data* folder alone: that is where everything is kept.
4. Open it as usual. The desktop shortcut keeps working, because the file name never changes.

Records, pictures, settings and the Discogs key all carry over, and newer versions update the saved records by themselves. For peace of mind, press **Settings → Back up now** before upgrading. (Releases before 2.1 put the version number in the file name, such as `…-Portable-2.0.2.exe`. When upgrading from one of those, delete the old exe and make a new desktop shortcut once.)

The portable version takes a few extra seconds to open, because it unpacks itself each time.

**With the installer:** on the first computer go to **Settings › Automatic backup › Back up now**. Install on the other computer, then use **Settings › Restore from a backup file**. Records, pictures and settings come across. The Discogs key has to be pasted in again, because the installed version locks it to the computer it was typed on.

**From ORGANIZE! Your Collection:** see `tools/organize-import/README.md`.
