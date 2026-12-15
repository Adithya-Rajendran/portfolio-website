# Room construction, preflight and render queues for the Arcadia portfolio
import argparse
import json
import os
from pathlib import Path
import re
import sys
import arcadia_tools
from arcadia_tools.bundle import digest
from arcadia_tools.render import Job, run
from arcadia_tools.workflow import open_project
from arcadia_tools.worker import Worker

here = Path(__file__).resolve().parent
root = here.parent
sys.path.insert(0, str(root/'tools'))
import geomcheck

project = open_project(here/'production.json',root=root)
kit = Path(arcadia_tools.__file__).parent

def columns(s):
    values = s.split(',')
    if not values or len(set(values)) != len(values) or '' in values:
        raise ValueError('Choose distinct names')
    return values

def build(room, work, threads):
    job, = project.jobs([room],['build'])
    env = dict(ARCADIA_TOOLS=str(kit.parent), CHECK_ROUTES='strict')
    blender = os.environ.get("BLENDER","blender")
    logs = work/'logs'
    result = run(job,root,logs,blender=blender,threads=threads,env=env)
    line, = (s for s in Path(result['log']).read_text().splitlines() if s.startswith('CHECK '+room+' '))
    report = json.loads(line.split(' ',2)[2])
    model = here/(room+'.blend')
    out = work/'checks'/(room+'.glb')
    mesh = Job('preflight-'+room,str(kit/'geometry_export.py'),str(model),(str(out),'Lobby','FX'),(str(out),))
    run(mesh,root,logs,blender=blender,threads=threads)
    found = geomcheck.check(str(out))
    out.with_suffix('.json').write_text(json.dumps(dict(sha256=digest(model),routes=report,geometry=found)))
    if report['hits'] or geomcheck.faults(found):
        raise ValueError('Check the route and faces of '+room)
    print(json.dumps(dict(room=room,routes=report['routes'],faces=found['triangles'])),flush=True)

def stage(args, work):
    tag = args.tag
    jobs = project.jobs(args.rooms,args.tasks,run=tag,**dict(pair.split('=',1) for pair in args.set))
    if args.action == 'plan':
        for job in jobs:
            print(json.dumps(dict(name=job.name,argv=job.command(),outputs=job.outputs)))
        return
    files = {}
    outputs = [name for job in jobs for name in job.outputs if name.startswith('review/')]
    if 'bake' in args.tasks:
        for room in args.rooms:
            check = json.loads((work/'checks'/(room+'.json')).read_text())
            if check['sha256'] != digest(here/(room+'.blend')) or check['routes']['hits'] or geomcheck.faults(check['geometry']):
                raise ValueError('Build the room again: '+room)
    if set(args.tasks) & {'sky','bake'}:
        outputs.extend('assets-src/'+s for s in args.rooms if 'bake' in args.tasks or project.config['scenes'][s]['daylight'])
    if set(args.tasks) & {'test','stills','studies'}:
        for room in args.rooms:
            for filename in (work/'panels').glob(room+'*'):
                if filename.is_file():
                    files['panels/'+filename.name] = filename
            for name in project.config['scenes'][room].get('robots',[]):
                if f'panels/{room}-robot-{name}.glb' not in files:
                    raise FileNotFoundError('Missing robot model: '+name)
        if 'studies' in args.tasks:
            files['panels/inspections.json'] = work/'panels/inspections.json'
    target = work/(tag+'.tar')
    receipt = work/(tag+'.json')
    if target.exists() or receipt.exists():
        raise FileExistsError('Choose a new run name')
    package = project.stage(target,jobs,files=files,shell=args.shell,env={'LOBBY_DEVICE':args.device},threads=args.threads)
    meta = dict(tag=tag,sha256=digest(target),jobs=len(jobs),size=package['size'],shell=args.shell,outputs=outputs)
    receipt.write_text(json.dumps(meta,indent=2)+'\n')
    print(json.dumps(meta))

def exchange(action, tag, work):
    manifest = json.loads((work/(tag+'.json')).read_text())
    worker = Worker(os.environ['WORKER_DEST'], os.environ['WORKER_DIR'],
                    port=int(os.environ.get('WORKER_PORT',22)), shell=manifest['shell'])
    if action=='submit':
        result = worker.submit(work/(tag+'.tar'),manifest['outputs'],sha256=manifest['sha256'])
    else:
        result = worker.collect(tag,work/'deliver'/tag,sha256=worker.receipt(tag))
    print(json.dumps(result))

def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('action',choices=['plan','build','stage','submit','collect'])
    parser.add_argument('rooms',type=columns,nargs='?',default=project.scenes())
    parser.add_argument('--tasks',type=columns,default=['test'])
    parser.add_argument('--tag',default='preview')
    parser.add_argument('--work',type=Path,default=here/'out')
    parser.add_argument('--threads',type=int,default=0)
    parser.add_argument('--device',default='OPTIX')
    parser.add_argument('--shell',choices=['powershell','sh'],default='powershell')
    parser.add_argument('--set',action='append',default=[])
    args = parser.parse_args()
    if not re.fullmatch('[A-Za-z0-9][A-Za-z0-9_-]*',args.tag):
        parser.error('Use a short run name with letters, numbers, dashes or underscores')
    if set(args.rooms)-set(project.scenes()) or set(args.tasks)-set(project.config['tasks']):
        parser.error('Choose rooms and tasks from production.json')
    if args.action in ('stage','plan') and 'build' in args.tasks:
        parser.error('Use the build action on the design machine')
    work = args.work.resolve()
    if args.action == 'build':
        for room in args.rooms:
            build(room,work,args.threads)
    elif args.action in ('submit','collect'):
        exchange(args.action,args.tag,work)
    else:
        stage(args,work)

if __name__=='__main__':
    main()
