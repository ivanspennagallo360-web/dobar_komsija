import { createServerClient } from '@supabase/ssr'
import { NextResponse, type NextRequest } from 'next/server'

import type { Database } from './database.types'
import { getSupabaseEnv } from './env'

export const LOGIN_PATH = '/prijava'

/**
 * Osvežava Supabase sesiju (token) i radi optimističku proveru prijave.
 * Prava provera je u DAL-u (lib/dal.ts), jer Proxy nije dovoljan za Server Actions.
 */
export async function updateSession(request: NextRequest) {
  let response = NextResponse.next({ request })
  const { url, key } = getSupabaseEnv()

  const supabase = createServerClient<Database>(url, key, {
    cookies: {
      getAll() {
        return request.cookies.getAll()
      },
      setAll(cookiesToSet, headers) {
        cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value))
        response = NextResponse.next({ request })
        cookiesToSet.forEach(({ name, value, options }) =>
          response.cookies.set(name, value, options),
        )
        Object.entries(headers).forEach(([headerName, value]) =>
          response.headers.set(headerName, value),
        )
      },
    },
  })

  // Ne ubacivati kod između createServerClient i getClaims().
  const { data } = await supabase.auth.getClaims()
  const isSignedIn = Boolean(data?.claims?.sub)

  const { pathname, search } = request.nextUrl
  const isLoginPage = pathname === LOGIN_PATH
  // Server Actions su POST zahtevi; njih ne preusmeravamo, već ih štiti requireUser().
  const isPageRequest = request.method === 'GET' || request.method === 'HEAD'

  if (!isSignedIn && !isLoginPage && isPageRequest) {
    const loginUrl = request.nextUrl.clone()
    loginUrl.pathname = LOGIN_PATH
    loginUrl.search = ''
    if (pathname !== '/') {
      loginUrl.searchParams.set('next', pathname + search)
    }
    return redirectKeepingCookies(loginUrl, response)
  }

  if (isSignedIn && isLoginPage && isPageRequest) {
    const homeUrl = request.nextUrl.clone()
    homeUrl.pathname = '/'
    homeUrl.search = ''
    return redirectKeepingCookies(homeUrl, response)
  }

  return response
}

/** Preusmerenje koje zadržava kolačiće i zaglavlja koje je Supabase postavio. */
function redirectKeepingCookies(url: URL, source: NextResponse) {
  const redirect = NextResponse.redirect(url)
  source.cookies.getAll().forEach((cookie) => redirect.cookies.set(cookie))
  const cacheControl = source.headers.get('Cache-Control')
  if (cacheControl) redirect.headers.set('Cache-Control', cacheControl)
  return redirect
}
