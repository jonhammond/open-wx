const CLIENT_STALE_CAP = 300;

/**
 * A `cacheLife` profile whose entries are never served past `seconds`: they
 * refresh in the background from the halfway point and expire at the lifetime.
 */
export function lifetime(seconds: number) {
  return {
    stale: Math.min(seconds, CLIENT_STALE_CAP),
    revalidate: seconds / 2,
    expire: seconds,
  };
}
