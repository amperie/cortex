"""Browser acceptance for classification in the workspace. Run via workspace_browser.py."""
import json, os
from time import perf_counter
from playwright.sync_api import expect

def a11y(t,name,width,out):
    script=os.environ.get('CORTEX_AXE_SCRIPT')
    if not script:
        return
    if not t.evaluate("Boolean(window.axe)"):
        t.route('**/__test_axe.js',lambda route:route.fulfill(path=script,content_type='text/javascript'),times=1)
        t.add_script_tag(url='/__test_axe.js')
    result=t.evaluate("""async()=>await axe.run(document,{runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21a','wcag21aa','wcag22aa']}})""")
    issues=[(v['id'],[n['target'] for n in v['nodes']]) for v in result['violations']]
    (out/f'classification-{name}-{width}-accessibility.json').write_text(json.dumps({'violations':issues,'passes':len(result['passes']),'incomplete':len(result['incomplete'])}))
    assert not issues,issues
def seed(db):
    """
    Seed one already-imported chat and its validated prediction receipt. The
    browser uses real scoped HTTP requests and PostgreSQL for every user action.
    """
    db.execute("INSERT INTO chats(account,id,project,title,choice) VALUES('demo','mixed','Atlas','Checkpoint design session','include')")
    db.execute("""INSERT INTO turns(account,id,turn,role,body,position) VALUES
      ('demo','mixed','a','user','We chose a checkpoint for Atlas',0),
      ('demo','mixed','b','user','Switching to Beacon: what happened in the retry experiment?',1),
      ('demo','mixed','b2','assistant','The measured retry rate fell to two percent.',2),
      ('demo','mixed','a2','user','Back to Atlas for the rollback policy.',3)""")
    db.execute("""INSERT INTO exchange_predictions(account,chat,anchor,revision,source_project,project,content_type,evidence_turn,excerpt,route)
      SELECT 'demo','mixed',anchor,revision,'Atlas','Beacon','reported_result','b2','retry rate fell','fixture'
      FROM chat_exchange_members('demo','mixed') WHERE anchor='b'""")
    folder=db.execute("SELECT id::text FROM watched_folders WHERE account='demo' AND folder='notes'").fetchone()[0]
    declaration=dict(project='Beacon',content_type='result',title='Retry comparison',references=[
        dict(type='mlflow_run',run_id='r1',tracking_instance='fixture'),
        dict(type='git_revision',repository='example/checkpoints',commit='a'*40)])
    docs=[
      ('report','markdown','retry.md',dict(project='Beacon',folderId=folder,device='studio'),['---\ncontent_type: result\nproject: Beacon\n---\nTwo runs compared. Retry rate fell.']),
      ('candidate','markdown','Field observation',dict(project='Unassigned'),['Beacon restart reached the control target.']),
      ('orbit','markdown','Launch brief',dict(project='Atlas'),['Project requirements.']),
      ('untyped','markdown','scratch.md',dict(project='Atlas',folderId=folder,device='studio'),['Working notes on checkpoint coverage.']),
      ('readme','github','README.md',dict(project='Atlas',content='text',commit='a'*40,path='README.md'),['How to run the tests.']),
      ('code','github','src/retry.py',dict(project='Atlas',content='text',commit='a'*40,path='src/retry.py'),['def retry(): pass'])]
    for ident,kind,title,source,pages in docs:
        db.execute('INSERT INTO documents(account,id,title,kind,pages,folder_source) VALUES(%s,%s,%s,%s,%s::jsonb,%s::jsonb)',
                   ('demo',ident,title,kind,json.dumps(pages),json.dumps(source)))
    db.execute("INSERT INTO document_note_declarations(account,id,declaration) VALUES('demo','report',%s::jsonb) ON CONFLICT(account,id) DO UPDATE SET declaration=excluded.declaration",(json.dumps(declaration),))
    db.execute("INSERT INTO document_note_declarations VALUES('demo','orbit',%s::jsonb) ON CONFLICT(account,id) DO UPDATE SET declaration=excluded.declaration",(json.dumps(dict(project='orbit-id',project_name='Orbit Research',content_type='description')),))
    db.execute("SELECT set_config('cortex.account','demo',true),set_config('cortex.project','Beacon',true)")
    db.execute("INSERT INTO source_records(account,project,source,native_id) VALUES('demo','Beacon','mlflow-runs','r1')")
    version=db.execute("""INSERT INTO source_versions(account,project,source,native_id,content_hash,payload)
      VALUES('demo','Beacon','mlflow-runs','r1','hash',%s::jsonb) RETURNING version""",(json.dumps(dict(
          title='Retry benchmark run',kind='run',tracking_instance='fixture',experiment='exp',status='FINISHED',metrics={'retry_rate':0.02})),)).fetchone()[0]
    db.execute("UPDATE source_records SET current_version=%s WHERE native_id='r1'",(version,))

