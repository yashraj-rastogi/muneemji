"""Phone workflow with OS notifications unavailable."""
import os
from playwright.sync_api import sync_playwright

with sync_playwright() as pw:
    b = pw.chromium.launch(executable_path=os.environ.get('CHROME_BIN'))
    p = b.new_page(viewport={"width":360,"height":740})
    p.set_default_timeout(12000)
    errors = []
    p.on('pageerror', lambda e: errors.append(str(e)))
    p.add_init_script("delete window.Notification")
    def click(text):
        print(text)
        p.get_by_text(text,exact=True).first.click()
    def see(text):
        print(text)
        p.get_by_text(text).first.wait_for()
    def go(path):
        p.goto("http://localhost:4173/"+path)
    go("")
    click('English')
    p.wait_for_url('**/setup/type')
    p.locator('button').last.click()
    p.get_by_text('Start without stock counts').click()
    p.wait_for_url('**/')
    go('stock')
    click('Sugar')
    p.get_by_label("Selling price").fill('46')
    p.get_by_label("Cost",exact=True).fill('38')
    click('Update Stock')
    p.wait_for_url('**/stock')
    def receive(qty):
        p.get_by_text("Sugar",exact=True).first.locator("xpath=ancestor::*[.//button[contains(., '+ Stock')]][1]").get_by_text("+ Stock",exact=True).first.click()
        click(qty)
    receive("5 kg")
    see("Low Stock")
    receive("2 kg")
    see("7 kg")
    go('sale')
    p.evaluate('navigator.serviceWorker.ready.then(() => true)')
    p.wait_for_function('!!navigator.serviceWorker.controller')
    p.context.set_offline(True)
    sell=p.locator('[aria-label^="Sell Sugar"]').first
    for amount in [6,5,4]:
        sell.click()
        see(str(amount)+' kg')
    go('')
    p.get_by_text('Stock alerts').first.click()
    see("Mark all read")
    click("Mark all read")
    go('book')
    click('History')
    p.get_by_placeholder('Find product').fill("Sugar")
    p.get_by_label("Transaction type").select_option("quick")
    see("₹46.00")
    assert p.get_by_text("₹46.00",exact=True).count()==3
    click('Today')
    see('Recorded revenue · ₹138.00')
    p.reload()
    click('Today')
    see('Recorded revenue · ₹138.00')
    see('Estimated gross profit ₹24.00')
    go('sale')
    click("Undo last")
    see("5 kg")
    go('book')
    click("Today")
    see("Recorded revenue · ₹92.00")
    click("History")
    p.locator("section").filter(has_text="Reversal").first.wait_for()
    assert not errors, errors
    print("Quick history, filters, sales, margins, undo and in-app alerts passed")
