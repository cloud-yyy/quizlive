const { app, request, resetDb, actor, createUser, PASSWORD, sequelize } = require('./helpers');

beforeAll(resetDb);
afterAll(async () => {
  await new Promise((r) => setTimeout(r, 200)); // let fire-and-forget log inserts finish
  await sequelize.close();
});

describe('security log (moderator+)', () => {
  it('records suspicious events and exposes them to staff only', async () => {
    const u = await createUser();
    await request(app).post('/auth/login').send({ email: u.email, password: 'Wrong#Pass1' });
    await request(app).post('/auth/register').send({ email: 'x@y.co', password: PASSWORD, role: 'admin' });
    await new Promise((r) => setTimeout(r, 200));

    const user = await actor('user');
    const mod = await actor('moderator');
    expect((await request(app).get('/admin/security-log')).status).toBe(401);
    expect((await request(app).get('/admin/security-log').set('Authorization', user.bearer)).status).toBe(403);

    const res = await request(app).get('/admin/security-log?limit=50').set('Authorization', mod.bearer);
    expect(res.status).toBe(200);
    const events = res.body.items.map((e) => e.event);
    expect(events).toEqual(expect.arrayContaining(['login_failed', 'mass_assignment_attempt', 'forbidden_role']));
    expect(res.body.items.find((e) => e.event === 'login_failed')).toMatchObject({ method: 'POST', path: '/auth/login' });

    const filtered = await request(app).get('/admin/security-log?event=login_failed').set('Authorization', mod.bearer);
    expect(filtered.body.items.every((e) => e.event === 'login_failed')).toBe(true);
    const types = await request(app).get('/admin/security-events').set('Authorization', mod.bearer);
    expect(types.body.items).toContain('login_failed');
  });
});