def run(t,origin,width,out,db):
    # Keep the seeded review candidate and folder state equivalent at each viewport.
    db.execute("DELETE FROM exchange_corrections WHERE account='demo' AND chat='mixed'")
    db.execute("UPDATE watched_folders SET default_content_type=NULL WHERE account='demo'")
    db.execute("DELETE FROM document_project_reviews WHERE account='demo' AND id='candidate'")
    db.execute("INSERT INTO document_project_reviews(account,id,source_revision,suggested,quote) SELECT account,id,revision,'Beacon','Beacon restart' FROM classified_documents WHERE account='demo' AND id='candidate'")
    db.commit()
    t.goto(origin+'/workspace#explore')
    t.get_by_role('button',name='Hierarchy',exact=True).click()
    t.get_by_role('button',name='Beacon · 4',exact=True).click()
    t.get_by_role('button',name='Experiment results · 2',exact=True).press('Enter')
    expect(t.get_by_role('heading',name='Experiment results · 2')).to_be_focused()
    expect(t.get_by_role('button',name='Result reports · 1')).to_be_visible()
    expect(t.get_by_role('button',name='Experiment runs · 1')).to_be_visible()
    expect(t.locator('main')).to_contain_text('Showing 1–2 of 2')
    t.screenshot(path=str(out/f'workspace-hierarchy-{width}.png'),full_page=True)
    a11y(t,'hierarchy',width,out)
    t.get_by_role('button',name='Result reports · 1').click()
    t.get_by_role('button',name='Retry comparison',exact=True).click()
    expect(t.locator('dialog')).to_contain_text('Two runs compared')
    t.keyboard.press('Escape')
    expect(t.get_by_role('button',name='Retry comparison',exact=True)).to_be_focused()
    t.get_by_text('↑ Experiment results',exact=True).click()
    expect(t.get_by_role('button',name='Experiment runs · 1')).to_be_visible()
    t.goto(origin+'/workspace#search')
    main=t.locator('main')
    t.get_by_role('button',name='Browse by content').click()
    t.get_by_label('Working on').select_option('Beacon')
    t.get_by_label('Search in',exact=True).select_option('Current project')
    show=t.get_by_label('Show',exact=True)
    show.select_option('conversation')
    expect(main).to_contain_text('Suggested project Beacon · From Atlas')
    t.get_by_role('button',name='Checkpoint design session').click()
    d=t.locator('dialog')
    expect(d).to_contain_text('The measured retry rate fell')
    expect(d).not_to_contain_text('Back to Atlas')
    expect(d).not_to_contain_text('We chose a checkpoint')
    a11y(t,'exchange',width,out)
    t.screenshot(path=str(out/f'classification-exchange-{width}.png'))
    t.keyboard.press('Escape')
    expect(t.get_by_role('button',name='Checkpoint design session')).to_be_focused()
    t.get_by_role('button',name='Checkpoint design session').click()
    select_requests=[]
    def capture(request):
        if request.url.endswith('/api/evidence/select'): select_requests.append(request.post_data_json)
    t.on('request',capture)
    d.get_by_role('button',name='Ask about this evidence').click()
    t.get_by_label('Your question').fill('What changed in the retry experiment?')
    t.get_by_role('button',name='Ask Cortex').click()
    expect(main).to_contain_text('Source excerpts',timeout=12000)
    a11y(t,'ask',width,out)
    t.screenshot(path=str(out/f'classification-ask-{width}.png'))
    expect(main).not_to_contain_text('Back to Atlas')
    expect(main).not_to_contain_text('We chose a checkpoint')
    expected={str(r[0]) for r in db.execute("SELECT passage FROM hydrated_passages WHERE account='demo' AND project='Atlas' AND current AND kind='chat' AND record='mixed' AND part IN ('b','b2')").fetchall()}
    assert expected and select_requests and set(select_requests[-1]['passages'])==expected
    db.execute("UPDATE chats SET choice='skip' WHERE account='demo' AND id='mixed'")
    db.commit()
    t.get_by_label('Follow-up question').fill('Which metric was used?')
    t.get_by_role('button',name='Ask Cortex').click()
    expect(main).to_contain_text('Evidence changed')
    assert len(select_requests)==1
    expect(main).not_to_contain_text('The measured retry rate fell')
    db.execute("UPDATE chats SET choice='include' WHERE account='demo' AND id='mixed'")
    db.commit()
    t.get_by_role('button',name='Return to Find results').click()
    expect(show).to_have_value('conversation')
    # A cached match cannot open old text or bypass a revoked source project.
    db.execute("UPDATE chats SET title='Revised label' WHERE account='demo' AND id='mixed'")
    db.execute("UPDATE turns SET body=body||' <edit>' WHERE account='demo' AND id='mixed' AND turn='b2'")
    db.commit()
    t.get_by_role('button',name='Checkpoint design session').click()
    expect(d.get_by_role('button',name='Refresh results')).to_be_visible()
    expect(d).to_contain_text('Evidence changed')
    expect(d).not_to_contain_text('The measured retry rate fell')
    t.keyboard.press('Escape')
    db.execute("UPDATE turns SET body=replace(body,' <edit>','') WHERE account='demo' AND id='mixed' AND turn='b2'")
    db.execute("UPDATE chats SET title='Checkpoint design session',choice='skip' WHERE account='demo' AND id='mixed'")
    db.commit()
    t.get_by_role('button',name='Checkpoint design session').click()
    expect(d).to_contain_text('Evidence unavailable')
    expect(d).not_to_contain_text('The measured retry rate fell')
    d.get_by_role('button',name='Refresh results').click()
    expect(main).not_to_contain_text('Checkpoint design session')
    db.execute("UPDATE chats SET choice='include' WHERE account='demo' AND id='mixed'")
    db.commit()
    nav=t.get_by_role('navigation',name='Browse evidence hierarchy')
    # Time input to a rendered, usable destination on this fixture.
    def step(name, action, ready):
        start=perf_counter()
        action()
        ready()
        print(f'UI {width} {name} {(perf_counter()-start)*1000:.0f} ms',flush=True)
    step('all content',lambda:nav.get_by_role('button',name='All content',exact=True).click(),
         lambda:expect(nav.get_by_role('button',name='Experiment results',exact=True)).to_be_visible())
    nav.get_by_role('button',name='Experiment results',exact=True).click()
    step('open reports',lambda:nav.get_by_role('button',name='Result reports',exact=True).press('Enter'),
         lambda:expect(t.get_by_role('button',name='Retry comparison',exact=True)).to_be_visible())
    expect(nav.locator('[aria-current="location"]')).to_be_focused()
    expect(nav.get_by_role('button',name='Result reports',exact=True)).to_have_count(0)
    expect(show).to_have_value('result')
    nav.get_by_role('button',name='Experiment results',exact=True).click()
    expect(show).to_have_value('results')
    t.get_by_role('button',name='Retry comparison',exact=True).click()
    expect(d).to_contain_text('Two runs compared')
    expect(d.locator('blockquote').first).not_to_contain_text('content_type:')
    d.get_by_text('Show original Markdown',exact=True).click()
    expect(d.locator('pre')).to_contain_text('content_type: result')
    expect(d).to_contain_text('Matched tracking instance and run ID')
    t.get_by_role('button',name='Run r1').click()
    expect(d).to_contain_text('Retry benchmark run')
    expect(d).to_contain_text('0.02')
    d.get_by_role('button',name='Back to Retry comparison').click()
    expect(d).to_contain_text('Two runs compared')
    t.keyboard.press('Escape')
    t.get_by_label('Contains words').fill('impossible-lookup')
    t.get_by_role('button',name='Find evidence').click()
    expect(main).to_contain_text('No matching evidence')
    t.get_by_role('button',name='Clear search words',exact=True).click()
    expect(show).to_have_value('results')
    expect(t.get_by_label('Contains words')).to_be_focused()
    expect(main).to_contain_text('Retry comparison')
    nav.get_by_role('button',name='All content',exact=True).click()
    expect(main).to_contain_text('Retry comparison')
    a11y(t,'find',width,out)
    t.screenshot(path=str(out/f'classification-find-{width}.png'))
    assert t.evaluate('document.documentElement.scrollWidth<=innerWidth')
    t.get_by_role('link',name='Admin',exact=True).click()
    expect(main).to_contain_text('Awaiting human review · 2')
    t.screenshot(path=str(out/f'workspace-coverage-{width}.png'),full_page=True)
    t.get_by_role('button',name='Review assignments',exact=True).click()
    expect(main).to_contain_text('Checkpoint design session')
    t.get_by_label('Default content type for notes').select_option('description')
    t.get_by_role('button',name='Preview change').click()
    expect(main).to_contain_text('1 existing file would change')
    t.get_by_role('button',name='Apply default').click()
    expect(main).to_contain_text('Folder default saved')
    expect(main).to_contain_text('Checkpoint design session')
    t.get_by_role('button',name='Checkpoint design session').click()
    expect(d).to_contain_text('retry experiment')
    t.keyboard.press('Escape')
    a11y(t,'review',width,out)
    t.screenshot(path=str(out/f'classification-review-{width}.png'),full_page=True)
    candidate=main.locator('.line').filter(has=t.get_by_role('button',name='Field observation'))
    candidate.get_by_role('button',name='Confirm project').click()
    expect(candidate).to_have_count(0)
    expect(main).to_contain_text('Awaiting human review · 1')
    t.get_by_role('button',name='Keep source project').click()
    expect(main).to_contain_text('No suggested project assignments')
    expect(main).to_contain_text('Awaiting human review · 0')
    expect(main.get_by_text('No suggested project assignments to review in this scope.',exact=True)).to_be_focused()
    t.get_by_role('link',name='Search',exact=True).click()
    show.select_option('conversation')
    expect(main).not_to_contain_text('Checkpoint design session')
    t.get_by_label('Working on').select_option('Atlas')
    expect(main).to_contain_text('Checkpoint design session')
    show.select_option('description')
    expect(main).to_contain_text('scratch.md')
    t.get_by_label('Working on').select_option(label='Orbit Research')
    expect(main).to_contain_text('Launch brief')
    expect(main).to_contain_text('Orbit Research')
    assert t.evaluate('document.documentElement.scrollWidth<=innerWidth')
    # Keyboard, text labels, and recoverable heading/main landmarks.
    assert t.get_by_role('main').count()==1
    assert t.get_by_role('heading',level=1).count()==1
    assert t.locator('select').evaluate_all('(els)=>els.every(e=>e.labels.length>0)')
    print('PASS classification',width,flush=True)
