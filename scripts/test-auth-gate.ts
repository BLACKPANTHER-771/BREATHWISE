/**
 * Test Suite: Mandatory Signup Gate for Unauthenticated Visitors
 * Verifies that visitors opening the link without an active account
 * are automatically redirected to /signup.
 */

import { NextRequest } from 'next/server'
import { updateSession } from '../lib/supabase/middleware'

async function runAuthGateTests() {
  console.log('\n=== Testing Mandatory Signup / Auth Gate ===\n')

  // Test 1: Unauthenticated request to root '/'
  const reqRoot = new NextRequest('http://localhost:3000/')
  const resRoot = await updateSession(reqRoot)
  console.log('Test 1: Request to root "/" without auth cookie')
  console.log('Status:', resRoot.status)
  console.log('Location:', resRoot.headers.get('location'))
  if (resRoot.status === 307 && resRoot.headers.get('location')?.endsWith('/signup')) {
    console.log('  ✓ Correctly redirected to /signup')
  } else {
    throw new Error('Test 1 failed: Expected 307 redirect to /signup')
  }

  // Test 2: Unauthenticated request to deep page '/today'
  const reqToday = new NextRequest('http://localhost:3000/today')
  const resToday = await updateSession(reqToday)
  console.log('\nTest 2: Request to "/today" without auth cookie')
  console.log('Status:', resToday.status)
  console.log('Location:', resToday.headers.get('location'))
  if (resToday.status === 307 && resToday.headers.get('location')?.includes('/signup?next=%2Ftoday')) {
    console.log('  ✓ Correctly redirected to /signup with ?next=/today')
  } else {
    throw new Error('Test 2 failed: Expected 307 redirect to /signup?next=%2Ftoday')
  }

  // Test 3: Unauthenticated request to '/signup' itself
  const reqSignup = new NextRequest('http://localhost:3000/signup')
  const resSignup = await updateSession(reqSignup)
  console.log('\nTest 3: Request directly to "/signup"')
  console.log('Status:', resSignup.status)
  console.log('Location:', resSignup.headers.get('location'))
  if (resSignup.status !== 307) {
    console.log('  ✓ Correctly permitted without redirect loop')
  } else {
    throw new Error('Test 3 failed: /signup should not be redirected')
  }

  // Test 4: Unauthenticated request to '/login'
  const reqLogin = new NextRequest('http://localhost:3000/login')
  const resLogin = await updateSession(reqLogin)
  console.log('\nTest 4: Request directly to "/login"')
  console.log('Status:', resLogin.status)
  if (resLogin.status !== 307) {
    console.log('  ✓ Correctly permitted for existing account holders')
  } else {
    throw new Error('Test 4 failed: /login should not be redirected')
  }

  // Test 5: Unauthenticated request to API endpoint '/api/aqi/live'
  const reqApi = new NextRequest('http://localhost:3000/api/aqi/live')
  const resApi = await updateSession(reqApi)
  console.log('\nTest 5: Request to API endpoint "/api/aqi/live"')
  console.log('Status:', resApi.status)
  if (resApi.status !== 307) {
    console.log('  ✓ API endpoints correctly excluded from HTML signup redirection')
  } else {
    throw new Error('Test 5 failed: /api/* should not be redirected to /signup')
  }

  console.log('\n------------------------------------------------------------')
  console.log('Auth Gate Test Suite: All 5 Tests Passed Successfully!')
  console.log('------------------------------------------------------------\n')
}

runAuthGateTests().catch((err) => {
  console.error(err)
  process.exit(1)
})
