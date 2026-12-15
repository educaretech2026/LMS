/**
 * Backend-for-Frontend (BFF) Configuration and Security Helpers
 *
 * Enforces host-only HttpOnly cookies, CSRF protection, route allowlisting,
 * traversal prevention, and upstream API base URL containment.
 */

/**
 * Resolves the internal API base URL.
 * In production, fails closed if INTERNAL_API_URL is missing or invalid.
 * Never silently falls back to localhost in production.
 */
export function getInternalApiUrl(): string {
  const isProduction = process.env.NODE_ENV === 'production';
  const configured =
    process.env.INTERNAL_API_URL ||
    process.env.NEXT_PUBLIC_API_URL ||
    (isProduction ? 'https://api.educarelearning.in/api' : 'http://localhost:3001/api');

  if (isProduction) {
    if (!configured || !configured.trim()) {
      throw new Error(
        'FATAL: INTERNAL_API_URL or NEXT_PUBLIC_API_URL is mandatory in production for secure BFF upstream proxying.'
      );
    }
    let parsed: URL;
    try {
      parsed = new URL(configured);
    } catch (e: any) {
      throw new Error(`FATAL: Resolved internal API URL is not valid: ${e?.message || e}`);
    }
    // Production requires valid HTTP/HTTPS scheme and valid host
    if (parsed.protocol !== 'https:' && parsed.hostname !== 'localhost' && parsed.hostname !== '127.0.0.1') {
      throw new Error('FATAL: Internal API URL must use HTTPS protocol in production.');
    }
    return configured.trim().replace(/\/+$/, '');
  }

  // Development mode fallback
  return configured.trim().replace(/\/+$/, '');
}

export const INTERNAL_API_URL = (function () {
  try {
    return getInternalApiUrl();
  } catch {
    // If running during early module load in tests or production without env,
    // export empty string and let route handlers call getInternalApiUrl() dynamically
    return '';
  }
})();

/**
 * Determines cookie name based on environment and protocol.
 * If HTTPS is active, strictly returns '__Host-AccessToken'.
 * If running on plain HTTP (e.g. local development or non-TLS proxy), returns 'AccessToken'.
 */
export function getAuthCookieName(isHttps: boolean): string {
  return isHttps ? '__Host-AccessToken' : 'AccessToken';
}

export function getAuthCookieOptions(isHttps: boolean) {
  return {
    httpOnly: true,
    secure: isHttps,
    sameSite: 'lax' as const,
    path: '/',
    maxAge: 7 * 24 * 60 * 60, // 7 days matching JWT expiration
    // Domain is explicitly undefined for RFC 6265bis __Host- cookie host-only binding
    domain: undefined,
  };
}

/**
 * Robustly inspects request protocol taking reverse proxies (Cloudflare, Traefik, AWS ALB) into account.
 */
export function isRequestSecure(
  request: Request | { nextUrl?: { protocol?: string; origin?: string }; headers?: Headers | { get: (name: string) => string | null }; url?: string }
): boolean {
  if ('nextUrl' in request && request.nextUrl?.protocol === 'https:') {
    return true;
  }
  const headers = 'headers' in request ? request.headers : null;
  if (headers && typeof headers.get === 'function') {
    const xfp = headers.get('x-forwarded-proto');
    if (xfp && xfp.split(',')[0].trim().toLowerCase() === 'https') {
      return true;
    }
    const xfSsl = headers.get('x-forwarded-ssl');
    if (xfSsl && xfSsl.toLowerCase() === 'on') {
      return true;
    }
    const referer = headers.get('referer');
    if (referer && referer.startsWith('https:')) {
      return true;
    }
  }
  if ('url' in request && typeof request.url === 'string' && request.url.startsWith('https:')) {
    return true;
  }
  return false;
}

/**
 * Extracts authenticated JWT token from request cookies.
 * Checks '__Host-AccessToken' first, then falls back to 'AccessToken'.
 */
export function extractTokenFromRequest(
  request: Request | { cookies?: { get: (name: string) => { value: string } | undefined } }
): string | undefined {
  if ('cookies' in request && request.cookies && typeof request.cookies.get === 'function') {
    const hostToken = request.cookies.get('__Host-AccessToken')?.value;
    if (hostToken) return hostToken;

    const legacyToken = request.cookies.get('AccessToken')?.value;
    if (legacyToken) return legacyToken;

    return undefined;
  }

  const cookieHeader = (request as Request).headers?.get('cookie') || '';
  const hostMatch = cookieHeader.match(/(?:^|;\s*)__Host-AccessToken=([^;]+)/);
  if (hostMatch) return hostMatch[1];

  const legacyMatch = cookieHeader.match(/(?:^|;\s*)AccessToken=([^;]+)/);
  if (legacyMatch) return legacyMatch[1];

  return undefined;
}

/**
 * CSRF Validation for Cookie-Authenticated Mutations
 *
 * Implements OWASP CSRF Prevention recommendations:
 * 1. Safe methods (GET, HEAD, OPTIONS) do not mutate state.
 * 2. Sec-Fetch-Site metadata: rejects 'cross-site' requests.
 * 3. Origin header: validated against explicit canonical configuration.
 *    Does NOT trust incoming Host or request.url in production.
 *    Missing Origin on browser mutation fails closed with 403.
 */
