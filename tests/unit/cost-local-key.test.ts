import { afterEach, describe, expect, it, vi } from 'vitest'
const mock = vi.hoisted(() => ({ admin: vi.fn(), read: vi.fn(), write: vi.fn() }))
vi.mock('@/lib/costs/admin', () => ({ requireCostAdmin: mock.admin }))
vi.mock('node:fs/promises', () => ({ readFile: mock.read, writeFile: mock.write }))
import { POST } from '@/app/api/admin/costs/local-key/route'
afterEach(() => { vi.unstubAllEnvs(); vi.clearAllMocks() })
const key = 'sk-ant-admin01-test-only-dummy-key'
function request(origin = 'http://localhost:3000') { return new Request('http://localhost:3000/api/admin/costs/local-key', { method: 'POST', headers: { origin }, body: JSON.stringify({ key }) }) }
describe('local key setup boundary', () => {
  it('never writes secrets in production or for cross-origin requests', async () => {
    vi.stubEnv('NODE_ENV', 'production')
    expect((await POST(request())).status).toBe(404)
    vi.stubEnv('NODE_ENV', 'development')
    expect((await POST(request('https://other.example'))).status).toBe(403)
    expect(mock.write).not.toHaveBeenCalled()
  })
  it('requires administrator authorization', async () => {
    vi.stubEnv('NODE_ENV', 'development'); mock.admin.mockResolvedValue(Response.json({}, { status: 403 }))
    expect((await POST(request())).status).toBe(403)
    expect(mock.write).not.toHaveBeenCalled()
  })
  it('preserves existing environment values and never returns the saved secret', async () => {
    vi.stubEnv('NODE_ENV', 'development'); vi.stubEnv('ANTHROPIC_ADMIN_KEY', '')
    mock.admin.mockResolvedValue(null); mock.read.mockResolvedValue('EXISTING=keep\nANTHROPIC_ADMIN_KEY=old\n'); mock.write.mockResolvedValue(undefined)
    const response = await POST(request())
    expect(response.status).toBe(200)
    expect(await response.text()).not.toContain(key)
    expect(mock.write.mock.calls[0][1]).toContain('EXISTING=keep')
    expect(mock.write.mock.calls[0][1]).not.toContain('=old')
  })
  it('stores Naver credentials together while preserving the existing Claude key', async () => {
    vi.stubEnv('NODE_ENV', 'development'); vi.stubEnv('NCP_BILLING_ACCESS_KEY', ''); vi.stubEnv('NCP_BILLING_SECRET_KEY', '')
    mock.admin.mockResolvedValue(null); mock.read.mockResolvedValue('ANTHROPIC_ADMIN_KEY=keep\n'); mock.write.mockResolvedValue(undefined)
    const credentials = { provider: 'naver', access: 'test-access-only', secret: 'test-secret-only' }
    const response = await POST(new Request('http://localhost:3000/api/admin/costs/local-key', { method: 'POST', headers: { origin: 'http://localhost:3000' }, body: JSON.stringify(credentials) }))
    expect(response.status).toBe(200)
    expect(mock.write.mock.calls[0][1]).toContain('ANTHROPIC_ADMIN_KEY=keep')
    expect(mock.write.mock.calls[0][1]).toContain('NCP_BILLING_ACCESS_KEY="test-access-only"')
    expect(mock.write.mock.calls[0][1]).toContain('NCP_BILLING_SECRET_KEY="test-secret-only"')
    expect(await response.text()).not.toContain(credentials.secret)
  })
})
