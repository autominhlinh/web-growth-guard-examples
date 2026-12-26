const assert=require('node:assert/strict');
const fs=require('node:fs');
const vscode=require('vscode');
exports.run=async()=>{
  const extension=vscode.extensions.getExtension('autominhlinh.ai-change-guard');
  assert.ok(extension);
  await extension.activate();
  const commands=await vscode.commands.getCommands(true);
  for(const name of ['start','review','end','checkpoint','seal','preview','detach','checkpoints','browse'])assert.ok(commands.includes('aiChangeGuard.'+name));
  assert.ok(extension.isActive);
  fs.writeFileSync(process.env.GUARD_HOST_RECEIPT,JSON.stringify({vscode:vscode.version,version:extension.packageJSON.version,commands:9,active:true}));
};
