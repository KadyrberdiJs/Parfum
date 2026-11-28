import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { CookieOptions, Request, Response } from 'express';

export const REFRESH_TOKEN_LIFETIME_MS = 30 * 24 * 60 * 60 * 1000;

// The refresh token travels only in an httpOnly cookie, so page scripts can never read it.
@Injectable()
export class RefreshCookie {
  readonly name: string;
  private readonly options: CookieOptions;

  constructor(config: ConfigService) {
    const isProduction = config.get('NODE_ENV') === 'production';
    // Browsers reject __Host- cookies without HTTPS, so only use the prefix in production.
    this.name = isProduction ? '__Host-refresh_token' : 'refresh_token';
    this.options = {
      httpOnly: true,
      secure: isProduction,
      // Never sent on cross-site requests, which blocks forged refresh/logout calls.
      sameSite: 'strict',
      path: '/',
    };
  }

  read(request: Request): string | undefined {
    const token: unknown = request.cookies?.[this.name];
    return typeof token === 'string' && token ? token : undefined;
  }

  save(response: Response, refreshToken: string) {
    response.cookie(this.name, refreshToken, {
      ...this.options,
      maxAge: REFRESH_TOKEN_LIFETIME_MS,
    });
  }

  clear(response: Response) {
    response.clearCookie(this.name, this.options);
  }
}
