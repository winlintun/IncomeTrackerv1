# Income Tracker

A full-stack web application built with Flask and PostgreSQL to help users track their income and expenses. It features user authentication, role-based access control (with a single-admin enforcement), and a responsive UI.

## Features

*   **User Authentication & Profile**: Secure registration, login, forgot/reset password, CSRF protection, rate limiting, profile management, and password change using `Flask-Login` and `Flask-Bcrypt`. Login, registration, forgot-password and reset-password now live inside the Personal Ledger.
*   **Password Reset**: Time-limited (30-minute), single-use reset codes with automatic expired-token pruning and one-click reset-code generation in the Admin Panel (no email dependency).
*   **Personal Ledger (`/dashboard-v2`, default)**: The main product. A Riso Ledger–styled, light/dark dashboard and full CRUD workspace for income, expenses, budgets, jobs, targets and notes — with a **Performance** executive view (income, net profit, margin, momentum, target hit rate and budget signals), interactive 6M/12M/24M charts with tooltips and legends, daily income/expense charts with clickable category and job mixes, a collapsible grouped sidebar, layout-matched skeleton loading, polished empty/error states, responsive mobile layouts and an aggregated `GET /api/dashboard/summary` endpoint. `/` redirects here and `/notes` redirects to the in-app Notes view. See `docs/dashboard-v2.md` for the design system, API contract and implementation plan.
*   **Legacy Console (`/classic`)**: The original single-page dashboard remains available as an admin fallback (Admin console link in the Personal Ledger sidebar) while the remaining admin tools are migrated.
*   **Income & Job Management**: Manage job profiles (hourly rate, daily hours, color) with calendar-based income tracking, work-pace estimation, and quick logging.
*   **Monthly Targets**: Set, track, and delete monthly income targets with visual progress tracking.
*   **Expenses & Monthly Budgets**: Categorized and tagged expense tracking with per-category monthly spending limits and budget alerts.
*   **Notes**: Integrated into `/dashboard-v2?view=notes` with search, pinning, the same light/dark theme and overview previews; the separate classic notes page and assets were removed.
*   **Admin Panel**: System-wide stats, 30-day income trend chart, recent activity, user role management (strict single-admin enforcement), and password reset code generation — accessible via the legacy console at `/classic?view=admin`.
*   **Filtering & Pagination**: Optional `month`, `limit`, and `offset` query parameters (with `X-Total-Count` header) on `/api/income`, `/api/expenses`, and `/api/notes`.
*   **PostgreSQL Database**: Exact `NUMERIC(12, 2)` monetary storage using PostgreSQL and `Flask-SQLAlchemy` (SQLite fallback in development).

## Tech Stack

*   **Backend**: Python, Flask, Flask-SQLAlchemy, Flask-Login, Flask-Bcrypt
*   **Database**: PostgreSQL
*   **Frontend**: HTML, JavaScript, Tailwind CSS (via CDN)
*   **Server**: Gunicorn (for production)

## Local Development Setup

