const service = import('./proviant.mjs');

// The gateway forwards all site and Git HTTP paths to the same function.
exports.handler = async (event, context) => {
  const path = event.path || event.requestContext?.path || '/';
  const address = new URL('https://proviant.internal');
  address.pathname = path;
  for (const [key, values] of Object.entries(event.multiValueQueryStringParameters || event.queryStringParameters || {})) {
    for (const value of [].concat(values)) address.searchParams.append(key, value);
  }
  const method = event.httpMethod || 'GET';
  const init = {method, headers: event.headers || {}};
  if (event.body && !['GET', 'HEAD'].includes(method)) {
    init.body = event.isBase64Encoded ? Buffer.from(event.body, 'base64') : event.body;
  }
  const {default: app} = await service;
  const response = await app.fetch(new Request(address, init), {
    YANDEX_FOLDER_ID: process.env.YANDEX_FOLDER_ID || context.functionFolderId,
    YANDEX_IAM_TOKEN: context.token?.access_token
  });
  const binary = /application\/(octet-stream|zip)/.test(response.headers.get('Content-Type') || '');
  return {
    statusCode: response.status,
    headers: Object.fromEntries(response.headers),
    isBase64Encoded: binary,
    body: binary ? Buffer.from(await response.arrayBuffer()).toString('base64') : await response.text()
  };
};
