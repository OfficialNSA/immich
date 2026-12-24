import { createRequire } from 'node:module';

const { chromium } = createRequire(new URL('../web/package.json', import.meta.url))('playwright');
const [url] = process.argv.slice(2);
const routes = ['/photos', '/albums', '/people', '/explore', '/map', '/folders', '/trash', '/utilities', '/user-settings', '/admin/users'];
const account = { email: 'smoke@example.com', password: 'smoke-test', name: 'Smoke' };

const browser = await chromium.launch();
const context = await browser.newContext({ baseURL: url });
const problems = [];

const send = async (method, path, data) => {
  const response = await context.request.fetch(`/api${path}`, { method, data });
  if (!response.ok()) {
    throw new Error(`${method} ${path} answered ${response.status()}: ${await response.text()}`);
  }
};

const open = async (route) => {
  const page = await context.newPage();
  page.on('pageerror', (error) => problems.push(`${route}: ${error.message}`));
  page.on('response', (response) => {
    if (response.url().startsWith(url) && response.status() >= 500) {
      problems.push(`${route}: ${response.status()} ${response.url()}`);
    }
  });
  try {
    await page.goto(route);
    await page.locator(':is(h1, h2, nav, form, main):visible').first().waitFor({ timeout: 15_000 });
    await page.waitForTimeout(500);
    const { pathname } = new URL(page.url());
    if (!pathname.startsWith(route)) {
      problems.push(`${route}: redirected to ${pathname}`);
    }
    if (await page.getByText('Internal Error').count()) {
      problems.push(`${route}: shows the error page`);
    }
  } catch (error) {
    problems.push(`${route}: ${error.message}`);
  } finally {
    await page.close();
  }
};

try {
  await open('/');
  await send('POST', '/auth/admin-sign-up', account);
  await send('POST', '/auth/login', { email: account.email, password: account.password });
  await send('POST', '/system-metadata/admin-onboarding', { isOnboarded: true });
  await send('PUT', '/users/me/onboarding', { isOnboarded: true });
  await Promise.all(routes.map((route) => open(route)));
} catch (error) {
  problems.push(error.message);
} finally {
  await browser.close();
}

for (const problem of problems) {
  console.log(`  ${problem}`);
}
process.exit(problems.length > 0 ? 1 : 0);
