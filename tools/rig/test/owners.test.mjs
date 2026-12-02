// session.sh's owners, run for real against stand-ins for aws, terraform, curl, lsof and the
// forward: a fake account kept in a JSON file. No machine is made and nothing is asked of AWS. The
// script runs from a repository of its own in a temporary directory, so that the root it finds is
// an empty one.
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import { chmodSync, copyFileSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

const fakeAws = `#!/usr/bin/env node
const fs = require('node:fs');
const file = process.env.FAKE_CLOUD;
const cloud = JSON.parse(fs.readFileSync(file, 'utf8'));
const args = process.argv.slice(2);
fs.appendFileSync(file + '.calls', 'aws ' + args.join(' ') + '\\n');
const after = (flag) => { const i = args.indexOf(flag); return i < 0 ? [] : args.slice(i + 1, args.findIndex((a, j) => j > i && a.startsWith('--')) >>> 0); };
const rest = (flag) => { const out = []; for (let i = args.indexOf(flag) + 1; i > 0 && i < args.length && !args[i].startsWith('--'); i++) out.push(args[i]); return out; };
const region = rest('--region')[0];
const save = () => fs.writeFileSync(file, JSON.stringify(cloud));
const cmd = args[0] + ' ' + args[1];
if (cloud.broken === cmd) { console.error('AWS is not answering'); process.exit(254); }
if (cmd === 'ec2 describe-instances') {
  let found = cloud.instances.filter((m) => (m.region || 'us-east-1') === region && m.state !== 'terminated');
  const ids = rest('--instance-ids');
  if (ids.length) {
    for (const m of found.filter((m) => ids.includes(m.id))) console.log(m.id + '\\t' + m.state);
  } else {
    for (const f of rest('--filters')) {
      const owner = /^Name=tag:owner,Values=(.*)$/.exec(f);
      if (owner) found = found.filter((m) => m.tags.owner === owner[1]);
    }
    for (const m of found) console.log([m.id, m.state, m.launched, 'g4dn.xlarge', m.tags.owner || 'None', m.tags.Name || 'None', m.tags.rig || 'None'].join('\\t'));
  }
} else if (cmd === 'ec2 run-instances') {
  const spec = rest('--tag-specifications').find((s) => s.startsWith('ResourceType=instance,'));
  const tags = Object.fromEntries([...spec.matchAll(/\\{Key=([^,]+),Value=([^}]*)\\}/g)].map((m) => [m[1], m[2]]));
  const id = 'i-new' + String(++cloud.made).padStart(3, '0');
  cloud.instances.push({ id, state: 'running', launched: '2026-12-02T10:00:00+00:00', tags });
  save();
  console.log(id);
} else if (cmd === 'ec2 terminate-instances') {
  for (const id of rest('--instance-ids')) { cloud.instances.find((m) => m.id === id).state = 'terminated'; console.log(id + '\\tshutting-down'); }
  save();
} else if (cmd === 'ec2 describe-launch-templates') {
  if (!cloud.template) { console.error('not found'); process.exit(254); }
  console.log('240');
} else if (cmd === 'scheduler get-schedule') {
  console.log('ENABLED\\t' + cloud.backstop);
} else if (cmd === 'ssm describe-instance-information') {
  console.log(cloud.offline ? 'ConnectionLost' : 'Online');
} else { console.error('the fake has no ' + cmd); process.exit(2); }
`;

const sweep = 'arn:aws:states:us-east-1:111122223333:stateMachine:test-rig-sweep';
let dir, repo, lab, cloudFile, env;

const executable = (path, text) => { writeFileSync(path, text); chmodSync(path, 0o755); };
const cloud = () => JSON.parse(readFileSync(cloudFile, 'utf8'));
const setCloud = (patch) => writeFileSync(cloudFile, JSON.stringify({ ...cloud(), ...patch }));
const calls = () => (existsSync(`${cloudFile}.calls`) ? readFileSync(`${cloudFile}.calls`, 'utf8') : '');
const live = () => cloud().instances.filter((m) => m.state !== 'terminated').map((m) => m.id).sort();
const run = (...args) => {
  const r = spawnSync('/bin/bash', [join(repo, 'tools/rig/session.sh'), ...args], { env, encoding: 'utf8', timeout: 30_000 });
  return { status: r.status, out: `${r.stdout}${r.stderr}` };
};
const owners = (name) => join(lab, 'rig-sessions/owners', name);
const forwards = (name) => (existsSync(owners(name)) ? readdirSync(owners(name)).filter((f) => f.endsWith('.pid')).sort() : []);
const pidOf = (name, file) => Number(readFileSync(join(owners(name), file), 'utf8'));
const running = (pid) => { try { process.kill(pid, 0); return true; } catch { return false; } };

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'rig-owners-'));
  repo = join(dir, 'repo');
  lab = join(dir, 'lab');
  cloudFile = join(dir, 'cloud.json');
  const bin = join(dir, 'bin');
  for (const d of [join(repo, 'tools/rig'), join(repo, '_infra/test-rig-aws-windows/.terraform'), join(repo, '_infra/modules/aws-test-rig-windows'), lab, bin]) mkdirSync(d, { recursive: true });
  writeFileSync(join(repo, '_infra/modules/aws-test-rig-windows/sweep.tf'), '');
  execFileSync('git', ['init', '-q', repo]);
  copyFileSync(new URL('../session.sh', import.meta.url), join(repo, 'tools/rig/session.sh'));
  executable(join(bin, 'aws'), fakeAws);
  executable(join(bin, 'terraform'), '#!/bin/sh\necho "terraform $*" >> "$FAKE_CLOUD.calls"\ncase "$1" in output) echo \'["i-shared0"]\' ;; apply) echo "Apply complete!" ;; esac\n');
  executable(join(bin, 'curl'), '#!/bin/sh\necho \'{"Browser":"Chrome/1"}\'\n');
  executable(join(bin, 'lsof'), '#!/bin/sh\nexit 1\n');
  executable(join(bin, 'forward.sh'), '#!/bin/sh\nsleep 60\n');
  writeFileSync(cloudFile, JSON.stringify({
    made: 0, template: true, backstop: sweep,
    instances: [{ id: 'i-shared0', state: 'running', launched: '2026-12-02T09:00:00+00:00', tags: { Name: 'test-rig', rig: '0', owner: 'shared' } }],
  }));
  env = {
    PATH: `${bin}:${dirname(process.execPath)}:/usr/bin:/bin`,
    HOME: dir, FAKE_CLOUD: cloudFile, ENGINE_LAB: lab, RIG_FORWARD: join(bin, 'forward.sh'), RIG_OWNER_PORT: '9400', RIG_SETTLE_SECONDS: '0',
  };
});

