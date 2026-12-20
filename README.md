# SC Stream Companion

Shows your own Star Citizen telemetry as overlay widgets in OBS: vitals, ship status, quantum travel, a contract tracker, and stats for the current stream. You can also build your own widgets.

Unofficial. Not endorsed or supported by Roberts Space Industries or Cloud Imperium Games. Free, and it must stay free under the Star Citizen Developer Terms (see `licenses/`).

## What it does with your data

- It reads telemetry from the game on this PC and serves the widgets on `127.0.0.1` only.
- Telemetry data is never sent to another computer. Viewers see only what OBS draws into your video.
- It never shows your aUEC balance, CrimeStat, handle or shard. "aUEC this stream" is the change since the app started.
- Location, quantum destination and contract text are off until you turn them on, because they tell viewers where you are.
- It never sends commands to the game.

## Set up

You need [Node.js](https://nodejs.org) 20 or later.

1. Double-click **Start SC Stream Companion.bat**. The first run downloads what the app needs, which takes about a minute.
2. The setup page opens in your browser. The app keeps running in a minimized window.
3. In Star Citizen, open **Options > Comms, FOIP, VR & Head Tracking**, set **Game Telemetry** to **Yes**, and click **Game Telemetry Passphrase** to copy it. Leave **Local Services Access** on **Local Only**.
4. Paste the passphrase into the page and click **Save and connect**.
5. Build your widgets on the page: pick what each one shows, the order, the layout, the colour and the size. For each widget you can also choose when it is on screen, such as only while flying.
6. In OBS, add one **Browser** source with the full-screen URL the page shows, sized to your canvas. Then switch widgets on and drag them into place on the page.

To stop the app, click **Stop the app** at the top of the page. It runs in a minimized window.


## Limits

- The telemetry API can change with any game patch. The schema in `proto/` is from SDK 5.0.4.
- Widgets show nothing while you are in a menu or on a loading screen.

Questions and problems: open an issue on this project's GitHub page.
