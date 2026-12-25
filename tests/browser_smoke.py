"""Exercise the actual page, SSE connection, NPC interaction and SQL drawer."""

import os

from playwright.sync_api import sync_playwright

base_url = os.environ.get("TEST_BASE_URL", "http://127.0.0.1:8000")

with sync_playwright() as playwright:
    executable = os.environ.get("CHROMIUM_PATH")
    browser = playwright.chromium.launch(**({"executable_path": executable} if executable else {}))
    page = browser.new_page(viewport={"width": 1440, "height": 900})
    errors = []
    page.on("pageerror", lambda error: errors.append(str(error)))
    response = page.goto(base_url, wait_until="domcontentloaded")
    assert response and response.status == 200
    page.wait_for_function("document.querySelector('#dbBadge')?.textContent.toLowerCase() === 'postgres'", timeout=20000)
    page.wait_for_selector(".npc-row")
    assert page.locator("#worldCanvas").is_visible()
    assert page.locator(".npc-row").count() >= 1
    page.locator(".npc-row").first.click()
    with page.expect_response(lambda response: "/api/npcs/" in response.url and response.request.method == "POST") as response_info:
        page.locator('[data-cmd="greet"]').click()
    assert response_info.value.ok
    page.locator("#btnSql").click()
    assert page.locator("#sqlDrawer").is_visible()
    page.wait_for_function("document.querySelector('#sqlMetaBadge')?.textContent.includes('POSTGRES')", timeout=10000)
    with page.expect_response(lambda response: response.url.endswith('/api/stimulus') and response.request.method == 'POST') as stimulus:
        page.locator('[data-stim="rain"]').click()
    assert stimulus.value.ok
    assert not errors, f"Errores JavaScript: {errors}"
    browser.close()
print("Navegador: aldea, PostgreSQL, SSE, interacción y panel SQL OK")
