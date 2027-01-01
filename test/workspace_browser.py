"""Run with uv run --python 3.12 --with pgserver --with psycopg[binary] --with playwright --with pyyaml python test/workspace_browser.py"""
from pathlib import Path
from urllib.request import urlopen
import os, socket, sys, subprocess, tempfile, time, json
import workspace_classification_journey as classification
import pgserver, psycopg, yaml
from playwright.sync_api import sync_playwright, expect

root = Path(__file__).resolve().parents[1]
sys.path.insert(0,str(root/'uat'))
import manual_ingest
stages = sys.argv[1:] or ['search','ask','explore','projects','ideas','ingest','admin','discussions','classification']
out = Path(os.environ.get('CORTEX_SHOTS',tempfile.gettempdir()))
def seed(db):
    paths=[r'C:\Users\demo',r'C:\Users\demo\.codex\worktrees\0f86\AnomalyDetectionPlatform',
        r'C:\Users\demo\.codex\visualizations\2026\09\02\01a06014-d101-7961-96e9-de50c20eaf32',
        r'C:\Users\demo\Documents\Codex\2026-06-22\how',r'e:\programming\agent_swarm',
        r'E:\Programming\agent_swarm',r'E:\Programming\AnomalyDetectionPlatform',
        r'E:\Programming\DARPA',r'E:\Programming\Franki.Api',r'E:\Programming\franki-iac',
        r'E:\Programming\Researcher',r'E:\Programming\Quorum',r'E:\Programming\Zebra']
    for i,path in enumerate(paths):
        key=f'chat{i}'
        db.execute("INSERT INTO projects VALUES('sample-paths',%s,'include')",(path,))
        db.execute("INSERT INTO chats(account,id,project,title,choice,imported) VALUES('sample-paths',%s,%s,%s,'include',now())",(key,path,{2:'Latency by model',3:'Compare training runs'}.get(i,'Project notes')))
        db.execute("INSERT INTO turns(account,id,turn,role,body,source_time) VALUES('sample-paths',%s,'1','user',%s,now())",(key,'Review results for '+key))
    for i,topic in enumerate(['Policy transfer','Encoder tuning','Agent coordination','Fraud detection','Search relevance','GPU scheduling']):
        for j,variant in enumerate(['baseline','experiment','validation','training','evaluation','benchmark','results','review']):
            key=f'study{i}-{j}'
            project=['Researcher','Quorum','Cortex'][j%3]
            db.execute("INSERT INTO chats(account,id,project,title,choice,imported) VALUES('studies',%s,%s,%s,'include',now())",(key,project,topic+' '+variant))
            db.execute("INSERT INTO turns(account,id,turn,role,body,source_time) VALUES('studies',%s,'1','user',%s,now())",(key,topic+' '+variant+' '+['distillation skills','embeddings precision','roles messages','anomaly signals','ranking precision','memory allocation'][i]))
    for project in ['Atlas','Beacon']:
        db.execute("INSERT INTO projects VALUES('demo',%s,'include')",(project,))
        db.execute("INSERT INTO chats(account,id,project,title,choice,imported) VALUES('demo',%s,%s,%s,'include',now())",(project,project,project+' recovery plan'))
        db.execute("INSERT INTO turns(account,id,turn,role,body,source_time) VALUES('demo',%s,'1','user',%s,now())",(project,'We chose checkpoints for '+project+' recovery.'))
    db.execute("INSERT INTO projects VALUES('other','Delta','include')")
    db.execute("""INSERT INTO documents(account,id,title,kind,pages,folder_source)
        SELECT 'other','x'||n,'Inventory '||lpad(n::text,2,'0'),'file','["Material"]'::jsonb,'{"project":"Delta"}'::jsonb
        FROM generate_series(1,28) n""")
    db.execute("INSERT INTO workers VALUES('studio',now(),1)")
    db.execute("INSERT INTO watched_folders(device,account,kind,folder,enabled,origin) VALUES('studio','demo','markdown','notes',true,'notes')")

