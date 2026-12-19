import { HttpInterceptorFn, HttpResponse } from '@angular/common/http';
import { InjectionToken, inject } from '@angular/core';
import { of } from 'rxjs';

import { HOST_PAGE } from './host-page';

/** An address with its parameters in a fixed order. */
function keyOf(url: string): string {
  const [path, query = ''] = url.split('?');
  const pairs = [...new URLSearchParams(query)].map((pair) => pair.join('=')).sort();
  return `${path}?${pairs.join('&')}`;
}

const FIRST_ANSWERS = new InjectionToken<Map<string, unknown>>('FIRST_ANSWERS', {
  providedIn: 'root',
  factory: () =>
    new Map(Object.entries(inject(HOST_PAGE).answers).map(([url, body]) => [keyOf(url), body])),
});

/** The answers that came with the page serve once: the first screen waits for nothing. */
export const firstAnswersInterceptor: HttpInterceptorFn = (request, next) => {
  const answers = inject(FIRST_ANSWERS);
  const key = keyOf(request.urlWithParams);
  if (request.method !== 'GET' || !answers.has(key)) {
    return next(request);
  }
  const body = answers.get(key);
  answers.delete(key);
  return of(new HttpResponse({ status: 200, url: request.urlWithParams, body }));
};
