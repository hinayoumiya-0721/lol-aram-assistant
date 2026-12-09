import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createAppServer, type AppServerContext } from '../server.js';

describe('Fastify REST API', () => {
  let ctx: AppServerContext;

  beforeAll(async () => {
    // Use existing populated local cache DB (or empty in-memory DB with skipAssetSync)
    ctx = await createAppServer({ dbPath: ':memory:', startWatcher: false, skipAssetSync: true });
  });

  afterAll(async () => {
    await ctx.closeAll();
  });

  it('responds on GET /api/health', async () => {
    const res = await ctx.app.inject({ method: 'GET', url: '/api/health' });
    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(body.ok).toBe(true);
    expect(body).toHaveProperty('cache');
  });

  it('responds on GET /api/live', async () => {
    const res = await ctx.app.inject({ method: 'GET', url: '/api/live' });
    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(body.type).toBe('snapshot');
    expect(body.gameState.phase).toBe('Idle');
  });

  it('validates missing champ param on GET /api/guide', async () => {
    const res = await ctx.app.inject({ method: 'GET', url: '/api/guide' });
    expect(res.statusCode).toBe(400);
  });

  it('responds on GET /api/augments/search', async () => {
    const res = await ctx.app.inject({ method: 'GET', url: '/api/augments/search?q=test' });
    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(Array.isArray(body.augments)).toBe(true);
  });
});
