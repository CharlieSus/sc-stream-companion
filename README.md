# SC Stream Companion

Free OBS overlay widgets driven by your own Star Citizen game telemetry: vitals, ship status, quantum travel, contracts, stream stats, and any widget you care to build yourself.

Everything runs on your PC. Nothing is uploaded, and there is no account.

**[Try the demo in your browser](https://charliesus.github.io/sc-stream-companion/demo/)**

![Every widget, plus seven made in the widget builder](docs/all-widgets.png)

*Screenshots on this page use made-up values on a stand-in background.*

> Unofficial fan project. Not made, endorsed or supported by Roberts Space Industries or Cloud Imperium Games.

## What you get

### A ship panel that reads like a cockpit

Hull, shields, fuel, speed and G-force, with a shield diagram that shows each side of the ship fading and changing color as it takes damage. Ten warning lights sit alongside and light up when you take a hit or a missile locks on.

![Combat](docs/combat.png)

### Vitals that react

Health, blood oxygen and body temperature change color as they get dangerous. Shields lowered for navigation mode are not shown as damage. A line appears when you are intoxicated, and the heartbeat trace runs at your character's heart rate.

![Vitals](docs/vitals-critical.png)

### Widgets that come and go on their own

Tell each widget when to show: on foot, flying, in a turret, during quantum travel, while downed, and more. A widget can also stay hidden until something in it reaches a warning level.

### A builder for your own widgets

Pick from 56 values, put them in any order, and choose a layout: rows with bars, big numbers, dial gauges, or one thin strip for the edge of the screen. Each widget has its own title, size and color, and a large-text option that stays readable on a compressed stream. The layout list only offers what fits the values you picked.

Ship values include a weapon rack (each weapon: powered, ready), power lamps and flight assist lamps. The rack always has four rows, so it keeps one size on every ship: matching weapons share a row.

![Normal and large text](docs/large-text.png)

*The same widget in normal and large text.*

![Widget builder](docs/builder.png)

### One OBS source for everything

Add a single full-screen Browser source, then drag widgets into place on the setup page. They snap to each other and to the edges of the screen, and changes show on stream straight away. If you change how a widget looks and its size changes, it stays lined up with whatever it was snapped to.

One source is enough for most streams. If you want a different arrangement for another OBS scene (say, a busy one for flying and a quiet one for chatting), add more sources on the setup page. Each has its own name, its own address and its own places for the widgets.

![Layout editor](docs/layout.png)

![A whole layout](docs/stream.png)

### Also

- **Stream stats:** contracts completed, times downed, deaths, and aUEC earned since you went live. They carry on if the app restarts within 30 minutes.
- **Save and load your setup:** put your widgets, their places and your look in a file, to back it up or pass a layout to someone else. The file never holds your passphrase or the switches for what viewers may see.
- **Your look:** main color, panel darkness, font, and cut, square or round corners.
- **Optional extras, all off until you tick them:** a damage ghost on bars, a red pulsing frame when something is critical, widgets that slide in from the nearest screen edge, a detailed shield diagram (hit flash, hull percentage, ground vehicle outline), and a heartbeat trace that follows your health and goes flat while you are downed.

## Privacy

- The app reads telemetry from the game on this PC and serves the widgets on `127.0.0.1` only. Other websites and other computers cannot read it.
- Telemetry is never sent anywhere. Viewers see only what OBS draws into your video.
- Your aUEC balance, CrimeStat, handle and server are never sent to a widget. "aUEC this stream" is only the change since you started.
- Location, quantum destination and contract text are off until you switch them on, because they tell viewers where you are. Location is delayed by two minutes by default. The delay helps against stream sniping but does not remove the risk.
- The app only displays information. It never sends commands to the game.
- Your game passphrase is stored only in `config.json` next to the app. Do not share that file.

## Set up

You need Windows, Star Citizen Alpha 5.0 or later, and [Node.js](https://nodejs.org) 20 or later.

1. Download this project (green **Code** button, then **Download ZIP**) and unzip it.
2. Double-click **Start SC Stream Companion.bat**. The first run downloads what the app needs, which takes about a minute. The setup page then opens in your browser, and the app keeps running in a minimized window.
3. In Star Citizen, open **Options > Comms, FOIP, VR & Head Tracking**, set **Game Telemetry** to **Yes**, and click **Game Telemetry Passphrase** to copy it. Leave **Local Services Access** on **Local Only**.
4. Paste the passphrase into the setup page and click **Save and connect**.
5. In OBS, add one **Browser** source with the full-screen address the page shows, sized to your canvas.
6. On the setup page, build your widgets, switch them on, and drag them into place.

To stop the app, click **Stop the app** at the top of the setup page. **Restart the app** next to it stops and starts it again, keeping your settings and stream stats.

## Try it without the game

**In your browser:** [open the demo](https://charliesus.github.io/sc-stream-companion/demo/). It is the real setup page with a made-up game: build widgets, place them, then click buttons such as *Take a hit* or *Quantum travel* and watch them react on a pretend stream. Nothing to install, and your setup there stays in your own browser.

**On your PC:** Double-click **Try the demo.bat**. It plays made-up game data on a loop (on foot, flying, quantum travel, a fight, downed) so you can see every widget and build a layout before you launch Star Citizen. The demo keeps its own settings and its own address, so it can run beside the real app.

## Limits

- The telemetry API can change with any game patch. The schema in `proto/` is from SDK 5.0.4.
- Widgets show nothing while you are in a menu or on a loading screen.
- This is an early version. If a number does not match your in-game HUD, please open an issue and say which value and which ship.

## Change it, fork it, make it yours

You are welcome to modify this however you like. A quick map:

| Where | What |
| --- | --- |
| `src/fields.js` | Every value a widget can show. Add a new one here and it appears in the builder. |
| `src/state.js` | Turns game frames into what the widgets receive, including the privacy switches and stream stats. |
| `src/telemetry.js` | The connection to the game. |
| `src/mock-game.js` | The made-up game that demo mode plays. |
| `src/config.js` | The default settings, and the checks every setting goes through. |
| `src/sim-game.js` | The made-up game behind the browser demo, steered by buttons. Repository only: not in the downloaded zip. |
| `docs/demo/`, `tools/` | The browser demo, and what builds it. Repository only: not in the downloaded zip. Run `node tools/build-demo.js` after changing `web/` or `src/`. |
| `src/index.js` | The local web server and settings. |
| `web/overlay.js`, `web/overlay.css` | How widgets are drawn. |
| `web/index.html` | The setup page. |
| `web/canvas.html` | The full-screen page OBS loads. |

Run it from a terminal with `npm install` and then `npm start`, or `npm run demo` for demo mode.

Two rules come from the Star Citizen Developer Terms, not from this project, and apply to anything built on the telemetry API:

- Telemetry must stay on the player's own device. No relaying it to a server, chat bot or other players.
- Apps that use it must be free.

Read the terms in `licenses/` before you publish a fork.

## License

The code in this project is under the [MIT license](LICENSE): use it, change it, share it.

The files in `proto/` and `licenses/` come from the Star Citizen SDK and stay under the Star Citizen Developer Terms.

Questions and problems: open an issue on this project's GitHub page.
