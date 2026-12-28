# hello-db

A tiny test app. An HTML page where you type a name. A small server saves it in PostgreSQL and shows the list.

```
HTML page  ->  server.js  ->  PostgreSQL
```

The page never touches the database. Only `server.js` has the password, and it reads it from the `DATABASE_URL` setting.

## Run it on your computer

```bash
npm install
DATABASE_URL="postgresql://USER:PASSWORD@localhost:5432/DBNAME" npm start
```

Open http://localhost:3000. Get the connection string from your Caldra project's Database page.

## Deploy it (Coolify)

1. Push this folder to its own GitHub repository (the folder, not the whole Caldra project).
2. In Coolify, add a new application from that repository. Use the **Dockerfile** build.
3. Add a setting named `DATABASE_URL` with your connection string. Do not put it in the code.
4. Set the port to `3000` and deploy.

`/health` returns `{"ok":true}` when the app can reach the database.
