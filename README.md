# Vial

Clips the last seconds or minutes of your game or desktop, and takes screenshots. For Windows 11,
written in [Blood](https://blood-lang.org).

**[Download the installer](https://github.com/bentsignal/vial/releases/latest/download/Vial-Setup.exe)**

- It records all the time and picks what to record by itself: the game you are playing, or the
  desktop when there is none. There are no modes.
- Hotkeys save the last 10 seconds up to 10 minutes, or take a screenshot. Alt + F6 and Alt + F7 to
  start with; set as many as you like in Settings.
- It also records from start to stop, for as long as you like: with Alt + F8, the button in the window or
  the icon by the clock. You can save clips meanwhile.
- Alt + F5 marks a moment. The clips and recordings that hold it show the mark under the picture, to jump
  to or cut around, and you choose which kinds of marks to see.
- Stream Deck buttons do the same without pressing any keys, and the one that records is red while it does.
  Settings has a button that adds them.
- The history is held in memory, encoded by the graphics card. Nothing is written to the disk until
  you save a clip or start a recording.
- The window with your clips is a separate program, so it uses nothing while it is closed. It plays,
  trims, copies and deletes clips, remembers where you were trimming, and holds the settings.
- Counter-Strike clips show where you got kills and where you died. The game itself reports them, through
  the small file Vial puts in its `cfg` folder; there is a switch for it in Settings.
- Clips are ordinary MP4 files in `Videos\Vial`, in a folder for each game.
- New versions show up as a button in the window.

From a script: `Vial.exe clip 30`, `Vial.exe screenshot`, `Vial.exe record` to start and stop, `Vial.exe mark`, `Vial.exe quit`.
