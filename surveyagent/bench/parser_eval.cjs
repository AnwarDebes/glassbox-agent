// The whole instruction reader (model proposes, grammar reads the details) on the held-out sentences:
//   node bench/parser_eval.cjs        writes bench/results/parser.json
// A sentence counts when the step that comes out is of the kind the sentence was generated for.
const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const HERE = path.join(__dirname, '..'), ctx = vm.createContext({});
for (const f of ['extension/core/tm.js', 'extension/core/agent_model.js', 'bench/neural/agent_nn.js', 'extension/core/ground.js', 'extension/core/longplan.js', 'extension/core/goals.js', 'extension/core/intent.js']) vm.runInContext(fs.readFileSync(path.join(HERE, f), 'utf8'), ctx);
const d = JSON.parse(fs.readFileSync(path.join(HERE, 'data', 'agent_intent.json'), 'utf8')), out = {};
for (const brain of ['tm', 'nn']) {
  ctx.GBX_BRAIN = brain;
  let ok = 0, acted = 0, wrongAct = 0;
  for (const r of d.test) { const want = d.classes[r.y], got = ctx.gbxParseStep(r.s).type;
    if (got === want) ok++;
    if (got !== 'unknown') { acted++; if (got !== want) wrongAct++; } }
  out[brain] = {sentences: d.test.length, right: ok, accuracy: ok / d.test.length, not_understood: d.test.length - acted, wrong_step: wrongAct};
  console.log(brain, JSON.stringify(out[brain]));
}
fs.writeFileSync(path.join(HERE, 'bench', 'results', 'parser.json'), JSON.stringify(out, null, 1));
