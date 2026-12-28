import { BaseResponse } from './BaseResponse.js';
import { KickClient } from './KickClient.js';
import { Scope } from './Scope.js';
import { generateCodeChallenge, generateCodeVerifier, handleError, parseJSON } from './utils.js';

export type AppToken = {
  access_token: string;
  token_type: string;
  expires_in: number;
};

export type Token = {
  access_token: string;
  token_type: string;
  refresh_token: string;
  expires_in: number;
  scope: string;
};

export enum TokenHintType {
  ACCESS_TOKEN = 'access_token',
  REFRESH_TOKEN = 'refresh_token',
}

export type TokenIntrospect = {
  active: boolean;
  client_id: string;
  exp: number;
  scope: string;
  token_type: string;
};

export type TokenIntrospectResponse = BaseResponse<TokenIntrospect>;

export class OAuth {
  private readonly OAUTH_URL: string = 'https://id.kick.com';
  protected readonly client: KickClient;

  private clientId: string;
  private clientSecret: string;
  private redirectUri?: string;

  constructor(client: KickClient, clientId: string, clientSecret: string, redirectUri?: string) {
    this.client = client;
    this.clientId = clientId;
    this.clientSecret = clientSecret;
    this.redirectUri = redirectUri;
  }

  private requireRedirectUri(): string {
    if (!this.redirectUri) {
      throw new Error('redirectUri is required for this OAuth operation. Pass it to the KickClient constructor.');
    }
    return this.redirectUri;
  }

  /**
   * Generate the URL where users can authorize your application.
   *
   * Store the returned `codeVerifier` and `state` (e.g. in the session). In the callback, reject the
   * request unless its `state` query param equals the stored one, then pass `codeVerifier` to `exchangeToken()`.
   *
   * @param options.scopes Scopes to request. Defaults to every scope; request only what your app needs.
   * @param options.state Anti-CSRF value echoed back to the callback. Defaults to a random value.
   * @returns An object containing the authorization URL, the code verifier and the state.
   */
  async generateAuthorizeURL(options: { scopes?: Scope[]; state?: string } = {}): Promise<{
    url: string;
    codeVerifier: string;
    state: string;
  }> {
    const authorizeUrl = new URL(`${this.OAUTH_URL}/oauth/authorize`);
    const scopes = options.scopes ?? Object.values(Scope);
    const state = options.state ?? generateCodeVerifier(32);

    const codeVerifier = generateCodeVerifier();
    const codeChallenge = generateCodeChallenge(codeVerifier);

    authorizeUrl.searchParams.append('client_id', this.clientId);
    authorizeUrl.searchParams.append('response_type', 'code');
    authorizeUrl.searchParams.append('redirect_uri', this.requireRedirectUri());
    authorizeUrl.searchParams.append('state', state);
    authorizeUrl.searchParams.append('scope', scopes.join(' '));
    authorizeUrl.searchParams.append('code_challenge', codeChallenge);
    authorizeUrl.searchParams.append('code_challenge_method', 'S256');
    return { url: authorizeUrl.toString(), codeVerifier, state };
  }

  /**
   * Exchange an authorization code for an access token.
   * @param code The authorization code received from the authorization server.
   * @param codeVerifier The code verifier used to generate the code challenge.
   * @returns An object containing the access token and related information.
   */
  async exchangeToken(code: string, codeVerifier: string): Promise<Token> {
    const tokenUrl = `${this.OAUTH_URL}/oauth/token`;
    const response = await fetch(tokenUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: new URLSearchParams({
        client_id: this.clientId,
        client_secret: this.clientSecret,
        grant_type: 'authorization_code',
        code,
        redirect_uri: this.requireRedirectUri(),
        code_verifier: codeVerifier,
      }),
    });

    if (!response.ok) {
      handleError(response);
    }

    const data = (await response.json()) as Token;
    return data;
  }

  /**
   * Generate an application token using client credentials.
   * @returns An object containing the application token and related information.
   */
  async generateAppToken(): Promise<AppToken> {
    const tokenUrl = `${this.OAUTH_URL}/oauth/token`;
    const response = await fetch(tokenUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: new URLSearchParams({
        client_id: this.clientId,
        client_secret: this.clientSecret,
        grant_type: 'client_credentials',
      }),
    });

    if (!response.ok) {
      handleError(response);
    }

    const data = await response.json();
    return data;
  }

  /**
   * Refresh an access token using a refresh token.
   * @param refreshToken The refresh token.
   * @returns An object containing the new access token and related information.
   */
  async refreshToken(refreshToken: string): Promise<Token> {
    const tokenUrl = `${this.OAUTH_URL}/oauth/token`;
    const response = await fetch(tokenUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: new URLSearchParams({
        refresh_token: refreshToken,
        client_id: this.clientId,
        client_secret: this.clientSecret,
        grant_type: 'refresh_token',
      }),
    });

    if (!response.ok) {
      handleError(response);
    }

    const data = await response.json();
    return data;
  }

  /**
   * Revoke an access or refresh token. Revoking either one revokes both.
   * @param token The token to revoke.
   * @param tokenTypeHint The type of token being revoked (access or refresh, defaults to access token).
   */
  async revokeToken(token: string, tokenTypeHint: TokenHintType = TokenHintType.ACCESS_TOKEN): Promise<void> {
    const tokenUrl = `${this.OAUTH_URL}/oauth/revoke`;
    const credentials = Buffer.from(`${this.clientId}:${this.clientSecret}`).toString('base64');
    const response = await fetch(tokenUrl, {
      method: 'POST',
      headers: {
        Authorization: `Basic ${credentials}`,
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: new URLSearchParams({
        token,
        token_type_hint: tokenTypeHint,
      }),
    });

    if (!response.ok) {
      handleError(response);
    }
  }

  /**
   * Get information about the token that is passed in via the Authorization header.
   * This function is implements part of the on the OAuth 2.0 spec for token introspection.
   * Find the full spec here: https://datatracker.ietf.org/doc/html/rfc7662
   * When `active=false` there is no additional information added in the response.
   *
   * @returns Token information.
   */
  async introspect(): Promise<TokenIntrospect> {
    const endpoint = new URL(`${this.OAUTH_URL}/oauth/token/introspect`);

    const response = await fetch(endpoint, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${this.client.authToken()}`,
      },
    });

    if (!response.ok) {
      handleError(response);
    }

    const json = await parseJSON<TokenIntrospectResponse>(response);
    const token = json.data;
    return token;
  }
}
