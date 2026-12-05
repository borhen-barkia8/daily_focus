# Daily Focus

Daily Focus is a personal productivity web app that connects planning, focus, and reflection in one place. You plan your day’s tasks, work through them with a customizable Pomodoro timer, track daily habits, and write short journal reflections tied to what you actually did.

## Features

- **Today view**: One checklist that combines your scheduled tasks and daily habits, plus a weekly habit overview.
- **Task planning**: Add tasks for a specific day and time. Mark tasks done, focus on one, or jump to reflection when finished.
- **Custom Pomodoro timer**: Build your own timer sequence (e.g. 30 min work, 5 min break, 20 min work, 10 min break). The timer auto-advances through segments for the same active task and counts completed work sessions per task.
- **Journal**: See the day’s outcome (tasks done, pomodoros) and write reflections. Entries can be linked to a specific task with a contextual prompt (“How did it go? What did you learn?”).
- **Light/dark theme**: Toggle theme; preference is saved.
- **Persistent data**: State is saved to browser storage and to a server-side `state.json` file, so Docker runs keep your data across restarts/rebuilds.

## Run (one command)

```bash
./run.sh
```

This uses Docker Compose when available (persistent named volume). If Docker isn't available, it builds and starts the local Node server (data in `./data`).

Open http://localhost:3000

## Docker (manual)

```bash
docker compose up --build -d
```

Data is stored in the named Docker volume `daily_focus_data` (file: `state.json`). It survives container restarts/rebuilds. To back it up:

```bash
docker run --rm -v daily_focus_data:/data -v "$PWD":/backup alpine cp /data/state.json /backup/state-backup.json
```

## Dev

```bash
npm install
npm run dev
```

Dev mode uses browser localStorage only (no backend). For the persistent server locally:

```bash
npm run build
npm run start
```
