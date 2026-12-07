import { pathToFileURL } from 'node:url';
import { TICKETS } from '../../src/shop.ts';
import { diagnoseFirstAgent, localOrderTool, runFirstAgent, starterPlanner } from './agent.ts';
import { withMcpOrderTool } from './mcp.ts';

async function main([mode = 'local', ...extra]: string[]) {
  if (extra.length || !['local', 'mcp', 'diagnose'].includes(mode)) {
    throw new Error('npm run agent:first -- [local|mcp|diagnose]');
  }
  const ticket = TICKETS.small;
  const expected = { orderId: 'A-1001', item: 'наушники', total: 1990 };
  const local = localOrderTool(ticket);
  if (mode === 'diagnose') {
    const proposal = await runFirstAgent(ticket, local, () => ({ kind: 'tool', name: 'unknown' }));
    const tool = await runFirstAgent(ticket, () => { throw new Error('Учебный сбой инструмента.'); }, starterPlanner);
    const recovered = await runFirstAgent(ticket, local, (input) =>
      input.feedback === 'missing_evidence' || input.evidence ? starterPlanner(input) : { kind: 'finish' },
    );
    const reports = [{ scenario: 'proposal', report: proposal }, { scenario: 'tool', report: tool },
      { scenario: 'recovered', report: recovered }];
    return { mode, runs: reports.map((row) => ({ ...row, assessment: diagnoseFirstAgent(row.report, expected) })) };
  }

  const report = mode === 'mcp' ? await withMcpOrderTool((tool) => runFirstAgent(ticket, tool, starterPlanner))
    : await runFirstAgent(ticket, local, starterPlanner);
  const assessment = diagnoseFirstAgent(report, expected);
  if (!assessment.passed) process.exitCode = 1;
  return { mode, report, assessment };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main(process.argv.slice(2)).then((value) => {
    process.stdout.write(JSON.stringify(value, null, 2) + '\n');
  }).catch((error) => {
    console.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 1;
  });
}
