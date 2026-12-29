import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';import { spawnSync } from 'node:child_process';
import { inventory, feedEntries } from './content-inventory.mjs';
const html=fs.readFileSync('dist/index.html','utf8');
const posts = feedEntries();
const behindPaper = posts.find(entry => entry.collection === 'blog' && entry.paper === 'doga');
const paperLink = base => behindPaper?.url ?? `${base}blog/${behindPaper?.id}/`;
const escapeXml = text => text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;').replaceAll("'", '&apos;');
test('homepage has accessible navigation, neutral portrait fallback and configured location',()=>{assert.match(html,/aria-label="Main navigation"/);assert.match(html,/class="face fallback"/);assert.match(html,/Stockholm/);assert.match(html,/aria-current="page"/);assert.match(html,/Ink template by Gökay/);assert.match(html,/href="https:\/\/gokay\.biz\/"/);assert.doesNotMatch(html,/Link to me|Copy HTML|class="mini"/)});
test('only published local entries have detail pages', () => {
  for (const collection of ['blog', 'artwork', 'photography']) {
    for (const entry of inventory(collection)) {
      const expected = entry.status === 'published' && !(collection === 'blog' && entry.url);
      const path = `${collection}/${entry.id}/`;
      assert.equal(fs.existsSync(`dist/${path}index.html`), expected, path);
      if (!expected) assert(!html.includes(`href="/${path}"`), `Unexpected Home link: ${path}`);
    }
  }
});
test('published gallery links stay in the same tab and use local assets', () => {
  const listing = fs.readFileSync('dist/artwork/index.html', 'utf8');
  for (const work of inventory('artwork').filter(entry => entry.status === 'published' && entry.media?.length)) {
    const links = listing.match(/<a\b[^>]*>/g).filter(tag => tag.includes(`href="/artwork/${work.id}/"`));
    assert(links.length, work.id);
    for (const link of links) assert.doesNotMatch(link, /target=/);
    for (const media of work.media) assert(fs.existsSync(`dist/assets/art/${media.file}`), media.file);
  }
});
test('private reference directory is not copied into build',()=>assert.equal(fs.existsSync('dist/references'),false));
test('photography listings exclude draft entries', () => {
  const listing = fs.readFileSync('dist/photography/index.html', 'utf8');
  for (const photo of inventory('photography')) {
    assert.equal(listing.includes(`href="/photography/${photo.id}/"`), photo.status === 'published', photo.id);
  }
});
test('content validation and root/subpath route integration', { timeout: 180000 }, () => {
 const siteFile='settings/site.yaml', pagesFile='settings/pages.yaml', photoFile='src/content/photography/test-published.md', draftFile='src/content/photography/test-draft.md', blogFile='src/content/blog/test-local.md';
 const createdFiles = new Set();
 const writeFixture = (file, text) => {
   fs.writeFileSync(file, text, { flag: 'wx' });
   createdFiles.add(file);
 };
 const originals=new Map([siteFile,pagesFile].map(file=>[file,fs.readFileSync(file,'utf8')]));
 const withPortrait=(source,value)=>source.replace(/^portrait:.*$/m,`portrait: ${value}`);
 const build=(base='/',site='https://example.test')=>spawnSync('npm',['run','build'],{encoding:'utf8',env:{...process.env,ASTRO_BASE:base,SITE_URL:site}});
 const succeeds=(base,site)=>{const result=build(base,site);assert.equal(result.status,0,result.stdout+'\n'+result.stderr);};
 const failsWith=(expected)=>{const result=build();assert.notEqual(result.status,0,'invalid fixture unexpectedly built');assert.match(result.stdout+result.stderr,expected);};
 try {
  succeeds('/','https://example.test');
  const rendered404=fs.readFileSync('dist/404.html','utf8'); assert.match(rendered404,/<h1 id="lost-title"[^>]*>/); assert.match(rendered404,/role="status"[^>]*>404<\/p>/); assert.match(rendered404,/href="\/"[^>]*>\s*<svg/); assert.match(rendered404,/name="robots" content="noindex, nofollow"/); assert.doesNotMatch(rendered404,/rel="canonical"|aria-current="page"/); assert.doesNotMatch(fs.readFileSync('dist/sitemap.xml','utf8'),/404/); assert.doesNotMatch(fs.readFileSync('dist/rss.xml','utf8'),/404/);
  const renderedResearch=fs.readFileSync('dist/research/index.html','utf8'), renderedPublications=fs.readFileSync('dist/publications/index.html','utf8'), renderedHome=fs.readFileSync('dist/index.html','utf8');
  if (behindPaper) for (const rendered of [renderedResearch, renderedPublications, renderedHome]) {
    assert(rendered.includes(`href="${paperLink('/')}"`), 'Missing related Blog post');
  }
  assert.match(renderedResearch,/https:\/\/doi\.org\/10\.64898\/2026\.03\.24\.713649/); assert.match(renderedResearch,/https:\/\/www\.ncbi\.nlm\.nih\.gov\/bioproject\/PRJNA1378173/); assert.match(renderedResearch,/href="https:\/\/ki\.se\/en\/people\/isil-takan">Research profile/); assert.match(renderedPublications,/https:\/\/gitlab\.com\/doggenomeannotation\/strt/);
  if (behindPaper) assert(renderedPublications.includes(`href="${paperLink('/')}">Behind the paper`)); assert.match(renderedPublications,/<summary>Cite<\/summary>/); assert.match(renderedPublications,/https:\/\/doi\.org\/10\.7717\/peerj\.15099/);
  const renderedCv=fs.readFileSync('dist/cv/index.html','utf8'); assert.match(renderedCv,/Research visit, University of Tokyo/); assert.match(renderedCv,/Visiting research assistant, İzmir Biomedicine and Genome Center/); assert.match(renderedCv,/Visit report/); assert.match(renderedCv,/Preprint · DOI/);
  const renderedAbout=fs.readFileSync('dist/about/index.html','utf8'); assert.match(renderedAbout,/PhD at Dokuz Eylül University in İzmir/); assert.match(renderedAbout,/In 2023 I joined Carsten Daub’s group/); assert.match(renderedAbout,/A single frame/); assert.match(renderedAbout,/href="https:\/\/ki\.se\/en\/collaboration\/international-collaboration\/global-engagement\/collaboration-in-japan\//); assert.match(renderedAbout,/href="\/artwork\/">Artwork/);
  const renderedContact=fs.readFileSync('dist/contact/index.html','utf8'); assert.match(renderedContact,/href="https:\/\/ki\.se\/en\/people\/isil-takan">Karolinska Institutet/);
  for(const route of ['dist/index.html','dist/about/index.html']) { const identity=fs.readFileSync(route,'utf8'); assert.match(identity,/src="\/assets\/isil-takan\.png"/); assert.doesNotMatch(identity,/Portrait unavailable/); }
  const head = (file) => fs.readFileSync(`dist/${file}`, 'utf8').split('</head>', 1)[0];
  const description = (markup) => markup.match(/<meta name="description" content="([^"]+)"/)?.[1];
  const verifyHead = (base) => {
    const origin = 'https://example.test';
    const routes = ['', 'about/', 'cv/', 'research/', 'publications/', 'blog/', 'artwork/', 'photography/', 'contact/'];
    const heads = routes.map(route => head(`${route}index.html`));
    assert.equal(new Set(heads.map(description)).size, routes.length, 'Section descriptions should be distinct');
    for (const [index, markup] of heads.entries()) {
      const url = `${origin}${base}${routes[index]}`;
      assert(markup.includes(`<link rel="canonical" href="${url}"`), url);
      assert(markup.includes(`<meta property="og:url" content="${url}"`), url);
      assert.match(markup, /property="og:type" content="website"/);
      assert.doesNotMatch(markup, /localhost|127\.0\.0\.1|noindex/);
    }
    const home = heads[0];
    const person = JSON.parse(home.match(/<script[^>]*type="application\/ld\+json"[^>]*>(.*?)<\/script>/s)[1]);
    assert.equal(person['@type'], 'Person');
    assert.equal(person.url, `${origin}${base}`);
    assert(home.includes(`<title>${person.name} · ${person.jobTitle}</title>`));
    assert(!Object.hasOwn(person, 'email'));
    if (person.image) assert(fs.existsSync(`dist/${decodeURIComponent(new URL(person.image).pathname.slice(base.length))}`));
    assert.doesNotMatch(heads[1], /application\/ld\+json/);
    assert.doesNotMatch(head('404.html'), /rel="canonical"|property="og:|name="twitter:|application\/ld\+json/);
    const robots = fs.readFileSync('dist/robots.txt', 'utf8');
    assert(robots.includes(`Sitemap: ${origin}${base}sitemap.xml\n`));
  };
  verifyHead('/');
  let sitemap=fs.readFileSync('dist/sitemap.xml','utf8'); assert.match(sitemap,/https:\/\/example\.test\/cv\//); assert.doesNotMatch(sitemap,/tokyo/);
  let rss=fs.readFileSync('dist/rss.xml','utf8');
  assert.match(rss,/<link>https:\/\/example\.test\/<\/link>/);
  assert.doesNotMatch(rss,/localhost/);
  const items = [...rss.matchAll(/<item>(.*?)<\/item>/gs)].map(match => match[1]);
  assert.equal(items.length, posts.length);
  posts.forEach((post, index) => {
    const url = post.url ?? `https://example.test/${post.collection}/${post.id}/`;
    assert(items[index].includes(`<link>${escapeXml(url)}</link>`), `Missing or out-of-order feed item: ${post.id}`);
    assert(items[index].includes(`<title>${escapeXml(post.title)}</title>`));
  });
  assert.match(fs.readFileSync('dist/cv/index.html','utf8'),/Research experience/); assert.doesNotMatch(fs.readFileSync('dist/cv/index.html','utf8'),/Print CV/); const about=fs.readFileSync('dist/about/index.html','utf8'); assert.equal((about.match(/<h1/g)||[]).length,1); assert.doesNotMatch(about,/About this site/);
  const sub=build('/isiltakan/','https://example.test'); assert.equal(sub.status,0,sub.stdout+'\n'+sub.stderr);
  if (behindPaper) for (const route of ['dist/index.html','dist/research/index.html','dist/publications/index.html']) {
    assert(fs.readFileSync(route,'utf8').includes(`href="${paperLink('/isiltakan/')}"`), route);
  }
  for(const route of ['dist/index.html','dist/about/index.html']) assert.match(fs.readFileSync(route,'utf8'),/src="\/isiltakan\/assets\/isil-takan\.png"/);
  sitemap=fs.readFileSync('dist/sitemap.xml','utf8'); assert.match(sitemap,/https:\/\/example\.test\/isiltakan\/cv\//); assert.doesNotMatch(sitemap,/example\.test\/isiltakan\/isiltakan/);
  rss = fs.readFileSync('dist/rss.xml','utf8');
  assert.match(rss, /<link>https:\/\/example\.test\/isiltakan\/<\/link>/);
  for (const post of posts) {
    const url = post.url ?? `https://example.test/isiltakan/${post.collection}/${post.id}/`;
    assert(rss.includes(`<link>${escapeXml(url)}</link>`), url);
  }
  assert.doesNotMatch(rss,/isiltakan\/isiltakan/);
  verifyHead('/isiltakan/');
  assert.match(fs.readFileSync('dist/cv/index.html','utf8'),/canonical[^>]+https:\/\/example\.test\/isiltakan\/cv\//); const rendered404Sub=fs.readFileSync('dist/404.html','utf8'); assert.match(rendered404Sub,/href="\/isiltakan\/"[^>]*>\s*<svg/); assert.match(rendered404Sub,/name="robots" content="noindex, nofollow"/); assert.doesNotMatch(rendered404Sub,/rel="canonical"|aria-current="page"/);
  fs.writeFileSync(siteFile,withPortrait(originals.get(siteFile).replace('city: Stockholm','city: Helsinki').replace('display: Stockholm, Sweden','display: Helsinki, Finland').replace('timeZone: Europe/Stockholm','timeZone: Europe/Helsinki').replace('label: ORCID','label: Custom profile'),'portrait.jpg'));
  fs.writeFileSync(pagesFile,originals.get(pagesFile).replace('Research experience','Research appointments').replace('Postdoctoral researcher','Research fellow'));
  writeFixture(photoFile,'---\ntitle: Fixture photo\nalt: Fixture landscape\nimage: ./reference-illustration.webp\nstatus: published\n---\n');
  writeFixture(draftFile,'---\ntitle: Fixture draft\nalt: Draft landscape\nimage: ./reference-illustration.webp\nstatus: draft\n---\n');
  writeFixture(blogFile,'---\ntitle: Fixture & <local> post\ntopic: Test\nsummary: Published local route & fixture <summary>.\nstatus: published\ndate: 2024-01-02T03:04:05Z\n---\nFixture. [External](https://other.test/paper) [Internal](https://example.test/blog/) [Email](mailto:test@example.test)\n');
  succeeds('/','https://example.test');
  const html=fs.readFileSync('dist/cv/index.html','utf8'); assert.match(html,/Research appointments/); assert.match(html,/Research fellow/); const home=fs.readFileSync('dist/index.html','utf8'); assert.match(home,/Helsinki/); assert.equal((home.match(/Custom profile/g)||[]).length,2);
  sitemap=fs.readFileSync('dist/sitemap.xml','utf8'); assert.match(sitemap,/photography\/test-published/); assert.match(sitemap,/blog\/test-local/); assert.doesNotMatch(sitemap,/test-draft/); const feedFixture=fs.readFileSync('dist/rss.xml','utf8'); assert.match(feedFixture,/Fixture &amp; &lt;local&gt; post/); assert.match(feedFixture,/Published local route &amp; fixture &lt;summary&gt;\./); assert.match(feedFixture,/Tue, 02 Jan 2024 03:04:05 GMT/); const photoHtml=fs.readFileSync('dist/photography/test-published/index.html','utf8'); assert.match(photoHtml,/Fixture photo/); assert.match(photoHtml,/_astro\//);
  const article = fs.readFileSync('dist/blog/test-local/index.html', 'utf8');
  for (const href of ['https://other.test/paper', 'https://gokay.biz/', 'https://example.test/blog/', 'mailto:test@example.test']) {
    const link = article.match(/<a\b[^>]*>/g).find(tag => tag.includes(`href="${href}"`));
    assert(link, href);
    if (href.startsWith('https://other.test') || href.startsWith('https://gokay.biz')) {
      assert.match(link, /target="_blank"/);
      assert.match(link, /rel="noopener noreferrer"/);
    } else assert.doesNotMatch(link, /target=/);
  }
  const articleHead = head('blog/test-local/index.html');
  assert.match(articleHead, /property="og:type" content="article"/);
  assert.match(articleHead, /property="og:url" content="https:\/\/example\.test\/blog\/test-local\/"/);
  assert.match(articleHead, /property="og:description" content="Published local route &amp; fixture (?:<summary>|&lt;summary&gt;)\."/);
  for(const date of ["date: ''",'date: not-a-date']) { fs.writeFileSync(blogFile,`---\ntitle: Invalid date fixture\ntopic: Test\nsummary: Date validation fixture.\nstatus: published\n${date}\n---\nBody.\n`); failsWith(/test-local|date/i); }
  fs.writeFileSync(blogFile,'---\ntitle: Undated fixture\ntopic: Test\nsummary: Null date remains undated.\nstatus: published\ndate: null\n---\nBody.\n'); succeeds('/','https://example.test');
  const nullDateFeed=fs.readFileSync('dist/rss.xml','utf8'); assert.match(nullDateFeed,/Undated fixture/); assert.doesNotMatch(nullDateFeed,/1970|Undated fixture[\s\S]*?<pubDate>/);
  fs.writeFileSync(blogFile,'---\ntitle: Fixture & <local> post\ntopic: Test\nsummary: Published local route & fixture <summary>.\nstatus: published\ndate: 2024-01-02T03:04:05Z\n---\nFixture.\n');
  fs.writeFileSync(siteFile,withPortrait(originals.get(siteFile),'null')); succeeds('/','https://example.test');
  for(const route of ['dist/index.html','dist/about/index.html']) { const identity=fs.readFileSync(route,'utf8'); assert.match(identity,/class="face fallback"/); assert.doesNotMatch(identity,/\/assets\/isil-takan\.png/); }
  fs.writeFileSync(siteFile,withPortrait(originals.get(siteFile),'missing-portrait.png')); succeeds('/','https://example.test');
  assert.doesNotMatch(head('index.html'), /property="og:image"/);
  for(const route of ['dist/index.html','dist/about/index.html']) assert.doesNotMatch(fs.readFileSync(route,'utf8'),/missing-portrait\.png/);
  fs.writeFileSync(siteFile,originals.get(siteFile).replace('timeZone: Europe/Stockholm','timeZone: Invalid/Zone')); failsWith(/settings\/site\.yaml: location\.timeZone/);
  fs.writeFileSync(siteFile,originals.get(siteFile).replace('  city: Stockholm\n','')); failsWith(/settings\/site\.yaml.*location\.city/);
  fs.writeFileSync(siteFile,originals.get(siteFile).replace('https://ki.se/en/people/isil-takan','javascript:alert(1)')); failsWith(/settings\/site\.yaml.*absolute HTTPS URL/);
  fs.writeFileSync(siteFile,originals.get(siteFile).replace('https://gokay.biz/','javascript:alert(1)')); failsWith(/settings\/site\.yaml.*absolute HTTPS URL/);
  for(const portrait of ['../portrait.jpg','a\\\\b.jpg','https:portrait.jpg','.','..']) { fs.writeFileSync(siteFile,withPortrait(originals.get(siteFile),portrait)); failsWith(/settings\/site\.yaml: portrait/); }
  fs.writeFileSync(siteFile,originals.get(siteFile));
  const researchFile='settings/research.yaml'; const research=fs.readFileSync(researchFile,'utf8');
  try { fs.writeFileSync(researchFile,research.replace('paper: doga','paper: missing-paper')); failsWith(/settings\/research\.yaml.*missing publication/); }
  finally { fs.writeFileSync(researchFile,research); }
 } finally {
  for(const [file,text] of originals)fs.writeFileSync(file,text);
  for(const file of createdFiles)fs.rmSync(file,{force:true});
  const result=build('/',''); assert.equal(result.status,0,result.stdout+'\n'+result.stderr);
 }
 assert.doesNotMatch(fs.readFileSync('dist/sitemap.xml','utf8'),/test-published|test-local/);
 assert.doesNotMatch(fs.readFileSync('dist/robots.txt','utf8'), /^Sitemap:/m);
 assert.doesNotMatch(fs.readFileSync('dist/index.html','utf8').split('</head>',1)[0], /rel="canonical"|property="og:|name="twitter:|application\/ld\+json/);
 const unconfiguredRss=fs.readFileSync('dist/rss.xml','utf8');
 for (const post of posts.filter(entry => !entry.url)) {
   assert(unconfiguredRss.includes(`<guid isPermaLink="false">${post.collection}:${post.id}</guid>`));
 }
 assert.doesNotMatch(unconfiguredRss,/localhost|127\.0\.0\.1|test-local/);
});
