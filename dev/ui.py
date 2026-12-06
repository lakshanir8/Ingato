import re
from playwright.sync_api import sync_playwright
base='https://preview.pagegate-keys-preview.pages.dev'
code=open('/home/sandbox/.vault/owner-access-code-all-apps-bc3bf2/password').read().strip()
res=[]
def r(n,ok,x=''): res.append(ok); print(('PASS ' if ok else 'FAIL ')+n,x)
def toast(p):
    p.wait_for_timeout(500)
    p.wait_for_selector('.toast',timeout=4000); return p.locator('.toast').last.inner_text()
with sync_playwright() as pw:
    b=pw.chromium.launch(executable_path='/usr/bin/google-chrome',args=['--no-sandbox'])
    ctx=b.new_context(viewport={'width':1280,'height':900},accept_downloads=True)
    print('login',ctx.request.post(base+'/auth/login',form={'gate':code},headers={'Origin':base},max_redirects=0).status)
    p=ctx.new_page(); errs=[]; p.on('pageerror',lambda e:errs.append(str(e)))
    p.on('dialog',lambda d:(errs.append('native dialog!'),d.dismiss()))
    p.goto(base+'/',wait_until='networkidle')
    # seed via modal, cancel first
    p.click('[data-t=log]'); p.click('#seed'); p.wait_for_selector('.mc'); p.click('[data-c]'); p.wait_for_timeout(400)
    r('demo modal cancel closes',p.locator('.mc').count()==0)
    p.click('#seed'); p.click('[data-ok]'); r('load demo data',toast(p)=='Demo data loaded'); p.wait_for_timeout(500)
    r('log table + chain badge','Chain intact' in p.inner_text('#chain'),p.inner_text('#chain'))
    p.click('[data-t=keys]'); p.wait_for_timeout(300)
    r('5 key cards, 2 alerts',p.locator('.kc').count()==5 and p.locator('.al').count()==2)
    # add: validation inside modal
    p.click('#add'); p.fill('#m-site','demo-store.example'); p.fill('#m-fp','12345678'); p.click('[data-ok]'); p.wait_for_timeout(900)
    r('add dup site: error inside modal, stays open','One key per site' in p.inner_text('.mc .ferr') and p.locator('.mc').count()==1,p.inner_text('.mc .ferr'))
    p.fill('#m-site','ui-test.example'); p.fill('#m-rb','2030-01-01'); p.click('[data-ok]'); p.wait_for_timeout(900)
    r('add too-far date refused','Max key age' in p.inner_text('.mc .ferr'),p.inner_text('.mc .ferr'))
    p.fill('#m-rb',''); p.keyboard.press('Escape'); p.wait_for_timeout(400); r('Esc closes modal',p.locator('.mc').count()==0)
    p.click('#add'); p.fill('#m-site','ui-test.example'); p.fill('#m-fp','12345678'); p.click('[data-ok]'); r('add key toast',toast(p)=='Key registered'); p.wait_for_timeout(600)
    r('new card shown','ui-test.example' in p.inner_text('#keys'))
    # rotate
    p.locator('button[data-r="12345678"]').click(); p.fill('#m-nf','abcdef01'); p.click('#m-ov [data-h="2"]'); p.click('[data-ok]'); t=toast(p); p.wait_for_timeout(700)
    r('rotate 2h',('works for 2 h' in t) and 'retiring' in p.locator('.kc',has_text='12345678').inner_text(),t)
    # revoke now on retiring
    p.locator('button[data-v="12345678"]').click(); p.click('[data-ok]'); p.wait_for_timeout(1000)
    card=p.locator('.kc',has_text='12345678').inner_text().replace('\n',' ')
    stop=re.search(r'Stopped (\d{4}-\d\d-\d\d \d\d:\d\d)',card)
    import datetime; now=datetime.datetime.utcnow()
    ok=bool(stop) and abs((datetime.datetime.strptime(stop.group(1),'%Y-%m-%d %H:%M')-now).total_seconds())<180
    r('revoke now: shows Stopped at current time (stale bug fixed)',ok,card)
    # revoke with overlap on active
    p.locator('button[data-v="11223344"]').click(); p.click('#m-ov [data-h="2"]'); p.click('[data-ok]'); t=toast(p); p.wait_for_timeout(700)
    r('revoke with 2h overlap -> retiring',('2 h' in t) and 'retiring' in p.locator('.kc',has_text='11223344').inner_text(),t)
    # revoke cancel
    p.locator('button[data-v="a1b2c3d4"]').click(); p.click('[data-c]'); p.wait_for_timeout(400)
    r('revoke cancel does nothing','active' in p.locator('.kc',has_text='a1b2c3d4').inner_text())
    # revoke immediate
    p.locator('button[data-v="a1b2c3d4"]').click(); p.click('[data-ok]'); p.wait_for_timeout(900)
    r('revoke immediate','revoked' in p.locator('.kc',has_text='a1b2c3d4').inner_text())
    # ping
    p.click('[data-t=ping]')
    for fp,exp in [('aabbccdd','Allowed: active'),('0f9e8d7c','Denied: overdue'),('55667788','Allowed: retiring'),('99999999','Denied: unknown')]:
        p.fill('#pfp',fp); p.press('#pfp','Enter'); p.wait_for_timeout(900); r('ping '+fp,exp in p.inner_text('#pres'),p.inner_text('#pres').replace('\n',' '))
    p.fill('#pfp','zzz'); p.click('#ping'); p.wait_for_timeout(800); r('ping bad input error','8 lowercase hex' in p.inner_text('#pe'))
    for i in range(6): p.fill('#pfp','aabbccdd'); p.click('#ping'); p.wait_for_timeout(350)
    r('ping rate limit message + toast','Rate limited' in p.inner_text('#pe'),p.inner_text('#pe'))
    # exports
    p.click('[data-t=log]')
    for f in ['JSON','CSV']:
        with p.expect_download() as d: p.click(f'text=Export {f}')
        s=open(d.value.path()).read(); r('export '+f,len(s)>500,d.value.suggested_filename)
    r('chain intact after actions','Chain intact' in p.inner_text('#chain'),p.inner_text('#chain'))
    # theme cycle
    m=[]
    for i in range(3): p.click('#th'); m.append((p.evaluate('localStorage.pgkTheme'),p.evaluate('document.documentElement.dataset.mode')))
    r('theme icon cycles light, dark, system',[x[0] for x in m]==['light','dark','system'] and m[0][1]=='light' and m[1][1]=='dark',m)
    p.click('#th'); p.reload(wait_until='networkidle'); r('theme persists on reload',p.evaluate('localStorage.pgkTheme')=='light' and p.evaluate('document.documentElement.dataset.mode')=='light')
    p.click('[data-t=policy]'); r('policy: 6 cards, 5 enforced 1 warning',p.locator('.pc').count()==6 and p.locator('.mode.enf').count()==5 and p.locator('.mode.wrn').count()==1)
    r('tab in URL hash',p.evaluate('location.hash')=='#policy')
    r('no page errors / native dialogs',not errs,errs)
    # empty states: need empty DB -> checked via DOM render with empty state
    p.evaluate("S={...S,keys:[],log:[],reminders:[]};render()"); p.click('[data-t=keys]')
    r('empty state keys',p.locator('.empty').count()>=1 and 'No keys yet' in p.inner_text('#keys'))
    p.click('[data-t=log]'); r('empty state log','No log entries' in p.inner_text('#logw'))
    # screenshots
    p.goto(base+'/'); p.click('#seed') if False else None
    import json
    ctx.request.post(base+'/api/seed',data='{}',headers={'Origin':base,'content-type':'application/json'})
    for name,vw,vh,mob in [('phone',390,844,True),('desktop',1280,900,False)]:
        for th in ['light','dark']:
            c2=b.new_context(viewport={'width':vw,'height':vh},is_mobile=mob,device_scale_factor=2 if mob else 1)
            c2.add_cookies(ctx.cookies()); c2.add_init_script("localStorage.pgkTheme='%s'"%th)
            q=c2.new_page(); 
            for tb in ['keys','log']:
                q.goto(base+'/#'+tb,wait_until='networkidle'); q.wait_for_timeout(500); q.screenshot(path=f'/downloads/pgk2-{name}-{th}-{tb}.png',full_page=(tb=='keys'))
            if name=='phone':
                q.goto(base+'/#keys',wait_until='networkidle'); q.locator('button[data-r]').first.click(); q.wait_for_timeout(700); q.screenshot(path=f'/downloads/pgk2-{name}-{th}-modal.png')
            c2.close()
    ctx.request.post(base+'/api/seed',data='{}',headers={'Origin':base,'content-type':'application/json'})
    b.close()
print(sum(res),'of',len(res),'pass')
