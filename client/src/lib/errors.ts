// The server's own message when it refused something (409), otherwise the fallback.
export function refusalMessage(error: Error | null, fallback: string): string {
  const refusal = error?.message.match(/^409: (.*)$/)?.[1];
  return refusal ? JSON.parse(refusal).message : fallback;
}
