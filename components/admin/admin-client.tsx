'use client'

import { useState, useEffect } from 'react'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Loader2, Save, RefreshCw, UserPlus, Mail, PauseCircle, PlayCircle, UserX } from 'lucide-react'
import {
  activateAccount,
  deactivateAccount,
  getAllUsers,
  reactivateAccount,
  suspendAccount,
  updateUserRole,
  type UserWithProfile,
} from '@/app/actions/users'
import { prepareManualLoginCode, type ManualLoginCodeResult } from '@/app/actions/manual-login-code'
import { UserRole } from '@/lib/auth'
import { formatAppDateTime } from '@/lib/utils'
import { accountStatusLabel, type AccountStatus } from '@/lib/account-lifecycle'

type AccountStatusAction = 'activate' | 'suspend' | 'reactivate' | 'deactivate'

type PendingAdminAction =
  | {
      kind: 'role'
      user: UserWithProfile
      newRole: UserRole
    }
  | {
      kind: 'status'
      user: UserWithProfile
      action: AccountStatusAction
    }

export function AdminClient() {
  const [users, setUsers] = useState<UserWithProfile[]>([])
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [roleChanges, setRoleChanges] = useState<Map<string, UserRole>>(new Map())
  
  // Invite user state
  const [inviteEmail, setInviteEmail] = useState('')
  const [inviteRole, setInviteRole] = useState<UserRole>('readonly')
  const [inviting, setInviting] = useState(false)
  const [inviteSuccess, setInviteSuccess] = useState<string | null>(null)
  const [preparedLogin, setPreparedLogin] = useState<Extract<ManualLoginCodeResult, { success: true }> | null>(null)
  const [changingStatusUser, setChangingStatusUser] = useState<string | null>(null)
  const [pendingAdminAction, setPendingAdminAction] = useState<PendingAdminAction | null>(null)
  const [accountAccessReason, setAccountAccessReason] = useState('')
  
  const pendingUsers = users.filter(
    (user) => user.account_status === 'invited' || user.account_status === 'pending'
  )

  const loadUsers = async () => {
    setLoading(true)
    setError(null)
    try {
      const data = await getAllUsers()
      setUsers(data)
      setRoleChanges(new Map()) // Clear any unsaved changes
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load users')
      console.error('Error loading users:', err)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    loadUsers()
  }, [])

  const handleRoleChange = (userId: string, newRole: UserRole) => {
    const user = users.find(u => u.id === userId)
    if (!user) return

    // If changing back to original role, remove from changes
    if (newRole === user.role) {
      const newChanges = new Map(roleChanges)
      newChanges.delete(userId)
      setRoleChanges(newChanges)
    } else {
      // Add to changes map
      const newChanges = new Map(roleChanges)
      newChanges.set(userId, newRole)
      setRoleChanges(newChanges)
    }
  }

  const handleSaveRole = (userId: string) => {
    const newRole = roleChanges.get(userId)
    if (!newRole) return

    const user = users.find((candidate) => candidate.id === userId)
    if (!user) return

    setPendingAdminAction({ kind: 'role', user, newRole })
    setAccountAccessReason('')
    setError(null)
  }

  const handleInviteUser = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!inviteEmail.trim()) return

    setInviting(true)
    setError(null)
    setInviteSuccess(null)
    setPreparedLogin(null)
    try {
      const result = await prepareManualLoginCode(inviteEmail.trim(), inviteRole)
      if (!result || typeof (result as any).success !== 'boolean') {
        throw new Error('Invite failed: unexpected response from server')
      }
      if (result.success) {
        setInviteSuccess(result.message)
        setPreparedLogin(result)
        setInviteEmail('')
        setInviteRole('readonly')
        // Reload users to show the new invite
        await loadUsers()
      } else {
        setError(result.message || 'Failed to invite user')
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to invite user')
      console.error('Error inviting user:', err)
    } finally {
      setInviting(false)
    }
  }

  const handleAccountStatusChange = (
    user: UserWithProfile,
    action: AccountStatusAction
  ) => {
    setPendingAdminAction({ kind: 'status', user, action })
    setAccountAccessReason('')
    setError(null)
  }

  const closeAccountAccessDialog = () => {
    if (saving || changingStatusUser) return
    setPendingAdminAction(null)
    setAccountAccessReason('')
  }

  const confirmPendingAdminAction = async () => {
    if (!pendingAdminAction) return

    const reason = accountAccessReason.trim()
    if (reason.length < 3) {
      setError('A reason of at least 3 characters is required')
      return
    }

    const { user } = pendingAdminAction
    setError(null)

    try {
      if (pendingAdminAction.kind === 'role') {
        setSaving(user.id)
        const result = await updateUserRole(user.id, pendingAdminAction.newRole, reason)
        setInviteSuccess(result.message || 'User role updated successfully')
        const newChanges = new Map(roleChanges)
        newChanges.delete(user.id)
        setRoleChanges(newChanges)
      } else {
        setChangingStatusUser(user.id)
        const { action } = pendingAdminAction
        const result = action === 'activate'
          ? await activateAccount(user.id, reason)
          : action === 'suspend'
            ? await suspendAccount(user.id, reason)
            : action === 'reactivate'
              ? await reactivateAccount(user.id, reason)
              : await deactivateAccount(user.id, reason)

        if (!result || typeof (result as any).success !== 'boolean') {
          throw new Error('Account status change failed: unexpected response from server')
        }
        setInviteSuccess(result.message || 'Account status updated successfully')
      }

      setPendingAdminAction(null)
      setAccountAccessReason('')
      await loadUsers()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update account access')
      console.error('Error updating account access:', err)
    } finally {
      setSaving(null)
      setChangingStatusUser(null)
    }
  }

  const pendingActionTitle = pendingAdminAction?.kind === 'role'
    ? pendingAdminAction.user.account_status === 'invited'
      || pendingAdminAction.user.account_status === 'pending'
      ? `Approve ${pendingAdminAction.user.email}`
      : `Change access for ${pendingAdminAction.user.email}`
    : pendingAdminAction
      ? `${pendingAdminAction.action[0].toUpperCase()}${pendingAdminAction.action.slice(1)} ${pendingAdminAction.user.email}`
      : 'Update account access'

  const pendingActionDescription = pendingAdminAction?.kind === 'role'
    ? `Set this account to ${pendingAdminAction.newRole}. Invited and pending accounts become active when their role is approved.`
    : pendingAdminAction?.action === 'deactivate'
      ? 'Their profile and audit history will be preserved, but application access will be blocked.'
      : 'This change takes effect immediately and will be recorded in the account audit history.'

  const pendingActionButtonLabel = pendingAdminAction?.kind === 'role'
    ? pendingAdminAction.user.account_status === 'invited'
      || pendingAdminAction.user.account_status === 'pending'
      ? 'Approve account'
      : 'Save role'
    : pendingAdminAction
      ? `${pendingAdminAction.action[0].toUpperCase()}${pendingAdminAction.action.slice(1)} account`
      : 'Confirm change'

  const pendingActionIsSaving = Boolean(
    pendingAdminAction
      && (saving === pendingAdminAction.user.id || changingStatusUser === pendingAdminAction.user.id)
  )

  const getRoleBadgeColor = (role: UserRole) => {
    switch (role) {
      case 'admin':
        return 'bg-purple-100 text-purple-800 border-purple-200'
      case 'ops':
        return 'bg-blue-100 text-blue-800 border-blue-200'
      case 'readonly':
        return 'bg-gray-100 text-gray-800 border-gray-200'
      case 'client':
      case 'client_admin':
      case 'area_manager':
        return 'bg-orange-100 text-orange-800 border-orange-200'
      case 'pending':
        return 'bg-yellow-100 text-yellow-800 border-yellow-200'
      default:
        return 'bg-gray-100 text-gray-800 border-gray-200'
    }
  }

  const getRoleDescription = (role: UserRole) => {
    switch (role) {
      case 'admin':
        return 'Full access including admin page'
      case 'ops':
        return 'Can add and see everything'
      case 'readonly':
        return 'View-only access to approved operational records and reports'
      case 'client':
        return 'Legacy client role; do not assign to new users'
      case 'client_admin':
        return 'FRA Action Plans for all assigned Footasylum stores'
      case 'area_manager':
        return 'FRA actions for assigned stores only; KSS closes actions'
      case 'pending':
        return 'Awaiting admin approval - no access'
      default:
        return ''
    }
  }

  const getStatusBadgeColor = (status: AccountStatus) => {
    switch (status) {
      case 'active':
        return 'border-green-200 bg-green-100 text-green-800'
      case 'invited':
        return 'border-sky-200 bg-sky-100 text-sky-800'
      case 'pending':
        return 'border-yellow-200 bg-yellow-100 text-yellow-800'
      case 'suspended':
        return 'border-amber-200 bg-amber-100 text-amber-800'
      case 'deactivated':
        return 'border-red-200 bg-red-100 text-red-800'
    }
  }

  const renderLifecycleControls = (user: UserWithProfile) => {
    const isChanging = changingStatusUser === user.id

    return (
      <div className="flex flex-wrap items-center gap-2">
        {(user.account_status === 'invited' || user.account_status === 'pending') && (
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={isChanging || saving === user.id}
            onClick={() => handleAccountStatusChange(user, 'activate')}
          >
            <PlayCircle className="mr-2 h-4 w-4" />
            Activate
          </Button>
        )}
        {user.account_status === 'active' && (
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={isChanging || saving === user.id}
            onClick={() => handleAccountStatusChange(user, 'suspend')}
          >
            <PauseCircle className="mr-2 h-4 w-4" />
            Suspend
          </Button>
        )}
        {(user.account_status === 'suspended' || user.account_status === 'deactivated') && (
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={isChanging || saving === user.id}
            onClick={() => handleAccountStatusChange(user, 'reactivate')}
          >
            <PlayCircle className="mr-2 h-4 w-4" />
            Reactivate
          </Button>
        )}
        {user.account_status !== 'deactivated' && (
          <Button
            type="button"
            size="sm"
            variant="outline"
            className="border-red-200 text-red-700 hover:bg-red-50 hover:text-red-800"
            disabled={isChanging || saving === user.id}
            onClick={() => handleAccountStatusChange(user, 'deactivate')}
          >
            {isChanging ? (
              <Loader2 className="mr-2 h-4 w-4 animate-spin" />
            ) : (
              <UserX className="mr-2 h-4 w-4" />
            )}
            Deactivate
          </Button>
        )}
      </div>
    )
  }

  const formatLastLoggedIn = (value: string | null) => {
    if (!value) return 'Never'
    return formatAppDateTime(value, {
      year: 'numeric',
      month: 'short',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }, 'Unknown')
  }

  if (loading) {
    return (
      <Card>
        <CardContent className="flex items-center justify-center py-12">
          <Loader2 className="h-8 w-8 animate-spin text-blue-600" />
          <span className="ml-3 text-muted-foreground">Loading users...</span>
        </CardContent>
      </Card>
    )
  }

  if (error && users.length === 0) {
    return (
      <Card>
        <CardContent className="py-12">
          <div className="text-center">
            <p className="text-red-600 mb-4">{error}</p>
            <Button onClick={loadUsers} variant="outline">
              <RefreshCw className="h-4 w-4 mr-2" />
              Retry
            </Button>
          </div>
        </CardContent>
      </Card>
    )
  }

  return (
    <div className="space-y-4">
      {error && (
        <div className="bg-red-50 border border-red-200 text-red-800 px-4 py-3 rounded-md">
          {error}
        </div>
      )}

      {inviteSuccess && (
        <div className="bg-green-50 border border-green-200 text-green-800 px-4 py-3 rounded-md">
          {inviteSuccess}
        </div>
      )}

      {/* Invite User Section */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <UserPlus className="h-5 w-5" />
            Prepare login email
          </CardTitle>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleInviteUser} className="space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div className="md:col-span-2">
                <Label htmlFor="invite-email">Email Address</Label>
                <Input
                  id="invite-email"
                  type="email"
                  placeholder="user@example.com"
                  value={inviteEmail}
                  onChange={(e) => setInviteEmail(e.target.value)}
                  required
                  disabled={inviting}
                  className="mt-1"
                />
              </div>
              <div>
                <Label htmlFor="invite-role">Initial Role</Label>
                <Select
                  value={inviteRole}
                  onValueChange={(value) => setInviteRole(value as UserRole)}
                  disabled={inviting}
                >
                  <SelectTrigger id="invite-role" className="mt-1">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="ops">Ops</SelectItem>
                    <SelectItem value="readonly">Readonly</SelectItem>
                    <SelectItem value="admin">Admin</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
            <Button
              type="submit"
              disabled={inviting || !inviteEmail.trim()}
              className="w-full sm:w-auto"
            >
              {inviting ? (
                <>
                  <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                  Preparing code...
                </>
              ) : (
                <>
                  <Mail className="h-4 w-4 mr-2" />
                  Create code and email text
                </>
              )}
            </Button>
            <p className="text-sm text-muted-foreground">
              Nothing is emailed automatically. New accounts remain inactive until you approve their access. For an existing active account, this creates a fresh password setup code without changing its role.
            </p>
          </form>
          {preparedLogin && (
            <div className="mt-5 space-y-3 rounded-lg border border-indigo-200 bg-indigo-50 p-4">
              <p className="text-sm font-semibold text-slate-900">Ready to copy — no email sent</p>
              <p className="text-sm text-slate-700">To: {preparedLogin.email}</p>
              <p className="text-sm text-slate-700">Subject: Your Footasylum login code</p>
              <div className="rounded-md bg-white p-3 text-sm leading-6 text-slate-800 whitespace-pre-wrap">{`Hello,\n\nYour Footasylum account is ready. Open https://footasylum.kssnwltd.co.uk/login/code?mode=${preparedLogin.mode} and enter your work email and this one-time code:\n\n${preparedLogin.code}\n\nThen choose your password. If the code has expired, ask me for a fresh one.\n\nKind regards,\nDavid`}</div>
              <Button type="button" variant="outline" onClick={() => navigator.clipboard.writeText(`To: ${preparedLogin.email}\nSubject: Your Footasylum login code\n\nHello,\n\nYour Footasylum account is ready. Open https://footasylum.kssnwltd.co.uk/login/code?mode=${preparedLogin.mode} and enter your work email and this one-time code:\n\n${preparedLogin.code}\n\nThen choose your password. If the code has expired, ask me for a fresh one.\n\nKind regards,\nDavid`)}>
                Copy email text
              </Button>
              <p className="text-xs text-slate-600">The code is shown only on this screen. Copy it before leaving; generate a new one if it expires.</p>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Pending Users Section */}
      {pendingUsers.length > 0 && (
        <Card className="border-yellow-200 bg-yellow-50/50">
          <CardHeader>
            <div className="flex items-center justify-between">
              <div>
                <CardTitle className="text-yellow-900">Invited or Pending ({pendingUsers.length})</CardTitle>
                <p className="text-sm text-yellow-700 mt-1">
                  These accounts remain blocked until an administrator explicitly activates them
                </p>
              </div>
            </div>
          </CardHeader>
          <CardContent>
            <div className="space-y-3 xl:hidden">
              {pendingUsers.map((user) => {
                const pendingRole = roleChanges.get(user.id)
                const displayRole = pendingRole || user.role
                const hasChanges = roleChanges.has(user.id) && pendingRole !== 'pending'

                return (
                  <div key={user.id} className="rounded-lg border border-yellow-200 bg-white p-4 space-y-3">
                    <div className="space-y-1">
                      <p className="text-xs font-medium uppercase tracking-wide text-yellow-700">
                        {accountStatusLabel(user.account_status)}
                      </p>
                      <p className="text-sm font-medium break-all">{user.email}</p>
                      <p className="text-sm text-muted-foreground">{user.full_name || 'No name provided'}</p>
                    </div>
                    <div className="space-y-2">
                      <Label htmlFor={`pending-role-${user.id}`} className="text-xs text-muted-foreground">
                        Assign role
                      </Label>
                      <Select
                        value={displayRole}
                        onValueChange={(value) => handleRoleChange(user.id, value as UserRole)}
                        disabled={saving === user.id}
                      >
                        <SelectTrigger id={`pending-role-${user.id}`} className="w-full">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="admin">Admin</SelectItem>
                          <SelectItem value="ops">Ops</SelectItem>
                          <SelectItem value="readonly">Readonly</SelectItem>
                          <SelectItem value="client" disabled>Legacy client (existing)</SelectItem>
                          <SelectItem value="client_admin">Footasylum Client Admin</SelectItem>
                          <SelectItem value="area_manager">Area Manager</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                    <div className="flex flex-col gap-2">
                      {hasChanges ? (
                        <Button
                          onClick={() => handleSaveRole(user.id)}
                          disabled={saving === user.id}
                          size="sm"
                          variant="default"
                          className="w-full"
                        >
                          {saving === user.id ? (
                            <>
                              <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                              Saving...
                            </>
                          ) : (
                            <>
                              <Save className="h-4 w-4 mr-2" />
                              Approve
                            </>
                          )}
                        </Button>
                      ) : (
                        <span className="text-xs text-muted-foreground">Select role to approve</span>
                      )}
                      {renderLifecycleControls(user)}
                    </div>
                  </div>
                )
              })}
            </div>
            <div className="hidden xl:block rounded-md border border-yellow-200 overflow-hidden bg-white">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Email</TableHead>
                    <TableHead>Full Name</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead>Change Role</TableHead>
                    <TableHead>Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {pendingUsers.map((user) => {
                    const pendingRole = roleChanges.get(user.id)
                    const displayRole = pendingRole || user.role
                    const hasChanges = roleChanges.has(user.id) && pendingRole !== 'pending'

                    return (
                      <TableRow key={user.id} className="bg-yellow-50/50">
                        <TableCell className="font-medium break-all">{user.email}</TableCell>
                        <TableCell>{user.full_name || '—'}</TableCell>
                        <TableCell>
                          <Badge variant="outline" className={getStatusBadgeColor(user.account_status)}>
                            {accountStatusLabel(user.account_status)}
                          </Badge>
                        </TableCell>
                        <TableCell>
                          <Select
                            value={displayRole}
                            onValueChange={(value) => handleRoleChange(user.id, value as UserRole)}
                            disabled={saving === user.id}
                          >
                            <SelectTrigger aria-label={`Role for ${user.full_name || user.email || "this user"}`} className="w-full min-w-[160px]">
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                              <SelectItem value="admin">Admin</SelectItem>
                              <SelectItem value="ops">Ops</SelectItem>
                              <SelectItem value="readonly">Readonly</SelectItem>
                              <SelectItem value="client" disabled>Legacy client (existing)</SelectItem>
                          <SelectItem value="client_admin">Footasylum Client Admin</SelectItem>
                          <SelectItem value="area_manager">Area Manager</SelectItem>
                            </SelectContent>
                          </Select>
                        </TableCell>
                        <TableCell>
                          <div className="flex items-center gap-2 flex-wrap">
                            {hasChanges ? (
                              <Button
                                onClick={() => handleSaveRole(user.id)}
                                disabled={saving === user.id}
                                size="sm"
                                variant="default"
                              >
                                {saving === user.id ? (
                                  <>
                                    <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                                    Saving...
                                  </>
                                ) : (
                                  <>
                                    <Save className="h-4 w-4 mr-2" />
                                    Approve
                                  </>
                                )}
                              </Button>
                            ) : (
                              <span className="text-sm text-muted-foreground">Select role to approve</span>
                            )}
                            {renderLifecycleControls(user)}
                          </div>
                        </TableCell>
                      </TableRow>
                    )
                  })}
                </TableBody>
              </Table>
            </div>
          </CardContent>
        </Card>
      )}

      <Card>
        <CardHeader>
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <CardTitle>All Users ({users.length})</CardTitle>
            <Button onClick={loadUsers} variant="outline" size="sm" className="w-full sm:w-auto">
              <RefreshCw className="h-4 w-4 mr-2" />
              Refresh
            </Button>
          </div>
        </CardHeader>
        <CardContent>
          <div className="space-y-3 xl:hidden">
            {users.length === 0 ? (
              <div className="rounded-lg border p-6 text-center text-sm text-muted-foreground">
                No users found
              </div>
            ) : (
              users.map((user) => {
                const pendingRole = roleChanges.get(user.id)
                const displayRole = pendingRole || user.role
                const hasChanges = roleChanges.has(user.id)

                return (
                  <div key={user.id} className="rounded-lg border bg-white p-4 space-y-3">
                    <div className="space-y-1">
                      <p className="text-sm font-medium break-all">{user.email}</p>
                      <p className="text-sm text-muted-foreground">{user.full_name || 'No name provided'}</p>
                      <p className="text-xs text-muted-foreground">
                        Last logged in: {formatLastLoggedIn(user.last_sign_in_at)}
                      </p>
                    </div>
                    <div className="flex items-center gap-2 flex-wrap">
                      <Badge variant="outline" className={getRoleBadgeColor(user.role)}>
                        {user.role}
                      </Badge>
                      <Badge
                        variant="outline"
                        className={getStatusBadgeColor(user.account_status)}
                        title={user.status_change_reason || undefined}
                      >
                        {accountStatusLabel(user.account_status)}
                      </Badge>
                      {pendingRole && (
                        <span className="text-xs text-muted-foreground">
                          Pending change to {pendingRole}
                        </span>
                      )}
                    </div>
                    <div className="space-y-2">
                      <Label htmlFor={`all-role-${user.id}`} className="text-xs text-muted-foreground">
                        Change role
                      </Label>
                      <Select
                        value={displayRole}
                        onValueChange={(value) => handleRoleChange(user.id, value as UserRole)}
                        disabled={saving === user.id}
                      >
                        <SelectTrigger id={`all-role-${user.id}`} className="w-full">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="admin">Admin</SelectItem>
                          <SelectItem value="ops">Ops</SelectItem>
                          <SelectItem value="readonly">Readonly</SelectItem>
                          <SelectItem value="client" disabled>Legacy client (existing)</SelectItem>
                          <SelectItem value="client_admin">Footasylum Client Admin</SelectItem>
                          <SelectItem value="area_manager">Area Manager</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                    <div className="flex flex-col gap-2">
                      {hasChanges ? (
                        <Button
                          onClick={() => handleSaveRole(user.id)}
                          disabled={saving === user.id}
                          size="sm"
                          variant="default"
                          className="w-full"
                        >
                          {saving === user.id ? (
                            <>
                              <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                              Saving...
                            </>
                          ) : (
                            <>
                              <Save className="h-4 w-4 mr-2" />
                              Save
                            </>
                          )}
                        </Button>
                      ) : (
                        <span className="text-xs text-muted-foreground">No changes</span>
                      )}
                      {renderLifecycleControls(user)}
                    </div>
                  </div>
                )
              })
            )}
          </div>
          <div className="hidden xl:block rounded-md border overflow-hidden">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Email</TableHead>
                  <TableHead>Full Name</TableHead>
                  <TableHead>Last Logged In</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Current Role</TableHead>
                  <TableHead>Change Role</TableHead>
                  <TableHead>Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {users.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={7} className="text-center text-muted-foreground py-8">
                      No users found
                    </TableCell>
                  </TableRow>
                ) : (
                  users.map((user) => {
                    const pendingRole = roleChanges.get(user.id)
                    const displayRole = pendingRole || user.role
                    const hasChanges = roleChanges.has(user.id)

                    return (
                      <TableRow key={user.id}>
                        <TableCell className="font-medium break-all">{user.email}</TableCell>
                        <TableCell>{user.full_name || '—'}</TableCell>
                        <TableCell>{formatLastLoggedIn(user.last_sign_in_at)}</TableCell>
                        <TableCell>
                          <Badge
                            variant="outline"
                            className={getStatusBadgeColor(user.account_status)}
                            title={user.status_change_reason || undefined}
                          >
                            {accountStatusLabel(user.account_status)}
                          </Badge>
                        </TableCell>
                        <TableCell>
                          <Badge variant="outline" className={getRoleBadgeColor(user.role)}>
                            {user.role}
                          </Badge>
                          {pendingRole && (
                            <span className="ml-2 text-xs text-muted-foreground">
                              → {pendingRole}
                            </span>
                          )}
                        </TableCell>
                        <TableCell>
                          <Select
                            value={displayRole}
                            onValueChange={(value) => handleRoleChange(user.id, value as UserRole)}
                            disabled={saving === user.id}
                          >
                            <SelectTrigger aria-label={`Role for ${user.full_name || user.email || "this user"}`} className="w-full min-w-[160px]">
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                              <SelectItem value="admin">Admin</SelectItem>
                              <SelectItem value="ops">Ops</SelectItem>
                              <SelectItem value="readonly">Readonly</SelectItem>
                              <SelectItem value="client" disabled>Legacy client (existing)</SelectItem>
                          <SelectItem value="client_admin">Footasylum Client Admin</SelectItem>
                          <SelectItem value="area_manager">Area Manager</SelectItem>
                            </SelectContent>
                          </Select>
                        </TableCell>
                        <TableCell>
                          <div className="flex items-center gap-2 flex-wrap">
                            {hasChanges ? (
                              <Button
                                onClick={() => handleSaveRole(user.id)}
                                disabled={saving === user.id}
                                size="sm"
                                variant="default"
                              >
                                {saving === user.id ? (
                                  <>
                                    <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                                    Saving...
                                  </>
                                ) : (
                                  <>
                                    <Save className="h-4 w-4 mr-2" />
                                    Save
                                  </>
                                )}
                              </Button>
                            ) : (
                              <span className="text-sm text-muted-foreground">No changes</span>
                            )}
                            {renderLifecycleControls(user)}
                          </div>
                        </TableCell>
                      </TableRow>
                    )
                  })
                )}
              </TableBody>
            </Table>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Role Descriptions</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="space-y-3 text-sm">
            <div>
              <Badge variant="outline" className="bg-purple-100 text-purple-800 border-purple-200 mr-2">
                Admin
              </Badge>
              <span className="text-muted-foreground">
                Full access to all features including this admin page, SafeHub Audit Lab, and Event Management Plans. Assign sparingly to trusted KSS administrators.
              </span>
            </div>
            <div>
              <Badge variant="outline" className="bg-blue-100 text-blue-800 border-blue-200 mr-2">
                Ops
              </Badge>
              <span className="text-muted-foreground">
                Can add and see everything. Standard access for internal team members.
              </span>
            </div>
            <div>
              <Badge variant="outline" className="bg-gray-100 text-gray-800 border-gray-200 mr-2">
                Readonly
              </Badge>
              <span className="text-muted-foreground">
                View-only access to approved records and report exports. Cannot create, edit, or delete operational records.
              </span>
            </div>
            <div>
              <Badge variant="outline" className="bg-orange-100 text-orange-800 border-orange-200 mr-2">
                Client Admin / Area Manager
              </Badge>
              <span className="text-muted-foreground">
                Client Admins see their assigned Footasylum stores. Area Managers see only their assigned stores and can record action progress and evidence. KSS Admin/Ops verify and close actions.
              </span>
            </div>
            <div>
              <Badge variant="outline" className="bg-yellow-100 text-yellow-800 border-yellow-200 mr-2">
                Pending
              </Badge>
              <span className="text-muted-foreground">
                New users awaiting admin approval. Cannot access the system until approved and assigned a role.
              </span>
            </div>
          </div>
        </CardContent>
      </Card>

      <Dialog
        open={pendingAdminAction !== null}
        onOpenChange={(open) => {
          if (!open) closeAccountAccessDialog()
        }}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{pendingActionTitle}</DialogTitle>
            <DialogDescription>{pendingActionDescription}</DialogDescription>
          </DialogHeader>
          <div className="space-y-2">
            <Label htmlFor="account-access-reason">Account access reason</Label>
            <Textarea
              id="account-access-reason"
              value={accountAccessReason}
              onChange={(event) => setAccountAccessReason(event.target.value)}
              placeholder="Add a reason for the audit history"
              disabled={pendingActionIsSaving}
            />
          </div>
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={closeAccountAccessDialog}
              disabled={pendingActionIsSaving}
            >
              Cancel
            </Button>
            <Button
              type="button"
              variant={pendingAdminAction?.kind === 'status' && pendingAdminAction.action === 'deactivate'
                ? 'destructive'
                : 'default'}
              onClick={confirmPendingAdminAction}
              disabled={pendingActionIsSaving || accountAccessReason.trim().length < 3}
            >
              {pendingActionIsSaving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              {pendingActionButtonLabel}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
