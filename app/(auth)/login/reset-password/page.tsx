'use client'

import { useState, useEffect, Suspense } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import Link from 'next/link'
import { createClient } from '@/lib/supabase/client'
import { AuthShell } from '@/components/auth/auth-shell'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'

const authCardClassName =
  'w-full overflow-hidden rounded-[24px] border border-white/60 bg-white/95 shadow-[0_20px_48px_rgba(2,12,27,0.28)] backdrop-blur-md sm:rounded-lg sm:border-0 sm:bg-white sm:shadow-2xl'

function ResetPasswordContent() {
  const router = useRouter()
  const searchParams = useSearchParams()
  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)
  const [success, setSuccess] = useState(false)
  const [linkType, setLinkType] = useState<string | null>(null)
  const [isExpired, setIsExpired] = useState(false)
  const queryLinkType = searchParams?.get('type') || null
  const activeLinkType = linkType || queryLinkType
  const isInvite = activeLinkType === 'invite'

  useEffect(() => {
    const hash = new URLSearchParams(window.location.hash.slice(1))
    const query = new URLSearchParams(window.location.search)
    setLinkType(hash.get('type') || query.get('type'))
    setIsExpired(!(hash.get('access_token') || query.get('access_token')))
  }, [searchParams])

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setError(null)

    if (password !== confirmPassword) {
      setError('Passwords do not match')
      return
    }

    if (password.length < 6) {
      setError('Password must be at least 6 characters')
      return
    }

    setLoading(true)

    try {
      const supabase = createClient()

      // Get the access token from the URL (check both hash and query params)
      const hashParams = new URLSearchParams(window.location.hash.substring(1))
      const queryParams = new URLSearchParams(window.location.search)

      const accessToken = hashParams.get('access_token') || queryParams.get('access_token')
      const refreshToken = hashParams.get('refresh_token') || queryParams.get('refresh_token')

      if (!accessToken) {
        setIsExpired(true)
        return
      }

      // Set the session with the tokens from the email link
      const { error: sessionError } = await supabase.auth.setSession({
        access_token: accessToken,
        refresh_token: refreshToken || '',
      })

      if (sessionError) {
        if (sessionError.status && sessionError.status >= 400 && sessionError.status < 500 && sessionError.status !== 429) {
          setIsExpired(true)
        } else {
          setError('Couldn’t check your link. Check your connection and try again.')
        }
        return
      }

      // Update the password
      const { error: updateError } = await supabase.auth.updateUser({
        password: password,
      })

      if (updateError) {
        setError(updateError.message)
      } else {
        setSuccess(true)
        // Redirect to home page after password is set (user is now logged in)
        setTimeout(() => {
          router.push('/')
          router.refresh()
        }, 1500)
      }
    } catch {
      setError('Couldn’t update your password. Check your connection and try again.')
    } finally {
      setLoading(false)
    }
  }

  if (success) {
    return (
      <AuthShell logoSize="compact" desktopLogoPosition="corner" contentClassName="max-w-[calc(100vw-2rem)] sm:max-w-md">
          <Card className={authCardClassName} data-reset-card>
            <CardHeader className="px-5 py-6 text-center sm:px-6 sm:py-6">
              <CardTitle className="mb-2 text-2xl font-bold text-slate-900 sm:text-3xl">
                Password set successfully
              </CardTitle>
              <CardDescription className="text-sm text-slate-600 sm:text-base">
                Your password has been set. Redirecting to the app...
              </CardDescription>
            </CardHeader>
          </Card>
      </AuthShell>
    )
  }

  if (isExpired) {
    return (
      <AuthShell logoSize="compact" desktopLogoPosition="corner">
        <Card className={authCardClassName} data-reset-card>
          <CardHeader className="px-5 pt-5 text-center sm:px-6 sm:pt-6">
            <CardTitle className="text-2xl font-bold text-slate-900 sm:text-3xl">
              {isInvite ? 'Request a new invitation' : 'Request a new link'}
            </CardTitle>
            <CardDescription role="alert" className="text-sm text-slate-700 sm:text-base">
              {isInvite
                ? 'This invitation is missing or has expired. Ask your administrator to send a new one.'
                : 'This password reset link is missing or has expired. Request a new one to continue.'}
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3 px-5 pb-5 sm:px-6 sm:pb-6">
            <Button asChild className="min-h-11 w-full bg-[#0e1925] text-white hover:bg-[#1a2f3f]">
              <Link href="/login/forgot-password">
                {isInvite ? 'Reset an existing password' : 'Request a new reset link'}
              </Link>
            </Button>
            <Button variant="ghost" asChild className="min-h-11 w-full text-[#0e1925]">
              <Link href="/login">Back to sign in</Link>
            </Button>
          </CardContent>
        </Card>
      </AuthShell>
    )
  }

  return (
    <AuthShell logoSize="compact" desktopLogoPosition="corner" contentClassName="max-w-[calc(100vw-2rem)] sm:max-w-md">
        <Card className={authCardClassName} data-reset-card>
          <CardHeader className="px-5 pt-5 text-center sm:px-6 sm:pt-6">
            <CardTitle className="mb-2 text-2xl font-bold text-slate-900 sm:text-3xl">
              {isInvite ? 'Set your password' : 'Set new password'}
            </CardTitle>
            <CardDescription className="mx-auto max-w-sm text-sm text-slate-600 sm:text-base">
              {isInvite ? 'Choose a password to complete your account setup.' : 'Enter your new password below.'}
            </CardDescription>
          </CardHeader>
          <CardContent className="px-5 pb-5 sm:px-6 sm:pb-6">
            <form onSubmit={handleSubmit} className="space-y-4">
              <div className="space-y-2">
                <Label htmlFor="password" className="text-slate-700 font-medium">New Password</Label>
                <Input
                  id="password"
                  type="password"
                  placeholder="Enter new password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  autoComplete="new-password"
                  required
                  minLength={6}
                  className="bg-white"
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="confirmPassword" className="text-slate-700 font-medium">Confirm Password</Label>
                <Input
                  id="confirmPassword"
                  type="password"
                  placeholder="Confirm new password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  autoComplete="new-password"
                  required
                  minLength={6}
                  className="bg-white"
                />
              </div>
              {error && (
                <div role="alert" className="rounded-md bg-red-50 p-3 text-sm text-red-800">
                  {error}
                </div>
              )}
              <Button type="submit" className="min-h-11 w-full bg-[#0e1925] text-white hover:bg-[#1a2f3f]" disabled={loading}>
                {loading ? 'Updating password…' : 'Update password'}
              </Button>
            </form>
          </CardContent>
        </Card>
    </AuthShell>
  )
}

export default function ResetPasswordPage() {
  return (
    <Suspense fallback={
      <AuthShell logoSize="compact" desktopLogoPosition="corner" contentClassName="max-w-[calc(100vw-2rem)] sm:max-w-md">
        <Card className={authCardClassName} data-reset-card>
          <CardContent className="flex items-center justify-center py-12">
            <div className="text-center">
              <p className="text-slate-600">Loading...</p>
            </div>
          </CardContent>
        </Card>
      </AuthShell>
    }>
      <ResetPasswordContent />
    </Suspense>
  )
}
