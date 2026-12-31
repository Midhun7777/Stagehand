# Stagehand

A live call sheet for weddings, college festivals and small productions.

Claude writes the cues through MCP. Stagehand keeps them on a link the crew can open, and a person can edit the time, the owner, the note or the status. No AI key runs inside this app. The customer’s own Claude plan does the writing.

This is not a website builder and not an online shop.

## Run it

```bash
npm install
npm run dev
```

Open http://localhost:3000

The demo show is http://localhost:3000/s/lotus-wedding

The MCP endpoint is http://localhost:3000/mcp

The demo sheet is a sample and is labelled that way on the page. It has a **Reset demo** button that puts back the two starting cues and clears anything added during a rehearsal or recording. It cannot be deleted.

Any other show can be removed with **Delete show** on its page, by `DELETE /api/shows/<slug>`, or with the `delete_show` MCP tool. Use this to clear test shows such as `party` before a review or recording.

Limits: 500 shows in total, 200 cues per show.

After a production build, `npm run smoke` starts the built app on a spare port with a temporary data file and checks the MCP server, the JSON API and the pages end to end.

## Connect Claude

Claude’s connectors call the server from the public internet, on HTTPS port 443. `localhost` works only for you, in Claude Code on this machine. Reviewers need the deployed URL.

1. In Claude, open **Customize → Connectors**.
2. Choose **Add → Add custom connector**.
3. Paste `https://YOUR-HOST/mcp` and name it **Stagehand**.
4. Choose **No sign-in**. Keep the transport on Streamable HTTP.
5. Start a chat, open the **+** menu, choose **Connectors**, and turn Stagehand on.
6. Paste the prompt on the homepage. Open the demo show. Change a time yourself.

From Claude Code on a machine that can reach the server:

```bash
claude mcp add --transport http stagehand https://YOUR-HOST/mcp
```

## What to send Volopay

1. The video, 5 minutes or less. Read `PITCH.md` out loud while you record. The script is timed to their five sections.
2. The live app link. If you deploy this folder, the homepage is the link.
3. The MCP link, `https://YOUR-HOST/mcp`, plus the six steps above.
4. The form link from the assignment email.

Before you submit, check the video is under 5:00, the live link opens, and the connector answers in a fresh Claude chat.

## Deploy

Any host that runs Node 22 and keeps a writable disk will do. `data/db.json` is the whole database. `RENDER_EXTERNAL_URL` and `APP_URL` are both honoured, so links returned by Claude use the public origin.

### Render, step by step

1. Create an empty repository named `stagehand` on GitHub (no README, no `.gitignore`). This folder is already a git repository with one commit on `main`, so connect and push:

   ```bash
   git remote add origin https://github.com/YOUR-USER/stagehand.git
   git push -u origin main
   ```

   If the folder arrived without `.git`, run `git init`, `git add -A`, `git commit -m "Stagehand"` and `git branch -M main` first.

2. In Render, choose **New → Blueprint**, pick the repository and apply `render.yaml`.
   Or choose **New → Web Service** and set:
   - Build command: `npm install && npm run build`
   - Start command: `npm start`
   - Node version: `22`

3. Wait for the first deploy. Your links are:
   - App: `https://YOUR-SERVICE.onrender.com`
   - MCP: `https://YOUR-SERVICE.onrender.com/mcp`

4. If a host does not send `x-forwarded-proto`, set `APP_URL` to the public `https://…` origin. Render sends the forwarding headers itself, so no variable is needed there.

### Keeping edits

Render’s free instance forgets file changes when it restarts. That is fine for a review: the two demo cues are always there, and Reset demo clears earlier visitors’ changes. For a paid instance, uncomment the `disk` block in `render.yaml` and set `STAGEHAND_DATA_DIR` to `/var/data`; then every edit stays. Railway, Fly.io with a volume, or a small VPS work the same way with `STAGEHAND_DATA_DIR=/path/to/data`.

`data/db.json` ships with two demo cues. To start from a clean sheet after a local recording, press **Reset demo** on the demo page (or `git checkout -- data/db.json` if you have already committed it).
