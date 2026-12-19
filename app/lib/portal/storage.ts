import fs from 'fs/promises';
import path from 'path';
import {
  S3Client,
  GetObjectCommand,
  PutObjectCommand,
  DeleteObjectCommand,
  NoSuchKey,
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';

// One storage interface, two drivers:
//   PORTAL_STORAGE=local (default in dev)  -> files under .data/portal on this machine
//   PORTAL_STORAGE=s3                      -> a private S3 bucket
// Both images and the small JSON records (users, templates, footers) live here,
// so the only AWS service the portal needs is S3.

export interface StoredObject {
  body: Buffer;
  contentType: string;
}

interface Driver {
  get(key: string): Promise<StoredObject | null>;
  put(key: string, body: Buffer, contentType: string): Promise<void>;
  remove(key: string): Promise<void>;
}

function assertSafeKey(key: string) {
  if (!/^[a-z0-9][a-z0-9/_.-]*$/i.test(key) || key.includes('..')) {
    throw new Error(`Unsafe storage key: ${key}`);
  }
}

// ---------- local driver ----------
const LOCAL_ROOT = path.join(process.cwd(), '.data', 'portal');

const localDriver: Driver = {
  async get(key) {
    const file = path.join(LOCAL_ROOT, key);
    try {
      const body = await fs.readFile(file);
      let contentType = 'application/octet-stream';
      try {
        contentType = (await fs.readFile(file + '.type', 'utf8')).trim() || contentType;
      } catch {}
      return { body, contentType };
    } catch (e: unknown) {
      if ((e as NodeJS.ErrnoException).code === 'ENOENT') return null;
      throw e;
    }
  },
  async put(key, body, contentType) {
    const file = path.join(LOCAL_ROOT, key);
    await fs.mkdir(path.dirname(file), { recursive: true });
    await fs.writeFile(file, body);
    await fs.writeFile(file + '.type', contentType);
  },
  async remove(key) {
    const file = path.join(LOCAL_ROOT, key);
    await fs.rm(file, { force: true });
    await fs.rm(file + '.type', { force: true });
  },
};

// ---------- S3 driver ----------
// Vercel reserves the AWS_* env names, so the portal uses its own PORTAL_AWS_* names.
let s3: S3Client | null = null;
function s3Client() {
  if (!s3) {
    const { PORTAL_AWS_REGION, PORTAL_AWS_ACCESS_KEY_ID, PORTAL_AWS_SECRET_ACCESS_KEY } = process.env;
    if (!PORTAL_AWS_REGION || !PORTAL_AWS_ACCESS_KEY_ID || !PORTAL_AWS_SECRET_ACCESS_KEY) {
      throw new Error('S3 storage needs PORTAL_AWS_REGION, PORTAL_AWS_ACCESS_KEY_ID and PORTAL_AWS_SECRET_ACCESS_KEY');
    }
    s3 = new S3Client({
      region: PORTAL_AWS_REGION,
      credentials: {
        accessKeyId: PORTAL_AWS_ACCESS_KEY_ID,
        secretAccessKey: PORTAL_AWS_SECRET_ACCESS_KEY,
      },
    });
  }
  return s3;
}

function bucket() {
  const b = process.env.PORTAL_S3_BUCKET;
  if (!b) throw new Error('S3 storage needs PORTAL_S3_BUCKET');
  return b;
}

const s3Driver: Driver = {
  async get(key) {
    try {
      const res = await s3Client().send(new GetObjectCommand({ Bucket: bucket(), Key: key }));
      const bytes = await res.Body!.transformToByteArray();
      return { body: Buffer.from(bytes), contentType: res.ContentType || 'application/octet-stream' };
    } catch (e) {
      if (e instanceof NoSuchKey || (e as { name?: string }).name === 'NoSuchKey') return null;
      throw e;
    }
  },
  async put(key, body, contentType) {
    await s3Client().send(
      new PutObjectCommand({ Bucket: bucket(), Key: key, Body: body, ContentType: contentType }),
    );
  },
  async remove(key) {
    await s3Client().send(new DeleteObjectCommand({ Bucket: bucket(), Key: key }));
  },
};

function driver(): Driver {
  const mode = process.env.PORTAL_STORAGE || (process.env.NODE_ENV === 'production' ? 's3' : 'local');
  return mode === 's3' ? s3Driver : localDriver;
}

export async function getObject(key: string) {
  assertSafeKey(key);
  return driver().get(key);
}

export async function putObject(key: string, body: Buffer, contentType: string) {
  assertSafeKey(key);
  return driver().put(key, body, contentType);
}

export async function deleteObject(key: string) {
  assertSafeKey(key);
  return driver().remove(key);
}

export async function getJSON<T>(key: string, fallback: T): Promise<T> {
  const obj = await getObject(key);
  if (!obj) return fallback;
  return JSON.parse(obj.body.toString('utf8')) as T;
}

export async function putJSON(key: string, value: unknown) {
  await putObject(key, Buffer.from(JSON.stringify(value, null, 2)), 'application/json');
}

export function usingS3() {
  return (process.env.PORTAL_STORAGE || (process.env.NODE_ENV === 'production' ? 's3' : 'local')) === 's3';
}

// A short-lived direct download link, so big files never pass through the website itself.
export async function signedDownloadUrl(key: string, filename: string, inline: boolean) {
  assertSafeKey(key);
  const safe = filename.replace(/[^\x20-\x7e]/g, '_').replace(/["\\]/g, '');
  return getSignedUrl(
    s3Client(),
    new GetObjectCommand({ Bucket: bucket(), Key: key, ResponseContentDisposition: `${inline ? 'inline' : 'attachment'}; filename="${safe}"` }),
    { expiresIn: 300 },
  );
}
