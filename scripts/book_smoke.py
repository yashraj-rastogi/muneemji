"""Run against vite preview on port 4173 using an isolated phone profile."""
import os
from playwright.sync_api import sync_playwright

with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=os.environ.get("CHROME_BIN"))
    page = browser.new_page(viewport={"width": 360, "height": 740})
    page.set_default_timeout(8000)
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    def click(s):
        page.get_by_text(s, exact=True).first.click()
    def see(s):
        page.get_by_text(s, exact=False).first.wait_for()

    page.goto("http://localhost:4173/")
    click("English")
    page.wait_for_url("**/setup/type")
    page.locator("button").last.click()
    page.get_by_text("Start without stock counts").click()
    page.wait_for_url("**/")
    click("Bills · Khata · Daily report")
    page.get_by_placeholder("Customer name (required for credit)").fill("Asha")
    page.get_by_placeholder("Find product").fill("Sugar")
    page.locator("button").filter(has_text="Sugar").first.click()
    page.locator("input[type=number]").nth(0).fill("500")
    page.locator("input[type=number]").nth(1).fill("46")
    click("Credit")
    page.locator("button").filter(has_text="Save bill").click()
    see("₹23.00")
    click("Khata")
    see("Asha · ₹23.00")
    page.get_by_placeholder("Amount ₹").fill("10")
    click("Record collection")
    see("Show all entries")
    see("COLLECTION ·")
    page.reload()
    click("Khata")
    see("Asha · ₹13.00")
    click("Today")
    see("Credit recovered ₹10.00")
    assert page.evaluate("document.documentElement.scrollWidth<=innerWidth")
    assert not errors, errors
    print("Mobile bill, payment, balance after reload and report passed")
    page.goto("http://localhost:4173/more")
    click("Password-protected backup")
    page.locator('input[type=password]').fill("example test password")
    with page.expect_download() as export:
        click("Save encrypted copy")
    content = export.value.path().read_bytes()
    assert b'Asha' not in content
    page = browser.new_page(viewport={"width": 360, "height": 740})
    page.set_default_timeout(10000)
    page.goto("http://localhost:4173/welcome")
    page.locator("summary").first.click()
    def upload(passphrase):
        page.locator('input[type=password]').fill(passphrase)
        page.locator('input[type=file]').set_input_files(
            dict(name='locked.json',mimeType='application/json',buffer=content))
    upload("incorrect test password")
    page.locator('[role=alert]').filter(has_text="").first.wait_for()
    assert not page.get_by_text("2 book entries").count()
    upload("example test password")
    see("2 book entries")
    page.locator("button").filter(has_text="बैकअप बहाल करें").click()
    page.wait_for_url("**/")
    page.goto("http://localhost:4173/book")
    click("Khata")
    see("Asha · ₹13.00")
    print("Encrypted fresh-profile restore passed")