def journey(t,stage,width):
    def click(name):t.get_by_text(name,exact=True).first.click()
    def shows(text):expect(t.locator('main')).to_contain_text(text)
    if stage=='admin':
        snapshot=home/'control/containers.json'
        def publish(age):
            snapshot.write_text(json.dumps(dict(checked=int(time.time()*1000)-age,containers=[dict(stack='app',service='server',state='unhealthy',secret='hidden')])))
        publish(61000)
    if stage=='discussions':
        with psycopg.connect(ds) as db:
            db.execute("INSERT INTO projects VALUES('segments','Research','include') ON CONFLICT DO NOTHING")
            db.execute("INSERT INTO chats(account,id,project,title,choice,imported) VALUES('segments','demo','Research','Architecture notes','include',now()) ON CONFLICT DO NOTHING")
            for i,text in enumerate(['Can we transfer memory between model architectures?', 'Direct **transfer** depends on compatible dimensions.', 'Why?', 'Different dimensions require a mapping.', 'New topic: when is lunch?', 'Lunch is at noon.']):
                db.execute("""INSERT INTO turns(account,id,turn,position,role,body,source_time)
                    VALUES('segments','demo',%s,%s,%s,%s,now()) ON CONFLICT(account,id,turn) DO UPDATE SET body=excluded.body""",
                    (str(i),i,'assistant' if i%2 else 'user',text))
        t.goto(origin+'/workspace#search')
        t.locator('#scope select').first.select_option('segments')
        t.fill('#query','transfer')
        t.press('#query','Enter')
        shows('2 matching passages')
        card=t.locator('.discussion')
        expect(card).to_have_count(1)
        expect(card.locator('strong:visible')).to_contain_text('transfer')
        expect(card).to_contain_text('Later in this discussion')
        expect(card).not_to_contain_text('Lunch is at noon')
        classification.a11y(t,'discussion-card',width,out)
        t.screenshot(path=str(out/f'discussion-card-{width}.png'),full_page=True)
        click('View discussion')
        d=t.locator('dialog')
        expect(d).to_contain_text('require a mapping')
        expect(d).not_to_contain_text('lunch')
        expect(d.locator('.match')).to_have_count(2)
        d.get_by_text('Open full chat',exact=True).click()
        expect(d).to_contain_text('Lunch is at noon')
        d.get_by_text('Back to discussion').click()
        expect(d).to_contain_text('require a mapping')
        classification.a11y(t,'discussion-open',width,out)
        t.screenshot(path=str(out/f'discussion-open-{width}.png'))
        t.keyboard.press('Escape')
        click('+ Add matches to context')
        t.click('#context')
        expect(d).to_contain_text('compatible dimensions')
        expect(d).to_contain_text('Can we transfer')
        expect(d).not_to_contain_text('require a mapping')
        t.keyboard.press('Escape')
        click('Select matches')
        t.get_by_text('Search options',exact=True).evaluate('e=>e.parentNode.open=true')
        click('Ask about selection')
        t.fill('#question','Can we transfer memory?')
        t.get_by_role('button',name='Ask Cortex').click()
        shows('2 matching passages')
        expect(card).to_have_count(1)
        click('Explore')
        t.fill('[aria-label="Task or source terms"]','transfer')
        click('Find relevant work')
        shows('2 matching passages')
        click('Timeline')
        expect(card).to_have_count(2)
        click('Projects')
        expect(card).to_have_count(2)
        with psycopg.connect(ds) as db:
            db.execute("UPDATE turns SET body='Changed answer' WHERE account='segments' AND turn='3'")
        card.filter(has_text='transfer').get_by_text('View discussion',exact=True).click()
        expect(d).to_contain_text('Discussion changed')
        t.keyboard.press('Escape')
        assert t.evaluate('document.documentElement.scrollWidth<=innerWidth')
        print('PASS discussions',width,flush=True)
        return
    t.goto(origin+'/workspace#'+stage)
    t.locator('main h1').first.wait_for()
    t.wait_for_timeout(220)
    if stage=='search':
        t.fill('#query','recovery')
        t.press('#query','Enter')
        shows('Atlas recovery')
        t.locator('.open-source').first.click()
        expect(t.locator('dialog')).to_contain_text('checkpoints')
        t.keyboard.press('Escape')
        t.locator('.pin').first.click()
        t.click('#context')
        expect(t.locator('dialog')).to_contain_text('checkpoints')
        t.keyboard.press('Escape')
        t.fill('#query','noresult98765')
        click('Search memory')
        shows('No matching')
        t.fill('#query','recovery')
        click('Search memory')
        shows('Atlas recovery')
        t.get_by_label('Search in').select_option(label='Other projects')
        t.fill('#query','recovery')
        click('Search memory')
        shows('Beacon recovery')
        assert 'Atlas recovery' not in t.locator('main').inner_text()
    if stage=='ask':
        t.fill('#question','recovery')
        t.get_by_role('button',name='Ask Cortex').click()
        shows('Source excerpts')
        click('New question')
        click('Investigate')
        t.fill('#question','recovery')
        t.get_by_role('button',name='Ask Cortex').click()
        shows('Local inference is off')
        shows('No new evidence was searched')
        expect(t.locator('#question')).to_have_value('recovery')
        click('Search passages instead')
        shows('Atlas recovery plan')
        click('Ask')
        expect(t.locator('#question')).to_have_value('recovery')
        expect(t.locator('main')).not_to_contain_text('Investigating…')
        t.route('**/api/evidence/guidance',lambda route:route.fulfill(json={'stop':'model unavailable','receipts':[{'stage':'understand','reason':'invalid output'}]}),times=1)
        t.get_by_role('button',name='Ask Cortex').click()
        shows('The model replied')
        click('Check models')
        shows('Models & GPUs')
        click('Ask')
        expect(t.locator('#question')).to_have_value('recovery')
    if stage=='explore':
        t.fill('[aria-label="Task or source terms"]','recovery')
        click('Find relevant work')
        shows('Atlas recovery')
        click('Topics')
        shows('No saved topics')
        click('Library')
        shows('Atlas recovery')
        click('Timeline')
        shows('checkpoints')
        click('Knowledge graph')
        shows('2 of 2 current passages')
        canvas=t.locator('.kgCanvas canvas')
        canvas.scroll_into_view_if_needed()
        canvas.hover()
        pixel=canvas.evaluate("""c=>{
            const {width:w,height:h}=c,p=c.getContext('2d').getImageData(0,0,w,h).data
            for(let y=65;y<h-10;y++)for(let x=10;x<w-10;x++){
                const i=4*(w*y+x)
                if(p[i]===112&&p[i+1]===202&&p[i+2]===255)return {x,y:y+4}
            }
        }""")
        assert pixel
        canvas.click(position=pixel)
        shows('Connected nodes')
        click('← All nodes')
        canvas.hover()
        before=canvas.screenshot()
        t.mouse.wheel(0,-120)
        t.wait_for_timeout(150)
        zoomed=canvas.screenshot()
        assert zoomed!=before
        t.mouse.down()
        point=canvas.bounding_box()
        t.mouse.move(point['x']+80,point['y']+160,steps=6)
        t.mouse.up()
        assert canvas.screenshot()!=zoomed
        click('Fit graph')
        canvas.press('ArrowRight')
        canvas.press('Home')
        t.get_by_role('button',name='Zoom in').click()
        t.get_by_role('button',name='Zoom out').click()
        t.get_by_label('Search knowledge graph').fill('Atlas')
        click('Search graph')
        shows('1 match')
        t.locator('.kgEntry').first.click()
        shows('Connected nodes')
        click('Read source')
        expect(t.locator('dialog')).to_contain_text('checkpoints')
        t.keyboard.press('Escape')
        t.locator('.kgSide .pin').first.click()
        shows('In context')
        click('← All nodes')
        t.get_by_label('Color by').select_option('Project')
        t.get_by_label('Level',exact=True).select_option('Overview')
        shows('1 node')
        t.get_by_label('Level',exact=True).select_option('Evidence')
        t.get_by_label('Search knowledge graph').fill('missinggraph987')
        click('Search graph')
        shows('No matching passages')
        click('Clear')
        shows('2 of 2 current passages')
        click('Connections')
        shows('Select two passages')
        t.get_by_label('Connection question').fill('recovery')
        click('Find connections')
        shows('Could not plan a search')
        shows('Local inference is off')
        click('Search passages instead')
        shows('Atlas recovery plan')
        click('Explore')
        expect(t.get_by_label('Connection question')).to_have_value('recovery')
        click('Hierarchy')
        t.get_by_role('button',name='Atlas · 1').first.click()
        shows('Supporting material')
        t.get_by_role('button',name='Conversations · 1').click()
        shows('Atlas recovery plan')
        t.get_by_label('Search in',exact=True).select_option('Other projects')
        expect(t.get_by_role('button',name='Beacon · 1')).to_be_visible()
        expect(t.locator('main')).not_to_contain_text('Atlas recovery plan')
        t.locator('#scope select').first.select_option('other')
        click('Hierarchy')
        t.get_by_role('button',name='Delta · 28').click()
        shows('Showing 1–25 of 28')
        click('Next records')
        shows('Showing 26–28 of 28')
        shows('Inventory 28')
        click('Previous records')
        shows('Inventory 01')
        t.locator('#scope select').first.select_option('sample-paths')
        click('Hierarchy')
        nodes=t.locator('.branchNode')
        expect(nodes).to_have_count(12)
        assert all('\\' not in x for x in nodes.all_inner_texts())
        shows('Latency by model')
        expect(t.get_by_role('button',name='Anomaly Detection Platform · Worktree')).to_be_visible()
        classification.a11y(t,'project-tree',width,out)
        t.screenshot(path=str(out/f'workspace-projects-tree-{width}.png'))
        search=t.get_by_role('searchbox',name='Filter projects by name or path')
        search.fill('missing folder')
        shows('No matching projects')
        search.fill('worktrees')
        expect(nodes).to_have_count(1)
        search.fill('')
        click('More branches')
        nodes.first.click()
        click('↑ All projects')
        expect(nodes).to_have_count(1)
        t.get_by_role('searchbox',name='Filter projects by name or path').fill('agent swarm')
        expect(nodes).to_have_count(2)
        nodes.first.click()
        click('Project path or ID')
        shows(r'E:\Programming\agent_swarm')
        shows('Review results for chat5')
        t.locator('#scope select').first.select_option('studies')
        click('Knowledge graph')
        shows('48 of 48')
        t.get_by_label('Search knowledge graph').fill('transfer')
        click('Search graph')
        shows('8 matches')
        classification.a11y(t,'graph',width,out)
        t.locator('main h1').scroll_into_view_if_needed()
        t.evaluate('window.scrollTo(0,0)')
        t.screenshot(path=str(out/f'knowledge-graph-{width}.png'))
        t.get_by_label('Search in',exact=True).select_option('Current project')
        shows('12 of 12')
        shows('2 of 2 matches')
        expect(t.locator('.kgSide')).not_to_contain_text('Researcher')
        t.get_by_label('Search in',exact=True).select_option('Other projects')
        shows('36 of 36')
        shows('6 of 6 matches')
        expect(t.locator('.kgSide')).not_to_contain_text('Cortex')
    if stage=='projects':
        shows('Atlas recovery')
        assert 'Beacon recovery' not in t.locator('main').inner_text()
        click('Decisions')
        shows('Inferred candidates')
        click('Open questions')
        shows('No matching material')
        click('Activity')
        click('Prepare context')
        assert 'checkpoints' in t.locator('dialog textarea').input_value()
        t.keyboard.press('Escape')
        t.get_by_label('Working on').select_option('Beacon')
        shows('Beacon recovery')
    if stage=='ideas':
        t.fill('#idea','Check stale leases')
        click('Save idea')
        click('Edit')
        t.fill('#idea','Verify ownership before writing')
        click('Save revision')
        click('History')
        expect(t.locator('dialog')).to_contain_text('Check stale leases')
        t.keyboard.press('Escape')
        t.reload()
        shows('Verify ownership before writing')
        def idea(**params):
            return t.request.post(origin+'/api/evidence/ideas',headers={'origin':origin},data=dict(account='demo',project='Atlas',**params))
        current=idea(action='list').json()['ideas'][0]
        assert idea(action='save',id=current['id'],revision=1,status='Draft',body='obsolete').status==409
        assert idea(action='save',status='Draft',body='missing',passages=[dict(passage='999999',project='Atlas')]).status==409
        t.get_by_label('Working on').select_option('Beacon')
        shows('No ideas saved')
        t.get_by_label('Working on').select_option('Atlas')
        shows('Verify ownership before writing')
    if stage=='ingest':
        t.on('dialog',lambda d:d.accept())
        t.get_by_label('Research notes',exact=True).check()
        click('Save as default scheduled ingest')
        click('Save scheduled default')
        shows('Saved. See Admin')
        click('Start ingest')
        click('Stop ingest')
        shows('Stop requested')
        manual_ingest.process_request(home,home/'control')
        shows('Stopped')
        expect(t.locator('main')).not_to_contain_text('Queued')
        click('Configure & download agent')
        expect(t.locator('dialog')).to_contain_text('Workstation agent')
        t.keyboard.press('Escape')
    if stage=='admin':
        shows('Status expired')
        expect(t.locator('main')).not_to_contain_text('unhealthy')
        publish(0)
        assert 'hidden' not in t.request.get(origin+'/api/containers').text()
        assert t.request.get(origin+'/api/containers',headers={'x-cortex-database':'test'}).status==403
        click('Refresh')
        shows('Cortex · server')
        shows('unhealthy')
        shows('studio')
        shows('notes on studio')
        click('Check encoder')
        shows('Not configured')
        t.on('dialog',lambda d:d.accept())
        shows('Awaiting controller')
        switch=t.get_by_role('button',name='Enable local inference',exact=True)
        if not switch.count():
            click('Disable local inference')
            expect(switch).to_be_visible()
        switch.click()
        shows('Disable local inference')
        click('Disable local inference')
        shows('Enable local inference')
        click('Disable remote inference')
        shows('Saved remote routes are inactive')
        assert t.request.get(origin+'/api/remote-inference').json()['enabled'] is False
        click('Refresh')
        shows('Enable remote inference')
        shows('Enable local inference')
        t.get_by_role('heading',name='Models & GPUs').locator('..').screenshot(path=str(out/f'workspace-remote-{width}.png'))
        click('Enable remote inference')
        shows('Disable remote inference')
        assert t.request.get(origin+'/api/remote-inference').json()['enabled'] is True
        with t.expect_response(lambda r:r.url.endswith('/api/model-routing') and r.request.method=='POST') as saved:
            t.get_by_role('button',name='Save route').first.click()
        assert saved.value.ok
        with psycopg.connect(ds) as db:
            assert db.execute('SELECT count(*) FROM llm_task_routing').fetchone()[0]==1
        t.locator('#scope select').first.select_option('other')
        shows('None in this workspace')
        shows('28 unclassified')
        click('Inspect unclassified')
        shows('Inventory 01')
        click('Next records')
        click('Inventory 28')
        expect(t.locator('dialog')).to_contain_text('Material')
        t.keyboard.press('Escape')
        expect(t.locator('main')).not_to_contain_text('notes on studio')
        t.locator('#scope select').first.select_option('demo')
        shows('notes on studio')
        click('Refresh')
        shows('System status')
        if 'ingest' in stages:
            click('Edit in Ingest')
            expect(t.get_by_label('Research notes',exact=True)).to_be_checked()
            click('Admin')
            shows('notes on studio')
    if stage=='admin':
        review=t.get_by_label('Review scope',exact=True)
        expect(review).to_be_visible()
        expect(t.get_by_text('null',exact=True)).to_have_count(0)
        assert review.bounding_box()['height']==t.locator('#scope select').first.bounding_box()['height']
        if width>=1080:
            heading=t.get_by_role('heading',name='Classification coverage').bounding_box()
            field=review.bounding_box()
            assert abs(heading['y']+heading['height']/2-field['y']-field['height']/2)<1
    t.locator('.skip').focus()
    t.keyboard.press('Enter')
    expect(t.locator('main')).to_be_focused()
    assert t.url.endswith('#'+stage)
    t.wait_for_timeout(120)
    assert t.evaluate("document.documentElement.scrollWidth<=innerWidth"),stage
    t.screenshot(path=str(out/f"workspace-{stage}-{width}.png"),full_page=True)
    t.click('#theme')
    assert t.evaluate("document.documentElement.scrollWidth<=innerWidth")
    print('PASS',stage,width,flush=True)

