import application from './index';
import type { AppBindings } from './types/bindings';
import { runOperationsJobs } from './services/operations.service';
import { reviewImageStorage } from './services/review-image-storage';

export { ProjectNoteRoom } from './index';

type ReviewBindings = AppBindings & { ASSETS: Fetcher; REVIEW_IMAGES?: KVNamespace };

function withReviewStorage(env: ReviewBindings): ReviewBindings {
  return env.REVIEW_IMAGES ? { ...env, MY_BUCKET: reviewImageStorage(env.REVIEW_IMAGES) } : env;
}

// Dedicated review entry point: same-origin API and SPA, without production routing.
export default {
  async fetch(request: Request, env: ReviewBindings, ctx: ExecutionContext) {
    const path = new URL(request.url).pathname;
    if (path === '/robots.txt') {
      return new Response('User-agent: *\nDisallow: /\n', { headers: { 'Content-Type': 'text/plain' } });
    }
    if (path === '/ms/membership-app' || path.startsWith('/ms/membership-app/')) {
      return application.fetch(request, withReviewStorage(env), ctx);
    }
    if (path.startsWith('/ms/')) {
      return Response.json({ error: 'هذه الخدمة الخارجية غير مفعّلة في نسخة المراجعة.' }, { status: 503 });
    }
    const response = await env.ASSETS.fetch(request);
    const headers = new Headers(response.headers);
    headers.set('X-Robots-Tag', 'noindex, nofollow');
    return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
  },
  async scheduled(_event: ScheduledEvent, env: ReviewBindings, ctx: ExecutionContext) {
    // Run internal attendance/notification maintenance, not the legacy outbound cron.
    ctx.waitUntil(runOperationsJobs(withReviewStorage(env)));
  },
};