1.  **Clone the repository** (if you haven't already):
    ```bash
    git clone <your-repository-url>
    cd IncomeTrackerv1
    ```

2.  **Create a virtual environment**:
    ```bash
    python -m venv venv
    source venv/bin/activate  # On Windows use: venv\Scripts\activate
    ```

3.  **Install dependencies**:
    ```bash
    pip install -r requirements.txt
    ```

4.  **Environment Variables**:
    Create a `.env` file in the root directory (copy `.env.example` as a starting point) and add your configuration:
    ```env
    SECRET_KEY=your_super_secret_key_here
    # Local PostgreSQL example
    DATABASE_URL=postgresql://user:password@localhost:5432/yourdb
    # Or SQLite in development
    # DATABASE_URL=sqlite:///income_tracker.sqlite
    # FLASK_ENV=development
    ```
    Required settings:
    *   `SECRET_KEY` — **required in production**. The app refuses to start without it unless `FLASK_ENV` or `APP_ENV` is set to `development` (then it falls back to an insecure dev key).
    *   `DATABASE_URL` — **required in production**. PostgreSQL connection string (`postgres://` URLs are auto-converted to `postgresql://`). In development the app falls back to local SQLite.
    *   `FLASK_ENV=development` or `APP_ENV=development` — optional; enables the local development fallbacks above.
    *   Never commit real credentials: `.env*`, backups, and the SQLite files listed in `.gitignore` are already ignored.

5.  **Run the application**:
    ```bash
    python app.py
    ```
    The app will be available at `http://localhost:3000`.

## Running with Docker

Works the same on Linux, macOS, and Windows. The app connects to **your own PostgreSQL** by default; a bundled PostgreSQL is available as an opt-in.

1.  **Prerequisite**: Docker Desktop (macOS / Windows) or Docker Engine with the Compose plugin (Linux).

2.  **Configure environment**: Copy `.env.example` to `.env`, set a strong `SECRET_KEY`, and point `DATABASE_URL` at your PostgreSQL server — for example a server-side PostgreSQL reached from containers via the Docker bridge gateway (`172.17.0.1` is the native Linux gateway; Docker Desktop on macOS / Windows uses `host.docker.internal` instead):
    ```env
    SECRET_KEY=<generated strong key>
    DATABASE_URL=postgresql://dbuser:<password>@172.17.0.1:5432/yourdb
    ```
    Generate a key with `python -c "import secrets; print(secrets.token_hex(32))"`.
    Real credentials live **only** in `.env`: it is gitignored, excluded from the Docker image, and should be `chmod 600 .env`. Passwords never reach git or image layers. On the wire the password exchange is protected when the role uses a SCRAM-hashed password and `pg_hba.conf` selects `scram-sha-256` (the PostgreSQL 14+ default); SCRAM protects the password, not the data in transit — append `?sslmode=require` to `DATABASE_URL` for remote hosts reached over a network.
    Use a **dedicated database**: on startup the app automatically creates tables and runs migrations (including `ALTER TABLE`, unique index creation, deduplicating `DELETE`s on `target` / `expense_budget`, and duplicate-username renames on `user`), so the role needs `CREATE`, `ALTER`, `INDEX`, and `DELETE` privileges on the `public` schema — never point it at a shared database with same-named tables.

3.  **Build and start** (your own PostgreSQL):
    ```bash
    docker compose up --build        # foreground
    docker compose up --build -d     # detached
    ```

4.  **Verify**: Open `http://localhost:3000` and check `http://localhost:3000/api/health/db` returns `{"status":"ok"}`.

5.  **No PostgreSQL server yet?** Use the bundled one instead — first set `POSTGRES_USER`, `POSTGRES_PASSWORD`, and `POSTGRES_DB` in `.env` (there are no default credentials; compose fails with a clear error if any is missing):
    ```bash
    docker compose -f docker-compose.yml -f docker-compose.local-db.yml up --build
    ```
    Data persists in the `postgres_data` volume. Bundled-mode commands need the same `-f` flags: stop with `docker compose -f docker-compose.yml -f docker-compose.local-db.yml down`, or delete the volume with `docker compose -f docker-compose.yml -f docker-compose.local-db.yml down -v`. Plain `docker compose down` applies to the default external-DB mode.
    `.env` must still contain a **non-empty** `DATABASE_URL` — compose validates the base file before the override replaces the value with the bundled database's URL. Use alphanumeric `POSTGRES_USER` / `POSTGRES_PASSWORD` values; the bundled URL is assembled without percent-encoding, so characters like `@ : / # ? %` in the password break it.

**Host PostgreSQL via the Docker bridge (Linux)**: for containers to reach a PostgreSQL running on the host itself, the server must listen on the bridge and accept connections from it. In `postgresql.conf` set `listen_addresses = 'localhost,172.17.0.1'` (avoid `'*'`), in `pg_hba.conf` add a line like `host yourdb dbuser 172.17.0.0/16 scram-sha-256`, use a long random password for the role (it is reachable from every container on the bridge), reload PostgreSQL, and allow port 5432 from the bridge if a firewall is active.

**Note on session cookies over plain HTTP**: outside development mode the app sets `SESSION_COOKIE_SECURE=True`. Browsers accept these cookies on `http://localhost:3000`, but Safari or LAN-IP access over plain HTTP will reject them. For non-localhost HTTP testing in Docker set `APP_ENV=development` in `.env` (containers do not receive `FLASK_ENV`); in production terminate TLS at a reverse proxy.

## Testing

```bash
python -m pytest tests/
```
The test suite always uses an in-memory SQLite database (`sqlite://`) and refuses to run against any other connected database, so it is safe to run locally and in CI. A browser regression suite covers the Personal Ledger UI:

```bash
npm install
npx playwright install chromium
npm run test:e2e
```
`npm run test:e2e` starts Flask against a temporary SQLite database seeded by `tests/e2e/seed_dashboard_v2.py`, runs Playwright groups for overview/performance/ledger charts and ranges, income validation, target rules, budget copy, pin de-duplication, CSRF recovery, sidebar rail/groups, mobile accessibility, last-day pacing, default-route redirects and the register/forgot/reset auth flows, then cleans up after itself.

## Deployment Guide (Koyeb / Railway / Render)

This application is ready to be deployed to modern cloud platforms. It includes a `Procfile` and `requirements.txt` for easy detection by buildpacks.

### Important Note on "Serverless" Free Plans (e.g., Koyeb)
If you received the message: *"Free plan deployments must be serverless. Please go to your service settings and turn on the serverless flag."*
This means your hosting provider (like Koyeb) requires you to use their specific "Serverless" or "Eco" instance type for free tiers. 

**To fix this:**
1. Go to your hosting provider's dashboard (e.g., Koyeb).
2. Navigate to your App / Service settings.
3. Look for the **Instance Type**, **Plan**, or **Regions** section.
4. Select the **Serverless** (or Eco/Free) option and save your changes.
5. Trigger a redeploy.

### General Deployment Steps

1.  **Connect your GitHub repository** to your hosting provider.
2.  **Set Environment Variables** in your provider's dashboard:
    *   `SECRET_KEY`: A strong random string (**required** — the app fails fast in production without it).
    *   `DATABASE_URL`: Your PostgreSQL connection string (e.g., `postgresql://...`) — **required**.
3.  **Build Command**: `pip install -r requirements.txt` (Most platforms detect this automatically).
4.  **Start Command**: `gunicorn app:app --bind 0.0.0.0:$PORT` (Or rely on the included `Procfile`).
5.  **Deploy!**

### Security Notes

*   **Never hardcode credentials** in `app.py`, templates, tests, or any tracked file. Read them from environment variables only.
*   If credentials were ever committed and pushed, rotate them first (e.g., reset the database password on Railway and change `SECRET_KEY`), then purge them from git history (`git-filter-repo`) and force-push. Deleting the lines is not enough — git history keeps them.
*   Password reset codes are time-limited (30 minutes), expire automatically, and are invalidated after a successful reset or when a newer code is requested.

## Project Structure

*   `app.py`: Flask app configuration, security headers, CSRF enforcement, error handlers, and blueprint registration.
*   `models.py`: SQLAlchemy models (`User`, `Job`, `IncomeRecord`, `Target`, `Note`, `Expense`, `ExpenseBudget`, `PasswordResetToken`, `Setting`).
*   `routes/`: Modular Flask blueprints (`auth.py`, `jobs.py`, `income.py`, `targets.py`, `expenses.py`, `dashboard.py`, `notes.py`, `admin.py`, `pages.py`).
*   `db_init.py`: Startup table initialization and idempotent schema migrations.
*   `extensions.py`, `security.py`, `validators.py`: Shared extensions, CSRF/rate-limiting helpers, and input/pagination validators.
*   `templates/`: HTML templates (`dashboard_v2.html` default command-center shell and `index.html` legacy console shell served at `/classic`).
*   `static/`: Frontend CSS (`css/dashboard-v2.css`, `css/app.css` for the legacy console) and JavaScript (`js/dashboard-v2.js`, `js/app.js`, `js/csrf.js`). The old `note.html`, `notes.css` and `notes.js` were removed after folding Notes into the Personal Ledger.
*   `tests/e2e/`: Committed Playwright browser regression suite and its temporary-database seed helper.
*   `routes/dashboard.py`: Aggregated `GET /api/dashboard/summary` analytics endpoint for the personal ledger.
*   `docs/dashboard-v2.md`: Design system, API contract and implementation plan for `/dashboard-v2`.
*   `tests/test_app.py`: Automated `pytest` suite running against in-memory SQLite.
*   `requirements.txt`: Python dependencies.
*   `Procfile`: Command to run the web process in production.
*   `Dockerfile`: Container image definition (Python 3.12-slim, non-root, Gunicorn).
*   `docker-compose.yml`: Runs the app connected to your own PostgreSQL (`DATABASE_URL` from `.env`).
*   `docker-compose.local-db.yml`: Opt-in override adding a bundled PostgreSQL with healthcheck.
*   `.dockerignore`: Keeps secrets, virtualenvs, and dev artifacts out of the image.
