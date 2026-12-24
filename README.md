<h1 align="center">🎄 xmas-gift-chooser</h1>

<p align="center">
  <b>Who unwraps the next present?</b><br>
  A gift draw for Christmas Eve: on the TV, controlled from every phone in the room, without internet.
</p>

<p align="center">
  <a href="https://github.com/robinboettcher/xmas-gift-chooser/actions/workflows/ci.yml"><img src="https://github.com/robinboettcher/xmas-gift-chooser/actions/workflows/ci.yml/badge.svg" alt="CI"></a>
  <a href="https://github.com/robinboettcher/xmas-gift-chooser/releases/latest"><img src="https://img.shields.io/github/v/release/robinboettcher/xmas-gift-chooser?label=release&color=b3263a" alt="Latest release"></a>
  <a href="https://github.com/robinboettcher/xmas-gift-chooser/pkgs/container/xmas-gift-chooser"><img src="https://img.shields.io/badge/image-amd64%20%7C%20arm64-2496ed?logo=docker&logoColor=white" alt="Container image for amd64 and arm64"></a>
  <img src="https://img.shields.io/badge/interface-English%20%7C%20Deutsch-1f7a54" alt="Interface in English and German">
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue.svg" alt="License: MIT"></a>
</p>

<p align="center">
  <a href="#start-it-with-one-command">Start</a> ·
  <a href="#what-it-looks-like">Pictures</a> ·
  <a href="#features">Features</a> ·
  <a href="#quick-start">Quick start</a> ·
  <a href="#how-to-play">How to play</a> ·
  <a href="#game-modes">Game modes</a> ·
  <a href="#the-quiz-question">Quiz</a> ·
  <a href="#troubleshooting">Troubleshooting</a>
</p>

<p align="center">
  <img src="docs/demo.gif" alt="A parcel under the tree is picked, opens with a small show and reveals who unwraps the next present" width="720">
</p>

Every gift is a parcel under the tree, a door of a calendar or a reindeer race on the TV. Opening it reveals a name, and that person unwraps a present, after a quiz question if you like. The app runs on a laptop next to the TV, is controlled from any phone or tablet in the room, and draws fairly: everybody gets exactly their gifts.

## Start it with one command

With Docker:

```sh
docker run -d --name xmas-gift-chooser --restart unless-stopped -p 8080:8080 -v xmas-gift-chooser-data:/app/data --read-only --tmpfs /tmp --cap-drop ALL --security-opt no-new-privileges:true ghcr.io/robinboettcher/xmas-gift-chooser:latest
```

