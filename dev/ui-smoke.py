# Browser smoke test of the page against a self-hosted server. usage: python3 dev/ui-smoke.py http://127.0.0.1:8787 PASSWORD
import sys
from playwright.sync_api import sync_playwright
base,pw=sys.argv[1],sys.argv[2]; ok=[]
def r(n,c): ok.append(c); print(('PASS ' if c else 'FAIL ')+n)
with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome',args=['--no-sandbox'])
    anon=b.new_context(); r('page needs login (401)',anon.request.get(base+'/').status==401); anon.close()
    ctx=b.new_context(http_credentials={'username':'owner','password':pw}); q=ctx.new_page(); errs=[]; q.on('pageerror',lambda e:errs.append(str(e))); q.on('dialog',lambda d:(errs.append('native dialog'),d.dismiss()))
    q.goto(base+'/',wait_until='networkidle')
    q.click('[data-t=log]'); q.click('#seed'); q.click('[data-ok]'); q.wait_for_timeout(1200)
    q.click('[data-t=keys]'); q.wait_for_timeout(300); r('demo data: 5 cards, 2 alerts',q.locator('.kc').count()==5 and q.locator('.al').count()==2)
    q.fill('#q','demo-blog'); q.wait_for_timeout(200); r('search: 1 card',q.locator('.kc').count()==1); q.fill('#q','zzz'); q.wait_for_timeout(200); r('search: no match message','No keys match' in q.inner_text('#keys')); q.fill('#q','')
    q.select_option('#sf','overdue'); q.wait_for_timeout(200); r('filter overdue: 1 card',q.locator('.kc').count()==1); q.select_option('#sf',''); q.wait_for_timeout(200); r('filter cleared: 5 cards',q.locator('.kc').count()==5)
    q.click('#add'); q.fill('#m-site','smoke.example'); q.fill('#m-fp','0a0b0c0d'); q.click('[data-ok]'); q.wait_for_timeout(1000); r('add key','smoke.example' in q.inner_text('#keys'))
    q.locator('button[data-r="0a0b0c0d"]').click(); q.fill('#m-nf','0e0f0a0b'); q.click('[data-ok]'); q.wait_for_timeout(1000); r('rotate: old retiring','retiring' in q.locator('.kc',has_text='0a0b0c0d').inner_text())
    q.locator('button[data-v="0a0b0c0d"]').click(); q.click('[data-ok]'); q.wait_for_timeout(1000); r('revoke now','revoked' in q.locator('.kc',has_text='0a0b0c0d').inner_text())
    q.click('[data-t=ping]'); q.fill('#pfp','0f9e8d7c'); q.click('#ping'); q.wait_for_timeout(800); r('ping overdue denied','Denied: overdue' in q.inner_text('#pres'))
    q.click('[data-t=log]'); q.wait_for_timeout(300); r('chain intact','Chain intact' in q.inner_text('#chain'))
    q.click('#vf'); q.wait_for_timeout(600); r('verify now toast','Chain intact' in q.inner_text('#toasts'))
    with q.expect_download() as d: q.click('text=Export CSV')
    r('export csv',len(open(d.value.path()).read())>300); r('no page errors',not errs)
    if len(sys.argv)>3:
        v=b.new_context(http_credentials={'username':'viewer','password':sys.argv[3]}); w=v.new_page(); w.goto(base+'/',wait_until='networkidle'); w.wait_for_timeout(500)
        r('viewer: sees keys',w.locator('.kc').count()>=1); r('viewer: no add button',not w.locator('#add').is_visible()); r('viewer: no rotate/revoke',w.locator('.acts button:visible').count()==0); r('viewer: no ping tab',not w.locator('[data-t=ping]').is_visible()); v.close()
    b.close()
print(sum(ok),'of',len(ok))
sys.exit(0 if all(ok) else 1)
