import os, json, tempfile
from playwright.sync_api import sync_playwright

with sync_playwright() as pw:
    b = pw.chromium.launch(executable_path=os.environ.get("CHROME_BIN"))
    c = b.new_context(viewport={"width": 360, "height": 800})
    p = c.new_page()
    p.set_default_timeout(12000)
    errors = []
    p.on("pageerror", lambda err: errors.append(str(err)))

    def go(path):
        p.goto("http://localhost:4173/" + path)
        p.wait_for_timeout(500)

    def rows(name="MuneemJiDB"):
        return p.evaluate(
            """async name=>{let db=await new Promise(r=>{let req=indexedDB.open(name);req.onsuccess=()=>r(req.result)});return await new Promise(r=>{let a=db.transaction('movements').objectStore('movements').getAll();a.onsuccess=()=>r(a.result)})}""",
            name,
        )

    go("")
    p.get_by_text("English", exact=True).click()
    p.wait_for_url("**/setup/type")
    p.locator("button").last.click()
    p.wait_for_url("**/setup/pick")
    p.get_by_text("Start without stock counts").click()
    p.wait_for_url("**/")
    p.wait_for_timeout(450)
    assert not rows()
    print("No invented movements")
    for category, shown, hidden in [
        ("Stationery & Books", "Classmate Notebook Ruled 172p", "Sugar"),
        ("Kirana", "Sugar", "Classmate Notebook Ruled 172p"),
    ]:
        go("more")
        button = p.locator("button").filter(has_text=category).first
        button.click()
        p.wait_for_timeout(300)
        go("stock")
        p.get_by_text(shown, exact=True).first.wait_for()
        assert not p.get_by_text(hidden, exact=True).count()
    assert not rows()
    print("Category switch and return passed")
    p.evaluate("navigator.serviceWorker.ready.then(()=>true)")
    c.set_offline(True)
    # Keep navigator.onLine aligned with network emulation across service-worker reloads.
    p.add_init_script("Object.defineProperty(navigator,'onLine',{configurable:true,get:()=>sessionStorage.offlineTest!=='1'})")
    p.evaluate("sessionStorage.offlineTest='1'")
    go("sale")
    p.locator('[aria-label^="Sell "]').first.click()
    p.get_by_text("Undo", exact=True).last.click()
    p.wait_for_timeout(350)
    p.reload()
    p.wait_for_timeout(400)
    assert sorted(m["type"] for m in rows()) == ["SALE", "VOID"]
    print("Offline sale and undo")
    go("more")
    p.get_by_text("Kirana", exact=True).last.click()
    p.get_by_text("Demo shop · Return to my shop").wait_for()
    assert len(rows("MuneemJiDemo")) > 100
    print("demo", len(rows("MuneemJiDemo")))
    p.get_by_text("Demo shop · Return to my shop").click()
    p.wait_for_timeout(600)
    assert len(rows()) == 2
    go("snap")
    p.get_by_text("Load Sample").first.click()
    p.get_by_text("Finish practice").last.click()
    assert len(rows()) == 2
    print("sample isolated")

    p.route(
        "**/api/gemma/parse-bill",
        lambda r: r.fulfill(
            json={
                "ok": True,
                "data": {
                    "items": [
                        {
                            "raw_text": "unknown",
                            "name_guess": "zzzzzzz",
                            "quantity": 1,
                            "unit": "box",
                            "confidence": 0.2,
                        }
                    ]
                },
            }
        ),
    )
    p.locator("input[type=file]").first.set_input_files("public/icon-192.png")
    p.get_by_text("Waiting to upload").wait_for()
    p.reload()
    p.get_by_text("Waiting to upload").wait_for()
    go("more")
    p.get_by_text("Photos excluded from backup: 1").click()
    p.get_by_text("Waiting to upload").wait_for()
    c.set_offline(False)
    p.evaluate("sessionStorage.removeItem('offlineTest');window.dispatchEvent(new Event('online'))")
    p.get_by_text("Review invoice", exact=True).click()
    assert p.get_by_text("Confirm All & Add").is_disabled()
    p.locator("select").first.select_option(index=1)
    p.locator("input[type=number]").first.fill("20")
    assert p.get_by_text("Confirm All & Add").is_disabled()
    p.get_by_text("I checked this product and quantity").click()
    p.get_by_text("Confirm All & Add").click()
    print("offline photo restored")
    p.wait_for_url("**/stock")
    assert len(rows()) == 3
    go("snap")
    p.locator("input[type=file]").first.set_input_files("public/icon-192.png")
    p.get_by_text("This image was already imported.").wait_for()
    assert len(rows()) == 3
    print("blocked unresolved rows and replay")
    assert not errors, errors
    go("more")
    with p.expect_download() as dl:
        p.get_by_text("Save JSON", exact=True).click()
    folder = tempfile.TemporaryDirectory()
    backup = folder.name + "/store.json"
    dl.value.save_as(backup)
    original = rows()
    with open(backup) as file:
        assert json.load(file)["movements"] == original
    p.get_by_text("Check a backup", exact=True).click()
    p.locator('input[accept=".json"]').set_input_files(backup)
    p.get_by_text("File passed the checks").wait_for()
    assert rows() == original
    c = b.new_context(viewport={"width": 360, "height": 800})
    p = c.new_page()
    p.set_default_timeout(12000)
    go("welcome")
    p.locator("summary").first.click()
    p.locator("input[type=file]").set_input_files(backup)
    p.locator("button").filter(has_text="बैकअप बहाल करें").click()
    p.wait_for_url("**/")
    p.wait_for_timeout(400)
    assert rows() == original, (rows(), original)
    print("JSON restore on second device passed")

    # Exercise the exact post-scan form without requiring a physical camera.
    for width, height in [(320, 568), (360, 640), (390, 844)]:
        p.set_viewport_size({"width": width, "height": height})
        code = f"8901234567{width}"
        name = f"Test tea {width}"
        go(f"stock/new?barcode={code}")
        p.locator('input[type="text"]').first.fill(name)
        save = p.locator('button[type="submit"]')
        assert save.evaluate("""el => {
          const r = el.getBoundingClientRect();
          return r.top >= 0 && r.bottom <= innerHeight &&
            el.contains(document.elementFromPoint(r.left + r.width/2, r.top + r.height/2));
        }""")
        save.click()
        p.wait_for_url("**/stock")
        assert p.evaluate("""async code => {
          const database = await new Promise(resolve => {
            const req = indexedDB.open('MuneemJiDB');
            req.onsuccess = () => resolve(req.result);
          });
          try {
            const get = (table, key) => new Promise((resolve, reject) => {
              const req = database.transaction(table).objectStore(table).get(key);
              req.onsuccess = () => resolve(req.result);
              req.onerror = () => reject(req.error);
            });
            const link = await get('barcodes', code);
            return (await get('items', link.itemId)).names.en;
          } finally { database.close(); }
        }""", code) == name
    print("Barcode form save and product link passed at three phone sizes")
