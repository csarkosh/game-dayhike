---
name: deploy-production
description: Use when shipping this repository to production — "deploy", "deploy to prod", "push it live", "ship this to production", "release", or verifying that what is live matches main. Covers the signaling server on Cloud Run and the client on Firebase Hosting.
---

# Deploying to production

The game is live at **https://games.csarko.sh/dayhike**. Two independent things run there:

| Piece | Where | What ships it |
| --- | --- | --- |
| Client (`client/dist`) | Firebase Hosting, free CDN: a site shared with other games, of which this repository owns `/dayhike` alone | `npm run deploy:client` (the engine's `tools/site`; never `firebase deploy`) |
| Signaling server (`server/`: the engine's server, `@csarkosh/engine-server`, from the release `server/package.json` names) | Cloud Run `fps-signaling`, `us-west1`, scales from zero; rooms in Firestore | `npm run deploy:server` |
| Telemetry service (the same image, `ROLE=telemetry`), with the admin routes | Cloud Run `fps-telemetry`, `us-west1`, scales from zero | `npm run deploy:server` (both services, one image) |
| The admin page (`client/admin/`, `client/src/admin/`) | The shared admin host, `https://admin.csarko.sh/game-dayhike/`, published by the csarko.sh repository's `admin/deploy.sh` from the bundle this repo uploads to `gs://fps-csarko-downloads/admin/latest/` | `npm run deploy:admin` (builds `client/dist-admin/` with `vite.admin.config.ts`, uploads it, then runs `~/Projects/csarko.sh/admin/deploy.sh` when it is there, or names it) |

`npm run deploy` runs the server then the client; the admin page is its own step, since it
ships to another host and changes less often. `npm run deploy:verify` checks the
result from outside, against the real public URLs: the live site, every deployed model and
ground texture, the signaling server's WebSocket handshake, the telemetry service taking a
batch, every saved telemetry query dry-run on BigQuery, the admin page's old address
redirecting to the host and its routes refusing a request with no token, and the desktop
release manifest. `node tools/telemetry/check-queries.mjs` is that dry run alone, for a change to
a query before it ships: Log Analytics' editor accepts names BigQuery's parser refuses.

Deploys are local scripts by choice. There is no CI, so **the gates below are the only
thing standing between a mistake and production.**

## The domain move (2026-09)

The site is `games.csarko.sh` with the game under `/dayhike`; `game.csarko.sh` is a
second custom domain on the same Firebase site, which since 2026-12-27 answers every request
with a 301 to the same path and query on `games.csarko.sh` (`redirect_target`; its certificate
and DNS record have to stay for that). The site's root (the front page at
`games.csarko.sh/`, the page for unknown addresses, which still sends old invitations
and hike links on to the game, favicon and `robots.txt`) belongs to csarko.sh's repository (`fronts/` there),
and a deploy from here publishes `/dayhike` and nothing else. **Merge `origin/main` before
deploying from an older branch: an older deploy puts the old forward back over the front
page.** Both domains are Terraform-managed (`module.gcp_hosting` has `this` and `legacy`;
`module.aws_dns` and `module.aws_dns_legacy`).

Adding a custom domain is a two-step apply: the certificate cannot issue until the CNAME
exists, and the CNAME target is an output of the domain. `wait_dns_verification = false`
lets the first apply finish; issuance completes minutes to hours later. Check with
`terraform output hosting_required_dns_updates` (empty once reconciled) or the Firebase
console. **Do not deploy the client to the new path until the certificate is ACTIVE** —
until then games.csarko.sh answers with a certificate error and the redirect from the
old host sends players into it.

What a player had saved under the old address stays there: a browser keeps storage by address,
and no page of ours runs on the old one any more. **Merge `origin/main` before a
`terraform apply` too:** a checkout without `redirect_target` plans to take the redirect away.

## The sequence

```bash
git fetch origin && git status -sb    # 1. be on main, synced, clean
npm run gate                          #    the gates (github-push says how)
npm run deploy                        # 2. server first, then client
npm run deploy:verify                 # 3. prove it from outside
```

Every step earns its place:

**1. Commit first.** The image is tagged with the current commit so a Cloud Run revision
traces back to a source state, and the same tag is baked into the image and the client
build, so every telemetry row names the build on each side; the client's source maps are
stored under that tag in the downloads bucket (`sourcemaps/<sha>/`), which is what
`tools/telemetry/symbolicate.mjs` reads a stack against. A dirty tree tags
`<sha>-dirty`, which is how an untested local change announces itself. Never deploy a
dirty tree to production — commit, or stash.

Rebasing after building an image orphans that tag. If you rebase between deploying and
pushing, the revision points at a SHA no longer in history; redeploy or say so.

**2. `deploy` covers both halves, and they are independent.** Shipping only one is a
legitimate choice when only one changed — a server-only fix does not need the client
rebuilt. What is *not* legitimate is assuming which changed. Check the diff.

**2b. `deploy:client` publishes with the engine's site tool, not with Firebase's CLI.** The
site is shared (Cape Sorrow is served from it at `/capesorrow`, deployed from its own
repository), and `firebase deploy` replaces the whole site, so **nobody runs it on this
site**. `deploy:client` builds the client, lays out `site/dayhike/` (the build, no source
maps), stores the source maps in the bucket, and runs
`node_modules/@csarkosh/engine/tools/site/deploy.mjs` with `--project`, `--site`,
`--path /dayhike`, `--dir site/dayhike`, `--rules tools/deploy/site.rules.json` and
`--message "dayhike <build tag>"`. The tool clones the live version on the server, drops what
this deploy owns (the files and rules of `/dayhike`), adds the new ones, and checks the result
before it releases: if any file of another game or of the root would change, it deletes the
new version and releases nothing. **Two games deploying at once:** if the other game's deploy
released while this one ran, the tool says "the site changed while this deploy ran; run it
again", and the later deploy is simply run again (it then builds on what the other released).
Nothing is half-released either way. The rules (the redirects, the rewrite, the headers) are
`tools/deploy/site.rules.json`, and a rule taken out of that file is taken off the site at the
next deploy.

**3. Verify is not optional.** A client change can break production without any test
failing: nothing in the suite draws a frame or loads a real bundle. `deploy:verify` catches
a bundle built without the signaling URL, an LFS pointer shipped in place of a model, and
a signaling server that answers HTTP but refuses a real WebSocket join.

## What the scripts need, and what they no longer need

The scripts read twelve values describing production: project, the two Cloud Run
services and their URLs, the telemetry dataset, Artifact Registry path, Firebase site,
public site URL, the old hostname, and the downloads bucket and its URL.

They come from `tools/deploy/production.json`, which is **committed**, with Terraform
outputs taking precedence when its state is reachable. This matters for concurrent
sessions: **you can deploy from any worktree, and a deploy never depends on the
infrastructure tooling working.** If `tfOutput` warns that Terraform and the file
disagree, the infrastructure moved: update the file.

> This split exists because the original local state was lost. It was created inside a git
> worktree and deleted along with it when that branch merged — production untouched and
> healthy, Terraform with no record it existed, and no deploy possible. State now lives in
> the versioned bucket `gs://fps-csarko-tfstate`, so `terraform init` works from any
> checkout and the loss is recoverable. Shipping code no longer depends on any of that.

You still need, locally:

- **Docker running**, and the image built `--platform linux/amd64`. The script passes it.
  Cloud Run will not run an arm64 image, and Apple Silicon builds arm64 by default — the
  failure shows up as a container that will not start, far from its cause.
  The image (`server/Dockerfile`, built from the repository root) compiles nothing: it installs
  the engine's server from its release with `npm ci --omit=dev` (the server's and the root's
  dependencies, not the client's), copies `server/game.json` and `tools/telemetry/queries/`
  beside it and runs `node_modules/@csarkosh/engine-server/dist/index.js`. A new release of the
  server is an edit of the address in `server/package.json`, `npm install`, and a deploy.
- **`gcloud` authenticated**, with the active project set to `fps-csarko`. The script
  refuses to run when the active project differs, because a deploy that targets the wrong
  project fails in ways that look like success.
- **Git LFS materialized.** The `.glb` models under `client/assets/models/` are LFS
  objects. Unfetched, the working tree holds ~130-byte pointer files, `vite build` hashes
  and emits those into `dist` exactly as if they were models, and the game silently falls
  back to capsules with no error anywhere. `deploy:verify` finds each model's hashed URL in
  the deployed bundle and checks the bytes behind it start with the ASCII magic `glTF`; the
  fix is `git lfs install && git lfs pull`.

## Things that will surprise you

**A deploy deletes every revision it supersedes, on purpose.** Cloud Run *drains*
WebSockets across a revision swap rather than closing them, so an old revision keeps
serving its established sockets. When the rooms lived in process memory that meant a
second, disjoint room registry per revision, and two rooms could share one id for up to an
hour. The rooms are in Firestore now, shared across revisions, so a drained revision is
only untidy; `tools/deploy/lib/revisions.mjs` still deletes the superseded revisions once
the new one is healthy: their instances seat their peers out on SIGTERM, every peer
reconnects onto the one revision serving traffic, and a returning host reclaims its room
from the store.

This means **a deploy briefly interrupts signaling for anyone connected**. That is
deliberate and it is safe: the match itself runs peer-to-peer over WebRTC data channels, so
a dropped signaling socket is not fatal — the client reconnects signaling in the background
and a returning host reclaims its room within its grace window. Do not "fix" this by keeping
old revisions around; keeping them is the bug.

**The health path is `/healthcheck`, never `/healthz`.** On `*.run.app`, Google's frontend
intercepts that exact literal and answers it itself; the request never reaches the
container. The Cloud Run startup probe still passes, because it hits the container directly
and bypasses the public edge — so the revision goes healthy and serves traffic while every
external check reads a response the container never wrote. Renaming it back looks like
tidying and costs a debugging session.

**The admin routes are behind the admin host's Google sign-in and this repo's allowlist.**
The page at https://admin.csarko.sh/game-dayhike/ signs in through the csarko.sh
repository's Firebase Auth, on its project `csarko-sh`; the telemetry service verifies the
ID token against that issuer (`ADMIN_AUTH_PROJECT`, default `csarko-sh`) and admits only
the accounts in `ADMIN_EMAILS` (the engine's server `src/adminAuth.ts`). Both are the service's
environment, set by Terraform (`_infra/modules/gcp-telemetry`): the accounts are
`admin_emails` in the git-ignored `terraform.tfvars`, so adding or removing a reader is
`terraform apply` followed at once by `npm run deploy:server` (the apply makes a revision
against the live image; see the next paragraph). An empty list serves no admin routes at all
(the engine's server `src/index.ts` logs `admin routes off`). Nothing here holds a secret: the Google
provider, its OAuth client and the sign-in's redirect URIs are the csarko.sh repository's
to set up, not this one's. `docs/admin/` §6 has the history of the sign-in's move.

**Terraform owns the service's shape; the deploy script owns only the image tag.** Never
change Cloud Run settings with `gcloud`. If you do touch Terraform, a container-field
change is validated against the *currently live* image, so `terraform apply` must be
followed immediately by `npm run deploy:server` — the failed intermediate revision is
expected, not a rollback signal.

**`max_instance_count` is a cost ceiling** (`signaling_max_instances`, 3 by default), now
that rooms live in Firestore. It must be 1 only under `REGISTRY=memory`, which production
does not run.

## Rolling back

**Not by routing traffic.** A deploy deletes superseded revisions, so the revision you
would roll back to no longer exists — `update-traffic --to-revisions` has nothing to point
at. Roll back by redeploying an older **image**, which Artifact Registry keeps tagged by
commit:

```bash
gcloud artifacts docker tags list \
  us-west1-docker.pkg.dev/fps-csarko/signaling/signaling --project fps-csarko
gcloud run deploy fps-signaling --region us-west1 --project fps-csarko \
  --image us-west1-docker.pkg.dev/fps-csarko/signaling/signaling:<commit-sha>
```

No rebuild — the image already exists — so this costs a rollout, not a build. A `-dirty`
suffix on a tag means that image was built from an uncommitted tree; prefer a clean sha.

The registry's cleanup policies **KEEP the 10 most recent versions**, which is the real
bound on how far back you can roll. If you need to go further, rebuild from the commit.

Follow up by getting `main` back to a good state — a rolled-back service that nobody fixes
is one deploy away from undoing the rollback.

The client is rolled back by deploying the older commit again: check it out (a worktree
of that commit, or `git checkout <good-sha> -- .`) and run `npm run deploy:client`. Only
`/dayhike` changes; the other games and the root are untouched. A commit from before the root
moved to csarko.sh's repository (2026-12-27) publishes its old root files and rules over the front
page, so for one that old take today's deploy tool first: `git fetch origin`, then
`git checkout origin/main -- tools/deploy`.
Slower than the console, and it leaves the working tree and the deployed bytes agreeing with each
other.

**The Firebase console's Rollback rolls back EVERY game on the site**, not only this one: the
site's whole release goes back to an earlier version, and Cape Sorrow with it. It is for an
emergency only (the site is broken right now), and after it the other game must be redeployed
from its own repository, and this one too if what you rolled back to is not what you want. **Never to a version from before
2026-12-27** while `https://csarko.sh/games` leads to the front page: that version has no front page
and forwards to `csarko.sh/games`, so a visitor would go round in a circle. The `deploy` skill of
csarko.sh's repository says what to put back first.
There is no CLI rollback (no `firebase hosting:rollback`), and `firebase hosting:disable`
takes the whole site, every game, down to a placeholder: never, for this.

## After deploying

Report what actually shipped: the revision name, the commit, and the `deploy:verify`
result. If a check failed, say which one and what it means — never report a deploy as done
on the strength of the scripts exiting zero.

A client deploy is also the desktop update: the shell loads the site, so installed desktop
apps pick up the new client on their next launch.

The Windows CI smoke now loads the client over the network from Firebase on a GPU-less
runner; on the first release after the thin launcher a timeout there is more likely a slow
first load than an artifact defect — the script's single automatic re-dispatch is the net.

A runner with no GPU cannot draw a hike, and the site shows it the page for those who
cannot play. The smoke takes either page as proof the app loaded the site: a hike reached
from the landing, or that page. Its last line says which (`"saw":"hike"` or
`"saw":"turned-away"` with the `reason`). The release's own Mac has a graphics card, so the
script runs the smoke there with `--needs-hike`: only a hike passes, and the page for those
who cannot play fails the release, since it means the site turned a real card away.
