import { expect, test } from '@playwright/test';

const sample = { name: 'sample.txt', mimeType: 'text/plain', buffer: Buffer.from('sample') };

test('the file picker opens from mouse and keyboard and accepts the same file again', async ({ page }) => {
    // Playwright enables native dialog interception asynchronously when the listener is added.
    const keyboardChooser = page.waitForEvent('filechooser');
    await page.goto('/iframe.html?id=atoms-fileinput--default');
    const input = page.getByLabel('Choose a file', { exact: true });
    await expect(input).toBeEnabled();

    await page.keyboard.press('Tab');
    await expect(input).toBeFocused();
    await page.keyboard.press('Enter');
    const firstChooser = await keyboardChooser;

    const mouseChooser = page.waitForEvent('filechooser');
    await firstChooser.setFiles(sample);
    await expect(page.getByText('Selection 1: sample.txt')).toBeVisible();
    await expect(input).toHaveValue('');

    await page.getByText('Choose a file', { exact: true }).click();
    await (await mouseChooser).setFiles(sample);
    await expect(page.getByText('Selection 2: sample.txt')).toBeVisible();
    await expect(input).toHaveValue('');
});

test('the multiple file story reports all selected files', async ({ page }) => {
    await page.goto('/iframe.html?id=atoms-fileinput--multiple');
    const input = page.getByLabel('Choose text files');
    await expect(input).toHaveAttribute('accept', '.txt');
    await input.setInputFiles([sample, { ...sample, name: 'notes.txt' }]);
    await expect(page.getByText('Selection 1: sample.txt, notes.txt')).toBeVisible();
});

test('the disabled file picker cannot receive focus', async ({ page }) => {
    await page.goto('/iframe.html?id=atoms-fileinput--disabled');
    const input = page.getByLabel('Choose a file');
    await expect(input).toBeDisabled();
    await page.keyboard.press('Tab');
    await expect(input).not.toBeFocused();
});

test('the loading file picker can be focused but does not open', async ({ page }) => {
    await page.goto('/iframe.html?id=atoms-fileinput--loading');
    const input = page.getByLabel(/^Choose a file/);
    await expect(input).toBeDisabled();
    await page.keyboard.press('Tab');
    await expect(input).toBeFocused();

    const chooser = page.waitForEvent('filechooser', { timeout: 1000 }).catch(() => null);
    await page.keyboard.press('Enter');
    expect(await chooser).toBeNull();
});

test('the search story reports the current term and can be cleared', async ({ page }) => {
    await page.goto('/iframe.html?id=atoms-searchinput--controlled');
    const search = page.getByRole('searchbox', { name: 'Search' });
    await expect(page.getByText('No search term')).toBeVisible();
    await search.fill('invoices');
    await expect(page.getByText('invoices', { exact: true })).toBeVisible();
    await search.clear();
    await expect(page.getByText('No search term')).toBeVisible();
});

test('the integer story applies bounds and can be cleared', async ({ page }) => {
    await page.goto('/iframe.html?id=atoms-integerinput--bounded');
    const input = page.getByLabel('Count');
    await expect(input).toHaveValue('3');
    await input.fill('15');
    await expect(input).toHaveValue('3');
    await input.fill('5');
    await expect(input).toHaveValue('5');
    await input.clear();
    await expect(input).toHaveValue('');
});

test('the email story uses native email validation', async ({ page }) => {
    await page.goto('/iframe.html?id=atoms-inputfield--email');
    const email = page.getByRole('textbox', { name: 'Email address' });
    await email.fill('invalid');
    await expect(email).toHaveAttribute('type', 'email');
    await expect(page.locator('input:invalid')).toHaveValue('invalid');
    await email.fill('name@example.test');
    await expect(page.locator('input:valid')).toHaveValue('name@example.test');
});

test('the telephone story accepts a formatted number as text', async ({ page }) => {
    await page.goto('/iframe.html?id=atoms-input--telephone');
    const phone = page.getByRole('textbox', { name: 'Phone number' });
    await phone.fill('+1 202 555 0100');
    await expect(phone).toHaveAttribute('type', 'tel');
    await expect(phone).toHaveValue('+1 202 555 0100');
});
