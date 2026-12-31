export async function apiRequest(url, options = {}) {
  const { method = 'GET', body, headers = {} } = options;

  const fetchOptions = {
    method,
    credentials: 'same-origin',
    headers: { ...headers },
  };

  if (body !== undefined) {
    if (body instanceof FormData) {
      fetchOptions.body = body;
    } else {
      fetchOptions.headers['Content-Type'] = 'application/json';
      fetchOptions.body = JSON.stringify(body);
    }
  }

  const res = await fetch(url, fetchOptions);
  const contentType = res.headers.get('content-type') || '';
  const data = contentType.includes('application/json') ? await res.json() : await res.text();

  if (!res.ok) {
    const message =
      (typeof data === 'object' && data !== null && (data.error || data.message)) ||
      `Yêu cầu thất bại (HTTP ${res.status}).`;
    const err = new Error(message);
    err.status = res.status;
    err.data = data;
    throw err;
  }

  return data;
}

export function apiGet(url) {
  return apiRequest(url, { method: 'GET' });
}

export function apiPost(url, body) {
  return apiRequest(url, { method: 'POST', body });
}

export function apiPut(url, body) {
  return apiRequest(url, { method: 'PUT', body });
}

export function apiPatch(url, body) {
  return apiRequest(url, { method: 'PATCH', body });
}

export function apiDelete(url) {
  return apiRequest(url, { method: 'DELETE' });
}