with tempfile.TemporaryDirectory() as tmp:
    home=Path(tmp)
    dbserver=pgserver.get_server(home/'db')
    ds=dbserver.get_uri()
    with socket.socket() as sock:
        sock.bind(('127.0.0.1',0))
        port=str(sock.getsockname()[1])
    origin='http://127.0.0.1:'+port
    (home/'control').mkdir()
    (home/'control/manual-sources.json').write_text(json.dumps([dict(id='notes',label='Research notes',kind='saved-pdf',account='demo')]))
    config=yaml.safe_load((root/'config.yaml').read_text(encoding='utf8'))
    fixture={k:config[k] for k in ['version','routes','tasks','localRuntime','investigation']}
    fixture.update(gpu='GPU-00000000-0000-4000-8000-000000000001',settings=dict(CORTEX_OPEN_UI_ORIGIN=origin,CORTEX_REPLAY_CONTROL=(home/'control').as_posix()))
    (home/'config.yaml').write_text(json.dumps(fixture))
    env=dict(os.environ,DATABASE_URL=ds,ADMIN_TOKEN='disposable-workspace-test-secret',WORKERS=json.dumps({'studio':{'token':'fixture-worker-secret-for-browser-only','accounts':['demo']}}),HOST='127.0.0.1',PORT=port,CORTEX_CONFIG=str(home/'config.yaml'),CORTEX_API_URL=origin)
    proc=subprocess.Popen(['node','src/server.mjs'],cwd=root,env=env,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
    try:
        for _ in range(150):
            try:
                with urlopen(origin,timeout=1) as r:assert b'Cortex' in r.read()
                break
            except OSError:
                if proc.poll() is not None:raise RuntimeError('server failed')
                time.sleep(.1)
        with psycopg.connect(ds) as db:
            seed(db)

        with sync_playwright() as pw:
            browser=pw.chromium.launch(executable_path=os.getenv('CORTEX_BROWSER'))
            for stage in sorted(stages,key=lambda stage:stage=='classification'):
                if stage=='classification':
                    with psycopg.connect(ds) as db: classification.seed(db)
                for width in map(int,os.environ.get('CORTEX_TEST_WIDTHS','1440,390').split(',')):
                    t=browser.new_page(viewport={'width':width,'height':940})
                    t.set_default_timeout(3500)
                    errors=[]
                    t.on('pageerror',lambda e:errors.append(str(e)))
                    t.on('response',lambda r:print(r.status,r.url) if r.status>=400 else None)
                    try:
                        if stage=='classification':
                            with psycopg.connect(ds) as db: classification.run(t,origin,width,out,db)
                        else: journey(t,stage,width)
                    except Exception:
                        print(errors,ascii(t.locator('body').inner_text()[:950]))
                        raise
                    assert not errors,errors
                    t.close()
            browser.close()
    finally:
        proc.terminate()
        proc.wait()
        dbserver.cleanup()
