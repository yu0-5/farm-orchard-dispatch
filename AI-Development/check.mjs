// Local review runner. All outputs go to stdout/stderr.
import { spawnSync } from 'node:child_process';
import { readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const cwd = fileURLToPath(new URL('../',import.meta.url));
const tests = readdirSync(new URL('../test/', import.meta.url))
  .filter(file=>file.endsWith('.test.mjs')).sort().map(file=>'test/'+file);
if (!tests.length) throw Error('未找到规则测试');
function run(name, args) {
  const result = spawnSync(process.execPath,args,{cwd,encoding:'utf8',maxBuffer:4*1024*1024});
  if (result.error || result.status===null) throw result.error ?? Error(name+' 中断');
  console.log(name+' 退出码 '+result.status);
  if (result.status!==0) {
    process.exitCode=1;
    if (result.stderr) console.error(result.stderr);
  }
  return result.stdout.trim();
}
const base=run('规则测试',['--test','--test-reporter=tap',...tests]);
console.log(base.includes('not ok ') ? base : base.split('\n').filter(x=>/^# (tests|pass|fail|skipped) /.test(x)).join('\n'));
const report=run('无道具回放',['.agents/skills/farm-level-design/scripts/replay.mjs']);
for (const line of report.split('\n').filter(Boolean)) {
  const {id,moves,delivered,total,peak,waitingPeak}=JSON.parse(line);
  console.log(id+' 运出 '+delivered+'/'+total+'，发车 '+moves+' 次，占位峰值 '+peak+'，停稳峰值 '+waitingPeak);
}
console.log(run('存档回归',['.agents/skills/farm-rules/scripts/storage-probe.mjs']));
if (process.exitCode) console.error('有未通过项。请查看各组结果，勿把单组通过视作全部通过。');
