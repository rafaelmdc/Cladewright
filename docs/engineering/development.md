# Development

## Play the sample

Install Node.js 20 or newer. From the repository root, run:

```bash
cd frontend
npm ci
npm run dev
```

Open [localhost:5173](http://localhost:5173) and choose Time Attack. The
frontend falls back to the bundled sample when the API is unavailable. Try
`lion`, `brown bear` and `polar bear`. The sample is useful for working on
the game loop and tree. The backend supplies accounts, daily challenges,
leaderboards, and the published packs.

From `frontend/`, run `npm run lint` and `npm run build` before submitting
frontend changes.

## Start the full stack

Install Docker with Compose and the frontend dependencies above. From the
repository root, copy the example environment and set the local Postgres
credentials. Then start Postgres, Django and Vite.

```bash
cp .env.example .env
make dev
```

- Frontend runs at [localhost:5173](http://localhost:5173), with `/api`
  proxied to Django.
- Django runs at [localhost:8000](http://localhost:8000).
- Run `make help` for logs, migrations and shell access. `make dev-down`
  stops the stack.

## Load a playable pack

Build an asset using the [data pipeline](../data/data-pipeline.md) or place a
prebuilt asset under `data/out/`. The backend container mounts that
directory under `/data/out/`. For a Mammalia asset, run:

```bash
make seed ASSET=/data/out/mammalia.json
```

To rebuild a published pack, use the commands and scope settings in
[Pipeline jobs](../data/pipeline-jobs.md). The pipeline installs separately from
the serving app and depends on a pinned Braidworks release.

## Run Django directly

Use Python 3.12 or newer and install the serving dependencies in a virtual
environment. Configure `DATABASE_URL` or the `POSTGRES_*` environment
variables for PostgreSQL. With neither set, Django falls back to SQLite,
which skips the PostgreSQL trigram index.

```bash
cd backend
pip install -r requirements.txt
python manage.py migrate
python manage.py runserver
```

The backend layout and boundaries are described in [Architecture](architecture.md).