or with [Podman](https://podman.io/):

```sh
podman run -d --name xmas-gift-chooser -p 8080:8080 -v xmas-gift-chooser-data:/app/data --read-only --tmpfs /tmp --cap-drop ALL --security-opt no-new-privileges:true ghcr.io/robinboettcher/xmas-gift-chooser:latest
```

Then open <http://localhost:8080> on the laptop next to the TV. The [quick start](#quick-start) explains the rest, and the [notes on this command](#without-compose) say where your data is kept and how to stop the app.

## Contents

- [What it looks like](#what-it-looks-like)
- [Features](#features)
- [Requirements](#requirements)
- [Quick start](#quick-start): [the image](#the-image) · [with Docker Compose](#with-docker-compose) · [without Compose](#without-compose) · [first steps](#first-steps)
- [Configuration](#configuration)
- [How to play](#how-to-play): [game modes](#game-modes) · [the quiz question](#the-quiz-question) · [without a phone](#without-a-phone)
- [Tips for the evening](#tips-for-the-evening)
- [Troubleshooting](#troubleshooting)
- [Security and privacy](#security-and-privacy)
- [Development](#development)
- [License](#license)

## What it looks like

Three looks for the same draw. They can change in the middle of the evening, and nothing is lost.

<table>
  <tr>
    <td width="33%" align="center">
      <img src="docs/screenshot-calendar.jpg" alt="The calendar on the TV with a few doors already open"><br>
      <b>Doors</b><br>
      The calendar: pick a door, and it shows who is next.
    </td>
    <td width="33%" align="center">
      <img src="docs/screenshot-race.jpg" alt="The reindeer race on the TV: one lane per person, the finish at the right"><br>
      <b>Reindeer race</b><br>
      Everybody's reindeer runs, and the winner unwraps.
    </td>
    <td width="33%" align="center">
      <img src="docs/screenshot-tree.jpg" alt="Parcels under a Christmas tree on the TV, some already opened"><br>
      <b>Under the tree</b><br>
      Pick a parcel: the bow comes off and a name comes out.
    </td>
  </tr>
</table>

<table>
  <tr>
    <td width="28%" align="center">
      <img src="docs/screenshot-reveal.jpg" alt="A door has opened and shows who is next"><br>
      <b>The reveal</b><br>
      Large enough to read from the sofa.
    </td>
    <td width="28%" align="center">
      <img src="docs/screenshot-quiz.jpg" alt="Below the name of the person a quiz question with three answers"><br>
      <b>The quiz question</b><br>
      Optional: a question about Germany before unwrapping.
    </td>
    <td width="28%" align="center">
      <img src="docs/screenshot-setup.jpg" alt="The setup page: every person with a photo and the number of gifts"><br>
      <b>The setup</b><br>
      People, gifts, photos and how to play. No files to edit.
    </td>
    <td width="16%" align="center">
      <img src="docs/screenshot-remote.png" alt="The remote control page on a phone" width="150"><br>
      <b>The remote</b><br>
      In the browser of any phone.
    </td>
  </tr>
</table>

The app speaks English and German. The pictures show the built-in sample data with one photo for each person. The portraits are generated: the people in them do not exist.

## Features

**🎲 A fair draw**

- One door, parcel or race per gift. The person behind it is drawn at the moment it opens.
- Everybody unwraps exactly as many gifts as were entered, and nobody is up twice in a row unless it cannot be avoided.
- Two orders: by chance, or in **rounds**, where everybody has a turn before somebody is up again.
- Somebody is not in the room when their name comes up? **Skip** draws again for somebody else, and the person keeps their gift for later.

**🧠 A quiz question, if you like**

- Whoever is drawn answers a general knowledge question about Germany before unwrapping: three answers, on the TV, the keyboard or any phone.
- More than 200 questions in German and English: geography, history, culture, food, sport, language and Christmas customs. None comes twice in an evening.
- Rather ask about your own family? [Upload your own questions](#your-own-questions) and they are asked instead.
- A right answer earns a star, a wrong one costs nothing. The finale names who collected the most.
- For more at stake: with **No gift** (**Kein Geschenk**) only a right answer unwraps. After a wrong one the gift closes again and waits for a later turn.
- Off by default. Switch it on in the setup or at any time during the evening.

**✨ A small show for every gift**

- Three looks, chosen in the setup and switchable during the evening: the **parcels under the tree**, the calendar with **doors**, and the **reindeer race**.
- Light, particles and sound. Looks and tunes change from gift to gift, the last gift gets a longer moment, and a finale closes the evening.
- Optional photos. With several photos per person, the app shows a different one each time.
- For suspense, nobody sees how many gifts everybody has left. The list is one key away.

**🛋️ Made for the evening**

- Remote control in the browser of any phone or tablet (iOS and Android). Nothing to install, several devices at once.
- Setup inside the app, on the laptop or on the phone.
- Undo at any time, and nothing is lost when the page is reloaded.
- A gift that turns up late gets its own door. People and gift counts can change during the evening, and what is open stays open.
- A break for dinner: the TV shows a calm picture with falling snow until the party continues.
- Readable from the sofa: large type, strong contrast, safe margins for TVs. Tested with up to 60 gifts.
- German and English, and "reduce motion" turns the show into a plain crossfade.

**🔒 Stays at home**

- Runs locally in one hardened container, on Intel/AMD and ARM machines.
- Names and photos never leave your home network. The app loads nothing from the internet.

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
- **Downloaded once.** The first start fetches about 60 MB. After that the app starts without internet.
- **Versions.** `latest` follows `main`. Every release also gets a fixed tag, for example `1.8.0`. Write it instead of `latest` to stay on a version you have tried.

Start it with the one-line command at the [top of this page](#start-it-with-one-command) (notes on it are under [Without Compose](#without-compose)) or with Docker Compose. After either, continue with the [first steps](#first-steps).

### With Docker Compose

1. Install [Docker Desktop](https://www.docker.com/products/docker-desktop/) and start it. It is ready when `docker version` in a terminal lists a client and a server.
2. Get the files, either with Git or as a ZIP file (**Code → Download ZIP** on GitHub, then unpack it; the folder is then called `xmas-gift-chooser-main`). Only `compose.yaml` is needed: it tells Docker which image to fetch, which port to open and where to keep your people and photos.

   ```sh
   git clone https://github.com/robinboettcher/xmas-gift-chooser.git
   cd xmas-gift-chooser
   ```

3. Open a terminal in that folder (Windows 11: right-click the folder → **Open in Terminal**) and start the app:

   ```sh
   docker compose up -d
   ```

   The first start downloads the image, which takes a minute or two. The app then runs in the background and answers at <http://localhost:8080> a few seconds later.

   Linux only: the app runs as user 1000 and needs to own its data folder. Run this once before the first start:

   ```sh
   mkdir -p data && sudo chown 1000:1000 data
   ```

When the evening is over, `docker compose down` stops the app; your people and photos stay in the folder `data`.

If the image cannot be downloaded, Compose builds it from the source code instead. `docker compose up -d --build` always builds it yourself.

### Without Compose

The `docker run` or `podman run` command at the [top of this page](#start-it-with-one-command) starts the app. There is nothing to download by hand, and neither `docker compose` nor `podman compose` has to be installed.

- People, photos, your own quiz questions and the chosen language are kept in the volume `xmas-gift-chooser-data`. No folder has to be prepared, also not on Linux.
- Settings from the [Configuration](#configuration) section are passed with `-e` in front of the image name, for example `-e PUBLIC_HOST=192.168.0.42`.
- `docker stop xmas-gift-chooser` stops the app and `docker start xmas-gift-chooser` starts it again (the same with `podman`).

### First steps

1. On the laptop, open <http://localhost:8080> and switch to full screen (press `F`).
2. Connect a phone or tablet: enter the address of the laptop in the box on the page (see [Finding the address of the laptop](#finding-the-address-of-the-laptop)) and scan the QR code that appears.
3. Enter the people, the number of gifts for each of them and, if you like, photos.
4. Under **How do you play?** (**Wie wird gespielt?**) on the same page, choose the look, the order of the draw and whether a quiz question comes first. Without a choice the gifts lie under the tree, the order is random and there is no question. Everything can still change later, see [Game modes](#game-modes).
5. Press **Start calendar** (**Kalender starten**).

To try it first, press **Load sample data** (**Beispieldaten laden**) on the empty setup page. It fills in six sample people.

### Finding the address of the laptop

Phones cannot reach `localhost`, they need the address of the laptop in your home network.

- Windows: open the command prompt, run `ipconfig` and read the line "IPv4 Address", for example `192.168.0.42`.
- macOS: System Settings → Wi-Fi → Details.
- Linux: `ip -4 addr`.

Type it into the address box on the setup page or under the phone symbol. To keep it for good, set `PUBLIC_HOST` (next section).

### Podman instead of Docker

Everything on this page also works with [Podman](https://podman.io/): write `podman` instead of `docker`. On Windows, Podman needs one extra step before phones can reach the app: [Podman on Windows](docs/podman-on-windows.md).

<details>
<summary>Notes on <code>podman compose</code> and on Podman without root</summary>

`podman compose up -d` only works if a Compose provider such as `podman-compose` is installed. Without one, use the `podman run` command at the [top of this page](#start-it-with-one-command); it needs nothing else.

With `podman compose` on Linux, where Podman usually runs without root, the data folder is handed to the app in Podman's own way, instead of the `sudo chown` from the quick start:

```sh
mkdir -p data && podman unshare chown 1000:1000 data
```

Tested with Podman 4.9 on Linux, with and without root.

</details>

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

People, gift counts, photos and the chosen language live in the folder `data` next to `compose.yaml`. The running game, with its look and order, is stored in the browser of the laptop.

### Language

Every device starts in the language of its browser: German for German browsers, English for all others. As soon as somebody uses the switch (**Deutsch | English** at the top of the setup page, or the last entry in the menu of the remote), that language applies to the TV and to every phone, and it is kept for the next start.

## How to play

The names of buttons are given in English, with the German ones in brackets. The steps describe the parcels under the tree, the look a new evening starts with. In the calendar they are the same with doors (**Türchen**) in place of parcels, and the [reindeer race](#game-modes) needs no picking at all.

1. Somebody picks a parcel. On the phone, tap a parcel and then **Open parcel …** (**Päckchen … öffnen**). A single tap never opens a parcel.
2. The parcel opens on the TV and shows who unwraps a present now. With the [quiz](#the-quiz-question) switched on, a question for that person follows.
3. Press **Next** (**Weiter**). The person who was just drawn picks the next parcel.
4. After the last parcel the app says "Merry Christmas!" ("Frohe Weihnachten!"). **New calendar** (**Neuer Kalender**) starts over with new parcels.

The menu (`···`) on the remote offers a random parcel, undo, the game mode, a break, the list of people, a new calendar, showing the list of gifts and the other language. Undo takes back the last parcel, as often as you like, also while a parcel is opening.

If the person who was drawn is not in the room, press **Skip** (**Aussetzen**) instead of **Next**, or the key `S` or `A`. The parcel is drawn again among the others, and the person keeps the gift for a later one. The button disappears when nobody else has a gift left.

For dinner, choose **Break** (**Pause**): the pause symbol at the top of the TV, the key `P` or the menu of the remote. A calm picture covers the scene until somebody presses **Continue** (**Weiter spielen**). A break starts between two gifts, not while a name is shown.

People, gift counts and photos can be changed during the evening, and what is open stays open. A gift that turns up late gets a new parcel; a gift that was counted twice takes a closed one away. Only removing somebody who already unwrapped a gift, or giving them fewer gifts than they unwrapped, starts a new calendar, after a confirmation.

For suspense, the TV does not show how many gifts everybody has left, so nobody can count along. To see it, show the list of gifts: with the button in the bar at the top of the TV, the key `L` or the menu of the remote. The TV then shows the list at the side and, below a name, how many gifts are left for that person. The button in the top corner of the list hides it again. A new calendar keeps the choice.

### Game modes

The game mode is three switches: how the draw looks, in which order people are drawn, and whether a task comes with the gift. A new evening starts with the first choice of each.

| Switch                                 | Choice                                 | What happens                                                                                                                                     |
| -------------------------------------- | -------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| **Look** (**Darstellung**)             | **Under the tree** (**Unterm Baum**)   | One parcel per gift lies under a Christmas tree. Somebody picks a parcel, the bow comes off, and the name rises out of the box.                  |
|                                        | **Doors** (**Türchen**)                | The calendar: somebody picks a door, and it shows who is next.                                                                                   |
|                                        | **Reindeer race** (**Rentier-Rennen**) | Everybody with a gift left has a reindeer at the start. **Start the race** (**Rennen starten**) sends them off, and whose reindeer wins unwraps. |
| **Order** (**Reihenfolge**)            | **Random** (**Zufall**)                | A free draw. Who has more gifts left is drawn more often, but never twice in a row unless it cannot be avoided.                                  |
|                                        | **Rounds** (**Runden**)                | Everybody has a turn before somebody is up again. Within a round the order is drawn.                                                             |
| **Task** (**Aufgabe**)                 | **None** (**Keine**)                   | Whoever is drawn unwraps right away.                                                                                                             |
|                                        | **Quiz question** (**Quizfrage**)      | Whoever is drawn gets a question first: about Germany, or one of [your own](#your-own-questions).                                                |
| **Wrong answer** (**Falsche Antwort**) | **Costs nothing** (**Kostet nichts**)  | The gift is unwrapped all the same.                                                                                                              |
|                                        | **No gift** (**Kein Geschenk**)        | Only a right answer unwraps, see [A wrong answer: no gift](#a-wrong-answer-no-gift). The switch shows up once the quiz question is on.           |

**Where to choose.** Before the game starts, on the setup page under **How do you play?** (**Wie wird gespielt?**), right below the people. During the evening in the same place, or under **Game mode** (**Spielart**): the flag at the top of the TV, the key `M` or the menu of the remote.

**Changing during the evening.** Nothing is lost. The order and the task change at any time and apply from the next gift. The look changes between two gifts; chosen while a name is on screen, it follows after that gift. What was unwrapped in one look shows up in the others: gifts from a race are open doors in the calendar and open boxes under the tree. A new calendar keeps all three choices.

<details>
<summary>Good to know about rounds, the race and the setup on a phone</summary>

- **Rounds with different gift counts.** The people with the most gifts unwrap the last ones among themselves. If rounds are switched on late, whoever has unwrapped the fewest gifts catches up first.
- **The race is a show.** The winner is drawn fairly before the start, exactly as with a door. Skip, undo, breaks and late gifts work in every look.
- **The game lives in the TV page.** A game mode chosen in the setup on a phone reaches the TV page while it is open on the laptop. If it was closed at that moment, choose again under **Game mode**.

</details>

### The quiz question

With **Quiz question** (**Quizfrage**) switched on, the name comes with a general knowledge question about Germany and three answers.

- **Answering.** Tap an answer on the remote, click it on the TV page or press `1`, `2` or `3`. The first answer counts.
- **Right or wrong.** A right answer earns a star. A wrong one shows the right answer and costs nothing: the gift is unwrapped either way, unless you play with [No gift](#a-wrong-answer-no-gift).
- **No answer.** As long as nobody answered, **Next** reads **Continue without an answer** (**Ohne Antwort weiter**). Nobody has to answer.
- **Stars.** The list of gifts shows the stars of everybody, and the finale names who answered the most questions right.
- **Skip and undo.** Whoever steps in for somebody who is not in the room gets a new question. Undo takes the answer and its star back.
- **The questions.** More than 200, in German and English, about geography, history, culture, food, sport, language and Christmas customs. No question comes twice in an evening, also across several calendars.

#### A wrong answer: no gift

With the quiz question on, a second switch appears below it: **Wrong answer** (**Falsche Antwort**). Set to **No gift** (**Kein Geschenk**), only a right answer unwraps.

- **Wrong or no answer.** The parcel or door closes again, or the race does not count. The person keeps the gift and has another turn later.
- **Who is next.** Whoever missed chooses the next parcel and is not drawn for it, unless nobody else has a gift left. In rounds, a round only ends when everybody in it has unwrapped.
- **A new question every time.** The next gift comes with the next question of the evening, not with the one that was missed.
- **Undo.** After a gift closed again, undo takes back the gift that was unwrapped before it.
- **The end.** The evening only ends when every gift was earned with a right answer. Switch back to **Costs nothing** (**Kostet nichts**) at any time if it takes too long; it applies from the next gift on.

#### Your own questions

Who has a birthday in December, what was the name of the first dog? Instead of the built-in questions the app asks yours. Nothing has to be built or restarted for it.

1. Open the setup (the people symbol on the TV, **Players** (**Mitspieler**) on the remote) and scroll to **Quiz questions** (**Quizfragen**).
2. **Download a template** (**Vorlage herunterladen**) and open it in a spreadsheet or a text editor.
3. Write one question per line: the question, the right answer, then two wrong answers.
4. Save it and choose it with **Upload your own questions** (**Eigene Fragen hochladen**). From the next gift on, your questions are asked.

```text
Who in the family has a birthday in December?;Grandma;Grandpa;Nobody
In which year did we move into this house?;2011;2009;2014
```

- **The file.** A spreadsheet saved as CSV or a plain text file. Semicolons, commas or tabs between the fields all work. A line with headings, empty lines and lines that start with `#` are left out.
- **The right answer** always comes second in the file. On the TV the three answers are mixed.
- **Limits.** Up to 500 questions, 120 characters for a question and 40 for an answer, and three answers that differ. A file with a mistake is not used at all: the page names the lines to fix.
- **Few questions.** With fewer questions than gifts, they come round again once all of them were asked.
- **One language.** Your questions are shown as you wrote them, whatever the language of the interface.
- **Back to the built-in ones.** **Remove your own questions** (**Eigene Fragen entfernen**) in the same place. **Reset everything** (**Alles zurücksetzen**) deletes them too.

The built-in questions are one readable file, [`src/ui/quiz/questions.ts`](src/ui/quiz/questions.ts): the first answer of each entry is the right one.

### Without a phone

If the Wi-Fi gives up, the laptop is enough:

| Input                     | Effect                                   |
| ------------------------- | ---------------------------------------- |
| Click on a door or parcel | opens it                                 |
| Arrow keys                | move the marker                          |
| Digits                    | mark the door or parcel with that number |
| `Enter` or `Space`        | open what is marked, or "Next"           |
| `M`                       | choose the game mode                     |
| `Esc` or `Backspace`      | remove the marker                        |
| `Z` or `R`                | open a random door or parcel             |
| `S` or `A`                | skip: draw again for somebody else       |
| `1`, `2`, `3`             | answer the quiz question                 |
| `P`                       | start or end a break                     |
| `U`                       | undo                                     |
| `F`                       | full screen on and off                   |
| `L`                       | show or hide the list of gifts           |

In a reindeer race there is nothing to mark: `Enter` or `Space` starts the next race.

## Tips for the evening

- Phone or tablet: switch off the automatic screen lock for the evening. Browsers only keep the screen awake on secure connections, which a home network address is not. If the device does lock, the remote shows the current state again as soon as it wakes up.
- Add the remote page to the home screen (share menu → "Add to Home Screen"). It then opens without the address bar.
- Laptop: the TV page keeps the screen on while it is open with `localhost` in a current browser. Plug in the charger and leave the lid open.
- Sound: browsers stay silent until the page was clicked or a key was pressed once. Click anywhere on the TV page after opening it. A gold dot on the speaker symbol means the page still waits for that click.
- Set the TV to a picture mode without overscan ("Just Scan", "1:1" or "PC") if the edges look cut off.
- Do a test round a day before, with the sample data if you like.

## Troubleshooting

<details>
<summary><b>The phone cannot open the page</b></summary>

- The phone symbol on the TV page shows whether a device is connected, and lists what to check if none is.
- Phone and laptop must be in the same network. Guest Wi-Fi often isolates devices from each other; use the normal Wi-Fi.
- Windows asks on the first start whether Docker may accept connections. Allow it for private networks. If you missed the question: Windows Security → Firewall & network protection → Allow an app through firewall → Docker Desktop, "Private" ticked. The network itself must be set to "Private" as well: Settings → Network & internet → Wi-Fi → properties of your network → **Private network**. Windows often files a new Wi-Fi as "Public" and then blocks all visitors.
- Podman on Windows hands the app only to `localhost`, so the page opens on the laptop but not on the phone. Two commands fix that: [Podman on Windows](docs/podman-on-windows.md).
- Check the address: it is the IPv4 address of the laptop, followed by `:8080/remote`.

</details>

<details>
<summary><b>The QR code shows <code>localhost</code></b></summary>

The phone would look for the app on itself. Enter the address of the laptop under the phone symbol, or set `PUBLIC_HOST`.

</details>

<details>
<summary><b>The page only shows <code>forbidden-host</code> when opened by name</b></summary>

For protection against DNS rebinding the app only answers to IP addresses, `localhost` and the name in `PUBLIC_HOST`. Put the name you use into `PUBLIC_HOST`.

</details>

<details>
<summary><b>No sound</b></summary>

Click once on the TV page, check the speaker symbol at the top right and the volume of laptop and TV. With HDMI, the laptop has to send its sound to the TV.

</details>

<details>
<summary><b>The remote says "The TV is not connected" ("Der Fernseher ist nicht verbunden")</b></summary>

The TV page is closed or the laptop is asleep. Open <http://localhost:8080> on the laptop again; the game continues where it stopped.

</details>

<details>
<summary><b>The container keeps restarting on Linux</b></summary>

`docker compose logs` then says that the data folder is not writable. Run `sudo chown -R 1000:1000 data` (rootless Podman: `podman unshare chown -R 1000:1000 data`).

</details>

<details>
<summary><b>Port 8080 is already in use</b></summary>

Set `PORT` in `.env` to a free port, or change the left number of `-p` in the one-line command.

</details>

## Security and privacy

- **Home network only.** The app is made for a network you trust. Never forward its port on your router and never put it on the internet. There is no HTTPS and no user management.
- **PIN.** Without `ACCESS_PIN`, everybody in your Wi-Fi can open and control the calendar. With guests in the Wi-Fi, set a PIN. It is a courtesy lock, not strong protection: the connection is not encrypted.
- **Your data stays with you.** Names and photos are stored only in the folder `data` on your laptop. The app loads nothing from the internet and sends nothing anywhere.
- **Photos lose their metadata.** Every upload is decoded and saved as a new JPEG of at most 1200 × 1200 pixels. Location, camera data and everything else inside the original file is dropped. The original is not kept.
- The container runs without root, with a read-only file system and without Linux capabilities.

Details and how to report a problem: [SECURITY.md](SECURITY.md).

## Development

The app is written in TypeScript and needs Node.js 22 or newer. `npm ci` and `npm run dev` start it from the source code. Commands, the layout of the code and the conventions are in [CONTRIBUTING.md](CONTRIBUTING.md).

## License

[MIT](LICENSE)

Bundled third-party work:

- [GSAP](https://gsap.com/) drives the animations. It is free to use under the [GSAP standard license](https://gsap.com/standard-license), which is not an open source license. Read it before you reuse the bundled code elsewhere.
- The typefaces [Gloock](https://fonts.google.com/specimen/Gloock) (door numbers and initials), [Atkinson Hyperlegible Next](https://www.brailleinstitute.org/freefont/) (headlines and names, chosen for readers with low vision) and [Figtree](https://fonts.google.com/specimen/Figtree) (everything else) are bundled through [Fontsource](https://fontsource.org/) under the SIL Open Font License 1.1.
- All sounds are generated in the browser. The app ships no audio files. The carol tunes are old melodies in the public domain.

<p align="center"><a href="#start-it-with-one-command">↑ Back to the top</a></p>
