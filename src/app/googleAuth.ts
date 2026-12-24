/**
 * Google OAuth 2.0 (implicit token flow) through chrome.identity.launchWebAuthFlow.
 *
 * TODO(login + drive sync): Google account login and Drive sync will be added
 * later. This helper is intentionally dormant and not wired to the UI yet.
 *
 * The user supplies their own Google Cloud "Web application" OAuth client ID,
 * with `https://<extension-id>.chromiumapp.org/oauth2` registered as an
 * authorised redirect URI. Only the narrow drive.appdata scope is requested.
 * The short-lived access token lives in chrome.storage.session and is never
 * persisted to disk or synced.
 */
import { isExtension } from './platform';
import { randomBase64 } from '../shared/vault';

export const GOOGLE_OAUTH_SCOPE = 'https://www.googleapis.com/auth/drive.appdata';
export const GOOGLE_CLIENT_ID_RE = /^[0-9A-Za-z_-]+\.apps\.googleusercontent\.com$/;

export interface GoogleToken {
  accessToken: string;
  expiresAt: number;
}

export function googleSyncSupported(): boolean {
  return (
    isExtension &&
    typeof chrome !== 'undefined' &&
    Boolean((chrome as any).identity?.launchWebAuthFlow) &&
    Boolean((chrome as any).identity?.getRedirectURL)
  );
}

/** Redirect URI that must be registered on the Google Cloud OAuth client. */
export function getGoogleRedirectUri(): string {
  if (isExtension && (chrome as any).identity?.getRedirectURL) {
    try {
      return chrome.identity.getRedirectURL('oauth2');
    } catch {
      /* fall through */
    }
  }
  return 'https://<extension-id>.chromiumapp.org/oauth2';
}

function parseRedirect(url: string): URLSearchParams {
  const parsed = new URL(url);
  const hash = parsed.hash.startsWith('#') ? parsed.hash.slice(1) : parsed.hash;
  if (hash) return new URLSearchParams(hash);
  return parsed.searchParams;
}

export function validateGoogleClientId(clientId: string): string | null {
  const id = clientId.trim();
  if (!id) return 'Enter your Google OAuth client ID first.';
  if (!GOOGLE_CLIENT_ID_RE.test(id)) {
    return 'That doesn’t look like a Google OAuth client ID — it should end with .apps.googleusercontent.com.';
  }
  return null;
}

export async function authorizeGoogleDrive(
  clientId: string,
  options?: { includeProfile?: boolean },
): Promise<GoogleToken> {
  const idError = validateGoogleClientId(clientId);
  if (idError) throw new Error(idError);
  if (!googleSyncSupported()) {
    throw new Error('Google Drive sign-in is only available in the installed Nook extension.');
  }
  const redirectUri = getGoogleRedirectUri();
  const state = randomBase64(12).replace(/[^a-zA-Z0-9]/g, '').slice(0, 16);
  const url = new URL('https://accounts.google.com/o/oauth2/v2/auth');
  url.searchParams.set('client_id', clientId.trim());
  url.searchParams.set('response_type', 'token');
  url.searchParams.set('redirect_uri', redirectUri);
  // Account sign-in (future cloud sync milestone) additionally requests basic profile scopes.
  const scopes = options?.includeProfile ? ['openid', 'email', 'profile', GOOGLE_OAUTH_SCOPE] : [GOOGLE_OAUTH_SCOPE];
  url.searchParams.set('scope', scopes.join(' '));
  url.searchParams.set('include_granted_scopes', 'true');
  url.searchParams.set('state', state);
  url.searchParams.set('prompt', 'select_account');

  let finalUrl: string | undefined;
  try {
    finalUrl = await new Promise<string>((resolve, reject) => {
      chrome.identity.launchWebAuthFlow({ url: url.toString(), interactive: true }, (responseUrl) => {
        const runtimeError = chrome.runtime.lastError;
        if (runtimeError) reject(new Error(runtimeError.message || 'Google sign-in did not complete.'));
        else if (!responseUrl) reject(new Error('Google sign-in was cancelled.'));
        else resolve(responseUrl);
      });
    });
  } catch (err) {
    const msg = String((err as Error)?.message ?? err);
    if (/did not approve|cancel|closed|user denied|window closed/i.test(msg)) {
      throw new Error('Google sign-in was cancelled.');
    }
    throw new Error(`Google sign-in failed: ${msg}`);
  }

  let params: URLSearchParams;
  try {
    params = parseRedirect(finalUrl);
  } catch {
    throw new Error('Google sign-in returned an unexpected response.');
  }
  const error = params.get('error');
  if (error) {
    if (error === 'access_denied') throw new Error('Google Drive access was declined.');
    const desc = params.get('error_description');
    throw new Error(`Google sign-in failed: ${desc || error}`);
  }
  const returnedState = params.get('state');
  if (returnedState && returnedState !== state) {
    throw new Error('Google sign-in could not be verified. Please try again.');
  }
  const token = params.get('access_token');
  if (!token) throw new Error('Google did not return an access token. Check the OAuth client configuration and redirect URI.');
  const expiresIn = Number(params.get('expires_in') || 3600);
  return {
    accessToken: token,
    expiresAt: Date.now() + Math.max(60, (Number.isFinite(expiresIn) ? expiresIn : 3600) - 90) * 1000,
  };
}
