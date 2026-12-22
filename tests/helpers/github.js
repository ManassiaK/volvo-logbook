// github.js: a pretend GitHub, for testing automatic sync (js/cloud.js) and
// the daily reminder job (tools/reminders.js) without the internet.
//
// It keeps a list of gists and a list of issues, and answers the few requests
// those two make. Nothing here ever leaves the computer: it takes the place of
// the browser's own fetch().
//
//   import { github } from './helpers/github.js';
//   github.reset()
//   github.gists, github.issues, github.comments   what it holds
//   github.requests        every request made: "GET /gists/g1"
//   github.answer = (request) => ...   answer one yourself: a status number,
//                                      'offline', or undefined for the usual

export const github = {
  reset() {
    Object.assign(this, { gists: [], issues: [], comments: [], requests: [], sent: [], answer: null, cutShort: false });
  },
};
github.reset();

let made = 0;
const reply = (status, data, headers = {}) => new Response(
  status === 304 ? null : typeof data === 'string' ? data : JSON.stringify(data), { status, headers });

export function gist(files, id = `g${made += 1}`) {
  return { id, edition: 1, files };
}

globalThis.fetch = async (address, options = {}) => {
  const url = new URL(address);
  if (url.protocol === 'data:') { // a photo in a backup file, which the browser reads by itself
    const [, type, text] = address.match(/^data:([^;]+);base64,(.*)$/);
    return new Response(Buffer.from(text, 'base64'), { headers: { 'Content-Type': type } });
  }
  const method = options.method ?? 'GET';
  const request = `${method} ${url.pathname}`;
  const body = options.body ? JSON.parse(options.body) : null;
  github.requests.push(request);
  github.sent.push({ request, body, headers: options.headers ?? {} });

  const special = await github.answer?.(request, body);
  if (special === 'offline') throw new TypeError('Failed to fetch');
  if (typeof special === 'number') return reply(special, { message: 'no' });

  const [, area, id, ...more] = url.pathname.split('/');
  if (area === 'raw') return reply(200, github.gists.find((g) => g.id === id).files['volvo-logbook-sync.json'].content);
  if (area === 'gists') return gists(method, id, body, options.headers ?? {});
  if (area === 'repos') return issues(method, more.slice(1), body);
  throw new Error(`The pretend GitHub was asked something new: ${request}`);
};

function gists(method, id, body, headers) {
  if (method === 'POST') {
    const fresh = gist(body.files);
    github.gists.unshift(fresh);
    return reply(201, fresh);
  }
  if (!id) return reply(200, github.gists.map((g) => ({ id: g.id, files: g.files })));
  const found = github.gists.find((g) => g.id === id);
  if (!found) return reply(404, { message: 'Not Found' });
  if (method === 'PATCH') {
    Object.assign(found.files, body.files);
    found.edition += 1;
    return reply(200, found);
  }
  const etag = `"${id}-${found.edition}"`;
  if (headers['If-None-Match'] === etag) return reply(304);
  const files = Object.fromEntries(Object.entries(found.files).map(([name, file]) => [name, github.cutShort
    ? { content: file.content.slice(0, 20), truncated: true, raw_url: `https://example.com/raw/${id}` }
    : { content: file.content, truncated: false }]));
  return reply(200, { id, files }, { ETag: etag });
}

// `rest` is what follows /repos/<owner>/<repo>: ['issues'], ['issues', '3'], ['issues', '3', 'comments']
function issues(method, [, number, comments], body) {
  if (!number && method === 'GET') return reply(200, github.issues.filter((issue) => issue.state === 'open'));
  if (!number) {
    const fresh = { number: github.issues.length + 1, state: 'open', ...body };
    github.issues.push(fresh);
    return reply(201, fresh);
  }
  const issue = github.issues.find((i) => i.number === Number(number));
  if (comments) github.comments.push({ number: issue.number, ...body });
  else Object.assign(issue, body);
  return reply(200, issue);
}
