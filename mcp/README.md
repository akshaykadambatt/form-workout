# Form journal MCP server

Connects Claude (desktop app or Claude Code) or Gemini CLI to your Form journal. You can then ask about past workouts, lifts, food, sleep and body weight, and ask it to log food, sleep or measurements for you. It runs on your computer and reads Firestore directly.

## What it can do

| Tool | What it does |
|---|---|
| `journal_overview` | Today, next workout and plans, workout counts, recent sessions, 7-day food and sleep averages, latest weight |
| `list_workouts` | Sessions by date range with sets done, volume and duration |
| `get_workout` | Every exercise and set of one workout |
| `list_exercises`, `exercise_history` | Each lift over time: sets, best set, estimated 1RM, top weight, volume |
| `program_week` | The planned workouts of a program week, with your exercise changes |
| `food_log`, `nutrition_summary` | Food entries, macros and daily totals and averages |
| `body_metrics` | Weight, waist and sleep by date |
| `log_food` | Adds a food entry with the assistant's macro estimate (editable in the app) |
| `log_sleep`, `log_measurement` | Records a night's sleep, or weight and waist |

Workouts are read-only here: log sets in the app. Set `FORM_MCP_READ_ONLY=1` to turn off the three `log_` tools.

Example questions: *"How has my squat moved over the last 2 months?"*, *"What did I eat last week, and was protein on target?"*, *"Did my sleep drop on days my workouts were worse?"*, *"Log 2 dosa and sambar for breakfast."*

## Setup

Requires Node.js 22 or later.

1. Install the server's packages:

   ```sh
   cd mcp
   npm ci
   ```

2. Get a service-account key. In the [Firebase console](https://console.firebase.google.com/project/form-workout-akn6/settings/serviceaccounts/adminsdk), open **Project settings → Service accounts → Generate new private key**. Save the file **outside this repository**, for example `C:\Users\<you>\.form-workout\service-account.json`.

   This key can read and write everything in the Firebase project, so keep it private. Don't commit it, upload it or share it. If it leaks, delete it on the same page.

3. Add the server to your assistant. Use the full path to `server.mjs` and your key, and the Google account you sign in to Form with.

   **Claude desktop app**: edit `%APPDATA%\Claude\claude_desktop_config.json` (Windows) or `~/Library/Application Support/Claude/claude_desktop_config.json` (Mac), then restart Claude:

   ```json
   {
     "mcpServers": {
       "form-journal": {
         "command": "node",
         "args": ["C:/path/to/form-workout/mcp/server.mjs"],
         "env": {
           "FORM_SERVICE_ACCOUNT": "C:/Users/<you>/.form-workout/service-account.json",
           "FORM_OWNER_EMAIL": "<your Google email>"
         }
       }
     }
   }
   ```

   **Claude Code**:

   ```sh
   claude mcp add form-journal --scope user -e FORM_SERVICE_ACCOUNT=C:/Users/<you>/.form-workout/service-account.json -e FORM_OWNER_EMAIL=<your Google email> -- node C:/path/to/form-workout/mcp/server.mjs
   ```

   **Gemini CLI**: add the same `mcpServers` block to `~/.gemini/settings.json`, then run `/mcp` in Gemini CLI to check it's connected.

## Settings

| Variable | Meaning |
|---|---|
| `FORM_SERVICE_ACCOUNT` | Path to the service-account key. `GOOGLE_APPLICATION_CREDENTIALS` also works |
| `FORM_OWNER_EMAIL` | Your Form sign-in email, used to find your journal. Or set `FORM_UID` directly |
| `FORM_PROJECT_ID` | Only needed without a key file (Application Default Credentials) |
| `FORM_MCP_READ_ONLY` | `1` to offer read tools only |

## Notes

- Writes use the same merged Firestore updates as the app, so new entries show up in an open app straight away.
- The Admin SDK bypasses Firestore security rules. Only your machine, with your key, can reach the data this way.
- The Gemini and Claude mobile apps can't start local servers. Using them would need this server hosted online with sign-in, which isn't set up.

## Tests

```sh
npm test
```

The tests use an in-memory journal and never touch Firestore.
