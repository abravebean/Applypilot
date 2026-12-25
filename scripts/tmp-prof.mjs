import { readFileSync, readdirSync } from 'node:fs';
const dir = process.argv[2];
for (const f of readdirSync(dir).filter(f=>f.endsWith('.cpuprofile'))) {
  const p = JSON.parse(readFileSync(dir+'/'+f,'utf8')); const by = new Map(p.nodes.map(n=>[n.id,n])); const self = new Map();
  p.samples.forEach((s,i)=>self.set(s,(self.get(s)??0)+p.timeDeltas[i]));
  const name=n=>`${n.callFrame.functionName||'(anon)'} ${n.callFrame.url.split('/').slice(-2).join('/')}:${n.callFrame.lineNumber+1}`;
  const S=new Map(),T=new Map();
  const walk=(n,seen)=>{ const k=name(n); let t=self.get(n.id)??0; S.set(k,(S.get(k)??0)+t); const fresh=!seen.has(k); if(fresh)seen.add(k); for(const c of n.children??[]) t+=walk(by.get(c),seen); if(fresh){seen.delete(k);T.set(k,(T.get(k)??0)+t);} return t; };
  const total=walk(p.nodes[0],new Set());
  console.log(`\n#### ${f} ${(total/1e6).toFixed(0)}s`);
  for (const [l,m] of [['SELF',S],['TOTAL',T]]) { console.log(l); for (const [k,v] of [...m].sort((a,b)=>b[1]-a[1]).slice(0,45)) console.log(`${(v/1e6).toFixed(1).padStart(7)}s ${k}`); }
}
