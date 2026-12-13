import { getFooter } from '@/app/lib/portal/db';
import { getObject } from '@/app/lib/portal/storage';
import { imageResponse, jsonError, requireUser } from '@/app/lib/portal/http';

// Serves the signed-in user's own footer strip or logo. No user id in the URL,
// so one client can never load another client's branding.
export async function GET(req: Request) {
  const { user, error } = await requireUser();
  if (error) return error;
  const kind = new URL(req.url).searchParams.get('kind');
  const footer = await getFooter(user.id);
  const key = kind === 'logo' ? footer.form.logoKey : footer.imageKey;
  if (!key) return jsonError('Not found', 404);
  const obj = await getObject(key);
  if (!obj) return jsonError('Not found', 404);
  return imageResponse(obj.body, obj.contentType);
}
