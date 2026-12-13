// Test helper: exercise the real login form after removing the old test-account sheet.
export async function loginThroughForm(page,identifier='9901001'){
  await page.evaluate(()=>{
    localStorage.removeItem('membership-auth-user-v1');
    localStorage.removeItem('membership-auth-access-v1');
    dispatchEvent(new Event('member-auth-updated'));
  });
  await page.goto(`${new URL(page.url()).origin}/login`,{waitUntil:'networkidle'});
  await page.locator('#ibtikar-launch-overlay').waitFor({state:'detached'});
  await page.locator('input[name=identifier]').fill(identifier);
  await page.locator('input[name=password]').fill('LocalDemo!2026');
  await page.locator('form button[type=submit]').click();
  await page.locator('.member-workspace').waitFor({timeout:20000});
}
