import {execFileSync} from 'node:child_process';
import {readFileSync} from 'node:fs';
const files=execFileSync('git',['ls-files','-z']).toString().split('\0').filter(Boolean);
const bad=files.filter(f=>/(^|\/)(handoff|reference|copy|visual-sample)(\/|$)|\.dc\.html$|coingecko-key|(^|\/)\.env(?!\.example$)|(?:DESIGN_SPEC|DATA_SPEC|COPY|GAPS|QA_CHECKLIST|REPO_PLAN)\.md$/.test(f));
for(const f of files){if(/\.(?:png|webp|jpg|woff2)$/.test(f))continue;const s=readFileSync(f,'utf8');if(/(?:ghp_|github_pat_|sk-proj-)[A-Za-z0-9_]{15,}|-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/.test(s))bad.push(f);}
if(bad.length)throw Error('Public repository audit failed: '+bad.join(', '));
console.log('Public repository boundary check passed.');