afterEach(() => {
  for (const name of ['gameplay', 'visuals']) {
    for (const file of forwards(name)) {
      const pid = pidOf(name, file);
      spawnSync('pkill', ['-P', String(pid)]);
      if (running(pid)) process.kill(pid);
    }
  }
  rmSync(dir, { recursive: true, force: true });
});

describe('a named owner\'s rigs', () => {
  it('are launched from the template, tagged, with no terraform, on ports of their own', () => {
    const first = run('up', '2', '--name', 'gameplay');
    expect(first.status, first.out).toBe(0);
    const second = run('--name', 'visuals', 'up');
    expect(second.status, second.out).toBe(0);
    expect(cloud().instances.slice(1).map((m) => [m.tags.owner, m.tags.rig, m.tags.Name, m.tags.purpose, m.tags['max-run-minutes']])).toEqual([
      ['gameplay', '0', 'test-rig-owned', 'test-rig', '240'],
      ['gameplay', '1', 'test-rig-owned', 'test-rig', '240'],
      ['visuals', '0', 'test-rig-owned', 'test-rig', '240'],
    ]);
    expect(forwards('gameplay')).toEqual(['forward-9400.pid', 'forward-9401.pid']);
    expect(forwards('visuals')).toEqual(['forward-9402.pid']);
    expect(calls()).toContain('LaunchTemplateName=test-rig-owned,Version=$Default');
    expect(calls()).not.toContain('terraform');
  });

  it('are not made twice by a second up, which keeps their forwards', () => {
    run('up', '2', '--name', 'gameplay');
    const pid = pidOf('gameplay', 'forward-9400.pid');
    const again = run('up', '2', '--name', 'gameplay');
    expect(again.status, again.out).toBe(0);
    expect(live()).toEqual(['i-new001', 'i-new002', 'i-shared0']);
    expect(pidOf('gameplay', 'forward-9400.pid')).toBe(pid);
  });

  it('are replaced where one has ended, in its rig number, its old forward closed', () => {
    run('up', '2', '--name', 'gameplay');
    const old = pidOf('gameplay', 'forward-9400.pid');
    const c = cloud();
    c.instances[1].state = 'terminated';
    setCloud(c);
    const again = run('up', '2', '--name', 'gameplay');
    expect(again.status, again.out).toBe(0);
    expect(cloud().instances.at(-1).tags.rig).toBe('0');
    expect(running(old)).toBe(false);
    expect(forwards('gameplay')).toEqual(['forward-9400.pid', 'forward-9401.pid']);
  });

  it('are made anew in place of one stopped by hand, which their down still ends', () => {
    run('up', '--name', 'gameplay');
    const c = cloud();
    c.instances[1].state = 'stopped';
    setCloud(c);
    const again = run('up', '--name', 'gameplay');
    expect(again.status, again.out).toBe(0);
    expect(live()).toEqual(['i-new001', 'i-new002', 'i-shared0']);
    run('down', '--name', 'gameplay');
    expect(live()).toEqual(['i-shared0']);
  });

  it('are not made or forwarded by an up its down has overtaken', async () => {
    setCloud({ offline: true });
    const up = spawn('/bin/bash', [join(repo, 'tools/rig/session.sh'), 'up', '--name', 'gameplay'], { env, stdio: 'ignore' });
    const ended = new Promise((resolve) => up.on('exit', resolve));
    while (!calls().includes('describe-instance-information')) await new Promise((r) => setTimeout(r, 50));
    const down = run('down', '--name', 'gameplay');
    expect(down.status, down.out).toBe(0);
    expect(down.out).toContain('which was still running');
    await ended;
    expect(live()).toEqual(['i-shared0']);
    expect(forwards('gameplay')).toEqual([]);
  }, 30_000);

  it('can be seen and ended without the lab disk', () => {
    run('up', '--name', 'gameplay');
    const pid = pidOf('gameplay', 'forward-9400.pid');
    const elsewhere = { env: { ...env, ENGINE_LAB: join(dir, 'unmounted') }, encoding: 'utf8', timeout: 30_000 };
    const script = join(repo, 'tools/rig/session.sh');
    expect(spawnSync('/bin/bash', [script, 'status', '--name', 'gameplay'], elsewhere).stdout).toContain('i-new001 running; no forward on this Mac');
    expect(spawnSync('/bin/bash', [script, 'down', '--name', 'gameplay'], elsewhere).status).toBe(0);
    expect(live()).toEqual(['i-shared0']);
    process.kill(pid);
  });

  it('are the only ones their down ends, forwards and all', () => {
    run('up', '--name', 'gameplay');
    run('up', '--name', 'visuals');
    const mine = pidOf('gameplay', 'forward-9400.pid');
    const theirs = pidOf('visuals', 'forward-9401.pid');
    const down = run('down', '--name', 'gameplay');
    expect(down.status, down.out).toBe(0);
    expect(live()).toEqual(['i-new002', 'i-shared0']);
    expect(running(mine)).toBe(false);
    expect(running(theirs)).toBe(true);
    expect(forwards('gameplay')).toEqual([]);
  });

  it('are left alone by the unnamed down, which ends the state\'s', () => {
    run('up', '--name', 'gameplay');
    const down = run('down');
    expect(down.status, down.out).toBe(0);
    expect(live()).toEqual(['i-new001']);
    expect(running(pidOf('gameplay', 'forward-9400.pid'))).toBe(true);
  });

  it('are all that status --name shows, and status shows every rig with owner and launch time', () => {
    run('up', '--name', 'gameplay');
    const mine = run('status', '--name', 'gameplay');
    expect(mine.out).toContain('rig 0: i-new001 running; 127.0.0.1:9400: Chrome/1');
    expect(mine.out).not.toContain('i-shared0');
    const c = cloud();
    c.instances.push({ id: 'i-west', region: 'us-west-2', state: 'stopped', launched: '2026-12-01T00:00:00+00:00', tags: { Name: 'test-rig' } });
    setCloud(c);
    const all = run('status');
    expect(all.status, all.out).toBe(0);
    expect(all.out).toContain('owner shared: i-shared0 running, g4dn.xlarge in us-east-1, launched 2026-12-02T09:00:00+00:00; 127.0.0.1:9333: Chrome/1');
    expect(all.out).toContain('owner gameplay: i-new001 running, g4dn.xlarge in us-east-1, launched 2026-12-02T10:00:00+00:00; 127.0.0.1:9400: Chrome/1');
    expect(all.out).toContain('owner unknown: i-west stopped, g4dn.xlarge in us-west-2 (not us-east-1: neither');
  });

  it('are not made without the template, or while the daily backstop is not the sweep', () => {
    setCloud({ template: false });
    const bare = run('up', '--name', 'gameplay');
    expect(bare.status).toBe(2);
    expect(bare.out).toContain('no launch template');
    setCloud({ template: true, backstop: 'arn:aws:scheduler:::aws-sdk:ec2:terminateInstances' });
    const old = run('up', '--name', 'gameplay');
    expect(old.status).toBe(2);
    expect(old.out).toContain('the daily backstop is not the sweep');
    expect(calls()).not.toContain('run-instances');
  });

  it('are never reported gone when AWS cannot be asked', () => {
    run('up', '--name', 'gameplay');
    setCloud({ broken: 'ec2 describe-instances' });
    for (const command of ['down', 'status', 'up']) {
      const r = run(command, '--name', 'gameplay');
      expect(r.status, r.out).not.toBe(0);
      expect(r.out).not.toContain('has no rig');
    }
    expect(calls()).not.toContain('terminate-instances');
    expect(cloud().made).toBe(1);
  });

  it.each(['shared', 'Gameplay', 'a b', 'x,Values=*', '*', '../x', ''])('refuses the name %j before asking anything', (name) => {
    const r = run('down', '--name', name);
    expect(r.status).toBe(2);
    expect(calls()).toBe('');
  });
});

describe('the unnamed rigs', () => {
  it('are not applied from a main checkout without the sweep', () => {
    rmSync(join(repo, '_infra/modules/aws-test-rig-windows/sweep.tf'));
    const up = run('up', '1');
    expect(up.status).toBe(2);
    expect(up.out).toContain('is older than this script');
    expect(calls()).not.toContain('terraform apply');
  });

  it('are still applied from the root with the count asked for', () => {
    const up = run('up', '1');
    expect(up.status, up.out).toBe(0);
    expect(calls()).toContain('terraform apply -input=false -auto-approve -var running=true -var rig_count=1');
    expect(up.out).toContain('on 127.0.0.1:9333');
    expect(calls()).not.toContain('run-instances');
    spawnSync('pkill', ['-f', join(dir, 'bin/forward.sh')]);
  });
});
