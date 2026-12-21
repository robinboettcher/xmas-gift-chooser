# xmas-gift-chooser

[![CI](https://github.com/robinboettcher/xmas-gift-chooser/actions/workflows/ci.yml/badge.svg)](https://github.com/robinboettcher/xmas-gift-chooser/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

An advent calendar for Christmas Eve that decides who unwraps the next present: every gift is a door on the TV, and opening a door reveals a name. It runs on a laptop next to the TV, is controlled from any phone or tablet in the room, and works without internet.

**Start it with one command**, with Docker:

```sh
docker run -d --name xmas-gift-chooser --restart unless-stopped -p 8080:8080 -v xmas-gift-chooser-data:/app/data --read-only --tmpfs /tmp --cap-drop ALL --security-opt no-new-privileges:true ghcr.io/robinboettcher/xmas-gift-chooser:latest
```

or with [Podman](https://podman.io/):

```sh
podman run -d --name xmas-gift-chooser -p 8080:8080 -v xmas-gift-chooser-data:/app/data --read-only --tmpfs /tmp --cap-drop ALL --security-opt no-new-privileges:true ghcr.io/robinboettcher/xmas-gift-chooser:latest
```

Then open <http://localhost:8080> on the laptop next to the TV. The [quick start](#quick-start) explains the rest, and the [notes on this command](#without-compose) say where your data is kept and how to stop the app.

![The calendar on the TV with a few doors already open](docs/screenshot-calendar.jpg)

|                          The reveal on the TV                          |                                    The remote on a phone                                    |
| :--------------------------------------------------------------------: | :-----------------------------------------------------------------------------------------: |
| ![A door has opened and shows who is next](docs/screenshot-reveal.jpg) | <img src="docs/screenshot-remote.png" alt="The remote control page on a phone" width="260"> |

The app speaks English and German. The screenshots show the built-in sample data.

**Contents:** [Features](#features) · [Requirements](#requirements) · [Quick start](#quick-start) · [Configuration](#configuration) · [How to play](#how-to-play) · [Tips for the evening](#tips-for-the-evening) · [Troubleshooting](#troubleshooting) · [Security and privacy](#security-and-privacy) · [Development](#development) · [License](#license)

## Features

- One door per gift. Behind each door waits a person, drawn at the moment the door opens.
- Fair draw: everybody unwraps exactly as many gifts as were entered, and nobody is up twice in a row unless it cannot be avoided.
- A small show for every door with light, particles and sound. Four looks take turns, and the sounds change from door to door: knocking, the opening door and a short tune for the name, often the first notes of an old carol. The last door gets a longer moment, and a finale closes the evening.
- Optional photos. With several photos per person, the calendar shows a different one each time.
- Remote control in the browser of any phone or tablet (iOS and Android). Nothing to install, several devices at once.
- Setup inside the app, on the laptop or on the phone. No files to edit.
- German and English. The switch sits at the top of the setup page and in the menu of the remote.
- Undo at any time, and nothing is lost when the page is reloaded.
- A gift that turns up late gets its own door. People and gift counts can change during the evening, and the open doors stay open.
- For more suspense, the list that shows how many gifts everybody has left can be hidden.
- Somebody is not in the room when their name comes up? **Skip** draws the door again for somebody else, and the person keeps their gift for later.
- A break for dinner: the TV shows a calm picture with falling snow until the party continues.
- Readable from the sofa: large type, strong contrast, safe margins for TVs. Tested with up to 60 doors.
- Respects "reduce motion": the show turns into a plain crossfade.
- Runs locally in one hardened Docker container. Names and photos never leave your home network.

## Requirements

- A laptop or PC with [Docker Desktop](https://www.docker.com/products/docker-desktop/) (or Docker Engine with the Compose plugin, or [Podman](https://podman.io/)), connected to the TV, for example with an HDMI cable
  - On a company laptop: Docker Desktop is free for private use, but larger companies need a paid subscription for it (see the [Docker terms](https://www.docker.com/pricing/)). Podman is free for everybody.
- A current browser on that laptop (Chrome, Edge, Firefox or Safari)
- A phone or tablet in the same Wi-Fi as the laptop
- Internet access once, to download the app. The evening itself works offline.

## Quick start

### The image

The app comes as a ready-made image. Nothing has to be built, and apart from Docker nothing has to be installed.

```text
ghcr.io/robinboettcher/xmas-gift-chooser:latest
```

- **Public.** The image lives in the GitHub Container Registry. No account and no `docker login` are needed.
- **For most machines.** The CI of this repository builds it from `main` for Intel/AMD machines (`amd64`) and for ARM machines such as Macs with Apple silicon or a Raspberry Pi (`arm64`), after all tests and scans have passed. Docker picks the right one by itself.
- **Downloaded once.** The first start fetches about 70 MB. After that the app starts without internet.
- **Versions.** `latest` follows `main`. Every release also gets a fixed tag, for example `1.2.0`. Write it instead of `latest` to stay on a version you have tried.

Two things have to be there before the first start:

1. **Docker.** Install [Docker Desktop](https://www.docker.com/products/docker-desktop/) and start it. It is ready when `docker version` in a terminal lists a client and a server.
2. **The file `compose.yaml`**, if you start with Compose. It tells Docker which image to fetch, which port to open and where to keep your people and photos. You get it with the rest of this repository (step 2 below); the single file in an empty folder is enough too.

Then one command, run in the folder with `compose.yaml`, fetches the image and starts the app:

```sh
docker compose up -d
```

It reads `compose.yaml`, downloads the image if it is not on the machine yet, creates the container `xmas-gift-chooser` and starts it in the background (`-d`). The app answers at <http://localhost:8080> a few seconds later, and `docker compose ps` shows `healthy` after about half a minute.

The same steps in detail follow under [With Docker Compose](#with-docker-compose). To start without `compose.yaml`, the command at the [top of this page](#xmas-gift-chooser) does the same in one line; notes on it are under [Without Compose](#without-compose). After either, continue with the [first steps](#first-steps).

### With Docker Compose

1. Install [Docker Desktop](https://www.docker.com/products/docker-desktop/) and start it.
2. Get the files, either with Git or as a ZIP file (**Code → Download ZIP** on GitHub, then unpack it; the folder is then called `xmas-gift-chooser-main`):

   ```sh
   git clone https://github.com/robinboettcher/xmas-gift-chooser.git
   cd xmas-gift-chooser
   ```

3. Open a terminal in that folder (Windows 11: right-click the folder → **Open in Terminal**) and start the app. The first start downloads the ready-made image, which takes a minute or two.

   ```sh
   docker compose up -d
   ```

   Linux only: the app runs as user 1000 and needs to own its data folder. Run this once before the first start:

   ```sh
   mkdir -p data && sudo chown 1000:1000 data
   ```

When the evening is over, `docker compose down` stops the app; your people and photos stay in the folder `data`.

If the image cannot be downloaded, Compose builds it from the source code instead. `docker compose up -d --build` always builds it yourself.

### Without Compose

The `docker run` or `podman run` command at the [top of this page](#xmas-gift-chooser) starts the app. There is nothing to download by hand, and neither `docker compose` nor `podman compose` has to be installed.

- On Windows, Podman needs one extra step before phones can reach the app: [Podman on Windows](docs/podman-on-windows.md).
- People, photos and the chosen language are kept in the volume `xmas-gift-chooser-data`. No folder has to be prepared, also not on Linux.
- Settings from the [Configuration](#configuration) section are passed with `-e` in front of the image name, for example `-e PUBLIC_HOST=192.168.0.42`.
- `docker stop xmas-gift-chooser` stops the app and `docker start xmas-gift-chooser` starts it again (the same with `podman`).

### First steps

1. On the laptop, open <http://localhost:8080> and switch to full screen (press `F`).
2. Connect a phone or tablet: enter the address of the laptop in the box on the page (see [Finding the address of the laptop](#finding-the-address-of-the-laptop)) and scan the QR code that appears.
3. Enter the people, the number of gifts for each of them and, if you like, photos. Then press **Start calendar** (German: **Kalender starten**).

To try it first, press **Load sample data** (**Beispieldaten laden**) on the empty setup page. It fills in six sample people.

### Finding the address of the laptop

Phones cannot reach `localhost`, they need the address of the laptop in your home network.

- Windows: open the command prompt, run `ipconfig` and read the line "IPv4 Address", for example `192.168.0.42`.
- macOS: System Settings → Wi-Fi → Details.
- Linux: `ip -4 addr`.

Type it into the address box on the setup page or under the phone symbol. To keep it for good, set `PUBLIC_HOST` (next section).

### Podman instead of Docker

Everything on this page also works with [Podman](https://podman.io/): write `podman` instead of `docker`.

`podman compose up -d` only works if a Compose provider such as `podman-compose` is installed. Without one, use the `podman run` command at the [top of this page](#xmas-gift-chooser); it needs nothing else.

With `podman compose` on Linux, where Podman usually runs without root, the data folder is handed to the app in Podman's own way, instead of the `sudo chown` from the quick start:

```sh
mkdir -p data && podman unshare chown 1000:1000 data
```

Tested with Podman 4.9 on Linux, with and without root.

On Windows, Podman needs one extra step before phones can reach the app: [Podman on Windows](docs/podman-on-windows.md).

## Configuration

Everything works without configuration. To change a default, copy `.env.example` to `.env`, edit it and run `docker compose up -d` again. Started [without Compose](#without-compose)? Then pass the variables with `-e` instead, and choose another port with the left number of `-p`, for example `-p 9000:8080`.

```sh
cp .env.example .env
```

| Variable      | Default | Meaning                                                                                                  |
| ------------- | ------- | -------------------------------------------------------------------------------------------------------- |
| `PUBLIC_HOST` | empty   | Address or name of the laptop in your home network. Used for the QR code and accepted as host name.      |
| `ACCESS_PIN`  | empty   | If set, every device has to enter this PIN once. Recommended as soon as guests share your Wi-Fi.         |
| `PORT`        | `8080`  | Port on the laptop. Change it only if 8080 is taken; the address then becomes `http://localhost:<port>`. |

People, gift counts, photos and the chosen language live in the folder `data` next to `compose.yaml`. The running game is stored in the browser of the laptop.

### Language

Every device starts in the language of its browser: German for German browsers, English for all others. As soon as somebody uses the switch (**Deutsch | English** at the top of the setup page, or the last entry in the menu of the remote), that language applies to the TV and to every phone, and it is kept for the next start.

## How to play

The names of buttons are given in English, with the German ones in brackets.

1. Somebody picks a door. On the phone, tap a door and then **Open door …** (**Türchen … öffnen**). A single tap never opens a door.
2. The door opens on the TV and shows who unwraps a present now.
3. Press **Next** (**Weiter**). The person who was just drawn picks the next door.
4. After the last door the calendar says "Merry Christmas!" ("Frohe Weihnachten!"). **New calendar** (**Neuer Kalender**) starts over with new doors.

The menu (`···`) on the remote offers a random door, undo, a break, the list of people, a new calendar, hiding the list of gifts and the other language. Undo takes back the last door, as often as you like, also while a door is opening.

If the person who was drawn is not in the room, press **Skip** (**Aussetzen**) instead of **Next**, on the TV, on the remote or with the key `S` (`A` works too). The door is drawn again among the others, the TV names who sits this one out, and that person keeps the gift for a later door, so in the end everybody still unwraps all their gifts. The button disappears when nobody else has a gift left.

For dinner or any other break, choose **Break** (**Pause**): the pause symbol in the bar at the top of the TV, the key `P` or the menu of the remote. A calm picture covers the calendar, and no door can be opened by accident. **Continue** (**Weiter spielen**) on the TV or the remote ends the break, and so do `Enter`, `Space`, `Esc` and `P`. A break starts between two doors, not while a name is shown.

People, gift counts and photos can be changed during the evening, and the open doors stay open. A gift that turns up late gets a new door at the end of the calendar; a gift that was counted twice takes a closed door away. Only removing somebody who already unwrapped a gift, or giving them fewer gifts than they unwrapped, starts a new calendar, after a confirmation.

For more suspense, hide the list of gifts: with the button in the top corner of the list on the TV, the key `L` or the menu of the remote. The TV then shows neither the list at the side nor how many gifts are left for the person who was just drawn. A button in the bar at the top of the TV brings the list back.

### Without a phone

If the Wi-Fi gives up, the laptop is enough:

| Input                | Effect                          |
| -------------------- | ------------------------------- |
| Click on a door      | opens it                        |
| Arrow keys           | move the marker                 |
| Digits               | mark the door with that number  |
| `Enter` or `Space`   | open the marked door, or "Next" |
| `Esc` or `Backspace` | remove the marker               |
| `Z` or `R`           | open a random door              |
| `S` or `A`           | skip: draw the door again       |
| `P`                  | start or end a break            |
| `U`                  | undo                            |
| `F`                  | full screen on and off          |
| `L`                  | show or hide the list of gifts  |

## Tips for the evening

- Phone or tablet: switch off the automatic screen lock for the evening. Browsers only keep the screen awake on secure connections, which a home network address is not. If the device does lock, the remote shows the current state again as soon as it wakes up.
- Add the remote page to the home screen (share menu → "Add to Home Screen"). It then opens without the address bar.
- Laptop: the TV page keeps the screen on while it is open with `localhost` in a current browser. Plug in the charger and leave the lid open.
- Sound: browsers stay silent until the page was clicked or a key was pressed once. Click anywhere on the TV page after opening it. A gold dot on the speaker symbol means the page still waits for that click.
- Set the TV to a picture mode without overscan ("Just Scan", "1:1" or "PC") if the edges look cut off.
- Do a test round a day before, with the sample data if you like.

## Troubleshooting

**The phone cannot open the page.**

- The phone symbol on the TV page shows whether a device is connected, and lists what to check if none is.
- Phone and laptop must be in the same network. Guest Wi-Fi often isolates devices from each other; use the normal Wi-Fi.
- Windows asks on the first start whether Docker may accept connections. Allow it for private networks. If you missed the question: Windows Security → Firewall & network protection → Allow an app through firewall → Docker Desktop, "Private" ticked. The network itself must be set to "Private" as well: Settings → Network & internet → Wi-Fi → properties of your network → **Private network**. Windows often files a new Wi-Fi as "Public" and then blocks all visitors.
- Podman on Windows hands the app only to `localhost`, so the page opens on the laptop but not on the phone. Two commands fix that: [Podman on Windows](docs/podman-on-windows.md).
- Check the address: it is the IPv4 address of the laptop, followed by `:8080/remote`.

**The QR code shows `localhost`.** The phone would look for the app on itself. Enter the address of the laptop under the phone symbol, or set `PUBLIC_HOST`.

**The page only shows `forbidden-host` when opened by name.** For protection against DNS rebinding the app only answers to IP addresses, `localhost` and the name in `PUBLIC_HOST`. Put the name you use into `PUBLIC_HOST`.

**No sound.** Click once on the TV page, check the speaker symbol at the top right and the volume of laptop and TV. With HDMI, the laptop has to send its sound to the TV.

**The remote says "The TV is not connected" ("Der Fernseher ist nicht verbunden").** The TV page is closed or the laptop is asleep. Open <http://localhost:8080> on the laptop again; the game continues where it stopped.

**The container keeps restarting on Linux.** `docker compose logs` then says that the data folder is not writable. Run `sudo chown -R 1000:1000 data` (rootless Podman: `podman unshare chown -R 1000:1000 data`).

**Port 8080 is already in use.** Set `PORT` in `.env` to a free port.

## Security and privacy

- **Home network only.** The app is made for a network you trust. Never forward its port on your router and never put it on the internet. There is no HTTPS and no user management.
- **PIN.** Without `ACCESS_PIN`, everybody in your Wi-Fi can open and control the calendar. With guests in the Wi-Fi, set a PIN. It is a courtesy lock, not strong protection: the connection is not encrypted.
- **Your data stays with you.** Names and photos are stored only in the folder `data` on your laptop. The app loads nothing from the internet and sends nothing anywhere.
- **Photos lose their metadata.** Every upload is decoded and saved as a new JPEG of at most 1200 × 1200 pixels. Location, camera data and everything else inside the original file is dropped. The original is not kept.
- The container runs without root, with a read-only file system and without Linux capabilities.

Details and how to report a problem: [SECURITY.md](SECURITY.md).

## Development

You need Node.js 22 or newer.

```sh
npm ci
npm run dev
```

`npm run dev` starts the server on port 8080 and Vite on <http://localhost:5173> (TV page) and <http://localhost:5173/remote> (remote).

| Command             | What it does                               |
| ------------------- | ------------------------------------------ |
| `npm test`          | unit and integration tests (Vitest)        |
| `npm run lint`      | ESLint                                     |
| `npm run typecheck` | TypeScript, client and server              |
| `npm run format`    | Prettier                                   |
| `npm run build`     | client into `dist`, server into `build`    |
| `npm start`         | runs the built app like the container does |

```text
src/core      rules of the game: draw, state, storage (no DOM)
src/shared    schemas for config, state and messages, used by client and server
src/net       API client and WebSocket link
src/ui        TV page (display), remote, setup and shared parts
src/ui/i18n   every text of the interface, in German and English
src/styles    design tokens and styles
server        HTTP API, photo store, WebSocket relay, security
```

The TV page owns the game. The server stores people and photos and relays messages between TV and remotes; it never draws.

Commit messages follow [Conventional Commits](https://www.conventionalcommits.org/); a Git hook and the CI check them. More in [CONTRIBUTING.md](CONTRIBUTING.md).

## License

[MIT](LICENSE)

Bundled third-party work:

- [GSAP](https://gsap.com/) drives the animations. It is free to use under the [GSAP standard license](https://gsap.com/standard-license), which is not an open source license. Read it before you reuse the bundled code elsewhere.
- The typefaces [Gloock](https://fonts.google.com/specimen/Gloock) (door numbers and initials), [Atkinson Hyperlegible Next](https://www.brailleinstitute.org/freefont/) (headlines and names, chosen for readers with low vision) and [Figtree](https://fonts.google.com/specimen/Figtree) (everything else) are bundled through [Fontsource](https://fontsource.org/) under the SIL Open Font License 1.1.
- All sounds are generated in the browser. The app ships no audio files. The carol tunes are old melodies in the public domain.
