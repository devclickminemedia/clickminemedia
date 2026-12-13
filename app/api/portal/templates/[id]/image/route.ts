import { getAdminSession, getUserSession } from '@/app/lib/portal/auth';
import { findTemplate } from '@/app/lib/portal/db';
import { getObject } from '@/app/lib/portal/storage';
import { imageResponse, jsonError } from '@/app/lib/portal/http';

// Templates stay in private storage; only signed-in users or the admin can fetch them.
export async function GET(_req: Request, { params }: { params: { id: string } }) {
  if (!(await getAdminSession()) && !(await getUserSession())) return jsonError('Please sign in', 401);
  const t = await findTemplate(params.id);
  if (!t) return jsonError('Not found', 404);
  const obj = await getObject(t.imageKey);
  if (!obj) return jsonError('Not found', 404);
  return imageResponse(obj.body, obj.contentType);
}
