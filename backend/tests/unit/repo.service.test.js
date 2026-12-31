'use strict';

const repoService = require('../../src/services/repo.service');
const db = require('../../src/config/db');
const github = require('../../src/services/github.service');
const { jsonResponse, repoFixture } = require('../fixtures/github');

describe('repo.service', () => {
  const originalFetch = globalThis.fetch;

  beforeEach(() => {
    db.reset();
    github.resetForTests();
    globalThis.fetch = jest.fn(async () => jsonResponse(repoFixture()));
  });

  afterAll(() => {
    globalThis.fetch = originalFetch;
    db.close();
  });

  it('persists a repo and returns normalized shape', async () => {
    const repo = await repoService.createRepo({ owner: 'acme', name: 'widgets' });
    expect(repo).toMatchObject({
      owner: 'acme',
      name: 'widgets',
      fullName: 'acme/widgets',
      defaultBranch: 'main',
      indexStatus: 'pending',
      chunkCount: 0,
    });
    expect(repo.id).toMatch(/[0-9a-f-]{36}/);
  });

  it('rejects duplicates with a 409 error code', async () => {
    await repoService.createRepo({ owner: 'acme', name: 'widgets' });
    await expect(repoService.createRepo({ owner: 'acme', name: 'widgets' })).rejects.toMatchObject({
      status: 409,
      code: 'REPO_EXISTS',
    });
  });

  it('updates index status', async () => {
    const repo = await repoService.createRepo({ owner: 'acme', name: 'widgets' });
    const updated = repoService.updateIndexStatus(repo.id, {
      status: 'running',
      progress: 30,
    });
    expect(updated.indexStatus).toBe('running');
    expect(updated.indexProgress).toBe(30);
  });

  it('deleteRepo throws on unknown id', () => {
    expect(() => repoService.deleteRepo('missing')).toThrow(/Repo not found/);
  });
});
