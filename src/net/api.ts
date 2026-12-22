/** Calls of the server API. */
import type {
  Config,
  ConfigInput,
  ConfigResponse,
  CustomQuestion,
  Language,
} from '../shared/schema';

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
  ) {
    super(`${status} ${code}`);
  }

  /** The server asks for the PIN. */
  get pinRequired(): boolean {
    return this.status === 401 && this.code === 'pin-required';
  }
}

async function call(path: string, init: RequestInit = {}): Promise<Response> {
  let response: Response;
  try {
    response = await fetch(path, { credentials: 'same-origin', cache: 'no-store', ...init });
  } catch {
    throw new ApiError(0, 'offline');
  }
  if (response.ok) return response;
  let code = 'error';
  try {
    const body = (await response.json()) as { error?: unknown };
    if (typeof body.error === 'string') code = body.error;
  } catch {
    // no JSON body
  }
  throw new ApiError(response.status, code);
}

const json = (body: unknown): RequestInit => ({
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify(body),
});

export async function getConfig(): Promise<ConfigResponse> {
  return (await (await call('/api/config')).json()) as ConfigResponse;
}

export async function putConfig(input: ConfigInput): Promise<Config> {
  const response = await call('/api/config', { method: 'PUT', ...json(input) });
  const { config } = (await response.json()) as ConfigResponse;
  if (!config) throw new ApiError(500, 'no-config');
  return config;
}

/** Deletes the configuration and all photos. */
export async function resetEverything(): Promise<void> {
  await call('/api/config', { method: 'DELETE' });
}

/** Uploads one photo and returns its file name on the server. */
export async function uploadPhoto(playerId: string, image: Blob): Promise<string> {
  const response = await call(`/api/players/${playerId}/photos`, {
    method: 'POST',
    headers: { 'Content-Type': image.type || 'application/octet-stream' },
    body: image,
  });
  return ((await response.json()) as { file: string }).file;
}

export async function login(pin: string): Promise<void> {
  await call('/api/login', { method: 'POST', ...json({ pin }) });
}

/** Sets the language for every device. The server tells them all, this one included. */
export async function putLanguage(language: Language): Promise<void> {
  await call('/api/language', { method: 'PUT', ...json({ language }) });
}

/** Replaces the quiz questions of the party. The server tells every device. */
export async function putQuestions(questions: readonly CustomQuestion[]): Promise<void> {
  await call('/api/questions', { method: 'PUT', ...json({ version: 1, questions }) });
}

/** Back to the built-in questions. */
export async function deleteQuestions(): Promise<void> {
  await call('/api/questions', { method: 'DELETE' });
}

export function photoUrl(file: string): string {
  return `/photos/${file}`;
}
