import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import { translateMessage } from '../i18n/error-messages';
import { resolveLocale } from '../i18n/locale';

// Sends every HttpException in the caller's language (Accept-Language: tk | ru | en). Extra fields such
// as `code` and stock conflicts are kept as they are; only `message` (a string or a validation list)
// is translated. Headers set before the throw (Retry-After, Cache-Control) stay on the response.
@Catch(HttpException)
export class HttpExceptionFilter implements ExceptionFilter {
  catch(exception: HttpException, host: ArgumentsHost) {
    const http = host.switchToHttp();
    const request = http.getRequest<Request>();
    const response = http.getResponse<Response>();
    const status = exception.getStatus();
    const raw = exception.getResponse();
    const body: Record<string, unknown> =
      typeof raw === 'string'
        ? { statusCode: status, message: raw }
        : { ...(raw as Record<string, unknown>) };
    const locale = resolveLocale(request.headers['accept-language']);
    const translate = (message: unknown) =>
      typeof message === 'string'
        ? translateMessage(message, locale, status)
        : message;
    body.message = Array.isArray(body.message)
      ? body.message.map(translate)
      : translate(body.message);
    response.status(status).json(body);
  }
}
