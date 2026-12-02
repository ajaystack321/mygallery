# My Gallery PWA

A local-first, no-AI photo gallery made with HTML, CSS, Bootstrap and JavaScript.

## Features
- Import photos and videos
- IndexedDB local storage
- Photo viewer and favorites
- Albums
- Trash and restore
- Basic photo editor
- Image sharing
- Search and sorting
- PWA installation and offline app shell

## Run locally
Use VS Code Live Server or:
`python -m http.server 8000`

Open http://localhost:8000

## Deploy to GitHub Pages
1. Push this repository to GitHub.
2. Open repository Settings > Pages.
3. Choose Deploy from a branch.
4. Select main and / (root).
5. Save and open the generated URL.

## Notes
- Use HTTPS or localhost for PWA and service worker features.
- Photos are stored in browser IndexedDB on this device.
- Clearing browser site data may delete locally stored photos.
- Browser storage limits and permissions apply.
- Cloud sync and automatic full-device gallery scanning are not included.
