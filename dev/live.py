import sys,json
from playwright.sync_api import sync_playwright
base='https://preview.pagegate-keys-preview.pages.dev'
code=open('/home/sandbox/.vault/owner-access-code-all-apps-bc3bf2/password').read().strip()
H={'Origin':base}
res=[]
def chk(n,ok,extra=''): res.append((n,ok)); print(('PASS ' if ok else 'FAIL ')+n,extra)
with sync_playwright() as pw:
    b=pw.chromium.launch(executable_path='/usr/bin/google-chrome',args=['--no-sandbox'])
    anon=b.new_context()
    for p in ['/','/api/state','/api/log/export?format=csv']:
        r=anon.request.get(base+p,max_redirects=0); chk('unauth GET '+p+' blocked',r.status!=200 and 'fp' not in r.text(),r.status)
    r=anon.request.post(base+'/api/seed',data='{}',headers={**H,'content-type':'application/json'},max_redirects=0); chk('unauth POST seed blocked',r.status!=200,r.status)
    ctx=b.new_context(viewport={'width':1280,'height':900})
    r=ctx.request.post(base+'/auth/login',form={'gate':code},headers=H,max_redirects=0); print('login',r.status)
    st=ctx.request.get(base+'/api/state'); print('state',st.status, st.headers.get('content-type'))
    if st.status!=200: print(st.text()[:300]); sys.exit()
    J={**H,'content-type':'application/json'}
    post=lambda p,d,h=J:ctx.request.post(base+'/api/'+p,data=json.dumps(d),headers=h)
    r=post('seed',{}); chk('seed',r.status==200)
    r=post('register',{'site':'x.example','fp':'1a2b3c4d'},{'content-type':'application/json'}); chk('POST without Origin refused',r.status==403)
    r=post('register',{'site':'x.example','fp':'1a2b3c4d','key':'k'*43}); chk('key value refused',r.status==422)
    r=post('register',{'site':'demo-store.example','fp':'1a2b3c4e'}); chk('second key for same site refused',r.status==409)
    r=post('register',{'site':'x.example','fp':'1a2b3c4d','rotate_by':'2030-01-01T00:00:00Z'}); chk('rotate-by beyond max age refused',r.status==422)
    r=post('ping',{'fp':'0f9e8d7c'}).json(); chk('overdue key ping denied',r['ok'] is False and r['status']=='overdue')
    r=post('ping',{'fp':'55667788'}).json(); chk('retiring key ping ok with warning',r['ok'] and r['status']=='retiring')
    codes=[post('ping',{'fp':'11223344'}).status for _ in range(7)]; chk('ping rate limit 5/min',codes==[200]*5+[429]*2,codes)
    r=post('register',{'site':'new.example','fp':'deadbeef'}); chk('register ok',r.status==200)
    r=post('rotate',{'fp':'deadbeef','new_fp':'cafebabe','overlap_hours':24}); chk('rotate with overlap',r.status==200)
    r=post('revoke',{'fp':'cafebabe','overlap_hours':0}); chk('revoke immediate',r.status==200)
    v=ctx.request.get(base+'/api/log/verify').json(); chk('chain intact',v['ok'],v)
    ex=ctx.request.get(base+'/api/log/export?format=csv'); chk('csv export',ex.status==200 and ex.text().startswith('seq,ts,event,fp'),len(ex.text()))
    chk('no key-like value in export',len(__import__('re').findall(r'(?<![0-9a-f,])[A-Za-z0-9_-]{40,}(?![0-9a-f])',ex.text().replace('\n',' ')))==0)
    # screenshots (reseed for a clean view)
    post('seed',{})
    for name,vw,vh,mob in [('phone',390,844,True),('desktop',1280,900,False)]:
        for th in ['light','dark']:
            c2=b.new_context(viewport={'width':vw,'height':vh},is_mobile=mob,device_scale_factor=2 if mob else 1)
            c2.add_cookies(ctx.cookies())
            p=c2.new_page(); errs=[]; p.on('pageerror',lambda e:errs.append(str(e)[:100]))
            p.goto(base+'/',wait_until='networkidle'); p.select_option('#th',th); p.wait_for_timeout(400)
            p.screenshot(path=f'/downloads/pgkeys-{name}-{th}.png',full_page=True)
            if errs: print('ERR',errs)
            c2.close()
    b.close()
print(sum(o for _,o in res),'of',len(res),'live checks pass')
