import os
from playwright.sync_api import sync_playwright
with sync_playwright() as pw:
 b=pw.chromium.launch(executable_path=os.environ.get('CHROME_BIN'))
 p=b.new_page(viewport={'width':360,'height':740})
 L='0001101 0011001 0010011 0111101 0100011 0110001 0101111 0111011 0110111 0001011'.split()
 bits='101'+''.join(L[int(i)] for i in '123456')+'01010'+''.join(L[int(i)] for i in '789012').translate(str.maketrans('01','10'))+'101'
 p.add_init_script("""delete window.BarcodeDetector;navigator.mediaDevices.getUserMedia=async()=>{const c=document.createElement('canvas');c.width=640;c.height=480;const ctx=c.getContext('2d');setInterval(()=>{ctx.fillStyle='white';ctx.fillRect(0,0,640,480);ctx.fillStyle='black';Array.from('"""+bits+"""').forEach((b,i)=>{if(b==='1')ctx.fillRect(130+i*4,100,4,280)})},80);return c.captureStream(12)}""")
 p.goto("http://localhost:4173/scan?mode=stock")
 p.wait_for_timeout(6000)
 print(p.locator('body').inner_text()[:250])
 assert '123456789012' in p.locator('body').inner_text()
