import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const PYTHON = process.env.PYTHON_BIN
    || [join(ROOT, 'env', 'bin', 'python'), join(ROOT, 'venv', 'bin', 'python')].find((candidate) => existsSync(candidate))
    || 'python3';
const BASE_DATE = new Date(2026, 11, 25, 12, 0, 0);

function freePort() {
    return new Promise((resolvePort, reject) => {
        const server = createServer();
        server.once('error', reject);
        server.listen(0, '127.0.0.1', () => {
            const { port } = server.address();
            server.close(() => resolvePort(port));
        });
    });
}

function sleep(ms) {
    return new Promise((resolveSleep) => setTimeout(resolveSleep, ms));
}

async function waitForServer(url, child, logs) {
    for (let attempt = 0; attempt < 120; attempt += 1) {
        if (child.exitCode !== null) {
            throw new Error(`Flask server exited early (${child.exitCode}).\n${logs.join('')}`);
        }
        try {
            const response = await fetch(`${url}/api/health/db`);
            if (response.ok) return;
        } catch (error) {
            /* Server is still starting. */
        }
        await sleep(200);
    }
    throw new Error(`Timed out waiting for Flask server.\n${logs.join('')}`);
}

async function main() {
    const port = await freePort();
    const baseUrl = `http://127.0.0.1:${port}`;
    const workDir = mkdtempSync(join(tmpdir(), 'income-tracker-v2-e2e-'));
    const databasePath = join(workDir, 'e2e.sqlite');
    const env = {
        ...process.env,
        DATABASE_URL: `sqlite:///${databasePath}`,
        FLASK_ENV: 'development',
        APP_ENV: 'development',
        SECRET_KEY: 'e2e-dashboard-v2-secret',
        E2E_PORT: String(port),
        E2E_SEED: '1'
    };

    const seed = spawnSync(PYTHON, ['tests/e2e/seed_dashboard_v2.py'], { cwd: ROOT, env, encoding: 'utf8' });
    if (seed.status !== 0) {
        throw new Error(`Could not seed e2e database.\n${seed.stdout}\n${seed.stderr}`);
    }

    const serverLogs = [];
    const server = spawn(PYTHON, ['-c', "import os\nfrom app import app\napp.config['RATELIMIT_ENABLED'] = False\napp.run(host='127.0.0.1', port=int(os.environ['E2E_PORT']), debug=False, use_reloader=False)"], {
        cwd: ROOT,
        env,
        stdio: ['ignore', 'pipe', 'pipe']
    });
    server.stdout.on('data', (chunk) => serverLogs.push(String(chunk)));
    server.stderr.on('data', (chunk) => serverLogs.push(String(chunk)));

    let browser;
    const results = [];
    try {
        await waitForServer(baseUrl, server, serverLogs);
        try {
            browser = await chromium.launch();
        } catch (error) {
            throw new Error('Playwright Chromium is not installed. Run: npm install && npx playwright install chromium\n' + error.message);
        }

        const unexpectedLogs = [];
        const newPage = async (contextOptions = {}) => {
            const context = await browser.newContext({ viewport: { width: 1440, height: 1000 }, ...contextOptions });
            const page = await context.newPage();
            await page.clock.install({ time: BASE_DATE });
            page.on('pageerror', (error) => unexpectedLogs.push(`[pageerror] ${error.message}`));
            page.on('console', (message) => {
                if (message.type() !== 'error') return;
                const text = message.text();
                if (/Failed to load resource: the server responded with a status of (401|403|409)/.test(text)) return;
                unexpectedLogs.push(`[console] ${text}`);
            });
            return { context, page };
        };
        const text = async (page, selector) => (await page.locator(selector).first().innerText()).replace(/\s+/g, ' ').trim();
        const waitFor = async (page, read, check, { timeout = 9000, label = 'condition' } = {}) => {
            const end = Date.now() + timeout;
            let last;
            while (Date.now() < end) {
                try {
                    last = await read();
                    if (check(last)) return last;
                } catch (error) {
                    last = `ERR ${error.message}`;
                }
                await page.waitForTimeout(100);
            }
            throw new Error(`Timed out waiting for ${label}; last value: ${JSON.stringify(last)}`);
        };
        const waitText = (page, selector, needle, options = {}) => waitFor(
            page,
            () => text(page, selector),
            (value) => value.toLowerCase().includes(needle.toLowerCase()),
            { label: `${selector} to include "${needle}"`, ...options }
        );
        const waitToast = (page, needle) => waitFor(
            page,
            () => page.locator('.toast').allInnerTexts(),
            (values) => values.some((value) => value.toLowerCase().includes(needle.toLowerCase())),
            { label: `toast "${needle}"` }
        );
        const login = async (page, username = 'e2e', password = 'e2e-pass-123') => {
            await page.goto(`${baseUrl}/`, { waitUntil: 'networkidle' });
            await page.fill('#login-username', username);
            await page.fill('#login-password', password);
            await page.click('.auth-submit');
            await page.waitForSelector('.view', { timeout: 10000 });
        };
        const openNav = async (page, view) => {
            await page.click(`.nav-item[data-nav="${view}"]`);
            await page.waitForSelector('.view');
            await page.waitForTimeout(400);
        };
        const step = (name) => {
            results.push(name);
            console.log(`  ✓ ${name}`);
        };

        console.log('Dashboard v2 browser tests');

        // 1. Overview, performance view, range filters and charts
        {
            const { context, page } = await newPage();
            await login(page);
            await page.waitForSelector('#cashflowChart');
            await page.waitForSelector('#expenseDonut');
            assert.equal(await page.locator('.kpi-card').count(), 4);
            assert.match(await text(page, '.view-head'), /Good (morning|afternoon|evening), e2e/i);

            await page.click('[data-action="set-trend-range"][data-range="24"]');
            await waitText(page, '.cashflow-card .card-kicker', '24-month cashflow');
            await page.waitForSelector('#cashflowChart');
            assert.match(await page.locator('#cashflowChart').getAttribute('aria-label'), /24 months/);
            assert.equal(await page.evaluate(() => localStorage.getItem('it-trend-range')), '24');
            await page.click('[data-action="set-trend-range"][data-range="6"]');
            await waitText(page, '.cashflow-card .card-kicker', 'Six-month cashflow');
            await page.waitForSelector('#cashflowChart');

            await page.click('.legend-row[data-type="bills"]');
            await page.waitForSelector('#expenseDailyChart');
            await page.waitForSelector('#expenseCategoryChart');
            await page.waitForTimeout(400);
            assert.ok(page.url().includes('view=expenses'));
            assert.match(await text(page, '.chip.active'), /Bills/i);
            const expenseLegend = page.locator('#view-root .ledger-charts .legend-row[data-action="filter-expense-type"]');
            assert.ok((await expenseLegend.count()) >= 2);
            const expenseLabel = (await expenseLegend.nth(1).locator('.legend-name').innerText()).trim();
            await expenseLegend.nth(1).click();
            await page.waitForTimeout(350);
            assert.match((await text(page, '.chip.active')).toLowerCase(), new RegExp(expenseLabel.toLowerCase()));

            await page.click('.nav-item[data-nav="overview"]');
            await page.waitForSelector('#cashflowChart');
            await page.waitForSelector('.job-mix-button');
            const firstJobButton = page.locator('.job-mix-button').first();
            const jobName = (await firstJobButton.locator('.job-mix-name').innerText()).trim();
            await firstJobButton.click();
            await page.waitForSelector('#incomeDailyChart');
            await page.waitForSelector('#incomeMixChart');
            await page.waitForTimeout(400);
            assert.ok(page.url().includes('view=income'));
            assert.match((await text(page, '.chip.active')).toLowerCase(), new RegExp(jobName.toLowerCase()));
            const incomeLegend = page.locator('#view-root .ledger-charts .legend-row[data-action="filter-income-job"]');
            assert.ok((await incomeLegend.count()) >= 2);
            const incomeLabel = (await incomeLegend.nth(1).locator('.legend-name').innerText()).trim();
            await incomeLegend.nth(1).click();
            await page.waitForTimeout(350);
            assert.match((await text(page, '.chip.active')).toLowerCase(), new RegExp(incomeLabel.toLowerCase()));

            await openNav(page, 'performance');
            await page.waitForSelector('.performance-view');
            await page.waitForSelector('#performanceChart');
            await page.waitForSelector('#marginChart');
            assert.equal(await page.locator('.performance-kpis .kpi-card').count(), 4);
            assert.equal(await page.locator('.signal-row').count(), 5);
            assert.equal(await page.locator('.performance-table tbody tr').count(), 6);
            assert.match(await text(page, '.performance-table'), /Dec 2026/i);
            assert.match(await text(page, '.performance-table'), /In progress/i);
            assert.match(await text(page, '.performance-table'), /Missed/i);

            await page.click('[data-action="set-trend-range"][data-range="12"]');
            await waitFor(page, () => page.locator('.performance-table tbody tr').count(), (count) => count === 12, { label: '12-month performance table' });
            assert.ok((await page.locator('[data-action="set-trend-range"][data-range="12"]').getAttribute('class')).includes('active'));
            assert.equal(await page.evaluate(() => localStorage.getItem('it-trend-range')), '12');
            await page.waitForSelector('#performanceChart');
            step('Overview and Performance views render KPIs, signals, charts and a 6M → 12M range filter');
            await context.close();
        }

        // 2. Income zero rejection, auto default, and zero-amount edit round-trip
        {
            const { context, page } = await newPage();
            await login(page);
            await openNav(page, 'income');
            await page.click('.view-actions [data-action="open-income"]');
            await page.waitForSelector('#income-job');
            await page.selectOption('#income-job', { label: 'Freelance Design' });
            await page.fill('#income-amount', '0');
            await page.click('.modal button[type="submit"]');
            await waitText(page, '.modal [data-form-error]', 'above zero');
            assert.equal(await page.locator('.modal').count(), 1);
            await page.fill('#income-amount', '');
            await page.click('.modal button[type="submit"]');
            await page.waitForSelector('.modal', { state: 'detached' });
            await waitToast(page, 'Income logged');
            await waitText(page, '.stat-strip', 'NT$12,150');

            const zeroJob = await page.evaluate(async () => {
                const response = await fetch('/api/jobs', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ name: 'Zero Rate', hourly_rate: 0, hours_per_day: 0, color: '#3f7a8c' })
                });
                return { status: response.status, body: await response.json() };
            });
            assert.equal(zeroJob.status, 201);
            await openNav(page, 'overview');
            await openNav(page, 'income');
            await page.waitForSelector('.stat-strip');
            await page.click('.view-actions [data-action="open-income"]');
            await page.waitForSelector('#income-job');
            await page.selectOption('#income-job', { label: 'Zero Rate' });
            await page.click('.modal button[type="submit"]');
            await page.waitForSelector('.modal', { state: 'detached' });
            await waitToast(page, 'Income logged');
            let zeroRow = page.locator('.data-table tbody tr', { hasText: 'Zero Rate' });
            await zeroRow.first().waitFor();
            assert.match(await zeroRow.first().innerText(), /NT\$0/);
            await zeroRow.first().locator('[data-action="edit-income"]').click();
            await page.waitForSelector('#income-amount');
            assert.equal(await page.inputValue('#income-amount'), '0');
            assert.match(await text(page, '#income-amount-hint'), /currently NT\$0/i);
            await page.fill('#income-date', '2026-12-24');
            await page.click('.modal button[type="submit"]');
            await page.waitForSelector('.modal', { state: 'detached' });
            await waitToast(page, 'Income entry updated');
            zeroRow = page.locator('.data-table tbody tr', { hasText: 'Zero Rate' });
            await waitFor(page, async () => (await zeroRow.first().innerText()).replace(/\s+/g, ' '), (value) => /Dec 24/.test(value), { label: 'edited zero-income row date' });
            assert.match(await zeroRow.first().innerText(), /NT\$0/);
            await zeroRow.first().locator('[data-action="delete-income"]').click();
            await page.waitForSelector('form[data-form="confirm-form"]');
            await page.click('form[data-form="confirm-form"] button[type="submit"]');
            await waitToast(page, 'Income entry deleted');
            step('Income rejects explicit 0, auto-fills blank defaults, and edits a zero-amount entry without changing its amount');
            await context.close();
        }

        // 3. Targets: locked edit month, New target default, parity, zero-budget expense copy
        {
            const { context, page } = await newPage();
            await login(page);
            await openNav(page, 'targets');
            await page.waitForSelector('.target-hero');
            await page.click('.view-actions [data-action="open-target"]:not([data-new-target])');
            await page.waitForSelector('#target-month-display');
            assert.equal(await page.locator('#target-month-display').isDisabled(), true);
            assert.equal(await page.inputValue('#target-month-display'), 'December 2026');
            await page.click('.modal [data-action="close-modal"]');
            await page.waitForSelector('.modal', { state: 'detached' });

            await page.click('.view-actions [data-action="open-target"][data-new-target="1"]');
            await page.waitForSelector('#target-month');
            assert.equal(await page.inputValue('#target-month'), '2027-02');
            await page.fill('#target-month', '2027-03');
            await page.fill('#target-amount', '0');
            await page.click('.modal button[type="submit"]');
            await page.waitForSelector('.modal', { state: 'detached' });
            await waitToast(page, 'Target set for March 2027');
            await waitText(page, '.target-hero', 'Target hit');
            let row = page.locator('.target-item', { hasText: 'Mar 2027' });
            await row.waitFor();
            assert.match((await row.innerText()).replace(/\s+/g, ' '), /Achieved/i);
            assert.match((await row.innerText()).replace(/\s+/g, ' '), /100% earned/i);
            await row.locator('[data-action="delete-target"]').click();
            await page.waitForSelector('form[data-form="confirm-form"]');
            await page.click('form[data-form="confirm-form"] button[type="submit"]');
            await waitToast(page, 'Target removed for March 2027');

            const funded = await page.evaluate(async () => {
                const jobs = await (await fetch('/api/jobs')).json();
                const income = await fetch('/api/income', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ job_id: jobs[0].id, date: '2027-04-02', amount: 5000 })
                });
                const target = await fetch('/api/targets', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ month: '2027-04', amount: 4000 })
                });
                return { income: income.status, target: target.status };
            });
            assert.deepEqual(funded, { income: 201, target: 200 });
            await page.click('#today-btn');
            await waitText(page, '.view-head .eyebrow', 'Targets · December 2026');
            row = page.locator('.target-item', { hasText: 'Apr 2027' });
            await row.waitFor();
            assert.match((await row.innerText()).replace(/\s+/g, ' '), /Achieved/i);
            assert.match((await row.innerText()).replace(/\s+/g, ' '), /125% earned/i);
            assert.ok(!/Upcoming|Not started/.test(await row.innerText()));

            const zeroBudget = await page.evaluate(async () => {
                const budget = await fetch('/api/expenses/budgets', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ month: '2027-05', expense_type: 'daily', limit_amount: 0 })
                });
                const expense = await fetch('/api/expenses', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ date: '2027-05-02', amount: 100, description: 'Zero budget test', expense_type: 'daily' })
                });
                return { budget: budget.status, expense: expense.status };
            });
            assert.deepEqual(zeroBudget, { budget: 200, expense: 201 });
            await page.goto(`${baseUrl}/dashboard-v2?view=expenses&month=2027-05`, { waitUntil: 'networkidle' });
            await page.waitForSelector('.stat-strip');
            const budgetCell = (await page.locator('.stat-cell', { hasText: 'Budget use' }).innerText()).replace(/\s+/g, ' ');
            assert.match(budgetCell, /Zero-value budgets set/);
            assert.ok(!/No budgets set/.test(budgetCell));
            step('Targets lock the month on edit, default New target to the next open month, match history statuses, and label zero-value budgets consistently');
            await context.close();
        }

        // 4. Pin de-duplication and expired-session CSRF retry on a mutation
        {
            const { context, page } = await newPage();
            await login(page);
            await openNav(page, 'notes');
            await page.waitForSelector('.notes-grid');
            let putCount = 0;
            await page.route('**/api/notes/*', async (route) => {
                if (route.request().method() === 'PUT') {
                    putCount += 1;
                    await sleep(650);
                }
                await route.continue();
            });
            const noteCard = page.locator('.note-card', { hasText: 'Rate review' });
            await noteCard.locator('[data-action="toggle-note-pin"]').evaluate((button) => {
                button.click();
                button.click();
                button.click();
            });
            await page.waitForTimeout(200);
            assert.equal(await noteCard.locator('[data-action="toggle-note-pin"]').isDisabled(), true);
            await waitText(page, '#notes-count', '2 notes · 0 pinned');
            await page.waitForTimeout(250);
            assert.equal(putCount, 1);
            const afterPin = page.locator('.note-card', { hasText: 'Rate review' });
            assert.ok(!(await afterPin.getAttribute('class')).includes('is-pinned'));
            assert.equal(await afterPin.locator('[data-action="toggle-note-pin"]').isDisabled(), false);
            await page.unroute('**/api/notes/*');

            await context.clearCookies();
            await page.click('#topbar-add');
            await page.waitForSelector('#note-title');
            await page.fill('#note-title', 'Should not save');
            await page.click('.modal button[type="submit"]');
            await page.waitForSelector('.auth-shell', { timeout: 10000 });
            await waitText(page, '.auth-error', 'session has expired');
            assert.equal(await page.locator('.modal').count(), 0);
            await page.fill('#login-username', 'e2e');
            await page.fill('#login-password', 'e2e-pass-123');
            await page.click('.auth-submit');
            await page.waitForSelector('#notes-grid', { timeout: 10000 });
            assert.equal(await page.locator('.note-card', { hasText: 'Should not save' }).count(), 0);
            step('Note pin rapid clicks are de-duplicated, and expired-session mutations refresh CSRF and recover through sign-in');
            await context.close();
        }

        // 5. Desktop sidebar groups and collapsible rail
        {
            const { context, page } = await newPage();
            await login(page);
            await page.waitForSelector('#cashflowChart');
            assert.equal(await page.locator('.nav-group').count(), 3);
            const planningToggle = page.locator('.nav-group-toggle[data-group="planning"]');
            await planningToggle.click();
            await page.waitForTimeout(350);
            assert.equal(await planningToggle.getAttribute('aria-expanded'), 'false');
            assert.ok((await page.locator('[data-nav-group="planning"]').getAttribute('class')).includes('collapsed'));
            assert.equal(await page.locator('#nav-group-planning').evaluate((node) => node.inert), true);
            await planningToggle.click();
            await page.waitForTimeout(350);
            assert.equal(await planningToggle.getAttribute('aria-expanded'), 'true');
            assert.equal(await page.locator('#nav-group-planning').evaluate((node) => node.inert), false);
            assert.equal(await page.locator('#sidebar-collapse-btn svg').count(), 1);

            await page.click('#sidebar-collapse-btn');
            await page.waitForTimeout(450);
            assert.ok(await page.evaluate(() => document.body.classList.contains('sidebar-collapsed')));
            assert.equal(await page.locator('#sidebar-collapse-btn').getAttribute('aria-expanded'), 'false');
            const widths = await page.evaluate(() => ({
                sidebar: Math.round(document.getElementById('sidebar').getBoundingClientRect().width),
                main: Math.round(getComputedStyle(document.querySelector('.main-shell')).marginLeft.replace('px', ''))
            }));
            assert.ok(widths.sidebar <= 90 && widths.main <= 90, `collapsed widths were ${JSON.stringify(widths)}`);
            assert.equal(await page.evaluate(() => localStorage.getItem('it-sidebar-collapsed')), '1');
            assert.equal(await page.locator('.nav-item.external').getAttribute('href'), '/classic?view=admin');
            await page.reload({ waitUntil: 'networkidle' });
            await page.waitForSelector('#cashflowChart');
            assert.ok(await page.evaluate(() => document.body.classList.contains('sidebar-collapsed')));
            await page.click('#sidebar-collapse-btn');
            await page.waitForTimeout(450);
            assert.ok(!(await page.evaluate(() => document.body.classList.contains('sidebar-collapsed'))));
            step('Sidebar groups expand/collapse with inert state, and the desktop rail collapses, persists across reload, and expands again');
            await context.close();
        }

        // 6. Mobile sidebar accessibility
        {
            const { context, page } = await newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
            await login(page);
            const closed = await page.evaluate(() => {
                const sidebar = document.getElementById('sidebar');
                const main = document.querySelector('.main-shell');
                return {
                    inert: sidebar.inert,
                    ariaHidden: sidebar.getAttribute('aria-hidden'),
                    visibility: getComputedStyle(sidebar).visibility,
                    mainInert: main.inert
                };
            });
            assert.deepEqual(closed, { inert: true, ariaHidden: 'true', visibility: 'hidden', mainInert: false });
            for (let index = 0; index < 14; index += 1) {
                await page.keyboard.press('Tab');
                assert.equal(await page.evaluate(() => !!(document.activeElement && document.activeElement.closest('#sidebar'))), false);
            }
            await page.click('.menu-btn');
            await page.waitForTimeout(400);
            const opened = await page.evaluate(() => {
                const sidebar = document.getElementById('sidebar');
                const main = document.querySelector('.main-shell');
                return {
                    open: document.body.classList.contains('sidebar-open'),
                    inert: sidebar.inert,
                    ariaHidden: sidebar.getAttribute('aria-hidden'),
                    visibility: getComputedStyle(sidebar).visibility,
                    mainInert: main.inert,
                    focusInSidebar: !!(document.activeElement && document.activeElement.closest('#sidebar'))
                };
            });
            assert.deepEqual(opened, { open: true, inert: false, ariaHidden: 'false', visibility: 'visible', mainInert: true, focusInSidebar: true });
            for (let index = 0; index < 18; index += 1) {
                await page.keyboard.press('Tab');
                assert.equal(await page.evaluate(() => !!(document.activeElement && document.activeElement.closest('#sidebar'))), true);
            }
            await page.keyboard.press('Escape');
            await page.waitForTimeout(350);
            const escaped = await page.evaluate(() => {
                const sidebar = document.getElementById('sidebar');
                const main = document.querySelector('.main-shell');
                const menu = document.querySelector('.menu-btn');
                return {
                    open: document.body.classList.contains('sidebar-open'),
                    inert: sidebar.inert,
                    mainInert: main.inert,
                    focusOnMenu: document.activeElement === menu
                };
            });
            assert.deepEqual(escaped, { open: false, inert: true, mainInert: false, focusOnMenu: true });
            await page.click('.menu-btn');
            await page.waitForTimeout(350);
            await page.click('#sidebar [data-nav="performance"]');
            await page.waitForSelector('.performance-view');
            await page.waitForTimeout(350);
            assert.equal(await page.evaluate(() => document.querySelector('.main-shell').inert), false);
            assert.equal(await page.evaluate(() => document.getElementById('sidebar').inert), true);
            step('Mobile sidebar is inert/hidden when closed, traps focus when open, closes on Escape with focus restored, and navigates cleanly');
            await context.close();
        }

        // 7. Last day of the current month stays in progress
        {
            const { context, page } = await newPage();
            await page.clock.install({ time: new Date(2026, 11, 31, 12, 0, 0) });
            await login(page);
            await page.waitForSelector('#cashflowChart');
            await page.waitForTimeout(500);
            const pace = await text(page, '.pace-card');
            assert.match(pace, /Behind pace/i);
            assert.ok(!/Missed target|month closed/i.test(pace));
            await openNav(page, 'targets');
            await page.waitForSelector('.target-hero');
            const hero = await text(page, '.target-hero');
            assert.match(hero, /Behind pace/i);
            assert.ok(!/Missed target|month closed/i.test(hero));
            const selectedRow = await text(page, '.target-item.is-selected');
            assert.match(selectedRow, /In progress/i);
            assert.ok(!/Missed/i.test(selectedRow));
            step('On the last day of the current month, pace copy and target history still read as in progress');
            await context.close();
        }

        // 8. Default route, register, forgot/reset password, admin fallback link
        {
            const { context, page } = await newPage();
            await page.goto(`${baseUrl}/notes`, { waitUntil: 'networkidle' });
            assert.ok(page.url().endsWith('/dashboard-v2?view=notes'));
            await page.waitForSelector('#login-username');

            await page.click('[data-action="auth-mode"][data-mode="register"]');
            await page.waitForSelector('#register-username');
            await page.fill('#register-username', 'newmember');
            await page.fill('#register-password', 'newmember-pass-1');
            await page.fill('#register-confirm', 'different-pass');
            await page.click('.auth-submit');
            await waitText(page, '.auth-form [data-form-error]', 'do not match');
            assert.equal(await page.locator('.auth-form').count(), 1);
            await page.fill('#register-confirm', 'newmember-pass-1');
            await page.click('.auth-submit');
            await page.waitForSelector('.app-shell', { timeout: 10000 });
            await page.waitForSelector('.view');
            assert.ok(page.url().includes('view=notes'));
            assert.match(await text(page, '.view-head'), /Thoughts worth/i);
            assert.equal(await page.locator('.nav-item.external').count(), 0);

            await page.click('.side-logout');
            await page.waitForSelector('#login-username');
            assert.match(await text(page, '.auth-card'), /Open your/i);
            await page.click('[data-action="auth-mode"][data-mode="forgot"]');
            await page.waitForSelector('#forgot-username');
            await page.fill('#forgot-username', 'resetme');
            await page.click('.auth-submit');
            await page.waitForSelector('#reset-token', { timeout: 10000 });
            assert.match(await text(page, '.auth-notice'), /reset code/i);
            assert.equal(await page.inputValue('#reset-username'), 'resetme');

            const admin = await newPage();
            await login(admin.page);
            const resetToken = await admin.page.evaluate(async () => {
                const response = await fetch('/api/auth/forgot-password', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ username: 'resetme' })
                });
                const data = await response.json();
                return data.reset_token || '';
            });
            assert.ok(resetToken, 'admin should receive a reset token');
            await admin.context.close();

            await page.fill('#reset-token', resetToken);
            await page.fill('#reset-password', 'resetme-new-pass-2');
            await page.fill('#reset-confirm', 'resetme-new-pass-2');
            await page.click('.auth-submit');
            await page.waitForSelector('#login-username', { timeout: 10000 });
            assert.match(await text(page, '.auth-notice'), /Password updated/i);
            assert.equal(await page.inputValue('#login-username'), 'resetme');
            await page.fill('#login-password', 'resetme-new-pass-2');
            await page.click('.auth-submit');
            await page.waitForSelector('.app-shell', { timeout: 10000 });
            await page.waitForSelector('.view');
            assert.equal(await page.locator('.nav-item.external').count(), 0);
            step('Default /notes redirect, register with auto sign-in, forgot/reset password, and admin fallback link work');
            await context.close();
        }

        // 9. Ledger charts degrade gracefully when Chart.js is unavailable
        {
            const { context, page } = await newPage();
            await page.route('**/chart.umd.min.js', (route) => route.fulfill({
                status: 200,
                contentType: 'application/javascript',
                body: ''
            }));
            await login(page);
            await openNav(page, 'income');
            await page.waitForSelector('.ledger-charts');
            await page.waitForTimeout(400);
            assert.equal(await page.locator('#incomeDailyChart').isHidden(), true);
            const incomeFallback = await page.locator('.ledger-charts .chart-fallback:not([hidden])').allInnerTexts();
            assert.ok(incomeFallback.some((value) => /Daily totals remain in the table below/.test(value)));
            assert.ok(incomeFallback.some((value) => /Chart unavailable/i.test(value)));
            await openNav(page, 'expenses');
            await page.waitForSelector('.ledger-charts');
            await page.waitForTimeout(400);
            const expenseFallback = await page.locator('.ledger-charts .chart-fallback:not([hidden])').allInnerTexts();
            assert.ok(expenseFallback.some((value) => /Daily totals remain in the table below/.test(value)));
            assert.ok(expenseFallback.some((value) => /Chart unavailable/i.test(value)));
            step('Income and Expenses charts reveal readable fallbacks when Chart.js cannot load');
            await context.close();
        }

        assert.deepEqual(unexpectedLogs, [], `Unexpected browser errors:\n${unexpectedLogs.join('\n')}`);
        console.log(`\n${results.length} browser test groups passed.`);
    } catch (error) {
        console.error('\nDashboard v2 browser test failed:', error.stack || error.message);
        const tail = serverLogs.slice(-12).join('').trim();
        if (tail) console.error('\nRecent server log:\n' + tail);
        process.exitCode = 1;
    } finally {
        if (browser) await browser.close().catch(() => {});
        server.kill('SIGTERM');
        await sleep(150);
        if (server.exitCode === null) server.kill('SIGKILL');
        try {
            rmSync(workDir, { recursive: true, force: true });
        } catch (error) {
            /* Best-effort temp cleanup. */
        }
    }
}

await main();
