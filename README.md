# Vial

Clips the last seconds or minutes of your game or desktop, and takes screenshots. For Windows 11,
written in [Blood](https://blood-lang.org).

**[Download the installer](https://github.com/bentsignal/vial/releases/latest/download/Vial-Setup.exe)**

- It records all the time and picks what to record by itself: the game you are playing, or the
  desktop when there is none. There are no modes.
- Stream Deck buttons save the last 10 seconds, 30 seconds, minute or 2 minutes, or take a
  screenshot. Settings has a button that adds them. The menu by the clock does the same.
- The history is held in memory, encoded by the graphics card. Nothing is written to the disk until
  you save a clip.
- The window with your clips is a separate program, so it uses nothing while it is closed. It plays,
  trims, copies and deletes clips, and holds the settings.
- Clips are ordinary MP4 files in `Videos\Vial`, in a folder for each game.
- New versions show up as a button in the window.

From a script: `Vial.exe clip 30`, `Vial.exe screenshot`, `Vial.exe quit`.
