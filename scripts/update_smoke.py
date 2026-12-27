"""Serve two worker versions without changing the production build on disk."""
import os
import re
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from threading import Thread
from pathlib import Path
from playwright.sync_api import expect, sync_playwright


class Preview(SimpleHTTPRequestHandler):
    def __init__(self, *args):
        super().__init__(*args, directory="dist")

    def log_message(self, *args):
        pass

    def do_GET(self):
        if self.path != "/sw.js":
            return super().do_GET()
        source = Path("dist/sw.js").read_bytes() + self.server.revision
        self.send_response(200)
        self.send_header("Content-Type", "application/javascript")
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(source)


with ThreadingHTTPServer(("127.0.0.1", 0), Preview) as server, sync_playwright() as pw:
    server.revision = b""
    Thread(target=server.serve_forever, daemon=True).start()
    browser = pw.chromium.launch(executable_path=os.environ.get("CHROME_BIN"))
    page = browser.new_page(viewport={"width": 360, "height": 740})
    page.set_default_timeout(15000)
    url = f"http://127.0.0.1:{server.server_port}/"
    page.goto(url)
    page.get_by_text("English", exact=True).first.click()
    page.wait_for_url("**/setup/type")
    page.locator("button").last.click()
    page.get_by_text("Start without stock counts").click()
    page.wait_for_url(url)
    page.evaluate("navigator.serviceWorker.ready.then(() => true)")
    page.reload()
    page.wait_for_function("!!navigator.serviceWorker.controller")
    page.goto(url + "stock")
    page.get_by_text("Sugar", exact=True).first.click()
    price = page.get_by_label("Selling price")
    price.fill("46")
    server.revision = b"\n// release candidate two"
    page.evaluate("window.dispatchEvent(new Event('online'))")
    update = page.get_by_role("button", name="Update now")
    update.wait_for()
    assert price.input_value() == "46"
    page.get_by_text("Update Stock", exact=True).click()
    page.wait_for_url("**/stock")
    with page.expect_navigation():
        update.click()
    page.get_by_text("Sugar", exact=True).first.click()
    expect(price).to_have_value(re.compile(r"^46(\.0+)?$"))
    assert not update.is_visible()
    server.shutdown()
    print("Pending update preserved unsaved input and saved price survived activation")
