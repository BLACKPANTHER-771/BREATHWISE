import { createServerClient } from '@supabase/ssr'
import { NextResponse, type NextRequest } from 'next/server'

/**
 * Updates user session on incoming requests and ensures cookies remain fresh.
 * Handles protected route enforcement and onboarding redirection.
 */
export async function updateSession(request: NextRequest) {
  let supabaseResponse = NextResponse.next({
    request,
  })

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://kuqeskcvfyjqjxbdcsbu.supabase.co'
  const supabaseKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || 'sb_publishable_zCuJdgCnF0b10zM0i3Y3mg_vbcyGICj'

  const supabase = createServerClient(supabaseUrl, supabaseKey, {
    cookies: {
      getAll() {
        return request.cookies.getAll()
      },
      setAll(cookiesToSet) {
        cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value))
        supabaseResponse = NextResponse.next({
          request,
        })
        cookiesToSet.forEach(({ name, value, options }) =>
          supabaseResponse.cookies.set(name, value, options)
        )
      },
    },
  })

  let user = null
  try {
    const { data } = await supabase.auth.getUser()
    user = data?.user ?? null
  } catch (err) {
    console.warn('Middleware auth verification error:', err)
  }

  const pathname = request.nextUrl.pathname

  // Protected route checking
  const isAuthRoute =
    pathname.startsWith('/signup') ||
    pathname.startsWith('/login') ||
    pathname.startsWith('/forgot-password') ||
    pathname.startsWith('/reset-password')

  const isPublicOrApi =
    pathname.startsWith('/api') ||
    pathname.includes('.') ||
    pathname.startsWith('/_next')

  // If user is logged in and navigates to an auth page, redirect to /today
  if (user && isAuthRoute) {
    const url = request.nextUrl.clone()
    url.pathname = '/today'
    return NextResponse.redirect(url)
  }

  // If visitor is NOT logged in and attempting to open the app or any dashboard page,
  // immediately redirect them to /signup to create an account.
  if (!user && !isAuthRoute && !isPublicOrApi) {
    const url = request.nextUrl.clone()
    url.pathname = '/signup'
    if (pathname !== '/' && pathname !== '') {
      url.searchParams.set('next', pathname)
    }
    return NextResponse.redirect(url)
  }

  return supabaseResponse
}
