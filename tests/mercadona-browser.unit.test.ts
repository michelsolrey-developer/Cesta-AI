import { describe, it, expect, vi } from 'vitest'
import {
  parseMOUser,
  buildAuthUrl,
  authenticateMercadonaBrowser,
} from '../backend/mercadona/browser.js'

// ─────────────────────────────────────────────
// parseMOUser — pure, no browser needed
// ─────────────────────────────────────────────

describe('parseMOUser', () => {
  it('parses a valid MO-user value into access_token and customer_id', () => {
    const raw = JSON.stringify({ uuid: 'cust-123', token: 'tok_abc' })
    const result = parseMOUser(raw)
    expect(result).toEqual({ access_token: 'tok_abc', customer_id: 'cust-123' })
  })

  it('returns null for null input', () => {
    expect(parseMOUser(null)).toBeNull()
  })

  it('returns null for empty string', () => {
    expect(parseMOUser('')).toBeNull()
  })

  it('returns null when token field is missing', () => {
    expect(parseMOUser(JSON.stringify({ uuid: 'cust-123' }))).toBeNull()
  })

  it('returns null when uuid field is missing', () => {
    expect(parseMOUser(JSON.stringify({ token: 'tok_abc' }))).toBeNull()
  })

  it('returns null for invalid JSON', () => {
    expect(parseMOUser('not-json')).toBeNull()
  })

  it('returns null for empty object', () => {
    expect(parseMOUser('{}')).toBeNull()
  })
})

// ─────────────────────────────────────────────
// buildAuthUrl — pure, no browser needed
// ─────────────────────────────────────────────

describe('buildAuthUrl', () => {
  it('includes the warehouse code', () => {
    expect(buildAuthUrl('mad1')).toContain('wh=mad1')
    expect(buildAuthUrl('bcn1')).toContain('wh=bcn1')
  })

  it('targets tienda.mercadona.es', () => {
    expect(buildAuthUrl('mad1')).toContain('tienda.mercadona.es')
  })

  it('includes the authenticate-user trigger param', () => {
    expect(buildAuthUrl('mad1')).toContain('authenticate-user=')
  })

  it('includes lang=es', () => {
    expect(buildAuthUrl('mad1')).toContain('lang=es')
  })
})

// ─────────────────────────────────────────────
// authenticateMercadonaBrowser — mocked launcher
// ─────────────────────────────────────────────

function makeMockBrowser(moUserValue: string | null) {
  const mockWaitForFunction = vi.fn().mockResolvedValue({
    jsonValue: async () =>
      moUserValue ? JSON.parse(moUserValue) : null,
  })

  const mockLocatorItem = {
    waitFor: vi.fn().mockResolvedValue(undefined),
    fill: vi.fn().mockResolvedValue(undefined),
    click: vi.fn().mockResolvedValue(undefined),
    isVisible: vi.fn().mockResolvedValue(false), // postal modal not visible by default
    count: vi.fn().mockResolvedValue(0),
  }

  const mockPage = {
    goto: vi.fn().mockResolvedValue(undefined),
    url: vi.fn().mockReturnValue('https://tienda.mercadona.es/'),
    waitForLoadState: vi.fn().mockResolvedValue(undefined),
    screenshot: vi.fn().mockResolvedValue(undefined),
    evaluate: vi.fn().mockResolvedValue([]),
    waitForTimeout: vi.fn().mockResolvedValue(undefined),
    keyboard: { press: vi.fn().mockResolvedValue(undefined) },
    locator: vi.fn().mockReturnValue({
      ...mockLocatorItem,
      first: vi.fn().mockReturnValue(mockLocatorItem),
      last: vi.fn().mockReturnValue(mockLocatorItem),
    }),
    waitForFunction: mockWaitForFunction,
    addInitScript: vi.fn().mockResolvedValue(undefined),
  }

  const mockContext = {
    newPage: vi.fn().mockResolvedValue(mockPage),
    storageState: vi.fn().mockResolvedValue(undefined),
  }

  const mockBrowser = {
    newContext: vi.fn().mockResolvedValue(mockContext),
    close: vi.fn().mockResolvedValue(undefined),
  }

  const launcher = vi.fn().mockResolvedValue(mockBrowser)
  return { launcher, mockBrowser, mockPage }
}

describe('authenticateMercadonaBrowser', () => {
  it('returns access_token and customer_id on successful login', async () => {
    const moUser = JSON.stringify({ uuid: 'cust-uuid', token: 'tok_xyz' })
    const { launcher } = makeMockBrowser(moUser)

    const result = await authenticateMercadonaBrowser('u@u.com', 'pass', 'mad1', launcher)

    expect(result.access_token).toBe('tok_xyz')
    expect(result.customer_id).toBe('cust-uuid')
  })

  it('calls launcher once and closes the browser', async () => {
    const moUser = JSON.stringify({ uuid: 'cust-uuid', token: 'tok_xyz' })
    const { launcher, mockBrowser } = makeMockBrowser(moUser)

    await authenticateMercadonaBrowser('u@u.com', 'pass', 'mad1', launcher)

    expect(launcher).toHaveBeenCalledTimes(1)
    expect(mockBrowser.close).toHaveBeenCalledTimes(1)
  })

  it('navigates to Mercadona homepage with the correct warehouse', async () => {
    const moUser = JSON.stringify({ uuid: 'cust-uuid', token: 'tok_xyz' })
    const { launcher, mockPage } = makeMockBrowser(moUser)

    await authenticateMercadonaBrowser('u@u.com', 'pass', 'bcn1', launcher)

    const gotoCall = (mockPage.goto as any).mock.calls[0][0]
    expect(gotoCall).toContain('wh=bcn1')
    expect(gotoCall).toContain('tienda.mercadona.es')
  })

  it('closes the browser even when login fails', async () => {
    const { launcher, mockBrowser, mockPage } = makeMockBrowser(null)
    // Make waitForFunction throw (timeout)
    mockPage.waitForFunction = vi.fn().mockRejectedValue(new Error('Timeout 60000ms exceeded'))

    await expect(authenticateMercadonaBrowser('u@u.com', 'pass', 'mad1', launcher))
      .rejects.toThrow('Timeout')

    expect(mockBrowser.close).toHaveBeenCalledTimes(1)
  })

  it('throws a user-friendly timeout message', async () => {
    const { launcher, mockPage } = makeMockBrowser(null)
    mockPage.waitForFunction = vi.fn().mockRejectedValue(new Error('Timeout 60000ms exceeded'))

    await expect(authenticateMercadonaBrowser('u@u.com', 'pass', 'mad1', launcher))
      .rejects.toThrow('Timeout esperando login en Mercadona')
  })
})
