import { describe, expect, test } from 'bun:test';

import {
  validateApiCatalog,
  validateAuthMd,
  validateIndexNowKeyFile,
  validateRobotsContentSignal,
} from '../../../scripts/discovery/validate';

/** A reader over an in-memory file map, matching the `readDist` shape. */
function fileAt(files: Record<string, string>): (path: string) => string | null {
  return (path) => files[path] ?? null;
}

/**
 * The IndexNow key verification file is written by the deploy workflow *after*
 * the build (the build never sees the key), so the build pipeline must not
 * require it. Only the deploy pipeline opts in with `require: true`.
 */
describe('IndexNow key file validation', () => {
  const KEY = 'abc12345key';

  test('does nothing when no key is configured', () => {
    expect(validateIndexNowKeyFile(fileAt({}), undefined)).toEqual([]);
    expect(validateIndexNowKeyFile(fileAt({}), '')).toEqual([]);
    expect(validateIndexNowKeyFile(fileAt({}), '   ')).toEqual([]);
  });

  test('does nothing when the key is not a valid IndexNow key', () => {
    expect(validateIndexNowKeyFile(fileAt({}), 'short')).toEqual([]);
    expect(validateIndexNowKeyFile(fileAt({}), 'bad.key')).toEqual([]);
  });

  test('accepts a present file that contains the key', () => {
    expect(validateIndexNowKeyFile(fileAt({ [`/${KEY}.txt`]: `${KEY}\n` }), KEY)).toEqual([]);
  });

  test('rejects a present file that does not contain the key', () => {
    const errors = validateIndexNowKeyFile(fileAt({ [`/${KEY}.txt`]: 'something-else' }), KEY);
    expect(errors).toHaveLength(1);
    expect(errors[0]).toContain('does not contain the configured key');
  });

  test('ignores a missing file unless the key file is required', () => {
    // The build pipeline: the build never writes the file, so a configured key
    // must not fail validation.
    expect(validateIndexNowKeyFile(fileAt({}), KEY)).toEqual([]);
    expect(validateIndexNowKeyFile(fileAt({}), KEY, { require: false })).toEqual([]);
  });

  test('requires the file when the deploy pipeline opts in', () => {
    const errors = validateIndexNowKeyFile(fileAt({}), KEY, { require: true });
    expect(errors).toHaveLength(1);
    expect(errors[0]).toContain('key verification file is missing');
  });
});

/**
 * Content Signals (https://contentsignals.org/) let a site state its preference
 * for each of `search`, `ai-input` and `ai-train`. The validator requires all
 * three to be declared so consumers never have to guess a default.
 */
describe('Content Signals validation', () => {
  test('accepts a fully specified policy', () => {
    const robots = [
      'User-agent: *',
      'Allow: /',
      'Content-Signal: search=yes, ai-input=yes, ai-train=yes',
    ].join('\n');
    expect(validateRobotsContentSignal(robots)).toEqual([]);
  });

  test('accepts "no" as a value for any category', () => {
    const robots = 'User-agent: *\nContent-Signal: search=yes, ai-input=no, ai-train=no';
    expect(validateRobotsContentSignal(robots)).toEqual([]);
  });

  test('rejects a robots.txt with no Content-Signal directive', () => {
    const errors = validateRobotsContentSignal('User-agent: *\nAllow: /');
    expect(errors).toHaveLength(1);
    expect(errors[0]).toContain('does not declare a Content-Signal policy');
  });

  test('rejects a policy that omits a category', () => {
    const errors = validateRobotsContentSignal('Content-Signal: search=yes, ai-input=yes');
    expect(errors).toHaveLength(1);
    expect(errors[0]).toContain('"ai-train"');
  });

  test('rejects a category without a yes/no value', () => {
    const errors = validateRobotsContentSignal(
      'Content-Signal: search=yes, ai-input=maybe, ai-train=no',
    );
    expect(errors).toHaveLength(1);
    expect(errors[0]).toContain('"ai-input"');
  });
});

/**
 * The API catalog (RFC 9727) must be a linkset whose anchors and links all stay
 * on the canonical origin, so a catalogue can never point a machine client at
 * something the site does not serve.
 */
describe('API catalog validation', () => {
  const ORIGIN = 'https://purview.dev';
  const valid = JSON.stringify({
    linkset: [
      {
        anchor: 'https://purview.dev/',
        'service-desc': [{ href: 'https://purview.dev/discover.json' }],
        'service-doc': [{ href: 'https://purview.dev/docs/' }],
      },
    ],
  });

  test('accepts a valid on-origin linkset', () => {
    expect(validateApiCatalog(valid, ORIGIN)).toEqual([]);
  });

  test('rejects content that is not JSON', () => {
    const errors = validateApiCatalog('not json', ORIGIN);
    expect(errors).toHaveLength(1);
    expect(errors[0]).toContain('not valid JSON');
  });

  test('rejects a missing or empty linkset', () => {
    expect(validateApiCatalog('{}', ORIGIN)[0]).toContain('no linkset entries');
    expect(validateApiCatalog('{"linkset":[]}', ORIGIN)[0]).toContain('no linkset entries');
  });

  test('rejects an entry with no anchor', () => {
    const errors = validateApiCatalog('{"linkset":[{}]}', ORIGIN);
    expect(errors[0]).toContain('no anchor');
  });

  test('rejects an off-origin anchor or href', () => {
    const offAnchor = validateApiCatalog('{"linkset":[{"anchor":"https://evil.com/"}]}', ORIGIN);
    expect(offAnchor[0]).toContain('anchor is off-origin');
    const offHref = validateApiCatalog(
      '{"linkset":[{"anchor":"https://purview.dev/","service-doc":[{"href":"https://evil.com/"}]}]}',
      ORIGIN,
    );
    expect(offHref[0]).toContain('service-doc href is off-origin');
  });
});

/**
 * `/auth.md` documents a static site's *absence* of an agent-registration
 * surface, so the validator enforces only the structural contract the convention
 * defines — non-empty Markdown whose first H1 names `auth.md`.
 */
describe('auth.md validation', () => {
  test('accepts content whose H1 contains "auth.md"', () => {
    expect(validateAuthMd('# auth.md\n\nNo login.\n')).toEqual([]);
    expect(validateAuthMd('# Example auth.md\n')).toEqual([]);
  });

  test('rejects empty content', () => {
    expect(validateAuthMd('   \n')).toEqual(['auth.md is empty.']);
  });

  test('rejects content with no H1 heading', () => {
    expect(validateAuthMd('Just a paragraph.\n')).toEqual(['auth.md has no H1 heading.']);
    expect(validateAuthMd('## auth.md\n')).toEqual(['auth.md has no H1 heading.']);
  });

  test('rejects an H1 that does not name auth.md', () => {
    const errors = validateAuthMd('# Authentication\n');
    expect(errors).toHaveLength(1);
    expect(errors[0]).toContain('does not contain "auth.md"');
  });
});
