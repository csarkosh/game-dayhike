#!/usr/bin/env node
// Build the client against the live signaling URL and publish it.
//
// Every address is read from Terraform rather than written down anywhere, so
// the client can never be built against a stale endpoint.
//
// Usage: npm run deploy:client

import { readdirSync } from 'node:fs';
import { requireCommand, requireProjectMatchesTerraform, runLoud, tfOutput } from './lib/preconditions.mjs';
import { buildClient } from './lib/buildClient.mjs';
import { assembleSite, siteDirFor } from './lib/site.mjs';
import { siteDeployArgs } from './lib/siteDeploy.mjs';

requireCommand('npx', 'Install Node 22 or later.');
requireProjectMatchesTerraform();

const site = tfOutput('hosting_site_id');
const project = tfOutput('gcp_project_id');
console.log(`→ site      ${site}`);

const env = buildClient();

// The folder the site tool publishes is laid out by `lib/site.mjs`, fresh on
// every deploy: the build under the site path. The source maps stay out of it and go to the downloads bucket
// under the build's sha, where `tools/telemetry/symbolicate.mjs` reads a
// telemetry stack against them. The bucket is public, as the repository is. They
// go up gzipped on the wire and are stored as they are: 20 MB of JSON is 4 MB
// that way, most of the upload's time at a home connection's upload speed.
const siteUrl = tfOutput('site_url');
const sitePath = assembleSite({ siteUrl });
const maps = readdirSync('client/dist/assets').filter((name) => name.endsWith('.map'));
const downloadsBucket = tfOutput('downloads_bucket');
if (maps.length > 0) {
  runLoud('gcloud', [
    'storage',
    'cp',
    ...maps.map((name) => `client/dist/assets/${name}`),
    `gs://${downloadsBucket}/sourcemaps/${env.VITE_BUILD_SHA}/assets/`,
    '--gzip-in-flight-all',
    '--quiet',
  ]);
  console.log(`→ ${maps.length} source maps stored under sourcemaps/${env.VITE_BUILD_SHA}/`);
}
console.log(`→ site dir  ${siteDirFor(sitePath)}`);

// The site is shared with other games, so it is published with the engine's site
// tool, which replaces only this game's path, never `firebase deploy`.
runLoud(
  'node',
  siteDeployArgs({ project, site, sitePath, message: `dayhike ${env.VITE_BUILD_SHA}` }),
);

console.log(`\n✓ client published`);
