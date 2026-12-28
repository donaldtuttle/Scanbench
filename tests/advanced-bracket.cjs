'use strict';
// Re-run all existing bracket checks with only the method changed.
// The original test is still run separately for the default Surface.
const fs=require('node:fs'),assert=require('node:assert/strict');
const base=fs.readFileSync(__dirname+'/cloud-bracket.cjs','utf8');
const opt="op:'meshCloud',a:input,opt:{maxEdge:0}";
assert.equal(base.split(opt).length,2);
const modified=base.replace(opt,"op:'meshCloud',a:input,opt:{maxEdge:0,advanced:true}");
new Function('require','__dirname',modified)(require,__dirname);
