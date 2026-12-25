import { beforeEach, describe, expect, it, vi } from 'vitest'

const permission = vi.hoisted(() => vi.fn())
vi.mock('@/lib/permissions', () => ({ requirePermission: permission }))
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))
import { deleteAction } from './actions'
import { completeStoreAction } from './store-actions'

describe('Action confirmations', () => {
  const result = vi.fn()
  const table = {
    select: vi.fn().mockReturnThis(),
    eq: vi.fn().mockReturnThis(),
    in: vi.fn().mockReturnThis(),
    single: vi.fn().mockResolvedValue({ data: { id: 'test' } }),
    maybeSingle: result,
    delete: vi.fn().mockReturnThis(),
    update: vi.fn().mockReturnThis(),
  }

  beforeEach(() => {
    vi.clearAllMocks()
    permission.mockResolvedValue({ supabase: { from: () => table } })
  })

  it.each([
    ['deletion', deleteAction],
    ['store completion', completeStoreAction],
  ] as const)('does not confirm %s if nothing changed', async (_, change) => {
    result.mockResolvedValue({ data: null, error: null })
    await expect(change('test')).rejects.toThrow('No action changed')
    expect(permission).toHaveBeenCalledWith('manageActions')
  })

  it('confirms the selected action was deleted before reporting success', async () => {
    result.mockResolvedValue({ data: { id: 'test' }, error: null })
    await deleteAction('test')
    expect(table.delete).toHaveBeenCalledOnce()
    expect(table.eq).toHaveBeenLastCalledWith('id', 'test')
    expect(table.select).toHaveBeenLastCalledWith('id')
    expect(result).toHaveBeenCalledOnce()
  })
})
