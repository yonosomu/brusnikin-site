# Brusnikin Workshop

We built this website during the «Креаторы и кодеры» hackathon in response to Brusnikin Workshop’s brief to rethink the site navigation and prototype a dedicated section for its annual Pitching festival.

Visitors can browse the theatre’s repertoire, find upcoming performances and submit a partnership request. Staff use a private dashboard to review requests and add, reschedule or cancel performances. [Visit the website](https://yonosomu.github.io/brusnikin-site/).

## Architecture

GitHub Pages serves the HTML, CSS and JavaScript frontend. A Python Flask application on an Aeza VPS serves the schedule API and staff dashboard. SQLite stores shows, performances and partnership requests. A systemd timer backs up the database to Backblaze B2 daily.

## Deployment

Pushing to `main` publishes the frontend to GitHub Pages. To deploy the backend to the configured VPS, commit your changes and run the following from the repository root with SSH access to the server.

```sh
./backend/deploy.sh
```

The script deploys the current commit, applies the database schema updates and checks the public schedule API, staff login page and systemd timers.