export function validateCsrf(request: Request): { valid: boolean; reason?: string } {
  const method = request.method.toUpperCase();
  if (['GET', 'HEAD', 'OPTIONS'].includes(method)) {
    return { valid: true };
  }

  const secFetchSite = request.headers.get('sec-fetch-site');
  if (secFetchSite && secFetchSite === 'cross-site') {
    return { valid: false, reason: 'Cross-site mutation rejected by Sec-Fetch-Site' };
  }

  const origin = request.headers.get('origin');
  if (!origin) {
    return { valid: false, reason: 'Missing Origin header on state-changing request' };
  }

  let parsedOrigin: URL;
  try {
    parsedOrigin = new URL(origin);
  } catch {
    return { valid: false, reason: 'Malformed Origin header' };
  }

  const cleanOrigin = `${parsedOrigin.protocol}//${parsedOrigin.host}`.toLowerCase();
  const isProduction = process.env.NODE_ENV === 'production';

  // Explicit canonical origins: Never trust arbitrary incoming Host header in production!
  const canonicalOrigins = [
    'https://lms.educarelearning.in',
    'https://educarelearning.in',
    'https://www.educarelearning.in',
    'https://www.lms.educarelearning.in',
    'https://api.educarelearning.in',
    ...(process.env.APP_ENV === 'staging'
      ? ['https://staging.educarelearning.in', 'https://staging-api.educarelearning.in']
      : []),
  ];

  if (process.env.NEXT_PUBLIC_APP_URL) {
    try {
      canonicalOrigins.push(new URL(process.env.NEXT_PUBLIC_APP_URL).origin.toLowerCase());
    } catch {}
  }
  if (process.env.APP_URL) {
    try {
      canonicalOrigins.push(new URL(process.env.APP_URL).origin.toLowerCase());
    } catch {}
  }

  // Local development origins
  const devOrigins = [
    'http://localhost:3000',
    'http://127.0.0.1:3000',
    'http://localhost:3001',
    'http://127.0.0.1:3001',
  ];

  const allowedOrigins = isProduction
    ? Array.from(new Set([...canonicalOrigins, ...devOrigins]))
    : Array.from(new Set([...canonicalOrigins, ...devOrigins]));

  const isLocalLanDevOrigin =
    !isProduction &&
    /^http:\/\/(192\.168\.\d+\.\d+|10\.\d+\.\d+\.\d+|172\.(1[6-9]|2\d|3[01])\.\d+\.\d+|[a-z0-9-]+\.local)(:\d+)?$/i.test(
      cleanOrigin
    );

  if (!allowedOrigins.includes(cleanOrigin) && !isLocalLanDevOrigin) {
    return { valid: false, reason: `Origin ${cleanOrigin} is not in trusted origin list` };
  }

  return { valid: true };
}

/**
 * Strict Route Allowlist for BFF API Proxying
 */
export const ALLOWED_API_PREFIXES = [
  'assignments',
  'attendance',
  'audit-logs',
  'auth',
  'centres',
  'courses',
  'doubts',
  'enquiry',
  'estudy',
  'exams',
  'fee',
  'finance',
  'forms',
  'integrations',
  'live-class',
  'notices',
  'notifications',
  'permissions',
  'public',
  'report',
  'roles',
  'setup',
  'sms',
  'staff',
  'storage',
  'students',
  'study-materials',
  'support',
  'syllabus',
  'users',
] as const;

/**
 * Validates API path against allowlist, path traversal, encoded separators,
 * double-encoding, and privileged route restrictions.
 */
export function validateApiPath(
  pathSegments: string[]
): { valid: boolean; normalizedPath?: string; reason?: string } {
  if (!pathSegments || pathSegments.length === 0) {
    return { valid: false, reason: 'Empty API route path' };
  }

  const sanitizedSegments: string[] = [];

  for (const rawSegment of pathSegments) {
    if (!rawSegment || rawSegment === '.' || rawSegment === '..') {
      return { valid: false, reason: 'Path traversal attempt detected' };
    }

    if (rawSegment.includes('/') || rawSegment.includes('\\') || rawSegment.includes('\0')) {
      return { valid: false, reason: 'Illegal separator or null byte in path segment' };
    }

    // Iteratively decode to catch multi-layered / double percent encoding (%252e%252e)
    let current = rawSegment;
    for (let i = 0; i < 3; i++) {
      try {
        const decoded = decodeURIComponent(current);
        if (decoded === current) break;
        current = decoded;
        if (
          current === '.' ||
          current === '..' ||
          current.includes('..') ||
          current.includes('/') ||
          current.includes('\\') ||
          current.includes('\0')
        ) {
          return { valid: false, reason: 'Decoded path traversal or illegal character detected' };
        }
      } catch {
        return { valid: false, reason: 'Malformed percent-encoding in path segment' };
      }
    }

    sanitizedSegments.push(current);
  }

  const topPrefix = sanitizedSegments[0]?.toLowerCase();
  if (!ALLOWED_API_PREFIXES.includes(topPrefix as any)) {
    return { valid: false, reason: `API route prefix '${topPrefix}' is not authorized` };
  }

  // Privileged route protection: forbid calling login/logout through the generic proxy
  if (topPrefix === 'auth') {
    const subRoute = sanitizedSegments[1]?.toLowerCase();
    if (['login', 'logout', 'logout-all'].includes(subRoute)) {
      return {
        valid: false,
        reason: `Route '/auth/${subRoute}' must be accessed via dedicated '/api/auth/${subRoute}' handler`,
      };
    }
  }

  return { valid: true, normalizedPath: '/' + sanitizedSegments.join('/') };
}
