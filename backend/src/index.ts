import { CONFIG } from './config.js';
import { createAppServer } from './server.js';

async function main() {
  const ctx = await createAppServer({ startWatcher: true });

  await ctx.app.listen({ port: CONFIG.port, host: CONFIG.host });
  console.log(`\n✓ LoL ARAM Assistant 後端服務已啟動`);
  console.log(`  本機位址：http://127.0.0.1:${CONFIG.port}`);
  console.log(`  靜態版本：Patch ${ctx.assets.getVersion()} (${ctx.assets.getAllChampions().length} 英雄 / ${ctx.assets.getAllAugments().length} 海克斯)`);
  console.log(`  即時監聽：LCU API + Riot Live Client Data API (127.0.0.1:2999) 已就緒\n`);

  const shutdown = async () => {
    await ctx.closeAll();
    process.exit(0);
  };
  process.on('SIGINT', () => void shutdown());
  process.on('SIGTERM', () => void shutdown());
}

main().catch((err) => {
  console.error('Failed to start backend server:', err);
  process.exit(1);
});
