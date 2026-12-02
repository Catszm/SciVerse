"""Package local engine dependencies without vendor account UI or remote APIs."""
from pathlib import Path
import json, shutil, hashlib

ROOT=Path(__file__).resolve().parents[1]
DESKTOP=ROOT/'work/apk-analysis/desktop'
PHONE=ROOT/'work/apk-analysis/device-retry/static-resources/app-v3.nobook.com/app-guide/hx/project_app-v3.4.0-guide'
OUT=ROOT/'public/lab-engines'
physics=OUT/'physics'
chemistry=OUT/'chemistry'
rows=json.loads((DESKTOP/'logical-paths.json').read_text(encoding='utf-8'))
known={row['url'] for row in rows}
for row in list(rows):
    path=row['url']
    if path.startswith('/assets/') and path.endswith('.json') and not path.endswith('_conf.json'):
        conf=path[:-5]+'_conf.json'
        filename=hashlib.md5(conf.encode()).hexdigest()+'.nbres'
        if conf not in known and (DESKTOP/'decoded-assets'/filename).is_file():
            rows.append({'url':conf,'file':filename});known.add(conf)
excluded=['/assets/model/data/', '/assets/nb-config', '/assets/nb-bootstrap', '/assets/libs/tinymce/', '/assets/xgplayer']
required={'/physics-libs.min.js','/js/snap.svg-min.js','/js/lodash-4.17.20.min.js','/js/jquery-3.2.1.min.js'}
count=0
for row in rows:
    path=row['url']
    if not(path in required or path.startswith(('/assets/','/physics-libs-chunk/'))):continue
    if any(path.startswith(prefix) for prefix in excluded):continue
    source=DESKTOP/'decoded-assets'/row['file']
    if not source.is_file():source=DESKTOP/'unpacked/resources/app/nbData'/row['file']
    if not source.is_file():continue
    dest=physics/path.lstrip('/')
    dest.parent.mkdir(parents=True,exist_ok=True)
    if not dest.is_file() or dest.stat().st_size!=source.stat().st_size:shutil.copyfile(source,dest)
    count+=1

ids=[342,333,335,327,326,332,315,344,2101,2614,2617,2618,215,183,210,216,156,179]
coverage=json.loads((DESKTOP/'experiment-coverage.json').read_text(encoding='utf-8'))
catalog=[]
groups={1:('电学','ELECTRICITY'),2:('光学','OPTICAL'),3:('声学','ACOUSTIC'),4:('热学','THERMAL'),5:('力学','MECHANICS')}
for id in ids:
    row=next(x for x in coverage if x['id']==id)
    assert row['local_experiment_json'] and row['vendor_vip_flag']==0
    data=json.loads((DESKTOP/'decoded-assets'/row['file']).read_text(encoding='utf-8-sig'))
    module=data['phyData']['properties']['data']['version']
    group,name=groups[module]
    dest=physics/f'scenes/{id}.json';dest.parent.mkdir(parents=True,exist_ok=True)
    dest.write_text(json.dumps(data['phyData'],ensure_ascii=False),encoding='utf-8')
    catalog.append({'id':str(id),'title':row['title'],'topic':group,'module':name,'file':f'scenes/{id}.json'})
(physics/'catalog.json').write_text(json.dumps(catalog,ensure_ascii=False,indent=2),encoding='utf-8')

top=['snap.svg-min.js','lodash-4.17.20.min.js','jquery-3.2.1.min.js','assets/nb-utils.min.js','guide-scene.json']
for rel in top:
    dest=chemistry/rel;dest.parent.mkdir(parents=True,exist_ok=True);shutil.copyfile(PHONE/rel,dest)
for area in ['libs/chem','assets/dependJS']:
    for source in (PHONE/area).rglob('*'):
        if not source.is_file():continue
        dest=chemistry/source.relative_to(PHONE);dest.parent.mkdir(parents=True,exist_ok=True);shutil.copyfile(source,dest)
(chemistry/'catalog.json').write_text(json.dumps([{'id':'oxygen','title':'氧气的助燃性','topic':'气体与燃烧','file':'guide-scene.json'}],ensure_ascii=False,indent=2),encoding='utf-8')
summary={'date':'2026-11-20','physicsScenes':len(catalog),'physicsDependencies':count,'chemistryScenes':1,'notes':'Local standalone engines; no login UI, telemetry or vendor account APIs. Biology deferred.'}
(OUT/'manifest.json').write_text(json.dumps(summary,ensure_ascii=False,indent=2),encoding='utf-8')
print(json.dumps(summary,ensure_ascii=False))
