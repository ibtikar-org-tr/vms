import type { R2BucketLike, R2HttpMetadata } from '../types/bindings';

type ImageMetadata = {
  uploaded: string;
  etag: string;
  httpMetadata: R2HttpMetadata;
  customMetadata: Record<string, string>;
};

// Review-only adapter for accounts without an R2 subscription. Production uses R2.
// KV is eventually consistent; updated/deleted images can remain cached briefly.
export function reviewImageStorage(kv: KVNamespace): R2BucketLike {
  return {
    async put(key, value, options) {
      const bytes = await new Response(value).arrayBuffer();
      if (bytes.byteLength > 5 * 1024 * 1024) throw new Error('Review image size limit exceeded.');
      const digest = await crypto.subtle.digest('SHA-256', bytes);
      const etag = Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('');
      const metadata: ImageMetadata = {
        etag, uploaded: new Date().toISOString(),
        httpMetadata: options?.httpMetadata || {}, customMetadata: options?.customMetadata || {},
      };
      await kv.put(key, bytes, { metadata });
      return { key, version: etag, size: bytes.byteLength, etag, httpEtag: `"${etag}"`, checksums: {},
        uploaded: new Date(metadata.uploaded), httpMetadata: metadata.httpMetadata, customMetadata: metadata.customMetadata };
    },
    async get(key) {
      const result = await kv.getWithMetadata<ImageMetadata>(key, 'arrayBuffer');
      if (!result.value || !result.metadata) return null;
      const { etag, uploaded, httpMetadata, customMetadata } = result.metadata;
      return { key, version: etag, size: result.value.byteLength, etag, httpEtag: `"${etag}"`, checksums: {},
        uploaded: new Date(uploaded), httpMetadata, customMetadata,
        body: new Response(result.value).body!, bodyUsed: false };
    },
    async delete(key) { await kv.delete(key); },
  };
}
