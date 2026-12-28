import crypto from 'crypto';

import {
  BadRequestError,
  ForbiddenError,
  InternalServerError,
  NotFoundError,
  RateLimitError,
  UnauthorizedError,
} from './Errors.js';
import { KICK_BASE_URL } from './KickClient.js';
import { Version } from './Version.js';
import { WebhookEventNames } from './webhooks/WebhookEvents.js';

export function handleError(response: Response) {
  switch (response.status) {
    case 400:
      throw new BadRequestError();
    case 401:
      throw new UnauthorizedError();
    case 403:
      throw new ForbiddenError();
    case 404:
      throw new NotFoundError();
    case 429:
      throw new RateLimitError();
    case 500:
      throw new InternalServerError();
    default:
      throw new Error(`Kick API request failed with status ${response.status}`);
  }
}

export async function parseJSON<T>(response: Response): Promise<T> {
  try {
    const data = await response.json();
    return data as T;
  } catch (error) {
    throw new Error('Failed to parse response body as JSON.');
  }
}

export function generateCodeVerifier(length = 64) {
  const rnd = crypto.randomBytes(length);
  return rnd.toString('base64url');
}

export function generateCodeChallenge(codeVerifier: string) {
  const hash = crypto.createHash('sha256').update(codeVerifier).digest();
  return hash.toString('base64url');
}

/**
 * Helper function to extract the event unique identifier from different event types
 * @param eventType The type of the webhook event
 * @param payload The payload of the webhook event
 * @returns The unique identifier as a string, or null if not found
 */
export function extractUniqueId(eventType: WebhookEventNames, payload: any): string | null {
  // Try user_id, then username, then channel_slug
  if (payload.broadcaster?.user_id) return payload.broadcaster.user_id.toString();
  if (payload.broadcaster?.username) return payload.broadcaster.username.toString();
  if (payload.broadcaster?.channel_slug) return payload.broadcaster.channel_slug.toString();
  return null;
}

/**
 * Construct the full API endpoint URL
 * @param version API version
 * @param path Endpoint path
 * @returns Full URL as a string
 */
export function constructEndpoint(version: Version, path: string): string {
  // if path starts with '/', remove it
  if (path.startsWith('/')) {
    path = path.slice(1);
  }
  return `${KICK_BASE_URL}/${version}/${path}`;
}
