import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { CookieOptions, Request, Response } from 'express';
import { isValidGuestToken, type CartRequest } from '../cart/cart.types';
import { GUEST_ORDER_LIFETIME_MS, type OrderOwner } from './order.types';

@Injectable()
export class OrderSession {
  private readonly cookieName: string;
  private readonly cookieOptions: CookieOptions;

  constructor(config: ConfigService) {
    const isProduction = config.get('NODE_ENV') === 'production';
    // Browsers reject __Host- cookies without HTTPS, so only use the prefix in production.
    this.cookieName = isProduction ? '__Host-guest_orders' : 'guest_orders';
    this.cookieOptions = {
      httpOnly: true,
      secure: isProduction,
      sameSite: 'lax',
      path: '/',
    };
  }

  getOrderOwner(request: CartRequest): OrderOwner {
    if (request.user) return { user: request.user };
    return { guestToken: this.readGuestToken(request) };
  }

  readGuestToken(request: Request): string | undefined {
    const token: unknown = request.cookies?.[this.cookieName];
    if (typeof token !== 'string') return undefined;
    if (!isValidGuestToken(token)) return undefined;
    return token;
  }

  saveGuestToken(response: Response, guestToken: string) {
    response.cookie(this.cookieName, guestToken, {
      ...this.cookieOptions,
      maxAge: GUEST_ORDER_LIFETIME_MS,
    });
  }

  clearGuestToken(response: Response) {
    response.clearCookie(this.cookieName, this.cookieOptions);
  }
}
